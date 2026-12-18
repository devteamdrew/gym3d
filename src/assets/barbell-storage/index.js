// Barbell storage: floor-standing vertical bar holder, 9 bars (modelled on a commercial design).
// Bars stand sleeve-down in 2 in DOM tubes.
//
// Frame: origin = floor centre, +Z front. The shell is ONE bent 7-gauge sheet: a flat top with the
// nine tube holes, two radiused bends and two side walls (front / back, foot notches along the bottom
// edge, two tab slots each); the left / right ends are open. A 7-gauge bottom plate spans between the
// walls on tabs through the slots, with four round cut-outs; the tubes stand on it (a weld stitch at each base) and pass through the
// top with ~24 mm proud, rounded rims.
//
// The bent sheet: top and walls are bevelled laser-cut plates (createPlateGeometry) whose edges at the
// bend lines are un-bevelled, and the bends are the same bevelled section revolved through 90 deg, so
// the open-end edge break runs on around the bends without a seam.
//
// build( { load = 'showcase' | 'olympic' | 'none', finish, seed } )
//   load   bars standing in the tubes (each bar keeps its own finish): showcase = the BARS group
//          bars + Olympic bars; olympic = nine men's / women's bars
//
// userData.anchors.barSlots   [{ name, row, col, top (rim centre), floor (bottom plate under the
//                               tube), axis (0,1,0), boreRadius, depth }]
// userData.stored             [{ slot, id, options, bar, rest: 'end' | 'collar' }]
// checkFits()                 stored bars: sleeve end on the plate, bore clearance, nothing else
//                             below the holder top, no bar touching its neighbours
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish } from '../../core/finish.js';
import { createPlateGeometry, revolveProfile, mergeAll, GAUGE } from '../../geometry/index.js';
import { V3, stats } from '../ez-curl-bar/bar-kit.js';
import { build as buildOlympic } from '../olympic-barbell/index.js';
import { build as buildEzCurl } from '../ez-curl-bar/index.js';
import { build as buildSafetySquat } from '../safety-squat-bar/index.js';
import { build as buildMultiGrip, fillet } from '../multi-grip-bar/index.js';
import { build as buildTechnique } from '../technique-bar/index.js';

const IN = 0.0254;
/** Textured matte powder coat ("black matte textured"): coarse peel, little clearcoat sheen. */
const TEXTURED = { peel: 11, peelScale: 1000, sheen: 0 };

/** Dimensions (m). SOURCE = published commercial dimensions; others ESTIMATED. */
export const DIM = {
	width: 18 * IN, // 0.457 SOURCE (X, open ends)
	depth: 18 * IN, // 0.457 SOURCE (Z, walls)
	height: 8.5 * IN, // 0.216 SOURCE (top of the sheet)
	t: GAUGE[ 7 ], // 4.55 mm SOURCE (7 gauge)
	bendR: 0.006, // inside bend radius
	bevel: 0.0006, // laser-cut edge break
	foot: 0.075, notch: 0.01, notchRun: 0.006, // foot pads at the wall ends, notch height, chamfer run
	slot: { x: 0.166, len: 0.05, y: 0.038 }, // bottom-plate tab slots in the walls (centre |x|, length, centre y)
	tubeOD: 2.25 * IN, // 57.15 (2 in ID SOURCE, 0.120 wall)
	tubeID: 2.25 * IN - 2 * 0.12 * IN, // 51.05
	proud: 0.024, // rim above the top sheet
	pitch: 0.14, // 3 x 3 grid, centre to centre
	holeGap: 0.00025, // laser-cut hole clearance around the tube
	weldLeg: 0.0055, weldArc: 104, // one stitch per tube base, facing the open end (deg round the tube)
	lighten: { at: 0.07, d: 0.11 }, // four round cut-outs in the bottom plate between the tubes (MEASURED, web3)
};

