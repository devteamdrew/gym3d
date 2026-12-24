#!/usr/bin/env node
// Clearance check of the warehouse gym: nothing overlaps (real boxes with bars and plates, over the whole motion), nothing
// goes through a wall, the walkways are clear.
//   node tools/warehouse/check-layout.mjs [--verbose]
import { withPage } from './page.mjs';
let bad = 0;
await withPage( { path: '/tools/warehouse/check-layout.html', timeout: 200 }, async ( { page, errors } ) => {

	await page.waitForFunction( () => document.documentElement.dataset.ready === '1' );
	const r = await page.evaluate( () => window.run() );
	console.log( `${r.slots} slots, build ${r.buildMs} ms, ${( r.tris / 1e6 ).toFixed( 1 )} M triangles, ${r.draws} draws, setTime ${r.setTimeMs} ms` );
	if ( process.argv.includes( '--verbose' ) ) for ( const q of r.report ) console.log( `  ${q.asset} [${q.finish}] x${q.count} parts ${q.parts} moving ${q.moving} deform ${q.deform} ${q.ms} ms` );
	console.log( 'walkways: ' + r.walkways.join( ', ' ) );
	for ( const k of [ 'issues', 'overlaps', 'blocked', 'outside' ] ) {

		console.log( `${k}: ${r[ k ].length}` + r[ k ].map( ( x ) => `\n  ${x}` ).join( '' ) );
		bad += r[ k ].length;

	}

	console.log( `near (< 4 cm): ${r.near.length}` + r.near.map( ( x ) => `\n  ${x}` ).join( '' ) );
	console.log( `placed on another piece only (bars): ${r.onHost.join( ', ' ) || 'none'}` );
	console.log( `in the catalogue, not in this gym: ${r.missing.join( ', ' ) || 'none'}` );
	if ( errors.length ) console.log( 'page messages:\n  ' + [ ...new Set( errors ) ].slice( 0, 12 ).join( '\n  ' ) );
	bad += errors.filter( ( e ) => ! e.startsWith( 'warning' ) ).length;
	console.log( bad ? 'FAIL' : 'PASS' );

} );
process.exit( bad ? 1 : 0 );
