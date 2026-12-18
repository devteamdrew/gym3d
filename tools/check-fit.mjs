#!/usr/bin/env node
// Barbell fit tests (src/core/fit.js): every host bar rest x both barbell variants,
// measured against the real host geometry. Runs in node through Vite's SSR loader.
//
//   node tools/check-fit.mjs            pass/fail table, exit 1 on any failure
//   node tools/check-fit.mjs --json     also write renders/fit/check-fit.json
//   node tools/check-fit.mjs --all      every rack J-cup hole (1-17) instead of default/high/low
//   node tools/check-fit.mjs --viewer   also test the viewer in headless Chromium: ?bar=&rest= composite
//                                       URL (re-hangs the J-cups), the Bar panel, and the build-error guard
//                                       (a throw-away asset that throws in build() is registered at runtime,
//                                       picked, then the picker moves on to a real asset)
//
// Columns (mm): contact gap per side (+ floats, - sinks), collar face clearance to each
// cradle's outer face, smallest shaft (outside the cradles) / collar / sleeve clearance to
// anything ("clear" = nothing within 50 mm of the bar surface), tilt (deg).
// Self-tests first: a bar nudged off its seat must fail, or the checker is broken.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve( dirname( fileURLToPath( import.meta.url ) ), '..' );
const argv = process.argv.slice( 2 );
const vite = await createServer( { root, configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true } } );

const realWarn = console.warn;
console.warn = () => {}; // asset build chatter

let failed = 0;
const rows = [];
const selfTests = [];
const layoutRows = [];
let FIT_LIMITS_OUT = null;
try {

	const fit = await vite.ssrLoadModule( '/src/core/fit.js' );
	FIT_LIMITS_OUT = fit.FIT_LIMITS;
	const load = async ( id ) => ( await vite.ssrLoadModule( `/src/assets/${id}/index.js` ) ).build;
	const buildBar = await load( 'olympic-barbell' );
	const bars = { mens20: buildBar( { variant: 'mens20' } ), womens15: buildBar( { variant: 'womens15' } ) };

	// [host id, build options, rest name]
	const cases = [];
	const rackDefault = 6, rackHigh = 1, rackLow = 12, safetyHole = 14;
	const holes = argv.includes( '--all' ) ? Array.from( { length: 17 }, ( _, i ) => i + 1 ) : [ rackDefault, rackHigh, rackLow ];
	for ( const h of holes ) {

		// keep J-cups and safeties >= RACK_MIN_HOLES_APART (2) holes apart (the J-cup sleeve hits the safety
		// end plate otherwise): safeties two holes under low J-cups, or two above the lowest two holes
		const sh = h <= safetyHole - 2 ? safetyHole : ( h + 2 <= 17 ? h + 2 : h - 2 );
		cases.push( [ 'power-rack', { jcupHole: h, safetyHole: sh }, `jcup-${h}` ] );

	}

	cases.push( [ 'power-rack', { jcupHole: rackDefault, safetyHole }, 'safety' ] );
	for ( const id of [ 'olympic-flat-bench', 'olympic-incline-bench', 'olympic-decline-bench' ] ) for ( const r of [ 'hook-1', 'hook-2', 'hook-3' ] ) cases.push( [ id, {}, r ] );
	for ( const r of [ 'hook-1', 'hook-2', 'hook-3', 'front-1', 'front-2', 'front-3', 'catch' ] ) cases.push( [ 'military-bench', {}, r ] );
	for ( const r of [ 'rail', 'rail-front', 'rail-back' ] ) cases.push( [ 'preacher-curl-bench', {}, r ] );

	// self-tests: the checker must catch a floating, a sinking and a clashing bar
	{

		const host = ( await load( 'olympic-flat-bench' ) )( {} );
		const bar = bars.mens20;
		const expect = ( name, fn, re ) => {

			fit.placeBar( bar, host, 'hook-2' );
			fn();
			bar.updateMatrixWorld( true );
			const r = fit.checkFit( bar, host, 'hook-2', { place: false } );
			const ok = ! r.pass && r.issues.some( ( i ) => re.test( i ) );
			selfTests.push( { name, ok, issues: r.issues } );
			if ( ! ok ) failed ++;

		};

		expect( 'bar 2 mm high -> floats', () => ( bar.position.y += 0.002 ), /floats/ );
		expect( 'bar 2 mm low -> sinks', () => ( bar.position.y -= 0.002 ), /sinks/ );
		expect( 'bar 0.6 deg tilt -> tilted', () => bar.rotateZ( 0.0105 ), /tilted/ );
		expect( 'bar 640 mm off-centre -> collar clash', () => ( bar.position.x += 0.64 ), /collar|intersects/ );
		expect( 'bar 60 mm low and back -> frame clip', () => {

			bar.position.y -= 0.06;
			bar.position.z -= 0.03;

		}, /intersects|sinks/ );

	}

	// rack layout rule (fit.checkRackLayout): J-cups and safeties >= 2 holes apart; must pass and fail
	{

		const rack = await load( 'power-rack' );
		const lay = ( o ) => fit.checkRackLayout( rack( o ) );
		const t = ( name, r, wantPass ) => {

			const ok = !! r && r.pass === wantPass && ( wantPass || /hole/.test( r.issues[ 0 ] ?? '' ) );
			selfTests.push( { name, ok, issues: r?.issues ?? [ 'no layout report' ] } );
			if ( ! ok ) failed ++;

		};

		t( 'rack layout J-cups 6 / safeties 14 -> pass', lay( { jcupHole: 6, safetyHole: 14 } ), true );
		t( 'rack layout J-cups 12 / safeties 14 (2 apart) -> pass', lay( { jcupHole: 12, safetyHole: 14 } ), true );
		t( 'rack layout J-cups 13 / safeties 14 (1 apart) -> fail', lay( { jcupHole: 13, safetyHole: 14 } ), false );
		t( 'rack layout J-cups 14 / safeties 14 (same hole) -> fail', lay( { jcupHole: 14, safetyHole: 14 } ), false );
		t( 'rack layout: a bench is not a rack -> null', fit.checkRackLayout( ( await load( 'olympic-flat-bench' ) )( {} ) ) === null ? { pass: true, issues: [] } : null, true );

	}

	const hosts = new Map();
	for ( const [ id, opts, rest ] of cases ) {

		const key = id + JSON.stringify( opts );
		if ( ! hosts.has( key ) ) {

			const h = ( await load( id ) )( opts );
			hosts.set( key, h );
			const lay = fit.checkRackLayout( h );
			if ( lay ) {

				layoutRows.push( { hostId: id, opts, ...lay } );
				if ( ! lay.pass ) failed ++;

			}

		}
		const host = hosts.get( key );
		for ( const [ variant, bar ] of Object.entries( bars ) ) {

			const t = performance.now();
			const r = fit.checkFit( bar, host, rest );
			r.hostId = id;
			r.ms = Math.round( performance.now() - t );
			rows.push( r );
			if ( ! r.pass ) failed ++;

		}

	}

	failed += await barsGroupFit( vite, fit, rows ); // BARS group, see the function below
	failed += await bellsPlateFit( vite ); // BELLS group (bumper / change plates, collars, racks, landmine), see the function below

} finally {

	console.warn = realWarn;
	await vite.close();

}

