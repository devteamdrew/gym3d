// Changing-room locker block: three 400 mm columns (one, two and three doors) in solid laminate on aluminium bodies.
// Dimensions and their sources: Metres, +Z = front, origin floor centre.
//
// Each door is a group on its own hinge line (hung on the right, in the gap between two columns, stops at 90 deg).
// The fittings that ride on the doors (lock plates, hinge leaves, keys, straps) are instanced over all doors and follow
// the door groups, so the whole block stays near 25 draw calls.
import * as THREE from 'three';
import * as G from '../../geometry/index.js';
import { finishTag, initFinish } from '../../core/finish.js';
import { PartBin, cylY, ringY } from '../_shared/linear-carriage.js';
import meta from './meta.json';

const mm = 0.001;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const M4 = ( x = 0, y = 0, z = 0 ) => new THREE.Matrix4().makeTranslation( x, y, z );
/** Edge-broken box: two bevel steps on big parts, one on small ones (they are millimetres across on screen). */
function boxAt( cx, cy, cz, sx, sy, sz, r ) {

	return G.createBevelBoxGeometry( { width: sx, height: sy, depth: sz, radius: Math.min( r, sx / 3, sy / 3, sz / 3 ), segments: Math.max( sx, sy, sz ) > 0.2 && r > 0.0009 ? 2 : 1 } ).translate( cx, cy, cz );

}

const box = ( x0, x1, y0, y1, z0, z1, r = 1.2 ) => boxAt( ( x0 + x1 ) / 2 * mm, ( y0 + y1 ) / 2 * mm, ( z0 + z1 ) / 2 * mm, ( x1 - x0 ) * mm, ( y1 - y0 ) * mm, ( z1 - z0 ) * mm, r * mm );

/** All sizes in mm. */
export const DIM = {
	col: 400, cols: 3, panel: 15, zBack: - 250, zFront: 250, top: 1930,
	plinth: { h: 100, back: - 250, front: 205 },
	base: 130, cap: 1915, stile: 32,
	door: { t: 10, w: 388, y0: 112, y1: 1928, gapY: 6, skin: 0.8 },
	hinge: { a: 3.5, z: 247.5, r: 2.8, h: 54 }, // pivot axis: a = distance from the door edge, z = depth
	lockX: 45.5, // lock axis from the door's free edge
	tiers: [ 1, 2, 3 ],
};

const D = DIM, HX = D.col * D.cols / 2;

/** Flat panel in the XY plane with rounded slots cut through; centred on z. slots: [ cx, cy, w, h ]. */
function panel( x0, x1, y0, y1, z0, z1, slots = [], bevel = 0.5, r = 2 ) {

	const cx = ( x0 + x1 ) / 2, cy = ( y0 + y1 ) / 2, s = G.roundedRectShape( ( x1 - x0 ) * mm, ( y1 - y0 ) * mm, r * mm, 2 );
	for ( const [ sx, sy, w, h ] of slots ) {

		const p = new THREE.Path(), rr = h / 2 * mm, hx = ( w / 2 ) * mm - rr, ox = ( sx - cx ) * mm, oy = ( sy - cy ) * mm;
		p.absarc( ox - hx, oy, rr, Math.PI / 2, Math.PI * 1.5, false );
		p.absarc( ox + hx, oy, rr, - Math.PI / 2, Math.PI / 2, false );
		p.closePath();
		s.holes.push( p );

	}

	return G.createPlateGeometry( s, { thickness: ( z1 - z0 ) * mm, bevel: bevel * mm, bevelSegments: 1, curveSegments: 3 } ).translate( cx * mm, cy * mm, ( z0 + z1 ) / 2 * mm );

}

const tube = ( pts, r, o = {} ) => new THREE.TubeGeometry( new THREE.CatmullRomCurve3( pts, false, 'centripetal' ), o.n ?? 14, r, o.seg ?? 8, false );
const ball = ( r, p ) => new THREE.SphereGeometry( r, 10, 7 ).translate( p.x, p.y, p.z );
const toFront = ( g ) => g.rotateX( Math.PI / 2 ); // +Y -> +Z

