// Stable API. Additive changes only; do not rename or re-sign what is below.
//
// Shared lever arm: plate-loaded machines whose work arm swings about a fixed pivot (iso-lateral row, iso bench press, iso shoulder press, ...). Parts (pivot hub, bent
// members, foam grips, plate horn, start / stop bumpers, counterweight, pop-pin start adjuster),
// a rig that turns one or more arms independently and keeps their plate-horn anchors live, and a
// self-check. Built for iso-row; CONVENTIONS.md "Lever arms" is the short guide.
//
// ---------------------------------------------------------------------------------------
// 0. LEVER FRAME
//   leverFrame( { pivot, axis, ref = (0,0,1), out = axis } ) -> F
//     pivot: a point on the pivot axis (asset space; put it in the arm's centre plane).
//     axis: unit rotation axis. A POSITIVE angle turns the arm about `axis` by the right-hand rule:
//       the radial direction `ref` (angle 0) turns towards F.up = axis x ref.
//     out: unit vector along the axis line used for the `t` coordinate (e.g. outboard, +X on the
//       right arm, -X on the left one; the rotation axis can be the same for both arms).
//     F.point( r, phiDeg, t = 0 ) -> pivot + r * dir( phi ) + t * out          (asset space)
//     F.dir( phiDeg ) radial unit, F.normal( phiDeg ) = dir( phi + 90 ) (direction of increasing phi),
//     F.plane( phiDeg, offset ) = { point, normal }: the plane parallel to the axis whose points
//       satisfy (p - pivot) . normal( phi ) = offset (offset 0 = the radial plane through the axis)
//     F.polar( p ) -> { r, phi, t } of an asset-space point; F.local( p ) = p - pivot (arm-group space)
//     F.rotate( p, deg ) -> p turned about the axis (asset space), F.quat( deg ) the rotation.
//   ARM GROUP convention: each arm is a THREE.Group at position = pivot, identity rotation at
//   angle 0 (the BUILT pose), whose children are built in asset space and moved by -pivot
//   (PartBin.meshes( ..., { offset: pivot } ) does that). The rig only writes group.quaternion.
//
// 1. PARTS (asset-space geometry, merged per key into a PartBin from linear-carriage.js; every key
//    maps to a finish slot through the tags passed to bin.meshes())
//   addPivotHub( { frame, fixed: bin, arm: bin, shaft: [ t0, t1 ], hub: [ t0, t1 ], shaftDiameter = 1.5in,
//     hubDiameter = 0.1, keys } ) -> { shaftStart, shaftEnd, hubStart, hubEnd, radius, bore }
//     fixed bin: the stub shaft (keys.shaft, metal 'turned') and UHMW thrust washers at both hub
//     faces (keys.washer). arm bin: the bearing housing (thick sleeve with turned lips, keys.hub),
//     a grease nipple (keys.hw) and a domed end cap over the outer end (keys.cap). The shaft stops
//     6 mm short of the cap. Coaxial by construction (both from frame.point( 0, 0, t )).
//   addMember( bin, key, points, { width = 2in (along the axis), depth = 3in (in the arm plane),
//     side = frame axis, bend = 0.08, caps: { start, end }, capKey } )
//     rectangular tube swept along a polyline (radiused bends) with optional plastic end caps.
//   addRoundBar( bin, key, points, { radius = 0.016, bend = 0.035, radial = 24, caps: { start, end },
//     capKey } ) round bar / foam-covered handle along a polyline, rounded rubber end caps.
//   addPlateHorn( bin, { base, out, length = 0.24, sleeveDiameter = 0.0485, collar: { diameter, thickness },
//     cap = 0.02, flange, keys } ) -> horn { start, end, diameter: 0.05, sleeveDiameter, length }
//     Olympic loading horn welded to an arm face at `base` (on the arm surface), pointing `out`:
//     flange plate + gussets (keys.flange), chrome sleeve (keys.sleeve), rubber bumper collar whose
//     outer face is `start` (plates load from there, keys.collar) and a rubber tip cap beyond `end`.
//   addStopBumper( bin, { frame, phi, offset, side: 'start' | 'stop', r: [ r0, r1 ], t: [ t0, t1 ],
//     thickness = 0.022, backing = 0.008, keys } ) -> { phi, offset, side, back: { point, normal } }
//     rubber bumper block whose contact face lies EXACTLY on frame.plane( phi, offset ): a 'start'
//     bumper fills the side of decreasing phi (it stops an arm coming down to its start angle), a
//     'stop' bumper the side of increasing phi. The arm's striker face must lie on the plane at the
//     arm angle where it should touch (a member face parallel to a radial line does: give
//     offset = -depth/2 under it or +depth/2 over it). back = centre / outward normal of the steel
//     backing plate (keys.plate), for the asset's bracket.
//   addCounterweight( bin, { frame, phi, r, t: [ t0, t1 ], size: [ along, across ], keys } )
//     stack of flame-cut steel plates bolted to the arm (optional).
//   addStartAdjuster( bin, { frame, r, phis: [deg...], t, thickness = 0.25in, holeDiameter = 0.0125,
//     keys } ) -> { holes: [ Vector3 ] } fixed arc plate with one hole per start position
//     (pair with rig startAngles and addPopPin on the arm).
//   addPopPin( bin, { at, dir, keys } ) spring pop-pin body + pull knob; `at` = where the body sits on
//     a face, `dir` = outward normal of that face (seat posts, start adjusters).
//
// 2. RIG
//   createLeverRig( { arms: [ { name, group, pivot, axis, restAngle = 0, range = 45 | [ a0, a1 ],
//     horns: [ hornRecord ], startAngles, kind = 'arm' } ], independent = true, onChange } ) -> rig
//     Angles in DEGREES, about the arm's axis, from its built pose. range = the angles at the start
//     bumper (a0) and at the stop bumper (a1); a number means [ restAngle, restAngle + range ].
//     u = 0..1 maps linearly onto [ a0, a1 ] (0 = start / rest, 1 = full stroke).
//     rig.setAngle( side, deg ), rig.setU( side, u ): side = arm name or index; clamped to the range.
//       independent: false links all arms (setting one sets all). Returns that arm's state.
//     rig.setAll( u ), rig.setStart( side, i ) (startAngles[ i ] becomes a0), rig.update().
//     rig.state = { [ name ]: { angle, u, contact: 'start' | 'stop' | null, start } }.
//     rig.anchors: plate-horn anchor records, one per horn, IN THE LEG PRESS CONVENTION
//       (leg-press-45 "plate horn anchors"): { name, kind: 'arm', parent: 'arm-<name>',
//       start, end, axis (asset space, updated IN PLACE on every set), diameter: 0.05,
//       sleeveDiameter, length, local: { start, end } (arm-group space) }. Publish them as
//       root.userData.anchors.plateHorns and the groups as anchors[ 'arm-<name>' ].
//     Cost per call: one quaternion and a few vector writes per arm (no allocation).
//   armMounts( host, rig ) -> plate mounts in the shape plate-loading.js loadPlates() takes
//     ({ name, kind, host, follow: arm group, start, end, axis (arm-group space), length, diameter,
//     sleeveDiameter, maxPlate, anchor }), so plates parented to the arm ride it.
//
// 3. SELF-CHECK (node or browser)
//   checkLeverRig( rig, { root, movers: { [ name ]: Mesh[] }, obstacles: Mesh[], samples = 9,
//     tol = 0.0005, probe = 0.02, bumpers: [ { arm (name), at: 'start' | 'stop', armMeshes: Mesh[], bumper: Mesh[] } ],
//     handles: [ { arm, point (arm-group space), radius?, label } ], shafts: [ { arm, start, end } ],
//     ignore( a, b ) } ) -> { ok, lines, worst }
//     - pivot coaxial: two points of each arm's axis stay put over the range (< 1e-6 m) and lie on
//       the fixed shaft line (shafts, asset space)
//     - no interpenetration: every arm vertex vs static triangles and every static vertex near the
//       arm vs the arm's triangles (TriGrid, signed depth), arms sampled independently (other arms at
//       start, mid and full stroke), plus arm vs arm
//     - bumpers touch at both ends: measured gap at u = 0 (start) / 1 (stop) is 0 (|gap| <= tol), and
//       the arm lifts off (gap > 0) just inside the range
//     - handles trace the arc: constant radius from the axis, constant axial position, swept angle
//       = range
//     - horn anchors follow the arm (start / end = group transform of local, < 1e-9 m)
//     - independence: moving one arm leaves every other arm's matrix untouched
// ---------------------------------------------------------------------------------------
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { createSweptTubeGeometry, bentPath } from './swept-tube.js';
import { PartBin, cylY, ringY, boxAt, meshPoints, signedDepth, gapBetween } from './linear-carriage.js';
import { TriGrid } from './cable-system.js';

