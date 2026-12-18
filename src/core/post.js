// Post chain: MSAA scene render -> GTAO (ground-truth ambient occlusion,
// denoised) -> SMAA (linear, before output) -> OutputPass (tone map + sRGB).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// Replaces GTAOPass's Poisson denoise. GTAO's noise is a 5x5 pixel tile; the Poisson
// disk samples it at random offsets and leaves grey speckle on light panels. A 5x5
// box covers each tile value exactly once, so the noise cancels. Weighted by plane
// distance and normal to keep AO from bleeding across edges.
const AO_TILE_BLUR = /* glsl */`
	uniform sampler2D tDiffuse;
	uniform highp sampler2D tNormal;
	uniform highp sampler2D tDepth;
	uniform mat4 cameraProjectionMatrixInverse;
	uniform float depthPhi;
	uniform float normalPhi;
	#include <common>
	#include <packing>

	vec3 viewPosition( ivec2 p, float depth, vec2 size ) {

		vec4 v = cameraProjectionMatrixInverse * vec4( vec3( ( vec2( p ) + 0.5 ) / size, depth ) * 2.0 - 1.0, 1.0 );
		return v.xyz / v.w;

	}

	void main() {

		ivec2 size = textureSize( tDepth, 0 ), c = ivec2( gl_FragCoord.xy );
		float d0 = texelFetch( tDepth, c, 0 ).r;
		if ( d0 >= 1.0 ) discard;
		vec3 p0 = viewPosition( c, d0, vec2( size ) );
		vec3 n0 = unpackRGBToNormal( texelFetch( tNormal, c, 0 ).rgb );
		float sum = 0.0, weight = 0.0;
		for ( int y = -2; y <= 2; y ++ ) for ( int x = -2; x <= 2; x ++ ) {

			ivec2 q = clamp( c + ivec2( x, y ), ivec2( 0 ), size - 1 );
			float d = texelFetch( tDepth, q, 0 ).r;
			if ( d >= 1.0 ) continue;
			vec3 n = unpackRGBToNormal( texelFetch( tNormal, q, 0 ).rgb );
			float planeDistance = abs( dot( p0 - viewPosition( q, d, vec2( size ) ), n0 ) );
			float w = pow( max( dot( n0, n ), 0.0 ), normalPhi ) * max( 1.0 - planeDistance / depthPhi, 0.0 );
			sum += w * texelFetch( tDiffuse, q, 0 ).r;
			weight += w;

		}

		gl_FragColor = vec4( vec3( weight > 0.0 ? sum / weight : texelFetch( tDiffuse, c, 0 ).r ), 1.0 );

	}`;

export function createPost( renderer, scene, camera, { samples = 4 } = {} ) {

	const size = renderer.getDrawingBufferSize( new THREE.Vector2() );
	const rt = new THREE.WebGLRenderTarget( size.x, size.y, { type: THREE.HalfFloatType, samples } );
	const composer = new EffectComposer( renderer, rt );

	const renderPass = new RenderPass( scene, camera );
	const gtao = new GTAOPass( scene, camera, size.x, size.y );
	gtao.output = GTAOPass.OUTPUT.Default;
	gtao.updatePdMaterial( { depthPhi: 0.03, normalPhi: 8 } ); // plane distance (m) and normal falloff of the blur
	gtao.pdMaterial.fragmentShader = AO_TILE_BLUR;
	gtao.pdMaterial.needsUpdate = true;
	const smaa = new SMAAPass();
	const output = new OutputPass();

	composer.addPass( renderPass );
	composer.addPass( gtao );
	composer.addPass( smaa );
	composer.addPass( output );

	function setAO( ao = {} ) {

		gtao.enabled = ao.enabled !== false;
		gtao.blendIntensity = ao.blend ?? 1.0;
		gtao.updateGtaoMaterial( {
			radius: ao.radius ?? 0.3,
			distanceExponent: ao.distanceExponent ?? 1.4,
			thickness: ao.thickness ?? 1.0,
			distanceFallOff: ao.distanceFallOff ?? 1.0,
			scale: ao.scale ?? 1.0,
			samples: ao.samples ?? 16,
		} );

	}

	function setSize( w, h, pixelRatio ) {

		composer.setPixelRatio( pixelRatio );
		composer.setSize( w, h );

	}

	return { composer, passes: { renderPass, gtao, smaa, output }, setAO, setSize, render: () => composer.render() };

}
