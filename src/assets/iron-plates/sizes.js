// Olympic grip plate sizes (round rubber / urethane style) and the per-size
// design parameters derived from them. Every dimension is in metres. Tags (SOURCE / STAND-IN /
// ESTIMATED) mark where each number comes from.
//
// plateSpec( weight, units = 'lb', material = 'rubber' ) -> spec (frozen, cached)
//   Plate frame: axis +Z, centre on the axis at the origin, faces at z = +/- T/2.

const MM = 0.001;
export const LB = 0.45359237;

/** lb set: diameter (rubber, SOURCE), thickness rubber / urethane (SOURCE). 100 lb ESTIMATED. */
const LB_TABLE = {
	2.5: { D: 161.0, T: { rubber: 23.9, urethane: 23.9 } },
	5: { D: 183.9, T: { rubber: 26.7, urethane: 26.9 } },
	10: { D: 255.0, T: { rubber: 38.6, urethane: 44.5 } },
	25: { D: 320.0, T: { rubber: 46.0, urethane: 48.8 } },
	35: { D: 379.0, T: { rubber: 45.7, urethane: 49.0 } },
	45: { D: 432.1, T: { rubber: 46.0, urethane: 49.3 } },
	100: { D: 432.1, T: { rubber: 92.0, urethane: 98.0 }, estimated: true },
};

/** kg set: cast iron kg plate chart (STAND-IN: no kg dimensions are published for the rubber plates). */
const KG_TABLE = {
	1.25: { D: 165, T: 15 },
	2.5: { D: 200, T: 23 },
	5: { D: 255, T: 28 },
	10: { D: 320, T: 30 },
	15: { D: 390, T: 31 },
	20: { D: 450, T: 37 },
	25: { D: 450, T: 40 },
};

export const LB_SIZES = Object.keys( LB_TABLE ).map( Number ).sort( ( a, b ) => a - b );
export const KG_SIZES = Object.keys( KG_TABLE ).map( Number ).sort( ( a, b ) => a - b );
export const MATERIALS = [ 'rubber', 'urethane' ];

/** Common geometry (ESTIMATED from the 45 lb plate unless noted). */
export const COMMON = {
	bore: 50.4 * MM, // centre hole (50.2-50.8 mm typical, up to 51)
	insertWall: 1.5 * MM, // pressed stainless tube wall
	insertOD: 62 * MM, // flared lip outer diameter (62-64 mm; estimate 61)
	insertLip: 1.2 * MM, // lip thickness
	insertSink: 0.2 * MM, // lip face below the hub face
	hubOD: 79 * MM, // raised hub boss (estimate 3.1 in)
	handleMinD: 250 * MM, // cut-outs on plates of this diameter and up (HS: 10 lb / 255 mm and up)
};

/** Colour-coded presets (plateColor: 'coded'). lb: the usual US competition colours; kg: IWF. */
export const CODED = {
	lb: { 2.5: '#3e6b45', 5: '#a2262a', 10: '#d9d9d4', 25: '#2f6b3a', 35: '#c9a227', 45: '#1f4f9a', 100: '#a2262a' },
	kg: { 1.25: '#8f9398', 2.5: '#a2262a', 5: '#d9d9d4', 10: '#2f6b3a', 15: '#c9a227', 20: '#1f4f9a', 25: '#a2262a' },
};

const clamp = ( v, a, b ) => Math.min( b, Math.max( a, v ) );
const CACHE = new Map();

/** Nearest published size for the units. */
export function snapWeight( w, units = 'lb' ) {

	const list = units === 'kg' ? KG_SIZES : LB_SIZES;
	const x = Number( w );
	if ( ! Number.isFinite( x ) ) return units === 'kg' ? 20 : 45;
	return list.reduce( ( best, s ) => ( Math.abs( s - x ) < Math.abs( best - x ) ? s : best ), list[ 0 ] );

}

export const labelOf = ( w ) => String( w );

/** Plate numeral style: bold extended block digits (glyph width / height, gap / height). */
export const NUMBER_ASPECT = 1.3;
export const NUMBER_GAP = 0.2;
export const NUMBER_DOT = 0.32;
export function labelWidth( label, h ) {

	const chars = String( label ).split( '' );
	const w = chars.reduce( ( a, c ) => a + ( c === '.' ? NUMBER_DOT * h : NUMBER_ASPECT * h ), 0 );
	return w + NUMBER_GAP * h * ( chars.length - 1 );

}

/**
 * Every dimension and design parameter of one plate.
 * @param {number} weight
 * @param {'lb'|'kg'} [units]
 * @param {'rubber'|'urethane'} [material]
 */
