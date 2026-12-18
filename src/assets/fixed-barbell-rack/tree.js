// style 'tree' (default) of the fixed-barbell-rack asset: a double-sided centre "tree" rack holding 20
// fixed barbells, after a commercial double-sided 20-bar rack. Two box uprights on T feet that run ACROSS the rack (Z), each
// carrying a black rubber-textured saddle panel on its inner face; 5 tiers of forked arms branch off
// both Z faces of each panel. The bars lie horizontal from upright to upright (along X) with their
// heads overhanging outside the uprights; round crossbars top and bottom tie the panels together.
//
// Each arm is a V: the panel's vertical edge and the arm's top, which climbs outward at THETA. Both
// are faced with a smooth black liner. The INNER bar of a tier sits in the V corner (touching the wall
// and the slope); the OUTER bar sits in a shallow groove further up the slope, so the pair is
// staggered (outer higher and further out), as on the real machine. Lightest bars on top.
//
// Our heads (fixed-barbells/sizes.js, 175-330 mm) are much bigger than the commercial rack's, so the tier pitch is
// 330 mm (commercial ~240) and the rack stands ~1.72 m (commercial 1.62 m).
//
// buildTree( { loaded = true, bars = 'mixed', weights, detail = 'high' } ) -> unfinished group
//   bars: 'mixed' (top 2 tiers EZ, lower 3 straight, every face) | 'straight' | 'ez'
//         | 'split' (front face straight, back face EZ) | array of 5 types, tier 1 (lowest) first
//   weights: array of 5 kg values, tier 1 (lowest) first (default 45 35 30 20 10)
import * as THREE from 'three';
import { finishTag, applyFinish, resetFinish } from '../../core/finish.js';
import { createTubeGeometry, createPlateGeometry, createBevelBoxGeometry, createEndCapGeometry, createChamferedCylinderGeometry, createHexNutGeometry, ringShape } from '../../geometry/index.js';
import { mergeAll } from '../../geometry/hardware.js';
import { createFixedBarbellInstances, fixedBarbellSpec, HANDLE } from '../fixed-barbells/index.js';

const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
const deg = THREE.MathUtils.degToRad;

// ---- dimensions (metres) --------------------------------------------------------------------
export const TREE = {
	tube: { w: 0.065, d: 0.12, wall: 0.003, x: 0.4975 }, // X x Z, centre X (inner face 0.465, outer 0.53)
	panel: { xi: 0.375, xo: 0.465, half: 0.165 }, // rubber-textured saddle panel on the tube's inner face
	arm: { xi: 0.377, xo: 0.463, theta: deg( 18 ), tip: 0.04, root: 0.16, rootLow: 0.09, reach: 0.405, bury: 0.01 },
	liner: { xi: 0.376, xo: 0.464, t: 0.008, wall: 0.145, lip: 0.01 },
	seat: { d: 0.345, sink: 0.004, groove: 0.002 }, // outer seat: d along the slope from the inner bar
	pitch: 0.33, // tier pitch (uniform, like the reference)
	yc1: 0.205, // tier 1 (lowest) inner handle centre
	panelTop: 0.15, // above the top tier's V corner
	tubeTop: 0.08, // above the panel
	foot: { half: 0.67, endH: 0.045, kneeZ: 0.54, kneeH: 0.06, topH: 0.17, w: 0.06 },
	pad: { h: 0.03, len: 0.16, w: 0.085, z: 0.61 },
	crossbar: { r: 0.0195 },
};
const T = TREE;
const TH = T.arm.theta, C = Math.cos( TH ), S = Math.sin( TH );
const ZP = T.panel.half, ZW = ZP + T.liner.t; // panel face, liner (bar-facing) wall
const RH = HANDLE.R;
/** distance along the slope from the V corner to the inner handle's contact point */
const A = RH * ( 1 + S ) / C;
/** V-corner height above the inner handle centre */
const DK = A * S + RH * C;
export const CONTACT_X = ( T.panel.xi + T.panel.xo ) / 2; // saddle centres: 840 mm apart (commercial: 850)
export const TIERS = 5;
/** V-corner (liner wall meets liner slope) height of tier i (0 = lowest) */
export const cornerY = ( i ) => T.yc1 - DK + i * T.pitch;
const LT = A + T.seat.d + 0.08; // liner length along the slope, from the V corner to the tip
// rounded nose of the liner wrapping the arm tip: top at t = lip, bottom below the arm's tip face
const NOSE_B = - T.liner.t - 0.016, NOSE_R = ( T.liner.lip - NOSE_B ) / 2;
const NOSE_S = LT - NOSE_R, NOSE_T = ( T.liner.lip + NOSE_B ) / 2;
const ARM_END = NOSE_S - 0.004; // steel arm tip face (its top inside the nose)
T.height = cornerY( TIERS - 1 ) + T.panelTop + T.tubeTop;
/** crossbar axis heights (bottom, top) */
export const CROSS_Y = [ cornerY( 0 ) - 0.03, cornerY( TIERS - 1 ) - 0.05 ];

