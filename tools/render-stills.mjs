#!/usr/bin/env node
// Render named views of an asset to PNG with headless Chromium (the project's
// own playwright package) against a Vite dev server this script starts itself
// (or an existing server via --url).
//
//   node tools/render-stills.mjs --asset _calibration --label v1
//   npm run stills -- --asset _calibration --label v1 --envs studio,gym --views front,closeup
//
// Options:
//   --asset <id>         asset id (default _calibration)
//   --label <name>       output folder label (default v1) -> renders/<asset>/<label>/<env>-<view>[-fallback].png
//   --envs a,b           environment presets (default studio,gym)
//   --views a,b          view names (default: the asset's standard five + meta extras)
//   --width/--height     CSS viewport (default 1920x1080)
//   --scale <n>          device pixel ratio -> output is width*scale px (default 1)
//   --fallback           render with the plain fallback materials
//   --finish <spec>      finish variant: a preset name ("Stealth Black", "platinum-navy") or a JSON
//                        finish spec ('{"frame":"#c4471c","metal":"brass"}'); see src/core/finish.js.
//                        Use a new --label per variant (e.g. --label finish-check/stealth).
//   --bar <variant>      composite: put a barbell (mens20 | womens15) on the host's bar rest
//                        (src/core/fit.js); output goes to renders/fit/<asset>/<label>/ and the
//                        fit-contact-left/right and fit-top-left/right views become available
//   --rest <name>        bar rest (default: the host's default rest), e.g. jcup-6, safety, hook-2
//   --opt key=value      build option or control value, repeatable: --opt pull=1 --opt cutaway=true
//                        --opt backAngle=75. Live controls (meta.controls, CONVENTIONS.md "Controls") go
//                        through their setter, everything else rebuilds the asset with the option.
//                        Values: true/false, numbers, JSON ({...} / [...]) or plain strings.
//   --out <dir>          output folder under renders/ (default <asset>/<label>, with --bar fit/<asset>/<label>)
//   --url <base>         use an already-running dev/preview server
//   --headed             show the browser window (debugging)
//
// Every image is checked for "black / blank" output (mean + std of luminance);
// the run fails loudly if WebGL did not really render.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = resolve( dirname( fileURLToPath( import.meta.url ) ), '..' );

function parseArgs( argv ) {

	const a = { asset: '_calibration', label: 'v1', envs: 'studio,gym', width: 1920, height: 1080, scale: 1 };
	for ( let i = 0; i < argv.length; i ++ ) {

		const k = argv[ i ];
		if ( ! k.startsWith( '--' ) ) continue;
		const key = k.slice( 2 );
		const next = argv[ i + 1 ];
		if ( key === 'opt' ) {

			// repeatable: --opt key=value
			if ( next === undefined || next.startsWith( '--' ) || ! next.includes( '=' ) ) {

				console.error( `--opt needs key=value (got "${next ?? ''}")` );
				process.exit( 2 );

			}

			const at = next.indexOf( '=' );
			( a.opt ??= {} )[ next.slice( 0, at ) ] = parseOptValue( next.slice( at + 1 ) );
			i ++;

		} else if ( next === undefined || next.startsWith( '--' ) ) a[ key ] = true;
		else {

			a[ key ] = next;
			i ++;

		}

	}

	return a;

}

