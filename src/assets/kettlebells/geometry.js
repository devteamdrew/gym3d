// Kettlebell geometry, cached. Frame: base centre on the floor at the origin, Y up, handle in the
// XY plane (window faces +-Z), printed numeral on the +Z face.
//   body    solid of revolution: flat base pad + filleted edge + sphere
//   roots   horn roots (y < paintTop): swept round bar that flares inward / in depth into the shoulder
//   handle  the bar above paintTop: horns, two bends, top bar (bare steel on the colour style)
//   bands   black style: a colour band on each horn root
//   numbers printed weight, a decal conformed to the sphere 0.35 mm proud (one geometry per weight)
// getKettlebellGeometry( weight, detail ) -> { body, roots, handle, bands, numbers, tris }
import * as THREE from 'three';
import { revolveProfile } from '../../geometry/index.js';
import { filletPath } from '../bumper-rack/rod.js';
import { labelGlyphs } from '../iron-plates/digits.js';
import { KB, yCentre, hornX, barY, kettlebellSpec } from './sizes.js';

export const DETAIL = {
	high: { seg: 96, arc: 72, radial: 28, rootRadial: 42, step: 0.003, glyphSeg: 4, numbers: true, maxEdge: 0.004 },
	low: { seg: 64, arc: 40, radial: 18, rootRadial: 30, step: 0.006, glyphSeg: 2, numbers: true, maxEdge: 0.008 },
	far: { seg: 24, arc: 14, radial: 8, rootRadial: 8, step: 0.012, glyphSeg: 1, numbers: false, maxEdge: 0.02 },
};

const CACHE = new Map();
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const smooth = ( e0, e1, x ) => {

	const t = THREE.MathUtils.clamp( ( x - e0 ) / ( e1 - e0 ), 0, 1 );
	return t * t * ( 3 - 2 * t );

};

/** Body: (r, y) profile out along the base, round the fillet, up the sphere to the crown. */
function bodyGeometry( det ) {

	const R = KB.R, f = KB.baseFillet, yc = yCentre();
	// fillet circle tangent to the floor plane and inside the sphere
	const fy = f, fx = Math.sqrt( ( R - f ) ** 2 - ( yc - f ) ** 2 );
	const prof = [ [ 0, 0 ], [ fx, 0 ] ];
	const a1 = Math.atan2( fy - yc, fx ); // direction centre -> fillet centre (below the equator)
	for ( let k = 1; k <= 5; k ++ ) {

		const a = - Math.PI / 2 + ( ( a1 + Math.PI / 2 ) * k ) / 5;
		prof.push( [ fx + f * Math.cos( a ), fy + f * Math.sin( a ) ] );

	}

	const n = det.arc;
	for ( let k = 1; k <= n; k ++ ) {

		const a = a1 + ( ( Math.PI / 2 - a1 ) * k ) / n;
		prof.push( [ k === n ? 0 : R * Math.cos( a ), yc + R * Math.sin( a ) ] );

	}

	return revolveProfile( prof, { segments: det.seg, creaseAngle: 40 } );

}

/**
 * Sweep a circle (radius per sample) along a planar (XY) centre line. Samples [{ p, r }]; the ring
 * frame is N = Z x T, B = +Z. Ends are left open (buried in the body / meeting the next run).
 */
