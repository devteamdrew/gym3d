// Barbell fit: put a barbell on a host's bar rest (rack J-cups, safeties, bench hooks)
// and check it against the host's real geometry. Conventions: CONVENTIONS.md "Anchors".
//
//   host.userData.anchors.barRests = [ { name, kind, label?, left, right, faces, normal?, hostOptions?, active? } ]
//     left / right   THREE.Vector3, lowest contact point of each cradle (host-local, metres)
//     faces          { left: [innerX, outerX], right: [innerX, outerX] } cradle side faces (host-local X)
//     normal         cradle normal at the contact (default +Y); shaft centre = contact + shaftRadius * normal
//     hostOptions    build() options that put the cradles at this rest (e.g. { jcupHole: 3 })
//     active         false when the cradles are not where this rest is for the current build
//   bar.userData.barSpec = { variant, shaftRadius, collarInnerSpan, collarOuterSpan, sleeveStart, sleeveEnd,
//                            length, axisY, sections: [ [x0, x1, radius, part], ... ] (right half, mirrored) }
//
// placeBar(bar, host, restName)   level bar, shaft in both cradles, centred between them
// checkFit(bar, host, restName)   measured report: contact gap per side, intersections, collar clearance, tilt
import * as THREE from 'three';

/** Pass limits (metres / degrees). */
export const FIT_LIMITS = {
	contact: 0.0005, // |gap| at each cradle: floating above or sinking into the seat by more than this fails
	intersect: 0.0005, // any other bar-vs-host overlap deeper than this fails
	collarClearance: 0.005, // collar inner face must sit at least this far outside each cradle's outer face
	collarGap: 0.001, // collars / hubs / sleeves must not touch anything (min clearance)
	tiltDeg: 0.05,
};

const UP = new THREE.Vector3( 0, 1, 0 );

export function getBarRests( host ) {

	return host?.userData?.anchors?.barRests ?? [];

}

/** The named rest, or the host's default (anchors.defaultBarRest, else the first active rest). */
export function findRest( host, name ) {

	const rests = getBarRests( host );
	if ( name ) return rests.find( ( r ) => r.name === name ) ?? null;
	const def = host?.userData?.anchors?.defaultBarRest;
	return rests.find( ( r ) => r.name === def && r.active !== false ) ?? rests.find( ( r ) => r.active !== false ) ?? rests[ 0 ] ?? null;

}

export function getBarSpec( bar ) {

	const s = bar?.userData?.barSpec;
	if ( ! s ) throw new Error( 'fit: object has no userData.barSpec (not a barbell?)' );
	return s;

}

/** Bar sections, both halves: [x0, x1, r, part, side] in bar-axis coordinates. */
function barSections( spec ) {

	const out = [];
	for ( const [ x0, x1, r, part ] of spec.sections ) {

		if ( part === 'shaft' && x0 <= 0 ) out.push( [ - x1, x1, r, part, 'centre' ] );
		else {

			out.push( [ x0, x1, r, part, 'right' ] );
			out.push( [ - x1, - x0, r, part, 'left' ] );

		}

	}

	return out.sort( ( a, b ) => a[ 0 ] - b[ 0 ] );

}

/**
 * Host-local pose of the bar on a rest.
 * @returns {{ rest, centre: THREE.Vector3, dir: THREE.Vector3, local: THREE.Matrix4 }}
 */
export function restPose( bar, host, restName ) {

	const rest = findRest( host, restName );
	if ( ! rest ) throw new Error( `fit: host "${host?.name}" has no bar rest "${restName}"` );
	const spec = getBarSpec( bar );
	const n = ( rest.normal ?? UP ).clone().normalize();
	const cL = rest.left.clone().addScaledVector( n, spec.shaftRadius );
	const cR = rest.right.clone().addScaledVector( n, spec.shaftRadius );
	const centre = cL.clone().add( cR ).multiplyScalar( 0.5 );
	centre.y = Math.max( cL.y, cR.y ); // a level bar sits on the higher cradle
	const dir = cR.clone().sub( cL ).setY( 0 ).normalize(); // level: bar axis horizontal
	const q = new THREE.Quaternion().setFromUnitVectors( new THREE.Vector3( 1, 0, 0 ), dir );
	const local = new THREE.Matrix4().compose( centre, q, new THREE.Vector3( 1, 1, 1 ) )
		.multiply( new THREE.Matrix4().makeTranslation( 0, - spec.axisY, 0 ) );
	return { rest, centre, dir, local };

}