const f = ( v ) => ( v === Infinity ? ' clear' : ( v >= 0 ? ' ' : '' ) + Number( v ).toFixed( 2 ) );
console.log( 'self-tests (the checker must fail these on purpose)' );
for ( const t of selfTests ) console.log( `  ${t.ok ? 'ok  ' : 'MISS'} ${t.name}${t.ok ? '' : `  (issues: ${t.issues.join( '; ' ) || 'none'})`}` );
console.log( '' );
const head = `${'host'.padEnd( 22 )} ${'rest'.padEnd( 9 )} ${'bar'.padEnd( 9 )} ${'gapL'.padStart( 6 )} ${'gapR'.padStart( 6 )} ${'collarL'.padStart( 8 )} ${'collarR'.padStart( 8 )} ${'shaft.min'.padStart( 9 )} ${'coll.min'.padStart( 8 )} ${'slv.min'.padStart( 8 )} ${'tilt'.padStart( 6 )}  result`;
console.log( head );
console.log( '-'.repeat( head.length + 4 ) );
for ( const r of rows ) {

	console.log( `${r.hostId.padEnd( 22 )} ${r.rest.padEnd( 9 )} ${r.bar.padEnd( 9 )} ${f( r.contact.left ).padStart( 6 )} ${f( r.contact.right ).padStart( 6 )} ${f( r.collarClearance.left ).padStart( 8 )} ${f( r.collarClearance.right ).padStart( 8 )} ${f( r.minGap.shaft ).padStart( 9 )} ${f( r.minGap.collar ).padStart( 8 )} ${f( r.minGap.sleeve ).padStart( 8 )} ${r.tiltDeg.toFixed( 3 ).padStart( 6 )}  ${r.pass ? 'PASS' : 'FAIL'}` );
	for ( const i of r.issues ) console.log( `    - ${i}` );

}

if ( layoutRows.length ) {

	console.log( `\nrack layout (J-cups and safeties >= 2 holes apart)` );
	for ( const r of layoutRows ) console.log( `  ${r.pass ? 'PASS' : 'FAIL'} ${r.hostId} J-cups ${r.jcupHole} / safeties ${r.safetyHole} (${r.apart} apart)${r.pass ? '' : '  ' + r.issues.join( '; ' )}` );

}