/** Every door: { col, row, n, x0 (free edge), y0, y1 }. Numbered column by column, top first. */
export function doorLayout() {

	const out = [];
	D.tiers.forEach( ( n, c ) => {

		const h = ( D.door.y1 - D.door.y0 - ( n - 1 ) * D.door.gapY ) / n;
		for ( let k = 0; k < n; k ++ ) {

			const y1 = D.door.y1 - k * ( h + D.door.gapY );
			out.push( { id: String( out.length + 1 ), col: c, row: k, n, x0: - HX + c * D.col + 6, y0: y1 - h, y1, h } );

		}

	} );
	return out;

}

// ---- fixed carcass --------------------------------------------------------------------------------------------
function carcass( doors ) {

	const bin = new PartBin();
	// plinth: three boards and a top rail, set back at the front
	const P = D.plinth;
	bin.add( 'core', box( - HX, HX, 0, P.h, P.front - 16, P.front, 1 ) );
	bin.add( 'core', box( - HX, HX, 0, P.h, P.back, P.back + 16, 1 ) );
	for ( const x of [ - HX, - 208, 192, HX - 16 ] ) bin.add( 'core', box( x, x + 16, 0, P.h, P.back + 16, P.front - 16, 1 ) );
	// moulded base and top trays, right across the block
	bin.add( 'mouldings', box( - HX, HX, P.h, D.base, D.zBack, 236, 3 ) );
	bin.add( 'mouldings', box( - HX, HX, D.cap, D.top, D.zBack, 236, 3 ) );
	// end panels: black core between two decor faces, stopping just behind the doors; four satin fixings each
	for ( const s of [ - 1, 1 ] ) {

		const at = ( a, b ) => ( s > 0 ? [ HX + a, HX + b ] : [ - HX - b, - HX - a ] );
		bin.add( 'core', box( ...at( 0.8, D.panel - 0.8 ), P.h, D.top, D.zBack, 238.5, 0.5 ) );
		bin.add( 'doors', box( ...at( 0, 0.9 ), P.h, D.top, D.zBack, 238.5, 0.3 ) );
		bin.add( 'doors', box( ...at( D.panel - 0.9, D.panel ), P.h, D.top, D.zBack, 238.5, 0.3 ) );

	}

	const inner = D.col / 2 - D.stile;
	D.tiers.forEach( ( n, c ) => {

		const cx = - HX + ( c + 0.5 ) * D.col, hw = D.col / 2 - 0.5, t = 1.6, R = 25;
		// body: one folded sheet, left side + back + right side, with rounded rear corners
		const s = new THREE.Shape(), zb = D.zBack + 1, zf = 216;
		const X = ( v ) => ( cx + v ) * mm, Y = ( v ) => - v * mm; // shape y = -z
		s.moveTo( X( - hw ), Y( zf ) );
		s.lineTo( X( - hw ), Y( zb + R ) );
		s.absarc( X( - hw + R ), Y( zb + R ), R * mm, Math.PI, Math.PI / 2, true );
		s.lineTo( X( hw - R ), Y( zb ) );
		s.absarc( X( hw - R ), Y( zb + R ), R * mm, Math.PI / 2, 0, true );
		s.lineTo( X( hw ), Y( zf ) );
		s.lineTo( X( hw - t ), Y( zf ) );
		s.lineTo( X( hw - t ), Y( zb + R ) );
		s.absarc( X( hw - R ), Y( zb + R ), ( R - t ) * mm, 0, Math.PI / 2, false );
		s.lineTo( X( - hw + R ), Y( zb + t ) );
		s.absarc( X( - hw + R ), Y( zb + R ), ( R - t ) * mm, Math.PI / 2, Math.PI, false );
		s.lineTo( X( - hw + t ), Y( zf ) );
		s.closePath();
		bin.add( 'bodies', G.createPlateGeometry( s, { thickness: ( D.cap - D.base ) * mm, bevel: 0, curveSegments: 8 } ).rotateX( - Math.PI / 2 ).translate( 0, ( D.cap + D.base ) / 2 * mm, 0 ) );
		// door frame: two stiles and a head and a foot rail, black anodised
		for ( const q of [ - 1, 1 ] ) bin.add( 'core', box( Math.min( q * ( D.col / 2 ), q * inner ) + cx, Math.max( q * ( D.col / 2 ), q * inner ) + cx, D.base, D.cap, 215, 237, 0.8 ) );
		bin.add( 'core', box( cx - inner, cx + inner, D.cap - 26, D.cap, 217, 236, 0.8 ) );
		bin.add( 'core', box( cx - inner, cx + inner, D.base, D.base + 12, 217, 236, 0.8 ) );
		// moulded shelf between tiers (and the hat shelf of the tall locker): tray + vented front lip
		const slots = Array.from( { length: 7 }, ( _, k ) => [ cx - 126 + k * 42, 0, 30, 5 ] );
		const shelf = ( y, zFront ) => {

			bin.add( 'mouldings', box( cx - hw + t, cx + hw - t, y - 5, y, zb + t + 6, zFront - 3, 1 ) );
			bin.add( 'mouldings', panel( cx - inner, cx + inner, y - 34, y + 3, zFront - 4, zFront, slots.map( ( [ a, , w, h ] ) => [ a, y - 19, w, h ] ), 0.8, 3 ) );
			for ( const q of [ - 1, 1 ] ) bin.add( 'mouldings', box( Math.min( q * ( hw - t ), q * ( hw - t - 5 ) ) + cx, Math.max( q * ( hw - t ), q * ( hw - t - 5 ) ) + cx, y - 22, y - 4, zb + R + 8, zFront - 34, 1 ) );

		};

		const col = doors.filter( ( d ) => d.col === c );
		for ( const d of col.slice( 0, - 1 ) ) shelf( d.y0 - D.door.gapY / 2 + 8, 234 );
		if ( n === 1 ) {

			shelf( 1600, 196 );
			// hanging rail in two flanged sockets
			bin.add( 'metal', cylY( 11 * mm, ( 2 * hw - 2 * t ) * mm, { seg: 24 } ).rotateZ( - Math.PI / 2 ).translate( ( cx - hw + t ) * mm, 1532 * mm, - 20 * mm ) );
			for ( const q of [ - 1, 1 ] ) bin.add( 'metal', ringY( 18 * mm, 11 * mm, 9 * mm, { seg: 28 } ).rotateZ( - Math.PI / 2 ).translate( ( cx + ( q < 0 ? - hw + t : hw - t - 9 ) ) * mm, 1532 * mm, - 20 * mm ) );

		}

		// double coat hook on the back wall of the one and two door lockers
		if ( n < 3 ) for ( const d of col ) {

			const y = n === 1 ? 1440 : d.y1 - 130, z = zb + t;
			bin.add( 'metal', box( cx - 34, cx + 34, y - 14, y + 14, z, z + 4, 1.4 ) );
			for ( const q of [ - 1, 1 ] ) {

				const p = [ V( q * 18, 0, 3 ), V( q * 19, - 4, 20 ), V( q * 21, - 14, 36 ), V( q * 23, - 12, 50 ), V( q * 25, 6, 56 ) ].map( ( w ) => V( ( cx + w.x ) * mm, ( y + w.y ) * mm, ( z + w.z ) * mm ) );
				bin.add( 'metal', tube( p, 3.6 * mm ) );
				bin.add( 'metal', ball( 6 * mm, p[ 4 ] ) );
				bin.add( 'metal', cylY( 3.6 * mm, 2 * mm, { seg: 14 } ).rotateX( Math.PI / 2 ).translate( cx * mm + q * 29 * mm, ( y + 7 ) * mm, ( z + 3.4 ) * mm ) );

			}

		}

	} );

	// fixed half of every hinge: two outer knuckles, with a plate back to the stile
	for ( const d of doors ) for ( const y of hingeYs( d ) ) {

		const ax = d.x0 + D.door.w + D.hinge.a, hh = D.hinge.h / 2;
		for ( const q of [ - 1, 1 ] ) {

			const ya = y + ( q < 0 ? - hh : hh / 3 + 0.4 ), L = hh * 2 / 3 - 0.4;
			bin.add( 'metal', cylY( D.hinge.r * mm, L * mm, { seg: 12, chamfer: 0.0004 } ).translate( ax * mm, ya * mm, D.hinge.z * mm ) );
			bin.add( 'metal', box( ax + 0.4, ax + 2.5, ya, ya + L, 236.5, D.hinge.z, 0.3 ) );

		}

	}

	// satin fixings through the end panels
	for ( const s of [ - 1, 1 ] ) for ( const y of [ 300, 1740 ] ) for ( const z of [ - 160, 140 ] )
		bin.add( 'metal', cylY( 10 * mm, 2.4 * mm, { seg: 24, chamfer: 0.0008 } ).rotateZ( - s * Math.PI / 2 ).translate( s * ( HX + D.panel - 0.1 ) * mm, y * mm, z * mm ) );

	return bin.meshes( 'carcass', {
		core: [ 'core', { seed: 1 } ], mouldings: [ 'mouldings', { seed: 2 } ], doors: [ 'doors', { seed: 9 } ], bodies: [ 'bodies', { seed: 3 } ], metal: [ 'metal', { seed: 4 } ],
	} );

}

