// Shared linear carriage: a carriage (sled) riding round guide shafts on linear bearings, with
// end stops, adjustable stops, catches, a travel rig and a self-check. Built for the 45 degree
// leg press (leg-press-45); also used by the hack squat; it suits a belt squat or seated leg press too. The smith machine
// hand-rolls the same thing (see "Porting the smith machine" below).
//
// ---------------------------------------------------------------------------------------
// 0. FRAMES
//   railFrame( { angle = 45, origin = (0,0,0), rise = -1 } ) -> frame
//     A rail-local frame: X = across the machine, Y = u ALONG the rail (rising at `angle` degrees
//     from the floor; rise -1 = the rail climbs towards -Z / the rear, +1 towards the front),
//     Z = n, the rail normal (X x u). origin = the rail-local origin in the parent (asset) space.
//     frame.u / .n / .x (unit vectors in the parent), .matrix (rail-local -> parent), .quaternion,
//     .point( x, u, n ) -> parent-space point, .toLocal( p ) -> (x, u, n),
//     .group( name ) -> THREE.Group placed on the frame: everything added to it is in rail-local
//     coordinates. Build shafts, mounts, carriages and stops in rail-local coordinates and put
//     them in such a group: the travel is then simply position.y.
//
// 1. PARTS (rail-local geometry, merged per key into a PartBin; every key maps to a finish slot)
//   new PartBin().add( key, geometry, matrix? ) ... .meshes( prefix, tags ) -> THREE.Mesh[]
//     tags[ key ] = [ slot, { seed, family, params } ]: one finish-tagged mesh per key.
//   addGuideShaft( bin, { x, n = 0, u0, u1, diameter, mount, keys } ) -> { x, n, u0, u1, radius, free }
//     round case-hardened shaft along +u from u0 to u1, with an end-support block at each end
//     (mount: { length, width, base: n of the face it sits on, above: block top above the axis,
//     bolts: true }); free = the span between the blocks. keys: { shaft, mount, hw }.
//   addBearingHousing( bin, { x, n = 0, uc, shaftDiameter, outerDiameter, length, seal, saddle,
//     keys } ) -> { uc, low, high, radius }
//     self-aligning linear bearing housing (thick sleeve) centred at uc on the shaft axis, black
//     wiper seals proud of both ends (seal: { length, diameter }), retaining rings, a grease
//     nipple and an optional saddle block from the housing up to n = saddle.top (to weld or bolt
//     to the carriage). low / high = u extent including the seals (the faces that hit the
//     end-stop bumpers). keys: { housing, seal, hw, saddle }.
//   addShaftStop( bin, { x, n = 0, shaftDiameter, face, side: 'lower' | 'upper', bumper,
//     collar, keys } ) -> { face, extent }
//     end stop on the shaft: a rubber bumper ring whose contact face is at u = face (a 'lower'
//     stop catches a carriage coming down, its face looks towards +u) backed by a split shaft
//     collar with its clamp screw. keys: { bumper, hw }.
//   addAdjustableStop( bin, { pivot: [u, n], length, positions: [deg...], post, block, plates,
//     holeRadius, tags, keys } ) -> { arm, angles, contactU( i ), contactN( i ), setPosition( i ) }
//     adjustable bottom stop: a square post standing up from a pivot (axis X) between two pivot
//     plates, a rubber stop block on its tip with a ROUND NOSE facing +u (half-cylinder of radius
//     block.depth / 2 about X), a pin with a knob through the post's tab into an arc of holes in
//     the plates (one hole per position). positions = post tilt angles from the normal, positive
//     towards +u. Contact is exact for every position: the carriage's flat striker face (normal
//     -u) touches the nose at u = pivotU + length * sin( a ) + noseRadius, n = pivotN + length *
//     cos( a ). The static plates go into `bin`; `arm` is a Group (rail-local, origin on the
//     pivot) whose meshes are tagged from `tags`; add it to the rail group.
//
// 2. RIG
//   createCarriageRig( { carriages, axis = (0,1,0), base, ends: { lower, upper }, range: [ uA, uB ],
//     stops: [ { name, u, side: 'lower'|'upper', active } ], catches: { positions: [u...],
//     engaged, name = 'catch' }, onChange } ) -> rig
//     The carriage position u is the carriage origin's coordinate along `axis` (parent space of
//     the carriages; with railFrame groups that is rail-local +Y). Every stop / catch / end is
//     given as the carriage u AT CONTACT, so clamping is exact by construction.
//     rig.setTravel( t ): t in 0..1 maps linearly onto range (range [ top, bottom ] gives t = 0 at
//       the top); the requested u is then clamped:
//         lower bound = max( ends.lower, active 'lower' stops ), upper = min( ends.upper, active
//         'upper' stops ); with the catches engaged the carriage sits on the highest catch at or
//         below the request (or the lowest catch above the lower bound if the request is below
//         all of them): a single catch = "locked at the rest position".
//       Returns rig.state = { t, requested, u, contact, lower, upper, caught, catchU, travel }:
//       contact = null | 'lower-end' | 'upper-end' | <stop name> | catches.name, set whenever the
//       carriage rests on that part (clamped OR exactly on it).
//     rig.setU( u ), rig.setStop( name, { u, active } ), rig.setCatch( engaged ),
//     rig.uAt( t ), rig.tAt( u ), rig.update() (re-applies the last request).
//     Cost per call: a few comparisons and one position write (no allocation, no bounding boxes):
//     safe to call every frame.
//
// 3. SELF-CHECK (node or browser; call root.updateMatrixWorld( true ) first)
//   checkCarriageRig( rig, { bearings, movers, obstacles, configs, samples = 11, tol = 0.0005,
//     probe = 0.02, expect, contacts } ) -> { ok, lines, worstPenetration, onRails }
//     - on the rails: for every config x sample, each bearing { name, housing: Object3D (origin =
//       bearing centre, +Y = bearing axis), halfLength, shaft: { start, end } (the free span,
//       WORLD space) } must be coaxial with its shaft (< 0.05 mm, < 0.01 deg) and inside the span
//     - no interpenetration: every vertex of the moving meshes against the static meshes AND every
//       static vertex inside the swept box against the moving meshes (signed distance to the
//       nearest triangle, TriGrid from cable-system.js); depth > tol fails
//     - stops hold: expect = [ { label, apply?, t, u?, contact } ]: after apply() and setTravel( t )
//       the carriage must be at u (if given) with that contact label
//     - contacts: [ { label, apply?, t, a: Mesh[], b: Mesh[] } ]: the measured gap between the two
//       part sets must be 0 (|gap| <= tol): the stop / catch face really touches
//   Primitives, exported for asset checks of other moving parts (handles, pads, flip stops):
//     meshPoints( meshes ) -> unique world-space vertices; buildGrid( meshes, cell ) -> TriGrid;
//     signedDepth( grid, p, probe ) -> { depth, mesh } (depth > 0 = p is inside a part);
//     penetration( points, grid, { probe, tol } ) -> { depth, at, mesh, count };
//     gapBetween( a, b, probe ) -> smallest unsigned distance between two mesh sets.
//
// Porting the smith machine (not done): its carriage = two bearings on one shaft per side ->
//   railFrame( { angle: 83, rise: -1 } ) per guide rod, addBearingHousing for the 4 bearings,
//   addShaftStop for the top bumper; the gun-rack notches are `catches.positions` (engaged =
//   barRotation 'locked': the rig already picks the highest notch at or below the request, the
//   same rule as smith apply()), the bar stops are a 'lower' stop whose u follows the stop notch
//   (setStop), uMax = ends.upper. setBarHeight( t ) -> rig.setTravel( t ) with range [ uMin, uMax ].
// ---------------------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from '../../geometry/index.js';
import { finishTag } from '../../core/finish.js';
import { TriGrid } from './cable-system.js';

