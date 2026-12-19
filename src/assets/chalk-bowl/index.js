// Chalk bowl on a stand (`chalk-bowl`). Square upright with punched faces, held by two folded plates that spread
// into four legs, two hook plates for belts and collars, and a polished bowl with broken chalk, powder and dust.
//
// build( { contents = true, detail = 'high', finish } )
//   contents  false = clean empty bowl
// userData.anchors.bowl: centre of the bowl's flat bottom and its inner radius at the rim.
import * as THREE from 'three';
import meta from './meta.json';
import { finishTag, initFinish } from '../../core/finish.js';
import { createTubeGeometry, createPlateGeometry, roundedRectShape, circlePath, revolveProfile, MeshBuilder, INCH, GAUGE } from '../../geometry/index.js';
import { createHexBoltHeadGeometry, mergeAll } from '../../geometry/hardware.js';
import { sectionRing, createWeldBeadGeometry } from '../_shared/swept-tube.js';
import { bentSheet, sheetPath } from '../foam-rollers/bent-sheet.js';

const MM = 0.001, rad = THREE.MathUtils.degToRad, V = ( x, y, z ) => new THREE.Vector3( x, y, z );

export const STAND = Object.freeze( {
	height: 38.5 * INCH, foot: 20 * INCH,
	tube: 2 * INCH, wall: GAUGE[ 11 ], hole: 0.625 * INCH, firstHole: 57.6 * MM, holePitch: 4 * INCH, low: 12 * MM,
	plateT: 0.375 * INCH, plateTop: 284 * MM, flat: 34 * MM, bendR: 10 * MM, legEnd: 52 * MM, raise: 7 * MM,
	hookT: 0.25 * INCH, hookY: 667.2 * MM, hookReach: 5.75 * INCH,
	flange: 100 * MM, flangeT: 0.25 * INCH, seat: 3 / 16 * INCH,
	bowlR: 13.625 / 2 * INCH, bowlH: 5 * INCH, bowlT: 1 * MM, bowlFlat: 50 * MM,
} );
const DETAIL = { high: { bowl: 96, small: 20, fold: 4, chalk: 11, powder: [ 120, 18 ], specks: 760, hole: 20 }, low: { bowl: 48, small: 12, fold: 2, chalk: 4, powder: [ 24, 8 ], specks: 120, hole: 10 } };

const S = STAND, BOWL_Y = S.height - S.bowlH, TOP = BOWL_Y - S.seat - S.flangeT;
const rng = ( seed ) => { let a = seed; return () => { a = ( a * 16807 ) % 2147483647; return a / 2147483647; }; };

// ------------------------------------------------------------------ stand
/** One folded base plate on the upright's +z face: flat middle, a leg folded 45 degrees forward on each side. */
function basePlate( det ) {

	const t = S.plateT, fold = S.flat + ( S.bendR + t / 2 ) * rad( 45 ) / 2;
	// leg length so that the corner of the foot lands on half the footprint
	const at = ( end ) => { const bends = [ { at: end - fold, angle: 45, r: S.bendR }, { at: end + fold, angle: 45, r: S.bendR } ]; return { bends, path: sheetPath( bends, t ) }; };
	let lo = 0.2, hi = 0.5;
	const place = ( end ) => { const { path } = at( end ), c = path( end ), p = path( 2 * end ), dx = p.x - c.x, dz = p.z - c.z; return dx * Math.cos( c.a ) + dz * Math.sin( c.a ); };
	for ( let i = 0; i < 40; i ++ ) { const m = ( lo + hi ) / 2; if ( place( m ) + t / 2 * Math.SQRT1_2 < S.foot / 2 ) lo = m; else hi = m; }
	const E = lo, { bends, path } = at( E ), c = path( E );

	// outline, right half from the middle of the top edge round to the notch, mirrored for the left
	const sweep = new THREE.SplineCurve( [ [ 25, S.plateTop / MM - 6 ], [ 36, 238 ], [ 46, 205 ], [ 60, 176 ], [ 80, 152 ], [ 104, 135 ] ].map( ( q ) => new THREE.Vector2( ...q ) ) ).getPoints( det.fold * 4 ).map( ( q ) => [ q.x, q.y ] );
	const half = [ [ 18, S.plateTop / MM ], ...sweep ].map( ( [ u, y ] ) => [ u * MM, y * MM ] );
	const foot = [ [ E - 5 * MM, S.legEnd + 2 * MM ], [ E, S.legEnd - 4 * MM ], [ E, 0 ], [ E - 30 * MM, 0 ], [ E - 37 * MM, S.raise ], [ 42 * MM, S.raise ], [ 0, 34 * MM ] ];
	const pts = [ ...half, ...foot ], all = [ ...pts, ...pts.slice( 0, - 1 ).reverse().map( ( [ u, y ] ) => [ - u, y ] ) ].map( ( [ u, y ] ) => new THREE.Vector2( u + E, y ) ).reverse();
	const s = new THREE.Shape( all );
	for ( const k of [ - 1, 1 ] ) for ( const d of [ 14 * MM, 54 * MM ] ) s.holes.push( circlePath( 4 * MM, E + k * ( E - d ), 24 * MM ) );
	const g = bentSheet( s, { t, bends, bevel: 0.9 * MM, steps: det.fold, curveSegments: 4 } );
	return g.translate( - c.x, 0, - c.z ).rotateY( c.a ).translate( 0, 0, S.tube / 2 + t / 2 );

}