// ---- stored bars ---------------------------------------------------------------------------------
const BAR_BUILDERS = {
	'olympic-barbell': buildOlympic,
	'ez-curl-bar': buildEzCurl,
	'safety-squat-bar': buildSafetySquat,
	'multi-grip-bar': buildMultiGrip,
	'technique-bar': buildTechnique,
};

/** load name -> [{ slot: 'r-c', id, options, spin (deg about the bar axis) }] (row 0 = back, col 0 = left). */
export const LOADS = {
	none: [],
	showcase: [
		{ slot: '0-0', id: 'olympic-barbell', options: { variant: 'mens20', detail: 'low' }, spin: 0 },
		{ slot: '0-1', id: 'olympic-barbell', options: { variant: 'mens20', detail: 'low', shaftFinish: 'blackZinc', sleeveFinish: 'zinc' }, spin: 40 },
		{ slot: '0-2', id: 'olympic-barbell', options: { variant: 'womens15', detail: 'low', shaftFinish: 'ceramicCoat', ceramicCoatColor: '#37506e' }, spin: 75 },
		{ slot: '1-0', id: 'ez-curl-bar', options: { detail: 'low' }, spin: 35 },
		{ slot: '1-2', id: 'olympic-barbell', options: { variant: 'womens15', detail: 'low' }, spin: 110 },
		{ slot: '2-1', id: 'olympic-barbell', options: { variant: 'mens20', detail: 'low', shaftFinish: 'bareSteel', sleeveFinish: 'zinc' }, spin: 160 },
		// SSB: shaft drop pointing diagonally out of the corner, handles along the front edge
		{ slot: '2-2', id: 'safety-squat-bar', options: { pose: 'upright', detail: 'low' }, spin: 135 },
		// multi-grip: frame plane on the diagonal world (1, 0, 1) (away from the centre tube), ~26 mm clear of the EZ bar envelope in 1-0
		{ slot: '2-0', id: 'multi-grip-bar', options: { tilt: 0, detail: 'low' }, spin: 45 },
		// technique bar (8 in sleeve, 210 mm from the flange: still stands on its sleeve end) in the centre tube
		{ slot: '1-1', id: 'technique-bar', options: { detail: 'low' }, spin: 20 },
	],
	olympic: Array.from( { length: 9 }, ( _, i ) => ( {
		slot: `${Math.floor( i / 3 )}-${i % 3}`, id: 'olympic-barbell',
		options: { detail: 'low', variant: i % 3 === 2 ? 'womens15' : 'mens20', ...( i % 2 ? { shaftFinish: 'blackZinc', sleeveFinish: 'zinc' } : {} ) }, spin: i * 47,
	} ) ),
};

