// Bar kit for the BARS group (ez-curl-bar, trap-bar, fixed-barbells, safety-squat-bar,
// multi-grip-bar, technique-bar). Pure geometry + tagging helpers; materials come from the
// finish system (finishTag / initFinish in each asset).
//
//   lathe( profile, o )                 revolveProfile around X (profile [[r, x], ...])
//   mirrorX( geo )                      x -> -x, triangles kept front-facing
//   sleeveGeometry( o )                 right-hand (+X) Olympic / fixed sleeve assembly:
//                                       { body (collar + sleeve + recessed cap), bushing, ring }
//   addSleeves( root, geos, o )         sleeve-left / sleeve-right groups on the bar axis (spin
//                                       about X); slots sleeves / bushing / hardware
//   rodPieces( corners, o )             a bent round bar (knurled or smooth) through a planar
//                                       polyline with radiused bends, as straight MITRED pieces
//                                       (bends split into <= o.step deg chords). Each piece is
//                                       its own mesh in a local frame with the bar axis on +X,
//                                       so the ray-marched knurl (family 'shaft', object-space
//                                       axis) runs along every piece; origin = -arc length keeps
//                                       the knurl continuous from piece to piece.
//   addRod( parent, corners, o )        rodPieces -> tagged meshes (slot o.slot, default shaft)
//   sweepRound( points, r, o )          one smooth round tube along a polyline (frames, handles)
//   bendPath( corners, R, step )        polyline with arcs (centre line of a bent tube)
//   ringGeometry( r, x0, x1, o )        open cylinder along X
import * as THREE from 'three';
import { revolveProfile, orientAxis, createPlateGeometry, mergeAll } from '../../geometry/index.js';
import { finishTag } from '../../core/finish.js';

export const V3 = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const D2R = Math.PI / 180;

export const lathe = ( profile, o = {} ) => orientAxis( revolveProfile( profile, { segments: o.segments ?? 128, creaseAngle: o.crease ?? 30, closed: !! o.closed } ), 'x' );

/** Mirror a geometry through the YZ plane (x -> -x), keeping triangles front-facing. */
export function mirrorX( geo ) {

	const g = geo.clone();
	g.scale( - 1, 1, 1 );
	const idx = g.index.array;
	for ( let i = 0; i < idx.length; i += 3 ) {

		const t = idx[ i + 1 ];
		idx[ i + 1 ] = idx[ i + 2 ];
		idx[ i + 2 ] = t;

	}

	g.index.needsUpdate = true;
	return g;

}

/** Open cylinder of radius r along X from x0 to x1. */
export const ringGeometry = ( r, x0, x1, o = {} ) => lathe( [ [ r, x0 ], [ r, x1 ] ], { segments: o.segments ?? 96 } );

/** Internal (bore) circlip in the YZ plane, thickness along X centred on 0 (as on the olympic barbell). */
export function snapRingGeometry( ro, ri, riLug, t ) {

	const gap = 34 * D2R, lug = 24 * D2R, ease = 7 * D2R;
	const a0 = Math.PI / 2 + gap / 2, a1 = Math.PI / 2 + Math.PI * 2 - gap / 2;
	const pts = [];
	const N = 96;
	for ( let i = 0; i <= N; i ++ ) {

		const a = a0 + ( a1 - a0 ) * ( i / N );
		pts.push( new THREE.Vector2( Math.cos( a ) * ro, Math.sin( a ) * ro ) );

	}

	for ( let i = N; i >= 0; i -- ) {

		const a = a0 + ( a1 - a0 ) * ( i / N );
		const d = Math.min( a - a0, a1 - a );
		const k = THREE.MathUtils.smoothstep( d, lug - ease, lug );
		const r = THREE.MathUtils.lerp( riLug, ri, k );
		pts.push( new THREE.Vector2( Math.cos( a ) * r, Math.sin( a ) * r ) );

	}

	const shape = new THREE.Shape( pts );
	for ( const a of [ a0 + lug * 0.5, a1 - lug * 0.5 ] ) {

		const rc = ( riLug + ro ) * 0.5 - 0.0004;
		shape.holes.push( new THREE.Path().absarc( Math.cos( a ) * rc, Math.sin( a ) * rc, 0.00085, 0, Math.PI * 2, true ) );

	}

	const g = createPlateGeometry( shape, { thickness: t, bevel: 0.00015, bevelSegments: 1, curveSegments: 12, creaseAngle: 40 } );
	g.rotateY( Math.PI / 2 );
	return g;

}

