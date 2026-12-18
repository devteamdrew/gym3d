// Adjustable ab / decline bench, in the style of a commercial adjustable decline bench. Values are tagged SOURCE (published) or ESTIMATED.
//
// FRONT (+Z) is the roller end (T foot, transport wheels); the low end of the back pad and the
// transport handle are at -Z.
//
// The adjustment is the real one, a flip-over lever with TWO positions:
//   pad frame   one bent rail carries both pads and pivots on a bracket at the upright (`hinge`)
//   strut       hangs from a clevis under the rail; a cross tube is welded across its foot
//   lever       two link plates on a pivot through the spine hold that cross tube; handle on the -X link
//   strip       rubber strip on the spine. HIGH: the links lean toward the foot end, past centre, and the
//               cross tube sits on the strip. LOW: the links are flipped to the other end of the strip and
//               the rail comes down on the angled rubber block on the end post.
// `solveLinkage()` derives link and strut from the measured pivots so both positions close exactly, and
// `linkagePose( K, u )` gives every part's pose at any point of the swing (0 = high, 1 = low).
//
// Finish slots: frame, metal (roller axles and collars), hardware, upholstery, rubber, plastic.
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

/** Real-world dimensions (metres). Points are [ y, z ]. */
export const DIM = {
	width: 28 * I, depth: 64 * I, height: 37 * I, // SOURCE
	a: 1.5 * I, b: 3 * I, // tube section of the frame and the pad rail
	spine: { y0: 0.0175, zT: 0.695 }, // underside; centre of the T foot tube
	upright: { z: 0.363, top: 0.800 },
	gusset: { y: 0.236, w: 1 * I, d: 2 * I },
	endPost: { z: - 0.611, d: 2 * I },
	rollers: [ [ 0.7375, 0.363 ], [ 0.707, 0.6572 ] ], // knee pair on the upright, ankle pair on the rear arm
	roller: { r: 0.0715, x0: 0.0555, x1: 0.2645, axle: 0.0127, collarR: 0.020, end: 0.2855 },
	arm: { y0: 0.5047, bend: [ 0.6015, 0.5623 ], past: 0.050, r: 0.28 },
	post: { z: 0.461, r: 0.0127, grip: 0.017, gripY: 0.790, bend: 0.040 },
	hinge: [ 0.5029, 0.2694 ],
	rail: { seatDeg: 5, backDeg: 15, bend: 0.4045, end: 0.6515, start: - 0.018 },
	drop: 10, // degrees between the two positions
	clevisPin: [ 0.315, - 0.4137 ], // high position
	lever: { pivot: [ 0.0556, - 0.2960 ], w: 1.5 * I, t: 0.25 * I, inner: 0.0380, tube: 0.0127, handleX: 0.150, handleTip: 0.290, handleDeg: 5, grip: 0.150 },
	strip: { top: 0.1191, half: 0.166, w: 0.034, bolt: 0.146 },
	strut: { w: 2 * I, t: 0.75 * I },
	block: { w: 0.102, d: 0.054, t: 0.032, plate: 0.25 * I },
	seat: { s: 0.2114, len: 0.406, wide: 0.437, narrow: 0.356, rBig: 0.093, t: 0.052, crown: 0.005, tabs: [ 0.078, 0.338 ] },
	back: { s: 0.3676, len: 0.635, w: 0.290, t: 0.053, crown: 0.005, tabs: [ 0.110, 0.365, 0.604 ] },
	tab: { w: 0.152, d: 0.038, t: 0.25 * I, bolt: 0.058 },
	foot: { w: 0.0825, len: 0.178, plate: 0.25 * I, rubber: 0.0112, lip: 0.013, lipTop: 0.0212 },
	frontFoot: { x: 0.296, z: 0.654 },
	wheel: { x: 0.196, y: 0.047, r: 1.5 * I, w: 0.030 },
	transport: { y: 0.0570, z: - 0.7535, x: 0.150, r: 0.0127, grip: 0.0165, bend: 0.045, gripLen: 0.112 },
};

/** The two real positions: back-pad decline in degrees, high first. */
export const BACK_ANGLES = [ DIM.rail.backDeg, DIM.rail.backDeg + DIM.drop ];

export const DEFAULTS = { backAngle: BACK_ANGLES[ 0 ], wear: 0.1, welds: true, seed: 0 };

// ---------------------------------------------------------------------------------
// Linkage (planar, [ y, z ])

/** Link half-swing and strut length that close both positions on the measured pivots. */
export function solveLinkage() {

	const [ hy, hz ] = DIM.hinge, [ py, pz ] = DIM.lever.pivot, fy = DIM.strip.top + DIM.lever.tube;
	const rel = [ DIM.clevisPin[ 0 ] - hy, DIM.clevisPin[ 1 ] - hz ];
	const swing = ( deg ) => { // clevis pin after the pad frame has dropped by deg

		const c = Math.cos( deg * D2R ), s = Math.sin( deg * D2R );
		return [ hy + rel[ 0 ] * c + rel[ 1 ] * s, hz - rel[ 0 ] * s + rel[ 1 ] * c ];

	};

	// the cross tube rests on the strip at pivot -+ d; one strut length must fit both, which is linear in d
	const C1 = swing( 0 ), C2 = swing( DIM.drop );
	const p = C1[ 1 ] - pz, q = C2[ 1 ] - pz, h1 = C1[ 0 ] - fy, h2 = C2[ 0 ] - fy;
	const d = ( q * q - p * p + h2 * h2 - h1 * h1 ) / ( 2 * ( p + q ) );
	return {
		swing, d, footY: fy,
		strut: Math.hypot( p + d, h1 ),
		link: Math.hypot( d, fy - py ),
		a0: Math.atan2( fy - py, - d ), // link angle from +Z in the high position ( > 90 deg )
		a1: Math.atan2( fy - py, d ),
		pinR: Math.hypot( ...rel ),
		pinA: Math.atan2( rel[ 0 ], rel[ 1 ] ),
	};

}

/** Pose at swing u: link angle (rad from +Z), strut foot, clevis pin, pad-frame drop (deg). */
export function linkagePose( K, u ) {

	const a = K.a0 + ( K.a1 - K.a0 ) * u;
	const F = [ DIM.lever.pivot[ 0 ] + K.link * Math.sin( a ), DIM.lever.pivot[ 1 ] + K.link * Math.cos( a ) ];
	// clevis pin: on its circle about the hinge, one strut length from F, on the upper side
	const [ hy, hz ] = DIM.hinge, dy = F[ 0 ] - hy, dz = F[ 1 ] - hz, D = Math.hypot( dy, dz );
	const along = ( K.pinR ** 2 - K.strut ** 2 + D * D ) / ( 2 * D ), off = Math.sqrt( K.pinR ** 2 - along * along );
	const C = [ hy + ( dy * along - dz * off ) / D, hz + ( dz * along + dy * off ) / D ];
	const turn = ( Math.atan2( C[ 0 ] - hy, C[ 1 ] - hz ) - K.pinA ) / D2R;
	return { a, F, C, drop: ( ( turn + 540 ) % 360 ) - 180 };

}

// ---------------------------------------------------------------------------------
// helpers (same kit as the sibling benches)

const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
const yz = ( [ y, z ], x = 0 ) => V( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );
const at = ( x, y, z ) => new THREE.Matrix4().makeTranslation( x, y, z );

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
	return basis( origin, xv, yv, new THREE.Vector3().crossVectors( xv, yv ) );

}

