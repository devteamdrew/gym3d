// Fixed-barbell rack holding 10 fixed barbells, after a commercial oval-frame barbell rack:
// two rectangular-tube uprights on T feet (sloped ends, end caps, rubber pads), a low stretcher and
// a top crossbar between them, and 5 laser-cut double-saddle brackets bolted to the INNER face of
// each upright (a flat plate: centre tab with 2 bolts through the upright, an arm running front to
// back, a U cradle with a leaning outer prong at each end). 10 bars = 5 tiers x front + back, heavier
// bars lower and nearer the front (ref: front 10/15/25/35/45, back 10/15/20/30/40 top to bottom).
//
// Our fixed-barbell heads (fixed-barbells/sizes.js, 175-330 mm) are bigger than the commercial rack's, so the
// brackets sit on the upright hole grid (50 mm) at the lowest holes that keep 15 mm between the heads
// of neighbouring tiers: the rack stands ~1.45 m, not the published 1.24 m.
//
// style 'wall' of the fixed-barbell-rack asset (an option; the default is the tree, tree.js).
// buildWall( { load = 'straight', detail = 'high' } ) -> unfinished group (index.js runs initFinish)
//   load: 'straight' | 'ez' | 'mixed' (front straight, back EZ) | 'none'
// userData.anchors.saddles  10 entries (tier 1 = lowest)
// checkFits()               every weight in its saddle via core fit.checkFit + head clearances
import * as THREE from 'three';
import { finishTag, applyFinish, resetFinish } from '../../core/finish.js';
import { createTubeGeometry, createPlateGeometry, createBevelBoxGeometry, createEndCapGeometry, ringShape, polygonShape } from '../../geometry/index.js';
import { mergeAll } from '../../geometry/hardware.js';
import { createFixedBarbellInstances, fixedBarbellSpec, HANDLE } from '../fixed-barbells/index.js';

const V = ( x, y, z ) => new THREE.Vector3( x, y, z );

// ---- dimensions (metres) --------------------------------------------------------------------
export const RACK = {
	upright: { w: 0.05, d: 0.07, wall: 0.003 }, // X x Z
	uprightX: 0.44, // upright centres (inner faces 0.415, outer 0.465)
	foot: { w: 0.08, h: 0.06, len: 0.648, flat: 0.27, endH: 0.026, pad: 0.005 }, // published depth 648
	stretcher: { d: 0.05, h: 0.06, y: 0.105 },
	crossbar: { d: 0.05, h: 0.09, y: 1.225 }, // between the tier 4 and tier 5 bracket tabs
	holes: { pitch: 0.05, from: 0.15, d: 0.013 }, // through the X faces (bracket bolts)
	plate: 0.008, // bracket plate thickness (X)
	cradleZ: 0.175, // front / back cradle centres (bars 350 mm apart)
	notch: { r: 0.021, floor: 0.008 }, // cradle: semicircle radius, its bottom above the arm top
	arm: { h: 0.045 },
	tab: { half: 0.032, reach: 0.075 },
	prong: { w: 0.02, top: 0.07, lean: THREE.MathUtils.degToRad( 15 ) },
	tiers: [ 0.2, 0.55, 0.85, 1.1, 1.35 ], // bracket arm tops (on the hole grid), lowest first
};
RACK.footTop = RACK.foot.pad + RACK.foot.h;
RACK.height = RACK.tiers[ 4 ] + RACK.tab.reach + 0.015; // upright top
RACK.plateX = RACK.uprightX - RACK.upright.w / 2 - RACK.plate / 2; // plate on the inner face

/** Default load, tier 1 (lowest) first: [front, back] (ref: heavier bars lower and nearer the front). */
export const LOAD = [ [ 45, 40 ], [ 35, 30 ], [ 25, 20 ], [ 15, 15 ], [ 10, 10 ] ];

/** Cradle contact height (lowest point of the notch) of tier i (0 = lowest). */
export const contactY = ( i ) => RACK.tiers[ i ] + RACK.notch.floor;