/**
 * Put the bar on a rest: shaft in both cradles, level, centred between the cradles.
 * Works in world space, so host and bar may have any parents / transforms.
 */
export function placeBar( bar, host, restName ) {

	host.updateWorldMatrix( true, false );
	const pose = restPose( bar, host, restName );
	const world = host.matrixWorld.clone().multiply( pose.local );
	if ( bar.parent ) {

		bar.parent.updateWorldMatrix( true, false );
		world.premultiply( bar.parent.matrixWorld.clone().invert() );

	}

	world.decompose( bar.position, bar.quaternion, bar.scale );
	bar.updateMatrixWorld( true );
	bar.userData.fit = { host: host.name, rest: pose.rest.name };
	return pose;

}

// ---- geometry: triangle vs coaxial cylinders --------------------------------------------

/** Clip a polygon (flat array of [x,y,z]) to x0 <= x <= x1. */
function clipSlab( poly, x0, x1 ) {

	const clip = ( pts, keep, xs ) => {

		const out = [];
		for ( let i = 0; i < pts.length; i ++ ) {

			const a = pts[ i ], b = pts[ ( i + 1 ) % pts.length ];
			const ka = keep( a[ 0 ] ), kb = keep( b[ 0 ] );
			if ( ka ) out.push( a );
			if ( ka !== kb ) {

				const t = ( xs - a[ 0 ] ) / ( b[ 0 ] - a[ 0 ] );
				out.push( [ xs, a[ 1 ] + t * ( b[ 1 ] - a[ 1 ] ), a[ 2 ] + t * ( b[ 2 ] - a[ 2 ] ) ] );

			}

		}

		return out;

	};

	let p = clip( poly, ( x ) => x >= x0, x0 );
	if ( p.length ) p = clip( p, ( x ) => x <= x1, x1 );
	return p;

}

/** Distance from the origin to a convex polygon projected on the YZ plane (0 if it covers the origin). */
function distToAxis( poly ) {

	const n = poly.length;
	if ( n === 1 ) return Math.hypot( poly[ 0 ][ 1 ], poly[ 0 ][ 2 ] );
	let pos = 0, neg = 0, best = Infinity;
	for ( let i = 0; i < n; i ++ ) {

		const a = poly[ i ], b = poly[ ( i + 1 ) % n ];
		const ay = a[ 1 ], az = a[ 2 ], dy = b[ 1 ] - ay, dz = b[ 2 ] - az;
		const cr = ay * dz - az * dy;
		if ( cr > 1e-14 ) pos ++;
		else if ( cr < - 1e-14 ) neg ++;
		const l2 = dy * dy + dz * dz;
		const t = l2 > 0 ? Math.min( 1, Math.max( 0, - ( ay * dy + az * dz ) / l2 ) ) : 0;
		best = Math.min( best, Math.hypot( ay + t * dy, az + t * dz ) );

	}

	if ( n >= 3 && ( pos === 0 || neg === 0 ) && pos + neg >= 3 ) return 0; // origin inside the projected polygon
	return best;

}

const mm = ( v ) => ( Number.isFinite( v ) ? Math.round( v * 1e5 ) / 100 : v );

/**
 * Check the bar on a rest against the host's real geometry.
 * @param {THREE.Object3D} bar   barbell (userData.barSpec)
 * @param {THREE.Object3D} host  asset with userData.anchors.barRests
 * @param {string} [restName]    default: the host's default rest
 * @param {object} [o]
 * @param {boolean} [o.place=true]  placeBar() first (false: check the bar where it is)
 * @param {number} [o.reach=0.05]  clearances are measured up to this far (m) beyond the bar surface; further = Infinity
 * @returns {object} report (lengths in mm): { pass, issues[], contact{left,right}, collarClearance{left,right}, hubClearance, minGap{shaft,collar,sleeve}, intersections[], tiltDeg }
 */
