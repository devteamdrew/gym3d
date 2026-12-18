// Commercial gym upholstery vinyl (bench pads, seat pads, roller pads).
//
// API
//   createUpholsteryMaterial( {
//     color      = 0x16305f   any colour (sRGB hex / THREE.Color / CSS string); navy default
//     grain      = 1          pebbled-grain strength multiplier (0 = smooth vinyl)
//     grainScale = 850        pebble cells per metre (~1.2 mm pebbles)
//     crease     = 0.35       fine crinkle/crease lines of the embossed grain (0 = none)
//     sheen      = 0.5        0..1 satin gloss: clearcoat lobe + soft cloth-like sheen at grazing
//     roughness  = 0.46       base roughness of the vinyl skin under the satin lobe
//     wear       = 0.25       0..1 compression/burnish: low-frequency roughness and tint drift,
//                             shinier, slightly lighter roll edges
//     stitch     = {}         thread look, see below; false = no stitch rendering at all
//       stitch.offsets = [-0.006]  stitch rows at these signed distances (m) from the seam line
//       stitch.pitch   = 0.0045    stitch length (m)
//       stitch.width   = 0.0011    thread width (m)
//       stitch.color   = null      thread colour (null = pad colour, slightly lighter)
//     seed       = 0          shifts every procedural pattern (vary between identical pads)
//   } ) -> THREE.MeshPhysicalMaterial (custom GLSL via extendMaterial)
//
//   getFallback(material) / cloneForExport(root) give the plain MeshPhysicalMaterial twin
//   (same colour, matched mean roughness/gloss) - what a GLB export carries.
//
// Stitch rows need geometry with a `gymSeam` vec3 attribute:
//   x = signed arc-length distance (m) from the seam line across the surface
//   y = arc-length distance (m) along the seam
//   z = 1 where stitching may appear, 0 elsewhere
// createUpholsteredPadGeometry() (src/assets/_shared/upholstered-pad.js) writes it.
// Geometry without the attribute reads (0,0,0) -> no stitching, so the material
// is safe on any mesh (roller pads, handles, ...).
//
// All patterns are object-space metres: never scale pad meshes to size them.
import * as THREE from 'three';
import { extendMaterial } from '../shaders/inject.js';

const VERTEX_PARS = /* glsl */ `
attribute vec3 gymSeam;
varying vec3 vUphSeam;
`;

const VERTEX_MAIN = /* glsl */ `
	vUphSeam = gymSeam;
`;

