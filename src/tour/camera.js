// Tour camera: a pure function of tour time, usable in the page and in node (tools/tour-*.mjs).
//
//   const cam = createCamera( route );         route = the data in src/scene/warehouse/route.js
//   cam.duration, cam.sample( t ) -> { pos, dir, yaw, pitch, roll, fov, s, v }
//
// How the move is made:
//   1. PATH   way points -> centripetal Catmull-Rom -> arc-length table -> smoothed along its length
//             (Gaussian), so every corner is a true curve and "metres along the path" is exact.
//   2. TIMING some way points carry a time `t`; distance s( t ) runs through them (monotone cubic) and is then
//             smoothed in time: speed changes are eased, the camera never stops dead.
//   3. AIM    aim keys hold a compass heading and a tilt from t0 to t1 and turn steadily to the next; smoothed in time,
//             separately from the position. (Tracking fixed points was tried: at 2 m from a machine it whips round.)
//   4. LENS   fov keys, smoothed the same way. ROLL a very slight bank from the turn rate (<= maxRoll deg).
// Gaussian smoothing makes position and aim continuous in every derivative (velocity, acceleration, jerk).
// Both ends run past the tour, so the first frame is already moving.

const RATE = 240; // table samples per second
const D2R = Math.PI / 180;
const clamp = ( x, a, b ) => Math.min( b, Math.max( a, x ) );

/** Gaussian smoothing of evenly spaced samples; the ends are extended in a straight line. */
export function gaussian( a, sigma ) {

	const n = a.length, r = Math.ceil( sigma * 4 );
	if ( sigma < 0.01 || n < 3 ) return Float64Array.from( a );
	const w = new Float64Array( r + 1 );
	let sum = 0;
	for ( let i = 0; i <= r; i ++ ) { w[ i ] = Math.exp( - 0.5 * ( i / sigma ) ** 2 ); sum += i ? 2 * w[ i ] : w[ i ]; }
	const at = ( i ) => ( i < 0 ? 2 * a[ 0 ] - a[ Math.min( n - 1, - i ) ] : i >= n ? 2 * a[ n - 1 ] - a[ Math.max( 0, 2 * n - 2 - i ) ] : a[ i ] );
	const out = new Float64Array( n );
	for ( let i = 0; i < n; i ++ ) {

		let v = w[ 0 ] * a[ i ];
		for ( let k = 1; k <= r; k ++ ) v += w[ k ] * ( at( i - k ) + at( i + k ) );
		out[ i ] = v / sum;

	}

	return out;

}

/** Monotone cubic (Fritsch-Carlson) through ( x, y ); straight lines past the ends. */
export function monotone( x, y ) {

	const n = x.length, d = [], m = new Array( n );
	for ( let i = 0; i < n - 1; i ++ ) d.push( ( y[ i + 1 ] - y[ i ] ) / ( x[ i + 1 ] - x[ i ] ) );
	m[ 0 ] = d[ 0 ];
	m[ n - 1 ] = d[ n - 2 ];
	for ( let i = 1; i < n - 1; i ++ ) {

		const h0 = x[ i ] - x[ i - 1 ], h1 = x[ i + 1 ] - x[ i ];
		m[ i ] = d[ i - 1 ] * d[ i ] <= 0 ? 0 : ( 3 * ( h0 + h1 ) ) / ( ( 2 * h1 + h0 ) / d[ i - 1 ] + ( h1 + 2 * h0 ) / d[ i ] );

	}

	return ( t ) => {

		if ( t <= x[ 0 ] ) return y[ 0 ] + m[ 0 ] * ( t - x[ 0 ] );
		if ( t >= x[ n - 1 ] ) return y[ n - 1 ] + m[ n - 1 ] * ( t - x[ n - 1 ] );
		let i = 0;
		while ( i < n - 2 && t > x[ i + 1 ] ) i ++;
		const h = x[ i + 1 ] - x[ i ], u = ( t - x[ i ] ) / h, u2 = u * u, u3 = u2 * u;
		return ( 2 * u3 - 3 * u2 + 1 ) * y[ i ] + ( u3 - 2 * u2 + u ) * h * m[ i ] + ( 3 * u2 - 2 * u3 ) * y[ i + 1 ] + ( u3 - u2 ) * h * m[ i + 1 ];

	};

}

