// True mirrored views for the polished floor (soft, half size) and the mirror wall (full size, only when in view).
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const FLIP = new THREE.Matrix4().makeScale( - 1, 1, 1 );

/** One mirror plane: normal n (unit), offset w (n . p = w). The image is flipped left-right against the screen. */
function createView( n, w, { samples = 4 } = {} ) {

	const rt = new THREE.WebGLRenderTarget( 4, 4, { type: THREE.HalfFloatType, samples } );
	const cam = new THREE.PerspectiveCamera();
	cam.matrixAutoUpdate = cam.matrixWorldAutoUpdate = false;
	const R = new THREE.Matrix4().set(
		1 - 2 * n.x * n.x, - 2 * n.x * n.y, - 2 * n.x * n.z, 2 * w * n.x,
		- 2 * n.x * n.y, 1 - 2 * n.y * n.y, - 2 * n.y * n.z, 2 * w * n.y,
		- 2 * n.x * n.z, - 2 * n.y * n.z, 1 - 2 * n.z * n.z, 2 * w * n.z,
		0, 0, 0, 1 );
	const plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();

	function render( renderer, scene, camera, width, height ) {

		if ( rt.width !== width || rt.height !== height ) rt.setSize( width, height );
		cam.matrixWorld.multiplyMatrices( R, camera.matrixWorld ).multiply( FLIP );
		cam.matrixWorldInverse.copy( cam.matrixWorld ).invert();
		cam.projectionMatrix.copy( camera.projectionMatrix );
		cam.near = camera.near;
		cam.far = camera.far;
		// near plane = the mirror plane, so nothing behind it is drawn
		plane.normal.copy( n );
		plane.constant = - w;
		plane.applyMatrix4( cam.matrixWorldInverse );
		clip.set( plane.normal.x, plane.normal.y, plane.normal.z, plane.constant );
		const e = cam.projectionMatrix.elements;
		q.set( ( Math.sign( clip.x ) + e[ 8 ] ) / e[ 0 ], ( Math.sign( clip.y ) + e[ 9 ] ) / e[ 5 ], - 1, ( 1 + e[ 10 ] ) / e[ 14 ] );
		clip.multiplyScalar( 2 / clip.dot( q ) );
		e[ 2 ] = clip.x;
		e[ 6 ] = clip.y;
		e[ 10 ] = clip.z + 1;
		e[ 14 ] = clip.w;
		cam.projectionMatrixInverse.copy( cam.projectionMatrix ).invert();
		const was = renderer.getRenderTarget();
		renderer.setRenderTarget( rt );
		renderer.render( scene, cam );
		renderer.setRenderTarget( was );

	}

	return { rt, render, dispose: () => rt.dispose() };

}

// Gaussian spread of the floor's mirrored view: across the picture 0.55 %, up the picture 2.2 % of its height
// (light smears towards the viewer on a polished floor). Two full-kernel passes, so no grid or steps show.
const SPREAD = [ 0.0055, 0.022 ];
function createSpread() {

	const rt = [ 0, 1 ].map( () => new THREE.WebGLRenderTarget( 4, 4, { type: THREE.HalfFloatType, depthBuffer: false } ) );
	const mat = new THREE.ShaderMaterial( {
		uniforms: { t: { value: null }, d: { value: new THREE.Vector2() }, sigma: { value: 1 } }, depthTest: false, depthWrite: false, toneMapped: false,
		vertexShader: 'void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
		fragmentShader: /* glsl */`
			uniform sampler2D t;
			uniform vec2 d;
			uniform float sigma;
			void main() {

				vec2 px = 1.0 / vec2( textureSize( t, 0 ) ), uv = gl_FragCoord.xy * px;
				vec3 s = vec3( 0.0 );
				// steps of one pixel or less: wider steps would print thin light lines as a comb
				float w = 0.0, stp = min( 1.0, sigma / 8.0 );
				int n = int( min( ceil( 2.6 * sigma / stp ), 96.0 ) );
				for ( int i = - n; i <= n; i ++ ) {

					float x = float( i ) * stp, k = exp( - 0.5 * x * x / ( sigma * sigma ) );
					s += min( texture2D( t, uv + d * px * x ).rgb, vec3( 14.0 ) ) * k;
					w += k;

				}

				gl_FragColor = vec4( s / w, 1.0 );

			}`,
	} );
	const quad = new FullScreenQuad( mat );
	return ( renderer, src ) => {

		const was = renderer.getRenderTarget();
		for ( const i of [ 0, 1 ] ) {

			rt[ i ].setSize( src.width, src.height );
			mat.uniforms.t.value = i ? rt[ 0 ].texture : src.texture;
			mat.uniforms.d.value.set( i ? 0 : 1, i );
			mat.uniforms.sigma.value = SPREAD[ i ] * src.height;
			renderer.setRenderTarget( rt[ i ] );
			quad.render( renderer );

		}

		renderer.setRenderTarget( was );
		return rt[ 1 ].texture;

	};

}

export function createReflections( renderer, scene, { uniforms, floors, mirror, mirrorX } ) {

	const floor = createView( new THREE.Vector3( 0, 1, 0 ), 0.002 ), spread = createSpread();
	const wall = createView( new THREE.Vector3( - 1, 0, 0 ), - mirrorX );
	uniforms.whPlanar.value = floor.rt.texture;
	mirror.material.uniforms.tView.value = wall.rt.texture;
	mirror.geometry.computeBoundingBox();
	const size = new THREE.Vector2(), fr = new THREE.Frustum(), pm = new THREE.Matrix4();

	function prepare( camera ) {

		renderer.getDrawingBufferSize( size );
		const { x: w, y: h } = size;
		mirror.material.uniforms.uSize.value.set( w, h );
		uniforms.whPlanarSize.value.set( w, h, w >> 1, h >> 1 );
		fr.setFromProjectionMatrix( pm.multiplyMatrices( camera.projectionMatrix, camera.matrixWorldInverse.copy( camera.matrixWorld ).invert() ) );
		const p = camera.matrixWorld.elements;
		uniforms.whPlanarOn.value = 0; // inside a reflection the floor falls back to the room capture
		if ( p[ 12 ] < mirrorX - 0.01 && fr.intersectsBox( mirror.geometry.boundingBox ) ) {

			mirror.visible = false;
			wall.render( renderer, scene, camera, w, h );
			mirror.visible = true;

		}

		if ( p[ 13 ] > 0.01 ) {

			mirror.visible = floors.visible = false;
			floor.render( renderer, scene, camera, w >> 1, h >> 1 );
			uniforms.whPlanar.value = spread( renderer, floor.rt );
			mirror.visible = floors.visible = true;
			uniforms.whPlanarOn.value = 1;

		}

	}

	return { prepare };

}

/** The mirror wall: silvered glass showing the mirrored view, with a faint green edge tint. */
export function createMirrorViewMaterial() {

	return new THREE.ShaderMaterial( {
		name: 'wh-mirror-view',
		uniforms: { tView: { value: null }, uSize: { value: new THREE.Vector2( 1, 1 ) } },
		vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
		fragmentShader: /* glsl */`
			uniform sampler2D tView;
			uniform vec2 uSize;
			void main() {

				vec2 uv = gl_FragCoord.xy / uSize;
				gl_FragColor = vec4( texture2D( tView, vec2( 1.0 - uv.x, uv.y ) ).rgb * vec3( 0.90, 0.93, 0.92 ), 1.0 );

			}`,
	} );

}
