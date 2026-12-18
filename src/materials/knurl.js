import * as THREE from 'three';
import { extendMaterial } from '../shaders/inject.js';
import { TURNED_PARS, TURNED_MAIN } from './metal.js';
import { createSurfaceMaterial } from './surface.js';

/**
 * Knurled steel bar: procedural diamond knurl as a true normal pattern on a cylinder
 * (object space, no UVs). The pattern closes seamlessly around the bar.
 * @param {object} [p]
 * @param {number} [p.radius=0.0125]      bar radius in metres (28 mm bar = 0.014)
 * @param {number} [p.density=1]           1 = medium (~1.6 mm pitch); 1.5 = finer, 0.7 = coarser
 * @param {number} [p.pitch]               explicit pitch in metres (overrides density)
 * @param {number[]} [p.axis=[1,0,0]]      bar axis in object space
 * @param {number[]} [p.origin=[0,0,0]]    a point on the axis
 * @param {number[][]} [p.bands]           up to two [start,end] ranges along the axis (metres); default whole bar
 * @param {number} [p.sharpness=0.8]       1 = sharp pyramids (aggressive), 0.5 = flat-topped (passive)
 * @param {'bright'|'black'|'chrome'} [p.finish='bright'] bare steel, black oxide, hard chrome
 * @param {number} [p.seed=0]
 */
export function createKnurlMaterial( p = {} ) {

	const finishes = {
		bright: { color: 0xb9bcc0, roughness: 0.32, knurlRough: 0.45 },
		black: { color: 0x2a2b2d, roughness: 0.38, knurlRough: 0.5 },
		chrome: { color: 0xdfe1e3, roughness: 0.12, knurlRough: 0.22 },
	};
	const f = finishes[ p.finish ?? 'bright' ];
	const pitch = p.pitch ?? 0.0016 / ( p.density ?? 1 );
	return createSurfaceMaterial( {
		name: 'knurl',
		seed: p.seed,
		base: { color: f.color, roughness: f.roughness, metalness: 1 },
		fallbackBase: { roughness: ( f.roughness + f.knurlRough ) * 0.5 + 0.05, color: f.color },
		features: {
			knurl: {
				radius: p.radius ?? 0.0125,
				pitch,
				pitchAlong: pitch,
				depth: 0.32 * pitch,
				axis: p.axis ?? [ 1, 0, 0 ],
				origin: p.origin ?? [ 0, 0, 0 ],
				bands: p.bands,
				flat: p.sharpness ?? 0.8,
				roughness: f.knurlRough,
				cavity: 0.5,
			},
			roughVar: { amount: 0.04, scale: 12 },
		},
	} );

}

// ---------------------------------------------------------------------------
// Barbell shaft: true-geometry-looking diamond knurl by ray marching.
//
// The knurled sections are plain open cylinders at the PEAK radius. In the
// fragment shader the view ray is traced (object space) through the thin shell
// between the peak and valley radius against the analytic knurl height field:
// pyramids from two crossing helical grooves, optionally flat-topped. Hits are
// refined by bisection, shaded with the exact facet normal of the hit point, and
// rays that leave the shell without hitting are discarded, so the silhouette
// of the bar is serrated in a macro shot like real knurl. Where a section ends
// the neighbouring smooth shaft is treated as a solid wall (the knurl is cut
// below the smooth diameter, as on a real bar).
//
// Level of detail is driven by the pixel footprint in knurl cells:
//   < ~0.1 cell/px  full march (parallax, self-occlusion, silhouettes)
//   up to ~0.6      plain facet normals with box-filtered slope flips (no moire)
//   beyond          the averaged look (rougher, cavity-darkened smooth cylinder)

