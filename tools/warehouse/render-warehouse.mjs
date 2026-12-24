#!/usr/bin/env node
// Render the named stills of the warehouse gym headlessly into renders/warehouse/<label>/.
//   node tools/warehouse/render-warehouse.mjs [--label mine] [--shots hero,rack-row] [--t 6.3]
//   --shots plan     the floor plan;  --t <s>  the moment: machines move with time;  --width / --height;  --out <dir>
//   --jpg            small jpg files instead of png
//   --perf [a,b,c]   also time frames at these stills;  --eval "<js>"  run something on window.__scene first
// The first start compiles the shaders and can take some minutes on a small GPU; later starts reuse them.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { withPage, ROOT } from './page.mjs';

const a = { label: 'stills', width: 1920, height: 1080, t: 6.3 };
const argv = process.argv.slice( 2 );
for ( let i = 0; i < argv.length; i ++ ) if ( argv[ i ].startsWith( '--' ) ) a[ argv[ i ].slice( 2 ) ] = argv[ i + 1 ] === undefined || argv[ i + 1 ].startsWith( '--' ) ? true : argv[ ++ i ];
const dir = a.out ? String( a.out ) : join( ROOT, 'renders', 'warehouse', String( a.label ) );
await mkdir( dir, { recursive: true } );
const manifest = { label: a.label, created: new Date().toISOString(), images: [] };
let failed = 0;
await withPage( { path: '/scene.html?ui=0&pr=1&hold=1', width: Number( a.width ), height: Number( a.height ), timeout: Number( a.timeout ?? 900 ) }, async ( { page, errors } ) => {

	const t0 = Date.now();
	await page.waitForFunction( () => document.documentElement.dataset.ready === '1' );
	manifest.info = await page.evaluate( () => window.__scene.info() );
	console.log( `ready in ${( ( Date.now() - t0 ) / 1000 ).toFixed( 1 )} s  ${JSON.stringify( manifest.info )}` );
	if ( a.eval ) console.log( 'eval:', JSON.stringify( await page.evaluate( ( js ) => ( 0, eval )( js ), String( a.eval ) ) ) );
	const shots = a.shots && a.shots !== true ? String( a.shots ).split( ',' ) : a.shots ? [] : await page.evaluate( () => window.__scene.shots );
	for ( const s of shots ) {

		const t1 = Date.now();
		const url = await page.evaluate( ( [ n, t, jpg ] ) => window.__scene.shot( n, { t, ...( jpg ? { type: 'image/jpeg', quality: 0.9 } : {} ) } ), [ s, Number( a.t ), !! a.jpg ] );
		const buf = Buffer.from( url.split( ',' )[ 1 ], 'base64' ), file = `${s}.${a.jpg && s !== 'plan' ? 'jpg' : 'png'}`;
		await writeFile( join( dir, file ), buf );
		if ( buf.length < 30000 ) failed ++;
		manifest.images.push( file );
		console.log( `${file}  ${( buf.length / 1024 ).toFixed( 0 )} kB  ${Date.now() - t1} ms` );

	}

	if ( a.perf ) for ( const s of ( a.perf === true ? 'hero,rack-row,cardio,reverse' : String( a.perf ) ).split( ',' ) ) {

		const r = await page.evaluate( ( n ) => window.__scene.shots.includes( n ) ? window.__scene.perf( n ) : null, s );
		if ( ! r ) continue;
		( manifest.perf ??= {} )[ s ] = r;
		console.log( `perf ${s}: ${r.ms} ms/frame, ${r.calls} draws, ${( r.tris / 1e6 ).toFixed( 1 )} M triangles over all passes` );

	}

	if ( errors.length ) {

		manifest.errors = [ ...new Set( errors ) ];
		console.log( `page messages:\n  ${manifest.errors.slice( 0, 15 ).map( ( e ) => e.slice( 0, 700 ) ).join( '\n  ' )}` );

	}

} );
await writeFile( join( dir, 'manifest.json' ), JSON.stringify( manifest, null, 2 ) );
console.log( `${manifest.images.length} stills -> ${dir}` );
if ( failed || manifest.errors?.some( ( e ) => ! e.startsWith( 'warning' ) ) ) process.exit( 1 );
