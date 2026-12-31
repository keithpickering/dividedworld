/**
 * The toasts (the alerts plan, Task 10; the alerts design, section 8; boards docs/research/2026-11-02-alerts/01-board-toasts.html and 05-phone.html): a
 * column above the HUD's seam, rising from Alerts, of the alerts that arrived live while the player is on the board. At most three show, oldest first
 * (the next rises as one goes); the rest fold into "+N more", which opens Alerts. Each holds its alert's icon in the ink of how it went, the line (the words of the Alerts
 * row, words.ts, and its look, icons.ts, so a toast and its row say the same thing), one link, when it arrived and a dismiss button.
 *
 * It stays about six seconds, and the clock stops while the pointer is on it or focus is in it: the time it had left is what it keeps. Motion slides
 * and fades it; under reduced motion it appears and leaves without moving at all (a plain element, no transform). The column is a polite live region
 * that is there before anything arrives, so each toast is announced as it is added.
 *
 * While the hand is open (`hold`) the column is hidden, the hand fans through the same corner; the toasts stay where they are in the live region, so
 * closing the hand does not draw them again, and their clocks stand still, so each keeps the time it had left and nothing is lost to the hand.
 *
 * What a screen reader is told is a region of its own, always drawn and visually hidden (a polite status), apart from the visual list: each toast is
 * announced once, as "line. detail", when it becomes visible, and a notice whose line changes under the same id once more. That is on arrival, or for one that arrived while the hand was open, when the hand closes.
 * Each announcement leaves the region after a couple of seconds, so it does not grow. A toast is a nudge, never a state: it names its way out (its dismiss button, or it fades by
 * itself) and everything it said is on the Alerts page. Only the kinds the player keeps on toast (toast-kinds.ts); every alert still counts.
 *
 * The page's own notices (`notices`: a play that failed after its form was left, cards/play.tsx) stand in the same column, under the alerts, in the
 * same toast. A notice is said nowhere else, so it has no clock: it stays until it is dismissed, and "+N more" neither counts nor clears it. While a
 * dialog or a card's own screen is open (`useModalOpen`, `composing`) it waits, undrawn, since it would cover the one and go unread behind the other,
 * and it is drawn and announced once that closes. It is about the player's own press, never what another did, so it wears no alert's look: its icon and
 * ink say what became of the press (`outcome`): it worked, it did not, or no answer came back (issue #2657).
 *
 * What a toast says is read for the alert alone: the Act it names and the Act that names, the thread's title and the character's public name, all public
 * reads, and a read that fails leaves the plain words ("your post was quoted") and a toast all the same.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { useKayfa } from '../context.tsx';
import type { Act, Alert, Id, KayfaApi } from '../data/api.ts';
import { bezier, useFeel, type ActiveFeel } from '../glass/motion.ts';
import { Link } from '../router.tsx';
import { GlassButton } from '../glass/Button.tsx';
import { useModalOpen } from '../modal.tsx';
import { GlassWaits } from '../wait.ts';
import { useCue } from '../glass/useCue.ts';
import { Pane } from '../glass/Pane.tsx';
import { AlertIcon } from './AlertIcon.tsx';
import { lookOf, type AlertLook } from './icons.ts';
import { useToastKinds } from './toast-kinds.ts';
import { toastsNow } from './toast-fresh.ts';
import { remember, type Arrival } from './useAlertFeed.ts';
import { readTrapActs } from './trap-reads.ts';
import { duelFoe, plainText, replierOf, wordsFor, type Way, type WordsContext } from './words.ts';
import './toasts.css';
import '../glass/wait.css';

/** How many show at once, and how long each stays (unpaused). */
export const TOASTS_SHOWN = 3;
export const TOAST_MS = 6000;
/** How long an announcement stays in the status region. */
export const SAID_MS = 2500;

