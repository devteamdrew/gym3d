// Olympic Military Bench (seated shoulder press), in the style of a commercial Olympic military bench. Values are tagged SOURCE (published) or ESTIMATED.
//
// FRONT (+Z) is the angled foot bar, where the lifter's feet go; the spotter deck is at the
// BACK, behind the backrest. Two side frames of 1.5"x3" tube: rear upright 65" tall, front
// upright 146 mm shorter, both vertical above a radiused bend and splayed onto bolted floor
// plates; a lower rail, and an upper rail whose ridged strip is the bar catch. Every upright
// carries the same three-hook plate on its outer face, all opening toward the lifter. Bolted
// crossmembers join the frames; the lower one carries the deck frame and the floor spine, which
// holds the back post, the seat and the foot bar.
//
// The seat is fixed, as on the real bench: its posts and rail are welded together and to the floor spine.
//
// Z is laid out from the rear uprights' front face (how it was measured), see `zr`.
// Finish slots: frame, metal (hook plates), hardware, upholstery, rubber, plastic, deck.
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

/** Real-world dimensions (metres), sources in z values are relative to the rear uprights' front face. */
export const DIM = {
	width: 52 * I, depth: 63 * I, height: 65 * I, // SOURCE
	z0: - 0.351, // model z of the rear uprights' front face (centres the 63" depth)
	a: 1.5 * I, b: 3 * I, // the one tube section used everywhere
	frameX: 0.6002, // side frame centre
	rear: { front: 0, cornerY: 0.46, lean: 20.5, dir: - 1 },
	front: { front: 0.5886, cornerY: 0.44, lean: 19.5, dir: 1, drop: 0.146 },
	bendR: 0.22,
	foot: { w: 0.1508, d: 0.0889, t: 0.375 * I, hole: 0.0072, holeX: 0.058 },
	hook: { t: 0.375 * I, contacts: [ 1.289, 1.156, 1.023 ], u0: 0.004, proud: 0.008, rIn: 0.0195, rOut: 0.035, tipU: 0.0325, bottom: 0.933, boltY: [ 1.545, 1.291, 1.037 ] }, // rear plate; the front one is `drop` lower
	lowRailY: 0.060,
	catch: { top: 0.7303, strip: 0.006, w: 0.030 }, // SOURCE 28" (73 cm) floor to bar catch
	cross: { upperY: 0.657, lowerY: 0.100, bolt: 0.0605, plateH: 0.166 },
	spineTop: 0.135,
	post: { z: 0.149, lean: 5.9, bendY: 0.585, lean2: 14.8, topY: 0.905 }, // z = front face at the spine top
	backPad: { y0: 0.577, len: 0.372, w: 0.258, taper: 0.087, t: 0.046, crown: 0.006, r: 0.052, bolts: [ 0.02, 0.135 ] },
	lumbar: { y0: 0.364, len: 0.186, w: 0.310, t: 0.056, crown: 0.006, r: 0.036, bolts: [ - 0.045, 0.045 ] },
	seat: { z0: 0.202, z1: 0.526, yUnder: 0.306, tilt: 5.3, w: 0.2165, taper: - 0.19, t: 0.055, crown: 0.007, postZ: 0.490 },
	footBar: { x: 0.256, y: 0.143, z: 1.1069, rise: 0.020, fwd: 0.009, tilt: 52.3 }, // tilt = wide axis above horizontal
	deck: { w: 0.94, y: 0.292, t: 0.032, z1: 0.038, r: 0.045, railX: 0.290, railZ1: - 0.018, postX: 0.447, bearerZ: - 0.053 },
};

export const DEFAULTS = {
	wear: 0.1,
	welds: true,
	seed: 0,
};

// ---------------------------------------------------------------------------------
// helpers (same kit as the sibling Olympic benches)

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

	// washers and bumpers are open profiles: their bores and seats are never seen
	const ring = ( od, id, th ) => G.revolveProfile( [ [ od / 2 - th * 0.25, 0 ], [ od / 2, th * 0.35 ], [ od / 2, th ], [ id / 2, th ] ], { segments: 16, creaseAngle: 40 } );
	return {
		head: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.3125 * I } ),
		lockWasher: ring( 0.87 * I, 0.53 * I, 0.125 * I ),
		flatWasher: ring( 1.06 * I, 0.53 * I, 0.1 * I ),
		nut: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.4375 * I } ), // the bolt end (stub) fills its bore
		stub: G.createChamferedCylinderGeometry( { radius: 0.245 * I, length: 0.3 * I, chamfer: 0.03 * I, center: false, segments: 14 } ),
		// small pan-head screw (strips, deck bearers)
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