const FRAGMENT_PARS = /* glsl */ `
varying vec3 vUphSeam;
uniform vec3 uUphSeed;
uniform vec4 uUphGrain;   // scale (cells/m), depth (m), valley width (cell units), crease
uniform vec4 uUphWear;    // amount, curvature lo, curvature hi, edge gloss
uniform vec4 uUphStitch;  // pitch (m), width (m), strength, row count
uniform vec4 uUphRows;    // up to 4 row offsets (m)
uniform vec3 uUphThread;  // thread colour (linear)
uniform float uUphThreadMix; // 0 = pad colour lightened, 1 = uUphThread

// Worley F1/F2 with the unit vectors from the two nearest feature points to p
// (gradients of F1 and F2). 27-cell search.
void uphWorley( vec3 p, out float f1, out float f2, out vec3 g1, out vec3 g2 ) {
	vec3 ip = floor( p );
	vec3 fp = fract( p );
	f1 = 8.0; f2 = 8.0;
	vec3 r1 = vec3( 1.0 ), r2 = vec3( 1.0 );
	for ( int z = - 1; z <= 1; z ++ )
	for ( int y = - 1; y <= 1; y ++ )
	for ( int x = - 1; x <= 1; x ++ ) {
		vec3 o = vec3( float( x ), float( y ), float( z ) );
		vec3 r = o + ( gymHash33( ip + o ) * 0.42 + 0.5 ) - fp;
		float d = dot( r, r );
		if ( d < f1 ) { f2 = f1; r2 = r1; f1 = d; r1 = r; }
		else if ( d < f2 ) { f2 = d; r2 = r; }
	}
	f1 = sqrt( f1 ); f2 = sqrt( f2 );
	g1 = - r1 / max( f1, 1e-5 );
	g2 = - r2 / max( f2, 1e-5 );
}

// Pebble height (0..1) and its gradient in pattern units: rounded domes
// separated by narrow valleys along the cell borders.
vec4 uphPebble( vec3 p, float valley ) {
	float f1, f2; vec3 g1, g2;
	uphWorley( p, f1, f2, g1, g2 );
	float e = f2 - f1;
	float t = clamp( e / valley, 0.0, 1.0 );
	float s = t * t * ( 3.0 - 2.0 * t );
	float ds = ( e < valley ) ? 6.0 * t * ( 1.0 - t ) / valley : 0.0;
	float h = 0.75 * s + 0.25 * ( 1.0 - f1 );
	vec3 g = 0.75 * ds * ( g2 - g1 ) - 0.25 * g1;
	return vec4( h, g );
}

// Object-space gradient of a scalar varying (surface gradient from screen derivatives).
vec3 uphSurfaceGrad( float s, vec3 pos ) {
	vec3 dp1 = dFdx( pos );
	vec3 dp2 = dFdy( pos );
	vec3 n = cross( dp1, dp2 );
	vec3 r1 = cross( dp2, n );
	vec3 r2 = cross( n, dp1 );
	float det = dot( dp1, r1 );
	if ( abs( det ) < 1e-14 ) return vec3( 0.0 );
	return ( dFdx( s ) * r1 + dFdy( s ) * r2 ) / det;
}
`;

