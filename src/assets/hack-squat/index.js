// Plate-loaded linear hack squat, in the style of a commercial plate-loaded hack squat. Values are tagged SOURCE (published) or ESTIMATED.
//
// Layout (origin floor centre, +Z = the footplate end / front, Y up, metres; the right side is +X):
//   BASE          two 2x4 side floor beams (x = +-0.27) the full 85 in length on foot plates, floor
//                 cross tubes, a strut bracket tube under the footplate.
//   RAIL BEDS     two 2x4 tubes rising at 45 deg from the side beams to the rear top of the machine
//                 (the highest and rear-most point). Rail-local frame (shared linear carriage): u along
//                 the rail, n the rail normal (up and towards the footplate), origin on the shaft axes.
//   REAR TOWER    per side a 2x4 rear leg (floor beam -> bed underside, gussets, bolted), a 2x3 upright,
//                 a 2x2 crossbar; two storage horns stacked on each rear leg (4 in all); top tie.
//   GUIDANCE      two 1-1/4 in chrome guide rods on the beds in end-support blocks, rubber end-stop
//                 bumpers on split collars (shared linear-carriage.js).
//   SLED          side rails on four 2-1/2 in linear bearing housings; long back pad + upper back pad,
//                 horn bar with two XL plate horns, two shoulder pads and a head pad on posts, chrome
//                 grab handles, UHMW striker (ROM stop) and two flip racking handles.
//   RACKING       (ESTIMATED mechanism) one rod per side on the sled, in two bushing plates beside the
//                 side rail: a loop lever + a pawl. Locked = lever out to the side, pawl hanging down
//                 onto a catch lug welded to the bed's outer face (sled held at the top rest).
//                 Flipped up (75 deg) = pawl swings outboard over the lug: the sled is free.
//   ROM STOP      4-position pivoting post with a round-nosed rubber block between the beds near
//                 their foot (shared addAdjustableStop): the sled's striker lands on it.
//   FOOTPLATE     grit-coated plate on a runner frame, hinged at its front top edge on a bowed bent-2x3 stand;
//                 a strut from its underside drops into one of three notches of a floor bracket
//                 (34 / 38 / 42 deg = the published 8 deg of adjustment).
//
// Live (no rebuild): root.userData.setSledTravel( t ), setHandles( 'locked'|'released' ),
// setRomStop( i ), setFootplateAngle( deg ). root.userData.state = { t, u, contact, locked, ... }.
// Plate anchors: root.userData.anchors.plateHorns (leg-press-45 convention). Option
// `load` ('none' | 'working' | 'max') loads real plates through _shared/plate-loading.js AFTER
// initFinish (the plates keep their own finish). Finishes: frame / upholstery / metal / hardware /
// rubber / plastic / grip.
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
import { loadOnto } from '../_shared/plate-loading.js';
import meta from './meta.json';

const I = G.INCH;
const T11 = G.GAUGE[ 11 ];
const D2R = Math.PI / 180;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );

/** Real-world dimensions (metres). SOURCE / ESTIMATED tags on each value. */
export const DIM = ( () => {

	const c = Math.SQRT1_2;
	const overall = { length: 85 * I, width: 61 * I, height: 59 * I };
	const floor = { pad: 0.006, plate: 0.375 * I };
	floor.y = floor.pad + floor.plate;
	const beam = { x: 0.27, w: 2 * I, h: 4 * I, capT: 0.004 };
	beam.z1 = overall.length / 2 - beam.capT;
	beam.z0 = - beam.z1;
	beam.top = floor.y + beam.h;
	// the rails sit 0.15 m further back than a naive layout (the rail foot lands ~14 in
	// behind the footplate's lower edge and the rail tops out at the very rear of the frame, ~53 in up;
	// the published 59 in is the sled's grab handles at the top rest). `shift` moves the bed-foot
	// splice parts on the side beams with it.
	const rail = { angle: 45, origin: [ 0, 0.27, 0.14 ], shift: - 0.15 };
	const bed = { x: 0.27, w: 2 * I, d: 4 * I, top: - 0.045, capT: 0.004 };
	bed.n = bed.top - bed.d / 2;
	bed.bottom = bed.top - bed.d;
	// upper end: the end cap's rear-bottom corner sits on the rear end of the footprint (85 in)
	bed.u1 = ( rail.origin[ 2 ] + c * bed.bottom + overall.length / 2 - 0.004 ) / c - bed.capT;
	// lower end sits on the side beam: plane y = beam.top -> rail-local u + n = footK
	bed.footK = ( beam.top - rail.origin[ 1 ] ) / c;
	const shaft = { x: 0.27, d: 1.25 * I, u0: - 0.05, u1: bed.u1 - 0.065, mount: { length: 0.04, width: 0.056, above: 0.03 } };
	// sled position u = rail-local u of the shoulder-pad contact line (sled-local u = 0)
	const sled = { rest: 1.2475, upperEnd: 1.2675, lowerEnd: 0.70, stops: [ 0.72, 0.765, 0.81, 0.855 ] };
	sled.travel = sled.rest - sled.stops[ 0 ];
	const housing = { od: 2.5 * I, len: 0.09, uc: [ - 0.50, 0.06 ], seal: 0.006 };
	const side = { w: 2 * I, h: 3 * I, n0: 0.042, u0: - 0.708, u1: 0.14 };
	side.n1 = side.n0 + side.h;
	const lowerX = { u0: - 0.708, w: 2 * I }; // sled lower cross tube (front face = u0)
	const striker = { t: 0.012, n: [ 0.082, 0.116 ], x: 0.04 };
	const strikeU = lowerX.u0 - striker.t;
	const cross = { s: 2 * I, u: [ - 0.45, - 0.20, 0.1115 ] }; // sled 2x2 cross tubes (top at side.n1)
	const mountN = side.n1 + 0.006; // pad mounting plate top
	const pads = {
		back: { u0: - 0.70, u1: - 0.33, w: 0.36, t: 0.075 },
		upper: { u0: - 0.31, u1: - 0.11, w: 0.28, t: 0.075 },
		head: { u0: - 0.005, u1: 0.165, w: 0.185, t: 0.065 },
		shoulder: { x: 0.165, w: 0.13, n0: 0.15, n1: 0.35, t: 0.08 },
	};
	const post = { s: 2 * I, u: 0.1115, n1: 0.35 };
	const horn = { u: - 0.065, n: 0.16, barR: 0.0302, collarX: 0.34, collar: 0.008, collarD: 0.105, od: 0.0485, end: overall.width / 2 - 0.025, cap: 0.025 };
	const grab = { r: 0.5 * I, gripR: 0.0175, pts: [ [ 0.27, 0.125, 0.112 ], [ 0.27, 0.13, 0.20 ], [ 0.30, 0.15, 0.25 ], [ 0.36, 0.17, 0.262 ], [ 0.50, 0.19, 0.262 ] ], grip: [ 0.385, 0.50 ] };
	// flip racking handles (sled-local, right side; left mirrored)
	const rack = { x: 0.335, n: 0.03, r: 0.375 * I, u0: - 0.50, u1: - 0.29, plates: [ - 0.43, - 0.30 ], hole: 0.014, release: 75, lift: 10 };
	rack.lever = { u0: - 0.39, u1: - 0.33, R: 0.13, bar: 0.5 * I, gripR: 0.0165 };
	const pawl = { u: - 0.475, t: 0.012, L: 0.13, w: 0.025, hub: 0.02 }; // plate from u - t (bottom face) to u
	const lug = { x: [ bed.x + bed.w / 2, 0.34 ], n: [ - 0.115, - 0.05 ], len: 0.04 };
	lug.top = sled.rest + pawl.u - pawl.t;
	const pegs = { r: 0.016, len: 0.085, sledU: - 0.62, sledN: 0.08, baseZ: 0.48 };
	// ROM stop (pivot under the striker path; positions solved from the stop list)
	const stop = { n: - 0.045, L: 0.15, noseR: 1 * I, crossN: - 0.10, crossTop: - 0.075 };
	stop.u = ( sled.stops[ 0 ] + sled.stops[ 3 ] ) / 2 + strikeU - stop.noseR;
	stop.angles = sled.stops.map( ( uS ) => Math.asin( ( uS + strikeU - stop.noseR - stop.u ) / stop.L ) / D2R );
	// rear tower (asset space)
	const tower = { rear: { zFoot: - 1.0, zTop: - 0.93, w: 2 * I, d: 4 * I }, upright: { z: - 0.60, w: 2 * I, d: 3 * I }, crossY: 0.55, tieY: 1.07 };
	const storage = { y: [ 0.28, 0.78 ], collar: 0.343, end: 0.62, cap: 0.02 };
	// footplate (asset space): pivot P, local frame = rotation.x = -angle; local +Z up the slope
	// towards the front edge, local +Y the surface normal; surface at y = h
	const foot = {
		P: [ 0.66, 0.975 ], angles: [ 34, 38, 42 ], w: 0.74, z0: - 0.52, z1: 0.04, h: 0.09, t: 0.016, r: 0.03,
		runnerX: 0.34, runnerY: [ 0.023, 0.023 + 2 * I ], cross: [ - 0.16, - 0.40 ],
		strut: { z: - 0.40, y: - 0.005, L: 0.36 }, pivotR: 0.25 * I,
	};
	const front = { legFootZ: 1.03, bow: 0.05, w: 2 * I, d: 3 * I };
	return { c, overall, floor, beam, rail, bed, shaft, sled, housing, side, lowerX, striker, strikeU, cross, mountN, pads, post, horn, grab, rack, pawl, lug, pegs, stop, tower, storage, foot, front };

} )();

