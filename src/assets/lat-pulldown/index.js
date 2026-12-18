// Selectorized lat pulldown, in the style of a commercial selectorized lat pulldown.
//
// Frame (platinum powder coat, 2"x4" 11 ga): base rail on the floor running into a front seat
// loop (swoops up at the front and returns under the seat to the front post); front post;
// rear post bent (radiused) into the top beam, an open-bottom channel from the bend to the beam
// tip so the cable runs inside it; header box between the posts that carries the tower pulley;
// rear A-frame arch on a floor crossbar; rod top crossbar with polymer rod blocks.
//
// Cable route (1:1, one cable, two pulleys; shared solver in ../_shared/cable-system.js):
//   bar swivel / stop ball -> up -> P1 (6 in, under the beam tip, wraps 90 deg over its front-top)
//   -> rearward inside the beam channel -> P2 (4.5 in, in the header, wraps 90 deg over its
//   top-rear) -> down between the guide rods through the header and rod-crossbar holes -> the
//   threaded fitting on the selector stem.
//
// Stack: 10 lb head plate + 19 x 15 lb plates (= 295 lb; kg labels 5 + 19 x 7 = 138 kg) on two
// chrome guide rods with rubber bumpers; stem through every plate, magnetic pin with a coiled
// lanyard; stencil numbers on white labels (lb | kg).
//
// Live: root.userData.setPull( t ) moves the bar along its line of pull, re-solves the cable
// (buffers rewritten in place) and lifts head plate + selected plates + stem + pin; unselected
// plates stay. root.userData.setSelectedPlate( n ) moves the pin and re-tags which plates lift.
// root.userData.cableRig is the pull rig.
//
// Every mesh is tagged with a finish slot (CONVENTIONS.md "Finishes"): frame, upholstery,
// hardware, metal, rubber, plastic, accent + asset slots stack, labels, cable, grips.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createUpholsteredPadGeometry } from '../_shared/upholstered-pad.js';
import { createSweptTubeGeometry, bentPath, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import { createPulley, placePulley, sheavePitchRadius, senseFor, createPullRig, CableMesh } from '../_shared/cable-system.js';
import meta from './meta.json';

const I = G.INCH;
const T11 = G.GAUGE[ 11 ];
const D2R = Math.PI / 180;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );

/** Real-world dimensions (metres). SOURCE / ESTIMATED tags on each value. */
export const DIM = ( () => {

	const foot = { rubber: 0.004, plate: 0.375 * I };
	const y0 = foot.rubber + foot.plate; // underside of the floor tubes
	const tube = { w: 4 * I, d: 2 * I };
	const railTop = y0 + tube.d;
	const beamTop = 89 * I; // 2.2606, overall height SOURCE
	const beamBot = beamTop - tube.d;
	const beamC = beamTop - tube.d / 2;
	const cable = { d: 0.006 };
	const yRun = beamBot + 0.0188; // cable centre inside the channel
	const p1 = { od: 6 * I, r: sheavePitchRadius( { od: 6 * I, cableDiameter: cable.d } ), z: 0.40 };
	const p2 = { od: 4.5 * I, r: sheavePitchRadius( { od: 4.5 * I, cableDiameter: cable.d } ) };
	const stack = { z: - 0.275, rod: 0.0735, rodD: 1 * I, plates: 19, t: 1.125 * I, headT: 1 * I, w: 0.095, l: 0.34, bumper: 0.03 };
	stack.bottom = railTop + stack.bumper;
	stack.top1 = stack.bottom + stack.plates * stack.t; // top of plate 1
	stack.headTop = stack.top1 + stack.headT;
	stack.stemTop = stack.headTop + 0.07;
	stack.anchor = stack.stemTop + 0.05; // top of the threaded cable fitting
	return {
		length: 54 * I, width: 33 * I, height: 89 * I, // SOURCE 137 x 84 x 226 cm
		foot, y0, tube, railTop, beamTop, beamBot, beamC, cable, yRun,
		zFP: - 0.0508, zRP: - 0.50, bendR: 0.075, beamFront: 0.505, zRail: [ - 0.62, 0.50 ],
		p1: { ...p1, y: yRun - p1.r },
		p2: { ...p2, y: yRun - p2.r, z: stack.z + p2.r },
		headerBot: 2.06,
		rodBar: { y: 2.010, h: 1 * I, w: 2 * I },
		stack,
		bar: { anchorY: 2.025, travel: 0.72, pullTilt: 0.06, half: 0.24, endLen: 0.33, drop: 25, r: 0.0143, gripR: 0.0172, hang: 0.203 },
		seat: { z: 0.456, beamY: 0.43, width: 0.44, length: 0.33, thickness: 0.075, crown: 0.008, pitch: 1 * I },
		thigh: { z: 0.185, armY: 0.757, hubZ: 0.31, pivotZ: 0.015, pitch: 1 * I, rollerR: 0.066, rollerL: 0.215, rollerIn: 0.058, lowerY: 0.28 },
		aframe: { footX: 0.36, z: - 0.6454, apexY: 0.44, apexZ: - 0.525, bendR: 0.13 },
	};

} )();

export const DEFAULTS = { pull: 0, selectedPlate: 10, units: 'lb', cutaway: false, thighPad: 2, seatHeight: 0, wear: 0.1 };

/** Plate labels: what the pin in plate n lifts (head plate + plates 1..n). */
export const plateLoad = ( n, units = 'lb' ) => ( units === 'kg' ? 5 + 7 * n : 10 + 15 * n );

// ---------------------------------------------------------------------------------
// helpers

const basis = ( o, u, v, n ) => new THREE.Matrix4().makeBasis( u, v, n ).setPosition( o );

function onSurface( p, nrm, spin = 0 ) {

	const y = nrm.clone().normalize();
	const ref = Math.abs( y.y ) > 0.9 ? V( 1, 0, 0 ) : V( 0, 1, 0 );
	const x = new THREE.Vector3().crossVectors( ref, y ).normalize();
	const z = new THREE.Vector3().crossVectors( x, y ).normalize();
	const m = basis( p, x, y, z );
	if ( spin ) m.multiply( new THREE.Matrix4().makeRotationY( spin ) );
	return m;

}

function alongAxis( origin, axis, side ) {

	const yv = axis.clone().normalize();
	const xv = side.clone().addScaledVector( yv, - side.dot( yv ) ).normalize();
	const zv = new THREE.Vector3().crossVectors( xv, yv );
	return basis( origin, xv, yv, zv );

}

function clean( geo ) {

	for ( const k of Object.keys( geo.attributes ) ) if ( ! [ 'position', 'normal', 'uv' ].includes( k ) ) geo.deleteAttribute( k );
	if ( ! geo.attributes.uv ) geo.setAttribute( 'uv', new THREE.Float32BufferAttribute( new Float32Array( geo.attributes.position.count * 2 ), 2 ) );
	if ( ! geo.index ) geo.setIndex( [ ...Array( geo.attributes.position.count ).keys() ] );
	return geo;

}

/** Collects geometries per key and merges them into one mesh per key. */
class Bin {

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

	meshes( prefix, tags ) {

		const out = [];
		for ( const [ key, list ] of this.map ) {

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

		return out;

	}

}

/** Like Bin, but remembers which plate (1..19, 0 = static) every vertex belongs to, so the
 *  selected plates can be lifted by rewriting positions in place. */
class StackBin {

	constructor() {

		this.map = new Map();

	}

	add( key, geo, plate, matrix ) {

		if ( matrix ) geo.applyMatrix4( matrix );
		clean( geo );
		if ( ! this.map.has( key ) ) this.map.set( key, [] );
		this.map.get( key ).push( { geo, plate } );

	}