interface Toast {
  readonly id: string;
  readonly order: number;
  /** An alert's kind, or what became of a notice's press. */
  readonly kind: Arrival['kind'] | NoticeOutcome;
  /** Its icon and ink, worked out where its words are. */
  readonly look: AlertLook;
  readonly line: string;
  readonly detail: string;
  readonly way: Way | null;
  /** When it arrived; null for a notice, which stays, so a time drawn once would go stale. */
  readonly at: string | null;
}

/** What became of the player's own press. */
export type NoticeOutcome = 'worked' | 'didNot' | 'unknown';

/** A notice's look says how the press went, in three drawings no alert has, so the shape tells them apart without the ink. */
const OUTCOMES: Readonly<Record<NoticeOutcome, AlertLook>> = {
  worked: { glyph: 'check-circle', ink: 'neon' },
  didNot: { glyph: 'x-circle', ink: 'salty' },
  unknown: { glyph: 'question', ink: 'ready' },
};

/** Something the page itself says, in the toasts' column. */
export interface Notice {
  readonly id: string;
  readonly line: string;
  readonly detail: string;
  /** A link to where the thing is; following it dismisses the notice. */
  readonly way?: Way;
  /** What became of the press it is about, which its icon and ink show. */
  readonly outcome: NoticeOutcome;
}
/** None: one array, so having none is never a change. */
export const NO_NOTICES: readonly Notice[] = [];
/** A notice as a toast. */
const noticeToast = (n: Notice): Toast => ({ id: n.id, order: 0, kind: n.outcome, look: OUTCOMES[n.outcome], line: n.line, detail: n.detail, way: n.way ?? null, at: null });

