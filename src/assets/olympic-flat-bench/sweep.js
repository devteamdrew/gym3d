// Local geometry helpers for the Olympic flat bench (kept in the asset folder:
// src/geometry is owned by another modeller).
//
//   createSweptTubeGeometry( { points, width, depth, radius, side, startCut, endCut, caps } )
//     Rounded-rectangle structural tube swept along a polyline (bent uprights,
//     mitred struts). Each end can be cut by a plane { p, n } (the end ring is
//     slid along the tube axis onto the plane), so tubes butt cleanly against
//     the faces they are welded to. Returns { geometry, startRing, endRing }:
//     the rings are the cut outlines (Vector3[] + outward profile normals), which
//     weld beads follow.
//
//   createWeldBeadGeometry( ring, { radius, pitch, ripple, lift } )
//     Rippled fillet-weld bead swept around a closed loop (a cut ring).
//
//   filletPolyline( pts, radius, segments ) -> Vector3[] with every interior
//     corner replaced by a circular arc.
//
// All inputs / outputs in metres. Indexed geometry, explicit normals, UVs in metres.
import * as THREE from 'three';
import { MeshBuilder } from '../../geometry/MeshBuilder.js';

const V3 = () => new THREE.Vector3();

/** Replace interior corners of a polyline with arcs of the given radius. */
export function filletPolyline( pts, radius, segments = 10 ) {

	const out = [ pts[ 0 ].clone() ];
	for ( let i = 1; i < pts.length - 1; i ++ ) {

		const p = pts[ i ];
		const a = pts[ i - 1 ].clone().sub( p ).normalize();
		const b = pts[ i + 1 ].clone().sub( p ).normalize();
		const ang = Math.acos( THREE.MathUtils.clamp( a.dot( b ), - 1, 1 ) ); // interior angle
		const turn = Math.PI - ang;
		if ( turn < 1e-4 ) {

			out.push( p.clone() );
			continue;

		}

		const t = radius / Math.tan( ang / 2 ); // tangent length
		const p0 = p.clone().addScaledVector( a, t );
		const p1 = p.clone().addScaledVector( b, t );
		const bis = a.clone().add( b ).normalize();
		const c = p.clone().addScaledVector( bis, radius / Math.sin( ang / 2 ) );
		const r0 = p0.clone().sub( c ), r1 = p1.clone().sub( c );
		for ( let k = 0; k <= segments; k ++ ) {

			// slerp between the two radius vectors
			const s = k / segments;
			const w0 = Math.sin( ( 1 - s ) * turn ) / Math.sin( turn ), w1 = Math.sin( s * turn ) / Math.sin( turn );
			out.push( c.clone().addScaledVector( r0, w0 ).addScaledVector( r1, w1 ) );

		}

	}

	out.push( pts[ pts.length - 1 ].clone() );
	return out;

}

/** Rounded-rect profile: [{ x, y, nx, ny, s }] counter-clockwise, s = perimeter distance. */
function roundedRectProfile( hw, hd, r, cs ) {

	r = Math.min( r, hw * 0.98, hd * 0.98 );
	const cx = [ hw - r, - ( hw - r ), - ( hw - r ), hw - r ];
	const cy = [ hd - r, hd - r, - ( hd - r ), - ( hd - r ) ];
	const pts = [];
	for ( let k = 0; k < 4; k ++ ) {

		for ( let i = 0; i <= cs; i ++ ) {

			const a = ( k + i / cs ) * Math.PI / 2;
			const nx = Math.cos( a ), ny = Math.sin( a );
			pts.push( { x: cx[ k ] + r * nx, y: cy[ k ] + r * ny, nx, ny } );

		}

	}

	let s = 0;
	for ( let i = 0; i < pts.length; i ++ ) {

		if ( i ) s += Math.hypot( pts[ i ].x - pts[ i - 1 ].x, pts[ i ].y - pts[ i - 1 ].y );
		pts[ i ].s = s;

	}

	return pts;

}

