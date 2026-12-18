// Running-belt surface : procedural, deterministic, scrolls with the belt.
//
// The belt is ~244 identical instanced segments, so the shared rubber shader (object-space noise)
// repeats every 15 mm segment and barely shows travel. This chains a belt shader onto the finish
// system's own belt material (patchMaterial, so colour / roughness edits and presets still apply):
//   - belt coordinates: v = across (m), u = along the loop (m, attached to the belt: per-instance
//     aBeltS = segment start + local along; bent wrap segments use their arc length), periodic over
//     one loop so the loop stays exact;
//   - fine woven grain: lengthwise ribs (2.2 mm) + a cross weave (2.0 mm) as a normal bump with a
//     little albedo / roughness in the weave;
//   - sheen variation: low-frequency glossy / matte drift along the loop;
//   - wear marks: four patches of faint drag scuffs (thin streaks along the travel) at fixed places
//     on the loop (they carry the motion read, and keep reading when smeared along their length);
//   - anti-aliasing: every grain term fades with its pixel footprint (fwidth), and with the motion
//     smear W = speed x shutter / fps along u (box filter: sinc; cut at the first zero), so nothing
//     strobes at 60 fps; the low-frequency fields are box-filtered over W with 6 taps.
// W is set from the asset's speed when the treadmill is in motion (see index.js), 0 in stills.
//
// API: setupBeltTexture( { meshes: { flat, wrap, splice }, pitch, rm, loop } ) -> { update( blurMetres ),
//   uniforms }; call update() from the live setters (it also re-chains the shader after a material swap).
import * as THREE from 'three';
import { patchMaterial } from '../_shared/spin-blur.js';

const BELT_PARS = /* glsl */ `
uniform vec4 uBelt; // loop (m), motion smear W (m), seed, unused
varying vec2 vBeltUV;
const float BELT_TAU = 6.28318530718;
// value noise on a circle (periodic in u over the loop) x across
float beltField( float u, float v, float scaleU, float scaleV, float seed ) {
	float a = u / uBelt.x * BELT_TAU;
	float R = uBelt.x / BELT_TAU / scaleU;
	return gymNoise( vec3( cos( a ) * R + seed, sin( a ) * R - seed * 0.7, v / scaleV + seed * 1.3 ) );
}
// box filter of a sinusoid of frequency f (cycles / m) over width w: sinc, cut at the first zero
float beltSinc( float f, float w ) {
	float x = f * w;
	if ( x < 1e-3 ) return 1.0;
	if ( x >= 1.0 ) return 0.0;
	return sin( 3.14159265 * x ) / ( 3.14159265 * x );
}
// footprint fade: 1 when the period spans many pixels, 0 below ~2.5 px
float beltAA( float f, float fw ) { return 1.0 - smoothstep( 0.2, 0.42, f * fw ); }
// four glazed scuffs fixed on the loop: ( u centre, v centre, half length along, half width across )
float beltWear( float u, float v ) {
	float m = 0.0;
	const vec4 W0 = vec4( 0.31, 0.05, 0.075, 0.16 );
	const vec4 W1 = vec4( 1.12, -0.09, 0.05, 0.12 );
	const vec4 W2 = vec4( 1.86, 0.11, 0.11, 0.09 );
	const vec4 W3 = vec4( 2.63, -0.02, 0.06, 0.2 );
	vec4 Ws[ 4 ];
	Ws[ 0 ] = W0; Ws[ 1 ] = W1; Ws[ 2 ] = W2; Ws[ 3 ] = W3;
	for ( int k = 0; k < 4; k ++ ) {
		vec4 w = Ws[ k ];
		float du = u - w.x * uBelt.x / 3.3;
		du -= uBelt.x * floor( du / uBelt.x + 0.5 ); // nearest copy on the loop
		vec2 q = vec2( du / w.z, ( v - w.y ) / w.w );
		float e = 1.0 - smoothstep( 0.3, 1.0, length( q ) );
		if ( e <= 0.0 ) continue;
		// drag scuffs: thin streaks along the travel (3-8 mm wide, 3-10 cm long) inside the patch
		float st = gymNoise( vec3( v * 160.0, du * 9.0, float( k ) * 7.1 ) ) * 0.7 + gymNoise( vec3( v * 420.0, du * 22.0, float( k ) * 3.3 ) ) * 0.3;
		m = max( m, e * ( 0.4 + 0.6 * smoothstep( 0.0, 0.5, st ) ) );
	}
	return m;
}
`;

