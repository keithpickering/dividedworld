/**
 * What becomes of a plain form's unanswered press when the form is not there to hear of it (docs/plans/2026-12-24-one-press-plan.md, Task 5).
 *
 * Every plain form's press is of one kind, `words`, with `about` naming the thing written (`reply:<thread>`). One listener for each account
 * takes what came of them: a form open on that thing is told, and with none the device's draft is settled and, where nothing came of the
 * press, a notice stands in the toasts' column, at most one for a thing. A form that is mounted and not on the screen is told too, and
 * since its player cannot see it, the notice stands as well. The listener runs while the page (`WordsPage`) or an open form holds it, so a form drawn
 * with no page around it still hears. A press that is out holds a place (`Presses.wait`): while one does for a thing, that press says what
 * comes of everything about it, and the listener is silent.
 *
 * A notice goes when it is dismissed, when its way is followed, when a form of that thing is on the screen (which is told instead), when the draft it
 * says is kept goes, and with its account.
 */
import { useEffect, useMemo, useReducer } from 'react';
import { NO_NOTICES, type Notice } from '../alerts/Toasts.tsx';
import type { Way } from '../alerts/words.ts';
import { readDraft, writeDraft, type Draft } from '../composer/draft.ts';
import { KEPT_IT, ONCE_WORDS, type WordsKey } from '../composer/once-words.ts';
import { useKayfa } from '../context.tsx';
import { sentence } from '../glass/sentence.ts';
import { useRefusalNames } from '../glass/RefusalLine.tsx';
import { samePoll } from '../polls/PollDraft.tsx';
import { usePlayer } from '../player.tsx';
import type { Id, KayfaApi, PollDraft } from './api.ts';
import { presses, type Outcome } from './unanswered.ts';

export const WORDS_KIND = 'words';

/** What a press keeps so the page can deal with it after a reload: the draft's key, what was sent, which words to use and where the thing is. */
export interface OnceNote {
  readonly draft: string | null;
  readonly text: string;
  readonly poll: PollDraft | null;
  readonly title?: string;
  readonly board?: string;
  readonly removed?: true;
  readonly words: WordsKey;
  readonly way: Way | null;
}

const sameText = (d: Draft, note: OnceNote) => d.text === note.text;
const samePollAs = (d: Draft, note: OnceNote) => samePoll(d.poll ?? null, note.poll);
/** The draft says just what was sent. */
const sameDraft = (d: Draft, note: OnceNote) => sameText(d, note) && samePollAs(d, note) && d.title === (note.title || undefined)
  && d.board === note.board && d.removed === note.removed;

/** A form that was left had its own press answered: what was sent leaves the draft, and what was typed since stays. A reply goes piece by piece; any other form goes whole or stays. */
export function clearSent(note: OnceNote): void {
  if (note.words !== 'reply') { settleDraft(note); return; }
  if (note.draft === null) return;
  const d = readDraft(note.draft);
  if (!d) return;
  writeDraft(note.draft, { text: sameText(d, note) ? '' : d.text, as: d.as, ...(d.poll && !samePollAs(d, note) ? { poll: d.poll } : {}) });
}

/** A press landed that nobody on the screen waited for: a draft saying just what was sent goes, and any other says that sending it makes a second one. */
export function settleDraft(note: OnceNote): void {
  if (note.draft === null) return;
  const d = readDraft(note.draft);
  if (!d) return;
  writeDraft(note.draft, sameDraft(d, note) ? { text: '', as: d.as } : { ...d, second: true });
}

/** A press grew too old to ask after: the draft no longer says it did not go through. */
function settleOld(note: OnceNote): void {
  const d = note.draft === null ? null : readDraft(note.draft);
  if (d && !d.second) writeDraft(note.draft!, { ...d, old: true });
}

/** A mounted form, as the listener sees it. */
export interface OpenWords {
  /** What came of a press on its thing; a form with a press of its own out learns from that instead. */
  readonly hear: (outcome: Outcome) => void;
  /** A press of this thing that the form did not wait on came to nothing: refused (`why`), or not sent. */
  readonly refused: (why: string | null) => void;
  /** Whether the player can see it. */
  readonly shown: () => boolean;
  /** Whether the device's draft at this key is its own to settle: another tab's words of the same thing are not. */
  readonly holds: (draft: string | null) => boolean;
}

interface Untold {
  readonly id: string;
  readonly about: string;
  readonly note: OnceNote;
  /** The draft held words when this was made: the notice says so, and goes when they do. */
  readonly kept: boolean;
  readonly why: string | null;
  /** The press the page asked after, to tell a form that opens. */
  readonly outcome: Outcome | null;
  readonly gone: () => boolean;
}

export interface Words {
  /** Returns the way to take the form off. */
  register(about: string, form: OpenWords): () => void;
  /** The form is on the screen: what a notice says of its thing is said by it instead. */
  show(about: string, form: OpenWords): void;
  /** Keep the listener on for a page with no form. */
  hold(): () => void;
  /** A form that was left: nothing came of its press (`why` null), or it was refused. */
  left(about: string, note: OnceNote, why: string | null): void;
  untold(): readonly Untold[];
  dismiss(id: string): void;
  subscribe(fn: () => void): () => void;
}

