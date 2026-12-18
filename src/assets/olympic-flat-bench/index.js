// Olympic Flat Bench, in the style of a commercial Olympic flat bench.
//
// Head frame (one weldment): two 3"x3" uprights, each a single bent tube that
// rises vertically and kicks back to its floor foot; an integral laser-cut
// hook plate welded along the front edge of each upright (three bar catches
// opening toward the foot end); angled brace from each upright down to the
// upper V member; upper and lower V members converging on the centre line;
// a raked centre strut with a bolted splice (the joint where the bench section
// bolts to the head frame).
// Bench section: 3"x2" pad beam with a bolted head tab and black end caps,
// 3"x2" front leg on a foot plate, 2"x3" lower spine bolted through the leg.
// Long flat upholstered pad (shared upholstered-pad geometry) on top. Foot plates with anchor holes and rubber pads, zinc bolts,
// lock washers and nuts at every bolted joint, black rubber bumper washers on
// the upright through-bolts and front-leg bolts, rippled weld beads at every
// welded tube joint.
//
// Origin floor centre, Y up, +Z = foot end (the side you approach it from),
// metres. Static geometry is merged per finish slot / material key (few draw calls).
//
// Colours and finishes go through the universal finish system (src/core/finish.js,
// CONVENTIONS.md "Finishes"): no mesh owns a material, every mesh is tagged with a slot
//   frame (platinum powder coat, incl. the hook plates)   upholstery (pad)
//   hardware (bolts, nuts, washers)   rubber (feet, bumper washers, pad board)
//   plastic (end caps)
// and initFinish() assigns the materials. Defaults live in meta.json (defaultFinish).
// options.finish takes a preset / per-slot patch; frameColor, frameMetalness and padColor
// stay as shorthands for { frame: { color, metalness }, upholstery: { color } }.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish, parseFinishSpec } from '../../core/finish.js';
import { createUpholsteredPadGeometry, PAD_TOP } from '../_shared/upholstered-pad.js';
import { createSweptTubeGeometry, createWeldBeadGeometry, filletPolyline } from './sweep.js';
import meta from './meta.json';

const I = G.INCH;
const T11 = G.GAUGE[ 11 ];

/** Real-world dimensions (inches unless noted). Values are tagged SOURCE (published) or ESTIMATED. */
export const DIM = {
	length: 51, width: 52, height: 51,
	upright: { tube: 3, x: 22.75, z: - 16.5, footZ: - 23.25, bendY: 20, bendR: 22 },
	foot: { rubber: 0.125, plate: 0.375, w: 6.5, d: 4.5, hole: 0.5625 },
	frontFoot: { w: 6, d: 4.5, z: 22.25 },
	hook: { t: 0.375, body: 1.0, seats: [ 38, 33.5, 29 ], notchR: 0.68, bottom: 25.0 },
	pad: { length: 43, width: 12, top: 17.5, z0: - 17.6, thickness: 0.07, crown: 0.006 }, // thickness/crown in m
	beam: { w: 3, h: 2, z0: - 7, z1: 24.5 },
	frontLeg: { w: 3, d: 2, z: 22.25 },
	spine: { w: 2, h: 3, y: 6 },
	strut: { w: 3, d: 2.5, A: [ - 7.0, 1.75 ], B: [ - 3.5, 12.5 ] }, // [z, y]
	lowerV: { w: 2, h: 3, y: 6 },
	upperV: { w: 2, h: 2.5, y: 12.25, endZ: - 4.25 },
	brace: { w: 2, topY: 27.5, at: 0.42 },
	bumperBoltY: [ 46.5, 29.5 ],
	tab: { z0: - 7.0, z1: - 0.4, y0: 10.75, y1: 14.5, boltZ: [ - 3.0, - 1.3 ] },
};

// Colours are not options any more: the defaults (platinum frame with 0.2 metallic flake,
// black pad) are in meta.json defaultFinish. frameColor / frameMetalness / padColor are optional
// shorthands (see finishSpec) and are only applied when passed.
export const DEFAULTS = {
	wear: 0.1,
	welds: true,
	seed: 0,
	// reserved toggles for accessories that are not modelled.
	// Mount points for them are published in group.userData.anchors.
	accessories: { plateHorns: false, spotterPlatform: false, safetyArms: false },
};