if ( argv.includes( '--json' ) ) {

	const out = join( root, 'renders', 'fit' );
	await mkdir( out, { recursive: true } );
	await writeFile( join( out, 'check-fit.json' ), JSON.stringify( { created: new Date().toISOString(), limits: FIT_LIMITS_OUT, selfTests, layout: layoutRows, rows }, null, 2 ) );
	console.log( `-> ${join( out, 'check-fit.json' )}` );

}

if ( argv.includes( '--viewer' ) ) failed += await viewerTests();

console.log( failed ? `FAILED: ${failed} (of ${rows.length} combinations + ${selfTests.length} self-tests)` : `ALL ${rows.length} COMBINATIONS PASS (+ ${selfTests.length} self-tests caught)` );
process.exit( failed ? 1 : 0 );

async function viewerTests() {

	const { chromium } = await import( 'playwright' );
	const server = await createServer( { root, configFile: join( root, 'vite.config.js' ), logLevel: 'warn', server: { port: 5198, strictPort: false, open: false } } );
	await server.listen();
	const base = server.resolvedUrls.local[ 0 ].replace( /\/$/, '' );
	const browser = await chromium.launch( { args: [ '--use-angle=default', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader' ] } );
	let bad = 0;
	const t = ( ok, msg ) => {

		console.log( `  ${ok ? 'ok  ' : 'FAIL'} ${msg}` );
		if ( ! ok ) bad ++;

	};

	console.log( '\nviewer tests (headless Chromium)' );
	try {

		const page = await browser.newPage( { viewport: { width: 1280, height: 720 } } );
		const pageErrors = [];
		page.on( 'pageerror', ( e ) => pageErrors.push( String( e ) ) );
		await page.goto( `${base}/?asset=power-rack&bar=womens15&rest=jcup-3&view=fit-contact-left`, { waitUntil: 'load' } );
		await page.waitForFunction( () => document.documentElement.dataset.ready === '1', null, { timeout: 120000 } );
		let st = await page.evaluate( () => window.__gym.viewer.state() );
		const hole = await page.evaluate( () => window.__gym.viewer.asset.userData.options.jcupHole );
		t( st.bar === 'womens15' && st.rest === 'jcup-3' && hole === 3, `?bar=womens15&rest=jcup-3: bar ${st.bar} on ${st.rest}, rack rebuilt with jcupHole ${hole}` );
		let fit = await page.evaluate( () => window.__gym.fit() );
		t( fit?.pass, `in-browser checkFit on jcup-3: ${fit?.pass ? 'PASS' : fit?.issues.join( '; ' )}` );
		t( st.views.includes( 'fit-top-left' ) && ! await page.isHidden( '#barbox' ), 'fit views listed, Bar panel visible for a host with rests' );
		// Bar panel: pick the safety rest, then toggle the bar off
		await page.selectOption( '#rest', 'safety' );
		st = await page.evaluate( () => window.__gym.viewer.state() );
		t( st.rest === 'safety' && /rest=safety/.test( await page.evaluate( () => location.search ) ), 'rest picker -> safety (URL updated)' );
		await page.click( '#bar' );
		st = await page.evaluate( () => window.__gym.viewer.state() );
		t( st.bar === null && ! st.views.includes( 'fit-top-left' ), 'Bar toggle removes the bar' );
		await page.click( '#bar' );

		// build-error guard: register a throw-away asset that throws, pick it, then move on
		await page.evaluate( () => {

			window.__gym.registry[ '_fit-guard-test' ] = { meta: { id: '_fit-guard-test', name: 'Broken (guard test)', dims_m: { width: 1, depth: 1, height: 1 } }, build() {

				throw new Error( 'deliberate failure from the guard test' );

			} };
			document.getElementById( 'asset' ).add( new Option( 'Broken (guard test)', '_fit-guard-test' ) );

		} );
		await page.selectOption( '#asset', '_fit-guard-test' );
		await page.evaluate( () => new Promise( requestAnimationFrame ) );
		st = await page.evaluate( () => window.__gym.viewer.state() );
		const overlay = await page.isVisible( '#error' );
		const msg = await page.textContent( '#error-msg' );
		t( !! st.error && overlay && /deliberate failure/.test( msg ), `broken asset: overlay shown ("${msg.slice( 0, 70 )}")` );
		t( st.bar === null, 'broken asset: bar taken off (host has no rests)' );
		await page.selectOption( '#asset', 'olympic-flat-bench' );
		await page.evaluate( () => window.__gym.viewer.compile() );
		st = await page.evaluate( () => window.__gym.viewer.state() );
		const hidden = await page.isHidden( '#error' );
		fit = await page.evaluate( () => window.__gym.fit() );
		const shot = await page.evaluate( () => {

			const url = window.__gym.shot( 'hero' );
			return url.length;

		} );
		t( ! st.error && hidden && st.bar === 'womens15' && st.rest === 'hook-2' && fit?.pass && shot > 50000, `picker still works after the failure: flat bench, bar back on ${st.rest}, fit ${fit?.pass ? 'PASS' : 'FAIL'}, render ${shot} bytes` );
		await page.evaluate( () => {

			delete window.__gym.registry[ '_fit-guard-test' ];
			document.querySelector( '#asset option[value="_fit-guard-test"]' )?.remove();

		} );
		t( pageErrors.length === 0, `no uncaught page errors${pageErrors.length ? ': ' + pageErrors.join( '; ' ) : ''}` );

	} finally {

		await browser.close();
		await server.close();

	}

	return bad;

}

// ---- BARS group (ez-curl-bar, trap-bar, fixed-barbells, fixed-barbell-rack, barbell-storage,
// safety-squat-bar, multi-grip-bar, technique-bar) -------------------
// Rack / bench rests go through fit.checkFit like the house bar (rows in the main table). A bar too
// short for its collars to clear the uprights (curl bar) rests on its SLEEVES: its `rackSpec`
// (sleeves = contact part, the bar end must clear the cradle) replaces barSpec for the check.
// Other fits (floor, saddles, gun rack) are each asset's own `checkFit()`-style report.
async function barsGroupFit( vite, fit, rows ) {

	let bad = 0;
	const load = async ( id ) => ( await vite.ssrLoadModule( `/src/assets/${id}/index.js` ) );
	const has = async ( id ) => {

		try {

			return await load( id );

		} catch {

			return null;

		}

	};

	// [bar id, bar options, spec key, host id, host options, rest]
	const restCases = [];
	for ( const h of [ 1, 6, 12 ] ) restCases.push( [ 'ez-curl-bar', {}, 'rackSpec', 'power-rack', { jcupHole: h, safetyHole: h <= 12 ? 14 : h - 2 }, `jcup-${h}` ] );
	// (the 1200 mm 'short' curl bar is not rackable: its sleeves end inside the J-cups, as on the real bar)
	// safety squat bar: rests on its 38 mm SHAFT (rackSpec, pose upright); not bench-rackable (its shaft is wider than the bench hook notches)
	for ( const h of [ 1, 6, 12 ] ) restCases.push( [ 'safety-squat-bar', { pose: 'upright' }, 'rackSpec', 'power-rack', { jcupHole: h, safetyHole: h <= 12 ? 14 : h - 2 }, `jcup-${h}` ] );
	for ( const id of [ 'multi-grip-bar', 'technique-bar' ] ) {

		for ( const h of [ 1, 6, 12 ] ) restCases.push( [ id, {}, 'barSpec', 'power-rack', { jcupHole: h, safetyHole: h <= 12 ? 14 : h - 2 }, `jcup-${h}` ] );
		// multi-grip: not bench-rackable (48.5 mm stubs vs the ~34.5 mm bench hook notches); its frame vs the rack is in its checkFits()
		if ( id !== 'multi-grip-bar' ) for ( const b of [ 'olympic-flat-bench', 'olympic-incline-bench', 'olympic-decline-bench' ] ) for ( const r of [ 'hook-1', 'hook-3' ] ) restCases.push( [ id, {}, 'barSpec', b, {}, r ] );

	}

	const hosts = new Map(), bars = new Map();
	for ( const [ id, bo, specKey, hid, ho, rest ] of restCases ) {

		const mod = await has( id );
		if ( ! mod ) continue; // not built yet
		const bk = id + JSON.stringify( bo );
		if ( ! bars.has( bk ) ) bars.set( bk, mod.build( bo ) );
		const bar = bars.get( bk );
		const hk = hid + JSON.stringify( ho );
		if ( ! hosts.has( hk ) ) hosts.set( hk, ( await load( hid ) ).build( ho ) );
		const keep = bar.userData.barSpec;
		bar.userData.barSpec = bar.userData[ specKey ] ?? keep;
		const r = fit.checkFit( bar, hosts.get( hk ), rest );
		bar.userData.barSpec = keep;
		r.hostId = hid;
		r.bar = `${id.replace( /-bar$/, '' )}${bo.variant ? ':' + bo.variant : ''}`;
		rows.push( r );
		if ( ! r.pass ) bad ++;

	}

	// asset-specific fit reports: module export checkFits() -> [{ name, pass, detail }]
	// (fixed-barbell-rack: both styles, 'tree' (20 seats x every bars option + 10/45 kg in every seat, bar vs bar,
	// EZ camber vs crossbars, heads vs uprights) and 'wall', see src/assets/fixed-barbell-rack/tree.js)
	const own = [ 'trap-bar', 'fixed-barbells', 'fixed-barbell-rack', 'barbell-storage', 'safety-squat-bar', 'multi-grip-bar', 'technique-bar' ];
	const lines = [];
	for ( const id of own ) {

		const mod = await has( id );
		if ( ! mod?.checkFits ) continue;
		for ( const c of await mod.checkFits() ) {

			lines.push( `  ${c.pass ? 'PASS' : 'FAIL'} ${id.padEnd( 20 )} ${c.name}  ${c.detail ?? ''}` );
			if ( ! c.pass ) bad ++;

		}

	}

	// military bench: hook mouths >= 50 mm, and a bar loaded with 2 x 25 kg (450 mm) a side clears the bench on every rest
	const mil = await has( 'military-bench' );
	if ( mil ) {

		const LF = await vite.ssrLoadModule( '/src/assets/military-bench/tools/loaded-fit.mjs' );
		const PL = await vite.ssrLoadModule( '/src/assets/_shared/plate-loading.js' );
		const olympic = await load( 'olympic-barbell' );
		const res = await LF.checkLoadedClearance( { THREE: await vite.ssrLoadModule( 'three' ), FIT: fit, PL, host: mil.build(), buildBar: ( variant ) => olympic.build( { variant } ) } );
		for ( const c of [ ...LF.checkNotches( mil ), ...res ] ) {

			lines.push( `  ${c.ok ? 'PASS' : 'FAIL'} ${'military-bench'.padEnd( 20 )} ${c.msg}` );
			if ( ! c.ok ) bad ++;

		}

	}

	// preacher curl bench: the EZ bar (its collars clear the rails) and the straight bars on every rest, then loaded with a 450 mm plate a side
	const preacher = await has( 'preacher-curl-bench' );
	if ( preacher ) {

		const PB = await vite.ssrLoadModule( '/src/assets/preacher-curl-bench/tools/loaded-fit.mjs' );
		const PL = await vite.ssrLoadModule( '/src/assets/_shared/plate-loading.js' );
		for ( const c of await PB.checkBars( { THREE: await vite.ssrLoadModule( 'three' ), FIT: fit, PL, bench: preacher, buildBar: async ( id, o ) => ( await load( id ) ).build( o ) } ) ) {

			lines.push( `  ${c.ok ? 'PASS' : 'FAIL'} ${'preacher-curl-bench'.padEnd( 20 )} ${c.msg}` );
			if ( ! c.ok ) bad ++;

		}

	}

	if ( lines.length ) console.log( `BARS group asset fit checks\n${lines.join( '\n' )}\n` );
	return bad;

}

// ===================================================================================== BELLS
// Plate fit for the plates / collars / storage group (src/assets/bumper-plates/tools/plate-fit.mjs):
// bumper (and later change) plates loaded through plate-loading.js on the barbell sleeves (max load,
// seated on the floor), plate tree horns (maxPlate refusals), leg press sled + storage horns and Smith
// sleeves; mixed-family stacks; self-tests (a plate off its stop face / sunk into the collar must fail).
async function bellsPlateFit( vite ) {

	const PL = await vite.ssrLoadModule( '/src/assets/_shared/plate-loading.js' );
	const PF = await vite.ssrLoadModule( '/src/assets/bumper-plates/tools/plate-fit.mjs' );
	const B = async ( id, o = {} ) => ( await vite.ssrLoadModule( `/src/assets/${id}/index.js` ) ).build( o );
	let bad = 0, n = 0;
	const out = [];
	const take = ( r ) => {

		for ( const l of r.lines ) {

			n ++;
			if ( ! l.ok ) bad ++;
			out.push( `  ${l.ok ? 'ok  ' : 'FAIL'} ${l.msg}` );

		}

	};

	const expect = ( ok, msg ) => {

		n ++;
		if ( ! ok ) bad ++;
		out.push( `  ${ok ? 'ok  ' : 'FAIL'} ${msg}` );

	};

	const both = ( list ) => ( { left: list, right: list } );
	const KG = { units: 'kg' };

	// barbell: max bumper load per sleeve, seated on the plates
	for ( const [ variant, mat, want ] of [ [ 'mens20', 'bumper', 6 ], [ 'mens20', 'bumper-black', 4 ], [ 'womens15', 'bumper', 5 ] ] ) {

		const bar = await B( 'olympic-barbell', { variant } );
		const r = PL.loadOnto( bar, both( Array( want + 1 ).fill( 25 ) ), { ...KG, material: mat } );
		expect( r.results.left.added.length === want && r.results.left.rejected[ 0 ]?.reason === 'overflow', `${variant} ${mat}: max ${want} x 25 kg per sleeve, the next one refused (overflow)` );
		const lift = PL.seatOnPlates( bar );
		expect( Math.abs( lift + bar.userData.barSpec.axisY - 0.225 ) < 1e-6, `${variant} ${mat}: seated on the plates, bar axis at ${( ( lift + bar.userData.barSpec.axisY ) * 1000 ).toFixed( 2 )} mm (450 mm plate)` );
		take( PF.checkStacks( `${variant} ${want}x25 ${mat}`, bar ) );

	}

	// mixed families on one sleeve: bumpers then iron plates
	{

		const bar = await B( 'olympic-barbell', { variant: 'mens20' } );
		PL.loadOnto( bar, both( [ 25, 20, 15, 10 ] ), { ...KG, material: 'bumper' } );
		PL.loadOnto( bar, both( [ { weight: 5, units: 'kg', material: 'rubber' }, { weight: 2.5, units: 'kg', material: 'rubber' } ] ) );
		PL.seatOnPlates( bar );
		const s = PL.stacksOf( bar ).find( ( x ) => x.mount.name === 'left' );
		expect( s.group.userData.plateFamilies === 2, `mens20 mixed stack: one instance group per family (${s.group.userData.plateFamilies})` );
		take( PF.checkStacks( 'mens20 bumpers + iron', bar ) );

	}

	// change plates: after bumpers on the men's sleeve, then a full change-plate stack on the women's bar
	{

		const bar = await B( 'olympic-barbell', { variant: 'mens20' } );
		const ch = [ 2.5, 2, 1.5, 1, 0.5 ].map( ( w ) => ( { weight: w, units: 'kg', material: 'change' } ) );
		const r = PL.loadOnto( bar, both( [ { weight: 25, units: 'kg', material: 'bumper' }, { weight: 20, units: 'kg', material: 'bumper' }, ...ch ] ) );
		expect( r.results.left.added.length === 7 && Math.abs( r.total.kg - 2 * 52.5 ) < 1e-6, `mens20 25 + 20 kg bumpers + 2.5/2/1.5/1/0.5 change plates: ${r.total.kg} kg loaded` );
		PL.seatOnPlates( bar );
		take( PF.checkStacks( 'mens20 bumpers + change plates', bar ) );
		const wb = await B( 'olympic-barbell', { variant: 'womens15' } );
		const r2 = PL.loadOnto( wb, both( Array( 30 ).fill( { weight: 0.5, units: 'kg', material: 'change' } ) ) );
		expect( r2.results.left.added.length === Math.floor( 0.319 / 0.0125 + 1e-6 ), `womens15: ${r2.results.left.added.length} x 0.5 kg change plates per sleeve (12.5 mm each), the rest refused` );
		take( PF.checkStacks( 'womens15 change plates', wb, { floor: false } ) );

	}

	// horn hosts: plate tree (maxPlate), leg press sled + storage, smith sleeves
	{

		const tree = await B( 'plate-tree' );
		const r = PL.loadOnto( tree, { 'horn-1': [ 20, 20 ], 'horn-3': [ 25, 25 ], 'horn-2': [ 20 ], 'horn-4': [ 10 ] }, { ...KG, material: 'bumper' } );
		expect( r.results[ 'horn-2' ].rejected[ 0 ]?.reason === 'too-large' && r.results[ 'horn-4' ].rejected[ 0 ]?.reason === 'too-large', 'plate tree: 450 mm bumpers refused on the 354 / 412 mm horns (too-large)' );
		take( PF.checkStacks( 'plate tree bumpers', tree ) );
		const lp = await B( 'leg-press-45' );
		PL.loadOnto( lp, Object.fromEntries( PL.mountsOf( lp ).map( ( m ) => [ m.name, [ 25, 25 ] ] ) ), { ...KG, material: 'bumper-black' } );
		take( PF.checkStacks( 'leg press black bumpers', lp ) );
		const sm = await B( 'smith-machine' );
		PL.loadOnto( sm, both( [ 25, 20, 15 ] ), { ...KG, material: 'bumper' } );
		PL.loadOnto( sm, both( [ 2.5, 1 ] ), { ...KG, material: 'change' } );
		take( PF.checkStacks( 'smith bumpers', sm ) );

	}

	// collars: each type clamped outside the last plate (loadOnto option), on a bare sleeve,
	// sliding with load / unload, room kept for the collar, refusals (no room, bore), smith sleeves
	{

		for ( const type of PL.COLLAR_TYPES ) {

			const bar = await B( 'olympic-barbell', { variant: 'mens20' } );
			const r = PL.loadOnto( bar, both( [ 25, 20, 15, 10 ] ), { ...KG, material: 'bumper', collar: type } );
			const c = r.results.right.collar;
			expect( c?.type === type && Math.abs( c.offset - r.results.right.used ) < 1e-9, `mens20 25/20/15/10 + ${type} collar: on the last plate at ${( c?.offset * 1000 ).toFixed( 2 )} mm, ${( c?.width * 1000 ).toFixed( 1 )} mm wide` );
			PL.seatOnPlates( bar );
			take( PF.checkStacks( `mens20 + ${type} collars`, bar ) );

		}

		const bar = await B( 'olympic-barbell', { variant: 'mens20' } );
		const [ L, R ] = [ PL.getMount( bar, 'left' ), PL.getMount( bar, 'right' ) ];
		const a = PL.addCollar( R, 'spring' );
		expect( a.ok && PL.collarOf( R ).offset === 0, 'spring clip alone on a bare sleeve: on the stop face' );
		PL.loadPlates( R, [ 25, 20 ], { ...KG, material: 'bumper' } );
		const used2 = PL.stackOf( R ).used;
		expect( Math.abs( PL.collarOf( R ).offset - used2 ) < 1e-9, `collar slides out when plates load (${( used2 * 1000 ).toFixed( 2 )} mm)` );
		PL.unloadPlates( R, 1 );
		expect( Math.abs( PL.collarOf( R ).offset - PL.stackOf( R ).used ) < 1e-9 && PL.stackOf( R ).plates.length === 1, 'collar slides back in when a plate comes off' );
		take( PF.checkStacks( 'mens20 spring clip after load / unload', bar, { floor: false } ) );
		PL.removeCollar( R );
		expect( PL.collarOf( R ) === null && PL.stackOf( R )?.plates.length === 1, 'removeCollar: collar off, plates stay' );
		// room for the collar: 6 x 25 kg colour bumpers = 381 mm, + spring 19 mm fits, + lever-clamp 50 mm does not
		const full = PL.loadPlates( L, Array( 7 ).fill( 25 ), { ...KG, material: 'bumper', collar: 'leverClamp' } );
		expect( full.added.length === 5 && full.collar?.type === 'leverClamp', `414 mm sleeve, lever-clamp asked for: ${full.added.length} x 25 kg loaded (the 6th refused to keep 50 mm for the collar)` );
		const bar2 = await B( 'olympic-barbell', { variant: 'mens20' } );
		const L2 = PL.getMount( bar2, 'left' );
		PL.loadPlates( L2, Array( 6 ).fill( 25 ), { ...KG, material: 'bumper' } );
		const nr = PL.addCollar( L2, 'leverClamp' ), sp = PL.addCollar( L2, 'spring' );
		expect( nr.reason === 'no-room' && sp.ok, `6 x 25 kg on the sleeve: lever-clamp refused (no-room), spring clip fits (${( PL.collarOf( L2 ).offset * 1000 ).toFixed( 1 )} + 19 mm of 414)` );
		const bore = PL.addCollar( { ...L2, sleeveDiameter: 0.0254, name: 'one-inch' }, 'spring' );
		expect( bore.reason === 'bore', 'a 50 mm collar on a 1 in sleeve is refused (bore)' );
		const sm = await B( 'smith-machine' );
		PL.loadOnto( sm, both( [ 25, 20 ] ), { ...KG, material: 'bumper', collar: 'leverClamp' } );
		take( PF.checkStacks( 'smith + lever-clamp collars', sm ) );
		// self-test: a collar 3 mm off its plate must fail
		const s = PL.stacksOf( bar2 ).find( ( x ) => x.mount.name === 'left' );
		s.collar.offset += 0.003;
		expect( PF.checkStacks( 'self', bar2, { floor: false } ).lines.some( ( l ) => ! l.ok && /collar/.test( l.msg ) ), 'self-test: collar 3 mm off the last plate -> fail' );

	}

	// bumper rack: 450 mm bumpers in the five slots, resting on both rails between the A-frames
	{

		for ( const load of [ 'colour', 'black', 'mixed' ] ) {

			const rack = await B( 'bumper-rack', { load } );
			const n = PL.stacksOf( rack ).reduce( ( a, s ) => a + s.plates.length, 0 );
			expect( n === ( load === 'black' ? 10 : load === 'mixed' ? 13 : 15 ), `bumper rack ${load}: ${n} plates in 5 slots` );
			take( PF.checkStacks( `bumper rack ${load}`, rack ) );

		}

		const rack = await B( 'bumper-rack', { load: 'empty' } );
		const h = rack.userData.anchors.plateHorns, K = ( await vite.ssrLoadModule( '/src/assets/bumper-rack/index.js' ) ).RACK;
		const rest = Math.hypot( h[ 0 ].start.y - K.yRail, K.zRail ) - ( 0.225 + K.rail / 2 );
		expect( Math.abs( rest ) < 1e-6, `bumper rack: a 450 mm plate rests on both rails (centre-to-rail ${( rest * 1000 ).toFixed( 4 )} mm off R + r), bottom ${( ( h[ 0 ].start.y - 0.225 ) * 1000 ).toFixed( 1 )} mm above the floor` );
		const r = PL.loadOnto( rack, { 'slot-3': Array( 3 ).fill( 15 ), 'slot-1': [ { weight: 2.5, units: 'kg', material: 'change' } ], 'slot-2': [ { weight: 45, units: 'lb', material: 'rubber' } ] }, { units: 'kg', material: 'bumper' } );
		expect( r.results[ 'slot-3' ].added.length === 2 && r.results[ 'slot-3' ].rejected[ 0 ]?.reason === 'overflow', 'bumper rack slot-3 (120 mm): 2 x 15 kg colour, the 3rd refused (overflow)' );
		expect( r.results[ 'slot-1' ].rejected[ 0 ]?.reason === 'too-small' && r.results[ 'slot-2' ].rejected[ 0 ]?.reason === 'too-small', 'bumper rack: change plate and a 432 mm iron 45 lb refused (too-small, 450 mm cradles)' );
		take( PF.checkStacks( 'bumper rack slot-3', rack ) );

	}

	// kettlebells: a single bell stands on its base pad at y = 0; the 2-tier rack seats every
	// bell exactly on its tray (raycasts on the rack's triangles), clear of uprights, neighbours, lips
	{

		const KBF = await vite.ssrLoadModule( '/src/assets/kettlebell-rack/tools/kb-fit.mjs' );
		const THREE = await vite.ssrLoadModule( 'three' );
		for ( const style of [ 'color', 'black' ] ) {

			const kb = await B( 'kettlebells', { style } );
			const bb = new THREE.Box3().setFromObject( kb );
			expect( Math.abs( bb.min.y ) < 1e-6 && Math.abs( bb.max.y - 0.28 ) < 1e-4 && Math.abs( bb.max.x - 0.104 ) < 1e-4, `kettlebell ${style}: base pad on the floor, 280 mm tall, 208 mm wide (${( bb.max.y * 1000 ).toFixed( 2 )} x ${( ( bb.max.x - bb.min.x ) * 1000 ).toFixed( 2 )} mm)` );

		}

		for ( const [ load, style, count, detail = 'high' ] of [ [ 'pairs', 'color', 16 ], [ 'set', 'black', 11 ], [ 'pairs', 'color', 16, 'low' ] ] ) take( KBF.checkRack( `kettlebell rack ${load} ${style} ${detail}`, await B( 'kettlebell-rack', { load, style, detail } ), { count } ) );
		// self-tests: a bell 2 mm above its tray and one 2 mm into it must fail
		for ( const [ name, dy ] of [ [ 'bell 2 mm above the tray -> gap', 0.002 ], [ 'bell 2 mm into the tray -> gap', - 0.002 ] ] ) {

			const rack = await B( 'kettlebell-rack', { load: 'pairs' } );
			rack.userData.parts.bells.position.y += dy;
			expect( KBF.checkRack( 'self', rack ).lines.some( ( l ) => ! l.ok && /base pads/.test( l.msg ) ), `self-test: ${name}` );

		}

	}

	// landmine: post in the bumper bores; the bar's sleeve end coaxial in the 2 in tube, 1 mm off
	// the bore floor, over a yaw x pitch grid; pitch floor (tube on the plates / bar or plates on the
	// floor); plates + collar on the free sleeve; self-test: a bar 1 mm off the axis must fail
	{

		const LMF = await vite.ssrLoadModule( '/src/assets/landmine/tools/lm-fit.mjs' );
		for ( const o of [ {}, { barbell: 'womens15' }, { barbell: 'none' }, { load: '20' }, { load: '2x25' } ] ) {

			const lm = await B( 'landmine', o );
			take( LMF.checkLandmine( `landmine ${JSON.stringify( o )}`, lm ) );
			if ( o.load ) {

				lm.userData.setSwivel( { yaw: 30, pitch: 35 } );
				take( PF.checkStacks( `landmine ${o.load} on the free sleeve`, lm.userData.parts.bar, { floor: false } ) );

			}

		}

		const lm = await B( 'landmine' );
		lm.userData.parts.bar.position.x += 0.001;
		expect( LMF.checkLandmine( 'self', lm ).lines.some( ( l ) => ! l.ok && /bore|follows/.test( l.msg ) ), 'self-test: bar 1 mm off the sleeve axis -> fail' );

	}

	// self-tests: the checker must catch a plate off its stop face and one sunk into the collar
	for ( const [ name, dz, re ] of [ [ 'stack 2 mm off the stop face -> gap', 0.002, /stop face/ ], [ 'stack 4 mm into the collar -> overlap', - 0.004, /overlap/ ] ] ) {

		const bar = await B( 'olympic-barbell', { variant: 'mens20' } );
		PL.loadOnto( bar, both( [ 25 ] ), { ...KG, material: 'bumper' } );
		const s = PL.stacksOf( bar ).find( ( x ) => x.mount.name === 'right' );
		s.pivot.translateZ( dz );
		s.pivot.updateMatrixWorld( true );
		const r = PF.checkStacks( 'self', bar, { floor: false } );
		expect( r.lines.some( ( l ) => ! l.ok && re.test( l.msg ) ), `self-test: ${name}` );

	}

	console.log( `\nBELLS plate fit (plate-loading.js families, ${n} checks)` );
	for ( const l of out ) console.log( l );
	return bad;

}