/** options.finish with the colour shorthands folded in (an explicit finish slot patch merges over them). */
function finishSpec( o ) {

	const sh = {};
	if ( o.frameColor !== undefined ) sh.frame = { color: o.frameColor };
	if ( o.padColor !== undefined ) sh.upholstery = { color: o.padColor };
	if ( ! Object.keys( sh ).length ) return o.finish;
	const f = parseFinishSpec( o.finish );
	const out = f.preset !== undefined ? { preset: f.preset } : {};
	for ( const [ k, v ] of Object.entries( sh ) ) out[ k ] = v;
	for ( const [ k, v ] of Object.entries( f.slots ) ) out[ k ] = out[ k ] && v && typeof v === 'object' && ! v.isColor ? { ...out[ k ], ...v } : v;
	return out;

}

/**
 * Outline of the three-hook plate as [u, y], digitised from the reference outline. u = 0 is the tube's
 * face away from the lifter; the plate runs from u0 to `proud` past the tube (u = body) and the hooks
 * grow on from there. Each pocket is a tight arc off the back wall (rIn) and a long ramp (rOut) up to
 * a pointed finger; `contacts` are its lowest points and a tessellation vertex sits there.
 */
export function hookPlateOutline( { body, top, bottom, contacts, hook: H } ) {

	const wall = body + H.proud, uc = wall + H.rIn;
	const out = [ [ H.u0, top ], [ wall, top ] ]; // walks clockwise: top, then down the hook side
	contacts.forEach( ( c, n ) => {

		for ( let i = 0; i <= 9; i ++ ) { // back wall -> lowest point

			const th = Math.PI + ( i / 9 ) * Math.PI / 2;
			out.push( [ uc + H.rIn * Math.cos( th ), c + H.rIn + H.rIn * Math.sin( th ) ] );

		}

		const end = Math.asin( H.tipU / H.rOut );
		for ( let i = 1; i <= 9; i ++ ) { // ramp up to the finger tip

			const th = ( i / 9 ) * end;
			out.push( [ uc + H.rOut * Math.sin( th ), c + H.rOut * ( 1 - Math.cos( th ) ) ] );

		}

		// finger tip: small round nose, then the outer face leaning back in
		const [ tu, ty ] = out[ out.length - 1 ], nose = 0.0021;
		for ( const d of [ 100, 70, 40, 10 ] ) out.push( [ tu + nose + nose * Math.cos( d * D2R ), ty + 0.0022 + nose * Math.sin( d * D2R ) ] );
		out.push( [ tu + 0.0064, ty - 0.0070 ], [ tu + 0.0068, ty - 0.0130 ], [ tu + 0.0052, ty - 0.0195 ] );

		// long concave underside back to the plate edge
		const last = n === contacts.length - 1;
		const P0 = [ tu + 0.0015, ty - 0.0255 ], P1 = [ wall + 0.0065, c - 0.026 ], P2 = last ? [ wall - 0.002, bottom ] : [ wall, c - 0.094 ];
		for ( let i = 0; i <= 12; i ++ ) {

			const t = i / 12, q = 1 - t;
			out.push( [ q * q * P0[ 0 ] + 2 * q * t * P1[ 0 ] + t * t * P2[ 0 ], q * q * P0[ 1 ] + 2 * q * t * P1[ 1 ] + t * t * P2[ 1 ] ] );

		}

	} );
	out.push( [ H.u0, bottom ] );
	return out;

}

/**
 * The reference vinyl is not taut: soft, mostly lengthwise creases break up its highlight. They are far too
 * shallow to model, so only the top panel's normals are tilted (a few degrees), fading out at the seam.
 */
function softCreases( geo, seed, amount = 0.026 ) {

	const P = geo.attributes.position, N = geo.attributes.normal, S = geo.attributes.gymSeam, n = new THREE.Vector3();
	const waves = [ [ 95, 22, 1 ], [ 61, - 47, 0.8 ], [ 128, 58, 0.55 ], [ - 33, 84, 0.5 ] ]; // [ kx, kz (rad/m), weight ]
	for ( let i = 0; i < P.count; i ++ ) {

		const d = S.getX( i );
		if ( S.getZ( i ) < 0.5 || d <= 0 ) continue;
		const x = P.getX( i ), z = P.getZ( i ), f = amount * Math.min( 1, d / 0.03 );
		let gx = 0, gz = 0;
		waves.forEach( ( [ kx, kz, w ], k ) => {

			const c = w * Math.cos( x * kx + z * kz + seed * ( k + 1 ) * 1.7 + 1.3 * Math.sin( z * 21 + k * 2 + seed ) ), m = Math.hypot( kx, kz );
			gx += c * kx / m;
			gz += c * kz / m;

		} );
		n.fromBufferAttribute( N, i );
		n.x -= f * gx;
		n.z -= f * gz;
		n.normalize();
		N.setXYZ( i, n.x, n.y, n.z );

	}

}

