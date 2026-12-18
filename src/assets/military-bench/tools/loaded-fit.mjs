// Checks used by the repo-wide tools/check-fit.mjs.

/** Mouth of each hook: from the plate's back wall to the inside of the finger tip (its highest point). */
export function checkNotches( bench ) {

	const H = bench.DIM.hook, body = bench.DIM.b, wall = body + H.proud;
	const out = bench.hookPlateOutline( { body, top: 1.647, bottom: H.bottom, contacts: H.contacts, hook: H } );
	return H.contacts.map( ( c, k ) => {

		const finger = out.filter( ( [ u, y ] ) => u > wall + H.rIn + 0.001 && y > c && y < c + 0.04 );
		const tipY = Math.max( ...finger.map( ( p ) => p[ 1 ] ) );
		const mouth = Math.min( ...finger.filter( ( p ) => p[ 1 ] >= tipY - 0.003 ).map( ( p ) => p[ 0 ] ) ) - wall;
		return { ok: mouth >= 0.05, msg: `hook ${k + 1} mouth ${( mouth * 1000 ).toFixed( 1 )} mm (>= 50), lip ${( ( tipY - c ) * 1000 ).toFixed( 1 )} mm above the seat` };

	} );

}

/**
 * Loaded-bar clearance: 2 x 25 kg bumpers (450 mm) a side on every rest. Each host triangle is
 * sampled (corners, edge midpoints, centroid) against the two plate cylinders (true radius and
 * stack length), so uprights, hook plates, bolts, seat, pads and deck are all covered.
 */
export async function checkLoadedClearance( { THREE, FIT, PL, host, buildBar, minClear = 0.005 } ) {

	const lines = [];
	host.updateMatrixWorld( true );
	const tris = []; // world-space samples per mesh
	const v = new THREE.Vector3();
	host.traverse( ( m ) => {

		if ( ! m.isMesh || ! m.visible ) return;
		const P = m.geometry.attributes.position, ix = m.geometry.index.array, W = new Float64Array( P.count * 3 );
		for ( let i = 0; i < P.count; i ++ ) v.fromBufferAttribute( P, i ).applyMatrix4( m.matrixWorld ).toArray( W, i * 3 );
		tris.push( { name: m.name, W, ix } );

	} );

	for ( const variant of [ 'mens20', 'womens15' ] ) for ( const rest of host.userData.anchors.barRests ) {

		const bar = await buildBar( variant );
		PL.loadOnto( bar, { left: [ 25, 25 ], right: [ 25, 25 ] }, { units: 'kg', material: 'bumper' } );
		FIT.placeBar( bar, host, rest.name );
		const spec = bar.userData.barSpec, st = PL.stacksOf( bar )[ 0 ], R = 0.225;
		const ay = rest.left.y + spec.shaftRadius, az = rest.left.z, x0 = spec.sleeveStart, x1 = x0 + st.used;
		let best = Infinity, at = '';
		for ( const { name, W, ix } of tris ) for ( let i = 0; i < ix.length; i += 3 ) {

			const A = ix[ i ] * 3, B = ix[ i + 1 ] * 3, C = ix[ i + 2 ] * 3;
			for ( const [ p, q, r ] of SAMPLES ) {

				const x = Math.abs( p * W[ A ] + q * W[ B ] + r * W[ C ] );
				const dx = Math.max( x0 - x, x - x1, 0 );
				if ( dx >= best ) continue;
				const y = p * W[ A + 1 ] + q * W[ B + 1 ] + r * W[ C + 1 ], z = p * W[ A + 2 ] + q * W[ B + 2 ] + r * W[ C + 2 ];
				const d = Math.hypot( dx, Math.max( Math.hypot( y - ay, z - az ) - R, 0 ) );
				if ( d < best ) [ best, at ] = [ d, name ];

			}

		}

		lines.push( { ok: best >= minClear && ay > R && st.plates.length === 2, msg: `${variant} + 2 x 25 kg (450 mm) a side on ${rest.name}: plates clear the bench by ${( best * 1000 ).toFixed( 1 )} mm (nearest: ${at}), ${( ( ay - R ) * 1000 ).toFixed( 0 )} mm above the floor` } );

	}

	return lines;

}

const SAMPLES = [ [ 1, 0, 0 ], [ 0, 1, 0 ], [ 0, 0, 1 ], [ 0.5, 0.5, 0 ], [ 0, 0.5, 0.5 ], [ 0.5, 0, 0.5 ], [ 1 / 3, 1 / 3, 1 / 3 ] ];
