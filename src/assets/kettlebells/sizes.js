// Competition kettlebell sizes and dimensions. Every weight has the SAME outside
// dimensions (only the wall thickness changes), so one set of geometry serves the whole range;
// the weight shows only as colour and the printed numeral.
const MM = 0.001;

export const KG_SIZES = [ 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48 ];
export const STYLES = [ 'color', 'black' ];

/**
 * Girevoy colour code (whole body on the colour style, the handle band on the black style).
 * 8-32 sampled off 8-32 kg bells, 36-48 from a published colour-band chart.
 */
export const CODED = {
	8: '#c3aed9', // lilac
	12: '#1d6a80', // teal blue
	16: '#e1ac2c', // mustard yellow
	20: '#55308a', // purple
	24: '#3d5a2f', // dark green
	28: '#e5702b', // orange
	32: '#9c1f36', // dark red
	36: '#85888c', // medium grey
	40: '#e8e8e3', // white
	44: '#1f3a78', // dark blue
	48: '#c49a2a', // gold
};
/** Weights whose numeral prints dark (light body). */
export const DARK_PRINT = new Set( [ 40 ] );

/** All dimensions (m). OFFICIAL = published, else ESTIMATED. */
export const KB = Object.freeze( {
	height: 280 * MM, // OFFICIAL 280 (282 on another make)
	R: 104 * MM, // body radius: 208 mm wide (OFFICIAL)
	baseR: 67 * MM, // flat base pad 134 mm (140 OFFICIAL on one make, est. 130-140 on another)
	baseFillet: 3.5 * MM,
	barR: 16.5 * MM, // 33 mm handle (OFFICIAL; 32 on another make)
	window: 130 * MM, // inner width between the horns (123 OFFICIAL on one make, ~138 on another)
	bend: 34 * MM, // handle centre-line corner radius
	hornBottom: 100 * MM, // horn centre lines start inside the body
	filletR: 18 * MM, // concave fillet radius where the horn's inner face meets the sphere
	paintTop: 213 * MM, // horn roots painted body colour up to here, bare steel above
	band: [ 197 * MM, 211 * MM ], // black style: colour band on each horn
	numeral: { h: 34 * MM, aspect: 0.78, gap: 0.2, el: - 15, lift: 0.35 * MM }, // printed weight on the front
} );

export const yCentre = () => Math.sqrt( KB.R ** 2 - KB.baseR ** 2 ); // sphere centre above the floor
export const hornX = () => KB.window / 2 + KB.barR; // horn centre-line x
export const barY = () => KB.height - KB.barR; // top bar centre-line y

export function snapWeight( w ) {

	const v = Number( w );
	return KG_SIZES.reduce( ( a, b ) => ( Math.abs( b - v ) < Math.abs( a - v ) ? b : a ), KG_SIZES[ 0 ] );

}

/** Spec of one kettlebell (kg). */
export function kettlebellSpec( weight ) {

	const w = snapWeight( weight );
	return {
		weight: w, units: 'kg', key: `kb${w}`, label: String( w ), massKg: w,
		coded: CODED[ w ], darkPrint: DARK_PRINT.has( w ),
		height: KB.height, width: 2 * KB.R, baseDiameter: 2 * KB.baseR, handleDiameter: 2 * KB.barR,
		window: KB.window, handleWidth: KB.window + 4 * KB.barR,
	};

}
