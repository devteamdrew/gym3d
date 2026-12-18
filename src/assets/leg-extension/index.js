// Selectorized leg extension in the style of a commercial selectorized leg extension.
// Values are tagged SOURCE (published) or ESTIMATED.
//
// Everything is built in MACHINE space (metres): z = 0 and y = DIM.pivot the knee / arm pivot, +Z the way the user
// faces, x = 0 near the machine's middle, inside one group shifted so the footprint is centred on the origin.
//   tower     on the user's right (-X), 64 in tall, turned 20 deg towards the user (its own frame: DIM.tower)
//   base      rail from the tower forward to the cam post, cross rail, side rail under the seat, rear leg
//   frame     cam post (far bearing), curved main post (near bearing), seat rail that falls 20.5 deg to the rear
//   cam       shaft, hub plate + round cam mounted far off centre, start-position sector, stop lug
//   arm       swings on the shaft; a pull pin locks it to the sector in one of five start positions; counterweight
//             above, roller on a crank below (five positions)
//   back pad  on a tube between two carriage plates that roll along the seat rail (five positions)
//
// Drive: stem fitting -> T1 (tower top) -> T2 (bracket in front of the tower) -> straight down -> L1 (under the upper
// cross rail, here the cable leaves the tower's plane for the cam's) -> under the CAM -> clamp on the cam's front.
// Extending the knee swings the arm forward and up; the cam's low side runs forward and winds the cable on.
// Lift is solved from constant cable length (createRouteRig), never animated.
//
// Live: setExtension( u ), setSelectedPlate( n ), setStartPosition( 1..5 ), setAnklePad( 1..5 ), setBackPad( 1..5 ), setAddOn( 0..2 ).
import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createUpholsteredPadGeometry } from '../_shared/upholstered-pad.js';
import { bentPath, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import { senseFor, createRouteRig } from '../_shared/cable-system.js';
import { leverFrame, PartBin, binMeshes, alongAxis, roundTubeGeometry, createLeverRig } from '../_shared/lever-arm.js';
import { cylY, ringY } from '../_shared/linear-carriage.js';
import { V, X, Y, Z, neg, yz, FLOOR, CABLE_D, PR, rounded, flat, arcSweep, outlinePad, rollerPad, createKit, buildTower } from './select-kit.js';
import meta from './meta.json';

const I = G.INCH;
const D2R = Math.PI / 180;

export const DIM = {
	published: { x: 41 * I, y: 64 * I, z: 47 * I },
	shift: { x: 0.2083, z: 0.3859 }, // machine space -> asset origin (footprint centre)
	pivot: 0.731,
	tower: { origin: [ - 0.4682, - 0.6632 ], yaw: - 20, top: 64 * I, placard: 1.412, deck: 0.195, bottom: 0.2196 },
	xc: 0.055, // centre plane of the seat, seat rail, back pad
	cam: { x: - 0.6165, dy: - 0.124, dz: - 0.02, r: 0.1432, rim: [ - 34, - 212 ], clamp: - 38, lead: 0.02 },
	low: { y: 0.475 }, // L1 axle height
	camPost: { foot: - 0.6205, top: - 0.681, h: 0.811, w: 3.5 * I, d: 2 * I },
	base: { x: - 0.618, front: 0.067, cross: - 0.228 },
	upper: { y: 0.5935, bend: [ - 0.6925, - 0.27 ], end: [ - 0.6655, - 0.03 ] },
	main: { x: - 0.241, z: - 0.25, knee: 0.595, tip: [ 0.784, 0.058 ], bend: 0.22 },
	seatRail: { slope: 20.5, start: [ 0.5657, - 0.1856 ], corner: [ 0.3306, - 0.814 ], foot: - 0.889, bend: 0.12 },
	side: { front: - 0.096 },
	bar: { s: 0.127, h: 1.25 * I, end: 0.166 }, // under the seat's front: centre along the seat, height, free end
	seat: { y: 0.6321, z: - 0.3, t: 0.053, outline: [ [ 0.255, 0.272, 0.055 ], [ 0.248, 0.19, 0.2 ], [ 0.178, - 0.06, 0.25 ], [ 0.16, - 0.272, 0.042 ], [ 0.0715, - 0.272, 0.034 ], [ 0.0715, - 0.137, 0.022 ], [ - 0.0715, - 0.137, 0.022 ], [ - 0.0715, - 0.272, 0.034 ], [ - 0.16, - 0.272, 0.042 ], [ - 0.178, - 0.06, 0.25 ], [ - 0.248, 0.19, 0.2 ], [ - 0.255, 0.272, 0.055 ] ] },
	back: { lean: 34, y: 0.8, z: - 0.893, pad: [ 0.8, - 0.7985 ], w: 0.28, len: 0.605, t: 0.046, crown: 0.006, positions: 5, pitch: 0.038, built: 5 },
	arm: { x: - 0.3876, deg: 67.3, low: - 0.374, high: 0.1456, w: 2 * I, d: 3 * I, rom: 106, start: 10, starts: 5 },
	weight: { w: 0.081, t0: 0.1456, t1: 0.2456, half: 0.1185, n: 0.0037 },
	crank: { t: - 0.344, len: 0.154, deg: - 14.4, step: 10, positions: 5, built: 3, x: 0.0475, plate: 0.008, hole: 0.06 },
	roller: { x0: - 0.205, x1: 0.3, r: 0.057, shaft: 0.0155 },
	shaft: 0.75 * I,
	pin: { r: 0.13, deg: 169, x: - 0.4285 }, // start sector: hole circle, first hole, plate plane
	grip: { out: 0.25, z: - 0.372, tip: [ 0.495, - 0.57 ] },
	pitchRadius: PR,
};

const PIV = V( 0, DIM.pivot, 0 );
// arm at rest: AU up the arm (towards the counterweight), AN square to it (forward and down)
const AU = yz( DIM.arm.deg ), AN = yz( DIM.arm.deg - 90 );
const AP = ( x, t, n = 0 ) => PIV.clone().addScaledVector( AU, t ).addScaledVector( AN, n ).setX( x );
// seat rail: RD down and back along it, RN square to it (up)
const RD = yz( 180 + DIM.seatRail.slope ), RN = yz( 90 + DIM.seatRail.slope );
const R0 = V( 0, ...DIM.seatRail.start );
const RP = ( s, h, x = DIM.xc ) => R0.clone().addScaledVector( RD, s ).addScaledVector( RN, h ).setX( x );
// back pad: BU up its tube, BN out of its face (forward and up)
const BU = yz( 90 + DIM.back.lean ), BN = yz( DIM.back.lean );
const BP = ( u, n, x = DIM.xc ) => V( x, DIM.back.y, DIM.back.z ).addScaledVector( BU, u ).addScaledVector( BN, n );

// top plate first: 1 x 10 lb, then 19 x 15 lb = 295 lb (published); kg labels 5 + 19 x 7 = 138 kg (published)
export const PLATES = Array.from( { length: 20 }, ( _, i ) => ( i ? { lb: 15, kg: 7, length: 0.375 } : { lb: 10, kg: 5, length: 0.255 } ) );
export const DEFAULTS = { extension: 0, selectedPlate: 6, startPosition: 1, anklePad: 3, backPad: 3, addOn: 0, units: 'lb', shroud: true, wear: 0.1 };

/** Bent sheet: path in the XY plane, thickness t, from z = back( y ) to z = front, all faces closed. */
function guardSheet( path, t, back, front ) {

	const pos = [], rows = path.map( ( p, i ) => {

		const d = path[ Math.min( i + 1, path.length - 1 ) ].clone().sub( path[ Math.max( i - 1, 0 ) ] ).normalize(), n = V( - d.y, d.x ).multiplyScalar( t / 2 ), zb = back( p.y );
		return [ p.clone().add( n ).setZ( zb ), p.clone().add( n ).setZ( front ), p.clone().sub( n ).setZ( front ), p.clone().sub( n ).setZ( zb ) ];

	} );
	const quad = ( a, b, c, d ) => [ a, b, c, a, c, d ].forEach( ( v ) => pos.push( ...v.toArray() ) );
	for ( let i = 1; i < rows.length; i ++ ) for ( let k = 0; k < 4; k ++ ) quad( rows[ i - 1 ][ k ], rows[ i ][ k ], rows[ i ][ ( k + 1 ) % 4 ], rows[ i - 1 ][ ( k + 1 ) % 4 ] );
	quad( ...rows[ 0 ] );
	quad( ...rows[ rows.length - 1 ].slice().reverse() );
	let g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( new Float32Array( pos.length / 3 * 2 ).map( ( _, i ) => pos[ Math.floor( i / 2 ) * 3 + ( i % 2 ? 1 : 2 ) ] ), 2 ) );
	g = toCreasedNormals( g, 0.7 );
	g.setIndex( Array.from( { length: pos.length / 3 }, ( _, i ) => i ) );
	return g;

}

