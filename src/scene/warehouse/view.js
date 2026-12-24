// How the gym is meant to be looked at: renderer settings and post chain, shared by the scene page and the tour.
//   const renderer = createWarehouseRenderer( { canvas? } );
//   const post = createWarehousePost( renderer, scene, camera, { samples? } );   // post.render(), post.setSize( w, h, pixelRatio )
import * as THREE from 'three';
import { createPost } from '../../core/post.js';

export function createWarehouseRenderer( o = {} ) {

	const renderer = new THREE.WebGLRenderer( { antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false, ...o } );
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	renderer.toneMapping = THREE.NeutralToneMapping; // keeps reds red and whites white
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFShadowMap;
	renderer.shadowMap.autoUpdate = false; // refreshed by wh.setTime
	renderer.info.autoReset = false;
	return renderer;

}

export function createWarehousePost( renderer, scene, camera, o = {} ) {

	const post = createPost( renderer, scene, camera, o );
	post.setAO( { radius: 0.3, distanceExponent: 1.5, thickness: 1.0, scale: 1.0, samples: 16, distanceFallOff: 1.0 } );
	// the AO pass renders its own depth + normals of the whole scene: glass and other transparent things must not occlude in it
	const gtao = post.passes.gtao, render = gtao.render.bind( gtao );
	gtao.render = ( ...args ) => {

		const skip = [];
		scene.traverseVisible( ( o ) => {

			const m = o.material;
			if ( o.isSprite || o.isLine || o.isPoints || ( m && ! Array.isArray( m ) && m.transparent ) ) skip.push( o );

		} );
		for ( const o of skip ) o.visible = false;
		render( ...args );
		for ( const o of skip ) o.visible = true;

	};

	return post;

}
