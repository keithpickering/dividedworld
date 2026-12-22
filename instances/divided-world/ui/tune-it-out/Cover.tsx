/**
 * Tune It Out's row cover (docs/plans/2026-11-27-season-two-cards-design.md, section 4; the plan's Task 10): what the engine mounts over a post's whole row (a thread's post, the ORIGIN box, the front door, a moment), the postbit
 * included, while a play of the card is shut for this reader (engine/ui/thread/cover.tsx). The row is an old TV tuned to static: its screen is a picture of the post at the row's
 * own size, snowed by one dial and rolled by the other, with the set's two dials and a Tuned lamp beside it (under it on a phone). Both dials within tolerance of the reader's own
 * hidden station lock it: the reader is released from the play on every device, the picture becomes the post in a short reveal, and the engine's cover opens.
 *
 * Between the dials and the post are a few false stations, other channels with their own pictures and sounds; a drawn channel plays its segment and then slips, and a clip plays to its end (its own sound, routed through the mixer). The hiss swells as the
 * post comes into view and follows the static as it is drawn, and a channel's sound is mixed against it, as its picture is. Nothing runs or loads for a post that is not near the view.
 *
 * A channel's picture rolls with the hold exactly as the post's does (docs/plans/2026-11-29-tune-it-out-channel-roll-design.md): it stands in a strip (`.dw-tune-chan-roll`) of two screen-high frames with the same 18px bar between them, scrolled by the
 * same `roll` as the post's box, so the two wrap alike. The first frame holds the live picture (the drawn channel's canvas, or the clip's video, with the subtitles); the second holds a copy of it, since a video or a canvas cannot stand in two places:
 * a second canvas that is drawn from the first (or from the video, cropped as `object-fit: cover` crops it) at each frame, and a second subtitle box that is written with the first. The strip is out of the way, and nothing is copied, while no channel shows.
 *
 * On the post's own station the screen shows the row as it is under the set, its effects and a cover shut under this one included (row-picture.ts; issue #2396), and at the fade the picture is taken away and the row itself is what the
 * set fades from, so nothing is swapped when the set goes.
 *
 * The reader's station, dials, channels and dealt keys are theirs alone, in their browser (`readerMemory`); nothing is sent until the lock, which is the reader's own release. A reader already
 * released is never covered. Reduced motion shows the snow as a still pattern that thins and the hold as a tear line that straightens, and the reveal as a crossfade.
 */
import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSound } from '../../../../engine/ui/audio/sound.ts';
import type { LoopHandle } from '../../../../engine/ui/audio/mixer.ts';
import { areaOfRow, rowOf } from '../../../../engine/ui/cards/body.ts';
import { readerMemory, type ReaderMemory } from '../../../../engine/ui/cards/reader-memory.ts';
import type { CardPlay, CoverProps, RowCover } from '../../../../engine/ui/cards/types.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { useCovered } from '../../../../engine/ui/thread/cover.tsx';
import { useFeel } from '../../../../engine/ui/glass/motion.ts';
import { channelOf, LIBRARY } from './channels.ts';
import { cueAt, parseSrt, type Cue } from './srt.ts';
import { Dial } from './Dial.tsx';
import { NOISE, noiseFrames } from './noise.ts';
import { coverCrop } from './picture.ts';
import { pictureOf, type RowPicture } from './row-picture.ts';
import { dialTurned, setSetWords } from './status.ts';
import { catchRoll, deal, fresh, nudge, placeChannels, rollText, settingsOf, signal, slip, snowText, stateWords, type Config, type Plane } from './tuning.ts';
import art from './art/manifest.json';
import './tune-it-out.css';

/** The reveal at the lock (design section 4.2): the roll catches with a bounce, the picture gives a degauss wobble, then the frame and dials fade away. */
export const CATCH_MS = 350;
export const DEGAUSS_MS = 450;
export const FADE_MS = 600;
export const REVEAL_MS = CATCH_MS + DEGAUSS_MS + FADE_MS;
/** How long the snow surges when a channel's signal slips. */
const SURGE_MS = 900;
/** A channel is watched, and its segment runs out, only while its picture is clear enough to follow. */
const WATCHING = 0.6;
/** The width a drawn channel's canvas is capped at, whatever the post's size: it is stretched over the screen. */
const CHANNEL_CANVAS_W = 480;
/** The black bar between a roll's two copies, in px (the CSS's `.dw-tune-blank` height is the same): the post's roll and the channel's wrap over the same distance plus this. */
const BAR = 18;

/** Under reduced motion no frames run, so this is how often the still picture is brought up to the row: an effect's code may load, and its ink be drawn, after the set came up. */
export const STILL_MS = 500;

