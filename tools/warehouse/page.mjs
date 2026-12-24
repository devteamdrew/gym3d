// Shared headless page for the gym tools: one vite server with its OWN dependency cache (two servers on one cache
// crash each other), no file watching, one headless Chromium. Always closes both.
//   await withPage( { path: '/scene.html?ui=0', port, width, height, timeout (s), profile, cache, log }, async ( { page, base, errors } ) => { ... } )
// Two runs at the same time need their own profile and cache names.
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

export const ROOT = resolve( dirname( fileURLToPath( import.meta.url ) ), '../..' );

export async function withPage( o, fn ) {

	const { createServer } = await import( 'vite' );
	const server = await createServer( {
		root: ROOT, configFile: join( ROOT, 'vite.config.js' ), logLevel: 'error',
		cacheDir: join( ROOT, 'node_modules', o.cache ?? '.vite-warehouse' ),
		server: { port: o.port ?? 5240, strictPort: false, open: false, hmr: false, watch: null },
	} );
	let browser;
	const kill = setTimeout( () => {

		console.error( 'TIMEOUT: closing' );
		browser?.close();
		server.close();
		process.exit( 2 );

	}, ( o.timeout ?? 240 ) * 1000 );
	try {

		await server.listen();
		const base = server.resolvedUrls.local[ 0 ].replace( /\/$/, '' );
		// a profile on disk keeps the compiled shaders between runs: only the first start takes minutes
		browser = await chromium.launchPersistentContext( join( ROOT, 'node_modules', '.cache', o.profile ?? 'warehouse-profile' ), {
			headless: true, viewport: { width: o.width ?? 1920, height: o.height ?? 1080 }, deviceScaleFactor: 1,
			args: [ '--use-angle=default', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-sandbox', '--gpu-disk-cache-size-kb=400000' ],
		} );
		const page = browser.pages()[ 0 ] ?? await browser.newPage();
		page.setDefaultTimeout( ( o.timeout ?? 240 ) * 1000 );
		const errors = [];
		page.on( 'pageerror', ( e ) => errors.push( String( e.stack ?? e ) ) );
		page.on( 'console', ( m ) => {

			if ( m.type() === 'error' || m.type() === 'warning' ) errors.push( `${m.type()}: ${m.text()}` );
			else if ( o.log ) console.log( m.text() );

		} );
		await page.goto( base + o.path, { waitUntil: 'commit' } );
		return await fn( { page, base, errors } );

	} finally {

		clearTimeout( kill );
		await browser?.close();
		await server.close();

	}

}
