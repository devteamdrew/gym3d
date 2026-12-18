// Spin blur: speed-dependent rotational motion blur for fast-spinning bladed parts (fan vanes),
// so they never strobe (wagon-wheel: vanes that crawl, freeze or turn backwards) in 60 fps renders.
//
// How it reads:
//   - at rest and at slow speed the real 3D vanes show, crisp;
//   - once the vanes advance more than SWAP (0.2) of a vane pitch per frame the vanes are hidden and
//     a translucent "spin volume" takes their place: a closed cylinder (rIn..rOut, axial a0..a1) in
//     the rotating group that ray-marches the vanes' TIME-AVERAGED occupancy. The occupancy comes from
//     the vanes' own geometry (projected along the axis into a polar coverage map at build time, plus
//     the axial range per radius), box-filtered over the shutter arc (the true motion smear), so just
//     above SWAP it still looks like the vanes, only smeared. Opacity counts the vane pitches a ray
//     crosses (thin paddles: an axial ray sees the measured coverage, a ray across the wheel goes
//     nearly opaque), so the swept drum reads right from any camera;
//   - the vane-pitch harmonic (the part that strobes) fades out between HARM0 (0.2) and HARM1 (0.42)
//     vane pitches per frame, well before Nyquist (0.5), leaving a uniform translucent disc with
//     circumferential streaks;
//   - a forward cue stays: `cue.lobes` (default 2) faint comet-shaped density lobes (sharp leading
//     edge, soft tail) fixed in the rotating frame, so they turn at the TRUE speed; with 2 lobes the
//     per-frame step stays far below their Nyquist limit (it fades out when it nears it), so the
//     disc always reads as spinning forward.
// Deterministic: everything is a pure function of the angular speed handed to update() (the rotating
// group's angle is the asset's own phase); no clocks, no accumulated time. fps is nominal (60).
//
// Finish system: the volume is tagged with the vanes' slot (own seed, so it gets its OWN material of
// that slot): its tint, type, roughness and metalness follow every preset and per-slot edit, lit by
// the normal PBR pipeline. The shader is chained onto whatever material the finish system hands out
// (custom or fallback twin), re-applied after any type swap. The volume is a visual effect: it casts
// no shadow and is flagged userData.fx = true / userData.exportSkip = true.
//
// API
//   import { createSpinBlur, patchMaterial } from '../_shared/spin-blur.js';
//   const spin = createSpinBlur( {
//     frame,              // THREE.Object3D: the ROTATING group (spins about `axis` through its origin)
//     sources,            // [ Mesh | InstancedMesh ]: the vane meshes under `frame` (hidden at speed);
//                         //   their geometry (all instances) builds the coverage map
//     order,              // rotational symmetry of the sources (vane count)
//     tag,                // [ slot, { seed, params } ] finishTag args for the volume (use a seed no
//                         //   other mesh uses, so the volume gets its own material of that slot)
//     axis: 'x',          // 'x' | 'y' | 'z' (frame-local spin axis; positive speed = positive rotation)
//     fps: 60, shutter: 0.5,               // nominal frame rate, shutter fraction of a frame (180 deg)
//     cue: { lobes: 2, amount: 0.3 },      // forward cue (density modulation, 0 = off)
//     streak: 0.14,                        // circumferential streak contrast
//     density: 2.6,                        // optical depth per vane pitch crossed (thin paddles read
//                                          //   darker than their axial coverage: ~2.6 matches the vanes)
//     name: 'spin-blur',
//     bins: { r: 48, a: 128 },             // polar map: radial rings x angular bins per vane pitch
//     raster: 768,                         // coverage raster size (pixels across the disc)
//   } );
//   frame.add( spin.object );              // (createSpinBlur already adds it; returned for reference)
//   spin.update( turnsPerSecond, active )  // call from the live setters (phase / rate); active =
//                                          //   false keeps the crisp vanes whatever the speed
//   spin.state  -> { on, turnsPerSecond, stepTurns, stepPitch, smearDeg, harmonic, cue }
//   spin.info   -> { rIn, rOut, a0, a1, order, meanCoverage }
//   spin.dispose()
//
//   patchMaterial( material, id, { uniforms, defines, vertex: [ [ find, replace ] ], fragment: [ ... ],
//     props: { transparent, depthWrite, ... } } ) -> material
//     Chains extra GLSL onto a (finish-owned) material's onBeforeCompile, idempotent per id; adds
//     `|id` to its program cache key. Used here and by the treadmill belt texture.
import * as THREE from 'three';
import { finishTag } from '../../core/finish.js';
import { getFallback } from '../../shaders/inject.js';

