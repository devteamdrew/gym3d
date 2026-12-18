// Bar and loaded-plate fit of the preacher bench. Used by the repo-wide tools/check-fit.mjs.

/** Bars that go on the rails: [ asset id, build options ]. The EZ bar is what the bench is made for. */
export const BARS = [ [ 'ez-curl-bar', {} ], [ 'olympic-barbell', { variant: 'mens20' } ], [ 'olympic-barbell', { variant: 'womens15' } ], [ 'technique-bar', {} ] ];

const SAMPLES = [ [ 1, 0, 0 ], [ 0, 1, 0 ], [ 0, 0, 1 ], [ 0.5, 0.5, 0 ], [ 0, 0.5, 0.5 ], [ 0.5, 0, 0.5 ], [ 1 / 3, 1 / 3, 1 / 3 ] ];

/**
 * Every bar on every rest (contact, collars), then each loaded with `load` a side: distance from every host triangle
 * (7 samples each) to the two plate stacks as true cylinders. Seat at the lowest and highest position.
 * @returns {{ ok: boolean, msg: string }[]}
 */
export async function checkBars( { THREE, FIT, PL, bench, buildBar, minClear = 0.005 } ) {

	const lines = [], v = new THREE.Vector3();
	for ( const seatPosition of [ 1, bench.SEAT_POSITIONS ] ) {

		const host = bench.build( { seatPosition } ), tris = [];
		host.updateMatrixWorld( true );
		host.traverse( ( m ) => {

			if ( ! m.isMesh ) return;
			const A = m.geometry.attributes.position, W = new Float64Array( A.count * 3 );
			for ( let i = 0; i < A.count; i ++ ) v.fromBufferAttribute( A, i ).applyMatrix4( m.matrixWorld ).toArray( W, i * 3 );
			tris.push( { name: m.name, W, ix: m.geometry.index.array } );

		} );

		for ( const [ id, opts ] of BARS ) for ( const rest of host.userData.anchors.barRests ) {

			const name = `${id}${opts.variant ? ':' + opts.variant : ''} on ${rest.name}, seat ${seatPosition}`;
			const bar = await buildBar( id, opts ), r = FIT.checkFit( bar, host, rest.name );
			lines.push( { ok: r.pass, msg: `${name}: gap ${r.contact.left} / ${r.contact.right} mm, collars ${r.collarClearance.left} mm outside the rails${r.pass ? '' : ' | ' + r.issues.join( '; ' )}` } );

			// 450 mm bumpers: the largest plates there are
			PL.loadOnto( bar, { left: [ 25 ], right: [ 25 ] }, { units: 'kg', material: 'bumper' } );
			FIT.placeBar( bar, host, rest.name );
			const spec = bar.userData.barSpec, st = PL.stacksOf( bar )[ 0 ], R = 0.225;
			const ay = rest.left.y + spec.shaftRadius, az = rest.left.z, x0 = spec.sleeveStart, x1 = x0 + ( st?.used ?? 0 );
			let best = Infinity, at = '';
			for ( const { name: mesh, W, ix } of tris ) for ( let i = 0; i < ix.length; i += 3 ) {

				const A = ix[ i ] * 3, B = ix[ i + 1 ] * 3, C = ix[ i + 2 ] * 3;
				for ( const [ p, q, s ] of SAMPLES ) {

					const x = Math.abs( p * W[ A ] + q * W[ B ] + s * W[ C ] ), dx = Math.max( x0 - x, x - x1, 0 );
					if ( dx >= best ) continue;
					const y = p * W[ A + 1 ] + q * W[ B + 1 ] + s * W[ C + 1 ], z = p * W[ A + 2 ] + q * W[ B + 2 ] + s * W[ C + 2 ];
					const d = Math.hypot( dx, Math.max( Math.hypot( y - ay, z - az ) - R, 0 ) );
					if ( d < best ) [ best, at ] = [ d, mesh ];

				}

			}

			lines.push( { ok: best >= minClear && ay > R && st?.plates.length === 1, msg: `${name} + 25 kg (450 mm) a side: plates clear the bench by ${( best * 1000 ).toFixed( 1 )} mm (nearest: ${at}), ${( ( ay - R ) * 1000 ).toFixed( 0 )} mm above the floor` } );

		}

	}

	return lines;

}