/** Placard pictograms: thigh with the quadriceps marked, seated figure with the knee bent and straight. */
function pictogram( d ) {

	d( 0, 'mark', - 0.03, 0.018, 0.016, 0.026, 0.026 );
	d( 0, 'red', - 0.02, 0.03, 0.014, 0.034, 0.009 );
	d( 0, 'mark', 0.02, 0.018, 0.012, - 0.034, 0.015 );
	d( 0, 'mark', 0.012, - 0.037, 0.026, - 0.04, 0.008 );
	for ( const b of [ 1, 2 ] ) {

		d( b, 'mark', - 0.021, 0.037, - 0.021, 0.0372, 0.015 );
		d( b, 'mark', - 0.02, 0.02, - 0.013, - 0.008, 0.013 );
		d( b, 'mark', - 0.012, - 0.011, 0.013, - 0.004, 0.011 );
		d( b, 'mark', - 0.03, 0.026, - 0.022, - 0.016, 0.004 );
		d( b, 'mark', - 0.02, - 0.021, 0.008, - 0.0145, 0.004 );
		d( b, 'mark', - 0.006, - 0.02, - 0.006, - 0.04, 0.004 );
		d( b, 'red', - 0.006, - 0.003, 0.011, 0.0015, 0.0055 );

	}

	d( 1, 'mark', 0.015, - 0.006, 0.009, - 0.034, 0.008 );
	d( 1, 'mark', 0.009, - 0.036, 0.019, - 0.037, 0.005 );
	d( 2, 'mark', 0.016, - 0.003, 0.041, 0.006, 0.008 );
	d( 2, 'mark', 0.042, 0.006, 0.039, 0.015, 0.005 );

}