export const SPIN_SWAP = 0.2; // vane pitches per frame: real vanes below, spin volume above
export const SPIN_HARM = [ 0.2, 0.42 ]; // vane-pitch harmonic fades out over this range (pitches per frame)
const CUE_LIMIT = [ 0.28, 0.42 ]; // cue fades out when its lobe step (lobe pitches per frame) nears Nyquist

const smooth = ( a, b, x ) => {

	const t = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) );
	return t * t * ( 3 - 2 * t );

};

// ------------------------------------------------------------------------------ material chaining
const PATCHED = new WeakMap(); // material -> Set of patch ids

/** Chain GLSL onto a material's onBeforeCompile (idempotent per id). See the header. */
export function patchMaterial( material, id, p = {} ) {

	if ( ! material ) return material;
	let ids = PATCHED.get( material );
	if ( ! ids ) PATCHED.set( material, ids = new Set() );
	Object.assign( material, p.props ?? {} );
	if ( ids.has( id ) ) return material;
	ids.add( id );
	const prev = material.onBeforeCompile;
	const prevKey = material.customProgramCacheKey;
	if ( p.defines ) material.defines = { ...( material.defines ?? {} ), ...p.defines };
	material.onBeforeCompile = function ( shader, renderer ) {

		if ( prev ) prev.call( this, shader, renderer );
		Object.assign( shader.uniforms, p.uniforms ?? {} );
		for ( const [ a, b ] of p.vertex ?? [] ) {

			if ( ! shader.vertexShader.includes( a ) ) console.warn( `[patchMaterial ${id}] vertex anchor not found: ${a}` );
			shader.vertexShader = shader.vertexShader.replace( a, b );

		}

		for ( const [ a, b ] of p.fragment ?? [] ) {

			if ( ! shader.fragmentShader.includes( a ) ) console.warn( `[patchMaterial ${id}] fragment anchor not found: ${a}` );
			shader.fragmentShader = shader.fragmentShader.replace( a, b );

		}

	};

	material.customProgramCacheKey = function () {

		return ( prevKey ? prevKey.call( this ) : '' ) + '|' + id;

	};

	material.needsUpdate = true;
	return material;

}

// ------------------------------------------------------------------------------ coverage map
const AXES = { x: [ 0, 1, 2 ], y: [ 1, 2, 0 ], z: [ 2, 0, 1 ] }; // [ axial, plane u, plane v ]: theta = atan2( v, u )

/** Matrix of `obj` relative to `frame` (obj must be below frame). */
function relMatrix( obj, frame ) {

	const m = new THREE.Matrix4();
	for ( let o = obj; o && o !== frame; o = o.parent ) {

		o.updateMatrix();
		m.premultiply( o.matrix );

	}

	return m;

}

/**
 * Project every source triangle along the axis into a square raster (coverage) and record, per
 * radius ring, the axial range the vanes occupy. Returns the polar coverage map folded into one vane
 * pitch: cov[ ring * A + bin ] in [0, 1].
 */