export { PartBin };

const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const D2R = Math.PI / 180;
const I = G.INCH;

/** Matrix that stands a +Y-built part at p with +Y along `axis` (+X towards `side` if given). */
export function alongAxis( p, axis, side ) {

	const y = axis.clone().normalize();
	const ref = side ? side.clone() : ( Math.abs( y.x ) > 0.9 ? V( 0, 1, 0 ) : V( 1, 0, 0 ) );
	const x = ref.addScaledVector( y, - ref.dot( y ) ).normalize();
	const z = new THREE.Vector3().crossVectors( x, y );
	return new THREE.Matrix4().makeBasis( x, y, z ).setPosition( p );

}

// =========================================================================================
// 0. lever frame
// =========================================================================================

export function leverFrame( o ) {

	const pivot = o.pivot.clone();
	const axis = o.axis.clone().normalize();
	const ref = ( o.ref ?? V( 0, 0, 1 ) ).clone();
	ref.addScaledVector( axis, - ref.dot( axis ) ).normalize();
	const up = new THREE.Vector3().crossVectors( axis, ref );
	const out = ( o.out ?? axis ).clone().normalize();
	const F = {
		pivot, axis, ref, up, out,
		dir: ( phi, t = V() ) => t.copy( ref ).multiplyScalar( Math.cos( phi * D2R ) ).addScaledVector( up, Math.sin( phi * D2R ) ),
		normal: ( phi, t = V() ) => F.dir( phi + 90, t ),
		point: ( r, phi, tt = 0, t = V() ) => F.dir( phi, t ).multiplyScalar( r ).add( pivot ).addScaledVector( out, tt ),
		plane: ( phi, offset = 0 ) => {

			const n = F.normal( phi );
			return { point: pivot.clone().addScaledVector( n, offset ), normal: n };

		},
		polar: ( p ) => {

			const d = p.clone().sub( pivot );
			const t = d.dot( out );
			const a = d.dot( ref ), b = d.dot( up );
			return { r: Math.hypot( a, b ), phi: Math.atan2( b, a ) / D2R, t };

		},
		local: ( p ) => p.clone().sub( pivot ),
		quat: ( deg, q = new THREE.Quaternion() ) => q.setFromAxisAngle( axis, deg * D2R ),
		rotate: ( p, deg ) => p.clone().sub( pivot ).applyQuaternion( F.quat( deg ) ).add( pivot ),
	};
	return F;

}

/** One finish-tagged mesh per key, moved by -offset (arm groups sit on the pivot). */
export function binMeshes( bin, prefix, tags, offset ) {

	const ms = bin.meshes( prefix, tags );
	if ( offset ) for ( const m of ms ) {

		m.geometry.translate( - offset.x, - offset.y, - offset.z );
		m.geometry.computeBoundingBox();
		m.geometry.computeBoundingSphere();

	}

	return ms;

}

