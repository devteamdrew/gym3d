// Checks a gym the way a fitter would, from the real shapes of the pieces: what sticks through a wall or into another piece,
// what stands empty, and whether a person can walk from the door to everything. Runs in node (tools/check-gym.mjs), no GPU.
//   const { problems, map } = checkGym( data, ASSETS );   // problems as in plan.js, map = the floor plan as text
import * as THREE from 'three';
import { buildEquipment } from './build.js';
import { createPlan } from './plan.js';
import { unloaded } from './ready.js';

const CELL = 0.025; // m, the grid two pieces are compared on
const STEP = 0.02; // m, spacing of the sample points on a piece's surface
const FLAT = 0.12; // m, lower than this can be walked over
const HEAD = 2.0; // m, higher than this does not block the way
export const WALKWAY = 0.9; // m

// ---------------------------------------------------------------------------------------------- shapes
/** Points on every visible surface of a built piece in its current pose, thinned to one per STEP cell, in the piece's own frame. */
function samplePose( root, seen, out ) {

	const m = new THREE.Matrix4(), n = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();
	const put = ( v ) => {

		const k = ( Math.floor( v.x / STEP ) + 1024 ) * 4194304 + ( Math.floor( v.y / STEP ) + 512 ) * 2048 + Math.floor( v.z / STEP ) + 1024;
		if ( seen.has( k ) ) return;
		seen.add( k );
		out.push( v.x, v.y, v.z );

	};

	root.updateMatrixWorld( true );
	root.traverseVisible( ( o ) => {

		if ( ! o.isMesh || o.userData.fx ) return;
		const pos = o.geometry.attributes.position, idx = o.geometry.index, count = Math.min( idx?.count ?? pos.count, o.geometry.drawRange.start + o.geometry.drawRange.count );
		for ( let k = 0; k < ( o.isInstancedMesh ? o.count : 1 ); k ++ ) {

			m.copy( o.matrixWorld );
			if ( o.isInstancedMesh ) m.multiply( ( o.getMatrixAt( k, n ), n ) );
			for ( let i = o.geometry.drawRange.start; i + 2 < count; i += 3 ) {

				a.fromBufferAttribute( pos, idx ? idx.getX( i ) : i ).applyMatrix4( m );
				b.fromBufferAttribute( pos, idx ? idx.getX( i + 1 ) : i + 1 ).applyMatrix4( m );
				c.fromBufferAttribute( pos, idx ? idx.getX( i + 2 ) : i + 2 ).applyMatrix4( m );
				put( a );
				const steps = Math.ceil( Math.max( a.distanceTo( b ), b.distanceTo( c ), c.distanceTo( a ) ) / STEP );
				if ( steps > 1 ) for ( let u = 0; u <= steps; u ++ ) for ( let v = 0; u + v <= steps; v ++ ) put( p.set( 0, 0, 0 ).addScaledVector( a, 1 - ( u + v ) / steps ).addScaledVector( b, u / steps ).addScaledVector( c, v / steps ) );

			}

		}

	} );

}

function shapeOf( kind ) {

	const seen = new Set(), pts = [], a = kind.slots[ 0 ].anim;
	const poses = ! a ? [ null ] : a.kind === 'loop' ? [ 0, 0.25, 0.5, 0.75 ] : [ a.lo, ( a.lo + a.hi ) / 2, a.hi ];
	for ( const v of poses ) {

		if ( v !== null ) kind.pose( v );
		samplePose( kind.root, seen, pts );

	}

	return pts;

}

/** One piece where it stands: world points, box. */
function bodyOf( kind, i, pts ) {

	const s = kind.slots[ i ], w = new Float32Array( pts.length ), v = new THREE.Vector3(), box = new THREE.Box3();
	for ( let k = 0; k < pts.length; k += 3 ) {

		v.set( pts[ k ], pts[ k + 1 ], pts[ k + 2 ] ).applyMatrix4( kind.mats[ i ] );
		box.expandByPoint( v );
		v.toArray( w, k );

	}

	return { s, id: s.id, pts: w, box, height: box.max.y - box.min.y, mount: kind.root.userData.mount?.kind, options: kind.root.userData.options };

}