function buildCoverage( frame, sources, axis, order, bins, raster ) {

	const [ ia, iu, iv ] = AXES[ axis ];
	const tris = []; // flat [ u0, v0, a0, u1, v1, a1, u2, v2, a2 ] per triangle (frame space)
	const p = new THREE.Vector3(), M = new THREE.Matrix4(), I = new THREE.Matrix4();
	let R = 0, aMin = Infinity, aMax = - Infinity;
	for ( const mesh of sources ) {

		const rel = relMatrix( mesh, frame );
		const g = mesh.geometry, pos = g.attributes.position, idx = g.index;
		const n = mesh.isInstancedMesh ? mesh.count : 1;
		for ( let k = 0; k < n; k ++ ) {

			if ( mesh.isInstancedMesh ) mesh.getMatrixAt( k, I );
			else I.identity();
			M.multiplyMatrices( rel, I );
			const vs = new Float32Array( pos.count * 3 );
			for ( let i = 0; i < pos.count; i ++ ) {

				p.fromBufferAttribute( pos, i ).applyMatrix4( M );
				const e = p.toArray();
				vs[ i * 3 ] = e[ iu ];
				vs[ i * 3 + 1 ] = e[ iv ];
				vs[ i * 3 + 2 ] = e[ ia ];
				R = Math.max( R, Math.hypot( e[ iu ], e[ iv ] ) );
				aMin = Math.min( aMin, e[ ia ] );
				aMax = Math.max( aMax, e[ ia ] );

			}

			const nt = idx ? idx.count / 3 : pos.count / 3;
			for ( let t = 0; t < nt; t ++ ) {

				const tri = new Float32Array( 9 );
				for ( let c = 0; c < 3; c ++ ) {

					const vi = idx ? idx.getX( t * 3 + c ) : t * 3 + c;
					tri[ c * 3 ] = vs[ vi * 3 ];
					tri[ c * 3 + 1 ] = vs[ vi * 3 + 1 ];
					tri[ c * 3 + 2 ] = vs[ vi * 3 + 2 ];

				}

				tris.push( tri );

			}

		}

	}

	R *= 1.002;
	const G = raster, px = ( 2 * R ) / G;
	const cov = new Uint8Array( G * G );
	const RINGS = 512; // fine axial-range rings (resampled to bins.r later)
	const ringLo = new Float32Array( RINGS ).fill( Infinity ), ringHi = new Float32Array( RINGS ).fill( - Infinity );
	let rLo = Infinity, rHi = 0;
	for ( const t of tris ) {

		const x0 = ( t[ 0 ] + R ) / px, y0 = ( t[ 1 ] + R ) / px, x1 = ( t[ 3 ] + R ) / px, y1 = ( t[ 4 ] + R ) / px, x2 = ( t[ 6 ] + R ) / px, y2 = ( t[ 7 ] + R ) / px;
		const area = ( x1 - x0 ) * ( y2 - y0 ) - ( x2 - x0 ) * ( y1 - y0 );
		if ( Math.abs( area ) < 1e-9 ) continue;
		const i0 = Math.max( 0, Math.floor( Math.min( x0, x1, x2 ) ) ), i1 = Math.min( G - 1, Math.ceil( Math.max( x0, x1, x2 ) ) );
		const j0 = Math.max( 0, Math.floor( Math.min( y0, y1, y2 ) ) ), j1 = Math.min( G - 1, Math.ceil( Math.max( y0, y1, y2 ) ) );
		const eps = - 1e-4 * Math.abs( area );
		for ( let j = j0; j <= j1; j ++ ) for ( let i = i0; i <= i1; i ++ ) {

			const cx = i + 0.5, cy = j + 0.5;
			let w0 = ( x1 - cx ) * ( y2 - cy ) - ( x2 - cx ) * ( y1 - cy );
			let w1 = ( x2 - cx ) * ( y0 - cy ) - ( x0 - cx ) * ( y2 - cy );
			let w2 = ( x0 - cx ) * ( y1 - cy ) - ( x1 - cx ) * ( y0 - cy );
			if ( area < 0 ) {

				w0 = - w0; w1 = - w1; w2 = - w2;

			}

			if ( w0 < eps || w1 < eps || w2 < eps ) continue;
			const s = Math.abs( area );
			const a = ( w0 * t[ 2 ] + w1 * t[ 5 ] + w2 * t[ 8 ] ) / s;
			cov[ j * G + i ] = 1;
			const r = Math.hypot( cx * px - R, cy * px - R );
			rLo = Math.min( rLo, r );
			rHi = Math.max( rHi, r );
			const ri = Math.min( RINGS - 1, Math.floor( ( r / R ) * RINGS ) );
			if ( a < ringLo[ ri ] ) ringLo[ ri ] = a;
			if ( a > ringHi[ ri ] ) ringHi[ ri ] = a;

		}

	}

	const rIn = Math.max( 0, rLo - px ), rOut = Math.min( R, rHi + px );
	const NR = bins.r, NA = bins.a, NF = NA * order, P = ( Math.PI * 2 ) / order;
	const full = new Float32Array( NR * NF );
	const look = ( u, v ) => {

		const i = Math.floor( ( u + R ) / px ), j = Math.floor( ( v + R ) / px );
		return i >= 0 && j >= 0 && i < G && j < G ? cov[ j * G + i ] : 0;

	};

	const SS = 3;
	for ( let ri = 0; ri < NR; ri ++ ) for ( let aj = 0; aj < NF; aj ++ ) {

		let hit = 0;
		for ( let sr = 0; sr < SS; sr ++ ) for ( let sa = 0; sa < SS; sa ++ ) {

			const r = rIn + ( ( ri + ( sr + 0.5 ) / SS ) / NR ) * ( rOut - rIn );
			const th = ( ( aj + ( sa + 0.5 ) / SS ) / NA ) * P;
			hit += look( r * Math.cos( th ), r * Math.sin( th ) );

		}

		full[ ri * NF + aj ] = hit / ( SS * SS );

	}

	// fold the full circle into one vane pitch (mean over the pitches: exact for symmetric vanes)
	const fold = new Float32Array( NR * NA );
	for ( let ri = 0; ri < NR; ri ++ ) for ( let aj = 0; aj < NF; aj ++ ) fold[ ri * NA + ( aj % NA ) ] += full[ ri * NF + aj ] / order;
	// axial range per output ring (min / max over the fine rings it spans, nearest filled ring if empty)
	const lo = new Float32Array( NR ), hi = new Float32Array( NR );
	for ( let ri = 0; ri < NR; ri ++ ) {

		const ra = rIn + ( ri / NR ) * ( rOut - rIn ), rb = rIn + ( ( ri + 1 ) / NR ) * ( rOut - rIn );
		let a = Infinity, b = - Infinity;
		for ( let k = Math.floor( ( ra / R ) * RINGS ); k <= Math.min( RINGS - 1, Math.floor( ( rb / R ) * RINGS ) ); k ++ ) {

			a = Math.min( a, ringLo[ k ] );
			b = Math.max( b, ringHi[ k ] );

		}

		lo[ ri ] = a;
		hi[ ri ] = b;

	}

	for ( let ri = 0; ri < NR; ri ++ ) if ( ! Number.isFinite( lo[ ri ] ) ) {

		for ( let d = 1; d < NR; d ++ ) {

			const k = [ ri - d, ri + d ].find( ( q ) => q >= 0 && q < NR && Number.isFinite( lo[ q ] ) );
			if ( k !== undefined ) {

				lo[ ri ] = lo[ k ];
				hi[ ri ] = hi[ k ];
				break;

			}

		}

	}

	let mean = 0;
	for ( let i = 0; i < fold.length; i ++ ) mean += fold[ i ];
	mean /= fold.length;
	return { cov: fold, lo, hi, rIn, rOut, a0: aMin, a1: aMax, NR, NA, P, mean };

}