/** Collects geometries per material key and merges them; `origin` is subtracted (moving groups). */
class Bin {

	constructor( origin = V( 0, 0, 0 ) ) {

		this.map = new Map();
		this.origin = origin;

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
			merged.translate( - this.origin.x, - this.origin.y, - this.origin.z );
			merged.computeBoundingBox();
			merged.computeBoundingSphere();
			const mesh = new THREE.Mesh( merged );
			finishTag( mesh, tags[ key ][ 0 ], tags[ key ][ 1 ] );
			mesh.name = `${prefix} (${key})`;
			mesh.castShadow = mesh.receiveShadow = true;
			out.push( mesh );

		}

		return out;

	}

}

/** Indexed geometry from arrays; triangles are turned to agree with the given normals. */
function rawGeometry( pos, nor, uv, idx ) {

	const P = ( k ) => V( pos[ 3 * k ], pos[ 3 * k + 1 ], pos[ 3 * k + 2 ] ), N = ( k ) => V( nor[ 3 * k ], nor[ 3 * k + 1 ], nor[ 3 * k + 2 ] );
	for ( let t = 0; t < idx.length; t += 3 ) {

		const [ a, b, c ] = [ idx[ t ], idx[ t + 1 ], idx[ t + 2 ] ], A = P( a );
		const f = P( b ).sub( A ).cross( P( c ).sub( A ) );
		if ( f.dot( N( a ).add( N( b ) ).add( N( c ) ) ) < 0 ) {

			idx[ t + 1 ] = c;
			idx[ t + 2 ] = b;

		}

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	return g;

}

/** Round tube swept along a polyline (parallel-transported frame), open ends. */
function roundTubeGeometry( points, radius, radial = 20 ) {

	const n = points.length;
	const T = points.map( ( p, i ) => points[ Math.min( n - 1, i + 1 ) ].clone().sub( points[ Math.max( 0, i - 1 ) ] ).normalize() );
	const nrm = Math.abs( T[ 0 ].x ) < 0.9 ? V( 1, 0, 0 ) : V( 0, 1, 0 );
	nrm.addScaledVector( T[ 0 ], - nrm.dot( T[ 0 ] ) ).normalize();
	const pos = [], nor = [], uv = [], idx = [];
	let len = 0;
	for ( let i = 0; i < n; i ++ ) {

		if ( i > 0 ) {

			len += points[ i ].distanceTo( points[ i - 1 ] );
			nrm.applyQuaternion( new THREE.Quaternion().setFromUnitVectors( T[ i - 1 ], T[ i ] ) ).addScaledVector( T[ i ], - nrm.dot( T[ i ] ) ).normalize();

		}

		const bin = new THREE.Vector3().crossVectors( T[ i ], nrm );
		for ( let k = 0; k <= radial; k ++ ) {

			const a = ( k / radial ) * Math.PI * 2;
			const d = nrm.clone().multiplyScalar( Math.cos( a ) ).addScaledVector( bin, Math.sin( a ) );
			pos.push( points[ i ].x + d.x * radius, points[ i ].y + d.y * radius, points[ i ].z + d.z * radius );
			nor.push( d.x, d.y, d.z );
			uv.push( a * radius, len );

		}

	}

	for ( let i = 0; i < n - 1; i ++ ) for ( let k = 0; k < radial; k ++ ) {

		const a = i * ( radial + 1 ) + k, b = a + radial + 1;
		idx.push( a, a + 1, b, a + 1, b + 1, b );

	}

	return rawGeometry( pos, nor, uv, idx );

}

/**
 * Bent plate bracket: a sheet of thickness t that follows a 2D path, its edges broken by a small chamfer.
 * stations: [ { p: Vector3 (mid-sheet), n: Vector3 (sheet normal), e0, e1 } ], e0..e1 = extent along `edge`.
 */
function bentPlateGeometry( stations, edge, t, c = 0.0009 ) {

	const ring = ( s ) => {

		const h = t / 2, pt = ( a, e ) => s.p.clone().addScaledVector( s.n, a ).addScaledVector( edge, e );
		return [ pt( h, s.e0 + c ), pt( h, s.e1 - c ), pt( h - c, s.e1 ), pt( - h + c, s.e1 ), pt( - h, s.e1 - c ), pt( - h, s.e0 + c ), pt( - h + c, s.e0 ), pt( h - c, s.e0 ) ];

	};

	const R = stations.map( ring ), mid = stations.map( ( s ) => s.p.clone().addScaledVector( edge, ( s.e0 + s.e1 ) / 2 ) );
	const pos = [], nor = [], uv = [], idx = [];
	for ( let k = 0; k < 8; k ++ ) {

		const k2 = ( k + 1 ) % 8, base = pos.length / 3;
		R.forEach( ( r, i ) => {

			const i0 = Math.max( 0, i - 1 ), i1 = Math.min( R.length - 1, i + 1 );
			const tan = R[ i1 ][ k ].clone().add( R[ i1 ][ k2 ] ).sub( R[ i0 ][ k ] ).sub( R[ i0 ][ k2 ] );
			const n = tan.cross( r[ k2 ].clone().sub( r[ k ] ) ).normalize();
			if ( n.dot( r[ k ].clone().add( r[ k2 ] ).multiplyScalar( 0.5 ).sub( mid[ i ] ) ) < 0 ) n.negate();
			for ( const p of [ r[ k ], r[ k2 ] ] ) {

				pos.push( p.x, p.y, p.z );
				nor.push( n.x, n.y, n.z );
				uv.push( p.z + p.x, p.y );

			}

			if ( i ) idx.push( base + 2 * i - 2, base + 2 * i - 1, base + 2 * i, base + 2 * i - 1, base + 2 * i + 1, base + 2 * i );

		} );

	}

	for ( const [ i, j ] of [ [ 0, 1 ], [ R.length - 1, R.length - 2 ] ] ) {

		const n = mid[ i ].clone().sub( mid[ j ] ).normalize(), base = pos.length / 3;
		for ( const p of R[ i ] ) {

			pos.push( p.x, p.y, p.z );
			nor.push( n.x, n.y, n.z );
			uv.push( p.x, p.y );

		}

		for ( let k = 1; k < 7; k ++ ) idx.push( base, base + k, base + k + 1 );

	}

	return rawGeometry( pos, nor, uv, idx );

}

/**
 * U bracket (rail clevis, hinge bracket): web of outer width 2 * half against a face, two flanges of length
 * `reach` (web face to pin) that taper from `root` (extent at the web) to a round nose about the pin.
 * Local frame: pin at the origin, `out` = from the pin to the web, `edge` = the extent direction.
 */
function uBracket( { half, reach, t, corner, root, nose, out, edge } ) {

	const st = [], r = corner - t / 2, hm = half - t / 2, wm = reach - t / 2;
	const ext = ( d ) => { // d = distance from the pin toward the web

		if ( d <= 0 ) {

			const h = Math.max( 0.0012, Math.sqrt( Math.max( 0, nose * nose - d * d ) ) );
			return [ - h, h ];

		}

		const k = Math.min( 1, d / ( reach - corner ) );
		return [ - nose + ( root[ 0 ] + nose ) * k, nose + ( root[ 1 ] - nose ) * k ];

	};

	const add = ( x, d, nx, nd ) => {

		const [ e0, e1 ] = ext( d );
		st.push( { p: V( x, 0, 0 ).addScaledVector( out, d ), n: V( nx, 0, 0 ).addScaledVector( out, nd ), e0, e1 } );

	};

	const half1 = [];
	for ( let i = 0; i <= 10; i ++ ) half1.push( [ hm, - nose * Math.cos( ( i / 10 ) * Math.PI / 2 ), 1, 0 ] );
	half1.push( [ hm, ( wm - r ) * 0.5, 1, 0 ] );
	for ( let i = 0; i <= 8; i ++ ) {

		const a = ( i / 8 ) * Math.PI / 2;
		half1.push( [ hm - r + r * Math.cos( a ), wm - r + r * Math.sin( a ), Math.cos( a ), Math.sin( a ) ] );

	}

	for ( const s of half1 ) add( ...s );
	for ( const [ x, d, nx, nd ] of half1.slice().reverse() ) add( - x, d, - nx, nd );
	return bentPlateGeometry( st, edge, t );

}

/** Rubber grip sleeve, domed at the far end; base on y = 0, along +Y. */
const gripGeometry = ( r, len, bore ) => G.revolveProfile( [ [ bore, 0 ], [ r - 0.0015, 0 ], [ r, 0.0015 ], [ r, len - 0.012 ], [ r - 0.0016, len - 0.0056 ], [ r - 0.0055, len - 0.0016 ], [ r - 0.0105, len ], [ 0, len + 0.0003 ] ], { segments: 32, creaseAngle: 50 } );

/** Split an indexed geometry with groups into one geometry per group (attributes shared). */
function splitGroups( geo ) {

	return geo.groups.map( ( g ) => {

		const part = new THREE.BufferGeometry();
		for ( const [ k, a ] of Object.entries( geo.attributes ) ) part.setAttribute( k, a );
		part.setIndex( new THREE.BufferAttribute( geo.index.array.slice( g.start, g.start + g.count ), 1 ) );
		return part;

	} );

}

/** Average the normals of coincident vertices (after a warp and computeVertexNormals). */
function weldNormals( geo ) {

	const P = geo.attributes.position, N = geo.attributes.normal, S = geo.attributes.gymSeam, sum = new Map();
	const key = ( i ) => `${Math.round( P.getX( i ) * 2e5 )},${Math.round( P.getY( i ) * 2e5 )},${Math.round( P.getZ( i ) * 2e5 )},${S.getZ( i )}`;
	for ( let i = 0; i < P.count; i ++ ) {

		const k = key( i ), v = sum.get( k ) ?? V( 0, 0, 0 );
		sum.set( k, v.add( V( N.getX( i ), N.getY( i ), N.getZ( i ) ) ) );

	}

	for ( const v of sum.values() ) {

		if ( v.lengthSq() < 0.05 ) v.set( 0, 1, 0 );
		v.normalize();

	}

	for ( let i = 0; i < P.count; i ++ ) {

		const v = sum.get( key( i ) );
		N.setXYZ( i, v.x, v.y, v.z );

	}

}

/** Soft vinyl creases as a few degrees of normal tilt on the top panel (as on the military bench). */
function softCreases( geo, seed, amount = 0.009 ) {

	const P = geo.attributes.position, N = geo.attributes.normal, S = geo.attributes.gymSeam, n = new THREE.Vector3();
	const waves = [ [ 95, 22, 1 ], [ 61, - 47, 0.8 ], [ 128, 58, 0.55 ], [ - 33, 84, 0.5 ] ];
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

/** Ankle roller along +X from x = 0: rolled vinyl edge, gathered into small pleats where it meets the end disc. */
function rollerGeometry( r, len, rDisc, turn = 0 ) {

	const e = 0.011, prof = [ [ rDisc - 0.003, 0.0035 ], [ rDisc + 0.001, 0.0016 ], [ rDisc + 0.004, 0.0006 ], [ r - e, 0 ] ];
	for ( let i = 1; i <= 6; i ++ ) prof.push( [ r - e + e * Math.sin( i * 15 * D2R ), e - e * Math.cos( i * 15 * D2R ) ] );
	for ( let i = 1; i <= 11; i ++ ) prof.push( [ r, e + ( len - 2 * e ) * i / 12 ] );
	const full = [ ...prof, ...prof.slice( 0, 10 ).reverse().map( ( [ q, x ] ) => [ q, len - x ] ) ];
	const nS = 72, pos = [], nor = [], uv = [], idx = [], n = full.length;
	const P = ( i, k ) => {

		const [ q, x ] = full[ i ], a = ( k / nS ) * Math.PI * 2, side = x < len / 2 ? 1 : - 1;
		const w = 0.0011 * Math.max( 0, 1 - Math.abs( q - ( rDisc + 0.004 ) ) / 0.009 ); // pleat depth, gone at the barrel
		const ph = Math.cos( a * 24 + 1.5 * Math.sin( a * 5 ) );
		const b = Math.sin( Math.PI * THREE.MathUtils.clamp( ( x - e ) / ( len - 2 * e ), 0, 1 ) ), t = x * 52 + turn; // wrinkles across the barrel
		const R = q - 0.00042 * b * ( Math.sin( t + 1.4 * Math.sin( 2 * a + turn ) ) + 0.7 * Math.sin( 1.9 * t - 1.1 * Math.sin( 3 * a ) ) + 0.6 );
		return V( x + side * w * ( 0.5 + 0.5 * ph ), R * Math.sin( a ), R * Math.cos( a ) );

	};

	for ( let i = 0; i < n; i ++ ) for ( let k = 0; k <= nS; k ++ ) {

		const p = P( i, k ), a = ( k / nS ) * Math.PI * 2;
		const ti = P( Math.min( n - 1, i + 1 ), k ).sub( P( Math.max( 0, i - 1 ), k ) ), tk = P( i, k + 1 ).sub( P( i, k - 1 ) );
		const m = ti.cross( tk ).normalize();
		const out = V( i < 4 ? - 1 : i > n - 5 ? 1 : 0, Math.sin( a ) * 0.5, Math.cos( a ) * 0.5 );
		if ( m.dot( out ) < 0 ) m.negate();
		pos.push( p.x, p.y, p.z );
		nor.push( m.x, m.y, m.z );
		uv.push( a * r, p.x );
		if ( i && k ) {

			const c = i * ( nS + 1 ) + k;
			idx.push( c - nS - 2, c - nS - 1, c - 1, c - nS - 1, c, c - 1 );

		}

	}

	return rawGeometry( pos, nor, uv, idx );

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
 * @param {object} [options]
 * @param {number} [options.backAngle=15]  back-pad decline in degrees: 15 (high) or 25 (low), the bench's two positions
 * @param {string|object} [options.finish] finish spec: preset name, per-slot patch or both; slots: frame, metal, hardware, upholstery, rubber, plastic
 * @param {THREE.ColorRepresentation} [options.frameColor] shorthand for finish.frame colour
 * @param {THREE.ColorRepresentation} [options.padColor]   shorthand for finish.upholstery colour
 * @param {number} [options.wear=0.1]  powder-coat edge wear 0..1
 * @param {boolean} [options.welds=true] weld beads at welded joints
 * @param {number} [options.seed=0]    varies the procedural surface patterns
 * @returns {THREE.Group} userData.setBackAngle( deg ), userData.setLever( u ) (0 = high .. 1 = low, for animation)
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const root = new THREE.Group();
	root.name = 'ab-bench';
	const sd = o.seed * 17;
	const K = solveLinkage();

	const tags = {
		frame: [ 'frame', { seed: 1 + sd, params: { roughness: 0.46, sheen: 0.45, wear: o.wear } } ],
		axle: [ 'metal', { seed: 2 + sd } ],
		zinc: [ 'hardware', { seed: 4 + sd } ],
		rubber: [ 'rubber', { seed: 5 + sd, params: { roughness: 0.62 } } ],
		cap: [ 'plastic', { seed: 6 + sd, params: { roughness: 0.5 } } ],
	};
	const vinyl = { grain: 1.15, crease: 0.8, sheen: 0.45, wear: 0.3 };

	// --- fasteners -------------------------------------------------------------------------
	const ring = ( od, id, th ) => G.revolveProfile( [ [ od / 2 - th * 0.25, 0 ], [ od / 2, th * 0.35 ], [ od / 2, th ], [ id / 2, th ] ], { segments: 28, creaseAngle: 40 } );
	const bolts = {};
	for ( const [ k, d ] of [ [ 'mid', 0.5 * I ], [ 'small', 0.375 * I ] ] ) bolts[ k ] = {
		washer: ring( 2.05 * d, 1.06 * d, 0.16 * d ), washerT: 0.16 * d,
		head: G.createHexBoltHeadGeometry( { acrossFlats: 1.5 * d, height: 0.64 * d } ),
		nut: G.createHexBoltHeadGeometry( { acrossFlats: 1.5 * d, height: 0.88 * d } ), nutH: 0.88 * d,
		stub: G.createChamferedCylinderGeometry( { radius: d / 2, length: 0.3 * d, chamfer: 0.06 * d, center: false, segments: 20 } ),
	};

	/** Washer + hex head on a surface; `far` = the opposite face, gets washer + nut + thread end. */
	function bolt( bin, p, n, far, size = 'mid', spin = 0.3 ) {

		const B = bolts[ size ];
		bin.add( 'zinc', B.washer.clone(), onSurface( p, n ) );
		bin.add( 'zinc', B.head.clone(), onSurface( p.clone().addScaledVector( n, B.washerT ), n, spin ) );
		if ( ! far ) return;
		const fn = n.clone().negate();
		bin.add( 'zinc', B.washer.clone(), onSurface( far, fn ) );
		bin.add( 'zinc', B.nut.clone(), onSurface( far.clone().addScaledVector( fn, B.washerT ), fn, spin + 0.5 ) );
		bin.add( 'zinc', B.stub.clone(), onSurface( far.clone().addScaledVector( fn, B.washerT + B.nutH - 0.001 ), fn ) );

	}

	/** Pin with a turned round head on both ends (hinge and clevis), `x` = outer face of the bracket. */
	function pin( bin, c, x, r = 0.0145, h = 0.0105 ) {

		for ( const sx of [ - 1, 1 ] ) {

			bin.add( 'zinc', G.revolveProfile( [ [ r + 0.0015, 0 ], [ r + 0.0015, 0.0016 ], [ r, 0.0022 ], [ r, h - 0.0016 ], [ r - 0.0016, h ], [ 0.0093, h ], [ 0.0085, h - 0.0012 ], [ 0.0070, h - 0.0012 ], [ 0.0064, h - 0.0002 ], [ 0, h ] ], { segments: 40, creaseAngle: 35 } ), onSurface( c.clone().setX( sx * x ), V( sx, 0, 0 ) ) );

		}

	}

	/** Straight or bent swept member with optional cut planes and caps. */
	function member( bin, pts, w, d, side, cutStart, cutEnd, caps = {} ) {

		bin.add( 'frame', createSweptTubeGeometry( { points: pts, cornerSegments: 6, width: w, depth: d, side, cutStart, cutEnd, capStart: caps.start, capEnd: caps.end } ) );

	}

	/** Weld bead round a tube where it meets a plane. */
	function weld( bin, origin, dir, side, w, d, plane, r = 0.003, radius = 2 * T11 ) {

		if ( ! o.welds ) return;
		bin.add( 'frame', createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius, plane } ), { radius: r, ripple: 0.17, pitch: 0.0062, segments: 5 } ) );

	}

	/** Round bead (round tube or boss against a plane with normal n). */
	function weldRing( bin, c, n, r, bead = 0.0026 ) {

		if ( ! o.welds ) return;
		const m = onSurface( c, n ), loop = [];
		for ( let i = 0; i < 28; i ++ ) loop.push( V( r * Math.cos( i / 28 * 2 * Math.PI ), 0, r * Math.sin( i / 28 * 2 * Math.PI ) ).applyMatrix4( m ) );
		bin.add( 'frame', createWeldBeadGeometry( loop, { radius: bead, ripple: 0.17, pitch: 0.0062, segments: 5 } ) );

	}

	/** Straight bead between two points (closed thin loop). */
	function weldLine( bin, p, q, r = 0.0028 ) {

		if ( ! o.welds ) return;
		const d = q.clone().sub( p ).normalize(), s = new THREE.Vector3().crossVectors( d, Math.abs( d.y ) > 0.9 ? X : Y ).normalize().multiplyScalar( r * 0.35 );
		bin.add( 'frame', createWeldBeadGeometry( [ p.clone().add( s ), q.clone().add( s ), q.clone().sub( s ), p.clone().sub( s ) ], { radius: r, ripple: 0.17, pitch: 0.0062, segments: 5 } ) );

	}

	const CAP_T = 0.004;
	function endCap( bin, p, axis, side, w, d ) {

		const g = G.createPlateGeometry( G.roundedRectShape( w + 0.001, d + 0.001, 2 * T11 + 0.0005, 6 ), { thickness: CAP_T, bevel: 0.0018, bevelSegments: 3, curveSegments: 6 } );
		bin.add( 'cap', g.rotateX( - Math.PI / 2 ).translate( 0, CAP_T / 2, 0 ), alongAxis( p, axis, side ) );

	}

	const cylX = ( bin, key, p, r, len, chamfer = 0.0008, segments = 28 ) => bin.add( key, G.createChamferedCylinderGeometry( { radius: r, length: len, chamfer, segments, axis: 'x' } ), at( p.x, p.y, p.z ) );

	const frame = new Bin();
	const a = DIM.a, b = DIM.b;
	const SP = DIM.spine, spineTop = SP.y0 + b, spineY = SP.y0 + b / 2;
	const topPlane = { point: V( 0, spineTop, 0 ), normal: Y.clone() };

	// ===================================================================================
	// Floor frame: T foot, spine, rubber-shod foot plates, wheels, transport handle
	// ===================================================================================
	const FO = DIM.foot;

	/** Steel plate in a rubber shoe whose lips wrap its ends. `dir` = long axis, holes = [ across, along ]. */
	function footPlate( c, dir, holes ) {

		const m = basis( c, new THREE.Vector3().crossVectors( dir, Y ), dir, Y ); // shape XY -> floor, +Z up
		const inner = FO.len - 2 * FO.lip;
		const s = new THREE.Shape();
		s.moveTo( - FO.w / 2, - inner / 2 );
		s.lineTo( FO.w / 2, - inner / 2 );
		s.lineTo( FO.w / 2, inner / 2 );
		s.lineTo( - FO.w / 2, inner / 2 );
		s.closePath();
		for ( const h of holes ) s.holes.push( G.circlePath( 0.0066, h[ 0 ], h[ 1 ] ) );
		frame.add( 'frame', G.createPlateGeometry( s, { thickness: FO.plate, bevel: 0.001, bevelSegments: 2, curveSegments: 16 } ).translate( 0, 0, FO.rubber + FO.plate / 2 ), m );
		frame.add( 'rubber', G.createBevelBoxGeometry( { width: FO.w, height: inner + 0.002, depth: FO.rubber, radius: 0.0012 } ).translate( 0, 0, FO.rubber / 2 ), m );
		for ( const e of [ - 1, 1 ] ) {

			const r = 0.013, hw = FO.w / 2 + 0.0015, y0 = inner / 2, y1 = FO.len / 2, L = new THREE.Shape();
			L.moveTo( - hw, y0 );
			L.lineTo( hw, y0 );
			L.lineTo( hw, y1 - r );
			L.absarc( hw - r, y1 - r, r, 0, Math.PI / 2 );
			L.lineTo( - hw + r, y1 );
			L.absarc( - hw + r, y1 - r, r, Math.PI / 2, Math.PI );
			L.closePath();
			const g = G.createPlateGeometry( L, { thickness: FO.lipTop, bevel: 0.002, bevelSegments: 3, curveSegments: 10 } ).translate( 0, 0, FO.lipTop / 2 );
			frame.add( 'rubber', e < 0 ? g.rotateZ( Math.PI ) : g, m );

		}

	}

	{

		const hx = DIM.width / 2 - CAP_T, zf = SP.zT;
		member( frame, [ V( - hx, spineY, zf ), V( hx, spineY, zf ) ], b, a, Y );
		for ( const sx of [ - 1, 1 ] ) {

			endCap( frame, V( sx * hx, spineY, zf ), V( sx, 0, 0 ), Y, b, a );
			const FF = DIM.frontFoot;
			footPlate( V( sx * FF.x, 0, FF.z ), Z.clone(), [ [ 0, - 0.058 ], [ 0, - 0.005 ] ] );
			for ( const z of [ zf - a / 2, zf + a / 2 ] ) weldLine( frame, V( sx * ( FF.x - 0.036 ), SP.y0, z ), V( sx * ( FF.x + 0.036 ), SP.y0, z ) );

		}

		// spine between the T and the end post
		const EP = DIM.endPost, tFace = { point: V( 0, 0, zf - a / 2 ), normal: Z.clone() }, pFace = { point: V( 0, 0, EP.z + EP.d / 2 ), normal: Z.clone() };
		const s0 = V( 0, spineY, pFace.point.z ), s1 = V( 0, spineY, tFace.point.z );
		member( frame, [ s0.clone().setZ( s0.z - 0.009 ), s1 ], a, b, X ); // runs 9 mm into the post, past its rounded corners
		weld( frame, s1, Z, X, a, b, tFace );
		weldLine( frame, V( - a / 2 + 0.003, spineTop, pFace.point.z ), V( a / 2 - 0.003, spineTop, pFace.point.z ) ); // sides are ground flush
		footPlate( V( 0, 0, EP.z ), X.clone(), [ [ 0, 0.052 ], [ 0, - 0.052 ] ] );

	}

	// wheels behind the T, each on a welded bracket plate outboard of it
	{

		const W = DIM.wheel, face = SP.zT + a / 2, zw = DIM.depth / 2 - W.r;
		for ( const sx of [ - 1, 1 ] ) {

			const c = V( sx * W.x, W.y, zw ), br = 0.0215, bt = 0.25 * I, bx = W.x + W.w / 2 + 0.004 + bt / 2;
			const s = new THREE.Shape(), zr = face - zw; // ( z, y ) relative to the axle
			s.moveTo( zr, - 0.0225 );
			s.lineTo( 0, - br );
			s.absarc( 0, 0, br, - Math.PI / 2, Math.PI / 2 );
			s.lineTo( zr, 0.034 );
			s.closePath();
			frame.add( 'frame', G.createPlateGeometry( s, { thickness: bt, bevel: 0.001, bevelSegments: 2, curveSegments: 18 } ), basis( V( sx * bx, W.y, zw ), Z, Y, V( - 1, 0, 0 ) ) );
			for ( const k of [ - 1, 1 ] ) weldLine( frame, V( sx * bx + k * bt / 2, W.y - 0.020, face ), V( sx * bx + k * bt / 2, W.y + 0.031, face ), 0.0022 );
			// tread, spoked hub, bushing
			const r = W.r, h = W.w / 2;
			frame.add( 'rubber', G.revolveProfile( [ [ r - 0.010, - h + 0.001 ], [ r - 0.004, - h ], [ r - 0.0012, - h + 0.0016 ], [ r, - h + 0.005 ], [ r, h - 0.005 ], [ r - 0.0012, h - 0.0016 ], [ r - 0.004, h ], [ r - 0.010, h - 0.001 ] ], { segments: 48, creaseAngle: 50 } ).rotateZ( - Math.PI / 2 ), at( c.x, c.y, c.z ) );
			const hub = new THREE.Shape();
			hub.absarc( 0, 0, r - 0.0095, 0, Math.PI * 2 );
			for ( let i = 0; i < 6; i ++ ) hub.holes.push( G.circlePath( 0.0048, 0.0185 * Math.cos( i * Math.PI / 3 ), 0.0185 * Math.sin( i * Math.PI / 3 ) ) );
			frame.add( 'cap', G.createPlateGeometry( hub, { thickness: 0.016, bevel: 0.0012, bevelSegments: 2, curveSegments: 10 } ).rotateY( Math.PI / 2 ), at( c.x, c.y, c.z ) );
			cylX( frame, 'cap', c, 0.0105, W.w + 0.004, 0.001, 24 );
			bolt( frame, V( sx * ( bx + bt / 2 ), W.y, zw ), V( sx, 0, 0 ), V( sx * ( W.x - W.w / 2 - 0.002 ), W.y, zw ), 'small', sx );

		}

	}

	// transport handle: out of the end post, round to +X, rubber grip
	{

		const TR = DIM.transport, face = DIM.endPost.z - DIM.endPost.d / 2;
		const p0 = V( 0, TR.y, face ), gripAt = V( TR.x - TR.gripLen, TR.y, TR.z );
		frame.add( 'frame', roundTubeGeometry( bentPath( [ p0, V( 0, TR.y, TR.z ), gripAt.clone().add( V( 0.01, 0, 0 ) ) ], Math.min( TR.bend, gripAt.x - 0.001 ), 14 ), TR.r, 24 ) );
		frame.add( 'rubber', gripGeometry( TR.grip, TR.gripLen, TR.r ), alongAxis( gripAt, X, Y ) );
		weldRing( frame, p0, V( 0, 0, - 1 ), TR.r );

	}

	// ===================================================================================
	// Upright, gusset, rear arm, vertical handle, rollers
	// ===================================================================================
	const UP = DIM.upright, upF = UP.z - b / 2, upR = UP.z + b / 2; // faces toward the pads / the T foot
	{

		const p0 = V( 0, spineTop, UP.z ), p1 = V( 0, UP.top - CAP_T, UP.z );
		member( frame, [ p0, p1 ], a, b, X );
		weld( frame, p0, Y, X, a, b, topPlane );
		endCap( frame, p1, Y, X, a, b );

		const GU = DIM.gusset, g1 = V( 0, GU.y, upF ), up = V( 0, 1, 1 ).normalize();
		const g0 = g1.clone().addScaledVector( up, - ( GU.y - spineTop ) * Math.SQRT2 );
		const upPlane = { point: g1.clone(), normal: Z.clone() };
		member( frame, [ g0, g1 ], GU.w, GU.d, X, topPlane, upPlane );
		weld( frame, g0, up, X, GU.w, GU.d, topPlane, 0.0026 );
		weld( frame, g1, up, X, GU.w, GU.d, upPlane, 0.0026 );

		const AR = DIM.arm, r2 = yz( DIM.rollers[ 1 ] ), q0 = V( 0, AR.y0, upR ), q1 = yz( AR.bend );
		const tail = r2.clone().sub( q1 ).normalize(), end = r2.clone().addScaledVector( tail, AR.past );
		const rear = { point: q0.clone(), normal: Z.clone() };
		member( frame, bentPath( [ q0, q1, end ], AR.r, 12 ), a, b, X, { ...rear, point: V( 0, 0, upR - 0.009 ) } ); // 9 mm into the upright, past its rounded corners
		const slope = q1.clone().sub( q0 ).normalize(); // same width as the upright: bead above and below only
		for ( const e of [ - 1, 1 ] ) weldLine( frame, V( - a / 2 + 0.003, q0.y + e * b / 2 / slope.z, upR ), V( a / 2 - 0.003, q0.y + e * b / 2 / slope.z, upR ) );
		endCap( frame, end, tail, X, a, b );

		const PO = DIM.post, h0 = V( 0, DIM.rollers[ 0 ][ 0 ], upR );
		frame.add( 'frame', roundTubeGeometry( bentPath( [ h0, V( 0, h0.y, PO.z ), V( 0, PO.gripY + 0.01, PO.z ) ], PO.bend, 14 ), PO.r, 24 ) );
		frame.add( 'rubber', gripGeometry( PO.grip, DIM.height - PO.gripY - 0.0003, PO.r ), at( 0, PO.gripY, PO.z ) );
		weldRing( frame, h0, Z, PO.r );

	}

	{

		const R = DIM.roller, geos = [], rDisc = 0.054;
		for ( const pt of DIM.rollers ) {

			const c = yz( pt );
			cylX( frame, 'axle', c, R.axle, 2 * R.end - 0.002, 0.0012 );
			for ( const sx of [ - 1, 1 ] ) {

				// ring against the tube wall, set-screw collar against each end of the roller
				cylX( frame, 'axle', c.clone().setX( sx * ( a / 2 + 0.005 ) ), 0.0185, 0.010, 0.001, 36 );
				for ( const [ x0, x1 ] of [ [ R.x0 - 0.0135, R.x0 - 0.0005 ], [ R.x1 + 0.0005, R.end - 0.0035 ] ] ) {

					cylX( frame, 'axle', c.clone().setX( sx * ( x0 + x1 ) / 2 ), R.collarR, x1 - x0, 0.0012, 40 );
					frame.add( 'cap', G.createChamferedCylinderGeometry( { radius: 0.0027, length: 0.0008, chamfer: 0.0002, center: false, segments: 12 } ), onSurface( c.clone().add( V( sx * ( x0 + x1 ) / 2, R.collarR * 0.9999, 0 ) ), Y ) );

				}

				geos.push( rollerGeometry( R.r, R.x1 - R.x0, rDisc, geos.length * 1.7 ).translate( sx < 0 ? - R.x1 : R.x0, c.y, c.z ) );
				const disc = new THREE.Shape();
				disc.absarc( 0, 0, rDisc, 0, Math.PI * 2 );
				for ( let i = 0; i < 3; i ++ ) disc.holes.push( G.circlePath( 0.0023, 0.030 * Math.cos( 1.2 + i * 2.0944 ), 0.030 * Math.sin( 1.2 + i * 2.0944 ) ) );
				for ( const x of [ R.x0 + 0.0022, R.x1 - 0.0022 ] ) frame.add( 'cap', G.createPlateGeometry( disc, { thickness: 0.004, bevel: 0.0008, bevelSegments: 1, curveSegments: 20 } ).rotateY( Math.PI / 2 ), at( sx * x, c.y, c.z ) );

			}

		}

		const m = finishTag( new THREE.Mesh( mergeGeometries( geos, false ) ), 'upholstery', { seed: 13 + sd, params: { ...vinyl, crease: 1.5, stitch: false } } );
		m.name = 'ankle-rollers (vinyl)';
		m.castShadow = m.receiveShadow = true;
		root.add( m );

	}

	// ===================================================================================
	// Hinge bracket on the upright, lever pivot bosses, rubber strip, end post with its rubber block
	// ===================================================================================
	const hinge = yz( DIM.hinge ), BR = 0.25 * I;
	const hingeHalf = b / 2 + 0.0034 + BR;
	{

		frame.add( 'frame', uBracket( { half: hingeHalf, reach: upF - hinge.z, t: BR, corner: 0.012, root: [ - 0.041, 0.041 ], nose: 0.0205, out: Z, edge: Y } ), at( hinge.x, hinge.y, hinge.z ) );
		for ( const sx of [ - 1, 1 ] ) weldLine( frame, V( sx * a / 2, hinge.y - 0.039, upF ), V( sx * a / 2, hinge.y + 0.039, upF ), 0.003 );
		pin( frame, hinge, hingeHalf, 0.0155 );

	}

	const LV = DIM.lever, pivot = yz( LV.pivot );
	for ( const sx of [ - 1, 1 ] ) {

		const len = LV.inner - 0.0008 - a / 2;
		cylX( frame, 'frame', pivot.clone().setX( sx * ( a / 2 + len / 2 ) ), 0.0127, len, 0.0006 );
		weldRing( frame, pivot.clone().setX( sx * a / 2 ), V( sx, 0, 0 ), 0.0127, 0.0022 );

	}

	{

		const S = DIM.strip, h = S.top - spineTop;
		frame.add( 'rubber', G.createBevelBoxGeometry( { width: S.w, height: h, depth: 2 * S.half, radius: 0.0016 } ), at( 0, spineTop + h / 2, pivot.z ) );
		for ( const s of [ - 1, 1 ] ) { // socket-head cap screw on a washer

			const q = V( 0, S.top, pivot.z + s * S.bolt ), B = bolts.small, hr = 0.0075, hh = 0.0062;
			frame.add( 'zinc', B.washer.clone(), onSurface( q, Y ) );
			const head = G.circlePath( hr, 0, 0, THREE.Shape ), hex = new THREE.Path();
			for ( let i = 0; i < 6; i ++ ) hex[ i ? 'lineTo' : 'moveTo' ]( 0.0042 * Math.cos( i * Math.PI / 3 + s ), 0.0042 * Math.sin( i * Math.PI / 3 + s ) );
			hex.closePath();
			head.holes.push( hex );
			frame.add( 'zinc', G.createPlateGeometry( head, { thickness: hh, bevel: 0.0008, bevelSegments: 2, curveSegments: 28 } ).rotateX( - Math.PI / 2 ), at( q.x, q.y + B.washerT + hh / 2, q.z ) );
			frame.add( 'zinc', G.createChamferedCylinderGeometry( { radius: 0.0048, length: 0.0015, chamfer: 0.0003, center: false, segments: 16 } ), at( q.x, q.y + B.washerT, q.z ) );

		}

	}

	// the block's top face lies in the plane of the rail's underside in the low position
	const RA = DIM.rail, lowDeg = RA.backDeg + DIM.drop;
	const dirOf = ( deg ) => V( 0, - Math.sin( deg * D2R ), - Math.cos( deg * D2R ) ), upOf = ( deg ) => V( 0, Math.cos( deg * D2R ), - Math.sin( deg * D2R ) );
	const BL = DIM.block, nL = upOf( lowDeg ), dL = dirOf( lowDeg );
	const under = hinge.clone().addScaledVector( dirOf( RA.seatDeg + DIM.drop ), RA.bend ).addScaledVector( nL, - a / 2 );
	const blockTop = under.clone().addScaledVector( dL, ( under.z - DIM.endPost.z ) / - dL.z );
	{

		const EP = DIM.endPost, lay = ( key, g, depth ) => frame.add( key, g, basis( blockTop.clone().addScaledVector( nL, - depth ), X, dL, nL ) );
		const s = G.roundedRectShape( BL.w, BL.d, 0.012, 8 );
		for ( const sx of [ - 1, 1 ] ) s.holes.push( G.circlePath( 0.0105, sx * 0.026, 0 ) );
		lay( 'rubber', G.createPlateGeometry( s, { thickness: BL.t, bevel: 0.0045, bevelSegments: 5, curveSegments: 18 } ), BL.t / 2 );
		lay( 'frame', G.createPlateGeometry( G.roundedRectShape( BL.w - 0.004, BL.d - 0.002, 0.006, 5 ), { thickness: BL.plate, bevel: 0.001, bevelSegments: 2 } ), BL.t + BL.plate / 2 );
		const top = { point: blockTop.clone().addScaledVector( nL, - BL.t - BL.plate ), normal: nL.clone() };
		for ( const sx of [ - 1, 1 ] ) {

			frame.add( 'zinc', bolts.small.head.clone(), onSurface( blockTop.clone().addScaledVector( nL, - BL.t + 0.004 ).setX( sx * 0.026 ), nL, sx ) );
			bolt( frame, top.point.clone().setX( sx * 0.034 ), nL.clone().negate(), null, 'small', sx );

		}

		// post: from its foot plate up to the block's plate
		const foot = { point: V( 0, SP.y0, 0 ), normal: Y.clone() };
		const p0 = V( 0, SP.y0, EP.z ), p1 = V( 0, top.point.y, EP.z );
		member( frame, [ p0, p1 ], a, EP.d, X, foot, top );
		weld( frame, p0, Y, X, a, EP.d, foot );
		weld( frame, p1, Y, X, a, EP.d, top, 0.0024 );

	}

	root.add( ...frame.meshes( 'frame', tags ) );

	// ===================================================================================
	// Pad frame (moves): bent rail, tabs, pads, clevis. Built in the high position.
	// ===================================================================================
	const pads = new THREE.Group();
	pads.name = 'pad-frame';
	const pb = new Bin( hinge );
	const dS = dirOf( RA.seatDeg ), nS = upOf( RA.seatDeg ), dB = dirOf( RA.backDeg ), nB = upOf( RA.backDeg );
	const bend = hinge.clone().addScaledVector( dS, RA.bend );
	const railAt = ( sec, s ) => ( sec === 'seat' ? hinge.clone().addScaledVector( dS, s ) : bend.clone().addScaledVector( dB, s ) );
	{

		const p0 = railAt( 'seat', RA.start ), p1 = railAt( 'back', RA.end - CAP_T );
		member( pb, bentPath( [ p0, bend, p1 ], 0.20, 10 ), b, a, X, null, null, { start: true } );
		endCap( pb, p1, dB, X, b, a );

	}

	function padMesh( geo, name, seed, matrix ) {

		softCreases( geo, seed );
		const [ shell, board ] = splitGroups( geo ), g = new THREE.Group();
		g.name = name;
		const m0 = finishTag( new THREE.Mesh( shell ), 'upholstery', { seed: seed + sd, params: { ...vinyl, stitch: { offsets: [ - 0.006 ] } } } );
		const m1 = finishTag( new THREE.Mesh( board ), 'rubber', { seed: 23 + sd, params: { roughness: 0.66 } } );
		m0.name = `${name} (vinyl)`;
		m1.name = `${name} (board)`;
		for ( const m of [ m0, m1 ] ) m.castShadow = m.receiveShadow = true;
		g.add( m0, m1 );
		g.applyMatrix4( matrix );
		pads.add( g );

	}

	/** Seat pad: straight taper from the narrow end, then one big round into the roller end (+Z local). */
	function seatGeometry( P, opts ) {

		const geo = createUpholsteredPadGeometry( { ...opts, width: P.wide, cornerRadius: 0.026, segments: { side: 0.013, corner: 8, top: 10 } } );
		const z1 = P.len / 2 - P.rBig, slope = ( P.wide - P.narrow ) / 2 / ( z1 + P.len / 2 );
		const r = P.rBig / ( 1 + slope ), zc = P.len / 2 - r, xc = P.wide / 2 - Math.sqrt( r * r - ( z1 - zc ) ** 2 ); // arc tangent to the taper
		const half = ( z ) => ( z <= z1 ? P.wide / 2 - slope * ( z1 - z ) : xc + Math.sqrt( r * r - Math.min( z - zc, 0.985 * r ) ** 2 ) );
		const A = geo.attributes.position;
		for ( let i = 0; i < A.count; i ++ ) A.setX( i, A.getX( i ) * half( A.getZ( i ) ) / ( P.wide / 2 ) );
		geo.computeVertexNormals();
		weldNormals( geo );
		return geo;

	}

	const TB = DIM.tab;
	for ( const [ sec, P, d, n, seed ] of [ [ 'seat', DIM.seat, dS, nS, 11 ], [ 'back', DIM.back, dB, nB, 3 ] ] ) {

		const opts = { length: P.len, thickness: P.t, crown: P.crown, edgeRadius: 0.013, bottomRadius: 0.008, bulge: 0.003, wrap: 0.03, welt: { radius: 0.0012 } };
		const geo = sec === 'seat' ? seatGeometry( P, opts ) : createUpholsteredPadGeometry( { ...opts, width: P.w, cornerRadius: 0.030, segments: { side: 0.018, corner: 8, top: 8 } } );
		const back = d.clone().negate();
		padMesh( geo, `${sec}-pad`, seed, basis( railAt( sec, P.s ).addScaledVector( n, a / 2 + TB.t ).sub( hinge ), X, n, back ) );
		for ( const s of P.tabs ) {

			const under = railAt( sec, s ).addScaledVector( n, a / 2 ); // rail top = tab underside
			pb.add( 'frame', G.createPlateGeometry( G.roundedRectShape( TB.w, TB.d, 0.005, 4 ), { thickness: TB.t - 0.0002, bevel: 0.001, bevelSegments: 2 } ), basis( under.clone().addScaledVector( n, TB.t / 2 ), X, n.clone().cross( X ), n ) );
			for ( const sx of [ - 1, 1 ] ) {

				bolt( pb, under.clone().setX( sx * TB.bolt ), n.clone().negate(), null, 'small', sx + s * 9 );
				const e = under.clone().setX( sx * ( b / 2 - 0.001 ) );
				weldLine( pb, e.clone().addScaledVector( d, - TB.d / 2 + 0.003 ), e.clone().addScaledVector( d, TB.d / 2 - 0.003 ), 0.0022 );

			}

		}

	}

	// clevis under the back rail
	const pin0 = yz( DIM.clevisPin ), clevHalf = b / 2;
	{

		const reach = bend.clone().sub( pin0 ).dot( nB ) - a / 2, root2 = [ - 0.026, 0.054 ];
		pb.add( 'frame', uBracket( { half: clevHalf, reach, t: BR, corner: 0.013, root: root2, nose: 0.0205, out: nB, edge: dB } ), at( pin0.x, pin0.y, pin0.z ) );
		const top = pin0.clone().addScaledVector( nB, reach );
		for ( const e of root2 ) weldLine( pb, top.clone().addScaledVector( dB, e ).setX( - 0.026 ), top.clone().addScaledVector( dB, e ).setX( 0.026 ), 0.0026 );
		pin( pb, pin0, clevHalf );

	}

	pads.add( ...pb.meshes( 'pad-frame', tags ) );
	root.add( pads );

	// ===================================================================================
	// Lever (moves): two link plates, pivot and cross-tube bolts, bent handle. Built with the links along +Z.
	// ===================================================================================
	const lever = new THREE.Group();
	lever.name = 'lever';
	{

		const lb = new Bin(), L = K.link, r = LV.w / 2, xm = LV.inner + LV.t / 2, xo = LV.inner + LV.t;
		const s = new THREE.Shape();
		s.moveTo( 0, - r );
		s.lineTo( L, - r );
		s.absarc( L, 0, r, - Math.PI / 2, Math.PI / 2 );
		s.lineTo( 0, r );
		s.absarc( 0, 0, r, Math.PI / 2, Math.PI * 1.5 );
		for ( const sx of [ - 1, 1 ] ) {

			lb.add( 'frame', G.createPlateGeometry( s, { thickness: LV.t, bevel: 0.0012, bevelSegments: 3, curveSegments: 20 } ), basis( V( sx * xm, 0, 0 ), Z, Y, V( - 1, 0, 0 ) ) );
			for ( const z of [ 0, L ] ) bolt( lb, V( sx * xo, 0, z ), V( sx, 0, 0 ), null, 'mid', z * 9 + sx );

		}

		// handle: out of the middle of the -X link, then along it, past the cross tube
		const m = V( - xo, 0, L / 2 ), dir = V( 0, Math.sin( LV.handleDeg * D2R ), Math.cos( LV.handleDeg * D2R ) );
		const corner = V( - LV.handleX, 0, L / 2 ), gripAt = corner.clone().addScaledVector( dir, LV.handleTip - L / 2 - LV.grip );
		lb.add( 'frame', roundTubeGeometry( bentPath( [ m, corner, gripAt.clone().addScaledVector( dir, 0.01 ) ], 0.042, 14 ), 0.0127, 24 ) );
		lb.add( 'rubber', gripGeometry( 0.0168, LV.grip, 0.0127 ), alongAxis( gripAt, dir, X ) );
		weldRing( lb, m, V( - 1, 0, 0 ), 0.0127 );
		lever.add( ...lb.meshes( 'lever', tags ) );

	}

	root.add( lever );

	// ===================================================================================
	// Strut (moves): flat bar between the foot cross tube and the top tube in the clevis. Built along +Y from the foot.
	// ===================================================================================
	const strut = new THREE.Group();
	strut.name = 'strut';
	{

		const sb = new Bin(), S = DIM.strut, L = K.strut;
		cylX( sb, 'frame', V( 0, 0, 0 ), LV.tube, 2 * LV.inner - 0.0014, 0.0008, 32 );
		cylX( sb, 'frame', V( 0, L, 0 ), LV.tube, 2 * ( clevHalf - BR ) - 0.0014, 0.0008, 32 );
		member( sb, [ V( 0, 0.009, 0 ), V( 0, L - 0.009, 0 ) ], S.w, S.t, X );
		for ( const y of [ 0.0092, L - 0.0092 ] ) for ( const e of [ - 1, 1 ] ) weldLine( sb, V( - S.w / 2 + 0.003, y, e * S.t / 2 ), V( S.w / 2 - 0.003, y, e * S.t / 2 ), 0.0024 );
		strut.add( ...sb.meshes( 'strut', tags ) );

	}

	root.add( strut );

	// --- live pose --------------------------------------------------------------------------
	const ud = root.userData;
	ud.options = { ...o };
	ud.parts = { pads, lever, strut };
	ud.state = {};
	pads.position.copy( hinge );
	lever.position.copy( pivot );

	/** Lever swing 0 (high, links on the foot end of the strip) .. 1 (low, rail on the block). */
	ud.setLever = ( u ) => {

		const t = THREE.MathUtils.clamp( Number( u ) || 0, 0, 1 ), p = linkagePose( K, t );
		pads.rotation.x = - p.drop * D2R;
		lever.rotation.x = - p.a;
		strut.position.copy( yz( p.F ) );
		strut.rotation.x = Math.atan2( p.C[ 1 ] - p.F[ 1 ], p.C[ 0 ] - p.F[ 0 ] );
		Object.assign( ud.state, { lever: t, position: t === 0 ? 'high' : t === 1 ? 'low' : null, backAngleDeg: RA.backDeg + p.drop, seatAngleDeg: RA.seatDeg + p.drop, linkDeg: p.a / D2R } );
		return ud.state;

	};

	const now = () => ( typeof performance !== 'undefined' ? performance.now() : Date.now() );
	let raf = null;

	/**
	 * One of the two real positions (degrees of back-pad decline; the nearer one is taken).
	 * { animate: true } swings the lever over in 1 s; the default poses the bench at once (stills stay exact).
	 */
	ud.setBackAngle = ( deg, { animate = false } = {} ) => {

		const i = Math.abs( Number( deg ) - BACK_ANGLES[ 1 ] ) < Math.abs( Number( deg ) - BACK_ANGLES[ 0 ] ) ? 1 : 0;
		ud.options.backAngle = ud.state.backAngle = BACK_ANGLES[ i ];
		if ( raf !== null ) cancelAnimationFrame( raf );
		raf = null;
		const u0 = ud.state.lever ?? i;
		if ( u0 === i || ! animate || typeof requestAnimationFrame !== 'function' ) return ud.setLever( i );
		const t0 = now(), dur = 1000 * Math.abs( i - u0 );
		const step = () => {

			const k = THREE.MathUtils.clamp( ( now() - t0 ) / dur, 0, 1 );
			ud.setLever( k < 1 ? u0 + ( i - u0 ) * k * k * ( 3 - 2 * k ) : i );
			raf = k < 1 ? requestAnimationFrame( step ) : null;

		};

		raf = requestAnimationFrame( step );
		return ud.state;

	};

	ud.setBackAngle( o.backAngle );
	ud.anchors = {
		hinge: hinge.toArray(), leverPivot: pivot.toArray(), blockTop: blockTop.toArray(), blockNormal: nL.toArray(),
		rollers: DIM.rollers.map( ( p ) => yz( p ).toArray() ),
	};

	return initFinish( root, meta, finishSpec( o ) );

}
