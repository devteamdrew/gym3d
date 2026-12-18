// Iso-lateral high row (plate loaded), in the style of a commercial plate-loaded iso-lateral high row. Values are tagged SOURCE (published) or ESTIMATED.
//
// Layout (origin floor centre, +Z = front = the seat / chest-pad end; the user sits facing +Z with
// the chest on the chest pad and the back to the rear tower; Y up, metres; +X = "right" by this project's convention = the seated user's LEFT hand):
//   BASE        a centre rail from the front cross foot back to a Y split, two splayed rails to the
//               tower side members (x = +-0.66) that run front-to-back on corner feet; black foot plates
//               either side of the front post.
//   FRONT ARCH  one bent 3x3 tube in the centre plane: front post (thigh-pad collar on pin holes, foot
//               peg), top bend, rear upright (chest pad on its rear face, seat sleeve on pin holes).
//   TOWER       per side a kinked 2.5x4 leg (up and back to a knee, then up, forward and inward to the
//               top), a straight 2.5x3 rear leg from the rear foot to the knee, and a 3x3 cross beam on top
//               carrying an outer and an inner lug plate per arm. Two storage cross bars between the rear
//               legs (0.76 and 0.44 m), each with two storage horns pointing back (4 horns).
//   ARMS        two independent black lever arms (shared lever-arm.js) on 1.5 in shafts between the lugs:
//               bearing hub in two cheek plates, a 2.5x4 beam bent at the rear corner into the rear member
//               (down to the horn node) and kinked inward in plan before the front end, a 2.5x3.5 diagonal
//               from the beam to the horn node, a foam J handle under the front end, an Olympic horn on
//               the node pointing INWARD (plates hang between the arms), a rubber knob on
//               the node's outer face. Built in the START pose (beam 10 deg above horizontal); the rig
//               turns each arm about +X (positive = pull: handles down and back, horns up) through 68 deg.
//               Start bumper (diagonal's lower face) on a web behind the cross beam, stop bumper (beam's
//               underside) on a web in front of it.
//   SEAT / PADS fixed chest pad; seat pad on a black sleeve over the rear upright (6 pop-pin holes, 1 in);
//               two thigh rollers on a cross bar carried by a collar on the front post (8 pin holes, 1 in).
//
// Live (no rebuild): userData.setArmLeft( u ), setArmRight( u ), setArmsBoth( u ), setSeatHeight( i ),
// setThighPad( i ), setArm( side, u ). userData.state = { left, right: { u, angle, contact }, seatHeight,
// seatTop, thighPad, rollerY }. userData.rig = the lever rig. Plate anchors: userData.anchors.plateHorns
// (arm horns kind 'arm', parent 'arm-left' | 'arm-right', live; storage horns kind 'storage'),
// anchors['arm-left' | 'arm-right'] = the arm groups, userData.plateMounts() for external loaders.
// Build options `load` (45 lb plates per arm, 0..5) and `storage` (4 x 45, 4 x 25, 4 x 10 lb on the 4
// storage horns), both real iron-plates through _shared/plate-loading.js.
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createUpholsteredPadGeometry } from '../_shared/upholstered-pad.js';
import { createSweptTubeGeometry, bentPath, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import {
	PartBin, leverFrame, binMeshes, alongAxis, addPivotHub, addMember, addRoundBar, addPlateHorn,
	addStopBumper, addPopPin, createLeverRig, armMounts,
} from '../_shared/lever-arm.js';
import { boxAt } from '../_shared/linear-carriage.js';
import { loadPlates, hornMounts } from '../_shared/plate-loading.js';
import meta from './meta.json';

const I = G.INCH;
const T11 = G.GAUGE[ 11 ];
const D2R = Math.PI / 180;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );

/** Real-world dimensions (metres). SOURCE / ESTIMATED tags on each value. */
export const DIM = ( () => {

	const overall = { depth: 64 * I, width: 57 * I, height: 79 * I };
	const floor = { pad: 0.006, plate: 0.375 * I };
	floor.y = floor.pad + floor.plate;
	// base: centre rail + front cross foot + second cross (foot plates), Y split, side members
	const base = {
		h: 3 * I, w: 3 * I, zFront: 0.7720, crossX: 0.20, zCross2: 0.585, railEnd: 0.11,
		side: { x: 0.66, w: 2.5 * I, z0: - 0.05, z1: - 0.8085 }, foot: { w: 0.126, d: 0.077 },
		splay: { z: 0.17, zEnd: - 0.035 },
	};
	base.top = floor.y + base.h;
	// front arch in the centre plane: front post z, rear upright z, top of the bend
	const arch = { w: 3 * I, zF: 0.685, zR: 0.42, top: 1.115, bend: 0.1 };
	// pivot: centre plane of each arm at x = +-arm.x; overall height (beam front end at rest) sets y
	const pivot = { y: 1.6409, z: - 0.03 };
	const cross = { w: 3 * I, dy: 0.14, halfX: 0.555 }; // top cross beam centre = pivot.y - dy
	// tower side frame (x, y, z) per side (+x shown): kinked leg foot -> knee -> top; rear leg foot
	const tower = {
		leg: { w: 2.5 * I, d: 4 * I, foot: [ 0.66, - 0.105 ], knee: [ 0.64, 0.95, - 0.36 ], top: [ 0.50, - 0.0 ], bend: 0.12 },
		rear: { w: 2.5 * I, d: 3 * I, foot: [ 0.66, - 0.715 ] },
		lug: { th: 0.5 * I, outer: 0.478, inner: 0.315, halfZ: 0.06, up: 0.075, upOuter: 0.15 },
	};
	const arm = {
		x: 0.40, w: 2.5 * I, d: 4 * I, start: 10, range: 68,
		// ref pose (handle horizontal), (s forward, h up) from the pivot
		bh: 0.17, corner: - 0.44, kink: 0.36, front: 0.84, frontX: 0.26, node: [ - 0.52, - 0.29 ], nodeLow: 0.05, d0: - 0.06,
		diag: { w: 2.5 * I, d: 3.5 * I }, cheek: 0.1875 * I,
	};
	const hub = { d: 0.12, half: 0.05 };
	const shaft = { d: 1.5 * I, rod: 0.75 * I };
	const horn = { length: 0.245, sleeveD: 0.0485, collar: { diameter: 0.105, thickness: 0.012 }, cap: 0.02, flange: { size: 0.095, thickness: 0.375 * I } };
	const grip = { r: 0.625 * I, foamR: 0.0195, boss: 0.075, drop: 0.17, under: 0.06, rise: [ 0.15, 0.045 ], inward: 0.04, from: 0.045 };
	const bumper = { r: [ 0.20, 0.27 ], t: 0.03, th: 0.022, back: 0.008, web: 0.05 };
	// storage cross bars between the rear legs, horns pointing back (-Z)
	const storage = { bars: [ { y: 0.76, horns: 0.18 }, { y: 0.44, horns: 0.12 } ], bar: { w: 2 * I, h: 3 * I }, x: 0.255, sleeveD: 0.0485, collar: { diameter: 0.10, thickness: 0.012 }, cap: 0.018, flange: { size: 0.09, thickness: 0.375 * I } };
	const chest = { w: 0.28, len: 0.37, t: 0.075, y: 0.875, plateT: 0.006 };
	const seat = { w: 0.36, len: 0.40, t: 0.07, crown: 0.006, top0: 0.46, zFront: 0.362, sleeve: { w: 3.5 * I, len: 0.20, pin: 0.05 }, pitch: 1 * I, positions: 6, def: 1 };
	const thigh = { y0: 0.60, pitch: 1 * I, positions: 8, def: 2, collar: { w: 3.5 * I, len: 0.16 }, armW: 2 * I, barZ: 0.50, roller: { r: 0.05, x0: 0.052, x1: 0.286 }, axleR: 0.5 * I };
	const peg = { y: 0.22, half: 0.16, r: 0.5 * I };
	return { overall, floor, base, arch, pivot, cross, tower, arm, hub, shaft, horn, grip, bumper, storage, chest, seat, thigh, peg };

} )();

