/**
 * Console Slog's effect on a post (docs/plans/2026-11-27-season-two-cards-design.md, section 3; plan Task 8): the post's content area is an empty command
 * prompt, a black ground with green Courier, scanlines over it, a prompt line (`C:\DW\POSTS> type 4471.txt`, the post's number) and a block cursor, and a
 * reader mashes keys, or taps, to type the post out. The post's words are not drawn while it holds the reader: the terminal prints them from the post's
 * parsed BBCode (slog.ts), a character at a time, and an image loads in green phosphor a band a press.
 * An image's box is laid out at its full height from the first press, hidden with the untyped text, and revealed band by band, so the post does not grow mid-mash.
 *
 * The box. The terminal fills the post's content area border to border (CLAUDE.md, "An effect fills the post, border to border"): the ground, with the corners and the glow, lies under
 * the words in the area's `ground` band slot (`useBand`, engine/ui/cards/effect-bands.ts), which fills the area, so they are placed from the slot's own corner; the scanlines and the layers over the words stay
 * the host's, placed over the area `bodyOf` finds and `bodyBox` measures, in a thread and in a spun thread's ORIGIN box alike (each is that box's own area), and over the host where there is no area (a moment, History). The words are the terminal's own text, in the flow, so the
 * post has its height from the first press: what has not been typed is laid out hidden after the cursor, so no line breaks later than it will when it has typed.
 *
 * The monitor (docs/plans/2026-12-13-console-slog-monitor-design.md). The terminal sits in a beige case drawn over the same area: dark corners and a faint glow inset by the bezel, under the words; over the scanlines the glass, the bezel (`art/`), the badge (its own picture, centered on the foot) and a drive lamp that
 * a press that types lights for `DRIVE_MS` (one timer, restarted by each press). All are `aria-hidden` and take no pointer. The same measure that places them sets the terminal's four paddings from `screenPads`, so the words clear the case from the first paint.
 *
 * The mash. A press is a fresh key press (the browser's repeats of a held key are ignored), a tap or a click anywhere on the monitor (the terminal, or the monitor's other parts: the case's foot, badge and power button, its edge, the screen's empty space, never the post's own signature, Last edited line, ruling tag or violation notice; a control or a link in the area keeps its own press, and a cover over the point holds it), or an assistive technology's
 * activation of the button, none of them for a press the engine's gate judged covered (a cover over the point: a tap on smoke clears it and types nothing, `pressCovered`). Only typing keys press (a character, Enter, Backspace): modifiers, shortcuts, function keys, arrows, paging, Escape, Tab (the way out of it) and a composing key are left alone. A steady rhythm makes each press worth more (slog.ts). The
 * same for every reader, the post's author and the caster among them: "An accessible path costs what the obstacle costs", so the accessible path is the same
 * mash (a key, a tap or a switch press each reveal the same), and reduced motion changes only the cursor, which holds still, and never what a press costs.
 *
 * The forms (docs/plans/2026-11-28-slog-forms-design.md). The terminal redraws the post's words (`CardUi.redraws`), so every card around it lends its runs' plain forms (`useTextLayers`) and its ground
 * (`useGround`): forms.ts lays them in as units, wraps the terminal's own lines at the columns measured here (on resize, never on a press) with each art under its line, and tells the runs
 * how near a press is and when it passed them. Only the post's own units count toward a kept place, so a form that lands or changes before the cursor never moves a reader.
 *
 * What is kept. The count of the post's own units out is the reader's own, in their browser (`readerMemory`, engine/ui/cards/reader-memory.ts), keyed by the play. An edit
 * keeps it, trimmed to the new length, and so does a rewind that starts or ends (the words typed are the rewound version's while one is live). The last unit out releases the reader (`EffectProps.release`), on every device, and a released reader sees the
 * post as written (`children`). A release that did not land is tried again on the next press, so the reader is never stuck at the end.
 *
 * Screen readers. The prompt line is the button, named by its own visible text (label in name) and described by "Console Slog: press any key or tap to type out this post", and the typed text is plain text in the
 * page after it, so what has been typed can be read; a press is announced by nothing, since a character a press would be too much to say. Under a cover ("An obstacle blocks only what it sits on") the terminal is never inert: the engine's own judging of a post's words (judged.ts's `useJudgedWords`, issue #1951) finds the typed words a cover holds, and those units are drawn as the renderer draws a piece (`coverAttrs`): covered by `at`, left out of a selection and a quote; unread by `reading`, hidden from a screen reader; the words in a clearing Hot Box's pointer opens are selected though still unread; and a selection's words keep their pieces while it lies on them. The rest is read, selected and quoted as ever; the prompt button leaves the Tab order only when the engine's `reachable` finds it covered. A link is a link
 * once all of its text and address are out, and its dead form is plain text. Only a writing card reads `still` (types.ts), so this one never does: History draws no
 * terminal. In a play's moment the reader is nobody: the count is the screen's own, kept in no memory, and nothing is released.
 */
