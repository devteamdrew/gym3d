// Rectangular structural tube swept along a path: bent tubes (radiused bends)
// and straight members with mitred/angled end cuts. Outer skin only (the ends
// either butt into other parts or get a flat cap), same cross-section as
// createTubeGeometry (corner radius, corner segments), so a swept piece joins a
// straight createTubeGeometry piece seamlessly.
//
// API
//   createSweptTubeGeometry( {
//     points,              THREE.Vector3[] path (metres); use bentPath() for radiused bends
//     width  = 2in         section size along `side`
//     depth  = width       section size along side x tangent
//     radius = 2 * 11ga    outer corner radius
//     cornerSegments = 8
//     side   = (1,0,0)     section "width" axis (kept perpendicular to the path)
//     cutStart / cutEnd    { point, normal } plane the first / last ring is slid onto
//                          along the path (mitre/angled butt joints); optional
//     capStart / capEnd    false; true closes that end with a flat cap
//   } ) -> indexed BufferGeometry (position, normal, uv in metres)
//
//   bentPath( corners, radius, segments = 10 ) -> THREE.Vector3[]
//     polyline corners rounded with arcs of `radius` (a bent tube's centre line).
//   sectionRing( { origin, dir, side, width, depth, radius, plane } ) -> closed outline where a
//     tube meets a plane;  createWeldBeadGeometry( loop, { radius, ripple, pitch } ) -> weld bead
import * as THREE from 'three';

const INCH = 0.0254;

export function bentPath( corners, radius, segments = 10 ) {

	const out = [ corners[ 0 ].clone() ];
	for ( let i = 1; i < corners.length - 1; i ++ ) {

		const p = corners[ i ];
		const a = corners[ i - 1 ].clone().sub( p ).normalize();
		const b = corners[ i + 1 ].clone().sub( p ).normalize();
		const ang = Math.acos( THREE.MathUtils.clamp( a.dot( b ), - 1, 1 ) ); // interior angle
		const turn = Math.PI - ang;
		if ( turn < 1e-4 ) { out.push( p.clone() ); continue; }
		const tlen = radius / Math.tan( ang / 2 );
		const p0 = p.clone().addScaledVector( a, tlen );
		const p1 = p.clone().addScaledVector( b, tlen );
		const bis = a.clone().add( b ).normalize();
		const centre = p.clone().addScaledVector( bis, radius / Math.sin( ang / 2 ) );
		const v0 = p0.clone().sub( centre ), v1 = p1.clone().sub( centre );
		for ( let k = 0; k <= segments; k ++ ) {

			const t = k / segments;
			// slerp between v0 and v1 around the centre
			const s0 = Math.sin( ( 1 - t ) * turn ) / Math.sin( turn ), s1 = Math.sin( t * turn ) / Math.sin( turn );
			out.push( centre.clone().addScaledVector( v0, s0 ).addScaledVector( v1, s1 ) );

		}

	}

	out.push( corners[ corners.length - 1 ].clone() );
	return out;

}

