// 45 degree linear leg press (plate loaded), in the style of a commercial plate-loaded linear leg press. Values are tagged SOURCE (published) or ESTIMATED.
//
// Layout (origin floor centre, +Z = the seat end / front, Y up, metres; the right side is +X):
//   BASE          two 2x3 side floor beams (x = +-0.30) from the rail feet back to the rear feet,
//                 front + rear floor cross tubes, a 2x4 front beam forward to the front crossbar
//                 (feet at every corner: 3/8" foot plates on rubber pads).
//   RAIL BED      two 2x4 tubes rising at 45 deg from the front floor beams to the top of the machine
//                 (the rear-most and highest point). Rail-local frame (shared linear carriage):
//                 u along the rail, n the rail normal, origin on the shaft axes' centre line.
//   REAR A-FRAME  a 2x4 pillar per side (5.6 deg forward lean) from the floor beam up under the bed,
//                 gusset plates both faces, bolted; 2x3 diagonal brace; 2 storage horns per pillar.
//   GUIDANCE      two 1-1/4" case-hardened shafts on the beds in end-support blocks, rubber end-stop
//                 bumpers on split collars (shared linear-carriage.js).
//   SLED          side rails on four 2-1/2" self-aligning linear bearing housings, a rubber-coated
//                 textured footplate with a notched lower edge, stiffeners, 4 plate horns on two
//                 cross tubes, a UHMW striker pad (bottom stop) and two catch lugs (top rest).
//   CATCHES       (ESTIMATED, no public drawing) one release rod per side on bushings along the
//                 bed's outer face: a U handle with a foam grip at the seat end, a pawl at the top
//                 rest. Handles rotated in toward the hips = pawls up under the sled's catch lugs
//                 (locked); rotated away from the hips (65 deg) = pawls swing clear (released).
//   BOTTOM STOP   4-position pivoting post with a round-nosed rubber block between two zinc pivot
//                 plates on a cross member, pin + knob (shared addAdjustableStop).
//   SEAT          seat pad on a 12 deg seat rail over a post; back pad on a hinged back rail held by
//                 a strut whose foot sits in one of two notches of a floor bracket (cam lever).
//
// Live (no rebuild): root.userData.setSledTravel( t ), setHandles( 'locked'|'released' ),
// setBottomStop( i ), setBackPad( i ). root.userData.state = { t, u, contact, locked, ... }.
// root.userData.rig is the shared carriage rig. Plate anchors: root.userData.anchors.plateHorns. Finishes: frame / upholstery / metal / hardware / rubber / plastic / grip.
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createUpholsteredPadGeometry } from '../_shared/upholstered-pad.js';
import { createSweptTubeGeometry, bentPath, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import { CableMesh } from '../_shared/cable-system.js';
import {
	railFrame, PartBin, addGuideShaft, addBearingHousing, addShaftStop, addAdjustableStop,
	createCarriageRig, cylY, ringY, boxAt, capScrewHead,
} from '../_shared/linear-carriage.js';
import meta from './meta.json';

const I = G.INCH;
const T11 = G.GAUGE[ 11 ];
const D2R = Math.PI / 180;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );

/** Real-world dimensions (metres). SOURCE / ESTIMATED tags on each value. */
export const DIM = ( () => {

	const c = Math.SQRT1_2;
	const overall = { length: 95 * I, width: 65 * I, height: 57 * I };
	const floor = { pad: 0.006, plate: 0.375 * I };
	floor.y = floor.pad + floor.plate; // underside of every floor tube
	const beam = { x: 0.30, w: 2 * I, h: 3 * I, z0: - 1.17, z1: 0.26 };
	beam.top = floor.y + beam.h;
	const rail = { angle: 45, origin: [ 0, 0.20, 0.1767 ] };
	const shaft = { x: 0.30, d: 1.25 * I, u0: 0.20, u1: 1.57, mount: { length: 0.04, width: 0.056, above: 0.03 } };
	const bed = { w: 2 * I, d: 4 * I, top: - 0.045 };
	bed.n = bed.top - bed.d / 2;
	bed.bottom = bed.top - bed.d;
	// upper end: the end cap's outer face corner on the bed top = the published 57 in height
	bed.capT = 0.004;
	bed.u1 = ( overall.height - rail.origin[ 1 ] ) / c - bed.top - bed.capT;
	// lower end sits on the floor beam: plane y = beam.top -> rail-local u + n = k
	bed.footK = ( beam.top - rail.origin[ 1 ] ) / c;
	// sled travel (carriage u = rail-local u of the footplate face)
	const sled = { rest: 0.86, upperEnd: 0.88, lowerEnd: 0.34, stops: [ 0.36, 0.405, 0.45, 0.495 ] };
	sled.travel = sled.rest - sled.stops[ 0 ];
	const housing = { od: 2.5 * I, len: 0.09, uc: [ 0.03, 0.55 ], seal: 0.006 };
	const side = { w: 2 * I, h: 3 * I, n0: 0.042, u0: - 0.10, u1: 0.61 };
	// footplate width: the lower (horn A) plates hang across the footplate plane, so the footplate stops
	// inside the horn collar faces (as on the real machine, plates load flush beside its edges)
	const foot = { w: 0.64, n0: 0.13, n1: 0.80, t: 0.016, r: 0.035, notch: { bottom: 0.32, top: 0.19, depth: 0.06 } };
	const upright = { s: 2 * I, n1: 0.77 };
	// horn collar face at x 0.335 (tube end 0.327 + 8 mm collar), tip at 0.80 (+ cap = the published
	// 65 in width): 465 mm usable = 10 x 45 lb rubber plates (46 mm) per horn, the published figure
	const horn = { n: 0.26, uA: 0.016 + 2 * I + 1 * I, uB: 0.58, tubeX: 0.327, collar: 0.008, collarD: 0.105, od: 0.0485, end: 0.80, cap: 0.0255 };
	const lowerX = { u0: - 0.10, w: 2 * I }; // sled lower cross tube (front face = u0)
	const striker = { t: 0.012, n: [ 0.082, 0.116 ], x: 0.04 }; // kept above the stop post's reach at the deepest (backward-tilted) position
	const lug = { u0: - 0.10, len: 0.04, x: [ 0.3254, 0.375 ], fingerX: 0.345, fingerN: 0.005 };
	// catch rods / handles / pawls (rail-local, right side; left mirrored)
	const rod = { x: 0.36, n: - 0.03, r: 0.5 * I, u0: - 0.08, u1: 0.815 };
	const pawl = { top: sled.rest + lug.u0, t: 0.012, L: 0.07, w: 0.025, hub: 0.022 };
	const handle = { u0: 0.0, u1: 0.13, R: 0.15, bar: 0.375 * I, grip: [ 0.025, 0.105 ], gripR: 0.016, inward: 15, release: 65 };
	const supports = [ - 0.05, 0.172, 0.787 ];
	// bottom stop (pivot under the striker path; positions solved from the stop list)
	const stop = { u: 0.29, n: - 0.045, L: 0.15, noseR: 1 * I, crossN: - 0.10, crossTop: - 0.075 };
	const strikeU = lowerX.u0 - striker.t; // sled-local u of the striker face
	stop.angles = sled.stops.map( ( uF ) => Math.asin( ( uF + strikeU - stop.noseR - stop.u ) / stop.L ) / D2R );
	// rear A-frame (world)
	const pillar = { zFoot: - 1.09, zTop: - 0.985, w: 2 * I, d: 4 * I };
	const storage = { y: [ 0.30, 0.82 ], collar: 0.343, end: 0.68, cap: 0.02 };
	// seat (world)
	const seat = { tilt: 12, post: [ 0.38, 0.36 ], H: 0.56, w: 0.30, len: 0.32, s: - 0.02, t: 0.075 };
	const back = { angles: [ 28, 40 ], s0: 0.08, len: 0.60, w: 0.30, t: 0.075, strutS: 0.40, strutY: - 0.05, strutL: 0.42 };
	const front = { w: 2 * I, h: 4 * I, zCross: [ 1.2065 - 2 * I, 1.2065 ], crossHalf: 0.24 };
	return { c, overall, floor, beam, rail, shaft, bed, sled, housing, side, foot, upright, horn, lowerX, striker, lug, rod, pawl, handle, supports, stop, strikeU, pillar, storage, seat, back, front };

} )();

