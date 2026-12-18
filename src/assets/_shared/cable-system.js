// Shared cable system for cable machines (lat pulldown, cable crossover, seated row ...):
// pulleys, an exact cable-path solver over any number of sheaves in any planes, a coated
// wire-rope mesh that updates in place, a pull rig that conserves cable length, and a
// self-check.
//
// ---------------------------------------------------------------------------------------
// 1. PULLEYS
//   sheavePitchRadius( { od, cableDiameter } ) -> m, radius of the cable centre line in the
//       groove (od/2 - 0.75 * cable diameter: groove root 1.25 d below the rim)
//   createSheaveGeometry( o ) -> { body, races, seals, pitchRadius, width }
//       grooved sheave turned about local +Z (the axle), centred on the origin: rim with a
//       round-bottomed groove (radius 0.54 d) and flared flanks, thin web with 6 ribs each
//       side, full-width hub, and a sealed bearing pair in the bore (steel races + rubber
//       seal faces).  o: od (0.1524), width (1 in), cableDiameter (0.006), bore (bearing OD,
//       0.040), bearingId (0.017), ribs (6), segments (64)
//   createPulley( o ) -> THREE.Group (axle along local +Z, sheave plane = local XY)
//       sheave + bearings + axle bolt (hex head, washers, nut, thread stub) + spacers to the
//       housing, and an optional housing: o.housing = 'plates' (two side plates, outline in
//       local XY via o.plateOutline [[x,y]...] or a rounded rectangle around the sheave),
//       'clevis' (U bracket opening down, bridge on top) or 'none'. o.housingGap (m, inner face
//       of each plate from the sheave face), o.plateThickness, o.boltSpan (half length of the axle
//       bolt between its washers: for sheaves carried by the machine's own plates, housing 'none'). o.slots maps parts to finish
//       slots: { sheave:'plastic', seal:'rubber', hardware:'hardware', housing:'frame' }.
//       group.userData.pulley = { pitchRadius, width, od } ; meshes named and finish-tagged;
//       sheave meshes carry userData.cableIgnore = true (the cable seats in them).
//       Place it with placePulley( group, centre, axis, up ) (local Y -> `up` projected).
//
// 2. CABLE PATH
//   A route is an ordered list of nodes from the HANDLE end to the far end:
//     { type: 'anchor', point: Vector3, moves?: 'handle'|'stack' }
//     { type: 'pulley', centre: Vector3, axis: Vector3, radius: pitch radius, sense: +1|-1,
//       moves?: 'handle'|'stack', name }
//   sense: the cable travels (handle end -> far end) around the sheave in the direction
//   sense * ( axis x radial ). senseFor( centre, axis, contact, travelDir ) works it out from a
//   point where the cable touches and the way it is moving there.
//   solveCablePath( nodes ) -> { pieces, length, contacts, maxFleetDeg }
//     pieces: line { type:'line', a, b, length } and arc { type:'arc', centre, axis, radius,
//       u0 (unit radial at arrival), angle (wrap, rad), sense, length }, alternating, from the
//       handle anchor to the far anchor. Each straight run is solved exactly: tangent to the
//       departing sheave AND the arriving sheave with the right wrap side (external tangent
//       for same-sense neighbours, internal/crossed for opposite senses fall out of the sense
//       rule). Sheaves in different planes (a tower pulley twisted relative to the front
//       pulley) are solved by alternating tangent projection until the run is tangent to both
//       (to 1e-12 m); the residual out-of-plane angle at each end is the fleet angle,
//       reported per contact (exactly 0 for coplanar sheaves, and for a correctly twisted
//       pulley whose plane contains the run).
//
// 3. CABLE MESH
//   new CableMesh( { radius: 0.003, radialSegments: 12, arcSegments: 24, pulleys: n } )
//     .mesh (THREE.Mesh, name 'cable'), .setPath( path ) rewrites the buffers IN PLACE (fixed
//     ring count: 2 + pulleys * (arcSegments + 1); no reallocation), parallel-transport frames
//     (no twist pops), attributes position, normal, uv, cableST (s from the handle end = a
//     material coordinate, theta), cableT (tangent) for src/materials/cable.js.
//     .setPolyline( points ) does the same for any fixed-count polyline (lanyards, cords).
//
// 4. PULL RIG
//   createPullRig( { nodes, handleDir, travel, stackDir = +Y, ratio = 1, cable } )
//     rig.setPull( t ) t in 0..1: nodes with moves:'handle' slide t * travel along handleDir
//     (the handle's line of pull); the stack lift is solved (Newton) so the total cable length
//     stays exactly the rest length; nodes with moves:'stack' rise by lift along stackDir.
//     1:1 = the far anchor rides the stack. For 2:1 put a floating pulley with moves:'stack'
//     in the route and a fixed far anchor: the solve then gives lift = travel / 2 by itself.
//     ratio is the nominal ratio, checked by checkCableRig. Returns { t, lift, handleOffset,
//     length, path }. rig.cable is the CableMesh (updated by setPull), rig.restLength.
//
// 5. SELF-CHECK
//   checkCableRig( rig, { obstacles: Mesh[], samples: 11, step: 0.002 } ) -> report
//   TriGrid( meshes, cell ).nearest( p, r ) -> { d, mesh, tri } | null: nearest-surface grid, also
//     used for part-vs-part clearance (e.g. a handle against pads across the pull range).
//     - length conservation over the pull range (max |L - L0|, must be < 1 mm)
//     - seated in every groove: contact points on the pitch circle, in the sheave mid-plane,
//       fleet angle < 1.5 deg, wrap angle > 0
//     - no frame intersections: the cable centre line is sampled every `step` metres and the
//       distance to every obstacle triangle (world space, uniform-grid culled) must exceed the
//       cable radius; meshes with userData.cableIgnore are skipped (sheaves, terminations)
//     - measured ratio (handle travel / stack lift at t = 1) vs nominal
//     report.ok is true when everything passes; report.lines is a printable summary.
//
// 6. ROUTE RIG (added for the cable crossover; additive, the pull rig above is unchanged)
//   For routes where more than the handle moves: a dual-adjustable carriage (pulley AND a
//   strand anchor ride the carriage), a swivel housing (a pulley whose axis turns), a loop
//   through a floating pulley with two strands.  Nodes take any `moves` key; offsets per key.
//   createRouteRig( { nodes, restOffsets = {}, stackKey = 'stack', stackDir = +Y, ratio = 1,
//                     cable, maxLift = Infinity } )
//     rig.set( offsets ) offsets = { handle: Vector3, carriage: Vector3, ... } (the stack key is
//       solved): Newton on the stack lift so the total length stays rig.restLength (length at
//       restOffsets with zero lift); rewrites rig.cable in place. Returns { lift, length, path }.
//     rig.solve( offsets ) same without the mesh write; rig.lengthAt( offsets, lift ).
//   setNodeAxis( node, axis ) changes a pulley's axle direction (clears the solver's cache);
//     swivel pulleys turn with it between set() calls.
//   CableMesh option `bounds` (THREE.Sphere): fixed bounding sphere, skips the per-write
//     bounding-box / sphere recompute (live setters called every frame).
// ---------------------------------------------------------------------------------------
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag } from '../../core/finish.js';

