/**
 * Tune It Out's row cover (docs/plans/2026-11-27-season-two-cards-design.md, section 4; the plan's Task 10): what the engine mounts over a thread's whole post row, the postbit
 * included, while a play of the card is shut for this reader (engine/ui/thread/cover.tsx). The row is an old TV tuned to static: its screen is a picture of the post at the row's
 * own size, snowed by one dial and rolled by the other, with the set's two dials and a Tuned lamp beside it (under it on a phone). Both dials within tolerance of the reader's own
 * hidden station lock it: the reader is released from the play on every device, the picture becomes the post in a short reveal, and the engine's cover opens.
 *
 * Between the dials and the post are a few false stations, other channels with their own pictures and sounds; a channel plays its segment and then slips. The hiss swells as the
 * post comes into view and a channel's sound is mixed against it by the dials, as its picture is. Nothing runs or loads for a post that is not near the view.
 *
 * The reader's station, dials and channels are theirs alone, in their browser (`readerMemory`); nothing is sent until the lock, which is the reader's own release. A reader already
 * released is never covered. Reduced motion shows the snow as a still pattern that thins and the hold as a tear line that straightens, and the reveal as a crossfade.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSound } from '../../../../engine/ui/audio/sound.ts';
import type { LoopHandle } from '../../../../engine/ui/audio/mixer.ts';
import { readerMemory } from '../../../../engine/ui/cards/reader-memory.ts';
import type { CardPlay, CoverProps, RowCover } from '../../../../engine/ui/cards/types.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { useFeel } from '../../../../engine/ui/glass/motion.ts';
import { channelAt } from './channels.ts';
import { Dial } from './Dial.tsx';
import { NOISE, noiseFrames } from './noise.ts';
import { setSetWords } from './status.ts';
import { catchRoll, fresh, nudge, placeChannels, settingsOf, signal, slip, stateWords, type Config, type Plane } from './tuning.ts';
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

/** What a reader keeps of their set: where the post is on the plane, where their dials are, and where the false stations are. */
interface Kept { station: Plane; dials: Plane; channels: Plane[] }
const isUnit = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1;
const isPlane = (v: unknown): v is Plane => typeof v === 'object' && v !== null && isUnit((v as Plane).x) && isUnit((v as Plane).y);
function parseKept(raw: unknown): Kept | null {
  const r = raw as Partial<Kept> | null;
  if (typeof r !== 'object' || r === null || !isPlane(r.station) || !isPlane(r.dials) || !Array.isArray(r.channels) || !r.channels.every(isPlane)) return null;
  return { station: r.station, dials: r.dials, channels: r.channels };
}

/** The reader's set: what they kept, with the false stations laid again if the instance now has a different number of them, or a fresh one. */
function startOf(kept: Kept | null, cfg: Config): Kept {
  if (!kept) return fresh(Math.random, cfg.channels, cfg);
  return kept.channels.length === cfg.channels ? kept : { ...kept, channels: placeChannels(cfg.channels, kept.station, Math.random) };
}

type Phase = 'tuning' | 'catch' | 'degauss' | 'fade' | 'open';

export function TuneItOutCover({ plays, cover, released, release }: CoverProps) {
  const play = plays[0];
  if (!play) return null;
  return <TvSet key={play.id} play={play} cover={cover} released={released?.has(play.id) === true} release={release} />;
}

/**
 * The set itself. `rowless`: there is no row to cover (the ORIGIN box, a moment, History), so the Effect stands it over the content area, and its picture is the words'
 * own box (`[data-dw-words]` in the host `[data-dw-tune-host]`) at the set's own width, not the row's. `silent`: a moment shows the post as it was, so its set makes no sound.
 */