const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const D2R = Math.PI / 180;
const I = G.INCH;

// =========================================================================================
// 0. frames + small geometry helpers
// =========================================================================================

export function railFrame( o = {} ) {

	const angle = o.angle ?? 45, rise = o.rise ?? - 1;
	const origin = ( o.origin ?? V() ).clone();
	const a = angle * D2R;
	const x = V( 1, 0, 0 ), u = V( 0, Math.sin( a ), rise * Math.cos( a ) );
	const n = new THREE.Vector3().crossVectors( x, u ).normalize();
	const rot = new THREE.Matrix4().makeBasis( x, u, n );
	const matrix = rot.clone().setPosition( origin );
	const quaternion = new THREE.Quaternion().setFromRotationMatrix( rot );
	return {
		angle, rise, origin, x, u, n, matrix, quaternion,
		point: ( px, pu, pn, t = V() ) => t.copy( origin ).addScaledVector( x, px ).addScaledVector( u, pu ).addScaledVector( n, pn ),
		dir: ( px, pu, pn, t = V() ) => t.set( 0, 0, 0 ).addScaledVector( x, px ).addScaledVector( u, pu ).addScaledVector( n, pn ),
		toLocal: ( p, t = V() ) => {

			const d = p.clone().sub( origin );
			return t.set( d.dot( x ), d.dot( u ), d.dot( n ) );

		},
		group( name ) {

			const g = new THREE.Group();
			g.name = name;
			g.position.copy( origin );
			g.quaternion.copy( quaternion );
			return g;

		},
	};

}

/** Matrix from an origin and a basis (ax -> local X, ay -> local Y, ax x ay -> local Z). */
export function basisAt( origin, ax, ay ) {

	const x = ax.clone().normalize();
	const y = ay.clone().addScaledVector( x, - ay.dot( x ) ).normalize();
	const z = new THREE.Vector3().crossVectors( x, y );
	return new THREE.Matrix4().makeBasis( x, y, z ).setPosition( origin );

}

/** Matrix that stands a +Y-built part on point p with its +Y along `axis`. */
export function alongAxis( p, axis ) {

	const y = axis.clone().normalize();
	const ref = Math.abs( y.x ) > 0.9 ? V( 0, 1, 0 ) : V( 1, 0, 0 );
	const x = ref.clone().addScaledVector( y, - ref.dot( y ) ).normalize();
	const z = new THREE.Vector3().crossVectors( x, y );
	return new THREE.Matrix4().makeBasis( x, y, z ).setPosition( p );

}

const T = ( x, y, z ) => new THREE.Matrix4().makeTranslation( x, y, z );

function clean( geo ) {

	for ( const k of Object.keys( geo.attributes ) ) if ( ! [ 'position', 'normal', 'uv' ].includes( k ) ) geo.deleteAttribute( k );
	if ( ! geo.attributes.uv ) geo.setAttribute( 'uv', new THREE.Float32BufferAttribute( new Float32Array( geo.attributes.position.count * 2 ), 2 ) );
	if ( ! geo.index ) geo.setIndex( [ ...Array( geo.attributes.position.count ).keys() ] );
	return geo;

}