/**
 * @param {object} o
 * @param {THREE.Vector3[]} o.points path (>= 2 points)
 * @param {number} o.width  size along `side`
 * @param {number} o.depth  size along tangent x side
 * @param {number} [o.radius] outer corner radius
 * @param {THREE.Vector3} [o.side] preferred side direction (made perpendicular to the path)
 * @param {{p:THREE.Vector3,n:THREE.Vector3}} [o.startCut]
 * @param {{p:THREE.Vector3,n:THREE.Vector3}} [o.endCut]
 * @param {boolean|[boolean,boolean]} [o.caps=true] flat end faces
 */
export function createSweptTubeGeometry( o ) {

	const pts = o.points;
	const n = pts.length;
	const prof = roundedRectProfile( o.width / 2, o.depth / 2, o.radius ?? 0.006, o.cornerSegments ?? 5 );
	const caps = Array.isArray( o.caps ) ? o.caps : [ o.caps ?? true, o.caps ?? true ];

	// tangents (averaged at interior points) and path distance
	const tang = [], dist = [ 0 ];
	for ( let i = 0; i < n; i ++ ) {

		const t = V3();
		if ( i > 0 ) t.add( pts[ i ].clone().sub( pts[ i - 1 ] ).normalize() );
		if ( i < n - 1 ) t.add( pts[ i + 1 ].clone().sub( pts[ i ] ).normalize() );
		tang.push( t.normalize() );
		if ( i ) dist.push( dist[ i - 1 ] + pts[ i ].distanceTo( pts[ i - 1 ] ) );

	}

	// frames: side vector carried along (path is planar or straight in this asset)
	const side0 = ( o.side ?? new THREE.Vector3( 1, 0, 0 ) ).clone();
	const rings = [];
	for ( let i = 0; i < n; i ++ ) {

		const t = tang[ i ];
		const a = side0.clone().addScaledVector( t, - side0.dot( t ) ).normalize();
		const b = new THREE.Vector3().crossVectors( t, a ).normalize();
		const ring = prof.map( ( q ) => ( {
			p: pts[ i ].clone().addScaledVector( a, q.x ).addScaledVector( b, q.y ),
			n: a.clone().multiplyScalar( q.nx ).addScaledVector( b, q.ny ),
			s: q.s,
		} ) );
		rings.push( ring );

	}

	const cut = ( ring, t, c ) => {

		if ( ! c ) return;
		const dn = t.dot( c.n );
		if ( Math.abs( dn ) < 1e-6 ) return;
		for ( const v of ring ) {

			const s = c.p.clone().sub( v.p ).dot( c.n ) / dn;
			v.p.addScaledVector( t, s );

		}

	};

	cut( rings[ 0 ], tang[ 0 ], o.startCut );
	cut( rings[ n - 1 ], tang[ n - 1 ], o.endCut );

	const b = new MeshBuilder();
	const rows = rings.map( ( ring, i ) => ring.map( ( v ) => b.vertex( v.p, v.n, v.s, dist[ i ] ) ) );
	for ( let i = 0; i < n - 1; i ++ ) b.strip( rows[ i ], rows[ i + 1 ], true );

	const capRing = ( ring, nrm ) => {

		const c = V3();
		ring.forEach( ( v ) => c.add( v.p ) );
		c.divideScalar( ring.length );
		const ci = b.vertex( c, nrm, 0, 0 );
		const u = new THREE.Vector3().crossVectors( nrm, Math.abs( nrm.y ) < 0.9 ? new THREE.Vector3( 0, 1, 0 ) : new THREE.Vector3( 1, 0, 0 ) ).normalize();
		const w = new THREE.Vector3().crossVectors( nrm, u );
		const idx = ring.map( ( v ) => {

			const d = v.p.clone().sub( c );
			return b.vertex( v.p, nrm, d.dot( u ), d.dot( w ) );

		} );
		for ( let k = 0; k < idx.length; k ++ ) b.tri( ci, idx[ k ], idx[ ( k + 1 ) % idx.length ] );

	};

	const capNormal = ( c, t, sign ) => {

		if ( c ) {

			const m = c.n.clone().normalize();
			return m.dot( t ) * sign > 0 ? m : m.negate();

		}

		return t.clone().multiplyScalar( sign );

	};

	if ( caps[ 0 ] ) capRing( rings[ 0 ], capNormal( o.startCut, tang[ 0 ], - 1 ) );
	if ( caps[ 1 ] ) capRing( rings[ n - 1 ], capNormal( o.endCut, tang[ n - 1 ], 1 ) );

	return { geometry: b.build( 'swept-tube' ), startRing: rings[ 0 ], endRing: rings[ n - 1 ], tangents: tang };

}

