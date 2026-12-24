#!/usr/bin/env node
// Machine check of a rendered tour video: frame count and rate, black or repeated frames, jumps in the picture change
// (cuts, pops, bad chunk joins) and brightness flicker. Decodes at 320x180 with ffmpeg, no browser.
//   node tools/tour-check.mjs <file.mp4> [--chunk 60] [--offset <first tour frame>] [--sheet <out.jpg>] [--skip-burn]
import { spawn, spawnSync } from 'node:child_process';
import { FFMPEG, parseArgs } from './tour-lib.mjs';

const file = process.argv[ 2 ], a = parseArgs(), W = 320, H = 180, CH = Number( a.chunk ?? 60 ), off = Number( a.offset ?? 0 );
const probe = JSON.parse( spawnSync( FFMPEG.replace( /ffmpeg(\.exe)?$/, 'ffprobe$1' ), [ '-v', 'error', '-show_entries', 'stream=codec_type,width,height,r_frame_rate,nb_frames,duration,pix_fmt', '-of', 'json', file ] ).stdout );
const v = probe.streams.find( ( s ) => s.codec_type === 'video' );
const p = spawn( FFMPEG, [ '-v', 'error', '-i', file, '-vf', `scale=${W}:${H}:flags=area,format=gray`, '-f', 'rawvideo', '-' ], { stdio: [ 'ignore', 'pipe', 'inherit' ] } );
let buf = Buffer.alloc( 0 ), prev = null;
const mean = [], diff = [], N = W * H;
for await ( const d of p.stdout ) {

	buf = buf.length ? Buffer.concat( [ buf, d ] ) : d;
	while ( buf.length >= N ) {

		const f = Buffer.from( buf.subarray( 0, N ) );
		buf = buf.subarray( N );
		let m = 0, q = 0, c = 0;
		for ( let y = 0; y < H; y ++ ) for ( let x = 0; x < W; x ++ ) { if ( y < 14 && x < 110 ) continue; const i = y * W + x; m += f[ i ]; c ++; if ( prev ) q += Math.abs( f[ i ] - prev[ i ] ); } // the corner holds the burnt-in time code
		mean.push( m / c );
		diff.push( prev ? q / c : NaN );
		prev = f;

	}

}

const n = mean.length, bad = [], at = ( i ) => `f${i + off} (${( ( i + off ) / 60 ).toFixed( 2 )} s)`;
const med = ( x ) => { const s = [ ...x ].sort( ( p, q ) => p - q ); return s[ s.length >> 1 ]; };
for ( let i = 1; i < n; i ++ ) {

	if ( mean[ i ] < 4 ) bad.push( `black ${at( i )}` );
	if ( diff[ i ] < 0.02 ) bad.push( `repeated ${at( i )}` );
	const near = diff.slice( Math.max( 1, i - 6 ), i ).concat( diff.slice( i + 1, i + 7 ) ), m = med( near );
	if ( diff[ i ] > 1.6 * m + 0.35 ) bad.push( `jump ${at( i )}: change ${diff[ i ].toFixed( 2 )} against ${m.toFixed( 2 )} around it${( i + off ) % CH === 0 ? ', at a chunk join' : ''}` );
	if ( i > 1 && i < n - 1 ) { const f = mean[ i ] - ( mean[ i - 1 ] + mean[ i + 1 ] ) / 2; if ( Math.abs( f ) > 0.25 ) bad.push( `flicker ${at( i )}: ${f.toFixed( 2 )} levels` ); }

}

const second = mean.slice( 1, - 1 ).map( ( m, i ) => Math.abs( m - ( mean[ i ] + mean[ i + 2 ] ) / 2 ) ).sort( ( x, y ) => x - y );
const joins = [], rest = [];
for ( let i = 7; i < n - 7; i ++ ) ( ( i + off ) % CH === 0 ? joins : rest ).push( diff[ i ] / med( diff.slice( i - 6, i ).concat( diff.slice( i + 1, i + 7 ) ) ) );
console.log( `${file}: ${v.width}x${v.height} ${v.r_frame_rate} ${v.pix_fmt}, ${n} frames, ${( n / 60 ).toFixed( 2 )} s, audio ${probe.streams.some( ( s ) => s.codec_type === 'audio' ) ? 'yes' : 'no'}` );
console.log( `frame-to-frame change: median ${med( diff.slice( 1 ) ).toFixed( 2 )}; brightness wobble 99.9 % ${second[ Math.floor( second.length * 0.999 ) ]?.toFixed( 3 )} levels; chunk joins ${joins.length}, change ratio at joins ${joins.length ? Math.max( ...joins ).toFixed( 2 ) : '-'} max (elsewhere ${rest.length ? Math.max( ...rest ).toFixed( 2 ) : '-'})` );
console.log( bad.length ? `${bad.length} findings:\n  ${bad.slice( 0, 40 ).join( '\n  ' )}` : 'PASS: no black, repeated, jumping or flickering frames' );
if ( a.sheet ) spawnSync( FFMPEG, [ '-y', '-v', 'error', '-i', file, '-vf', `fps=${a.fps ?? 0.5},scale=480:-1,tile=6x${Math.ceil( n / 60 * Number( a.fps ?? 0.5 ) / 6 )}`, '-frames:v', '1', '-q:v', '3', a.sheet ], { stdio: 'inherit' } );