/** Default load, tier 1 (lowest) first: one weight per tier, all 4 bars of a tier alike (as the ref). */
export const WEIGHTS_DEFAULT = [ 45, 35, 30, 20, 10 ];

// local arm frame (s along the slope from the V corner, t along its upward normal) -> (u = |z|, v = y)
const loc = ( yk, s, t ) => [ ZW + s * C - t * S, yk + s * S + t * C ];

function plate( pts, thickness, bevel = 0.0012 ) {

	let p = pts.map( ( [ u, v ] ) => new THREE.Vector2( u, v ) );
	if ( THREE.ShapeUtils.isClockWise( p ) ) p = p.reverse();
	const g = createPlateGeometry( new THREE.Shape( p ), { thickness, bevel, bevelSegments: 2, curveSegments: 4, creaseAngle: 30 } );
	return g.rotateY( - Math.PI / 2 ); // shape u -> +Z, thickness along X (centred)

}

const mirrorZ = ( pts ) => pts.map( ( [ u, v ] ) => [ - u, v ] );

// ---- seats ----------------------------------------------------------------------------------------
/** Inner / outer handle centres of tier i on the +Z face, as (u, v). */
function seatCentres( i ) {

	const yk = cornerY( i );
	return { inner: loc( yk, A, RH ), outer: loc( yk, A + T.seat.d, RH - T.seat.sink ) };

}

/** Liner slope strip outline (local s, t) incl. the outer seat groove and the tip lip. */
function linerSlopeLocal() {

	const tl = T.liner.t, e = T.seat.groove, rg = RH + e;
	const so = A + T.seat.d, to = RH - T.seat.sink; // outer handle centre
	const gs = so + e * S, gt = to + e * C; // groove circle centre (lowest point = handle bottom)
	const k = - gt / rg;
	const f1 = - Math.PI - Math.asin( k ), f2 = Math.asin( k ), fb = - Math.PI / 2 - TH;
	const pts = [ [ - tl / C, 0 ] ];
	const N1 = 6, N2 = 8;
	for ( let j = 0; j <= N1; j ++ ) {

		const f = f1 + ( fb - f1 ) * ( j / N1 );
		pts.push( [ gs + rg * Math.cos( f ), gt + rg * Math.sin( f ) ] );

	}

	for ( let j = 1; j <= N2; j ++ ) {

		const f = fb + ( f2 - fb ) * ( j / N2 );
		pts.push( [ gs + rg * Math.cos( f ), gt + rg * Math.sin( f ) ] );

	}

	pts.push( [ NOSE_S - 0.024, 0 ] );
	for ( let j = 0; j <= 10; j ++ ) {

		const f = Math.PI / 2 - Math.PI * ( j / 10 );
		pts.push( [ NOSE_S + NOSE_R * Math.cos( f ), NOSE_T + NOSE_R * Math.sin( f ) ] );

	}

	pts.push( [ NOSE_S - 0.01, NOSE_B ], [ NOSE_S - 0.01, - tl ], [ - tl * ( 1 + S ) / C, - tl ] );
	return pts;

}