/** Collects geometries per key and merges them into one finish-tagged mesh per key. */
export class PartBin {

	constructor() {

		this.map = new Map();

	}

	add( key, geo, matrix ) {

		if ( matrix ) geo.applyMatrix4( matrix );
		clean( geo );
		if ( ! this.map.has( key ) ) this.map.set( key, [] );
		this.map.get( key ).push( geo );
		return geo;

	}

	/** tags[ key ] = [ slot, { seed, family, params }, extraUserData? ] */
	meshes( prefix, tags ) {

		const out = [];
		for ( const [ key, list ] of this.map ) {

			if ( ! tags[ key ] ) throw new Error( `PartBin "${prefix}": no finish tag for key "${key}"` );
			const merged = mergeGeometries( list, false );
			list.forEach( ( g ) => g.dispose() );
			merged.computeBoundingBox();
			merged.computeBoundingSphere();
			const mesh = new THREE.Mesh( merged );
			const [ slot, tag, extra ] = tags[ key ];
			finishTag( mesh, slot, tag );
			if ( extra ) Object.assign( mesh.userData, extra );
			mesh.name = `${prefix} (${key})`;
			mesh.castShadow = mesh.receiveShadow = true;
			out.push( mesh );

		}

		this.map.clear();
		return out;

	}

}

/** Solid round bar along +Y from y = 0 (radius r, length L). */
export const cylY = ( r, L, o = {} ) => G.createChamferedCylinderGeometry( { radius: r, length: L, chamfer: o.chamfer ?? Math.min( 0.0008, r * 0.2 ), fillet: o.fillet, center: false, segments: o.seg ?? 32 } );
/** Sleeve along +Y from y = 0. */
export const ringY = ( R, ri, L, o = {} ) => G.createSleeveGeometry( { radius: R, innerRadius: ri, length: L, chamfer: o.chamfer ?? 0.0006, center: false, segments: o.seg ?? 40 } );
/** Axis-aligned rounded box centred on (cx, cy, cz). */
export const boxAt = ( cx, cy, cz, sx, sy, sz, r = 0.0012 ) => G.createBevelBoxGeometry( { width: sx, height: sy, depth: sz, radius: Math.min( r, sx / 3, sy / 3, sz / 3 ) } ).translate( cx, cy, cz );

/** Socket-head cap screw head (with a hex socket) sitting on y = 0, growing along +Y. */
export function capScrewHead( d = 0.375 * I ) {

	const R = d * 0.75, H = d;
	const body = G.revolveProfile( [ [ 0.0001, 0 ], [ R * 0.96, 0 ], [ R, H * 0.08 ], [ R, H * 0.86 ], [ R * 0.9, H ], [ d * 0.45, H ] ], { segments: 24, creaseAngle: 40 } );
	// hex socket: a 6-segment inverted cone/cup (reads as a hex recess)
	const s = d * 0.44;
	const sock = G.revolveProfile( [ [ s, H ], [ s, H * 0.55 ], [ 0.0001, H * 0.4 ] ], { segments: 6, creaseAngle: 20, flip: true } );
	return G.mergeAll( [ body, sock ], 'cap-screw' );

}

// =========================================================================================
// 1. parts
// =========================================================================================

export function addGuideShaft( bin, o ) {

	const r = o.diameter / 2, x = o.x ?? 0, n = o.n ?? 0, u0 = o.u0, u1 = o.u1;
	const k = { shaft: 'shaft', mount: 'mount', hw: 'hw', ...( o.keys ?? {} ) };
	bin.add( k.shaft, cylY( r, u1 - u0, { chamfer: 0.0012, seg: 40 } ), T( x, u0, n ) );
	const m = o.mount;
	let free = [ u0, u1 ];
	if ( m ) {

		const L = m.length, w = m.width, top = n + m.above, base = m.base;
		for ( const end of [ 0, 1 ] ) {

			const ub = end === 0 ? u0 : u1 - L;
			bin.add( k.mount, boxAt( x, ub + L / 2, ( base + top ) / 2, w, L, top - base, 0.0015 ) );
			if ( m.bolts !== false ) {

				// two socket-head bolts down into the rail beside the shaft, one clamp screw on the side
				const head = capScrewHead( 0.3125 * I );
				const up = new THREE.Matrix4().makeRotationX( Math.PI / 2 ); // +Y -> +Z (n)
				for ( const sx of [ - 1, 1 ] ) bin.add( k.hw, head.clone().applyMatrix4( up ).translate( x + sx * ( w / 2 - 0.0085 ), ub + L / 2, top ) );
				bin.add( k.hw, head.clone().rotateZ( - Math.PI / 2 ).translate( x + w / 2, ub + L / 2, n + m.above * 0.55 ) );
				head.dispose();

			}

		}

		free = [ u0 + L, u1 - L ];

	}

	return { x, n, u0, u1, radius: r, free };

}

