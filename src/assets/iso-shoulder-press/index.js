// Iso-lateral shoulder press (plate loaded), in the style of a commercial plate-loaded iso-lateral shoulder press. Values are tagged SOURCE (published) or ESTIMATED.
//
// Layout (origin floor centre, +Z = front = the user's feet; the user sits facing +Z, reclined
// against the back pad at the rear; Y up, metres; +X = "right" by this project's convention = the seated
// user's LEFT hand):
//   BASE        2.5x3 side rails (x = +-0.505) on corner feet, front / mid / rear cross rails, a centre
//               rail carrying the back-pad spine, its rear strut and the fixed seat post.
//   SIDE FRAMES per side a straight 2.5x4 front post (3 storage horns) and a curved 2.5x4 upright
//               (bent tube: down and back from the top frame, then down to the side rail, 1 low
//               storage horn), both welded under the top frame.
//   TOP FRAME   a flat frame tilted 42 deg (rising to the rear, 1.85 m top): 4x3 front-low and
//               rear-high cross beams, outer side members and inner members forming two pivot boxes
//               and a centre bay. Each pivot box carries the arm's 1.5 in shaft (inner member) and a
//               threaded adjuster rod (outer member), a start-bumper hanger on the front-low beam and
//               a stop-bumper wedge under the rear-high beam.
//   ARMS        two independent black lever arms (shared lever-arm.js): bearing hub, one curved
//               2x3.5 beam (short tail above the hub, straight to the horn, bent down to the grip
//               end), Olympic horn with bumper collar pointing out, a grip bar bent inward with a
//               rubber grip. Built in the START pose; the rig turns each arm about +X (positive =
//               press: the handles go up and back) through 50 deg.
//   SEAT / BACK fixed back pad at 42 deg from vertical on a 3x3 spine; seat pad at 26 deg on a black
//               sleeve sliding over a fixed grey post (6 pop-pin positions, 1 in pitch).
//
// Live (no rebuild): userData.setArmLeft( u ), setArmRight( u ), setArmsBoth( u ), setSeatHeight( i ),
// setArm( side, u ). userData.state = { left, right: { u, angle, contact }, seatHeight, seatTop }.
// userData.rig = the lever rig. Plate anchors: userData.anchors.plateHorns (arm horns kind 'arm',
// parent 'arm-left' | 'arm-right', live; storage horns kind 'storage', parent null), anchors['arm-left'
// | 'arm-right'] = the arm groups. Build options `load` (45 lb plates per arm, 0..4) and `storage`
// (a plate mix on the 8 storage horns), both real iron-plates through _shared/plate-loading.js.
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

	const overall = { depth: 52 * I, width: 60 * I, height: 73 * I };
	const floor = { pad: 0.006, plate: 0.375 * I };
	floor.y = floor.pad + floor.plate;
	const base = { railX: 0.505, w: 2.5 * I, h: 3 * I, zEnd: 0.615, cross: { front: 0.46, mid: - 0.19, rear: - 0.56 }, foot: { w: 0.115, d: 0.09 } };
	base.top = floor.y + base.h;
	const post = { x: base.railX, z: 0.46, w: 2.5 * I, d: 4 * I };
	// top frame: a plane tilted `tilt` deg (rising to the rear); v = in-plane coordinate from the
	// front-low beam centre towards the rear-high beam, n = plane normal (up-forward)
	const top = { tilt: 42, y: 1.507, z: 0.46, beamV: 4 * I, beamN: 3 * I, vRear: 0.42, side: { x: 0.58, w: 2.5 * I }, inner: { x: 0.15, w: 2.5 * I } };
	top.halfX = top.side.x + top.side.w / 2;
	const pivot = { v: 0.20 };
	const arm = { x: 0.435, w: 2.5 * I, d: 4 * I, phi0: - 42, range: 50, tail: 0.075, bendR: 0.66, endR: 0.86, endPhi: - 51, bend: 0.12 };
	const horn = { r: 0.58, length: 0.215, sleeveD: 0.0485, collar: { diameter: 0.105, thickness: 0.012 }, cap: 0.018, flange: { size: 0.095, thickness: 0.375 * I } };
	const grip = { inner: 0.13, out: 0.06, drop: 0.04, up: 0.03, r: 0.5 * I, foamR: 0.0185, foamFrom: 0.335 };
	const shaft = { d: 1.5 * I, rod: 0.75 * I };
	const hub = { d: 0.12, half: 0.045 };
	const bumper = { start: [ 0.10, 0.16 ], stop: [ 0.20, 0.26 ], t: 0.022, th: 0.022, back: 0.008 };
	// curved upright centre line (z, y) at x = +-railX, ESTIMATED from the side view
	const upright = { pts: [ [ 0.455, 1.507 ], [ 0.13, 1.07 ], [ 0.05, 0.55 ], [ - 0.19, base.top - 0.02 ] ], w: 2.5 * I, d: 4 * I, bend: 0.2 };
	// storage horns per side: 3 on the front post outer face + 1 on the curved upright's foot
	const storage = { list: [ { on: 'post', y: 0.175, maxPlate: 0.26 }, { on: 'post', y: 0.58, maxPlate: 0.33 }, { on: 'post', y: 1.10, maxPlate: null }, { on: 'upright', y: 0.20, maxPlate: 0.26 } ], length: 0.1855, sleeveD: 0.0485, collar: { diameter: 0.10, thickness: 0.012 }, cap: 0.018, flange: { size: 0.09, thickness: 0.375 * I } };
	// back pad: front-surface bottom point (z, y), leaning back `lean` deg from vertical
	const back = { lean: 42, bottom: [ - 0.02, 0.37 ], len: 0.84, w: 0.32, t: 0.075, plateT: 0.008 };
	const spine = { w: 3 * I, strutZ: - 0.33, topCut: 0.06 };
	// seat: fixed 2.5 in grey post leaning back `lean` deg, black 3 in sleeve over it carrying the pad
	const seat = { w: 0.40, len: 0.34, t: 0.07, crown: 0.006, tilt: 26, z: 0.30, lean: 22, post: { w: 2.5 * I, len: 0.218 }, sleeve: { w: 3 * I, len: 0.20, top0: 0.23, pin: 0.035 }, block: 0.03, pitch: 1 * I, positions: 6, def: 0 };
	return { overall, floor, base, post, top, pivot, arm, horn, grip, shaft, hub, bumper, upright, storage, back, spine, seat };

} )();

