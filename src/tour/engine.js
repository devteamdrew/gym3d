// Offline frame engine for the tour: frame N is a pure function of N.
//
// One output frame = K sub-frames spread over a 180 degree shutter ( 1/120 s at 60 fps ). Every sub-frame has its own
// time (camera and machines move), its own sub-pixel offset and its own AO noise rotation; each one is tone mapped and
// the K results are averaged in LINEAR light in a float target, then encoded to sRGB once with a fixed 1-LSB dither.
// Averaging after the tone map keeps edges against lamps and windows clean (an HDR average would leave them jagged).
// The K offsets are the same for every frame, so a still camera gives an identical image: nothing crawls.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export const FPS = 60;
export const SHUTTER = 0.5; // of a frame interval

/**
 * K sub-samples { x, y (pixels, -0.5..0.5), t (-0.5..0.5 of the shutter), n (AO noise turn 0..1) }.
 * A Latin square in x, y and t (every edge direction and the motion blur get K evenly spaced steps), with the
 * order improved by swaps so that points are far apart in space and in space-time together. Fixed numbers: no clock, no
 * Math.random.
 */
export function subSamples( K ) {

	if ( K === 1 ) return [ { x: 0, y: 0, t: 0, n: 0 } ];
	let seed = 12345 + K;
	const rnd = () => ( seed = ( seed * 1103515245 + 12345 ) % 2147483648 ) / 2147483648;
	const X = Array.from( { length: K }, ( _, i ) => i ), shuffle = ( a ) => { for ( let i = K - 1; i > 0; i -- ) { const j = Math.floor( rnd() * ( i + 1 ) ); [ a[ i ], a[ j ] ] = [ a[ j ], a[ i ] ]; } return a; };
	const Y = shuffle( [ ...X ] ), Z = shuffle( [ ...X ] ); // index = x column; Y, Z = its y row and time slot
	const wrap = ( d ) => { d = Math.abs( d ) / K; return d > 0.5 ? 1 - d : d; };
	const energy = () => {

		let e = 0;
		for ( let i = 0; i < K; i ++ ) for ( let j = 0; j < i; j ++ ) {

			const dx = wrap( i - j ) ** 2, dy = wrap( Y[ i ] - Y[ j ] ) ** 2, dt = ( ( Z[ i ] - Z[ j ] ) / K ) ** 2;
			e += 2 / ( dx + dy ) + 1 / ( dx + dt ) + 1 / ( dy + dt ) + 1 / ( dx + dy + dt );

		}

		return e;

	};
	let best = energy();
	for ( let k = 0; k < 4000; k ++ ) {

		const A = rnd() < 0.5 ? Y : Z, i = Math.floor( rnd() * K ), j = Math.floor( rnd() * K );
		[ A[ i ], A[ j ] ] = [ A[ j ], A[ i ] ];
		const e = energy();
		if ( e < best ) best = e;
		else [ A[ i ], A[ j ] ] = [ A[ j ], A[ i ] ];

	}

	const c = ( v ) => ( v + 0.5 ) / K - 0.5;
	// the sub-frame nearest the middle of the shutter comes first: the shadow maps are drawn with it
	return X.map( ( i ) => ( { x: c( i ), y: c( Y[ i ] ), t: c( Z[ i ] ), n: ( i + 0.5 ) / K } ) ).sort( ( a, b ) => Math.abs( a.t ) - Math.abs( b.t ) );

}