/** Ridged strip cross-section (x across, y up from 0), flat-topped ridges. */
function ridgeProfile( w, h, n ) {

	const p = [ [ - w / 2, 0 ], [ w / 2, 0 ] ], pitch = w / n, g = 0.0016;
	for ( let i = n - 1; i >= 0; i -- ) {

		const c = - w / 2 + pitch * ( i + 0.5 ), r = pitch * 0.30;
		p.push( [ c + r + 0.0006, h - g ], [ c + r, h ], [ c - r, h ], [ c - r - 0.0006, h - g ] );

	}

	return p;

}

/**
 * @param {object} [options]
 * @param {string|object} [options.finish]  finish spec: preset name, per-slot patch or both; slots: frame, metal, hardware, upholstery, rubber, plastic, deck
 * @param {THREE.ColorRepresentation} [options.frameColor] shorthand for finish.frame colour
 * @param {THREE.ColorRepresentation} [options.padColor]   shorthand for finish.upholstery colour
 * @param {number} [options.wear=0.1]  powder-coat edge wear 0..1
 * @param {boolean} [options.welds=true] weld beads at welded joints
 * @param {number} [options.seed=0]    varies the procedural surface patterns
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const root = new THREE.Group();
	root.name = 'military-bench';
	const sd = o.seed * 17;

	const tags = {
		frame: [ 'frame', { seed: 1 + sd, params: { roughness: 0.46, sheen: 0.45, wear: o.wear } } ],
		hookPlate: [ 'metal', { seed: 2 + sd } ],
		zinc: [ 'hardware', { seed: 4 + sd } ],
		washer: [ 'rubber', { seed: 5 + sd, params: { roughness: 0.5 } } ],
		cap: [ 'plastic', { seed: 6 + sd, params: { roughness: 0.5 } } ],
		strip: [ 'plastic', { seed: 8 + sd } ],
		deck: [ 'deck', { seed: 9 + sd, params: { roughness: 0.92, flecks: 0.95, fleckColor: 0x1d1d22 } } ],
	};
	const vinylParams = { grain: 1.15, crease: 0.8, sheen: 0.45, wear: 0.35, stitch: { offsets: [ - 0.006 ] } };

	/** Pad = vinyl shell + board underside: two meshes in one group. */
	function padMesh( geo, name, seed, matrix ) {

		softCreases( geo, seed );
		const [ shellGeo, boardGeo ] = splitGroups( geo );
		const g = new THREE.Group();
		g.name = name;
		g.add( finishTag( new THREE.Mesh( shellGeo ), 'upholstery', { seed: seed + sd, params: vinylParams } ), finishTag( new THREE.Mesh( boardGeo ), 'rubber', { seed: 23 + sd, params: { roughness: 0.66 } } ) );
		g.children[ 0 ].name = `${name} (vinyl)`;
		g.children[ 1 ].name = `${name} (board)`;
		g.traverse( ( m ) => {

			if ( m.isMesh ) m.castShadow = m.receiveShadow = true;

		} );
		g.applyMatrix4( matrix );
		return g;

	}

	const hw = hardwareKit();
	// big dished rubber washer under the crossmember bolts and the hook-plate nuts 
	hw.bumper = G.revolveProfile( [ [ 0.86 * I, 0 ], [ 0.9 * I, 0.05 * I ], [ 0.84 * I, 0.15 * I ], [ 0.62 * I, 0.22 * I ], [ 0.4 * I, 0.22 * I ] ], { segments: 24, creaseAngle: 50 } );

	// --- bin-bound helpers --------------------------------------------------------------
	/** Bolt head (+ flat + lock washer, optional rubber bumper) on a surface; optional washer + nut + stub on the far side. */
	function bolt( bin, p, n, far, opt = {} ) {

		let q = p.clone();
		if ( opt.bumper ) {

			bin.add( 'washer', hw.bumper.clone(), onSurface( q, n ) );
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

				bin.add( 'washer', hw.bumper.clone(), onSurface( f, fn ) );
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
	function plate( bin, key, pts, origin, u, v, n, thick, holes = [], bevel = 0.0008, curve = 10 ) {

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

		bin.add( key, createSweptTubeGeometry( { points: [ a, b ], cornerSegments: 5, width: w, depth: d, side, cutStart, cutEnd, capStart: caps.start, capEnd: caps.end } ) );

	}

	/** Weld bead round a tube (axis through origin) where it meets a plane. */
	function weld( bin, origin, dir, side, w, d, plane, r = 0.003 ) {

		if ( ! o.welds ) return;
		bin.add( 'frame', createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius: 2 * T11, plane } ), { radius: r, ripple: 0.17, pitch: 0.0064, segments: 5 } ) );

	}

	function endCap( bin, at, axis, side, w, d ) {

		// flush 4 mm domed cap (the plug inside the tube is never seen)
		const g = G.createPlateGeometry( G.roundedRectShape( w + 0.001, d + 0.001, 2 * T11 + 0.0005, 6 ), { thickness: 0.004, bevel: 0.0018, bevelSegments: 3, curveSegments: 6 } );
		bin.add( 'cap', g.rotateX( - Math.PI / 2 ).translate( 0, 0.002, 0 ), alongAxis( at, axis, side ) );

	}

	const frame = new Bin();
	const zr = ( z ) => DIM.z0 + z; // measured z (from the rear uprights' front face) -> model z
	const a = DIM.a, b = DIM.b, FX = DIM.frameX;
	const HK = DIM.hook, FT = DIM.foot;
	const capT = 0.004;
	const floorPlane = { point: V( 0, FT.t, 0 ), normal: Y };
	const hitPlane = ( p, d, pl ) => p.clone().addScaledVector( d, pl.point.clone().sub( p ).dot( pl.normal ) / d.dot( pl.normal ) );

	/** Steel floor plate with two anchor holes. */
	function footPlate( cx, cz ) {

		const shape = G.roundedRectShape( FT.w, FT.d, 0.006, 5 );
		for ( const s of [ - 1, 1 ] ) shape.holes.push( G.circlePath( FT.hole, s * FT.holeX, 0 ) );
		const g = G.createPlateGeometry( shape, { thickness: FT.t, bevel: 0.0012, bevelSegments: 2, curveSegments: 14 } );
		g.rotateX( Math.PI / 2 );
		frame.add( 'frame', g, new THREE.Matrix4().makeTranslation( cx, FT.t / 2, cz ) );

	}

	/** Extruded ridged strip: centre p of its base line, running along `dir`, face normal `n`. */
	function ridged( key, p, dir, n, len, w, h, ridges ) {

		const shape = new THREE.Shape( ridgeProfile( w, h, ridges ).map( ( [ x, y ] ) => new THREE.Vector2( x, y ) ) );
		const g = G.createPlateGeometry( shape, { thickness: len, bevel: 0.0003, bevelSegments: 1 } );
		frame.add( key, g, basis( p, new THREE.Vector3().crossVectors( n, dir ), n, dir ) );

	}

	// ===================================================================================
	// Side frames: uprights, hook plates, rails, floor plates
	// ===================================================================================
	const legs = {};
	for ( const [ name, U ] of [ [ 'rear', DIM.rear ], [ 'front', DIM.front ] ] ) {

		const zc = zr( U.front ) - b / 2; // upright centre line
		const tan = Math.tan( U.lean * D2R ), drop = U.drop ?? 0;
		legs[ name ] = {
			...U, zc, drop,
			top: DIM.height - capT - drop,
			z: ( y ) => ( y >= U.cornerY ? zc : zc + U.dir * ( U.cornerY - y ) * tan ),
			axis: V( 0, 1, - U.dir * tan ).normalize(), // leg axis, pointing up
			contacts: HK.contacts.map( ( c ) => c - drop ),
			boltY: HK.boltY.map( ( c ) => c - drop ),
		};

	}

	const CR = DIM.cross;
	const barRests = [];
	for ( const [ name, L ] of Object.entries( legs ) ) {

		const toward = name === 'rear' ? 1 : - 1; // hooks open toward the lifter
		const zBack = L.zc - toward * b / 2; // hook plate edge away from the lifter
		const straightY = L.cornerY + DIM.bendR * Math.tan( L.lean * D2R / 2 ) + 0.005;
		for ( const sx of [ - 1, 1 ] ) {

			const x = sx * FX, out = V( sx, 0, 0 );
			const bolts = [ ...L.boltY, ...( name === 'rear' ? [ CR.upperY - CR.bolt, CR.upperY + CR.bolt ] : [] ) ];
			tube( frame, 'frame', V( x, straightY, L.zc ), Y, X, {
				width: a, depth: b, length: L.top - straightY,
				holes: [ { faces: [ 'left', 'right' ], diameter: 0.5625 * I, positions: bolts.map( ( y ) => y - straightY ) } ],
			} );
			endCap( frame, V( x, L.top, L.zc ), Y, X, a, b );
			const foot = V( x, 0, L.z( 0 ) );
			const path = bentPath( [ V( x, straightY, L.zc ), V( x, L.cornerY, L.zc ), foot ], DIM.bendR, 12 );
			frame.add( 'frame', createSweptTubeGeometry( { points: path, width: a, depth: b, side: X, cutEnd: floorPlane } ) );
			weld( frame, foot, L.axis, X, a, b, floorPlane, 0.003 );
			footPlate( sx * ( DIM.width / 2 - FT.w / 2 ), L.z( 0 ) );

			// bright hook plate on the outer face
			const outline = hookPlateOutline( { body: b, top: L.top, bottom: HK.bottom - L.drop, contacts: L.contacts, hook: HK } );
			plate( frame, 'hookPlate', outline, V( x + sx * a / 2, 0, zBack ), V( 0, 0, toward ), Y, out, HK.t, L.boltY.map( ( y ) => [ b / 2, y, 0.29 * I ] ), 0.0012, 10 );
			for ( const y of L.boltY ) bolt( frame, V( x + sx * ( a / 2 + HK.t ), y, L.zc ), out, V( x - sx * a / 2, y, L.zc ), { farBumper: true, spin: y * 3 + sx } );

			// small black plugs in the rear uprights' front faces 
			if ( name === 'rear' ) for ( const y of [ 0.588, 1.262 ] ) {

				const plug = G.revolveProfile( [ [ 0, 0 ], [ 0.0082, 0 ], [ 0.0086, 0.0008 ], [ 0.0074, 0.0022 ], [ 0.0040, 0.0024 ], [ 0.0034, 0.0012 ], [ 0, 0.0012 ] ], { segments: 20, creaseAngle: 40 } );
				frame.add( 'cap', plug, onSurface( V( x, y, L.zc + b / 2 ), Z ) );

			}

		}

		const xIn = FX + a / 2, zBar = zBack + toward * ( b + HK.proud + HK.rIn );
		L.contacts.forEach( ( y, k ) => barRests.push( {
			name: name === 'rear' ? `hook-${k + 1}` : `front-${k + 1}`, kind: 'hook',
			label: `${name === 'rear' ? 'Rear' : 'Front'} hook ${k + 1} (${[ 'top', 'middle', 'bottom' ][ k ]})`,
			left: V( - ( xIn + HK.t / 2 ), y, zBar ), right: V( xIn + HK.t / 2, y, zBar ),
			faces: { left: [ - xIn, - xIn - HK.t ], right: [ xIn, xIn + HK.t ] },
			normal: Y.clone(), active: true,
			view: { contact: [ 0.75, 0.3, toward ] },
		} ) );

	}

	const CA = DIM.catch;
	const railTop = CA.top - CA.strip;
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * FX, R = legs.rear, F = legs.front;
		// lower rail between the splayed legs
		{

			const y = DIM.lowRailY, pA = V( x, y, R.z( y ) ), pB = V( x, y, F.z( y ) );
			const nA = new THREE.Vector3().crossVectors( X, R.axis ).normalize(), nB = new THREE.Vector3().crossVectors( X, F.axis ).normalize();
			const cA = { point: pA.clone().addScaledVector( nA, b / 2 ), normal: nA }, cB = { point: pB.clone().addScaledVector( nB, - b / 2 ), normal: nB };
			member( frame, 'frame', pA, pB, a, b, X, cA, cB );
			weld( frame, pA, Z, X, a, b, cA, 0.0028 );
			weld( frame, pB, Z, X, a, b, cB, 0.0028 );

		}

		// upper rail + the ridged bar-catch strip with its end screws
		{

			const y = railTop - b / 2, zA = R.zc + b / 2, zB = F.zc - b / 2;
			const cA = { point: V( x, y, zA ), normal: Z.clone() }, cB = { point: V( x, y, zB ), normal: Z.clone() };
			member( frame, 'frame', cA.point, cB.point, a, b, X, cA, cB );
			weld( frame, cA.point, Z, X, a, b, cA, 0.0028 );
			weld( frame, cB.point, Z, X, a, b, cB, 0.0028 );
			ridged( 'strip', V( x, railTop, ( zA + zB ) / 2 ), Z, Y, zB - zA - 0.044, CA.w, CA.strip, 6 );
			for ( const z of [ zA + 0.0125, zB - 0.0125 ] ) frame.add( 'zinc', hw.screw.clone(), onSurface( V( x, railTop, z ), Y, z * 30 ) );

		}

	}

	{

		const zm = ( legs.rear.zc + legs.front.zc ) / 2, w2 = CA.w / 2;
		barRests.push( {
			name: 'catch', kind: 'safety', label: 'Bar catch (side rails, 28 in)',
			left: V( - FX, CA.top, zm ), right: V( FX, CA.top, zm ),
			faces: { left: [ - FX + w2, - FX - w2 ], right: [ FX - w2, FX + w2 ] },
			normal: Y.clone(), active: true,
		} );

	}

	// ===================================================================================
	// Bolted crossmembers between the rear uprights (end plates on the inner faces)
	// ===================================================================================
	const inX = FX - a / 2, epT = 0.375 * I;
	/** y = height on the upright's centre line, up = upright axis there; the tube sits in the rear half . */
	const crossAt = ( y, up ) => {

		const n = new THREE.Vector3().crossVectors( X, up ).normalize(); // the upright's forward normal
		const c = V( 0, y, legs.rear.z( y ) );
		const t = c.clone().addScaledVector( n, - ( b - a ) / 2 );
		member( frame, 'frame', t.clone().add( V( - inX + epT, 0, 0 ) ), t.clone().add( V( inX - epT, 0, 0 ) ), a, b, n, null, null );
		for ( const sx of [ - 1, 1 ] ) {

			const w2 = b / 2 - 0.001, h2 = CR.plateH / 2, ch = 0.008;
			const pts = [ [ - w2 + ch, - h2 ], [ w2 - ch, - h2 ], [ w2, - h2 + ch ], [ w2, h2 - ch ], [ w2 - ch, h2 ], [ - w2 + ch, h2 ], [ - w2, h2 - ch ], [ - w2, - h2 + ch ] ];
			plate( frame, 'frame', pts, c.clone().add( V( sx * inX, 0, 0 ) ), n, up, V( - sx, 0, 0 ), epT, [ [ 0, CR.bolt, 0.29 * I ], [ 0, - CR.bolt, 0.29 * I ] ], 0.001 );
			const pl = { point: V( sx * ( inX - epT ), 0, 0 ), normal: V( sx, 0, 0 ) };
			weld( frame, t.clone().add( pl.point ), X, n, a, b, pl, 0.0028 );
			for ( const s of [ - 1, 1 ] ) {

				const p = c.clone().addScaledVector( up, s * CR.bolt );
				bolt( frame, p.clone().add( V( sx * ( FX + a / 2 ), 0, 0 ) ), V( sx, 0, 0 ), p.clone().add( V( sx * ( inX - epT ), 0, 0 ) ), { bumper: true, spin: s + sx } );

			}

		}

		return { t, n, front: t.clone().addScaledVector( n, a / 2 ) };

	};

	const upper = crossAt( CR.upperY, Y.clone() );
	const lower = crossAt( CR.lowerY, legs.rear.axis.clone() );

	// ===================================================================================
	// Foot bar (front), its leg and floor plate, floor spine
	// ===================================================================================
	const FB = DIM.footBar;
	const fw = V( 0, Math.sin( FB.tilt * D2R ), Math.cos( FB.tilt * D2R ) ); // wide axis of the section, up and forward
	const fn = V( 0, Math.cos( FB.tilt * D2R ), - Math.sin( FB.tilt * D2R ) ); // the face under the lifter's soles, up and back
	const fEnd = ( sx ) => V( sx * FB.x, FB.y, zr( FB.z ) ), fMid = V( 0, FB.y + FB.rise, zr( FB.z + FB.fwd ) );
	{

		const path = bentPath( [ fEnd( - 1 ), fMid, fEnd( 1 ) ], 0.22, 8 );
		frame.add( 'frame', createSweptTubeGeometry( { points: path, width: b, depth: a, side: fw } ) );
		for ( const sx of [ - 1, 1 ] ) endCap( frame, fEnd( sx ), fEnd( sx ).sub( fMid ).normalize(), fw, b, a );
		// ridged rubber tread, one length each side of the bend
		for ( const sx of [ - 1, 1 ] ) {

			const A = fMid.clone().lerp( fEnd( sx ), 0.05 ), B = fMid.clone().lerp( fEnd( sx ), 0.95 );
			const d = B.clone().sub( A ).normalize();
			const n = fn.clone().addScaledVector( d, - fn.dot( d ) ).normalize();
			ridged( 'washer', A.clone().add( B ).multiplyScalar( 0.5 ).addScaledVector( n, a / 2 ), d, n, A.distanceTo( B ), 0.060, 0.004, 9 );

		}

		// leg: in line with the section's wide axis, from the bar's lower edge to the floor plate
		const top = { point: fMid.clone().addScaledVector( fw, - b / 2 ), normal: fw.clone() };
		const foot = hitPlane( fMid, fw, { point: V( 0, 0, 0 ), normal: Y } );
		member( frame, 'frame', foot, top.point.clone(), b, a, X, floorPlane, top );
		weld( frame, foot, fw, X, b, a, floorPlane, 0.003 );
		weld( frame, top.point, fw, X, b, a, top, 0.0026 );
		footPlate( 0, foot.z );

	}

	const legRear = { point: fMid.clone().addScaledVector( fn, a / 2 ), normal: fn.clone() };
	{

		const spineY = DIM.spineTop - a / 2;
		const crossFront = { point: lower.front.clone(), normal: lower.n.clone() };
		const p0 = V( 0, spineY, zr( - 0.2 ) ), p1 = V( 0, spineY, zr( 1.0 ) );
		member( frame, 'frame', p0, p1, b, a, X, crossFront, legRear );
		weld( frame, p0, Z, X, b, a, crossFront, 0.003 );
		weld( frame, p1, Z, X, b, a, legRear, 0.003 );

	}

	// ===================================================================================
	// Back post: 5.9 deg lean, bend, 14.8 deg behind the back pad; stay to the upper crossmember
	// ===================================================================================
	const PO = DIM.post;
	const t1 = Math.tan( PO.lean * D2R ), t2 = Math.tan( PO.lean2 * D2R );
	const postFront = ( y ) => zr( PO.z ) - ( y <= PO.bendY ? ( y - DIM.spineTop ) * t1 : ( PO.bendY - DIM.spineTop ) * t1 + ( y - PO.bendY ) * t2 );
	const n1 = V( 0, Math.sin( PO.lean * D2R ), Math.cos( PO.lean * D2R ) ), n2 = V( 0, Math.sin( PO.lean2 * D2R ), Math.cos( PO.lean2 * D2R ) ); // front face normals
	const u1 = V( 0, n1.z, - n1.y ), u2 = V( 0, n2.z, - n2.y ); // along the post, up
	const spinePlane = { point: V( 0, DIM.spineTop, 0 ), normal: Y };
	const onPost = ( y ) => V( 0, y, postFront( y ) ); // point on the front face
	{

		const nm = n1.clone().add( n2 ).normalize();
		const corner = onPost( PO.bendY ).addScaledVector( nm, - a / 2 / nm.dot( n1 ) );
		const p0 = corner.clone().addScaledVector( u1, - ( corner.y - DIM.spineTop ) / u1.y );
		const p1 = corner.clone().addScaledVector( u2, ( PO.topY - corner.y ) / u2.y );
		frame.add( 'frame', createSweptTubeGeometry( { points: bentPath( [ p0, corner, p1 ], 0.12, 10 ), width: b, depth: a, side: X, cutStart: spinePlane } ) );
		endCap( frame, p1, u2, X, b, a );
		weld( frame, p0, u1, X, b, a, spinePlane, 0.003 );

		// stay: bolted plate on the crossmember's front face, welded stub to the post
		const y = CR.upperY, face = upper.front.z, pw = 0.125, ph = 0.044;
		plate( frame, 'frame', [ [ - pw, - ph ], [ pw, - ph ], [ pw, ph ], [ - pw, ph ] ], V( 0, y, face ), X, Y, Z, epT, [ [ - 0.095, 0, 0.29 * I ], [ 0.095, 0, 0.29 * I ] ], 0.001 );
		for ( const sx of [ - 1, 1 ] ) bolt( frame, V( sx * 0.095, y, face + epT ), Z, V( sx * 0.095, y, face - a ), { spin: sx } );
		const rear = { point: onPost( y ).addScaledVector( n2, - a ), normal: n2.clone() }, fr = { point: V( 0, y, face + epT ), normal: Z.clone() };
		member( frame, 'frame', fr.point, V( 0, y, rear.point.z ), b, 2 * I, X, fr, rear );
		weld( frame, fr.point, Z, X, b, 2 * I, fr, 0.0026 );
		weld( frame, V( 0, y, rear.point.z ), Z, X, b, 2 * I, rear, 0.0026 );

	}

	// pads: the back pad on the 14.8 deg leg, the lumbar pad on the 5.9 deg leg
	for ( const [ name, P, u, n, refY, seed ] of [ [ 'back-pad', DIM.backPad, u2, n2, 0.85, 3 ], [ 'lumbar-pad', DIM.lumbar, u1, n1, 0.45, 7 ] ] ) {

		const c = onPost( P.y0 ).addScaledVector( u, P.len / 2 );
		c.addScaledVector( n, onPost( refY ).sub( c ).dot( n ) ); // sit on its own leg's plane (the bend is behind the gap)
		// pad local: +Y = cushion normal, +Z = down the post (its wider end), X across
		const geo = createUpholsteredPadGeometry( { width: P.w, length: P.len, thickness: P.t, crown: P.crown, taper: P.taper ?? 0, cornerRadius: P.r, edgeRadius: 0.017, bottomRadius: 0.006, bulge: 0.0025, wrap: 0.03, welt: { radius: 0.002 }, segments: { side: 0.014, corner: 10, top: 10 } } );
		const down = u.clone().negate();
		root.add( padMesh( geo, name, seed, basis( c, new THREE.Vector3().crossVectors( n, down ), n, down ) ) );
		// pad bolts from behind the post
		const back = c.clone().addScaledVector( n, - a );
		for ( const s of P.bolts ) bolt( frame, back.clone().addScaledVector( u, s ), n.clone().negate(), null, { spin: s * 30 } );

	}

	// ===================================================================================
	// Spotter deck: longitudinal rails on the lower crossmember, cross bearers, posts, rubber deck
	// ===================================================================================
	{

		const D = DIM.deck;
		const z1 = zr( D.z1 ), z0 = - DIM.depth / 2, under = D.y - D.t;
		const g = G.createPlateGeometry( G.roundedRectShape( D.w, z1 - z0, D.r, 8 ), { thickness: D.t, bevel: 0.007, bevelSegments: 5, curveSegments: 14 } );
		g.rotateX( Math.PI / 2 );
		frame.add( 'deck', g, new THREE.Matrix4().makeTranslation( 0, D.y - D.t / 2, ( z0 + z1 ) / 2 ) );
		// cross bearers (X) under the deck, capped
		const bearerY = under - a / 2, railY = under - a * 1.5, half = D.w / 2 - 0.010;
		for ( const z of [ zr( D.bearerZ ), z0 + 0.045 ] ) {

			tube( frame, 'frame', V( - half, bearerY, z ), X, Y, { width: a, depth: 2 * I, length: 2 * half } );
			for ( const sx of [ - 1, 1 ] ) {

				endCap( frame, V( sx * half, bearerY, z ), V( sx, 0, 0 ), Y, a, 2 * I );
				frame.add( 'zinc', hw.screw.clone(), onSurface( V( sx * 0.36, bearerY - a / 2, z ), V( 0, - 1, 0 ), sx ) );

			}

		}

		// longitudinal rails (Z), capped, on short posts; outer posts run up to the deck
		const zl0 = z0 + 0.022, zl1 = zr( D.railZ1 );
		const topPlane = { point: lower.t.clone().addScaledVector( legs.rear.axis, b / 2 ), normal: legs.rear.axis.clone() };
		const pz = topPlane.point.z;
		for ( const sx of [ - 1, 1 ] ) {

			const x = sx * D.railX, xo = sx * D.postX;
			tube( frame, 'frame', V( x, railY, zl0 ), Z, X, { width: b, depth: a, length: zl1 - zl0 } );
			endCap( frame, V( x, railY, zl0 ), V( 0, 0, - 1 ), X, b, a );
			endCap( frame, V( x, railY, zl1 ), Z, X, b, a );
			for ( const [ px, yTop, pw ] of [ [ x, railY - a / 2, b ], [ xo, under - 0.005, a ] ] ) {

				const cap = { point: V( px, yTop, pz ), normal: Y.clone() };
				member( frame, 'frame', V( px, topPlane.point.y - 0.01, pz ), cap.point, pw, a, X, topPlane, cap );
				weld( frame, V( px, topPlane.point.y, pz ), Y, X, pw, a, topPlane, 0.0026 );

			}

			frame.add( 'frame', G.createBevelBoxGeometry( { width: 0.06, height: 0.005, depth: 0.09, radius: 0.001 } ), new THREE.Matrix4().makeTranslation( sx * ( D.w / 2 - 0.034 ), under - 0.0025, pz ) );

		}

	}

	// ===================================================================================
	// Seat: front post from the spine up to the pad, rail welded between it and the back post
	// ===================================================================================
	const ST = DIM.seat;
	const st = ST.tilt * D2R;
	const uS = V( 0, Math.sin( st ), Math.cos( st ) ), nS = V( 0, Math.cos( st ), - Math.sin( st ) ); // along the seat (forward), seat normal
	const seatUnder = ( z ) => V( 0, ST.yUnder + ( z - ST.z0 ) * Math.tan( st ), zr( z ) );
	const railC = ( z ) => seatUnder( z ).addScaledVector( nS, - a / 2 ); // rail centre line
	{

		const geo = createUpholsteredPadGeometry( { width: ST.w, taper: ST.taper, length: ( ST.z1 - ST.z0 ) / Math.cos( st ), thickness: ST.t, crown: ST.crown, cornerRadius: 0.042, edgeRadius: 0.02, bottomRadius: 0.007, bulge: 0.003, wrap: 0.03, welt: { radius: 0.002 }, segments: { side: 0.014, corner: 10, top: 10 } } );
		root.add( padMesh( geo, 'seat-pad', 11, basis( seatUnder( ( ST.z0 + ST.z1 ) / 2 ), X, nS, uS ) ) );
		const postPlane = { point: onPost( 0.31 ), normal: n1.clone() };
		const c = railC( ST.postZ ), foot = V( 0, DIM.spineTop, c.z );
		const seatPlane = { point: seatUnder( ST.postZ ), normal: nS.clone() }, postRear = { point: V( 0, c.y, c.z - a / 2 ), normal: Z.clone() };
		member( frame, 'frame', foot, V( 0, c.y + 0.02, c.z ), b, a, X, spinePlane, seatPlane );
		weld( frame, foot, Y, X, b, a, spinePlane, 0.003 );
		member( frame, 'frame', railC( 0.10 ), c, b, a, X, postPlane, postRear );
		weld( frame, railC( 0.10 ), uS, X, b, a, postPlane, 0.0028 );
		weld( frame, c, uS, X, b, a, postRear, 0.0028 );
		for ( const z of [ 0.27, 0.42 ] ) bolt( frame, railC( z ).addScaledVector( nS, - a / 2 ), nS.clone().negate(), null, { spin: z * 20 } );

	}

	root.add( ...frame.meshes( 'frame', tags ) );

	// --- anchors --------------------------------------------------------------------------------
	const seatTop = seatUnder( ( ST.z0 + ST.z1 ) / 2 ).addScaledVector( nS, ST.t + ST.crown );
	root.userData.options = { ...o };
	root.userData.anchors = {
		barRests,
		defaultBarRest: 'hook-1',
		seatTop: seatTop.toArray(),
		footRest: fMid.clone().addScaledVector( fn, a / 2 + 0.004 ).toArray(),
		deckTop: [ 0, DIM.deck.y, ( zr( DIM.deck.z1 ) - DIM.depth / 2 ) / 2 ],
	};

	return initFinish( root, meta, finishSpec( o ) );

}
