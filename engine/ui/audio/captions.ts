/**
 * The caption stack's store (the sound stack plan, Task 2): what the page says in words for a reader with the sound off, and for one with it on.
 * No React.
 *
 * The store holds lines, oldest first, in the order each first showed. `say` shows a line for `ms`; the same words and ink said again while
 * that said line shows are not a second line but a count on the first (`count` goes up, the line's end moves to the later of the two, and its
 * place does not move). At most `CAPTIONS_SHOWN` lines show: a new say that would make more pushes the oldest said line out. `hold` and
 * `release` are for a loop's caption: a held line stays until it is released and is never pushed out, so holds can take the stack past the
 * limit; two holds with the same words share one line. A say with the words and ink of a held line folds into it: no line and no count. Every
 * line names its way out: a said line ends by itself, a hold ends at its release (the sound that holds it releases it when the sound stops),
 * and `reset` ends everything.
 *
 * Every say and hold has a kind, `important` or `incidental`, and the store has a level, `off`, `important` (the start) or `all`. A kind is
 * shown at `all`; `important` is shown at `important`; nothing is shown at `off`. A say whose kind is not shown is dropped: no line, no count,
 * no announcement, and it never appears later. A hold whose kind is not shown is kept but hidden: it is in no line, counts toward no limit and
 * announces nothing, and its way out is the same as any hold's, its release (the level can show it again at any time). A say folds only into a
 * line that is shown; a said line is important once any important say has joined it, and a held line is important while any of its holds
 * is. Lowering the level removes the lines it no longer shows at once, and their timers, without announcing a total; raising it shows the
 * hidden holds, in the order they were first held, announcing nothing. `reset` leaves the level as it is.
 *
 * A hold that arrives after a said line with the same words is a line of its own; later says fold into the held one, and the older said line
 * is left to end by itself.
 *
 * The announcements are what a screen reader's live region holds. A new said line announces its text at once; a count that has grown is announced
 * as "text, N times" once the repeats go quiet for `QUIET_MS`, or as the line leaves (at its end, or pushed out), whichever is first. A held
 * line announces nothing when it is held, but the first say that folds into it announces its words once (later folds announce nothing more, and
 * a release of one of several holders does not start that over). Each announcement removes itself after `SAID_MS`, and `reset` is not a leave.
 */
export const CAPTIONS_SHOWN = 3;
export const QUIET_MS = 700;
export const SAID_MS = 2500;

export type CaptionKind = 'important' | 'incidental';
export type CaptionLevel = 'off' | 'important' | 'all';

export interface CaptionWords {
  readonly kind: CaptionKind;
  readonly text: string;
  /** A CSS color for the dot that leads the words (a glass token, as `var(--kb-glass-salty)`). */
  readonly ink?: string;
}

export interface CaptionLine extends CaptionWords {
  /** Stable for the line's life, so the stack keys on it. */
  readonly id: number;
  readonly held: boolean;
  /** How many says this line has had; 1 for a held line. */
  readonly count: number;
}

export interface Announcement { readonly seq: number; readonly text: string }

export interface Captions {
  say(words: CaptionWords & { readonly ms: number }): void;
  hold(id: string, words: CaptionWords): void;
  release(id: string): void;
  /** Clears every line, hold, announcement and pending timer, for a test or an instance that tears the page down; subscribers stay and are told. */
  reset(): void;
  level(): CaptionLevel;
  setLevel(level: CaptionLevel): void;
  subscribe(listener: () => void): () => void;
  /** The lines showing, oldest first; the same array until something changes. */
  lines(): readonly CaptionLine[];
  /** What the live region holds now, oldest first; the same array until something changes. */
  announcements(): readonly Announcement[];
}

interface Entry {
  readonly id: number;
  readonly text: string;
  readonly ink: string | undefined;
  readonly held: boolean;
  /** Whether any say or hold on it was important. */
  important: boolean;
  count: number;
  /** A said line's end, as `Date.now()` time. */
  end: number;
  endTimer: ReturnType<typeof setTimeout> | null;
  quietTimer: ReturnType<typeof setTimeout> | null;
  /** The count the live region was last told of. */
  announced: number;
  /** A held line's hold ids and their kinds. */
  readonly holders: Map<string, CaptionKind>;
  /** A held line: whether a say folded into it has been announced. */
  foldAnnounced: boolean;
}