/** How long a run of turns waits, with no more, before it is written to the browser. */
const KEEP_MS = 250;

/** The snow's frames as images, made once for the page from the shared pixels (`noiseFrames`): an image holds no canvas, so any set's snow canvas may draw it. */
let snowImages: ImageData[] | null = null;
function imagesOf(g: CanvasRenderingContext2D): ImageData[] {
  snowImages ??= noiseFrames().map((f) => { const im = g.createImageData(NOISE.w, NOISE.h); im.data.set(f); return im; });
  return snowImages;
}

/** A clip's subtitles, fetched and parsed once a page for each file: a same-origin static file. A file with a fault, or one that cannot be had, has no cues, and nothing is thrown. */
const SUBTITLES = new Map<string, Promise<Cue[]>>();
function cuesOf(url: string): Promise<Cue[]> {
  let p = SUBTITLES.get(url);
  if (!p) {
    p = (async () => {
      const res = await fetch(url);
      if (!res.ok) throw new Error('no subtitles');
      const { cues, faults } = parseSrt(await res.text());
      return faults.length === 0 ? cues : [];
    })().catch(() => { SUBTITLES.delete(url); return []; });
    SUBTITLES.set(url, p);
  }
  return p;
}

/** What a reader keeps of their set: where the post is on the plane, where their dials are, where the false stations are, and which library key each station plays. */
interface Kept { station: Plane; dials: Plane; channels: Plane[]; deal: string[] }
const KEYS = LIBRARY.map((c) => c.key);
const isUnit = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1;
const isPlane = (v: unknown): v is Plane => typeof v === 'object' && v !== null && isUnit((v as Plane).x) && isUnit((v as Plane).y);
function parseKept(raw: unknown): Kept | null {
  const r = raw as Partial<Kept> | null;
  if (typeof r !== 'object' || r === null || !isPlane(r.station) || !isPlane(r.dials) || !Array.isArray(r.channels) || !r.channels.every(isPlane)) return null;
  /* A set kept before clips has no deal: it is accepted as it is, so the reader keeps their dials, and startOf deals it. */
  /* A key that is not a string is mapped to '' (the library has none, so deal redeals it) and never dropped, which would shift later keys onto the wrong stations. */
  const dealt = Array.isArray(r.deal) ? r.deal.map((k) => (typeof k === 'string' ? k : '')) : [];
  return { station: r.station, dials: r.dials, channels: r.channels, deal: dealt };
}

/** The key a slipping station is dealt: one not on the set where the library has a spare, else any but its own, else its own. */
function redeal(k: Kept, i: number, random: () => number): string {
  const own = k.deal[i];
  const pick = (from: string[]): string | undefined => from[Math.min(from.length - 1, Math.floor(random() * from.length))];
  return pick(KEYS.filter((key) => !k.deal.includes(key))) ?? pick(KEYS.filter((key) => key !== own)) ?? own ?? '';
}

/** The reader's set: what they kept, with the false stations laid again if the instance now has a different number of them, or a fresh one. */
function startOf(kept: Kept | null, cfg: Config, random: () => number): Kept {
  if (!kept) return fresh(random, cfg.channels, cfg, KEYS);
  const channels = kept.channels.length === cfg.channels ? kept.channels : placeChannels(cfg.channels, kept.station, random);
  /* What is missing, or no longer in the library, is dealt; what is kept stays. */
  const dealt = deal(cfg.channels, KEYS, random, kept.deal);
  const same = channels === kept.channels && dealt.length === kept.deal.length && dealt.every((k, i) => k === kept.deal[i]);
  return same ? kept : { ...kept, channels, deal: dealt };
}

/** A moment's memory: nothing is had from it and nothing put in it reaches the reader's live set. */
const FORGETS: ReaderMemory<Kept> = { get: () => null, set: () => {}, clear: () => {} };

type Phase = 'tuning' | 'catch' | 'degauss' | 'fade' | 'open';

export function TuneItOutCover({ plays, cover, released, release, moment, settling }: CoverProps) {
  const play = plays[0];
  if (!play) return null;
  return <TvSet key={play.id} play={play} cover={cover} released={released?.has(play.id) === true} release={release} forgets={moment === true} settling={settling} />;
}

/**
 * Where each dial and the lamp stand on the plate, as the custom properties the stylesheet places them by (`--dw-v-*` for the plate beside the screen, `--dw-h-*` for the one under it, which the 600px query swaps in).
 * The manifest gives a place in units from the plate's middle, y up, and units are CSS pixels; a place is written as the offset of its box's corner from the plate's, which the stylesheet's `translate` applies.
 * It is worked out when the set is drawn, not when the module loads, so a test of the drawn set is a test of the sums.
 */
