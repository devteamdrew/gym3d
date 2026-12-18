// IWF change plates (kg): rubber-coated steel discs, 0.5-5 kg. Every dimension in metres; tags SOURCE / ESTIMATED (the published IWF table = SOURCE for D and T; section ESTIMATED).
//
// changeSpec( weight, units = 'kg' ) -> spec (frozen, cached) with the same fields as a colour bumper
// spec (bumper-plates/sizes.js), style 'change', material 'change': the bumper geometry / instancing
// code draws both. No import of bumper-plates here (bumper-plates/sizes.js imports this file).
//   Plate frame: axis +Z, centre at the origin, faces at z = +/- T/2.

const MM = 0.001;
export const LB = 0.45359237;

/** D, T (mm): IWF change plates, OFFICIAL. */
const TABLE = {
	0.5: { D: 135, T: 12.5 },
	1: { D: 160, T: 15 },
	1.5: { D: 175, T: 18 },
	2: { D: 190, T: 19 },
	2.5: { D: 210, T: 19 },
	5: { D: 230, T: 26 },
};
export const CHANGE_SIZES = [ 0.5, 1, 1.5, 2, 2.5, 5 ];
/** IWF colour code for the small discs. */
export const CHANGE_CODED = { 0.5: '#e4e4df', 1: '#2c9a3c', 1.5: '#e2b318', 2: '#1b4290', 2.5: '#a51f27', 5: '#e4e4df' };
export const BORE = 50.4 * MM; // OFFICIAL (published)

const clamp = ( v, a, b ) => Math.min( b, Math.max( a, v ) );
const CACHE = new Map();

export function snapChangeWeight( w, units = 'kg' ) {

	let x = Number( w );
	if ( ! Number.isFinite( x ) ) return 2.5;
	if ( units === 'lb' ) x *= LB;
	return CHANGE_SIZES.reduce( ( best, s ) => ( Math.abs( s - x ) < Math.abs( best - x ) ? s : best ), CHANGE_SIZES[ 0 ] );

}

/** Width of a label in units of the glyph height (iron-plates digits: aspect, dot 0.32, gap). */
const labelFactor = ( label, aspect, gap ) => {

	const c = String( label ).split( '' );
	return c.reduce( ( a, ch ) => a + ( ch === '.' ? 0.32 : aspect ), 0 ) + gap * ( c.length - 1 );

};

export function changeSpec( weight, units = 'kg' ) {

	const w = snapChangeWeight( weight, units );
	const key = `change-kg${w}`;
	if ( CACHE.has( key ) ) return CACHE.get( key );
	const row = TABLE[ w ];
	const D = row.D * MM, R = D / 2, T = row.T * MM, h = T / 2, rb = BORE / 2;
	const lipW = clamp( 0.06 * D, 8 * MM, 12 * MM ); // raised outer lip 8-12 mm (SPEC estimate)
	const rLip = R - lipW;
	// collar ring: nearly constant ~70-80 mm (measured on the 1 kg and 5 kg plates: 72 / 80 mm)
	const rCol = Math.max( rb + 9 * MM, ( 72 * MM + ( D - 160 * MM ) * 0.1 ) / 2 );
	const label = String( w );
	const aspect = 0.6, gap = 0.14;
	const span = rLip - rCol - 4 * MM; // numbers sit between the collar ring and the lip, radially
	const hN = Math.min( clamp( 0.088 * D, 11 * MM, 20 * MM ), span / labelFactor( label, aspect, gap ) );
	const spec = Object.freeze( {
		key, family: 'change', style: 'change', weight: w, units: 'kg', material: 'change', label,
		massKg: w, D, R, T, h, bore: BORE, rb, tubeWall: 0,
		rInsert: null, // rubber-coated: no exposed steel
		co: clamp( 0.22 * T, 2.5 * MM, 4.5 * MM ),
		rLip, lipDrop: 1.5 * MM, lipRound: 0.8 * MM,
		rCol, colDrop: 0.25 * MM, colRound: 1.0 * MM, boreRound: 1.4 * MM,
		coded: CHANGE_CODED[ w ], darkPrint: w === 0.5 || w === 5,
		numbers: { h: hN, aspect, gap, r: ( rCol + rLip ) / 2, raise: 0.12 * MM, painted: true, flipLeft: false },
		estimated: false,
		source: 'SOURCE (published IWF change plate sizes) D + T; section ESTIMATED',
	} );
	CACHE.set( key, spec );
	return spec;

}