// ---- frame ----------------------------------------------------------------------------------------
function footGeometry() {

	const F = T.foot;
	const pts = [ [ - F.half, 0 ], [ F.half, 0 ], [ F.half, F.endH ], [ F.kneeZ, F.kneeH ], [ T.tube.d / 2, F.topH ], [ - T.tube.d / 2, F.topH ], [ - F.kneeZ, F.kneeH ], [ - F.half, F.endH ] ];
	return plate( pts, F.w, 0.003 ).translate( 0, T.pad.h, 0 );

}

/** Domed button head + washer, axis +Y from y = 0. */
function buttonBolt( r = 0.0095 ) {

	const washer = createPlateGeometry( ringShape( r + 0.004, 0.006 ), { thickness: 0.002, bevel: 0.0004, bevelSegments: 1, curveSegments: 16 } ).rotateX( - Math.PI / 2 ).translate( 0, 0.001, 0 );
	const head = createChamferedCylinderGeometry( { radius: r, length: 0.0055, chamfer: 0.0035, fillet: true, segments: 16, center: false } ).translate( 0, 0.002, 0 );
	return mergeAll( [ washer, head ], 'button-bolt' );

}

let FRAME = null;
/** Frame merged per slot (cached): frame, panels, liners, accent, hardware, plastic, rubber. */
function frameGeometry() {

	if ( FRAME ) return FRAME;
	const frame = [], panels = [], liners = [], accent = [], hardware = [], plastic = [], rubber = [];
	const U = T.tube, F = T.foot, P = T.panel, AR = T.arm, L = T.liner;
	const yb = cornerY( 0 ) - AR.rootLow, yt = cornerY( TIERS - 1 ) + T.panelTop, ytop = T.height;
	const pc = ( P.xi + P.xo ) / 2, ac = ( AR.xi + AR.xo ) / 2, lc = ( L.xi + L.xo ) / 2;
	const toX = new THREE.Matrix4().makeRotationZ( - Math.PI / 2 ); // +Y -> +X
	const yFootTop = ( z ) => {

		const a = Math.abs( z );
		if ( a <= U.d / 2 ) return T.pad.h + F.topH;
		if ( a <= F.kneeZ ) return T.pad.h + F.topH + ( F.kneeH - F.topH ) * ( a - U.d / 2 ) / ( F.kneeZ - U.d / 2 );
		return T.pad.h + F.kneeH + ( F.endH - F.kneeH ) * ( a - F.kneeZ ) / ( F.half - F.kneeZ );

	};

	// one arm (+Z face) of tier i: steel wedge + liner (slope strip with groove and lip, wall strip)
	const armPts = ( yk ) => {

		const tl = L.t, uIn = ZP - AR.bury;
		const sIn = ( uIn - ZW - tl * S ) / C;
		const root = yk === cornerY( 0 ) ? AR.rootLow : AR.root;
		return [ loc( yk, sIn, - tl ), loc( yk, ARM_END, - tl ), loc( yk, ARM_END, - tl - AR.tip ), [ uIn, yk - root ] ];

	};

	const slopeLocal = linerSlopeLocal();

	for ( const sx of [ - 1, 1 ] ) {

		const X = sx * U.x;
		// upright tube + top cap, T foot, rubber pads, levellers, welds
		frame.push( createTubeGeometry( { width: U.w, depth: U.d, length: ytop - T.pad.h, wall: U.wall, radius: 0.004, cornerSegments: 3 } ).translate( X, T.pad.h, 0 ) );
		plastic.push( createEndCapGeometry( { width: U.w, depth: U.d, radius: 0.004, thickness: 0.004, wall: U.wall, plug: 0.012 } ).translate( X, ytop, 0 ) );
		frame.push( footGeometry().translate( X, 0, 0 ) );
		for ( const sz of [ - 1, 1 ] ) {

			rubber.push( createBevelBoxGeometry( { width: T.pad.w, height: T.pad.h + 0.001, depth: T.pad.len, radius: 0.006 } ).translate( X, ( T.pad.h + 0.001 ) / 2, sz * T.pad.z ) );
			// leveller: stud + lock nut on the foot end, into the pad
			const zl = sz * ( F.half - 0.045 ), yl = yFootTop( zl );
			hardware.push( createHexNutGeometry( { acrossFlats: 0.024, height: 0.01, boreRadius: 0.006 } ).translate( X, yl - 0.001, zl ) );
			hardware.push( createChamferedCylinderGeometry( { radius: 0.0058, length: 0.024, chamfer: 0.001, segments: 12, center: false } ).translate( X, yl - 0.002, zl ) );
			// gusset weld where the foot's sloped top meets the tube
			frame.push( createChamferedCylinderGeometry( { radius: 0.0045, length: F.w + 0.002, chamfer: 0.002, fillet: true, segments: 8, axis: 'x' } ).translate( X, T.pad.h + F.topH, sz * ( U.d / 2 ) ) );
			// foot bolts: 2 button heads on each sloped top
			const ang = Math.atan2( F.topH - F.kneeH, F.kneeZ - U.d / 2 );
			for ( const zb of [ 0.2, 0.36 ] ) {

				const z = sz * zb, y = yFootTop( z );
				hardware.push( buttonBolt( 0.008 ).rotateX( sz * ang ).translate( X, y - 0.0005, z ) );

			}

		}

		// panel bolts: a pair per tier through the tube's outer face
		for ( let i = 0; i < TIERS; i ++ ) for ( const dy of [ - 0.035, - 0.095 ] ) {

			hardware.push( buttonBolt().applyMatrix4( toX ).rotateY( sx > 0 ? 0 : Math.PI ).translate( sx * ( U.x + U.w / 2 ), cornerY( i ) + dy, 0 ) );

		}

		// saddle panel
		panels.push( createBevelBoxGeometry( { width: P.xo - P.xi, height: yt - yb, depth: 2 * ZP, radius: 0.004 } ).translate( sx * pc, ( yt + yb ) / 2, 0 ) );

		for ( let i = 0; i < TIERS; i ++ ) {

			const yk = cornerY( i );
			// tier seam: the arm plates' root band shows as a thin ledge across the panel's inner face
			if ( i > 0 ) panels.push( createBevelBoxGeometry( { width: 0.004, height: 0.008, depth: 2 * ZP - 0.004, radius: 0.0012 } ).translate( sx * ( P.xi - 0.0015 ), yk - AR.root + 0.004, 0 ) );

			const slope = slopeLocal.map( ( [ s, t ] ) => loc( yk, s, t ) );
			for ( const face of [ 1, - 1 ] ) {

				const f = ( pts ) => ( face > 0 ? pts : mirrorZ( pts ) );
				panels.push( plate( f( armPts( yk ) ), AR.xo - AR.xi, 0.002 ).translate( sx * ac, 0, 0 ) );
				liners.push( plate( f( slope ), L.xo - L.xi, 0.0015 ).translate( sx * lc, 0, 0 ) );
				const y0 = yk - L.t * S / C, y1 = yk + L.wall;
				liners.push( createBevelBoxGeometry( { width: L.xo - L.xi, height: y1 - y0, depth: L.t, radius: 0.0015 } ).translate( sx * lc, ( y0 + y1 ) / 2, face * ( ZP + L.t / 2 ) ) );
				// liner screws (inner face): top of the wall strip, and the tip
				const toIn = new THREE.Matrix4().makeRotationZ( sx > 0 ? Math.PI / 2 : - Math.PI / 2 ); // +Y -> inward X
				const screw = () => createChamferedCylinderGeometry( { radius: 0.0042, length: 0.0022, chamfer: 0.0012, fillet: true, segments: 10, center: false } ).applyMatrix4( toIn );
				const xin = sx * L.xi;
				hardware.push( screw().translate( xin, y1 - 0.018, face * ( ZP + L.t / 2 ) ) );
				const [ us, vs ] = loc( yk, NOSE_S - 0.004, NOSE_B / 2 - L.t / 2 );
				hardware.push( screw().translate( xin, vs, face * us ) );

			}

		}

	}

	// round crossbars (top + bottom) between the panels' inner faces, with weld flanges
	const span = 2 * P.xi + 0.004;
	for ( const y of CROSS_Y ) {

		accent.push( createChamferedCylinderGeometry( { radius: T.crossbar.r, length: span, chamfer: 0, segments: 24, axis: 'x' } ).translate( 0, y, 0 ) );
		for ( const sx of [ - 1, 1 ] ) accent.push( createChamferedCylinderGeometry( { radius: 0.032, length: 0.005, chamfer: 0.0015, segments: 24, axis: 'x' } ).translate( sx * ( P.xi - 0.0025 ), y, 0 ) );

	}

	FRAME = {
		frame: mergeAll( frame, 'tree-frame' ), panels: mergeAll( panels, 'tree-saddle-panels' ), liners: mergeAll( liners, 'tree-saddle-liners' ),
		accent: mergeAll( accent, 'tree-crossbars' ), hardware: mergeAll( hardware, 'tree-hardware' ), plastic: mergeAll( plastic, 'tree-caps' ), rubber: mergeAll( rubber, 'tree-feet-pads' ),
	};
	return FRAME;

}

