#!/usr/bin/env node
// Camera report for the tour route (src/scene/warehouse/route.js), in node (no browser): speed, acceleration, jerk, turn rate and its change, height, roll,
// plus the clearance to every collider when renders/tour/colliders.json exists (written by tour-coverage.mjs).
//   node tools/tour-camera.mjs [--json out.json] [--clear 0.35]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, parseArgs } from './tour-lib.mjs';
import { createCamera } from '../src/tour/camera.js';
import { FILM } from '../src/scene/warehouse/route.js';

const a = parseArgs(), FPS = 60, h = 1 / FPS, D = 180 / Math.PI, need = Number( a.clear ?? 0.35 );
export const LIMITS = { speed: 3.2, accel: 1.6, jerk: 4, turn: 30, turnAccel: 30 };
const cam = createCamera( FILM ), N = Math.round( FILM.duration * FPS ), S = [];
for ( let n = - 2; n <= N + 2; n ++ ) S.push( { t: n * h, n, ...cam.sample( n * h ) } );
const diff = ( f, i ) => f( S[ i + 1 ] ).map( ( v, j ) => ( v - f( S[ i - 1 ] )[ j ] ) / ( 2 * h ) );
const len = ( v ) => Math.hypot( ...v );
const vel = S.map( ( _, i ) => ( i && i < S.length - 1 ? diff( ( c ) => c.pos, i ) : [ 0, 0, 0 ] ) );
const d1 = ( A, i ) => A[ i + 1 ].map( ( v, j ) => ( v - A[ i - 1 ][ j ] ) / ( 2 * h ) );
const acc = S.map( ( _, i ) => ( i > 1 && i < S.length - 2 ? d1( vel, i ) : [ 0, 0, 0 ] ) );
const jer = S.map( ( _, i ) => ( i > 2 && i < S.length - 3 ? d1( acc, i ) : [ 0, 0, 0 ] ) );
// turn rate = angular speed of the view direction
const turn = S.map( ( c, i ) => ( i && i < S.length - 1 ? len( diff( ( q ) => q.dir, i ) ) * D : 0 ) );
const tacc = S.map( ( _, i ) => ( i > 1 && i < S.length - 2 ? ( turn[ i + 1 ] - turn[ i - 1 ] ) / ( 2 * h ) : 0 ) );
const peak = ( A, f = Math.abs ) => { let b = - Infinity, k = 0; A.forEach( ( v, i ) => { if ( i > 2 && i < S.length - 3 && f( v ) > b ) { b = f( v ); k = i; } } ); return { v: + b.toFixed( 3 ), at: + S[ k ].t.toFixed( 2 ) }; };
const sp = vel.slice( 3, - 3 ).map( len ), mean = sp.reduce( ( x, y ) => x + y, 0 ) / sp.length;
const rep = { duration: FILM.duration, frames: N, pathMetres: + cam.path.length.toFixed( 1 ), speed: { mean: + mean.toFixed( 2 ), min: + Math.min( ...sp ).toFixed( 2 ), peak: peak( vel, len ) }, accel: peak( acc, len ), jerk: peak( jer, len ), turnRate: peak( turn ), turnAccel: peak( tacc ), roll: peak( S.map( ( c ) => c.roll * D ) ), pitch: peak( S.map( ( c ) => c.pitch * D ) ), height: [ Math.min( ...S.map( ( c ) => c.pos[ 1 ] ) ).toFixed( 2 ), Math.max( ...S.map( ( c ) => c.pos[ 1 ] ) ).toFixed( 2 ) ] };
console.log( `route ${rep.duration} s, ${rep.pathMetres} m; speed mean ${rep.speed.mean} min ${rep.speed.min} peak ${rep.speed.peak.v} m/s @${rep.speed.peak.at}s; accel ${rep.accel.v} m/s2 @${rep.accel.at}s; jerk ${rep.jerk.v} m/s3 @${rep.jerk.at}s` );
console.log( `turn ${rep.turnRate.v} deg/s @${rep.turnRate.at}s; turn accel ${rep.turnAccel.v} deg/s2 @${rep.turnAccel.at}s; roll ${rep.roll.v} deg; pitch ${rep.pitch.v} deg @${rep.pitch.at}s; height ${rep.height.join( '..' )} m` );
for ( let t = 0; t < FILM.duration; t += Number( a.step ?? 4 ) ) { const i = Math.round( t * FPS ) + 2, w = S.slice( i, i + 60 * Number( a.step ?? 4 ) ); console.log( `  ${String( t ).padStart( 3 )} s  at ${S[ i ].pos.map( ( v ) => v.toFixed( 1 ).padStart( 6 ) ).join( '' )}  heading ${( ( - S[ i ].yaw * D % 360 + 360 ) % 360 ).toFixed( 0 ).padStart( 4 )}  v ${Math.max( ...w.map( ( _, k ) => len( vel[ Math.min( vel.length - 2, i + k ) ] ) ) ).toFixed( 2 )}  turn ${Math.max( ...w.map( ( _, k ) => turn[ Math.min( turn.length - 2, i + k ) ] ) ).toFixed( 0 )}` ); }
const fails = [];
if ( rep.speed.peak.v > LIMITS.speed ) fails.push( 'speed' );
for ( const [ k, l ] of [ [ 'accel', 'accel' ], [ 'jerk', 'jerk' ], [ 'turnRate', 'turn' ], [ 'turnAccel', 'turnAccel' ] ] ) if ( rep[ k ].v > LIMITS[ l ] ) fails.push( k );

const cf = join( ROOT, 'renders', 'tour', 'colliders.json' );
if ( existsSync( cf ) ) {

	const boxes = JSON.parse( readFileSync( cf, 'utf8' ) ), near = new Map();
	for ( const c of S ) for ( const b of boxes ) {

		const d = len( c.pos.map( ( v, j ) => Math.max( b.min[ j ] - v, 0, v - b.max[ j ] ) ) );
		if ( d < need + 0.3 && d < ( near.get( b.id )?.d ?? 9 ) ) near.set( b.id, { d, t: c.t, pos: c.pos } );

	}

	const bad = [ ...near ].filter( ( [ , v ] ) => v.d < need ).sort( ( p, q ) => p[ 1 ].t - q[ 1 ].t );
	rep.clearance = { boxes: boxes.length, closest: Math.min( ...[ ...near.values() ].map( ( v ) => v.d ), 9 ), bad: bad.length };
	console.log( `clearance: ${boxes.length} boxes, closest ${rep.clearance.closest.toFixed( 2 )} m, ${bad.length} under ${need} m` );
	for ( const [ id, v ] of bad ) console.log( `  ${id}: ${v.d.toFixed( 2 )} m at ${v.t.toFixed( 1 )} s (${v.pos.map( ( x ) => x.toFixed( 1 ) ).join( ', ' )})` );
	if ( bad.length ) fails.push( 'clearance' );

} else console.log( 'clearance: no renders/tour/colliders.json yet, not checked' );
console.log( fails.length ? `FAIL: ${fails.join( ', ' )}` : 'PASS' );
if ( a.json ) writeFileSync( a.json, JSON.stringify( rep, null, 1 ) );
if ( fails.length ) process.exitCode = 1;
