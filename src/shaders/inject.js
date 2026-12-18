// Shader injection for three's built-in PBR materials.
//
// extendMaterial(material, spec) patches a MeshStandardMaterial / MeshPhysicalMaterial
// via onBeforeCompile so custom GLSL runs *inside* three's lighting pipeline:
// lights, shadows, environment, fog and tone mapping all stay physically correct.
//
// The injected code runs at one well-defined point in the fragment shader:
// after normals (incl. clearcoat normals) are resolved and before lighting.
// There it may read/write:
//   diffuseColor (vec4), roughnessFactor, metalnessFactor (float),
//   normal (view space), clearcoatNormal (view space, #ifdef USE_CLEARCOAT),
//   totalEmissiveRadiance is NOT yet declared (emissive comes after).
// Available inputs:
//   vGymObjPos    object-space position (metres)
//   vGymObjNormal object-space normal (not normalised)
//   vGymWorldPos  world-space position
//   gymGeomN      view-space interpolated geometric normal (before any perturbation)
//   normalMatrix  object -> view normal matrix (declared for the fragment stage here)
//   noise/fbm/worley + triplanar + surface helpers from src/shaders/lib.

import { noiseGLSL } from './lib/noise.glsl.js';
import { triplanarGLSL, surfaceGLSL } from './lib/surface.glsl.js';

const VERTEX_PARS = /* glsl */ `
varying vec3 vGymObjPos;
varying vec3 vGymObjNormal;
varying vec3 vGymWorldPos;
`;

const VERTEX_MAIN = /* glsl */ `
	vGymObjPos = transformed;
	vGymObjNormal = objectNormal;
	{
		vec4 gymWP = vec4( transformed, 1.0 );
		#ifdef USE_BATCHING
			gymWP = batchingMatrix * gymWP;
		#endif
		#ifdef USE_INSTANCING
			gymWP = instanceMatrix * gymWP;
		#endif
		vGymWorldPos = ( modelMatrix * gymWP ).xyz;
	}
`;

const FRAGMENT_PARS = /* glsl */ `
uniform mat3 normalMatrix;
varying vec3 vGymObjPos;
varying vec3 vGymObjNormal;
varying vec3 vGymWorldPos;
${noiseGLSL}
${triplanarGLSL}
${surfaceGLSL}
`;

const SURFACE_ANCHOR = '#include <clearcoat_normal_fragment_maps>';

// Custom material -> plain fallback material (kept out of userData so clone/toJSON/glTF stay safe).
const fallbackRegistry = new WeakMap();

/**
 * @param {THREE.MeshStandardMaterial|THREE.MeshPhysicalMaterial} material
 * @param {object} spec
 * @param {string} spec.name             identifies the shader variant (program cache key)
 * @param {object} [spec.uniforms]       { uName: { value } } - shared by reference, edit .value live
 * @param {object} [spec.defines]        feature switches, become #defines
 * @param {string} [spec.vertexPars]     extra GLSL in vertex global scope
 * @param {string} [spec.vertexMain]     extra GLSL at end of vertex position code
 * @param {string} [spec.fragmentPars]   extra GLSL in fragment global scope (uniform decls, functions)
 * @param {string} [spec.fragmentSurface] GLSL at the surface injection point (see header)
 * @param {object} [spec.fragmentReplace] { '#include <chunk>': 'replacement' } escape hatch
 * @param {THREE.Material} [spec.fallback] plain material used for GLB export / fallback mode
 */
export function extendMaterial( material, spec ) {

	const uniforms = spec.uniforms || {};
	const defines = { ...( material.defines || {} ), ...( spec.defines || {} ) };
	material.defines = defines;

	material.onBeforeCompile = ( shader ) => {

		Object.assign( shader.uniforms, uniforms );

		shader.vertexShader = shader.vertexShader
			.replace( '#include <common>', `#include <common>\n${VERTEX_PARS}\n${spec.vertexPars || ''}` )
			.replace( '#include <project_vertex>', `#include <project_vertex>\n${VERTEX_MAIN}\n${spec.vertexMain || ''}` );

		let fs = shader.fragmentShader
			.replace( '#include <common>', `#include <common>\n${FRAGMENT_PARS}\n${spec.fragmentPars || ''}` );

		if ( ! fs.includes( SURFACE_ANCHOR ) ) {

			throw new Error( `extendMaterial(${spec.name}): material type ${material.type} has no surface anchor; use MeshStandardMaterial or MeshPhysicalMaterial` );

		}

		fs = fs.replace( SURFACE_ANCHOR, `${SURFACE_ANCHOR}
	{
		#ifdef FLAT_SHADED
			vec3 gymGeomN = normal;
		#else
			vec3 gymGeomN = normalize( vNormal ) * faceDirection;
		#endif
		${spec.fragmentSurface || ''}
		roughnessFactor = clamp( gymSpecularAA( normal, roughnessFactor ), 0.03, 1.0 );
	}
` );

		for ( const [ from, to ] of Object.entries( spec.fragmentReplace || {} ) ) fs = fs.replace( from, to );
		shader.fragmentShader = fs;

	};

	const key = `gym:${spec.name}:${JSON.stringify( defines )}`;
	material.customProgramCacheKey = () => key;

	material.gymUniforms = uniforms; // plain property: not serialised, not cloned
	material.gymShaderName = spec.name;
	material.needsUpdate = true;

	if ( spec.fallback ) fallbackRegistry.set( material, spec.fallback );

	return material;

}

/** Plain MeshStandard/Physical twin of a custom material (or the material itself if plain). */
export function getFallback( material ) {

	return fallbackRegistry.get( material ) || material;

}

export function isCustomMaterial( material ) {

	return fallbackRegistry.has( material );

}