const FRAGMENT_SURFACE = /* glsl */ `
{
	vec3 up = vGymObjPos + uUphSeed;
	vec3 grad = vec3( 0.0 );

	// --- pebbled grain: two octaves of rounded pebbles -------------------------
	float gScale = uUphGrain.x;
	float fadeA = gymDetailFade( up, gScale );
	float fadeB = gymDetailFade( up, gScale * 2.31 );
	float cavity = 0.0;
	if ( fadeA > 0.0 && uUphGrain.y > 0.0 ) {
		vec4 pa = uphPebble( up * gScale, uUphGrain.z );
		grad += pa.yzw * ( uUphGrain.y * gScale * fadeA );
		cavity += ( 1.0 - pa.x ) * fadeA;
		if ( fadeB > 0.0 ) {
			vec4 pb = uphPebble( up * gScale * 2.31 + 7.7, uUphGrain.z * 1.2 );
			grad += pb.yzw * ( 0.38 * uUphGrain.y * gScale * 2.31 * fadeB );
		}
	}
	// grain the eye can no longer resolve still scatters light: rougher, not smoother
	roughnessFactor += 0.07 * ( 1.0 - fadeA ) * step( 1e-6, uUphGrain.y );
	diffuseColor.rgb *= 1.0 - 0.10 * cavity * step( 1e-6, uUphGrain.y );

	// --- crease lines: thin ridged-noise crinkles of the embossed skin ---------
	if ( uUphGrain.w > 0.0 ) {
		float cScale = 55.0;
		float fadeC = gymDetailFade( up, cScale * 4.0 );
		if ( fadeC > 0.0 ) {
			vec3 cp = up * cScale * vec3( 1.0, 1.6, 0.7 );
			vec4 n = gymFbmd( cp, 3 );
			float a = 1.0 - abs( n.x ) * 3.0;
			float ridge = max( a, 0.0 );
			// crease height h = ridge^6, ridge = 1 - 3|n|  ->  dh = -18 ridge^5 sign(n) dn
			float r5 = ridge * ridge * ridge * ridge * ridge;
			vec3 dn = n.yzw * vec3( 1.0, 1.6, 0.7 ) * cScale;
			vec3 cg = - sign( n.x ) * 18.0 * r5 * dn;
			grad += cg * ( 0.00003 * uUphGrain.w * fadeC );
			roughnessFactor -= 0.06 * r5 * ridge * uUphGrain.w * fadeC;
		}
	}

	// --- wear: compression drift on the flats, burnished roll edges ------------
	if ( uUphWear.x > 0.0 ) {
		float lf = gymFbm( up * 3.1 + 2.1, 3 );
		roughnessFactor += lf * 0.08 * uUphWear.x;
		diffuseColor.rgb *= 1.0 + lf * 0.05 * uUphWear.x;
		float curv = gymCurvature( gymGeomN, - vViewPosition );
		float edge = smoothstep( uUphWear.y, uUphWear.z, curv );
		float brk = 0.55 + 0.9 * gymFbm( up * 40.0, 3 );
		float e = clamp( edge * brk, 0.0, 1.0 ) * uUphWear.x;
		roughnessFactor -= 0.12 * e * uUphWear.w;
		diffuseColor.rgb *= 1.0 + 0.10 * e;
	}

	// --- stitching ---------------------------------------------------------------
	#ifdef UPH_STITCH
	if ( vUphSeam.z > 0.5 ) {
		vec3 aGrad = uphSurfaceGrad( vUphSeam.x, vGymObjPos );
		float aLen = length( aGrad );
		vec3 aDir = aLen > 1e-6 ? aGrad / aLen : vec3( 0.0 );
		float pitch = uUphStitch.x;
		float w = uUphStitch.y;
		float foot = max( fwidth( vUphSeam.x ), 1e-6 );
		float fade = 1.0 - smoothstep( w * 0.6, w * 2.5, foot );
		float threadM = 0.0;
		float holeM = 0.0;
		vec3 sg = vec3( 0.0 );
		for ( int i = 0; i < 4; i ++ ) {
			if ( float( i ) >= uUphStitch.w ) break;
			float row = i == 0 ? uUphRows.x : i == 1 ? uUphRows.y : i == 2 ? uUphRows.z : uUphRows.w;
			float g = ( vUphSeam.x - row ) / w;
			// shallow trench the thread is pulled into
			float tr = exp( - g * g * 0.35 );
			sg += aDir * ( 0.35 * g * tr ) * ( 0.0006 / w ) * uUphStitch.z;
			// thread dashes along the seam
			float ph = fract( ( vUphSeam.y + g * w * 0.45 ) / pitch ) - 0.5; // slightly slanted lock stitch
			float aaS = max( fwidth( vUphSeam.y / pitch ), 1e-4 );
			float dash = 1.0 - smoothstep( 0.3 - aaS, 0.38 + aaS, abs( ph ) );
			float across = 1.0 - smoothstep( 0.42, 0.62, abs( g ) * 0.5 );
			float tm = dash * across;
			// rounded thread: tilt across and along inside the dash
			vec3 alongGrad = uphSurfaceGrad( vUphSeam.y, vGymObjPos );
			vec3 alDir = length( alongGrad ) > 1e-6 ? normalize( alongGrad ) : vec3( 0.0 );
			sg += ( - aDir * g * 0.45 - alDir * ph * 0.6 ) * tm * uUphStitch.z;
			threadM = max( threadM, tm );
			holeM = max( holeM, ( 1.0 - dash ) * smoothstep( 0.42, 0.2, abs( ph ) - 0.38 ) * ( 1.0 - smoothstep( 0.2, 0.5, abs( g ) * 0.5 ) ) );
		}
		grad += sg * fade;
		vec3 thread = mix( diffuseColor.rgb * 1.2 + 0.004, uUphThread, uUphThreadMix );
		diffuseColor.rgb = mix( diffuseColor.rgb, thread, threadM * fade );
		diffuseColor.rgb *= 1.0 - 0.3 * holeM * fade;
		// thread is matte compared with the vinyl skin
		roughnessFactor = mix( roughnessFactor, 0.7, threadM * fade );
		// unresolved stitch rows read as a faint darker line
		float rowAvg = 0.0;
		for ( int i = 0; i < 4; i ++ ) {
			if ( float( i ) >= uUphStitch.w ) break;
			float row = i == 0 ? uUphRows.x : i == 1 ? uUphRows.y : i == 2 ? uUphRows.z : uUphRows.w;
			rowAvg = max( rowAvg, 1.0 - smoothstep( 0.0, max( foot, w ), abs( vUphSeam.x - row ) ) );
		}
		diffuseColor.rgb *= 1.0 - 0.18 * rowAvg * ( 1.0 - fade );
	}
	#endif

	normal = gymPerturb( normal, grad, normalMatrix );
	#ifdef USE_CLEARCOAT
		clearcoatNormal = gymPerturb( clearcoatNormal, grad * 0.85, normalMatrix );
	#endif
}
`;

