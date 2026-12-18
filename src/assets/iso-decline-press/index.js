// Iso-lateral decline press (plate loaded), in the style of a commercial plate-loaded iso-lateral decline press. Values are tagged SOURCE (published) or ESTIMATED.
//
// Layout (origin floor centre, +Z = front = the user's knees; the user sits on a front-up seat facing
// +Z, reclined against the back pad at the rear; Y up, metres; +X = "right" by this project's convention):
//   FLOOR       2.5x3 side runners (x = +-0.56) on corner feet, a 4x3 cross rail under the seat.
//   SIDE FRAMES per side a curved 2.5x3 front upright (straight down and slightly back from the head
//               frame, then bent forward down to the runner, 1 low storage horn) and a straight rear
//               post (2 storage horns) with a radiused fillet into the runner; two rear cross rails.
//   HEAD FRAME  a flat 68 in high rectangle: 3x4 side beams (cantilevered past the uprights at the
//               front), a front cross beam carrying the four pillow blocks, a rear cross beam.
//   ARMS        two independent lever arms (shared lever-arm.js) hung from the front cross beam: a
//               3 in hub tube on a fixed 1.5 in shaft between two pillow blocks, a 2.5x3 horn limb
//               forward and down to the chrome Olympic horn (pointing out), a 2.5x2.5 grip limb from
//               the horn limb down and back to the grip, a 1x2 bent brace from the inner end of the hub
//               to the grip limb, a grip bar turned inward with a rubber grip. Built in the START pose;
//               each arm turns about -X (positive = press: the grips go forward) through 40 deg.
//               Start: the grip limb rests on a bumper bracketed off the curved upright. Stop: the horn
//               limb's top face meets a bumper under a bracket off the head side beam.
//   SEAT / BACK fixed back pad 42 deg from vertical on a 3x3 spine (floor cross rail -> upper rear
//               cross rail); seat pad tilted 30 deg front-up on a black sleeve over a short post grown
//               out of the spine (6 pop-pin positions, 1 in pitch); a lap belt draped over the seat.
//
// Live (no rebuild): userData.setArmLeft( u ), setArmRight( u ), setArmsBoth( u ), setSeatHeight( i ),
// setArm( side, u ). userData.state = { left, right: { u, angle, contact }, seatHeight, seatTop }.
// userData.rig = the lever rig. Plate anchors: userData.anchors.plateHorns (arm horns kind 'arm',
// parent 'arm-left' | 'arm-right', live; storage horns kind 'storage', parent null), anchors['arm-left'
// | 'arm-right'] = the arm groups. userData.plateMounts() = arm + storage mounts for the renderers.
// Build options `load` (45 lb plates per arm, 0..4) and `storage` (a plate mix on the 6 storage horns),
// both real iron-plates through _shared/plate-loading.js.
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createUpholsteredPadGeometry } from '../_shared/upholstered-pad.js';
import { createSweptTubeGeometry, bentPath, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import {
	PartBin, leverFrame, binMeshes, alongAxis, addMember, addRoundBar, addPlateHorn,
	addStopBumper, addPopPin, createLeverRig, armMounts,
} from '../_shared/lever-arm.js';
import { boxAt, cylY, ringY } from '../_shared/linear-carriage.js';
import { loadPlates, hornMounts } from '../_shared/plate-loading.js';
import meta from './meta.json';

const I = G.INCH;
const T11 = G.GAUGE[ 11 ];
const D2R = Math.PI / 180;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );
/** (z, y) side-profile pair -> Vector3 at x */
const ZY = ( z, y, x = 0 ) => V( x, y, z );

/** Real-world dimensions (metres). SOURCE / ESTIMATED tags on each value. */
export const DIM = ( () => {

	const overall = { depth: 51 * I, width: 67 * I, height: 68 * I };
	const floor = { pad: 0.006, plate: 0.375 * I };
	floor.y = floor.pad + floor.plate;
	const runner = { x: 0.56, w: 2.5 * I, h: 3 * I, zEnd: 0.646, foot: { w: 0.12, d: 0.10 } };
	runner.top = floor.y + runner.h;
	const cross = { z: 0.31, d: 4 * I, h: 3 * I }; // floor cross rail under the seat
	// head frame (side beams 3 wide x 4 tall, top = 68 in)
	const head = { top: overall.height - 0.0006, h: 4 * I, w: 3 * I, zF: 0.215, zR: - 0.578, front: { z: - 0.072, d: 3 * I }, rear: { z: - 0.52, d: 3 * I } };
	head.bottom = head.top - head.h;
	head.mid = head.top - head.h / 2;
	head.inner = runner.x - head.w / 2;
	// curved front upright: centre line corners (z, y) in the side profile, measured
	const upright = { w: 2.5 * I, d: 3 * I, pts: [ [ - 0.051, head.bottom + 0.004 ], [ - 0.184, 0.80 ], [ 0.164, runner.top - 0.02 ] ], bend: 0.2 };
	const post = { z: - 0.52, w: 2.5 * I, d: 3 * I, fillet: 0.08 };
	const rails = { upper: { y: 0.98, h: 4 * I }, lower: { y: 0.50, h: 3 * I }, d: 2.5 * I };
	// pivot (the horn limb runs up behind the head side beam; pillow blocks on the front cross beam)
	const pivot = { z: 0.01, y: 1.65 };
	const arm = { x: 0.42, range: 39.9, phiH: - 38.4, hornR: 0.60, endR: 0.65, w: 2.5 * I, d: 3 * I, junction: 0.384, grip: { w: 2.5 * I, d: 2.5 * I } };
	// grip-limb end, relative to the pivot (z, y): grip 4 in behind the pivot vertical, 36.8 in off the floor
	arm.gripEnd = [ - 0.095, - 0.715 ];
	arm.brace = { t: - 0.13, phi: - 73.5, r1: 0.16, w: 1 * I, d: 2 * I, at: 0.43 }; // `at` = fraction along the grip limb
	const hub = { r: 1.5 * I, x0: 0.245, x1: 0.46 }; // 3 in tube between the pillow blocks (|x|)
	const shaft = { d: 1.5 * I };
	// pillow block = bracket plate + oval 2-bolt flange bearing + boss (close-up 05), 40 mm stack along X
	const block = { w: 0.04, boss: 0.03, bossL: 0.0165, flangeT: 0.014, plateR: 0.075, lobeY: 0.054 };
	block.oval = ovalFlange( 0.04, 0.019, block.lobeY );
	const horn = { length: 0.215, sleeveD: 0.0485, collar: { diameter: 0.105, thickness: 0.012 }, cap: 0.018, flange: { size: 0.095, thickness: 0.375 * I } };
	// grip bar: out of the grip limb end (`out` past the end), elbow, rubber from `foamFrom` to x = +-inner
	const grip = { r: 0.5 * I, foamR: 0.0185, inner: 0.20, out: 0.042, rise: 0.10, foamFrom: 0.03 };
	const bumper = { stop: [ 0.10, 0.17 ], startFromEnd: 0.055, startHalf: 0.035, t: 0.025, th: 0.022, back: 0.008 };
	// storage horns per side: rear post high / low, curved upright low front
	const storage = {
		list: [ { on: 'post', y: 1.03, maxPlate: null }, { on: 'post', y: 0.47, maxPlate: null }, { on: 'upright', y: 0.25, maxPlate: 0.45 } ],
		mount: { w: 0.085, h: 0.17, t: 0.375 * I },
		sleeveD: 0.0485, collar: { diameter: 0.10, thickness: 0.012 }, cap: 0.018, flange: { size: 0.09, thickness: 0.375 * I },
	};
	storage.length = overall.width / 2 - ( runner.x + post.w / 2 ) - storage.mount.t - storage.flange.thickness - storage.collar.thickness - storage.cap;
	// back pad: front-surface bottom point (z, y), leaning back `lean` deg from vertical
	const back = { lean: 42, bottom: [ 0.072, 0.539 ], len: 0.80, w: 0.32, t: 0.075, plateT: 0.008 };
	const spine = { w: 3 * I };
	// seat: post grown out of the spine, black sleeve over it carrying the seat pad
	const seat = { w: 0.40, len: 0.36, t: 0.075, crown: 0.006, tilt: 30, lean: 6, postAt: [ 0.31, 0.30 ], post: { w: 2.5 * I, top: 0.45 }, sleeve: { w: 3 * I, len: 0.20, top0: 0.47, pin: 0.04 }, block: 0.03, fwd: 0.085, pitch: 1 * I, positions: 6, def: 0 };
	const belt = { w: 0.045, t: 0.003, e: - 0.07 };
	return { overall, floor, runner, cross, head, upright, post, rails, pivot, arm, hub, shaft, block, horn, grip, bumper, storage, back, spine, seat, belt };

} )();

