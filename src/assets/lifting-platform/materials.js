// Lifting-platform materials: lacquered hardwood-strip lifting centre and recycled-rubber
// drop-zone wings. Same pattern as src/materials (custom GLSL via extendMaterial +
// a plain MeshPhysical twin for fallback / GLB export).
//
// The finish types `wood` (slot `wood`) and `dropRubber` (slot `rubber`, default) that use these
// factories are declared in src/core/finish.js (FINISH_TYPES). registerPlatformFinishTypes() is
// kept as a no-op for old callers. This file must not import src/core/finish.js (finish.js imports it).
//
// Both shaders work in object space (metres), on the platform's own XZ plane:
//   wood        3.25 in hardwood strips along X with staggered end joints, per-piece tone,
//               warped growth rings (low contrast, faded before they alias), fine pores,
//               hairline seams with a tiny eased edge, satin lacquer (clearcoat);
//               wear: chalk patches + dust (densest in the stance zone), dark shoe-sole
//               scuffs, fine lacquer scratches, dulled lacquer where people stand.
//   dropRubber  crumb-rubber granules (per-granule tone, darker binder gaps, domed micro
//               normal), sparse grey EPDM flecks, soft sheen; wear: polished grey plate-drop
//               scuffs where 450 mm plates land (|x| 0.62..0.95 m, elongated along Z),
//               scattered slide marks, chalk dust near the wood.
import * as THREE from 'three';
import { extendMaterial } from '../../shaders/inject.js';

// ---- shared GLSL: thin curved streaks scattered on a jittered grid ------------------------
const STREAKS_GLSL = /* glsl */ `
// returns vec2( mask 0..1, per-streak random 0..1 ). p in metres on the plane.
// cell = grid size, lenR = length range, width = full line width (m), density = 0..1 of cells.
vec2 pwStreaks( vec2 p, float cell, vec2 lenR, float width, float density, float seed ) {
	vec2 id = floor( p / cell );
	float best = 0.0;
	float tone = 0.0;
	for ( int j = - 1; j <= 1; j ++ ) {
		for ( int i = - 1; i <= 1; i ++ ) {
			vec2 c = id + vec2( float( i ), float( j ) );
			float h3 = gymHash12( c + vec2( seed + 7.0, 3.0 ) );
			if ( h3 > density ) continue;
			vec2 h = gymHash22( c + vec2( seed, 0.0 ) );
			vec2 ctr = ( c + h ) * cell;
			float ang = gymHash12( c + vec2( seed + 19.0, 11.0 ) ) * 3.14159265;
			vec2 d = vec2( cos( ang ), sin( ang ) );
			vec2 r = p - ctr;
			float al = dot( r, d );
			float ac = dot( r, vec2( - d.y, d.x ) );
			ac += al * al * ( h.x - 0.5 ) * 3.0; // gentle curve
			float len = mix( lenR.x, lenR.y, h.y ) * 0.5;
			float aw = max( width, fwidth( ac ) * 1.2 );
			float m = ( 1.0 - smoothstep( len * 0.55, len, abs( al ) ) )
				* ( 1.0 - smoothstep( aw * 0.25, aw * 0.5, abs( ac ) ) ) * ( width / aw );
			m *= 1.0 - 0.6 * abs( al ) / len; // tapered ends
			if ( m > best ) { best = m; tone = h3 / max( density, 1e-4 ); }
		}
	}
	return vec2( best, tone );
}
`;

// ---- wood -------------------------------------------------------------------------------------
const WOOD_PARS = /* glsl */ `
uniform vec3 uGymSeed;
uniform float uWear;
uniform vec4 uWood;   // board width (m), seam half-width (m), ring contrast, piece tone variation
uniform vec4 uStance; // stance centre x, z, radius x, radius z (where lifters stand: chalk, dull lacquer)
float gymCoatK = 1.0;
${STREAKS_GLSL}
`;

