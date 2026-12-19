// Resistance band board (`band-board`). Two folded steel hangers end to end, ten flat prongs each, with loop bands
// hanging over the prongs, sorted and colour-coded by width from 6 mm to 102 mm.
//
// build( { contents = true, panel = false, detail = 'high', finish } )
//   contents  false = empty hangers
//   panel     true = with a plain wall section from the floor up, board at its mounting height
// userData.mount: wall piece; userData.anchors.prongs: middle of each prong's top face (length along +Z).
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish } from '../../core/finish.js';
import { MeshBuilder, revolveProfile, createBevelBoxGeometry, INCH, GAUGE } from '../../geometry/index.js';
import { createHexBoltHeadGeometry, mergeAll } from '../../geometry/hardware.js';
import { bentSheet } from '../foam-rollers/bent-sheet.js';

const MM = 0.001, rad = THREE.MathUtils.degToRad;

export const HANGER = Object.freeze( {
	length: 23.5 * INCH, plate: 4 * INCH, depth: 8 * INCH, t: GAUGE[ 11 ], rIn: 3 * MM, bevel: 0.6 * MM,
	prong: 1 * INCH, prongs: 10, web: 9 * MM, tip: 15 * MM, tipAngle: 40,
	hole: 0.4375 * INCH, holesX: [ 22.5 * INCH, 16 * INCH ], holesY: 2.5 * INCH, gap: 38.1 * MM, count: 2, mountHeight: 0.8,
} );

/** Loop bands, 41 in flat length: width and thickness in inches. */
export const BANDS = Object.freeze( {
	orange: { w: 0.25, t: 0.18 }, red: { w: 0.5, t: 0.18 }, blue: { w: 0.5, t: 0.25 }, green: { w: 1.13, t: 0.18 },
	black: { w: 1.75, t: 0.18 }, purple: { w: 2.5, t: 0.18 }, crimson: { w: 3.25, t: 0.18 }, silver: { w: 4, t: 0.25 },
} );
const LOOP = 2 * 41 * INCH;
// what hangs on each prong, left to right
const LOAD = [ [ 'orange', 6 ], [ 'orange', 5 ], [ 'red', 5 ], [ 'red', 5 ], [ 'blue', 5 ], [ 'blue', 4 ], [ 'green', 4 ], [ 'green', 4 ], [ 'green', 3 ], [ 'black', 3 ], [ 'black', 3 ], [ 'black', 2 ], [ 'purple', 2 ], [ 'purple', 2 ], [ 'purple', 2 ], [ 'crimson', 1 ], [ 'crimson', 1 ], [ 'crimson', 1 ], [ 'silver', 1 ], [ 'silver', 1 ] ];

const DETAIL = { high: { strand: 11, turn: 10, corner: 3, steps: 4 }, low: { strand: 5, turn: 6, corner: 2, steps: 2 } };
const ease = ( x ) => { const c = Math.min( 1, Math.max( 0, x ) ); return c * c * ( 3 - 2 * c ); };
const noise = ( n ) => { const x = Math.sin( n * 12.9898 + 4.1 ) * 43758.5453; return x - Math.floor( x ); };

