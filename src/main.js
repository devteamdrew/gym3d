// Viewer entry: wires the minimal UI and URL params to the Viewer.
// URL params: ?asset=<id>&env=studio|gym&view=<name>&turntable=0|1&fallback=0|1&ui=0&pr=<pixelRatio>
//             &finish=<preset name | URL-encoded JSON finish spec>   (see src/core/finish.js)
//             &bar=mens20|womens15&rest=<rest name>   composite: barbell on the host's bar rest (src/core/fit.js)
//             &<control key>=<value>   initial control values (meta.controls, CONVENTIONS.md "Controls"),
//                                      e.g. ?asset=lat-pulldown&pull=0.6&selectedPlate=12&cutaway=1
import { Viewer, normalizeControls } from './core/viewer.js';
import { ENV_PRESETS } from './core/environment.js';
import { ASSETS, ASSET_IDS } from './assets/index.js';
import { applyFinish, resetFinish, getFinish, getDefaultFinish, getFinishInfo, hasFinish, disposeFinish, findPreset } from './core/finish.js';
import { checkFit, checkRackLayout } from './core/fit.js';
import { lockFinishSpec } from './core/finish-presets.js';

const q = new URLSearchParams( location.search );
const flag = ( k, d ) => ( q.has( k ) ? q.get( k ) !== '0' && q.get( k ) !== 'false' : d );

const app = document.getElementById( 'app' );
const viewer = new Viewer( app, { pixelRatio: q.has( 'pr' ) ? Number( q.get( 'pr' ) ) : undefined } );

const wantedAsset = q.get( 'asset' ) ?? 'power-rack';
if ( ! ASSETS[ wantedAsset ] ) console.warn( `No piece "${wantedAsset}" in the catalogue, showing the power rack. The ids are listed in EQUIPMENT.md.` );
const initialAsset = ASSETS[ wantedAsset ] ? wantedAsset : 'power-rack';
viewer.setEnv( q.get( 'env' ) ?? 'studio' );
const urlControls = {};
for ( const c of normalizeControls( ASSETS[ initialAsset ].meta, initialAsset ) ) if ( q.has( c.key ) ) urlControls[ c.key ] = q.get( c.key );
viewer.setAsset( initialAsset, { finish: q.get( 'finish' ) ?? undefined, ...urlControls } );
if ( q.has( 'bar' ) && flag( 'bar', true ) ) viewer.setBar( [ 'womens15', 'mens20' ].includes( q.get( 'bar' ) ) ? q.get( 'bar' ) : 'mens20', q.get( 'rest' ) ?? undefined );
viewer.setFallback( flag( 'fallback', false ) );
viewer.setView( q.get( 'view' ) ?? 'three-quarter' );
viewer.setTurntable( flag( 'turntable', ! q.has( 'view' ) ) );

// ---- finish -----------------------------------------------------------------------
// finishKey = how the current finish is written in the URL (preset name, JSON, or null = asset default)
let finishKey = q.get( 'finish' );
let finishHook = null; // set by the panel

/** Change the current asset's finish. Never throws; returns the full finish (or null if the asset has none). */
function changeFinish( patch, { key, keepRow } = {} ) {

	const a = viewer.asset;
	if ( ! a || ! hasFinish( a ) ) return null;
	let f;
	try {

		f = patch === 'reset' ? resetFinish( a ) : applyFinish( a, lockFinishSpec( patch, viewer.meta ) ); // presetLock slots keep their default

	} catch ( e ) {

		console.error( e );
		return getFinish( a );

	}

	viewer.compile(); // pre-compile shaders of any newly swapped material
	if ( key !== undefined ) finishKey = key;
	else finishKey = JSON.stringify( f ) === JSON.stringify( getDefaultFinish( a ) ) ? null : JSON.stringify( f );
	finishHook?.( keepRow );
	return f;

}

