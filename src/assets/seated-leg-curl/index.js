// Selectorized seated leg curl in the style of a commercial selectorized seated leg curl.
// Values are tagged SOURCE (published) or ESTIMATED.
//
// Everything is built in MACHINE space (metres): z = 0 and y = DIM.pivot the knee / arm pivot, +Z the way the user
// faces, x = 0 near the machine's middle, inside one group shifted so the footprint is centred on the origin.
//   tower      on the user's right (-X), 64 in tall, turned 19 deg towards the user (its own frame: DIM.tower)
//   base       rail from the tower forward to the cam post, cross rail, side rail under the seat, rear leg
//   frame      bent cam post (far bearing), curved main post that runs forward and up past the knee line (near bearing)
//              and ends in a short upright with the thigh pad's pivot tube; seat rail that falls 19.5 deg to the rear
//   cam        shaft, round cam mounted off centre, start-position plate, stop lug
//   arm        swings on the shaft; a pull pin locks it to the plate in one of five start positions; counterweight
//              behind the shaft, roller on a crank whose angle is set by a link that slides along the arm
//   thigh pad  boom and cross tube with two handles, turns on the pivot tube, latched in a five-hole sector
//   back pads  split pad on a tube between two carriage plates that roll along the seat rail (ten positions)
//
// Drive: stem fitting -> T1 (tower top) -> T2 (bracket in front of the tower) -> straight down -> half a turn round L1
// (beside the tower post) -> up the rear of the CAM -> clamp on the cam. Curling swings the arm down and back; the cam's
// rear runs up and winds the cable on. Lift is solved from constant cable length (createRouteRig), never animated.
//
// Live: setCurl( u ), setSelectedPlate( n ), setStartPosition( 1..5 ), setAnklePad( 1..5 ), setThighPad( 1..5 ),
// setBackPad( 1..10 ), setAddOn( 0..2 ).
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createUpholsteredPadGeometry } from '../_shared/upholstered-pad.js';
import { bentPath, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import { senseFor, createRouteRig } from '../_shared/cable-system.js';
import { leverFrame, PartBin, binMeshes, alongAxis, roundTubeGeometry, createLeverRig } from '../_shared/lever-arm.js';
import { cylY, ringY } from '../_shared/linear-carriage.js';
import { V, X, Y, Z, neg, yz, FLOOR, CABLE_D, PR, rounded, flat, arcSweep, outlinePad, rollerPad, createKit, buildTower } from '../leg-extension/select-kit.js';
import meta from './meta.json';

const I = G.INCH;
const D2R = Math.PI / 180;

export const DIM = {
	published: { x: 34 * I, y: 55 * I, z: 55 * I }, // the published figures; the real machine differs in height and width
	shift: { x: 0.2852, z: 0.2686 }, // machine space -> asset origin (footprint centre)
	pivot: 0.7124,
	tower: { origin: [ - 0.5429, - 0.6452 ], yaw: - 19.4, top: 64 * I, placard: 1.412, deck: 0.195, bottom: 0.2196 },
	xc: - 0.0235, // centre plane of the seat, seat rail, back pads
	cam: { x: - 0.688, dy: 0.003, dz: - 0.055, r: 0.197, rim: [ 149, 371 ], clamp: 153, lead: 0.012 },
	low: { y: 0.4854 }, // L1 axle height
	camPost: { foot: - 0.691, top: - 0.7505, h: 0.7925, bend: 0.46, w: 3 * I, d: 2 * I },
	base: { x: - 0.691, front: 0.0567, cross: - 0.285, flange: - 0.328 },
	upper: { y: 0.6585, bend: [ - 0.7396, - 0.27 ], end: [ - 0.756, - 0.036 ] },
	main: { x: - 0.316, z: - 0.303, knee: 0.4565, slope: 39.7, front: 0.136, bend: 0.28 },
	upright: { z: 0.158, d: 1.75 * I, y0: 0.747 },
	swing: { y: 0.988, z: 0.1765, r: 0.0222, x0: - 0.362, x1: - 0.071 }, // pivot tube of the thigh pad
	thigh: {
		boom: { x: - 0.032, w: 0.073, d: 2 * I, front: [ 0.9876, 0.199 ], tilt: 4.5 }, bar: { y: 0.9655, z: - 0.1415, half: 0.255, x: - 0.0205, w: 2.5 * I, d: 2 * I, tilt: 7 },
		pad: { w: 0.519, d: 0.106, t: 0.06 }, grip: { out: 0.23, tip: [ 0.1612, 1.1354, - 0.1298 ], len: 0.125 },
		lever: [ 1.0155, - 0.0505 ], hole: 0.2435, deg: 182, step: 4.2, positions: 5, built: 1, sector: - 0.078,
	},
	seatRail: { slope: 19.5, start: [ 0.5305, - 0.2 ], corner: [ 0.314, - 0.811 ], foot: - 0.895, bend: 0.12 },
	side: { front: - 0.107 },
	bar: { s: 0.205, h: 2 * I, end: 0.146 }, // under the seat's front: centre along the seat, height, free end
	seat: { y: 0.556, z: - 0.3775, t: 0.053, outline: [ [ 0.255, 0.24, 0.05 ], [ 0.248, 0.16, 0.2 ], [ 0.178, - 0.07, 0.25 ], [ 0.16, - 0.24, 0.042 ], [ 0.0715, - 0.24, 0.034 ], [ 0.0715, - 0.05, 0.03 ], [ - 0.0715, - 0.05, 0.03 ], [ - 0.0715, - 0.24, 0.034 ], [ - 0.16, - 0.24, 0.042 ], [ - 0.178, - 0.07, 0.25 ], [ - 0.248, 0.16, 0.2 ], [ - 0.255, 0.24, 0.05 ] ] },
	back: { lean: 34, y: 0.7775, z: - 0.9075, top: 0.19, w: 0.26, crown: 0.0045, under: 0.0335, upper: { u: [ - 0.144, 0.23 ], face: 0.105 }, lower: { u: [ - 0.338, - 0.158 ], face: 0.1165 }, tick: - 0.441, block: 0.555, numbers: 12, positions: 10, pitch: 0.0226, built: 10 },
	arm: { x: - 0.4445, deg: 35, low: - 0.1005, high: 0.405, w: 1.75 * I, d: 3.25 * I, rom: 110, start: 11, starts: 5 },
	weight: { x: - 0.4625, w: 0.081, t0: 0.107, t1: 0.205, half: 0.1185, n: 0.002 },
	crank: { t: 0.377, len: 0.133, link: 0.084, deg: - 82.5, positions: 5, built: 1, x: 0.0455, plate: 0.008 },
	link: { t: 0.13, n: 0.0745, step: 0.0152, h: 0.038, w: 0.024 },
	roller: { x0: - 0.285, x1: 0.2445, r: 0.063, shaft: 0.0155 },
	shaft: 0.75 * I,
	pin: { r: 0.111, deg: 144.7, mid: 122.7, half: 0.0745, x: - 0.6712 }, // start plate: hole circle, first slot, plate middle, half length, plane
	stop: { z: - 0.1224, x: - 0.738 },
	pitchRadius: PR,
};

const PIV = V( 0, DIM.pivot, 0 );
// arm at rest: AU out along the arm (towards the roller), AN square to it (up)
const AU = yz( DIM.arm.deg ), AN = yz( DIM.arm.deg + 90 );
const AP = ( x, t, n = 0 ) => PIV.clone().addScaledVector( AU, t ).addScaledVector( AN, n ).setX( x );
// seat rail: RD down and back along it, RN square to it (up)
const RD = yz( 180 + DIM.seatRail.slope ), RN = yz( 90 + DIM.seatRail.slope );
const R0 = V( 0, ...DIM.seatRail.start );
const RP = ( s, h, x = DIM.xc ) => R0.clone().addScaledVector( RD, s ).addScaledVector( RN, h ).setX( x );
// back pads: BU up their tube, BN out of their face (forward and up)
const BU = yz( 90 + DIM.back.lean ), BN = yz( DIM.back.lean );
const BP = ( u, n, x = DIM.xc ) => V( x, DIM.back.y, DIM.back.z ).addScaledVector( BU, u ).addScaledVector( BN, n );

// top plate first: 1 x 10 lb, then 19 x 15 lb = 295 lb (published); kg labels 5 + 19 x 7 = 138 kg (published)
export const PLATES = Array.from( { length: 20 }, ( _, i ) => ( i ? { lb: 15, kg: 7, length: 0.375 } : { lb: 10, kg: 5, length: 0.255 } ) );
export const DEFAULTS = { curl: 0, selectedPlate: 6, startPosition: 1, anklePad: 3, thighPad: 2, backPad: 6, addOn: 0, units: 'lb', shroud: true, wear: 0.1 };

/** Placard pictograms: thigh with the hamstrings marked, seated figure with the leg straight and curled. */
function pictogram( d ) {

	d( 0, 'mark', - 0.03, 0.026, 0.016, 0.034, 0.024 );
	d( 0, 'red', - 0.024, 0.013, 0.012, 0.02, 0.011 );
	d( 0, 'mark', 0.022, 0.024, 0.012, - 0.03, 0.014 );
	d( 0, 'mark', 0.012, - 0.034, 0.026, - 0.037, 0.008 );
	for ( const b of [ 1, 2 ] ) {

		d( b, 'mark', - 0.021, 0.037, - 0.021, 0.0372, 0.015 );
		d( b, 'mark', - 0.02, 0.02, - 0.013, - 0.008, 0.013 );
		d( b, 'mark', - 0.012, - 0.011, 0.013, - 0.004, 0.011 );
		d( b, 'mark', - 0.03, 0.026, - 0.022, - 0.016, 0.004 );
		d( b, 'mark', - 0.02, - 0.021, 0.008, - 0.0145, 0.004 );
		d( b, 'mark', - 0.006, - 0.02, - 0.006, - 0.04, 0.004 );
		d( b, 'red', - 0.008, - 0.0165, 0.009, - 0.012, 0.0045 );

	}

	d( 1, 'mark', 0.016, - 0.003, 0.041, 0.004, 0.008 );
	d( 1, 'mark', 0.042, 0.004, 0.039, 0.013, 0.005 );
	d( 2, 'mark', 0.015, - 0.006, 0.006, - 0.033, 0.008 );
	d( 2, 'mark', 0.006, - 0.035, 0.016, - 0.037, 0.005 );

}

/**
 * @param {object} [options]
 * @param {number} [options.curl=0]           stroke 0 (leg straight, cam on its stop) .. 1 (knee bent)
 * @param {number} [options.selectedPlate=6]  pin position = plates lifted (1..20)
 * @param {number} [options.startPosition=1]  range-of-motion pin, 1 (full 110 deg) .. 5 (starts 44 deg further down)
 * @param {number} [options.anklePad=3]       roller position on its crank, 1 (short shins) .. 5 (long shins)
 * @param {number} [options.thighPad=2]       thigh pad latch, 1 (highest) .. 5 (lowest)
 * @param {number} [options.backPad=6]        back pad number on the seat rail, 1 (furthest forward) .. 10
 * @param {number} [options.addOn=0]          5 lb add-on weights dropped onto the stack (0..2)
 * @param {'lb'|'kg'} [options.units='lb']    plate numbers
 * @param {boolean} [options.shroud=true]     frosted panel behind the stack
 * @param {number} [options.wear=0.1]         powder-coat edge wear
 * @param {string|object} [options.finish]    finish spec
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM, AR = D.arm, CM = D.cam, CK = D.crank, LK = D.link, RO = D.roller, RL = D.seatRail, BK = D.back, TH = D.thigh, XC = D.xc, PN = D.pin, SW = D.swing;
	const units = o.units === 'kg' ? 'kg' : 'lb';
	const root = new THREE.Group();
	root.name = 'seated-leg-curl';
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
	const kit = createKit( { screw: 12, washer: 14, corner: 3 } ), { bb, boxAt, bolt, weld, tube, foot, pulley, basis, vinylMesh, placePad, flangeBearing, axisDecal, collar, gripBar } = kit;
	const frame = new PartBin(), cam = new PartBin(), arm = new PartBin(), crank = new PartBin(), link = new PartBin(), thigh = new PartBin(), back = new PartBin();
	/** Weld bead round a shaft along X. */
	const ring = ( bin, key, c, r, k = 14 ) => bin.add( key, createWeldBeadGeometry( Array.from( { length: k }, ( _, i ) => c.clone().addScaledVector( Y, r * Math.cos( i / k * 2 * Math.PI ) ).addScaledVector( Z, r * Math.sin( i / k * 2 * Math.PI ) ) ), { radius: 0.003, segments: 4 } ) );
	const digits = ( bin, key, txt, h, m ) => G.stencilTextShapes( txt, h, { weight: 1.3, spacing: 0.16 } ).forEach( ( g ) => bin.add( key, new THREE.ShapeGeometry( new THREE.Shape( g.outer ), 3 ), m ) );
	const cross = ( a, b ) => new THREE.Vector3().crossVectors( a, b );
	const polar = ( r, deg ) => { const p = yz( deg ); return [ p.z * r, p.y * r ]; };

	// ---- tower (turned towards the user) -------------------------------------------------------------------
	const TW = D.tower, TM = new THREE.Matrix4().makeRotationY( TW.yaw * D2R ).setPosition( TW.origin[ 0 ], 0, TW.origin[ 1 ] );
	const tower = buildTower( kit, frame, { matrix: TM, top: TW.top, placard: TW.placard, plates: PLATES, units, bottom: TW.bottom, deck: TW.deck, shroud: o.shroud, pictogram } );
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

	// ---- base: rail to the cam post, cross rail, side rail, rear leg, feet ---------------------------------------
	const yB = FLOOR + 1.5 * I, topB = FLOOR + 3 * I, BA = D.base, CP = D.camPost, MA = D.main;
	{

		const b0 = tower.point( V( tower.nc, 0, tower.faceF - 0.03 ) );
		tube( frame, 'frame', [ V( BA.x, yB, b0.z ), V( BA.x, yB, BA.front ) ], X, 2 * I, 3 * I, { caps: [ 'end' ], cutStart: postFace( - 0.002 ) } );
		weld( frame, 'frame', V( BA.x, yB, b0.z + 0.05 ), Z, X, 2 * I, 3 * I, postFace( 0.001 ) );
		foot( frame, BA.x, - 0.002, 0.158, 0.08, [ [ - 0.061, 0 ], [ 0.061, 0 ] ] );
		// cross rail, its flange bolted to the side rail
		const x0 = BA.x + I, x1 = XC - I;
		tube( frame, 'frame', [ V( x0 - 0.002, yB, BA.cross ), V( x1 - 0.0064, yB, BA.cross ) ], Z, 4 * I, 3 * I );
		weld( frame, 'frame', V( x0 + 0.001, yB, BA.cross ), X, Z, 4 * I, 3 * I );
		weld( frame, 'frame', V( x1 - 0.0075, yB, BA.cross ), X, Z, 4 * I, 3 * I );
		frame.add( 'frame', boxAt( x1 - 0.0032, yB, BA.flange, 0.0064, 2.9 * I, 0.19, 0.0012 ) );
		for ( const z of [ - 0.07, 0.07 ] ) bolt( frame, V( XC + I, yB - 0.001, BA.flange + z ), X );
		// side rail: front cap, butted onto the rear leg
		const legA = V( XC, FLOOR, RL.foot ), legB = V( XC, ...RL.corner ), ld = legB.clone().sub( legA ).normalize(), ln = V( 0, - ld.z, ld.y ); // ln: forward
		const onLeg = ( d ) => ( { point: legA.clone().addScaledVector( ln, I + d ), normal: neg( ln ) } );
		tube( frame, 'frame', [ V( XC, yB, D.side.front ), V( XC, yB, RL.foot + 0.02 ) ], X, 2 * I, 3 * I, { caps: [ 'start' ], cutEnd: onLeg( - 0.002 ) } );
		weld( frame, 'frame', V( XC, yB, RL.foot + 0.1 ), neg( Z ), X, 2 * I, 3 * I, onLeg( 0.001 ) );
		foot( frame, XC + 0.004, D.side.front - 0.056, 0.158, 0.08, [ [ - 0.06, - 0.006 ], [ 0.06, - 0.006 ] ] );
		const turned = new THREE.Matrix4().makeRotationY( - 40 * D2R ).setPosition( XC + 0.002, 0, RL.foot - 0.002 );
		foot( { add: ( k, g, m ) => frame.add( k, g, m ? turned.clone().multiply( m ) : turned ) }, 0, 0, 0.165, 0.076, [ [ - 0.064, 0 ], [ 0.064, 0 ] ] );
		// seat rail and rear leg: one bent tube
		tube( frame, 'frame', [ RP( 0, 0 ), legB, legA ], X, 2 * I, 2 * I, { bend: RL.bend, seg: 16, cutEnd: { point: V( 0, FLOOR, 0 ), normal: neg( Y ) } } );
		weld( frame, 'frame', legA.clone().addScaledVector( ld, 0.05 ), ld, X, 2 * I, 2 * I, { point: V( 0, FLOOR + 0.001, 0 ), normal: Y } );
		// seat post
		const zP = - 0.3;
		tube( frame, 'frame', [ V( XC, topB - 0.002, zP ), V( XC, 0.45, zP ) ], X, 1.5 * I, 2 * I, { cutEnd: { point: RP( 0, - I + 0.002 ), normal: RN } } );
		weld( frame, 'frame', V( XC, topB + 0.001, zP ), Y, X, 1.5 * I, 2 * I );
		weld( frame, 'frame', V( XC, 0.3, zP ), Y, X, 1.5 * I, 2 * I, { point: RP( 0, - I - 0.001 ), normal: RN } );

	}

	// ---- cam post, upper cross rail, main post with its upright, seat supports, guard tab, L1 ---------------------------------
	const L1 = tower.cable.drop.clone().setY( D.low.y ).setX( CM.x ).add( V( 0, 0, PR ) );
	{

		const c0 = V( CP.foot, topB - 0.002, 0 ), cb = V( CP.top, CP.bend, 0 ), cd = cb.clone().sub( c0 ).normalize();
		tube( frame, 'frame', [ c0, cb, V( CP.top, CP.h, 0 ) ], Z, CP.w, CP.d, { bend: 0.2, seg: 8, caps: [ 'end' ], cutStart: { point: c0, normal: Y } } );
		weld( frame, 'frame', c0.clone().addScaledVector( cd, 0.04 ), cd, Z, CP.w, CP.d, { point: V( 0, topB + 0.001, 0 ), normal: Y } );
		flangeBearing( frame, V( CP.top - CP.d / 2, D.pivot, 0 ), - 1, 72, 0.0597, 0.0196 );
		// upper cross rail: leaves the tower square, then turns to the cam post
		const UP = D.upper, u0 = tower.point( V( tower.nc - I, UP.y, tower.faceF - 0.02 ) ), u1 = V( UP.bend[ 0 ], UP.y, UP.bend[ 1 ] ), u2 = V( UP.end[ 0 ], UP.y, UP.end[ 1 ] );
		tube( frame, 'frame', [ u0, u1, u2 ], Y, 3 * I, 2 * I, { bend: 0.12, seg: 8, cutStart: postFace( - 0.002 ) } );
		weld( frame, 'frame', u0.clone().addScaledVector( tower.dir( Z ), 0.05 ), u1.clone().sub( u0 ).normalize(), Y, 3 * I, 2 * I, postFace( 0.001 ) );
		weld( frame, 'frame', u2, u2.clone().sub( u1 ).normalize(), Y, 3 * I, 2 * I, { point: V( 0, 0, - CP.w / 2 - 0.001 ), normal: Z } );
		// main post: up from the cross rail, then forward and up past the knee line; carries the near bearing
		const md = yz( MA.slope ), mn = yz( MA.slope + 90 ), k0 = V( MA.x, MA.knee, MA.z ), MP = ( z, n = 0, x = MA.x ) => k0.clone().addScaledVector( md, ( z - MA.z ) / md.z ).addScaledVector( mn, n ).setX( x );
		tube( frame, 'frame', [ V( MA.x, topB - 0.002, MA.z ), k0, MP( 0.22 ) ], X, 2 * I, 4 * I, { bend: MA.bend, seg: 20, cutEnd: { point: V( 0, 0, MA.front + 0.002 ), normal: Z } } );
		weld( frame, 'frame', V( MA.x, topB + 0.001, MA.z ), Y, X, 2 * I, 4 * I );
		const xL = MA.x + I, xR = MA.x - I, bd = 58.5;
		flangeBearing( frame, V( xR, D.pivot, 0 ), - 1, bd, 0.0542 );
		for ( const k of [ - 0.0542, 0.0542 ] ) bolt( frame, V( xL, D.pivot, 0 ).addScaledVector( yz( bd ), k ), X );
		axisDecal( frame, V( xL, D.pivot, 0 ), 1 );
		// upright across its front end, pivot tube of the thigh pad on top
		const UR = D.upright, top = V( MA.x, SW.y - 0.012, UR.z );
		tube( frame, 'frame', [ V( MA.x, UR.y0, UR.z ), top ], X, 2 * I, UR.d, { caps: [ 'start' ] } );
		weld( frame, 'frame', MP( MA.front - 0.04 ), md, X, 2 * I, 4 * I, { point: V( 0, 0, MA.front - 0.001 ), normal: Z } );
		frame.add( 'frame', roundTubeGeometry( [ V( SW.x0, SW.y, SW.z ), V( SW.x1, SW.y, SW.z ) ], SW.r, 32 ) );
		frame.add( 'zinc', ringY( SW.r - 0.0008, 0.004, 0.0035, { seg: 32, chamfer: 0.0008 } ), alongAxis( V( SW.x0 + 0.0005, SW.y, SW.z ), neg( X ) ) );
		bolt( frame, V( SW.x0 - 0.003, SW.y, SW.z ), neg( X ) );
		for ( const s of [ - 1, 1 ] ) frame.add( 'frame', roundTubeGeometry( [ V( MA.x + s * ( I + 0.0005 ), SW.y - 0.0155, UR.z - 0.018 ), V( MA.x + s * ( I + 0.0005 ), SW.y - 0.0155, UR.z + 0.02 ) ], 0.003, 8 ) );
		// fixed arm on the pivot tube with the hole sector of the thigh pad
		{

			const a = TH.sector, sc = V( a - 0.0112, SW.y, SW.z ), pl = V( a - 0.0056, 0, 0 ), sec = [];
			flat( frame, 'frame', rounded( [ [ 0.204, 0.962, 0.02 ], [ 0.204, 1.014, 0.022 ], [ - 0.036, 1.026, 0.008 ], [ - 0.024, 0.905, 0.008 ], [ 0.112, 0.94, 0.03 ] ] ), pl, Z, Y, 0.006 );
			for ( let k = 0; k <= 12; k ++ ) sec.push( polar( 0.2625, 177 + 30 * k / 12 ) );
			for ( let k = 12; k >= 0; k -- ) sec.push( polar( 0.196, 177.5 + 28 * k / 12 ) );
			flat( frame, 'zinc', sec, sc, Z, Y, 0.005, Array.from( { length: TH.positions }, ( _, k ) => [ ...polar( TH.hole, TH.deg + TH.step * k ), 0.0056 ] ) );
			for ( const d of [ 181, 202 ] ) bolt( frame, V( a - 0.0137, SW.y, SW.z ).addScaledVector( yz( d ), 0.2105 ), neg( X ) );
			for ( const s of [ - 1, 1 ] ) ring( frame, 'frame', V( a - 0.0056 + s * 0.0034, SW.y, SW.z ), SW.r );

		}

		// front seat support: flat 2 x 1.25 in bar off a plate on the main post, square to the seat; the rail is bolted to its back
		frame.add( 'frame', bb( 0.008, 0.096, 0.15, 0.0015 ), basis( MP( - 0.122, 0, xL + 0.0038 ), X, mn, neg( md ).negate().multiplyScalar( 1 ) ) );
		bolt( frame, V( xL + 0.0078, 0.612, - 0.0987 ), X );
		for ( const s of [ - 1, 1 ] ) frame.add( 'frame', roundTubeGeometry( [ MP( - 0.176, s * 0.048, xL + 0.0005 ), MP( - 0.068, s * 0.048, xL + 0.0005 ) ], 0.0028, 8 ) );
		const ST = D.seat, SB = D.bar, tz = yz( RL.slope ), q = ( s, h, x ) => V( x, ST.y, ST.z ).addScaledVector( tz, s ).addScaledVector( RN, h - ST.t ), xb = xL + 0.0078;
		const hB = - 0.0064 - SB.h / 2, bw = q( SB.s, hB, xb - 0.003 );
		tube( frame, 'frame', [ bw, q( SB.s, hB, SB.end ) ], tz, 2 * I, SB.h, { caps: [ 'end' ] } );
		weld( frame, 'frame', q( SB.s, hB, xb + 0.001 ), X, tz, 2 * I, SB.h );
		const rel = q( SB.s - I - 0.0032, hB, 0 ).sub( R0 ), hR = rel.dot( RN );
		frame.add( 'frame', bb( 0.13, SB.h - 0.004, 0.0064, 0.0012 ), basis( RP( rel.dot( RD ), hR ), X, RN, tz ) );
		for ( const x of [ XC - 0.0435, XC + 0.0435 ] ) bolt( frame, q( SB.s + I, hB + 0.005, x ), tz );
		const sR = 0.02;
		for ( const [ s, w ] of [ [ SB.s, 0.3 ], [ sR, 0.2 ] ] ) frame.add( 'frame', bb( w, 0.006, 0.05, 0.0012 ), basis( q( s, - 0.0032, XC ), X, RN, tz ) );
		for ( const x of [ - 1, 1 ] ) bolt( frame, q( sR, - 0.0062, XC + x * 0.08 ), neg( RN ), true );
		const rear = q( sR, - 0.006, 0 ).sub( R0 ), hT = rear.dot( RN );
		frame.add( 'frame', bb( 0.045, Math.max( 0.004, hT - I + 0.003 ), 0.046, 0.001 ), basis( RP( rear.dot( RD ), ( hT + I ) / 2 ), X, RN, neg( RD ) ) );

		// guard tab with a warning triangle, standing on the outer edge of the upper cross rail
		const warn = ( at, u, y, s ) => {

			const P = ( l ) => at.clone().setX( at.x + s * l );
			const tri = ( key, r, l ) => flat( frame, key, rounded( [ [ - r, y - r * 0.6, r * 0.18 ], [ r, y - r * 0.6, r * 0.18 ], [ 0, y + r * 1.1, r * 0.18 ] ], 3 ), P( l ), u, Y, 0.0005, [], 0 );
			tri( 'mark', 0.021, 0.0003 );
			tri( 'placard', 0.0172, 0.0006 );
			flat( frame, 'mark', [ [ - 0.0014, y - 0.002 ], [ 0.0014, y - 0.002 ], [ 0.0022, y + 0.009 ], [ - 0.0022, y + 0.009 ] ], P( 0.0009 ), u, Y, 0.0005, [], 0 );
			flat( frame, 'mark', [ [ - 0.0016, y - 0.0075 ], [ 0.0016, y - 0.0075 ], [ 0.0016, y - 0.0045 ], [ - 0.0016, y - 0.0045 ] ], P( 0.0009 ), u, Y, 0.0005, [], 0 );

		};

		const ru = u2.clone().sub( u1 ).normalize(), tabAt = u1.clone().lerp( u2, ( - 0.215 - u1.z ) / ( u2.z - u1.z ) ).setY( 0 ).add( V( - I + 0.0015, 0, 0 ) );
		flat( frame, 'frame', rounded( [ [ - 0.046, 0.684, 0.002 ], [ - 0.046, 0.763, 0.012 ], [ 0.046, 0.763, 0.012 ], [ 0.046, 0.684, 0.002 ] ] ), tabAt, ru, Y, 0.005 );
		warn( tabAt.clone().setX( tabAt.x - 0.0025 ), ru, 0.727, - 1 );

		// L1 between two cheek plates welded to the tower post, open at the top
		const gap = 0.0062, pt = 0.1875 * I, hs = 0.0115 + gap + pt, faceZ = ( x ) => { const p = tower.point( V( 0, 0, tower.faceF ) ), d = tower.dir( X ); return p.z + ( x - p.x ) / d.x * d.z; };
		pulley( frame, { name: 'L1', segments: 32, housing: 'none', housingGap: gap, boltSpan: hs }, L1, X, Y );
		for ( const s of [ - 1, 1 ] ) {

			const x = CM.x + s * ( hs - pt / 2 ), zr = faceZ( x ) - 0.001;
			flat( frame, 'frame', rounded( [ [ zr, 0.552, 0 ], [ zr, 0.424, 0.004 ], [ L1.z + 0.061, 0.424, 0.012 ], [ L1.z + 0.061, 0.549, 0.012 ] ] ), V( x, 0, 0 ), Z, Y, pt );
			frame.add( 'frame', roundTubeGeometry( [ V( x, 0.428, zr + 0.0022 ), V( x, 0.548, zr + 0.0022 ) ], 0.0034, 8 ) );

		}

	}

	// ---- seat, position numbers, rack on the rail -----------------------------------------------------------------------------
	const tickAt = ( k ) => ( BK.tick - RL.start[ 1 ] ) / RD.z + k * BK.pitch, RACK = 0.005;
	{

		const ST = D.seat, geo = outlinePad( { outline: rounded( ST.outline, 8 ), thickness: ST.t, edge: 0.016, roll: 0.0165, crown: 0.005, step: 0.019 } );
		const c = V( XC, ST.y, ST.z ).addScaledVector( RN, - ST.t );
		host.add( vinylMesh( placePad( frame, geo, basis( c, X, RN, yz( RL.slope ) ) ), 'seat', 12 ) );
		const face = ( s, h, l ) => basis( RP( s, h, XC + I + l ), RD, RN, X );
		frame.add( 'placard', bb( BK.numbers * BK.pitch + 0.004, 0.03, 0.0006, 0.0002, 1 ), face( tickAt( ( BK.numbers - 1 ) / 2 ) + 0.006, 0.001, 0.0003 ) );
		for ( let k = 0; k < BK.numbers; k ++ ) {

			digits( frame, 'mark', String( k + 1 ), 0.0115, basis( RP( tickAt( k ) + 0.0113, 0.001, XC + I + 0.0008 ), neg( RN ), RD, X ) );
			frame.add( 'mark', bb( 0.0014, 0.024, 0.0004, 0.0001, 1 ), face( tickAt( k ), 0.001, 0.0007 ) );

		}

		// rack: strip with a cross bar per position; strip and end block under the rail
		const s0 = tickAt( 0 ) - 0.045, s1 = tickAt( 13.4 ), n = Math.floor( ( s1 - s0 - 0.03 ) / BK.pitch * 2 ), slat = new THREE.BoxGeometry( 0.042, 0.0036, 0.0055 );
		frame.add( 'zinc', bb( 0.048, 0.002, s1 - s0, 0.0005, 1 ), basis( RP( ( s0 + s1 ) / 2, I + 0.0008 ), X, RN, neg( RD ) ) );
		for ( let k = 0; k < n; k ++ ) frame.add( 'zinc', slat.clone(), basis( RP( s0 + 0.024 + k * BK.pitch / 2, I + RACK - 0.0018 ), X, RN, neg( RD ) ) );
		bolt( frame, RP( s0 + 0.011, I + 0.0018 ), RN, true );
		frame.add( 'zinc', bb( 0.03, 0.005, BK.block + 0.013 - s0, 0.001, 1 ), basis( RP( ( s0 + BK.block + 0.013 ) / 2, - I - 0.0023 ), X, RN, neg( RD ) ) );
		bolt( frame, RP( s0 + 0.02, - I - 0.0047 ), neg( RN ), true );
		frame.add( 'cap', bb( 0.046, 0.037, 0.026, 0.0025 ), basis( RP( BK.block, - I - 0.0046 - 0.0185 ), X, RN, neg( RD ) ) );

	}

	// ---- back pad carriage (built at position 10, the default shown) -------------------------------------------------------
	const backGroup = new THREE.Group();
	backGroup.name = 'back pad';
	host.add( backGroup );
	{

		const xs = 0.0493, t = 0.25 * I;
		const out = rounded( [ [ - 0.6215, 0.4515, 0.022 ], [ - 0.6465, 0.4925, 0.026 ], [ - 0.7395, 0.5305, 0.03 ], [ - 0.7995, 0.4205, 0.034 ], [ - 0.7925, 0.3545, 0.03 ], [ - 0.7265, 0.3575, 0.02 ], [ - 0.7045, 0.2625, 0.03 ], [ - 0.6265, 0.2625, 0.032 ], [ - 0.6265, 0.3775, 0.03 ] ] );
		const rollers = [ [ 0.438, - 0.6661 ], [ 0.4061, - 0.7565 ], [ 0.3132, - 0.6687 ] ], knee = [ 0.4683, - 0.7111 ];
		for ( const s of [ - 1, 1 ] ) {

			flat( back, 'frame', out, V( XC + s * xs, 0, 0 ), Z, Y, t, [ [ - 0.6985, 0.4175, 0.0045 ] ] );
			for ( const [ y, z ] of [ ...rollers, knee ] ) bolt( back, V( XC + s * ( xs + t / 2 ), y, z ), V( s, 0, 0 ) );
			back.add( 'frame', boxAt( 0, 0, 0, 0.0211, 0.044, 0.06, 0.001 ), basis( BP( - 0.345, 0, XC + s * 0.0356 ), X, BN, neg( BU ) ) ); // spacers between tube and plates

		}

		for ( const [ y, z ] of rollers ) {

			// upper rollers run on the rack, the lower one on the strip under the rail
			const h = V( 0, y, z ).sub( R0 ).dot( RN ), r = Math.abs( h ) - I - RACK - 0.0004;
			back.add( 'cap', G.revolveProfile( [ [ 0.0001, 0 ], [ r - 0.0015, 0 ], [ r, 0.0015 ], [ r, 0.0825 ], [ r - 0.0015, 0.084 ], [ 0.0001, 0.084 ] ], { segments: 28, creaseAngle: 40 } ), alongAxis( V( XC - 0.042, y, z ), X ) );
			back.add( 'zinc', cylY( 0.0065, 2 * xs - t, { seg: 16 } ), alongAxis( V( XC - xs + t / 2, y, z ), X ) );

		}

		tube( back, 'frame', [ BP( - 0.372, 0 ), BP( BK.top, 0 ) ], X, 2 * I, 2 * I, { caps: [ 'start', 'end' ] } );
		// tabs between the tube and the pads
		const nP = BK.under, tt = nP - I + 0.0004;
		for ( const u of [ 0.155, - 0.085, - 0.25 ] ) {

			flat( back, 'frame', rounded( [ [ - 0.066, - 0.019, 0.016 ], [ 0.066, - 0.019, 0.016 ], [ 0.066, 0.019, 0.016 ], [ - 0.066, 0.019, 0.016 ] ] ), BP( u, nP - tt / 2 ), X, BU, tt );
			for ( const s of [ - 1, 1 ] ) {

				bolt( back, BP( u, nP - tt, XC + s * 0.05 ), neg( BN ) );
				back.add( 'frame', roundTubeGeometry( [ BP( u - 0.017, nP - tt - 0.0004, XC + s * ( I + 0.001 ) ), BP( u + 0.017, nP - tt - 0.0004, XC + s * ( I + 0.001 ) ) ], 0.0026, 8 ) );

			}

		}

		const vinyls = [ BK.upper, BK.lower ].map( ( p ) => placePad( { add: ( k, g, m ) => back.add( 'cap', g, m ) }, createUpholsteredPadGeometry( { width: BK.w, length: p.u[ 1 ] - p.u[ 0 ], thickness: p.face - nP - BK.crown, crown: BK.crown, cornerRadius: 0.04, edgeRadius: 0.02, bottomRadius: 0.006, wrap: 0.014, segments: { side: 0.034, corner: 5, top: 9 } } ), basis( BP( ( p.u[ 0 ] + p.u[ 1 ] ) / 2, nP ), neg( X ), BN, BU ) ) );
		// release lever on the tower side, spring pin in front of the tube
		const xl = XC - xs - t / 2;
		back.add( 'cap', cylY( 0.0125, 0.02, { seg: 24, chamfer: 0.002 } ), alongAxis( V( xl, 0.4455, - 0.7655 ), neg( X ) ) );
		const lv = bentPath( [ V( xl - 0.013, 0.443, - 0.758 ), V( xl - 0.013, 0.451, - 0.827 ), V( xl - 0.013, 0.562, - 0.843 ), V( xl - 0.013, 0.612, - 0.932 ) ], 0.022, 6 );
		back.add( 'cap', roundTubeGeometry( lv, 0.0062, 14 ) );
		const pf = BP( - 0.345, I - 0.002 ), pn = yz( - 12 );
		back.add( 'cap', cylY( 0.0125, 0.046, { seg: 24, chamfer: 0.0015 } ), alongAxis( pf, pn ) );
		back.add( 'zinc', cylY( 0.008, 0.012, { seg: 18, chamfer: 0.0015 } ), alongAxis( pf.clone().addScaledVector( pn, 0.0455 ), pn ) );
		for ( const [ a, b ] of [ [ 0, 1 ], [ lv.length - 1, lv.length - 2 ] ] ) back.add( 'cap', G.revolveProfile( [ [ 0.0062, - 0.001 ], [ 0.005, 0.003 ], [ 0.0001, 0.005 ] ], { segments: 14, creaseAngle: 60 } ), alongAxis( lv[ a ], lv[ a ].clone().sub( lv[ b ] ).normalize() ) );
		backGroup.add( vinylMesh( G.mergeAll( vinyls, 'back pads' ), 'back pad', 13 ), ...back.meshes( 'back pad', tags ) );

	}

	// ---- thigh pad: boom, cross tube with two handles, latch lever (built at position 1) -------------------------------------------
	const SWP = V( 0, SW.y, SW.z );
	const thighGroup = new THREE.Group();
	thighGroup.name = 'thigh pad';
	thighGroup.position.copy( SWP );
	host.add( thighGroup );
	{

		const B = TH.boom, C = TH.bar, P = TH.pad, GR = TH.grip, bu = yz( 180 + B.tilt ), f0 = V( B.x, ...B.front ); // bu: rearwards along the boom
		const cd = yz( 180 - C.tilt ), cn = yz( 90 - C.tilt ), cp = ( x, d, n ) => V( C.x + x, C.y, C.z ).addScaledVector( cd, d ).addScaledVector( cn, n ); // cd: rearwards across the bar, cn: up
		const face = ( e ) => ( { point: cp( 0, - C.w / 2 + e, 0 ), normal: cd } );
		tube( thigh, 'frame', [ f0, f0.clone().addScaledVector( bu, 0.33 ) ], X, B.w, B.d, { caps: [ 'start' ], capKey: 'grip', cutEnd: face( 0.002 ) } );
		weld( thigh, 'frame', f0.clone().addScaledVector( bu, 0.26 ), bu, X, B.w, B.d, face( - 0.001 ) );
		tube( thigh, 'frame', [ cp( - C.half, 0, 0 ), cp( C.half, 0, 0 ) ], cd, C.w, C.d, { caps: [ 'start', 'end' ], capKey: 'grip' } );
		for ( const x of [ - 0.1, 0.1 ] ) bolt( thigh, cp( x, 0, C.d / 2 ), cn );
		const pad = placePad( { add: ( k, g, m ) => thigh.add( 'grip', g, m ) }, createUpholsteredPadGeometry( { width: P.w, length: P.d, thickness: P.t, crown: 0.006, cornerRadius: 0.026, edgeRadius: 0.024, bottomRadius: 0.006, wrap: 0.014, segments: { side: 0.036, corner: 5, top: 7 } } ), basis( cp( - 0.0005, 0.006, - C.d / 2 ), X, neg( cn ), cd ) );
		pad.translate( 0, - SW.y, - SW.z );
		// handles lean inwards; aluminium collars at both ends of the grip
		for ( const s of [ - 1, 1 ] ) {

			const bin = { add: ( k, g, m ) => thigh.add( k === 'mark' ? 'zinc' : k, g, m ) }, p0 = cp( s * GR.out, - 0.008, C.d / 2 - 0.004 );
			gripBar( bin, [ p0, V( C.x + s * GR.tip[ 0 ], GR.tip[ 1 ], GR.tip[ 2 ] ) ], GR.len );
			const r = 0.0135, e = p0.clone().addScaledVector( cn, 0.0045 );
			thigh.add( 'frame', createWeldBeadGeometry( Array.from( { length: 18 }, ( _, i ) => e.clone().addScaledVector( X, r * Math.cos( i / 9 * Math.PI ) ).addScaledVector( cd, r * Math.sin( i / 9 * Math.PI ) ) ), { radius: 0.003, segments: 4 } ) );

		}

		// latch: cross lever on the boom, crank beside it, pin into the fixed sector
		const lv = V( 0, ...TH.lever ), pin = SWP.clone().addScaledVector( yz( TH.deg ), TH.hole ), pd = pin.clone().sub( lv ), pl = pd.length();
		pd.normalize();
		flat( thigh, 'frame', rounded( [ [ - 0.013, - 0.013, 0.0125 ], [ pl + 0.01, - 0.011, 0.01 ], [ pl + 0.01, 0.011, 0.01 ], [ - 0.013, 0.013, 0.0125 ] ] ), lv.clone().setX( - 0.0708 ), pd, cross( X, pd ), 0.0028, [], 0.0005 );
		thigh.add( 'zinc', cylY( 0.0049, 0.0235, { seg: 18, chamfer: 0.001 } ), alongAxis( pin.clone().setX( - 0.0926 ), X ) );
		thigh.add( 'frame', roundTubeGeometry( [ lv.clone().setX( - 0.0695 ), lv.clone().setX( 0.012 ) ], 0.0125, 24 ) );
		thigh.add( 'grip', cylY( 0.0172, 0.026, { seg: 28, chamfer: 0.0025 } ), alongAxis( lv.clone().setX( 0.008 ), X ) );
		const under = f0.y + ( lv.z - f0.z ) * - Math.tan( B.tilt * D2R ) * - 1 + B.d / 2;
		for ( const x of [ - 0.056, - 0.008 ] ) thigh.add( 'frame', boxAt( x, ( under + lv.y ) / 2 - 0.004, lv.z, 0.006, lv.y - under + 0.004, 0.022, 0.001 ) );
		thighGroup.add( vinylMesh( pad, 'thigh pad', 15 ), ...binMeshes( thigh, 'thigh pad', tags, SWP ) );

	}

	// ---- shaft, cam, start plate, stop lug (all keyed to the shaft) --------------------------------------------------------------
	const F = leverFrame( { pivot: PIV.clone(), axis: X.clone(), ref: Z, out: X } ); // positive angle: the roller swings down and back
	const camC = V( CM.x, D.pivot + CM.dy, CM.dz );
	const radial = yz( CM.clamp ), along = yz( CM.clamp - 90 ); // along: over the cam's top, away from the incoming cable
	const camEnd = camC.clone().addScaledVector( radial, CM.r ).addScaledVector( along, CM.lead );
	const xArmL = AR.x + AR.w / 2, xArmR = AR.x - AR.w / 2;
	{

		const rs = D.shaft, hub = V( CM.x, D.pivot, 0 ), nut = V( - 0.8065, D.pivot, 0 ), xEnd = MA.x + 0.023;
		cam.add( 'zinc', cylY( rs, xEnd - nut.x, { chamfer: 0.0012, seg: 40 } ), alongAxis( nut, X ) );
		cam.add( 'zinc', G.createHexNutGeometry( { acrossFlats: 0.0365, height: 0.0115, boreRadius: 0.012 } ), alongAxis( nut, neg( X ) ) );
		cam.add( 'zinc', cylY( 0.012, 0.0145, { seg: 24 } ), alongAxis( nut, neg( X ) ) );
		// disc: circle under the cable groove, flattened top
		const rd = CM.r - 0.0055, sh = [];
		for ( let k = 0; k <= 56; k ++ ) sh.push( polar( rd, CM.rim[ 0 ] + ( CM.rim[ 1 ] - CM.rim[ 0 ] ) * k / 56 ) );
		const brow = new THREE.CatmullRomCurve3( [ sh[ 56 ], [ 0.168, 0.085 ], [ 0.12, 0.122 ], [ 0.06, 0.147 ], [ - 0.003, 0.157 ], [ - 0.065, 0.148 ], [ - 0.12, 0.126 ], sh[ 0 ] ].map( ( p ) => V( 0, p[ 1 ], p[ 0 ] ) ), false, 'centripetal' );
		for ( let k = 1; k < 20; k ++ ) { const p = brow.getPoint( k / 20 ); sh.push( [ p.z, p.y ] ); }
		const oz = - CM.dz, oy = - CM.dy; // shaft centre seen from the disc centre
		flat( cam, 'arm', sh, camC, Z, Y, 0.0075, [ [ oz, oy, rs + 0.0003 ], [ 0.005, - 0.1, 0.0075 ], [ - 0.115, - 0.055, 0.0055 ], [ 0.135, - 0.03, 0.0055 ] ], 0.001 );
		const rr = CM.r - CABLE_D / 2 - 0.0002, hw = 0.008, gw = 0.0036, top = CM.r + 0.0055;
		const profile = [ [ CM.r - 0.0115, - hw + 0.001 ], [ CM.r - 0.0105, - hw ], [ top - 0.001, - hw ], [ top, - hw + 0.001 ], [ top, - gw - 0.0022 ], [ rr + 0.0018, - gw ], [ rr, - gw + 0.0022 ], [ rr, gw - 0.0022 ], [ rr + 0.0018, gw ], [ top, gw + 0.0022 ], [ top, hw - 0.001 ], [ top - 0.001, hw ], [ CM.r - 0.0105, hw ], [ CM.r - 0.0115, hw - 0.001 ] ];
		cam.add( 'arm', arcSweep( profile, CM.rim[ 0 ], CM.rim[ 1 ], 64 ), new THREE.Matrix4().makeTranslation( camC.x, camC.y, camC.z ) );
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
		const pu = yz( PN.mid - 90 ), pv = yz( PN.mid ), pc = PIV.clone().addScaledVector( pv, PN.r ).setX( PN.x ), w = 0.024; // pu: up and forward along the plate, pv: away from the shaft
		const plate = G.roundedRectShape( 2 * PN.half + 0.032, 2 * w, 0.012, 5 ), at = ( k ) => PIV.clone().addScaledVector( yz( PN.deg - AR.start * k ), PN.r ).setX( PN.x );
		for ( let k = 0; k < AR.starts; k ++ ) {

			const r = at( k ).sub( pc );
			plate.holes.push( new THREE.Path( G.roundedRectShape( 0.0128, 0.026, 0.0062, 4 ).getPoints( 4 ).map( ( p ) => p.clone().add( new THREE.Vector2( r.dot( pu ), - 0.0065 ) ) ).reverse() ) );

		}

		cam.add( 'zinc', G.createPlateGeometry( plate, { thickness: 0.006, bevel: 0.0007, bevelSegments: 1, curveSegments: 6 } ), basis( pc, pu, pv, neg( X ) ) );
		const bolts = [ - 1, 1 ].map( ( s ) => pc.clone().addScaledVector( pu, s * PN.half ) ), sx = PN.x - 0.003, cx = CM.x + 0.0037;
		for ( const p of bolts ) {

			cam.add( 'zinc', cylY( 0.0095, sx - cx + 0.0004, { seg: 20 } ), alongAxis( p.clone().setX( cx - 0.0002 ), X ) );
			bolt( cam, p.clone().setX( PN.x + 0.003 ), X, true );

		}

		bolt( cam, bolts[ 1 ].clone().setX( CM.x - 0.0037 ), neg( X ) );
		for ( let k = 0; k < AR.starts; k ++ ) { const r = at( k ).sub( pc ); digits( cam, 'arm', String( k + 1 ), 0.0085, basis( pc.clone().addScaledVector( pu, r.dot( pu ) ).addScaledVector( pv, 0.0145 ).setX( PN.x + 0.0034 ), neg( pu ), pv, X ) ); }

		// stop lug on the cam's outer side; it rests on a rubber buffer on the upper cross rail
		const SP = D.stop, y0 = D.upper.y + 1.5 * I, yc = y0 + 0.0262, xo = SP.x - 0.012, xi = CM.x - 0.0036;
		cam.add( 'arm', boxAt( ( xo + xi ) / 2, yc + 0.008, SP.z, xi - xo, 0.016, 0.026, 0.0015 ) );
		cam.add( 'arm', boxAt( xi - 0.005, yc + 0.03, SP.z, 0.0102, 0.06, 0.026, 0.0015 ) );
		bolt( cam, V( xi - 0.01, yc + 0.042, SP.z ), neg( X ) );
		ud.stopPoint = V( SP.x, yc, SP.z );
		ud.stopNormal = Y.clone();
		frame.add( 'frame', boxAt( SP.x - 0.003, y0 + 0.0022, SP.z, 0.036, 0.005, 0.034, 0.001 ) );
		frame.add( 'rubber', boxAt( SP.x, ( y0 + 0.0044 + yc - 0.0003 ) / 2, SP.z, 0.021, yc - 0.0003 - y0 - 0.0044, 0.022, 0.002 ) );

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
		for ( const [ f, s, len ] of [ [ xArmL, 1, 0.0262 ], [ xArmR, - 1, 0.0058 ] ] ) {

			arm.add( 'arm', ringY( 0.0335, D.shaft + 0.0004, len, { seg: 40 } ), alongAxis( V( f - s * 0.001, D.pivot, 0 ), V( s, 0, 0 ) ) );
			ring( arm, 'arm', V( f + s * 0.0008, D.pivot, 0 ), 0.0335 );

		}

		arm.add( 'zinc', ringY( 0.0285, D.shaft + 0.0003, 0.0045, { seg: 36 } ), alongAxis( V( xArmL + 0.0258, D.pivot, 0 ), X ) );
		// counterweight: flange on the tube, black block
		arm.add( 'arm', bb( W.w - 0.006, 0.2, 0.008, 0.0015 ), basis( AP( W.x, - W.t0 + 0.004, W.n ), X, AN, AU ) );
		weld( arm, 'arm', AP( AR.x, - W.t0 + 0.009 ), AU, X, AR.w, AR.d );
		arm.add( 'cap', bb( W.w, 2 * W.half, W.t1 - W.t0, 0.006, 4 ), basis( AP( W.x, - ( W.t0 + W.t1 ) / 2, W.n ), X, AN, AU ) );
		for ( const n of [ - 0.075, 0.075 ] ) bolt( arm, AP( W.x, - W.t0 + 0.008, W.n + n ), AU );

		// start-position pin: bracket on the arm's tower side, long guide to the plate on the cam, pull knob on the user's side
		const pd = yz( PN.deg ), pn = yz( PN.deg + 90 ), pin = PIV.clone().addScaledVector( pd, PN.r ), xb = xArmR - 0.0045;
		flat( arm, 'arm', rounded( [ [ 0.02, - 0.036, 0.004 ], [ 0.02, 0.03, 0.004 ], [ PN.r + 0.004, 0.017, 0.016 ], [ PN.r + 0.02, 0, 0.012 ], [ PN.r + 0.004, - 0.017, 0.016 ] ] ), V( xb, D.pivot, 0 ), pd, pn, 0.009, [ [ PN.r, 0, 0.0062 ] ] );
		arm.add( 'zinc', cylY( 0.0056, 0.05, { seg: 20, chamfer: 0.001 } ), alongAxis( pin.clone().setX( PN.x - 0.0045 ), X ) );
		arm.add( 'cap', ringY( 0.0125, 0.0058, xb - 0.0045 - ( PN.x + 0.02 ), { seg: 28, chamfer: 0.0015 } ), alongAxis( pin.clone().setX( PN.x + 0.02 ), X ) );
		arm.add( 'zinc', ringY( 0.0145, 0.0058, 0.011, { seg: 6 } ), alongAxis( pin.clone().setX( xb + 0.0045 ), X ) );
		arm.add( 'zinc', cylY( 0.0056, 0.03, { seg: 20 } ), alongAxis( pin.clone().setX( xb + 0.0155 ), X ) );
		arm.add( 'cap', G.revolveProfile( [ [ 0.0001, 0 ], [ 0.0105, 0 ], [ 0.012, 0.003 ], [ 0.018, 0.007 ], [ 0.0195, 0.0105 ], [ 0.018, 0.0155 ], [ 0.012, 0.019 ], [ 0.0001, 0.02 ] ], { segments: 28, creaseAngle: 40 } ), alongAxis( pin.clone().setX( xb + 0.036 ), X ) );
		// hole row for the ankle pad link, along the top of the arm
		for ( let k = 0; k < CK.positions; k ++ ) arm.add( 'zinc', bb( 0.026, 0.0009, 0.0022, 0.0002, 1 ), basis( AP( AR.x, LK.t - k * LK.step + 0.046, AR.d / 2 + 0.0003 ), X, AN, AU ) );

	}

	const armGroup = new THREE.Group();
	armGroup.name = 'curl arm';
	armGroup.position.copy( PIV );
	armGroup.add( ...binMeshes( arm, 'curl arm', tags, PIV ) );
	host.add( armGroup );

	// ---- link: bar over the arm with a slide and a handle at the knee; slides in five steps and turns the crank ----------------------------
	const linkB = AP( AR.x, LK.t, LK.n ), cr1 = K.clone().addScaledVector( CD, - CK.link ).setX( AR.x ), linkV = cr1.clone().sub( linkB ), linkL = linkV.length(), LU = linkV.clone().divideScalar( linkL );
	const linkGroup = new THREE.Group();
	linkGroup.name = 'ankle pad link';
	linkGroup.position.copy( linkB ).sub( PIV );
	armGroup.add( linkGroup );
	{

		const LN = cross( LU, X ), lp = ( t, n, x = 0 ) => linkB.clone().addScaledVector( LU, t ).addScaledVector( LN, n ).setX( AR.x + x ), lm = ( p ) => basis( p, X, LN, cross( X, LN ) );
		tube( link, 'cap', [ lp( - 0.028, 0 ), lp( linkL + 0.016, 0 ) ], X, LK.w, LK.h, { radius: 0.004 } );
		for ( const t of [ - 0.028, linkL + 0.016 ] ) link.add( 'cap', bb( LK.w - 0.001, LK.h - 0.001, 0.002, 0.0006, 1 ), lm( lp( t, 0 ) ) );
		// slide: two cheeks that straddle the arm's top, cross pins, spring pin housing
		const low = AR.d / 2 - LK.n - 0.012, ch = 0.0036, xc = AR.w / 2 + 0.0012 + ch / 2;
		for ( const s of [ - 1, 1 ] ) {

			flat( link, 'cap', rounded( [ [ - 0.03, low, 0.008 ], [ 0.072, low, 0.008 ], [ 0.072, - 0.008, 0.01 ], [ 0.02, 0.019, 0.016 ], [ - 0.03, 0.019, 0.012 ] ] ), lp( 0, 0, s * xc ), LU, LN, ch );
			for ( const [ t, n ] of [ [ 0, 0 ], [ 0.05, - 0.012 ] ] ) link.add( 'cap', cylY( 0.0068, 0.0046, { seg: 20, chamfer: 0.0012 } ), alongAxis( lp( t, n, s * ( xc + ch / 2 - 0.0002 ) ), V( s, 0, 0 ) ) );
			link.add( 'cap', bb( xc - LK.w / 2, 0.012, 0.016, 0.001, 1 ), lm( lp( 0, 0, s * ( xc + LK.w / 2 ) / 2 ) ) );

		}

		// handle: rubber sleeve with a flanged end, leans forward out of the slide
		const h0 = lp( - 0.022, 0.016 ), hd = LU.clone().multiplyScalar( 0.5 ).addScaledVector( LN, 0.866 ).normalize();
		link.add( 'cap', G.revolveProfile( [ [ 0.0001, 0 ], [ 0.0145, 0 ], [ 0.0145, 0.012 ], [ 0.0112, 0.014 ], [ 0.0105, 0.088 ], [ 0.0118, 0.1 ], [ 0.0165, 0.102 ], [ 0.0172, 0.105 ], [ 0.016, 0.109 ], [ 0.0001, 0.11 ] ], { segments: 28, creaseAngle: 40 } ), alongAxis( h0, hd ) );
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
		crank.add( 'zinc', cylY( RO.shaft, RO.x1 + 0.004 - xA, { seg: 32, chamfer: 0.001 } ), alongAxis( rollerAxis.clone().setX( xA ), X ) );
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
		node( 'cam', camC.clone(), X, CM.r, neg( Z ), Y, 'cam' ),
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
	const state = { curl: 0, angle: 0, lift: 0, selectedPlate: 1, startPosition: 1, anklePad: CK.built, thighPad: TH.built, backPad: BK.built, addOn: 0 };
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

	function setThighPad( n ) {

		state.thighPad = int( n, TH.built, 1, TH.positions );
		thighGroup.quaternion.setFromAxisAngle( X, - ( state.thighPad - TH.built ) * TH.step * D2R );
		return state.thighPad;

	}

	function setBackPad( n ) {

		state.backPad = int( n, BK.built, 1, BK.positions );
		backGroup.position.copy( RD ).multiplyScalar( ( state.backPad - BK.built ) * BK.pitch );
		return state.backPad;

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
		state, setCurl, setSelectedPlate, setStartPosition, setAnklePad, setThighPad, setBackPad, setAddOn, stack, cableRig: cable, rig, armOffsets,
		parts: { host, tower: tower.group, arm: armGroup, cam: camGroup, roller: crankGroup, link: linkGroup, thigh: thighGroup, back: backGroup, stack: stack.group },
		frameMeshes, gripPoints: { roller: rollerAxis.clone().setX( ( RO.x0 + RO.x1 ) / 2 ).sub( PIV ) }, romDeg: AR.rom, camCentre: camC.clone(), railDir: RD.clone(), linkPins: { link: LU.clone().multiplyScalar( linkL ), crank: cr1.clone().sub( K.clone().setX( cr1.x ) ).add( V( cr1.x - K.x, 0, 0 ) ), rest: linkB.clone().sub( PIV ) },
		cableRoute: {
			ratio: '1:1 onto the cam', restLength: cable.restLength,
			pulleys: nodes.filter( ( n ) => n.type === 'pulley' ).map( ( n, i ) => ( { name: n.name, pitchRadius: n.radius, centre: n.centre.toArray(), wrapDeg: cable.restPath.contacts[ i ].wrapDeg } ) ),
		},
	} );
	setSelectedPlate( o.selectedPlate );
	setAddOn( o.addOn );
	setBackPad( o.backPad );
	setThighPad( o.thighPad );
	setAnklePad( o.anklePad );
	setStartPosition( o.startPosition );
	setCurl( o.curl );
	return initFinish( root, meta, o.finish );

}