// ------------------------------------------------------------------------------ the volume
function volumeGeometry( axis, rOut, a0, a1, seg = 96 ) {

	// closed cylinder (outer wall + two end caps), outward normals; inner hub is solid in the assets
	const g = new THREE.CylinderGeometry( rOut, rOut, a1 - a0, seg, 1, false );
	g.translate( 0, ( a0 + a1 ) / 2, 0 );
	if ( axis === 'x' ) g.applyMatrix4( new THREE.Matrix4().makeRotationZ( - Math.PI / 2 ) );
	if ( axis === 'z' ) g.applyMatrix4( new THREE.Matrix4().makeRotationX( Math.PI / 2 ) );
	return g;

}

const AXIS_GLSL = { x: [ 'p.x', 'p.yz' ], y: [ 'p.y', 'p.zx' ], z: [ 'p.z', 'p.xy' ] };

function spinGLSL( axis ) {

	const [ A, Q ] = AXIS_GLSL[ axis ];
	return /* glsl */ `
uniform sampler2D uSpinTex;  // r: smeared coverage over one vane pitch, g/b: axial range (0..1 of a0..a1), a: ring mean coverage
uniform vec4 uSpinGeo;       // rIn, rOut, a0, a1
uniform vec4 uSpinCtl;       // pitch (rad), cue lobes, signed cue amount, visibility
uniform vec2 uSpinLook;      // streak contrast, density (optical depth per vane pitch crossed)
varying vec3 vSpinLocal;
varying vec3 vSpinCam;
float spinHead = 0.0; // 0..1 weight of the cue's leading edge (glossier, lighter): set per fragment
float spinAx( vec3 p ) { return ${A}; }
vec2 spinPl( vec3 p ) { return ${Q}; }
// ray (o + t d) vs infinite cylinder |pl| = R: returns ( tNear, tFar ), tNear > tFar when missed
vec2 spinCyl( vec3 o, vec3 d, float R ) {
	vec2 po = spinPl( o ), pd = spinPl( d );
	float a = dot( pd, pd ), b = dot( po, pd ), c = dot( po, po ) - R * R;
	if ( a < 1e-10 ) return c < 0.0 ? vec2( -1e9, 1e9 ) : vec2( 1e9, -1e9 );
	float h = b * b - a * c;
	if ( h < 0.0 ) return vec2( 1e9, -1e9 );
	h = sqrt( h );
	float ia = 1.0 / max( a, 1e-10 );
	return vec2( ( -b - h ) * ia, ( -b + h ) * ia );
}
float spinCue( float th ) {
	float L = uSpinCtl.y, k = uSpinCtl.z;
	if ( abs( k ) < 1e-4 ) return 1.0;
	float psi = fract( th * L / 6.28318530718 );
	if ( k < 0.0 ) psi = 1.0 - psi;                  // leading edge in the direction of travel
	float c = psi * psi * psi * ( 1.0 - smoothstep( 0.93, 1.0, psi ) ); // comet: soft tail, sharp head
	return max( 0.0, 1.0 + abs( k ) * ( c * 4.3 - 1.0 ) );
}
`;

}