const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const INCH = 0.0254;

// =======================================================================================
// 1. pulleys
// =======================================================================================

export function sheavePitchRadius( o = {} ) {

	return ( o.od ?? 0.1524 ) / 2 - 0.75 * ( o.cableDiameter ?? 0.006 );

}

function ringProfile( r0, r1, y0, y1, ch = 0.0004 ) {

	// closed rectangle section (r0..r1, y0..y1), solid on the left, small chamfers
	const c = Math.min( ch, ( r1 - r0 ) * 0.3, ( y1 - y0 ) * 0.3 );
	return [ [ r0 + c, y0 ], [ r1 - c, y0 ], [ r1, y0 + c ], [ r1, y1 - c ], [ r1 - c, y1 ], [ r0 + c, y1 ], [ r0, y1 - c ], [ r0, y0 + c ] ];

}

/** Grooved sheave geometry, axle along local +Z. See header. */
export function createSheaveGeometry( o = {} ) {

	const od = o.od ?? 0.1524;
	const W = o.width ?? INCH;
	const dc = o.cableDiameter ?? 0.006;
	const seg = o.segments ?? 64;
	const R = od / 2;
	const rp = sheavePitchRadius( { od, cableDiameter: dc } );
	const rg = dc * 0.54; // groove radius (slightly larger than the cable)
	const root = rp - rg;
	const rimT = Math.max( 0.004, od * 0.035 );
	const rRimIn = root - rimT;
	const rb = ( o.bore ?? 0.040 ) / 2; // bearing OD
	const rHub = rb + Math.max( 0.006, od * 0.045 );
	const webT = W * 0.32;
	const land = Math.min( 0.0016, W * 0.07 );
	const ch = 0.0008;
	const hw = W / 2;
	const thm = THREE.MathUtils.degToRad( 62 );
	const prof = [];
	prof.push( [ rb, - hw ], [ rHub - 0.001, - hw ], [ rHub, - hw + 0.001 ], [ rHub, - webT / 2 - 0.0015 ], [ rHub + 0.0015, - webT / 2 ] );
	prof.push( [ rRimIn - 0.0015, - webT / 2 ], [ rRimIn, - webT / 2 - 0.0015 ], [ rRimIn, - hw + 0.001 ], [ rRimIn + 0.001, - hw ] );
	prof.push( [ R - ch, - hw ], [ R, - hw + ch ], [ R, - ( hw - land ) ] );
	const nArc = 14;
	for ( let i = 0; i <= nArc; i ++ ) {

		const th = - thm + ( 2 * thm * i ) / nArc;
		prof.push( [ rp - rg * Math.cos( th ), rg * Math.sin( th ) ] );

	}

	prof.push( [ R, hw - land ], [ R, hw - ch ], [ R - ch, hw ], [ rRimIn + 0.001, hw ], [ rRimIn, hw - 0.001 ], [ rRimIn, webT / 2 + 0.0015 ], [ rRimIn - 0.0015, webT / 2 ] );
	prof.push( [ rHub + 0.0015, webT / 2 ], [ rHub, webT / 2 + 0.0015 ], [ rHub, hw - 0.001 ], [ rHub - 0.001, hw ], [ rb, hw ] );
	const parts = [ G.revolveProfile( prof, { segments: seg, closed: true, creaseAngle: 38 } ) ];
	// ribs on both web faces
	const nr = o.ribs ?? 6;
	const ribH = ( hw - webT / 2 ) * 0.8, ribL = rRimIn - rHub, ribW = Math.max( 0.0025, W * 0.12 );
	for ( let k = 0; k < nr; k ++ ) {

		for ( const sgn of [ - 1, 1 ] ) {

			const g = G.createBevelBoxGeometry( { width: ribL + 0.002, height: ribW, depth: ribH, radius: 0.0006 } );
			const a = ( k / nr ) * Math.PI * 2 + Math.PI / nr;
			g.translate( ( rHub + rRimIn ) / 2, 0, 0 );
			g.applyMatrix4( new THREE.Matrix4().makeRotationZ( a ) );
			// box depth is along Z: sit it on the web face
			g.translate( 0, 0, sgn * ( webT / 2 + ribH / 2 - 0.0003 ) );
			// revolve frame is Y-axle: convert Z-axle box to Y-axle (rotate -90 about X)
			g.applyMatrix4( new THREE.Matrix4().makeRotationX( Math.PI / 2 ) );
			parts.push( g );

		}

	}

	const body = G.mergeAll( parts, 'sheave' );
	// bearings: two sealed bearings filling the hub bore
	const bi = ( o.bearingId ?? 0.017 ) / 2;
	const raceT = Math.max( 0.0015, ( rb - bi ) * 0.18 );
	const races = G.mergeAll( [
		G.revolveProfile( ringProfile( bi, bi + raceT, - hw + 0.0003, hw - 0.0003 ), { segments: 40, closed: true, creaseAngle: 40 } ),
		G.revolveProfile( ringProfile( rb - raceT, rb, - hw + 0.0003, hw - 0.0003 ), { segments: 48, closed: true, creaseAngle: 40 } ),
	], 'bearing races' );
	const seals = G.revolveProfile( ringProfile( bi + raceT, rb - raceT, - hw + 0.0009, hw - 0.0009, 0.0003 ), { segments: 48, closed: true, creaseAngle: 40 } );
	for ( const g of [ body, races, seals ] ) G.orientAxis( g, 'z' );
	return { body, races, seals, pitchRadius: rp, width: W, od, hubRadius: rHub, boltRadius: bi };

}