const BELT_MAIN = /* glsl */ `
	{
		vec2 uv = vBeltUV; // x = across, y = along
		float W = uBelt.y;
		vec3 N0 = normalize( vNormal ) * faceDirection;
		vec3 pv = - vViewPosition;
		vec3 dpx = dFdx( pv ), dpy = dFdy( pv );
		vec2 dux = dFdx( uv ), duy = dFdy( uv );
		vec3 dp2perp = cross( dpy, N0 ), dp1perp = cross( N0, dpx );
		vec3 Tv = dp2perp * dux.x + dp1perp * duy.x; // grows with v (across)
		vec3 Bv = dp2perp * dux.y + dp1perp * duy.y; // grows with u (along)
		Tv = normalize( Tv + 1e-12 ); Bv = normalize( Bv + 1e-12 );
		vec2 fw = max( abs( dux ), abs( duy ) ) + 1e-7;

		float L = uBelt.x;
		// fine grain frequencies (cycles / m); the along ones are whole cycles per loop
		float fRib = 1.0 / 0.0022;
		float fWv = floor( L / 0.0020 ) / L, fWx = 1.0 / 0.0020;
		float aRib = beltAA( fRib, fw.x );
		float aWv = beltAA( fWv, fw.y ) * beltAA( fWx, fw.x ) * beltSinc( fWv, W );
		float pr = BELT_TAU * fRib * uv.x, pu = BELT_TAU * fWv * uv.y, px = BELT_TAU * fWx * uv.x;
		// bump slopes: lengthwise ribs + cross weave (sin( pu ) cos( px ))
		float sRib = 0.22 * aRib, sWv = 0.32 * aWv;
		float dhdv = sRib * cos( pr ) - sWv * sin( pu ) * sin( px );
		float dhdu = sWv * cos( pu ) * cos( px );
		vec3 nB = normalize( N0 - dhdv * Tv - dhdu * Bv );
		normal = nB;

		// low-frequency fields, box-filtered over the motion smear W (6 taps along u)
		float sheen = 0.0, wear = 0.0;
		for ( int i = 0; i < 6; i ++ ) {
			float u = uv.y + W * ( ( float( i ) + 0.5 ) / 6.0 );
			sheen += beltField( u, uv.x, 0.07, 0.09, uBelt.z ) * 0.65 + beltField( u, uv.x, 0.022, 0.03, uBelt.z + 5.0 ) * 0.35;
			wear += beltWear( u, uv.x );
		}
		sheen /= 6.0; wear /= 6.0;
		float weave = 0.5 + 0.5 * sin( pu ) * cos( px );
		float tint = 1.0 + 0.24 * sheen + 0.10 * ( weave - 0.5 ) * aWv + 0.05 * sin( pr ) * aRib;
		diffuseColor.rgb = diffuse * max( tint, 0.0 );
		// scuffs: lighter (chalky grey) and glazed
		diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.04, 0.041, 0.042 ), 0.6 * wear );
		roughnessFactor = roughness + 0.12 * sheen - 0.22 * wear + 0.04 * ( weave - 0.5 ) * aWv;
		roughnessFactor = clamp( gymSpecularAA( normal, roughnessFactor ), 0.05, 1.0 );
	}
`;

/**
 * @param {object} o
 * @param {{ flat: THREE.InstancedMesh, wrap: THREE.InstancedMesh, splice: THREE.Mesh }} o.meshes
 * @param {number} o.pitch  segment pitch (m)
 * @param {number} o.rm     mid-surface radius on the rollers (m)
 * @param {number} o.loop   belt loop length (m)
 * @param {number} [o.seed=3.7]
 */
export function setupBeltTexture( o ) {

	const { flat, wrap, splice } = o.meshes;
	const n = flat.count;
	const S = new Float32Array( n );
	for ( let k = 0; k < n; k ++ ) S[ k ] = ( k + 1 ) * o.pitch; // instance k = segment k + 1 (0 = splice)
	flat.geometry.setAttribute( 'aBeltS', new THREE.InstancedBufferAttribute( S, 1 ) );
	wrap.geometry.setAttribute( 'aBeltS', new THREE.InstancedBufferAttribute( S.slice(), 1 ) );
	const zero = ( g, v ) => g.setAttribute( 'aBeltBent', new THREE.BufferAttribute( new Float32Array( g.attributes.position.count ).fill( v ), 1 ) );
	zero( flat.geometry, 0 );
	zero( wrap.geometry, 1 );
	zero( splice.geometry, 0 );
	splice.geometry.setAttribute( 'aBeltS', new THREE.BufferAttribute( new Float32Array( splice.geometry.attributes.position.count ), 1 ) );

	const uniforms = {
		uBelt: { value: new THREE.Vector4( o.loop, 0, o.seed ?? 3.7, 0 ) },
		uBeltRm: { value: o.rm },
	};
	const patch = {
		uniforms,
		vertex: [
			[ '#include <common>', '#include <common>\nattribute float aBeltS;\nattribute float aBeltBent;\nuniform float uBeltRm;\nvarying vec2 vBeltUV;' ],
			[ '#include <begin_vertex>', '#include <begin_vertex>\n{\n\tfloat bu = aBeltBent > 0.5 ? atan( position.z, position.y + uBeltRm ) * uBeltRm : position.z;\n\tvBeltUV = vec2( position.x, aBeltS + bu );\n}' ],
		],
		fragment: [
			[ 'void main() {', `${BELT_PARS}\nvoid main() {` ],
			[ '#include <emissivemap_fragment>', `${BELT_MAIN}\n#include <emissivemap_fragment>` ],
		],
	};
	const ensure = ( m ) => {

		// the custom (gym) material only: the plain fallback twin keeps the plain belt
		if ( m && ! Array.isArray( m ) && m.gymShaderName !== undefined ) patchMaterial( m, 'belt-fx1', patch );

	};

	const all = [ flat, wrap, splice ];
	for ( const mesh of all ) mesh.onBeforeRender = ( r, s, c, g, m ) => ensure( m );
	return {
		uniforms,
		update( blur = 0 ) {

			uniforms.uBelt.value.y = Math.max( 0, Number( blur ) || 0 );
			for ( const mesh of all ) ensure( mesh.material );

		},
	};

}
