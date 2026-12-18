// Bumper plate sizes (kg set, 450 mm) and the per-size design parameters. Every dimension is in
// metres. Values are tagged SOURCE (published) or ESTIMATED.
//
// Two styles:
//   'color'  colour-coded training / competition bumper:
//            solid coloured virgin rubber, raised lip band at the rim, recessed matte face,
//            raised collar ring round a large zinc-plated steel disc, printed white numerals
//   'black'  black crumb-rubber training bumper: wide raised outer band,
//            recessed field, raised hub boss, small steel bore ring, raised moulded numerals
//
// bumperSpec( weight, units = 'kg', material = 'bumper' ) -> spec (frozen, cached)
//   material 'bumper' = colour style, 'bumper-black' = black style. lb weights are converted to kg
//   and snapped to the kg set (45 lb -> 20 kg).
//   Plate frame: axis +Z, centre on the axis at the origin, faces at z = +/- T/2 (T = overall
//   thickness at the rim band, where stacked plates touch).

import { changeSpec } from '../change-plates/sizes.js';

const MM = 0.001;
export const LB = 0.45359237;

/** Thickness by weight (mm). color: published colour-coded bumper sizes, OFFICIAL except 5 kg (ESTIMATED).
 *  black: ESTIMATED from published crumb-rubber bumper data (crumb rubber is bulkier). */
const T_TABLE = {
	color: { 5: 16.0, 10: 31.8, 15: 44.5, 20: 53.8, 25: 63.5 },
	black: { 5: 24.0, 10: 44.0, 15: 60.0, 20: 74.0, 25: 88.0 },
};
export const KG_SIZES = [ 5, 10, 15, 20, 25 ];
export const STYLES = [ 'color', 'black' ];
export const BUMPER_MATERIALS = { color: 'bumper', black: 'bumper-black', change: 'change' };
export const styleOf = ( material ) => ( material === 'bumper-black' || material === 'black' ? 'black' : material === 'change' ? 'change' : 'color' );
export const isBumperMaterial = ( m ) => m === 'bumper' || m === 'bumper-black' || m === 'change';

/** IWF colour code (kg). */
export const CODED = { 5: '#e4e4df', 10: '#2c9a3c', 15: '#e2b318', 20: '#1b4290', 25: '#a51f27' };

export const COMMON = {
	D: 450 * MM, // IWF 450 mm, OFFICIAL
	bore: 50.4 * MM, // OFFICIAL (published)
	tubeWall: 2.0 * MM, // steel bushing tube through the bore, ESTIMATED
};

const clamp = ( v, a, b ) => Math.min( b, Math.max( a, v ) );
const CACHE = new Map();

/** Nearest published size (kg). */
export function snapWeight( w, units = 'kg' ) {

	let x = Number( w );
	if ( ! Number.isFinite( x ) ) return 20;
	if ( units === 'lb' ) x *= LB;
	return KG_SIZES.reduce( ( best, s ) => ( Math.abs( s - x ) < Math.abs( best - x ) ? s : best ), KG_SIZES[ 0 ] );

}

/**
 * Every dimension and design parameter of one bumper plate.
 * @param {number} weight
 * @param {'kg'|'lb'} [units]
 * @param {'bumper'|'bumper-black'} [material]
 */
export function bumperSpec( weight, units = 'kg', material = 'bumper' ) {

	const style = styleOf( material );
	if ( style === 'change' ) return changeSpec( weight, units ); // change plates share the colour-bumper machinery
	const w = snapWeight( weight, units );
	const key = `bumper-${style}-kg${w}`;
	if ( CACHE.has( key ) ) return CACHE.get( key );

	const D = COMMON.D, R = D / 2, T = T_TABLE[ style ][ w ] * MM, h = T / 2;
	const rb = COMMON.bore / 2;
	let p;
	if ( style === 'color' ) {

		// SPEC: steel disc ~190 mm (0.42 D), collar ring ~10-12 mm wide round it, lip band ~20 mm
		p = {
			co: clamp( 0.2 * T, 3 * MM, 6.5 * MM ), // outer edge round
			rLip: R - 20 * MM, // inner edge of the raised lip band
			lipDrop: 2.0 * MM, // face field below the lip
			lipRound: 1.2 * MM,
			rCol: 113 * MM, // outer edge of the collar ring
			colDrop: 0.45 * MM, // collar ring top below the lip plane
			colRound: 1.6 * MM,
			rDisc: 95 * MM, // steel disc
			discDrop: 1.0 * MM, // disc face below the lip plane
			discChamfer: 2.2 * MM, // bore-side chamfer of the disc
			numbers: { h: 44 * MM, aspect: 0.6, gap: 0.14, r: 160 * MM, raise: 0.12 * MM, painted: true, flipLeft: false },
		};

	} else {

		p = {
			co: clamp( 0.16 * T, 4 * MM, 9 * MM ),
			rBand: R - 40 * MM, // inner edge of the raised outer band (~40-45 mm wide, SPEC)
			fieldDrop: 2.6 * MM,
			rHub: 88 * MM, // hub boss (~180 mm, SPEC)
			hubDrop: 0.6 * MM,
			rRing: 32 * MM, // steel bore ring
			ringDrop: 1.1 * MM,
			discChamfer: 0.9 * MM,
			numbers: { h: 46 * MM, aspect: 0.74, gap: 0.16, r: 136 * MM, raise: 1.8 * MM, painted: false, flipLeft: true },
		};

	}

	const spec = Object.freeze( {
		key, family: 'bumper', style, coded: CODED[ w ], darkPrint: w === 5, weight: w, units: 'kg', material: BUMPER_MATERIALS[ style ], label: String( w ),
		massKg: w, D, R, T, h, bore: COMMON.bore, rb, tubeWall: COMMON.tubeWall,
		rInsert: style === 'color' ? p.rDisc : p.rRing,
		...p,
		estimated: style === 'black' || w === 5,
		source: style === 'color' ? ( w === 5 ? 'ESTIMATED (5 kg at 450 mm)' : 'SOURCE (published colour-coded bumper dimensions)' ) : 'ESTIMATED',
	} );
	CACHE.set( key, spec );
	return spec;

}

/** Conservative outer envelope: annular bands [ zHalf, rIn, rOut ] about the axis (fit checks). */
export function bumperEnvelope( s ) {

	const bands = [ [ s.h, s.rb, s.R - s.co ] ];
	const n = 4;
	for ( let k = 0; k < n; k ++ ) {

		const r0 = s.R - s.co + ( k / n ) * s.co, r1 = s.R - s.co + ( ( k + 1 ) / n ) * s.co;
		const d = r0 - ( s.R - s.co );
		bands.push( [ s.h - s.co + Math.sqrt( Math.max( 0, s.co * s.co - d * d ) ), r0, r1 ] );

	}

	return bands;

}