export function checkFit( bar, host, restName, o = {} ) {

	const rest = findRest( host, restName );
	if ( ! rest ) throw new Error( `fit: host "${host?.name}" has no bar rest "${restName}"` );
	if ( o.place !== false ) placeBar( bar, host, rest.name );
	host.updateMatrixWorld( true );
	bar.updateMatrixWorld( true );
	const spec = getBarSpec( bar );
	const L = FIT_LIMITS;

	// host -> bar-axis frame (axis = X through the origin)
	const toBar = new THREE.Matrix4().makeTranslation( 0, - spec.axisY, 0 ).multiply( bar.matrixWorld.clone().invert() );
	const hostToBar = toBar.clone().multiply( host.matrixWorld );
	const faceX = ( side ) => {

		const p = rest[ side ];
		return rest.faces[ side ].map( ( x ) => new THREE.Vector3( x, p.y, p.z ).applyMatrix4( hostToBar ).x );

	};

	const zone = { left: faceX( 'left' ).sort( ( a, b ) => a - b ), right: faceX( 'right' ).sort( ( a, b ) => a - b ) };
	const zm = 0.002; // zone margin around each cradle's faces

	// sections, with the shaft split into contact zones
	const sections = [];
	for ( const s of barSections( spec ) ) {

		if ( s[ 3 ] !== 'shaft' ) {

			sections.push( { x0: s[ 0 ], x1: s[ 1 ], r: s[ 2 ], part: s[ 3 ], side: s[ 4 ] } );
			continue;

		}

		const cuts = [ [ zone.left[ 0 ] - zm, zone.left[ 1 ] + zm, 'left' ], [ zone.right[ 0 ] - zm, zone.right[ 1 ] + zm, 'right' ] ].sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
		let x = s[ 0 ];
		for ( const [ a, b, side ] of cuts ) {

			const za = Math.max( a, s[ 0 ] ), zb = Math.min( b, s[ 1 ] );
			if ( zb <= za ) continue;
			if ( za > x ) sections.push( { x0: x, x1: za, r: s[ 2 ], part: 'shaft', side: 'free' } );
			sections.push( { x0: za, x1: zb, r: s[ 2 ], part: 'shaft', side, contact: true } );
			x = zb;

		}

		if ( s[ 1 ] > x ) sections.push( { x0: x, x1: s[ 1 ], r: s[ 2 ], part: 'shaft', side: 'free' } );

	}

	const xMin = sections[ 0 ].x0, xMax = sections[ sections.length - 1 ].x1;
	const reach = o.reach ?? 0.05; // report clearances up to this far beyond the bar surface
	const rMax = Math.max( ...sections.map( ( s ) => s.r ) ) + reach;
	const gap = { left: Infinity, right: Infinity };
	const minGap = { shaft: Infinity, collar: Infinity, sleeve: Infinity };
	const minAt = {};
	const hits = new Map(); // mesh+part -> deepest intersection
	const box = new THREE.Box3();
	const va = new THREE.Vector3();
	let tested = 0;

	const meshes = [];
	host.traverse( ( m ) => {

		if ( m.isMesh && m.visible !== false && m.geometry?.attributes?.position ) meshes.push( m );

	} );

	for ( const m of meshes ) {

		let inBar = false;
		for ( let p = m; p; p = p.parent ) if ( p === bar ) inBar = true;
		if ( inBar ) continue;
		const g = m.geometry;
		const K = toBar.clone().multiply( m.matrixWorld );
		if ( ! g.boundingBox ) g.computeBoundingBox();
		box.copy( g.boundingBox ).applyMatrix4( K );
		if ( box.max.x < xMin || box.min.x > xMax || box.min.y > rMax || box.max.y < - rMax || box.min.z > rMax || box.max.z < - rMax ) continue;
		const pos = g.attributes.position;
		const nv = pos.count;
		const P = new Float64Array( nv * 3 );
		const e = K.elements;
		for ( let i = 0; i < nv; i ++ ) {

			const x = pos.getX( i ), y = pos.getY( i ), z = pos.getZ( i );
			P[ i * 3 ] = e[ 0 ] * x + e[ 4 ] * y + e[ 8 ] * z + e[ 12 ];
			P[ i * 3 + 1 ] = e[ 1 ] * x + e[ 5 ] * y + e[ 9 ] * z + e[ 13 ];
			P[ i * 3 + 2 ] = e[ 2 ] * x + e[ 6 ] * y + e[ 10 ] * z + e[ 14 ];

		}

		const idx = g.index ? g.index.array : null;
		const nt = idx ? idx.length / 3 : nv / 3;
		for ( let t = 0; t < nt; t ++ ) {

			const i0 = idx ? idx[ t * 3 ] : t * 3, i1 = idx ? idx[ t * 3 + 1 ] : t * 3 + 1, i2 = idx ? idx[ t * 3 + 2 ] : t * 3 + 2;
			const a = [ P[ i0 * 3 ], P[ i0 * 3 + 1 ], P[ i0 * 3 + 2 ] ], b = [ P[ i1 * 3 ], P[ i1 * 3 + 1 ], P[ i1 * 3 + 2 ] ], c = [ P[ i2 * 3 ], P[ i2 * 3 + 1 ], P[ i2 * 3 + 2 ] ];
			const tx0 = Math.min( a[ 0 ], b[ 0 ], c[ 0 ] ), tx1 = Math.max( a[ 0 ], b[ 0 ], c[ 0 ] );
			if ( tx1 < xMin || tx0 > xMax ) continue;
			if ( Math.min( a[ 1 ], b[ 1 ], c[ 1 ] ) > rMax || Math.max( a[ 1 ], b[ 1 ], c[ 1 ] ) < - rMax ) continue;
			if ( Math.min( a[ 2 ], b[ 2 ], c[ 2 ] ) > rMax || Math.max( a[ 2 ], b[ 2 ], c[ 2 ] ) < - rMax ) continue;
			tested ++;
			for ( const s of sections ) {

				if ( tx1 < s.x0 || tx0 > s.x1 ) continue;
				const poly = clipSlab( [ a, b, c ], s.x0, s.x1 );
				if ( ! poly.length ) continue;
				const cl = distToAxis( poly ) - s.r;
				if ( cl > reach ) continue;
				if ( s.contact ) {

					if ( cl < gap[ s.side ] ) gap[ s.side ] = cl;

				} else {

					const key = s.part === 'hub' ? 'collar' : s.part;
					if ( cl < minGap[ key ] ) {

						minGap[ key ] = cl;
						minAt[ key ] = { mesh: m.name, side: s.side };

					}

				}

				if ( cl < - L.intersect && ! s.contact ) {

					const k = `${m.name}|${s.part}|${s.side}`;
					const xm = ( poly.reduce( ( q, p ) => q + p[ 0 ], 0 ) / poly.length );
					const prev = hits.get( k );
					if ( ! prev || - cl > prev.depth ) hits.set( k, { mesh: m.name, part: s.part, side: s.side, depth: - cl, x: xm } );

				}

			}

		}

	}

	// collar inner faces vs cradle outer faces (bar-axis X)
	const xi = spec.collarInnerSpan / 2;
	const outerL = Math.min( ...zone.left ), outerR = Math.max( ...zone.right );
	const collarClearance = { left: outerL + xi, right: xi - outerR };
	const hubProud = spec.hubProud ?? 0;

	// level: bar axis vs horizontal
	va.set( 1, 0, 0 ).transformDirection( bar.matrixWorld );
	const tiltDeg = THREE.MathUtils.radToDeg( Math.asin( Math.min( 1, Math.abs( va.y ) ) ) );

	const issues = [];
	if ( rest.active === false ) issues.push( `rest "${rest.name}" is not active on this build (rebuild the host with ${JSON.stringify( rest.hostOptions ?? {} )})` );
	for ( const side of [ 'left', 'right' ] ) {

		const g = gap[ side ];
		if ( ! Number.isFinite( g ) ) issues.push( `${side}: no cradle geometry under the shaft (bar floats)` );
		else if ( g > L.contact ) issues.push( `${side}: shaft floats ${mm( g )} mm above the cradle` );
		else if ( g < - L.contact ) issues.push( `${side}: shaft sinks ${mm( - g )} mm into the cradle` );
		if ( collarClearance[ side ] < L.collarClearance ) issues.push( `${side}: collar only ${mm( collarClearance[ side ] )} mm outside the cradle (min ${mm( L.collarClearance )})` );

	}

	for ( const k of [ 'collar', 'sleeve' ] ) if ( minGap[ k ] < L.collarGap ) issues.push( `${k} touches ${minAt[ k ]?.mesh} (${minAt[ k ]?.side}, clearance ${mm( minGap[ k ] )} mm)` );
	const intersections = [ ...hits.values() ].sort( ( p, q ) => q.depth - p.depth );
	for ( const h of intersections.slice( 0, 6 ) ) issues.push( `bar ${h.part} (${h.side}) intersects "${h.mesh}" by ${mm( h.depth )} mm at x ${mm( h.x )} mm` );
	if ( tiltDeg > L.tiltDeg ) issues.push( `bar tilted ${tiltDeg.toFixed( 3 )} deg` );

	const contactY = { left: rest.left.y, right: rest.right.y };
	return {
		host: host.name,
		rest: rest.name,
		kind: rest.kind,
		bar: spec.variant,
		pass: issues.length === 0,
		issues,
		contact: { left: mm( gap.left ), right: mm( gap.right ) }, // + floating, - sinking
		collarClearance: { left: mm( collarClearance.left ), right: mm( collarClearance.right ) },
		hubClearance: { left: mm( collarClearance.left - hubProud ), right: mm( collarClearance.right - hubProud ) },
		minGap: { shaft: mm( minGap.shaft ), collar: mm( minGap.collar ), sleeve: mm( minGap.sleeve ) },
		minGapAt: minAt,
		intersections: intersections.map( ( h ) => ( { ...h, depth: mm( h.depth ), x: mm( h.x ) } ) ),
		tiltDeg: + tiltDeg.toFixed( 4 ),
		heightDiff: mm( Math.abs( contactY.left - contactY.right ) ),
		shaftCentre: bar.localToWorld( new THREE.Vector3( 0, spec.axisY, 0 ) ).toArray().map( ( v ) => + v.toFixed( 5 ) ),
		trianglesTested: tested,
	};

}

