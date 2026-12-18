// Commercial Power Rack, in the style of a commercial heavy-duty power rack.
//
// Frame: four 3"x3" 11 ga uprights, each ONE continuous tube with corner-cut
// J-hook slots (17 positions, 1 at the top; the notch bites through the
// numbered front/back face and ~0.6 in round onto the inner side face, with a
// J drop at its deep end), bold stencil-cut numbers, bolted "anvil" plates at
// every top joint, front/rear and side top crossmembers (side ones with
// under-slung grip handles), two base rails with base gussets welded to the rail
// and bolted to the upright, rear floor crossmember, rubber HDL foot slippers,
// lower side "logo" crossmembers, straight knurled pull-up on gusseted end
// plates, rear plate horns with collars, sliding band pegs, plastic end caps,
// fillet weld beads, and bolts / washers / nuts at every joint.
// Movable parts: a pair of J-cups (front uprights) and a pair of safety bar
// catches, each its own group so they can be re-hung by hole number.
//
// Origin floor centre, Y up, +Z front, metres. Static frame geometry is merged
// per finish slot (few draw calls); movable parts stay separate. Materials come
// from the shared finish system (src/core/finish.js): every mesh is tagged with
// a slot and initFinish() assigns the materials.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import meta from './meta.json';

const I = G.INCH;
const T11 = G.GAUGE[ 11 ];

/** Real-world dimensions (inches unless noted). Values are tagged SOURCE (published) or ESTIMATED. */
export const DIM = {
	height: 96,
	tube: 3, // uprights, rails, crossmembers: 3"x3"
	wall: T11 / I,
	spanX: 49, // upright outer faces, left to right
	spanZ: 45, // upright outer faces, front to back
	railLength: 55.5, // base rails incl. end caps = overall depth
	horn: { length: 8.0, diameter: 2.0 }, // plate horn stub beyond its mount plate
	// slot = J-hook notch at the inner corners. depth: into the numbered (front/back) face;
	// wrap: round the corner onto the inner side face; drop: the J at the notch's deep end.
	slot: { count: 17, first: 70, pitch: 2.4, height: 0.875, depth: 0.62, wrap: 0.6, dropWidth: 0.3, dropLength: 0.42 },
	number: { height: 1.0, weight: 1.35 },
	plate: 0.375, // anvil / gusset / base plates
	foot: { rubber: 0.375 },
	frontXmemberY: 91.5,
	sideXmemberY: 87.0,
	lowerXmember: { y: 14.5, width: 2.0, height: 4.0 },
	pullUp: { diameter: 1.25, y: 86.0, forward: 3.25 },
	bandPegY: 6.5,
};

export const DEFAULTS = {
	jcupHole: 6,
	safetyHole: 14,
	horns: true,
	bandPegs: true,
	pullUp: true,
	// colours / finishes: options.finish (see src/core/finish.js); frameColor kept as a shortcut
	frameColor: undefined,
	finish: undefined,
	// reserved toggles for accessories that are not modelled
	accessories: { landmine: false, trays: false, multiGripPullUp: false, storageBay: false },
};

// Finish slot per geometry bin key: [slot, tag options]
const SLOT_OF = {
	frame: [ 'frame', { seed: 1 } ],
	weld: [ 'frame', { seed: 2, params: { peel: 9, peelScale: 650 } } ],
	cavity: [ 'cavity', { seed: 3 } ],
	cut: [ 'cavity', { seed: 4 } ],
	zinc: [ 'hardware', { seed: 4 } ],
	screw: [ 'screws', { seed: 5 } ],
	rubber: [ 'rubber', { seed: 5 } ],
	cap: [ 'plastic', { seed: 6, params: { roughness: 0.55 } } ],
	uhmw: [ 'plastic', { seed: 8 } ],
	hornMetal: [ 'metal', { seed: 7, family: 'turned', params: { axis: [ 1, 0, 0 ] } } ],
	pegMetal: [ 'metal', { seed: 7, family: 'turned', params: { axis: [ 0, 0, 1 ] } } ],
	accent: [ 'accent', { seed: 10 } ],
};

// ---------------------------------------------------------------------------------
// small helpers

const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
const inch = ( a ) => a.map( ( v ) => v * I );

/** Matrix from an origin and a basis (u -> local X, v -> local Y, n -> local Z). */
function basis( o, u, v, n ) {

	return new THREE.Matrix4().makeBasis( u, v, n ).setPosition( o );

}

/** Matrix that stands a +Y part on a surface point p with outward normal nrm. */
function onSurface( p, nrm, spin = 0 ) {

	const y = nrm.clone().normalize();
	const ref = Math.abs( y.y ) > 0.9 ? V( 1, 0, 0 ) : V( 0, 1, 0 );
	const x = new THREE.Vector3().crossVectors( ref, y ).normalize();
	const z = new THREE.Vector3().crossVectors( x, y ).normalize();
	const m = basis( p, x, y, z );
	if ( spin ) m.multiply( new THREE.Matrix4().makeRotationY( spin ) );
	return m;

}

const polyShape = ( pts ) => {

	const s = new THREE.Shape();
	pts.forEach( ( [ x, y ], i ) => ( i ? s.lineTo( x * I, y * I ) : s.moveTo( x * I, y * I ) ) );
	s.closePath();
	return s;

};

/** Collects geometries per material key and merges them. */
class Bin {

	constructor() {

		this.map = new Map();

	}

	add( key, geo, matrix ) {

		if ( matrix ) {

			geo.applyMatrix4( matrix );
			if ( matrix.determinant() < 0 ) flipWinding( geo ); // a mirroring matrix inverts the winding

		}
		for ( const k of Object.keys( geo.attributes ) ) if ( ! [ 'position', 'normal', 'uv' ].includes( k ) ) geo.deleteAttribute( k );
		if ( ! geo.index ) geo.setIndex( [ ...Array( geo.attributes.position.count ).keys() ] );
		if ( ! this.map.has( key ) ) this.map.set( key, [] );
		this.map.get( key ).push( geo );
		return geo;

	}

	meshes( prefix, slots = SLOT_OF ) {

		const out = [];
		for ( const [ key, list ] of this.map ) {

			const merged = mergeGeometries( list, false );
			list.forEach( ( g ) => g.dispose() );
			merged.computeBoundingBox();
			merged.computeBoundingSphere();
			const mesh = new THREE.Mesh( merged );
			const [ slot, tag ] = slots[ key ] ?? SLOT_OF.frame;
			finishTag( mesh, slot, tag );
			mesh.name = `${prefix} (${key})`;
			mesh.castShadow = true;
			mesh.receiveShadow = true;
			out.push( mesh );

		}

		return out;

	}

}

// Shared hardware geometry (1/2" bolts), cloned per use.
function hardwareKit() {

	// light-weight versions: a rack carries ~150 fasteners
	const ring = ( od, id, th ) => G.revolveProfile( [ [ id / 2, 0 ], [ od / 2 - th * 0.25, 0 ], [ od / 2, th * 0.35 ], [ od / 2, th ], [ id / 2, th ] ], { segments: 20, closed: true, creaseAngle: 40 } );
	const head = G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.3125 * I } );
	const flatWasher = ring( 1.25 * I, 0.53 * I, 0.1 * I );
	const nut = G.createHexBoltHeadGeometry( { acrossFlats: 0.75 * I, height: 0.4375 * I } );
	const stub = G.createChamferedCylinderGeometry( { radius: 0.245 * I, length: 0.3 * I, chamfer: 0.04 * I, center: false, segments: 14 } );
	return { head, flatWasher, nut, stub };

}

// small deterministic random (per-bolt head rotation etc.)
function rng( seed ) {

	let x = seed >>> 0 || 1;
	return () => {

		x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
		return ( ( x >>> 0 ) % 100000 ) / 100000;

	};

}