const WOOD_MAIN = /* glsl */ `
{
	vec3 P = vGymObjPos;
	vec2 q = P.xz;
	float sd = uGymSeed.x;
	float bw = uWood.x;
	vec3 col = diffuseColor.rgb;

	// strips run along X (the bar direction), staggered end joints
	float bz = q.y / bw;
	float bi = floor( bz );
	float bf = fract( bz );
	float blen = mix( 1.5, 3.4, gymHash12( vec2( bi, 11.0 + sd ) ) );
	float bx = ( q.x + gymHash12( vec2( bi, 3.0 + sd ) ) * 4.0 ) / blen;
	float pIdx = floor( bx );
	float pf = fract( bx );
	vec2 pid = vec2( bi * 17.0 + pIdx, 23.0 + sd );
	float pr = gymHash12( pid );
	float pr2 = gymHash12( pid + vec2( 0.0, 40.0 ) );

	// per-piece tone and warmth (hardwood strips are sorted, so variation stays modest)
	col *= 1.0 + ( pr - 0.5 ) * uWood.w;
	col *= mix( vec3( 1.0 ), vec3( 1.04, 0.985, 0.93 ), pr2 );

	// growth rings: across the strip (z), gently warped along the strip; contrast wanders
	float lz = ( bf - 0.5 ) * bw;
	float px = q.x + pr * 13.0;
	float warp = gymFbm( vec3( px * 0.8, lz * 3.0, pr * 31.0 ), 3 );
	float warp2 = gymNoise( vec3( px * 5.0, lz * 24.0, pr2 * 17.0 ) );
	// cathedral arches: the ring field bows across the strip, so lines wander instead of
	// running ruler-straight; ring spacing itself breathes along the strip
	float bow = sin( px * ( 7.0 + 8.0 * pr2 ) + pr * 6.28 ) * ( 0.006 + 0.01 * pr ) * ( 0.5 + 0.5 * sin( px * 2.3 + pr2 * 9.0 ) )
		+ 0.008 * gymNoise( vec3( px * 4.0, pr * 11.0, 2.0 ) );
	float spacing = 1.0 + 0.35 * gymNoise( vec3( px * 2.2, lz * 3.0, pr * 13.0 ) );
	float rc = ( lz + bow + warp * 0.014 + warp2 * 0.002 ) * 190.0 * spacing + pr * 40.0;
	float ring = fract( rc );
	float late = smoothstep( 0.35, 0.75, ring ) * ( 1.0 - smoothstep( 0.78, 1.0, ring ) );
	float rf = gymDetailFade( P, 190.0 * 1.4 );
	late = mix( 0.25, late, rf );
	float amp = uWood.z * ( 0.25 + 0.75 * smoothstep( - 0.5, 0.6, gymNoise( vec3( px * 1.1, lz * 7.0, pr * 5.0 ) ) ) );
	amp *= mix( 0.35, 1.0, step( 0.7, abs( vGymObjNormal.y ) / max( length( vGymObjNormal ), 1e-5 ) ) );
	col *= 1.0 - late * amp;
	col *= mix( vec3( 1.0 ), vec3( 0.97, 0.94, 0.9 ), late * amp * 3.0 ); // latewood slightly warmer

	// figure: soft streaks along the strip at 1-3 cm scale (what reads as grain from a few
	// metres away), irregular so it never becomes a uniform stripe pattern
	float fig = gymFbm( vec3( px * 0.7, lz * 55.0 + warp * 2.0, pr * 3.0 + 1.7 ), 3 );
	col *= 1.0 + 0.11 * fig * ( 0.6 + 0.8 * pr2 );
	float stk = gymNoise( vec3( px * 1.6, lz * 140.0 + warp * 4.0, pr * 7.0 ) );
	col *= 1.0 - 0.07 * smoothstep( 0.15, 0.75, stk ) * gymDetailFade( P, 140.0 );

	// fine pores / ray flecks: short dashes along the strip
	float pore = gymNoise( vec3( px * 40.0, lz * 850.0, pr * 9.0 ) );
	pore = smoothstep( 0.42, 0.72, pore ) * gymDetailFade( P, 850.0 );
	col *= 1.0 - 0.07 * pore;
	// soft mottling across the whole centre
	col *= 1.0 + 0.045 * gymFbm( vec3( q * 2.6, 4.2 + sd ), 3 );

	// hairline seams between strips and at end joints, with a tiny eased edge
	float dz = min( bf, 1.0 - bf ) * bw;
	float dx = min( pf, 1.0 - pf ) * blen;
	float sw = uWood.y;
	float aaz = max( fwidth( dz ), 1e-6 ), aax = max( fwidth( dx ), 1e-6 );
	float seamZ = ( 1.0 - smoothstep( sw - aaz, sw + aaz, dz ) ) * min( 1.0, 2.0 * sw / aaz );
	float seamX = ( 1.0 - smoothstep( sw - aax, sw + aax, dx ) ) * min( 1.0, 2.0 * sw / aax );
	float seam = clamp( max( seamZ, seamX * 0.8 ), 0.0, 1.0 );
	float upTop = step( 0.7, abs( vGymObjNormal.y ) / max( length( vGymObjNormal ), 1e-5 ) );
	seam *= upTop;
	col *= 1.0 - 0.5 * seam;
	roughnessFactor = mix( roughnessFactor, 0.8, seam );
	gymCoatK *= 1.0 - 0.7 * seam;
	{
		float eb = 0.0009;
		float ez = 1.0 - clamp( ( dz - sw ) / eb, 0.0, 1.0 );
		float ex = 1.0 - clamp( ( dx - sw ) / eb, 0.0, 1.0 );
		float f = gymDetailFade2( q / eb * 0.3 ) * upTop * ( 1.0 - seam );
		vec3 g = vec3( ( pf < 0.5 ? 1.0 : - 1.0 ) * ex * ex, 0.0, ( bf < 0.5 ? 1.0 : - 1.0 ) * ez * ez ) * ( 0.35 * f );
		normal = gymPerturb( normal, - g, normalMatrix );
	}

	// ---- wear --------------------------------------------------------------------------
	float W = uWear;
	vec2 sr = ( q - uStance.xy ) / uStance.zw;
	float stance = exp( - dot( sr, sr ) );
	// chalk: blotches (densest where lifters stand) + fine dust; settles in the seams
	float cN = gymFbm( vec3( q * 4.5, 9.1 + sd ), 4 ) * 0.5 + 0.5;
	float cF = gymFbm( vec3( q * 38.0, 2.3 + sd ), 3 ) * 0.5 + 0.5;
	float cS = gymNoise( vec3( q * 140.0, 5.5 + sd ) ) * 0.5 + 0.5; // powder speckle
	float chalk = smoothstep( 0.6, 0.78, cN + 0.2 * stance ) * ( 0.25 + 0.75 * cF ) * mix( 1.0, smoothstep( 0.25, 0.7, cS ), gymDetailFade( P, 140.0 ) * 0.8 );
	chalk *= clamp( W * 1.5, 0.0, 1.0 ) * ( 0.3 + 0.7 * stance );
	chalk += W * 0.07 * ( 0.5 + 0.5 * gymFbm( vec3( q * 1.7, 1.7 + sd ), 2 ) );
	chalk += seam * W * 0.6;
	chalk = clamp( chalk, 0.0, 0.85 );
	col = mix( col, vec3( 0.74, 0.74, 0.72 ), chalk * 0.7 );
	roughnessFactor = mix( roughnessFactor, 0.95, chalk );
	gymCoatK *= 1.0 - chalk;

	// dark shoe-sole scuffs (rubber transfer), short curved marks
	vec2 sc = pwStreaks( q, 0.1, vec2( 0.025, 0.07 ), 0.004, clamp( W * ( 0.1 + 0.7 * stance ), 0.0, 0.7 ), 31.0 + sd );
	col *= 1.0 - 0.35 * sc.x * ( 0.4 + 0.6 * sc.y ) * upTop;
	roughnessFactor = mix( roughnessFactor, 0.72, sc.x * upTop );
	gymCoatK *= 1.0 - 0.6 * sc.x * upTop;

	// fine lacquer scratches: rougher, slightly lighter hairlines
	vec2 sk = pwStreaks( q, 0.05, vec2( 0.04, 0.18 ), 0.0004, clamp( W * 0.8, 0.0, 0.8 ), 57.0 + sd );
	float skm = sk.x * upTop * gymDetailFade( P, 400.0 );
	roughnessFactor = mix( roughnessFactor, 0.78, skm );
	gymCoatK *= 1.0 - 0.85 * skm;
	col = mix( col, col * 1.06 + 0.01, skm * 0.4 );

	// lacquer dulled where people stand and turn
	gymCoatK *= 1.0 - 0.5 * W * stance;
	roughnessFactor += 0.14 * W * stance;

	diffuseColor.rgb = col;
	roughnessFactor = clamp( roughnessFactor, 0.05, 1.0 );
}
`;

