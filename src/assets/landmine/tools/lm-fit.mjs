// Landmine fit (check-fit.mjs BELLS block), measured on the meshes.
// checkLandmine( label, lm ) -> { lines: [{ ok, msg }] }
//   - post coaxial in both plate bores, radial play > 0, post on the floor, yoke base above the stack;
//   - the bar's sleeve end in the tube over a pose grid (yaw x pitch incl. pitchMin and pitchMax):
//     coaxial (axis angle, offset), every bar vertex inside the tube's bore (radial clearance > 0),
//     tip 1 mm off the bore floor and nothing past it, bar tip where the joints put it;
//   - at pitchMin the tube clears the plates and the bar (and its plates) the floor (0.5 mm);
//   - the bar follows both joints (tip = pivot + R(yaw, pitch) * local tip).
import * as THREE from 'three';
import { LM } from '../index.js';
import { lowestPlatePoint } from '../../_shared/plate-loading.js';

const mm = ( v ) => ( v * 1000 ).toFixed( 2 );

export function checkLandmine( label, lm ) {

	const lines = [], ok = ( c, msg ) => lines.push( { ok: !! c, msg: `${label}: ${msg}` } );
	const U = lm.userData, st = U.state, K = LM;
	const { sleeve, bar, plates } = U.parts;
	const set = ( yaw, pitch ) => U.setSwivel( { yaw, pitch } );

	// post in the bores (plate axes from the instance matrices)
	lm.updateMatrixWorld( true );
	const im = plates.children.find( ( m ) => m.isInstancedMesh );
	const m4 = new THREE.Matrix4(), c = new THREE.Vector3(), ax = new THREE.Vector3();
	let off = 0, tilt = 0;
	for ( let k = 0; k < im.count; k ++ ) {

		im.getMatrixAt( k, m4 );
		m4.premultiply( im.matrixWorld );
		c.setFromMatrixPosition( m4 );
		ax.set( 0, 0, 1 ).transformDirection( m4 );
		off = Math.max( off, Math.hypot( c.x, c.z ) );
		tilt = Math.max( tilt, ax.angleTo( new THREE.Vector3( 0, 1, 0 ) ) );

	}

	const play = K.base.bore / 2 - K.post.r;
	ok( off < 1e-6 && tilt < 1e-6 && play > 0.0005, `post coaxial in both 50.4 mm bores (offset ${mm( off )} mm), radial play ${mm( play )} mm (turns freely)` );
	ok( K.post.len > K.stack && K.baseTop - K.post.len > 0, `post on the floor, ${mm( K.post.len - K.stack )} mm above the stack; yoke base at ${mm( K.post.len )} mm` );

	if ( ! bar ) {

		set( 0, st.pitchMin );
		ok( st.pitch === st.pitchMin, `no bar: sleeve down to ${st.pitchMin} deg (tube on the plates)` );
		return { lines };

	}

	// bar vertices in the sleeve frame over a pose grid
	const meshes = [];
	bar.traverse( ( m ) => {

		if ( m.isMesh && ! m.isInstancedMesh ) meshes.push( m );

	} );
	const tipLocal = U.barTip.local;
	const zFloor = K.block.front, zMouth = K.block.front + K.tube.len, ri = K.tube.ri;
	let worstR = 0, worstTipGap = Infinity, worstAxis = 0, worstFollow = 0, worstFloor = Infinity, worstTube = Infinity, poses = 0;
	const inv = new THREE.Matrix4(), p = new THREE.Vector3();
	const pitches = [ st.pitchMin, 0, 22.5, 45, 67.5, st.pitchMax ].filter( ( x ) => x >= st.pitchMin );
	for ( const yaw of [ 0, 47, - 133, 180 ] ) for ( const pitch of pitches ) {

		set( yaw, pitch );
		poses ++;
		inv.copy( sleeve.matrixWorld ).invert();
		for ( const m of meshes ) {

			const a = m.geometry.attributes.position;
			for ( let i = 0; i < a.count; i ++ ) {

				p.fromBufferAttribute( a, i ).applyMatrix4( m.matrixWorld ).applyMatrix4( inv );
				worstTipGap = Math.min( worstTipGap, p.z - zFloor );
				if ( p.z <= zMouth + 1e-6 ) worstR = Math.max( worstR, Math.hypot( p.x, p.y ) );

			}

		}

		// bar axis vs tube axis
		const bAx = new THREE.Vector3( 1, 0, 0 ).transformDirection( bar.matrixWorld ).negate();
		const tAx = new THREE.Vector3( 0, 0, 1 ).transformDirection( sleeve.matrixWorld );
		worstAxis = Math.max( worstAxis, bAx.angleTo( tAx ) );
		// follow: the tip where the joints say
		const want = new THREE.Vector3( 0, K.pivotY, 0 ).add( tipLocal.clone().applyEuler( new THREE.Euler( - pitch * Math.PI / 180, 0, 0 ) ).applyAxisAngle( new THREE.Vector3( 0, 1, 0 ), yaw * Math.PI / 180 ) );
		const tipW = new THREE.Vector3( bar.userData.barSpec.length / 2, bar.userData.barSpec.axisY, 0 ).applyMatrix4( bar.matrixWorld );
		worstFollow = Math.max( worstFollow, tipW.distanceTo( want ) );
		if ( pitch === st.pitchMin ) {

			let low = lowestPlatePoint( bar );
			for ( const m of meshes ) {

				const a = m.geometry.attributes.position;
				for ( let i = 0; i < a.count; i += 2 ) low = Math.min( low, p.fromBufferAttribute( a, i ).applyMatrix4( m.matrixWorld ).y );

			}

			worstFloor = Math.min( worstFloor, low );
			// tube underside over the plates
			for ( let z = zFloor; z <= zMouth; z += 0.002 ) {

				p.set( 0, - K.tube.ro, z ).applyMatrix4( sleeve.matrixWorld );
				if ( Math.hypot( p.x, p.z ) <= K.base.R ) worstTube = Math.min( worstTube, p.y - K.stack );

			}

		}

	}

	ok( worstAxis < 1e-6, `bar coaxial with the sleeve over ${poses} poses (max ${( worstAxis * 180 / Math.PI ).toExponential( 1 )} deg)` );
	ok( worstR < ri, `bar inside the 50.8 mm bore: widest bar vertex in the tube at r ${mm( worstR )} mm (clearance ${mm( ri - worstR )} mm)` );
	ok( worstTipGap >= 0.0005 && worstTipGap <= 0.0015, `bar tip ${mm( worstTipGap )} mm off the bore floor, nothing past it (inserted ${mm( zMouth - zFloor - worstTipGap )} mm)` );
	ok( worstFollow < 1e-6, `bar follows yaw + pitch (tip off by ${worstFollow.toExponential( 1 )} m worst)` );
	ok( worstFloor >= 0.0004, `at pitchMin ${st.pitchMin} deg the bar${bar.userData.plates ? ' and plates' : ''} clear the floor (lowest ${mm( worstFloor )} mm)` );
	ok( worstTube === Infinity || worstTube >= 0.0004, `at pitchMin the tube clears the plate stack (${worstTube === Infinity ? 'not over it' : mm( worstTube ) + ' mm'})` );
	set( 0, st.pitchMin - 5 );
	ok( st.pitch === st.pitchMin, `setPitch below pitchMin clamps to ${st.pitchMin} deg` );
	set( 0, 120 );
	ok( st.pitch === st.pitchMax, `setPitch above 90 clamps to ${st.pitchMax} deg` );
	return { lines };

}