/** Hook plate in its own plane: tall backing with a level arm each way, ends turned up; arms along x. */
function hookPlate() {

	const w = S.tube / 2 - 3 * MM, h = 76 * MM, r = 8 * MM, a = 11 * MM, yc = - 6 * MM, L = S.tube / 2 + S.hookReach, f = 14 * MM;
	const up = V( Math.cos( rad( 62 ) ), Math.sin( rad( 62 ) ), 0 ), out = 22 * MM, hook = 48 * MM;
	// arm: bottom edge out to the elbow, up the outside, round the tip, back down the inside
	const ex = L - out - 2 * MM, side = [ - up.y, up.x ], pt = ( s, o ) => [ ex + up.x * s - side[ 0 ] * o, yc + up.y * s - side[ 1 ] * o ];
	const right = [
		[ w, yc - a - f ], [ w + f * 0.3, yc - a - f * 0.3 ], [ w + f, yc - a ], [ ex - 4 * MM, yc - a ], [ ex + 6 * MM, yc - a + 3 * MM ],
		pt( 0, a ), pt( hook - 8 * MM, a ), pt( hook - 2.4 * MM, a - 2.4 * MM ), pt( hook, a - 8 * MM ), pt( hook, - a + 8 * MM ), pt( hook - 2.4 * MM, - a + 2.4 * MM ), pt( hook - 8 * MM, - a ), pt( 13 * MM, - a ),
		[ ex - 6 * MM, yc + a ], [ w + f, yc + a ], [ w + f * 0.3, yc + a + f * 0.3 ], [ w, yc + a + f ],
		[ w, h - r ], [ w - r * 0.3, h - r * 0.3 ], [ w - r, h ],
	];
	const bottom = [ [ w - r, - h ], [ w - r * 0.3, - h + r * 0.3 ], [ w, - h + r ] ];
	const all = [ ...bottom, ...right ], mir = all.map( ( [ x, y ] ) => [ - x, y ] ).reverse();
	const s = new THREE.Shape( [ ...all, ...mir ].map( ( p ) => new THREE.Vector2( ...p ) ) );
	return createPlateGeometry( s, { thickness: S.hookT, bevel: 0.9 * MM, bevelSegments: 2, creaseAngle: 35 } );

}

/** Flange bolt head with a washer, bearing face on y = 0. */
function boltHead( af, ro, det ) {

	const t = 2 * MM, w = revolveProfile( [ [ af * 0.3, 0 ], [ ro, 0 ], [ ro, t * 0.7 ], [ ro - t * 0.3, t ], [ af * 0.3, t ] ], { segments: det.small, closed: true } );
	return [ w, createHexBoltHeadGeometry( { acrossFlats: af, height: af * 0.42 } ).translate( 0, t, 0 ) ];

}