export const DEFAULTS = { sledTravel: 0, handles: 'locked', bottomStop: 0, backPad: 0, wear: 0.1 };

// ---------------------------------------------------------------------------------
// helpers (any frame: give vectors in the frame the bin lives in)

const basis = ( o, u, v, n ) => new THREE.Matrix4().makeBasis( u, v, n ).setPosition( o );

function alongAxis( origin, axis, side ) {

	const yv = axis.clone().normalize();
	const xv = side.clone().addScaledVector( yv, - side.dot( yv ) ).normalize();
	const zv = new THREE.Vector3().crossVectors( xv, yv );
	return basis( origin, xv, yv, zv );

}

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
		lockWasher: ring( 0.87 * I, 0.53 * I, 0.125 * I ),
		flatWasher: ring( 1.06 * I, 0.53 * I, 0.1 * I ),
		nut: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.4375 * I } ),
		stub: G.createChamferedCylinderGeometry( { radius: 0.245 * I, length: 0.3 * I, chamfer: 0.03 * I, center: false, segments: 14 } ),
		smallHead: G.createHexBoltHeadGeometry( { acrossFlats: 0.5 * I, height: 0.22 * I } ),
		smallWasher: ring( 0.75 * I, 0.34 * I, 0.08 * I ),
	};

}

/** Split an indexed geometry with groups into one geometry per group (attributes shared). */
function splitGroups( geo ) {

	return geo.groups.map( ( g ) => {

		const part = new THREE.BufferGeometry();
		for ( const [ k, a ] of Object.entries( geo.attributes ) ) part.setAttribute( k, a );
		part.setIndex( new THREE.BufferAttribute( geo.index.array.slice( g.start, g.start + g.count ), 1 ) );
		return part;

	} );

}

/** Round bar swept along a polyline (static), via the cable mesh writer. */
function roundBar( points, radius, radial = 20 ) {

	const cm = new CableMesh( { radius, radialSegments: radial, rings: points.length } );
	cm.setPolyline( points );
	const g = cm.geometry ?? cm.mesh.geometry;
	for ( const k of [ 'cableST', 'cableT' ] ) if ( g.attributes[ k ] ) g.deleteAttribute( k );
	return g;

}

/**
 * Builders bound to one bin (a PartBin in some frame): tubes, swept members, welds, caps,
 * plates, bolts.
 */
function kit( bin, hw ) {

	const k = {
		/** createTubeGeometry from `start` along `axis` for `length`, width along `side`. */
		tube( key, start, axis, side, opts ) {

			bin.add( key, G.createTubeGeometry( { wall: T11, ...opts } ), alongAxis( start, axis.clone().normalize(), side ) );

		},
		/** Straight / bent swept member with optional cut planes and caps. */
		member( key, points, w, d, side, cutStart, cutEnd, caps = {} ) {

			bin.add( key, createSweptTubeGeometry( { points, width: w, depth: d, side, cutStart, cutEnd, capStart: caps.start, capEnd: caps.end } ) );

		},
		weld( origin, dir, side, w, d, plane, r = 0.0032 ) {

			bin.add( 'frame', createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius: 2 * T11, plane } ), { radius: r } ) );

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
		/** Hex bolt head + lock washer on a surface; optional washer + nut + stub on the far face. */
		bolt( p, n, far, small = false ) {

			const lw = small ? 0.08 * I : 0.125 * I;
			bin.add( 'hw', ( small ? hw.smallWasher : hw.lockWasher ).clone(), onSurface( p, n ) );
			bin.add( 'hw', ( small ? hw.smallHead : hw.head ).clone(), onSurface( p.clone().addScaledVector( n, lw ), n, 0.3 ) );
			if ( far ) {

				const fn = n.clone().negate();
				bin.add( 'hw', hw.flatWasher.clone(), onSurface( far, fn ) );
				bin.add( 'hw', hw.nut.clone(), onSurface( far.clone().addScaledVector( fn, 0.1 * I ), fn, 0.5 ) );
				bin.add( 'hw', hw.stub.clone(), onSurface( far.clone().addScaledVector( fn, 0.1 * I + 0.4375 * I - 0.02 * I ), fn ) );

			}

		},
	};
	return k;

}

// ---------------------------------------------------------------------------------

