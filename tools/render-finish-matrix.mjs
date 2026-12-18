#!/usr/bin/env node
// Finish matrix: every house finish preset plus each asset's own finish / option variants, rendered
// per asset from the same camera (studio env, hero view, 1280x720), for side-by-side contact sheets.
//
// One headless Chromium and ONE page serve the whole run (assets x tiles go through window.__gym.setup,
// the page is never reloaded). The Vite server is this script's own, on a free port, with HMR and the
// file watcher off, so a dev server you have running and other edits are left alone.
//
//   node tools/render-finish-matrix.mjs                              every planned asset
//   node tools/render-finish-matrix.mjs --asset iron-plates,dumbbell-rack
//   node tools/render-finish-matrix.mjs --asset iron-plates --only red-black,plate-red   (re-render tiles)
//   node tools/render-finish-matrix.mjs --asset iron-plates --only red-black --out <dir>  (diagnostics)
//
// Output: renders/finish-matrix/<asset>/<tile>.png and renders/finish-matrix/<asset>/manifest.json
// (per tile: label, finish spec, options, bar fit, luminance stats, page errors, seconds).
// Contact sheets are built separately.
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer as createNetServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { PRESETS } from '../src/core/finish-presets.js';

const root = resolve( dirname( fileURLToPath( import.meta.url ) ), '..' );
const outRoot = arg( 'out' ) ? resolve( root, arg( 'out' ) ) : join( root, 'renders', 'finish-matrix' ); // --out <dir> for diagnostics
const W = 1280, H = 720;
const RESET = 'reset'; // asset default finish (finish.js resetFinish), the base for asset-specific variants

const slug = ( s ) => String( s ).toLowerCase().replace( /[^a-z0-9]+/g, '-' ).replace( /^-+|-+$/g, '' );
const HOUSE = PRESETS.map( ( p ) => ( { tile: slug( p.name ), label: p.name, finish: p.name } ) );

// One entry per asset. view: the hero / front-3/4 shot the asset has (iron-plates has no hero: ref-3q).
// bar: barbell racked on the host's default rest (power rack: J-cups; benches: their bar rest).
// base: build options held on every tile (loaded previews). extras: asset-specific finish or option
// variants, each rendered on the asset's default finish (finish 'reset') plus its patch / options.
const PLAN = [
	{ asset: 'power-rack', view: 'hero', bar: 'mens20' },
	{
		// the bar's finish slots (shaft / sleeves): the shaftFinish / sleeveFinish options are
		// only shorthands for its default finish, so the variants are finish patches on the default
		asset: 'olympic-barbell', view: 'hero',
		extras: [
			{ tile: 'shaft-black-zinc', label: 'Shaft: black zinc', patch: { shaft: { type: 'blackZinc', color: '#2d2e31' } } },
			{ tile: 'shaft-ceramicCoat', label: 'Shaft: ceramicCoat', patch: { shaft: { type: 'ceramicCoat', color: '#37506e' } } },
			{ tile: 'shaft-bare-steel', label: 'Shaft: bare steel', patch: { shaft: { type: 'bareSteel', color: '#a9abad' } } },
			{ tile: 'sleeve-zinc', label: 'Sleeves: zinc', patch: { sleeves: { type: 'zinc', color: '#a9b6c4', roughness: 0.4 } } },
		],
	},
	{
		asset: 'iron-plates', view: 'ref-3q', base: { plateColor: 'black', material: 'rubber' },
		extras: [
			{ tile: 'plate-grey', label: 'Plates: grey', opts: { plateColor: 'grey' } },
			{ tile: 'plate-red', label: 'Plates: red', opts: { plateColor: 'red' } },
			{ tile: 'plate-blue', label: 'Plates: blue', opts: { plateColor: 'blue' } },
			{ tile: 'plate-coded', label: 'Plates: colour-coded', opts: { plateColor: 'coded' } },
			{ tile: 'plate-urethane', label: 'Plates: urethane', opts: { material: 'urethane' } },
		],
	},
	{ asset: 'olympic-flat-bench', view: 'hero', bar: 'mens20' },
	{ asset: 'olympic-incline-bench', view: 'hero', bar: 'mens20' },
	{ asset: 'olympic-decline-bench', view: 'hero', bar: 'mens20' },
	{ asset: 'adjustable-bench', view: 'hero' },
	{
		asset: 'lifting-platform', view: 'hero',
		extras: [
			{ tile: 'wood-light-birch', label: 'Wood: light birch', patch: { wood: { type: 'wood', color: '#dcc29a' } } },
			{ tile: 'wood-oak', label: 'Wood: oak', patch: { wood: { type: 'wood', color: '#9e7444' } } },
			{ tile: 'wood-walnut', label: 'Wood: walnut', patch: { wood: { type: 'wood', color: '#8a6240' } } },
			{ tile: 'wood-dark-stain', label: 'Wood: dark stain', patch: { wood: { type: 'wood', color: '#5e3f27' } } },
		],
	},
	{
		asset: 'dumbbell-rack', view: 'hero', base: { load: 'lb-5-50', headColor: 'black' },
		extras: [
			{ tile: 'heads-grey', label: 'Heads: grey', opts: { headColor: 'grey' } },
			{ tile: 'heads-red', label: 'Heads: red', opts: { headColor: 'red' } },
			{ tile: 'heads-blue', label: 'Heads: blue', opts: { headColor: 'blue' } },
		],
	},
	{ asset: 'lat-pulldown', view: 'hero' },
	{ asset: 'smith-machine', view: 'hero' },
	{ asset: 'cable-crossover', view: 'hero' },
	{ asset: 'leg-press-45', view: 'hero' },
	{ asset: 'plate-tree', view: 'hero', base: { load: 'catalogue' } },
	{ asset: 'iso-row', view: 'hero', base: { load: 3 } },
	{ asset: 'hack-squat', view: 'hero', base: { load: 'working' } },
];