// ---- saddles ---------------------------------------------------------------------------------------
/** 20 seats, tier 1 (lowest) first; per tier front inner, front outer, back inner, back outer. */
export function seatList() {

	const out = [];
	const n = V( 0, C, - S );
	for ( let i = 0; i < TIERS; i ++ ) {

		const c = seatCentres( i );
		for ( const [ face, sz ] of [ [ 'front', 1 ], [ 'back', - 1 ] ] ) {

			for ( const slot of [ 'inner', 'outer' ] ) {

				const [ u, v ] = c[ slot ];
				const centre = V( 0, v, sz * u );
				// inner: contact on the slope (normal = slope normal); outer: groove bottom (normal +Y)
				const normal = slot === 'inner' ? V( 0, n.y, sz * n.z ) : V( 0, 1, 0 );
				const contact = centre.clone().addScaledVector( normal, - RH );
				out.push( {
					name: `t${i + 1}-${face}-${slot}`, tier: i + 1, face, slot, index: out.length,
					left: V( - CONTACT_X, contact.y, contact.z ), right: V( CONTACT_X, contact.y, contact.z ),
					contact, normal, handleCentre: centre,
					faces: { left: [ - T.panel.xi, - T.panel.xo ], right: [ T.panel.xi, T.panel.xo ] },
					loaded: null,
				} );

			}

		}

	}

	return out;

}