/**
 * Right-hand (+X) sleeve assembly of a loadable bar, built on the bar axis (y = z = 0).
 * @param {object} o
 * @param {number} o.xi        collar inner face (shaft side), from the bar centre
 * @param {number} o.collarW   collar (flange) width
 * @param {number} o.xe        bar end
 * @param {number} o.shaftR    shaft radius at the collar (bore through the collar)
 * @param {number} [o.Rc=0.034]   collar radius
 * @param {number} [o.Rs=0.025]   sleeve radius (Olympic 50 mm)
 * @param {number} [o.hubR=0.0185] raised hub on the collar's inner face
 * @param {number} [o.hubProud=0.0015]
 * @param {boolean} [o.bushing=true]  bronze thrust washer at the hub
 * @param {number} [o.bore=0.041]  open-end bore of the sleeve (cap recess); 0 = flat solid end
 * @param {number} [o.capRecess=0.0035]
 * @param {boolean} [o.ring=true]  internal snap ring in the end bore
 * @param {number} [o.segments=128]
 */
export function sleeveGeometry( o ) {

	const Rs = o.Rs ?? 0.025, Rc = o.Rc ?? 0.034;
	const hubR = o.hubR ?? 0.0185, hubProud = o.hubProud ?? 0.0015;
	const x0 = o.xi, x1 = o.xi + o.collarW, xe = o.xe;
	const rb = o.shaftR + 0.0003;
	const seg = o.segments ?? 128;
	const c = Math.min( 0.0012, o.collarW * 0.1 );
	const shoulder = o.shoulder ?? 0.001;
	const collar = lathe( [
		[ rb, x0 - hubProud ], [ hubR - 0.0004, x0 - hubProud ], [ hubR, x0 - hubProud + 0.0004 ], [ hubR, x0 ],
		[ Rc - c, x0 ], [ Rc, x0 + c ], [ Rc, x1 - c ], [ Rc - c, x1 ],
		[ Rs + 0.0012, x1 ], [ Rs + 0.0012, x1 + shoulder ], [ rb, x1 + shoulder ],
	], { closed: true, segments: seg } );
	const bore = o.bore ?? 0.041, dCap = o.capRecess ?? 0.0035;
	const rB = bore / 2;
	// outer sleeve with a turned step at the end, open bore down to the end cap (separate part)
	const step = o.endStep ?? 0.0006;
	const sleeve = bore > 0 ? lathe( [
		[ 0, x1 ], [ Rs, x1 ], [ Rs, xe - 0.0028 ], [ Rs - step, xe - 0.0028 ], [ Rs - step, xe - 0.0011 ], [ Rs - step - 0.0011, xe ],
		[ rB + 0.0003, xe ], [ rB, xe - 0.0003 ], [ rB, xe - dCap ],
	], { segments: seg, crease: 25 } ) : lathe( [
		[ 0, x1 ], [ Rs, x1 ], [ Rs, xe - 0.0015 ], [ Rs - 0.0015, xe ], [ 0, xe ],
	], { segments: seg } );
	const cap = bore > 0 ? lathe( [
		[ rB, xe - dCap ], [ 0.0012, xe - dCap ], [ 0.0006, xe - dCap - 0.0002 ], [ 0, xe - dCap - 0.0002 ],
	], { segments: seg } ) : null;
	const body = mergeAll( [ collar, sleeve ], 'sleeve' );
	let bushing = null;
	if ( o.bushing !== false ) {

		const bo = Math.min( hubR - 0.0008, rb + 0.0028 ), bt = o.bushingT ?? 0.0012, bx = x0 - hubProud;
		bushing = lathe( [ [ rb, bx - bt ], [ bo - 0.0002, bx - bt ], [ bo, bx - bt + 0.0002 ], [ bo, bx ], [ rb, bx ] ], { closed: true, segments: 96 } );

	}

	const ring = bore > 0 && o.ring !== false ? snapRingGeometry( rB + 0.0005, rB - 0.0031, rB - 0.0064, 0.0011 ).translate( xe - dCap + 0.00057, 0, 0 ) : null;
	return { body, cap, bushing, ring, x0, x1, xe, Rs, Rc, hubR, hubProud };

}