// 5x5 blur that covers the AO noise tile once, held back at depth steps by the distance to the pixel's own plane.
const DEPTH_BLUR = /* glsl */`
	uniform sampler2D tDiffuse; uniform highp sampler2D tDepth; uniform mat4 cameraProjectionMatrixInverse; uniform float depthPhi;
	ivec2 size;
	vec3 at( ivec2 p ) {
		p = clamp( p, ivec2( 0 ), size - 1 );
		vec4 v = cameraProjectionMatrixInverse * vec4( vec3( ( vec2( p ) + 0.5 ) / vec2( size ), texelFetch( tDepth, p, 0 ).r ) * 2.0 - 1.0, 1.0 );
		return v.xyz / v.w;
	}
	vec3 nearer( vec3 a, vec3 b ) { return abs( a.z ) < abs( b.z ) ? a : b; } // of two one-sided steps, the one on the same surface
	void main() {
		size = textureSize( tDepth, 0 );
		ivec2 c = ivec2( gl_FragCoord.xy );
		if ( texelFetch( tDepth, c, 0 ).r >= 1.0 ) { gl_FragColor = vec4( 1.0 ); return; }
		vec3 p = at( c ), dx = nearer( at( c + ivec2( 1, 0 ) ) - p, p - at( c - ivec2( 1, 0 ) ) ), dy = nearer( at( c + ivec2( 0, 1 ) ) - p, p - at( c - ivec2( 0, 1 ) ) );
		vec3 n = normalize( cross( dx, dy ) );
		float phi = max( depthPhi, - p.z * 0.004 ), sum = 0.0, w = 0.0;
		for ( int y = - 2; y <= 2; y ++ ) for ( int x = - 2; x <= 2; x ++ ) {
			ivec2 q = c + ivec2( x, y );
			float k = max( 1.0 - abs( dot( at( q ) - p, n ) ) / phi, 0.0 );
			sum += k * texelFetch( tDiffuse, clamp( q, ivec2( 0 ), size - 1 ), 0 ).r;
			w += k;
		}
		gl_FragColor = vec4( vec3( w > 0.0 ? sum / w : texelFetch( tDiffuse, c, 0 ).r ), 1.0 );
	}`;