import { createPortal } from 'react-dom';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { parse } from '../../../../engine/bbcode/parse.ts';
import { bodyBox, bodyOf, liftedOver, placeLayer, sameBox, unturned, WORDS_BOX, type BodyBox } from '../../../../engine/ui/cards/body.ts';
import { useBand } from '../../../../engine/ui/cards/effect-bands.ts';
import { useJudgedWords } from '../../../../engine/ui/cards/judged.ts';
import { pressCovered, useCovers, useCoversStore } from '../../../../engine/ui/cards/obscure.ts';
import { coverAttrs, type CoverState } from '../../../../engine/ui/bbcode/cover.tsx';
import { readerMemory } from '../../../../engine/ui/cards/reader-memory.ts';
import type { CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { useTextLayers } from '../../../../engine/ui/bbcode/layers.tsx';
import { useGround } from '../../../../engine/ui/cards/ground.tsx';
import { advance, countsOf, GROUND, indexOf, linesOf, dimmed, lifted, placeOf, sparkleRows, streamOf, tell, type Place } from './forms.ts';
import { BADGE, DRIVE_MS, driveLit, MONITOR, screenPads } from './monitor.ts';
import { nextStreak, pressWorth, type SlogSettings, type Unit } from './slog.ts';
import '../ink/bright-ink.css';
import './slog.css';

/** Whether a point is over a word of the element's own text, judged word by word from the words' own boxes (a block box wider than its words, or the gap between its lines, is not). Where the environment draws no layout to judge by (a Range with no boxes), any text in the element is its words. */
const overWords = (el: Element, x: number, y: number): boolean => {
  const range = document.createRange();
  if (typeof range.getClientRects !== 'function') return (el.textContent ?? '').trim() !== '';
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    for (const word of (node.nodeValue ?? '').matchAll(/\S+/gu)) {
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      for (const q of range.getClientRects()) if (x >= q.left && x <= q.right && y >= q.top && y <= q.bottom) return true;
    }
  }
  return false;
};

/** The settings' own numbers, used where the screen settings do not hold one (the instance's `cardSettings`). */
const DEFAULTS: SlogSettings = { rhythmMs: 450, perStep: 5, mostPerPress: 8, drain: 12, bands: 16, near: 40 };
/** The phosphor (slog.css `--dw-slog-ink`), the ink of a line no ground colors. */
const PHOSPHOR = '#33ff66';
/** The mark the content area carries while the terminal is drawn in it (slog.css): the foot's height of room after the post's other words, so they sit on the screen and clear of the case. */
const ROOM = 'data-dw-slog-room';
const NAME = 'Console Slog: press any key or tap to type out this post';
const ENDS = 'Ends when you type out the whole post.';

/** What a reader keeps for a play: how many of the post's own units are out (a value kept before the forms counted every unit, which were all the post's own then). */
const kept = (raw: unknown): { readonly shown: number } | null => {
  const shown = typeof raw === 'object' && raw !== null ? (raw as { shown?: unknown }).shown : undefined;
  return typeof shown === 'number' && Number.isSafeInteger(shown) && shown >= 0 ? { shown } : null;
};

type Char = Extract<Unit, { kind: 'char' }>;

/**
 * What the text groups are drawn with: the line colors, the covers' two judgments as the engine draws them (`covered` for a selection and a quote, `unread` for a screen reader; null while no cover is on), the offsets a group
 * is cut at though its look goes on (`cuts`: a held stretch's edges, so the pieces a selection lies on keep their text nodes), and each unit's offset into the typed characters (the judging's own measure, `charsOf`).
 */
interface Ink { readonly colors: readonly string[] | undefined; readonly cover: Pick<CoverState, 'covered' | 'unread'> | null; readonly cuts: ReadonlySet<number>; readonly offsets: readonly number[] }

/** What the covers draw on a unit at offset `at`, as a key: covered for a selection, unread, both or neither. */
const coverKey = (ink: Ink, at: number): string => {
  const attrs = ink.cover && coverAttrs(ink.cover, at);
  return attrs ? `${'data-kb-covered' in attrs ? 'c' : ''}${'data-kb-unread' in attrs ? 'u' : ''}` : '';
};

/** How a unit stands out: its run's ink, the appendix's dimming, whether it is art, its line's color, and what the covers draw on it. */
const lookOf = (u: Char, i: number, ink: Ink): string => `${u.ink ?? ''}|${u.dim ? 1 : 0}|${u.art ? 1 : 0}|${ink.colors && ink.colors.length > 0 ? ink.colors[(u.row ?? 0) % ink.colors.length]! : ''}|${coverKey(ink, ink.offsets[i] ?? 0)}`;

/**
 * A group of units that look alike, drawn as one span carrying the unit it starts at (`data-kb-slog-at`, which the judging of the covered words reads). Art is hidden from a screen reader, its label is plain text in its place.
 * A group the covers hold carries what the engine's renderer draws on a piece at its offset (`coverAttrs`): covered for a selection, `data-kb-covered` and `data-kb-quotable="hidden"`; unread, `data-kb-unread` and `aria-hidden`.
 */
