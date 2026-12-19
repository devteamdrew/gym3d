// Folded sheet metal from one flat pattern, so a fold has no seam: the flat plate (any outline, holes, rounded
// edges from createPlateGeometry) is cut along the bend zones and wrapped round real bend radii.
//
// bentSheet( shape, { t, bends, bevel, steps, curveSegments } ) -> BufferGeometry
//   shape   THREE.Shape in (u, v): u runs across the folds, along the neutral line; v runs along them
//   bends   [ { at, angle, r } ]   at = u of the middle of the bend, angle in degrees (positive turns the sheet
//           towards its w side), r = inside radius
//   result  (u, v, w) -> x, y, z with y = v; the sheet starts at u = 0 running along +x with w along +z
// sheetPath( bends, t ) -> ( u ) => { x, z, a } the neutral line and its direction (radians), for placing parts
import * as THREE from 'three';
import { createPlateGeometry } from '../../geometry/index.js';

const rad = THREE.MathUtils.degToRad;

const zones = ( bends, t ) => [ ...bends ].sort( ( p, q ) => p.at - q.at ).map( ( b ) => {

	const a = rad( b.angle ), rn = ( b.r ?? t ) + t / 2, L = rn * Math.abs( a );
	return { u0: b.at - L / 2, u1: b.at + L / 2, a, L };

} );

export function sheetPath( bends, t ) {

	const Z = zones( bends, t );
	return ( u ) => {

		let x = 0, z = 0, a = 0, at = 0;
		const run = ( l ) => { x += l * Math.cos( a ); z += l * Math.sin( a ); at += l; };
		for ( const b of Z ) {

			if ( u <= b.u0 ) break;
			run( b.u0 - at );
			const l = Math.min( u, b.u1 ) - b.u0, da = ( b.a * l ) / b.L, R = b.L / b.a;
			x += R * ( Math.sin( a + da ) - Math.sin( a ) );
			z += R * ( Math.cos( a ) - Math.cos( a + da ) );
			a += da;
			at += l;
			if ( u <= b.u1 ) return { x, z, a };

		}

		run( u - at );
		return { x, z, a };

	};

}

/** Split every triangle of (p, n, uv) vertex records along u = c. */
function cut( tris, c ) {

	const out = [], E = 1e-9;
	const mix = ( p, q ) => { const k = ( c - p[ 0 ] ) / ( q[ 0 ] - p[ 0 ] ); return p.map( ( v, i ) => ( i === 0 ? c : v + ( q[ i ] - v ) * k ) ); };
	for ( const T of tris ) {

		const lo = T.some( ( v ) => v[ 0 ] < c - E ), hi = T.some( ( v ) => v[ 0 ] > c + E );
		if ( ! lo || ! hi ) { out.push( T ); continue; }
		for ( const side of [ - 1, 1 ] ) {

			const poly = [];
			for ( let i = 0; i < 3; i ++ ) {

				const p = T[ i ], q = T[ ( i + 1 ) % 3 ], dp = ( p[ 0 ] - c ) * side, dq = ( q[ 0 ] - c ) * side;
				if ( dp >= - E ) poly.push( p );
				if ( ( dp > E && dq < - E ) || ( dp < - E && dq > E ) ) poly.push( mix( p, q ) );

			}

			for ( let i = 1; i < poly.length - 1; i ++ ) out.push( [ poly[ 0 ], poly[ i ], poly[ i + 1 ] ] );

		}

	}

	return out;

}

export function bentSheet( shape, o ) {

	const t = o.t, flat = createPlateGeometry( shape, { thickness: t, bevel: o.bevel ?? Math.min( 0.0006, t * 0.25 ), bevelSegments: o.bevelSegments ?? 1, curveSegments: o.curveSegments ?? 10, creaseAngle: o.creaseAngle ?? 35 } );
	const P = flat.attributes.position, N = flat.attributes.normal, U = flat.attributes.uv, I = flat.index;
	const rec = ( i ) => [ P.getX( i ), P.getY( i ), P.getZ( i ), N.getX( i ), N.getY( i ), N.getZ( i ), U.getX( i ), U.getY( i ) ];
	let tris = [];
	for ( let i = 0; i < I.count; i += 3 ) tris.push( [ rec( I.getX( i ) ), rec( I.getX( i + 1 ) ), rec( I.getX( i + 2 ) ) ] );
	flat.dispose();
	const steps = o.steps ?? 5;
	for ( const z of zones( o.bends, t ) ) for ( let k = 0; k <= steps; k ++ ) tris = cut( tris, z.u0 + ( ( z.u1 - z.u0 ) * k ) / steps );
	const path = sheetPath( o.bends, t );
	const pos = [], nor = [], uv = [], idx = [], seen = new Map();
	for ( const T of tris ) {

		const ids = T.map( ( v ) => {

			const key = v.slice( 0, 6 ).map( ( c ) => Math.round( c * 1e7 ) ).join();
			if ( seen.has( key ) ) return seen.get( key );
			const c = path( v[ 0 ] ), s = Math.sin( c.a ), k = Math.cos( c.a ), id = pos.length / 3;
			pos.push( c.x - s * v[ 2 ], v[ 1 ], c.z + k * v[ 2 ] );
			nor.push( k * v[ 3 ] - s * v[ 5 ], v[ 4 ], s * v[ 3 ] + k * v[ 5 ] );
			uv.push( v[ 6 ], v[ 7 ] );
			seen.set( key, id );
			return id;

		} );
		if ( ids[ 0 ] !== ids[ 1 ] && ids[ 1 ] !== ids[ 2 ] && ids[ 0 ] !== ids[ 2 ] ) idx.push( ...ids );

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	return g;

}

/** Mirror a geometry in x (in place), keeping its faces the right way out. */
export function mirrorX( g ) {

	const p = g.attributes.position, n = g.attributes.normal, i = g.index;
	for ( let k = 0; k < p.count; k ++ ) { p.setX( k, - p.getX( k ) ); n.setX( k, - n.getX( k ) ); }
	for ( let k = 0; k < i.count; k += 3 ) { const a = i.getX( k + 1 ); i.setX( k + 1, i.getX( k + 2 ) ); i.setX( k + 2, a ); }
	return g;

}