export const DEFAULTS = { armLeft: 0, armRight: 0, armsBoth: 0, seatHeight: DIM.seat.def, load: 0, storage: false, wear: 0.1 };

// plate mix for the storage preview, per side: horn 1 (low) .. 3 (high) on the post, 4 = rear foot
const STORAGE_MIX = [ [ 10, 10 ], [ 25, 25 ], [ 45, 45 ], [ 5, 5 ] ];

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

	const ring = ( od, id, th ) => G.revolveProfile( [ [ id / 2, 0 ], [ od / 2 - th * 0.25, 0 ], [ od / 2, th * 0.35 ], [ od / 2, th ], [ id / 2, th ] ], { segments: 18, closed: true, creaseAngle: 40 } );
	return {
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

	return {
		tube( key, start, axis, side, opts ) {

			bin.add( key, G.createTubeGeometry( { wall: T11, ...opts } ), alongAxis( start, axis.clone().normalize(), side ) );

		},
		member( key, points, w, d, side, cutStart, cutEnd, bend = 0 ) {

			const pts = bend > 0 && points.length > 2 ? bentPath( points, bend, 12 ) : points;
			bin.add( key, createSweptTubeGeometry( { points: pts, width: w, depth: d, side, cutStart, cutEnd } ) );
			return pts;

		},
		/** MIG fillet where a tube (axis dir through origin) meets a plane: rippled bead on the cut outline. */
		weld( key, origin, dir, side, w, d, plane, radius = 0.003 ) {

			bin.add( key, createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius: 2 * T11, plane } ), { radius } ) );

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
	};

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

// ---------------------------------------------------------------------------------