function spot(frame: readonly number[], [x, y]: readonly number[], box: number): string {
  return `${frame[0]! / 2 + x! - box / 2}px ${frame[1]! / 2 - y! - box / 2}px`;
}
function plates(): CSSProperties {
  return Object.fromEntries((['v', 'h'] as const).flatMap((k) => {
    const plate = art.plates[k];
    return [
      [`--dw-${k}-width`, `${plate.frame[0]}px`], [`--dw-${k}-height`, `${plate.frame[1]}px`],
      [`--dw-${k}-a`, spot(plate.frame, plate.knobs[0]!, art.knob.box)], [`--dw-${k}-b`, spot(plate.frame, plate.knobs[1]!, art.knob.box)], [`--dw-${k}-lamp`, spot(plate.frame, plate.lamp, art.lamp.box)],
    ];
  }));
}

/**
 * The set itself, over the row's own cells (the row is `rowOf` the set's element: a thread's `.kb-act-grid`, the ORIGIN box's `.kb-origin-row`, the front door's and a moment's), at the row's width.
 * `forgets`: a moment's set (`CoverProps.moment`) starts as the play landed, on static, and nothing done in it is kept or sent: it neither reads nor writes the reader's memory of the live set (else a
 * reader who tuned the post in would find the moment's set already on their station, locking at once), and its lock releases nothing. It sounds as a live set does, since a moment's effects sound as on a live post
 * (docs/plans/2026-11-16-playable-moments-design.md, section 8).
 */
