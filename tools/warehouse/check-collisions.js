// Collision test of every moving piece over its whole motion, triangle against triangle. Driven by check-collisions.mjs.
// Rigid groups = parts that move together (loaded plates and bars included). Every pair of groups, and every group
// against the parts that stand still, is tested at N poses. Contact that is there by design (bearings, sleeves on rails,
// rollers) stays at one place of the moving part, or at one place of the still part, through the motion: that is a joint.
// Everything else is a hit. Neighbours: exact swept boxes of the pieces against each other.
import * as THREE from 'three';
import { createEquipment, animValue } from '../../src/scene/warehouse/equipment.js';

const v = new THREE.Vector3(), I = new THREE.Matrix4();

/** World triangles of a mesh (instances expanded). */
function trisOf( o, out ) {

	const g = o.geometry, p = g.attributes.position, idx = g.index, a = g.drawRange.start, e = Math.min( idx ? idx.count : p.count, a + ( Number.isFinite( g.drawRange.count ) ? g.drawRange.count : 1e9 ) );
	for ( let k = 0; k < ( o.isInstancedMesh ? o.count : 1 ); k ++ ) {

		if ( o.isInstancedMesh ) o.getMatrixAt( k, I ), I.premultiply( o.matrixWorld ); else I.copy( o.matrixWorld );
		for ( let i = a; i < e; i ++ ) { v.fromBufferAttribute( p, idx ? idx.getX( i ) : i ).applyMatrix4( I ); out.push( v.x, v.y, v.z ); }

	}

}

const BINS = 12, area = ( b ) => { const x = b[ 3 ] - b[ 0 ], y = b[ 4 ] - b[ 1 ], z = b[ 5 ] - b[ 2 ]; return x < 0 ? 0 : x * y + y * z + z * x; };
const empty = () => [ 1e9, 1e9, 1e9, - 1e9, - 1e9, - 1e9 ];

class BVH {

	constructor( t ) {

		this.t = t;
		const n = t.length / 9;
		this.id = new Uint32Array( n ).map( ( _, i ) => i );
		this.tb = new Float32Array( n * 6 ); // box of each triangle
		this.pl = new Float64Array( n * 4 ); // its plane
		for ( let i = 0; i < n; i ++ ) {

			const q = i * 9;
			for ( let k = 0; k < 3; k ++ ) { this.tb[ i * 6 + k ] = Math.min( t[ q + k ], t[ q + 3 + k ], t[ q + 6 + k ] ); this.tb[ i * 6 + 3 + k ] = Math.max( t[ q + k ], t[ q + 3 + k ], t[ q + 6 + k ] ); }
			const ux = t[ q + 3 ] - t[ q ], uy = t[ q + 4 ] - t[ q + 1 ], uz = t[ q + 5 ] - t[ q + 2 ], wx = t[ q + 6 ] - t[ q ], wy = t[ q + 7 ] - t[ q + 1 ], wz = t[ q + 8 ] - t[ q + 2 ];
			let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
			const l = Math.hypot( nx, ny, nz ) || 1;
			nx /= l; ny /= l; nz /= l;
			this.pl.set( [ nx, ny, nz, - nx * t[ q ] - ny * t[ q + 1 ] - nz * t[ q + 2 ] ], i * 4 );

		}

		this.nodes = [];
		if ( n ) this.build( 0, n );

	}