/** The region two pieces share, or null. */
function overlap( A, B ) {

	const both = A.box.clone().intersect( B.box );
	if ( both.isEmpty() ) return null;
	const key = ( w, k ) => ( Math.floor( w[ k ] / CELL ) + 2048 ) * 16777216 + ( Math.floor( w[ k + 1 ] / CELL ) + 64 ) * 4096 + Math.floor( w[ k + 2 ] / CELL ) + 2048;
	const cells = ( q ) => {

		const out = new Set(), { min, max } = both;
		for ( let k = 0, w = q.pts; k < w.length; k += 3 ) if ( w[ k ] >= min.x && w[ k ] <= max.x && w[ k + 1 ] >= min.y && w[ k + 1 ] <= max.y && w[ k + 2 ] >= min.z && w[ k + 2 ] <= max.z ) out.add( key( w, k ) );
		return out;

	};

	const a = cells( A ), b = cells( B );
	let shared = 0;
	for ( const k of a ) if ( b.has( k ) ) shared ++;
	return shared ? { shared, size: both.getSize( new THREE.Vector3() ), at: both.getCenter( new THREE.Vector3() ) } : null;

}

// ---------------------------------------------------------------------------------------------- walking
const G = 0.05; // m, grid of the floor plan

/** Distance in metres from every floor cell to the nearest blocked one (exact, one pass per axis). */
function clearance( blocked, nx, nz ) {

	const INF = 1e9, d = Float64Array.from( blocked, ( v ) => ( v ? 0 : INF ) );
	const line = ( get, set, n ) => {

		const f = Array.from( { length: n }, ( _, i ) => get( i ) ), v = [ 0 ], z = [ - INF, INF ];
		for ( let q = 1, k = 0; q < n; q ++ ) {

			let s;
			do s = ( f[ q ] + q * q - f[ v[ k ] ] - v[ k ] * v[ k ] ) / ( 2 * ( q - v[ k ] ) ); while ( s <= z[ k ] && -- k >= 0 );
			v[ ++ k ] = q;
			z[ k ] = s;
			z[ k + 1 ] = INF;

		}

		for ( let q = 0, k = 0; q < n; q ++ ) {

			while ( z[ k + 1 ] < q ) k ++;
			set( q, ( q - v[ k ] ) ** 2 + f[ v[ k ] ] );

		}

	};

	for ( let x = 0; x < nx; x ++ ) line( ( z ) => d[ z * nx + x ], ( z, v ) => ( d[ z * nx + x ] = v ), nz );
	for ( let z = 0; z < nz; z ++ ) line( ( x ) => d[ z * nx + x ], ( x, v ) => ( d[ z * nx + x ] = v ), nx );
	return d.map( ( v ) => Math.sqrt( v ) * G );

}

