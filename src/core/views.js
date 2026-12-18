// Named camera views, derived from an asset's world bounding box, with
// per-asset overrides/extras from meta.json "views":
//   "views": { "closeup": { "target": [x,y,z], "dir": [x,y,z], "distance": 0.6 } }
// dir = direction from target to camera (normalised for you). Any key works as a
// view name, so assets can add extra named shots (e.g. "closeup-holes").
import * as THREE from 'three';

export const STANDARD_VIEWS = [ 'front', 'side', 'three-quarter', 'top', 'closeup' ];

const DIRS = {
	front: [ 0, 0.14, 1 ],
	side: [ 1, 0.14, 0 ],
	'three-quarter': [ 0.62, 0.42, 0.9 ],
	top: [ 0, 1, 0.012 ],
	closeup: [ 0.55, 0.35, 1 ],
};

/**
 * @param {string} name
 * @param {THREE.Box3} box world bounds of the asset
 * @param {object} [meta] asset meta (views overrides)
 * @param {THREE.PerspectiveCamera} camera (fov + aspect used for framing)
 * @returns {{ position: THREE.Vector3, target: THREE.Vector3 }}
 */
export function computeView( name, box, meta, camera ) {

	const o = meta?.views?.[ name ] ?? {};
	const dir = new THREE.Vector3( ...( o.dir ?? DIRS[ name ] ?? DIRS[ 'three-quarter' ] ) ).normalize();
	const center = box.getCenter( new THREE.Vector3() );
	const size = box.getSize( new THREE.Vector3() );

	let target, distance;
	if ( o.target ) target = new THREE.Vector3( ...o.target );
	else if ( name === 'closeup' ) target = new THREE.Vector3( center.x + size.x * 0.18, box.min.y + size.y * 0.7, box.max.z - size.z * 0.15 );
	else target = center.clone();

	if ( o.distance ) distance = o.distance;
	else {

		// fit the box as seen from dir: project its 8 corners onto the view plane
		const vFov = THREE.MathUtils.degToRad( camera.fov );
		const hFov = 2 * Math.atan( Math.tan( vFov / 2 ) * camera.aspect );
		const right = new THREE.Vector3().crossVectors( new THREE.Vector3( 0, 1, 0 ), dir );
		if ( right.lengthSq() < 1e-6 ) right.set( 1, 0, 0 );
		right.normalize();
		const up = new THREE.Vector3().crossVectors( dir, right ).normalize();
		let need = 0;
		const p = new THREE.Vector3();
		for ( let i = 0; i < 8; i ++ ) {

			p.set( i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z ).sub( target );
			const depth = p.dot( dir ); // toward camera
			const x = Math.abs( p.dot( right ) ), y = Math.abs( p.dot( up ) );
			need = Math.max( need, x / Math.tan( hFov / 2 ) + depth, y / Math.tan( vFov / 2 ) + depth );

		}

		distance = need * ( o.margin ?? ( name === 'closeup' ? 0.4 : 1.12 ) );

	}

	return { position: target.clone().addScaledVector( dir, distance ), target };

}

/** Every view name an asset offers: the standard five plus any extras in meta.views. */
export function viewNames( meta ) {

	const extra = Object.keys( meta?.views ?? {} ).filter( ( k ) => ! STANDARD_VIEWS.includes( k ) );
	return [ ...STANDARD_VIEWS, ...extra ];

}
