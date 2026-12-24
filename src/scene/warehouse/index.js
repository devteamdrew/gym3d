// Warehouse gym scene: building shell, floors, all equipment (loaded, moving), lighting.
//   const wh = createWarehouse( renderer, scene );   // builds everything
//   await wh.init( camera );                         // compiles, captures reflections and bakes the soft light
//   wh.setTime( t );                                 // every moving thing from absolute time t (s); pure function of t
//   wh.prepareFrame( camera );                       // once per rendered frame, after the camera is placed and setTime
//   wh.colliders()                                   // world boxes of equipment and building parts
import * as THREE from 'three';
import { createWarehouseMaterials } from './materials.js';
import { patchMaterial } from './gi.js';
import { createReflections, createMirrorViewMaterial } from './reflect.js';
import { createBuilding, LED_LINES, DUCT_Z } from './building.js';
import { createEquipment } from './equipment.js';
import { createLighting } from './lighting.js';
import { ZONES, FLOORS, BUILDING, PLINTHS } from './layout.js';

export { ZONES, SLOTS, WALKWAYS, PLINTHS, BUILDING } from './layout.js';
export { SHOTS } from './shots.js';

export function createWarehouse( renderer, scene, opts = {} ) {

	const t0 = performance.now();
	const M = createWarehouseMaterials();
	const building = createBuilding( M );
	scene.add( building.root );
	const equipment = createEquipment();
	scene.add( equipment.group );
	for ( const i of equipment.issues ) console.error( `[warehouse] ${i}` );
	const lighting = createLighting( renderer, scene, { building, materials: M } );
	const mirror = new THREE.Mesh( building.mirrors.geometry, createMirrorViewMaterial() );
	mirror.name = 'mirror-wall';
	building.parts.fittings.add( mirror );

	// what blocks soft light in the bake: machines and the deck; flat kit on the floor and the ceiling fans do not
	const FLAT = new Set( [ 'lifting-platform', 'hvls-fan', 'speakers' ] );
	for ( const k of equipment.kinds ) {

		const id = k.slots[ 0 ].asset;
		if ( ! FLAT.has( id ) ) k.group.traverse( ( o ) => o.isMesh && ! o.userData.fx && o.layers.enable( lighting.BAKE_LAYER ) );
		if ( id === 'hvls-fan' ) k.group.traverse( ( o ) => ( o.castShadow = false ) ); // no strobing blade shadows over the floor

	}

	building.parts.eastBlock.traverse( ( o ) => o.isMesh && ! o.material.transparent && o.layers.enable( lighting.BAKE_LAYER ) );
	building.parts.fittings.traverse( ( o ) => o.name.startsWith( 'plinth' ) && o.layers.enable( lighting.BAKE_LAYER ) );

	scene.environment = lighting.captureSky(); // so every program is compiled once, with an env map
	const outside = new Set( building.exteriorMaterials ), floors = new Set( [ M.concrete, M.rubber, M.rubberDeck, M.rubberPlatform, M.turf, M.timber ] );
	equipment.group.traverse( ( o ) => {

		for ( const m of [ o.material ].flat() ) if ( m && m.metalness < 0.5 && ! m.transparent ) patchMaterial( m, lighting.gi.uniforms, { floor: m.userData.floor, gloss: 2.4 } );

	} );
	scene.traverse( ( o ) => {

		for ( const m of [ o.material ].flat() ) if ( m && ! outside.has( m ) ) patchMaterial( m, lighting.gi.uniforms, { floor: floors.has( m ) || m.userData.floor, planar: m === M.concrete } );

	} );
	const reflections = createReflections( renderer, scene, { uniforms: lighting.gi.uniforms, floors: building.parts.floors, mirror, mirrorX: building.mirrors.x } );
	const timings = {};

	// programs differ between the canvas and a render target (tone mapping, output colour space), and everything
	// here draws into render targets: compile for those, in parallel, or the first real frame compiles them one by one
	const rt = new THREE.WebGLRenderTarget( 4, 4, { type: THREE.HalfFloatType } );
	async function compile( camera ) {

		renderer.setRenderTarget( rt );
		const done = renderer.compileAsync( scene, camera );
		renderer.setRenderTarget( null );
		await done;

	}

	/** Compile all programs in parallel, bake the soft light, capture the reflections. onStep( 'compile' | 'light' ) is awaited before each part. */
	async function init( camera, { onStep = null } = {} ) {

		const t = performance.now();
		equipment.setTime( 0 );
		lighting.refreshShadows();
		await onStep?.( 'compile' );
		await compile( camera );
		await onStep?.( 'light' );
		const tc = performance.now();
		lighting.bake( { directions: opts.bakeDirections ?? 256, hide: [ equipment.group, mirror ] } );
		lighting.refreshShadows();
		timings.compileMs = Math.round( tc - t );
		timings.bakeMs = Math.round( performance.now() - tc );
		return timings;

	}

	let last = null;
	function setTime( t ) {

		if ( t === last ) return;
		last = t;
		equipment.setTime( t );
		lighting.refreshShadows();

	}

	/** Exposure is one fixed value, indoors and out; the tour calls this so both pages share it. */
	const applyExposure = () => ( renderer.toneMappingExposure = lighting.exposure );

	/** Once per rendered frame, after setTime and camera.updateMatrixWorld(): the live mirrored views (floor, mirror wall). */
	function prepareFrame( camera ) {

		reflections.prepare( camera );

	}

	/** World boxes of all equipment (over its whole motion) and of the building parts a camera could hit. */
	function colliders() {

		const box = ( id, x0, x1, y0, y1, z0, z1 ) => ( { id, asset: 'building', box: new THREE.Box3( new THREE.Vector3( x0, y0, z0 ), new THREE.Vector3( x1, y1, z1 ) ) } );
		const B = BUILDING, L = B.length / 2, W = B.span / 2, m = B.mezzanine, rd = B.rollerDoor, op = B.receptionOpening, ex = B.eastBlockWall, v = B.stairVoid;
		const out = equipment.colliders();
		out.push(
			box( 'wall-west', - L - 0.5, - L + 0.46, 0, 9, - W, W ), box( 'wall-east', L - 0.46, L + 0.5, 0, 9, - W, W ), box( 'wall-north', - L, L, 0, 9, - W - 0.5, - W + 0.59 ),
			box( 'wall-south-west', - L, rd.x[ 0 ], 0, 9, W - 0.59, W + 0.5 ), box( 'wall-south-east', rd.x[ 1 ], L, 0, 9, W - 0.59, W + 0.5 ), box( 'door-head', rd.x[ 0 ] - 0.4, rd.x[ 1 ] + 0.4, rd.height, 9, W - 0.95, W + 0.5 ),
			box( 'mezzanine-west', ex - 0.17, v[ 0 ], m.level - 0.5, m.level + 0.05, - W, W ), box( 'mezzanine', ex, L, m.level - m.slab, m.level + 0.05, - W, v[ 2 ] ), box( 'balustrade', ex - 0.17, ex - 0.05, m.level, m.level + 1.16, - W, W ),
			box( 'east-block-wall', ex - 0.02, ex + 0.2, 0, m.level - 0.4, - W, op[ 0 ] ), box( 'reception-screen', ex, ex + 0.12, 0, m.level - 0.4, op[ 1 ], W ), box( 'reception-wall', ex, L, 0, m.level, 1.8, 2.04 ), box( 'reception-sign', 16.4, 18.8, 2.5, 3.05, 2.0, 2.2 ),
			box( 'stair', v[ 0 ], v[ 1 ], 0, m.level + 0.1, v[ 2 ], v[ 3 ] ),
			box( 'stair-guard', v[ 0 ], v[ 1 ] + 0.06, m.level, m.level + 1.16, v[ 2 ] - 0.06, v[ 2 ] ), box( 'stair-guard-end', v[ 1 ], v[ 1 ] + 0.06, m.level, m.level + 1.16, v[ 2 ], v[ 3 ] + 0.3 ),
			box( 'gym3d-sign', - L, - L + 0.92, B.sign.y - B.sign.height / 2 - 0.4, B.sign.y + B.sign.height / 2 + 0.4, B.sign.z - 5.85, B.sign.z + 5.85 ),
			box( 'roof-structure', - L, L, B.trussBottom - 0.02, 10, - W, W ),
		);
		for ( const z of DUCT_Z ) out.push( box( `duct${z}`, - 19.9, 12.7, B.trussBottom - 0.6, B.trussBottom, z - 0.34, z + 0.34 ) );
		for ( const x of building.frameX ) for ( const s of [ - 1, 1 ] ) out.push( box( `column${x}${s}`, x - 0.17, x + 0.17, 0, 7, s > 0 ? W - 0.6 : - W, s > 0 ? W : - W + 0.6 ) );
		for ( const l of LED_LINES ) if ( l.built !== false ) out.push( box( `led${l.a}`, Math.min( l.a[ 0 ], l.b[ 0 ] ) - 0.06, Math.max( l.a[ 0 ], l.b[ 0 ] ) + 0.06, l.y - 0.02, B.trussBottom, Math.min( l.a[ 1 ], l.b[ 1 ] ) - 0.06, Math.max( l.a[ 1 ], l.b[ 1 ] ) + 0.06 ) );
		for ( const p of PLINTHS ) {

			const [ w, d ] = Math.abs( p.rot ) === 90 ? [ p.size[ 1 ], p.size[ 0 ] ] : p.size;
			out.push( box( p.id, p.pos[ 0 ] - w / 2, p.pos[ 0 ] + w / 2, 0, p.top, p.pos[ 1 ] - d / 2, p.pos[ 1 ] + d / 2 ) );

		}

		return out;

	}

	function setRoof( on ) {

		for ( const k of [ 'roof', 'structure', 'services', 'lights' ] ) building.parts[ k ].visible = !! on;
		for ( const k of equipment.kinds ) if ( k.slots[ 0 ].zone === 'overhead' ) k.group.visible = !! on;
		lighting.refreshShadows();

	}

	/** A camera view onto a zone: { pos, look }. */
	function zoneView( id ) {

		const z = ZONES.find( ( q ) => q.id === id );
		if ( ! z ) return null;
		const [ x0, x1, z0, z1 ] = z.rect;
		const y = FLOORS[ z.floor ] ?? 0;
		const look = new THREE.Vector3( ( x0 + x1 ) / 2, y + 0.9, ( z0 + z1 ) / 2 );
		const pos = new THREE.Vector3( look.x - Math.min( 0.3 * ( x1 - x0 ), 5 ), y + ( id === 'reception' || id === 'cardio' ? 1.8 : 3.4 ), Math.min( z1 + 3, BUILDING.span / 2 - 0.9 ) );
		return { pos, look };

	}

	return { building, equipment, lighting, materials: M, mirror, reflections, init, timings, setTime, prepareFrame, applyExposure, colliders, setRoof, zoneView, buildMs: Math.round( performance.now() - t0 ) };

}
