/**
 * Tune It Out's channels (docs/plans/2026-11-27-season-two-cards-design.md, section 4.3; docs/plans/2026-11-29-tune-it-out-clips-design.md, section 4): the pictures and sounds the false stations on the plane tune into.
 *
 * The library is the owner's clips: each a row in `clips/clips.json` with its `.webm`, `.mp4` and, where it has one, `.srt` beside it (`library.ts` reads them), listed with their credits in a `CREDITS.md`. A clip's sound and
 * subtitles are its element's, mixed by the set (Cover.tsx); a clip channel has no generated `sound`. Until a first clip is added, the PLACEHOLDERS are the library: each channel drawn on the screen's canvas and voiced by a
 * generated loop (audio.ts), so the card ships and plays whole: color bars and a tone, a test card and a beep, a weather map and a chord. Each reader is dealt a key for each station from the whole library (tuning.ts's `deal`).
 */

import { MANIFEST, URLS } from './library.ts';

export interface Channel {
  readonly key: string;
  /** What the sound's caption says, in brackets; the screen's status says it too. */
  readonly caption: string;
  /** The key of the instance's sound slot a drawn channel plays (`ui.sounds`). A clip has none: its sound is its element's. */
  readonly sound?: string;
  /** The owner's clip: its sources, loaded only once the post is near the view, and its subtitles where it has them. */
  readonly clip?: { readonly webm: string; readonly mp4: string; readonly srt?: string };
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

/** The channels the files and the manifest make, in the manifest's order: a row whose two files did not arrive (a build check holds this to never happening) is left out. */
export function clipChannels(rows: readonly { readonly key: string; readonly caption: string }[], urls: Readonly<Record<string, string>>): Channel[] {
  const out: Channel[] = [];
  for (const { key, caption } of rows) {
    const webm = urls[`./clips/${key}.webm`];
    const mp4 = urls[`./clips/${key}.mp4`];
    const srt = urls[`./clips/${key}.srt`];
    if (webm === undefined || mp4 === undefined) continue;
    out.push({ key, caption, clip: srt === undefined ? { webm, mp4 } : { webm, mp4, srt } });
  }
  return out;
}

const CLIPS = clipChannels(MANIFEST, URLS);

/** What a reader can be dealt: the owner's clips when there is at least one, else the drawn placeholders. */
export const LIBRARY: readonly Channel[] = CLIPS.length > 0 ? Object.freeze(CLIPS) : CHANNELS;

/** The channel a dealt key names, or nothing where the library no longer has it (a clip taken out since the reader's set was kept). */
export const channelOf = (key: string | undefined): Channel | undefined => (key === undefined ? undefined : LIBRARY.find((c) => c.key === key));