export function createSweptTubeGeometry( o ) {

	const W = o.width ?? 2 * INCH;
	const D = o.depth ?? W;
	const hw = W / 2, hd = D / 2;
	const R = Math.min( o.radius ?? 2 * 0.1196 * INCH, Math.min( hw, hd ) * 0.95 );
	const seg = Math.max( 1, o.cornerSegments ?? 8 );
	const pts = o.points;
	const N = pts.length;
	const sideRef = ( o.side ? o.side.clone() : new THREE.Vector3( 1, 0, 0 ) ).normalize();

	// section loop (same as createTubeGeometry's outer loop)
	const loop = [];
	const signs = [ [ 1, 1 ], [ - 1, 1 ], [ - 1, - 1 ], [ 1, - 1 ] ];
	for ( let k = 0; k < 4; k ++ ) {

		const cx = signs[ k ][ 0 ] * ( hw - R ), cz = signs[ k ][ 1 ] * ( hd - R );
		for ( let i = 0; i <= seg; i ++ ) {

			const a = ( k + i / seg ) * Math.PI / 2;
			loop.push( { x: cx + R * Math.cos( a ), z: cz + R * Math.sin( a ), nx: Math.cos( a ), nz: Math.sin( a ) } );

		}

	}

	const M = loop.length;
	const uLoop = [ 0 ];
	for ( let i = 1; i <= M; i ++ ) uLoop.push( uLoop[ i - 1 ] + Math.hypot( loop[ i % M ].x - loop[ i - 1 ].x, loop[ i % M ].z - loop[ i - 1 ].z ) );

	// frames
	const frames = [];
	let along = 0;
	for ( let i = 0; i < N; i ++ ) {

		const t = pts[ Math.min( N - 1, i + 1 ) ].clone().sub( pts[ Math.max( 0, i - 1 ) ] ).normalize();
		const s = sideRef.clone().addScaledVector( t, - sideRef.dot( t ) ).normalize();
		const q = new THREE.Vector3().crossVectors( s, t );
		if ( i > 0 ) along += pts[ i ].distanceTo( pts[ i - 1 ] );
		frames.push( { t, s, q, along } );

	}

	const pos = [], nor = [], uv = [], idx = [];
	const ringPos = ( i, j ) => {

		const f = frames[ i ], L = loop[ j ];
		return pts[ i ].clone().addScaledVector( f.s, L.x ).addScaledVector( f.q, L.z );

	};

	const slide = ( p, t, plane ) => {

		const den = t.dot( plane.normal );
		if ( Math.abs( den ) < 1e-6 ) return p;
		const k = plane.point.clone().sub( p ).dot( plane.normal ) / den;
		return p.addScaledVector( t, k );

	};

	for ( let i = 0; i < N; i ++ ) {

		const f = frames[ i ];
		for ( let j = 0; j <= M; j ++ ) {

			const L = loop[ j % M ];
			let p = ringPos( i, j % M );
			if ( i === 0 && o.cutStart ) p = slide( p, f.t, o.cutStart );
			if ( i === N - 1 && o.cutEnd ) p = slide( p, f.t, o.cutEnd );
			const n = f.s.clone().multiplyScalar( L.nx ).addScaledVector( f.q, L.nz );
			pos.push( p.x, p.y, p.z );
			nor.push( n.x, n.y, n.z );
			uv.push( uLoop[ j ], f.along );

		}

	}

	const row = M + 1;
	for ( let i = 0; i < N - 1; i ++ ) {

		for ( let j = 0; j < M; j ++ ) {

			const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
			// (s, t, q) right-handed: walking the loop ccw about t, outward normals need (a, b, c) order flipped
			idx.push( a, c, b, b, c, d );

		}

	}

	// winding check against the analytic normal of the first quad
	{

		const P = ( k ) => new THREE.Vector3( pos[ 3 * k ], pos[ 3 * k + 1 ], pos[ 3 * k + 2 ] );
		const A = P( idx[ 0 ] ), B = P( idx[ 1 ] ), C = P( idx[ 2 ] );
		const fn = new THREE.Vector3().crossVectors( B.sub( A ), C.sub( A ) );
		const nn = new THREE.Vector3( nor[ 3 * idx[ 0 ] ], nor[ 3 * idx[ 0 ] + 1 ], nor[ 3 * idx[ 0 ] + 2 ] );
		if ( fn.dot( nn ) < 0 ) for ( let k = 0; k < idx.length; k += 3 ) { const tmp = idx[ k + 1 ]; idx[ k + 1 ] = idx[ k + 2 ]; idx[ k + 2 ] = tmp; }

	}

	// flat end caps
	const cap = ( i, outward, plane ) => {

		const base = pos.length / 3;
		const n = plane ? plane.normal.clone().normalize() : outward.clone();
		if ( n.dot( outward ) < 0 ) n.negate();
		let cx = 0, cy = 0, cz = 0;
		const ring = [];
		for ( let j = 0; j < M; j ++ ) {

			const k = i * row + j;
			ring.push( [ pos[ 3 * k ], pos[ 3 * k + 1 ], pos[ 3 * k + 2 ] ] );
			cx += pos[ 3 * k ]; cy += pos[ 3 * k + 1 ]; cz += pos[ 3 * k + 2 ];

		}

		pos.push( cx / M, cy / M, cz / M ); nor.push( n.x, n.y, n.z ); uv.push( 0, 0 );
		for ( const r of ring ) { pos.push( ...r ); nor.push( n.x, n.y, n.z ); uv.push( r[ 0 ], r[ 2 ] ); }
		const tri = [];
		for ( let j = 0; j < M; j ++ ) tri.push( base, base + 1 + j, base + 1 + ( ( j + 1 ) % M ) );
		// orient
		const A = new THREE.Vector3( ...pos.slice( 3 * tri[ 0 ], 3 * tri[ 0 ] + 3 ) );
		const B = new THREE.Vector3( ...pos.slice( 3 * tri[ 1 ], 3 * tri[ 1 ] + 3 ) );
		const C = new THREE.Vector3( ...pos.slice( 3 * tri[ 2 ], 3 * tri[ 2 ] + 3 ) );
		const fn = new THREE.Vector3().crossVectors( B.sub( A ), C.sub( A ) );
		if ( fn.dot( n ) < 0 ) for ( let k = 0; k < tri.length; k += 3 ) { const tmp = tri[ k + 1 ]; tri[ k + 1 ] = tri[ k + 2 ]; tri[ k + 2 ] = tmp; }
		idx.push( ...tri );

	};

	if ( o.capStart ) cap( 0, frames[ 0 ].t.clone().negate(), o.cutStart );
	if ( o.capEnd ) cap( N - 1, frames[ N - 1 ].t.clone(), o.cutEnd );

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	g.computeBoundingBox();
	g.computeBoundingSphere();
	return g;

}