// ---- bracket plate ----------------------------------------------------------------------------
function bracketShape() {

	const { r: rn, floor: nb } = RACK.notch, c = RACK.cradleZ;
	const tw = RACK.tab.half, tt = RACK.tab.reach, ah = RACK.arm.h;
	const wp = RACK.prong.w, pt = RACK.prong.top, ch = 0.005, f = 0.004;
	const cy = nb + rn, lean = ( pt - cy ) * Math.tan( RACK.prong.lean );
	const armEnd = c + rn + wp, rb = 0.012;
	// right half, clockwise from the top of the centre tab (u = along Z, v = up from the arm top)
	const R = [ [ 0, tt ], [ tw - ch, tt ], [ tw, tt - ch ], [ tw, f ], [ tw + f, 0 ],
		[ c - rn - wp - f, 0 ], [ c - rn - wp, f ], [ c - rn - wp, pt - ch ], [ c - rn - wp + ch, pt ], [ c - rn, pt ] ];
	for ( let k = 0; k <= 16; k ++ ) {

		const a = Math.PI + Math.PI * ( k / 16 ); // 16 even: a vertex at the notch bottom (the contact)
		R.push( [ c + rn * Math.cos( a ), cy + rn * Math.sin( a ) ] );

	}

	R.push( [ c + rn + lean, pt ], [ c + rn + wp + lean - ch, pt ], [ c + rn + wp + lean, pt - ch ], [ armEnd, cy ] );
	for ( let k = 0; k <= 4; k ++ ) {

		const a = ( k / 4 ) * ( - Math.PI / 2 );
		R.push( [ armEnd - rb + rb * Math.cos( a ), - ah + rb + rb * Math.sin( a ) ] );

	}

	R.push( [ tw + f, - ah ], [ tw, - ah - f ], [ tw, - tt + ch ], [ tw - ch, - tt ], [ 0, - tt ] );
	const L = R.slice( 1, - 1 ).reverse().map( ( [ u, v ] ) => [ - u, v ] );
	return new THREE.Shape( [ ...R, ...L ].map( ( [ u, v ] ) => new THREE.Vector2( u, v ) ) );

}

let BRACKET = null;
/** One bracket plate in the YZ plane, centred on the tab at the arm top (y = 0), thickness along X. */
function bracketGeometry() {

	if ( ! BRACKET ) {

		BRACKET = createPlateGeometry( bracketShape(), { thickness: RACK.plate, bevel: 0.0012, bevelSegments: 2, curveSegments: 4, creaseAngle: 40 } );
		BRACKET.rotateY( - Math.PI / 2 ); // shape u -> +Z
		BRACKET.computeBoundingBox();

	}

	return BRACKET;

}

// ---- frame --------------------------------------------------------------------------------------
function footGeometry() {

	const F = RACK.foot, hl = F.len / 2, h = F.h, s = 0.004;
	// side profile (u = Z, v = Y from the pad top): flat top over the middle, sloped ends down to endH
	const pts = [ [ - hl, 0 ], [ hl, 0 ], [ hl, F.endH ], [ F.flat, h - s ], [ F.flat - s, h ], [ - F.flat + s, h ], [ - F.flat, h - s ], [ - hl, F.endH ] ];
	const g = createPlateGeometry( new THREE.Shape( pts.map( ( [ u, v ] ) => new THREE.Vector2( u, v ) ) ), { thickness: F.w, bevel: 0.003, bevelSegments: 2, curveSegments: 2, creaseAngle: 30 } );
	g.rotateY( - Math.PI / 2 );
	return g.translate( 0, F.pad, 0 );

}

let BOLT = null;
/** One bracket bolt (cached), upright-centre local, +X = the plate side: washer + hex head on the plate,
 * washer + nut + thread stub on the far face of the upright. Light tessellation (40 of them). */
