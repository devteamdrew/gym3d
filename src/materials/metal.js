import * as THREE from 'three';
import { extendMaterial } from '../shaders/inject.js';
import { createSurfaceMaterial } from './surface.js';

/**
 * Polished chrome: near-mirror metal with faint smudge/roughness variation.
 * @param {object} [p]
 * @param {number} [p.roughness=0.06]
 * @param {number} [p.smudge=1]  roughness-variation multiplier
 * @param {number} [p.seed=0]
 */
export function createChromeMaterial( p = {} ) {

	const roughness = p.roughness ?? 0.06;
	return createSurfaceMaterial( {
		name: 'chrome',
		seed: p.seed,
		base: { color: p.color ?? 0xe4e6e8, roughness, metalness: 1 },
		features: {
			roughVar: { amount: 0.035 * ( p.smudge ?? 1 ), scale: 9 },
			micro: { scale: 140, strength: 0.004, roughBoost: 0.0 },
		},
	} );

}

/**
 * Zinc plating: bright, slightly blue-grey metal with a mottled satin finish.
 * yellow:true gives yellow-chromate (gold, faintly iridescent) zinc.
 * @param {object} [p]
 * @param {number} [p.roughness=0.28]
 * @param {boolean} [p.yellow=false]
 * @param {number} [p.seed=0]
 */
export function createZincMaterial( p = {} ) {

	const roughness = p.roughness ?? 0.28;
	const yellow = !! p.yellow;
	return createSurfaceMaterial( {
		name: yellow ? 'zinc-yellow' : 'zinc',
		type: yellow ? 'physical' : 'standard',
		seed: p.seed,
		base: yellow
			? { color: p.color ?? 0xd9c27a, roughness, metalness: 1, iridescence: 0.35, iridescenceIOR: 1.6, iridescenceThicknessMinimum: 250, iridescenceThicknessMaximum: 500 }
			: { color: p.color ?? 0xc9d0d6, roughness, metalness: 1 },
		features: {
			roughVar: { amount: 0.09, scale: 14 },
			tintVar: { amount: 0.05, scale: 18 },
			micro: { scale: 260, strength: 0.01, roughBoost: 0.02 },
		},
	} );

}

// ---------------------------------------------------------------------------
// Turned metal: lathe-finished parts of revolution (barbell sleeves, collars,
// end caps, bushings, snap rings). Object-space, no UVs.
//   - circumferential turning streaks (roughness + a faint feed-mark ripple) on
//     cylindrical faces, concentric facing rings on end faces (normal || axis)
//   - low-frequency polish smudges
// Streaks are seam-free (noise is sampled on the radial unit vector, not on an
// angle) and fade by pixel footprint before they alias.
export const TURNED_PARS = /* glsl */ `
uniform vec3 uTnAxis;
uniform vec3 uTnOrigin;
uniform vec4 uTn;     // streak freq (1/m across the marks), streak roughness, smudge roughness, smudge scale (1/m)
uniform vec2 uTnFeed; // feed-mark ripple: freq (1/m), slope
uniform vec3 uTnSeed;
`;

export const TURNED_MAIN = /* glsl */ `
{
	vec3 rel = vGymObjPos - uTnOrigin;
	float ax = dot( rel, uTnAxis );
	vec3 radv = rel - ax * uTnAxis;
	float rho = length( radv );
	vec3 rdir = radv / max( rho, 1e-6 );
	float faceW = smoothstep( 0.6, 0.9, abs( dot( normalize( vGymObjNormal ), uTnAxis ) ) );
	float u = mix( ax, rho, faceW );
	vec3 sp = vec3( u * uTn.x, 0.0, 0.0 ) + rdir * 1.6 + uTnSeed;
	float fadeS = gymDetailFade( vec3( u, 0.0, 0.0 ), uTn.x * 0.35 );
	float st = gymNoise( sp ) * 0.65 + gymNoise( sp * vec3( 2.7, 1.3, 1.3 ) + 7.1 ) * 0.35;
	roughnessFactor += uTn.y * st * fadeS;
	roughnessFactor += gymFbm( vGymObjPos * uTn.w + uTnSeed * 3.1, 3 ) * uTn.z;
	float fadeF = gymDetailFade( vec3( u, 0.0, 0.0 ), uTnFeed.x * 0.159 );
	if ( fadeF > 0.0 ) {
		float ph = u * uTnFeed.x + gymNoise( sp * vec3( 0.02, 1.0, 1.0 ) ) * 2.0;
		vec3 du = normalize( mix( uTnAxis, rdir, faceW ) );
		normal = gymPerturb( normal, du * ( cos( ph ) * uTnFeed.y * fadeF ), normalMatrix );
	}
}
`;

export const TURNED_FINISHES = {
	chrome: { color: 0xd3d5d7, roughness: 0.075, streak: 0.045, smudge: 0.03, feed: 0.0025 },
	satinChrome: { color: 0xcfd1d3, roughness: 0.15, streak: 0.07, smudge: 0.04, feed: 0.004 },
	zinc: { color: 0xc3cad0, roughness: 0.26, streak: 0.07, smudge: 0.08, feed: 0.004 },
	blackOxide: { color: 0x2a2b2d, roughness: 0.36, streak: 0.06, smudge: 0.06, feed: 0.004 },
	bronze: { color: 0xb5814c, roughness: 0.3, streak: 0.08, smudge: 0.06, feed: 0.006 },
	steel: { color: 0xb2b4b6, roughness: 0.2, streak: 0.08, smudge: 0.05, feed: 0.005 },
};

/**
 * Lathe-turned metal for parts of revolution.
 * @param {object} [p]
 * @param {'chrome'|'satinChrome'|'zinc'|'blackOxide'|'bronze'|'steel'} [p.finish='chrome']
 * @param {number[]} [p.axis=[1,0,0]]   axis of revolution (object space)
 * @param {number[]} [p.origin=[0,0,0]] a point on the axis
 * @param {number} [p.roughness]        overrides the finish's base roughness
 * @param {number} [p.color]            overrides the finish's colour (F0 for metals)
 * @param {number} [p.streakSpacing=0.00035] mean spacing of the turning streaks (m)
 * @param {number} [p.seed=0]
 */
export function createTurnedMetalMaterial( p = {} ) {

	const f = TURNED_FINISHES[ p.finish ?? 'chrome' ];
	const roughness = p.roughness ?? f.roughness;
	const color = p.color ?? f.color;
	const name = `turned-${p.finish ?? 'chrome'}`;
	const material = new THREE.MeshStandardMaterial( { name, color, roughness, metalness: 1 } );
	const fallback = new THREE.MeshStandardMaterial( { name: `${name} (fallback)`, color, roughness: roughness + f.streak * 0.3, metalness: 1 } );
	const seed = p.seed ?? 0;
	const uniforms = {
		uTnAxis: { value: new THREE.Vector3().fromArray( p.axis ?? [ 1, 0, 0 ] ).normalize() },
		uTnOrigin: { value: new THREE.Vector3().fromArray( p.origin ?? [ 0, 0, 0 ] ) },
		uTn: { value: new THREE.Vector4( 1 / ( p.streakSpacing ?? 0.00035 ), f.streak, f.smudge, 11 ) },
		uTnFeed: { value: new THREE.Vector2( ( 2 * Math.PI ) / 0.00025, f.feed ) },
		uTnSeed: { value: new THREE.Vector3( seed * 3.17, seed * 1.31, seed * 2.07 ) },
	};
	return extendMaterial( material, { name: 'turned-metal', uniforms, fragmentPars: TURNED_PARS, fragmentSurface: TURNED_MAIN, fallback } );

}