/**
 * Outer outline of a rectangular tube section where it meets a plane (a butt or
 * mitre joint), e.g. to run a weld bead round it.
 * @param {object} o origin (point on the tube axis), dir (axis), side (width axis),
 *   width, depth, radius, cornerSegments, plane {point, normal}
 * @returns {THREE.Vector3[]} closed loop (first point not repeated)
 */
export function sectionRing( o ) {

	const W = o.width ?? 2 * INCH, D = o.depth ?? W;
	const hw = W / 2, hd = D / 2;
	const R = Math.min( o.radius ?? 2 * 0.1196 * INCH, Math.min( hw, hd ) * 0.95 );
	const seg = o.cornerSegments ?? 6;
	const t = o.dir.clone().normalize();
	const s = ( o.side ? o.side.clone() : new THREE.Vector3( 1, 0, 0 ) ).addScaledVector( t, - ( o.side ? o.side.dot( t ) : t.x ) ).normalize();
	const q = new THREE.Vector3().crossVectors( s, t );
	const out = [];
	const signs = [ [ 1, 1 ], [ - 1, 1 ], [ - 1, - 1 ], [ 1, - 1 ] ];
	for ( let k = 0; k < 4; k ++ ) {

		const cx = signs[ k ][ 0 ] * ( hw - R ), cz = signs[ k ][ 1 ] * ( hd - R );
		for ( let i = 0; i <= seg; i ++ ) {

			const a = ( k + i / seg ) * Math.PI / 2;
			const p = o.origin.clone().addScaledVector( s, cx + R * Math.cos( a ) ).addScaledVector( q, cz + R * Math.sin( a ) );
			if ( o.plane ) {

				const den = t.dot( o.plane.normal );
				if ( Math.abs( den ) > 1e-6 ) p.addScaledVector( t, o.plane.point.clone().sub( p ).dot( o.plane.normal ) / den );

			}

			out.push( p );

		}

	}

	return out;

}

