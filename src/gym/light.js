// Light of a gym: lamp rows, daylight through windows and open doors, and the soft light and floor shadows baked at start-up
// by the warehouse's baker (src/scene/warehouse/gi.js), so machines stand on the floor instead of floating over it.
//   const light = createLight( renderer, scene, plan, room, equipment );
//   light.bake( directions );   // after the programs are compiled, and again when pieces have moved
import * as THREE from 'three';
import { BAKE_LAYER, createGI, patchMaterial } from '../scene/warehouse/gi.js';
import { createConcreteMaterial, createTurfMaterial } from '../scene/warehouse/materials.js';

// level = mean soft light 1.1 m above the floor that the picture is balanced to
const MOODS = {
	day: { level: 0.66, lamp: 0xfffbf5, glow: 9, gain: 2.6, sun: 7, sunColor: 0xfff0dc, sky: 1.0, zenith: [ 0.5, 0.75, 1.2 ], horizon: [ 1.35, 1.42, 1.5 ] },
	bright: { level: 0.8, lamp: 0xfffdf9, glow: 14, gain: 5, sun: 0, sky: 0.8, zenith: [ 1.1, 1.2, 1.32 ], horizon: [ 1.6, 1.65, 1.7 ] },
	evening: { level: 0.38, lamp: 0xffe6c8, glow: 11, gain: 4, sun: 0, sky: 0.03, zenith: [ 0.16, 0.3, 0.8 ], horizon: [ 0.9, 0.8, 0.95 ] },
};
const WALL_AZ = { south: 0, east: 90, north: 180, west: - 90 };
const FLAT = new Set( [ 'lifting-platform', 'hvls-fan', 'speakers' ] ); // throw no soft shadow

/** The world outside the openings: a sky dome, a yard and a hedge. */
function createOutside( mood ) {

	const g = new THREE.Group();
	g.name = 'outside';
	const dome = new THREE.SphereGeometry( 180, 32, 24 ), p = dome.attributes.position, c = [], zenith = new THREE.Color( ...mood.zenith ), horizon = new THREE.Color( ...mood.horizon ), q = new THREE.Color();
	for ( let i = 0; i < p.count; i ++ ) c.push( ...q.copy( horizon ).lerp( zenith, Math.min( 1, Math.max( 0, p.getY( i ) / 180 ) ) ** 0.55 ).multiplyScalar( mood.sky ).toArray() );
	dome.setAttribute( 'color', new THREE.Float32BufferAttribute( c, 3 ) );
	g.add( new THREE.Mesh( dome, new THREE.MeshBasicMaterial( { vertexColors: true, side: THREE.BackSide, name: 'gym-sky' } ) ) );
	const yard = new THREE.Mesh( new THREE.CircleGeometry( 19, 60 ).rotateX( - Math.PI / 2 ).translate( 0, - 0.11, 0 ), createConcreteMaterial( { color: 0x8f8d88, roughness: 0.85, scuff: 0.2, joint: 4 } ) );
	const lawn = new THREE.Mesh( new THREE.CircleGeometry( 60, 40 ).rotateX( - Math.PI / 2 ).translate( 0, - 0.16, 0 ), createTurfMaterial( { color: '#4f6f35', lanes: [ 99, 99, 99 ], tickFrom: 0, tickStep: 1000 } ) );
	yard.receiveShadow = true;
	// a clipped hedge: a ring pushed in and out by noise, dark between the leaves and lighter on top
	const ring = new THREE.TorusGeometry( 25, 1.35, 22, 900 ).rotateX( Math.PI / 2 ).translate( 0, 0.55, 0 ), v = ring.attributes.position, tint = [], leaf = new THREE.Color( '#5d7a3c' );
	const wave = ( a, h ) => Math.sin( a * 61 + h * 5 ) * 0.4 + Math.sin( a * 167 - h * 9 ) * 0.35 + Math.sin( a * 419 + h * 17 ) * 0.3;
	for ( let i = 0; i < v.count; i ++ ) {

		const a = Math.round( Math.atan2( v.getZ( i ), v.getX( i ) ) * 1e5 ) / 1e5, y = v.getY( i ), n = wave( a, y ), k = 1 - 0.006 * n;
		v.setXYZ( i, v.getX( i ) * k, y + 0.07 * n, v.getZ( i ) * k );
		tint.push( ...q.copy( leaf ).multiplyScalar( Math.max( 0.35, 0.85 + 0.25 * n + 0.2 * ( y - 0.8 ) ) ).toArray() );

	}

	ring.setAttribute( 'color', new THREE.Float32BufferAttribute( tint, 3 ) );
	ring.computeVertexNormals();
	g.add( yard, lawn, new THREE.Mesh( ring, new THREE.MeshStandardMaterial( { vertexColors: true, roughness: 0.95, name: 'gym-hedge' } ) ) );
	return g;

}