/** One hanger from one folded sheet: wall side on z = 0, top edge on y = 0, centred in x. */
function hangerGeometry( det ) {

	const H = HANGER, t = H.t, rn = H.rIn + t / 2, L90 = rn * Math.PI / 2, hw = H.length / 2;
	const fold = H.plate - t - H.rIn + L90 / 2, flat = fold + L90 / 2 + ( H.depth - t - H.rIn - H.tip ), tipL = H.tip / Math.cos( rad( H.tipAngle ) );
	const end = flat + tipL, web = fold + L90 / 2 + H.web, c = 6 * MM, r = 5 * MM, e = 4 * MM;
	const s = new THREE.Shape(), pitch = ( H.length - H.prong ) / ( H.prongs - 1 );
	s.moveTo( 0, - hw + c );
	s.quadraticCurveTo( 0, - hw, c, - hw );
	for ( let i = 0; i < H.prongs; i ++ ) {

		const a = - hw + i * pitch, b = a + H.prong;
		s.lineTo( end - e, a ); s.quadraticCurveTo( end, a, end, a + e ); s.lineTo( end, b - e ); s.quadraticCurveTo( end, b, end - e, b );
		if ( i === H.prongs - 1 ) break;
		const n = a + pitch;
		s.lineTo( web + r, b ); s.quadraticCurveTo( web, b, web, b + r ); s.lineTo( web, n - r ); s.quadraticCurveTo( web, n, web + r, n );

	}

	s.lineTo( c, hw );
	s.quadraticCurveTo( 0, hw, 0, hw - c );
	s.closePath();
	const yh = ( H.plate - H.holesY ) / 2;
	for ( const w of H.holesX ) for ( const x of [ - w / 2, w / 2 ] ) for ( const y of [ yh, yh + H.holesY ] ) s.holes.push( new THREE.Path( Array.from( { length: 18 }, ( _, k ) => { const a = - ( k / 18 ) * Math.PI * 2; return new THREE.Vector2( y + H.hole / 2 * Math.cos( a ), x + H.hole / 2 * Math.sin( a ) ); } ) ) );
	const g = bentSheet( s, { t, bevel: H.bevel, bends: [ { at: fold, angle: 90, r: H.rIn }, { at: flat, angle: H.tipAngle, r: 6 * MM } ], steps: det.steps, curveSegments: 3 } );
	const p = g.attributes.position, n = g.attributes.normal;
	for ( let i = 0; i < p.count; i ++ ) { p.setXYZ( i, p.getY( i ), - p.getX( i ), p.getZ( i ) + t / 2 ); n.setXYZ( i, n.getY( i ), - n.getX( i ), n.getZ( i ) ); }
	return g;

}

/** Centre line of a hanging loop in its own plane (x, y), prong top at y = 0; drop = height of the straight part. */
function loopPath( o, drop, det ) {

	const a = HANGER.prong / 2, c = HANGER.bevel, T = o.t, r = c + 0.06 * MM + T / 2, x0 = a - c + r, pts = [];
	for ( let i = 0; i <= det.corner; i ++ ) { const u = Math.PI / 2 * ( 1 - i / det.corner ); pts.push( [ a - c + r * Math.cos( u ), - c + r * Math.sin( u ) ] ); }
	const width = ( d ) => x0 - o.pinch * ease( ( d - 0.01 ) / 0.3 ) + o.bulge * ease( ( d - 0.5 * drop ) / ( 0.5 * drop ) );
	for ( let i = 1; i <= det.strand; i ++ ) { const k = i / det.strand, d = c + HANGER.t + ( drop - c - HANGER.t ) * ( 0.35 * k + 0.65 * k * k ); pts.push( [ width( d ), - d ] ); }
	const xb = width( drop ), half = pts.slice();
	for ( let i = 1; i < det.turn; i ++ ) { const u = ( i / det.turn ) * Math.PI; pts.push( [ xb * Math.cos( u ), - drop - xb * 1.2 * Math.sin( u ) ] ); }
	for ( const [ x, y ] of half.reverse() ) pts.push( [ - x, y ] );
	return pts;

}

const perimeter = ( p ) => p.reduce( ( s, q, i ) => { const n = p[ ( i + 1 ) % p.length ]; return s + Math.hypot( n[ 0 ] - q[ 0 ], n[ 1 ] - q[ 1 ] ); }, 0 );

