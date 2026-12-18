// Bold extended block digits for the raised plate numerals (the real plates use a heavy, wide,
// squarish sans). The house stencil digits (src/geometry/stencil.js) are cut steel numbers with
// bridges; moulded numerals have none, so the plates draw their own: seven-segment-style block
// outlines with rounded corners and real counters (holes).
//
// glyphOutlines( char ) -> { outer: [[x,y]...] CCW, holes: [[[x,y]...] CW ...] } in a unit box
// (x 0..1, y 0..1); labelGlyphs( label, h, { cx, aspect, gap, dot } ) -> metric outlines, rounded.

const SX = 0.215, SY = 0.215; // stroke widths in box units (x before the aspect stretch)
const M = 0.5;

const rect = ( x0, y0, x1, y1 ) => [ [ x0, y0 ], [ x1, y0 ], [ x1, y1 ], [ x0, y1 ] ];
const cw = ( p ) => p.slice().reverse();
const rot180 = ( p ) => p.map( ( [ x, y ] ) => [ 1 - x, 1 - y ] );

const G = {
	0: { outer: rect( 0, 0, 1, 1 ), holes: [ cw( rect( SX, SY, 1 - SX, 1 - SY ) ) ] },
	1: { outer: [ [ 0.42, 0 ], [ 0.42 + SX * 1.15, 0 ], [ 0.42 + SX * 1.15, 1 ], [ 0.47, 1 ], [ 0.14, 0.8 ], [ 0.14, 0.6 ], [ 0.42, 0.76 ] ], holes: [] },
	2: { outer: [ [ 0, 0 ], [ 1, 0 ], [ 1, SY ], [ SX, SY ], [ SX, M - SY / 2 ], [ 1, M - SY / 2 ], [ 1, 1 ], [ 0, 1 ], [ 0, 1 - SY ], [ 1 - SX, 1 - SY ], [ 1 - SX, M + SY / 2 ], [ 0, M + SY / 2 ] ], holes: [] },
	3: { outer: [ [ 0, 0 ], [ 1, 0 ], [ 1, 1 ], [ 0, 1 ], [ 0, 1 - SY ], [ 1 - SX, 1 - SY ], [ 1 - SX, M + SY / 2 ], [ 0.2, M + SY / 2 ], [ 0.2, M - SY / 2 ], [ 1 - SX, M - SY / 2 ], [ 1 - SX, SY ], [ 0, SY ] ], holes: [] },
	4: {
		outer: [ [ 1 - SX * 1.1, 0 ], [ 1, 0 ], [ 1, 1 ], [ 0.58, 1 ], [ 0, 0.44 ], [ 0, 0.2 ], [ 1 - SX * 1.1, 0.2 ] ],
		holes: [ cw( [ [ 0.27, 0.2 + SY ], [ 1 - SX * 1.1, 0.2 + SY ], [ 1 - SX * 1.1, 0.79 ] ] ) ],
	},
	5: { outer: [ [ 0, 0 ], [ 1, 0 ], [ 1, M + SY / 2 ], [ SX, M + SY / 2 ], [ SX, 1 - SY ], [ 1, 1 - SY ], [ 1, 1 ], [ 0, 1 ], [ 0, M - SY / 2 ], [ 1 - SX, M - SY / 2 ], [ 1 - SX, SY ], [ 0, SY ] ], holes: [] },
	6: { outer: [ [ 0, 0 ], [ 1, 0 ], [ 1, M + SY / 2 ], [ SX, M + SY / 2 ], [ SX, 1 - SY ], [ 1, 1 - SY ], [ 1, 1 ], [ 0, 1 ] ], holes: [ cw( rect( SX, SY, 1 - SX, M - SY / 2 ) ) ] },
	7: { outer: [ [ 1 - SX * 1.1, 0 ], [ 1, 0 ], [ 1, 1 ], [ 0, 1 ], [ 0, 1 - SY ], [ 1 - SX * 1.1, 1 - SY ] ], holes: [] },
	8: { outer: rect( 0, 0, 1, 1 ), holes: [ cw( rect( SX, SY, 1 - SX, M - SY / 2 ) ), cw( rect( SX, M + SY / 2, 1 - SX, 1 - SY ) ) ] },
};
G[ 9 ] = { outer: rot180( G[ 6 ].outer ), holes: G[ 6 ].holes.map( rot180 ) };