// ---- build-error overlay (always shown, also with ui=0) ------------------------------
const errEl = document.getElementById( 'error' );
const showError = ( s ) => {

	errEl.hidden = ! s.error;
	if ( s.error ) {

		const [ msg, ...stack ] = s.error.split( '\n' );
		document.getElementById( 'error-msg' ).textContent = `"${s.asset}": ${msg}`;
		document.getElementById( 'error-stack' ).textContent = stack.join( '\n' );

	}

};

viewer.on( showError );
showError( viewer.state() );

/** Fit report of the bar on its current rest (null without a bar). */
function fitReport() {

	return viewer.bar?.parent ? checkFit( viewer.bar, viewer.asset, viewer.barRest, { place: false } ) : null;

}

// ---- UI -----------------------------------------------------------------------
const ui = document.getElementById( 'ui' );
const finishEl = document.getElementById( 'finish' );
const ctlEl = document.getElementById( 'controls' );
if ( ! flag( 'ui', true ) ) {

	ui.remove();
	document.getElementById( 'caption' )?.remove();
	document.getElementById( 'side' ).remove();
	document.getElementById( 'fitinfo' ).remove();

} else {

	const $ = ( s ) => ui.querySelector( s );
	// #caption is position:fixed top-left, but #ui's backdrop-filter makes #ui its containing block, so it
	// landed on the asset picker: hang it on <body> so it sits at the top of the page
	const captionEl = document.getElementById( 'caption' );
	document.body.append( captionEl );
	const assetSel = $( '#asset' );
	for ( const id of ASSET_IDS ) assetSel.add( new Option( ASSETS[ id ].meta.name, id ) );
	const envBox = $( '#env' );
	for ( const [ key, p ] of Object.entries( ENV_PRESETS ) ) {

		const b = document.createElement( 'button' );
		b.textContent = p.label;
		b.dataset.env = key;
		b.onclick = () => {

			viewer.setEnv( key );
			syncUrl();

		};

		envBox.append( b );

	}

	const viewSel = $( '#view' );
	assetSel.onchange = () => {

		const old = viewer.asset;
		viewer.setAsset( assetSel.value ); // a bar, if on, follows to the new host's default rest
		if ( old && hasFinish( old ) ) disposeFinish( old );
		viewer.setView( 'three-quarter' );
		finishKey = null;
		syncUrl();

	};

	viewSel.onchange = () => {

		if ( viewSel.value ) {

			viewer.setTurntable( false );
			viewer.setView( viewSel.value );
			syncUrl( viewSel.value );

		}

	};

	// ---- bar (composite scene) ----------------------------------------------------
	const barBtn = $( '#bar' ), barVar = $( '#bar-variant' ), restSel = $( '#rest' );
	barBtn.onclick = () => {

		viewer.setBar( viewer.bar?.parent ? null : barVar.value, restSel.value || undefined );
		syncUrl();

	};

	barVar.onchange = () => {

		if ( viewer.bar?.parent ) viewer.setBar( barVar.value, viewer.barRest );
		syncUrl();

	};

	restSel.onchange = () => {

		const old = viewer.asset;
		viewer.setBar( barVar.value, restSel.value ); // may rebuild the host (e.g. J-cups to another hole)
		if ( old !== viewer.asset && old && hasFinish( old ) ) disposeFinish( old );
		syncUrl();

	};

	const fitEl = document.getElementById( 'fitinfo' );
	let fitTimer = 0, fitKey = '';
	const showFit = ( s ) => {

		const key = `${s.asset}|${s.bar}|${s.rest}|${viewer.asset?.uuid}`;
		if ( key === fitKey ) return;
		fitKey = key;
		clearTimeout( fitTimer );
		fitEl.textContent = '';
		fitEl.classList.remove( 'fail' );
		const lay = s.error ? null : checkRackLayout( viewer.asset );
		if ( ! s.bar ) {

			if ( lay && ! lay.pass ) {

				fitEl.classList.add( 'fail' );
				fitEl.textContent = `Rack layout FAIL: ${lay.issues[ 0 ]}`;

			}

			return;

		}
		fitTimer = setTimeout( () => {

			const r = fitReport();
			if ( ! r ) return;
			const label = s.rests.find( ( x ) => x.name === s.rest )?.label ?? s.rest;
			fitEl.classList.toggle( 'fail', ! r.pass );
			fitEl.textContent = `${s.bar === 'womens15' ? "Women's 15 kg" : "Men's 20 kg"} bar on ${label}: fit ${r.pass ? 'PASS' : 'FAIL'}\n`
				+ `seat gap L ${r.contact.left} / R ${r.contact.right} mm, collars ${r.collarClearance.left} / ${r.collarClearance.right} mm outside the cradles`
				+ ( r.pass ? '' : `\n${r.issues.slice( 0, 3 ).join( '\n' )}` )
				+ ( lay && ! lay.pass ? `\nRack layout FAIL: ${lay.issues[ 0 ]}` : '' );
			if ( lay && ! lay.pass ) fitEl.classList.add( 'fail' );

		}, 60 );

	};

	$( '#turntable' ).onclick = () => viewer.setTurntable( ! viewer.turntable );
	$( '#fallback' ).onclick = () => viewer.setFallback( ! viewer.fallback );

	let panelAsset = null;
	const render = ( s ) => {

		assetSel.value = s.asset;
		for ( const b of envBox.children ) b.classList.toggle( 'on', b.dataset.env === s.env );
		$( '#turntable' ).classList.toggle( 'on', s.turntable );
		$( '#fallback' ).classList.toggle( 'on', s.fallback );
		const cur = viewSel.value;
		viewSel.replaceChildren( new Option( 'View', '' ), ...s.views.map( ( v ) => new Option( v, v ) ) );
		viewSel.value = s.views.includes( cur ) ? cur : '';
		const m = ASSETS[ s.asset ]?.meta;
		captionEl.textContent = m ? `${m.name} - ${m.dims_m.width} x ${m.dims_m.depth} x ${m.dims_m.height} m` : '';
		const hasRests = s.rests.length > 0;
		$( '#barbox' ).hidden = ! hasRests;
		$( '#barsep' ).hidden = ! hasRests;
		barBtn.classList.toggle( 'on', !! s.bar );
		if ( s.bar ) barVar.value = s.bar;
		const want = s.rests.map( ( r ) => r.name ).join( '|' );
		if ( restSel.dataset.list !== want ) {

			restSel.replaceChildren( ...s.rests.map( ( r ) => new Option( r.label, r.name ) ) );
			restSel.dataset.list = want;

		}

		restSel.value = s.rest ?? s.rests.find( ( r ) => r.active )?.name ?? '';
		showFit( s );
		if ( viewer.asset !== panelAsset ) buildFinishPanel();
		if ( controlsSig( viewer.controlState() ) !== ctlSig ) buildControlsPanel();
		else syncControlsPanel( viewer.controlState() );

	};

	viewer.on( render );

	function syncUrl( view ) {

		const p = new URLSearchParams( { asset: viewer.meta.id, env: viewer.env.name } );
		if ( view ) p.set( 'view', view );
		const st = viewer.state();
		if ( st.bar ) {

			p.set( 'bar', st.bar );
			p.set( 'rest', st.rest );

		}
		if ( finishKey ) p.set( 'finish', finishKey );
		for ( const c of viewer.assetControls ) {

			const v = viewer.controlValues[ c.key ];
			if ( v === undefined || v === c.default ) continue;
			p.set( c.key, typeof v === 'boolean' ? ( v ? '1' : '0' ) : typeof v === 'number' ? String( + v.toFixed( 3 ) ) : String( v ) );

		}

		history.replaceState( null, '', `?${p}` );

	}

	// ---- controls panel (CONVENTIONS.md "Controls") ---------------------------------------
	// live controls call the asset's setter while dragging; the others rebuild on release
	const ctlList = document.getElementById( 'controls-list' );
	const ctlToggle = document.getElementById( 'controls-toggle' );
	document.getElementById( 'controls-head' ).onclick = () => {

		ctlEl.classList.toggle( 'closed' );
		ctlToggle.textContent = ctlEl.classList.contains( 'closed' ) ? 'show' : 'hide';

	};

	let ctlSig = null;
	let ctlRows = {};
	let dragging = null; // key of a slider the pointer holds (panel sync leaves it alone)
	const controlsSig = ( st ) => `${st.asset}|${st.controls.map( ( c ) => `${c.key}:${c.type}` ).join( ',' )}`;
	const decimals = ( step ) => ( step >= 1 ? 0 : Math.min( 4, Math.ceil( - Math.log10( step ) - 1e-9 ) ) );
	const fmt = ( c, v ) => `${Number( v ).toFixed( decimals( c.step ) )}${c.unit === 'deg' ? '\u00b0' : c.unit ? ' ' + c.unit : ''}`;
	const playLabel = ( c, on ) => ( on ? 'Stop' : c.animate === 'loop' ? 'Play' : c.animate === 'rep' ? 'Play rep' : c.unit === 'deg' ? 'Cycle angles' : 'Cycle' );
	const stopIf = ( key ) => {

		if ( viewer.anim?.key === key ) viewer.stopAnim();

	};

	function buildControlsPanel() {

		const st = viewer.controlState();
		ctlSig = controlsSig( st );
		ctlRows = {};
		dragging = null;
		ctlList.replaceChildren();
		ctlEl.hidden = ! st.controls.length;
		for ( const c of st.controls ) {

			const box = el( 'div', 'ctl' );
			box.dataset.key = c.key;
			const row = el( 'div', 'row' );
			const lab = el( 'label', '', c.label );
			lab.title = `${c.key}${c.live ? ' (live)' : ' (rebuilds)'}`;
			row.append( lab );
			const r = { c };
			if ( c.type === 'range' || c.type === 'int' ) {

				const out = el( 'output' );
				const inp = el( 'input' );
				Object.assign( inp, { type: 'range', min: c.min, max: c.max, step: c.step } );
				inp.setAttribute( 'aria-label', c.label );
				inp.addEventListener( 'pointerdown', () => {

					dragging = c.key;
					stopIf( c.key );

				} );
				inp.addEventListener( 'pointerup', () => ( dragging = null ) );
				let raf = 0; // live drags: at most one setter call per frame (setters can cost several ms)
				inp.oninput = () => {

					stopIf( c.key );
					viewer.prepareControl( c.key ); // its `requires` first (e.g. release the leg-press catches)
					out.textContent = fmt( c, inp.value );
					if ( c.live && ! raf ) raf = requestAnimationFrame( () => {

						raf = 0;
						viewer.setControl( c.key, Number( inp.value ) );

					} );

				};

				inp.onchange = () => {

					dragging = null;
					viewer.prepareControl( c.key );
					if ( raf ) {

						cancelAnimationFrame( raf );
						raf = 0;

					}

					viewer.setControl( c.key, Number( inp.value ) ); // live: the final value; others: rebuild now
					syncUrl();

				};

				row.append( out );
				box.append( row, inp );
				Object.assign( r, { inp, out } );

			} else if ( c.type === 'bool' ) {

				const t = el( 'button', 'toggle' );
				t.setAttribute( 'aria-label', c.label );
				t.onclick = () => {

					viewer.prepareControl( c.key );
					viewer.setControl( c.key, ! viewer.controlValues[ c.key ] );
					syncUrl();

				};

				row.append( t );
				box.append( row );
				r.toggle = t;

			} else {

				const seg = el( 'div', 'seg' );
				c.values.forEach( ( v, i ) => {

					const b = el( 'button', '', c.labels[ i ] );
					b.dataset.i = i;
					b.onclick = () => {

						stopIf( c.key );
						viewer.prepareControl( c.key );
						viewer.setControl( c.key, v );
						syncUrl();

					};

					seg.append( b );

				} );
				box.append( row, seg );
				r.seg = seg;

			}

			if ( c.animate ) {

				const play = el( 'button', 'chip play' );
				play.onclick = () => {

					if ( viewer.anim?.key === c.key ) {

						viewer.stopAnim();
						syncUrl();

					} else viewer.playControl( c.key );

				};

				( r.out ? r.out.parentNode : row ).insertBefore( play, r.out ?? null );
				r.play = play;

			}

			ctlList.append( box );
			ctlRows[ c.key ] = r;

		}

		syncControlsPanel( st );

	}

	function syncControlsPanel( st ) {

		if ( controlsSig( st ) !== ctlSig ) return;
		for ( const [ key, r ] of Object.entries( ctlRows ) ) {

			const v = st.values[ key ];
			const c = r.c;
			if ( r.inp && dragging !== key ) {

				if ( Number( r.inp.value ) !== v ) r.inp.value = v;
				r.out.textContent = fmt( c, v );

			}

			if ( r.toggle ) r.toggle.classList.toggle( 'on', !! v );
			if ( r.seg ) for ( const b of r.seg.children ) b.classList.toggle( 'on', c.values[ b.dataset.i ] === v );
			if ( r.play ) {

				const on = st.anim === key;
				r.play.classList.toggle( 'on', on );
				const t = playLabel( c, on );
				if ( r.play.textContent !== t ) r.play.textContent = t;

			}

		}

	}

	viewer.onControl( syncControlsPanel );

	// ---- finish panel ---------------------------------------------------------------
	const head = document.getElementById( 'finish-head' );
	const toggle = document.getElementById( 'finish-toggle' );
	head.onclick = () => {

		finishEl.classList.toggle( 'closed' );
		toggle.textContent = finishEl.classList.contains( 'closed' ) ? 'show' : 'hide';

	};

	const presetBox = document.getElementById( 'finish-presets' );
	const slotBox = document.getElementById( 'finish-slots' );
	let rows = {};
	let activePreset = null;
	let panelInfo = null;

	const el = ( tag, cls, text ) => {

		const e = document.createElement( tag );
		if ( cls ) e.className = cls;
		if ( text ) e.textContent = text;
		return e;

	};

	function buildFinishPanel() {

		panelAsset = viewer.asset;
		rows = {};
		activePreset = finishKey && ! finishKey.startsWith( '{' ) ? findPreset( finishKey )?.name ?? null : null;
		presetBox.replaceChildren();
		slotBox.replaceChildren();
		if ( ! panelAsset || ! hasFinish( panelAsset ) ) {

			finishEl.hidden = true;
			return;

		}

		finishEl.hidden = false;
		panelInfo = getFinishInfo( panelAsset );
		for ( const name of [ 'Default', ...panelInfo.presets ] ) {

			const b = el( 'button', 'chip', name );
			b.dataset.preset = name;
			b.onclick = () => {

				activePreset = name;
				if ( name === 'Default' ) changeFinish( 'reset', { key: null } );
				else changeFinish( name, { key: name } );
				syncUrl();

			};

			presetBox.append( b );

		}

		for ( const s of panelInfo.slots ) {

			const row = el( 'div', 'slot' );
			row.append( el( 'label', '', s.label ) );
			const sel = el( 'select' );
			for ( const t of s.types ) sel.add( new Option( t.label, t.id ) );
			sel.disabled = s.types.length < 2;
			const col = el( 'input' );
			col.type = 'color';
			const sw = el( 'div', 'sw' );
			sel.onchange = () => {

				activePreset = null;
				changeFinish( { [ s.name ]: { type: sel.value } } );
				syncUrl();

			};

			// live while dragging (no URL write), committed on release
			col.oninput = () => {

				activePreset = null;
				changeFinish( { [ s.name ]: { color: col.value } }, { keepRow: s.name } );

			};

			col.onchange = () => syncUrl();
			row.append( sel, col, sw );
			slotBox.append( row );
			rows[ s.name ] = { sel, col, sw, swType: null, info: s };

		}

		syncFinishPanel();

	}

	function syncFinishPanel( keepRow ) {

		if ( ! panelAsset || ! hasFinish( panelAsset ) ) return;
		const f = getFinish( panelAsset );
		for ( const b of presetBox.children ) b.classList.toggle( 'on', b.dataset.preset === activePreset );
		for ( const [ name, r ] of Object.entries( rows ) ) {

			const v = f[ name ];
			r.sel.value = v.type;
			if ( name !== keepRow ) r.col.value = v.color;
			if ( r.swType !== v.type ) {

				r.swType = v.type;
				r.sw.replaceChildren();
				for ( const hex of r.info.types.find( ( t ) => t.id === v.type ).swatches ) {

					const i = el( 'i' );
					i.style.background = hex;
					i.dataset.hex = hex;
					i.title = hex;
					i.onclick = () => {

						activePreset = null;
						changeFinish( { [ name ]: { color: hex } } );
						syncUrl();

					};

					r.sw.append( i );

				}

			}

			for ( const i of r.sw.children ) i.classList.toggle( 'on', i.dataset.hex === v.color );

		}

	}

	finishHook = syncFinishPanel;
	render( viewer.state() );

}

