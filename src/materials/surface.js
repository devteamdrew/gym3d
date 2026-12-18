// The shared "gym surface" shader: one set of composable, #define-switched
// surface features injected into MeshStandard/MeshPhysical materials.
// Each material factory (powderCoat.js, metal.js, ...) picks features + params.
//
// Features (spec.features keys):
//   roughVar  low-frequency roughness variation         { amount, scale }
//   tintVar   low-frequency albedo variation            { amount, scale }
//   micro     micro-normal noise (orange peel, grain)   { scale, strength, roughBoost }
//   wear      curvature-driven edge wear                { amount, color, roughness, metalness, curvature:[lo,hi], scale }
//   knurl     diamond knurl normal on a cylinder        { axis, origin, radius, pitch, depth, flat, bands:[[a,b],[c,d]], roughness, cavity }
//   lines     fine parallel machining lines             { dir, freq, strength }
//   flecks    3D (or 2D on floors) Worley flecks        { scale, density, size, color, planar }
//   tiles     floor tile seams on object XZ             { size, seam, bevel, variation }

import * as THREE from 'three';
import { extendMaterial } from '../shaders/inject.js';

const SURFACE_PARS = /* glsl */ `
uniform vec3 uGymSeed;
#ifdef GYM_ROUGH_VAR
uniform vec2 uRoughVar; // amount, scale
#endif
#ifdef GYM_TINT_VAR
uniform vec2 uTintVar; // amount, scale
#endif
#ifdef GYM_MICRO
uniform vec3 uMicro; // scale, strength(slope), roughBoost
#endif
#ifdef GYM_WEAR
uniform float uWear;
uniform vec3 uWearColor;
uniform vec4 uWearParams; // roughness, metalness, scale, unused
uniform vec2 uWearCurv;
#endif
#ifdef GYM_KNURL
uniform vec3 uKnurlAxis;
uniform vec3 uKnurlOrigin;
uniform vec4 uKnurl;      // radius, pitchAround, pitchAlong, depth(m)
uniform vec4 uKnurlBands; // [x,y] and [z,w] along-axis ranges (object metres)
uniform vec3 uKnurlLook;  // flat(0..1, 1 = sharp peaks), roughness, cavity darkening
#endif
#ifdef GYM_LINES
uniform vec3 uLineDir;
uniform vec2 uLines; // freq (rad/m), strength (slope)
#endif
#ifdef GYM_FLECKS
uniform vec4 uFleck;      // scale, density, size, unused
uniform vec3 uFleckColor;
#endif
#ifdef GYM_TILES
uniform vec4 uTiles;      // size, seam, bevel, variation
#endif
`;