export function TvSet({ play, cover, released, release, settling, forgets = false }: { readonly play: CardPlay; readonly cover: RowCover; readonly released: boolean; readonly release: CoverProps['release']; readonly settling: CoverProps['settling']; readonly forgets?: boolean }) {
  const { settings, chance } = useKayfa();
  const cfg = useMemo(() => settingsOf(settings.cardSettings), [settings.cardSettings]);
  const reduced = useFeel() === null;
  /* Under another card's shut cover the set stands at rest (`CardUi.Cover`): it is never near, and nothing it was left on locks. */
  const covered = useCovered();
  const memory = useMemo(() => (forgets ? FORGETS : readerMemory(play.id, parseKept)), [play.id, forgets]);
  /* A reader released when the set mounts is never covered; one released by this set's own lock stays to finish the reveal. */
  const through = useRef(released).current;
  const [kept, setKept] = useState<Kept>(() => startOf(memory.get(), cfg, chance.random));
  const [phase, setPhase] = useState<Phase>('tuning');
  const [surge, setSurge] = useState(false);
  const [view, setView] = useState(0);
  const [near, setNear] = useState(false);
  const sig = signal(kept.dials, kept.station, kept.channels, cfg);
  const tuning = phase === 'tuning';
  const on = typeof sig.on === 'number' ? channelOf(kept.deal[sig.on]) : undefined;

  const root = useRef<HTMLDivElement>(null);
  const pic = useRef<HTMLDivElement>(null);
  /* The box the roll scrolls (not a transform or a style: the roll is time, and the markup holds no clock). */
  const rollBox = useRef<HTMLDivElement>(null);
  const snow = useRef<HTMLCanvasElement>(null);
  const chan = useRef<HTMLCanvasElement>(null);
  /* The channel's strip, scrolled by the same roll as the post's box, and the second frame's canvas that the first frame's picture is copied to, so the strip wraps. */
  const chanRoll = useRef<HTMLDivElement>(null);
  const chanCopy = useRef<HTMLCanvasElement>(null);
  const timers = useRef(new globalThis.Set<ReturnType<typeof setTimeout>>());
  /* A timer is forgotten when it fires, so the list holds only those still to come. */
  const later = (ms: number, run: () => void): void => {
    const t = setTimeout(() => { timers.current.delete(t); run(); }, ms);
    timers.current.add(t);
  };
  /* The latest of what the timers and the frame loop read, so each is made once. */
  const live = useRef<{ cover: RowCover; release: CoverProps['release']; sig: ReturnType<typeof signal>; phase: Phase; surge: boolean; cfg: Config; on: ReturnType<typeof channelOf>; kept: Kept; showCue: () => void; strip: 'chan' | 'clip' | null; shows: boolean }>({ cover, release, sig, phase, surge, cfg, on, kept, showCue: () => {}, strip: null, shows: false });
  live.current = { cover, release, sig, phase, surge, cfg, on, kept, showCue: live.current.showCue, strip: live.current.strip, shows: live.current.shows };
  /* What the frame loop measured when the picture was made, so it reads no layout at a frame. */
  const size = useRef({ row: 0, screen: 0, canvasW: CHANNEL_CANVAS_W, canvasH: CHANNEL_CANVAS_W / 2 });
  const chanCtx = useRef<CanvasRenderingContext2D | null>(null);
  const sound = useSound();
  const heard = useRef(sound);
  heard.current = sound;

  /* Kept as it is made: the dials, and the station and channels the first time. */
  const written = useRef<Kept | null>(null);
  useEffect(() => {
    if (through) return;
    if (written.current === null) { memory.set(kept); written.current = kept; return; }
    const t = setTimeout(() => { memory.set(kept); written.current = kept; }, KEEP_MS);
    return () => clearTimeout(t);
  }, [kept, memory, through]);
  /* What a run of turns has not yet written is written as the set goes. */
  useEffect(() => () => { if (!through && written.current !== live.current.kept) memory.set(live.current.kept); }, [memory, through]);
  useLayoutEffect(() => { if (through) live.current.cover.open(); }, [through]);
  useEffect(() => () => { for (const t of timers.current) clearTimeout(t); }, []);

  /* The row is given the set's room: a TV needs a screen and its dials, whatever the post's length. */
  /* The set is busy (CoverProps.settling) from the commit that gives the row its room until the row's size has been reported with it: the observer's report comes after the frame's layout, so the box the row
     is in has grown with it by then, and a test (or a reader) that looks sooner reads a row the set has not yet taken its place in. Every way out says it is done: no observer to wait for, the set going away, a reader released. */
  useLayoutEffect(() => {
    const grid = root.current ? rowOf(root.current) : null;
    if (!grid || through) return;
    grid.setAttribute('data-dw-tune-set', '');
    settling(true);
    const laid = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { laid?.disconnect(); settling(false); }) : null;
    /* A row that is not rendered (a fold shut over it) never reports a size: nothing about it moves, so it is not waited on. checkVisibility is not everywhere, so a row with no box, or only boxes of no size, is
       taken the same way. */
    const boxed = [...grid.getClientRects()].some((r) => r.width > 0 || r.height > 0);
    if (laid && boxed && (grid as { checkVisibility?: () => boolean }).checkVisibility?.() !== false) laid.observe(grid); else settling(false);
    return () => {
      laid?.disconnect();
      settling(false);
      grid.removeAttribute('data-dw-tune-set');
    };
  }, [through, settling]);

  /* Whether the post is near enough to be drawn: the picture, the frames and the clip are made only then, and let go when it is far. A set that is revealing keeps them. */
  const drawn = (near || view > 0 || phase !== 'tuning') && !through;

  /*
   * The screen's picture of the post (row-picture.ts): the row as it is drawn under the set, twice (so a roll wraps) at the row's own size, out of reach of a press and of a screen reader. It is made while the
   * post is near and dropped when it is far; the frames bring it up to the row.
   */
  const picture = useRef<RowPicture | null>(null);
  useLayoutEffect(() => {
    const el = root.current;
    const grid = el ? rowOf(el) : null;
    const holder = pic.current;
    const screen = el?.querySelector('.dw-tune-screen');
    if (!el || !grid || !holder || !screen || !drawn) return;
    /* What the frames need of the layout, read here and not in a frame: the row's height and the channel canvas's size. */
    const measure = (): void => {
      size.current.row = (holder.firstElementChild?.firstElementChild as HTMLElement | null | undefined)?.offsetHeight ?? 0;
      const w = Math.min(CHANNEL_CANVAS_W, screen.clientWidth || CHANNEL_CANVAS_W);
      size.current.canvasW = w;
      size.current.canvasH = Math.max(1, Math.round((w * (screen.clientHeight || 1)) / (screen.clientWidth || 1)));
      size.current.screen = screen.clientHeight;
      for (const c of [chan.current, chanCopy.current]) if (c && (c.width !== w || c.height !== size.current.canvasH)) { c.width = w; c.height = size.current.canvasH; }
    };
    const fit = (): void => {
      el.style.setProperty('--dw-tune-w', `${grid.clientWidth}px`);
      el.style.setProperty('--dw-tune-h', `${grid.clientHeight}px`);
      measure();
    };
    const made = pictureOf(grid, holder);
    picture.current = made;
    fit();
    const gone = (): void => { picture.current = null; made.stop(); };
    if (typeof ResizeObserver !== 'function') return gone;
    const rows = new ResizeObserver(fit);
    rows.observe(grid);
    const screens = new ResizeObserver(measure);
    screens.observe(screen);
    return () => { rows.disconnect(); screens.disconnect(); gone(); };
  }, [drawn]);

  /* How much of the post shows, and whether it is near the view: nothing runs without the first, and no clip loads without the second. Where the browser cannot say, the post is taken as near and never as showing, so it stays silent. */
  useEffect(() => {
    const el = root.current;
    if (!el || through || covered) return;
    if (typeof IntersectionObserver !== 'function') { setNear(true); return; }
    const seen = new IntersectionObserver((es) => { setView(es.at(-1)?.intersectionRatio ?? 0); }, { threshold: Array.from({ length: 11 }, (_, i) => i / 10) });
    const closeBy = new IntersectionObserver((es) => { setNear(es.at(-1)?.isIntersecting ?? false); }, { rootMargin: '100% 0px' });
    seen.observe(el);
    closeBy.observe(el);
    return () => { seen.disconnect(); closeBy.disconnect(); };
  }, [through, covered]);

  /* The lock: the reader is released on every device, and the reveal runs to the row's opening. */
  useEffect(() => {
    if (through || covered || phase !== 'tuning' || !sig.locked) return;
    if (!forgets) void live.current.release?.(play.id);
    const finish = (): void => {
      /* The dial the reader was on goes with the set: focus is handed to the post, so it does not drop to the page. The row is inert while the cover is drawn, so it is taken once the engine has opened it. */
      const el = root.current;
      const row = el && el.contains(document.activeElement) ? rowOf(el) : null;
      const target = row ? areaOfRow(row) ?? row : null;
      setPhase('open');
      live.current.cover.open();
      if (target) setTimeout(() => { if (!target.hasAttribute('tabindex')) target.tabIndex = -1; target.focus({ preventScroll: true }); }, 0);
    };
    if (reduced) { setPhase('fade'); later(FADE_MS, finish); return; }
    setPhase('catch');
    later(CATCH_MS, () => setPhase('degauss'));
    later(CATCH_MS + DEGAUSS_MS, () => setPhase('fade'));
    later(REVEAL_MS, finish);
  }, [through, covered, phase, sig.locked, play.id, reduced, forgets]);

  /* A channel plays its segment, and then the signal slips: its station moves away, the dials are left on static, and the snow surges. */
  /* A drawn channel runs for the segment; a clip runs to its own end (`ended`). Both slip the station through here, and a slip forgets where the reader was in it. */
  const positions = useRef(new Map<string, number>());
  const slipStation = (i: number): void => {
    const k = live.current.kept;
    for (const at of [...positions.current.keys()]) if (at.startsWith(`${i}:`)) positions.current.delete(at);
    setKept({ ...k, channels: k.channels.map((c, j) => (j === i ? slip(c, k.station, chance.random) : c)), deal: k.deal.map((d, j) => (j === i ? redeal(k, j, chance.random) : d)) });
    setSurge(true);
    later(SURGE_MS, () => setSurge(false));
  };
  const listening = tuning && !covered && typeof sig.on === 'number' && sig.snow < WATCHING && on?.clip === undefined ? sig.on : null;
  useEffect(() => {
    if (listening === null || through) return;
    const t = setTimeout(() => slipStation(listening), cfg.segmentMs);
    return () => clearTimeout(t);
  }, [listening, cfg.segmentMs, through]);

  /* The clip that is loaded is the channel nearest the fine tuning, and only while the post is near the view; it plays only while its channel is the picture, and is paused when it is not. */
  const video = useRef<HTMLVideoElement>(null);
  const sub = useRef<HTMLDivElement>(null);
  const subCopy = useRef<HTMLDivElement>(null);
  const nearestNow = kept.channels.reduce<number>((best, c, i) => (best < 0 || Math.abs(kept.dials.x - c.x) < Math.abs(kept.dials.x - kept.channels[best]!.x) ? i : best), -1);
  const clip = drawn && nearestNow >= 0 ? channelOf(kept.deal[nearestNow]) : undefined;
  const clipShows = clip?.clip !== undefined && on?.key === clip.key;
  /* Which picture the channel's strip shows: a drawn channel through snow that is not total, or the clip; the frame loop copies from it and the markup shows the strip for it. */
  const strip = clipShows ? 'clip' : on?.draw && sig.snow < 0.999 ? 'chan' : null;
  live.current.strip = strip;
  /* Where the reader left a clip is kept for the station and the key it is dealt, and only in this page: a slip forgets it, and it is never written to `readerMemory`. */
  const posKey = clip?.clip ? `${nearestNow}:${clip.key}` : null;
  /* A clip that ran to its end is not remembered: browsers fire `pause` before `ended`, so its time is the end, not where anyone left off (`ended` holds on a detached element too). */
  const remember = (v: HTMLVideoElement): void => { if (posKey !== null && !v.ended) positions.current.set(posKey, v.currentTime); };
  const clipPlays = clipShows && tuning;
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (clipPlays) void v.play?.()?.catch(() => { /* a browser that will not play it leaves the picture still */ });
    else v.pause?.();
  }, [clipPlays, posKey]);
  useEffect(() => {
    const v = video.current;
    return () => { if (v) remember(v); };
  }, [posKey]);

  /* The subtitles: the cues of the mounted clip, and the one at the video's time, written to the DOM only when it changes. */
  const cues = useRef<Cue[]>([]);
  const shownCue = useRef<Cue | null | undefined>(undefined);
  const showCue = (): void => {
    const el = sub.current;
    if (!el) return;
    const twin = subCopy.current;
    const v = video.current;
    const cue = v && cues.current.length > 0 ? cueAt(cues.current, v.currentTime) : null;
    if (cue === shownCue.current) return;
    shownCue.current = cue;
    const nodes: Node[] = [];
    cue?.lines.forEach((line, n) => {
      if (n > 0) nodes.push(document.createElement('br'));
      for (const run of line) {
        const text = document.createTextNode(run.text);
        if (!run.italic) { nodes.push(text); continue; }
        const i = document.createElement('i');
        i.appendChild(text);
        nodes.push(i);
      }
    });
    /* The strip's second frame holds the same cue in the same call, so the two are never different cues. */
    el.replaceChildren(...nodes);
    twin?.replaceChildren(...nodes.map((n) => n.cloneNode(true)));
  };
  live.current.showCue = showCue;
  const srt = clip?.clip?.srt;
  useEffect(() => {
    cues.current = [];
    shownCue.current = undefined;
    showCue();
    if (!srt || typeof fetch !== 'function') return;
    let gone = false;
    void cuesOf(srt).then((c) => { if (gone) return; cues.current = c; showCue(); });
    return () => { gone = true; };
  }, [srt, posKey]);

  /* The hiss runs while the post shows at all and the set is tuning; a channel's sound runs while its picture is the screen's. */
  const hiss = useRef<LoopHandle | null>(null);
  const voice = useRef<LoopHandle | null>(null);
  const showing = view > 0 && phase !== 'open' && !through;
  useEffect(() => {
    if (!showing) return;
    const h = heard.current.loop('tuneItOut.hiss', { id: `tune-it-out:${play.id}:hiss` });
    hiss.current = h;
    return () => { hiss.current = null; h.stop(150); };
  }, [showing, play.id]);
  const voiceKey = showing && on?.sound && on.clip === undefined ? on.sound : null;
  useEffect(() => {
    if (voiceKey === null) return;
    const h = heard.current.loop(voiceKey, { id: `tune-it-out:${play.id}:voice` });
    voice.current = h;
    return () => { voice.current = null; h.stop(150); };
  }, [voiceKey, play.id]);
  /* A clip's sound is its own element's, routed through the mixer while its channel is the picture and the post shows. */
  const clipVoice = showing && on?.clip !== undefined && clipShows ? on : null;
  useEffect(() => {
    const el = video.current;
    if (!clipVoice || !el) return; /* guards a clip not mounted (the post is far); the reveal (`through`) path ends the handle via `showing` going false, in the previous run's cleanup */
    const h = heard.current.element(el, { id: `tune-it-out:${play.id}:voice`, caption: { text: clipVoice.caption, kind: 'important' } });
    voice.current = h;
    return () => { voice.current = null; h.stop(150); };
  }, [clipVoice?.key, posKey, play.id]);
  /* The static as it is drawn (the snow canvas's opacity): a faint floor while the picture is clear, full in a slip's surge, none once past tuning. The hiss is this,
     and a channel's sound is mixed against it, so what is heard is what is seen (docs/plans/2026-11-30-loops-before-unlock-design.md, section 2). */
  const snowShown = !tuning ? 0 : surge ? 1 : Math.min(1, 0.08 + sig.snow * 1.02);
  /* Whether the post's own station is to be seen: the picture is brought up to the row only then. Another channel's strip is over it, and full snow hides it. */
  const shows = drawn && phase !== 'fade' && phase !== 'open' && strip === null && snowShown < 1;
  live.current.shows = shows;
  useEffect(() => {
    const live1 = tuning ? view : 0;
    hiss.current?.setGain(live1 * snowShown);
    voice.current?.setGain(live1 * (1 - snowShown) * (1 - 0.6 * sig.roll));
  }, [tuning, view, snowShown, sig.roll, showing, voiceKey, clipVoice?.key, posKey]);

  /* What the Lens says, the reader's own: kept for the card's effect to read. */
  const words = tuning ? stateWords(sig) : 'Tuned in';
  useEffect(() => { setSetWords(play.id, words); }, [play.id, words]);
  useEffect(() => () => setSetWords(play.id, null), [play.id]);

  /*
   * The frames: the snow cycles, the picture rolls with the hold, a drawn channel is drawn, and the lock catches the roll with a bounce. It runs only while the post is near, and
   * not under reduced motion; it runs through the lock's wobble, so what moves in the post is not a stale picture as the set fades, and stops at the fade, when the row itself shows. It reads no layout (`size`, measured when the picture was made),
   * and the contexts and images are kept.
   */
  const running = drawn && phase !== 'open' && phase !== 'fade';
  useEffect(() => {
    if (!running || reduced) return;
    const sctx = snow.current?.getContext('2d') ?? null;
    const images = sctx ? imagesOf(sctx) : [];
    const cctx = chan.current?.getContext('2d') ?? null;
    chanCtx.current = cctx;
    const copyCtx = chanCopy.current?.getContext('2d') ?? null;
    let raf = 0;
    let last = performance.now();
    let roll = 0;
    let shown = -1;
    let caughtAt: number | null = null;
    const frame = (now: number): void => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      const L = live.current;
      if (L.phase === 'tuning') {
        roll = (roll + (L.surge ? 1 : L.sig.roll) * L.cfg.mostRoll * dt) % 1;
        caughtAt = null;
      } else {
        /* The catch: from where it was to a whole screen, passing it a little (the bounce) and settling; a whole screen is no roll. */
        caughtAt ??= now;
        roll = catchRoll(roll % 1, Math.min(1, (now - caughtAt) / CATCH_MS));
      }
      const scroller = rollBox.current;
      if (scroller) scroller.scrollTop = Math.round((roll % 1) * (size.current.row + BAR));
      if (L.shows) picture.current?.paint();
      const stripBox = chanRoll.current;
      if (stripBox) stripBox.scrollTop = Math.round((roll % 1) * (size.current.screen + BAR));
      const at = Math.floor(now / 80) % images.length;
      if (sctx && at !== shown && images[at]) { sctx.putImageData(images[at], 0, 0); shown = at; }
      L.showCue();
      if (cctx && L.on?.draw && L.sig.snow < 0.999) L.on.draw(cctx, now / 1000, size.current.canvasW, size.current.canvasH);
      /* The second frame's copy of the picture: the drawn canvas as it is, or the clip's current frame cropped as `object-fit: cover` crops it (a video with no frame yet is not drawn). */
      const copy = chanCopy.current;
      if (copyCtx && copy) {
        const v = video.current;
        if (L.strip === 'chan' && chan.current) copyCtx.drawImage(chan.current, 0, 0);
        else if (L.strip === 'clip') {
          /* A video with no frame or no size yet has an empty crop: the copy is blanked, so the strip never wraps onto the last channel's picture. */
          const c = v && v.readyState >= 2 ? coverCrop(v.videoWidth, v.videoHeight, copy.width, copy.height) : { x: 0, y: 0, w: 0, h: 0 };
          if (v && c.w > 0 && c.h > 0) copyCtx.drawImage(v, c.x, c.y, c.w, c.h, 0, 0, copy.width, copy.height);
          else copyCtx.clearRect(0, 0, copy.width, copy.height);
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      /* Past the catch the picture is the post, not rolled. */
      if (live.current.phase !== 'tuning') {
        if (rollBox.current) rollBox.current.scrollTop = 0;
        if (chanRoll.current) chanRoll.current.scrollTop = 0;
      }
    };
  }, [running, reduced]);
  useEffect(() => {
    if (!reduced || !shows) return;
    picture.current?.paint(true);
    const again = setInterval(() => picture.current?.paint(true), STILL_MS);
    return () => clearInterval(again);
  }, [reduced, shows]);
  /* Under reduced motion the snow is one still frame and a drawn channel one still picture. */
  useEffect(() => {
    if (!reduced || through) return;
    const sctx = snow.current?.getContext('2d');
    const first = sctx ? imagesOf(sctx)[0] : undefined;
    if (sctx && first) sctx.putImageData(first, 0, 0);
    const canvas = chan.current;
    const g = canvas?.getContext('2d');
    if (canvas && g && on?.draw) { canvas.width = CHANNEL_CANVAS_W; canvas.height = Math.round(CHANNEL_CANVAS_W * 0.5); on.draw(g, 0, canvas.width, canvas.height); }
  }, [reduced, on, through]);

  if (through || phase === 'open') return null;

  const turn = (axis: 'x' | 'y') => (by: number): void => { if (!forgets) dialTurned(play.id); setKept((k) => ({ ...k, dials: { ...k.dials, [axis]: nudge(k.dials[axis], by) } })); };
  const lit = !tuning || sig.locked;
  const hold = surge ? 1 : sig.roll;
  /* The post's picture and the channel's strip lean by the same hold under reduced motion, from this one value. */
  const skew = reduced ? { transform: `skewX(${(hold * 12).toFixed(1)}deg)` } : undefined;
  const caption = tuning && on && sig.snow < 0.7 ? on.caption : words;

  return (
    <div
      ref={root} className="dw-tune" data-dw-tune="" data-phase={phase} data-dw-still={reduced ? 'true' : 'false'} data-dw-crossfade={reduced && phase === 'fade' ? 'true' : 'false'}
      data-dw-surge={surge ? 'true' : 'false'}
    >
      <div className="dw-tune-screen" aria-hidden="true">
        <div className="dw-tune-roll" ref={rollBox}>
          <div className="dw-tune-pic" data-dw-pic="" ref={pic} inert style={skew} />
        </div>
        <div className="dw-tune-chan-roll" ref={chanRoll} style={{ display: strip === null ? 'none' : undefined }}>
          <div className="dw-tune-chan-pic" style={skew}>
            <div className="dw-tune-frame">
              <canvas ref={chan} className="dw-tune-chan" style={{ display: strip === 'chan' ? undefined : 'none' }} />
              {clip?.clip ? (
                <video
                  key={posKey} ref={video} className="dw-tune-clip" muted playsInline preload="metadata" hidden={!clipShows}
                  onEnded={() => {
                    const L = live.current;
                    if (L.phase === 'tuning' && typeof L.sig.on === 'number' && L.on?.clip !== undefined) slipStation(L.sig.on);
                  }}
                  onPause={(e) => remember(e.currentTarget)}
                  onLoadedMetadata={(e) => { const at = posKey === null ? undefined : positions.current.get(posKey); if (at !== undefined) e.currentTarget.currentTime = at; }}
                  onTimeUpdate={showCue}
                >
                  <source src={clip.clip.webm} type="video/webm" />
                  <source src={clip.clip.mp4} type="video/mp4" />
                </video>
              ) : null}
              {clip?.clip?.srt ? <div ref={sub} className="dw-tune-sub" aria-hidden="true" hidden={!clipShows} /> : null}
            </div>
            <div className="dw-tune-blank" />
            <div className="dw-tune-frame" data-dw-copy="">
              <canvas ref={chanCopy} className="dw-tune-chan-copy" />
              {clip?.clip?.srt ? <div ref={subCopy} className="dw-tune-sub" aria-hidden="true" hidden={!clipShows} /> : null}
            </div>
          </div>
        </div>
        <canvas ref={snow} className="dw-tune-snow" width={NOISE.w} height={NOISE.h} style={{ '--dw-snow': snowShown } as CSSProperties} />
        {reduced ? <div className="dw-tune-tear" data-dw-tear="" style={{ opacity: hold > 0.04 ? 1 : 0, transform: `translateX(${(hold * 16).toFixed(1)}%)` }} /> : null}
        <div className="dw-tune-vignette" />
        <div className="dw-tune-glass" aria-hidden="true" />
        <div className="dw-tune-bezel" aria-hidden="true" />
      </div>
      <div className="dw-tune-panel" style={plates()}>
        <div className="dw-tune-plate">
          <Dial label="Fine tuning" text={snowText(sig)} value={kept.dials.x} step={cfg.step} turns={cfg.turns} locked={!tuning} describedBy={`${play.id}-how`} onTurn={turn('x')} strip={art.knob} />
          <div className="dw-tune-dial" data-dw-lamp="" data-on={lit ? 'true' : 'false'}>
            <span className="dw-tune-lamp" aria-hidden="true" />
            <span className="dw-tune-name">Tuned</span>
          </div>
          <Dial label="Vertical hold" text={rollText(sig).replace(/^p/u, 'P')} value={kept.dials.y} step={cfg.step} turns={cfg.turns} locked={!tuning} describedBy={`${play.id}-how`} onTurn={turn('y')} strip={art.knob} />
        </div>
        <div className="dw-tune-grille" aria-hidden="true" />
      </div>
      <p className="dw-tune-how" id={`${play.id}-how`}>Fine tuning clears the snow and vertical hold steadies the picture. Arrow keys turn a dial; Page Up and Page Down turn it five steps. Line both up with the station to get to the post.</p>
      <div className="dw-tune-cap" role="status">{caption}</div>
    </div>
  );
}