function lookNode(look: string, children: ReactNode[], key: string, at: number, ink: Ink): ReactNode {
  const [inkName, dim, art, color] = look.split('|');
  const held = ink.cover ? coverAttrs(ink.cover, at) : null;
  const base = inkName === 'inverse' ? { background: color || 'var(--dw-slog-ink)', color: 'var(--dw-slog-ground)' } : inkName === 'bright' ? undefined : color ? { color } : undefined;
  /* The appendix's prompt is dimmed by color, kept at 7:1 on the ground (an opacity would not be). */
  const style = dim === '1' ? { ...base, color: dimmed(color || PHOSPHOR) } : base;
  const className = [inkName ? `dw-slog-${inkName}` : '', dim === '1' ? 'dw-slog-dim' : ''].filter(Boolean).join(' ');
  return (
    <span key={key} data-kb-slog-at={at} {...(className ? { className } : {})} {...(style ? { style } : {})} {...held} {...(art === '1' ? { 'aria-hidden': true } : {})}>{children}</span>
  );
}

/** The characters of units `from` to `to` (none of them a band): spans by how they look, a break where the terminal wrapped, and an art's label as hidden text before it. */
function textNodes(units: readonly Unit[], from: number, to: number, ink: Ink, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  let look = '';
  let at = 0;
  let group: ReactNode[] = [];
  let text = '';
  let any = false;
  const flushText = (): void => { if (text !== '') { group.push(text); text = ''; } };
  const flush = (): void => {
    flushText();
    if (any && group.length > 0) out.push(lookNode(look, group, `${key}${out.length}`, at, ink));
    group = [];
    any = false;
  };
  for (let i = from; i < to; i++) {
    const u = units[i] as Char;
    const now = lookOf(u, i, ink);
    if (u.art && u.label !== undefined) { flush(); out.push(<span key={`${key}s${i}`} className="dw-slog-sr">{u.label}</span>); }
    if (!any || now !== look || ink.cuts.has(ink.offsets[i] ?? 0)) { flush(); look = now; at = ink.offsets[i] ?? 0; any = true; }
    for (let b = 0; b < (u.br ?? 0); b++) { flushText(); group.push(<br key={`${key}b${i}.${b}`} />); }
    text += u.ch;
  }
  flush();
  return out;
}

/** Where each unit starts in the typed characters (a band has none), and where the last ends: the measure the judging reports its covered stretches in. */
function charsOf(units: readonly Unit[]): number[] {
  const offsets: number[] = [];
  let at = 0;
  for (const u of units) { offsets.push(at); if (u.kind === 'char') at += u.ch.length; }
  offsets.push(at);
  return offsets;
}

