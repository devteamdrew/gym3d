// Clearance check of the floor plan on real, loaded, fully swept boxes. Driven by check-layout.mjs.
import * as THREE from 'three';
import { createEquipment } from '../../src/scene/warehouse/equipment.js';
import { SLOTS, WALKWAYS, PLINTHS, BUILDING as B } from '../../src/scene/warehouse/layout.js';
import { ASSET_IDS } from '../../src/assets/index.js';

window.run = () => {

	const eq = createEquipment();
	eq.setTime( 0 );
	const all = eq.colliders();
	const slotOf = Object.fromEntries( SLOTS.map( ( s ) => [ s.id, s ] ) );
	const out = { buildMs: eq.buildMs, issues: eq.issues, report: eq.report, slots: SLOTS.length, missing: ASSET_IDS.filter( ( a ) => a[ 0 ] !== '_' && ! SLOTS.some( ( s ) => s.asset === a || s.bar?.asset === a ) ), onHost: ASSET_IDS.filter( ( a ) => ! SLOTS.some( ( s ) => s.asset === a ) && SLOTS.some( ( s ) => s.bar?.asset === a ) ), overlaps: [], blocked: [], outside: [], near: [] };
	const boxes = all.map( ( c ) => ( { ...c, s: slotOf[ c.id ] } ) );
	for ( const p of PLINTHS ) {

		const [ w, d ] = Math.abs( p.rot ) === 90 ? [ p.size[ 1 ], p.size[ 0 ] ] : p.size;
		boxes.push( { id: p.id, asset: 'plinth', box: new THREE.Box3( new THREE.Vector3( p.pos[ 0 ] - w / 2, 0, p.pos[ 1 ] - d / 2 ), new THREE.Vector3( p.pos[ 0 ] + w / 2, p.top - 0.004, p.pos[ 1 ] + d / 2 ) ), s: {} } );

	}

	const f = ( v ) => + v.toFixed( 3 );
	for ( let i = 0; i < boxes.length; i ++ ) for ( let j = i + 1; j < boxes.length; j ++ ) {

		const a = boxes[ i ].box, b = boxes[ j ].box;
		const d = [ 'x', 'y', 'z' ].map( ( k ) => Math.min( a.max[ k ], b.max[ k ] ) - Math.max( a.min[ k ], b.min[ k ] ) );
		if ( d.every( ( v ) => v > 0.003 ) ) out.overlaps.push( `${boxes[ i ].id} x ${boxes[ j ].id}: ${d.map( f ).join( ' x ' )}` );
		else if ( d[ 1 ] > 0.003 && Math.max( - d[ 0 ], - d[ 2 ] ) < 0.04 && Math.min( d[ 0 ], d[ 2 ] ) > - 0.04 ) out.near.push( `${boxes[ i ].id} ~ ${boxes[ j ].id} ${f( Math.max( - d[ 0 ], - d[ 2 ] ) )}` );

	}

	for ( const w of WALKWAYS ) {

		const [ x0, x1, z0, z1 ] = w.rect, up = w.name.startsWith( 'Mezz' );
		for ( const b of boxes ) {

			const q = b.box;
			if ( up ? q.min.y < 3 || q.min.y > 5.8 : q.min.y > 2.4 ) continue; // overhead kit: 2.4 m headroom in the hall, 2.2 m over the deck (3.62)
			const dx = Math.min( q.max.x, x1 ) - Math.max( q.min.x, x0 ), dz = Math.min( q.max.z, z1 ) - Math.max( q.min.z, z0 );
			if ( dx > 0.01 && dz > 0.01 ) out.blocked.push( `${w.name}: ${b.id} by ${f( Math.min( dx, dz ) )}` );

		}

	}

	for ( const b of boxes ) {

		const q = b.box;
		if ( q.min.x < - B.length / 2 + 0.44 || q.max.x > B.length / 2 - 0.44 || q.min.z < - B.span / 2 + 0.45 || q.max.z > B.span / 2 - 0.45 || q.min.y < - 0.03 || q.max.y > 6.95 ) out.outside.push( `${b.id} ${q.min.toArray().map( f )} .. ${q.max.toArray().map( f )}` );
		if ( q.min.y < 3 && q.max.x > 13.16 && q.min.x < 13.4 ) out.outside.push( `${b.id} in the east wall` );

	}

	out.walkways = WALKWAYS.map( ( w ) => `${w.name} ${f( Math.min( w.rect[ 1 ] - w.rect[ 0 ], w.rect[ 3 ] - w.rect[ 2 ] ) )} m` );
	let tris = 0, draws = 0;
	eq.group.traverse( ( o ) => {

		if ( ! o.isMesh ) return;
		draws ++;
		tris += ( o.geometry.index?.count ?? o.geometry.attributes.position.count ) / 3 * ( o.isInstancedMesh ? o.count : 1 );

	} );
	out.tris = tris;
	out.draws = draws;
	const t0 = performance.now();
	for ( let i = 0; i < 5; i ++ ) eq.setTime( i * 0.37 );
	out.setTimeMs = f( ( performance.now() - t0 ) / 5 );
	return out;

};

document.documentElement.dataset.ready = '1';