export const DEFAULTS = { armLeft: 0, armRight: 0, armsBoth: 0, seatHeight: DIM.seat.def, load: 0, storage: false, wear: 0.1 };

// plate mix for the storage preview, per side: rear post high, rear post low, front upright low
// (the official recommended mix 6 x 45, 4 x 25, 4 x 10 lb, minus the 4 x 45 that go on the arms)
const STORAGE_MIX = [ [ 45 ], [ 25, 25 ], [ 10, 10 ] ];

// ---------------------------------------------------------------------------------
/** Oval 2-bolt flange outline (a, b): convex hull of a centre circle (radius rc) and two bolt lobes
 * (radius rl) at b = +-ly. Counter-clockwise. */
function ovalFlange( rc, rl, ly ) {

	const pts = [];
	const ring = ( cx, cy, r ) => {

		for ( let k = 0; k < 40; k ++ ) pts.push( [ cx + r * Math.cos( k * Math.PI / 20 ), cy + r * Math.sin( k * Math.PI / 20 ) ] );

	};

	ring( 0, 0, rc );
	ring( 0, ly, rl );
	ring( 0, - ly, rl );
	pts.sort( ( p, q ) => p[ 0 ] - q[ 0 ] || p[ 1 ] - q[ 1 ] );
	const cross = ( o, a, b ) => ( a[ 0 ] - o[ 0 ] ) * ( b[ 1 ] - o[ 1 ] ) - ( a[ 1 ] - o[ 1 ] ) * ( b[ 0 ] - o[ 0 ] );
	const half = ( list ) => {

		const h = [];
		for ( const p of list ) {

			while ( h.length >= 2 && cross( h[ h.length - 2 ], h[ h.length - 1 ], p ) <= 1e-12 ) h.pop();
			h.push( p );

		}

		h.pop();
		return h;

	};

	return [ ...half( pts ), ...half( pts.slice().reverse() ) ];

}

const basis =( o, u, v, n ) => new THREE.Matrix4().makeBasis( u, v, n ).setPosition( o );

function onSurface( p, nrm, spin = 0 ) {

	const y = nrm.clone().normalize();
	const ref = Math.abs( y.y ) > 0.9 ? V( 1, 0, 0 ) : V( 0, 1, 0 );
	const x = new THREE.Vector3().crossVectors( ref, y ).normalize();
	const z = new THREE.Vector3().crossVectors( x, y ).normalize();
	const m = basis( p, x, y, z );
	if ( spin ) m.multiply( new THREE.Matrix4().makeRotationY( spin ) );
	return m;

}

function hardwareKit() {

	const ring = ( od, id, th ) => G.revolveProfile( [ [ id / 2, 0 ], [ od / 2 - th * 0.25, 0 ], [ od / 2, th * 0.35 ], [ od / 2, th ], [ id / 2, th ] ], { segments: 18, closed: true, creaseAngle: 40 } );
	return {
		head: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.3125 * I } ),
		washer: ring( 1.06 * I, 0.53 * I, 0.1 * I ),
		nut: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.4375 * I } ),
		stub: G.createChamferedCylinderGeometry( { radius: 0.245 * I, length: 0.3 * I, chamfer: 0.03 * I, center: false, segments: 14 } ),
		bigHead: G.createHexBoltHeadGeometry( { acrossFlats: 1.125 * I, height: 0.45 * I } ),
		bigWasher: ring( 1.9 * I, 0.8 * I, 0.14 * I ),
	};

}

function splitGroups( geo ) {

	return geo.groups.map( ( g ) => {

		const part = new THREE.BufferGeometry();
		for ( const [ k, a ] of Object.entries( geo.attributes ) ) part.setAttribute( k, a );
		part.setIndex( new THREE.BufferAttribute( geo.index.array.slice( g.start, g.start + g.count ), 1 ) );
		return part;

	} );

}

/** Builders bound to one bin (asset space). */
function kit( bin, hw ) {

	return {
		tube( key, start, axis, side, opts ) {

			bin.add( key, G.createTubeGeometry( { wall: T11, ...opts } ), alongAxis( start, axis.clone().normalize(), side ) );

		},
		member( key, points, w, d, side, cutStart, cutEnd, bend = 0 ) {

			const pts = bend > 0 && points.length > 2 ? bentPath( points, bend, 14 ) : points;
			bin.add( key, createSweptTubeGeometry( { points: pts, width: w, depth: d, side, cutStart, cutEnd } ) );
			return pts;

		},
		/** MIG fillet where a tube (axis dir through origin) meets a plane: rippled bead on the cut outline. */
		weld( key, origin, dir, side, w, d, plane, radius = 0.003 ) {

			bin.add( key, createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius: 2 * T11, plane } ), { radius, pitch: 0.0085, segments: 5 } ) );

		},
		endCap( at, axis, side, w, d ) {

			bin.add( 'cap', G.createEndCapGeometry( { width: w, depth: d, wall: T11, radius: 2 * T11 } ), alongAxis( at, axis, side ) );

		},
		/** Flat plate from an outline (a, b) on axes u, v at origin, thickness along n (from the face). */
		plate( key, pts, origin, u, v, n, thick, holes = [], bevel = 0.0008 ) {

			let uu = u.clone(), P = pts, Hh = holes;
			if ( new THREE.Vector3().crossVectors( u, v ).dot( n ) < 0 ) {

				uu = u.clone().negate();
				P = pts.map( ( [ a, b ] ) => [ - a, b ] ).reverse();
				Hh = holes.map( ( [ a, b, r ] ) => [ - a, b, r ] );

			}

			const shape = new THREE.Shape();
			P.forEach( ( [ a, b ], i ) => ( i ? shape.lineTo( a, b ) : shape.moveTo( a, b ) ) );
			shape.closePath();
			for ( const [ a, b, r ] of Hh ) shape.holes.push( G.circlePath( r, a, b ) );
			const g = G.createPlateGeometry( shape, { thickness: thick, bevel, bevelSegments: 2, curveSegments: 16 } );
			bin.add( key, g, basis( origin.clone().addScaledVector( n, thick / 2 ), uu, v.clone(), n.clone() ) );

		},
		/** Box on an orthonormal basis (ex, ey, ez), sizes along each. */
		box( key, centre, ex, ey, ez, sx, sy, sz, r = 0.0015 ) {

			bin.add( key, G.createBevelBoxGeometry( { width: sx, height: sy, depth: sz, radius: Math.min( r, sx / 3, sy / 3, sz / 3 ) } ), basis( centre, ex, ey, ez ) );

		},
		/** Hex bolt head + washer on a surface; optional washer + nut + stub on the far face. */
		bolt( p, n, far, big = false ) {

			bin.add( 'hw', ( big ? hw.bigWasher : hw.washer ).clone(), onSurface( p, n ) );
			bin.add( 'hw', ( big ? hw.bigHead : hw.head ).clone(), onSurface( p.clone().addScaledVector( n, big ? 0.14 * I : 0.1 * I ), n, 0.3 ) );
			if ( far ) {

				const fn = n.clone().negate();
				bin.add( 'hw', hw.washer.clone(), onSurface( far, fn ) );
				bin.add( 'hw', hw.nut.clone(), onSurface( far.clone().addScaledVector( fn, 0.1 * I ), fn, 0.5 ) );
				bin.add( 'hw', hw.stub.clone(), onSurface( far.clone().addScaledVector( fn, 0.1 * I + 0.4375 * I - 0.02 * I ), fn ) );

			}

		},
	};

}

