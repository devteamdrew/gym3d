// Dumbbell size model: published size lists, head-diameter bands, handle diameter and the
// head width derived from the real density of a urethane-coated steel head.
// All lengths in metres, masses in kg.

export const INCH = 0.0254;
export const LB = 0.45359237;

/** 5-220 lb in 5 lb steps. 5-150 lb = published range; 155-220 lb = our extension. */
export const LB_SIZES = Array.from( { length: 44 }, ( _, i ) => 5 + i * 5 );
/** kg set (our choice; the round model is lb-only): 2.5-100 kg in 2.5 kg steps. */
export const KG_SIZES = Array.from( { length: 40 }, ( _, i ) => 2.5 + i * 2.5 );
/** The heavy extension (`set: 'heavy'`): 155-220 lb / 62.5-100 kg. */
export const HEAVY_LB_SIZES = LB_SIZES.filter( ( w ) => w > 150 );
export const HEAVY_KG_SIZES = KG_SIZES.filter( ( w ) => w > 60 );

/** Handle: 6 in between the heads (all sizes). */
export const HANDLE_GAP = 6 * INCH;
/** Steel insert ring protrusion from the head's inner face toward the handle. */
export const INSERT_PROUD = 0.0025;
/** Collar flange length on the handle (each end). */
export const COLLAR_LEN = 0.011;

// Bands 1-5: published round urethane head-diameter table (by weight in lb). Bands 6-7: ESTIMATES, no
// round urethane maker publishes a head above 150 lb (235 mm from a 100 kg steel
// dumbbell + its mass, 220 mm = the step between). Upper bounds are put
// half a step above the last published size so kg sizes fall into the band of their lb mass.
export const BANDS = [
	{ band: 1, maxLb: 17.5, diameter: 0.127, label: '5-15 lb' },
	{ band: 2, maxLb: 32.5, diameter: 0.153, label: '20-30 lb' },
	{ band: 3, maxLb: 47.5, diameter: 0.173, label: '35-45 lb' },
	{ band: 4, maxLb: 127.5, diameter: 0.193, label: '50-125 lb' },
	{ band: 5, maxLb: 152.5, diameter: 0.204, label: '130-150 lb' },
	{ band: 6, maxLb: 187.5, diameter: 0.220, label: '155-185 lb' },
	{ band: 7, maxLb: Infinity, diameter: 0.235, label: '190-220 lb' },
];

// Densities (kg/m^3) and construction.
export const RHO_STEEL = 7850; // machined / cast steel core and handle
export const RHO_URETHANE = 1180; // cast polyurethane
export const SHELL = 0.00635; // 1/4 in urethane over-mould on rim and faces
export const W_MIN = 0.030; // moulding minimum: lighter heads get a smaller steel core instead

/** Normalise a weight to a published size of the unit system (nearest). */
export function snapWeight( weight, units = 'lb' ) {

	const list = units === 'kg' ? KG_SIZES : LB_SIZES;
	const w = Number( weight );
	if ( ! Number.isFinite( w ) ) return units === 'kg' ? 15 : 35;
	return list.reduce( ( best, s ) => ( Math.abs( s - w ) < Math.abs( best - w ) ? s : best ), list[ 0 ] );

}

// the 16 mm rim cap belongs to heads up to 204 mm; bigger heads keep the same proportion
export const fillets = ( W, D = 0.204 ) => ( {
	outer: Math.min( 0.016 * Math.max( 1, D / 0.204 ), Math.max( 0.005, 0.22 * W ) ), // soft rounded outer rim (ref 01)
	inner: Math.min( 0.007, Math.max( 0.003, 0.1 * W ) ), // smaller break on the handle side
} );

/**
 * Full dimension spec of one dumbbell.
 * @param {number} weight  nominal weight in `units`
 * @param {'lb'|'kg'} units
 */
export function dumbbellSpec( weight, units = 'lb' ) {

	const w = snapWeight( weight, units );
	const massKg = units === 'kg' ? w : w * LB;
	const massLb = massKg / LB;
	const band = BANDS.find( ( b ) => massLb <= b.maxLb );
	const D = band.diameter, R = D / 2;
	// handle: 1-1/4 in up to 100 lb, 1-3/8 in (35 mm) above; some makers use 35 mm even at 150 kg
	const handleD = massLb <= 100.01 ? 1.25 * INCH : 1.375 * INCH;
	const rh = handleD / 2;
	const collarR = rh + 0.0032;
	const insertR = rh * 1.75 + 0.004;

	// exposed steel between the heads: handle + 2 collars + 2 insert-ring protrusions
	const exposed = RHO_STEEL * Math.PI * ( rh * rh * HANDLE_GAP
		+ 2 * ( collarR * collarR - rh * rh ) * COLLAR_LEN
		+ 2 * ( insertR * insertR - rh * rh ) * INSERT_PROUD );
	const mHead = ( massKg - exposed ) / 2;

	// head mass = urethane envelope (minus fillet volume) + steel core replacing urethane:
	//   m = rhoU * (pi R^2 W - Vf) + (rhoS - rhoU) * pi rc^2 * (W - 2 t),   rc = R - t
	// linear in W -> solve; iterate because the fillet radii depend on W.
	const t = SHELL, dRho = RHO_STEEL - RHO_URETHANE;
	let W = 0.06, rc = R - t;
	for ( let i = 0; i < 8; i ++ ) {

		const f = fillets( W, D );
		const Vf = ( 1 - Math.PI / 4 ) * ( f.outer * f.outer * 2 * Math.PI * ( R - 0.22 * f.outer ) + f.inner * f.inner * 2 * Math.PI * ( R - 0.22 * f.inner ) );
		rc = R - t;
		const A = dRho * Math.PI * rc * rc, B = RHO_URETHANE * Math.PI * R * R;
		W = ( mHead + RHO_URETHANE * Vf + 2 * t * A ) / ( A + B );
		if ( W < W_MIN ) {

			W = W_MIN;
			rc = Math.sqrt( Math.max( 0, ( mHead - RHO_URETHANE * ( Math.PI * R * R * W - Vf ) ) / ( dRho * Math.PI * ( W - 2 * t ) ) ) );

		}

	}

	const f = fillets( W, D );
	const label = units === 'kg' ? String( w ) : String( w );
	return {
		weight: w, units, label, massKg, massLb,
		band: band.band, bandLabel: band.label,
		headDiameter: D, headRadius: R, headWidth: W, coreRadius: rc,
		filletOuter: f.outer, filletInner: f.inner,
		handleDiameter: handleD, handleRadius: rh, handleLength: HANDLE_GAP,
		collarRadius: collarR, collarLength: COLLAR_LEN,
		insertRadius: insertR, insertProud: INSERT_PROUD,
		discRadius: 0.17 * D, discRecess: 0.002,
		overallLength: HANDLE_GAP + 2 * W,
		key: `${units}-${w}`,
	};

}