// ---------------------------------------------------------------------------------
// helpers

const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
const P = ( x, y, z ) => new THREE.Vector3( x * I, y * I, z * I ); // inches -> metres

function basis( o, u, v, n ) {

	return new THREE.Matrix4().makeBasis( u, v, n ).setPosition( o );

}

/** Matrix that stands a +Y part on a surface point p with outward normal nrm. */
function onSurface( p, nrm, spin = 0 ) {

	const y = nrm.clone().normalize();
	const ref = Math.abs( y.y ) > 0.9 ? V( 1, 0, 0 ) : V( 0, 1, 0 );
	const x = new THREE.Vector3().crossVectors( ref, y ).normalize();
	const z = new THREE.Vector3().crossVectors( x, y ).normalize();
	const m = basis( p, x, y, z );
	if ( spin ) m.multiply( new THREE.Matrix4().makeRotationY( spin ) );
	return m;

}

/** Collects geometries per material key and merges them. */
class Bin {

	constructor() {

		this.map = new Map();

	}

	add( key, geo, matrix ) {

		if ( matrix ) geo.applyMatrix4( matrix );
		for ( const k of Object.keys( geo.attributes ) ) if ( ! [ 'position', 'normal', 'uv' ].includes( k ) ) geo.deleteAttribute( k );
		if ( ! geo.index ) geo.setIndex( [ ...Array( geo.attributes.position.count ).keys() ] );
		if ( ! this.map.has( key ) ) this.map.set( key, [] );
		this.map.get( key ).push( geo );
		return geo;

	}

	/** tags[ key ] = [ finish slot, { seed, family, params } ] */
	meshes( prefix, tags ) {

		const out = [];
		for ( const [ key, list ] of this.map ) {

			const merged = mergeGeometries( list, false );
			list.forEach( ( g ) => g.dispose() );
			merged.computeBoundingBox();
			merged.computeBoundingSphere();
			const mesh = new THREE.Mesh( merged );
			finishTag( mesh, tags[ key ][ 0 ], tags[ key ][ 1 ] );
			mesh.name = `${prefix} (${key})`;
			mesh.castShadow = true;
			mesh.receiveShadow = true;
			out.push( mesh );

		}

		return out;

	}

}

function hardwareKit() {

	const ring = ( od, id, th, seg = 20 ) => G.revolveProfile( [ [ id / 2, 0 ], [ od / 2 - th * 0.25, 0 ], [ od / 2, th * 0.35 ], [ od / 2, th ], [ id / 2, th ] ], { segments: seg, closed: true, creaseAngle: 40 } );
	return {
		head: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.3125 * I } ),
		nut: G.createHexNutGeometry( { acrossFlats: 0.75 * I, height: 0.4375 * I, boreRadius: 0.25 * I } ),
		lockWasher: ring( 0.87 * I, 0.53 * I, 0.125 * I ),
		flatWasher: ring( 1.06 * I, 0.53 * I, 0.1 * I ),
		bumper: G.revolveProfile( [ [ 0.27 * I, 0 ], [ 0.66 * I, 0 ], [ 0.7 * I, 0.06 * I ], [ 0.68 * I, 0.17 * I ], [ 0.6 * I, 0.22 * I ], [ 0.27 * I, 0.22 * I ] ], { segments: 28, closed: true, creaseAngle: 50 } ),
		stub: G.createChamferedCylinderGeometry( { radius: 0.245 * I, length: 0.32 * I, chamfer: 0.04 * I, center: false, segments: 14 } ),
	};

}

// ---------------------------------------------------------------------------------

/** Split an indexed geometry with groups into one geometry per group (attributes shared). */
function splitGroups( geo ) {

	return geo.groups.map( ( g ) => {

		const part = new THREE.BufferGeometry();
		for ( const [ k, a ] of Object.entries( geo.attributes ) ) part.setAttribute( k, a );
		part.setIndex( new THREE.BufferAttribute( geo.index.array.slice( g.start, g.start + g.count ), 1 ) );
		return part;

	} );

}

