/**
 * Tune It Out's channels (docs/plans/2026-11-27-season-two-cards-design.md, section 4.3): the pictures and sounds the false stations on the plane tune into.
 *
 * PLACEHOLDERS. The card's channels are short clips the owner supplies (a segment of about 12 seconds, 360p, mono, as webm with an mp4 fallback, listed with their credits in
 * a `CREDITS.md` beside them). Until they arrive each channel is drawn on the screen's canvas and voiced by a generated loop (audio.ts), so the card ships and plays whole: color
 * bars and a tone, a test card and a beep, a weather map and a chord. A channel that has a `video` shows it in place of its drawing, but a clip's own sound is NOT BUILT: the video is muted, and the channel's `sound` stays the generated placeholder loop until the owner's clips arrive and the clip's audio is wired through the mixer.
 */

export interface Channel {
  readonly key: string;
  /** What the sound's caption says, in brackets; the screen's status says it too. */
  readonly caption: string;
  /** The key of the instance's sound slot this channel plays (`ui.sounds`). */
  readonly sound: string;
  /** The owner's clip, when it arrives: its sources, loaded only once the post is near the view. Picture only for now: the clip is muted (see the header). */
  readonly video?: { readonly webm: string; readonly mp4: string };
  /** The placeholder drawing, at `seconds` into the segment, over the whole of a `w` by `h` canvas. */
  readonly draw?: (g: CanvasRenderingContext2D, seconds: number, w: number, h: number) => void;
}

const BARS = ['#c8c8c8', '#c8c800', '#00c8c8', '#00c800', '#c800c8', '#c80000', '#0000c8'];

function bars(g: CanvasRenderingContext2D, _seconds: number, w: number, h: number): void {
  BARS.forEach((color, i) => { g.fillStyle = color; g.fillRect((i * w) / BARS.length, 0, w / BARS.length + 1, h * 0.75); });
  g.fillStyle = '#101010';
  g.fillRect(0, h * 0.75, w, h * 0.25);
  g.fillStyle = '#ffffff';
  g.font = `bold ${Math.max(12, Math.round(h / 12))}px monospace`;
  g.fillText('CH 3', 12, h * 0.9);
}

function testCard(g: CanvasRenderingContext2D, seconds: number, w: number, h: number): void {
  g.fillStyle = '#767676';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2;
  for (let x = 0; x <= w; x += 24) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  for (let y = 0; y <= h; y += 24) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  g.fillStyle = '#202020';
  g.beginPath();
  g.arc(w / 2, h / 2, Math.min(w, h) * 0.35, 0, Math.PI * 2);
  g.fill();
  /* The words blink white with the beep, once a second. */
  g.fillStyle = seconds % 1 < 0.2 ? '#ffffff' : '#cc0000';
  g.font = `bold ${Math.max(12, Math.round(Math.min(w / 14, h / 8)))}px sans-serif`;
  g.textAlign = 'center';
  g.fillText('PLEASE STAND BY', w / 2, h / 2 + 8);
  g.textAlign = 'left';
}

const FORECAST = 'LOCAL FORECAST · SCATTERED REACTIONS THIS AFTERNOON · CHANCE OF SPLATS 40% · ';

function weather(g: CanvasRenderingContext2D, seconds: number, w: number, h: number): void {
  g.fillStyle = '#123a8a';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#3a7a2a';
  g.beginPath();
  g.ellipse(w * 0.45, h * 0.5, w * 0.3, h * 0.3, 0.3, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffffff';
  g.font = `bold ${Math.max(12, Math.round(h / 10))}px sans-serif`;
  g.fillText('72°', w * 0.4, h * 0.45);
  g.fillStyle = '#000000';
  g.fillRect(0, h - 26, w, 26);
  g.fillStyle = '#ffee00';
  g.font = 'bold 15px sans-serif';
  const x = w - ((seconds * 80) % (w + 600));
  g.fillText(FORECAST + FORECAST, x, h - 8);
}

export const CHANNELS: readonly Channel[] = Object.freeze([
  { key: 'bars', caption: '[color bars: a steady tone]', sound: 'tuneItOut.bars', draw: bars },
  { key: 'card', caption: '[test card: a beep every second]', sound: 'tuneItOut.card', draw: testCard },
  { key: 'weather', caption: '[weather map: lounge music]', sound: 'tuneItOut.weather', draw: weather },
]);

/** The channel a station number plays: the list repeats round, so the setting's channels (up to six) are always something. */
export const channelAt = (i: number): Channel | undefined => CHANNELS[((i % CHANNELS.length) + CHANNELS.length) % CHANNELS.length];
