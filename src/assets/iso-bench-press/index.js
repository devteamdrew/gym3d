// Iso-lateral bench press (plate loaded, seated, upright back), in the style of a commercial plate-loaded iso-lateral bench press. Values are tagged SOURCE (published) or ESTIMATED.
//
// Layout (origin floor centre, +Z = front = the way the seated user faces; Y up, metres; +X = "right"
// by this project's convention, i.e. the seated user's LEFT hand):
//   BASE         two 2 x 3.5 in side rails on rubber feet, three floor cross tubes, a seat plate.
//   SIDES        per side, in the plane x = +-20.5 in: a straight rear post leaning forward and a bent
//                "S" upright carrying 3 storage horns; both meet the top cross bar. An inner post
//                (x = +-12 in) drops from the cross bar and bends out onto the side rail.
//   TOP          a 3 x 4 in cross bar at 59.5..62.5 in; per arm two 2 x 4 in "ears" stand on it, turned
//                with the pivot axis, carrying the arm's 1.5 in stub shaft (pivot 67 in up, ESTIMATED).
//   PIVOT AXIS   horizontal, yawed 15 deg in plan (outer end forward): each arm swings in a plane that
//                leans inward going forward, so the handles converge as they press out; the horn lies along the axis, so plates swing in the arm's plane.
//   ARMS         black, per side (shared lever-arm.js): bearing hub, a 3 x 3 in beam forward-down to the
//                Olympic horn, a 2 x 3 in drop member hanging from the beam to the angled foam handle, a
//                diagonal brace, an inner strap from the hub to the beam, a rear stop lug. Built in the
//                START pose (handles at the chest, drop member resting on a rubber bumper on a fixed
//                hanger); the rig turns each arm up to 42 deg (stop lug on a bumper on the cross bar).
//   PADS         seat on a 2 in post in a 2.5 in sleeve (6 pop-pin positions); tall narrow back pad on two
//                cross tubes between the inner posts, leaning back 12 deg.
//
// Live (no rebuild): userData.setArmLeft( u ), setArmRight( u ), setArmsBoth( u ), setSeatHeight( i ),
// setArm( side, u ). userData.state = { left, right: { u, angle, contact }, seatHeight, seatTop }.
// userData.rig = the lever rig. Plate anchors: userData.anchors.plateHorns (arm horns kind 'arm', live,
// parent 'arm-left' | 'arm-right'; storage horns kind 'storage', parent null), anchors['arm-left' |
// 'arm-right'] = the arm groups. Build options `load` (45 lb plates per arm, 0..5 or [left, right]) and
// `storage` (a plate mix on the 6 storage horns), both real iron-plates through _shared/plate-loading.js.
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
/** inches -> metres vector */
const VI = ( x, y, z ) => V( x * I, y * I, z * I );

/** Real-world dimensions. Most are given in INCHES here (converted where used). Tags on each value. */
export const DIM = ( () => {

	const overall = { width: 67 * I, depth: 48 * I, height: 72 * I };
	const floor = { pad: 0.006, plate: 0.375 * I };
	floor.y = floor.pad + floor.plate;
	const base = { x: 20.5, w: 2, h: 3.5, z: 23, foot: { len: 4.5, w: 3.5, z: 21.75 }, cross: [ - 10.5, 1, 13 ], crossH: 3, crossD: 2 };
	base.top = floor.y / I + base.h; // inches
	const pivot = { x: 18, y: 67, z: - 9, yaw: 15 };
	const top = { y: 59.5, h: 3, d: 4, z: - 9.5, half: 24 };
	const ear = { w: 2, d: 4, t: 5, half: 1, top: 71.84, base: { t: 0.375, a: 5.2, b: 6 } };
	const rearPost = { w: 2, d: 3, z0: - 21, z1: - 10 };
	const sUp = { w: 2, d: 3.5, pts: [ [ 8, 0 ], [ - 8.5, 31 ], [ - 9.5, 41 ], [ - 9, 59.5 ] ], bend: 6 };
	const innerPost = { x: 12, z: - 10.5, w: 3, d: 2, knee: 20, bend: 5 };
	const storage = { y: [ 13.5, 28, 43.5 ], length: 0.26, sleeveD: 0.0485, collar: { diameter: 0.105, thickness: 0.012 }, cap: 0.02, flange: { size: 0.09, thickness: 0.375 * I } };
	// arm, in-plane coordinates from the pivot: f = forward along the arm plane, y = up (inches)
	const arm = {
		range: 42, beam: { w: 2.5, d: 3, H: [ 24.1, - 12.6 ], ext: 1.75 },
		drop: { w: 2, d: 3, t: 0.5, top: [ 11.4, - 6.0 ], bottom: [ 15.0, - 35.0 ] },
		brace: { w: 1.5, a: 19.5, y: - 20, t: 0.5 },
		strap: { w: 1, d: 2, pts: [ [ 0, 0, - 2.4 ], [ 3, - 2.6, - 2.4 ], [ 10.5, - 6.0, - 0.6 ] ] },
		lug: { phi: 150, r: [ 1.5, 3.0 ], t: 2.6, w: 1, d: 1.5 },
		grip: { y: - 32.5, dir: [ - 0.75, 0.55, 0.37 ], stem: 1.6, len: 7.0, r: 0.0165, stemR: 0.014 },
	};
	const shaft = { d: 1.5, t0: - 6.3 };
	const hub = { d: 0.1, half: 3.5 };
	const horn = { length: 0.26, sleeveD: 0.0485, collar: { diameter: 0.105, thickness: 0.012 }, cap: 0.02, flange: { size: 0.09, thickness: 0.375 * I } };
	const bumper = { th: 0.022, back: 0.008 };
	const back = { w: 11, len: 27, t: 3.5, tilt: 12, bottomRear: [ 28.5, - 4.4 ], cross: [ 33.5, 46 ] };
	const seat = { w: 16, len: 14, t: 3.5, z: 7, top: 25.7, pitch: 1.25, positions: 6, def: 2, sleeve: { w: 2.5, top: 17, pinY: 15 }, post: { w: 2, len: 13.5 }, plate: { w: 6, len: 15, t: 0.375 } };
	return { overall, floor, base, pivot, top, ear, rearPost, sUp, innerPost, storage, arm, shaft, hub, horn, bumper, back, seat };

} )();