/** --opt value: true/false, numbers, JSON objects/arrays, else the plain string. */
function parseOptValue( v ) {

	if ( v === 'true' ) return true;
	if ( v === 'false' ) return false;
	if ( v !== '' && /^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i.test( v ) ) return Number( v );
	if ( /^[[{]/.test( v ) ) {

		try {

			return JSON.parse( v );

		} catch {

			return v;

		}

	}

	return v;

}

const args = parseArgs( process.argv.slice( 2 ) );
const buildOpts = args.opt ?? null;
if ( args.finish === true ) {

	console.error( '--finish needs a value: a preset name or a JSON finish spec' );
	process.exit( 2 );

}

const finishSpec = args.finish ? String( args.finish ) : null;
const barVariant = args.bar ? ( args.bar === true ? 'mens20' : String( args.bar ) ) : null;
const restName = args.rest && args.rest !== true ? String( args.rest ) : null;
const W = Number( args.width ), H = Number( args.height ), S = Number( args.scale );

let server = null;
let base = args.url;
if ( ! base ) {

	const { createServer } = await import( 'vite' );
	server = await createServer( { root, configFile: join( root, 'vite.config.js' ), logLevel: 'warn', server: { port: 5199, strictPort: false, open: false } } );
	await server.listen();
	base = server.resolvedUrls.local[ 0 ];

}

base = base.replace( /\/$/, '' );

// GPU-backed WebGL in headless Chromium (ANGLE). SwiftShader stays as a fallback.
const browser = await chromium.launch( {
	headless: ! args.headed,
	args: [ '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox' ],
} );

const outDir = args.out && args.out !== true ? join( root, 'renders', String( args.out ) )
	: barVariant ? join( root, 'renders', 'fit', args.asset, String( args.label ) ) : join( root, 'renders', args.asset, String( args.label ) );
await mkdir( outDir, { recursive: true } );
const manifest = { asset: args.asset, label: args.label, base, size: [ W * S, H * S ], fallback: !! args.fallback, finish: finishSpec, bar: barVariant, rest: restName, options: buildOpts, created: new Date().toISOString(), images: [] };
let failed = 0;

try {

	const page = await browser.newPage( { viewport: { width: W, height: H }, deviceScaleFactor: S } );
	const errors = [];
	page.on( 'pageerror', ( e ) => errors.push( String( e ) ) );
	page.on( 'console', ( m ) => {

		if ( m.type() === 'error' ) errors.push( m.text() );

	} );

	for ( const env of String( args.envs ).split( ',' ) ) {

		const url = `${base}/?asset=${encodeURIComponent( args.asset )}&env=${env}&view=front&ui=0&turntable=0${args.fallback ? '&fallback=1' : ''}${finishSpec ? `&finish=${encodeURIComponent( finishSpec )}` : ''}${barVariant ? `&bar=${barVariant}${restName ? `&rest=${encodeURIComponent( restName )}` : ''}` : ''}`;
		await page.goto( url, { waitUntil: 'load', timeout: 180000 } );
		await page.waitForFunction( () => document.documentElement.dataset.ready === '1', null, { timeout: 120000 } );
		const state = await page.evaluate( ( o ) => window.__gym.setup( o ), { asset: args.asset, env, fallback: !! args.fallback, finish: finishSpec ?? undefined, ...( buildOpts ? { options: buildOpts } : {} ), ...( barVariant ? { bar: barVariant, rest: restName ?? undefined } : {} ) } );
		if ( state.error ) throw new Error( `asset "${args.asset}" failed to build in the viewer:\n${state.error}` );
		if ( buildOpts ) {

			const ctl = await page.evaluate( () => window.__gym.controls().values );
			manifest.controls = ctl;
			console.log( `[${env}] options ${JSON.stringify( buildOpts )} -> controls ${JSON.stringify( ctl )}` );

		}
		if ( barVariant ) {

			if ( ! state.bar ) throw new Error( `--bar: "${args.asset}" has no bar rests` );
			const fit = await page.evaluate( () => window.__gym.fit() );
			manifest.fit = { rest: state.rest, pass: fit.pass, contact: fit.contact, collarClearance: fit.collarClearance, issues: fit.issues };
			console.log( `[${env}] bar ${state.bar} on ${state.rest}: fit ${fit.pass ? 'PASS' : 'FAIL'}  gap L/R ${fit.contact.left}/${fit.contact.right} mm  collars ${fit.collarClearance.left}/${fit.collarClearance.right} mm` );

		}

		const info = await page.evaluate( () => window.__gym.info() );
		manifest.gpu = info.renderer;
		console.log( `[${env}] GPU: ${info.renderer}  canvas ${info.size.join( 'x' )}` );
		const views = args.views ? String( args.views ).split( ',' ) : state.views;

		for ( const view of views ) {

			const res = await page.evaluate( async ( v ) => {

				const url = window.__gym.shot( v );
				// luminance stats on a downscaled copy: catches black / blank renders
				const img = new Image();
				img.src = url;
				await img.decode();
				const c = document.createElement( 'canvas' );
				c.width = 160; c.height = 90;
				const g = c.getContext( '2d' );
				g.drawImage( img, 0, 0, 160, 90 );
				const d = g.getImageData( 0, 0, 160, 90 ).data;
				let sum = 0, sq = 0;
				const n = d.length / 4;
				for ( let i = 0; i < d.length; i += 4 ) {

					const l = ( 0.2126 * d[ i ] + 0.7152 * d[ i + 1 ] + 0.0722 * d[ i + 2 ] ) / 255;
					sum += l; sq += l * l;

				}

				const mean = sum / n;
				return { url, mean, std: Math.sqrt( Math.max( 0, sq / n - mean * mean ) ), w: img.width, h: img.height };

			}, view );

			const name = `${env}-${view}${args.fallback ? '-fallback' : ''}.png`;
			const file = join( outDir, name );
			await writeFile( file, Buffer.from( res.url.split( ',' )[ 1 ], 'base64' ) );
			const blank = res.mean < 0.01 || res.std < 0.01;
			if ( blank ) failed ++;
			manifest.images.push( { env, view, file: name, width: res.w, height: res.h, meanLuma: + res.mean.toFixed( 4 ), stdLuma: + res.std.toFixed( 4 ), blank } );
			console.log( `${blank ? 'BLANK' : 'ok   '} ${name}  ${res.w}x${res.h}  mean ${res.mean.toFixed( 3 )} std ${res.std.toFixed( 3 )}` );

		}

	}

	if ( errors.length ) {

		manifest.errors = errors;
		console.log( `page errors:\n  ${errors.join( '\n  ' )}` );

	}

} finally {

	await writeFile( join( outDir, args.fallback ? 'manifest-fallback.json' : 'manifest.json' ), JSON.stringify( manifest, null, 2 ) );
	await browser.close();
	if ( server ) await server.close();

}

console.log( `${manifest.images.length} stills -> ${outDir}` );
if ( failed || manifest.errors?.length ) {

	console.error( `FAILED: ${failed} blank image(s), ${manifest.errors?.length ?? 0} page error(s)` );
	process.exit( 1 );

}
