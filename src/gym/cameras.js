// Two ways to look around: orbit (drag to turn, wheel to zoom, right drag to pan) and fly (drag to look, WASD to move, Q / E down / up, Shift fast).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const MOVES = { KeyW: [ 0, 0, - 1 ], KeyS: [ 0, 0, 1 ], KeyA: [ - 1, 0, 0 ], KeyD: [ 1, 0, 0 ], KeyQ: [ 0, - 1, 0 ], KeyE: [ 0, 1, 0 ] };

export function createCameras( camera, dom ) {

	const orbit = new OrbitControls( camera, dom ), keys = new Set(), look = new THREE.Euler( 0, 0, 0, 'YXZ' ), v = new THREE.Vector3();
	orbit.enableDamping = true;
	orbit.dampingFactor = 0.1;
	orbit.maxDistance = 60;
	let mode = 'orbit', drag = null, dirty = true;
	orbit.addEventListener( 'change', () => ( dirty = true ) );
	dom.addEventListener( 'pointerdown', ( e ) => mode === 'fly' && ( drag = [ e.clientX, e.clientY ], dom.setPointerCapture( e.pointerId ) ) );
	dom.addEventListener( 'pointerup', () => ( drag = null ) );
	dom.addEventListener( 'pointermove', ( e ) => {

		if ( ! drag ) return;
		look.setFromQuaternion( camera.quaternion );
		look.y -= ( e.clientX - drag[ 0 ] ) * 0.004;
		look.x = THREE.MathUtils.clamp( look.x - ( e.clientY - drag[ 1 ] ) * 0.004, - 1.5, 1.5 );
		camera.quaternion.setFromEuler( look );
		drag = [ e.clientX, e.clientY ];
		dirty = true;

	} );
	addEventListener( 'keydown', ( e ) => ! /SELECT|TEXTAREA/.test( e.target.tagName ) && keys.add( e.code ) );
	addEventListener( 'keyup', ( e ) => keys.delete( e.code ) );
	addEventListener( 'blur', () => keys.clear() );

	return {
		get mode() { return mode; },
		set( s ) {

			camera.position.fromArray( s.pos );
			orbit.target.fromArray( s.look );
			camera.lookAt( orbit.target );
			camera.fov = s.fov ?? 55;
			camera.updateProjectionMatrix();
			dirty = true;

		},
		setMode( m ) {

			mode = m;
			orbit.enabled = m === 'orbit';
			if ( m === 'orbit' ) orbit.target.copy( camera.position ).add( v.set( 0, 0, - 3 ).applyQuaternion( camera.quaternion ) );

		},
		/** Moves the camera; true when the picture has changed. */
		update( dt ) {

			if ( mode === 'orbit' ) orbit.update( dt );
			else for ( const [ k, m ] of Object.entries( MOVES ) ) if ( keys.has( k ) ) {

				v.fromArray( m );
				if ( ! m[ 1 ] ) v.applyQuaternion( camera.quaternion );
				camera.position.addScaledVector( v, dt * ( keys.has( 'ShiftLeft' ) ? 6 : 2.2 ) );
				dirty = true;

			}

			const was = dirty;
			dirty = false;
			return was;

		},
	};

}
