// Shared by tools/render-tour.mjs and tools/tour-*.mjs: arguments, the tour page in headless Chromium on its own
// vite server (port 5241+, own cache, no file watching), and the raw frame sink the page posts to.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve( dirname( fileURLToPath( import.meta.url ) ), '..' );
export const FFMPEG = process.env.FFMPEG ?? 'ffmpeg'; // on the PATH, or name it in FFMPEG
/** Chunk files: always the same place, so a run can be resumed (about 1 GB for the final preset). */
export const WORK = process.env.TOUR_WORK ?? join( ROOT, 'renders', 'tour', '_work' );

export function parseArgs( argv = process.argv.slice( 2 ) ) {

	const a = {};
	for ( let i = 0; i < argv.length; i ++ ) {

		if ( ! argv[ i ].startsWith( '--' ) ) continue;
		const k = argv[ i ].slice( 2 ), v = argv[ i + 1 ];
		if ( v === undefined || v.startsWith( '--' ) ) a[ k ] = true;
		else { a[ k ] = v; i ++; }

	}

	return a;

}

/** Hash of everything the picture depends on (src/** and tour.html). */
export function sourceHash( root = ROOT ) {

	const h = createHash( 'sha1' );
	const walk = ( d ) => { for ( const e of readdirSync( d, { withFileTypes: true } ).sort( ( a, b ) => ( a.name < b.name ? - 1 : 1 ) ) ) { const p = join( d, e.name ); if ( e.isDirectory() ) walk( p ); else { h.update( p.slice( root.length ) ); h.update( readFileSync( p ) ); } } };
	walk( join( root, 'src' ) );
	h.update( readFileSync( join( root, 'tour.html' ) ) );
	return h.digest( 'hex' ).slice( 0, 10 );

}

/** A frozen copy of the sources in renders/tour/_snap/<key>, so a long render is not touched by later edits
 *  (inside the project, so that the packages are found). */
export function freeze( key ) {

	const dir = join( ROOT, 'renders', 'tour', '_snap', key );
	if ( existsSync( join( dir, 'tour.html' ) ) ) return dir; // kept: a second process and a resumed run must use the same sources
	mkdirSync( dir, { recursive: true } );
	cpSync( join( ROOT, 'src' ), join( dir, 'src' ), { recursive: true } );
	cpSync( join( ROOT, 'package.json' ), join( dir, 'package.json' ) );
	cpSync( join( ROOT, 'tour.html' ), join( dir, 'tour.html' ) ); // last: marks the copy as complete
	return dir;

}

export async function openTour( { root = ROOT, port = 5241, load = {}, onFrame = null, log = console.log } = {} ) {

	const { createServer } = await import( 'vite' );
	const { chromium } = await import( 'playwright' );
	const sink = { name: 'tour-frames', configureServer( s ) {

		s.middlewares.use( '/__frame', ( req, res ) => {

			const n = Number( new URLSearchParams( req.url.split( '?' )[ 1 ] ).get( 'n' ) ), parts = [];
			req.on( 'data', ( d ) => parts.push( d ) );
			req.on( 'end', async () => {

				try { await onFrame?.( n, Buffer.concat( parts ) ); res.end( 'ok' ); } catch ( e ) { res.statusCode = 500; res.end( String( e ) ); }

			} );

		} );

	} };
	let server;
	for ( let p = port; ; p ++ ) {

		try {

			server = await createServer( { root, configFile: false, logLevel: 'error', cacheDir: join( ROOT, 'node_modules', `.vite-tour-${p}` ), plugins: [ sink ], optimizeDeps: { include: [ 'three', 'three/addons/postprocessing/Pass.js', 'three/addons/postprocessing/EffectComposer.js' ] },
				server: { port: p, strictPort: true, open: false, hmr: false, watch: null, fs: { strict: false } } } );
			await server.listen();
			break;

		} catch ( e ) { await server?.close().catch( () => {} ); if ( p > port + 6 || ! /port/i.test( String( e ) ) ) throw e; }

	}

	// a kept profile per port: compiled shaders stay in its disk cache (the first start takes minutes, later ones far less)
	const profile = join( process.env.LOCALAPPDATA ?? join( ROOT, 'node_modules' ), 'gym3d-tour', `profile-${server.config.server.port}` );
	const browser = await chromium.launchPersistentContext( profile, { headless: true, channel: 'chromium', viewport: { width: 640, height: 360 }, args: [ `--use-angle=${process.platform === 'win32' ? 'd3d11' : 'default'}`, '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-sandbox', '--gpu-disk-cache-size-kb=1048576', '--gpu-program-cache-size-kb=262144', '--js-flags=--max-old-space-size=4096' ] } );
	const close = async () => { await browser.close().catch( () => {} ); await server.close().catch( () => {} ); };
	try {

		const page = browser.pages()[ 0 ] ?? await browser.newPage();
		const errors = [];
		page.on( 'pageerror', ( e ) => errors.push( String( e ) ) );
		const t00 = Date.now();
		page.on( 'console', ( m ) => { if ( m.text().startsWith( '[tour]' ) ) log( `${( ( Date.now() - t00 ) / 1000 ).toFixed( 1 )} s ${m.text()}` ); if ( m.type() === 'error' || ( m.type() === 'warning' && /WebGL|THREE|shader/i.test( m.text() ) ) ) errors.push( m.text().slice( 0, 600 ) ); } );
		await page.goto( `${server.resolvedUrls.local[ 0 ]}tour.html`, { waitUntil: 'load', timeout: 180000 } );
		await page.waitForFunction( () => document.documentElement.dataset.ready === '1', null, { timeout: 4000 } ).catch( () => { throw new Error( `tour.html did not start:\n  ${errors.join( '\n  ' )}` ); } );
		const t0 = Date.now();
		const info = await page.evaluate( ( o ) => window.__tour.load( o ), load );
		log( `scene ready in ${( ( Date.now() - t0 ) / 1000 ).toFixed( 1 )} s: ${info.pieces} pieces in ${info.slots} slots, ${info.issues.length} issues` );
		return { page, browser, server, info, errors, close };

	} catch ( e ) { await close(); throw e; }

}
