// Flat utility bench: a long upholstered pad on two crossmembers, a spine and four splayed legs on bolted foot plates. Origin floor centre, Y up, metres; length along Z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { sectionRing } from '../_shared/swept-tube.js';
import { createUpholsteredPadGeometry } from '../_shared/upholstered-pad.js';
import { createKit, roundCorners, V } from '../half-rack/kit.js';
import meta from './meta.json';

const I = G.INCH;
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 );

/** Inches. */
export const DIM = {
	width: 19, length: 50, height: 16,
	pad: { w: 11, l: 48.5, t: 2.5, crown: 0.25, r: 2 },
	cross: { z: 20.4, h: 2, d: 3 },
	foot: { l: 6, w: 4, t: 0.375, hole: 0.28 },
	leg: { w: 3, d: 2, top: [ 2.98, 20.4 ] },
	weld: { foot: [ 0.2, 0.2 ], top: [ 0.14, 0.13 ], seam: [ 0.13, 0.13 ] }, // legs of each fillet: up the tube, out over the plate
};

const SLOTS = {
	frame: [ 'frame', { seed: 1 } ],
	weld: [ 'frame', { seed: 2 } ],
	zinc: [ 'hardware', { seed: 3 } ],
	cap: [ 'plastic', { seed: 4 } ],
};

/** The pad shell and its board as two geometries (the shared pad keeps them as groups 0 and 1). */
function split( g ) {

	return [ 0, 1 ].map( ( m ) => {

		const ix = [], map = new Map(), out = new THREE.BufferGeometry();
		for ( const r of g.groups.filter( ( q ) => q.materialIndex === m ) ) for ( let i = r.start; i < r.start + r.count; i ++ ) {

			const v = g.index.array[ i ];
			if ( ! map.has( v ) ) map.set( v, map.size );
			ix.push( map.get( v ) );

		}

		for ( const [ n, a ] of Object.entries( g.attributes ) ) {

			const d = new Float32Array( map.size * a.itemSize );
			for ( const [ from, to ] of map ) for ( let c = 0; c < a.itemSize; c ++ ) d[ to * a.itemSize + c ] = a.array[ from * a.itemSize + c ];
			out.setAttribute( n, new THREE.BufferAttribute( d, a.itemSize ) );

		}

		out.setIndex( ix );
		return out;

	} );

}

/** Shallow, wide creases in a used pad: tilts the normals of the top only, the shape stays as it is. */
function softCreases( g, amount ) {

	const P = g.attributes.position, N = g.attributes.normal, S = g.attributes.gymSeam, n = new THREE.Vector3();
	const waves = [ [ 78, 16, 1 ], [ 52, - 34, 0.8 ], [ 118, 41, 0.5 ], [ - 27, 63, 0.6 ] ];
	for ( let i = 0; i < P.count; i ++ ) {

		const d = S.getX( i );
		if ( S.getZ( i ) < 0.5 || d <= 0 ) continue;
		const x = P.getX( i ), z = P.getZ( i ), f = amount * Math.min( 1, d / 0.03 );
		n.fromBufferAttribute( N, i );
		waves.forEach( ( [ a, b, w ], j ) => {

			const c = f * w * Math.cos( x * a + z * b + 5.1 * ( j + 1 ) + 1.4 * Math.sin( z * 17 + j * 2 ) ) / Math.hypot( a, b );
			n.x -= c * a; n.z -= c * b;

		} );
		n.normalize();
		N.setXYZ( i, n.x, n.y, n.z );

	}

}

/**
 * Fillet weld: a low band laid into the corner between a wall and a plate. Both toes run into the faces they join,
 * so the coat reads as one skin; the ripple is a shallow row of crescents. All in metres.
 * @param {THREE.Vector3[]} path the corner line
 * @param {( i: number, tangent: THREE.Vector3 ) => { wall: THREE.Vector3[], plate: THREE.Vector3[] }} faces for each side
 *   [ direction away from the corner in that face, normal of the face ]
 * @param {object} o up, out: width on the wall and on the plate; closed; pitch, ripple, bulge; seed
 */
