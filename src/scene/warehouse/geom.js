// Geometry helpers for the warehouse shell: oriented boxes between points, I / Z / C sections,
// cell decomposition of walls with openings, trapezoidal profiled sheet and flat panels in a
// wall frame, merging. All return indexed or non-indexed BufferGeometry with normals + uvs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();

/** Merge geometries (mixing indexed and non-indexed is fine): keeps position, normal, uv. */
export function merge( list ) {

	const clean = list.filter( Boolean ).map( ( g ) => {

		const n = g.index ? g.toNonIndexed() : g;
		for ( const k of Object.keys( n.attributes ) ) if ( ! [ 'position', 'normal', 'uv' ].includes( k ) ) n.deleteAttribute( k );
		if ( ! n.attributes.uv ) n.setAttribute( 'uv', new THREE.Float32BufferAttribute( new Float32Array( n.attributes.position.count * 2 ), 2 ) );
		if ( ! n.attributes.normal ) n.computeVertexNormals();
		return n;

	} );
	if ( ! clean.length ) return new THREE.BufferGeometry();
	return mergeGeometries( clean, false );

}

/** Axis-aligned box from min/max corners (world-baked). */
export function aabb( x0, x1, y0, y1, z0, z1 ) {

	const g = new THREE.BoxGeometry( Math.abs( x1 - x0 ), Math.abs( y1 - y0 ), Math.abs( z1 - z0 ) );
	g.translate( ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, ( z0 + z1 ) / 2 );
	return g;

}

/**
 * Box of cross-section w (along `side`) x h from a to b (world-baked).
 * @param {THREE.Vector3} side  a direction roughly perpendicular to b - a (cross-section width axis)
 */
export function beam( a, b, w, h, side = new THREE.Vector3( 1, 0, 0 ) ) {

	const d = new THREE.Vector3().subVectors( b, a );
	const len = d.length();
	const g = new THREE.BoxGeometry( w, h, len );
	const z = d.clone().normalize();
	let x = side.clone().sub( z.clone().multiplyScalar( side.dot( z ) ) );
	if ( x.lengthSq() < 1e-8 ) x = Math.abs( z.y ) < 0.9 ? new THREE.Vector3( 0, 1, 0 ).cross( z ) : new THREE.Vector3( 1, 0, 0 );
	x.normalize();
	const y = new THREE.Vector3().crossVectors( z, x );
	_m.makeBasis( x, y, z ).setPosition( a.clone().add( b ).multiplyScalar( 0.5 ) );
	g.applyMatrix4( _m );
	return g;

}

/** Cylinder from a to b (world-baked). */
export function rod( a, b, r, seg = 10 ) {

	const d = new THREE.Vector3().subVectors( b, a );
	const g = new THREE.CylinderGeometry( r, r, d.length(), seg, 1, false );
	_q.setFromUnitVectors( new THREE.Vector3( 0, 1, 0 ), d.clone().normalize() );
	_m.makeRotationFromQuaternion( _q ).setPosition( a.clone().add( b ).multiplyScalar( 0.5 ) );
	g.applyMatrix4( _m );
	return g;

}

/** Universal beam / column I-section in the XY plane (depth along Y, flanges along X), extruded along +Z by len. */
export function iSection( depth, width, tw, tf, len ) {

	const s = new THREE.Shape();
	const d = depth / 2, b = width / 2, w = tw / 2;
	s.moveTo( - b, - d ); s.lineTo( b, - d ); s.lineTo( b, - d + tf ); s.lineTo( w, - d + tf ); s.lineTo( w, d - tf );
	s.lineTo( b, d - tf ); s.lineTo( b, d ); s.lineTo( - b, d ); s.lineTo( - b, d - tf ); s.lineTo( - w, d - tf );
	s.lineTo( - w, - d + tf ); s.lineTo( - b, - d + tf ); s.closePath();
	const g = new THREE.ExtrudeGeometry( s, { depth: len, bevelEnabled: false, steps: 1 } );
	return g;

}