export const DEFAULTS = { armLeft: 0, armRight: 0, armsBoth: 0, seatHeight: DIM.seat.def, thighPad: DIM.thigh.def, load: 0, storage: false, wear: 0.1 };

// storage preview (the recommended 4 x 45, 4 x 25, 4 x 10 lb mix): upper bar 45s + 10s, lower bar 25s
const STORAGE_MIX = { 'storage-left-1': [ 45, 45, 10, 10 ], 'storage-right-1': [ 45, 45, 10, 10 ], 'storage-left-2': [ 25, 25 ], 'storage-right-2': [ 25, 25 ] };
export const MAX_PLATES = 5;

// ---------------------------------------------------------------------------------
const basis = ( o, u, v, n ) => new THREE.Matrix4().makeBasis( u, v, n ).setPosition( o );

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

	const ring = ( od, id, th, segments = 14 ) => G.revolveProfile( [ [ id / 2, 0 ], [ od / 2 - th * 0.25, 0 ], [ od / 2, th * 0.35 ], [ od / 2, th ], [ id / 2, th ] ], { segments, closed: true, creaseAngle: 40 } );
	return {
		ring,
		head: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.3125 * I } ),
		washer: ring( 1.06 * I, 0.53 * I, 0.1 * I ),
		nut: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.4375 * I } ),
		stub: G.createChamferedCylinderGeometry( { radius: 0.245 * I, length: 0.3 * I, chamfer: 0.03 * I, center: false, segments: 14 } ),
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

	const K = {
		tube( key, start, axis, side, opts ) {

			bin.add( key, G.createTubeGeometry( { wall: T11, ...opts } ), alongAxis( start, axis.clone().normalize(), side ) );

		},
		member( key, points, w, d, side, cutStart, cutEnd, bend = 0 ) {

			const pts = bend > 0 && points.length > 2 ? bentPath( points, bend, 12 ) : points;
			bin.add( key, createSweptTubeGeometry( { points: pts, width: w, depth: d, side, cutStart, cutEnd } ) );
			return pts;

		},
		/** MIG fillet where a tube (axis dir through origin) meets a plane. */
		weld( key, origin, dir, side, w, d, plane, radius = 0.003 ) {

			bin.add( key, createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius: 2 * T11, plane, cornerSegments: 4 } ), { radius, pitch: 0.0075, segments: 5 } ) );

		},
		/** Plastic end cap, slightly proud of the tube (domed edge; the hidden plug is left out to save triangles). */
		endCap( at, axis, side, w, d, key = 'cap' ) {

			const t = 0.004, ov = 0.0005;
			const g = G.createPlateGeometry( G.roundedRectShape( w + 2 * ov, d + 2 * ov, 2 * T11 + ov, 4 ), { thickness: t, bevel: t * 0.42, bevelSegments: 2, curveSegments: 4 } );
			g.rotateX( - Math.PI / 2 ).translate( 0, t / 2, 0 );
			bin.add( key, g, alongAxis( at, axis, side ) );

		},
		/** Flat plate from an outline on axes u, v at origin, thickness along n (from the face). */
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
		/** Hex bolt head + washer on a surface; optional washer + nut + stub on the far face. */
		bolt( p, n, far ) {

			bin.add( 'hw', hw.washer.clone(), onSurface( p, n ) );
			bin.add( 'hw', hw.head.clone(), onSurface( p.clone().addScaledVector( n, 0.1 * I ), n, 0.3 ) );
			if ( far ) {

				const fn = n.clone().negate();
				bin.add( 'hw', hw.washer.clone(), onSurface( far, fn ) );
				bin.add( 'hw', hw.nut.clone(), onSurface( far.clone().addScaledVector( fn, 0.1 * I ), fn, 0.5 ) );
				bin.add( 'hw', hw.stub.clone(), onSurface( far.clone().addScaledVector( fn, 0.1 * I + 0.4375 * I - 0.02 * I ), fn ) );

			}

		},
		/** Dark drilled-hole plug flush with a face (the tube kit only drills straight tubes). */
		hole( p, n, r = 0.0066 ) {

			bin.add( 'cap', G.createChamferedCylinderGeometry( { radius: r, length: 0.0012, chamfer: 0.0002, center: false, segments: 12 } ), alongAxis( p.clone().addScaledVector( n, - 0.0009 ), n ) );

		},
	};
	return K;

}

/** Convex hull of 2D points (monotone chain), counter-clockwise. */
function hull2( pts ) {

	const p = pts.slice().sort( ( a, b ) => a[ 0 ] - b[ 0 ] || a[ 1 ] - b[ 1 ] );
	const cr = ( o, a, b ) => ( a[ 0 ] - o[ 0 ] ) * ( b[ 1 ] - o[ 1 ] ) - ( a[ 1 ] - o[ 1 ] ) * ( b[ 0 ] - o[ 0 ] );
	const lo = [], hi = [];
	for ( const q of p ) {

		while ( lo.length >= 2 && cr( lo[ lo.length - 2 ], lo[ lo.length - 1 ], q ) <= 0 ) lo.pop();
		lo.push( q );

	}

	for ( const q of p.slice().reverse() ) {

		while ( hi.length >= 2 && cr( hi[ hi.length - 2 ], hi[ hi.length - 1 ], q ) <= 0 ) hi.pop();
		hi.push( q );

	}

	return lo.slice( 0, - 1 ).concat( hi.slice( 0, - 1 ) );

}

/** Plane of a tube face: centre line through a (direction dir), face normal n (unit, perpendicular). */
const facePlane = ( a, n, half ) => ( { point: a.clone().addScaledVector( n, half ), normal: n.clone() } );

/** Unit normal in the YZ plane perpendicular to dir, on the side of `toward`. */
function yzNormal( dir, toward ) {

	const n = new THREE.Vector3().crossVectors( dir, X ).normalize();
	return n.dot( toward ) < 0 ? n.negate() : n;

}

// ---------------------------------------------------------------------------------

