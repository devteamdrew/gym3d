// The viewer every asset sits in: renderer, camera + orbit controls,
// environment preset, post chain, turntable, fallback-material toggle and
// named views. Also exposes a small scripting API used by tools/render-stills.mjs.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createEnvironment, ENV_PRESETS } from './environment.js';
import { createPost } from './post.js';
import { computeView, viewNames } from './views.js';
import { setFallbackMode } from '../materials/fallback.js';
import { ASSETS } from '../assets/index.js';
import { placeBar, findRest, getBarRests } from './fit.js';
import { getFinish, hasFinish, disposeFinish } from './finish.js';
import { lockFinishSpec } from './finish-presets.js';

const BAR_ID = 'olympic-barbell';
/** Fit close-up views offered while a bar is on a rest (see fitView). */
export const FIT_VIEWS = [ 'fit-contact-left', 'fit-contact-right', 'fit-top-left', 'fit-top-right' ];

// ---- controls (CONVENTIONS.md "Controls") ------------------------------------------------
/**
 * Viewer-side control hints keyed by asset id, until the asset's meta.json declares them.
 * An ARRAY is the whole control list (used only when meta.controls is absent); an OBJECT is a
 * per-key patch merged UNDER the declared controls (meta wins), e.g. to flag an animation.
 */
export const CONTROL_FALLBACKS = {
	// (empty: every asset now declares its own controls in meta.json; kept for new assets)
};

const CONTROL_TYPES = [ 'range', 'int', 'select', 'bool', 'steps' ];

/** One control in the canonical shape: { key, label, type, unit, min, max, step, values, labels, default, live, animate }. */
function normControl( c ) {

	const values = c.values ?? c.options ?? null;
	let type = CONTROL_TYPES.includes( c.type ) ? c.type : values ? 'steps' : typeof c.default === 'boolean' ? 'bool' : 'range';
	if ( ( type === 'select' || type === 'steps' ) && ! values?.length ) type = 'range';
	const out = { key: c.key, label: c.label ?? c.key, type, unit: c.unit ?? null };
	if ( type === 'range' || type === 'int' ) {

		out.min = Number( c.min ?? 0 );
		out.max = Number( c.max ?? 1 );
		out.step = Number( c.step ?? ( type === 'int' ? 1 : ( out.max - out.min ) / 100 ) );

	}

	if ( type === 'select' || type === 'steps' ) {

		out.values = [ ...values ];
		out.labels = c.labels?.length === values.length ? [ ...c.labels ] : values.map( ( v ) => `${v}${c.unit === 'deg' ? '\u00b0' : c.unit ? ' ' + c.unit : ''}` );

	}

	out.default = c.default ?? ( out.values ? out.values[ 0 ] : type === 'bool' ? false : out.min );
	// live: 'setX' -> setX( value ); { setter, arg: 'value' | 'object' } -> setter( value ) | setter( { [key]: value } );
	// true (legacy array shape) -> set<Key>( value ) if present, else setAdjust( { [key]: value } ); false / absent -> rebuild
	if ( typeof c.live === 'string' ) out.live = { setter: c.live, arg: 'value' };
	else if ( c.live && typeof c.live === 'object' ) out.live = { setter: c.live.setter, arg: c.live.arg === 'object' ? 'object' : 'value' };
	else if ( c.live === true ) out.live = { setter: null, arg: 'auto' };
	else out.live = null;
	out.animate = c.animate === 'rep' || c.animate === 'cycle' ? c.animate : c.animate === 'loop' && type === 'range' ? 'loop' : c.animatable ? ( out.values ? 'cycle' : 'rep' ) : null;
	if ( ! out.live ) out.animate = null; // animations drive live setters only
	// loop (continuous wrap-around, min -> max -> min): rate = cycles per second at Play (default 1),
	// rateKey = another control whose value multiplies the rate (a treadmill `speed` drives `beltPhase`)
	if ( out.animate === 'loop' ) {

		out.rate = Number.isFinite( Number( c.rate ) ) && Number( c.rate ) !== 0 ? Number( c.rate ) : 1;
		out.rateKey = typeof c.rateKey === 'string' && c.rateKey ? c.rateKey : null;

	}

	// requires: { otherKey: value } set first when the panel drives this control or Play starts
	// (a person releases the leg-press catches before pushing the sled); sets: [keys] whose values
	// this control also sets (pullBoth -> pullL, pullR), so a rebuild re-applies the same state
	out.requires = c.requires && typeof c.requires === 'object' ? { ...c.requires } : null;
	out.sets = Array.isArray( c.sets ) ? [ ...c.sets ] : null;
	return out;

}