const BK_PARS = /* glsl */ `
uniform vec3 uBkAxis;
uniform vec3 uBkOrigin;
uniform vec4 uBk;        // R (peak radius), pitch around, pitch along, depth
uniform vec4 uBkLook;    // flat (top truncation, 1 = sharp), knurl roughness, cavity, far roughness
uniform vec4 uBkSegs[ 4 ]; // up to 8 knurl intervals along the axis (object metres)
uniform int uBkSegN;
uniform vec3 uBkSeed;   // xy seed, z = top wear (0..1)

void bkBasis( out vec3 b1, out vec3 b2 ) {
	vec3 ref = abs( uBkAxis.y ) < 0.9 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 );
	b1 = normalize( cross( uBkAxis, ref ) );
	b2 = cross( uBkAxis, b1 );
}

vec2 bkCell( float s, float ax ) {
	return vec2( s / uBk.y + ax / uBk.z, s / uBk.y - ax / uBk.z );
}

// 0 in the grooves .. 1 on the (truncated) pyramid tops
// per-pyramid top height: worn pyramids are lower with wider flats
float bkFlat( vec2 kc ) {
	return uBkLook.x * ( 1.0 - uBkSeed.z * gymHash12( floor( kc ) + uBkSeed.xy ) );
}

float bkHeight( vec2 kc ) {
	vec2 tri = 1.0 - 2.0 * abs( fract( kc ) - 0.5 );
	return min( min( tri.x, tri.y ), bkFlat( kc ) ) / uBkLook.x;
}

vec2 bkSegment( float ax ) {
	for ( int i = 0; i < 4; i ++ ) {
		if ( i * 2 >= uBkSegN ) break;
		vec4 s = uBkSegs[ i ];
		if ( ax >= s.x - 2e-4 && ax <= s.y + 2e-4 ) return s.xy;
		if ( i * 2 + 1 < uBkSegN && ax >= s.z - 2e-4 && ax <= s.w + 2e-4 ) return s.zw;
	}
	return vec2( - 1e3, 1e3 );
}

// signed gap between a point (local: x = along axis, yz = across) and the knurled solid
float bkF( vec3 q, vec2 seg ) {
	float rho = length( q.yz );
	if ( q.x < seg.x || q.x > seg.y ) return rho - uBk.x; // smooth neighbour: solid up to R
	float s = atan( q.z, q.y ) * uBk.x;
	return rho - ( uBk.x - uBk.w * ( 1.0 - bkHeight( bkCell( s, q.x ) ) ) );
}
`;