export function build( options = {} ) {

	const D = DIM;
	const seed = options.seed ?? 0;
	const root = new THREE.Group();
	root.name = 'barbell-storage';
	const shell = buildShell( D );
	const tag = ( geo, slot, s, name ) => {

		const m = finishTag( new THREE.Mesh( geo ), slot, { seed: seed + s, params: TEXTURED } );
		m.name = name;
		root.add( m );
		return m;

	};

	const slots = slotList( D );
	const plate = bottomPlate( D );
	const tubes = [], welds = [];
	for ( const s of slots ) {

		tubes.push( tubeGeometry( D, s ) );
		// weld stitch on the side facing the nearer open end (the middle column's is hidden behind the others)
		const mid = s.col === 2 ? 0 : Math.PI, half = THREE.MathUtils.degToRad( D.weldArc / 2 ), rows = [];
		for ( let i = 0; i <= 36; i ++ ) {

			const a = mid - half + 2 * half * i / 36, out = V3( Math.cos( a ), 0, Math.sin( a ) );
			rows.push( { p: V3( s.x, s.floorY, s.z ).addScaledVector( out, D.tubeOD / 2 ), up: V3( 0, 1, 0 ), out } );

		}

		welds.push( fillet( rows, { leg: D.weldLeg, seed: s.row * 3 + s.col, stops: [ 0.22, 0.7 ], wave: 0.35, run: 0.009, blob: 0.007 } ) );

	}

	tag( mergeAll( [ shell, plate, ...welds ], 'box' ), 'frame', 0, 'box (bent sheet + bottom plate + tube welds)' );
	tag( mergeAll( tubes, 'tubes' ), 'tubes', 2, 'bar tubes' );

	root.userData.anchors = {
		barSlots: slots.map( ( s ) => ( {
			name: `tube-${s.row}-${s.col}`, row: s.row, col: s.col,
			top: V3( s.x, s.rimY, s.z ), floor: V3( s.x, s.floorY, s.z ), axis: V3( 0, 1, 0 ),
			boreRadius: D.tubeID / 2, depth: s.rimY - s.floorY,
		} ) ),
	};
	root.userData.dims = { ...D };
	initFinish( root, meta, options.finish );

	// bars (their own finishes; added after the holder's initFinish)
	const list = typeof options.load === 'object' && options.load ? options.load : LOADS[ options.load ?? 'showcase' ] ?? LOADS.showcase;
	root.userData.stored = [];
	for ( const it of list ) {

		const fn = BAR_BUILDERS[ it.id ];
		const slot = root.userData.anchors.barSlots.find( ( s ) => s.name === `tube-${it.slot}` );
		if ( ! fn || ! slot ) continue;
		const bar = fn( { ...( it.options ?? {} ) } );
		root.userData.stored.push( { slot: slot.name, id: it.id, options: it.options ?? {}, ...standBar( root, bar, slot, it.spin ?? 0 ) } );

	}

	root.userData.stats = stats( root );
	return root;

}

/** The 3 x 3 tube grid. */
function slotList( D ) {

	const out = [];
	const floorY = D.slot.y + D.t / 2, rimY = D.height + D.proud;
	for ( let row = 0; row < 3; row ++ ) for ( let col = 0; col < 3; col ++ ) out.push( { row, col, x: ( col - 1 ) * D.pitch, z: ( row - 1 ) * D.pitch, floorY, rimY } );
	return out;

}

/**
 * Stand a bar sleeve-down in a tube: its left sleeve end on the bottom plate, or (if the sleeve is
 * shorter than the tube) its collar face on the rim. Returns { bar, rest, holder }.
 */
export function standBar( root, bar, slot, spinDeg = 0 ) {

	const spec = bar.userData.barSpec;
	const loadable = spec.sleeveEnd - spec.sleeveStart;
	const rest = loadable >= slot.depth ? 'end' : 'collar';
	const endY = rest === 'end' ? slot.floor.y : slot.top.y - loadable;
	const holder = new THREE.Group(); // origin on the bar axis at the bar centre; +Y = bar +X
	holder.name = `stored ${slot.name}`;
	holder.position.set( slot.top.x, endY + spec.length / 2, slot.top.z );
	holder.rotation.z = Math.PI / 2;
	const spin = new THREE.Group();
	spin.rotation.x = THREE.MathUtils.degToRad( spinDeg );
	bar.position.set( 0, - spec.axisY, 0 );
	spin.add( bar );
	holder.add( spin );
	root.add( holder );
	return { bar, rest, holder };

}

// ---- geometry ------------------------------------------------------------------------------------

/** Move every vertex within `band` of a bend line onto it (no edge break where the sheet bends on). */
function unbevel( geo, axis, at, band ) {

	const p = geo.attributes.position;
	for ( let i = 0; i < p.count; i ++ ) {

		const v = p.getComponent( i, axis );
		for ( const a of at ) if ( Math.abs( v - a ) < band ) p.setComponent( i, axis, a );

	}

	p.needsUpdate = true;
	return geo;

}

