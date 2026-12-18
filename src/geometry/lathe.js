// Surfaces of revolution with clean creases: chamfered cylinders, sleeves,
// collars, washers, bar ends, studio coves.
// Local frame: revolved around +Y. Use orientAxis() to lay it along X or Z.
import * as THREE from 'three';
import { MeshBuilder, orientAxis } from './MeshBuilder.js';

/**
 * Revolve a polyline profile [[r, y], ...] around Y.
 * Walk the profile so the solid is on your LEFT in (r right, y up) - e.g. a
 * solid cylinder goes (0,-h) -> (R,-h) -> (R,h) -> (0,h) - and normals point
 * out of the solid. Corners sharper than creaseAngle get split normals.
 * @param {number[][]} profile
 * @param {object} [o]
 * @param {number} [o.segments=48]
 * @param {number} [o.creaseAngle=30]  degrees
 * @param {boolean} [o.closed=false]   profile is a closed loop (e.g. a tube wall)
 * @param {boolean} [o.flip=false]     invert normals (inside-facing surfaces, coves)
 * @param {number} [o.phiStart=0]
 * @param {number} [o.phiLength=2PI]
 */
export function revolveProfile( profile, o = {} ) {

	const seg = o.segments ?? 48;
	const crease = Math.cos( THREE.MathUtils.degToRad( o.creaseAngle ?? 30 ) );
	const closed = !! o.closed;
	const flip = o.flip ? - 1 : 1;
	const phi0 = o.phiStart ?? 0, phiL = o.phiLength ?? Math.PI * 2;
	const full = Math.abs( phiL - Math.PI * 2 ) < 1e-6;
	const n = profile.length;
	const ecount = closed ? n : n - 1;

	// edge normals in (r, y): right-hand of travel = (dy, -dr)
	const en = [];
	const elen = [];
	for ( let i = 0; i < ecount; i ++ ) {

		const a = profile[ i ], c = profile[ ( i + 1 ) % n ];
		const dr = c[ 0 ] - a[ 0 ], dy = c[ 1 ] - a[ 1 ];
		const l = Math.hypot( dr, dy ) || 1;
		en.push( [ ( dy / l ) * flip, ( - dr / l ) * flip ] );
		elen.push( l );

	}

	// per point: normal used by the previous edge and by the next edge
	const pts = profile.map( ( p, i ) => {

		const prev = closed ? en[ ( i - 1 + n ) % n ] : en[ i - 1 ];
		const next = closed ? en[ i ] : en[ i ];
		if ( ! prev ) return { p, a: next, b: next };
		if ( ! next ) return { p, a: prev, b: prev };
		const dot = prev[ 0 ] * next[ 0 ] + prev[ 1 ] * next[ 1 ];
		if ( dot < crease ) return { p, a: prev, b: next };
		const m = [ prev[ 0 ] + next[ 0 ], prev[ 1 ] + next[ 1 ] ];
		return { p, a: m, b: m };

	} );

	const b = new MeshBuilder();
	const cols = full ? seg : seg + 1;
	let v = 0;
	for ( let e = 0; e < ecount; e ++ ) {

		const A = pts[ e ], B = pts[ ( e + 1 ) % n ];
		const rowA = [], rowB = [];
		for ( let s = 0; s < cols; s ++ ) {

			const ph = phi0 + ( s / seg ) * phiL;
			const c = Math.cos( ph ), sn = Math.sin( ph );
			const u = s / seg;
			const mk = ( P, N, vv ) => b.vertex( [ P[ 0 ] * c, P[ 1 ], P[ 0 ] * sn ], [ N[ 0 ] * c, N[ 1 ], N[ 0 ] * sn ], u, vv );
			rowA.push( mk( A.p, A.b, v ) );
			rowB.push( mk( B.p, B.a, v + elen[ e ] ) );

		}

		b.strip( rowA, rowB, full );
		v += elen[ e ];

	}

	return b.build( 'revolve' );

}

/**
 * Solid cylinder with a 45-degree chamfer (or round, if fillet:true) on both ends.
 * @param {object} [o]
 * @param {number} [o.radius=0.025]
 * @param {number} [o.length=0.1]
 * @param {number} [o.chamfer=0.001]
 * @param {boolean} [o.fillet=false]   rounded instead of chamfered ends
 * @param {number} [o.segments=48]
 * @param {'x'|'y'|'z'} [o.axis='y']
 * @param {boolean} [o.center=true]    centred on the origin; false = base at 0
 */
export function createChamferedCylinderGeometry( o = {} ) {

	const r = o.radius ?? 0.025, L = o.length ?? 0.1;
	const c = Math.min( o.chamfer ?? 0.001, r * 0.9, L * 0.45 );
	const y0 = o.center === false ? 0 : - L / 2, y1 = y0 + L;
	const prof = [ [ 0, y0 ] ];
	if ( c > 0 && o.fillet ) {

		const k = 4;
		for ( let i = 0; i <= k; i ++ ) {

			const a = ( i / k ) * Math.PI / 2;
			prof.push( [ r - c + c * Math.sin( a ), y0 + c - c * Math.cos( a ) ] );

		}

		for ( let i = 0; i <= k; i ++ ) {

			const a = ( i / k ) * Math.PI / 2;
			prof.push( [ r - c + c * Math.cos( a ), y1 - c + c * Math.sin( a ) ] );

		}

	} else if ( c > 0 ) {

		prof.push( [ r - c, y0 ], [ r, y0 + c ], [ r, y1 - c ], [ r - c, y1 ] );

	} else {

		prof.push( [ r, y0 ], [ r, y1 ] );

	}

	prof.push( [ 0, y1 ] );
	return orientAxis( revolveProfile( prof, { segments: o.segments ?? 48, creaseAngle: o.fillet ? 50 : 30 } ), o.axis );

}

/**
 * Hollow cylinder (sleeve, collar, round tube) with chamfered edges.
 * @param {object} [o] radius, innerRadius, length, chamfer, segments, axis, center
 */
export function createSleeveGeometry( o = {} ) {

	const R = o.radius ?? 0.025, ri = o.innerRadius ?? R * 0.8, L = o.length ?? 0.1;
	const c = Math.min( o.chamfer ?? 0.0008, ( R - ri ) * 0.45, L * 0.45 );
	const y0 = o.center === false ? 0 : - L / 2, y1 = y0 + L;
	// closed loop, solid on the left: bottom inner -> bottom outer -> top outer -> top inner
	const prof = [
		[ ri + c, y0 ], [ R - c, y0 ], [ R, y0 + c ], [ R, y1 - c ], [ R - c, y1 ],
		[ ri + c, y1 ], [ ri, y1 - c ], [ ri, y0 + c ],
	];
	return orientAxis( revolveProfile( prof, { segments: o.segments ?? 48, closed: true } ), o.axis );

}