/** The asset's controls in the canonical shape (accepts meta.controls as an object keyed by name or an array). */
export function normalizeControls( meta, id = meta?.id ) {

	const fb = CONTROL_FALLBACKS[ id ];
	const raw = meta?.controls ?? ( Array.isArray( fb ) ? fb : null );
	if ( ! raw ) return [];
	const list = Array.isArray( raw ) ? raw.map( ( c ) => ( { ...c } ) ) : Object.entries( raw ).map( ( [ key, c ] ) => ( { key, ...c } ) );
	const patch = fb && ! Array.isArray( fb ) ? fb : {};
	return list.filter( ( c ) => c && c.key ).map( ( c ) => normControl( { ...( patch[ c.key ] ?? {} ), ...c } ) );

}

/** Coerce a raw value (URL string, number, bool) to the control's type; undefined if unusable. */
export function coerceControl( c, v ) {

	if ( v === undefined || v === null || v === '' ) return undefined;
	if ( c.type === 'bool' ) return v === true || v === 1 || v === '1' || String( v ).toLowerCase() === 'true' || String( v ).toLowerCase() === 'on';
	if ( c.type === 'range' || c.type === 'int' ) {

		let n = Number( v );
		if ( ! Number.isFinite( n ) ) return undefined;
		n = Math.min( c.max, Math.max( c.min, n ) );
		return c.type === 'int' ? Math.round( n ) : n;

	}

	const hit = c.values.find( ( x ) => x === v || String( x ) === String( v ) );
	if ( hit !== undefined ) return hit;
	if ( typeof c.values[ 0 ] === 'number' && Number.isFinite( Number( v ) ) ) return c.values.reduce( ( a, b ) => ( Math.abs( b - v ) < Math.abs( a - v ) ? b : a ) );
	return undefined;

}

// deterministic per-rep variation (no Math.random: renders and tests repeat exactly)
const hash = ( n, k ) => {

	const x = Math.sin( n * 12.9898 + k * 78.233 ) * 43758.5453;
	return x - Math.floor( x );

};

const easeInOutSine = ( t ) => 0.5 - 0.5 * Math.cos( Math.PI * t );
const easeReturn = ( t ) => t * t * ( 3 - 2 * t ) * 0.7 + easeInOutSine( t ) * 0.3; // controlled, slightly softer start

export class Viewer {