/**
 * Lacquered hardwood-strip lifting surface.
 * @param {object} [p]
 * @param {THREE.ColorRepresentation} [p.color=0xd2b083]  mean wood colour (maple)
 * @param {number} [p.roughness=0.46]  wood under the lacquer
 * @param {number} [p.lacquer=0.55]    clearcoat amount (satin lacquer)
 * @param {number} [p.wear=0.35]       0..1 chalk + scuffs
 * @param {number} [p.boardWidth]      strip width (m), default 3.25 in
 * @param {number} [p.grain=0.16]      growth-ring contrast
 * @param {number} [p.toneVar=0.12]    per-strip tone variation
 * @param {number[]} [p.stance]        [x, z, rx, rz] stance zone (m)
 * @param {number} [p.seed=0]
 */
export function createPlatformWoodMaterial( p = {} ) {

	const color = new THREE.Color( p.color ?? 0xb47c42 );
	const roughness = p.roughness ?? 0.56;
	const lacquer = p.lacquer ?? 0.3;
	const base = { color, roughness, metalness: 0, clearcoat: lacquer, clearcoatRoughness: 0.4 };
	const fallback = new THREE.MeshPhysicalMaterial( { ...base, roughness: Math.min( 1, roughness + 0.06 ), clearcoat: lacquer * 0.7, name: 'platform-wood (fallback)' } );
	const mat = new THREE.MeshPhysicalMaterial( { ...base, name: 'platform-wood' } );
	const seed = p.seed ?? 0;
	const st = p.stance ?? [ 0.0, 0.05, 0.42, 0.32 ];
	return extendMaterial( mat, {
		name: 'platform-wood',
		uniforms: {
			uGymSeed: { value: new THREE.Vector3( seed * 13.17, seed * 7.31, seed * 3.77 ) },
			uWear: { value: p.wear ?? 0.35 },
			uWood: { value: new THREE.Vector4( p.boardWidth ?? 3.25 * 0.0254, 0.00018, p.grain ?? 0.16, p.toneVar ?? 0.2 ) },
			uStance: { value: new THREE.Vector4( ...st ) },
		},
		fragmentPars: WOOD_PARS,
		fragmentSurface: WOOD_MAIN,
		fragmentReplace: {
			'#include <lights_physical_fragment>': '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n\tmaterial.clearcoat *= clamp( gymCoatK, 0.0, 1.0 );\n#endif',
		},
		fallback,
	} );

}