// ------------------------------------------------------------------ bowl
const bez = ( p, t ) => { const u = 1 - t, k = [ u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t ]; return [ 0, 1 ].map( ( i ) => p.reduce( ( s, q, j ) => s + q[ i ] * k[ j ], 0 ) ); };
/** Inner wall of the bowl, height above its bottom: [ r, y ] for t 0..1 from the edge of the flat to under the rim. */
const CURVE = [ [ S.bowlFlat, S.bowlT ], [ 104 * MM, S.bowlT ], [ 143 * MM, 56 * MM ], [ 158.5 * MM, 119 * MM ] ];
const inner = ( t ) => bez( CURVE, t );
/** Height of the bowl's inside above its underside at radius r. */
function wallY( r ) {

	if ( r <= S.bowlFlat ) return S.bowlT;
	let a = 0, b = 1;
	for ( let i = 0; i < 22; i ++ ) { const m = ( a + b ) / 2; if ( inner( m )[ 0 ] < r ) a = m; else b = m; }
	return inner( a )[ 1 ];

}

const RIM = { r: 4 * MM, x: S.bowlR - 4 * MM, y: S.bowlH - 4 * MM };
function bowlGeometry( det ) {

	const n = det.bowl > 60 ? 14 : 8, A = [], B = [], T = S.bowlT;
	for ( let i = 0; i <= n; i ++ ) {

		const t = i / n, p = inner( t ), q = inner( Math.min( 1, t + 1e-3 ) ), o = inner( Math.max( 0, t - 1e-3 ) ), d = [ q[ 0 ] - o[ 0 ], q[ 1 ] - o[ 1 ] ], l = Math.hypot( ...d );
		A.push( p );
		B.push( [ p[ 0 ] + d[ 1 ] / l * T, p[ 1 ] - d[ 0 ] / l * T ] );

	}

	// rolled rim: over the top and round under itself
	const roll = [];
	for ( let i = 0; i <= 12; i ++ ) { const a = rad( 125 - i * 27 ); roll.push( [ RIM.x + RIM.r * Math.cos( a ), RIM.y + RIM.r * Math.sin( a ) ] ); }
	const profile = [ [ 0, 0 ], ...B, ...roll.slice().reverse(), ...A.slice().reverse(), [ 0, T ] ];
	return revolveProfile( profile, { segments: det.bowl, creaseAngle: 50 } );

}

// ------------------------------------------------------------------ chalk
/** Split normals at edges sharper than `angle`, then index again. */
function crease( geo, angle ) {

	const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, n = P.count, F = [], at = new Map(), key = ( i ) => `${Math.round( P.getX( i ) * 1e6 )},${Math.round( P.getY( i ) * 1e6 )},${Math.round( P.getZ( i ) * 1e6 )}`;
	const a = V(), b = V(), c = V(), cos = Math.cos( rad( angle ) );
	for ( let i = 0; i < n; i += 3 ) { a.fromBufferAttribute( P, i ); b.fromBufferAttribute( P, i + 1 ); c.fromBufferAttribute( P, i + 2 ); const f = b.sub( a ).cross( c.sub( a ) ), area = f.length(); F.push( { n: f.clone().divideScalar( area || 1 ), area } ); for ( let k = 0; k < 3; k ++ ) { const q = key( i + k ); at.has( q ) ? at.get( q ).push( i / 3 ) : at.set( q, [ i / 3 ] ); } }
	const pos = [], nor = [], uv = [], idx = [], seen = new Map();
	for ( let i = 0; i < n; i ++ ) {

		const f = F[ Math.floor( i / 3 ) ], s = V( 0, 0, 0 );
		if ( ! f.area ) continue;
		for ( const j of at.get( key( i ) ) ) if ( F[ j ].n.dot( f.n ) > cos ) s.addScaledVector( F[ j ].n, F[ j ].area );
		s.normalize();
		const q = `${key( i )}|${s.toArray().map( ( x ) => Math.round( x * 1e3 ) )}`;
		if ( ! seen.has( q ) ) { seen.set( q, pos.length / 3 ); pos.push( P.getX( i ), P.getY( i ), P.getZ( i ) ); nor.push( s.x, s.y, s.z ); uv.push( P.getX( i ), P.getZ( i ) ); }
		idx.push( seen.get( q ) );

	}

	const out = new THREE.BufferGeometry();
	out.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	out.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	out.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	out.setIndex( idx );
	return out;

}