export function TvSet({ play, cover, released, release, rowless = false, silent = false, statusKey = play.id }: { readonly play: CardPlay; readonly cover: RowCover; readonly released: boolean; readonly release: CoverProps['release']; readonly rowless?: boolean; readonly silent?: boolean; readonly statusKey?: string }) {
  const { settings } = useKayfa();
  const cfg = useMemo(() => settingsOf(settings.cardSettings), [settings.cardSettings]);
  const reduced = useFeel() === null;
  const memory = useMemo(() => readerMemory(play.id, parseKept), [play.id]);
  /* A reader released when the set mounts is never covered; one released by this set's own lock stays to finish the reveal. */
  const through = useRef(released).current;
  const [kept, setKept] = useState<Kept>(() => startOf(memory.get(), cfg));
  const [phase, setPhase] = useState<Phase>('tuning');
  const [surge, setSurge] = useState(false);
  const [view, setView] = useState(0);
  const [near, setNear] = useState(false);
  const sig = signal(kept.dials, kept.station, kept.channels, cfg);
  const tuning = phase === 'tuning';
  const on = typeof sig.on === 'number' ? channelAt(sig.on) : undefined;

  const root = useRef<HTMLDivElement>(null);
  const pic = useRef<HTMLDivElement>(null);
  /* The box the roll scrolls (not a transform or a style: the roll is time, and the markup holds no clock). */
  const rollBox = useRef<HTMLDivElement>(null);
  const snow = useRef<HTMLCanvasElement>(null);
  const chan = useRef<HTMLCanvasElement>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (ms: number, run: () => void): void => { timers.current.push(setTimeout(run, ms)); };
  /* The latest of what the timers and the frame loop read, so each is made once. */
  const live = useRef({ cover, release, sig, phase, surge, cfg, reduced, on, since: 0, rollAtLock: 0 });
  live.current = { ...live.current, cover, release, sig, phase, surge, cfg, reduced, on };
  const sound = useSound();
  const heard = useRef(sound);
  heard.current = sound;

  /* Kept as it is made: the dials, and the station and channels the first time. */
  useEffect(() => { if (!through) memory.set(kept); }, [kept, memory, through]);
  useLayoutEffect(() => { if (through) live.current.cover.open(); }, [through]);
  useEffect(() => () => { for (const t of timers.current) clearTimeout(t); }, []);

  /* The row is given the set's room: a TV needs a screen and its dials, whatever the post's length. */
  useLayoutEffect(() => {
    const grid = root.current?.closest('.kb-act-grid');
    if (!grid || through || rowless) return;
    grid.setAttribute('data-dw-tune-set', '');
    return () => grid.removeAttribute('data-dw-tune-set');
  }, [through, rowless]);

  /* The screen's picture of the post: the row's own cells, drawn twice (so a roll wraps) at the row's width, out of reach of a press and of a screen reader. */
  useLayoutEffect(() => {
    const el = root.current;
    const grid = rowless ? el?.closest('[data-dw-tune-host]')?.querySelector('[data-dw-words]') : el?.closest('.kb-act-grid');
    const holder = pic.current;
    if (!el || !grid || !holder || through) return;
    const build = (): void => {
      el.style.setProperty('--dw-tune-w', `${rowless ? el.clientWidth : grid.clientWidth}px`);
      const copy = (): Element => {
        const c = grid.cloneNode(true) as HTMLElement;
        for (const child of [...c.children]) if (child.classList.contains('kb-row-cover')) child.remove();
        for (const withId of c.querySelectorAll('[id]')) withId.removeAttribute('id');
        c.removeAttribute('id');
        c.removeAttribute('inert');
        c.removeAttribute('data-dw-tune-set');
        return c;
      };
      const bar = document.createElement('div');
      bar.className = 'dw-tune-blank';
      holder.replaceChildren(copy(), bar, copy());
    };
    build();
    if (typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(build);
    ro.observe(grid);
    if (rowless) ro.observe(el);
    return () => ro.disconnect();
  }, [through, rowless]);

  /* How much of the post shows, and whether it is near the view: nothing runs without the first, and no clip loads without the second. Where the browser cannot say, the post is taken as near and never as showing, so it stays silent. */
  useEffect(() => {
    const el = root.current;
    if (!el || through) return;
    if (typeof IntersectionObserver !== 'function') { setNear(true); return; }
    const seen = new IntersectionObserver((es) => { setView(es.at(-1)?.intersectionRatio ?? 0); }, { threshold: Array.from({ length: 11 }, (_, i) => i / 10) });
    const closeBy = new IntersectionObserver((es) => { setNear(es.at(-1)?.isIntersecting ?? false); }, { rootMargin: '100% 0px' });
    seen.observe(el);
    closeBy.observe(el);
    return () => { seen.disconnect(); closeBy.disconnect(); };
  }, [through]);

  /* The lock: the reader is released on every device, and the reveal runs to the row's opening. */
  useEffect(() => {
    if (through || phase !== 'tuning' || !sig.locked) return;
    void live.current.release?.(play.id);
    live.current.rollAtLock = 0;
    const finish = (): void => { setPhase('open'); live.current.cover.open(); };
    if (reduced) { setPhase('fade'); later(FADE_MS, finish); return; }
    setPhase('catch');
    later(CATCH_MS, () => setPhase('degauss'));
    later(CATCH_MS + DEGAUSS_MS, () => setPhase('fade'));
    later(REVEAL_MS, finish);
  }, [through, phase, sig.locked, play.id, reduced]);

  /* A channel plays its segment, and then the signal slips: its station moves away, the dials are left on static, and the snow surges. */
  const listening = tuning && typeof sig.on === 'number' && sig.snow < WATCHING ? sig.on : null;
  useEffect(() => {
    if (listening === null || through) return;
    const t = setTimeout(() => {
      setKept((k) => ({ ...k, channels: k.channels.map((c, i) => (i === listening ? slip(c, k.station, Math.random) : c)) }));
      setSurge(true);
      later(SURGE_MS, () => setSurge(false));
    }, cfg.segmentMs);
    return () => clearTimeout(t);
  }, [listening, cfg.segmentMs, through]);

  /* The hiss runs while the post shows at all and the set is tuning; a channel's sound runs while its picture is the screen's. */
  const hiss = useRef<LoopHandle | null>(null);
  const voice = useRef<LoopHandle | null>(null);
  const showing = view > 0 && phase !== 'open' && !through && !silent;
  useEffect(() => {
    if (!showing) return;
    const h = heard.current.loop('tuneItOut.hiss', { id: `tune-it-out:${play.id}:hiss` });
    hiss.current = h;
    return () => { hiss.current = null; h.stop(150); };
  }, [showing, play.id]);
  const voiceKey = showing && on ? on.sound : null;
  useEffect(() => {
    if (voiceKey === null) return;
    const h = heard.current.loop(voiceKey, { id: `tune-it-out:${play.id}:voice` });
    voice.current = h;
    return () => { voice.current = null; h.stop(150); };
  }, [voiceKey, play.id]);
  useEffect(() => {
    const live1 = tuning ? view : 0;
    hiss.current?.setGain(live1 * sig.snow);
    voice.current?.setGain(live1 * (1 - sig.snow) * (1 - 0.6 * sig.roll));
  }, [tuning, view, sig.snow, sig.roll, showing, voiceKey]);

  /* What the Lens says, the reader's own: kept for the card's effect to read. */
  const words = tuning ? stateWords(sig) : 'Tuned in';
  useEffect(() => { setSetWords(statusKey, words); }, [statusKey, words]);
  useEffect(() => () => setSetWords(statusKey, null), [statusKey]);

  /* The frames: the snow cycles, the picture rolls with the hold, a drawn channel is drawn, and the lock catches the roll with a bounce. Not run for a post that is not near, or under reduced motion. */
  const running = (near || view > 0) && phase !== 'open' && !through;
  useEffect(() => {
    if (!running || reduced) return;
    const sctx = snow.current?.getContext('2d') ?? null;
    const images = sctx ? noiseFrames().map((f) => { const im = sctx.createImageData(NOISE.w, NOISE.h); im.data.set(f); return im; }) : [];
    let raf = 0;
    let last = performance.now();
    let roll = 0;
    let shown = -1;
    let caughtAt: number | null = null;
    const frame = (now: number): void => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const L = live.current;
      const holder = pic.current;
      const scroller = rollBox.current;
      if (L.phase === 'tuning') {
        const hold = L.surge ? 1 : L.sig.roll;
        roll = (roll + hold * L.cfg.mostRoll * dt) % 1;
        caughtAt = null;
      } else if (L.phase === 'catch') {
        caughtAt ??= now;
        roll = catchRoll(roll % 1, Math.min(1, (now - caughtAt) / CATCH_MS)) % 1.2;
      } else roll = 0;
      if (holder && scroller) {
        const one = (holder.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0;
        scroller.scrollTop = Math.round(roll * (one + 18));
      }
      const at = Math.floor(now / 80) % images.length;
      if (sctx && at !== shown && images[at]) { sctx.putImageData(images[at], 0, 0); shown = at; }
      const canvas = chan.current;
      const g = canvas?.getContext('2d');
      if (canvas && g && L.on?.draw && L.sig.snow < 0.999) {
        const w = Math.min(CHANNEL_CANVAS_W, canvas.clientWidth || CHANNEL_CANVAS_W);
        const h = Math.max(1, Math.round((w * (canvas.clientHeight || 1)) / (canvas.clientWidth || 1)));
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        L.on.draw(g, now / 1000, w, h);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [running, reduced]);
  /* Under reduced motion the snow is one still frame and a drawn channel one still picture. */
  useEffect(() => {
    if (!reduced || through) return;
    const sctx = snow.current?.getContext('2d');
    const first = noiseFrames()[0];
    if (sctx && first) { const im = sctx.createImageData(NOISE.w, NOISE.h); im.data.set(first); sctx.putImageData(im, 0, 0); }
    const canvas = chan.current;
    const g = canvas?.getContext('2d');
    if (canvas && g && on?.draw) { canvas.width = CHANNEL_CANVAS_W; canvas.height = Math.round(CHANNEL_CANVAS_W * 0.5); on.draw(g, 0, canvas.width, canvas.height); }
  }, [reduced, on, through]);

  if (through || phase === 'open') return null;

  const turn = (axis: 'x' | 'y') => (by: number): void => setKept((k) => ({ ...k, dials: { ...k.dials, [axis]: nudge(k.dials[axis], by) } }));
  /* The clip that is loaded is the channel nearest the fine tuning, and only once the post is near the view. */
  const nearest = kept.channels.reduce<number>((best, c, i) => (best < 0 || Math.abs(kept.dials.x - c.x) < Math.abs(kept.dials.x - kept.channels[best]!.x) ? i : best), -1);
  const clip = near && nearest >= 0 ? channelAt(nearest) : undefined;
  /* The clip is muted: a clip's own sound is unbuilt until the owner's clips arrive (channels.ts); the channel's generated loop is what sounds. */
  const clipShows = clip?.video !== undefined && on?.key === clip.key;
  const lit = !tuning || sig.locked;
  const snowShown = !tuning ? 0 : surge ? 1 : Math.min(1, 0.08 + sig.snow * 1.02);
  const hold = surge ? 1 : sig.roll;
  const caption = tuning && on && sig.snow < 0.7 ? on.caption : words;

  return (
    <div
      ref={root} className="dw-tune" data-dw-tune="" data-phase={phase} data-dw-still={reduced ? 'true' : 'false'} data-dw-crossfade={reduced && phase === 'fade' ? 'true' : 'false'}
      data-dw-surge={surge ? 'true' : 'false'}
    >
      <div className="dw-tune-screen" aria-hidden="true">
        <div className="dw-tune-roll" ref={rollBox}>
          <div className="dw-tune-pic" data-dw-pic="" ref={pic} inert style={reduced ? { transform: `skewX(${(hold * 12).toFixed(1)}deg)` } : undefined} />
        </div>
        <canvas ref={chan} className="dw-tune-chan" style={{ display: on?.draw && !clipShows && sig.snow < 0.999 ? undefined : 'none' }} />
        {clip?.video ? (
          <video key={clip.key} className="dw-tune-clip" muted playsInline autoPlay loop preload="auto" hidden={!clipShows}>
            <source src={clip.video.webm} type="video/webm" />
            <source src={clip.video.mp4} type="video/mp4" />
          </video>
        ) : null}
        <canvas ref={snow} className="dw-tune-snow" width={NOISE.w} height={NOISE.h} style={{ opacity: snowShown }} />
        {reduced ? <div className="dw-tune-tear" data-dw-tear="" style={{ opacity: hold > 0.04 ? 1 : 0, transform: `translateX(${(hold * 16).toFixed(1)}%)` }} /> : null}
        <div className="dw-tune-vignette" />
      </div>
      <div className="dw-tune-panel">
        <Dial label="Fine tuning" value={kept.dials.x} step={cfg.step} turns={cfg.turns} locked={!tuning} describedBy={`${play.id}-how`} onTurn={turn('x')} />
        <div className="dw-tune-dial" data-dw-lamp="" data-on={lit ? 'true' : 'false'}>
          <span className="dw-tune-lamp" aria-hidden="true" />
          <span className="dw-tune-name">Tuned</span>
        </div>
        <Dial label="Vertical hold" value={kept.dials.y} step={cfg.step} turns={cfg.turns} locked={!tuning} describedBy={`${play.id}-how`} onTurn={turn('y')} />
      </div>
      <p className="dw-tune-how" id={`${play.id}-how`}>Fine tuning clears the snow and vertical hold steadies the picture. Arrow keys turn a dial; Page Up and Page Down turn it five steps. Line both up with the station to get to the post.</p>
      <div className="dw-tune-cap" role="status">{caption}</div>
    </div>
  );
}