/**
 * Sleeve groups `sleeve-left` / `sleeve-right` (origin on the bar axis at height axisY).
 * @param {THREE.Object3D} root
 * @param {object} geos   sleeveGeometry() result
 * @param {object} o      { axisY, seed, slots: { body, bushing, ring } }
 */
export function addSleeves( root, geos, o = {} ) {

	const TURNED = { axis: [ 1, 0, 0 ], origin: [ 0, 0, 0 ] };
	const seed = o.seed ?? 0;
	const slots = { body: 'sleeves', cap: 'hardware', bushing: 'bushing', ring: 'hardware', ...( o.slots ?? {} ) };
	const out = {};
	for ( const side of [ 'left', 'right' ] ) {

		const g = new THREE.Group();
		g.name = `sleeve-${side}`;
		g.position.y = o.axisY ?? 0;
		const k = side === 'right' ? ( x ) => x : mirrorX;
		const add = ( geo, slot, s, name ) => {

			if ( ! geo ) return;
			const m = finishTag( new THREE.Mesh( k( geo ) ), slot, { family: 'turned', seed: seed + s, params: TURNED } );
			m.name = `sleeve-${side} ${name}`;
			g.add( m );

		};

		add( geos.body, slots.body, 2, 'collar+sleeve+cap' );
		add( geos.cap, slots.cap, 5, 'end cap' );
		add( geos.bushing, slots.bushing, 3, 'bronze bushing' );
		add( geos.ring, slots.ring, 4, 'snap ring' );
		( o.parent ?? root ).add( g );
		out[ side ] = g;

	}

	return out;

}

/**
 * Centre line of a bent bar: polyline corners rounded with arcs of radius R, arcs sampled every
 * <= step degrees. Returns { points: Vector3[], s: arc length per point, bend: bool per segment }.
 */
export function bendPath( corners, R, step = 8 ) {

	const pts = [ corners[ 0 ].clone() ];
	const bend = [];
	for ( let i = 1; i < corners.length - 1; i ++ ) {

		const p = corners[ i ];
		const a = corners[ i - 1 ].clone().sub( p ).normalize();
		const b = corners[ i + 1 ].clone().sub( p ).normalize();
		const inner = Math.acos( THREE.MathUtils.clamp( a.dot( b ), - 1, 1 ) );
		const turn = Math.PI - inner;
		if ( turn < 1e-4 ) {

			pts.push( p.clone() );
			bend.push( false );
			continue;

		}

		const t = R / Math.tan( inner / 2 );
		const p0 = p.clone().addScaledVector( a, t ), p1 = p.clone().addScaledVector( b, t );
		const bis = a.clone().add( b ).normalize();
		const centre = p.clone().addScaledVector( bis, R / Math.sin( inner / 2 ) );
		const n = Math.max( 1, Math.ceil( turn / ( step * D2R ) ) );
		const u = p0.clone().sub( centre ), w = p1.clone().sub( centre );
		const axis = u.clone().cross( w ).normalize();
		pts.push( p0 );
		bend.push( false );
		for ( let k = 1; k <= n; k ++ ) {

			pts.push( centre.clone().add( u.clone().applyAxisAngle( axis, turn * k / n ) ) );
			bend.push( true );

		}

	}

	pts.push( corners[ corners.length - 1 ].clone() );
	bend.push( false );
	// drop zero-length segments
	const P = [ pts[ 0 ] ], B = [];
	for ( let i = 1; i < pts.length; i ++ ) {

		if ( pts[ i ].distanceTo( P[ P.length - 1 ] ) < 1e-7 ) continue;
		P.push( pts[ i ] );
		B.push( bend[ i - 1 ] );

	}

	const s = [ 0 ];
	for ( let i = 1; i < P.length; i ++ ) s.push( s[ i - 1 ] + P[ i ].distanceTo( P[ i - 1 ] ) );
	return { points: P, s, bend: B };

}

