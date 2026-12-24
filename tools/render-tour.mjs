#!/usr/bin/env node
// Render the warehouse tour (tour.html, src/tour/**) to video. Frame N depends only on N, so the video is rendered in
// chunks that join without a trace; finished chunks are kept, and running the same command again carries on.
//
//   node tools/render-tour.mjs --label quick                                    the whole tour, 960x540, quick
//   node tools/render-tour.mjs --label part --preset draft --from 1200 --to 1620  part of it, 1080p
//   node tools/render-tour.mjs --label full --preset final --freeze             the best picture: hours on a small GPU
//   node tools/render-tour.mjs --label look --preset draft --stills 300,2520    single frames
//
//   --preset animatic|draft|final   size, samples, MSAA and AO together (PRESETS below); each can be set on its own:
//   --scale <x>  --samples <n>  --msaa <n>  --noao  --reflect frame|sub
//   --from / --to <n>       frame range [from, to), default the whole tour (60 frames a second)
//   --chunk <n>             frames per chunk (default 60)
//   Run the same command twice at the same time to share the chunks between two processes.
//   --clean                 no time code or label burnt in (the final preset is always clean)
//   --freeze                render from a frozen copy of src/ (renders/tour/_snap) (use it for anything long)
//   --audio <file> --audio-start <s> --gain <dB>   your own music under it (default: no sound)
//   --root <dir>            render another copy of the project (its src/ and tour.html)
//   --stills <n,n,...>      PNGs instead of video, in renders/tour/<label>/
//   --out <file.mp4>        default renders/tour/<label>/tour_<label>_<preset>[_from-to].mp4
// Needs ffmpeg on the PATH (or its path in the FFMPEG environment variable).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FFMPEG, ROOT, WORK, freeze, openTour, parseArgs, sourceHash } from './tour-lib.mjs';

const a = parseArgs();
export const PRESETS = {
	animatic: { scale: 0.5, samples: 2, msaa: 4, ao: false, crf: 17 },
	draft: { scale: 1, samples: 4, msaa: 4, ao: true, crf: 15 },
	final: { scale: 1, samples: 8, msaa: 4, ao: true, crf: 13, clean: true },
};
const preset = a.preset ?? 'animatic', P = { ...PRESETS[ preset ] };
if ( ! PRESETS[ preset ] ) throw new Error( `unknown preset ${preset}` );
for ( const k of [ 'scale', 'samples', 'msaa', 'crf' ] ) if ( a[ k ] ) P[ k ] = Number( a[ k ] );
if ( a.noao ) P.ao = false;
const label = String( a.label ?? 'test' ), width = Math.round( 1920 * P.scale ), height = Math.round( 1080 * P.scale );
const load = { width, height, samples: P.samples, msaa: P.msaa, ao: P.ao, reflect: a.reflect ?? P.reflect ?? 'frame', burn: P.clean || a.clean ? null : `TOUR ${label}`, titles: ! a.notitles };
const outDir = join( ROOT, 'renders', 'tour', label );
mkdirSync( outDir, { recursive: true } );
const port = Number( a.port ?? 5241 );

const run = ( args ) => new Promise( ( ok, bad ) => { const p = spawn( FFMPEG, [ '-y', '-v', 'error', ...args ], { stdio: [ 'ignore', 'inherit', 'inherit' ] } ); p.on( 'error', bad ); p.on( 'close', ( c ) => ( c ? bad( new Error( `ffmpeg exited ${c}` ) ) : ok() ) ); } );
const limit = ( p, ms, what ) => { let t; return Promise.race( [ p, new Promise( ( _, bad ) => ( t = setTimeout( () => bad( new Error( `${what}: no answer in ${ms / 1000} s` ) ), ms ) ) ) ] ).finally( () => clearTimeout( t ) ); };