/** Bevelled sheet section (rounded rectangle) in [r, x] for revolveProfile: r in [ri, ro], x in [x0, x1]. */
function sheetSection( ri, ro, x0, x1, b, seg = 2 ) {

	const pts = [];
	const corner = ( cr, cx, a0 ) => {

		for ( let k = 0; k <= seg; k ++ ) {

			const a = a0 + ( k / seg ) * Math.PI / 2;
			pts.push( [ cr + Math.cos( a ) * b, cx + Math.sin( a ) * b ] );

		}

	};

	// counter-clockwise in (r right, x up): solid on the left
	corner( ro - b, x0 + b, - Math.PI / 2 );
	corner( ro - b, x1 - b, 0 );
	corner( ri + b, x1 - b, Math.PI / 2 );
	corner( ri + b, x0 + b, Math.PI );
	return pts;

}

/** One bent sheet: top + 2 bends + front / back walls, merged. */
function buildShell( D ) {

	const { width: W, depth: Dp, height: H, t, bevel: b } = D;
	const ro = D.bendR + t, ri = D.bendR;
	const zJ = Dp / 2 - ro, yJ = H - ro; // bend lines (top: z = +-zJ; walls: y = yJ)
	const opts = { thickness: t, bevel: b, bevelSegments: 2, curveSegments: 24, creaseAngle: 40 };

	// top: shape (x, y) = (X, -Z), extruded along +-t/2, then laid flat
	const top = new THREE.Shape();
	top.moveTo( - W / 2, - zJ ).lineTo( W / 2, - zJ ).lineTo( W / 2, zJ ).lineTo( - W / 2, zJ ).closePath();
	for ( const s of slotList( D ) ) top.holes.push( new THREE.Path().absarc( s.x, - s.z, D.tubeOD / 2 + D.holeGap, 0, Math.PI * 2, true ) );
	const topGeo = unbevel( createPlateGeometry( top, opts ), 1, [ - zJ, zJ ], b + 1e-6 );
	topGeo.rotateX( - Math.PI / 2 ).translate( 0, H - t / 2, 0 );

	// walls: shape (x, y) = (X, Y), foot notch along the bottom, two tab slots
	const f = D.foot, n = D.notch, r = D.notchRun;
	const wall = new THREE.Shape();
	wall.moveTo( - W / 2, 0 ).lineTo( - W / 2 + f, 0 ).lineTo( - W / 2 + f + r, n ).lineTo( W / 2 - f - r, n ).lineTo( W / 2 - f, 0 ).lineTo( W / 2, 0 )
		.lineTo( W / 2, yJ ).lineTo( - W / 2, yJ ).closePath();
	const sw = D.slot.len + 0.0015, sh = t + 0.0008;
	for ( const sx of [ - D.slot.x, D.slot.x ] ) {

		const p = new THREE.Path();
		p.moveTo( sx - sw / 2, D.slot.y - sh / 2 ).lineTo( sx - sw / 2, D.slot.y + sh / 2 ).lineTo( sx + sw / 2, D.slot.y + sh / 2 ).lineTo( sx + sw / 2, D.slot.y - sh / 2 ).closePath();
		wall.holes.push( p );

	}

	const wallGeo = unbevel( createPlateGeometry( wall, opts ), 1, [ yJ ], b + 1e-6 );
	const front = wallGeo.clone().translate( 0, 0, Dp / 2 - t / 2 );
	const back = wallGeo.clone().translate( 0, 0, - Dp / 2 + t / 2 );

	// bends: the bevelled section revolved 90 deg about X (revolveProfile turns around Y: [r, y],
	// then Y -> X with (x, y, z) -> (y, -x, z): a point at angle phi lands at (Y, Z) = (-r cos, r sin))
	const sec = sheetSection( ri, ro, - W / 2, W / 2, b );
	const bend = ( phi0 ) => revolveProfile( sec, { segments: 14, closed: true, creaseAngle: 40, phiStart: phi0, phiLength: Math.PI / 2 } ).rotateZ( - Math.PI / 2 );
	const bf = bend( Math.PI / 2 ).translate( 0, yJ, zJ ); // up -> front
	const bb = bend( Math.PI ).translate( 0, yJ, - zJ ); // back -> up
	return mergeAll( [ topGeo, front, back, bf, bb ], 'shell' );

}