/** Handle-centre frame (translation only) of a fixed barbell in seat s. */
export const seatFrame = ( s ) => new THREE.Matrix4().makeTranslation( 0, s.handleCentre.y, s.handleCentre.z );

/** Bar type per tier (tier 1 first) and per face from the `bars` option. */
export function tierTypes( bars = 'mixed' ) {

	if ( Array.isArray( bars ) ) return Array.from( { length: TIERS }, ( _, i ) => ( { front: bars[ i ] === 'ez' ? 'ez' : 'straight', back: bars[ i ] === 'ez' ? 'ez' : 'straight' } ) );
	return Array.from( { length: TIERS }, ( _, i ) => {

		if ( bars === 'ez' ) return { front: 'ez', back: 'ez' };
		if ( bars === 'straight' ) return { front: 'straight', back: 'straight' };
		if ( bars === 'split' ) return { front: 'straight', back: 'ez' };
		const t = i >= TIERS - 2 ? 'ez' : 'straight'; // mixed: the two lightest (top) tiers are EZ
		return { front: t, back: t };

	} );

}

/** Items for the 20 seats (seatList order) or [] when unloaded. */
export function resolveTreeLoad( o = {} ) {

	if ( o.loaded === false || o.loaded === 'false' ) return [];
	const w = Array.isArray( o.weights ) && o.weights.length >= TIERS ? o.weights : WEIGHTS_DEFAULT;
	const types = tierTypes( o.bars );
	const items = [];
	for ( let i = 0; i < TIERS; i ++ ) for ( const face of [ 'front', 'back' ] ) for ( let k = 0; k < 2; k ++ ) items.push( { weight: Number( w[ i ] ), type: types[ i ][ face ] } );
	return items;

}

