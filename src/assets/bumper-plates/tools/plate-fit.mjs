// Plate-stack fit checks for ANY plate family loaded through src/assets/_shared/plate-loading.js
// (iron, bumper, change plates) and for collars. Used by tools/check-fit.mjs (plates / bells block). Node only,
// loaded through Vite's SSR loader. The tests are family-generic (each plate's envelope comes from its family):
//   axis     each plate centred on the mount axis (instance centres vs the pivot axis)
//   contact  first plate's inner face on the stop face (host material within 0.5 mm, none inside)
//   overlap  no host triangle enters any plate (or collar) envelope by more than 0.5 mm
//   stack    plates flush (offset_i = offset_{i-1} + T_{i-1} + gap), within the usable length
//   floor    every plate clears the floor (y >= -0.5 mm)
//   collar   on the axis, inner face on the last plate (or the stop face), inside the sleeve tip
import * as THREE from 'three';
import * as PL from '../../_shared/plate-loading.js';
import { plateEnvelope } from '../../iron-plates/sizes.js';

export const TOL = 0.0005;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
export const mm = ( v ) => `${( v * 1000 ).toFixed( 2 )} mm`;

/** World triangles of every mesh under `obj` outside plate stacks (and outside `skip`). */
export function hostTriangles( obj, skip = () => false ) {

	obj.updateMatrixWorld( true );
	const tris = [];
	const a = V(), b = V(), c = V(), m = new THREE.Matrix4(), mi = new THREE.Matrix4();
	obj.traverse( ( o ) => {

		if ( ! o.isMesh || ! o.geometry?.attributes?.position || skip( o ) ) return;
		for ( let p = o.parent; p; p = p.parent ) if ( p.userData?.plateMount ) return;
		const P = o.geometry.attributes.position, idx = o.geometry.index?.array;
		const n = idx ? idx.length : P.count;
		const count = o.isInstancedMesh ? o.count : 1;
		for ( let k = 0; k < count; k ++ ) {

			if ( o.isInstancedMesh ) {

				o.getMatrixAt( k, mi );
				m.multiplyMatrices( o.matrixWorld, mi );

			} else m.copy( o.matrixWorld );
			for ( let i = 0; i < n; i += 3 ) {

				a.fromBufferAttribute( P, idx ? idx[ i ] : i ).applyMatrix4( m );
				b.fromBufferAttribute( P, idx ? idx[ i + 1 ] : i + 1 ).applyMatrix4( m );
				c.fromBufferAttribute( P, idx ? idx[ i + 2 ] : i + 2 ).applyMatrix4( m );
				tris.push( { p: [ a.clone(), b.clone(), c.clone() ], mesh: o.name } );

			}

		}

	} );
	return tris;

}

export const frameOf = ( pivot ) => {

	pivot.updateMatrixWorld( true );
	return { O: V().setFromMatrixPosition( pivot.matrixWorld ), A: V( 0, 0, 1 ).transformDirection( pivot.matrixWorld ).normalize() };

};

const radial = ( p, F ) => {

	const q = p.clone().sub( F.O );
	const a = q.dot( F.A );
	return { a, r: q.addScaledVector( F.A, - a ).length() };

};

function clipSlab( poly, F, a0, a1 ) {

	const clip = ( pts, keep, lim ) => {

		const out = [];
		for ( let i = 0; i < pts.length; i ++ ) {

			const p = pts[ i ], q = pts[ ( i + 1 ) % pts.length ];
			const ap = p.clone().sub( F.O ).dot( F.A ), aq = q.clone().sub( F.O ).dot( F.A );
			const kp = keep( ap ), kq = keep( aq );
			if ( kp ) out.push( p );
			if ( kp !== kq ) out.push( p.clone().lerp( q, ( lim - ap ) / ( aq - ap ) ) );

		}

		return out;

	};

	let r = clip( poly, ( a ) => a >= a0, a0 );
	if ( r.length ) r = clip( r, ( a ) => a <= a1, a1 );
	return r;

}