	/**
	 * @param {HTMLElement} container
	 * @param {object} [o]
	 * @param {number} [o.pixelRatio]  default min(devicePixelRatio, 2)
	 */
	constructor( container, o = {} ) {

		this.container = container;
		const renderer = new THREE.WebGLRenderer( { antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false } );
		renderer.setPixelRatio( o.pixelRatio ?? Math.min( window.devicePixelRatio || 1, 2 ) );
		renderer.outputColorSpace = THREE.SRGBColorSpace;
		renderer.toneMapping = THREE.ACESFilmicToneMapping;
		renderer.shadowMap.enabled = true;
		renderer.shadowMap.type = THREE.PCFShadowMap;
		container.appendChild( renderer.domElement );
		this.renderer = renderer;

		this.scene = new THREE.Scene();
		this.camera = new THREE.PerspectiveCamera( 30, 1, 0.03, 120 );
		this.camera.position.set( 3, 2, 5 );

		this.controls = new OrbitControls( this.camera, renderer.domElement );
		this.controls.enableDamping = true;
		this.controls.dampingFactor = 0.08;
		this.controls.maxPolarAngle = Math.PI * 0.495;
		this.controls.minDistance = 0.15;
		this.controls.maxDistance = 40;

		this.pivot = new THREE.Group(); // turntable rotates this
		this.pivot.name = 'asset-pivot';
		this.scene.add( this.pivot );

		this.post = createPost( renderer, this.scene, this.camera );
		this.turntable = false;
		this.turntableSpeed = 0.25; // rad/s
		this.fallback = false;
		this.env = null;
		this.asset = null;
		this.meta = null;
		this.assetId = null;
		this.assetOptions = {};
		this.error = null; // { id, message } when the current asset's build() threw
		this.bar = null; // barbell on a host bar rest (composite scene)
		this.barReq = null; // { variant, rest } requested; survives asset changes
		this.barRest = null;
		this.assetControls = []; // normalised controls of the current asset (normalizeControls); NOT this.controls (= OrbitControls)
		this.controlValues = {}; // current value per control key
		this.anim = null; // running control animation (playControl)
		this._timer = new THREE.Timer();
		this._listeners = new Set();
		this._ctlListeners = new Set();

		this._resize = () => this.resize();
		window.addEventListener( 'resize', this._resize );
		this.resize();

	}

	on( fn ) {

		this._listeners.add( fn );
		return () => this._listeners.delete( fn );

	}

	_emit() {

		for ( const fn of this._listeners ) fn( this.state() );

	}

	/** Listen to control value / animation changes (live drags, animation frames). Returns an unsubscribe fn. */
	onControl( fn ) {

		this._ctlListeners.add( fn );
		return () => this._ctlListeners.delete( fn );

	}

	_emitControl() {

		const s = this.controlState();
		for ( const fn of this._ctlListeners ) fn( s );

	}

	controlState() {

		return { asset: this.assetId, controls: this.assetControls, values: { ...this.controlValues }, anim: this.anim ? this.anim.key : null };

	}

	state() {

		const rests = this.error ? [] : getBarRests( this.asset ).map( ( r ) => ( { name: r.name, label: r.label ?? r.name, kind: r.kind, active: r.active !== false } ) );
		const views = viewNames( this.meta );
		const barOn = !! this.bar?.parent;
		if ( barOn ) views.push( ...FIT_VIEWS );
		return {
			asset: this.meta?.id, env: this.env?.name, turntable: this.turntable, fallback: this.fallback, views,
			error: this.error?.message ?? null, rests, bar: barOn ? this.barReq.variant : null, rest: barOn ? this.barRest : null,
		};

	}

	resize() {

		const w = this.container.clientWidth || window.innerWidth;
		const h = this.container.clientHeight || window.innerHeight;
		this.renderer.setSize( w, h );
		this.camera.aspect = w / h;
		this.camera.updateProjectionMatrix();
		this.post.setSize( w, h, this.renderer.getPixelRatio() );

	}

	setEnv( name ) {

		if ( ! ENV_PRESETS[ name ] ) name = 'studio';
		if ( this.env?.name === name ) return;
		if ( this.env ) {

			this.scene.remove( this.env.stage );
			this.env.dispose();

		}

		this.env = createEnvironment( this.renderer, name );
		this.scene.add( this.env.stage );
		this.env.apply( this.scene, this.renderer );
		this.post.setAO( this.env.preset.ao );
		this._fitEnv();
		this._emit();

	}