/**
 * Commercial gym vinyl: fine pebbled grain normal, satin sheen, slight
 * wear/compression, optional stitch rows. See the API block at the top of this file.
 * @param {object} [p]
 * @returns {THREE.MeshPhysicalMaterial}
 */
export function createUpholsteryMaterial( p = {} ) {

	const color = new THREE.Color( p.color ?? 0x16305f );
	const sheen = THREE.MathUtils.clamp( p.sheen ?? 0.5, 0, 1 );
	const roughness = p.roughness ?? 0.46;
	const grain = p.grain ?? 1;
	const seed = p.seed ?? 0;

	// soft cloth-like grazing lobe, tinted from the pad colour
	const sheenColor = color.clone().lerp( new THREE.Color( 0xffffff ), 0.2 );
	const base = {
		color,
		roughness,
		metalness: 0,
		clearcoat: 0.55 * sheen,
		clearcoatRoughness: THREE.MathUtils.lerp( 0.42, 0.2, sheen ),
		sheen: 0.35 * sheen,
		sheenRoughness: 0.55,
		sheenColor,
		specularIntensity: 0.9,
	};
	const fallback = new THREE.MeshPhysicalMaterial( {
		...base,
		roughness: Math.min( 1, roughness + 0.06 ),
		clearcoatRoughness: Math.min( 1, base.clearcoatRoughness + 0.06 ),
		name: 'upholstery (fallback)',
	} );
	const material = new THREE.MeshPhysicalMaterial( { ...base, name: 'upholstery' } );

	const st = p.stitch === false ? null : ( p.stitch || {} );
	const rows = ( st && st.offsets ) || [ - 0.006 ];
	const thread = st && st.color != null ? new THREE.Color( st.color ) : new THREE.Color( 0xffffff );

	const defines = {};
	if ( st ) defines.UPH_STITCH = '';

	const uniforms = {
		uUphSeed: { value: new THREE.Vector3( seed * 13.17 + 0.37, seed * 7.31 + 0.11, seed * 3.77 + 0.73 ) },
		uUphGrain: { value: new THREE.Vector4( p.grainScale ?? 850, 0.00005 * grain, 0.22, p.crease ?? 0.35 ) },
		uUphWear: { value: new THREE.Vector4( p.wear ?? 0.25, 40, 140, 1.0 ) },
		uUphStitch: { value: new THREE.Vector4( st?.pitch ?? 0.0045, st?.width ?? 0.0011, 1.0, Math.min( 4, rows.length ) ) },
		uUphRows: { value: new THREE.Vector4( rows[ 0 ] ?? 0, rows[ 1 ] ?? 0, rows[ 2 ] ?? 0, rows[ 3 ] ?? 0 ) },
		uUphThread: { value: thread },
		uUphThreadMix: { value: st && st.color != null ? 1 : 0 },
	};

	return extendMaterial( material, {
		name: 'upholstery',
		uniforms,
		defines,
		vertexPars: VERTEX_PARS,
		vertexMain: VERTEX_MAIN,
		fragmentPars: FRAGMENT_PARS,
		fragmentSurface: FRAGMENT_SURFACE,
		fallback,
	} );

}