function hingeYs( d ) {

	return d.n === 1 ? [ d.y0 + 110, ( d.y0 + d.y1 ) / 2, d.y1 - 110 ] : [ d.y0 + 80, d.y1 - 80 ];

}

const lockY = ( d ) => ( d.n === 1 ? 1060 : d.y0 + d.h * 0.6 );

// ---- parts that ride on the doors (local frames: lock = lock axis on the door face, +Z out; hinge = pivot axis at hinge height) -------
function lockPlate() {

	const s = G.roundedRectShape( 40 * mm, 92 * mm, 7 * mm, 6 ), bin = [];
	const slot = new THREE.Path();
	slot.setFromPoints( G.roundedRectShape( 26 * mm, 14 * mm, 2 * mm, 3 ).getPoints( 3 ).map( ( p ) => new THREE.Vector2( p.x, p.y + 33 * mm ) ) );
	s.holes.push( slot );
	bin.push( G.createPlateGeometry( s, { thickness: 2.2 * mm, bevel: 0.6 * mm, bevelSegments: 2, curveSegments: 4 } ).translate( 0, 0, 1.1 * mm ) );
	for ( const y of [ 18, - 26 ] ) bin.push( toFront( G.revolveProfile( [ [ 0, 0 ], [ 5, 0 ], [ 4.7, 0.7 ], [ 3.4, 1.5 ], [ 1.6, 1.9 ], [ 0, 2 ] ].map( ( p ) => p.map( ( v ) => v * mm ) ), { segments: 12, creaseAngle: 60 } ) ).translate( 0, y * mm, 2 * mm ) );
	bin.push( toFront( G.revolveProfile( [ [ 0, 0 ], [ 12.5, 0 ], [ 12.5, 2.6 ], [ 11.4, 4 ], [ 10, 4 ], [ 9.4, 3 ], [ 0, 3 ] ].map( ( p ) => p.map( ( v ) => v * mm ) ), { segments: 24, creaseAngle: 35 } ) ).translate( 0, - 4 * mm, 2 * mm ) );
	return G.mergeAll( bin, 'lock-plate' ).translate( 0, 4 * mm, 0 );

}