/** A loop band over a prong: width along z, centred on z = 0; sways and twists more the further it hangs. */
function bandGeometry( o, det ) {

	let lo = 0.6, hi = 1.1;
	for ( let i = 0; i < 24; i ++ ) { const m = ( lo + hi ) / 2; if ( perimeter( loopPath( o, m, det ) ) < LOOP ) lo = m; else hi = m; }
	const pts = loopPath( o, lo, det ), n = pts.length, b = new MeshBuilder(), w = o.w / 2, t = o.t / 2, c = Math.min( 0.9 * MM, o.t * 0.2 );
	// section: (out, z) with its normals; the small chamfers shade as round edges
	const sec = [ [ t, - w + c, 1, 0 ], [ t, w - c, 1, 0 ], [ t - c, w, 0, 1 ], [ - t + c, w, 0, 1 ], [ - t, w - c, - 1, 0 ], [ - t, - w + c, - 1, 0 ], [ - t + c, - w, 0, - 1 ], [ t - c, - w, 0, - 1 ] ];
	const rows = [];
	let along = 0;
	for ( let i = 0; i <= n; i ++ ) {

		const p = pts[ i % n ], a = pts[ ( i - 1 + n ) % n ], d = pts[ ( i + 1 ) % n ];
		// mitred offset so the thickness holds round the corners
		const u = [ p[ 0 ] - a[ 0 ], p[ 1 ] - a[ 1 ] ], v = [ d[ 0 ] - p[ 0 ], d[ 1 ] - p[ 1 ] ], lu = Math.hypot( ...u ), lv = Math.hypot( ...v );
		if ( i ) along += lu;
		let nx = - u[ 1 ] / lu - v[ 1 ] / lv, ny = u[ 0 ] / lu + v[ 0 ] / lv;
		const l = Math.hypot( nx, ny ), m = 2 / l;
		nx /= l; ny /= l;
		const k = ease( - p[ 1 ] / lo ), tw = o.twist * k, cs = Math.cos( tw ), sn = Math.sin( tw ), sx = o.sway * k + o.wave * k * ( 1 - k ) * 4 * Math.sin( p[ 1 ] * 7.5 + o.phase ) + ( p[ 0 ] > 0 ? 1 : - 1 ) * 0.5 * o.wave * 4 * k * ( 1 - k ) * Math.sin( p[ 1 ] * 5 + 2 * o.phase );
		rows.push( sec.map( ( q ) => {

			const x = p[ 0 ] + nx * q[ 0 ] * m, y = p[ 1 ] + ny * q[ 0 ] * m, mx = nx * q[ 2 ];
			return b.vertex( [ x * cs + q[ 1 ] * sn + sx, y, - x * sn + q[ 1 ] * cs ], [ mx * cs + q[ 3 ] * sn, ny * q[ 2 ], - mx * sn + q[ 3 ] * cs ], along, q[ 1 ] );

		} ) );

	}

	for ( let i = 0; i < n; i ++ ) b.strip( rows[ i ], rows[ i + 1 ], true );
	return b.build( 'band' );

}