/**
 * @param {object} [options]
 * @param {number} [options.extension=0]      stroke 0 (knee bent, cam on its stop) .. 1 (leg straight)
 * @param {number} [options.selectedPlate=6]  pin position = plates lifted (1..20)
 * @param {number} [options.startPosition=1]  range-of-motion pin, 1 (full 106 deg) .. 5 (starts 40 deg further forward)
 * @param {number} [options.anklePad=3]       roller position on its crank, 1 (lowest, long shins) .. 5 (highest)
 * @param {number} [options.backPad=3]        back pad number on the seat rail, 1 (furthest forward) .. 5
 * @param {number} [options.addOn=0]          5 lb add-on weights dropped onto the stack (0..2)
 * @param {'lb'|'kg'} [options.units='lb']    plate numbers
 * @param {boolean} [options.shroud=true]     frosted panel behind the stack
 * @param {number} [options.wear=0.1]         powder-coat edge wear
 * @param {string|object} [options.finish]    finish spec
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM, AR = D.arm, CM = D.cam, CK = D.crank, RO = D.roller, RL = D.seatRail, BK = D.back, XC = D.xc, PN = D.pin;
	const units = o.units === 'kg' ? 'kg' : 'lb';
	const root = new THREE.Group();
	root.name = 'leg-extension';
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
		chrome: [ 'metal', { seed: 3 } ],
		rubber: [ 'rubber', { seed: 5 } ],
		cap: [ 'plastic', { seed: 6, params: { roughness: 0.5 } } ],
		sheave: [ 'sheaves', { seed: 7, params: { roughness: 0.4 } } ],
		grip: [ 'grips', { seed: 8, params: { roughness: 0.7 } } ],
		mark: [ 'labels', { seed: 9, params: { roughness: 0.45 } } ],
		placard: [ 'placard', { seed: 10, params: { roughness: 0.5 } } ],
		red: [ 'accent', { seed: 11, params: { roughness: 0.45 } } ],
	};
	const kit = createKit(), { bb, boxAt, bolt, weld, tube, foot, pulley, basis, vinylMesh, placePad, flangeBearing, axisDecal, collar, gripBar } = kit;
	const frame = new PartBin(), cam = new PartBin(), arm = new PartBin(), crank = new PartBin(), back = new PartBin();
	/** Weld bead round a shaft along X. */
	const ring = ( bin, key, c, r, k = 24 ) => bin.add( key, createWeldBeadGeometry( Array.from( { length: k }, ( _, i ) => c.clone().addScaledVector( Y, r * Math.cos( i / k * 2 * Math.PI ) ).addScaledVector( Z, r * Math.sin( i / k * 2 * Math.PI ) ) ), { radius: 0.003, segments: 4 } ) );
	const digits = ( bin, key, txt, h, m ) => G.stencilTextShapes( txt, h, { weight: 1.3, spacing: 0.16 } ).forEach( ( g ) => bin.add( key, new THREE.ShapeGeometry( new THREE.Shape( g.outer ), 3 ), m ) );
	const cross = ( a, b ) => new THREE.Vector3().crossVectors( a, b );

	// ---- tower (turned towards the user) -------------------------------------------------------------------
	const TW = D.tower, TM = new THREE.Matrix4().makeRotationY( TW.yaw * D2R ).setPosition( TW.origin[ 0 ], 0, TW.origin[ 1 ] );
	const tower = buildTower( kit, frame, { matrix: TM, top: TW.top, placard: TW.placard, plates: PLATES, units, bottom: TW.bottom, deck: TW.deck, shroud: o.shroud, pictogram } );
	const stack = tower.stack;
	host.add( tower.group );
	const postFace = ( d ) => ( { point: tower.point( V( 0, 0, tower.faceF + d ) ), normal: tower.dir( Z ) } ); // front face of the front post

	// ---- base: rail to the cam post, cross rail, side rail, rear leg, feet ---------------------------------------
	const yB = FLOOR + 1.5 * I, topB = FLOOR + 3 * I, BA = D.base, CP = D.camPost, MA = D.main;
	{

		const b0 = tower.point( V( tower.nc, 0, tower.faceF - 0.03 ) );
		tube( frame, 'frame', [ V( BA.x, yB, b0.z ), V( BA.x, yB, BA.front ) ], X, 2 * I, 3 * I, { caps: [ 'end' ], cutStart: postFace( - 0.002 ) } );
		weld( frame, 'frame', V( BA.x, yB, b0.z + 0.05 ), Z, X, 2 * I, 3 * I, postFace( 0.001 ) );
		foot( frame, BA.x, 0.008, 0.158, 0.08, [ [ - 0.061, 0 ], [ 0.061, 0 ] ] );
		// cross rail, its flange bolted to the side rail
		const x0 = BA.x + I, x1 = XC - I;
		tube( frame, 'frame', [ V( x0 - 0.002, yB, BA.cross ), V( x1 - 0.0064, yB, BA.cross ) ], Z, 4 * I, 3 * I );
		weld( frame, 'frame', V( x0 + 0.001, yB, BA.cross ), X, Z, 4 * I, 3 * I );
		weld( frame, 'frame', V( x1 - 0.0075, yB, BA.cross ), X, Z, 4 * I, 3 * I );
		frame.add( 'frame', boxAt( x1 - 0.0032, yB, - 0.28, 0.0064, 2.9 * I, 0.19, 0.0012 ) );
		for ( const z of [ - 0.2085, - 0.351 ] ) bolt( frame, V( XC + I, yB - 0.001, z ), X );
		// side rail: front cap, butted onto the rear leg
		const legA = V( XC, FLOOR, RL.foot ), legB = V( XC, ...RL.corner ), ld = legB.clone().sub( legA ).normalize(), ln = V( 0, - ld.z, ld.y ); // ln: forward
		const onLeg = ( d ) => ( { point: legA.clone().addScaledVector( ln, I + d ), normal: neg( ln ) } );
		tube( frame, 'frame', [ V( XC, yB, D.side.front ), V( XC, yB, RL.foot + 0.02 ) ], X, 2 * I, 3 * I, { caps: [ 'start' ], cutEnd: onLeg( - 0.002 ) } );
		weld( frame, 'frame', V( XC, yB, RL.foot + 0.1 ), neg( Z ), X, 2 * I, 3 * I, onLeg( 0.001 ) );
		foot( frame, XC + 0.004, - 0.152, 0.158, 0.08, [ [ - 0.06, - 0.006 ], [ 0.06, - 0.006 ] ] );
		const turned = new THREE.Matrix4().makeRotationY( - 40 * D2R ).setPosition( XC + 0.002, 0, RL.foot - 0.002 );
		foot( { add: ( k, g, m ) => frame.add( k, g, m ? turned.clone().multiply( m ) : turned ) }, 0, 0, 0.165, 0.076, [ [ - 0.064, 0 ], [ 0.064, 0 ] ] );
		// seat rail and rear leg: one bent tube
		tube( frame, 'frame', [ RP( 0, 0 ), legB, legA ], X, 2 * I, 2 * I, { bend: RL.bend, seg: 16, cutEnd: { point: V( 0, FLOOR, 0 ), normal: neg( Y ) } } );
		weld( frame, 'frame', legA.clone().addScaledVector( ld, 0.05 ), ld, X, 2 * I, 2 * I, { point: V( 0, FLOOR + 0.001, 0 ), normal: Y } );
		// seat post
		const zP = - 0.34;
		tube( frame, 'frame', [ V( XC, topB - 0.002, zP ), V( XC, 0.45, zP ) ], X, 2 * I, 2 * I, { cutEnd: { point: RP( 0, - I + 0.002 ), normal: RN } } );
		weld( frame, 'frame', V( XC, topB + 0.001, zP ), Y, X, 2 * I, 2 * I );
		weld( frame, 'frame', V( XC, 0.3, zP ), Y, X, 2 * I, 2 * I, { point: RP( 0, - I - 0.001 ), normal: RN } );

	}

	// ---- cam post, upper cross rail, main post, seat supports, guards, L1 -------------------------------------------------
	const L1 = tower.cable.drop.clone().setY( D.low.y ).setX( CM.x ).add( V( 0, 0, PR ) );
	{

		const c0 = V( CP.foot, topB - 0.002, 0 ), c1 = V( CP.top, CP.h, 0 ), cd = c1.clone().sub( c0 ).normalize();
		tube( frame, 'frame', [ c0, c1 ], Z, CP.w, CP.d, { caps: [ 'end' ], cutStart: { point: c0, normal: Y } } );
		weld( frame, 'frame', c0.clone().addScaledVector( cd, 0.04 ), cd, Z, CP.w, CP.d, { point: V( 0, topB + 0.001, 0 ), normal: Y } );
		flangeBearing( frame, V( - 0.6945, D.pivot, 0 ), - 1, 69, 0.057, 0.0196, 0.016 );
		// upper cross rail: leaves the tower square, then turns to the cam post
		const UP = D.upper, u0 = tower.point( V( tower.nc - I, UP.y, tower.faceF - 0.02 ) ), u1 = V( UP.bend[ 0 ], UP.y, UP.bend[ 1 ] ), u2 = V( UP.end[ 0 ], UP.y, UP.end[ 1 ] );
		tube( frame, 'frame', [ u0, u1, u2 ], Y, 3 * I, 2 * I, { bend: 0.12, seg: 8, cutStart: postFace( - 0.002 ) } );
		weld( frame, 'frame', u0.clone().addScaledVector( tower.dir( Z ), 0.05 ), u1.clone().sub( u0 ).normalize(), Y, 3 * I, 2 * I, postFace( 0.001 ) );
		weld( frame, 'frame', u2, u2.clone().sub( u1 ).normalize(), Y, 3 * I, 2 * I, { point: V( 0, 0, - CP.w / 2 - 0.001 ), normal: Z } );
		// main post: up from the cross rail, forward to the knee line, carries the near bearing
		const m0 = V( MA.x, topB - 0.002, MA.z );
		tube( frame, 'frame', [ m0, V( MA.x, MA.knee, MA.z ), V( MA.x, ...MA.tip ) ], X, 2 * I, 4 * I, { bend: MA.bend, seg: 20, caps: [ 'end' ] } );
		weld( frame, 'frame', V( MA.x, topB + 0.001, MA.z ), Y, X, 2 * I, 4 * I );
		const xL = MA.x + I, xR = MA.x - I;
		flangeBearing( frame, V( xR, D.pivot, 0 ), - 1, 68.5 );
		for ( const k of [ - 0.057, 0.057 ] ) bolt( frame, V( xL, D.pivot, 0 ).addScaledVector( yz( 68.5 ), k ), X );
		axisDecal( frame, V( xL, D.pivot, 0 ), 1 );
		// front seat support: flat 2 x 1.25 in bar off the main post, square to the seat; the rail is bolted to its back
		const ST = D.seat, SB = D.bar, tz = yz( RL.slope ), q = ( s, h, x ) => V( x, ST.y, ST.z ).addScaledVector( tz, s ).addScaledVector( RN, h - ST.t );
		const hB = - 0.0064 - SB.h / 2, bw = q( SB.s, hB, xL - 0.003 );
		tube( frame, 'frame', [ bw, q( SB.s, hB, SB.end ) ], tz, 2 * I, SB.h, { caps: [ 'end' ] } );
		weld( frame, 'frame', q( SB.s, hB, xL + 0.001 ), X, tz, 2 * I, SB.h );
		const rel = q( SB.s - I - 0.0032, hB, 0 ).sub( R0 ), hR = rel.dot( RN );
		frame.add( 'frame', bb( 0.13, 0.075, 0.0064, 0.0012 ), basis( RP( rel.dot( RD ), hR - 0.0095 ), X, RN, tz ) );
		for ( const x of [ XC - 0.043, XC + 0.043 ] ) bolt( frame, q( SB.s + I, hB, x ), tz );
		bolt( frame, q( SB.s + I, hB, xL + 0.018 ), tz, true );
		for ( const [ s, w ] of [ [ SB.s, 0.3 ], [ - 0.068, 0.2 ] ] ) frame.add( 'frame', bb( w, 0.006, 0.05, 0.0012 ), basis( q( s, - 0.0032, XC ), X, RN, tz ) );
		for ( const x of [ - 1, 1 ] ) bolt( frame, q( - 0.068, - 0.0062, XC + x * 0.08 ), neg( RN ), true );
		const rear = q( - 0.068, - 0.006, 0 ).sub( R0 ), hT = rear.dot( RN );
		frame.add( 'frame', bb( 0.045, hT - I + 0.003, 0.046, 0.001 ), basis( RP( rear.dot( RD ), ( hT + I ) / 2 ), X, RN, neg( RD ) ) );

		// cam guard: bent black sheet outside the cam, standing on the cross rail, its rear edge slanted; two screws
		const gp = [ V( - 0.634, 0.81 ), V( - 0.69, 0.75 ), V( - 0.7, 0.632 ) ], guard = guardSheet( bentPath( gp, 0.03, 6 ), 0.003, ( y ) => - 0.152 - 0.075 * Math.min( 1, ( 0.812 - y ) / 0.15 ) ** 0.75, - 0.055 );
		frame.add( 'cap', guard );
		for ( const [ x, y, z, nx, ny ] of [ [ - 0.6667, 0.775, - 0.125, - 0.731, 0.682 ], [ - 0.6976, 0.66, - 0.1, - 0.9964, 0.0847 ] ] ) bolt( frame, V( x + nx * 0.0015, y + ny * 0.0015, z ), V( nx, ny ).normalize(), true );

		// pinch guard with a warning triangle, under the cross rail
		const warn = ( z, y, x, s ) => {

			const tri = ( key, r, l ) => flat( frame, key, rounded( [ [ z - r, y - r * 0.6, r * 0.18 ], [ z + r, y - r * 0.6, r * 0.18 ], [ z, y + r * 1.1, r * 0.18 ] ], 3 ), V( x + s * l, 0, 0 ), Z, Y, 0.0005, [], 0 );
			tri( 'mark', 0.021, 0.0003 );
			tri( 'placard', 0.0172, 0.0006 );
			flat( frame, 'mark', [ [ z - 0.0014, y - 0.002 ], [ z + 0.0014, y - 0.002 ], [ z + 0.0022, y + 0.009 ], [ z - 0.0022, y + 0.009 ] ], V( x + s * 0.0009, 0, 0 ), Z, Y, 0.0005, [], 0 );
			flat( frame, 'mark', [ [ z - 0.0016, y - 0.0075 ], [ z + 0.0016, y - 0.0075 ], [ z + 0.0016, y - 0.0045 ], [ z - 0.0016, y - 0.0045 ] ], V( x + s * 0.0009, 0, 0 ), Z, Y, 0.0005, [], 0 );

		};

		const xg = - 0.6535;
		flat( frame, 'frame', rounded( [ [ - 0.163, 0.562, 0.002 ], [ - 0.163, 0.395, 0.01 ], [ - 0.03, 0.395, 0.01 ], [ - 0.03, 0.562, 0.002 ] ] ), V( xg, 0, 0 ), Z, Y, 0.005 );
		warn( - 0.09, 0.442, xg - 0.0025, - 1 );

		// L1 between two cheek plates: the outer one hangs under the cross rail, both are welded to the tower post
		const gap = 0.0062, pt = 0.1875 * I, hs = 0.0115 + gap + pt;
		pulley( frame, { name: 'L1', segments: 40, housing: 'none', housingGap: gap, boltSpan: hs }, L1, X, Y );
		for ( const s of [ - 1, 1 ] ) {

			const x = CM.x + s * ( hs - pt / 2 ), zr = s > 0 ? - 0.4235 : - 0.4415;
			const low = [ [ zr, 0.557, 0 ], [ zr, 0.372, 0.004 ], [ - 0.238, 0.4, 0.016 ] ];
			flat( frame, 'frame', rounded( s < 0 ? [ ...low, [ - 0.238, 0.557, 0.002 ] ] : [ ...low, [ - 0.238, 0.47, 0.004 ], [ - 0.178, 0.5, 0.008 ], [ - 0.178, 0.557, 0.01 ], [ - 0.26, 0.57, 0.02 ] ] ), V( x, 0, 0 ), Z, Y, pt );
			frame.add( 'frame', roundTubeGeometry( [ V( x, 0.376, zr + 0.0012 ), V( x, 0.553, zr + 0.0012 ) ], 0.0034, 8 ) );

		}

		warn( - 0.275, 0.532, CM.x + hs, 1 );
		frame.add( 'frame', boxAt( CM.x, 0.548, - 0.262, 2 * ( hs - pt ) + 0.002, 0.012, 0.03, 0.001 ) ); // spacer between the cheeks

	}

	// ---- seat, hand grips, position numbers -----------------------------------------------------------------------------------
	{

		const ST = D.seat, geo = outlinePad( { outline: rounded( ST.outline, 8 ), thickness: ST.t, edge: 0.016, roll: 0.0165, crown: 0.005, step: 0.016 } );
		const c = V( XC, ST.y, ST.z ).addScaledVector( RN, - ST.t );
		host.add( vinylMesh( placePad( frame, geo, basis( c, X, RN, yz( RL.slope ) ) ), 'seat', 12 ) );
		const GR = D.grip, yr = RL.start[ 0 ] - ( RL.start[ 1 ] - GR.z ) * Math.tan( RL.slope * D2R ) + 0.002;
		for ( const s of [ - 1, 1 ] ) {

			gripBar( frame, bentPath( [ V( XC + s * ( I - 0.003 ), yr, GR.z ), V( XC + s * GR.out, yr + 0.028, GR.z ), V( XC + s * GR.out, ...GR.tip ) ], 0.04, 12 ), 0.146 );
			ring( frame, 'frame', V( XC + s * ( I + 0.001 ), yr, GR.z ), 0.0135, 18 );

		}

		// numbers on the user's side of the rail, read at the front edge of the carriage plate
		const face = ( s, h, l ) => basis( RP( s, h, XC + I + l ), RD, RN, X ), first = ( - 0.455 - RL.start[ 1 ] ) / RD.z;
		frame.add( 'placard', bb( BK.positions * BK.pitch, 0.026, 0.0006, 0.0002, 1 ), face( first + 2 * BK.pitch - 0.008, 0.004, 0.0003 ) );
		for ( let k = 0; k < BK.positions; k ++ ) {

			digits( frame, 'mark', String( k + 1 ), 0.014, face( first + k * BK.pitch - 0.012, 0.004, 0.0008 ) );
			frame.add( 'mark', bb( 0.0012, 0.022, 0.0004, 0.0001, 1 ), face( first + k * BK.pitch, 0.004, 0.0007 ) );

		}

	}

	// ---- back pad carriage (built at position 5, the default shown) -------------------------------------------------------
	const backGroup = new THREE.Group();
	backGroup.name = 'back pad';
	host.add( backGroup );
	{

		const xs = 0.0493, t = 0.25 * I;
		const out = rounded( [ [ - 0.607, 0.474, 0.022 ], [ - 0.632, 0.515, 0.026 ], [ - 0.725, 0.553, 0.03 ], [ - 0.785, 0.443, 0.034 ], [ - 0.778, 0.377, 0.03 ], [ - 0.712, 0.38, 0.02 ], [ - 0.69, 0.289, 0.03 ], [ - 0.612, 0.289, 0.032 ], [ - 0.612, 0.4, 0.03 ] ] );
		const rollers = [ [ 0.4605, - 0.6516 ], [ 0.4286, - 0.742 ], [ 0.3439, - 0.6571 ] ];
		for ( const s of [ - 1, 1 ] ) {

			flat( back, 'frame', out, V( XC + s * xs, 0, 0 ), Z, Y, t, [ [ - 0.684, 0.44, 0.0045 ] ] );
			for ( const [ y, z ] of [ ...rollers, [ 0.4908, - 0.6966 ] ] ) bolt( back, V( XC + s * ( xs + t / 2 ), y, z ), V( s, 0, 0 ) );
			back.add( 'frame', boxAt( 0, 0, 0, 0.0211, 0.044, 0.06, 0.001 ), basis( BP( - 0.345, 0, XC + s * 0.0356 ), X, BN, neg( BU ) ) ); // spacers between tube and plates

		}

		for ( const [ y, z ] of rollers ) {

			const r = Math.abs( V( 0, y, z ).sub( R0 ).dot( RN ) ) - I - 0.0004;
			back.add( 'cap', G.revolveProfile( [ [ 0.0001, 0 ], [ r - 0.0015, 0 ], [ r, 0.0015 ], [ r, 0.0825 ], [ r - 0.0015, 0.084 ], [ 0.0001, 0.084 ] ], { segments: 32, creaseAngle: 40 } ), alongAxis( V( XC - 0.042, y, z ), X ) );
			back.add( 'zinc', cylY( 0.0065, 2 * xs - t, { seg: 16 } ), alongAxis( V( XC - xs + t / 2, y, z ), X ) );

		}

		tube( back, 'frame', [ BP( - 0.372, 0 ), BP( 0.221, 0 ) ], X, 2 * I, 2 * I, { caps: [ 'start', 'end' ] } );
		// tabs between the tube and the pad, one bolt each side per tab
		const padAt = V( 0, ...BK.pad ).sub( V( 0, BK.y, BK.z ) ), nP = padAt.dot( BN ) - BK.t - BK.crown; // pad underside above the tube's axis
		for ( const u of [ 0.17, 0, - 0.165 ] ) {

			flat( back, 'frame', rounded( [ [ - 0.066, - 0.019, 0.016 ], [ 0.066, - 0.019, 0.016 ], [ 0.066, 0.019, 0.016 ], [ - 0.066, 0.019, 0.016 ] ] ), BP( u, nP - 0.003 ), X, BU, 0.0055 );
			for ( const s of [ - 1, 1 ] ) {

				bolt( back, BP( u, nP - 0.0058, XC + s * 0.05 ), neg( BN ) );
				back.add( 'frame', roundTubeGeometry( [ BP( u - 0.017, nP - 0.0062, XC + s * ( I + 0.001 ) ), BP( u + 0.017, nP - 0.0062, XC + s * ( I + 0.001 ) ) ], 0.0026, 8 ) );

			}

		}

		const pad = placePad( { add: ( k, g, m ) => back.add( 'cap', g, m ) }, createUpholsteredPadGeometry( { width: BK.w, length: BK.len, thickness: BK.t, crown: BK.crown, cornerRadius: 0.045, edgeRadius: 0.018, bottomRadius: 0.006, wrap: 0.014, segments: { side: 0.019, corner: 8, top: 7 } } ), basis( BP( padAt.dot( BU ), nP ), neg( X ), BN, BU ) );
		// release lever behind the pad, pin housing on the plate
		const xl = XC + xs + t / 2;
		back.add( 'cap', cylY( 0.0125, 0.02, { seg: 24, chamfer: 0.002 } ), alongAxis( V( xl, 0.511, - 0.672 ), X ) );
		const lv = bentPath( [ V( xl + 0.013, 0.506, - 0.667 ), V( xl + 0.013, 0.566, - 0.742 ), V( xl + 0.013, 0.584, - 0.796 ), V( xl + 0.013, 0.606, - 0.872 ) ], 0.03, 6 );
		back.add( 'cap', roundTubeGeometry( lv, 0.0062, 14 ) );
		for ( const [ a, b ] of [ [ 0, 1 ], [ lv.length - 1, lv.length - 2 ] ] ) back.add( 'cap', G.revolveProfile( [ [ 0.0062, - 0.001 ], [ 0.005, 0.003 ], [ 0.0001, 0.005 ] ], { segments: 14, creaseAngle: 60 } ), alongAxis( lv[ a ], lv[ a ].clone().sub( lv[ b ] ).normalize() ) );
		backGroup.add( vinylMesh( pad, 'back pad', 13 ), ...back.meshes( 'back pad', tags ) );

	}

	// ---- shaft, cam, start sector, stop lug (all keyed to the shaft) --------------------------------------------------------------
	const F = leverFrame( { pivot: PIV.clone(), axis: neg( X ), ref: Z, out: X } ); // positive angle: the arm's low end swings forward and up
	const camC = V( CM.x, D.pivot + CM.dy, CM.dz );
	const radial = yz( CM.clamp ), along = yz( CM.clamp + 90 ); // along: up the cam's front, away from the incoming cable
	const camEnd = camC.clone().addScaledVector( radial, CM.r ).addScaledVector( along, CM.lead );
	const polar = ( r, deg ) => { const p = yz( deg ); return [ p.z * r, p.y * r ]; };
	{

		const rs = D.shaft, hub = V( CM.x, D.pivot, 0 ), nut = V( - 0.7265, D.pivot, 0 );
		cam.add( 'zinc', cylY( rs, 0.5085, { chamfer: 0.0012, seg: 40 } ), alongAxis( nut, X ) );
		cam.add( 'zinc', G.createHexNutGeometry( { acrossFlats: 0.0365, height: 0.0115, boreRadius: 0.012 } ), alongAxis( nut, neg( X ) ) );
		cam.add( 'zinc', cylY( 0.012, 0.0145, { seg: 24 } ), alongAxis( nut, neg( X ) ) );
		// disc and hub in one plate (hull of the two circles), one tooling hole
		const rd = CM.r - 0.0055, rh = 0.046, e = Math.hypot( CM.dy, CM.dz ), up = Math.atan2( - CM.dy, - CM.dz ) / D2R, half = Math.acos( ( rd - rh ) / e ) / D2R, sh = [];
		for ( let k = 0; k <= 60; k ++ ) sh.push( polar( rd, up + half + ( 360 - 2 * half ) * k / 60 ) );
		for ( let k = 0; k <= 14; k ++ ) { const p = polar( rh, up - half + 2 * half * k / 14 ); sh.push( [ p[ 0 ] - CM.dz, p[ 1 ] - CM.dy ] ); }
		flat( cam, 'arm', sh, camC, Z, Y, 0.0075, [ [ - CM.dz, - CM.dy, rs + 0.0003 ], [ 0.07, 0.03, 0.0055 ] ], 0.001 );
		const rr = CM.r - CABLE_D / 2 - 0.0002, hw = 0.008, gw = 0.0036, top = CM.r + 0.0055;
		const profile = [ [ CM.r - 0.0115, - hw + 0.001 ], [ CM.r - 0.0105, - hw ], [ top - 0.001, - hw ], [ top, - hw + 0.001 ], [ top, - gw - 0.0022 ], [ rr + 0.0018, - gw ], [ rr, - gw + 0.0022 ], [ rr, gw - 0.0022 ], [ rr + 0.0018, gw ], [ top, gw + 0.0022 ], [ top, hw - 0.001 ], [ top - 0.001, hw ], [ CM.r - 0.0105, hw ], [ CM.r - 0.0115, hw - 0.001 ] ];
		cam.add( 'arm', arcSweep( profile, CM.rim[ 1 ], CM.rim[ 0 ], 64 ), new THREE.Matrix4().makeTranslation( camC.x, camC.y, camC.z ) );
		cam.add( 'arm', ringY( 0.029, rs + 0.0003, 0.026, { seg: 40 } ), alongAxis( hub.clone().setX( CM.x - 0.004 ), X ) );
		ring( cam, 'arm', hub.clone().setX( CM.x + 0.0045 ), 0.029 );
		collar( cam, V( CM.x + 0.0231, D.pivot, 0 ), X, 0.0295, rs + 0.0002, 0.016, 'zinc' );
		cam.add( 'arm', ringY( 0.0245, rs + 0.0002, 0.1445, { seg: 36, chamfer: 0.001 } ), alongAxis( V( CM.x + 0.0396, D.pivot, 0 ), X ) ); // spacer sleeve, cam to start sector
		// clamp: lugs on the disc, swaged cable end pinned between them
		const lug = camEnd.clone().addScaledVector( along, 0.008 );
		for ( const s of [ - 1, 1 ] ) {

			const m = camC.clone().addScaledVector( radial, CM.r ).addScaledVector( along, CM.lead + 0.004 );
			flat( cam, 'arm', rounded( [ [ - 0.034, - 0.018, 0.004 ], [ 0.011, - 0.012, 0.006 ], [ 0.011, 0.016, 0.008 ], [ - 0.034, 0.018, 0.004 ] ] ), m.setX( CM.x + s * 0.0088 ), radial, along, 0.0048 );
			cam.add( 'arm', bb( 0.018, 0.026, 0.0034, 0.0006 ), basis( m.clone().addScaledVector( radial, - 0.0245 ).setX( CM.x + s * 0.0052 ), radial, along, cross( radial, along ) ) );
			bolt( cam, lug.clone().setX( CM.x + s * 0.0112 ), V( s, 0, 0 ), true );

		}

		cam.add( 'zinc', cylY( 0.0045, 0.0224, { seg: 16 } ), alongAxis( lug.clone().setX( CM.x - 0.0112 ), X ) );
		// stop lug: flat bar on the disc; its end face rests on the rubber buffer on the inner cheek plate's nose
		const tip = V( 0, 0.5, - 0.145 ), phi = Math.atan2( tip.y - D.pivot, tip.z ) / D2R, er = yz( phi ), fwd = yz( phi + 90 ), bwd = neg( fwd ); // fwd: the way the lug leaves the buffer
		const foot0 = V( 0, camC.y + 0.012, camC.z - 0.085 ), ld = tip.clone().sub( foot0 ).normalize(), lw = V( 0, ld.z, - ld.y ), xk = CM.x + 0.0191;
		const L = ( p, a, va, b = 0, vb = fwd ) => { const q = p.clone().addScaledVector( va, a ).addScaledVector( vb, b ); return [ q.z, q.y ]; };
		flat( cam, 'arm', [ L( tip, 0.013, er ), L( tip, - 0.013, er ), L( tip, - 0.013, er, 0.012 ), L( foot0, - 0.016, lw ), L( foot0, 0.016, lw ), L( tip, 0.013, er, 0.014 ) ], V( xk, 0, 0 ), Z, Y, 0.0096 );
		for ( const k of [ - 0.005, 0.013 ] ) bolt( cam, foot0.clone().addScaledVector( ld, k ).setX( xk + 0.0048 ), X, true );
		cam.add( 'arm', bb( 0.0112, 0.026, 0.028, 0.001 ), basis( foot0.clone().addScaledVector( ld, 0.004 ).setX( CM.x + 0.0092 ), X, lw, cross( X, lw ) ) );
		const bc = tip.clone().addScaledVector( bwd, 0.0093 ).setX( xk );
		ud.stopPoint = tip.clone().setX( xk );
		ud.stopNormal = fwd.clone();
		frame.add( 'rubber', bb( 0.013, 0.018, 0.026, 0.002 ), basis( bc, X, bwd, cross( X, bwd ) ) );
		frame.add( 'frame', bb( 0.016, 0.006, 0.032, 0.001 ), basis( bc.clone().addScaledVector( bwd, 0.0119 ), X, bwd, cross( X, bwd ) ) );

		// start sector: five numbered holes
		const span = AR.start * ( AR.starts - 1 ), a0 = PN.deg - 11, a1 = PN.deg + span + 11, sec = [];
		for ( let k = 0; k <= 18; k ++ ) sec.push( polar( PN.r + 0.02, a0 + ( a1 - a0 ) * k / 18 ) );
		for ( let k = 0; k <= 12; k ++ ) sec.push( polar( 0.036, a1 + 25 + ( 310 - ( a1 - a0 ) ) * k / 12 ) );
		flat( cam, 'arm', sec, V( PN.x, D.pivot, 0 ), Z, Y, 0.0064, [ [ 0, 0, rs + 0.0003 ], ...Array.from( { length: AR.starts }, ( _, k ) => [ ...polar( PN.r, PN.deg + AR.start * k ), 0.0062 ] ) ] );
		ring( cam, 'arm', V( PN.x - 0.0032, D.pivot, 0 ), 0.0245 );
		for ( let k = 0; k < AR.starts; k ++ ) { const d = PN.deg + AR.start * k; digits( cam, 'zinc', String( k + 1 ), 0.0095, basis( PIV.clone().addScaledVector( yz( d ), PN.r - 0.018 ).setX( PN.x + 0.0034 ), yz( d - 90 ), neg( yz( d ) ), X ) ); }

	}

	const camGroup = new THREE.Group();
	camGroup.name = 'cam';
	camGroup.position.copy( PIV );
	camGroup.add( ...binMeshes( cam, 'cam', tags, PIV ) );
	host.add( camGroup );
	{

		// swaged end of the cable, rides the cam
		const b = new PartBin();
		b.add( 'zinc', G.revolveProfile( [ [ 0.0001, - 0.012 ], [ 0.005, - 0.012 ], [ 0.0056, - 0.011 ], [ 0.0056, 0.013 ], [ 0.0048, 0.014 ], [ 0.0001, 0.014 ] ], { segments: 20, creaseAngle: 40 } ), alongAxis( camEnd, along ) );
		const m = binMeshes( b, 'cable clamp', tags, PIV );
		m.forEach( ( q ) => ( q.userData.cableIgnore = true ) );
		camGroup.add( ...m );

	}

	// ---- arm: tube on a bearing hub, counterweight, start-position pin with its lever ------------------------------------------------
	const K = AP( 0, CK.t ), CD = yz( CK.deg ), tail = CK.deg + 180; // crank pivot; pivot -> roller at the built position
	const armL = AR.x + AR.w / 2, armR = AR.x - AR.w / 2;
	{

		const W = D.weight;
		tube( arm, 'arm', [ AP( AR.x, AR.low ), AP( AR.x, AR.high - 0.007 ) ], X, AR.w, AR.d, { caps: [ 'start' ] } );
		for ( const [ f, s, len ] of [ [ armL, 1, 0.0262 ], [ armR, - 1, 0.0058 ] ] ) {

			arm.add( 'arm', ringY( 0.0335, D.shaft + 0.0004, len, { seg: 40 } ), alongAxis( V( f - s * 0.001, D.pivot, 0 ), V( s, 0, 0 ) ) );
			ring( arm, 'arm', V( f + s * 0.0008, D.pivot, 0 ), 0.0335 );

		}

		arm.add( 'zinc', ringY( 0.0285, D.shaft + 0.0003, 0.0045, { seg: 36 } ), alongAxis( V( armL + 0.0258, D.pivot, 0 ), X ) );
		// counterweight: flange on the tube, black block
		const AX = cross( X, AU );
		arm.add( 'arm', bb( W.w - 0.006, 0.008, 0.2, 0.0015 ), basis( AP( AR.x, W.t0 - 0.004, W.n ), X, AU, AX ) );
		weld( arm, 'arm', AP( AR.x, W.t0 - 0.009 ), AU, X, AR.w, AR.d );
		arm.add( 'cap', bb( W.w, W.t1 - W.t0, 2 * W.half, 0.006, 4 ), basis( AP( AR.x, ( W.t0 + W.t1 ) / 2, W.n ), X, AU, AX ) );
		for ( const n of [ - 0.075, 0.075 ] ) bolt( arm, AP( AR.x, W.t0 - 0.008, W.n + n ), neg( AU ) );

		// start-position pin: bracket on the tube, spring housing, lever with a black grip and a bright tip
		const pd = yz( PN.deg ), pn = yz( PN.deg + 90 ), pin = PIV.clone().addScaledVector( pd, PN.r ), xb = armR + 0.0045;
		flat( arm, 'arm', rounded( [ [ 0.02, - 0.03, 0.004 ], [ 0.02, 0.034, 0.004 ], [ PN.r + 0.004, 0.017, 0.016 ], [ PN.r + 0.022, 0, 0.012 ], [ PN.r + 0.004, - 0.017, 0.016 ] ] ), V( xb, D.pivot, 0 ), pd, pn, 0.009, [ [ PN.r, 0, 0.0062 ] ] );
		arm.add( 'zinc', cylY( 0.0056, 0.034, { seg: 20 } ), alongAxis( pin.clone().setX( PN.x - 0.0065 ), X ) );
		arm.add( 'zinc', ringY( 0.0135, 0.0056, 0.034, { seg: 28 } ), alongAxis( pin.clone().setX( xb + 0.0045 ), X ) );
		arm.add( 'cap', ringY( 0.0165, 0.0075, 0.012, { seg: 28 } ), alongAxis( pin.clone().setX( xb + 0.0345 ), X ) );
		const h0 = pin.clone().setX( xb + 0.0405 ), h1 = PIV.clone().addScaledVector( pd, PN.r + 0.1 ).setX( xb + 0.0405 );
		arm.add( 'zinc', roundTubeGeometry( [ h0, h1 ], 0.0055, 16 ) );
		arm.add( 'cap', ringY( 0.0115, 0.0054, 0.066, { seg: 24, chamfer: 0.0015 } ), alongAxis( h1.clone().addScaledVector( pd, - 0.068 ), pd ) );
		arm.add( 'zinc', cylY( 0.0118, 0.008, { seg: 24, chamfer: 0.0016 } ), alongAxis( h1.clone().addScaledVector( pd, - 0.002 ), pd ) );

		// crank sector on the arm's user side: five holes round the crank pivot, a tick per hole
		const at = ( k ) => tail + ( k - CK.built ) * CK.step, fan = [], holes = [ [ 0, 0, 0.0082 ] ];
		for ( let k = 0; k <= 14; k ++ ) fan.push( polar( CK.hole + 0.013, tail - 32 + 64 * k / 14 ) );
		for ( let k = 0; k <= 8; k ++ ) fan.push( polar( 0.024, tail + 60 + 240 * k / 8 ) );
		for ( let k = 1; k <= CK.positions; k ++ ) {

			holes.push( [ ...polar( CK.hole, at( k ) ), 0.0041 ] );
			arm.add( 'zinc', bb( 0.0004, 0.002, 0.008, 0.0001, 1 ), basis( K.clone().addScaledVector( yz( at( k ) ), 0.04 ).setX( armL + 0.0066 ), X, yz( at( k ) + 90 ), yz( at( k ) ) ) );

		}

		flat( arm, 'arm', fan, K.clone().setX( armL + 0.0032 ), Z, Y, 0.0064, holes );

	}

	const armGroup = new THREE.Group();
	armGroup.name = 'extension arm';
	armGroup.position.copy( PIV );
	armGroup.add( ...binMeshes( arm, 'extension arm', tags, PIV ) );
	host.add( armGroup );

	// ---- crank with the shin roller -----------------------------------------------------------------------------------------------------
	const crankGroup = new THREE.Group();
	crankGroup.name = 'shin roller';
	crankGroup.position.copy( K ).sub( PIV );
	armGroup.add( crankGroup );
	const rollerAxis = K.clone().addScaledVector( CD, CK.len );
	{

		const CN = yz( CK.deg + 90 ), t = CK.plate, hw = 0.0165;
		for ( const s of [ - 1, 1 ] ) {

			const x = AR.x + s * CK.x, end = s > 0 ? CK.hole + 0.014 : 0.018, out = V( s, 0, 0 );
			flat( crank, 'arm', rounded( [ [ - end, - hw, 0.014 ], [ CK.len + 0.018, - hw, 0.015 ], [ CK.len + 0.018, hw, 0.015 ], [ - end, hw, 0.014 ] ] ), K.clone().setX( x ), CD, CN, t, [ [ 0, 0, 0.0081 ], ...( s > 0 ? [ [ - CK.hole, 0, 0.0042 ] ] : [] ) ] );
			bolt( crank, K.clone().setX( x + s * t / 2 ), out );
			ring( crank, 'arm', rollerAxis.clone().setX( x + s * ( t / 2 + 0.0004 ) ), RO.shaft, 18 );
			const a = s > 0 ? armL + 0.0068 : armR - 0.0003, b = x - s * ( t / 2 + 0.0002 );
			crank.add( 'cap', ringY( 0.0145, 0.008, Math.abs( b - a ), { seg: 24 } ), alongAxis( K.clone().setX( a ), out ) );

		}

		crank.add( 'zinc', cylY( 0.0079, 2 * CK.x - t, { seg: 20 } ), alongAxis( K.clone().setX( AR.x - CK.x + t / 2 ), X ) );
		// spring pin through the crank's tail into the sector
		const pin = K.clone().addScaledVector( CD, - CK.hole ), xo = AR.x + CK.x + t / 2;
		crank.add( 'zinc', cylY( 0.0038, xo - armL + 0.009, { seg: 16 } ), alongAxis( pin.clone().setX( armL + 0.001 ), X ) );
		crank.add( 'zinc', ringY( 0.0095, 0.0038, 0.018, { seg: 24 } ), alongAxis( pin.clone().setX( xo ), X ) );
		crank.add( 'cap', G.revolveProfile( [ [ 0.0001, 0 ], [ 0.009, 0 ], [ 0.0105, 0.003 ], [ 0.0165, 0.006 ], [ 0.0175, 0.009 ], [ 0.0165, 0.0135 ], [ 0.011, 0.0165 ], [ 0.0001, 0.0175 ] ], { segments: 28, creaseAngle: 40 } ), alongAxis( pin.clone().setX( xo + 0.0185 ), X ) );
		// roller: shaft, collar, vinyl roller, end caps
		const xA = AR.x - CK.x - t / 2 - 0.009, r = RO.r;
		crank.add( 'zinc', cylY( RO.shaft, RO.x1 + 0.004 - xA, { seg: 32, chamfer: 0.001 } ), alongAxis( rollerAxis.clone().setX( xA ), X ) );
		collar( crank, rollerAxis.clone().setX( RO.x0 - 0.018 ), X, 0.0235, RO.shaft + 0.0002, 0.016, 'zinc' );
		crank.add( 'cap', G.revolveProfile( [ [ 0.0001, 0 ], [ r * 0.93, 0 ], [ r * 0.95, 0.0015 ], [ r * 0.93, 0.0042 ], [ r * 0.6, 0.0052 ], [ r * 0.575, 0.0044 ], [ r * 0.55, 0.0052 ], [ 0.0001, 0.006 ] ], { segments: 44, creaseAngle: 30 } ), alongAxis( rollerAxis.clone().setX( RO.x1 ), X ) );
		crank.add( 'cap', ringY( r * 0.94, RO.shaft + 0.0003, 0.002, { seg: 44 } ), alongAxis( rollerAxis.clone().setX( RO.x0 - 0.0018 ), X ) );
		const vinyl = rollerPad( { length: RO.x1 - RO.x0, radius: r, bore: RO.shaft + 0.0004 } ).applyMatrix4( alongAxis( rollerAxis.clone().setX( RO.x0 ), X ) );
		vinyl.translate( - K.x, - K.y, - K.z );
		crankGroup.add( vinylMesh( vinyl, 'shin roller', 14 ), ...binMeshes( crank, 'shin roller', tags, K ) );

	}

	const rig = createLeverRig( { arms: [ { name: 'extension', group: armGroup, pivot: F.pivot, axis: F.axis, restAngle: 0, range: AR.rom, startAngles: Array.from( { length: AR.starts }, ( _, k ) => k * AR.start ) } ], independent: true } );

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
	const state = { extension: 0, angle: 0, lift: 0, selectedPlate: 1, startPosition: 1, anklePad: CK.built, backPad: BK.built, addOn: 0 };
	const turned = ( p, out ) => out.copy( p ).sub( F.pivot ).applyQuaternion( camGroup.quaternion ).add( F.pivot ).sub( p );
	const offsets = { cam: V(), camEnd: V() };
	const armOffsets = () => {

		turned( camC, offsets.cam );
		turned( camEnd, offsets.camEnd );
		return offsets;

	};

	const finite = ( v, d ) => ( Number.isFinite( Number( v ) ) ? Number( v ) : d );
	const int = ( v, d, a, b ) => THREE.MathUtils.clamp( Math.round( finite( v, d ) ), a, b );
	function setExtension( u ) {

		const s = rig.setU( 'extension', finite( u, 0 ) );
		camGroup.quaternion.setFromAxisAngle( F.axis, ( s.angle - ( state.startPosition - 1 ) * AR.start ) * D2R );
		const c = cable.set( armOffsets() );
		stack.setLift( c.lift );
		state.extension = ud.extension = s.u;
		state.angle = s.angle;
		state.lift = ud.lift = c.lift;
		return state;

	}

	/** Re-pins the arm to the cam sector: the stroke then runs from that hole's angle to the same straight-leg end. */
	function setStartPosition( n ) {

		const u = state.extension;
		state.startPosition = int( n, 1, 1, AR.starts );
		rig.setStart( 'extension', state.startPosition - 1 );
		setExtension( u );
		return state.startPosition;

	}

	function setAnklePad( n ) {

		state.anklePad = int( n, CK.built, 1, CK.positions );
		crankGroup.quaternion.setFromAxisAngle( F.axis, ( state.anklePad - CK.built ) * CK.step * D2R );
		return state.anklePad;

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
		state, setExtension, setSelectedPlate, setStartPosition, setAnklePad, setBackPad, setAddOn, stack, cableRig: cable, rig, armOffsets,
		parts: { host, tower: tower.group, arm: armGroup, cam: camGroup, roller: crankGroup, back: backGroup, stack: stack.group },
		frameMeshes, gripPoints: { roller: rollerAxis.clone().setX( ( RO.x0 + RO.x1 ) / 2 ).sub( PIV ) }, romDeg: AR.rom, camCentre: camC.clone(), railDir: RD.clone(),
		cableRoute: {
			ratio: '1:1 onto the cam', restLength: cable.restLength,
			pulleys: nodes.filter( ( n ) => n.type === 'pulley' ).map( ( n, i ) => ( { name: n.name, pitchRadius: n.radius, centre: n.centre.toArray(), wrapDeg: cable.restPath.contacts[ i ].wrapDeg } ) ),
		},
	} );
	setSelectedPlate( o.selectedPlate );
	setAddOn( o.addOn );
	setBackPad( o.backPad );
	setAnklePad( o.anklePad );
	setStartPosition( o.startPosition );
	setExtension( o.extension );
	return initFinish( root, meta, o.finish );

}
