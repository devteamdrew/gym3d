// Gym lighting. One moving-free recipe: warm low sun through clerestories, rooflights and the open door (the only
// light with a shadow map, drawn every frame so machine shadows follow their motion), and neutral LED lines over the
// aisles whose soft light, shadows and bounce are baked by gi.js. Reflections come from two captures of the empty
// room and the live mirrored views in reflect.js.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { createGI, BAKE_LAYER } from './gi.js';
import { LED_LINES } from './building.js';

const D2R = Math.PI / 180;

export const LIGHT = {
	sun: { az: 38, el: 33, color: 0xffe2c4, intensity: 6.5 },
	sky: { turbidity: 3.2, rayleigh: 1.1, mieCoefficient: 0.004, mieDirectionalG: 0.8 },
	led: { color: 0xfff4e6, emission: 26, gain: 4.6 }, // look of the diffuser, light it gives in the bake
	rooflight: 1.6,
	exposure: 1.0,
	skySaturation: 0.55, // the sky model is bluer than a camera set for the room shows it
	exterior: 0.6,
};

export function sunDir( az, el ) {

	const a = az * D2R, e = el * D2R;
	return new THREE.Vector3( Math.sin( a ) * Math.cos( e ), Math.sin( e ), Math.cos( a ) * Math.cos( e ) );

}

export function createLighting( renderer, scene, { building, materials: M } ) {

	const group = new THREE.Group();
	group.name = 'lighting';
	const dir = sunDir( LIGHT.sun.az, LIGHT.sun.el );
	const skyOf = ( size ) => {

		const s = new Sky(), u = s.material.uniforms;
		s.scale.setScalar( size );
		for ( const [ k, v ] of Object.entries( LIGHT.sky ) ) u[ k ].value = v;
		u.sunPosition.value.copy( dir );
		s.material.fragmentShader = s.material.fragmentShader.replace( 'gl_FragColor = vec4( texColor, 1.0 );', 'gl_FragColor = vec4( mix( vec3( dot( texColor, vec3( 0.2126, 0.7152, 0.0722 ) ) ), texColor, SKY_SATURATION ), 1.0 );' );
		s.material.defines = { SKY_SATURATION: LIGHT.skySaturation.toFixed( 2 ) };
		return s;

	};

	const sky = skyOf( 4000 );
	sky.name = 'sky';
	group.add( sky );

	// sun: the shadow map is fitted to the building in the light's own frame and never moves, so edges cannot crawl
	const sun = new THREE.DirectionalLight( LIGHT.sun.color, LIGHT.sun.intensity );
	sun.name = 'sun';
	sun.castShadow = true;
	sun.shadow.mapSize.set( 4096, 4096 );
	sun.shadow.bias = - 0.00025;
	sun.shadow.normalBias = 0.025;
	sun.shadow.radius = 2.4;
	sun.position.copy( dir ).multiplyScalar( 60 );
	group.add( sun, sun.target );
	scene.add( group );
	{

		const c = sun.shadow.camera, v = new THREE.Vector3(), b = new THREE.Box3();
		c.position.copy( sun.position );
		c.lookAt( 0, 0, 0 );
		c.updateMatrixWorld();
		for ( let k = 0; k < 8; k ++ ) b.expandByPoint( v.set( k & 1 ? 21.8 : - 21.8, k & 2 ? 10.2 : - 0.1, k & 4 ? 13.8 : - 13.8 ).applyMatrix4( c.matrixWorldInverse ) );
		Object.assign( c, { left: b.min.x, right: b.max.x, bottom: b.min.y, top: b.max.y, near: - b.max.z - 1, far: - b.min.z + 1 } );
		c.updateProjectionMatrix();

	}

	// room captures -----------------------------------------------------------------------
	const pmrem = new THREE.PMREMGenerator( renderer );
	const probe = new THREE.Vector3( - 3, 3.0, 0.5 );
	const box = new THREE.Box3( new THREE.Vector3( - 20.55, 0, - 12.55 ), new THREE.Vector3( 20.55, 7.2, 12.55 ) );
	const gi = createGI( renderer, { probe, box, lamps: LED_LINES.map( ( l ) => ( { ...l, spread: l.spread ?? 1.0, gain: LIGHT.led.gain * ( l.gain ?? 1 ) } ) ) } );
	const cubeRT = new THREE.WebGLCubeRenderTarget( 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter } );
	const cubeCam = new THREE.CubeCamera( 0.05, 600, cubeRT );
	cubeCam.position.copy( probe );
	// the sky capture has the room capture's size: another size would compile every shader twice
	let skyEnv = null, roomEnv = null;

	function captureSky() {

		const s = new THREE.Scene(), sk = skyOf( 1000 );
		sk.material.defines = { SKY_SATURATION: '0.22' }; // light on the outside walls: white balanced, the visible sky stays blue
		s.add( sk );
		const g = new THREE.Mesh( new THREE.CircleGeometry( 900, 32 ), new THREE.MeshBasicMaterial( { color: new THREE.Color( 0x4a4844 ).multiplyScalar( 0.5 ) } ) );
		g.rotation.x = - Math.PI / 2;
		g.position.y = - 2;
		s.add( g );
		skyEnv = pmrem.fromScene( s, 0, 0.1, 2000, { size: 512 } );
		sk.geometry.dispose();
		sk.material.dispose();
		for ( const m of building.exteriorMaterials ) {

			m.envMap = skyEnv.texture;
			m.envMapIntensity = LIGHT.exterior;

		}

		return skyEnv.texture;

	}

	// small glowing things are far below the bake's angular step: off in the bake, on in the reflections
	const glow = [ M.ledRed, M.signWhite, M.signRed ].map( ( m ) => ( { m, c: m.color.clone() } ) ), halos = [];
	building.root.traverse( ( o ) => o.material?.name === 'wh-sign-halo' && halos.push( { m: o.material, k: o.material.emissiveIntensity } ) );
	const setGlow = ( on ) => {

		for ( const { m, c } of glow ) m.color.copy( c ).multiplyScalar( on );
		for ( const { m, k } of halos ) m.emissiveIntensity = k * on;

	};

	const setLed = ( k ) => M.led.color.set( LIGHT.led.color ).multiplyScalar( k );

	/** Capture the empty room, bake the soft light from it, repeat once so the light bounces, then the final reflections. */
	function bake( { directions = 256, hide = [] } = {} ) {

		const was = hide.map( ( o ) => o.visible );
		const shoot = () => {

			hide.forEach( ( o ) => ( o.visible = false ) );
			scene.add( cubeCam );
			cubeCam.update( renderer, scene );
			scene.remove( cubeCam );
			hide.forEach( ( o, i ) => ( o.visible = was[ i ] ) );

		};

		for ( const n of [ 48, directions ] ) {

			setGlow( 0 );
			setLed( 0 ); // the bake adds the LED lines itself, exactly
			shoot();
			gi.bake( scene, cubeRT.texture, n );

		}

		setGlow( 1 );
		setLed( LIGHT.led.emission );
		shoot();
		roomEnv?.dispose();
		roomEnv = pmrem.fromCubemap( cubeRT.texture );
		scene.environment = roomEnv.texture;

	}

	setLed( LIGHT.led.emission );
	M.rooflight.emissiveIntensity = LIGHT.rooflight;
	renderer.toneMappingExposure = LIGHT.exposure;

	return { exposure: LIGHT.exposure, group, sun, sky, sunDir: dir, gi, captureSky, bake, refreshShadows: () => ( renderer.shadowMap.needsUpdate = true ), BAKE_LAYER };

}