/** Key, cylinder plug and cam tongue: one turning part on the lock axis (the cam points to the free edge when locked). */
function keyAndCam( key ) {

	const bin = [];
	bin.push( toFront( cylY( 9.2 * mm, 5.4 * mm, { seg: 22, chamfer: 0.0006 } ) ) );
	bin.push( toFront( cylY( 6 * mm, 40 * mm, { seg: 12 } ) ).translate( 0, 0, - 39 * mm ) );
	// cam: a flat steel tongue on the end of the plug, behind the stile
	const c = new THREE.Shape();
	c.absarc( 0, 0, 8 * mm, - Math.PI / 2, Math.PI / 2, false );
	c.lineTo( - 25 * mm, 6 * mm ); c.lineTo( - 29 * mm, 3 * mm ); c.lineTo( - 29 * mm, - 5 * mm ); c.lineTo( - 26 * mm, - 8 * mm ); c.closePath();
	bin.push( G.createPlateGeometry( c, { thickness: 3 * mm, bevel: 0.5 * mm, bevelSegments: 1, curveSegments: 6 } ).translate( 0, 0, - 38 * mm ) );
	bin.push( G.createPlateGeometry( G.polygonShape( 6, 5.8 * mm, false ), { thickness: 3.4 * mm, bevel: 0.3 * mm, bevelSegments: 1 } ).translate( 0, 0, - 41 * mm ) );
	if ( key ) {

		// key: blade + round bow with a hole, standing in the YZ plane
		const b = new THREE.Shape();
		b.absarc( 22 * mm, 0, 12 * mm, 0, Math.PI * 2, false );
		const ho = new THREE.Path(); ho.absarc( 24 * mm, 0, 5 * mm, 0, Math.PI * 2, true ); b.holes.push( ho );
		bin.push( G.createPlateGeometry( b, { thickness: 2.2 * mm, bevel: 0.5 * mm, bevelSegments: 1, curveSegments: 18 } ).rotateY( - Math.PI / 2 ) );
		bin.push( boxAt( 0, 0, 8 * mm, 2 * mm, 8 * mm, 10 * mm, 0.0003 ) );

	}

	return G.mergeAll( bin, 'key-cam' );

}