if ( a.stills ) {

	const T = await openTour( { port, load, root: a.root ? resolve( a.root ) : ROOT } );
	try {

		for ( const n of String( a.stills ).split( ',' ).map( Number ) ) {

			const f = join( outDir, `f${String( n ).padStart( 4, '0' )}.png` ), url = await T.page.evaluate( ( k ) => window.__tour.still( k ), n );
			writeFileSync( f, Buffer.from( url.split( ',' )[ 1 ], 'base64' ) );
			console.log( f );

		}

		if ( T.errors.length ) console.log( `page messages:\n  ${T.errors.slice( 0, 8 ).join( '\n  ' )}` );

	} finally { await T.close(); }

	process.exit( 0 );

}

// chunk files live in a folder named after the settings and the exact sources: a changed scene can never be mixed in
const frozenHash = sourceHash(), key = `${label}-${preset}-${width}x${height}-s${P.samples}m${P.msaa}${P.ao ? '' : '-noao'}${load.burn ? '' : '-clean'}`;
let work = join( WORK, `${key}-${frozenHash}` );
if ( a.freeze ) { work = join( WORK, key ); } // a frozen run is tied to its own snapshot, not to the live sources
mkdirSync( work, { recursive: true } );
const root = a.root ? resolve( a.root ) : a.freeze ? freeze( key ) : ROOT;
const CH = Number( a.chunk ?? 60 );
const file = ( c ) => join( work, `c${String( c ).padStart( 4, '0' )}.mkv` );

let enc = null; // the chunk being encoded: { proc, done, next }
const startEnc = ( out ) => {

	const proc = spawn( FFMPEG, [ '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', '60', '-i', '-',
		'-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv444p10le', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '5', '-g', '60',
		'-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', out ], { stdio: [ 'pipe', 'inherit', 'inherit' ] } );
	proc.stdin.on( 'error', () => {} );
	const done = new Promise( ( ok, bad ) => proc.on( 'close', ( c ) => ( c ? bad( new Error( `encoder exited ${c}` ) ) : ok() ) ) );
	done.catch( () => {} );
	return { proc, done, next: null };

};

const onFrame = async ( n, buf ) => {

	if ( ! enc || n !== enc.next ) throw new Error( `unexpected frame ${n}, wanted ${enc?.next}` );
	if ( buf.length !== width * height * 4 ) throw new Error( `frame ${n} has ${buf.length} bytes` );
	enc.next ++;
	if ( ! enc.proc.stdin.write( buf ) ) await new Promise( ( r ) => enc.proc.stdin.once( 'drain', r ) );

};

let T = null, spent = 0, made = 0;
const { FILM } = await import( pathToFileURL( join( root, 'src/scene/warehouse/route.js' ) ).href );
const total = Math.round( FILM.duration * 60 ), from = Number( a.from ?? 0 ), to = Math.min( Number( a.to ?? total ), total );
const c0 = Math.floor( from / CH ), c1 = Math.ceil( to / CH ), all = Array.from( { length: c1 - c0 }, ( _, i ) => c0 + i );
const left = () => all.filter( ( c ) => ! existsSync( file( c ) ) );
console.log( `${key}: frames ${from}-${to} of ${total}, ${all.length} chunks of ${CH}, ${left().length} to render -> ${work}` );

/** Claim a chunk, so that several copies of this command share one video. A claim whose process is gone is taken over. */
const alive = ( pid ) => { try { process.kill( pid, 0 ); return true; } catch ( e ) { return e.code === 'EPERM'; } };
function claim() {

	for ( const c of left() ) {

		const lock = file( c ).replace( '.mkv', '.lock' );
		try { if ( ! alive( Number( readFileSync( lock, 'utf8' ) ) ) ) unlinkSync( lock ); } catch {}
		try { writeFileSync( lock, String( process.pid ), { flag: 'wx' } ); } catch { continue; }
		if ( existsSync( file( c ) ) ) { unlinkSync( lock ); continue; }
		return { c, free() { try { unlinkSync( lock ); } catch {} } };

	}

	return null;

}