/**
 * @param {object} [options]
 * @param {number} [options.sledTravel=0]   0 = top rest (on the catches) .. 1 = deepest (bottom stop 0)
 * @param {'locked'|'released'} [options.handles='locked'] release handles / catches
 * @param {number} [options.bottomStop=0]   bottom stop position 0 (deepest) .. 3 (shallowest)
 * @param {number} [options.backPad=0]      back pad position 0 (28 deg) | 1 (40 deg)
 * @param {number} [options.wear=0.1]       powder-coat edge wear 0..1
 * @param {string|object} [options.finish]  finish spec (preset name or per-slot patch)
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM;
	const c = D.c;
	const root = new THREE.Group();
	root.name = 'leg-press-45';
	const RF = railFrame( { angle: D.rail.angle, origin: V( ...D.rail.origin ), rise: - 1 } );
	/** rail-local -> asset space */
	const R = ( x, u, n ) => RF.point( x, u, n );
	const UH = RF.u, NH = RF.n;

	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.42, wear: o.wear } } ],
		housing: [ 'frame', { seed: 7, params: { roughness: 0.36, wear: o.wear * 0.6 } } ],
		shaft: [ 'metal', { seed: 3 } ],
		metal: [ 'metal', { seed: 5 } ],
		hw: [ 'hardware', { seed: 4 } ],
		plate: [ 'hardware', { seed: 6 } ],
		rubber: [ 'rubber', { seed: 5 } ],
		seal: [ 'rubber', { seed: 8, params: { roughness: 0.55 } } ],
		bumper: [ 'rubber', { seed: 9 } ],
		cap: [ 'plastic', { seed: 6, params: { roughness: 0.5 } } ],
		uhmw: [ 'plastic', { seed: 8 } ],
		grip: [ 'grip', { seed: 9, params: { fuzz: 0.2, speckle: 0.75, grit: 1.8, gritScale: 700, wear: 0.25 } } ],
		tread: [ 'rubber', { seed: 11, params: { roughness: 0.75 } } ],
		foam: [ 'rubber', { seed: 12, params: { roughness: 0.8 } } ],
		// stop arm
		post: [ 'frame', { seed: 2, params: { roughness: 0.42, wear: o.wear } } ],
		pin: [ 'hardware', { seed: 4 } ],
		knob: [ 'plastic', { seed: 13, params: { roughness: 0.4 } } ],
		block: [ 'rubber', { seed: 14, params: { roughness: 0.6 } } ],
	};
	const hw = hardwareKit();

	// =================================================================================
	// rail-local static parts: beds, shafts, stops, cross members, rod supports
	// =================================================================================
	const rail = RF.group( 'rail' );
	root.add( rail );
	const rb = new PartBin();
	const rk = kit( rb, hw );
	const B = D.bed, S = D.shaft;
	const footPlane = { point: V( 0, D.bed.footK, 0 ), normal: V( 0, 1, 1 ).normalize() }; // y = beam top
	const shafts = [];
	for ( const s of [ - 1, 1 ] ) {

		const x = s * D.shaft.x;
		// bed: 2x4 swept from below the floor plane up to u1, lower end cut onto the floor beam
		rk.member( 'frame', [ V( x, - 0.4, B.n ), V( x, B.u1, B.n ) ], B.w, B.d, X, footPlane, null );
		rk.endCap( V( x, B.u1, B.n ), Y, X, B.w, B.d );
		rk.weld( V( x, 0, B.n ), Y, X, B.w, B.d, footPlane );
		// shaft + supports
		const sh = addGuideShaft( rb, { x, n: 0, u0: S.u0, u1: S.u1, diameter: S.d, mount: { ...S.mount, base: B.top }, keys: { shaft: 'shaft', mount: 'frame', hw: 'hw' } } );
		shafts.push( sh );
		// end stops (contact faces = the housing seal faces at the end positions)
		const lowFace = D.sled.lowerEnd + D.housing.uc[ 0 ] - D.housing.len / 2 - D.housing.seal;
		const upFace = D.sled.upperEnd + D.housing.uc[ 1 ] + D.housing.len / 2 + D.housing.seal;
		addShaftStop( rb, { x, n: 0, shaftDiameter: S.d, face: lowFace, side: 'lower', keys: { bumper: 'bumper', hw: 'hw' } } );
		addShaftStop( rb, { x, n: 0, shaftDiameter: S.d, face: upFace, side: 'upper', keys: { bumper: 'bumper', hw: 'hw' } } );
		sh.lowFace = lowFace;
		sh.upFace = upFace;
		// bolts through the bed side faces at the shaft supports and along the bed (bolt-together look)
		for ( const u of [ S.u0 + 0.02, S.u1 - 0.02 ] ) rk.bolt( V( x + s * B.w / 2, u, B.n + 0.02 ), V( s, 0, 0 ), V( x - s * B.w / 2, u, B.n + 0.02 ), true );

	}

	// cross members between the beds (inner faces): lower tie, bottom-stop member, top tie
	const inner = D.shaft.x - B.w / 2;
	for ( const [ u, n, name ] of [ [ 0.05, B.n, 'lower' ], [ D.stop.u, D.stop.crossN, 'stop' ], [ 1.72, B.n, 'top' ] ] ) {

		rk.tube( 'frame', V( - inner, u, n ), X, Y, { width: 3 * I, depth: 2 * I, length: 2 * inner } );
		for ( const s of [ - 1, 1 ] ) rk.weld( V( s * inner, u, n ), X, Y, 3 * I, 2 * I, { point: V( s * inner, 0, 0 ), normal: X } );
		if ( name === 'stop' ) {

			// non-slip treads either side of the stop bracket
			for ( const s of [ - 1, 1 ] ) rb.add( 'tread', boxAt( s * 0.155, u, D.stop.crossTop + 0.0015, 0.2, 3 * I - 0.008, 0.003, 0.0012 ) );

		}

	}

	// bottom stop (shared adjustable stop)
	const stopRig = addAdjustableStop( rb, {
		pivot: [ D.stop.u, D.stop.n ], length: D.stop.L, positions: D.stop.angles,
		block: { width: 0.05, depth: 2 * D.stop.noseR, back: 1 * I }, plates: { base: D.stop.crossTop },
		holeRadius: 0.06, tags, keys: { plate: 'plate', hw: 'hw' },
	} );
	rail.add( stopRig.arm );

	// catch-rod supports: plates with UHMW bushings, welded to the bed's outer face
	const R_ = D.rod;
	for ( const s of [ - 1, 1 ] ) {

		for ( const u of D.supports ) {

			const xo = s * ( D.shaft.x + B.w / 2 );
			// top inner corner stepped down to clear the bearing housings (OD 2.5 in) riding past
			const pts = [ [ 0, - 0.058 ], [ s * ( 0.384 - 0.3254 ), - 0.058 ], [ s * ( 0.384 - 0.3254 ), - 0.0095 ], [ s * ( 0.343 - 0.3254 ), - 0.0095 ], [ s * ( 0.335 - 0.3254 ), - 0.027 ], [ 0, - 0.027 ] ];
			const sh = new THREE.Shape();
			const P = s > 0 ? pts : pts.map( ( [ a, b ] ) => [ a, b ] ).reverse();
			P.forEach( ( [ a, b ], i ) => ( i ? sh.lineTo( a, b ) : sh.moveTo( a, b ) ) );
			sh.closePath();
			sh.holes.push( G.circlePath( 0.0165, s * R_.x - xo, R_.n ) );
			const g = G.createPlateGeometry( sh, { thickness: 0.0125, bevel: 0.0007, bevelSegments: 2, curveSegments: 20 } );
			// shape (x, n) -> rail-local (X, Z); thickness along u
			g.applyMatrix4( new THREE.Matrix4().makeBasis( X, Z, Y.clone().negate() ) );
			rb.add( 'frame', g.translate( xo, u, 0 ) );
			rb.add( 'uhmw', ringY( 0.0165, R_.r + 0.0003, 0.0165, { seg: 28 } ), new THREE.Matrix4().makeTranslation( s * R_.x, u - 0.00825, R_.n ) );

		}

	}

	for ( const m of rb.meshes( 'rail', tags ) ) rail.add( m );

	// =================================================================================
	// sled (moves along rail-local +Y)
	// =================================================================================
	const sled = new THREE.Group();
	sled.name = 'sled';
	rail.add( sled );
	const sb = new PartBin();
	const sk = kit( sb, hw );
	const SD = D.side, H = D.housing, F = D.foot, HN = D.horn;
	const sideNc = SD.n0 + SD.h / 2;
	const bearings = [];
	for ( const s of [ - 1, 1 ] ) {

		const x = s * D.shaft.x;
		// side rail 2x3 (2" across, 3" along n)
		sk.tube( 'frame', V( x, SD.u0, sideNc ), Y, X, { width: SD.w, depth: SD.h, length: SD.u1 - SD.u0 } );
		sk.endCap( V( x, SD.u0, sideNc ), Y.clone().negate(), X, SD.w, SD.h );
		sk.endCap( V( x, SD.u1, sideNc ), Y, X, SD.w, SD.h );
		for ( const uc of H.uc ) {

			const h = addBearingHousing( sb, { x, n: 0, uc, shaftDiameter: D.shaft.d, outerDiameter: H.od, length: H.len, seal: { length: H.seal }, saddle: { top: SD.n0, width: 0.044 }, nippleSide: s, keys: { housing: 'housing', seal: 'seal', hw: 'hw', saddle: 'frame' } } );
			const mark = new THREE.Object3D();
			mark.name = `bearing ${s < 0 ? 'L' : 'R'}${uc < 0.3 ? 'lower' : 'upper'}`;
			mark.position.set( x, uc, 0 );
			sled.add( mark );
			bearings.push( { name: mark.name, housing: mark, halfLength: H.len / 2 + H.seal, x } );
			// two bolts down through the side rail into the saddle
			for ( const du of [ - 0.022, 0.022 ] ) sk.bolt( V( x, uc + du, SD.n0 + SD.h ), Z, null, true );
			void h;

		}

		// footplate upright (2x2) welded on the side rail, footplate bolted to its front face
		const ua = 0.016 + D.upright.s / 2;
		sk.tube( 'frame', V( x, ua, SD.n0 + SD.h ), Z, X, { width: D.upright.s, depth: D.upright.s, length: D.upright.n1 - SD.n0 - SD.h } );
		sk.endCap( V( x, ua, D.upright.n1 ), Z, X, D.upright.s, D.upright.s );
		sk.weld( V( x, ua, SD.n0 + SD.h ), Z, X, D.upright.s, D.upright.s, { point: V( 0, 0, SD.n0 + SD.h ), normal: Z } );
		// horn B post (2x2) from the side rail up to the horn tube
		sk.tube( 'frame', V( x, HN.uB, SD.n0 + SD.h ), Z, X, { width: 2 * I, depth: 2 * I, length: HN.n - 1.5 * I - SD.n0 - SD.h } );
		sk.weld( V( x, HN.uB, SD.n0 + SD.h ), Z, X, 2 * I, 2 * I, { point: V( 0, 0, SD.n0 + SD.h ), normal: Z } );
		// diagonal brace (2x2): upright top rear face -> horn B tube top
		const a = V( x, 0.016 + D.upright.s, D.upright.n1 - 0.045 ), b = V( x, HN.uB - 0.045, HN.n + 1.5 * I );
		const dir = b.clone().sub( a ).normalize();
		sk.member( 'frame', [ a.clone().addScaledVector( dir, - 0.06 ), b.clone().addScaledVector( dir, 0.06 ) ], 2 * I, 2 * I, X,
			{ point: V( 0, 0.016 + D.upright.s, 0 ), normal: Y }, { point: V( 0, 0, HN.n + 1.5 * I ), normal: Z } );
		// catch lug: block on the side rail's outer face + a finger hanging down outboard of the bearings
		const L = D.lug;
		sb.add( 'frame', boxAt( s * ( L.x[ 0 ] + L.x[ 1 ] ) / 2, L.u0 + L.len / 2, ( SD.n0 + 0.075 ) / 2, L.x[ 1 ] - L.x[ 0 ], L.len, 0.075 - SD.n0, 0.0015 ) );
		sb.add( 'frame', boxAt( s * ( L.fingerX + L.x[ 1 ] ) / 2, L.u0 + L.len / 2, ( L.fingerN + SD.n0 + 0.004 ) / 2, L.x[ 1 ] - L.fingerX, L.len, SD.n0 + 0.004 - L.fingerN, 0.0015 ) );
		sk.bolt( V( s * L.x[ 1 ], L.u0 + L.len / 2, ( SD.n0 + 0.075 ) / 2 ), V( s, 0, 0 ), null, true );

	}

	// sled cross tubes: lower (front, carries the striker), horn A (behind the uprights), horn B,
	// footplate stiffeners (mid, top) between the uprights
	const innerS = D.shaft.x - SD.w / 2;
	sk.tube( 'frame', V( - innerS, D.lowerX.u0 + D.lowerX.w / 2, sideNc ), X, Y, { width: D.lowerX.w, depth: SD.h, length: 2 * innerS } );
	for ( const [ u ] of [ [ HN.uA ], [ HN.uB ] ] ) {

		sk.tube( 'frame', V( - HN.tubeX, u, HN.n ), X, Y, { width: 2 * I, depth: 3 * I, length: 2 * HN.tubeX } );

	}

	for ( const n of [ 0.46, 0.745 ] ) sk.tube( 'frame', V( - ( D.shaft.x - D.upright.s / 2 ), 0.016 + D.upright.s / 2, n ), X, Y, { width: 2 * I, depth: 2 * I, length: 2 * ( D.shaft.x - D.upright.s / 2 ) } );
	// striker pad (UHMW) on the lower cross tube's front face
	const ST = D.striker;
	sb.add( 'uhmw', boxAt( 0, D.lowerX.u0 - ST.t / 2, ( ST.n[ 0 ] + ST.n[ 1 ] ) / 2, 2 * ST.x, ST.t, ST.n[ 1 ] - ST.n[ 0 ], 0.0015 ) );
	// footplate: rubber-coated textured plate, rounded corners, notched lower edge (sled-local u 0..t)
	{

		const hw2 = F.w / 2, nb = F.notch;
		const outline = [];
		const rr = F.r;
		const corner = ( cx, cy, a0 ) => {

			for ( let i = 0; i <= 6; i ++ ) {

				const a = ( a0 + ( 90 * i ) / 6 ) * D2R;
				outline.push( [ cx + rr * Math.cos( a ), cy + rr * Math.sin( a ) ] );

			}

		};

		// counter-clockwise in (x, n): bottom edge with the notch, right side, top, left side
		outline.push( [ - nb.bottom / 2, F.n0 ], [ - nb.top / 2, F.n0 + nb.depth ], [ nb.top / 2, F.n0 + nb.depth ], [ nb.bottom / 2, F.n0 ] );
		corner( hw2 - rr, F.n0 + rr, - 90 );
		corner( hw2 - rr, F.n1 - rr, 0 );
		corner( - hw2 + rr, F.n1 - rr, 90 );
		corner( - hw2 + rr, F.n0 + rr, 180 );
		const shape = new THREE.Shape();
		outline.forEach( ( [ a, b ], i ) => ( i ? shape.lineTo( a, b ) : shape.moveTo( a, b ) ) );
		shape.closePath();
		const g = G.createPlateGeometry( shape, { thickness: F.t, bevel: 0.004, bevelSegments: 3, curveSegments: 8, creaseAngle: 50 } );
		// shape (x, n) -> (X, Z), thickness along -u... plate centred: put it at u = t/2
		g.applyMatrix4( new THREE.Matrix4().makeBasis( X, Z, Y.clone().negate() ) );
		sb.add( 'grip', g.translate( 0, F.t / 2, 0 ) );

	}

	// plate horns: welded collar disc + chrome sleeve + rubber end cap, both sides of each horn tube
	const hornLocal = [];
	for ( const [ u, tag ] of [ [ HN.uA, 'A' ], [ HN.uB, 'B' ] ] ) {

		for ( const s of [ - 1, 1 ] ) {

			const axis = V( s, 0, 0 );
			const x0 = s * HN.tubeX;
			sb.add( 'frame', ringY( HN.collarD / 2, 0.02, HN.collar, { seg: 48, chamfer: 0.0012 } ), alongAxis( V( x0, u, HN.n ), axis, Y ) );
			const xs = HN.tubeX + HN.collar;
			sb.add( 'metal', cylY( HN.od / 2, HN.end - xs + 0.004, { seg: 40, chamfer: 0.0015 } ), alongAxis( V( s * ( xs - 0.002 ), u, HN.n ), axis, Y ) );
			// rubber end cap: domed, a touch wider than the sleeve
			const capP = [ [ 0.0001, 0 ], [ HN.od / 2 + 0.0015, 0 ], [ HN.od / 2 + 0.0025, 0.004 ], [ HN.od / 2 + 0.0022, HN.cap - 0.012 ], [ HN.od / 2 - 0.006, HN.cap - 0.002 ], [ 0.0001, HN.cap ] ];
			sb.add( 'rubber', G.revolveProfile( capP, { segments: 40, creaseAngle: 40 } ), alongAxis( V( s * HN.end, u, HN.n ), axis, Y ) );
			hornLocal.push( { name: `sled-${tag === 'A' ? ( s < 0 ? 1 : 2 ) : ( s < 0 ? 3 : 4 )}`, start: V( s * xs, u, HN.n ), end: V( s * HN.end, u, HN.n ) } );

		}

	}

	hornLocal.sort( ( a, b ) => a.name.localeCompare( b.name ) );
	for ( const m of sb.meshes( 'sled', tags ) ) sled.add( m );

	// =================================================================================
	// release handles + catch pawls (one rotating group per side, axis = the rod)
	// =================================================================================
	const HD = D.handle, PW = D.pawl;
	const handles = [];
	for ( const s of [ - 1, 1 ] ) {

		const grp = new THREE.Group();
		grp.name = `release-${s < 0 ? 'left' : 'right'}`;
		grp.position.set( s * R_.x, 0, R_.n );
		rail.add( grp );
		const hb = new PartBin();
		// rod
		hb.add( 'metal', cylY( R_.r, R_.u1 - R_.u0, { seg: 28, chamfer: 0.0015 } ), new THREE.Matrix4().makeTranslation( 0, R_.u0, 0 ) );
		// U handle in the plane of the rod and its radial direction (tilted in toward the hips)
		const rad = V( - s * Math.sin( HD.inward * D2R ), 0, Math.cos( HD.inward * D2R ) );
		const corners = [ V( 0, HD.u0, 0 ).addScaledVector( rad, 0.004 ), V( 0, HD.u0, 0 ).addScaledVector( rad, HD.R ), V( 0, HD.u1, 0 ).addScaledVector( rad, HD.R ), V( 0, HD.u1, 0 ).addScaledVector( rad, 0.004 ) ];
		hb.add( 'metal', roundBar( bentPath( corners, 0.03, 8 ), HD.bar / 2, 18 ) );
		for ( const u of [ HD.u0, HD.u1 ] ) hb.add( 'metal', ringY( 0.0175, R_.r, 0.024, { seg: 28 } ), new THREE.Matrix4().makeTranslation( 0, u - 0.012, 0 ) );
		// foam grip on the grip bar
		const gp = V( 0, HD.grip[ 0 ], 0 ).addScaledVector( rad, HD.R );
		const gripProf = [ [ HD.bar / 2 + 0.0002, 0 ], [ HD.gripR - 0.003, 0 ], [ HD.gripR, 0.004 ], [ HD.gripR, HD.grip[ 1 ] - HD.grip[ 0 ] - 0.004 ], [ HD.gripR - 0.003, HD.grip[ 1 ] - HD.grip[ 0 ] ], [ HD.bar / 2 + 0.0002, HD.grip[ 1 ] - HD.grip[ 0 ] ] ];
		hb.add( 'foam', G.revolveProfile( gripProf, { segments: 28, closed: true, creaseAngle: 40 } ), new THREE.Matrix4().makeTranslation( gp.x, gp.y, gp.z ) );
		// pawl: zinc plate keyed on the rod at the top rest, pointing straight up (+n) when locked
		const ps = new THREE.Shape();
		const hr = PW.hub, w2 = PW.w / 2, yj = Math.sqrt( hr * hr - w2 * w2 );
		ps.moveTo( w2, yj );
		ps.lineTo( w2, PW.L - w2 );
		ps.absarc( 0, PW.L - w2, w2, 0, Math.PI, false );
		ps.lineTo( - w2, yj );
		ps.absarc( 0, 0, hr, Math.atan2( yj, - w2 ), Math.atan2( yj, w2 ) + 2 * Math.PI, false );
		ps.closePath();
		ps.holes.push( G.circlePath( R_.r + 0.0001, 0, 0 ) );
		const pg = G.createPlateGeometry( ps, { thickness: PW.t, bevel: 0.0008, bevelSegments: 2, curveSegments: 16 } );
		pg.applyMatrix4( new THREE.Matrix4().makeBasis( X, Z, Y.clone().negate() ) );
		hb.add( 'plate', pg.translate( 0, PW.top - PW.t / 2, 0 ) );
		// set-screw collar under the pawl
		hb.add( 'plate', ringY( 0.02, R_.r, 0.016, { seg: 28 } ), new THREE.Matrix4().makeTranslation( 0, PW.top - PW.t - 0.016, 0 ) );
		hb.add( 'hw', capScrewHead( 0.25 * I ).rotateZ( Math.PI / 2 ).translate( - 0.02, PW.top - PW.t - 0.008, 0 ) );
		for ( const m of hb.meshes( grp.name, tags ) ) grp.add( m );
		handles.push( { grp, s } );

	}

	// =================================================================================
	// static frame (asset space)
	// =================================================================================
	const fb = new PartBin();
	const fk = kit( fb, hw );
	const BM = D.beam, FL = D.floor;
	const beamNc = FL.y + BM.h / 2;
	const footPlate = ( cx, cz, w, d ) => {

		const shape = G.roundedRectShape( w, d, 0.008, 6 );
		for ( const [ hx, hz ] of [ [ 0, - d / 2 + 0.022 ], [ 0, d / 2 - 0.022 ] ] ) shape.holes.push( G.circlePath( 0.0085, hx, hz ) );
		const g = G.createPlateGeometry( shape, { thickness: FL.plate, bevel: 0.0012, bevelSegments: 2, curveSegments: 12 } );
		g.rotateX( Math.PI / 2 );
		fb.add( 'frame', g, new THREE.Matrix4().makeTranslation( cx, FL.pad + FL.plate / 2, cz ) );
		fb.add( 'rubber', boxAt( cx, FL.pad / 2, cz, w - 0.006, FL.pad, d - 0.006, 0.0025 ) );
		// anchor bolts through the plate
		for ( const dz of [ - d / 2 + 0.022, d / 2 - 0.022 ] ) fb.add( 'hw', hw.smallHead.clone(), onSurface( V( cx, FL.pad + FL.plate, cz + dz ), Y, 0.2 ) );

	};

	for ( const s of [ - 1, 1 ] ) {

		const x = s * BM.x;
		// side floor beam
		fk.tube( 'frame', V( x, beamNc, BM.z0 ), Z, X, { width: BM.w, depth: BM.h, length: BM.z1 - BM.z0 } );
		fk.endCap( V( x, beamNc, BM.z0 ), Z.clone().negate(), X, BM.w, BM.h );
		fk.endCap( V( x, beamNc, BM.z1 ), Z, X, BM.w, BM.h );
		footPlate( x, BM.z1 - 0.07, 0.11, 0.15 );
		footPlate( x, BM.z0 + 0.07, 0.11, 0.15 );

		// rear pillar 2x4: floor beam -> bed underside
		const PL = D.pillar;
		const yTopBed = ( z ) => ( D.rail.origin[ 1 ] + D.rail.origin[ 2 ] + 2 * c * B.bottom ) - z; // bed bottom face line (y + z = k)
		const p0 = V( x, BM.top, PL.zFoot ), p1 = V( x, yTopBed( PL.zTop ), PL.zTop );
		const pdir = p1.clone().sub( p0 ).normalize();
		const bedBottomPlane = { point: R( 0, 1, B.bottom ), normal: NH.clone() };
		fk.member( 'frame', [ p0.clone().addScaledVector( pdir, - 0.05 ), p1.clone().addScaledVector( pdir, 0.08 ) ], PL.w, PL.d, X, { point: V( 0, BM.top, 0 ), normal: Y }, bedBottomPlane );
		fk.weld( p0, pdir, X, PL.w, PL.d, { point: V( 0, BM.top, 0 ), normal: Y } );
		// pillar front face (for the diagonal + horns)
		const pf = V( 0, - pdir.z, pdir.y ).normalize(); // perpendicular in the side plane, towards +z
		const pillarAt = ( y ) => p0.clone().addScaledVector( pdir, ( y - BM.top ) / pdir.y );

		// gussets (both faces) at the pillar/bed joint, bolted
		const uJ = RF.toLocal( p1 ).y;
		const gPts = [
			R( 0, uJ + 0.17, B.n + 0.012 ), R( 0, uJ - 0.21, B.n + 0.012 ),
			pillarAt( p1.y - 0.25 ).addScaledVector( pf, PL.d / 2 ), pillarAt( p1.y - 0.25 ).addScaledVector( pf, - PL.d / 2 ),
		].map( ( p ) => [ p.z, p.y ] );
		for ( const face of [ - 1, 1 ] ) {

			const xf = x + face * PL.w / 2;
			fk.plate( 'frame', gPts, V( xf, 0, 0 ), Z, Y, V( face, 0, 0 ), 0.1875 * I, [], 0.0009 );

		}

		const tg = 0.1875 * I;
		for ( const p of [ R( 0, uJ + 0.10, B.n - 0.01 ), R( 0, uJ - 0.13, B.n - 0.01 ), pillarAt( p1.y - 0.17 ), pillarAt( p1.y - 0.07 ) ] ) {

			fk.bolt( V( x + s * ( PL.w / 2 + tg ), p.y, p.z ), V( s, 0, 0 ), V( x - s * ( PL.w / 2 + tg ), p.y, p.z ) );

		}

		// diagonal 2x3: floor beam -> pillar front face
		const yD = 0.60;
		const qa = V( x, BM.top, - 0.42 ), qb = pillarAt( yD ).addScaledVector( pf, PL.d / 2 );
		const qd = qb.clone().sub( qa ).normalize();
		fk.member( 'frame', [ qa.clone().addScaledVector( qd, - 0.06 ), qb.clone().addScaledVector( qd, 0.06 ) ], 2 * I, 3 * I, X,
			{ point: V( 0, BM.top, 0 ), normal: Y }, { point: qb, normal: pf } );
		fk.weld( qa, qd, X, 2 * I, 3 * I, { point: V( 0, BM.top, 0 ), normal: Y } );
		fk.weld( qb, qd, X, 2 * I, 3 * I, { point: qb, normal: pf } );

		// storage horns on the pillar's outer face
		for ( const y of D.storage.y ) {

			const pc = pillarAt( y );
			const xo = s * ( BM.x + PL.w / 2 );
			const axis = V( s, 0, 0 );
			fb.add( 'frame', ringY( 0.032, 0.001, D.storage.collar - ( BM.x + PL.w / 2 ) - 0.008, { seg: 32 } ), alongAxis( V( xo, pc.y, pc.z ), axis, Y ) );
			const xc = D.storage.collar - 0.008;
			fb.add( 'frame', ringY( 0.0525, 0.02, 0.008, { seg: 48, chamfer: 0.0012 } ), alongAxis( V( s * xc, pc.y, pc.z ), axis, Y ) );
			fb.add( 'metal', cylY( D.horn.od / 2, D.storage.end - D.storage.collar + 0.004, { seg: 40, chamfer: 0.0015 } ), alongAxis( V( s * ( D.storage.collar - 0.002 ), pc.y, pc.z ), axis, Y ) );
			const capP = [ [ 0.0001, 0 ], [ D.horn.od / 2 + 0.0015, 0 ], [ D.horn.od / 2 + 0.0025, 0.004 ], [ D.horn.od / 2 + 0.0022, D.storage.cap - 0.01 ], [ D.horn.od / 2 - 0.006, D.storage.cap - 0.002 ], [ 0.0001, D.storage.cap ] ];
			fb.add( 'rubber', G.revolveProfile( capP, { segments: 40, creaseAngle: 40 } ), alongAxis( V( s * D.storage.end, pc.y, pc.z ), axis, Y ) );

		}

		// mid cross tube between the pillars (2x3, at the diagonal joint height)
		if ( s > 0 ) {

			const pc = pillarAt( yD + 0.02 );
			fk.tube( 'frame', V( - ( BM.x - PL.w / 2 ), pc.y, pc.z ), X, Y, { width: 3 * I, depth: 2 * I, length: 2 * ( BM.x - PL.w / 2 ) } );

		}

	}

	// floor cross tubes (front 2x4 at the rail feet, rear 2x3) between the side beams' inner faces
	const innerB = BM.x - BM.w / 2;
	fk.tube( 'frame', V( - innerB, FL.y + 2 * I, 0.24 ), X, Z, { width: 2 * I, depth: 4 * I, length: 2 * innerB } );
	fk.tube( 'frame', V( - innerB, beamNc, BM.z0 + 0.04 ), X, Z, { width: 2 * I, depth: 3 * I, length: 2 * innerB } );
	// front beam 2x4 on edge -> front crossbar 2x4 with feet
	const FR = D.front;
	const zFb0 = 0.24 + 1 * I, zFb1 = FR.zCross[ 0 ];
	fk.tube( 'frame', V( 0, FL.y + FR.h / 2, zFb0 ), Z, X, { width: FR.w, depth: FR.h, length: zFb1 - zFb0 } );
	fk.tube( 'frame', V( - FR.crossHalf, FL.y + FR.h / 2, ( FR.zCross[ 0 ] + FR.zCross[ 1 ] ) / 2 ), X, Z, { width: 2 * I, depth: FR.h, length: 2 * FR.crossHalf } );
	for ( const s of [ - 1, 1 ] ) {

		fk.endCap( V( s * FR.crossHalf, FL.y + FR.h / 2, ( FR.zCross[ 0 ] + FR.zCross[ 1 ] ) / 2 ), V( s, 0, 0 ), Z, 2 * I, FR.h );
		footPlate( s * ( FR.crossHalf - 0.06 ), ( FR.zCross[ 0 ] + FR.zCross[ 1 ] ) / 2 - 0.02, 0.10, 0.09 );

	}

	const beamTopF = FL.y + FR.h;

	// ---- seat: post, tilted seat rail, clevis + hinge for the back pad --------------------
	const SE = D.seat;
	const tilt = SE.tilt * D2R;
	const dS = V( 0, - Math.sin( tilt ), Math.cos( tilt ) ); // along the seat rail, towards the front
	const eS = V( 0, Math.cos( tilt ), Math.sin( tilt ) ); // seat rail normal (up)
	const S0 = V( 0, SE.post[ 1 ], SE.post[ 0 ] );
	const sAt = ( s, e = 0 ) => S0.clone().addScaledVector( dS, s ).addScaledVector( eS, e );
	const sH = ( SE.H - SE.post[ 0 ] ) / Math.cos( tilt );
	const Hp = sAt( sH );
	fk.member( 'frame', [ sAt( - 0.19 ), sAt( sH - 0.04 ) ], 3 * I, 2 * I, X, null, null, { start: true, end: true } );
	// post (2x3) from the front beam to the rail underside
	const railBottom = { point: sAt( 0, - 1 * I ), normal: eS.clone().negate() };
	fk.member( 'frame', [ V( 0, beamTopF, SE.post[ 0 ] ), V( 0, SE.post[ 1 ], SE.post[ 0 ] ) ], 2 * I, 3 * I, X, { point: V( 0, beamTopF, 0 ), normal: Y }, railBottom );
	fk.weld( V( 0, beamTopF, SE.post[ 0 ] ), Y, X, 2 * I, 3 * I, { point: V( 0, beamTopF, 0 ), normal: Y } );
	fk.weld( V( 0, beamTopF, SE.post[ 0 ] ), Y, X, 2 * I, 3 * I, railBottom );
	// gussets post/rail (both sides)
	for ( const sx of [ - 1, 1 ] ) {

		const a = sAt( - 0.09, - 1 * I ), b = sAt( 0.09, - 1 * I ), cc = V( 0, SE.post[ 1 ] - 0.13, SE.post[ 0 ] );
		fk.plate( 'frame', [ [ a.z, a.y ], [ b.z, b.y ], [ cc.z + 1.5 * I, cc.y ], [ cc.z - 1.5 * I, cc.y ] ], V( sx * 1 * I, 0, 0 ), Z, Y, V( sx, 0, 0 ), 0.1875 * I );

	}

	// clevis plates on the seat rail end, around the hinge
	for ( const sx of [ - 1, 1 ] ) {

		const pts = [];
		const a0 = sAt( sH - 0.12, - 0.02 ), a1 = sAt( sH - 0.12, 0.02 );
		pts.push( [ a0.z, a0.y ] );
		for ( let i = 0; i <= 12; i ++ ) {

			const t = ( - 100 + ( 200 * i ) / 12 ) * D2R;
			const p = Hp.clone().addScaledVector( dS, 0.03 * Math.cos( t ) ).addScaledVector( eS, 0.03 * Math.sin( t ) );
			pts.push( [ p.z, p.y ] );

		}

		pts.push( [ a1.z, a1.y ] );
		fk.plate( 'frame', pts, V( sx * 1.5 * I, 0, 0 ), Z, Y, V( sx, 0, 0 ), 0.1875 * I, [ [ Hp.z, Hp.y, 0.0066 ] ] );

	}

	fk.bolt( sAt( sH - 0.08 ).add( V( 1.5 * I + 0.1875 * I, 0, 0 ) ), X, sAt( sH - 0.08 ).add( V( - ( 1.5 * I + 0.1875 * I ), 0, 0 ) ), true );

	fk.bolt( Hp.clone().add( V( 1.5 * I + 0.1875 * I, 0, 0 ) ), X, Hp.clone().add( V( - ( 1.5 * I + 0.1875 * I ), 0, 0 ) ) );

	// seat pad (static) on a mounting plate
	const padMesh = ( geo, name, seed ) => {

		const [ shellGeo, boardGeo ] = splitGroups( geo );
		const g = new THREE.Group();
		g.name = name;
		g.add( finishTag( new THREE.Mesh( shellGeo ), 'upholstery', { seed } ), finishTag( new THREE.Mesh( boardGeo ), 'rubber', { seed: 23, params: { roughness: 0.7 } } ) );
		g.children[ 0 ].name = `${name} (vinyl)`;
		g.children[ 1 ].name = `${name} (board)`;
		g.traverse( ( m ) => {

			if ( m.isMesh ) m.castShadow = m.receiveShadow = true;

		} );
		return g;

	};

	{

		fb.add( 'frame', boxAt( 0, 0, 0, 0.16, 0.006, 0.28, 0.001 ), basis( sAt( SE.s, 1 * I + 0.003 ), X, eS, dS ) );
		const g = createUpholsteredPadGeometry( { width: SE.w, length: SE.len, thickness: SE.t, crown: 0.0035, cornerRadius: 0.035, edgeRadius: 0.02, segments: { side: 0.016 } } );
		const m = padMesh( g, 'seat-pad', 22 );
		m.applyMatrix4( basis( sAt( SE.s, 1 * I + 0.006 ), X, eS, dS ) );
		root.add( m );

	}

	// ---- strut floor bracket + cam lever on the front beam ----------------------------------
	const BK = D.back;
	const backAngles = BK.angles.map( ( a ) => a * D2R );
	const hingeOf = ( a ) => {

		// strut top pivot (back-pad local (0, strutY, strutS)) in asset space for back angle a
		const ca = Math.cos( a ), sa = Math.sin( a );
		return V( 0, Hp.y + BK.strutS * sa + BK.strutY * ca, Hp.z + BK.strutS * ca - BK.strutY * sa );

	};

	const yF = beamTopF + 0.035;
	const feet = backAngles.map( ( a ) => {

		const S1 = hingeOf( a );
		const dy = S1.y - yF;
		return V( 0, yF, S1.z - Math.sqrt( BK.strutL * BK.strutL - dy * dy ) );

	} );
	{

		// bracket side plates with two notches for the strut's foot pin
		const z0 = feet[ 0 ].z - 0.06, z1 = feet[ 1 ].z + 0.06;
		for ( const sx of [ - 1, 1 ] ) {

			const pts = [ [ z0, beamTopF ], [ z1, beamTopF ], [ z1, yF + 0.012 ] ];
			for ( let k = feet.length - 1; k >= 0; k -- ) {

				const fz = feet[ k ].z;
				pts.push( [ fz + 0.011, yF + 0.012 ], [ fz + 0.0085, yF ] );
				for ( let i = 1; i < 8; i ++ ) {

					const t = ( - ( 180 * i ) / 8 ) * D2R;
					pts.push( [ fz + 0.0085 * Math.cos( t ), yF + 0.0085 * Math.sin( t ) ] );

				}

				pts.push( [ fz - 0.0085, yF ], [ fz - 0.011, yF + 0.012 ] );

			}

			pts.push( [ z0, yF + 0.012 ] );
			fk.plate( 'frame', pts, V( sx * 0.034, 0, 0 ), Z, Y, V( sx, 0, 0 ), 0.25 * I );

		}

		for ( const z of [ z0 + 0.02, z1 - 0.02 ] ) fk.bolt( V( 0.034 + 0.25 * I, beamTopF + 0.012, z ), X, V( - 0.034 - 0.25 * I, beamTopF + 0.012, z ), true );
		// cam lever: pivot boss on the +X plate, bent round bar out and up, black grip
		const lp = V( 0.034 + 0.25 * I, yF + 0.004, ( feet[ 0 ].z + feet[ 1 ].z ) / 2 );
		fb.add( 'frame', ringY( 0.014, 0.004, 0.02, { seg: 24 } ), alongAxis( lp, X, Y ) );
		const lv = [ lp.clone().add( V( 0.012, 0, 0 ) ), lp.clone().add( V( 0.06, 0.005, 0 ) ), lp.clone().add( V( 0.16, 0.06, 0.03 ) ), lp.clone().add( V( 0.22, 0.13, 0.05 ) ) ];
		fb.add( 'metal', roundBar( bentPath( lv, 0.04, 8 ), 0.0095, 16 ) );
		const ld = lv[ 3 ].clone().sub( lv[ 2 ] ).normalize();
		const gripProf = [ [ 0.0097, 0 ], [ 0.0135, 0 ], [ 0.0155, 0.004 ], [ 0.0155, 0.07 ], [ 0.012, 0.078 ], [ 0.0001, 0.08 ] ];
		fb.add( 'foam', G.revolveProfile( gripProf, { segments: 24, creaseAngle: 40 } ), alongAxis( lv[ 3 ].clone().addScaledVector( ld, - 0.05 ), ld, Y ) );

	}

	for ( const m of fb.meshes( 'frame', tags ) ) root.add( m );

	// =================================================================================
	// back pad (hinged group) + strut
	// =================================================================================
	const backGrp = new THREE.Group();
	backGrp.name = 'back-pad';
	backGrp.position.copy( Hp );
	root.add( backGrp );
	{

		const bb = new PartBin();
		const bk = kit( bb, hw );
		// pivot boss + 2x2 back rail along local +Z
		bb.add( 'frame', ringY( 0.02, 0.0068, 3 * I - 0.004, { seg: 32 } ), alongAxis( V( - ( 3 * I - 0.004 ) / 2, 0, 0 ), X, Y ) );
		bk.member( 'frame', [ V( 0, 0, 0.015 ), V( 0, 0, BK.s0 + BK.len - 0.02 ) ], 2 * I, 2 * I, X, null, null, { start: false, end: true } );
		// pad mounting plate + bolts
		bb.add( 'frame', boxAt( 0, 1 * I + 0.003, BK.s0 + BK.len / 2, 0.16, 0.006, BK.len - 0.06 ), null );
		// strut tabs
		for ( const sx of [ - 1, 1 ] ) {

			const pts = [ [ BK.strutS - 0.035, - 1 * I ], [ BK.strutS + 0.035, - 1 * I ], [ BK.strutS + 0.02, BK.strutY - 0.012 ], [ BK.strutS - 0.02, BK.strutY - 0.012 ] ];
			// outline in (z, y)
			bk.plate( 'frame', pts.map( ( [ zz, yy ] ) => [ zz, yy ] ), V( sx * 1 * I, 0, 0 ), Z, Y, V( sx, 0, 0 ), 0.1875 * I, [ [ BK.strutS, BK.strutY, 0.0066 ] ] );

		}

		bk.bolt( V( 1 * I + 0.1875 * I, BK.strutY, BK.strutS ), X, V( - 1 * I - 0.1875 * I, BK.strutY, BK.strutS ), true );
		for ( const m of bb.meshes( 'back-pad', tags ) ) backGrp.add( m );
		const g = createUpholsteredPadGeometry( { width: BK.w, length: BK.len, thickness: BK.t, crown: 0.004, cornerRadius: 0.04, edgeRadius: 0.02, segments: { side: 0.016 } } );
		const m = padMesh( g, 'back-pad', 21 );
		m.position.set( 0, 1 * I + 0.006, BK.s0 + BK.len / 2 );
		backGrp.add( m );

	}

	const strut = new THREE.Group();
	strut.name = 'back-strut';
	root.add( strut );
	{

		const tb = new PartBin();
		const tk = kit( tb, hw );
		tk.tube( 'frame', V( 0, 0.016, 0 ), Y, X, { width: 1.5 * I, depth: 1.5 * I, length: BK.strutL - 0.032 } );
		tb.add( 'frame', ringY( 0.017, 0.0068, 2 * I - 0.004, { seg: 28 } ), alongAxis( V( - ( 2 * I - 0.004 ) / 2, BK.strutL, 0 ), X, Y ) );
		// foot: cross pin through a boss
		tb.add( 'frame', ringY( 0.016, 0.006, 1.5 * I + 0.006, { seg: 28 } ), alongAxis( V( - ( 1.5 * I + 0.006 ) / 2, 0, 0 ), X, Y ) );
		tb.add( 'hw', cylY( 0.0075, 0.076, { seg: 20, chamfer: 0.0012 } ), alongAxis( V( - 0.038, 0, 0 ), X, Y ) );
		for ( const m of tb.meshes( 'strut', tags ) ) strut.add( m );

	}

	// =================================================================================
	// live state
	// =================================================================================
	const SL = D.sled;
	const stopU = SL.stops.slice();
	const rig = createCarriageRig( {
		carriages: sled, axis: Y, base: V(),
		ends: { lower: SL.lowerEnd, upper: SL.upperEnd },
		range: [ SL.rest, SL.stops[ 0 ] ],
		stops: [ { name: 'bottom-stop', u: stopU[ 0 ], side: 'lower' } ],
		catches: { positions: [ SL.rest ], engaged: true, name: 'catch' },
	} );

	const anchors = { plateHorns: [], sled };
	for ( const h of hornLocal ) {

		anchors.plateHorns.push( {
			name: h.name, kind: 'sled', parent: 'sled', start: V(), end: V(), axis: V( Math.sign( h.start.x ), 0, 0 ),
			diameter: 0.05, sleeveDiameter: HN.od, length: Math.abs( h.end.x - h.start.x ), local: { start: h.start.clone(), end: h.end.clone() },
		} );

	}

	{

		let k = 1;
		for ( const s of [ - 1, 1 ] ) for ( const y of D.storage.y ) {

			const p0 = V( s * BM.x, BM.top, D.pillar.zFoot );
			const p1 = V( s * BM.x, ( D.rail.origin[ 1 ] + D.rail.origin[ 2 ] + 2 * c * B.bottom ) - D.pillar.zTop, D.pillar.zTop );
			const pd = p1.clone().sub( p0 ).normalize();
			const pc = p0.clone().addScaledVector( pd, ( y - BM.top ) / pd.y );
			anchors.plateHorns.push( {
				name: `storage-${k ++}`, kind: 'storage', parent: null,
				start: V( s * D.storage.collar, pc.y, pc.z ), end: V( s * D.storage.end, pc.y, pc.z ), axis: V( s, 0, 0 ),
				diameter: 0.05, sleeveDiameter: HN.od, length: D.storage.end - D.storage.collar,
			} );

		}

	}

	root.userData.anchors = anchors;

	const st = {
		t: THREE.MathUtils.clamp( Number( o.sledTravel ) || 0, 0, 1 ),
		locked: ! isReleased( o.handles ),
		stop: THREE.MathUtils.clamp( Math.round( Number( o.bottomStop ) || 0 ), 0, 3 ),
		back: THREE.MathUtils.clamp( Math.round( Number( o.backPad ) || 0 ), 0, 1 ),
		handleAngle: 0, handleTarget: 0, anim: null,
	};
	st.handleAngle = st.handleTarget = st.locked ? 0 : HD.release * D2R;
	const _q = new THREE.Quaternion();

	function poseHandles( a ) {

		st.handleAngle = a;
		for ( const h of handles ) h.grp.quaternion.copy( _q.setFromAxisAngle( Y, h.s * a ) );

	}

	function updateAnchors( u ) {

		for ( const a of anchors.plateHorns ) {

			if ( a.kind !== 'sled' ) continue;
			RF.point( a.local.start.x, a.local.start.y + u, a.local.start.z, a.start );
			RF.point( a.local.end.x, a.local.end.y + u, a.local.end.z, a.end );

		}

	}

	function report( s ) {

		root.userData.state = {
			t: s.travel, requested: st.t, u: s.u, contact: s.contact, locked: st.locked,
			handles: st.locked ? 'locked' : 'released', handleAngleDeg: st.handleAngle / D2R, handleTargetDeg: st.handleTarget / D2R,
			bottomStop: st.stop, bottomStopU: stopU[ st.stop ], bottomStopDeg: D.stop.angles[ st.stop ], backPad: st.back, backAngleDeg: BK.angles[ st.back ],
			sledDrop: SL.rest - s.u,
		};
		return root.userData.state;

	}

	function applyTravel() {

		const s = rig.setTravel( st.t );
		updateAnchors( s.u );
		return report( s );

	}

	function applyBack() {

		const a = backAngles[ st.back ];
		backGrp.rotation.set( - a, 0, 0 );
		const S1 = hingeOf( a ), F1 = feet[ st.back ];
		strut.position.copy( F1 );
		strut.rotation.set( Math.atan2( S1.z - F1.z, S1.y - F1.y ), 0, 0 );

	}

	const now = () => ( typeof performance !== 'undefined' ? performance.now() : Date.now() );
	let builtAt = now();

	root.userData.setSledTravel = ( t ) => {

		st.t = THREE.MathUtils.clamp( Number( t ) || 0, 0, 1 );
		return applyTravel();

	};

	root.userData.setHandles = ( v, opt = {} ) => {

		st.locked = ! isReleased( v );
		st.handleTarget = st.locked ? 0 : HD.release * D2R;
		rig.setCatch( st.locked );
		const animate = opt.animate ?? ( typeof requestAnimationFrame === 'function' && now() - builtAt > 400 );
		if ( st.anim ) cancelAnimationFrame( st.anim );
		st.anim = null;
		if ( ! animate || st.handleAngle === st.handleTarget ) poseHandles( st.handleTarget );
		else {

			const a0 = st.handleAngle, a1 = st.handleTarget, t0 = now(), dur = 380;
			const step = () => {

				const k = Math.min( 1, ( now() - t0 ) / dur );
				const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow( - 2 * k + 2, 3 ) / 2;
				poseHandles( a0 + ( a1 - a0 ) * e );
				st.anim = k < 1 ? requestAnimationFrame( step ) : null;
				if ( root.userData.state ) root.userData.state.handleAngleDeg = st.handleAngle / D2R;

			};

			st.anim = requestAnimationFrame( step );

		}

		return applyTravel();

	};

	root.userData.setBottomStop = ( i ) => {

		st.stop = THREE.MathUtils.clamp( Math.round( Number( i ) || 0 ), 0, 3 );
		stopRig.setPosition( st.stop );
		rig.setStop( 'bottom-stop', { u: stopU[ st.stop ] } );
		return applyTravel();

	};

	root.userData.setBackPad = ( i ) => {

		st.back = THREE.MathUtils.clamp( Math.round( Number( i ) || 0 ), 0, 1 );
		applyBack();
		return applyTravel();

	};

	stopRig.setPosition( st.stop );
	rig.setStop( 'bottom-stop', { u: stopU[ st.stop ] } );
	rig.setCatch( st.locked );
	poseHandles( st.handleTarget );
	applyBack();
	applyTravel();

	root.userData.rig = rig;
	root.userData.stopRig = stopRig;
	root.userData.frame = RF;
	root.userData.parts = { rail, sled, stopArm: stopRig.arm, handles: handles.map( ( h ) => h.grp ), backPad: backGrp, strut };
	root.userData.bearings = bearings;
	root.userData.shafts = shafts;
	root.userData.dims = D;
	root.userData.options = { ...o };
	builtAt = now();
	return initFinish( root, meta, options.finish );

}

function isReleased( v ) {

	return v === 'released' || v === 'release' || v === 'unlocked' || v === false || v === 0 || v === 'false' || v === 'open';

}
