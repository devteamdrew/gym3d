// Half rack with rear plate storage.
//
// Two 3 x 3 uprights with 17 numbered J slots round the front inner corner stand on base rails with a diagonal front
// brace; behind them a bent storage upright a side carries five plate horns and joins the training upright between two
// anvil plates. A splayed rear base with tread-plate corners ties the sides together. Forward-facing J-cups (V cradle
// with plastic faces) and spotter arms hang in the slots; both move by slot number. The barbell and the stored plates
// are the catalogue's own and are build options.
//
// Origin floor centre, Y up, +Z front, metres. The model is written in inches and collected by kit.js.
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { applyFinish, followHostFinish, initFinish, resetFinish } from '../../core/finish.js';
import { placeBar } from '../../core/fit.js';
import { build as buildBarbell } from '../olympic-barbell/index.js';
import { getMount, loadOnto, loadPlates } from '../_shared/plate-loading.js';
import { createCutTube, createKit, roundCorners, holeAt, tubeSection, V, T11 } from './kit.js';
import meta from './meta.json';

const I = G.INCH;
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );

/** Inches. */
export const DIM = {
	width: 73, depth: 56, height: 96,
	tube: 3, spanX: 49,
	rail: { y0: 0.625, front: 28, rear: - 28, splice: - 5.7 },
	uprightZ: - 1.8, storageZ: - 19,
	slot: { count: 17, first: 70, pitch: 2.4 },
	arch: { y: 89.5, R: 7 },
	pullUp: { y: 90.3, r: 0.625 },
	horns: [ // bottom to top
		{ y: 12.3, len: 12 }, { y: 30.4, len: 8.5 }, { y: 48.5, len: 8.5 }, { y: 64.2, len: 8.5 }, { y: 76.5, len: 8.5 },
	],
	horn: { r: 0.965, plate: 0.375, bumper: 0.8, cap: 0.4 },
	arm: { length: 22 },
};

export const DEFAULTS = { jcupHole: 8, safetyHole: 13, arms: true, barbell: 'mens20', barLoad: '45', plates: true, hooks: true };

export const HOLES = { jcup: [ 1, 13 ], safety: [ 4, 17 ], apart: 3 }; // the two sleeves need three slots between them

const LOAD = [ [ 45, 45, 45, 45 ], [ 45, 45, 45 ], [ 45, 45 ], [ 25, 25, 25 ], [ 10, 10, 10 ] ]; // lb, a side, bottom to top

const SLOTS = {
	frame: [ 'frame', { seed: 1 } ],
	weld: [ 'frame', { seed: 2 } ],
	upright: [ 'uprights', { seed: 3 } ],
	cavity: [ 'cavity', { seed: 4 } ],
	zinc: [ 'hardware', { seed: 5 } ],
	rubber: [ 'rubber', { seed: 6 } ],
	cap: [ 'plastic', { seed: 7 } ],
	horn: [ 'metal', { seed: 8, family: 'turned', params: { axis: [ 1, 0, 0 ] } } ],
	chrome: [ 'metal', { seed: 9 } ],
	accent: [ 'accent', { seed: 10 } ],
};
// J-cups and arms wear the upright colour, their welds too
const HANG = { ...SLOTS, frame: [ 'uprights', { seed: 11 } ], weld: [ 'uprights', { seed: 12 } ] };

const TH = DIM.tube / 2, UX = DIM.spanX / 2 - TH, UZ = DIM.uprightZ, SZ = DIM.storageZ;
const RT = DIM.rail.y0 + DIM.tube, UY0 = RT + 0.375; // rail top, upright foot
const slotY = ( n ) => DIM.slot.first - ( n - 1 ) * DIM.slot.pitch;
const NUM_B = 2.25; // slot number: distance from the upright's front edge, on the inner face

