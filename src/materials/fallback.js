// Swap between custom-shader materials and their plain MeshStandard/Physical twins.
// The fallback is what survives glTF/GLB export (custom GLSL does not).
import { getFallback, isCustomMaterial } from '../shaders/inject.js';

const swapToFallback = ( m ) => ( isCustomMaterial( m ) ? getFallback( m ) : m );

/** Toggle every mesh under root between custom and fallback materials (reversible). */
export function setFallbackMode( root, enabled ) {

	root.traverse( ( o ) => {

		if ( ! o.isMesh ) return;
		if ( enabled ) {

			if ( ! o.__gymCustomMaterial ) o.__gymCustomMaterial = o.material;
			const m = o.__gymCustomMaterial;
			o.material = Array.isArray( m ) ? m.map( swapToFallback ) : swapToFallback( m );

		} else if ( o.__gymCustomMaterial ) {

			o.material = o.__gymCustomMaterial;
			delete o.__gymCustomMaterial;

		}

	} );

}

/** Deep clone of root with fallback materials only - hand this to GLTFExporter. */
export function cloneForExport( root ) {

	const copy = root.clone( true );
	copy.traverse( ( o ) => {

		if ( ! o.isMesh ) return;
		const m = o.material;
		o.material = Array.isArray( m ) ? m.map( swapToFallback ) : swapToFallback( m );

	} );
	return copy;

}

export { getFallback, isCustomMaterial };
