#!/usr/bin/env node
// Moving parts of the warehouse gym against their own machine and against the neighbours, bars and plates included
// (check-collisions.js). Takes some minutes; no picture is drawn.
//   node tools/warehouse/check-collisions.mjs [--poses 16] [--only leg-press] [--verbose]
// Contacts inside one machine are listed to look at (a chain link round its sprocket is one). Pieces that touch each
// other fail the check.
import { withPage } from './page.mjs';
const arg = ( k, d ) => { const i = process.argv.indexOf( `--${k}` ); return i < 0 ? d : process.argv[ i + 1 ]; };
let bad = 0;
await withPage( { path: '/tools/warehouse/check-collisions.html', timeout: 1500, profile: 'collision-profile', log: process.argv.includes( '--verbose' ) }, async ( { page, errors } ) => {

	await page.waitForFunction( () => document.documentElement.dataset.ready === '1' );
	const kinds = ( await page.evaluate( () => window.kinds() ) ).filter( ( k ) => k.id.includes( arg( 'only', '' ) ) );
	console.log( `${kinds.length} different moving pieces` );
	if ( process.argv.includes( '--verbose' ) ) await page.evaluate( () => ( window.verbose = true ) );
	for ( const k of kinds ) {

		const t = Date.now(), r = await page.evaluate( ( [ i, n ] ) => window.test( i, n ), [ k.i, Number( arg( 'poses', 16 ) ) ] );
		console.log( `${r.id}: ${r.groups} moving groups, ${r.hits.length} pairs to look at, ${( ( Date.now() - t ) / 1000 ).toFixed( 0 )} s${r.left.length ? `, not tested: ${r.left.join( ', ' )}` : ''}` );
		for ( const h of r.hits.sort( ( a, b ) => Math.max( ...b.size_mm ) - Math.max( ...a.size_mm ) ).slice( 0, 12 ) ) console.log( `    ${h.pair}  ${h.depth_mm ?? 'over 30'} mm deep, area ${h.size_mm.join( ' x ' )} mm at ${h.at.join( ', ' )}  poses ${h.poses.join( ' ' )}` );

	}

	if ( ! arg( 'only' ) ) {

		const n = await page.evaluate( () => window.neighbours() );
		console.log( `neighbours: ${n.pieces} pieces, ${n.hits.length} touch each other` + n.hits.map( ( h ) => `\n  ${h}` ).join( '' ) );
		bad += n.hits.length;

	}

	for ( const e of errors.slice( 0, 5 ) ) console.log( e );
	bad += errors.filter( ( e ) => ! e.startsWith( 'warning' ) ).length;
	console.log( bad ? 'FAIL' : 'PASS' );

} );
process.exit( bad ? 1 : 0 );
