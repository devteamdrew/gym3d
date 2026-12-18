// Olympic Decline Bench, in the style of a commercial Olympic decline bench, the third member of the Olympic bench set (flat, incline).
//
// Head frame (platinum powder coat): two 3"x3" uprights, vertical above a radiused
// bend, legs kicking back onto rubber-padded foot plates; black polymer bar-catch
// plates (three hooks each, opening toward the leg end) bolted to the uprights'
// outer faces, through-bolts with rubber bumpers on the inner faces; upper V
// members from the uprights to bolted tabs at the head end of the pad rail;
// angled braces; lower V members that sweep into one floor spine (curved Y).
// Bench section: one 3"x2" pad rail on the 15-degree decline (head end LOW, leg
// end high) carrying the back pad and the seat pad, a raked middle post, a pair
// of rear legs with a bolted top crossbar and a bolted foot plate.
// Leg hold (moves with options.legHoldPosition, pop-pin hole row in the rail):
// sleeve on UHMW strips, side plates, spring pop-pin, post, pivot hub with
// black caps, twin ankle rollers on a cross axle carried by a bent round tube
// that rises into a black grip, and a knee/thigh plate (two pads on a bolted
// steel strap) on its own arm. Bolts / washers / nuts at every bolted joint,
// plastic end caps on open tubes, weld beads at welded joints.
//
// Origin floor centre, Y up, +Z = leg end (front), metres. Static geometry is
// merged per material key (few draw calls); the leg hold is its own group.
//
// Colours and finishes go through the universal finish system (src/core/finish.js,
// CONVENTIONS.md "Finishes"): no mesh owns a material, every mesh is tagged with a slot
//   frame (platinum powder coat)   accent (black polymer bar-catch plates)
//   upholstery (pads, rollers)   hardware (bolts, nuts, washers, roller end caps)
//   metal (pop-pin housing, roller axle)   rubber (feet, bumpers, knobs, grip, pad boards)
//   plastic (end caps, UHMW slide strips)
// and initFinish() assigns the materials. Defaults live in meta.json (defaultFinish).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish, parseFinishSpec } from '../../core/finish.js';
import { createUpholsteredPadGeometry } from '../_shared/upholstered-pad.js';
import { createSweptTubeGeometry, bentPath, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import meta from './meta.json';

const I = G.INCH;
const T11 = G.GAUGE[ 11 ];
const D2R = Math.PI / 180;

/** Real-world dimensions (metres). Values are tagged SOURCE (published) or ESTIMATED. */
export const DIM = {
	length: 70 * I, // overall depth (Z)            SOURCE
	width: 52 * I, // overall width (X)             SOURCE
	height: 51 * I, // overall height (Y)           SOURCE
	tube: 3 * I,
	brace: 2 * I,
	upright: { x: 22.75 * I, z: - 0.724, cornerY: 0.40, bendR: 0.30, kick: 0.095 },
	foot: { rubber: 0.004, plate: 0.375 * I, upright: [ 0.157, 0.132 ], rear: [ 0.095, 0.14 ] }, // plate sizes; rubber pads 4 mm larger all round
	hook: { t: 0.5 * I, proud: 0.008, contacts: [ 0.926, 0.786, 0.646 ], rp: 0.0165, bottom: 0.50, lip: 60 }, // lip = finger angle above horizontal (deg)
	boltY: [ 1.19, 0.87, 0.585 ], // through-bolts (plate + upright), rubber bumpers inside
	openHoles: [ [ 1.105, 0.0085 ], [ 1.045, 0.0055 ] ], // [y, r] plain holes through plate + upright
	decline: 15, // degrees, head end low
	pad: { headZ: - 0.665, headY: 0.395, width: 0.30, thickness: 0.075, crown: 0.008, back: 0.66, gap: 0.025, seat: 0.40 },
	rail: { width: 3 * I, depth: 2 * I, s0: 0.02 },
	upperV: { w: 2 * I, h: 2.5 * I, y: 0.30, at: 0.045 },
	braceTopY: 0.60,
	lowerV: { w: 3 * I, h: 2 * I, y: 0.18, cornerZ: - 0.45, bendR: 0.15 },
	midPost: { w: 2 * I, d: 3 * I, z0: - 0.17, z1: - 0.215 },
	rearLeg: { x: 0.085, w: 2 * I, d: 3 * I, z0: 0.335, z1: 0.305 },
	legHold: { holes: 4, pitch: 1.5 * I, farZ: 0.68, sleeve: 0.13, hubH: 0.11, strip: 0.25 * I, stripW: 2.5 * I },
	roller: { r: 0.075, x0: 0.035, x1: 0.235, at: [ 0.06, - 0.11 ] }, // at = [dy, dz] from the hub
	knee: { tilt: 55, base: [ 0.10, 0.15 ], padW: 0.20, padL: 0.17, padT: 0.08, padX: 0.125, strapL: 0.46, strapW: 2 * I, strapT: 0.375 * I },
};

export const DEFAULTS = {
	legHoldPosition: 1, // pop-pin hole index, 0 = nearest the seat .. 3 = farthest
	wear: 0.1,
	welds: true,
	seed: 0,
};

// ---------------------------------------------------------------------------------
// helpers

const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );

/** Matrix from an origin and a basis (u -> local X, v -> local Y, n -> local Z). */
const basis = ( o, u, v, n ) => new THREE.Matrix4().makeBasis( u, v, n ).setPosition( o );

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

/** Basis for a +Y-built part whose local Y runs along `axis` and local X along `side`. */
function alongAxis( origin, axis, side ) {

	const yv = axis.clone().normalize();
	const xv = side.clone().addScaledVector( yv, - side.dot( yv ) ).normalize();
	const zv = new THREE.Vector3().crossVectors( xv, yv );
	return basis( origin, xv, yv, zv );

}

/** Collects geometries per material key and merges them. */
class Bin {

	constructor() {

		this.map = new Map();

	}