	/**
	 * Build and show an asset.
	 * @param {string} id
	 * @param {object} [options]  build() options; control keys (meta.controls) set the control values too
	 * @param {object} [o]
	 * @param {boolean} [o.keepControls=false]  rebuild of the same asset: keep control values + animation
	 */
	setAsset( id, options = {}, { keepControls = false } = {} ) {

		const entry = ASSETS[ id ] ?? Object.values( ASSETS )[ 0 ];
		const old = this.asset;
		if ( old ) {

			this.pivot.remove( old );
			old.traverse( ( o ) => o.isMesh && o.geometry.dispose() );

		}

		const newId = ASSETS[ id ] ? id : Object.keys( ASSETS )[ 0 ];
		keepControls = keepControls && newId === this.assetId;
		if ( ! keepControls ) this.anim = null;
		this.assetId = newId;
		const controls = normalizeControls( entry.meta, newId );
		const values = {};
		for ( const c of controls ) {

			const fromOpt = coerceControl( c, options[ c.key ] );
			const kept = keepControls ? this.controlValues[ c.key ] : undefined;
			// a rebuild keeps the current values (setControl / setOptions update them first)
			values[ c.key ] = kept !== undefined ? kept : fromOpt !== undefined ? fromOpt : c.default;

		}

		// a fresh option for an aggregate control (pullBoth) fills the keys it sets unless those were given too
		if ( ! keepControls ) {

			for ( const c of controls ) {

				if ( ! c.sets || coerceControl( c, options[ c.key ] ) === undefined ) continue;
				for ( const k of c.sets ) {

					const t = controls.find( ( x ) => x.key === k );
					const v = t && options[ k ] === undefined ? coerceControl( t, values[ c.key ] ) : undefined;
					if ( v !== undefined ) values[ k ] = v;

				}

			}

		}

		// every control value goes into build(); live ones are applied through their setter as well
		// (below), and are not remembered in assetOptions so a later rebuild can not resurrect them
		const buildOptions = { ...options };
		for ( const c of controls ) buildOptions[ c.key ] = values[ c.key ];
		if ( buildOptions.finish !== undefined ) buildOptions.finish = lockFinishSpec( buildOptions.finish, entry.meta );
		this.assetOptions = { ...buildOptions };
		for ( const c of controls ) if ( c.live ) delete this.assetOptions[ c.key ];
		this.error = null;
		// guard: a broken asset must not take the viewer (or the other assets) down with it
		try {

			this.asset = entry.build( buildOptions );
			if ( ! this.asset?.isObject3D ) throw new Error( 'build() did not return a THREE.Object3D' );

		} catch ( e ) {

			console.error( `asset "${this.assetId}" failed to build:`, e );
			this.error = { id: this.assetId, message: String( e?.stack ?? e ).split( '\n' ).slice( 0, 4 ).join( '\n' ) };
			this.asset = new THREE.Group();
			this.asset.name = `${this.assetId} (build failed)`;

		}

		if ( old && old !== this.asset && hasFinish( old ) ) disposeFinish( old );
		this.assetControls = this.error ? [] : controls;
		this.controlValues = this.error ? {} : values;
		for ( const c of this.assetControls ) if ( c.live ) this._applyLive( c, values[ c.key ] );

		this.asset.traverse( ( o ) => {

			if ( o.isMesh ) {

				o.castShadow = o.userData.castShadow ?? true;
				o.receiveShadow = true;

			}

		} );
		this.meta = entry.meta;
		this.pivot.rotation.y = 0;
		this.pivot.add( this.asset );
		if ( this.fallback ) setFallbackMode( this.asset, true );
		this._syncBar();
		this._fitEnv();
		this._emit();
		this._emitControl();

	}

	/**
	 * Rebuild the current asset with extra build options, keeping the camera, turntable angle,
	 * the current finish (incl. live edits), the bar and every control value.
	 */
	rebuild( extra = {} ) {

		const old = this.asset;
		const finish = old && hasFinish( old ) ? getFinish( old ) : this.assetOptions.finish;
		const rot = this.pivot.rotation.y;
		const opts = { ...this.assetOptions, ...extra };
		if ( finish !== undefined ) opts.finish = finish;
		// extra options that are controls (e.g. a bar rest's hostOptions { jcupHole }) become the kept values
		for ( const c of this.assetControls ) {

			const v = coerceControl( c, extra[ c.key ] );
			if ( v !== undefined ) this.controlValues[ c.key ] = v;

		}

		this.setAsset( this.assetId, opts, { keepControls: true } );
		this.pivot.rotation.y = rot;

	}

