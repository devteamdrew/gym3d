#!/usr/bin/env node
// Mechanisms check: drives every control of every moving machine through the viewer's own Controls
// panel (the same DOM elements and handlers a person uses) in HEADLESS Chromium, and checks that the
// right parts move by the right amount in the right direction, that nothing else moves, that no value
// goes NaN, that Play rep / Cycle animate, and that rebuild-type controls keep the other control states.
//
//   node tools/check-mechanisms.mjs                   every moving machine
//   node tools/check-mechanisms.mjs --asset leg-press-45[,smith-machine]
//   node tools/check-mechanisms.mjs --no-stills       skip the before/after stills
//
// Own vite server on a free port, one headless browser, closed at the end.
// Stills: renders/mechanisms/<asset>-before.png / -after.png (+ results.json). Exit 1 on any failure.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = resolve( dirname( fileURLToPath( import.meta.url ) ), '..' );
const argv = process.argv.slice( 2 );
const argOf = ( k ) => {

	const i = argv.indexOf( k );
	return i >= 0 ? argv[ i + 1 ] : null;

};

const ALL = [ 'leg-press-45', 'hack-squat', 'smith-machine', 'lat-pulldown', 'cable-crossover', 'adjustable-bench', 'olympic-incline-bench', 'olympic-decline-bench', 'preacher-curl-bench', 'power-rack', 'iso-row', 'iso-bench-press', 'iso-shoulder-press', 'iso-high-row', 'iso-decline-press', 'iso-incline-press', 'iso-front-pulldown', 'ground-base-jammer', 'treadmill', 'rower', 'stair-climber', 'air-bike', 'pendulum-squat', 'landmine', 'shoulder-press', 'biceps-curl', 'triceps-extension', 'ab-crunch', 'ab-bench', 'functional-trainer', 'cable-column', 'leg-extension', 'seated-leg-curl', 'lying-leg-curl', 'lockers', 'hvls-fan', 'cleaning-station', 'speakers' ];
const ids =argOf( '--asset' ) ? argOf( '--asset' ).split( ',' ) : ALL;
const stills = ! argv.includes( '--no-stills' );
const outDir = join( root, 'renders', 'mechanisms' );
await mkdir( outDir, { recursive: true } );

