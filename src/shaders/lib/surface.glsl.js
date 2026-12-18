// Shared GLSL helpers for surface detail inside three's PBR fragment shader:
// triplanar mapping, derivative-based anti-aliasing, curvature, normal perturbation.
// These are written for injection into MeshStandard/MeshPhysical fragment shaders
// (they reference three's `normal`, `vNormal`, `vViewPosition` where noted).

export const triplanarGLSL = /* glsl */ `
#ifndef GYM_TRIPLANAR_LIB
#define GYM_TRIPLANAR_LIB

// Blend weights from a (object/world space) normal. sharpness ~4..8.
vec3 gymTriplanarWeights( vec3 n, float sharpness ) {
	vec3 w = pow( abs( n ), vec3( sharpness ) );
	return w / max( w.x + w.y + w.z, 1e-5 );
}

// Sample an image texture triplanar. p in metres, scale = repeats per metre.
vec4 gymTriplanarSample( sampler2D tex, vec3 p, vec3 n, float scale, float sharpness ) {
	vec3 w = gymTriplanarWeights( n, sharpness );
	vec4 x = texture( tex, p.zy * scale );
	vec4 y = texture( tex, p.xz * scale );
	vec4 z = texture( tex, p.xy * scale );
	return x * w.x + y * w.y + z * w.z;
}

// 2D planar coordinates of p on the dominant axis plane of n.
vec2 gymDominantPlane( vec3 p, vec3 n ) {
	vec3 a = abs( n );
	if ( a.x > a.y && a.x > a.z ) return p.zy;
	if ( a.y > a.z ) return p.xz;
	return p.xy;
}

#endif
`;

export const surfaceGLSL = /* glsl */ `
#ifndef GYM_SURFACE_LIB
#define GYM_SURFACE_LIB

// 0..1 visibility of a pattern of 'freq' cycles per unit at position p.
// Fades detail out before it aliases (footprint ~ pixel size).
float gymDetailFade( vec3 p, float freq ) {
	float footprint = length( fwidth( p ) ) * freq;
	return 1.0 - smoothstep( 0.25, 0.9, footprint );
}

float gymDetailFade2( vec2 coord ) {
	float footprint = length( fwidth( coord ) );
	return 1.0 - smoothstep( 0.25, 0.9, footprint );
}

// Screen-space curvature (1/metres) from the interpolated geometric normal.
// Only smooth-shaded curvature registers (rounded corners, cylinders); creases
// split by separate vertices do not, by design.
float gymCurvature( vec3 nView, vec3 posView ) {
	vec3 dn = fwidth( nView );
	vec3 dp = fwidth( posView );
	return length( dn ) / max( length( dp ), 1e-6 );
}

// Tilt a view-space normal by an object-space height gradient (slope, unitless).
// normalMatrix maps object-space covectors to view space.
vec3 gymPerturb( vec3 n, vec3 gradObj, mat3 nm ) {
	vec3 g = nm * gradObj;
	g -= dot( g, n ) * n;
	return normalize( n - g );
}

// Specular anti-aliasing: widen roughness where the normal varies within a pixel.
float gymSpecularAA( vec3 n, float roughness ) {
	vec3 dndu = dFdx( n );
	vec3 dndv = dFdy( n );
	float variance = 0.25 * ( dot( dndu, dndu ) + dot( dndv, dndv ) );
	float kernelRoughness = min( 2.0 * variance, 0.18 );
	return sqrt( clamp( roughness * roughness + kernelRoughness, 0.0, 1.0 ) );
}

#endif
`;
