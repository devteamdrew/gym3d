// Cached fixed-barbell geometry, one set of buffers per (weight, detail) for the heads and one per
// (type, detail) for the handle, so a rack of ten draws one InstancedMesh per (size, part).
// Frame: bar axis X, handle centre at the origin, +Y up; EZ camber in the XZ plane.
import * as THREE from 'three';
import { mergeAll } from '../../geometry/hardware.js';
import { labelGlyphs } from '../iron-plates/digits.js';
import { lathe, V3, bendPath, sweepRound } from '../ez-curl-bar/bar-kit.js';
import { fixedBarbellSpec, HANDLE } from './sizes.js';

export const DETAIL = {
	high: { seg: 72, arc: 6, handleSeg: 40, glyphSeg: 4, numbers: true },
	low: { seg: 40, arc: 3, handleSeg: 20, glyphSeg: 2, numbers: true },
	far: { seg: 24, arc: 2, handleSeg: 12, glyphSeg: 1, numbers: false },
};

const CACHE = new Map();
const arc = ( cx, cy, r, a0, a1, n ) => Array.from( { length: n + 1 }, ( _, i ) => {

	const a = a0 + ( a1 - a0 ) * ( i / n );
	return [ cx + r * Math.cos( a ), cy + r * Math.sin( a ) ];

} );

/** Mirror a +X part to the -X end by a half turn about Y (numbers stay readable from outside). */
function bothEnds( g ) {

	return mergeAll( [ g, g.clone().rotateY( Math.PI ) ] );

}

/** Head solid (r, a) profile, a = 0 at the inner face; used by the fit checks too. */
export function headOutline( s, n = 8 ) {

	const { R, T, fo, fi } = s;
	return [
		[ HANDLE.R + 0.0005, 0 ],
		...arc( R - fi, fi, fi, - Math.PI / 2, 0, n ),
		...arc( R - fo, T - fo, fo, 0, Math.PI / 2, n ),
		[ 0, T ],
	];

}

/** Raised numerals on the +X outer face: glyph (u right, v up) seen from +X -> world (x, v, -u). */
function numbersGeometry( s, det ) {

	const N = s.number;
	const glyphs = labelGlyphs( s.label, N.h, { aspect: N.aspect, gap: N.gap, seg: det.glyphSeg } );
	const shapes = glyphs.map( ( g ) => {

		const sh = new THREE.Shape( g.outer.map( ( p ) => new THREE.Vector2( p[ 0 ], p[ 1 ] ) ) );
		for ( const h of g.holes ) sh.holes.push( new THREE.Path( h.map( ( p ) => new THREE.Vector2( p[ 0 ], p[ 1 ] ) ) ) );
		return sh;

	} );
	const depth = N.proud + 0.0003;
	const g = new THREE.ExtrudeGeometry( shapes, { depth, bevelEnabled: false, curveSegments: 2 } );
	if ( ! g.index ) g.setIndex( Array.from( { length: g.attributes.position.count }, ( _, i ) => i ) );
	const m = new THREE.Matrix4().set(
		0, 0, 1, s.x1 - 0.0003,
		0, 1, 0, 0,
		- 1, 0, 0, 0,
		0, 0, 0, 1,
	);
	g.applyMatrix4( m );
	return g;

}

/**
 * Head set of one weight (cached): heads (rubber), ring (paint), numbers (paint), both ends.
 * @returns {{ spec, heads, ring, numbers, tris }}
 */
export function getHeadGeometry( weight, detail = 'high' ) {

	const s = fixedBarbellSpec( weight );
	const det = DETAIL[ detail ] ?? DETAIL.high;
	const key = `${s.key}|${detail}`;
	if ( CACHE.has( key ) ) return CACHE.get( key );

	const prof = headOutline( s, det.arc ).map( ( [ r, a ] ) => [ r, a + s.x0 ] );
	const head = lathe( prof, { segments: det.seg, crease: 35 } );
	const [ r0, r1 ] = s.ringR, a1 = s.x1, p = s.ringProud;
	const ring = lathe( [ [ r1, a1 - 0.0002 ], [ r1, a1 + p ], [ r0, a1 + p ], [ r0, a1 - 0.0002 ] ], { segments: det.seg, crease: 30 } );
	const set = { spec: s, heads: bothEnds( head ), ring: bothEnds( ring ) };
	set.heads.name = `fixed-barbell-heads-${s.key}`;
	set.ring.name = `fixed-barbell-ring-${s.key}`;
	if ( det.numbers ) {

		set.numbers = bothEnds( numbersGeometry( s, det ) );
		set.numbers.name = `fixed-barbell-numbers-${s.key}`;

	}

	set.tris = [ set.heads, set.ring, set.numbers ].reduce( ( t, g ) => t + ( g ? g.index.count / 3 : 0 ), 0 );
	CACHE.set( key, set );
	return set;

}