function boltSet() {

	if ( BOLT ) return BOLT;
	const U = RACK.upright;
	const out = U.w / 2 + RACK.plate, inn = - U.w / 2;
	const flat = ( g, t ) => g.rotateX( - Math.PI / 2 ).translate( 0, t / 2, 0 ); // grow along +Y from y = 0
	const washer = () => flat( createPlateGeometry( ringShape( 0.012, 0.0065 ), { thickness: 0.0025, bevel: 0.0005, bevelSegments: 1, curveSegments: 14 } ), 0.0025 );
	const hex = ( h, bore ) => {

		const sh = polygonShape( 6, 0.019 / Math.sqrt( 3 ), false );
		if ( bore ) sh.holes.push( new THREE.Path().absarc( 0, 0, bore, 0, Math.PI * 2, true ) );
		return flat( createPlateGeometry( sh, { thickness: h, bevel: 0.0006, bevelSegments: 1, curveSegments: 8, creaseAngle: 40 } ), h );

	};

	const toOut = new THREE.Matrix4().makeRotationZ( - Math.PI / 2 ); // +Y -> +X
	const toIn = new THREE.Matrix4().makeRotationZ( Math.PI / 2 ); // +Y -> -X
	const parts = [
		washer().applyMatrix4( toOut ).translate( out, 0, 0 ),
		hex( 0.0075 ).applyMatrix4( toOut ).translate( out + 0.0025, 0, 0 ),
		washer().applyMatrix4( toIn ).translate( inn, 0, 0 ),
		hex( 0.01, 0.0061 ).applyMatrix4( toIn ).translate( inn - 0.0025, 0, 0 ),
		new THREE.CylinderGeometry( 0.0058, 0.0058, 0.008, 10, 1 ).applyMatrix4( toIn ).translate( inn - 0.0165, 0, 0 ),
	];
	BOLT = mergeAll( parts, 'bracket-bolt' );
	return BOLT;

}

let FRAME = null;
/** Rack frame merged per slot (cached): frame, brackets, hardware, plastic, rubber. */
function frameGeometry() {

	if ( FRAME ) return FRAME;
	const U = RACK.upright, F = RACK.foot;
	const frame = [], brackets = [], hardware = [], plastic = [], rubber = [];
	const upLen = RACK.height - RACK.footTop;
	// hole grid (world y) -> tube-local y
	const holeYs = [];
	for ( let y = RACK.holes.from; y < RACK.height - 0.04; y += RACK.holes.pitch ) holeYs.push( y - RACK.footTop );
	const holes = { faces: [ 'left', 'right' ], diameter: RACK.holes.d, positions: holeYs, segments: 16 };

	for ( const sx of [ - 1, 1 ] ) {

		const X = sx * RACK.uprightX;
		frame.push( createTubeGeometry( { width: U.w, depth: U.d, length: upLen, wall: U.wall, radius: 0.004, cornerSegments: 3, holes, holeSegments: 16 } ).translate( X, RACK.footTop, 0 ) );
		plastic.push( createEndCapGeometry( { width: U.w, depth: U.d, radius: 0.004, thickness: 0.004, wall: U.wall, plug: 0.012 } ).translate( X, RACK.height, 0 ) );
		frame.push( footGeometry().translate( X, 0, 0 ) );
		for ( const sz of [ - 1, 1 ] ) {

			const z = sz * ( F.len / 2 - 0.04 );
			rubber.push( createBevelBoxGeometry( { width: F.w - 0.006, height: F.pad + 0.001, depth: 0.07, radius: 0.0015 } ).translate( X, ( F.pad + 0.001 ) / 2, z ) );
			// end cap on the foot's end face
			const cap = createBevelBoxGeometry( { width: F.w + 0.001, height: F.endH - 0.002, depth: 0.004, radius: 0.0012 } );
			plastic.push( cap.translate( X, F.pad + ( F.endH - 0.002 ) / 2 + 0.001, sz * ( F.len / 2 + 0.0015 ) ) );

		}

		// brackets: plate on the inner face, 2 bolts (tab top + bottom) through the upright
		const px = sx * RACK.plateX;
		for ( const yA of RACK.tiers ) {

			brackets.push( bracketGeometry().clone().translate( px, yA, 0 ) );
			for ( const dy of [ - RACK.holes.pitch, RACK.holes.pitch ] ) hardware.push( boltSet().clone().rotateY( sx > 0 ? Math.PI : 0 ).translate( X, yA + dy, 0 ) );

		}

	}

	// stretcher + crossbar between the uprights' inner faces (ends buried 2 mm)
	const span = 2 * ( RACK.uprightX - U.w / 2 ) + 0.004;
	const S = RACK.stretcher, C = RACK.crossbar;
	frame.push( createTubeGeometry( { width: S.h, depth: S.d, length: span, wall: 0.003, radius: 0.004, cornerSegments: 3, center: true } ).rotateZ( Math.PI / 2 ).translate( 0, S.y, 0 ) );
	frame.push( createTubeGeometry( { width: C.h, depth: C.d, length: span, wall: 0.003, radius: 0.004, cornerSegments: 3, center: true } ).rotateZ( Math.PI / 2 ).translate( 0, C.y, 0 ) );

	FRAME = {
		frame: mergeAll( frame, 'rack-frame' ), brackets: mergeAll( brackets, 'rack-brackets' ),
		hardware: mergeAll( hardware, 'rack-hardware' ), plastic: mergeAll( plastic, 'rack-caps' ), rubber: mergeAll( rubber, 'rack-feet-pads' ),
	};
	return FRAME;

}

