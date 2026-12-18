import { createSurfaceMaterial } from './surface.js';

/**
 * UHMW polyethylene (J-cup liners, spotter-arm strips): waxy, semi-matte plastic
 * with faint machining lines.
 * @param {object} [p]
 * @param {THREE.ColorRepresentation} [p.color=0x141414] black is typical; 0xf2f0ea for natural white
 * @param {number} [p.roughness=0.5]
 * @param {number[]} [p.lineDir=[0,1,0]] object-space direction the tool marks run across
 * @param {number} [p.seed=0]
 */
export function createUHMWMaterial( p = {} ) {

	const roughness = p.roughness ?? 0.5;
	return createSurfaceMaterial( {
		name: 'uhmw',
		type: 'physical',
		seed: p.seed,
		base: { color: p.color ?? 0x141414, roughness, metalness: 0, sheen: 0.4, sheenRoughness: 0.6, sheenColor: 0x444444, specularIntensity: 0.8 },
		fallbackBase: { sheen: 0 },
		features: {
			lines: { dir: p.lineDir ?? [ 0, 1, 0 ], spacing: 0.0006, strength: 0.012 },
			roughVar: { amount: 0.06, scale: 10 },
			micro: { scale: 500, strength: 0.012, roughBoost: 0.02 },
		},
	} );

}