const SPIN_MAIN = /* glsl */ `
	{
		vec3 ro = vSpinCam, rd = normalize( vSpinLocal - vSpinCam );
		float rIn = uSpinGeo.x, rOut = uSpinGeo.y, a0 = uSpinGeo.z, a1 = uSpinGeo.w;
		// slab along the axis
		float da = spinAx( rd ), oa = spinAx( ro );
		float ida = 1.0 / ( abs( da ) < 1e-7 ? ( da < 0.0 ? -1e-7 : 1e-7 ) : da );
		vec2 ts = vec2( min( ( a0 - oa ) * ida, ( a1 - oa ) * ida ), max( ( a0 - oa ) * ida, ( a1 - oa ) * ida ) );
		vec2 tc = spinCyl( ro, rd, rOut );
		float tA = max( max( ts.x, tc.x ), 0.0 ), tB = min( ts.y, tc.y );
		// the solid hub stops the ray
		vec2 th = spinCyl( ro, rd, rIn );
		if ( th.x < th.y && th.x > tA ) tB = min( tB, th.x );
		// Thin bladed paddles: a ray is blocked in proportion to the vane pitches it CROSSES in the
		// blade frame phi = theta - g * a (g = helix slope from the axial coverage: an axial ray crosses
		// exactly the measured coverage, a ray across the wheel crosses many pitches and goes opaque).
		float T = 1.0, shade = 0.0, wsum = 0.0, head = 0.0;
		if ( tB > tA ) {
			const int N = 32;
			float ds = ( tB - tA ) / float( N );
			float pAng = 0.0, pA = 0.0;
			bool pIn = false;
			for ( int i = 0; i < N; i ++ ) {
				vec3 q = ro + rd * ( tA + ( float( i ) + 0.5 ) * ds );
				vec2 pl = spinPl( q );
				float r = length( pl );
				if ( r < rIn || r > rOut ) { pIn = false; continue; }
				float ang = atan( pl.y, pl.x );
				vec4 tx = texture( uSpinTex, vec2( ang / uSpinCtl.x, ( r - rIn ) / ( rOut - rIn ) ) );
				float lo = mix( a0, a1, tx.g ), hi = mix( a0, a1, tx.b ), a = spinAx( q );
				if ( a < lo || a > hi ) { pIn = false; continue; }
				float cm = max( tx.a, 0.004 );
				if ( pIn ) {
					float g = uSpinCtl.x * cm / max( hi - lo, 0.003 );
					float dth = ang - pAng;
					dth -= 6.28318530718 * floor( dth / 6.28318530718 + 0.5 );
					float da = a - pA;
					float crossed = sqrt( dth * dth + g * g * da * da ) / uSpinCtl.x; // vane pitches crossed
					float w = ( tx.r / cm ) * spinCue( ang );
					float dT = T * ( 1.0 - exp( - uSpinLook.y * crossed * w ) );
					// circumferential streaks: fine radial rings of slightly different brightness
					float ring = gymNoise( vec3( r * 520.0, 0.5, 1.7 ) ) * 0.6 + gymNoise( vec3( r * 1900.0, 3.1, 0.2 ) ) * 0.4;
					shade += dT * ring;
					head += dT * clamp( spinCue( ang ) - 1.0, 0.0, 1.0 );
					wsum += dT;
					T -= dT;
				}
				pIn = true; pAng = ang; pA = a;
			}
		}
		float alpha = ( 1.0 - T ) * uSpinCtl.w;
		if ( alpha < 0.003 ) discard;
		float ring = wsum > 0.0 ? shade / wsum : 0.0;
		spinHead = wsum > 0.0 ? head / wsum : 0.0;
		diffuseColor.rgb *= ( 1.0 + uSpinLook.x * ring * 2.0 ) * ( 1.0 + 0.8 * spinHead );
		diffuseColor.a = alpha;
	}
`;