/**
 * Centre-line polyline (2D, inches) with filleted bends -> closed outline of a bent
 * plate of thickness t (inner bend radius rIn). Used for the J-cup cradle.
 */
function bentPlateOutline( pts, t, rIn, seg = 8 ) {

	const P = pts.map( ( [ x, y ] ) => new THREE.Vector2( x, y ) );
	const rc = rIn + t / 2;
	const line = [ P[ 0 ].clone() ];
	for ( let i = 1; i < P.length - 1; i ++ ) {

		const d0 = P[ i ].clone().sub( P[ i - 1 ] ).normalize(), d1 = P[ i + 1 ].clone().sub( P[ i ] ).normalize();
		const th = Math.acos( THREE.MathUtils.clamp( d0.dot( d1 ), - 1, 1 ) );
		const tl = rc * Math.tan( th / 2 );
		const sgn = Math.sign( d0.x * d1.y - d0.y * d1.x ) || 1;
		const st = P[ i ].clone().addScaledVector( d0, - tl );
		const n0 = new THREE.Vector2( - d0.y, d0.x ).multiplyScalar( sgn );
		const C = st.clone().addScaledVector( n0, rc );
		const a0 = Math.atan2( st.y - C.y, st.x - C.x );
		for ( let k = 0; k <= seg; k ++ ) {

			const a = a0 + sgn * th * ( k / seg );
			line.push( new THREE.Vector2( C.x + rc * Math.cos( a ), C.y + rc * Math.sin( a ) ) );

		}

	}

	line.push( P[ P.length - 1 ].clone() );
	const L = [], R = [];
	for ( let i = 0; i < line.length; i ++ ) {

		const a = line[ Math.max( 0, i - 1 ) ], b = line[ Math.min( line.length - 1, i + 1 ) ];
		const d = b.clone().sub( a ).normalize();
		const n = new THREE.Vector2( - d.y, d.x );
		L.push( line[ i ].clone().addScaledVector( n, t / 2 ) );
		R.push( line[ i ].clone().addScaledVector( n, - t / 2 ) );

	}

	return [ ...L, ...R.reverse() ].map( ( v ) => [ v.x, v.y ] );

}

/** Rounded diamond (inches) centred on (cx, cy), half-diagonal h, corner radius r -> Vector2[] in metres. */
function roundedDiamond( cx, cy, h, r, seg = 4 ) {

	const out = [];
	const corners = [ [ 0, - h ], [ h, 0 ], [ 0, h ], [ - h, 0 ] ];
	for ( let k = 0; k < 4; k ++ ) {

		const [ x, y ] = corners[ k ];
		const d = r * Math.SQRT2; // pull the corner in, then arc round it
		const dir = new THREE.Vector2( - x, - y ).normalize();
		const c = new THREE.Vector2( x, y ).addScaledVector( dir, d );
		const mid = Math.atan2( y, x );
		for ( let i = 0; i <= seg; i ++ ) {

			const a = mid - Math.PI / 4 + ( Math.PI / 2 ) * ( i / seg );
			out.push( new THREE.Vector2( ( cx + c.x + r * Math.cos( a ) ) * I, ( cy + c.y + r * Math.sin( a ) ) * I ) );

		}

	}

	return out;

}

const circleShape = ( cx, cy, r, n = 16 ) => Array.from( { length: n }, ( _, i ) => new THREE.Vector2( ( cx + r * Math.cos( ( i / n ) * Math.PI * 2 ) ) * I, ( cy + r * Math.sin( ( i / n ) * Math.PI * 2 ) ) * I ) );

/** Reverse the triangle winding of an indexed geometry (a mirroring matrix inverts it). */
function flipWinding( g ) {

	const idx = g.index.array;
	for ( let i = 0; i < idx.length; i += 3 ) {

		const t = idx[ i + 1 ];
		idx[ i + 1 ] = idx[ i + 2 ];
		idx[ i + 2 ] = t;

	}

	g.index.needsUpdate = true;

}

// ---------------------------------------------------------------------------------

/**
 * @param {object} [options]
 * @param {number} [options.jcupHole=6]     slot number (1 = top) the J-cups hang in
 * @param {number} [options.safetyHole=14]  slot number for both safety bar catches
 * @param {string|object} [options.finish]  finish spec (preset name or per-slot patch, see src/core/finish.js)
 * @param {THREE.ColorRepresentation} [options.frameColor] shortcut for { frame: color }
 * @param {boolean} [options.horns=true]    rear plate-storage horns
 * @param {boolean} [options.bandPegs=true] sliding band pegs at the base
 * @param {boolean} [options.pullUp=true]   straight pull-up bar
 * @param {object}  [options.accessories]   { landmine, trays, multiGripPullUp, storageBay } - reserved, not modelled yet
 * @returns {THREE.Group}
 */
