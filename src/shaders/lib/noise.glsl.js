// Shared GLSL noise library (GLSL ES 3.00 / WebGL2).
// Integer hashing (pcg3d) keeps patterns stable at metre-scale coordinates.
// All gradient-noise functions return vec4(value, dValue/dx, dValue/dy, dValue/dz),
// value roughly in [-1, 1]; the derivative is analytic (no finite differences).

export const noiseGLSL = /* glsl */ `
#ifndef GYM_NOISE_LIB
#define GYM_NOISE_LIB

uvec3 gymPcg3d( uvec3 v ) {
	v = v * 1664525u + 1013904223u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	v ^= v >> 16u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	return v;
}

// vec3 in [-1, 1] per integer lattice point
vec3 gymHash33( vec3 p ) {
	uvec3 u = uvec3( ivec3( floor( p ) ) );
	return vec3( gymPcg3d( u ) ) * ( 2.0 / 4294967295.0 ) - 1.0;
}

// scalar in [0, 1] per integer lattice point
float gymHash13( vec3 p ) {
	uvec3 u = uvec3( ivec3( floor( p ) ) );
	return float( gymPcg3d( u ).x ) / 4294967295.0;
}

float gymHash12( vec2 p ) {
	return gymHash13( vec3( p, 17.0 ) );
}

vec2 gymHash22( vec2 p ) {
	uvec3 u = uvec3( ivec3( floor( vec3( p, 31.0 ) ) ) );
	return vec2( gymPcg3d( u ).xy ) / 4294967295.0;
}

// Gradient noise with analytic derivatives (after Inigo Quilez).
vec4 gymNoised( vec3 x ) {
	vec3 i = floor( x );
	vec3 f = fract( x );
	vec3 u = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 );
	vec3 du = 30.0 * f * f * ( f * ( f - 2.0 ) + 1.0 );

	vec3 ga = gymHash33( i + vec3( 0.0, 0.0, 0.0 ) );
	vec3 gb = gymHash33( i + vec3( 1.0, 0.0, 0.0 ) );
	vec3 gc = gymHash33( i + vec3( 0.0, 1.0, 0.0 ) );
	vec3 gd = gymHash33( i + vec3( 1.0, 1.0, 0.0 ) );
	vec3 ge = gymHash33( i + vec3( 0.0, 0.0, 1.0 ) );
	vec3 gf = gymHash33( i + vec3( 1.0, 0.0, 1.0 ) );
	vec3 gg = gymHash33( i + vec3( 0.0, 1.0, 1.0 ) );
	vec3 gh = gymHash33( i + vec3( 1.0, 1.0, 1.0 ) );

	float va = dot( ga, f - vec3( 0.0, 0.0, 0.0 ) );
	float vb = dot( gb, f - vec3( 1.0, 0.0, 0.0 ) );
	float vc = dot( gc, f - vec3( 0.0, 1.0, 0.0 ) );
	float vd = dot( gd, f - vec3( 1.0, 1.0, 0.0 ) );
	float ve = dot( ge, f - vec3( 0.0, 0.0, 1.0 ) );
	float vf = dot( gf, f - vec3( 1.0, 0.0, 1.0 ) );
	float vg = dot( gg, f - vec3( 0.0, 1.0, 1.0 ) );
	float vh = dot( gh, f - vec3( 1.0, 1.0, 1.0 ) );

	float v = va
		+ u.x * ( vb - va ) + u.y * ( vc - va ) + u.z * ( ve - va )
		+ u.x * u.y * ( va - vb - vc + vd )
		+ u.y * u.z * ( va - vc - ve + vg )
		+ u.z * u.x * ( va - vb - ve + vf )
		+ ( - va + vb + vc - vd + ve - vf - vg + vh ) * u.x * u.y * u.z;

	vec3 d = ga
		+ u.x * ( gb - ga ) + u.y * ( gc - ga ) + u.z * ( ge - ga )
		+ u.x * u.y * ( ga - gb - gc + gd )
		+ u.y * u.z * ( ga - gc - ge + gg )
		+ u.z * u.x * ( ga - gb - ge + gf )
		+ ( - ga + gb + gc - gd + ge - gf - gg + gh ) * u.x * u.y * u.z
		+ du * ( vec3( vb - va, vc - va, ve - va )
			+ u.yzx * vec3( va - vb - vc + vd, va - vc - ve + vg, va - vb - ve + vf )
			+ u.zxy * vec3( va - vb - ve + vf, va - vb - vc + vd, va - vc - ve + vg )
			+ u.yzx * u.zxy * ( - va + vb + vc - vd + ve - vf - vg + vh ) );

	return vec4( v, d );
}

float gymNoise( vec3 x ) { return gymNoised( x ).x; }

// Fractal sum with derivatives. Octave count is a compile-time constant
// so loops unroll on every driver.
vec4 gymFbmd( vec3 x, const int octaves ) {
	vec4 sum = vec4( 0.0 );
	float amp = 0.5;
	float freq = 1.0;
	for ( int i = 0; i < 6; i ++ ) {
		if ( i >= octaves ) break;
		vec4 n = gymNoised( x * freq + float( i ) * 17.13 );
		sum += amp * vec4( n.x, n.yzw * freq );
		freq *= 2.03;
		amp *= 0.5;
	}
	return sum;
}

float gymFbm( vec3 x, const int octaves ) { return gymFbmd( x, octaves ).x; }

// 2D cellular (Worley F1) distance, jittered points; returns vec3(F1, cellHash, unused).
vec3 gymWorley2( vec2 p ) {
	vec2 ip = floor( p );
	vec2 fp = fract( p );
	float best = 8.0;
	float id = 0.0;
	for ( int y = - 1; y <= 1; y ++ ) {
		for ( int x = - 1; x <= 1; x ++ ) {
			vec2 o = vec2( float( x ), float( y ) );
			vec2 h = gymHash22( ip + o );
			vec2 r = o + h - fp;
			float d = dot( r, r );
			if ( d < best ) { best = d; id = gymHash12( ip + o + 0.5 * 91.7 ); }
		}
	}
	return vec3( sqrt( best ), id, 0.0 );
}

// 3D cellular (Worley F1), 27-cell search; returns vec2(F1, cellHash).
vec2 gymWorley3( vec3 p ) {
	vec3 ip = floor( p );
	vec3 fp = fract( p );
	float best = 8.0;
	float id = 0.0;
	for ( int z = - 1; z <= 1; z ++ )
	for ( int y = - 1; y <= 1; y ++ )
	for ( int x = - 1; x <= 1; x ++ ) {
		vec3 o = vec3( float( x ), float( y ), float( z ) );
		vec3 h = gymHash33( ip + o ) * 0.5 + 0.5;
		vec3 r = o + h - fp;
		float d = dot( r, r );
		if ( d < best ) { best = d; id = gymHash13( ip + o + 53.0 ); }
	}
	return vec2( sqrt( best ), id );
}

#endif
`;