export function build( options = {} ) {

	const det = DETAIL[ options.detail ] ?? DETAIL.high, H = HANGER;
	const contents = options.contents !== false && options.contents !== 'false';
	const panel = options.panel === true || options.panel === 'true';
	const root = new THREE.Group(), body = new THREE.Group();
	root.name = 'band-board';
	body.name = 'board';
	root.add( body );
	const add = ( geo, slot, name, o = {}, parent = body ) => { const m = new THREE.Mesh( geo, undefined ); m.name = name; finishTag( m, slot, o ); parent.add( m ); return m; };

	const steel = [], bolts = [], prongs = [], pitch = ( H.length - H.prong ) / ( H.prongs - 1 ), yTop = - H.plate + H.t;
	for ( let h = 0; h < H.count; h ++ ) {

		const x = ( h - ( H.count - 1 ) / 2 ) * ( H.length + H.gap );
		steel.push( hangerGeometry( det ).translate( x, 0, 0 ) );
		for ( const sx of [ - 1, 1 ] ) for ( const y of [ - ( H.plate - H.holesY ) / 2, - ( H.plate + H.holesY ) / 2 ] ) {

			const flange = revolveProfile( [ [ 4 * MM, 0 ], [ 11 * MM, 0 ], [ 11 * MM, 1 * MM ], [ 10.2 * MM, 1.7 * MM ], [ 4 * MM, 1.7 * MM ] ], { segments: 24, closed: true } );
			for ( const g of [ flange, createHexBoltHeadGeometry( { acrossFlats: 14 * MM, height: 6.5 * MM } ).translate( 0, 1.7 * MM, 0 ) ] ) bolts.push( g.rotateX( Math.PI / 2 ).translate( x + sx * H.holesX[ 0 ] / 2, y, H.t ) );

		}

		for ( let i = 0; i < H.prongs; i ++ ) prongs.push( new THREE.Vector3( x - H.length / 2 + H.prong / 2 + i * pitch, yTop, H.depth / 2 ) );

	}

	add( mergeAll( steel, 'hangers' ), 'frame', 'hangers' );
	add( mergeAll( bolts, 'bolts' ), 'hardware', 'bolts' );

	const z0 = 21 * MM, z1 = H.depth - H.tip - 4 * MM; // clear of the slot's round root and of the tip's bend
	let count = 0;
	if ( contents ) {

		const by = {};
		LOAD.forEach( ( [ id, n ], i ) => {

			// bands on one prong hang alike, with a little of their own
			const B = BANDS[ id ], w = B.w * INCH, t = B.t * INCH, narrow = 1 - ease( ( w - 8 * MM ) / ( 60 * MM ) ), gap = Math.min( 5 * MM, ( z1 - z0 - n * w ) / Math.max( 1, n ) );
			const bulge = ( 5 + 3 * noise( i + 80 ) ) * MM;
			// what is left to the middle between two prongs is shared by sway and twist
			const room = pitch / 2 - 1 * MM - ( H.prong / 2 + t + bulge + 0.6 * MM + 0.5 * MM ), sign = ( k ) => ( noise( i + k ) - 0.5 ) * 2;
			const sway = sign( 40 ) * 0.4 * room, tMax = Math.min( rad( 5 + 17 * narrow ), Math.asin( Math.min( 0.9, ( 0.45 * room ) / ( w / 2 ) ) ) ), twist = sign( 0 ) * tMax;
			const wave = ( 1 + 2 * narrow ) * MM, phase = noise( i + 160 ) * 6, pinch = ( 2 + 5 * noise( i + 200 ) ) * MM;
			const used = n * w + ( n - 1 ) * gap, start = z0 + Math.min( 1, 0.25 + 0.5 * noise( i + 120 ) ) * Math.max( 0, z1 - z0 - used );
			for ( let k = 0; k < n; k ++ ) {

				const own = ( s ) => noise( i * 31 + k * 7 + s ) - 0.5;
				const g = bandGeometry( { w, t, pinch: pinch + 2 * MM * own( 1 ), wave: wave * ( 0.8 + 0.4 * own( 5 ) ), phase: phase + own( 6 ), bulge: bulge + 3 * MM * own( 2 ), twist: twist * ( 0.85 + 0.3 * own( 3 ) ), sway: sway + own( 4 ) * 0.2 * room }, det );
				( by[ id ] ??= [] ).push( g.translate( prongs[ i ].x, yTop, start + w / 2 + k * ( w + gap ) ) );
				count ++;

			}

		} );
		for ( const [ id, list ] of Object.entries( by ) ) add( mergeAll( list, `bands-${id}` ), `band-${id}`, `bands-${id}` );

	}

	// stand it on y = 0 and centre the footprint
	const box = new THREE.Box3().setFromObject( body ), wall = 12 * MM, lift = panel ? H.mountHeight : 0;
	const back = panel ? - wall : 0, dz = - ( box.max.z + back ) / 2, cx = - ( box.min.x + box.max.x ) / 2;
	body.position.set( cx, lift - box.min.y, dz );
	if ( panel ) {

		const h = 2.15;
		add( createBevelBoxGeometry( { width: 1.6, height: h, depth: wall, radius: 1.5 * MM, segments: 2 } ).translate( 0, h / 2, - wall / 2 + dz ), 'panel', 'wall-section', {}, root );

	}

	for ( const p of prongs ) p.add( body.position );
	root.userData.anchors = { prongs };
	root.userData.mount = { kind: 'wall', height_m: H.mountHeight, backZ: dz, holes: 'four per hanger, 571 x 63 mm' };
	root.userData.dims = { width: box.max.x - box.min.x, depth: box.max.z, height: box.max.y - box.min.y, bands: count };
	return initFinish( root, meta, options.finish );

}
