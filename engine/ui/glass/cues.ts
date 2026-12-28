/**
 * The glass's cue tables: every sound the glass can ask an instance for, the voice each plays in, what it varies by, and how an
 * instance's map of names to sound keys is read. The glass asks an instance for both tables, `GLASS_CUES` (the interface's sounds) and
 * `FILL_CUES` (the ticks an entrance's fills play, below), through the same map. Pure: no React and no audio import; the mixer and the hook sit beside it.
 */
import type { FillKind } from './entrance.ts';

/** Every sound the glass can ask an instance for, in this order. */
export const GLASS_CUES = [
  'react.press', 'react.tick', 'react.undo', 'react.land', 'picker.open', 'picker.close',
  'menu.open', 'menu.back', 'tab.major', 'tab.minor', 'pane.screen', 'pane.strip',
  'dialog.open', 'dialog.close', 'dialog.confirm', 'btn.primary', 'btn.secondary', 'btn.quiet',
  'dead', 'toggle.on', 'toggle.off', 'step', 'toast', 'refusal', 'pane.open', 'pane.close',
  'card.arm', 'card.disarm', 'link',
] as const;
export type GlassCue = (typeof GLASS_CUES)[number];
export type CueVoice = 'hand' | 'pane' | 'event';

/** What a cue may vary by. Each cue reads only the fields the table gives it and ignores the rest. */
export interface CueVariant {
  readonly quadrant?: string;
  readonly step?: number;
  readonly feel?: 'smooth' | 'snappy' | null;
  readonly side?: 'left' | 'right';
  /** A card's flavor, read by `card.arm` alone. An empty flavor is none. */
  readonly flavor?: string;
}

/** What to hand the mixer for one cue. */
export interface CuePlay {
  readonly key: string;
  readonly group: string;
  readonly voices: number;
  readonly fadeMs: number;
  readonly lateMs: number;
  readonly captioned: boolean;
}

const EVENT_CUES: ReadonlySet<GlassCue> = new Set(['react.tick', 'react.land', 'toast', 'refusal']);
const PANE_CUES: ReadonlySet<GlassCue> = new Set(['menu.back', 'pane.screen', 'pane.strip', 'dialog.close', 'pane.close']);

export const voiceOf = (cue: GlassCue): CueVoice => (EVENT_CUES.has(cue) ? 'event' : PANE_CUES.has(cue) ? 'pane' : 'hand');

const VOICES: Readonly<Record<CueVoice, Omit<CuePlay, 'key'>>> = {
  hand: { group: 'glass.hand', voices: 1, fadeMs: 40, lateMs: 120, captioned: false },
  pane: { group: 'glass.pane', voices: 1, fadeMs: 60, lateMs: 250, captioned: false },
  event: { group: 'glass.event', voices: 4, fadeMs: 0, lateMs: 250, captioned: true },
};

type Reads = 'quadrant' | 'step' | 'feel' | 'feel-side' | 'flavor' | 'nothing';
const readsOf = (cue: GlassCue): Reads => {
  switch (cue) {
    case 'react.press': case 'react.land': return 'quadrant';
    case 'react.tick': case 'tab.major': case 'tab.minor': case 'step': return 'step';
    case 'dialog.open': case 'dialog.close': case 'pane.open': case 'pane.close': return 'feel';
    case 'pane.screen': case 'pane.strip': return 'feel-side';
    case 'card.arm': return 'flavor';
    default: return 'nothing';
  }
};

/** The usable step of a variant: a finite number at or above 0, floored; otherwise null. */
const stepOf = (variant: CueVariant | undefined): number | null => {
  const s = variant?.step;
  return typeof s === 'number' && Number.isFinite(s) && s >= 0 ? Math.floor(s) : null;
};

/** The varied name a cue is first asked for by: the cue's own name where it does not vary or its field is absent. */
export const cueName = (cue: GlassCue, variant?: CueVariant): string => {
  switch (readsOf(cue)) {
    case 'quadrant': return variant?.quadrant ? `${cue}:${variant.quadrant}` : cue;
    case 'step': { const n = stepOf(variant); return n === null ? cue : `${cue}:${n}`; }
    case 'flavor': return variant?.flavor ? `${cue}:${variant.flavor}` : cue;
    case 'feel': return `${cue}:${variant?.feel ?? 'still'}`;
    case 'feel-side': return `${cue}:${variant?.feel ?? 'still'}:${variant?.side ?? 'right'}`;
    default: return cue;
  }
};