// ------------------------------------------------------------------------------------------------
// Everything below runs INSIDE the page (serialised by page.evaluate): no closures over node scope.
// ------------------------------------------------------------------------------------------------
async function pageSuite( { id } ) {

	const g = window.__gym;
	const v = g.viewer;
	const THREE_V = v.asset.position.constructor; // THREE.Vector3 without importing three
	const out = [];
	const ok = ( c, msg ) => {

		out.push( [ !! c, msg ] );
		return !! c;

	};

	const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
	const D2R = Math.PI / 180, IN = 0.0254;
	v.stop(); // step the viewer by hand (deterministic); setters with their own rAF still run
	v.setTurntable( false );

	// ---- panel driving (the same elements + handlers a person uses) ------------------------------
	const ctl = ( key ) => v.assetControls.find( ( c ) => c.key === key );
	const row = ( key ) => document.querySelector( `#controls-list .ctl[data-key="${key}"]` );
	const fire = ( el, type ) => el.dispatchEvent( type.startsWith( 'pointer' ) ? new PointerEvent( type, { bubbles: true } ) : new Event( type, { bubbles: true } ) );
	function drive( key, value ) {

		const c = ctl( key ), r = row( key );
		if ( ! c || ! r ) throw new Error( `no panel row for control "${key}"` );
		if ( c.type === 'range' || c.type === 'int' ) {

			const inp = r.querySelector( 'input[type=range]' );
			fire( inp, 'pointerdown' );
			inp.value = String( value );
			fire( inp, 'input' );
			fire( inp, 'change' );
			fire( inp, 'pointerup' );

		} else if ( c.type === 'bool' ) {

			if ( !! v.controlValues[ key ] !== !! value ) r.querySelector( 'button.toggle' ).click();

		} else {

			const i = c.values.findIndex( ( x ) => x === value );
			r.querySelector( `.seg button[data-i="${i}"]` ).click();

		}

	}

	const playBtn = ( key ) => row( key )?.querySelector( '.chip.play' );
	const panelShows = ( key ) => {

		const c = ctl( key ), r = row( key ), val = v.controlValues[ key ];
		if ( c.type === 'range' || c.type === 'int' ) return Math.abs( Number( r.querySelector( 'input' ).value ) - val ) <= c.step / 2 + 1e-9;
		if ( c.type === 'bool' ) return r.querySelector( 'button.toggle' ).classList.contains( 'on' ) === !! val;
		return r.querySelector( `.seg button[data-i="${c.values.indexOf( val )}"]` )?.classList.contains( 'on' );

	};

	// ---- scene snapshots: every mesh of the asset (+ bar) by name path ----------------------------
	const DEPTH = { 'cable-crossover': 3, 'functional-trainer': 3, 'cable-column': 3, 'leg-press-45': 2, 'hack-squat': 3, 'shoulder-press': 2, 'biceps-curl': 2, 'triceps-extension': 2, 'ab-crunch': 2, 'leg-extension': 3, 'seated-leg-curl': 3, 'lying-leg-curl': 3 }[ id ] ?? 1;
	function snap() {

		const m = new Map();
		v.pivot.updateMatrixWorld( true );
		const add = ( rootObj, prefix ) => {

			const seen = {};
			rootObj.traverse( ( o ) => {

				if ( ! o.isMesh ) return;
				const p = [];
				let q = o;
				while ( q && q !== rootObj ) {

					p.unshift( q.name || '?' );
					q = q.parent;

				}

				const path = prefix + p.join( '>' );
				seen[ path ] = ( seen[ path ] ?? 0 ) + 1;
				const a = o.geometry.attributes.position.array;
				let s = 0;
				for ( let k = 0; k < a.length; k += 5 ) s += a[ k ];
				let vis = o.visible;
				for ( let q2 = o.parent; q2 && vis; q2 = q2.parent ) vis = q2.visible;
				m.set( `${path}#${seen[ path ]}`, { o, e: o.matrixWorld.elements.slice(), s, vis, d: Math.min( o.geometry.drawRange.count, 1e9 ), group: ( prefix + p.slice( 0, DEPTH ).join( '>' ) ) } );

			} );

		};

		add( v.asset, '' );
		if ( v.bar?.parent ) add( v.bar, 'BAR>' );
		return m;

	}

	function diff( a, b ) {

		const moved = new Set();
		for ( const [ k, x ] of a ) {

			const y = b.get( k );
			if ( ! y ) {

				moved.add( x.group + ' (gone)' );
				continue;

			}

			const d = x.e.some( ( e, j ) => Math.abs( e - y.e[ j ] ) > 1e-6 ) || Math.abs( x.s - y.s ) > 1e-5 * ( 1 + Math.abs( x.s ) ) || x.vis !== y.vis || x.d !== y.d;
			if ( d ) moved.add( x.group );

		}

		for ( const [ k, y ] of b ) if ( ! a.has( k ) ) moved.add( y.group + ' (new)' );
		return [ ...moved ].sort();

	}

	function nanIn( s ) {

		for ( const [ k, x ] of s ) {

			if ( x.e.some( ( e ) => ! Number.isFinite( e ) ) || ! Number.isFinite( x.s ) ) return k;

		}

		return null;

	}

	const errHidden = () => document.getElementById( 'error' ).hidden;
	const wpos = ( name ) => {

		const o = v.asset.getObjectByName( name );
		if ( ! o ) throw new Error( `no object "${name}"` );
		v.pivot.updateMatrixWorld( true );
		return o.getWorldPosition( new THREE_V() );

	};

	// world bbox centre (parts whose geometry is baked in place, e.g. J-cups hung at their slot)
	const BOX3 = v._bounds().constructor;
	const wc = ( name ) => {

		const o = v.asset.getObjectByName( name );
		if ( ! o ) throw new Error( `no object "${name}"` );
		v.pivot.updateMatrixWorld( true );
		return new BOX3().setFromObject( o, true ).getCenter( new THREE_V() );

	};

	const wquat = ( o ) => {

		v.pivot.updateMatrixWorld( true );
		return o.getWorldQuaternion( v.camera.quaternion.clone() );

	};

	const near = ( a, b, tol ) => Math.abs( a - b ) <= tol;
	const f3 = ( x ) => ( Number.isFinite( x ) ? x.toFixed( 3 ) : String( x ) );
	const f4 = ( x ) => ( Number.isFinite( x ) ? x.toFixed( 4 ) : String( x ) );

	// ---- per-machine specs -------------------------------------------------------------------------
	// allow: regexes of the groups that may move for that control. expect( value, prev, ctx ) -> checks.
	// pre(): put the machine in a state where the control has something to move.
	const S = {};
	const ud = () => v.asset.userData;

	S[ 'leg-press-45' ] = {
		order: [ 'handles', 'sledTravel', 'bottomStop', 'backPad' ],
		allow: {
			handles: [ /^rail>release-(left|right)$/, /^rail>sled$/ ],
			sledTravel: [ /^rail>sled$/, /^rail>release-(left|right)$/ ],
			bottomStop: [ /^rail>adjustable-stop-arm$/, /^rail>sled$/ ],
			backPad: [ /^back-(pad|strut)(>|$)/ ],
		},
		pre: {
			bottomStop: () => {

				drive( 'handles', 'released' );
				drive( 'sledTravel', 1 );

			},
		},
		expect: {
			handles: ( val ) => [
				[ ud().state.handles === val, `handles ${val}: state.handles = ${ud().state.handles}, pawls ${ud().state.locked ? 'under the catch lugs' : 'clear'}` ],
				[ near( ud().state.handleTargetDeg, val === 'released' ? 65 : 0, 1e-6 ), `handle target ${f3( ud().state.handleTargetDeg )} deg (65 = released)` ],
			],
			sledTravel: ( val, prev, cx ) => {

				const st = ud().state, stopU = st.bottomStopU;
				const u = Math.max( 0.86 - 0.5 * val, stopU );
				const d = cx.sledPos.clone().sub( cx.sledPos0 );
				const du = cx.u0 - st.u;
				return [
					[ st.handles === 'released', `panel released the handles first (handles = ${st.handles})` ],
					[ near( st.u, u, 1e-6 ), `t ${val}: sled u = ${f4( st.u )} (expected ${f4( u )}; rest 0.86, bottom stop ${stopU})` ],
					[ near( d.length(), Math.abs( du ), 2e-4 ), `sled moved ${f4( d.length() )} m along the rail for du ${f4( du )}` ],
					[ du <= 1e-9 || ( d.y < 0 && near( Math.abs( d.y ), Math.abs( d.z ), 2e-3 ) ), `down the 45 deg rail (dy ${f4( d.y )}, dz ${f4( d.z )})` ],
				];

			},
			bottomStop: ( val ) => {

				const st = ud().state, stops = [ 0.36, 0.405, 0.45, 0.495 ];
				return [
					[ st.bottomStop === val && near( st.bottomStopU, stops[ val ], 1e-9 ), `stop ${val}: stop face u ${st.bottomStopU}` ],
					[ near( st.u, stops[ val ], 1e-6 ) && st.contact === 'bottom-stop', `sled at full travel rests on the stop (u ${f4( st.u )}, contact ${st.contact})` ],
				];

			},
			backPad: ( val, prev, cx ) => {

				const st = ud().state, A = [ 28, 40 ];
				const rot = ud().parts.backPad.rotation.x / D2R;
				const turned = Math.abs( rot - cx.rot0 );
				return [ [ near( st.backAngleDeg, A[ val ], 1e-9 ) && ( prev === undefined || near( turned, Math.abs( A[ val ] - A[ prev ] ), 0.01 ) ), `back pad ${A[ val ]} deg: pad turned ${f3( turned )} deg about its hinge, strut foot in notch ${val}` ] ];

			},
		},
		ctx: () => ( { sledPos0: ud().parts.sled.getWorldPosition( new THREE_V() ), u0: ud().state.u, rot0: ud().parts.backPad.rotation.x / D2R } ),
		ctxAfter: ( cx ) => {

			v.pivot.updateMatrixWorld( true );
			cx.sledPos = ud().parts.sled.getWorldPosition( new THREE_V() );

		},
	};

	S[ 'hack-squat' ] = {
		order: [ 'handles', 'sledTravel', 'romStop', 'footplateAngle', 'load' ],
		allow: {
			handles: [ /^rail>sled>racking-(left|right)$/, /^rail>sled(>|$)/ ],
			sledTravel: [ /^rail>sled(>|$)/ ],
			romStop: [ /^rail>adjustable-stop-arm(>|$)/, /^rail>sled(>|$)/ ],
			footplateAngle: [ /^footplate(>|$)/, /^footplate-strut(>|$)/ ],
			load: [ /^rail>sled>plate-mount sled-[12](>|$)/, /^plate-mount storage-[1-4](>|$)/ ],
		},
		pre: {
			romStop: () => {

				drive( 'handles', 'released' );
				drive( 'sledTravel', 1 );

			},
			// the sweep runs without yielding, so the handle swing started by sledTravel's `requires` has
			// not played yet: finish it in place so the rebuild compares like with like
			load: () => ud().setHandles( ud().state.handles, { animate: false } ),
		},
		expect: {
			handles: ( val ) => [
				[ ud().state.handles === val, `handles ${val}: state.handles = ${ud().state.handles}, pawls ${ud().state.locked ? 'on the catch lugs' : 'clear'}` ],
				[ near( ud().state.handleTargetDeg, val === 'released' ? 75 : 0, 1e-6 ), `handle target ${f3( ud().state.handleTargetDeg )} deg (75 = released)` ],
			],
			sledTravel: ( val, prev, cx ) => {

				const st = ud().state, stopU = st.romStopU, SL = ud().dims.sled;
				const u = Math.max( SL.rest - SL.travel * val, stopU );
				const d = cx.sledPos.clone().sub( cx.sledPos0 );
				const du = cx.u0 - st.u;
				return [
					[ st.handles === 'released', `panel released the handles first (handles = ${st.handles})` ],
					[ near( st.u, u, 1e-6 ), `t ${val}: sled u = ${f4( st.u )} (expected ${f4( u )}; rest ${SL.rest}, ROM stop ${stopU})` ],
					[ near( d.length(), Math.abs( du ), 2e-4 ), `sled moved ${f4( d.length() )} m along the rail for du ${f4( du )}` ],
					[ du <= 1e-9 || ( d.y < 0 && near( Math.abs( d.y ), Math.abs( d.z ), 2e-3 ) ), `down the 45 deg rail (dy ${f4( d.y )}, dz ${f4( d.z )})` ],
				];

			},
			romStop: ( val ) => {

				const st = ud().state, stops = [ 0.72, 0.765, 0.81, 0.855 ];
				return [
					[ st.romStop === val && near( st.romStopU, stops[ val ], 1e-9 ), `ROM stop ${val}: stop face u ${st.romStopU}` ],
					[ near( st.u, stops[ val ], 1e-6 ) && st.contact === 'rom-stop', `sled at full travel rests on the ROM stop (u ${f4( st.u )}, contact ${st.contact})` ],
				];

			},
			footplateAngle: ( val, prev, cx ) => {

				const rot = - ud().parts.footplate.rotation.x / D2R;
				return [ [ near( ud().state.footplateAngle, val, 1e-9 ) && near( rot, val, 1e-6 ) && ( prev === undefined || near( Math.abs( rot - cx.foot0 ), Math.abs( val - prev ), 1e-6 ) ), `footplate ${val} deg: plate turned to ${f3( rot )} deg about its front pivot, strut in its notch` ] ];

			},
			load: ( val ) => {

				// working = 2 x (45 + 45 + 25) on the sled + 2 x 45 + 2 x 25 stored; max = 8 x 45 per sled horn
				const lb = { none: 0, working: 370, max: 720 }[ val ];
				const got = ud().load?.total?.lb ?? 0;
				return [ [ got === lb, `load ${val}: ${got} lb of plates loaded (expected ${lb})` ] ];

			},
		},
		ctx: () => ( { sledPos0: ud().parts.sled.getWorldPosition( new THREE_V() ), u0: ud().state.u, foot0: - ud().parts.footplate.rotation.x / D2R } ),
		ctxAfter: ( cx ) => {

			v.pivot.updateMatrixWorld( true );
			cx.sledPos = ud().parts.sled.getWorldPosition( new THREE_V() );

		},
	};

	S[ 'smith-machine' ] = {
		order: [ 'barRotation', 'barHeight', 'stopPosition', 'shrouds' ],
		allow: {
			barHeight: [ /^bar$/, /^carriage-(left|right)$/, /^counterweight-(left|right)$/, /^counterbalance cable (left|right)$/ ],
			barRotation: [ /^bar$/, /^carriage-(left|right)$/, /^counterweight-(left|right)$/, /^counterbalance cable (left|right)$/ ],
			stopPosition: [ /^bar-stop-(left|right)$/, /^bar$/, /^carriage-(left|right)$/, /^counterweight-(left|right)$/, /^counterbalance cable (left|right)$/ ],
			shrouds: [ /^shroud / ],
		},
		expect: {
			barHeight: ( val, prev, cx ) => {

				const st = ud().state, F = ud().dims;
				const lim = st.stopLimitU, uReq = F.uMin + val * F.travel;
				const u = Math.min( Math.max( uReq, lim ), F.uMax );
				const d = cx.barPos.clone().sub( cx.barPos0 ), du = st.u - cx.u0;
				const lean = Math.abs( du ) > 1e-4 ? Math.acos( Math.min( 1, Math.abs( d.y ) / d.length() ) ) / D2R : 7;
				return [
					[ ! st.locked, `panel freed the bar hooks first (locked = ${st.locked})` ],
					[ near( st.u, u, 1e-6 ), `t ${val}: bar u = ${f4( st.u )} (expected ${f4( u )}, never below the stops at ${f4( lim )})` ],
					[ Math.abs( du ) < 1e-6 || ( near( d.length(), Math.abs( du ), 2e-4 ) && Math.sign( d.y ) === Math.sign( du ) && near( lean, 7, 0.3 ) ), `bar moved ${f4( d.length() )} m on the ${f3( lean )} deg path` ],
					[ near( st.weightDrop, st.u - F.uMin, 2e-3 ), `counterweight drop ${f4( st.weightDrop )} = bar rise ${f4( st.u - F.uMin )} (1:1)` ],
				];

			},
			barRotation: ( val ) => {

				const st = ud().state;
				return [
					[ st.locked === ( val === 'locked' ), `hooks ${val}: locked = ${st.locked}, lever ${f3( st.rotationDeg )} deg` ],
					[ val === 'free' || st.notch === null || near( st.u, ud().dims.rack.u0 + st.notch * ud().dims.rack.pitch - ud().dims.lockOffset, 1e-6 ), `locked bar seated in notch ${st.notch}` ],
				];

			},
			stopPosition: ( val, prev, cx ) => {

				const st = ud().state, F = ud().dims;
				const d = cx.stopPos.clone().sub( cx.stopPos0 );
				const want = ( val - cx.stop0 ) * F.rack.pitch;
				return [
					[ st.stop === val, `stops pinned in notch ${val}` ],
					[ near( d.length(), Math.abs( want ), 2e-4 ) && ( want === 0 || Math.sign( d.y ) === Math.sign( want ) ), `stop sleeves moved ${f4( d.length() )} m (${val - cx.stop0} notches x ${F.rack.pitch} m)` ],
					[ st.u >= st.stopLimitU - 1e-6 && Number.isFinite( st.u ), `bar (u ${f4( st.u )}) not below the stops (${f4( st.stopLimitU )})` ],
				];

			},
			shrouds: ( val ) => {

				const vis = v.asset.children.filter( ( o ) => o.name.startsWith( 'shroud (' ) ).map( ( o ) => o.visible );
				return [ [ vis.length > 0 && vis.every( ( x ) => x === val ), `shroud covers ${val ? 'shown' : 'hidden'} (${vis.length} meshes)` ] ];

			},
		},
		ctx: () => ( { barPos0: ud().parts.bar.getWorldPosition( new THREE_V() ), u0: ud().state.u, stopPos0: wpos( 'bar-stop-left' ), stop0: ud().state.stop } ),
		ctxAfter: ( cx ) => {

			v.pivot.updateMatrixWorld( true );
			cx.barPos = ud().parts.bar.getWorldPosition( new THREE_V() );
			cx.stopPos = wpos( 'bar-stop-left' );

		},
	};

	S[ 'lat-pulldown' ] = {
		order: [ 'pull', 'selectedPlate', 'thighPad', 'seatHeight', 'units', 'cutaway' ],
		allow: {
			pull: [ /^stack plates/, /^lifted set/, /^lat bar$/, /^cable$/ ],
			selectedPlate: [ /^lifted set/, /^stack plates/ ],
			units: [ /^stack plates/, /^lifted set/ ],
			cutaway: [ /^P[12] /, /^frame/ ],
			thighPad: [ /^thigh / ],
			seatHeight: [ /^seat / ],
		},
		pre: { selectedPlate: () => drive( 'pull', 0.5 ) },
		expect: {
			pull: ( val, prev, cx ) => {

				const lift = ud().lift, d = cx.barPos.clone().sub( cx.barPos0 );
				const dl = lift - cx.lift0;
				return [
					[ val === 0 ? lift === 0 : lift > 0.3 * val, `pull ${val}: stack lift ${f4( lift )} m` ],
					[ near( d.length(), Math.abs( dl ), 0.02 * Math.abs( dl ) + 2e-3 ), `bar travel ${f4( d.length() )} m = stack lift change ${f4( dl )} m (1:1 route)` ],
					[ dl === 0 || Math.sign( - d.y ) === Math.sign( dl ), `bar comes down as the stack goes up (bar dy ${f4( d.y )})` ],
				];

			},
			selectedPlate: ( val, prev, cx ) => {

				const pin = wpos( 'selector pin' );
				return [
					[ ud().selectedPlate === val, `pin in plate ${val}, load ${ud().load.value} ${ud().load.units}` ],
					[ prev === undefined || Math.sign( cx.pinY0 - pin.y ) === Math.sign( val - prev ), `pin goes ${val > prev ? 'down' : 'up'} the stack (dy ${f4( pin.y - cx.pinY0 )})` ],
					[ near( ud().lift, cx.lift0, 1e-9 ), `stack lift unchanged by the pin (${f4( ud().lift )})` ],
				];

			},
			units: ( val ) => [ [ ud().options.units === val, `units ${val} rebuilt (plate numbers)` ] ],
			cutaway: ( val ) => [ [ ud().options.cutaway === val, `cutaway ${val} rebuilt` ] ],
			thighPad: ( val, prev, cx ) => {

				// the telescoping post lifts the pivoting arm 1 in per hole at the post (0.17 m from the pivot);
				// the rollers sit 0.295 m out, so they move about 1.74 in per hole
				const p = wc( 'thigh roller -X (vinyl)' ), d = p.clone().sub( cx.thigh0 );
				const want = prev === undefined ? 0 : Math.abs( val - prev ) * IN * 0.295 / 0.17;
				return [ [ ud().options.thighPad === val && ( prev === undefined || ( near( d.length(), want, 0.08 * want ) && Math.sign( d.y ) === Math.sign( val - prev ) ) ), `thigh pad hole ${val}: rollers moved ${f4( d.length() )} m ${d.y >= 0 ? 'up' : 'down'} (${val - ( prev ?? val )} x 1 in at the post, lever 1.74: ${f4( want )})` ] ];

			},
			seatHeight: ( val, prev, cx ) => {

				const p = wpos( 'seat pad' ), d = p.clone().sub( cx.seat0 );
				return [ [ ud().options.seatHeight === val && ( prev === undefined || ( near( d.length(), Math.abs( val - prev ) * IN, 0.15 * IN ) && Math.sign( d.y ) === Math.sign( val - prev ) ) ), `seat hole ${val}: seat moved ${f4( d.y )} m up (${val - ( prev ?? val )} x 1 in)` ] ];

			},
		},
		ctx: () => ( { barPos0: wpos( 'lat bar' ), lift0: ud().lift, pinY0: wpos( 'selector pin' ).y, thigh0: wc( 'thigh roller -X (vinyl)' ), seat0: wpos( 'seat pad' ) } ),
		ctxAfter: ( cx ) => ( cx.barPos = wpos( 'lat bar' ) ),
		keep: [ 'pull', 'selectedPlate' ], // rebuild controls must keep these (and the live pose)
	};

	const sideOf = ( key ) => ( key.endsWith( 'L' ) ? 'L' : key.endsWith( 'R' ) ? 'R' : null );
	const towerRe = ( k ) => new RegExp( `^crossover body>${k === 'L' ? 'left' : 'right'} tower>` );
	S[ 'cable-crossover' ] = {
		order: [ 'pullBoth', 'pullL', 'pullR', 'carriageHeightL', 'carriageHeightR', 'pullDirectionL', 'pullDirectionR', 'pullPitchL', 'pullPitchR', 'selectedPlateL', 'selectedPlateR', 'units', 'shrouds', 'cutaway' ],
		allow: {
			pullBoth: [ towerRe( 'L' ), towerRe( 'R' ) ],
			units: [ /stack|lifted|digit/ ],
			shrouds: [ /shroud|rear panel/ ],
			cutaway: [ /./ ],
		},
		allowFor: ( key ) => ( sideOf( key ) ? [ towerRe( sideOf( key ) ) ] : null ),
		pre: {
			pullPitchL: () => drive( 'pullL', 0.5 ), pullPitchR: () => drive( 'pullR', 0.5 ),
			selectedPlateL: () => drive( 'pullL', 0.5 ), selectedPlateR: () => drive( 'pullR', 0.5 ),
		},
		expect: {
			pullBoth: ( val ) => {

				const L = ud().sides.L.state, R = ud().sides.R.state;
				return [
					[ near( L.pull, val, 1e-9 ) && near( R.pull, val, 1e-9 ), `fly ${val}: both handles at ${val}` ],
					[ near( L.lift, R.lift, 1e-9 ) && ( val === 0 ? near( L.lift, 0, 1e-9 ) : L.lift > 0.1 * val ), `both stacks lift ${f4( L.lift )} m` ],
					[ v.controlValues.pullL === val && v.controlValues.pullR === val && panelShows( 'pullL' ), `panel's Left / Right pull follow (${v.controlValues.pullL}, ${v.controlValues.pullR})` ],
				];

			},
			pull: ( val, k ) => {

				const s = ud().sides[ k ].state;
				return [ [ near( s.pull, val, 1e-9 ) && ( val === 0 ? near( s.lift, 0, 1e-9 ) : s.lift > 0 && near( s.travel / s.lift, 2, 0.08 ) ), `${k} pull ${val}: handle travel ${f4( s.travel )} m, stack lift ${f4( s.lift )} m (2:1)` ] ];

			},
			carriageHeight: ( val, k, prev, cx ) => {

				const y = ud().sides[ k ].carriageY ?? null;
				const cy = cx.carY;
				return [
					[ ud().sides[ k ].state.hole === val, `${k} carriage in hole ${val}` ],
					[ prev === undefined || near( cy - cx.carY0, ( val - prev ) * 3 * IN, 1e-5 ), `${k} carriage moved ${f4( cy - cx.carY0 )} m (${val - ( prev ?? val )} x 3 in)` ],
					[ near( ud().sides[ k ].groups.lifted.position.y, cx.lift0, 1e-9 ), `${k} stack not moved by the carriage` ],
				];

			},
			pullDirection: ( val, k, prev, cx ) => [ [ near( ud().sides[ k ].state.yaw, val, 1e-9 ) && ( prev === undefined || near( cx.yawDeg, Math.abs( val - prev ), 0.6 ) ), `${k} swivel yaw ${val} deg (housing turned ${f3( cx.yawDeg )} deg)` ] ],
			pullPitch: ( val, k, prev, cx ) => [ [ near( ud().sides[ k ].state.pitch, val, 1e-9 ) && ( prev === undefined || cx.handleMoved > 1e-3 ), `${k} pitch ${val} deg at pull 0.5 (handle moved ${f4( cx.handleMoved )} m)` ] ],
			selectedPlate: ( val, k ) => {

				const pair = ud().sides[ k ].stackSplit.pairs[ 0 ];
				return [ [ ud().sides[ k ].state.plate === val && pair.lifted.geometry.drawRange.count === pair.ends[ val ], `${k} pin plate ${val}: ${val} plates ride up with the head plate` ] ];

			},
			units: ( val ) => [ [ ud().options.units === val, `units ${val} rebuilt` ] ],
			shrouds: ( val ) => [ [ ud().options.shrouds === val, `shrouds ${val} rebuilt` ] ],
			cutaway: ( val ) => [ [ ud().options.cutaway === val, `cutaway ${val} rebuilt` ] ],
		},
		ctx: ( key ) => {

			const k = sideOf( key ) ?? 'L';
			const s = ud().sides[ k ];
			v.pivot.updateMatrixWorld( true );
			return { k, carY0: s.groups.carriage.getWorldPosition( new THREE_V() ).y, lift0: s.groups.lifted.position.y, q0: wquat( s.groups.housing ), h0: s.groups.hang?.getWorldPosition( new THREE_V() ) };

		},
		ctxAfter: ( cx ) => {

			const s = ud().sides[ cx.k ];
			v.pivot.updateMatrixWorld( true );
			cx.carY = s.groups.carriage.getWorldPosition( new THREE_V() ).y;
			cx.yawDeg = wquat( s.groups.housing ).angleTo( cx.q0 ) / D2R;
			cx.handleMoved = cx.h0 ? s.groups.hang.getWorldPosition( new THREE_V() ).distanceTo( cx.h0 ) : 0;

		},
		keep: [ 'pullBoth', 'pullL', 'pullR', 'selectedPlateL', 'carriageHeightR' ],
	};

	const trainerRe = ( k ) => new RegExp( `^functional trainer body>${k === 'L' ? 'left' : 'right'} tower>` );
	S[ 'functional-trainer' ] = {
		order: [ 'pullBoth', 'pullL', 'pullR', 'carriageHeightL', 'carriageHeightR', 'pullDirectionL', 'pullDirectionR', 'pullPitchL', 'pullPitchR', 'selectedPlateL', 'selectedPlateR', 'units', 'accessories' ],
		allow: { pullBoth: [ trainerRe( 'L' ), trainerRe( 'R' ) ], units: [ /./ ], accessories: [ /./ ] },
		allowFor: ( key ) => ( sideOf( key ) ? [ trainerRe( sideOf( key ) ) ] : null ),
		pre: {
			pullPitchL: () => drive( 'pullL', 0.5 ), pullPitchR: () => drive( 'pullR', 0.5 ),
			selectedPlateL: () => drive( 'pullL', 0.5 ), selectedPlateR: () => drive( 'pullR', 0.5 ),
		},
		expect: {
			pullBoth: ( val ) => {

				const L = ud().sides.L.state, R = ud().sides.R.state;
				return [
					[ near( L.pull, val, 1e-9 ) && near( R.pull, val, 1e-9 ), `both handles at ${val}` ],
					[ near( L.lift, R.lift, 1e-9 ) && ( val === 0 ? near( L.lift, 0, 1e-9 ) : L.lift > 0 ), `both stacks lift ${f4( L.lift )} m` ],
					[ v.controlValues.pullL === val && v.controlValues.pullR === val && panelShows( 'pullL' ), `panel's Left / Right pull follow (${v.controlValues.pullL}, ${v.controlValues.pullR})` ],
				];

			},
			pull: ( val, k ) => {

				const s = ud().sides[ k ].state, slack = s.travel - 4 * s.lift; // the hand also swings the cable round the head: < 5 cm
				return [ [ near( s.pull, val, 1e-9 ) && ( val === 0 ? near( s.lift, 0, 1e-9 ) : s.lift > 0 && slack > - 1e-6 && slack < 0.05 ), `${k} pull ${val}: handle travel ${f4( s.travel )} m, stack lift ${f4( s.lift )} m (4:1)` ] ];

			},
			carriageHeight: ( val, k, prev, cx ) => [
				[ ud().sides[ k ].state.hole === val, `${k} carriage at position ${val}` ],
				[ prev === undefined || near( cx.carY - cx.carY0, ( prev - val ) * 3.75 * IN, 1e-5 ), `${k} carriage moved ${f4( cx.carY - cx.carY0 )} m (${( prev ?? val ) - val} x 3.75 in)` ],
				[ near( ud().sides[ k ].groups.lifted.position.y, cx.lift0, 1e-9 ), `${k} stack not moved by the carriage` ],
			],
			pullDirection: ( val, k, prev, cx ) => [ [ near( ud().sides[ k ].state.yaw, val, 1e-9 ) && ( prev === undefined || near( cx.yawDeg, Math.abs( val - prev ), 0.6 ) ), `${k} swivel ${val} deg (head turned ${f3( cx.yawDeg )} deg)` ] ],
			pullPitch: ( val, k, prev, cx ) => [ [ near( ud().sides[ k ].state.pitch, val, 1e-9 ) && ( prev === undefined || cx.handleMoved > 1e-3 ), `${k} pitch ${val} deg at pull 0.5 (handle moved ${f4( cx.handleMoved )} m)` ] ],
			selectedPlate: ( val, k ) => {

				const s = ud().sides[ k ], m = s.stack.plateMeshes[ 0 ], p = m.geometry.attributes.position, q = m.userData;
				const right = q.stackRanges.every( ( e ) => near( p.getY( e.start ) - q.baseY[ e.start ], e.plate <= val ? s.state.lift : 0, 1e-6 ) );
				return [ [ s.state.plate === val && right, `${k} pin plate ${val}: plates 1-${val} ride up, the rest stay` ] ];

			},
			units: ( val ) => [ [ ud().options.units === val, `units ${val} rebuilt` ] ],
			accessories: ( val ) => [ [ ud().options.accessories === val, `accessories ${val} rebuilt` ] ],
		},
		ctx: ( key ) => S[ 'cable-crossover' ].ctx( key ),
		ctxAfter: ( cx ) => S[ 'cable-crossover' ].ctxAfter( cx ),
		keep: [ 'pullBoth', 'pullL', 'pullR', 'selectedPlateL', 'carriageHeightR' ],
	};

	// one tower, one carriage, one handle, 2:1
	const columnRe = /^cable column body>/;
	const handSide = () => { // cable (m) from the handle to the first top sheave

		const ps = ud().rig.state.path.pieces;
		return ps.slice( 0, ps.findIndex( ( p ) => p.name === 'T1' ) ).reduce( ( a, p ) => a + p.length, 0 );

	};
	let handSideRest = null;
	S[ 'cable-column' ] = {
		order: [ 'pull', 'carriageHeight', 'pullDirection', 'pullPitch', 'selectedPlate' ],
		allow: { pull: [ columnRe ], carriageHeight: [ columnRe ], pullDirection: [ columnRe ], pullPitch: [ columnRe ], selectedPlate: [ columnRe ] },
		pre: { pullPitch: () => drive( 'pull', 0.5 ), selectedPlate: () => drive( 'pull', 0.5 ) },
		expect: {
			pull: ( val ) => {

				// the hand travels a little more than the cable pays out: a flat pull first swings the cable round the head
				const s = ud().state, paid = handSide() - handSideRest;
				return [ [ near( s.pull, val, 1e-9 ) && near( paid, 2 * s.lift, 1e-6 ) && ( val === 0 ? near( s.lift, 0, 1e-6 ) : s.lift > 0 && s.travel > paid - 1e-6 ), `pull ${val}: handle travel ${f4( s.travel )} m, cable paid out ${f4( paid )} m, stack lift ${f4( s.lift )} m (2:1)` ] ];

			},
			carriageHeight: ( val, prev, cx ) => [
				[ ud().state.hole === val, `carriage at position ${val}` ],
				[ prev === undefined || near( cx.carY - cx.carY0, ( val - prev ) * 5 * IN, 1e-5 ), `carriage moved ${f4( cx.carY - cx.carY0 )} m (${val - ( prev ?? val )} x 5 in)` ],
				[ near( ud().groups.lifted.position.y, cx.lift0, 1e-6 ), 'stack not moved by the carriage' ],
			],
			pullDirection: ( val, prev, cx ) => [ [ near( ud().state.yaw, val, 1e-9 ) && ( prev === undefined || near( cx.yawDeg, Math.abs( val - prev ), 0.6 ) ), `swivel ${val} deg (head turned ${f3( cx.yawDeg )} deg)` ] ],
			pullPitch: ( val, prev, cx ) => [ [ near( ud().state.pitch, val, 1e-9 ) && ( prev === undefined || cx.handleMoved > 1e-3 ), `pitch ${val} deg at pull 0.5 (handle moved ${f4( cx.handleMoved )} m)` ] ],
			selectedPlate: ( val ) => {

				const s = ud(), m = s.stack.plateMeshes[ 0 ], p = m.geometry.attributes.position, q = m.userData;
				const right = q.stackRanges.every( ( e ) => near( p.getY( e.start ) - q.baseY[ e.start ], e.plate <= val ? s.state.lift : 0, 1e-6 ) );
				return [ [ s.state.plate === val && right, `pin plate ${val}: plates 1-${val} ride up, the rest stay` ] ];

			},
		},
		ctx: () => {

			const s = ud().groups;
			if ( ud().state.pull === 0 ) handSideRest = handSide();
			v.pivot.updateMatrixWorld( true );
			return { carY0: s.carriage.getWorldPosition( new THREE_V() ).y, lift0: s.lifted.position.y, q0: wquat( s.head ), h0: s.hang.getWorldPosition( new THREE_V() ) };

		},
		ctxAfter: ( cx ) => {

			const s = ud().groups;
			v.pivot.updateMatrixWorld( true );
			cx.carY = s.carriage.getWorldPosition( new THREE_V() ).y;
			cx.yawDeg = wquat( s.head ).angleTo( cx.q0 ) / D2R;
			cx.handleMoved = s.hang.getWorldPosition( new THREE_V() ).distanceTo( cx.h0 );

		},
		keep: [ 'pull', 'selectedPlate', 'carriageHeight' ],
	};

	S[ 'adjustable-bench' ] = {
		order: [ 'backAngle', 'seatAngle', 'padWidth' ],
		allow: { backAngle: [ /^back-assembly$/, /^ladder$/ ], seatAngle: [ /^seat-assembly$/ ], padWidth: [ /^back-assembly$/, /^seat-assembly$/ ] },
		expect: {
			backAngle: ( val ) => {

				const r = v.asset.getObjectByName( 'back-assembly' ).rotation.x / D2R;
				return [ [ ud().adjust.backAngle === val && near( r, val, 1e-6 ), `back ${val} deg: back pad rotated ${f3( r )} deg, ladder in notch ${ud().adjust.notch}` ] ];

			},
			seatAngle: ( val ) => {

				const r = - v.asset.getObjectByName( 'seat-assembly' ).rotation.x / D2R;
				return [ [ ud().adjust.seatAngle === val && near( r, val, 1e-6 ), `seat ${val} deg: seat rotated ${f3( r )} deg, hole ${ud().adjust.seatHole}` ] ];

			},
			padWidth: ( val ) => [ [ ud().options.padWidth === val, `pad width ${val} rebuilt` ] ],
		},
		keep: [ 'backAngle', 'seatAngle' ],
		pre: { padWidth: () => {

			drive( 'backAngle', 30 );
			drive( 'seatAngle', 15 );

		} },
	};

	S[ 'ab-bench' ] = {
		order: [ 'backAngle' ],
		allow: { backAngle: [ /^pad-frame$/, /^lever$/, /^strut$/ ] },
		expect: {
			backAngle: ( val ) => {

				const st = ud().state, r = - v.asset.getObjectByName( 'pad-frame' ).rotation.x / D2R, foot = wpos( 'strut' ), piv = ud().anchors.leverPivot;
				return [
					[ st.position === ( val === 15 ? 'high' : 'low' ) && near( st.backAngleDeg, val, 1e-6 ) && near( r, val - 15, 1e-6 ), `back ${val} deg: pad frame dropped ${f3( r )} deg, position ${st.position}` ],
					[ near( foot.y, 0.1318, 1e-6 ) && Math.sign( foot.z - piv[ 2 ] ) === ( val === 15 ? - 1 : 1 ), `back ${val} deg: cross tube seated on the strip, ${f4( Math.abs( foot.z - piv[ 2 ] ) )} m to the ${val === 15 ? 'foot' : 'roller'} side of the lever pivot` ],
				];

			},
		},
	};

	S[ 'preacher-curl-bench' ] = {
		order: [ 'seatPosition' ],
		allow: { seatPosition: [ /^seat-carriage$/ ] },
		expect: {
			seatPosition: ( val, prev, cx ) => {

				const d = wpos( 'seat-carriage' ).sub( cx.p0 );
				return [ [ ud().state.seatPosition === val && ( prev === undefined || ( near( d.length(), Math.abs( val - prev ) * 0.6 * IN, 2e-4 ) && Math.sign( d.y ) === Math.sign( val - prev ) ) ), `seat groove ${val}: seat moved ${f4( d.length() )} m ${d.y >= 0 ? 'up' : 'down'} the post (${val - ( prev ?? val )} x 0.6 in)` ] ];

			},
		},
		ctx: () => ( { p0: wpos( 'seat-carriage' ) } ),
	};

	S[ 'olympic-incline-bench' ] = {
		order: [ 'seatPosition' ],
		allow: { seatPosition: [ /^seat-carriage$/ ] },
		expect: {
			seatPosition: ( val, prev, cx ) => {

				const d = wpos( 'seat-carriage' ).sub( cx.p0 );
				return [ [ prev === undefined || ( near( d.length(), Math.abs( val - prev ) * 1.5 * IN, 2e-4 ) && Math.sign( d.y ) === Math.sign( val - prev ) ), `seat hole ${val}: seat moved ${f4( d.length() )} m ${d.y >= 0 ? 'up' : 'down'} the post (${val - ( prev ?? val )} x 1.5 in)` ] ];

			},
		},
		ctx: () => ( { p0: wpos( 'seat-carriage' ) } ),
	};

	S[ 'olympic-decline-bench' ] = {
		order: [ 'legHoldPosition' ],
		allow: { legHoldPosition: [ /^leg-hold$/ ] },
		expect: {
			legHoldPosition: ( val, prev, cx ) => {

				const d = wpos( 'leg-hold' ).sub( cx.p0 );
				return [ [ ud().options.legHoldPosition === val && ( prev === undefined || ( near( d.length(), Math.abs( val - prev ) * 1.5 * IN, 2e-4 ) && Math.sign( d.z ) === Math.sign( val - prev ) ) ), `leg hold hole ${val}: moved ${f4( d.length() )} m along the rail, ${d.z >= 0 ? 'away from' : 'toward'} the seat (${val - ( prev ?? val )} x 1.5 in)` ] ];

			},
		},
		ctx: () => ( { p0: wpos( 'leg-hold' ) } ),
	};

	S[ 'power-rack' ] = {
		order: [ 'jcupHole', 'safetyHole' ],
		allow: { jcupHole: [ /^j-cup-(left|right)$/ ], safetyHole: [ /^safety-(left|right)$/ ] },
		values: { jcupHole: [ 1, 4, 9, 13, 17, 6 ], safetyHole: [ 17, 12, 8, 14 ] },
		expect: {
			jcupHole: ( val, prev, cx ) => {

				const rest = ( n ) => ud().anchors.barRests.find( ( r ) => r.name === `jcup-${n}` );
				const dy = wc( 'j-cup-left' ).y - cx.j0.y;
				const want = prev === undefined ? 0 : rest( val ).left.y - rest( prev ).left.y;
				return [
					[ ud().options.jcupHole === val && rest( val ).active, `J-cups in slot ${val} (rest jcup-${val} active)` ],
					[ near( dy, want, 1e-5 ) && ( prev === undefined || Math.sign( dy ) === Math.sign( prev - val ) ), `J-cups moved ${f4( dy )} m (higher slot number = lower)` ],
				];

			},
			safetyHole: ( val, prev, cx ) => {

				const rest = ( n ) => ud().anchors.barRests.find( ( r ) => r.name === `jcup-${n}` );
				const dy = wc( 'safety-left' ).y - cx.s0.y;
				const want = prev === undefined ? 0 : rest( val ).left.y - rest( prev ).left.y;
				return [ [ ud().options.safetyHole === val && near( dy, want, 1e-5 ), `safeties in slot ${val}: moved ${f4( dy )} m (slot pitch)` ] ];

			},
		},
		ctx: () => ( { j0: wc( 'j-cup-left' ), s0: wc( 'safety-left' ) } ),
	};

	// iso-row: two independent lever arms (_shared/lever-arm.js), seat pop-pin, plate load
	{

		const armChecks = ( side, val ) => {

			const st = ud().state[ side ], g = ud().anchors[ `arm-${side}` ];
			g.updateMatrix();
			const q = g.quaternion, turned = 2 * Math.acos( Math.min( 1, Math.abs( q.w ) ) ) / D2R;
			const h = ud().anchors.plateHorns.find( ( x ) => x.parent === `arm-${side}` );
			const follow = h.local.start.clone().applyMatrix4( g.matrix ).distanceTo( h.start ) + h.local.end.clone().applyMatrix4( g.matrix ).distanceTo( h.end );
			const contact = val <= 0 ? 'start' : val >= 1 ? 'stop' : null;
			return [
				[ near( st.u, val, 1e-9 ) && near( st.angle, 45 * val, 1e-6 ), `${side} arm u ${f4( st.u )}, ${f3( st.angle )} deg (45 deg ROM)` ],
				[ near( turned, st.angle, 1e-4 ), `${side} arm group turned ${f3( turned )} deg about its pivot` ],
				[ st.contact === contact, `${side} arm contact ${st.contact} (expected ${contact})` ],
				[ follow < 1e-6, `${side} plate horn anchor follows the arm (${( follow * 1000 ).toFixed( 6 )} mm)` ],
			];

		};

		S[ 'iso-row' ] = {
			order: [ 'armsBoth', 'armLeft', 'armRight', 'seatHeight', 'load' ],
			allow: {
				armsBoth: [ /^arm-(left|right)$/ ],
				armLeft: [ /^arm-left$/ ],
				armRight: [ /^arm-right$/ ],
				seatHeight: [ /^seat$/ ],
				load: [ /^arm-(left|right)$/ ],
			},
			expect: {
				armsBoth: ( val ) => [ ...armChecks( 'left', val ), ...armChecks( 'right', val ) ],
				armLeft: ( val, prev, cx ) => [ ...armChecks( 'left', val ), [ near( ud().state.right.u, cx.r0, 1e-12 ), `right arm untouched (u ${f4( ud().state.right.u )})` ] ],
				armRight: ( val, prev, cx ) => [ ...armChecks( 'right', val ), [ near( ud().state.left.u, cx.l0, 1e-12 ), `left arm untouched (u ${f4( ud().state.left.u )})` ] ],
				seatHeight: ( val, prev, cx ) => {

					const st = ud().state, dy = wpos( 'seat' ).y - cx.seatY;
					const want = prev === undefined ? 0 : ( val - prev ) * 1.5 * IN;
					return [ [ st.seatHeight === val && near( st.seatTop, 0.870 + ( val - 2 ) * 1.5 * IN, 1e-4 ), `seat hole ${val}: top ${f3( st.seatTop )} m` ], [ near( dy, want, 1e-6 ), `seat moved ${f4( dy )} m (1.5 in pitch)` ] ];

				},
				load: ( val ) => {

					const L = ud().loaded ?? [];
					const lb = L.map( ( r ) => r.total?.lb ?? 0 );
					return [ [ val === 0 ? L.length === 0 || lb.every( ( x ) => x === 0 ) : L.length === 2 && lb.every( ( x ) => x === 45 * val ) && L.every( ( r ) => ! r.rejected?.length ), `load ${val}: ${lb.join( ' + ' ) || 0} lb on the arm horns (${45 * val} lb each)` ] ];

				},
			},
			ctx: () => ( { l0: ud().state.left.u, r0: ud().state.right.u, seatY: wpos( 'seat' ).y } ),
		};

	}

	// iso-bench-press (IB2): two independent lever arms on yawed pivots (_shared/lever-arm.js), seat
	// pop-pin, plate load on the arm horns, plates on the 6 storage horns
	{

		const ROM = 42;
		const armChecks = ( side, val ) => {

			const st = ud().state[ side ], g = ud().anchors[ `arm-${side}` ];
			g.updateMatrix();
			const q = g.quaternion, turned = 2 * Math.acos( Math.min( 1, Math.abs( q.w ) ) ) / D2R;
			const h = ud().anchors.plateHorns.find( ( x ) => x.parent === `arm-${side}` );
			const follow = h.local.start.clone().applyMatrix4( g.matrix ).distanceTo( h.start ) + h.local.end.clone().applyMatrix4( g.matrix ).distanceTo( h.end );
			const contact = val <= 0 ? 'start' : val >= 1 ? 'stop' : null;
			return [
				[ near( st.u, val, 1e-9 ) && near( st.angle, ROM * val, 1e-6 ), `${side} arm u ${f4( st.u )}, ${f3( st.angle )} deg (${ROM} deg ROM)` ],
				[ near( turned, st.angle, 1e-4 ), `${side} arm group turned ${f3( turned )} deg about its pivot` ],
				[ st.contact === contact, `${side} arm contact ${st.contact} (expected ${contact})` ],
				[ follow < 1e-6, `${side} plate horn anchor follows the arm (${( follow * 1000 ).toFixed( 6 )} mm)` ],
			];

		};

		S[ 'iso-bench-press' ] = {
			order: [ 'armsBoth', 'armLeft', 'armRight', 'seatHeight', 'load', 'storage' ],
			allow: {
				armsBoth: [ /^arm-(left|right)$/ ],
				armLeft: [ /^arm-left$/ ],
				armRight: [ /^arm-right$/ ],
				seatHeight: [ /^seat$/ ],
				load: [ /^arm-(left|right)$/ ],
				storage: [ /^plate-mount storage-(left|right)-[1-3]$/ ],
			},
			expect: {
				armsBoth: ( val ) => [ ...armChecks( 'left', val ), ...armChecks( 'right', val ) ],
				armLeft: ( val, prev, cx ) => [ ...armChecks( 'left', val ), [ near( ud().state.right.u, cx.r0, 1e-12 ), `right arm untouched (u ${f4( ud().state.right.u )})` ] ],
				armRight: ( val, prev, cx ) => [ ...armChecks( 'right', val ), [ near( ud().state.left.u, cx.l0, 1e-12 ), `left arm untouched (u ${f4( ud().state.left.u )})` ] ],
				seatHeight: ( val, prev, cx ) => {

					const st = ud().state, dy = wpos( 'seat' ).y - cx.seatY;
					const want = prev === undefined ? 0 : ( val - prev ) * 1.25 * IN;
					return [ [ st.seatHeight === val && near( st.seatTop, ( 25.7 + ( val - 2 ) * 1.25 ) * IN, 1e-4 ), `seat hole ${val}: top ${f3( st.seatTop )} m` ], [ near( dy, want, 1e-6 ), `seat moved ${f4( dy )} m (1.25 in pitch)` ] ];

				},
				load: ( val ) => {

					const L = ud().loaded ?? [];
					const lb = L.map( ( r ) => r.total?.lb ?? 0 );
					return [ [ val === 0 ? L.length === 0 || lb.every( ( x ) => x === 0 ) : L.length === 2 && lb.every( ( x ) => x === 45 * val ) && L.every( ( r ) => ! r.rejected?.length ), `load ${val}: ${lb.join( ' + ' ) || 0} lb on the arm horns (${45 * val} lb each)` ] ];

				},
				storage: ( val ) => {

					const L = ud().storageLoaded ?? [];
					return [ [ val ? L.length === 6 && L.every( ( r ) => r.total?.count > 0 && ! r.rejected?.length ) : L.length === 0, `storage ${val}: ${L.length} storage horns loaded (${L.reduce( ( a, r ) => a + ( r.total?.lb ?? 0 ), 0 )} lb)` ] ];

				},
			},
			ctx: () => ( { l0: ud().state.left.u, r0: ud().state.right.u, seatY: wpos( 'seat' ).y } ),
		};

	}

	// shoulder-press (selectorized): one lever arm, cable over an arm pulley, shared weight stack
	// (_shared/weight-stack.js), seat carriage on the leaning spine (20 mm per position)
	S[ 'shoulder-press' ] = {
		order: [ 'press', 'selectedPlate', 'seatHeight', 'addOn', 'units', 'shroud' ],
		allow: {
			press: [ /^machine>(press arm|weight stack|cable|cable eye)$/ ],
			selectedPlate: [ /^machine>weight stack$/ ],
			seatHeight: [ /^machine>seat$/ ],
			addOn: [ /^machine>weight stack$/ ],
			units: [ /^machine>weight stack( \((gone|new)\))?$/ ],
			shroud: [ /^machine>stack shroud/ ],
		},
		pre: { selectedPlate: () => drive( 'press', 0.5 ) },
		expect: {
			press: ( val, prev, cx ) => {

				const st = ud().state, q = ud().parts.arm.quaternion;
				const turned = 2 * Math.acos( Math.min( 1, Math.abs( q.w ) ) ) / D2R;
				const rise = ud().stack.lifted.getWorldPosition( new THREE_V() ).y - cx.liftY;
				return [
					[ near( st.press, val, 1e-9 ) && near( st.angle, 42 * val, 1e-6 ) && near( turned, st.angle, 1e-4 ), `press ${val}: arm turned ${f3( turned )} deg about its pivot (42 deg ROM)` ],
					[ val === 0 ? near( st.lift, 0, 1e-9 ) : st.lift > 0.4 * val && st.lift < 0.6, `stack lift ${f4( st.lift )} m, solved from the cable` ],
					[ near( rise, st.lift - cx.lift0, 1e-6 ), `lifted plates moved ${f4( rise )} m = change in cable travel` ],
				];

			},
			selectedPlate: ( val, prev, cx ) => {

				const y = ud().stack.pin.getWorldPosition( new THREE_V() ).y, want = val <= 5 ? 10 * val : 50 + 15 * ( val - 5 );
				return [
					[ ud().selectedPlate === val && ud().load.value === want, `pin in plate ${val}: ${ud().load.value} ${ud().load.units} (expected ${want})` ],
					[ prev === undefined || near( cx.pinY - y, ( val - prev ) * 0.0254, 1e-6 ), `pin moved ${f4( y - cx.pinY )} m (1 in per plate)` ],
					[ near( ud().lift, cx.lift0, 1e-9 ), `stack lift unchanged by the pin (${f4( ud().lift )})` ],
				];

			},
			seatHeight: ( val, prev, cx ) => {

				const d = wpos( 'seat' ).sub( cx.seat0 ), want = prev === undefined ? 0 : ( val - prev ) * 0.02;
				return [ [ ud().state.seatHeight === val && near( d.length(), Math.abs( want ), 1e-6 ) && ( want === 0 || Math.sign( d.y ) === Math.sign( want ) ), `seat position ${val}: carriage moved ${f4( d.length() )} m along the spine (20 mm per position)` ] ];

			},
			addOn: ( val, prev, cx ) => [ [ ud().state.addOn === val && near( ud().load.value - cx.load0, 5 * ( val - cx.addOn0 ), 1e-9 ), `${val} add-on weight(s) on the stack: ${ud().load.value} ${ud().load.units}` ] ],
			units: ( val ) => [ [ ud().options.units === val && ud().load.units === val, `units ${val} rebuilt (plate numbers, load ${ud().load.value} ${val})` ] ],
			shroud: ( val ) => [ [ ud().options.shroud === val && !! v.asset.getObjectByName( 'stack shroud' ) === val, `rear shroud ${val ? 'fitted' : 'removed'}` ] ],
		},
		ctx: () => {

			v.pivot.updateMatrixWorld( true );
			return { lift0: ud().lift, liftY: ud().stack.lifted.getWorldPosition( new THREE_V() ).y, pinY: ud().stack.pin.getWorldPosition( new THREE_V() ).y, seat0: wpos( 'seat' ), load0: ud().load.value, addOn0: ud().state.addOn };

		},
		keep: [ 'press', 'selectedPlate' ],
	};

	// biceps-curl (selectorized): one curl arm with an off-centre cam, free-swinging handle, shared weight
	// stack, seat carriage on the leaning post (21.2 mm per position, 1 = highest) with a spring that follows
	S[ 'biceps-curl' ] = {
		order: [ 'curl', 'selectedPlate', 'handleAngle', 'seatPosition', 'addOn', 'units', 'shroud' ],
		allow: {
			curl: [ /^machine>(curl arm|weight stack|cable)$/ ],
			selectedPlate: [ /^machine>weight stack$/ ],
			handleAngle: [ /^machine>curl arm$/ ],
			seatPosition: [ /^machine>seat( spring)?$/ ],
			addOn: [ /^machine>weight stack$/ ],
			units: [ /^machine>weight stack( \((gone|new)\))?$/ ],
			shroud: [ /^machine>stack shroud/ ],
		},
		pre: { selectedPlate: () => drive( 'curl', 0.5 ) },
		expect: {
			curl: ( val, prev, cx ) => {

				const st = ud().state, q = ud().parts.arm.quaternion;
				const turned = 2 * Math.acos( Math.min( 1, Math.abs( q.w ) ) ) / D2R;
				const rise = ud().stack.lifted.getWorldPosition( new THREE_V() ).y - cx.liftY;
				return [
					[ near( st.curl, val, 1e-9 ) && near( st.angle, 130 * val, 1e-6 ) && near( turned, st.angle, 1e-4 ), `curl ${val}: arm turned ${f3( turned )} deg about its pivot (130 deg ROM)` ],
					[ val === 0 ? near( st.lift, 0, 1e-9 ) : st.lift > 0.24 * val && st.lift < 0.35, `stack lift ${f4( st.lift )} m, solved from the cable on the cam` ],
					[ near( rise, st.lift - cx.lift0, 1e-6 ), `lifted plates moved ${f4( rise )} m = change in cable travel` ],
				];

			},
			selectedPlate: ( val, prev, cx ) => {

				const y = ud().stack.pin.getWorldPosition( new THREE_V() ).y, want = val <= 5 ? 10 * val : 50 + 15 * ( val - 5 );
				return [
					[ ud().selectedPlate === val && ud().load.value === want, `pin in plate ${val}: ${ud().load.value} ${ud().load.units} (expected ${want})` ],
					[ prev === undefined || near( cx.pinY - y, ( val - prev ) * 0.0254, 1e-6 ), `pin moved ${f4( y - cx.pinY )} m (1 in per plate)` ],
					[ near( ud().lift, cx.lift0, 1e-9 ), `stack lift unchanged by the pin (${f4( ud().lift )})` ],
				];

			},
			handleAngle: ( val, prev, cx ) => {

				const q = ud().parts.handle.quaternion, turned = 2 * Math.acos( Math.min( 1, Math.abs( q.w ) ) ) / D2R;
				const shown = v.controlValues.handleAngle; // the slider moves in 1 deg steps
				return [ [ Math.abs( shown - val ) <= 0.5 + 1e-9 && ud().state.handleAngle === shown && near( turned, shown, 1e-4 ) && near( ud().lift, cx.lift0, 1e-9 ), `handle swung ${f3( turned )} deg on its shaft, stack stays` ] ];

			},
			seatPosition: ( val, prev, cx ) => {

				const d = wpos( 'seat' ).sub( cx.seat0 ), want = prev === undefined ? 0 : ( prev - val ) * 0.0212;
				return [ [ ud().state.seatPosition === val && near( d.length(), Math.abs( want ), 1e-6 ) && ( want === 0 || Math.sign( d.y ) === Math.sign( want ) ), `seat position ${val}: carriage moved ${f4( d.length() )} m along the post (21.2 mm per position, 1 = highest)` ] ];

			},
			addOn: ( val, prev, cx ) => [ [ ud().state.addOn === val && near( ud().load.value - cx.load0, 5 * ( val - cx.addOn0 ), 1e-9 ), `${val} add-on weight(s) on the stack: ${ud().load.value} ${ud().load.units}` ] ],
			units: ( val ) => [ [ ud().options.units === val && ud().load.units === val, `units ${val} rebuilt (plate numbers, load ${ud().load.value} ${val})` ] ],
			shroud: ( val ) => [ [ ud().options.shroud === val && !! v.asset.getObjectByName( 'stack shroud' ) === val, `rear shroud ${val ? 'fitted' : 'removed'}` ] ],
		},
		ctx: () => {

			v.pivot.updateMatrixWorld( true );
			return { lift0: ud().lift, liftY: ud().stack.lifted.getWorldPosition( new THREE_V() ).y, pinY: ud().stack.pin.getWorldPosition( new THREE_V() ).y, seat0: wpos( 'seat' ), load0: ud().load.value, addOn0: ud().state.addOn };

		},
		keep: [ 'curl', 'selectedPlate' ],
	};

	// triceps-extension (selectorized): one press-down arm with an off-centre cam, free-swinging handle, shared weight
	// stack, seat carriage on the leaning post (21.2 mm per position, 1 = highest) with a spring that follows
	S[ 'triceps-extension' ] = {
		order: [ 'extension', 'selectedPlate', 'handleAngle', 'seatPosition', 'addOn', 'units', 'shroud' ],
		allow: {
			extension: [ /^machine>(extension arm|weight stack|cable)$/ ],
			selectedPlate: [ /^machine>weight stack$/ ],
			handleAngle: [ /^machine>extension arm$/ ],
			seatPosition: [ /^machine>seat( spring)?$/ ],
			addOn: [ /^machine>weight stack$/ ],
			units: [ /^machine>weight stack( \((gone|new)\))?$/ ],
			shroud: [ /^machine>stack shroud/ ],
		},
		pre: { selectedPlate: () => drive( 'extension', 0.5 ) },
		expect: {
			extension: ( val, prev, cx ) => {

				const st = ud().state, q = ud().parts.arm.quaternion;
				const turned = 2 * Math.acos( Math.min( 1, Math.abs( q.w ) ) ) / D2R;
				const rise = ud().stack.lifted.getWorldPosition( new THREE_V() ).y - cx.liftY;
				return [
					[ near( st.extension, val, 1e-9 ) && near( st.angle, 116 * val, 1e-6 ) && near( turned, st.angle, 1e-4 ), `extension ${val}: arm turned ${f3( turned )} deg about its pivot (116 deg ROM)` ],
					[ val === 0 ? near( st.lift, 0, 1e-9 ) : st.lift > 0.2 * val && st.lift < 0.3, `stack lift ${f4( st.lift )} m, solved from the cable on the cam` ],
					[ near( rise, st.lift - cx.lift0, 1e-6 ), `lifted plates moved ${f4( rise )} m = change in cable travel` ],
				];

			},
			selectedPlate: ( val, prev, cx ) => {

				const y = ud().stack.pin.getWorldPosition( new THREE_V() ).y, want = val <= 5 ? 10 * val : 50 + 15 * ( val - 5 );
				return [
					[ ud().selectedPlate === val && ud().load.value === want, `pin in plate ${val}: ${ud().load.value} ${ud().load.units} (expected ${want})` ],
					[ prev === undefined || near( cx.pinY - y, ( val - prev ) * 0.0254, 1e-6 ), `pin moved ${f4( y - cx.pinY )} m (1 in per plate)` ],
					[ near( ud().lift, cx.lift0, 1e-9 ), `stack lift unchanged by the pin (${f4( ud().lift )})` ],
				];

			},
			handleAngle: ( val, prev, cx ) => {

				const q = ud().parts.handle.quaternion, turned = 2 * Math.acos( Math.min( 1, Math.abs( q.w ) ) ) / D2R;
				const shown = v.controlValues.handleAngle; // the slider moves in 1 deg steps
				return [ [ Math.abs( shown - val ) <= 0.5 + 1e-9 && ud().state.handleAngle === shown && near( turned, shown, 1e-4 ) && near( ud().lift, cx.lift0, 1e-9 ), `handle swung ${f3( turned )} deg on its shaft, stack stays` ] ];

			},
			seatPosition: ( val, prev, cx ) => {

				const d = wpos( 'seat' ).sub( cx.seat0 ), want = prev === undefined ? 0 : ( prev - val ) * 0.0212;
				return [ [ ud().state.seatPosition === val && near( d.length(), Math.abs( want ), 1e-6 ) && ( want === 0 || Math.sign( d.y ) === Math.sign( want ) ), `seat position ${val}: carriage moved ${f4( d.length() )} m along the post (21.2 mm per position, 1 = highest)` ] ];

			},
			addOn: ( val, prev, cx ) => [ [ ud().state.addOn === val && near( ud().load.value - cx.load0, 5 * ( val - cx.addOn0 ), 1e-9 ), `${val} add-on weight(s) on the stack: ${ud().load.value} ${ud().load.units}` ] ],
			units: ( val ) => [ [ ud().options.units === val && ud().load.units === val, `units ${val} rebuilt (plate numbers, load ${ud().load.value} ${val})` ] ],
			shroud: ( val ) => [ [ ud().options.shroud === val && !! v.asset.getObjectByName( 'stack shroud' ) === val, `rear shroud ${val ? 'fitted' : 'removed'}` ] ],
		},
		ctx: () => {

			v.pivot.updateMatrixWorld( true );
			return { lift0: ud().lift, liftY: ud().stack.lifted.getWorldPosition( new THREE_V() ).y, pinY: ud().stack.pin.getWorldPosition( new THREE_V() ).y, seat0: wpos( 'seat' ), load0: ud().load.value, addOn0: ud().state.addOn };

		},
		keep: [ 'extension', 'selectedPlate' ],
	};

	// Select leg machines (NM11..NM13): a cam on the knee shaft, the roller arm pinned to it at one of five start positions
	// (10 deg apart, same end), roller on a crank with five holes, sliding pads, shared weight stack on the turned tower.
	// o: { control, rom, step (start), maxLift, crank { key, step }, pads { key: { part, pitch[] (m, between neighbours) } }, load( n ) in lb }
	const legMachine = ( o ) => ( {
		order: [ o.control, 'selectedPlate', 'startPosition', o.crank.key, ...Object.keys( o.pads ), 'addOn', 'units', 'shroud' ],
		allow: {
			[ o.control ]: [ new RegExp( `^machine>(${o.arm}|cam|cable|tower>weight stack)( \\(.*\\))?(>.*)?$` ) ],
			selectedPlate: [ /^machine>tower>weight stack/ ],
			startPosition: [ new RegExp( `^machine>(${o.arm}|cam|cable|tower>weight stack)( \\(.*\\))?(>.*)?$` ) ],
			[ o.crank.key ]: [ new RegExp( `^machine>${o.arm}>${o.roller}` ) ],
			...Object.fromEntries( Object.entries( o.pads ).map( ( [ k, p ] ) => [ k, [ new RegExp( `^machine>${p.name}` ) ] ] ) ),
			addOn: [ /^machine>tower>weight stack/ ],
			units: [ /^machine>tower>weight stack/ ],
			shroud: [ /^machine>tower>stack shroud/, ...( o.shroudScrews ?? [] ) ],
		},
		pre: { selectedPlate: () => drive( o.control, 0.5 ), startPosition: () => drive( o.control, 0 ) },
		expect: {
			[ o.control ]: ( val, prev, cx ) => {

				const st = ud().state, q = ud().parts.arm.quaternion, a0 = ( st.startPosition - 1 ) * o.step;
				const turned = 2 * Math.acos( Math.min( 1, Math.abs( q.w ) ) ) / D2R;
				const rise = ud().stack.lifted.getWorldPosition( new THREE_V() ).y - cx.liftY;
				return [
					[ near( st[ o.control ], val, 1e-9 ) && near( st.angle, a0 + ( o.rom - a0 ) * val, 1e-6 ) && near( turned, st.angle, 1e-4 ), `${o.control} ${val}: arm turned ${f3( turned )} deg about the knee line (${o.rom} deg ROM)` ],
					[ val === 0 ? near( st.lift, 0, 1e-9 ) : st.lift > 0.6 * o.maxLift * val && st.lift < o.maxLift, `stack lift ${f4( st.lift )} m, solved from the cable on the cam` ],
					[ near( rise, st.lift - cx.lift0, 1e-6 ), `lifted plates moved ${f4( rise )} m = change in cable travel` ],
				];

			},
			selectedPlate: ( val, prev, cx ) => {

				const y = ud().stack.pin.getWorldPosition( new THREE_V() ).y;
				return [
					[ ud().selectedPlate === val && ud().load.value === o.load( val ), `pin in plate ${val}: ${ud().load.value} ${ud().load.units} (expected ${o.load( val )})` ],
					[ prev === undefined || near( cx.pinY - y, ( val - prev ) * 0.0254, 1e-6 ), `pin moved ${f4( y - cx.pinY )} m (1 in per plate)` ],
					[ near( ud().lift, cx.lift0, 1e-9 ), `stack lift unchanged by the pin (${f4( ud().lift )})` ],
				];

			},
			startPosition: ( val ) => {

				const st = ud().state, turned = 2 * Math.acos( Math.min( 1, Math.abs( ud().parts.arm.quaternion.w ) ) ) / D2R;
				return [ [ st.startPosition === val && near( turned, ( val - 1 ) * o.step, 1e-4 ) && near( st.lift, 0, 1e-9 ), `start ${val}: arm pinned ${f3( turned )} deg further on, stack at rest` ] ];

			},
			[ o.crank.key ]: ( val, prev, cx ) => {

				if ( o.crank.linked ) { // the crank follows a link that slides along the arm: both pins must meet

					const P = ud().parts, at = ( g, p ) => p.clone().applyQuaternion( g.quaternion ).add( g.position ), gap = at( P.link, ud().linkPins.link ).distanceTo( at( P.roller, ud().linkPins.crank ) );
					const slid = P.link.position.distanceTo( ud().linkPins.rest );
					return [ [ ud().state[ o.crank.key ] === val && gap < 1e-6 && near( slid, Math.abs( val - o.crank.built ) * o.crank.step, 1e-6 ) && near( ud().lift, cx.lift0, 1e-9 ), `roller link in hole ${val}: slid ${f4( slid )} m, link and crank pins meet (gap ${f4( gap )} m), stack stays` ] ];

				}

				const q = ud().parts.roller.quaternion, d = 2 * Math.acos( Math.min( 1, Math.abs( q.w ) ) ) / D2R;
				return [ [ ud().state[ o.crank.key ] === val && near( d, Math.abs( val - o.crank.built ) * o.crank.step, 1e-4 ) && near( ud().lift, cx.lift0, 1e-9 ), `roller crank in hole ${val}: ${f3( d )} deg from hole ${o.crank.built}, stack stays` ] ];

			},
			...Object.fromEntries( Object.entries( o.pads ).map( ( [ k, p ] ) => [ k, ( val, prev, cx ) => {

				if ( p.turn ) {

					const a = 2 * Math.acos( Math.min( 1, Math.abs( ud().parts[ p.part ].quaternion.w ) ) ) / D2R;
					return [ [ ud().state[ k ] === val && near( a, ( val - 1 ) * p.turn, 1e-4 ), `${k} ${val}: turned ${f3( a )} deg about its pivot tube (${p.turn} deg per hole)` ] ];

				}

				const d = ud().parts[ p.part ].position.clone().sub( cx[ k ] ).length();
				return [ [ ud().state[ k ] === val && ( prev === undefined || near( d, Math.abs( val - prev ) * p.pitch, 1e-6 ) ), `${k} ${val}: moved ${f4( d )} m along its slide (${f4( p.pitch )} m per position)` ] ];

			} ] ) ),
			addOn: ( val, prev, cx ) => [ [ ud().state.addOn === val && near( ud().load.value - cx.load0, 5 * ( val - cx.addOn0 ), 1e-9 ), `${val} add-on weight(s) on the stack: ${ud().load.value} ${ud().load.units}` ] ],
			units: ( val ) => [ [ ud().options.units === val && ud().load.units === val, `units ${val} rebuilt (plate numbers, load ${ud().load.value} ${val})` ] ],
			shroud: ( val ) => [ [ ud().options.shroud === val && !! v.asset.getObjectByName( 'stack shroud' ) === val, `rear shroud ${val ? 'fitted' : 'removed'}` ] ],
		},
		ctx: () => {

			v.pivot.updateMatrixWorld( true );
			return {
				lift0: ud().lift, liftY: ud().stack.lifted.getWorldPosition( new THREE_V() ).y, pinY: ud().stack.pin.getWorldPosition( new THREE_V() ).y, load0: ud().load.value, addOn0: ud().state.addOn,
				...Object.fromEntries( Object.entries( o.pads ).map( ( [ k, p ] ) => [ k, ud().parts[ p.part ].position.clone() ] ) ),
			};

		},
		keep: [ o.control, 'selectedPlate' ],
	} );
	S[ 'leg-extension' ] = legMachine( {
		control: 'extension', arm: 'extension arm', roller: 'shin roller', rom: 106, step: 10, maxLift: 0.45, crank: { key: 'anklePad', step: 10, built: 3 },
		pads: { backPad: { part: 'back', name: 'back pad', pitch: 0.038 } }, load: ( n ) => 10 + 15 * ( n - 1 ),
	} );

	// seated-leg-curl: as above, roller crank set by a sliding link, thigh pad turning on its pivot tube
	S[ 'seated-leg-curl' ] = legMachine( {
		control: 'curl', arm: 'curl arm', roller: '(ankle roller|ankle pad link)', rom: 110, step: 11, maxLift: 0.45, crank: { key: 'anklePad', linked: true, step: 0.0152, built: 1 },
		pads: { thighPad: { part: 'thigh', name: 'thigh pad', turn: 4.2 }, backPad: { part: 'back', name: 'back pad', pitch: 0.0226 } }, load: ( n ) => 10 + 15 * ( n - 1 ), shroudScrews: [ /^machine>frame \((cap|zinc)\)$/ ], // the shroud's clips and screws are merged into these two meshes
	} );

	// lying-leg-curl: as above without pad adjustments, crank drawn with the link in position 5
	S[ 'lying-leg-curl' ] = legMachine( {
		control: 'curl', arm: 'curl arm', roller: '(ankle roller|ankle pad link)', rom: 110, step: 11, maxLift: 0.45, crank: { key: 'anklePad', linked: true, step: 0.0152, built: 5 },
		pads: {}, load: ( n ) => ( n <= 5 ? 10 * n : 50 + 15 * ( n - 5 ) ), shroudScrews: [ /^machine>frame \((cap|zinc)\)$/ ],
	} );

	// Selectorized machines with one stroke control over the shared weight stack, adjusters that move one body.
	// o: { control, rom (deg), arms() -> [ groups that turn by rom * u ], movers (regexp), maxLift, load( n ) in lb,
	//      adjust { key: { allow: [ regexp ], test( val, prev, cx ) -> [ [ ok, text ] ] } }, rebuilt (regexp of meshes a rebuild may touch) }
	const stackMachine = ( o ) => {

		const turned = ( g ) => 2 * Math.acos( Math.min( 1, Math.abs( g.quaternion.w ) ) ) / D2R;
		return {
			order: [ o.control, 'selectedPlate', ...Object.keys( o.adjust ), 'addOn', 'units', 'shroud' ],
			allow: {
				[ o.control ]: [ o.movers ], selectedPlate: [ /^machine>weight stack/ ], addOn: [ /^machine>weight stack/ ], units: [ /^machine>weight stack/ ], shroud: [ /^machine>stack shroud/ ],
				...Object.fromEntries( Object.entries( o.adjust ).map( ( [ k, a ] ) => [ k, a.allow ] ) ),
			},
			pre: { selectedPlate: () => drive( o.control, 0.5 ), ...Object.fromEntries( Object.keys( o.adjust ).map( ( k ) => [ k, () => drive( o.control, 0 ) ] ) ) },
			expect: {
				[ o.control ]: ( val, prev, cx ) => {

					const st = ud().state, rise = ud().stack.lifted.getWorldPosition( new THREE_V() ).y - cx.liftY;
					return [
						[ near( st[ o.control ], val, 1e-9 ) && o.arms().every( ( g ) => near( turned( g ), o.angle ? o.angle( val ) : o.rom * val, 1e-4 ) ), `${o.control} ${val}: arm turned ${o.arms().map( ( g ) => f3( turned( g ) ) ).join( ' / ' )} deg about its shaft` ],
						[ val === 0 ? near( st.lift, 0, 1e-9 ) : st.lift > 0.5 * o.maxLift * val && st.lift < o.maxLift, `stack lift ${f4( st.lift )} m, solved from the cable` ],
						[ near( rise, st.lift - cx.lift0, 1e-6 ), `lifted plates moved ${f4( rise )} m = change in cable travel` ],
					];

				},
				selectedPlate: ( val, prev, cx ) => {

					const y = ud().stack.pin.getWorldPosition( new THREE_V() ).y;
					return [
						[ ud().selectedPlate === val && ud().load.value === o.load( val ), `pin in plate ${val}: ${ud().load.value} ${ud().load.units} (expected ${o.load( val )})` ],
						[ prev === undefined || near( cx.pinY - y, ( val - prev ) * 0.0254, 1e-6 ), `pin moved ${f4( y - cx.pinY )} m (1 in per plate)` ],
						[ near( ud().lift, cx.lift0, 1e-9 ), `stack lift unchanged by the pin (${f4( ud().lift )})` ],
					];

				},
				...Object.fromEntries( Object.entries( o.adjust ).map( ( [ k, a ] ) => [ k, a.test ] ) ),
				addOn: ( val, prev, cx ) => [ [ ud().state.addOn === val && near( ud().load.value - cx.load0, 5 * ( val - cx.addOn0 ), 1e-9 ), `${val} add-on weight(s) on the stack: ${ud().load.value} ${ud().load.units}` ] ],
				units: ( val ) => [ [ ud().options.units === val && ud().load.units === val, `units ${val} rebuilt (plate numbers, load ${ud().load.value} ${val})` ] ],
				shroud: ( val ) => [ [ ud().options.shroud === val && !! v.asset.getObjectByName( 'stack shroud' ) === val, `rear shroud ${val ? 'fitted' : 'removed'}` ] ],
			},
			ctx: () => {

				v.pivot.updateMatrixWorld( true );
				return {
					lift0: ud().lift, liftY: ud().stack.lifted.getWorldPosition( new THREE_V() ).y, pinY: ud().stack.pin.getWorldPosition( new THREE_V() ).y, load0: ud().load.value, addOn0: ud().state.addOn,
					pos: Object.fromEntries( Object.entries( ud().parts ).filter( ( [ , g ] ) => g?.position ).map( ( [ k, g ] ) => [ k, g.position.clone() ] ) ),
				};

			},
			keep: [ o.control, 'selectedPlate' ],
		};

	};
	const slid = ( key, part, pitch, text ) => ( val, prev, cx ) => {

		const d = ud().parts[ part ].position.distanceTo( cx.pos[ part ] );
		return [ [ ud().state[ key ] === val && ( prev === undefined || near( d, Math.abs( val - prev ) * pitch, 1e-6 ) ) && near( ud().lift, cx.lift0, 1e-9 ), `${key} ${val}: ${text} moved ${f4( d )} m (${f4( pitch )} m per position), stack stays` ] ];

	};
	// ab-crunch (selectorized): main arm with an off-centre cam, pad carriage on its second pivot steered by a fixed C
	// slot (51 deg of arm = 82.5 deg of pads), shared weight stack, no adjustments
	S[ 'ab-crunch' ] = {
		order: [ 'crunch', 'selectedPlate', 'addOn', 'units', 'shroud' ],
		allow: {
			crunch: [ /^machine>(main arm|pad carriage|weight stack|cable)$/ ],
			selectedPlate: [ /^machine>weight stack$/ ],
			addOn: [ /^machine>weight stack$/ ],
			units: [ /^machine>weight stack( \((gone|new)\))?$/ ],
			shroud: [ /^machine>stack shroud/ ],
		},
		pre: { selectedPlate: () => drive( 'crunch', 0.5 ) },
		expect: {
			crunch: ( val, prev, cx ) => {

				const st = ud().state, turn = ( g ) => 2 * Math.acos( Math.min( 1, Math.abs( g.quaternion.w ) ) ) / D2R, P = ud().pivots, c = ud().parts.carriage;
				const rise = ud().stack.lifted.getWorldPosition( new THREE_V() ).y - cx.liftY;
				const roller = P.follower.clone().sub( P.second ).applyQuaternion( c.quaternion ).add( c.position );
				return [
					[ near( st.crunch, val, 1e-9 ) && near( st.angle, 51 * val, 1e-6 ) && near( turn( ud().parts.arm ), st.angle, 1e-4 ), `crunch ${val}: arm turned ${f3( st.angle )} deg about the main shaft (51 deg ROM)` ],
					[ near( turn( c ), st.padAngle, 1e-4 ) && near( roller.distanceTo( P.slot ), P.slotRadius, 1e-6 ), `pads turned ${f3( st.padAngle )} deg, roller on the slot's centre line` ],
					[ val === 0 ? near( st.lift, 0, 1e-9 ) : st.lift > 0.18 * val && st.lift < 0.23, `stack lift ${f4( st.lift )} m, solved from the cable on the cam` ],
					[ near( rise, st.lift - cx.lift0, 1e-6 ), `lifted plates moved ${f4( rise )} m = change in cable travel` ],
				];

			},
			selectedPlate: ( val, prev, cx ) => {

				const y = ud().stack.pin.getWorldPosition( new THREE_V() ).y, want = val <= 5 ? 10 * val : 50 + 15 * ( val - 5 );
				return [
					[ ud().selectedPlate === val && ud().load.value === want, `pin in plate ${val}: ${ud().load.value} ${ud().load.units} (expected ${want})` ],
					[ prev === undefined || near( cx.pinY - y, ( val - prev ) * 0.0254, 1e-6 ), `pin moved ${f4( y - cx.pinY )} m (1 in per plate)` ],
					[ near( ud().lift, cx.lift0, 1e-9 ), `stack lift unchanged by the pin (${f4( ud().lift )})` ],
				];

			},
			addOn: ( val, prev, cx ) => [ [ ud().state.addOn === val && near( ud().load.value - cx.load0, 5 * ( val - cx.addOn0 ), 1e-9 ), `${val} add-on weight(s) on the stack: ${ud().load.value} ${ud().load.units}` ] ],
			units: ( val ) => [ [ ud().options.units === val && ud().load.units === val, `units ${val} rebuilt (plate numbers, load ${ud().load.value} ${val})` ] ],
			shroud: ( val ) => [ [ ud().options.shroud === val && !! v.asset.getObjectByName( 'stack shroud' ) === val, `rear shroud ${val ? 'fitted' : 'removed'}` ] ],
		},
		ctx: () => {

			v.pivot.updateMatrixWorld( true );
			return { lift0: ud().lift, liftY: ud().stack.lifted.getWorldPosition( new THREE_V() ).y, pinY: ud().stack.pin.getWorldPosition( new THREE_V() ).y, load0: ud().load.value, addOn0: ud().state.addOn };

		},
		keep: [ 'crunch', 'selectedPlate' ],
	};

	// iso-shoulder-press (IS2): two independent top-pivot lever arms (_shared/lever-arm.js), seat on a
	// sleeve sliding along a leaning post (pop-pin, 1 in pitch), plate load on the arm horns, plates on
	// the 8 storage horns
	{

		const ROM = 50;
		const armChecks = ( side, val ) => {

			const st = ud().state[ side ], g = ud().anchors[ `arm-${side}` ];
			g.updateMatrix();
			const q = g.quaternion, turned = 2 * Math.acos( Math.min( 1, Math.abs( q.w ) ) ) / D2R;
			const h = ud().anchors.plateHorns.find( ( x ) => x.parent === `arm-${side}` );
			const follow = h.local.start.clone().applyMatrix4( g.matrix ).distanceTo( h.start ) + h.local.end.clone().applyMatrix4( g.matrix ).distanceTo( h.end );
			const contact = val <= 0 ? 'start' : val >= 1 ? 'stop' : null;
			return [
				[ near( st.u, val, 1e-9 ) && near( st.angle, ROM * val, 1e-6 ), `${side} arm u ${f4( st.u )}, ${f3( st.angle )} deg (${ROM} deg ROM)` ],
				[ near( turned, st.angle, 1e-4 ), `${side} arm group turned ${f3( turned )} deg about its pivot` ],
				[ st.contact === contact, `${side} arm contact ${st.contact} (expected ${contact})` ],
				[ follow < 1e-6, `${side} plate horn anchor follows the arm (${( follow * 1000 ).toFixed( 6 )} mm)` ],
			];

		};

		S[ 'iso-shoulder-press' ] = {
			order: [ 'armsBoth', 'armLeft', 'armRight', 'seatHeight', 'load', 'storage' ],
			allow: {
				armsBoth: [ /^arm-(left|right)$/ ],
				armLeft: [ /^arm-left$/ ],
				armRight: [ /^arm-right$/ ],
				seatHeight: [ /^seat$/ ],
				load: [ /^arm-(left|right)$/ ],
				storage: [ /^plate-mount storage-(left|right)-[1-4]$/ ],
			},
			expect: {
				armsBoth: ( val ) => [ ...armChecks( 'left', val ), ...armChecks( 'right', val ) ],
				armLeft: ( val, prev, cx ) => [ ...armChecks( 'left', val ), [ near( ud().state.right.u, cx.r0, 1e-12 ), `right arm untouched (u ${f4( ud().state.right.u )})` ] ],
				armRight: ( val, prev, cx ) => [ ...armChecks( 'right', val ), [ near( ud().state.left.u, cx.l0, 1e-12 ), `left arm untouched (u ${f4( ud().state.left.u )})` ] ],
				seatHeight: ( val, prev, cx ) => {

					const st = ud().state, d = wpos( 'seat' ).sub( cx.seat0 );
					const want = prev === undefined ? 0 : Math.abs( val - prev ) * IN;
					return [ [ st.seatHeight === val && near( ud().parts.seat.position.length(), val * IN, 1e-9 ), `seat hole ${val}: top ${f3( st.seatTop )} m` ], [ near( d.length(), want, 1e-6 ) && ( prev === undefined || val === prev || Math.sign( d.y ) === Math.sign( val - prev ) ), `seat moved ${f4( d.length() )} m along its leaning post (1 in pitch)` ] ];

				},
				load: ( val ) => {

					const L = ud().loaded ?? [];
					const lb = L.map( ( r ) => r.total?.lb ?? 0 );
					return [ [ val === 0 ? L.length === 0 || lb.every( ( x ) => x === 0 ) : L.length === 2 && lb.every( ( x ) => x === 45 * val ) && L.every( ( r ) => ! r.rejected?.length ), `load ${val}: ${lb.join( ' + ' ) || 0} lb on the arm horns (${45 * val} lb each)` ] ];

				},
				storage: ( val ) => {

					const L = ud().storageLoaded ?? [];
					return [ [ val ? L.length === 8 && L.every( ( r ) => r.total?.count > 0 && ! r.rejected?.length ) : L.length === 0, `storage ${val}: ${L.length} storage horns loaded (${L.reduce( ( a, r ) => a + ( r.total?.lb ?? 0 ), 0 )} lb)` ] ];

				},
			},
			ctx: () => ( { l0: ud().state.left.u, r0: ud().state.right.u, seat0: wpos( 'seat' ) } ),
		};

	}

	// ground-base-jammer: two independent overhead-pivot press arms (_shared/lever-arm.js) on axes
	// yawed 25 deg, 50 deg ROM, rubber rest block at the bottom and NO stop at the top (contact null),
	// plate load on the arm horns, plates on the 6 storage horns
	{

		const ROM = 50;
		const armChecks = ( side, val ) => {

			const st = ud().state[ side ], g = ud().anchors[ `arm-${side}` ];
			g.updateMatrix();
			const q = g.quaternion, turned = 2 * Math.acos( Math.min( 1, Math.abs( q.w ) ) ) / D2R;
			const h = ud().anchors.plateHorns.find( ( x ) => x.parent === `arm-${side}` );
			const follow = h.local.start.clone().applyMatrix4( g.matrix ).distanceTo( h.start ) + h.local.end.clone().applyMatrix4( g.matrix ).distanceTo( h.end );
			const contact = val <= 0 ? 'rest' : null;
			return [
				[ near( st.u, val, 1e-9 ) && near( st.angle, ROM * val, 1e-6 ), `${side} arm u ${f4( st.u )}, ${f3( st.angle )} deg (${ROM} deg ROM)` ],
				[ near( turned, st.angle, 1e-4 ), `${side} arm group turned ${f3( turned )} deg about its pivot` ],
				[ st.contact === contact, `${side} arm contact ${st.contact} (expected ${contact})` ],
				[ follow < 1e-6, `${side} plate horn anchor follows the arm (${( follow * 1000 ).toFixed( 6 )} mm)` ],
			];

		};

		S[ 'ground-base-jammer' ] = {
			order: [ 'armsBoth', 'armLeft', 'armRight', 'load', 'storage' ],
			allow: {
				armsBoth: [ /^arm-(left|right)$/ ],
				armLeft: [ /^arm-left$/ ],
				armRight: [ /^arm-right$/ ],
				load: [ /^arm-(left|right)$/ ],
				storage: [ /^plate-mount storage-(left|right)-(low|mid|front)$/ ],
			},
			expect: {
				armsBoth: ( val ) => [ ...armChecks( 'left', val ), ...armChecks( 'right', val ) ],
				armLeft: ( val, prev, cx ) => [ ...armChecks( 'left', val ), [ near( ud().state.right.u, cx.r0, 1e-12 ), `right arm untouched (u ${f4( ud().state.right.u )})` ] ],
				armRight: ( val, prev, cx ) => [ ...armChecks( 'right', val ), [ near( ud().state.left.u, cx.l0, 1e-12 ), `left arm untouched (u ${f4( ud().state.left.u )})` ] ],
				load: ( val ) => {

					const L = ud().loaded ?? [];
					const lb = L.map( ( r ) => r.total?.lb ?? 0 );
					return [ [ val === 0 ? L.length === 0 || lb.every( ( x ) => x === 0 ) : L.length === 2 && lb.every( ( x ) => x === 45 * val ) && L.every( ( r ) => ! r.rejected?.length ), `load ${val}: ${lb.join( ' + ' ) || 0} lb on the arm horns (${45 * val} lb each)` ] ];

				},
				storage: ( val ) => {

					const L = ud().storageLoaded ?? [];
					return [ [ val ? L.length === 6 && L.every( ( r ) => r.total?.count > 0 && ! r.rejected?.length ) : L.length === 0, `storage ${val}: ${L.length} storage horns loaded (${L.reduce( ( a, r ) => a + ( r.total?.lb ?? 0 ), 0 )} lb)` ] ];

				},
			},
			ctx: () => ( { l0: ud().state.left.u, r0: ud().state.right.u } ),
		};

	}

	// iso-high-row (HR2): two independent overhead-pivot lever arms (_shared/lever-arm.js), 68 deg ROM,
	// seat on a sleeve over the rear upright (pop-pin, 1 in pitch), thigh rollers on a collar on the
	// front post (pin, 1 in pitch), plate load on the arm horns, plates on the 4 storage horns
	{

		const ROM = 68;
		const armChecks = ( side, val ) => {

			const st = ud().state[ side ], g = ud().anchors[ `arm-${side}` ];
			g.updateMatrix();
			const q = g.quaternion, turned = 2 * Math.acos( Math.min( 1, Math.abs( q.w ) ) ) / D2R;
			const h = ud().anchors.plateHorns.find( ( x ) => x.parent === `arm-${side}` );
			const follow = h.local.start.clone().applyMatrix4( g.matrix ).distanceTo( h.start ) + h.local.end.clone().applyMatrix4( g.matrix ).distanceTo( h.end );
			const contact = val <= 0 ? 'start' : val >= 1 ? 'stop' : null;
			return [
				[ near( st.u, val, 1e-9 ) && near( st.angle, ROM * val, 1e-6 ), `${side} arm u ${f4( st.u )}, ${f3( st.angle )} deg (${ROM} deg ROM)` ],
				[ near( turned, st.angle, 1e-4 ), `${side} arm group turned ${f3( turned )} deg about its pivot` ],
				[ st.contact === contact, `${side} arm contact ${st.contact} (expected ${contact})` ],
				[ follow < 1e-6, `${side} plate horn anchor follows the arm (${( follow * 1000 ).toFixed( 6 )} mm)` ],
			];

		};

		S[ 'iso-high-row' ] = {
			order: [ 'armsBoth', 'armLeft', 'armRight', 'seatHeight', 'thighPad', 'load', 'storage' ],
			allow: {
				armsBoth: [ /^arm-(left|right)$/ ],
				armLeft: [ /^arm-left$/ ],
				armRight: [ /^arm-right$/ ],
				seatHeight: [ /^seat$/ ],
				thighPad: [ /^thigh-pad$/ ],
				load: [ /^arm-(left|right)$/ ],
				storage: [ /^plate-mount storage-(left|right)-[1-2]$/ ],
			},
			expect: {
				armsBoth: ( val ) => [ ...armChecks( 'left', val ), ...armChecks( 'right', val ) ],
				armLeft: ( val, prev, cx ) => [ ...armChecks( 'left', val ), [ near( ud().state.right.u, cx.r0, 1e-12 ), `right arm untouched (u ${f4( ud().state.right.u )})` ] ],
				armRight: ( val, prev, cx ) => [ ...armChecks( 'right', val ), [ near( ud().state.left.u, cx.l0, 1e-12 ), `left arm untouched (u ${f4( ud().state.left.u )})` ] ],
				seatHeight: ( val, prev, cx ) => {

					const st = ud().state, d = wpos( 'seat' ).sub( cx.seat0 );
					const want = prev === undefined ? 0 : Math.abs( val - prev ) * IN;
					return [ [ st.seatHeight === val && near( ud().parts.seat.position.length(), val * IN, 1e-9 ), `seat hole ${val}: top ${f3( st.seatTop )} m` ], [ near( d.length(), want, 1e-6 ) && ( prev === undefined || val === prev || Math.sign( d.y ) === Math.sign( val - prev ) ), `seat moved ${f4( d.length() )} m up its post (1 in pitch)` ] ];

				},
				thighPad: ( val, prev, cx ) => {

					const st = ud().state, d = wpos( 'thigh-pad' ).sub( cx.thigh0 );
					const want = prev === undefined ? 0 : Math.abs( val - prev ) * IN;
					return [ [ st.thighPad === val && near( ud().parts.thigh.position.length(), val * IN, 1e-9 ), `thigh rollers hole ${val}: axis ${f3( st.rollerY )} m` ], [ near( d.length(), want, 1e-6 ) && ( prev === undefined || val === prev || Math.sign( d.y ) === Math.sign( val - prev ) ), `thigh rollers moved ${f4( d.length() )} m along the front post (1 in pitch)` ] ];

				},
				load: ( val ) => {

					const L = ud().loaded ?? [];
					const lb = L.map( ( r ) => r.total?.lb ?? 0 );
					return [ [ val === 0 ? L.length === 0 || lb.every( ( x ) => x === 0 ) : L.length === 2 && lb.every( ( x ) => x === 45 * val ) && L.every( ( r ) => ! r.rejected?.length ), `load ${val}: ${lb.join( ' + ' ) || 0} lb on the arm horns (${45 * val} lb each)` ] ];

				},
				storage: ( val ) => {

					const L = ud().storageLoaded ?? [];
					return [ [ val ? L.length === 4 && L.every( ( r ) => r.total?.count > 0 && ! r.rejected?.length ) : L.length === 0, `storage ${val}: ${L.length} storage horns loaded (${L.reduce( ( a, r ) => a + ( r.total?.lb ?? 0 ), 0 )} lb)` ] ];

				},
			},
			ctx: () => ( { l0: ud().state.left.u, r0: ud().state.right.u, seat0: wpos( 'seat' ), thigh0: wpos( 'thigh-pad' ) } ),
		};

	}

	// iso-front-pulldown (FP2): two independent rear-A-frame pivot lever arms (_shared/lever-arm.js),
	// 80 deg ROM, seat on a carriage sliding up the hoop rear leg (pop-pin, 1 in pitch), thigh hold
	// swinging about X on the hoop front leg (pop-pin, 4 deg steps), plate load on the arm horns,
	// plates on the 6 storage horns
	{

		const ROM = 80;
		const armChecks = ( side, val ) => {

			const st = ud().state[ side ], g = ud().anchors[ `arm-${side}` ];
			g.updateMatrix();
			const q = g.quaternion, turned = 2 * Math.acos( Math.min( 1, Math.abs( q.w ) ) ) / D2R;
			const h = ud().anchors.plateHorns.find( ( x ) => x.parent === `arm-${side}` );
			const follow = h.local.start.clone().applyMatrix4( g.matrix ).distanceTo( h.start ) + h.local.end.clone().applyMatrix4( g.matrix ).distanceTo( h.end );
			const contact = val <= 0 ? 'start' : val >= 1 ? 'stop' : null;
			return [
				[ near( st.u, val, 1e-9 ) && near( st.angle, ROM * val, 1e-6 ), `${side} arm u ${f4( st.u )}, ${f3( st.angle )} deg (${ROM} deg ROM)` ],
				[ near( turned, st.angle, 1e-4 ), `${side} arm group turned ${f3( turned )} deg about its pivot` ],
				[ st.contact === contact, `${side} arm contact ${st.contact} (expected ${contact})` ],
				[ follow < 1e-6, `${side} plate horn anchor follows the arm (${( follow * 1000 ).toFixed( 6 )} mm)` ],
			];

		};

		S[ 'iso-front-pulldown' ] = {
			order: [ 'armsBoth', 'armLeft', 'armRight', 'seatHeight', 'thighPad', 'load', 'storage' ],
			allow: {
				armsBoth: [ /^arm-(left|right)$/ ],
				armLeft: [ /^arm-left$/ ],
				armRight: [ /^arm-right$/ ],
				seatHeight: [ /^seat$/ ],
				thighPad: [ /^thigh-arm$/ ],
				load: [ /^arm-(left|right)$/ ],
				storage: [ /^plate-mount storage-(left|right)-[1-3]$/ ],
			},
			expect: {
				armsBoth: ( val ) => [ ...armChecks( 'left', val ), ...armChecks( 'right', val ) ],
				armLeft: ( val, prev, cx ) => [ ...armChecks( 'left', val ), [ near( ud().state.right.u, cx.r0, 1e-12 ), `right arm untouched (u ${f4( ud().state.right.u )})` ] ],
				armRight: ( val, prev, cx ) => [ ...armChecks( 'right', val ), [ near( ud().state.left.u, cx.l0, 1e-12 ), `left arm untouched (u ${f4( ud().state.left.u )})` ] ],
				seatHeight: ( val, prev, cx ) => {

					const st = ud().state, d = wpos( 'seat' ).sub( cx.seat0 );
					const want = prev === undefined ? 0 : Math.abs( val - prev ) * IN;
					return [ [ st.seatHeight === val && near( ud().parts.seat.position.y, val * IN, 1e-9 ), `seat hole ${val}: top ${f3( st.seatTop )} m` ], [ near( d.length(), want, 1e-6 ) && ( prev === undefined || val === prev || Math.sign( d.y ) === Math.sign( val - prev ) ), `seat moved ${f4( d.length() )} m up the hoop leg (1 in pitch)` ] ];

				},
				thighPad: ( val ) => {

					const st = ud().state, g = ud().parts.thigh;
					const turned = 2 * Math.acos( Math.min( 1, Math.abs( g.quaternion.w ) ) ) / D2R;
					return [ [ st.thighPad === val && near( st.thighAngle, - 4 * val, 1e-9 ) && near( turned, 4 * val, 1e-6 ), `thigh hold hole ${val}: swung ${f3( turned )} deg about its pivot (4 deg steps)` ], [ g.position.distanceTo( ud().thighPivot ) < 1e-9, 'thigh hold stays on its pivot' ] ];

				},
				load: ( val ) => {

					const L = ud().loaded ?? [];
					const lb = L.map( ( r ) => r.total?.lb ?? 0 );
					return [ [ val === 0 ? L.length === 0 || lb.every( ( x ) => x === 0 ) : L.length === 2 && lb.every( ( x ) => x === 45 * val ) && L.every( ( r ) => ! r.rejected?.length ), `load ${val}: ${lb.join( ' + ' ) || 0} lb on the arm horns (${45 * val} lb each)` ] ];

				},
				storage: ( val ) => {

					const L = ud().storageLoaded ?? [];
					return [ [ val ? L.length === 6 && L.every( ( r ) => r.total?.count > 0 && ! r.rejected?.length ) : L.length === 0, `storage ${val}: ${L.length} storage horns loaded (${L.reduce( ( a, r ) => a + ( r.total?.lb ?? 0 ), 0 )} lb)` ] ];

				},
			},
			ctx: () => ( { l0: ud().state.left.u, r0: ud().state.right.u, seat0: wpos( 'seat' ) } ),
		};

	}

	// pendulum-squat (PS2): one rear-tower pivot pendulum arm (_shared/lever-arm.js); swing 0 = top stop
	// (tail box on the catcher), 1 = horn bar resting on the stop-post saddle; the stop post's inner post
	// moves by 2.5 in per hole and sets the rest angle; plate load on the 2 carriage + tail horns, plates
	// on the 4 storage horns
	{

		const swingChecks = ( val ) => {

			const st = ud().state, g = ud().anchors[ 'arm-pendulum' ];
			g.updateMatrix();
			const turned = 2 * Math.acos( Math.min( 1, Math.abs( g.quaternion.w ) ) ) / D2R;
			let follow = 0;
			for ( const h of ud().anchors.plateHorns.filter( ( x ) => x.parent === 'arm-pendulum' ) ) follow += h.local.start.clone().applyMatrix4( g.matrix ).distanceTo( h.start ) + h.local.end.clone().applyMatrix4( g.matrix ).distanceTo( h.end );
			const contact = val >= 1 ? 'stop-post' : val <= 0 ? 'top-stop' : null;
			return [
				[ near( st.swing, val, 1e-9 ) && near( st.u, 1 - val, 1e-9 ), `swing ${f4( st.swing )} (rig u ${f4( st.u )}), horn bar ${f3( st.barAngle )} deg below horizontal` ],
				[ near( turned, Math.abs( st.angle ), 1e-4 ), `arm group turned ${f3( turned )} deg about the pivot (rig angle ${f3( st.angle )})` ],
				[ st.contact === contact, `arm contact ${st.contact} (expected ${contact})` ],
				[ follow < 1e-6, `3 arm plate-horn anchors follow the arm (${( follow * 1000 ).toFixed( 6 )} mm)` ],
			];

		};

		S[ 'pendulum-squat' ] = {
			order: [ 'swing', 'stopHole', 'load', 'storage' ],
			allow: {
				swing: [ /^arm-pendulum$/ ],
				stopHole: [ /^stop-post$/, /^arm-pendulum$/ ],
				load: [ /^arm-pendulum$/ ],
				storage: [ /^plate-mount storage-(left|right)-[12]$/ ],
			},
			expect: {
				swing: ( val ) => swingChecks( val ),
				stopHole: ( val, prev, cx ) => {

					const st = ud().state, D = ud().dims, dy = ud().parts.post.position.y;
					const want = prev === undefined ? 0 : ( val - prev ) * D.holes.pitch;
					const out2 = [ [ st.stopHole === val && near( dy, ( val - 1 ) * D.holes.pitch, 1e-9 ), `stop hole ${val}: inner post up ${f4( dy )} m (2.5 in pitch)` ], [ near( dy - cx.post0, want, 1e-9 ), `inner post moved ${f4( dy - cx.post0 )} m` ] ];
					if ( st.swing >= 1 ) out2.push( [ st.contact === 'stop-post' && near( st.barAngle, D.holes.deg[ val - 1 ], 1e-6 ) && near( st.barY - D.bar.r, st.saddleY, 1e-6 ), `arm rests on the saddle at hole ${val}: bar ${f3( st.barAngle )} deg, bar underside ${f4( st.barY - D.bar.r )} m = saddle ${f4( st.saddleY )} m` ] );
					return out2;

				},
				load: ( val ) => {

					const L = Object.fromEntries( ( ud().loaded ?? [] ).map( ( r ) => [ r.mount, r.total?.lb ?? 0 ] ) );
					const want = { none: {}, working: { 'carriage-left': 90, 'carriage-right': 90, tail: 25 }, max: { 'carriage-left': 270, 'carriage-right': 270, tail: 135 } }[ val ];
					const okL = Object.keys( want ).length === Object.keys( L ).length && Object.entries( want ).every( ( [ k, lb ] ) => L[ k ] === lb ) && ( ud().loaded ?? [] ).every( ( r ) => ! r.rejected?.length );
					return [ [ okL, `load ${val}: ${JSON.stringify( L )}` ] ];

				},
				storage: ( val ) => {

					const L = ud().storageLoaded ?? [];
					return [ [ val ? L.length === 4 && L.every( ( r ) => r.total?.count > 0 && ! r.rejected?.length ) : L.length === 0, `storage ${val}: ${L.length} storage horns loaded (${L.reduce( ( a, r ) => a + ( r.total?.lb ?? 0 ), 0 )} lb)` ] ];

				},
			},
			ctx: () => ( { post0: ud().parts.post.position.y } ),
		};

	}

	// iso-incline-press (II2): two independent top-rear pivot lever arms (_shared/lever-arm.js), 38 deg
	// ROM, seat on a sleeve sliding along the leaning spine (pop-pin, 1 in pitch), plate load on the arm
	// horns, plates on the 6 storage horns
	{

		const ROM = 38;
		const armChecks = ( side, val ) => {

			const st = ud().state[ side ], g = ud().anchors[ `arm-${side}` ];
			g.updateMatrix();
			const q = g.quaternion, turned = 2 * Math.acos( Math.min( 1, Math.abs( q.w ) ) ) / D2R;
			const h = ud().anchors.plateHorns.find( ( x ) => x.parent === `arm-${side}` );
			const follow = h.local.start.clone().applyMatrix4( g.matrix ).distanceTo( h.start ) + h.local.end.clone().applyMatrix4( g.matrix ).distanceTo( h.end );
			const contact = val <= 0 ? 'start' : val >= 1 ? 'stop' : null;
			return [
				[ near( st.u, val, 1e-9 ) && near( st.angle, ROM * val, 1e-6 ), `${side} arm u ${f4( st.u )}, ${f3( st.angle )} deg (${ROM} deg ROM)` ],
				[ near( turned, st.angle, 1e-4 ), `${side} arm group turned ${f3( turned )} deg about its pivot` ],
				[ st.contact === contact, `${side} arm contact ${st.contact} (expected ${contact})` ],
				[ follow < 1e-6, `${side} plate horn anchor follows the arm (${( follow * 1000 ).toFixed( 6 )} mm)` ],
			];

		};

		S[ 'iso-incline-press' ] = {
			order: [ 'armsBoth', 'armLeft', 'armRight', 'seatHeight', 'load', 'storage' ],
			allow: {
				armsBoth: [ /^arm-(left|right)$/ ],
				armLeft: [ /^arm-left$/ ],
				armRight: [ /^arm-right$/ ],
				seatHeight: [ /^seat$/ ],
				load: [ /^arm-(left|right)$/ ],
				storage: [ /^plate-mount storage-(left|right)-[1-3]$/ ],
			},
			expect: {
				armsBoth: ( val ) => [ ...armChecks( 'left', val ), ...armChecks( 'right', val ) ],
				armLeft: ( val, prev, cx ) => [ ...armChecks( 'left', val ), [ near( ud().state.right.u, cx.r0, 1e-12 ), `right arm untouched (u ${f4( ud().state.right.u )})` ] ],
				armRight: ( val, prev, cx ) => [ ...armChecks( 'right', val ), [ near( ud().state.left.u, cx.l0, 1e-12 ), `left arm untouched (u ${f4( ud().state.left.u )})` ] ],
				seatHeight: ( val, prev, cx ) => {

					const st = ud().state, d = wpos( 'seat' ).sub( cx.seat0 );
					const want = prev === undefined ? 0 : Math.abs( val - prev ) * IN;
					return [ [ st.seatHeight === val && near( ud().parts.seat.position.length(), val * IN, 1e-9 ), `seat hole ${val}: top ${f3( st.seatTop )} m` ], [ near( d.length(), want, 1e-6 ) && ( prev === undefined || val === prev || Math.sign( d.y ) === Math.sign( val - prev ) ), `seat moved ${f4( d.length() )} m along the leaning spine (1 in pitch)` ] ];

				},
				load: ( val ) => {

					const L = ud().loaded ?? [];
					const lb = L.map( ( r ) => r.total?.lb ?? 0 );
					return [ [ val === 0 ? L.length === 0 || lb.every( ( x ) => x === 0 ) : L.length === 2 && lb.every( ( x ) => x === 45 * val ) && L.every( ( r ) => ! r.rejected?.length ), `load ${val}: ${lb.join( ' + ' ) || 0} lb on the arm horns (${45 * val} lb each)` ] ];

				},
				storage: ( val ) => {

					const L = ud().storageLoaded ?? [];
					return [ [ val ? L.length === 6 && L.every( ( r ) => r.total?.count > 0 && ! r.rejected?.length ) : L.length === 0, `storage ${val}: ${L.length} storage horns loaded (${L.reduce( ( a, r ) => a + ( r.total?.lb ?? 0 ), 0 )} lb)` ] ];

				},
			},
			ctx: () => ( { l0: ud().state.left.u, r0: ud().state.right.u, seat0: wpos( 'seat' ) } ),
		};

	}

	// iso-decline-press (ID2): two independent head-frame pivot lever arms (_shared/lever-arm.js),
	// 39.9 deg ROM, seat on a sleeve sliding along a leaning post (pop-pin, 1 in pitch), plate load on
	// the arm horns, plates on the 6 storage horns
	{

		const ROM = 39.9;
		const armChecks = ( side, val ) => {

			const st = ud().state[ side ], g = ud().anchors[ `arm-${side}` ];
			g.updateMatrix();
			const q = g.quaternion, turned = 2 * Math.acos( Math.min( 1, Math.abs( q.w ) ) ) / D2R;
			const h = ud().anchors.plateHorns.find( ( x ) => x.parent === `arm-${side}` );
			const follow = h.local.start.clone().applyMatrix4( g.matrix ).distanceTo( h.start ) + h.local.end.clone().applyMatrix4( g.matrix ).distanceTo( h.end );
			const contact = val <= 0 ? 'start' : val >= 1 ? 'stop' : null;
			return [
				[ near( st.u, val, 1e-9 ) && near( st.angle, ROM * val, 1e-6 ), `${side} arm u ${f4( st.u )}, ${f3( st.angle )} deg (${ROM} deg ROM)` ],
				[ near( turned, st.angle, 1e-4 ), `${side} arm group turned ${f3( turned )} deg about its pivot` ],
				[ st.contact === contact, `${side} arm contact ${st.contact} (expected ${contact})` ],
				[ follow < 1e-6, `${side} plate horn anchor follows the arm (${( follow * 1000 ).toFixed( 6 )} mm)` ],
			];

		};

		S[ 'iso-decline-press' ] = {
			order: [ 'armsBoth', 'armLeft', 'armRight', 'seatHeight', 'load', 'storage' ],
			allow: {
				armsBoth: [ /^arm-(left|right)$/ ],
				armLeft: [ /^arm-left$/ ],
				armRight: [ /^arm-right$/ ],
				seatHeight: [ /^seat$/ ],
				load: [ /^arm-(left|right)$/ ],
				storage: [ /^plate-mount storage-(left|right)-[1-3]$/ ],
			},
			expect: {
				armsBoth: ( val ) => [ ...armChecks( 'left', val ), ...armChecks( 'right', val ) ],
				armLeft: ( val, prev, cx ) => [ ...armChecks( 'left', val ), [ near( ud().state.right.u, cx.r0, 1e-12 ), `right arm untouched (u ${f4( ud().state.right.u )})` ] ],
				armRight: ( val, prev, cx ) => [ ...armChecks( 'right', val ), [ near( ud().state.left.u, cx.l0, 1e-12 ), `left arm untouched (u ${f4( ud().state.left.u )})` ] ],
				seatHeight: ( val, prev, cx ) => {

					const st = ud().state, d = wpos( 'seat' ).sub( cx.seat0 );
					const want = prev === undefined ? 0 : Math.abs( val - prev ) * IN;
					return [ [ st.seatHeight === val && near( ud().parts.seat.position.length(), val * IN, 1e-9 ), `seat hole ${val}: top ${f3( st.seatTop )} m` ], [ near( d.length(), want, 1e-6 ) && ( prev === undefined || val === prev || Math.sign( d.y ) === Math.sign( val - prev ) ), `seat moved ${f4( d.length() )} m along its leaning post (1 in pitch)` ] ];

				},
				load: ( val ) => {

					const L = ud().loaded ?? [];
					const lb = L.map( ( r ) => r.total?.lb ?? 0 );
					return [ [ val === 0 ? L.length === 0 || lb.every( ( x ) => x === 0 ) : L.length === 2 && lb.every( ( x ) => x === 45 * val ) && L.every( ( r ) => ! r.rejected?.length ), `load ${val}: ${lb.join( ' + ' ) || 0} lb on the arm horns (${45 * val} lb each)` ] ];

				},
				storage: ( val ) => {

					const L = ud().storageLoaded ?? [];
					return [ [ val ? L.length === 6 && L.every( ( r ) => r.total?.count > 0 && ! r.rejected?.length ) : L.length === 0, `storage ${val}: ${L.length} storage horns loaded (${L.reduce( ( a, r ) => a + ( r.total?.lb ?? 0 ), 0 )} lb)` ] ];

				},
			},
			ctx: () => ( { l0: ud().state.left.u, r0: ud().state.right.u, seat0: wpos( 'seat' ) } ),
		};

	}

	// treadmill (TM2): belt loop (beltPhase, animate loop, rate x speed = belt surface speed), live
	// incline (deck + hood turn about the rear feet, lift follows), speed only scales the loop rate, so
	// its sweep stays at the default (it moves nothing; the rate is checked by Play and the own check)
	S.treadmill = {
		order: [ 'speed', 'beltPhase', 'incline' ],
		values: { speed: [ 6 ] },
		allow: { speed: [], beltPhase: [ /^deck$/ ], incline: [ /^deck$/, /^lift-(tube|rod)$/ ] },
		expect: {
			speed: ( val ) => [ [ near( ud().state.speed, val, 1e-9 ) && near( ud().state.beltSpeed, val * 0.44704, 1e-9 ), `speed ${val} mph: belt ${f4( ud().state.beltSpeed )} m/s` ] ],
			beltPhase: ( val ) => {

				const b = ud().belt, sp = b.splice.position, want = b.frame( val * b.length ).p;
				const rot = ud().parts.rollers[ 0 ].rotation.x, wantRot = - 2 * Math.PI * b.rollerRevs * val;
				return [
					[ near( ud().state.beltPhase, val, 1e-9 ), `beltPhase ${f4( val )}: state ${f4( ud().state.beltPhase )}` ],
					[ sp.distanceTo( want ) < 1e-9, `splice on the loop path at s = ${f4( val * b.length )} m (${( sp.distanceTo( want ) * 1000 ).toFixed( 6 )} mm off)` ],
					[ near( rot, wantRot, 1e-9 ), `rollers turned ${f3( rot / D2R )} deg (${b.rollerRevs} turns per belt revolution)` ],
				];

			},
			incline: ( val ) => {

				const st = ud().state, lf = ud().lift, ang = Math.atan( val / 100 ) / D2R;
				return [
					[ near( st.incline, val, 1e-9 ) && near( st.angle, ang, 1e-9 ) && near( - ud().parts.deck.rotation.x / D2R, ang, 1e-9 ), `incline ${val} %: deck turned ${f3( st.angle )} deg about the rear pivot` ],
					[ lf.overlap > 0.02, `lift ${f4( lf.length )} m, rod / tube overlap ${f4( lf.overlap )} m` ],
					[ val < 15 || st.frontRise > 0.28, `front rise ${f3( st.frontRise )} m` ],
				];

			},
		},
	};

	// rower (RW2): one stroke loop (stroke, animate loop, rate x strokeRate = one loop per stroke) moves
	// the seat, handle, chain, guide sprocket and fan; strokeRate reshapes the drive:recovery ratio (so
	// it moves them at a mid-stroke phase); damper turns only its lever; monitorTilt only the monitor
	S.rower = {
		order: [ 'stroke', 'strokeRate', 'damper', 'monitorTilt' ],
		allow: { stroke: [ /^(seat|handle|chain|chain-roller|flywheel)$/ ], strokeRate: [ /^(seat|handle|chain|chain-roller|flywheel)$/ ], damper: [ /^damper$/ ], monitorTilt: [ /^monitor$/ ] },
		expect: {
			stroke: ( val ) => {

				const st = ud().state, ps = ud().strokePose( val, st.strokeRate ), ch = ud().chain();
				return [
					[ near( st.stroke, val - Math.floor( val ), 1e-9 ) && near( st.seatS, ps.seatS, 1e-9 ), `stroke ${f4( val )} (${st.phase}): seat at s ${f3( st.seatS )} m, handle (${f3( st.handle.s )}, ${f3( st.handle.y )})` ],
					[ ch.straight > 0 && ch.wrapped > 0 && ch.start.distanceTo( ud().parts.handle.position ) < 0.011, `chain ${f3( ch.length )} m, ${ch.links} links, starts on the handle eye` ],
					[ near( ud().parts.flywheel.rotation.x, ( ps.flyTurns % 1 ) * 2 * Math.PI, 1e-9 ), `fan ${f3( ps.flyTurns )} turns into the stroke` ],
				];

			},
			strokeRate: ( val ) => [ [ ud().state.strokeRate === val && near( ud().state.driveFraction, ud().strokePose( 0, val ).D, 1e-12 ), `${val} spm: drive:recovery 1:${f3( ( 1 - ud().state.driveFraction ) / ud().state.driveFraction )}` ] ],
			damper: ( val ) => [ [ near( ud().parts.damper.rotation.x, ( ud().state.damperAngle + 90 ) * D2R, 1e-9 ), `damper ${val}: lever at ${f3( ud().state.damperAngle )} deg` ] ],
			monitorTilt: ( val ) => [ [ near( ud().state.monitorTilt, v.controlValues.monitorTilt, 1e-9 ) && near( ud().parts.monitor.rotation.x, ud().state.monitorTilt * D2R, 1e-9 ), `monitor tilted ${ud().state.monitorTilt} deg` ] ],
		},
	};

	// stair climber (SC2): stairPhase = one step pitch of chain travel (animate loop, rate x stepRate =
	// one loop per step); the 9 instanced steps move (instance matrices) and the two sprockets turn
	// pi per step; stepRate lights the console's level LEDs (drawRange) and scales the loop rate
	S[ 'stair-climber' ] = {
		order: [ 'stepRate', 'stairPhase' ],
		allow: { stepRate: [ /^led-level$/ ], stairPhase: [ /^steps$/, /^sprocket-(top|bottom)$/ ] },
		expect: {
			stepRate: ( val ) => {

				const st = ud().state, n = ud().parts.led.geometry.drawRange.count;
				return [ [ st.stepRate === Math.round( val ) && n === st.level * 36 && st.level >= 1 && st.level <= 20, `${val} steps/min: level ${st.level} of 20 lit (${n / 36} LED segments)` ] ];

			},
			stairPhase: ( val ) => {

				const st = ud().state, k = ud().kin, ph = val - Math.floor( val ), m = ud().parts.stepMeshes[ 0 ].instanceMatrix.array;
				let worst = 0, tilt = 0;
				for ( let i = 0; i < k.n; i ++ ) {

					const want = k.poseOf( i, ph );
					worst = Math.max( worst, Math.hypot( m[ i * 16 + 13 ] - want.y, m[ i * 16 + 14 ] - want.z ) );
					tilt = Math.max( tilt, Math.abs( m[ i * 16 + 5 ] - 1 ), Math.abs( m[ i * 16 + 6 ] ), Math.abs( m[ i * 16 + 9 ] ) );

				}

				return [
					[ near( st.phase, ph, 1e-9 ) && worst < 1e-6, `stairPhase ${f4( val )}: 9 steps on the chain loop (float32 instance matrices, worst ${worst.toExponential( 1 )} m)` ],
					[ tilt < 1e-9, `every step horizontal (max tilt term ${tilt.toExponential( 1 )})` ],
					[ near( ud().parts.sprockets[ 0 ].rotation.x, ph * Math.PI, 1e-9 ), `sprockets turned ${f3( ph * 180 )} deg (pi per step)` ],
				];

			},
		},
	};

	// air bike (AB2): crank = one crank turn (animate loop, rate x cadence = turns per second) turns the
	// crank, pedals and fan (whole turns per crank turn) and swings both arms through their four-bar
	// links; cadence only scales the loop rate (moves nothing, so its sweep stays at the default);
	// seatHeight / seatFore move only the seat post + saddle carriage
	// lockers: the key turns in the first tenth, then the chosen door swings to 90 deg; every other door stays shut
	S[ 'lockers' ] = {
		order: [ 'door', 'open' ],
		allow: { door: [ /^door-[1-6]$/ ], open: [ /^door-1$/ ] },
		pre: { door: () => drive( 'open', 0.6 ), open: () => drive( 'door', '1' ) },
		expect: {
			door: ( val ) => [ [ ud().parts.doors.every( ( d, i ) => near( d.rotation.y, val === 'all' || val === String( i + 1 ) ? Math.PI / 2 * ( 0.5 / 0.9 ) : 0, 1e-9 ) ), `door ${val}: only the chosen door is open` ] ],
			open: ( val ) => [ [ near( ud().parts.doors[ 0 ].rotation.y, Math.PI / 2 * Math.max( 0, ( val - 0.1 ) / 0.9 ), 1e-9 ), `open ${val}: door at ${f3( ud().state.angle )} deg (limit 90)` ] ],
		},
	};

	// cleaning station: the curved rear door on its piano hinge; nothing else moves
	S[ 'cleaning-station' ] = {
		order: [ 'door', 'contents', 'bottle', 'detail' ],
		allow: { door: [ /^door$/ ], contents: [ /^station$/ ], bottle: [ /./ ], detail: [ /./ ] }, // wipes sit inside the station group; without the bottle the footprint, so the centre, moves
		expect: { door: ( val ) => [ [ near( ud().parts.door.rotation.y, 115 * D2R * val, 1e-9 ) && near( ud().state.angle, 115 * val, 1e-9 ), `door ${val}: ${f3( ud().state.angle )} deg (limit 115)` ] ] },
	};

	// truss speaker: cabinet with its fittings turns on the bracket bolts; the cable is recomputed, bracket and clamp stay
	S[ 'speakers' ] = {
		order: [ 'tilt', 'truss', 'detail' ],
		allow: { tilt: [ /^speaker$/, /^cable$/ ], truss: [ /./ ], detail: [ /./ ] },
		expect: { tilt: ( val ) => [ [ near( ud().parts.speaker.rotation.x, val * D2R, 1e-9 ) && near( ud().state.tilt, val, 1e-9 ), `tilt ${val}: ${f3( ud().state.tilt )} deg` ] ] },
	};

	// ceiling fan: spin turns the rotor about the vertical axis (loop phase); rpm is the loop rate only
	S[ 'hvls-fan' ] = {
		order: [ 'spin', 'rpm' ],
		values: { rpm: [ 24 ] },
		allow: { spin: [ /^rotor$/ ], rpm: [] },
		expect: {
			spin: ( val ) => [ [ near( ud().parts.rotor.rotation.y, 2 * Math.PI * ( val - Math.floor( val ) ), 1e-9 ), `spin ${f4( val )}: rotor at ${f3( ud().parts.rotor.rotation.y / D2R )} deg` ] ],
			rpm: ( val ) => [ [ ud().state.rpm === val, `rpm ${val} (rate only, nothing moves)` ] ],
		},
	};

	S[ 'air-bike' ] = {
		order: [ 'crank', 'cadence', 'seatHeight', 'seatFore' ],
		values: { cadence: [ 70 ] },
		allow: { crank: [ /^(fan|crank|pedal-(left|right)|arm-(left|right)|link-(left|right))$/ ], cadence: [], seatHeight: [ /^seat$/ ], seatFore: [ /^seat$/ ] },
		expect: {
			crank: ( val ) => {

				const u = ud(), st = u.state, M = u.mech, ph = val - Math.floor( val );
				u.parts.crank.parent.updateMatrixWorld( true );
				let worst = 0;
				for ( const s of [ 'left', 'right' ] ) {

					const E = u.pins[ s ].ecc.clone().applyMatrix4( u.parts.crank.matrixWorld ), R = u.pins[ s ].rocker.clone().applyMatrix4( u.parts.arms[ s ].matrixWorld );
					worst = Math.max( worst, Math.abs( E.distanceTo( R ) - M.Lc ) );

				}

				return [
					[ near( st.crank, ph, 1e-9 ) && near( u.parts.crank.rotation.x, 2 * Math.PI * ph, 1e-9 ), `crank ${f4( val )}: crank turned ${f3( ph * 360 )} deg` ],
					[ near( u.parts.fan.rotation.x, 2 * Math.PI * ph * M.fanRatio, 1e-9 ), `fan turned ${f3( ph * M.fanRatio )} turns (${M.fanRatio} whole turns per crank turn)` ],
					[ worst < 1e-6, `both four-bar links keep ${f4( M.Lc )} m between their pins (worst ${( worst * 1e6 ).toFixed( 3 )} um)` ],
					[ st.psi.left >= M.psiMin - 1e-6 && st.psi.left <= M.psiMax + 1e-6 && st.psi.right >= M.psiMin - 1e-6 && st.psi.right <= M.psiMax + 1e-6, `arms at ${f3( st.psi.left )} / ${f3( st.psi.right )} deg (swing ${M.psiMin}..${M.psiMax})` ],
				];

			},
			cadence: ( val ) => {

				const u = ud(), out2 = [ [ u.state.cadence === val, `cadence ${val} rpm` ] ];
				for ( const r of [ 30, 110, val ] ) {

					u.setCadence( r );
					out2.push( [ u.state.cadence === r, `setCadence( ${r} ): state ${u.state.cadence} rpm (rate only, nothing moves)` ] );

				}

				return out2;

			},
			seatHeight: ( val ) => [ [ ud().state.seatHeight === val, `seat height hole ${val}: saddle top ${f3( ud().state.saddleTop )} m` ] ],
			seatFore: ( val ) => [ [ ud().state.seatFore === val && near( ud().parts.saddle.position.z, - ( val - 1 ) * 0.025, 1e-9 ), `seat fore/aft stop ${val}: carriage ${f3( - ud().parts.saddle.position.z * 1000 )} mm back` ] ],
		},
	};

	// landmine: yaw turns the swivel (post, yoke, sleeve, bar) about the post; pitch tilts the
	// sleeve + bar about the yoke bolt, clamped to [pitchMin, 90]; the bar's tip stays in the tube,
	// where the two joints put it; barbell / load rebuild (bar variant, plates on the free sleeve)
	{

		const tipErr = () => {

			const U = ud(), st = U.state, bar = U.parts.bar;
			if ( ! bar ) return 0;
			const E = v.asset.position.constructor;
			const tip = new E( bar.userData.barSpec.length / 2, bar.userData.barSpec.axisY, 0 ).applyMatrix4( bar.matrixWorld );
			const p = st.pitch * D2R, y = st.yaw * D2R, d = U.barTip.local.z;
			const loc = new E( Math.sin( y ) * d * Math.cos( p ), U.anchors.landmine.pivot.y + d * Math.sin( p ), Math.cos( y ) * d * Math.cos( p ) ).applyMatrix4( v.asset.matrixWorld );
			return tip.distanceTo( loc );

		};
		S.landmine = {
			order: [ 'yaw', 'pitch', 'barbell', 'load', 'detail' ],
			allow: { yaw: [ /^swivel$/ ], pitch: [ /^swivel$/ ], barbell: [ /^swivel$/ ], load: [ /^swivel$/ ], detail: [ /^swivel$/, /^base-plates$/ ] },
			expect: {
				yaw: ( val ) => {

					const st = ud().state, r = ud().parts.swivel.rotation.y / D2R, w = ( ( ( val + 180 ) % 360 ) + 360 ) % 360 - 180;
					return [ [ near( st.yaw, w, 1e-9 ) && near( r, w, 1e-6 ), `yaw ${val} deg: swivel turned ${f3( r )} deg` ], [ tipErr() < 1e-6, `bar tip in the sleeve where the joints put it (${tipErr().toExponential( 1 )} m)` ] ];

				},
				pitch: ( val ) => {

					const st = ud().state, want = Math.min( st.pitchMax, Math.max( st.pitchMin, val ) ), r = - ud().parts.sleeve.rotation.x / D2R;
					return [ [ near( st.pitch, want, 1e-9 ) && near( r, want, 1e-6 ), `pitch ${val} deg: sleeve at ${f3( r )} deg (limits ${st.pitchMin} .. ${st.pitchMax})` ], [ tipErr() < 1e-6, `bar follows the sleeve (${tipErr().toExponential( 1 )} m)` ] ];

				},
				barbell: ( val ) => {

					const bar = ud().parts.bar;
					return [ [ val === 'none' ? ! bar : bar?.userData.barSpec.variant === val, `barbell ${val}: ${bar ? bar.userData.barSpec.variant + ' in the sleeve' : 'no bar'}` ] ];

				},
				load: ( val ) => {

					const bar = ud().parts.bar;
					let n = 0;
					bar?.traverse( ( o ) => {

						if ( o.isInstancedMesh && o.userData.bumperPart === 'plate' ) n += o.count;

					} );
					return [ [ n === { none: 0, 20: 1, '2x25': 2 }[ val ], `load ${val}: ${n} plate(s) on the free sleeve` ] ];

				},
				detail: ( val ) => [ [ ud().detail === val && tipErr() < 1e-6, `detail ${val}: rebuilt at ${ud().detail}, bar still in the sleeve` ] ],
			},
			keep: [ 'yaw', 'pitch' ],
		};

	}

	const spec = S[ id ];
	if ( ! spec ) return { out: [ [ false, `no spec for ${id}` ] ] };

	// ---- layout: the caption must not sit on the asset picker ---------------------------
	{

		const a = document.getElementById( 'caption' ).getBoundingClientRect(), b = document.getElementById( 'asset' ).getBoundingClientRect();
		const overlap = a.width > 0 && b.width > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
		ok( ! overlap && a.height > 0, `caption "${document.getElementById( 'caption' ).textContent.slice( 0, 40 )}" at top ${a.top.toFixed( 0 )} px clear of the asset picker (top ${b.top.toFixed( 0 )} px)` );

	}

	// ---- generic sweep ---------------------------------------------------------------------------
	const st0 = g.controls();
	ok( st0.controls.length > 0 && ! st0.controls.some( ( c ) => ! row( c.key ) ), `${st0.controls.length} controls in the panel: ${st0.controls.map( ( c ) => `${c.key}${c.live ? '' : ' (rebuild)'}${c.animate ? ` [${c.animate}]` : ''}` ).join( ', ' )}` );
	const missing = spec.order.filter( ( k ) => ! ctl( k ) );
	ok( ! missing.length, `every expected control declared${missing.length ? ` (missing: ${missing.join( ', ' )})` : ''}` );
	const untested = st0.controls.map( ( c ) => c.key ).filter( ( k ) => ! spec.order.includes( k ) );
	ok( ! untested.length, `no untested controls${untested.length ? ` (${untested.join( ', ' )})` : ''}` );
	const table = []; // { key, moves, expected, result }

	const sweepValues = ( c ) => {

		if ( spec.values?.[ c.key ] ) return spec.values[ c.key ];
		if ( c.type === 'bool' ) return [ ! c.default, c.default ];
		if ( c.values ) return [ ...c.values.filter( ( x ) => x !== c.default ), c.default ];
		if ( c.type === 'int' ) {

			const n = c.max - c.min;
			const vals = n <= 24 ? Array.from( { length: n + 1 }, ( _, i ) => c.min + i ) : [ c.min, Math.round( ( c.min + c.max ) / 2 ), c.max ];
			return [ ...vals.filter( ( x ) => x !== c.default ), c.default ];

		}

		// animate "loop" (CONVENTIONS "Controls"): geometry is periodic over min..max, so max == min and is not swept; cover the wrap edge instead
		if ( c.animate === 'loop' ) return [ c.min + ( c.max - c.min ) * 0.999, c.min, c.min + ( c.max - c.min ) * 0.5, c.min + ( c.max - c.min ) * 0.25, c.default ];

		return [ c.max, ( c.min + c.max ) / 2, c.min, c.default ];

	};

	for ( const key of spec.order ) {

		const c = ctl( key );
		if ( ! c ) continue;
		const fails0 = out.filter( ( x ) => ! x[ 0 ] ).length;
		const allow = spec.allow?.[ key ] ?? spec.allowFor?.( key ) ?? [];
		const movedAll = new Set();
		spec.pre?.[ key ]?.();
		let prev = v.controlValues[ key ];
		for ( const val of sweepValues( c ) ) {

			const before = snap();
			const assetBefore = v.asset;
			const others = Object.fromEntries( Object.entries( v.controlValues ).filter( ( [ k ] ) => k !== key ) );
			const cx = spec.ctx?.( key ) ?? {};
			const live0 = c.live ? null : JSON.stringify( ( spec.keep ?? [] ).map( ( k ) => v.controlValues[ k ] ) );
			const pose0 = c.live ? null : liveFingerprint();
			drive( key, val );
			if ( ( id === 'leg-press-45' || id === 'hack-squat' ) && key === 'handles' ) await sleep( 450 ); // the handle swing animates (380 ms)
			const after = snap();
			spec.ctxAfter?.( cx );
			const moved = diff( before, after );
			moved.forEach( ( m ) => movedAll.add( m.replace( / \((gone|new)\)$/, '' ) ) );
			const tag = `${key} = ${JSON.stringify( val )}`;
			const want = coerce( c, val );
			ok( v.controlValues[ key ] === want || ( c.type === 'range' && near( v.controlValues[ key ], want, c.step / 2 + 1e-9 ) ), `${tag}: viewer value ${JSON.stringify( v.controlValues[ key ] )}` );
			ok( panelShows( key ), `${tag}: panel shows it` );
			ok( errHidden() && ! v.error, `${tag}: no build error overlay` );
			const nan = nanIn( after );
			ok( ! nan, `${tag}: no NaN${nan ? ` (${nan})` : ''}` );
			const changed = JSON.stringify( prev ) !== JSON.stringify( v.controlValues[ key ] );
			if ( changed ) ok( moved.length > 0, `${tag}: something moved (${moved.length} groups)` );
			const stray = moved.filter( ( m ) => ! allow.some( ( re ) => re.test( m.replace( / \((gone|new)\)$/, '' ) ) ) );
			ok( ! stray.length, `${tag}: nothing else moved${stray.length ? ` (stray: ${stray.slice( 0, 6 ).join( ', ' )})` : ''}` );
			if ( c.live ) ok( v.asset === assetBefore, `${tag}: live (no rebuild)` );
			else {

				ok( ! changed || v.asset !== assetBefore, `${tag}: rebuilt` );
				const keptAll = Object.entries( others ).every( ( [ k, x ] ) => JSON.stringify( v.controlValues[ k ] ) === JSON.stringify( x ) );
				ok( keptAll && live0 === JSON.stringify( ( spec.keep ?? [] ).map( ( k ) => v.controlValues[ k ] ) ), `${tag}: rebuild kept the other control values` );
				const pose1 = liveFingerprint();
				ok( pose1 === pose0, `${tag}: rebuild kept the live pose${pose1 === pose0 ? '' : ` (${pose0} -> ${pose1})`}` );

			}

			const ex = spec.expect[ key ] ?? spec.expect[ key.replace( /[LR]$/, '' ) ];
			if ( ex ) {

				const args = sideOf( key ) && ! spec.expect[ key ] ? [ val, sideOf( key ), prev, cx ] : [ val, prev, cx ];
				for ( const [ cond, msg ] of ex( ...args ) ) ok( cond, msg );

			}

			prev = v.controlValues[ key ];

		}

		const fails = out.filter( ( x ) => ! x[ 0 ] ).length - fails0;
		table.push( { key, type: c.type + ( c.live ? '' : ' (rebuild)' ), values: sweepValues( c ), moves: [ ...movedAll ].sort(), result: fails ? `fail (${fails})` : 'pass' } );

	}

	// live setters run every frame while dragging / during Play rep: they must be cheap
	for ( const c of v.assetControls.filter( ( x ) => x.live && ( x.type === 'range' || x.type === 'int' ) ) ) {

		const v0 = v.controlValues[ c.key ];
		g.setControl( c.key, c.min );
		const N = 40, t0 = performance.now();
		for ( let i = 0; i < N; i ++ ) g.setControl( c.key, c.min + ( c.max - c.min ) * ( ( i * 0.618 ) % 1 ) );
		const ms = ( performance.now() - t0 ) / N;
		g.setControl( c.key, v0 );
		ok( ms < 5, `${c.key}: live setter ${ms.toFixed( 2 )} ms per call (< 5 ms)` );
		const r = table.find( ( x ) => x.key === c.key );
		if ( r ) r.ms = + ms.toFixed( 2 );

	}

	// pose fingerprint used to check that a rebuild keeps the live state
	function liveFingerprint() {

		const u = v.asset.userData;
		if ( id === 'lat-pulldown' ) return `pull ${f4( u.pull )} lift ${f4( u.lift )} plate ${u.selectedPlate}`;
		if ( id === 'shoulder-press' ) return `press ${f4( u.press )} lift ${f4( u.lift )} plate ${u.selectedPlate} seat ${u.state.seatHeight} add-on ${u.state.addOn}`;
		if ( id === 'biceps-curl' ) return `curl ${f4( u.curl )} lift ${f4( u.lift )} plate ${u.selectedPlate} handle ${u.state.handleAngle} seat ${u.state.seatPosition} add-on ${u.state.addOn}`;
		if ( id === 'triceps-extension' ) return `extension ${f4( u.extension )} lift ${f4( u.lift )} plate ${u.selectedPlate} handle ${u.state.handleAngle} seat ${u.state.seatPosition} add-on ${u.state.addOn}`;
		if ( [ 'leg-extension', 'seated-leg-curl', 'lying-leg-curl' ].includes( id ) ) return JSON.stringify( u.state, ( k, q ) => ( typeof q === 'number' ? + f4( q ) : q ) );
		if ( id === 'ab-crunch' ) return `crunch ${f4( u.crunch )} pads ${f3( u.state.padAngle )} lift ${f4( u.lift )} plate ${u.selectedPlate} add-on ${u.state.addOn}`;
		if ( id === 'cable-crossover' || id === 'functional-trainer' ) return [ 'L', 'R' ].map( ( k ) => `${k}: pull ${f4( u.sides[ k ].state.pull )} lift ${f4( u.sides[ k ].state.lift )} hole ${u.sides[ k ].state.hole} plate ${u.sides[ k ].state.plate}` ).join( ' / ' );
		if ( id === 'cable-column' ) return `pull ${f4( u.state.pull )} lift ${f4( u.state.lift )} hole ${u.state.hole} plate ${u.state.plate}`;
		if ( id === 'adjustable-bench' ) return `back ${u.adjust.backAngle} seat ${u.adjust.seatAngle}`;
		return '';

	}

	function coerce( c, val ) {

		if ( c.type === 'int' ) return Math.round( Math.min( c.max, Math.max( c.min, val ) ) );
		if ( c.type === 'range' ) return Math.min( c.max, Math.max( c.min, val ) );
		return val;

	}

	return { out, table };

}