// ---- saddles ---------------------------------------------------------------------------------------
/** 10 saddles, tier 1 (lowest) first, front then back. */
export function saddleList() {

	const out = [];
	RACK.tiers.forEach( ( yA, i ) => {

		for ( const [ k, side ] of [ [ 0, 'front' ], [ 1, 'back' ] ] ) {

			const z = ( side === 'front' ? 1 : - 1 ) * RACK.cradleZ, y = contactY( i );
			out.push( {
				name: `t${i + 1}-${side}`, tier: i + 1, side, index: 2 * i + k,
				left: V( - RACK.plateX, y, z ), right: V( RACK.plateX, y, z ),
				contact: V( 0, y, z ), normal: V( 0, 1, 0 ),
				faces: { left: [ - RACK.plateX + RACK.plate / 2, - RACK.plateX - RACK.plate / 2 ], right: [ RACK.plateX - RACK.plate / 2, RACK.plateX + RACK.plate / 2 ] },
				notchRadius: RACK.notch.r, handleCentre: null, loaded: null,
			} );

		}

	} );
	return out;

}

/** Handle-centre frame (translation only) of a fixed barbell resting in saddle s. */
export const saddleFrame = ( s ) => new THREE.Matrix4().makeTranslation( 0, s.contact.y + HANDLE.R, s.contact.z );

export function resolveLoad( load = 'straight' ) {

	if ( load === 'none' || load === false ) return [];
	const items = [];
	LOAD.forEach( ( [ f, b ] ) => {

		items.push( { weight: f, type: load === 'ez' ? 'ez' : 'straight' } );
		items.push( { weight: b, type: load === 'ez' || load === 'mixed' ? 'ez' : 'straight' } );

	} );
	return items;

}

export function buildWall( options = {} ) {

	const root = new THREE.Group();
	root.name = 'fixed-barbell-rack';
	const G = frameGeometry();
	for ( const k of [ 'frame', 'brackets', 'hardware', 'plastic', 'rubber' ] ) {

		const m = new THREE.Mesh( G[ k ] );
		m.name = `rack-${k}`;
		finishTag( m, k, k === 'frame' ? { seed: 7 } : {} );
		root.add( m );

	}

	const saddles = saddleList();
	const load = options.load ?? 'straight';
	const items = resolveLoad( load );
	let bars = null;
	if ( items.length ) {

		const mats = items.map( ( it, i ) => {

			const s = saddles[ i ];
			s.loaded = { ...it };
			const m = saddleFrame( s );
			s.handleCentre = V().setFromMatrixPosition( m );
			return m;

		} );
		bars = createFixedBarbellInstances( items, mats, { detail: options.detail ?? 'high' } );
		bars.name = 'fixed-barbells-racked';
		bars.userData.finishFollow = ( preset ) => ( preset ? applyFinish( bars, preset ) : resetFinish( bars ) );
		root.add( bars );

	}

	root.userData.anchors = { saddles, saddleFrame: ( name ) => saddleFrame( saddles.find( ( s ) => s.name === name ) ) };
	root.userData.dims = { style: 'wall', width: 2 * ( RACK.uprightX + RACK.foot.w / 2 ), depth: RACK.foot.len, height: RACK.height, tiers: RACK.tiers.slice(), load };
	let tris = 0, draws = 0;
	root.traverse( ( o ) => {

		if ( ! o.isMesh ) return;
		draws ++;
		tris += ( o.geometry.index.count / 3 ) * ( o.isInstancedMesh ? o.count : 1 );

	} );
	root.userData.stats = { tris, draws, frameTris: Object.values( G ).reduce( ( a, g ) => a + g.index.count / 3, 0 ) };
	return root;

}