function floorPlan( plan, bodies ) {

	const { length, width, doors } = plan.room, nx = Math.round( length / G ) + 2, nz = Math.round( width / G ) + 2; // one cell of wall all round
	const cx = ( x ) => Math.min( nx - 2, Math.max( 1, Math.floor( ( x + length / 2 ) / G ) + 1 ) ), cz = ( z ) => Math.min( nz - 2, Math.max( 1, Math.floor( ( z + width / 2 ) / G ) + 1 ) );
	const owner = new Int16Array( nx * nz ).fill( - 1 );
	for ( let i = 0; i < owner.length; i ++ ) if ( i % nx === 0 || i % nx === nx - 1 || i < nx || i >= nx * ( nz - 1 ) ) owner[ i ] = - 2; // wall
	bodies.forEach( ( b, n ) => {

		for ( let k = 0; k < b.pts.length; k += 3 ) if ( b.pts[ k + 1 ] > FLAT && b.pts[ k + 1 ] < HEAD ) owner[ cz( b.pts[ k + 2 ] ) * nx + cx( b.pts[ k ] ) ] = n;

	} );
	const free = clearance( owner.map( ( v ) => v !== - 1 ), nx, nz );
	const inside = { north: [ 0, 1 ], south: [ 0, - 1 ], west: [ 1, 0 ], east: [ - 1, 0 ] };
	const starts = ( wide ) => doors.map( ( d ) => {

		// just inside the door, half a walkway in
		const [ ix, iz ] = inside[ d.wall ], alongX = ix === 0, x = alongX ? d.at : - ix * ( length / 2 - wide / 2 - G ), z = alongX ? - iz * ( width / 2 - wide / 2 - G ) : d.at;
		let best = - 1;
		for ( let t = - d.width / 2 + wide / 2; t <= d.width / 2 - wide / 2 + 0.01; t += G ) {

			const i = cz( z + ( alongX ? 0 : t ) ) * nx + cx( x + ( alongX ? t : 0 ) );
			if ( best < 0 || free[ i ] > free[ best ] ) best = i;

		}

		return best;

	} ).filter( ( i ) => i >= 0 );

	/** Cells the middle of a person can be in when everything is reached through gaps at least `wide` metres. */
	function reach( wide ) {

		const ok = ( i ) => free[ i ] >= wide / 2 - G / 2, got = new Uint8Array( nx * nz );
		let todo = starts( wide ).filter( ok );
		if ( ! doors.length ) todo = [ free.indexOf( Math.max( ...free ) ) ];
		todo.forEach( ( i ) => ( got[ i ] = 1 ) );
		while ( todo.length ) {

			const i = todo.pop();
			for ( const j of [ i - 1, i + 1, i - nx, i + nx ] ) if ( ! got[ j ] && ok( j ) ) {

				got[ j ] = 1;
				todo.push( j );

			}

		}

		return got;

	}

	/** Pieces with no reached cell within arm's length (half the walkway plus 0.35 m). */
	function cutOff( wide ) {

		const got = reach( wide ), r = Math.ceil( ( wide / 2 + 0.35 ) / G ), left = new Set();
		bodies.forEach( ( b, n ) => {

			if ( b.mount || b.height < FLAT ) return;
			for ( let k = 0; k < b.pts.length; k += 3 ) {

				if ( b.pts[ k + 1 ] > HEAD ) continue;
				const x = cx( b.pts[ k ] ), z = cz( b.pts[ k + 2 ] );
				for ( const [ dx, dz ] of [ [ r, 0 ], [ - r, 0 ], [ 0, r ], [ 0, - r ] ] ) {

					const i = Math.min( nz - 1, Math.max( 0, z + dz ) ) * nx + Math.min( nx - 1, Math.max( 0, x + dx ) );
					if ( got[ i ] ) return;

				}

			}

			left.add( n );

		} );
		return left;

	}

	const doorBlocked = ( wide ) => doors.length > 0 && ! starts( wide ).some( ( i ) => free[ i ] >= wide / 2 - G / 2 );

	/** The plan as text: one character per 0.2 x 0.4 m, pieces by number (1-9, a-z), # wall, D door, . walkway, blank = narrower. */
	function draw() {

		const got = reach( WALKWAY ), sx = 4, sz = 8, rows = [], name = ( n ) => '123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'[ bodies[ n ].s.index ] ?? '*';
		const isDoor = ( x, z ) => doors.some( ( d ) => ( d.wall === 'north' || d.wall === 'south' ? z === ( d.wall === 'north' ? 0 : nz - 1 ) && Math.abs( ( x - 1 ) * G - length / 2 - d.at ) < d.width / 2 : x === ( d.wall === 'west' ? 0 : nx - 1 ) && Math.abs( ( z - 1 ) * G - width / 2 - d.at ) < d.width / 2 ) );
		const row = ( z0, z1, wall ) => {

			let line = isDoor( 0, z0 + 1 ) ? 'D' : '#';
			for ( let x0 = 1; x0 < nx - 1; x0 += sx ) {

				const votes = {};
				if ( wall ) votes[ isDoor( x0 + 1, z0 ) ? 'D' : '#' ] = 1;
				else for ( let z = z0; z < Math.min( z1, nz - 1 ); z ++ ) for ( let x = x0; x < Math.min( x0 + sx, nx - 1 ); x ++ ) {

					const i = z * nx + x, c = owner[ i ] >= 0 ? name( owner[ i ] ) : got[ i ] ? '.' : ' ';
					votes[ c ] = ( votes[ c ] ?? 0 ) + ( c === ' ' ? 0.3 : c === '.' ? 0.6 : 4 );

				}

				line += Object.entries( votes ).sort( ( p, q ) => q[ 1 ] - p[ 1 ] )[ 0 ][ 0 ];

			}

			return line + ( isDoor( nx - 1, z0 + 1 ) ? 'D' : '#' );

		};

		rows.push( row( 0, 1, true ) );
		for ( let z = 1; z < nz - 1; z += sz ) rows.push( row( z, z + sz ) );
		rows.push( row( nz - 1, nz, true ) );
		return rows.join( '\n' );

	}

	return { cutOff, doorBlocked, draw };

}