/** Matrix that stands a +Y-built part at p with its +Y along dir. */
function alongDir( p, dir ) {

	const y = dir.clone().normalize();
	const q = new THREE.Quaternion().setFromUnitVectors( V( 0, 1, 0 ), y );
	return new THREE.Matrix4().compose( p, q, V( 1, 1, 1 ) );

}

function tagMesh( geo, name, slot, tag = {}, extra = {} ) {

	geo.computeBoundingBox();
	geo.computeBoundingSphere();
	const m = new THREE.Mesh( geo );
	m.name = name;
	m.castShadow = m.receiveShadow = true;
	finishTag( m, slot, tag );
	Object.assign( m.userData, extra );
	return m;

}

/** Pulley assembly (sheave, bearings, axle bolt, spacers, optional housing). See header. */
export function createPulley( o = {} ) {

	const slots = { sheave: 'plastic', seal: 'rubber', hardware: 'hardware', housing: 'frame', ...( o.slots || {} ) };
	const name = o.name ?? 'pulley';
	const sh = createSheaveGeometry( o );
	const W = sh.width;
	const gap = o.housingGap ?? 0.004;
	const pt = o.plateThickness ?? 0.1875 * INCH;
	const group = new THREE.Group();
	group.name = name;
	group.add( tagMesh( sh.body, `${name} sheave`, slots.sheave, { seed: o.seed ?? 3, params: { roughness: 0.38 } }, { cableIgnore: true } ) );
	group.add( tagMesh( sh.races, `${name} bearing races`, slots.hardware, { seed: 7 }, { cableIgnore: true } ) );
	group.add( tagMesh( sh.seals, `${name} bearing seals`, slots.seal, { seed: 8, params: { roughness: 0.6 } }, { cableIgnore: true } ) );

	// axle bolt along local Z, head on +Z side
	const housing = o.housing ?? 'plates';
	const zPlate = W / 2 + gap; // inner face of each plate
	const zOut = o.boltSpan ?? ( zPlate + ( housing === 'none' ? 0 : pt ) );
	const boltR = sh.boltRadius * 0.95;
	const hwParts = [];
	const af = boltR * 2 * 1.5;
	const head = G.createHexBoltHeadGeometry( { acrossFlats: af, height: boltR * 1.25 } );
	const washer = G.createWasherGeometry( { outerDiameter: boltR * 4.2, innerDiameter: boltR * 2.1, thickness: 0.0016 } );
	const nut = G.createHexNutGeometry( { acrossFlats: af, height: boltR * 1.6, boreRadius: boltR * 0.98 } );
	const zPlus = V( 0, 0, 1 ), zMinus = V( 0, 0, - 1 );
	hwParts.push( washer.clone().applyMatrix4( alongDir( V( 0, 0, zOut ), zPlus ) ) );
	hwParts.push( head.clone().applyMatrix4( alongDir( V( 0, 0, zOut + 0.0016 ), zPlus ) ) );
	hwParts.push( washer.clone().applyMatrix4( alongDir( V( 0, 0, - zOut ), zMinus ) ) );
	hwParts.push( nut.clone().applyMatrix4( alongDir( V( 0, 0, - zOut - 0.0016 ), zMinus ) ) );
	const stubL = 0.006;
	hwParts.push( G.createChamferedCylinderGeometry( { radius: boltR, length: stubL, chamfer: 0.0008, center: false, segments: 20 } ).applyMatrix4( alongDir( V( 0, 0, - zOut - 0.0016 - boltR * 1.6 ), zMinus ) ) );
	// shank through the whole stack (hidden mostly, visible in the spacer gaps)
	hwParts.push( G.createChamferedCylinderGeometry( { radius: boltR * 0.98, length: 2 * zOut, chamfer: 0, segments: 20 } ).applyMatrix4( new THREE.Matrix4().makeRotationX( Math.PI / 2 ) ) );
	// spacers between the bearing inner race and the plates
	if ( gap > 0.0005 ) {

		for ( const s of [ - 1, 1 ] ) {

			const sp = G.createSleeveGeometry( { radius: sh.boltRadius + 0.004, innerRadius: boltR, length: gap - 0.0002, chamfer: 0.0004, segments: 32, axis: 'z' } );
			sp.translate( 0, 0, s * ( W / 2 + gap / 2 ) );
			hwParts.push( sp );

		}

	}

	group.add( tagMesh( G.mergeAll( hwParts, 'axle' ), `${name} axle bolt + spacers`, slots.hardware, { seed: 5 }, { cableIgnore: true } ) );

	if ( housing !== 'none' ) {

		const R = sh.od / 2;
		const outline = o.plateOutline ?? [ [ - R - 0.012, - R - 0.012 ], [ R + 0.012, - R - 0.012 ], [ R + 0.012, R + 0.03 ], [ - R - 0.012, R + 0.03 ] ];
		const shape = new THREE.Shape();
		outline.forEach( ( [ x, y ], i ) => ( i ? shape.lineTo( x, y ) : shape.moveTo( x, y ) ) );
		shape.closePath();
		shape.holes.push( G.circlePath( boltR * 1.05, 0, 0 ) );
		const plateGeo = () => G.createPlateGeometry( shape, { thickness: pt, bevel: 0.0007, bevelSegments: 2, curveSegments: 16 } );
		for ( const s of [ - 1, 1 ] ) {

			const g = plateGeo();
			g.translate( 0, 0, s * ( zPlate + pt / 2 ) );
			const m = tagMesh( g, `${name} housing plate ${s > 0 ? '+' : '-'}`, slots.housing, { seed: 1 } );
			m.userData.housingSide = s;
			group.add( m );

		}

		if ( housing === 'clevis' ) {

			const top = Math.max( ...outline.map( ( p ) => p[ 1 ] ) );
			const xs = outline.map( ( p ) => p[ 0 ] );
			const g = G.createBevelBoxGeometry( { width: Math.max( ...xs ) - Math.min( ...xs ), height: pt, depth: 2 * zOut, radius: 0.0007 } );
			g.translate( ( Math.max( ...xs ) + Math.min( ...xs ) ) / 2, top + pt / 2, 0 );
			group.add( tagMesh( g, `${name} clevis bridge`, slots.housing, { seed: 1 } ) );

		}

	}

	group.userData.pulley = { pitchRadius: sh.pitchRadius, width: W, od: sh.od, halfSpan: zOut };
	return group;

}

