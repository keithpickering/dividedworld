/**
 * One press of a form, never two (docs/plans/2026-12-24-one-press-design.md, D3; plan Task 5): what a card's form and a plain form of words
 * share of asking after older presses, and the hook a plain form sends through.
 */
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { readDraft, writeDraft } from '../composer/draft.ts';
import type { Answer, Id, KayfaApi, Refusal } from './api.ts';
import { words, WORDS_KIND, clearSent, type OnceNote, type OpenWords } from './once-page.tsx';
import { presses, type Kept, type Outcome, type Presses, type Went } from './unanswered.ts';

/** What the presses before this one were asked: those asked after, and the one that had no answer, where the asking stopped. */
export interface Asked { readonly asked: readonly Kept[]; readonly stopped: { readonly why: Refusal; readonly press: Id } | null }

/**
 * Hand on what the presses waited for came to (`went`), or, where none landed for them, ask after the older ones, oldest first, stopping at
 * the first with no answer. Null where the account that pressed is gone, and then nothing more is to be done.
 */
export async function askAfter(store: Presses, account: Id, went: readonly Went[], older: () => readonly Kept[], gone: () => boolean, on: {
  readonly landed: (went: Went) => void;
  /** This press has an answer now. */
  readonly answered: (request: Id) => void;
  /** It is being asked after, and then is no longer. */
  readonly settling?: (request: Id, asking: boolean) => void;
}): Promise<Asked | null> {
  for (const one of went) on.landed(one);
  /* One that landed while this one waited is answer enough: nothing is sent, so nothing older need be asked after now. */
  const asked = went.length > 0 ? [] : older();
  let stopped: Asked['stopped'] = null;
  for (const k of asked) {
    on.settling?.(k.press.request, true);
    const answer = await store.settle(account, k);
    on.settling?.(k.press.request, false);
    if (gone()) return null;
    if (!answer.ok) { stopped = { why: answer, press: k.press.request }; break; }
    on.answered(k.press.request);
    if (answer.value.did === 'landed') on.landed({ about: k.about, said: k.said, note: k.note, value: answer.value.value, request: k.press.request });
  }
  return { asked, stopped };
}

export type Say = 'none' | 'unanswered' | 'second' | 'nothing';

/** How a press that landed reaches the form. */
export interface Landing {
  /** What it was sent with. */
  readonly note: OnceNote;
  /** What the form holds of the note's words leaves it; false where an older press landed with other words than the form has. */
  readonly clear: boolean;
  /** It landed with other words than are written now. */
  readonly second: boolean;
  /** Nobody pressed for it just now, or it is not what was pressed for: it is shown where it is, and nothing moves to it. */
  readonly quiet: boolean;
  /** The form is gone: only the device's draft is cleared, which is done already, and nothing on the page moves. */
  readonly left: boolean;
}

export interface OnceIn<T> {
  readonly api: KayfaApi;
  readonly account: Id | null;
  /** The thing written, as `reply:<thread>`: a kind of its own for each, so no form takes another's outcome. */
  readonly about: string;
  /** What a press from here would carry, as one string: equal strings mean nothing changed. Null where nothing is written. */
  readonly said: string | null;
  /** The action is barred just now, so a press only asks after older ones. */
  readonly barred?: boolean;
  /** The draft said, when it was read, that sending it makes a second one. */
  readonly second?: boolean;
  readonly landed: (value: T, how: Landing) => void;
  /** A press of a form that was left, of this thing, was refused. */
  readonly refused?: (why: string) => void;
}

export interface Once<T> {
  /** A press of this form is out, or is asking. */
  readonly busy: boolean;
  readonly say: Say;
  /** There is an older press a press from here would ask after. */
  readonly older: boolean;
  /** Ask after the older presses, then send unless one of them was this. Gives the refusal for the form to show, if any. */
  readonly press: (note: OnceNote, send: () => Promise<Answer<T>>) => Promise<string | null>;
  /** Another tab's draft says, or no longer says, that sending it makes a second one. */
  readonly adopt: (second: boolean) => void;
}

