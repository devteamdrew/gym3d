// Functional trainer (dual adjustable pulley), in the style of a commercial dual adjustable pulley. Values are tagged SOURCE (published) or ESTIMATED.
//
// Two towers splayed 24.6 deg. Tower frame, in inches: s along the tower (rear post = 0, forward +),
// l across it (inboard +), y up.
//
// Cable, one per side, handle end first (parts list p.17), four strands on the stack = 4:1:
//   ball stop -> LP (3.5 in, lower swivel sheave; a rising line of pull lifts the cable off it) ->
//   U (4.5 in, upper swivel sheave) -> T (boom front) -> inside the boom -> R (over the stack) -> A (stack
//   sheave, inboard) -> F (fixed, yawed to bridge A and B) -> B (stack sheave) -> M -> C -> down inside
//   the front upright -> B1 -> B2 -> up to the tail lug behind the carriage.
// Raising the carriage shortens T-U by what B2-tail gains: the stack does not move. The swivel axis is the
// cable's own line down from T: turning the head does not change the length either. There is no
// counterweight on the real machine (parts list), so there is none here.
//
// Live, per side L / R: setCarriageHeightL/R( 2 top .. 21 bottom, the numbers on the column ),
// setPullL/R( 0..1 ), setPullDirectionL/R( deg, 0 = straight forward, + = inboard ), setPullPitchL/R( deg ),
// setSelectedPlateL/R( 1..20 ), setPullBoth( 0..1 ), setSide( 'L'|'R', { ... } ).
// root.userData.anchors.cableEnds: the attachment anchors.
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createSweptTubeGeometry, bentPath } from '../_shared/swept-tube.js';
import { sheavePitchRadius, senseFor, createRouteRig, setNodeAxis } from '../_shared/cable-system.js';
import { createWeightStack } from '../_shared/weight-stack.js';
import { I, V, X, Y, Z, cross, basis, at, onSurface, Bin, ovalPts, ovalTube, plate, roundedPoly, smoothLoop, circle, hull, dense, roundTube, rev, sheaveGeo, bolt, weld, fuse, plateNumbers } from './parts.js';
import meta from './meta.json';

const D2R = Math.PI / 180;

/** Real-world layout, INCHES unless a name ends in M (metres). Provenance per value on each value. */
export const DIM = ( () => {

	const cableM = 0.0055;
	const r45 = sheavePitchRadius( { od: 4.5 * I, cableDiameter: cableM } ) / I, r35 = sheavePitchRadius( { od: 3.5 * I, cableDiameter: cableM } ) / I;
	const sS = 12.15; // stack centre along the tower
	return {
		beta: 24.6 * D2R, X0: 11.74, zMid: 19.28,
		cableM, r45, r35,
		tube: { w: 2.245, h: 1.25 }, // half sizes of the 2.5 x 4.49 in oval
		sF: 24.29, yBoom: 90.9, boomEnd: 39.6, bend: 7,
		T: [ 36.1, 1.1, 87.8 ], R: [ sS, 1.1, 88.1 ], M: [ sS + 2 * r45, 0, 83.46 ], C: [ 21.7, 0, 85.64 ],
		F: [ sS, 0.55, 74.8 ], A: [ sS, 1.1, 34.1 ], B: [ sS, 0, 34.1 ], B1: [ 26.32, 0, 6.35 ], B2: [ 29.26, 0, 2.85 ],
		xUp: 78.7, xLow: 4.75,
		column: { s: 35.1, w: 1.5, h: 0.875, y0: 0.4, y1: 84.4 },
		holes: { count: 20, first: 5.9, pitch: 3.75, r: 0.25 },
		stack: { s: sS, l: 0.55, bottom: 7.5, plates: 20, fitting: 4.0 },
		rails: [ 57.45, 18.9 ],
		chin: { y: 90.5, z: 30.6, x: 23.9 },
		lp: [ 2.5, 0 ], up: [ r45, 4.2 ], // swivel sheaves: forward of the axis, above the pin height
		rest: [ 4.15, - 1.1 ], // cable end at rest, same frame
		tailDrop: 1.0,
		travelM: 1.2, swivel: 90, pitchRange: [ - 60, 60 ], maxLiftM: 0.85,
	};

} )();

export const DEFAULTS = {
	carriageHeightL: 4, carriageHeightR: 4, pullL: 0, pullR: 0, pullBoth: 0,
	pullDirectionL: 25, pullDirectionR: 25, pullPitchL: - 15, pullPitchR: - 15,
	selectedPlateL: 6, selectedPlateR: 6, units: 'lb', accessories: true, wear: 0.08,
};

const clampHole = ( n ) => THREE.MathUtils.clamp( Math.round( Number( n ) || 2 ), 2, DIM.holes.count + 1 );
/** Height (m) of column position n (2 = top .. 21 = bottom). */
export const carriageY = ( n ) => heightAt( clampHole( n ) );
const heightAt = ( n ) => ( DIM.holes.first + ( DIM.holes.count + 1 - n ) * DIM.holes.pitch ) * I; // n may lie between two holes
/** Load at the handle with the pin in plate n, as printed on the stack. */
export const plateLoad = ( n, units = 'lb' ) => ( units === 'kg' ? 1.25 + 2.5 * ( n - 1 ) : 2.5 + 5 * ( n - 1 ) );

// outline of a swivel head side plate: x forward of the swivel axis, y above the pin height (inches)
const HEAD = [ [ 0.86, 6.1 ], [ 0.4, 5.7 ], [ 0.2, 4.7 ], [ 0.27, 3.45 ], [ 0.5, 2.8 ], [ 1.05, 2.1 ], [ 1.1, 1.36 ], [ 0.3, 1.3 ], [ 0.28, - 1.28 ], [ 1.3, - 1.34 ], [ 1.8, - 1.8 ], [ 2.86, - 1.97 ], [ 3.94, - 1.62 ], [ 5.17, - 0.9 ], [ 5.94, 0.5 ], [ 6.36, 2.0 ], [ 6.4, 3.2 ], [ 6.15, 4.4 ], [ 5.5, 5.5 ], [ 4.55, 6.05 ], [ 3.3, 6.35 ], [ 2.1, 6.43 ] ];
const inch = ( pts ) => pts.map( ( p ) => p.map( ( v ) => v * I ) );

