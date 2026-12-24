#!/usr/bin/env node
// Check a gym (src/gyms/<name>.js) without opening it: unknown pieces and options, pieces through a wall or in each other
// (from their real shapes), equipment that stands there unloaded, ways narrower than 0.9 m.
//   npm run check:gym -- <name> [<name> ...] [--map]     --map also prints the floor plan as text
//   npm run check:gym -- --all
// Exit code 1 when there is an error; warnings alone pass.
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const ROOT = resolve( dirname( fileURLToPath( import.meta.url ) ), '..' ), argv = process.argv.slice( 2 );
const gyms = readdirSync( join( ROOT, 'src/gyms' ) ).filter( ( f ) => f.endsWith( '.js' ) ).map( ( f ) => f.slice( 0, - 3 ) );
const names = argv.includes( '--all' ) ? gyms : argv.filter( ( a ) => ! a.startsWith( '--' ) );
const missing = names.filter( ( n ) => ! existsSync( join( ROOT, 'src/gyms', `${n}.js` ) ) );
if ( ! names.length || missing.length ) {

	console.error( `${missing.length ? `There is no src/gyms/${missing[ 0 ]}.js.` : 'Usage: npm run check:gym -- <name> [--map]'}\nGyms: ${gyms.join( ', ' )}` );
	process.exit( 2 );

}

const vite = await createServer( { root: ROOT, configFile: false, logLevel: 'error', appType: 'custom', cacheDir: join( ROOT, 'node_modules', '.vite-check-gym' ), server: { middlewareMode: true, watch: null, hmr: false, ws: false } } );
let failed = false;
try {

	const { ASSETS } = await vite.ssrLoadModule( '/src/assets/index.js' );
	const { checkGym } = await vite.ssrLoadModule( '/src/gym/check.js' );
	for ( const name of names ) {

		const { plan, problems, map } = checkGym( ( await vite.ssrLoadModule( `/src/gyms/${name}.js` ) ).default ?? {}, ASSETS );
		const errors = problems.filter( ( p ) => p.level === 'error' ), warnings = problems.filter( ( p ) => p.level === 'warning' );
		console.log( `\n${name}: ${plan.slots.length} pieces in ${plan.room.length} x ${plan.room.width} x ${plan.room.height} m` );
		for ( const p of [ ...errors, ...warnings ] ) console.log( `  ${p.level === 'error' ? 'ERROR  ' : 'warning'}  ${p.where}: ${p.text}` );
		if ( argv.includes( '--map' ) && map ) console.log( `\n${map}\n  north is up; numbers = place in the equipment list; . = reached by a 0.9 m wide way` );
		console.log( errors.length ? `  ${errors.length} error${errors.length > 1 ? 's' : ''}, ${warnings.length} warning${warnings.length === 1 ? '' : 's'}` : `  passed, ${warnings.length} warning${warnings.length === 1 ? '' : 's'}` );
		failed ||= errors.length > 0;

	}

} catch ( e ) {

	failed = true;
	console.error( e.message );

} finally {

	await vite.close();

}

process.exit( failed ? 1 : 0 );
