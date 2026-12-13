/**
 * Tune It Out's dials, as numbers (docs/plans/2026-11-27-season-two-cards-design.md, section 4.1). The set has two dials, each a value from 0 to 1, over a hidden plane: the post is
 * a point on it, chosen at random for each reader, and a few false stations are other points. Fine tuning (x) owns the snow and vertical hold (y) owns the roll, each the farther
 * off from the station the fine tuning is nearest, so a reader can tell which dial is left whatever the other is. Both within the tolerance of the post lock it. Pure: no DOM, no
 * clock, and every roll of the dice is handed in.
 */

/** A point on the plane, or a pair of dial values: each from 0 to 1. */
export interface Plane { readonly x: number; readonly y: number }

/** The settings the falloffs and the lock read (`tuneItOut.*`, as a share of a dial's range). */
export interface TuneSettings { readonly snowWidth: number; readonly rollWidth: number; readonly tolerance: number; readonly channelWidth: number }

export interface Signal {
  /** What the picture is: the post, or the false channel (an index into the channels given) the fine tuning is nearest. */
  readonly on: 'post' | number;
  /** How thick the snow is, from 0 (clear) to 1. */
  readonly snow: number;
  /** How far off the hold is, from 0 (steady) to 1: the speed of the roll, and how torn the picture is. */
  readonly roll: number;
  /** Both dials are within the tolerance of the post. A channel never locks. */
  readonly locked: boolean;
}

/** How near a channel may sit to the post's station on the plane. */
export const MOVE_AWAY = 0.2;
/** A channel's pull against the post's, so that at the same distance the post is the stronger. */
const CHANNEL_PULL = 0.95;

/** A bell: 1 on the station and falling to 0 a few widths away. */
const bell = (d: number, w: number): number => Math.exp(-(d * d) / (2 * w * w));

const far = (a: Plane, b: Plane): boolean => Math.hypot(a.x - b.x, a.y - b.y) >= MOVE_AWAY;

/** What the dials show: the station the fine tuning is nearest decides the picture, and its snow and roll are the dials' distances from that station's. */
export function signal(dials: Plane, station: Plane, channels: readonly Plane[], s: TuneSettings): Signal {
  let on: 'post' | number = 'post';
  let best = bell(dials.x - station.x, s.snowWidth);
  let at = station;
  let wide = s.snowWidth;
  for (const [i, c] of channels.entries()) {
    const pull = bell(dials.x - c.x, s.channelWidth) * CHANNEL_PULL;
    if (pull > best) { best = pull; on = i; at = c; wide = s.channelWidth; }
  }
  const snow = 1 - bell(dials.x - at.x, wide);
  const roll = 1 - bell(dials.y - at.y, s.rollWidth);
  const locked = on === 'post' && Math.abs(dials.x - station.x) < s.tolerance && Math.abs(dials.y - station.y) < s.tolerance;
  return { on, snow, roll, locked };
}

/**
 * Where a channel goes when its segment ends and the signal slips: somewhere on the plane at least `MOVE_AWAY` from the post's station, so the dials are left on static and
 * a reader who was parked on a channel is never parked on the post. Dice that keep landing too near give way to the far side of the plane.
 */
export function slip(channel: Plane, station: Plane, random: () => number): Plane {
  for (let tries = 0; tries < 8; tries++) {
    const next = { x: random(), y: random() };
    if (far(next, station)) return next;
  }
  return { x: station.x >= 0.5 ? 0.1 : 0.9, y: channel.y };
}

/** A dial's value moved by `by`, held to its range. */
export const nudge = (value: number, by: number): number => Math.min(1, Math.max(0, value + by));

/** What a dial's pointer moved, as a share of its range: an angle moved (in radians, the short way round) over the turns the whole range is. */
export function turnedBy(before: number, after: number, turns: number): number {
  let d = after - before;
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return d / (2 * Math.PI) / turns;
}

/** A dial's knob in degrees: its value over the turns the range is. */
export const knobDegrees = (value: number, turns: number): number => value * turns * 360;

/**
 * Which picture of the knob's strip shows a knob turned `degrees` clockwise. The knob looks the same every 360 / flutes degrees, and the
 * strip holds `frames` pictures across one such span, the first at 0 degrees and each 360 / flutes / frames further round. The nearest
 * picture is taken, counted round into 0 to frames - 1 from either direction (adding frames before the last remainder
 * also leaves no -0).
 */
export const knobFrame = (degrees: number, flutes: number, frames: number): number => {
  const nearest = Math.round(degrees / (360 / flutes / frames));
  return ((nearest % frames) + frames) % frames;
};

/** Where the false stations go for a reader whose post is at `station`: each away from it, anywhere else on the plane. */
export const placeChannels = (n: number, station: Plane, random: () => number): Plane[] => Array.from({ length: n }, () => slip({ x: random(), y: random() }, station, random));

/**
 * A key for each of `n` stations, dealt from `keys` at random. A kept key that is still in `keys` stays where it was; the rest are dealt around them. While `keys` has at least `n` no key is dealt twice;
 * past that the list repeats round (every key once before any twice). A `keep` entry the library lost is dealt again. Pure: the dice are handed in.
 */