/** Wrist strap: a flat moulded band through the key bow, hanging in a relaxed curl. */
function strap() {

	const c = new THREE.CatmullRomCurve3( [ [ - 6, 2.9, 24 ], [ 0, - 3.1, 24 ], [ 8, - 12, 23.5 ], [ 13, - 36, 17 ], [ 9, - 62, 12 ], [ - 5, - 84, 13 ], [ - 22, - 95, 19 ], [ - 36, - 94, 25 ] ].map( ( p ) => V( ...p ).multiplyScalar( mm ) ), false, 'centripetal' );
	const b = new G.MeshBuilder(), N = 26, K = 8, rows = [];
	const up = V( 0, 0, 1 );
	for ( let i = 0; i <= N; i ++ ) {

		const u = i / N, p = c.getPointAt( u ), t = c.getTangentAt( u ), side = V().crossVectors( up, t ).normalize(), nn = V().crossVectors( t, side ).normalize();
		// narrow through the key, wide on the wrist, rounded tip; band lies across `nn` (thin along `side`)
		const w = ( 2.2 + 4.2 * THREE.MathUtils.smoothstep( u, 0.1, 0.4 ) ) * mm * Math.sqrt( Math.max( 0.02, 1 - Math.max( 0, ( u - 0.93 ) / 0.07 ) ** 2 ) ), th = 1.3 * mm;
		const row = [];
		for ( let k = 0; k < K; k ++ ) {

			const a = k / K * Math.PI * 2, ca = Math.cos( a ), sa = Math.sin( a );
			row.push( b.vertex( p.clone().addScaledVector( side, th * ca ).addScaledVector( nn, w * sa ), side.clone().multiplyScalar( ca / th ).addScaledVector( nn, sa / w ), u, k / K ) );

		}

		rows.push( row );

	}

	for ( let i = 0; i < N; i ++ ) b.strip( rows[ i ], rows[ i + 1 ], true );
	for ( const [ i, s ] of [ [ 0, - 1 ], [ N, 1 ] ] ) {

		const p = c.getPointAt( i / N ), n = c.getTangentAt( i / N ).multiplyScalar( s ), m = b.vertex( p, n );
		const ring = rows[ i ].map( ( v ) => b.vertex( [ b.pos[ v * 3 ], b.pos[ v * 3 + 1 ], b.pos[ v * 3 + 2 ] ], n ) );
		for ( let k = 0; k < K; k ++ ) b.tri( m, ring[ k ], ring[ ( k + 1 ) % K ] );

	}

	// stud near the tip
	const tip = c.getPointAt( 0.9 ), tn = c.getTangentAt( 0.9 ), sd = V().crossVectors( up, tn ).normalize();
	const stud = cylY( 2.6 * mm, 4.4 * mm, { seg: 14 } ).applyQuaternion( new THREE.Quaternion().setFromUnitVectors( V( 0, 1, 0 ), sd ) ).translate( tip.x, tip.y, tip.z );
	return G.mergeAll( [ b.build(), stud ], 'strap' );

}

