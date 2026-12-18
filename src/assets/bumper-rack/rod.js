// Bent round rod / tube along a polyline with filleted corners (TubeGeometry along an arc-length
// polyline). Shared by the storage assets (bumper-rack, kettlebell-rack, landmine).
//
// rodGeometry( points, { radius, bend, radial, step, caps } ) -> indexed BufferGeometry
//   points  THREE.Vector3[] corner points of the centre line
//   bend    fillet radius at every interior corner (m)
//   caps    'round' (hemispheres) | 'flat' | 'none' at both ends
import * as THREE from 'three';
import { mergeAll } from '../../geometry/hardware.js';

/** Polyline curve, arc-length parametrised. */
export class PolyCurve extends THREE.Curve {

	constructor( pts ) {

		super();
		this.pts = pts;
		this.cum = [ 0 ];
		for ( let i = 1; i < pts.length; i ++ ) this.cum.push( this.cum[ i - 1 ] + pts[ i ].distanceTo( pts[ i - 1 ] ) );
		this.len = this.cum[ this.cum.length - 1 ];

	}

	getPoint( t, out = new THREE.Vector3() ) {

		const s = THREE.MathUtils.clamp( t, 0, 1 ) * this.len;
		let lo = 0, hi = this.cum.length - 1;
		while ( hi - lo > 1 ) {

			const m = ( lo + hi ) >> 1;
			if ( this.cum[ m ] <= s ) lo = m; else hi = m;

		}

		const f = ( s - this.cum[ lo ] ) / Math.max( 1e-12, this.cum[ hi ] - this.cum[ lo ] );
		return out.copy( this.pts[ lo ] ).lerp( this.pts[ hi ], f );

	}

}

/** Dense centre line: straight runs sampled every `step`, corners replaced by circular arcs of radius `bend`. */
export function filletPath( points, bend, step = 0.004 ) {

	const out = [ points[ 0 ].clone() ];
	const push = ( p ) => {

		const q = out[ out.length - 1 ];
		const d = q.distanceTo( p );
		const n = Math.max( 1, Math.ceil( d / step ) );
		for ( let i = 1; i <= n; i ++ ) out.push( q.clone().lerp( p, i / n ) );

	};
	for ( let i = 1; i < points.length - 1; i ++ ) {

		const p = points[ i ];
		const a = points[ i - 1 ].clone().sub( p ).normalize(), b = points[ i + 1 ].clone().sub( p ).normalize();
		const ang = Math.acos( THREE.MathUtils.clamp( a.dot( b ), - 1, 1 ) );
		if ( ang > Math.PI - 1e-4 || bend <= 0 ) {

			push( p );
			continue;

		}

		const t = Math.min( bend / Math.tan( ang / 2 ), 0.49 * p.distanceTo( points[ i - 1 ] ), 0.49 * p.distanceTo( points[ i + 1 ] ) );
		const r = t * Math.tan( ang / 2 );
		const p1 = p.clone().addScaledVector( a, t ), p2 = p.clone().addScaledVector( b, t );
		const c = p.clone().addScaledVector( a.clone().add( b ).normalize(), r / Math.sin( ang / 2 ) );
		push( p1 );
		const u = p1.clone().sub( c ), w = p2.clone().sub( c );
		const sweep = Math.acos( THREE.MathUtils.clamp( u.clone().normalize().dot( w.clone().normalize() ), - 1, 1 ) );
		const n = Math.max( 3, Math.ceil( ( r * sweep ) / ( step * 0.6 ) ) );
		const axis = u.clone().cross( w ).normalize();
		for ( let k = 1; k <= n; k ++ ) out.push( c.clone().add( u.clone().applyAxisAngle( axis, ( sweep * k ) / n ) ) );

	}

	push( points[ points.length - 1 ] );
	return out;

}

export function rodGeometry( points, o = {} ) {

	const r = o.radius ?? 0.008, radial = o.radial ?? 12;
	const pts = filletPath( points, o.bend ?? 3 * r, o.step ?? Math.max( 0.003, r * 0.6 ) );
	const tube = new THREE.TubeGeometry( new PolyCurve( pts ), pts.length - 1, r, radial, false );
	const caps = o.caps ?? 'round';
	if ( caps === 'none' ) return tube;
	const ends = [ [ pts[ 0 ], pts[ 0 ].clone().sub( pts[ 1 ] ) ], [ pts[ pts.length - 1 ], pts[ pts.length - 1 ].clone().sub( pts[ pts.length - 2 ] ) ] ];
	const extra = ends.map( ( [ p, d ] ) => {

		const g = caps === 'round'
			? new THREE.SphereGeometry( r, radial, Math.max( 3, radial >> 1 ), 0, Math.PI * 2, 0, Math.PI / 2 )
			: new THREE.CircleGeometry( r, radial ).rotateX( - Math.PI / 2 );
		g.applyQuaternion( new THREE.Quaternion().setFromUnitVectors( new THREE.Vector3( 0, 1, 0 ), d.normalize() ) );
		g.translate( p.x, p.y, p.z );
		return g.index ? g : g.setIndex( [ ...Array( g.attributes.position.count ).keys() ] );

	} );
	return mergeAll( [ tube, ...extra ], 'rod' );

}