function filletWeld( path, faces, o ) {

	const pitch0 = o.pitch ?? 0.006, across = 6, closed = o.closed ?? false, n = path.length;
	const cum = [ 0 ];
	for ( let i = 1; i <= ( closed ? n : n - 1 ); i ++ ) cum.push( cum[ i - 1 ] + path[ i % n ].distanceTo( path[ i - 1 ] ) );
	const L = cum[ cum.length - 1 ], beads = Math.max( 2, Math.round( L / pitch0 ) ), N = beads * 5;
	const at = ( s ) => { // point at arc length s

		const u = closed ? ( s % L + L ) % L : Math.min( L, Math.max( 0, s ) );
		let i = 1;
		while ( i < cum.length - 1 && cum[ i ] < u ) i ++;
		return path[ i - 1 ].clone().lerp( path[ i % n ], ( u - cum[ i - 1 ] ) / ( cum[ i ] - cum[ i - 1 ] ) );

	};

	const P = [], NN = [], UV = [], I = [], row = across + 1;
	for ( let k = 0; k <= N; k ++ ) {

		const s = k / N * L, p = at( s ), e = closed ? 1 : Math.min( 1, Math.min( k, N - k ) / 5 ); // open ends taper out
		const T = at( s + 0.0015 ).sub( at( s - 0.0015 ) ).normalize(), F = faces( k, T ), [ up, nw ] = F.wall, [ out, np ] = F.plate;
		const wob = 1 + 0.05 * Math.sin( s / L * 2 * Math.PI * 5 + o.seed ) + 0.035 * Math.sin( s / L * 2 * Math.PI * 11 + 2 * o.seed );
		const mid = nw.clone().add( np ).normalize(), A = up.clone().multiplyScalar( o.up * wob * ( 0.35 + 0.65 * e ) ), B = out.clone().multiplyScalar( o.out * wob * ( 0.35 + 0.65 * e ) );
		for ( let j = 0; j <= across; j ++ ) {

			const t = j / across, arch = 4 * t * ( 1 - t ), ph = 2 * Math.PI * ( k / 5 + 0.5 * arch + 0.12 * Math.sin( s / L * 2 * Math.PI * 7 + o.seed ) ); // crescents, not quite even: the middle of the pool leads
			const lift = arch * ( ( o.bulge ?? 0.0003 ) + ( o.ripple ?? 0.0001 ) * Math.sin( ph ) ) * e - 0.00008;
			const q = p.clone().addScaledVector( A, 1 - t ).addScaledVector( B, t ).addScaledVector( mid, lift );
			P.push( q.x, q.y, q.z );
			const f = THREE.MathUtils.smoothstep( t, 0, 1 ), m = nw.clone().lerp( np, f ).addScaledVector( T, - ( o.slope ?? 0.1 ) * arch * Math.cos( ph ) ).normalize();
			NN.push( m.x, m.y, m.z ); UV.push( s, t * ( o.up + o.out ) );

		}

	}

	for ( let k = 0; k < N; k ++ ) for ( let j = 0; j < across; j ++ ) { const a = k * row + j; I.push( a, a + row, a + 1, a + 1, a + row, a + row + 1 ); }
	const V3 = ( i ) => new THREE.Vector3().fromArray( P, 3 * i ), c = across >> 1, o0 = V3( c );
	if ( V3( c + row ).sub( o0 ).cross( V3( c + 1 ).sub( o0 ) ).dot( new THREE.Vector3().fromArray( NN, 3 * c ) ) < 0 ) for ( let i = 0; i < I.length; i += 3 ) [ I[ i + 1 ], I[ i + 2 ] ] = [ I[ i + 2 ], I[ i + 1 ] ];
	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( P, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( NN, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( UV, 2 ) );
	g.setIndex( I );
	return g;

}

/** @param {object} [options] finish only: the real bench has nothing to adjust, no wheels and no handle */
export function build( options = {} ) {

	const root = new THREE.Group();
	root.name = 'flat-utility-bench';
	root.userData.options = { ...options };
	const k = createKit( SLOTS ), D = DIM, F = D.foot;
	const board = D.height - D.pad.t - D.pad.crown, y1 = board - D.cross.h, yc = board - D.cross.h / 2; // pad underside, crossmember underside and centre

	let seed = 0;
	// fillet all round a leg where it meets a flat face; away = the leg's direction from that face, n = normal of the face
	const legWeld = ( p, away, n, [ up, out ] ) => {

		const ring = sectionRing( { origin: p.clone().multiplyScalar( I ), dir: away, side: X, width: D.leg.w * I, depth: D.leg.d * I, plane: { point: p.clone().multiplyScalar( I ), normal: n } } );
		const c = ring.reduce( ( a, q ) => a.add( q ), V( 0, 0, 0 ) ).divideScalar( ring.length );
		const turn = Math.sign( new THREE.Vector3().crossVectors( ring[ 1 ].clone().sub( ring[ 0 ] ), n ).dot( ring[ 0 ].clone().sub( c ) ) );
		k.add( 'weld', filletWeld( ring, ( i, T ) => {

			const o = new THREE.Vector3().crossVectors( T, n ).multiplyScalar( turn ).normalize(); // out over the face
			return { wall: [ away, new THREE.Vector3().crossVectors( T, away ).multiplyScalar( turn ).normalize() ], plate: [ o, n ] };

		}, { up: up * I, out: out * I, closed: true, seed: ++ seed } ) );

	};

	k.member( 'frame', V( 0, yc, - D.cross.z + D.cross.d / 2 ), V( 0, yc, D.cross.z - D.cross.d / 2 ), 3, D.cross.h, X );
	const q = Math.SQRT1_2, e = ( F.l + F.w ) / 2 * q; // foot plate turned 45 degrees: half its reach
	for ( const sz of [ - 1, 1 ] ) {

		const zc = sz * D.cross.z, half = D.pad.w / 2;
		k.member( 'frame', V( - half + 0.7, yc, zc ), V( half - 0.7, yc, zc ), D.cross.d, D.cross.h, V( 0, 0, 1 ) );
		// spine to crossmember: a fillet up each side, a low flush bead across the bottom
		const zf = zc - sz * D.cross.d / 2, zn = V( 0, 0, - sz ), [ up, out ] = D.weld.seam.map( ( v ) => v * I );
		for ( const sx of [ - 1, 1 ] ) k.add( 'weld', filletWeld( [ V( sx * 1.5, y1 + 0.3, zf ).multiplyScalar( I ), V( sx * 1.5, board - 0.3, zf ).multiplyScalar( I ) ], () => ( { wall: [ zn, V( sx, 0, 0 ) ], plate: [ V( sx, 0, 0 ), zn ] } ), { up, out, seed: ++ seed } ) );
		const down = V( 0, - 1, 0 );
		k.add( 'weld', filletWeld( [ V( - 1.25, y1, zf ).multiplyScalar( I ), V( 1.25, y1, zf ).multiplyScalar( I ) ], () => ( { wall: [ zn, down ], plate: [ V( 0, 0, sz ), down ] } ), { up, out, bulge: 0.0009, seed: ++ seed } ) );
		for ( const sx of [ - 1, 1 ] ) {

			// end block, leg, foot
			k.box( 'cap', V( sx * ( half - 0.4 ), yc, zc ), [ 0.8, D.cross.h + 0.04, D.cross.d + 0.06 ], 0.1 );
			k.bolt( V( sx * 0.8, y1, zc + sz * 0.2 ), V( 0, - 1, 0 ), null, 0.375 );
			const cx = sx * ( D.width / 2 - e ), cz = sz * ( D.length / 2 - e );
			const top = V( sx * D.leg.top[ 0 ], y1, sz * D.leg.top[ 1 ] ), bot = V( cx - sx * 0.1, F.t, cz - sz * 0.1 ), dir = top.clone().sub( bot ).normalize();
			k.member( 'frame', bot, top, D.leg.w, D.leg.d, X, { cutA: { point: bot, normal: Y }, cutB: { point: top, normal: Y } } );
			legWeld( bot, dir, Y, D.weld.foot );
			legWeld( top, dir.clone().negate(), V( 0, - 1, 0 ), D.weld.top );
			const u = V( sx * q, 0, sz * q ), v = V( - sz * q, 0, sx * q );
			k.plate( 'frame', roundCorners( [ [ - F.l / 2, - F.w / 2 ], [ F.l / 2, - F.w / 2 ], [ F.l / 2, F.w / 2 ], [ - F.l / 2, F.w / 2 ] ], 0.06, 2 ), V( cx, 0, cz ), u, v, Y, F.t, { holes: [ [ F.l / 2 - 0.6, 0, F.hole ], [ - F.l / 2 + 0.5, 0, F.hole ] ], bevel: 0.05 } );

		}

	}

	k.flush( root, 'frame' );

	const P = D.pad, pad = createUpholsteredPadGeometry( {
		width: P.w * I, length: P.l * I, thickness: P.t * I, cornerRadius: P.r * I, edgeRadius: 0.62 * I, bottomRadius: 0.3 * I, crown: P.crown * I, bulge: 0.0016,
		welt: { radius: 0.0014 }, wrap: 0.02, segments: { side: 0.012, corner: 14, top: 14 },
	} ).translate( 0, board * I, 0 );
	softCreases( pad, 0.012 );
	const [ shell, under ] = split( pad );
	pad.dispose();
	const add = ( g, slot, tag, name ) => {

		const m = finishTag( new THREE.Mesh( g ), slot, tag );
		m.name = name; m.castShadow = m.receiveShadow = true;
		root.add( m );

	};

	add( shell, 'upholstery', { seed: 13, params: { grain: 1.15, crease: 0.8, sheen: 0.4, wear: 0.3, stitch: { offsets: [ - 0.005 ] } } }, 'pad (vinyl)' );
	add( under, 'board', { seed: 14 }, 'pad (board)' );
	// closing seam in the middle of each end of the side band
	add( mergeGeometries( [ - 1, 1 ].map( ( s ) => G.createChamferedCylinderGeometry( { radius: 0.0011, length: ( P.t - 1.25 ) * I, chamfer: 0.0003, segments: 10 } ).translate( 0, ( board + 0.95 ) * I, s * ( P.l / 2 * I + 0.0012 ) ) ) ), 'upholstery', { seed: 15 }, 'pad (end seams)' );
	return initFinish( root, meta, options.finish );

}