/** Upright: slots wrap the front inner corner, numbers on the inner face, one keyhole under them. */
function uprightGeometry( sx ) {

	const W = DIM.tube * I, len = ( DIM.height - 0.16 - UY0 ) * I;
	const S = tubeSection( { width: W } ), r = 2 * T11, m = - sx; // m = +1: inner face is +X
	const inner = ( b ) => ( S.fw / 2 + S.q + b * I - r ) / I;
	const holes = [];
	const cut = ( pts ) => holes.push( pts.map( ( [ s, y ] ) => [ m * s * I, ( y - UY0 ) * I ] ) );
	for ( let n = 1; n <= DIM.slot.count; n ++ ) {

		const y = slotY( n ), e = inner( 1.5 );
		cut( roundCorners( [ [ - 0.5, y + 0.35, 0.22 ], [ e, y + 0.35, 0.12 ], [ e, y - 0.35, 0.12 ], [ 0.4, y - 0.35, 0.1 ], [ 0.4, y - 1.25, 0.44 ], [ - 0.5, y - 1.25, 0.44 ] ] ) );
		for ( const g of G.stencilTextShapes( String( n ), 0.62 * I, { cx: m * inner( NUM_B ) * I, cy: ( y + 0.02 - UY0 ) * I, weight: 1.25 } ) ) holes.push( g.outer.map( ( v ) => [ v.x, v.y ] ) );

	}

	const ky = slotY( 17 ) - 4.4; // keyhole for the lower storage pin
	cut( roundCorners( [ [ - 0.62, ky + 0.55, 0.6 ], [ 0.62, ky + 0.55, 0.6 ], [ 0.62, ky - 0.35, 0.5 ], [ 0.3, ky - 0.6, 0.1 ], [ 0.3, ky - 1.3, 0.29 ], [ - 0.3, ky - 1.3, 0.29 ], [ - 0.3, ky - 0.6, 0.1 ], [ - 0.62, ky - 0.35, 0.5 ] ] ) );
	return createCutTube( { width: W, length: len, holes, seam: m > 0 ? S.mid.left : S.mid.right - S.L } );

}

/** Channel round the front, inner and back faces of an upright, open outside; window over the slot number. */
function sleeve( k, sx, yc, y0, y1 ) {

	const m = - sx, w = 5, d = 3.8, wall = 0.25, cx = sx * UX - m * 0.6;
	const o = { width: w * I, depth: d * I, radius: 0.6 * I, wall: wall * I, length: ( y1 - y0 ) * I, seg: 7 };
	const S = tubeSection( o ), s = ( f, a ) => S.mid[ f ] / I + a;
	const inX = s( 'right', NUM_B - TH ), at = yc - y0;
	const holes = [
		roundCorners( [ [ inX, at + 1.0, 0.2 ], [ inX + 0.62, at, 0.25 ], [ inX, at - 1.0, 0.2 ], [ inX - 0.62, at, 0.25 ] ] ),
		holeAt( inX, at + 2.1, 0.14 ), holeAt( inX, at - 2.1, 0.14 ),
	].filter( ( h ) => h.every( ( p ) => p[ 1 ] > 0.15 && p[ 1 ] < y1 - y0 - 0.15 ) ).map( ( h ) => h.map( ( p ) => [ m * p[ 0 ] * I, p[ 1 ] * I ] ) );
	const a = - 1.0, b = s( 'back', 1.0 ); // both free edges end flush outside the upright
	const g = createCutTube( { ...o, holes, span: m > 0 ? [ a * I, b * I ] : [ - b * I, - a * I ] } );
	const M = new THREE.Matrix4().makeTranslation( cx * I, y0 * I, UZ * I );
	k.add( 'frame', g.skin, M ); k.add( 'frame', g.inner, M );
	// plastic liners take up the play against the upright
	const mid = ( y0 + y1 ) / 2, h = y1 - y0 - 0.5, x = sx * UX;
	for ( const f of [ 1, - 1 ] ) k.box( 'cap', V( x + sx * 0.05, mid, UZ + f * ( TH + 0.075 ) ), [ 2.9, h, 0.15 ], 0.03 );
	k.box( 'cap', V( x + m * ( TH + 0.075 ), y0 + 0.55, UZ ), [ 0.15, 0.7, 2.6 ], 0.03 );
	k.box( 'cap', V( x + m * ( TH + 0.075 ), y1 - 0.55, UZ ), [ 0.15, 0.7, 2.6 ], 0.03 );
	// hook pin: front wall -> through the slot, resting in the J
	const py = yc - 1.25 + 0.4;
	k.rod( 'chrome', V( x + m * ( - 0.05 ), py, UZ + TH - 0.55 ), V( x + m * ( - 0.05 ), py, UZ + d / 2 - 0.06 ), 0.38, { seg: 24 } );
	// release lever on the back wall
	const lb = V( x, yc - 0.9, UZ - d / 2 );
	k.rod( 'frame', lb.clone().add( V( 0, 0, 0.05 ) ), lb.clone().add( V( 0, 0, - 0.55 ) ), 0.62, { seg: 28 } );
	k.weldRound( lb, V( 0, 0, - 1 ), 0.63, 0.07 );
	k.rod( 'cap', lb.clone().add( V( 0, 0.1, - 0.3 ) ), lb.clone().add( V( 0, - 1.5, - 3.1 ) ), 0.42, { fillet: true, chamfer: 0.16, seg: 24 } );
	return { front: UZ + d / 2, faces: [ x + m * d / 2, x - m * 1.6 ] }; // front face z; [ inner, outer ] x

}

const CUP = { a: 1.77, y: - 1.0 }; // seat: forward of the sleeve face, and height against the slot number