// ---- drop-zone rubber -------------------------------------------------------------------------
const RUB_PARS = /* glsl */ `
uniform vec3 uGymSeed;
uniform float uWear;
uniform vec4 uRub;   // granule cells per metre, EPDM fleck density, scuff zone inner |x|, outer |x|
uniform vec4 uDrop;  // scuff band half-depth in z, wood half-length, unused, unused
float gymSheenK = 1.0;
${STREAKS_GLSL}
`;

const RUB_MAIN = /* glsl */ `
{
	vec3 P = vGymObjPos;
	vec3 an = abs( vGymObjNormal );
	bool top = an.y > max( an.x, an.z );
	vec2 q = top ? P.xz : ( an.x > an.z ? P.zy : P.xy );
	float sd = uGymSeed.x;
	vec3 col = diffuseColor.rgb;

	// crumb granules: per-granule tone (black and charcoal crumb), darker binder between them
	float gs = uRub.x;
	vec2 gq = q * gs + uGymSeed.xz + 0.35 * vec2( gymNoise( vec3( q * gs * 0.35, 1.0 ) ), gymNoise( vec3( q * gs * 0.35, 9.0 ) ) );
	vec3 w1 = gymWorley2( gq );
	float gf = gymDetailFade2( q * gs );
	float gran = mix( 0.62, 1.55, w1.y * w1.y ) * ( 1.0 - 0.38 * smoothstep( 0.45, 0.85, w1.x ) );
	col *= mix( 1.0, gran, gf );
	// medium-scale crumb clusters (visible from further away)
	col *= 1.0 + 0.14 * gymFbm( vec3( q * gs * 0.1, 3.3 + sd ), 2 ) * gymDetailFade2( q * gs * 0.1 );
	// sparse irregular grey EPDM flecks
	vec2 fq = q * gs * 0.45 + uGymSeed.xz + 31.0;
	vec2 fw = fq + 0.45 * vec2( gymNoise( vec3( fq * 0.9, 4.0 ) ), gymNoise( vec3( fq * 0.9, 7.0 ) ) )
		+ 0.22 * vec2( gymNoise( vec3( fq * 3.1, 2.0 ) ), gymNoise( vec3( fq * 3.1, 5.0 ) ) );
	vec3 w2 = gymWorley2( fw );
	float fl = step( 1.0 - uRub.y, w2.y ) * ( 1.0 - smoothstep( 0.1, 0.19, w2.x ) );
	float fm = mix( uRub.y * 0.15, fl, gymDetailFade2( q * gs * 0.45 ) );
	col = mix( col, vec3( 0.022, 0.0225, 0.023 ) * ( 0.7 + 0.6 * fract( w2.y * 13.7 ) ), fm );
	roughnessFactor += ( w1.y - 0.5 ) * 0.12 * gf;
	// domed granule micro-normal
	{
		float mf = gymDetailFade( P, gs * 1.3 );
		if ( mf > 0.0 ) {
			vec4 nd = gymNoised( P * gs * 1.3 + uGymSeed );
			normal = gymPerturb( normal, nd.yzw * ( 0.2 * mf ), normalMatrix );
		}
		roughnessFactor += 0.05 * ( 1.0 - mf );
	}
	// large soft tone drift (no two wings identical)
	col *= 1.0 + 0.07 * gymFbm( vec3( q * 0.9, 7.7 + sd ), 2 );

	// ---- wear ----------------------------------------------------------------------------
	float W = uWear;
	float tp = top ? 1.0 : 0.0;
	float ax = abs( P.x );
	float zone = smoothstep( uRub.z - 0.05, uRub.z + 0.03, ax ) * ( 1.0 - smoothstep( uRub.w - 0.06, uRub.w + 0.05, ax ) )
		* ( 1.0 - smoothstep( uDrop.x * 0.45, uDrop.x, abs( P.z ) ) );
	// plate-drop scuffs: polished, slightly grey smears, long along Z (plate rims roll / bounce
	// that way), broken up so they read as many overlapping marks, not a cloud
	float s1 = gymFbm( vec3( P.x * 45.0, P.z * 6.0, 3.0 + sd ), 3 );
	float s2 = gymNoise( vec3( P.x * 300.0, P.z * 18.0, 8.0 + sd ) );
	float s3 = gymNoise( vec3( P.x * 90.0, P.z * 40.0, 2.0 + sd ) );
	float scuff = smoothstep( 0.05, 0.45, s1 + 0.3 * s2 ) * smoothstep( - 0.3, 0.4, s3 ) * zone * clamp( W * 1.4, 0.0, 1.0 ) * tp;
	col = mix( col, vec3( 0.02, 0.0205, 0.021 ), scuff * 0.55 );
	roughnessFactor = mix( roughnessFactor, 0.55, scuff * 0.75 );
	gymSheenK *= 1.0 - 0.4 * scuff;
	// shoe / slide marks: short soft-edged polished smudges anywhere on the wing
	vec2 sl = pwStreaks( P.xz, 0.13, vec2( 0.04, 0.11 ), 0.01, clamp( W * 0.18, 0.0, 0.3 ), 93.0 + sd );
	float slm = sl.x * tp;
	roughnessFactor = mix( roughnessFactor, 0.6, slm * 0.6 );
	col *= 1.0 + 0.25 * slm;
	// chalk dust tracked onto the rubber next to the wood (faint: dust on black reads strong)
	float nearW = 1.0 - smoothstep( uDrop.y + 0.02, uDrop.y + 0.25, ax );
	float cd = smoothstep( 0.6, 0.9, gymFbm( vec3( P.xz * 6.0, 4.4 + sd ), 3 ) * 0.5 + 0.5 + 0.2 * nearW ) * ( 0.5 + 0.5 * gymNoise( vec3( P.xz * 60.0, 1.0 ) ) );
	cd *= W * ( 0.15 + 0.85 * nearW ) * tp;
	col = mix( col, vec3( 0.22, 0.22, 0.215 ), clamp( cd, 0.0, 1.0 ) * 0.12 );
	roughnessFactor = mix( roughnessFactor, 0.95, clamp( cd, 0.0, 1.0 ) * 0.4 );

	diffuseColor.rgb = col;
	roughnessFactor = clamp( roughnessFactor, 0.08, 1.0 );
}
`;