export function useOnce<T>({ api, account, about, said, barred = false, second = false, landed, refused }: OnceIn<T>): Once<T> {
  const store = useMemo(() => presses(api), [api]);
  const hub = useMemo(() => (account === null ? null : words(api, account)), [api, account]);
  /*
   * Redraws as a press is kept or settled, in this tab or another. Not `useUnanswered`: a store read by useSyncExternalStore renders at once
   * when it changes, so a form on a thread would render the page in the middle of a session's change, and the channels would join again for it.
   */
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => { redraw(); return store.subscribe(redraw); }, [store]);
  const listed = account === null ? [] : store.unanswered(account, WORDS_KIND, about);
  const [busy, setBusy] = useState(false);
  const busyNow = useRef(false);
  /* The press that is out has sent its words, and is past asking after older ones. */
  const sentNow = useRef(false);
  /* What asking told this form, until the next press. */
  const [told, setTold] = useState<Exclude<Say, 'none'> | null>(second ? 'second' : null);
  /* Read after every wait and by the listener: what the form holds, whose it is, and the latest callbacks. */
  const saidNow = useRef(said);
  saidNow.current = said;
  const barredNow = useRef(barred);
  barredNow.current = barred;
  const accountNow = useRef(account);
  accountNow.current = account;
  const give = useRef(landed);
  give.current = landed;
  const tellRefused = useRef(refused);
  tellRefused.current = refused;
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  /* The unanswered presses this form has seen: another tab may settle one, and it is then listed no more, yet the next press must still ask after it. */
  const shown = useRef(new Map<Id, Kept>());
  const all = account === null ? [] : store.unanswered(account, WORDS_KIND, about, { any: true });
  for (const k of all) shown.current.set(k.press.request, k);
  const toAsk = (): readonly Kept[] => {
    const found = new Map(shown.current);
    if (account !== null) for (const k of store.unanswered(account, WORDS_KIND, about, { any: true })) found.set(k.press.request, k);
    return [...found.values()].sort((a, b) => a.press.at - b.press.at);
  };

  useEffect(() => { if (said === null && (told === 'second' || told === 'nothing')) setTold(null); }, [said, told]);

  /* A press nobody pressed for just now, as the page's asking or the press of a form that was left heard of it. */
  const take = (was: string, note: OnceNote, value: T) => {
    const same = was === saidNow.current;
    const other = !same && saidNow.current !== null;
    setTold(other ? 'second' : null);
    give.current(value, { note, clear: same, second: other, quiet: true, left: false });
  };
  const heard = useRef<OpenWords>({ hear: () => {}, refused: () => {} });
  heard.current = {
    hear: ({ kept, came, value }: Outcome) => {
      /* The page may settle an older press while this one waits its turn, and drop it: it is kept here, so this press still asks after it and does not send it again. */
      if (busyNow.current) { if (!sentNow.current) shown.current.set(kept.press.request, kept); return; }
      shown.current.delete(kept.press.request);
      if (came === 'landed') take(kept.said, kept.note as OnceNote, value as T);
      else if (came === 'nothing') setTold(saidNow.current === null ? null : 'nothing');
    },
    refused: (why) => { if (!busyNow.current) tellRefused.current?.(why); },
  };
  useEffect(() => hub?.register(about, { hear: (o) => heard.current.hear(o), refused: (why) => heard.current.refused(why) }), [hub, about]);

  /* A form left in the middle of a press and opened again takes in what that press comes to. */
  useEffect(() => {
    if (account === null) return;
    const left = store.leaving(account);
    for (const place of store.waiting(account, WORDS_KIND, [about])) {
      void place.then((went) => {
        if (went === null || !mounted.current || busyNow.current || left() || accountNow.current !== account) return;
        if (went.request !== undefined) shown.current.delete(went.request);
        take(went.said, went.note as OnceNote, went.value as T);
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the form opens
  }, []);

  const press = async (note: OnceNote, send: () => Promise<Answer<T>>): Promise<string | null> => {
    const mine = saidNow.current;
    if (busyNow.current || mine === null || account === null || hub === null) return null;
    busyNow.current = true;
    sentNow.current = false;
    setBusy(true);
    setTold(null);
    const signedOut = store.leaving(account);
    const left = () => !mounted.current;
    /* A form that was left does not hear of a sign-out, so the store says it, though the account be back. */
    const gone = () => accountNow.current !== account || (left() && signedOut());
    const notSent = (why: string | null) => { if (left()) hub.left(about, note, why); };
    /* The place is held for the whole press, so a form of the same thing pressed meanwhile waits for it and does not send too. */
    const ahead = store.waiting(account, WORDS_KIND, [about]);
    const over = store.wait(account, WORDS_KIND, about);
    let came: Went | null = null;
    try {
      const before = (await Promise.all(ahead)).filter((w) => w !== null);
      if (gone()) return null;
      const found: { same?: Went; other?: Went } = {};
      const asked = await askAfter(store, account, before, toAsk, gone, {
        answered: (request) => { shown.current.delete(request); },
        landed: (one) => {
          if (one.request !== undefined) shown.current.delete(one.request);
          const same = one.said === mine;
          if (same) found.same ??= one; else found.other = one;
          const sent = one.note as OnceNote;
          if (left()) { if (same) clearSent(sent); }
          give.current(one.value as T, { note: sent, clear: same, second: !same, quiet: !same, left: left() });
        },
      });
      if (asked === null) return null;
      came = found.same ?? found.other ?? null;
      /* The older one was this press: its landing is the answer. */
      if (found.same) return null;
      if (found.other) {
        setTold('second');
        const d = left() && note.draft !== null ? readDraft(note.draft) : null;
        if (d) writeDraft(note.draft!, { ...d, second: true });
        return null;
      }
      if (asked.stopped !== null) {
        const { why } = asked.stopped;
        if (why.uncertain) { setTold('unanswered'); return null; }
        notSent(why.error);
        return why.error;
      }
      if (barredNow.current) {
        setTold('nothing');
        notSent(null);
        return null;
      }
      sentNow.current = true;
      const { answer, kept } = await store.make(account, { kind: WORDS_KIND, about, said: mine, note }, send);
      if (answer.ok) came = { about, said: mine, note, value: answer.value };
      if (gone()) return null;
      if (answer.ok) {
        if (left()) clearSent(note);
        give.current(answer.value, { note, clear: true, second: false, quiet: false, left: left() });
        return null;
      }
      if (kept !== null) { shown.current.set(kept.press.request, kept); return null; }
      notSent(answer.error);
      return answer.error;
    } finally {
      over(came);
      busyNow.current = false;
      setBusy(false);
    }
  };

  const adopt = useRef((is: boolean) => setTold((was) => (is ? 'second' : was === 'second' ? null : was))).current;
  const say: Say = told === 'second' ? 'second' : told === 'unanswered' || listed.length > 0 ? 'unanswered' : told ?? 'none';
  return { busy, say, older: toAsk().length > 0, press, adopt };
}
