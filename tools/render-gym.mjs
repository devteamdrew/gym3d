#!/usr/bin/env node
// Render the named camera shots of a gym (src/gyms/<name>.js) and a plan from above, with headless Chromium.
//   npm run gym:stills -- <name> [--shots wide,rack] [--width 1920 --height 1080] [--no-plan] [--out <dir>]
// Writes renders/gyms/<name>/<shot>.jpg and plan.png. Exit code 1 when the page reports an error or a picture comes out blank.
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const ROOT = resolve( dirname( fileURLToPath( import.meta.url ) ), '..' );
const a = { width: 1920, height: 1080, port: 5232, timeout: 600 }, names = [];
for ( let argv = process.argv.slice( 2 ); argv.length; ) {

	const k = argv.shift();
	if ( ! k.startsWith( '--' ) ) names.push( k );
	else a[ k.slice( 2 ) ] = argv[ 0 ] === undefined || argv[ 0 ].startsWith( '--' ) ? true : argv.shift();

}

const [ name ] = names;
if ( ! name || ! existsSync( join( ROOT, 'src/gyms', `${name}.js` ) ) ) {

	console.error( `${name ? `There is no src/gyms/${name}.js.` : 'Usage: npm run gym:stills -- <name>'}\nGyms: ${readdirSync( join( ROOT, 'src/gyms' ) ).filter( ( f ) => f.endsWith( '.js' ) ).map( ( f ) => f.slice( 0, - 3 ) ).join( ', ' )}` );
	process.exit( 2 );

}

const dir = a.out ? resolve( String( a.out ) ) : join( ROOT, 'renders', 'gyms', name );
await mkdir( dir, { recursive: true } );
// its own dependency cache: two dev servers on one cache get in each other's way; no config file, so that watch: null holds
const server = await createServer( { root: ROOT, configFile: false, logLevel: 'error', optimizeDeps: { entries: [ 'gym.html' ] }, cacheDir: join( ROOT, 'node_modules', '.vite-gym-stills' ), server: { port: Number( a.port ), strictPort: false, open: false, hmr: false, watch: null } } );
let browser, failed = 0;
try {

	await server.listen();
	browser = await chromium.launch( { headless: true, args: [ '--use-angle=default', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox' ] } );
	const page = await browser.newPage( { viewport: { width: Number( a.width ), height: Number( a.height ) }, deviceScaleFactor: 1 } ), errors = [];
	page.on( 'pageerror', ( e ) => errors.push( String( e.stack ?? e ) ) );
	page.on( 'console', ( m ) => m.type() === 'error' && errors.push( m.text() ) );
	const t0 = Date.now();
	await page.goto( `${server.resolvedUrls.local[ 0 ]}gym.html?gym=${name}&ui=0&pr=1&hold=1`, { waitUntil: 'commit', timeout: a.timeout * 1000 } );
	await page.waitForFunction( () => document.documentElement.dataset.ready === '1' || /could not be built/.test( document.getElementById( 'message' )?.textContent ), null, { timeout: a.timeout * 1000 } );
	if ( ! await page.evaluate( () => !! window.__gym ) ) throw new Error( `the page could not build the gym: ${await page.evaluate( () => document.getElementById( 'message' ).innerText )}` );
	const info = await page.evaluate( () => window.__gym.info() );
	console.log( `${info.name}: ${info.pieces} pieces, open after ${( ( Date.now() - t0 ) / 1000 ).toFixed( 1 )} s (files ${info.timings.filesMs} ms, build ${info.timings.buildMs} ms, shaders ${info.timings.compileMs} ms, light ${info.timings.bakeMs} ms), ${info.programs} programs, ${info.calls} draw calls, ${( info.triangles / 1e6 ).toFixed( 1 )} M triangles` );
	const all = await page.evaluate( () => window.__gym.shots ), want = a.shots ? String( a.shots ).split( ',' ) : all;
	const save = async ( file, url ) => {

		const buf = Buffer.from( url.split( ',' )[ 1 ], 'base64' );
		if ( buf.length < 20000 ) {

			failed ++;
			console.error( `${file} looks blank` );

		}

		await writeFile( join( dir, file ), buf );
		console.log( join( dir, file ) );

	};

	for ( const s of want ) {

		if ( all.includes( s ) ) await save( `${s}.jpg`, await page.evaluate( ( k ) => window.__gym.shot( k ), s ) );
		else {

			failed ++;
			console.error( `no shot "${s}" (it has: ${all.join( ', ' )})` );

		}

	}

	if ( ! a[ 'no-plan' ] ) await save( 'plan.png', await page.evaluate( () => window.__gym.drawPlan() ) );
	if ( a.perf ) console.log( `${await page.evaluate( () => window.__gym.perf() )} ms per frame at ${a.width} x ${a.height}` );
	if ( errors.length ) {

		failed ++;
		console.error( `The page reported:\n  ${[ ...new Set( errors ) ].slice( 0, 12 ).map( ( e ) => e.slice( 0, 600 ) ).join( '\n  ' )}` );

	}

} catch ( e ) {

	failed ++;
	console.error( e.message );

} finally {

	await browser?.close();
	await server.close();

}

process.exit( failed ? 1 : 0 );
