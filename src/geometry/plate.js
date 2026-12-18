// Plates: any 2D outline (THREE.Shape, holes allowed) given real thickness and
// a rounded edge break on every edge, with clean normals.
// Local frame: outline in XY, thickness along Z, centred (z in [-t/2, t/2]).
//
// The edge profile is a quarter-round of radius `bevel` on top and bottom;
// corners of the outline sharper than `creaseAngle` stay crisp (split normals),
// curves stay smooth. A rounded-rect outline whose corner radius equals the
// bevel gives a box with every edge rounded (see createBevelBoxGeometry).
import * as THREE from 'three';
import { MeshBuilder } from './MeshBuilder.js';

/** Rounded rectangle centred on the origin. r = 0 gives sharp corners. */
export function roundedRectShape( w, h, r = 0, segments = 8 ) {

	const s = new THREE.Shape();
	const x = - w / 2, y = - h / 2;
	r = Math.min( r, w / 2, h / 2 );
	if ( r <= 0 ) {

		s.moveTo( x, y ); s.lineTo( x + w, y ); s.lineTo( x + w, y + h ); s.lineTo( x, y + h ); s.closePath();
		return s;

	}

	s.moveTo( x + r, y );
	s.lineTo( x + w - r, y ); s.absarc( x + w - r, y + r, r, - Math.PI / 2, 0, false );
	s.lineTo( x + w, y + h - r ); s.absarc( x + w - r, y + h - r, r, 0, Math.PI / 2, false );
	s.lineTo( x + r, y + h ); s.absarc( x + r, y + h - r, r, Math.PI / 2, Math.PI, false );
	s.lineTo( x, y + r ); s.absarc( x + r, y + r, r, Math.PI, Math.PI * 1.5, false );
	s.userData = { segments };
	return s;

}

/** Regular polygon (e.g. 6 for a hex) with circumradius R, flat side on top when flatTop. */
export function polygonShape( sides, R, flatTop = true ) {

	const s = new THREE.Shape();
	const off = flatTop ? Math.PI / sides : 0;
	for ( let i = 0; i < sides; i ++ ) {

		const a = off + ( i / sides ) * Math.PI * 2;
		if ( i === 0 ) s.moveTo( R * Math.cos( a ), R * Math.sin( a ) );
		else s.lineTo( R * Math.cos( a ), R * Math.sin( a ) );

	}

	s.closePath();
	return s;

}

export function circlePath( r, cx = 0, cy = 0, PathClass = THREE.Path ) {

	const p = new PathClass();
	p.absarc( cx, cy, r, 0, Math.PI * 2, false );
	return p;

}

/** Circle shape with optional concentric hole (washer / ring). */
export function ringShape( rOuter, rInner = 0 ) {

	const s = circlePath( rOuter, 0, 0, THREE.Shape );
	if ( rInner > 0 ) s.holes.push( circlePath( rInner ) );
	return s;

}

function cleanContour( pts ) {

	const out = [];
	for ( const p of pts ) {

		const q = out[ out.length - 1 ];
		if ( ! q || q.distanceToSquared( p ) > 1e-14 ) out.push( p.clone() );

	}

	while ( out.length > 2 && out[ 0 ].distanceToSquared( out[ out.length - 1 ] ) < 1e-14 ) out.pop();
	return out;

}

/**
 * @param {THREE.Shape} shape
 * @param {object} [o]
 * @param {number} [o.thickness=0.01]
 * @param {number} [o.bevel=0.001]        edge-break radius (m), clamped to < t/2
 * @param {number} [o.bevelSegments=3]
 * @param {number} [o.curveSegments=24]   samples per curve of the outline
 * @param {number} [o.creaseAngle=35]     degrees; sharper outline corners keep split normals
 * @returns {THREE.BufferGeometry}
 */