/** Moving half of a hinge in the pivot frame: middle knuckle, web, leaf behind the door, fixing disc on its face. */
function hingeLeaf() {

	const H = D.hinge, h = H.h / 3 - 0.8, zb = D.zFront - D.door.t - H.z, zf = D.zFront - H.z, bin = [];
	bin.push( cylY( H.r * mm, h * mm, { seg: 12, chamfer: 0.0004 } ).translate( 0, - h / 2 * mm, 0 ) );
	bin.push( box( - 3.2, - 1.6, - h / 2, h / 2, zb - 1.8, 0, 0.3 ) );
	bin.push( box( - 46, - 1.6, - h / 2, h / 2, zb - 1.8, zb, 0.4 ) );
	bin.push( toFront( G.revolveProfile( [ [ 0, 0 ], [ 12, 0 ], [ 12, 1.6 ], [ 11, 2.6 ], [ 0, 2.9 ] ].map( ( p ) => p.map( ( v ) => v * mm ) ), { segments: 24, creaseAngle: 40 } ) ).translate( - 29.5 * mm, 0, ( zf - 0.1 ) * mm ) );
	bin.push( toFront( cylY( 3.4 * mm, 1 * mm, { seg: 16 } ) ).rotateX( Math.PI ).translate( - 29.5 * mm, 0, ( zb - 1.6 ) * mm ) );
	return G.mergeAll( bin, 'hinge-leaf' );

}

/**
 * @param {object} [options]
 * @param {number} [options.open=0]     0..1, how far the chosen door is open (first tenth: the key turns)
 * @param {string} [options.door='1']   '1'..'6' (column by column, top first) or 'all'
 * @param {boolean} [options.keys=true] keys with wrist straps in the locks
 * @param {string|object} [options.finish]
 */
