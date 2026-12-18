// Plate surface materials: overmolded rubber and cast urethane for the Olympic grip plates.
// Same pattern as src/materials (custom GLSL via extendMaterial + a plain MeshPhysical twin for
// fallback / GLB export).
//
// The finish types `plateRubber` and `plateUrethane` that use this factory are declared in
// src/core/finish.js (FINISH_TYPES). registerPlateFinishTypes() is kept as a no-op for old callers.
// This file must not import src/core/finish.js (finish.js imports it).
//
// Object space = the plate frame (axis +Z, metres), also for InstancedMesh (pre-instance).
//   moulding  fine pebbled micro-normal (the satin "orange peel" of a moulded part), faded
//             before it aliases, low-frequency roughness and tone drift
//   wear      (uWear, the slot's `wear`) curvature-driven edge scuffs on rims, handles and
//             cut-out edges: lighter, drier grey, broken up by noise
//   chalk     (uPlate.z) patchy chalk on the gripped surfaces (handles, rim, cut-out walls =
//             radial-facing), a faint dusting on the faces
import * as THREE from 'three';
import { extendMaterial } from '../../shaders/inject.js';

const PARS = /* glsl */ `
uniform vec3 uGymSeed;
uniform float uWear;
uniform vec4 uPlate; // pebble cells per metre, pebble slope, chalk amount, tone drift
`;

const MAIN = /* glsl */ `
{
	vec3 P = vGymObjPos + uGymSeed;
	vec3 on = normalize( vGymObjNormal );
	float radialFacing = 1.0 - abs( on.z );
	vec3 col = diffuseColor.rgb;

	// moulding texture: two octaves of fine pebble
	float f1 = gymDetailFade( P, uPlate.x );
	if ( f1 > 0.0 ) {
		vec4 n1 = gymNoised( P * uPlate.x );
		vec4 n2 = gymNoised( P * uPlate.x * 2.3 + 17.0 );
		normal = gymPerturb( normal, ( n1.yzw + 0.4 * n2.yzw ) * ( uPlate.y * f1 ), normalMatrix );
		#ifdef USE_CLEARCOAT
			clearcoatNormal = gymPerturb( clearcoatNormal, ( n1.yzw + 0.4 * n2.yzw ) * ( uPlate.y * 0.5 * f1 ), normalMatrix );
		#endif
		roughnessFactor += 0.05 * n1.x * f1;
	}
	roughnessFactor += 0.04 * ( 1.0 - f1 );
	// low-frequency tone + roughness drift (no two plates read identical)
	col *= 1.0 + uPlate.w * gymFbm( P * 6.0 + 3.1, 3 );
	roughnessFactor += 0.05 * gymFbm( P * 9.0 + 7.7, 2 );

	// edge wear: rounded edges (rim, handles, cut-out and hub edges) scuffed lighter + drier
	float curv = gymCurvature( gymGeomN, - vViewPosition );
	float edge = smoothstep( 60.0, 260.0, curv );
	float brk = gymFbm( P * 180.0 + 5.3, 3 ) * 0.5 + 0.5;
	float wm = clamp( edge * ( 0.35 + 1.1 * brk ) * uWear * 1.6, 0.0, 1.0 );
	col = mix( col, max( col * 1.9, vec3( 0.035, 0.036, 0.038 ) ), wm * 0.8 );
	roughnessFactor = mix( roughnessFactor, 0.92, wm * 0.6 );

	// chalk: patchy on gripped (radial-facing) surfaces, faint dust on the faces
	float cp = gymFbm( P * 34.0 + 11.0, 4 ) * 0.5 + 0.5;
	float grain = gymNoise( P * 900.0 ) * 0.5 + 0.5;
	float zone = mix( 0.18, 1.0, radialFacing ) + 0.6 * edge;
	float ck = smoothstep( 0.6, 0.9, cp * zone + 0.1 * grain ) * ( 0.35 + 0.65 * grain );
	ck *= uPlate.z;
	ck = clamp( ck, 0.0, 1.0 );
	col = mix( col, vec3( 0.42, 0.42, 0.41 ), ck * 0.42 );
	roughnessFactor = mix( roughnessFactor, 1.0, ck * 0.8 );

	diffuseColor.rgb = col;
	roughnessFactor = clamp( roughnessFactor, 0.08, 1.0 );
}
`;

const LOOKS = {
	rubber: { roughness: 0.68, pebble: 2400, slope: 0.06, chalk: 0.42, wear: 0.35, drift: 0.05, sheen: 0.12, clearcoat: 0 },
	urethane: { roughness: 0.48, pebble: 3400, slope: 0.025, chalk: 0.3, wear: 0.2, drift: 0.03, sheen: 0.08, clearcoat: 0.3 },
};

/**
 * Overmolded plate rubber / urethane.
 * @param {object} [p]
 * @param {'rubber'|'urethane'} [p.kind='rubber']
 * @param {THREE.ColorRepresentation} [p.color=0x151617]
 * @param {number} [p.roughness]   rubber 0.74, urethane 0.5
 * @param {number} [p.wear]        0..1 edge scuffs (live: the finish slot's `wear`)
 * @param {number} [p.chalk]       0..1 chalk on handles and rims
 * @param {number} [p.seed=0]
 */
export function createPlateSurfaceMaterial( p = {} ) {

	const L = LOOKS[ p.kind === 'urethane' ? 'urethane' : 'rubber' ];
	const color = new THREE.Color( p.color ?? 0x151617 );
	const roughness = p.roughness ?? L.roughness;
	const sheenColor = color.clone().lerp( new THREE.Color( 0xffffff ), 0.18 );
	const base = { color, roughness, metalness: 0, sheen: L.sheen, sheenRoughness: 0.6, sheenColor, clearcoat: L.clearcoat, clearcoatRoughness: 0.4 };
	const fallback = new THREE.MeshPhysicalMaterial( { ...base, roughness: Math.min( 1, roughness + 0.05 ), name: `plate-${p.kind ?? 'rubber'} (fallback)` } );
	const mat = new THREE.MeshPhysicalMaterial( { ...base, name: `plate-${p.kind ?? 'rubber'}` } );
	const seed = p.seed ?? 0;
	return extendMaterial( mat, {
		name: 'plate-surface',
		uniforms: {
			uGymSeed: { value: new THREE.Vector3( seed * 13.17, seed * 7.31, seed * 3.77 ) },
			uWear: { value: p.wear ?? L.wear },
			uPlate: { value: new THREE.Vector4( p.pebble ?? L.pebble, p.slope ?? L.slope, p.chalk ?? L.chalk, L.drift ) },
		},
		fragmentPars: PARS,
		fragmentSurface: MAIN,
		fallback,
	} );

}

/** @deprecated The plate finish types live in src/core/finish.js now; kept as a harmless no-op. */
export function registerPlateFinishTypes() {}