export function createPlateGeometry( shape, o = {} ) {

	const t = o.thickness ?? 0.01;
	const bev = Math.max( 0, Math.min( o.bevel ?? 0.001, t * 0.499 ) );
	const bs = bev > 0 ? Math.max( 1, o.bevelSegments ?? 3 ) : 0;
	const crease = Math.cos( THREE.MathUtils.degToRad( o.creaseAngle ?? 35 ) );
	const ex = shape.extractPoints( o.curveSegments ?? shape.userData?.segments ?? 24 );

	let outer = cleanContour( ex.shape );
	if ( THREE.ShapeUtils.isClockWise( outer ) ) outer.reverse();
	const holes = ex.holes.map( ( h ) => {

		const c = cleanContour( h );
		if ( ! THREE.ShapeUtils.isClockWise( c ) ) c.reverse();
		return c;

	} );

	const b = new MeshBuilder();
	const contours = [ outer, ...holes ];

	// profile rings: { d: inset, z, nr: radial normal weight, nz }
	const rings = [];
	const ht = t / 2;
	if ( bs === 0 ) {

		rings.push( { d: 0, z: ht, nr: 1, nz: 0 }, { d: 0, z: - ht, nr: 1, nz: 0 } );

	} else {

		for ( let i = 0; i <= bs; i ++ ) {

			const th = ( i / bs ) * Math.PI / 2;
			rings.push( { d: bev * ( 1 - Math.sin( th ) ), z: ht - bev + bev * Math.cos( th ), nr: Math.sin( th ), nz: Math.cos( th ) } );

		}

		for ( let i = 0; i <= bs; i ++ ) {

			const th = Math.PI / 2 + ( i / bs ) * Math.PI / 2;
			rings.push( { d: bev * ( 1 - Math.sin( th ) ), z: - ht + bev + bev * Math.cos( th ), nr: Math.sin( th ), nz: Math.cos( th ) } );

		}

	}

	const insetContours = [];

	for ( const pts of contours ) {

		const n = pts.length;
		const en = []; // outward normal of edge i -> i+1
		const len = [ 0 ];
		for ( let i = 0; i < n; i ++ ) {

			const a = pts[ i ], c = pts[ ( i + 1 ) % n ];
			const d = new THREE.Vector2().subVectors( c, a ).normalize();
			en.push( new THREE.Vector2( d.y, - d.x ) );
			if ( i > 0 ) len.push( len[ i - 1 ] + pts[ i ].distanceTo( pts[ i - 1 ] ) );

		}

		// per point: miter direction (for the inset) and one or two shading normals
		const info = pts.map( ( p, i ) => {

			const np = en[ ( i - 1 + n ) % n ], nn = en[ i ];
			const m = new THREE.Vector2().addVectors( np, nn );
			if ( m.lengthSq() < 1e-12 ) m.copy( nn );
			m.normalize();
			const miter = 1 / Math.max( m.dot( nn ), 0.3 );
			const split = np.dot( nn ) < crease;
			return { p, m, miter, split, nPrev: split ? np : m, nNext: split ? nn : m };

		} );

		insetContours.push( info.map( ( q ) => q.p.clone().addScaledVector( q.m, - q.miter * bev ) ) );

		// rings of vertices: for each ring, per point [idxForPrevEdge, idxForNextEdge]
		const ringIdx = rings.map( ( r ) => info.map( ( q, i ) => {

			const pos = q.p.clone().addScaledVector( q.m, - q.miter * r.d );
			const mk = ( n2 ) => b.vertex( [ pos.x, pos.y, r.z ], [ n2.x * r.nr, n2.y * r.nr, r.nz ], len[ i ], r.z );
			const a = mk( q.nPrev );
			return [ a, q.split ? mk( q.nNext ) : a ];

		} ) );

		for ( let k = 0; k < rings.length - 1; k ++ ) {

			if ( rings[ k ].z === rings[ k + 1 ].z && rings[ k ].d === rings[ k + 1 ].d ) continue;
			for ( let i = 0; i < n; i ++ ) {

				const j = ( i + 1 ) % n;
				b.quad( ringIdx[ k ][ i ][ 1 ], ringIdx[ k ][ j ][ 0 ], ringIdx[ k + 1 ][ j ][ 0 ], ringIdx[ k + 1 ][ i ][ 1 ] );

			}

		}

	}

	// top and bottom faces
	const [ io, ...ih ] = insetContours;
	const tris = THREE.ShapeUtils.triangulateShape( io, ih );
	const flat = [ ...io, ...ih.flat() ];
	for ( const [ z, nz ] of [ [ ht, 1 ], [ - ht, - 1 ] ] ) {

		const ids = flat.map( ( v ) => b.vertex( [ v.x, v.y, z ], [ 0, 0, nz ], v.x, v.y ) );
		for ( const [ i, j, k ] of tris ) b.tri( ids[ i ], ids[ j ], ids[ k ] );

	}

	return b.build( 'plate' );

}

/**
 * Box with every edge rounded (radius) - centred, X = width, Y = height, Z = depth.
 * radius 0 gives a sharp box; small radii (0.5-2 mm) read as a machined edge break.
 */
export function createBevelBoxGeometry( o = {} ) {

	const w = o.width ?? 0.1, h = o.height ?? 0.1, d = o.depth ?? 0.1;
	const r = Math.min( o.radius ?? 0.002, w / 2 * 0.999, h / 2 * 0.999, d / 2 * 0.499 );
	const seg = o.segments ?? 4;
	// bevel a hair under the corner radius so the inset outline never collapses to a point
	return createPlateGeometry( roundedRectShape( w, h, r, seg ), { thickness: d, bevel: r * 0.97, bevelSegments: seg, curveSegments: seg, creaseAngle: 80 } );

}
