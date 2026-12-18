// 2D compositing for the demo reel: the WebGL frame, then the piece label, title / end cards and the
// preview burn-in, drawn with Canvas2D in plain bold UPRIGHT type (never italic). Pure function of
// the frame number, like everything else in the reel.
import { beatFrame } from './beats.js';

export const FONT = '"DemoType", Bahnschrift, "Segoe UI", Arial, sans-serif';
export const ACCENT = '#d7ff3c';
const clamp01 = ( x ) => Math.min( 1, Math.max( 0, x ) );
const easeOut = ( x ) => 1 - ( 1 - clamp01( x ) ) ** 3;

export async function loadFonts() {

	await Promise.all( [ '700 40px', '600 30px', '700 200px' ].map( ( s ) => document.fonts.load( `${s} ${FONT}` ).catch( () => null ) ) );

}

/** Spaced uppercase text (letterSpacing in px) drawn left-aligned at x; returns the width. */
function spaced( ctx, text, x, y, spacing, draw = true ) {

	let w = 0;
	for ( const ch of text ) {

		if ( draw ) ctx.fillText( ch, x + w, y );
		w += ctx.measureText( ch ).width + spacing;

	}

	return w - spacing;

}

/** Piece label, bottom left. A shared group label (`group`) stays put while its suffix swaps per shot. */
function label( ctx, text, group, n, f0, fps, W, H ) {

	const a = easeOut( ( n - f0 ) / ( 0.16 * fps ) );
	if ( a <= 0 ) return;
	const x = 84 - ( 1 - a ) * 26, y = H - 84;
	ctx.save();
	ctx.globalAlpha = a;
	ctx.font = `700 40px ${FONT}`;
	ctx.textBaseline = 'alphabetic';
	const head = group ? `${group.toUpperCase()} ` : '';
	const tail = text.toUpperCase();
	const wh = head ? spaced( ctx, head, 0, 0, 2.4, false ) + 10 : 0;
	const tw = wh + spaced( ctx, tail, 0, 0, 2.4, false );
	const padX = 22, h = 64;
	ctx.fillStyle = 'rgba(11, 12, 13, 0.78)';
	ctx.fillRect( x, y - h, tw + padX * 2 + 8, h );
	ctx.fillStyle = ACCENT;
	ctx.fillRect( x, y - h, 8, h );
	ctx.fillStyle = '#f4f3ef';
	if ( head ) spaced( ctx, head, x + 8 + padX, y - 19, 2.4 );
	ctx.fillStyle = head ? ACCENT : '#f4f3ef';
	spaced( ctx, tail, x + 8 + padX + wh, y - 19, 2.4 );
	ctx.restore();

}

/** Small name tags under the pieces of a line-up (cur.tags: centre x, top y in px). */
function tags( ctx, list, a, W, H ) {

	ctx.save();
	ctx.globalAlpha = a;
	ctx.font = `700 26px ${FONT}`;
	ctx.textBaseline = 'alphabetic';
	for ( const t of list ) {

		const s = t.text.toUpperCase(), w = spaced( ctx, s, 0, 0, 1.6, false ), bw = w + 32;
		const x = Math.min( W - bw - 24, Math.max( 24, t.x - bw / 2 ) ), y = Math.min( H - 206, t.y );
		ctx.fillStyle = 'rgba(11, 12, 13, 0.78)';
		ctx.fillRect( x, y, bw, 42 );
		ctx.fillStyle = ACCENT;
		ctx.fillRect( x, y, 5, 42 );
		ctx.fillStyle = '#f4f3ef';
		spaced( ctx, s, x + 18, y + 30, 1.6 );

	}

	ctx.restore();

}