// =========================================================================================
// 1. parts
// =========================================================================================

export function addPivotHub( o ) {

	const F = o.frame;
	const k = { shaft: 'shaft', washer: 'uhmw', hub: 'hub', cap: 'cap', hw: 'hw', ...( o.keys ?? {} ) };
	const sd = o.shaftDiameter ?? 1.5 * I, hd = o.hubDiameter ?? 0.1;
	const [ s0, s1 ] = o.shaft, [ h0, h1 ] = o.hub;
	const bore = sd / 2 + 0.0004;
	const P = ( t ) => F.point( 0, 0, t );
	const dir = F.out.clone();
	// fixed: stub shaft (stops 6 mm short of the hub's outer end) + thrust washers
	const sEnd = Math.min( s1, h1 - 0.006 );
	o.fixed.add( k.shaft, cylY( sd / 2, sEnd - s0, { chamfer: 0.0015, seg: 36 } ), alongAxis( P( s0 ), dir, F.ref ) );
	const wt = 0.004;
	o.fixed.add( k.washer, ringY( hd * 0.42, bore + 0.0002, wt, { seg: 36 } ), alongAxis( P( h0 - wt - 0.0003 ), dir, F.ref ) );
	// arm: bearing housing (turned lips), grease nipple, domed end cap
	const R = hd / 2, L = h1 - h0;
	const prof = [
		[ bore, 0 ], [ R - 0.003, 0 ], [ R - 0.0015, 0.0015 ], [ R - 0.0015, 0.008 ], [ R, 0.0095 ],
		[ R, L - 0.0095 ], [ R - 0.0015, L - 0.008 ], [ R - 0.0015, L - 0.0015 ], [ R - 0.003, L ], [ bore, L ],
	];
	o.arm.add( k.hub, G.revolveProfile( prof, { segments: 48, closed: true, creaseAngle: 35 } ), alongAxis( P( h0 ), dir, F.ref ) );
	const capR = R - 0.004;
	const capProf = [ [ 0.0001, 0.011 ], [ capR * 0.55, 0.0098 ], [ capR * 0.85, 0.0068 ], [ capR, 0.0025 ], [ capR, 0 ], [ 0.0001, 0 ] ];
	o.arm.add( k.cap, G.revolveProfile( capProf.slice().reverse(), { segments: 40, closed: true, creaseAngle: 50 } ), alongAxis( P( h1 ), dir, F.ref ) );
	const nip = G.mergeAll( [
		G.createHexBoltHeadGeometry( { acrossFlats: 0.008, height: 0.004 } ),
		G.revolveProfile( [ [ 0.0001, 0.004 ], [ 0.0024, 0.004 ], [ 0.0024, 0.008 ], [ 0.003, 0.0095 ], [ 0.002, 0.0115 ], [ 0.0001, 0.0118 ] ], { segments: 12 } ),
	], 'nipple' );
	o.arm.add( k.hw, nip, alongAxis( F.point( R - 0.0005, o.nipplePhi ?? 90, ( h0 + h1 ) / 2 ), F.dir( o.nipplePhi ?? 90 ) ) );
	return { shaftStart: P( s0 ), shaftEnd: P( sEnd ), hubStart: P( h0 ), hubEnd: P( h1 ), radius: R, bore, shaftRadius: sd / 2 };

}

export function addMember( bin, key, points, o = {} ) {

	const w = o.width ?? 2 * I, d = o.depth ?? 3 * I;
	const side = ( o.side ?? V( 1, 0, 0 ) ).clone().normalize();
	const pts = points.length > 2 && ( o.bend ?? 0.08 ) > 0 ? bentPath( points, o.bend ?? 0.08, o.bendSegments ?? 10 ) : points;
	bin.add( key, createSweptTubeGeometry( { points: pts, width: w, depth: d, side, radius: o.radius ?? 2 * G.GAUGE[ 11 ], cutStart: o.cutStart, cutEnd: o.cutEnd } ) );
	const caps = o.caps ?? {};
	for ( const [ end, on ] of Object.entries( caps ) ) {

		if ( ! on ) continue;
		const a = end === 'start' ? pts[ 0 ] : pts[ pts.length - 1 ];
		const b = end === 'start' ? pts[ 1 ] : pts[ pts.length - 2 ];
		const ax = a.clone().sub( b ).normalize();
		bin.add( o.capKey ?? 'cap', G.createEndCapGeometry( { width: w, depth: d, wall: G.GAUGE[ 11 ], radius: 2 * G.GAUGE[ 11 ] } ), alongAxis( a, ax, side ) );

	}

	return pts;

}