export function addBearingHousing( bin, o ) {

	const x = o.x ?? 0, n = o.n ?? 0, uc = o.uc;
	const rs = o.shaftDiameter / 2, R = o.outerDiameter / 2, L = o.length;
	const seal = { length: 0.006, diameter: o.outerDiameter * 0.82, ...( o.seal ?? {} ) };
	const k = { housing: 'housing', seal: 'seal', hw: 'hw', saddle: 'saddle', ...( o.keys ?? {} ) };
	const rb = rs + 0.0045; // bore behind the seals (the bearing itself is inside, not modelled)
	// housing body: sleeve with a shallow relief groove ring each end (turned look)
	const prof = [
		[ rb, 0 ], [ R - 0.0012, 0 ], [ R, 0.0012 ], [ R, 0.010 ], [ R - 0.0012, 0.0112 ], [ R - 0.0012, 0.0142 ], [ R, 0.0154 ],
		[ R, L - 0.0154 ], [ R - 0.0012, L - 0.0142 ], [ R - 0.0012, L - 0.0112 ], [ R, L - 0.010 ], [ R, L - 0.0012 ], [ R - 0.0012, L ], [ rb, L ],
	];
	bin.add( k.housing, G.revolveProfile( prof, { segments: 48, closed: true, creaseAngle: 35 } ), T( x, uc - L / 2, n ) );
	// wiper seals proud of each end: lip touches the shaft (0.2 mm clearance in the model)
	const rsl = seal.diameter / 2, sl = seal.length;
	const sealProf = [ [ rs + 0.0002, 0 ], [ rsl - 0.001, 0 ], [ rsl, 0.001 ], [ rsl, sl + 0.002 ], [ rs + 0.003, sl + 0.002 ], [ rs + 0.0002, sl * 0.3 ] ];
	for ( const end of [ 0, 1 ] ) {

		const g = G.revolveProfile( sealProf, { segments: 40, closed: true, creaseAngle: 40 } );
		// built growing +Y from the housing face: the lower seal is flipped to grow -Y
		if ( end === 0 ) g.applyMatrix4( new THREE.Matrix4().makeScale( 1, - 1, 1 ) ), flipIndex( g );
		g.translate( x, end === 0 ? uc - L / 2 + 0.002 : uc + L / 2 - 0.002, n );
		bin.add( k.seal, g );
		// retaining ring round the seal at the housing face
		const rr = ringY( rsl + 0.0028, rsl - 0.0005, 0.0016, { chamfer: 0.0003, seg: 40 } );
		rr.translate( x, end === 0 ? uc - L / 2 - 0.0003 : uc + L / 2 - 0.0013, n );
		bin.add( k.hw, rr );

	}

	// grease nipple on the side (+X face, or -X if o.nippleSide < 0)
	const ns = o.nippleSide ?? 1;
	const nip = G.mergeAll( [
		G.createHexBoltHeadGeometry( { acrossFlats: 0.007, height: 0.004 } ),
		G.revolveProfile( [ [ 0.0001, 0.004 ], [ 0.0022, 0.004 ], [ 0.0022, 0.007 ], [ 0.0028, 0.0085 ], [ 0.0018, 0.0105 ], [ 0.0001, 0.0108 ] ], { segments: 12 } ),
	], 'nipple' );
	nip.rotateZ( - ns * Math.PI / 2 ).translate( x + ns * ( R - 0.0005 ), uc, n );
	bin.add( k.hw, nip );

	if ( o.saddle ) {

		const s = o.saddle;
		const w = s.width ?? R * 1.6, ls = s.length ?? L * 0.78;
		const n0 = n + R * 0.55;
		bin.add( k.saddle, boxAt( x, uc, ( n0 + s.top ) / 2, w, ls, s.top - n0, 0.0015 ) );

	}

	return { uc, low: uc - L / 2 - sl, high: uc + L / 2 + sl, radius: R, length: L };

}

function flipIndex( g ) {

	const idx = g.index.array;
	for ( let i = 0; i < idx.length; i += 3 ) {

		const t = idx[ i + 1 ];
		idx[ i + 1 ] = idx[ i + 2 ];
		idx[ i + 2 ] = t;

	}

	g.index.needsUpdate = true;
	return g;

}

export function addShaftStop( bin, o ) {

	const x = o.x ?? 0, n = o.n ?? 0, rs = o.shaftDiameter / 2;
	const bum = { diameter: 0.06, length: 0.02, ...( o.bumper ?? {} ) };
	const col = { diameter: 0.055, length: 0.02, ...( o.collar ?? {} ) };
	const k = { bumper: 'bumper', hw: 'hw', ...( o.keys ?? {} ) };
	const dir = o.side === 'upper' ? - 1 : 1; // +1: the bumper face looks towards +u
	const Rb = bum.diameter / 2, Lb = bum.length;
	// bumper: rubber ring with a rounded contact edge, contact face flat at `face`
	const bp = [ [ rs + 0.0003, 0 ], [ Rb - 0.001, 0 ], [ Rb, 0.002 ], [ Rb, Lb - 0.004 ], [ Rb - 0.004, Lb ], [ rs + 0.0003, Lb ] ];
	const bg = G.revolveProfile( bp, { segments: 40, closed: true, creaseAngle: 40 } ); // y 0 = back, y Lb = contact face
	if ( dir > 0 ) bg.translate( x, o.face - Lb, n );
	else bg.applyMatrix4( new THREE.Matrix4().makeScale( 1, - 1, 1 ) ), flipIndex( bg ), bg.translate( x, o.face + Lb, n );
	bin.add( k.bumper, bg );
	// split collar behind it + clamp screw
	const Rc = col.diameter / 2, Lc = col.length;
	const cu0 = dir > 0 ? o.face - Lb - Lc : o.face + Lb;
	bin.add( k.hw, ringY( Rc, rs + 0.0001, Lc, { chamfer: 0.0008, seg: 40 } ), T( x, cu0, n ) );
	const head = capScrewHead( 0.25 * I );
	const g = head.clone().applyMatrix4( new THREE.Matrix4().makeRotationX( Math.PI / 2 ) ).translate( x + Rc * 0.45, cu0 + Lc / 2, n + Rc * 0.86 );
	bin.add( k.hw, g );
	head.dispose();
	return { face: o.face, extent: dir > 0 ? [ cu0, o.face ] : [ o.face, cu0 + Lc ] };

}