/**
 * Fit report for tools/check-fit.mjs (BARS group): every weight, straight and EZ, in every saddle of
 * the empty rack through core fit.checkFit (heads = collars: >= 5 mm outside the cradle plates and
 * touching nothing; handle on the notch bottom within 0.5 mm), then the default load: heads of
 * neighbouring tiers / columns >= 10 mm apart and >= 20 mm off the floor.
 */
export async function checkFitsWall( build ) {

	const fit = await import( '../../core/fit.js' );
	const fb = await import( '../fixed-barbells/index.js' );
	const out = [];
	const host = build( { style: 'wall', loaded: false } );
	const saddles = host.userData.anchors.saddles;
	host.userData.anchors.barRests = saddles.map( ( s ) => ( { ...s, kind: 'saddle', label: s.name, active: true } ) );
	const bars = new Map();
	const barFor = ( w, type ) => {

		const k = `${w}-${type}`;
		if ( bars.has( k ) ) return bars.get( k );
		const b = fb.build( { weight: w, type } );
		const s = fixedBarbellSpec( w );
		const x0 = HANDLE.inner / 2;
		b.userData.barSpec = {
			variant: `fixed-${w}`, length: s.length, shaftRadius: HANDLE.R, collarRadius: s.R, sleeveRadius: s.R,
			collarInnerSpan: 2 * ( x0 - HANDLE.ferruleL ), collarOuterSpan: s.length, hubProud: 0,
			sleeveStart: x0, sleeveEnd: x0 + s.T, axisY: s.R,
			sections: [ [ 0, x0 - HANDLE.ferruleL, HANDLE.R, 'shaft' ], [ x0 - HANDLE.ferruleL, x0, HANDLE.ferruleR, 'collar' ], [ x0, x0 + s.T, s.R, 'collar' ] ],
		};
		bars.set( k, b );
		return b;

	};

	// every load option's bar in its own saddle, plus the extremes (45 kg / 10 kg) in every saddle
	const cases = [];
	for ( const load of [ 'straight', 'ez' ] ) resolveLoad( load ).forEach( ( it, i ) => cases.push( [ saddles[ i ].name, it.weight, it.type ] ) );
	for ( const s of saddles ) for ( const w of [ 10, 45 ] ) cases.push( [ s.name, w, 'straight' ] );
	let worst = 0, n = 0;
	const fails = [];
	for ( const [ rest, w, type ] of cases ) {

		const r = fit.checkFit( barFor( w, type ), host, rest );
		n ++;
		worst = Math.max( worst, Math.abs( r.contact.left ), Math.abs( r.contact.right ) );
		if ( ! r.pass ) fails.push( `${w} ${type} @ ${rest}: ${r.issues.join( '; ' )}` );

	}

	out.push( { name: `${n} barbell x saddle combinations (fit.checkFit)`, pass: ! fails.length, detail: fails.length ? fails.slice( 0, 3 ).join( ' | ' ) : `worst contact ${worst.toFixed( 2 )} mm, heads clear of plates and frame` } );

	// loaded rack: head-to-head and floor clearances
	let minHead = Infinity, minFloor = Infinity, where = '';
	const items = resolveLoad( 'straight' );
	const P = items.map( ( it, i ) => ( { s: saddles[ i ], spec: fixedBarbellSpec( it.weight ) } ) );
	for ( let a = 0; a < P.length; a ++ ) {

		const A = P[ a ], ya = A.s.contact.y + HANDLE.R;
		minFloor = Math.min( minFloor, ya - A.spec.R );
		for ( let b = a + 1; b < P.length; b ++ ) {

			const B = P[ b ], yb = B.s.contact.y + HANDLE.R;
			const d = Math.hypot( ya - yb, A.s.contact.z - B.s.contact.z ) - A.spec.R - B.spec.R; // heads share the same x range
			if ( d < minHead ) {

				minHead = d;
				where = `${A.s.name} ${A.spec.weight} / ${B.s.name} ${B.spec.weight}`;

			}

		}

	}

	out.push( { name: 'default load: head clearances', pass: minHead >= 0.01 && minFloor >= 0.02, detail: `closest heads ${( minHead * 1000 ).toFixed( 1 )} mm (${where}), lowest head ${( minFloor * 1000 ).toFixed( 1 )} mm off the floor` } );
	return out;

}