function card( ctx, c, n, fps, W, H ) {

	const k = n - c.f0;
	const a = c.slam ? easeOut( k / 5 ) : easeOut( k / ( 0.25 * fps ) );
	if ( a <= 0 ) return;
	const pop = c.slam ? 1 + 0.12 * ( 1 - easeOut( k / 9 ) ) : 1;
	ctx.save();
	// scrim so the type reads on the pale studio cove as well as the dark gym
	const g = ctx.createRadialGradient( W / 2, H * ( c.y ?? 0.5 ), 40, W / 2, H * ( c.y ?? 0.5 ), W * 0.62 );
	g.addColorStop( 0, `rgba(8, 9, 10, ${0.5 * a})` );
	g.addColorStop( 1, `rgba(8, 9, 10, ${0.14 * a})` );
	ctx.fillStyle = g;
	ctx.fillRect( 0, 0, W, H );
	ctx.globalAlpha = a;
	const cy = H * ( c.y ?? 0.5 ); // card centre line (the end card sits high, over a piece framed low)
	ctx.translate( W / 2, cy - 30 );
	ctx.scale( pop, pop );
	ctx.font = `700 210px ${FONT}`;
	ctx.textBaseline = 'alphabetic';
	const [ head, tail ] = [ c.text.replace( /3D$/i, '' ), /3D$/i.test( c.text ) ? '3D' : '' ];
	const wHead = spaced( ctx, head, 0, 0, 6, false ), wTail = tail ? spaced( ctx, tail, 0, 0, 6, false ) + 6 : 0;
	const x0 = - ( wHead + wTail ) / 2;
	ctx.shadowColor = 'rgba(0,0,0,0.45)';
	ctx.shadowBlur = 30;
	ctx.fillStyle = '#f6f5f1';
	spaced( ctx, head, x0, 70, 6 );
	if ( tail ) {

		ctx.fillStyle = ACCENT;
		spaced( ctx, tail, x0 + wHead + 6, 70, 6 );

	}

	ctx.restore();
	// sub line comes in one beat later
	const sa = easeOut( ( n - c.subF ) / ( 0.18 * fps ) );
	if ( c.sub && sa > 0 ) {

		ctx.save();
		ctx.globalAlpha = sa * a;
		ctx.font = `600 34px ${FONT}`;
		ctx.fillStyle = '#e9e8e3';
		ctx.shadowColor = 'rgba(0,0,0,0.5)';
		ctx.shadowBlur = 16;
		const s = c.sub.toUpperCase();
		const w = spaced( ctx, s, 0, 0, 7, false );
		spaced( ctx, s, W / 2 - w / 2, cy + 110 + ( 1 - sa ) * 14, 7 );
		ctx.restore();

	}

}

export function burnIn( ctx, text ) {

	ctx.save();
	ctx.font = '600 26px Consolas, "Cascadia Mono", monospace';
	const w = ctx.measureText( text ).width;
	ctx.fillStyle = 'rgba(0,0,0,0.72)';
	ctx.fillRect( 18, 18, w + 24, 42 );
	ctx.fillStyle = '#ffffff';
	ctx.textBaseline = 'middle';
	ctx.fillText( text, 30, 40 );
	ctx.restore();

}

/** Draw frame n: the rendered canvas, then label, cards and the burn-in. */
export function composite( ctx, glCanvas, { reel, n, shot, cur, burn, W, H } ) {

	ctx.drawImage( glCanvas, 0, 0, W, H );
	const { grid, fps } = reel;
	if ( shot.kind === 'scene' && cur?.tags?.length ) tags( ctx, cur.tags, easeOut( ( n - shot.f0 + 2 ) / ( 0.12 * fps ) ), W, H );
	const cardOn = reel.cards.find( ( c ) => n >= c.f0 && n < c.f1 );
	if ( shot.label && ( ! cardOn || cardOn.keepLabel ) ) {

		// a run of shots sharing labelGroup animates in once (from the run's first shot); the suffix just swaps
		const i = reel.shots.indexOf( shot );
		let first = shot;
		if ( shot.labelGroup ) for ( let k = i - 1; k >= 0 && reel.shots[ k ].labelGroup === shot.labelGroup; k -- ) first = reel.shots[ k ];
		const f0 = Math.max( first.f0, beatFrame( grid, first.at + ( first.labelAt ?? 0 ), fps ) );
		if ( n >= f0 ) label( ctx, shot.label, shot.labelGroup ?? null, n, f0, fps, W, H );

	}

	if ( cardOn ) card( ctx, cardOn, n, fps, W, H );
	if ( burn ) burnIn( ctx, `${shot.id} ${burn}` );

}