	/** Split where the two halves have the least surface (binned): long thin tubes come apart around their girth. */
	build( s, e ) {

		const { tb, id } = this, b = empty(), c0 = [ 1e9, 1e9, 1e9 ], c1 = [ - 1e9, - 1e9, - 1e9 ], me = this.nodes.length;
		for ( let i = s; i < e; i ++ ) for ( let k = 0, q = id[ i ] * 6; k < 3; k ++ ) {

			const lo = tb[ q + k ], hi = tb[ q + 3 + k ], c = lo + hi;
			if ( lo < b[ k ] ) b[ k ] = lo;
			if ( hi > b[ k + 3 ] ) b[ k + 3 ] = hi;
			if ( c < c0[ k ] ) c0[ k ] = c;
			if ( c > c1[ k ] ) c1[ k ] = c;

		}

		const node = { b, s, e, l: - 1, r: - 1 };
		this.nodes.push( node );
		if ( e - s <= 6 ) return me;
		let best = 1e18, ax = - 1, at = 0;
		for ( let k = 0; k < 3; k ++ ) {

			const w = c1[ k ] - c0[ k ];
			if ( w < 1e-7 ) continue;
			const bx = Array.from( { length: BINS }, empty ), cnt = new Array( BINS ).fill( 0 );
			for ( let i = s; i < e; i ++ ) {

				const q = id[ i ] * 6, h = Math.min( BINS - 1, Math.floor( ( tb[ q + k ] + tb[ q + 3 + k ] - c0[ k ] ) / w * BINS ) ), u = bx[ h ];
				cnt[ h ] ++;
				for ( let j = 0; j < 3; j ++ ) { if ( tb[ q + j ] < u[ j ] ) u[ j ] = tb[ q + j ]; if ( tb[ q + 3 + j ] > u[ j + 3 ] ) u[ j + 3 ] = tb[ q + 3 + j ]; }

			}

			const grow = ( u, o ) => { for ( let j = 0; j < 3; j ++ ) { u[ j ] = Math.min( u[ j ], o[ j ] ); u[ j + 3 ] = Math.max( u[ j + 3 ], o[ j + 3 ] ); } }, right = [];
			let u = empty(), n = 0;
			for ( let h = BINS - 1; h > 0; h -- ) { grow( u, bx[ h ] ); n += cnt[ h ]; right[ h ] = [ area( u ) * n, n ]; }
			u = empty();
			n = 0;
			for ( let h = 0; h < BINS - 1; h ++ ) { grow( u, bx[ h ] ); n += cnt[ h ]; const cost = area( u ) * n + right[ h + 1 ][ 0 ]; if ( n && right[ h + 1 ][ 1 ] && cost < best ) { best = cost; ax = k; at = h; } }

		}

		let m = s;
		if ( ax < 0 ) m = ( s + e ) >> 1;
		else for ( let i = s; i < e; i ++ ) {

			const q = id[ i ] * 6, h = Math.min( BINS - 1, Math.floor( ( tb[ q + ax ] + tb[ q + 3 + ax ] - c0[ ax ] ) / ( c1[ ax ] - c0[ ax ] ) * BINS ) );
			if ( h <= at ) { const x = id[ i ]; id[ i ] = id[ m ]; id[ m ++ ] = x; }

		}

		if ( m === s || m === e ) m = ( s + e ) >> 1;
		node.l = this.build( s, m );
		node.r = this.build( m, e );
		return me;

	}

	/** Pairs of leaves of this tree, carried by the rigid motion M, and tree B whose boxes meet: fn( this node, B node ). */
	pairs( M, B, fn ) {

		if ( ! this.nodes.length || ! B.nodes.length ) return;
		const e = M.elements, boxes = new Map(), carried = ( i ) => {

			let q = boxes.get( i );
			if ( q ) return q;
			const b = this.nodes[ i ].b, cx = ( b[ 0 ] + b[ 3 ] ) / 2, cy = ( b[ 1 ] + b[ 4 ] ) / 2, cz = ( b[ 2 ] + b[ 5 ] ) / 2, hx = b[ 3 ] - cx, hy = b[ 4 ] - cy, hz = b[ 5 ] - cz;
			q = [];
			for ( let k = 0; k < 3; k ++ ) { const c = e[ k ] * cx + e[ k + 4 ] * cy + e[ k + 8 ] * cz + e[ k + 12 ], h = Math.abs( e[ k ] ) * hx + Math.abs( e[ k + 4 ] ) * hy + Math.abs( e[ k + 8 ] ) * hz + 1e-6; q[ k ] = c - h; q[ k + 3 ] = c + h; }
			boxes.set( i, q );
			return q;

		};

		const st = [ 0, 0 ];
		while ( st.length ) {

			const y = st.pop(), x = st.pop(), n = this.nodes[ x ], m = B.nodes[ y ], q = carried( x ), b = m.b;
			if ( b[ 0 ] > q[ 3 ] || b[ 3 ] < q[ 0 ] || b[ 1 ] > q[ 4 ] || b[ 4 ] < q[ 1 ] || b[ 2 ] > q[ 5 ] || b[ 5 ] < q[ 2 ] ) continue;
			if ( n.l < 0 && m.l < 0 ) fn( n, m );
			else if ( m.l < 0 || ( n.l >= 0 && n.e - n.s > m.e - m.s ) ) st.push( n.l, y, n.r, y );
			else st.push( x, m.l, x, m.r );

		}

	}

}