const BK_MAIN = /* glsl */ `
{
	vec3 b1, b2;
	bkBasis( b1, b2 );
	vec3 rel = vGymObjPos - uBkOrigin;
	vec3 q0 = vec3( dot( rel, uBkAxis ), dot( rel, b1 ), dot( rel, b2 ) );
	float pmin = min( uBk.y, uBk.z );
	float fp = length( fwidth( vGymObjPos ) ) / pmin; // knurl cells per pixel
	vec2 seg = bkSegment( q0.x );
	float marchW = 1.0 - smoothstep( 0.07, 0.14, fp );
	vec3 qh = q0;
	bool wall = false;
	if ( marchW > 0.0 ) {
		vec3 vV = isOrthographic ? vec3( 0.0, 0.0, - 1.0 ) : - vViewPosition;
		vec3 dO = normalize( transpose( normalMatrix ) * vV );
		vec3 dq = normalize( vec3( dot( dO, uBkAxis ), dot( dO, b1 ), dot( dO, b2 ) ) );
		vec3 qs = vec3( q0.x, q0.yz * ( uBk.x / max( length( q0.yz ), 1e-6 ) ) );
		float A = dot( dq.yz, dq.yz ), B = dot( qs.yz, dq.yz ), C0 = dot( qs.yz, qs.yz );
		float Rv = uBk.x - uBk.w;
		float tEnd = 0.0;
		bool toInner = false;
		if ( A > 1e-8 ) {
			float disc = B * B - A * ( C0 - Rv * Rv );
			if ( disc > 0.0 ) {
				float t = ( - B - sqrt( disc ) ) / A;
				if ( t > 0.0 ) { tEnd = t; toInner = true; }
			}
			if ( ! toInner ) {
				float disc2 = B * B - A * ( C0 - uBk.x * uBk.x );
				tEnd = max( 0.0, ( - B + sqrt( max( disc2, 0.0 ) ) ) / A );
			}
		}
		// never march further than ~4 cells (grazing rays near the silhouette)
		tEnd = min( tEnd, 4.0 * pmin );
		float tPrev = 0.0, tHit = - 1.0;
		for ( int i = 1; i <= 32; i ++ ) {
			float t = tEnd * float( i ) / 32.0;
			if ( bkF( qs + dq * t, seg ) <= 0.0 ) {
				float lo = tPrev, hi = t;
				for ( int j = 0; j < 7; j ++ ) {
					float m = 0.5 * ( lo + hi );
					if ( bkF( qs + dq * m, seg ) <= 0.0 ) hi = m; else lo = m;
				}
				tHit = hi;
				break;
			}
			tPrev = t;
		}
		if ( tHit < 0.0 ) {
			if ( ! toInner && marchW > 0.5 ) discard;
			tHit = tEnd;
		}
		vec3 qHit = qs + dq * tHit;
		wall = qHit.x < seg.x || qHit.x > seg.y;
		qh = mix( q0, qHit, marchW );
	}

	float ang = atan( qh.z, qh.y );
	vec2 kc = bkCell( ang * uBk.x, qh.x );
	vec2 fr = fract( kc ) - 0.5;
	vec2 tri = 1.0 - 2.0 * abs( fr );
	float hRaw = min( tri.x, tri.y );
	float hw = clamp( fp, 0.012, 0.5 );
	vec2 sfr = clamp( fr / hw, - 1.0, 1.0 ) * clamp( ( 0.5 - abs( fr ) ) / hw, 0.0, 1.0 );
	float wsel = smoothstep( - hw, hw, tri.y - tri.x ); // 1 where the x ridge is the lower one
	vec2 dhdk = - 2.0 * vec2( sfr.x * wsel, sfr.y * ( 1.0 - wsel ) );
	float flatC = bkFlat( kc );
	float topMask = smoothstep( flatC - hw, flatC + hw, hRaw );
	dhdk *= ( 1.0 - topMask ) / uBkLook.x;
	float hn = min( hRaw, flatC ) / uBkLook.x;
	float dhds = ( dhdk.x + dhdk.y ) / uBk.y;
	float dhda = ( dhdk.x - dhdk.y ) / uBk.z;
	float fade = 1.0 - smoothstep( 0.2, 0.65, fp );

	// per-pyramid variation: tiny facet tilt + roughness jitter (rolled, worn tops)
	vec2 cid = floor( kc ) + uBkSeed.xy + 5.3;
	vec2 jit = gymHash22( cid ) - 0.5;
	float rj = gymHash12( cid + 17.0 ) - 0.5;

	vec3 radial = normalize( qh.y * b1 + qh.z * b2 );
	vec3 tang = cross( uBkAxis, radial );
	vec3 nObj = radial - uBk.w * fade * ( ( dhds + jit.x * 0.12 / uBk.y * ( 1.0 - topMask ) ) * tang + ( dhda + jit.y * 0.12 / uBk.z * ( 1.0 - topMask ) ) * uBkAxis );
	if ( wall ) {
		nObj = ( qh.x > seg.y ? - uBkAxis : uBkAxis );
		hn = 0.5;
	}
	normal = normalize( normalMatrix * nObj );

	float cav = uBkLook.z;
	float cavityLocal = mix( 1.0 - cav, 1.0, pow( hn, 0.7 ) );
	float cavityAvg = 1.0 - cav * 0.25;
	diffuseColor.rgb *= mix( cavityAvg, cavityLocal, fade );
	roughnessFactor = mix( uBkLook.w, uBkLook.y + rj * 0.08 - 0.07 * topMask, fade );
}
`;

export const SHAFT_FINISHES = {
	hardChrome: { color: 0xcdd0d2, roughness: 0.22, knurlRough: 0.24, farRough: 0.46, metalness: 1, cavity: 0.5 },
	blackZinc: { color: 0x2d2e31, roughness: 0.3, knurlRough: 0.34, farRough: 0.46, metalness: 1, cavity: 0.45 },
	bareSteel: { color: 0xa9abad, roughness: 0.26, knurlRough: 0.3, farRough: 0.44, metalness: 1, cavity: 0.6 },
	ceramicCoat: { color: 0x37506e, roughness: 0.48, knurlRough: 0.5, farRough: 0.56, metalness: 0, cavity: 0.45 },
};

