// Anti-slip grip surface for spotter platforms, step plates and deck tops.
//
// API
//   createGripTapeMaterial( {
//     color    = 0x6e7072   base colour (sRGB); the grey needle-punch/grit deck on gym platforms
//     grit     = 1          grit/fibre normal strength multiplier (0 = flat)
//     gritScale= 1600       grit grains per metre (~0.6 mm)
//     speckle  = 0.55       0..1 density of light/dark speckle grains (mixed-fibre / mineral look)
//     fuzz     = 0.6        0..1 soft fibrous sheen at grazing angles (0 = hard mineral grit)
//     wear     = 0.2        0..1 low-frequency scuffed/flattened patches (smoother, lighter)
//     seed     = 0
//   } ) -> THREE.MeshPhysicalMaterial (custom GLSL); getFallback() gives the plain twin.
//
// Patterns are object-space metres (planar or curved surfaces both work).
import * as THREE from 'three';
import { createSurfaceMaterial } from './surface.js';

/**
 * Grey grip surface: very rough dielectric, dense grit micro-normal, mixed light/dark
 * speckle grains, a soft fibrous sheen and scuffed patches.
 * @param {object} [p] see the API block at the top of this file
 */
export function createGripTapeMaterial( p = {} ) {

	const color = new THREE.Color( p.color ?? 0x6e7072 );
	const fuzz = THREE.MathUtils.clamp( p.fuzz ?? 0.6, 0, 1 );
	const speckle = THREE.MathUtils.clamp( p.speckle ?? 0.55, 0, 1 );
	const light = color.clone().lerp( new THREE.Color( 0xd8d8d6 ), 0.55 );
	const features = {
		micro: { scale: p.gritScale ?? 1600, strength: 0.16 * ( p.grit ?? 1 ), roughBoost: 0.02 },
		roughVar: { amount: 0.05 + 0.08 * ( p.wear ?? 0.2 ), scale: 6 },
		tintVar: { amount: 0.06 + 0.12 * ( p.wear ?? 0.2 ), scale: 4.5 },
	};
	if ( speckle > 0 ) features.flecks = { scale: 900, density: 0.5 * speckle, size: 0.38, color: light };
	return createSurfaceMaterial( {
		name: 'grip-tape',
		type: 'physical',
		seed: p.seed,
		base: {
			color,
			roughness: 0.9,
			metalness: 0,
			sheen: fuzz,
			sheenRoughness: 0.75,
			sheenColor: color.clone().lerp( new THREE.Color( 0xffffff ), 0.4 ),
			specularIntensity: 0.6,
		},
		fallbackBase: { roughness: 0.94 },
		features,
	} );

}
