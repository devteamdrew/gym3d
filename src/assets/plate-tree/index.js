// Plate tree, in the style of a commercial deluxe weight tree.
//
// One weldment: an asymmetric A-frame standing in the XY plane.
//   - tall upright (3"x3", left, -X), vertical, black end cap on top
//   - one bent 3"x3" tube on the right (+X): vertical short upright that bends into
//     the sloped bridge, butt-welded into the tall upright's inner face near the top
//   - H base: two 3"x2" feet running along Z (front-back) under the uprights, one 3"x2"
//     crossmember between them, black end caps, bolt-down tabs under each foot end
//     (1/4" plate, a lug with one hole each side of the foot), optional zinc anchor bolts
//   - 8 chrome horns (1.9" OD), 4 per face (+Z front, -Z back), each tilted up 10 deg,
//     with a black rubber bumper collar at the root and a domed end cap
//   - rippled weld beads at every welded tube joint
//
// Origin floor centre, Y up, +Z = front face, metres. Static geometry is merged per finish
// slot (frame, metal x2 (one per face: the turned-chrome shader needs one axis), rubber,
// plastic, hardware): 6 draw calls empty.
//
// Finishes go through the universal finish system (src/core/finish.js, CONVENTIONS.md
// "Finishes"): frame (platinum powder coat), metal (chrome horns), rubber (horn bumpers),
// plastic (end caps), hardware (anchor bolts). Loaded plates carry their own finish (iron-plates
// slots plate / insert / numbers) and follow the tree's house preset.
//
// Anchors: root.userData.anchors.plateHorns = one entry per horn, in the leg-press-45 "plate horn anchors" convention: { name: 'horn-1'..'horn-8', kind: 'storage', parent: null, start
// (axis point at the bumper collar face, plates load from here), end (where the end cap begins),
// axis (unit, start -> end), diameter: 0.05, sleeveDiameter, length } plus extras { face, level,
// root, tilt, maxPlate }. Horns 1-4 front (+Z), 5-8 back: tall-top, bend, tall-low, short-low.
//
// options.load: a preset name ('catalogue', 'heavy') or an array of 8 entries, one per horn
// (horn-1..8), each a plate or a list of plates, root first. A plate is a weight string with unit
// ('45lb', '20kg') or a number (kg). The plates are the real `iron-plates` asset, loaded on the
// plateHorns anchors through src/assets/_shared/plate-loading.js (loadOnto: flush from the bumper
// collar face, each horn's maxPlate and usable length enforced). options.plateDetail ('high' | 'low'
// | 'far', default 'high'), options.plateMaterial ('rubber' | 'urethane', default 'rubber').
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { createSweptTubeGeometry, bentPath, sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import { loadOnto } from '../_shared/plate-loading.js';
import meta from './meta.json';

const I = G.INCH;
const T11 = G.GAUGE[ 11 ];

/** Real-world dimensions (metres). Values are tagged SOURCE (published) or ESTIMATED. */
export const DIM = {
	width: 23 * I, depth: 29 * I, height: 39 * I,
	tube: 3 * I, // uprights + bridge, square
	foot: { w: 3 * I, h: 2 * I, x: 8.75 * I },
	// bolt-down tab: a plate under each foot end, wider than the foot, one hole in each side lug
	tab: { t: 0.25 * I, w: 5.5 * I, len: 3 * I, out: 0.25 * I, hole: 0.5 * I, holeX: 2.1 * I, r: 0.35 * I },
	cross: { w: 3 * I, h: 2 * I },
	capT: 0.004,
	bridge: { joinY: 0.91, angle: 25, bendR: 0.24 },
	horn: {
		d: 1.9 * I, // 48.26 mm
		length: 12 * I, // frame face to cap tip, along the axis
		tilt: 10, // deg up from horizontal
		collar: { od: 0.086, len: 0.044 },
		cap: { r: 0.0256, sleeve: 0.016, dome: 0.014 },
		// [ name, upright, height of the axis at the frame face ]
		levels: [ [ 'tall-top', 'tall', 0.92 ], [ 'bend', 'short', 0.60 ], [ 'tall-low', 'tall', 0.38 ], [ 'short-low', 'short', 0.255 ] ],
		// largest plate diameter (m) per horn with every horn loaded to its rating with the real
		// iron-plates (45 lb 432.1, 10 lb 255, 25 lb 320 mm)
		maxPlate: { 'tall-top': 0.625, bend: 0.354, 'tall-low': 0.505, 'short-low': 0.412 },
	},
};

export const DEFAULTS = { wear: 0.1, welds: true, anchorBolts: true, hornTilt: DIM.horn.tilt, load: null, plateDetail: 'high', plateMaterial: 'rubber', seed: 0 };

// Preview loads (horn order: 1 tall-top, 2 bend, 3 tall-low, 4 short-low; 5-8 the same on the back).
export const LOAD_PRESETS = {
	none: null,
	// as in the published product render: 5 / 10 / 45 / 25 lb
	catalogue: [ [ '5lb', '5lb', '5lb' ], [ '10lb', '10lb', '10lb' ], [ '45lb', '45lb', '45lb', '45lb', '45lb' ], [ '25lb', '25lb', '25lb', '25lb' ],
		[ '2.5lb', '2.5lb', '5lb' ], [ '10lb', '10lb' ], [ '45lb', '45lb', '45lb', '45lb' ], [ '25lb', '25lb', '25lb' ] ],
	// biggest plates each horn takes with every horn loaded, each horn full:
	// 5 real plates fill the 230.8 mm usable horn (45 lb 46.0, 25 lb 46.0, 10 lb 38.6 mm thick)
	heavy: [ [ '45lb', '45lb', '45lb', '45lb', '45lb' ], [ '10lb', '10lb', '10lb', '10lb', '10lb' ], [ '45lb', '45lb', '45lb', '45lb', '45lb' ], [ '25lb', '25lb', '25lb', '25lb', '25lb' ],
		[ '45lb', '45lb', '45lb', '45lb', '45lb' ], [ '10lb', '10lb', '10lb', '10lb', '10lb' ], [ '45lb', '45lb', '45lb', '45lb', '45lb' ], [ '25lb', '25lb', '25lb', '25lb', '25lb' ] ],
};

// ---------------------------------------------------------------------------------
const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
const UP = V( 0, 1, 0 );

/** Matrix that maps a +Y-axis part (base at y = 0) onto point p along unit axis d. */
function alongAxis( p, d ) {

	return new THREE.Matrix4().compose( p, new THREE.Quaternion().setFromUnitVectors( UP, d ), V( 1, 1, 1 ) );

}

class Bin {

	constructor() { this.map = new Map(); }

	add( key, geo, matrix ) {

		if ( matrix ) geo.applyMatrix4( matrix );
		for ( const k of Object.keys( geo.attributes ) ) if ( ! [ 'position', 'normal', 'uv' ].includes( k ) ) geo.deleteAttribute( k );
		if ( ! geo.index ) geo.setIndex( [ ...Array( geo.attributes.position.count ).keys() ] );
		if ( ! this.map.has( key ) ) this.map.set( key, [] );
		this.map.get( key ).push( geo );
		return geo;

	}

	/** tags[ key ] = [ slot, { seed, family, params }, name ] */
	meshes( tags ) {

		const out = [];
		for ( const [ key, list ] of this.map ) {

			const merged = mergeGeometries( list, false );
			list.forEach( ( g ) => g.dispose() );
			merged.computeBoundingBox();
			merged.computeBoundingSphere();
			const mesh = new THREE.Mesh( merged );
			finishTag( mesh, tags[ key ][ 0 ], tags[ key ][ 1 ] );
			mesh.name = tags[ key ][ 2 ] ?? key;
			mesh.castShadow = true;
			mesh.receiveShadow = true;
			out.push( mesh );

		}

		return out;

	}

}

/** Horn parts in the horn's own frame: axis +Y, y = 0 at the frame face (on the axis). */
function hornKit( tilt ) {

	const H = DIM.horn, r = H.d / 2, L = H.length, C = H.cap;
	const sink = ( H.collar.od / 2 ) * Math.tan( tilt ) + 0.002; // how far a tilted part must start inside the face
	const tubeEnd = L - C.dome - 0.004;
	const tube = G.revolveProfile( [ [ 0, - sink ], [ r, - sink ], [ r, tubeEnd - 0.0015 ], [ r - 0.0015, tubeEnd ], [ 0, tubeEnd ] ], { segments: 40 } );
	// rubber bumper collar: rounded outer edges, slightly crowned face
	const ro = H.collar.od / 2, ri = r + 0.0002, c0 = - sink, c1 = H.collar.len, e = 0.005;
	const collar = G.revolveProfile( [
		[ ri, c0 ], [ ro - e, c0 ], [ ro - e * 0.3, c0 + e * 0.3 ], [ ro, c0 + e ],
		[ ro, c1 - e ], [ ro - e * 0.3, c1 - e * 0.3 ], [ ro - e, c1 ], [ ri + 0.004, c1 ], [ ri, c1 - 0.002 ],
	], { segments: 40, closed: true, creaseAngle: 50 } );
	// domed end cap: a short sleeve over the tube end, then a near-hemispherical dome
	const s0 = L - C.dome - C.sleeve, s1 = L - C.dome;
	const prof = [ [ r - 0.001, s0 + 0.004 ], [ r + 0.0006, s0 ], [ C.r - 0.0008, s0 ], [ C.r, s0 + 0.0008 ], [ C.r, s1 ] ];
	for ( let k = 1; k <= 8; k ++ ) {

		const a = ( k / 8 ) * Math.PI / 2;
		prof.push( [ C.r * Math.cos( a ) * ( k === 8 ? 0 : 1 ), s1 + C.dome * Math.sin( a ) ] );

	}

	const cap = G.revolveProfile( prof, { segments: 40, creaseAngle: 45 } );
	return { tube, collar, cap, start: H.collar.len, end: s0, sink };

}

/** '45lb' | '20kg' | 20 (kg) -> { weight, units } (plate-loading item), or null. */
export function plateItem( w ) {

	if ( typeof w === 'number' ) return { weight: w, units: 'kg' };
	const m = /^([\d.]+)\s*(lbs?|kg)$/i.exec( String( w ).trim() );
	if ( ! m ) {

		console.warn( `plate-tree: unknown plate "${w}"` );
		return null;

	}

	return { weight: Number( m[ 1 ] ), units: m[ 2 ].toLowerCase().startsWith( 'lb' ) ? 'lb' : 'kg' };

}

/** Normalise a load entry to a list of plate-loading items. */
function plateList( entry ) {

	if ( entry == null || entry === 0 || entry === '' ) return [];
	const list = Array.isArray( entry ) ? entry : [ entry ];
	return list.map( plateItem ).filter( Boolean );

}

/**
 * @param {object} [options]
 * @param {string|object} [options.finish]   finish spec: preset name or per-slot patch (frame, metal, rubber, plastic, hardware)
 * @param {number}  [options.wear=0.1]       0..1 powder-coat edge wear
 * @param {boolean} [options.welds=true]     rippled weld beads at welded joints
 * @param {boolean} [options.anchorBolts=true] zinc floor anchor bolts in the 4 tabs
 * @param {number}  [options.hornTilt=10]    horn tilt, degrees up from horizontal
 * @param {string|Array} [options.load]      real plates: 'catalogue' | 'heavy' | 8-entry list (see header)
 * @param {string}  [options.plateDetail='high']  plate detail level ('high' | 'low' | 'far')
 * @param {string}  [options.plateMaterial='rubber'] 'rubber' | 'urethane'
 * @param {number}  [options.seed=0]
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options };
	const root = new THREE.Group();
	root.name = 'plate-tree';
	root.userData.options = o;
	const sd = o.seed * 17;
	const tilt = THREE.MathUtils.degToRad( o.hornTilt );

	const D = DIM, TB = D.tube, HT = TB / 2, F = D.foot, TAB = D.tab;
	const footY0 = TAB.t, footTop = TAB.t + F.h;
	const footLen = D.depth - 2 * TAB.out; // tube length, tabs stick out beyond each end
	const xTall = - F.x, xShort = F.x;

	const bin = new Bin();
	const weld = ( ring, seed = 0 ) => {

		if ( o.welds ) bin.add( 'frame', createWeldBeadGeometry( ring, { radius: 0.0034, ripple: 0.2, pitch: 0.0045, segments: 6, seed } ) );

	};

	/** A straight weld bead between two points (a flat loop there and back). */
	const weldLine = ( a, b, n ) => {

		if ( ! o.welds ) return;
		const k = 0.0005;
		bin.add( 'frame', createWeldBeadGeometry( [ a.clone().addScaledVector( n, k ), b.clone().addScaledVector( n, k ), b.clone().addScaledVector( n, - k ), a.clone().addScaledVector( n, - k ) ], { radius: 0.003, ripple: 0.2, pitch: 0.0042, segments: 5 } ) );

	};

	const tube = ( points, w, d, side, opt = {} ) => bin.add( 'frame', createSweptTubeGeometry( { points, width: w, depth: d, radius: 2 * T11, cornerSegments: 5, side, ...opt } ) );
	const plane = ( point, normal ) => ( { point, normal: normal.clone().normalize() } );

	// --- base: feet, crossmember, tabs, caps, anchor bolts ---------------------------------
	for ( const x of [ xTall, xShort ] ) {

		const y = footY0 + F.h / 2;
		tube( [ V( x, y, - footLen / 2 ), V( x, y, footLen / 2 ) ], F.w, F.h, V( 1, 0, 0 ), { capStart: true, capEnd: true } );
		for ( const sz of [ - 1, 1 ] ) {

			const zEnd = sz * footLen / 2;
			// end cap (plastic), on the tube end, facing out along Z
			const cap = G.createEndCapGeometry( { width: F.w, depth: F.h, radius: 2 * T11, wall: T11, thickness: D.capT, plug: 0.012 } );
			const m = new THREE.Matrix4().makeBasis( V( 1, 0, 0 ), V( 0, 0, sz ), V( 0, - sz, 0 ) ).setPosition( x, y, zEnd );
			bin.add( 'cap', cap, m );
			// bolt-down tab: a plate under the foot end, a lug with one hole each side of the foot
			const zc = zEnd + sz * ( TAB.out - TAB.len / 2 );
			const s = G.roundedRectShape( TAB.w, TAB.len, TAB.r, 6 );
			for ( const sx of [ - 1, 1 ] ) s.holes.push( G.circlePath( TAB.hole / 2, sx * TAB.holeX, 0 ) );
			const g = G.createPlateGeometry( s, { thickness: TAB.t, bevel: 0.0006, bevelSegments: 2, curveSegments: 16 } );
			bin.add( 'frame', g, new THREE.Matrix4().makeBasis( V( 1, 0, 0 ), V( 0, 0, - 1 ), V( 0, 1, 0 ) ).setPosition( x, TAB.t / 2, zc ) );
			for ( const sx of [ - 1, 1 ] ) {

				// fillet weld along each side of the foot where it sits on the tab
				const xs = x + sx * ( F.w / 2 + 0.0008 );
				weldLine( V( xs, footY0 + 0.0008, zEnd - sz * ( TAB.len - TAB.out - 0.004 ) ), V( xs, footY0 + 0.0008, zEnd - sz * 0.004 ), V( 0, 0, 1 ) );
				if ( o.anchorBolts ) {

					const p = V( x + sx * TAB.holeX, TAB.t, zc );
					const washer = G.createWasherGeometry( { outerDiameter: 1.0 * I, innerDiameter: 0.42 * I, thickness: 0.083 * I } );
					bin.add( 'hw', washer, new THREE.Matrix4().makeTranslation( p.x, p.y, p.z ) );
					const head = G.createHexBoltHeadGeometry( { acrossFlats: 0.5625 * I, height: 0.25 * I } );
					bin.add( 'hw', head, new THREE.Matrix4().makeRotationY( 0.4 + sz + sx * 0.7 + x * 3 ).setPosition( p.x, p.y + 0.083 * I, p.z ) );

				}

			}

		}

	}

	{

		const y = footY0 + D.cross.h / 2, x0 = xTall + F.w / 2, x1 = xShort - F.w / 2;
		tube( [ V( x0, y, 0 ), V( x1, y, 0 ) ], D.cross.w, D.cross.h, V( 0, 0, 1 ) );
		for ( const [ x, n ] of [ [ x0, V( 1, 0, 0 ) ], [ x1, V( - 1, 0, 0 ) ] ] ) weld( sectionRing( { origin: V( x, y, 0 ), dir: n, side: V( 0, 0, 1 ), width: D.cross.w, depth: D.cross.h, radius: 2 * T11, cornerSegments: 5 } ), x );

	}

	// --- tall upright ----------------------------------------------------------------------
	const topY = D.height - D.capT;
	tube( [ V( xTall, footTop, 0 ), V( xTall, topY, 0 ) ], TB, TB, V( 0, 0, 1 ), { capEnd: true } );
	bin.add( 'cap', G.createEndCapGeometry( { width: TB, depth: TB, radius: 2 * T11, wall: T11, thickness: D.capT, plug: 0.012 } ), new THREE.Matrix4().makeTranslation( xTall, topY, 0 ) );
	weld( sectionRing( { origin: V( xTall, footTop, 0 ), dir: UP, side: V( 0, 0, 1 ), width: TB, depth: TB, radius: 2 * T11, cornerSegments: 5 } ), 1 );

	// --- bent short upright + bridge -------------------------------------------------------
	const B = D.bridge, faceX = xTall + HT; // tall upright inner face
	const rise = ( xShort - faceX ) * Math.tan( THREE.MathUtils.degToRad( B.angle ) );
	const corner = V( xShort, B.joinY - rise, 0 );
	const path = bentPath( [ V( xShort, footTop, 0 ), corner, V( faceX, B.joinY, 0 ) ], B.bendR, 16 );
	const joinPlane = plane( V( faceX, 0, 0 ), V( 1, 0, 0 ) );
	tube( path, TB, TB, V( 0, 0, 1 ), { cutEnd: joinPlane } );
	weld( sectionRing( { origin: V( xShort, footTop, 0 ), dir: UP, side: V( 0, 0, 1 ), width: TB, depth: TB, radius: 2 * T11, cornerSegments: 5 } ), 2 );
	{

		const n = path.length, last = path[ n - 1 ], dir = last.clone().sub( path[ n - 2 ] ).normalize();
		weld( sectionRing( { origin: last, dir, side: V( 0, 0, 1 ), width: TB, depth: TB, radius: 2 * T11, cornerSegments: 5, plane: joinPlane } ), 3 );

	}

	/** Centre-line x of the bent tube at height y (the horns on it sit on its flat Z faces). */
	const shortX = ( y ) => {

		for ( let i = 1; i < path.length; i ++ ) {

			const a = path[ i - 1 ], b = path[ i ];
			if ( ( a.y - y ) * ( b.y - y ) <= 0 && a.y !== b.y ) return a.x + ( b.x - a.x ) * ( y - a.y ) / ( b.y - a.y );

		}

		return xShort;

	};

	// --- horns -----------------------------------------------------------------------------
	const kit = hornKit( tilt );
	const H = D.horn;
	const plateHorns = [];
	const hornBins = { front: new Bin(), back: new Bin() };
	let idx = 0;
	for ( const face of [ 'front', 'back' ] ) {

		const sz = face === 'front' ? 1 : - 1;
		const d = V( 0, Math.sin( tilt ), sz * Math.cos( tilt ) );
		for ( const [ level, upright, y ] of H.levels ) {

			idx ++;
			const x = upright === 'tall' ? xTall : shortX( y );
			const root0 = V( x, y, sz * HT ); // axis meets the frame face
			const m = alongAxis( root0, d );
			hornBins[ face ].add( 'chrome', kit.tube.clone(), m );
			bin.add( 'collar', kit.collar.clone(), m );
			bin.add( 'cap', kit.cap.clone(), m );
			const start = root0.clone().addScaledVector( d, kit.start ), end = root0.clone().addScaledVector( d, kit.end );
			plateHorns.push( {
				// leg-press-45 "plate horn anchors" convention
				name: `horn-${idx}`, kind: 'storage', parent: null,
				start, end, axis: d.clone(),
				diameter: 0.05, sleeveDiameter: H.d, length: start.distanceTo( end ),
				// plate-tree extras
				face, level, root: root0, tilt: o.hornTilt, maxPlate: H.maxPlate[ level ],
			} );

		}

	}

	// --- meshes ------------------------------------------------------------------------------
	const tags = {
		frame: [ 'frame', { seed: 1 + sd, params: { roughness: 0.46, sheen: 0.45, wear: o.wear } }, 'frame' ],
		collar: [ 'rubber', { seed: 5 + sd, params: { roughness: 0.62 } }, 'horn bumpers' ],
		cap: [ 'plastic', { seed: 6 + sd, params: { roughness: 0.5 } }, 'end caps' ],
		hw: [ 'hardware', { seed: 4 + sd }, 'anchor bolts' ],
	};
	for ( const m of bin.meshes( tags ) ) root.add( m );
	for ( const face of [ 'front', 'back' ] ) {

		const h = plateHorns.find( ( p ) => p.face === face );
		const axis = h.axis;
		const [ mesh ] = hornBins[ face ].meshes( { chrome: [ 'metal', { family: 'turned', seed: 7 + ( face === 'back' ? 1 : 0 ) + sd, params: { axis: axis.toArray(), origin: h.root.toArray() } }, `horns ${face}` ] } );
		root.add( mesh );

	}

	root.userData.anchors = { plateHorns };
	// --- plates (real iron-plates on the horn anchors, src/assets/_shared/plate-loading.js) -------
	// The plate groups are finished on their own (plate / insert / numbers); the tree's initFinish
	// below skips them and hands them its house preset (finish.js "Nested finishes").
	const load = typeof o.load === 'string' ? LOAD_PRESETS[ o.load ] ?? null : o.load;
	if ( Array.isArray( load ) ) {

		const map = {};
		plateHorns.forEach( ( h, i ) => {

			const list = plateList( load[ i ] );
			if ( list.length ) map[ h.name ] = list;

		} );
		const { results } = loadOnto( root, map, { detail: o.plateDetail, material: o.plateMaterial } );
		for ( const h of plateHorns ) {

			const r = results[ h.name ];
			h.loaded = r ? r.used : 0;
			if ( r && r.rejected.length ) console.warn( `plate-tree: ${h.name} (${( h.length * 1000 ).toFixed( 0 )} mm, maxPlate ${( h.maxPlate * 1000 ).toFixed( 0 )} mm) refused ${r.rejected.map( ( x ) => `${x.weight}${x.units} (${x.reason})` ).join( ', ' )}` );

		}

	}

	root.userData.dims = { width: D.width, depth: D.depth, height: D.height };
	return initFinish( root, meta, o.finish );

}