/**
 * @param {object} [options]
 * @param {number} [options.armLeft=0]     left arm (-X) stroke 0 (start, on its bumper) .. 1 (full pull)
 * @param {number} [options.armRight=0]    right arm (+X) stroke 0..1
 * @param {number} [options.armsBoth]      both arms (overrides armLeft / armRight when > 0)
 * @param {number} [options.seatHeight=1]  seat pop-pin hole 0 (lowest) .. 5
 * @param {number} [options.thighPad=2]    thigh-roller pin hole 0 (lowest) .. 7
 * @param {number|number[]} [options.load=0] 45 lb plates per arm (0..5), or [left, right]
 * @param {boolean} [options.storage=false] plates on the 4 storage horns (4 x 45, 4 x 25, 4 x 10 lb)
 * @param {number} [options.wear=0.1]      powder-coat edge wear 0..1
 * @param {string|object} [options.finish] finish spec (preset name or per-slot patch)
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM;
	const root = new THREE.Group();
	root.name = 'iso-high-row';
	const hw = hardwareKit();
	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.42, wear: o.wear } } ],
		plate: [ 'frame', { seed: 15, params: { roughness: 0.42, wear: o.wear } } ],
		arm: [ 'arm', { seed: 2, params: { roughness: 0.34, wear: o.wear * 0.7 } } ],
		hub: [ 'arm', { seed: 7, params: { roughness: 0.3, wear: o.wear * 0.5 } } ],
		black: [ 'arm', { seed: 16, params: { roughness: 0.38, wear: o.wear * 0.6 } } ],
		shaft: [ 'metal', { seed: 3 } ],
		sleeve: [ 'metal', { seed: 5 } ],
		hw: [ 'hardware', { seed: 4 } ],
		rubber: [ 'rubber', { seed: 5 } ],
		tread: [ 'rubber', { seed: 25, params: { roughness: 0.85 } } ],
		bumperStart: [ 'rubber', { seed: 9, params: { roughness: 0.6 } } ],
		bumperStop: [ 'rubber', { seed: 19, params: { roughness: 0.6 } } ],
		collar: [ 'rubber', { seed: 10, params: { roughness: 0.55 } } ],
		tip: [ 'rubber', { seed: 11, params: { roughness: 0.6 } } ],
		foam: [ 'rubber', { seed: 12, params: { roughness: 0.82 } } ],
		cap: [ 'plastic', { seed: 6, params: { roughness: 0.5 } } ],
		uhmw: [ 'plastic', { seed: 8 } ],
		knob: [ 'plastic', { seed: 13, params: { roughness: 0.4 } } ],
		hole: [ 'plastic', { seed: 14, params: { roughness: 0.9 } } ],
		roller: [ 'upholstery', { seed: 24 } ],
	};

	const fb = new PartBin();
	const fk = kit( fb, hw );
	const B = D.base;
	const fy = D.floor.y;
	const railTop = { point: V( 0, B.top, 0 ), normal: Y.clone() };

	// =================================================================================
	// base
	// =================================================================================
	const foot = ( x, z, sx = 0, sz = 0 ) => {

		fb.add( 'frame', boxAt( x, D.floor.pad + D.floor.plate / 2, z, B.foot.w, D.floor.plate, B.foot.d, 0.0015 ) );
		fb.add( 'rubber', boxAt( x, D.floor.pad / 2, z, B.foot.w + 0.004, D.floor.pad, B.foot.d + 0.004, 0.0015 ) );
		for ( const a of [ - 1, 1 ] ) fk.bolt( V( x + a * 0.045, D.floor.y, z + sz * 0.012 + sx * 0 ), Y );

	};

	// front cross foot (along X) and the centre rail behind it
	{

		const zc = B.zFront, hx = B.crossX;
		fk.tube( 'frame', V( - hx, fy + B.h / 2, zc ), X, Y, { width: B.h, depth: B.w, length: 2 * hx } );
		for ( const sx of [ - 1, 1 ] ) {

			fk.endCap( V( sx * hx, fy + B.h / 2, zc ), V( sx, 0, 0 ), Y, B.h, B.w );
			foot( sx * ( hx - 0.05 ), zc, sx, 0 );

		}

		// second cross (carries the foot plates) and the centre rail (two pieces either side of it)
		fk.tube( 'frame', V( - hx, fy + B.h / 2, B.zCross2 ), X, Y, { width: B.h, depth: B.w, length: 2 * hx } );
		for ( const sx of [ - 1, 1 ] ) fk.endCap( V( sx * hx, fy + B.h / 2, B.zCross2 ), V( sx, 0, 0 ), Y, B.h, B.w );
		const w2 = B.w / 2;
		for ( const [ z0, z1 ] of [ [ B.zCross2 + w2, zc - w2 ], [ B.railEnd, B.zCross2 - w2 ] ] ) fk.tube( 'frame', V( 0, fy + B.h / 2, z0 ), Z, X, { width: B.w, depth: B.h, length: z1 - z0 } );
		fk.endCap( V( 0, fy + B.h / 2, B.railEnd ), V( 0, 0, - 1 ), X, B.w, B.h );
		// through-bolts in the rail sides (as on the real machine)
		for ( const z of [ 0.66, 0.42, 0.25 ] ) fk.bolt( V( w2, fy + B.h / 2, z ), X, V( - w2, fy + B.h / 2, z ) );
		// foot plates: steel plate + black tread either side of the front post, on the two crosses
		const pz0 = B.zCross2 - 0.03, pz1 = zc + 0.028;
		for ( const sx of [ - 1, 1 ] ) {

			const x0 = 0.046, x1 = hx - 0.012;
			fb.add( 'frame', boxAt( sx * ( x0 + x1 ) / 2, B.top + 0.0024, ( pz0 + pz1 ) / 2, x1 - x0, 0.0048, pz1 - pz0, 0.0012 ) );
			const tx0 = x0 + 0.012, tx1 = x1 - 0.012;
			for ( let k = 0; k < 7; k ++ ) {

				const z = pz0 + 0.025 + ( k * ( pz1 - pz0 - 0.05 ) ) / 6;
				fb.add( 'tread', G.createBevelBoxGeometry( { width: tx1 - tx0, height: 0.004, depth: 0.014, radius: 0.0015, segments: 1 } ).translate( sx * ( tx0 + tx1 ) / 2, B.top + 0.0048 + 0.002, z ) );

			}

			fb.add( 'tread', G.createBevelBoxGeometry( { width: tx1 - tx0 + 0.006, height: 0.0012, depth: pz1 - pz0 - 0.02, radius: 0.0005, segments: 1 } ).translate( sx * ( tx0 + tx1 ) / 2, B.top + 0.0048 + 0.0006, ( pz0 + pz1 ) / 2 ) );
			for ( const z of [ pz0 + 0.014, pz1 - 0.014 ] ) fb.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.5 * I, height: 0.2 * I } ), onSurface( V( sx * ( x0 + x1 ) / 2, B.top + 0.0048, z ), Y ) );

		}

	}

	// side members (front-to-back) on corner feet, splayed rails from the centre rail
	const S = B.side;
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * S.x;
		fk.tube( 'frame', V( x, fy + B.h / 2, S.z1 ), Z, Y, { width: B.h, depth: S.w, length: S.z0 - S.z1 } );
		fk.endCap( V( x, fy + B.h / 2, S.z0 ), Z, Y, B.h, S.w );
		fk.endCap( V( x, fy + B.h / 2, S.z1 ), Z.clone().negate(), Y, B.h, S.w );
		foot( x, S.z0 - B.foot.d / 2 + 0.006 );
		foot( x, S.z1 + B.foot.d / 2 );
		// splayed rail: from the centre rail's side face to the side member's inner face
		const a = V( sx * B.w / 2, fy + B.h / 2, B.splay.z ), b = V( sx * ( S.x - S.w / 2 ), fy + B.h / 2, B.splay.zEnd );
		const dir = b.clone().sub( a ).normalize();
		const ext = 0.06;
		fk.member( 'frame', [ a.clone().addScaledVector( dir, - ext ), b.clone().addScaledVector( dir, ext ) ], B.w, B.h, Y.clone(), { point: a, normal: V( sx, 0, 0 ) }, { point: b, normal: V( sx, 0, 0 ) } );
		const perp = new THREE.Vector3().crossVectors( Y, dir ).normalize();
		fk.weld( 'frame', a, dir, perp, B.h, B.w, { point: a, normal: V( - sx, 0, 0 ) } );
		fk.weld( 'frame', b, dir, perp, B.h, B.w, { point: b, normal: V( sx, 0, 0 ) } );

	}

	// =================================================================================
	// front arch (centre plane): front post, top bend, rear upright
	// =================================================================================
	const AR = D.arch;
	{

		const pts = [ V( 0, B.top - 0.01, AR.zF ), V( 0, AR.top, AR.zF ), V( 0, AR.top, AR.zR ), V( 0, B.top - 0.01, AR.zR ) ];
		fk.member( 'frame', pts, AR.w, AR.w, X, railTop, railTop, AR.bend );
		for ( const z of [ AR.zF, AR.zR ] ) fk.weld( 'frame', V( 0, B.top + 0.01, z ), Y, X, AR.w, AR.w, railTop );

	}

	// foot peg through the front post
	{

		const P = D.peg;
		const a = V( - P.half, P.y, AR.zF ), b = V( P.half, P.y, AR.zF );
		fb.add( 'sleeve', G.createChamferedCylinderGeometry( { radius: P.r, length: 2 * P.half, chamfer: 0.001, center: false, segments: 28 } ), alongAxis( a, X ) );
		for ( const [ p, d ] of [ [ a, X.clone().negate() ], [ b, X.clone() ] ] ) fb.add( 'tip', G.revolveProfile( [ [ 0.0001, 0.026 ], [ P.r * 0.8, 0.024 ], [ P.r + 0.002, 0.016 ], [ P.r + 0.002, - 0.012 ], [ 0.0001, - 0.012 ] ].reverse(), { segments: 24, closed: true, creaseAngle: 50 } ), alongAxis( p, d ) );

	}

	// =================================================================================
	// tower: kinked legs, rear legs, top cross beam, lug plates
	// =================================================================================
	const TW = D.tower, PV = D.pivot, CR = D.cross;
	const yc = PV.y - CR.dy, zc = PV.z;
	const crossBottom = { point: V( 0, yc - CR.w / 2, 0 ), normal: Y.clone().negate() };
	const legPath = {};
	{

		fk.tube( 'frame', V( - CR.halfX, yc, zc ), X, Y, { width: CR.w, depth: CR.w, length: 2 * CR.halfX } );
		for ( const sx of [ - 1, 1 ] ) fk.endCap( V( sx * CR.halfX, yc, zc ), V( sx, 0, 0 ), Y, CR.w, CR.w );

	}

	const sideTop = { point: V( 0, B.top, 0 ), normal: Y.clone() };
	for ( const sx of [ - 1, 1 ] ) {

		const L = TW.leg;
		const f = V( sx * L.foot[ 0 ], B.top - 0.012, L.foot[ 1 ] );
		const k = V( sx * L.knee[ 0 ], L.knee[ 1 ], L.knee[ 2 ] );
		const t = V( sx * L.top[ 0 ], yc - CR.w / 2 + 0.02, zc + L.top[ 1 ] );
		const path = fk.member( 'frame', [ f, k, t ], L.w, L.d, X, sideTop, crossBottom, L.bend );
		legPath[ sx ] = path;
		const d0 = path[ 1 ].clone().sub( path[ 0 ] ).normalize(), d1 = path[ path.length - 1 ].clone().sub( path[ path.length - 2 ] ).normalize();
		fk.weld( 'frame', V( f.x, B.top, f.z ), d0, X, L.w, L.d, sideTop );
		fk.weld( 'frame', t.clone().setY( yc - CR.w / 2 ), d1, X, L.w, L.d, crossBottom );
		// rear leg: rear foot -> the kinked leg's rear face below the knee
		const RL = TW.rear;
		const rf = V( sx * RL.foot[ 0 ], B.top - 0.012, RL.foot[ 1 ] );
		const tLow = k.clone().sub( f ).normalize();
		const nRear = yzNormal( tLow, V( 0, 0, - 1 ) );
		nRear.addScaledVector( tLow, - nRear.dot( tLow ) ).normalize();
		const facePt = f.clone().addScaledVector( nRear, L.d / 2 );
		const plane = { point: facePt, normal: nRear.clone() };
		const target = k.clone().addScaledVector( tLow, - 0.07 );
		const rdir = target.clone().sub( rf ).normalize();
		fk.member( 'frame', [ rf, target.clone().addScaledVector( rdir, 0.05 ) ], RL.w, RL.d, X, sideTop, plane );
		fk.weld( 'frame', V( rf.x, B.top, rf.z ), rdir, X, RL.w, RL.d, sideTop );
		const hit = rf.clone().addScaledVector( rdir, plane.point.clone().sub( rf ).dot( nRear ) / rdir.dot( nRear ) );
		fk.weld( 'frame', hit, rdir, X, RL.w, RL.d, plane );
		// a pair of bolts on the kinked leg's outer face (the real frame's bolted joints)
		for ( const y of [ 0.55, 0.95 ] ) {

			const tt = ( y - f.y ) / ( k.y - f.y );
			const p = f.clone().lerp( k, tt );
			fk.bolt( p.setX( sx * ( Math.abs( p.x ) + L.w / 2 ) ), V( sx, 0, 0 ) );

		}

	}

	// rear leg centre line at height y (for the storage bars)
	const rearAt = ( sx, y ) => {

		const RL = TW.rear, L = TW.leg;
		const rf = V( sx * RL.foot[ 0 ], B.top - 0.012, RL.foot[ 1 ] );
		const k = V( sx * L.knee[ 0 ], L.knee[ 1 ], L.knee[ 2 ] );
		const f = V( sx * L.foot[ 0 ], B.top - 0.012, L.foot[ 1 ] );
		const target = k.clone().addScaledVector( k.clone().sub( f ).normalize(), - 0.07 );
		const t = ( y - rf.y ) / ( target.y - rf.y );
		return rf.clone().lerp( target, t );

	};

	// =================================================================================
	// storage: two cross bars between the rear legs, 2 horns each pointing back
	// =================================================================================
	const storageBin = new PartBin();
	const storageAnchors = [];
	const ST = D.storage;
	ST.bars.forEach( ( bar, bi ) => {

		const pL = rearAt( - 1, bar.y ), pR = rearAt( 1, bar.y );
		const z = ( pL.z + pR.z ) / 2;
		const xIn = Math.abs( pR.x ) - TW.rear.w / 2;
		const flT = 0.25 * I;
		const span = xIn - flT;
		// the bar is square to the legs' rear face direction: plain X tube, flanges bolted to the legs
		fk.tube( 'frame', V( - span, bar.y, z ), X, Y, { width: ST.bar.h, depth: ST.bar.w, length: 2 * span } );
		for ( const sx of [ - 1, 1 ] ) {

			const fx = sx * span;
			fk.plate( 'frame', [ [ - 0.045, - 0.06 ], [ 0.045, - 0.06 ], [ 0.045, 0.06 ], [ - 0.045, 0.06 ] ], V( fx, bar.y, z ), V( 0, 0, 1 ), Y, V( sx, 0, 0 ), flT );
			fk.weld( 'frame', V( fx - sx * 0.01, bar.y, z ), V( sx, 0, 0 ), Y, ST.bar.w, ST.bar.h, { point: V( fx, 0, 0 ), normal: V( sx, 0, 0 ) } );
			for ( const dy of [ - 0.035, 0.035 ] ) fk.bolt( V( fx, bar.y + dy, z ).add( V( - sx * 0.0, 0, 0 ) ), V( - sx, 0, 0 ) );
			const base = V( sx * ST.x, bar.y, z - ST.bar.w / 2 );
			const horn = addPlateHorn( storageBin, { base, out: V( 0, 0, - 1 ), length: bar.horns, sleeveDiameter: ST.sleeveD, collar: ST.collar, cap: ST.cap, flange: ST.flange, side: Y, keys: { sleeve: 'sleeve', collar: 'tip', tip: 'tip', flange: 'frame' } } );
			storageAnchors.push( {
				name: `storage-${sx < 0 ? 'left' : 'right'}-${bi + 1}`, kind: 'storage', parent: null,
				start: horn.start.clone(), end: horn.end.clone(), axis: horn.end.clone().sub( horn.start ).normalize(),
				diameter: horn.diameter, sleeveDiameter: horn.sleeveDiameter, length: horn.length, maxPlate: null,
			} );

		}

	} );

	// =================================================================================
	// chest pad (rear upright's rear face)
	// =================================================================================
	const CH = D.chest;
	let padGroup;
	{

		const face = AR.zR - AR.w / 2;
		const padBack = face - CH.plateT;
		const g = createUpholsteredPadGeometry( { width: CH.w, length: CH.len, thickness: CH.t, crown: 0.006, cornerRadius: 0.04, edgeRadius: 0.022, segments: { side: 0.02, corner: 8, top: 8 } } );
		// pad local: +Y = top (towards -Z, the user), +Z = along (up)
		g.applyMatrix4( basis( V( 0, CH.y, padBack ), X.clone(), V( 0, 0, - 1 ), Y.clone() ) );
		const parts = splitGroups( g );
		padGroup = new THREE.Group();
		padGroup.name = 'chest-pad';
		padGroup.add( finishTag( new THREE.Mesh( parts[ 0 ] ), 'upholstery', { seed: 21 } ), finishTag( new THREE.Mesh( parts[ 1 ] ), 'rubber', { seed: 23, params: { roughness: 0.7 } } ) );
		padGroup.children[ 0 ].name = 'chest pad (vinyl)';
		padGroup.children[ 1 ].name = 'chest pad (board)';
		root.add( padGroup );
		fb.add( 'frame', boxAt( 0, CH.y, face - CH.plateT / 2, 0.13, CH.len - 0.06, CH.plateT, 0.0015 ) );
		for ( const dy of [ - 0.11, 0.11 ] ) fk.bolt( V( 0, CH.y + dy, AR.zR + AR.w / 2 ), Z.clone() );

	}

	// seat-post holes (+X face of the rear upright) and thigh-collar holes (front face of the front post)
	const SE = D.seat, TH = D.thigh;
	const seatBoard0 = SE.top0 - SE.t - SE.crown; // board underside at hole 0
	const sleeveTop0 = seatBoard0 + 0.016;
	const sleevePinY = ( i ) => sleeveTop0 - SE.sleeve.len + SE.sleeve.pin + i * SE.pitch;
	for ( let i = 0; i < SE.positions; i ++ ) fk.hole( V( AR.w / 2, sleevePinY( i ), AR.zR ), X.clone() );
	for ( let i = 0; i < TH.positions; i ++ ) fk.hole( V( 0, TH.y0 + i * TH.pitch, AR.zF + AR.w / 2 ), Z.clone() );

	// =================================================================================
	// arms (shared lever-arm.js), lugs, bumper webs
	// =================================================================================
	const A = D.arm;
	const arms = [];
	const bumperMeshes = { left: { start: [], stop: [] }, right: { start: [], stop: [] } };
	const c0 = Math.cos( A.start * D2R ), s0 = Math.sin( A.start * D2R );
	const BU = D.bumper;
	const bumperBin = new PartBin();
	for ( const s of [ - 1, 1 ] ) {

		const name = s < 0 ? 'left' : 'right';
		const pivot = V( s * A.x, PV.y, PV.z );
		const F = leverFrame( { pivot, axis: X, ref: Z.clone(), out: V( s, 0, 0 ) } );
		const fwd = V( 0, s0, c0 ), up = V( 0, c0, - s0 ); // the ref-pose axes turned to the start pose
		const AP = ( sv, hv, x = s * A.x ) => V( x, PV.y, PV.z ).addScaledVector( fwd, sv ).addScaledVector( up, hv );
		const ab = new PartBin();
		const ak = kit( ab, hw );

		// ---- lugs on the cross beam (outer, inner), the pivot shaft, adjuster rod, nuts
		const LG = TW.lug;
		const lugTop = yc + CR.w / 2;
		const lugOf = ( up ) => {

			const pts = [ [ - LG.halfZ, lugTop - PV.y - 0.002 ], [ LG.halfZ, lugTop - PV.y - 0.002 ] ];
			const rr = 0.012;
			for ( const sz of [ - 1, 1 ] ) for ( let k = 0; k <= 4; k ++ ) {

				const a = ( k / 4 ) * Math.PI / 2;
				pts.push( [ sz * ( LG.halfZ - rr + rr * Math.cos( a ) ), up - rr + rr * Math.sin( a ) ] );

			}

			return hull2( pts );

		};

		for ( const lx of [ LG.outer, LG.inner ] ) {

			const lugPoly = lugOf( lx === LG.outer ? LG.upOuter : LG.up );

			// plate in the YZ plane from |x| = lx outwards (outer) / inwards (inner)
			const n = V( lx === LG.outer ? s : - s, 0, 0 );
			const x0 = lx === LG.outer ? lx : lx + LG.th;
			fk.plate( 'frame', lugPoly.map( ( [ zz, yy ] ) => [ zz + PV.z, yy + PV.y ] ), V( s * x0, 0, 0 ), Z, Y, n, LG.th );
			fk.weld( 'frame', V( s * ( x0 + n.x * s * LG.th / 2 ), lugTop + 0.02, PV.z ), Y, X, LG.th, 2 * LG.halfZ, { point: V( 0, lugTop, 0 ), normal: Y.clone() }, 0.0025 );

		}

		const tOf = ( ax ) => ax - A.x; // |x| -> t (outboard of the arm plane)
		const hub = addPivotHub( {
			frame: F, fixed: fb, arm: ab, shaft: [ tOf( LG.inner - 0.004 ), D.hub.half ], hub: [ - D.hub.half, D.hub.half ],
			shaftDiameter: D.shaft.d, hubDiameter: D.hub.d, nipplePhi: 90,
			keys: { shaft: 'sleeve', washer: 'uhmw', hub: 'arm', cap: 'cap', hw: 'hw' },
		} );
		{

			const inFace = V( s * LG.inner, PV.y, PV.z );
			fb.add( 'hw', hw.ring( 2.6 * I, D.shaft.d + 0.001, 0.004, 28 ), onSurface( inFace, V( - s, 0, 0 ) ) );
			fb.add( 'hw', G.createHexNutGeometry( { acrossFlats: 2.25 * I, height: 0.9 * I, boreRadius: D.shaft.d / 2 - 0.001 } ), onSurface( inFace.clone().add( V( - s * 0.004, 0, 0 ) ), V( - s, 0, 0 ), 0.2 ) );
			// rod: outer lug -> 3 mm short of the hub's domed cap; nuts both faces of the outer lug
			const r0 = LG.outer + LG.th + 0.014, r1 = A.x + D.hub.half + 0.011 + 0.003;
			fb.add( 'sleeve', G.createChamferedCylinderGeometry( { radius: D.shaft.rod / 2, length: r0 - r1, chamfer: 0.001, center: false, segments: 24 } ), alongAxis( V( s * r1, PV.y, PV.z ), V( s, 0, 0 ), Y ) );
			for ( const [ ax, dirx, nh ] of [ [ LG.outer + LG.th, s, 0.65 * I ], [ LG.outer, - s, 0.4 * I ] ] ) {

				const p = V( s * ax, PV.y, PV.z );
				const nn = V( dirx, 0, 0 );
				fb.add( 'hw', hw.ring( 1.6 * I, D.shaft.rod + 0.001, 0.003, 28 ), onSurface( p, nn ) );
				fb.add( 'hw', G.createHexNutGeometry( { acrossFlats: 1.125 * I, height: nh, boreRadius: D.shaft.rod / 2 - 0.0005 } ), onSurface( p.clone().addScaledVector( nn, 0.003 ), nn, 0.4 ) );

			}

			// bolts low and high on the tall outer lug (as on the real machine); short stubs, clear of the hub cap
			fk.bolt( V( s * ( LG.outer + LG.th ), lugTop + 0.03, PV.z ), V( s, 0, 0 ), V( s * LG.outer, lugTop + 0.03, PV.z ) );
			fk.bolt( V( s * ( LG.outer + LG.th ), PV.y + 0.095, PV.z ), V( s, 0, 0 ), V( s * LG.outer, PV.y + 0.095, PV.z ) );

		}

		// ---- the arm: rear member + beam (one bent tube, in the arm plane), front piece kinked inward
		const nodeP = AP( A.node[ 0 ], A.node[ 1 ] );
		const nodeLow = nodeP.clone().addScaledVector( up, 0 ).add( AP( A.corner, A.bh ).sub( nodeP ).normalize().multiplyScalar( - A.nodeLow ) );
		const cornerP = AP( A.corner, A.bh );
		const kinkP = AP( A.kink, A.bh );
		const frontP = AP( A.front, A.bh, s * A.frontX );
		const d2 = frontP.clone().sub( kinkP ).normalize();
		const d1 = fwd.clone();
		const mitre = { point: kinkP.clone(), normal: d1.clone().add( d2 ).normalize() };
		ak.member( 'arm', [ nodeLow, nodeP.clone().lerp( cornerP, 0.5 ), cornerP, kinkP.clone().addScaledVector( d1, 0.06 ) ], A.w, A.d, X, null, mitre, 0.05 );
		const side2 = X.clone().addScaledVector( d2, - X.dot( d2 ) ).normalize();
		ak.member( 'arm', [ kinkP.clone().addScaledVector( d2, - 0.06 ), frontP ], A.w, A.d, side2, mitre, null );
		ak.endCap( nodeLow, nodeLow.clone().sub( cornerP ).normalize(), X, A.w, A.d );
		ak.endCap( frontP, d2, side2, A.w, A.d );
		ab.add( 'arm', createWeldBeadGeometry( sectionRing( { origin: kinkP, dir: d1, side: X, width: A.w, depth: A.d, radius: 2 * T11, plane: mitre } ), { radius: 0.0025 } ) );

		// diagonal: beam underside (near the pivot) -> rear member's front face
		const DG = A.diag;
		const d0P = AP( A.d0, A.bh );
		const rDir = nodeP.clone().sub( cornerP ).normalize(); // down the rear member
		const nFrontRear = yzNormal( rDir, fwd ); // rear member's front-face normal
		const rearFront = facePlane( nodeP, nFrontRear, A.d / 2 );
		const beamBottom = facePlane( cornerP, up.clone().negate(), A.d / 2 );
		const dDir = nodeP.clone().sub( d0P ).normalize();
		ak.member( 'arm', [ d0P.clone().addScaledVector( dDir, - 0.08 ), nodeP.clone().addScaledVector( dDir, 0.06 ) ], DG.w, DG.d, X, beamBottom, rearFront );
		for ( const pl of [ beamBottom, rearFront ] ) {

			const den = dDir.dot( pl.normal );
			const at = d0P.clone().addScaledVector( dDir, pl.point.clone().sub( d0P ).dot( pl.normal ) / den );
			ab.add( 'arm', createWeldBeadGeometry( sectionRing( { origin: at, dir: dDir, side: X, width: DG.w, depth: DG.d, radius: 2 * T11, plane: pl } ), { radius: 0.0025 } ) );

		}

		// cheek plates round the hub (flush with the member faces), welded to the beam and diagonal
		{

			const pts = [];
			const rc = D.hub.d / 2 + 0.012;
			for ( let k = 0; k < 20; k ++ ) {

				const a = ( k / 20 ) * Math.PI * 2;
				pts.push( [ rc * Math.cos( a ), rc * Math.sin( a ) ] );

			}

			const hb = A.bh - A.d / 2 + 0.006;
			pts.push( [ - 0.17, hb ], [ 0.10, hb ] );
			const dRef = [ A.node[ 0 ] - A.d0, A.node[ 1 ] - A.bh ];
			const dl = Math.hypot( ...dRef );
			for ( const l of [ 0.05, 0.12 ] ) pts.push( [ A.d0 + ( dRef[ 0 ] / dl ) * l, A.bh + ( dRef[ 1 ] / dl ) * l ] );
			const poly = hull2( pts );
			const th = A.cheek;
			for ( const side of [ - 1, 1 ] ) {

				const xFace = A.x + side * ( A.w / 2 ); // outer face of the plate (flush with the tube face)
				const n = V( side * s, 0, 0 );
				ak.plate( 'arm', poly, V( s * ( xFace - side * th ), PV.y, PV.z ), fwd, up, n, th );

			}

		}

		// foam J handle under the front end: drop, U, rise back towards the user and inward
		const GR = D.grip;
		const inw = V( - s, 0, 0 );
		const nB = new THREE.Vector3().crossVectors( side2, d2 ).normalize(); // beam "up" at the front
		if ( nB.dot( up ) < 0 ) nB.negate();
		const gb = frontP.clone().addScaledVector( d2, - GR.from ).addScaledVector( nB, - A.d / 2 );
		// square boss under the beam (2 x 2 in, welded), the bar drops out of it
		ak.tube( 'arm', gb.clone().addScaledVector( nB, 0.002 ), nB.clone().negate(), d2, { width: 2 * I, depth: 2 * I, length: GR.boss + 0.002 } );
		ak.endCap( gb.clone().addScaledVector( nB, - GR.boss ), nB.clone().negate(), d2, 2 * I, 2 * I, 'arm' );
		const g0 = gb.clone().addScaledVector( nB, - GR.boss + 0.004 );
		const g1 = g0.clone().addScaledVector( nB, - GR.drop );
		const g2 = g1.clone().addScaledVector( d2, - GR.under ).addScaledVector( inw, GR.inward * 0.4 );
		const g3 = g2.clone().addScaledVector( d2, - GR.rise[ 1 ] ).addScaledVector( nB, GR.rise[ 0 ] ).addScaledVector( inw, GR.inward * 0.6 );
		const steel = addRoundBar( ab, 'arm', [ g0.clone().addScaledVector( nB, 0.006 ), g1, g2, g3 ], { radius: GR.r, bend: 0.045, caps: { start: false, end: false } } );
		// foam over all but the top 3 cm of the drop
		addRoundBar( ab, 'foam', [ g0.clone().addScaledVector( nB, - 0.03 ), ...steel.slice( 1 ) ], { radius: GR.foamR, bend: 0, caps: { start: false, end: true }, capKey: 'tip' } );
		ab.add( 'arm', createWeldBeadGeometry( sectionRing( { origin: g0, dir: nB.clone().negate(), side: d2, width: 2 * GR.r, depth: 2 * GR.r, radius: GR.r * 0.98, plane: { point: g0.clone().addScaledVector( nB, 0.004 ), normal: nB.clone().negate() } } ), { radius: 0.0025 } ) );
		const gripMid = g2.clone().lerp( g3, 0.55 );

		// plate horn on the node's inner face, pointing inward; rubber knob on the outer face
		const HN = D.horn;
		const horn = addPlateHorn( ab, { base: nodeP.clone().setX( s * ( A.x - A.w / 2 ) ), out: inw, length: HN.length, sleeveDiameter: HN.sleeveD, collar: HN.collar, cap: HN.cap, flange: HN.flange, side: rDir.clone(), keys: { sleeve: 'sleeve', collar: 'tip', tip: 'tip', flange: 'arm' } } );
		{

			const o0 = nodeP.clone().setX( s * ( A.x + A.w / 2 ) );
			ab.add( 'arm', G.createChamferedCylinderGeometry( { radius: 0.028, length: 0.008, chamfer: 0.0012, center: false, segments: 32 } ), alongAxis( o0, V( s, 0, 0 ) ) );
			ab.add( 'tip', G.revolveProfile( [ [ 0.0001, 0.03 ], [ 0.012, 0.028 ], [ 0.021, 0.021 ], [ 0.026, 0.011 ], [ 0.027, 0 ], [ 0.0001, 0 ] ].reverse(), { segments: 32, closed: true, creaseAngle: 50 } ), alongAxis( o0.clone().add( V( s * 0.008, 0, 0 ) ), V( s, 0, 0 ) ) );
			// rubber pad on the rear member's back face at the node (the black blocks)
			const nBack = nFrontRear.clone().negate();
			const pc = nodeP.clone().addScaledVector( rDir, - 0.07 ).addScaledVector( nBack, A.d / 2 + 0.012 );
			ab.add( 'tip', G.createBevelBoxGeometry( { width: 0.085, height: 0.024, depth: A.w + 0.004, radius: 0.004 } ), basis( pc, rDir.clone(), nBack.clone(), new THREE.Vector3().crossVectors( rDir, nBack ) ) );

		}

		// ---- bumpers (static, on webs off the cross beam)
		const lineFace = ( a, b ) => {

			const u = b.clone().sub( a ).normalize();
			const phi = Math.atan2( - u.y, u.z ) / D2R;
			const off = a.clone().sub( pivot ).dot( F.normal( phi ) );
			return { phi, off };

		};

		const dg = lineFace( d0P, nodeP );
		const bm = lineFace( cornerP, kinkP );
		const bb = new PartBin();
		const bStart = addStopBumper( bb, { frame: F, phi: dg.phi, offset: dg.off - DG.d / 2, side: 'start', r: BU.r, t: [ - BU.t, BU.t ], thickness: BU.th, backing: BU.back, keys: { bumper: 'bumperStart', plate: 'plate', hw: 'hw' } } );
		const bStop = addStopBumper( bb, { frame: F, phi: bm.phi + A.range, offset: bm.off + A.d / 2, side: 'stop', r: BU.r, t: [ - BU.t, BU.t ], thickness: BU.th, backing: BU.back, keys: { bumper: 'bumperStop', plate: 'plate', hw: 'hw' } } );
		const backCorners = ( bmp ) => {

			const d = F.dir( bmp.phi );
			const n = bmp.back.normal.clone();
			const rr = [ BU.r[ 0 ] - 0.008, BU.r[ 1 ] + 0.008 ];
			const r0 = bmp.back.point.clone().sub( pivot ).dot( d );
			return rr.map( ( r ) => bmp.back.point.clone().addScaledVector( d, r - r0 ).addScaledVector( n, - 0.0005 ) ).map( ( p ) => [ p.z, p.y ] );

		};

		for ( const [ bmp, zFace ] of [ [ bStart, zc - CR.w / 2 ], [ bStop, zc + CR.w / 2 ] ] ) {

			const cs = backCorners( bmp );
			const zIn = zFace - Math.sign( zFace - zc ) * 0.004;
			const web = hull2( [ [ zIn, yc - CR.w / 2 + 0.006 ], [ zIn, yc + CR.w / 2 - 0.006 ], ...cs ] );
			const wt = BU.web;
			fk.plate( 'frame', web, V( s * A.x - wt / 2, 0, 0 ), Z, Y, X, wt );
			fk.weld( 'frame', V( s * A.x, yc, zFace + Math.sign( zFace - zc ) * 0.01 ), V( 0, 0, Math.sign( zFace - zc ) ), Y, wt, CR.w - 0.012, { point: V( 0, 0, zFace ), normal: V( 0, 0, Math.sign( zFace - zc ) ) }, 0.0028 );

		}

		// rubber blocks of both arms share one mesh per kind; backing plates and bolts join the frame
		for ( const [ k, list ] of bb.map ) {

			const into = /^bumper/.test( k ) ? bumperBin : fb;
			for ( const g of list ) into.add( k === 'plate' ? 'frame' : k, g );

		}

		bb.map.clear();

		// the arm group (sits on the pivot, children in pivot-relative coordinates)
		const group = new THREE.Group();
		group.name = `arm-${name}`;
		group.position.copy( pivot );
		for ( const m of binMeshes( ab, `${name} arm`, tags, pivot ) ) group.add( m );
		root.add( group );
		arms.push( {
			name, group, pivot, axis: X.clone(), range: A.range, frame: F, hub, s,
			horns: [ { name: `arm-${name}`, start: horn.start, end: horn.end, diameter: horn.diameter, sleeveDiameter: horn.sleeveDiameter } ],
			gripLocal: gripMid.sub( pivot ),
		} );

	}

	for ( const m of bumperBin.meshes( 'bumpers', tags ) ) {

		root.add( m );
		for ( const name of [ 'left', 'right' ] ) bumperMeshes[ name ][ /\(bumperStart\)/.test( m.name ) ? 'start' : 'stop' ].push( m );

	}

	// static frame meshes
	const frame = new THREE.Group();
	frame.name = 'frame';
	for ( const m of fb.meshes( 'frame', tags ) ) frame.add( m );
	for ( const m of storageBin.meshes( 'storage horns', tags ) ) frame.add( m );
	root.add( frame );

	// =================================================================================
	// seat (black sleeve on the rear upright, bracket, pad); moves with the pop-pin hole
	// =================================================================================
	const seatGroup = new THREE.Group();
	seatGroup.name = 'seat';
	root.add( seatGroup );
	{

		const sb = new PartBin();
		const sk = kit( sb, hw );
		const SL = SE.sleeve;
		const sBot = sleeveTop0 - SL.len;
		sk.tube( 'black', V( 0, sBot, AR.zR ), Y, X, { width: SL.w, depth: SL.w, length: SL.len } );
		sk.endCap( V( 0, sleeveTop0, AR.zR ), Y, X, SL.w, SL.w, 'uhmw' );
		// UHMW bushing at the sleeve mouth
		const bush = 0.012;
		sb.add( 'uhmw', G.createTubeGeometry( { width: SL.w - 2 * T11 + 0.0002, depth: SL.w - 2 * T11 + 0.0002, length: bush, wall: ( SL.w - 2 * T11 - AR.w ) / 2 - 0.0005 } ), alongAxis( V( 0, sBot + 0.001, AR.zR ), Y, X ) );
		// pop-pin on the sleeve's +X face (engages the upright's holes)
		const pinAt = V( SL.w / 2, sleevePinY( 0 ), AR.zR );
		sb.add( 'black', G.createChamferedCylinderGeometry( { radius: 0.014, length: 0.012, chamfer: 0.001, center: false, segments: 24 } ), alongAxis( pinAt, X ) );
		const pinBin = new PartBin();
		addPopPin( pinBin, { at: pinAt.clone().add( V( 0.012, 0, 0 ) ), dir: X.clone(), keys: { body: 'hw', knob: 'uhmw' } } );
		for ( const [ k, list ] of pinBin.map ) for ( const g of list ) sb.add( k, g );
		pinBin.map.clear();
		// bracket: 2x2 tube from the sleeve's rear face back under the seat, gusset, mounting plate
		const bw = 2 * I;
		const plateY = seatBoard0 - 0.006;
		const by = plateY - bw / 2;
		const zS = AR.zR - SL.w / 2;
		sk.tube( 'frame', V( 0, by, zS ), V( 0, 0, - 1 ), X, { width: bw, depth: bw, length: zS - 0.06 } );
		sk.endCap( V( 0, by, 0.06 ), V( 0, 0, - 1 ), X, bw, bw, 'uhmw' );
		sk.weld( 'frame', V( 0, by, zS - 0.01 ), V( 0, 0, - 1 ), X, bw, bw, { point: V( 0, 0, zS ), normal: V( 0, 0, - 1 ) } );
		sk.plate( 'frame', [ [ zS, by - bw / 2 ], [ zS, sBot + 0.02 ], [ zS - 0.12, by - bw / 2 ] ], V( - 0.003, 0, 0 ), Z, Y, X, 0.006 );
		const cz = SE.zFront - SE.len / 2;
		sb.add( 'frame', boxAt( 0, plateY + 0.003, cz, 0.24, 0.006, 0.30, 0.0015 ) );
		for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 1 ] ) sb.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.5 * I, height: 0.2 * I } ), onSurface( V( a * 0.1, plateY, cz + b * 0.12 ), Y.clone().negate() ) );
		const sg = createUpholsteredPadGeometry( { width: SE.w, length: SE.len, thickness: SE.t, crown: SE.crown, cornerRadius: 0.06, edgeRadius: 0.024, segments: { side: 0.02, corner: 8, top: 8 } } );
		sg.translate( 0, seatBoard0, cz );
		const parts = splitGroups( sg );
		seatGroup.add( finishTag( new THREE.Mesh( parts[ 0 ] ), 'upholstery', { seed: 22 } ), finishTag( new THREE.Mesh( parts[ 1 ] ), 'rubber', { seed: 23, params: { roughness: 0.7 } } ) );
		seatGroup.children[ 0 ].name = 'seat pad (vinyl)';
		seatGroup.children[ 1 ].name = 'seat pad (board)';
		for ( const m of sb.meshes( 'seat', tags ) ) seatGroup.add( m );

	}

	// =================================================================================
	// thigh pad (collar on the front post, arm, cross bar, two rollers); moves with its pin hole
	// =================================================================================
	const thighGroup = new THREE.Group();
	thighGroup.name = 'thigh-pad';
	root.add( thighGroup );
	{

		const tb = new PartBin();
		const tk = kit( tb, hw );
		const y0 = TH.y0, CL = TH.collar;
		tk.tube( 'black', V( 0, y0 - CL.len / 2, AR.zF ), Y, X, { width: CL.w, depth: CL.w, length: CL.len } );
		for ( const yy of [ y0 - CL.len / 2, y0 + CL.len / 2 ] ) tb.add( 'uhmw', G.createTubeGeometry( { width: CL.w - 2 * T11 + 0.0002, depth: CL.w - 2 * T11 + 0.0002, length: 0.01, wall: ( CL.w - 2 * T11 - AR.w ) / 2 - 0.0005 } ), alongAxis( V( 0, yy - 0.005, AR.zF ), Y, X ) );
		// pin on the collar's front face
		const pinAt = V( 0, y0, AR.zF + CL.w / 2 );
		tb.add( 'black', G.createChamferedCylinderGeometry( { radius: 0.014, length: 0.012, chamfer: 0.001, center: false, segments: 24 } ), alongAxis( pinAt, Z ) );
		const pinBin = new PartBin();
		addPopPin( pinBin, { at: pinAt.clone().add( V( 0, 0, 0.012 ) ), dir: Z.clone(), keys: { body: 'hw', knob: 'uhmw' } } );
		for ( const [ k, list ] of pinBin.map ) for ( const g of list ) tb.add( k, g );
		pinBin.map.clear();
		// arm: collar rear face -> cross bar
		const aw = TH.armW;
		const zA = AR.zF - CL.w / 2;
		tk.tube( 'frame', V( 0, y0, zA ), V( 0, 0, - 1 ), X, { width: aw, depth: aw, length: zA - TH.barZ - aw / 2 + 0.004 } );
		tk.weld( 'frame', V( 0, y0, zA - 0.01 ), V( 0, 0, - 1 ), X, aw, aw, { point: V( 0, 0, zA ), normal: V( 0, 0, - 1 ) } );
		// cross bar (2x2, along X) + axle + rollers
		const xb = TH.roller.x0 - 0.003;
		tk.tube( 'frame', V( - xb, y0, TH.barZ ), X, Y, { width: aw, depth: aw, length: 2 * xb } );
		for ( const sx of [ - 1, 1 ] ) tk.endCap( V( sx * xb, y0, TH.barZ ), V( sx, 0, 0 ), Y, aw, aw, 'uhmw' );
		tb.add( 'sleeve', G.createChamferedCylinderGeometry( { radius: TH.axleR, length: 2 * TH.roller.x1 + 0.01, chamfer: 0.001, center: false, segments: 24 } ), alongAxis( V( - TH.roller.x1 - 0.005, y0, TH.barZ ), X ) );
		const R = TH.roller.r, L = TH.roller.x1 - TH.roller.x0;
		const prof = [ [ TH.axleR + 0.001, 0 ], [ R - 0.016, 0 ], [ R - 0.006, 0.002 ], [ R - 0.0015, 0.008 ], [ R, 0.018 ], [ R, L - 0.018 ], [ R - 0.0015, L - 0.008 ], [ R - 0.006, L - 0.002 ], [ R - 0.016, L ], [ TH.axleR + 0.001, L ] ];
		for ( const sx of [ - 1, 1 ] ) {

			const a0 = V( sx * TH.roller.x0, y0, TH.barZ );
			tb.add( 'roller', G.revolveProfile( prof, { segments: 40, closed: true, creaseAngle: 30 } ), alongAxis( a0, V( sx, 0, 0 ) ) );
			tb.add( 'hw', hw.ring( 0.05, 2 * TH.axleR, 0.003, 28 ), onSurface( V( sx * TH.roller.x1, y0, TH.barZ ), V( sx, 0, 0 ) ) );
			tb.add( 'uhmw', G.revolveProfile( [ [ 0.0001, 0.009 ], [ 0.012, 0.0085 ], [ 0.017, 0.005 ], [ 0.018, 0 ], [ 0.0001, 0 ] ].reverse(), { segments: 24, closed: true, creaseAngle: 50 } ), alongAxis( V( sx * ( TH.roller.x1 + 0.003 ), y0, TH.barZ ), V( sx, 0, 0 ) ) );

		}

		// peg handle on top of the arm
		const pz = ( zA + TH.barZ ) / 2 + 0.02;
		tb.add( 'black', G.createChamferedCylinderGeometry( { radius: 0.5 * I, length: 0.03, chamfer: 0.001, center: false, segments: 20 } ), alongAxis( V( 0, y0 + aw / 2, pz ), Y ) );
		addRoundBar( tb, 'foam', [ V( 0, y0 + aw / 2 + 0.028, pz ), V( 0, y0 + aw / 2 + 0.11, pz ) ], { radius: 0.0165, caps: { start: false, end: true }, capKey: 'foam' } );
		for ( const m of tb.meshes( 'thigh', tags ) ) thighGroup.add( m );

	}

	for ( const k of Object.values( hw ) ) k.dispose?.();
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
	root.userData.anchors = { plateHorns: [ ...rig.anchors, ...storageAnchors ], 'arm-left': arms[ 0 ].group, 'arm-right': arms[ 1 ].group };

	const st = {
		seat: THREE.MathUtils.clamp( Math.round( Number( o.seatHeight ) ), 0, SE.positions - 1 ),
		thigh: THREE.MathUtils.clamp( Math.round( Number( o.thighPad ) ), 0, TH.positions - 1 ),
	};
	if ( ! Number.isFinite( st.seat ) ) st.seat = SE.def;
	if ( ! Number.isFinite( st.thigh ) ) st.thigh = TH.def;
	const report = () => {

		const r = rig.state;
		root.userData.state = {
			left: { ...r.left }, right: { ...r.right },
			seatHeight: st.seat, seatTop: SE.top0 + st.seat * SE.pitch,
			thighPad: st.thigh, rollerY: TH.y0 + st.thigh * TH.pitch,
		};
		return root.userData.state;

	};

	const clampU = ( u ) => THREE.MathUtils.clamp( Number( u ) || 0, 0, 1 );
	root.userData.setSeatHeight = ( i ) => {

		st.seat = THREE.MathUtils.clamp( Math.round( Number( i ) || 0 ), 0, SE.positions - 1 );
		seatGroup.position.set( 0, st.seat * SE.pitch, 0 );
		return report();

	};

	root.userData.setThighPad = ( i ) => {

		st.thigh = THREE.MathUtils.clamp( Math.round( Number( i ) || 0 ), 0, TH.positions - 1 );
		thighGroup.position.set( 0, st.thigh * TH.pitch, 0 );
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

	const both = options.armsBoth;
	if ( both !== undefined && both !== null && Number( both ) > 0 ) rig.setAll( clampU( both ) );
	else {

		rig.setU( 'left', clampU( o.armLeft ) );
		rig.setU( 'right', clampU( o.armRight ) );

	}

	root.userData.setSeatHeight( st.seat );
	root.userData.setThighPad( st.thigh );

	root.userData.rig = rig;
	root.userData.arms = arms.map( ( a ) => ( { name: a.name, group: a.group, pivot: a.pivot, frame: a.frame, hub: a.hub, gripLocal: a.gripLocal } ) );
	root.userData.parts = { frame, seat: seatGroup, thigh: thighGroup, chestPad: padGroup, arms: Object.fromEntries( arms.map( ( a ) => [ a.name, a.group ] ) ) };
	root.userData.bumpers = bumperMeshes;
	root.userData.dims = D;
	root.userData.pinHoles = { seat: Array.from( { length: SE.positions }, ( _, i ) => sleevePinY( i ) ), thigh: Array.from( { length: TH.positions }, ( _, i ) => TH.y0 + i * TH.pitch ) };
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

		const n = THREE.MathUtils.clamp( Math.round( Number( per[ i ] ) || 0 ), 0, MAX_PLATES );
		if ( ! n ) return;
		try {

			results.push( loadPlates( m, Array( n ).fill( 45 ), { units: 'lb', overflow: 'report' } ) );

		} catch ( e ) {

			console.warn( `[iso-high-row] plate loading failed on ${m.name}: ${e.message}` );

		}

	} );
	root.userData.loaded = results.map( ( r ) => ( { mount: r.mount, total: r.total, rejected: r.rejected } ) );

}

function loadStorage( root ) {

	const mounts = hornMounts( root ).filter( ( m ) => m.kind === 'storage' );
	const results = [];
	for ( const m of mounts ) {

		try {

			results.push( loadPlates( m, STORAGE_MIX[ m.name ] ?? [], { units: 'lb', overflow: 'report' } ) );

		} catch ( e ) {

			console.warn( `[iso-high-row] storage loading failed on ${m.name}: ${e.message}` );

		}

	}

	root.userData.storageLoaded = results.map( ( r ) => ( { mount: r.mount, total: r.total, rejected: r.rejected } ) );

}