/** Broken block: a moulded 56 x 50 x 28 mm block cut by rough fracture planes. `cuts` = [ direction, distance ]. */
function chunk( size, cuts, seed, n ) {

	const g = new THREE.BoxGeometry( ...size, n, n, n ), P = g.attributes.position, p = V(), r = rng( seed ), ph = [ r() * 9, r() * 9, r() * 9 ];
	const rough = ( q, k ) => Math.sin( q.x * k + ph[ 0 ] + 2 * Math.sin( q.z * k * 0.7 ) ) * Math.sin( q.y * k * 1.1 + ph[ 1 ] ) * Math.cos( q.z * k * 0.9 + ph[ 2 ] );
	const half = V( ...size ).multiplyScalar( 0.5 );
	for ( let i = 0; i < P.count; i ++ ) {

		p.fromBufferAttribute( P, i );
		// worn corners
		const e = [ 'x', 'y', 'z' ].map( ( k ) => Math.abs( p[ k ] ) / half[ k ] ).filter( ( k ) => k > 0.98 ).length;
		if ( e > 1 ) p.multiplyScalar( 1 - 0.035 * ( e - 1 ) - 0.03 * Math.abs( rough( p, 160 ) ) );
		for ( const [ d, at ] of cuts ) {

			const u = V( ...d ).normalize(), s = p.dot( u ) - at - ( 2.6 * rough( p, 210 ) + 1.2 * rough( p, 520 ) ) * MM;
			if ( s > 0 ) p.addScaledVector( u, - s );

		}

		P.setXYZ( i, p.x, p.y, p.z );

	}

	return crease( g, 32 );

}