/** Bottom plate between the walls + tabs through the wall slots (flush with the outside). */
function bottomPlate( D ) {

	const { width: W, depth: Dp, t } = D;
	const zi = Dp / 2 - t - 0.0005, zo = Dp / 2 - 0.0002, x0 = W / 2 - 0.004;
	const outline = roundedRect( 2 * x0, 2 * zi, 0.0015 ), L = D.lighten;
	for ( const sx of [ - 1, 1 ] ) for ( const sz of [ - 1, 1 ] ) outline.holes.push( new THREE.Path().absarc( sx * L.at, sz * L.at, L.d / 2, 0, Math.PI * 2, true ) );
	const plate = createPlateGeometry( outline, { thickness: t, bevel: 0.0005, bevelSegments: 1, curveSegments: 24, creaseAngle: 40 } );
	// tabs: a hair thinner than the plate so the overlap stays inside it (no coplanar faces)
	const tabs = [];
	for ( const sx of [ - D.slot.x, D.slot.x ] ) for ( const sz of [ - 1, 1 ] ) {

		const len = zo - zi + 0.004;
		const g = createPlateGeometry( roundedRect( D.slot.len, len, 0.0004 ), { thickness: t - 0.0002, bevel: 0.0004, bevelSegments: 1, curveSegments: 2, creaseAngle: 40 } );
		tabs.push( g.translate( sx, - sz * ( zo - len / 2 ), 0 ) );

	}

	return mergeAll( [ plate, ...tabs ], 'bottom plate' ).rotateX( - Math.PI / 2 ).translate( 0, D.slot.y, 0 );

}

function roundedRect( w, h, r ) {

	const s = new THREE.Shape();
	s.moveTo( - w / 2 + r, - h / 2 ).lineTo( w / 2 - r, - h / 2 ).absarc( w / 2 - r, - h / 2 + r, r, - Math.PI / 2, 0 )
		.lineTo( w / 2, h / 2 - r ).absarc( w / 2 - r, h / 2 - r, r, 0, Math.PI / 2 )
		.lineTo( - w / 2 + r, h / 2 ).absarc( - w / 2 + r, h / 2 - r, r, Math.PI / 2, Math.PI )
		.lineTo( - w / 2, - h / 2 + r ).absarc( - w / 2 + r, - h / 2 + r, r, Math.PI, Math.PI * 1.5 );
	return s;

}

/** DOM tube: from the bottom plate to the rim, rounded outer rim edge, small inner chamfer. */
function tubeGeometry( D, s ) {

	const ro = D.tubeOD / 2, ri = D.tubeID / 2, y0 = s.floorY, y1 = s.rimY;
	const fr = 0.0014, ch = 0.0006;
	const prof = [ [ ri, y0 ], [ ro, y0 ], [ ro, y1 - fr ] ];
	for ( let k = 1; k <= 4; k ++ ) {

		const a = ( k / 4 ) * Math.PI / 2;
		prof.push( [ ro - fr + Math.cos( a ) * fr, y1 - fr + Math.sin( a ) * fr ] );

	}

	prof.push( [ ri + ch, y1 ], [ ri, y1 - ch ] );
	return revolveProfile( prof, { segments: 72, closed: true, creaseAngle: 35 } ).translate( s.x, 0, s.z );

}

// ---- fit -----------------------------------------------------------------------------------------

/** Coaxial envelope radius of a bar at bar-local x (barSpec.sections, mirrored). */
function envAt( spec, x ) {

	const ax = Math.abs( x );
	let r = 0;
	for ( const [ a, b, rad ] of spec.sections ) if ( ax >= a - 1e-9 && ax <= b + 1e-9 ) r = Math.max( r, rad );
	return r;

}