	add( key, geo, matrix ) {

		if ( matrix ) geo.applyMatrix4( matrix );
		for ( const k of Object.keys( geo.attributes ) ) if ( ! [ 'position', 'normal', 'uv' ].includes( k ) ) geo.deleteAttribute( k );
		if ( ! geo.attributes.uv ) geo.setAttribute( 'uv', new THREE.Float32BufferAttribute( new Float32Array( geo.attributes.position.count * 2 ), 2 ) );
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

	const ring = ( od, id, th ) => G.revolveProfile( [ [ id / 2, 0 ], [ od / 2 - th * 0.25, 0 ], [ od / 2, th * 0.35 ], [ od / 2, th ], [ id / 2, th ] ], { segments: 18, closed: true, creaseAngle: 40 } );
	return {
		head: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.3125 * I } ),
		lockWasher: ring( 0.87 * I, 0.53 * I, 0.125 * I ),
		flatWasher: ring( 1.06 * I, 0.53 * I, 0.1 * I ),
		nut: G.createHexNutGeometry( { acrossFlats: 0.75 * I, height: 0.4375 * I, boreRadius: 0.25 * I } ),
		stub: G.createChamferedCylinderGeometry( { radius: 0.245 * I, length: 0.3 * I, chamfer: 0.03 * I, center: false, segments: 14 } ),
		bumper: G.revolveProfile( [ [ 0.27 * I, 0 ], [ 0.66 * I, 0 ], [ 0.7 * I, 0.06 * I ], [ 0.68 * I, 0.17 * I ], [ 0.6 * I, 0.22 * I ], [ 0.27 * I, 0.22 * I ] ], { segments: 28, closed: true, creaseAngle: 50 } ),
		// small pan-head screw (polymer hook plates, UHMW strips)
		screw: G.revolveProfile( [ [ 0, 0 ], [ 0.0052, 0 ], [ 0.0054, 0.0008 ], [ 0.0046, 0.0026 ], [ 0.0026, 0.0034 ], [ 0, 0.0035 ] ], { segments: 16, creaseAngle: 45 } ),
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

/** Round tube swept along a planar polyline (parallel-transport frames), open ends. */
function roundTubeGeometry( points, radius, radial = 20 ) {

	const n = points.length;
	const T = points.map( ( p, i ) => {

		const a = points[ Math.max( 0, i - 1 ) ], b = points[ Math.min( n - 1, i + 1 ) ];
		return b.clone().sub( a ).normalize();

	} );
	// first normal: any perpendicular, then transport
	let nrm = Math.abs( T[ 0 ].x ) < 0.9 ? V( 1, 0, 0 ) : V( 0, 1, 0 );
	nrm.addScaledVector( T[ 0 ], - nrm.dot( T[ 0 ] ) ).normalize();
	const pos = [], nor = [], uv = [], idx = [];
	let len = 0;
	for ( let i = 0; i < n; i ++ ) {

		if ( i > 0 ) {

			len += points[ i ].distanceTo( points[ i - 1 ] );
			const q = new THREE.Quaternion().setFromUnitVectors( T[ i - 1 ], T[ i ] );
			nrm.applyQuaternion( q ).addScaledVector( T[ i ], - nrm.dot( T[ i ] ) ).normalize();

		}

		const bin = new THREE.Vector3().crossVectors( T[ i ], nrm );
		for ( let k = 0; k <= radial; k ++ ) {

			const a = ( k / radial ) * Math.PI * 2;
			const d = nrm.clone().multiplyScalar( Math.cos( a ) ).addScaledVector( bin, Math.sin( a ) );
			const p = points[ i ].clone().addScaledVector( d, radius );
			pos.push( p.x, p.y, p.z );
			nor.push( d.x, d.y, d.z );
			uv.push( ( k / radial ) * Math.PI * 2 * radius, len );

		}

	}

	for ( let i = 0; i < n - 1; i ++ ) for ( let k = 0; k < radial; k ++ ) {

		const a = i * ( radial + 1 ) + k, b = a + radial + 1;
		idx.push( a, b, a + 1, a + 1, b, b + 1 );

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	return g;

}

/** options.finish with the colour shorthands folded in (an explicit finish slot patch merges over them). */
function finishSpec( o ) {

	const sh = {};
	if ( o.frameColor !== undefined ) sh.frame = { color: o.frameColor };
	if ( o.padColor !== undefined ) sh.upholstery = { color: o.padColor };
	if ( o.hookPlateColor !== undefined ) sh.accent = { color: o.hookPlateColor };
	if ( ! Object.keys( sh ).length ) return o.finish;
	const f = parseFinishSpec( o.finish );
	const out = f.preset !== undefined ? { preset: f.preset } : {};
	for ( const [ k, v ] of Object.entries( sh ) ) out[ k ] = v;
	for ( const [ k, v ] of Object.entries( f.slots ) ) out[ k ] = out[ k ] && v && typeof v === 'object' && ! v.isColor ? { ...out[ k ], ...v } : v;
	return out;

}

/**
 * @param {object} [options]
 * @param {string|object} [options.finish]  finish spec: preset name ('Stealth Black'), per-slot patch ({ frame: '#c4471c', accent: 'chrome' }) or both; slots: frame, accent, upholstery, hardware, metal, rubber, plastic
 * @param {THREE.ColorRepresentation} [options.frameColor]     shorthand for finish.frame colour (default platinum 0x8f9398)
 * @param {THREE.ColorRepresentation} [options.padColor]       shorthand for finish.upholstery colour (default black)
 * @param {THREE.ColorRepresentation} [options.hookPlateColor] shorthand for finish.accent colour (black polymer bar-catch plates)
 * @param {number} [options.legHoldPosition=1] pop-pin hole index along the rail, 0 (nearest the seat) .. 3 (farthest)
 * @param {number} [options.wear=0.1]  powder-coat edge wear 0..1
 * @param {boolean} [options.welds=true] weld beads at welded joints
 * @param {number} [options.seed=0]    varies the procedural surface patterns
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const LH = DIM.legHold;
	const legHoldPosition = Math.min( LH.holes - 1, Math.max( 0, Math.round( o.legHoldPosition ) ) );

	const root = new THREE.Group();
	root.name = 'olympic-decline-bench';
	root.userData.options = { ...o, legHoldPosition };
	const sd = o.seed * 17;

	// --- finish slots (the finish system owns the materials; colours: meta.defaultFinish) ----
	const tags = {
		frame: [ 'frame', { seed: 1 + sd, params: { roughness: 0.46, sheen: 0.45, wear: o.wear } } ],
		hookPlate: [ 'accent', { seed: 2 + sd, params: { roughness: 0.62, peel: 0.6, sheen: 0.15, wear: 0 } } ],
		zinc: [ 'hardware', { seed: 4 + sd } ],
		housing: [ 'metal', { seed: 4 + sd } ],
		rubber: [ 'rubber', { seed: 5 + sd } ],
		bumper: [ 'rubber', { seed: 6 + sd, params: { roughness: 0.5 } } ],
		knob: [ 'rubber', { seed: 10 + sd, params: { roughness: 0.38 } } ],
		cap: [ 'plastic', { seed: 6 + sd, params: { roughness: 0.5 } } ],
		uhmw: [ 'plastic', { seed: 8 + sd } ],
	};
	const vinylParams = { grain: 1, sheen: 0.45, wear: 0.2, stitch: { offsets: [ - 0.006 ] } };

	/** Pad = vinyl shell + board underside: two meshes (upholstery / rubber slots) in one group. */
	function padMesh( geo, name, seed ) {

		const [ shellGeo, boardGeo ] = splitGroups( geo );
		const g = new THREE.Group();
		g.name = name;
		g.add( finishTag( new THREE.Mesh( shellGeo ), 'upholstery', { seed: seed + sd, params: vinylParams } ), finishTag( new THREE.Mesh( boardGeo ), 'rubber', { seed: 23 + sd, params: { roughness: 0.66 } } ) );
		g.children[ 0 ].name = `${name} (vinyl)`;
		g.children[ 1 ].name = `${name} (board)`;
		g.traverse( ( m ) => {

			if ( m.isMesh ) m.castShadow = m.receiveShadow = true;

		} );
		return g;

	}

	const hw = hardwareKit();

	// --- bin-bound helpers --------------------------------------------------------------
	/** Bolt head (+ flat + lock washer, optional rubber bumper) on a surface; optional washer + nut + stub on the far side. */
	function bolt( bin, p, n, far, opt = {} ) {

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
			let f = far.clone();
			if ( opt.farBumper ) {

				bin.add( 'bumper', hw.bumper.clone(), onSurface( f, fn ) );
				f = f.clone().addScaledVector( fn, 0.22 * I );

			}

			bin.add( 'zinc', hw.flatWasher.clone(), onSurface( f, fn ) );
			bin.add( 'zinc', hw.nut.clone(), onSurface( f.clone().addScaledVector( fn, 0.1 * I ), fn, 0.5 + ( opt.spin ?? 0 ) ) );
			bin.add( 'zinc', hw.stub.clone(), onSurface( f.clone().addScaledVector( fn, ( 0.1 + 0.4375 - 0.05 ) * I ), fn ) );

		}

	}