export function addAdjustableStop( bin, o ) {

	const [ pu, pn ] = o.pivot;
	const L = o.length;
	const angles = o.positions.map( ( d ) => d * D2R );
	const post = { size: 1.5 * I, wall: G.GAUGE[ 11 ], ...( o.post ?? {} ) };
	const blk = { width: 0.05, depth: 2 * I, back: 1 * I, ...( o.block ?? {} ) };
	const r = blk.depth / 2; // nose radius
	const pl = { gap: post.size / 2 + 0.003, t: 0.25 * I, base: pn - 0.03, ...( o.plates ?? {} ) };
	const hr = o.holeRadius ?? 0.06;
	const k = { plate: 'plate', hw: 'hw', ...( o.keys ?? {} ) };
	// --- static pivot plates (both sides of the post), with the arc of position holes --------
	const lo = Math.min( ...angles ), hi = Math.max( ...angles );
	const pts = [];
	const R0 = hr + 0.022;
	for ( let i = 0; i <= 20; i ++ ) {

		const a = lo - 0.25 + ( ( hi - lo + 0.5 ) * i ) / 20;
		pts.push( [ R0 * Math.sin( a ), R0 * Math.cos( a ) ] );

	}

	pts.push( [ R0 * Math.sin( hi + 0.25 ), pl.base - pn ], [ R0 * Math.sin( lo - 0.25 ), pl.base - pn ] );
	const holes = [ [ 0, 0, 0.0066 ], ...angles.map( ( a ) => [ hr * Math.sin( a ), hr * Math.cos( a ), 0.0055 ] ) ];
	for ( const sx of [ - 1, 1 ] ) {

		const shape = new THREE.Shape();
		pts.forEach( ( [ a, b ], i ) => ( i ? shape.lineTo( a, b ) : shape.moveTo( a, b ) ) );
		shape.closePath();
		for ( const [ a, b, rr ] of holes ) shape.holes.push( G.circlePath( rr, a, b ) );
		const g = G.createPlateGeometry( shape, { thickness: pl.t, bevel: 0.0006, bevelSegments: 2, curveSegments: 16 } );
		// shape (a = u, b = n) laid in the u-n plane at x = sx * (gap + t/2)
		g.applyMatrix4( new THREE.Matrix4().makeBasis( V( 0, 1, 0 ), V( 0, 0, 1 ), V( 1, 0, 0 ) ) );
		g.translate( sx * ( pl.gap + pl.t / 2 ), pu, pn );
		bin.add( k.plate, g );

	}

	// pivot bolt through both plates (static): head on +X, nut on -X
	const head = G.createHexBoltHeadGeometry( { acrossFlats: 0.5625 * I, height: 0.235 * I } );
	const nut = G.createHexNutGeometry( { acrossFlats: 0.5625 * I, height: 0.33 * I, boreRadius: 0.0042 } );
	const ox = pl.gap + pl.t;
	bin.add( k.hw, head.clone().rotateZ( - Math.PI / 2 ).translate( ox, pu, pn ) );
	bin.add( k.hw, nut.clone().rotateZ( Math.PI / 2 ).translate( - ox, pu, pn ) );
	bin.add( k.hw, cylY( 0.0042, 0.012, { seg: 12 } ).rotateZ( Math.PI / 2 ).translate( - ox - 0.003, pu, pn ) );
	head.dispose();
	nut.dispose();

	// --- the moving arm (rail-local, origin on the pivot; post along +Z = n when upright) -------
	const armBin = new PartBin();
	const s = post.size;
	const postLen = L - r; // pivot to the block's underside
	// pivot boss (round, through the post) + square post
	armBin.add( 'post', ringY( 0.016, 0.0045, s + 0.004, { seg: 32 } ).rotateZ( Math.PI / 2 ).translate( ( s + 0.004 ) / 2, 0, 0 ) );
	const pg = G.createTubeGeometry( { width: s, depth: s, length: postLen - 0.012, wall: post.wall, capped: true } );
	pg.applyMatrix4( new THREE.Matrix4().makeRotationX( Math.PI / 2 ) ); // +Y -> +Z
	armBin.add( 'post', pg.translate( 0, 0, 0.012 ) );
	// pin tab: a plate just outside the +X pivot plate, joined to the post by a spacer block
	// beyond the plates' outer arc (R0), so nothing of the arm crosses a static plate; the spring
	// pin goes through the tab, the selected hole of both plates and the post; knob outboard.
	const tabX = ox + 0.0035, tabT = 0.006;
	const tab = new THREE.Shape();
	tab.moveTo( - 0.016, hr ); tab.absarc( 0, hr, 0.016, Math.PI, 2 * Math.PI, false ); tab.lineTo( 0.016, R0 + 0.022 ); tab.lineTo( - 0.016, R0 + 0.022 ); tab.closePath();
	tab.holes.push( G.circlePath( 0.0058, 0, hr ) );
	const tg = G.createPlateGeometry( tab, { thickness: tabT, bevel: 0.0006, bevelSegments: 2, curveSegments: 12 } );
	tg.applyMatrix4( new THREE.Matrix4().makeBasis( V( 0, 1, 0 ), V( 0, 0, 1 ), V( 1, 0, 0 ) ) );
	armBin.add( 'post', tg.translate( tabX + tabT / 2, 0, 0 ) );
	armBin.add( 'post', boxAt( ( s / 2 + tabX ) / 2, 0, R0 + 0.013, tabX - s / 2 + 0.001, 0.026, 0.016, 0.001 ) );
	const pinL = tabX + ox + 0.009;
	armBin.add( 'pin', cylY( 0.0049, pinL, { seg: 16, chamfer: 0.0012 } ).rotateZ( Math.PI / 2 ).translate( tabX + tabT, 0, hr ) );
	armBin.add( 'pin', ringY( 0.0085, 0.0049, 0.004, { seg: 20 } ).rotateZ( - Math.PI / 2 ).translate( tabX + tabT, 0, hr ) );
	const knobProf = [ [ 0.0001, 0 ], [ 0.007, 0 ], [ 0.0075, 0.012 ], [ 0.0135, 0.022 ], [ 0.0145, 0.03 ], [ 0.0125, 0.038 ], [ 0.007, 0.0425 ], [ 0.0001, 0.0435 ] ];
	armBin.add( 'knob', G.revolveProfile( knobProf, { segments: 28, creaseAngle: 50 } ).rotateZ( - Math.PI / 2 ).translate( tabX + tabT + 0.004, 0, hr ) );
	// stop block: D-section (flat back at -u, round nose at +u), extruded along X
	const dShape = new THREE.Shape();
	dShape.moveTo( - blk.back, - r );
	dShape.lineTo( 0, - r );
	dShape.absarc( 0, 0, r, - Math.PI / 2, Math.PI / 2, false );
	dShape.lineTo( - blk.back, r );
	dShape.closePath();
	const bg = G.createPlateGeometry( dShape, { thickness: blk.width, bevel: 0.002, bevelSegments: 3, curveSegments: 40 } );
	bg.applyMatrix4( new THREE.Matrix4().makeBasis( V( 0, 1, 0 ), V( 0, 0, 1 ), V( 1, 0, 0 ) ) ); // shape (u, n) -> (Y, Z), extrude X
	armBin.add( 'block', bg.translate( 0, 0, L ) );
	// socket screw holding the block, on its top face
	const cs = capScrewHead( 0.3125 * I );
	armBin.add( 'pin', cs.applyMatrix4( new THREE.Matrix4().makeRotationX( Math.PI / 2 ) ).translate( 0, - blk.back * 0.4, L + r - 0.003 ) );
	const arm = new THREE.Group();
	arm.name = 'adjustable-stop-arm';
	arm.position.set( 0, pu, pn );
	for ( const m of armBin.meshes( 'stop arm', o.tags ) ) arm.add( m );
	const contactU = ( i ) => pu + L * Math.sin( angles[ i ] ) + r;
	const contactN = ( i ) => pn + L * Math.cos( angles[ i ] );
	const setPosition = ( i ) => {

		const j = THREE.MathUtils.clamp( Math.round( i ), 0, angles.length - 1 );
		arm.rotation.set( - angles[ j ], 0, 0 );
		return j;

	};

	setPosition( 0 );
	return { arm, angles, noseRadius: r, contactU, contactN, setPosition, pivot: [ pu, pn ], length: L };

}