export function createEngine( { renderer, scene, camera, makePost, width, height, samples = 8, msaa = 4, ao = true, depthAO = true } ) {

	renderer.setPixelRatio( 1 );
	renderer.setSize( width, height, false );
	const post = makePost( renderer, scene, camera, { samples: msaa } );
	post.passes.gtao.enabled = ao;
	post.setSize( width, height, 1 );
	post.passes.smaa.enabled = false;
	post.passes.output.enabled = false; // tone map and encode happen below
	// the last enabled pass must not go to the canvas: keep its result in the composer's own buffer
	post.composer.renderToScreen = false;

	// AO reads the depth of the picture itself (resolved from its MSAA buffer) instead of drawing the whole scene a second
	// time for depth and normals: that second drawing was about 40 % of a sub-frame. Normals come from the depth.
	const rts = [ post.composer.renderTarget1, post.composer.renderTarget2 ];
	if ( ao && depthAO ) {

		for ( const rt of rts ) { rt.depthTexture = new THREE.DepthTexture( width, height, THREE.UnsignedIntType ); rt.dispose(); }
		const g = post.passes.gtao;
		g.setGBuffer( rts[ 1 ].depthTexture, undefined );
		g.pdMaterial.fragmentShader = DEPTH_BLUR;
		g.pdMaterial.needsUpdate = true;
		const draw = Object.getPrototypeOf( g ).render.bind( g ); // without the see-through list: nothing is redrawn
		g.render = ( r, write, read, ...rest ) => {

			g.gtaoMaterial.uniforms.tDepth.value = g.pdMaterial.uniforms.tDepth.value = read.depthTexture;
			draw( r, write, read, ...rest );

		};

	}

	// AO noise: the 5x5 tile, turned a little for every sub-frame, so K sub-frames sample K times as many directions
	const gtao = post.passes.gtao;
	const base = gtao.gtaoNoiseTexture;
	let noise = [ base ];
	const makeNoise = ( K ) => Array.from( { length: K }, ( _, k ) => {

		const src = base.image.data, d = new Uint8Array( src.length );
		for ( let i = 0; i < src.length; i += 4 ) {

			const x = src[ i ] / 255 * 2 - 1, y = src[ i + 1 ] / 255 * 2 - 1, a = Math.atan2( y, x ) + ( k / K ) * 2 * Math.PI / 25;
			d[ i ] = ( Math.cos( a ) * 0.5 + 0.5 ) * 255;
			d[ i + 1 ] = ( Math.sin( a ) * 0.5 + 0.5 ) * 255;
			d[ i + 2 ] = src[ i + 2 ];
			d[ i + 3 ] = src[ i + 3 ];

		}

		const t = new THREE.DataTexture( d, base.image.width, base.image.height );
		t.wrapS = t.wrapT = THREE.RepeatWrapping;
		t.needsUpdate = true;
		return t;

	} );

	const accum = new THREE.WebGLRenderTarget( width, height, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } );
	const final = new THREE.WebGLRenderTarget( width, height, { type: THREE.UnsignedByteType, depthBuffer: false } );
	const vs = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
	const add = new FullScreenQuad( new THREE.ShaderMaterial( {
		uniforms: { tHdr: { value: null }, uWeight: { value: 1 }, toneMappingExposure: { value: 1 } },
		vertexShader: vs,
		fragmentShader: /* glsl */`
			uniform sampler2D tHdr; uniform float uWeight; varying vec2 vUv;
			#include <tonemapping_pars_fragment>
			void main() { gl_FragColor = vec4( saturate( TONE_MAP( max( texture2D( tHdr, vUv ).rgb, 0.0 ) ) ) * uWeight, uWeight ); }`,
		defines: { TONE_MAP: `${{ [ THREE.AgXToneMapping ]: 'AgX', [ THREE.NeutralToneMapping ]: 'Neutral', [ THREE.LinearToneMapping ]: 'Linear', [ THREE.ReinhardToneMapping ]: 'Reinhard' }[ renderer.toneMapping ] ?? 'ACESFilmic'}ToneMapping` },
		blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
		depthTest: false, depthWrite: false, toneMapped: false,
	} ) );
	const resolve = new FullScreenQuad( new THREE.ShaderMaterial( {
		uniforms: { tSum: { value: accum.texture }, tOver: { value: null }, uOver: { value: 0 } },
		vertexShader: vs,
		fragmentShader: /* glsl */`
			uniform sampler2D tSum; uniform sampler2D tOver; uniform float uOver; varying vec2 vUv;
			float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
			void main() {
				vec4 s = texture2D( tSum, vUv );
				vec3 c = s.rgb / max( s.a, 1e-4 );
				c = mix( pow( c, vec3( 0.41666 ) ) * 1.055 - 0.055, c * 12.92, vec3( lessThanEqual( c, vec3( 0.0031308 ) ) ) );
				if ( uOver > 0.5 ) { vec4 o = texture2D( tOver, vUv ); c = c * ( 1.0 - o.a ) + o.rgb; } // premultiplied, display space
				gl_FragColor = vec4( c + ( ign( gl_FragCoord.xy ) - 0.5 ) / 255.0, 1.0 );
			}`,
		depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
	} ) );

	let K = samples, pattern = subSamples( K );
	const setSamples = ( k ) => { K = k; pattern = subSamples( k ); noise = makeNoise( k ); };
	setSamples( samples );
	const pixels = new Uint8Array( width * height * 4 );
	const black = new THREE.Color( 0 );

	/**
	 * Render frame n.
	 * @param pose( t, i )   puts camera, machines and exposure at tour time t (called for every sub-frame i)
	 * @param overlay                 null or a premultiplied THREE texture drawn on top in display space
	 */
	function frame( n, pose, overlay = null ) {

		const prevClear = renderer.getClearColor( new THREE.Color() ).clone(), prevA = renderer.getClearAlpha(), auto = renderer.autoClear;
		renderer.setRenderTarget( accum );
		renderer.setClearColor( black, 0 );
		renderer.clear();
		renderer.setClearColor( prevClear, prevA );
		for ( let i = 0; i < K; i ++ ) {

			const p = pattern[ i ];
			pose( ( n + p.t * SHUTTER ) / FPS, i );
			camera.setViewOffset( width, height, p.x, p.y, width, height );
			gtao.gtaoMaterial.uniforms.tNoise.value = noise[ i ];
			post.render();
			add.material.uniforms.tHdr.value = post.composer.readBuffer.texture;
			add.material.uniforms.uWeight.value = 1 / K;
			add.material.uniforms.toneMappingExposure.value = renderer.toneMappingExposure;
			renderer.autoClear = false;
			renderer.setRenderTarget( accum );
			add.render( renderer );
			renderer.autoClear = auto;

		}

		camera.clearViewOffset();
		resolve.material.uniforms.tOver.value = overlay;
		resolve.material.uniforms.uOver.value = overlay ? 1 : 0;
		renderer.setRenderTarget( final );
		resolve.render( renderer );
		renderer.setRenderTarget( null );

	}

	return {
		post, frame, setSamples, width, height,
		get samples() { return K; },
		/** Bottom-up RGBA bytes of the last frame (the encoder flips them). */
		read() { renderer.readRenderTargetPixels( final, 0, 0, width, height, pixels ); return pixels; },
		readAsync() { return renderer.readRenderTargetPixelsAsync( final, 0, 0, width, height, pixels ); },
	};

}