const named = (cues: Readonly<Record<string, string>>, name: string): string | null => {
  if (!Object.prototype.hasOwnProperty.call(cues, name)) return null;
  const v = cues[name];
  return typeof v === 'string' && v !== '' ? v : null;
};

/** The key of the highest named `name:m` for m from 0 up to `n`, else the bare `name`, else null; the walk is bounded by the names the map holds, not by n. */
const stepped = (cues: Readonly<Record<string, string>>, name: string, n: number): string | null => {
  let best = -1;
  for (const k of Object.keys(cues)) {
    if (!k.startsWith(`${name}:`)) continue;
    const tail = k.slice(name.length + 1);
    if (!/^(0|[1-9][0-9]*)$/.test(tail)) continue;
    const m = Number(tail);
    if (m <= n && m > best && named(cues, k) !== null) best = m;
  }
  return best >= 0 ? named(cues, `${name}:${best}`) : named(cues, name);
};

/** The play for a cue from an instance's map of names to sound keys, or null where the map names nothing for it. */
export const cuePlay = (cues: Readonly<Record<string, string>> | undefined, cue: GlassCue, variant?: CueVariant): CuePlay | null => {
  if (!cues) return null;
  let key: string | null = null;
  const n = readsOf(cue) === 'step' ? stepOf(variant) : null;
  if (n !== null) key = stepped(cues, cue, n);
  else key = named(cues, cueName(cue, variant)) ?? named(cues, cue);
  if (key === null) return null;
  return { key, ...VOICES[voiceOf(cue)] };
};

/** The ticks still ahead of a held reaction due in `dueInMs` milliseconds, soonest first. */
export const graceTicks = (dueInMs: number): readonly { readonly inMs: number; readonly step: number }[] => {
  const out: { inMs: number; step: number }[] = [];
  for (const left of [3, 2, 1]) {
    const inMs = dueInMs - left * 1000;
    if (inMs > 0) out.push({ inMs, step: 4 - left });
  }
  return out;
};

/** The landing stamp's length by feel, the point in it where it hits, and the air a landing sound opens with before its own hit. */
export const STAMP_MS = { smooth: 720, snappy: 480 } as const;
export const STAMP_IMPACT = 0.32;
export const LAND_LEAD_MS = 150;

/** How long after the stamp starts to start the landing sound, in whole milliseconds, so the two hits meet. */
export const landDelay = (feel: 'smooth' | 'snappy' | null, pickerExitMs: number): number =>
  feel === null ? 0 : Math.round(Math.max(0, STAMP_MS[feel] * STAMP_IMPACT - LAND_LEAD_MS)) + pickerExitMs;

/** The sounds an entrance's fills ask an instance for, by the fill's kind (entrance.ts `FillKind`). Not in `GLASS_CUES`: they are a table of their own. */
export const FILL_CUES = ['fill.text', 'fill.set', 'fill.count'] as const;
export type FillCue = (typeof FILL_CUES)[number];

/** How late, in milliseconds, a fill may be asked for and still sound: a tick later than this is dropped, never played late. */
export const FILL_LATE_MS = 60;
/** The one voice every fill plays in: a few at once, never faded, dropped when late, and never captioned (a tick is texture under the pane). */
const FILL_VOICE: Omit<CuePlay, 'key'> = { group: 'glass.fill', voices: 3, fadeMs: 0, lateMs: FILL_LATE_MS, captioned: false };

/** The play for one fill from an instance's map: the highest named `fill.<kind>:m` for m from 0 to `step`, else the bare `fill.<kind>`, else null. */
export const fillPlay = (cues: Readonly<Record<string, string>> | undefined, kind: FillKind, step: number): CuePlay | null => {
  if (!cues) return null;
  const n = stepOf({ step });
  const key = n === null ? named(cues, `fill.${kind}`) : stepped(cues, `fill.${kind}`, n);
  return key === null ? null : { key, ...FILL_VOICE };
};