function arg( name ) {

	const i = process.argv.indexOf( `--${name}` );
	return i >= 0 && process.argv[ i + 1 ] && ! process.argv[ i + 1 ].startsWith( '--' ) ? process.argv[ i + 1 ] : null;

}

/** House presets first (their finish is the preset name), then the asset's own variants. */
function tilesFor( plan ) {

	return [
		...HOUSE.map( ( t ) => ( { ...t, opts: {} } ) ),
		...( plan.extras ?? [] ).map( ( e ) => ( { tile: e.tile, label: e.label, finish: RESET, patch: e.patch, opts: e.opts ?? {} } ) ),
	];

}

/** A free TCP port, so this server never collides with another server. */
function freePort() {

	return new Promise( ( res, rej ) => {

		const s = createNetServer();
		s.unref();
		s.on( 'error', rej );
		s.listen( 0, '127.0.0.1', () => {

			const p = s.address().port;
			s.close( () => res( p ) );

		} );

	} );

}

const assetFilter = arg( 'asset' )?.split( ',' ) ?? null;
const onlyTiles = arg( 'only' )?.split( ',' ) ?? null;
const plans = PLAN.filter( ( p ) => ! assetFilter || assetFilter.includes( p.asset ) );
if ( ! plans.length ) {

	console.error( `no planned asset matches --asset ${assetFilter}` );
	process.exit( 2 );

}

const { createServer } = await import( 'vite' );
const port = await freePort();
const server = await createServer( {
	root,
	configFile: join( root, 'vite.config.js' ),
	logLevel: 'warn',
	server: { port, strictPort: true, open: false, hmr: false, watch: null },
} );
await server.listen();
const base = server.resolvedUrls.local[ 0 ].replace( /\/$/, '' );
console.log( `vite (private, hmr off, no watcher) at ${base}` );

const runStart = performance.now();
const summary = { images: 0, blank: 0, failed: [], skipped: [] };
const browser = await chromium.launch( {
	headless: true,
	args: [ '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist' ],
} );

