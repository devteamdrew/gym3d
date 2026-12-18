// Olympic Incline Bench, in the style of a commercial Olympic incline bench.
//
// Frame (platinum powder coat): two 3"x3" uprights, vertical above a radiused
// bend, legs leaning back onto bolt-down foot plates; laser-cut bar-catch plates
// (three hooks each) bolted to the uprights' outer faces with rubber bar bumpers
// on the inner faces; upper crossmember with angled knee braces; lower
// crossmember; diagonal spine strut and support up to the back-pad rail; fixed
// 30-degree back pad on a 3"x1.5" rail bolted to the crossmember saddle; 47-degree
// seat post on its own foot with pop-pin holes and UHMW glide strips; seat
// carriage (sleeve, side gussets, spring pop-pin, seat rail, seat pad, bumper);
// spotter foot platform with grip deck on bumpers, rails, legs and foot plates.
// Bolts / washers / nuts at every bolted joint, plastic end caps on open tubes.
//
// Origin floor centre, Y up, +Z front (seat end), metres. Static frame geometry
// is merged per finish slot / material key; the seat carriage is its own group
// (re-positioned by options.seatPosition). Pads use the shared pad helper.
//
// Colours and finishes go through the universal finish system (src/core/finish.js,
// CONVENTIONS.md "Finishes"): no mesh owns a material, every mesh is tagged with a slot
//   frame (platinum powder coat)   accent (bar-catch plates, silver hammertone)
//   upholstery (back pad, seat pad)   hardware (bolts, nuts, washers)
//   metal (pop-pin housing)   rubber (bumpers, feet, caps, knob, pad boards)
//   plastic (UHMW glide strips)   grip (spotter platform deck)
// and initFinish() assigns the materials. Defaults live in meta.json (defaultFinish).
// options.finish takes a preset / per-slot patch; frameColor, padColor and hookPlateColor
// stay as shorthands for { frame, upholstery, accent } colours.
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

/** Real-world dimensions (metres unless noted). Values are tagged SOURCE (published) or ESTIMATED. */
export const DIM = {
	length: 59 * I, // overall depth (Z)            SOURCE
	width: 52 * I, // overall width (X)             SOURCE
	height: 59 * I, // overall height (Y)           SOURCE
	tube: 3 * I, // uprights, crossmembers, post
	brace: 2 * I,
	wall: T11,
	upright: { x: 0.585, z: - 0.33, bendY: 0.56, bendR: 0.2, lean: 14 },
	upperX: { y: 0.70 },
	lowerX: { y: 0.202 },
	knee: { topY: 0.98, bottomX: 0.36 },
	hookPlate: { t: 0.375 * I, body: 0.10, out: 0.062, tips: [ 1.24, 1.105, 0.97 ], bottomRear: 0.80, bottomFront: 0.75 },
	pad: { angle: 30, length: 0.92, width: 0.28, thickness: 0.075, crown: 0.01, lowEnd: [ 0.37, 0.51 ] }, // lowEnd = [z, y] of the top edge at the seat end
	rail: { width: 3 * I, depth: 1.5 * I },
	post: { angle: 47, footZ: 0.6745 },
	holes: { count: 6, pitch: 1.5 * I, topS: 0.44, diameter: 0.0175 },
	seat: { angle: 23, length: 0.30, width: 0.28, thickness: 0.075, crown: 0.008 },
	carriage: { length: 0.18 },
	platform: { top: 0.28, width: 0.66, depth: 0.48, board: 0.022, bumper: 0.018, railX: 0.24, legZ: - 0.70 },
	footPlate: { t: 0.375 * I },
};

