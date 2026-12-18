// Warehouse lighting: a physical sky + sun (shadowed, through rooflights, clerestories and the
// open roller door), an overhead soft key standing in for the high-bay grid (shadowed, soft),
// and image-based light captured from the warehouse interior itself (cube capture -> PMREM, two
// bounces), so metals reflect the real high-bays, rooflights and liner. Exterior surfaces get the
// sky's own PMREM instead. Shadows are static (renderer.shadowMap.autoUpdate = false) and are
// refreshed on demand (lighting.refreshShadows()).
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

const D2R = Math.PI / 180;

export const LIGHT_PRESETS = {
	morning: {
		sun: { az: 38, el: 33, color: 0xfff0dc, intensity: 5.2 },
		overhead: { color: 0xffeedb, intensity: 1.25, softness: 0.12 },
		sky: { turbidity: 4.5, rayleigh: 1.4, mieCoefficient: 0.004, mieDirectionalG: 0.8 },
		envIntensity: 1.0,
		exposure: 1.0,
		lampGain: 18,
		rooflightGain: 2.2,
	},
};

export function sunDir( az, el ) {

	const a = az * D2R, e = el * D2R;
	return new THREE.Vector3( Math.sin( a ) * Math.cos( e ), Math.sin( e ), Math.cos( a ) * Math.cos( e ) );

}