/** Distance from point (px, pz) to a 2D polygon (0 if inside). */
function polyDist( pts, px, pz ) {

	let inside = false, d = Infinity;
	for ( let i = 0, j = pts.length - 1; i < pts.length; j = i ++ ) {

		const [ ax, az ] = pts[ i ], [ bx, bz ] = pts[ j ];
		if ( ( az > pz ) !== ( bz > pz ) && px < ( bx - ax ) * ( pz - az ) / ( bz - az ) + ax ) inside = ! inside;
		const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1e-18;
		const u = Math.max( 0, Math.min( 1, ( ( px - ax ) * ex + ( pz - az ) * ez ) / l2 ) );
		d = Math.min( d, Math.hypot( ax + ex * u - px, az + ez * u - pz ) );

	}

	return inside ? 0 : d;

}

/** Clip a triangle (array of Vector3) to y in [y0, y1] (Sutherland-Hodgman on two planes). */
function clipY( tri, y0, y1 ) {

	let poly = tri;
	for ( const [ lim, keepAbove ] of [ [ y0, true ], [ y1, false ] ] ) {

		const out = [];
		for ( let i = 0; i < poly.length; i ++ ) {

			const a = poly[ i ], c = poly[ ( i + 1 ) % poly.length ];
			const ia = keepAbove ? a.y >= lim : a.y <= lim, ic = keepAbove ? c.y >= lim : c.y <= lim;
			if ( ia ) out.push( a );
			if ( ia !== ic ) out.push( a.clone().lerp( c, ( lim - a.y ) / ( c.y - a.y ) ) );

		}

		poly = out;
		if ( ! poly.length ) break;

	}

	return poly;

}

function worldTriangles( obj, filter = () => true ) {

	const tris = [];
	obj.updateMatrixWorld( true );
	obj.traverse( ( o ) => {

		if ( ! o.isMesh || o.isInstancedMesh || ! filter( o ) ) return;
		const p = o.geometry.attributes.position, idx = o.geometry.index;
		const n = idx ? idx.count : p.count;
		const v = ( i ) => V3().fromBufferAttribute( p, idx ? idx.getX( i ) : i ).applyMatrix4( o.matrixWorld );
		for ( let i = 0; i < n; i += 3 ) tris.push( [ v( i ), v( i + 1 ), v( i + 2 ) ] );

	} );
	return tris;

}

function worldVertices( obj, step = 1 ) {

	const out = [];
	obj.updateMatrixWorld( true );
	obj.traverse( ( o ) => {

		if ( ! o.isMesh || o.isInstancedMesh ) return;
		const p = o.geometry.attributes.position;
		for ( let i = 0; i < p.count; i += step ) out.push( V3().fromBufferAttribute( p, i ).applyMatrix4( o.matrixWorld ) );

	} );
	return out;

}

/**
 * Measure every stored bar against the holder's real triangles and its neighbours.
 * @returns [{ name, pass, detail }]
 */