function jCup( sx, hole ) {

	const k = createKit( HANG, { seed: 21 } ), yc = slotY( hole ), x = sx * UX;
	const { front: zf, faces } = sleeve( k, sx, yc, yc - 4.15, yc + 3.4 );
	const side = ( key, pts, w, xc = x, bevel = 0.05 ) => k.plate( key, pts.map( ( [ a, y ] ) => [ a, y + yc ] ), V( xc - w / 2, 0, zf ), Z, Y, X, w, { bevel } );
	// back pad above the cradle
	k.plate( 'cap', roundCorners( [ [ - 1.45, 0.62 ], [ 1.45, 0.62 ], [ 1.45, 3.25 ], [ - 1.45, 3.25 ] ], 0.3 ).map( ( [ a, y ] ) => [ a, y + yc ] ), V( x, 0, zf ), X, Y, Z, 0.45, { bevel: 0.08 } );
	// 45 degree seat, lip plate, webs
	side( 'frame', [ [ - 0.05, 0.13 ], [ 1.33, - 1.25 ], [ 1.95, - 1.25 ], [ 1.7, - 1.5 ], [ 1.22, - 1.5 ], [ - 0.05, - 0.23 ] ], 2.9 );
	side( 'cap', [ [ 0.02, 0.46 ], [ 1.5, - 1.0 ], [ 2.2, - 1.0 ], [ 1.95, - 1.25 ], [ 1.33, - 1.25 ], [ 0.02, 0.06 ] ], 2.7, x, 0.03 );
	side( 'frame', [ [ - 0.05, - 3.25 ], [ 2.89, - 0.31 ], [ 3.1, - 0.52 ], [ - 0.05, - 3.67 ] ], 2.9 );
	side( 'cap', roundCorners( [ [ 2.22, - 0.98 ], [ 2.82, - 0.38 ], [ 2.74, - 0.3 ], [ 2.14, - 0.9 ] ], 0.02 ), 2.7, x, 0.02 );
	for ( const e of [ - 1, 1 ] ) {

		side( 'frame', [ [ - 0.05, - 0.15 ], [ 1.3, - 1.45 ], [ 1.75, - 1.45 ], [ - 0.05, - 3.26 ] ], 0.25, x + e * 1.32, 0.03 );
		k.weld( [ V( x + e * 1.46, yc - 0.2, zf ), V( x + e * 1.46, yc - 3.5, zf ) ], 0.08 );
		// screw holes for the lip's facing
		k.turn( 'cavity', V( x + e * 0.62, yc - 1.0, zf + 2.62 ), V( 0, - 1, 1 ).normalize(), [ [ 0, 0.006 ], [ 0.13, 0.006 ] ], { seg: 20 } );

	}

	k.weld( [ V( x - 1.38, yc - 3.68, zf ), V( x + 1.38, yc - 3.68, zf ) ], 0.08 );
	const screw = ( p, n ) => { k.turn( 'zinc', p, n, [ [ 0, - 0.02 ], [ 0.27, - 0.02 ], [ 0.27, 0.012 ], [ 0.25, 0.02 ], [ 0.11, 0.02 ], [ 0.1, - 0.01 ], [ 0, - 0.01 ] ], { seg: 24 } ); };
	for ( const e of [ - 1, 1 ] ) {

		screw( V( x + e * 0.62, yc + 1.75, zf + 0.45 ), Z );
		screw( V( x + e * 0.8, yc - 0.27, zf + 0.76 ), V( 0, 1, 1 ).normalize() );

	}

	const g = k.flush( new THREE.Group(), 'j-cup' );
	g.name = `j-cup-${sx < 0 ? 'left' : 'right'}`;
	g.userData.barSeat = { contact: V( x, yc + CUP.y, zf + CUP.a ).multiplyScalar( I ), faces: faces.map( ( v ) => v * I ) };
	return g;

}

function spotterArm( sx, hole ) {

	const k = createKit( HANG, { seed: 22 } ), yc = slotY( hole ), x = sx * UX;
	const { front: zf, faces } = sleeve( k, sx, yc, yc - 5.6, yc + 2.6 );
	const L = DIM.arm.length, top = yc + 1.9, y = top - 1.5, zt = zf + L;
	k.member( 'frame', V( x, y, zf ), V( x, y, zt ), 2, 3, X );
	k.weldSection( V( x, y, zf ), Z, 2, 3, X );
	// end lip: stands proud so the bar cannot roll off
	k.plate( 'frame', roundCorners( [ [ - 1.12, - 1.65 ], [ 1.12, - 1.65 ], [ 1.12, 2.75 ], [ - 1.12, 2.75 ] ], 0.3 ), V( x, y, zt ), X, Y, Z, 0.375 );
	k.weldSection( V( x, y, zt ), Z, 2, 3, X );
	// bent brace under the arm
	const yb = yc - 4.1, by = y - 1.5;
	k.bent( 'frame', [ V( x, yb, zf ), V( x, yb, zf + 6.4 ), V( x, by, zf + 6.4 + ( by - yb ) * 1.15 ) ], 3, 1.5, 1.5, X, { cutB: { point: V( x, by, zf ), normal: Y } } );
	k.weldSection( V( x, yb, zf ), Z, 1.5, 1.5, X );
	k.weldSection( V( x, by, zf + 6.4 + ( by - yb ) * 1.15 ), V( 0, 1, 1.15 ), 1.5, 1.5, X, { point: V( x, by, zf ), normal: Y } );
	const g = k.flush( new THREE.Group(), 'spotter arm' );
	g.name = `safety-${sx < 0 ? 'left' : 'right'}`;
	g.userData.barSeat = { contact: V( x, top, zf + L * 0.5 ).multiplyScalar( I ), faces: faces.map( ( v ) => v * I ) };
	return g;

}