/** Ferrule + handle-end profile pieces at both ends (x from inner/2 - ferruleL to inner/2). */
function ferrules( seg ) {

	const x = HANDLE.inner / 2, L = HANDLE.ferruleL, rf = HANDLE.ferruleR, rh = HANDLE.R, c = 0.0012;
	const f = lathe( [ [ rh, x - L - 0.002 ], [ rh + 0.0003, x - L - 0.0004 ], [ rf - c, x - L ], [ rf, x - L + c ], [ rf, x + 0.001 ] ], { segments: seg, crease: 35 } );
	return bothEnds( f );

}

/** EZ handle centre line (XZ, camber horizontal), corners of the W. */
export const EZ_CORNERS = [ [ 0.32, 0 ], [ 0.15, 0.07 ], [ 0.065, - 0.02 ] ];
const EZ_BEND_R = 0.04;

function ezCorners() {

	const half = EZ_CORNERS.map( ( [ x, z ] ) => V3( x, 0, z ) );
	const end = V3( HANDLE.inner / 2 + 0.002, 0, 0 );
	return [ end.clone().setX( - end.x ), ...half.map( ( p ) => p.clone().setX( - p.x ) ), ...half.slice().reverse(), end ];

}

/**
 * Handle of one type (cached).
 * straight: { smooth: handle + ferrules (knurl family on the grip bands), knurl: null }
 * ez: { smooth: swept W + ferrules, knurl: [ +X piece, -X piece ] (straight cylinders on the
 * outer angled legs, knurl axis per piece) }
 */
export function getHandleGeometry( type = 'straight', detail = 'high' ) {

	const det = DETAIL[ detail ] ?? DETAIL.high;
	const key = `handle|${type}|${detail}`;
	if ( CACHE.has( key ) ) return CACHE.get( key );
	const R = HANDLE.R, x = HANDLE.inner / 2;
	let set;
	if ( type === 'ez' ) {

		const corners = ezCorners();
		const path = bendPath( corners, EZ_BEND_R, detail === 'far' ? 20 : 8 );
		const tube = sweepRound( path.points, R, { radial: det.handleSeg } );
		const smooth = mergeAll( [ tube, ferrules( det.handleSeg ) ] );
		// knurled outer legs: the straight part of (0.30, 0) -> (0.16, 0.065) between the bend tangents
		const legs = [ 1, - 1 ].map( ( sx ) => {

			const a = V3( sx * EZ_CORNERS[ 0 ][ 0 ], 0, EZ_CORNERS[ 0 ][ 1 ] ), b = V3( sx * EZ_CORNERS[ 1 ][ 0 ], 0, EZ_CORNERS[ 1 ][ 1 ] );
			const dir = b.clone().sub( a ).normalize(), len = a.distanceTo( b );
			const pad = 0.02; // clear of the bends' tangent points
			const p0 = a.clone().addScaledVector( dir, pad ), l = len - 2 * pad;
			const g = lathe( [ [ R + 0.00025, 0 ], [ R + 0.00025, l ] ], { segments: det.handleSeg * 2 } );
			const q = new THREE.Quaternion().setFromUnitVectors( V3( 1, 0, 0 ), dir );
			g.applyMatrix4( new THREE.Matrix4().compose( p0, q, V3( 1, 1, 1 ) ) );
			return { geo: g, axis: dir.toArray().map( ( v ) => + v.toFixed( 6 ) ), origin: p0.toArray().map( ( v ) => + v.toFixed( 6 ) ) };

		} );
		set = { type, smooth, knurl: legs };

	} else {

		const bar = lathe( [ [ R, - x + 0.002 ], [ R, x - 0.002 ] ], { segments: det.handleSeg * 2 } );
		set = { type: 'straight', smooth: mergeAll( [ bar, ferrules( det.handleSeg ) ] ), knurl: null, bands: [ [ - HANDLE.knurl[ 1 ], - HANDLE.knurl[ 0 ] ], [ HANDLE.knurl[ 0 ], HANDLE.knurl[ 1 ] ] ] };

	}

	set.tris = set.smooth.index.count / 3 + ( set.knurl ? set.knurl.reduce( ( t, k ) => t + k.geo.index.count / 3, 0 ) : 0 );
	CACHE.set( key, set );
	return set;

}

export const geometryCacheSize = () => CACHE.size;