	/** Call a live control's setter on the current asset. Returns false if the asset has no such setter. */
	_applyLive( c, v ) {

		const ud = this.asset?.userData;
		if ( ! ud || ! c.live ) return false;
		let fn = c.live.setter ? ud[ c.live.setter ] : null;
		let arg = c.live.arg;
		if ( arg === 'auto' ) {

			fn = ud[ `set${c.key[ 0 ].toUpperCase()}${c.key.slice( 1 )}` ];
			arg = 'value';
			if ( typeof fn !== 'function' ) {

				fn = ud.setAdjust;
				arg = 'object';

			}

		}

		if ( typeof fn !== 'function' ) return false;
		try {

			fn( arg === 'object' ? { [ c.key ]: v } : v );

		} catch ( e ) {

			console.error( `control "${c.key}" setter failed:`, e );
			return false;

		}

		return true;

	}

	/**
	 * Set a control value. Live controls call their setter (no rebuild, no camera change); the
	 * others rebuild the asset with the new option (camera, finish, bar and other values kept).
	 * @returns the applied value, or undefined for an unknown key / unusable value
	 */
	setControl( key, value ) {

		const c = this.assetControls.find( ( x ) => x.key === key );
		if ( ! c ) return undefined;
		const v = coerceControl( c, value );
		if ( v === undefined ) return undefined;
		if ( c.live && this._applyLive( c, v ) ) {

			this._store( c, v );
			this._emitControl();
			return v;

		}

		if ( this.controlValues[ key ] === v && ! c.live ) return v;
		this.controlValues[ key ] = v;
		this.rebuild( { [ key ]: v } );
		return v;

	}

	/** Remember a live control's value, and the values of the controls it also sets (`sets`). */
	_store( c, v ) {

		this.controlValues[ c.key ] = v;
		for ( const k of c.sets ?? [] ) {

			const t = this.assetControls.find( ( x ) => x.key === k );
			const tv = t ? coerceControl( t, v ) : undefined;
			if ( tv !== undefined ) this.controlValues[ k ] = tv;

		}

	}

	/**
	 * Put the machine in the state a person needs before driving this control (its `requires`,
	 * e.g. leg-press handles released before the sled moves). Called by the panel and playControl;
	 * setControl itself stays literal. Returns true if anything changed.
	 */
	prepareControl( key ) {

		const c = this.assetControls.find( ( x ) => x.key === key );
		let changed = false;
		for ( const [ k, want ] of Object.entries( c?.requires ?? {} ) ) {

			const t = this.assetControls.find( ( x ) => x.key === k );
			if ( ! t || this.controlValues[ k ] === coerceControl( t, want ) ) continue;
			if ( this.anim?.key === k ) this.anim = null;
			this.setControl( k, want );
			changed = true;

		}

		return changed;

	}

	/** Set several controls / build options at once: one rebuild for all non-live keys, setters for the live ones. */
	setOptions( opts = {} ) {

		const rebuild = {};
		const live = [];
		for ( const [ k, v ] of Object.entries( opts ) ) {

			const c = this.assetControls.find( ( x ) => x.key === k );
			if ( c?.live ) live.push( [ k, v ] );
			else rebuild[ k ] = c ? coerceControl( c, v ) ?? v : v;

		}

		if ( Object.keys( rebuild ).length ) {

			for ( const [ k, v ] of Object.entries( rebuild ) ) if ( this.assetControls.some( ( c ) => c.key === k ) ) this.controlValues[ k ] = v;
			this.rebuild( rebuild );

		}

		for ( const [ k, v ] of live ) this.setControl( k, v );
		return { ...this.controlValues };

	}