const SURFACE_MAIN = /* glsl */ `
vec3 gymP = vGymObjPos + uGymSeed;

#ifdef GYM_ROUGH_VAR
	roughnessFactor += gymFbm( gymP * uRoughVar.y, 3 ) * uRoughVar.x;
#endif

#ifdef GYM_TINT_VAR
	diffuseColor.rgb *= 1.0 + gymFbm( gymP * uTintVar.y + 3.7, 3 ) * uTintVar.x;
#endif

#ifdef GYM_TILES
{
	vec2 tp = vGymObjPos.xz / uTiles.x;
	vec2 tid = floor( tp );
	vec2 tf = fract( tp );
	vec2 de = min( tf, 1.0 - tf ) * uTiles.x;
	float edgeDist = min( de.x, de.y );
	float th = gymHash12( tid + 7.0 );
	diffuseColor.rgb *= 1.0 + ( th - 0.5 ) * uTiles.w;
	roughnessFactor += ( gymHash12( tid + 3.0 ) - 0.5 ) * 0.06;
	float aa = max( fwidth( edgeDist ), 1e-5 );
	float seam = 1.0 - smoothstep( uTiles.y * 0.5 - aa, uTiles.y * 0.5 + aa, edgeDist );
	float fade = gymDetailFade2( vGymObjPos.xz / max( uTiles.z, 1e-4 ) * 0.25 );
	float bev = 1.0 - clamp( ( edgeDist - uTiles.y * 0.5 ) / uTiles.z, 0.0, 1.0 );
	vec2 dir = ( de.x < de.y ) ? vec2( tf.x < 0.5 ? - 1.0 : 1.0, 0.0 ) : vec2( 0.0, tf.y < 0.5 ? - 1.0 : 1.0 );
	float slope = 0.9 * bev * bev * fade * ( 1.0 - seam );
	normal = gymPerturb( normal, vec3( - dir.x, 0.0, - dir.y ) * slope, normalMatrix );
	diffuseColor.rgb *= mix( 1.0, 0.35, seam );
	roughnessFactor = mix( roughnessFactor, 1.0, seam );
}
#endif

#ifdef GYM_FLECKS
{
	float coverage = uFleck.y * 3.14159 * uFleck.z * uFleck.z * 0.6;
	#ifdef GYM_FLECKS_PLANAR
		vec3 w = gymWorley2( vGymObjPos.xz * uFleck.x + uGymSeed.xz );
		float f = ( 1.0 - smoothstep( uFleck.z * 0.75, uFleck.z, w.x ) ) * step( 1.0 - uFleck.y, w.y );
		float fade = gymDetailFade2( vGymObjPos.xz * uFleck.x );
		float tone = w.y;
	#else
		vec2 w = gymWorley3( gymP * uFleck.x );
		float f = ( 1.0 - smoothstep( uFleck.z * 0.75, uFleck.z, w.x ) ) * step( 1.0 - uFleck.y, w.y );
		float fade = gymDetailFade( gymP, uFleck.x );
		float tone = w.y;
	#endif
	float m = mix( coverage, f, fade );
	diffuseColor.rgb = mix( diffuseColor.rgb, uFleckColor * ( 0.75 + 0.5 * tone ), m );
	roughnessFactor -= 0.05 * m;
}
#endif

#ifdef GYM_MICRO
{
	float fade = gymDetailFade( gymP, uMicro.x );
	if ( fade > 0.0 ) {
		vec3 mp = gymP * uMicro.x;
		vec4 n1 = gymNoised( mp );
		vec4 n2 = gymNoised( mp * 2.37 + 11.0 );
		vec3 grad = ( n1.yzw + 0.45 * 2.37 * n2.yzw ) * ( uMicro.y * fade );
		normal = gymPerturb( normal, grad, normalMatrix );
		#ifdef USE_CLEARCOAT
			clearcoatNormal = gymPerturb( clearcoatNormal, grad, normalMatrix );
		#endif
	}
	roughnessFactor += uMicro.z * ( 1.0 - fade );
}
#endif

#ifdef GYM_LINES
{
	float lp = dot( gymP, uLineDir ) * uLines.x + gymNoise( gymP * 60.0 ) * 1.5;
	float fade = gymDetailFade( gymP, uLines.x * 0.159 );
	vec3 grad = uLineDir * ( cos( lp ) * uLines.y * fade );
	normal = gymPerturb( normal, grad, normalMatrix );
	roughnessFactor += 0.06 * ( 1.0 - fade );
}
#endif

#ifdef GYM_KNURL
{
	vec3 rel = vGymObjPos - uKnurlOrigin;
	float ax = dot( rel, uKnurlAxis );
	vec3 radial = rel - ax * uKnurlAxis;
	vec3 ref = abs( uKnurlAxis.y ) < 0.9 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 );
	vec3 b1 = normalize( cross( uKnurlAxis, ref ) );
	vec3 b2 = cross( uKnurlAxis, b1 );
	float ang = atan( dot( radial, b2 ), dot( radial, b1 ) );
	vec3 et = normalize( cross( uKnurlAxis, radial ) + 1e-6 );
	float s = ang * uKnurl.x;
	vec2 kc = vec2( s / uKnurl.y + ax / uKnurl.z, s / uKnurl.y - ax / uKnurl.z );
	vec2 fr = fract( kc ) - 0.5;
	vec2 tri = 1.0 - 2.0 * abs( fr );
	float h = min( tri.x, tri.y );
	// band-limited facet slopes: the pyramid facets' slope flips are box-filtered
	// over the pixel footprint (in cell units), so the knurl never moires
	float footprint = length( fwidth( vGymObjPos ) ) / min( uKnurl.y, uKnurl.z );
	float hw = clamp( footprint, 0.03, 0.5 );
	vec2 sfr = clamp( fr / hw, - 1.0, 1.0 ) * clamp( ( 0.5 - abs( fr ) ) / hw, 0.0, 1.0 );
	float wsel = smoothstep( - hw, hw, tri.y - tri.x ); // 1 where the x-ridge is the lower one
	vec2 dhdk = - 2.0 * vec2( sfr.x * wsel, sfr.y * ( 1.0 - wsel ) );
	dhdk *= 1.0 - smoothstep( uKnurlLook.x - hw, uKnurlLook.x + hw, h ); // flat tops
	h = min( h, uKnurlLook.x );
	float dhds = ( dhdk.x + dhdk.y ) / uKnurl.y;
	float dhda = ( dhdk.x - dhdk.y ) / uKnurl.z;
	float band = 0.0;
	float edgeSoft = 0.15 * min( uKnurl.y, uKnurl.z );
	band = max( band, smoothstep( uKnurlBands.x - edgeSoft, uKnurlBands.x + edgeSoft, ax ) * ( 1.0 - smoothstep( uKnurlBands.y - edgeSoft, uKnurlBands.y + edgeSoft, ax ) ) );
	band = max( band, smoothstep( uKnurlBands.z - edgeSoft, uKnurlBands.z + edgeSoft, ax ) * ( 1.0 - smoothstep( uKnurlBands.w - edgeSoft, uKnurlBands.w + edgeSoft, ax ) ) );
	// faceted pyramids alias fast: fade to the averaged look well before Nyquist
	float fade = 1.0 - smoothstep( 0.15, 0.6, footprint );
	vec3 grad = uKnurl.w * ( dhds * et + dhda * uKnurlAxis ) * ( band * fade );
	normal = gymPerturb( normal, grad, normalMatrix );
	float hn = h / max( uKnurlLook.x, 1e-3 );
	float cavityLocal = mix( 1.0 - uKnurlLook.z, 1.0, hn );
	float cavityAvg = 1.0 - uKnurlLook.z * 0.45;
	diffuseColor.rgb *= mix( 1.0, mix( cavityAvg, cavityLocal, fade ), band );
	roughnessFactor = mix( roughnessFactor, uKnurlLook.y, band );
}
#endif

#ifdef GYM_WEAR
{
	float curv = gymCurvature( gymGeomN, - vViewPosition );
	float edge = smoothstep( uWearCurv.x, uWearCurv.y, curv );
	float brk = gymFbm( gymP * uWearParams.z + 5.3, 4 );
	float field = edge * ( 0.6 + 1.2 * brk );
	float t = 1.0 - uWear;
	float mask = smoothstep( t - 0.06, t + 0.06, field ) * step( 0.001, uWear );
	float thin = edge * uWear * 0.5;
	diffuseColor.rgb = mix( diffuseColor.rgb * ( 1.0 + 0.15 * thin ), uWearColor, mask );
	metalnessFactor = mix( metalnessFactor, uWearParams.y, mask );
	roughnessFactor = mix( roughnessFactor, uWearParams.x, mask );
}
#endif
`;