/**
 * Weld bead: a rippled round cord swept along a closed loop (e.g. sectionRing()).
 * Half of it sinks into the parts it joins; the visible half reads as the fillet.
 * @param {THREE.Vector3[]} loop closed loop
 * @param {object} [o] radius (m, default 0.0032), ripple (0..1, default 0.14),
 *   pitch (ripple spacing m, default 0.0055), segments (around the cord, default 6)
 */
export function createWeldBeadGeometry( loop, o = {} ) {

	const r0 = o.radius ?? 0.0032, ripple = o.ripple ?? 0.14, pitch = o.pitch ?? 0.0055;
	const nS = o.segments ?? 6;
	// resample the loop evenly (~pitch / 3) so the ripple has somewhere to live
	const pts = [];
	for ( let i = 0; i < loop.length; i ++ ) {

		const a = loop[ i ], b = loop[ ( i + 1 ) % loop.length ];
		const n = Math.max( 1, Math.ceil( a.distanceTo( b ) / ( pitch / 3 ) ) );
		for ( let k = 0; k < n; k ++ ) pts.push( a.clone().lerp( b, k / n ) );

	}

	const N = pts.length;
	// loop plane normal (Newell) for the cord's cross-section frame
	const pn = new THREE.Vector3();
	for ( let i = 0; i < N; i ++ ) {

		const a = pts[ i ], b = pts[ ( i + 1 ) % N ];
		pn.x += ( a.y - b.y ) * ( a.z + b.z );
		pn.y += ( a.z - b.z ) * ( a.x + b.x );
		pn.z += ( a.x - b.x ) * ( a.y + b.y );

	}

	pn.normalize();
	const pos = [], nor = [], uv = [], idx = [];
	let along = 0;
	for ( let i = 0; i <= N; i ++ ) {

		const p = pts[ i % N ];
		if ( i > 0 ) along += p.distanceTo( pts[ i - 1 ] );
		const T = pts[ ( i + 1 ) % N ].clone().sub( pts[ ( i - 1 + N ) % N ] ).normalize();
		const u1 = pn.clone().addScaledVector( T, - pn.dot( T ) ).normalize();
		const u2 = new THREE.Vector3().crossVectors( T, u1 );
		const r = r0 * ( 1 + ripple * Math.sin( ( along / pitch ) * Math.PI * 2 ) );
		for ( let k = 0; k <= nS; k ++ ) {

			const ph = ( k / nS ) * Math.PI * 2;
			const n = u1.clone().multiplyScalar( Math.cos( ph ) ).addScaledVector( u2, Math.sin( ph ) );
			pos.push( p.x + n.x * r, p.y + n.y * r, p.z + n.z * r );
			nor.push( n.x, n.y, n.z );
			uv.push( along, ph * r0 );

		}

	}

	const row = nS + 1;
	for ( let i = 0; i < N; i ++ ) for ( let k = 0; k < nS; k ++ ) {

		const a = i * row + k, b = a + 1, c = a + row, d = c + 1;
		idx.push( a, c, b, b, c, d );

	}

	// orient triangles to the analytic normals
	const P = ( k ) => new THREE.Vector3( pos[ 3 * k ], pos[ 3 * k + 1 ], pos[ 3 * k + 2 ] );
	const fn = new THREE.Vector3().crossVectors( P( idx[ 1 ] ).sub( P( idx[ 0 ] ) ), P( idx[ 2 ] ).sub( P( idx[ 0 ] ) ) );
	if ( fn.dot( new THREE.Vector3( nor[ 3 * idx[ 0 ] ], nor[ 3 * idx[ 0 ] + 1 ], nor[ 3 * idx[ 0 ] + 2 ] ) ) < 0 ) {

		for ( let k = 0; k < idx.length; k += 3 ) { const tmp = idx[ k + 1 ]; idx[ k + 1 ] = idx[ k + 2 ]; idx[ k + 2 ] = tmp; }

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	return g;

}