/** Dense centripetal Catmull-Rom through 3D points -> { pts: Float64Array xyz, knots: index of each way point }. */
function catmull( P, per = 160 ) {

	const n = P.length, out = [], knots = [];
	const ext = ( a, b ) => a.map( ( v, i ) => 2 * v - b[ i ] );
	const Q = [ ext( P[ 0 ], P[ 1 ] ), ...P, ext( P[ n - 1 ], P[ n - 2 ] ) ];
	const step = ( a, b ) => Math.max( 1e-4, Math.sqrt( Math.hypot( a[ 0 ] - b[ 0 ], a[ 1 ] - b[ 1 ], a[ 2 ] - b[ 2 ] ) ) );
	for ( let i = 0; i < n - 1; i ++ ) {

		const [ a, b, c, d ] = [ Q[ i ], Q[ i + 1 ], Q[ i + 2 ], Q[ i + 3 ] ];
		const t0 = 0, t1 = t0 + step( a, b ), t2 = t1 + step( b, c ), t3 = t2 + step( c, d );
		knots.push( out.length );
		for ( let k = 0; k < per; k ++ ) {

			const t = t1 + ( t2 - t1 ) * k / per;
			out.push( [ 0, 1, 2 ].map( ( j ) => {

				const A1 = ( ( t1 - t ) * a[ j ] + ( t - t0 ) * b[ j ] ) / ( t1 - t0 ), A2 = ( ( t2 - t ) * b[ j ] + ( t - t1 ) * c[ j ] ) / ( t2 - t1 ), A3 = ( ( t3 - t ) * c[ j ] + ( t - t2 ) * d[ j ] ) / ( t3 - t2 );
				const B1 = ( ( t2 - t ) * A1 + ( t - t0 ) * A2 ) / ( t2 - t0 ), B2 = ( ( t3 - t ) * A2 + ( t - t1 ) * A3 ) / ( t3 - t1 );
				return ( ( t2 - t ) * B1 + ( t - t1 ) * B2 ) / ( t2 - t1 );

			} ) );

		}

	}

	knots.push( out.length );
	out.push( [ ...P[ n - 1 ] ] );
	return { pts: out, knots };

}

const lerpAt = ( a, f ) => { const i = clamp( Math.floor( f ), 0, a.length - 2 ), u = f - i; return a[ i ] + ( a[ i + 1 ] - a[ i ] ) * u; };

/** Way points -> an arc-length parameterised, rounded path. */
export function createPath( points, { round = 0.6, step = 0.02 } = {} ) {

	const { pts, knots } = catmull( points );
	const L = [ 0 ];
	for ( let i = 1; i < pts.length; i ++ ) L.push( L[ i - 1 ] + Math.hypot( ...[ 0, 1, 2 ].map( ( j ) => pts[ i ][ j ] - pts[ i - 1 ][ j ] ) ) );
	const total = L[ L.length - 1 ], n = Math.ceil( total / step ) + 1, ds = total / ( n - 1 );
	const even = [ 0, 1, 2 ].map( () => new Float64Array( n ) );
	for ( let i = 0, k = 0; i < n; i ++ ) {

		const s = i * ds;
		while ( k < L.length - 2 && L[ k + 1 ] < s ) k ++;
		const u = clamp( ( s - L[ k ] ) / Math.max( 1e-9, L[ k + 1 ] - L[ k ] ), 0, 1 );
		for ( let j = 0; j < 3; j ++ ) even[ j ][ i ] = pts[ k ][ j ] + ( pts[ k + 1 ][ j ] - pts[ k ][ j ] ) * u;

	}

	const sm = even.map( ( a ) => gaussian( a, round / ds ) );
	const S = new Float64Array( n ); // true length after rounding
	for ( let i = 1; i < n; i ++ ) S[ i ] = S[ i - 1 ] + Math.hypot( sm[ 0 ][ i ] - sm[ 0 ][ i - 1 ], sm[ 1 ][ i ] - sm[ 1 ][ i - 1 ], sm[ 2 ][ i ] - sm[ 2 ][ i - 1 ] );
	const length = S[ n - 1 ];
	const stations = knots.map( ( k ) => lerpAt( S, L[ k ] / ds ) );
	return {
		length, stations,
		at( s ) { // position at s metres; straight on past the ends

			let lo = 0, hi = n - 1;
			if ( s > 0 && s < length ) while ( hi - lo > 1 ) { const m = ( lo + hi ) >> 1; if ( S[ m ] <= s ) lo = m; else hi = m; }
			else if ( s >= length ) lo = n - 2;
			const u = ( s - S[ lo ] ) / ( S[ lo + 1 ] - S[ lo ] );
			return sm.map( ( a ) => a[ lo ] + ( a[ lo + 1 ] - a[ lo ] ) * u );

		},
	};

}