/**
 * @param {object} [options]
 * @param {number} [options.armLeft=0]     left arm (-X) stroke 0 (start, on its bumper) .. 1 (full press)
 * @param {number} [options.armRight=0]    right arm (+X) stroke 0..1
 * @param {number} [options.armsBoth]      both arms (overrides armLeft / armRight when > 0)
 * @param {number} [options.seatHeight=0]  seat pop-pin position 0 (lowest) .. 5
 * @param {number|number[]} [options.load=0] 45 lb plates per arm (0..4), or [left, right]
 * @param {boolean} [options.storage=false] plates on the 8 storage horns (10 / 25 / 45 / 5 lb pairs)
 * @param {number} [options.wear=0.1]      powder-coat edge wear 0..1
 * @param {string|object} [options.finish] finish spec (preset name or per-slot patch)
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM;
	const root = new THREE.Group();
	root.name = 'iso-shoulder-press';
	const hw = hardwareKit();
	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.42, wear: o.wear } } ],
		arm: [ 'arm', { seed: 2, params: { roughness: 0.34, wear: o.wear * 0.7 } } ],
		hub: [ 'arm', { seed: 7, params: { roughness: 0.3, wear: o.wear * 0.5 } } ],
		black: [ 'arm', { seed: 16, params: { roughness: 0.38, wear: o.wear * 0.6 } } ],
		shaft: [ 'metal', { seed: 3 } ],
		sleeve: [ 'metal', { seed: 5 } ],
		hw: [ 'hardware', { seed: 4 } ],
		rubber: [ 'rubber', { seed: 5 } ],
		bumperStart: [ 'rubber', { seed: 9, params: { roughness: 0.6 } } ],
		bumperStop: [ 'rubber', { seed: 19, params: { roughness: 0.6 } } ],
		collar: [ 'rubber', { seed: 10, params: { roughness: 0.55 } } ],
		tip: [ 'rubber', { seed: 11, params: { roughness: 0.6 } } ],
		foam: [ 'rubber', { seed: 12, params: { roughness: 0.82 } } ],
		cap: [ 'plastic', { seed: 6, params: { roughness: 0.5 } } ],
		uhmw: [ 'plastic', { seed: 8 } ],
		knob: [ 'plastic', { seed: 13, params: { roughness: 0.4 } } ],
		plate: [ 'frame', { seed: 15, params: { roughness: 0.42, wear: o.wear } } ],
	};

	const fb = new PartBin();
	const fk = kit( fb, hw );
	const B = D.base;
	const fy = D.floor.y;
	const railTop = { point: V( 0, B.top, 0 ), normal: Y.clone() };

	// =================================================================================
	// base
	// =================================================================================
	const xIn = B.railX - B.w / 2;
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * B.railX;
		fk.tube( 'frame', V( x, fy + B.h / 2, - B.zEnd ), Z, Y, { width: B.h, depth: B.w, length: 2 * B.zEnd } );
		for ( const sz of [ - 1, 1 ] ) {

			const z = sz * B.zEnd;
			fk.endCap( V( x, fy + B.h / 2, z ), V( 0, 0, sz ), Y, B.h, B.w );
			// foot plate + rubber pad under the rail end
			fb.add( 'frame', boxAt( x, D.floor.pad + D.floor.plate / 2, z, B.foot.w, D.floor.plate, B.foot.d, 0.0015 ) );
			fb.add( 'rubber', boxAt( x, D.floor.pad / 2, z, B.foot.w + 0.005, D.floor.pad, B.foot.d + 0.005, 0.0015 ) );
			for ( const a of [ - 1, 1 ] ) fk.bolt( V( x + a * 0.042, fy, z + sz * 0.012 ).setY( D.floor.y ), Y );

		}

		// bolts through the side rail into each cross rail
		for ( const z of Object.values( B.cross ) ) for ( const y of [ fy + 0.022, fy + 0.054 ] ) fk.bolt( V( sx * ( B.railX + B.w / 2 ), y, z ), V( sx, 0, 0 ) );

	}

	for ( const z of Object.values( B.cross ) ) fk.tube( 'frame', V( - xIn, fy + B.h / 2, z ), X, Y, { width: B.h, depth: B.w, length: 2 * xIn } );
	// centre rail (two segments, either side of the mid cross rail)
	{

		const c = B.cross, hw2 = B.w / 2;
		for ( const [ z0, z1 ] of [ [ c.mid + hw2, c.front - hw2 ], [ c.rear + hw2, c.mid - hw2 ] ] ) fk.tube( 'frame', V( 0, fy + B.h / 2, z0 ), Z, X, { width: B.w, depth: B.h, length: z1 - z0 } );

	}

	// =================================================================================
	// top frame (tilted plane)
	// =================================================================================
	const TP = D.top;
	const tl = TP.tilt * D2R;
	const eV = V( 0, Math.sin( tl ), - Math.cos( tl ) ); // in-plane, up the slope (towards the rear)
	const eN = V( 0, Math.cos( tl ), Math.sin( tl ) ); // plane normal (up-forward)
	const O = V( 0, TP.y, TP.z ); // front-low beam centre (x = 0)
	const P = ( v, n = 0, x = 0 ) => O.clone().addScaledVector( eV, v ).addScaledVector( eN, n ).setX( x );
	const toVN = ( p ) => {

		const d = p.clone().sub( O );
		return [ d.dot( eV ), d.dot( eN ) ];

	};

	// rear-high beam spans the full width and ties the two pivot boxes together; the front-low beam
	// is two short pieces, one per box (the centre bay is open at the front)
	fk.tube( 'frame', P( TP.vRear, 0, - TP.halfX ), X, eV, { width: TP.beamV, depth: TP.beamN, length: 2 * TP.halfX } );
	for ( const sx of [ - 1, 1 ] ) fk.endCap( P( TP.vRear, 0, sx * TP.halfX ), V( sx, 0, 0 ), eV, TP.beamV, TP.beamN );
	const boxIn = TP.inner.x - TP.inner.w / 2;
	for ( const sx of [ - 1, 1 ] ) {

		fk.tube( 'frame', P( 0, 0, sx > 0 ? boxIn : - TP.halfX ), X, eV, { width: TP.beamV, depth: TP.beamN, length: TP.halfX - boxIn } );
		fk.endCap( P( 0, 0, sx * TP.halfX ), V( sx, 0, 0 ), eV, TP.beamV, TP.beamN );
		fk.endCap( P( 0, 0, sx * boxIn ), V( - sx, 0, 0 ), eV, TP.beamV, TP.beamN );

	}

	const memberLen = TP.vRear - TP.beamV;
	for ( const sx of [ - 1, 1 ] ) {

		for ( const m of [ TP.side, TP.inner ] ) fk.tube( 'frame', P( TP.beamV / 2, 0, sx * m.x ), eV, X, { width: m.w, depth: TP.beamN, length: memberLen } );
		// bolts on the outer side members (the real box is bolted to the beams)
		for ( const v of [ 0.085, TP.vRear - 0.085 ] ) for ( const n of [ - 0.012, 0.012 ] ) fk.bolt( P( v, n, sx * TP.halfX ), V( sx, 0, 0 ) );

	}

	// =================================================================================
	// side frames: front posts + curved uprights, welds
	// =================================================================================
	const PO = D.post;
	const UP = D.upright;
	const uprightPath = {};
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * PO.x;
		fk.tube( 'frame', V( x, B.top - 0.004, PO.z ), Y, X, { width: PO.w, depth: PO.d, length: TP.y - B.top + 0.004 } );
		fk.weld( 'frame', V( x, B.top - 0.01, PO.z ), Y, X, PO.w, PO.d, railTop );
		const pts = UP.pts.map( ( [ z, y ] ) => V( x, y, z ) );
		const path = fk.member( 'frame', pts, UP.w, UP.d, X, null, railTop, UP.bend );
		uprightPath[ sx ] = path;
		const n = path.length;
		const dirUp = path[ n - 2 ].clone().sub( path[ n - 1 ] ).normalize();
		fk.weld( 'frame', path[ n - 1 ], dirUp, X, UP.w, UP.d, railTop );

	}

	// =================================================================================
	// storage horns (8): 3 on each front post, 1 on each upright foot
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
			const face = sx * ( PO.x + PO.w / 2 );
			const base = V( face, h.y, z );
			const horn = addPlateHorn( storageBin, { base, out: V( sx, 0, 0 ), length: ST.length, sleeveDiameter: ST.sleeveD, collar: ST.collar, cap: ST.cap, flange: ST.flange, side: Y, keys: { sleeve: 'sleeve', collar: 'collar', tip: 'tip', flange: 'plate' } } );
			storageAnchors.push( {
				name: `storage-${sx < 0 ? 'left' : 'right'}-${k + 1}`, kind: 'storage', parent: null,
				start: horn.start.clone(), end: horn.end.clone(), axis: horn.end.clone().sub( horn.start ).normalize(),
				diameter: horn.diameter, sleeveDiameter: horn.sleeveDiameter, length: horn.length, maxPlate: h.maxPlate,
			} );

		} );

	}

	// =================================================================================
	// back pad, spine, rear strut, fixed seat post
	// =================================================================================
	const BK = D.back;
	const lean = BK.lean * D2R;
	const dP = V( 0, Math.cos( lean ), - Math.sin( lean ) ); // up the pad
	const nP = V( 0, Math.sin( lean ), Math.cos( lean ) ); // pad face normal (towards the user)
	const padBottom = V( 0, BK.bottom[ 1 ], BK.bottom[ 0 ] );
	const padGeo = createUpholsteredPadGeometry( { width: BK.w, length: BK.len, thickness: BK.t, crown: 0.006, cornerRadius: 0.05, edgeRadius: 0.024, taper: - 0.04, segments: { side: 0.014 } } );
	// pad local +Z = down the pad (towards the seat), +Y = nP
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
	const spineAt = ( y ) => S0.clone().addScaledVector( dP, ( y - S0.y ) / dP.y );
	{

		// mounting plate behind the board
		const plateC = padC.clone().addScaledVector( nP, - BK.plateT / 2 - 0.0005 );
		fb.add( 'frame', G.createBevelBoxGeometry( { width: 0.16, height: BK.plateT, depth: BK.len - 0.12, radius: 0.002 } ), basis( plateC, X, nP, dP.clone().negate() ) );
		for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 0, 1 ] ) fk.bolt( padC.clone().addScaledVector( nP, - BK.plateT - 0.0005 ).addScaledVector( X, a * 0.06 ).addScaledVector( dP, b * 0.3 ), nP.clone().negate() );
		// spine: from below the rail top up to the pad top
		const s0 = spineAt( B.top - 0.03 );
		const s1 = padBottom.clone().addScaledVector( dP, BK.len - SP.topCut ).addScaledVector( nP, - spineOff );
		fk.member( 'frame', [ s0, s1 ], SP.w, SP.w, X, railTop, null );
		fk.endCap( s1, dP, X, SP.w, SP.w );
		fk.weld( 'frame', spineAt( B.top ), dP, X, SP.w, SP.w, railTop );
		// rear strut: centre rail -> spine underside
		const sc = spineAt( 0 ); void sc;
		const zS = SP.strutZ;
		const yS = S0.y + ( zS - S0.z ) / dP.z * dP.y; // spine axis height at the strut
		const under = { point: S0.clone().addScaledVector( nP, - SP.w / 2 ), normal: nP.clone() };
		fk.member( 'frame', [ V( 0, B.top - 0.02, zS ), V( 0, yS, zS ) ], 2.5 * I, 3 * I, X, railTop, under );
		fk.weld( 'frame', V( 0, B.top, zS ), Y, X, 2.5 * I, 3 * I, railTop );
		fk.weld( 'frame', V( 0, yS - 0.07, zS ), Y, X, 2.5 * I, 3 * I, { point: under.point, normal: nP.clone().negate() } );

	}

	// fixed seat post (grey) on the centre rail, leaning back
	const SE = D.seat;
	const sl = SE.lean * D2R;
	const uS = V( 0, Math.cos( sl ), - Math.sin( sl ) ); // up the post
	const fS = V( 0, Math.sin( sl ), Math.cos( sl ) ); // post front face normal
	const postBase = V( 0, B.top, SE.z );
	const postPt = ( s ) => postBase.clone().addScaledVector( uS, s );
	const sleeveBottom = ( i ) => SE.sleeve.top0 + i * SE.pitch - SE.sleeve.len;
	const holeS = Array.from( { length: SE.positions }, ( _, i ) => sleeveBottom( i ) + SE.sleeve.pin );
	{

		const PS = SE.post;
		fk.member( 'frame', [ postPt( - 0.03 ), postPt( PS.len ) ], PS.w, PS.w, X, railTop, null );
		fk.endCap( postPt( PS.len ), uS, X, PS.w, PS.w );
		fk.weld( 'frame', postPt( 0.004 ), uS, X, PS.w, PS.w, railTop );
		// pop-pin holes (dark plugs flush with the front face; the tube kit only drills straight tubes)
		for ( const s of holeS ) fb.add( 'hw', G.createChamferedCylinderGeometry( { radius: 0.0066, length: 0.0012, chamfer: 0.0002, center: false, segments: 18 } ), alongAxis( postPt( s ).addScaledVector( fS, PS.w / 2 - 0.0009 ), fS ) );

	}

	// =================================================================================
	// arms (shared lever-arm.js) + pivot boxes
	// =================================================================================
	const A = D.arm, PV = P( D.pivot.v );
	const arms = [];
	const bumperMeshes = { left: { start: [], stop: [] }, right: { start: [], stop: [] } };
	for ( const s of [ - 1, 1 ] ) {

		const name = s < 0 ? 'left' : 'right';
		const pivot = V( s * A.x, PV.y, PV.z );
		const F = leverFrame( { pivot, axis: X, ref: V( 0, 0, - 1 ), out: V( s, 0, 0 ) } );
		const tOf = ( ax ) => ax - A.x; // |x| -> t (outboard of the arm plane)
		const ab = new PartBin();
		// hub on the 1.5 in shaft from the inner member; threaded adjuster rod from the side member
		const shaftT0 = tOf( TP.inner.x - TP.inner.w / 2 - 0.012 );
		const hub = addPivotHub( {
			frame: F, fixed: fb, arm: ab, shaft: [ shaftT0, D.hub.half ], hub: [ - D.hub.half, D.hub.half ],
			shaftDiameter: D.shaft.d, hubDiameter: D.hub.d, nipplePhi: A.phi0 + 90,
			keys: { shaft: 'shaft', washer: 'uhmw', hub: 'hub', cap: 'cap', hw: 'hw' },
		} );
		{

			const inFace = V( s * ( TP.inner.x - TP.inner.w / 2 ), PV.y, PV.z );
			fb.add( 'hw', G.createWasherGeometry( { outerDiameter: 2.6 * I, innerDiameter: D.shaft.d + 0.001, thickness: 0.004 } ), onSurface( inFace, V( - s, 0, 0 ) ) );
			fb.add( 'hw', G.createHexNutGeometry( { acrossFlats: 2.25 * I, height: 0.9 * I, boreRadius: D.shaft.d / 2 - 0.001 } ), onSurface( inFace.clone().add( V( - s * 0.004, 0, 0 ) ), V( - s, 0, 0 ), 0.2 ) );
			// adjuster rod: outer face of the side member -> 3 mm short of the hub's domed cap
			const r0 = TP.side.x + TP.side.w / 2 + 0.014, r1 = A.x + D.hub.half + 0.011 + 0.003;
			fb.add( 'shaft', G.createChamferedCylinderGeometry( { radius: D.shaft.rod / 2, length: r0 - r1, chamfer: 0.001, center: false, segments: 24 } ), alongAxis( V( s * r1, PV.y, PV.z ), V( s, 0, 0 ), Y ) );
			for ( const [ ax, dirx ] of [ [ TP.side.x + TP.side.w / 2, s ], [ TP.side.x - TP.side.w / 2, - s ] ] ) {

				const p = V( s * ax, PV.y, PV.z );
				const nn = V( dirx, 0, 0 );
				fb.add( 'hw', G.createWasherGeometry( { outerDiameter: 1.6 * I, innerDiameter: D.shaft.rod + 0.001, thickness: 0.003 } ), onSurface( p, nn ) );
				fb.add( 'hw', G.createHexNutGeometry( { acrossFlats: 1.125 * I, height: 0.65 * I, boreRadius: D.shaft.rod / 2 - 0.0005 } ), onSurface( p.clone().addScaledVector( nn, 0.003 ), nn, 0.4 ) );

			}

		}

		// the curved beam: tail above the hub, straight to the horn, bent down to the grip end
		const Tl = F.point( A.tail, A.phi0 + 180 ), Bp = F.point( A.bendR, A.phi0 ), E = F.point( A.endR, A.endPhi );
		const beam = addMember( ab, 'arm', [ Tl, Bp, E ], { width: A.w, depth: A.d, side: X, bend: A.bend, caps: { start: true, end: true }, capKey: 'cap' } );
		const dE = E.clone().sub( beam[ beam.length - 2 ] ).normalize(); // beam direction at the grip end

		// grip bar: out of the beam's inner face, a short drop, then straight inward; rubber grip
		const GR = D.grip;
		const inw = V( - s, 0, 0 );
		const g0 = E.clone().addScaledVector( dE, - GR.up );
		const g1 = g0.clone().setX( s * ( A.x - GR.out ) );
		const g2 = g1.clone().addScaledVector( dE, GR.drop ).setX( s * ( A.x - GR.out - 0.035 ) );
		const g3 = g2.clone().setX( s * GR.inner );
		addRoundBar( ab, 'arm', [ g0, g1, g2, g3 ], { radius: GR.r, bend: 0.03, caps: { start: false, end: false } } );
		addRoundBar( ab, 'foam', [ g2.clone().setX( s * GR.foamFrom ), g3.clone().addScaledVector( inw, - 0.006 ) ], { radius: GR.foamR, caps: { start: false, end: true }, capKey: 'tip' } );
		// MIG fillet where the grip bar leaves the beam
		ab.add( 'arm', createWeldBeadGeometry( sectionRing( { origin: g1, dir: inw, side: dE, width: 2 * GR.r, depth: 2 * GR.r, radius: GR.r * 0.98, plane: { point: g0.clone().setX( s * ( A.x - A.w / 2 ) ), normal: inw } } ), { radius: 0.0025 } ) );

		// plate horn on the beam's outer face
		const HN = D.horn;
		const horn = addPlateHorn( ab, { base: F.point( HN.r, A.phi0, A.w / 2 ), out: V( s, 0, 0 ), length: HN.length, sleeveDiameter: HN.sleeveD, collar: HN.collar, cap: HN.cap, flange: HN.flange, side: F.dir( A.phi0 ), keys: { sleeve: 'sleeve', collar: 'collar', tip: 'tip', flange: 'arm' } } );

		// start bumper (beam's front face at the start angle) on a hanger web from the front-low beam;
		// stop bumper (beam's top face at full stroke) on a wedge under the rear-high beam
		const BU = D.bumper;
		const bb = new PartBin();
		const bStart = addStopBumper( bb, { frame: F, phi: A.phi0, offset: - A.d / 2, side: 'start', r: BU.start, t: [ - BU.t, BU.t ], thickness: BU.th, backing: BU.back, keys: { bumper: 'bumperStart', plate: 'plate', hw: 'hw' } } );
		const bStop = addStopBumper( bb, { frame: F, phi: A.phi0 + A.range, offset: A.d / 2, side: 'stop', r: BU.stop, t: [ - BU.t, BU.t ], thickness: BU.th, backing: BU.back, keys: { bumper: 'bumperStop', plate: 'plate', hw: 'hw' } } );
		const backCorners = ( bmp, r ) => r.map( ( rr ) => toVN( F.pivot.clone().addScaledVector( F.dir( bmp.phi ), rr ).addScaledVector( bmp.back.normal, Math.abs( bmp.offset ) + BU.th + BU.back - 0.0005 ) ) );
		{

			const [ q0, q1 ] = backCorners( bStart, [ BU.start[ 0 ] - 0.008, BU.start[ 1 ] + 0.008 ] );
			const web = hull2( [ [ 0.03, 0.025 ], [ 0.0, - 0.03 ], q0, q1 ] );
			const th = 0.375 * I;
			fk.plate( 'plate', web, P( 0, 0, s * A.x - th / 2 ), eV, eN, X, th );
			const [ w0, w1 ] = backCorners( bStop, [ BU.stop[ 0 ] - 0.008, BU.stop[ 1 ] + 0.008 ] );
			const vb = TP.vRear, nb = - TP.beamN / 2 + 0.006;
			const wedge = hull2( [ [ Math.min( w0[ 0 ], w1[ 0 ] ) - 0.002, nb ], [ Math.min( vb + TP.beamV / 2 - 0.004, Math.max( w0[ 0 ], w1[ 0 ] ) + 0.002 ), nb ], w0, w1 ] );
			const wt = 2 * BU.t + 0.012;
			fk.plate( 'plate', wedge, P( 0, 0, s * A.x - wt / 2 ), eV, eN, X, wt );

		}

		const bMeshes = binMeshes( bb, `${name} bumpers`, tags );
		for ( const m of bMeshes ) {

			root.add( m );
			if ( /\(bumperStart\)/.test( m.name ) ) bumperMeshes[ name ].start.push( m );
			if ( /\(bumperStop\)/.test( m.name ) ) bumperMeshes[ name ].stop.push( m );

		}

		// the arm group (sits on the pivot, children in pivot-relative coordinates)
		const group = new THREE.Group();
		group.name = `arm-${name}`;
		group.position.copy( pivot );
		for ( const m of binMeshes( ab, `${name} arm`, tags, pivot ) ) group.add( m );
		root.add( group );
		const gripMid = g2.clone().setX( s * ( GR.foamFrom + GR.inner ) / 2 );
		arms.push( {
			name, group, pivot, axis: X.clone(), range: A.range, frame: F, hub, s,
			horns: [ { name: `arm-${name}`, start: horn.start, end: horn.end, diameter: horn.diameter, sleeveDiameter: horn.sleeveDiameter } ],
			gripLocal: gripMid.sub( pivot ),
		} );

	}

	// static frame meshes
	const frame = new THREE.Group();
	frame.name = 'frame';
	for ( const m of fb.meshes( 'frame', tags ) ) frame.add( m );
	for ( const m of storageBin.meshes( 'storage horns', tags ) ) frame.add( m );
	root.add( frame );
	for ( const k of Object.values( hw ) ) k.dispose();

	// =================================================================================
	// seat (black sleeve over the fixed post; moves with the pop-pin position)
	// =================================================================================
	const seatGroup = new THREE.Group();
	seatGroup.name = 'seat';
	root.add( seatGroup );
	const st0 = SE.tilt * D2R;
	const nSeat = V( 0, Math.cos( st0 ), - Math.sin( st0 ) ); // top normal (front end higher)
	const eSeat = V( 0, Math.sin( st0 ), Math.cos( st0 ) ); // along the seat, towards the front
	const Q0 = postPt( SE.sleeve.top0 ); // sleeve top at position 0
	const Uc = Q0.clone().addScaledVector( nSeat, SE.block + 0.006 ); // seat board underside centre
	const seatTop0 = Uc.clone().addScaledVector( nSeat, SE.t + SE.crown );
	const seatTop = ( i ) => seatTop0.y + i * SE.pitch * uS.y;
	{

		const sb = new PartBin();
		const sk = kit( sb, hardwareKit() );
		const sg = createUpholsteredPadGeometry( { width: SE.w, length: SE.len, thickness: SE.t, crown: SE.crown, cornerRadius: 0.07, edgeRadius: 0.024, taper: 0.04, segments: { side: 0.014 } } );
		sg.applyMatrix4( basis( Uc, X, nSeat, eSeat ) );
		// mounting plate under the board, bracket block on the sleeve top
		sb.add( 'frame', G.createBevelBoxGeometry( { width: 0.24, height: 0.006, depth: 0.24, radius: 0.0015 } ), basis( Uc.clone().addScaledVector( nSeat, - 0.0035 ), X, nSeat, eSeat ) );
		sb.add( 'frame', G.createBevelBoxGeometry( { width: 0.09, height: SE.block, depth: 0.11, radius: 0.002 } ), basis( Q0.clone().addScaledVector( nSeat, SE.block / 2 - 0.004 ), X, nSeat, eSeat ) );
		// front lip plate (the grey bracket face with two bolts in the render)
		const lipC = Uc.clone().addScaledVector( eSeat, 0.06 ).addScaledVector( nSeat, - 0.03 );
		sb.add( 'frame', G.createBevelBoxGeometry( { width: 0.2, height: 0.05, depth: 0.006, radius: 0.0015 } ), basis( lipC, X, nSeat, eSeat ) );
		for ( const a of [ - 1, 1 ] ) sk.bolt( lipC.clone().addScaledVector( X, a * 0.07 ).addScaledVector( eSeat, 0.003 ), eSeat.clone() );
		for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 1 ] ) sb.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.5 * I, height: 0.2 * I } ), onSurface( Uc.clone().addScaledVector( nSeat, - 0.0065 ).addScaledVector( X, a * 0.09 ).addScaledVector( eSeat, b * 0.09 ), nSeat.clone().negate() ) );
		// black sleeve (3 in) over the post + UHMW bushing at its mouth
		const SL = SE.sleeve;
		const sBot = sleeveBottom( 0 );
		sk.tube( 'black', postPt( sBot ), uS, X, { width: SL.w, depth: SL.w, length: SL.len } );
		sk.endCap( postPt( sBot + SL.len ), uS, X, SL.w, SL.w );
		const bush = 0.012;
		sb.add( 'uhmw', G.createTubeGeometry( { width: SL.w - 2 * T11 + 0.0002, depth: SL.w - 2 * T11 + 0.0002, length: bush, wall: ( SL.w - 2 * T11 - SE.post.w ) / 2 - 0.0005 } ), alongAxis( postPt( sBot + 0.001 ), uS, X ) );
		// pop-pin on the sleeve front face (engages the post holes)
		const pinAt = postPt( sBot + SL.pin ).addScaledVector( fS, SL.w / 2 );
		sb.add( 'black', G.createChamferedCylinderGeometry( { radius: 0.014, length: 0.012, chamfer: 0.001, center: false, segments: 24 } ), alongAxis( pinAt, fS ) );
		const pinBin = new PartBin();
		addPopPin( pinBin, { at: pinAt.clone().addScaledVector( fS, 0.012 ), dir: fS, keys: { body: 'hw', knob: 'knob' } } );
		for ( const [ k, list ] of pinBin.map ) for ( const g of list ) sb.add( k, g );
		pinBin.map.clear();
		const parts = splitGroups( sg );
		seatGroup.add( finishTag( new THREE.Mesh( parts[ 0 ] ), 'upholstery', { seed: 22 } ), finishTag( new THREE.Mesh( parts[ 1 ] ), 'rubber', { seed: 23, params: { roughness: 0.7 } } ) );
		seatGroup.children[ 0 ].name = 'seat pad (vinyl)';
		seatGroup.children[ 1 ].name = 'seat pad (board)';
		for ( const m of sb.meshes( 'seat', tags ) ) seatGroup.add( m );

	}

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
	root.userData.seatAxis = { base: postBase.clone(), dir: uS.clone(), holes: holeS.slice() };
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

			console.warn( `[iso-shoulder-press] plate loading failed on ${m.name}: ${e.message}` );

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

			console.warn( `[iso-shoulder-press] storage loading failed on ${m.name}: ${e.message}` );

		}

	}

	root.userData.storageLoaded = results.map( ( r ) => ( { mount: r.mount, total: r.total, rejected: r.rejected } ) );

}