/** Round tube along a polyline (parallel-transport frames), open ends. */
export function roundTubeGeometry( points, radius, radial = 24 ) {

	const N = points.length, K = radial;
	const pos = [], nor = [], uv = [], idx = [];
	let n0 = null, along = 0;
	for ( let i = 0; i < N; i ++ ) {

		const t = points[ Math.min( N - 1, i + 1 ) ].clone().sub( points[ Math.max( 0, i - 1 ) ] ).normalize();
		if ( ! n0 ) {

			const ref = Math.abs( t.y ) < 0.9 ? V( 0, 1, 0 ) : V( 1, 0, 0 );
			n0 = ref.addScaledVector( t, - ref.dot( t ) ).normalize();

		} else n0.addScaledVector( t, - n0.dot( t ) ).normalize();

		const b = new THREE.Vector3().crossVectors( t, n0 );
		if ( i ) along += points[ i ].distanceTo( points[ i - 1 ] );
		for ( let k = 0; k <= K; k ++ ) {

			const a = ( k / K ) * Math.PI * 2;
			const nn = n0.clone().multiplyScalar( Math.cos( a ) ).addScaledVector( b, Math.sin( a ) );
			const p = points[ i ].clone().addScaledVector( nn, radius );
			pos.push( p.x, p.y, p.z );
			nor.push( nn.x, nn.y, nn.z );
			uv.push( ( k / K ) * Math.PI * 2 * radius, along );

		}

	}

	for ( let i = 0; i < N - 1; i ++ ) for ( let k = 0; k < K; k ++ ) {

		const a = i * ( K + 1 ) + k, b2 = a + 1, c = a + K + 1, d = c + 1;
		idx.push( a, b2, c, b2, d, c ); // outward: agrees with the normals, or the near side is culled

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	return g;

}

export function addRoundBar( bin, key, points, o = {} ) {

	const r = o.radius ?? 0.016;
	const pts = points.length > 2 && ( o.bend ?? 0.035 ) > 0 ? bentPath( points, o.bend ?? 0.035, o.bendSegments ?? 10 ) : points;
	bin.add( key, roundTubeGeometry( pts, r, o.radial ?? 24 ) );
	const caps = o.caps ?? { start: true, end: true };
	for ( const [ end, on ] of Object.entries( caps ) ) {

		if ( ! on ) continue;
		const a = end === 'start' ? pts[ 0 ] : pts[ pts.length - 1 ];
		const b = end === 'start' ? pts[ 1 ] : pts[ pts.length - 2 ];
		const ax = a.clone().sub( b ).normalize();
		const rc = r + 0.0012;
		const prof = [ [ 0.0001, 0.012 ], [ rc * 0.6, 0.0108 ], [ rc * 0.92, 0.0065 ], [ rc, 0.002 ], [ rc, - 0.006 ], [ r - 0.001, - 0.006 ], [ 0.0001, - 0.006 ] ];
		bin.add( o.capKey ?? 'tip', G.revolveProfile( prof.slice().reverse(), { segments: o.radial ?? 24, closed: true, creaseAngle: 50 } ), alongAxis( a, ax ) );

	}

	return pts;

}

export function addPlateHorn( bin, o ) {

	const k = { sleeve: 'sleeve', collar: 'collar', tip: 'tip', flange: 'flange', ...( o.keys ?? {} ) };
	const out = o.out.clone().normalize();
	const base = o.base.clone();
	const sd = o.sleeveDiameter ?? 0.0485;
	const col = { diameter: 0.105, thickness: 0.012, ...( o.collar ?? {} ) };
	const fl = { size: 0.085, thickness: 0.375 * I, ...( o.flange ?? {} ) };
	const L = o.length ?? 0.24, capL = o.cap ?? 0.02;
	const side = o.side ?? null;
	// flange plate on the arm face, collar on the flange, sleeve from the arm face to the end
	bin.add( k.flange, G.createChamferedCylinderGeometry( { radius: fl.size / 2, length: fl.thickness, chamfer: 0.0015, center: false, segments: 40 } ), alongAxis( base, out, side ) );
	const c0 = fl.thickness;
	const cProf = [ [ sd / 2 + 0.0002, 0 ], [ col.diameter / 2 - 0.002, 0 ], [ col.diameter / 2, 0.002 ], [ col.diameter / 2, col.thickness - 0.003 ], [ col.diameter / 2 - 0.003, col.thickness ], [ sd / 2 + 0.0002, col.thickness ] ];
	bin.add( k.collar, G.revolveProfile( cProf, { segments: 48, closed: true, creaseAngle: 40 } ), alongAxis( base.clone().addScaledVector( out, c0 ), out, side ) );
	const s0 = c0 + col.thickness; // collar face = plates start
	const sEnd = s0 + L;
	bin.add( k.sleeve, cylY( sd / 2, sEnd + 0.004, { chamfer: 0.0012, seg: 40 } ), alongAxis( base.clone(), out, side ) );
	const tr = sd / 2 + 0.0015;
	const tProf = [ [ sd / 2 - 0.001, 0 ], [ tr, 0 ], [ tr, capL * 0.35 ], [ tr * 0.9, capL * 0.72 ], [ tr * 0.55, capL * 0.96 ], [ 0.0001, capL ], [ 0.0001, 0.004 ], [ sd / 2 - 0.001, 0.004 ] ];
	bin.add( k.tip, G.revolveProfile( tProf, { segments: 40, closed: true, creaseAngle: 45 } ), alongAxis( base.clone().addScaledVector( out, sEnd ), out, side ) );
	return {
		start: base.clone().addScaledVector( out, s0 ), end: base.clone().addScaledVector( out, sEnd ),
		diameter: 0.05, sleeveDiameter: sd, length: L, tip: base.clone().addScaledVector( out, sEnd + capL ),
	};

}

export function addStopBumper( bin, o ) {

	const F = o.frame;
	const k = { bumper: 'bumper', plate: 'plate', hw: 'hw', ...( o.keys ?? {} ) };
	const sgn = o.side === 'stop' ? 1 : - 1; // bumper body lies towards sgn * normal from the face
	const th = o.thickness ?? 0.022, bk = o.backing ?? 0.008;
	const [ r0, r1 ] = o.r, [ t0, t1 ] = o.t;
	const n = F.normal( o.phi ), d = F.dir( o.phi );
	const face = F.pivot.clone().addScaledVector( n, o.offset );
	const at = ( r, t, h ) => face.clone().addScaledVector( d, r ).addScaledVector( F.out, t ).addScaledVector( n, sgn * h );
	const basis = ( c ) => new THREE.Matrix4().makeBasis( d.clone(), n.clone(), new THREE.Vector3().crossVectors( d, n ) ).setPosition( c );
	const lr = r1 - r0, lt = Math.abs( t1 - t0 ), rc = ( r0 + r1 ) / 2, tc = ( t0 + t1 ) / 2;
	// rubber block: centred on the face plane + th/2 into the bumper side (box: x = radial, y = normal, z = across)
	const g = G.createBevelBoxGeometry( { width: lr, height: th, depth: lt, radius: Math.min( 0.004, th / 3 ) } );
	bin.add( k.bumper, g, basis( at( rc, tc, th / 2 ) ) );
	const gb = G.createBevelBoxGeometry( { width: lr + 0.016, height: bk, depth: lt + 0.012, radius: 0.0012 } );
	bin.add( k.plate, gb, basis( at( rc, tc, th + bk / 2 ) ) );
	// two countersunk bolts through the bumper (heads sunk 3 mm below the contact face)
	const head = G.createHexBoltHeadGeometry( { acrossFlats: 0.375 * I, height: 0.15 * I } );
	for ( const s of [ - 1, 1 ] ) {

		const p = at( rc + s * lr * 0.28, tc, th + bk );
		bin.add( k.hw, head.clone(), alongAxis( p, n.clone().multiplyScalar( sgn ) ) );

	}

	head.dispose();
	const backN = n.clone().multiplyScalar( sgn );
	return { phi: o.phi, offset: o.offset, side: o.side ?? 'start', back: { point: at( rc, tc, th + bk ), normal: backN }, centre: at( rc, tc, th / 2 ) };

}

export function addCounterweight( bin, o ) {

	const F = o.frame;
	const k = { weight: 'weight', hw: 'hw', ...( o.keys ?? {} ) };
	const [ a, b ] = o.size ?? [ 0.16, 0.12 ];
	const [ t0, t1 ] = o.t;
	const n = Math.max( 1, o.plates ?? 3 ), pt = ( t1 - t0 ) / n;
	const d = F.dir( o.phi ), nr = F.normal( o.phi );
	for ( let i = 0; i < n; i ++ ) {

		const c = F.point( o.r, o.phi, t0 + pt * ( i + 0.5 ) );
		bin.add( k.weight, G.createBevelBoxGeometry( { width: a, height: b, depth: pt - 0.0008, radius: 0.002 } ), new THREE.Matrix4().makeBasis( d, nr, new THREE.Vector3().crossVectors( d, nr ) ).setPosition( c ) );

	}

	const head = G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.3125 * I } );
	const outer = Math.max( t0, t1 ), dirT = Math.sign( t1 - t0 ) || 1;
	for ( const s of [ - 1, 1 ] ) bin.add( k.hw, head.clone(), alongAxis( F.point( o.r + s * a * 0.3, o.phi, outer ), F.out.clone().multiplyScalar( dirT ) ) );
	head.dispose();

}