	/** Start a control's animation (its `animate`: 'rep' = natural pull/return loop, 'cycle' = step through values, 'loop' = continuous wrap-around min -> max -> min). */
	playControl( key ) {

		const c = this.assetControls.find( ( x ) => x.key === key );
		if ( ! c?.animate ) return false;
		this.prepareControl( key );
		this.anim = { key, kind: c.animate, rep: 0, t: 0, seg: null, queue: [], idx: 0, dir: 1 };
		if ( c.animate === 'loop' ) {

			// continue from where the value is: phase = cycles completed (unwrapped, so rate changes never jump)
			const cur = this.controlValues[ key ] ?? c.min;
			this.anim.phase = Math.min( 1, Math.max( 0, ( cur - c.min ) / ( c.max - c.min || 1 ) ) );

		} else if ( c.animate === 'rep' ) {

			// settle back to rest from wherever the control is, then loop reps
			const cur = this.controlValues[ key ] ?? c.min;
			const span = ( cur - c.min ) / ( c.max - c.min || 1 );
			if ( span > 0.002 ) this.anim.queue.push( { from: cur, to: c.min, dur: 0.4 + 1.4 * span, ease: easeReturn } );
			this.anim.queue.push( { from: c.min, to: c.min, dur: 0.35, ease: ( t ) => t } );

		} else {

			const i = c.values.indexOf( this.controlValues[ key ] );
			this.anim.idx = i < 0 ? 0 : i;

		}

		this._emitControl();
		return true;

	}

	stopAnim() {

		if ( ! this.anim ) return;
		this.anim = null;
		this._emitControl();

	}

	/** Natural rep: ease-in-out pull (~1.2 s), short hold, controlled return (~1.8 s), short rest; tiny per-rep variation. */
	_repSegments( c, n ) {

		const r = ( k ) => hash( n + 1, k ) * 2 - 1; // -1..1, deterministic per rep
		const lo = c.min, span = c.max - c.min;
		const peak = lo + span * ( 0.965 + 0.03 * r( 1 ) );
		const down = 1.2 * ( 1 + 0.06 * r( 2 ) );
		const hold = 0.28 * ( 1 + 0.25 * r( 3 ) );
		const up = 1.8 * ( 1 + 0.05 * r( 4 ) );
		const rest = 0.55 * ( 1 + 0.3 * r( 5 ) );
		const sag = span * ( 0.008 + 0.004 * r( 6 ) ); // the hold gives a touch before the return
		return [
			{ from: lo, to: peak, dur: down, ease: easeInOutSine },
			{ from: peak, to: peak - sag, dur: hold, ease: easeInOutSine },
			{ from: peak - sag, to: lo, dur: up, ease: easeReturn },
			{ from: lo, to: lo, dur: rest, ease: ( t ) => t },
		];

	}

	_stepAnim( dt ) {

		const a = this.anim;
		const c = this.assetControls.find( ( x ) => x.key === a.key );
		if ( ! c || ! c.live ) {

			this.anim = null;
			return;

		}

		a.t += dt;
		if ( a.kind === 'loop' ) {

			// continuous wrap-around: phase advances at rate * rateKey-value cycles/s; value = min + span * frac(phase)
			const rk = c.rateKey ? Number( this.controlValues[ c.rateKey ] ) : 1;
			a.phase += dt * c.rate * ( Number.isFinite( rk ) ? rk : 1 );
			let f = a.phase - Math.floor( a.phase );
			if ( ! ( f < 1 ) ) f = 0; // guard float edge (phase just below an integer)
			const v = c.min + ( c.max - c.min ) * f;
			if ( this._applyLive( c, v ) ) this._store( c, v );
			this._emitControl();
			return;

		}

		if ( a.kind === 'cycle' ) {

			// setters that snap (e.g. setAdjust) take only the listed values: step discretely, ping-pong
			const HOLD = 1.1;
			if ( a.seg === null || a.t >= HOLD ) {

				if ( a.seg !== null ) {

					if ( a.idx + a.dir >= c.values.length || a.idx + a.dir < 0 ) a.dir *= - 1;
					a.idx += a.dir;

				}

				a.seg = true;
				a.t = 0;
				const v = c.values[ a.idx ];
				if ( this._applyLive( c, v ) ) this._store( c, v );
				this._emitControl();

			}

			return;

		}

		if ( ! a.seg ) {

			if ( ! a.queue.length ) a.queue.push( ...this._repSegments( c, a.rep ++ ) );
			a.seg = a.queue.shift();
			a.t = 0;

		}

		while ( a.t >= a.seg.dur ) {

			a.t -= a.seg.dur;
			if ( ! a.queue.length ) a.queue.push( ...this._repSegments( c, a.rep ++ ) );
			a.seg = a.queue.shift();

		}

		const s = a.seg;
		let v = Math.min( c.max, Math.max( c.min, s.from + ( s.to - s.from ) * s.ease( a.t / s.dur ) ) );
		if ( c.type === 'int' ) v = Math.round( v ); // whole holes / plates only (panel + URL stay integers)
		if ( this._applyLive( c, v ) ) this._store( c, v );
		this._emitControl();

	}