function chalkParts( det ) {

	const r = rng( 4211 ), TAU = Math.PI * 2, ripple = ( a, s ) => Math.sin( a * 2 + s ) + 0.6 * Math.sin( a * 5 + 1.7 * s ) + 0.4 * Math.sin( a * 9 + 2.3 * s );
	// powder bed: heaped a little off centre, running out on the wall in a ragged edge
	const edge = ( a ) => ( 127 + 4 * ripple( a, 1.3 ) + 1.6 * Math.sin( a * 17 + 1 ) + 1.2 * Math.sin( a * 29 + 2 ) + 0.8 * Math.sin( a * 43 ) ) * MM;
	const bed = ( x, z ) => {

		const R = Math.hypot( x, z ), a = Math.atan2( z, x ), k = Math.min( 1, R / edge( a ) );
		const lump = ( Math.sin( x * 130 + 1 ) * Math.sin( z * 115 + 2 ) * 2.2 + Math.sin( x * 310 + z * 90 ) * Math.sin( z * 290 - x * 60 ) * 1.1 + Math.sin( x * 720 + 3 ) * Math.sin( z * 690 + 1 ) * 0.5 ) * MM;
		const fill = ( 43 + 5 * Math.cos( a - 0.8 ) * k ) * MM, rim = wallY( edge( a ) );
		return Math.max( wallY( R ) + 0.25 * MM, ( fill + lump ) * ( 1 - k ** 5 ) + rim * k ** 5 );

	};
	const [ na, nr ] = det.powder, b = new MeshBuilder(), n = ( x, z ) => { const e = 1.5 * MM; return V( bed( x - e, z ) - bed( x + e, z ), 2 * e, bed( x, z - e ) - bed( x, z + e ) ).normalize().toArray(); };
	const ring = ( k ) => Array.from( { length: na }, ( _, i ) => { const a = - ( i / na ) * TAU, R = k * edge( a ), x = R * Math.cos( a ), z = R * Math.sin( a ); return b.vertex( [ x, bed( x, z ), z ], n( x, z ), x, z ); } );
	const rows = Array.from( { length: nr }, ( _, i ) => ring( ( ( i + 1 ) / nr ) ** 0.85 ) ), mid = b.vertex( [ 0, bed( 0, 0 ), 0 ], n( 0, 0 ), 0, 0 );
	for ( let i = 0; i < na; i ++ ) b.tri( mid, rows[ 0 ][ i ], rows[ 0 ][ ( i + 1 ) % na ] );
	for ( let i = 0; i < nr - 1; i ++ ) b.strip( rows[ i ], rows[ i + 1 ], true );
	const powder = [ b.build( 'powder' ) ];

	// broken blocks, sunk into the bed; [ x, z, turn, tilt, size, cuts ]
	const full = [ 56 * MM, 28 * MM, 50 * MM ], mm = ( l ) => l.map( ( v ) => v * MM );
	const list = [
		[ - 6, - 52, 0.5, [ 0.28, 0.1 ], full, [ [ [ 1, 0.25, 0.5 ], 17 * MM ] ] ],
		[ 50, 4, - 0.7, [ - 0.2, 0.32 ], full, [ [ [ 1, - 0.2, 0.15 ], 5 * MM ], [ [ - 0.3, 0.6, 1 ], 19 * MM ] ] ],
		[ - 52, 8, 2.1, [ 0.35, - 0.22 ], full, [ [ [ 0.2, 0.3, 1 ], 2 * MM ], [ [ - 1, 0.5, - 0.2 ], 20 * MM ] ] ],
		[ 2, 38, 1.2, [ - 0.3, 0.2 ], mm( [ 40, 26, 34 ] ), [ [ [ 1, 0.4, 0 ], 9 * MM ], [ [ - 0.4, 0.8, 0.6 ], 12 * MM ] ] ],
		[ 56, - 58, 0.2, [ 0.5, 0.3 ], mm( [ 30, 24, 28 ] ), [ [ [ 0.6, 0.6, 0.5 ], 9 * MM ], [ [ - 1, 0.2, 0.3 ], 10 * MM ] ] ],
		[ - 40, 66, 0.9, [ 0.2, 0.6 ], mm( [ 24, 20, 22 ] ), [ [ [ 0.2, 1, 0.5 ], 6 * MM ], [ [ 1, 0, - 0.4 ], 7 * MM ] ] ],
		[ 46, 60, 2.6, [ 0.4, - 0.5 ], mm( [ 22, 18, 20 ] ), [ [ [ 0.7, 0.5, - 0.5 ], 6 * MM ] ] ],
		[ - 68, - 48, 1.9, [ - 0.4, 0.3 ], mm( [ 24, 18, 20 ] ), [ [ [ - 0.5, 0.8, 0.4 ], 6 * MM ], [ [ 1, 0, 0.2 ], 8 * MM ] ] ],
	];
	const blocks = list.map( ( [ u, v, turn, tilt, size, cuts ], i ) => {

		const x = u * 1.16, z = v * 1.16;
		const g = chunk( size, cuts, 91 + i * 17, det.chalk );
		g.rotateX( tilt[ 0 ] ).rotateZ( tilt[ 1 ] ).rotateY( turn );
		g.computeBoundingBox();
		// rest it: low side a little under the powder, clear of the steel
		return g.translate( x * MM, bed( x * MM, z * MM ) - g.boundingBox.min.y - Math.min( 7 * MM, size[ 1 ] * 0.32 ), z * MM );

	} );

	// crumbs
	const crumbs = det.chalk > 5 ? 70 : 24;
	for ( let i = 0; i < crumbs; i ++ ) {

		const a = r() * TAU, R = ( 12 + 104 * Math.sqrt( r() ) ) * MM, x = R * Math.cos( a ), z = R * Math.sin( a ), s = ( 1.6 + 5 * r() ** 3 ) * MM;
		const g = new THREE.IcosahedronGeometry( s, 0 ), P = g.attributes.position;
		for ( let k = 0; k < P.count; k ++ ) { const p = V().fromBufferAttribute( P, k ), q = 0.78 + 0.3 * Math.sin( p.x * 2100 + i ) * Math.sin( p.y * 1900 + p.z * 1500 ); P.setXYZ( k, p.x * q, p.y * q * 0.8, p.z * q ); }
		powder.push( crease( g, 20 ).rotateY( r() * 6 ).translate( x, bed( x, z ) + s * 0.1, z ) );

	}

	// dust: thin ragged flakes on the inner wall and the rim, thicker in a few places where hands leave it
	const dust = [], lift = 0.1 * MM, spots = [ 0.6, 2.4, 3.5, 5.3 ];
	for ( let i = 0; i < det.specks; i ++ ) {

		const near = r() < 0.6, a = near ? spots[ i % 4 ] + ( r() + r() + r() - 1.5 ) * 0.5 : r() * TAU, onRim = i % 5 === 0, big = r() ** 4;
		let pos, nor, down;
		if ( onRim ) { const u = rad( 20 + 115 * r() ); nor = V( Math.cos( u ), Math.sin( u ), 0 ); pos = V( RIM.x, RIM.y, 0 ).addScaledVector( nor, RIM.r ); down = V( - nor.y, nor.x, 0 ); } else { const t = i % 5 < 3 ? 0.6 + 0.2 * r() ** 2 : 0.66 + 0.34 * r() ** 1.5, p = inner( t ), q = inner( t - 0.01 ); down = V( q[ 0 ] - p[ 0 ], q[ 1 ] - p[ 1 ], 0 ).normalize(); nor = V( down.y, - down.x, 0 ); pos = V( p[ 0 ], p[ 1 ], 0 ); if ( nor.x > 0 ) nor.negate(); }
		const w = ( 0.35 + 1.5 * big + 0.4 * r() ) * MM, l = onRim ? Math.min( w, 1.2 * MM ) : w * ( 1 + 2.5 * big ), m = 6, side = V( 0, 0, 1 ), spin = r() * 6, f = new MeshBuilder();
		const pt = ( x, y, h ) => { const v = pos.clone().addScaledVector( side, x ).addScaledVector( down, y ).addScaledVector( nor, h ), R = Math.hypot( v.x, v.z ); if ( ! onRim ) { const q = wallY( Math.min( R, 158 * MM ) ); v.y = Math.max( v.y, q + h * 0.5 ); } return v.applyAxisAngle( V( 0, 1, 0 ), - a ).toArray(); };
		const N = nor.clone().applyAxisAngle( V( 0, 1, 0 ), - a ).toArray(), c = f.vertex( pt( 0, 0, lift * 2 ), N, 0, 0 );
		const o = Array.from( { length: m }, ( _, k ) => { const u = ( k / m ) * TAU + spin, q = 0.6 + 0.6 * r(); return f.vertex( pt( w * q * Math.cos( u ), l * q * Math.sin( u ), lift ), N, 0, 0 ); } );
		const flip = V().crossVectors( side, down ).dot( nor ) < 0;
		for ( let k = 0; k < m; k ++ ) flip ? f.tri( c, o[ ( k + 1 ) % m ], o[ k ] ) : f.tri( c, o[ k ], o[ ( k + 1 ) % m ] );
		dust.push( f.build( 'flake' ) );

	}

	return { powder: mergeAll( powder, 'powder' ), blocks: mergeAll( blocks, 'chalk-blocks' ), dust: mergeAll( dust, 'dust' ) };

}