/**
 * Fillet weld bead around a closed ring of { p, n } (n = outward tube normal).
 * The bead centre sits `lift` out along n; its cross-section is a flattened
 * circle with periodic ripples (pitch metres) like a MIG bead.
 */
export function createWeldBeadGeometry( ring, o = {} ) {

	const r = o.radius ?? 0.0028;
	const pitch = o.pitch ?? 0.0032;
	const ripple = o.ripple ?? 0.16;
	const lift = o.lift ?? r * 0.15;
	const seg = o.segments ?? 8;
	const step = o.step ?? pitch / 3;
	const seed = o.seed ?? 0;
	const closed = o.closed ?? true;

	// resample the loop evenly
	const loop = ring.map( ( v ) => v.p );
	const L = [];
	let total = 0;
	for ( let i = 0; i < ( closed ? loop.length : loop.length - 1 ); i ++ ) {

		const d = loop[ ( i + 1 ) % loop.length ].distanceTo( loop[ i ] );
		L.push( d );
		total += d;

	}

	const count = Math.max( 12, Math.round( total / step ) ) + ( closed ? 0 : 1 );
	const span = closed ? count : count - 1;
	const samples = [];
	let seg0 = 0, acc = 0;
	for ( let k = 0; k < count; k ++ ) {

		const s = ( k / span ) * total;
		while ( acc + L[ seg0 ] < s && seg0 < L.length - 1 ) {

			acc += L[ seg0 ];
			seg0 ++;

		}

		const f = L[ seg0 ] > 0 ? ( s - acc ) / L[ seg0 ] : 0;
		const j = ( seg0 + 1 ) % loop.length;
		const p = loop[ seg0 ].clone().lerp( loop[ j ], f );
		const nn = ring[ seg0 ].n.clone().lerp( ring[ j ].n, f ).normalize();
		samples.push( { p, n: nn, s } );

	}

	const b = new MeshBuilder();
	const rows = [];
	for ( let k = 0; k < count; k ++ ) {

		const cur = samples[ k ];
		const kn = closed ? ( k + 1 ) % count : Math.min( k + 1, count - 1 );
		const kp = closed ? ( k - 1 + count ) % count : Math.max( k - 1, 0 );
		const t = samples[ kn ].p.clone().sub( samples[ kp ].p ).normalize();
		const nrm = cur.n.clone().addScaledVector( t, - cur.n.dot( t ) ).normalize();
		const bi = new THREE.Vector3().crossVectors( t, nrm ).normalize();
		const phase = ( cur.s / pitch ) * Math.PI * 2 + seed;
		const taper = closed ? 1 : Math.min( 1, Math.min( cur.s, total - cur.s ) / ( r * 2 ) + 0.15 );
		const rk = taper * r * ( 1 + ripple * Math.pow( 0.5 + 0.5 * Math.sin( phase ), 3 ) - ripple * 0.3 );
		const c = cur.p.clone().addScaledVector( nrm, lift );
		const row = [];
		for ( let i = 0; i < seg; i ++ ) {

			const a = ( i / seg ) * Math.PI * 2;
			const ca = Math.cos( a ), sa = Math.sin( a );
			// flattened: thinner along the surface normal
			const p = c.clone().addScaledVector( nrm, ca * rk * 0.62 ).addScaledVector( bi, sa * rk * 1.15 );
			const nv = nrm.clone().multiplyScalar( ca / 0.62 ).addScaledVector( bi, sa / 1.15 ).normalize();
			row.push( b.vertex( p, nv, cur.s, a * rk ) );

		}

		rows.push( row );

	}

	for ( let k = 0; k < ( closed ? count : count - 1 ); k ++ ) b.strip( rows[ k ], rows[ ( k + 1 ) % count ], true );
	return b.build( 'weld-bead' );

}