export function addStartAdjuster( bin, o ) {

	const F = o.frame;
	const k = { plate: 'plate', ...( o.keys ?? {} ) };
	const th = o.thickness ?? 0.25 * I, hr = ( o.holeDiameter ?? 0.0125 ) / 2;
	const lo = Math.min( ...o.phis ) - 8, hi = Math.max( ...o.phis ) + 8;
	const R0 = o.r - 0.03, R1 = o.r + 0.03;
	const shape = new THREE.Shape();
	const n = 24;
	for ( let i = 0; i <= n; i ++ ) {

		const a = ( lo + ( ( hi - lo ) * i ) / n ) * D2R;
		const p = [ R1 * Math.cos( a ), R1 * Math.sin( a ) ];
		i ? shape.lineTo( ...p ) : shape.moveTo( ...p );

	}

	for ( let i = n; i >= 0; i -- ) {

		const a = ( lo + ( ( hi - lo ) * i ) / n ) * D2R;
		shape.lineTo( R0 * Math.cos( a ), R0 * Math.sin( a ) );

	}

	shape.closePath();
	for ( const p of o.phis ) shape.holes.push( G.circlePath( hr, o.r * Math.cos( p * D2R ), o.r * Math.sin( p * D2R ) ) );
	const g = G.createPlateGeometry( shape, { thickness: th, bevel: 0.0006, bevelSegments: 2, curveSegments: 16 } );
	// plate (x = ref, y = up) extruded along `out`, centred on t
	const zAxis = new THREE.Vector3().crossVectors( F.ref, F.up );
	const m = new THREE.Matrix4().makeBasis( F.ref, F.up, zAxis ).setPosition( F.point( 0, 0, o.t ) );
	bin.add( k.plate, g, m );
	return { holes: o.phis.map( ( p ) => F.point( o.r, p, o.t ) ) };

}

export function addPopPin( bin, o ) {

	const k = { body: 'hw', knob: 'knob', ...( o.keys ?? {} ) };
	const dir = o.dir.clone().normalize();
	const body = G.revolveProfile( [ [ 0.0001, 0 ], [ 0.0105, 0 ], [ 0.0105, 0.004 ], [ 0.0085, 0.0045 ], [ 0.0085, 0.026 ], [ 0.0035, 0.027 ], [ 0.0035, 0.034 ], [ 0.0001, 0.034 ] ], { segments: 24, creaseAngle: 40 } );
	bin.add( k.body, body, alongAxis( o.at, dir ) );
	const nut = G.createHexNutGeometry( { acrossFlats: 0.75 * I, height: 0.25 * I, boreRadius: 0.0086 } );
	bin.add( k.body, nut, alongAxis( o.at.clone().addScaledVector( dir, 0.004 ), dir ) );
	const knob = G.revolveProfile( [ [ 0.0001, 0 ], [ 0.007, 0 ], [ 0.0085, 0.006 ], [ 0.0145, 0.012 ], [ 0.0155, 0.02 ], [ 0.013, 0.028 ], [ 0.007, 0.032 ], [ 0.0001, 0.033 ] ], { segments: 28, creaseAngle: 50 } );
	bin.add( k.knob, knob, alongAxis( o.at.clone().addScaledVector( dir, 0.034 ), dir ) );

}

// =========================================================================================
// 2. rig
// =========================================================================================