const v3 = ( a, d ) => ( a === undefined ? d.clone() : a.isVector3 ? a.clone() : new THREE.Vector3().fromArray( a ) );
const col = ( c, d ) => new THREE.Color( c === undefined ? d : c );

/**
 * Build a custom gym-surface material plus its plain fallback.
 * @param {object} o
 * @param {'standard'|'physical'} [o.type='standard']
 * @param {object} o.base      plain material params (color, roughness, metalness, clearcoat, ...)
 * @param {object} [o.fallbackBase] overrides for the fallback (mean look of the detail)
 * @param {object} o.features  see header
 * @param {number} [o.seed]    shifts all procedural patterns
 * @param {string} o.name
 */
export function createSurfaceMaterial( o ) {

	const Ctor = o.type === 'physical' ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
	const fallback = new Ctor( { ...o.base, ...( o.fallbackBase || {} ), name: `${o.name} (fallback)` } );
	const material = new Ctor( { ...o.base, name: o.name } );

	const f = o.features || {};
	const defines = {};
	const seed = o.seed ?? 0;
	const uniforms = {
		uGymSeed: { value: new THREE.Vector3( seed * 13.17, seed * 7.31, seed * 3.77 ) },
	};

	if ( f.roughVar ) {

		defines.GYM_ROUGH_VAR = '';
		uniforms.uRoughVar = { value: new THREE.Vector2( f.roughVar.amount ?? 0.08, f.roughVar.scale ?? 6 ) };

	}

	if ( f.tintVar ) {

		defines.GYM_TINT_VAR = '';
		uniforms.uTintVar = { value: new THREE.Vector2( f.tintVar.amount ?? 0.06, f.tintVar.scale ?? 4 ) };

	}

	if ( f.micro ) {

		defines.GYM_MICRO = '';
		uniforms.uMicro = { value: new THREE.Vector3( f.micro.scale ?? 600, f.micro.strength ?? 0.03, f.micro.roughBoost ?? 0.03 ) };

	}

	if ( f.wear ) {

		defines.GYM_WEAR = '';
		uniforms.uWear = { value: f.wear.amount ?? 0.25 };
		uniforms.uWearColor = { value: col( f.wear.color, 0x6b6e72 ) };
		uniforms.uWearParams = { value: new THREE.Vector4( f.wear.roughness ?? 0.35, f.wear.metalness ?? 1.0, f.wear.scale ?? 90, 0 ) };
		const c = f.wear.curvature || [ 45, 150 ];
		uniforms.uWearCurv = { value: new THREE.Vector2( c[ 0 ], c[ 1 ] ) };

	}

	if ( f.knurl ) {

		defines.GYM_KNURL = '';
		const k = f.knurl;
		const radius = k.radius ?? 0.0125;
		const pitch = k.pitch ?? 0.0016;
		// snap the around-pitch so the pattern closes seamlessly around the bar
		const n = Math.max( 3, Math.round( ( 2 * Math.PI * radius ) / pitch ) );
		const pitchAround = ( 2 * Math.PI * radius ) / n;
		const bands = k.bands || [ [ - 1e3, 1e3 ] ];
		const b0 = bands[ 0 ] || [ 0, 0 ];
		const b1 = bands[ 1 ] || [ 0, 0 ];
		uniforms.uKnurlAxis = { value: v3( k.axis, new THREE.Vector3( 1, 0, 0 ) ).normalize() };
		uniforms.uKnurlOrigin = { value: v3( k.origin, new THREE.Vector3() ) };
		uniforms.uKnurl = { value: new THREE.Vector4( radius, pitchAround, k.pitchAlong ?? pitch, k.depth ?? 0.00045 ) };
		uniforms.uKnurlBands = { value: new THREE.Vector4( b0[ 0 ], b0[ 1 ], b1[ 0 ], b1[ 1 ] ) };
		uniforms.uKnurlLook = { value: new THREE.Vector3( k.flat ?? 0.8, k.roughness ?? 0.42, k.cavity ?? 0.45 ) };

	}

	if ( f.lines ) {

		defines.GYM_LINES = '';
		uniforms.uLineDir = { value: v3( f.lines.dir, new THREE.Vector3( 0, 1, 0 ) ).normalize() };
		uniforms.uLines = { value: new THREE.Vector2( ( 2 * Math.PI ) / ( f.lines.spacing ?? 0.0004 ), f.lines.strength ?? 0.02 ) };

	}

	if ( f.flecks ) {

		defines.GYM_FLECKS = '';
		if ( f.flecks.planar ) defines.GYM_FLECKS_PLANAR = '';
		uniforms.uFleck = { value: new THREE.Vector4( f.flecks.scale ?? 250, f.flecks.density ?? 0.25, f.flecks.size ?? 0.35, 0 ) };
		uniforms.uFleckColor = { value: col( f.flecks.color, 0x5a5d60 ) };

	}

	if ( f.tiles ) {

		defines.GYM_TILES = '';
		uniforms.uTiles = { value: new THREE.Vector4( f.tiles.size ?? 1.0, f.tiles.seam ?? 0.0015, f.tiles.bevel ?? 0.004, f.tiles.variation ?? 0.12 ) };

	}

	return extendMaterial( material, {
		name: 'gym-surface',
		uniforms,
		defines,
		fragmentPars: SURFACE_PARS,
		fragmentSurface: SURFACE_MAIN,
		fallback,
	} );

}