/** Cold-formed Z purlin section (depth along Y, lips), extruded along +Z by len. */
export function zSection( depth, flange, t, len ) {

	const s = new THREE.Shape();
	const d = depth / 2, f = flange, lip = 0.02;
	// closed outline of a thin Z with lips; web at x in [0, t]
	const outline = [ [ 0, - d ], [ f, - d ], [ f, - d + lip ], [ f - t, - d + lip ], [ f - t, - d + t ], [ t, - d + t ], [ t, d ], [ - f, d ], [ - f, d - lip ], [ - f + t, d - lip ], [ - f + t, d - t ], [ 0, d - t ] ];
	s.moveTo( ...outline[ 0 ] );
	for ( let i = 1; i < outline.length; i ++ ) s.lineTo( ...outline[ i ] );
	s.closePath();
	return new THREE.ExtrudeGeometry( s, { depth: len, bevelEnabled: false, steps: 1 } );

}

/** Cold-formed C (channel) section, extruded along +Z. Opening faces +X. */
export function cSection( depth, flange, t, len ) {

	const d = depth / 2;
	const o = [ [ 0, - d ], [ flange, - d ], [ flange, - d + t ], [ t, - d + t ], [ t, d - t ], [ flange, d - t ], [ flange, d ], [ 0, d ] ];
	const s = new THREE.Shape();
	s.moveTo( ...o[ 0 ] );
	for ( let i = 1; i < o.length; i ++ ) s.lineTo( ...o[ i ] );
	s.closePath();
	return new THREE.ExtrudeGeometry( s, { depth: len, bevelEnabled: false, steps: 1 } );

}

// ---------------------------------------------------------------------------------------------
// Walls: a frame maps wall coordinates (u along, v up, h out) to world.
//   frame = { o: Vector3, u: Vector3, v: Vector3, n: Vector3 }  with u x v = n (outward)

export function frame( o, u, v ) {

	const U = new THREE.Vector3( ...u ).normalize(), V = new THREE.Vector3( ...v ).normalize();
	return { o: new THREE.Vector3( ...o ), u: U, v: V, n: new THREE.Vector3().crossVectors( U, V ) };

}

const at = ( f, u, v, h ) => f.o.clone().addScaledVector( f.u, u ).addScaledVector( f.v, v ).addScaledVector( f.n, h );

/**
 * Split rect [u0,u1]x[v0,v1] into cells that avoid the holes ([u0,u1,v0,v1] each).
 * v1 may be Infinity (= the caller's top line).
 */
export function cells( u0, u1, v0, v1, holes = [] ) {

	const us = new Set( [ u0, u1 ] ), vs = new Set( [ v0, v1 ] );
	for ( const h of holes ) {

		for ( const u of [ h[ 0 ], h[ 1 ] ] ) if ( u > u0 && u < u1 ) us.add( u );
		for ( const v of [ h[ 2 ], h[ 3 ] ] ) if ( v > v0 && v < v1 ) vs.add( v );

	}

	const U = [ ...us ].sort( ( a, b ) => a - b ), V = [ ...vs ].sort( ( a, b ) => a - b );
	const out = [];
	for ( let j = 0; j < V.length - 1; j ++ ) {

		let run = null;
		for ( let i = 0; i < U.length - 1; i ++ ) {

			const cu = ( U[ i ] + U[ i + 1 ] ) / 2;
			const cv = Number.isFinite( V[ j + 1 ] ) ? ( V[ j ] + V[ j + 1 ] ) / 2 : V[ j ] + 0.01;
			const inHole = holes.some( ( h ) => cu > h[ 0 ] && cu < h[ 1 ] && cv > h[ 2 ] && cv < h[ 3 ] );
			if ( inHole ) {

				if ( run ) out.push( run );
				run = null;

			} else if ( run ) run[ 1 ] = U[ i + 1 ];
			else run = [ U[ i ], U[ i + 1 ], V[ j ], V[ j + 1 ] ];

		}

		if ( run ) out.push( run );

	}

	return out;

}