export function build( options = {} ) {

	const o = { ...DEFAULTS, ...options, accessories: { ...DEFAULTS.accessories, ...( options.accessories || {} ) } };
	const S = DIM.slot;
	const clampHole = ( h ) => Math.min( S.count, Math.max( 1, Math.round( h ) ) );
	const jcupHole = clampHole( o.jcupHole ), safetyHole = clampHole( o.safetyHole );
	for ( const [ k, v ] of Object.entries( o.accessories ) ) if ( v ) console.warn( `power-rack: accessory "${k}" is not modelled yet (reserved toggle)` );

	const root = new THREE.Group();
	root.name = 'power-rack';
	root.userData.options = { ...o, jcupHole, safetyHole };

	const hw = hardwareKit();
	const rand = rng( 7 );
	const frame = new Bin();

	/** Bolt head + flat washer on a surface; optional nut + thread stub on the far side. */
	function bolt( bin, p, n, far ) {

		const fw = 0.1 * I;
		bin.add( 'zinc', hw.flatWasher.clone(), onSurface( p, n ) );
		bin.add( 'zinc', hw.head.clone(), onSurface( p.clone().addScaledVector( n, fw ), n, rand() * Math.PI ) );
		if ( far ) {

			const fn = n.clone().negate();
			bin.add( 'zinc', hw.flatWasher.clone(), onSurface( far, fn ) );
			bin.add( 'zinc', hw.nut.clone(), onSurface( far.clone().addScaledVector( fn, fw ), fn, rand() * Math.PI ) );
			bin.add( 'zinc', hw.stub.clone(), onSurface( far.clone().addScaledVector( fn, fw + 0.4375 * I - 0.02 * I ), fn ) );

		}

	}

	/** Fillet weld bead along a world-space polyline (or closed loop), radius r (m). */
	function weld( bin, pts, r = 0.0026, closed = false ) {

		const curve = new THREE.CatmullRomCurve3( pts, closed, 'catmullrom', 0 );
		const len = curve.getLength();
		const g = new THREE.TubeGeometry( curve, Math.max( 2, Math.ceil( len / 0.003 ) ), r, 8, closed );
		bin.add( 'weld', g );
		if ( ! closed ) for ( const q of [ pts[ 0 ], pts[ pts.length - 1 ] ] ) bin.add( 'weld', new THREE.SphereGeometry( r, 8, 6 ), new THREE.Matrix4().makeTranslation( q.x, q.y, q.z ) );

	}

	/** Straight weld along a segment. */
	const weldLine = ( bin, a, b, r ) => weld( bin, [ a, a.clone().lerp( b, 0.5 ), b ], r );

	/**
	 * Flat plate from a 2D outline (inches) laid on a face.
	 * origin: point on the face (m) of outline (0,0); u, v: outline axes (unit); n: face normal (plate grows along n).
	 * Returns a mapper (a,b inches[, h]) -> world point on the plate's outer surface (h = inches above it).
	 */
	function plate( bin, key, pts, origin, u, v, n, thick = DIM.plate, holes = [], bevel = 0.04 ) {

		const shape = polyShape( pts );
		for ( const [ hx, hy, hr ] of holes ) shape.holes.push( G.circlePath( hr * I, hx * I, hy * I ) );
		const g = G.createPlateGeometry( shape, { thickness: thick * I, bevel: bevel * I, bevelSegments: 2, curveSegments: 16 } );
		const o2 = origin.clone().addScaledVector( n, thick * I / 2 );
		bin.add( key, g, basis( o2, u, v, n ) ); // Bin.add keeps the winding outward for mirroring bases
		return ( a, b, h = 0 ) => origin.clone().addScaledVector( u, a * I ).addScaledVector( v, b * I ).addScaledVector( n, ( thick + h ) * I );

	}

	// --- layout -----------------------------------------------------------------------
	const TB = DIM.tube, TH = TB / 2;
	const UX = DIM.spanX / 2 - TH, UZ = DIM.spanZ / 2 - TH; // upright centres (in)
	const railY0 = DIM.foot.rubber; // rail bottom (in)
	const railY1 = railY0 + TB;
	const uprightY0 = railY1 + DIM.plate;
	const capT = 0.004; // end cap plate (m)
	const uprightLen = DIM.height * I - capT - uprightY0 * I; // m
	const slotY = ( n ) => S.first - ( n - 1 ) * S.pitch; // notch centre (in, from floor)

	// --- uprights ---------------------------------------------------------------------
	const UPRIGHTS = [];
	for ( const sx of [ - 1, 1 ] ) for ( const sz of [ 1, - 1 ] ) UPRIGHTS.push( { sx, sz, x: sx * UX, z: sz * UZ, name: `${sz > 0 ? 'front' : 'rear'}-${sx < 0 ? 'left' : 'right'}` } );

	const uprightGeo = ( sx ) => {

		// inner side faces the other upright across the width: +X face for left uprights
		const cuts = [], front = [], back = [];
		const inner = - sx; // +1 -> inner edge at +x
		const dIn = ( TH - S.depth ) * I, wIn = ( TH - S.wrap ) * I, dDrop = ( TH - S.depth + S.dropWidth ) * I;
		for ( let k = 1; k <= S.count; k ++ ) {

			const yc = ( slotY( k ) - uprightY0 ) * I;
			const y0 = yc - S.height / 2 * I, y1 = yc + S.height / 2 * I;
			const yd0 = y0 - S.dropLength * I;
			if ( inner > 0 ) {

				// front-inner corner (+x+z): right face (s = -z) -> corner -> front face (s = x)
				cuts.push( { y0, y1, from: { face: 'right', s: - wIn }, to: { face: 'front', s: dIn } } );
				// back-inner corner (+x-z): back face (s = -x) -> corner -> right face
				cuts.push( { y0, y1, from: { face: 'back', s: - dIn }, to: { face: 'right', s: wIn } } );
				cuts.push( { y0: yd0, y1: y0, face: 'front', s0: dIn, s1: dDrop } );
				cuts.push( { y0: yd0, y1: y0, face: 'back', s0: - dIn, s1: - dDrop } );

			} else {

				// front-inner corner (-x+z): front face (s = x) -> corner -> left face (s = z)
				cuts.push( { y0, y1, from: { face: 'front', s: - dIn }, to: { face: 'left', s: wIn } } );
				// back-inner corner (-x-z): left face -> corner -> back face (s = -x)
				cuts.push( { y0, y1, from: { face: 'left', s: - wIn }, to: { face: 'back', s: dIn } } );
				cuts.push( { y0: yd0, y1: y0, face: 'front', s0: - dIn, s1: - dDrop } );
				cuts.push( { y0: yd0, y1: y0, face: 'back', s0: dIn, s1: dDrop } );

			}

			// bold numbers beside the notch on the front and back faces, centred on the slot
			const nh = DIM.number.height * I;
			front.push( ...G.stencilTextShapes( String( k ), nh, { cx: inner * NUMBER_S * I, cy: yc, weight: DIM.number.weight } ) );
			back.push( ...G.stencilTextShapes( String( k ), nh, { cx: - inner * NUMBER_S * I, cy: yc, weight: DIM.number.weight } ) );

		}

		return G.createSlottedTubeGeometry( {
			width: TB * I, depth: TB * I, length: uprightLen, wall: T11, cornerSegments: 6, cuts, separateInner: true,
			// numbers are laser-cut right through the wall: they read dark against the tube interior
			engravings: [ { face: 'front', through: true, shapes: front }, { face: 'back', through: true, shapes: back } ],
		} );

	};

	const upGeo = { [ - 1 ]: uprightGeo( - 1 ), [ 1 ]: uprightGeo( 1 ) };
	for ( const u of UPRIGHTS ) {

		const m = new THREE.Matrix4().makeTranslation( u.x * I, uprightY0 * I, u.z * I );
		frame.add( 'frame', upGeo[ u.sx ].clone(), m );
		if ( upGeo[ u.sx ].userData.engraveFloor ) frame.add( 'cut', upGeo[ u.sx ].userData.engraveFloor.clone(), m );
		frame.add( 'cavity', upGeo[ u.sx ].userData.inner.clone(), m );
		// end cap
		frame.add( 'cap', G.createEndCapGeometry( { width: TB * I, depth: TB * I, radius: 2 * T11, wall: T11, thickness: capT, plug: 0.012 } ), new THREE.Matrix4().makeTranslation( u.x * I, uprightY0 * I + uprightLen, u.z * I ) );

	}

	// --- base -------------------------------------------------------------------------
	const railLen = DIM.railLength * I - 2 * capT;
	for ( const sx of [ - 1, 1 ] ) {

		const x = sx * UX * I;
		const rail = G.createTubeGeometry( { width: TB * I, depth: TB * I, length: railLen, wall: T11, center: true } );
		rail.rotateX( Math.PI / 2 );
		frame.add( 'frame', rail, new THREE.Matrix4().makeTranslation( x, ( railY0 + TH ) * I, 0 ) );
		for ( const sz of [ - 1, 1 ] ) {

			// rail end caps (+Y of the cap points out of the rail end)
			const cap = G.createEndCapGeometry( { width: TB * I, depth: TB * I, radius: 2 * T11, wall: T11, thickness: capT } );
			frame.add( 'cap', cap, onSurface( V( x, ( railY0 + TH ) * I, sz * railLen / 2 ), V( 0, 0, sz ) ) );
			// HDL foot: a rubber slipper the rail end sits in (pad under the tube + low side cheeks)
			const fz = sz * ( DIM.railLength / 2 - 3.6 );
			const pad = G.createBevelBoxGeometry( { width: ( TB + 0.5 ) * I, height: DIM.foot.rubber * I, depth: 5.0 * I, radius: 0.12 * I } );
			frame.add( 'rubber', pad, new THREE.Matrix4().makeTranslation( x, DIM.foot.rubber / 2 * I, fz * I ) );
			for ( const cx of [ - 1, 1 ] ) {

				const cheek = G.createBevelBoxGeometry( { width: 0.25 * I, height: 1.0 * I, depth: 5.0 * I, radius: 0.1 * I } );
				frame.add( 'rubber', cheek, new THREE.Matrix4().makeTranslation( x + cx * ( TH + 0.125 ) * I, ( DIM.foot.rubber + 0.4 ) * I, fz * I ) );

			}

		}

		// upright base plates (bolted to the rail top) + base gussets on both side faces
		for ( const sz of [ - 1, 1 ] ) {

			const z = sz * UZ;
			const bp = [ [ - TH, - 3.0 ], [ TH, - 3.0 ], [ TH, 3.0 ], [ - TH, 3.0 ] ];
			plate( frame, 'frame', bp, V( x, railY1 * I, z * I ), V( 1, 0, 0 ), V( 0, 0, - 1 ), V( 0, 1, 0 ) );
			for ( const dz of [ - 2.25, 2.25 ] ) bolt( frame, V( x, uprightY0 * I, ( z + dz ) * I ), V( 0, 1, 0 ) );
			// base gusset: one clean symmetric plate - vertical ends over the rail, straight
			// flanks rising to a truncated top as wide as the upright. Welded to the rail along
			// its bottom edge, bolted to the upright.
			const gb = railY0 + 0.35, gr = railY1 + 0.6, gt = 15.0, gw = 7.0;
			const gp = [ [ - gw, gb ], [ gw, gb ], [ gw, gr ], [ TH, gt ], [ - TH, gt ], [ - gw, gr ] ];
			for ( const face of [ 1, - 1 ] ) { // outer (+1) and inner (-1) side faces

				const nx = sx * face;
				const px = x + nx * TH * I;
				const n = V( nx, 0, 0 );
				const u = new THREE.Vector3().crossVectors( V( 0, 1, 0 ), n ); // right-handed: u x v = n
				const mapP = plate( frame, 'frame', gp, V( px, 0, z * I ), u, V( 0, 1, 0 ), n );
				const far = ( a, b ) => mapP( a, b ).addScaledVector( n, - ( TB + 2 * DIM.plate ) * I );
				if ( face > 0 ) for ( const [ a, b ] of [ [ - 4.6, railY0 + TH ], [ 4.6, railY0 + TH ], [ 0, 9.0 ], [ 0, 12.6 ] ] ) bolt( frame, mapP( a, b ), n, far( a, b ) );
				// fillet weld along the bottom edge onto the rail side
				weldLine( frame, mapP( - gw + 0.15, gb, - DIM.plate ), mapP( gw - 0.15, gb, - DIM.plate ), 0.0024 );

			}

		}

	}

	// rear floor crossmember between the rails, with tie plates on top
	{

		const zc = - ( DIM.railLength / 2 - 0.5 - TH ) * I;
		const len = ( 2 * UX - TB ) * I;
		const xm = G.createTubeGeometry( { width: TB * I, depth: TB * I, length: len, wall: T11, center: true } );
		xm.rotateZ( Math.PI / 2 );
		frame.add( 'frame', xm, new THREE.Matrix4().makeTranslation( 0, ( railY0 + TH ) * I, zc ) );
		for ( const sx of [ - 1, 1 ] ) {

			const ox = sx * ( UX + TH ) * I;
			// top tie plate bridging the rail top and the crossmember top
			const u = V( - sx, 0, 0 ), v = V( 0, 0, sx );
			const tie = [ [ 0, - TH ], [ TB + 6.0, - TH ], [ TB + 7.0, - TH + 1.0 ], [ TB + 7.0, TH - 1.0 ], [ TB + 6.0, TH ], [ 0, TH ] ];
			const mapP = plate( frame, 'frame', tie, V( ox, railY1 * I, zc ), u, v, new THREE.Vector3().crossVectors( u, v ), 0.25 );
			for ( const [ a, b ] of [ [ TH, - 0.8 ], [ TH, 0.8 ], [ TB + 2.4, 0 ], [ TB + 5.2, 0 ] ] ) bolt( frame, mapP( a, b ), V( 0, 1, 0 ) );

		}

	}

	// --- top crossmembers + anvil plates -------------------------------------------------
	const xmX = G.createTubeGeometry( { width: TB * I, depth: TB * I, length: ( 2 * UX - TB ) * I, wall: T11, center: true } ).rotateZ( Math.PI / 2 );
	const xmZ = G.createTubeGeometry( { width: TB * I, depth: TB * I, length: ( 2 * UZ - TB ) * I, wall: T11, center: true } ).rotateX( Math.PI / 2 );
	for ( const sz of [ 1, - 1 ] ) frame.add( 'frame', xmX.clone(), new THREE.Matrix4().makeTranslation( 0, DIM.frontXmemberY * I, sz * UZ * I ) );
	for ( const sx of [ - 1, 1 ] ) frame.add( 'frame', xmZ.clone(), new THREE.Matrix4().makeTranslation( sx * UX * I, DIM.sideXmemberY * I, 0 ) );
	xmX.dispose(); xmZ.dispose();

	const yF = DIM.frontXmemberY, yS = DIM.sideXmemberY, top = DIM.height;
	// outline (a = inward from the upright's outer edge, b = height from floor)
	const anvilFront = [ [ 0, yF - 9.0 ], [ TB, yF - 9.0 ], [ TB + 6.0, yF - 3.0 ], [ TB + 6.0, yF + 2.75 ], [ TB + 4.25, top - 0.0 ], [ 0.75, top ], [ 0, top - 0.75 ] ];
	const anvilSide = [ [ 0, yS - 9.0 ], [ TB, yS - 9.0 ], [ TB + 6.0, yS - 3.0 ], [ TB + 6.0, yS + 2.5 ], [ TB + 1.5, top - 1.0 ], [ 0, top - 1.0 ] ];
	const boltsFront = [ [ TH, yF - 7.0 ], [ TH, yF - 3.5 ], [ TH, top - 1.6 ], [ TB + 2.0, yF ], [ TB + 4.4, yF - 1.0 ], [ TB + 4.4, yF + 1.0 ] ];
	const boltsSide = [ [ TH, yS - 7.0 ], [ TH, top - 2.2 ], [ TB + 2.0, yS ], [ TB + 4.4, yS - 1.0 ], [ TB + 4.4, yS + 1.0 ] ];
	for ( const u of UPRIGHTS ) {

		const ox = u.x * I, oz = u.z * I;
		for ( const side of [ 'front', 'side' ] ) {

			const n = side === 'front' ? V( 0, 0, u.sz ) : V( u.sx, 0, 0 );
			const along = side === 'front' ? V( - u.sx, 0, 0 ) : V( 0, 0, - u.sz );
			const origin = V( ox + u.sx * TH * I, 0, oz + u.sz * TH * I );
			const right = new THREE.Vector3().crossVectors( V( 0, 1, 0 ), n ); // viewer's right looking at the face
			const mirror = right.dot( along ) < 0;
			const outline = side === 'front' ? anvilFront : anvilSide;
			const mapP = plate( frame, 'frame', outline.map( ( [ a, b ] ) => [ mirror ? - a : a, b ] ), origin, right, V( 0, 1, 0 ), n );
			for ( const [ a, b ] of ( side === 'front' ? boltsFront : boltsSide ) ) {

				const p = mapP( mirror ? - a : a, b );
				// on the front uprights the pull-up flange takes the two lower upright bolts
				if ( side === 'front' && o.pullUp && u.sz > 0 && a < TB && b < yF ) continue;
				const thru = ( TB + DIM.plate ) * I;
				const through = side === 'front' ? ( a > TB || b > yF + 2 || b < yS - TH - 0.5 ) : ( a > TB || b > top - 3 );
				bolt( frame, p, n, through ? p.clone().addScaledVector( n, - thru ) : null );

			}

		}

	}

	// under-slung grip handles below the side crossmembers (powder-coated, welded)
	for ( const sx of [ - 1, 1 ] ) {

		const r = 1.25 / 2 * I;
		const x = sx * UX * I;
		const yTop = ( yS - TH ) * I, yLow = yTop - 4.25 * I;
		const zA = 12.0 * I, zB = 9.0 * I, rb = 1.4 * I;
		const path = new THREE.CurvePath();
		const pts = [ V( x, yTop + 0.1 * I, zA ), V( x, yLow, zB ), V( x, yLow, - zB ), V( x, yTop + 0.1 * I, - zA ) ];
		// straight runs joined by quadratic bends of radius ~rb
		const cut = ( a, b, d ) => a.clone().add( b.clone().sub( a ).setLength( d ) );
		path.add( new THREE.LineCurve3( pts[ 0 ], cut( pts[ 1 ], pts[ 0 ], rb ) ) );
		path.add( new THREE.QuadraticBezierCurve3( cut( pts[ 1 ], pts[ 0 ], rb ), pts[ 1 ], cut( pts[ 1 ], pts[ 2 ], rb ) ) );
		path.add( new THREE.LineCurve3( cut( pts[ 1 ], pts[ 2 ], rb ), cut( pts[ 2 ], pts[ 1 ], rb ) ) );
		path.add( new THREE.QuadraticBezierCurve3( cut( pts[ 2 ], pts[ 1 ], rb ), pts[ 2 ], cut( pts[ 2 ], pts[ 3 ], rb ) ) );
		path.add( new THREE.LineCurve3( cut( pts[ 2 ], pts[ 3 ], rb ), pts[ 3 ] ) );
		frame.add( 'frame', new THREE.TubeGeometry( path, 120, r, 20, false ) );
		// fillet weld ring where each leg meets the crossmember underside (leg is tilted in z)
		const leg = pts[ 0 ].clone().sub( pts[ 1 ] ).normalize();
		const stretch = 1 / Math.max( 0.2, Math.abs( leg.y ) );
		for ( const z of [ zA, - zA ] ) {

			const ring = [];
			for ( let i = 0; i < 24; i ++ ) {

				const a = ( i / 24 ) * Math.PI * 2;
				ring.push( V( x + Math.cos( a ) * r * 1.05, yTop - 0.0008, z + Math.sin( a ) * r * stretch * 1.05 - Math.sign( z ) * 0.0 ) );

			}

			weld( frame, ring, 0.0028, true );

		}

	}

	// lower side "logo" crossmembers (front upright to rear upright) on bolted end plates:
	// a 2x4 rectangular tube with a blank, slightly glossier panel where the wordmark goes
	{

		const LX = DIM.lowerXmember;
		for ( const sx of [ - 1, 1 ] ) {

			const x = sx * UX * I, y = LX.y * I;
			const len = ( 2 * UZ - TB - 2 * DIM.plate ) * I;
			const g = G.createTubeGeometry( { width: LX.width * I, depth: LX.height * I, length: len, wall: T11, center: true } ).rotateX( Math.PI / 2 );
			frame.add( 'frame', g, new THREE.Matrix4().makeTranslation( x, y, 0 ) );
			// blank logo panel on the outer face (0.5 mm proud)
			const panel = G.createBevelBoxGeometry( { width: 0.04 * I, height: 2.4 * I, depth: 22 * I, radius: 0.015 * I } );
			frame.add( 'accent', panel, new THREE.Matrix4().makeTranslation( x + sx * ( LX.width / 2 + 0.02 - 0.002 ) * I, y, 0 ) );
			for ( const sz of [ 1, - 1 ] ) {

				const fz = sz * ( UZ - TH ) * I; // upright inner (z) face
				const n = V( 0, 0, - sz );
				const ep = [ [ - 2.4, - 2.9 ], [ 2.4, - 2.9 ], [ 2.4, 2.9 ], [ - 2.4, 2.9 ] ];
				const mapP = plate( frame, 'frame', ep, V( x, y, fz ), new THREE.Vector3().crossVectors( V( 0, 1, 0 ), n ), V( 0, 1, 0 ), n );
				for ( const [ a, b ] of [ [ - 1.85, - 2.35 ], [ 1.85, - 2.35 ], [ - 1.85, 2.35 ], [ 1.85, 2.35 ] ] ) bolt( frame, mapP( a, b ), n );
				// tube welded to its end plate all round
				const zw = fz + n.z * DIM.plate * I;
				const hw2 = LX.width / 2 * I, hh2 = LX.height / 2 * I;
				weld( frame, [ V( x - hw2, y - hh2, zw ), V( x + hw2, y - hh2, zw ), V( x + hw2, y + hh2, zw ), V( x - hw2, y + hh2, zw ) ], 0.0024, true );

			}

		}

	}

	// --- straight pull-up bar: welded square into flat end plates, gusset under the bar ------
	if ( o.pullUp ) {

		const pu = DIM.pullUp, r = pu.diameter / 2;
		const zFace = ( UZ + TH + DIM.plate ) * I; // front of the anvil plates
		const tF = 0.375, tP = 0.375; // flange, end plate (in)
		const zf0 = zFace + tF * I; // flange front
		const zBar = zf0 + pu.forward * I;
		const yBar = pu.y * I;
		const gL = 3.0, tG = 0.25;
		for ( const sx of [ - 1, 1 ] ) {

			const cx = sx * UX * I;
			// mounting flange bolted flat over the anvil plate with the two lower upright bolts
			const yo = ( yF - 5.25 ) * I;
			const fl = [ [ - 1.9, - 4.8 ], [ 1.9, - 4.8 ], [ 1.9, 2.4 ], [ - 1.9, 2.4 ] ];
			const mapF = plate( frame, 'frame', fl, V( cx, yo, zFace ), V( 1, 0, 0 ), V( 0, 1, 0 ), V( 0, 0, 1 ), tF );
			for ( const b of [ - 1.75, 1.75 ] ) {

				const p = mapF( 0.0, b ).add( V( sx * 1.15 * I, 0, 0 ) );
				bolt( frame, p, V( 0, 0, 1 ), p.clone().addScaledVector( V( 0, 0, 1 ), - ( TB + DIM.plate * 2 + tF ) * I ) );

			}

			// end plate (YZ plane) welded square to the flange; the bar is welded square into its inner face
			const n = V( - sx, 0, 0 ); // toward the bar
			const xBack = cx - n.x * tP / 2 * I; // outer face of the end plate
			const xInner = cx + n.x * tP / 2 * I; // inner face of the end plate
			const fw = ( zBar - zf0 ) / I; // forward reach to the bar centre (in)
			const ep = [ [ 0, - 4.6 ], [ fw - 0.6, - 2.6 ], [ fw + 1.5, - 0.9 ], [ fw + 1.5, 1.0 ], [ fw + 0.6, 1.9 ], [ 0, 2.6 ] ];
			// outline a runs +z, b runs +y; plate grows along n from xBack
			plate( frame, 'frame', ep, V( xBack, yBar, zf0 ), V( 0, 0, 1 ), V( 0, 1, 0 ), n, tP );
			// welds: end plate to flange (both sides), bar ring, gusset edges
			for ( const s2 of [ - 1, 1 ] ) weldLine( frame, V( cx + s2 * tP / 2 * I, yBar - 4.4 * I, zf0 + 0.0008 ), V( cx + s2 * tP / 2 * I, yBar + 2.4 * I, zf0 + 0.0008 ), 0.0022 );
			const ring = [];
			for ( let i = 0; i < 28; i ++ ) {

				const a = ( i / 28 ) * Math.PI * 2;
				ring.push( V( xInner, yBar + Math.sin( a ) * r * I * 1.04, zBar + Math.cos( a ) * r * I * 1.04 ) );

			}

			weld( frame, ring, 0.003, true );
			// 45-degree triangular gusset under the bar, in the bar's vertical plane
			const yG = yBar - r * I * 0.9;
			const gpts = [ [ 0, 0 ], [ gL, 0 ], [ 0, - gL ] ];
			// outline a runs along -n... toward the bar centre: u = n, v = +y, grows along +z
			plate( frame, 'frame', gpts, V( xInner, yG, zBar - tG / 2 * I ), n, V( 0, 1, 0 ), V( 0, 0, 1 ), tG );
			for ( const s2 of [ - 1, 1 ] ) {

				const zz = zBar + s2 * ( tG / 2 * I + 0.0006 );
				weldLine( frame, V( xInner, yG, zz ), V( xInner, yG - ( gL - 0.15 ) * I, zz ), 0.0017 );
				weldLine( frame, V( xInner, yG, zz ), V( xInner + n.x * ( gL - 0.15 ) * I, yG, zz ), 0.0017 );

			}

		}

		const xA = UX * I - tP / 2 * I; // inner face of the right end plate
		const barGeo = G.createChamferedCylinderGeometry( { radius: r * I, length: 2 * xA, chamfer: 0.0, axis: 'x', segments: 48 } );
		const kb = new Bin();
		kb.add( 'knurl', barGeo, new THREE.Matrix4().makeTranslation( 0, yBar, zBar ) );
		const tag = [ 'pullup', { seed: 9, family: 'knurl', params: { radius: r * I, axis: [ 1, 0, 0 ], origin: [ 0, yBar, zBar ], bands: [ inch( [ - 17.5, - 4.5 ] ), inch( [ 4.5, 17.5 ] ) ] } } ];
		for ( const m of kb.meshes( 'pull-up', { knurl: tag } ) ) root.add( m );

	}

	// --- plate horns on the rear uprights' outer faces --------------------------------------
	if ( o.horns ) for ( const u of UPRIGHTS.filter( ( q ) => q.sz < 0 ) ) for ( const hy of [ 24.0, 42.0 ] ) {

		const n = V( u.sx, 0, 0 );
		const x = ( u.x + u.sx * TH ) * I, z = u.z * I;
		const mp = [ [ - TH - 0.25, - 3.25 ], [ TH + 0.25, - 3.25 ], [ TH + 0.25, 3.25 ], [ - TH - 0.25, 3.25 ] ];
		const mapP = plate( frame, 'frame', mp, V( x, hy * I, z ), new THREE.Vector3().crossVectors( V( 0, 1, 0 ), n ), V( 0, 1, 0 ), n );
		for ( const [ a, b ] of [ [ - 1.05, - 2.45 ], [ 1.05, - 2.45 ], [ - 1.05, 2.45 ], [ 1.05, 2.45 ] ] ) bolt( frame, mapP( a, b ), n );
		const base = x + u.sx * DIM.plate * I;
		const L = DIM.horn.length * I, R = DIM.horn.diameter / 2 * I;
		// powder-coated collar welded to the plate, chrome horn sleeve, rubber end cap
		const collarL = 0.6 * I;
		const collar = G.createChamferedCylinderGeometry( { radius: R + 0.22 * I, length: collarL, chamfer: 0.06 * I, axis: 'x', center: true, segments: 48 } );
		frame.add( 'frame', collar, new THREE.Matrix4().makeTranslation( base + u.sx * collarL / 2, hy * I, z ) );
		const ringW = [];
		for ( let i = 0; i < 32; i ++ ) {

			const a = ( i / 32 ) * Math.PI * 2;
			ringW.push( V( base + u.sx * 0.001, hy * I + Math.sin( a ) * ( R + 0.23 * I ), z + Math.cos( a ) * ( R + 0.23 * I ) ) );

		}

		weld( frame, ringW, 0.0026, true );
		const capL = 0.45 * I;
		const sl = L - capL - collarL + 0.05 * I;
		const tube = G.createSleeveGeometry( { radius: R, innerRadius: R - 0.12 * I, length: sl, chamfer: 0.03 * I, axis: 'x', center: true, segments: 48 } );
		frame.add( 'hornMetal', tube, new THREE.Matrix4().makeTranslation( base + u.sx * ( collarL - 0.025 * I + sl / 2 ), hy * I, z ) );
		const capG = G.createChamferedCylinderGeometry( { radius: R + 0.08 * I, length: capL, chamfer: 0.14 * I, fillet: true, axis: 'x', segments: 48 } );
		frame.add( 'cap', capG, new THREE.Matrix4().makeTranslation( base + u.sx * ( L - capL / 2 ), hy * I, z ) );

	}

	// --- sliding band pegs through the uprights near the base --------------------------------
	if ( o.bandPegs ) for ( const u of UPRIGHTS ) {

		const y = DIM.bandPegY * I, x = u.x * I, z = u.z * I;
		const L = 12.0 * I;
		const rod = G.createChamferedCylinderGeometry( { radius: 0.5 * I, length: L, chamfer: 0.05 * I, axis: 'z', segments: 32 } );
		frame.add( 'pegMetal', rod, new THREE.Matrix4().makeTranslation( x, y, z ) );
		for ( const s of [ - 1, 1 ] ) {

			const bump = G.createChamferedCylinderGeometry( { radius: 0.7 * I, length: 0.45 * I, chamfer: 0.12 * I, fillet: true, axis: 'z', segments: 32 } );
			frame.add( 'cap', bump, new THREE.Matrix4().makeTranslation( x, y, z + s * ( L / 2 + 0.2 * I ) ) );
			const grommet = G.createSleeveGeometry( { radius: 0.78 * I, innerRadius: 0.5 * I, length: 0.12 * I, chamfer: 0.03 * I, axis: 'z', segments: 32 } );
			frame.add( 'rubber', grommet, new THREE.Matrix4().makeTranslation( x, y, z + s * ( TH + 0.06 ) * I ) );

		}

	}

	for ( const m of frame.meshes( 'frame' ) ) root.add( m );

	// --- J-cups (front uprights) ---------------------------------------------------------------
	for ( const u of UPRIGHTS.filter( ( q ) => q.sz > 0 ) ) {

		const g = buildJCup( u, slotY( jcupHole ), weld, weldLine );
		g.name = `j-cup-${u.sx < 0 ? 'left' : 'right'}`;
		g.userData.hole = jcupHole;
		root.add( g );

	}

	// --- safety bar catches (span front to rear on each side) -----------------------------------
	for ( const sx of [ - 1, 1 ] ) {

		const g = buildSafety( sx, UX, UZ, slotY( safetyHole ), weld );
		g.name = `safety-${sx < 0 ? 'left' : 'right'}`;
		g.userData.hole = safetyHole;
		root.add( g );

	}

	// --- bar rests (CONVENTIONS.md "Anchors"): J-cups at every hole (active = where they hang
	// in this build; hostOptions re-hangs them), plus the safeties at their set hole ------------
	{

		const seat = ( name ) => root.getObjectByName( name ).userData.barSeat;
		const jl = seat( 'j-cup-left' ), jr = seat( 'j-cup-right' ), sl = seat( 'safety-left' ), sr = seat( 'safety-right' );
		const up = V( 0, 1, 0 );
		const barRests = [];
		for ( let n = 1; n <= S.count; n ++ ) {

			const dy = ( slotY( n ) - slotY( jcupHole ) ) * I;
			barRests.push( {
				name: `jcup-${n}`, kind: 'jcup', label: `J-cups, hole ${n}`, hole: n,
				left: jl.contact.clone().setY( jl.contact.y + dy ), right: jr.contact.clone().setY( jr.contact.y + dy ),
				faces: { left: jl.faces, right: jr.faces }, normal: up.clone(),
				hostOptions: { jcupHole: n }, active: n === jcupHole,
				view: { contact: [ 0.45, 0.6, - 1 ] }, // cradles open toward the rack interior (-Z)
			} );

		}

		barRests.push( {
			name: 'safety', kind: 'safety', label: `Safeties, hole ${safetyHole}`, hole: safetyHole,
			left: sl.contact.clone(), right: sr.contact.clone(), faces: { left: sl.faces, right: sr.faces }, normal: up.clone(),
			hostOptions: { safetyHole }, active: true,
		} );
		root.userData.anchors = { ...( root.userData.anchors ?? {} ), barRests, defaultBarRest: `jcup-${jcupHole}` };

	}

	hw.head.dispose(); hw.flatWasher.dispose(); hw.nut.dispose(); hw.stub.dispose();
	for ( const g of Object.values( upGeo ) ) {

		g.userData.engraveFloor?.dispose();
		g.userData.inner?.dispose();
		g.dispose();

	}

	root.userData.dims_in = { width: DIM.spanX + 2 * ( DIM.plate + DIM.horn.length ), depth: DIM.railLength, height: DIM.height };
	let finish = o.finish;
	if ( o.frameColor !== undefined && o.frameColor !== null ) {

		if ( finish && typeof finish === 'object' ) finish = { ...finish, frame: o.frameColor };
		else finish = finish ? { preset: finish, frame: o.frameColor } : { frame: o.frameColor };

	}

	return initFinish( root, meta, finish );

}