/** Does an edge of one triangle pass through the other? Returns the point, or null. Coplanar contact does not count. */
const P = new Float64Array( 3 );
function edgeHit( A, a, B, b ) {

	const ux = B[ b + 3 ] - B[ b ], uy = B[ b + 4 ] - B[ b + 1 ], uz = B[ b + 5 ] - B[ b + 2 ], wx = B[ b + 6 ] - B[ b ], wy = B[ b + 7 ] - B[ b + 1 ], wz = B[ b + 8 ] - B[ b + 2 ];
	for ( let i = 0; i < 3; i ++ ) {

		const s = a + i * 3, e = a + ( ( i + 1 ) % 3 ) * 3, dx = A[ e ] - A[ s ], dy = A[ e + 1 ] - A[ s + 1 ], dz = A[ e + 2 ] - A[ s + 2 ];
		const px = dy * wz - dz * wy, py = dz * wx - dx * wz, pz = dx * wy - dy * wx, det = ux * px + uy * py + uz * pz;
		if ( Math.abs( det ) < 1e-14 ) continue;
		const tx = A[ s ] - B[ b ], ty = A[ s + 1 ] - B[ b + 1 ], tz = A[ s + 2 ] - B[ b + 2 ], u = ( tx * px + ty * py + tz * pz ) / det;
		if ( u < 0 || u > 1 ) continue;
		const qx = ty * uz - tz * uy, qy = tz * ux - tx * uz, qz = tx * uy - ty * ux, w = ( dx * qx + dy * qy + dz * qz ) / det;
		if ( w < 0 || u + w > 1 ) continue;
		const t = ( wx * qx + wy * qy + wz * qz ) / det;
		if ( t < 0 || t > 1 ) continue;
		P[ 0 ] = A[ s ] + dx * t; P[ 1 ] = A[ s + 1 ] + dy * t; P[ 2 ] = A[ s + 2 ] + dz * t;
		return P;

	}

	return null;

}

const CELL = 0.04, cell = ( x, y, z ) => `${Math.round( x / CELL )},${Math.round( y / CELL )},${Math.round( z / CELL )}`;
const near = ( set, x, y, z ) => { let n = 0; for ( let i = - 1; i < 2; i ++ ) for ( let j = - 1; j < 2; j ++ ) for ( let k = - 1; k < 2; k ++ ) n = Math.max( n, set.get( cell( x + i * CELL, y + j * CELL, z + k * CELL ) )?.size ?? 0 ); return n; };

let eq = null;
window.kinds = () => {

	eq ??= createEquipment();
	const seen = new Set();
	return eq.kinds.map( ( k, i ) => ( { i, id: k.slots[ 0 ].id, key: JSON.stringify( [ k.slots[ 0 ].asset, k.slots[ 0 ].options, k.slots[ 0 ].load, k.slots[ 0 ].anim?.set ] ), anim: k.anim } ) ).filter( ( k ) => k.anim && ! seen.has( k.key ) && seen.add( k.key ) );

};