/** Flat panel cells in a frame at offset h (flip = face -n). top(u) used where v1 is Infinity. */
export function flatPanels( f, list, { h = 0, flip = false, top = null } = {} ) {

	const pos = [], nor = [], uv = [];
	const n = flip ? f.n.clone().negate() : f.n;
	for ( const [ u0, u1, v0, v1 ] of list ) {

		// if the top line has a kink inside the cell (gable apex at u = 0), split there
		const us = ! Number.isFinite( v1 ) && u0 < 0 && u1 > 0 ? [ u0, 0, u1 ] : [ u0, u1 ];
		for ( let k = 0; k < us.length - 1; k ++ ) {

			const a = us[ k ], b = us[ k + 1 ];
			const ta = Number.isFinite( v1 ) ? v1 : top( a ), tb = Number.isFinite( v1 ) ? v1 : top( b );
			const q = [ at( f, a, v0, h ), at( f, b, v0, h ), at( f, b, tb, h ), at( f, a, ta, h ) ];
			const tri = flip ? [ 0, 2, 1, 0, 3, 2 ] : [ 0, 1, 2, 0, 2, 3 ];
			for ( const i of tri ) {

				pos.push( q[ i ].x, q[ i ].y, q[ i ].z );
				nor.push( n.x, n.y, n.z );
				uv.push( i === 1 || i === 2 ? b : a, i >= 2 ? ( i === 2 ? tb : ta ) : v0 );

			}

		}

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	return g;

}

// trapezoidal profile (fraction of pitch -> height fraction of depth)
const TRAP = [ [ 0, 0 ], [ 0.58, 0 ], [ 0.66, 1 ], [ 0.84, 1 ], [ 0.92, 0 ], [ 1, 0 ] ];

/**
 * Trapezoidal profiled sheet over the cells (ribs run along v, the profile varies along u).
 * Facets have their own normals (crisp ribs). Ribs are aligned to a global u grid.
 */
export function profiledSheet( f, list, { pitch = 0.25, depth = 0.032, h = 0, top = null, profile = TRAP } = {} ) {

	const pos = [], nor = [], uv = [];
	const T = new THREE.Vector3(), N = new THREE.Vector3();
	const height = ( u ) => {

		const k = Math.floor( u / pitch );
		const fr = u / pitch - k;
		for ( let i = 0; i < profile.length - 1; i ++ ) {

			const [ a, ha ] = profile[ i ], [ b, hb ] = profile[ i + 1 ];
			if ( fr >= a && fr <= b ) return ( ha + ( hb - ha ) * ( b > a ? ( fr - a ) / ( b - a ) : 0 ) ) * depth;

		}

		return 0;

	};

	for ( const [ u0, u1, v0, v1 ] of list ) {

		// breakpoints along u: profile corners inside [u0,u1] (+ apex at 0 for gables)
		const br = [ u0, u1 ];
		for ( let k = Math.floor( u0 / pitch ); k <= Math.ceil( u1 / pitch ); k ++ ) for ( const [ p ] of profile ) {

			const u = ( k + p ) * pitch;
			if ( u > u0 + 1e-6 && u < u1 - 1e-6 ) br.push( u );

		}

		if ( ! Number.isFinite( v1 ) && u0 < 0 && u1 > 0 ) br.push( 0 );
		br.sort( ( a, b ) => a - b );
		for ( let i = 0; i < br.length - 1; i ++ ) {

			const a = br[ i ], b = br[ i + 1 ];
			if ( b - a < 1e-6 ) continue;
			// facet height: evaluate at the facet's interior to pick the right segment
			const ha = height( a + 1e-7 ), hb = height( b - 1e-7 );
			const ta = Number.isFinite( v1 ) ? v1 : top( a ), tb = Number.isFinite( v1 ) ? v1 : top( b );
			T.copy( f.u ).multiplyScalar( b - a ).addScaledVector( f.n, hb - ha );
			N.crossVectors( T, f.v ).normalize();
			const q = [ at( f, a, v0, h + ha ), at( f, b, v0, h + hb ), at( f, b, tb, h + hb ), at( f, a, ta, h + ha ) ];
			for ( const k of [ 0, 1, 2, 0, 2, 3 ] ) {

				pos.push( q[ k ].x, q[ k ].y, q[ k ].z );
				nor.push( N.x, N.y, N.z );
				uv.push( k === 1 || k === 2 ? b : a, k >= 2 ? ( k === 2 ? tb : ta ) : v0 );

			}

		}

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	return g;

}

/** Mesh helper: name, shadows (cast default true). */
export function mesh( geo, mat, name, { cast = true, receive = true } = {} ) {

	const m = new THREE.Mesh( geo, mat );
	m.name = name;
	m.castShadow = cast;
	m.receiveShadow = receive;
	m.userData.castShadow = cast;
	return m;

}