// =========================================================================================
// 2. rig
// =========================================================================================

export function createCarriageRig( o ) {

	const carriages = Array.isArray( o.carriages ) ? o.carriages : [ o.carriages ];
	const axis = ( o.axis ?? V( 0, 1, 0 ) ).clone().normalize();
	const bases = carriages.map( ( c, i ) => ( o.base ? ( Array.isArray( o.base ) ? o.base[ i ] : o.base ).clone() : c.position.clone() ) );
	const ends = { lower: - Infinity, upper: Infinity, ...( o.ends ?? {} ) };
	const range = o.range ?? [ ends.lower, ends.upper ];
	const stops = ( o.stops ?? [] ).map( ( s ) => ( { side: 'lower', active: true, ...s } ) );
	const catches = { positions: [], engaged: false, name: 'catch', ...( o.catches ?? {} ) };
	catches.positions = [ ...catches.positions ].sort( ( a, b ) => a - b );
	const eps = o.eps ?? 1e-7;
	let req = range[ 0 ], reqT = 0;
	const state = { t: 0, requested: req, u: req, contact: null, lower: 0, upper: 0, caught: false, catchU: null, travel: 0 };

	function apply( u0 ) {

		let lo = ends.lower, loBy = 'lower-end', hi = ends.upper, hiBy = 'upper-end';
		for ( const s of stops ) {

			if ( ! s.active ) continue;
			if ( s.side === 'lower' && s.u > lo ) { lo = s.u; loBy = s.name; }
			if ( s.side === 'upper' && s.u < hi ) { hi = s.u; hiBy = s.name; }

		}

		let u = Math.min( Math.max( u0, lo ), hi );
		let contact = null, caught = false, catchU = null;
		if ( catches.engaged && catches.positions.length ) {

			let best = null;
			for ( const c of catches.positions ) if ( c >= lo - eps && c <= hi + eps && c <= u0 + eps ) best = c;
			if ( best === null ) for ( const c of catches.positions ) if ( c >= lo - eps && c <= hi + eps ) { best = c; break; }
			if ( best !== null ) { u = best; caught = true; catchU = best; contact = catches.name; }

		}

		if ( ! caught ) {

			if ( u <= lo + eps ) contact = loBy;
			else if ( u >= hi - eps ) contact = hiBy;

		}

		for ( let i = 0; i < carriages.length; i ++ ) carriages[ i ].position.copy( bases[ i ] ).addScaledVector( axis, u );
		state.t = reqT;
		state.requested = u0;
		state.u = u;
		state.contact = contact;
		state.lower = lo;
		state.upper = hi;
		state.caught = caught;
		state.catchU = catchU;
		state.travel = rig.tAt( u );
		if ( o.onChange ) o.onChange( state );
		return state;

	}

	const rig = {
		carriages, axis, bases, ends, range, stops, catches, state,
		uAt: ( t ) => range[ 0 ] + ( range[ 1 ] - range[ 0 ] ) * t,
		tAt: ( u ) => ( range[ 1 ] === range[ 0 ] ? 0 : ( u - range[ 0 ] ) / ( range[ 1 ] - range[ 0 ] ) ),
		setTravel( t ) {

			reqT = THREE.MathUtils.clamp( Number( t ) || 0, 0, 1 );
			req = rig.uAt( reqT );
			return apply( req );

		},
		setU( u ) {

			req = u;
			reqT = rig.tAt( u );
			return apply( u );

		},
		setStop( name, patch = {} ) {

			const s = stops.find( ( x ) => x.name === name );
			if ( ! s ) throw new Error( `carriage rig: no stop "${name}"` );
			Object.assign( s, patch );
			return apply( req );

		},
		setCatch( engaged ) {

			catches.engaged = !! engaged;
			return apply( req );

		},
		update: () => apply( req ),
	};
	return rig;

}