window.test = ( i, N = 16 ) => {

	const k = eq.kinds[ i ], a = k.slots[ 0 ].anim, loop = a.kind === 'loop', out = { id: k.slots[ 0 ].id, groups: 0, hits: [] };
	const val = ( f ) => ( loop ? animValue( { ...a, phase: 0, rate: 1 }, f ) : a.lo + ( a.hi - a.lo ) * f );
	const poses = Array.from( { length: N }, ( _, j ) => ( loop ? j / N : j / ( N - 1 ) ) );
	const moving = [ ...k.moving ].filter( ( o ) => ! o.userData.fx && ! k.deform.has( o ) ), still = [];
	k.pose( val( poses[ 0 ] ) );
	k.root.traverse( ( o ) => { let vis = true; for ( let p = o; p; p = p.parent ) vis &&= p.visible; if ( o.isMesh && vis && ! o.userData.fx && ! k.moving.has( o ) && ! k.deform.has( o ) ) still.push( o ); } );
	// instanced parts that re-place their instances are not one rigid body: left out and named
	const m0 = new Map( moving.map( ( o ) => [ o, o.matrixWorld.clone() ] ) ), i0 = new Map( moving.filter( ( o ) => o.isInstancedMesh ).map( ( o ) => [ o, o.instanceMatrix.array.slice() ] ) );
	const D = new Map( moving.map( ( o ) => [ o, [] ] ) ), loose = new Set();
	for ( const f of poses ) {

		k.pose( val( f ) );
		for ( const o of moving ) {

			D.get( o ).push( o.matrixWorld.clone().multiply( m0.get( o ).clone().invert() ) );
			if ( i0.has( o ) && i0.get( o ).some( ( x, j ) => Math.abs( x - o.instanceMatrix.array[ j ] ) > 1e-5 ) ) loose.add( o );

		}

	}

	k.pose( val( poses[ 0 ] ) );
	out.left = [ ...new Set( [ ...k.deform, ...loose ].map( ( o ) => o.name || o.material.name ) ) ];
	const groups = new Map();
	for ( const o of moving ) if ( ! loose.has( o ) ) { const key = D.get( o ).map( ( m ) => m.elements.map( ( e ) => ( Math.round( e * 1e3 ) || 0 ) ).join() ).join( ';' ); ( groups.get( key ) ?? groups.set( key, { D: D.get( o ), parts: [] } ).get( key ) ).parts.push( o ); }
	const G = [ { D: poses.map( () => new THREE.Matrix4() ), parts: still, still: true }, ...groups.values() ];
	out.groups = G.length - 1;
	for ( const g of G ) {

		const t = [];
		g.at = [];
		for ( const o of g.parts ) { trisOf( o, t ); g.at.push( [ t.length / 9, o.name || o.material.name ] ); }
		g.t = new Float32Array( t );
		g.bvh = new BVH( g.t );

	}

	const nameAt = ( g, tri ) => g.at.find( ( [ end ] ) => tri < end )[ 1 ];
	const M = new THREE.Matrix4(), inv = new THREE.Matrix4();
	if ( window.verbose ) console.log( G.map( ( g ) => `${g.t.length / 9} tris in ${g.parts.length} parts` ).join( ', ' ) );
	for ( let x = 0; x < G.length; x ++ ) for ( let y = x + 1; y < G.length; y ++ ) {

		const t0 = performance.now();
		// A is carried into B's frame: B's tree stays as built
		const [ A, B ] = G[ x ].t.length < G[ y ].t.length ? [ G[ x ], G[ y ] ] : [ G[ y ], G[ x ] ], T = new Float32Array( 9 ), found = [], inA = new Map(), inB = new Map();
		if ( ! A.t.length ) continue;
		/** Every contact of pose pi, A moved by shift (world) first: fn( point in B's frame, A triangle, B triangle ). */
		const scan = ( pi, shift, fn ) => {

			M.copy( A.D[ pi ] );
			if ( shift ) { M.elements[ 12 ] += shift.x; M.elements[ 13 ] += shift.y; M.elements[ 14 ] += shift.z; }
			M.premultiply( inv.copy( B.D[ pi ] ).invert() );
			const e = M.elements;
			A.bvh.pairs( M, B.bvh, ( n, m ) => {

				for ( let a = n.s; a < n.e; a ++ ) {

					const q = A.bvh.id[ a ] * 9;
					for ( let j = 0; j < 9; j += 3 ) for ( let c = 0; c < 3; c ++ ) T[ j + c ] = e[ c ] * A.t[ q + j ] + e[ c + 4 ] * A.t[ q + j + 1 ] + e[ c + 8 ] * A.t[ q + j + 2 ] + e[ c + 12 ];
					const x0 = Math.min( T[ 0 ], T[ 3 ], T[ 6 ] ), x1 = Math.max( T[ 0 ], T[ 3 ], T[ 6 ] ), y0 = Math.min( T[ 1 ], T[ 4 ], T[ 7 ] ), y1 = Math.max( T[ 1 ], T[ 4 ], T[ 7 ] ), z0 = Math.min( T[ 2 ], T[ 5 ], T[ 8 ] ), z1 = Math.max( T[ 2 ], T[ 5 ], T[ 8 ] );
					for ( let b = m.s; b < m.e; b ++ ) {

						const id = B.bvh.id[ b ], w = id * 6, tb = B.bvh.tb;
						if ( tb[ w ] > x1 || tb[ w + 3 ] < x0 || tb[ w + 1 ] > y1 || tb[ w + 4 ] < y0 || tb[ w + 2 ] > z1 || tb[ w + 5 ] < z0 ) continue;
						const g = id * 4, pl = B.bvh.pl, nx = pl[ g ], ny = pl[ g + 1 ], nz = pl[ g + 2 ], nd = pl[ g + 3 ];
						const d0 = nx * T[ 0 ] + ny * T[ 1 ] + nz * T[ 2 ] + nd, d1 = nx * T[ 3 ] + ny * T[ 4 ] + nz * T[ 5 ] + nd, d2 = nx * T[ 6 ] + ny * T[ 7 ] + nz * T[ 8 ] + nd;
						if ( ( d0 > 0 && d1 > 0 && d2 > 0 ) || ( d0 < 0 && d1 < 0 && d2 < 0 ) ) continue; // all on one side of the other's plane
						const h = edgeHit( T, 0, B.t, id * 9 ) ?? edgeHit( B.t, id * 9, T, 0 );
						if ( ! h ) continue;
						fn( h, q / 9, id );

					}

				}

			} );

		};

		poses.forEach( ( f, pi ) => {

			const back = B.D[ pi ].clone().invert().multiply( A.D[ pi ] ).invert();
			scan( pi, null, ( h, ta, tb ) => {

				const pb = [ h[ 0 ], h[ 1 ], h[ 2 ] ], pa = v.set( ...pb ).applyMatrix4( back ).toArray();
				for ( const [ set, p ] of [ [ inA, pa ], [ inB, pb ] ] ) { const c = cell( ...p ); ( set.get( c ) ?? set.set( c, new Set() ).get( c ) ).add( pi ); }
				found.push( { pi, pa, pb, na: nameAt( A, ta ), nb: nameAt( B, tb ), w: v.set( ...pb ).applyMatrix4( B.D[ pi ] ).toArray() } );

			} );

		} );
		if ( window.verbose ) console.log( `${x} x ${y}: ${found.length} contacts, ${Math.round( performance.now() - t0 )} ms` );
		const need = N * 0.5, bad = {};
		for ( const h of found ) {

			if ( near( inA, ...h.pa ) >= need || near( inB, ...h.pb ) >= need ) continue;
			const b = bad[ `${h.na} x ${h.nb}` ] ??= { n: 0, poses: new Set(), box: new THREE.Box3(), size: 0, per: {} };
			b.n ++;
			b.poses.add( h.pi );
			( b.per[ h.pi ] ??= new THREE.Box3() ).expandByPoint( v.set( ...h.w ) );

		}

		for ( const [ name, b ] of Object.entries( bad ) ) {

			const worst = Object.entries( b.per ).map( ( [ p, bx ] ) => ( { p, s: bx.getSize( new THREE.Vector3() ).toArray().map( ( q ) => Math.round( q * 1000 ) ), c: bx.getCenter( new THREE.Vector3() ).toArray().map( ( q ) => + q.toFixed( 3 ) ) } ) ).sort( ( p, q ) => Math.max( ...q.s ) - Math.max( ...p.s ) )[ 0 ];
			// depth: the shortest straight move of the part that ends the contact at this place
			const [ na, nb ] = name.split( ' x ' ), c = new THREE.Vector3( ...worst.c ), r = Math.max( 0.04, Math.hypot( ...worst.s ) / 2000 + 0.03 );
			let depth = null;
			for ( const d of [ 0.5, 1, 2, 3, 4, 6, 8, 10, 15, 20, 30 ] ) {

				for ( let k = 0; k < 6 && depth === null; k ++ ) {

					let touch = false;
					scan( worst.p, v.set( 0, 0, 0 ).setComponent( k % 3, ( k < 3 ? d : - d ) / 1000 ).clone(), ( h, ta, tb ) => { touch ||= nameAt( A, ta ) === na && nameAt( B, tb ) === nb && v.set( h[ 0 ], h[ 1 ], h[ 2 ] ).applyMatrix4( B.D[ worst.p ] ).distanceTo( c ) < r; } );
					if ( ! touch ) depth = d;

				}

				if ( depth !== null ) break;

			}

			out.hits.push( { depth_mm: depth, pair: `${A.still ? 'still' : 'moving'} ${name.replace( ' x ', ` x ${B.still ? 'still' : 'moving'} ` )}`, n: b.n, poses: [ ...b.poses ].map( ( p ) => + poses[ p ].toFixed( 2 ) ), size_mm: worst.s, at: worst.c } );

		}

	}

	return out;

};

