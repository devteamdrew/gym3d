// Kit for the Select-class selectorized leg machines (leg-extension, seated-leg-curl, lying-leg-curl).
// Factored out of triceps-extension / biceps-curl, plus what the leg machines add: the whole stack tower as one call
// (it may be yawed against the machine), upholstered pads with a free plan outline, roller pads, the crank adjuster.
// A candidate for src/assets/_shared/ once another machine needs it.
//
//   rounded, flat, splitGroups, polyLength, trim, arcSweep, resample, ribbon   geometry helpers
//   outlinePad( { outline: [ x, z ][], thickness, edge, crown, seam } )  -> { vinyl, board }  top face up, underside at y = 0
//   rollerPad( { length, radius } )          vinyl roller along +Y from y = 0 (upholstery slot)
//   createKit()                              part helpers that share screw / washer geometry: bb, boxAt, bolt, weld, tube,
//                                            foot, pulley, basis, yzPlate, vinylMesh, placePad, flangeBearing, axisDecal, collar
//   moved( bin, matrix )                     view of a PartBin that applies `matrix` to everything added
//   buildTower( kit, frame, o )              posts, base rail, stack deck, placards, rod head bar, weight stack, shroud,
//                                            T1 / T2 pulleys -> { group, stack, matrix, cable: { T1, T2, axis, drop } }
//                                            local frame: x = 0 the tower's inner face, z = 0 the middle of the stack
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag } from '../../core/finish.js';
import { createSweptTubeGeometry, bentPath, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import { createPulley, placePulley, sheavePitchRadius } from '../_shared/cable-system.js';
import { alongAxis, roundTubeGeometry } from '../_shared/lever-arm.js';
import { cylY, ringY } from '../_shared/linear-carriage.js';
import { createWeightStack, createStackShroud } from '../_shared/weight-stack.js';

const I = G.INCH;
const D2R = Math.PI / 180;
export const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
export const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );
export const neg = ( v ) => v.clone().negate();
/** Unit vector in the YZ plane, `deg` from +Z (forward) towards +Y (up). X cross yz( a ) = yz( a - 90 ). */
export const yz = ( deg ) => V( 0, Math.sin( deg * D2R ), Math.cos( deg * D2R ) );

export const FLOOR = 0.0125; // rubber sole + foot plate
export const CABLE_D = 0.0056;
export const SHEAVE = { od: 4.5 * I, width: 0.023, cableDiameter: CABLE_D };
export const PR = sheavePitchRadius( SHEAVE );

/** [x, y, r] corners -> rounded polygon points. */
export function rounded( corners, seg = 5 ) {

	const out = [], n = corners.length;
	corners.forEach( ( [ x, y, r ], i ) => {

		if ( ! r ) return out.push( [ x, y ] );
		const p = V( x, y ), A = corners[ ( i - 1 + n ) % n ], B = corners[ ( i + 1 ) % n ];
		const a = V( A[ 0 ], A[ 1 ] ).sub( p ).normalize(), b = V( B[ 0 ], B[ 1 ] ).sub( p ).normalize();
		const half = Math.acos( THREE.MathUtils.clamp( a.dot( b ), - 1, 1 ) ) / 2;
		const c = p.clone().addScaledVector( a.clone().add( b ).normalize(), r / Math.sin( half ) );
		const t0 = p.clone().addScaledVector( a, r / Math.tan( half ) ).sub( c ), t1 = p.clone().addScaledVector( b, r / Math.tan( half ) ).sub( c );
		const a0 = Math.atan2( t0.y, t0.x );
		let d = Math.atan2( t1.y, t1.x ) - a0;
		if ( d > Math.PI ) d -= 2 * Math.PI;
		if ( d < - Math.PI ) d += 2 * Math.PI;
		for ( let k = 0; k <= seg; k ++ ) out.push( [ c.x + r * Math.cos( a0 + d * k / seg ), c.y + r * Math.sin( a0 + d * k / seg ) ] );

	} );
	return out;

}

/** Flat plate from an outline in the ( u, v ) plane through `origin`, centred on it, `thick` along u x v. */
export function flat( bin, key, pts, origin, u, v, thick, holes = [], bevel = 0.0008 ) {

	if ( THREE.ShapeUtils.area( pts.map( ( [ x, y ] ) => new THREE.Vector2( x, y ) ) ) < 0 ) pts = pts.slice().reverse();
	const sh = new THREE.Shape();
	pts.forEach( ( [ a, b ], i ) => ( i ? sh.lineTo( a, b ) : sh.moveTo( a, b ) ) );
	sh.closePath();
	for ( const [ a, b, r ] of holes ) sh.holes.push( G.circlePath( r, a, b ) );
	const n = new THREE.Vector3().crossVectors( u, v ).normalize();
	bin.add( key, G.createPlateGeometry( sh, { thickness: thick, bevel, bevelSegments: 1, curveSegments: 14 } ), new THREE.Matrix4().makeBasis( u, v, n ).setPosition( origin ) );

}

/** Split an upholstered pad into its vinyl and board groups. */
export function splitGroups( geo ) {

	return geo.groups.slice( 0, 2 ).map( ( g ) => {

		const out = new THREE.BufferGeometry(), map = new Map(), idx = [];
		for ( let i = g.start; i < g.start + g.count; i ++ ) {

			const v = geo.index.getX( i );
			if ( ! map.has( v ) ) map.set( v, map.size );
			idx.push( map.get( v ) );

		}

		for ( const [ name, a ] of Object.entries( geo.attributes ) ) {

			const arr = new Float32Array( map.size * a.itemSize );
			for ( const [ from, to ] of map ) for ( let k = 0; k < a.itemSize; k ++ ) arr[ to * a.itemSize + k ] = a.array[ from * a.itemSize + k ];
			out.setAttribute( name, new THREE.BufferAttribute( arr, a.itemSize ) );

		}

		out.setIndex( idx );
		return out;

	} );

}

