// Adjustable cable crossover, in the style of a commercial adjustable cable crossover.
//
// Frame (gloss black powder coat, 4.5 x 2.5 in oval tube): per tower a front inverted-U (the
// stack sits between its uprights), one rear leg on the outboard side bent forward into the
// head, a base frame (front tube, outboard side tube, base pan with the curved pulley
// brackets), a head plate under a domed cap carrying the two head discs, a rod crossbar.
// A 2.75 x 1.625 in oval cross-member joins the domes, with spliced sleeves and two multi-grip
// pull-up assemblies. On the inboard front corner of each tower a brushed stainless rail
// (24 holes, 3 in pitch, 7..76 in) carries the carriage: a clamp on UHMW liners, a spring
// pop-pin with a knob, and a swivel housing turning 165 deg about a vertical axis.
//
// Cable route, one cable per side, dual adjustable, 2:1 (handle end first):
//   D-handle -> carabiner -> stop -> CP (carriage swivel pulley; the swivel axis is the
//   cable's line down the rail, so turning the housing never changes the length) -> up the
//   rail -> T (rail-top pulley under the cross-member, 90 deg) -> along the cross-member ->
//   H-in (inboard head disc, 90 deg) -> down -> F (floating pulley on the selector stem,
//   180 deg) -> up -> H-out (outboard head disc, 180 deg) -> down outside the stack ->
//   B1 (base, 90 deg) -> along the base pan under the stack -> B2 (rail foot, 90 deg) ->
//   up the rail -> anchored under the carriage clamp.
// Raising the carriage d shortens the T->CP run by d and lengthens the B2->anchor run by d:
// length-neutral, the stack does not move. Pulling the handle out L lengthens the handle run
// only, so the two vertical F legs shorten by L/2 each: the stack rises L/2 (2:1).
//
// Live (no rebuild), per side L / R:  setCarriageHeightL/R( hole 1..24 ),  setPullL/R( 0..1 ),
// setPullDirectionL/R( yaw deg, + = toward the front ),  setPullPitchL/R( deg ),
// setSelectedPlateL/R( 1..15 ),  setPullBoth( 0..1 ),  setSide( 'L'|'R', { ...values } ).
// root.userData.sides.L/R.rig = the route rig.
//
// Every mesh carries a finish slot (CONVENTIONS.md "Finishes"): frame, accent, metal,
// hardware, rubber, plastic + asset slots stack, labels, stainless, shroud, cable, sheaves, grips.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createSweptTubeGeometry, bentPath, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import { createPulley, placePulley, sheavePitchRadius, senseFor, createRouteRig, setNodeAxis, CableMesh } from '../_shared/cable-system.js';
import meta from './meta.json';

const I = G.INCH;
const D2R = Math.PI / 180;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), Z = V( 0, 0, 1 );

/** Real-world dimensions (metres). u = inboard offset from the stack centre line of a tower.
 *  SOURCE / ESTIMATED tags on each value. */
export const DIM = ( () => {

	const cable = { d: 0.0055 }; // 3/16 in 7x19 wire, nylon coated
	const pr = ( od ) => sheavePitchRadius( { od, cableDiameter: cable.d } );
	const small = { od: 4.75 * I, w: 1 * I }; small.r = pr( small.od ); // CP, T, B1, B2: pitch dia 4.43 in (published: at least 4-1/4 in working dia)
	const head = { od: 6.75 * I, w: 1 * I }; head.r = pr( head.od ); // two head discs
	const flt = { od: 4.75 * I, w: 1 * I }; flt.r = pr( flt.od ); // floating pulley
	const tube = { w: 4.5 * I, d: 2.5 * I, r: 0.03 }; // oval, w in the frame plane
	const xbar = { h: 2.75 * I, d: 1.625 * I };
	const XS = 1.535; // tower stack centre |x|
	const zF = 0.125; // front U plane
	const uU = 0.29; // U upright centre lines (+-)
	const foot = { plate: 0.008, rubber: 0.02 };
	const y0 = foot.plate + foot.rubber; // tube bottoms
	const yUt = 2.255; // U top centre line
	const yX = 2.25; // cross-member centre
	const yRun = yX - xbar.h / 2 - 0.045; // cable along the cross-member (pitch line), 2.17
	const yH = yRun - head.r;
	const yT = yRun - small.r;
	const uHin = flt.r + head.r, uHout = - ( flt.r + head.r );
	const uDown = uHout - head.r; // outboard down leg
	const rail = { w: 1.75 * I, d: 2.75 * I, wall: 0.0025, holeD: 0.43 * I };
	const uR = uU + tube.w / 2 + 0.035 + rail.w / 2; // rail centre
	const uA = uR + 0.075; // swivel axis = cable line down the rail
	const uT = uA - small.r;
	const uB = uR - 0.045; // lower strand line (outboard of the rail)
	const yB = 0.075;
	const uB2 = uB - small.r;
	const uB1 = uDown + small.r;
	const stack = { w: 0.38, l: 0.13, t: 1 * I, plates: 15, headT: 0.038, rod: 0.10, rodR: 0.375 * I, baseTop: 0.22, bumper: 0.03 };
	stack.bottom = stack.baseTop + stack.bumper;
	stack.top1 = stack.bottom + stack.plates * stack.t;
	stack.headTop = stack.top1 + stack.headT;
	stack.fY = stack.headTop + 0.095; // floating pulley centre
	const holes = { count: 24, first: 7 * I, pitch: 3 * I, pinUp: 0.045 };
	const carriage = { anchorDown: 0.085, restLocal: [ 0.03, - 0.085 ] };
	const zR = - 0.43; // rear foot
	return {
		width: 150 * I, depth: 28.5 * I, height: 94 * I, // SOURCE published 150 x 28.5 x 94 in
		cable, small, head, flt, tube, xbar, XS, zF, uU, foot, y0, yUt, yX, yRun, yH, yT,
		uHin, uHout, uDown, rail, uR, uA, uT, uB, yB, uB1, uB2, stack, holes, carriage, zR,
		railTop: 2.03,
		rodTop: 1.95,
		dome: { r: 0.20, y0: 2.296, top: 94 * I },
		grip: { x: 0.34, reach: 0.205, drop: 0.11, span: 0.19, r: 0.625 * I },
		reach: { top: 2.09, floor: 0.03 }, // handle tip limits (cross-member grips, floor)
		travel: 1.2, // handle travel at pull = 1 (stack 0.6)
		swivel: 165, // deg, SOURCE
		pitchRange: [ - 40, 50 ],
	};

} )();

export const DEFAULTS = {
	carriageHeightL: 13, carriageHeightR: 13, pullL: 0, pullR: 0, pullBoth: 0,
	pullDirectionL: 55, pullDirectionR: 55, pullPitchL: 0, pullPitchR: 0,
	selectedPlateL: 6, selectedPlateR: 6, units: 'lb', cutaway: false, shrouds: 'left', wear: 0.08,
};

/** Pulley centre height of carriage hole k (1 = 7 in .. 24 = 76 in). */
export const carriageY = ( k ) => DIM.holes.first + ( THREE.MathUtils.clamp( Math.round( k ), 1, DIM.holes.count ) - 1 ) * DIM.holes.pitch;

/** Plate labels: what the pin in plate n lifts (head plate + plates 1..n). lb: 10 + 12.5 n (197.5 at 15);
 *  kg: 2.5 + 6 n (92.5 at 15, the published kg figure). */
export const plateLoad = ( n, units = 'lb' ) => ( units === 'kg' ? 2.5 + 6 * n : 10 + 12.5 * n );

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

function alongDir( p, dir ) {

	const q = new THREE.Quaternion().setFromUnitVectors( Y, dir.clone().normalize() );
	return new THREE.Matrix4().compose( p, q, V( 1, 1, 1 ) );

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

	meshes( prefix, tags, extra ) {

		const out = [];
		for ( const [ key, list ] of this.map ) {

			const merged = mergeGeometries( list, false );
			list.forEach( ( g ) => g.dispose() );
			merged.computeBoundingBox();
			merged.computeBoundingSphere();
			const mesh = new THREE.Mesh( merged );
			const [ slot, tag, ud ] = tags[ key ];
			finishTag( mesh, slot, tag );
			if ( ud ) Object.assign( mesh.userData, ud );
			if ( extra ) Object.assign( mesh.userData, extra );
			mesh.name = `${prefix} (${key})`;
			mesh.castShadow = mesh.receiveShadow = true;
			out.push( mesh );

		}

		return out;

	}

}

/** Weight-stack plates by plate number: every key is merged in plate order (1 = top), and two
 *  meshes share the buffers: the lifted one draws plates 1..n, the resting one n+1..15. A new pin
 *  position only changes the draw ranges (no buffer rewrite); a pull only moves the lifted group. */
class SplitStack {

	constructor() {

		this.map = new Map();

	}

	add( key, geo, plate, matrix ) {

		if ( matrix ) geo.applyMatrix4( matrix );
		clean( geo );
		if ( ! this.map.has( key ) ) this.map.set( key, [] );
		this.map.get( key ).push( { geo, plate } );

	}