export function buildTree( options = {} ) {

	const root = new THREE.Group();
	root.name = 'fixed-barbell-rack';
	const G = frameGeometry();
	const tags = { frame: { seed: 7 }, panels: { params: { speckle: 0.5, fuzz: 0.08, grit: 0.7, wear: 0.03 } }, liners: {}, accent: { seed: 3 }, hardware: {}, plastic: {}, rubber: {} };
	for ( const k of Object.keys( tags ) ) {

		const m = new THREE.Mesh( G[ k ] );
		m.name = `rack-${k}`;
		finishTag( m, k, tags[ k ] );
		root.add( m );

	}

	const seats = seatList();
	const items = resolveTreeLoad( options );
	if ( items.length ) {

		const mats = items.map( ( it, i ) => {

			seats[ i ].loaded = { ...it };
			return seatFrame( seats[ i ] );

		} );
		const bars = createFixedBarbellInstances( items, mats, { detail: options.detail ?? 'high' } );
		bars.name = 'fixed-barbells-racked';
		bars.userData.finishFollow = ( preset ) => ( preset ? applyFinish( bars, preset ) : resetFinish( bars ) );
		root.add( bars );

	}

	root.userData.anchors = { saddles: seats, saddleFrame: ( name ) => seatFrame( seats.find( ( s ) => s.name === name ) ) };
	root.userData.dims = {
		style: 'tree', width: 2 * ( T.tube.x + T.pad.w / 2 ), depth: 2 * Math.max( T.foot.half, T.pad.z + T.pad.len / 2 ), height: T.height,
		tiers: Array.from( { length: TIERS }, ( _, i ) => cornerY( i ) ), pitch: T.pitch, saddleSpan: 2 * CONTACT_X, loaded: items.length,
	};
	return root;

}

// ---- fit report ------------------------------------------------------------------------------------
function barSpecFor( w ) {

	const s = fixedBarbellSpec( w ), x0 = HANDLE.inner / 2;
	return {
		variant: `fixed-${w}`, length: s.length, shaftRadius: HANDLE.R, collarRadius: s.R, sleeveRadius: s.R,
		collarInnerSpan: 2 * ( x0 - HANDLE.ferruleL ), collarOuterSpan: s.length, hubProud: 0,
		sleeveStart: x0, sleeveEnd: x0 + s.T, axisY: s.R,
		sections: [ [ 0, x0 - HANDLE.ferruleL, HANDLE.R, 'shaft' ], [ x0 - HANDLE.ferruleL, x0, HANDLE.ferruleR, 'collar' ], [ x0, x0 + s.T, s.R, 'collar' ] ],
	};

}

