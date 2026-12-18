import { createSurfaceMaterial } from './surface.js';

/**
 * Black rubber (bumper plates, feet, floor mats): rough dielectric with fine
 * grain micro-normal and optional EPDM flecks.
 * @param {object} [p]
 * @param {THREE.ColorRepresentation} [p.color=0x161718]
 * @param {number} [p.roughness=0.82]
 * @param {number} [p.flecks=0]          0..1 fraction of fleck cells (0 = none)
 * @param {THREE.ColorRepresentation} [p.fleckColor=0x6a6d70]
 * @param {number} [p.seed=0]
 */
export function createRubberMaterial( p = {} ) {

	const roughness = p.roughness ?? 0.82;
	const features = {
		micro: { scale: 900, strength: 0.06, roughBoost: 0.04 },
		roughVar: { amount: 0.06, scale: 7 },
		tintVar: { amount: 0.08, scale: 5 },
	};
	if ( p.flecks ) features.flecks = { scale: 260, density: p.flecks, size: 0.3, color: p.fleckColor ?? 0x6a6d70 };
	return createSurfaceMaterial( {
		name: 'rubber',
		seed: p.seed,
		base: { color: p.color ?? 0x161718, roughness, metalness: 0 },
		fallbackBase: { roughness: Math.min( 1, roughness + 0.04 ) },
		features,
	} );

}