export const polyLength = ( pts ) => pts.reduce( ( a, p, i ) => ( i ? a + p.distanceTo( pts[ i - 1 ] ) : 0 ), 0 );
/** Part of a polyline between two arc lengths. */
export function trim( pts, s0, s1 ) {

	const out = [];
	let s = 0;
	for ( let i = 1; i < pts.length; i ++ ) {

		const L = pts[ i ].distanceTo( pts[ i - 1 ] ), at = ( q ) => pts[ i - 1 ].clone().lerp( pts[ i ], ( q - s ) / L );
		if ( s <= s0 && s + L > s0 ) out.push( at( s0 ) );
		if ( s + L >= s1 - 1e-9 ) {

			out.push( at( Math.min( s1, s + L ) ) );
			break;

		}

		if ( s + L > s0 + 1e-9 ) out.push( pts[ i ].clone() );
		s += L;

	}

	return out;

}

/** Closed profile [ r, x ][] (counter-clockwise) swept round the X axis over an arc, flat ends. Angles: yz(). */
export function arcSweep( profile, a0, a1, seg ) {

	const pos = [], nor = [], uv = [], idx = [];
	const put = ( r, x, a, nr, nx ) => {

		const d = yz( a );
		pos.push( x, d.y * r, d.z * r );
		nor.push( nx, d.y * nr, d.z * nr );
		uv.push( a * D2R * r, r + x );
		return pos.length / 3 - 1;

	};

	const tri = ( a, b, c ) => {

		const g = ( i ) => V( ...pos.slice( 3 * i, 3 * i + 3 ) ), A = g( a ), n = g( b ).sub( A ).cross( g( c ).sub( A ) );
		n.dot( V( ...nor.slice( 3 * a, 3 * a + 3 ) ) ) >= 0 ? idx.push( a, b, c ) : idx.push( a, c, b );

	};

	profile.forEach( ( [ r0, x0 ], i ) => {

		const [ r1, x1 ] = profile[ ( i + 1 ) % profile.length ], L = Math.hypot( r1 - r0, x1 - x0 ), nr = ( x1 - x0 ) / L, nx = - ( r1 - r0 ) / L;
		let last = null;
		for ( let k = 0; k <= seg; k ++ ) {

			const a = a0 + ( a1 - a0 ) * k / seg, row = [ put( r0, x0, a, nr, nx ), put( r1, x1, a, nr, nx ) ];
			if ( last ) {

				tri( last[ 0 ], row[ 0 ], row[ 1 ] );
				tri( last[ 0 ], row[ 1 ], last[ 1 ] );

			}

			last = row;

		}

	} );
	const faces = THREE.ShapeUtils.triangulateShape( profile.map( ( p ) => new THREE.Vector2( ...p ) ), [] );
	for ( const [ a, s ] of [ [ a0, - 1 ], [ a1, 1 ] ] ) {

		const n = yz( a + 90 ).multiplyScalar( s ), base = pos.length / 3;
		for ( const [ r, x ] of profile ) {

			put( r, x, a, 0, 0 );
			nor.splice( - 3, 3, n.x, n.y, n.z );

		}

		for ( const f of faces ) tri( base + f[ 0 ], base + f[ 1 ], base + f[ 2 ] );

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	return g;

}

/** Points of a closed outline, resampled so no edge is longer than `step`. */
export function resample( pts, step ) {

	return pts.flatMap( ( p, i ) => {

		const q = pts[ ( i + 1 ) % pts.length ], k = Math.max( 1, Math.ceil( Math.hypot( q[ 0 ] - p[ 0 ], q[ 1 ] - p[ 1 ] ) / step ) );
		return Array.from( { length: k }, ( _, j ) => [ p[ 0 ] + ( q[ 0 ] - p[ 0 ] ) * j / k, p[ 1 ] + ( q[ 1 ] - p[ 1 ] ) * j / k ] );

	} );

}

/** Outline [ z, y ][] of a strip of thickness t along a path in the YZ plane (bent flat bar). */
export function ribbon( path, t ) {

	const L = [], R = [];
	path.forEach( ( p, i ) => {

		const d = path[ Math.min( i + 1, path.length - 1 ) ].clone().sub( path[ Math.max( i - 1, 0 ) ] ).normalize();
		L.push( [ p.z - d.y * t / 2, p.y + d.z * t / 2 ] );
		R.push( [ p.z + d.y * t / 2, p.y - d.z * t / 2 ] );

	} );
	return [ ...L, ...R.reverse() ];

}

/**
 * Upholstered pad with a free plan outline [ x, z ][] (may have concave corners, e.g. a notch). Underside y = 0.
 * Convex corner radii must stay above edge + 0.016. Attributes match createUpholsteredPadGeometry.
 */
export function outlinePad( o ) {

	let pts = resample( o.outline, o.step ?? 0.012 );
	if ( THREE.ShapeUtils.area( pts.map( ( p ) => new THREE.Vector2( ...p ) ) ) < 0 ) pts = pts.slice().reverse(); // counter-clockwise in ( x, z )
	const T = o.thickness, Re = o.edge ?? 0.016, Rb = 0.006, crown = o.crown ?? 0.005, n = pts.length, w = n + 1, ys = o.seam ?? T * 0.52;
	const nrm = pts.map( ( p, i ) => {

		const a = pts[ ( i - 1 + n ) % n ], b = pts[ ( i + 1 ) % n ];
		const e0 = [ p[ 1 ] - a[ 1 ], a[ 0 ] - p[ 0 ] ], e1 = [ b[ 1 ] - p[ 1 ], p[ 0 ] - b[ 0 ] ], l0 = Math.hypot( ...e0 ), l1 = Math.hypot( ...e1 );
		const m = [ e0[ 0 ] / l0 + e1[ 0 ] / l1, e0[ 1 ] / l0 + e1[ 1 ] / l1 ], q = 2 / ( m[ 0 ] ** 2 + m[ 1 ] ** 2 );
		return [ m[ 0 ] * q, m[ 1 ] * q ]; // mitred outward normal

	} );
	const along = [ 0 ];
	for ( let i = 1; i <= n; i ++ ) along.push( along[ i - 1 ] + Math.hypot( pts[ i % n ][ 0 ] - pts[ i - 1 ][ 0 ], pts[ i % n ][ 1 ] - pts[ i - 1 ][ 1 ] ) );
	// stations [ inset, y ] from the wrap under the board, up the side, over the edge
	const st = [ [ 0.016, 0.0004 ], [ Rb, 0 ], [ Rb * 0.3, Rb * 0.3 ], [ 0, Rb ], [ - 0.0006, ys - 0.006 ], [ - 0.0004, ys - 0.0022 ], [ 0.0012, ys ], [ - 0.0004, ys + 0.0022 ], [ - 0.0006, ys + 0.006 ] ];
	for ( let k = 0; k <= 7; k ++ ) st.push( [ Re * ( 1 - Math.cos( k / 7 * Math.PI / 2 ) ), T - Re + Re * Math.sin( k / 7 * Math.PI / 2 ) * 0.94 ] );
	st.push( [ Re + 0.006, T + crown * 0.1 ], [ Re + 0.013, T + crown * 0.45 ], [ Re + ( o.roll ?? 0.016 ), T + crown * 0.6 ] );
	const pos = [], uv = [], seam = [], idx = [];
	let s = 0;
	const arcs = st.map( ( p, i ) => ( s += i ? Math.hypot( p[ 0 ] - st[ i - 1 ][ 0 ], p[ 1 ] - st[ i - 1 ][ 1 ] ) : 0 ) ), s0 = arcs[ 6 ];
	st.forEach( ( [ d, y ], r ) => {

		for ( let i = 0; i <= n; i ++ ) {

			const p = pts[ i % n ], q = nrm[ i % n ];
			pos.push( p[ 0 ] - q[ 0 ] * d, y, p[ 1 ] - q[ 1 ] * d );
			uv.push( along[ i ], arcs[ r ] );
			seam.push( arcs[ r ] - s0, along[ i ], 1 );

		}

	} );
	for ( let r = 0; r < st.length - 1; r ++ ) for ( let i = 0; i < n; i ++ ) {

		const a = r * w + i, b = a + 1, c = a + w, d = c + 1;
		idx.push( a, c, d, a, d, b );

	}

	const rim = pts.map( ( p, i ) => [ p[ 0 ] - nrm[ i ][ 0 ] * st[ st.length - 1 ][ 0 ], p[ 1 ] - nrm[ i ][ 1 ] * st[ st.length - 1 ][ 0 ] ] );
	const top = ( st.length - 1 ) * w;
	for ( const [ a, b, c ] of THREE.ShapeUtils.triangulateShape( rim.map( ( p ) => new THREE.Vector2( ...p ) ), [] ) ) idx.push( top + a, top + c, top + b );
	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setAttribute( 'gymSeam', new THREE.Float32BufferAttribute( seam, 3 ) );
	g.setIndex( idx );
	g.computeVertexNormals();
	const N = g.attributes.normal, u = V(), v = V();
	for ( let r = 0; r < st.length; r ++ ) {

		u.fromBufferAttribute( N, r * w ).add( v.fromBufferAttribute( N, r * w + n ) ).normalize();
		N.setXYZ( r * w, u.x, u.y, u.z );
		N.setXYZ( r * w + n, u.x, u.y, u.z );

	}

	const low = new THREE.Shape( pts.map( ( p, i ) => new THREE.Vector2( p[ 0 ] - nrm[ i ][ 0 ] * 0.0155, p[ 1 ] - nrm[ i ][ 1 ] * 0.0155 ) ) );
	const board = new THREE.ShapeGeometry( low ).rotateX( Math.PI / 2 ); // shape y -> +Z, faces down
	return { vinyl: g, board };

}

/** Vinyl roller along +Y from y = 0: rolled ends, a sewn seam ring near each end. */
export function rollerPad( { length, radius, bore = 0.016, segments = 48 } ) {

	const r = radius, e = 0.009, p = [ [ bore, 0 ], [ r * 0.62, 0 ], [ r - e, 0.0006 ], [ r - e * 0.45, e * 0.16 ], [ r - e * 0.12, e * 0.5 ], [ r, e ], [ r + 0.0004, 0.02 ], [ r - 0.0009, 0.022 ], [ r + 0.0004, 0.024 ] ];
	const prof = [ ...p, ...[ 0.25, 0.5, 0.75 ].map( ( k ) => [ r + 0.0012, length * k ] ), ...p.slice().reverse().map( ( [ a, b ] ) => [ a, length - b ] ) ];
	const g = G.revolveProfile( prof, { segments, creaseAngle: 60 } );
	const P = g.attributes.position, sm = new Float32Array( P.count * 3 );
	for ( let i = 0; i < P.count; i ++ ) sm.set( [ 0.05, Math.atan2( P.getZ( i ), P.getX( i ) ) * r, 1 ], 3 * i );
	g.setAttribute( 'gymSeam', new THREE.BufferAttribute( sm, 3 ) );
	for ( const k of Object.keys( g.attributes ) ) if ( ! [ 'position', 'normal', 'uv', 'gymSeam' ].includes( k ) ) g.deleteAttribute( k );
	return g;

}

/** A PartBin view that moves everything it gets by `m`. */
export const moved = ( bin, m ) => ( { add: ( key, geo, q ) => bin.add( key, geo, q ? new THREE.Matrix4().multiplyMatrices( m, q ) : m ) } );

/** Part helpers. Keys used: frame, arm, zinc, chrome, rubber, cap, sheave, grip, mark, red. */
export function createKit( detail = {} ) { // detail: { screw, washer, corner } segment counts, for assets near the triangle budget

	const capScrew = ( d ) => {

		const r = d * 0.75, k = d * 0.44;
		return G.mergeAll( [
			G.revolveProfile( [ [ 0.0001, 0 ], [ r, 0 ], [ r, d * 0.88 ], [ r * 0.9, d ], [ k, d ] ], { segments: detail.screw ?? 16, creaseAngle: 40 } ),
			G.revolveProfile( [ [ k, d ], [ k, d * 0.5 ], [ 0.0001, d * 0.4 ] ], { segments: 6, creaseAngle: 20, flip: true } ),
		], 'cap-screw' );

	};

	const screw = capScrew( 0.375 * I ), smallScrew = capScrew( 0.0075 );
	const washer = G.revolveProfile( [ [ 0.0118, 0 ], [ 0.0116, 0.002 ], [ 0.0045, 0.002 ] ], { segments: detail.washer ?? 18, creaseAngle: 35 } );
	const bb = ( width, height, depth, radius = 0.001, segments = 2 ) => G.createBevelBoxGeometry( { width, height, depth, radius: Math.min( radius, width / 3, height / 3, depth / 3 ), segments } );
	const boxAt = ( x, y, z, w, h, d, r, seg ) => bb( w, h, d, r, seg ).translate( x, y, z );
	const bolt = ( bin, p, n, small ) => {

		if ( ! small ) bin.add( 'zinc', washer.clone(), alongAxis( p, n ) );
		bin.add( 'zinc', ( small ? smallScrew : screw ).clone(), alongAxis( small ? p : p.clone().addScaledVector( n, 0.002 ), n ) );

	};

	const weld = ( bin, key, origin, dir, side, width, depth, plane, r = 0.0032 ) => bin.add( key, createWeldBeadGeometry( sectionRing( { origin, dir, side, width, depth, plane } ), { radius: r, pitch: 0.0115, segments: 4 } ) );
	const tube = ( bin, key, pts, side, width, depth, q = {} ) => {

		const path = pts.length > 2 ? bentPath( pts, q.bend ?? 0.08, q.seg ?? 12 ) : pts;
		bin.add( key, createSweptTubeGeometry( { points: path, width, depth, side, radius: q.radius ?? 0.006, cornerSegments: detail.corner ?? 5, cutStart: q.cutStart, cutEnd: q.cutEnd } ) );
		for ( const end of q.caps ?? [] ) {

			const a = end === 'start' ? path[ 0 ] : path[ path.length - 1 ], b = end === 'start' ? path[ 1 ] : path[ path.length - 2 ];
			bin.add( q.capKey ?? 'cap', endCap( width, depth ), alongAxis( a, a.clone().sub( b ).normalize(), side ) );

		}

		return path;

	};

	/** Pressed-in tube cap, outside part only (the plug is never visible). */
	const endCap = ( w, d ) => G.createPlateGeometry( G.roundedRectShape( w + 0.001, d + 0.001, 0.0065, detail.corner ?? 5 ), { thickness: 0.004, bevel: 0.0018, bevelSegments: detail.corner ? 2 : 3, curveSegments: detail.corner ?? 5 } ).rotateX( - Math.PI / 2 ).translate( 0, 0.002, 0 );

	/** Foot plate on a rubber sole, bolted down. */
	const foot = ( bin, cx, cz, sx, sz, holes ) => {

		for ( const [ key, y, t, r, inset ] of [ [ 'rubber', 0, 0.0032, 0.001, 0.004 ], [ 'frame', 0.0032, 0.0093, 0.0012, 0 ] ] ) {

			const sh = G.roundedRectShape( sx - inset, sz - inset, 0.009, 5 );
			bin.add( key, G.createPlateGeometry( sh, { thickness: t, bevel: r, bevelSegments: key === 'frame' ? 2 : 1, curveSegments: key === 'frame' ? 10 : 5 } ).rotateX( - Math.PI / 2 ).translate( cx, y + t / 2, cz ) );

		}

		for ( const [ hx, hz ] of holes ) bolt( bin, V( cx + hx, FLOOR, cz + hz ), Y );

	};

	/** createPulley() parts merged into a bin (4 draw calls per pulley would blow the budget). */
	const pulley = ( bin, spec, centre, axis, up ) => {

		const g = placePulley( createPulley( { ...SHEAVE, segments: 32, ribs: 0, ...spec, slots: { sheave: 'sheave', seal: 'rubber', hardware: 'zinc', housing: 'frame' } } ), centre, axis, up );
		g.updateMatrixWorld( true );
		const span = g.userData.pulley.halfSpan;
		g.traverse( ( m ) => {

			// the stock axle stack is replaced by a plain pin and two house cap screws
			if ( m.isMesh && ! /axle|races|seals/.test( m.name ) ) bin.add( m.userData.finishSlot, m.geometry, m.matrixWorld );

		} );
		for ( const s of [ - 1, 1 ] ) for ( const [ r1, r0 ] of [ [ 0.0105, 0.0083 ], [ 0.02, 0.0178 ] ] ) bin.add( 'zinc', G.revolveProfile( [ [ r1, - 0.003 ], [ r1, 0 ], [ r0, 0 ], [ r0, - 0.003 ] ], { segments: 20, creaseAngle: 30 } ), alongAxis( centre.clone().addScaledVector( axis, s * ( SHEAVE.width / 2 + 0.0001 ) ), axis.clone().multiplyScalar( s ) ) ); // bearing races
		for ( const s of [ - 1, 1 ] ) bin.add( 'rubber', G.revolveProfile( [ [ 0.0179, 0 ], [ 0.0104, 0 ] ], { segments: 20 } ), alongAxis( centre.clone().addScaledVector( axis, s * ( SHEAVE.width / 2 - 0.0008 ) ), axis.clone().multiplyScalar( s ) ) ); // seals
		bin.add( 'zinc', cylY( 0.0082, 2 * span, { seg: 16 } ), alongAxis( centre.clone().addScaledVector( axis, - span ), axis ) );
		for ( const s of [ - 1, 1 ] ) bolt( bin, centre.clone().addScaledVector( axis, s * span ), axis.clone().multiplyScalar( s ) );

	};

	/** Plate outline given in a tilted ( a, b ) frame of the YZ plane: flat() with a = u, b = v. */
	const yzPlate = ( bin, key, pts, x, origin, u, v, thick, holes, bevel ) => flat( bin, key, pts, origin.clone().setX( x ), u, v, thick, holes, bevel );
	const basis = ( p, x, y, z ) => {

		const m = new THREE.Matrix4().makeBasis( x, y, z );
		if ( m.determinant() < 0 ) throw new Error( 'select-kit: mirrored basis' ); // would turn the part inside out
		return m.setPosition( p );

	};

	const vinylMesh = ( geo, name, seed ) => {

		const mesh = new THREE.Mesh( geo );
		mesh.name = `${name} (vinyl)`;
		finishTag( mesh, 'upholstery', { seed } );
		mesh.castShadow = mesh.receiveShadow = true;
		return mesh;

	};

	/** Shared pad geometry placed by a matrix: board into the bin, vinyl returned. */
	const placePad = ( bin, geo, m ) => {

		if ( geo.vinyl ) {

			bin.add( 'rubber', geo.board, m );
			return geo.vinyl.applyMatrix4( m );

		}

		const [ vinyl, board ] = splitGroups( geo );
		geo.dispose();
		bin.add( 'rubber', board, m );
		return vinyl.applyMatrix4( m );

	};

	/** Two-bolt flange bearing on a face square to X: `c` on the face, `s` = +-1 outwards, long axis at `deg` (see yz). */
	const flangeBearing = ( bin, c, s, deg, half = 0.057, bore = 0.0195, plate = 0.009 ) => {

		const u = yz( deg ), v = yz( deg + 90 ), e = half + 0.0185;
		const fl = rounded( [ [ - e, - 0.015, 0.013 ], [ - 0.022, - 0.038, 0.022 ], [ 0.022, - 0.038, 0.022 ], [ e, - 0.015, 0.013 ], [ e, 0.015, 0.013 ], [ 0.022, 0.038, 0.022 ], [ - 0.022, 0.038, 0.022 ], [ - e, 0.015, 0.013 ] ] );
		flat( bin, 'cap', fl, c.clone().setX( c.x + s * plate / 2 ), u, v, plate, [ [ 0, 0, bore ] ], 0.0012 );
		bin.add( 'cap', G.revolveProfile( [ [ bore, 0 ], [ 0.0345, 0 ], [ 0.0325, 0.013 ], [ 0.0305, 0.0155 ], [ bore, 0.0155 ] ], { segments: 40, closed: true, creaseAngle: 35 } ), alongAxis( c.clone().setX( c.x + s * plate ), V( s, 0, 0 ) ) );
		bin.add( 'zinc', G.createHexBoltHeadGeometry( { acrossFlats: 0.007, height: 0.005 } ), alongAxis( c.clone().setX( c.x + s * ( plate + 0.008 ) ).addScaledVector( v, 0.0325 ), v ) ); // grease nipple
		for ( const k of [ - half, half ] ) bolt( bin, c.clone().setX( c.x + s * plate ).addScaledVector( u, k ), V( s, 0, 0 ) );

	};

	/** Red pivot-axis decal (line the knee up with it) on a face square to X. */
	const axisDecal = ( bin, c, s ) => {

		const decal = ( key, sh, lift ) => bin.add( key, G.createPlateGeometry( sh, { thickness: 0.0004, bevel: 0, curveSegments: 12 } ), basis( c.clone().setX( c.x + s * lift ), V( 0, 0, - s ), Y, V( s, 0, 0 ) ) );
		const disc = new THREE.Shape();
		disc.absarc( 0, 0, 0.0175, 0, Math.PI * 2 );
		decal( 'red', disc, 0.0002 );
		for ( const a of [ 0, Math.PI ] ) {

			const arrow = new THREE.Shape();
			arrow.absarc( 0, 0, 0.012, a - 0.95, a + 0.75, false );
			arrow.lineTo( 0.0142 * Math.cos( a + 0.75 ), 0.0142 * Math.sin( a + 0.75 ) );
			arrow.lineTo( 0.0103 * Math.cos( a + 1.2 ), 0.0103 * Math.sin( a + 1.2 ) );
			arrow.lineTo( 0.0064 * Math.cos( a + 0.75 ), 0.0064 * Math.sin( a + 0.75 ) );
			arrow.absarc( 0, 0, 0.0086, a + 0.75, a - 0.95, true );
			decal( 'mark', arrow, 0.0006 );

		}

		const dot = new THREE.Shape();
		dot.absarc( 0, 0, 0.0016, 0, Math.PI * 2 );
		decal( 'mark', dot, 0.0006 );

	};

	/** Turned shaft collar with a set screw, from `p` along `n`. */
	const collar = ( bin, p, n, r, bore, len = 0.015, key = 'chrome' ) => bin.add( key, G.revolveProfile( [ [ bore, 0 ], [ r - 0.0008, 0 ], [ r, 0.0008 ], [ r, len - 0.0008 ], [ r - 0.0008, len ], [ bore + 0.001, len ], [ bore, len - 0.001 ] ], { segments: 36, closed: true, creaseAngle: 35 } ), alongAxis( p, n ) );

	/** Round bar with a rubber grip between two white collars at its end; path ends at the tip. */
	const gripBar = ( bin, path, gripLen, key = 'frame' ) => {

		const L = polyLength( path );
		bin.add( key, roundTubeGeometry( trim( path, 0, L - 0.004 ), 0.0127, 20 ) );
		bin.add( 'grip', roundTubeGeometry( trim( path, L - gripLen, L - 0.012 ), 0.0165, 24 ) );
		const tip = path[ path.length - 1 ], d = tip.clone().sub( path[ path.length - 2 ] ).normalize();
		bin.add( 'mark', G.revolveProfile( [ [ 0.0127, 0 ], [ 0.0186, 0 ], [ 0.0194, 0.0008 ], [ 0.0194, 0.0112 ], [ 0.0186, 0.012 ], [ 0.0127, 0.012 ] ], { segments: 28, closed: true, creaseAngle: 40 } ), alongAxis( tip.clone().addScaledVector( d, - gripLen - 0.006 ), d ) );
		bin.add( 'mark', G.revolveProfile( [ [ 0.0001, 0 ], [ 0.0186, 0 ], [ 0.0194, 0.0008 ], [ 0.0194, 0.0125 ], [ 0.0178, 0.0165 ], [ 0.0112, 0.0188 ], [ 0.0001, 0.0195 ] ], { segments: 28, creaseAngle: 45 } ), alongAxis( tip.clone().addScaledVector( d, - 0.0155 ), d ) );

	};

	const dispose = () => [ screw, smallScrew, washer ].forEach( ( g ) => g.dispose() );
	return { bb, boxAt, bolt, weld, tube, foot, pulley, yzPlate, basis, vinylMesh, placePad, flangeBearing, axisDecal, collar, gripBar, dispose };

}

/**
 * The Select stack tower: two 4 x 2 in posts with a radiused corner at the user's back, base rail, stack deck, placards,
 * rod head bar, weight stack, frosted shroud, T1 in the top tube and T2 on its bracket in front.
 * @param {object} o { matrix (tower frame -> machine), top, bend, spacing, plates, units, bottom, deck, placard (its lower
 *   edge), cableX, shroud (bool), pictogram( draw ), bracket [ dz, dy, r ][] (outer corners of the T2 cheeks) }
 */
export function buildTower( kit, frameBin, o ) {

	const { bb, boxAt, bolt, weld, tube, foot, pulley, basis } = kit;
	const frame = moved( frameBin, o.matrix );
	const half = ( o.spacing ?? 0.4805 ) / 2;
	const T = { inner: 0, w: 4 * I, d: 2 * I, top: o.top, front: half, rear: - half, bend: o.bend ?? 0.133, placard: o.placard, slot: [ o.top - 0.191, o.top - 0.079 ] };
	const cx0 = o.cableX ?? - 0.0396, railY = FLOOR + 1.5 * I, yT = o.top - 0.122, deckY = o.deck;
	const nc = T.inner - T.w / 2, under = T.top - T.d, yc = T.top - T.d / 2;
	const inF = T.front - T.d / 2, inR = T.rear + T.d / 2, zm = 0, faceF = T.front + T.d / 2;
	tube( frame, 'frame', [ V( nc, FLOOR, T.rear ), V( nc, yc, T.rear ), V( nc, yc, faceF + 0.005 ) ], X, T.w, T.d, { bend: T.bend, seg: 22, caps: [ 'end' ] } );
	// front post: plain tube, then a length with a slot in its front wall for the T2 sheave, then one open at both
	// walls for the cable
	tube( frame, 'frame', [ V( nc, FLOOR, T.front ), V( nc, T.slot[ 0 ], T.front ) ], X, T.w, T.d );
	const hw = T.w / 2, hd = T.d / 2, r = 0.006, w = G.GAUGE[ 11 ], sx = cx0 - nc, s0 = sx - 0.017, s1 = sx + 0.017;
	const arc = ( cx, cz, a ) => Array.from( { length: 5 }, ( _, k ) => [ cx + r * Math.cos( ( a + k * 22.5 ) * D2R ), cz + r * Math.sin( ( a + k * 22.5 ) * D2R ) ] );
	const extrude = ( pts, y0, y1 ) => frame.add( 'frame', G.createPlateGeometry( new THREE.Shape( pts.map( ( p ) => new THREE.Vector2( ...p ) ) ), { thickness: y1 - y0, bevel: 0 } ), basis( V( nc, ( y0 + y1 ) / 2, T.front ), X, Z, neg( Y ) ) );
	extrude( [ [ s1, hd ], [ s1, hd - w ], [ hw - w, hd - w ], [ hw - w, - hd + w ], [ - hw + w, - hd + w ], [ - hw + w, hd - w ], [ s0, hd - w ], [ s0, hd ], ...arc( - hw + r, hd - r, 90 ), ...arc( - hw + r, - hd + r, 180 ), ...arc( hw - r, - hd + r, 270 ), ...arc( hw - r, hd - r, 0 ) ].reverse(), ...T.slot );
	extrude( [ [ s1, hd ], [ s1, hd - w ], [ hw - w, hd - w ], [ hw - w, - hd + w ], [ s1, - hd + w ], [ s1, - hd ], ...arc( hw - r, - hd + r, 270 ), ...arc( hw - r, hd - r, 0 ) ].reverse(), T.slot[ 1 ], under );
	extrude( [ [ s0, - hd ], [ s0, - hd + w ], [ - hw + w, - hd + w ], [ - hw + w, hd - w ], [ s0, hd - w ], [ s0, hd ], ...arc( - hw + r, hd - r, 90 ), ...arc( - hw + r, - hd + r, 180 ) ].reverse(), T.slot[ 1 ], under );
	for ( const s of [ - 1, 1 ] ) frame.add( 'frame', roundTubeGeometry( [ V( nc + s * hw, under - 0.0005, inF ), V( nc + s * hw, under - 0.0005, faceF ) ], 0.0028, 8 ) );
	// base rail + stack deck
	tube( frame, 'frame', [ V( nc, railY, inR ), V( nc, railY, inF ) ], X, 3 * I, 3 * I );
	for ( const [ z, s ] of [ [ inR, 1 ], [ inF, - 1 ] ] ) weld( frame, 'frame', V( nc, railY, z + s * 0.001 ), Z, X, 3 * I, 3 * I );
	weld( frame, 'frame', V( nc, FLOOR + 0.001, T.rear ), Y, X, T.w, T.d );
	foot( frame, - 0.0546, T.rear - 0.0025, 0.162, 0.09, [ [ - 0.071, - 0.002 ] ] );
	foot( frame, nc, T.front, T.w, T.d, [] );
	for ( const y of [ 0.066 ] ) for ( const z of [ inF - 0.03, inR + 0.03 ] ) frame.add( 'rubber', cylY( 0.0065, 0.0012, { seg: 18 } ), alongAxis( V( nc + 1.5 * I, y, z ), X ) );
	frame.add( 'rubber', cylY( 0.0055, 0.0012, { seg: 18 } ), alongAxis( V( T.inner, 0.773, T.rear ), X ) );

	// inner and outer placards (blank: no branding), inset between the posts
	const rIn = T.bend - T.d / 2, g = 0.0012;
	const outline = [ [ inF - g, T.placard ], [ inR + g, T.placard ] ];
	for ( let k = 0; k <= 14; k ++ ) {

		const t = ( k / 14 ) * Math.PI / 2;
		outline.push( [ inR + rIn - ( rIn - g ) * Math.cos( t ), under - rIn + ( rIn - g ) * Math.sin( t ) ] );

	}

	outline.push( [ inF - g, under - g ] );
	for ( const n of [ - 0.0045, - T.w + 0.0045 ] ) flat( frame, 'placard', outline, V( T.inner + n, 0, 0 ), Z, Y, 0.004 );

	// generic instruction pictograms drawn from round-ended strokes; three outlined boxes, `draw( box, key, x0, y0, x1, y1, width )`
	{

		const nf = T.inner - 0.0022, pc = ( T.placard + under ) / 2 - 0.002;
		const face = ( y, z, rot = 0 ) => basis( V( nf, y, z ), V( 0, 0, - 1 ), Y, X ).multiply( new THREE.Matrix4().makeRotationZ( rot ) );
		const boxes = [ zm + 0.138, zm + 0.022, zm - 0.084 ];
		for ( const z of boxes ) {

			const sh = G.roundedRectShape( 0.098, 0.108, 0.01, 6 );
			sh.holes.push( new THREE.Path( G.roundedRectShape( 0.0956, 0.1056, 0.009, 6 ).getPoints( 6 ).reverse() ) );
			frame.add( 'mark', G.createPlateGeometry( sh, { thickness: 0.0005, bevel: 0 } ), face( pc, z ) );

		}

		const draw = ( box, key, x0, y0, x1, y1, w ) => frame.add( key, G.createPlateGeometry( G.roundedRectShape( Math.hypot( x1 - x0, y1 - y0 ) + w, w, w * 0.49, 4 ), { thickness: key === 'red' ? 0.0008 : 0.0005, bevel: 0, curveSegments: 5 } ), face( pc + ( y0 + y1 ) / 2, boxes[ box ] - ( x0 + x1 ) / 2, Math.atan2( y1 - y0, x1 - x0 ) ) );
		o.pictogram?.( draw );

	}

	// rod head bar (hidden behind the placard) with rod holes, latch strip for the parked add-ons
	const rodD = 0.75 * I, rodS = 0.156, park = o.placard - 0.11;
	const bar = G.roundedRectShape( 0.05, inF - inR, 0.003, 3 );
	for ( const s of [ - 1, 1 ] ) bar.holes.push( G.circlePath( rodD / 2 + 0.0004, 0, s * rodS / 2 ) );
	bar.holes.push( G.circlePath( 0.013, 0, 0 ) );
	frame.add( 'zinc', G.createPlateGeometry( bar, { thickness: 0.012, bevel: 0.0008, bevelSegments: 1, curveSegments: 16 } ).rotateX( - Math.PI / 2 ), new THREE.Matrix4().makeTranslation( cx0, T.placard + 0.012, zm ) );
	frame.add( 'zinc', boxAt( cx0 - 0.0235, park + 0.05, zm, 0.0025, 0.132, 0.046, 0.0008 ) );
	// stack deck: a second cross rail that carries the stack (tall machines), rubber buffers on the rods
	const railTop = FLOOR + 3 * I;
	if ( deckY ) {

		tube( frame, 'frame', [ V( nc, deckY - I, inR ), V( nc, deckY - I, inF ) ], X, 3 * I, 2 * I );
		for ( const [ z, s ] of [ [ inR, 1 ], [ inF, - 1 ] ] ) weld( frame, 'frame', V( nc, deckY - I, z + s * 0.001 ), Z, X, 3 * I, 2 * I );

	}

	const seat = deckY ?? railTop;
	for ( const s of [ - 1, 1 ] ) frame.add( 'rubber', ringY( 0.0245, rodD / 2 + 0.0005, o.bottom - seat - 0.0006, { seg: 32, chamfer: 0.002 } ), alongAxis( V( cx0, seat + 0.0002, s * rodS / 2 ), Y ) );

	// weight stack, shroud (both move or rebuild on their own: own group, same yaw)
	const group = new THREE.Group();
	group.name = 'tower';
	group.applyMatrix4( o.matrix );
	const stack = createWeightStack( {
		plates: o.plates, units: o.units, depth: 0.1, pitch: 0.0254, bottom: o.bottom, rodSpacing: rodS, rodDiameter: rodD,
		rodSpan: [ seat, T.placard + 0.026 ], fitting: o.fitting ?? 0.12, addOns: { count: 2, lb: 5, kg: 2.5, height: 0.05, park },
	} );
	stack.group.position.set( cx0, 0, zm );
	group.add( stack.group );
	if ( o.shroud ) {

		const y0 = 0.075, y1 = T.placard - 0.02;
		const sh = createStackShroud( { width: inF - inR - 0.012, z: 0, y: [ y0, y1 ], x: 0, thickness: 0.003, side: - 1, clipReach: 0.0055, clipLength: 0.034, clipYs: [ 0.1, ( y0 + y1 ) / 2 + 0.01, y1 - 0.021 ] } );
		sh.position.set( T.inner - T.w + 0.0035, 0, zm );
		group.add( sh );

	}

	// pulleys
	const cT1 = V( cx0, yT, zm + PR ), cT2 = V( cx0, yT, faceF + ( o.t2 ?? 0.0246 ) ), gap = 0.0062, pt = 0.1875 * I, hs = SHEAVE.width / 2 + gap + pt, z0 = faceF + 0.0002;
	pulley( frame, { name: 'T1', segments: 24, plateOutline: rounded( [ [ - 0.034, - 0.02, 0.012 ], [ 0.034, - 0.02, 0.012 ], [ 0.034, under - cT1.y + 0.001 ], [ - 0.034, under - cT1.y + 0.001 ] ] ) }, cT1, X, Y );
	pulley( frame, { name: 'T2', segments: 40, housing: 'none', housingGap: gap, boltSpan: hs }, cT2, X, Y );
	for ( const s of [ - 1, 1 ] ) {

		const x = cx0 + s * ( hs - pt / 2 ), xf = cx0 + s * hs, q = ( dz, dy, r ) => [ faceF + dz, yT + dy, r ];
		flat( frame, 'frame', rounded( [ [ z0, yT + 0.066 ], ...( o.bracket ?? [ [ 0.085, 0.058, 0.014 ], [ 0.0985, - 0.04, 0.014 ], [ 0.087, - 0.056, 0.012 ] ] ).map( ( b ) => q( ...b ) ), [ z0, yT - 0.0715 ] ] ), V( x, 0, 0 ), Z, Y, pt );
		frame.add( 'frame', roundTubeGeometry( [ V( xf, yT - 0.0695, faceF + 0.0004 ), V( xf, yT + 0.064, faceF + 0.0004 ) ], 0.0026, 8 ) );
		bolt( frame, V( xf, yT + 0.042, faceF + 0.0726 ), V( s, 0, 0 ) );

	}

	frame.add( 'zinc', cylY( 0.004, 2 * hs, { seg: 14 } ), alongAxis( V( cx0 - hs, yT + 0.042, faceF + 0.0726 ), X ) );
	const rot = new THREE.Matrix4().extractRotation( o.matrix ), P = ( v ) => v.clone().applyMatrix4( o.matrix ), N = ( v ) => v.clone().applyMatrix4( rot );
	return {
		group, stack, T, point: P, dir: N, faceF, inF, inR, nc, half,
		cable: { anchor: P( stack.anchor.clone().add( stack.group.position ) ), T1: P( cT1 ), T2: P( cT2 ), axis: N( X ), back: N( neg( Z ) ), fwd: N( Z ), drop: P( cT2.clone().add( V( 0, 0, PR ) ) ) },
	};

}