/** Place a pulley group: local origin -> centre, local Z -> axis, local Y -> up (projected). */
export function placePulley( group, centre, axis, up = V( 0, 1, 0 ) ) {

	const z = axis.clone().normalize();
	let y = up.clone().addScaledVector( z, - up.dot( z ) );
	if ( y.lengthSq() < 1e-8 ) y = Math.abs( z.y ) < 0.9 ? V( 0, 1, 0 ) : V( 1, 0, 0 );
	y.normalize();
	const x = new THREE.Vector3().crossVectors( y, z );
	group.matrix.makeBasis( x, y, z ).setPosition( centre );
	group.matrix.decompose( group.position, group.quaternion, group.scale );
	return group;

}

// =======================================================================================
// 2. cable path solver
// =======================================================================================

/** Wrap sense from a contact point and the direction the cable travels there (handle -> far end). */
export function senseFor( centre, axis, contact, travelDir ) {

	const u = contact.clone().sub( centre ).normalize();
	const t = new THREE.Vector3().crossVectors( axis, u );
	return t.dot( travelDir ) >= 0 ? 1 : - 1;

}

function unitAxis( n ) {

	return ( n._axis ??= n.axis.clone().normalize() );

}

/**
 * Tangent point on pulley n for a straight run to/from the external point e.
 * mode 'depart': the cable leaves n and travels towards e; 'arrive': it comes from e onto n.
 */
function tangentPoint( n, e, mode ) {

	const a = unitAxis( n );
	const c = n._c;
	const rel = e.clone().sub( c );
	const ep = rel.addScaledVector( a, - rel.dot( a ) ); // in the sheave plane, relative to c
	const D = ep.length();
	if ( D <= n.radius * ( 1 + 1e-9 ) ) throw new Error( `cable-system: point lies inside the pitch circle of "${n.name ?? 'pulley'}"` );
	const w = ep.divideScalar( D );
	const v = new THREE.Vector3().crossVectors( a, w );
	const al = Math.acos( n.radius / D );
	let best = null;
	for ( const sg of [ 1, - 1 ] ) {

		const u = w.clone().multiplyScalar( Math.cos( al ) ).addScaledVector( v, sg * Math.sin( al ) );
		const p = c.clone().addScaledVector( u, n.radius );
		const t = new THREE.Vector3().crossVectors( a, u ).multiplyScalar( n.sense );
		const d = mode === 'depart' ? e.clone().sub( p ) : p.clone().sub( e );
		const score = d.normalize().dot( t );
		if ( ! best || score > best.score ) best = { p, u, score };

	}

	return best;

}

const isPulley = ( n ) => n.type === 'pulley';

/** Exact path over the nodes (positions already offset: n._c / n._p). */
function solveResolved( nodes ) {

	const segs = [];
	for ( let i = 0; i < nodes.length - 1; i ++ ) {

		const A = nodes[ i ], B = nodes[ i + 1 ];
		let p, q, uA = null, uB = null, iters = 0;
		if ( ! isPulley( A ) && ! isPulley( B ) ) {

			p = A._p.clone(); q = B._p.clone();

		} else if ( ! isPulley( A ) ) {

			const r = tangentPoint( B, A._p, 'arrive' );
			p = A._p.clone(); q = r.p; uB = r.u;

		} else if ( ! isPulley( B ) ) {

			const r = tangentPoint( A, B._p, 'depart' );
			p = r.p; uA = r.u; q = B._p.clone();

		} else {

			// alternating tangent projection: exact for coplanar sheaves after one pass,
			// converges for twisted ones
			q = B._c.clone();
			let rA, rB;
			for ( iters = 0; iters < 200; iters ++ ) {

				rA = tangentPoint( A, q, 'depart' );
				rB = tangentPoint( B, rA.p, 'arrive' );
				const moved = rB.p.distanceTo( q ) + ( p ? rA.p.distanceTo( p ) : 1 );
				p = rA.p; q = rB.p;
				if ( moved < 1e-12 ) break;

			}

			uA = rA.u; uB = rB.u;

		}

		segs.push( { a: p, b: q, uA, uB, iters } );

	}

	const pieces = [], contacts = [];
	let length = 0, maxFleet = 0;
	for ( let i = 0; i < segs.length; i ++ ) {

		const s = segs[ i ];
		const len = s.a.distanceTo( s.b );
		const dir = s.b.clone().sub( s.a ).normalize();
		pieces.push( { type: 'line', a: s.a, b: s.b, length: len, dir } );
		length += len;
		const B = nodes[ i + 1 ];
		if ( isPulley( B ) ) {

			const out = segs[ i + 1 ];
			const a = unitAxis( B ).clone().multiplyScalar( B.sense );
			const u0 = s.uB, u1 = out.uA;
			let ang = Math.atan2( new THREE.Vector3().crossVectors( u0, u1 ).dot( a ), u0.dot( u1 ) );
			if ( ang < 0 ) ang += Math.PI * 2;
			const outDir = out.b.clone().sub( out.a ).normalize();
			const fleetIn = Math.asin( Math.min( 1, Math.abs( dir.dot( unitAxis( B ) ) ) ) );
			const fleetOut = Math.asin( Math.min( 1, Math.abs( outDir.dot( unitAxis( B ) ) ) ) );
			maxFleet = Math.max( maxFleet, fleetIn, fleetOut );
			const arcLen = ang * B.radius;
			pieces.push( { type: 'arc', centre: B._c.clone(), axis: unitAxis( B ).clone(), radius: B.radius, u0: u0.clone(), angle: ang, sense: B.sense, length: arcLen, name: B.name } );
			contacts.push( { name: B.name, arrive: s.b.clone(), depart: out.a.clone(), wrapDeg: THREE.MathUtils.radToDeg( ang ), fleetInDeg: THREE.MathUtils.radToDeg( fleetIn ), fleetOutDeg: THREE.MathUtils.radToDeg( fleetOut ), centre: B._c.clone(), axis: unitAxis( B ).clone(), radius: B.radius, iters: out.iters } );
			length += arcLen;

		}

	}

	return { pieces, length, contacts, maxFleetDeg: THREE.MathUtils.radToDeg( maxFleet ) };

}

/** Point at arc length `d` along an arc piece. */
export function arcPoint( pc, d, target = V() ) {

	const a = pc.axis.clone().multiplyScalar( pc.sense );
	const phi = d / pc.radius;
	const u = pc.u0.clone().applyAxisAngle( a, phi );
	return target.copy( pc.centre ).addScaledVector( u, pc.radius );

}