// ---------------------------------------------------------------------------------------------- the check
export function checkGym( data, ASSETS ) {

	const plan = createPlan( data, ASSETS ), problems = plan.problems, add = ( level, where, text ) => problems.push( { level, where, text } );
	const { length, width, height } = plan.room, cm = ( v ) => `${( v * 100 ).toFixed( v < 0.1 ? 1 : 0 )} cm`;
	let eq;
	try {

		eq = buildEquipment( plan );

	} catch ( e ) {

		add( 'error', 'equipment', e.message ); // names the slot
		return { plan, problems, map: '' };

	}

	for ( const t of eq.issues ) add( 'error', 'load', t );
	const bodies = [];
	for ( const k of eq.kinds ) {

		const pts = shapeOf( k );
		k.slots.forEach( ( _, i ) => bodies.push( bodyOf( k, i, pts ) ) );

	}

	bodies.sort( ( a, b ) => a.s.index - b.s.index );

	for ( const b of bodies ) {

		// ---- the room
		const { min, max } = b.box, out = [ [ 'west', - length / 2 - min.x, 0, 1 ], [ 'east', max.x - length / 2, 0, - 1 ], [ 'north', - width / 2 - min.z, 1, 1 ], [ 'south', max.z - width / 2, 1, - 1 ] ];
		for ( const [ wall, d, axis, sign ] of out ) if ( d > 0.005 ) {

			const pos = b.s.pos.slice();
			pos[ axis ] = + ( pos[ axis ] + sign * ( d + 0.02 ) ).toFixed( 2 );
			add( 'error', b.id, `goes ${cm( d )} through the ${wall} wall; pos: [ ${pos.join( ', ' )} ] clears it` );

		}

		if ( max.y > height + 0.005 ) add( 'error', b.id, `is ${max.y.toFixed( 2 )} m high and goes through the ${height} m ceiling` );
		if ( b.mount === 'wall' ) {

			const gap = Math.min( min.x + length / 2, length / 2 - max.x, min.z + width / 2, width / 2 - max.z );
			if ( gap > 0.06 ) add( 'warning', b.id, `hangs on a wall, but the nearest wall is ${cm( gap )} away` );

		}

		// ---- weights
		const why = unloaded( b.s, { ...b.options, ...b.s.options } );
		if ( why ) add( 'warning', b.id, `should be loaded: ${why}. Add load: 'ready', or empty: true if that is what you want` );

	}

	// ---- pieces in each other
	for ( let i = 0; i < bodies.length; i ++ ) for ( let j = i + 1; j < bodies.length; j ++ ) {

		const A = bodies[ i ], B = bodies[ j ], o = overlap( A, B );
		if ( ! o ) continue;
		const side = o.size.x < o.size.z ? 'east-west' : 'north-south', deep = Math.min( o.size.x, o.size.z ), flat = [ A, B ].find( ( q ) => q.height < FLAT );
		if ( flat && o.size.y <= flat.height + 0.01 ) add( 'error', ( flat === A ? B : A ).id, `sinks into ${flat.id}, which is ${cm( flat.box.max.y )} high: move it off, or set y: ${flat.box.max.y.toFixed( 3 )}` );
		else if ( o.shared < 4 || Math.min( o.size.x, o.size.y, o.size.z ) < 0.03 ) add( 'warning', A.id, `touches ${B.id} near x ${o.at.x.toFixed( 2 )}, z ${o.at.z.toFixed( 2 )}` );
		else add( 'error', A.id, `stands in ${B.id} near x ${o.at.x.toFixed( 2 )}, z ${o.at.z.toFixed( 2 )}; ${cm( deep + 0.03 )} further apart (${side}) clears it` );

	}

	// ---- ways
	const floor = floorPlan( plan, bodies );
	if ( floor.doorBlocked( WALKWAY ) ) add( 'warning', 'walkways', `no door has ${WALKWAY} m free in front of it` );
	else {

		const left = floor.cutOff( WALKWAY ), widest = new Map();
		for ( let w = 0.85; w > 0.3 && widest.size < left.size; w -= 0.1 ) {

			const still = floor.cutOff( w );
			for ( const n of left ) if ( ! widest.has( n ) && ! still.has( n ) ) widest.set( n, w );

		}

		for ( const n of left ) add( 'warning', bodies[ n ].id, widest.has( n ) ? `the way to it is only about ${widest.get( n ).toFixed( 2 )} m wide; ${WALKWAY} m is comfortable` : 'there is no way to it from the door' );

	}

	return { plan, problems, bodies, map: floor.draw() };

}