// Play rep / Cycle and the special scenarios, also in the page
async function pagePlay( { id, fresh } ) {

	const g = window.__gym;
	const v = g.viewer;
	const out = [];
	const ok = ( c, msg ) => out.push( [ !! c, msg ] );
	v.stop();
	v.setTurntable( false );
	const row = ( key ) => document.querySelector( `#controls-list .ctl[data-key="${key}"]` );
	const ud = () => v.asset.userData;
	const measure = {
		'leg-press-45': () => ud().state.u,
		'hack-squat': () => ud().state.u,
		'smith-machine': () => ud().state.u,
		'lat-pulldown': () => ud().lift,
		'shoulder-press': () => ud().lift,
		'biceps-curl': () => ud().lift,
		'triceps-extension': () => ud().lift,
		'ab-crunch': () => ud().lift,
		'leg-extension': () => ud().lift,
		'seated-leg-curl': () => ud().lift,
		'lying-leg-curl': () => ud().lift,
		'functional-trainer': ( key ) => ( key.endsWith( 'R' ) ? ud().sides.R.state : ud().sides.L.state ).lift,
		'cable-column': () => ud().state.lift,
		'cable-crossover': ( key ) => ( key.endsWith( 'R' ) ? ud().sides.R.state : ud().sides.L.state )[ /carriage/.test( key ) ? 'hole' : 'lift' ],
		'adjustable-bench': () => ud().adjust.backAngle,
		'ab-bench': () => ud().state.backAngleDeg,
		'preacher-curl-bench': () => ud().state.seatLift,
		'iso-row': ( key ) => ud().state[ key === 'armRight' ? 'right' : 'left' ].angle,
		'iso-bench-press': ( key ) => ud().state[ key === 'armRight' ? 'right' : 'left' ].angle,
		'iso-shoulder-press': ( key ) => ud().state[ key === 'armRight' ? 'right' : 'left' ].angle,
		'ground-base-jammer': ( key ) => ud().state[ key === 'armRight' ? 'right' : 'left' ].angle,
		'iso-high-row': ( key ) => ud().state[ key === 'armRight' ? 'right' : 'left' ].angle,
		'iso-decline-press': ( key ) => ud().state[ key === 'armRight' ? 'right' : 'left' ].angle,
		'iso-incline-press': ( key ) => ud().state[ key === 'armRight' ? 'right' : 'left' ].angle,
		'iso-front-pulldown': ( key ) => ud().state[ key === 'armRight' ? 'right' : 'left' ].angle,
		'pendulum-squat': () => ud().state.swing,
	}[ id ];
	const results = [];
	for ( const c of v.assetControls.filter( ( x ) => x.animate ) ) {

		const btn = row( c.key )?.querySelector( '.chip.play' );
		if ( ! ok( btn, `${c.key}: "${btn?.textContent}" button in the panel` ) ) continue;
		const handles0 = v.controlValues.handles;
		if ( c.animate === 'loop' && c.rateKey ) { // a rateKey control at 0 would hold the loop still: run it at its max
			const rk = v.assetControls.find( ( x ) => x.key === c.rateKey );
			if ( rk && ! v.controlValues[ c.rateKey ] ) g.setControl( c.rateKey, rk.max );
		}
		btn.click();
		ok( v.anim?.key === c.key && btn.textContent === 'Stop', `${c.key}: ${c.animate === 'rep' ? 'Play rep' : c.animate === 'loop' ? 'Play (loop)' : 'Cycle'} started (button reads "${btn.textContent}")` );
		if ( id === 'leg-press-45' || id === 'hack-squat' ) ok( v.controlValues.handles === 'released' && ud().state.handles === 'released', `Play rep released the handles first (were ${handles0}${fresh ? ', fresh page' : ''})` );
		if ( id === 'smith-machine' ) ok( v.controlValues.barRotation === 'free', 'Play rep freed the bar hooks first' );
		const vals = [], ms = [];
		let bad = 0;
		for ( let i = 0; i < 240; i ++ ) {

			v.renderFrame( 1 / 30 ); // 8 s of animation
			const x = v.controlValues[ c.key ];
			vals.push( x );
			ms.push( measure ? measure( c.key ) : x );
			if ( c.min !== undefined && ( x < c.min - 1e-9 || x > c.max + 1e-9 || ! Number.isFinite( x ) ) ) bad ++;

		}

		const num = ms.filter( Number.isFinite );
		const span = num.length ? Math.max( ...num ) - Math.min( ...num ) : 0;
		const distinct = new Set( vals.map( String ) ).size;
		const isInt = c.type === 'int';
		const okMotion = c.animate === 'rep' ? span > 0 && distinct >= ( isInt ? Math.min( 30, 0.8 * ( c.max - c.min ) ) : 30 ) && ( ! isInt || vals.every( Number.isInteger ) ) : distinct >= ( id === 'ab-bench' ? 2 : 3 ); // the ab bench really has two positions
		ok( okMotion && ! bad, `${c.key}: ${c.animate} moves the machine over 8 s (value ${Math.min( ...vals.filter( Number.isFinite ) ).toFixed( 3 )}..${Math.max( ...vals.filter( Number.isFinite ) ).toFixed( 3 )}, ${distinct} distinct; part measure span ${span.toFixed( 4 )}; out of range ${bad})` );
		results.push( { key: c.key, kind: c.animate, span, distinct } );
		btn.click();
		ok( ! v.anim && btn.textContent !== 'Stop', `${c.key}: Stop stops it` );

	}

	return { out, results };

}