/**
 * Solve the cable path over route nodes (see header). offsets: { handle: Vector3, stack: Vector3 }
 * applied to nodes with moves: 'handle' / 'stack'.
 */
export function solveCablePath( nodes, offsets = {} ) {

	for ( const n of nodes ) {

		const off = n.moves && offsets[ n.moves ] ? offsets[ n.moves ] : null;
		if ( isPulley( n ) ) n._c = off ? n.centre.clone().add( off ) : n.centre;
		else n._p = off ? n.point.clone().add( off ) : n.point;

	}

	if ( nodes[ 0 ].type !== 'anchor' || nodes[ nodes.length - 1 ].type !== 'anchor' ) throw new Error( 'cable-system: a route starts and ends with an anchor' );
	return solveResolved( nodes );

}

// =======================================================================================
// 3. cable mesh (in-place updates)
// =======================================================================================

export class CableMesh {

	/**
	 * @param {object} o radius (0.003), radialSegments (12), arcSegments (24), pulleys (count) or
	 *   rings (explicit ring count for setPolyline use), name
	 */
	constructor( o = {} ) {

		this.radius = o.radius ?? 0.003;
		this.K = o.radialSegments ?? 12;
		this.M = o.arcSegments ?? 24;
		this.rings = o.rings ?? 2 + ( o.pulleys ?? 0 ) * ( this.M + 1 );
		const nV = this.rings * ( this.K + 1 );
		const g = new THREE.BufferGeometry();
		this.pos = new THREE.BufferAttribute( new Float32Array( nV * 3 ), 3 );
		this.nor = new THREE.BufferAttribute( new Float32Array( nV * 3 ), 3 );
		this.uv = new THREE.BufferAttribute( new Float32Array( nV * 2 ), 2 );
		this.st = new THREE.BufferAttribute( new Float32Array( nV * 2 ), 2 );
		this.tan = new THREE.BufferAttribute( new Float32Array( nV * 3 ), 3 );
		for ( const a of [ this.pos, this.nor, this.uv, this.st, this.tan ] ) a.setUsage( THREE.DynamicDrawUsage );
		g.setAttribute( 'position', this.pos );
		g.setAttribute( 'normal', this.nor );
		g.setAttribute( 'uv', this.uv );
		g.setAttribute( 'cableST', this.st );
		g.setAttribute( 'cableT', this.tan );
		const idx = [];
		const row = this.K + 1;
		for ( let i = 0; i < this.rings - 1; i ++ ) for ( let k = 0; k < this.K; k ++ ) {

			const a = i * row + k, b = a + 1, c = a + row, d = c + 1;
			idx.push( a, b, c, b, d, c );

		}

		g.setIndex( idx );
		this.geometry = g;
		this.mesh = new THREE.Mesh( g );
		this.mesh.name = o.name ?? 'cable';
		this.mesh.castShadow = this.mesh.receiveShadow = true;
		this.mesh.userData.cableIgnore = true;
		this.ref = o.reference ? o.reference.clone().normalize() : null;
		this.fixedBounds = o.bounds ?? null;
		if ( this.fixedBounds ) g.boundingSphere = this.fixedBounds.clone();
		this._pts = Array.from( { length: this.rings }, () => V() );
		this._s = new Float64Array( this.rings );
		this.windingChecked = false;

	}

	/** Rings from a solved path: start anchor, (arcSegments + 1) per arc, end anchor. */
	setPath( path ) {

		const pts = this._pts, s = this._s;
		let k = 0, acc = 0;
		pts[ k ].copy( path.pieces[ 0 ].a ); s[ k ++ ] = 0;
		for ( const pc of path.pieces ) {

			if ( pc.type === 'line' ) {

				acc += pc.length;
				continue;

			}

			for ( let j = 0; j <= this.M; j ++ ) {

				const d = ( j / this.M ) * pc.length;
				arcPoint( pc, d, pts[ k ] );
				s[ k ++ ] = acc + d;

			}

			acc += pc.length;

		}

		const last = path.pieces[ path.pieces.length - 1 ];
		pts[ k ].copy( last.b ); s[ k ++ ] = acc;
		if ( k !== this.rings ) throw new Error( `CableMesh: path has ${k} rings, mesh was built for ${this.rings} (pulley count changed?)` );
		this._write( pts, s );

	}

	/** Any polyline with exactly `rings` points (s = cumulative length). */
	setPolyline( points ) {

		if ( points.length !== this.rings ) throw new Error( `CableMesh.setPolyline: need ${this.rings} points` );
		const s = this._s;
		s[ 0 ] = 0;
		for ( let i = 1; i < points.length; i ++ ) s[ i ] = s[ i - 1 ] + points[ i ].distanceTo( points[ i - 1 ] );
		this._write( points, s );

	}