/**
 * Barbell shaft steel: smooth (turned) or ray-marched diamond knurl.
 * @param {object} [p]
 * @param {boolean} [p.knurl=true]      false = smooth shaft sections / knurl-mark rings
 * @param {number} [p.radius=0.014]     PEAK (nominal) radius of the shaft in metres
 * @param {number} [p.pitch=0.0012]     diamond diagonal (around and along) in metres
 * @param {number} [p.depth]            groove depth in metres (default 0.33 * pitch)
 * @param {number} [p.flat=0.85]        pyramid top truncation, 1 = sharp points
 * @param {number[][]} [p.segments]     knurl intervals [[a0,a1],...] along the axis (<= 8); the mesh must match
 * @param {number[]} [p.axis=[1,0,0]]
 * @param {number[]} [p.origin=[0,0,0]]
 * @param {'hardChrome'|'blackZinc'|'ceramicCoat'|'bareSteel'} [p.finish='hardChrome']
 * @param {number} [p.color]            overrides the finish colour (ceramicCoat colour)
 * @param {number} [p.roughness]        overrides the smooth roughness
 * @param {number} [p.wear=0.14]       random pyramid-top wear (lower, wider flats)
 * @param {number} [p.seed=0]
 */
export function createBarbellShaftMaterial( p = {} ) {

	const fin = SHAFT_FINISHES[ p.finish ?? 'hardChrome' ] ?? SHAFT_FINISHES.hardChrome;
	const color = p.color ?? fin.color;
	const knurl = p.knurl !== false;
	const R = p.radius ?? 0.014;
	const pitch = p.pitch ?? 0.0012;
	const n = Math.max( 3, Math.round( ( 2 * Math.PI * R ) / pitch ) );
	const pitchAround = ( 2 * Math.PI * R ) / n; // closes seamlessly around the bar
	const depth = p.depth ?? 0.33 * pitch;
	const baseRough = p.roughness ?? fin.roughness;
	const name = `barbell-shaft-${knurl ? 'knurl' : 'smooth'}-${p.finish ?? 'hardChrome'}`;
	const params = { name, color, roughness: baseRough, metalness: fin.metalness };
	const material = new THREE.MeshStandardMaterial( params );
	const fallback = new THREE.MeshStandardMaterial( {
		...params,
		name: `${name} (fallback)`,
		color: knurl ? new THREE.Color( color ).multiplyScalar( 1 - fin.cavity * 0.42 ) : color,
		roughness: knurl ? fin.farRough : baseRough + 0.02,
	} );
	const seed = p.seed ?? 0;
	const axis = new THREE.Vector3().fromArray( p.axis ?? [ 1, 0, 0 ] ).normalize();
	const origin = new THREE.Vector3().fromArray( p.origin ?? [ 0, 0, 0 ] );
	const uniforms = {
		uTnAxis: { value: axis },
		uTnOrigin: { value: origin },
		uTn: { value: new THREE.Vector4( 1 / 0.0004, fin.metalness ? 0.05 : 0.02, 0.03, 9 ) },
		uTnFeed: { value: new THREE.Vector2( ( 2 * Math.PI ) / 0.00025, fin.metalness ? 0.003 : 0.0 ) },
		uTnSeed: { value: new THREE.Vector3( seed * 3.17, seed * 1.31, seed * 2.07 ) },
	};
	let pars = TURNED_PARS, main = TURNED_MAIN;
	const defines = {};
	if ( knurl ) {

		const segs = ( p.segments ?? [ [ - 1e3, 1e3 ] ] ).slice( 0, 8 );
		const flat = [ ...segs.flat() ];
		while ( flat.length < 16 ) flat.push( 0 );
		Object.assign( uniforms, {
			uBkAxis: { value: axis },
			uBkOrigin: { value: origin },
			uBk: { value: new THREE.Vector4( R, pitchAround, pitch, depth ) },
			uBkLook: { value: new THREE.Vector4( p.flat ?? 0.85, fin.knurlRough, fin.cavity, fin.farRough ) },
			uBkSegs: { value: [ 0, 4, 8, 12 ].map( ( i ) => new THREE.Vector4( flat[ i ], flat[ i + 1 ], flat[ i + 2 ], flat[ i + 3 ] ) ) },
			uBkSegN: { value: segs.length },
			uBkSeed: { value: new THREE.Vector3( seed * 31.7, seed * 17.3, p.wear ?? 0.14 ) }, // z = pyramid top wear
		} );
		pars = BK_PARS;
		main = BK_MAIN;
		defines.GYM_BARBELL_KNURL = '';

	}

	material.userData.knurl = knurl ? { radius: R, pitch, pitchAround, teeth: n, depth } : null;
	return extendMaterial( material, { name: knurl ? 'barbell-knurl' : 'barbell-smooth', uniforms, defines, fragmentPars: pars, fragmentSurface: main, fallback } );

}
