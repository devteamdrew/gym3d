// Olympic barbell (IWF men's 20 kg / women's 15 kg).
//
// Frame: bar axis along X, centred on the origin in X and Z; the
// bar rests on its collars (flanges), the largest diameter, so the underside of
// the collars sits on y = 0 and the bar axis is at y = collar radius.
//
// Parts (every dimension is tagged SOURCE or ESTIMATED):
//   shaft-knurl    open cylinders at the nominal (peak) shaft radius; the knurl
//                  itself is ray-marched in createBarbellShaftMaterial
//   shaft-smooth   smooth shaft sections + knurl-mark rings
//   sleeve-left / sleeve-right   Groups on the bar axis (rotate them about X to
//                  spin the sleeves): collar + sleeve + recessed end cap (one
//                  chrome/zinc mesh), bronze bushing washer, internal snap ring
//
// Finishes (CONVENTIONS.md "Finishes"): slots shaft (ray-marched knurl, family 'shaft'), sleeves
// (collar + sleeve + cap, family 'turned'), bushing, hardware (snap rings, preset-locked). House
// presets map onto real bar finishes through meta.presetFinish; shaftFinish / sleeveFinish /
// ceramicCoatColor are shorthands for the bar's DEFAULT finish (a preset still overrides them).
import * as THREE from 'three';
import meta from './meta.json';
import { revolveProfile, orientAxis, createPlateGeometry, mergeAll } from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';

/** shaftFinish option -> finish type of the `shaft` slot. */
const SHAFT_TYPE = { hardChrome: 'chrome', blackZinc: 'blackZinc', ceramicCoat: 'ceramicCoat', bareSteel: 'bareSteel' };
const SHAFT_COLOR = { hardChrome: '#cdd0d2', blackZinc: '#2d2e31', ceramicCoat: '#37506e', bareSteel: '#a9abad' };

/** meta with the shorthand options folded into the slot defaults (what resetFinish returns to). */
function metaFor( options ) {

	const sf = SHAFT_TYPE[ options.shaftFinish ] ? options.shaftFinish : 'hardChrome';
	const shaft = { type: SHAFT_TYPE[ sf ], color: sf === 'ceramicCoat' && options.ceramicCoatColor != null ? options.ceramicCoatColor : SHAFT_COLOR[ sf ] };
	const sleeves = options.sleeveFinish === 'zinc' ? { ...meta.sleeveZinc } : { ...meta.finishSlots.sleeves.default };
	if ( sf === 'hardChrome' && options.sleeveFinish !== 'zinc' ) return meta;
	return { ...meta, finishSlots: { ...meta.finishSlots, shaft: { ...meta.finishSlots.shaft, default: shaft }, sleeves: { ...meta.finishSlots.sleeves, default: sleeves } } };

}

/** Per-variant dimensions (metres). */
export const VARIANTS = {
	mens20: { overall: 2.2, shaftD: 0.028, sleeveD: 0.05, innerCollars: 1.31, sleeveLen: 0.415, flange: 0.03, centreKnurl: true, mass: 20 },
	womens15: { overall: 2.01, shaftD: 0.025, sleeveD: 0.05, innerCollars: 1.31, sleeveLen: 0.32, flange: 0.03, centreKnurl: false, mass: 15 },
};

/** Shared layout (metres, distances from the bar centre unless noted). */
export const LAYOUT = {
	collarD: 0.068, // flange diameter
	hubD: 0.037, // raised hub on the collar's inner face
	hubProud: 0.0015,
	bushingOD: 0.0344,
	bushingT: 0.0006,
	centreKnurl: 0.12, // centre knurl width (total)
	knurlInner: 0.21, // outer knurl starts here (smooth gap to the centre knurl)
	knurlCollarGap: 0.015, // smooth band between the knurl and the collar face
	marks: { iwf: 0.455, ipf: 0.405 }, // mark centres (910 / 810 mm apart)
	markWidth: 0.005,
	sleeveBore: 0.041, // diameter of the open end of the sleeve
	capRecess: 0.0035, // end cap face below the sleeve end
	snapRingT: 0.0011,
};