export function deal(n: number, keys: readonly string[], random: () => number, keep: readonly (string | undefined)[] = []): string[] {
  if (keys.length === 0 || n <= 0) return [];
  /* A kept key stays only where the library still has it, and a later repeat of one is dealt again while the library has a key to spare. */
  const spare = keys.length >= n;
  const out: (string | undefined)[] = Array.from({ length: n }, (_, i) => {
    const k = keep[i];
    if (k === undefined || !keys.includes(k)) return undefined;
    return spare && keep.indexOf(k) < i ? undefined : k;
  });
  /* The pile is every key not yet on the set (every key again once the set holds them all), so a repeat comes only after the whole library is used. */
  let pile: string[] = [];
  for (let i = 0; i < n; i++) {
    if (out[i] !== undefined) continue;
    if (pile.length === 0) {
      const held = new Set(out.filter((k): k is string => k !== undefined));
      pile = keys.filter((k) => !held.has(k));
      if (pile.length === 0) pile = [...keys];
    }
    const at = Math.min(pile.length - 1, Math.floor(random() * pile.length));
    out[i] = pile.splice(at, 1)[0];
  }
  return out as string[];
}

/** What a reader starts with: a station on the plane (in the middle four fifths), false channels away from it and a key dealt each from `keys`, and dials that are not already on it. */
export function fresh(random: () => number, channels: number, s: TuneSettings, keys: readonly string[] = []): { station: Plane; dials: Plane; channels: Plane[]; deal: string[] } {
  const station = { x: 0.1 + random() * 0.8, y: 0.1 + random() * 0.8 };
  const stations = placeChannels(channels, station, random);
  let dials = { x: random(), y: random() };
  for (let tries = 0; tries < 8 && signal(dials, station, stations, s).locked; tries++) dials = { x: random(), y: random() };
  if (signal(dials, station, stations, s).locked) dials = { x: station.x >= 0.5 ? 0.05 : 0.95, y: dials.y };
  return { station, dials, channels: stations, deal: deal(channels, keys, random) };
}

/** The snow's word for how thick it is, and the roll's for how far off the hold is. */
const snowWord = (snow: number): string => (snow < 0.08 ? 'clear' : snow < 0.3 ? 'light' : snow < 0.65 ? 'thick' : 'heavy');
const rollWord = (roll: number): string => (roll < 0.08 ? 'steady' : roll < 0.35 ? 'drifting' : 'rolling');

/**
 * What the set is showing, in words a reader and a screen reader can both use: the snow and the roll each named (so a reader knows which dial is left), "Another channel" while the
 * picture is a false station's and clear enough to see, and "Tuned in" once locked. A short status, never a sentence (the Lens's heading, `lens-words.ts`).
 */
export function stateWords(s: Signal): string {
  if (s.locked) return 'Tuned in';
  return `${snowText(s)}, ${rollText(s)}`;
}

/** What fine tuning is doing, in words: the snow, or "Another channel" while a false station's picture is clear enough to see. */
export const snowText = (s: Signal): string => (typeof s.on === 'number' && s.snow < 0.7 ? 'Another channel' : `Static ${snowWord(s.snow)}`);
/** What vertical hold is doing, in words. */
export const rollText = (s: Signal): string => `picture ${rollWord(s.roll)}`;

/** The set's numbers as the card reads them (`tuneItOut.*`, bounded by the card's `screenReads`). */
export interface Config extends TuneSettings {
  /** What one arrow press turns a dial, as a share of its range: never more than one and a half tolerances, so no press can jump the lock window. */
  readonly step: number;
  /** How many turns a dial's whole range is. */
  readonly turns: number;
  /** How many false stations are on the plane. */
  readonly channels: number;
  /** How long a channel plays before its signal slips. */
  readonly segmentMs: number;
  /** The most screens a second the picture rolls. */
  readonly mostRoll: number;
}

/** The numbers the card ships with (the instance's `cardSettings`, which a deployment may change); a setting the screen was not given is read as this. */
/** What an arrow turns a dial, as a share of its range, where the instance's settings give none (`tuneItOut.step`): e2e/tune-dial.ts turns the dials by it. */
export const DIAL_STEP = 0.008;
const FALLBACK: Config = { snowWidth: 0.18, rollWidth: 0.18, tolerance: 0.025, step: DIAL_STEP, turns: 1.5, channels: 3, channelWidth: 0.08, segmentMs: 12000, mostRoll: 2.2 };

export function settingsOf(cardSettings: Readonly<Record<string, number>>): Config {
  const read = (key: keyof Config): number => {
    const v = cardSettings[`tuneItOut.${key}`];
    return typeof v === 'number' && Number.isFinite(v) ? v : FALLBACK[key];
  };
  return { snowWidth: read('snowWidth'), rollWidth: read('rollWidth'), tolerance: read('tolerance'), step: Math.min(read('step'), 1.5 * read('tolerance')), turns: read('turns'), channels: Math.round(read('channels')), channelWidth: read('channelWidth'), segmentMs: read('segmentMs'), mostRoll: read('mostRoll') };
}

/** The roll as the lock catches it: from where it was (a share of a screen) to a whole one, passing it a little and settling, over `t` from 0 to 1. */
export function catchRoll(from: number, t: number): number {
  const c1 = 1.7;
  const x = Math.min(1, Math.max(0, t)) - 1;
  return from + (1 - from) * (1 + (c1 + 1) * x * x * x + c1 * x * x);
}