	/**
	 * Put a barbell on one of the current host's bar rests (composite scene), or remove it.
	 * A rest that needs other host options (e.g. J-cups in another hole) rebuilds the host.
	 * @param {'mens20'|'womens15'|null} variant  null removes the bar
	 * @param {string} [rest]  rest name (default: the host's default rest)
	 */
	setBar( variant, rest ) {

		if ( ! variant ) {

			this.barReq = null;
			this._syncBar();
			this._fitEnv();
			this._emit();
			return;

		}

		this.barReq = { variant: variant === true || variant === BAR_ID ? 'mens20' : String( variant ), rest: rest ?? null };
		const r = this.error ? null : findRest( this.asset, rest );
		if ( r && r.active === false && r.hostOptions ) {

			this.rebuild( r.hostOptions ); // re-hangs the cradles, then syncs the bar (finish + controls kept)
			return;

		}

		this._syncBar();
		this._fitEnv();
		this._emit();

	}

	_syncBar() {

		const req = this.barReq;
		const rests = this.error ? [] : getBarRests( this.asset );
		if ( ! req || ! rests.length || ! ASSETS[ BAR_ID ] ) {

			// no bar wanted, or this host has no rests: take the bar off (kept for the next host if still wanted)
			if ( this.bar ) this.pivot.remove( this.bar );
			this.barRest = null;
			if ( ! req && this.bar ) {

				this.bar.traverse( ( o ) => o.isMesh && o.geometry.dispose() );
				this.bar = null;

			}

			return;

		}

		if ( ! this.bar || this.bar.userData.barSpec?.variant !== req.variant ) {

			if ( this.bar ) {

				this.pivot.remove( this.bar );
				this.bar.traverse( ( o ) => o.isMesh && o.geometry.dispose() );

			}

			this.bar = ASSETS[ BAR_ID ].build( { variant: req.variant } );
			this.bar.name = `bar (${req.variant})`;
			this.bar.traverse( ( o ) => {

				if ( o.isMesh ) {

					o.castShadow = o.userData.castShadow ?? true;
					o.receiveShadow = true;

				}

			} );

		}

		let rest = findRest( this.asset, req.rest );
		if ( ! rest || rest.active === false ) {

			// the cradles moved (e.g. the J-cup hole control): the bar goes where the holders now are
			rest = findRest( this.asset );
			if ( req.rest ) req.rest = rest.name;

		}

		const rot = this.pivot.rotation.y;
		this.pivot.rotation.y = 0;
		if ( this.bar.parent !== this.pivot ) this.pivot.add( this.bar );
		placeBar( this.bar, this.asset, rest.name );
		this.pivot.rotation.y = rot;
		this.barRest = rest.name;
		setFallbackMode( this.bar, this.fallback );

	}

	_bounds() {

		this.pivot.updateMatrixWorld( true );
		const box = new THREE.Box3().setFromObject( this.asset, true );
		if ( this.bar?.parent ) box.union( new THREE.Box3().setFromObject( this.bar, true ) );
		if ( box.isEmpty() ) box.set( new THREE.Vector3( - 0.5, 0, - 0.5 ), new THREE.Vector3( 0.5, 1, 0.5 ) ); // failed build: keep the camera sane
		return box;

	}