// =========================================================================================
// 3. self-check
// =========================================================================================

const _tri = new THREE.Triangle(), _cp = V(), _nr = V();

/** Unique world-space vertices of a set of meshes (0.05 mm dedupe). */
export function meshPoints( meshes ) {

	const seen = new Set(), out = [];
	const p = V();
	for ( const m of meshes ) {

		const P = m.geometry.attributes.position;
		for ( let i = 0; i < P.count; i ++ ) {

			p.fromBufferAttribute( P, i ).applyMatrix4( m.matrixWorld );
			const key = `${Math.round( p.x * 2e4 )},${Math.round( p.y * 2e4 )},${Math.round( p.z * 2e4 )}`;
			if ( seen.has( key ) ) continue;
			seen.add( key );
			out.push( { p: p.clone(), mesh: m.name } );

		}

	}

	return out;

}

export const buildGrid = ( meshes, cell = 0.03 ) => new TriGrid( meshes, cell );

/** Signed depth of p inside the nearest part of `grid` (> 0 = inside), or null if nothing within probe. */
export function signedDepth( grid, p, probe = 0.02 ) {

	const hit = grid.nearest( p, probe );
	if ( ! hit ) return null;
	const [ a, b, c ] = hit.tri;
	_tri.set( a, b, c );
	_tri.closestPointToPoint( p, _cp );
	_tri.getNormal( _nr );
	const side = _nr.dot( _cp.sub( p ).negate() ); // (p - cp) . n
	return { depth: side < 0 ? hit.d : - hit.d, mesh: hit.mesh, d: hit.d };

}

/** Worst penetration of a point set into the grid's meshes. offset: subtracted from every point first. */
export function penetration( points, grid, o = {} ) {

	const probe = o.probe ?? 0.02, tol = o.tol ?? 0.0005;
	const q = V();
	let worst = { depth: - Infinity, at: null, mesh: null, from: null, count: 0 };
	for ( const pt of points ) {

		q.copy( pt.p );
		if ( o.offset ) q.sub( o.offset );
		const s = signedDepth( grid, q, probe );
		if ( ! s ) continue;
		if ( o.ignore && o.ignore( pt.mesh, s.mesh ) ) continue;
		if ( s.depth > tol ) worst.count ++;
		if ( s.depth > worst.depth ) worst = { ...worst, depth: s.depth, at: q.toArray().map( ( v ) => + v.toFixed( 4 ) ), mesh: s.mesh, from: pt.mesh };

	}

	return worst;

}

/** Smallest unsigned distance between two mesh sets (vertices of each against the other's triangles). */
export function gapBetween( a, b, probe = 0.01 ) {

	let best = Infinity;
	for ( const [ A, B ] of [ [ a, b ], [ b, a ] ] ) {

		const grid = new TriGrid( B, 0.01 );
		for ( const pt of meshPoints( A ) ) {

			const s = signedDepth( grid, pt.p, probe );
			if ( s && - s.depth < best ) best = - s.depth;

		}

	}

	return best;

}