function createWords(api: KayfaApi, account: Id): Words {
  const store = presses(api);
  const forms = new Map<string, Set<OpenWords>>();
  const subscribers = new Set<() => void>();
  let notices: readonly Untold[] = [];
  /* What was found too old with no form to hear it: one may be opening just now, its draft already read. */
  const old = new Map<string, Outcome>();
  let holders = 0;
  let stop: (() => void) | null = null;

  const changed = () => { for (const fn of [...subscribers]) fn(); };
  const drop = (gone: (u: Untold) => boolean) => {
    if (!notices.some(gone)) return;
    notices = notices.filter((u) => !gone(u));
    changed();
  };
  const tell = (id: string, about: string, note: OnceNote, why: string | null, outcome: Outcome | null) => {
    if (notices.some((u) => u.id === id)) return;
    const kept = note.draft !== null && readDraft(note.draft) !== null;
    notices = [...notices.filter((u) => u.about !== about), { id, about, note, kept, why, outcome, gone: store.leaving(account) }];
    changed();
  };

  function outcome(o: Outcome): void {
    const { about } = o.kept;
    const note = o.kept.note as OnceNote;
    const open = [...(forms.get(about) ?? [])];
    /* A mounted form settles its own draft. */
    const settled = open.some((f) => f.holds(note.draft));
    for (const f of open) f.hear(o);
    if (o.came === 'old') { if (!settled) settleOld(note); if (open.length === 0) old.set(about, o); }
    if (o.came === 'landed' && o.first && !settled) settleDraft(note);
    if (open.some((f) => f.shown())) return;
    /* Only the first to drop a press tells of it: another tab has where this one is not. */
    if (o.came === 'old' || !o.first || store.waiting(account, WORDS_KIND, [about]).length > 0) return;
    if (o.came !== 'landed') tell(`words-${o.kept.press.request}`, about, note, null, o);
  }

  function hold(): () => void {
    holders += 1;
    stop ??= store.listen(WORDS_KIND, outcome);
    let held = true;
    return () => {
      if (!held) return;
      held = false;
      holders -= 1;
      if (holders === 0) { stop?.(); stop = null; }
    };
  }

  function show(about: string, form: OpenWords): void {
    if (!form.shown()) return;
    const waiting = notices.filter((u) => u.about === about && !u.gone());
    drop((u) => u.about === about);
    for (const u of waiting) {
      if (u.why !== null) form.refused(u.why);
      else if (u.outcome) form.hear(u.outcome);
      else form.refused(null);
    }
  }

  return {
    hold,
    show,
    register(about, form) {
      const open = forms.get(about) ?? new Set<OpenWords>();
      forms.set(about, open.add(form));
      const release = hold();
      const lapsed = old.get(about);
      if (lapsed) { old.delete(about); form.hear(lapsed); }
      show(about, form);
      return () => { open.delete(form); release(); };
    },
    left(about, note, why) {
      const open = [...(forms.get(about) ?? [])];
      for (const f of open) f.refused(why);
      if (!open.some((f) => f.shown())) tell(`words-${crypto.randomUUID()}`, about, note, why, null);
    },
    untold: () => notices.filter((u) => !u.gone() && (!u.kept || readDraft(u.note.draft!) !== null)),
    dismiss: (id) => drop((u) => u.id === id),
    subscribe(fn) {
      /* Another tab may take the draft a notice says is kept; an account that leaves takes its notices. */
      const heard = (e: StorageEvent) => { if (e.key === null || e.key.startsWith('kb-draft:')) changed(); };
      window.addEventListener('storage', heard);
      const offStore = store.subscribe(changed);
      subscribers.add(fn);
      return () => { subscribers.delete(fn); offStore(); window.removeEventListener('storage', heard); };
    },
  };
}

const byApi = new WeakMap<KayfaApi, Map<Id, Words>>();

/** The listener of a backend's account: the same object each time. */
export function words(api: KayfaApi, account: Id): Words {
  const all = byApi.get(api) ?? new Map<Id, Words>();
  byApi.set(api, all);
  let found = all.get(account);
  if (!found) { found = createWords(api, account); all.set(account, found); }
  return found;
}

/** The page's hold on the listener: drawn once, so a press is heard of on every screen. */
export function WordsPage(): null {
  const { api } = useKayfa();
  const account = usePlayer().session.account;
  useEffect(() => (account === null ? undefined : words(api, account).hold()), [api, account]);
  return null;
}

/** The notices of the account's forms that are gone, for the toasts' column. */
export function useWordNotices(api: KayfaApi, account: Id | null): { readonly notices: readonly Notice[]; readonly dismiss: (id: string) => void } {
  const names = useRefusalNames();
  const hub = useMemo(() => (account === null ? null : words(api, account)), [api, account]);
  /* By an effect and not useSyncExternalStore, as the forms' own redraws are (once.ts). */
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => { redraw(); return hub?.subscribe(redraw); }, [hub]);
  const notices = hub ? hub.untold().map((u) => ({
    id: u.id,
    line: ONCE_WORDS[u.note.words].didNot,
    detail: [u.why === null ? '' : sentence(u.why, names), u.kept ? KEPT_IT : ''].filter((s) => s !== '').join(' '),
    way: u.note.way ?? undefined,
    /* One stands only where nothing came of the press. */
    outcome: 'didNot' as const,
  })) : NO_NOTICES;
  return { notices, dismiss: (id) => hub?.dismiss(id) };
}