export function createCaptions(): Captions {
  const listeners = new Set<() => void>();
  let level: CaptionLevel = 'important';
  /* The lines showing, in the order each first showed. */
  let entries: Entry[] = [];
  /* Holds the level does not show, kept until released; ordered by first held when they show. */
  let hidden: Entry[] = [];
  /* Hold id -> the held entry it is on. */
  const holds = new Map<string, Entry>();
  let announcements: Announcement[] = [];
  const announcementTimers = new Set<ReturnType<typeof setTimeout>>();
  let nextId = 0;
  let nextSeq = 0;
  let linesCache: readonly CaptionLine[] = [];
  let annsCache: readonly Announcement[] = [];
  let linesDirty = false;
  let annsDirty = false;

  const commit = () => {
    if (!linesDirty && !annsDirty) return;
    if (linesDirty) linesCache = entries.map((e) => ({ id: e.id, kind: e.important ? 'important' as const : 'incidental' as const, text: e.text, ink: e.ink, held: e.held, count: e.count }));
    if (annsDirty) annsCache = announcements.slice();
    linesDirty = false;
    annsDirty = false;
    for (const l of [...listeners]) l();
  };
  const shows = (important: boolean) => level === 'all' || (level === 'important' && important);
  const same = (e: Entry, text: string, ink: string | undefined, held: boolean) => e.held === held && e.text === text && e.ink === ink;
  const announce = (text: string) => {
    const a: Announcement = { seq: ++nextSeq, text };
    announcements.push(a);
    annsDirty = true;
    const t = setTimeout(() => {
      announcementTimers.delete(t);
      announcements = announcements.filter((x) => x !== a);
      annsDirty = true;
      commit();
    }, SAID_MS);
    announcementTimers.add(t);
  };
  const announceTotal = (e: Entry) => {
    if (e.count <= e.announced) return;
    e.announced = e.count;
    announce(`${e.text}, ${e.count} times`);
  };
  const clearTimers = (e: Entry) => {
    if (e.endTimer !== null) clearTimeout(e.endTimer);
    if (e.quietTimer !== null) clearTimeout(e.quietTimer);
    e.endTimer = null;
    e.quietTimer = null;
  };
  /* A said line leaves at its end or when a newer line pushes it out; its total is announced either way. */
  const leave = (e: Entry) => {
    clearTimers(e);
    announceTotal(e);
    entries = entries.filter((x) => x !== e);
    linesDirty = true;
  };
  const removeHeld = (e: Entry) => {
    entries = entries.filter((x) => x !== e);
    hidden = hidden.filter((x) => x !== e);
  };
  /* What the lines show, as far as a hold, a release or a level can change it; hidden holds are not in it. */
  const shownKey = () => entries.map((e) => `${e.id}${e.important ? 'i' : 'n'}`).join(',');
  const track = (change: () => void) => {
    const before = shownKey();
    change();
    if (shownKey() !== before) linesDirty = true;
  };
  const refreshImportant = (e: Entry) => { e.important = [...e.holders.values()].includes('important'); };
  const newEntry = (text: string, ink: string | undefined, held: boolean, important: boolean, end: number): Entry =>
    ({ id: nextId++, text, ink, held, important, count: 1, end, endTimer: null, quietTimer: null, announced: 1, holders: new Map(), foldAnnounced: false });
  /* Puts a held entry in the lines or the hidden list, whichever the level says. */
  const settle = (e: Entry) => {
    const visible = shows(e.important);
    const inLines = entries.includes(e);
    if (visible && !inLines) {
      hidden = hidden.filter((x) => x !== e);
      entries.push(e);
    } else if (!visible && inLines) {
      entries = entries.filter((x) => x !== e);
      hidden.push(e);
    } else if (!visible && !hidden.includes(e)) hidden.push(e);
  };
  const scheduleEnd = (e: Entry) => {
    if (e.endTimer !== null) clearTimeout(e.endTimer);
    e.endTimer = setTimeout(() => { e.endTimer = null; leave(e); commit(); }, Math.max(0, e.end - Date.now()));
  };
  const scheduleQuiet = (e: Entry) => {
    if (e.quietTimer !== null) clearTimeout(e.quietTimer);
    e.quietTimer = setTimeout(() => { e.quietTimer = null; announceTotal(e); commit(); }, QUIET_MS);
  };

  return {
    say({ text, ink, kind, ms }) {
      if (!shows(kind === 'important')) return;
      const heldLine = entries.find((e) => same(e, text, ink, true));
      if (heldLine) {
        if (!heldLine.foldAnnounced) {
          heldLine.foldAnnounced = true;
          announce(text);
          commit();
        }
        return;
      }
      const end = Date.now() + ms;
      const found = entries.find((e) => same(e, text, ink, false));
      if (found) {
        found.count += 1;
        if (kind === 'important') found.important = true;
        linesDirty = true;
        if (end > found.end) { found.end = end; }
        scheduleEnd(found);
        scheduleQuiet(found);
        commit();
        return;
      }
      if (entries.length >= CAPTIONS_SHOWN) {
        const oldest = entries.find((e) => !e.held);
        if (oldest) leave(oldest);
      }
      const e = newEntry(text, ink, false, kind === 'important', end);
      entries.push(e);
      linesDirty = true;
      scheduleEnd(e);
      announce(text);
      commit();
    },
    hold(id, { text, ink, kind }) {
      const old = holds.get(id);
      if (old && same(old, text, ink, true) && old.holders.get(id) === kind) return;
      track(() => {
        if (old && same(old, text, ink, true)) {
          /* The same words and ink with another kind: the entry stays where it is. */
          old.holders.set(id, kind);
          refreshImportant(old);
          settle(old);
          return;
        }
        if (old) {
          old.holders.delete(id);
          holds.delete(id);
          if (old.holders.size === 0) removeHeld(old);
          else { refreshImportant(old); settle(old); }
        }
        let target = [...entries, ...hidden].find((e) => same(e, text, ink, true));
        if (!target) target = newEntry(text, ink, true, false, 0);
        target.holders.set(id, kind);
        refreshImportant(target);
        holds.set(id, target);
        settle(target);
      });
      commit();
    },
    release(id) {
      const e = holds.get(id);
      if (!e) return;
      holds.delete(id);
      track(() => {
        e.holders.delete(id);
        if (e.holders.size === 0) removeHeld(e);
        else { refreshImportant(e); settle(e); }
      });
      commit();
    },
    reset() {
      for (const e of entries) clearTimers(e);
      for (const t of announcementTimers) clearTimeout(t);
      announcementTimers.clear();
      entries = [];
      hidden = [];
      holds.clear();
      announcements = [];
      linesDirty = linesCache.length > 0;
      annsDirty = annsCache.length > 0;
      const wasQuiet = !linesDirty && !annsDirty;
      commit();
      if (wasQuiet) for (const l of [...listeners]) l();
    },
    level: () => level,
    setLevel(next) {
      if (next === level) return;
      level = next;
      track(() => {
        /* A lowered level takes lines off silently (not as a leave, which announces a total); a raised one shows the hidden holds. */
        for (const e of [...entries]) {
          if (shows(e.important)) continue;
          clearTimers(e);
          entries = entries.filter((x) => x !== e);
          if (e.held) hidden.push(e);
        }
        const reveal = hidden.filter((e) => shows(e.important)).sort((a, b) => a.id - b.id);
        hidden = hidden.filter((e) => !reveal.includes(e));
        entries.push(...reveal);
      });
      commit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    lines: () => linesCache,
    announcements: () => annsCache,
  };
}

/** The page's one caption stack. */
export const captions: Captions = createCaptions();
export const say = captions.say;
export const hold = captions.hold;
export const release = captions.release;
export const reset = captions.reset;
export const subscribe = captions.subscribe;