	_write( pts, s ) {

		const N = this.rings, K = this.K, r = this.radius;
		const P = this.pos.array, Nn = this.nor.array, U = this.uv.array, ST = this.st.array, TA = this.tan.array;
		const T = V(), Nrm = V(), Bn = V(), prevT = V(), n = V();
		for ( let i = 0; i < N; i ++ ) {

			// tangent: central difference (one-sided at the ends), skipping coincident points
			const a = pts[ Math.max( 0, i - 1 ) ], b = pts[ Math.min( N - 1, i + 1 ) ];
			T.subVectors( b, a );
			if ( T.lengthSq() < 1e-16 ) T.copy( prevT );
			T.normalize();
			if ( i === 0 ) {

				const ref = this.ref ?? ( Math.abs( T.x ) < 0.9 ? V( 1, 0, 0 ) : V( 0, 1, 0 ) );
				Nrm.copy( ref ).addScaledVector( T, - ref.dot( T ) ).normalize();

			} else {

				// parallel transport of the previous normal
				Nrm.addScaledVector( T, - Nrm.dot( T ) );
				if ( Nrm.lengthSq() < 1e-12 ) Nrm.set( 1, 0, 0 ).addScaledVector( T, - T.x );
				Nrm.normalize();

			}

			Bn.crossVectors( T, Nrm );
			prevT.copy( T );
			for ( let k = 0; k <= K; k ++ ) {

				const th = ( k / K ) * Math.PI * 2;
				n.copy( Nrm ).multiplyScalar( Math.cos( th ) ).addScaledVector( Bn, Math.sin( th ) );
				const v = i * ( K + 1 ) + k;
				P[ 3 * v ] = pts[ i ].x + n.x * r; P[ 3 * v + 1 ] = pts[ i ].y + n.y * r; P[ 3 * v + 2 ] = pts[ i ].z + n.z * r;
				Nn[ 3 * v ] = n.x; Nn[ 3 * v + 1 ] = n.y; Nn[ 3 * v + 2 ] = n.z;
				TA[ 3 * v ] = T.x; TA[ 3 * v + 1 ] = T.y; TA[ 3 * v + 2 ] = T.z;
				U[ 2 * v ] = s[ i ]; U[ 2 * v + 1 ] = th * r;
				ST[ 2 * v ] = s[ i ]; ST[ 2 * v + 1 ] = th;

			}

		}

		if ( ! this.windingChecked ) {

			// make the first triangle face along its vertex normal (index order fixed once)
			const idx = this.geometry.index.array;
			const p0 = V().fromArray( P, 3 * idx[ 0 ] ), p1 = V().fromArray( P, 3 * idx[ 1 ] ), p2 = V().fromArray( P, 3 * idx[ 2 ] );
			const fn = p1.sub( p0 ).cross( p2.sub( p0 ) );
			if ( fn.dot( V().fromArray( Nn, 3 * idx[ 0 ] ) ) < 0 ) {

				for ( let k = 0; k < idx.length; k += 3 ) { const t = idx[ k + 1 ]; idx[ k + 1 ] = idx[ k + 2 ]; idx[ k + 2 ] = t; }
				this.geometry.index.needsUpdate = true;

			}

			this.windingChecked = true;

		}

		for ( const a of [ this.pos, this.nor, this.uv, this.st, this.tan ] ) a.needsUpdate = true;
		if ( this.fixedBounds ) return;
		this.geometry.computeBoundingSphere();
		this.geometry.computeBoundingBox();

	}

}

// =======================================================================================
// 4. pull rig
// =======================================================================================

/**
 * @param {object} o
 * @param {object[]} o.nodes      route (see header); the handle anchor has moves:'handle'
 * @param {THREE.Vector3} o.handleDir  line of pull (unit) of the handle end
 * @param {number} o.travel       handle travel at t = 1 (m)
 * @param {THREE.Vector3} [o.stackDir=+Y]
 * @param {number} [o.ratio=1]    nominal handle:stack ratio (1 = 1:1, 2 = 2:1 floating pulley)
 * @param {object} [o.cable]      CableMesh options (radius, radialSegments, arcSegments); false = no mesh
 */
export function createPullRig( o ) {

	const nodes = o.nodes;
	const handleDir = o.handleDir.clone().normalize();
	const stackDir = ( o.stackDir ?? V( 0, 1, 0 ) ).clone().normalize();
	const ratio = o.ratio ?? 1;
	const travel = o.travel;
	const pulleys = nodes.filter( isPulley ).length;
	const lengthAt = ( t, lift ) => solveCablePath( nodes, { handle: handleDir.clone().multiplyScalar( t * travel ), stack: stackDir.clone().multiplyScalar( lift ) } );
	const rest = lengthAt( 0, 0 );
	const L0 = rest.length;
	const cable = o.cable === false ? null : new CableMesh( { ...( o.cable || {} ), pulleys } );
	let lastLift = 0;
	const rig = {
		nodes, handleDir, stackDir, ratio, travel,
		restLength: L0,
		restPath: rest,
		cable,
		state: null,
		/** Solve the stack lift for handle position t (0..1); no mesh update. */
		solve( t ) {

			t = THREE.MathUtils.clamp( t, 0, 1 );
			let lift = t === 0 ? 0 : ( lastLift || ( t * travel ) / ratio );
			let path = lengthAt( t, lift );
			for ( let it = 0; it < 40 && t > 0; it ++ ) {

				const f = path.length - L0;
				if ( Math.abs( f ) < 1e-10 ) break;
				const h = 1e-5;
				const d = ( lengthAt( t, lift + h ).length - lengthAt( t, lift - h ).length ) / ( 2 * h );
				lift -= f / ( Math.abs( d ) > 1e-6 ? d : - 1 );
				path = lengthAt( t, lift );

			}

			lastLift = lift;
			return { t, lift, handleOffset: handleDir.clone().multiplyScalar( t * travel ), length: path.length, path };

		},
		/** Move the handle to t, solve the lift, rewrite the cable mesh in place. */
		setPull( t ) {

			const s = rig.solve( t );
			if ( cable ) cable.setPath( s.path );
			rig.state = s;
			return s;

		},
	};
	rig.setPull( 0 );
	return rig;

}

/** Change a pulley node's axle direction (swivel housings); clears the solver's cached unit axis. */
export function setNodeAxis( node, axis ) {

	node.axis = axis.clone().normalize();
	delete node._axis;
	return node;

}

/**
 * Route rig with any number of moving bodies (see header, section 6).
 * @param {object} o
 * @param {object[]} o.nodes             route, handle end first; nodes carry moves: '<key>'
 * @param {object} [o.restOffsets={}]    offsets (by key) of the rest state that defines the length
 * @param {string} [o.stackKey='stack']  key of the nodes the length solve moves (floating pulley)
 * @param {THREE.Vector3} [o.stackDir=+Y]
 * @param {number} [o.ratio=1]           nominal handle:stack ratio (reported only)
 * @param {object|false} [o.cable]       CableMesh options; false = no mesh
 * @param {number} [o.maxLift=Infinity]  clamp of the solved lift (top-out)
 */