	/** Close-up camera on a bar rest contact: fit-contact-<side> (cradle + shaft) or fit-top-<side> (collar clearance). */
	fitView( name ) {

		const side = name.endsWith( 'left' ) ? 'left' : 'right';
		const rest = findRest( this.asset, this.barRest );
		const spec = this.bar.userData.barSpec;
		this.pivot.updateMatrixWorld( true );
		const contact = this.asset.localToWorld( rest[ side ].clone() );
		const out = side === 'left' ? - 1 : 1; // outward along X (assets are symmetric about X = 0)
		const hint = rest.view ?? {};
		if ( name.startsWith( 'fit-top' ) ) {

			// look straight down on the cradle's outer face and the collar beside it
			const faceOuter = this.asset.localToWorld( new THREE.Vector3( rest.faces[ side ][ 1 ], rest[ side ].y, rest[ side ].z ) );
			const target = contact.clone().setX( ( faceOuter.x + out * spec.collarInnerSpan / 2 ) / 2 + out * 0.01 ).add( new THREE.Vector3( 0, spec.shaftRadius, 0 ) );
			const dir = new THREE.Vector3( ...( hint.top ?? [ 0, 1, 0.05 ] ) ).normalize();
			return { position: target.clone().addScaledVector( dir, hint.topDistance ?? 0.34 ), target };

		}

		const target = contact.clone().add( new THREE.Vector3( 0, spec.shaftRadius * 0.6, 0 ) );
		const d = hint.contact ?? [ 0.55, 0.32, 1 ]; // [inward (towards the bar centre), up, +Z]
		const dir = new THREE.Vector3( - out * d[ 0 ], d[ 1 ], d[ 2 ] ).normalize();
		return { position: target.clone().addScaledVector( dir, hint.contactDistance ?? 0.36 ), target };

	}

	_fitEnv() {

		if ( ! this.env || ! this.asset ) return;
		const box = this._bounds();
		const sphere = box.getBoundingSphere( new THREE.Sphere() );
		// rotation-invariant (turntable) sphere around the Y axis
		const c = box.getCenter( new THREE.Vector3() );
		sphere.center.set( 0, c.y, 0 );
		const rx = Math.max( Math.abs( box.min.x ), Math.abs( box.max.x ) );
		const rz = Math.max( Math.abs( box.min.z ), Math.abs( box.max.z ) );
		sphere.radius = Math.hypot( rx, rz, ( box.max.y - box.min.y ) / 2 );
		this.env.fit( sphere );

	}

	setTurntable( on ) {

		this.turntable = !! on;
		this._emit();

	}

	setFallback( on ) {

		this.fallback = !! on;
		if ( this.asset ) setFallbackMode( this.asset, this.fallback );
		if ( this.bar ) setFallbackMode( this.bar, this.fallback );
		this._emit();

	}

	/** Jump to a named view (front, side, three-quarter, top, closeup, or meta extras). */
	setView( name ) {

		if ( ! this.asset ) return;
		const rot = this.pivot.rotation.y;
		this.pivot.rotation.y = 0;
		const v = this.bar?.parent && FIT_VIEWS.includes( name ) ? this.fitView( name ) : computeView( name, this._bounds(), this.meta, this.camera );
		this.pivot.rotation.y = rot;
		this.camera.position.copy( v.position );
		this.controls.target.copy( v.target );
		this.camera.lookAt( v.target );
		this.controls.update();

	}

	/** Resolve once every shader program for the current scene is compiled. */
	async compile() {

		await this.renderer.compileAsync( this.scene, this.camera );

	}

	renderFrame( dt = 0 ) {

		if ( this.turntable && this.asset ) this.pivot.rotation.y += dt * this.turntableSpeed;
		if ( this.anim && dt > 0 ) this._stepAnim( dt );
		this.controls.update( dt );
		this.post.render();

	}

	start() {

		const loop = () => {

			this._raf = requestAnimationFrame( loop );
			this._timer.update();
			this.renderFrame( Math.min( this._timer.getDelta(), 0.1 ) );

		};

		loop();

	}

	stop() {

		cancelAnimationFrame( this._raf );

	}

	/** Render one frame synchronously and return the canvas as a PNG data URL. */
	capture() {

		this.renderFrame( 0 );
		return this.renderer.domElement.toDataURL( 'image/png' );

	}

}
