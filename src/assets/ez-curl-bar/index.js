// EZ curl bar (modelled on a commercial design).
//
// Frame: bar axis (the sleeves' common axis) along X, centred on the origin; the bar lies on its
// collars, so the collar undersides touch y = 0 and the axis is at y = collar radius. The W camber
// lies in the horizontal plane (offsets along Z), as the bar lies on the floor.
//
// Parts: a bent 28.5 mm shaft (ray-marched knurl on every straight run and bend, smooth centre),
// built as mitred straight pieces (bar-kit.js rodPieces) so the object-space knurl follows each
// piece; collar flanges with raised hubs + bronze bushings; 50 mm sleeves (sleeve-left/right
// groups spin about X) with recessed end caps and internal snap rings.
//
// build( { variant = 'standard' | 'short', detail = 'high' | 'low', load, stage, finish, seed } )
//   load   plates per side (iron-plates, lb by default): [25, 10] or 'kg:10,5'; the bar then rests
//          on its largest plates (raised so the lowest point stays on y = 0)
//   stage  showcase: 'rack' (power rack J-cups, bar on its sleeves), 'bench' (flat bench hooks)
//
// userData.barSpec   plates (plate-loading.js barbell adapter), axis / sleeves as on the house bar
// userData.rackSpec  the same bar resting on its SLEEVES (a curl bar is too short for the collars to
//                    clear rack uprights: its 800 mm between collars is inside the J-cups), for
//                    src/core/fit.js: the sleeves are the contact "shaft", the bar end must clear
//                    the cradle's outer face ("collarInnerSpan" = overall length)
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish } from '../../core/finish.js';
import { V3, sleeveGeometry, addSleeves, addRod, stats } from './bar-kit.js';
import { stageBar, loadBar } from './stage.js';

export const VARIANTS = {
	// Standard curl bar: 1384 overall, 800 between collars, 267 loadable (official)
	standard: { overall: 1.384, inner: 0.8, collarW: 0.025, collarD: 0.075, shaftD: 0.0285, mass: 13.6 },
	// 47 in Olympic EZ class (typical listings): 1200 overall, ~185 loadable
	short: { overall: 1.2, inner: 0.79, collarW: 0.02, collarD: 0.07, shaftD: 0.028, mass: 9 },
};

/** W camber (right half, x from the centre; z offset; ESTIMATED). */
export const CAMBER = {
	straightEnd: 0.255, // outer straight run ends (x)
	peakX: 0.165, peakZ: 0.034, // first bend apex (toward +Z)
	centreX: 0.055, centreZ: - 0.03, // centre straight (unknurled), offset toward -Z
	bendR: 0.05, // centre-line bend radius
	knurlStart: 0.01, // smooth band at each collar (arc length)
};

