#!/usr/bin/env node
// Coverage report: the best moment of every piece in the gym along the route (visible, uncropped, large enough, long enough).
//   node tools/tour-coverage.mjs [--from n --to n] [--every 6] [--stills] [--trace asset,asset]
// A piece passes when one of its slots stays "readable" for long enough in one run:
//   machine     box height or width >= 380 px of the 1080p picture and >= 60 % of its outline visible, for >= 0.8 s
//   small kit   >= 150 px and >= 60 %, for >= 0.6 s     (SMALL below)
// Also writes renders/tour/colliders.json for tools/tour-camera.mjs, and renders/tour/coverage.json.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, openTour, parseArgs } from './tour-lib.mjs';

export const SMALL = new Set( [ 'collars', 'change-plates', 'iron-plates', 'bumper-plates', 'kettlebells', 'dumbbells', 'fixed-barbells', 'olympic-barbell', 'ez-curl-bar', 'trap-bar', 'technique-bar', 'multi-grip-bar', 'safety-squat-bar', 'chalk-bowl', 'cleaning-station', 'water-fountain', 'foam-rollers', 'band-board', 'mats', 'speakers', 'landmine' ] );
const a = parseArgs(), every = Number( a.every ?? 6 ), dir = join( ROOT, 'renders', 'tour' );
mkdirSync( dir, { recursive: true } );
const T = await openTour( { port: Number( a.port ?? 5241 ), load: { width: 960, height: 540, samples: 4, ao: false, titles: false, probe: ! a.stills } } );
let rows, assets;
try {

	const boxes = await T.page.evaluate( () => window.__tour.wh.colliders().map( ( c ) => ( { id: c.id, asset: c.asset, min: c.box.min.toArray(), max: c.box.max.toArray() } ) ) );
	writeFileSync( join( dir, 'colliders.json' ), JSON.stringify( boxes ) );
	assets = await T.page.evaluate( () => window.__tour.assets );
	rows = await T.page.evaluate( ( o ) => window.__tour.coverage( o ), { every, from: Number( a.from ?? 0 ), to: Number( a.to ?? 1e9 ) } );
	for ( const id of String( a.trace ?? '' ).split( ',' ).filter( Boolean ) ) for ( const r of rows ) if ( r.asset === id && r.at.length ) console.log( `trace ${r.id}: ${r.at.map( ( m ) => `${( m[ 0 ] / 60 ).toFixed( 1 )}s ${Math.round( m[ 2 ] * 100 )}% ${m[ 4 ]}x${m[ 3 ]}` ).join( ', ' )}` );
	const rep = report( rows, assets );
	writeFileSync( join( dir, 'coverage.json' ), JSON.stringify( rep, null, 1 ) );
	if ( a.stills ) {

		mkdirSync( join( dir, 'coverage' ), { recursive: true } );
		for ( const r of rep.pieces ) if ( r.frame != null ) { const u = await T.page.evaluate( ( n ) => window.__tour.still( n ), r.frame ); writeFileSync( join( dir, 'coverage', `${r.asset}.png` ), Buffer.from( u.split( ',' )[ 1 ], 'base64' ) ); }

	}

	if ( T.errors.length ) console.log( `page errors:\n  ${T.errors.slice( 0, 5 ).join( '\n  ' )}` );

} finally { await T.close(); }

function report( rows, assets ) {

	const best = new Map();
	for ( const r of rows ) {

		const small = SMALL.has( r.asset ), px = small ? 150 : 380, need = small ? 0.6 : 0.8;
		let run = null, top = null;
		const score = ( [ , , seen, h, w ] ) => Math.min( 1, Math.max( h, w ) / px ) * Math.min( 1, seen / 0.6 );
		const done = () => { if ( run && ( ! top || run.sec > top.sec ) ) top = run; run = null; };
		for ( const m of r.at ) {

			if ( score( m ) < 1 ) { done(); continue; }
			if ( run && m[ 0 ] - run.last > every ) done();
			run ??= { from: m[ 0 ], last: m[ 0 ], sec: 0, m };
			run.last = m[ 0 ];
			run.sec = ( run.last - run.from + every ) / 60;
			if ( Math.max( m[ 3 ], m[ 4 ] ) * m[ 2 ] ** 2 > Math.max( run.m[ 3 ], run.m[ 4 ] ) * run.m[ 2 ] ** 2 ) run.m = m;

		}

		done();
		const near = r.at.reduce( ( b, m ) => ( ! b || score( m ) > score( b ) ? m : b ), null );
		const m = top?.m ?? near, q = { asset: r.asset, slot: r.id, pass: !! top && top.sec >= need, sec: + ( top?.sec ?? 0 ).toFixed( 1 ), need, frame: m?.[ 0 ] ?? null, t: m ? + ( m[ 0 ] / 60 ).toFixed( 1 ) : null, seen: m?.[ 2 ] ?? 0, h: m?.[ 3 ] ?? 0, w: m?.[ 4 ] ?? 0, s: near ? score( near ) : 0 };
		const o = best.get( r.asset );
		if ( ! o || q.sec > o.sec || ( q.sec === o.sec && q.s > o.s ) ) best.set( r.asset, q );

	}

	const placed = new Set( rows.map( ( r ) => r.asset ) ), absent = assets.filter( ( id ) => ! placed.has( id ) );
	const pieces = assets.filter( ( id ) => placed.has( id ) ).map( ( id ) => best.get( id ) ).sort( ( p, q ) => ( p.t ?? 999 ) - ( q.t ?? 999 ) );
	console.log( 'piece                    best at   seen   size px     readable for' );
	for ( const p of pieces ) console.log( `${p.pass ? '  ' : 'X '}${p.asset.padEnd( 22 )} ${String( p.t ?? '-' ).padStart( 5 )} s  ${String( Math.round( ( p.seen ?? 0 ) * 100 ) ).padStart( 4 )} %  ${String( p.w ?? 0 ).padStart( 4 )} x ${String( p.h ?? 0 ).padStart( 4 )}  ${p.sec.toFixed( 1 )} s  ${p.slot}` );
	if ( absent.length ) console.log( `in the catalogue, not in this gym: ${absent.join( ', ' )}` );
	const ok = pieces.filter( ( p ) => p.pass ).length;
	console.log( `coverage: ${ok} of ${pieces.length} pieces pass -> ${ok === pieces.length ? 'PASS' : 'FAIL'}` );
	return { passed: ok, total: pieces.length, pieces };

}