/** See the header. */
export function createSpinBlur( o ) {

	const axis = o.axis ?? 'x';
	const order = o.order;
	const fps = o.fps ?? 60, shutter = o.shutter ?? 0.5;
	const cue = { lobes: 2, amount: 0.3, ...( o.cue ?? {} ) };
	const bins = { r: 48, a: 128, ...( o.bins ?? {} ) };
	const sources = o.sources;
	const frame = o.frame;
	frame.updateMatrixWorld( true );
	const C = buildCoverage( frame, sources, axis, order, bins, o.raster ?? 768 );
	const pad = 0.0015;
	const a0 = C.a0 - pad, a1 = C.a1 + pad;

	// texture: R = smeared coverage, G / B = axial range of the vanes at that radius
	const NR = C.NR, NA = C.NA;
	const data = new Uint8Array( NR * NA * 4 );
	for ( let ri = 0; ri < NR; ri ++ ) for ( let aj = 0; aj < NA; aj ++ ) {

		const i = ( ri * NA + aj ) * 4;
		data[ i + 1 ] = Math.max( 0, Math.floor( ( ( C.lo[ ri ] - a0 ) / ( a1 - a0 ) ) * 255 ) );
		data[ i + 2 ] = Math.min( 255, Math.ceil( ( ( C.hi[ ri ] - a0 ) / ( a1 - a0 ) ) * 255 ) );
		let m = 0;
		for ( let k = 0; k < NA; k ++ ) m += C.cov[ ri * NA + k ];
		data[ i + 3 ] = Math.max( 1, Math.min( 255, Math.round( ( m / NA ) * 255 ) ) ); // mean coverage of the ring

	}

	const tex = new THREE.DataTexture( data, NA, NR, THREE.RGBAFormat, THREE.UnsignedByteType );
	tex.wrapS = THREE.RepeatWrapping;
	tex.wrapT = THREE.ClampToEdgeWrapping;
	tex.magFilter = tex.minFilter = THREE.LinearFilter;
	tex.generateMipmaps = false;
	tex.colorSpace = THREE.NoColorSpace;
	tex.needsUpdate = true;

	const uniforms = {
		uSpinTex: { value: tex },
		uSpinGeo: { value: new THREE.Vector4( C.rIn, C.rOut, a0, a1 ) },
		uSpinCtl: { value: new THREE.Vector4( C.P, cue.lobes, 0, 1 ) },
		uSpinLook: { value: new THREE.Vector2( o.streak ?? 0.14, o.density ?? 2.6 ) },
	};

	const mesh = new THREE.Mesh( volumeGeometry( axis, C.rOut, a0, a1 ) );
	mesh.name = o.name ?? 'spin-blur';
	finishTag( mesh, ...o.tag );
	mesh.castShadow = mesh.receiveShadow = false;
	mesh.userData.castShadow = false;
	mesh.userData.fx = true;
	mesh.userData.exportSkip = true;
	mesh.renderOrder = 1;
	mesh.visible = false;
	frame.add( mesh );

	const id = `spinblur-${axis}`;
	const patch = {
		uniforms,
		props: { transparent: true, depthWrite: false, side: THREE.FrontSide },
		vertex: [
			[ '#include <common>', '#include <common>\nvarying vec3 vSpinLocal;\nvarying vec3 vSpinCam;' ],
			[ '#include <begin_vertex>', '#include <begin_vertex>\nvSpinLocal = position;\nvSpinCam = ( inverse( modelMatrix ) * vec4( cameraPosition, 1.0 ) ).xyz;' ],
		],
		fragment: [
			[ 'void main() {', `${spinGLSL( axis )}\nvoid main() {` ],
			[ '#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor *= mix( 1.0, 0.62, spinHead );' ],
			[ '#include <alphatest_fragment>', `${SPIN_MAIN}\n#include <alphatest_fragment>` ],
		],
	};
	// The fallback twin has no gym noise library: give it a cheap hash-noise stand-in.
	const fbPatch = { ...patch, fragment: [ [ 'void main() {', `float gymNoise( vec3 p ) { return fract( sin( dot( floor( p ), vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ) * 2.0 - 1.0; }\n${spinGLSL( axis )}\nvoid main() {` ], ...patch.fragment.slice( 1 ) ] };
	const ensure = () => {

		const m = mesh.material;
		if ( ! m || Array.isArray( m ) ) return;
		const custom = m.gymShaderName !== undefined;
		patchMaterial( m, id, custom ? patch : fbPatch );
		const fb = getFallback( m );
		if ( fb !== m ) patchMaterial( fb, id, fbPatch );

	};

	mesh.onBeforeRender = ensure;

	const state = { on: false, turnsPerSecond: 0, stepTurns: 0, stepPitch: 0, smearDeg: 0, harmonic: 1, cue: 0 };
	let lastSmear = NaN, lastHarm = NaN;
	const rebuild = ( smear, harm ) => {

		// box filter over the shutter arc (prefix sums, periodic) then fade the vane-pitch harmonic
		const wb = smear / ( C.P / NA ); // signed, in bins
		const F = new Float64Array( NA + 1 );
		for ( let ri = 0; ri < NR; ri ++ ) {

			const row = ri * NA;
			F[ 0 ] = 0;
			for ( let j = 0; j < NA; j ++ ) F[ j + 1 ] = F[ j ] + C.cov[ row + j ];
			const tot = F[ NA ], mean = tot / NA;
			const Gx = ( x ) => {

				const k = Math.floor( x / NA ), r = x - k * NA, i = Math.floor( r ), f = r - i;
				return k * tot + F[ i ] + f * ( F[ Math.min( NA, i + 1 ) ] - F[ i ] );

			};

			for ( let j = 0; j < NA; j ++ ) {

				const x = j + 0.5;
				let c = Math.abs( wb ) < 1e-3 ? C.cov[ row + j ] : ( Gx( x + wb ) - Gx( x ) ) / wb;
				c = mean + ( c - mean ) * harm;
				data[ ( row + j ) * 4 ] = Math.max( 0, Math.min( 255, Math.round( c * 255 ) ) );

			}

		}

		tex.needsUpdate = true;

	};

	const update = ( turnsPerSecond, active = true ) => {

		const tps = Number.isFinite( turnsPerSecond ) ? turnsPerSecond : 0;
		const stepTurns = Math.abs( tps ) / fps, stepPitch = stepTurns * order;
		const on = !! active && stepPitch >= SPIN_SWAP;
		mesh.visible = on;
		for ( const s of sources ) s.visible = ! on;
		const smear = ( tps * Math.PI * 2 * shutter ) / fps; // rad, signed
		const harm = 1 - smooth( SPIN_HARM[ 0 ], SPIN_HARM[ 1 ], stepPitch );
		const cueAmt = cue.amount * smooth( SPIN_HARM[ 0 ], SPIN_HARM[ 1 ], stepPitch ) * ( 1 - smooth( CUE_LIMIT[ 0 ], CUE_LIMIT[ 1 ], stepTurns * cue.lobes ) );
		Object.assign( state, { on, turnsPerSecond: tps, stepTurns, stepPitch, smearDeg: ( smear * 180 ) / Math.PI, harmonic: harm, cue: cueAmt } );
		if ( on ) {

			if ( smear !== lastSmear || harm !== lastHarm ) {

				rebuild( smear, harm );
				lastSmear = smear;
				lastHarm = harm;

			}

			uniforms.uSpinCtl.value.z = Math.sign( tps ) * cueAmt;
			ensure();

		}

		return state;

	};

	return {
		object: mesh,
		update,
		state,
		info: { rIn: C.rIn, rOut: C.rOut, a0, a1, order, meanCoverage: C.mean, pitchDeg: 360 / order },
		dispose: () => {

			tex.dispose();
			mesh.geometry.dispose();

		},
	};

}
