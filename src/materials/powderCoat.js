import * as THREE from 'three';
import { createSurfaceMaterial } from './surface.js';

/**
 * Powder-coated steel: satin dielectric with a fine orange-peel micro-normal
 * (only visible inside highlights), a light satin clearcoat,
 * low-frequency roughness variation and subtle curvature-driven edge wear.
 * @param {object} [p]
 * @param {THREE.ColorRepresentation} [p.color=0x1b1c1e] coat colour (sRGB hex). Black coats are
 *   lifted to a real-world floor (albedo ~0.012 linear, sRGB ~0x1c): real satin-black powder
 *   coat is about that dark; the clearcoat sheen and rim light carry its form.
 * @param {number} [p.roughness=0.4]    satin ~0.35-0.5, gloss ~0.2, matte ~0.7
 * @param {number} [p.peel=1]           orange-peel strength multiplier (0 = none)
 * @param {number} [p.peelScale=1300]   peel cells per metre (~0.8 mm bumps)
 * @param {number} [p.wear=0.2]         0..1 edge-wear amount
 * @param {number} [p.sheen=0.32]       satin clearcoat lobe (0 = single-layer): the soft
 *   highlight on edges and the sheen on flats that make dark coats read
 * @param {number} [p.clearcoatRoughness] default 0.65 x roughness (~0.26)
 * @param {number} [p.blackFloor=0.012] minimum linear luminance of the coat colour (0 = off)
 * @param {number} [p.seed=0]
 */
export function createPowderCoatMaterial( p = {} ) {

	const roughness = p.roughness ?? 0.4;
	const sheen = p.sheen ?? 0.32;
	// black floor: lift near-black coats to albedo ~0.022 linear (keeps hue)
	const color = new THREE.Color( p.color ?? 0x1b1c1e );
	const lum = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
	const floor = p.blackFloor ?? 0.012;
	if ( lum < floor && lum > 0 ) color.multiplyScalar( floor / lum );
	else if ( lum === 0 && floor > 0 ) color.setScalar( floor );
	return createSurfaceMaterial( {
		name: 'powder-coat',
		type: 'physical',
		seed: p.seed,
		base: {
			color,
			roughness,
			metalness: 0,
			clearcoat: sheen,
			clearcoatRoughness: p.clearcoatRoughness ?? Math.min( 1, roughness * 0.65 ),
		},
		fallbackBase: { roughness: Math.min( 1, roughness + 0.03 ) },
		features: {
			micro: { scale: p.peelScale ?? 1300, strength: 0.0055 * ( p.peel ?? 1 ), roughBoost: 0.03 },
			roughVar: { amount: 0.06, scale: 4 },
			tintVar: { amount: 0.02, scale: 3 },
			wear: { amount: p.wear ?? 0.2, color: 0x8a8d90, roughness: 0.3, metalness: 1.0, curvature: [ 50, 160 ], scale: 70 },
		},
	} );

}