export function checkCarriageRig( rig, o = {} ) {

	const lines = [];
	let ok = true;
	const say = ( c, msg ) => {

		lines.push( `  ${c ? 'ok  ' : 'FAIL'} ${msg}` );
		if ( ! c ) ok = false;

	};

	const samples = o.samples ?? 11, tol = o.tol ?? 0.0005, probe = o.probe ?? 0.02;
	const configs = o.configs?.length ? o.configs : [ { label: 'default', apply: () => {} } ];
	const root = o.root ?? rig.carriages[ 0 ].parent;
	let top = root;
	while ( top.parent ) top = top.parent;
	const sync = () => top.updateMatrixWorld( true );
	const movers = o.movers ?? [];
	const obstacles = o.obstacles ?? [];
	const staticGrid = obstacles.length ? new TriGrid( obstacles, o.cell ?? 0.03 ) : null;
	// movers grid at the current pose; queried with static points shifted back by the carriage motion
	sync();
	const moverGrid = movers.length ? new TriGrid( movers, o.cell ?? 0.03 ) : null;
	const ref = rig.carriages[ 0 ].getWorldPosition( V() );
	const staticPts = obstacles.length ? meshPoints( obstacles ) : [];
	const moverLocal = movers.length ? meshPoints( movers ).map( ( q ) => ( { p: q.p.sub( ref ), mesh: q.mesh } ) ) : [];
	let worst = { depth: - Infinity }, railErr = 0, axisErr = 0, spanErr = - Infinity, worstRail = null;
	const pts = moverLocal.map( ( q ) => ( { p: V(), mesh: q.mesh } ) );
	for ( const cfg of configs ) {

		for ( let i = 0; i < samples; i ++ ) {

			const t = samples === 1 ? 0 : i / ( samples - 1 );
			cfg.apply?.();
			const st = rig.setTravel( t );
			sync();
			const pos = rig.carriages[ 0 ].getWorldPosition( V() );
			// bearings on the rails
			for ( const b of o.bearings ?? [] ) {

				const c = b.housing.getWorldPosition( V() );
				const a = V( 0, 1, 0 ).transformDirection( b.housing.matrixWorld );
				const s = b.shaft.start, e = b.shaft.end;
				const d = e.clone().sub( s );
				const len = d.length();
				d.divideScalar( len );
				const along = c.clone().sub( s ).dot( d );
				const radial = c.clone().sub( s ).addScaledVector( d, - along ).length();
				const ang = Math.acos( THREE.MathUtils.clamp( Math.abs( a.dot( d ) ), - 1, 1 ) ) / D2R;
				const out = Math.max( b.halfLength - along, along + b.halfLength - len );
				if ( radial > railErr ) railErr = radial;
				if ( ang > axisErr ) axisErr = ang;
				if ( out > spanErr ) { spanErr = out; worstRail = `${b.name} @ ${cfg.label} t=${t.toFixed( 2 )} u=${st.u.toFixed( 4 )}`; }

			}

			// interpenetration
			if ( staticGrid ) {

				for ( let k = 0; k < pts.length; k ++ ) pts[ k ].p.copy( moverLocal[ k ].p ).add( pos );
				const w = penetration( pts, staticGrid, { probe, tol, ignore: o.ignore } );
				if ( w.depth > worst.depth ) worst = { ...w, where: `${cfg.label} t=${t.toFixed( 2 )}`, dir: 'moving->static' };

			}

			if ( moverGrid ) {

				const shift = pos.clone().sub( ref );
				const near = staticPts.filter( ( q ) => moverGridBoxHas( moverGrid, q.p, shift, probe ) );
				const w = penetration( near, moverGrid, { probe, tol, offset: shift, ignore: o.ignore ? ( a, b ) => o.ignore( b, a ) : null } );
				if ( w.depth > worst.depth ) worst = { ...w, where: `${cfg.label} t=${t.toFixed( 2 )}`, dir: 'static->moving' };

			}

		}

	}

	if ( o.bearings?.length ) {

		say( railErr < 5e-5 && axisErr < 0.01, `bearings coaxial with their shafts over the travel (radial ${( railErr * 1000 ).toFixed( 4 )} mm, axis ${axisErr.toFixed( 4 )} deg)` );
		say( spanErr <= 1e-6, `bearings stay on the free shaft span (worst margin ${( - spanErr * 1000 ).toFixed( 1 )} mm${worstRail ? `, ${worstRail}` : ''})` );

	}

	if ( staticGrid || moverGrid ) say( worst.depth <= tol, `no interpenetration over ${configs.length} configs x ${samples} samples (worst depth ${worst.depth === - Infinity ? 'none in reach' : ( worst.depth * 1000 ).toFixed( 2 ) + ' mm'}${worst.depth > tol ? ` ${worst.from} into ${worst.mesh} at ${JSON.stringify( worst.at )} [${worst.where}, ${worst.dir}]` : ''})` );

	for ( const e of o.expect ?? [] ) {

		e.apply?.();
		const st = rig.setTravel( e.t );
		const uOk = e.u === undefined || Math.abs( st.u - e.u ) < 1e-6;
		say( uOk && st.contact === e.contact, `${e.label}: u ${st.u.toFixed( 4 )}${e.u !== undefined ? ` (want ${e.u.toFixed( 4 )})` : ''}, contact ${st.contact} (want ${e.contact})` );

	}

	for ( const c of o.contacts ?? [] ) {

		c.apply?.();
		rig.setTravel( c.t );
		sync();
		const g = gapBetween( c.a, c.b, 0.01 );
		say( Math.abs( g ) <= tol, `${c.label}: contact gap ${g === Infinity ? 'none within 10 mm' : ( g * 1000 ).toFixed( 3 ) + ' mm'}` );

	}

	return { ok, lines, worstPenetration: worst, railError: railErr, axisErrorDeg: axisErr };

}

function moverGridBoxHas( grid, p, shift, r ) {

	const cs = grid.cell;
	const x = p.x - shift.x, y = p.y - shift.y, z = p.z - shift.z;
	const lo = [ x - r, y - r, z - r ].map( ( v ) => Math.floor( v / cs ) ), hi = [ x + r, y + r, z + r ].map( ( v ) => Math.floor( v / cs ) );
	for ( let a = lo[ 0 ]; a <= hi[ 0 ]; a ++ ) for ( let b = lo[ 1 ]; b <= hi[ 1 ]; b ++ ) for ( let c = lo[ 2 ]; c <= hi[ 2 ]; c ++ ) if ( grid.map.has( `${a},${b},${c}` ) ) return true;
	return false;

}
