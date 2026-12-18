import { createSurfaceMaterial } from './surface.js';

/**
 * Gym-floor rubber tiles (procedural, object XZ plane): seams with bevelled edges,
 * per-tile tone variation, EPDM flecks and fine grain. Used by the "gym" environment.
 * @param {object} [p]
 * @param {number} [p.tileSize=1.0]  metres
 * @param {number} [p.flecks=0.3]   fraction of fleck cells
 * @param {THREE.ColorRepresentation} [p.color=0x1c1d1f]
 * @param {THREE.ColorRepresentation} [p.fleckColor=0x3e4144]
 * @param {number} [p.variation=0.05] per-tile tone variation (real rubber tiles differ ~5%)
 */
export function createGymFloorMaterial( p = {} ) {

	return createSurfaceMaterial( {
		name: 'gym-floor',
		seed: p.seed,
		base: { color: p.color ?? 0x1c1d1f, roughness: 0.82, metalness: 0 },
		features: {
			tiles: { size: p.tileSize ?? 1.0, seam: 0.0012, bevel: 0.003, variation: p.variation ?? 0.05 },
			flecks: { planar: true, scale: 520, density: p.flecks ?? 0.3, size: 0.3, color: p.fleckColor ?? 0x3e4144 },
			micro: { scale: 800, strength: 0.04, roughBoost: 0.04 },
			roughVar: { amount: 0.06, scale: 1.3 },
			tintVar: { amount: 0.035, scale: 0.8 },
		},
	} );

}