/**
 * @param {object} R { duration, path: [ { p:[x,y,z], t? } ], aim: [ { t0, t1, h (deg: 0 north -Z, 90 east +X, may run past 360), p (deg up) } ], lens: [ { t, fov } ],
 *                     smooth?: { round (m), move (s), aim (s), lens (s) }, maxRoll? (deg), bank? }
 */
export function createCamera( R ) {

	const sm = { round: 0.6, move: 0.55, aim: 0.55, lens: 0.8, ...R.smooth };
	const path = createPath( R.path.map( ( k ) => k.p ), { round: sm.round } );
	const timed = R.path.map( ( k, i ) => ( { t: k.t, s: path.stations[ i ] } ) ).filter( ( k ) => k.t !== undefined );
	const sOf = monotone( timed.map( ( k ) => k.t ), timed.map( ( k ) => k.s ) );
	const PAD = 3, n = Math.round( ( R.duration + 2 * PAD ) * RATE ) + 1, tAt = ( i ) => i / RATE - PAD;
	const s = gaussian( Float64Array.from( { length: n }, ( _, i ) => sOf( tAt( i ) ) ), sm.move * RATE );
	const xyz = [ 0, 1, 2 ].map( () => new Float64Array( n ) );
	for ( let i = 0; i < n; i ++ ) path.at( s[ i ] ).forEach( ( v, j ) => ( xyz[ j ][ i ] = v ) );
	const pos = xyz.map( ( a ) => gaussian( a, 0.12 * RATE ) ); // takes the table's linear steps out

	// aim: headings held from t0 to t1, turning at a steady rate in between (the smoothing rounds both ends)
	const yaw = new Float64Array( n ), pitch = new Float64Array( n ), A = R.aim;
	for ( let i = 0, k = 0; i < n; i ++ ) {

		const t = tAt( i );
		while ( k < A.length - 1 && t >= A[ k + 1 ].t0 ) k ++;
		const a = A[ k ], b = A[ k + 1 ], f = b ? clamp( ( t - a.t1 ) / ( b.t0 - a.t1 ), 0, 1 ) : 0;
		yaw[ i ] = - ( a.h + ( b ? ( b.h - a.h ) * f : 0 ) ) * D2R;
		pitch[ i ] = ( a.p + ( b ? ( b.p - a.p ) * f : 0 ) ) * D2R;

	}

	const Y = gaussian( yaw, sm.aim * RATE ), P = gaussian( pitch, sm.aim * RATE );
	const lens = R.lens ?? [ { t: 0, fov: 50 } ];
	const fovOf = lens.length > 1 ? monotone( lens.map( ( l ) => l.t ), lens.map( ( l ) => l.fov ) ) : () => lens[ 0 ].fov;
	const F = gaussian( Float64Array.from( { length: n }, ( _, i ) => fovOf( clamp( tAt( i ), lens[ 0 ].t, lens[ lens.length - 1 ].t ) ) ), sm.lens * RATE );
	// a slight bank into the turn: proportional to turn rate x speed, soft-limited
	const maxRoll = ( R.maxRoll ?? 0.8 ) * D2R, bank = R.bank ?? 0.02;
	const rollRaw = new Float64Array( n );
	for ( let i = 1; i < n - 1; i ++ ) {

		const w = ( Y[ i + 1 ] - Y[ i - 1 ] ) * RATE / 2, v = ( s[ i + 1 ] - s[ i - 1 ] ) * RATE / 2;
		rollRaw[ i ] = maxRoll > 0 ? maxRoll * Math.tanh( bank * w * v / maxRoll ) : 0;

	}

	const Ro = gaussian( rollRaw, 0.6 * RATE );

	const cubic = ( a, f ) => { // Catmull-Rom on the 240 Hz table

		const i = clamp( Math.floor( f ), 1, n - 3 ), u = f - i, p0 = a[ i - 1 ], p1 = a[ i ], p2 = a[ i + 1 ], p3 = a[ i + 2 ];
		return p1 + 0.5 * u * ( p2 - p0 + u * ( 2 * p0 - 5 * p1 + 4 * p2 - p3 + u * ( 3 * ( p1 - p2 ) + p3 - p0 ) ) );

	};

	return {
		duration: R.duration, path, stations: path.stations,
		sample( t ) {

			const f = ( t + PAD ) * RATE;
			const y = cubic( Y, f ), p = cubic( P, f ), cp = Math.cos( p );
			return {
				pos: pos.map( ( a ) => cubic( a, f ) ), yaw: y, pitch: p, roll: cubic( Ro, f ), fov: cubic( F, f ), s: cubic( s, f ),
				dir: [ - Math.sin( y ) * cp, Math.sin( p ), - Math.cos( y ) * cp ],
			};

		},
	};

}
