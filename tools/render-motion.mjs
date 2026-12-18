#!/usr/bin/env node
// Motion-test clips of the plate-loaded machines (motion.html + src/motion/main.js), rendered frame by
// frame in headless Chromium and streamed straight into ffmpeg (no PNG sequence on disk). Dev only.
//
//   node tools/render-motion.mjs                                   the four default machines, empty + loaded
//   node tools/render-motion.mjs --asset hack-squat --variant loaded
//   node tools/render-motion.mjs --asset stair-climber --variant solo   (one 10 s loop-driven clip)
//   node tools/render-motion.mjs --asset treadmill,rower --variant solo --port 5212   (12 s / 10 s loop clips)
//
// Options:
//   --asset <ids>      comma list (default hack-squat,leg-press-45,iso-bench-press,iso-shoulder-press)
//   --variant <list>   comma list of empty | loaded (default empty,loaded)
//   --outdir <dir>     default renders/motion-tests
//   --label <ver>      burn-in version (default v1): "<asset> <variant> <ver>"
//   --frames <list>    only write these frames as JPEGs to --outdir/_probe (no video)
//   --port <n>         vite port (default 5197)
// Per clip: <asset>-<variant>.mp4 (1920x1080, 60 fps, H.264 CRF 16, no audio),
// <asset>-<variant>_sheet.jpg (6 key frames, 3x2) and <asset>-<variant>.log.json (per-frame state).
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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

const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const FFPROBE = process.env.FFPROBE ?? 'ffprobe';
const assets = String( args.asset ?? 'hack-squat,leg-press-45,iso-bench-press,iso-shoulder-press' ).split( ',' ).filter( Boolean );
const variants = String( args.variant ?? 'empty,loaded' ).split( ',' ).filter( Boolean );
const outdir = resolve( args.outdir ?? join( root, 'renders', 'motion-tests' ) );
const ver = args.label ?? 'v1';
await mkdir( outdir, { recursive: true } );

const { createServer } = await import( 'vite' );
const server = await createServer( { root, configFile: join( root, 'vite.config.js' ), logLevel: 'warn', server: { port: Number( args.port ?? 5197 ), strictPort: false, open: false, hmr: false, watch: { ignored: [ '**/*' ] } } } );
// hmr off + no watching: source edits can land while a render runs, and a reload mid-render would kill it
await server.listen();
const base = server.resolvedUrls.local[ 0 ].replace( /\/$/, '' );
if ( /:5180$/.test( base ) ) throw new Error( 'refusing to use port 5180 (reserved for a dev server)' );

const browser = await chromium.launch( {
	headless: true,
	args: [ '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-sandbox' ],
} );