/** Flat strap (webbing) swept along a polyline, `side` = the strap's width direction. */
function strapGeometry( points, width, thick, side ) {

	return createSweptTubeGeometry( { points, width, depth: thick, side, radius: thick * 0.45, cornerSegments: 3, capStart: true, capEnd: true } );

}

/** Smooth a polyline (Catmull-Rom, centripetal) into n points. */
function smooth( pts, n ) {

	const c = new THREE.CatmullRomCurve3( pts, false, 'centripetal' );
	return c.getSpacedPoints( n );

}

// ---------------------------------------------------------------------------------

/**
 * @param {object} [options]
 * @param {number} [options.armLeft=0]     left arm (-X) stroke 0 (start, on its bumper) .. 1 (full press)
 * @param {number} [options.armRight=0]    right arm (+X) stroke 0..1
 * @param {number} [options.armsBoth]      both arms (overrides armLeft / armRight when > 0)
 * @param {number} [options.seatHeight=0]  seat pop-pin position 0 (lowest) .. 5
 * @param {number|number[]} [options.load=0] 45 lb plates per arm (0..4), or [left, right]
 * @param {boolean} [options.storage=false] plates on the 6 storage horns (45 / 25+25 / 10+10 lb per side)
 * @param {number} [options.wear=0.1]      powder-coat edge wear 0..1
 * @param {string|object} [options.finish] finish spec (preset name or per-slot patch)
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM;
	const root = new THREE.Group();
	root.name = 'iso-decline-press';
	const hw = hardwareKit();
	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.42, wear: o.wear } } ],
		plate: [ 'frame', { seed: 15, params: { roughness: 0.42, wear: o.wear } } ],
		arm: [ 'arm', { seed: 2, params: { roughness: 0.34, wear: o.wear * 0.7 } } ],
		hub: [ 'arm', { seed: 7, params: { roughness: 0.3, wear: o.wear * 0.5 } } ],
		black: [ 'bearing', { seed: 16, params: { roughness: 0.38 } } ],
		bearing: [ 'bearing', { seed: 17, params: { roughness: 0.48 } } ],
		shaft: [ 'metal', { seed: 3 } ],
		sleeve: [ 'metal', { seed: 5 } ],
		hw: [ 'hardware', { seed: 4 } ],
		buckle: [ 'hardware', { seed: 14, params: { roughness: 0.25 } } ],
		rubber: [ 'rubber', { seed: 5 } ],
		bumperStart: [ 'rubber', { seed: 9, params: { roughness: 0.6 } } ],
		bumperStop: [ 'rubber', { seed: 19, params: { roughness: 0.6 } } ],
		collar: [ 'rubber', { seed: 10, params: { roughness: 0.55 } } ],
		tip: [ 'rubber', { seed: 11, params: { roughness: 0.6 } } ],
		foam: [ 'rubber', { seed: 12, params: { roughness: 0.82 } } ],
		belt: [ 'rubber', { seed: 18, params: { roughness: 0.75 } } ],
		cap: [ 'plastic', { seed: 6, params: { roughness: 0.5 } } ],
		uhmw: [ 'plastic', { seed: 8 } ],
		knob: [ 'plastic', { seed: 13, params: { roughness: 0.4 } } ],
	};

	const fb = new PartBin();
	const fk = kit( fb, hw );
	const R = D.runner;
	const fy = D.floor.y;
	const railTop = { point: V( 0, R.top, 0 ), normal: Y.clone() };
	const H = D.head;
	const headBottom = { point: V( 0, H.bottom, 0 ), normal: Y.clone().negate() };

	// =================================================================================
	// floor: runners, feet, cross rail
	// =================================================================================
	const xIn = R.x - R.w / 2;
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * R.x;
		fk.tube( 'frame', V( x, fy + R.h / 2, - R.zEnd ), Z, Y, { width: R.h, depth: R.w, length: 2 * R.zEnd } );
		for ( const sz of [ - 1, 1 ] ) {

			const z = sz * R.zEnd;
			fk.endCap( V( x, fy + R.h / 2, z ), V( 0, 0, sz ), Y, R.h, R.w );
			// foot plate + rubber pad under the runner end, two bolts through the plate flanges
			const fz = z - sz * ( R.foot.d / 2 - 0.004 );
			fb.add( 'frame', boxAt( x, D.floor.pad + D.floor.plate / 2, fz, R.foot.w, D.floor.plate, R.foot.d, 0.0015 ) );
			fb.add( 'rubber', boxAt( x, D.floor.pad / 2, fz, R.foot.w + 0.006, D.floor.pad, R.foot.d + 0.006, 0.0015 ) );
			for ( const a of [ - 1, 1 ] ) fk.bolt( V( x + a * 0.046, D.floor.y, fz ), Y );

		}

		// bolts through the runner into the floor cross rail
		for ( const dz of [ - 0.025, 0.025 ] ) fk.bolt( V( sx * ( R.x + R.w / 2 ), fy + R.h / 2, D.cross.z + dz ), V( sx, 0, 0 ) );

	}

	fk.tube( 'frame', V( - xIn, fy + D.cross.h / 2, D.cross.z ), X, Y, { width: D.cross.h, depth: D.cross.d, length: 2 * xIn } );

	// =================================================================================
	// side frames: curved front uprights, rear posts (+ fillet into the runner), rear cross rails
	// =================================================================================
	const UP = D.upright, PO = D.post;
	const uprightPath = {};
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * R.x;
		const pts = UP.pts.map( ( [ z, y ] ) => ZY( z, y, x ) );
		const path = fk.member( 'frame', pts, UP.w, UP.d, X, headBottom, railTop, UP.bend );
		uprightPath[ sx ] = path;
		const n = path.length;
		fk.weld( 'frame', path[ n - 1 ], path[ n - 2 ].clone().sub( path[ n - 1 ] ).normalize(), X, UP.w, UP.d, railTop );
		fk.weld( 'frame', path[ 0 ], path[ 1 ].clone().sub( path[ 0 ] ).normalize(), X, UP.w, UP.d, { point: V( 0, H.bottom, 0 ), normal: Y.clone() } );
		// rear post
		fk.tube( 'frame', V( x, R.top - 0.004, PO.z ), Y, X, { width: PO.w, depth: PO.d, length: H.bottom - R.top + 0.008 } );
		fk.weld( 'frame', V( x, R.top - 0.01, PO.z ), Y, X, PO.w, PO.d, railTop );
		// radiused fillet plate in the inner corner between the post's front face and the runner top
		{

			const f = PO.fillet, z0 = PO.z + PO.d / 2, segs = 10;
			const outline = [ [ 0, 0 ], [ f, 0 ] ];
			for ( let k = 1; k < segs; k ++ ) {

				const t = ( k / segs ) * Math.PI / 2;
				outline.push( [ f - f * Math.sin( t ), f - f * Math.cos( t ) ] );

			}

			outline.push( [ 0, f ] );
			fk.plate( 'frame', outline, V( x - PO.w / 2 + 0.0005, R.top, z0 ), Z, Y, X, PO.w - 0.001, [], 0.0015 );

		}

		// storage-horn side bolts through the post (a bolt pair above and below each horn)
	}

	for ( const r of [ D.rails.upper, D.rails.lower ] ) {

		fk.tube( 'frame', V( - ( R.x - PO.w / 2 ), r.y, PO.z ), X, Y, { width: r.h, depth: D.rails.d, length: 2 * ( R.x - PO.w / 2 ) } );
		for ( const sx of [ - 1, 1 ] ) fk.weld( 'frame', V( sx * ( R.x - PO.w / 2 - 0.01 ), r.y, PO.z ), V( sx, 0, 0 ), Z, D.rails.d, r.h, { point: V( sx * ( R.x - PO.w / 2 ), 0, 0 ), normal: V( - sx, 0, 0 ) } );

	}

	// =================================================================================
	// head frame: side beams, front cross beam (pillow blocks), rear cross beam
	// =================================================================================
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * R.x;
		fk.tube( 'frame', V( x, H.mid, H.zR ), Z, Y, { width: H.h, depth: H.w, length: H.zF - H.zR } );
		fk.endCap( V( x, H.mid, H.zF ), Z, Y, H.h, H.w );
		fk.endCap( V( x, H.mid, H.zR ), Z.clone().negate(), Y, H.h, H.w );
		// two big bolt heads near the front end of the outer face, a badge plate at the rear
		for ( const z of [ 0.192, 0.112 ] ) fk.bolt( V( sx * ( R.x + H.w / 2 ), H.mid + 0.004, z ), V( sx, 0, 0 ), null, true );
		fb.add( 'bearing', G.createBevelBoxGeometry( { width: 0.004, height: 0.068, depth: 0.13, radius: 0.0012 } ), new THREE.Matrix4().makeTranslation( sx * ( R.x + H.w / 2 + 0.002 ), H.mid, - 0.40 ) );

	}

	for ( const c of [ H.front, H.rear ] ) {

		// bolted to the side beams (two bolts per end through the side beam's outer face)
		fk.tube( 'frame', V( - H.inner, H.mid, c.z ), X, Y, { width: H.h, depth: c.d, length: 2 * H.inner } );
		for ( const sx of [ - 1, 1 ] ) for ( const dy of [ - 0.025, 0.025 ] ) fk.bolt( V( sx * ( R.x + H.w / 2 ), H.mid + dy, c.z ), V( sx, 0, 0 ) );

	}

	// =================================================================================
	// storage horns (6): rear post high + low, curved upright low front
	// =================================================================================
	const storageBin = new PartBin();
	const storageAnchors = [];
	const ST = D.storage;
	const uprightZAt = ( sx, y ) => {

		const path = uprightPath[ sx ];
		for ( let i = path.length - 1; i > 0; i -- ) {

			const a = path[ i ], b = path[ i - 1 ];
			if ( ( a.y - y ) * ( b.y - y ) <= 0 ) return a.z + ( b.z - a.z ) * ( y - a.y ) / ( b.y - a.y );

		}

		return path[ path.length - 1 ].z;

	};

	for ( const sx of [ - 1, 1 ] ) {

		ST.list.forEach( ( h, k ) => {

			const z = h.on === 'post' ? PO.z : uprightZAt( sx, h.y );
			const face = sx * ( R.x + PO.w / 2 );
			const out = V( sx, 0, 0 );
			// bolted mount plate on the outer face, bolt above and below the horn
			const mp = ST.mount;
			fb.add( 'plate', G.createBevelBoxGeometry( { width: mp.t, height: mp.h, depth: mp.w, radius: 0.0015 } ), new THREE.Matrix4().makeTranslation( face + sx * mp.t / 2, h.y, z ) );
			for ( const dy of [ - 0.062, 0.062 ] ) fk.bolt( V( face + sx * mp.t, h.y + dy, z ), out );
			const base = V( face + sx * mp.t, h.y, z );
			const horn = addPlateHorn( storageBin, { base, out, length: ST.length, sleeveDiameter: ST.sleeveD, collar: ST.collar, cap: ST.cap, flange: ST.flange, side: Y, keys: { sleeve: 'sleeve', collar: 'collar', tip: 'tip', flange: 'plate' } } );
			storageAnchors.push( {
				name: `storage-${sx < 0 ? 'left' : 'right'}-${k + 1}`, kind: 'storage', parent: null,
				start: horn.start.clone(), end: horn.end.clone(), axis: horn.end.clone().sub( horn.start ).normalize(),
				diameter: horn.diameter, sleeveDiameter: horn.sleeveDiameter, length: horn.length, maxPlate: h.maxPlate,
			} );

		} );

	}

	// =================================================================================
	// back pad, spine, seat post
	// =================================================================================
	const BK = D.back;
	const lean = BK.lean * D2R;
	const dP = V( 0, Math.cos( lean ), - Math.sin( lean ) ); // up the pad
	const nP = V( 0, Math.sin( lean ), Math.cos( lean ) ); // pad face normal (towards the user)
	const padBottom = ZY( BK.bottom[ 0 ], BK.bottom[ 1 ] );
	const padGeo = createUpholsteredPadGeometry( { width: BK.w, length: BK.len, thickness: BK.t, crown: 0.006, cornerRadius: 0.05, edgeRadius: 0.024, taper: - 0.03, segments: { side: 0.02, corner: 8, top: 8 } } );
	const padC = padBottom.clone().addScaledVector( dP, BK.len / 2 ).addScaledVector( nP, - BK.t );
	padGeo.applyMatrix4( basis( padC, X, nP, dP.clone().negate() ) );
	const padParts = splitGroups( padGeo );
	const padGroup = new THREE.Group();
	padGroup.name = 'back-pad';
	padGroup.add( finishTag( new THREE.Mesh( padParts[ 0 ] ), 'upholstery', { seed: 21 } ), finishTag( new THREE.Mesh( padParts[ 1 ] ), 'rubber', { seed: 23, params: { roughness: 0.7 } } ) );
	padGroup.children[ 0 ].name = 'back pad (vinyl)';
	padGroup.children[ 1 ].name = 'back pad (board)';
	root.add( padGroup );
	const SP = D.spine;
	const spineOff = BK.t + BK.plateT + SP.w / 2;
	const S0 = padBottom.clone().addScaledVector( nP, - spineOff ); // spine axis at the pad bottom
	const spineAtY = ( y ) => S0.clone().addScaledVector( dP, ( y - S0.y ) / dP.y );
	const spineAtZ = ( z ) => S0.clone().addScaledVector( dP, ( z - S0.z ) / dP.z );
	const upperRailFront = { point: V( 0, 0, PO.z + D.rails.d / 2 ), normal: Z.clone() };
	const crossTop = { point: V( 0, fy + D.cross.h, 0 ), normal: Y.clone() };
	const spineFront = { point: S0.clone().addScaledVector( nP, SP.w / 2 ), normal: nP.clone() };
	{

		// mounting plate behind the pad board, bolts
		const plateC = padC.clone().addScaledVector( nP, - BK.plateT / 2 - 0.0005 );
		fb.add( 'plate', G.createBevelBoxGeometry( { width: 0.16, height: BK.plateT, depth: BK.len - 0.12, radius: 0.002 } ), basis( plateC, X, nP, dP.clone().negate() ) );
		for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 0, 1 ] ) fk.bolt( padC.clone().addScaledVector( nP, - BK.plateT - 0.0005 ).addScaledVector( X, a * 0.06 ).addScaledVector( dP, b * 0.28 ), nP.clone().negate() );
		// spine: floor cross rail top -> upper rear cross rail front face
		const s0 = spineAtY( crossTop.point.y - 0.03 );
		const s1 = spineAtZ( upperRailFront.point.z - 0.03 );
		fk.member( 'frame', [ s0, s1 ], SP.w, SP.w, X, crossTop, upperRailFront );
		fk.weld( 'frame', spineAtY( crossTop.point.y ), dP, X, SP.w, SP.w, crossTop );
		fk.weld( 'frame', spineAtZ( upperRailFront.point.z ), dP.clone().negate(), X, SP.w, SP.w, { point: upperRailFront.point.clone(), normal: Z.clone().negate() } );
		// gusset under the spine's top end (bolted angle on the rail)
		const g0 = spineAtZ( upperRailFront.point.z );
		fk.plate( 'plate', [ [ 0, 0 ], [ 0.07, 0 ], [ 0, - 0.07 ] ], V( - 0.003, g0.y - SP.w / 2 / Math.sin( lean ) + 0.004, upperRailFront.point.z ), Z, Y, X, 0.006 );

	}

	// seat post: grown out of the spine's front face, leaning back `lean`
	const SE = D.seat;
	const sl = SE.lean * D2R;
	const uS = V( 0, Math.cos( sl ), - Math.sin( sl ) ); // up the post
	const fS = V( 0, Math.sin( sl ), Math.cos( sl ) ); // post front face normal
	const postRef = ZY( SE.postAt[ 0 ], SE.postAt[ 1 ] );
	const postAtY = ( y ) => postRef.clone().addScaledVector( uS, ( y - postRef.y ) / uS.y );
	const postBase = postAtY( 0.06 ); // below the spine face; cut there
	const sOf = ( y ) => ( y - postBase.y ) / uS.y;
	const postPt = ( s ) => postBase.clone().addScaledVector( uS, s );
	const postLen = sOf( SE.post.top );
	const sleeveBottom = ( i ) => sOf( SE.sleeve.top0 ) + i * SE.pitch - SE.sleeve.len;
	const holeS = Array.from( { length: SE.positions }, ( _, i ) => sleeveBottom( i ) + SE.sleeve.pin );
	{

		const PS = SE.post;
		fk.member( 'frame', [ postPt( 0 ), postPt( postLen ) ], PS.w, PS.w, X, spineFront, null );
		fk.endCap( postPt( postLen ), uS, X, PS.w, PS.w );
		// weld bead where the post meets the spine face (outline of the post cut by the face plane)
		fk.weld( 'frame', postPt( 0.08 ), uS.clone().negate(), X, PS.w, PS.w, spineFront );
		// pop-pin holes (dark plugs flush with the front face)
		for ( const s of holeS ) fb.add( 'hw', G.createChamferedCylinderGeometry( { radius: 0.0066, length: 0.0012, chamfer: 0.0002, center: false, segments: 18 } ), alongAxis( postPt( s ).addScaledVector( fS, PS.w / 2 - 0.0009 ), fS ) );

	}

	// =================================================================================
	// arms (shared lever-arm.js) + pillow blocks + bumpers
	// =================================================================================
	const A = D.arm;
	const PVz = D.pivot.z, PVy = D.pivot.y;
	const arms = [];
	const bumperMeshes = { left: { start: [], stop: [] }, right: { start: [], stop: [] } };
	const beamFront = H.front.z + H.front.d / 2;
	for ( const s of [ - 1, 1 ] ) {

		const name = s < 0 ? 'left' : 'right';
		const pivot = V( s * A.x, PVy, PVz );
		const F = leverFrame( { pivot, axis: V( - 1, 0, 0 ), ref: Z.clone(), out: V( s, 0, 0 ) } );
		const tOf = ( ax ) => ax - A.x; // |x| -> t (outboard of the arm plane)
		const ab = new PartBin();
		const ak = kit( ab, hw );
		const out = V( s, 0, 0 );
		const P = ( t ) => F.point( 0, 0, t );

		// ---- pivot: hub tube on a fixed shaft between two pillow blocks on the front cross beam
		const HB = D.hub, BL = D.block;
		const h0 = tOf( HB.x0 ), h1 = tOf( HB.x1 ), L = h1 - h0;
		const bore = D.shaft.d / 2 + 0.0004;
		{

			const Rr = HB.r;
			const prof = [
				[ bore, 0 ], [ Rr - 0.003, 0 ], [ Rr - 0.0015, 0.0015 ], [ Rr - 0.0015, 0.008 ], [ Rr, 0.0095 ],
				[ Rr, L - 0.0095 ], [ Rr - 0.0015, L - 0.008 ], [ Rr - 0.0015, L - 0.0015 ], [ Rr - 0.003, L ], [ bore, L ],
			];
			ab.add( 'hub', G.revolveProfile( prof, { segments: 48, closed: true, creaseAngle: 35 } ), alongAxis( P( h0 ), out, F.ref ) );
			// grease nipple on the hub
			const nip = G.mergeAll( [
				G.createHexBoltHeadGeometry( { acrossFlats: 0.008, height: 0.004 } ),
				G.revolveProfile( [ [ 0.0001, 0.004 ], [ 0.0024, 0.004 ], [ 0.0024, 0.008 ], [ 0.003, 0.0095 ], [ 0.002, 0.0115 ], [ 0.0001, 0.0118 ] ], { segments: 12 } ),
			], 'nipple' );
			ab.add( 'hw', nip, alongAxis( F.point( Rr - 0.0005, 70, - 0.07 ), F.dir( 70 ) ) );

		}

		// thrust washers (fixed) and pillow blocks
		const wt = 0.004;
		fb.add( 'uhmw', ringY( HB.r * 0.92, bore + 0.0002, wt, { seg: 36 } ), alongAxis( P( h0 - wt - 0.0003 ), out, F.ref ) );
		fb.add( 'uhmw', ringY( HB.r * 0.92, bore + 0.0002, wt, { seg: 36 } ), alongAxis( P( h1 + 0.0003 ), out, F.ref ) );
		const blocks = [ [ h0 - wt - 0.0005 - BL.w, h0 - wt - 0.0005 ], [ h1 + wt + 0.0005, h1 + wt + 0.0005 + BL.w ] ];
		// Each block (close-up 05): a 3/8 in bracket plate welded to the front cross beam's front face
		// (round front end about the shaft), an oval 2-bolt flange bearing bolted to its hub-side face
		// (lobes up and down), a round boss around the shaft. Stack from the hub side: boss, flange, plate.
		const zBeam = beamFront - PVz; // beam front face, pivot-relative
		const bracketOutline = [ [ zBeam, BL.plateR ] ];
		for ( let k = 0; k <= 16; k ++ ) {

			const a = Math.PI / 2 - ( k / 16 ) * Math.PI;
			bracketOutline.push( [ BL.plateR * Math.cos( a ), BL.plateR * Math.sin( a ) ] );

		}

		bracketOutline.push( [ zBeam, - BL.plateR ] );
		for ( const [ b0, b1 ] of blocks ) {

			const dd = b0 < 0 ? - 1 : 1; // away from the hub
			const hubT = dd > 0 ? b0 : b1;
			const seg = ( k0, k1 ) => ( dd > 0 ? [ hubT + k0, hubT + k1 ] : [ hubT - k1, hubT - k0 ] );
			const [ bossA ] = seg( 0, BL.bossL );
			const [ flA ] = seg( BL.bossL, BL.bossL + BL.flangeT );
			const [ plA ] = seg( BL.bossL + BL.flangeT, BL.w );
			const toHub = out.clone().multiplyScalar( - dd );
			fb.add( 'bearing', G.createChamferedCylinderGeometry( { radius: BL.boss, length: BL.bossL, chamfer: 0.0025, center: false, segments: 36 } ), alongAxis( P( bossA ), out, F.ref ) );
			fk.plate( 'bearing', BL.oval, P( flA ), Z, Y, out, BL.flangeT, [], 0.0015 );
			fk.plate( 'plate', bracketOutline, P( plA ), Z, Y, out, BL.w - BL.bossL - BL.flangeT, [], 0.0012 );
			// two bolts through flange + plate: heads on the flange, nuts on the plate's far face
			const flFace = hubT + dd * BL.bossL, farFace = hubT + dd * BL.w;
			for ( const dy of [ - BL.lobeY, BL.lobeY ] ) {

				fk.bolt( P( flFace ).add( V( 0, dy, 0 ) ), toHub.clone(), P( farFace ).add( V( 0, dy, 0 ) ) );

			}

			const nip = G.mergeAll( [
				G.createHexBoltHeadGeometry( { acrossFlats: 0.008, height: 0.004 } ),
				G.revolveProfile( [ [ 0.0001, 0.004 ], [ 0.0024, 0.004 ], [ 0.0024, 0.008 ], [ 0.003, 0.0095 ], [ 0.002, 0.0115 ], [ 0.0001, 0.0118 ] ], { segments: 12 } ),
			], 'nipple' );
			fb.add( 'hw', nip, alongAxis( F.point( BL.boss - 0.001, 60, bossA + BL.bossL / 2 ), F.dir( 60 ) ) );
			// lip seal ring on the boss's hub-side face
			fb.add( 'rubber', ringY( D.shaft.d / 2 + 0.006, D.shaft.d / 2 + 0.0003, 0.002, { seg: 32 } ), alongAxis( P( dd > 0 ? hubT - 0.002 : hubT ), out, F.ref ) );

		}

		// fixed shaft through both blocks, jam nuts on both ends
		const sh0 = blocks[ 0 ][ 0 ] - 0.012, sh1 = blocks[ 1 ][ 1 ] + 0.0115;
		fb.add( 'shaft', cylY( D.shaft.d / 2, sh1 - sh0, { chamfer: 0.0015, seg: 40 } ), alongAxis( P( sh0 ), out, F.ref ) );
		for ( const [ tt, dd ] of [ [ blocks[ 0 ][ 0 ], - 1 ], [ blocks[ 1 ][ 1 ], 1 ] ] ) {

			fb.add( 'hw', G.createHexNutGeometry( { acrossFlats: 2.25 * I, height: 0.0095, boreRadius: D.shaft.d / 2 - 0.0005 } ), alongAxis( P( tt + ( dd > 0 ? 0.0005 : - 0.0005 - 0.0095 ) ), out, F.ref ) );

		}

		const hubInfo = { shaftStart: P( sh0 ), shaftEnd: P( sh1 ) };

		// ---- horn limb: from the hub forward and down, cap at the end
		const hornEnd = F.point( A.endR, A.phiH );
		addMember( ab, 'arm', [ F.point( 0, A.phiH ), hornEnd ], { width: A.w, depth: A.d, side: X, caps: { start: false, end: true }, capKey: 'cap' } );
		const dH = F.dir( A.phiH ), nH = F.normal( A.phiH );

		// ---- grip limb: from the horn limb (junction) down and back to the grip end
		const J = F.point( A.junction, A.phiH );
		const Eg = ZY( PVz + A.gripEnd[ 0 ], PVy + A.gripEnd[ 1 ], s * A.x );
		const GL = A.grip;
		addMember( ab, 'arm', [ J, Eg ], { width: GL.w, depth: GL.d, side: X, caps: { start: false, end: true }, capKey: 'arm' } );
		const dG = Eg.clone().sub( J ).normalize();
		const nR = new THREE.Vector3().crossVectors( X, dG ); // grip limb rear face normal (back and up)
		// weld bead where the grip limb meets the horn limb's bottom face
		ab.add( 'arm', createWeldBeadGeometry( sectionRing( { origin: J, dir: dG, side: X, width: GL.w, depth: GL.d, radius: 2 * T11, plane: { point: J.clone().addScaledVector( nH, - A.d / 2 ), normal: nH.clone().negate() } } ), { radius: 0.003 } ) );

		// ---- brace: 1x2 tube from the inner end of the hub, down, then out to the grip limb
		const BR = A.brace;
		const K = J.clone().lerp( Eg, BR.at );
		const Kin = K.clone().setX( s * ( A.x - GL.w / 2 + 0.004 ) );
		const b0 = F.point( 0, BR.phi, BR.t ), b1 = F.point( BR.r1, BR.phi, BR.t );
		const bPts = bentPath( [ b0, b1, Kin ], 0.06, 10 );
		ab.add( 'arm', createSweptTubeGeometry( { points: bPts, width: BR.w, depth: BR.d, side: X, radius: 2 * T11 } ) );
		{

			const n = bPts.length;
			const dIn = bPts[ n - 1 ].clone().sub( bPts[ n - 2 ] ).normalize();
			ab.add( 'arm', createWeldBeadGeometry( sectionRing( { origin: Kin, dir: dIn.clone().negate(), side: X, width: BR.w, depth: BR.d, radius: 2 * T11, plane: { point: K.clone().setX( s * ( A.x - GL.w / 2 ) ), normal: V( - s, 0, 0 ) } } ), { radius: 0.0025 } ) );

		}

		// ---- grip bar: out of the grip limb's welded end plate, a chrome elbow, then a
		// long rubber grip turned inward (slightly up and forward) to x = +-GR.inner
		const GR = D.grip;
		const capT = 0.004; // end plate thickness (addMember cap)
		const ga = Eg.clone().addScaledVector( dG, - 0.01 );
		const gb = Eg.clone().addScaledVector( dG, GR.out );
		const gIn = V( - s, GR.rise, 0.06 ).normalize();
		const gLen = ( Math.abs( gb.x ) - GR.inner ) / Math.abs( gIn.x );
		const gc = gb.clone().addScaledVector( gIn, gLen );
		addRoundBar( ab, 'sleeve', [ ga, gb, gc ], { radius: GR.r, bend: 0.026, caps: { start: false, end: false } } );
		const foamStart = gb.clone().addScaledVector( gIn, GR.foamFrom );
		addRoundBar( ab, 'foam', [ foamStart, gc.clone().addScaledVector( gIn, 0.004 ) ], { radius: GR.foamR, caps: { start: false, end: true }, capKey: 'tip' } );
		ab.add( 'arm', createWeldBeadGeometry( sectionRing( { origin: Eg.clone().addScaledVector( dG, capT * 0.5 ), dir: dG, side: X, width: 2 * GR.r, depth: 2 * GR.r, radius: GR.r * 0.98, plane: { point: Eg.clone().addScaledVector( dG, capT ), normal: dG.clone() } } ), { radius: 0.0025 } ) );
		const gripMid = foamStart.clone().lerp( gc, 0.5 );

		// ---- plate horn on the horn limb's outer face
		const HN = D.horn;
		const horn = addPlateHorn( ab, { base: F.point( A.hornR, A.phiH, A.w / 2 ), out, length: HN.length, sleeveDiameter: HN.sleeveD, collar: HN.collar, cap: HN.cap, flange: HN.flange, side: dH, keys: { sleeve: 'sleeve', collar: 'collar', tip: 'tip', flange: 'arm' } } );

		// ---- bumpers
		const BU = D.bumper;
		const bb = new PartBin();
		// stop: the horn limb's top face at full stroke meets a bumper under a bracket off the head side beam
		const bStop = addStopBumper( bb, { frame: F, phi: A.phiH + A.range, offset: A.d / 2, side: 'stop', r: BU.stop, t: [ - BU.t, BU.t ], thickness: BU.th, backing: BU.back, keys: { bumper: 'bumperStop', plate: 'plate', hw: 'hw' } } );
		{

			const n = bStop.back.normal, d = F.dir( A.phiH + A.range );
			const rc = ( BU.stop[ 0 ] + BU.stop[ 1 ] ) / 2, lr = BU.stop[ 1 ] - BU.stop[ 0 ] + 0.02;
			// plate on top of the backing reaching out to the side beam's inner face
			const xa = s * ( A.x - BU.t - 0.006 ), xb = s * ( H.inner + 0.002 );
			const topMax = H.top - 0.0006;
			const c0 = bStop.back.point.clone();
			const yCorner = c0.y + Math.abs( d.y ) * lr / 2;
			const th = Math.max( 0.004, topMax - yCorner );
			const cc = c0.clone().addScaledVector( n, th / 2 ).setX( ( xa + xb ) / 2 );
			fk.box( 'plate', cc, d, n, new THREE.Vector3().crossVectors( d, n ), lr, th, Math.abs( xb - xa ) );
			void rc;
			// gusset down the beam's inner face
			const gz = c0.z;
			fk.plate( 'plate', [ [ - 0.035, 0 ], [ 0.035, 0 ], [ 0, - 0.05 ] ], V( s * H.inner, topMax - th, gz ), Z, Y, V( - s, 0, 0 ), 0.006 );

		}

		// start: the grip limb's rear face rests on a bumper bracketed off the curved upright
		const normalStart = nR.clone().negate(); // = F.normal( phi ) of the start plane
		const phiS = Math.atan2( normalStart.dot( F.up ), normalStart.dot( F.ref ) ) / D2R - 90;
		const rearPt = J.clone().addScaledVector( nR, GL.d / 2 );
		const offS = rearPt.clone().sub( pivot ).dot( normalStart );
		const foot = pivot.clone().addScaledVector( normalStart, offS );
		const Cs = Eg.clone().addScaledVector( dG, - BU.startFromEnd ).addScaledVector( nR, GL.d / 2 );
		const rcS = Cs.clone().sub( foot ).dot( F.dir( phiS ) );
		const bStart = addStopBumper( bb, { frame: F, phi: phiS, offset: offS, side: 'start', r: [ rcS - BU.startHalf, rcS + BU.startHalf ], t: [ - BU.t, BU.t ], thickness: BU.th, backing: BU.back, keys: { bumper: 'bumperStart', plate: 'plate', hw: 'hw' } } );
		{

			// bracket block behind the backing, out to the curved upright and back into its front face
			const n = bStart.back.normal, d = F.dir( phiS );
			const lr = 2 * BU.startHalf + 0.024;
			const p0 = ZY( UP.pts[ 0 ][ 0 ], UP.pts[ 0 ][ 1 ] ), p1 = ZY( UP.pts[ 1 ][ 0 ], UP.pts[ 1 ][ 1 ] );
			const u = p1.clone().sub( p0 ).normalize();
			const f = V( 0, u.z, - u.y ); // forward normal of the upright's upper segment
			if ( f.z < 0 ) f.negate();
			const Pf = p0.clone().addScaledVector( f, UP.d / 2 );
			const B = bStart.back.point.clone().setX( 0 );
			const reach = Pf.clone().sub( B ).dot( f ) / n.dot( f );
			const th = THREE.MathUtils.clamp( reach + 0.005, 0.375 * I, 0.08 );
			const xa = s * ( A.x - BU.t - 0.006 ), xb = s * ( R.x - UP.w / 2 + 0.003 );
			const cc = bStart.back.point.clone().addScaledVector( n, th / 2 ).setX( ( xa + xb ) / 2 );
			fk.box( 'plate', cc, d, n, new THREE.Vector3().crossVectors( d, n ), lr, th, Math.abs( xb - xa ) );

		}

		const bMeshes = binMeshes( bb, `${name} bumpers`, tags );
		for ( const m of bMeshes ) {

			if ( /\(bumperStart\)/.test( m.name ) ) bumperMeshes[ name ].start.push( m );
			if ( /\(bumperStop\)/.test( m.name ) ) bumperMeshes[ name ].stop.push( m );
			if ( /\((bumperStart|bumperStop)\)/.test( m.name ) ) root.add( m );
			else {

				// backing plates / bolts join the frame bin (fewer draw calls)
				const key = /\(hw\)/.test( m.name ) ? 'hw' : 'plate';
				fb.add( key, m.geometry );

			}

		}

		// the arm group (sits on the pivot, children in pivot-relative coordinates)
		const group = new THREE.Group();
		group.name = `arm-${name}`;
		group.position.copy( pivot );
		for ( const m of binMeshes( ab, `${name} arm`, tags, pivot ) ) group.add( m );
		root.add( group );
		void ak;
		arms.push( {
			name, group, pivot, axis: F.axis.clone(), range: A.range, frame: F, hub: hubInfo, s,
			horns: [ { name: `arm-${name}`, start: horn.start, end: horn.end, diameter: horn.diameter, sleeveDiameter: horn.sleeveDiameter } ],
			gripLocal: gripMid.clone().sub( pivot ),
		} );

	}

	// static frame meshes
	const frame = new THREE.Group();
	frame.name = 'frame';
	for ( const m of fb.meshes( 'frame', tags ) ) frame.add( m );
	for ( const m of storageBin.meshes( 'storage horns', tags ) ) frame.add( m );
	root.add( frame );

	// =================================================================================
	// seat (black sleeve over the post; moves with the pop-pin position) + lap belt
	// =================================================================================
	const seatGroup = new THREE.Group();
	seatGroup.name = 'seat';
	root.add( seatGroup );
	const st0 = SE.tilt * D2R;
	const nSeat = V( 0, Math.cos( st0 ), - Math.sin( st0 ) ); // top normal (front end higher)
	const eSeat = V( 0, Math.sin( st0 ), Math.cos( st0 ) ); // along the seat, towards the front
	const Q0 = postPt( sleeveBottom( 0 ) + SE.sleeve.len ); // sleeve top at position 0
	const Uc = Q0.clone().addScaledVector( nSeat, SE.block + 0.006 ).addScaledVector( eSeat, SE.fwd ); // board underside centre
	const seatTop0 = Uc.clone().addScaledVector( nSeat, SE.t + SE.crown );
	const seatTop = ( i ) => seatTop0.y + i * SE.pitch * uS.y;
	{

		const sb = new PartBin();
		const sk = kit( sb, hardwareKit() );
		const sg = createUpholsteredPadGeometry( { width: SE.w, length: SE.len, thickness: SE.t, crown: SE.crown, cornerRadius: 0.06, edgeRadius: 0.026, taper: 0.03, segments: { side: 0.02, corner: 8, top: 8 } } );
		sg.applyMatrix4( basis( Uc, X, nSeat, eSeat ) );
		// mounting plate under the board, cantilever bracket from the sleeve top
		sb.add( 'frame', G.createBevelBoxGeometry( { width: 0.26, height: 0.006, depth: 0.28, radius: 0.0015 } ), basis( Uc.clone().addScaledVector( nSeat, - 0.0035 ), X, nSeat, eSeat ) );
		// bracket: two side plates from the sleeve top forward under the board, a cross block
		const SL = SE.sleeve;
		for ( const a of [ - 1, 1 ] ) {

			const ox = a * ( SL.w / 2 + 0.0048 );
			const pts = [ [ - 0.06, 0 ], [ SE.fwd + 0.10, 0 ], [ SE.fwd + 0.07, - 0.045 ], [ 0.03, - 0.11 ], [ - 0.045, - 0.11 ] ];
			sk.plate( 'frame', pts, Q0.clone().addScaledVector( nSeat, SE.block - 0.0005 ).setX( ox - 0.0048 ), eSeat, nSeat, X, 0.0095 );

		}

		sb.add( 'frame', G.createBevelBoxGeometry( { width: SL.w + 0.02, height: SE.block, depth: 0.11, radius: 0.002 } ), basis( Q0.clone().addScaledVector( nSeat, SE.block / 2 - 0.0005 ).addScaledVector( eSeat, 0.02 ), X, nSeat, eSeat ) );
		for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 1 ] ) sb.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.5 * I, height: 0.2 * I } ), onSurface( Uc.clone().addScaledVector( nSeat, - 0.0065 ).addScaledVector( X, a * 0.1 ).addScaledVector( eSeat, b * 0.1 ), nSeat.clone().negate() ) );
		for ( const a of [ - 1, 1 ] ) sk.bolt( Q0.clone().addScaledVector( nSeat, SE.block - 0.045 ).addScaledVector( eSeat, 0.0 ).setX( a * ( SL.w / 2 + 0.0095 ) ), V( a, 0, 0 ) );
		// black sleeve (3 in) over the post + UHMW bushing at its mouth
		const sBot = sleeveBottom( 0 );
		sk.tube( 'black', postPt( sBot ), uS, X, { width: SL.w, depth: SL.w, length: SL.len } );
		sk.endCap( postPt( sBot + SL.len ), uS, X, SL.w, SL.w );
		const bush = 0.012;
		sb.add( 'uhmw', G.createTubeGeometry( { width: SL.w - 2 * T11 + 0.0002, depth: SL.w - 2 * T11 + 0.0002, length: bush, wall: ( SL.w - 2 * T11 - SE.post.w ) / 2 - 0.0005 } ), alongAxis( postPt( sBot + 0.001 ), uS, X ) );
		// height scale: a row of small tick plates on the sleeve's side face
		for ( let i = 0; i < SE.positions; i ++ ) sb.add( 'hw', boxAt( 0, 0, 0, 0.0008, 0.002, i % 5 === 0 ? 0.02 : 0.012 ), basis( postPt( sBot + 0.03 + i * SE.pitch ).addScaledVector( X, SL.w / 2 + 0.0004 ).addScaledVector( fS, i % 5 === 0 ? 0.0 : 0.004 ), X, uS, fS ) );
		// pop-pin on the sleeve front face (engages the post holes)
		const pinAt = postPt( sBot + SL.pin ).addScaledVector( fS, SL.w / 2 );
		sb.add( 'black', G.createChamferedCylinderGeometry( { radius: 0.014, length: 0.012, chamfer: 0.001, center: false, segments: 24 } ), alongAxis( pinAt, fS ) );
		const pinBin = new PartBin();
		addPopPin( pinBin, { at: pinAt.clone().addScaledVector( fS, 0.012 ), dir: fS, keys: { body: 'hw', knob: 'knob' } } );
		for ( const [ k, list ] of pinBin.map ) for ( const g of list ) sb.add( k, g );
		pinBin.map.clear();

		// lap belt: webbing anchored under both seat edges, draped across the pad, buckle at the middle
		const BT = D.belt;
		const sp = ( x, n, e ) => Uc.clone().addScaledVector( X, x ).addScaledVector( nSeat, n ).addScaledVector( eSeat, e );
		const top = SE.t + SE.crown;
		const hx = SE.w / 2;
		for ( const a of [ - 1, 1 ] ) {

			const raw = [ sp( a * ( hx - 0.03 ), - 0.012, BT.e - 0.03 ), sp( a * ( hx + 0.008 ), - 0.004, BT.e - 0.012 ), sp( a * ( hx + 0.009 ), SE.t * 0.55, BT.e ), sp( a * ( hx - 0.012 ), top - 0.002 + 0.004, BT.e ), sp( a * ( hx - 0.06 ), top + 0.004, BT.e ), sp( a * 0.045, top + 0.0045, BT.e ) ];
			sb.add( 'belt', strapGeometry( smooth( raw, 40 ), BT.w, BT.t, eSeat ) );
			// anchor bolt under the board edge
			sb.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.5 * I, height: 0.2 * I } ), onSurface( sp( a * ( hx - 0.03 ), - 0.0145, BT.e - 0.03 ), nSeat.clone().negate() ) );

		}

		// buckle: latch plate + release cover on top of the belt
		sb.add( 'buckle', G.createBevelBoxGeometry( { width: 0.10, height: 0.006, depth: BT.w + 0.008, radius: 0.0022 } ), basis( sp( 0, top + 0.0075 + 0.0035, BT.e ), X, nSeat, eSeat ) );
		sb.add( 'buckle', G.createBevelBoxGeometry( { width: 0.05, height: 0.004, depth: BT.w - 0.006, radius: 0.0015 } ), basis( sp( 0.012, top + 0.0075 + 0.008, BT.e ), X, nSeat, eSeat ) );

		const parts = splitGroups( sg );
		seatGroup.add( finishTag( new THREE.Mesh( parts[ 0 ] ), 'upholstery', { seed: 22 } ), finishTag( new THREE.Mesh( parts[ 1 ] ), 'rubber', { seed: 23, params: { roughness: 0.7 } } ) );
		seatGroup.children[ 0 ].name = 'seat pad (vinyl)';
		seatGroup.children[ 1 ].name = 'seat pad (board)';
		for ( const m of sb.meshes( 'seat', tags ) ) seatGroup.add( m );

	}

	for ( const k of Object.values( hw ) ) k.dispose();
	root.traverse( ( m ) => {

		if ( m.isMesh ) m.castShadow = m.receiveShadow = true;

	} );

	// =================================================================================
	// rig + live state
	// =================================================================================
	const rig = createLeverRig( {
		arms: arms.map( ( a ) => ( { name: a.name, group: a.group, pivot: a.pivot, axis: a.axis, restAngle: 0, range: a.range, horns: a.horns } ) ),
		independent: true,
	} );
	const anchors = { plateHorns: [ ...rig.anchors, ...storageAnchors ], 'arm-left': arms[ 0 ].group, 'arm-right': arms[ 1 ].group };
	root.userData.anchors = anchors;

	const st = { seat: THREE.MathUtils.clamp( Math.round( Number( o.seatHeight ) ), 0, SE.positions - 1 ) };
	if ( ! Number.isFinite( st.seat ) ) st.seat = SE.def;
	const report = () => {

		const r = rig.state;
		root.userData.state = {
			left: { ...r.left }, right: { ...r.right },
			seatHeight: st.seat, seatTop: seatTop( st.seat ),
		};
		return root.userData.state;

	};

	const clampU = ( u ) => THREE.MathUtils.clamp( Number( u ) || 0, 0, 1 );
	const setSeat = ( i ) => {

		st.seat = THREE.MathUtils.clamp( Math.round( Number( i ) || 0 ), 0, SE.positions - 1 );
		seatGroup.position.copy( uS ).multiplyScalar( st.seat * SE.pitch );
		return report();

	};

	root.userData.setArm = ( side, u ) => {

		rig.setU( side, clampU( u ) );
		return report();

	};

	root.userData.setArmLeft = ( u ) => root.userData.setArm( 'left', u );
	root.userData.setArmRight = ( u ) => root.userData.setArm( 'right', u );
	root.userData.setArmsBoth = ( u ) => {

		rig.setAll( clampU( u ) );
		return report();

	};

	root.userData.setSeatHeight = setSeat;

	const both = options.armsBoth;
	if ( both !== undefined && both !== null && Number( both ) > 0 ) rig.setAll( clampU( both ) );
	else {

		rig.setU( 'left', clampU( o.armLeft ) );
		rig.setU( 'right', clampU( o.armRight ) );

	}

	setSeat( st.seat );

	root.userData.rig = rig;
	root.userData.arms = arms.map( ( a ) => ( { name: a.name, group: a.group, pivot: a.pivot, frame: a.frame, hub: a.hub, gripLocal: a.gripLocal } ) );
	root.userData.parts = { frame, seat: seatGroup, backPad: padGroup, arms: Object.fromEntries( arms.map( ( a ) => [ a.name, a.group ] ) ) };
	root.userData.bumpers = bumperMeshes;
	root.userData.dims = D;
	root.userData.seatAxis = { base: postBase.clone(), dir: uS.clone(), holes: holeS.slice(), postLen, sleeveBottoms: Array.from( { length: SE.positions }, ( _, i ) => sleeveBottom( i ) ), sleeveLen: SE.sleeve.len, pin: SE.sleeve.pin };
	root.userData.options = { ...o };
	root.userData.plateMounts = () => [ ...armMounts( root, rig ), ...hornMounts( root ).filter( ( m ) => m.kind === 'storage' ) ];

	// Plates carry their own finish (iron-plates, their own initFinish): initFinish skips nested
	// finished groups, so loading before the host finish keeps the plates out of the host's slots.
	loadArms( root, rig, o.load );
	if ( o.storage === true || o.storage === 'true' || o.storage === 1 ) loadStorage( root );
	return initFinish( root, meta, options.finish );

}

function loadArms( root, rig, load ) {

	const per = Array.isArray( load ) ? load : [ load, load ];
	if ( ! per.some( ( n ) => Number( n ) > 0 ) ) return;
	const mounts = armMounts( root, rig );
	const results = [];
	mounts.forEach( ( m, i ) => {

		const n = THREE.MathUtils.clamp( Math.round( Number( per[ i ] ) || 0 ), 0, 4 );
		if ( ! n ) return;
		try {

			results.push( loadPlates( m, Array( n ).fill( 45 ), { units: 'lb', overflow: 'report' } ) );

		} catch ( e ) {

			console.warn( `[iso-decline-press] plate loading failed on ${m.name}: ${e.message}` );

		}

	} );
	root.userData.loaded = results.map( ( r ) => ( { mount: r.mount, total: r.total, rejected: r.rejected } ) );

}

function loadStorage( root ) {

	const mounts = hornMounts( root ).filter( ( m ) => m.kind === 'storage' );
	const results = [];
	for ( const m of mounts ) {

		const k = Number( m.name.split( '-' ).pop() ) - 1;
		try {

			results.push( loadPlates( m, STORAGE_MIX[ k ], { units: 'lb', overflow: 'report' } ) );

		} catch ( e ) {

			console.warn( `[iso-decline-press] storage loading failed on ${m.name}: ${e.message}` );

		}

	}

	root.userData.storageLoaded = results.map( ( r ) => ( { mount: r.mount, total: r.total, rejected: r.rejected } ) );

}