try {

	let fails = 0, job;
	while ( ( job = claim() ) ) {

		const { c } = job, f0 = c * CH, f1 = Math.min( total, f0 + CH ), part = file( c ).replace( '.mkv', `.${process.pid}.part.mkv` );
		try {

			T ??= await openTour( { root, port, load, onFrame } );
			enc = startEnc( part );
			enc.next = f0;
			const t0 = Date.now();
			for ( let n = f0; n < f1; n ++ ) await limit( T.page.evaluate( ( k ) => window.__tour.send( k ), n ), 180000, `frame ${n}` );
			enc.proc.stdin.end();
			await enc.done;
			renameSync( part, file( c ) );
			const s = ( Date.now() - t0 ) / 1000, k = left().length;
			spent += s;
			made += f1 - f0;
			fails = 0;
			console.log( `chunk ${c} (f${f0}-${f1 - 1}) ${s.toFixed( 1 )} s, ${( s / ( f1 - f0 ) * 1000 ).toFixed( 0 )} ms/frame; ${k} left, ${( k * CH * spent / made / 60 ).toFixed( 1 )} min for one process` );

		} catch ( e ) {

			console.log( `chunk ${c} failed (${String( e ).slice( 0, 300 )}); starting a new browser` );
			enc?.proc.kill();
			if ( T?.errors.length ) console.log( `  page: ${T.errors.slice( - 3 ).join( ' | ' )}` );
			await T?.close();
			T = null;
			if ( ++ fails > 3 ) throw e;

		} finally { job.free(); }

	}

	if ( T?.errors.length ) console.log( `page messages:\n  ${T.errors.slice( 0, 8 ).join( '\n  ' )}` );

} finally { await T?.close(); }

if ( left().length ) { console.log( `${left().length} chunks are still being rendered by another process, which will join the video` ); process.exit( 0 ); }

// join the chunks and encode once; no B-frames: x264 rounds them brighter than their neighbours, a 0.3 level wobble every 4th frame
const whole = from === 0 && to === total;
const out = resolve( a.out && a.out !== true ? a.out : join( outDir, `tour_${label}_${preset}${whole ? '' : `_${from}-${to}`}.mp4` ) );
const list = join( work, `list-${from}-${to}.txt` );
writeFileSync( list, Array.from( { length: c1 - c0 }, ( _, i ) => `file '${file( c0 + i ).replace( /\\/g, '/' )}'` ).join( '\n' ) );
const music = a.audio && a.audio !== true && ! a.mute ? { file: a.audio, start: Number( a[ 'audio-start' ] ?? 0 ), gain: Number( a.gain ?? - 21 ) } : null;
const dur = ( to - from ) / 60, args = [ '-f', 'concat', '-safe', '0', '-i', list ];
if ( music ) args.push( '-ss', String( music.start + from / 60 ), '-t', String( dur ), '-i', resolve( ROOT, music.file ) );
const cut = `trim=start_frame=${from - c0 * CH}:end_frame=${to - c0 * CH},setpts=PTS-STARTPTS,format=yuv420p`;
args.push( '-filter_complex', `[0:v]${cut}[v]${music ? `;[1:a]volume=${music.gain}dB,afade=t=in:d=0.03,afade=t=out:st=${Math.max( 0, dur - 2.5 ).toFixed( 3 )}:d=2.5[a]` : ''}`, '-map', '[v]' );
if ( music ) args.push( '-map', '[a]', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000' );
args.push( '-c:v', 'libx264', '-preset', 'slow', '-bf', '0', '-crf', String( P.crf ), '-r', '60', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', out );
await run( args );
console.log( `${out}  ${( statSync( out ).size / 1e6 ).toFixed( 1 )} MB, ${dur.toFixed( 2 )} s${made ? `, ${( spent / made * 1000 ).toFixed( 0 )} ms per frame` : ''}` );