/** Rack layout rule: J-cups and safeties must hang at least this many holes apart (closer, the
 *  J-cup's sleeve hits the safety's end plate on the front upright). */
export const RACK_MIN_HOLES_APART = 2;

/**
 * Rack layout check (hosts that publish an active `jcup` rest and a `safety` rest with `hole`,
 * or userData.options.jcupHole / safetyHole). Returns null for hosts that are not racks.
 * @returns {{ pass: boolean, jcupHole: number, safetyHole: number, apart: number, issues: string[] } | null}
 */
export function checkRackLayout( host ) {

	const rests = getBarRests( host );
	const j = rests.find( ( r ) => r.kind === 'jcup' && r.active !== false );
	const s = rests.find( ( r ) => r.kind === 'safety' && r.active !== false );
	if ( ! j || ! s ) return null;
	const jh = Number( j.hole ?? host.userData?.options?.jcupHole );
	const sh = Number( s.hole ?? host.userData?.options?.safetyHole );
	if ( ! Number.isFinite( jh ) || ! Number.isFinite( sh ) ) return null;
	const apart = Math.abs( sh - jh );
	const pass = apart >= RACK_MIN_HOLES_APART;
	return {
		pass, jcupHole: jh, safetyHole: sh, apart,
		issues: pass ? [] : [ `J-cups (hole ${jh}) and safeties (hole ${sh}) are ${apart} hole${apart === 1 ? '' : 's'} apart: need >= ${RACK_MIN_HOLES_APART}, the J-cup sleeve hits the safety end plate` ],
	};

}
