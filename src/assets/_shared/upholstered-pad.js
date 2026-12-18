// Upholstered pad geometry: a rounded, slightly crowned gym pad (back pad, seat
// pad, flat-bench pad) with a piped welt cord around the top edge, a stitch-row
// attribute for the upholstery shader, and an optional plywood underside group.
//
// API
//   createUpholsteredPadGeometry( {
//     width        = 0.28    m, along X (across the pad)
//     length       = 1.0     m, along Z (along the pad)
//     thickness    = 0.07    m, along Y, board underside (y = 0) to top edge (crown adds on top)
//     cornerRadius = 0.035   m, plan-view corner radius of the outline
//     edgeRadius   = 0.02    m, top edge roll radius (where the top panel turns down)
//     bottomRadius = 0.006   m, bottom edge radius (vinyl pulled round the board)
//     crown        = 0.01    m, extra height at the centre (crowned across the width,
//                            nearly flat along the length)
//     bulge        = 0.0015  m, outward bulge of the side band
//     welt         = { radius: 0.0025 }   piping cord at the top seam; false = none
//     wrap         = 0.025   m, how far the vinyl wraps under the board before the
//                            board shows (group 1)
//     taper        = 0       width change front-to-back: (wFront - wBack) / (wFront + wBack),
//                            front = +Z end (0 = rectangular)
//     segments     = { side: 0.012, corner: 10, top: 10 }  perimeter spacing (m), corner arc
//                            segments, top-panel rings
//   } ) -> THREE.BufferGeometry (indexed; position, normal, uv in metres, gymSeam)
//
//   Origin: centred in X and Z, underside at y = 0, top towards +Y, length along Z.
//   Rotate/translate the mesh to place it; never scale it (shaders are object-space).
//   Groups: 0 = vinyl (shell, welt), 1 = board underside. Pass one material for an
//   all-vinyl pad, or [vinyl, board] to show the plywood/ABS underside.
//   gymSeam attribute (read by createUpholsteryMaterial's stitch rows):
//     x = signed arc distance (m) from the welt seam across the surface (+ towards the
//         top panel, - down the side band), y = distance (m) along the seam, z = 1 on the
//         shell, 0 on the welt cord and board.
//   So stitch: { offsets: [ -0.006 ] } puts a stitch row 6 mm below the welt.
//
//   createUpholsteredPad( { ...geometry options, material, boardMaterial, name } ) -> THREE.Mesh
//     convenience wrapper; material defaults to createUpholsteryMaterial() (navy).
//
//   PAD_TOP( options ) -> top-centre height (thickness + crown): where a body rests.
import * as THREE from 'three';
import { createUpholsteryMaterial } from '../../materials/upholstery.js';

const TAU = Math.PI * 2;

/** Height of the pad's top centre (thickness + crown). */
export function PAD_TOP( o = {} ) {

	return ( o.thickness ?? 0.07 ) + ( o.crown ?? 0.01 );

}