/** Exact swept boxes (24 poses, every vertex) of all pieces against each other. */
window.neighbours = () => {

	const boxes = [];
	for ( const k of eq.kinds ) {

		const local = new THREE.Box3(), a = k.slots[ 0 ].anim; // slots turn in right angles, so the box of the template carried to the slot stays exact (a few skewed ones get a slightly larger box)
		for ( let j = 0; j < ( a ? 24 : 1 ); j ++ ) {

			if ( a ) k.pose( a.kind === 'loop' ? animValue( { ...a, phase: 0, rate: 1 }, j / 24 ) : a.lo + ( a.hi - a.lo ) * j / 23 );
			k.root.traverse( ( o ) => {

				if ( ! o.isMesh || ! o.visible ) return;
				const p = o.geometry.attributes.position;
				for ( let q = 0; q < ( o.isInstancedMesh ? o.count : 1 ); q ++ ) {

					if ( o.isInstancedMesh ) o.getMatrixAt( q, I ), I.premultiply( o.matrixWorld ); else I.copy( o.matrixWorld );
					for ( let i = 0; i < p.count; i ++ ) local.expandByPoint( v.fromBufferAttribute( p, i ).applyMatrix4( I ) );

				}

			} );

		}

		k.slots.forEach( ( s, i ) => boxes.push( { id: s.id, plinth: s.plinth, box: local.clone().applyMatrix4( k.mats[ i ] ) } ) );

	}

	const hits = [];
	for ( let i = 0; i < boxes.length; i ++ ) for ( let j = i + 1; j < boxes.length; j ++ ) {

		if ( boxes[ i ].id.split( '/' )[ 0 ] === boxes[ j ].id.split( '/' )[ 0 ] ) continue; // plates on their own host
		const b = boxes[ i ].box.clone().intersect( boxes[ j ].box );
		if ( b.isEmpty() ) continue;
		const s = b.getSize( new THREE.Vector3() ).toArray();
		if ( Math.min( ...s ) > 0.001 ) hits.push( `${boxes[ i ].id} ~ ${boxes[ j ].id} by ${s.map( ( q ) => Math.round( q * 1000 ) ).join( ' x ' )} mm` );

	}

	return { pieces: boxes.length, hits };

};

document.documentElement.dataset.ready = '1';