/** What the first `to` units draw: text, a link (live once all of it is out) and an image's box with the bands out so far. */
function draw(units: readonly Unit[], to: number, ink: Ink): ReactNode[] {
  const out: ReactNode[] = [];
  let from = 0;
  const flush = (upTo: number): void => { if (upTo > from) out.push(...textNodes(units, from, upTo, ink, `t${from}`)); };
  let i = 0;
  while (i < to) {
    const u = units[i]!;
    if (u.kind === 'band') {
      flush(i);
      /* One image's bands are consecutive and count up from 0, so another image of the same address starts at band 0 again. */
      let end = i + 1;
      while (end < to && units[end]!.kind === 'band' && (units[end] as { band: number }).band === (units[end - 1] as { band: number }).band + 1) end++;
      const bandsOut = end - i;
      out.push(
        <span key={`i${i}`} className="dw-slog-image" data-kb-slog-image="" data-kb-bands-out={bandsOut}>
          <img src={u.src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
          <span className="dw-slog-mask" style={{ top: `${(bandsOut / u.bands) * 100}%` }} />
        </span>,
      );
      i = end;
      from = i;
      continue;
    }
    if (u.link !== undefined) {
      flush(i);
      let all = i;
      while (all < units.length && (units[all] as { link?: number }).link === u.link) all++;
      const stop = Math.min(all, to);
      let split = i;
      while (split < stop && (units[split] as Char).part !== 'address') split++;
      const words = textNodes(units, i, split, ink, `l${i}w`);
      out.push(
        all <= to
          ? <a key={`l${i}`} className="dw-slog-link" href={u.href} target="_blank" rel="noopener noreferrer">{words}</a>
          : <span key={`l${i}`} className="dw-slog-dead">{words}</span>,
        ...textNodes(units, split, stop, ink, `l${i}a`),
      );
      i = stop;
      from = i;
      continue;
    }
    i++;
  }
  flush(i);
  return out;
}

/** What is not out yet, laid out hidden in its place: its text, and each image that has not begun as a box at full height with no band showing. */
function drawRest(units: readonly Unit[], from: number, ink: Ink): ReactNode[] {
  const out: ReactNode[] = [];
  let start = from;
  const flush = (upTo: number): void => { if (upTo > start) out.push(...textNodes(units, start, upTo, ink, `r${start}t`)); };
  for (let i = from; i < units.length; i++) {
    const u = units[i]!;
    if (u.kind === 'char') continue;
    /* An image that began before `from` has its box drawn with the words that are out; its other bands add nothing. */
    if (i > 0 && units[i - 1]!.kind === 'band' && (units[i - 1] as { band: number }).band + 1 === u.band) { start = i + 1; continue; }
    if (i === from && u.band > 0) { start = i + 1; continue; }
    flush(i);
    start = i + 1;
    out.push(
      <span key={`r${i}`} className="dw-slog-image" data-kb-slog-image="" data-kb-bands-out={0}>
        <img src={u.src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
        <span className="dw-slog-mask" style={{ top: '0%' }} />
      </span>,
    );
  }
  flush(units.length);
  return out;
}

/** How many cells of its face fit across the terminal's text, as the bench's `cols()` measures them: the pre's width over one character's. 0 where nothing can be measured. */
function columnsOf(pre: HTMLElement): number {
  const probe = document.createElement('span');
  probe.textContent = 'M'.repeat(50);
  probe.setAttribute('style', 'position:absolute;visibility:hidden;white-space:pre');
  pre.parentElement?.append(probe);
  const one = probe.getBoundingClientRect().width / 50;
  probe.remove();
  const across = pre.getBoundingClientRect().width;
  return one > 0 && across > 0 ? Math.max(1, Math.floor(across / one + 1e-6)) : 0;
}

/** The height of one line of the terminal's face, from a probe of four lines. 0 where nothing can be measured. */
function lineHeightOf(pre: HTMLElement): number {
  const probe = document.createElement('div');
  probe.textContent = 'M\nM\nM\nM';
  probe.setAttribute('style', 'position:absolute;visibility:hidden;white-space:pre');
  pre.parentElement?.append(probe);
  const height = probe.getBoundingClientRect().height / 4;
  probe.remove();
  return height;
}

/** `lessMotion`, kept current: it follows the glass's setting and the system's, so a toggle while the terminal is up takes hold at once. */
function useLessMotion(): boolean {
  const [less, setLess] = useState(lessMotion);
  useEffect(() => {
    const update = (): void => setLess(lessMotion());
    const media = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    media?.addEventListener?.('change', update);
    const watch = typeof MutationObserver === 'function' ? new MutationObserver(update) : null;
    watch?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-kb-motion'] });
    update();
    return () => { media?.removeEventListener?.('change', update); watch?.disconnect(); };
  }, []);
  return less;
}

/** The reader's own wish for less motion: the glass's setting, else the system's. */
function lessMotion(): boolean {
  const root = document.documentElement.getAttribute('data-kb-motion');
  if (root === 'reduce') return true;
  if (root === 'full') return false;
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function ConsoleSlogEffect({ post, body: drawnBody, plays, released, reader, moment, show, followed, release, children }: EffectProps) {
  const { settings } = useKayfa();
  const slog: SlogSettings = {
    rhythmMs: settings.cardSettings['consoleSlog.rhythmMs'] ?? DEFAULTS.rhythmMs,
    perStep: settings.cardSettings['consoleSlog.perStep'] ?? DEFAULTS.perStep,
    mostPerPress: settings.cardSettings['consoleSlog.mostPerPress'] ?? DEFAULTS.mostPerPress,
    drain: settings.cardSettings['consoleSlog.drain'] ?? DEFAULTS.drain,
    bands: settings.cardSettings['consoleSlog.bands'] ?? DEFAULTS.bands,
    near: settings.cardSettings['consoleSlog.near'] ?? DEFAULTS.near,
  };
  const playId = plays[0]?.id ?? '';
  /* The words the reader would see now: the rewound version's under a live rewind (the one the BBCode renderer draws, `EffectProps.body`), the post's own otherwise. */
  const words = drawnBody ?? post.currentPayload.body;
  const body = typeof words === 'string' ? words : '';
  /* The forms: every card around this one lends its runs' plain forms (`useTextLayers`), and its ground (`useGround`). Computed from the post and the runs alone, never per press. */
  const runs = useTextLayers();
  const ground = useGround();
  const [columns, setColumns] = useState(0);
  const stream = useMemo(() => streamOf(parse(body), runs, slog.bands), [body, runs, slog.bands]);
  const laid = useMemo(() => linesOf(stream, columns), [stream, columns]);
  const units = laid.units;
  const counts = useMemo(() => countsOf(units), [units]);
  const total = units.length;
  const ownTotal = counts.first.length - 1;
  const live = moment === null;
  /* The reader's own place: in the browser's memory on a live post, and the screen's alone in a moment. */
  const memory = useMemo(() => (live && playId !== '' ? readerMemory(playId, kept) : null), [live, playId]);

  /* The place is the post's own units passed, and the form units typed after them: a different width or a play that lands before the cursor changes the units, never the place. */
  const [place, setPlace] = useState<Place>(() => ({ own: Math.min(ownTotal, memory?.get()?.shown ?? 0), extra: 0 }));
  const out = indexOf(units, counts, place);
  const outRef = useRef(out);
  outRef.current = out;
  const streak = useRef(0);
  const last = useRef<number | null>(null);
  const releasing = useRef(false);
  const shown = Math.min(out, total);
  const done = total > 0 && shown >= total;
  const free = released.has(playId);

  /* An edit that shortens the post trims the count; the memory keeps what is out. */
  useEffect(() => { if (place.own > ownTotal) setPlace({ own: ownTotal, extra: 0 }); }, [place.own, ownTotal]);
  /* Only the post's own units are saved (design section 4), so a trailing form (an appendix, an `after`) is typed again on every reload: the place is what the post itself has said. */
  useEffect(() => { if (live && place.own <= ownTotal) memory?.set({ shown: place.own }); }, [live, memory, place.own, ownTotal]);

  const letGo = useCallback((): void => {
    if (!live || releasing.current || free) return;
    releasing.current = true;
    void release(playId).then((answer) => { if (!answer.ok) releasing.current = false; }, () => { releasing.current = false; });
  }, [live, free, release, playId]);
  /* The last unit out releases the reader; one that did not land is tried again on the next press (`press`). */
  useEffect(() => { if (done) letGo(); }, [done, letGo]);

  /* The first character typed is the reader following the cue: a press that types something, never mounting, never a moment's. Said once. */
  /* The drive lamp: lit by a press that types, put out by one timer that each press restarts (never one for each press), and cleared when the terminal goes. */
  const reduced = useLessMotion();
  const reducedNow = useRef(reduced);
  reducedNow.current = reduced;
  const [lampAt, setLampAt] = useState<number | null>(null);
  const lamp = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (lamp.current !== null) clearTimeout(lamp.current); }, []);
  const followedOnce = useRef(false);
  const followedNow = useRef(followed);
  followedNow.current = followed;
  const press = useCallback((): void => {
    const now = Date.now();
    streak.current = nextStreak(streak.current, last.current === null ? Infinity : now - last.current, slog);
    last.current = now;
    const was = Math.min(outRef.current, total);
    if (was >= total) { letGo(); return; }
    const next = advance(units, was, pressWorth(streak.current, slog));
    outRef.current = next;
    if (next > was) {
      setLampAt(now);
      if (lamp.current !== null) clearTimeout(lamp.current);
      lamp.current = setTimeout(() => { lamp.current = null; setLampAt(null); }, reducedNow.current ? DRIVE_MS.hold : DRIVE_MS.flicker);
    }
    if (live && next > was && !followedOnce.current) { followedOnce.current = true; followedNow.current(); }
    /* Only a press tells the runs: a place that is loaded, or kept past a run, tells no one. */
    tell(laid, counts, was, next, slog.near);
    setPlace(placeOf(counts, next));
  }, [total, units, laid, counts, slog.rhythmMs, slog.perStep, slog.mostPerPress, slog.drain, slog.near, letGo, live]); // eslint-disable-line react-hooks/exhaustive-deps

  /* The Lens: how far the reader has got, and the one way out. Counted in what is typed, so a form's characters count and a ghost does not. */
  const typedOut = counts.typed[shown] ?? 0;
  const typedTotal = counts.typed[total] ?? 0;
  useEffect(() => {
    if (free || total === 0) return;
    const view: CardView = { progress: typedTotal === 0 ? null : typedOut / typedTotal, state: done ? 'Typed out for you' : `${typedOut} of ${typedTotal} typed for you`, ends: ENDS, yours: !done, controls: [], notes: {} };
    show(view);
  }, [show, typedOut, typedTotal, total, done, free]);
  useEffect(() => () => show(null), [show]);

  /* The layers, over the content area (or the host where there is none): the ground, the dark corners and the glow under the words; the scanlines, the glass, the bezel, the badge and the drive lamp over them. */
  const host = useRef<HTMLDivElement>(null);
  const groundLayer = useRef<HTMLDivElement>(null);
  const corners = useRef<HTMLDivElement>(null);
  const glow = useRef<HTMLDivElement>(null);
  const scan = useRef<HTMLDivElement>(null);
  const glass = useRef<HTMLDivElement>(null);
  const bezel = useRef<HTMLDivElement>(null);
  const badge = useRef<HTMLDivElement>(null);
  const drive = useRef<HTMLDivElement>(null);
  const pre = useRef<HTMLPreElement>(null);
  const drawn = !free && total > 0;
  /* The terminal's ground, its dark corners and its glow are layers of their own under the redrawn words, so they lie in the content area's `ground` band (engine/ui/cards/effect-bands.ts), one slot for the three. The scanlines, glass, bezel, badge and lamp lie over the words, in no band: they stay in the host. The redrawn words themselves are the terminal's own text, in the flow, and stay. */
  const slot = useBand(host, 'ground', drawn ? { play: playId, at: plays[0]?.playedAt ?? post.createdAt } : null);
  /* The slot arrives a commit after the terminal is drawn: the measure below reads it from here and is asked again (`placeAgain`) when it comes, so the area's listeners and the room are set once. */
  const slotNow = useRef(slot);
  slotNow.current = slot;
  const placeAgain = useRef<() => void>(() => {});
  /* What the area's press needs, current at each press: the terminal's own press, and the covers on the post (read below). */
  const pressNow = useRef<(e: globalThis.PointerEvent) => void>(() => {});
  /* The mousedown that follows such a press: its default would move focus to the article, off the prompt bar, so it is stopped exactly where the press types. */
  const keepFocusNow = useRef<(e: globalThis.MouseEvent) => void>(() => {});
  const coversNow = useRef<ReturnType<typeof useCovers>['covers']>([]);
  useLayoutEffect(() => {
    const el = host.current;
    if (!drawn || !el) return;
    let area: HTMLElement | null = null;
    const onArea = (e: globalThis.PointerEvent): void => pressNow.current(e);
    const onAreaDown = (e: globalThis.MouseEvent): void => keepFocusNow.current(e);
    let placed: BodyBox | null = null;
    let padded = '';
    /* The area's room for the post's other words, and (slog.css) their bright ink, which is drawn under this card's own mark, never the engine's shared one that Feelin' Fab owns: marked here, before the area is measured, so the first measure is of the area as it will stand. */
    const room = (to: HTMLElement, on: boolean): void => { to.toggleAttribute(ROOM, on); };
    const measure = (): void => {
      const now = bodyOf(el);
      if (now !== area) {
        if (area) { resize?.unobserve(area); area.removeEventListener('pointerdown', onArea); area.removeEventListener('mousedown', onAreaDown); room(area, false); }
        if (now) { resize?.observe(now); now.addEventListener('pointerdown', onArea); now.addEventListener('mousedown', onAreaDown); room(now, true); }
        area = now;
        el.toggleAttribute('data-kb-bleed', area !== null && slotNow.current !== null);
      }
      const box = bodyBox(el, area);
      /* The words' room from the case, set with the layers in this one effect so the first paint has it; it depends on the host's size too, so a box that moved nothing is still measured. Read with the row laid flat, as the box is. */
      const here = unturned(el, () => el.getBoundingClientRect());
      const pads = screenPads(box, { w: here.width, h: here.height });
      const key = `${pads.top} ${pads.right} ${pads.bottom} ${pads.left}`;
      if (placed && sameBox(box, placed) && key === padded) return;
      if (key !== padded) {
        padded = key;
        for (const side of ['top', 'right', 'bottom', 'left'] as const) el.style.setProperty(`--dw-slog-pad-${side}`, `${pads[side]}px`);
      }
      placed = box;
      const { edge, drive: well } = MONITOR;
      /* The screen is what the bezel leaves: the corners and the glow lie on it, the glass 2 px further out under the case's lip. */
      const screen = (out: number): BodyBox => ({ left: box.left + edge.side - out, top: box.top + edge.top - out, w: Math.max(0, box.w - 2 * (edge.side - out)), h: Math.max(0, box.h - edge.top - edge.foot + 2 * out) });
      for (const layer of [scan.current, bezel.current]) if (layer) placeLayer(layer, box);
      /* The ground, corners and glow lie in the band's slot, which fills the area's padding box: the same box, from the slot's own corner. */
      if (groundLayer.current) placeLayer(groundLayer.current, { left: 0, top: 0, w: box.w, h: box.h });
      for (const layer of [corners.current, glow.current]) if (layer) placeLayer(layer, { ...screen(0), left: edge.side, top: edge.top });
      if (glass.current) placeLayer(glass.current, screen(2));
      /* The badge's picture is centered on the area's width, its middle `BADGE.bottom` from the area's bottom border: it keeps its size at every width, and the bezel's middle stretches under it. */
      if (badge.current) placeLayer(badge.current, { left: box.left + (box.w - BADGE.w) / 2, top: box.top + box.h - BADGE.bottom - BADGE.h / 2, w: BADGE.w, h: BADGE.h });
      /* The lamp's picture is 24 px (the well's 5 and its glow) about the well's middle, measured from the area's right and bottom borders. */
      if (drive.current) placeLayer(drive.current, { left: box.left + box.w - well.right - 12, top: box.top + box.h - well.bottom - 12, w: 24, h: 24 });
    };
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    resize?.observe(el);
    measure();
    placeAgain.current = () => { el.toggleAttribute('data-kb-bleed', area !== null && slotNow.current !== null); placed = null; measure(); };
    return () => { placeAgain.current = () => {}; resize?.disconnect(); area?.removeEventListener('pointerdown', onArea); area?.removeEventListener('mousedown', onAreaDown); if (area) room(area, false); el.removeAttribute('data-kb-bleed'); };
  }, [drawn]);
  /* The ground, corners and glow are in the slot only once it has arrived: the layers are placed (and the host bled into the area) then. */
  useLayoutEffect(() => { placeAgain.current(); }, [slot]);

  /* The terminal's columns: measured when it is drawn and when its width changes, never on a press; and with the row laid flat, since a row a fold is turning draws the probe, which lies lower, narrower than the terminal. */
  useLayoutEffect(() => {
    const el = pre.current;
    if (!drawn || !el) return;
    let width = -1;
    const remeasure = (): void => unturned(el, () => {
      const now = el.getBoundingClientRect().width;
      if (now === width) return;
      width = now;
      setColumns(columnsOf(el));
    });
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(remeasure) : null;
    resize?.observe(el);
    remeasure();
    return () => resize?.disconnect();
  }, [drawn]);

  /* The ground: each line's color in turn, lifted until it reads on the terminal's ground, and a sparkle in the empty cells (still under reduced motion). */
  const colors = useMemo(() => ground.inks?.map((ink) => lifted(ink, GROUND)), [ground.inks]);
  const [frame, setFrame] = useState(0);
  const moving = drawn && ground.sparkles.some((sp) => !sp.still);
  useEffect(() => {
    if (!moving || reduced) return;
    const timer = setInterval(() => setFrame((f) => f + 1), 700);
    return () => clearInterval(timer);
  }, [moving, reduced]);
  const lengths = useMemo(() => {
    const widths: number[] = [];
    for (const u of units) if (u.kind === 'char') widths[u.row ?? 0] = (widths[u.row ?? 0] ?? 0) + [...u.ch].length;
    return Array.from(widths, (w) => w ?? 0);
  }, [units]);
  /* An image is a block of its own: the lines it renders, measured, with the row laid flat, when it starts to be drawn and when it resizes (it loads late), so the sparkle's rows line up with the text below it. */
  const images = useMemo(() => {
    const found: { row: number; start: number }[] = [];
    units.forEach((u, i) => { if (u.kind === 'band' && (i === 0 || units[i - 1]!.kind !== 'band' || (units[i - 1] as { band: number }).band + 1 !== u.band)) found.push({ row: u.row ?? 0, start: i }); });
    return found;
  }, [units]);
  const started = images.filter((im) => im.start < shown).length;
  const [bandRows, setBandRows] = useState<readonly number[]>([]);
  useLayoutEffect(() => {
    const el = pre.current;
    if (!drawn || !el || images.length === 0 || ground.sparkles.length === 0) return;
    const boxes = [...el.querySelectorAll<HTMLElement>('[data-kb-slog-image]')];
    const measure = (): void => unturned(el, () => {
      const line = lineHeightOf(el);
      if (!(line > 0)) return;
      /* A box's margins are a third of a line between them. */
      const next = boxes.map((box) => Math.max(1, Math.round((box.getBoundingClientRect().height + line / 3) / line)));
      setBandRows((now) => (now.length === next.length && now.every((n, i) => n === next[i]) ? now : next));
    });
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    for (const box of boxes) resize?.observe(box);
    measure();
    return () => resize?.disconnect();
  }, [drawn, images, started, columns, ground.sparkles.length]);
  const sparkles = useMemo(() => {
    if (columns <= 0 || ground.sparkles.length === 0) return [];
    /* The cells the words fill, a row at a time down the screen: an image counts as the rows it renders, which are filled whole. */
    const filled: number[] = [];
    const lastRow = Math.max(lengths.length - 1, ...images.map((im) => im.row));
    for (let row = 0; row <= lastRow; row++) {
      images.forEach((im, n) => { if (im.row === row) for (let r = 0; r < (bandRows[n] ?? 1); r++) filled.push(columns); });
      filled.push(lengths[row] ?? 0);
    }
    return ground.sparkles.map((sp) => sparkleRows(sp, sp.still || reduced ? 0 : frame, columns, Math.max(1, filled.length), (row) => filled[row] ?? 0));
  }, [ground.sparkles, columns, lengths, images, bandRows, frame, reduced]);

  /* What is drawn depends on the units, the place and the line colors alone: a sparkle's tick redoes neither. */
  const offsets = useMemo(() => charsOf(units), [units]);
  /* The covers on the post, read at a press by the area's own judging below. */
  const { covers } = useCovers();
  coversNow.current = covers;
  /*
   * The words the covers hold (typed or not), judged by the engine's own judging of a post's words (judged.ts; issue #1951), so a selection, a quote, Tab and a screen reader follow the same two judgments here as on any post:
   * `covered` by `at`, `unread` by `reading`, a press noted with its stamp anywhere in the post's words box, a selection's start judged again, and the pieces a selection lies on held. It judges when the covers change, when the
   * terminal resizes, when its text changes and when it is drawn with new units (`layout`: a rewrap at new columns moves words with no change of text, issue #2005), never on a press that only types (the untyped words are laid out in place after the cursor, which takes no room, slog.css, so a press moves none and the
   * text is the same) or a pointer move. Tab and focus are the words box's own judging's, which reaches the terminal's prompt and links.
   */
  const store = useCoversStore();
  const [judged, setJudged] = useState<{ readonly box: HTMLElement; readonly pressIn: HTMLElement } | null>(null);
  useLayoutEffect(() => {
    const el = pre.current;
    setJudged(drawn && el ? { box: el, pressIn: el.closest<HTMLElement>(`[${WORDS_BOX}]`) ?? el } : null);
  }, [drawn]);
  const slogWords = useJudgedWords(judged?.box ?? null, store, { attr: 'data-kb-slog-at', pressIn: judged?.pressIn ?? null, tabs: false, layout: units });
  const cover = useMemo(() => (slogWords.on ? { covered: slogWords.covered, unread: slogWords.unread } : null), [slogWords.on, slogWords.covered, slogWords.unread]);
  const cuts = useMemo(() => new Set(slogWords.cuts), [slogWords.cuts]);
  const ink = useMemo<Ink>(() => ({ colors, cover, cuts, offsets }), [colors, cover, cuts, offsets]);
  const shownNodes = useMemo(() => draw(units, shown, ink), [units, shown, ink]);
  const restNodes = useMemo(() => drawRest(units, shown, ink), [units, shown, ink]);

  const bar = useRef<HTMLDivElement>(null);
  /* The button's name is its visible prompt (WCAG 2.5.3, label in name); what to do with it is its description. */
  const how = useId();
  if (free || total === 0) return <>{children}</>;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.nativeEvent.isComposing || e.key === 'Process') return;
    /* Only typing keys press: a character (Space among them), Enter and Backspace. Function keys, arrows, paging, Escape and Tab keep doing what they do. */
    if (e.key.length !== 1 && e.key !== 'Enter' && e.key !== 'Backspace') return;
    /* A live link is a link: Enter follows it. */
    if (e.target instanceof Element && e.target.closest('a') !== null) return;
    e.preventDefault();
    press();
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>): void => {
    /* The engine's gate stops a covered press in capture, before this runs; this check is defense in depth, for a press the gate did not see. */
    if (pressCovered(e.nativeEvent)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target instanceof Element && e.target.closest('a') !== null) return;
    bar.current?.focus({ preventScroll: true });
    press();
  };
  /* The monitor is the whole content area: a press that lands on the area outside the terminal (the case's foot, its badge and button, its edge, the screen below the words) types as one on the terminal does. The gate listens on the words box, inside the area, so it never sees such a press; it is judged here the same way (a lifted thing is its own, a cover over the point holds it), and what is in the area and is not the terminal's (a control, a link, another area's box) keeps its own press. */
  const areaPress = (e: globalThis.MouseEvent): boolean => {
    const target = e.target instanceof Element ? e.target : null;
    const area = host.current ? bodyOf(host.current) : null;
    if (!target || !area || target.closest('[data-kb-slog-term]') !== null || target.closest('[data-kb-content-area]') !== area) return false;
    /* Only the monitor's own parts type: the area's bare box (its padding, the case's foot and edge), what is inside the slog host, and the case's empty space under a block of the post's other words (the signature, the Last edited line, the ruling tag, the violation notice sit in boxes as wide as the post, under the badge and the power button). A word of those is its own: it keeps its press and its selection. */
    if (target !== area && !host.current?.contains(target) && overWords(target, e.clientX, e.clientY)) return false;
    const own = target.closest('a, button, input, select, textarea, label, summary, [role], [tabindex], [contenteditable]');
    if ((own !== null && own !== area && area.contains(own)) || liftedOver(target, area)) return false;
    if (pressCovered(e) || coversNow.current.some((c) => c.at(e.clientX, e.clientY, e.timeStamp))) return false;
    if (e.button !== 0) return false;
    return true;
  };
  pressNow.current = (e) => {
    if (!areaPress(e)) return;
    bar.current?.focus({ preventScroll: true });
    press();
  };
  /* The browser's default mousedown would focus the article and take focus off the bar the press just gave it, so the next key would type nothing. It is stopped only where the press types: a covered or non-primary press typed nothing, and a control, link, lifted thing, nested area or the terminal itself keeps its default. */
  keepFocusNow.current = (e) => { if (areaPress(e)) e.preventDefault(); };
  /* An assistive technology's activation arrives as a click with no pointer before it (detail 0); a real click's press was its pointer's (and a covered click never gets here: the gate stops it in capture, so `pressCovered` is defense in depth). */
  const onClick = (e: MouseEvent<HTMLDivElement>): void => {
    if (e.detail !== 0 || pressCovered(e.nativeEvent)) return;
    if (e.target instanceof Element && e.target.closest('a') !== null) return;
    press();
  };

  return (
    <div ref={host} className="dw-slog" data-kb-slog="">
      {slot && createPortal(
        <>
          <div ref={groundLayer} className="dw-slog-ground" aria-hidden="true" />
          <div ref={corners} className="dw-slog-corners" aria-hidden="true" />
          <div ref={glow} className="dw-slog-glow" aria-hidden="true" />
        </>,
        slot,
      )}
      <div className="dw-slog-term" data-kb-slog-term="" onKeyDown={onKeyDown} onPointerDown={onPointerDown} onClick={onClick}>
        <div ref={bar} className="dw-slog-bar" role="button" tabIndex={0} aria-describedby={how}>{`C:\\DW\\POSTS> type ${post.seq ?? 'post'}.txt`}</div>
        <span id={how} hidden>{NAME}</span>
        <div className="dw-slog-screen">
          {sparkles.map((rows, n) => <pre key={n} className="dw-slog-sparkle" data-kb-slog-sparkle="" aria-hidden="true">{rows.join('\n')}</pre>)}
          <pre ref={pre} className="dw-slog-out" data-kb-slog-out="">
            <span data-kb-slog-shown="">{shownNodes}</span>
            <span className="dw-slog-cursor" data-kb-cursor="" aria-hidden="true" {...(done ? { 'data-kb-still': '' } : {})} />
            <span className="dw-slog-rest" data-kb-slog-rest="" aria-hidden="true">{restNodes}</span>
          </pre>
        </div>
      </div>
      <div ref={scan} className="dw-slog-scan" aria-hidden="true" />
      <div ref={glass} className="dw-slog-glass" aria-hidden="true" />
      <div ref={bezel} className="dw-slog-bezel" aria-hidden="true" />
      <div ref={badge} className="dw-slog-badge" aria-hidden="true" />
      <div ref={drive} className="dw-slog-drive" aria-hidden="true" {...(driveLit(lampAt, Date.now(), reduced) ? { 'data-kb-lit': '' } : {})} />
    </div>
  );
}