/**
 * Recycled crumb-rubber drop-zone surface with a soft sheen.
 * @param {object} [p]
 * @param {THREE.ColorRepresentation} [p.color=0x161718]
 * @param {number} [p.roughness=0.8]
 * @param {number} [p.sheen=0.5]
 * @param {number} [p.wear=0.35]     0..1 plate-drop scuffs, slide marks, chalk dust
 * @param {number} [p.granules=420]  crumb cells per metre (~2.4 mm granules)
 * @param {number} [p.flecks=0.05]   fraction of fleck cells (grey EPDM)
 * @param {number[]} [p.dropZone]    [inner |x|, outer |x|, z half-depth] of the plate landing band (m)
 * @param {number} [p.woodHalf]      half length of the wood centre (m), for chalk near the wood
 * @param {number} [p.seed=0]
 */
export function createDropRubberMaterial( p = {} ) {

	const color = new THREE.Color( p.color ?? 0x161718 );
	const roughness = p.roughness ?? 0.9;
	const sheen = p.sheen ?? 0.2;
	const sheenColor = color.clone().lerp( new THREE.Color( 0xffffff ), 0.12 );
	const base = { color, roughness, metalness: 0, sheen, sheenRoughness: 0.7, sheenColor };
	const fallback = new THREE.MeshPhysicalMaterial( { ...base, roughness: Math.min( 1, roughness + 0.04 ), name: 'platform-rubber (fallback)' } );
	const mat = new THREE.MeshPhysicalMaterial( { ...base, name: 'platform-rubber' } );
	const seed = p.seed ?? 0;
	const dz = p.dropZone ?? [ 0.62, 0.95, 0.42 ];
	return extendMaterial( mat, {
		name: 'platform-rubber',
		uniforms: {
			uGymSeed: { value: new THREE.Vector3( seed * 13.17, seed * 7.31, seed * 3.77 ) },
			uWear: { value: p.wear ?? 0.35 },
			uRub: { value: new THREE.Vector4( p.granules ?? 400, p.flecks ?? 0.025, dz[ 0 ], dz[ 1 ] ) },
			uDrop: { value: new THREE.Vector4( dz[ 2 ], p.woodHalf ?? 0.55, 0, 0 ) },
		},
		fragmentPars: RUB_PARS,
		fragmentSurface: RUB_MAIN,
		fragmentReplace: {
			'#include <lights_physical_fragment>': '#include <lights_physical_fragment>\n#ifdef USE_SHEEN\n\tmaterial.sheenColor *= clamp( gymSheenK, 0.0, 1.0 );\n#endif',
		},
		fallback,
	} );

}

// ---- finish types -------------------------------------------------------------------------------
/** Wood colour swatches = the wood presets: light birch, maple (default), oak, walnut, dark stain. */
export const WOOD_SWATCHES = { lightBirch: 0xdcc29a, maple: 0xb47c42, oak: 0x9e7444, walnut: 0x8a6240, darkStain: 0x5e3f27 };

/** @deprecated The platform finish types live in src/core/finish.js now; kept as a harmless no-op. */
export function registerPlatformFinishTypes() {}
