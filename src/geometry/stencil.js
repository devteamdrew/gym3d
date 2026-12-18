// Stencil digits for cut / engraved numbers on steel (slot numbers on uprights).
// Every digit is a set of separate stroke polygons with bridges between them,
// the way laser-cut numbers are made, so no glyph has islands or overlaps.
// Glyph box: width 0.56, height 1 (units of glyph height), stroke 0.13.
import * as THREE from 'three';

const H = 0.065; // half stroke
const GW = 0.56; // glyph advance (without spacing)
const XL = H, XR = GW - H, YB = H, YT = 1 - H;

const arc = ( cx, cy, r, a0, a1, step = 12 ) => {

	const n = Math.max( 2, Math.ceil( Math.abs( a1 - a0 ) / step ) );
	return Array.from( { length: n + 1 }, ( _, i ) => {

		const a = THREE.MathUtils.degToRad( a0 + ( a1 - a0 ) * ( i / n ) );
		return [ cx + r * Math.cos( a ), cy + r * Math.sin( a ) ];

	} );

};

const join = ( ...parts ) => parts.flat();
const rot180 = ( strokes ) => strokes.map( ( s ) => s.map( ( [ x, y ] ) => [ GW - x, 1 - y ] ) );

const CX = GW / 2;
const SIX = [
	[ [ 0.46, YT ], [ 0.3, 0.82 ], [ 0.17, 0.66 ], [ 0.1, 0.5 ] ],
	arc( CX, 0.28, 0.215, 165, 255 ),
	arc( CX, 0.28, 0.215, 80, - 75 ),
];

// centre-line polylines per digit
const DIGITS = {
	'0': [ join( arc( CX, 0.715, 0.215, 100, 180 ), arc( CX, 0.285, 0.215, 180, 260 ) ), join( arc( CX, 0.715, 0.215, 80, 0 ), arc( CX, 0.285, 0.215, 0, - 80 ) ) ],
	'1': [ [ [ 0.1, 0.74 ], [ 0.34, YT ], [ 0.34, 0 ] ] ],
	'2': [ join( arc( CX, 0.715, 0.215, 160, - 15 ), [ [ 0.13, 0.22 ] ] ), [ [ XL - H, YB ], [ GW, YB ] ] ],
	'3': [ arc( CX, 0.72, 0.2, 160, - 25 ), [ [ 0.15, 0.5 ], [ 0.4, 0.5 ] ], arc( CX, 0.28, 0.215, 25, - 160 ) ],
	'4': [ [ [ 0.36, YT ], [ XL, 0.32 ], [ GW, 0.32 ] ], [ [ 0.41, 0.63 ], [ 0.41, 0.42 ] ], [ [ 0.41, 0.22 ], [ 0.41, 0 ] ] ],
	'5': [ [ [ XR + H, YT ], [ 0.16, YT ] ], [ [ XL, 0.86 ], [ XL, 0.64 ] ], arc( 0.27, 0.31, 0.225, 125, - 155 ) ],
	'6': SIX,
	'7': [ [ [ 0, YT ], [ XR + H, YT ] ], [ [ 0.46, 0.8 ], [ 0.19, 0 ] ] ],
	'8': [ arc( CX, 0.75, 0.15, 100, 260 ), arc( CX, 0.75, 0.15, 80, - 80 ), arc( CX, 0.27, 0.17, 100, 260 ), arc( CX, 0.27, 0.17, 80, - 80 ) ],
	'9': rot180( SIX ),
};

/** Offset a centre-line polyline to a closed polygon (miter joins, square ends). */
function strokePolygon( pts, h ) {

	const P = pts.map( ( p ) => new THREE.Vector2( p[ 0 ], p[ 1 ] ) );
	const n = P.length;
	const segN = [];
	for ( let i = 0; i < n - 1; i ++ ) {

		const d = new THREE.Vector2().subVectors( P[ i + 1 ], P[ i ] ).normalize();
		segN.push( new THREE.Vector2( - d.y, d.x ) );

	}

	const left = [], right = [];
	for ( let i = 0; i < n; i ++ ) {

		const a = segN[ Math.max( 0, i - 1 ) ], b = segN[ Math.min( n - 2, i ) ];
		const m = new THREE.Vector2().addVectors( a, b ).normalize();
		const len = h / Math.max( 0.35, m.dot( b ) );
		left.push( P[ i ].clone().addScaledVector( m, len ) );
		right.push( P[ i ].clone().addScaledVector( m, - len ) );

	}

	return [ ...left, ...right.reverse() ];

}

/**
 * Shapes for a number string, in (x, y) with the text's bounding box centred on (cx, cy).
 * @param {string} text digits only
 * @param {number} height glyph height (m)
 * @param {object} [o] cx, cy (centre), spacing (fraction of height, default 0.14), mirror (flip x),
 *   weight (stroke-width multiplier, default 1; ~1.35 gives a bold cut that still keeps its bridges)
 * @returns {{outer: THREE.Vector2[], holes: []}[]}
 */
export function stencilTextShapes( text, height, o = {} ) {

	const sp = o.spacing ?? 0.14;
	const chars = String( text ).split( '' ).filter( ( c ) => DIGITS[ c ] );
	const total = chars.length * GW + Math.max( 0, chars.length - 1 ) * sp;
	const out = [];
	chars.forEach( ( c, i ) => {

		const x0 = i * ( GW + sp ) - total / 2;
		for ( const stroke of DIGITS[ c ] ) {

			const poly = strokePolygon( stroke, H * ( o.weight ?? 1 ) ).map( ( v ) => {

				const x = ( v.x + x0 ) * height, y = ( v.y - 0.5 ) * height;
				return new THREE.Vector2( ( o.cx ?? 0 ) + ( o.mirror ? - x : x ), ( o.cy ?? 0 ) + y );

			} );
			out.push( { outer: poly, holes: [] } );

		}

	} );
	return out;

}

/** Width of a stencil number string (m) at a given height. */
export function stencilTextWidth( text, height, spacing = 0.14 ) {

	const n = String( text ).length;
	return ( n * GW + Math.max( 0, n - 1 ) * spacing ) * height;

}