export function createLeverRig( o ) {

	const independent = o.independent !== false;
	const arms = o.arms.map( ( a, i ) => {

		const axis = a.axis.clone().normalize();
		const rest = a.restAngle ?? 0;
		const range = Array.isArray( a.range ) ? [ ...a.range ] : [ rest, rest + ( a.range ?? 45 ) ];
		const parent = `arm-${a.name}`;
		const horns = ( a.horns ?? [] ).map( ( h ) => {

			const local = { start: h.start.clone().sub( a.pivot ), end: h.end.clone().sub( a.pivot ) };
			return {
				name: h.name, kind: a.kind ?? 'arm', parent, start: h.start.clone(), end: h.end.clone(),
				axis: h.end.clone().sub( h.start ).normalize(), diameter: h.diameter ?? 0.05,
				sleeveDiameter: h.sleeveDiameter ?? h.diameter ?? 0.05, length: h.start.distanceTo( h.end ), local,
				...( h.extra ?? {} ),
			};

		} );
		return {
			name: a.name ?? String( i ), index: i, group: a.group, pivot: a.pivot.clone(), axis, rest, range,
			a0: range[ 0 ], startAngles: a.startAngles ? [ ...a.startAngles ] : null, startIndex: 0,
			horns, parent, angle: range[ 0 ], q: new THREE.Quaternion(),
		};

	} );

	const state = {};
	const find = ( side ) => {

		const a = typeof side === 'number' ? arms[ side ] : arms.find( ( x ) => x.name === side );
		if ( ! a ) throw new Error( `lever rig: no arm "${side}" (have ${arms.map( ( x ) => x.name ).join( ', ' )})` );
		return a;

	};

	const eps = 1e-9;
	function apply( arm, deg ) {

		const lo = arm.a0, hi = arm.range[ 1 ];
		const a = Math.min( Math.max( Number.isFinite( deg ) ? deg : lo, Math.min( lo, hi ) ), Math.max( lo, hi ) );
		arm.angle = a;
		arm.q.setFromAxisAngle( arm.axis, a * D2R );
		arm.group.quaternion.copy( arm.q );
		for ( const h of arm.horns ) {

			h.start.copy( h.local.start ).applyQuaternion( arm.q ).add( arm.pivot );
			h.end.copy( h.local.end ).applyQuaternion( arm.q ).add( arm.pivot );
			h.axis.copy( h.end ).sub( h.start ).normalize();

		}

		const span = arm.range[ 1 ] - arm.a0;
		const s = state[ arm.name ] ??= {};
		s.angle = a;
		s.u = span === 0 ? 0 : ( a - arm.a0 ) / span;
		s.contact = Math.abs( a - arm.a0 ) <= eps ? 'start' : Math.abs( a - arm.range[ 1 ] ) <= eps ? 'stop' : null;
		s.start = arm.startIndex;
		s.startAngle = arm.a0;
		return s;

	}

	const targets = ( side ) => ( independent ? [ find( side ) ] : arms );
	const rig = {
		arms, state, independent,
		anchors: arms.flatMap( ( a ) => a.horns ),
		uAt: ( side, u ) => {

			const a = find( side );
			return a.a0 + ( a.range[ 1 ] - a.a0 ) * u;

		},
		setAngle( side, deg ) {

			let s;
			for ( const a of targets( side ) ) s = apply( a, deg );
			if ( o.onChange ) o.onChange( state );
			return independent ? s : state[ find( side ).name ];

		},
		setU( side, u ) {

			const uu = THREE.MathUtils.clamp( Number( u ) || 0, 0, 1 );
			let s;
			for ( const a of targets( side ) ) s = apply( a, a.a0 + ( a.range[ 1 ] - a.a0 ) * uu );
			if ( o.onChange ) o.onChange( state );
			return independent ? s : state[ find( side ).name ];

		},
		setAll( u ) {

			for ( const a of arms ) rig.setU( a.name, u );
			return state;

		},
		setStart( side, i ) {

			for ( const a of targets( side ) ) {

				if ( ! a.startAngles ) continue;
				const j = THREE.MathUtils.clamp( Math.round( i ), 0, a.startAngles.length - 1 );
				const u = state[ a.name ]?.u ?? 0;
				a.startIndex = j;
				a.a0 = a.startAngles[ j ];
				apply( a, a.a0 + ( a.range[ 1 ] - a.a0 ) * u );

			}

			return state;

		},
		update() {

			for ( const a of arms ) apply( a, a.angle );
			return state;

		},
	};
	for ( const a of arms ) apply( a, a.a0 );
	return rig;

}

export function armMounts( host, rig ) {

	return rig.arms.flatMap( ( a ) => a.horns.map( ( h ) => ( {
		name: h.name, kind: h.kind, host, follow: a.group, start: h.local.start.clone(), end: h.local.end.clone(),
		axis: h.local.end.clone().sub( h.local.start ).normalize(), length: h.length, diameter: h.diameter,
		sleeveDiameter: h.sleeveDiameter, maxPlate: h.maxPlate ?? null, anchor: h, live: null,
	} ) ) );

}

// =========================================================================================
// 3. self-check
// =========================================================================================