/**
 * Fit report for tools/check-fit.mjs (BARS group), tree style:
 *  1. every bar of every bars option, plus 10 / 45 kg straight in every seat, through core fit.checkFit
 *     (handle on the liner within 0.5 mm, nothing else touching, heads >= 5 mm outside the panel);
 *  2. loaded racks (every bars option): heads of all bars >= 10 mm apart, >= 20 mm off the floor,
 *     handles (EZ camber included, from the real handle mesh) clear of each other and the crossbars;
 *  3. heads clear of the uprights: every frame vertex inside a head's YZ disc stays >= 10 mm inboard
 *     of the head's inner face.
 */
export async function checkFitsTree( build ) {

	const fit = await import( '../../core/fit.js' );
	const fb = await import( '../fixed-barbells/index.js' );
	const out = [];
	const host = build( { style: 'tree', loaded: false } );
	const seats = host.userData.anchors.saddles;
	host.userData.anchors.barRests = seats.map( ( s ) => ( { ...s, kind: 'saddle', label: s.name, active: true } ) );
	const bars = new Map();
	const barFor = ( w, type ) => {

		const k = `${w}-${type}`;
		if ( ! bars.has( k ) ) {

			const b = fb.build( { weight: w, type } );
			b.userData.barSpec = barSpecFor( w );
			bars.set( k, b );

		}

		return bars.get( k );

	};

	const cases = [];
	const OPTS = [ 'mixed', 'straight', 'ez', 'split' ];
	for ( const o of OPTS ) resolveTreeLoad( { bars: o } ).forEach( ( it, i ) => cases.push( [ seats[ i ].name, it.weight, it.type ] ) );
	for ( const s of seats ) for ( const w of [ 10, 45 ] ) cases.push( [ s.name, w, 'straight' ] );
	const seen = new Set();
	let worst = 0, n = 0, minCollar = Infinity;
	const fails = [];
	for ( const c of cases ) {

		const key = c.join( '|' );
		if ( seen.has( key ) ) continue;
		seen.add( key );
		const [ rest, w, type ] = c;
		const r = fit.checkFit( barFor( w, type ), host, rest );
		n ++;
		worst = Math.max( worst, Math.abs( r.contact.left ), Math.abs( r.contact.right ) );
		minCollar = Math.min( minCollar, r.collarClearance.left, r.collarClearance.right );
		if ( ! r.pass ) fails.push( `${w} ${type} @ ${rest}: ${r.issues.join( '; ' )}` );

	}

	out.push( { name: `tree: ${n} barbell x seat combinations (fit.checkFit)`, pass: ! fails.length, detail: fails.length ? fails.slice( 0, 3 ).join( ' | ' ) : `worst contact ${worst.toFixed( 2 )} mm, heads >= ${minCollar.toFixed( 1 )} mm outside the panels, nothing else touching` } );

	// loaded racks: bar vs bar, floor, crossbars (real handle meshes for the EZ camber)
	const crossY = CROSS_Y;

	const handlePts = new Map();
	const handleSamples = ( type ) => {

		if ( handlePts.has( type ) ) return handlePts.get( type );
		const H = fb.getHandleGeometry( type, 'high' );
		const g = H.smooth.attributes.position, pts = [];
		for ( let i = 0; i < g.count; i ++ ) pts.push( [ g.getX( i ), g.getY( i ), g.getZ( i ) ] );
		if ( H.knurl ) for ( const k of H.knurl ) {

			const p = k.geo.attributes.position;
			for ( let i = 0; i < p.count; i ++ ) pts.push( [ p.getX( i ), p.getY( i ), p.getZ( i ) ] );

		}

		handlePts.set( type, pts );
		return pts;

	};

	let minHead = Infinity, minFloor = Infinity, minCross = Infinity, minHandle = Infinity, whereHead = '', whereHandle = '';
	for ( const o of OPTS ) {

		const items = resolveTreeLoad( { bars: o } );
		const P = items.map( ( it, i ) => ( { s: seats[ i ], spec: fixedBarbellSpec( it.weight ), type: it.type } ) );
		for ( let a = 0; a < P.length; a ++ ) {

			const A_ = P[ a ], ca = A_.s.handleCentre;
			minFloor = Math.min( minFloor, ca.y - A_.spec.R );
			// handle vs crossbars (sampled real handle surface, |x| inside the panels)
			for ( const [ x, y, z ] of handleSamples( A_.type ) ) {

				if ( Math.abs( x ) > T.panel.xi ) continue;
				for ( const yc of crossY ) minCross = Math.min( minCross, Math.hypot( ca.y + y - yc, ca.z + z ) - T.crossbar.r );

			}

			for ( let b = a + 1; b < P.length; b ++ ) {

				const B = P[ b ], cb = B.s.handleCentre;
				const d = Math.hypot( ca.y - cb.y, ca.z - cb.z );
				const dh = d - A_.spec.R - B.spec.R;
				if ( dh < minHead ) {

					minHead = dh;
					whereHead = `${A_.s.name} ${A_.spec.weight} / ${B.s.name} ${B.spec.weight} (${o})`;

				}

				// handles: centre-line distance minus both handle envelopes (EZ camber 70 mm out, 20 mm back)
				const env = ( t ) => ( t === 'ez' ? 0.07 : 0 );
				const dHandle = d - 2 * RH - env( A_.type ) - env( B.type );
				if ( dHandle < minHandle ) {

					minHandle = dHandle;
					whereHandle = `${A_.s.name} / ${B.s.name}`;

				}

			}

		}

	}

	out.push( { name: 'tree loaded (4 bars options): bar vs bar, floor', pass: minHead >= 0.01 && minFloor >= 0.02 && minHandle > 0, detail: `closest heads ${( minHead * 1000 ).toFixed( 1 )} mm (${whereHead}), handles >= ${( minHandle * 1000 ).toFixed( 0 )} mm incl. EZ camber (${whereHandle}), lowest head ${( minFloor * 1000 ).toFixed( 1 )} mm off the floor` } );
	out.push( { name: 'tree loaded: handles (EZ camber) vs crossbars', pass: minCross >= 0.01, detail: `closest handle surface ${( minCross * 1000 ).toFixed( 1 )} mm from a crossbar` } );

	// heads vs uprights: frame vertices inside any head's YZ disc (+10 mm) must stay inboard of the head
	let worstX = - Infinity, whereX = '';
	const meshes = [];
	host.traverse( ( m ) => m.isMesh && meshes.push( m ) );
	const P = resolveTreeLoad( { bars: 'mixed' } ).map( ( it, i ) => ( { s: seats[ i ], spec: fixedBarbellSpec( it.weight ) } ) );
	const ext = [ ...seats.map( ( s ) => ( { s, spec: fixedBarbellSpec( 45 ) } ) ), ...P ];
	for ( const m of meshes ) {

		const pos = m.geometry.attributes.position;
		for ( let i = 0; i < pos.count; i ++ ) {

			const x = Math.abs( pos.getX( i ) );
			if ( x < 0.45 ) continue;
			const y = pos.getY( i ), z = pos.getZ( i );
			for ( const { s, spec } of ext ) {

				if ( Math.hypot( y - s.handleCentre.y, z - s.handleCentre.z ) > spec.R + 0.01 ) continue;
				if ( x > worstX ) {

					worstX = x;
					whereX = `${m.name} under ${s.name}`;

				}

			}

		}

	}

	const headIn = HANDLE.inner / 2;
	out.push( { name: 'tree: heads clear of the uprights', pass: headIn - worstX >= 0.01, detail: `outermost frame point inside a head's disc at |x| ${( worstX * 1000 ).toFixed( 1 )} mm (${whereX}), head inner faces at ${( headIn * 1000 ).toFixed( 0 )} mm: ${( ( headIn - worstX ) * 1000 ).toFixed( 1 )} mm clear` } );
	return out;

}