export function build( options = {} ) {

	const det = DETAIL[ options.detail ] ?? DETAIL.high, contents = options.contents !== false && options.contents !== 'false';
	const root = new THREE.Group();
	root.name = 'chalk-bowl';
	const add = ( geo, slot, name, o = {} ) => { const m = new THREE.Mesh( geo, undefined ); m.name = name; finishTag( m, slot, o ); root.add( m ); return m; };
	const H = [], F = [], T = S.tube / 2;
	const bolt = ( p, n, af = 19 * MM, ro = 16 * MM ) => { const q = new THREE.Quaternion().setFromUnitVectors( V( 0, 1, 0 ), n ); for ( const g of boltHead( af, ro, det ) ) H.push( g.applyQuaternion( q ).translate( p.x, p.y, p.z ) ); };

	// upright: holes every 4 in, side faces half a step up from front and back
	const L = TOP - S.low, y0 = S.firstHole - S.low, rows = [ [ [ 'front', 'back' ], y0 ], [ [ 'left', 'right' ], y0 + S.holePitch / 2 ] ];
	add( createTubeGeometry( { width: S.tube, depth: S.tube, length: L, wall: S.wall, cornerSegments: 4, holeSegments: det.hole, holes: rows.map( ( [ faces, start ] ) => ( { faces, diameter: S.hole, positions: Array.from( { length: 8 }, ( _, i ) => start + i * S.holePitch ).filter( ( y ) => y < L - 25 * MM ) } ) ) } ).translate( 0, S.low, 0 ), 'frame', 'upright' );

	// base plates front and back, hook plates left and right
	for ( const s of [ 0, Math.PI ] ) {

		F.push( basePlate( det ).rotateY( s ) );
		const n = V( 0, 0, 1 ).applyAxisAngle( V( 0, 1, 0 ), s );
		for ( const k of [ 0, 2 ] ) bolt( n.clone().multiplyScalar( T + S.plateT ).setY( S.firstHole + k * S.holePitch ), n );
		F.push( hookPlate().translate( 0, S.hookY, T + S.hookT / 2 ).rotateY( s + Math.PI / 2 ) );
		const m = V( 1, 0, 0 ).applyAxisAngle( V( 0, 1, 0 ), s );
		for ( const k of [ - 1, 1 ] ) bolt( m.clone().multiplyScalar( T + S.hookT ).setY( S.hookY + k * S.holePitch / 2 ), m );

	}

	// top flange welded to the upright, bowl plate bolted on it
	const flat = ( w, t, y ) => createPlateGeometry( roundedRectShape( w, w, 10 * MM, 4 ), { thickness: t, bevel: 0.7 * MM, bevelSegments: 1 } ).rotateX( - Math.PI / 2 ).translate( 0, y + t / 2, 0 );
	F.push( flat( S.flange, S.flangeT, TOP ), flat( S.flange - 2 * MM, S.seat, TOP + S.flangeT ) );
	for ( const x of [ - 1, 1 ] ) for ( const z of [ - 1, 1 ] ) bolt( V( x * 38 * MM, TOP, z * 38 * MM ), V( 0, - 1, 0 ), 11 * MM, 9 * MM );
	add( mergeAll( F, 'plates' ), 'frame', 'plates' );
	if ( det.bowl > 60 ) add( createWeldBeadGeometry( sectionRing( { origin: V( 0, TOP, 0 ), dir: V( 0, 1, 0 ), side: V( 1, 0, 0 ), width: S.tube, depth: S.tube, cornerSegments: 3 } ), { radius: 2.6 * MM, pitch: 0.008, segments: 5 } ), 'frame', 'weld' );
	add( mergeAll( H, 'bolts' ), 'hardware', 'bolts' );

	add( bowlGeometry( det ).translate( 0, BOWL_Y, 0 ), 'bowl', 'bowl', { family: 'turned', params: { axis: [ 0, 1, 0 ], origin: [ 0, 0, 0 ] } } );
	if ( contents ) {

		const c = chalkParts( det );
		for ( const [ k, g ] of Object.entries( c ) ) add( g.translate( 0, BOWL_Y, 0 ), 'chalk', k );

	}

	root.userData.anchors = { bowl: { point: V( 0, BOWL_Y + S.bowlT, 0 ), radius: 158 * MM } };
	root.userData.dims = { width: S.foot, depth: S.foot, height: S.height };
	return initFinish( root, meta, options.finish );

}