try {

	const page = await browser.newPage( { viewport: { width: W, height: H }, deviceScaleFactor: 1 } );
	const pageErrors = [];
	page.on( 'pageerror', ( e ) => pageErrors.push( String( e ) ) );
	page.on( 'console', ( m ) => {

		if ( m.type() === 'error' ) pageErrors.push( m.text() );

	} );
	await page.goto( `${base}/?asset=${plans[ 0 ].asset}&env=studio&view=hero&ui=0&turntable=0`, { waitUntil: 'load' } );
	await page.waitForFunction( () => document.documentElement.dataset.ready === '1', null, { timeout: 120000 } );
	console.log( `GPU: ${( await page.evaluate( () => window.__gym.info() ) ).renderer}` );

	for ( const plan of plans ) {

		const dir = join( outRoot, plan.asset );
		await mkdir( dir, { recursive: true } );
		const tiles = tilesFor( plan ).filter( ( t ) => ! onlyTiles || onlyTiles.includes( t.tile ) );
		const manifest = { asset: plan.asset, view: plan.view, env: 'studio', size: [ W, H ], bar: plan.bar ?? null, base: plan.base ?? {}, tiles: [] };
		let lastOptsKey = null; // options are only sent when they change (a build option rebuilds the asset)
		let assetFailed = null;

		for ( const t of tiles ) {

			const opts = { ...( plan.base ?? {} ), ...t.opts };
			const optsKey = JSON.stringify( opts );
			const sendOpts = optsKey !== lastOptsKey ? opts : undefined;
			lastOptsKey = optsKey;
			pageErrors.length = 0;
			const t0 = performance.now();

			const r = await page.evaluate( async ( o ) => {

				const g = window.__gym;
				if ( o.reset ) g.finish( 'reset' ); // asset default first; a preset name below resets anyway
				const st = await g.setup( { asset: o.asset, env: 'studio', fallback: false, finish: o.finish, options: o.options, bar: o.bar, rest: o.rest } );
				if ( st.error ) return { error: st.error };
				if ( o.patch ) g.finish( o.patch );
				await g.viewer.compile();
				const f = o.bar ? g.fit() : null;
				const fit = f ? { pass: f.pass, gapL: f.contact?.left, gapR: f.contact?.right, collars: f.collarClearance, issues: f.issues } : null;
				const finish = g.getFinish();
				const gpu = g.info().renderer;
				const url = g.shot( o.view ); // same hero camera for every tile of an asset
				const img = new Image();
				img.src = url;
				await img.decode();
				const c = document.createElement( 'canvas' );
				c.width = 160; c.height = 90;
				const cx = c.getContext( '2d' );
				cx.drawImage( img, 0, 0, 160, 90 );
				const d = cx.getImageData( 0, 0, 160, 90 ).data;
				let sum = 0, sq = 0;
				const n = d.length / 4;
				for ( let i = 0; i < d.length; i += 4 ) {

					const l = ( 0.2126 * d[ i ] + 0.7152 * d[ i + 1 ] + 0.0722 * d[ i + 2 ] ) / 255;
					sum += l; sq += l * l;

				}

				const mean = sum / n;
				return {
					png: url.split( ',' )[ 1 ], w: img.width, h: img.height, mean, std: Math.sqrt( Math.max( 0, sq / n - mean * mean ) ),
					gpu, fit, finish: finish ? JSON.stringify( finish ) : null, rest: st.rest ?? null,
				};

			}, { asset: plan.asset, view: plan.view, finish: t.finish === RESET ? undefined : t.finish, reset: t.finish === RESET, patch: t.patch, options: sendOpts, bar: plan.bar ?? null, rest: undefined } );

			const secs = ( performance.now() - t0 ) / 1000;
			const entry = { tile: t.tile, label: t.label, finish: t.finish === RESET ? `asset default${t.patch ? ' + ' + JSON.stringify( t.patch ) : ''}` : t.finish, options: opts, file: `${t.tile}.png`, seconds: +secs.toFixed( 2 ), pageErrors: [ ...pageErrors ] };

			if ( r.error ) {

				entry.error = r.error;
				console.log( `FAIL ${plan.asset} ${t.tile}: build error (asset skipped)\n${r.error}` );
				manifest.tiles.push( entry );
				assetFailed = r.error;
				break;

			}

			const file = join( dir, entry.file );
			await writeFile( file, Buffer.from( r.png, 'base64' ) );
			const blank = r.mean < 0.01 || r.std < 0.01;
			Object.assign( entry, { mean: +r.mean.toFixed( 4 ), std: +r.std.toFixed( 4 ), blank, fit: r.fit, rest: r.rest, finishJson: r.finish, gpu: r.gpu } );
			manifest.tiles.push( entry );
			summary.images ++;
			if ( blank ) { summary.blank ++; summary.failed.push( `${plan.asset}/${t.tile} BLANK` ); }
			if ( pageErrors.length ) summary.failed.push( `${plan.asset}/${t.tile} page errors: ${pageErrors.length}` );
			console.log( `${blank ? 'BLANK' : 'ok   '} ${plan.asset}/${entry.file}  ${secs.toFixed( 2 )}s  mean ${r.mean.toFixed( 3 )} std ${r.std.toFixed( 3 )}${r.fit ? `  bar ${r.fit.pass ? 'PASS' : 'FAIL'}` : ''}${pageErrors.length ? `  errors ${pageErrors.length}` : ''}` );

		}

		if ( assetFailed ) summary.skipped.push( `${plan.asset}: ${assetFailed.split( '\n' )[ 0 ]}` );
		await writeFile( join( dir, 'manifest.json' ), JSON.stringify( manifest, null, 2 ) );

	}

} finally {

	await browser.close();
	await server.close();

}

const total = ( performance.now() - runStart ) / 1000;
console.log( `\n${summary.images} images in ${total.toFixed( 1 )} s (${( total / Math.max( 1, summary.images ) ).toFixed(2 )} s per image incl. setup) -> ${outRoot}` );
if ( summary.skipped.length ) console.log( `SKIPPED assets:\n  ${summary.skipped.join( '\n  ' )}` );
if ( summary.failed.length ) console.log( `FLAGGED tiles:\n  ${summary.failed.join( '\n  ' )}` );
if ( summary.blank ) process.exitCode = 1;
