#!/usr/bin/env node
// Start your own gym: writes src/gyms/<name>.js, a small working gym with every field explained.
//   npm run new-gym -- <name> [--size 10x8] [--height 3]     length (east-west) x width (north-south) in metres
//   npm run new-gym -- <name> --from strength-studio         start from a copy of another gym
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = join( resolve( dirname( fileURLToPath( import.meta.url ) ), '..' ), 'src', 'gyms' );
const a = {}, names = [];
for ( let argv = process.argv.slice( 2 ); argv.length; ) {

	const k = argv.shift();
	if ( ! k.startsWith( '--' ) ) names.push( k );
	else a[ k.slice( 2 ) ] = argv.shift();

}

const stop = ( text ) => {

	console.error( text );
	process.exit( 2 );

};

const [ name ] = names, file = join( DIR, `${name}.js` );
if ( ! name ) stop( 'Usage: npm run new-gym -- <name> [--size 10x8] [--height 3] [--from <gym>]' );
if ( ! /^[a-z0-9]+(-[a-z0-9]+)*$/.test( name ) ) stop( `"${name}": use small letters, digits and dashes, for example my-gym` );
if ( existsSync( file ) ) stop( `src/gyms/${name}.js exists already; choose another name or edit it` );
const size = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/i.exec( a.size ?? '8x6' );
if ( ! size ) stop( `--size ${a.size}: write it as 10x8 (metres)` );
const L = Number( size[ 1 ] ), W = Number( size[ 2 ] ), H = Number( a.height ?? 3 );
if ( ! ( L >= 5 && W >= 5 && L <= 25 && W <= 25 ) ) stop( 'The starter needs a room from 5 x 5 to 25 x 25 metres. For a smaller one, start with 5x5 and change room in the file.' );
if ( ! ( H >= 2.6 && H <= 8 ) ) stop( '--height must be from 2.6 to 8 metres (the rack is 2.44 m high)' );
const title = name.replace( /-/g, ' ' ).replace( /^./, ( c ) => c.toUpperCase() );
const n = ( v ) => String( + v.toFixed( 2 ) ).replace( '-', '- ' ), at = ( ...v ) => `[ ${v.map( n ).join( ', ' )} ]`;

/** The starter: a rack with a bench, plates, dumbbells and kettlebells along the walls, whatever the size of the room. */
function starter() {

	const rack = - L / 2 + 2.2, back = - W / 2;
	return `// ${title}. Look at it:   npm run dev   then open  http://localhost:5173/gym.html?gym=${name}
// Check it:                 npm run check:gym -- ${name}
// Pictures of every shot:   npm run gym:stills -- ${name}
//
// Metres. [ 0, 0 ] is the middle of the floor, x runs east (right on the plan), z runs south (down on the plan).
// A piece with rot 0 looks south, so it belongs on the north wall. West wall: 90. South wall: 180. East wall: -90.
export default {
	name: '${title}',

	room: {
		length: ${L}, // east-west
		width: ${W}, // north-south
		height: ${H},
		// look: plaster | block | brick | panel. A single wall can differ: north: { look: 'brick', color: '#6b4a3c' }
		walls: { look: 'plaster', color: '#d9d7d0', dado: { height: 1.1, color: '#3d4448' } },
		floor: 'concrete', // concrete | rubber | wood, or { look, color }
		ceiling: 'plaster', // plaster | tiles | joists | black, or { look, color }
		// at = middle of the opening along its wall, 0 = middle of the wall. kind: solid | glass | garage (open: 0 .. 1)
		doors: [ { wall: 'south', at: ${n( - L / 4 )}, width: 1.0, height: 2.1, kind: 'glass' } ],
		windows: [ { wall: 'south', at: ${n( L / 4 )}, width: ${n( Math.min( 3, L / 2 - 1 ) )}, height: 1.2, sill: 1.0 } ],
		mirrors: [], // { wall: 'east', at: 0, width: 3, height: 1.6, sill: 0.5 }
		strips: [], // light lines on a wall: { wall: 'north', y: 2.6, color: '#fff1dc' }
	},

	// floor patches: rubber | platform | turf | wood, rect: [ x from, x to, z from, z to ]
	zones: [
		{ floor: 'rubber', rect: ${at( - L / 2, L / 2, back, Math.min( back + 3.6, W / 2 ) )} },
		{ floor: 'platform', rect: ${at( rack - 1.25, rack + 1.25, back + 0.05, back + 3.15 )} },
	],

	// Stealth Black | Platinum / Navy | Platinum / Black | Red / Black | White / Grey | Raw Steel | Competition,
	// and any slot in your own colour: frame, upholstery, accent, metal, hardware, grip
	theme: { preset: 'Stealth Black', upholstery: '#20304a' },

	mood: 'day', // day (sun through the largest opening) | bright | evening

	// asset: an id from EQUIPMENT.md. load: 'ready' puts the usual weights on. anim: true lets a machine run.
	equipment: [
		{ asset: 'power-rack', pos: ${at( rack, back + 0.8 )}, rot: 0, load: 'ready' },
		{ asset: 'adjustable-bench', pos: ${at( rack, back + 2.3 )}, rot: 0, options: { backAngle: 30 } },
		{ asset: 'plate-tree', pos: ${at( - L / 2 + 0.5, back + 0.45 )}, rot: 0, load: 'ready' },
${L >= 6 ? `		{ asset: 'kettlebell-rack', pos: ${at( L / 2 - 1.1, back + 0.36 )}, rot: 0, options: { load: 'set' } },\n` : ''}		{ asset: 'dumbbell-rack', pos: ${at( L / 2 - 0.33, W / 2 - 1.55 )}, rot: - 90 },
	],

	// cameras: where you stand and what you look at, [ x, height, z ]
	shots: {
		wide: { pos: ${at( - L / 2 + 0.5, 1.65, W / 2 - 0.4 )}, look: ${at( L * 0.14, 0.85, - W * 0.2 )}, fov: 66, label: 'Whole room' },
		rack: { pos: ${at( Math.min( rack + 2.6, L / 2 - 0.5 ), 1.5, back + 3.5 )}, look: ${at( rack, 1.05, back + 0.9 )}, fov: 56, label: 'Rack' },
	},
};
`;

}

let text;
if ( a.from ) {

	const from = join( DIR, `${a.from}.js` );
	if ( ! existsSync( from ) ) stop( `There is no src/gyms/${a.from}.js. Gyms: ${readdirSync( DIR ).filter( ( f ) => f.endsWith( '.js' ) ).map( ( f ) => f.slice( 0, - 3 ) ).join( ', ' )}` );
	text = readFileSync( from, 'utf8' ).replace( /name: '[^']*'/, `name: '${title}'` );
	if ( a.size ) text = text.replace( /length: [\d.]+/, `length: ${L}` ).replace( /width: [\d.]+/, `width: ${W}` );

} else text = starter();
writeFileSync( file, text );
console.log( `src/gyms/${name}.js\n\n  npm run dev                          then open http://localhost:5173/gym.html?gym=${name}\n  npm run check:gym -- ${name}\n  npm run gym:stills -- ${name}` );
if ( a.from && a.size ) console.log( `\nThe room is now ${L} x ${W} m, the pieces still stand where they stood in ${a.from}: run the check and move what it names.` );