export function createUpholsteredPadGeometry( o = {} ) {

	const W = o.width ?? 0.28;
	const L = o.length ?? 1.0;
	const T = o.thickness ?? 0.07;
	const a = W / 2, b = L / 2;
	const r = Math.min( o.cornerRadius ?? 0.035, a - 1e-4, b - 1e-4 );
	const Re = Math.min( o.edgeRadius ?? 0.02, T * 0.48, r + 0.02 );
	const Rb = Math.min( o.bottomRadius ?? 0.006, T * 0.2 );
	const crown = o.crown ?? 0.01;
	const bulge = o.bulge ?? 0.0015;
	const wrap = Math.min( o.wrap ?? 0.025, Math.min( a, b ) * 0.5 );
	const taper = o.taper ?? 0;
	const welt = o.welt === false ? null : { radius: 0.0025, ...( o.welt || {} ) };
	const seg = { side: 0.012, corner: 10, top: 10, ...( o.segments || {} ) };
	const dMax = Math.min( a, b );

	// ---- perimeter samples (counter-clockwise seen from +Y) --------------------------
	// Each sample: corner indices A, B, blend s, outward normal n (x, z).
	// corner k centre at inset d: (sx * (a - max(d, r)), sz * (b - max(d, r)))
	const corners = [ [ 1, 1 ], [ 1, - 1 ], [ - 1, - 1 ], [ - 1, 1 ] ];
	// order: corner (+x,+z) -> side +x (towards -z) -> corner (+x,-z) -> side -z -> ...
	const samples = [];
	const startAng = [ Math.PI / 2, 0, - Math.PI / 2, - Math.PI ]; // arc start angles (normal dir), angle in (x, z) plane
	const sideLen = [ 2 * ( b - r ), 2 * ( a - r ), 2 * ( b - r ), 2 * ( a - r ) ];
	const sideN = [ [ 1, 0 ], [ 0, - 1 ], [ - 1, 0 ], [ 0, 1 ] ];
	for ( let k = 0; k < 4; k ++ ) {

		// corner arc k: normal sweeps from startAng[k] down by 90 degrees (clockwise in x,z = ccw seen from +Y)
		for ( let i = 0; i < seg.corner; i ++ ) {

			const t = startAng[ k ] - ( i / seg.corner ) * ( Math.PI / 2 );
			samples.push( { A: k, B: k, s: 0, nx: Math.cos( t ), nz: Math.sin( t ) } );

		}

		const n = Math.max( 1, Math.round( sideLen[ k ] / seg.side ) );
		for ( let i = 0; i < n; i ++ ) samples.push( { A: k, B: ( k + 1 ) % 4, s: i / n, nx: sideN[ k ][ 0 ], nz: sideN[ k ][ 1 ] } );

	}

	const NP = samples.length;

	function planPoint( sm, d ) {

		const m = Math.max( d, r );
		const ca = corners[ sm.A ], cb = corners[ sm.B ];
		const ex = Math.max( a - m, 0 ), ez = Math.max( b - m, 0 );
		const cx = THREE.MathUtils.lerp( ca[ 0 ] * ex, cb[ 0 ] * ex, sm.s );
		const cz = THREE.MathUtils.lerp( ca[ 1 ] * ez, cb[ 1 ] * ez, sm.s );
		const rd = Math.max( r - d, 0 );
		return [ cx + sm.nx * rd, cz + sm.nz * rd ];

	}

	// arc length along the outer outline (stitch "along" coordinate)
	const along = new Float32Array( NP + 1 );
	{

		let prev = planPoint( samples[ 0 ], 0 );
		for ( let i = 1; i <= NP; i ++ ) {

			const p = planPoint( samples[ i % NP ], 0 );
			along[ i ] = along[ i - 1 ] + Math.hypot( p[ 0 ] - prev[ 0 ], p[ 1 ] - prev[ 1 ] );
			prev = p;

		}

	}

	// ---- profile: [ d (inset), y, isTop, isBoard ] from bottom centre round to top centre ----
	const prof = [];
	const lift = 0.0015; // board face sits this far above the vinyl wrap
	const dWrap = Rb + wrap;
	const nB = 5;
	for ( let i = 0; i < nB; i ++ ) prof.push( [ THREE.MathUtils.lerp( dMax, dWrap + 0.0006, i / nB ), lift, false, true ] );
	prof.push( [ dWrap + 0.0006, lift, false, true ] );
	prof.push( [ dWrap, 0, false, false ] );
	prof.push( [ ( dWrap + Rb ) / 2, 0, false, false ] );
	for ( let i = 0; i <= 4; i ++ ) {

		const t = - Math.PI / 2 - ( i / 4 ) * ( Math.PI / 2 ); // bottom corner arc
		prof.push( [ Rb + Rb * Math.cos( t ), Rb + Rb * Math.sin( t ), false, false ] );

	}

	const yW = T - Re; // welt seam height
	const nS = Math.max( 3, Math.round( ( yW - Rb ) / 0.008 ) );
	for ( let i = 1; i < nS; i ++ ) {

		const t = i / nS;
		const y = THREE.MathUtils.lerp( Rb, yW, t );
		// side band bulges out a little, pinched in again at the seam
		const pinch = welt ? 0.0012 * Math.exp( - Math.pow( ( y - yW ) / 0.004, 2 ) ) : 0;
		prof.push( [ - bulge * Math.sin( Math.PI * t ) + pinch, y, false, false ] );

	}

	const weltIndex = prof.length;
	prof.push( [ welt ? 0.0012 : 0, yW, false, false ] );
	for ( let i = 1; i <= 8; i ++ ) {

		const t = Math.PI - ( i / 8 ) * ( Math.PI / 2 ); // top roll
		prof.push( [ Re + Re * Math.cos( t ), yW + Re * Math.sin( t ), false, false ] );

	}

	for ( let i = 1; i <= seg.top; i ++ ) {

		const u = Math.pow( i / seg.top, 1.6 ); // denser near the edge
		prof.push( [ THREE.MathUtils.lerp( Re, dMax, u ), T, true, false ] );

	}

	// profile arc length (v coordinate) and welt-relative seam distance
	const NR = prof.length;
	const parc = new Float32Array( NR );
	for ( let i = 1; i < NR; i ++ ) parc[ i ] = parc[ i - 1 ] + Math.hypot( prof[ i ][ 0 ] - prof[ i - 1 ][ 0 ], prof[ i ][ 1 ] - prof[ i - 1 ][ 1 ] );

	// crown: smooth product falloff over the top panel (no medial-axis creases)
	const aT = a - Re, bT = b - Re;
	const gx = ( t ) => { const q = 1 - Math.min( 1, t * t * t * t ); return q * q; };
	const gz = ( t ) => { const t2 = t * t; const q = 1 - Math.min( 1, t2 * t2 * t2 * t2 ); return q * q; };

	const pos = [], uv = [], seam = [];
	const idxVinyl = [], idxBoard = [];
	const taperZ = ( x, z ) => x * ( 1 + taper * ( z / b ) );

	for ( let j = 0; j < NR; j ++ ) {

		const [ d, y0, isTop ] = prof[ j ];
		for ( let i = 0; i <= NP; i ++ ) {

			const [ x, z ] = planPoint( samples[ i % NP ], d );
			let y = y0;
			if ( isTop ) y += crown * gx( Math.abs( x ) / aT ) * gz( Math.abs( z ) / bT );
			pos.push( taperZ( x, z ), y, z );
			uv.push( along[ i ], parc[ j ] );
			seam.push( parc[ j ] - parc[ weltIndex ], along[ i ], 1 );

		}

	}

	const row = NP + 1;
	for ( let j = 0; j < NR - 1; j ++ ) {

		const board = prof[ j ][ 3 ] && prof[ j + 1 ][ 3 ];
		const list = board ? idxBoard : idxVinyl;
		for ( let i = 0; i < NP; i ++ ) {

			const p0 = j * row + i, p1 = p0 + 1, p2 = p0 + row, p3 = p2 + 1;
			list.push( p0, p2, p1, p1, p2, p3 );

		}

	}

	// winding check on the shell: a top-panel triangle must face +Y (flip the shell if not)
	{

		const t0 = ( weltIndex + 9 ) * row + seg.corner + 1; // first top ring, along the +X side
		const P = ( k ) => new THREE.Vector3( pos[ 3 * k ], pos[ 3 * k + 1 ], pos[ 3 * k + 2 ] );
		const A = P( t0 ), B = P( t0 + row ), C = P( t0 + 1 ); // same order as list.push( p0, p2, p1 )
		const fn = new THREE.Vector3().crossVectors( B.sub( A ), C.sub( A ) );
		if ( fn.y < 0 ) {

			for ( const list of [ idxVinyl, idxBoard ] ) {

				for ( let t = 0; t < list.length; t += 3 ) {

					const tmp = list[ t + 1 ];
					list[ t + 1 ] = list[ t + 2 ];
					list[ t + 2 ] = tmp;

				}

			}

		}

	}

	// ---- welt cord ------------------------------------------------------------------
	if ( welt ) {

		const rw = welt.radius;
		const base = pos.length / 3;
		const nC = 10;
		const dC = - 0.45 * rw + 0.0012;
		for ( let i = 0; i <= NP; i ++ ) {

			const sm = samples[ i % NP ];
			const [ cx, cz ] = planPoint( sm, dC );
			for ( let k = 0; k <= nC; k ++ ) {

				const phi = ( k / nC ) * TAU;
				const off = rw * Math.cos( phi );
				const x = cx + sm.nx * off, z = cz + sm.nz * off;
				pos.push( taperZ( x, z ), yW + rw * Math.sin( phi ), z );
				uv.push( along[ i ], phi * rw );
				seam.push( 0, along[ i ], 0 );

			}

		}

		const rr = nC + 1;
		for ( let i = 0; i < NP; i ++ ) {

			for ( let k = 0; k < nC; k ++ ) {

				const p0 = base + i * rr + k, p1 = p0 + 1, p2 = p0 + rr, p3 = p2 + 1;
				// d(pos)/d(perimeter) x d(pos)/d(phi) points out of the cord
				idxVinyl.push( p0, p2, p1, p1, p2, p3 );

			}

		}

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setAttribute( 'gymSeam', new THREE.Float32BufferAttribute( seam, 3 ) );
	g.setIndex( [ ...idxVinyl, ...idxBoard ] );
	g.addGroup( 0, idxVinyl.length, 0 );
	g.addGroup( idxVinyl.length, idxBoard.length, 1 );
	g.computeVertexNormals();

	// weld normals across the uv seam (first/last perimeter column are duplicates)
	{

		const n = g.getAttribute( 'normal' );
		const weld = ( i0, i1 ) => {

			const x = n.getX( i0 ) + n.getX( i1 ), y = n.getY( i0 ) + n.getY( i1 ), z = n.getZ( i0 ) + n.getZ( i1 );
			const l = Math.hypot( x, y, z ) || 1;
			n.setXYZ( i0, x / l, y / l, z / l );
			n.setXYZ( i1, x / l, y / l, z / l );

		};

		for ( let j = 0; j < NR; j ++ ) weld( j * row, j * row + NP );
		if ( welt ) {

			const base = NR * row, rr = 11;
			for ( let k = 0; k <= 10; k ++ ) weld( base + k, base + NP * rr + k );
			for ( let i = 0; i <= NP; i ++ ) weld( base + i * rr, base + i * rr + 10 );

		}

		// the centre lines of the top and bottom panels are degenerate rings: point them up / down
		for ( let k = 0; k < NR * row; k ++ ) {

			if ( n.getX( k ) ** 2 + n.getY( k ) ** 2 + n.getZ( k ) ** 2 < 0.25 ) n.setXYZ( k, 0, g.getAttribute( 'position' ).getY( k ) > T * 0.5 ? 1 : - 1, 0 );

		}

		n.needsUpdate = true;

	}

	g.computeBoundingBox();
	g.computeBoundingSphere();
	return g;

}

/**
 * Convenience: pad mesh with upholstery material (and optional board material).
 * @param {object} [o] geometry options plus material, boardMaterial, name
 */
export function createUpholsteredPad( o = {} ) {

	const geometry = createUpholsteredPadGeometry( o );
	const vinyl = o.material || createUpholsteryMaterial();
	const mesh = new THREE.Mesh( geometry, o.boardMaterial ? [ vinyl, o.boardMaterial ] : vinyl );
	mesh.name = o.name || 'upholstered-pad';
	return mesh;

}