	/**
	 * Flat plate from a 2D outline (metres) laid on a face. origin: outline (0,0) on the face;
	 * u, v: outline axes; n: face normal (plate grows along n). holes: [[a, b, r]].
	 */
	function plate( bin, key, pts, origin, u, v, n, thick, holes = [], bevel = 0.0008, curve = 16 ) {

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
		const g = G.createPlateGeometry( shape, { thickness: thick, bevel, bevelSegments: 2, curveSegments: curve } );
		bin.add( key, g, basis( origin.clone().addScaledVector( n, thick / 2 ), uu, v, n ) );

	}

	/** Straight createTubeGeometry from `start` along `axis` (unit) for `length`, width along `side`. */
	function tube( bin, key, start, axis, side, opts ) {

		bin.add( key, G.createTubeGeometry( { wall: T11, ...opts } ), alongAxis( start, axis, side ) );

	}

	/** Straight swept member between a and b with optional cut planes and caps. */
	function member( bin, key, a, b, w, d, side, cutStart, cutEnd, caps = {} ) {

		bin.add( key, createSweptTubeGeometry( { points: [ a, b ], width: w, depth: d, side, cutStart, cutEnd, capStart: caps.start, capEnd: caps.end } ) );

	}

	/** Weld bead round a tube (axis through origin) where it meets a plane. */
	function weld( bin, origin, dir, side, w, d, plane, r = 0.003 ) {

		if ( ! o.welds ) return;
		bin.add( 'frame', createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius: 2 * T11, plane } ), { radius: r, pitch: 0.0045, segments: 6 } ) );

	}

	function endCap( bin, at, axis, side, w, d ) {

		bin.add( 'cap', G.createEndCapGeometry( { width: w, depth: d, wall: T11, radius: 2 * T11 } ), alongAxis( at, axis, side ) );

	}

	/** Foot plate (3/8", two anchor holes) on a slightly larger rubber pad. */
	const FT = DIM.foot;
	const footTop = FT.rubber + FT.plate;
	function footPlate( bin, cx, cz, w, d ) {

		const shape = G.roundedRectShape( w, d, 0.008, 6 );
		for ( const hx of [ - 1, 1 ] ) shape.holes.push( G.circlePath( 0.0072, hx * ( w / 2 - 0.022 ), 0 ) );
		const g = G.createPlateGeometry( shape, { thickness: FT.plate, bevel: 0.0012, bevelSegments: 2, curveSegments: 12 } );
		g.rotateX( Math.PI / 2 );
		bin.add( 'frame', g, new THREE.Matrix4().makeTranslation( cx, FT.rubber + FT.plate / 2, cz ) );
		const r = G.createBevelBoxGeometry( { width: w + 0.008, height: d + 0.008, depth: FT.rubber, radius: 0.0016, segments: 3 } );
		r.rotateX( Math.PI / 2 );
		bin.add( 'rubber', r, new THREE.Matrix4().makeTranslation( cx, FT.rubber / 2, cz ) );

	}

	const frame = new Bin();
	const TB = DIM.tube, TH = TB / 2;
	const U = DIM.upright;
	const capT = 0.004;
	const plateTop = { point: V( 0, footTop, 0 ), normal: Y };

	// ===================================================================================
	// Decline geometry: pad top line, rail
	// ===================================================================================
	const a = DIM.decline * D2R;
	const dP = V( 0, Math.sin( a ), Math.cos( a ) ); // along the pads toward the leg end (rising)
	const nP = V( 0, Math.cos( a ), - Math.sin( a ) ); // pad normal (up, tilted toward the head)
	const PD = DIM.pad;
	const A = V( 0, PD.headY, PD.headZ ); // top edge line at the head end of the back pad
	const R = DIM.rail;
	const railOff = PD.thickness + R.depth / 2;
	const railC = ( s ) => A.clone().addScaledVector( dP, s ).addScaledVector( nP, - railOff );
	const railUnder = { point: A.clone().addScaledVector( nP, - ( PD.thickness + R.depth ) ), normal: nP.clone() };
	const railTopPlane = { point: A.clone().addScaledVector( nP, - PD.thickness ), normal: nP.clone() };
	/** y of the rail underside plane at a given z. */
	const yRailUnder = ( z ) => railUnder.point.y - ( nP.z * ( z - railUnder.point.z ) ) / nP.y;
	/** s of the rail centre line at a given z. */
	const sAtZ = ( z ) => ( z - railC( 0 ).z ) / dP.z;
	const hitPlane = ( p, d, pl ) => p.clone().addScaledVector( d, pl.point.clone().sub( p ).dot( pl.normal ) / d.dot( pl.normal ) );
	// rail end: the end cap's lowest corner reaches exactly the published 70" depth
	const s1 = ( DIM.length / 2 - capT * dP.z - ( R.depth / 2 ) * Math.abs( nP.z ) - railC( 0 ).z ) / dP.z;

	// ===================================================================================
	// Uprights + polymer bar-catch plates
	// ===================================================================================
	const lean = Math.atan( U.kick / ( U.cornerY - footTop ) );
	const tlen = U.bendR * Math.tan( lean / 2 );
	const straightY = U.cornerY + tlen + 0.01; // createTubeGeometry part starts here
	const footZ = U.z - U.kick;
	const legZ = ( y ) => ( y >= U.cornerY ? U.z : U.z - ( U.cornerY - y ) * Math.tan( lean ) ); // leg centre z (polyline)
	const uprightTop = DIM.height - capT;
	const HK = DIM.hook;
	const r0 = U.z - TH; // upright rear face z: plate outline u = 0
	const uB = TB + HK.proud; // plate body front edge (u)
	const hookAt = ( contactY ) => {

		const rp = HK.rp, uc = uB + rp + 0.003, yc = contactY + rp;
		return { rp, uc, yc };

	};
	const barRestPts = []; // per hook: contact u,y

	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * U.x;
		const outerN = V( sx, 0, 0 ), innerN = V( - sx, 0, 0 );
		// vertical part with real holes on both side faces
		const holeRel = ( y ) => y - straightY;
		tube( frame, 'frame', V( x, straightY, U.z ), Y, X, {
			width: TB, depth: TB, length: uprightTop - straightY,
			holes: [
				{ faces: [ 'left', 'right' ], diameter: 0.5625 * I, positions: DIM.boltY.map( holeRel ) },
				...DIM.openHoles.map( ( [ y, r ] ) => ( { faces: [ 'left', 'right' ], diameter: 2 * r, positions: [ holeRel( y ) ] } ) ),
			],
		} );
		endCap( frame, V( x, uprightTop, U.z ), Y, X, TB, TB );
		// bend + leaning leg, cut flat onto the foot plate
		const path = bentPath( [ V( x, straightY, U.z ), V( x, U.cornerY, U.z ), V( x, 0, U.z - U.cornerY * Math.tan( lean ) ) ], U.bendR, 12 );
		frame.add( 'frame', createSweptTubeGeometry( { points: path, width: TB, depth: TB, side: X, cutEnd: plateTop } ) );
		footPlate( frame, x, footZ, ...FT.upright );
		weld( frame, V( x, 0, U.z - U.cornerY * Math.tan( lean ) ), V( 0, 1, Math.tan( lean ) ).normalize(), X, TB, TB, plateTop );

		// --- black polymer bar-catch plate on the outer face: rear edge flush with the rear face
		const top = uprightTop;
		const pts = [ [ 0, top ], [ uB - 0.006, top ], [ uB, top - 0.006 ] ];
		for ( const cy of HK.contacts ) {

			const { rp, uc, yc } = hookAt( cy );
			pts.push( [ uB, yc + 0.03 ] );
			// round pocket 180 -> 340 deg in 10-deg steps: vertex 9 is the exact bottom (the bar's contact)
			for ( let i = 0; i <= 16; i ++ ) {

				const th = ( 180 + 10 * i ) * D2R;
				pts.push( [ uc + rp * Math.cos( th ), yc + rp * Math.sin( th ) ] );

			}

			// finger: the lip rises up-forward at HK.lip deg to a rounded tip, its front face runs
			// back down parallel to the lip into the plate body (well clear of the pocket below)
			const la = HK.lip * D2R, d = [ Math.cos( la ), Math.sin( la ) ], nf = [ Math.sin( la ), - Math.cos( la ) ];
			const e = pts[ pts.length - 1 ];
			const k = ( yc + 0.03 - e[ 1 ] ) / d[ 1 ];
			const tA = [ e[ 0 ] + d[ 0 ] * k, e[ 1 ] + d[ 1 ] * k ], tr = 0.0065;
			const tc = [ tA[ 0 ] + nf[ 0 ] * tr, tA[ 1 ] + nf[ 1 ] * tr ];
			for ( let i = 1; i <= 8; i ++ ) {

				const ph = ( Math.PI * i ) / 8;
				pts.push( [ tc[ 0 ] - nf[ 0 ] * tr * Math.cos( ph ) + d[ 0 ] * tr * Math.sin( ph ), tc[ 1 ] - nf[ 1 ] * tr * Math.cos( ph ) + d[ 1 ] * tr * Math.sin( ph ) ] );

			}

			const tB = pts[ pts.length - 1 ];
			const kb = ( tB[ 0 ] - uB ) / d[ 0 ];
			pts.push( [ tB[ 0 ] - d[ 0 ] * kb * 0.85, tB[ 1 ] - d[ 1 ] * kb * 0.85 ] );
			pts.push( [ uB + 0.002, tB[ 1 ] - d[ 1 ] * kb - 0.004 ] );

			if ( sx < 0 ) barRestPts.push( { u: uc, y: cy } );

		}

		pts.push( [ uB, HK.bottom + 0.035 ], [ uB - 0.035, HK.bottom ], [ 0, HK.bottom ] );
		const ph = [ ...DIM.boltY.map( ( y ) => [ TH, y, 0.29 * I ] ), ...DIM.openHoles.map( ( [ y, r ] ) => [ TH, y, r ] ) ];
		plate( frame, 'hookPlate', pts, V( x + sx * TH, 0, r0 ), Z, Y, outerN, HK.t, ph, 0.0022, 20 );
		// small pan-head screws by each hook (moulded insert screws)
		for ( const cy of HK.contacts ) {

			const { yc } = hookAt( cy );
			for ( const [ u, y ] of [ [ 0.064, yc + 0.052 ], [ 0.02, yc - 0.02 ] ] ) frame.add( 'zinc', hw.screw.clone(), onSurface( V( x + sx * ( TH + HK.t ), y, r0 + u ), outerN, y * 40 ) );

		}

		// through-bolts: head on the plate, nut + rubber bumper on the inner face
		for ( const y of DIM.boltY ) {

			bolt( frame, V( x + sx * ( TH + HK.t ), y, U.z ), outerN, V( x - sx * TH, y, U.z ), { farBumper: true, spin: y * 3 } );

		}

	}

	const innerX = U.x - TH;

	// ===================================================================================
	// Pad rail (one 3"x2" tube, head end at the uprights, leg-hold zone past the seat)
	// ===================================================================================
	const s0 = R.s0;
	const holeS = Array.from( { length: LH.holes }, ( _, i ) => sAtZ( LH.farZ ) - ( LH.holes - 1 - i ) * LH.pitch );
	tube( frame, 'frame', railC( s0 ), dP, X, {
		width: R.width, depth: R.depth, length: s1 - s0,
		holes: [ { faces: [ 'left', 'right' ], diameter: 0.0175, positions: holeS.map( ( s ) => s - s0 ) } ],
	} );
	endCap( frame, railC( s0 ), dP.clone().negate(), X, R.width, R.depth );
	endCap( frame, railC( s1 ), dP, X, R.width, R.depth );

	// UHMW slide strips (top + bottom) over the leg-hold zone, with pan-head screws at the ends
	const stripS0 = holeS[ 0 ] - LH.sleeve / 2 - 0.03, stripS1 = s1 - 0.025;
	for ( const sgn of [ 1, - 1 ] ) {

		const c = railC( ( stripS0 + stripS1 ) / 2 ).addScaledVector( nP, sgn * ( R.depth / 2 + LH.strip / 2 ) );
		frame.add( 'uhmw', G.createBevelBoxGeometry( { width: LH.stripW, height: stripS1 - stripS0, depth: LH.strip, radius: 0.0015 } ), basis( c, X, dP, nP.clone().negate() ) );
		for ( const s of [ stripS0 + 0.014, stripS1 - 0.014 ] ) {

			const p = railC( s ).addScaledVector( nP, sgn * ( R.depth / 2 + LH.strip ) );
			frame.add( 'zinc', hw.screw.clone(), onSurface( p, nP.clone().multiplyScalar( sgn ), s * 50 ) );

		}

	}

	// ===================================================================================
	// Pads: back pad (head end) + seat pad on the rail top
	// ===================================================================================
	const pads = [];
	for ( const [ name, sA, len, seed ] of [ [ 'back-pad', 0, PD.back, 3 ], [ 'seat-pad', PD.back + PD.gap, PD.seat, 7 ] ] ) {

		const g = createUpholsteredPadGeometry( { width: PD.width, length: len, thickness: PD.thickness, crown: PD.crown, cornerRadius: 0.032, edgeRadius: 0.022, bottomRadius: 0.006, bulge: 0.002, wrap: 0.03 } );
		const mesh = padMesh( g, name, seed );
		const centre = A.clone().addScaledVector( dP, sA + len / 2 ).addScaledVector( nP, - PD.thickness );
		mesh.applyMatrix4( basis( centre, X, nP, dP ) );
		pads.push( mesh );

	}

	// ===================================================================================
	// Upper V members (upright -> bolted tabs at the rail head) + angled braces
	// ===================================================================================
	const UV = DIM.upperV;
	const tabT = 0.375 * I;
	const tabS = [ s0 + 0.004, s0 + 0.17 ];
	const qZ = railC( s0 + UV.at ).z;
	for ( const sx of [ - 1, 1 ] ) {

		// tab on the rail side face
		const p1 = railC( tabS[ 0 ] ).addScaledVector( nP, R.depth / 2 - 0.005 ), p2 = railC( tabS[ 1 ] ).addScaledVector( nP, R.depth / 2 - 0.005 );
		const yB = UV.y - UV.h / 2 - 0.018;
		const tab = [ [ p1.z, p1.y ], [ p2.z, p2.y ], [ p2.z + 0.012, yB + 0.03 ], [ p2.z - 0.02, yB ], [ p1.z, yB ] ];
		const bS = [ s0 + 0.105, s0 + 0.14 ].map( ( s ) => railC( s ) );
		plate( frame, 'frame', tab, V( sx * R.width / 2, 0, 0 ), Z, Y, V( sx, 0, 0 ), tabT, bS.map( ( p ) => [ p.z, p.y, 0.29 * I ] ), 0.001 );
		if ( sx > 0 ) for ( const p of bS ) bolt( frame, V( R.width / 2 + tabT, p.y, p.z ), X, V( - R.width / 2 - tabT, p.y, p.z ), { spin: p.z * 9 } );

		// upper V member
		const P0 = V( sx * innerX, UV.y, legZ( UV.y ) ), Q = V( sx * ( R.width / 2 + tabT ), UV.y, qZ );
		const dir = Q.clone().sub( P0 ).normalize();
		const side = new THREE.Vector3().crossVectors( dir, Y ).normalize();
		const cutA = { point: P0.clone(), normal: V( sx, 0, 0 ) }, cutB = { point: Q.clone(), normal: V( sx, 0, 0 ) };
		member( frame, 'frame', P0.clone().addScaledVector( dir, - 0.02 ), Q.clone().addScaledVector( dir, 0.02 ), UV.w, UV.h, side, cutA, cutB );
		weld( frame, P0, dir, side, UV.w, UV.h, cutA, 0.0028 );
		weld( frame, Q, dir, side, UV.w, UV.h, cutB, 0.0028 );

		// angled brace: upright inner face -> top of the upper V member (40 % along)
		const at = P0.clone().lerp( Q, 0.4 );
		const bBot = V( at.x, UV.y + UV.h / 2, at.z );
		const bTop = V( sx * innerX, DIM.braceTopY, U.z );
		const bDir = bBot.clone().sub( bTop ).normalize();
		const bSide = new THREE.Vector3().crossVectors( bDir, Y ).normalize();
		const cT = { point: bTop.clone(), normal: V( sx, 0, 0 ) }, cB = { point: bBot.clone(), normal: Y.clone() };
		member( frame, 'frame', bTop.clone().addScaledVector( bDir, - 0.03 ), bBot.clone().addScaledVector( bDir, 0.03 ), DIM.brace, DIM.brace, bSide, cT, cB );
		weld( frame, bTop, bDir, bSide, DIM.brace, DIM.brace, cT, 0.0026 );
		weld( frame, bBot, bDir, bSide, DIM.brace, DIM.brace, cB, 0.0026 );

	}

	// ===================================================================================
	// Lower V arms sweeping into the floor spine (curved Y), middle post, rear legs
	// ===================================================================================
	const LV = DIM.lowerV;
	const RL = DIM.rearLeg;
	let merge = null;
	for ( const sx of [ - 1, 1 ] ) {

		const P0 = V( sx * innerX, LV.y, legZ( LV.y ) );
		const Q = V( 0, LV.y, LV.cornerZ );
		const pathFull = bentPath( [ P0.clone().add( V( sx * 0.02, 0, 0 ) ), Q, Q.clone().add( V( 0, 0, 1 ) ) ], LV.bendR, 16 );
		const path = pathFull.slice( 0, - 1 );
		merge = path[ path.length - 1 ].clone();
		const cutA = { point: P0.clone(), normal: V( sx, 0, 0 ) };
		frame.add( 'frame', createSweptTubeGeometry( { points: path, width: LV.h, depth: LV.w, side: Y, cutStart: cutA } ) );
		const d0 = path[ 1 ].clone().sub( path[ 0 ] ).normalize();
		weld( frame, P0, d0, Y, LV.h, LV.w, cutA, 0.003 );

	}

	// rear legs (2"x3"), slightly raked
	const legTopY = yRailUnder( RL.z1 ) - DIM.brace; // under the 2"x2" crossbar
	const cbY = legTopY + DIM.brace / 2;
	const rearLegZ = ( y ) => RL.z0 + ( RL.z1 - RL.z0 ) * ( y - footTop ) / ( legTopY - footTop );
	const legAxis = V( 0, legTopY - footTop, RL.z1 - RL.z0 ).normalize();
	const legFrontN = new THREE.Vector3().crossVectors( X, legAxis ).normalize(); // +Z-ish face normal
	const legFront = ( y ) => V( 0, y, rearLegZ( y ) ).addScaledVector( legFrontN, RL.d / 2 );
	const bPlateT = 0.375 * I;
	const bPlane = { point: legFront( LV.y ), normal: legFrontN.clone() };

	// spine: merge point -> back face of the bolted plate on the rear legs' front faces
	{

		const end = hitPlane( merge, Z, bPlane );
		frame.add( 'frame', createSweptTubeGeometry( { points: [ merge, end ], width: LV.h, depth: LV.w, side: Y, cutEnd: bPlane } ) );
		weld( frame, end, Z, Y, LV.h, LV.w, bPlane, 0.003 );

	}

	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * RL.x;
		const a0 = V( x, footTop, RL.z0 ), a1 = V( x, legTopY, RL.z1 );
		member( frame, 'frame', a0, a1, RL.w, RL.d, X, plateTop, { point: a1, normal: Y } );
		weld( frame, a0, legAxis, X, RL.w, RL.d, plateTop, 0.0028 );
		weld( frame, a1, legAxis, X, RL.w, RL.d, { point: a1, normal: Y }, 0.0028 );
		footPlate( frame, x, RL.z0, ...FT.rear );

	}

	// top crossbar (2"x2") under the rail, tabs up the rail sides, two bolts through the rail
	{

		const halfX = RL.x + RL.w / 2;
		// welded-closed ends, flush with the legs' outer faces
		frame.add( 'frame', createSweptTubeGeometry( { points: [ V( - halfX, cbY, RL.z1 ), V( halfX, cbY, RL.z1 ) ], width: DIM.brace, depth: DIM.brace, side: Z, capStart: true, capEnd: true } ) );
		const yb = cbY + DIM.brace / 2;
		const zA = RL.z1 - 0.05, zB = RL.z1 + 0.05;
		const topA = railC( sAtZ( zA ) ).addScaledVector( nP, R.depth / 2 - 0.006 ), topB = railC( sAtZ( zB ) ).addScaledVector( nP, R.depth / 2 - 0.006 );
		const tabPts = [ [ zA, yb ], [ zB, yb ], [ zB, topB.y ], [ zA, topA.y ] ];
		const bp = [ RL.z1 - 0.025, RL.z1 + 0.025 ].map( ( z ) => railC( sAtZ( z ) ) );
		for ( const sx of [ - 1, 1 ] ) plate( frame, 'frame', tabPts, V( sx * R.width / 2, 0, 0 ), Z, Y, V( sx, 0, 0 ), tabT, bp.map( ( p ) => [ p.z, p.y, 0.29 * I ] ), 0.001 );
		for ( const p of bp ) bolt( frame, V( R.width / 2 + tabT, p.y, p.z ), X, V( - R.width / 2 - tabT, p.y, p.z ), { spin: p.z * 7 } );

	}

	// bolted plate across the rear legs' front faces (spine welded behind it), bumper bolts
	{

		const c = legFront( LV.y );
		const w = 2 * ( RL.x + RL.w / 2 ) + 0.01, h = 0.09;
		plate( frame, 'frame', [ [ - w / 2, - h / 2 ], [ w / 2, - h / 2 ], [ w / 2, h / 2 ], [ - w / 2, h / 2 ] ], c, X, legAxis, legFrontN, bPlateT, [ - 1, 1 ].map( ( sx ) => [ sx * RL.x, 0, 0.29 * I ] ), 0.001 );
		for ( const sx of [ - 1, 1 ] ) {

			const p = c.clone().add( V( sx * RL.x, 0, 0 ) ).addScaledVector( legFrontN, bPlateT );
			const far = c.clone().add( V( sx * RL.x, 0, 0 ) ).addScaledVector( legFrontN, - RL.d );
			bolt( frame, p, legFrontN, far, { bumper: true, spin: sx } );

		}

	}

	// middle post: spine top -> rail underside, top raked toward the head
	{

		const MP = DIM.midPost;
		const yS = LV.y + LV.h / 2;
		const b0 = V( 0, yS, MP.z0 );
		const b1 = V( 0, yRailUnder( MP.z1 ), MP.z1 );
		const dir = b1.clone().sub( b0 ).normalize();
		const cutA = { point: b0.clone(), normal: Y.clone() };
		member( frame, 'frame', b0.clone().addScaledVector( dir, - 0.03 ), b1.clone().addScaledVector( dir, 0.05 ), MP.w, MP.d, X, cutA, railUnder );
		weld( frame, b0, dir, X, MP.w, MP.d, cutA, 0.003 );
		weld( frame, hitPlane( b0, dir, railUnder ), dir, X, MP.w, MP.d, railUnder, 0.003 );

	}

	root.add( ...frame.meshes( 'frame', tags ), ...pads );

	// ===================================================================================
	// Leg hold (movable): built round the rail axis point C (origin), world-aligned axes
	// ===================================================================================
	const legHold = new THREE.Group();
	legHold.name = 'leg-hold';
	const lb = new Bin();
	{

		const SL = LH.sleeve;
		const sW = R.width + 0.004 + 2 * T11, sD = R.depth + 2 * LH.strip + 0.003 + 2 * T11;
		const O = V( 0, 0, 0 );
		// sleeve round the rail + strips (pop-pin hole on the -X face)
		lb.add( 'frame', G.createTubeGeometry( { width: sW, depth: sD, length: SL, wall: T11, center: true, holes: { faces: [ 'left' ], diameter: 0.0175, positions: [ SL / 2 ] } } ), basis( O, X, dP, nP.clone().negate() ) );
		// side plates hanging below the rail
		const gT = 0.25 * I;
		const hang = sD / 2 + 0.07;
		const sp = [ [ - SL / 2, sD / 2 - 0.004 ], [ - SL / 2, - hang + 0.02 ], [ - SL / 2 + 0.02, - hang ], [ SL / 2 - 0.02, - hang ], [ SL / 2, - hang + 0.02 ], [ SL / 2, sD / 2 - 0.004 ] ];
		const lowBolt = [ 0.035, - sD / 2 - 0.042 ], lowHole = [ - 0.035, - sD / 2 - 0.045 ];
		for ( const sx of [ - 1, 1 ] ) {

			const holes = [ [ lowBolt[ 0 ], lowBolt[ 1 ], 0.29 * I ], [ lowHole[ 0 ], lowHole[ 1 ], 0.008 ] ];
			if ( sx < 0 ) holes.push( [ 0, 0, 0.0095 ] );
			plate( lb, 'frame', sp, V( sx * sW / 2, 0, 0 ), dP, nP, V( sx, 0, 0 ), gT, holes, 0.0008 );

		}

		// spacer + through-bolt between the hanging plates
		const lbP = V( 0, 0, 0 ).addScaledVector( dP, lowBolt[ 0 ] ).addScaledVector( nP, lowBolt[ 1 ] );
		lb.add( 'frame', G.createChamferedCylinderGeometry( { radius: 0.0125, length: sW, chamfer: 0.0008, segments: 20, axis: 'x' } ), new THREE.Matrix4().makeTranslation( lbP.x, lbP.y, lbP.z ) );
		bolt( lb, lbP.clone().add( V( sW / 2 + gT, 0, 0 ) ), X, lbP.clone().add( V( - sW / 2 - gT, 0, 0 ) ), { spin: 0.4 } );

		// spring pop-pin on the -X side: welded boss, zinc housing, black pull knob
		{

			const x0 = - sW / 2 - gT;
			const prof = ( p ) => G.revolveProfile( p, { segments: 32, creaseAngle: 40 } );
			const boss = prof( [ [ 0.0105, 0 ], [ 0.0165, 0 ], [ 0.0165, 0.007 ], [ 0.0155, 0.008 ], [ 0.0105, 0.008 ] ] );
			const housing = prof( [ [ 0, 0.008 ], [ 0.0105, 0.008 ], [ 0.0105, 0.034 ], [ 0.0095, 0.036 ], [ 0.004, 0.036 ], [ 0.004, 0.04 ], [ 0, 0.04 ] ] );
			const knob = prof( [ [ 0, 0.04 ], [ 0.006, 0.04 ], [ 0.009, 0.043 ], [ 0.017, 0.048 ], [ 0.019, 0.055 ], [ 0.018, 0.061 ], [ 0.013, 0.066 ], [ 0, 0.068 ] ] );
			const m = onSurface( V( x0, 0, 0 ), V( - 1, 0, 0 ) );
			lb.add( 'frame', boss, m.clone() );
			lb.add( 'housing', housing, m.clone() );
			lb.add( 'knob', knob, m.clone() );

		}

		// post (2"x2", vertical) from the sleeve top to the pivot hub
		const hub = V( 0, LH.hubH, 0 );
		const sleeveTop = { point: V( 0, 0, 0 ).addScaledVector( nP, sD / 2 ), normal: nP.clone() };
		const pBase = hitPlane( V( 0, 0, 0 ), Y, sleeveTop );
		member( lb, 'frame', V( 0, 0, 0 ), hub, DIM.brace, DIM.brace, X, sleeveTop, null );
		weld( lb, pBase, Y, X, DIM.brace, DIM.brace, sleeveTop, 0.0028 );

		// pivot hub (round, along X) with domed black caps
		const hubR = 0.03, hubL = 0.08;
		lb.add( 'frame', G.createChamferedCylinderGeometry( { radius: hubR, length: hubL, chamfer: 0.0015, segments: 32, axis: 'x' } ), new THREE.Matrix4().makeTranslation( hub.x, hub.y, hub.z ) );
		const hubCap = G.revolveProfile( [ [ 0, 0 ], [ 0.027, 0 ], [ 0.0275, 0.003 ], [ 0.026, 0.0065 ], [ 0.02, 0.0085 ], [ 0, 0.009 ] ], { segments: 32, creaseAngle: 40 } );
		for ( const sx of [ - 1, 1 ] ) lb.add( 'knob', hubCap.clone(), onSurface( hub.clone().add( V( sx * hubL / 2, 0, 0 ) ), V( sx, 0, 0 ) ) );

		// knee / thigh plate: arm (1.5" square) -> strap (3/8" x 2") -> two pads
		const KN = DIM.knee;
		const kt = KN.tilt * D2R;
		const nK = V( 0, Math.cos( kt ), - Math.sin( kt ) ); // cushion normal (up, toward the head)
		const uK = V( 0, Math.sin( kt ), Math.cos( kt ) ); // along the pad
		const padBase = hub.clone().add( V( 0, KN.base[ 0 ], KN.base[ 1 ] ) );
		const strapIn = { point: padBase.clone(), normal: nK.clone() };
		{

			// elbow between the two pads: up from the hub, then square onto the strap's inner face
			const K = padBase.clone().addScaledVector( nK, 0.05 );
			const path = bentPath( [ hub.clone(), K, padBase.clone().addScaledVector( nK, - 0.01 ) ], 0.022, 10 );
			lb.add( 'frame', createSweptTubeGeometry( { points: path, width: 1.5 * I, depth: 1.5 * I, side: X, cutEnd: strapIn } ) );
			weld( lb, padBase, nK.clone().negate(), X, 1.5 * I, 1.5 * I, strapIn, 0.0024 );

		}

		const strapOut = padBase.clone().addScaledVector( nK, - KN.strapT );
		const sl = KN.strapL / 2, sw = KN.strapW / 2;
		const boltX = [ - 0.17, - 0.07, 0.07, 0.17 ];
		plate( lb, 'frame', [ [ - sl, - sw ], [ sl, - sw ], [ sl, sw ], [ - sl, sw ] ], strapOut, X, uK, nK, KN.strapT, [ [ 0, 0, 0.0065 ], ...boltX.map( ( bx ) => [ bx, 0, 0.0055 ] ) ], 0.0012 );
		for ( const bx of boltX ) bolt( lb, strapOut.clone().add( V( bx, 0, 0 ) ), nK.clone().negate(), null, { spin: bx * 20 } );
		const kneeGeos = [];
		for ( const sx of [ - 1, 1 ] ) {

			const g = createUpholsteredPadGeometry( { width: KN.padW, length: KN.padL, thickness: KN.padT, crown: 0.006, cornerRadius: 0.028, edgeRadius: 0.024, bottomRadius: 0.008, bulge: 0.002, wrap: 0.05 } );
			g.applyMatrix4( basis( padBase.clone().add( V( sx * KN.padX, 0, 0 ) ), X, nK, uK ) );
			kneeGeos.push( g );

		}

		{

			const parts = kneeGeos.map( splitGroups );
			const shell = mergeGeometries( parts.map( ( p ) => p[ 0 ] ), false );
			const board = mergeGeometries( parts.map( ( p ) => p[ 1 ] ), false );
			const g = new THREE.Group();
			g.name = 'knee-pads';
			const m0 = finishTag( new THREE.Mesh( shell ), 'upholstery', { seed: 11 + sd, params: vinylParams } );
			const m1 = finishTag( new THREE.Mesh( board ), 'rubber', { seed: 23 + sd, params: { roughness: 0.66 } } );
			m0.name = 'knee-pads (vinyl)';
			m1.name = 'knee-pads (board)';
			for ( const m of [ m0, m1 ] ) m.castShadow = m.receiveShadow = true;
			g.add( m0, m1 );
			legHold.add( g );

		}

		// ankle rollers: bent round tube from the hub, through the cross axle, up into a black grip
		const RO = DIM.roller;
		const ax = hub.clone().add( V( 0, RO.at[ 0 ], RO.at[ 1 ] ) );
		const gripTop = ax.y + 0.165;
		{

			const path = bentPath( [ hub.clone().add( V( 0, - 0.004, - 0.012 ) ), V( 0, hub.y - 0.04, ax.z ), V( 0, gripTop - 0.012, ax.z ) ], 0.034, 12 );
			lb.add( 'frame', roundTubeGeometry( path, 0.016, 20 ) );
			// grip: rubber sleeve with a domed top
			const grip = G.revolveProfile( [ [ 0, 0 ], [ 0.0185, 0 ], [ 0.0195, 0.004 ], [ 0.0195, 0.098 ], [ 0.017, 0.108 ], [ 0.01, 0.113 ], [ 0, 0.1145 ] ], { segments: 28, creaseAngle: 40 } );
			lb.add( 'knob', grip, new THREE.Matrix4().makeTranslation( 0, gripTop - 0.1145, ax.z ) );
			// cross axle (bright) with welded boss at the tube
			lb.add( 'housing', G.createChamferedCylinderGeometry( { radius: 0.0125, length: 2 * RO.x1 + 0.006, chamfer: 0.001, segments: 20, axis: 'x' } ), new THREE.Matrix4().makeTranslation( ax.x, ax.y, ax.z ) );
			lb.add( 'frame', G.createChamferedCylinderGeometry( { radius: 0.021, length: 0.046, chamfer: 0.0015, segments: 24, axis: 'x' } ), new THREE.Matrix4().makeTranslation( ax.x, ax.y, ax.z ) );

		}

		// roller pads (upholstery, revolve) + end hardware
		{

			const L = RO.x1 - RO.x0, r = RO.r, b = 0.0135;
			const prof = [ [ b, 0 ], [ r - 0.016, 0 ], [ r - 0.007, 0.0012 ], [ r - 0.002, 0.005 ], [ r, 0.012 ], [ r, L - 0.012 ], [ r - 0.002, L - 0.005 ], [ r - 0.007, L - 0.0012 ], [ r - 0.016, L ], [ b, L ] ];
			const geos = [];
			for ( const sx of [ - 1, 1 ] ) {

				const g = G.orientAxis( G.revolveProfile( prof, { segments: 48, closed: true, creaseAngle: 50 } ), 'x' );
				if ( sx < 0 ) g.translate( - RO.x1, 0, 0 );
				else g.translate( RO.x0, 0, 0 );
				g.translate( ax.x, ax.y, ax.z );
				geos.push( g );
				// outer end: big flat washer + domed zinc cap; inner end: flat washer
				const endCapGeo = G.revolveProfile( [ [ 0, 0 ], [ 0.026, 0 ], [ 0.026, 0.002 ], [ 0.0205, 0.0028 ], [ 0.0195, 0.006 ], [ 0.015, 0.0095 ], [ 0, 0.0105 ] ], { segments: 32, creaseAngle: 40 } );
				lb.add( 'zinc', endCapGeo, onSurface( ax.clone().add( V( sx * RO.x1, 0, 0 ) ), V( sx, 0, 0 ) ) );
				lb.add( 'zinc', hw.flatWasher.clone(), onSurface( ax.clone().add( V( sx * RO.x0, 0, 0 ) ), V( - sx, 0, 0 ) ) );

			}

			const m = finishTag( new THREE.Mesh( mergeGeometries( geos, false ) ), 'upholstery', { seed: 13 + sd, params: { grain: 1, sheen: 0.45, wear: 0.25, stitch: false } } );
			m.name = 'ankle-rollers (vinyl)';
			m.castShadow = m.receiveShadow = true;
			legHold.add( m );

		}

	}

	legHold.add( ...lb.meshes( 'leg-hold', tags ) );
	const placeLegHold = ( i ) => {

		legHold.position.copy( railC( holeS[ i ] ) );
		legHold.updateMatrix();
		root.userData.options.legHoldPosition = i;

	};

	placeLegHold( legHoldPosition );
	root.add( legHold );

	// --- anchors (CONVENTIONS.md "Anchors") -------------------------------------------------
	const plateFaces = ( sx ) => [ sx * ( U.x + TH ), sx * ( U.x + TH + HK.t ) ].sort( ( p, q ) => Math.abs( p ) - Math.abs( q ) ); // [inner, outer]
	const xc = U.x + TH + HK.t / 2;
	root.userData.anchors = {
		barRests: barRestPts.map( ( { u, y }, k ) => ( {
			name: `hook-${k + 1}`, kind: 'hook', label: `Hook ${k + 1} (${[ 'top', 'middle', 'bottom' ][ k ] ?? k + 1})`,
			left: V( - xc, y, r0 + u ),
			right: V( xc, y, r0 + u ),
			faces: { left: plateFaces( - 1 ), right: plateFaces( 1 ) },
			normal: Y.clone(),
			active: true,
		} ) ),
		defaultBarRest: 'hook-2',
		legHoldPositions: holeS.map( ( s ) => railC( s ).toArray() ),
		padTop: A.clone().addScaledVector( dP, PD.back / 2 ).addScaledVector( nP, PD.crown ).toArray(),
		seatTop: A.clone().addScaledVector( dP, PD.back + PD.gap + PD.seat / 2 ).addScaledVector( nP, PD.crown ).toArray(),
		declineDeg: DIM.decline,
		uprightTopInner: [ - innerX, DIM.height, U.z ],
	};
	root.userData.setLegHoldPosition = ( i ) => placeLegHold( Math.min( LH.holes - 1, Math.max( 0, Math.round( i ) ) ) );

	return initFinish( root, meta, finishSpec( o ) );

}