export function plateSpec( weight, units = 'lb', material = 'rubber' ) {

	units = units === 'kg' ? 'kg' : 'lb';
	material = material === 'urethane' ? 'urethane' : 'rubber';
	const w = snapWeight( weight, units );
	const key = `${units}${w}-${material}`;
	if ( CACHE.has( key ) ) return CACHE.get( key );

	const row = units === 'kg' ? KG_TABLE[ w ] : LB_TABLE[ w ];
	const D = row.D * MM;
	const T = ( units === 'kg' ? row.T : row.T[ material ] ) * MM;
	const R = D / 2;
	const C = COMMON;
	const handles = D >= C.handleMinD - 1e-9;

	// rim (handle ring): radial width, edge radii
	const rimW = handles ? clamp( 0.19 * R, 22 * MM, 41 * MM ) : clamp( 0.2 * R, 14 * MM, 22 * MM );
	const rr = R - rimW;
	const co = handles ? clamp( 0.22 * T, 5 * MM, 11 * MM ) : clamp( 0.2 * T, 3 * MM, 5.5 * MM ); // outer edge radius
	const ci = handles ? clamp( 0.12 * T, 3 * MM, 6 * MM ) : 2 * MM; // inner edge radius
	// web: recessed between hub and rim (ESTIMATED: ~65 % of the rim on handled plates)
	const Tw = handles ? Math.min( 0.65 * T, T - 2 * 8 * MM * ( T / ( 46 * MM ) ) ) : T - 2 * 1.5 * MM;
	const webE = handles ? clamp( 0.07 * T, 1.5 * MM, 3.2 * MM ) : 0; // cut-out edge round

	// grip cut-outs (trapezoids at 0/90/180/270 deg): radial depth, arm half-width
	let cut = null;
	if ( handles ) {

		const depth = clamp( 0.25 * R, 30 * MM, 44 * MM );
		const inner = rr - depth; // straight inner edge (radius of its mid point)
		const w = 0.343 * R; // X-arm half width (74 mm on the 45 lb)
		const c = w * Math.SQRT2;
		const u = inner - c; // half width of the inner edge
		// side line meets the rim's inner circle
		const v = ( c + Math.sqrt( 2 * rr * rr - c * c ) ) / 2;
		const halfAngle = Math.atan2( v - c, v );
		cut = { depth, inner, w, u, halfAngle, corner: clamp( 0.45 * u, 2 * MM, 7 * MM ) };

	}

	// rim parting grooves: handled = both ends of every handle segment; flat = 4 diagonals
	const grooveAngles = handles
		? [ 0, 1, 2, 3 ].flatMap( ( k ) => [ k * Math.PI / 2 - cut.halfAngle - 4 * Math.PI / 180, k * Math.PI / 2 + cut.halfAngle + 4 * Math.PI / 180 ] )
		: [ 0, 1, 2, 3 ].map( ( k ) => Math.PI / 4 + k * Math.PI / 2 );
	const groove = { angles: grooveAngles, width: ( handles ? 3.2 : 2.2 ) * MM, depth: ( handles ? 1.6 : 1.0 ) * MM };

	// numbers: left and right of the hub, mid-way to the cut-out / rim
	const label = labelOf( w );
	const rHub = C.hubOD / 2;
	const outerN = handles ? cut.inner : rr;
	const span = outerN - rHub - 2 * 4 * MM;
	let h = handles ? clamp( 0.051 * D, 9 * MM, 22 * MM ) : clamp( 0.065 * D, 7 * MM, 14 * MM );
	const wN = labelWidth( label, h );
	if ( wN > span ) h *= span / wN;
	const numbers = { label, h, offset: ( rHub + outerN ) / 2, raise: ( handles ? 1.4 : 0.8 ) * MM, width: labelWidth( label, h ) };

	const spec = Object.freeze( {
		key, weight: w, units, material, label,
		massKg: units === 'kg' ? w : w * LB,
		D, R, T, handles,
		bore: C.bore, rb: C.bore / 2,
		insert: { wall: C.insertWall, rLip: C.insertOD / 2, lip: C.insertLip, sink: C.insertSink },
		rHub, rimW, rr, co, ci, Tw, webE, cut, groove, numbers,
		estimated: !! row.estimated,
		source: units === 'kg' ? 'STAND-IN (cast iron kg plate chart)' : row.estimated ? 'ESTIMATED' : 'SOURCE (published)',
	} );
	CACHE.set( key, spec );
	return spec;

}

/** Outer envelope of the plate solid (ignores cut-outs and recesses: conservative), for fit checks:
 *  annular bands [ zHalf, rIn, rOut ] around the axis, centred on the plate mid plane. */
export function plateEnvelope( s ) {

	const bands = [ [ s.T / 2, s.rb, s.R - s.co ] ];
	const n = 4;
	for ( let k = 0; k < n; k ++ ) {

		const r0 = s.R - s.co + ( k / n ) * s.co, r1 = s.R - s.co + ( ( k + 1 ) / n ) * s.co;
		const d = r0 - ( s.R - s.co );
		bands.push( [ s.T / 2 - s.co + Math.sqrt( Math.max( 0, s.co * s.co - d * d ) ), r0, r1 ] );

	}

	return bands;

}