export const DEFAULTS = { armLeft: 0, armRight: 0, armsBoth: 0, seatHeight: DIM.seat.def, load: 0, storage: false, wear: 0.1 };

// plate mix for the storage preview, per side, horns low -> high (6 x 45, 4 x 25, 2 x 10 recommended)
const STORAGE_MIX = [ [ 45, 10 ], [ 25, 25 ], [ 45, 45 ] ];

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

/** Builders bound to one bin (asset space, metres). */
function kit( bin, hw ) {

	return {
		tube( key, start, axis, side, opts ) {

			bin.add( key, G.createTubeGeometry( { wall: T11, ...opts } ), alongAxis( start, axis.clone().normalize(), side ) );

		},
		member( key, points, w, d, side, cutStart, cutEnd ) {

			bin.add( key, createSweptTubeGeometry( { points, width: w, depth: d, side, cutStart, cutEnd } ) );

		},
		/** MIG fillet where a tube (axis dir through origin) meets a plane. */
		weld( key, origin, dir, side, w, d, plane, radius = 0.003 ) {

			bin.add( key, createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius: 2 * T11, plane } ), { radius } ) );

		},
		endCap( at, axis, side, w, d, key = 'cap' ) {

			bin.add( key, G.createEndCapGeometry( { width: w, depth: d, wall: T11, radius: 2 * T11 } ), alongAxis( at, axis, side ) );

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

/** Point (and unit tangent) on a dense polyline where it crosses height y. */
function atHeight( pts, y ) {

	for ( let i = 0; i < pts.length - 1; i ++ ) {

		const a = pts[ i ], b = pts[ i + 1 ];
		if ( ( a.y - y ) * ( b.y - y ) <= 0 && a.y !== b.y ) {

			const k = ( y - a.y ) / ( b.y - a.y );
			return { p: a.clone().lerp( b, k ), t: b.clone().sub( a ).normalize() };

		}

	}

	throw new Error( `iso-bench-press: no point at height ${y}` );

}

// ---------------------------------------------------------------------------------

/**
 * @param {object} [options]
 * @param {number} [options.armLeft=0]     left arm (-X) stroke 0 (start, on its bumper) .. 1 (full press)
 * @param {number} [options.armRight=0]    right arm (+X) stroke 0..1
 * @param {number} [options.armsBoth]      both arms (overrides armLeft / armRight when > 0)
 * @param {number} [options.seatHeight=2]  seat pop-pin position 0 (lowest) .. 5
 * @param {number|number[]} [options.load=0] 45 lb plates per arm (0..5), or [left, right]
 * @param {boolean} [options.storage=false] plates on the 6 storage horns (a 45 / 25 / 10 mix)
 * @param {number} [options.wear=0.1]      powder-coat edge wear 0..1
 * @param {string|object} [options.finish] finish spec (preset name or per-slot patch)
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM;
	const root = new THREE.Group();
	root.name = 'iso-bench-press';
	const hw = hardwareKit();
	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.42, wear: o.wear } } ],
		plate: [ 'frame', { seed: 15, params: { roughness: 0.42, wear: o.wear } } ],
		arm: [ 'arm', { seed: 2, params: { roughness: 0.34, wear: o.wear * 0.7 } } ],
		hub: [ 'arm', { seed: 7, params: { roughness: 0.3, wear: o.wear * 0.5 } } ],
		shaft: [ 'metal', { seed: 3 } ],
		sleeve: [ 'metal', { seed: 5 } ],
		hw: [ 'hardware', { seed: 4 } ],
		rubber: [ 'rubber', { seed: 5 } ],
		bumper: [ 'rubber', { seed: 9, params: { roughness: 0.6 } } ],
		collar: [ 'rubber', { seed: 10, params: { roughness: 0.55 } } ],
		tip: [ 'rubber', { seed: 11, params: { roughness: 0.6 } } ],
		foam: [ 'rubber', { seed: 12, params: { roughness: 0.82 } } ],
		cap: [ 'plastic', { seed: 6, params: { roughness: 0.5 } } ],
		uhmw: [ 'plastic', { seed: 8 } ],
		knob: [ 'plastic', { seed: 13, params: { roughness: 0.4 } } ],
	};

	// =================================================================================
	// static frame
	// =================================================================================
	const fb = new PartBin();
	const fk = kit( fb, hw );
	const B = D.base;
	const fy = D.floor.y;
	const railTop = B.top * I;
	const railTopPl = { point: V( 0, railTop, 0 ), normal: Y.clone().negate() };

	// ---- base: side rails, feet, floor cross tubes, seat plate --------------------------------
	for ( const s of [ - 1, 1 ] ) {

		const x = s * B.x * I;
		fk.tube( 'frame', V( x, fy + B.h * I / 2, - B.z * I ), Z, X, { width: B.w * I, depth: B.h * I, length: 2 * B.z * I } );
		for ( const sz of [ - 1, 1 ] ) {

			fk.endCap( V( x, fy + B.h * I / 2, sz * B.z * I ), V( 0, 0, sz ), X, B.w * I, B.h * I );
			const fz = sz * B.foot.z * I;
			fb.add( 'frame', boxAt( x, D.floor.pad + D.floor.plate / 2, fz, B.foot.w * I, D.floor.plate, B.foot.len * I, 0.0015 ) );
			fb.add( 'rubber', boxAt( x, D.floor.pad / 2, fz, B.foot.w * I + 0.004, D.floor.pad, B.foot.len * I + 0.004, 0.0015 ) );
			// two bolts down through the foot plate, either side of the rail
			for ( const k of [ - 1, 1 ] ) fk.bolt( V( x + k * ( B.w / 2 + 0.45 ) * I, fy, fz ), Y );

		}

	}

	const xIn = ( B.x - B.w / 2 ) * I;
	for ( const z of B.cross ) {

		fk.tube( 'frame', V( - xIn, fy + B.crossH * I / 2, z * I ), X, Y, { width: B.crossH * I, depth: B.crossD * I, length: 2 * xIn } );
		for ( const s of [ - 1, 1 ] ) {

			fk.weld( 'frame', V( s * xIn, fy + B.crossH * I / 2, z * I ), X, Y, B.crossH * I, B.crossD * I, { point: V( s * xIn, 0, 0 ), normal: V( s, 0, 0 ) } );
			fk.bolt( V( s * ( B.x + B.w / 2 ) * I, fy + B.h * I / 2, z * I ), V( s, 0, 0 ) );

		}

	}

	const SE = D.seat;
	const crossTop = fy + B.crossH * I;
	fb.add( 'frame', boxAt( 0, crossTop + SE.plate.t * I / 2, SE.z * I, SE.plate.w * I, SE.plate.t * I, SE.plate.len * I, 0.001 ) );
	for ( const z of [ B.cross[ 1 ], B.cross[ 2 ] ] ) for ( const k of [ - 1, 1 ] ) fk.bolt( V( k * 2 * I, crossTop + SE.plate.t * I, z * I ), Y );

	// ---- top cross bar ---------------------------------------------------------------------------
	const TP = D.top;
	const topBottom = TP.y * I, topTop = ( TP.y + TP.h ) * I;
	fk.tube( 'frame', V( - TP.half * I, ( TP.y + TP.h / 2 ) * I, TP.z * I ), X, Y, { width: TP.h * I, depth: TP.d * I, length: 2 * TP.half * I } );
	for ( const s of [ - 1, 1 ] ) fk.endCap( V( s * TP.half * I, ( TP.y + TP.h / 2 ) * I, TP.z * I ), V( s, 0, 0 ), Y, TP.h * I, TP.d * I );
	const topBotPl = { point: V( 0, topBottom, 0 ), normal: Y.clone() };

	// ---- side frames: rear post, S upright (storage horns), inner post ---------------------------
	const anchorsStorage = [];
	const storageBin = new PartBin();
	for ( const s of [ - 1, 1 ] ) {

		const x = s * B.x * I;
		// rear post: rail top (rear) -> cross bar underside, leaning forward
		{

			const RP = D.rearPost;
			const a = V( x, railTop - 0.5 * I, RP.z0 * I ), b = V( x, topBottom + 0.5 * I, RP.z1 * I );
			fk.member( 'frame', [ a, b ], RP.w * I, RP.d * I, X, railTopPl, topBotPl );
			const d = b.clone().sub( a ).normalize();
			fk.weld( 'frame', a, d, X, RP.w * I, RP.d * I, { point: V( 0, railTop, 0 ), normal: Y } );
			fk.weld( 'frame', b, d, X, RP.w * I, RP.d * I, { point: V( 0, topBottom, 0 ), normal: Y } );

		}

		// S upright
		{

			const SU = D.sUp;
			const corners = SU.pts.map( ( [ z, y ], i ) => V( x, i === 0 ? railTop - 0.5 * I : ( i === SU.pts.length - 1 ? topBottom + 0.5 * I : y * I ), z * I ) );
			const pts = bentPath( corners, SU.bend * I, 12 );
			fk.member( 'frame', pts, SU.w * I, SU.d * I, X, railTopPl, topBotPl );
			const d0 = pts[ 1 ].clone().sub( pts[ 0 ] ).normalize(), d1 = pts[ pts.length - 1 ].clone().sub( pts[ pts.length - 2 ] ).normalize();
			fk.weld( 'frame', pts[ 0 ], d0, X, SU.w * I, SU.d * I, { point: V( 0, railTop, 0 ), normal: Y } );
			fk.weld( 'frame', pts[ pts.length - 1 ], d1, X, SU.w * I, SU.d * I, { point: V( 0, topBottom, 0 ), normal: Y } );
			// storage horns on the outer face, pointing straight out (+-X)
			D.storage.y.forEach( ( yy, k ) => {

				const at = atHeight( pts, yy * I );
				const base = V( s * ( B.x + SU.w / 2 ) * I, at.p.y, at.p.z );
				const ST = D.storage;
				const h = addPlateHorn( storageBin, { base, out: V( s, 0, 0 ), length: ST.length, sleeveDiameter: ST.sleeveD, collar: ST.collar, cap: ST.cap, flange: ST.flange, side: at.t, keys: { sleeve: 'sleeve', collar: 'collar', tip: 'tip', flange: 'plate' } } );
				anchorsStorage.push( {
					name: `storage-${s < 0 ? 'left' : 'right'}-${k + 1}`, kind: 'storage', parent: null,
					start: h.start, end: h.end, axis: h.end.clone().sub( h.start ).normalize(),
					diameter: h.diameter, sleeveDiameter: h.sleeveDiameter, length: h.length,
				} );
				// two bolts through the flange into the upright
				for ( const k2 of [ - 1, 1 ] ) fk.bolt( base.clone().addScaledVector( at.t, k2 * 1.3 * I ).add( V( s * ST.flange.thickness, 0, 0 ) ), V( s, 0, 0 ) );

			} );

		}

		// inner post: cross bar underside -> knee -> bends out onto the side rail
		{

			const IP = D.innerPost;
			const z = IP.z * I;
			const corners = [ V( s * IP.x * I, topBottom + 0.5 * I, z ), V( s * IP.x * I, IP.knee * I, z ), V( x, railTop - 0.5 * I, z ) ];
			const pts = bentPath( corners, IP.bend * I, 12 );
			fk.member( 'frame', pts, IP.w * I, IP.d * I, Z, topBotPl, railTopPl );
			const d0 = pts[ 1 ].clone().sub( pts[ 0 ] ).normalize(), d1 = pts[ pts.length - 1 ].clone().sub( pts[ pts.length - 2 ] ).normalize();
			fk.weld( 'frame', pts[ 0 ], d0, Z, IP.w * I, IP.d * I, { point: V( 0, topBottom, 0 ), normal: Y } );
			fk.weld( 'frame', pts[ pts.length - 1 ], d1, Z, IP.w * I, IP.d * I, { point: V( 0, railTop, 0 ), normal: Y } );

		}

	}

	for ( const m of storageBin.meshes( 'storage horns', tags ) ) root.add( m );

	// ---- back pad: two cross tubes between the inner posts, brackets, mount plate, pad ------------
	const BK = D.back;
	const tilt = BK.tilt * D2R;
	const eLen = V( 0, Math.cos( tilt ), - Math.sin( tilt ) ); // up the pad (top leans back)
	const nP = V( 0, Math.sin( tilt ), Math.cos( tilt ) ); // pad face normal (towards the user)
	const backC = VI( 0, BK.bottomRear[ 0 ], BK.bottomRear[ 1 ] ).addScaledVector( eLen, BK.len * I / 2 ); // board underside centre
	const padGroup = new THREE.Group();
	padGroup.name = 'back-pad';
	{

		const g = createUpholsteredPadGeometry( { width: BK.w * I, length: BK.len * I, thickness: BK.t * I, crown: 0.005, cornerRadius: 0.035, edgeRadius: 0.024, segments: { side: 0.014 } } );
		g.applyMatrix4( basis( backC, X, nP, eLen.clone().negate() ) );
		const parts = splitGroups( g );
		padGroup.add( finishTag( new THREE.Mesh( parts[ 0 ] ), 'upholstery', { seed: 21 } ), finishTag( new THREE.Mesh( parts[ 1 ] ), 'rubber', { seed: 23, params: { roughness: 0.7 } } ) );
		padGroup.children[ 0 ].name = 'back pad (vinyl)';
		padGroup.children[ 1 ].name = 'back pad (board)';
		root.add( padGroup );
		const plT = 0.25 * I;
		const plC = backC.clone().addScaledVector( nP, - plT / 2 - 0.0005 );
		fb.add( 'frame', G.createBevelBoxGeometry( { width: 6 * I, height: plT, depth: 20 * I, radius: 0.0015 } ), basis( plC, X, nP, eLen.clone().negate() ) );
		const back = { point: backC.clone().addScaledVector( nP, - plT - 0.0005 ), normal: nP.clone() };
		for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 1 ] ) fk.bolt( back.point.clone().addScaledVector( X, a * 2 * I ).addScaledVector( eLen, b * 8.5 * I ), nP.clone().negate() );
		const IP = D.innerPost;
		const half = ( IP.x - IP.w / 2 ) * I; // inner faces of the inner posts (w is along Z there; x half-size = d/2)
		const xc = ( IP.x - IP.d / 2 ) * I;
		for ( const yy of BK.cross ) {

			fk.tube( 'frame', V( - xc, yy * I, IP.z * I ), X, Y, { width: 3 * I, depth: 2 * I, length: 2 * xc } );
			// bracket: cross tube front face -> plate back (cut on the plate plane)
			const a = V( 0, yy * I, ( IP.z - 0.5 ) * I ), b = V( 0, yy * I, 0 );
			fk.member( 'frame', [ a, b ], 2 * I, 2 * I, X, null, { point: back.point, normal: nP.clone().negate() } );
			fk.weld( 'frame', V( 0, yy * I, ( IP.z + 1 ) * I ), Z, X, 2 * I, 2 * I, { point: V( 0, 0, ( IP.z + 1 ) * I ), normal: Z } );

		}

		void half;

	}

	// ---- seat sleeve (static) + pop-pin --------------------------------------------------------------
	const SL = SE.sleeve;
	const sleeveBottom = crossTop + SE.plate.t * I;
	fk.tube( 'frame', V( 0, sleeveBottom, SE.z * I ), Y, X, { width: SL.w * I, depth: SL.w * I, length: SL.top * I - sleeveBottom, holes: [ { faces: [ 'front' ], diameter: 0.0135, positions: [ SL.pinY * I - sleeveBottom ] } ] } );
	fb.add( 'uhmw', G.createTubeGeometry( { width: SL.w * I + 0.003, depth: SL.w * I + 0.003, length: 0.012, wall: ( SL.w * I + 0.003 - SE.post.w * I ) / 2 - 0.0005 } ), alongAxis( V( 0, SL.top * I - 0.004, SE.z * I ), Y, X ) );
	fk.weld( 'frame', V( 0, sleeveBottom + 0.05, SE.z * I ), Y, X, SL.w * I, SL.w * I, { point: V( 0, sleeveBottom, 0 ), normal: Y } );
	// gussets either side of the sleeve foot
	for ( const k of [ - 1, 1 ] ) {

		const pts = [ [ 0, 0 ], [ 2.2 * I, 0 ], [ 0, 3.2 * I ] ];
		const sh = new THREE.Shape();
		pts.forEach( ( [ a, b ], i ) => ( i ? sh.lineTo( a, b ) : sh.moveTo( a, b ) ) );
		sh.closePath();
		const g = G.createPlateGeometry( sh, { thickness: 0.25 * I, bevel: 0.0006, bevelSegments: 2 } );
		// plate in the X-Y plane, extruded along Z (centred); x = outward from the sleeve face
		fb.add( 'frame', g, basis( V( k * SL.w * I / 2, sleeveBottom, SE.z * I ), V( k, 0, 0 ), Y, V( 0, 0, k ) ) );

	}

	const pinAt = V( 0, SL.pinY * I, SE.z * I + SL.w * I / 2 );
	fb.add( 'frame', G.createChamferedCylinderGeometry( { radius: 0.014, length: 0.012, chamfer: 0.001, center: false, segments: 24 } ), alongAxis( pinAt, Z ) );
	{

		const pinBin = new PartBin();
		addPopPin( pinBin, { at: pinAt.clone().addScaledVector( Z, 0.012 ), dir: Z, keys: { body: 'hw', knob: 'knob' } } );
		for ( const [ k, list ] of pinBin.map ) for ( const g of list ) fb.add( k, g );
		pinBin.map.clear();

	}

	// =================================================================================
	// arms (shared lever-arm.js)
	// =================================================================================
	const A = D.arm, PV = D.pivot;
	const yaw = PV.yaw * D2R;
	const arms = [];
	const bumperMeshes = { left: { start: [], stop: [] }, right: { start: [], stop: [] } };
	for ( const s of [ - 1, 1 ] ) {

		const name = s < 0 ? 'left' : 'right';
		const pivot = VI( s * PV.x, PV.y, PV.z );
		const out = V( s * Math.cos( yaw ), 0, Math.sin( yaw ) ); // outward along the axis (outer end forward)
		const fwd = V( - s * Math.sin( yaw ), 0, Math.cos( yaw ) ); // forward in the arm plane (leans inward)
		const axis = V( - Math.cos( yaw ), 0, - s * Math.sin( yaw ) ); // + angle = press (fwd turns towards up)
		const F = leverFrame( { pivot, axis, ref: fwd, out } );
		/** arm-plane point: f forward, y up, t outward along the axis (inches) */
		const W = ( f, y, t = 0 ) => pivot.clone().addScaledVector( fwd, f * I ).addScaledVector( Y, y * I ).addScaledVector( out, t * I );
		const inPlane = ( f, y ) => fwd.clone().multiplyScalar( f ).addScaledVector( Y, y ).normalize();

		// ---- ears (fixed): 2 x 4 in tubes turned with the axis, on base plates on the cross bar ----
		const E = D.ear;
		const earFaces = {};
		for ( const k of [ - 1, 1 ] ) {

			const c = W( 0, 0, k * E.t ); // ear centre on the axis
			const yb = topTop + E.base.t * I;
			fb.add( 'frame', G.createBevelBoxGeometry( { width: E.base.a * I, height: E.base.t * I, depth: E.base.b * I, radius: 0.0015 } ), basis( V( c.x, topTop + E.base.t * I / 2, c.z ), out, Y, new THREE.Vector3().crossVectors( out, Y ) ) );
			const len = E.top * I - yb;
			fk.tube( 'frame', V( c.x, yb, c.z ), Y, out, { width: E.w * I, depth: E.d * I, length: len, holes: [ { faces: [ 'right', 'left' ], diameter: D.shaft.d * I + 0.001, positions: [ PV.y * I - yb ] } ] } );
			fk.endCap( V( c.x, E.top * I, c.z ), Y, out, E.w * I, E.d * I );
			fk.weld( 'frame', V( c.x, yb + 0.03, c.z ), Y, out, E.w * I, E.d * I, { point: V( 0, yb, 0 ), normal: Y } );
			// two clamp bolts above the shaft, through both walls
			const oFace = W( 0, 0, k * ( E.t + E.half ) ), iFace = W( 0, 0, k * ( E.t - E.half ) );
			for ( const yy of [ 70.5 ] ) for ( const dd of [ - 1, 1 ] ) {

				const sh = fwd.clone().multiplyScalar( dd * 1.0 * I ).add( V( 0, ( yy - PV.y ) * I, 0 ) );
				const n = out.clone().multiplyScalar( k );
				fk.bolt( oFace.clone().add( sh ), n, iFace.clone().add( sh ) );

			}

			earFaces[ k ] = { outer: oFace, inner: iFace };

		}

		// ---- arm parts ---------------------------------------------------------------------------
		const ab = new PartBin();
		const hub = addPivotHub( {
			frame: F, fixed: fb, arm: ab, shaft: [ D.shaft.t0 * I, D.hub.half * I ], hub: [ - D.hub.half * I, D.hub.half * I ],
			shaftDiameter: D.shaft.d * I, hubDiameter: D.hub.d, nipplePhi: 75,
			keys: { shaft: 'shaft', washer: 'uhmw', hub: 'hub', cap: 'cap', hw: 'hw' },
		} );
		// shaft nut + washer on the inner ear's inboard face; a washer + bolt head on the outer ear
		{

			const inFace = earFaces[ - 1 ].outer; // inner ear (k = -1), its face away from the hub
			const nIn = out.clone().negate();
			fb.add( 'hw', G.createWasherGeometry( { outerDiameter: 2.6 * I, innerDiameter: D.shaft.d * I + 0.001, thickness: 0.004 } ), onSurface( inFace, nIn ) );
			fb.add( 'hw', G.createHexNutGeometry( { acrossFlats: 2.25 * I, height: 0.9 * I, boreRadius: D.shaft.d * I / 2 - 0.001 } ), onSurface( inFace.clone().addScaledVector( nIn, 0.004 ), nIn, 0.2 ) );
			// stub end of the shaft proud of the nut
			fb.add( 'shaft', G.createChamferedCylinderGeometry( { radius: D.shaft.d * I / 2 - 0.0005, length: 0.004 + 0.9 * I + 0.006, chamfer: 0.0015, center: false, segments: 32 } ), alongAxis( inFace, nIn ) );
			const outFace = earFaces[ 1 ].outer;
			fb.add( 'hw', G.createWasherGeometry( { outerDiameter: 2.6 * I, innerDiameter: 0.5 * I, thickness: 0.004 } ), onSurface( outFace, out ) );
			fb.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 1.125 * I, height: 0.45 * I } ), onSurface( outFace.clone().addScaledVector( out, 0.004 ), out, 0.4 ) );

		}

		// beam: hub -> horn, a little past the horn, capped
		const H = A.beam.H;
		const hbDir = inPlane( H[ 0 ], H[ 1 ] );
		const Hp = W( H[ 0 ], H[ 1 ] );
		const Hx = Hp.clone().addScaledVector( hbDir, A.beam.ext * I );
		addMember( ab, 'arm', [ pivot.clone(), Hx ], { width: A.beam.w * I, depth: A.beam.d * I, side: out, caps: { end: true }, capKey: 'cap' } );
		const beamN = new THREE.Vector3().crossVectors( hbDir, axis ).normalize(); // in-plane normal of the beam
		if ( beamN.y < 0 ) beamN.negate(); // points up (top face)
		const yBeam = ( f ) => H[ 1 ] * f / H[ 0 ];
		// drop member: from inside the beam down to the handle, capped at the bottom
		const DR = A.drop;
		const dTop = W( DR.top[ 0 ], DR.top[ 1 ], DR.t ), dBot = W( DR.bottom[ 0 ], DR.bottom[ 1 ], DR.t );
		addMember( ab, 'arm', [ dTop, dBot ], { width: DR.w * I, depth: DR.d * I, side: out, caps: { end: true }, capKey: 'cap' } );
		const dDir = dBot.clone().sub( dTop ).normalize();
		{

			// weld where the drop member leaves the beam's underside
			const fAt = DR.top[ 0 ];
			const pl = { point: W( fAt, yBeam( fAt ) ).addScaledVector( beamN, - A.beam.d * I / 2 ), normal: beamN.clone() };
			ab.add( 'arm', createWeldBeadGeometry( sectionRing( { origin: dTop, dir: dDir, side: out, width: DR.w * I, depth: DR.d * I, radius: 2 * T11, plane: pl } ), { radius: 0.003 } ) );

		}

		const dropAt = ( y ) => DR.top[ 0 ] + ( DR.bottom[ 0 ] - DR.top[ 0 ] ) * ( y - DR.top[ 1 ] ) / ( DR.bottom[ 1 ] - DR.top[ 1 ] );
		// brace: beam -> drop member
		{

			const BR = A.brace;
			const a = W( BR.a, yBeam( BR.a ), BR.t ), b = W( dropAt( BR.y ), BR.y, BR.t );
			addMember( ab, 'arm', [ a, b ], { width: BR.w * I, depth: BR.w * I, side: out } );
			const bd = b.clone().sub( a ).normalize();
			ab.add( 'arm', createWeldBeadGeometry( sectionRing( { origin: a, dir: bd, side: out, width: BR.w * I, depth: BR.w * I, radius: 2 * T11, plane: { point: a.clone().addScaledVector( beamN, - A.beam.d * I / 2 ), normal: beamN } } ), { radius: 0.0026 } ) );
			const dn = new THREE.Vector3().crossVectors( dDir, axis ).normalize();
			if ( dn.dot( fwd ) < 0 ) dn.negate(); // drop member's front face normal
			ab.add( 'arm', createWeldBeadGeometry( sectionRing( { origin: b, dir: bd, side: out, width: BR.w * I, depth: BR.w * I, radius: 2 * T11, plane: { point: b.clone().addScaledVector( dn, DR.d * I / 2 ), normal: dn } } ), { radius: 0.0026 } ) );

		}

		// inner strap: hub -> beam underside
		addMember( ab, 'arm', A.strap.pts.map( ( [ f, y, t ] ) => W( f, y, t ) ), { width: A.strap.w * I, depth: A.strap.d * I, side: out, bend: 0.05 } );
		// rear stop lug on the hub
		const LG = A.lug;
		addMember( ab, 'arm', [ F.point( LG.r[ 0 ] * I, LG.phi, LG.t * I ), F.point( LG.r[ 1 ] * I, LG.phi, LG.t * I ) ], { width: LG.w * I, depth: LG.d * I, side: out, caps: { end: true }, capKey: 'cap' } );

		// handle: steel stem out of the drop member's inner face, then the angled foam grip
		const GR = A.grip;
		const gDir = out.clone().multiplyScalar( GR.dir[ 0 ] ).addScaledVector( Y, GR.dir[ 1 ] ).addScaledVector( fwd, GR.dir[ 2 ] ).normalize();
		const g0 = W( dropAt( GR.y ), GR.y, DR.t - DR.w / 2 );
		addRoundBar( ab, 'arm', [ g0.clone().addScaledVector( gDir, - 0.6 * I ), g0.clone().addScaledVector( gDir, GR.stem * I ) ], { radius: GR.stemR, caps: {} } );
		addRoundBar( ab, 'foam', [ g0.clone().addScaledVector( gDir, GR.stem * I ), g0.clone().addScaledVector( gDir, ( GR.stem + GR.len ) * I ) ], { radius: GR.r, caps: { start: true, end: true }, capKey: 'tip' } );
		ab.add( 'arm', createWeldBeadGeometry( sectionRing( { origin: g0, dir: gDir, side: fwd, width: 2 * GR.stemR, depth: 2 * GR.stemR, radius: GR.stemR * 0.95, plane: { point: g0, normal: out.clone().negate() } } ), { radius: 0.0022 } ) );
		const gripLocal = g0.clone().addScaledVector( gDir, ( GR.stem + GR.len / 2 ) * I ).sub( pivot );

		// plate horn on the beam's outer face at H, along the axis (plates swing in the arm plane)
		const HN = D.horn;
		const horn = addPlateHorn( ab, { base: W( H[ 0 ], H[ 1 ], A.beam.w / 2 ), out, length: HN.length, sleeveDiameter: HN.sleeveD, collar: HN.collar, cap: HN.cap, flange: HN.flange, side: hbDir, keys: { sleeve: 'sleeve', collar: 'collar', tip: 'tip', flange: 'arm' } } );

		// ---- start bumper: drop member's rear face rests on it; on a hanger from the cross bar ----
		const nf = new THREE.Vector3().crossVectors( axis, dDir ).normalize(); // = F.normal( phiFace )
		const pl = F.polar( dDir.clone().add( pivot ) );
		const phiFace = pl.phi;
		const yB = - 25; // bumper centre height on the drop member (in, from the pivot)
		const rearPt = W( dropAt( yB ), yB, DR.t ).addScaledVector( nf, - DR.d * I / 2 );
		const offStart = rearPt.clone().sub( pivot ).dot( F.normal( phiFace ) );
		const rC = rearPt.clone().sub( pivot ).dot( F.dir( phiFace ) );
		const sb = new PartBin();
		const bStart = addStopBumper( sb, { frame: F, phi: phiFace, offset: offStart, side: 'start', r: [ rC - 1.6 * I, rC + 1.6 * I ], t: [ ( DR.t - 0.55 ) * I, ( DR.t + 0.55 ) * I ], thickness: D.bumper.th, backing: D.bumper.back, keys: { bumper: 'bumper', plate: 'plate', hw: 'hw' } } );
		void nf;
		{

			// hanger: 2 x 2 tube from the cross bar's front face, bent, square onto the backing plate
			const bk = bStart.back;
			const E2 = bk.point.clone().addScaledVector( bk.normal, - 0.003 );
			const M = bk.point.clone().addScaledVector( bk.normal, 3.2 * I );
			const A0 = V( M.x, ( TP.y + 1.2 ) * I, ( TP.z + TP.d / 2 - 0.6 ) * I );
			const pts = bentPath( [ A0, M, E2 ], 2.5 * I, 10 );
			fk.member( 'frame', pts, 2 * I, 2 * I, X, null, { point: bk.point, normal: bk.normal.clone().negate() } );
			const d1 = pts[ pts.length - 1 ].clone().sub( pts[ pts.length - 2 ] ).normalize();
			fk.weld( 'frame', bk.point, d1, X, 2 * I, 2 * I, { point: bk.point, normal: bk.normal } );
			const d0 = pts[ 1 ].clone().sub( pts[ 0 ] ).normalize();
			fk.weld( 'frame', pts[ 0 ], d0, X, 2 * I, 2 * I, { point: V( 0, 0, ( TP.z + TP.d / 2 ) * I ), normal: Z } );

		}

		// ---- stop bumper: the rear lug lands on it at full stroke; block on the cross bar ----------
		const tb = new PartBin();
		const bStop = addStopBumper( tb, { frame: F, phi: LG.phi + A.range, offset: LG.d * I / 2, side: 'stop', r: [ 2.1 * I, 2.8 * I ], t: [ ( LG.t - 0.3 ) * I, ( LG.t + 0.3 ) * I ], thickness: D.bumper.th, backing: D.bumper.back, keys: { bumper: 'bumper', plate: 'plate', hw: 'hw' } } );
		{

			const bk = bStop.back.point;
			const h = bk.y - topTop + 0.002;
			fb.add( 'frame', boxAt( bk.x, topTop + h / 2, bk.z, 1.5 * I, h, 1.5 * I, 0.0015 ) );

		}

		for ( const [ bin, at ] of [ [ sb, 'start' ], [ tb, 'stop' ] ] ) {

			for ( const m of binMeshes( bin, `${name} ${at} bumper`, tags ) ) {

				root.add( m );
				if ( /\(bumper\)/.test( m.name ) ) bumperMeshes[ name ][ at ].push( m );

			}

		}

		// the arm group (sits on the pivot, children in pivot-relative coordinates)
		const group = new THREE.Group();
		group.name = `arm-${name}`;
		group.position.copy( pivot );
		for ( const m of binMeshes( ab, `${name} arm`, tags, pivot ) ) group.add( m );
		root.add( group );
		arms.push( {
			name, group, pivot, axis, range: A.range, frame: F, hub, s, out, fwd,
			horns: [ { name: `arm-${name}`, start: horn.start, end: horn.end, diameter: horn.diameter, sleeveDiameter: horn.sleeveDiameter } ],
			gripLocal,
		} );

	}

	// static frame meshes
	const frame = new THREE.Group();
	frame.name = 'frame';
	for ( const m of fb.meshes( 'frame', tags ) ) frame.add( m );
	root.add( frame );
	for ( const k of Object.values( hw ) ) k.dispose();

	// =================================================================================
	// seat (moves with the pop-pin position)
	// =================================================================================
	const seatGroup = new THREE.Group();
	seatGroup.name = 'seat';
	root.add( seatGroup );
	const seatTop = ( i ) => ( SE.top + ( i - SE.def ) * SE.pitch ) * I;
	{

		const sb = new PartBin();
		const hk = hardwareKit();
		const sk = kit( sb, hk );
		const crown = 0.008;
		const sg = createUpholsteredPadGeometry( { width: SE.w * I, length: SE.len * I, thickness: SE.t * I, crown, cornerRadius: 0.05, edgeRadius: 0.026, taper: - 0.06, segments: { side: 0.014 } } );
		const O = V( 0, seatTop( SE.def ) - ( SE.t * I + crown ), SE.z * I );
		sg.translate( O.x, O.y, O.z );
		const plT = 0.006;
		sb.add( 'frame', boxAt( 0, O.y - plT / 2 - 0.0005, SE.z * I, 0.2, plT, 0.24, 0.0015 ) );
		const postTop = O.y - plT - 0.0005 - 1.5 * I;
		const PO = SE.post;
		const postBottom = postTop - PO.len * I;
		const holeY = Array.from( { length: SE.positions }, ( _, i ) => SL.pinY * I - ( postBottom + ( i - SE.def ) * SE.pitch * I ) );
		sk.tube( 'frame', V( 0, postBottom, SE.z * I ), Y, X, { width: PO.w * I, depth: PO.w * I, length: PO.len * I, holes: [ { faces: [ 'front', 'back' ], diameter: 0.0125, positions: holeY } ] } );
		// saddle block: post top -> mounting plate
		sb.add( 'frame', boxAt( 0, postTop + 0.75 * I, SE.z * I, 0.07, 1.5 * I, 0.12, 0.002 ) );
		for ( const a of [ - 1, 1 ] ) for ( const b of [ - 1, 1 ] ) sb.add( 'hw', G.createHexBoltHeadGeometry( { acrossFlats: 0.5 * I, height: 0.2 * I } ), onSurface( V( a * 0.075, O.y - plT - 0.0005, SE.z * I + b * 0.09 ), Y.clone().negate() ) );
		const parts = splitGroups( sg );
		seatGroup.add( finishTag( new THREE.Mesh( parts[ 0 ] ), 'upholstery', { seed: 22 } ), finishTag( new THREE.Mesh( parts[ 1 ] ), 'rubber', { seed: 23, params: { roughness: 0.7 } } ) );
		seatGroup.children[ 0 ].name = 'seat pad (vinyl)';
		seatGroup.children[ 1 ].name = 'seat pad (board)';
		for ( const m of sb.meshes( 'seat', tags ) ) seatGroup.add( m );
		for ( const k of Object.values( hk ) ) k.dispose();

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
	const anchors = { plateHorns: [ ...rig.anchors, ...anchorsStorage ], 'arm-left': arms[ 0 ].group, 'arm-right': arms[ 1 ].group };
	root.userData.anchors = anchors;

	const st = { seat: THREE.MathUtils.clamp( Math.round( Number( o.seatHeight ) ), 0, SE.positions - 1 ) };
	if ( ! Number.isFinite( st.seat ) ) st.seat = SE.def;
	const report = () => {

		const r = rig.state;
		root.userData.state = { left: { ...r.left }, right: { ...r.right }, seatHeight: st.seat, seatTop: seatTop( st.seat ) };
		return root.userData.state;

	};

	const clampU = ( u ) => THREE.MathUtils.clamp( Number( u ) || 0, 0, 1 );
	const setSeat = ( i ) => {

		st.seat = THREE.MathUtils.clamp( Math.round( Number( i ) || 0 ), 0, SE.positions - 1 );
		seatGroup.position.y = seatTop( st.seat ) - seatTop( SE.def );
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
	root.userData.arms = arms.map( ( a ) => ( { name: a.name, group: a.group, pivot: a.pivot, axis: a.axis, frame: a.frame, hub: a.hub, gripLocal: a.gripLocal, out: a.out, fwd: a.fwd } ) );
	root.userData.parts = { frame, seat: seatGroup, backPad: padGroup, arms: Object.fromEntries( arms.map( ( a ) => [ a.name, a.group ] ) ) };
	root.userData.bumpers = bumperMeshes;
	root.userData.dims = D;
	root.userData.options = { ...o };
	root.userData.plateMounts = () => [ ...armMounts( root, rig ), ...hornMounts( root ).filter( ( m ) => m.kind === 'storage' ) ];

	// Plates carry their own finish (iron-plates' own initFinish); the host's initFinish skips nested
	// finished groups and makes them follow house presets (CONVENTIONS.md "Nested finishes").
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

		const n = THREE.MathUtils.clamp( Math.round( Number( per[ i ] ) || 0 ), 0, 5 );
		if ( ! n ) return;
		try {

			results.push( loadPlates( m, Array( n ).fill( 45 ), { units: 'lb', overflow: 'report' } ) );

		} catch ( e ) {

			console.warn( `[iso-bench-press] plate loading failed on ${m.name}: ${e.message}` );

		}

	} );
	root.userData.loaded = results.map( ( r ) => ( { mount: r.mount, total: r.total, rejected: r.rejected } ) );

}

function loadStorage( root ) {

	const mounts = hornMounts( root ).filter( ( m ) => m.kind === 'storage' );
	const results = [];
	for ( const m of mounts ) {

		const k = Number( m.name.slice( - 1 ) ) - 1;
		try {

			results.push( loadPlates( m, STORAGE_MIX[ k ], { units: 'lb', overflow: 'report' } ) );

		} catch ( e ) {

			console.warn( `[iso-bench-press] storage loading failed on ${m.name}: ${e.message}` );

		}

	}

	root.userData.storageLoaded = results.map( ( r ) => ( { mount: r.mount, total: r.total, rejected: r.rejected } ) );

}