export function build( options = {} ) {

	const keys = options.keys ?? true;
	const root = new THREE.Group();
	root.name = 'lockers';
	const doors = doorLayout(), state = { door: '1', open: 0, angle: 0 };
	const dz = ( keys ? - 17 : - 1.6 ) * mm; // centres the closed block in Z (lock plates and keys stand proud of the doors)
	const fixed = new THREE.Group();
	fixed.name = 'carcass';
	fixed.add( ...carcass( doors ) );
	fixed.position.z = dz;
	root.add( fixed );

	// doors
	const H = D.hinge, groups = [];
	for ( const d of doors ) {

		const g = new THREE.Group(), ax = d.x0 + D.door.w + H.a;
		g.name = `door-${d.id}`;
		g.position.set( ax * mm, 0, H.z * mm + dz );
		const x0 = - H.a - D.door.w, x1 = - H.a, z0 = D.zFront - D.door.t - H.z, z1 = D.zFront - H.z, sk = D.door.skin, xc = ( x0 + x1 ) / 2;
		const vents = [ d.y0 + 34, d.y0 + 47, d.y0 + 60, d.y1 - 34, d.y1 - 47, d.y1 - 60 ].map( ( y ) => [ xc, y, 90, 5 ] );
		// The core is cut back 2 mm behind the faces (wider vents, lower top edge in a stack), so no bright upward edge shows.
		// black core sheet, plus a fly screen behind each set of vents
		const core = new THREE.Mesh( G.mergeAll( [
			panel( x0 + 0.2, x1 - 0.2, d.y0 + 0.2, d.y1 - ( d.row ? 2.5 : 0.2 ), z0 + sk, z1 - sk, vents.map( ( [ a, y, w, h ] ) => [ a, y, w + 4, h + 4 ] ), 0, 2 ),
			...[ d.y0 + 47, d.y1 - 47 ].map( ( y ) => box( xc - 54, xc + 54, y - 21, y + 21, z0 - 1, z0 + 0.1, 0.3 ) ),
		], 'door-core' ) );
		core.name = 'core';
		finishTag( core, 'core', { seed: 1 } );
		const skins = new THREE.Mesh( G.mergeAll( [ panel( x0, x1, d.y0, d.y1, z1 - sk, z1, vents, 0.35, 2 ), panel( x0, x1, d.y0, d.y1, z0, z0 + sk, vents, 0.35, 2 ) ], 'door' ) );
		skins.name = 'faces';
		finishTag( skins, d.col === 1 ? 'doorsAlt' : 'doors', { seed: 10 + Number( d.id ) } );
		g.add( core, skins );
		root.add( g );
		groups.push( g );
		d.hinges = hingeYs( d ).map( ( y ) => M4( 0, y * mm, 0 ) );
		d.lock = M4( ( x0 + D.lockX ) * mm, lockY( d ) * mm, z1 * mm );

	}

	// fittings, instanced over the doors
	const inst = [];
	const add = ( name, geo, slot, seed, count ) => {

		const m = new THREE.InstancedMesh( geo, undefined, count );
		m.name = name;
		finishTag( m, slot, { seed } );
		root.add( m );
		inst.push( m );
		return m;

	};

	const nH = doors.reduce( ( a, d ) => a + d.hinges.length, 0 );
	const mLeaf = add( 'hinge leaves', hingeLeaf(), 'metal', 4, nH );
	const mPlate = add( 'lock plates', lockPlate(), 'metal', 5, doors.length );
	const mKey = add( 'keys and cams', keyAndCam( keys ), 'metal', 6, doors.length );
	const mCase = add( 'lock cases', boxAt( 0, 0, ( - D.door.t - 8.5 ) * mm, 33 * mm, 58 * mm, 17 * mm, 0.002 ), 'core', 2, doors.length );
	const mSlot = add( 'number slots', boxAt( 0, 37 * mm, 0.5 * mm, 28 * mm, 16 * mm, 1 * mm, 0.0003 ), 'strap', 7, doors.length );
	const mStrap = keys ? add( 'wrist straps', strap(), 'strap', 8, doors.length ) : null;

	const m = new THREE.Matrix4(), k = new THREE.Matrix4(), turn = new THREE.Matrix4();
	function apply() {

		let h = 0;
		doors.forEach( ( d, i ) => {

			const u = state.door === 'all' || state.door === d.id ? state.open : 0;
			const key = THREE.MathUtils.smoothstep( u, 0, 0.1 ), th = Math.PI / 2 * Math.max( 0, ( u - 0.1 ) / 0.9 );
			const g = groups[ i ];
			g.rotation.y = th;
			g.updateMatrix();
			for ( const y of d.hinges ) mLeaf.setMatrixAt( h ++, m.multiplyMatrices( g.matrix, y ) );
			m.multiplyMatrices( g.matrix, d.lock );
			for ( const q of [ mPlate, mCase, mSlot, mStrap ] ) q?.setMatrixAt( i, m );
			mKey.setMatrixAt( i, k.multiplyMatrices( m, turn.makeRotationZ( key * Math.PI / 2 ) ) );

		} );
		for ( const q of inst ) { q.instanceMatrix.needsUpdate = true; q.computeBoundingBox(); q.computeBoundingSphere(); }
		state.angle = 90 * Math.max( 0, ( state.open - 0.1 ) / 0.9 );

	}

	root.userData.setOpen = ( v ) => { state.open = THREE.MathUtils.clamp( Number( v ) || 0, 0, 1 ); apply(); };
	root.userData.setDoor = ( v ) => { // 0 or 'all' = every door
		if ( Number( v ) === 0 ) v = 'all';
		 state.door = v === 'all' || doors.some( ( d ) => d.id === String( v ) ) ? String( v ) : '1'; apply(); };
	root.userData.state = state;
	root.userData.parts = { carcass: fixed, doors: groups };
	root.userData.layout = doors;
	apply();

	root.userData.backZ = D.zBack * mm + dz; // wall plane behind the block
	state.door = String( options.door ?? '1' );
	root.userData.setDoor( state.door );
	root.userData.setOpen( options.open ?? 0 );
	root.userData.options = { keys };
	return initFinish( root, meta, options.finish );

}