	meshes( tags ) {

		const out = [];
		for ( const [ key, list ] of this.map ) {

			const merged = mergeGeometries( list.map( ( e ) => e.geo ), false );
			const plateOf = new Uint8Array( merged.attributes.position.count );
			let o = 0;
			for ( const e of list ) {

				plateOf.fill( e.plate, o, o + e.geo.attributes.position.count );
				o += e.geo.attributes.position.count;
				e.geo.dispose();

			}

			merged.attributes.position.setUsage( THREE.DynamicDrawUsage );
			merged.computeBoundingBox();
			merged.computeBoundingSphere();
			const mesh = new THREE.Mesh( merged );
			const [ slot, tag ] = tags[ key ];
			finishTag( mesh, slot, tag );
			mesh.name = `stack plates (${key})`;
			mesh.castShadow = mesh.receiveShadow = true;
			mesh.userData.basePositions = merged.attributes.position.array.slice();
			mesh.userData.plateOf = plateOf;
			mesh.userData.cableIgnore = true;
			out.push( mesh );

		}

		return out;

	}

}

/** Flat plate from a 2D outline laid on a face (outline axes u, v; plate grows along n). */
function plate( bin, key, pts, origin, u, v, n, thick, holes = [], bevel = 0.0007 ) {

	let uu = u.clone(), P = pts, Hh = holes;
	if ( new THREE.Vector3().crossVectors( u, v ).dot( n ) < 0 ) {

		uu = u.clone().negate();
		P = pts.map( ( [ a, b ] ) => [ - a, b ] ).reverse();
		Hh = holes.map( ( [ a, b, r ] ) => [ - a, b, r ] );

	}

	const shape = new THREE.Shape();
	P.forEach( ( [ a, b ], i ) => ( i ? shape.lineTo( a, b ) : shape.moveTo( a, b ) ) );
	shape.closePath();
	for ( const [ a, b, r ] of Hh ) shape.holes.push( G.circlePath( r, a, b ) );
	const g = G.createPlateGeometry( shape, { thickness: thick, bevel, bevelSegments: 2, curveSegments: 16 } );
	return bin.add( key, g, basis( origin.clone().addScaledVector( n, thick / 2 ), uu, v, n ) );

}

/** Rounded-corner polygon helper: corners [[x,y,r]], r = 0 sharp. */
function roundedPoly( corners, seg = 6 ) {

	const out = [];
	const n = corners.length;
	for ( let i = 0; i < n; i ++ ) {

		const [ x, y, r ] = corners[ i ];
		if ( ! r ) {

			out.push( [ x, y ] );
			continue;

		}

		const p = V( x, y, 0 );
		const a = V( ...corners[ ( i - 1 + n ) % n ].slice( 0, 2 ), 0 ).sub( p ).normalize();
		const b = V( ...corners[ ( i + 1 ) % n ].slice( 0, 2 ), 0 ).sub( p ).normalize();
		const ang = Math.acos( THREE.MathUtils.clamp( a.dot( b ), - 1, 1 ) );
		const tl = r / Math.tan( ang / 2 );
		const bis = a.clone().add( b ).normalize();
		const c = p.clone().addScaledVector( bis, r / Math.sin( ang / 2 ) );
		const p0 = p.clone().addScaledVector( a, tl ), p1 = p.clone().addScaledVector( b, tl );
		const v0 = p0.clone().sub( c ), v1 = p1.clone().sub( c );
		let a0 = Math.atan2( v0.y, v0.x ), a1 = Math.atan2( v1.y, v1.x );
		let d = a1 - a0;
		while ( d > Math.PI ) d -= 2 * Math.PI;
		while ( d < - Math.PI ) d += 2 * Math.PI;
		for ( let k = 0; k <= seg; k ++ ) {

			const t = a0 + ( d * k ) / seg;
			out.push( [ c.x + r * Math.cos( t ), c.y + r * Math.sin( t ) ] );

		}

	}

	return out;

}

/** Round tube swept along a polyline (static), via the cable mesh writer. */
function roundTube( points, radius, radial = 28 ) {

	const cm = new CableMesh( { radius, radialSegments: radial, rings: points.length } );
	cm.setPolyline( points );
	const g = cm.geometry;
	g.deleteAttribute( 'cableST' );
	g.deleteAttribute( 'cableT' );
	return g;

}

function hardwareKit() {

	const ring = ( od, id, th ) => G.revolveProfile( [ [ id / 2, 0 ], [ od / 2 - th * 0.25, 0 ], [ od / 2, th * 0.35 ], [ od / 2, th ], [ id / 2, th ] ], { segments: 18, closed: true, creaseAngle: 40 } );
	return {
		head: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.3125 * I } ),
		smallHead: G.createHexBoltHeadGeometry( { acrossFlats: 0.5 * I, height: 0.21 * I } ),
		lockWasher: ring( 0.87 * I, 0.53 * I, 0.125 * I ),
		flatWasher: ring( 1.06 * I, 0.53 * I, 0.1 * I ),
		smallWasher: ring( 0.72 * I, 0.34 * I, 0.07 * I ),
		nut: G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.4375 * I } ),
		stub: G.createChamferedCylinderGeometry( { radius: 0.245 * I, length: 0.3 * I, chamfer: 0.03 * I, center: false, segments: 14 } ),
	};

}

// ---------------------------------------------------------------------------------