/**
 * Cylinder piece along local +X (0..len) whose end rings lie on mitre planes.
 * nStart / nEnd: plane normals in the piece's local frame (null = square cut).
 */
function mitredCylinder( R, len, nStart, nEnd, radial ) {

	const pos = [], nor = [], uv = [], idx = [];
	const rows = [ [ 0, nStart ], [ len, nEnd ] ];
	for ( const [ x, n ] of rows ) {

		for ( let j = 0; j <= radial; j ++ ) {

			const a = ( j / radial ) * Math.PI * 2;
			const y = Math.cos( a ) * R, z = Math.sin( a ) * R;
			// slide along X onto the plane through (x, 0, 0) with normal n
			const dx = n ? - ( n.y * y + n.z * z ) / n.x : 0;
			pos.push( x + dx, y, z );
			nor.push( 0, Math.cos( a ), Math.sin( a ) );
			uv.push( x + dx, ( j / radial ) * Math.PI * 2 * R );

		}

	}

	const w = radial + 1;
	for ( let j = 0; j < radial; j ++ ) {

		const a = j, b = j + 1, c = w + j + 1, d = w + j;
		idx.push( a, b, d, b, c, d );

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	return g;

}

/**
 * Straight mitred pieces of a bent round bar.
 * @param {THREE.Vector3[]} corners  polyline in the bar frame (planar)
 * @param {object} o
 * @param {number} o.R            bar radius (peak radius for knurled bars)
 * @param {number} o.bendR        centre-line bend radius
 * @param {THREE.Vector3} [o.up]  normal of the bend plane (local Y of every piece)
 * @param {number} [o.step=8]     max degrees per bend chord
 * @param {number} [o.radial=64]
 * @returns {{ pieces: {geo, position, quaternion, s0, s1, bend, len}[], length, path }}
 */
export function rodPieces( corners, o ) {

	const path = bendPath( corners, o.bendR, o.step ?? 8 );
	const P = path.points;
	const up = ( o.up ?? V3( 0, 1, 0 ) ).clone().normalize();
	const dirs = [];
	for ( let i = 0; i < P.length - 1; i ++ ) dirs.push( P[ i + 1 ].clone().sub( P[ i ] ).normalize() );
	const pieces = [];
	for ( let i = 0; i < dirs.length; i ++ ) {

		const d = dirs[ i ];
		const yl = up.clone().addScaledVector( d, - up.dot( d ) ).normalize();
		const zl = d.clone().cross( yl );
		const basis = new THREE.Matrix4().makeBasis( d, yl, zl );
		const q = new THREE.Quaternion().setFromRotationMatrix( basis );
		const inv = q.clone().invert();
		const mitre = ( d0, d1 ) => d0.clone().add( d1 ).normalize().applyQuaternion( inv );
		const nS = i > 0 ? mitre( dirs[ i - 1 ], d ) : null;
		const nE = i < dirs.length - 1 ? mitre( d, dirs[ i + 1 ] ) : null;
		const len = P[ i + 1 ].distanceTo( P[ i ] );
		pieces.push( { geo: mitredCylinder( o.R, len, nS, nE, o.radial ?? 64 ), position: P[ i ].clone(), quaternion: q, s0: path.s[ i ], s1: path.s[ i + 1 ], bend: path.bend[ i ], len, dir: d } );

	}

	return { pieces, length: path.s[ path.s.length - 1 ], path };

}

/**
 * Add a bent knurled / smooth round bar to `parent`.
 * @param {THREE.Object3D} parent
 * @param {THREE.Vector3[]} corners
 * @param {object} o  rodPieces options + { name, slot='shaft', seed=0, knurl: (s0, s1, piece) => [[a, b], ...] | false
 *                    (knurl intervals in ARC LENGTH, or false = smooth), pitch=0.0012, depth, flat, merge }
 *                    merge: true = one smooth mesh (low detail, no ray-marched knurl)
 */
export function addRod( parent, corners, o ) {

	const { pieces, length, path } = rodPieces( corners, o );
	const slot = o.slot ?? 'shaft';
	const seed = o.seed ?? 0;
	const pitch = o.pitch ?? 0.0012;
	const meshes = [];
	if ( o.merge ) {

		const geos = pieces.map( ( p ) => p.geo.applyMatrix4( new THREE.Matrix4().compose( p.position, p.quaternion, V3( 1, 1, 1 ) ) ) );
		const m = finishTag( new THREE.Mesh( mergeAll( geos, o.name ) ), slot, { seed } );
		m.name = o.name ?? 'rod';
		parent.add( m );
		return { meshes: [ m ], length, path };

	}

	// knurled pieces: one mesh each (object-space knurl axis); smooth runs: one swept mesh with
	// continuous normals (no facet banding through smooth bends)
	const segsOf = pieces.map( ( p ) => {

		let segs = o.knurl ? o.knurl( p.s0, p.s1, p, { pieces, length } ) : false;
		return segs && segs.length ? segs : false;

	} );
	let run = [];
	const flush = () => {

		if ( ! run.length ) return;
		const pts = [ run[ 0 ].position.clone(), ...run.map( ( p ) => p.position.clone().addScaledVector( p.dir, p.len ) ) ];
		const geo = sweepRound( pts, o.R, { radial: o.radial ?? 64 } );
		const m = finishTag( new THREE.Mesh( geo ), slot, { seed: seed + 1 } );
		m.name = `${o.name ?? 'rod'} smooth ${meshes.length}`;
		parent.add( m );
		meshes.push( m );
		for ( const p of run ) p.geo.dispose();
		run = [];

	};

	pieces.forEach( ( p, i ) => {

		const segs = segsOf[ i ];
		if ( ! segs && o.smoothRuns !== false ) {

			run.push( p );
			return;

		}

		flush();
		const params = segs
			? { radius: o.R, pitch, depth: o.depth ?? 0.33 * pitch, flat: o.flat ?? 0.82, segments: segs, origin: [ - p.s0, 0, 0 ] }
			: { knurl: false, radius: o.R };
		const m = finishTag( new THREE.Mesh( p.geo ), slot, { family: 'shaft', seed: seed + ( segs ? 0 : 1 ), params } );
		m.name = `${o.name ?? 'rod'} ${i}${p.bend ? ' bend' : ''}${segs ? ' knurl' : ''}`;
		m.position.copy( p.position );
		m.quaternion.copy( p.quaternion );
		parent.add( m );
		meshes.push( m );

	} );
	flush();

	return { meshes, length, path };

}

/** Knurl intervals helper: clip the global arc-length zones [[a,b],...] to a piece [s0, s1]. */
export function zonesFor( zones, s0, s1, pad = 0.03 ) {

	const out = [];
	for ( const [ a, b ] of zones ) {

		const lo = Math.max( a, s0 - pad ), hi = Math.min( b, s1 + pad );
		if ( hi > lo ) out.push( [ lo, hi ] );

	}

	return out.length ? out.slice( 0, 8 ) : false;

}

/**
 * Smooth round tube swept along a polyline (parallel-transport frames). Ends open unless capped.
 * @param {THREE.Vector3[]} points
 * @param {number} r
 * @param {object} [o] { radial=32, capStart, capEnd (flat disc caps), dome: radius of a domed cap }
 */
export function sweepRound( points, r, o = {} ) {

	const radial = o.radial ?? 32;
	const n = points.length;
	const T = [];
	for ( let i = 0; i < n; i ++ ) {

		const a = points[ Math.max( 0, i - 1 ) ], b = points[ Math.min( n - 1, i + 1 ) ];
		T.push( b.clone().sub( a ).normalize() );

	}

	let N = Math.abs( T[ 0 ].y ) < 0.9 ? V3( 0, 1, 0 ) : V3( 1, 0, 0 );
	N = N.addScaledVector( T[ 0 ], - N.dot( T[ 0 ] ) ).normalize();
	const pos = [], nor = [], uv = [], idx = [];
	let s = 0;
	// mitre scale at polyline corners keeps the wall thickness constant through sharp joints
	for ( let i = 0; i < n; i ++ ) {

		if ( i > 0 ) {

			const q = new THREE.Quaternion().setFromUnitVectors( T[ i - 1 ], T[ i ] );
			N.applyQuaternion( q );
			s += points[ i ].distanceTo( points[ i - 1 ] );

		}

		const B = T[ i ].clone().cross( N ).normalize();
		for ( let j = 0; j <= radial; j ++ ) {

			const a = ( j / radial ) * Math.PI * 2;
			const dir = N.clone().multiplyScalar( Math.cos( a ) ).addScaledVector( B, Math.sin( a ) );
			pos.push( points[ i ].x + dir.x * r, points[ i ].y + dir.y * r, points[ i ].z + dir.z * r );
			nor.push( dir.x, dir.y, dir.z );
			uv.push( s, a * r );

		}

	}

	const w = radial + 1;
	for ( let i = 0; i < n - 1; i ++ ) for ( let j = 0; j < radial; j ++ ) {

		const a = i * w + j, b = i * w + j + 1, c = ( i + 1 ) * w + j + 1, d = ( i + 1 ) * w + j;
		idx.push( a, b, d, b, c, d );

	}

	const cap = ( i, sign ) => {

		const c0 = pos.length / 3;
		const t = T[ i ].clone().multiplyScalar( sign );
		pos.push( points[ i ].x, points[ i ].y, points[ i ].z );
		nor.push( t.x, t.y, t.z );
		uv.push( 0, 0 );
		for ( let j = 0; j <= radial; j ++ ) {

			const k = ( i * w + j ) * 3;
			pos.push( pos[ k ], pos[ k + 1 ], pos[ k + 2 ] );
			nor.push( t.x, t.y, t.z );
			uv.push( pos[ k ] - points[ i ].x, pos[ k + 1 ] - points[ i ].y );

		}

		for ( let j = 0; j < radial; j ++ ) {

			if ( sign > 0 ) idx.push( c0, c0 + 1 + j, c0 + 2 + j );
			else idx.push( c0, c0 + 2 + j, c0 + 1 + j );

		}

	};

	if ( o.capStart ) cap( 0, - 1 );
	if ( o.capEnd ) cap( n - 1, 1 );
	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	return g;

}

/** Count triangles and draw calls (meshes) under a root. */
export function stats( root ) {

	let tris = 0, draws = 0;
	root.traverse( ( o ) => {

		if ( ! o.isMesh || o.visible === false ) return;
		draws ++;
		const g = o.geometry;
		const t = ( g.index ? g.index.count : g.attributes.position.count ) / 3;
		tris += t * ( o.isInstancedMesh ? o.count : 1 );

	} );
	return { tris: Math.round( tris ), draws };

}

/** Standard bar finish slots + the olympic-barbell house preset mapping, for meta.json reuse. */
export const BAR_TRIANGLE_BUDGET = 25000;

/** Rounded-rectangle section (w along local Z, h along local Y), outward normals: [{ y, z, ny, nz }]. */
export function roundedRectSection( w, h, r, seg = 4 ) {

	const out = [];
	const cs = [ [ h / 2 - r, w / 2 - r, 0 ], [ - h / 2 + r, w / 2 - r, 0.5 ], [ - h / 2 + r, - w / 2 + r, 1 ], [ h / 2 - r, - w / 2 + r, 1.5 ] ];
	// walk counter-clockwise in (z, y): start at top-right corner, angles in the (y, z) plane
	for ( const [ cy, cz, q ] of cs ) for ( let k = 0; k <= seg; k ++ ) {

		const a = ( q + ( k / seg ) * 0.5 ) * Math.PI; // normal angle from +Y toward +Z
		const ny = Math.cos( a ), nz = Math.sin( a );
		out.push( { y: cy + ny * r, z: cz + nz * r, ny, nz } );

	}

	out.push( { ...out[ 0 ] } ); // closed loop
	return out;

}

/** Circle section of radius r: [{ y, z, ny, nz }] (first point repeated at the end). */
export function circleSection( r, n = 32 ) {

	return Array.from( { length: n + 1 }, ( _, j ) => {

		const a = ( j / n ) * Math.PI * 2;
		return { y: Math.cos( a ) * r, z: Math.sin( a ) * r, ny: Math.cos( a ), nz: Math.sin( a ) };

	} );

}

/**
 * A prism of `section` along local +X (0..len), end rings slid onto mitre planes (local normals).
 * Section points are walked so (ny, nz) is outward; triangles face out.
 */
export function mitredPrism( section, len, nStart, nEnd ) {

	const pos = [], nor = [], uv = [], idx = [];
	let per = 0;
	const acc = [ 0 ];
	for ( let j = 1; j < section.length; j ++ ) acc.push( per += Math.hypot( section[ j ].y - section[ j - 1 ].y, section[ j ].z - section[ j - 1 ].z ) );
	for ( const [ x, n ] of [ [ 0, nStart ], [ len, nEnd ] ] ) section.forEach( ( p, j ) => {

		const dx = n ? - ( n.y * p.y + n.z * p.z ) / n.x : 0;
		pos.push( x + dx, p.y, p.z );
		nor.push( 0, p.ny, p.nz );
		uv.push( x + dx, acc[ j ] );

	} );
	const w = section.length;
	for ( let j = 0; j < w - 1; j ++ ) {

		const a = j, b = j + 1, c = w + j + 1, d = w + j;
		idx.push( a, b, d, b, c, d );

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	return g;

}

/**
 * Tube of `section` along a polyline with sharp mitred corners (a welded frame), one merged
 * geometry. `closed`: the polyline is a loop. `up`: section local +Y (kept perpendicular).
 * Open ends are cut square (or onto o.cutStart / o.cutEnd local-normal planes).
 */
export function mitredFrame( points, section, o = {} ) {

	const closed = !! o.closed;
	const P = points;
	const n = P.length;
	const segs = closed ? n : n - 1;
	const up = ( o.up ?? V3( 0, 1, 0 ) ).clone().normalize();
	const dir = ( i ) => P[ ( i + 1 ) % n ].clone().sub( P[ i % n ] ).normalize();
	const geos = [];
	for ( let i = 0; i < segs; i ++ ) {

		const d = dir( i );
		const yl = up.clone().addScaledVector( d, - up.dot( d ) ).normalize();
		const zl = d.clone().cross( yl );
		const q = new THREE.Quaternion().setFromRotationMatrix( new THREE.Matrix4().makeBasis( d, yl, zl ) );
		const inv = q.clone().invert();
		const hasPrev = closed || i > 0, hasNext = closed || i < segs - 1;
		const nS = hasPrev ? dir( ( i - 1 + segs ) % segs ).add( d ).normalize().applyQuaternion( inv ) : null;
		const nE = hasNext ? d.clone().add( dir( ( i + 1 ) % segs ) ).normalize().applyQuaternion( inv ) : null;
		const len = P[ ( i + 1 ) % n ].distanceTo( P[ i ] );
		const g = mitredPrism( section, len, nS, nE );
		g.applyMatrix4( new THREE.Matrix4().compose( P[ i ], q, V3( 1, 1, 1 ) ) );
		geos.push( g );

	}

	return mergeAll( geos, o.name );

}

/** Flat end cap (polygon fan) of a section at a point, facing `dir`. */
export function sectionCap( section, at, dir, upv = V3( 0, 1, 0 ) ) {

	const d = dir.clone().normalize();
	const yl = upv.clone().addScaledVector( d, - upv.dot( d ) ).normalize();
	const zl = d.clone().cross( yl );
	const pos = [ at.x, at.y, at.z ], nor = [ d.x, d.y, d.z ], uv = [ 0, 0 ], idx = [];
	section.forEach( ( p ) => {

		const v = at.clone().addScaledVector( yl, p.y ).addScaledVector( zl, p.z );
		pos.push( v.x, v.y, v.z );
		nor.push( d.x, d.y, d.z );
		uv.push( p.z, p.y );

	} );
	for ( let j = 0; j < section.length - 1; j ++ ) idx.push( 0, j + 2, j + 1 );
	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	return g;

}