	build( prefix, tags, plates ) {

		const pairs = [];
		for ( const [ key, list ] of this.map ) {

			list.sort( ( a, b ) => a.plate - b.plate );
			const ends = new Array( plates + 1 ).fill( 0 ); // index count after plate n
			let idx = 0;
			for ( const e of list ) {

				idx += e.geo.index.count;
				ends[ e.plate ] = idx;

			}

			for ( let n = 1; n <= plates; n ++ ) ends[ n ] = Math.max( ends[ n ], ends[ n - 1 ] );
			const merged = mergeGeometries( list.map( ( e ) => e.geo ), false );
			list.forEach( ( e ) => e.geo.dispose() );
			merged.computeBoundingBox();
			merged.computeBoundingSphere();
			const twin = new THREE.BufferGeometry();
			for ( const k of Object.keys( merged.attributes ) ) twin.setAttribute( k, merged.attributes[ k ] );
			twin.setIndex( merged.index );
			twin.boundingBox = merged.boundingBox.clone();
			twin.boundingSphere = merged.boundingSphere.clone();
			const [ slot, tag ] = tags[ key ];
			const mk = ( g, nm ) => {

				const m = new THREE.Mesh( g );
				finishTag( m, slot, tag );
				m.name = `${prefix} ${nm} (${key})`;
				m.castShadow = m.receiveShadow = true;
				m.userData.cableIgnore = true;
				return m;

			};

			pairs.push( { lifted: mk( merged, 'lifted plates' ), rest: mk( twin, 'resting plates' ), ends, total: merged.index.count } );

		}

		return {
			pairs,
			split( n ) {

				for ( const p of pairs ) {

					p.lifted.geometry.setDrawRange( 0, p.ends[ n ] );
					p.rest.geometry.setDrawRange( p.ends[ n ], p.total - p.ends[ n ] );

				}

			},
		};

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

/** Rounded-corner polygon: corners [[x,y,r]], r = 0 sharp. */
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
		const a0 = Math.atan2( v0.y, v0.x ), a1 = Math.atan2( v1.y, v1.x );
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

/** Circle outline (counter-clockwise), optional per-angle radius function. */
function circlePts( R, n = 48, cx = 0, cy = 0, rf = null ) {

	const out = [];
	for ( let i = 0; i < n; i ++ ) {

		const a = ( i / n ) * Math.PI * 2;
		const r = rf ? rf( a ) : R;
		out.push( [ cx + r * Math.cos( a ), cy + r * Math.sin( a ) ] );

	}

	return out;

}

/** Round tube swept along a polyline (static), via the cable mesh writer. */
function roundTube( points, radius, radial = 24 ) {

	const cm = new CableMesh( { radius, radialSegments: radial, rings: points.length } );
	cm.setPolyline( points );
	const g = cm.geometry;
	g.deleteAttribute( 'cableST' );
	g.deleteAttribute( 'cableT' );
	return g;

}

function dense( pts, step = 0.02 ) {

	const out = [ pts[ 0 ] ];
	for ( let k = 1; k < pts.length; k ++ ) {

		const n = Math.max( 1, Math.ceil( pts[ k ].distanceTo( pts[ k - 1 ] ) / step ) );
		for ( let j = 1; j <= n; j ++ ) out.push( pts[ k - 1 ].clone().lerp( pts[ k ], j / n ) );

	}

	return out;

}

function hardwareKit() {

	const ring = ( od, id, th ) => G.revolveProfile( [ [ id / 2, 0 ], [ od / 2 - th * 0.25, 0 ], [ od / 2, th * 0.35 ], [ od / 2, th ], [ id / 2, th ] ], { segments: 18, closed: true, creaseAngle: 40 } );
	return {
		head: G.createHexBoltHeadGeometry( { acrossFlats: 0.5625 * I, height: 0.25 * I } ),
		button: G.revolveProfile( [ [ 0, 0 ], [ 0.0085, 0 ], [ 0.0085, 0.0012 ], [ 0.0068, 0.0038 ], [ 0.0035, 0.0047 ], [ 0, 0.0049 ] ], { segments: 20, creaseAngle: 40 } ),
		washer: ring( 0.87 * I, 0.4 * I, 0.08 * I ),
		nut: G.createHexBoltHeadGeometry( { acrossFlats: 0.5625 * I, height: 0.34 * I } ),
		stub: G.createChamferedCylinderGeometry( { radius: 0.18 * I, length: 0.25 * I, chamfer: 0.025 * I, center: false, segments: 12 } ),
	};

}

// ---------------------------------------------------------------------------------

/**
 * @param {object} [options]
 * @param {number} [options.carriageHeightL=13] / carriageHeightR  carriage hole 1 (7 in) .. 24 (76 in)
 * @param {number} [options.pullL=0] / pullR                       handle 0 (rest) .. 1 (1.2 m out, stack 0.6 m)
 * @param {number} [options.pullBoth]                              sets both pulls (crossover fly)
 * @param {number} [options.pullDirectionL=40] / pullDirectionR    yaw of the line of pull, deg from straight
 *                                                                 inboard, + toward the front (165 deg swivel: +-82.5)
 * @param {number} [options.pullPitchL=0] / pullPitchR             deg above horizontal (-40..50)
 * @param {number} [options.selectedPlateL=6] / selectedPlateR     pin plate 1..15
 * @param {'lb'|'kg'} [options.units='lb']
 * @param {boolean} [options.cutaway=false]  hide shrouds, pulley front covers, the front base bracket plate
 * @param {'left'|'both'|'none'} [options.shrouds='left']  front stack shrouds (the official render: left only)
 * @param {number} [options.wear=0.08]
 * @param {string|object} [options.finish]
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	if ( options.pullBoth !== undefined && options.pullL === undefined ) o.pullL = o.pullBoth;
	if ( options.pullBoth !== undefined && options.pullR === undefined ) o.pullR = o.pullBoth;
	const D = DIM;
	const S = D.stack;
	const TW = D.tube.w, TD = D.tube.d;
	const units = o.units === 'kg' ? 'kg' : 'lb';
	const cutaway = !! o.cutaway && o.cutaway !== 'false';
	const shrouds = [ 'left', 'both', 'none' ].includes( o.shrouds ) ? o.shrouds : 'left';

	const root = new THREE.Group();
	root.name = 'cable-crossover';
	root.userData.options = { ...o, units, cutaway, shrouds };
	const body = new THREE.Group();
	body.name = 'crossover body';
	root.add( body );

	const tags = {
		frame: [ 'frame', { seed: 1, params: { roughness: 0.2, wear: o.wear } } ],
		plate: [ 'frame', { seed: 2, params: { roughness: 0.26, wear: o.wear * 0.6 } } ],
		cover: [ 'frame', { seed: 3, params: { roughness: 0.24, wear: o.wear * 0.5 } } ],
		zinc: [ 'hardware', { seed: 4 } ],
		chrome: [ 'metal', { seed: 2 } ],
		rod: [ 'metal', { seed: 3 } ],
		rail: [ 'stainless', { seed: 5 } ],
		steel: [ 'stainless', { seed: 6 } ],
		rubber: [ 'rubber', { seed: 5 } ],
		cap: [ 'plastic', { seed: 6, params: { roughness: 0.42 } } ],
		poly: [ 'plastic', { seed: 7, params: { roughness: 0.6 } } ],
		knob: [ 'accent', { seed: 10, params: { roughness: 0.38 } } ],
		grip: [ 'grips', { seed: 12, params: { roughness: 0.7 } } ],
		stack: [ 'stack', { seed: 13, params: { roughness: 0.5, wear: 0.04 } } ],
		digit: [ 'labels', { seed: 15, params: { roughness: 0.45 } } ],
		shroud: [ 'shroud', { seed: 16, params: { roughness: 0.16 } } ],
		strap: [ 'grips', { seed: 17, params: { roughness: 0.62 } } ],
	};
	const hw = hardwareKit();
	const frame = new Bin();
	const covers = new Bin(); // hidden in cutaway

	function bolt( bin, p, n, far, button = false ) {

		const wt = 0.08 * I;
		bin.add( 'zinc', hw.washer.clone(), onSurface( p, n ) );
		bin.add( 'zinc', ( button ? hw.button : hw.head ).clone(), onSurface( p.clone().addScaledVector( n, wt ), n, 0.3 ) );
		if ( far ) {

			const fn = n.clone().negate();
			bin.add( 'zinc', hw.washer.clone(), onSurface( far, fn ) );
			bin.add( 'zinc', hw.nut.clone(), onSurface( far.clone().addScaledVector( fn, wt ), fn, 0.5 ) );
			bin.add( 'zinc', hw.stub.clone(), onSurface( far.clone().addScaledVector( fn, wt + 0.3 * I ), fn ) );

		}

	}

	function weld( bin, origin, dir, side, w, d, plane, r = 0.0032 ) {

		bin.add( 'frame', createWeldBeadGeometry( sectionRing( { origin, dir, side, width: w, depth: d, radius: D.tube.r * 0.9, plane } ), { radius: r } ) );

	}

	function sweep( bin, key, corners, bendR, side, w = TD, d = TW, r = D.tube.r, capEnds = [ false, false ] ) {

		const pts = dense( bentPath( corners, bendR, 16 ), 0.06 );
		bin.add( key, createSweptTubeGeometry( { points: pts, width: w, depth: d, radius: r, cornerSegments: 8, side, capStart: capEnds[ 0 ], capEnd: capEnds[ 1 ] } ) );

	}

	const sides = {};

	// ===================================================================================
	// Cross-member (shared): oval tube dome to dome, splice sleeves, pull-up grips
	// ===================================================================================
	{

		const xb = D.xbar;
		const xe = D.XS - 0.02;
		frame.add( 'frame', createSweptTubeGeometry( { points: dense( [ V( - xe, D.yX, 0 ), V( xe, D.yX, 0 ) ], 0.08 ), width: xb.d, depth: xb.h, radius: xb.d * 0.47, side: Z, cornerSegments: 8 } ) );
		// splice sleeves near each tower, with bolts top and bottom
		for ( const s of [ - 1, 1 ] ) {

			const xc = s * ( D.XS - 0.62 );
			const sl = 0.26;
			frame.add( 'frame', createSweptTubeGeometry( { points: dense( [ V( xc - sl / 2, D.yX, 0 ), V( xc + sl / 2, D.yX, 0 ) ], 0.05 ), width: xb.d + 0.008, depth: xb.h + 0.008, radius: ( xb.d + 0.008 ) * 0.47, side: Z, cornerSegments: 8, capStart: false, capEnd: false } ) );
			for ( const dx of [ - 0.095, - 0.04, 0.04, 0.095 ] ) {

				const top = V( xc + dx, D.yX + xb.h / 2 + 0.004, 0 );
				bolt( frame, top, Y, V( xc + dx, D.yX - xb.h / 2 - 0.004, 0 ), true );

			}

		}

		// rows of button heads along the top (hole plugs / rivets seen on the render)
		for ( const s of [ - 1, 1 ] ) for ( let k = 0; k < 4; k ++ ) {

			const x = s * ( D.XS - 0.36 - k * 0.06 );
			frame.add( 'zinc', hw.button.clone(), onSurface( V( x, D.yX + xb.h / 2 - 0.0005, 0 ), Y ) );

		}

		// multi-grip pull-up assemblies: a bent 1.25 in tube loop hanging forward of the beam,
		// two neutral grips on the arms, wide grip across the front, clamp blocks on the beam
		const gp = D.grip;
		for ( const s of [ - 1, 1 ] ) {

			const xc = s * gp.x;
			const yb = D.yX - xb.h / 2;
			const half = gp.span / 2;
			const toe = 0.03;
			const pts = bentPath( [
				V( xc - half, yb + 0.006, - 0.005 ),
				V( xc - half, yb - 0.05, 0.0 ),
				V( xc - half - toe, yb - gp.drop, gp.reach * 0.55 ),
				V( xc - half - toe, yb - gp.drop, gp.reach ),
				V( xc + half + toe, yb - gp.drop, gp.reach ),
				V( xc + half + toe, yb - gp.drop, gp.reach * 0.55 ),
				V( xc + half, yb - 0.05, 0.0 ),
				V( xc + half, yb + 0.006, - 0.005 ),
			], 0.045, 10 );
			const path = dense( pts, 0.012 );
			frame.add( 'frame', roundTube( path, gp.r, 28 ) );
			// rubber grips on both forward arms (neutral) and the front bar (wide)
			for ( const sx of [ - 1, 1 ] ) {

				const a = V( xc + sx * ( half + toe ), yb - gp.drop, gp.reach * 0.6 );
				const b = V( xc + sx * ( half + toe ), yb - gp.drop, gp.reach - 0.05 );
				frame.add( 'grip', roundTube( dense( [ a, b ], 0.01 ), gp.r + 0.0045, 28 ) );

			}

			frame.add( 'grip', roundTube( dense( [ V( xc - half + 0.03, yb - gp.drop, gp.reach ), V( xc + half - 0.03, yb - gp.drop, gp.reach ) ], 0.01 ), gp.r + 0.0045, 28 ) );
			// clamp blocks under the beam
			for ( const sx of [ - 1, 1 ] ) {

				frame.add( 'frame', G.createBevelBoxGeometry( { width: 0.05, height: 0.022, depth: xb.d + 0.012, radius: 0.004 } ), new THREE.Matrix4().makeTranslation( xc + sx * half, yb - 0.006, 0 ) );
				bolt( frame, V( xc + sx * half, yb - 0.017, xb.d / 2 + 0.006 - 0.012 ), Z.clone().negate().multiplyScalar( - 1 ), null, true );

			}

		}

	}

	// ===================================================================================
	// One tower + its carriage, route, stack, handle (inb = +1: left tower, inboard is +X)
	// ===================================================================================
	function buildSide( key, inb ) {

		const xs = - inb * D.XS;
		const P = ( u, y, z = 0 ) => V( xs + inb * u, y, z );
		const U = V( inb, 0, 0 );
		const side = { key, inb, xs };
		const sideGroup = new THREE.Group();
		sideGroup.name = `${key === 'L' ? 'left' : 'right'} tower`;
		body.add( sideGroup );

		// ---- frame: front U, rear leg, base tubes, feet -------------------------------
		const zF = D.zF, uU = D.uU, y0 = D.y0;
		sweep( frame, 'frame', [ P( - uU, y0, zF ), P( - uU, D.yUt, zF ), P( uU, D.yUt, zF ), P( uU, y0, zF ) ], 0.17, Z );
		// rear leg (outboard): foot -> up and forward -> into the outboard upright under the head
		sweep( frame, 'frame', [ P( - uU, y0, D.zR ), P( - uU, 1.93, - 0.11 ), P( - uU, 2.14, zF - 0.035 ) ], 0.16, X );
		// base: front tube between the U feet, outboard side tube to the rear foot, low
		const by = y0 + 0.0381;
		sweep( frame, 'frame', [ P( - uU + 0.05, by, zF ), P( uU - 0.05, by, zF ) ], 0.05, Y, 2.5 * I, 2.5 * I, 0.012 );
		const sy = 0.215; // outboard side tube between the front U leg and the rear leg
		const zLeg = ( y ) => D.zR + ( - 0.11 - D.zR ) * ( y - y0 ) / ( 1.93 - y0 ); // rear leg centre z at height y
		sweep( frame, 'frame', [ P( - uU, sy, zF - TW / 2 + 0.004 ), P( - uU, sy, zLeg( sy ) + TW / 2 - 0.004 ) ], 0.05, Y, 2.5 * I, 2.5 * I, 0.012 );
		// knee brace: from the side tube near the front leg up and back into the rear leg (the triangle in the render)
		{

			const a = P( - uU, sy + 0.03, zF - 0.16 ), b = P( - uU, 0.62, zLeg( 0.62 ) + 0.03 );
			sweep( frame, 'frame', [ a, b ], 0.05, X, 2 * I, 2 * I, 0.01 );
			const nLeg = X.clone().cross( V( 0, 1.93 - y0, - 0.11 - D.zR ).normalize() ); // rear leg front face normal
			weld( frame, b, b.clone().sub( a ).normalize(), X, 2 * I, 2 * I, { normal: nLeg, point: P( - uU, 0.62, zLeg( 0.62 ) ).addScaledVector( nLeg, TW / 2 ) } );

		}

		// feet: steel plate + rubber pad (front x2, rear, rail)
		const footAt = ( u, z, w = 0.165, d = 0.11 ) => {

			frame.add( 'plate', G.createBevelBoxGeometry( { width: w - 0.02, height: D.foot.plate, depth: d - 0.02, radius: 0.0025 } ), new THREE.Matrix4().makeTranslation( xs + inb * u, D.foot.rubber + D.foot.plate / 2, z ) );
			const pad = G.createPlateGeometry( G.roundedRectShape( w, d, 0.03, 6 ), { thickness: D.foot.rubber, bevel: 0.004, bevelSegments: 3, curveSegments: 8 } );
			pad.rotateX( Math.PI / 2 );
			frame.add( 'rubber', pad, new THREE.Matrix4().makeTranslation( xs + inb * u, D.foot.rubber / 2, z ) );

		};

		footAt( - uU, zF );
		footAt( uU, zF );
		footAt( - uU, D.zR, 0.14, 0.12 );
		const fp = { normal: Y, point: V( 0, y0, 0 ) };
		for ( const u of [ - uU, uU ] ) weld( frame, P( u, y0, zF ), Y, Z, TD, TW, fp );
		weld( frame, P( - uU, y0, D.zR ), V( 0, 1.93 - y0, - 0.11 - D.zR ).normalize(), X, TD, TW, fp );

		// head beam (under the dome, front to back) and domed cap
		frame.add( 'frame', G.createBevelBoxGeometry( { width: 0.10, height: 0.07, depth: zF + 0.08, radius: 0.012 } ), new THREE.Matrix4().makeTranslation( xs, 2.262, ( zF - 0.08 ) / 2 ) );
		{

			const dm = D.dome;
			const h = dm.top - dm.y0;
			const prof = [ [ 0, 0 ], [ dm.r - 0.012, 0 ], [ dm.r, 0.008 ], [ dm.r - 0.004, 0.022 ], [ dm.r * 0.86, h * 0.62 ], [ dm.r * 0.6, h * 0.9 ], [ dm.r * 0.3, h * 0.995 ], [ 0, h ] ];
			const g = G.revolveProfile( prof, { segments: 72, creaseAngle: 30 } );
			g.scale( 1, 1, 0.92 ); // dome is slightly oval (bake: scale before placement only changes geometry)
			frame.add( 'cap', g, new THREE.Matrix4().makeTranslation( xs, dm.y0, 0.035 ) );
			// cap screw in the middle
			frame.add( 'zinc', hw.button.clone(), new THREE.Matrix4().makeTranslation( xs, dm.top - 0.0015, 0.035 ) );

		}

		// rear head plate (carries the head discs), rod crossbar with cable holes
		const zHP = - 0.046;
		plate( frame, 'plate', roundedPoly( [ [ - 0.25, 1.935, 0.02 ], [ 0.25, 1.935, 0.02 ], [ 0.25, 2.225, 0.01 ], [ - 0.25, 2.225, 0.01 ] ] ), P( 0, 0, zHP - 0.006 ), U, Y, Z, 0.006 );
		{

			const cy = D.rodTop + 0.0127;
			const hs = [ [ D.flt.r, 0, 0.016 ], [ - D.flt.r, 0, 0.016 ] ];
			plate( frame, 'plate', roundedPoly( [ [ - 0.2, - 0.05, 0.012 ], [ 0.2, - 0.05, 0.012 ], [ 0.2, 0.04, 0.012 ], [ - 0.2, 0.04, 0.012 ] ] ), P( 0, cy, 0 ), U, V( 0, 0, - 1 ), Y, 0.0254, hs, 0.0015 );
			// rod-top rubber bumpers + bolts down into the rods
			for ( const s of [ - 1, 1 ] ) {

				frame.add( 'rubber', G.createChamferedCylinderGeometry( { radius: 0.02, length: 0.028, chamfer: 0.003, segments: 28, center: false } ), new THREE.Matrix4().makeTranslation( xs + inb * s * S.rod, cy - 0.028, 0 ) );
				frame.add( 'zinc', hw.head.clone(), onSurface( P( s * S.rod, cy + 0.0254, 0 ), Y ) );

			}

			// crossbar hangs from the head plate on two tabs
			for ( const s of [ - 1, 1 ] ) plate( frame, 'plate', roundedPoly( [ [ - 0.02, 0, 0 ], [ 0.02, 0, 0 ], [ 0.02, 0.05, 0.006 ], [ - 0.02, 0.05, 0.006 ] ] ), P( s * 0.17, cy + 0.0254, zHP ), U, Y, Z, 0.006 );

		}

		// head discs: covers both sides, standoff sleeves to the head plate
		const zHalf = D.head.w / 2 + 0.004 + 0.1875 * I; // outer face of a cover
		const pulleyGroups = [];
		const mkPulley = ( name, spec, centre, outline, housing = 'plates', extraName = '' ) => {

			const g = createPulley( { name, od: spec.od, width: spec.w, cableDiameter: D.cable.d, housing, housingGap: 0.004, plateThickness: 0.1875 * I, plateOutline: outline, slots: { sheave: 'sheaves', seal: 'rubber', hardware: 'hardware', housing: 'frame' }, seed: 3 } );
			placePulley( g, centre, Z, Y );
			g.name = name + extraName;
			for ( const m of g.children ) if ( m.userData.housingSide === 1 && cutaway ) m.visible = false;
			pulleyGroups.push( g );
			sideGroup.add( g );
			return g;

		};

		const headCover = circlePts( D.head.od / 2 + 0.009, 56 );
		mkPulley( `${key} H-in head disc`, D.head, P( D.uHin, D.yH, 0 ), headCover );
		mkPulley( `${key} H-out head disc`, D.head, P( D.uHout, D.yH, 0 ), headCover );
		for ( const u of [ D.uHin, D.uHout ] ) {

			frame.add( 'zinc', G.createSleeveGeometry( { radius: 0.012, innerRadius: 0.006, length: - zHP - zHalf, chamfer: 0.0006, segments: 24, axis: 'z' } ), new THREE.Matrix4().makeTranslation( xs + inb * u, D.yH, ( zHP - zHalf ) / 2 ) );

		}

		// T: rail-top pulley hanging from the cross-member, plates run down into a tongue on the rail
		{

			const rT = D.small.od / 2 + 0.011;
			const top = D.yX - D.xbar.h / 2 - D.yT; // local y of the cross-member underside
			const tongueX = inb * ( D.uR - D.uT ); // local x of the rail centre (pulley local X = world X)
			const pts = [];
			pts.push( [ - 0.06, top ], [ 0.06, top ] );
			for ( let i = 0; i <= 24; i ++ ) {

				const a = ( i / 24 ) * Math.PI; // right side down around the bottom to the left
				const ang = - a;
				pts.push( [ rT * Math.cos( ang ), rT * Math.sin( ang ) ] );

			}

			// insert the tongue at the bottom: rebuild with a notch
			const out = [];
			for ( const p of pts ) {

				if ( p[ 1 ] < - rT * 0.82 && Math.abs( p[ 0 ] - tongueX ) < 0.03 ) continue;
				out.push( p );

			}

			// tongue polygon spliced in order (by x along the bottom, which runs +x -> -x)
			const bottomIdx = out.findIndex( ( p ) => p[ 1 ] < - rT * 0.82 && p[ 0 ] < tongueX );
			const tb = D.railTop + 0.008 - D.yT;
			const tongue = [ [ tongueX + 0.026, - rT * 0.9 ], [ tongueX + 0.026, tb ], [ tongueX - 0.026, tb ], [ tongueX - 0.026, - rT * 0.9 ] ];
			out.splice( bottomIdx < 0 ? out.length : bottomIdx, 0, ...tongue );
			// outline must be counter-clockwise in local XY: points go top-left -> top-right -> down the right
			// -> bottom -> up the left, i.e. clockwise; reverse
			out.reverse();
			mkPulley( `${key} T rail-top pulley`, D.small, P( D.uT, D.yT, 0 ), out );
			// bolts into the cross-member and the rail
			for ( const dx of [ - 0.035, 0.035 ] ) bolt( frame, P( D.uT + dx, D.yX - D.xbar.h / 2 + 0.012, zHalf ), Z, P( D.uT + dx, D.yX - D.xbar.h / 2 + 0.012, - zHalf ) );
			bolt( frame, P( D.uR, D.railTop + 0.03, zHalf ), Z, P( D.uR, D.railTop + 0.03, - zHalf ) );

		}

		// rail: brushed stainless box with the hole column on the front face
		{

			const yb = D.foot.plate + 0.004;
			const L = D.railTop - yb;
			const pos = [];
			for ( let k = 1; k <= D.holes.count; k ++ ) pos.push( carriageY( k ) + D.holes.pinUp - yb );
			const g = G.createTubeGeometry( { width: D.rail.w, depth: D.rail.d, length: L, wall: D.rail.wall, radius: 0.004, holes: [ { faces: [ 'front' ], diameter: D.rail.holeD, positions: pos } ], holeSegments: 20, capped: false } );
			frame.add( 'rail', g, new THREE.Matrix4().makeTranslation( xs + inb * D.uR, yb, 0 ) );
			// rail foot: plate on the floor + gusset tabs
			frame.add( 'plate', G.createBevelBoxGeometry( { width: 0.11, height: 0.008, depth: 0.13, radius: 0.002 } ), new THREE.Matrix4().makeTranslation( xs + inb * D.uR, 0.004, 0 ) );
			for ( const s of [ - 1, 1 ] ) {

				plate( frame, 'plate', roundedPoly( [ [ - 0.03, 0, 0 ], [ 0.03, 0, 0 ], [ 0.012, 0.07, 0.006 ], [ - 0.012, 0.07, 0.006 ] ] ), P( D.uR, 0.008, s * ( D.rail.d / 2 ) ), U, Y, Z.clone().multiplyScalar( s ), 0.005 );
				bolt( frame, P( D.uR, 0.045, s * ( D.rail.d / 2 + 0.005 ) ), Z.clone().multiplyScalar( s ) );

			}

			// end caps
			frame.add( 'plate', G.createBevelBoxGeometry( { width: D.rail.w + 0.012, height: 0.008, depth: D.rail.d + 0.012, radius: 0.002 } ), new THREE.Matrix4().makeTranslation( xs + inb * D.uR, D.railTop + 0.004, 0 ) );

		}

		// base pan, curved pulley brackets (front plate hidden in cutaway), stack base beam
		{

			const u0 = - 0.255, u1 = D.uR + 0.05;
			frame.add( 'plate', G.createBevelBoxGeometry( { width: u1 - u0, height: 0.008, depth: 0.2, radius: 0.002 } ), new THREE.Matrix4().makeTranslation( xs + inb * ( u0 + u1 ) / 2, 0.004, 0 ) );
			// bracket outline (u, y): low arch over B1 .. B2
			const R1 = D.small.od / 2 + 0.014;
			const outline = [];
			const uL = D.uB1 - R1, uRr = D.uB2 + R1;
			outline.push( [ uL, 0.008 ], [ uRr, 0.008 ] );
			for ( let i = 0; i <= 12; i ++ ) {

				const a = ( i / 12 ) * Math.PI * 0.5;
				outline.push( [ D.uB2 + R1 * Math.cos( a ), D.yB + R1 * Math.sin( a ) ] );

			}

			// sweeping top edge from B2 to B1 (sagging between)
			for ( let i = 1; i < 16; i ++ ) {

				const t = i / 16;
				const u = D.uB2 + ( D.uB1 - D.uB2 ) * t;
				outline.push( [ u, D.yB + R1 - 0.035 * Math.sin( Math.PI * t ) ] );

			}

			for ( let i = 0; i <= 12; i ++ ) {

				const a = Math.PI * 0.5 + ( i / 12 ) * Math.PI * 0.5;
				outline.push( [ D.uB1 + R1 * Math.cos( a ), D.yB + R1 * Math.sin( a ) ] );

			}

			const bz = 0.045;
			plate( frame, 'plate', outline, P( 0, 0, - bz - 0.006 ), U, Y, Z, 0.006 );
			plate( cutaway ? new Bin() : covers, 'cover', outline, P( 0, 0, bz ), U, Y, Z, 0.006 );
			// stack base beam on four short legs
			frame.add( 'frame', G.createBevelBoxGeometry( { width: 0.36, height: 0.04, depth: 0.05, radius: 0.006 } ), new THREE.Matrix4().makeTranslation( xs, S.baseTop - 0.02, 0 ) );
			for ( const su of [ - 1, 1 ] ) for ( const sz of [ - 1, 1 ] ) frame.add( 'frame', G.createBevelBoxGeometry( { width: 0.03, height: S.baseTop - 0.04 - 0.008, depth: 0.02, radius: 0.004 } ), new THREE.Matrix4().makeTranslation( xs + inb * su * 0.14, 0.008 + ( S.baseTop - 0.048 ) / 2, sz * 0.068 ) );
			// bracket bolts (pan)
			for ( const u of [ D.uB1, D.uB2 ] ) for ( const s of [ - 1, 1 ] ) bolt( frame, P( u, 0.012, s * 0.08 ), Y );

		}

		// B1, B2 (axles through the bracket plates)
		for ( const [ nm, u ] of [ [ 'B1 base pulley', D.uB1 ], [ 'B2 rail-foot pulley', D.uB2 ] ] ) {

			const g = createPulley( { name: `${key} ${nm}`, od: D.small.od, width: D.small.w, cableDiameter: D.cable.d, housing: 'none', housingGap: 0.045 - D.small.w / 2 - 0.0005, boltSpan: 0.045 + 0.006, slots: { sheave: 'sheaves', seal: 'rubber', hardware: 'hardware', housing: 'frame' } } );
			placePulley( g, P( u, D.yB, 0 ), Z, Y );
			sideGroup.add( g );
			pulleyGroups.push( g );

		}

		// guide rods
		for ( const s of [ - 1, 1 ] ) {

			frame.add( 'rod', G.createChamferedCylinderGeometry( { radius: S.rodR, length: D.rodTop - S.baseTop, chamfer: 0.001, segments: 32, center: false } ), new THREE.Matrix4().makeTranslation( xs + inb * s * S.rod, S.baseTop, 0 ) );
			frame.add( 'rubber', G.createSleeveGeometry( { radius: 0.022, innerRadius: S.rodR + 0.0005, length: S.bumper, chamfer: 0.003, segments: 32, center: false } ), new THREE.Matrix4().makeTranslation( xs + inb * s * S.rod, S.baseTop, 0 ) );

		}

		// rear panel behind the stack (smoked, full height between the base and the head plate); off in cutaway
		if ( ! cutaway ) {

			const rb = new Bin();
			plate( rb, 'shroud', roundedPoly( [ [ - 0.235, 0.29, 0.015 ], [ 0.235, 0.29, 0.015 ], [ 0.235, 1.925, 0.015 ], [ - 0.235, 1.925, 0.015 ] ] ), P( 0, 0, - 0.098 ), U, Y, Z, 0.004, [], 0.0012 );
			for ( const [ u, y ] of [ [ - 0.215, 0.31 ], [ 0.215, 0.31 ], [ - 0.215, 1.905 ], [ 0.215, 1.905 ] ] ) bolt( rb, P( u, y, - 0.094 ), Z, null, true );
			// two flat straps carry the panel from the outboard U leg / rear leg
			for ( const y of [ 0.31, 1.905 ] ) rb.add( 'plate', G.createBevelBoxGeometry( { width: uU - 0.215, height: 0.03, depth: 0.005, radius: 0.0015 } ), new THREE.Matrix4().makeTranslation( xs + inb * ( - ( uU + 0.215 ) / 2 ), y, - 0.1025 ) );
			sideGroup.add( ...rb.meshes( `${key} rear panel`, tags ) );

		}

		// shroud (front of the stack, between the U uprights)
		if ( ! cutaway && ( shrouds === 'both' || ( shrouds === 'left' && key === 'L' ) ) ) {

			const sb = new Bin();
			const hwid = uU - TW / 2 + 0.008;
			plate( sb, 'shroud', roundedPoly( [ [ - hwid, 0.27, 0.02 ], [ hwid, 0.27, 0.02 ], [ hwid, 1.985, 0.02 ], [ - hwid, 1.985, 0.02 ] ] ), P( 0, 0, 0.088 ), U, Y, Z, 0.005, [], 0.0015 );
			for ( const [ u, y ] of [ [ - hwid + 0.02, 0.3 ], [ hwid - 0.02, 0.3 ], [ - hwid + 0.02, 1.95 ], [ hwid - 0.02, 1.95 ], [ - hwid + 0.02, 1.12 ], [ hwid - 0.02, 1.12 ] ] ) bolt( sb, P( u, y, 0.093 ), Z, null, true );
			const ms = sb.meshes( `${key} shroud`, tags );
			sideGroup.add( ...ms );

		}

		// ---- weight stack ---------------------------------------------------------------
		const plateY0 = ( i ) => S.bottom + ( S.plates - i ) * S.t; // bottom of plate i (1 = top)
		const plateMid = ( i ) => plateY0( i ) + S.t / 2;
		const lifted = new THREE.Group();
		lifted.name = `${key} lifted set (head plate, stem, floating pulley, pin)`;
		sideGroup.add( lifted );
		const split = new SplitStack();
		{

			const dh = 0.012; // inboard strip carries the real pin hole
			const bodyShape = new THREE.Shape();
			// shape in (u, -z): built in local (x = u, y = -z) then laid flat; mirrored per side by the matrix
			const hw2 = S.w / 2, hl = S.l / 2;
			roundedPoly( [ [ - hw2, - hl, 0.004 ], [ hw2 - dh, - hl, 0 ], [ hw2 - dh, hl, 0 ], [ - hw2, hl, 0.004 ] ], 4 ).forEach( ( [ x, y ], k ) => ( k ? bodyShape.lineTo( x, y ) : bodyShape.moveTo( x, y ) ) );
			bodyShape.closePath();
			for ( const du of [ - S.rod, S.rod ] ) bodyShape.holes.push( G.circlePath( S.rodR + 0.0012, du, 0 ) );
			bodyShape.holes.push( G.circlePath( 0.0145, 0, 0 ) );
			const base = G.createPlateGeometry( bodyShape, { thickness: S.t - 0.0004, bevel: 0.0016, bevelSegments: 3, curveSegments: 20 } );
			// lay flat: shape x -> world inb*X, shape y -> world Z, thickness -> Y
			const lay = ( p ) => basis( p, U, V( 0, 0, 1 ), V( 0, - 1, 0 ).multiplyScalar( 1 ) );
			// basis(u, v, n) with u x v must point along n for a right-handed frame: fix handedness per side
			const layM = ( p ) => {

				const n = new THREE.Vector3().crossVectors( U, Z );
				return basis( p, U, Z, n );

			};

			void lay;
			const stripShape = new THREE.Shape();
			roundedPoly( [ [ - hl, - ( S.t - 0.0004 ) / 2, 0 ], [ hl, - ( S.t - 0.0004 ) / 2, 0 ], [ hl, ( S.t - 0.0004 ) / 2, 0 ], [ - hl, ( S.t - 0.0004 ) / 2, 0 ] ] ).forEach( ( [ x, y ], k ) => ( k ? stripShape.lineTo( x, y ) : stripShape.moveTo( x, y ) ) );
			stripShape.closePath();
			stripShape.holes.push( G.circlePath( 0.0058, 0, 0 ) );
			const strip = G.createPlateGeometry( stripShape, { thickness: dh, bevel: 0.0016, bevelSegments: 3, curveSegments: 24 } );
			const bush = G.revolveProfile( [ [ S.rodR + 0.0012, - 0.003 ], [ 0.0185, - 0.003 ], [ 0.0185, 0.0001 ], [ 0.0177, 0.0003 ], [ S.rodR + 0.0012, 0.0003 ] ], { segments: 32, closed: true, creaseAngle: 40 } );
			const labelU = 0.12; // numbers on the front face, toward the inboard edge
			for ( let i = 1; i <= S.plates; i ++ ) {

				const ym = plateMid( i );
				split.add( 'stack', base.clone(), i, layM( P( 0, ym, 0 ) ) );
				// strip: shape x -> world Z (front +), shape y -> Y, thickness -> inboard
				split.add( 'stack', strip.clone(), i, basis( P( hw2 - dh / 2, ym, 0 ), Z.clone().multiplyScalar( - inb ), Y, U ) );
				for ( const du of [ - S.rod, S.rod ] ) split.add( 'poly', bush.clone(), i, new THREE.Matrix4().makeTranslation( xs + inb * du, plateY0( i ) + S.t - 0.0004, 0 ) );
				const txt = String( plateLoad( i, units ) );
				const hgt = 0.0118, spc = 0.16;
				const [ ip, dp ] = txt.split( '.' );
				const wI = G.stencilTextWidth( ip, hgt, spc ), wD = dp ? G.stencilTextWidth( dp, hgt, spc ) : 0, gapD = dp ? 0.0046 : 0;
				const tot = wI + gapD + wD;
				const parts = [ [ ip, - tot / 2 + wI / 2 ] ];
				if ( dp ) parts.push( [ dp, tot / 2 - wD / 2 ] );
				const at = basis( P( labelU, ym, S.l / 2 + 0.00015 ), X, Y, Z );
				for ( const [ str, cx ] of parts ) for ( const s of G.stencilTextShapes( str, hgt, { weight: 1.3, spacing: spc, cx } ) ) {

					// shape x -> world +X (reads left to right from the front), y -> Y, thickness -> +Z
					const dg = G.createPlateGeometry( new THREE.Shape( s.outer ), { thickness: 0.0003, bevel: 0.00005, bevelSegments: 1, curveSegments: 4 } );
					split.add( 'digit', dg, i, at.clone() );

				}

				if ( dp ) {

					const dot = G.createPlateGeometry( G.roundedRectShape( 0.0021, 0.0021, 0.0007, 2 ), { thickness: 0.0003, bevel: 0.00005, bevelSegments: 1, curveSegments: 4 } );
					dot.translate( - tot / 2 + wI + gapD / 2, - hgt / 2 + 0.00105, 0 );
					split.add( 'digit', dot, i, at.clone() );

				}

			}

			const st = split.build( `${key} stack`, tags, S.plates );
			for ( const p of st.pairs ) {

				lifted.add( p.lifted );
				sideGroup.add( p.rest );

			}

			side.stackSplit = st;
			// head plate: brushed steel block with yellow rod grommets, selector stem, F on its stud
			const lb = new Bin();
			const headShape = G.roundedRectShape( S.w, S.l, 0.005, 4 );
			for ( const du of [ - S.rod, S.rod ] ) headShape.holes.push( G.circlePath( S.rodR + 0.0015, du, 0 ) );
			headShape.holes.push( G.circlePath( 0.0136, 0, 0 ) );
			lb.add( 'steel', G.createPlateGeometry( headShape, { thickness: S.headT, bevel: 0.0025, bevelSegments: 3, curveSegments: 20 } ), layM( P( 0, S.top1 + S.headT / 2, 0 ) ) );
			const grom = G.revolveProfile( [ [ S.rodR + 0.0015, - 0.002 ], [ 0.02, - 0.002 ], [ 0.02, 0.026 ], [ 0.018, 0.029 ], [ S.rodR + 0.0015, 0.029 ] ], { segments: 36, closed: true, creaseAngle: 40 } );
			for ( const du of [ - S.rod, S.rod ] ) lb.add( 'knob', grom.clone(), new THREE.Matrix4().makeTranslation( xs + inb * du, S.headTop, 0 ) );
			// stem
			const stemBot = plateMid( S.plates ) - 0.02;
			const stemTop = S.headTop + 0.012;
			lb.add( 'chrome', G.createSleeveGeometry( { radius: 0.0127, innerRadius: 0.0095, length: stemTop - stemBot, chamfer: 0.0008, segments: 32, center: false } ), new THREE.Matrix4().makeTranslation( xs, stemBot, 0 ) );
			const sHole = G.revolveProfile( [ [ 0, 0 ], [ 0.0058, 0 ], [ 0.0058, 0.0003 ], [ 0, 0.0003 ] ], { segments: 18 } );
			for ( let i = 1; i <= S.plates; i ++ ) lb.add( 'poly', sHole.clone(), onSurface( P( 0.0124, plateMid( i ), 0 ), U ) );
			// stem nut, threaded stud, F yoke base
			lb.add( 'zinc', G.createHexNutGeometry( { acrossFlats: 0.024, height: 0.012, boreRadius: 0.006 } ), new THREE.Matrix4().makeTranslation( xs, stemTop, 0 ) );
			const fBot = S.fY - ( D.flt.od / 2 + 0.03 );
			lb.add( 'chrome', G.createChamferedCylinderGeometry( { radius: 0.0078, length: fBot - stemTop - 0.012, chamfer: 0.001, segments: 24, center: false } ), new THREE.Matrix4().makeTranslation( xs, stemTop + 0.012, 0 ) );
			lb.add( 'zinc', G.createHexNutGeometry( { acrossFlats: 0.024, height: 0.01, boreRadius: 0.0075 } ), new THREE.Matrix4().makeTranslation( xs, fBot - 0.012, 0 ) );
			// yellow selector tag on the head plate front (plastic insert, no text)
			lb.add( 'knob', G.createBevelBoxGeometry( { width: 0.06, height: 0.016, depth: 0.004, radius: 0.0018 } ), new THREE.Matrix4().makeTranslation( xs - inb * 0.09, S.top1 + S.headT / 2, S.l / 2 + 0.0015 ) );
			for ( const m of lb.meshes( `${key} head plate`, tags, { cableIgnore: true } ) ) lifted.add( m );
			// floating pulley: round covers + a yoke tail down to the stud
			const Rf = D.flt.od / 2 + 0.007;
			const fo = [];
			for ( let i = 0; i <= 40; i ++ ) {

				const a = - Math.PI / 2 + 0.55 + ( i / 40 ) * ( Math.PI * 2 - 1.1 );
				fo.push( [ Rf * Math.cos( a ), Rf * Math.sin( a ) ] );

			}

			fo.push( [ - 0.016, - ( Rf + 0.022 ) ], [ 0.016, - ( Rf + 0.022 ) ] );
			const fg = createPulley( { name: `${key} F floating pulley`, od: D.flt.od, width: D.flt.w, cableDiameter: D.cable.d, housing: 'plates', housingGap: 0.004, plateThickness: 0.1875 * I, plateOutline: fo, slots: { sheave: 'sheaves', seal: 'rubber', hardware: 'hardware', housing: 'frame' } } );
			placePulley( fg, P( 0, S.fY, 0 ), Z, Y );
			for ( const m of fg.children ) if ( m.userData.housingSide === 1 && cutaway ) m.visible = false;
			lifted.add( fg );
			// yoke block between the covers at the bottom
			const yb = new Bin();
			yb.add( 'plate', G.createBevelBoxGeometry( { width: 0.032, height: 0.018, depth: 2 * zHalf, radius: 0.003 } ), new THREE.Matrix4().makeTranslation( xs, fBot + 0.009, 0 ) );
			for ( const m of yb.meshes( `${key} F yoke`, tags, { cableIgnore: false } ) ) lifted.add( m );

		}

		// selector pin (from the inboard face into the stem), lives in the lifted group
		const pinGroup = new THREE.Group();
		pinGroup.name = `${key} selector pin`;
		{

			const pb = new Bin();
			const prof = ( pts2 ) => G.revolveProfile( pts2, { segments: 28, creaseAngle: 40 } );
			const xf = S.w / 2; // shaft reaches the stem centre
			pb.add( 'chrome', prof( [ [ 0, - xf ], [ 0.0047, - xf ], [ 0.00555, - xf + 0.003 ], [ 0.00555, 0.004 ], [ 0, 0.004 ] ] ) );
			pb.add( 'chrome', prof( [ [ 0, 0.003 ], [ 0.0105, 0.003 ], [ 0.0115, 0.0045 ], [ 0.0115, 0.008 ], [ 0, 0.008 ] ] ) );
			pb.add( 'knob', prof( [ [ 0, 0.008 ], [ 0.0125, 0.008 ], [ 0.0145, 0.012 ], [ 0.0148, 0.034 ], [ 0.0135, 0.042 ], [ 0.008, 0.0455 ], [ 0, 0.046 ] ] ) );
			pb.add( 'cap', prof( [ [ 0, 0.046 ], [ 0.006, 0.046 ], [ 0.006, 0.066 ], [ 0.004, 0.07 ], [ 0, 0.07 ] ] ) );
			pinGroup.add( ...pb.meshes( `${key} selector pin`, tags, { cableIgnore: true } ) );
			pinGroup.quaternion.setFromUnitVectors( Y, U );

		}

		lifted.add( pinGroup );

		// ---- carriage -------------------------------------------------------------------
		// group origin = swivel axis at the pulley centre height (A); local axes = world axes
		const carriage = new THREE.Group();
		carriage.name = `${key} carriage`;
		sideGroup.add( carriage );
		const housing = new THREE.Group(); // turns about local +Y
		housing.name = `${key} swivel housing`;
		carriage.add( housing );
		{

			const cb = new Bin();
			const L = ( u, y, z = 0 ) => V( inb * ( u - D.uA ), y, z ); // carriage local from tower u
			const rw = D.rail.w / 2, rd = D.rail.d / 2, gap = 0.003, pt = 0.008;
			const yTop = 0.09, yBot = - 0.06, H = yTop - yBot;
			const cy = ( yTop + yBot ) / 2;
			// clamp: front/back plates + inboard/outboard plates around the rail
			cb.add( 'frame', G.createBevelBoxGeometry( { width: 2 * ( rw + gap + pt ), height: H, depth: pt, radius: 0.0025 } ), new THREE.Matrix4().makeTranslation( L( D.uR, 0 ).x, cy, rd + gap + pt / 2 ) );
			cb.add( 'frame', G.createBevelBoxGeometry( { width: 2 * ( rw + gap + pt ), height: H, depth: pt, radius: 0.0025 } ), new THREE.Matrix4().makeTranslation( L( D.uR, 0 ).x, cy, - ( rd + gap + pt / 2 ) ) );
			for ( const s of [ - 1, 1 ] ) cb.add( 'frame', G.createBevelBoxGeometry( { width: pt, height: H, depth: 2 * ( rd + gap ), radius: 0.002 } ), new THREE.Matrix4().makeTranslation( L( D.uR + s * ( rw + gap + pt / 2 ), 0 ).x, cy, 0 ) );
			// UHMW liners
			for ( const s of [ - 1, 1 ] ) {

				cb.add( 'poly', G.createBevelBoxGeometry( { width: 2 * rw - 0.008, height: H - 0.016, depth: gap, radius: 0.0008 } ), new THREE.Matrix4().makeTranslation( L( D.uR, 0 ).x, cy, s * ( rd + gap / 2 ) ) );
				cb.add( 'poly', G.createBevelBoxGeometry( { width: gap, height: H - 0.016, depth: 2 * rd - 0.01, radius: 0.0008 } ), new THREE.Matrix4().makeTranslation( L( D.uR + s * ( rw + gap / 2 ), 0 ).x, cy, 0 ) );

			}

			// clamp bolts (front face, 4) + side bolts
			for ( const sy of [ yBot + 0.014, yTop - 0.014 ] ) for ( const su of [ - 1, 1 ] ) bolt( cb, V( L( D.uR, 0 ).x + su * inb * ( rw + gap + pt - 0.007 ), sy, rd + gap + pt ), Z, V( L( D.uR, 0 ).x + su * inb * ( rw + gap + pt - 0.007 ), sy, - ( rd + gap + pt ) ) );
			// pop-pin: boss on the front plate, plunger into the hole, yellow knob
			const pinY = D.holes.pinUp;
			const bossZ = rd + gap + pt;
			const prof = ( pts2, seg = 28 ) => G.revolveProfile( pts2, { segments: seg, creaseAngle: 40 } );
			const toZ = onSurface( V( L( D.uR, 0 ).x, pinY, 0 ), Z );
			cb.add( 'chrome', prof( [ [ 0, rd - D.rail.wall - 0.006 ], [ 0.0047, rd - D.rail.wall - 0.006 ], [ 0.0052, rd - D.rail.wall - 0.004 ], [ 0.0052, bossZ + 0.004 ], [ 0, bossZ + 0.004 ] ] ), toZ.clone() );
			cb.add( 'frame', prof( [ [ 0, bossZ ], [ 0.0155, bossZ ], [ 0.0165, bossZ + 0.002 ], [ 0.0165, bossZ + 0.03 ], [ 0.0145, bossZ + 0.033 ], [ 0, bossZ + 0.033 ] ], 32 ), toZ.clone() );
			cb.add( 'chrome', prof( [ [ 0, bossZ + 0.033 ], [ 0.005, bossZ + 0.033 ], [ 0.005, bossZ + 0.042 ], [ 0, bossZ + 0.042 ] ] ), toZ.clone() );
			cb.add( 'knob', prof( [ [ 0, bossZ + 0.042 ], [ 0.016, bossZ + 0.042 ], [ 0.0185, bossZ + 0.046 ], [ 0.0185, bossZ + 0.062 ], [ 0.016, bossZ + 0.068 ], [ 0.008, bossZ + 0.0705 ], [ 0, bossZ + 0.071 ] ], 36 ), toZ.clone() );
			// inboard arm: two lugs from the clamp to the swivel axis; top one is a hollow bushing (cable through it)
			const armU0 = D.uR + rw + gap + pt;
			const armLen = D.uA - armU0;
			for ( const [ y, h ] of [ [ 0.081, 0.018 ], [ - 0.097, 0.016 ] ] ) {

				const shp = new THREE.Shape();
				roundedPoly( [ [ 0, - 0.022, 0 ], [ armLen + 0.02, - 0.022, 0.0215 ], [ armLen + 0.02, 0.022, 0.0215 ], [ 0, 0.022, 0 ] ], 8 ).forEach( ( [ a, b ], k ) => ( k ? shp.lineTo( a, b ) : shp.moveTo( a, b ) ) );
				shp.closePath();
				shp.holes.push( G.circlePath( y > 0 ? 0.0105 : 0.0075, armLen, 0 ) );
				const g = G.createPlateGeometry( shp, { thickness: h, bevel: 0.0015, bevelSegments: 2, curveSegments: 20 } );
				// shape x -> inboard, shape y -> -Z ... thickness -> Y
				const ux = V( inb, 0, 0 ), vz = V( 0, 0, - 1 );
				const n = new THREE.Vector3().crossVectors( ux, vz );
				const m = basis( V( L( armU0, 0 ).x, y, 0 ), ux, vz, n );
				cb.add( 'frame', g, m );

			}

			// top bushing (bronze-free: zinc) with a 14 mm bore on the axis
			cb.add( 'zinc', G.createSleeveGeometry( { radius: 0.0135, innerRadius: 0.0072, length: 0.03, chamfer: 0.001, segments: 32, center: false } ), new THREE.Matrix4().makeTranslation( 0, 0.068, 0 ) );
			// lower knuckle pin
			cb.add( 'chrome', G.createChamferedCylinderGeometry( { radius: 0.0072, length: 0.068, chamfer: 0.001, segments: 24, center: false } ), new THREE.Matrix4().makeTranslation( 0, - 0.112, 0 ) );
			cb.add( 'zinc', G.createHexNutGeometry( { acrossFlats: 0.019, height: 0.009, boreRadius: 0.006 } ), new THREE.Matrix4().makeTranslation( 0, - 0.114, 0 ) );
			// lower strand anchor: tab under the outboard side plate + threaded terminal
			const tabU = D.uB;
			cb.add( 'frame', G.createBevelBoxGeometry( { width: Math.abs( L( D.uR - rw - gap - pt, 0 ).x - L( tabU - 0.012, 0 ).x ), height: 0.01, depth: 0.03, radius: 0.002 } ), new THREE.Matrix4().makeTranslation( ( L( D.uR - rw - gap - pt, 0 ).x + L( tabU - 0.012, 0 ).x ) / 2, yBot - 0.005, 0 ) );
			// the threaded terminal is swaged onto the cable end itself: excluded from cable clearance
			const tb = new Bin();
			tb.add( 'zinc', G.createHexNutGeometry( { acrossFlats: 0.017, height: 0.008, boreRadius: 0.005 } ), new THREE.Matrix4().makeTranslation( L( tabU, 0 ).x, yBot - 0.018, 0 ) );
			tb.add( 'chrome', G.createChamferedCylinderGeometry( { radius: 0.0052, length: D.carriage.anchorDown + yBot - 0.004, chamfer: 0.0008, segments: 20, center: false } ), new THREE.Matrix4().makeTranslation( L( tabU, 0 ).x, - D.carriage.anchorDown + 0.001, 0 ) );
			carriage.add( ...cb.meshes( `${key} carriage`, tags, { carriagePart: true } ) );
			carriage.add( ...tb.meshes( `${key} cable terminal`, tags, { cableIgnore: true } ) );

			// swivel housing (local frame: x = facing, y = up, z = axle); built facing +X, turned by yaw
			const hb = new Bin();
			const rS = D.small.r;
			const Rh = D.small.od / 2 + 0.014;
			const zp = D.small.w / 2 + 0.004; // inner face of a side plate
			const hpt = 0.005;
			const ho = circlePts( Rh, 60, 0, 0, ( a ) => {

				// bulge toward the back-bottom (the knuckle ear)
				const d = Math.atan2( Math.sin( a - 1.25 * Math.PI ), Math.cos( a - 1.25 * Math.PI ) );
				return Rh + 0.026 * Math.pow( Math.max( 0, Math.cos( d ) ), 2.5 ); // one smooth lobe (D-shaped housing)

			} );
			const hOutline = ho.map( ( [ x, y ] ) => [ x + rS, y ] ); // pulley centre at x = rS from the axis
			for ( const s of [ - 1, 1 ] ) {

				if ( s === 1 && cutaway ) continue;
				const shp = new THREE.Shape();
				hOutline.forEach( ( [ x, y ], k ) => ( k ? shp.lineTo( x, y ) : shp.moveTo( x, y ) ) );
				shp.closePath();
				shp.holes.push( G.circlePath( 0.006, rS, 0 ) );
				const g = G.createPlateGeometry( shp, { thickness: hpt, bevel: 0.0012, bevelSegments: 2, curveSegments: 12 } );
				g.translate( 0, 0, s * ( zp + hpt / 2 ) );
				hb.add( s > 0 ? 'cover' : 'plate', g );

			}

			// top band between the plates (front-top arc, clear of the cable)
			{

				const pts = [];
				const a0 = 15 * D2R, a1 = 118 * D2R;
				for ( let i = 0; i <= 20; i ++ ) {

					const a = a0 + ( a1 - a0 ) * ( i / 20 );
					pts.push( [ rS + ( Rh - 0.0005 ) * Math.cos( a ), ( Rh - 0.0005 ) * Math.sin( a ) ] );

				}

				for ( let i = 20; i >= 0; i -- ) {

					const a = a0 + ( a1 - a0 ) * ( i / 20 );
					pts.push( [ rS + ( Rh - 0.0045 ) * Math.cos( a ), ( Rh - 0.0045 ) * Math.sin( a ) ] );

				}

				const shp = new THREE.Shape();
				pts.forEach( ( [ x, y ], k ) => ( k ? shp.lineTo( x, y ) : shp.moveTo( x, y ) ) );
				shp.closePath();
				hb.add( 'plate', G.createPlateGeometry( shp, { thickness: 2 * zp, bevel: 0.0006, bevelSegments: 1, curveSegments: 4 } ) );

			}

			// spacer bolts through the band region (two), knuckle barrel (rotating) on the axis
			for ( const a of [ 50 * D2R, 92 * D2R ] ) {

				const p = V( rS + ( Rh - 0.0068 ) * Math.cos( a ), ( Rh - 0.0068 ) * Math.sin( a ), 0 );
				hb.add( 'zinc', G.createChamferedCylinderGeometry( { radius: 0.004, length: 2 * zp, chamfer: 0, segments: 14 } ), new THREE.Matrix4().makeRotationX( Math.PI / 2 ).setPosition( p ) );
				for ( const s of [ - 1, 1 ] ) {

					if ( s === 1 && cutaway ) continue;
					hb.add( 'zinc', hw.button.clone(), onSurface( p.clone().setZ( s * ( zp + hpt ) ), V( 0, 0, s ) ) );

				}

			}

			hb.add( 'chrome', G.createSleeveGeometry( { radius: 0.0135, innerRadius: 0.0076, length: 0.044, chamfer: 0.0012, segments: 32, center: false } ), new THREE.Matrix4().makeTranslation( 0, - 0.088, 0 ) );
			// bridge from the barrel to the plates
			hb.add( 'plate', G.createBevelBoxGeometry( { width: 0.026, height: 0.016, depth: 2 * zp, radius: 0.003 } ), new THREE.Matrix4().makeTranslation( 0.013, - 0.077, 0 ) );
			housing.add( ...hb.meshes( `${key} swivel housing`, tags ) );
			// the swivel pulley (axle along local Z = housing axle)
			const cp = createPulley( { name: `${key} CP swivel pulley`, od: D.small.od, width: D.small.w, cableDiameter: D.cable.d, housing: 'none', housingGap: 0.004, boltSpan: zp + hpt, slots: { sheave: 'sheaves', seal: 'rubber', hardware: 'hardware', housing: 'frame' } } );
			cp.position.set( rS, 0, 0 );
			housing.add( cp );

		}

		// ---- handle: stop + ferrule on the cable end; carabiner + D-handle hang from the eye ----
		const stop = new THREE.Group();
		stop.name = `${key} cable stop`;
		const hang = new THREE.Group();
		hang.name = `${key} D-handle`;
		sideGroup.add( stop, hang );
		const eyeDrop = 0.062;
		{

			const sb = new Bin();
			const prof = ( pts2, seg = 28 ) => G.revolveProfile( pts2, { segments: seg, creaseAngle: 40 } );
			// local -Y = along the cable away from the pulley; origin = cable end (top of the stop)
			sb.add( 'rubber', prof( [ [ 0, - 0.03 ], [ 0.0105, - 0.03 ], [ 0.0135, - 0.026 ], [ 0.014, - 0.012 ], [ 0.0115, - 0.003 ], [ 0.006, 0 ], [ 0, 0 ] ] ) );
			sb.add( 'chrome', prof( [ [ 0, - 0.052 ], [ 0.005, - 0.052 ], [ 0.0058, - 0.049 ], [ 0.0058, - 0.03 ], [ 0, - 0.03 ] ], 20 ) );
			sb.add( 'chrome', new THREE.TorusGeometry( 0.0065, 0.0022, 10, 24 ), new THREE.Matrix4().makeRotationY( Math.PI / 2 ).setPosition( 0, - 0.0585, 0 ) );
			stop.add( ...sb.meshes( `${key} cable stop`, tags, { cableIgnore: true } ) );
			const hb = new Bin();
			// swivel eye + carabiner (stadium loop in the local YZ plane), origin = eye
			hb.add( 'chrome', prof( [ [ 0, - 0.024 ], [ 0.0052, - 0.024 ], [ 0.0062, - 0.02 ], [ 0.0062, - 0.006 ], [ 0.0052, - 0.003 ], [ 0, - 0.003 ] ], 20 ) );
			hb.add( 'chrome', new THREE.TorusGeometry( 0.0065, 0.0021, 10, 24 ), new THREE.Matrix4().setPosition( 0, - 0.029, 0 ) );
			{

				const top = - 0.03, bot = - 0.108, rr = 0.0115;
				const pts = [];
				for ( let k = 0; k <= 16; k ++ ) {

					const a = Math.PI + ( k / 16 ) * Math.PI;
					pts.push( V( 0, top - rr - rr * Math.sin( a ), rr * Math.cos( a ) ) );

				}

				for ( let k = 0; k <= 16; k ++ ) {

					const a = ( k / 16 ) * Math.PI;
					pts.push( V( 0, bot + rr - rr * Math.sin( a ), rr * Math.cos( a ) ) );

				}

				const curve = new THREE.CatmullRomCurve3( pts, true, 'centripetal' );
				hb.add( 'chrome', new THREE.TubeGeometry( curve, 80, 0.0032, 10, true ) );
				hb.add( 'chrome', G.createChamferedCylinderGeometry( { radius: 0.0036, length: 0.038, chamfer: 0.0008, segments: 14 } ), new THREE.Matrix4().makeTranslation( 0, ( top + bot ) / 2 - 0.004, - rr + 0.0012 ) );

			}

			// D-handle: steel D loop in the local XY plane, rubber grip on the flat
			{

				const yA = - 0.112, yG = - 0.25, hwG = 0.068;
				const pts = [];
				for ( let k = 0; k <= 24; k ++ ) {

					const a = ( k / 24 ) * Math.PI; // 0 .. pi, around the top
					pts.push( V( hwG * Math.cos( a ), yG + ( yA - yG ) * Math.pow( Math.sin( a ), 0.7 ), 0 ) );

				}

				const loop = [ ...pts, V( - hwG, yG, 0 ), ...dense( [ V( - hwG, yG, 0 ), V( hwG, yG, 0 ) ], 0.01 ).slice( 1 ) ];
				hb.add( 'strap', createSweptTubeGeometry( { points: dense( loop, 0.006 ), width: 0.024, depth: 0.0032, radius: 0.0012, cornerSegments: 2, side: Z } ) );
				hb.add( 'grip', roundTube( dense( [ V( - hwG + 0.012, yG, 0 ), V( hwG - 0.012, yG, 0 ) ], 0.008 ), 0.0165, 28 ) );
				for ( const s of [ - 1, 1 ] ) hb.add( 'cap', G.createSleeveGeometry( { radius: 0.0175, innerRadius: 0.0056, length: 0.006, chamfer: 0.0015, segments: 28, axis: 'x' } ), new THREE.Matrix4().makeTranslation( s * ( hwG - 0.009 ), yG, 0 ) );
				// ring at the apex
				hb.add( 'chrome', new THREE.TorusGeometry( 0.0095, 0.0028, 10, 24 ), new THREE.Matrix4().makeRotationY( Math.PI / 2 ).setPosition( 0, yA + 0.004, 0 ) );

			}

			hang.add( ...hb.meshes( `${key} D-handle`, tags, { cableIgnore: true, handlePart: true } ) );

		}

		// skeleton of the handle (local, centre-line points + tube radius) for clearance checks
		side.handleSkeleton = [];
		{

			const add = ( p, r ) => side.handleSkeleton.push( { p, r } );
			for ( let k = 0; k <= 10; k ++ ) add( V( 0, - 0.03 - 0.078 * k / 10, 0.0115 ), 0.0035 );
			for ( let k = 0; k <= 24; k ++ ) {

				const a = ( k / 24 ) * Math.PI;
				add( V( 0.068 * Math.cos( a ), - 0.25 + 0.138 * Math.pow( Math.sin( a ), 0.7 ), 0 ), 0.0056 );

			}

			for ( let k = 0; k <= 10; k ++ ) add( V( - 0.056 + 0.112 * k / 10, - 0.25, 0 ), 0.0165 );

		}

		// ---- route + rig ------------------------------------------------------------------
		const rS = D.small.r;
		const nodeCP = { type: 'pulley', name: `${key} CP`, centre: V(), axis: Z.clone(), radius: rS, moves: 'carriage', sense: 1 };
		const nodes = [
			{ type: 'anchor', name: `${key} handle end`, point: V(), moves: 'handle' },
			nodeCP,
			{ type: 'pulley', name: `${key} T`, centre: P( D.uT, D.yT ), axis: Z.clone(), radius: rS },
			{ type: 'pulley', name: `${key} H-in`, centre: P( D.uHin, D.yH ), axis: Z.clone(), radius: D.head.r },
			{ type: 'pulley', name: `${key} F`, centre: P( 0, S.fY ), axis: Z.clone(), radius: D.flt.r, moves: 'stack' },
			{ type: 'pulley', name: `${key} H-out`, centre: P( D.uHout, D.yH ), axis: Z.clone(), radius: D.head.r },
			{ type: 'pulley', name: `${key} B1`, centre: P( D.uB1, D.yB ), axis: Z.clone(), radius: rS },
			{ type: 'pulley', name: `${key} B2`, centre: P( D.uB2, D.yB ), axis: Z.clone(), radius: rS },
			{ type: 'anchor', name: `${key} carriage lower anchor`, point: P( D.uB, carriageY( 1 ) - D.carriage.anchorDown ), moves: 'carriage' },
		];
		// senses from a contact point + travel direction (handle -> far end)
		const sn = ( n, contact, dir ) => { n.sense = senseFor( n.centre, n.axis, contact, dir ); };
		sn( nodes[ 2 ], P( D.uA, D.yT ), Y );
		sn( nodes[ 3 ], P( D.uHin, D.yRun ), U.clone().negate() );
		sn( nodes[ 4 ], P( 0, S.fY - D.flt.r ), U.clone().negate() );
		sn( nodes[ 5 ], P( D.uHout, D.yRun ), U.clone().negate() );
		sn( nodes[ 6 ], P( D.uB1, D.yB - rS ), U );
		sn( nodes[ 7 ], P( D.uB2, D.yB - rS ), U );
		side.nodes = nodes;
		side.nodeCP = nodeCP;
		side.P = P;
		side.U = U;

		// swivel geometry: facing f (horizontal), axle a = f x Y ... chosen so the sense is constant
		const yawLimit = D.swivel / 2;
		const facing = ( yawDeg ) => {

			const y = THREE.MathUtils.clamp( yawDeg, - yawLimit, yawLimit ) * D2R;
			return V( inb * Math.cos( y ), 0, Math.sin( y ) );

		};

		const A0 = P( D.uA, carriageY( 1 ) ); // swivel axis point at hole 1
		const restCP = ( f ) => A0.clone().addScaledVector( f, rS ); // CP centre at hole 1 for facing f
		const handleRest = ( f ) => restCP( f ).addScaledVector( f, D.carriage.restLocal[ 0 ] ).addScaledVector( Y, D.carriage.restLocal[ 1 ] );
		const axleOf = ( f ) => new THREE.Vector3().crossVectors( f, Y ).normalize();
		// initial facing: the sense of CP is fixed by the geometry (cable arrives from above at the axis,
		// travelling up from the handle side); with the axle = f x Y it is the same for every yaw
		{

			const f = facing( 0 );
			nodeCP.centre.copy( restCP( f ) );
			setNodeAxis( nodeCP, axleOf( f ) );
			nodeCP.sense = senseFor( nodeCP.centre, nodeCP.axis, A0, Y );
			nodes[ 0 ].point.copy( handleRest( f ) );

		}

		const rig = createRouteRig( {
			nodes,
			restOffsets: {},
			ratio: 2,
			cable: { radius: D.cable.d / 2, radialSegments: 10, arcSegments: 20, reference: Z, bounds: new THREE.Sphere( P( 0.1, 1.15, 0.2 ), 2.4 ) },
			maxLift: D.travel / 2 + 0.05,
		} );
		finishTag( rig.cable.mesh, 'cable', { seed: 1, params: { radius: D.cable.d / 2 } } );
		rig.cable.mesh.name = `${key} cable`;
		sideGroup.add( rig.cable.mesh );
		side.rig = rig;

		// live state
		const st = { hole: 13, pull: 0, yaw: 55, pitch: 0, plate: 6, lift: 0, travel: 0 };
		side.state = st;
		const _f = V(), _d = V(), _off = { handle: V(), carriage: V() }, _anchor = V(), _cdir = V(), _eye = V(), _hd = V();
		const _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
		const down = V( 0, - 1, 0 );

		function apply() {

			const f = _f.copy( facing( st.yaw ) );
			const a = axleOf( f );
			const dy = carriageY( st.hole ) - carriageY( 1 );
			// swivel pulley: centre from the hole-1 rest frame for this facing, axle turns with the housing
			nodeCP.centre.copy( restCP( f ) );
			setNodeAxis( nodeCP, a );
			nodes[ 0 ].point.copy( handleRest( f ) );
			const p = THREE.MathUtils.clamp( st.pitch, D.pitchRange[ 0 ], D.pitchRange[ 1 ] ) * D2R;
			_d.copy( f ).multiplyScalar( Math.cos( p ) ).addScaledVector( Y, Math.sin( p ) );
			_off.carriage.set( 0, dy, 0 );
			// the line of pull is fixed, so stop the handle where it would meet the floor or the cross-member
			// (grips hang 0.11 m under it): the handle tip reaches ~0.30 m past the cable end once pulled
			let t = st.pull * D.travel;
			const hy = nodes[ 0 ].point.y + dy, tip = 0.3;
			if ( _d.y > 1e-6 ) t = Math.min( t, Math.max( 0, ( D.reach.top - hy - _d.y * tip ) / _d.y ) );
			else if ( _d.y < - 1e-6 ) t = Math.min( t, Math.max( 0, ( D.reach.floor - hy - _d.y * tip ) / _d.y ) );
			st.travel = t;
			_off.handle.set( 0, dy, 0 ).addScaledVector( _d, t );
			const s = rig.set( _off );
			st.lift = s.lift;
			// carriage + housing
			carriage.position.copy( P( D.uA, carriageY( st.hole ) ) );
			housing.quaternion.setFromAxisAngle( Y, Math.atan2( - f.z, f.x ) ); // turn about the swivel axis only (X -> f)
			// housing local frame: x = facing, y = up, z = x cross y (= -axle); the pulley group axle is local z
			// stop on the cable end, aligned with the last run (pulley -> handle)
			const first = s.path.pieces[ 0 ];
			_anchor.copy( first.a );
			_cdir.copy( first.a ).sub( first.b ).normalize();
			stop.position.copy( _anchor );
			stop.quaternion.setFromUnitVectors( down, _cdir );
			_eye.copy( _anchor ).addScaledVector( _cdir, eyeDrop );
			// hang direction: gravity at rest, the cable direction once pulled; lies on the floor if too low
			const w = THREE.MathUtils.smoothstep( st.pull, 0, 0.05 );
			_hd.copy( down ).lerp( _cdir, w ).normalize();
			const reach = 0.27;
			const yMin = 0.022;
			if ( _eye.y + _hd.y * reach < yMin ) {

				// swing toward the facing direction until the grip rests on the floor
				const c = THREE.MathUtils.clamp( ( _eye.y - yMin ) / reach, - 1, 1 );
				const ang = Math.acos( c );
				_hd.copy( down ).multiplyScalar( Math.cos( ang ) ).addScaledVector( f, Math.sin( ang ) ).normalize();

			}

			hang.position.copy( _eye );
			// local -Y along the hang direction, local X along the pulley axle (grip parallel to it)
			const yAx = _hd.clone().negate();
			let xAx = a.clone().addScaledVector( yAx, - a.dot( yAx ) );
			if ( xAx.lengthSq() < 1e-6 ) xAx = f.clone();
			xAx.normalize();
			const zAx = new THREE.Vector3().crossVectors( xAx, yAx );
			_m.makeBasis( xAx, yAx, zAx );
			_q.setFromRotationMatrix( _m );
			hang.quaternion.copy( _q );
			lifted.position.y = st.lift;
			return s;

		}

		function placePin() {

			pinGroup.position.copy( P( S.w / 2, plateMid( st.plate ), 0 ) );
			side.stackSplit.split( st.plate );

		}

		side.apply = apply;
		side.set = ( v = {} ) => {

			if ( v.carriageHeight !== undefined ) st.hole = THREE.MathUtils.clamp( Math.round( Number( v.carriageHeight ) || 1 ), 1, D.holes.count );
			if ( v.pull !== undefined ) st.pull = THREE.MathUtils.clamp( Number( v.pull ) || 0, 0, 1 );
			if ( v.pullDirection !== undefined ) st.yaw = THREE.MathUtils.clamp( Number( v.pullDirection ) || 0, - yawLimit, yawLimit );
			if ( v.pullPitch !== undefined ) st.pitch = THREE.MathUtils.clamp( Number( v.pullPitch ) || 0, D.pitchRange[ 0 ], D.pitchRange[ 1 ] );
			if ( v.selectedPlate !== undefined ) {

				st.plate = THREE.MathUtils.clamp( Math.round( Number( v.selectedPlate ) || 1 ), 1, S.plates );
				placePin();

			}

			const s = apply();
			return { ...st, length: s.length, lift: s.lift };

		};

		side.handleWorld = () => side.handleSkeleton.map( ( k ) => ( { p: k.p.clone().applyMatrix4( hang.matrixWorld ), r: k.r } ) );
		side.groups = { sideGroup, carriage, housing, lifted, stop, hang, pinGroup };
		side.pulleyGroups = pulleyGroups;
		side.carriageY = ( k ) => carriageY( k );
		side.pinWorld = () => {

			// pop-pin axis point at the rail front face and the hole centre it should be in
			const y = carriageY( st.hole ) + D.holes.pinUp;
			return { pin: P( D.uR, y, D.rail.d / 2 ), hole: P( D.uR, carriageY( st.hole ) + D.holes.pinUp, D.rail.d / 2 ) };

		};

		sides[ key ] = side;
		return side;

	}

	buildSide( 'L', 1 );
	buildSide( 'R', - 1 );

	// ===================================================================================
	// merged static meshes
	// ===================================================================================
	const frameMeshes = frame.meshes( 'frame', tags );
	body.add( ...frameMeshes );
	const coverMeshes = covers.meshes( 'covers', tags );
	if ( coverMeshes.length ) body.add( ...coverMeshes );

	// centre the footprint on X/Z (analytic: X is symmetric; Z from the layout)
	const zFront = Math.max( D.grip.reach + D.grip.r + 0.0045, D.zF + 0.055 + 0.005 );
	const zBack = D.zR - 0.06;
	body.position.z = - ( zFront + zBack ) / 2;
	root.userData.zShift = body.position.z;

	// ===================================================================================
	// live API
	// ===================================================================================
	const api = root.userData;
	for ( const k of [ 'L', 'R' ] ) {

		api[ `setCarriageHeight${k}` ] = ( v ) => sides[ k ].set( { carriageHeight: v } );
		api[ `setPull${k}` ] = ( v ) => sides[ k ].set( { pull: v } );
		api[ `setPullDirection${k}` ] = ( v ) => sides[ k ].set( { pullDirection: v } );
		api[ `setPullPitch${k}` ] = ( v ) => sides[ k ].set( { pullPitch: v } );
		api[ `setSelectedPlate${k}` ] = ( v ) => sides[ k ].set( { selectedPlate: v } );

	}

	api.setPullBoth = ( v ) => [ sides.L.set( { pull: v } ), sides.R.set( { pull: v } ) ];
	api.setSide = ( k, v ) => sides[ k === 'R' || k === 'right' ? 'R' : 'L' ].set( v );
	api.sides = sides;
	api.frameMeshes = frameMeshes;
	api.dims = { ...D };
	api.cableRoute = {
		ratio: '2:1',
		perSide: [ 'handle', 'CP swivel', 'T rail-top', 'H-in head', 'F floating', 'H-out head', 'B1 base', 'B2 rail-foot', 'carriage anchor' ],
		pulleys: 7,
		restLength: sides.L.rig.restLength,
	};

	for ( const k of [ 'L', 'R' ] ) sides[ k ].set( {
		carriageHeight: o[ `carriageHeight${k}` ], pullDirection: o[ `pullDirection${k}` ], pullPitch: o[ `pullPitch${k}` ],
		selectedPlate: o[ `selectedPlate${k}` ], pull: o[ `pull${k}` ],
	} );

	return initFinish( root, meta, o.finish );

}