/** Everything that does not move, one side. */
function sideFrame( k, sx, o ) {

	const x = sx * UX, xo = sx * ( UX + TH ), xi = sx * ( UX - TH ), O = V( sx, 0, 0 ), N = V( - sx, 0, 0 ), R = DIM.rail, yr = R.y0 + TH;
	// plate on a side face: outline in ( z, y )
	const side = ( key, pts, px, n, t, h ) => k.plate( key, pts, V( px, 0, 0 ), Z, Y, n, t, h );

	// base rails, joined behind the upright
	k.member( 'frame', V( x, yr, R.splice + 0.03 ), V( x, yr, R.front - 0.155 ), 3, 3, X );
	k.member( 'frame', V( x, yr, R.rear + 0.16 ), V( x, yr, R.splice - 0.03 ), 3, 3, X );
	k.box( 'cavity', V( x, yr, R.splice ), [ 2.7, 2.7, 1 ], 0.1 );
	k.cap( 'cap', V( x, yr, R.front - 0.16 ), Z, 3, 3 );
	k.cap( 'cap', V( x, yr, R.rear + 0.16 ), V( 0, 0, - 1 ), 3, 3 );
	for ( const z of [ - 25.2, UZ, 23.6 ] ) {

		k.box( 'rubber', V( sx * 24.3, 0.125, z ), [ 6.7, 0.25, 2.7 ], 0.05 );
		k.plate( 'frame', roundCorners( [ [ 20.9, - 1.4 ], [ 27.75, - 1.4 ], [ 27.75, 1.4 ], [ 20.9, 1.4 ] ], 0.18 ).map( ( [ a, b ] ) => [ sx * a, b ] ), V( 0, 0.25, z ), X, V( 0, 0, 1 ), Y, 0.375, { holes: [ [ sx * 26.6, 0, 0.28 ], [ sx * 25.3, 0, 0.2 ] ] } );
		k.weld( [ V( xo + sx * 0.02, R.y0, z - 1.25 ), V( xo + sx * 0.02, R.y0, z + 1.25 ) ], 0.09 );

	}

	// upright on its foot plate
	const up = uprightGeometry( sx ), M = new THREE.Matrix4().makeTranslation( x * I, UY0 * I, UZ * I );
	k.add( 'upright', up.skin, M ); k.add( 'cavity', up.inner, M );
	k.cap( 'cap', V( x, DIM.height - 0.16, UZ ), Y, 3, 3 );
	k.plate( 'upright', roundCorners( [ [ - 1.5, - 3.7 ], [ 1.5, - 3.7 ], [ 1.5, 3.7 ], [ - 1.5, 3.7 ] ], 0.15 ), V( x, RT, UZ ), X, Z, Y, 0.375 );
	for ( const e of [ - 1, 1 ] ) k.bolt( V( x, UY0, UZ + e * 2.75 ), Y );

	// lower anvil plate over rail, joint and upright
	const lo = side( 'frame', roundCorners( [ [ UZ - 6, 0.85, 0.3 ], [ UZ + 6, 0.85, 0.3 ], [ UZ + 6, 4.1, 0.5 ], [ UZ + 1.7, 13.8, 0.5 ], [ UZ - 1.7, 13.8, 0.5 ], [ UZ - 6, 4.1, 0.5 ] ] ), xo, O, 0.375 );
	for ( const [ a, b ] of [ [ - 5.1, 2.1 ], [ - 2.4, 2.1 ], [ 2.4, 2.1 ], [ 5.1, 2.1 ], [ 0, 8.2 ], [ 0, 12.4 ] ] ) k.bolt( lo( UZ + a, b ), O, V( xi, b, UZ + a ) );

	// front brace
	const zp = UZ + TH, face = zp + 0.375;
	const bp = k.plate( 'frame', roundCorners( [ [ - 1.5, 8.2 ], [ 1.5, 8.2 ], [ 1.5, 17.6 ], [ - 1.5, 17.6 ] ], 0.2 ), V( x, 0, zp ), X, Y, Z, 0.375 );
	for ( const b of [ 9.1, 16.8 ] ) k.bolt( bp( 0, b ), Z, V( x, b, UZ - TH ) );
	const p0 = V( x, 13.1, face ), p1 = V( x, RT, 14.2 ), d = p1.clone().sub( p0 ).normalize(), q = V( 0, d.z, - d.y );
	k.member( 'frame', p0, p1, 2.5, 2.5, X, { cutA: { point: p0, normal: Z }, cutB: { point: p1, normal: Y } } );
	k.weldSection( p0, d, 2.5, 2.5, X, { point: p0, normal: Z } );
	k.weldSection( p1, d, 2.5, 2.5, X, { point: p1, normal: Y } );
	const pz = 5.4, py = p0.y + d.y / d.z * ( pz - p0.z ) - 1.25 / d.z;
	k.member( 'frame', V( x, RT, pz ), V( x, py, pz ), 2, 2, X, { cutB: { point: V( x, py, pz ), normal: q } } );
	k.weldSection( V( x, RT, pz ), Y, 2, 2, X );
	k.weldSection( V( x, py, pz ), Y, 2, 2, X, { point: V( x, py, pz ), normal: q } );

	// band pegs and hole plugs on the outer rail face
	for ( const z of [ 8.6, 21 ] ) k.turn( 'chrome', V( xo - sx * 0.05, yr, z ), O, [ [ 0, 0 ], [ 0.375, 0 ], [ 0.375, 1.75 ], [ 0.72, 1.82 ], [ 0.75, 1.88 ], [ 0.75, 2.05 ], [ 0.68, 2.12 ], [ 0, 2.12 ] ], { seg: 32 } );
	for ( const z of [ 11.4, 14.2, 17 ] ) k.turn( 'cap', V( xo - sx * 0.05, yr, z ), O, [ [ 0, 0 ], [ 0.34, 0 ], [ 0.34, 0.08 ], [ 0.28, 0.12 ], [ 0, 0.12 ] ], { seg: 24 } );

	// storage upright: up from the rear rail, over in one bend, into the anvil plates
	const ay = DIM.arch.y;
	k.bent( 'frame', [ V( x, RT, SZ ), V( x, ay, SZ ), V( x, ay, UZ - TH ) ], DIM.arch.R, 3, 3, X, { bendSeg: 22 } );
	k.weldSection( V( x, RT, SZ ), Y, 3, 3, X );
	const zf = UZ + TH;
	const anvil = roundCorners( [ [ zf, 79.7, 0.2 ], [ zf, 95.6, 0.2 ], [ zf - 3.7, 95.6, 0.5 ], [ zf - 8.6, 92.2, 0.6 ], [ zf - 8.6, 88, 0.6 ], [ zf - 3.5, 79.7, 0.4 ] ].map( ( [ a, b, r ] ) => [ a, b, r ] ) );
	const ao = side( 'frame', anvil, xo, O, 0.375 );
	side( 'frame', anvil, xi, N, 0.375 );
	const pu = DIM.pullUp;
	side( 'frame', roundCorners( [ [ zf, 85.2 ], [ zf, 95.3 ], [ zf - 3, 95.3 ], [ zf - 3, 85.2 ] ], 0.3 ), xi - sx * 0.375, N, 0.375 );
	for ( const [ z, y, t ] of [ [ UZ, 94.2, 0.75 ], [ UZ, 86.4, 0.75 ], [ UZ, 81.2, 0.375 ], [ zf - 7, ay, 0.375 ] ] ) k.bolt( ao( z, y ), O, V( xi - sx * t, y, z ) );
	for ( const y of [ 94.4, 80.8 ] ) k.bolt( V( x, y, zf ), Z );
	// blank badge
	const badge = ( w, h ) => roundCorners( [ [ - w, - h ], [ w, - h ], [ w, h ], [ - w, h ] ], 0.35 ).map( ( [ a, b ] ) => [ a + UZ - 2.45, b + 91.6 ] );
	side( 'chrome', badge( 1.75, 1.05 ), xo + sx * 0.375, O, 0.1, { bevel: 0.04 } );
	side( 'accent', badge( 1.55, 0.85 ), xo + sx * 0.47, O, 0.03, { bevel: 0.01 } );

	// pull-up bar bracket: gusset under the bar
	const xg = xi - sx * 0.75;
	k.plate( 'frame', roundCorners( [ [ 0, 0.1 ], [ 0, - 4.2 ], [ 0.5, - 4.2 ], [ 3.6, 0.1 ] ], 0.05 ).map( ( [ a, b ] ) => [ - sx * a, b ] ), V( xg, pu.y - pu.r, UZ - 0.15 ), X, Y, Z, 0.3 );
	k.weldRound( V( xg, pu.y, UZ ), N, pu.r + 0.02, 0.1 );
	for ( const e of [ - 1, 1 ] ) k.weld( [ V( xg, pu.y - pu.r, UZ + e * 0.17 ), V( xg, pu.y - pu.r - 4, UZ + e * 0.17 ) ], 0.07 );

	// plate horns
	const H = DIM.horn, anchors = [];
	DIM.horns.forEach( ( h, i ) => {

		const at = ( a ) => V( xo + sx * a, h.y, SZ );
		const mp = side( 'chrome', roundCorners( [ [ SZ - 1.4, h.y - 2.9 ], [ SZ + 1.4, h.y - 2.9 ], [ SZ + 1.4, h.y + 2.9 ], [ SZ - 1.4, h.y + 2.9 ] ], 0.12 ), xo, O, H.plate );
		for ( const e of [ - 2.2, 2.2 ] ) k.bolt( mp( SZ, h.y + e ), O, V( xi, h.y + e, SZ ) );
		const b0 = H.plate, b1 = b0 + H.bumper;
		k.turn( 'rubber', at( b0 ), O, [ [ 0.9, 0 ], [ 1.38, 0 ], [ 1.45, 0.08 ], [ 1.45, 0.55 ], [ 1.3, b1 - b0 ], [ 0.9, b1 - b0 ] ], { closed: true } );
		k.rod( 'horn', at( b0 - 0.1 ), at( h.len - H.cap + 0.05 ), H.r, { seg: 48, chamfer: 0.03 } );
		k.turn( 'cap', at( h.len - H.cap ), O, [ [ 0, 0 ], [ H.r, 0 ], [ H.r + 0.005, H.cap * 0.5 ], [ H.r - 0.14, H.cap ], [ 0, H.cap ] ], { seg: 48 } );
		const start = at( b1 ).multiplyScalar( I ), end = at( h.len - H.cap ).multiplyScalar( I );
		anchors.push( { name: `${sx < 0 ? 'left' : 'right'}-${i + 1}`, kind: 'storage', start, end, axis: O.clone(), length: start.distanceTo( end ), diameter: 0.05, sleeveDiameter: 2 * H.r * I, maxPlate: ( [ 17.4, 17.4, 17.4, 13.2, 10.4 ][ i ] ) * I } );

	} );

	// strap hooks under the arch
	if ( o.hooks ) {

		const hz = - 10.4, hy = ay - TH;
		k.box( 'chrome', V( x, hy - 0.08, hz ), [ 3.6, 0.18, 2 ], 0.04 );
		for ( const e of [ - 1, 1 ] ) {

			const hx = x + e * 0.85, c = [];
			for ( let i = 0; i <= 16; i ++ ) { const a = Math.PI * ( 1 + 1.05 * i / 16 ); c.push( V( hx, hy - 3.6 + 0.75 * Math.sin( a ), hz + 0.75 + 0.75 * Math.cos( a ) ) ); }
			k.round( 'chrome', [ V( hx, hy - 0.1, hz ), V( hx, hy - 1.8, hz ), ...c ], 0, 0.19, { radial: 14 } );
			const tip = c[ c.length - 1 ];
			k.add( 'chrome', new THREE.SphereGeometry( 0.2 * I, 14, 10 ), new THREE.Matrix4().makeTranslation( tip.x * I, tip.y * I, tip.z * I ) );

		}

	}

	return anchors;

}