function sweep( samples, radial, warp = null ) {

	const n = samples.length;
	const pos = [], nor = [], uv = [], idx = [];
	const B = V( 0, 0, 1 );
	let s = 0;
	for ( let i = 0; i < n; i ++ ) {

		const a = samples[ Math.max( 0, i - 1 ) ], b = samples[ Math.min( n - 1, i + 1 ) ];
		const T = b.p.clone().sub( a.p );
		const ds = T.length() || 1e-9;
		T.divideScalar( ds );
		const dr = ( b.r - a.r ) / ds;
		const N = B.clone().cross( T ).normalize();
		if ( i > 0 ) s += samples[ i ].p.distanceTo( samples[ i - 1 ].p );
		const { p, r } = samples[ i ], rz = samples[ i ].rz ?? r;
		for ( let j = 0; j <= radial; j ++ ) {

			const th = ( j / radial ) * Math.PI * 2, c = Math.cos( th ), sn = Math.sin( th );
			const d = N.clone().multiplyScalar( c * r ).addScaledVector( B, sn * rz );
			const q = V( p.x + d.x, p.y + d.y, p.z + d.z ), w = warp ? warp( q ) : q;
			pos.push( w.x, w.y, w.z );
			const nn = N.clone().multiplyScalar( c / r ).addScaledVector( B, sn / rz ).normalize();
			nor.push( nn.x, nn.y, nn.z );
			uv.push( s, th * ( r + rz ) / 2 );

		}

	}

	const w = radial + 1;
	// normals from the surface itself (the section is an offset ellipse, so no closed form)
	const P = ( i, j ) => V( pos[ 3 * ( i * w + j ) ], pos[ 3 * ( i * w + j ) + 1 ], pos[ 3 * ( i * w + j ) + 2 ] );
	for ( let i = 0; i < n; i ++ ) for ( let j = 0; j <= radial; j ++ ) {

		const jm = j === 0 ? radial - 1 : j - 1, jp = j === radial ? 1 : j + 1;
		const ds = P( Math.min( n - 1, i + 1 ), j ).sub( P( Math.max( 0, i - 1 ), j ) );
		const dt = P( i, jp ).sub( P( i, jm ) );
		const nn = ds.cross( dt ).normalize();
		const k = 3 * ( i * w + j ), ref = V( nor[ k ], nor[ k + 1 ], nor[ k + 2 ] );
		if ( nn.lengthSq() > 0.5 ) {

			if ( nn.dot( ref ) < 0 ) nn.negate();
			nor[ k ] = nn.x; nor[ k + 1 ] = nn.y; nor[ k + 2 ] = nn.z;

		}

	}

	for ( let i = 0; i < n - 1; i ++ ) for ( let j = 0; j < radial; j ++ ) {

		const a = i * w + j, b = a + 1, c = a + w, d = c + 1;
		idx.push( a, c, b, b, c, d );

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	return orientOutward( g );

}

/** Make the winding agree with the vertex normals (outward faces). */
function orientOutward( g ) {

	const p = g.attributes.position, nrm = g.attributes.normal, ix = g.index.array;
	const A = V(), B = V(), C = V(), n = V();
	let vote = 0;
	for ( let t = 0; t < ix.length; t += 3 * 17 ) {

		A.fromBufferAttribute( p, ix[ t ] ); B.fromBufferAttribute( p, ix[ t + 1 ] ); C.fromBufferAttribute( p, ix[ t + 2 ] );
		const fn = B.sub( A ).cross( C.sub( A ) );
		n.fromBufferAttribute( nrm, ix[ t ] );
		vote += Math.sign( fn.dot( n ) );

	}

	if ( vote < 0 ) for ( let t = 0; t < ix.length; t += 3 ) [ ix[ t + 1 ], ix[ t + 2 ] ] = [ ix[ t + 2 ], ix[ t + 1 ] ];
	return g;

}

/**
 * Horn-root fillet, per generator: every straight line of the horn cylinder (a ring vertex) blends
 * into the sphere with a quarter-circle fillet of its own radius, full (KB.filletR) where the horn
 * meets the sphere at a sharp concave angle (the window side), fading to none where the two surfaces
 * are already nearly tangent (the outer side). Below the contact the offset holds (buried).
 */
function rootWarp( s ) {

	const yc = yCentre(), R = KB.R, xh = s * hornX(), rho0 = KB.filletR;
	return ( p ) => {

		const dx = p.x - xh, dz = p.z, l = Math.hypot( dx, dz ) || 1;
		const ux = dx / l, uz = dz / l;
		const q = R * R - p.x * p.x - p.z * p.z;
		if ( q <= 0 ) return p;
		const ys = yc + Math.sqrt( q ); // where this generator meets the sphere
		const dot = ( p.x * ux + p.z * uz ) / R; // sphere normal . cylinder normal at the contact
		const rho = rho0 * THREE.MathUtils.clamp( ( 0.75 - dot ) / 1.1, 0, 1 );
		if ( rho <= 0 ) return p;
		const h = Math.max( 0, p.y - ys );
		if ( h >= rho ) return p;
		const o = rho * ( 1 - h / rho ) ** 2; // parabolic fillet: tangent to the horn, finite slope at the sphere
		return V( p.x + ux * o, p.y, p.z + uz * o );

	};

}

/** Horn root centre-line samples for side s (-1 left, +1 right), from y0 up to y1. */
function rootSamples( s, y0, y1, step, dr = 0 ) {

	const x = s * hornX(), out = [];
	const ys = [];
	for ( let y = y0; y < y1; ) {

		ys.push( y );
		y += y > 0.128 && y < 0.182 ? step / 4 : Math.max( step, 0.004 ); // dense through the fillets

	}

	ys.push( y1 );
	for ( const y of ys ) {

		const lift = typeof dr === 'function' ? dr( y ) : dr;
		out.push( { p: V( x, y, 0 ), r: KB.barR + lift } );

	}

	return s < 0 ? out : out.reverse(); // left runs up, right runs down (one direction round the handle)

}

function handleGeometries( det ) {

	const xh = hornX(), yb = barY(), yp = KB.paintTop;
	const roots = [ - 1, 1 ].map( ( s ) => sweep( rootSamples( s, KB.hornBottom, yp, det.step ), det.rootRadial, rootWarp( s ) ) );
	const path = filletPath( [ V( - xh, yp ), V( - xh, yb ), V( xh, yb ), V( xh, yp ) ], KB.bend, det.step );
	const handle = sweep( path.map( ( p ) => ( { p, r: KB.barR } ) ), det.radial );
	// black style band: 0.4 mm proud, tapering in over 1 mm at both edges
	const [ b0, b1 ] = KB.band;
	const lift = ( y ) => 0.0004 * smooth( b0, b0 + 0.001, y ) * ( 1 - smooth( b1 - 0.001, b1, y ) );
	const bands = [ - 1, 1 ].map( ( s ) => sweep( rootSamples( s, b0, b1, 0.0005, lift ), det.radial ) );
	return { roots: merge( roots ), handle, bands: merge( bands ) };

}

/** Merge geometries with position / normal / uv + index. */
function merge( list ) {

	const pos = [], nor = [], uv = [], idx = [];
	let base = 0;
	for ( const g of list ) {

		pos.push( ...g.attributes.position.array );
		nor.push( ...g.attributes.normal.array );
		uv.push( ...g.attributes.uv.array );
		for ( const i of g.index.array ) idx.push( i + base );
		base += g.attributes.position.count;
		g.dispose();

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( idx );
	return g;

}

/** Printed numeral: flat glyph triangles, subdivided, wrapped onto the sphere (u = arc across, v = arc up). */
function numberGeometry( label, det ) {

	const N = KB.numeral, R = KB.R + N.lift, yc = yCentre(), el0 = THREE.MathUtils.degToRad( N.el );
	const glyphs = labelGlyphs( label, N.h, { aspect: N.aspect, gap: N.gap, seg: det.glyphSeg } );
	let tris = [];
	for ( const gl of glyphs ) {

		const shape = new THREE.Shape( gl.outer.map( ( [ x, y ] ) => new THREE.Vector2( x, y ) ) );
		for ( const h of gl.holes ) shape.holes.push( new THREE.Path( h.map( ( [ x, y ] ) => new THREE.Vector2( x, y ) ) ) );
		const g = new THREE.ShapeGeometry( shape, 2 );
		const p = g.attributes.position, ix = g.index ? g.index.array : [ ...Array( p.count ).keys() ];
		for ( let t = 0; t < ix.length; t += 3 ) tris.push( [ 0, 1, 2 ].map( ( k ) => [ p.getX( ix[ t + k ] ), p.getY( ix[ t + k ] ) ] ) );
		g.dispose();

	}

	// split until every edge is short enough for the curvature (sag < 0.02 mm at 4 mm)
	const len = ( a, b ) => Math.hypot( a[ 0 ] - b[ 0 ], a[ 1 ] - b[ 1 ] );
	const mid = ( a, b ) => [ ( a[ 0 ] + b[ 0 ] ) / 2, ( a[ 1 ] + b[ 1 ] ) / 2 ];
	for ( let pass = 0; pass < 8; pass ++ ) {

		const next = [];
		let split = false;
		for ( const [ a, b, c ] of tris ) {

			if ( Math.max( len( a, b ), len( b, c ), len( c, a ) ) <= det.maxEdge ) {

				next.push( [ a, b, c ] );
				continue;

			}

			split = true;
			const ab = mid( a, b ), bc = mid( b, c ), ca = mid( c, a );
			next.push( [ a, ab, ca ], [ ab, b, bc ], [ ca, bc, c ], [ ab, bc, ca ] );

		}

		tris = next;
		if ( ! split ) break;

	}

	const pos = [], nor = [], uv = [];
	for ( const t of tris ) for ( const [ u, v ] of t ) {

		const az = u / R, el = el0 + v / R;
		const d = V( Math.sin( az ) * Math.cos( el ), Math.sin( el ), Math.cos( az ) * Math.cos( el ) );
		pos.push( d.x * R, yc + d.y * R, d.z * R );
		nor.push( d.x, d.y, d.z );
		uv.push( u, v );

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( [ ...Array( pos.length / 3 ).keys() ] );
	return orientOutward( g );

}

const triCount = ( g ) => ( g ? g.index.count / 3 : 0 );

/** Shared body / roots / handle / bands geometry for a detail level (same for every weight). */
export function getShellGeometry( detail = 'high' ) {

	const key = `shell|${detail}`;
	if ( ! CACHE.has( key ) ) {

		const det = DETAIL[ detail ] ?? DETAIL.high;
		const body = bodyGeometry( det );
		const h = handleGeometries( det );
		for ( const [ k, g ] of Object.entries( { body, ...h } ) ) g.name = `kettlebell-${k}-${detail}`;
		CACHE.set( key, { body, ...h } );

	}

	return CACHE.get( key );

}

/** Numeral geometry for a weight (null at 'far'). */
export function getNumberGeometry( weight, detail = 'high' ) {

	const det = DETAIL[ detail ] ?? DETAIL.high;
	if ( ! det.numbers ) return null;
	const s = kettlebellSpec( weight );
	const key = `num|${s.weight}|${detail}`;
	if ( ! CACHE.has( key ) ) {

		const g = numberGeometry( s.label, det );
		g.name = `kettlebell-numbers-${s.weight}-${detail}`;
		CACHE.set( key, g );

	}

	return CACHE.get( key );

}

/** Every part of one kettlebell + its triangle count per style. */
export function getKettlebellGeometry( weight, detail = 'high', style = 'color' ) {

	const S = getShellGeometry( detail );
	const numbers = getNumberGeometry( weight, detail );
	const parts = [ 'body', 'roots', 'handle', ...( style === 'black' ? [ 'bands' ] : [] ), ...( numbers ? [ 'numbers' ] : [] ) ];
	const G = { ...S, numbers, parts, spec: kettlebellSpec( weight ) };
	G.tris = parts.reduce( ( a, p ) => a + triCount( G[ p ] ), 0 );
	return G;

}

export const geometryCacheSize = () => CACHE.size;