export function checkLeverRig( rig, o = {} ) {

	const lines = [];
	let ok = true;
	const say = ( c, msg ) => {

		lines.push( `  ${c ? 'ok  ' : 'FAIL'} ${msg}` );
		if ( ! c ) ok = false;

	};

	const samples = o.samples ?? 9, tol = o.tol ?? 0.0005, probe = o.probe ?? 0.02;
	let top = o.root ?? rig.arms[ 0 ].group.parent;
	while ( top.parent ) top = top.parent;
	const sync = () => top.updateMatrixWorld( true );
	const save = rig.arms.map( ( a ) => a.angle );
	const restore = () => {

		rig.arms.forEach( ( a, i ) => rig.setAngle( a.name, save[ i ] ) );
		sync();

	};

	const us = Array.from( { length: samples }, ( _, i ) => ( samples === 1 ? 0 : i / ( samples - 1 ) ) );
	// every arm at start
	for ( const a of rig.arms ) rig.setU( a.name, 0 );
	sync();

	// ---- pivot coaxial ----------------------------------------------------------------------
	{

		let drift = 0, off = 0;
		for ( const a of rig.arms ) {

			const pA = a.pivot.clone(), pB = a.pivot.clone().add( a.axis );
			const lA = a.group.worldToLocal( a.group.parent.localToWorld( pA.clone() ) ), lB = a.group.worldToLocal( a.group.parent.localToWorld( pB.clone() ) );
			const sh = o.shafts?.find( ( s ) => s.arm === a.name );
			for ( const u of us ) {

				rig.setU( a.name, u );
				sync();
				const wA = a.group.parent.worldToLocal( a.group.localToWorld( lA.clone() ) ), wB = a.group.parent.worldToLocal( a.group.localToWorld( lB.clone() ) );
				drift = Math.max( drift, wA.distanceTo( pA ), wB.distanceTo( pB ) );
				if ( sh ) {

					const d = sh.end.clone().sub( sh.start ).normalize();
					for ( const w of [ wA, wB ] ) {

						const v = w.clone().sub( sh.start );
						off = Math.max( off, v.addScaledVector( d, - v.dot( d ) ).length() );

					}

				}

			}

			rig.setU( a.name, 0 );

		}

		sync();
		say( drift < 1e-6, `pivot axis fixed over the range (drift ${( drift * 1000 ).toFixed( 6 )} mm)` );
		if ( o.shafts?.length ) say( off < 1e-6, `arm hubs coaxial with their fixed shafts (worst ${( off * 1000 ).toFixed( 6 )} mm)` );

	}

	// ---- interpenetration ---------------------------------------------------------------------
	{

		const obstacles = o.obstacles ?? [];
		const staticGrid = obstacles.length ? new TriGrid( obstacles, o.cell ?? 0.03 ) : null;
		const staticPts = obstacles.length ? meshPoints( obstacles ) : [];
		let worst = { depth: - Infinity };
		const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), q = V();
		const keep = ( s, w ) => {

			if ( s.depth > worst.depth ) worst = w;

		};

		for ( const b of rig.arms ) rig.setU( b.name, 0 );
		sync();
		// per arm, in its START pose: local points (group space), a grid of its triangles (world, start
		// pose), the swept envelope (radius from the axis line, axial span) to prefilter static points
		const S = {};
		for ( const a of rig.arms ) {

			const movers = o.movers?.[ a.name ] ?? [];
			if ( ! movers.length ) continue;
			const g0 = a.group.matrixWorld.clone();
			const g0inv = g0.clone().invert();
			const local = meshPoints( movers ).map( ( p ) => ( { p: p.p.applyMatrix4( g0inv ), mesh: p.mesh } ) );
			const ax = a.axis.clone().transformDirection( a.group.parent.matrixWorld ).normalize();
			const c = V().setFromMatrixPosition( g0 );
			let rMax = 0, t0 = Infinity, t1 = - Infinity;
			const world = local.map( ( p ) => p.p.clone().applyMatrix4( g0 ) );
			for ( const w of world ) {

				const d = w.clone().sub( c );
				const t = d.dot( ax );
				t0 = Math.min( t0, t ); t1 = Math.max( t1, t );
				rMax = Math.max( rMax, d.addScaledVector( ax, - t ).length() );

			}

			const inEnv = ( p ) => {

				const d = p.clone().sub( c );
				const t = d.dot( ax );
				return t > t0 - probe && t < t1 + probe && d.addScaledVector( ax, - t ).length() < rMax + probe;

			};

			S[ a.name ] = { a, g0, local, grid: new TriGrid( movers, o.cell ?? 0.03 ), near: staticPts.filter( ( p ) => inEnv( p.p ) ), inEnv };

		}

		const poseInv = ( a ) => {

			sync();
			_m.copy( a.group.matrixWorld );
			return _inv.copy( _m ).invert().premultiply( S[ a.name ].g0 ); // world (now) -> world (start pose)

		};

		let poses = 0;
		for ( const name of Object.keys( S ) ) {

			const { a, local, grid, near } = S[ name ];
			for ( const b of rig.arms ) rig.setU( b.name, 0 );
			for ( const u of us ) {

				rig.setU( a.name, u );
				const inv = poseInv( a );
				poses ++;
				const tag = `${a.name} u=${u.toFixed( 2 )}`;
				if ( ! staticGrid ) continue;
				for ( const pt of local ) {

					q.copy( pt.p ).applyMatrix4( _m );
					const s = signedDepth( staticGrid, q, probe );
					if ( ! s || ( o.ignore && o.ignore( pt.mesh, s.mesh ) ) ) continue;
					keep( s, { depth: s.depth, from: pt.mesh, mesh: s.mesh, at: q.toArray().map( ( v ) => + v.toFixed( 4 ) ), where: tag } );

				}

				for ( const pt of near ) {

					q.copy( pt.p ).applyMatrix4( inv );
					const s = signedDepth( grid, q, probe );
					if ( ! s || ( o.ignore && o.ignore( s.mesh, pt.mesh ) ) ) continue;
					keep( s, { depth: s.depth, from: pt.mesh, mesh: s.mesh, at: pt.p.toArray().map( ( v ) => + v.toFixed( 4 ) ), where: tag } );

				}

			}

		}

		// arm vs arm: every pose pair (other arm at start / mid / full stroke), skipped when the swept
		// envelopes cannot meet
		const names = Object.keys( S );
		let pairPoses = 0;
		for ( const na of names ) for ( const nb of names ) {

			if ( na === nb ) continue;
			const A = S[ na ], Bm = S[ nb ];
			for ( const ou of [ 0, 0.5, 1 ] ) {

				rig.setU( nb, ou );
				sync();
				const mB = Bm.a.group.matrixWorld.clone();
				const wb = Bm.local.map( ( p ) => ( { p: p.p.clone().applyMatrix4( mB ), mesh: p.mesh } ) ).filter( ( p ) => A.inEnv( p.p ) );
				if ( ! wb.length ) continue;
				for ( const u of us ) {

					rig.setU( na, u );
					const inv = poseInv( A.a );
					pairPoses ++;
					for ( const pt of wb ) {

						q.copy( pt.p ).applyMatrix4( inv );
						const s = signedDepth( A.grid, q, probe );
						if ( s ) keep( s, { depth: s.depth, from: pt.mesh, mesh: s.mesh, at: pt.p.toArray().map( ( v ) => + v.toFixed( 4 ) ), where: `${na} u=${u.toFixed( 2 )} vs arm ${nb} u=${ou}` } );

					}

				}

			}

			rig.setU( nb, 0 );

		}

		say( worst.depth <= tol, `no interpenetration: ${poses} arm poses vs the frame, ${pairPoses} arm-vs-arm poses (worst depth ${worst.depth === - Infinity ? 'none in reach' : ( worst.depth * 1000 ).toFixed( 2 ) + ' mm'}${worst.depth > tol ? `: ${worst.from} into ${worst.mesh} at ${JSON.stringify( worst.at )} [${worst.where}]` : ''})` );
		lines.worst = worst;

	}

	// ---- bumpers ------------------------------------------------------------------------------
	for ( const b of o.bumpers ?? [] ) {

		const u = b.at === 'stop' ? 1 : 0;
		for ( const a of rig.arms ) rig.setU( a.name, 0 );
		rig.setU( b.arm, u );
		sync();
		const g = gapBetween( b.armMeshes, b.bumper, 0.01 );
		rig.setU( b.arm, b.at === 'stop' ? 0.97 : 0.03 );
		sync();
		const g2 = gapBetween( b.armMeshes, b.bumper, 0.05 );
		say( Math.abs( g ) <= tol && g2 > tol, `${b.arm} ${b.at} bumper: contact gap ${g === Infinity ? 'none within 10 mm' : ( g * 1000 ).toFixed( 3 ) + ' mm'} at u=${u}, lifts off to ${g2 === Infinity ? '> 50' : ( g2 * 1000 ).toFixed( 1 )} mm at u=${b.at === 'stop' ? 0.97 : 0.03}` );

	}

	// ---- handles trace the arc ------------------------------------------------------------------
	for ( const h of o.handles ?? [] ) {

		const a = rig.arms.find( ( x ) => x.name === h.arm );
		let rMin = Infinity, rMax = - Infinity, tMin = Infinity, tMax = - Infinity;
		const F = leverFrame( { pivot: a.pivot, axis: a.axis, ref: h.ref ?? V( 0, 0, 1 ) } );
		const phis = [];
		for ( const u of us ) {

			rig.setU( a.name, u );
			const p = h.point.clone().applyQuaternion( a.group.quaternion ).add( a.group.position );
			const pl = F.polar( p );
			rMin = Math.min( rMin, pl.r ); rMax = Math.max( rMax, pl.r );
			tMin = Math.min( tMin, pl.t ); tMax = Math.max( tMax, pl.t );
			phis.push( pl.phi );

		}

		const swept = phis[ phis.length - 1 ] - phis[ 0 ];
		const want = a.range[ 1 ] - a.a0;
		const rOk = rMax - rMin < 1e-6 && ( h.radius === undefined || Math.abs( rMax - h.radius ) < 1e-6 );
		say( rOk && tMax - tMin < 1e-6 && Math.abs( swept - want ) < 1e-6, `${h.label ?? h.arm + ' handle'}: arc radius ${( rMax * 1000 ).toFixed( 1 )} mm (spread ${( ( rMax - rMin ) * 1e6 ).toFixed( 3 )} um), axial drift ${( ( tMax - tMin ) * 1e6 ).toFixed( 3 )} um, swept ${swept.toFixed( 4 )} deg (range ${want.toFixed( 4 )})` );
		rig.setU( a.name, 0 );

	}

	// ---- horn anchors follow --------------------------------------------------------------------
	{

		let err = 0, n = 0;
		for ( const a of rig.arms ) {

			for ( const u of us ) {

				rig.setU( a.name, u );
				a.group.updateMatrix();
				for ( const h of a.horns ) {

					const s = h.local.start.clone().applyMatrix4( a.group.matrix ), e = h.local.end.clone().applyMatrix4( a.group.matrix );
					err = Math.max( err, s.distanceTo( h.start ), e.distanceTo( h.end ), Math.abs( h.axis.length() - 1 ) );
					n ++;

				}

			}

			rig.setU( a.name, 0 );

		}

		if ( n ) say( err < 1e-9, `plate-horn anchors follow the arms (${n} checks, worst ${( err * 1000 ).toExponential( 2 )} mm)` );

	}

	// ---- independence -----------------------------------------------------------------------------
	if ( rig.independent && rig.arms.length > 1 ) {

		let stray = 0;
		for ( const a of rig.arms ) {

			for ( const b of rig.arms ) rig.setU( b.name, 0.5 );
			const before = rig.arms.filter( ( b ) => b !== a ).map( ( b ) => b.group.quaternion.clone() );
			rig.setU( a.name, 1 );
			rig.setU( a.name, 0 );
			rig.arms.filter( ( b ) => b !== a ).forEach( ( b, i ) => {

				stray = Math.max( stray, b.group.quaternion.angleTo( before[ i ] ) );

			} );

		}

		say( stray === 0, `arms independent: moving one leaves the others untouched (worst ${( stray / D2R ).toFixed( 6 )} deg)` );

	}

	restore();
	return { ok, lines, worst: lines.worst };

}
