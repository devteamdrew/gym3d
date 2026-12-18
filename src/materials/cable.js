// Nylon-coated wire rope (7x19 strand) for cable machines.
//
// API
//   createCableMaterial( {
//     color     = 0x1a1b1d   coating colour (sRGB). Black nylon by default; a pale / grey colour with
//                            core: 'steel' reads as clear nylon over galvanised wire
//     core      = 'black'    'black' (pigmented coat, the strands only show in the highlights) |
//                            'steel' (clear coat: the galvanised strands show through, metallic)
//     roughness = 0.34       base roughness under the coat
//     coat      = 1          clearcoat (the glossy nylon jacket), 0..1
//     coatRoughness = 0.09
//     strands   = 0.00028    m, height of the 6 outer strands' ridges under the coat
//     lay       = 0.034      m, lay length of the outer strands (one full turn of a strand)
//     wires     = 0.4        0..1, strength of the fine wire texture inside each strand
//     radius    = 0.003      m, outer cable radius (for the helix gradient)
//     seed      = 0
//   } ) -> THREE.MeshPhysicalMaterial (custom GLSL via extendMaterial); getFallback() gives the
//   plain MeshPhysicalMaterial twin (same colour, clearcoat, matched roughness) for GLB export.
//
// Geometry contract: the helix needs two attributes, written by CableMesh
// (src/assets/_shared/cable-system.js):
//   cableST  vec2  x = s, distance along the cable (m) from its handle end (a material
//                  coordinate, so the lay pattern travels with the cable over the pulleys);
//                  y = theta, angle around the cable (radians, 0..2PI)
//   cableT   vec3  unit tangent along the cable (object space)
// Geometry without them reads zeros: the coat still renders, just without strands.
import * as THREE from 'three';
import { extendMaterial } from '../shaders/inject.js';

const VERTEX_PARS = /* glsl */ `
attribute vec2 cableST;
attribute vec3 cableT;
varying vec2 vCableST;
varying vec3 vCableT;
`;

const VERTEX_MAIN = /* glsl */ `
	vCableST = cableST;
	vCableT = cableT;
`;

const FRAGMENT_PARS = /* glsl */ `
varying vec2 vCableST;
varying vec3 vCableT;
uniform vec4 uCable;   // strand height (m), lay length (m), wire strength, radius (m)
uniform vec3 uCableLook; // steel core (0/1), coat normal share, cavity darkening
uniform float uCableSeed;
`;

// 6 outer strands laid helically (right-hand lay): phase g = 6 * ( theta - 2PI s / lay ).
// Height h = A * cos(g) (the coat rounds the strand crowns), fine wires inside each strand
// at the opposite lay. Gradient is analytic in (s, theta) and mapped to object space through
// the tube frame (tangent T, radial R from the geometric normal, B = T x R).
const FRAGMENT_SURFACE = /* glsl */ `
{
	float tl = length( vCableT );
	if ( tl > 0.5 ) {
		vec3 T = vCableT / tl;
		vec3 R = normalize( vGymObjNormal );
		R = normalize( R - dot( R, T ) * T );
		vec3 B = cross( T, R );
		float A = uCable.x, lay = uCable.y, rad = max( uCable.w, 1e-4 );
		float s = vCableST.x, th = vCableST.y + uCableSeed;
		float k = 6.2831853 / lay;
		float g = 6.0 * ( th - k * s );
		// wires: about 30 wire crowns around the cable at the opposite (regular) lay
		float gw = 30.0 * ( th + 0.55 * k * s );
		float Aw = A * 0.25 * uCable.z;
		float fade = 1.0 - smoothstep( 0.8, 2.4, fwidth( g ) );
		float fadeW = 1.0 - smoothstep( 0.6, 1.8, fwidth( gw ) );
		// d h / d theta and d h / d s  ( h = A cos g + Aw cos gw )
		float dhdth = - 6.0 * A * sin( g ) * fade - 30.0 * Aw * sin( gw ) * fadeW;
		float dhds = 6.0 * A * k * sin( g ) * fade - 30.0 * 0.55 * k * Aw * sin( gw ) * fadeW;
		vec3 grad = T * dhds + B * ( dhdth / rad );
		vec3 nStrand = gymPerturb( normal, grad, normalMatrix );
		normal = nStrand;
		#ifdef USE_CLEARCOAT
			clearcoatNormal = normalize( mix( clearcoatNormal, gymPerturb( clearcoatNormal, grad, normalMatrix ), uCableLook.y ) );
		#endif
		// valleys between strands hold a little more pigment / less light
		float cav = 0.5 - 0.5 * cos( g );
		diffuseColor.rgb *= 1.0 - uCableLook.z * cav * fade;
		roughnessFactor += 0.06 * cav * fade;
	}
}
`;

/**
 * @param {object} [p] see the API block at the top of this file
 */
export function createCableMaterial( p = {} ) {

	const steel = p.core === 'steel';
	const color = new THREE.Color( p.color ?? 0x1a1b1d );
	const roughness = p.roughness ?? ( steel ? 0.3 : 0.34 );
	const coat = p.coat ?? 1;
	const coatRoughness = p.coatRoughness ?? 0.09;
	const metalness = steel ? 0.75 : 0;
	const material = new THREE.MeshPhysicalMaterial( {
		name: 'cable',
		color,
		roughness,
		metalness,
		clearcoat: coat,
		clearcoatRoughness: coatRoughness,
		specularIntensity: 0.8,
	} );
	const fallback = new THREE.MeshPhysicalMaterial( {
		name: 'cable (fallback)',
		color: color.clone(),
		roughness: Math.min( 1, roughness + 0.04 ),
		metalness,
		clearcoat: coat,
		clearcoatRoughness: coatRoughness,
		specularIntensity: 0.8,
	} );
	const seed = p.seed ?? 0;
	const uniforms = {
		uCable: { value: new THREE.Vector4( p.strands ?? 0.00028, p.lay ?? 0.034, p.wires ?? 0.4, p.radius ?? 0.003 ) },
		uCableLook: { value: new THREE.Vector3( steel ? 1 : 0, steel ? 0.5 : 0.3, steel ? 0.35 : 0.25 ) },
		uCableSeed: { value: seed * 1.7 },
	};
	return extendMaterial( material, {
		name: 'cable',
		uniforms,
		vertexPars: VERTEX_PARS,
		vertexMain: VERTEX_MAIN,
		fragmentPars: FRAGMENT_PARS,
		fragmentSurface: FRAGMENT_SURFACE,
		fallback,
	} );

}