function distRange( poly, F ) {

	let dmax = 0, dmin = Infinity;
	const perp = ( p ) => {

		const q = p.clone().sub( F.O );
		return q.addScaledVector( F.A, - q.dot( F.A ) );

	};

	for ( const p of poly ) dmax = Math.max( dmax, perp( p ).length() );
	for ( let i = 0; i < poly.length; i ++ ) {

		const u = perp( poly[ i ] ), v = perp( poly[ ( i + 1 ) % poly.length ] ).sub( u );
		const vv = v.lengthSq();
		const t = vv > 1e-20 ? Math.min( 1, Math.max( 0, - u.dot( v ) / vv ) ) : 0;
		dmin = Math.min( dmin, u.addScaledVector( v, t ).length() );

	}

	if ( poly.length >= 3 ) {

		const n = poly[ 1 ].clone().sub( poly[ 0 ] ).cross( poly[ 2 ].clone().sub( poly[ 0 ] ) );
		const dn = n.dot( F.A );
		if ( Math.abs( dn ) > 1e-12 ) {

			const t = n.dot( poly[ 0 ].clone().sub( F.O ) ) / dn;
			const X = F.O.clone().addScaledVector( F.A, t );
			let inside = true;
			for ( let i = 0; i < poly.length && inside; i ++ ) {

				const e = poly[ ( i + 1 ) % poly.length ].clone().sub( poly[ i ] );
				if ( e.cross( X.clone().sub( poly[ i ] ) ).dot( n ) < - 1e-12 ) inside = false;

			}

			if ( inside ) dmin = 0;

		}

	}

	return [ dmin, dmax ];

}

/** Does a triangle enter the annular band { a0 <= a <= a1, rIn <= r <= rOut }? */
export function hits( tri, F, a0, a1, rIn, rOut ) {

	if ( a1 <= a0 || rOut <= rIn ) return false;
	const poly = clipSlab( tri, F, a0, a1 );
	if ( poly.length < 1 ) return false;
	const [ dmin, dmax ] = distRange( poly, F );
	return dmin <= rOut && dmax >= rIn;

}

/** Envelope bands of one loaded plate [ zHalf, rIn, rOut ] from its family (iron fallback). */
export function envelopeOf( spec ) {

	const fam = PL.plateFamilyOf( spec.material );
	return fam.envelope ? fam.envelope( spec ) : plateEnvelope( spec );

}

/** Solid bands of a stack in its pivot frame: { a0, a1, r0, r1, outer, inner, what }. */
export function stackBands( stack ) {

	const out = [];
	for ( const p of stack.plates ) {

		const c = p.offset + p.spec.T / 2;
		const env = envelopeOf( p.spec );
		env.forEach( ( [ zh, r0, r1 ], i ) => out.push( { a0: c - zh, a1: c + zh, r0, r1, outer: i === env.length - 1, inner: i === 0, what: `${p.spec.weight}${p.spec.units} ${p.spec.material}@${mm( p.offset )}` } ) );

	}

	const col = stack.collar;
	if ( col ) for ( const [ a0, a1, r0, r1 ] of col.spec.bands ) out.push( { a0: col.offset + a0, a1: col.offset + a1, r0, r1, outer: true, inner: true, what: `collar ${col.spec.type}` } );
	return out;

}

/** Worst host-triangle intrusion into a stack's solids (depth 0 = none above TOL). */
export function stackOverlap( stack, tris ) {

	const F = frameOf( stack.pivot );
	const bands = stackBands( stack );
	if ( ! bands.length ) return { depth: 0 };
	const aMax = Math.max( ...bands.map( ( b ) => b.a1 ) ), Rmax = Math.max( ...bands.map( ( b ) => b.r1 ) );
	let worst = { depth: 0, mesh: null, what: null };
	for ( const t of tris ) {

		const ar = t.p.map( ( p ) => radial( p, F ) );
		if ( ar.every( ( x ) => x.a < - 0.001 ) || ar.every( ( x ) => x.a > aMax + 0.001 ) ) continue;
		const edge = Math.max( t.p[ 0 ].distanceTo( t.p[ 1 ] ), t.p[ 1 ].distanceTo( t.p[ 2 ] ), t.p[ 2 ].distanceTo( t.p[ 0 ] ) );
		if ( Math.min( ...ar.map( ( x ) => x.r ) ) - edge > Rmax ) continue;
		for ( const b of bands ) {

			const test = ( tol ) => hits( t.p, F, b.a0 + tol, b.a1 - tol, b.r0 + ( b.inner ? tol : 0 ), b.r1 - ( b.outer ? tol : 0 ) );
			if ( ! test( TOL ) ) continue;
			let lo = TOL, hi = 0.05;
			for ( let k = 0; k < 18; k ++ ) {

				const mid = ( lo + hi ) / 2;
				if ( test( mid ) ) lo = mid; else hi = mid;

			}

			if ( lo > worst.depth ) worst = { depth: lo, mesh: t.mesh, what: b.what };

		}

	}

	return worst;

}