export const DEFAULTS = { sledTravel: 0, handles: 'locked', romStop: 0, footplateAngle: 34, load: 'none', wear: 0.1 };

/** Preview loads (lb). Sled horns: 'sled-1' left, 'sled-2' right. Storage: 1/2 left low/high, 3/4 right. */
export const LOADS = {
	none: null,
	// the published recommended mix: 6 x 45 + 4 x 25
	working: { 'sled-1': [ 45, 45, 25 ], 'sled-2': [ 45, 45, 25 ], 'storage-1': [ 45 ], 'storage-3': [ 45 ], 'storage-2': [ 25 ], 'storage-4': [ 25 ] },
	// published max load: 8 x 45 lb per sled horn
	max: { 'sled-1': Array( 8 ).fill( 45 ), 'sled-2': Array( 8 ).fill( 45 ) },
};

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

/** Builders bound to one bin (a PartBin in some frame): tubes, swept members, welds, caps, plates, bolts. */
function kit( bin, hw ) {

	return {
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

}

/** Rounded-rectangle-ish polygon (a, b) with a circular top arc round (ca, cb). */
function arcPoly( pts0, ca, cb, r, a0, a1, n = 10 ) {

	const out = pts0.slice();
	for ( let i = 0; i <= n; i ++ ) {

		const a = ( a0 + ( ( a1 - a0 ) * i ) / n ) * D2R;
		out.push( [ ca + r * Math.cos( a ), cb + r * Math.sin( a ) ] );

	}

	return out;

}

// ---------------------------------------------------------------------------------

/**
 * @param {object} [options]
 * @param {number} [options.sledTravel=0]        0 = top rest .. 1 = deepest (ROM stop 0)
 * @param {'locked'|'released'} [options.handles='locked'] flip racking handles
 * @param {number} [options.romStop=0]           ROM stop position 0 (deepest) .. 3 (shallowest)
 * @param {number} [options.footplateAngle=34]   footplate pitch 34 | 38 | 42 deg from the floor
 * @param {'none'|'working'|'max'|object} [options.load='none'] preview plates (plate-loading.js)
 * @param {number} [options.wear=0.1]            powder-coat edge wear 0..1
 * @param {string|object} [options.finish]       finish spec (preset name or per-slot patch)
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM;
	const c = D.c;
	const root = new THREE.Group();
	root.name = 'hack-squat';
	const RF = railFrame( { angle: D.rail.angle, origin: V( ...D.rail.origin ), rise: - 1 } );
	const R = ( x, u, n ) => RF.point( x, u, n );
	const NH = RF.n;

	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.42, wear: o.wear } } ],
		lug: [ 'frame', { seed: 1, params: { roughness: 0.42, wear: o.wear } } ],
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
		foam: [ 'rubber', { seed: 12, params: { roughness: 0.8 } } ],
		// ROM stop arm
		post: [ 'frame', { seed: 2, params: { roughness: 0.42, wear: o.wear } } ],
		pin: [ 'hardware', { seed: 4 } ],
		knob: [ 'plastic', { seed: 13, params: { roughness: 0.4 } } ],
		block: [ 'rubber', { seed: 14, params: { roughness: 0.6 } } ],
	};
	const hw = hardwareKit();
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

	// =================================================================================
	// rail-local static parts: beds, shafts, stops, cross members, catch lugs
	// =================================================================================
	const rail = RF.group( 'rail' );
	root.add( rail );
	const rb = new PartBin();
	const rk = kit( rb, hw );
	const B = D.bed, S = D.shaft, H = D.housing, SL = D.sled;
	const footPlane = { point: V( 0, B.footK, 0 ), normal: V( 0, 1, 1 ).normalize() }; // y = beam top
	const shafts = [];
	for ( const s of [ - 1, 1 ] ) {

		const x = s * B.x;
		rk.member( 'frame', [ V( x, - 0.5, B.n ), V( x, B.u1, B.n ) ], B.w, B.d, X, footPlane, null );
		rk.endCap( V( x, B.u1, B.n ), Y, X, B.w, B.d );
		rk.weld( V( x, 0, B.n ), Y, X, B.w, B.d, footPlane );
		const sh = addGuideShaft( rb, { x, n: 0, u0: S.u0, u1: S.u1, diameter: S.d, mount: { ...S.mount, base: B.top }, keys: { shaft: 'shaft', mount: 'frame', hw: 'hw' } } );
		shafts.push( sh );
		const lowFace = SL.lowerEnd + H.uc[ 0 ] - H.len / 2 - H.seal;
		const upFace = SL.upperEnd + H.uc[ 1 ] + H.len / 2 + H.seal;
		addShaftStop( rb, { x, n: 0, shaftDiameter: S.d, face: lowFace, side: 'lower', keys: { bumper: 'bumper', hw: 'hw' } } );
		addShaftStop( rb, { x, n: 0, shaftDiameter: S.d, face: upFace, side: 'upper', keys: { bumper: 'bumper', hw: 'hw' } } );
		sh.lowFace = lowFace;
		sh.upFace = upFace;
		// bolts through the bed side faces at the shaft supports
		for ( const u of [ S.u0 + 0.02, S.u1 - 0.02 ] ) rk.bolt( V( x + s * B.w / 2, u, B.n + 0.02 ), V( s, 0, 0 ), V( x - s * B.w / 2, u, B.n + 0.02 ), true );
		// catch lug: block welded to the bed's outer face; its top face (+u) carries the pawl
		const L = D.lug;
		const lx0 = s * L.x[ 0 ], lx1 = s * L.x[ 1 ];
		rb.add( 'lug', boxAt( ( lx0 + lx1 ) / 2, L.top - L.len / 2, ( L.n[ 0 ] + L.n[ 1 ] ) / 2, L.x[ 1 ] - L.x[ 0 ] + 0.0004, L.len, L.n[ 1 ] - L.n[ 0 ], 0.0015 ) );
		rk.weld( V( lx0, L.top - L.len / 2, ( L.n[ 0 ] + L.n[ 1 ] ) / 2 ), V( s, 0, 0 ), Y, L.len, L.n[ 1 ] - L.n[ 0 ], { point: V( lx0, 0, 0 ), normal: X }, 0.0022 );
		// band pegs low on the bed outer face (assist bands hook here and on the sled pegs)
		const pg = V( x + s * B.w / 2, 0.30, B.n );
		rb.add( 'frame', ringY( 0.02, 0.001, 0.006, { seg: 32 } ), alongAxis( pg, V( s, 0, 0 ), Y ) );
		rb.add( 'metal', cylY( D.pegs.r, D.pegs.len, { seg: 28, chamfer: 0.002 } ), alongAxis( pg.clone().add( V( s * 0.006, 0, 0 ) ), V( s, 0, 0 ), Y ) );
		rb.add( 'rubber', ringY( D.pegs.r + 0.004, 0.0001, 0.012, { seg: 28 } ), alongAxis( pg.clone().add( V( s * ( 0.006 + D.pegs.len - 0.002 ), 0, 0 ) ), V( s, 0, 0 ), Y ) );

	}

	// cross members between the beds (inner faces): ROM stop member, mid tie, top tie
	const inner = B.x - B.w / 2;
	for ( const [ u, n ] of [ [ D.stop.u, D.stop.crossN ], [ 1.10, B.n ], [ D.shaft.u1 + 0.035, B.n ] ] ) {

		rk.tube( 'frame', V( - inner, u, n ), X, Y, { width: 3 * I, depth: 2 * I, length: 2 * inner } );
		for ( const s of [ - 1, 1 ] ) rk.weld( V( s * inner, u, n ), X, Y, 3 * I, 2 * I, { point: V( s * inner, 0, 0 ), normal: X } );

	}

	// ROM stop (shared adjustable stop)
	const stopRig = addAdjustableStop( rb, {
		pivot: [ D.stop.u, D.stop.n ], length: D.stop.L, positions: D.stop.angles,
		block: { width: 0.05, depth: 2 * D.stop.noseR, back: 1 * I }, plates: { base: D.stop.crossTop },
		holeRadius: 0.06, tags, keys: { plate: 'plate', hw: 'hw' },
	} );
	rail.add( stopRig.arm );
	for ( const m of rb.meshes( 'rail', tags ) ) rail.add( m );

	// =================================================================================
	// sled (moves along rail-local +Y; sled-local u = 0 at the shoulder-pad contact line)
	// =================================================================================
	const sled = new THREE.Group();
	sled.name = 'sled';
	rail.add( sled );
	const sb = new PartBin();
	const sk = kit( sb, hw );
	const SD = D.side, HN = D.horn, PD = D.pads;
	const sideNc = SD.n0 + SD.h / 2;
	const innerS = D.shaft.x - SD.w / 2;
	const bearings = [];
	for ( const s of [ - 1, 1 ] ) {

		const x = s * D.shaft.x;
		sk.tube( 'frame', V( x, SD.u0, sideNc ), Y, X, { width: SD.w, depth: SD.h, length: SD.u1 - SD.u0 } );
		sk.endCap( V( x, SD.u0, sideNc ), Y.clone().negate(), X, SD.w, SD.h );
		sk.endCap( V( x, SD.u1, sideNc ), Y, X, SD.w, SD.h );
		for ( const uc of H.uc ) {

			addBearingHousing( sb, { x, n: 0, uc, shaftDiameter: D.shaft.d, outerDiameter: H.od, length: H.len, seal: { length: H.seal }, saddle: { top: SD.n0, width: 0.044 }, nippleSide: - s, keys: { housing: 'housing', seal: 'seal', hw: 'hw', saddle: 'frame' } } );
			const mark = new THREE.Object3D();
			mark.name = `bearing ${s < 0 ? 'L' : 'R'}${uc < 0 ? 'lower' : 'upper'}`;
			mark.position.set( x, uc, 0 );
			sled.add( mark );
			bearings.push( { name: mark.name, housing: mark, halfLength: H.len / 2 + H.seal, x } );
			for ( const du of [ - 0.022, 0.022 ] ) sk.bolt( V( x, uc + du, SD.n1 ), Z, null, true );

		}

		// horn-bar saddle on the side rail
		sb.add( 'frame', boxAt( x, HN.u, ( SD.n1 + HN.n - HN.barR * 0.5 ) / 2, 0.044, 0.05, HN.n - HN.barR * 0.5 - SD.n1, 0.0015 ) );
		// racking-rod bushing plates, welded to the side rail's outer face (hang below it)
		const RK = D.rack;
		const xo = s * ( D.shaft.x + SD.w / 2 );
		for ( const u of RK.plates ) {

			const dx = RK.x - ( D.shaft.x + SD.w / 2 );
			const pts = [ [ 0, SD.n1 - 0.008 ], [ 0, 0.004 ], [ dx - 0.02, - 0.004 ], [ dx + 0.026, RK.n - 0.018 ], [ dx + 0.022, RK.n + 0.028 ], [ 0.012, SD.n1 - 0.008 ] ];
			const sh = new THREE.Shape();
			const P = s > 0 ? pts : pts.map( ( [ a, b ] ) => [ - a, b ] ).reverse();
			P.forEach( ( [ a, b ], i ) => ( i ? sh.lineTo( a, b ) : sh.moveTo( a, b ) ) );
			sh.closePath();
			sh.holes.push( G.circlePath( RK.hole, s * ( RK.x - ( D.shaft.x + SD.w / 2 ) ), RK.n ) );
			const g = G.createPlateGeometry( sh, { thickness: 0.0125, bevel: 0.0007, bevelSegments: 2, curveSegments: 20 } );
			g.applyMatrix4( new THREE.Matrix4().makeBasis( X, Z, Y.clone().negate() ) );
			sb.add( 'frame', g.translate( xo, u, 0 ) );
			sb.add( 'uhmw', ringY( RK.hole, RK.r + 0.0003, 0.0165, { seg: 28 } ), new THREE.Matrix4().makeTranslation( s * RK.x, u - 0.00825, RK.n ) );

		}

		// band peg on the side rail's outer face
		const pp = V( xo, D.pegs.sledU, D.pegs.sledN );
		sb.add( 'metal', cylY( D.pegs.r * 0.8, 0.07, { seg: 24, chamfer: 0.002 } ), alongAxis( pp, V( s, 0, 0 ), Y ) );
		sb.add( 'rubber', ringY( D.pegs.r * 0.8 + 0.004, 0.0001, 0.01, { seg: 24 } ), alongAxis( pp.clone().add( V( s * 0.062, 0, 0 ) ), V( s, 0, 0 ), Y ) );

	}

	// cross tubes: lower (2x3, carries the striker), 2x2 pad cross tubes, top 2x2 (shoulder posts)
	sk.tube( 'frame', V( - innerS, D.lowerX.u0 + D.lowerX.w / 2, sideNc ), X, Y, { width: D.lowerX.w, depth: SD.h, length: 2 * innerS } );
	for ( const s of [ - 1, 1 ] ) sk.weld( V( s * innerS, D.lowerX.u0 + D.lowerX.w / 2, sideNc ), X, Y, D.lowerX.w, SD.h, { point: V( s * innerS, 0, 0 ), normal: X } );
	for ( const u of D.cross.u ) {

		const nc = SD.n1 - D.cross.s / 2;
		sk.tube( 'frame', V( - innerS, u, nc ), X, Y, { width: D.cross.s, depth: D.cross.s, length: 2 * innerS } );
		for ( const s of [ - 1, 1 ] ) sk.weld( V( s * innerS, u, nc ), X, Y, D.cross.s, D.cross.s, { point: V( s * innerS, 0, 0 ), normal: X } );

	}

	// striker pad (UHMW) on the lower cross tube's front face
	const ST = D.striker;
	sb.add( 'uhmw', boxAt( 0, D.lowerX.u0 - ST.t / 2, ( ST.n[ 0 ] + ST.n[ 1 ] ) / 2, 2 * ST.x, ST.t, ST.n[ 1 ] - ST.n[ 0 ], 0.0015 ) );

	// pad mounting plates (on the cross tubes) + bolts
	const MN = D.mountN;
	sb.add( 'frame', boxAt( 0, ( PD.back.u0 + PD.back.u1 ) / 2, MN - 0.003, 0.16, PD.back.u1 - PD.back.u0 - 0.04, 0.006, 0.001 ) );
	sb.add( 'frame', boxAt( 0, ( PD.upper.u0 + PD.upper.u1 ) / 2, MN - 0.003, 0.16, PD.upper.u1 - PD.upper.u0 - 0.03, 0.006, 0.001 ) );
	sb.add( 'frame', boxAt( 0, ( PD.head.u0 + PD.head.u1 ) / 2, MN - 0.003, 0.15, PD.head.u1 - PD.head.u0 - 0.01, 0.006, 0.001 ) );
	// a 2x2 stringer under the long pad plate (lower cross -> -0.45 cross), centre line
	sk.tube( 'frame', V( 0, D.lowerX.u0 + D.lowerX.w, SD.n1 - D.cross.s / 2 ), Y, X, { width: D.cross.s, depth: D.cross.s, length: D.cross.u[ 0 ] - D.cross.s / 2 - D.lowerX.u0 - D.lowerX.w } );

	// horn bar (round tube) with welded collars, chrome XL sleeves and rubber end caps
	sb.add( 'frame', cylY( HN.barR, 2 * HN.collarX, { seg: 40, chamfer: 0.0015 } ), alongAxis( V( - HN.collarX, HN.u, HN.n ), X, Y ) );
	const hornLocal = [];
	for ( const s of [ - 1, 1 ] ) {

		const axis = V( s, 0, 0 );
		sb.add( 'frame', ringY( HN.collarD / 2, 0.02, HN.collar, { seg: 48, chamfer: 0.0012 } ), alongAxis( V( s * HN.collarX, HN.u, HN.n ), axis, Y ) );
		const xs = HN.collarX + HN.collar;
		sb.add( 'metal', cylY( HN.od / 2, HN.end - xs + 0.004, { seg: 40, chamfer: 0.0015 } ), alongAxis( V( s * ( xs - 0.002 ), HN.u, HN.n ), axis, Y ) );
		const capP = [ [ 0.0001, 0 ], [ HN.od / 2 + 0.0015, 0 ], [ HN.od / 2 + 0.0025, 0.004 ], [ HN.od / 2 + 0.0022, HN.cap - 0.012 ], [ HN.od / 2 - 0.006, HN.cap - 0.002 ], [ 0.0001, HN.cap ] ];
		sb.add( 'rubber', G.revolveProfile( capP, { segments: 40, creaseAngle: 40 } ), alongAxis( V( s * HN.end, HN.u, HN.n ), axis, Y ) );
		// gusset from the horn bar down to the side rail top (welded, both faces of the saddle)
		hornLocal.push( { name: `sled-${s < 0 ? 1 : 2}`, start: V( s * xs, HN.u, HN.n ), end: V( s * HN.end, HN.u, HN.n ) } );

	}

	// shoulder posts (2x2) up from the top cross tube, with the shoulder-pad boards on their -u face
	const PO = D.post;
	for ( const s of [ - 1, 1 ] ) {

		const x = s * PD.shoulder.x;
		sk.tube( 'frame', V( x, PO.u, SD.n1 ), Z, X, { width: PO.s, depth: PO.s, length: PO.n1 - SD.n1 } );
		sk.endCap( V( x, PO.u, PO.n1 ), Z, X, PO.s, PO.s );
		sk.weld( V( x, PO.u, SD.n1 ), Z, X, PO.s, PO.s, { point: V( 0, 0, SD.n1 ), normal: Z } );
		// pad mounting plate on the post's -u face
		sb.add( 'frame', boxAt( x, PO.u - PO.s / 2 - 0.003, ( PD.shoulder.n0 + PD.shoulder.n1 ) / 2, PD.shoulder.w - 0.03, 0.006, PD.shoulder.n1 - PD.shoulder.n0 - 0.03, 0.001 ) );

	}

	// grab handles: chrome 1 in bent tube from the side rail end, up and out; foam grips outboard
	for ( const s of [ - 1, 1 ] ) {

		const pts = D.grab.pts.map( ( [ x, u, n ] ) => V( s * x, u, n ) );
		sb.add( 'metal', roundBar( bentPath( pts, 0.035, 8 ), D.grab.r, 22 ) );
		const g0 = V( s * D.grab.grip[ 0 ], 0, 0 ), g1 = V( s * D.grab.grip[ 1 ], 0, 0 );
		const p3 = pts[ 3 ], p4 = pts[ 4 ];
		const at = ( x ) => p3.clone().lerp( p4, ( Math.abs( x ) - Math.abs( p3.x ) ) / ( Math.abs( p4.x ) - Math.abs( p3.x ) ) );
		const ga = at( g0.x ), gb = at( g1.x );
		const gl = ga.distanceTo( gb ), gr = D.grab.gripR, br = D.grab.r;
		const prof = [ [ br + 0.0002, 0 ], [ gr - 0.003, 0 ], [ gr, 0.004 ], [ gr, gl - 0.006 ], [ gr - 0.004, gl - 0.001 ], [ 0.0001, gl + 0.002 ] ];
		sb.add( 'foam', G.revolveProfile( prof, { segments: 28, creaseAngle: 40 } ), alongAxis( ga, gb.clone().sub( ga ), Y ) );

	}

	const sledMeshes = sb.meshes( 'sled', tags );
	for ( const m of sledMeshes ) sled.add( m );

	// pads (upholstered, board on the mounting plates)
	{

		const backPad = ( p, name, seed, crown ) => {

			const g = createUpholsteredPadGeometry( { width: p.w, length: p.u1 - p.u0, thickness: p.t, crown, cornerRadius: 0.04, edgeRadius: 0.02, segments: { side: 0.016 } } );
			const m = padMesh( g, name, seed );
			m.applyMatrix4( basis( V( 0, ( p.u0 + p.u1 ) / 2, MN ), X, Z, Y.clone().negate() ) );
			sled.add( m );

		};

		backPad( PD.back, 'back-pad', 21, 0.004 );
		backPad( PD.upper, 'upper-back-pad', 22, 0.004 );
		backPad( PD.head, 'head-pad', 24, 0.003 );
		// shoulder pads: thickness along -u from the board on the post's -u face, length along n
		for ( const s of [ - 1, 1 ] ) {

			const p = PD.shoulder;
			const g = createUpholsteredPadGeometry( { width: p.w, length: p.n1 - p.n0, thickness: p.t, crown: 0.004, cornerRadius: 0.03, edgeRadius: 0.024, segments: { side: 0.014 } } );
			const m = padMesh( g, `shoulder-pad-${s < 0 ? 'left' : 'right'}`, 25 + s );
			const face = PO.u - PO.s / 2 - 0.006; // board underside on the mounting plate
			// pad X -> -X, pad Y (thickness) -> -u, pad Z (length) -> +n
			m.applyMatrix4( basis( V( s * p.x, face, ( p.n0 + p.n1 ) / 2 ), X.clone().negate(), Y.clone().negate(), Z ) );
			sled.add( m );

		}

	}

	// =================================================================================
	// flip racking handles (one rotating group per side on the sled, axis = the rod = u)
	// =================================================================================
	const RK = D.rack, PW = D.pawl;
	const handles = [];
	for ( const s of [ - 1, 1 ] ) {

		const grp = new THREE.Group();
		grp.name = `racking-${s < 0 ? 'left' : 'right'}`;
		grp.position.set( s * RK.x, 0, RK.n );
		sled.add( grp );
		const hb = new PartBin();
		hb.add( 'metal', cylY( RK.r, RK.u1 - RK.u0, { seg: 28, chamfer: 0.0015 } ), new THREE.Matrix4().makeTranslation( 0, RK.u0, 0 ) );
		// loop lever: locked = pointing out to the side (tilted up `lift` deg)
		const L = RK.lever;
		const rad = V( s * Math.cos( RK.lift * D2R ), 0, Math.sin( RK.lift * D2R ) );
		const corners = [ V( 0, L.u0, 0 ).addScaledVector( rad, 0.004 ), V( 0, L.u0, 0 ).addScaledVector( rad, L.R ), V( 0, L.u1, 0 ).addScaledVector( rad, L.R ), V( 0, L.u1, 0 ).addScaledVector( rad, 0.004 ) ];
		hb.add( 'metal', roundBar( bentPath( corners, 0.022, 8 ), L.bar / 2, 18 ) );
		for ( const u of [ L.u0, L.u1 ] ) hb.add( 'metal', ringY( 0.0165, RK.r, 0.022, { seg: 28 } ), new THREE.Matrix4().makeTranslation( 0, u - 0.011, 0 ) );
		// foam grip on the outer leg of the loop
		const gp = V( 0, L.u0 + 0.014, 0 ).addScaledVector( rad, L.R );
		const gl = L.u1 - L.u0 - 0.028;
		const gripProf = [ [ L.bar / 2 + 0.0002, 0 ], [ L.gripR - 0.003, 0 ], [ L.gripR, 0.004 ], [ L.gripR, gl - 0.004 ], [ L.gripR - 0.003, gl ], [ L.bar / 2 + 0.0002, gl ] ];
		hb.add( 'foam', G.revolveProfile( gripProf, { segments: 28, closed: true, creaseAngle: 40 } ), new THREE.Matrix4().makeTranslation( gp.x, gp.y, gp.z ) );
		// pawl: zinc plate keyed on the rod, hanging straight down (-n) when locked
		const ps = new THREE.Shape();
		const hr = PW.hub, w2 = PW.w / 2, yj = Math.sqrt( hr * hr - w2 * w2 );
		ps.moveTo( - w2, - yj );
		ps.lineTo( - w2, - PW.L );
		ps.lineTo( w2, - PW.L );
		ps.lineTo( w2, - yj );
		ps.absarc( 0, 0, hr, Math.atan2( - yj, w2 ), Math.atan2( - yj, - w2 ) + 2 * Math.PI, false );
		ps.closePath();
		ps.holes.push( G.circlePath( RK.r + 0.0001, 0, 0 ) );
		const pg = G.createPlateGeometry( ps, { thickness: PW.t, bevel: 0.0008, bevelSegments: 2, curveSegments: 16 } );
		pg.applyMatrix4( new THREE.Matrix4().makeBasis( X, Z, Y.clone().negate() ) );
		hb.add( 'plate', pg.translate( 0, PW.u - PW.t / 2, 0 ) );
		// set-screw collar above the pawl (keys it to the rod)
		hb.add( 'plate', ringY( 0.018, RK.r, 0.014, { seg: 28 } ), new THREE.Matrix4().makeTranslation( 0, PW.u, 0 ) );
		hb.add( 'hw', capScrewHead( 0.25 * I ).translate( 0, 0, 0 ).rotateX( Math.PI / 2 ).translate( 0, PW.u + 0.007, 0.0175 ) );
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
		for ( const dz of [ - d / 2 + 0.022, d / 2 - 0.022 ] ) fb.add( 'hw', hw.smallHead.clone(), onSurface( V( cx, FL.pad + FL.plate, cz + dz ), Y, 0.2 ) );

	};

	const TW = D.tower;
	const yBedBottom = ( z ) => ( D.rail.origin[ 1 ] + D.rail.origin[ 2 ] + 2 * c * B.bottom ) - z;
	const bedBottomPlane = { point: R( 0, 1, B.bottom ), normal: NH.clone() };
	const rearLeg = ( s ) => {

		const x = s * BM.x;
		const p0 = V( x, BM.top, TW.rear.zFoot ), p1 = V( x, yBedBottom( TW.rear.zTop ), TW.rear.zTop );
		const dir = p1.clone().sub( p0 ).normalize();
		const pf = V( 0, - dir.z, dir.y ).normalize(); // in the side plane, towards +z
		return { x, p0, p1, dir, pf, at: ( y ) => p0.clone().addScaledVector( dir, ( y - BM.top ) / dir.y ) };

	};

	for ( const s of [ - 1, 1 ] ) {

		const x = s * BM.x;
		// side floor beam (the full length) + feet
		fk.tube( 'frame', V( x, beamNc, BM.z0 ), Z, X, { width: BM.w, depth: BM.h, length: BM.z1 - BM.z0 } );
		fk.endCap( V( x, beamNc, BM.z0 ), Z.clone().negate(), X, BM.w, BM.h );
		fk.endCap( V( x, beamNc, BM.z1 ), Z, X, BM.w, BM.h );
		footPlate( x, BM.z1 - 0.08, 0.11, 0.15 );
		footPlate( x, BM.z0 + 0.08, 0.11, 0.15 );
		const ZS = D.rail.shift;
		footPlate( x, 0.27 + ZS, 0.11, 0.13 );
		// bolted splice plates where the rail bed lands on the beam (both faces)
		for ( const face of [ - 1, 1 ] ) {

			const xf = x + face * BM.w / 2;
			const pts = [ [ 0.15, FL.y + 0.012 ], [ 0.42, FL.y + 0.012 ], [ 0.42, BM.top + 0.06 ], [ 0.30, BM.top + 0.13 ], [ 0.15, BM.top + 0.02 ] ].map( ( [ z, y ] ) => [ z + ZS, y ] );
			fk.plate( 'frame', pts, V( xf, 0, 0 ), Z, Y, V( face, 0, 0 ), 0.1875 * I, [], 0.0009 );

		}

		for ( let [ zz, yy ] of [ [ 0.19, beamNc - 0.02 ], [ 0.27, beamNc + 0.02 ], [ 0.38, beamNc - 0.02 ], [ 0.33, BM.top + 0.06 ] ] ) {

			zz += ZS;

			fk.bolt( V( x + s * ( BM.w / 2 + 0.1875 * I ), yy, zz ), V( s, 0, 0 ), V( x - s * ( BM.w / 2 + 0.1875 * I ), yy, zz ) );

		}

		// rear leg 2x4: side beam -> bed underside, gussets both faces, bolted
		const RL = rearLeg( s );
		fk.member( 'frame', [ RL.p0.clone().addScaledVector( RL.dir, - 0.05 ), RL.p1.clone().addScaledVector( RL.dir, 0.08 ) ], TW.rear.w, TW.rear.d, X, { point: V( 0, BM.top, 0 ), normal: Y }, bedBottomPlane );
		fk.weld( RL.p0, RL.dir, X, TW.rear.w, TW.rear.d, { point: V( 0, BM.top, 0 ), normal: Y } );
		// upright 2x3: side beam -> bed underside
		const q0 = V( x, BM.top, TW.upright.z ), q1 = V( x, yBedBottom( TW.upright.z ), TW.upright.z );
		fk.member( 'frame', [ q0.clone().add( V( 0, - 0.05, 0 ) ), q1.clone().add( V( 0, 0.08, 0 ) ) ], TW.upright.w, TW.upright.d, X, { point: V( 0, BM.top, 0 ), normal: Y }, bedBottomPlane );
		fk.weld( q0, Y, X, TW.upright.w, TW.upright.d, { point: V( 0, BM.top, 0 ), normal: Y } );
		// crossbar 2x2: upright rear face -> rear leg front face
		{

			const y = TW.crossY;
			const legFace = { point: RL.at( y ).addScaledVector( RL.pf, TW.rear.d / 2 ), normal: RL.pf.clone() };
			const upFace = { point: V( 0, 0, TW.upright.z - TW.upright.d / 2 ), normal: V( 0, 0, - 1 ) };
			fk.member( 'frame', [ V( x, y, TW.upright.z ), V( x, y, RL.at( y ).z ) ], 2 * I, 2 * I, X, upFace, legFace );
			fk.weld( V( x, y, TW.upright.z - TW.upright.d / 2 ), Z.clone().negate(), X, 2 * I, 2 * I, upFace );
			fk.weld( legFace.point.clone().setX( x ), Z.clone().negate(), X, 2 * I, 2 * I, legFace );

		}

		// gussets (both faces) at the rear-leg / bed and upright / bed joints, bolted
		const uJ = RF.toLocal( RL.p1 ).y, uU = RF.toLocal( q1 ).y;
		const gussets = [
			{ pts: [ R( 0, uJ + 0.16, B.n + 0.006 ), R( 0, uJ - 0.20, B.n + 0.006 ), RL.at( RL.p1.y - 0.24 ).addScaledVector( RL.pf, TW.rear.d / 2 ), RL.at( RL.p1.y - 0.24 ).addScaledVector( RL.pf, - TW.rear.d / 2 ) ], w: TW.rear.w },
			{ pts: [ R( 0, uU + 0.15, B.n + 0.006 ), R( 0, uU - 0.15, B.n + 0.006 ), V( 0, q1.y - 0.20, TW.upright.z + TW.upright.d / 2 ), V( 0, q1.y - 0.20, TW.upright.z - TW.upright.d / 2 ) ], w: TW.upright.w },
		];
		const tg = 0.1875 * I;
		for ( const gs of gussets ) {

			const pts = gs.pts.map( ( p ) => [ p.z, p.y ] );
			for ( const face of [ - 1, 1 ] ) fk.plate( 'frame', pts, V( x + face * gs.w / 2, 0, 0 ), Z, Y, V( face, 0, 0 ), tg, [], 0.0009 );

		}

		for ( const p of [ R( 0, uJ + 0.09, B.n - 0.012 ), R( 0, uJ - 0.12, B.n - 0.012 ), RL.at( RL.p1.y - 0.16 ), R( 0, uU + 0.08, B.n - 0.012 ), R( 0, uU - 0.08, B.n - 0.012 ), V( 0, q1.y - 0.13, TW.upright.z ) ] ) {

			fk.bolt( V( x + s * ( BM.w / 2 + tg ), p.y, p.z ), V( s, 0, 0 ), V( x - s * ( BM.w / 2 + tg ), p.y, p.z ) );

		}

		// storage horns on the rear leg's outer face (a column of two)
		for ( const y of D.storage.y ) {

			const pc = RL.at( y );
			const xo = s * ( BM.x + TW.rear.w / 2 );
			const axis = V( s, 0, 0 );
			fb.add( 'frame', ringY( 0.032, 0.001, D.storage.collar - ( BM.x + TW.rear.w / 2 ) - 0.008, { seg: 32 } ), alongAxis( V( xo, pc.y, pc.z ), axis, Y ) );
			const xc = D.storage.collar - 0.008;
			fb.add( 'frame', ringY( 0.0525, 0.02, 0.008, { seg: 48, chamfer: 0.0012 } ), alongAxis( V( s * xc, pc.y, pc.z ), axis, Y ) );
			fb.add( 'metal', cylY( D.horn.od / 2, D.storage.end - D.storage.collar + 0.004, { seg: 40, chamfer: 0.0015 } ), alongAxis( V( s * ( D.storage.collar - 0.002 ), pc.y, pc.z ), axis, Y ) );
			const capP = [ [ 0.0001, 0 ], [ D.horn.od / 2 + 0.0015, 0 ], [ D.horn.od / 2 + 0.0025, 0.004 ], [ D.horn.od / 2 + 0.0022, D.storage.cap - 0.01 ], [ D.horn.od / 2 - 0.006, D.storage.cap - 0.002 ], [ 0.0001, D.storage.cap ] ];
			fb.add( 'rubber', G.revolveProfile( capP, { segments: 40, creaseAngle: 40 } ), alongAxis( V( s * D.storage.end, pc.y, pc.z ), axis, Y ) );

		}

		// front stand: one bowed 2x3 post per side up to the footplate pivot, apex plates
		const FT = D.foot, FR = D.front;
		const P = V( x, FT.P[ 0 ], FT.P[ 1 ] );
		const top = { point: V( 0, FT.P[ 0 ] - 0.012, 0 ), normal: Y };
		// one bent 2x3 post per side (the real machine's bowed ")" front post): a quadratic
		// bow towards the front, from its foot on the side beam up to the footplate pivot. The path
		// starts below the floor-side cut plane and ends above the top cut plane with no ring ON a
		// plane (a ring on the cut plane makes a zero-area first quad and flips the swept tube's winding)
		{

			const f0 = V( x, BM.top, FR.legFootZ );
			const chord = P.clone().sub( f0 );
			const perp = V( 0, - chord.z, chord.y ).normalize();
			if ( perp.z < 0 ) perp.negate();
			const C = f0.clone().add( P ).multiplyScalar( 0.5 ).addScaledVector( perp, FR.bow );
			const bez = ( t ) => f0.clone().multiplyScalar( ( 1 - t ) * ( 1 - t ) ).addScaledVector( C, 2 * t * ( 1 - t ) ).addScaledVector( P, t * t );
			const d0 = C.clone().sub( f0 ).normalize(), d1 = P.clone().sub( C ).normalize();
			const pts = [ f0.clone().addScaledVector( d0, - 0.06 ) ];
			for ( let k = 1; k < 16; k ++ ) {

				const q = bez( k / 16 );
				if ( q.y < top.point.y - 0.01 ) pts.push( q );

			}

			pts.push( P.clone().addScaledVector( d1, 0.05 ) );
			fk.member( 'frame', pts, FR.w, FR.d, X, { point: V( 0, BM.top, 0 ), normal: Y }, top );
			fk.weld( f0, d0, X, FR.w, FR.d, { point: V( 0, BM.top, 0 ), normal: Y } );

		}

		const apex = arcPoly( [ [ P.z - 0.07, P.y - 0.13 ], [ P.z + 0.075, P.y - 0.13 ], [ P.z + 0.045, P.y - 0.02 ] ], P.z, P.y, 0.03, - 20, 200, 12 );
		for ( const face of [ - 1, 1 ] ) fk.plate( 'frame', apex, V( x + face * FR.w / 2, 0, 0 ), Z, Y, V( face, 0, 0 ), tg, [ [ P.z, P.y, FT.pivotR + 0.0004 ] ], 0.0009 );
		fk.bolt( V( x + s * ( FR.w / 2 + tg ), P.y - 0.08, P.z + 0.01 ), V( s, 0, 0 ), V( x - s * ( FR.w / 2 + tg ), P.y - 0.08, P.z + 0.01 ) );
		// pivot boss on the outer apex plate
		fb.add( 'frame', ringY( 0.017, FT.pivotR + 0.0004, 0.008, { seg: 32 } ), alongAxis( V( x + s * ( FR.w / 2 + tg ), P.y, P.z ), V( s, 0, 0 ), Y ) );

		// band peg on the rear leg's front face (assist bands), below the low storage horn
		const bp = RL.at( 0.19 ).addScaledVector( RL.pf, TW.rear.d / 2 );
		fb.add( 'metal', cylY( D.pegs.r, D.pegs.len * 0.8, { seg: 28, chamfer: 0.002 } ), alongAxis( bp, RL.pf, X ) );
		fb.add( 'rubber', ringY( D.pegs.r + 0.004, 0.0001, 0.012, { seg: 28 } ), alongAxis( bp.clone().addScaledVector( RL.pf, D.pegs.len * 0.8 - 0.002 ), RL.pf, X ) );

	}

	// floor cross tubes between the side beams' inner faces + top tie between the rear legs
	const innerB = BM.x - BM.w / 2;
	for ( const [ z, d ] of [ [ - 1.01, 3 * I ], [ - 0.30, 3 * I ], [ 0.10, 3 * I ] ] ) {

		fk.tube( 'frame', V( - innerB, beamNc, z ), X, Z, { width: d, depth: BM.h, length: 2 * innerB } );
		for ( const s of [ - 1, 1 ] ) fk.weld( V( s * innerB, beamNc, z ), X, Z, d, BM.h, { point: V( s * innerB, 0, 0 ), normal: X } );

	}

	{

		const RL = rearLeg( 1 );
		const pc = RL.at( TW.tieY );
		fk.tube( 'frame', V( - innerB, pc.y, pc.z ), X, Z, { width: 3 * I, depth: 2 * I, length: 2 * innerB } );
		for ( const s of [ - 1, 1 ] ) fk.weld( V( s * innerB, pc.y, pc.z ), X, Z, 3 * I, 2 * I, { point: V( s * innerB, 0, 0 ), normal: X } );

	}

	// ---- footplate strut bracket (notched side plates on a cross tube) ------------------
	const FT = D.foot;
	const fAngles = FT.angles.map( ( a ) => a * D2R );
	const PV = V( 0, FT.P[ 0 ], FT.P[ 1 ] );
	const strutTop = ( a ) => {

		// footplate-local (0, strut.y, strut.z) rotated by -a about X, + P
		const ca = Math.cos( - a ), sa = Math.sin( - a );
		const yl = FT.strut.y, zl = FT.strut.z;
		return V( 0, PV.y + yl * ca - zl * sa, PV.z + yl * sa + zl * ca );

	};

	const yF = BM.top + 0.035;
	const feet = fAngles.map( ( a ) => {

		const S1 = strutTop( a );
		const dy = S1.y - yF;
		return V( 0, yF, S1.z + Math.sqrt( FT.strut.L * FT.strut.L - dy * dy ) );

	} );
	{

		const zc = ( feet[ 0 ].z + feet[ feet.length - 1 ].z ) / 2;
		fk.tube( 'frame', V( - innerB, beamNc, zc ), X, Z, { width: 3 * I, depth: BM.h, length: 2 * innerB } );
		for ( const s of [ - 1, 1 ] ) fk.weld( V( s * innerB, beamNc, zc ), X, Z, 3 * I, BM.h, { point: V( s * innerB, 0, 0 ), normal: X } );
		const z0 = feet[ 0 ].z - 0.05, z1 = feet[ feet.length - 1 ].z + 0.05;
		for ( const sx of [ - 1, 1 ] ) {

			const pts = [ [ z0, BM.top ], [ z1, BM.top ], [ z1, yF + 0.012 ] ];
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

		for ( const z of [ z0 + 0.018, z1 - 0.018 ] ) fk.bolt( V( 0.034 + 0.25 * I, BM.top + 0.012, z ), X, V( - 0.034 - 0.25 * I, BM.top + 0.012, z ), true );

	}

	for ( const m of fb.meshes( 'frame', tags ) ) root.add( m );

	// =================================================================================
	// footplate (hinged group) + strut
	// =================================================================================
	const footGrp = new THREE.Group();
	footGrp.name = 'footplate';
	footGrp.position.copy( PV );
	root.add( footGrp );
	{

		const pb = new PartBin();
		const pk = kit( pb, hw );
		const ry = ( FT.runnerY[ 0 ] + FT.runnerY[ 1 ] ) / 2;
		// side runners 2x2 along the slope (local Z), outside the A-frame
		for ( const s of [ - 1, 1 ] ) {

			const x = s * FT.runnerX;
			pk.tube( 'frame', V( x, ry, FT.z0 + 0.03 ), Z, X, { width: 2 * I, depth: 2 * I, length: FT.z1 - FT.z0 - 0.05 } );
			pk.endCap( V( x, ry, FT.z0 + 0.03 ), Z.clone().negate(), X, 2 * I, 2 * I );
			pk.endCap( V( x, ry, FT.z1 - 0.02 ), Z, X, 2 * I, 2 * I );
			// hinge tab welded under the runner, down round the pivot
			const tab = arcPoly( [ [ 0.035, FT.runnerY[ 0 ] + 0.02 ], [ - 0.035, FT.runnerY[ 0 ] + 0.02 ] ], 0, 0, 0.024, 180, 360, 12 );
			pk.plate( 'frame', tab, V( s * ( FT.runnerX - 0.125 * I ), 0, 0 ), Z, Y, V( s, 0, 0 ), 0.25 * I, [ [ 0, 0, FT.pivotR + 0.0004 ] ], 0.0007 );

		}

		// pivot bolt through both tabs and the A-frame apexes
		const bx = FT.runnerX + 0.125 * I;
		pb.add( 'hw', cylY( FT.pivotR, 2 * bx + 0.012, { seg: 20, chamfer: 0.001 } ).rotateZ( - Math.PI / 2 ).translate( - bx - 0.006, 0, 0 ) );
		pb.add( 'hw', hw.head.clone().applyMatrix4( onSurface( V( bx, 0, 0 ), V( 1, 0, 0 ) ) ) );
		pb.add( 'hw', hw.nut.clone().applyMatrix4( onSurface( V( - bx, 0, 0 ), V( - 1, 0, 0 ) ) ) );
		// cross tubes 2x2 between the runners
		const xin = FT.runnerX - 1 * I;
		for ( const z of FT.cross ) pk.tube( 'frame', V( - xin, ry, z ), X, Y, { width: 2 * I, depth: 2 * I, length: 2 * xin } );
		// strut tabs under the lower cross tube
		for ( const sx of [ - 1, 1 ] ) {

			const tab = arcPoly( [ [ FT.strut.z + 0.035, FT.runnerY[ 0 ] + 0.004 ], [ FT.strut.z - 0.035, FT.runnerY[ 0 ] + 0.004 ] ], FT.strut.z, FT.strut.y, 0.018, 180, 360, 10 );
			pk.plate( 'frame', tab, V( sx * 0.026, 0, 0 ), Z, Y, V( sx, 0, 0 ), 0.1875 * I, [ [ FT.strut.z, FT.strut.y, 0.0066 ] ], 0.0007 );

		}

		pk.bolt( V( 0.026 + 0.1875 * I, FT.strut.y, FT.strut.z ), X, V( - 0.026 - 0.1875 * I, FT.strut.y, FT.strut.z ), true );
		// the plate: rubber-coated grit, rounded corners, a raised heel lip at the low edge
		const hw2 = FT.w / 2, rr = FT.r;
		const shape = G.roundedRectShape( FT.w, FT.z1 - FT.z0, rr, 8 );
		const g = G.createPlateGeometry( shape, { thickness: FT.t, bevel: 0.004, bevelSegments: 3, curveSegments: 8, creaseAngle: 50 } );
		// shape (x, y) -> local (X, -Z), thickness along Y
		g.applyMatrix4( new THREE.Matrix4().makeBasis( X, Z.clone().negate(), Y ) );
		g.translate( 0, FT.h - FT.t / 2, ( FT.z0 + FT.z1 ) / 2 );
		pb.add( 'grip', g );
		// folded 11 ga skirt under the plate (the reference's deep footplate box): side flanges welded
		// to the runners' outer faces + a heel flange across the low edge, inside the rounded corners
		{

			const yb = 0.02, yt = FT.h - FT.t, xs = FT.runnerX + 1 * I + T11 / 2;
			const za = FT.z0 + 0.021, zb = FT.z1 - 0.024;
			for ( const s of [ - 1, 1 ] ) pb.add( 'frame', boxAt( s * xs, ( yb + yt ) / 2, ( za + T11 + zb ) / 2, T11, yt - yb, zb - za - T11, 0.0008 ) );
			pb.add( 'frame', boxAt( 0, ( yb + yt ) / 2, za + T11 / 2, 2 * ( xs + T11 / 2 ), yt - yb, T11, 0.0008 ) );

		}

		void hw2;
		for ( const m of pb.meshes( 'footplate', tags ) ) footGrp.add( m );

	}

	const strut = new THREE.Group();
	strut.name = 'footplate-strut';
	root.add( strut );
	{

		const tb = new PartBin();
		const tk = kit( tb, hw );
		tk.tube( 'frame', V( 0, 0.016, 0 ), Y, X, { width: 1.5 * I, depth: 1.5 * I, length: FT.strut.L - 0.032 } );
		tb.add( 'frame', ringY( 0.016, 0.0068, 0.052 - 0.006, { seg: 28 } ), alongAxis( V( - ( 0.052 - 0.006 ) / 2, FT.strut.L, 0 ), X, Y ) );
		tb.add( 'frame', ringY( 0.016, 0.006, 1.5 * I + 0.006, { seg: 28 } ), alongAxis( V( - ( 1.5 * I + 0.006 ) / 2, 0, 0 ), X, Y ) );
		tb.add( 'hw', cylY( 0.0075, 0.076, { seg: 20, chamfer: 0.0012 } ), alongAxis( V( - 0.038, 0, 0 ), X, Y ) );
		// pull knob on the foot pin (lift the strut to change notch)
		const knobProf = [ [ 0.0001, 0 ], [ 0.007, 0 ], [ 0.0075, 0.012 ], [ 0.0135, 0.022 ], [ 0.0145, 0.03 ], [ 0.0125, 0.038 ], [ 0.007, 0.0425 ], [ 0.0001, 0.0435 ] ];
		tb.add( 'knob', G.revolveProfile( knobProf, { segments: 28, creaseAngle: 50 } ).rotateZ( - Math.PI / 2 ).translate( 0.038, 0, 0 ) );
		for ( const m of tb.meshes( 'strut', tags ) ) strut.add( m );

	}

	// =================================================================================
	// live state
	// =================================================================================
	const rig = createCarriageRig( {
		carriages: sled, axis: Y, base: V(),
		ends: { lower: SL.lowerEnd, upper: SL.upperEnd },
		range: [ SL.rest, SL.stops[ 0 ] ],
		stops: [ { name: 'rom-stop', u: SL.stops[ 0 ], side: 'lower' } ],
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

			const pc = rearLeg( s ).at( y );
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
		stop: THREE.MathUtils.clamp( Math.round( Number( o.romStop ) || 0 ), 0, 3 ),
		foot: footIndex( o.footplateAngle ),
		handleAngle: 0, handleTarget: 0, anim: null,
	};
	st.handleAngle = st.handleTarget = st.locked ? 0 : RK.release * D2R;
	const _q = new THREE.Quaternion();

	function poseHandles( a ) {

		st.handleAngle = a;
		// right side turns -a about u (pawl swings out to +x, lever flips up); left mirrored
		for ( const h of handles ) h.grp.quaternion.copy( _q.setFromAxisAngle( Y, - h.s * a ) );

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
			romStop: st.stop, romStopU: SL.stops[ st.stop ], romStopDeg: D.stop.angles[ st.stop ],
			footplateAngle: FT.angles[ st.foot ], sledDrop: SL.rest - s.u,
		};
		return root.userData.state;

	}

	function applyTravel() {

		const s = rig.setTravel( st.t );
		updateAnchors( s.u );
		return report( s );

	}

	function applyFoot() {

		const a = fAngles[ st.foot ];
		footGrp.rotation.set( - a, 0, 0 );
		const S1 = strutTop( a ), F1 = feet[ st.foot ];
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
		st.handleTarget = st.locked ? 0 : RK.release * D2R;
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

	root.userData.setRomStop = ( i ) => {

		st.stop = THREE.MathUtils.clamp( Math.round( Number( i ) || 0 ), 0, 3 );
		stopRig.setPosition( st.stop );
		rig.setStop( 'rom-stop', { u: SL.stops[ st.stop ] } );
		return applyTravel();

	};

	root.userData.setFootplateAngle = ( deg ) => {

		st.foot = footIndex( deg );
		applyFoot();
		return applyTravel();

	};

	stopRig.setPosition( st.stop );
	rig.setStop( 'rom-stop', { u: SL.stops[ st.stop ] } );
	rig.setCatch( st.locked );
	poseHandles( st.handleTarget );
	applyFoot();
	applyTravel();

	root.userData.rig = rig;
	root.userData.stopRig = stopRig;
	root.userData.frame = RF;
	root.userData.parts = { rail, sled, stopArm: stopRig.arm, handles: handles.map( ( h ) => h.grp ), footplate: footGrp, strut };
	root.userData.bearings = bearings;
	root.userData.shafts = shafts;
	root.userData.dims = D;
	root.userData.options = { ...o };
	builtAt = now();
	void sledMeshes;
	// preview plates are nested finished groups (their own initFinish): the host's initFinish skips
	// them and house presets reach them through finishFollow (CONVENTIONS "Nested finishes")
	if ( o.load && o.load !== 'none' ) loadPreview( root, o.load );
	return initFinish( root, meta, options.finish );

}

/**
 * Preview plates on the horns through the shared plate loading (src/assets/_shared/plate-loading.js +
 * src/assets/iron-plates). Runs AFTER initFinish, so the plates keep their own finish and the host's
 * finish audit only sees the machine. `load`: 'working' | 'max' | { [hornName]: [lb, ...] }.
 */
export function loadPreview( root, load ) {

	const map = typeof load === 'string' ? LOADS[ load ] : load;
	if ( ! map ) return root;
	const r = loadOnto( root, map, { units: 'lb', material: 'rubber', detail: 'high' } );
	root.userData.load = { name: typeof load === 'string' ? load : 'custom', total: r.total };
	return root;

}

function footIndex( deg ) {

	const v = Number( deg );
	const A = DIM.foot.angles;
	if ( ! Number.isFinite( v ) ) return 0;
	if ( Number.isInteger( v ) && v >= 0 && v < A.length && v < 10 ) return v; // an index
	let best = 0;
	for ( let i = 1; i < A.length; i ++ ) if ( Math.abs( A[ i ] - v ) < Math.abs( A[ best ] - v ) ) best = i;
	return best;

}

function isReleased( v ) {

	return v === 'released' || v === 'release' || v === 'unlocked' || v === false || v === 0 || v === 'false' || v === 'open';

}
