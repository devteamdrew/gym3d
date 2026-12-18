// Selectorized lying (prone) leg curl in the style of a commercial selectorized leg curl.
// Values are tagged SOURCE (published) or ESTIMATED.
//
// Everything is built in MACHINE space (metres): z = 0 and y = DIM.pivot the knee / arm pivot, +Z towards the user's feet,
// x = 0 near the machine's middle, inside one group shifted so the footprint is centred on the origin.
//   tower      beside the user's head end (-X), 55 in tall, turned 10 deg towards the user (its own frame: DIM.tower)
//   frame      outer base and upper rails from the tower to the cam post (far bearing); inner upper rail from the tower to the
//              knee post (near bearing, red axis mark), which curves away at the bottom to the cam post's foot; thin brace
//   bench      base rail with a large bend at the head end, two posts, one bent rail under two pads that meet in a ridge,
//              cross bar with two hand grips
//   cam        shaft, large disc cut off straight at the front, start-position plate, stop bar that rests on the cam post
//   arm        swings on the shaft; a pull pin locks it to the plate in one of five start positions; counterweight bolted to
//              a side plate behind the shaft, roller on a crank whose angle is set by a link that slides along the arm
//
// Drive: stem fitting -> T1 (tower top) -> T2 (bracket in front of the tower) -> straight down -> a quarter turn round L1
// -> forward to the underside of the CAM -> clamp at the cam's lower front corner. Curling swings the arm up and over; the
// cam's underside runs forward and winds the cable on. Lift is solved from constant cable length (createRouteRig).
//
// Live: setCurl( u ), setSelectedPlate( n ), setStartPosition( 1..5 ), setAnklePad( 1..5 ), setAddOn( 0..2 ).
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { bentPath, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import { senseFor, createRouteRig } from '../_shared/cable-system.js';
import { leverFrame, PartBin, binMeshes, alongAxis, roundTubeGeometry, createLeverRig } from '../_shared/lever-arm.js';
import { cylY, ringY } from '../_shared/linear-carriage.js';
import { V, X, Y, Z, neg, yz, FLOOR, CABLE_D, PR, rounded, flat, arcSweep, outlinePad, rollerPad, createKit, buildTower } from '../leg-extension/select-kit.js';
import meta from './meta.json';

const I = G.INCH;
const D2R = Math.PI / 180;

export const DIM = {
	published: { x: 39 * I, y: 55 * I, z: 65 * I },
	shift: { x: 0.1798, z: 0.4032 }, // machine space -> asset origin (footprint centre)
	pivot: 0.5697,
	tower: { origin: [ - 0.4237, - 0.9164 ], yaw: - 10.3, top: 55 * I, placard: 1.1865, bottom: 0.1265 },
	xc: 0.046, // centre plane of the bench
	cam: { x: - 0.5226, dy: - 0.037, dz: 0.018, r: 0.2055, rim: [ - 73, - 287 ], clamp: - 76, lead: 0.012 },
	low: { y: 0.41 }, // L1 axle height
	camPost: { x: - 0.583, z: - 0.005, h: 0.657, w: 3.5 * I, d: 2 * I },
	rail: { y: 0.5117, bend: [ - 0.596, - 0.4 ], end: - 0.583 }, // outer rails, base and upper
	knee: { x: - 0.239, z: - 0.003, h: 0.652, foot: 0.07, corner: 0.262, bend: 0.1 }, // knee post and its tail to the cam post
	inner: { corner: - 0.535, bend: 0.2, at: 0.24 }, // inner upper rail
	brace: - 0.276,
	side: { front: - 0.149, rear: - 0.689, corner: - 0.893, bend: 0.17, end: - 0.061 },
	// bench: ridge line of the pads' undersides, slopes, pad outlines (half widths, lengths from the ridge)
	bench: { y: 0.5959, z: - 0.474, hip: 15.5, chest: 17, gap: 0.018, hipFront: 0.414, chestEnd: 0.562 },
	hipPad: { front: 0.223, rear: 0.174, len: 0.43, t: 0.058 },
	chestPad: { half: 0.15, len: 0.585, t: 0.055 },
	cross: { s: 0.581, half: 0.1 },
	grip: { x: 0.082, collar: [ 0.085, 0.288, - 1.118 ], tip: [ 0.099, 0.128, - 1.052 ], len: 0.165 },
	arm: { x: - 0.386, deg: 1, low: - 0.05, high: 0.4, w: 2 * I, d: 3 * I, rom: 110, start: 11, starts: 5 },
	weight: { x: - 0.397, w: 0.088, t0: 0.0525, t1: 0.2125, half: 0.0465, n: 0.0115 },
	crank: { t: 0.367, len: 0.137, link: 0.088, deg: - 86, positions: 5, built: 5, x: 0.0455, plate: 0.008 },
	link: { t: 0.075, n: 0.093, step: 0.0152, h: 0.034, w: 0.013 },
	roller: { x0: - 0.2255, x1: 0.288, r: 0.062, shaft: 0.0155 },
	shaft: 0.75 * I,
	pin: { r: 0.111, deg: 131, half: 0.0745, x: - 0.493, t: 0.018, plate: - 0.463 }, // start plate: hole circle, first slot, half length, plane, thickness; pin bracket plane
	stop: { y: 0.372, r: 0.011 },
	pitchRadius: PR,
};

const PIV = V( 0, DIM.pivot, 0 );
// arm at rest: AU out along the arm (towards the roller), AN square to it (up)
const AU = yz( DIM.arm.deg ), AN = yz( DIM.arm.deg + 90 );
const AP = ( x, t, n = 0 ) => PIV.clone().addScaledVector( AU, t ).addScaledVector( AN, n ).setX( x );
// bench: HF forward and down along the hip pad, CB back and down along the chest pad, HN / CN square to them (up)
const HF = yz( - DIM.bench.hip ), HN = yz( 90 - DIM.bench.hip ), CB = yz( 180 + DIM.bench.chest ), CN = yz( 90 + DIM.bench.chest );
const RB = V( 0, DIM.bench.y, DIM.bench.z );
const HP = ( s, n, x = DIM.xc ) => RB.clone().addScaledVector( HF, s ).addScaledVector( HN, n ).setX( x );
const CP = ( s, n, x = DIM.xc ) => RB.clone().addScaledVector( CB, s ).addScaledVector( CN, n ).setX( x );

// top plate first: 5 x 10 lb, then 10 x 15 lb = 200 lb; kg labels 5 x 5 + 10 x 7 = 95 kg (both published)
export const PLATES = Array.from( { length: 15 }, ( _, i ) => ( i > 4 ? { lb: 15, kg: 7, length: 0.375 } : { lb: 10, kg: 5, length: 0.255 } ) );
export const DEFAULTS = { curl: 0, selectedPlate: 6, startPosition: 1, anklePad: 4, addOn: 0, units: 'lb', shroud: true, wear: 0.1 };

/** Placard pictograms: thigh with the hamstrings marked, prone figure with the leg straight and curled. */
function pictogram( d ) {

	d( 0, 'mark', - 0.03, 0.026, 0.016, 0.034, 0.024 );
	d( 0, 'red', - 0.024, 0.013, 0.012, 0.02, 0.011 );
	d( 0, 'mark', 0.022, 0.024, 0.012, - 0.03, 0.014 );
	d( 0, 'mark', 0.012, - 0.034, 0.026, - 0.037, 0.008 );
	for ( const b of [ 1, 2 ] ) {

		d( b, 'mark', 0.037, 0.004, 0.0372, 0.004, 0.013 );
		d( b, 'mark', 0.002, 0.009, 0.024, 0.003, 0.013 );
		d( b, 'mark', - 0.002, 0.0075, - 0.0175, 0.0015, 0.01 );
		d( b, 'red', - 0.001, 0.0145, - 0.0155, 0.009, 0.004 );
		d( b, 'mark', 0.023, - 0.005, 0.029, - 0.02, 0.005 );
		d( b, 'mark', - 0.018, - 0.0075, 0.001, - 0.0005, 0.0035 );
		d( b, 'mark', 0.003, - 0.0005, 0.033, - 0.0095, 0.0035 );
		d( b, 'mark', - 0.01, - 0.01, - 0.01, - 0.038, 0.004 );
		d( b, 'mark', 0.012, - 0.008, 0.012, - 0.038, 0.004 );
		d( b, 'mark', - 0.014, - 0.04, 0.03, - 0.04, 0.004 );

	}

	d( 1, 'mark', - 0.021, 0.0, - 0.04, - 0.004, 0.008 );
	d( 1, 'red', - 0.036, - 0.0125, - 0.0358, - 0.0125, 0.008 );
	d( 2, 'mark', - 0.0205, 0.004, - 0.0155, 0.028, 0.008 );
	d( 2, 'red', - 0.024, 0.024, - 0.0238, 0.024, 0.008 );

}

/**
 * @param {object} [options]
 * @param {number} [options.curl=0]           stroke 0 (legs straight, cam on its stop) .. 1 (heels to the seat)
 * @param {number} [options.selectedPlate=6]  pin position = plates lifted (1..15)
 * @param {number} [options.startPosition=1]  range-of-motion pin, 1 (full 110 deg) .. 5 (starts 44 deg further up)
 * @param {number} [options.anklePad=4]       roller position on its crank, 1 (short shins) .. 5 (long shins)
 * @param {number} [options.addOn=0]          5 lb add-on weights dropped onto the stack (0..2)
 * @param {'lb'|'kg'} [options.units='lb']    plate numbers
 * @param {boolean} [options.shroud=true]     frosted panel behind the stack
 * @param {number} [options.wear=0.1]         powder-coat edge wear
 * @param {string|object} [options.finish]    finish spec
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM, AR = D.arm, CM = D.cam, CK = D.crank, LK = D.link, RO = D.roller, PN = D.pin, KN = D.knee, BE = D.bench, XC = D.xc;
	const units = o.units === 'kg' ? 'kg' : 'lb';
	const root = new THREE.Group();
	root.name = 'lying-leg-curl';
	const host = new THREE.Group();
	host.name = 'machine';
	host.position.set( D.shift.x, 0, D.shift.z );
	root.add( host );
	const ud = root.userData;
	ud.options = { ...o, units, shroud: !! o.shroud };

	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.42, wear: o.wear } } ],
		arm: [ 'arm', { seed: 2, params: { roughness: 0.42, wear: o.wear } } ],
		zinc: [ 'hardware', { seed: 4 } ],
		rubber: [ 'rubber', { seed: 5 } ],
		cap: [ 'plastic', { seed: 6, params: { roughness: 0.5 } } ],
		sheave: [ 'sheaves', { seed: 7, params: { roughness: 0.4 } } ],
		grip: [ 'grips', { seed: 8, params: { roughness: 0.7 } } ],
		mark: [ 'labels', { seed: 9, params: { roughness: 0.45 } } ],
		placard: [ 'placard', { seed: 10, params: { roughness: 0.5 } } ],
		red: [ 'accent', { seed: 11, params: { roughness: 0.45 } } ],
	};
	const kit = createKit( { screw: 16, washer: 18, corner: 4 } ), { bb, boxAt, bolt, weld, tube, foot, pulley, basis, vinylMesh, placePad, flangeBearing, axisDecal, collar, gripBar } = kit;
	const frame = new PartBin(), cam = new PartBin(), arm = new PartBin(), crank = new PartBin(), link = new PartBin();
	/** Weld bead round a shaft along X. */
	const ring = ( bin, key, c, r, k = 14 ) => bin.add( key, createWeldBeadGeometry( Array.from( { length: k }, ( _, i ) => c.clone().addScaledVector( Y, r * Math.cos( i / k * 2 * Math.PI ) ).addScaledVector( Z, r * Math.sin( i / k * 2 * Math.PI ) ) ), { radius: 0.003, segments: 4 } ) );
	const digits = ( bin, key, txt, h, m ) => G.stencilTextShapes( txt, h, { weight: 1.3, spacing: 0.16 } ).forEach( ( g ) => bin.add( key, new THREE.ShapeGeometry( new THREE.Shape( g.outer ), 3 ), m ) );
	const cross = ( a, b ) => new THREE.Vector3().crossVectors( a, b );
	const polar = ( r, deg ) => { const p = yz( deg ); return [ p.z * r, p.y * r ]; };

	// ---- tower (turned towards the user) -------------------------------------------------------------------
	const TW = D.tower, TM = new THREE.Matrix4().makeRotationY( TW.yaw * D2R ).setPosition( TW.origin[ 0 ], 0, TW.origin[ 1 ] );
	const tower = buildTower( kit, frame, { matrix: TM, top: TW.top, placard: TW.placard, plates: PLATES, units, bottom: TW.bottom, shroud: o.shroud, pictogram } );
	const stack = tower.stack;
	{

		// the shroud's clips and screws never move: merged into the frame's meshes (two draw calls less)
		tower.group.updateMatrixWorld( true );
		const fixed = [];
		tower.group.traverse( ( m ) => { if ( m.isMesh && /shroud \((clip|bolt)\)/.test( m.name ) ) fixed.push( m ); } );
		for ( const m of fixed ) { frame.add( /clip/.test( m.name ) ? 'cap' : 'zinc', m.geometry, m.matrixWorld ); m.removeFromParent(); }

	}

	host.add( tower.group );
	const postFace = ( d ) => ( { point: tower.point( V( 0, 0, tower.faceF + d ) ), normal: tower.dir( Z ) } ); // front face of the front post

	// ---- cam post, outer rails (base and upper), knee post with its tail, inner rail, brace ---------------------------------------
	const yB = FLOOR + 1.5 * I, topB = FLOOR + 3 * I, PO = D.camPost, RA = D.rail, yR = RA.y;
	const L1 = tower.cable.drop.clone().setY( D.low.y ).setX( CM.x ).add( V( 0, 0, PR ) );
	{

		tube( frame, 'frame', [ V( PO.x, FLOOR, PO.z ), V( PO.x, PO.h, PO.z ) ], Z, PO.w, PO.d, { caps: [ 'end' ] } );
		weld( frame, 'frame', V( PO.x, FLOOR + 0.001, PO.z ), Y, Z, PO.w, PO.d );
		foot( frame, PO.x + 0.012, PO.z + 0.022, 0.158, 0.09, [ [ - 0.061, 0.012 ], [ 0.061, 0.012 ] ] );
		flangeBearing( frame, V( PO.x - PO.d / 2, D.pivot, 0 ), - 1, 71, 0.0525, 0.0196 );
		const zR = PO.z - PO.w / 2;
		for ( const y of [ yB, yR ] ) {

			const u0 = tower.point( V( tower.nc - I, y, tower.faceF - 0.02 ) ), u1 = V( RA.bend[ 0 ], y, RA.bend[ 1 ] ), u2 = V( RA.end, y, zR + 0.002 );
			tube( frame, 'frame', [ u0, u1, u2 ], Y, 3 * I, 2 * I, { bend: 0.18, seg: 12, cutStart: postFace( - 0.002 ) } );
			weld( frame, 'frame', u0.clone().addScaledVector( tower.dir( Z ), 0.05 ), u1.clone().sub( u0 ).normalize(), Y, 3 * I, 2 * I, postFace( 0.001 ) );
			weld( frame, 'frame', u2, u2.clone().sub( u1 ).normalize(), Y, 3 * I, 2 * I, { point: V( 0, 0, zR - 0.001 ), normal: Z } );

		}

		// knee post: upright with the near bearing; below it bends away and runs down to the cam post's foot
		const xi = PO.x + PO.d / 2, k1 = V( KN.x, KN.corner, KN.z ), kd = k1.clone().sub( V( xi, KN.foot, KN.z ) ).normalize(), k0 = V( xi, KN.foot, KN.z ).addScaledVector( kd, - 0.03 );
		tube( frame, 'frame', [ k0, k1, V( KN.x, KN.h, KN.z ) ], Z, 3 * I, 2 * I, { bend: KN.bend, seg: 18, caps: [ 'end' ], cutStart: { point: V( xi - 0.002, 0, 0 ), normal: X } } );
		weld( frame, 'frame', k0.clone().addScaledVector( kd, 0.06 ), kd, Z, 3 * I, 2 * I, { point: V( xi + 0.001, 0, 0 ), normal: X } );
		const bd = 85;
		flangeBearing( frame, V( KN.x - I, D.pivot, 0 ), - 1, bd, 0.0542 );
		for ( const k of [ - 0.0542, 0.0542 ] ) bolt( frame, V( KN.x + I, D.pivot, 0 ).addScaledVector( yz( bd ), k ), X );
		axisDecal( frame, V( KN.x + I, D.pivot, 0 ), 1 );

		// inner upper rail: from the tower post's inner side, round to the back of the knee post
		const IN = D.inner, q = tower.point( V( 0, yR, IN.at ) ), c = V( KN.x, yR, IN.corner ), qd = c.clone().sub( q ).normalize(), zK = KN.z - 1.5 * I;
		const side = ( d ) => ( { point: tower.point( V( d, 0, 0 ) ), normal: tower.dir( X ) } );
		tube( frame, 'frame', [ q.clone().addScaledVector( qd, - 0.05 ), c, V( KN.x, yR, zK + 0.002 ) ], Y, 3 * I, 2 * I, { bend: IN.bend, seg: 20, cutStart: side( - 0.002 ) } );
		weld( frame, 'frame', q.clone().addScaledVector( qd, 0.06 ), qd, Y, 3 * I, 2 * I, side( 0.001 ) );
		weld( frame, 'frame', V( KN.x, yR, zK - 0.001 ), Z, Y, 3 * I, 2 * I );
		// brace between the two upper rails
		const f = ( D.brace - RA.bend[ 1 ] ) / ( zR - RA.bend[ 1 ] ), xo = RA.bend[ 0 ] + ( RA.end - RA.bend[ 0 ] ) * f + I, xn = KN.x - I, yb = yR + 1.5 * I - 0.013;
		frame.add( 'frame', boxAt( ( xo + xn ) / 2, yb, D.brace, xn - xo + 0.002, 0.0159, 0.0159, 0.0022 ) );
		for ( const [ x, s ] of [ [ xo, 1 ], [ xn, - 1 ] ] ) weld( frame, 'frame', V( x + s * 0.0008, yb, D.brace ), X, Y, 0.0159, 0.0159, undefined, 0.0026 );

		// guard plate with a warning triangle, hanging from the outer edge of the upper rail in front of the cam
		const warn = ( at, u, y, s ) => {

			const P = ( l ) => at.clone().setX( at.x + s * l );
			const tri = ( key, r, l ) => flat( frame, key, rounded( [ [ - r, y - r * 0.6, r * 0.18 ], [ r, y - r * 0.6, r * 0.18 ], [ 0, y + r * 1.1, r * 0.18 ] ], 3 ), P( l ), u, Y, 0.0005, [], 0 );
			tri( 'mark', 0.021, 0.0003 );
			tri( 'placard', 0.0172, 0.0006 );
			flat( frame, 'mark', [ [ - 0.0014, y - 0.002 ], [ 0.0014, y - 0.002 ], [ 0.0022, y + 0.009 ], [ - 0.0022, y + 0.009 ] ], P( 0.0009 ), u, Y, 0.0005, [], 0 );
			flat( frame, 'mark', [ [ - 0.0016, y - 0.0075 ], [ 0.0016, y - 0.0075 ], [ 0.0016, y - 0.0045 ], [ - 0.0016, y - 0.0045 ] ], P( 0.0009 ), u, Y, 0.0005, [], 0 );

		};

		const r1 = V( RA.bend[ 0 ], 0, RA.bend[ 1 ] ), r2 = V( RA.end, 0, zR ), ru = r2.clone().sub( r1 ).normalize(), at = r1.clone().lerp( r2, ( - 0.118 - r1.z ) / ( r2.z - r1.z ) ).add( V( - I + 0.004, 0, 0 ) );
		flat( frame, 'frame', rounded( [ [ - 0.067, 0.322, 0.01 ], [ - 0.067, yR - 1.5 * I + 0.003, 0 ], [ 0.067, yR - 1.5 * I + 0.003, 0 ], [ 0.067, 0.322, 0.01 ] ] ), at, ru, Y, 0.005 );
		frame.add( 'frame', roundTubeGeometry( [ - 0.064, 0.064 ].map( ( t ) => at.clone().addScaledVector( ru, t ).add( V( 0.004, yR - 1.5 * I - 0.0005, 0 ) ) ), 0.0028, 8 ) );
		warn( at.clone().setX( at.x - 0.0025 ), ru, 0.391, - 1 );

		// L1 between two cheek plates welded to the tower post
		const gap = 0.0062, pt = 0.1875 * I, hs = 0.0115 + gap + pt, faceZ = ( x ) => { const p = tower.point( V( 0, 0, tower.faceF ) ), d = tower.dir( X ); return p.z + ( x - p.x ) / d.x * d.z; }, ly = D.low.y;
		pulley( frame, { name: 'L1', segments: 40, housing: 'none', housingGap: gap, boltSpan: hs }, L1, X, Y );
		for ( const s of [ - 1, 1 ] ) {

			const x = CM.x + s * ( hs - pt / 2 ), zr = faceZ( x ) - 0.001;
			flat( frame, 'frame', rounded( [ [ zr, ly + 0.047, 0 ], [ zr, ly - 0.06, 0.004 ], [ L1.z + 0.066, ly - 0.056, 0.012 ], [ L1.z + 0.066, ly + 0.042, 0.012 ] ] ), V( x, 0, 0 ), Z, Y, pt );
			frame.add( 'frame', roundTubeGeometry( [ V( x, ly - 0.056, zr + 0.0022 ), V( x, ly + 0.043, zr + 0.0022 ) ], 0.0034, 8 ) );

		}

	}

	// ---- bench: base rail, two posts, bent pad rail, cross bar with the hand grips, pads ---------------------------------------------
	{

		const SD = D.side, g = BE.gap, nR = - g - I, zL = SD.front - 1.5 * I, fx = tower.nc + 1.5 * I;
		const inFace = ( d ) => ( { point: tower.point( V( fx + 0.0064 + d, 0, 0 ) ), normal: neg( tower.dir( X ) ) } );
		const e = tower.point( V( fx, yB, SD.end ) ), c = V( XC, yB, SD.corner ), ed = e.clone().sub( c ).normalize();
		tube( frame, 'frame', [ V( XC, yB, zL + 0.002 ), c, e ], Y, 3 * I, 2 * I, { bend: SD.bend, seg: 26, cutEnd: inFace( - 0.001 ) } );
		weld( frame, 'frame', V( XC, yB, zL - 0.001 ), Z, Y, 3 * I, 2 * I );
		// flange bolted to the stack base rail
		const fm = ( z ) => tower.point( V( fx + 0.0032, yB, SD.end + z ) );
		frame.add( 'frame', bb( 0.17, 2.8 * I, 0.0064, 0.0012 ), basis( fm( 0 ), neg( tower.dir( Z ) ), Y, tower.dir( X ) ) );
		weld( frame, 'frame', e.clone().addScaledVector( ed, - 0.05 ), ed, Y, 3 * I, 2 * I, inFace( 0.001 ) );
		for ( const z of [ - 0.065, 0.065 ] ) bolt( frame, fm( z ).addScaledVector( tower.dir( X ), 0.0032 ), tower.dir( X ) );
		// front leg on a turned foot, rear post on the rail, foot under the rail
		const under = ( P, N, d ) => ( { point: P( 0, nR - I + d ), normal: N } );
		tube( frame, 'frame', [ V( XC, FLOOR, SD.front ), V( XC, 0.5, SD.front ) ], X, 2 * I, 3 * I, { cutEnd: under( HP, HN, 0.002 ) } );
		weld( frame, 'frame', V( XC, FLOOR + 0.001, SD.front ), Y, X, 2 * I, 3 * I );
		weld( frame, 'frame', V( XC, 0.4, SD.front ), Y, X, 2 * I, 3 * I, under( HP, HN, - 0.001 ) );
		const turned = new THREE.Matrix4().makeRotationY( 36 * D2R ).setPosition( XC - 0.002, 0, SD.front );
		foot( { add: ( k, geo, m ) => frame.add( k, geo, m ? turned.clone().multiply( m ) : turned ) }, 0, 0, 0.17, 0.084, [ [ - 0.066, 0 ], [ 0.066, 0 ] ] );
		tube( frame, 'frame', [ V( XC, topB - 0.002, SD.rear ), V( XC, 0.55, SD.rear ) ], X, 2 * I, 3 * I, { cutEnd: under( CP, CN, 0.002 ) } );
		weld( frame, 'frame', V( XC, topB + 0.001, SD.rear ), Y, X, 2 * I, 3 * I );
		weld( frame, 'frame', V( XC, 0.42, SD.rear ), Y, X, 2 * I, 3 * I, under( CP, CN, - 0.001 ) );
		foot( frame, XC + 0.024, SD.rear + 0.012, 0.158, 0.08, [ [ 0.06, 0 ], [ - 0.06, 0 ] ] );

		// pad rail: one tube bent under the ridge
		const half = ( BE.hip + BE.chest ) / 2, rc = RB.clone().addScaledVector( yz( 90 + ( BE.chest - BE.hip ) / 2 ), nR / Math.cos( half * D2R ) ).setX( XC );
		tube( frame, 'frame', [ HP( BE.hipFront, nR ), rc, CP( BE.chestEnd, nR ) ], X, 2 * I, 2 * I, { bend: 0.09, seg: 12, caps: [ 'start' ] } );
		// cross bar at the head end
		const CR = D.cross, cs = CR.s - 0.75 * I;
		tube( frame, 'frame', [ CP( CR.s, nR, XC - CR.half ), CP( CR.s, nR, XC + CR.half ) ], CB, 1.5 * I, 2 * I, { caps: [ 'start', 'end' ] } );
		weld( frame, 'frame', CP( cs - 0.001, nR ), CB, X, 2 * I, 2 * I );
		// tie: short tube from the pad rail to a flange bolted through the knee-side rail
		const TZ = - 0.27, xf = KN.x + I, ft = 0.0064, yT = D.rail.y, ty = HP( 0, nR ).y + HF.y / HF.z * ( TZ - HP( 0, nR ).z );
		tube( frame, 'frame', [ V( xf + ft - 0.001, ty, TZ ), V( XC - I + 0.002, ty, TZ ) ], Y, 1.5 * I, 1.5 * I );
		weld( frame, 'frame', V( xf + ft + 0.0005, ty, TZ ), X, Y, 1.5 * I, 1.5 * I );
		weld( frame, 'frame', V( XC - I - 0.0005, ty, TZ ), neg( X ), Y, 1.5 * I, 1.5 * I );
		frame.add( 'frame', bb( ft, 2.9 * I, 0.144, 0.0014 ), new THREE.Matrix4().setPosition( xf + ft / 2 - 0.0002, yT, - 0.277 ) );
		for ( const z of [ - 0.221, - 0.333 ] ) for ( const s of [ - 1, 1 ] ) bolt( frame, V( s > 0 ? xf + ft - 0.0002 : KN.x - I, yT - 0.008, z ), V( s, 0, 0 ) );
		// pad brackets: cross plates between rail and pads, screwed into the pads from below
		for ( const [ P, u, n, s, w ] of [ [ HP, HF, HN, 0.335, 0.075 ], [ HP, HF, HN, 0.085, 0.075 ], [ CP, CB, CN, 0.075, 0.075 ], [ CP, CB, CN, 0.31, 0.075 ], [ CP, CB, CN, 0.505, 0.075 ] ] ) {

			const t = 0.0064;
			flat( frame, 'frame', rounded( [ [ - w, - 0.02, 0.014 ], [ w, - 0.02, 0.014 ], [ w, 0.02, 0.014 ], [ - w, 0.02, 0.014 ] ] ), P( s, - t / 2 ), X, u, t );
			frame.add( 'frame', bb( 1.5 * I, g - t + 0.001, 0.034, 0.001 ), basis( P( s, - ( g + t ) / 2 ), X, n, cross( X, n ) ) );
			for ( const k of [ - 1, 1 ] ) {

				bolt( frame, P( s, - t, XC + k * 0.054 ), neg( n ) );
				frame.add( 'frame', roundTubeGeometry( [ P( s - 0.015, - g - 0.0004, XC + k * 0.0195 ), P( s + 0.015, - g - 0.0004, XC + k * 0.0195 ) ], 0.0024, 8 ) );

			}

		}

		// hand grips: bent bars welded to the back of the cross bar
		const GR = D.grip, s1 = CR.s + 0.75 * I;
		for ( const s of [ - 1, 1 ] ) {

			const p0 = CP( s1 - 0.003, nR, XC + s * GR.x ), co = V( XC + s * GR.collar[ 0 ], GR.collar[ 1 ], GR.collar[ 2 ] ), tip = V( XC + s * GR.tip[ 0 ], GR.tip[ 1 ], GR.tip[ 2 ] ), up = co.clone().sub( tip ).normalize();
			const h = p0.clone().sub( co ).dot( CN ) / up.dot( CN ), corner = co.clone().addScaledVector( up, h ); // where the grip line meets the outgoing bar
			gripBar( { add: ( k, geo, m ) => frame.add( k === 'mark' ? 'zinc' : k, geo, m ) }, bentPath( [ p0, corner, tip ], 0.055, 12 ), GR.len );
			const r = 0.0135, w = CP( s1 + 0.0012, nR, XC + s * GR.x );
			frame.add( 'frame', createWeldBeadGeometry( Array.from( { length: 18 }, ( _, i ) => w.clone().addScaledVector( X, r * Math.cos( i / 9 * Math.PI ) ).addScaledVector( CN, r * Math.sin( i / 9 * Math.PI ) ) ), { radius: 0.003, segments: 4 } ) );

		}

		// pads: hip pad narrows towards the ridge, chest pad is straight
		const HI = D.hipPad, CH = D.chestPad, lap = 0.004;
		const hip = outlinePad( { outline: rounded( [ [ HI.front, HI.len, 0.056 ], [ HI.rear, - lap, 0.043 ], [ - HI.rear, - lap, 0.043 ], [ - HI.front, HI.len, 0.056 ] ], 10 ), thickness: HI.t, edge: 0.02, roll: 0.0185, crown: 0.0035, step: 0.012 } );
		const chest = outlinePad( { outline: rounded( [ [ CH.half, lap, 0.043 ], [ CH.half, - CH.len, 0.05 ], [ - CH.half, - CH.len, 0.05 ], [ - CH.half, lap, 0.043 ] ], 10 ), thickness: CH.t, edge: 0.02, roll: 0.0185, crown: 0.0035, step: 0.012 } );
		host.add( vinylMesh( G.mergeAll( [ placePad( frame, hip, basis( HP( 0, 0 ), X, HN, HF ) ), placePad( frame, chest, basis( CP( 0, 0 ), X, CN, neg( CB ) ) ) ], 'bench pads' ), 'bench', 12 ) );

	}

	// ---- shaft, cam, start plate, stop bar (all keyed to the shaft) --------------------------------------------------------------
	const F = leverFrame( { pivot: PIV.clone(), axis: neg( X ), ref: Z, out: X } ); // positive angle: the roller swings up and over
	const camC = V( CM.x, D.pivot + CM.dy, CM.dz );
	const radial = yz( CM.clamp ), along = yz( CM.clamp + 90 ); // along: up the cam's front, away from the incoming cable
	const camEnd = camC.clone().addScaledVector( radial, CM.r ).addScaledVector( along, CM.lead );
	const xArmL = AR.x + AR.w / 2, xArmR = AR.x - AR.w / 2;
	{

		const rs = D.shaft, hub = V( CM.x, D.pivot, 0 ), nut = V( PO.x - PO.d / 2 - 0.0306, D.pivot, 0 ), xEnd = KN.x + 0.02;
		cam.add( 'zinc', cylY( rs, xEnd - nut.x, { chamfer: 0.0012, seg: 40 } ), alongAxis( nut, X ) );
		cam.add( 'zinc', G.createHexNutGeometry( { acrossFlats: 0.0365, height: 0.0115, boreRadius: 0.012 } ), alongAxis( nut, neg( X ) ) );
		cam.add( 'zinc', cylY( 0.012, 0.0145, { seg: 24 } ), alongAxis( nut, neg( X ) ) );
		// disc: circle under the cable groove, cut off straight at the front
		const rd = CM.r - 0.0055, sh = [];
		for ( let k = 0; k <= 64; k ++ ) sh.push( polar( rd, CM.rim[ 0 ] + ( CM.rim[ 1 ] - CM.rim[ 0 ] ) * k / 64 ) );
		const oz = - CM.dz, oy = - CM.dy; // shaft centre seen from the disc centre
		flat( cam, 'arm', sh, camC, Z, Y, 0.0075, [ [ oz, oy, rs + 0.0003 ], [ - 0.07, - 0.085, 0.0075 ], [ 0.02, - 0.115, 0.0055 ], [ 0.025, 0.135, 0.0055 ] ], 0.001 );
		const rr = CM.r - CABLE_D / 2 - 0.0002, hw = 0.008, gw = 0.0036, top = CM.r + 0.0055;
		const profile = [ [ CM.r - 0.0115, - hw + 0.001 ], [ CM.r - 0.0105, - hw ], [ top - 0.001, - hw ], [ top, - hw + 0.001 ], [ top, - gw - 0.0022 ], [ rr + 0.0018, - gw ], [ rr, - gw + 0.0022 ], [ rr, gw - 0.0022 ], [ rr + 0.0018, gw ], [ top, gw + 0.0022 ], [ top, hw - 0.001 ], [ top - 0.001, hw ], [ CM.r - 0.0105, hw ], [ CM.r - 0.0115, hw - 0.001 ] ];
		cam.add( 'arm', arcSweep( profile, CM.rim[ 1 ], CM.rim[ 0 ], 72 ), new THREE.Matrix4().makeTranslation( camC.x, camC.y, camC.z ) );
		cam.add( 'arm', ringY( 0.029, rs + 0.0003, 0.026, { seg: 40 } ), alongAxis( hub.clone().setX( CM.x - 0.004 ), X ) );
		ring( cam, 'arm', hub.clone().setX( CM.x + 0.0045 ), 0.029 );
		collar( cam, V( CM.x + 0.0231, D.pivot, 0 ), X, 0.0295, rs + 0.0002, 0.016, 'zinc' );
		cam.add( 'arm', ringY( 0.0245, rs + 0.0002, xArmR - 0.0115 - ( CM.x + 0.0396 ), { seg: 36, chamfer: 0.001 } ), alongAxis( V( CM.x + 0.0396, D.pivot, 0 ), X ) ); // spacer sleeve, cam to arm
		// clamp: lugs on the disc, swaged cable end pinned between them
		const lug = camEnd.clone().addScaledVector( along, 0.008 );
		for ( const s of [ - 1, 1 ] ) {

			const m = camC.clone().addScaledVector( radial, CM.r ).addScaledVector( along, CM.lead + 0.004 );
			flat( cam, 'arm', rounded( [ [ - 0.034, - 0.018, 0.004 ], [ 0.011, - 0.012, 0.006 ], [ 0.011, 0.016, 0.008 ], [ - 0.034, 0.018, 0.004 ] ] ), m.setX( CM.x + s * 0.0088 ), radial, along, 0.0048 );
			cam.add( 'arm', bb( 0.018, 0.026, 0.0034, 0.0006 ), basis( m.clone().addScaledVector( radial, - 0.0245 ).setX( CM.x + s * 0.0052 ), radial, along, cross( radial, along ) ) );
			bolt( cam, lug.clone().setX( CM.x + s * 0.0112 ), V( s, 0, 0 ), true );

		}

		cam.add( 'zinc', cylY( 0.0045, 0.0224, { seg: 16 } ), alongAxis( lug.clone().setX( CM.x - 0.0112 ), X ) );
		cam.add( 'zinc', G.revolveProfile( [ [ 0.0001, - 0.012 ], [ 0.005, - 0.012 ], [ 0.0056, - 0.011 ], [ 0.0056, 0.013 ], [ 0.0048, 0.014 ], [ 0.0001, 0.014 ] ], { segments: 20, creaseAngle: 40 } ), alongAxis( camEnd, along ) );

		// start plate on the cam's inner side: five numbered slots, two spacers with through bolts
		const mid = PN.deg + AR.start * ( AR.starts - 1 ) / 2, pu = yz( mid - 90 ), pv = yz( mid ), pc = PIV.clone().addScaledVector( pv, PN.r ).setX( PN.x ), w = 0.024; // pu: up and forward along the plate, pv: away from the shaft
		const plate = G.roundedRectShape( 2 * PN.half + 0.032, 2 * w, 0.012, 5 ), at = ( k ) => PIV.clone().addScaledVector( yz( PN.deg + AR.start * k ), PN.r ).setX( PN.x );
		for ( let k = 0; k < AR.starts; k ++ ) {

			const r = at( k ).sub( pc );
			plate.holes.push( new THREE.Path( G.roundedRectShape( 0.0128, 0.026, 0.0062, 4 ).getPoints( 4 ).map( ( p ) => p.clone().add( new THREE.Vector2( r.dot( pu ), - 0.0065 ) ) ).reverse() ) );

		}

		cam.add( 'cap', G.createPlateGeometry( plate, { thickness: PN.t, bevel: 0.0012, bevelSegments: 1, curveSegments: 6 } ), basis( pc, pu, pv, neg( X ) ) );
		const bolts = [ - 1, 1 ].map( ( s ) => pc.clone().addScaledVector( pu, s * PN.half ) ), sx = PN.x - PN.t / 2, cx = CM.x + 0.0037;
		for ( const p of bolts ) {

			cam.add( 'zinc', cylY( 0.0095, sx - cx + 0.0004, { seg: 20 } ), alongAxis( p.clone().setX( cx - 0.0002 ), X ) );
			bolt( cam, p.clone().setX( PN.x + PN.t / 2 ), X, true );

		}

		bolt( cam, bolts[ 1 ].clone().setX( CM.x - 0.0037 ), neg( X ) );
		for ( let k = 0; k < AR.starts; k ++ ) { const r = at( k ).sub( pc ); digits( cam, 'zinc', String( k + 1 ), 0.0085, basis( pc.clone().addScaledVector( pu, r.dot( pu ) ).addScaledVector( pv, 0.0145 ).setX( PN.x + PN.t / 2 + 0.0004 ), neg( pu ), pv, X ) ); }

		// stop bar through the cam; it rests on a rubber pad on the front of the cam post
		const ST = D.stop, zf = PO.z + PO.w / 2, pad = 0.004, zc = zf + pad + 0.0003 + ST.r, xo = PO.x - 0.012, xi = CM.x - 0.0036;
		cam.add( 'zinc', cylY( ST.r, xi - xo, { seg: 24, chamfer: 0.0015 } ), alongAxis( V( xo, ST.y, zc ), X ) );
		ring( cam, 'arm', V( xi - 0.0008, ST.y, zc ), ST.r, 10 );
		bolt( cam, V( CM.x + 0.0037, ST.y, zc ), X );
		ud.stopPoint = V( PO.x, ST.y, zf + pad + 0.0003 );
		ud.stopNormal = Z.clone();
		frame.add( 'rubber', boxAt( PO.x + 0.002, ST.y, zf + pad / 2 - 0.0002, 0.036, 0.034, pad + 0.0004, 0.001 ) );

	}

	const camGroup = new THREE.Group();
	camGroup.name = 'cam';
	camGroup.position.copy( PIV );
	camGroup.add( ...binMeshes( cam, 'cam', tags, PIV ) );
	host.add( camGroup );

	// ---- arm: tube on a bearing hub, counterweight, start-position pin with its pull knob ------------------------------------------------
	const K = AP( 0, CK.t ), CD = yz( CK.deg ); // crank pivot; pivot -> roller at the built position
	{

		const W = D.weight;
		tube( arm, 'arm', [ AP( AR.x, AR.low ), AP( AR.x, AR.high ) ], X, AR.w, AR.d, { caps: [ 'end' ] } );
		const lenL = KN.x - I - 0.0292 - xArmL;
		for ( const [ f, s, len ] of [ [ xArmL, 1, lenL ], [ xArmR, - 1, 0.0058 ] ] ) {

			arm.add( 'arm', ringY( 0.0335, D.shaft + 0.0004, len, { seg: 40 } ), alongAxis( V( f - s * 0.001, D.pivot, 0 ), V( s, 0, 0 ) ) );
			ring( arm, 'arm', V( f + s * 0.0008, D.pivot, 0 ), 0.0335 );

		}

		arm.add( 'zinc', ringY( 0.0285, D.shaft + 0.0003, 0.0045, { seg: 36 } ), alongAxis( V( xArmL + lenL - 0.0014, D.pivot, 0 ), X ) );
		// counterweight: side plate on the tube, black block bolted to it
		const fx = xArmL + 0.004, f0 = - 0.036, f1 = - W.t1, fn = 0.004, fh = 0.0385, wx = W.x - W.w / 2;
		arm.add( 'arm', bb( 0.0078, 2 * fh, f0 - f1, 0.0015 ), basis( AP( fx, ( f0 + f1 ) / 2, fn ), X, AN, AU ) );
		arm.add( 'cap', bb( fx - 0.0039 - wx, 2 * W.half, W.t1 - W.t0, 0.005, 4 ), basis( AP( ( fx - 0.0039 + wx ) / 2, - ( W.t0 + W.t1 ) / 2, W.n ), X, AN, AU ) );
		arm.add( 'arm', roundTubeGeometry( [ AP( xArmL + 0.0012, f0 + 0.001, fn - fh + 0.004 ), AP( xArmL + 0.0012, f0 + 0.001, fn + fh - 0.006 ) ], 0.003, 8 ) );
		for ( const t of [ - 0.085, - 0.185 ] ) bolt( arm, AP( fx + 0.0039, t, 0.012 + t * 0.06 ), X );

		// start-position pin: round bar across the arm's top, plate on its end, pin through the plate with a pull knob
		const pin = PIV.clone().addScaledVector( yz( PN.deg ), PN.r ), T0 = AP( 0, - 0.028, 0.061 ), d = pin.clone().sub( T0 ), L = d.length(), xp = PN.plate, pt = 0.009;
		d.normalize();
		arm.add( 'arm', cylY( 0.0165, AR.x + 0.02 - xp, { seg: 32, chamfer: 0.0012 } ), alongAxis( T0.clone().setX( xp ), X ) );
		arm.add( 'arm', bb( 0.034, 0.018, 0.026, 0.0015 ), basis( AP( AR.x, - 0.028, 0.0455 ), X, AN, AU ) );
		flat( arm, 'arm', rounded( [ [ - 0.023, - 0.023, 0.008 ], [ L + 0.019, - 0.021, 0.008 ], [ L + 0.019, 0.021, 0.008 ], [ - 0.023, 0.023, 0.008 ] ] ), T0.clone().setX( xp ), d, cross( X, d ), pt, [ [ L, 0, 0.0062 ] ] );
		ring( arm, 'arm', T0.clone().setX( xp + pt / 2 + 0.0008 ), 0.0165 );
		arm.add( 'zinc', cylY( 0.0056, 0.074, { seg: 20, chamfer: 0.001 } ), alongAxis( pin.clone().setX( PN.x - 0.006 ), X ) );
		arm.add( 'zinc', ringY( 0.0105, 0.0058, xp - pt / 2 - ( PN.x + 0.012 ), { seg: 28, chamfer: 0.001 } ), alongAxis( pin.clone().setX( PN.x + 0.012 ), X ) );
		arm.add( 'zinc', ringY( 0.0135, 0.0058, 0.015, { seg: 28, chamfer: 0.001 } ), alongAxis( pin.clone().setX( xp + pt / 2 - 0.0003 ), X ) );
		arm.add( 'cap', G.revolveProfile( [ [ 0.0001, 0 ], [ 0.0105, 0 ], [ 0.0118, 0.003 ], [ 0.0142, 0.014 ], [ 0.0185, 0.024 ], [ 0.0192, 0.0275 ], [ 0.0182, 0.031 ], [ 0.0145, 0.033 ], [ 0.0001, 0.034 ] ], { segments: 32, creaseAngle: 40 } ), alongAxis( pin.clone().setX( xp + 0.0335 ), X ) );
		// five holes for the ankle pad plunger under the link bracket
		for ( let k = 0; k < CK.positions; k ++ ) arm.add( 'cap', cylY( 0.006, 0.0006, { seg: 18 } ), alongAxis( AP( AR.x, LK.t - 0.0295 + k * LK.step, AR.d / 2 ), AN ) );
		// black plugs in the slots along the arm's top
		for ( const t of [ 0.14, 0.237, 0.334 ] ) arm.add( 'cap', G.createPlateGeometry( G.roundedRectShape( 0.0145, 0.032, 0.0055, 4 ), { thickness: 0.0016, bevel: 0.0004, bevelSegments: 1, curveSegments: 5 } ), basis( AP( AR.x, t, AR.d / 2 + 0.0006 ), X, neg( AU ), AN ) );

	}

	const armGroup = new THREE.Group();
	armGroup.name = 'curl arm';
	armGroup.position.copy( PIV );
	armGroup.add( ...binMeshes( arm, 'curl arm', tags, PIV ) );
	host.add( armGroup );

	// ---- link: bar over the arm with a bracket and a pull knob near the knee; slides in five steps and turns the crank ----------------------------
	const linkB = AP( AR.x, LK.t, LK.n ), cr1 = K.clone().addScaledVector( CD, - CK.link ).setX( AR.x ), linkV = cr1.clone().sub( linkB ), linkL = linkV.length(), LU = linkV.clone().divideScalar( linkL );
	const linkGroup = new THREE.Group();
	linkGroup.name = 'ankle pad link';
	linkGroup.position.copy( linkB ).sub( PIV );
	armGroup.add( linkGroup );
	{

		const LN = cross( LU, X ), lp = ( t, n, x = 0 ) => linkB.clone().addScaledVector( LU, t ).addScaledVector( LN, n ).setX( AR.x + x ), lm = ( p ) => basis( p, X, LN, cross( X, LN ) );
		tube( link, 'cap', [ lp( 0, 0 ), lp( linkL, 0 ) ], X, LK.w, LK.h, { radius: 0.003 } );
		for ( const t of [ 0, linkL ] ) link.add( 'cap', cylY( LK.h / 2, LK.w, { seg: 32, chamfer: 0.0012 } ), alongAxis( lp( t, 0, - LK.w / 2 ), X ) ); // eyes on the bar's ends
		// bracket over the slots in the arm: two cheeks inside the arm's width, pin through the bar's eye, lower cross pin, base of the plunger
		const ch = 0.0036, xc = AR.w / 2 - 0.0025 - ch / 2, PT = - 0.0295;
		for ( const s of [ - 1, 1 ] ) {

			flat( link, 'cap', rounded( [ [ 0.0145, 0.0135, 0.0125 ], [ 0.0145, - 0.011, 0.012 ], [ - 0.023, - 0.0475, 0.009 ], [ - 0.046, - 0.0475, 0.009 ], [ - 0.049, 0.002, 0.004 ], [ - 0.016, 0.004, 0.006 ], [ - 0.0115, 0.0135, 0.008 ] ] ), lp( 0, 0, s * xc ), LU, LN, ch );
			for ( const [ t, n, r ] of [ [ 0, 0, 0.0078 ], [ - 0.0345, - 0.0375, 0.0064 ] ] ) link.add( 'zinc', cylY( r, 0.004, { seg: 24, chamfer: 0.0012 } ), alongAxis( lp( t, n, s * ( xc + ch / 2 - 0.0002 ) ), V( s, 0, 0 ) ) );
			link.add( 'cap', cylY( 0.0095, xc - ch / 2 - LK.w / 2 - 0.0062, { seg: 24, chamfer: 0.0008 } ), alongAxis( lp( 0, 0, s * ( LK.w / 2 ) ), V( s, 0, 0 ) ) );

		}

		link.add( 'zinc', cylY( 0.0062, 2 * xc, { seg: 20 } ), alongAxis( lp( 0, 0, - xc ), X ) );
		link.add( 'zinc', cylY( 0.0045, 2 * xc, { seg: 16 } ), alongAxis( lp( - 0.0345, - 0.0375, - xc ), X ) );
		link.add( 'cap', bb( 2 * xc - ch + 0.0004, 0.0064, 0.0285, 0.0008, 1 ), lm( lp( PT - 0.0035, - 0.0035 ) ) );
		for ( const s of [ - 1, 1 ] ) link.add( 'cap', roundTubeGeometry( [ lp( - 0.046, 0.0002, s * ( xc - ch / 2 - 0.0006 ) ), lp( - 0.02, 0.0002, s * ( xc - ch / 2 - 0.0006 ) ) ], 0.002, 8 ) );
		// spring housing with a flared pull knob, plunger down into the slot
		link.add( 'cap', G.revolveProfile( [ [ 0.0001, 0 ], [ 0.0142, 0 ], [ 0.0142, 0.0022 ], [ 0.0125, 0.004 ], [ 0.0125, 0.0575 ], [ 0.0115, 0.0585 ], [ 0.0001, 0.0585 ] ], { segments: 32, creaseAngle: 40 } ), alongAxis( lp( PT, - 0.0004 ), LN ) );
		link.add( 'cap', G.revolveProfile( [ [ 0.0001, 0 ], [ 0.0118, 0 ], [ 0.0126, 0.001 ], [ 0.0128, 0.008 ], [ 0.0138, 0.018 ], [ 0.0158, 0.026 ], [ 0.0163, 0.0288 ], [ 0.0156, 0.0306 ], [ 0.0142, 0.0312 ], [ 0.0001, 0.0312 ] ], { segments: 36, creaseAngle: 35 } ), alongAxis( lp( PT, 0.0594 ), LN ) );
		link.add( 'zinc', cylY( 0.0048, 0.0555, { seg: 20, chamfer: 0.001 } ), alongAxis( lp( PT, - 0.004 ), neg( LN ) ) );
		linkGroup.add( ...binMeshes( link, 'ankle pad link', tags, linkB ) );

	}

	// ---- crank with the ankle roller -----------------------------------------------------------------------------------------------------
	const crankGroup = new THREE.Group();
	crankGroup.name = 'ankle roller';
	crankGroup.position.copy( K ).sub( PIV );
	armGroup.add( crankGroup );
	const rollerAxis = K.clone().addScaledVector( CD, CK.len );
	{

		const CN = yz( CK.deg + 90 ), t = CK.plate, hw = 0.018;
		for ( const s of [ - 1, 1 ] ) {

			const x = AR.x + s * CK.x, out = V( s, 0, 0 );
			flat( crank, 'cap', rounded( [ [ - CK.link - 0.018, - hw, 0.012 ], [ CK.len + 0.018, - hw, 0.015 ], [ CK.len + 0.018, hw, 0.015 ], [ - CK.link - 0.018, hw, 0.012 ] ] ), K.clone().setX( x ), CD, CN, t, [ [ 0, 0, 0.0081 ], [ - CK.link, 0, 0.0052 ] ] );
			crank.add( 'zinc', G.revolveProfile( [ [ 0.0001, 0.009 ], [ 0.0125, 0.009 ], [ 0.0142, 0.0072 ], [ 0.0145, 0 ] ].reverse(), { segments: 28, creaseAngle: 35 } ), alongAxis( K.clone().setX( x + s * t / 2 ), out ) ); // round head of the main pin
			bolt( crank, cr1.clone().setX( x + s * t / 2 ), out, true );
			const a = s > 0 ? xArmL + 0.0003 : xArmR - 0.0003, b = x - s * ( t / 2 + 0.0002 );
			crank.add( 'cap', ringY( 0.0165, 0.008, Math.abs( b - a ), { seg: 24 } ), alongAxis( K.clone().setX( a ), out ) );
			const la = AR.x + s * ( LK.w / 2 + 0.0004 );
			crank.add( 'zinc', ringY( 0.0085, 0.0049, Math.abs( b - la ), { seg: 20 } ), alongAxis( cr1.clone().setX( la ), out ) );

		}

		crank.add( 'zinc', cylY( 0.0079, 2 * CK.x - t, { seg: 20 } ), alongAxis( K.clone().setX( AR.x - CK.x + t / 2 ), X ) );
		crank.add( 'zinc', cylY( 0.0048, 2 * CK.x - t, { seg: 16 } ), alongAxis( cr1.clone().setX( AR.x - CK.x + t / 2 ), X ) );
		// roller: shaft, collar, vinyl roller, end caps
		const xA = AR.x - CK.x - t / 2 - 0.004, r = RO.r;
		crank.add( 'cap', cylY( RO.shaft, RO.x1 + 0.004 - xA, { seg: 32, chamfer: 0.001 } ), alongAxis( rollerAxis.clone().setX( xA ), X ) );
		for ( const s of [ - 1, 1 ] ) ring( crank, 'cap', rollerAxis.clone().setX( AR.x + s * ( CK.x + t / 2 + 0.0004 ) ), RO.shaft, 12 );
		collar( crank, rollerAxis.clone().setX( RO.x0 - 0.018 ), X, 0.0235, RO.shaft + 0.0002, 0.016, 'zinc' );
		crank.add( 'cap', G.revolveProfile( [ [ 0.0001, 0 ], [ r * 0.93, 0 ], [ r * 0.95, 0.0015 ], [ r * 0.93, 0.0042 ], [ r * 0.6, 0.0052 ], [ r * 0.575, 0.0044 ], [ r * 0.55, 0.0052 ], [ 0.0001, 0.006 ] ], { segments: 44, creaseAngle: 30 } ), alongAxis( rollerAxis.clone().setX( RO.x1 ), X ) );
		crank.add( 'cap', ringY( r * 0.94, RO.shaft + 0.0003, 0.002, { seg: 44 } ), alongAxis( rollerAxis.clone().setX( RO.x0 - 0.0018 ), X ) );
		const vinyl = rollerPad( { length: RO.x1 - RO.x0, radius: r, bore: RO.shaft + 0.0004 } ).applyMatrix4( alongAxis( rollerAxis.clone().setX( RO.x0 ), X ) );
		vinyl.translate( - K.x, - K.y, - K.z );
		crankGroup.add( vinylMesh( vinyl, 'ankle roller', 14 ), ...binMeshes( crank, 'ankle roller', tags, K ) );

	}

	const rig = createLeverRig( { arms: [ { name: 'curl', group: armGroup, pivot: F.pivot, axis: F.axis, restAngle: 0, range: AR.rom, startAngles: Array.from( { length: AR.starts }, ( _, k ) => k * AR.start ) } ], independent: true } );

	// ---- cable route -------------------------------------------------------------------------------------------------------------------------
	const C = tower.cable;
	const node = ( name, centre, axis, radius, contact, travel, moves ) => ( {
		type: 'pulley', name, centre, axis: axis.clone(), radius, moves,
		sense: senseFor( centre, axis, centre.clone().addScaledVector( contact, radius ), travel ),
	} );
	const nodes = [
		{ type: 'anchor', name: 'stem fitting', point: C.anchor.clone(), moves: 'stack' },
		node( 'T1', C.T1, C.axis, PR, C.back, Y ),
		node( 'T2', C.T2, C.axis, PR, Y, C.fwd ),
		node( 'L1', L1.clone(), X, PR, neg( Z ), neg( Y ) ),
		node( 'cam', camC.clone(), X, CM.r, neg( Y ), Z, 'cam' ),
		{ type: 'anchor', name: 'cam clamp', point: camEnd.clone(), moves: 'camEnd' },
	];
	const cable = createRouteRig( { nodes, ratio: 1, maxLift: stack.maxLift, cable: { radius: CABLE_D / 2, radialSegments: 12, arcSegments: 32, reference: C.axis } } );
	finishTag( cable.cable.mesh, 'cable', { seed: 1, params: { radius: CABLE_D / 2 } } );
	host.add( cable.cable.mesh );

	const frameMeshes = frame.meshes( 'frame', tags );
	host.add( ...frameMeshes );
	for ( const m of frameMeshes ) if ( /\(sheave\)/.test( m.name ) ) m.userData.cableIgnore = true; // the cable seats in the sheave grooves
	kit.dispose();

	// ---- live state --------------------------------------------------------------------------------------------------------------------------------
	const state = { curl: 0, angle: 0, lift: 0, selectedPlate: 1, startPosition: 1, anklePad: CK.built, addOn: 0 };
	const turned = ( p, out ) => out.copy( p ).sub( F.pivot ).applyQuaternion( camGroup.quaternion ).add( F.pivot ).sub( p );
	const offsets = { cam: V(), camEnd: V() };
	const armOffsets = () => {

		turned( camC, offsets.cam );
		turned( camEnd, offsets.camEnd );
		return offsets;

	};

	const finite = ( v, d ) => ( Number.isFinite( Number( v ) ) ? Number( v ) : d );
	const int = ( v, d, a, b ) => THREE.MathUtils.clamp( Math.round( finite( v, d ) ), a, b );
	function setCurl( u ) {

		const s = rig.setU( 'curl', finite( u, 0 ) );
		camGroup.quaternion.setFromAxisAngle( F.axis, ( s.angle - ( state.startPosition - 1 ) * AR.start ) * D2R );
		const c = cable.set( armOffsets() );
		stack.setLift( c.lift );
		state.curl = ud.curl = s.u;
		state.angle = s.angle;
		state.lift = ud.lift = c.lift;
		return state;

	}

	/** Re-pins the arm to the cam plate: the stroke then runs from that slot's angle to the same bent-knee end. */
	function setStartPosition( n ) {

		const u = state.curl;
		state.startPosition = int( n, 1, 1, AR.starts );
		rig.setStart( 'curl', state.startPosition - 1 );
		setCurl( u );
		return state.startPosition;

	}

	/** Slides the link back along the arm; the crank angle follows from the link's fixed length (slider-crank). */
	function setAnklePad( n ) {

		state.anklePad = int( n, CK.built, 1, CK.positions );
		const slide = ( state.anklePad - CK.built ) * LK.step, b = linkB.clone().addScaledVector( AU, - slide ), d = K.clone().setX( AR.x ).sub( b ), L = d.length();
		const a = Math.acos( THREE.MathUtils.clamp( ( CK.link ** 2 + L ** 2 - linkL ** 2 ) / ( 2 * CK.link * L ), - 1, 1 ) ); // angle at the crank pivot between the slide and the link pin
		const toB = Math.atan2( - d.y, - d.z ), pin = toB - a, ang = pin - ( CK.deg + 180 ) * D2R;
		crankGroup.quaternion.setFromAxisAngle( X, - ang );
		const at = K.clone().setX( AR.x ).addScaledVector( V( 0, Math.sin( pin ), Math.cos( pin ) ), CK.link ).sub( b );
		linkGroup.position.copy( b ).sub( PIV );
		linkGroup.quaternion.setFromUnitVectors( LU, at.normalize() );
		return state.anklePad;

	}

	const load = () => ( ud.load = { value: stack.load(), units } );
	function setSelectedPlate( n ) {

		state.selectedPlate = ud.selectedPlate = stack.setSelected( n );
		load();
		return state.selectedPlate;

	}

	function setAddOn( k ) {

		state.addOn = stack.setAddOn( k );
		load();
		return state.addOn;

	}

	Object.assign( ud, {
		state, setCurl, setSelectedPlate, setStartPosition, setAnklePad, setAddOn, stack, cableRig: cable, rig, armOffsets,
		parts: { host, tower: tower.group, arm: armGroup, cam: camGroup, roller: crankGroup, link: linkGroup, stack: stack.group },
		frameMeshes, gripPoints: { roller: rollerAxis.clone().setX( ( RO.x0 + RO.x1 ) / 2 ).sub( PIV ) }, romDeg: AR.rom, camCentre: camC.clone(), linkPins: { link: LU.clone().multiplyScalar( linkL ), crank: cr1.clone().sub( K.clone().setX( cr1.x ) ).add( V( cr1.x - K.x, 0, 0 ) ), rest: linkB.clone().sub( PIV ) },
		cableRoute: {
			ratio: '1:1 onto the cam', restLength: cable.restLength,
			pulleys: nodes.filter( ( n ) => n.type === 'pulley' ).map( ( n, i ) => ( { name: n.name, pitchRadius: n.radius, centre: n.centre.toArray(), wrapDeg: cable.restPath.contacts[ i ].wrapDeg } ) ),
		},
	} );
	setSelectedPlate( o.selectedPlate );
	setAddOn( o.addOn );
	setAnklePad( o.anklePad );
	setStartPosition( o.startPosition );
	setCurl( o.curl );
	return initFinish( root, meta, o.finish );

}