/** Round every corner of a closed polygon: convex corners rConvex, concave rConcave (metric). */
function roundPoly( pts, rConvex, rConcave, seg = 4 ) {

	const n = pts.length;
	let area = 0;
	for ( let i = 0; i < n; i ++ ) {

		const a = pts[ i ], b = pts[ ( i + 1 ) % n ];
		area += a[ 0 ] * b[ 1 ] - b[ 0 ] * a[ 1 ];

	}

	const sgn = area > 0 ? 1 : - 1; // CCW = +1
	const out = [];
	for ( let i = 0; i < n; i ++ ) {

		const p = pts[ i ], a = pts[ ( i - 1 + n ) % n ], b = pts[ ( i + 1 ) % n ];
		const ux = p[ 0 ] - a[ 0 ], uy = p[ 1 ] - a[ 1 ], vx = b[ 0 ] - p[ 0 ], vy = b[ 1 ] - p[ 1 ];
		const lu = Math.hypot( ux, uy ), lv = Math.hypot( vx, vy );
		const cross = ( ux * vy - uy * vx ) * sgn;
		const cosT = ( ux * vx + uy * vy ) / ( lu * lv );
		const phi = Math.acos( Math.min( 1, Math.max( - 1, cosT ) ) ); // turning angle
		let r = cross > 0 ? rConvex : rConcave;
		if ( r <= 0 || phi < 1e-3 ) {

			out.push( p );
			continue;

		}

		let d = r * Math.tan( phi / 2 );
		d = Math.min( d, 0.45 * lu, 0.45 * lv );
		const p0 = [ p[ 0 ] - ux / lu * d, p[ 1 ] - uy / lu * d ], p1 = [ p[ 0 ] + vx / lv * d, p[ 1 ] + vy / lv * d ];
		for ( let k = 0; k <= seg; k ++ ) {

			const t = k / seg, s = 1 - t;
			out.push( [ s * s * p0[ 0 ] + 2 * s * t * p[ 0 ] + t * t * p1[ 0 ], s * s * p0[ 1 ] + 2 * s * t * p[ 1 ] + t * t * p1[ 1 ] ] );

		}

	}

	return out;

}

/**
 * Metric outlines of a label (digits and '.'), centred on (cx, 0), glyph height h.
 * @returns {{ outer: number[][], holes: number[][][] }[]}
 */
export function labelGlyphs( label, h, o = {} ) {

	const aspect = o.aspect ?? 1.3, gap = ( o.gap ?? 0.2 ) * h, dotW = ( o.dot ?? 0.32 ) * h;
	const chars = String( label ).split( '' );
	const widths = chars.map( ( c ) => ( c === '.' ? dotW : aspect * h ) );
	const total = widths.reduce( ( a, b ) => a + b, 0 ) + gap * ( chars.length - 1 );
	const rO = 0.17 * h, rI = 0.035 * h, rH = 0.06 * h, seg = o.seg ?? 4;
	let x = ( o.cx ?? 0 ) - total / 2;
	const out = [];
	chars.forEach( ( c, i ) => {

		const w = widths[ i ];
		const map = ( p ) => p.map( ( [ u, v ] ) => [ x + u * w, ( v - 0.5 ) * h ] );
		if ( c === '.' ) out.push( { outer: roundPoly( map( rect( 0, 0, 1, dotW / h * 1.0 ) ), 0.06 * h, 0, seg ), holes: [] } );
		else if ( G[ c ] ) out.push( { outer: roundPoly( map( G[ c ].outer ), rO, rI, seg ), holes: G[ c ].holes.map( ( hp ) => roundPoly( map( hp ), rH, rH, seg ) ) } );
		x += w + gap;

	} );
	return out;

}