export function measureStorage( root ) {

	root.updateMatrixWorld( true );
	const holderMeshes = new Set();
	for ( const c of root.children ) if ( c.isMesh ) holderMeshes.add( c );
	const holderTris = worldTriangles( root, ( o ) => holderMeshes.has( o ) );
	const topY = Math.max( ...holderTris.flat().map( ( v ) => v.y ) );
	const mm = ( v ) => ( v * 1000 ).toFixed( 2 );
	const out = [];
	// a stored bar is vertical: bar-local x = world y - the bar centre's y
	const axisOf = ( s ) => {

		const e = s.holder.matrixWorld.elements;
		return { x: e[ 12 ], z: e[ 14 ], toBar: ( v ) => v.y - e[ 13 ] };

	};
	const maxRadius = ( spec, xa, xb ) => {

		let r = 0;
		const lo = Math.min( xa, xb ), hi = Math.max( xa, xb );
		for ( const [ a, b, rad ] of spec.sections ) if ( ( b >= lo && a <= hi ) || ( - a >= lo && - b <= hi ) ) r = Math.max( r, rad );
		return r;

	};

	for ( const s of root.userData.stored ) {

		const spec = s.bar.userData.barSpec;
		const slot = root.userData.anchors.barSlots.find( ( q ) => q.name === s.slot );
		const ax = axisOf( s );
		const verts = worldVertices( s.bar );
		const lowY = Math.min( ...verts.map( ( v ) => v.y ) );
		// 1. seat: sleeve end on the bottom plate (or collar face on the rim)
		const seatY = s.rest === 'end' ? slot.floor.y : slot.top.y;
		let seatGap;
		if ( s.rest === 'end' ) seatGap = lowY - seatY;
		else seatGap = Math.min( ...verts.filter( ( v ) => Math.hypot( v.x - ax.x, v.z - ax.z ) > slot.boreRadius ).map( ( v ) => v.y ) ) - seatY;

		// 2. bore clearance: holder triangles in the bar's height band vs the bar's coaxial envelope
		let clear = Infinity;
		for ( const tri of holderTris ) {

			const poly = clipY( tri, lowY + 0.0005, ( s.rest === 'end' ? topY : slot.top.y ) - 0.0003 );
			if ( poly.length < 3 ) continue;
			const d = polyDist( poly.map( ( v ) => [ v.x, v.z ] ), ax.x, ax.z );
			if ( d > 0.12 ) continue;
			const ys = poly.map( ( v ) => v.y );
			clear = Math.min( clear, d - maxRadius( spec, ax.toBar( V3( 0, Math.min( ...ys ), 0 ) ), ax.toBar( V3( 0, Math.max( ...ys ), 0 ) ) ) );

		}

		// 3. nothing of the bar below the holder top outside its bore
		let stray = 0;
		for ( const v of verts ) if ( v.y < topY - 0.0003 && Math.hypot( v.x - slot.top.x, v.z - slot.top.z ) > slot.boreRadius - 0.0001 ) stray ++;
		const tilt = THREE.MathUtils.radToDeg( V3( 1, 0, 0 ).applyQuaternion( s.holder.getWorldQuaternion( new THREE.Quaternion() ) ).angleTo( V3( 0, 1, 0 ) ) );
		const pass = Math.abs( seatGap ) <= 0.0005 && clear >= 0 && stray === 0 && tilt < 0.05;
		out.push( { name: `${s.slot} ${s.id}${s.options.variant ? ':' + s.options.variant : ''}`, pass, detail: `rests on its ${s.rest === 'end' ? 'sleeve end (plate)' : 'collar (rim)'} gap ${mm( seatGap )} mm, bore clearance ${mm( clear )} mm, ${stray} stray vertices below the top, axis ${tilt.toFixed( 3 )} deg off vertical` } );

	}

	// 4. neighbours: vertices of each bar vs the coaxial envelope of every other bar
	const S = root.userData.stored;
	for ( let i = 0; i < S.length; i ++ ) {

		const vi = worldVertices( S[ i ].bar, 3 );
		let worst = Infinity, who = '';
		for ( let j = 0; j < S.length; j ++ ) {

			if ( i === j ) continue;
			const aj = axisOf( S[ j ] ), sj = S[ j ].bar.userData.barSpec;
			for ( const v of vi ) {

				const d = Math.hypot( v.x - aj.x, v.z - aj.z );
				if ( d > 0.4 ) continue;
				const x = aj.toBar( v );
				if ( Math.abs( x ) > sj.length / 2 ) continue;
				const c = d - envAt( sj, x );
				if ( c < worst ) {

					worst = c;
					who = S[ j ].slot;

				}

			}

		}

		const pass = worst > 0.002;
		out.push( { name: `${S[ i ].slot} neighbours`, pass, detail: `closest other bar ${who || '-'}: ${worst === Infinity ? 'clear' : mm( worst ) + ' mm'}` } );

	}

	return out;

}

/** tools/check-fit.mjs hook: the showcase + the all-Olympic load. */
export async function checkFits() {

	const out = [];
	for ( const load of [ 'showcase', 'olympic' ] ) {

		const root = build( { load } );
		for ( const r of measureStorage( root ) ) out.push( { ...r, name: `${load}: ${r.name}` } );

	}

	return out;

}