/** How long ago, in the toast's own short words. */
export function ago(at: string, now: number): string {
  const minutes = Math.floor(Math.max(0, now - Date.parse(at)) / 60_000);
  if (!Number.isFinite(minutes) || minutes < 1) return 'now';
  return minutes < 60 ? `${minutes} min` : minutes < 1440 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 1440)} d`;
}

/** The row an arrival is, with what the words need beside it, read as far as can be. */
async function read(api: KayfaApi, a: Arrival, base: Pick<WordsContext, 'instance' | 'ui' | 'perPage'>): Promise<{ row: Alert; ctx: WordsContext }> {
  const acts = new Map<Id, Act>();
  const names = new Map<Id, string>();
  const staff = new Set<Id>();
  /* New Turns are announced on `reach` as a `tally` (write_roster_entry, 0455), and their row in Alerts is a `roster`: the toast says that row's words. */
  const sub = a.kind === 'seasonNews' && a.sub === 'tally' ? 'roster' : a.sub;
  let row: Alert = { kind: a.kind, sub, act: a.act, character: a.character, at: a.at, thread: null, name: null, title: null, count: a.count ?? null };
  try {
    if (a.kind === 'update' && a.act !== null) {
      const update = (await api.updates()).find((u) => u.act === a.act);
      if (update) row = { ...row, name: update.name, title: update.title };
    } else if (a.act !== null && a.kind !== 'seasonNews') {
      const named = await api.actsById([a.act]);
      for (const x of named) acts.set(x.id, x);
      const play = acts.get(a.act);
      /* A card an admin ended is the card_end, then the play, then the post it landed on and that post's author. */
      /* Its own catch: a failed read here costs the toast the post's author, never the caster's name below. */
      const ofEnd = a.kind === 'cardEnded' && play?.targetActId ? play.targetActId : null;
      if (ofEnd) {
        try {
          for (const x of await api.actsById([ofEnd])) acts.set(x.id, x);
          const ended = acts.get(ofEnd);
          if (ended?.targetActId) for (const x of await api.actsById([ended.targetActId])) acts.set(x.id, x);
          const author = ended?.targetActId ? acts.get(ended.targetActId)?.character : null;
          if (author) for (const c of await api.characters([author])) names.set(c.id, c.name);
        } catch { /* the words fall back to "a post" */ }
      }
      /* A duel's ban says who it was against (its own catch: a failed read costs the toast that name alone). */
      const foe = a.kind === 'ruling' && a.sub === 'ban' ? duelFoe(play) : undefined;
      if (foe !== undefined) {
        try { for (const c of await api.characters([foe])) names.set(c.id, c.name); } catch { /* the words say "the other character" */ }
      }
      /* A plain reply names its writer (its own catch: a failed read costs the toast that name alone). */
      const replier = replierOf(row, play);
      if (replier !== undefined) {
        try { for (const c of await api.characters([replier])) names.set(c.id, c.name); } catch { /* the words say "got a reply" */ }
      }
      const target = play?.kind === 'card' && play.targetActId ? play.targetActId : null;
      if (target) for (const x of await api.actsById([target])) acts.set(x.id, x);
      const about = (target ? acts.get(target) : undefined) ?? play;
      const [title, who] = await Promise.all([
        about ? api.thread(about.thread).then((t) => t?.title ?? null, () => null) : null,
        a.character ? api.characters([a.character]).then((cs) => cs[0]?.name ?? null, () => null) : null,
      ]);
      row = { ...row, thread: about?.thread ?? null, title, name: who };
      /* A face-down card that struck: its spring, its set and the setter's character (its own catch inside). */
      if (a.kind === 'trapStruck' || a.kind === 'trapSprang') {
        const got = await readTrapActs(api, [row], acts);
        for (const [id, x] of got.acts) acts.set(id, x);
        for (const [id, n] of got.names) names.set(id, n);
        for (const id of got.staff) staff.add(id);
      }
    } else if (a.kind === 'settlement') {
      /* Its row is the player's own and says all it needs. */
    } else if (a.character !== null) {
      row = { ...row, name: (await api.characters([a.character]))[0]?.name ?? null };
    }
  } catch { /* the plain words stand */ }
  return { row, ctx: { ...base, acts, names, staff, reading: null, startedBy: new Map(), newestSettlement: null } };
}

export interface ToastsProps {
  /** Every arrival heard so far (useAlertFeed), in order. */
  readonly arrivals: readonly Arrival[];
  /** True while the hand is open: nothing is drawn, and the time each toast had left is kept. */
  readonly hold: boolean;
  /** The newest time the Alerts page showed the player: an arrival at or before it, or one that waited over ten minutes in the outbox, is never drawn (toast-fresh.ts). */
  readonly mark?: string | null;
  /** Where focus goes when the toast that had it goes and no other toast is left (the HUD's Alerts button). */
  readonly returnFocus?: () => void;
  /** The page's own notices, each drawn until `onDismissNotice`. */
  readonly notices?: readonly Notice[];
  readonly onDismissNotice?: (id: string) => void;
  /** A card's own screen is open on a post: a notice waits, as it does behind a dialog. */
  readonly composing?: boolean;
}

export function Toasts({ arrivals, hold, mark, returnFocus, notices = NO_NOTICES, onDismissNotice, composing }: ToastsProps) {
  const { api, instance, ui, settings } = useKayfa();
  const keepsOnToast = useToastKinds();
  /* A toast's entrance and exit take the feel's times and ease, so the Motion setting moves them; under Off there is no motion. */
  const feel = useFeel(ui.glass.motion);
  const [queue, setQueue] = useState<readonly Toast[]>([]);
  const taken = useRef(new Set<string>());
  const order = useRef(0);
  /* The time each toast has left, kept across a hold; a ref, since only the toast's own timer writes it. */
  const left = useRef(new Map<string, number>());
  const column = useRef<HTMLDivElement>(null);
  const live = useRef(true);
  const choice = useRef(keepsOnToast);
  choice.current = keepsOnToast;
  const marked = useRef(mark);
  marked.current = mark;

  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  useEffect(() => {
    for (const a of arrivals) {
      if (taken.current.has(a.id)) continue;
      remember(taken.current, a.id);
      if (!choice.current(a.kind)) continue;
      /* Judged once, as it is first taken: a late or already-seen arrival is never drawn, and stays taken. */
      if (!toastsNow(a, marked.current)) continue;
      const mine = ++order.current;
      void read(api, a, { instance, ui, perPage: settings.postsPerPage }).then(({ row, ctx }) => {
        if (!live.current) return;
        const said = wordsFor(row, ctx);
        const toast: Toast = { id: a.id, order: mine, kind: a.kind, look: lookOf([row], { instance, ui, acts: ctx.acts }), line: plainText(said.line), detail: plainText(said.detail), way: said.ways[0] ?? null, at: a.at };
        left.current.set(toast.id, settings.toastMs ?? TOAST_MS);
        setQueue((q) => (q.some((t) => t.id === toast.id) ? q : [...q, toast].sort((x, y) => x.order - y.order)));
      });
    }
  }, [arrivals, api, instance, ui, settings.postsPerPage, settings.toastMs]);

  /* A dropped toast leaves the map, so its card's cleanup does not write it back. */
  const drop = useCallback((id: string) => { left.current.delete(id); setQueue((q) => q.filter((t) => t.id !== id)); }, []);

  /* The toast that had focus is going: focus goes to a neighbor's dismiss button, else where the caller says. */
  const back = useRef(returnFocus);
  back.current = returnFocus;
  const dismissNotice = useRef(onDismissNotice);
  dismissNotice.current = onDismissNotice;
  const dismiss = useCallback((id: string, card: HTMLElement | null) => {
    if (card?.contains(document.activeElement)) {
      const next = (card.nextElementSibling ?? card.previousElementSibling)?.querySelector<HTMLElement>('.kb-toast-x') ?? null;
      if (next) next.focus(); else back.current?.();
    }
    drop(id);
    dismissNotice.current?.(id);
  }, [drop]);

  const alerts = queue.slice(0, TOASTS_SHOWN);
  const more = queue.length - alerts.length;
  const behind = useModalOpen() || composing;
  const shown = behind ? alerts : [...alerts, ...notices.map(noticeToast)];

  /* Each toast that has become visible is said once, and once more for each new line under its id. */
  const [said, setSaid] = useState<readonly { readonly key: number; readonly text: string }[]>([]);
  const nth = useRef(0);
  const told = useRef(new Set<string>());
  const cue = useCue();
  const clears = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    if (hold) return;
    const fresh = shown.filter((t) => !told.current.has(JSON.stringify([t.id, t.line])));
    if (fresh.length === 0) return;
    /* One note for each toast that shows; `told` keeps a second effect (StrictMode's) from sounding it again. */
    for (const t of fresh) {
      /* The lines it had before are forgotten, so one it returns to is new again. */
      for (const k of told.current) if ((JSON.parse(k) as [string])[0] === t.id) told.current.delete(k);
      remember(told.current, JSON.stringify([t.id, t.line]));
      cue('toast');
    }
    const entries = fresh.map((t) => ({ key: ++nth.current, text: t.detail === '' ? t.line : `${t.line}${t.line.endsWith('.') ? '' : '.'} ${t.detail}` }));
    setSaid((now) => [...now, ...entries]);
    const timer = setTimeout(() => {
      clears.current.delete(timer);
      setSaid((now) => now.filter((e) => !entries.includes(e)));
    }, SAID_MS);
    clears.current.add(timer);
  }, [hold, shown, cue]);
  useEffect(() => () => { for (const t of clears.current) clearTimeout(t); }, []);

  return (
    <>
      <div className="kb-visually-hidden kb-toasts-live" role="status" aria-live="polite" aria-label="New alerts">
        {said.map((e) => <p key={e.key}>{e.text}</p>)}
      </div>
      <div ref={column} className="kb-toasts">
      <GlassWaits value={true}>
        <div className="kb-toasts-list" hidden={hold}>
          {more > 0 && (
            <GlassButton to="/alerts" className="kb-toasts-more" data-kb-over="" aria-label={`+${more} more alerts`} onClick={() => { setQueue([]); left.current.clear(); }}>
              +{more} more
            </GlassButton>
          )}
          <AnimatePresence initial={false}>
            {shown.map((t) => (
              <Card key={t.id} toast={t} feel={feel} held={hold} left={left.current} onDismiss={dismiss} onGone={drop} />
            ))}
          </AnimatePresence>
        </div>
      </GlassWaits>
      </div>
    </>
  );
}

interface CardProps {
  readonly toast: Toast;
  readonly feel: ActiveFeel;
  /** The hand is open: the clock stands still. */
  readonly held: boolean;
  readonly left: Map<string, number>;
  readonly onDismiss: (id: string, card: HTMLElement | null) => void;
  readonly onGone: (id: string) => void;
}

function Card({ toast, feel, held, left, onDismiss, onGone }: CardProps) {
  const { api } = useKayfa();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const el = useRef<HTMLElement>(null);
  const lineId = `kb-toast-${toast.id}`;
  /* A card on its way out (dismissed, its exit playing) has no clock either. */
  const present = useIsPresent();
  const paused = hovered || focused || held || !present;

  /* The clock runs while neither pointer nor focus is on the toast, and what it had left is kept when it stops or the toast is taken off for the hand. */
  useEffect(() => {
    if (paused) return undefined;
    const remaining = left.get(toast.id);
    if (remaining === undefined) return undefined;
    const started = Date.now();
    const t = setTimeout(() => onGone(toast.id), remaining);
    return () => { clearTimeout(t); if (left.has(toast.id)) left.set(toast.id, Math.max(0, remaining - (Date.now() - started))); };
  }, [paused, toast.id, left, onGone]);

  const props = {
    ref: el,
    className: 'kb-toast',
    /* A toast stands over the board, never the air: a solid Pane (its controls keep opaque faces, `data-kb-over`). */
    solid: true,
    'data-kb-over': '',
    'data-kb-kind': toast.kind,
    'data-kb-alert-ink': toast.look.ink,
    'aria-labelledby': lineId,
    /* Only a mouse holds a toast by hovering: a tap on a touch screen is not a pointer resting on it. */
    onPointerEnter: (e: React.PointerEvent<HTMLElement>) => { if (e.pointerType === 'mouse') setHovered(true); },
    onPointerLeave: () => setHovered(false),
    onFocus: () => setFocused(true),
    onBlur: (e: React.FocusEvent<HTMLElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false); },
  };
  const body = (
    <>
      <AlertIcon look={toast.look} className="kb-toast-ico" />
      <p className="kb-toast-said">
        <b id={lineId} className="kb-toast-line">{toast.line}</b>
        {toast.detail !== '' && <span className="kb-toast-detail">{toast.detail}</span>}
        {toast.way && <Link to={toast.way.to} state={toast.way.state} className="kb-toast-way" onClick={() => onDismiss(toast.id, null)}>{toast.way.text}</Link>}
      </p>
      <div className="kb-toast-side">
        {toast.at !== null && <time dateTime={toast.at} className="kb-num">{ago(toast.at, api.now())}</time>}
        <button type="button" className="kb-toast-x kb-glass-lit" aria-label="Dismiss" aria-describedby={lineId} onClick={() => onDismiss(toast.id, el.current)}>
          <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" width="16" height="16"><path d="M3 3l10 10M13 3L3 13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        </button>
      </div>
    </>
  );
  /* Reduced motion: a plain element, appearing and leaving where it stands. */
  if (!feel) return <Pane as="article" {...props}>{body}</Pane>;
  return (
    <Pane
      as={motion.article}
      {...props}
      layout="position"
      initial={{ opacity: 0, y: feel.distance * 1.75 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -feel.distance / 1.6, transition: { duration: feel.exit / 1000, ease: bezier(feel.ease) } }}
      transition={{ duration: feel.enter / 1000, ease: bezier(feel.ease) }}
    >
      {body}
    </Pane>
  );
}