/** Splayed rear base with tread-plate corners. */
function rearBase( k ) {

	const y = DIM.rail.y0 + TH, xi = UX - TH, A = [ xi, - 9.2 ], B = [ 9.5, - 21 ];
	const dl = Math.hypot( A[ 0 ] - B[ 0 ], A[ 1 ] - B[ 1 ] ), dx = ( B[ 0 ] - A[ 0 ] ) / dl, dz = ( B[ 1 ] - A[ 1 ] ) / dl;
	const mitre = ( sx ) => ( { point: V( sx * B[ 0 ], y, B[ 1 ] ), normal: V( sx * ( dx - 1 ), 0, dz ) } );
	k.member( 'frame', V( - B[ 0 ], y, B[ 1 ] ), V( B[ 0 ], y, B[ 1 ] ), 3, 2, Y, { cutA: mitre( - 1 ), cutB: mitre( 1 ) } );
	const lug = () => {

		const g = new THREE.SphereGeometry( 1, 10, 3, 0, Math.PI * 2, 0, Math.PI / 2 );
		g.scale( 0.46 * I, 0.07 * I, 0.12 * I );
		g.computeVertexNormals();
		return g;

	};

	for ( const sx of [ - 1, 1 ] ) {

		const P = ( p, yy = y ) => V( sx * p[ 0 ], yy, p[ 1 ] );
		k.member( 'frame', P( A ), P( B ), 3, 2, Y, { cutA: { point: P( A ), normal: X }, cutB: mitre( sx ) } );
		k.weldSection( P( A ), V( sx * dx, 0, dz ), 3, 2, Y, { point: P( A ), normal: X } );
		k.weldSection( P( B ), V( sx * dx, 0, dz ), 3, 2, Y, mitre( sx ), 0.07 );
		for ( const t of [ 0.12, 0.88 ] ) k.turn( 'cap', V( sx * ( A[ 0 ] + dx * dl * t + dz * 0.97 ), y, A[ 1 ] + dz * dl * t - dx * 0.97 ), V( sx * dz, 0, - dx ), [ [ 0, 0 ], [ 0.3, 0 ], [ 0.3, 0.07 ], [ 0, 0.07 ] ], { seg: 20 } );
		// tread plate: between rail, splay and the upright sheet
		const nx = - dz, nz = dx, line = ( t ) => [ A[ 0 ] + nx + dx * t, A[ 1 ] + nz + dz * t ];
		const c0 = line( ( xi - A[ 0 ] - nx ) / dx ), c1 = line( ( - 20.3 - A[ 1 ] - nz ) / dz ), T = [ c0, [ xi, - 20.3 ], c1 ];
		k.plate( 'frame', T.map( ( [ a, b ] ) => [ sx * a, b ] ), V( 0, RT - 0.2, 0 ), X, Z, Y, 0.19, { bevel: 0.02 } );
		for ( let i = 0; i < 34; i ++ ) for ( let j = 0; j < 34; j ++ ) {

			const px = xi - 0.55 - i * 0.46, pz = - 19.8 + j * 0.46;
			if ( ( i + j ) % 2 || pz > c0[ 1 ] ) continue;
			if ( ( px - A[ 0 ] - nx ) * nx + ( pz - A[ 1 ] - nz ) * nz < 0.5 ) continue;
			k.instance( 'tread', 'frame', lug, new THREE.Matrix4().makeRotationY( ( i % 2 ? 1 : - 1 ) * Math.PI / 4 ).setPosition( sx * px * I, ( RT - 0.012 ) * I, pz * I ) );

		}

		const inset = ( p, q, r ) => [ p[ 0 ] * 0.86 + ( q[ 0 ] + r[ 0 ] ) * 0.07, p[ 1 ] * 0.86 + ( q[ 1 ] + r[ 1 ] ) * 0.07 ];
		for ( let i = 0; i < 3; i ++ ) k.turn( 'zinc', P( inset( T[ i ], T[ ( i + 1 ) % 3 ], T[ ( i + 2 ) % 3 ] ), RT - 0.03 ), Y, [ [ 0, 0 ], [ 0.22, 0 ], [ 0.2, 0.08 ], [ 0.09, 0.11 ], [ 0.08, 0.06 ], [ 0, 0.06 ] ], { seg: 18 } );
		// sheet gusset from the storage upright down to the crossmember, folded along its slope
		const g0 = [ 20.4, 17.2 ], g1 = [ 9.2, 4.3 ], gl = Math.hypot( g0[ 0 ] - g1[ 0 ], g0[ 1 ] - g1[ 1 ] ), ga = Math.atan2( g0[ 1 ] - g1[ 1 ], g0[ 0 ] - g1[ 0 ] );
		k.plate( 'frame', [ [ xi, RT ], [ xi, 17.2 ], g0, g1, [ 9.2, RT ] ].map( ( [ a, b ] ) => [ sx * a, b ] ), V( 0, 0, - 20.4 ), X, Y, Z, 0.16, { bevel: 0.03 } );
		k.box( 'frame', V( sx * ( g0[ 0 ] + g1[ 0 ] ) / 2, ( g0[ 1 ] + g1[ 1 ] ) / 2 - 0.02, - 20.95 ), [ gl, 0.16, 1.4 ], 0.04, new THREE.Euler( 0, 0, sx * ga ) );
		for ( const t of [ 0.1, 0.9 ] ) k.turn( 'zinc', V( sx * ( g1[ 0 ] + ( g0[ 0 ] - g1[ 0 ] ) * t + 0.7 * Math.sin( ga ) ), g1[ 1 ] + ( g0[ 1 ] - g1[ 1 ] ) * t - 0.7 * Math.cos( ga ), - 20.25 ), Z, [ [ 0, 0 ], [ 0.24, 0 ], [ 0.2, 0.1 ], [ 0, 0.13 ] ], { seg: 18 } );
		k.weld( [ V( sx * xi, RT + 0.1, - 20.22 ), V( sx * xi, 17, - 20.22 ) ], 0.07 );

	}

}

