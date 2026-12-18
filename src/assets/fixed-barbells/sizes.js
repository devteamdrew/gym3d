// Fixed (pre-loaded) rubber barbells, 10-45 kg. The classic UK gym set: flat round rubber heads with a coloured ring and
// raised white numerals on the outer face, chrome handle 1.10 m between the heads, straight or EZ.
// Head sizes are ESTIMATED (no head dimensions are published).

export const WEIGHTS = [ 10, 15, 20, 25, 30, 35, 40, 45 ];
const D = { 10: 175, 15: 205, 20: 230, 25: 255, 30: 275, 35: 295, 40: 315, 45: 330 };
const T = { 10: 60, 15: 70, 20: 78, 25: 85, 30: 90, 35: 95, 40: 100, 45: 105 };

/** Competition look: the head ring colour-coded by weight (IWF colours where a plate of that kg exists). */
export const RING_CODED = {
	10: '#2f6b3a', 15: '#c9a227', 20: '#1f4f9a', 25: '#a2262a',
	30: '#d36b1c', 35: '#5d3c8f', 40: '#8f9398', 45: '#d9d9d4',
};

export const HANDLE = {
	inner: 1.1, // between the heads (official: 110 cm)
	R: 0.014, // 28 mm handle (est)
	ferruleR: 0.0185, ferruleL: 0.009, // chrome ferrule where the handle enters each head
	knurl: [ 0.1, 0.33 ], // two grip zones, |x| range (ESTIMATED)
};

export const snapWeight = ( w ) => WEIGHTS.reduce( ( a, b ) => ( Math.abs( b - w ) < Math.abs( a - w ) ? b : a ), WEIGHTS[ 0 ] );

/** Head spec of one weight (metres). Heads: inner face at |x| = inner/2, outer face at inner/2 + T. */
export function fixedBarbellSpec( weight ) {

	const w = snapWeight( Number( weight ) || 20 );
	const d = D[ w ] / 1000, t = T[ w ] / 1000, R = d / 2;
	const fo = 0.016, ringOut = Math.min( 0.84 * R, R - fo - 0.0025 );
	return Object.freeze( {
		weight: w, key: `fb${w}`, label: String( w ),
		D: d, R, T: t,
		fo, fi: 0.01, // outer / inner edge radius
		ringR: [ ringOut - 0.05 * R, ringOut ], ringProud: 0.0006,
		number: { h: 0.25 * d, aspect: 0.62, gap: 0.2, proud: 0.0012 },
		x0: HANDLE.inner / 2, x1: HANDLE.inner / 2 + t,
		length: HANDLE.inner + 2 * t,
	} );

}