// Colours are not options any more: the defaults (platinum frame, navy pads,
// silver-grey bar-catch plates) are in meta.json defaultFinish. frameColor / padColor /
// hookPlateColor are optional shorthands (see finishSpec) and are only applied when passed.
export const DEFAULTS = {
	seatPosition: 3, // pop-pin hole index, 0 = lowest .. 5 = highest
	wear: 0.1,
	// reserved toggles for accessories that are not modelled
	accessories: { weightHorns: false, plateStorage: false, spotterSafeties: false },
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
		nut: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.4375 * I } ),
		stub: G.createChamferedCylinderGeometry( { radius: 0.245 * I, length: 0.3 * I, chamfer: 0.03 * I, center: false, segments: 14 } ),
		// rubber bar bumper disc (inner face of the uprights)
		bumper: G.revolveProfile( [ [ 0.28 * I, 0 ], [ 0.9 * I, 0 ], [ 0.9 * I, 0.22 * I ], [ 0.82 * I, 0.32 * I ], [ 0.28 * I, 0.32 * I ] ], { segments: 32, closed: true, creaseAngle: 50 } ),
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
 * @param {string|object} [options.finish]  finish spec: preset name ('Stealth Black'), per-slot patch ({ frame: '#c4471c', accent: 'chrome' }) or both; slots: frame, accent, upholstery, hardware, metal, rubber, plastic, grip
 * @param {THREE.ColorRepresentation} [options.frameColor]     shorthand for finish.frame colour (default platinum 0x8d939a)
 * @param {THREE.ColorRepresentation} [options.padColor]       shorthand for finish.upholstery colour (default navy 0x16305f)
 * @param {THREE.ColorRepresentation} [options.hookPlateColor] shorthand for finish.accent colour, the bar-catch plates (default 0x6f7378)
 * @param {number} [options.seatPosition=3] pop-pin hole index, 0 (lowest) .. 5 (highest)
 * @param {number} [options.wear=0.1] powder-coat edge wear 0..1
 * @param {object} [options.accessories] { weightHorns, plateStorage, spotterSafeties } reserved, not modelled yet
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options, accessories: { ...DEFAULTS.accessories, ...( options.accessories || {} ) } };
	const H = DIM.holes;
	const seatPosition = Math.min( H.count - 1, Math.max( 0, Math.round( o.seatPosition ) ) );
	for ( const [ k, v ] of Object.entries( o.accessories ) ) if ( v ) console.warn( `olympic-incline-bench: accessory "${k}" is not modelled yet (reserved toggle)` );

	const root = new THREE.Group();
	root.name = 'olympic-incline-bench';
	root.userData.options = { ...o, seatPosition };

	// --- finish slots (the finish system owns the materials; colours + the metallic flake of
	// the platinum / hammertone coats: meta.defaultFinish) -----------------------------------
	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.42, wear: o.wear } } ],
		hookPlate: [ 'accent', { seed: 2, params: { wear: o.wear * 0.5, roughness: 0.46, peel: 2.6, peelScale: 230, sheen: 0.3 } } ],
		zinc: [ 'hardware', { seed: 4 } ],
		housing: [ 'metal', { seed: 4 } ],
		rubber: [ 'rubber', { seed: 5 } ],
		cap: [ 'rubber', { seed: 6, params: { roughness: 0.5 } } ],
		uhmw: [ 'plastic', { seed: 8 } ],
		grip: [ 'grip', { seed: 9, params: { fuzz: 0.3 } } ],
		knob: [ 'rubber', { seed: 10, params: { roughness: 0.35 } } ],
	};
	/** Pad = vinyl shell + board underside: two meshes (upholstery / rubber slots) in one group. */
	function padMesh( geo, name, seed ) {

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

	}

	const hw = hardwareKit();
	const frame = new Bin();

	/** Bolt head + lock washer on a surface; optional washer + nut + stub on the far side. */
	function bolt( bin, p, n, far, bumper = false ) {

		const lw = 0.125 * I;
		bin.add( 'zinc', hw.lockWasher.clone(), onSurface( p, n ) );
		bin.add( 'zinc', hw.head.clone(), onSurface( p.clone().addScaledVector( n, lw ), n, 0.3 ) );
		if ( far ) {

			const fn = n.clone().negate();
			let q = far.clone();
			if ( bumper ) {

				bin.add( 'rubber', hw.bumper.clone(), onSurface( q, fn ) );
				q.addScaledVector( fn, 0.32 * I );

			}

			bin.add( 'zinc', hw.flatWasher.clone(), onSurface( q, fn ) );
			bin.add( 'zinc', hw.nut.clone(), onSurface( q.clone().addScaledVector( fn, 0.1 * I ), fn, 0.5 ) );
			bin.add( 'zinc', hw.stub.clone(), onSurface( q.clone().addScaledVector( fn, 0.1 * I + 0.4375 * I - 0.02 * I ), fn ) );

		}

	}

	/**
	 * Flat plate from a 2D outline (metres) laid on a face. origin: outline (0,0) on the face;
	 * u, v: outline axes; n: face normal (plate grows along n). holes: [[a, b, r]].
	 */
	function plate( bin, key, pts, origin, u, v, n, thick, holes = [], bevel = 0.0008 ) {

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
	function weld( bin, origin, dir, side, w, d, plane, r = 0.0032 ) {

		bin.add( 'frame', createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius: 2 * T11, plane } ), { radius: r } ) );

	}

	function endCap( bin, at, axis, side, w, d ) {

		bin.add( 'cap', G.createEndCapGeometry( { width: w, depth: d, wall: T11, radius: 2 * T11 } ), alongAxis( at, axis, side ) );

	}

	function footPlate( bin, cx, cz, w, d, holes ) {

		const t = DIM.footPlate.t;
		const shape = G.roundedRectShape( w, d, 0.008, 6 );
		for ( const [ hx, hz ] of holes ) shape.holes.push( G.circlePath( 0.0085, hx, hz ) );
		const g = G.createPlateGeometry( shape, { thickness: t, bevel: 0.0012, bevelSegments: 2, curveSegments: 12 } );
		// shape XY -> plate in XZ (y up): rotate -90 about X maps shape +Y to -Z; mirror with z
		g.rotateX( Math.PI / 2 );
		bin.add( 'frame', g, new THREE.Matrix4().makeTranslation( cx, t / 2, cz ) );

	}

	const TB = DIM.tube, TH = TB / 2;
	const U = DIM.upright;
	const plateT = DIM.footPlate.t;
	const capT = 0.004;
	const lean = U.lean * D2R;

	// ===================================================================================
	// Uprights
	// ===================================================================================
	const tlen = U.bendR * Math.tan( lean / 2 );
	const cornerY = U.bendY - tlen - 0.012; // polyline corner of the bend
	const legZ = ( y ) => ( y >= cornerY ? U.z : U.z - ( cornerY - y ) * Math.tan( lean ) ); // leg centre z (polyline)
	const footZ = legZ( 0 );
	const uprightTop = DIM.height - capT;
	const plateHoles = [ 1.43, 1.24, 0.9 ]; // bolts through plate + tube
	const openHole = 1.08; // plain hole
	const HP = DIM.hookPlate;
	/** Bar-catch hook layout for a tip height yt (u measured from the upright's rear face). */
	const hookGeom = ( yt ) => {

		const rp = 0.024, uc = HP.body + 0.018, yc = yt - 0.014;
		return { rp, uc, yc, tipU: HP.body + HP.out, tipY: yt, horn: 0.062 };

	};
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * U.x;
		const outerN = V( sx, 0, 0 ), innerN = V( - sx, 0, 0 );
		// vertical part with real bolt holes on both side faces
		const holeY = [ ...plateHoles, openHole ].map( ( y ) => y - U.bendY );
		tube( frame, 'frame', V( x, U.bendY, U.z ), Y, X, {
			width: TB, depth: TB, length: uprightTop - U.bendY,
			holes: [ { faces: [ 'left', 'right' ], diameter: 0.5625 * I, positions: holeY.slice( 0, 3 ) }, { faces: [ 'left', 'right' ], diameter: 0.0175, positions: [ holeY[ 3 ] ] } ],
		} );
		endCap( frame, V( x, uprightTop, U.z ), Y, X, TB, TB );
		// bend + leaning leg, cut flat onto the foot plate
		const path = bentPath( [ V( x, U.bendY, U.z ), V( x, cornerY, U.z ), V( x, 0, footZ ) ], U.bendR, 12 );
		frame.add( 'frame', createSweptTubeGeometry( { points: path, width: TB, depth: TB, side: X, cutEnd: { point: V( 0, plateT, 0 ), normal: Y } } ) );
		footPlate( frame, x, footZ, 0.15, 0.15, [ [ 0, - 0.052 ], [ 0, 0.052 ] ] );
		weld( frame, V( x, 0, footZ ), V( 0, cornerY, U.z - footZ ), X, TB, TB, { point: V( 0, plateT, 0 ), normal: Y } );

		// bar-catch plate on the outer face: rear edge flush with the upright's rear face
		const r0 = U.z - TH; // rear face z
		const top = uprightTop;
		const bodyF = HP.body;
		const pts = [ [ 0, top ], [ bodyF, top ] ];
		// each hook: a round bar pocket (radius rp) whose front lip rises to the tip, then
		// the horn's underside scoops back into the plate body (concave quarter ellipse)
		for ( const yt of HP.tips ) {

			const { rp, uc, yc, tipU, tipY, horn } = hookGeom( yt );
			pts.push( [ bodyF, yc + rp + 0.012 ] );
			for ( let i = 0; i <= 16; i ++ ) {

				const th = ( 150 + ( 230 * i ) / 16 ) * D2R;
				pts.push( [ uc + rp * Math.cos( th ), yc + rp * Math.sin( th ) ] );

			}

			pts.push( [ tipU - 0.002, tipY - 0.001 ], [ tipU, tipY - 0.003 ] );
			// horn underside: quarter ellipse from the tip back into the plate body, well
			// below the pocket bottom
			const a = tipU - bodyF;
			for ( let i = 1; i <= 12; i ++ ) {

				const ph = ( - 90 * i / 12 ) * D2R;
				const e = Math.pow( Math.abs( Math.cos( ph ) ), 0.85 ) * Math.sign( Math.cos( ph ) );
				pts.push( [ bodyF + a * e, tipY - 0.003 + horn * Math.sin( ph ) ] );

			}

		}

		pts.push( [ bodyF, HP.bottomFront ], [ 0, HP.bottomRear ] );
		const ph = [ ...plateHoles.map( ( y ) => [ TH, y, 0.29 * I ] ), [ TH, openHole, 0.0175 / 2 ] ];
		plate( frame, 'hookPlate', pts, V( x + sx * TH, 0, r0 ), Z, Y, outerN, HP.t, ph );
		for ( const y of plateHoles ) {

			const p = V( x + sx * ( TH + HP.t ), y, U.z );
			const far = V( x - sx * TH, y, U.z );
			bolt( frame, p, outerN, far, y !== 1.24 );

		}

	}

	const innerX = U.x - TH;

	// --- upper crossmember + knee braces -------------------------------------------------
	const UXy = DIM.upperX.y;
	tube( frame, 'frame', V( - innerX, UXy, U.z ), X, Z.clone().negate(), { width: TB, depth: TB, length: 2 * innerX } );
	for ( const sx of [ - 1, 1 ] ) {

		const a = V( sx * innerX, DIM.knee.topY, U.z );
		const b = V( sx * DIM.knee.bottomX, UXy + TH, U.z );
		member( frame, 'frame', a, b, DIM.brace, DIM.brace, Z, { point: a, normal: V( sx, 0, 0 ) }, { point: b, normal: Y } );
		const bd = b.clone().sub( a );
		weld( frame, a, bd, Z, DIM.brace, DIM.brace, { point: a, normal: V( sx, 0, 0 ) }, 0.0028 );
		weld( frame, b, bd, Z, DIM.brace, DIM.brace, { point: b, normal: Y }, 0.0028 );
		weld( frame, V( sx * innerX, UXy, U.z ), X, Z, TB, TB, { point: V( sx * innerX, 0, 0 ), normal: X } );

	}

	// --- lower crossmember ---------------------------------------------------------------
	const LXy = DIM.lowerX.y;
	const LXz = legZ( LXy );
	tube( frame, 'frame', V( - innerX, LXy, LXz ), X, Z.clone().negate(), { width: TB, depth: TB, length: 2 * innerX } );
	for ( const sx of [ - 1, 1 ] ) weld( frame, V( sx * innerX, LXy, LXz ), X, Z, TB, TB, { point: V( sx * innerX, 0, 0 ), normal: X } );

	// ===================================================================================
	// Back pad, rail, saddle, spine strut, support
	// ===================================================================================
	const P = DIM.pad;
	const pa = P.angle * D2R;
	const dP = V( 0, - Math.sin( pa ), Math.cos( pa ) ); // along the pad towards the seat end
	const nP = V( 0, Math.cos( pa ), Math.sin( pa ) ); // pad normal (towards the lifter)
	const lowTop = V( 0, P.lowEnd[ 1 ], P.lowEnd[ 0 ] ); // top edge at the seat end
	const R = DIM.rail;
	const railOff = P.thickness + R.depth / 2;
	const railPoint = ( t ) => lowTop.clone().addScaledVector( dP, t ).addScaledVector( nP, - railOff ); // t along dP from the low end
	const railUnder = { point: lowTop.clone().addScaledVector( nP, - ( P.thickness + R.depth ) ), normal: nP.clone() };
	const railTopT = - ( P.length - 0.03 ); // rail top end (towards the uprights)
	const railLowT = - 0.035;
	{

		const start = railPoint( railTopT );
		const len = railLowT - railTopT;
		tube( frame, 'frame', start, dP, X, { width: R.width, depth: R.depth, length: len } );
		endCap( frame, start, dP.clone().negate(), X, R.width, R.depth );
		endCap( frame, railPoint( railLowT ), dP, X, R.width, R.depth );

	}

	// pad (underside on the rail top)
	{

		const g = createUpholsteredPadGeometry( { width: P.width, length: P.length, thickness: P.thickness, crown: P.crown, cornerRadius: 0.03, edgeRadius: 0.018, segments: { side: 0.016 } } );
		const centre = lowTop.clone().addScaledVector( dP, - P.length / 2 ).addScaledVector( nP, - P.thickness );
		const mesh = padMesh( g, 'back-pad', 21 );
		mesh.applyMatrix4( basis( centre, X, nP, dP ) );
		root.add( mesh );
		// rubber bumpers under the top end of the pad
		for ( const sx of [ - 1, 1 ] ) {

			const p = lowTop.clone().addScaledVector( dP, - P.length + 0.04 ).addScaledVector( nP, - P.thickness - 0.011 ).add( V( sx * 0.085, 0, 0 ) );
			frame.add( 'rubber', G.createBevelBoxGeometry( { width: 0.045, height: 0.022, depth: 0.045, radius: 0.003 } ), basis( p, X, nP, dP ) );

		}

	}

	// saddle between the upper crossmember and the rail (+ bolted tab on its rear face)
	const yRailUnder = ( z ) => {

		// rail underside plane: nP . (p - point) = 0  ->  y at given z (x irrelevant)
		const q = railUnder.point;
		return q.y - ( nP.z * ( z - q.z ) ) / nP.y;

	};

	{

		const z0 = U.z - TH, z1 = U.z + TH, yb = UXy + TH;
		const pts = [ [ z0, yb ], [ z1, yb ], [ z1, yRailUnder( z1 ) + 0.001 ], [ z0, yRailUnder( z0 ) + 0.001 ] ].map( ( [ z, y ] ) => [ z, y ] );
		plate( frame, 'frame', pts, V( R.width / 2, 0, 0 ), Z, Y, V( - 1, 0, 0 ), R.width, [], 0.0015 );
		// tab on the rear face of the crossmember, two bolts
		const tabZ = U.z - TH;
		const tab = [ [ - 0.075, UXy - 0.035 ], [ 0.075, UXy - 0.035 ], [ 0.075, yRailUnder( tabZ ) - 0.005 ], [ - 0.075, yRailUnder( tabZ ) - 0.005 ] ];
		plate( frame, 'frame', tab, V( 0, 0, tabZ ), X.clone().negate(), Y, Z.clone().negate(), 0.25 * I, [ [ - 0.045, UXy, 0.29 * I ], [ 0.045, UXy, 0.29 * I ] ] );
		for ( const bx of [ - 0.045, 0.045 ] ) bolt( frame, V( bx, UXy, tabZ - 0.25 * I ), Z.clone().negate(), V( bx, UXy, U.z + TH ) );

	}

	// spine strut: lower crossmember front face -> rail underside
	const strutAng = 26 * D2R;
	const sStart = V( 0, LXy, LXz + TH );
	const sDir = V( 0, Math.sin( strutAng ), Math.cos( strutAng ) );
	const hitRail = ( p, d ) => {

		const k = railUnder.point.clone().sub( p ).dot( nP ) / d.dot( nP );
		return p.clone().addScaledVector( d, k );

	};

	const sEnd = hitRail( sStart, sDir );
	member( frame, 'frame', sStart, sEnd, TB, DIM.brace, X, { point: sStart, normal: Z }, railUnder );
	weld( frame, sStart, sDir, X, TB, DIM.brace, { point: sStart, normal: Z } );
	weld( frame, sEnd, sDir, X, TB, DIM.brace, railUnder );
	// support from the strut up to the rail
	{

		const sUp = new THREE.Vector3().crossVectors( sDir, X ); // strut top-face normal
		const kz = ( - 0.15 - sStart.z ) / sDir.z;
		const a = sStart.clone().addScaledVector( sDir, kz );
		const dir = V( 0, 1, - 0.18 ).normalize();
		const b = hitRail( a, dir );
		const cutA = { point: a.clone().addScaledVector( sUp, DIM.brace / 2 ), normal: sUp };
		member( frame, 'frame', a, b, DIM.brace, DIM.brace, X, cutA, railUnder );
		weld( frame, a, dir, X, DIM.brace, DIM.brace, cutA, 0.0028 );
		weld( frame, b, dir, X, DIM.brace, DIM.brace, railUnder, 0.0028 );

	}

	// ===================================================================================
	// Seat post
	// ===================================================================================
	const PO = DIM.post;
	const qa = PO.angle * D2R;
	const aP = V( 0, Math.sin( qa ), - Math.cos( qa ) ); // up the post (towards the back pad)
	const nPo = new THREE.Vector3().crossVectors( X, aP ); // post upper-face normal (up/front)
	const foot = V( 0, 0, PO.footZ );
	const postAt = ( s ) => foot.clone().addScaledVector( aP, s );
	const postTop = hitRail( foot, aP ); // where the axis meets the rail underside
	const sTop = postTop.distanceTo( foot );
	root.userData.postTopS = sTop;
	const sLow = 0.10, sHigh = H.topS + 0.03;
	const gussetS = Math.max( sTop - 0.12, H.topS + DIM.carriage.length / 2 + 0.012 ); // gussets clear the carriage at the top hole
	frame.add( 'frame', createSweptTubeGeometry( { points: [ postAt( 0 ), postAt( sLow ) ], width: TB, depth: TB, side: X, cutStart: { point: V( 0, plateT, 0 ), normal: Y } } ) );
	const holeS = Array.from( { length: H.count }, ( _, i ) => H.topS - ( H.count - 1 - i ) * H.pitch );
	tube( frame, 'frame', postAt( sLow ), aP, X, {
		width: TB, depth: TB, length: sHigh - sLow,
		holes: [ { faces: [ 'left', 'right' ], diameter: H.diameter, positions: holeS.map( ( s ) => s - sLow ) } ],
	} );
	frame.add( 'frame', createSweptTubeGeometry( { points: [ postAt( sHigh ), postAt( sTop + 0.05 ) ], width: TB, depth: TB, side: X, cutEnd: railUnder } ) );
	footPlate( frame, 0, PO.footZ, 0.13, 0.15, [ [ - 0.042, 0.045 ], [ 0.042, 0.045 ] ] );
	weld( frame, foot, aP, X, TB, TB, { point: V( 0, plateT, 0 ), normal: Y } );
	weld( frame, postTop, aP, X, TB, TB, railUnder );
	// UHMW glide strips on the post's upper and lower faces
	const stripT = 0.25 * I, stripW = 2.5 * I;
	const stripS0 = holeS[ 0 ] - DIM.carriage.length / 2 - 0.02, stripS1 = holeS[ H.count - 1 ] + DIM.carriage.length / 2 + 0.005;
	for ( const sgn of [ 1, - 1 ] ) {

		const c = postAt( ( stripS0 + stripS1 ) / 2 ).addScaledVector( nPo, sgn * ( TH + stripT / 2 ) );
		frame.add( 'uhmw', G.createBevelBoxGeometry( { width: stripW, height: stripS1 - stripS0, depth: stripT, radius: 0.0015 } ), basis( c, X, aP, nPo ) );

	}

	// junction gussets (post <-> rail) with two through-bolts
	{

		const gT = 0.25 * I;
		const pts3 = [
			postAt( gussetS ).addScaledVector( nPo, TH ),
			railPoint( - 0.0 ).addScaledVector( nP, R.depth / 2 ),
			railPoint( - 0.22 ).addScaledVector( nP, R.depth / 2 ),
			railPoint( - 0.22 ).addScaledVector( nP, - R.depth / 2 - 0.02 ),
			postAt( gussetS ).addScaledVector( nPo, - TH ),
		];
		// keep the outline convex-ish in (z, y)
		const pts = pts3.map( ( p ) => [ p.z, p.y ] );
		for ( const sx of [ - 1, 1 ] ) {

			const n = V( sx, 0, 0 );
			const bp = [ postAt( ( gussetS + sTop ) / 2 - 0.01 ), railPoint( - 0.13 ) ];
			plate( frame, 'frame', pts, V( sx * TH, 0, 0 ), Z, Y, n, gT, bp.map( ( p ) => [ p.z, p.y, 0.29 * I ] ) );
			if ( sx < 0 ) for ( const p of bp ) bolt( frame, V( - TH - gT, p.y, p.z ), V( - 1, 0, 0 ), V( TH + gT, p.y, p.z ) );

		}

	}

	// ===================================================================================
	// Spotter platform
	// ===================================================================================
	const PL = DIM.platform;
	const deckZ0 = - DIM.length / 2, deckZ1 = deckZ0 + PL.depth;
	const deckY = PL.top - PL.board / 2;
	{

		const g = G.createBevelBoxGeometry( { width: PL.width, height: PL.board, depth: PL.depth, radius: 0.006, segments: 4 } );
		frame.add( 'grip', g, new THREE.Matrix4().makeTranslation( 0, deckY, ( deckZ0 + deckZ1 ) / 2 ) );

	}

	const railTop = PL.top - PL.board - PL.bumper;
	const railC = railTop - DIM.brace / 2;
	const pRail0 = LXz - TH, pRail1 = PL.legZ - DIM.brace / 2 - 0.02;
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * PL.railX;
		tube( frame, 'frame', V( x, railC, pRail0 ), Z.clone().negate(), X, { width: DIM.brace, depth: DIM.brace, length: pRail0 - pRail1 } );
		endCap( frame, V( x, railC, pRail1 ), Z.clone().negate(), X, DIM.brace, DIM.brace );
		// leg + foot
		const legTop = railC - DIM.brace / 2;
		tube( frame, 'frame', V( x, 0.25 * I, PL.legZ ), Y, X, { width: DIM.brace, depth: DIM.brace, length: legTop - 0.25 * I } );
		weld( frame, V( x, 0, PL.legZ ), Y, X, DIM.brace, DIM.brace, { point: V( 0, 0.25 * I, 0 ), normal: Y }, 0.0026 );
		weld( frame, V( x, 0, PL.legZ ), Y, X, DIM.brace, DIM.brace, { point: V( 0, legTop, 0 ), normal: Y }, 0.0026 );
		weld( frame, V( x, railC, pRail0 ), Z, X, DIM.brace, DIM.brace, { point: V( 0, 0, pRail0 ), normal: Z }, 0.0028 );
		weld( frame, V( sx * ( PL.railX - DIM.brace / 2 ), 0.09, PL.legZ ), X, Z, DIM.brace, DIM.brace, { point: V( sx * ( PL.railX - DIM.brace / 2 ), 0, 0 ), normal: X }, 0.0026 );
		{

			const t = 0.25 * I;
			const shape = G.roundedRectShape( 0.085, 0.085, 0.006, 6 );
			shape.holes.push( G.circlePath( 0.0065, 0, 0.028 ) );
			const g = G.createPlateGeometry( shape, { thickness: t, bevel: 0.001, bevelSegments: 2, curveSegments: 10 } );
			g.rotateX( Math.PI / 2 );
			frame.add( 'frame', g, new THREE.Matrix4().makeTranslation( x, t / 2, PL.legZ ) );

		}

		// bumpers under the deck: rear (on the rail) and front (on the lower crossmember)
		for ( const bz of [ PL.legZ + 0.03, LXz ] ) {

			const top = bz === LXz ? LXy + TH : railTop;
			const h = PL.top - PL.board - top;
			frame.add( 'rubber', G.createBevelBoxGeometry( { width: 0.055, height: h, depth: 0.05, radius: 0.003 } ), new THREE.Matrix4().makeTranslation( x, top + h / 2, bz ) );

		}

	}

	tube( frame, 'frame', V( - PL.railX + DIM.brace / 2, 0.09, PL.legZ ), X, Z.clone().negate(), { width: DIM.brace, depth: DIM.brace, length: 2 * PL.railX - DIM.brace } );
	// platform bracket on the lower crossmember rear face, two bolts
	{

		const z = LXz - TH;
		plate( frame, 'frame', [ [ - 0.09, LXy - 0.032 ], [ 0.09, LXy - 0.032 ], [ 0.09, LXy + 0.032 ], [ - 0.09, LXy + 0.032 ] ], V( 0, 0, z ), X.clone().negate(), Y, Z.clone().negate(), 0.25 * I, [ [ - 0.05, LXy, 0.29 * I ], [ 0.05, LXy, 0.29 * I ] ] );
		for ( const bx of [ - 0.05, 0.05 ] ) bolt( frame, V( bx, LXy, z - 0.25 * I ), Z.clone().negate(), V( bx, LXy, LXz + TH ) );

	}

	root.add( ...frame.meshes( 'frame', tags ) );

	// ===================================================================================
	// Seat carriage (movable): local frame Y = up the post, Z = post upper-face normal
	// ===================================================================================
	const seatGroup = new THREE.Group();
	seatGroup.name = 'seat-carriage';
	const cBin = new Bin();
	const CL = DIM.carriage.length;
	const inW = TB + 0.0035, inD = TB + 2 * stripT + 0.0025;
	const cW = inW + 2 * T11, cD = inD + 2 * T11;
	const hD = cD / 2, hW = cW / 2;
	cBin.add( 'frame', G.createTubeGeometry( { width: cW, depth: cD, length: CL, wall: T11, center: true, holes: { faces: [ 'left', 'right' ], diameter: H.diameter, positions: [ CL / 2 ] } } ) );

	// seat rail: rear end on the carriage top face, rising forward at the seat angle
	const S = DIM.seat;
	const sa = S.angle * D2R;
	const dSw = V( 0, Math.sin( sa ), Math.cos( sa ) ); // world seat direction (forward-up)
	const eSw = V( 0, Math.cos( sa ), - Math.sin( sa ) ); // world seat normal
	const toLocal = new THREE.Matrix4().makeBasis( X, aP, nPo ).invert();
	const dS = dSw.clone().transformDirection( toLocal ), eS = eSw.clone().transformDirection( toLocal );
	const railH = 2 * I;
	const R0 = V( 0, 0, hD + railH / 2 );
	const railLen = 0.24;
	member( cBin, 'frame', R0, R0.clone().addScaledVector( dS, railLen ), cW, railH, X, { point: V( 0, 0, hD ), normal: Z }, null, { end: false } );
	weld( cBin, R0, dS, X, cW, railH, { point: V( 0, 0, hD ), normal: Z }, 0.003 );
	{

		// black bumper block on the front end of the seat rail
		const p = R0.clone().addScaledVector( dS, railLen + 0.011 );
		cBin.add( 'cap', G.createBevelBoxGeometry( { width: cW + 0.004, height: railH + 0.004, depth: 0.022, radius: 0.003 } ), basis( p, X, eS, dS ) );

	}

	// side gussets (carriage <-> seat rail), pop-pin hole on the -X one
	{

		const gT = 0.25 * I;
		const q = ( s, e ) => R0.clone().addScaledVector( dS, s ).addScaledVector( eS, e );
		const pts = [ [ - CL / 2, - hD + 0.008 ], [ CL / 2, - hD + 0.008 ], [ CL / 2, hD ], [ q( 0.11, railH / 2 ).y, q( 0.11, railH / 2 ).z ], [ q( 0.11, - railH / 2 ).y, q( 0.11, - railH / 2 ).z ], [ - CL / 2, hD - 0.01 ] ];
		for ( const sx of [ - 1, 1 ] ) {

			// outline in local (Y, Z); plate on the +-X faces of the carriage
			plate( cBin, 'frame', pts, V( sx * hW, 0, 0 ), Y, Z, V( sx, 0, 0 ), gT, sx < 0 ? [ [ 0, 0, 0.012 ] ] : [] );

		}

		// spring pop-pin on the -X side: welded boss, zinc housing, black pull knob
		const x0 = - hW - gT;
		const prof = ( pts2 ) => G.revolveProfile( pts2, { segments: 32, creaseAngle: 40 } );
		const boss = prof( [ [ 0.0105, 0 ], [ 0.0165, 0 ], [ 0.0165, 0.007 ], [ 0.0155, 0.008 ], [ 0.0105, 0.008 ] ] );
		const housing = prof( [ [ 0, 0.008 ], [ 0.0105, 0.008 ], [ 0.0105, 0.034 ], [ 0.0095, 0.036 ], [ 0.004, 0.036 ], [ 0.004, 0.04 ], [ 0, 0.04 ] ] );
		const knob = prof( [ [ 0, 0.04 ], [ 0.006, 0.04 ], [ 0.009, 0.043 ], [ 0.017, 0.048 ], [ 0.019, 0.055 ], [ 0.018, 0.061 ], [ 0.013, 0.066 ], [ 0, 0.068 ] ] );
		const m = onSurface( V( x0, 0, 0 ), V( - 1, 0, 0 ) );
		cBin.add( 'frame', boss, m.clone() );
		cBin.add( 'housing', housing, m.clone() );
		cBin.add( 'knob', knob, m.clone() );
		// bolts tying the gussets to the seat rail
		const bp = q( 0.075, 0 );
		bolt( cBin, V( - hW - gT, bp.y, bp.z ), V( - 1, 0, 0 ), V( hW + gT, bp.y, bp.z ) );

	}

	// seat pad on the rail top
	{

		const g = createUpholsteredPadGeometry( { width: S.width, length: S.length, thickness: S.thickness, crown: S.crown, cornerRadius: 0.03, edgeRadius: 0.018, segments: { side: 0.016 } } );
		const centre = R0.clone().addScaledVector( dS, - 0.012 + S.length / 2 ).addScaledVector( eS, railH / 2 );
		const mesh = padMesh( g, 'seat-pad', 22 );
		mesh.applyMatrix4( basis( centre, X, eS, dS ) );
		seatGroup.add( mesh );

	}

	seatGroup.add( ...cBin.meshes( 'seat-carriage', tags ) );
	const placeSeat = ( i ) => {

		const c = postAt( holeS[ i ] );
		seatGroup.matrix.copy( basis( c, X, aP, nPo ) );
		seatGroup.matrix.decompose( seatGroup.position, seatGroup.quaternion, seatGroup.scale );

	};

	placeSeat( seatPosition );
	root.add( seatGroup );

	// --- anchors for accessories / scene use ---------------------------------------------
	const pitch = HP.tips[ 0 ] - HP.tips[ 1 ];
	root.userData.anchors = {
		barCatches: HP.tips.map( ( y ) => { const h = hookGeom( y ); return { y: h.yc - h.rp + 0.014, z: U.z - TH + h.uc, x: [ - U.x, U.x ] }; } ), // bar (28 mm) centre resting in each pocket
		barCatchPitch: pitch,
		// bar rests (CONVENTIONS.md "Anchors"): lowest point of each pocket polygon (16 facets, as
		// built above) under the pocket centre, on the plate's mid-plane; faces = plate X faces
		barRests: HP.tips.map( ( yt, k ) => {

			const { rp, uc, yc } = hookGeom( yt );
			let yLow = yc - rp;
			for ( let i = 0; i < 16; i ++ ) {

				const a0 = ( 150 + ( 230 * i ) / 16 ) * D2R, a1 = ( 150 + ( 230 * ( i + 1 ) ) / 16 ) * D2R;
				const c0 = Math.cos( a0 ), c1 = Math.cos( a1 );
				if ( Math.sin( a0 ) < 0 && c0 <= 0 && c1 >= 0 ) yLow = yc + rp * ( Math.sin( a0 ) + ( Math.sin( a1 ) - Math.sin( a0 ) ) * ( - c0 / ( c1 - c0 ) ) );

			}

			const z = U.z - TH + uc, xm = U.x + TH + HP.t / 2;
			return {
				name: `hook-${k + 1}`, kind: 'hook', label: `Hook ${k + 1} (${[ 'top', 'middle', 'bottom' ][ k ] ?? k + 1})`,
				left: V( - xm, yLow, z ), right: V( xm, yLow, z ),
				faces: { left: [ - ( U.x + TH ), - ( U.x + TH + HP.t ) ], right: [ U.x + TH, U.x + TH + HP.t ] },
				normal: V( 0, 1, 0 ), active: true,
			};

		} ),
		defaultBarRest: 'hook-2',
		seatPositions: holeS.map( ( s ) => postAt( s ).toArray() ),
		uprightTopInner: [ - innerX, DIM.height, U.z ],
		platformTop: [ 0, PL.top, ( deckZ0 + deckZ1 ) / 2 ],
	};
	root.userData.setSeatPosition = ( i ) => placeSeat( Math.min( H.count - 1, Math.max( 0, Math.round( i ) ) ) );

	return initFinish( root, meta, finishSpec( o ) );

}