/**
 * @param {object} [options]  carriageHeightL/R 2..21, pullL/R 0..1, pullBoth, pullDirectionL/R -90..90,
 *   pullPitchL/R -60..60, selectedPlateL/R 1..20, units 'lb' | 'kg', accessories (rail accessories), wear, finish
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	if ( options.pullBoth !== undefined ) for ( const k of [ 'pullL', 'pullR' ] ) if ( options[ k ] === undefined ) o[ k ] = o.pullBoth;
	const D = DIM, units = o.units === 'kg' ? 'kg' : 'lb', accessories = ! ( o.accessories === false || o.accessories === 'false' );
	const cb = Math.cos( D.beta ), sb = Math.sin( D.beta );

	const root = new THREE.Group();
	root.name = 'functional-trainer';
	root.userData.options = { ...o, units, accessories };
	const body = new THREE.Group();
	body.name = 'functional trainer body';
	body.position.z = - D.zMid * I; // footprint centred on the origin
	root.add( body );

	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.36, wear: o.wear } } ],
		zinc: [ 'hardware', { seed: 4 } ],
		chrome: [ 'metal', { seed: 2 } ],
		black: [ 'plastic', { seed: 6, params: { roughness: 0.46 } } ],
		rubber: [ 'rubber', { seed: 5 } ],
		sheave: [ 'sheaves', { seed: 3, params: { roughness: 0.4 } }, { cableIgnore: true } ],
		grip: [ 'grips', { seed: 12, params: { roughness: 0.7 } } ],
		shroud: [ 'shroud', { seed: 16, params: { roughness: 0.42 } } ],
		placard: [ 'placard', { seed: 18, params: { roughness: 0.5 } } ],
	};
	const fixed = new Bin(); // everything that never moves
	const W = D.tube.w * I, H = D.tube.h * I;
	const sides = {};

	const sheave = ( bin, c, axis, od = 4.5 ) => bin.add( 'sheave', sheaveGeo( od * I, 1 * I, sheavePitchRadius( { od: od * I, cableDiameter: D.cableM } ), D.cableM ), onSurface( c, axis ) );

	// =======================================================================================
	// one tower (sg = -1 left, +1 right), its carriage, route, stack and handle
	// =======================================================================================
	function buildSide( key, sg ) {

		const P = ( s, l, y ) => V( sg * ( D.X0 + s * sb - l * cb ) * I, y * I, ( s * cb + l * sb ) * I );
		const S = V( sg * sb, 0, cb ), Lv = V( - sg * cb, 0, sb ), In = V( - sg, 0, 0 );
		const side = { key, sg };
		const g = new THREE.Group();
		g.name = `${key === 'L' ? 'left' : 'right'} tower`;
		body.add( g );
		const tube = ( spec, k = 'frame' ) => fixed.add( k, ovalTube( { side: Lv, w: W, h: H, r: H, ...spec } ) );

		// ---- frame ----------------------------------------------------------------------
		{

			// rear post + bend + boom in one piece, sheave slots in the underside of the boom
			const path = bentPath( [ P( 0, 0, 0.6 ), P( 0, 0, D.yBoom ), P( D.boomEnd, 0, D.yBoom ) ], D.bend * I, 18 );
			const bendEnd = path[ path.length - 2 ], dBend = path.slice( 0, - 1 ).reduce( ( a, p, i, l ) => a + ( i ? p.distanceTo( l[ i - 1 ] ) : 0 ), 0 );
			const sBend = bendEnd.clone().sub( P( 0, 0, D.yBoom ) ).dot( S ) / I;
			const along = ( s ) => dBend + ( s - sBend ) * I;
			const slot = ( s ) => ( { d: [ along( s - 2.45 ), along( s + 2.45 ) ], dir: V( 0, - 1, 0 ), a: [ 0.3 * I, 1.9 * I ] } );
			tube( { path, wall: 0.002, open: [ slot( D.R[ 0 ] ), slot( D.T[ 0 ] ) ] } );
			// front upright: slots for C (rear wall) and B1 (front wall)
			const yTop = D.yBoom - D.tube.h;
			tube( { path: [ P( D.sF, 0, 0.6 ), P( D.sF, 0, yTop + 0.02 ) ], open: [
				{ d: [ ( 83.55 - 0.6 ) * I, ( 87.75 - 0.6 ) * I ], dir: S.clone().negate(), a: [ - 1.04 * I, 1.04 * I ] },
				{ d: [ ( 3.4 - 0.6 ) * I, ( 8.65 - 0.6 ) * I ], dir: S, a: [ - 0.56 * I, 0.56 * I ] },
			] } );
			weld( fixed, 'frame', { origin: P( D.sF, 0, yTop ), dir: Y, side: Lv, width: 2 * W, depth: 2 * H, radius: H } );
			// cross tubes; the upper one lets two cable strands through
			const cw = 1.75 * I, ch = 1.58 * I;
			const hole = ( s, l ) => [ 1, - 1 ].map( ( f ) => ( { d: [ ( s - 1.5 ) * I, ( s - 0.7 ) * I ], dir: V( 0, f, 0 ), a: [ ( l - 0.35 ) * I, ( l + 0.35 ) * I ] } ) );
			for ( const [ y, open ] of [ [ D.xUp, [ ...hole( D.stack.s - D.r45, 1.1 ), ...hole( D.stack.s + D.r45, 0 ) ] ], [ D.xLow, [] ] ] ) {

				fixed.add( 'frame', ovalTube( { path: [ P( 1.1, 0, y ), P( D.sF - 1.1, 0, y ) ], side: Lv, w: cw, h: ch, r: 1.15 * I, open } ) );
				for ( const s of [ 1.13, D.sF - 1.13 ] ) weld( fixed, 'frame', { origin: P( s, 0, y ), dir: S, side: Lv, width: 2 * cw, depth: 2 * ch, radius: 1.15 * I } );

			}

			// grommets round the four cable holes
			for ( const [ s, l ] of [ [ D.stack.s - D.r45, 1.1 ], [ D.stack.s + D.r45, 0 ] ] ) for ( const f of [ - 1, 1 ] ) {

				const b = l > 0.6 ? 1.58 - 1.15 + Math.sqrt( 1.15 ** 2 - ( l - 0.6 ) ** 2 ) : 1.58;
				fixed.add( 'black', rev( [ [ 0.0062, - 0.004 ], [ 0.0125, - 0.004 ], [ 0.0125, 0.0015 ], [ 0.0112, 0.003 ], [ 0.0062, 0.003 ] ], 24, true ), onSurface( P( s, l, D.xUp + f * b ), V( 0, f, 0 ) ) );

			}

			// boom end cap, feet
			const cap = ovalPts( W + 0.1 * I, H + 0.1 * I, H + 0.08 * I, 10 );
			plate( fixed, 'black', cap, P( D.boomEnd - 0.5, 0, D.yBoom ), Lv, Y, S, 2.5 * I, { bevel: 0.5 * I, bevelSegments: 6 } );
			for ( const s of [ 0, D.sF ] ) {

				plate( fixed, 'black', ovalPts( 3.5 * I, 2.35 * I, 2.3 * I, 12 ), P( s, 0, 0.25 ), Lv, S, Y, 1.85 * I, { bevel: 0.3 * I, bevelSegments: 5 } );
				plate( fixed, 'rubber', ovalPts( 3.3 * I, 2.15 * I, 2.1 * I, 10 ), P( s, 0, 0 ), Lv, S, Y, 0.27 * I );

			}

		}

		// ---- pulley clusters: steel brackets, light sheaves, black covers ------------------
		const ax = ( c ) => P( ...c );
		const cover = ( c, axis, n, up, flat, gap, R = 2.36 ) => {

			// disc cut flat against the boom; n = side (+-1)
			const pts = [], cut = flat < R, a0 = cut ? Math.asin( flat / R ) : Math.PI / 2;
			for ( let k = 0; k <= 32; k ++ ) {

				const a = Math.PI - a0 + ( k / 32 ) * ( Math.PI + 2 * a0 );
				pts.push( [ R * Math.cos( a ) * I, R * Math.sin( a ) * I ] );

			}

			if ( ! cut ) pts.pop();
			const u = cross( up, axis ), d = axis.clone().multiplyScalar( n );
			plate( fixed, 'black', pts, c.clone().addScaledVector( d, gap * I ), u, up, d, 0.24 * I, { bevel: 0.1 * I, bevelSegments: 2, holes: [ [ 0, 0, 0.46 * I ] ] } );
			fixed.add( 'black', rev( [ [ 1.55 * I, 0 ], [ 1.62 * I, 0.0012 ], [ 1.74 * I, 0.0012 ], [ 1.8 * I, 0 ] ].reverse(), 32 ), onSurface( c.clone().addScaledVector( d, ( gap + 0.24 ) * I - 0.0002 ), d ) );
			bolt( fixed, c.clone().addScaledVector( d, ( gap - 0.01 ) * I ), d, { s: 0.95 } );

		};

		const strap = ( c, axis, dir, len, cut ) => { // steel bracket plates from the axle to the frame, rim showing behind the cover

			const u = cross( axis, dir );
			for ( const n of [ - 1, 1 ] ) plate( fixed, 'plate', inch( hull( [ ...circle( 2.27, 28 ).filter( ( p ) => p[ 1 ] < cut ), [ 0.8, len ], [ - 0.8, len ] ] ) ), c.clone().addScaledVector( axis, n * 0.56 * I ), u, dir, axis.clone().multiplyScalar( n ), 0.18 * I );

		};

		const pin = ( bin, c, axis, half ) => bin.add( 'zinc', G.createChamferedCylinderGeometry( { radius: 0.0055, length: 2 * half * I, chamfer: 0, segments: 14 } ), onSurface( c, axis ) );
		for ( const [ c, dir, len, flat ] of [ [ D.T, Y, 1.95, 1.8 ], [ D.R, Y, 1.65, 1.5 ], [ D.M, V( 0, - 1, 0 ), 3.2, 9 ], [ D.C, S, 1.4, 9 ] ] ) {

			const p = ax( c );
			sheave( fixed, p, Lv );
			strap( p, Lv, dir, len, flat );
			pin( fixed, p, Lv, 0.72 );
			for ( const n of [ - 1, 1 ] ) cover( p, Lv, n, Y, flat, 0.75 );

		}

		// F: yawed bracket hanging from the upper cross tube, rubber stack bumper under it
		const e = S.clone().multiplyScalar( 2 * D.r45 ).addScaledVector( Lv, 1.1 ).normalize(), axF = cross( Y, e ).normalize();
		if ( axF.dot( Lv ) < 0 ) axF.negate();
		{

			const p = ax( D.F );
			sheave( fixed, p, axF );
			pin( fixed, p, axF, 0.7 );
			for ( const n of [ - 1, 1 ] ) {

				const d = axF.clone().multiplyScalar( n );
				plate( fixed, 'black', inch( roundedPoly( [ [ - 1.3, - 2.62, 0.5 ], [ 1.3, - 2.62, 0.5 ], [ 1.3, 2.55, 0 ], [ - 1.3, 2.55, 0 ] ] ) ), p.clone().addScaledVector( d, 0.56 * I ), e, Y, d, 0.18 * I );
				bolt( fixed, p.clone().addScaledVector( d, 0.74 * I ), d, { s: 0.9 } );

			}

			plate( fixed, 'black', inch( [ [ - 0.95, - 0.6 ], [ 0.95, - 0.6 ], [ 0.95, 0.6 ], [ - 0.95, 0.6 ] ] ), p.clone().addScaledVector( Y, - 2.62 * I ), e, axF, Y, 0.16 * I );
			fixed.add( 'rubber', rev( [ [ 0.0001, - 0.02 ], [ 0.015, - 0.02 ], [ 0.019, - 0.016 ], [ 0.019, - 0.003 ], [ 0.017, 0 ], [ 0.0001, 0 ] ], 28 ), at( p.x, p.y - 2.62 * I, p.z ) );

		}

		// ---- base housing, foot plate, column ---------------------------------------------
		{

			for ( const c of [ D.B1, D.B2 ] ) {

				sheave( fixed, ax( c ), Lv );
				pin( fixed, ax( c ), Lv, 0.72 );

			}

			const out = roundedPoly( [ [ 25.35, 2.5, 0 ], [ 26.6, 2.15, 0.3 ], [ 27.7, 0.42, 0.1 ], [ 32.3, 0.42, 0.15 ], [ 32.3, 4.5, 1.1 ], [ 30.0, 5.5, 1.6 ], [ 28.8, 8.95, 1.7 ], [ 25.35, 8.95, 0 ] ], 8 ).map( ( [ s, y ] ) => [ ( s - 25.35 ) * I, y * I ] );
			for ( const n of [ - 1, 1 ] ) {

				const d = Lv.clone().multiplyScalar( n );
				plate( fixed, 'plate', out, P( 25.35, n * 0.56, 0 ), S, Y, d, 0.19 * I, { bevel: 0.0016 } );
				for ( const c of [ D.B1, D.B2 ] ) bolt( fixed, P( c[ 0 ], n * 0.75, c[ 2 ] ), d );
				fixed.add( 'frame', roundTube( dense( [ P( 25.56, n * 0.78, 2.6 ), P( 25.56, n * 0.78, 8.85 ) ], 0.01 ), 0.0026, 6 ) );

			}

			// foot plate: along the tower, then round the column base (which is square to the machine)
			const c0 = P( D.column.s, 0, 0 ), flat = [];
			for ( const [ a, b ] of ovalPts( ( D.column.w + 0.45 ) * I, ( D.column.h + 0.45 ) * I, 1.2 * I, 8 ) ) {

				const q = c0.clone().addScaledVector( Z, a ).addScaledVector( X, b ).sub( P( 27.6, 0, 0 ) );
				flat.push( [ q.dot( S ), q.dot( Lv ) ] );

			}

			plate( fixed, 'plate', hull( [ ...inch( [ [ 0, - 0.95 ], [ 0, 0.95 ], [ 4.4, 0.95 ], [ 4.4, - 0.95 ] ] ), ...flat ] ), P( 27.6, 0, 0.02 ), S, Lv, Y, 0.38 * I, { bevel: 0.0014 } );
			fixed.add( 'frame', roundTube( dense( [ P( 27.75, 0.78, 0.42 ), P( 32.2, 0.78, 0.42 ) ], 0.01 ), 0.0026, 6 ) );

		}

		const col = P( D.column.s, 0, 0 ), colIn = D.column.h * I;
		{

			const c = D.column, len = ( c.y1 - c.y0 ) * I, y = ( v ) => ( v - c.y0 ) * I;
			const yA = D.holes.first - 1.2, yB = D.holes.first + 19 * D.holes.pitch + 1.6, hs = 0.55 * I, wall = 0.12 * I;
			const base = col.clone().setY( c.y0 * I );
			fixed.add( 'chrome', ovalTube( { path: [ base, base.clone().setY( c.y1 * I ) ], side: Z, w: c.w * I, h: colIn, r: 0.8 * I, seg: 14, wall, open: [ { d: [ y( yA ), y( yB ) ], dir: In, a: [ - hs, hs ] } ], step: 0.4 } ) );
			// the perforated strip of the inboard face, really drilled, with a dark liner behind it
			const holes = [];
			for ( let k = 0; k < D.holes.count; k ++ ) holes.push( [ 0, ( D.holes.first + k * D.holes.pitch - yA ) * I, D.holes.r * I ] );
			const face = col.clone().setY( yA * I ).addScaledVector( In, colIn - wall ), U = cross( Y, In );
			plate( fixed, 'chrome', [ [ - hs, 0 ], [ hs, 0 ], [ hs, ( yB - yA ) * I ], [ - hs, ( yB - yA ) * I ] ], face, U, Y, In, wall, { holes, bevel: 0 } );
			fixed.add( 'black', G.createBevelBoxGeometry( { width: 0.15 * I, height: len - 0.06, depth: 2.0 * I, radius: 0.0005 } ), at( col.x - In.x * 0.1 * I, c.y0 * I + len / 2, col.z ) );
			for ( let n = 2; n <= 20; n += 2 ) for ( const s of G.stencilTextShapes( String( n ), 0.42 * I, { weight: 1.2, spacing: 0.16 } ) ) {

				fixed.add( 'black', new THREE.ShapeGeometry( new THREE.Shape( s.outer ), 2 ), basis( col.clone().setY( carriageY( n ) + 0.72 * I ).addScaledVector( In, colIn + 0.00025 ), U, Y, In ) );

			}

			plate( fixed, 'black', ovalPts( ( c.w + 0.02 ) * I, ( c.h + 0.02 ) * I, 0.8 * I, 8 ), col.clone().setY( ( c.y1 - 0.05 ) * I ), Z, X, Y, 0.55 * I, { bevel: 0.22 * I, bevelSegments: 4 } );
			// cross bolts: one through X, one through Z, at both ends (concave spacers under the heads)
			for ( const [ yb, d, half ] of [ [ 1.2, In, c.h ], [ 2.84, Z, c.w ], [ 80.3, Z, c.w ] ] ) for ( const n of [ - 1, 1 ] ) {

				if ( d === Z && n < 0 ) continue;
				const dn = d.clone().multiplyScalar( n ), p = col.clone().setY( yb * I ).addScaledVector( dn, half * I );
				fixed.add( 'zinc', rev( [ [ 0.005, - 0.002 ], [ 0.0118, - 0.002 ], [ 0.0118, 0.0032 ], [ 0.0108, 0.0042 ], [ 0.005, 0.0042 ] ], 24, true ), onSurface( p, dn ) );
				bolt( fixed, p.clone().addScaledVector( dn, 0.0042 ), dn, { s: 0.9 } );

			}

			// stub from the front upright + clamp cheeks on the column top
			const yS = 82.3, st = 33.75;
			fixed.add( 'frame', ovalTube( { path: [ P( D.sF + 1.1, 0, yS ), P( st, 0, yS ) ], side: Lv, w: 0.78 * I, h: 1.32 * I, r: 0.7 * I } ) );
			weld( fixed, 'frame', { origin: P( D.sF + 1.2, 0, yS ), dir: S, side: Lv, width: 1.56 * I, depth: 2.64 * I, radius: 0.7 * I } );
			const back = col.clone().setY( yS * I ).addScaledVector( Z, - ( c.w + 0.26 ) * I );
			plate( fixed, 'plate', inch( [ [ - 1.12, - 1.5 ], [ 1.12, - 1.5 ], [ 1.12, 1.5 ], [ - 1.12, 1.5 ] ] ), back, X, Y, Z, 0.22 * I, { bevel: 0.0014 } );
			for ( const n of [ - 1, 1 ] ) {

				const d = X.clone().multiplyScalar( n ), p = col.clone().setY( yS * I ).addScaledVector( d, ( c.h + 0.02 ) * I );
				plate( fixed, 'plate', inch( roundedPoly( [ [ - c.w - 0.2, - 1.5, 0 ], [ 0.95, - 1.5, 0.6 ], [ 0.95, 1.5, 0.6 ], [ - c.w - 0.2, 1.5, 0 ] ] ) ), p, Z, Y, d, 0.2 * I, { bevel: 0.0014 } );
				bolt( fixed, p.clone().addScaledVector( d, 0.2 * I ), d );

			}

		}

		// ---- shroud, clips, placard, bar holder -------------------------------------------
		{

			const l0 = - 2.5, yb = 7.2, yt = 77.0;
			plate( fixed, 'shroud', inch( roundedPoly( [ [ - 10.6, 0, 0.5 ], [ 10.6, 0, 0.5 ], [ 10.6, yt - yb, 0.5 ], [ - 10.6, yt - yb, 0.5 ] ] ) ), P( D.stack.s, l0 - 0.13, yb ), S, Y, Lv, 0.13 * I );
			for ( const yc of [ 76.0, 53.2, 30.4, 8.6 ] ) for ( const [ s, d ] of [ [ 1.25, 1 ], [ D.sF - 1.25, - 1 ] ] ) {

				// moulded clip: strap across the post's inner face, tongue over the panel edge
				const sd = S.clone().multiplyScalar( d );
				plate( fixed, 'black', inch( roundedPoly( [ [ - 2.9, - 0.45, 0.3 ], [ 1.0, - 0.45, 0.42 ], [ 1.0, 0.45, 0.42 ], [ - 2.9, 0.45, 0.3 ] ] ) ), P( s, 0, yc ), Lv, Y, sd, 0.22 * I, { bevel: 0.0018 } );
				plate( fixed, 'black', inch( roundedPoly( [ [ 0, - 0.45, 0 ], [ 1.1, - 0.45, 0.4 ], [ 1.1, 0.45, 0.4 ], [ 0, 0.45, 0 ] ] ) ), P( s, l0 + 0.01, yc ), sd, Y, Lv, 0.2 * I, { bevel: 0.0014 } );
				bolt( fixed, P( s + d * 0.75, l0 + 0.21, yc ), Lv, { s: 0.6 } );
				bolt( fixed, P( s + d * 0.22, 0.55, yc ), sd, { s: 0.6 } );

			}

			// blank instruction placard on the front upright, blank notice plate low down
			const s0 = D.sF + 1.25;
			plate( fixed, 'plate', inch( roundedPoly( [ [ - 1.75, 0, 0.3 ], [ 1.75, 0, 0.3 ], [ 1.75, 11.6, 0.3 ], [ - 1.75, 11.6, 0.3 ] ] ) ), P( s0, 0.35, 27 ), Lv, Y, S, 0.16 * I, { bevel: 0.0016 } );
			plate( fixed, 'black', inch( [ [ - 1.55, 0 ], [ 1.55, 0 ], [ 1.55, 1.6 ], [ - 1.55, 1.6 ] ] ), P( s0 + 0.16, 0.35, 36.75 ), Lv, Y, S, 0.02 * I, { bevel: 0 } );
			for ( let r = 0; r < 3; r ++ ) for ( const c of [ - 1, 1 ] ) plate( fixed, 'placard', inch( roundedPoly( [ [ - 0.74, 0, 0.08 ], [ 0.74, 0, 0.08 ], [ 0.74, 2.95, 0.08 ], [ - 0.74, 2.95, 0.08 ] ], 3 ) ), P( s0 + 0.16, 0.35 + c * 0.78, 27.35 + r * 3.1 ), Lv, Y, S, 0.02 * I, { bevel: 0 } );
			plate( fixed, 'placard', inch( roundedPoly( [ [ - 0.72, 0, 0.1 ], [ 0.72, 0, 0.1 ], [ 0.72, 6.6, 0.1 ], [ - 0.72, 6.6, 0.1 ] ], 3 ) ), P( s0, 0.15, 10.2 ), Lv, Y, S, 0.02 * I, { bevel: 0 } );
			// moulded holder beside it, wrapped round the outboard edge of the upright
			for ( const [ l, w, s, t ] of [ [ - 2.1, 0.62, s0 - 0.25, 0.85 ], [ - 2.95, 0.42, s0 - 0.45, 0.95 ], [ - 3.65, 0.42, s0 - 0.8, 1.15 ] ] ) plate( fixed, 'black', inch( roundedPoly( [ [ - w, 0, 0.25 ], [ w, 0, 0.25 ], [ w, 11.1, 0.25 ], [ - w, 11.1, 0.25 ] ] ) ), P( s, l, 27.2 ), Lv, Y, S, t * I, { bevel: 0.1 * I, bevelSegments: 3 } );
			fixed.add( 'black', G.createBevelBoxGeometry( { width: 2.0 * I, height: 10.4 * I, depth: 0.5 * I, radius: 0.002 } ), basis( P( s0 - 0.3, - 2.9, 32.75 ), Lv, Y, cross( Lv, Y ) ) );

		}

		// ---- weight stack -----------------------------------------------------------------
		const K = D.stack;
		const stack = createWeightStack( {
			plates: Array.from( { length: K.plates }, ( _, i ) => ( i ? { lb: 5, kg: 2.5, length: 19.75 * I } : { lb: 2.5, kg: 1.25, length: 10.25 * I } ) ),
			depth: 4 * I, pitch: 1 * I, bottom: K.bottom * I, rodSpacing: 6 * I, rodDiameter: 0.75 * I, rodSpan: [ 6.3 * I, 77.3 * I ], fitting: K.fitting * I,
			units, lanyard: { z: - 0.03 }, seed: key === 'L' ? 0 : 40,
		} );
		stack.group.name = `${key} weight stack`;
		stack.group.position.copy( P( K.s, K.l, 0 ) );
		stack.group.rotation.y = Math.atan2( - Lv.z, Lv.x );
		g.add( stack.group );
		// the real plates carry white numbers printed straight on black, left of the hole on both towers: no label
		// plates, and our own numbers (the shared ones have no decimal point)
		for ( const k of [ 'label', 'poly', 'digit' ] ) {

			const i = stack.plateMeshes.findIndex( ( m ) => m.name.endsWith( `(${k})` ) );
			if ( i < 0 ) continue;
			const [ m ] = stack.plateMeshes.splice( i, 1 );
			m.removeFromParent();
			m.geometry.dispose();

		}

		const nums = plateNumbers( Array.from( { length: K.plates }, ( _, i ) => String( plateLoad( i + 1, units ) ) ), ( i ) => stack.plateY( i ), 2 * I + 0.0004 );
		stack.plateMeshes.push( nums );
		stack.group.add( nums );
		finishTag( nums, 'labels', { seed: 15, params: { roughness: 0.5 } } );
		finishTag( stack.plateMeshes.find( ( m ) => m.name.endsWith( '(stack)' ) ), 'stack', { seed: 11, params: { roughness: 0.66, wear: 0, peel: 0.2 } } );
		stack.setLift( 1e-6 ); // writes the new mesh in with the rest
		stack.setLift( 0 );
		side.stack = stack;
		// fixed rods and bumpers join the static bins
		for ( const m of stack.group.children.filter( ( c ) => c.isMesh && /^guide rods/.test( c.name ) ) ) {

			m.updateWorldMatrix( true, false );
			const g2 = m.geometry.clone().applyMatrix4( m.matrixWorld.clone().premultiply( body.matrixWorld.clone().invert() ) );
			fixed.add( /rod\)$/.test( m.name ) ? 'chrome' : 'rubber', g2 );
			m.removeFromParent();
			m.geometry.dispose();

		}

		// the double sheave on the stack: rides it
		const block = new THREE.Group();
		block.name = `${key} stack sheave block`;
		g.add( block );
		{

			const b = new Bin(), c = P( K.s, K.l, D.A[ 2 ] );
			for ( const n of [ D.A, D.B ] ) sheave( b, P( ...n ), Lv );
			const out = [];
			for ( let k = 0; k <= 24; k ++ ) out.push( [ 2.3 * Math.cos( k / 24 * Math.PI ), 2.3 * Math.sin( k / 24 * Math.PI ) ] );
			out.push( [ - 2.3, - 2.35 ], [ - 2.0, - 2.6 ], [ 2.0, - 2.6 ], [ 2.3, - 2.35 ] );
			for ( const n of [ - 1, 1 ] ) {

				const d = Lv.clone().multiplyScalar( n );
				plate( b, 'black', inch( out ), c.clone().addScaledVector( d, 1.11 * I ), S, Y, d, 0.18 * I, { bevel: 0.0016 } );
				bolt( b, c.clone().addScaledVector( d, 1.29 * I ), d );

			}

			plate( b, 'black', inch( [ [ - 1.9, - 1.12 ], [ 1.9, - 1.12 ], [ 1.9, 1.12 ], [ - 1.9, 1.12 ] ] ), P( K.s, K.l, 31.5 ), S, Lv, Y, 0.25 * I );
			block.add( ...b.meshes( `${key} stack sheave block`, tags ) );
			// the block rides with the lifted set: its cheeks and bolts share the stem's meshes
			stack.group.updateWorldMatrix( true, true );
			const inv = stack.lifted.matrixWorld.clone().invert().multiply( body.matrixWorld );
			for ( const [ k, j ] of [ [ 'poly', 'black' ], [ 'zinc', 'zinc' ] ] ) {

				const a = stack.lifted.children.find( ( m ) => m.name === `stack stem (${k})` ), c2 = block.children.find( ( m ) => m.name.endsWith( `(${j})` ) );
				c2.applyMatrix4( inv );
				stack.lifted.add( c2 );
				fuse( [ a, c2 ] ).userData.cableIgnore = false; // the cheeks must clear the cable

			}


		}

		// ---- carriage: origin = swivel axis at the pin height -------------------------------
		const A0 = P( D.T[ 0 ] + D.r45, D.T[ 1 ], 0 ); // the cable's line down from T
		const rel = col.clone().sub( A0 ), ci = rel.dot( In ) / I, cz = rel.z / I; // column centre from there
		const carriage = new THREE.Group(), housing = new THREE.Group();
		carriage.name = `${key} carriage`;
		housing.name = `${key} swivel head`;
		carriage.add( housing );
		g.add( carriage );
		const tailTop = P( D.B2[ 0 ] + D.r45, D.B2[ 1 ], 0 ).sub( A0 );
		{

			const b = new Bin();
			const C = ( i, y, z ) => V( In.x * ( ci + i ) * I, y * I, ( cz + z ) * I ); // from the column centre, i inboard
			const ring = hull( [ ...circle( 1.65, 40, 1.73, 1.8 ), ...circle( 1.65, 40, 1.73, - 1.75 ), ...circle( 1.0, 32, - 1.6, 0 ) ] );
			const zi = 1.71, zo = 1.9;
			for ( const n of [ - 1, 1 ] ) {

				const d = Z.clone().multiplyScalar( n );
				plate( b, 'plate', inch( ring ), C( 0, 0, n * zi ), In, Y, d, ( zo - zi ) * I, { bevel: 0.0016 } );
				for ( const [ i, y ] of [ [ 1.73, 2.02 ], [ 1.73, - 1.96 ], [ - 1.94, 0.05 ] ] ) bolt( b, C( i, y, n * zo ), d, { s: n > 0 ? 0.95 : 0.8 } );
				for ( const y of [ - 1.2, 1.2 ] ) bolt( b, C( - 1.35, y, n * zo ), d, { s: 0.6 } );

			}

			// wrap-round cover between the plates, open where the column passes
			const thick = 0.13, dn = dense( [ ...ring, ring[ 0 ] ].map( ( p ) => V( p[ 0 ], p[ 1 ] ) ), 0.12 ).slice( 0, - 1 ).map( ( p ) => [ p.x, p.y ] );
			for ( const test of [ ( p ) => p[ 0 ] > 1.2, ( p ) => p[ 0 ] < - 1.2 ] ) {

				const i0 = dn.findIndex( ( p, i ) => test( p ) && ! test( dn[ ( i + dn.length - 1 ) % dn.length ] ) );
				const arc = [];
				for ( let k = 0; k < dn.length && test( dn[ ( i0 + k ) % dn.length ] ); k ++ ) arc.push( dn[ ( i0 + k ) % dn.length ] );
				const inner = arc.map( ( p, k ) => {

					const q = arc[ Math.max( 0, k - 1 ) ], r = arc[ Math.min( arc.length - 1, k + 1 ) ], L = Math.hypot( r[ 0 ] - q[ 0 ], r[ 1 ] - q[ 1 ] );
					return [ p[ 0 ] - ( r[ 1 ] - q[ 1 ] ) / L * thick, p[ 1 ] + ( r[ 0 ] - q[ 0 ] ) / L * thick ];

				} );
				plate( b, 'frame', inch( [ ...arc, ...inner.reverse() ] ), C( 0, 0, - zi ), In, Y, Z, 2 * zi * I, { bevel: 0.0005, bevelSegments: 1 } );

			}

			// three rollers on axles along Z, concave faces hugging the column
			for ( const [ i, y, r ] of [ [ 1.73, 2.02, 1.73 - D.column.h - 0.01 ], [ 1.73, - 1.96, 1.73 - D.column.h - 0.01 ], [ - 1.94, 0.05, 1.94 - D.column.h - 0.01 ] ] ) {

				b.add( 'black', rev( inch( [ [ 0.2, - 1.62 ], [ r * 0.8, - 1.62 ], [ r * 0.98, - 1.5 ], [ r, - 1.1 ], [ r, 1.1 ], [ r * 0.98, 1.5 ], [ r * 0.8, 1.62 ], [ 0.2, 1.62 ] ] ), 32, true ), onSurface( C( i, y, 0 ), Z ) );
				b.add( 'zinc', G.createChamferedCylinderGeometry( { radius: 0.2 * I, length: 2 * zi * I, chamfer: 0, segments: 14 } ), onSurface( C( i, y, 0 ), Z ) );

			}

			// spring pull pin: plunger in the hole, ferrule on the cover, black tulip knob
			const pinM = onSurface( C( 0, 0, 0 ), In ), prof = ( k, pts ) => b.add( k, rev( inch( pts ), 28 ), pinM.clone() );
			prof( 'chrome', [ [ 0.0001, 0.66 ], [ 0.17, 0.66 ], [ 0.22, 0.76 ], [ 0.22, 3.3 ], [ 0.0001, 3.3 ] ] );
			prof( 'zinc', [ [ 0.0001, 3.2 ], [ 0.46, 3.2 ], [ 0.46, 3.72 ], [ 0.4, 3.8 ], [ 0.0001, 3.8 ] ] );
			prof( 'black', [ [ 0.0001, 3.86 ], [ 0.5, 3.86 ], [ 0.53, 3.9 ], [ 0.5, 4.3 ], [ 0.52, 4.8 ], [ 0.66, 5.2 ], [ 0.64, 5.28 ], [ 0.3, 5.38 ], [ 0.0001, 5.4 ] ] );
			// swivel bracket: pad on the front plate, two lugs, bearings, shaft
			const ai = - ci;
			plate( b, 'plate', inch( roundedPoly( [ [ - 0.72, - 1.95, 0.2 ], [ 0.72, - 1.95, 0.2 ], [ 0.72, 1.95, 0.2 ], [ - 0.72, 1.95, 0.2 ] ] ) ), C( ai, 0, zo ), In, Y, Z, 0.16 * I );
			const reach = - cz - zo - 0.1;
			for ( const n of [ - 1, 1 ] ) {

				plate( b, 'plate', inch( roundedPoly( [ [ - 0.66, 0, 0 ], [ 0.66, 0, 0 ], [ 0.66, reach + 0.66, 0.655 ], [ - 0.66, reach + 0.66, 0.655 ] ], 10 ) ), C( ai, n > 0 ? 1.4 : - 1.75, zo + 0.1 ), In, Z, Y, 0.35 * I, { bevel: 0.0016 } );
				b.add( 'zinc', rev( [ [ 0.0001, 0 ], [ 0.0115, 0 ], [ 0.0115, 0.001 ], [ 0.0085, 0.0018 ], [ 0.0085, 0.0045 ], [ 0.0075, 0.0055 ], [ 0.0001, 0.0055 ] ], 24 ), onSurface( V( 0, n * 1.75 * I, 0 ), V( 0, n, 0 ) ) );

			}

			b.add( 'chrome', G.createChamferedCylinderGeometry( { radius: 0.25 * I, length: 3.4 * I, chamfer: 0, segments: 20 } ), at( 0, 0, 0 ) );
			// tail lug: stub from the rear plate to a vertical barrel on the B2 strand
			const tz = tailTop.z / I - cz, ti = tailTop.dot( In ) / I - ci;
			b.add( 'plate', G.createBevelBoxGeometry( { width: 0.7 * I, height: 1.0 * I, depth: ( - tz - zo ) * I, radius: 0.002 } ), at( C( ti, 0, 0 ).x, 0.35 * I, C( 0, 0, ( tz - zo ) / 2 ).z ) );
			b.add( 'plate', rev( inch( [ [ 0.24, - 0.2 ], [ 0.43, - 0.2 ], [ 0.46, - 0.15 ], [ 0.46, 0.85 ], [ 0.43, 0.9 ], [ 0.24, 0.9 ] ] ), 28, true ), at( C( ti, 0, 0 ).x, 0, C( 0, 0, tz ).z ) );
			carriage.add( ...b.meshes( `${key} carriage`, tags ) );
			// threaded cable end in that barrel: part of the cable, so it is left out of the clearance check
			const t = new Bin(), tp = C( ti, 0, tz );
			t.add( 'zinc', rev( inch( [ [ 0.0001, - D.tailDrop ], [ 0.15, - D.tailDrop ], [ 0.19, - D.tailDrop + 0.06 ], [ 0.19, - 0.55 ], [ 0.23, - 0.5 ], [ 0.23, 1.15 ], [ 0.2, 1.2 ], [ 0.0001, 1.2 ] ] ), 20 ), at( tp.x, 0, tp.z ) );
			for ( const y of [ - 0.44, 0.9 ] ) t.add( 'zinc', G.createHexNutGeometry( { acrossFlats: 0.72 * I, height: 0.24 * I, boreRadius: 0.22 * I } ), at( tp.x, y * I, tp.z ) );
			carriage.add( ...t.meshes( `${key} cable terminal`, tags, { cableIgnore: true } ) );

			// swivel head, local frame: x = facing, y up, z = axle
			const h = new Bin(), out = smoothLoop( inch( HEAD ), 110 );
			for ( const n of [ - 1, 1 ] ) {

				const d = Z.clone().multiplyScalar( n );
				plate( h, 'plate', out, V( 0, 0, n * 0.56 * I ), X, Y, d, 0.19 * I, { bevel: 0.0018, bevelSegments: 3 } );
				for ( const c of [ D.up, D.lp ] ) bolt( h, V( c[ 0 ] * I, c[ 1 ] * I, n * 0.75 * I ), d );

			}

			for ( const [ c, od ] of [ [ D.up, 4.5 ], [ D.lp, 3.5 ] ] ) {

				const p = V( c[ 0 ] * I, c[ 1 ] * I, 0 );
				sheave( h, p, Z, od );
				pin( h, p, Z, 0.74 );

			}

			h.add( 'plate', rev( inch( [ [ 0.27, - 1.36 ], [ 0.58, - 1.36 ], [ 0.62, - 1.31 ], [ 0.62, 1.31 ], [ 0.58, 1.36 ], [ 0.27, 1.36 ] ] ), 32, true ) );
			housing.add( ...h.meshes( `${key} swivel head`, tags ) );

		}

		// ---- cable end: ball stop, carabiner, attachment ------------------------------------
		const stop = new THREE.Group(), hang = new THREE.Group(), attachment = new THREE.Group();
		stop.name = `${key} cable stop`;
		hang.name = `${key} carabiner`;
		attachment.name = `${key} attachment (D-handle)`;
		hang.add( attachment );
		g.add( stop, hang );
		const eyeDrop = 1.45 * I, clipDrop = 2.9 * I; // cable end -> eye, eye -> inside of the snap link's lower bow
		{

			const b = new Bin();
			b.add( 'rubber', rev( inch( [ [ 0.0001, - 1.2 ], [ 0.2, - 1.2 ], [ 0.42, - 1.03 ], [ 0.57, - 0.78 ], [ 0.6, - 0.58 ], [ 0.56, - 0.36 ], [ 0.42, - 0.15 ], [ 0.2, - 0.01 ], [ 0.0001, 0 ] ] ), 32 ) );
			b.add( 'chrome', rev( inch( [ [ 0.0001, - 1.3 ], [ 0.17, - 1.3 ], [ 0.17, - 1.18 ], [ 0.0001, - 1.18 ] ] ), 18 ) );
			b.add( 'chrome', new THREE.TorusGeometry( 0.2 * I, 0.075 * I, 8, 22 ), new THREE.Matrix4().makeRotationY( Math.PI / 2 ).setPosition( 0, - 1.42 * I, 0 ) );
			stop.add( ...b.meshes( `${key} cable stop`, tags, { cableIgnore: true } ) );
			// pear-shaped snap link in the local XY plane, hung through the eye
			const h = new Bin(), wire = 0.15;
			const pear = new THREE.CatmullRomCurve3( [ [ 0, 0.17 ], [ 0.28, 0.02 ], [ 0.36, - 0.35 ], [ 0.52, - 1.5 ], [ 0.6, - 2.35 ], [ 0.4, - 2.85 ], [ 0, - 3.05 ], [ - 0.4, - 2.85 ], [ - 0.6, - 2.35 ], [ - 0.52, - 1.5 ], [ - 0.36, - 0.35 ], [ - 0.28, 0.02 ] ].map( ( [ x, y ] ) => V( x * I, y * I, 0 ) ), true, 'centripetal' );
			h.add( 'chrome', new THREE.TubeGeometry( pear, 72, wire * I, 10, true ) );
			for ( const y of [ 0.4, 2.0 ] ) h.add( 'chrome', G.createChamferedCylinderGeometry( { radius: 0.18 * I, length: 0.22 * I, chamfer: 0.0006, segments: 14 } ), onSurface( V( - ( 0.31 + y * 0.137 ) * I, - y * I, 0 ), V( - 0.137, - 1, 0 ) ) );
			hang.add( ...h.meshes( `${key} carabiner`, tags, { cableIgnore: true, handlePart: true } ) );
			// D-handle: ring, sewn webbing, moulded grip along local X. Origin = clip eye.
			const a = new Bin(), yG = - 9.6, half = 2.75;
			a.add( 'chrome', new THREE.TubeGeometry( new THREE.CatmullRomCurve3( [ [ 0, 0.12 ], [ 0.42, - 0.12 ], [ 0.52, - 0.6 ], [ 0.45, - 0.86 ], [ 0, - 0.9 ], [ - 0.45, - 0.86 ], [ - 0.52, - 0.6 ], [ - 0.42, - 0.12 ] ].map( ( [ z, y ] ) => V( 0, y * I, z * I ) ), true, 'centripetal' ), 44, 0.12 * I, 8, true ) );
			a.add( 'grip', G.createBevelBoxGeometry( { width: 0.3 * I, height: 1.15 * I, depth: 0.82 * I, radius: 0.001 } ), at( 0, - 1.4 * I, 0 ) );
			for ( const n of [ - 1, 1 ] ) {

				const pts = [ V( n * 0.08 * I, - 1.2 * I, 0 ), V( n * 0.14 * I, - 1.95 * I, 0 ), V( n * ( half + 0.02 ) * I, ( yG + 1.1 ) * I, 0 ), V( n * ( half + 0.3 ) * I, yG * I, 0 ), V( n * ( half - 0.3 ) * I, ( yG - 0.02 ) * I, 0 ) ];
				a.add( 'grip', createSweptTubeGeometry( { points: dense( bentPath( pts, 0.25 * I, 6 ), 0.012 ), width: 0.95 * I, depth: 0.085 * I, radius: 0.0008, cornerSegments: 2, side: Z, capStart: true, capEnd: true } ) );

			}

			a.add( 'grip', rev( inch( [ [ 0.0001, - 2.62 ], [ 0.6, - 2.62 ], [ 0.88, - 2.56 ], [ 0.9, - 2.44 ], [ 0.7, - 2.36 ], [ 0.6, - 2.2 ], [ 0.56, - 1.75 ], [ 0.63, - 0.9 ], [ 0.67, 0 ], [ 0.63, 0.9 ], [ 0.56, 1.75 ], [ 0.6, 2.2 ], [ 0.7, 2.36 ], [ 0.9, 2.44 ], [ 0.88, 2.56 ], [ 0.6, 2.62 ], [ 0.0001, 2.62 ] ] ), 32 ), onSurface( V( 0, yG * I, 0 ), X ) );
			attachment.position.y = - clipDrop;
			attachment.add( ...a.meshes( `${key} D-handle`, tags, { cableIgnore: true, handlePart: true } ) );
			attachment.userData.attach = { gripCentre: V( 0, yG * I, 0 ), gripAxis: X.clone(), gripRadius: 0.9 * I, span: 2 * half * I };
			const sk = side.handleSkeleton = []; // centre line + radius, attachment-local
			for ( let k = 0; k <= 8; k ++ ) sk.push( { p: V( ( k / 4 - 1 ) * 2.55 * I, yG * I, 0 ), r: 0.7 * I } );
			for ( const n of [ - 1, 1 ] ) for ( let k = 0; k <= 8; k ++ ) sk.push( { p: V( n * ( 0.1 + k / 8 * half ) * I, ( - 1.4 + k / 8 * ( yG + 1.4 ) ) * I, 0 ), r: 0.3 * I } );

		}

		// ---- route + rig --------------------------------------------------------------------
		const r45 = D.r45 * I, r35 = D.r35 * I, y0 = carriageY( 21 );
		const pulley = ( name, c, r, extra = {} ) => ( { type: 'pulley', name: `${key} ${name}`, centre: P( ...c ), axis: Lv.clone(), radius: r, ...extra } );
		const nH = { type: 'anchor', name: `${key} handle end`, point: V(), moves: 'handle' };
		const nL = { type: 'pulley', name: `${key} swivel lower`, centre: V(), axis: Z.clone(), radius: r35, moves: 'carriage' };
		const nU = { type: 'pulley', name: `${key} swivel upper`, centre: V(), axis: Z.clone(), radius: r45, moves: 'carriage' };
		const nT = pulley( 'T', D.T, r45 ), nR = pulley( 'R', D.R, r45 ), nA = pulley( 'A', D.A, r45, { moves: 'stack' } );
		const nF = pulley( 'F', D.F, r45, { axis: axF.clone() } ), nB = pulley( 'B', D.B, r45, { moves: 'stack' } );
		const nM = pulley( 'M', D.M, r45 ), nC = pulley( 'C', D.C, r45 ), n1 = pulley( 'B1', D.B1, r45 ), n2 = pulley( 'B2', D.B2, r45 );
		const nE = { type: 'anchor', name: `${key} carriage tail`, point: A0.clone().add( tailTop ).setY( y0 - D.tailDrop * I ), moves: 'carriage' };
		const back = S.clone().negate(), dn = V( 0, - 1, 0 );
		for ( const [ n, dir, travel ] of [ [ nT, S, Y ], [ nR, Y, back ], [ nA, dn, S ], [ nF, Y, back ], [ nB, dn, S ], [ nM, back, Y ], [ nC, Y, S ], [ n1, back, dn ], [ n2, dn, S ] ] ) n.sense = senseFor( n.centre, n.axis, n.centre.clone().add( dir ), travel );
		const tail = [ nU, nT, nR, nA, nF, nB, nM, nC, n1, n2, nE ];

		const facing = ( deg ) => {

			const a = THREE.MathUtils.clamp( deg, - D.swivel, D.swivel ) * D2R;
			return V( In.x * Math.sin( a ), 0, Math.cos( a ) );

		};

		const axis0 = A0.clone().setY( y0 );
		const place = ( f ) => {

			const a = cross( f, Y );
			for ( const [ n, c ] of [ [ nL, D.lp ], [ nU, D.up ] ] ) {

				n.centre.copy( axis0 ).addScaledVector( f, c[ 0 ] * I ).addScaledVector( Y, c[ 1 ] * I );
				setNodeAxis( n, a );

			}

			nU.sense = senseFor( nU.centre, nU.axis, nU.centre.clone().addScaledVector( f, - 1 ), Y );
			nL.sense = - nU.sense;
			nH.point.copy( axis0 ).addScaledVector( f, D.rest[ 0 ] * I ).addScaledVector( Y, D.rest[ 1 ] * I );
			return a;

		};

		place( facing( 0 ) );
		const rigOpt = { ratio: 4, maxLift: D.maxLiftM };
		const rig = createRouteRig( { nodes: [ nH, nL, ...tail ], ...rigOpt, cable: { radius: D.cableM / 2, radialSegments: 8, arcSegments: 16, reference: Lv, bounds: new THREE.Sphere( P( 22, 0, 46 ), 2.4 ) } } );
		// a rising line of pull clears the lower sheave. Same cable, so the second rig gets the first one's
		// length: its rest handle is slid forward until the lengths agree.
		const free = ( () => {

			const f = facing( 0 ), nodes = [ nH, ...tail ];
			const probe = createRouteRig( { nodes, ...rigOpt, cable: false } );
			let lo = 0, hi = 1;
			for ( let k = 0; k < 60; k ++ ) {

				const m = ( lo + hi ) / 2;
				if ( probe.lengthAt( { handle: f.clone().multiplyScalar( m ) }, 0 ).length < rig.restLength ) lo = m;
				else hi = m;

			}

			return createRouteRig( { nodes, ...rigOpt, cable: false, restOffsets: { handle: f.clone().multiplyScalar( hi ) } } );

		} )();
		finishTag( rig.cable.mesh, 'cable', { seed: 1, params: { radius: D.cableM / 2 } } );
		rig.cable.mesh.name = `${key} cable`;
		g.add( rig.cable.mesh );
		Object.assign( side, { rig, rigFree: free } );

		/** Solve the route for these offsets, dropping the lower swivel sheave when the cable lifts off it. */
		side.solve = ( off ) => {

			const a = rig.solve( off );
			if ( a.path.contacts[ 0 ].wrapDeg < 250 ) return a;
			const s = free.solve( off ), first = s.path.pieces[ 0 ];
			// zero-length arc at the point nearest the sheave keeps the cable mesh's ring count
			const c = nL.centre.clone().add( off.carriage ?? V() ), t = THREE.MathUtils.clamp( c.clone().sub( first.a ).dot( first.dir ), 0.001, first.length - 0.001 );
			const m = first.a.clone().addScaledVector( first.dir, t ), u0 = m.clone().sub( c ), rad = u0.length();
			const pieces = [ { ...first, b: m, length: t }, { type: 'arc', name: nL.name, centre: c, axis: nL.axis.clone(), radius: rad, u0: u0.divideScalar( rad ), angle: 0, sense: nL.sense, length: 0 }, { ...first, a: m, length: first.length - t }, ...s.path.pieces.slice( 1 ) ];
			return { ...s, path: { ...s.path, pieces }, lowerFree: true };

		};

		const st = { hole: 4, pull: 0, yaw: 25, pitch: - 15, plate: 6, lift: 0, travel: 0 };
		side.state = st;
		const end = side.cableEnd = {
			name: key === 'L' ? 'left' : 'right', kind: 'cable', host: root, follow: hang, slot: attachment, node: nH, rig,
			point: V(), dir: V( 0, - 1, 0 ), pull: V(), eyeDrop, clipDrop, restHang: 'gravity', floorY: 0, swivelAxis: V(),
		};
		const off = { handle: V(), carriage: V() }, reachM = 0.31, down = V( 0, - 1, 0 );
		const hd = V(), q = new THREE.Matrix4();

		function apply() {

			const f = facing( st.yaw ), a = place( f );
			const y = heightAt( st.hole ), dy = y - y0, p = THREE.MathUtils.clamp( st.pitch, ...D.pitchRange ) * D2R;
			const d = f.clone().multiplyScalar( Math.cos( p ) ).addScaledVector( Y, Math.sin( p ) );
			// the hand stops at the floor, under the chin-up grips, and on its own side of the machine
			const h = nH.point.clone().setY( nH.point.y + dy );
			let t = st.pull * D.travelM;
			const limit = ( gap, v ) => {

				if ( v > 1e-6 ) t = Math.min( t, Math.max( 0, gap / v - reachM ) );

			};

			limit( h.y - 0.06, - d.y );
			limit( 2.18 - h.y, d.y );
			limit( Math.abs( h.x ) - 0.1, d.dot( In ) );
			st.travel = t;
			off.carriage.set( 0, dy, 0 );
			off.handle.set( 0, dy, 0 ).addScaledVector( d, t );
			let s = side.solve( off );
			if ( s.lift < - 1e-7 ) {

				// a rising pull would first slacken the cable (the end hangs below the head) and the stack cannot sink
				// below rest: the hand swings the handle forward round the head until the cable is taut
				const h0 = off.handle.clone();
				let lo = 0, hi = 0.1;
				for ( let k = 0; k < 22; k ++ ) {

					const m = ( lo + hi ) / 2;
					off.handle.copy( h0 ).addScaledVector( f, m );
					s = side.solve( off );
					if ( s.lift < 0 ) lo = m;
					else hi = m;

				}

				off.handle.copy( h0 ).addScaledVector( f, hi );
				s = side.solve( off );

			}

			rig.cable.setPath( s.path );
			rig.state = s;
			st.lift = s.lift;
			st.lowerFree = !! s.lowerFree;
			stack.setLift( s.lift );
			block.position.y = s.lift;
			carriage.position.copy( A0 ).setY( y );
			housing.rotation.y = Math.atan2( - f.z, f.x );
			const first = s.path.pieces[ 0 ], dir = first.a.clone().sub( first.b ).normalize();
			stop.position.copy( first.a );
			stop.quaternion.setFromUnitVectors( down, dir );
			const eye = first.a.clone().addScaledVector( dir, eyeDrop );
			hd.copy( down ).lerp( dir, THREE.MathUtils.smoothstep( t, 0, 0.06 ) ).normalize();
			if ( eye.y + hd.y * 0.318 < 0.024 ) { // the grip lies on the floor

				const c = THREE.MathUtils.clamp( ( eye.y - 0.024 ) / 0.318, - 1, 1 );
				hd.copy( down ).multiplyScalar( c ).addScaledVector( f, Math.sqrt( 1 - c * c ) );

			}

			const yA = hd.clone().negate(), xA = a.clone().addScaledVector( yA, - a.dot( yA ) ).normalize();
			hang.position.copy( eye );
			hang.quaternion.setFromRotationMatrix( q.makeBasis( xA, yA, cross( xA, yA ) ) );
			// attachment anchor, asset space, in place
			end.point.copy( first.a ).add( body.position );
			end.dir.copy( hd );
			end.pull.copy( d );
			end.swivelAxis.copy( a );
			return s;

		}

		side.set = ( v = {} ) => {

			const num = ( x, d ) => ( Number.isFinite( Number( x ) ) ? Number( x ) : d );
			if ( v.carriageHeight !== undefined ) st.hole = clampHole( v.carriageHeight );
			if ( v.slide !== undefined ) st.hole = THREE.MathUtils.clamp( num( v.slide, 2 ), 2, D.holes.count + 1 );
			if ( v.pull !== undefined ) st.pull = THREE.MathUtils.clamp( num( v.pull, 0 ), 0, 1 );
			if ( v.pullDirection !== undefined ) st.yaw = THREE.MathUtils.clamp( num( v.pullDirection, 0 ), - D.swivel, D.swivel );
			if ( v.pullPitch !== undefined ) st.pitch = THREE.MathUtils.clamp( num( v.pullPitch, 0 ), ...D.pitchRange );
			if ( v.selectedPlate !== undefined ) st.plate = stack.setSelected( v.selectedPlate );
			const s = apply();
			return { ...st, length: s.length, load: plateLoad( st.plate, units ) };

		};

		side.groups = { sideGroup: g, carriage, housing, block, stop, hang, attachment, lifted: stack.lifted, pinGroup: stack.pin };
		side.carriageY = carriageY;
		side.pinWorld = () => {

			// plunger axis and the column hole it should sit in, on the inboard face
			const face = col.clone().addScaledVector( In, colIn );
			return { pin: V( In.x * ( ci + D.column.h ) * I, 0, cz * I ).applyMatrix4( carriage.matrixWorld ), hole: body.localToWorld( face.setY( carriageY( st.hole ) ) ) };

		};

		side.handleWorld = () => side.handleSkeleton.map( ( k ) => ( { p: k.p.clone().applyMatrix4( attachment.matrixWorld ), r: k.r } ) );
		sides[ key ] = side;

	}

	buildSide( 'L', - 1 );
	buildSide( 'R', 1 );

	// =======================================================================================
	// chin-up bar, accessory rails
	// =======================================================================================
	const hooks = [];
	{

		const c = D.chin;
		const bar = ovalTube( { path: [ V( - c.x * I, c.y * I, c.z * I ), V( c.x * I, c.y * I, c.z * I ) ], side: Z, w: 1.3 * I, h: 0.95 * I, r: 0.94 * I, step: 0.2 } );
		// ends mitred along the booms (l = 1.5): flush under the saddle plates, clear of the cable inside the boom
		for ( let i = 0, q = bar.attributes.position; i < q.count; i ++ ) if ( Math.abs( q.getX( i ) ) > ( c.x - 0.01 ) * I ) {

			const st = ( q.getZ( i ) / I - 1.5 * sb ) / cb;
			q.setX( i, Math.sign( q.getX( i ) ) * ( D.X0 + st * sb - 1.5 * cb ) * I );

		}

		fixed.add( 'frame', bar );
		// chrome cap: rolled rim, then a shallow dome tangent to it. Mirror finish: a coarse profile reads as facets
		const tipPts = [ [ 0.0001, - 0.1 ], [ 0.7, - 0.1 ], [ 0.7, 0.74 ] ], rim = 1.459, dome = ( 0.54 + 0.16 * Math.cos( rim ) ) / Math.cos( rim );
		for ( let k = 0; k <= 7; k ++ ) tipPts.push( [ 0.54 + 0.16 * Math.cos( rim * k / 7 ), 0.7598 + 0.16 * Math.sin( rim * k / 7 ) ] );
		for ( let k = 1; k <= 4; k ++ ) {

			const a = rim + ( Math.PI / 2 - rim ) * k / 4;
			tipPts.push( [ Math.max( 0.0001, dome * Math.cos( a ) ), 0.95 - dome * ( 1 - Math.sin( a ) ) ] );

		}

		const tip = ( p, dir ) => fixed.add( 'chrome', rev( inch( tipPts ), 40 ), onSurface( p, dir ) );
		const grips = [ // foot on the bar, elbow, tip
			{ pts: [ [ 20.2, 90.6, 31.0 ], [ 20.45, 91.7, 36.0 ], [ 10.95, 92.85, 40.6 ] ] },
			{ pts: [ [ 4.66, 90.6, 31.0 ], [ 4.8, 92.1, 36.4 ], [ 9.15, 93.4, 39.3 ] ] },
			{ pts: [ [ 15.2, 91.75, 30.6 ], [ 15.2, 86.4, 30.6 ], [ 10.95, 88.6, 38.7 ] ], j: true },
		];
		for ( const sg of [ - 1, 1 ] ) {

			for ( const gr of grips ) {

				const pts = gr.pts.map( ( [ x, y, z ] ) => V( sg * x * I, y * I, z * I ) );
				const path = dense( bentPath( pts, 1.55 * I, 10 ), 0.03 );
				fixed.add( 'frame', roundTube( path, 0.55 * I, 18 ) );
				// rubber sleeve: the whole forward arm, or only the straight leg of a J grip
				const sl = path.slice( path.findIndex( ( p ) => ( gr.j ? p.distanceTo( pts[ 2 ] ) < 7.0 * I : p.distanceTo( pts[ 0 ] ) > 0.8 * I ) ) );
				fixed.add( 'grip', roundTube( sl, 0.67 * I, 22 ) );
				const dir = sl[ 0 ].clone().sub( sl[ 1 ] ).normalize(), end = path[ path.length - 1 ].clone().sub( path[ path.length - 2 ] ).normalize();
				if ( gr.j ) fixed.add( 'chrome', rev( inch( [ [ 0.5, - 0.02 ], [ 0.72, - 0.02 ], [ 0.72, 0.3 ], [ 0.5, 0.32 ] ] ), 26, true ), onSurface( sl[ 0 ], dir ) );
				else fixed.add( 'grip', rev( inch( [ [ 0.5, - 0.02 ], [ 0.67, - 0.02 ], [ 0.66, 0.06 ], [ 0.5, 0.1 ] ] ), 22, true ), onSurface( sl[ 0 ], dir ) );
				tip( pts[ 2 ], end );
				if ( gr.j ) fixed.add( 'frame', rev( inch( [ [ 0.0001, - 0.1 ], [ 0.58, - 0.1 ], [ 0.58, 0.02 ], [ 0.52, 0.08 ], [ 0.0001, 0.1 ] ] ), 22 ), onSurface( pts[ 0 ], Y ) );
				else fixed.add( 'zinc', rev( inch( [ [ 0.0001, 0 ], [ 0.4, 0 ], [ 0.4, 0.14 ], [ 0.3, 0.22 ], [ 0.0001, 0.24 ] ] ), 20 ), onSurface( V( pts[ 0 ].x, ( c.y - 0.95 ) * I, c.z * I ), V( 0, - 1, 0 ) ) );

			}

			// saddles: plates wrapped on the rounded inboard edge of the boom (chin bar) and rear post (rails)
			const S = V( sg * sb, 0, cb ), Lv = V( - sg * cb, 0, sb );
			const P = ( s, l, y ) => V( sg * ( D.X0 + s * sb - l * cb ) * I, y * I, ( s * cb + l * sb ) * I );
			const w = ( D.tube.w + 0.17 ) * I, h = ( D.tube.h + 0.17 ) * I;
			const saddle = ( p0, p1, dirs ) => {

				const L = p0.distanceTo( p1 );
				fixed.add( 'plate', ovalTube( { path: [ p0, p1 ], side: Lv, w, h, r: h * 0.999, wall: 0.16 * I, open: dirs.map( ( dir ) => ( { d: [ - 1, L + 1 ], dir, a: [ - 9, 1.15 * I ] } ) ) } ) );

			};

			const sC = ( c.z - 2.25 * sb ) / cb;
			saddle( P( sC - 2.9, 0, D.yBoom ), P( sC + 2.6, 0, D.yBoom ), [ Y, V( 0, - 1, 0 ) ] );
			for ( const s of [ - 2.3, 2.1 ] ) bolt( fixed, P( sC + s, 2.41, D.yBoom ), Lv );
			for ( const y of D.rails ) {

				saddle( P( 0, 0, y - 3.6 ), P( 0, 0, y + 3.6 ), [ S, S.clone().negate() ] );
				for ( const n of [ - 1, 1 ] ) bolt( fixed, P( 0, 2.41, y + n * 2.95 ), Lv );

			}

		}

		for ( const y of D.rails ) {

			fixed.add( 'frame', ovalTube( { path: [ V( - 9.75 * I, y * I, 0 ), V( 9.75 * I, y * I, 0 ) ], side: Z, w: 1.24 * I, h: 2.2 * I, r: 1.22 * I, step: 0.2 } ) );
			for ( const sg of [ - 1, 1 ] ) weld( fixed, 'frame', { origin: V( sg * 9.35 * I, y * I, 0 ), dir: X, side: Z, width: 2.48 * I, depth: 4.4 * I, radius: 1.22 * I } );
			// accessory plate with three pegs
			plate( fixed, 'black', inch( roundedPoly( [ [ - 7.6, - 1.3, 1.25 ], [ 7.6, - 1.3, 1.25 ], [ 7.6, 1.3, 1.25 ], [ - 7.6, 1.3, 1.25 ] ], 10 ) ), V( 0, y * I, 1.22 * I ), X, Y, Z, 0.25 * I, { bevel: 0.0018 } );
			for ( const x of [ - 2.9, 2.9 ] ) bolt( fixed, V( x * I, y * I, 1.47 * I ), Z );
			for ( const x of [ - 5.8, 0, 5.8 ] ) {

				fixed.add( 'black', rev( inch( [ [ 0.0001, 0 ], [ 0.5, 0 ], [ 0.5, 0.12 ], [ 0.375, 0.2 ], [ 0.375, 2.1 ], [ 0.52, 2.14 ], [ 0.56, 2.2 ], [ 0.56, 2.34 ], [ 0.48, 2.42 ], [ 0.0001, 2.44 ] ] ), 26 ), onSurface( V( x * I, y * I, 1.47 * I ), Z ) );
				hooks.push( { name: `${y > 40 ? 'upper' : 'lower'}-${x < 0 ? 'left' : x > 0 ? 'right' : 'centre'}`, kind: 'hook', position: V( x * I, ( y + 0.375 ) * I, ( 2.6 - D.zMid ) * I ), axis: Z.clone(), diameter: 0.75 * I, length: 1.9 * I, floorY: 0 } );

			}

		}

	}

	root.userData.anchors = { cableEnds: [ sides.L.cableEnd, sides.R.cableEnd ], attachmentHooks: hooks };
	if ( accessories ) hangAccessories();

	/** The accessories, hung on the rail pegs. */
	function hangAccessories() {

		const [ yu, yl ] = D.rails, z = 2.55;
		const B = ( x, y, zz = z ) => V( x * I, y * I, zz * I );
		const ringOn = ( x, y, r = 0.62 ) => fixed.add( 'chrome', new THREE.TorusGeometry( r * I, 0.11 * I, 8, 28 ), at( x * I, ( y + 0.375 - r + 0.11 ) * I, z * I ) );
		const web = ( pts, w, t = 0.12, side = X ) => fixed.add( 'grip', createSweptTubeGeometry( { points: dense( bentPath( pts, 0.5 * I, 5 ), 0.03 ), width: w * I, depth: t * I, radius: 0.0008, cornerSegments: 2, side, capStart: true, capEnd: true } ) );
		const rod = ( key, x, y0, y1, r, zz = z ) => fixed.add( key, G.createChamferedCylinderGeometry( { radius: r * I, length: ( y1 - y0 ) * I, chamfer: 0.002, segments: 24, center: false } ), at( x * I, y0 * I, zz * I ) );
		// long bar, upright in front of the rails, its two swivel lugs on the left pegs
		rod( 'chrome', - 7.35, 16.1, 60.3, 0.5, 2.6 );
		const sleeve = ( x, a, b, zz = z ) => { // foam sleeve between two silver rings

			rod( 'grip', x, a, b, 0.62, zz );
			for ( const y of [ a - 0.3, b ] ) rod( 'chrome', x, y, y + 0.3, 0.64, zz );

		};

		sleeve( - 7.35, 43.2, 54.6, 2.6 );
		sleeve( - 7.35, 21.7, 33.1, 2.6 );
		for ( const y of [ yu, yl ] ) {

			fixed.add( 'black', rev( inch( [ [ 0.5, - 1.5 ], [ 0.82, - 1.5 ], [ 0.86, - 1.4 ], [ 0.86, 1.4 ], [ 0.82, 1.5 ], [ 0.5, 1.5 ] ] ), 28, true ), at( - 7.35 * I, y * I, 2.6 * I ) );
			plate( fixed, 'black', inch( roundedPoly( [ [ - 1.55, - 0.75, 0.2 ], [ 0.68, - 0.68, 0.66 ], [ 0.68, 0.68, 0.66 ], [ - 1.55, 0.75, 0.2 ] ], 8 ) ), B( - 5.8, y, 2.45 ), X, Y, Z, 0.32 * I, { holes: [ [ 0, 0, 0.4 * I ] ] } );

		}

		// short bar on the upper centre peg
		plate( fixed, 'black', inch( roundedPoly( [ [ - 0.7, - 1.5, 0.3 ], [ 0.7, - 1.5, 0.3 ], [ 0.7, 0.7, 0.66 ], [ - 0.7, 0.7, 0.66 ] ], 8 ) ), B( 0, yu, 2.4 ), X, Y, Z, 0.32 * I, { holes: [ [ 0, 0, 0.4 * I ] ] } );
		rod( 'chrome', 0, yu - 15.9, yu - 1.4, 0.5 );
		sleeve( 0, yu - 15.1, yu - 6.1 );
		// leg strap with its cuff on the upper right peg
		ringOn( 5.8, yu, 0.8 );
		const belt = ( pts, zz, t ) => plate( fixed, 'grip', inch( roundedPoly( pts.map( ( [ x, y, q ] ) => [ x, y, q ?? 0 ] ) ) ), B( 5.8, yu, zz ), X, Y, Z, t * I, { bevel: 0.0012 } );
		belt( [ [ - 0.95, - 27.4, 0.9 ], [ 0.85, - 27.4, 0.9 ], [ 1.45, - 25.5, 2 ], [ 1.4, - 20.5, 3 ], [ 0.82, - 12, 6 ], [ 0.82, - 1.1 ], [ - 0.82, - 1.1 ], [ - 0.82, - 12, 6 ], [ - 1.35, - 20.5, 3 ], [ - 1.4, - 25.5, 2 ] ], 2.47, 0.18 );
		belt( [ [ - 0.82, - 4.6 ], [ 0.82, - 4.6 ], [ 0.82, - 1.1 ], [ - 0.82, - 1.1 ] ], 2.65, 0.12 ); // sewn return of the loop
		belt( [ [ - 3.5, - 24, 0.35 ], [ 1.45, - 24 ], [ 1.45, - 21.6 ], [ - 3.5, - 21.6, 0.35 ] ], 2.65, 0.2 ); // closing strap of the cuff
		// spare short handle on the lower left peg
		ringOn( - 5.8, yl );
		for ( const n of [ - 1, 1 ] ) web( [ B( - 5.8 + n * 0.1, yl - 0.95 ), B( - 5.8 + n * 0.14, yl - 1.7 ), B( - 5.8 + n * 2.3, yl - 7.2 ) ], 0.95, 0.09, Z );
		fixed.add( 'grip', rev( inch( [ [ 0.0001, - 2.6 ], [ 0.8, - 2.6 ], [ 0.84, - 2.42 ], [ 0.58, - 2.2 ], [ 0.66, 0 ], [ 0.58, 2.2 ], [ 0.84, 2.42 ], [ 0.8, 2.6 ], [ 0.0001, 2.6 ] ] ), 26 ), onSurface( B( - 5.8, yl - 7.4 ), X ) );
		// ankle strap on the lower centre peg
		ringOn( 0, yl );
		web( [ B( 0, yl - 0.95 ), B( 0.15, yl - 4.5 ), B( 0.6, yl - 8.6 ) ], 1.7, 0.28 );
		web( [ B( - 0.1, yl - 3.0, z + 0.25 ), B( - 1.3, yl - 5.0, z + 0.25 ) ], 0.8, 0.1, V( 0.85, - 0.5, 0 ).normalize() );
		fixed.add( 'chrome', new THREE.TorusGeometry( 0.55 * I, 0.1 * I, 8, 24 ), at( 0.65 * I, ( yl - 9.0 ) * I, z * I ) );

	}

	const frameMeshes = fixed.meshes( 'frame', tags );
	body.add( ...frameMeshes );

	// =======================================================================================
	// live API
	// =======================================================================================
	const api = root.userData;
	const keys = { CarriageHeight: 'carriageHeight', Pull: 'pull', PullDirection: 'pullDirection', PullPitch: 'pullPitch', SelectedPlate: 'selectedPlate' };
	for ( const k of [ 'L', 'R' ] ) for ( const [ name, key ] of Object.entries( keys ) ) api[ `set${name}${k}` ] = ( v ) => sides[ k ].set( { [ key ]: v } );
	api.setPullBoth = ( v ) => [ sides.L.set( { pull: v } ), sides.R.set( { pull: v } ) ];
	api.slideCarriageL = ( n ) => sides.L.set( { slide: n } ); // pin pulled, carriage between two holes: animation only
	api.slideCarriageR = ( n ) => sides.R.set( { slide: n } );
	api.setSide = ( k, v ) => sides[ k === 'R' || k === 'right' ? 'R' : 'L' ].set( v );
	Object.assign( api, { sides, frameMeshes, dims: D, zShift: body.position.z } );
	api.cableRoute = { ratio: '4:1', perSide: sides.L.rig.nodes.map( ( n ) => n.name.slice( 2 ) ), restLength: sides.L.rig.restLength };
	for ( const k of [ 'L', 'R' ] ) sides[ k ].set( Object.fromEntries( Object.values( keys ).map( ( key ) => [ key, o[ key + k ] ] ) ) );

	return initFinish( root, meta, o.finish );

}
