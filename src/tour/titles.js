// Tour titles: small, clean, upright sans serif over the live picture, never on a blank card.
// drawOverlay( ctx, t, o ) is a pure function of tour time. It returns a key: same key = same pixels.
export const FONT = 'Bahnschrift, "Segoe UI", Arial, sans-serif';
export const ACCENT = '#ff3b36';
const clamp01 = ( x ) => Math.min( 1, Math.max( 0, x ) );
const ease = ( x ) => { x = clamp01( x ); return x * x * x * ( x * ( x * 6 - 15 ) + 10 ); };
const env = ( t, a, b, fin = 0.5, fout = 0.5 ) => ease( ( t - a ) / fin ) * ( 1 - ease( ( t - b + fout ) / fout ) );

function spaced( ctx, text, x, y, gap ) {

	let w = 0;
	for ( const ch of text ) { ctx.fillText( ch, x + w, y ); w += ctx.measureText( ch ).width + gap; }
	return w - gap;

}

const widthOf = ( ctx, text, gap ) => [ ...text ].reduce( ( w, ch ) => w + ctx.measureText( ch ).width + gap, - gap );

/** items: [ { kind: 'title', t0, t1, sub } , { kind: 'zone', t0, t1, text } ]; burn: preview label or null */
export function drawOverlay( ctx, t, { items = [], burn = null, frame = 0, W, H } ) {

	const k = H / 1080, live = [];
	for ( const it of items ) { const a = env( t, it.t0, it.t1, it.fin ?? 0.5, it.fout ?? 0.5 ); if ( a > 0.002 ) live.push( { it, a: Math.round( a * 255 ) / 255 } ); }
	const key = live.map( ( { it, a } ) => `${it.kind}${it.t0}:${a}` ).join( '|' ) + ( burn ? `#${burn}${frame}` : '' );
	return { key, empty: ! key, draw() {

		ctx.clearRect( 0, 0, W, H );
		for ( const { it, a } of live ) {

			ctx.save();
			ctx.scale( k, k );
			ctx.globalAlpha = a;
			ctx.textBaseline = 'alphabetic';
			ctx.shadowColor = 'rgba(0,0,0,0.8)';
			ctx.shadowBlur = 22 * k;
			if ( it.kind === 'title' ) {

				const x = it.x ?? 112, y = it.y ?? 912;
				ctx.font = `700 118px ${FONT}`;
				ctx.fillStyle = '#f7f6f3';
				const w = spaced( ctx, 'GYM', x, y, 5 );
				ctx.fillStyle = ACCENT;
				spaced( ctx, '3D', x + w + 7, y, 5 );
				if ( it.sub ) { ctx.font = `600 30px ${FONT}`; ctx.fillStyle = '#f0efeb'; spaced( ctx, it.sub, x + 4, y + 54, 1.6 ); }

			} else {

				ctx.font = `600 30px ${FONT}`;
				const x = 112, y = 966, w = widthOf( ctx, it.text, 1.4 );
				ctx.fillStyle = ACCENT;
				ctx.fillRect( x, y - 40, 34, 4 );
				ctx.fillStyle = '#f7f6f3';
				spaced( ctx, it.text, x, y, 1.4, w );

			}

			ctx.restore();

		}

		if ( burn ) {

			const f = Math.round( frame ), s = `${burn}  ${String( Math.floor( f / 60 ) ).padStart( 2, '0' )}:${String( f % 60 ).padStart( 2, '0' )}  f${String( f ).padStart( 4, '0' )}`;
			ctx.save();
			ctx.scale( k, k );
			ctx.font = '600 28px Consolas, monospace';
			ctx.fillStyle = 'rgba(0,0,0,0.7)';
			ctx.fillRect( 20, 20, ctx.measureText( s ).width + 28, 46 );
			ctx.fillStyle = '#fff';
			ctx.textBaseline = 'middle';
			ctx.fillText( s, 34, 44 );
			ctx.restore();

		}

	} };

}