// number centre across the numbered face (in, from the tube centre, + toward the inner side):
// middle of the flat that the corner notch leaves
const NUMBER_S = ( 2 * T11 / I - DIM.slot.depth ) / 2 - 0.05;

// ---------------------------------------------------------------------------------
// J-cup: ONE bent channel (a sleeve open on the slotted inner side, rounded bends,
// 3/16" clear of the upright) with a diamond window over the engaged slot's number
// and two pin holes, two lugs welded inside that drop into the corner notches,
// and a bent-plate cradle (seat + rounded lip) with side gussets on the rack-
// interior (-Z) side, lined with 1/2" UHMW pads held by countersunk screws.
function buildJCup( u, ySlot, weld, weldLine ) {

	const bin = new Bin();
	const TH = DIM.tube / 2, S = DIM.slot;
	const gap = 0.1875, tp = 0.25;
	const inner = - u.sx; // inner edge direction (x)
	const cx = u.x, cz = u.z; // in
	const yc = ySlot;
	const H = 7.0, yb = yc - 3.8; // sleeve height and bottom (in)
	const W = DIM.tube + 2 * ( gap + tp ); // sleeve outer size
	const hw = W / 2;
	const R = tp + 1.5 * tp; // outer bend radius (inner = 1.5 x wall)
	const flat = hw - R;
	const innerFace = inner > 0 ? 'right' : 'left';
	// window centred on the number of the engaged slot (front face: s = x)
	const numS = inner * NUMBER_S;
	const win = roundedDiamond( numS, yc - yb, 0.88, 0.16 );
	const pins = [ circleShape( numS, yc - yb + 2.0, 0.16 ), circleShape( numS, yc - yb - 2.0, 0.16 ) ];
	const sleeve = G.createSlottedTubeGeometry( {
		width: W * I, depth: W * I, length: H * I, wall: tp * I, radius: R * I, cornerSegments: 8,
		cuts: [ { y0: 0, y1: H * I, face: innerFace, s0: flat * I, s1: - flat * I } ],
		engravings: [ { face: 'front', through: true, shapes: [ { outer: win }, ...pins.map( ( p ) => ( { outer: p } ) ) ] } ],
	} );
	sleeve.userData.engraveFloor?.dispose(); // no floor: the window and pin holes are cut through
	bin.add( 'frame', sleeve, new THREE.Matrix4().makeTranslation( cx * I, yb * I, cz * I ) );

	// lugs welded inside the front and back walls: into the corner notch, down into the J drop
	const xL0 = cx + inner * ( TH - S.depth + 0.02 ), xL1 = cx + inner * ( TH - S.depth + S.dropWidth - 0.03 );
	const yL0 = yc - S.height / 2 - S.dropLength + 0.03, yL1 = yc + S.height / 2 - 0.08;
	for ( const s of [ 1, - 1 ] ) {

		const zOut = cz + s * ( TH + gap + 0.01 ), zIn = cz + s * ( TH - DIM.wall - 0.12 );
		const g = G.createBevelBoxGeometry( { width: Math.abs( xL1 - xL0 ) * I, height: ( yL1 - yL0 ) * I, depth: Math.abs( zOut - zIn ) * I, radius: 0.02 * I } );
		bin.add( 'frame', g, new THREE.Matrix4().makeTranslation( ( xL0 + xL1 ) / 2 * I, ( yL0 + yL1 ) / 2 * I, ( zOut + zIn ) / 2 * I ) );

	}

	// cradle: one bent plate (seat + rounded lip), extruded across the sleeve width
	const zB = cz - hw; // back wall outer face (z, in)
	const seatTop = yc + 0.4; // top of the steel seat (in)
	const seatLen = 3.3, lipLen = 2.1, lipAng = THREE.MathUtils.degToRad( 62 ), rBend = 0.375;
	const b0 = seatTop - tp / 2; // centre-line in (a = distance back from the sleeve, b = height)
	const cl = [ [ - 0.02, b0 ], [ seatLen, b0 ], [ seatLen + Math.cos( lipAng ) * lipLen, b0 + Math.sin( lipAng ) * lipLen ] ];
	const cw = W - 0.3; // cradle width (x)
	{

		const g = G.createPlateGeometry( polyShape( bentPlateOutline( cl, tp, rBend, 10 ) ), { thickness: cw * I, bevel: 0.05 * I, bevelSegments: 2, curveSegments: 4, creaseAngle: 40 } );
		// outline (a, b) -> world (z = zB - a, y = b); plate thickness along x
		bin.add( 'frame', g, basis( V( cx * I, 0, zB * I ), V( 0, 0, - 1 ), V( 0, 1, 0 ), V( - 1, 0, 0 ) ) );

	}

	// side gussets under the seat (welded to the back wall and the seat)
	const gH = 2.6, gD = seatLen - 0.5;
	const ySeatB = ( seatTop - tp ) * I;
	for ( const s of [ 1, - 1 ] ) {

		const xg = cx + s * ( cw / 2 - tp / 2 - 0.02 );
		const g = G.createPlateGeometry( polyShape( [ [ 0, 0 ], [ gD, 0 ], [ 0, - gH ] ] ), { thickness: tp * I, bevel: 0.04 * I, bevelSegments: 2 } );
		bin.add( 'frame', g, basis( V( xg * I, ySeatB, zB * I ), V( 0, 0, - 1 ), V( 0, 1, 0 ), V( - 1, 0, 0 ) ) );
		const xw = ( xg - s * tp / 2 ) * I;
		weldLine( bin, V( xw, ySeatB, zB * I - 0.003 ), V( xw, ySeatB, ( zB - gD + 0.2 ) * I ), 0.0018 );
		weldLine( bin, V( xw, ySeatB - 0.003, zB * I ), V( xw, ySeatB - ( gH - 0.2 ) * I, zB * I ), 0.0018 );

	}

	// seat-to-sleeve weld under the seat
	weldLine( bin, V( ( cx - cw / 2 + tp + 0.05 ) * I, ySeatB, zB * I ), V( ( cx + cw / 2 - tp - 0.05 ) * I, ySeatB, zB * I ), 0.0022 );

	// UHMW pads, 1/2" thick: on the seat and on the back wall above it, with countersunk screws
	const padT = 0.5, pw = cw - 0.35;
	const seatPadL = seatLen - 0.45;
	bin.add( 'uhmw', G.createBevelBoxGeometry( { width: pw * I, height: padT * I, depth: seatPadL * I, radius: 0.08 * I } ), new THREE.Matrix4().makeTranslation( cx * I, ( seatTop + padT / 2 ) * I, ( zB - 0.05 - seatPadL / 2 ) * I ) );
	const backH = 2.5;
	bin.add( 'uhmw', G.createBevelBoxGeometry( { width: pw * I, height: backH * I, depth: padT * I, radius: 0.08 * I } ), new THREE.Matrix4().makeTranslation( cx * I, ( seatTop + padT + 0.05 + backH / 2 ) * I, ( zB - padT / 2 ) * I ) );
	const screw = ( p, n ) => {

		bin.add( 'screw', G.createChamferedCylinderGeometry( { radius: 0.2 * I, length: 0.03 * I, chamfer: 0.012 * I, segments: 20, center: false } ), onSurface( p.clone().addScaledVector( n, - 0.029 * I ), n ) );
		bin.add( 'cut', G.createChamferedCylinderGeometry( { radius: 0.26 * I, length: 0.012 * I, chamfer: 0.0, segments: 20, center: false } ), onSurface( p.clone().addScaledVector( n, - 0.011 * I ), n ) );

	};

	for ( const dx of [ - 0.85, 0.85 ] ) {

		screw( V( ( cx + dx ) * I, ( seatTop + padT ) * I, ( zB - 0.05 - seatPadL / 2 ) * I ), V( 0, 1, 0 ) );
		screw( V( ( cx + dx ) * I, ( seatTop + padT + 0.05 + backH / 2 ) * I, ( zB - padT ) * I ), V( 0, 0, - 1 ) );

	}

	const grp = new THREE.Group();
	for ( const m of bin.meshes( 'j-cup' ) ) grp.add( m );
	// bar seat (CONVENTIONS.md "Anchors"): lowest contact = top of the UHMW seat pad, in the
	// middle of the well between the back pad face and the end of the seat pad; faces = the
	// J-cup's full X extent (sleeve wraps the upright, so it is the outermost part)
	const wellZ = ( ( zB - padT ) + ( zB - 0.05 - seatPadL ) ) / 2;
	grp.userData.barSeat = {
		contact: V( cx * I, ( seatTop + padT ) * I, wellZ * I ),
		faces: [ ( cx + inner * hw ) * I, ( cx - inner * hw ) * I ], // [inner, outer]
	};
	return grp;

}