const KNURL_STYLES = {
	passive: { depth: 0.27, flat: 0.68 },
	medium: { depth: 0.33, flat: 0.82 },
	aggressive: { depth: 0.38, flat: 0.93 },
};

const lathe = ( profile, o = {} ) => orientAxis( revolveProfile( profile, { segments: o.segments ?? 128, creaseAngle: o.crease ?? 30, closed: !! o.closed } ), 'x' );

/** Mirror a geometry through the YZ plane (x -> -x), keeping triangles front-facing. */
function mirrorX( geo ) {

	const g = geo.clone();
	g.scale( - 1, 1, 1 );
	const idx = g.index.array;
	for ( let i = 0; i < idx.length; i += 3 ) {

		const t = idx[ i + 1 ];
		idx[ i + 1 ] = idx[ i + 2 ];
		idx[ i + 2 ] = t;

	}

	g.index.needsUpdate = true;
	return g;

}

/** Open cylinder at radius r between x0 and x1 (normals out). */
const tube = ( r, x0, x1, segments ) => lathe( [ [ r, x0 ], [ r, x1 ] ], { segments } );

/** Internal (bore) circlip lying in the YZ plane, thickness along X centred on 0. */
function snapRingGeometry( ro, ri, riLug, t ) {

	const gap = THREE.MathUtils.degToRad( 34 );
	const lug = THREE.MathUtils.degToRad( 24 );
	const ease = THREE.MathUtils.degToRad( 7 );
	const a0 = Math.PI / 2 + gap / 2, a1 = Math.PI / 2 + Math.PI * 2 - gap / 2;
	const pts = [];
	const N = 120;
	for ( let i = 0; i <= N; i ++ ) {

		const a = a0 + ( a1 - a0 ) * ( i / N );
		pts.push( new THREE.Vector2( Math.cos( a ) * ro, Math.sin( a ) * ro ) );

	}

	for ( let i = N; i >= 0; i -- ) {

		const a = a0 + ( a1 - a0 ) * ( i / N );
		const d = Math.min( a - a0, a1 - a );
		const k = THREE.MathUtils.smoothstep( d, lug - ease, lug );
		const r = THREE.MathUtils.lerp( riLug, ri, k );
		pts.push( new THREE.Vector2( Math.cos( a ) * r, Math.sin( a ) * r ) );

	}

	const shape = new THREE.Shape( pts );
	for ( const a of [ a0 + lug * 0.5, a1 - lug * 0.5 ] ) {

		const rc = ( riLug + ro ) * 0.5 - 0.0004;
		shape.holes.push( new THREE.Path().absarc( Math.cos( a ) * rc, Math.sin( a ) * rc, 0.00085, 0, Math.PI * 2, true ) );

	}

	const g = createPlateGeometry( shape, { thickness: t, bevel: 0.00015, bevelSegments: 1, curveSegments: 16, creaseAngle: 40 } );
	g.rotateY( Math.PI / 2 ); // plate normal Z -> X
	return g;

}

/**
 * @param {object} [options]
 * @param {'mens20'|'womens15'} [options.variant='mens20']
 * @param {'hardChrome'|'blackZinc'|'ceramicCoat'|'bareSteel'} [options.shaftFinish='hardChrome']
 * @param {number} [options.ceramicCoatColor=0x37506e]
 * @param {'chrome'|'zinc'} [options.sleeveFinish='chrome']
 * @param {boolean} [options.centreKnurl]   default: true for mens20, false for womens15
 * @param {'iwf'|'ipf'|'both'|'none'} [options.knurlMarks='both']
 * @param {'passive'|'medium'|'aggressive'} [options.knurl='medium']  knurl aggressiveness
 * @param {number} [options.knurlPitch=0.0012]   diamond diagonal in metres
 * @param {number} [options.seed=0]
 * @param {'high'|'low'} [options.detail='high']  low = for stored / background bars: half the segments, both
 *   sleeves in one mesh (they do not spin), no bushing or snap ring: 3 draws instead of 8
 */