let ff = null;
const summary = [];
try {

	for ( const asset of assets ) for ( const variant of variants ) {

		const page = await browser.newPage( { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 } );
		const errors = [];
		page.on( 'pageerror', ( e ) => errors.push( String( e ) ) );
		page.on( 'console', ( m ) => {

			if ( m.type() === 'error' || m.type() === 'warning' ) errors.push( `${m.type()}: ${m.text()}` );

		} );
		await page.goto( `${base}/motion.html`, { waitUntil: 'load' } );
		try {

			await page.waitForFunction( () => document.documentElement.dataset.ready === '1', null, { timeout: 120000 } );

		} catch ( e ) {

			throw new Error( `motion.html never became ready:\n  ${errors.join( '\n  ' ) || '(no page errors)'}` );

		}

		const name = variant === 'solo' ? asset : `${asset}-${variant}`; // 'solo' = single-clip machines (stair-climber)
		const info = await page.evaluate( ( o ) => window.__motion.setup( o ), { asset, variant, label: variant === 'solo' ? `${asset} ${ver}` : `${asset} ${variant} ${ver}` } );
		console.log( `${name}: ${info.frames} frames (${info.seconds} s), cam ${JSON.stringify( info.camera )}, GPU ${info.gpu}` );
		if ( info.load ) console.log( `  load ${JSON.stringify( info.load )}` );

		if ( args.frames ) {

			const want = new Set( String( args.frames ).split( ',' ).map( Number ) );
			const dir = join( outdir, '_probe' );
			await mkdir( dir, { recursive: true } );
			const last = Math.max( ...want );
			for ( let n = 0; n <= last; n ++ ) {

				const r = await page.evaluate( ( f ) => window.__motion.renderFrame( f, { probe: true } ), n );
				if ( want.has( n ) ) {

					const file = join( dir, `${name}_f${String( n ).padStart( 4, '0' )}.jpg` );
					await writeFile( file, Buffer.from( r.url.slice( r.url.indexOf( ',' ) + 1 ), 'base64' ) );
					console.log( `  ${file}  ${JSON.stringify( r.state )}` );

				}

			}

			await page.close();
			continue;

		}

		const outFile = join( outdir, `${name}.mp4` );
		const dur = info.frames / info.fps;
		ff = spawn( FFMPEG, [ '-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String( info.fps ), '-i', '-',
			'-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', String( info.fps ),
			'-movflags', '+faststart', '-t', dur.toFixed( 4 ), outFile ], { stdio: [ 'pipe', 'inherit', 'inherit' ] } );
		const ffDone = new Promise( ( res, rej ) => ff.on( 'close', ( c ) => ( c === 0 ? res() : rej( new Error( `ffmpeg exited ${c}` ) ) ) ) );
		const log = [];
		const t0 = Date.now();
		for ( let n = 0; n < info.frames; n ++ ) {

			const r = await page.evaluate( ( f ) => window.__motion.renderFrame( f, { probe: true } ), n );
			log.push( { n, ...r.state, ctl: r.ctl } );
			const buf = Buffer.from( r.url.slice( r.url.indexOf( ',' ) + 1 ), 'base64' );
			if ( ! ff.stdin.write( buf ) ) await new Promise( ( res ) => ff.stdin.once( 'drain', res ) );
			if ( n % 120 === 119 || n === info.frames - 1 ) process.stdout.write( `  frame ${n + 1}/${info.frames}  ${( ( n + 1 ) / ( ( Date.now() - t0 ) / 1000 ) ).toFixed( 2 )} fps\n` );

		}

		ff.stdin.end();
		await ffDone;
		ff = null;
		await page.close();

		// contact sheet: the 6 key frames, 3 x 2 at 640x360
		const sel = info.keyFrames.map( ( k ) => `eq(n\\,${k.frame})` ).join( '+' );
		const sheet = join( outdir, `${name}_sheet.jpg` );
		const s = spawnSync( FFMPEG, [ '-y', '-v', 'error', '-i', outFile, '-vf', `select='${sel}',scale=640:360,tile=3x2`, '-frames:v', '1', '-q:v', '3', '-fps_mode', 'vfr', sheet ], { encoding: 'utf8' } );
		if ( s.status !== 0 ) console.log( `  sheet failed: ${s.stderr}` );
		const p = spawnSync( FFPROBE, [ '-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=width,height,r_frame_rate,nb_read_frames,codec_name:format=duration', '-of', 'json', outFile ], { encoding: 'utf8' } );
		const probe = JSON.parse( p.stdout || '{}' );
		await writeFile( join( outdir, `${name}.log.json` ), JSON.stringify( { info, probe, errors, frames: log } ) );
		summary.push( { name, file: outFile, seconds: info.seconds, probe: probe.streams?.[ 0 ], duration: probe.format?.duration, load: info.load, errors: errors.slice( 0, 6 ) } );
		console.log( `  -> ${outFile} in ${( ( Date.now() - t0 ) / 1000 ).toFixed( 1 )} s; ffprobe ${JSON.stringify( probe.streams?.[ 0 ] )} dur ${probe.format?.duration}` );
		if ( errors.length ) console.log( `  page messages:\n    ${errors.slice( 0, 8 ).join( '\n    ' )}` );

	}

} finally {

	if ( ff && ff.exitCode === null ) ff.stdin.end();
	await browser.close();
	await server.close();

}

if ( summary.length ) console.log( JSON.stringify( summary, null, 1 ) );