// Safety bar catch: 2"x3" 11 ga tube along Z just inside the uprights. Each end is
// closed by a welded end plate carrying a hook tab that passes through the corner
// notch and drops into the J. A UHMW wear strip sits in a shallow channel on top
// (2.5 mm proud), held by countersunk black screws; blank glossier logo panel inside.
function buildSafety( sx, UX, UZ, ySlot, weld ) {

	const bin = new Bin();
	const TH = DIM.tube / 2, S = DIM.slot, inner = - sx;
	const tw = 2.0, th = 3.0, tE = 0.25; // tube section, end plate thickness
	// tube outer face overlaps the upright by 0.45 in so the tabs line up with the notches
	const xTubeOut = sx * UX + inner * ( TH - 0.45 );
	const xc = xTubeOut + inner * tw / 2;
	const zFace = UZ - TH - 0.0625; // end plate outer face (each side), just clear of the upright
	const yc = ySlot; // notch centre
	const yTube = yc - 0.15 - th / 2 + S.height / 2; // tube top just under the notch top
	const len = 2 * ( zFace - tE ) * I;
	const tube = G.createTubeGeometry( { width: tw * I, depth: th * I, length: len, wall: T11, center: true } ).rotateX( Math.PI / 2 );
	bin.add( 'frame', tube, new THREE.Matrix4().makeTranslation( xc * I, yTube * I, 0 ) );
	const xTab0 = sx * UX + inner * ( TH - S.depth + 0.03 ), xTab1 = sx * UX + inner * ( TH - S.depth + S.dropWidth - 0.05 );
	const yTop = yc + S.height / 2 - 0.1, yBot = yc - S.height / 2 - S.dropLength + 0.05;
	for ( const s of [ 1, - 1 ] ) {

		// end plate closing the tube, slightly larger than the section
		const ep = G.createBevelBoxGeometry( { width: ( tw + 0.12 ) * I, height: ( th + 0.12 ) * I, depth: tE * I, radius: 0.04 * I } );
		bin.add( 'frame', ep, new THREE.Matrix4().makeTranslation( xc * I, yTube * I, s * ( zFace - tE / 2 ) * I ) );
		const zw = s * ( zFace - tE ) * I;
		const hw2 = tw / 2 * I, hh2 = th / 2 * I;
		weld( bin, [ V( xc * I - hw2, yTube * I - hh2, zw ), V( xc * I + hw2, yTube * I - hh2, zw ), V( xc * I + hw2, yTube * I + hh2, zw ), V( xc * I - hw2, yTube * I + hh2, zw ) ], 0.0022, true );
		// hook tab: out of the end plate, through the notch, its wall crossing dropped into the J
		const zA = s * ( zFace - 0.05 ), zB = s * ( UZ - TH + DIM.wall + 0.1 ); // into the tube interior
		const g = G.createBevelBoxGeometry( { width: Math.abs( xTab1 - xTab0 ) * I, height: ( yTop - yBot ) * I, depth: Math.abs( zB - zA ) * I, radius: 0.02 * I } );
		bin.add( 'frame', g, new THREE.Matrix4().makeTranslation( ( xTab0 + xTab1 ) / 2 * I, ( yTop + yBot ) / 2 * I, ( zA + zB ) / 2 * I ) );

	}

	// wear-strip channel lips + inset UHMW strip (2.5 mm proud of the lips)
	const stripL = 2 * ( zFace - tE ) - 1.0, stripW = tw - 0.4;
	for ( const e of [ - 1, 1 ] ) {

		const lip = G.createBevelBoxGeometry( { width: 0.14 * I, height: 0.2 * I, depth: stripL * I, radius: 0.03 * I } );
		bin.add( 'frame', lip, new THREE.Matrix4().makeTranslation( ( xc + e * ( stripW / 2 + 0.07 ) ) * I, ( yTube + th / 2 + 0.1 ) * I, 0 ) );

	}

	const stripT = 0.3;
	bin.add( 'uhmw', G.createBevelBoxGeometry( { width: stripW * I, height: stripT * I, depth: stripL * I, radius: 0.04 * I } ), new THREE.Matrix4().makeTranslation( xc * I, ( yTube + th / 2 + stripT / 2 ) * I, 0 ) );
	for ( let k = - 3; k <= 3; k ++ ) {

		const p = V( xc * I, ( yTube + th / 2 + stripT ) * I, k * ( stripL / 7.5 ) * I );
		bin.add( 'screw', G.createChamferedCylinderGeometry( { radius: 0.17 * I, length: 0.03 * I, chamfer: 0.01 * I, segments: 20, center: false } ), onSurface( p.clone().addScaledVector( V( 0, 1, 0 ), - 0.026 * I ), V( 0, 1, 0 ) ) );

	}

	// blank logo panel on the face toward the rack centre (0.5 mm proud)
	bin.add( 'accent', G.createBevelBoxGeometry( { width: 0.04 * I, height: 1.7 * I, depth: 16 * I, radius: 0.015 * I } ), new THREE.Matrix4().makeTranslation( ( xTubeOut + inner * ( tw + 0.018 ) ) * I, yTube * I, 0 ) );

	const grp = new THREE.Group();
	for ( const m of bin.meshes( 'safety' ) ) grp.add( m );
	// bar seat (CONVENTIONS.md "Anchors"): top of the UHMW strip at mid depth, halfway between
	// two screws; faces = the catch's X extent (logo panel inside, tube outer face outside)
	grp.userData.barSeat = {
		contact: V( xc * I, ( yTube + th / 2 + stripT ) * I, 0.5 * ( stripL / 7.5 ) * I ),
		faces: [ ( xTubeOut + inner * ( tw + 0.04 ) ) * I, xTubeOut * I ], // [inner, outer]
	};
	return grp;

}