export function createRouteRig( o ) {

	const nodes = o.nodes;
	const stackKey = o.stackKey ?? 'stack';
	const stackDir = ( o.stackDir ?? V( 0, 1, 0 ) ).clone().normalize();
	const maxLift = o.maxLift ?? Infinity;
	const pulleys = nodes.filter( isPulley ).length;
	const _off = {};
	const lengthAt = ( offsets, lift ) => {

		for ( const k in _off ) delete _off[ k ];
		Object.assign( _off, offsets );
		_off[ stackKey ] = stackDir.clone().multiplyScalar( lift );
		return solveCablePath( nodes, _off );

	};

	const rest = lengthAt( o.restOffsets ?? {}, 0 );
	const L0 = rest.length;
	const cable = o.cable === false ? null : new CableMesh( { ...( o.cable || {} ), pulleys } );
	let lastLift = 0;
	const rig = {
		nodes, stackDir, ratio: o.ratio ?? 1,
		restLength: L0,
		restPath: rest,
		cable,
		state: null,
		lengthAt,
		/** Solve the stack lift for these body offsets; no mesh update. */
		solve( offsets = {} ) {

			let lift = lastLift;
			let path = lengthAt( offsets, lift );
			for ( let it = 0; it < 40; it ++ ) {

				const f = path.length - L0;
				if ( Math.abs( f ) < 1e-10 ) break;
				const h = 1e-5;
				const d = ( lengthAt( offsets, lift + h ).length - lengthAt( offsets, lift - h ).length ) / ( 2 * h );
				lift -= f / ( Math.abs( d ) > 1e-6 ? d : - 1 );
				path = lengthAt( offsets, lift );

			}

			const solved = lift;
			if ( lift > maxLift ) { lift = maxLift; path = lengthAt( offsets, lift ); }
			lastLift = solved;
			return { lift, solvedLift: solved, length: path.length, path, offsets };

		},
		/** Solve and rewrite the cable mesh in place. */
		set( offsets = {} ) {

			const s = rig.solve( offsets );
			if ( cable ) cable.setPath( s.path );
			rig.state = s;
			return s;

		},
	};
	rig.set( o.restOffsets ?? {} );
	return rig;

}

// =======================================================================================
// 5. self-check
// =======================================================================================

const _ab = V(), _ac = V(), _ap = V(), _bp = V(), _cp = V(), _tmp = V(), _bc = V();

/** Squared distance from point p to triangle abc (Ericson, Real-Time Collision Detection 5.1.5). */
function pointTriDist2( p, a, b, c ) {

	_ab.subVectors( b, a ); _ac.subVectors( c, a ); _ap.subVectors( p, a );
	const d1 = _ab.dot( _ap ), d2 = _ac.dot( _ap );
	if ( d1 <= 0 && d2 <= 0 ) return _ap.lengthSq();
	_bp.subVectors( p, b );
	const d3 = _ab.dot( _bp ), d4 = _ac.dot( _bp );
	if ( d3 >= 0 && d4 <= d3 ) return _bp.lengthSq();
	const vc = d1 * d4 - d3 * d2;
	if ( vc <= 0 && d1 >= 0 && d3 <= 0 ) {

		const v = d1 / ( d1 - d3 );
		return _tmp.copy( a ).addScaledVector( _ab, v ).distanceToSquared( p );

	}

	_cp.subVectors( p, c );
	const d5 = _ab.dot( _cp ), d6 = _ac.dot( _cp );
	if ( d6 >= 0 && d5 <= d6 ) return _cp.lengthSq();
	const vb = d5 * d2 - d1 * d6;
	if ( vb <= 0 && d2 >= 0 && d6 <= 0 ) {

		const w = d2 / ( d2 - d6 );
		return _tmp.copy( a ).addScaledVector( _ac, w ).distanceToSquared( p );

	}

	const va = d3 * d6 - d5 * d4;
	if ( va <= 0 && ( d4 - d3 ) >= 0 && ( d5 - d6 ) >= 0 ) {

		const w = ( d4 - d3 ) / ( ( d4 - d3 ) + ( d5 - d6 ) );
		return _tmp.copy( b ).addScaledVector( _bc.subVectors( c, b ), w ).distanceToSquared( p );

	}

	const denom = 1 / ( va + vb + vc );
	const v = vb * denom, w = vc * denom;
	return _tmp.copy( a ).addScaledVector( _ab, v ).addScaledVector( _ac, w ).distanceToSquared( p );

}

/** Uniform grid of world-space triangles for proximity queries. */
/** Uniform grid over the world-space triangles of `meshes` for nearest-surface queries.
 *  new TriGrid( meshes, cell ).nearest( p, r ) -> { d, mesh, tri: [ a, b, c, meshId ] } | null.
 *  Exported for part-vs-part clearance checks (e.g. a handle against pads over a pull range). */
export class TriGrid {

	constructor( meshes, cell = 0.05 ) {

		this.cell = cell;
		this.map = new Map();
		this.tris = [];
		this.names = [];
		const a = V(), b = V(), c = V();
		for ( const m of meshes ) {

			const g = m.geometry, P = g.attributes.position, idx = g.index ? g.index.array : null;
			const n = idx ? idx.length : P.count;
			const mw = m.matrixWorld;
			const id = this.names.push( m.name || m.uuid ) - 1;
			for ( let i = 0; i < n; i += 3 ) {

				a.fromBufferAttribute( P, idx ? idx[ i ] : i ).applyMatrix4( mw );
				b.fromBufferAttribute( P, idx ? idx[ i + 1 ] : i + 1 ).applyMatrix4( mw );
				c.fromBufferAttribute( P, idx ? idx[ i + 2 ] : i + 2 ).applyMatrix4( mw );
				const t = this.tris.push( [ a.clone(), b.clone(), c.clone(), id ] ) - 1;
				const lo = [ Math.min( a.x, b.x, c.x ), Math.min( a.y, b.y, c.y ), Math.min( a.z, b.z, c.z ) ].map( ( v ) => Math.floor( v / cell ) );
				const hi = [ Math.max( a.x, b.x, c.x ), Math.max( a.y, b.y, c.y ), Math.max( a.z, b.z, c.z ) ].map( ( v ) => Math.floor( v / cell ) );
				for ( let x = lo[ 0 ]; x <= hi[ 0 ]; x ++ ) for ( let y = lo[ 1 ]; y <= hi[ 1 ]; y ++ ) for ( let z = lo[ 2 ]; z <= hi[ 2 ]; z ++ ) {

					const k = `${x},${y},${z}`;
					if ( ! this.map.has( k ) ) this.map.set( k, [] );
					this.map.get( k ).push( t );

				}

			}

		}

	}

	/** Nearest triangle within `r` of p: { d, mesh } or null. */
	nearest( p, r ) {

		const cs = this.cell;
		const lo = [ p.x - r, p.y - r, p.z - r ].map( ( v ) => Math.floor( v / cs ) );
		const hi = [ p.x + r, p.y + r, p.z + r ].map( ( v ) => Math.floor( v / cs ) );
		let best = r * r, who = - 1, tri = - 1;
		const seen = new Set();
		for ( let x = lo[ 0 ]; x <= hi[ 0 ]; x ++ ) for ( let y = lo[ 1 ]; y <= hi[ 1 ]; y ++ ) for ( let z = lo[ 2 ]; z <= hi[ 2 ]; z ++ ) {

			const list = this.map.get( `${x},${y},${z}` );
			if ( ! list ) continue;
			for ( const t of list ) {

				if ( seen.has( t ) ) continue;
				seen.add( t );
				const T = this.tris[ t ];
				const d2 = pointTriDist2( p, T[ 0 ], T[ 1 ], T[ 2 ] );
				if ( d2 < best ) { best = d2; who = T[ 3 ]; tri = t; }

			}

		}

		return who < 0 ? null : { d: Math.sqrt( best ), mesh: this.names[ who ], tri: this.tris[ tri ] };

	}

}

