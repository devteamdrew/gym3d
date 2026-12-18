// Flythrough route and the named stills.
// Keyframe: { t (s), pos [x,y,z], look [x,y,z], note }. Positions are interpolated with a
// centripetal Catmull-Rom spline (pos and look separately), time-parameterised per key.
import * as THREE from 'three';

export const ROUTE = [
	{ t: 0, pos: [ - 21.0, 1.7, 36 ], look: [ - 22, 3.0, 15 ], note: 'yard, the roller door is open' },
	{ t: 6, pos: [ - 21.6, 1.8, 22 ], look: [ - 22, 2.6, 10 ], note: 'rolling in' },
	{ t: 10, pos: [ - 22.0, 2.0, 15.6 ], look: [ - 20, 2.2, 6 ], note: 'under the roller door' },
	{ t: 14, pos: [ - 21.0, 2.2, 11.6 ], look: [ - 6, 1.4, 12.2 ], note: 'onto the turf, sled lane ahead' },
	{ t: 20, pos: [ - 18.6, 2.0, 1.5 ], look: [ - 10, 1.2, - 12 ], note: 'turn north past the rig' },
	{ t: 27, pos: [ - 17.4, 1.6, - 9.8 ], look: [ - 6, 1.25, - 12.8 ], note: 'enter the rack row' },
	{ t: 35, pos: [ 4.0, 1.6, - 9.7 ], look: [ 14, 1.2, - 12.5 ], note: 'glide down the rack row' },
	{ t: 41, pos: [ 2.9, 1.55, - 4.4 ], look: [ 0.4, 1.3, - 7.2 ], note: 'lat pulldown mid-rep' },
	{ t: 47, pos: [ 12.4, 1.5, - 0.6 ], look: [ 18.6, 1.0, - 4.0 ], note: 'dumbbells + mirror wall' },
	{ t: 53, pos: [ 17.2, 4.4, 1.2 ], look: [ 22.5, 4.1, - 8.0 ], note: 'rise to the cardio deck' },
	{ t: 59, pos: [ 24.6, 5.4, - 2.0 ], look: [ - 8, 1.6, - 2.5 ], note: 'look back over the whole gym' },
	{ t: 66, pos: [ 25.4, 6.6, 9.0 ], look: [ - 16, 1.0, - 3.5 ], note: 'wide hero, end' },
];

export const SHOTS = {
	exterior: { pos: [ - 50, 2.1, 47 ], look: [ - 9, 4.4, 10 ], fov: 38, label: 'Exterior establishing' },
	entry: { pos: [ 22.6, 1.65, 4.7 ], look: [ 0, 1.6, - 1.2 ], fov: 52, label: 'Entry looking in' },
	'rack-row': { pos: [ 8.6, 1.6, - 9.35 ], look: [ - 8, 1.15, - 12.7 ], fov: 44, label: 'Rack row' },
	'lat-pulldown': { pos: [ 3.15, 1.6, - 4.0 ], look: [ 0.35, 1.25, - 7.35 ], fov: 42, label: 'Selectorized zone, lat pulldown mid-rep', pull: 0.55 },
	cardio: { pos: [ 26.3, 5.35, 3.9 ], look: [ 17, 3.0, - 7.5 ], fov: 50, label: 'Cardio mezzanine' },
	hero: { pos: [ - 25.6, 4.3, 14.2 ], look: [ 2, 0.7, - 6.0 ], fov: 54, label: 'Wide interior hero' },
	plan: { ortho: true, label: 'Zone plan (top-down)' },
};

export function createRoutePlayer( keys = ROUTE ) {

	const pos = new THREE.CatmullRomCurve3( keys.map( ( k ) => new THREE.Vector3( ...k.pos ) ), false, 'centripetal' );
	const look = new THREE.CatmullRomCurve3( keys.map( ( k ) => new THREE.Vector3( ...k.look ) ), false, 'centripetal' );
	const duration = keys[ keys.length - 1 ].t;
	// map time -> curve parameter: keys are evenly spaced in the curve's own parameter (i / (n-1))
	const u = ( t ) => {

		t = THREE.MathUtils.clamp( t, 0, duration );
		let i = 0;
		while ( i < keys.length - 2 && t > keys[ i + 1 ].t ) i ++;
		const a = keys[ i ].t, b = keys[ i + 1 ].t;
		const f = b > a ? ( t - a ) / ( b - a ) : 0;
		const s = f * f * ( 3 - 2 * f ) * 0.35 + f * 0.65; // gentle ease into each key, never stops
		return ( i + s ) / ( keys.length - 1 );

	};

	return {
		duration,
		keys,
		sample( t, outPos = new THREE.Vector3(), outLook = new THREE.Vector3() ) {

			const k = u( t );
			pos.getPoint( k, outPos );
			look.getPoint( k, outLook );
			return { pos: outPos, look: outLook };

		},
		points( n = 400 ) {

			return pos.getPoints( n );

		},
	};

}