/** Gap between the first plate's inner face and the host's stop face (Infinity = nothing near). */
export function contactGap( stack, tris ) {

	const F = frameOf( stack.pivot );
	const p = stack.plates[ 0 ];
	const rIn = p.spec.rb + 0.0002, rOut = p.spec.R - ( p.spec.co ?? 0.003 );
	const near = tris.filter( ( t ) => hits( t.p, F, - 0.02, 0.002, rIn, rOut ) );
	const any = ( g ) => near.some( ( t ) => hits( t.p, F, - g, 1e-6, rIn, rOut ) );
	if ( ! any( 0.02 ) ) return Infinity;
	let lo = 0, hi = 0.02;
	for ( let k = 0; k < 24; k ++ ) {

		const mid = ( lo + hi ) / 2;
		if ( any( mid ) ) hi = mid; else lo = mid;

	}

	return hi;

}

/** Lowest world point of every plate rim in a stack. */
export function stackLowest( stack ) {

	const F = frameOf( stack.pivot );
	let low = Infinity;
	for ( const p of stack.plates ) for ( const da of [ 0, p.spec.T ] ) {

		const c = F.O.clone().addScaledVector( F.A, p.offset + da );
		low = Math.min( low, c.y - p.spec.R * Math.sqrt( Math.max( 0, 1 - F.A.y * F.A.y ) ) );

	}

	return low;

}

/** Instance centres of the stack group vs the pivot axis: max radial offset (m). */
export function axisError( stack ) {

	const F = frameOf( stack.pivot );
	stack.group.updateMatrixWorld( true );
	let err = 0;
	const m = new THREE.Matrix4(), c = V();
	stack.group.traverse( ( x ) => {

		if ( ! x.isInstancedMesh ) return;
		for ( let k = 0; k < x.count; k ++ ) {

			x.getMatrixAt( k, m );
			c.setFromMatrixPosition( m.premultiply( x.matrixWorld ) );
			err = Math.max( err, radial( c, F ).r );

		}

	} );
	return err;

}

/**
 * Check every stack on a host. Returns { ok, lines: [ { ok, msg } ] }.
 * @param {string} label
 * @param {THREE.Object3D} host
 * @param {object} [o] obstacles (root whose triangles count, default host), floor (true), contact (true)
 */
export function checkStacks( label, host, o = {} ) {

	const lines = [];
	const say = ( ok, msg ) => lines.push( { ok, msg: `${label}: ${msg}` } );
	const tris = hostTriangles( o.obstacles ?? host );
	const stacks = PL.stacksOf( host );
	if ( ! stacks.length ) say( false, 'no plate stacks loaded' );
	for ( const s of stacks ) {

		const n = s.mount.name;
		if ( s.plates.length ) {

			const ax = axisError( s );
			say( ax < 1e-6, `${n} plates on the axis (max ${( ax * 1e6 ).toFixed( 2 )} um)` );
			if ( o.contact !== false ) {

				const g = contactGap( s, tris );
				say( Number.isFinite( g ) && g <= TOL, `${n} first plate on the stop face, gap ${Number.isFinite( g ) ? mm( g ) : 'none'}` );

			}

			let flush = true;
			s.plates.forEach( ( p, i ) => {

				if ( i && Math.abs( p.offset - ( s.plates[ i - 1 ].offset + s.plates[ i - 1 ].spec.T ) ) > 1e-6 ) flush = false;

			} );
			say( flush && s.used <= s.mount.length + 1e-6, `${n} stack flush, ${s.plates.length} plates ${mm( s.used )} of ${mm( s.mount.length )}` );
			if ( o.floor !== false ) {

				const low = stackLowest( s );
				say( low >= - TOL, `${n} clears the floor (lowest ${mm( low )})` );

			}

		}

		if ( s.collar ) {

			const c = s.collar;
			const want = s.used;
			say( Math.abs( c.offset - want ) < 1e-6 && c.offset + c.spec.width <= s.mount.length + 1e-6,
				`${n} collar ${c.spec.type} on the sleeve outside the last plate (inner face ${mm( c.offset )}, outer ${mm( c.offset + c.spec.width )} of ${mm( s.mount.length )})` );
			say( c.spec.bore >= ( s.mount.sleeveDiameter ?? 0.05 ) - 1e-6 && c.spec.bore - ( s.mount.sleeveDiameter ?? 0.05 ) < 0.003, `${n} collar bore ${mm( c.spec.bore )} clamps the ${mm( s.mount.sleeveDiameter )} sleeve` );

		}

		const ov = stackOverlap( s, tris );
		say( ov.depth <= TOL, `${n} no host overlap${ov.depth > TOL ? ` (${ov.mesh} ${mm( ov.depth )} into ${ov.what})` : ''}` );

	}

	return { ok: lines.every( ( l ) => l.ok ), lines };

}
