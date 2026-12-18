import { createSurfaceMaterial } from './surface.js';

/**
 * Wet-painted (enamel) steel: smoother and glossier than powder coat, faint
 * brush/flow waviness, chips at edges reveal darker primer/steel.
 * @param {object} [p]
 * @param {THREE.ColorRepresentation} [p.color=0xc8102e]
 * @param {number} [p.roughness=0.26]
 * @param {number} [p.wear=0.25]
 * @param {THREE.ColorRepresentation} [p.chipColor=0x3a3c3f] primer / steel under chips
 * @param {number} [p.seed=0]
 */
export function createPaintedSteelMaterial( p = {} ) {

	const roughness = p.roughness ?? 0.26;
	return createSurfaceMaterial( {
		name: 'painted-steel',
		type: 'physical',
		seed: p.seed,
		base: { color: p.color ?? 0xc8102e, roughness, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.12 },
		fallbackBase: { roughness: roughness + 0.02 },
		features: {
			micro: { scale: 45, strength: 0.004, roughBoost: 0.0 },
			roughVar: { amount: 0.07, scale: 8 },
			tintVar: { amount: 0.03, scale: 2.5 },
			wear: { amount: p.wear ?? 0.25, color: p.chipColor ?? 0x3a3c3f, roughness: 0.55, metalness: 0.4, curvature: [ 45, 150 ], scale: 110 },
		},
	} );

}