/** options.finish with the legacy colour shorthands folded in (an explicit finish slot patch merges over them). */
function finishSpec( o ) {

	const sh = {};
	if ( o.frameColor !== undefined ) sh.frame = { color: o.frameColor };
	if ( o.frameMetalness !== undefined ) sh.frame = { ...sh.frame, metalness: o.frameMetalness };
	if ( o.padColor !== undefined ) sh.upholstery = { color: o.padColor };
	if ( ! Object.keys( sh ).length ) return o.finish;
	const f = parseFinishSpec( o.finish );
	const out = f.preset !== undefined ? { preset: f.preset } : {};
	for ( const [ k, v ] of Object.entries( sh ) ) out[ k ] = v;
	for ( const [ k, v ] of Object.entries( f.slots ) ) out[ k ] = out[ k ] && v && typeof v === 'object' && ! v.isColor ? { ...out[ k ], ...v } : v;
	return out;

}

/**
 * @param {object} [options]
 * @param {string|object} [options.finish]  finish spec: preset name ('Stealth Black'), per-slot patch ({ frame: '#c4471c', hardware: 'blackZinc' }) or both; slots: frame, upholstery, hardware, rubber, plastic
 * @param {THREE.ColorRepresentation} [options.frameColor]  shorthand for finish.frame colour (default platinum 0x8f9398)
 * @param {number} [options.frameMetalness]                 shorthand for finish.frame metalness (default 0.2)
 * @param {THREE.ColorRepresentation} [options.padColor]    shorthand for finish.upholstery colour (default black 0x1a1b1d)
 * @param {number}  [options.wear=0.1]     0..1 powder-coat edge wear
 * @param {boolean} [options.welds=true]   rippled weld beads at welded joints
 * @param {number}  [options.seed=0]       varies the procedural surface patterns
 * @param {object}  [options.accessories]  { plateHorns, spotterPlatform, safetyArms } - reserved, not modelled yet
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options, accessories: { ...DEFAULTS.accessories, ...( options.accessories || {} ) } };
	for ( const [ k, v ] of Object.entries( o.accessories ) ) if ( v ) console.warn( `olympic-flat-bench: accessory "${k}" is not modelled yet (reserved toggle)` );

	const root = new THREE.Group();
	root.name = 'olympic-flat-bench';
	root.userData.options = o;
	const sd = o.seed * 17;

	// --- finish slots (the finish system owns the materials; colours: meta.defaultFinish) ----
	const tags = {
		frame: [ 'frame', { seed: 1 + sd, params: { roughness: 0.46, sheen: 0.45, wear: o.wear } } ],
		hook: [ 'frame', { seed: 2 + sd, params: { roughness: 0.46, sheen: 0.45, wear: Math.min( 1, o.wear * 2.0 + 0.05 ) } } ],
		zinc: [ 'hardware', { seed: 4 + sd } ],
		rubber: [ 'rubber', { seed: 5 + sd } ],
		bumper: [ 'rubber', { seed: 6 + sd, params: { roughness: 0.5 } } ],
		cap: [ 'plastic', { seed: 6 + sd, params: { roughness: 0.5 } } ],
	};

	const hw = hardwareKit();
	const bin = new Bin();
	const U = DIM.upright, TH = U.tube / 2;
	const capT = 0.004; // end cap plate (m)
	const footTop = DIM.foot.rubber + DIM.foot.plate; // in
	const weld = ( ring, seed = 0 ) => {

		if ( o.welds ) bin.add( 'frame', createWeldBeadGeometry( ring, { radius: 0.0026, pitch: 0.0042, step: 0.0021, segments: 6, seed } ) );

	};

	/** Tube along a path of inch points. */
	function tube( key, pathIn, w, d, opt = {} ) {

		const res = createSweptTubeGeometry( { points: pathIn, width: w * I, depth: d * I, radius: opt.radius ?? 2 * T11, side: opt.side, startCut: opt.startCut, endCut: opt.endCut, caps: opt.caps, cornerSegments: 5 } );
		bin.add( key, res.geometry );
		if ( opt.weldStart ) weld( res.startRing, opt.seedW ?? 0 );
		if ( opt.weldEnd ) weld( res.endRing, ( opt.seedW ?? 0 ) + 1.7 );
		return res;

	}

	const plane = ( p, n ) => ( { p, n: n.clone().normalize() } );

	/** Shift start point p (z only) so the p->q centreline crosses the plane x = xFace at z = zWant. */
	const alignAtFace = ( p, q, xFace, zWant ) => {

		const f = ( p.x - xFace ) / ( p.x - q.x );
		p.z = ( zWant - q.z * f ) / ( 1 - f );
		return p;

	};

	/** Flat plate from a THREE.Shape (metres) on a basis; plate grows along n from origin. */
	function plate( key, shape, origin, u, v, n, thick, bevel = 0.03 * I ) {

		const g = G.createPlateGeometry( shape, { thickness: thick, bevel, bevelSegments: 2, curveSegments: 20 } );
		bin.add( key, g, basis( origin.clone().addScaledVector( n, thick / 2 ), u, v, n ) );

	}

	/** Bolt head (+ lock washer, optional rubber bumper) on a surface, optional nut side. */
	function bolt( p, n, far, opt = {} ) {

		let q = p.clone();
		if ( opt.bumper ) {

			bin.add( 'bumper', hw.bumper.clone(), onSurface( q, n ) );
			q = q.clone().addScaledVector( n, 0.22 * I );

		}

		bin.add( 'zinc', hw.flatWasher.clone(), onSurface( q, n ) );
		q = q.clone().addScaledVector( n, 0.1 * I );
		bin.add( 'zinc', hw.lockWasher.clone(), onSurface( q, n ) );
		bin.add( 'zinc', hw.head.clone(), onSurface( q.clone().addScaledVector( n, 0.125 * I ), n, opt.spin ?? 0.3 ) );
		if ( far ) {

			const fn = n.clone().negate();
			bin.add( 'zinc', hw.flatWasher.clone(), onSurface( far, fn ) );
			bin.add( 'zinc', hw.nut.clone(), onSurface( far.clone().addScaledVector( fn, 0.1 * I ), fn, 0.5 + ( opt.spin ?? 0 ) ) );
			bin.add( 'zinc', hw.stub.clone(), onSurface( far.clone().addScaledVector( fn, ( 0.1 + 0.4375 - 0.05 ) * I ), fn ) );

		}

	}

	function footPlate( cx, cz, w, d ) {

		const s = G.roundedRectShape( w * I, d * I, 0.45 * I, 6 );
		for ( const hx of [ - 1, 1 ] ) s.holes.push( G.circlePath( DIM.foot.hole / 2 * I, hx * ( w / 2 - 0.85 ) * I, 0 ) );
		plate( 'frame', s, P( cx, DIM.foot.rubber, cz ), V( 1, 0, 0 ), V( 0, 0, - 1 ), V( 0, 1, 0 ), DIM.foot.plate * I, 0.04 * I );
		bin.add( 'rubber', G.createBevelBoxGeometry( { width: ( w - 0.3 ) * I, height: ( d - 0.3 ) * I, depth: DIM.foot.rubber * I, radius: 0.05 * I } ), new THREE.Matrix4().makeRotationX( Math.PI / 2 ).setPosition( cx * I, DIM.foot.rubber / 2 * I, cz * I ) );

	}

	// --- layout helpers -------------------------------------------------------------------
	const legZ = ( y ) => U.footZ + ( U.z - U.footZ ) * ( y - footTop ) / ( U.bendY - footTop ); // straight part of the leg
	const S = DIM.strut;
	const sA = V( 0, S.A[ 1 ], S.A[ 0 ] ), sB = V( 0, S.B[ 1 ], S.B[ 0 ] );
	const sT = sB.clone().sub( sA ).normalize(); // strut axis (inch space, YZ plane)
	const sM = V( 0, - sT.z, sT.y ); // strut front normal (+Z-ish)
	const strutZ = ( y ) => S.A[ 0 ] + ( S.B[ 0 ] - S.A[ 0 ] ) * ( y - S.A[ 1 ] ) / ( S.B[ 1 ] - S.A[ 1 ] );
	const hookFaceZ = U.z + TH; // upright front face
	const anchors = { barSeats: [], padTop: null, hornMounts: [], spotterMounts: [] };
	const barRests = [];
	anchors.barRests = barRests;
	anchors.defaultBarRest = 'hook-2';

	// --- uprights (bent tubes) -----------------------------------------------------------
	for ( const sx of [ - 1, 1 ] ) {

		const side = sx < 0 ? 'left' : 'right';
		const x = sx * U.x;
		const path = filletPolyline( [ P( x, footTop, U.footZ ), P( x, U.bendY, U.z ), V( x * I, DIM.height * I - capT, U.z * I ) ], U.bendR * I, 16 );
		tube( 'frame', path, U.tube, U.tube, { side: V( 1, 0, 0 ), startCut: plane( P( x, footTop, 0 ), V( 0, 1, 0 ) ), caps: [ true, true ], weldStart: true, seedW: sx } );
		bin.add( 'cap', G.createEndCapGeometry( { width: U.tube * I, depth: U.tube * I, radius: 2 * T11, wall: T11, thickness: capT, plug: 0.012 } ), new THREE.Matrix4().makeTranslation( x * I, DIM.height * I - capT, U.z * I ) );
		footPlate( x, U.footZ, DIM.foot.w, DIM.foot.d );

		// integral hook plate: welded to the front face, flush with the outer side face
		const H = DIM.hook, rn = H.notchR, cz = H.body + rn, top = DIM.height - capT / I;
		const sh = new THREE.Shape();
		sh.moveTo( - 0.12 * I, top * I );
		sh.lineTo( ( H.body - 0.25 ) * I, top * I );
		sh.quadraticCurveTo( H.body * I, top * I, H.body * I, ( top - 0.25 ) * I );
		for ( const cy of H.seats ) {

			sh.lineTo( H.body * I, cy * I );
			sh.absarc( cz * I, cy * I, rn * I, Math.PI, Math.PI * 2, false ); // cradle
			const tipX = cz + rn;
			sh.lineTo( tipX * I, ( cy + 0.28 ) * I );
			sh.absarc( ( tipX + 0.24 ) * I, ( cy + 0.28 ) * I, 0.24 * I, Math.PI, 0, true ); // rounded horn tip
			sh.quadraticCurveTo( ( tipX + 0.5 ) * I, ( cy - 1.5 ) * I, H.body * I, ( cy - 2.25 ) * I ); // horn underside sweeps back
			anchors.barSeats.push( P( sx * ( U.x + TH - H.t / 2 ), cy - rn + 0.56, hookFaceZ + cz ) );
			// bar rest (CONVENTIONS.md "Anchors"): lowest point of the cradle arc, plate faces in X
			const k = H.seats.indexOf( cy );
			const r = ( barRests[ k ] ??= { name: `hook-${k + 1}`, kind: 'hook', label: `Hook ${k + 1} (${[ 'top', 'middle', 'bottom' ][ k ] ?? k + 1})`, faces: {}, normal: V( 0, 1, 0 ), active: true } );
			r[ side ] = P( sx * ( U.x + TH - H.t / 2 ), cy - rn, hookFaceZ + cz );
			r.faces[ side ] = [ sx * ( U.x + TH - H.t ) * I, sx * ( U.x + TH ) * I ]; // [inner, outer]

		}

		sh.lineTo( H.body * I, ( H.bottom + 1.2 ) * I );
		sh.quadraticCurveTo( H.body * I, ( H.bottom + 0.2 ) * I, - 0.12 * I, H.bottom * I );
		sh.closePath();
		const hx = sx * ( U.x + TH - H.t / 2 );
		plate( 'hook', sh, P( hx, 0, hookFaceZ ).addScaledVector( V( - 1, 0, 0 ), - H.t / 2 * I ), V( 0, 0, 1 ), V( 0, 1, 0 ), V( - 1, 0, 0 ), H.t * I, 0.045 * I );

		// fillet weld along the hook plate's inner seam with the upright's front face
		if ( o.welds ) {

			const wx = sx * ( U.x + TH - H.t ), wn = V( - sx, 0, 1 ).normalize();
			const line = [ H.bottom + 0.6, top - 0.15 ].map( ( y ) => ( { p: P( wx, y, hookFaceZ ), n: wn } ) );
			bin.add( 'frame', createWeldBeadGeometry( line, { radius: 0.0022, pitch: 0.0042, step: 0.0021, segments: 6, closed: false, seed: sx } ) );

		}

		// through-bolts with rubber bumpers (inner face head, outer face nut)
		for ( const y of DIM.bumperBoltY ) {

			bolt( P( x - sx * TH, y, U.z ), V( - sx, 0, 0 ), P( x + sx * TH, y, U.z ), { bumper: true, spin: y * 0.1 } );

		}

		anchors.hornMounts.push( P( x + sx * TH, DIM.bumperBoltY[ 1 ], U.z ) );

		// --- upper V member: upright leg -> head tab on the pad beam
		const uv = DIM.upperV;
		const uQ = P( 0, uv.y, uv.endZ ), uP = alignAtFace( P( x, uv.y, 0 ), uQ, ( x - sx * TH ) * I, legZ( uv.y ) * I );
		const uDir = uQ.clone().sub( uP ).normalize();
		const uSide = new THREE.Vector3().crossVectors( uDir, V( 0, 1, 0 ) ).normalize();
		const tabT = 0.375;
		tube( 'frame', [ uP, uQ ], uv.w, uv.h, { side: uSide, startCut: plane( P( x - sx * TH, 0, 0 ), V( 1, 0, 0 ) ), endCut: plane( P( sx * ( DIM.beam.w / 2 + tabT ), 0, 0 ), V( 1, 0, 0 ) ), caps: false, weldStart: true, weldEnd: true, seedW: sx * 3 } );

		// --- angled brace: upright inner face -> top of the upper V member
		const bAt = uP.clone().lerp( uQ, DIM.brace.at );
		const bBot = V( bAt.x, ( uv.y ) * I, bAt.z );
		const bTop = alignAtFace( P( x, DIM.brace.topY, 0 ), bBot, ( x - sx * TH ) * I, U.z * I );
		const bDir = bBot.clone().sub( bTop ).normalize();
		const bSide = new THREE.Vector3().crossVectors( bDir, V( 0, 1, 0 ) ).normalize();
		tube( 'frame', [ bTop, bBot ], DIM.brace.w, DIM.brace.w, { side: bSide, startCut: plane( P( x - sx * TH, 0, 0 ), V( 1, 0, 0 ) ), endCut: plane( P( 0, uv.y + uv.h / 2, 0 ), V( 0, 1, 0 ) ), caps: false, weldStart: true, weldEnd: true, seedW: sx * 5 } );

		// --- lower V member: upright leg -> centre strut
		const lv = DIM.lowerV;
		const lQ = P( 0, lv.y, strutZ( lv.y ) ), lP = alignAtFace( P( x, lv.y, 0 ), lQ, ( x - sx * TH ) * I, legZ( lv.y ) * I );
		const lDir = lQ.clone().sub( lP ).normalize();
		const lSide = new THREE.Vector3().crossVectors( lDir, V( 0, 1, 0 ) ).normalize();
		tube( 'frame', [ lP, lQ ], lv.w, lv.h, { side: lSide, startCut: plane( P( x - sx * TH, 0, 0 ), V( 1, 0, 0 ) ), endCut: plane( P( sx * S.w / 2, 0, 0 ), V( 1, 0, 0 ) ), caps: false, weldStart: true, weldEnd: true, seedW: sx * 7 } );

		// --- bolted head tab on the pad beam side (upper V welded to it)
		const tb = DIM.tab;
		const tabShape = G.roundedRectShape( ( tb.z1 - tb.z0 ) * I, ( tb.y1 - tb.y0 ) * I, 0.3 * I, 5 );
		const tabC = P( sx * DIM.beam.w / 2, ( tb.y0 + tb.y1 ) / 2, ( tb.z0 + tb.z1 ) / 2 );
		// shape in (u = Z, v = Y), normal -X; centre it on the beam side face then push outward
		bin.add( 'frame', G.createPlateGeometry( tabShape, { thickness: tabT * I, bevel: 0.03 * I, bevelSegments: 2 } ), basis( tabC.clone().add( V( sx * tabT / 2 * I, 0, 0 ) ), V( 0, 0, 1 ), V( 0, 1, 0 ), V( - 1, 0, 0 ) ) );
		if ( sx > 0 ) for ( const bz of tb.boltZ ) {

			const by = 13.5;
			bolt( P( DIM.beam.w / 2 + tabT, by, bz ), V( 1, 0, 0 ), P( - ( DIM.beam.w / 2 + tabT ), by, bz ), { spin: bz } );

		}

	}

	// --- centre strut with bolted splice ----------------------------------------------
	{

		const a = V( 0, S.A[ 1 ], S.A[ 0 ] ).multiplyScalar( I ), b = V( 0, S.B[ 1 ], S.B[ 0 ] ).multiplyScalar( I );
		tube( 'frame', [ a, b ], S.w, S.d, { side: V( 1, 0, 0 ), endCut: plane( P( 0, S.B[ 1 ], 0 ), V( 0, 1, 0 ) ), caps: [ true, false ], weldEnd: true, seedW: 11 } );
		bin.add( 'cap', G.createEndCapGeometry( { width: S.w * I, depth: S.d * I, radius: 2 * T11, wall: T11, thickness: capT, plug: 0.01 } ), onSurface( a, sT.clone().negate() ) );
		const len = sB.distanceTo( sA );
		const plateT = 0.375;
		// stepped splice: lower (wider) plate and upper plate per side
		const pieces = [ { s0: 0.56, s1: 0.72, w: 3.9, off: 0.0 }, { s0: 0.72, s1: 0.9, w: 3.3, off: 0.25 } ];
		for ( const sx of [ - 1, 1 ] ) for ( const pc of pieces ) {

			const s0 = pc.s0 * len, s1 = pc.s1 * len;
			const sh = G.roundedRectShape( ( s1 - s0 ) * I, pc.w * I, 0.25 * I, 5 );
			const c = sA.clone().addScaledVector( sT, ( s0 + s1 ) / 2 ).addScaledVector( sM, pc.off );
			const u = sT.clone(), v = sM.clone();
			const n = new THREE.Vector3().crossVectors( u, v ); // +X
			const cw = V( sx * ( S.w / 2 + plateT / 2 ), c.y, c.z ).multiplyScalar( I );
			const m = sx > 0 ? basis( cw, u, v, n ) : basis( cw, v, u, n.clone().negate() );
			const g = G.createPlateGeometry( sx > 0 ? sh : G.roundedRectShape( pc.w * I, ( s1 - s0 ) * I, 0.25 * I, 5 ), { thickness: plateT * I, bevel: 0.03 * I, bevelSegments: 2 } );
			bin.add( 'frame', g, m );
			if ( sx > 0 ) {

				for ( const f of [ 0.3, 0.72 ] ) {

					const sb = s0 + ( s1 - s0 ) * f;
					const across = pc.off + ( f < 0.5 ? - 0.95 : 0.95 );
					const q = sA.clone().addScaledVector( sT, sb ).addScaledVector( sM, across );
					bolt( V( S.w / 2 + plateT, q.y, q.z ).multiplyScalar( I ), V( 1, 0, 0 ), V( - ( S.w / 2 + plateT ), q.y, q.z ).multiplyScalar( I ), { spin: sb } );

				}

			}

		}

	}

	// --- bench section: pad beam, front leg, lower spine ----------------------------------
	const B = DIM.beam;
	const beamY = DIM.pad.top - ( PAD_TOP( { thickness: DIM.pad.thickness, crown: DIM.pad.crown } ) / I ) - B.h / 2; // beam centre (in)
	tube( 'frame', [ P( 0, beamY, B.z0 ), P( 0, beamY, B.z1 ) ], B.w, B.h, { side: V( 1, 0, 0 ) } );
	for ( const [ z, nz ] of [ [ B.z1, 1 ], [ B.z0, - 1 ] ] ) {

		bin.add( 'cap', G.createEndCapGeometry( { width: B.w * I, depth: B.h * I, radius: 2 * T11, wall: T11, thickness: capT, plug: 0.012 } ), onSurface( P( 0, beamY, z ), V( 0, 0, nz ) ) );

	}

	const FL = DIM.frontLeg, beamBot = beamY - B.h / 2;
	tube( 'frame', [ P( 0, footTop, FL.z ), P( 0, beamBot, FL.z ) ], FL.w, FL.d, { side: V( 1, 0, 0 ), caps: false, weldStart: true, weldEnd: true, seedW: 13 } );
	footPlate( 0, DIM.frontFoot.z, DIM.frontFoot.w, DIM.frontFoot.d );

	const SP = DIM.spine;
	const spineStart = P( 0, SP.y, strutZ( SP.y ) );
	tube( 'frame', [ spineStart, P( 0, SP.y, FL.z ) ], SP.w, SP.h, {
		side: V( 1, 0, 0 ),
		startCut: plane( sA.clone().addScaledVector( sM, S.d / 2 ).multiplyScalar( I ), sM ),
		endCut: plane( P( 0, 0, FL.z - FL.d / 2 ), V( 0, 0, 1 ) ),
		caps: false, weldStart: true, weldEnd: true, seedW: 17,
	} );
	// bolts through the front leg (rubber bumper washers, as on the real bench)
	for ( const y of [ SP.y, 2.9 ] ) bolt( P( 0, y, FL.z + FL.d / 2 ), V( 0, 0, 1 ), null, { bumper: true, spin: y } );
	anchors.spotterMounts.push( P( 0, SP.y, FL.z + FL.d / 2 ) );

	// --- pad ---------------------------------------------------------------------------------
	const pd = DIM.pad;
	const padGeo = createUpholsteredPadGeometry( {
		width: pd.width * I, length: pd.length * I, thickness: pd.thickness, crown: pd.crown,
		cornerRadius: 0.032, edgeRadius: 0.022, bottomRadius: 0.006, bulge: 0.002, wrap: 0.03,
	} );
	// pad = vinyl shell + plywood/ABS board underside: two meshes (one finish slot each) in one group
	const [ vinylGeo, boardGeo ] = splitGroups( padGeo );
	const vinyl = finishTag( new THREE.Mesh( vinylGeo ), 'upholstery', { seed: 3 + sd, params: { grain: 1, sheen: 0.45, wear: 0.2, stitch: { offsets: [ - 0.006 ] } } } );
	vinyl.name = 'pad (vinyl)';
	const board = finishTag( new THREE.Mesh( boardGeo ), 'rubber', { seed: 9 + sd, params: { roughness: 0.62 } } );
	board.name = 'pad (board)';
	const pad = new THREE.Group();
	pad.name = 'pad';
	pad.add( vinyl, board );
	pad.position.set( 0, ( beamY + B.h / 2 ) * I, ( pd.z0 + pd.length / 2 ) * I );
	pad.traverse( ( m ) => {

		if ( m.isMesh ) m.castShadow = m.receiveShadow = true;

	} );
	anchors.padTop = P( 0, pd.top, pd.z0 + pd.length / 2 );

	// --- assemble -------------------------------------------------------------------------
	for ( const mesh of bin.meshes( 'frame', tags ) ) root.add( mesh );
	root.add( pad );
	root.userData.anchors = anchors;
	return initFinish( root, meta, finishSpec( o ) );

}
