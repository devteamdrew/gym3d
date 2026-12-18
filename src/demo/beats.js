// Beat grid for the demo reel. Everything in the timeline is written in BEATS; this module turns
// beats into seconds and frames from a beats.json, so swapping the music track only swaps the grid.
//
// Accepted beats.json shapes (a beat-analysis step writes <name>.beats.json):
//   { bpm, beats: [t0, t1, ...] (s), downbeats?: [..] (s), offset?, duration?, beatsPerBar? }
//   { bpm, offset|firstBeat (s), duration? }                      (a constant-tempo grid)
//   [t0, t1, ...]                                                  (bare beat times)
// The reel's beat 0 is the first downbeat at or after `startAt` seconds of the track (the render tool
// trims the audio there), so timeline beat numbers always count from a bar line.

export const PLACEHOLDER_BPM = 90;

/** A constant-tempo grid (the placeholder when no track is chosen). */
export function constantGrid( bpm = PLACEHOLDER_BPM, duration = 75, offset = 0 ) {

	const beats = [];
	for ( let t = offset; t <= duration + 1e-9; t += 60 / bpm ) beats.push( + t.toFixed( 6 ) );
	return { bpm, beats, downbeats: beats.filter( ( _, i ) => i % 4 === 0 ), duration, source: `placeholder ${bpm} BPM` };

}

/**
 * Normalise any accepted beats.json into a grid the reel uses.
 * @param {object|number[]} raw
 * @param {object} [o]
 * @param {number} [o.startAt=0]  track time (s) the reel starts from (snapped to the first downbeat at/after it)
 * @returns {{ bpm, beats: number[] (reel seconds), audioStart: number (track seconds), beatsPerBar, source }}
 */
export function makeGrid( raw, { startAt = 0 } = {} ) {

	let g = raw;
	if ( Array.isArray( g ) ) g = { beats: g };
	if ( ! g.beats?.length ) {

		const bpm = Number( g.bpm ) || PLACEHOLDER_BPM;
		g = { ...g, ...constantGrid( bpm, g.duration ?? 75, Number( g.offset ?? g.firstBeat ?? 0 ) ), source: g.source };

	}

	const beats = g.beats.map( Number ).filter( Number.isFinite ).sort( ( a, b ) => a - b );
	const bpb = Number( g.beatsPerBar ?? g.meter ?? 4 ) || 4;
	const downs = ( g.downbeats?.length ? g.downbeats.map( Number ) : beats.filter( ( _, i ) => i % bpb === 0 ) ).sort( ( a, b ) => a - b );
	const first = downs.find( ( d ) => d >= startAt - 1e-6 ) ?? beats[ 0 ];
	const i0 = Math.max( 0, beats.findIndex( ( b ) => Math.abs( b - first ) < 1e-3 || b > first ) );
	const reel = beats.slice( i0 ).map( ( b ) => b - first );
	const bpm = g.bpm ?? ( reel.length > 1 ? 60 / ( ( reel[ reel.length - 1 ] - reel[ 0 ] ) / ( reel.length - 1 ) ) : PLACEHOLDER_BPM );
	return { bpm: + Number( bpm ).toFixed( 3 ), beats: reel, audioStart: first, beatsPerBar: bpb, source: g.source ?? g.track ?? g.file ?? 'beats.json' };

}

/** Beat number (may be fractional) -> reel seconds. Linear between grid beats, extrapolated past the ends. */
export function beatToTime( grid, b ) {

	const B = grid.beats, n = B.length;
	if ( n < 2 ) return b * 60 / ( grid.bpm || PLACEHOLDER_BPM );
	if ( b <= 0 ) return B[ 0 ] + b * ( B[ 1 ] - B[ 0 ] );
	if ( b >= n - 1 ) return B[ n - 1 ] + ( b - ( n - 1 ) ) * ( B[ n - 1 ] - B[ n - 2 ] );
	const i = Math.floor( b );
	return B[ i ] + ( b - i ) * ( B[ i + 1 ] - B[ i ] );

}

/** Reel seconds -> beat number (fractional). Inverse of beatToTime. */
export function timeToBeat( grid, t ) {

	const B = grid.beats, n = B.length;
	if ( n < 2 ) return t * ( grid.bpm || PLACEHOLDER_BPM ) / 60;
	if ( t <= B[ 0 ] ) return ( t - B[ 0 ] ) / ( B[ 1 ] - B[ 0 ] );
	if ( t >= B[ n - 1 ] ) return n - 1 + ( t - B[ n - 1 ] ) / ( B[ n - 1 ] - B[ n - 2 ] );
	let lo = 0, hi = n - 1;
	while ( hi - lo > 1 ) {

		const m = ( lo + hi ) >> 1;
		if ( B[ m ] <= t ) lo = m;
		else hi = m;

	}

	return lo + ( t - B[ lo ] ) / ( B[ lo + 1 ] - B[ lo ] );

}

/** The frame an on-beat event lands on: the frame nearest the beat time (so it is within half a frame). */
export const beatFrame = ( grid, b, fps ) => Math.round( beatToTime( grid, b ) * fps );