/** Points every `step` m along a solved path (with their s). */
export function samplePath( path, step = 0.002 ) {

	const out = [];
	let s0 = 0;
	for ( const pc of path.pieces ) {

		const n = Math.max( 1, Math.ceil( pc.length / step ) );
		for ( let i = 0; i < n; i ++ ) {

			const d = ( i / n ) * pc.length;
			const p = pc.type === 'line' ? pc.a.clone().lerp( pc.b, i / n ) : arcPoint( pc, d );
			out.push( { p, s: s0 + d, piece: pc.type === 'arc' ? pc.name : 'run' } );

		}

		s0 += pc.length;

	}

	const last = path.pieces[ path.pieces.length - 1 ];
	out.push( { p: last.b.clone(), s: s0, piece: 'run' } );
	return out;

}

/**
 * Self-check of a pull rig. obstacles: meshes the cable must not touch (call
 * root.updateMatrixWorld(true) first); meshes with userData.cableIgnore are skipped.
 * @returns {{ ok, lengthErrorMm, maxFleetDeg, minClearanceMm, worst, seated, ratioMeasured, lines }}
 */
export function checkCableRig( rig, o = {} ) {

	const samples = o.samples ?? 11;
	const step = o.step ?? 0.002;
	const r = rig.cable ? rig.cable.radius : ( o.radius ?? 0.003 );
	const obstacles = ( o.obstacles ?? [] ).filter( ( m ) => m.isMesh && ! m.userData.cableIgnore && m.visible !== false );
	const grid = obstacles.length ? new TriGrid( obstacles, o.cell ?? 0.04 ) : null;
	const probe = r + ( o.probe ?? 0.02 );
	let maxErr = 0, maxFleet = 0, minClear = Infinity, worst = null, seatErr = 0, planeErr = 0, minWrap = Infinity;
	const perT = [];
	for ( let i = 0; i < samples; i ++ ) {

		const t = samples === 1 ? 0 : i / ( samples - 1 );
		const s = rig.solve( t );
		const err = Math.abs( s.length - rig.restLength );
		maxErr = Math.max( maxErr, err );
		maxFleet = Math.max( maxFleet, s.path.maxFleetDeg );
		for ( const c of s.path.contacts ) {

			for ( const p of [ c.arrive, c.depart ] ) {

				const rel = p.clone().sub( c.centre );
				const ax = rel.dot( c.axis );
				planeErr = Math.max( planeErr, Math.abs( ax ) );
				seatErr = Math.max( seatErr, Math.abs( rel.addScaledVector( c.axis, - ax ).length() - c.radius ) );

			}

			minWrap = Math.min( minWrap, c.wrapDeg );

		}

		let tMin = Infinity, tWho = null;
		if ( grid ) for ( const q of samplePath( s.path, step ) ) {

			const hit = grid.nearest( q.p, probe );
			if ( hit && hit.d - r < tMin ) { tMin = hit.d - r; tWho = { mesh: hit.mesh, at: q.p.toArray().map( ( v ) => + v.toFixed( 4 ) ), s: + q.s.toFixed( 4 ), t }; }

		}

		if ( tMin < minClear ) { minClear = tMin; worst = tWho; }
		perT.push( { t: + t.toFixed( 3 ), lift: + s.lift.toFixed( 5 ), lengthErrMm: + ( err * 1000 ).toFixed( 6 ), clearMm: Number.isFinite( tMin ) ? + ( tMin * 1000 ).toFixed( 2 ) : null } );

	}

	rig.solve( rig.state?.t ?? 0 );
	const end = rig.solve( 1 );
	if ( rig.state ) rig.solve( rig.state.t );
	const ratioMeasured = end.lift > 1e-9 ? rig.travel / end.lift : Infinity;
	const ok = {
		length: maxErr < 0.001,
		seated: seatErr < 1e-4 && planeErr < 5e-4 && maxFleet < 1.5 && minWrap > 0.01,
		clear: ! grid || minClear > 0,
		ratio: Math.abs( ratioMeasured - rig.ratio ) / rig.ratio < 0.05,
	};
	const rep = {
		ok: ok.length && ok.seated && ok.clear && ok.ratio,
		checks: ok,
		restLength: rig.restLength,
		lengthErrorMm: maxErr * 1000,
		seatErrorMm: seatErr * 1000,
		planeErrorMm: planeErr * 1000,
		maxFleetDeg: maxFleet,
		minWrapDeg: minWrap,
		minClearanceMm: Number.isFinite( minClear ) ? minClear * 1000 : null,
		worst,
		ratioNominal: rig.ratio,
		ratioMeasured,
		obstacles: obstacles.length,
		perT,
	};
	rep.lines = [
		`cable rest length ${( rig.restLength * 1000 ).toFixed( 1 )} mm, ${rig.nodes.filter( isPulley ).length} pulleys, ratio nominal ${rig.ratio}:1 measured ${ratioMeasured.toFixed( 4 )}:1  [${ok.ratio ? 'ok' : 'FAIL'}]`,
		`length conservation over ${samples} pull samples: max error ${( maxErr * 1000 ).toExponential( 2 )} mm  [${ok.length ? 'ok' : 'FAIL'}]`,
		`seated: pitch-circle error ${( seatErr * 1000 ).toExponential( 2 )} mm, mid-plane offset ${( planeErr * 1000 ).toExponential( 2 )} mm, max fleet ${maxFleet.toFixed( 3 )} deg, min wrap ${minWrap.toFixed( 1 )} deg  [${ok.seated ? 'ok' : 'FAIL'}]`,
		grid ? `frame clearance (cable surface to ${obstacles.length} frame meshes, sampled every ${step * 1000} mm): min ${( minClear * 1000 ).toFixed( 2 )} mm${worst ? ` near ${worst.mesh} at t=${worst.t}` : ''}  [${ok.clear ? 'ok' : 'FAIL'}]` : 'frame clearance: no obstacles given',
	];
	return rep;

}