export function build( options = {} ) {

	const V = VARIANTS[ options.variant ] ?? VARIANTS.mens20;
	const L = LAYOUT;
	const R = V.shaftD / 2, Rs = V.sleeveD / 2, Rc = L.collarD / 2;
	const xi = V.innerCollars / 2, xf = xi + V.flange, xe = V.overall / 2;
	const style = KNURL_STYLES[ options.knurl ] ?? KNURL_STYLES.medium;
	const pitch = options.knurlPitch ?? 0.0012;
	const seed = options.seed ?? 0;
	const low = options.detail === 'low';
	const centre = options.centreKnurl ?? V.centreKnurl;
	const markMode = options.knurlMarks ?? 'both';
	const markCentres = { iwf: [ L.marks.iwf ], ipf: [ L.marks.ipf ], both: [ L.marks.ipf, L.marks.iwf ], none: [] }[ markMode ] ?? [];

	// ---- knurl layout (right half, then mirrored) ------------------------------
	let outer = [ [ L.knurlInner, xi - L.knurlCollarGap ] ];
	for ( const c of markCentres ) {

		const m0 = c - L.markWidth / 2, m1 = c + L.markWidth / 2;
		outer = outer.flatMap( ( [ a, b ] ) => ( m1 <= a || m0 >= b ? [ [ a, b ] ] : [ [ a, m0 ], [ m1, b ] ].filter( ( [ p, q ] ) => q - p > 1e-4 ) ) );

	}

	const knurl = [ ...outer.map( ( [ a, b ] ) => [ - b, - a ] ).reverse(), ...( centre ? [ [ - L.centreKnurl / 2, L.centreKnurl / 2 ] ] : [] ), ...outer ];
	// smooth = complement of the knurl over the visible shaft (runs 4 mm into the collar hub)
	const shaftEnd = xi + 0.004;
	const smooth = [];
	let cur = - shaftEnd;
	for ( const [ a, b ] of knurl ) {

		if ( a - cur > 1e-5 ) smooth.push( [ cur, a ] );
		cur = b;

	}

	smooth.push( [ cur, shaftEnd ] );

	// ---- finish tags (materials come from the finish system, initFinish at the end) ------
	const TURNED = { axis: [ 1, 0, 0 ], origin: [ 0, 0, 0 ] };
	const knurlMat = [ 'shaft', { family: 'shaft', seed, params: { radius: R, pitch, depth: style.depth * pitch, flat: style.flat, segments: knurl } } ];
	const smoothMat = [ 'shaft', { family: 'shaft', seed: seed + 1, params: { knurl: false, radius: R } } ];
	const sleeveMat = [ 'sleeves', { family: 'turned', seed: seed + 2, params: TURNED } ];
	const bronzeMat = [ 'bushing', { family: 'turned', seed: seed + 3, params: TURNED } ];
	const ringMat = [ 'hardware', { family: 'turned', seed: seed + 4, params: TURNED } ];

	const root = new THREE.Group();
	root.name = 'olympic-barbell';
	root.userData.variant = options.variant ?? 'mens20';
	root.userData.dims = { ...V, knurl, collarD: L.collarD };
	// fit data for src/core/fit.js (CONVENTIONS.md "Anchors"): metres, bar-axis X, right half mirrored
	root.userData.barSpec = {
		variant: options.variant ?? 'mens20',
		length: V.overall,
		shaftRadius: R,
		collarRadius: Rc,
		sleeveRadius: Rs,
		collarInnerSpan: V.innerCollars, // inner (shaft-side) faces of the collars
		collarOuterSpan: V.innerCollars + 2 * V.flange,
		hubProud: L.hubProud, // the collar hub stands this far inside the collar face
		sleeveStart: xf, // loadable sleeve, from the bar centre
		sleeveEnd: xe,
		axisY: Rc, // bar axis height in the bar's own frame
		sections: [
			[ 0, xi - L.hubProud, R, 'shaft' ],
			[ xi - L.hubProud, xi, L.hubD / 2, 'hub' ],
			[ xi, xf + 0.001, Rc, 'collar' ],
			[ xf + 0.001, xe, Rs, 'sleeve' ],
		],
	};

	const add = ( parent, geo, [ slot, tag ], name ) => {

		const m = finishTag( new THREE.Mesh( geo ), slot, tag );
		m.name = name;
		parent.add( m );
		return m;

	};

	// ---- shaft -------------------------------------------------------------------
	const shaft = new THREE.Group();
	shaft.name = 'shaft';
	shaft.position.y = Rc;
	root.add( shaft );
	add( shaft, mergeAll( knurl.map( ( [ a, b ] ) => tube( R, a, b, low ? 64 : 160 ) ), 'shaft-knurl' ), knurlMat, 'shaft-knurl' );
	add( shaft, mergeAll( smooth.map( ( [ a, b ] ) => tube( R, a, b, low ? 48 : 96 ) ), 'shaft-smooth' ), smoothMat, 'shaft-smooth' );

	// ---- sleeve assembly (right side, +X) ----------------------------------------
	const rb = R + 0.0003; // bore through collar/bushing (hidden)
	const hubR = L.hubD / 2;
	const x0 = xi, x1 = xf;
	const c = 0.0012; // collar edge chamfer
	const collar = lathe( [
		[ rb, x0 - L.hubProud ], [ hubR - 0.0004, x0 - L.hubProud ], [ hubR, x0 - L.hubProud + 0.0004 ], [ hubR, x0 ],
		[ Rc - c, x0 ], [ Rc, x0 + c ], [ Rc, x1 - c ], [ Rc - c, x1 ],
		[ Rs + 0.0012, x1 ], [ Rs + 0.0012, x1 + 0.001 ], [ rb, x1 + 0.001 ],
	], { closed: true, segments: low ? 64 : 128 } );
	const rB = L.sleeveBore / 2, dCap = L.capRecess;
	const sleeve = lathe( [
		[ 0, x1 ], [ Rs, x1 ], [ Rs, xe - 0.0012 ], [ Rs - 0.0012, xe ],
		[ rB + 0.0003, xe ], [ rB, xe - 0.0003 ], [ rB, xe - dCap ],
		[ 0.0012, xe - dCap ], [ 0.0006, xe - dCap - 0.0002 ], [ 0, xe - dCap - 0.0002 ],
	], { segments: low ? 64 : 128 } );
	const chromeR = mergeAll( [ collar, sleeve ], 'sleeve' );
	if ( low ) {

		add( root, mergeAll( [ chromeR, mirrorX( chromeR ) ], 'sleeves' ), sleeveMat, 'sleeves' ).position.y = Rc;
		return initFinish( root, metaFor( options ), options.finish );

	}

	const bo = L.bushingOD / 2, bt = L.bushingT, bx = x0 - L.hubProud;
	const bushingR = lathe( [ [ rb, bx - bt ], [ bo - 0.0002, bx - bt ], [ bo, bx - bt + 0.0002 ], [ bo, bx ], [ rb, bx ] ], { closed: true, segments: 96 } );
	const ringR = snapRingGeometry( rB + 0.0005, rB - 0.0031, rB - 0.0064, L.snapRingT ).translate( xe - dCap + L.snapRingT / 2 + 0.00002, 0, 0 );

	for ( const side of [ 'left', 'right' ] ) {

		const g = new THREE.Group();
		g.name = `sleeve-${side}`;
		g.position.y = Rc;
		const k = side === 'right' ? ( x ) => x : mirrorX;
		add( g, k( chromeR ), sleeveMat, `sleeve-${side} collar+sleeve+cap` );
		add( g, k( bushingR ), bronzeMat, `sleeve-${side} bronze bushing` );
		add( g, k( ringR ), ringMat, `sleeve-${side} snap ring` );
		root.add( g );

	}

	return initFinish( root, metaFor( options ), options.finish );

}