export function createLight( renderer, scene, plan, room, equipment ) {

	const mood = { ...MOODS[ plan.mood.name ], ...plan.mood }, { length, width, height } = plan.room;
	const outside = createOutside( mood );
	scene.add( outside );

	// ---- sun: comes in through the largest opening, 34 deg to one side of it, unless mood.sun = [ azimuth, elevation ] says otherwise
	const open = [ ...plan.room.windows, ...plan.room.doors.filter( ( d ) => d.kind === 'glass' || d.open > 0 ) ].sort( ( a, b ) => b.width * b.height - a.width * a.height )[ 0 ];
	const strength = Array.isArray( plan.mood.sun ) ? MOODS.day.sun : mood.sun;
	let sun = null;
	if ( strength && open ) {

		const [ az, el ] = ( Array.isArray( plan.mood.sun ) ? plan.mood.sun : [ WALL_AZ[ open.wall ] + 34, 36 ] ).map( ( d ) => d * Math.PI / 180 );
		sun = new THREE.DirectionalLight( mood.sunColor ?? MOODS.day.sunColor, strength );
		sun.name = 'sun';
		sun.position.set( Math.sin( az ) * Math.cos( el ), Math.sin( el ), Math.cos( az ) * Math.cos( el ) ).multiplyScalar( 40 );
		sun.castShadow = true;
		sun.shadow.mapSize.set( 4096, 4096 );
		sun.shadow.bias = - 0.0002;
		sun.shadow.normalBias = 0.012;
		sun.shadow.radius = 2;
		const c = sun.shadow.camera, b = new THREE.Box3(), v = new THREE.Vector3();
		c.position.copy( sun.position );
		c.lookAt( 0, 0, 0 );
		c.updateMatrixWorld();
		for ( let k = 0; k < 8; k ++ ) b.expandByPoint( v.set( ( k & 1 ? 1 : - 1 ) * ( length / 2 + 0.4 ), k & 2 ? height + 0.2 : - 0.15, ( k & 4 ? 1 : - 1 ) * ( width / 2 + 0.4 ) ).applyMatrix4( c.matrixWorldInverse ) );
		Object.assign( c, { left: b.min.x, right: b.max.x, bottom: b.min.y, top: b.max.y, near: - b.max.z - 1, far: - b.min.z + 1 } );
		c.updateProjectionMatrix();
		scene.add( sun, sun.target );

	}

	// ---- baked soft light
	const probe = new THREE.Vector3( 0, Math.min( height * 0.55, 2.2 ), 0 );
	const box = new THREE.Box3( new THREE.Vector3( - length / 2, 0, - width / 2 ), new THREE.Vector3( length / 2, height, width / 2 ) );
	const lamps = room.lamps.length ? room.lamps.map( ( l ) => ( { ...l, spread: 0.17 * l.y, gain: mood.gain } ) ) : [ { a: [ 0, 0 ], b: [ 0.1, 0 ], y: height, spread: 1, gain: 0 } ];
	const gi = createGI( renderer, { probe, box, lamps, lampColor: new THREE.Color( mood.lamp ) } );
	const lamp = room.materials.lamp.color;
	const setLamps = ( k ) => lamp.set( mood.lamp ).multiplyScalar( k );
	setLamps( mood.glow );

	const cubeRT = new THREE.WebGLCubeRenderTarget( 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter } );
	const cube = new THREE.CubeCamera( 0.05, 400, cubeRT ), pmrem = new THREE.PMREMGenerator( renderer );
	cube.position.copy( probe );
	// a plain grey room until the first bake, the size of the real capture, so no shader is compiled twice
	const grey = new THREE.Scene();
	grey.background = new THREE.Color( 0.5, 0.5, 0.5 );
	let env = pmrem.fromScene( grey, 0, 0.1, 10, { size: 512 } );
	scene.environment = env.texture;

	for ( const k of equipment.kinds ) if ( ! FLAT.has( k.slots[ 0 ].asset ) ) k.group.traverse( ( o ) => o.isMesh && ! o.userData.fx && o.layers.enable( BAKE_LAYER ) );
	equipment.group.traverse( ( o ) => {

		for ( const m of [ o.material ].flat() ) if ( m && m.metalness < 0.5 && ! m.transparent ) patchMaterial( m, gi.uniforms, { floor: m.userData.floor, gloss: 2.0 } );
		for ( const m of [ o.material ].flat() ) if ( m ) patchMaterial( m, gi.uniforms, { floor: m.userData.floor } );

	} );
	const floors = new Set();
	room.floors.traverse( ( o ) => o.material && floors.add( o.material ) );
	room.group.traverse( ( o ) => {

		for ( const m of [ o.material ].flat() ) if ( m ) patchMaterial( m, gi.uniforms, { floor: floors.has( m ) } );

	} );

	/** Capture the empty room, bake the soft light from it, once more so that it bounces, then capture the reflections. */
	function bake( directions = 160 ) {

		const hidden = [ equipment.group, ...room.mirrors ], was = hidden.map( ( o ) => o.visible );
		const shoot = () => {

			hidden.forEach( ( o ) => ( o.visible = false ) );
			scene.add( cube );
			cube.update( renderer, scene );
			scene.remove( cube );
			hidden.forEach( ( o, i ) => ( o.visible = was[ i ] ) );

		};

		renderer.shadowMap.needsUpdate = true;
		gi.uniforms.whAmbient.value = 1;
		for ( const n of [ 48, directions ] ) {

			setLamps( 0 ); // the baker adds the lamp rows itself, exactly
			shoot();
			gi.bake( scene, cubeRT.texture, n );
			gi.uniforms.whAmbient.value = balance();

		}

		setLamps( mood.glow );
		shoot();
		const old = env;
		env = pmrem.fromCubemap( cubeRT.texture );
		scene.environment = env.texture;
		old.dispose();
		renderer.shadowMap.needsUpdate = true;

	}

	/** Gain that brings the mean soft light at chest height to the mood's level, so small and large rooms come out alike. */
	function balance() {

		const t = gi.uniforms.whVolA.value.image, f = THREE.DataUtils.fromHalfFloat, cell = 0.4, y = 2;
		let sum = 0, n = 0;
		for ( let z = 0; z < t.height; z ++ ) for ( let x = 0; x < t.width; x ++ ) {

			if ( Math.abs( - 21 + ( x + 0.5 ) * cell ) > length / 2 - 0.4 || Math.abs( - 13 + ( z + 0.5 ) * cell ) > width / 2 - 0.4 ) continue;
			const i = ( ( y * t.height + z ) * t.width + x ) * 4;
			sum += 0.2126 * f( t.data[ i ] ) + 0.7152 * f( t.data[ i + 1 ] ) + 0.0722 * f( t.data[ i + 2 ] );
			n ++;

		}

		return n && sum ? THREE.MathUtils.clamp( mood.level * n / sum, 0.05, 6 ) : 1;

	}

	return { bake, sun, gi, mood, outside };

}
