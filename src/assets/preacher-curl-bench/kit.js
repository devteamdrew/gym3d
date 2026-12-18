// Shared build kit of the preacher curl bench: the sibling Olympic benches' helpers (src/assets/military-bench),
// as a module. No asset-specific numbers in here.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from '../../geometry/index.js';
import { finishTag, parseFinishSpec } from '../../core/finish.js';
import { createSweptTubeGeometry, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';

export const I = G.INCH;
export const T11 = G.GAUGE[ 11 ];
export const D2R = Math.PI / 180;

export const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
export const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );

/** Matrix from an origin and a basis (u -> local X, v -> local Y, n -> local Z). */
export const basis = ( o, u, v, n ) => new THREE.Matrix4().makeBasis( u, v, n ).setPosition( o );

/** Matrix that stands a +Y part on a surface point p with outward normal nrm. */
export function onSurface( p, nrm, spin = 0 ) {

	const y = nrm.clone().normalize();
	const ref = Math.abs( y.y ) > 0.9 ? V( 1, 0, 0 ) : V( 0, 1, 0 );
	const x = new THREE.Vector3().crossVectors( ref, y ).normalize();
	const z = new THREE.Vector3().crossVectors( x, y ).normalize();
	const m = basis( p, x, y, z );
	if ( spin ) m.multiply( new THREE.Matrix4().makeRotationY( spin ) );
	return m;

}

/** Basis for a +Y-built part whose local Y runs along `axis` and local X along `side`. */
export function alongAxis( origin, axis, side ) {

	const yv = axis.clone().normalize();
	const xv = side.clone().addScaledVector( yv, - side.dot( yv ) ).normalize();
	const zv = new THREE.Vector3().crossVectors( xv, yv );
	return basis( origin, xv, yv, zv );

}

/** Collects geometries per material key and merges them. */
export class Bin {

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
export function splitGroups( geo ) {

	return geo.groups.map( ( g ) => {

		const part = new THREE.BufferGeometry();
		for ( const [ k, a ] of Object.entries( geo.attributes ) ) part.setAttribute( k, a );
		part.setIndex( new THREE.BufferAttribute( geo.index.array.slice( g.start, g.start + g.count ), 1 ) );
		return part;

	} );

}

/** options.finish with the colour shorthands folded in (an explicit finish slot patch merges over them). */
export function finishSpec( o ) {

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

/** Part makers bound to one Bin. `welds: false` leaves every weld bead out. */
export function createMakers( bin, { welds = true } = {} ) {

	const hw = hardwareKit();
	// big dished rubber washer under the through-bolts 
	hw.bumper = G.revolveProfile( [ [ 0.88 * I, 0 ], [ 0.9 * I, 0.04 * I ], [ 0.86 * I, 0.1 * I ], [ 0.72 * I, 0.2 * I ], [ 0.56 * I, 0.25 * I ], [ 0.49 * I, 0.25 * I ], [ 0.45 * I, 0.2 * I ], [ 0.2 * I, 0.2 * I ] ], { segments: 32, creaseAngle: 40 } );

	// --- bin-bound helpers --------------------------------------------------------------
	/** Bolt head (+ flat + lock washer, optional rubber bumper) on a surface; optional washer + nut + stub on the far side. */
	function bolt( p, n, far, opt = {} ) {

		let q = p.clone();
		if ( opt.bumper ) {

			bin.add( 'washer', hw.bumper.clone(), onSurface( q, n ) );
			q = q.clone().addScaledVector( n, 0.2 * I );

		}

		if ( ! opt.bumper ) { // in a dished washer the head sits straight in the recess 

			bin.add( 'zinc', hw.flatWasher.clone(), onSurface( q, n ) );
			q = q.clone().addScaledVector( n, 0.1 * I );
			bin.add( 'zinc', hw.lockWasher.clone(), onSurface( q, n ) );
			q = q.clone().addScaledVector( n, 0.125 * I );

		}

		bin.add( 'zinc', hw.head.clone(), onSurface( q, n, opt.spin ?? 0.3 ) );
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
	function plate( key, pts, origin, u, v, n, thick, holes = [], bevel = 0.0008, curve = 10 ) {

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
	function tube( key, start, axis, side, opts ) {

		bin.add( key, G.createTubeGeometry( { wall: T11, ...opts } ), alongAxis( start, axis, side ) );

	}

	/** Straight swept member between a and b with optional cut planes and caps. */
	function member( key, a, b, w, d, side, cutStart, cutEnd, caps = {} ) {

		bin.add( key, createSweptTubeGeometry( { points: [ a, b ], cornerSegments: 5, width: w, depth: d, side, cutStart, cutEnd, capStart: caps.start, capEnd: caps.end } ) );

	}

	/** Weld bead round a tube (axis through origin) where it meets a plane. */
	function weld( origin, dir, side, w, d, plane, r = 0.003 ) {

		if ( ! welds ) return;
		bin.add( 'frame', createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius: 2 * T11, plane } ), { radius: r, ripple: 0.17, pitch: 0.0064, segments: 5 } ) );

	}

	function endCap( at, axis, side, w, d ) {

		// flush 4 mm domed cap (the plug inside the tube is never seen)
		const g = G.createPlateGeometry( G.roundedRectShape( w + 0.001, d + 0.001, 2 * T11 + 0.0005, 6 ), { thickness: 0.004, bevel: 0.0018, bevelSegments: 3, curveSegments: 6 } );
		bin.add( 'cap', g.rotateX( - Math.PI / 2 ).translate( 0, 0.002, 0 ), alongAxis( at, axis, side ) );

	}

	return { hw, bolt, plate, tube, member, weld, endCap };

}