/**
 * @param {object} [options]
 * @param {number} [options.pull=0]            bar position 0 (rest) .. 1 (full pull)
 * @param {number} [options.selectedPlate=10]  pin position = plates lifted (1..19)
 * @param {'lb'|'kg'} [options.units='lb']    plate numbers
 * @param {boolean} [options.cutaway=false]    hide the +X beam wall, pulley side plate and header
 *                                             side plate so the cable route and sheaves show
 * @param {number} [options.thighPad=2]        thigh adjuster hole 0..4 (1 in pitch)
 * @param {number} [options.seatHeight=0]      seat post hole 0..3 (1 in pitch)
 * @param {number} [options.wear=0.1]          powder-coat edge wear
 * @param {string|object} [options.finish]     finish spec
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const D = DIM;
	const S = D.stack;
	const TW = D.tube.w, TD = D.tube.d;
	const units = o.units === 'kg' ? 'kg' : 'lb';
	const thighIdx = THREE.MathUtils.clamp( Math.round( o.thighPad ), 0, 4 );
	const seatIdx = THREE.MathUtils.clamp( Math.round( o.seatHeight ), 0, 3 );

	const root = new THREE.Group();
	root.name = 'lat-pulldown';
	root.userData.options = { ...o, units, thighPad: thighIdx, seatHeight: seatIdx };

	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.42, wear: o.wear } } ],
		zinc: [ 'hardware', { seed: 4 } ],
		chrome: [ 'metal', { seed: 2 } ],
		rod: [ 'metal', { seed: 3 } ],
		rubber: [ 'rubber', { seed: 5 } ],
		cap: [ 'plastic', { seed: 6, params: { roughness: 0.5 } } ],
		poly: [ 'plastic', { seed: 7, params: { roughness: 0.62 } } ],
		knob: [ 'plastic', { seed: 10, params: { roughness: 0.35 } } ],
		red: [ 'accent', { seed: 11, params: { roughness: 0.45 } } ],
		grip: [ 'grips', { seed: 12, params: { roughness: 0.66 } } ],
		stack: [ 'stack', { seed: 13, params: { roughness: 0.55, peel: 2.2, peelScale: 600, wear: 0.05 } } ],
		label: [ 'labels', { seed: 14, params: { roughness: 0.4 } } ],
		digit: [ 'stack', { seed: 15, params: { roughness: 0.5, peel: 0, wear: 0 } } ],
	};
	const hw = hardwareKit();
	const frame = new Bin();

	function bolt( bin, p, n, far ) {

		const lw = 0.125 * I;
		bin.add( 'zinc', hw.lockWasher.clone(), onSurface( p, n ) );
		bin.add( 'zinc', hw.head.clone(), onSurface( p.clone().addScaledVector( n, lw ), n, 0.3 ) );
		if ( far ) {

			const fn = n.clone().negate();
			bin.add( 'zinc', hw.flatWasher.clone(), onSurface( far, fn ) );
			bin.add( 'zinc', hw.nut.clone(), onSurface( far.clone().addScaledVector( fn, 0.1 * I ), fn, 0.5 ) );
			bin.add( 'zinc', hw.stub.clone(), onSurface( far.clone().addScaledVector( fn, 0.1 * I + 0.4375 * I - 0.02 * I ), fn ) );

		}

	}

	function smallBolt( bin, p, n ) {

		bin.add( 'zinc', hw.smallWasher.clone(), onSurface( p, n ) );
		bin.add( 'zinc', hw.smallHead.clone(), onSurface( p.clone().addScaledVector( n, 0.07 * I ), n, 0.2 ) );

	}

	function tube( bin, key, start, axis, side, opts ) {

		bin.add( key, G.createTubeGeometry( { wall: T11, ...opts } ), alongAxis( start, axis, side ) );

	}

	function weld( bin, origin, dir, side, w, d, plane, r = 0.003 ) {

		bin.add( 'frame', createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius: 2 * T11, plane } ), { radius: r } ) );

	}

	function endCap( bin, at, axis, side, w, d ) {

		bin.add( 'cap', G.createEndCapGeometry( { width: w, depth: d, wall: T11, radius: 2 * T11 } ), alongAxis( at, axis, side ) );

	}

	/** Steel foot plate (with anchor holes + bolt heads) on a rubber pad, centred at (cx, cz). */
	function foot( bin, cx, cz, w, d ) {

		const t = D.foot.plate;
		const shape = G.roundedRectShape( w, d, 0.008, 6 );
		const holes = [ [ - w / 2 + 0.018, 0 ], [ w / 2 - 0.018, 0 ] ];
		for ( const [ hx, hz ] of holes ) shape.holes.push( G.circlePath( 0.0085, hx, hz ) );
		const g = G.createPlateGeometry( shape, { thickness: t, bevel: 0.0012, bevelSegments: 2, curveSegments: 12 } );
		g.rotateX( Math.PI / 2 );
		bin.add( 'frame', g, new THREE.Matrix4().makeTranslation( cx, D.foot.rubber + t / 2, cz ) );
		const pad = G.createBevelBoxGeometry( { width: w - 0.006, height: D.foot.rubber, depth: d - 0.006, radius: 0.0012 } );
		bin.add( 'rubber', pad, new THREE.Matrix4().makeTranslation( cx, D.foot.rubber / 2, cz ) );
		for ( const [ hx, hz ] of holes ) smallBolt( bin, V( cx + hx, D.y0, cz + hz ), Y );

	}

	// ===================================================================================
	// Base: rail + front seat loop, rear crossbar, A-frame
	// ===================================================================================
	const yR = D.y0 + TD / 2;
	const yS = D.seat.beamY;
	{

		const path = bentPath( [ V( 0, yR, D.zRail[ 0 ] ), V( 0, yR, D.zRail[ 1 ] ), V( 0, yS, 0.64 ), V( 0, yS, D.zFP + TD / 2 ) ], 0.07, 14 );
		frame.add( 'frame', createSweptTubeGeometry( { points: path, width: TW, depth: TD, side: X } ) );
		// seat beam into the front post face
		weld( frame, V( 0, yS, 0.3 ), Z, X, TW, TD, { point: V( 0, 0, D.zFP + TD / 2 ), normal: Z } );
		foot( frame, 0, 0.40, 0.15, 0.11 );
		foot( frame, 0, - 0.30, 0.15, 0.11 );

	}

	// rear crossbar along X on two feet, rail butting into its front face
	const AF = D.aframe;
	{

		const half = 0.42 - 0.006;
		tube( frame, 'frame', V( - half, yR, AF.z ), X, Z.clone().negate(), { width: TD, depth: TD, length: 2 * half } );
		endCap( frame, V( - half, yR, AF.z ), X.clone().negate(), Z, TD, TD );
		endCap( frame, V( half, yR, AF.z ), X, Z, TD, TD );
		weld( frame, V( 0, yR, 0 ), Z, X, TW, TD, { point: V( 0, 0, D.zRail[ 0 ] ), normal: Z } );
		for ( const sx of [ - 1, 1 ] ) foot( frame, sx * AF.footX, AF.z, 0.12, 0.12 );
		// bolts through the rail joint plate (front face of the crossbar)
		for ( const sx of [ - 1, 1 ] ) bolt( frame, V( sx * 0.075, yR, AF.z + TD / 2 ), Z );

	}

	{

		// A-frame arch: 2"x3" bent tube from the crossbar, over the rear post, back to the crossbar
		const fl = V( - AF.footX, D.railTop, AF.z ), fr = V( AF.footX, D.railTop, AF.z ), ap = V( 0, AF.apexY, AF.apexZ );
		const n = new THREE.Vector3().crossVectors( fr.clone().sub( fl ), ap.clone().sub( fl ) ).normalize();
		const path = bentPath( [ fl.clone().add( V( 0, - 0.02, - 0.006 ) ), ap, fr.clone().add( V( 0, - 0.02, - 0.006 ) ) ], AF.bendR, 22 );
		frame.add( 'frame', createSweptTubeGeometry( { points: path, width: 3 * I, depth: 2 * I, side: n, cutStart: { point: V( 0, D.railTop, 0 ), normal: Y }, cutEnd: { point: V( 0, D.railTop, 0 ), normal: Y } } ) );
		for ( const sx of [ - 1, 1 ] ) {

			const top = sx < 0 ? path[ 1 ] : path[ path.length - 2 ];
			const bot = sx < 0 ? path[ 0 ] : path[ path.length - 1 ];
			weld( frame, bot, top.clone().sub( bot ), n, 3 * I, 2 * I, { point: V( 0, D.railTop, 0 ), normal: Y } );

		}

	}

	// ===================================================================================
	// Tower: front post, rear post + bend + beam, header, rod crossbar
	// ===================================================================================
	const postH = D.beamBot - D.railTop;
	tube( frame, 'frame', V( 0, D.railTop, D.zFP ), Y, X, {
		width: TW, depth: TD, length: postH,
		holes: [ { faces: [ 'left', 'right' ], diameter: 0.011, positions: [ 0.95, 1.62 ] } ],
	} );
	weld( frame, V( 0, 1, D.zFP ), Y, X, TW, TD, { point: V( 0, D.railTop, 0 ), normal: Y } );
	weld( frame, V( 0, 1, D.zFP ), Y, X, TW, TD, { point: V( 0, D.beamBot, 0 ), normal: Y } );
	{

		const zB = D.zRP + D.bendR; // beam end of the bend
		const path = bentPath( [ V( 0, D.railTop, D.zRP ), V( 0, D.beamC, D.zRP ), V( 0, D.beamC, zB + 0.005 ) ], D.bendR, 16 );
		frame.add( 'frame', createSweptTubeGeometry( { points: path, width: TW, depth: TD, side: X } ) );
		// small holes on the rear post sides (shroud mounts)
		weld( frame, V( 0, 1, D.zRP ), Y, X, TW, TD, { point: V( 0, D.railTop, 0 ), normal: Y } );

	}

	// open-bottom beam channel (cutaway: the +X wall is left off)
	const beamZ0 = D.zRP + D.bendR + 0.005, beamZ1 = D.beamFront;
	{

		const a = TW / 2, H = TD, t = T11, Ro = 2 * t, Ri = t;
		const pts = o.cutaway
			? roundedPoly( [ [ - a, 0, 0 ], [ - a + t, 0, 0 ], [ - a + t, H - t, Ri ], [ a, H - t, 0 ], [ a, H, 0 ], [ - a, H, Ro ] ] )
			: roundedPoly( [ [ - a, 0, 0 ], [ - a + t, 0, 0 ], [ - a + t, H - t, Ri ], [ a - t, H - t, Ri ], [ a - t, 0, 0 ], [ a, 0, 0 ], [ a, H, Ro ], [ - a, H, Ro ] ] );
		const shape = new THREE.Shape();
		pts.forEach( ( [ x, y ], i ) => ( i ? shape.lineTo( x, y ) : shape.moveTo( x, y ) ) );
		shape.closePath();
		const L = beamZ1 - beamZ0;
		const g = G.createPlateGeometry( shape, { thickness: L, bevel: 0.0003, bevelSegments: 1, curveSegments: 8 } );
		frame.add( 'frame', g, new THREE.Matrix4().makeTranslation( 0, D.beamBot, ( beamZ0 + beamZ1 ) / 2 ) );
		// closing plate where the channel meets the closed bend
		frame.add( 'frame', G.createBevelBoxGeometry( { width: TW - 2 * t - 0.0005, height: H - t - 0.0005, depth: 0.003, radius: 0.0005 } ), new THREE.Matrix4().makeTranslation( 0, D.beamBot + ( H - t ) / 2, beamZ0 + 0.0015 ) );
		endCap( frame, V( 0, D.beamC, beamZ1 ), Z, X, TW, TD );

	}

	// header box (carries P2): side plates following the bend, bottom plate with a cable hole
	const plT = 0.1875 * I;
	const zFr = D.zFP - TD / 2, zRr = D.zRP + TD / 2; // inner faces of the posts
	{

		const rIn = D.bendR - TD / 2;
		const cz = D.zRP + D.bendR, cy = D.beamC - D.bendR;
		const outline = [ [ zFr, D.headerBot ], [ zFr, D.beamBot ], [ cz, D.beamBot ] ];
		for ( let k = 1; k <= 8; k ++ ) {

			const ph = ( k / 8 ) * Math.PI / 2;
			outline.push( [ cz - rIn * Math.sin( ph ), cy + rIn * Math.cos( ph ) ] );

		}

		outline.push( [ zRr, D.headerBot ] );
		const holes = [ [ D.p2.z, D.p2.y, 0.0085 ] ];
		// -X: full side plate (outline axes u = world Z, v = world Y; grows inward)
		plate( frame, 'frame', outline, V( - TW / 2, 0, 0 ), Z, Y, X, plT, holes, 0.0006 );
		if ( ! o.cutaway ) {

			// +X: open box (refs 01 / 04), a single tab plate carries the P2 axle
			const w = 0.03, yb = D.p2.y;
			const tab = [ [ D.p2.z + w, D.beamBot ], [ D.p2.z - w, D.beamBot ], [ D.p2.z - w, yb ] ];
			for ( let k = 1; k < 16; k ++ ) {

				const a2 = Math.PI + ( k / 16 ) * Math.PI;
				tab.push( [ D.p2.z + w * Math.cos( a2 ), yb + w * Math.sin( a2 ) ] );

			}

			tab.push( [ D.p2.z + w, yb ] );
			plate( frame, 'frame', tab, V( TW / 2, 0, 0 ), Z, Y, V( - 1, 0, 0 ), plT, holes, 0.0006 );

		}

		// bottom plate
		const bw = TW - 2 * plT - 0.001;
		const bl = zFr - zRr - 0.001;
		const bs = G.roundedRectShape( bw, bl, 0.001, 2 );
		bs.holes.push( G.circlePath( 0.011, 0, D.stack.z - ( zFr + zRr ) / 2 ) );
		const bg = G.createPlateGeometry( bs, { thickness: plT, bevel: 0.0005, bevelSegments: 1, curveSegments: 16 } );
		bg.rotateX( Math.PI / 2 );
		frame.add( 'frame', bg, new THREE.Matrix4().makeTranslation( 0, D.headerBot + plT / 2, ( zFr + zRr ) / 2 ) );
	}

	// rod crossbar (2"x1") between the posts with a cable hole, polymer rod blocks under it
	{

		const RB = D.rodBar;
		const L = zFr - zRr;
		const holeAt = zFr - S.z; // distance from the front post face
		tube( frame, 'frame', V( 0, RB.y + RB.h / 2, zFr ), Z.clone().negate(), X, {
			width: RB.w, depth: RB.h, length: L,
			holes: [ { faces: [ 'front', 'back' ], diameter: 0.022, positions: [ holeAt ] } ],
		} );
		for ( const z of [ zFr, zRr ] ) weld( frame, V( 0, RB.y + RB.h / 2, ( zFr + zRr ) / 2 ), Z, X, RB.w, RB.h, { point: V( 0, 0, z ), normal: Z } );
		for ( const dz of [ - S.rod, S.rod ] ) {

			const bh = 0.062, br = 0.024;
			frame.add( 'poly', G.createChamferedCylinderGeometry( { radius: br, length: bh, chamfer: 0.0025, center: false, segments: 40 } ), new THREE.Matrix4().makeTranslation( 0, RB.y - bh, S.z + dz ) );
			// clamp arm towards +X with a knurled knob (rod-top clamp blocks, ref 04)
			frame.add( 'poly', G.createBevelBoxGeometry( { width: 0.04, height: 0.026, depth: 0.03, radius: 0.003 } ), new THREE.Matrix4().makeTranslation( br + 0.012, RB.y - 0.022, S.z + dz ) );
			const knob = G.revolveProfile( [ [ 0, 0 ], [ 0.006, 0 ], [ 0.006, 0.006 ], [ 0.015, 0.008 ], [ 0.016, 0.022 ], [ 0.013, 0.026 ], [ 0, 0.027 ] ], { segments: 28, creaseAngle: 40 } );
			frame.add( 'knob', knob, onSurface( V( br + 0.032, RB.y - 0.022, S.z + dz ), X ) );
			frame.add( 'red', G.createSleeveGeometry( { radius: 0.0205, innerRadius: S.rodD / 2 + 0.0004, length: 0.007, chamfer: 0.0008, segments: 36, center: false } ), new THREE.Matrix4().makeTranslation( 0, RB.y - bh - 0.007, S.z + dz ) );

		}

	}

	// guide rods (chrome) + rubber bumpers + bottom sockets
	{

		const L = D.rodBar.y - 0.01 - D.railTop;
		for ( const dz of [ - S.rod, S.rod ] ) {

			frame.add( 'rod', G.createChamferedCylinderGeometry( { radius: S.rodD / 2, length: L, chamfer: 0.001, center: false, segments: 32 } ), new THREE.Matrix4().makeTranslation( 0, D.railTop, S.z + dz ) );
			const bump = G.revolveProfile( [ [ S.rodD / 2 + 0.0005, 0 ], [ 0.027, 0 ], [ 0.0275, 0.002 ], [ 0.0275, S.bumper - 0.004 ], [ 0.025, S.bumper ], [ S.rodD / 2 + 0.0005, S.bumper ] ], { segments: 40, closed: true, creaseAngle: 40 } );
			frame.add( 'rubber', bump, new THREE.Matrix4().makeTranslation( 0, D.railTop, S.z + dz ) );

		}

	}

	// ===================================================================================
	// Pulleys
	// ===================================================================================
	const pulleySlots = { sheave: 'sheaves', seal: 'rubber', hardware: 'hardware', housing: 'frame' };
	const gapIn = TW / 2 - plT - 0.5 * I; // sheave face to plate inner face
	// P1: housing side plates welded under the beam tip (outline in local x = +Z, y = +Y)
	// P1 tab (pulley-local x = world +Z, y = up): welded to the beam wall, straight sides
	// down to a semicircle round the axle (refs 01 / 04)
	function p1Tab() {

		const top = D.beamBot - D.p1.y + 0.03, w = 0.036;
		const pts = [ [ w, top ], [ - w, top ], [ - w, 0 ] ];
		for ( let k = 1; k < 16; k ++ ) {

			const a = Math.PI + ( k / 16 ) * Math.PI;
			pts.push( [ w * Math.cos( a ), w * Math.sin( a ) ] );

		}

		pts.push( [ w, 0 ] );
		return pts;

	}

	const p1 = createPulley( {
		name: 'P1 front pulley', od: D.p1.od, width: 1 * I, cableDiameter: D.cable.d, housing: 'plates', housingGap: TW / 2 - 0.5 * I, plateThickness: plT,
		plateOutline: p1Tab(),
		slots: pulleySlots, seed: 3,
	} );
	placePulley( p1, V( 0, D.p1.y, D.p1.z ), V( - 1, 0, 0 ), Y );
	if ( o.cutaway ) p1.children.filter( ( m ) => m.userData.housingSide === - 1 ).forEach( ( m ) => p1.remove( m ) );
	root.add( p1 );
	// tab welds where the P1 tabs meet the beam walls
	for ( const sx of [ - 1, 1 ] ) {

		if ( sx > 0 && o.cutaway ) continue;
		// tabs sit on the outside of the beam walls: fillet beads down both vertical edges
		for ( const sz of [ - 1, 1 ] ) {

			const x = sx * ( TW / 2 + 0.0012 ), z = D.p1.z + sz * ( 0.036 + 0.0012 );
			frame.add( 'frame', roundTube( [ V( x, D.beamBot + 0.0015, z ), V( x, D.beamBot + 0.016, z ), V( x, D.beamBot + 0.028, z ) ], 0.0021, 10 ) );

		}

	}

	// P2: axle through the header side plates
	const p2 = createPulley( {
		name: 'P2 tower pulley', od: D.p2.od, width: 1 * I, cableDiameter: D.cable.d, housing: 'none', housingGap: gapIn, boltSpan: TW / 2,
		slots: pulleySlots, seed: 4,
	} );
	placePulley( p2, V( 0, D.p2.y, D.p2.z ), V( - 1, 0, 0 ), Y );
	root.add( p2 );

	// ===================================================================================
	// Thigh hold-down: pivot arm from the front post, telescoping pop-pin strut, rollers
	// ===================================================================================
	const TH = D.thigh;
	{

		const SQ = 2 * I, SL = 2.5 * I;
		// lower rail and sleeve (through the seat beam)
		tube( frame, 'frame', V( 0, TH.lowerY, D.zFP + TD / 2 ), Z, X, { width: SQ, depth: SQ, length: TH.z - SL / 2 - ( D.zFP + TD / 2 ) } );
		weld( frame, V( 0, TH.lowerY, 0.1 ), Z, X, SQ, SQ, { point: V( 0, 0, D.zFP + TD / 2 ), normal: Z } );
		weld( frame, V( 0, TH.lowerY, 0.1 ), Z, X, SQ, SQ, { point: V( 0, 0, TH.z - SL / 2 ), normal: Z } );
		const sleeveY0 = TH.lowerY - SQ / 2, sleeveY1 = 0.64;
		tube( frame, 'frame', V( 0, sleeveY0, TH.z ), Y, X, { width: SL, depth: SL, length: sleeveY1 - sleeveY0, capped: true } );
		for ( const yy of [ yS - TD / 2, yS + TD / 2 ] ) weld( frame, V( 0, 0.5, TH.z ), Y, X, SL, SL, { point: V( 0, yy, 0 ), normal: Y } );
		// pop-pin on the sleeve's -Z face (towards the tower)
		const prof = ( pts2 ) => G.revolveProfile( pts2, { segments: 32, creaseAngle: 40 } );
		const ppY = 0.60;
		const m = onSurface( V( 0, ppY, TH.z - SL / 2 ), V( 0, 0, - 1 ) );
		frame.add( 'frame', prof( [ [ 0.0105, 0 ], [ 0.0165, 0 ], [ 0.0165, 0.007 ], [ 0.0155, 0.008 ], [ 0.0105, 0.008 ] ] ), m.clone() );
		frame.add( 'chrome', prof( [ [ 0, 0.008 ], [ 0.0105, 0.008 ], [ 0.0105, 0.034 ], [ 0.0095, 0.036 ], [ 0.004, 0.036 ], [ 0.004, 0.04 ], [ 0, 0.04 ] ] ), m.clone() );
		frame.add( 'knob', prof( [ [ 0, 0.04 ], [ 0.006, 0.04 ], [ 0.009, 0.043 ], [ 0.017, 0.048 ], [ 0.019, 0.055 ], [ 0.018, 0.061 ], [ 0.013, 0.066 ], [ 0, 0.068 ] ] ), m.clone() );
		// pivot clevis on the front post face
		const pv = V( 0, TH.armY, TH.pivotZ );
		for ( const sx of [ - 1, 1 ] ) {

			const pts = roundedPoly( [ [ D.zFP + TD / 2, TH.armY - 0.05, 0 ], [ pv.z + 0.02, TH.armY - 0.05, 0.012 ], [ pv.z + 0.035, TH.armY, 0.03 ], [ pv.z + 0.02, TH.armY + 0.05, 0.012 ], [ D.zFP + TD / 2, TH.armY + 0.05, 0 ] ] );
			plate( frame, 'frame', pts, V( sx * ( SQ / 2 + 0.0015 ), 0, 0 ), Z, Y, V( sx, 0, 0 ), 0.25 * I, [ [ pv.z, pv.y, 0.008 ] ] );

		}

		for ( const sx of [ - 1, 1 ] ) {

			// stainless pivot pin caps
			const cap = G.revolveProfile( [ [ 0, 0 ], [ 0.0145, 0 ], [ 0.0155, 0.002 ], [ 0.0155, 0.007 ], [ 0.013, 0.0095 ], [ 0, 0.0095 ] ], { segments: 36, creaseAngle: 35 } );
			frame.add( 'chrome', cap, onSurface( V( sx * ( SQ / 2 + 0.0015 + 0.25 * I ), pv.y, pv.z ), V( sx, 0, 0 ) ) );

		}

		weld( frame, V( 0, TH.armY, 0.1 ), Z, X, SQ + 0.016, 0.1, { point: V( 0, 0, D.zFP + TD / 2 ), normal: Z }, 0.002 );

		// moving part: arm angle from the adjuster hole
		const dY = ( thighIdx - 2 ) * TH.pitch;
		const lever = TH.z - pv.z;
		const ang = Math.asin( THREE.MathUtils.clamp( dY / lever, - 0.9, 0.9 ) );
		const dir = V( 0, Math.sin( ang ), Math.cos( ang ) );
		const arm = new Bin();
		const armEnd = pv.clone().addScaledVector( dir, TH.hubZ - pv.z + 0.03 );
		arm.add( 'frame', createSweptTubeGeometry( { points: [ pv.clone().addScaledVector( dir, - 0.012 ), armEnd ], width: SQ, depth: SQ, side: X, capEnd: true } ) );
		const hub = pv.clone().addScaledVector( dir, TH.hubZ - pv.z );
		// inner post (telescoping) from inside the sleeve up to the arm underside
		const joint = pv.clone().addScaledVector( dir, lever ).addScaledVector( V( 0, Math.cos( ang ), - Math.sin( ang ) ), - SQ / 2 );
		const innerY0 = 0.47;
		arm.add( 'frame', G.createTubeGeometry( { width: 2 * I - 0.004, depth: 2 * I - 0.004, wall: T11, length: joint.y - innerY0, holes: [ { faces: [ 'front', 'back' ], diameter: 0.011, positions: [ 0.05, 0.075, 0.1 ].map( ( y ) => y + ( 0.64 - innerY0 ) - 0.07 ) } ] } ), new THREE.Matrix4().makeTranslation( 0, innerY0, TH.z ) );
		// slotted zinc adjuster plate on +X, three bolts
		const zp = new Bin();
		plate( zp, 'zinc', roundedPoly( [ [ - 0.022, 0, 0.005 ], [ 0.022, 0, 0.005 ], [ 0.022, 0.19, 0.005 ], [ - 0.022, 0.19, 0.005 ] ] ), V( SL / 2, 0.52, TH.z ), Z, Y, X, 0.125 * I );
		for ( const yy of [ 0.55, 0.62, 0.69 ] ) smallBolt( zp, V( SL / 2 + 0.125 * I, yy, TH.z ), X );
		arm.add( 'frame', G.createBevelBoxGeometry( { width: 0.006, height: 0.05, depth: 0.04, radius: 0.0008 } ), new THREE.Matrix4().makeTranslation( SL / 2 - 0.003 + 0.0005, 0.69, TH.z ) );
		root.add( ...zp.meshes( 'thigh adjuster plate', tags ) );
		// hub block + axle + collars + rollers
		arm.add( 'frame', G.createBevelBoxGeometry( { width: 0.07, height: 0.065, depth: 0.065, radius: 0.004 } ), alongAxis( hub.clone().addScaledVector( dir, - 0.0 ), V( 0, Math.cos( ang ), - Math.sin( ang ) ), X ) );
		const axleL = 2 * ( TH.rollerIn + TH.rollerL ) - 0.02;
		arm.add( 'chrome', G.createChamferedCylinderGeometry( { radius: 0.0159, length: axleL, chamfer: 0.001, axis: 'x', segments: 32 } ), new THREE.Matrix4().makeTranslation( hub.x, hub.y, hub.z ) );
		for ( const sx of [ - 1, 1 ] ) {

			arm.add( 'chrome', G.createSleeveGeometry( { radius: 0.022, innerRadius: 0.0159, length: TH.rollerIn - 0.036, chamfer: 0.001, axis: 'x', segments: 36 } ), new THREE.Matrix4().makeTranslation( hub.x + sx * ( 0.035 + ( TH.rollerIn - 0.036 ) / 2 ), hub.y, hub.z ) );

		}

		const rollerGeo = () => {

			const R = TH.rollerR, L = TH.rollerL, e = 0.014;
			const pr = [ [ 0.018, 0 ] ];
			for ( let k = 0; k <= 6; k ++ ) {

				const a = ( k / 6 ) * Math.PI / 2;
				pr.push( [ R - e + e * Math.sin( a ), e - e * Math.cos( a ) ] );

			}

			for ( let k = 0; k <= 6; k ++ ) {

				const a = ( k / 6 ) * Math.PI / 2;
				pr.push( [ R - e + e * Math.cos( a ), L - e + e * Math.sin( a ) ] );

			}

			pr.push( [ 0.018, L ] );
			return G.orientAxis( G.revolveProfile( pr, { segments: 64, closed: false, creaseAngle: 60 } ), 'x' );

		};

		const rollers = [];
		for ( const sx of [ - 1, 1 ] ) {

			const g = rollerGeo();
			g.translate( sx > 0 ? TH.rollerIn : - TH.rollerIn - TH.rollerL, 0, 0 );
			g.translate( hub.x, hub.y, hub.z );
			clean( g );
			g.computeBoundingSphere();
			const m2 = new THREE.Mesh( g );
			m2.name = `thigh roller ${sx > 0 ? '+X' : '-X'} (vinyl)`;
			m2.castShadow = m2.receiveShadow = true;
			finishTag( m2, 'upholstery', { seed: 30 + sx } );
			rollers.push( m2 );
			// end discs (plastic caps, both ends)
			for ( const end of [ 0, 1 ] ) {

				const xEnd = hub.x + ( sx > 0 ? TH.rollerIn : - TH.rollerIn - TH.rollerL ) + end * TH.rollerL;
				const nOut = ( end === 1 ) === ( sx > 0 ) ? 1 : - 1;
				const dr = TH.rollerR - 0.011;
				const disc = G.revolveProfile( [ [ 0, 0 ], [ dr, 0 ], [ dr, 0.0025 ], [ dr - 0.004, 0.0045 ], [ 0, 0.005 ] ], { segments: 48, creaseAngle: 35 } );
				arm.add( 'cap', disc, onSurface( V( xEnd - nOut * 0.0015, hub.y, hub.z ), V( nOut, 0, 0 ) ) );

			}

		}

		root.add( ...rollers );
		root.add( ...arm.meshes( 'thigh arm', tags ) );

	}

	// ===================================================================================
	// Seat: adjustable post through the seat beam, mounting plate, pad
	// ===================================================================================
	const SE = D.seat;
	{

		const SL = 2.5 * I;
		const sleeveY0 = yS - TD / 2 - 0.10;
		tube( frame, 'frame', V( 0, sleeveY0, SE.z ), Y, X, { width: SL, depth: SL, length: yS + TD / 2 - sleeveY0 } );
		weld( frame, V( 0, 0.3, SE.z ), Y, X, SL, SL, { point: V( 0, yS - TD / 2, 0 ), normal: Y } );
		const prof = ( pts2 ) => G.revolveProfile( pts2, { segments: 32, creaseAngle: 40 } );
		const m = onSurface( V( SL / 2, sleeveY0 + 0.045, SE.z ), X );
		frame.add( 'frame', prof( [ [ 0.0105, 0 ], [ 0.0165, 0 ], [ 0.0165, 0.007 ], [ 0.0155, 0.008 ], [ 0.0105, 0.008 ] ] ), m.clone() );
		frame.add( 'chrome', prof( [ [ 0, 0.008 ], [ 0.0105, 0.008 ], [ 0.0105, 0.034 ], [ 0.0095, 0.036 ], [ 0.004, 0.036 ], [ 0.004, 0.04 ], [ 0, 0.04 ] ] ), m.clone() );
		frame.add( 'knob', prof( [ [ 0, 0.04 ], [ 0.006, 0.04 ], [ 0.009, 0.043 ], [ 0.017, 0.048 ], [ 0.019, 0.055 ], [ 0.018, 0.061 ], [ 0.013, 0.066 ], [ 0, 0.068 ] ] ), m.clone() );
		const ySP = yS + TD / 2 + 0.01 + seatIdx * SE.pitch; // underside of the mounting plate
		const seatParts = new Bin();
		seatParts.add( 'frame', G.createTubeGeometry( { width: 2 * I - 0.004, depth: 2 * I - 0.004, wall: T11, length: ySP - ( sleeveY0 + 0.02 ) } ), new THREE.Matrix4().makeTranslation( 0, sleeveY0 + 0.02, SE.z ) );
		seatParts.add( 'frame', G.createBevelBoxGeometry( { width: 0.2, height: 0.25 * I, depth: 0.3, radius: 0.0015 } ), new THREE.Matrix4().makeTranslation( 0, ySP + 0.125 * I, SE.z ) );
		root.add( ...seatParts.meshes( 'seat post', tags ) );
		const pad = createUpholsteredPadGeometry( { width: SE.width, length: SE.length, thickness: SE.thickness, crown: SE.crown, cornerRadius: 0.035, edgeRadius: 0.02, segments: { side: 0.014 } } );
		const shell = new THREE.BufferGeometry(), board = new THREE.BufferGeometry();
		for ( const [ k, a ] of Object.entries( pad.attributes ) ) {

			shell.setAttribute( k, a );
			board.setAttribute( k, a );

		}

		shell.setIndex( new THREE.BufferAttribute( pad.index.array.slice( pad.groups[ 0 ].start, pad.groups[ 0 ].start + pad.groups[ 0 ].count ), 1 ) );
		board.setIndex( new THREE.BufferAttribute( pad.index.array.slice( pad.groups[ 1 ].start, pad.groups[ 1 ].start + pad.groups[ 1 ].count ), 1 ) );
		const sg = new THREE.Group();
		sg.name = 'seat pad';
		const sm = finishTag( new THREE.Mesh( shell ), 'upholstery', { seed: 21 } );
		sm.name = 'seat pad (vinyl)';
		const bm = finishTag( new THREE.Mesh( board ), 'rubber', { seed: 23, params: { roughness: 0.7 } } );
		bm.name = 'seat pad (board)';
		sg.add( sm, bm );
		sg.traverse( ( c ) => {

			if ( c.isMesh ) c.castShadow = c.receiveShadow = true;

		} );
		sg.position.set( 0, ySP + 0.25 * I, SE.z );
		root.add( sg );

	}

	// ===================================================================================
	// Weight stack
	// ===================================================================================
	const plateY0 = ( i ) => S.bottom + ( S.plates - i ) * S.t; // bottom of plate i (1 = top)
	const plateMid = ( i ) => plateY0( i ) + S.t / 2;
	const stackBin = new StackBin();
	const lifted = new THREE.Group();
	lifted.name = 'lifted set (head plate, stem, pin)';
	const liftBin = new Bin();
	const plateShape = ( stemR ) => {

		const sh = G.roundedRectShape( S.w, S.l, 0.004, 4 );
		for ( const dz of [ - S.rod, S.rod ] ) sh.holes.push( G.circlePath( 0.0142, 0, dz ) );
		sh.holes.push( G.circlePath( stemR, 0, 0 ) );
		return sh;

	};

	const layXZ = ( g ) => g.rotateX( Math.PI / 2 ); // shape (x, y) -> (x, -z)... thickness along Y
	{

		// plate body (rod + stem holes) + a 12 mm front strip on +X with the real pin hole
		const dh = 0.012;
		const bodyShape = new THREE.Shape();
		roundedPoly( [ [ - S.w / 2, - S.l / 2, 0.004 ], [ S.w / 2 - dh, - S.l / 2, 0 ], [ S.w / 2 - dh, S.l / 2, 0 ], [ - S.w / 2, S.l / 2, 0.004 ] ], 4 ).forEach( ( [ x, y ], k ) => ( k ? bodyShape.lineTo( x, y ) : bodyShape.moveTo( x, y ) ) );
		bodyShape.closePath();
		for ( const dz of [ - S.rod, S.rod ] ) bodyShape.holes.push( G.circlePath( 0.0142, 0, dz ) );
		bodyShape.holes.push( G.circlePath( 0.0145, 0, 0 ) );
		const base = layXZ( G.createPlateGeometry( bodyShape, { thickness: S.t - 0.0004, bevel: 0.0016, bevelSegments: 3, curveSegments: 20 } ) );
		const stripShape = new THREE.Shape();
		roundedPoly( [ [ - S.l / 2, - ( S.t - 0.0004 ) / 2, 0 ], [ S.l / 2, - ( S.t - 0.0004 ) / 2, 0 ], [ S.l / 2, ( S.t - 0.0004 ) / 2, 0 ], [ - S.l / 2, ( S.t - 0.0004 ) / 2, 0 ] ] ).forEach( ( [ x, y ], k ) => ( k ? stripShape.lineTo( x, y ) : stripShape.moveTo( x, y ) ) );
		stripShape.closePath();
		stripShape.holes.push( G.circlePath( 0.0058, 0, 0 ) );
		const strip = G.createPlateGeometry( stripShape, { thickness: dh, bevel: 0.0016, bevelSegments: 3, curveSegments: 24 } );
		strip.applyMatrix4( basis( V( S.w / 2 - dh / 2, 0, 0 ), V( 0, 0, - 1 ), Y, X ) );
		const bush = G.revolveProfile( [ [ 0.0129, - 0.004 ], [ 0.019, - 0.004 ], [ 0.019, 0.0001 ], [ 0.0182, 0.0003 ], [ 0.0129, 0.0003 ] ], { segments: 32, closed: true, creaseAngle: 40 } );
		const lab = { w: 0.03, h: 0.0165, t: 0.0004 };
		const labelGeo = G.createPlateGeometry( G.roundedRectShape( lab.w, lab.h, 0.0018, 4 ), { thickness: lab.t, bevel: 0.00012, bevelSegments: 1, curveSegments: 4 } );
		for ( let i = 1; i <= S.plates; i ++ ) {

			const y0 = plateY0( i ), ym = plateMid( i );
			stackBin.add( 'stack', base.clone(), i, new THREE.Matrix4().makeTranslation( 0, ym, S.z ) );
			stackBin.add( 'stack', strip.clone(), i, new THREE.Matrix4().makeTranslation( 0, ym, S.z ) );
			for ( const dz of [ - S.rod, S.rod ] ) stackBin.add( 'poly', bush.clone(), i, new THREE.Matrix4().makeTranslation( 0, y0 + S.t - 0.0004, S.z + dz ) );
			// label + stencil digits (read left-to-right seen from +X, i.e. along -Z)
			const lz = S.z - 0.026;
			stackBin.add( 'label', labelGeo.clone(), i, basis( V( S.w / 2 + lab.t / 2, ym, lz ), V( 0, 0, - 1 ), Y, X ) );
			const txt = String( plateLoad( i, units ) );
			const hgt = 0.0098 * ( txt.length > 2 ? 0.92 : 1 );
			for ( const s of G.stencilTextShapes( txt, hgt, { weight: 1.25, spacing: 0.16 } ) ) {

				const shp = new THREE.Shape( s.outer );
				const dg = G.createPlateGeometry( shp, { thickness: 0.00025, bevel: 0.00005, bevelSegments: 1, curveSegments: 4 } );
				// shape x -> world -Z, shape y -> world Y, thickness -> +X
				stackBin.add( 'digit', dg, i, basis( V( S.w / 2 + lab.t + 0.000125, ym, lz ), V( 0, 0, - 1 ), Y, X ) );

			}

		}

		// head plate: same footprint, 1 in, red bushings, lanyard tab
		const head = layXZ( G.createPlateGeometry( plateShape( 0.0135 ), { thickness: S.headT, bevel: 0.0022, bevelSegments: 3, curveSegments: 20 } ) );
		liftBin.add( 'stack', head, new THREE.Matrix4().makeTranslation( 0, S.top1 + S.headT / 2, S.z ) );
		const redB = G.revolveProfile( [ [ 0.0129, - 0.004 ], [ 0.0205, - 0.004 ], [ 0.0205, 0.0026 ], [ 0.0193, 0.0034 ], [ 0.0129, 0.0034 ] ], { segments: 40, closed: true, creaseAngle: 40 } );
		for ( const dz of [ - S.rod, S.rod ] ) liftBin.add( 'red', redB.clone(), new THREE.Matrix4().makeTranslation( 0, S.headTop, S.z + dz ) );
		liftBin.add( 'stack', G.createBevelBoxGeometry( { width: 0.012, height: 0.018, depth: 0.018, radius: 0.002 } ), new THREE.Matrix4().makeTranslation( S.w / 2 + 0.006, S.headTop - 0.011, S.z + 0.13 ) );
		// selector stem: chrome tube through every plate, cross-drilled at each plate
		const stemBot = plateMid( S.plates ) - 0.022;
		liftBin.add( 'chrome', G.createSleeveGeometry( { radius: 0.0127, innerRadius: 0.0095, length: S.stemTop - stemBot, chamfer: 0.0008, segments: 36, center: false } ), new THREE.Matrix4().makeTranslation( 0, stemBot, S.z ) );
		const sHole = G.revolveProfile( [ [ 0, 0 ], [ 0.0058, 0 ], [ 0.0058, 0.0003 ], [ 0, 0.0003 ] ], { segments: 20 } );
		for ( let i = 1; i <= S.plates; i ++ ) for ( const sx of [ - 1, 1 ] ) liftBin.add( 'poly', sHole.clone(), onSurface( V( sx * 0.0124, plateMid( i ), S.z ), V( sx, 0, 0 ) ) );
		// jam nut + threaded cable fitting
		liftBin.add( 'zinc', G.createHexNutGeometry( { acrossFlats: 0.024, height: 0.012, boreRadius: 0.006 } ), new THREE.Matrix4().makeTranslation( 0, S.stemTop, S.z ) );
		liftBin.add( 'chrome', G.createChamferedCylinderGeometry( { radius: 0.0078, length: S.anchor - S.stemTop - 0.006, chamfer: 0.0012, center: false, segments: 28 } ), new THREE.Matrix4().makeTranslation( 0, S.stemTop + 0.006, S.z ) );
		lifted.add( ...liftBin.meshes( 'lifted', tags ) );
		lifted.traverse( ( c ) => {

			if ( c.isMesh ) c.userData.cableIgnore = true;

		} );

	}

	const stackMeshes = stackBin.meshes( tags );
	root.add( ...stackMeshes );
	root.add( lifted );

	// selector pin (moves with the selected plate) + coiled lanyard
	const pin = new Bin();
	{

		const prof = ( pts2 ) => G.revolveProfile( pts2, { segments: 32, creaseAngle: 40 } );
		const xf = S.w / 2 + 0.014; // shaft reaches past the stem centre
		const m = onSurface( V( 0, 0, 0 ), X );
		pin.add( 'chrome', prof( [ [ 0, - xf ], [ 0.0047, - xf ], [ 0.00555, - xf + 0.003 ], [ 0.00555, 0.004 ], [ 0, 0.004 ] ] ), m.clone() );
		pin.add( 'chrome', prof( [ [ 0, 0.003 ], [ 0.0105, 0.003 ], [ 0.0115, 0.0045 ], [ 0.0115, 0.008 ], [ 0, 0.008 ] ] ), m.clone() );
		pin.add( 'knob', prof( [ [ 0, 0.008 ], [ 0.0135, 0.008 ], [ 0.0158, 0.012 ], [ 0.0162, 0.03 ], [ 0.0145, 0.038 ], [ 0.008, 0.0415 ], [ 0, 0.042 ] ] ), m.clone() );

	}

	const pinGroup = new THREE.Group();
	pinGroup.name = 'selector pin';
	pinGroup.add( ...pin.meshes( 'selector pin', tags ) );
	pinGroup.traverse( ( c ) => {

		if ( c.isMesh ) c.userData.cableIgnore = true;

	} );
	lifted.add( pinGroup );
	const LAN = 720;
	const lanyard = new CableMesh( { radius: 0.0011, radialSegments: 6, rings: LAN, name: 'selector pin lanyard' } );
	finishTag( lanyard.mesh, 'rubber', { seed: 16, params: { roughness: 0.45 } } );
	lifted.add( lanyard.mesh );

	// ===================================================================================
	// Lat bar on its swivel / snap hook (group origin = cable termination, top of the stop)
	// ===================================================================================
	const B = D.bar;
	const barGroup = new THREE.Group();
	barGroup.name = 'lat bar';
	{

		const bb = new Bin();
		const prof = ( pts2, seg = 32 ) => G.revolveProfile( pts2, { segments: seg, creaseAngle: 40 } );
		// stop ball + swaged termination + eye
		bb.add( 'rubber', prof( [ [ 0, - 0.034 ], [ 0.012, - 0.034 ], [ 0.0155, - 0.03 ], [ 0.0162, - 0.016 ], [ 0.013, - 0.004 ], [ 0.006, 0 ], [ 0, 0 ] ] ) );
		bb.add( 'chrome', prof( [ [ 0, - 0.062 ], [ 0.0052, - 0.062 ], [ 0.0058, - 0.06 ], [ 0.0058, - 0.034 ], [ 0, - 0.034 ] ], 24 ) );
		const torus = ( R, r ) => new THREE.TorusGeometry( R, r, 12, 32 );
		bb.add( 'chrome', torus( 0.008, 0.0025 ), new THREE.Matrix4().makeRotationY( Math.PI / 2 ).setPosition( 0, - 0.0715, 0 ) );
		// swivel barrel with two rings
		bb.add( 'chrome', prof( [ [ 0, - 0.104 ], [ 0.0055, - 0.104 ], [ 0.0065, - 0.1 ], [ 0.0065, - 0.086 ], [ 0.0055, - 0.082 ], [ 0, - 0.082 ] ], 24 ) );
		bb.add( 'chrome', torus( 0.0068, 0.0022 ), new THREE.Matrix4().makeRotationY( Math.PI / 2 ).setPosition( 0, - 0.0795, 0 ) );
		bb.add( 'chrome', torus( 0.0068, 0.0022 ), new THREE.Matrix4().setPosition( 0, - 0.1075, 0 ) );
		// snap hook (stadium loop in the YZ plane) + gate
		{

			const top = - 0.11, bot = - 0.172, rr = 0.0125;
			const pts = [];
			for ( let k = 0; k <= 16; k ++ ) {

				const a = Math.PI + ( k / 16 ) * Math.PI; // top arc
				pts.push( V( 0, top - rr - rr * Math.sin( a ), rr * Math.cos( a ) ) );

			}

			for ( let k = 0; k <= 16; k ++ ) {

				const a = ( k / 16 ) * Math.PI; // bottom arc
				pts.push( V( 0, bot + rr - rr * Math.sin( a ), rr * Math.cos( a ) ) );

			}

			pts.push( pts[ 0 ].clone() );
			const curve = new THREE.CatmullRomCurve3( pts, true, 'centripetal' );
			bb.add( 'chrome', new THREE.TubeGeometry( curve, 96, 0.0034, 12, true ) );
			bb.add( 'chrome', G.createChamferedCylinderGeometry( { radius: 0.0036, length: 0.04, chamfer: 0.0008, segments: 16 } ), new THREE.Matrix4().makeTranslation( 0, ( top + bot ) / 2 - 0.004, - rr + 0.0012 ) );

		}

		// bar (round tube) with bent ends, tab, grips, collars, end caps
		const yb = - B.hang;
		const sinD = Math.sin( B.drop * D2R ), cosD = Math.cos( B.drop * D2R );
		const xe = B.half + B.endLen * cosD, ye = - B.endLen * sinD;
		const centre = bentPath( [ V( - xe, yb + ye, 0 ), V( - B.half, yb, 0 ), V( B.half, yb, 0 ), V( xe, yb + ye, 0 ) ], 0.07, 12 );
		// densify the straight runs for smooth shading of the sweep
		const dense = ( pts, step = 0.02 ) => {

			const out = [ pts[ 0 ] ];
			for ( let k = 1; k < pts.length; k ++ ) {

				const n = Math.max( 1, Math.ceil( pts[ k ].distanceTo( pts[ k - 1 ] ) / step ) );
				for ( let j = 1; j <= n; j ++ ) out.push( pts[ k - 1 ].clone().lerp( pts[ k ], j / n ) );

			}

			return out;

		};

		const path = dense( centre );
		bb.add( 'chrome', roundTube( path, B.r, 32 ) );
		// cumulative length to slice grip runs
		const cum = [ 0 ];
		for ( let k = 1; k < path.length; k ++ ) cum.push( cum[ k - 1 ] + path[ k ].distanceTo( path[ k - 1 ] ) );
		const total = cum[ cum.length - 1 ];
		const at = ( s ) => {

			let k = 1;
			while ( k < cum.length - 1 && cum[ k ] < s ) k ++;
			const f = ( s - cum[ k - 1 ] ) / ( cum[ k ] - cum[ k - 1 ] );
			return { p: path[ k - 1 ].clone().lerp( path[ k ], f ), t: path[ k ].clone().sub( path[ k - 1 ] ).normalize() };

		};

		const slice = ( s0, s1 ) => {

			const pts = [ at( s0 ).p ];
			for ( let k = 0; k < cum.length; k ++ ) if ( cum[ k ] > s0 && cum[ k ] < s1 ) pts.push( path[ k ].clone() );
			pts.push( at( s1 ).p );
			return dense( pts, 0.01 );

		};

		const sMid = total / 2;
		const gripIn = sMid - 0.155, endCapL = 0.006, collarL = 0.012;
		for ( const [ s0, s1 ] of [ [ endCapL + collarL, gripIn ], [ total - gripIn, total - endCapL - collarL ] ] ) {

			bb.add( 'grip', roundTube( slice( s0, s1 ), B.gripR, 32 ) );

		}

		const collar = ( s, len ) => {

			const { p, t } = at( s );
			const g = G.createSleeveGeometry( { radius: B.gripR + 0.0012, innerRadius: B.r - 0.0005, length: len, chamfer: 0.0008, segments: 36 } );
			bb.add( 'chrome', g, alongDir( p, t ) );

		};

		collar( gripIn + collarL / 2, collarL );
		collar( total - gripIn - collarL / 2, collarL );
		collar( endCapL + collarL / 2, collarL );
		collar( total - endCapL - collarL / 2, collarL );
		for ( const end of [ 0, 1 ] ) {

			const { p, t } = at( end ? total - 0.0001 : 0.0001 );
			const dir = end ? t : t.clone().negate();
			const cap = prof( [ [ 0, - endCapL ], [ B.gripR + 0.0012, - endCapL ], [ B.gripR + 0.0012, - 0.001 ], [ B.gripR - 0.001, 0.001 ], [ 0.008, 0.0025 ], [ 0, 0.0027 ] ], 36 );
			bb.add( 'chrome', cap, alongDir( p, dir ) );

		}

		// tab: tapered plate standing up from the bar centre, hole for the snap hook
		const tabPts = roundedPoly( [ [ - 0.034, yb, 0 ], [ 0.034, yb, 0 ], [ 0.012, yb + 0.05, 0.012 ], [ - 0.012, yb + 0.05, 0.012 ] ] );
		plate( bb, 'chrome', tabPts, V( 0, 0, - 0.125 * I ), X, Y, Z, 0.25 * I, [ [ 0, - 0.172, 0.0055 ] ], 0.0008 );
		barGroup.add( ...bb.meshes( 'lat bar', tags ) );
		barGroup.traverse( ( c ) => {

			if ( c.isMesh ) c.userData.cableIgnore = true;

		} );

	}

	root.add( barGroup );

	function alongDir( p, dir ) {

		const q = new THREE.Quaternion().setFromUnitVectors( Y, dir.clone().normalize() );
		return new THREE.Matrix4().compose( p, q, V( 1, 1, 1 ) );

	}

	// ===================================================================================
	// Cable route + pull rig (shared cable system)
	// ===================================================================================
	const handleAnchor = V( 0, B.anchorY, D.p1.z + D.p1.r );
	const nP1 = { type: 'pulley', name: 'P1', centre: V( 0, D.p1.y, D.p1.z ), axis: X.clone(), radius: D.p1.r };
	nP1.sense = senseFor( nP1.centre, X, V( 0, D.p1.y, D.p1.z + D.p1.r ), Y );
	const nP2 = { type: 'pulley', name: 'P2', centre: V( 0, D.p2.y, D.p2.z ), axis: X.clone(), radius: D.p2.r };
	nP2.sense = senseFor( nP2.centre, X, V( 0, D.yRun, D.p2.z ), Z.clone().negate() );
	const nodes = [
		{ type: 'anchor', name: 'bar termination', point: handleAnchor, moves: 'handle' },
		nP1,
		nP2,
		{ type: 'anchor', name: 'stem fitting', point: V( 0, S.anchor, S.z ), moves: 'stack' },
	];
	const rig = createPullRig( {
		nodes,
		handleDir: V( 0, - 1, B.pullTilt ),
		travel: B.travel,
		ratio: 1,
		cable: { radius: D.cable.d / 2, radialSegments: 12, arcSegments: 24, reference: X },
	} );
	finishTag( rig.cable.mesh, 'cable', { seed: 1, params: { radius: D.cable.d / 2 } } );
	root.add( rig.cable.mesh );

	// ===================================================================================
	// frame meshes
	// ===================================================================================
	const frameMeshes = frame.meshes( 'frame', tags );
	root.add( ...frameMeshes );

	// ===================================================================================
	// live state
	// ===================================================================================
	const state = { pull: 0, lift: 0, plate: 10 };
	let written = '';
	function writeStack() {

		const key = `${state.lift}|${state.plate}`;
		if ( key === written ) return; // nothing changed (rep holds, repeated calls)
		written = key;
		for ( const m of stackMeshes ) {

			const pos = m.geometry.attributes.position;
			const a = pos.array, b = m.userData.basePositions, pl = m.userData.plateOf;
			for ( let v = 0; v < pl.length; v ++ ) a[ 3 * v + 1 ] = b[ 3 * v + 1 ] + ( pl[ v ] >= 1 && pl[ v ] <= state.plate ? state.lift : 0 );
			pos.needsUpdate = true;
			// bounds: the rest box (computed once) grown upward by the lift (no per-call vertex scan;
			// was ~8.8 ms per setPull)
			const g = m.geometry;
			const rest = m.userData.restBox ?? ( m.userData.restBox = new THREE.Box3().setFromArray( b ) );
			( g.boundingBox ?? ( g.boundingBox = new THREE.Box3() ) ).copy( rest );
			g.boundingBox.max.y += Math.max( 0, state.lift );
			g.boundingSphere ??= new THREE.Sphere();
			g.boundingBox.getBoundingSphere( g.boundingSphere );

		}

		lifted.position.y = state.lift;

	}

	function placePin() {

		const ym = plateMid( state.plate );
		pinGroup.position.set( S.w / 2, ym, S.z );
		// coiled cord: helix around a sagging centre curve from the head-plate tab to the knob
		const a = V( S.w / 2 + 0.012, S.headTop - 0.011, S.z + 0.13 );
		const b = V( S.w / 2 + 0.046, ym, S.z + 0.002 );
		const ctrl = a.clone().lerp( b, 0.5 ).add( V( 0.035, - 0.06 - 0.25 * Math.abs( a.y - b.y ), 0.03 ) );
		const curve = new THREE.QuadraticBezierCurve3( a, ctrl, b );
		const len = curve.getLength();
		const turns = Math.min( 90, len / 0.0032 );
		const pts = [];
		const ref = X.clone();
		for ( let k = 0; k < LAN; k ++ ) {

			const u = k / ( LAN - 1 );
			const p = curve.getPointAt( u );
			const t = curve.getTangentAt( u );
			const n1 = ref.clone().addScaledVector( t, - ref.dot( t ) ).normalize();
			const n2 = new THREE.Vector3().crossVectors( t, n1 );
			const ph = u * turns * Math.PI * 2;
			const cr = 0.0042 * Math.min( 1, Math.min( u, 1 - u ) / 0.03 );
			pts.push( p.addScaledVector( n1, cr * Math.cos( ph ) ).addScaledVector( n2, cr * Math.sin( ph ) ) );

		}

		lanyard.setPolyline( pts );
		// the lanyard is drawn in the un-lifted frame (it lives in the lifted group)

	}

	function setPull( t ) {

		const s = rig.setPull( THREE.MathUtils.clamp( Number( t ) || 0, 0, 1 ) );
		state.pull = s.t;
		state.lift = s.lift;
		// bar hangs along the first cable run
		const a = handleAnchor.clone().add( s.handleOffset );
		const first = s.path.pieces[ 0 ];
		const dir = first.b.clone().sub( first.a ).normalize();
		barGroup.position.copy( a );
		barGroup.quaternion.setFromUnitVectors( Y, dir );
		writeStack();
		root.userData.pull = s.t;
		root.userData.lift = s.lift;
		return { pull: s.t, lift: s.lift, length: s.length };

	}

	function setSelectedPlate( n ) {

		state.plate = THREE.MathUtils.clamp( Math.round( Number( n ) || 1 ), 1, S.plates );
		placePin();
		writeStack();
		root.userData.selectedPlate = state.plate;
		root.userData.load = { value: plateLoad( state.plate, units ), units };
		return state.plate;

	}

	root.userData.setPull = setPull;
	root.userData.setSelectedPlate = setSelectedPlate;
	root.userData.cableRig = rig;
	root.userData.frameMeshes = frameMeshes;
	root.userData.cableRoute = {
		ratio: '1:1',
		pulleys: [
			{ name: 'P1', od_in: 6, pitchRadius: D.p1.r, centre: nP1.centre.toArray(), wrapDeg: rig.restPath.contacts[ 0 ].wrapDeg },
			{ name: 'P2', od_in: 4.5, pitchRadius: D.p2.r, centre: nP2.centre.toArray(), wrapDeg: rig.restPath.contacts[ 1 ].wrapDeg },
		],
		restLength: rig.restLength,
	};
	setSelectedPlate( o.selectedPlate );
	setPull( o.pull );

	return initFinish( root, meta, o.finish );

}