const clampInt = ( v, [ lo, hi ], d ) => Math.min( hi, Math.max( lo, Math.round( Number.isFinite( + v ) ? + v : d ) ) );

/**
 * @param {object} [options]
 * @param {number} [options.jcupHole=8] slot the J-cups hang in (1 = top, 1-13)
 * @param {number} [options.safetyHole=13] slot the spotter arms hang in (4-17, always 3 or more under the J-cups)
 * @param {boolean} [options.arms=true] spotter arms
 * @param {'mens20'|'womens15'|'none'} [options.barbell='mens20'] our barbell in the J-cups
 * @param {'none'|'45'|'2x45'} [options.barLoad='45'] pounds on each end of that bar
 * @param {boolean} [options.plates=true] stored plates on the horns
 * @param {boolean} [options.hooks=true] strap hooks under the storage arches
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const jcupHole = clampInt( o.jcupHole, HOLES.jcup, DEFAULTS.jcupHole );
	const safetyHole = Math.max( clampInt( o.safetyHole, HOLES.safety, DEFAULTS.safetyHole ), jcupHole + HOLES.apart );
	const root = new THREE.Group();
	root.name = 'half-rack';
	root.userData.options = { ...o, jcupHole, safetyHole };

	const k = createKit( SLOTS );
	const plateHorns = [ ...sideFrame( k, - 1, o ), ...sideFrame( k, 1, o ) ];
	rearBase( k );
	k.flush( root, 'frame' );

	const pu = DIM.pullUp, half = UX - TH - 0.75, kb = createKit( { bar: [ 'pullup', { seed: 13, family: 'knurl', params: { radius: pu.r * I, axis: [ 1, 0, 0 ], origin: [ 0, pu.y * I, UZ * I ], bands: [ [ - 18 * I, - 3 * I ], [ 3 * I, 18 * I ] ] } } ] } );
	kb.rod( 'bar', V( - half, pu.y, UZ ), V( half, pu.y, UZ ), pu.r, { chamfer: 0, seg: 48 } );
	kb.flush( root, 'pull-up' );

	const cups = [ - 1, 1 ].map( ( sx ) => jCup( sx, jcupHole ) );
	const arms = o.arms ? [ - 1, 1 ].map( ( sx ) => spotterArm( sx, safetyHole ) ) : [];
	root.add( ...cups, ...arms );

	const rest = ( pair, dy, extra ) => ( {
		left: pair[ 0 ].userData.barSeat.contact.clone().add( V( 0, dy, 0 ) ), right: pair[ 1 ].userData.barSeat.contact.clone().add( V( 0, dy, 0 ) ),
		faces: { left: pair[ 0 ].userData.barSeat.faces, right: pair[ 1 ].userData.barSeat.faces }, normal: Y.clone(), ...extra,
	} );
	const barRests = [];
	for ( let n = HOLES.jcup[ 0 ]; n <= HOLES.jcup[ 1 ]; n ++ ) barRests.push( rest( cups, ( slotY( n ) - slotY( jcupHole ) ) * I, {
		name: `jcup-${n}`, kind: 'jcup', label: `J-cups, slot ${n}`, hole: n, hostOptions: { jcupHole: n, barbell: 'none' }, active: n === jcupHole, view: { contact: [ 0.45, 0.6, 1 ] },
	} ) );
	if ( arms.length ) barRests.push( rest( arms, 0, { name: 'safety', kind: 'safety', label: `Spotter arms, slot ${safetyHole}`, hole: safetyHole, hostOptions: { safetyHole, barbell: 'none' }, active: true } ) );
	root.userData.anchors = { barRests, defaultBarRest: `jcup-${jcupHole}`, plateHorns };
	root.userData.parts = { cups, arms };
	initFinish( root, meta, options.finish );

	// contents: our own plates and barbell, each with its own finish
	if ( o.plates ) {

		const map = {};
		for ( const s of [ 'left', 'right' ] ) LOAD.forEach( ( w, i ) => ( map[ `${s}-${i + 1}` ] = w ) );
		root.userData.stored = loadOnto( root, map, { units: 'lb', material: 'rubber', detail: options.plateDetail ?? 'high' } );

	}

	if ( o.barbell && o.barbell !== 'none' ) {

		const bar = buildBarbell( { variant: o.barbell === 'womens15' ? 'womens15' : 'mens20' } );
		bar.name = 'barbell';
		root.add( bar );
		bar.userData.finishFollow = ( preset ) => ( preset ? applyFinish( bar, preset ) : resetFinish( bar ) );
		followHostFinish( root, bar );
		placeBar( bar, root, `jcup-${jcupHole}` );
		const w = { 45: [ 45 ], '2x45': [ 45, 45 ] }[ o.barLoad ];
		if ( w ) for ( const s of [ 'left', 'right' ] ) loadPlates( getMount( bar, s ), w, { units: 'lb', material: 'rubber', collar: 'spring' } );
		root.userData.parts.barbell = bar;

	}

	return root;

}
