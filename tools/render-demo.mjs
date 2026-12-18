#!/usr/bin/env node
// Render the GYM3D demo reel (demo.html + src/demo/**) frame by frame in headless Chromium and stream
// the frames straight into ffmpeg (no PNG sequence on disk). Dev only, like scene.html.
//
//   node tools/render-demo.mjs --timeline test --out test_v1.mp4
//   node tools/render-demo.mjs --timeline reel --beats <track>.beats.json --audio <track>.mp3 --out reel_v1.mp4
//   node tools/render-demo.mjs --timeline style --stills "SF1@60:studio,SF1@60:gym" --outdir <dir>
//
// Options:
//   --timeline <name>   test | style | reel (src/demo/timeline.js)                      default test
//   --track <prefix>    <prefix>.beats.json + <prefix>.mp3 from your own music; --start-at defaults to
//                       the beat map's window.start. DEFAULT: no track (a 90 BPM click grid)
//   --beats <file>      beats.json of the chosen track (src/demo/beats.js lists the shapes)
//   --click             no track: a 90 BPM placeholder grid and a generated click track
//   --start-at <s>      track time the reel starts from (snapped to the next downbeat)    default window.start | 0
//   --audio <file>      the track (trimmed to the reel, 15 ms fade in, 0.3 s fade out)
//   --from / --to <n>   frame range [from, to)                                          default whole timeline
//   --out <file.mp4>    video out (H.264 yuv420p CRF 15 + AAC)
//   --burn <label>      preview burn-in "<shot> <label>" top-left (default v1); --clean for none
//   --clean-out <file>  ALSO write the clean (no burn-in) video from the same render pass (one render, two encodes)
//   --qa-cues           no video: step every frame and report the frame each plate seat / control move lands on,
//                       plus every plate centre's distance from its LIVE mount axis on every frame (< 2 mm seated)
//   --qa-bounds         no video: pose every frame and report, per shot, the piece's projected NDC extents
//                       (bounding-box corners; |x|,|y| <= 1 = nothing leaves the frame) -> <out>.bounds.json
//   --qa-spin           no video: studio = turntable, gym = piece still + camera orbit; checks the piece yaw
//                       the camera sees runs on unbroken through every studio->gym cut -> <out>.json
//   --stills <list>     comma list of SHOT@frame[:env[:angle]] -> PNGs in --outdir (no video)
//   --frames <list>     comma list of frame numbers -> PNGs in --outdir (no video)
//   --format jpeg|png   frame transport into ffmpeg (default jpeg q 0.96)
//   --pr <n>            renderer pixel ratio (default 1; 1.5 = supersampled then scaled)
//   --port <n>          vite port (default 5191)
//   --query <a=b&c>     extra demo.html query (QA: v2mounts = plain mountsOf() plate mounts, to prove the seat check fails)
//   --info              print the shot layout (beats, frames) as well
//   --eval <file.js>   no video: run a script in the page (window.__demo) and print its JSON (framing probes)
//   --probe-state <f,f> no video: render those frames and print the assets' moving-part states (spin blur, belt)
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, existsSync } from 'node:fs';
import { chromium } from 'playwright';

const root = resolve( dirname( fileURLToPath( import.meta.url ) ), '..' );
const args = {};
const argv = process.argv.slice( 2 );
for ( let i = 0; i < argv.length; i ++ ) {

	if ( ! argv[ i ].startsWith( '--' ) ) continue;
	const k = argv[ i ].slice( 2 ), v = argv[ i + 1 ];
	if ( v === undefined || v.startsWith( '--' ) ) args[ k ] = true;
	else {

		args[ k ] = v;
		i ++;

	}

}

const timeline = args.timeline ?? 'test';
const burn = args.clean ? null : ( args.burn ?? 'v1' );
const format = args.format === 'png' ? 'png' : 'jpeg';
// no music is shipped: pass --track <prefix> (<prefix>.beats.json + <prefix>.mp3), --beats / --audio, or --click
const DEFAULT_TRACK = null;
const track = args.click ? null : ( args.track ?? ( args.beats ? null : DEFAULT_TRACK ) );
if ( track ) {

	args.beats ??= `${track}.beats.json`;
	if ( ! args.audio && existsSync( `${track}.mp3` ) ) args.audio = `${track}.mp3`;

}