export function build( options = {} ) {

	const V = VARIANTS[ options.variant ] ?? VARIANTS.standard;
	const detail = options.detail === 'low' ? 'low' : 'high';
	const seed = options.seed ?? 0;
	const R = V.shaftD / 2, Rc = V.collarD / 2, Rs = 0.025;
	const xi = V.inner / 2, xf = xi + V.collarW, xe = V.overall / 2;
	const C = CAMBER;
	const hubR = 0.0185, hubProud = 0.0015;

	const root = new THREE.Group();
	root.name = 'ez-curl-bar';
	root.userData.variant = options.variant ?? 'standard';

	// ---- bent shaft --------------------------------------------------------------------
	const shaft = new THREE.Group();
	shaft.name = 'shaft';
	shaft.position.y = Rc;
	root.add( shaft );
	const xr = xi + 0.004; // runs 4 mm into the collar hub
	const k = Math.min( 1, ( xi - 0.4 ) / 0.4 + 1 ); // shorter bars keep the same camber
	const corners = [
		V3( - xr, 0, 0 ), V3( - C.straightEnd * k, 0, 0 ), V3( - C.peakX * k, 0, C.peakZ ), V3( - C.centreX, 0, C.centreZ ),
		V3( C.centreX, 0, C.centreZ ), V3( C.peakX * k, 0, C.peakZ ), V3( C.straightEnd * k, 0, 0 ), V3( xr, 0, 0 ),
	];
	addRod( shaft, corners, {
		R, bendR: C.bendR, step: 6, radial: detail === 'high' ? 72 : 32, name: 'shaft', seed,
		merge: detail === 'low',
		knurl: ( s0, s1, p, all ) => {

			// the centre straight (crosses x = 0) is smooth; everything else is knurled up to it
			const isCentre = ( q ) => ! q.bend && q.position.x < 0 && q.position.x + q.dir.x * q.len > 0;
			const c = all.pieces.find( isCentre );
			if ( p === c ) return false;
			let lo = Math.max( s0 - 0.03, C.knurlStart ), hi = Math.min( s1 + 0.03, all.length - C.knurlStart );
			if ( s1 <= c.s0 + 1e-6 ) hi = Math.min( hi, c.s0 );
			if ( s0 >= c.s1 - 1e-6 ) lo = Math.max( lo, c.s1 );
			return hi > lo ? [ [ lo, hi ] ] : false;

		},
	} );

	// ---- sleeves --------------------------------------------------------------------------
	const sg = sleeveGeometry( { xi, collarW: V.collarW, xe, shaftR: R, Rc, Rs, hubR, hubProud, segments: detail === 'high' ? 128 : 48 } );
	addSleeves( root, sg, { axisY: Rc, seed } );

	root.userData.barSpec = barSpecOf( V, { R, Rc, Rs, xi, xf, xe, hubR, hubProud, axisY: Rc } );
	root.userData.rackSpec = sleeveRestSpec( root.userData.barSpec );
	root.userData.dims = { ...V, camber: C };
	initFinish( root, meta, options.finish );
	if ( options.load ) loadBar( root, options.load, { detail: options.plateDetail } );
	if ( options.stage ) stageBar( root, options.stage, { spec: 'rackSpec' } );
	root.userData.stats = stats( root );
	return root;

}

/** Fit / plate spec of a curl bar (CONVENTIONS.md "Anchors"); the camber is a coaxial envelope. */
function barSpecOf( V, d ) {

	const env = d.R + Math.max( Math.abs( CAMBER.peakZ ), Math.abs( CAMBER.centreZ ) );
	return {
		variant: 'ez-curl',
		length: V.overall,
		shaftRadius: d.R,
		collarRadius: d.Rc,
		sleeveRadius: d.Rs,
		collarInnerSpan: 2 * d.xi,
		collarOuterSpan: 2 * d.xf,
		hubProud: d.hubProud,
		sleeveStart: d.xf,
		sleeveEnd: d.xe,
		axisY: d.axisY,
		sections: [
			[ 0, CAMBER.straightEnd, env, 'shaft' ],
			[ CAMBER.straightEnd, d.xi - d.hubProud, d.R, 'shaft' ],
			[ d.xi - d.hubProud, d.xi, d.hubR, 'hub' ],
			[ d.xi, d.xf + 0.001, d.Rc, 'collar' ],
			[ d.xf + 0.001, d.xe, d.Rs, 'sleeve' ],
		],
	};

}

/** The bar resting on its sleeves: sleeves = contact "shaft", the bar end must clear the cradle. */
export function sleeveRestSpec( b ) {

	return {
		...b,
		variant: `${b.variant} (on sleeves)`,
		shaftRadius: b.sleeveRadius,
		collarInnerSpan: 2 * ( b.sleeveEnd - 0.0012 ),
		collarOuterSpan: 2 * b.sleeveEnd,
		hubProud: 0,
		sections: b.sections.map( ( s ) => ( s[ 3 ] === 'sleeve' ? [ s[ 0 ], s[ 1 ] - 0.0012, s[ 2 ], 'shaft' ] : s ) ),
	};

}
