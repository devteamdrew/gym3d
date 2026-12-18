// Showcase helpers for the BARS group: load plates on a bar, or put a bar on a host's bar rest
// (power-rack J-cups, flat-bench hooks) with the host built around it. Read-only use of other
// assets (power-rack, olympic-flat-bench) and of src/core/fit.js + _shared/plate-loading.js.
import * as THREE from 'three';
import { restPose, placeBar, checkFit } from '../../core/fit.js';
import { getMount, loadPlates } from '../_shared/plate-loading.js';
import { build as buildRack } from '../power-rack/index.js';
import { build as buildFlatBench } from '../olympic-flat-bench/index.js';

/** 'kg:20,10' | 'lb:25,10' | [25, 10] | '25,10' -> { units, weights } */
export function parseLoad( load ) {

	if ( Array.isArray( load ) ) return { units: 'lb', weights: load.map( Number ) };
	const s = String( load ).trim();
	const m = /^(kg|lb)\s*:\s*(.*)$/i.exec( s );
	const units = m ? m[ 1 ].toLowerCase() : 'lb';
	const list = ( m ? m[ 2 ] : s ).split( /[ ,]+/ ).filter( Boolean ).map( Number ).filter( ( x ) => x > 0 );
	return { units, weights: list };

}

/**
 * Load the same plates on both sleeves, then raise the bar so its lowest point (a plate rim)
 * stays on y = 0. barSpec / rackSpec axisY follow.
 */
export function loadBar( root, load, o = {} ) {

	const { units, weights } = parseLoad( load );
	if ( ! weights.length ) return null;
	const results = [ 'left', 'right' ].map( ( side ) => loadPlates( getMount( root, side ), weights, { units, detail: o.detail ?? 'high', overflow: 'report' } ) );
	// the plates' own radius, not Box3 (an InstancedMesh box is the box of each instance's rotated
	// geometry box: a spun plate's box over-reaches by up to sqrt 2)
	const rMax = Math.max( 0, ...results.flatMap( ( r ) => r.plates.map( ( p ) => p.spec.R ?? p.spec.D / 2 ) ) );
	const spec = root.userData.barSpec;
	const lift = rMax - spec.axisY;
	if ( lift > 1e-6 ) {

		for ( const c of root.children ) c.position.y += lift;
		for ( const k of [ 'barSpec', 'rackSpec' ] ) if ( root.userData[ k ] ) root.userData[ k ] = { ...root.userData[ k ], axisY: root.userData[ k ].axisY + lift };

	}

	root.userData.load = { units, weights, results: results.map( ( r ) => ( { ok: r.ok, rejected: r.rejected, total: r.total } ) ) };
	return results;

}

const HOSTS = {
	rack: { build: () => buildRack( {} ), rest: 'jcup-6' },
	bench: { build: () => buildFlatBench( {} ), rest: 'hook-1' },
};

/**
 * Build a host around the bar: the host is added under the bar root, placed so the bar sits on
 * its rest (src/core/fit.js restPose with the bar's `spec` - 'barSpec' or 'rackSpec').
 */
export function stageBar( root, stage, o = {} ) {

	const H = HOSTS[ stage ];
	if ( ! H ) return null;
	const host = H.build();
	host.name = `stage ${stage}`;
	const spec = root.userData[ o.spec ?? 'barSpec' ] ?? root.userData.barSpec;
	const keep = root.userData.barSpec;
	root.userData.barSpec = spec;
	const pose = restPose( root, host, o.rest ?? H.rest );
	root.userData.barSpec = keep;
	const lift = o.seat ? seatLift( root, host, pose.rest.name, spec ) : 0;
	pose.local.premultiply( new THREE.Matrix4().makeTranslation( 0, lift, 0 ) );
	const inv = pose.local.clone().invert();
	inv.decompose( host.position, host.quaternion, host.scale );
	root.add( host );
	// stand the whole showcase on the floor: the host's feet on y = 0 (the viewer's floor is y = 0)
	root.updateMatrixWorld( true );
	const inRoot = root.matrixWorld.clone().invert();
	const floorY = new THREE.Box3().setFromObject( host ).applyMatrix4( inRoot ).min.y;
	if ( Math.abs( floorY ) > 1e-6 ) {

		for ( const c of root.children ) c.position.y -= floorY;
		for ( const k of [ 'barSpec', 'rackSpec' ] ) if ( root.userData[ k ] ) root.userData[ k ] = { ...root.userData[ k ], axisY: root.userData[ k ].axisY - floorY };

	}

	root.userData.stage = { stage, rest: pose.rest.name, spec: o.spec ?? 'barSpec', lift: - floorY };
	return host;

}

/**
 * A bar whose contact part is wider than the cradle's pocket (a 50 mm sleeve in a bench hook made
 * for a 28 mm shaft) rests on the pocket's edges, above the rest's lowest contact point. Returns
 * how far (m, host Y) the bar must rise from placeBar()'s pose so it touches without sinking
 * (contact gap 0 on the lower side; 0 if it already sits on the bottom). Uses `spec` as barSpec.
 */
export function seatLift( bar, host, restName, spec ) {

	const keep = bar.userData.barSpec;
	const parent = bar.parent;
	if ( parent ) parent.remove( bar );
	const pos = bar.position.clone(), quat = bar.quaternion.clone();
	bar.userData.barSpec = spec ?? keep;
	let lift = 0;
	try {

		for ( let i = 0; i < 12; i ++ ) {

			placeBar( bar, host, restName );
			bar.position.y += lift;
			bar.updateMatrixWorld( true );
			const r = checkFit( bar, host, restName, { place: false } );
			const g = Math.min( r.contact.left, r.contact.right ) / 1000; // mm -> m
			if ( ! Number.isFinite( g ) || Math.abs( g ) < 0.00002 ) break;
			if ( g > 0 && lift === 0 ) break; // floats on the bottom: not a pocket-edge seat
			lift -= g;

		}

	} finally {

		bar.userData.barSpec = keep;
		bar.position.copy( pos );
		bar.quaternion.copy( quat );
		if ( parent ) parent.add( bar );
		bar.updateMatrixWorld( true );

	}

	return Math.max( 0, lift );

}

/** placeBar + seatLift: the bar on a rest, seated on the pocket edges if it is too wide for the pocket. */
export function seatBar( bar, host, restName, spec ) {

	const lift = seatLift( bar, host, restName, spec );
	const keep = bar.userData.barSpec;
	bar.userData.barSpec = spec ?? keep;
	placeBar( bar, host, restName );
	bar.userData.barSpec = keep;
	if ( lift ) {

		// host Y in the bar's parent frame (hosts are upright): lift along world up
		const w = new THREE.Vector3( 0, lift, 0 );
		if ( bar.parent ) w.transformDirection( bar.parent.matrixWorld.clone().invert() ).multiplyScalar( lift );
		bar.position.add( w );
		bar.updateMatrixWorld( true );

	}

	return lift;

}