// ------------------------------------------------------------------------------------------------
const { createServer } = await import( 'vite' );
const server = await createServer( { root, configFile: join( root, 'vite.config.js' ), logLevel: 'error', server: { port: 5191, strictPort: false, open: false, hmr: false } } );
await server.listen();
const base = server.resolvedUrls.local[ 0 ].replace( /\/$/, '' );
if ( /:5180$/.test( base ) ) throw new Error( 'refusing to use port 5180 (a dev server is reserved on that port)' );
const browser = await chromium.launch( { headless: true, args: [ '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist' ] } );
let fail = 0;
const report = { created: new Date().toISOString(), assets: {} };
const log = ( c, msg ) => {

	console.log( `  ${c ? 'ok  ' : 'FAIL'} ${msg}` );
	if ( ! c ) fail ++;

};

try {

	const page = await browser.newPage( { viewport: { width: 1280, height: 720 } } );
	let errors = [];
	page.on( 'pageerror', ( e ) => errors.push( String( e ) ) );
	page.on( 'console', ( m ) => {

		if ( m.type() === 'error' || ( m.type() === 'warning' && /NaN/.test( m.text() ) ) ) errors.push( m.text() );

	} );
	const open = async ( id, extra = '' ) => {

		// one retry: a first load can stall while vite (re)optimises dependencies or the GPU is busy
		for ( let attempt = 1; ; attempt ++ ) {

			try {

				await page.goto( `${base}/?asset=${id}&env=studio&turntable=0&view=three-quarter${extra}`, { waitUntil: 'load' } );
				await page.waitForFunction( () => document.documentElement.dataset.ready === '1', null, { timeout: 120000 } );
				return;

			} catch ( e ) {

				if ( attempt >= 2 ) throw e;
				console.log( `  (page not ready, retrying: ${String( e.message ).split( '\n' )[ 0 ]})` );

			}

		}

	};

	const shot = async ( file ) => {

		if ( ! stills ) return;
		const url = await page.evaluate( () => window.__gym.shot( window.__gym.viewer.meta.views?.hero ? 'hero' : 'three-quarter' ) );
		await writeFile( join( outDir, file ), Buffer.from( url.split( ',' )[ 1 ], 'base64' ) );

	};

	for ( const id of ids ) {

		console.log( `\n${id}` );
		const t0 = Date.now();
		errors = [];
		const rep = report.assets[ id ] = { checks: [] };
		const push = ( list ) => {

			for ( const [ c, msg ] of list ) {

				log( c, msg );
				rep.checks.push( [ c, msg ] );

			}

		};

		// 1. fresh page: Play rep / Cycle straight away (out of the box), with a before still
		await open( id );
		await shot( `${id}-before.png` );
		const play = await page.evaluate( pagePlay, { id, fresh: true } );
		push( play.out );
		rep.play = play.results;

		// 2. fresh page: sweep every control through the panel
		await open( id );
		const res = await page.evaluate( pageSuite, { id } );
		push( res.out );
		rep.table = res.table;

		// 3. scenarios
		if ( id === 'cable-crossover' ) {

			// issue (b): the "pull both" pose must survive a rebuild-type control
			await open( id );
			push( await page.evaluate( () => {

				const g = window.__gym, v = g.viewer, o = [];
				const row = ( k ) => document.querySelector( `#controls-list .ctl[data-key="${k}"]` );
				const inp = row( 'pullBoth' ).querySelector( 'input' );
				inp.value = '0.6';
				inp.dispatchEvent( new Event( 'input' ) );
				inp.dispatchEvent( new Event( 'change' ) );
				const lift = v.asset.userData.sides.L.state.lift;
				row( 'cutaway' ).querySelector( 'button.toggle' ).click();
				const s = v.asset.userData.sides;
				o.push( [ s.L.state.pull === 0.6 && s.R.state.pull === 0.6 && Math.abs( s.L.state.lift - lift ) < 1e-9, `pull both 0.6 kept through the cutaway rebuild (L ${s.L.state.pull}, R ${s.R.state.pull})` ] );
				row( 'units' ).querySelector( '.seg button[data-i="1"]' ).click();
				o.push( [ v.asset.userData.sides.L.state.pull === 0.6 && v.asset.userData.sides.R.state.pull === 0.6, 'and through the units rebuild' ] );
				return o;

			} ) );
			await open( id, '&pullBoth=0.4' );
			push( await page.evaluate( () => {

				const s = window.__gym.viewer.asset.userData.sides;
				return [ [ s.L.state.pull === 0.4 && s.R.state.pull === 0.4, `?pullBoth=0.4 in the URL pulls both handles (L ${s.L.state.pull}, R ${s.R.state.pull})` ] ];

			} ) );

		}

		if ( id === 'power-rack' ) {

			// the bar follows the J-cups; the rest picker moves the J-cup control too
			await open( id, '&bar=mens20&rest=jcup-6' );
			push( await page.evaluate( () => {

				const g = window.__gym, v = g.viewer, o = [];
				const row = ( k ) => document.querySelector( `#controls-list .ctl[data-key="${k}"]` );
				const inp = row( 'jcupHole' ).querySelector( 'input' );
				inp.value = '9';
				inp.dispatchEvent( new Event( 'input' ) );
				inp.dispatchEvent( new Event( 'change' ) );
				let f = g.fit();
				o.push( [ v.barRest === 'jcup-9' && f?.pass, `J-cups to slot 9 with the bar on: bar follows to ${v.barRest}, fit ${f?.pass ? 'PASS' : 'FAIL'}` ] );
				const sel = document.getElementById( 'rest' );
				sel.value = 'jcup-4';
				sel.dispatchEvent( new Event( 'change' ) );
				f = g.fit();
				o.push( [ v.controlValues.jcupHole === 4 && v.asset.userData.options.jcupHole === 4 && Number( inp.value ) === 4 && v.barRest === 'jcup-4' && f?.pass, `rest picker jcup-4: J-cup control ${v.controlValues.jcupHole}, slider ${inp.value}, fit ${f?.pass ? 'PASS' : 'FAIL'}` ] );
				sel.value = 'safety';
				sel.dispatchEvent( new Event( 'change' ) );
				const sInp = row( 'safetyHole' ).querySelector( 'input' );
				sInp.value = '12';
				sInp.dispatchEvent( new Event( 'input' ) );
				sInp.dispatchEvent( new Event( 'change' ) );
				f = g.fit();
				o.push( [ v.barRest === 'safety' && f?.pass, `bar on the safeties, safeties to slot 12: bar follows, fit ${f?.pass ? 'PASS' : 'FAIL'}` ] );
				const lay = document.getElementById( 'fitinfo' ).textContent;
				o.push( [ ! /layout FAIL/.test( lay ), `rack layout OK (${lay.split( '\n' )[ 0 ].slice( 0, 90 ) || 'no warnings'})` ] );
				return o;

			} ) );

		}

		// 4. after still: a working pose
		const pose = {
			'leg-press-45': { handles: 'released', sledTravel: 0.85, bottomStop: 1, backPad: 1 },
			'hack-squat': { handles: 'released', sledTravel: 0.85, romStop: 1, footplateAngle: 38 },
			'smith-machine': { barRotation: 'free', barHeight: 0.3, stopPosition: 2, shrouds: false },
			'lat-pulldown': { pull: 0.7, selectedPlate: 6, thighPad: 4, cutaway: true },
			'shoulder-press': { press: 0.7, selectedPlate: 8, seatHeight: 4, addOn: 1 },
			'biceps-curl': { handleAngle: 48, curl: 0.7, selectedPlate: 8, seatPosition: 6, addOn: 1 },
			'triceps-extension': { handleAngle: 36, extension: 0.7, selectedPlate: 8, seatPosition: 4, addOn: 1 },
			'ab-crunch': { crunch: 0.7, selectedPlate: 8, addOn: 1 },
			'leg-extension': { extension: 0.7, selectedPlate: 8, startPosition: 2, anklePad: 4, backPad: 2, addOn: 1 },
			'seated-leg-curl': { curl: 0.7, selectedPlate: 8, startPosition: 2, anklePad: 4, thighPad: 3, backPad: 2, addOn: 1 },
			'lying-leg-curl': { curl: 0.7, selectedPlate: 8, startPosition: 2, anklePad: 2, addOn: 1 },
			'cable-crossover': { pullBoth: 0.6, carriageHeightL: 20, carriageHeightR: 6 },
			'functional-trainer': { pullBoth: 0.6, carriageHeightL: 4, carriageHeightR: 19, pullPitchR: 35 },
			'cable-column': { pull: 0.6, carriageHeight: 3, pullDirection: 25, pullPitch: 35 },
			'adjustable-bench': { backAngle: 75, seatAngle: 15 },
			'ab-bench': { backAngle: 25 },
			'preacher-curl-bench': { seatPosition: 12 },
			'olympic-incline-bench': { seatPosition: 0 },
			'olympic-decline-bench': { legHoldPosition: 3 },
			'power-rack': { jcupHole: 3, safetyHole: 10 },
			'iso-row': { armLeft: 0.3, armRight: 0.9, seatHeight: 3, load: 2 },
			'iso-bench-press': { armLeft: 0.3, armRight: 0.9, seatHeight: 3, load: 2, storage: true },
			'iso-shoulder-press': { armLeft: 0.3, armRight: 0.9, seatHeight: 3, load: 2, storage: true },
			'ground-base-jammer': { armLeft: 0.3, armRight: 0.9, load: 2, storage: true },
			'iso-high-row': { armLeft: 0.3, armRight: 0.9, seatHeight: 3, thighPad: 4, load: 2, storage: true },
			'iso-decline-press': { armLeft: 0.3, armRight: 0.9, seatHeight: 3, load: 2, storage: true },
			'iso-incline-press': { armLeft: 0.3, armRight: 0.9, seatHeight: 3, load: 2, storage: true },
			'iso-front-pulldown': { armLeft: 0.3, armRight: 0.9, seatHeight: 3, thighPad: 2, load: 2, storage: true },
			'pendulum-squat': { swing: 0.4, stopHole: 5, load: 'working', storage: true },
			rower: { stroke: 0.25, damper: 8, monitorTilt: 15 },
			landmine: { yaw: -35, pitch: 42, load: '20' },
		}[ id ];
		if ( stills && pose ) {

			await open( id );
			await page.evaluate( async ( p ) => {

				const v = window.__gym.viewer;
				v.setOptions( p );
				await v.compile();

			}, pose );
			await page.waitForTimeout( 500 ); // handle swing animation
			await shot( `${id}-after.png` );

		}

		push( [ [ ! errors.length, `no console / page errors${errors.length ? `: ${errors.slice( 0, 3 ).join( ' | ' ).slice( 0, 400 )}` : ''}` ] ] );
		rep.seconds = ( Date.now() - t0 ) / 1000;
		console.log( `  (${rep.seconds.toFixed( 1 )} s)` );

	}

} catch ( e ) {

	console.error( e );
	fail ++;

} finally {

	await browser.close();
	await server.close();

}

report.fail = fail;
await writeFile( join( outDir, 'results.json' ), JSON.stringify( report, null, 1 ) );
console.log( fail ? `\n${fail} mechanism check(s) FAILED` : '\nall mechanism checks passed' );
process.exit( fail ? 1 : 0 );