export function createLighting( renderer, scene, { building, materials: M, preset = 'morning' } = {} ) {

	const p = LIGHT_PRESETS[ preset ];
	const group = new THREE.Group();
	group.name = 'lighting';
	const dir = sunDir( p.sun.az, p.sun.el );

	// sky dome (background) -------------------------------------------------------------
	const sky = new Sky();
	sky.name = 'sky';
	sky.scale.setScalar( 4000 );
	const u = sky.material.uniforms;
	u.turbidity.value = p.sky.turbidity;
	u.rayleigh.value = p.sky.rayleigh;
	u.mieCoefficient.value = p.sky.mieCoefficient;
	u.mieDirectionalG.value = p.sky.mieDirectionalG;
	u.sunPosition.value.copy( dir );
	sky.userData.castShadow = false;
	group.add( sky );

	// sun --------------------------------------------------------------------------------
	const sun = new THREE.DirectionalLight( p.sun.color, p.sun.intensity );
	sun.name = 'sun';
	sun.castShadow = true;
	sun.shadow.mapSize.set( 4096, 4096 );
	sun.shadow.bias = - 0.0002;
	sun.shadow.normalBias = 0.02;
	sun.shadow.radius = 2.5;
	const sc = sun.shadow.camera;
	sc.left = - 40; sc.right = 40; sc.top = 30; sc.bottom = - 30; sc.near = 1; sc.far = 200;
	sun.position.copy( dir ).multiplyScalar( 90 );
	sun.target.position.set( 0, 0, 0 );
	group.add( sun, sun.target );

	// overhead soft key = the high-bay grid as one soft source from above -----------------
	const over = new THREE.DirectionalLight( p.overhead.color, p.overhead.intensity );
	over.name = 'highbay-key';
	over.castShadow = true;
	over.shadow.mapSize.set( 4096, 4096 );
	over.shadow.bias = - 0.0003;
	over.shadow.normalBias = 0.02;
	over.shadow.radius = 9;
	const oc = over.shadow.camera;
	oc.left = - 28.5; oc.right = 28.5; oc.top = 16; oc.bottom = - 16; oc.near = 1; oc.far = 30;
	over.position.set( 1.2, 20, 0.8 );
	over.target.position.set( 0, 0, 0 );
	over.shadow.intensity = 0.85;
	group.add( over, over.target );

	scene.add( group );

	// environments -----------------------------------------------------------------------
	const pmrem = new THREE.PMREMGenerator( renderer );
	let skyEnv = null, interiorEnv = null, mirrorEnv = null;
	function captureSky() {

		const s = new THREE.Scene();
		const sk = new Sky();
		sk.scale.setScalar( 1000 );
		Object.assign( sk.material.uniforms.turbidity, { value: p.sky.turbidity } );
		sk.material.uniforms.rayleigh.value = p.sky.rayleigh;
		sk.material.uniforms.mieCoefficient.value = p.sky.mieCoefficient;
		sk.material.uniforms.mieDirectionalG.value = p.sky.mieDirectionalG;
		sk.material.uniforms.sunPosition.value.copy( dir );
		s.add( sk );
		// ground bounce under the horizon
		const g = new THREE.Mesh( new THREE.CircleGeometry( 900, 32 ), new THREE.MeshBasicMaterial( { color: new THREE.Color( 0x4a4844 ).multiplyScalar( 0.5 ) } ) );
		g.rotation.x = - Math.PI / 2;
		g.position.y = - 2;
		s.add( g );
		skyEnv?.dispose();
		skyEnv = pmrem.fromScene( s, 0, 0.1, 2000 );
		sk.geometry.dispose();
		sk.material.dispose();
		return skyEnv.texture;

	}

	const cubeRT = new THREE.WebGLCubeRenderTarget( 256, { type: THREE.HalfFloatType, generateMipmaps: false } );
	const cubeCam = new THREE.CubeCamera( 0.05, 600, cubeRT );
	scene.add( cubeCam );

	/** Render the scene into a cube from `pos`; `hide` = objects to hide meanwhile. */
	function cube( pos, hide = [] ) {

		const was = hide.map( ( o ) => o.visible );
		hide.forEach( ( o ) => ( o.visible = false ) );
		const prevAuto = renderer.shadowMap.autoUpdate;
		renderer.shadowMap.autoUpdate = false;
		cubeCam.position.copy( pos );
		cubeCam.update( renderer, scene );
		renderer.shadowMap.autoUpdate = prevAuto;
		hide.forEach( ( o, i ) => ( o.visible = was[ i ] ) );
		return cubeRT;

	}

	/** Two-bounce interior capture from the gym's centre. */
	function captureInterior( hide = [] ) {

		const pos = new THREE.Vector3( - 2, 2.2, - 1 );
		for ( let pass = 0; pass < 2; pass ++ ) {

			cube( pos, hide );
			const next = pmrem.fromCubemap( cubeRT.texture );
			interiorEnv?.dispose();
			interiorEnv = next;
			scene.environment = interiorEnv.texture;

		}

		return interiorEnv.texture;

	}

	/** Cube capture for the box-projected mirror (from in front of the mirror wall). */
	function captureMirror( probe, hide = [] ) {

		const rt = new THREE.WebGLCubeRenderTarget( 512, { type: THREE.HalfFloatType, generateMipmaps: false } );
		const cam = new THREE.CubeCamera( 0.05, 600, rt );
		scene.add( cam );
		const was = hide.map( ( o ) => o.visible );
		hide.forEach( ( o ) => ( o.visible = false ) );
		cam.position.copy( probe );
		cam.update( renderer, scene );
		hide.forEach( ( o, i ) => ( o.visible = was[ i ] ) );
		scene.remove( cam );
		const next = pmrem.fromCubemap( rt.texture );
		rt.dispose();
		mirrorEnv?.dispose();
		mirrorEnv = next;
		return mirrorEnv.texture;

	}

	function applyExterior() {

		const t = skyEnv?.texture ?? captureSky();
		for ( const m of building?.exteriorMaterials ?? [] ) {

			m.envMap = t;
			m.envMapIntensity = 0.65;
			m.needsUpdate = true;

		}

	}

	function setLampGain( k ) {

		M.lamp.color.set( 0xfff1de ).multiplyScalar( k );
		M.rooflight.emissiveIntensity = p.rooflightGain;

	}

	function refreshShadows() {

		renderer.shadowMap.needsUpdate = true;

	}

	setLampGain( p.lampGain );
	renderer.toneMappingExposure = p.exposure;
	scene.environmentIntensity = p.envIntensity;

	return {
		group, sun, over, sky, preset: p, sunDir: dir,
		captureSky, captureInterior, captureMirror, applyExterior, refreshShadows, setLampGain,
		get skyEnv() {

			return skyEnv?.texture ?? null;

		},
		get interiorEnv() {

			return interiorEnv?.texture ?? null;

		},
	};

}
