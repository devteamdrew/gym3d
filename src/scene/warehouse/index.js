// Warehouse gym scene: building shell + floors + equipment + placeholders + lighting.
//   const wh = createWarehouse( renderer, scene );   // builds everything and captures the env maps
//   wh.update( dt );                                // animation hooks (lat pulldown rep)
//   wh.setPlaceholders( on ), wh.setLabels( on ), wh.setRoof( on ), wh.zoneView( id )
import * as THREE from 'three';
import { createWarehouseMaterials, createMirrorMaterial } from './materials.js';
import { createBuilding } from './building.js';
import { createEquipment } from './equipment.js';
import { createLighting } from './lighting.js';
import { ZONES, FLOORS, BUILDING } from './layout.js';

export { ZONES, SLOTS, BUILDING } from './layout.js';
export { ROUTE, SHOTS, createRoutePlayer } from './route.js';
export { CATALOGUE, CATEGORIES } from './catalogue.js';

const easeInOutSine = ( t ) => 0.5 - 0.5 * Math.cos( Math.PI * t );

export function createWarehouse( renderer, scene, o = {} ) {

	const t0 = performance.now();
	const M = createWarehouseMaterials();
	const building = createBuilding( M );
	scene.add( building.root );
	const equipment = createEquipment();
	scene.add( equipment.group, equipment.placeholders, equipment.labels );
	const lighting = createLighting( renderer, scene, { building, materials: M } );

	// the overhead (high-bay) key only sees the equipment and the east block in its shadow map:
	// the fittings hang below the trusses, so roof, structure and services do not shade them
	lighting.over.shadow.camera.layers.set( 1 );
	for ( const g of [ equipment.group, building.parts.eastBlock ] ) g.traverse( ( o ) => o.layers.enable( 1 ) );

	// image-based light: sky for the exterior, the interior captured twice (bounce)
	const skyTex = lighting.captureSky();
	lighting.applyExterior();
	scene.environment = skyTex; // so every program is compiled once, with an env map
	const hideForCapture = [ equipment.placeholders, equipment.labels ];
	const mirror = new THREE.Mesh( building.mirrors.geometry, createMirrorMaterial( { envMap: skyTex, probe: building.mirrors.probe, box: building.mirrors.box } ) );
	mirror.name = 'mirror-wall';
	mirror.castShadow = false;
	mirror.receiveShadow = false;

	/** Compile all programs (parallel), then capture the interior + mirror env maps. */
	async function init( camera ) {

		const t = performance.now();
		renderer.shadowMap.needsUpdate = true;
		await renderer.compileAsync( scene, camera );
		const tc = performance.now();
		lighting.captureInterior( [ ...hideForCapture ] );
		// mirror wall (box-projected capture from in front of it)
		mirror.material.envMap = lighting.captureMirror( building.mirrors.probe, hideForCapture );
		mirror.material.needsUpdate = true;
		building.parts.fittings.add( mirror );
		await renderer.compileAsync( scene, camera );
		renderer.shadowMap.needsUpdate = true;
		timings.compileMs = Math.round( tc - t );
		timings.captureMs = Math.round( performance.now() - tc );
		return timings;

	}

	const timings = {};

	// animation hooks: live setters driven by the scene (CONVENTIONS.md "Controls")
	const anims = equipment.live.map( ( l ) => ( { ...l, t: 0, setter: l.root.userData[ `set${l.s.anim.control[ 0 ].toUpperCase()}${l.s.anim.control.slice( 1 )}` ] } ) );
	let animOn = o.animate ?? true;
	let animShadowTick = 0;

	function update( dt ) {

		if ( ! animOn ) return;
		for ( const a of anims ) {

			if ( typeof a.setter !== 'function' ) continue;
			a.t += dt;
			// natural rep: 1.2 s pull, 0.3 s hold, 1.8 s return, 0.6 s rest
			const cyc = 3.9, t = a.t % cyc;
			let v = 0;
			if ( t < 1.2 ) v = easeInOutSine( t / 1.2 );
			else if ( t < 1.5 ) v = 1 - 0.01 * ( ( t - 1.2 ) / 0.3 );
			else if ( t < 3.3 ) v = 0.99 * ( 1 - easeInOutSine( ( t - 1.5 ) / 1.8 ) );
			a.setter( v * 0.97 );

		}

		if ( anims.length && ++ animShadowTick % 6 === 0 ) lighting.refreshShadows();

	}

	/** Set a live control directly (e.g. still renders: pull = 0.55). */
	function setPose( control, value ) {

		for ( const a of anims ) if ( a.s.anim.control === control && typeof a.setter === 'function' ) a.setter( value );
		lighting.refreshShadows();

	}

	function setPlaceholders( on ) {

		equipment.placeholders.visible = !! on;
		equipment.labels.visible = !! on && labelsOn;

	}

	let labelsOn = true;
	function setLabels( on ) {

		labelsOn = !! on;
		equipment.labels.visible = labelsOn && equipment.placeholders.visible;

	}

	function setRoof( on ) {

		for ( const k of [ 'roof', 'structure', 'services', 'lights' ] ) building.parts[ k ].visible = !! on;
		lighting.refreshShadows();

	}

	/** A camera view onto a zone: { pos, look }. */
	function zoneView( id ) {

		const z = ZONES.find( ( q ) => q.id === id );
		if ( ! z ) return null;
		const [ x0, x1, z0, z1 ] = z.rect;
		const w = x1 - x0, d = z1 - z0, y = FLOORS[ z.floor ] ?? 0;
		const c = new THREE.Vector3( ( x0 + x1 ) / 2, y + 0.9, ( z0 + z1 ) / 2 );
		const size = Math.max( w, d );
		const pos = new THREE.Vector3( c.x + Math.min( 0.32 * w, 6 ), y + Math.max( 3.2, 0.32 * size ), Math.min( z1 + 0.35 * size + 1.5, BUILDING.span / 2 - 0.8 ) );
		if ( id === 'cardio' ) pos.set( 25.6, y + 2.0, 4.0 );
		if ( id === 'reception' ) pos.set( 25.5, 1.7, 13.5 );
		return { pos, look: c };

	}

	return {
		building, equipment, lighting, materials: M, mirror,
		init, timings, update, setPose, setPlaceholders, setLabels, setRoof, zoneView,
		setAnimate( on ) {

			animOn = !! on;

		},
		buildMs: Math.round( performance.now() - t0 ),
	};

}