// ---- scripting API (tools/render-stills.mjs) ----------------------------------
const ready = ( async () => {

	await viewer.compile();
	viewer.renderFrame( 0 );
	viewer.renderFrame( 0 );
	document.documentElement.dataset.ready = '1';

} )();

window.__gym = {
	viewer,
	ready,
	assets: ASSET_IDS,
	async setup( { asset, env, fallback = false, finish, bar, rest, options } ) {

		viewer.setTurntable( false );
		viewer.stopAnim();
		if ( env ) viewer.setEnv( env );
		if ( asset && asset !== viewer.meta.id ) viewer.setAsset( asset, { finish } );
		else if ( finish !== undefined && finish !== null ) changeFinish( finish, { key: typeof finish === 'string' ? finish : JSON.stringify( finish ) } );
		if ( options && Object.keys( options ).length ) viewer.setOptions( options ); // build options + live setters (--opt)
		if ( bar !== undefined ) viewer.setBar( bar || null, rest ?? undefined );
		viewer.setFallback( fallback );
		await viewer.compile();
		return viewer.state();

	},
	/** Change the finish of the current asset (finish spec: preset name | { preset, slot: value } | JSON). */
	finish( patch ) {

		return changeFinish( patch );

	},
	/** Fit report of the bar on its current rest (src/core/fit.js checkFit), or null. */
	fit() {

		return fitReport();

	},
	/** Controls of the current asset: { asset, controls (normalised), values, anim }. */
	controls() {

		return viewer.controlState();

	},
	/** Set a control (live setter or rebuild); returns the applied value. */
	setControl( key, value ) {

		return viewer.setControl( key, value );

	},
	/** Start / stop a control animation ('rep' or 'cycle'). */
	play( key ) {

		return viewer.playControl( key );

	},
	stop() {

		viewer.stopAnim();

	},
	/** The asset registry (tests can register a throw-away asset at runtime). */
	registry: ASSETS,
	getFinish() {

		return viewer.asset && hasFinish( viewer.asset ) ? getFinish( viewer.asset ) : null;

	},
	shot( view ) {

		viewer.setTurntable( false );
		viewer.pivot.rotation.y = 0;
		viewer.setView( view );
		viewer.renderFrame( 0 ); // settle damping / shadow maps
		return viewer.capture();

	},
	info() {

		const gl = viewer.renderer.getContext();
		const ext = gl.getExtension( 'WEBGL_debug_renderer_info' );
		return { renderer: ext ? gl.getParameter( ext.UNMASKED_RENDERER_WEBGL ) : gl.getParameter( gl.RENDERER ), size: [ viewer.renderer.domElement.width, viewer.renderer.domElement.height ] };

	},
};

viewer.start();