const beatsRaw = args.beats ? JSON.parse( readFileSync( args.beats, 'utf8' ) ) : null;
if ( beatsRaw && args[ 'start-at' ] == null && beatsRaw.window?.start != null ) args[ 'start-at' ] = beatsRaw.window.start;
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';

const { createServer } = await import( 'vite' );
const server = await createServer( { root, configFile: join( root, 'vite.config.js' ), logLevel: 'warn', server: { port: Number( args.port ?? 5191 ), strictPort: true, open: false, hmr: false, watch: { ignored: [ '**/*' ] } } } );
// hmr off + no watching: source edits can land while a render runs, and a reload mid-render would kill it
await server.listen();
const base = server.resolvedUrls.local[ 0 ].replace( /\/$/, '' );
if ( /:5180$/.test( base ) ) throw new Error( 'refusing to use port 5180 (reserved for a dev server)' );

const browser = await chromium.launch( {
	headless: true,
	args: [ '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-sandbox' ],
} );

let ff = null;
try {

	const page = await browser.newPage( { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 } );
	const errors = [];
	page.on( 'pageerror', ( e ) => errors.push( String( e ) ) );
	page.on( 'console', ( m ) => {

		if ( m.type() === 'error' ) errors.push( m.text() );
		if ( m.type() === 'warning' && m.text().startsWith( '[demo]' ) ) console.log( m.text() );

	} );
	const qs = [ args.pr ? `pr=${args.pr}` : null, args.query && args.query !== true ? args.query : null ].filter( Boolean ).join( '&' );
	await page.goto( `${base}/demo.html${qs ? `?${qs}` : ''}`, { waitUntil: 'load' } );
	try {

		await page.waitForFunction( () => document.documentElement.dataset.ready === '1', null, { timeout: 120000 } );

	} catch ( e ) {

		// usually a module that failed to load (another process mid-edit on src/): say which
		throw new Error( `demo.html never became ready:\n  ${errors.join( '\n  ' ) || '(no page errors)'}` );

	}
	const info = await page.evaluate( ( o ) => window.__demo.load( o ), { timeline, beats: beatsRaw, startAt: Number( args[ 'start-at' ] ?? 0 ), burn, format, quality: format === 'png' ? undefined : Number( args.quality ?? 0.96 ) } );
	console.log( `timeline ${info.timeline}: ${info.frames} frames (${info.seconds} s) @ ${info.fps} fps, grid ${info.grid.bpm} BPM (${info.grid.source}), GPU ${info.gpu}` );
	if ( info.warnings?.length ) console.log( `WARNINGS:\n  ${info.warnings.join( '\n  ' )}` );
	if ( info.skipped.length ) console.log( `skipped: ${info.skipped.map( ( s ) => `${s.id} (${s.why})` ).join( ', ' )}` );

	if ( args.info ) for ( const s of info.shots ) console.log( `  ${s.id.padEnd( 5 )} ${String( s.asset ?? s.kind ).padEnd( 22 )} beats ${s.at}-${s.at + s.beats}  frames ${s.f0}-${s.f1}` );

	const save = async ( n, file, override ) => {

		const url = await page.evaluate( ( [ f, o ] ) => window.__demo.renderFrame( f, o ), [ n, override ] );
		await writeFile( file, Buffer.from( url.split( ',' )[ 1 ], 'base64' ) );
		console.log( `still ${file}` );

	};

	if ( args.eval ) console.log( JSON.stringify( await page.evaluate( readFileSync( args.eval, 'utf8' ) ), null, 0 ) );
	else if ( args[ 'qa-cues' ] ) {

		const rows = await page.evaluate( () => window.__demo.qaCues() );
		let worst = 0;
		for ( const r of rows ) {

			worst = Math.max( worst, r.err == null ? 99 : Math.abs( r.err ) );
			console.log( `  ${r.shot.padEnd( 5 )} ${r.cue.padEnd( 26 )} beat ${String( r.beat ).padStart( 6 )}  want f${r.want}  got f${r.got}  err ${r.err}${r.note ? "  (" + r.note + ")" : ""}` );

		}

		console.log( `cues: ${rows.length}, worst error ${worst} frame(s) -> ${worst <= 1 ? 'PASS' : 'FAIL'}` );
		// plate seat: every plate centre within 2 mm of its live mount axis on every seated frame
		const seats = rows.filter( ( r ) => r.seat );
		let worstSeat = 0, worstFly = 0;
		for ( const r of seats ) {

			const s = r.seat;
			worstSeat = Math.max( worstSeat, s.radialSeatedMm );
			worstFly = Math.max( worstFly, s.radialFlyingMm );
			console.log( `  seat ${r.shot.padEnd( 5 )} ${r.cue.padEnd( 22 )} follow ${String( s.follow ).padEnd( 10 )} axis ${s.axisFrom.padEnd( 15 )} ${String( s.seatedFrames ).padStart( 4 )}f  off-axis seated ${s.radialSeatedMm.toFixed( 4 )} mm (f${s.worstFrame})  flying ${s.radialFlyingMm.toFixed( 4 )} mm  axial ${s.axialSeatedMm.toFixed( 2 )} mm  ${s.radialSeatedMm < 2 && s.axisFrom !== 'follow (self-referential)' ? 'OK' : 'FAIL'}` );

		}

		const selfRef = seats.filter( ( r ) => r.seat.axisFrom === 'follow (self-referential)' ).length;
		console.log( `plate seat: ${seats.length} plates, worst off-axis seated ${worstSeat.toFixed( 4 )} mm, flying ${worstFly.toFixed( 4 )} mm${selfRef ? `, ${selfRef} with no independent axis` : ''} -> ${worstSeat < 2 && ! selfRef ? 'PASS' : 'FAIL'}` );
		if ( args.out ) await writeFile( resolve( args.out ), JSON.stringify( rows, null, 1 ) );

	} else if ( args[ 'qa-spin' ] ) {

		// studio = turntable (camera still), gym = piece still + camera orbit; the seen yaw is unbroken at each cut
		const rows = await page.evaluate( () => window.__demo.qaSpin() );
		const wrap = ( d ) => ( ( d + 540 ) % 360 ) - 180;
		let fail = 0;
		const per = {};
		for ( let i = 0; i < rows.length; i ++ ) {

			const r = rows[ i ], p = ( per[ r.shot ] ??= { shot: r.shot, studio: 0, gym: 0, pivotSpanGym: [ Infinity, - Infinity ], camSpanGym: [ Infinity, - Infinity ], camMoveStudio: 0, seenErr: 0, cut: null } );
			p[ r.env ] ++;
			p.seenErr = Math.max( p.seenErr, Math.abs( wrap( r.seen - r.spin ) ) );
			if ( r.env === 'gym' ) {

				p.pivotSpanGym = [ Math.min( p.pivotSpanGym[ 0 ], r.pivot ), Math.max( p.pivotSpanGym[ 1 ], r.pivot ) ];
				p.camSpanGym = [ Math.min( p.camSpanGym[ 0 ], r.camAz ), Math.max( p.camSpanGym[ 1 ], r.camAz ) ];

			} else p.camMoveStudio = Math.max( p.camMoveStudio, Math.abs( r.camAz ) );
			const q = rows[ i - 1 ];
			if ( q && q.shot === r.shot && q.env === 'studio' && r.env === 'gym' ) {

				// seen-yaw step across the cut vs the steady per-frame step either side
				const step = wrap( r.seen - q.seen ), before = q && rows[ i - 2 ] ? wrap( q.seen - rows[ i - 2 ].seen ) : step;
				const after = rows[ i + 1 ]?.shot === r.shot ? wrap( rows[ i + 1 ].seen - r.seen ) : step;
				p.cut = { n: r.n, step, before, after, camAzAtCut: r.camAz };

			}

		}

		for ( const p of Object.values( per ) ) {

			const pivotSpan = p.gym ? p.pivotSpanGym[ 1 ] - p.pivotSpanGym[ 0 ] : 0, camSpan = p.gym ? p.camSpanGym[ 1 ] - p.camSpanGym[ 0 ] : 0;
			const cutOk = ! p.cut || ( Math.abs( p.cut.step - p.cut.before ) < 1e-3 && Math.abs( p.cut.step - p.cut.after ) < 1e-3 && Math.abs( p.cut.camAzAtCut ) < 1e-6 );
			const ok = cutOk && pivotSpan < 1e-9 && p.camMoveStudio < 1e-9 && p.seenErr < 1e-6 && ( ! p.gym || camSpan > 1 );
			if ( ! ok ) fail ++;
			console.log( `  ${p.shot.padEnd( 5 )} studio ${String( p.studio ).padStart( 4 )}f cam ${p.camMoveStudio.toFixed( 6 )}deg | gym ${String( p.gym ).padStart( 4 )}f piece turns ${pivotSpan.toFixed( 6 )}deg, camera orbits ${camSpan.toFixed( 2 )}deg | cut f${p.cut?.n ?? '-'} step ${p.cut ? p.cut.step.toFixed( 4 ) : '-'} (before ${p.cut ? p.cut.before.toFixed( 4 ) : '-'}, after ${p.cut ? p.cut.after.toFixed( 4 ) : '-'}) | seen-vs-turntable err ${p.seenErr.toExponential( 1 )}  ${ok ? 'OK' : 'FAIL'}` );

		}

		console.log( `spin: ${Object.keys( per ).length} shots, ${fail} fail -> ${fail ? 'FAIL' : 'PASS'}` );
		if ( args.out ) await writeFile( resolve( args.out ), JSON.stringify( Object.values( per ), null, 1 ) );

	} else if ( args[ 'qa-bounds' ] ) {

		const from = Number( args.from ?? 0 ), to = Math.min( Number( args.to ?? info.frames ), info.frames );
		const per = {};
		for ( let n = from; n < to; n ++ ) {

			const r = await page.evaluate( ( f ) => window.__demo.qaBounds( f ), n );
			const p = ( per[ r.shot ] ??= { shot: r.shot, x0: 9, x1: - 9, y0: 9, y1: - 9, worst: 0, worstFrame: null } );
			p.crop ??= r.crop ?? null;
			p.x0 = Math.min( p.x0, r.x0 ); p.x1 = Math.max( p.x1, r.x1 ); p.y0 = Math.min( p.y0, r.y0 ); p.y1 = Math.max( p.y1, r.y1 );
			const w = Math.max( - r.x0, r.x1, - r.y0, r.y1 );
			if ( w > p.worst ) {

				p.worst = w;
				p.worstFrame = n;

			}

		}

		const rows = Object.values( per );
		for ( const p of rows ) console.log( `  ${p.shot.padEnd( 5 )} x ${p.x0.toFixed( 3 )}..${p.x1.toFixed( 3 )}  y ${p.y0.toFixed( 3 )}..${p.y1.toFixed( 3 )}  worst ${p.worst.toFixed( 3 )} @${p.worstFrame}  ${p.worst <= 1 ? 'OK' : p.crop ? `planned crop (${p.crop})` : 'CROP?'}` );
		console.log( `bounds: ${rows.length} shots, ${rows.filter( ( p ) => p.worst > 1 && ! p.crop ).length} unplanned crops` );
		if ( args.out ) await writeFile( resolve( args.out ), JSON.stringify( rows, null, 1 ) );

	} else if ( args[ 'probe-state' ] ) {

		// render the listed frames and report every moving-part state the assets publish (spin blur on the
		// air bike / rower fans, treadmill belt motion filter), so a cardio shot can be checked without a render
		for ( const n of String( args[ 'probe-state' ] ).split( ',' ).map( Number ) ) {

			await page.evaluate( ( f ) => window.__demo.renderFrame( f ), n );
			const r = await page.evaluate( () => {

				const out = [];
				window.__demo.viewer.scene.traverse( ( o ) => {

					const s = o.userData?.state;
					if ( ! s || ! o.visible ) return;
					const keep = Object.fromEntries( Object.entries( s ).filter( ( [ k ] ) => /spin|blur|moving|motion|beltSpeed/i.test( k ) ) );
					if ( Object.keys( keep ).length ) out.push( { name: o.name || o.type, ...keep } );

				} );
				return out;

			} );
			console.log( `f${n} ${JSON.stringify( r )}` );

		}

	} else if ( args.stills || args.frames ) {

		const dir = resolve( args.outdir ?? join( root, 'renders', 'demo', 'stills' ) );
		await mkdir( dir, { recursive: true } );
		await page.evaluate( ( o ) => window.__demo.load( o ), { timeline, beats: beatsRaw, startAt: Number( args[ 'start-at' ] ?? 0 ), burn, format: 'png' } );
		for ( const s of String( args.stills ?? '' ).split( ',' ).filter( Boolean ) ) {

			const [ head, env, angle ] = s.split( ':' );
			const [ shot, frame ] = head.split( '@' );
			const o = { shot, ...( env ? { env } : {} ), ...( angle ? { angle: Number( angle ) } : {} ) };
			await save( Number( frame ), join( dir, `${shot}_f${frame}${env ? '_' + env : ''}.png` ), o );

		}

		for ( const f of String( args.frames ?? '' ).split( ',' ).filter( Boolean ) ) await save( Number( f ), join( dir, `${timeline}_f${String( f ).padStart( 5, '0' )}.png` ), {} );

	} else {

		const from = Number( args.from ?? 0 ), to = Math.min( Number( args.to ?? info.frames ), info.frames );
		const outFile = resolve( args.out ?? join( root, 'renders', 'demo', `${timeline}.mp4` ) );
		await mkdir( dirname( outFile ), { recursive: true } );
		// audio: the chosen track trimmed to the reel, else a click track generated from the grid
		let audio = args.audio ? resolve( args.audio ) : null, audioStart = info.grid.audioStart + from / info.fps;
		if ( ! audio && ! beatsRaw ) {

			audio = outFile.replace( /\.mp4$/i, '.click.wav' );
			const grid = await page.evaluate( () => window.__demo.grid() );
			await writeFile( audio, clickTrack( grid.beats, ( to + 30 ) / info.fps ) );
			audioStart = from / info.fps;

		}

		const ffArgs = [ '-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String( info.fps ), '-i', '-' ];
		const dur = ( to - from ) / info.fps;
		if ( audio ) ffArgs.push( '-ss', audioStart.toFixed( 4 ), '-t', ( dur + 0.5 ).toFixed( 4 ), '-i', audio );
		const afade = `afade=t=in:d=0.015,afade=t=out:st=${Math.max( 0, dur - 0.3 ).toFixed( 4 )}:d=0.3`;
		ffArgs.push( '-map', '0:v', ...( audio ? [ '-map', '1:a', '-af', afade, '-c:a', 'aac', '-b:a', '192k', '-ar', '48000' ] : [] ),
			'-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-pix_fmt', 'yuv420p', '-r', String( info.fps ), '-movflags', '+faststart', '-t', ( ( to - from ) / info.fps ).toFixed( 4 ), outFile );
		ff = spawn( FFMPEG, ffArgs, { stdio: [ 'pipe', 'inherit', 'inherit' ] } );
		const ffDone = new Promise( ( res, rej ) => ff.on( 'close', ( c ) => ( c === 0 ? res() : rej( new Error( `ffmpeg exited ${c}` ) ) ) ) );
		// optional second encoder: the clean cut from the same frames (only the burn-in differs)
		const cleanOut = args[ 'clean-out' ] ? resolve( args[ 'clean-out' ] ) : null;
		let ff2 = null, ff2Done = Promise.resolve();
		if ( cleanOut ) {

			ff2 = spawn( FFMPEG, ffArgs.map( ( a ) => ( a === outFile ? cleanOut : a ) ), { stdio: [ 'pipe', 'inherit', 'inherit' ] } );
			ff2Done = new Promise( ( res, rej ) => ff2.on( 'close', ( c ) => ( c === 0 ? res() : rej( new Error( `ffmpeg (clean) exited ${c}` ) ) ) ) );

		}

		const t0 = Date.now();
		const put = async ( proc, url ) => {

			const buf = Buffer.from( url.slice( url.indexOf( ',' ) + 1 ), 'base64' );
			if ( ! proc.stdin.write( buf ) ) await new Promise( ( r ) => proc.stdin.once( 'drain', r ) );

		};

		for ( let n = from; n < to; n ++ ) {

			if ( ff2 ) {

				const r = await page.evaluate( ( f ) => window.__demo.renderFrame( f, {}, { both: true } ), n );
				await put( ff, r.burned );
				await put( ff2, r.clean );

			} else await put( ff, await page.evaluate( ( f ) => window.__demo.renderFrame( f ), n ) );
			if ( ( n - from ) % 60 === 59 || n === to - 1 ) {

				const s = ( Date.now() - t0 ) / 1000;
				process.stdout.write( `frame ${n + 1}/${to}  ${( ( n - from + 1 ) / s ).toFixed( 2 )} fps\n` );

			}

		}

		ff.stdin.end();
		if ( ff2 ) ff2.stdin.end();
		await ffDone;
		await ff2Done;
		const secs = ( Date.now() - t0 ) / 1000;
		const ev = info.events.filter( ( e ) => e.frame >= from && e.frame < to ).map( ( e ) => ( { ...e, clipFrame: e.frame - from } ) );
		await writeFile( outFile.replace( /\.mp4$/i, '.events.json' ), JSON.stringify( { timeline, from, to, fps: info.fps, grid: info.grid, audio, audioStart, renderSeconds: + secs.toFixed( 1 ), renderFps: + ( ( to - from ) / secs ).toFixed( 2 ), beatTimes: ( await page.evaluate( () => window.__demo.grid().beats ) ).filter( ( b ) => b * info.fps >= from && b * info.fps < to ), shots: info.shots, skipped: info.skipped, events: ev }, null, 1 ) );
		console.log( `${to - from} frames in ${secs.toFixed( 1 )} s (${( ( to - from ) / secs ).toFixed( 2 )} fps) -> ${outFile}` );

	}

	if ( errors.length ) console.log( `page errors:\n  ${errors.slice( 0, 12 ).join( '\n  ' )}` );

} finally {

	if ( ff && ff.exitCode === null ) ff.stdin.end();
	await browser.close();
	await server.close();

}

/** 48 kHz mono 16-bit WAV: a short click on every beat, brighter on the downbeats. */
function clickTrack( beats, seconds ) {

	const sr = 48000, n = Math.ceil( seconds * sr );
	const pcm = new Int16Array( n );
	beats.forEach( ( b, i ) => {

		const f = i % 4 === 0 ? 1760 : 1175, amp = i % 4 === 0 ? 0.55 : 0.32;
		const s0 = Math.round( b * sr );
		for ( let k = 0; k < sr * 0.06 && s0 + k < n; k ++ ) {

			if ( s0 + k < 0 ) continue;
			pcm[ s0 + k ] += Math.round( 32767 * amp * Math.exp( - k / ( sr * 0.012 ) ) * Math.sin( 2 * Math.PI * f * k / sr ) );

		}

	} );
	const buf = Buffer.alloc( 44 + n * 2 );
	buf.write( 'RIFF', 0 ); buf.writeUInt32LE( 36 + n * 2, 4 ); buf.write( 'WAVEfmt ', 8 );
	buf.writeUInt32LE( 16, 16 ); buf.writeUInt16LE( 1, 20 ); buf.writeUInt16LE( 1, 22 ); buf.writeUInt32LE( sr, 24 );
	buf.writeUInt32LE( sr * 2, 28 ); buf.writeUInt16LE( 2, 32 ); buf.writeUInt16LE( 16, 34 ); buf.write( 'data', 36 ); buf.writeUInt32LE( n * 2, 40 );
	Buffer.from( pcm.buffer ).copy( buf, 44 );
	return buf;

}
