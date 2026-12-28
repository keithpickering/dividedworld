/**
 * One press of a form, never two (docs/plans/2026-12-24-one-press-design.md, D3; plan Task 5): what a card's form and a plain form of words
 * share of asking after older presses, and the hook a plain form sends through: a reply, an edit, a spun or started thread, an apology.
 */
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { readDraft, writeDraft, type Mark } from '../composer/draft.ts';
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
  /** It was found by asking or waiting, so what it holds may be older than what the page reads now. */
  readonly found: boolean;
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
  /** What a press from here would carry, as one string: equal strings mean nothing changed. Null where there is nothing to press with. */
  readonly said: string | null;
  /** Nothing is written here; where unsaid, `said` is null. */
  readonly empty?: boolean;
  /** The form goes whole or stays (an edit, a thread): words changed since what landed keep it open and say a second would be made. */
  readonly whole?: boolean;
  /** The form is mounted and the player can see it. */
  readonly onScreen?: boolean;
  /** The form opened on a draft kept from a press: with no press left to ask after, that press did not go through. */
  readonly kept?: boolean;
  /** A refusal as the form words it, for where it is told and the form is not. */
  readonly word?: (why: Refusal) => string;
  /** Set where a press would send what is already there: once nothing older is found for it, this is called and nothing is sent. */
  readonly unneeded?: () => void;
  /** The action is barred just now, so a press only asks after older ones. */
  readonly barred?: boolean;
  /** What the draft said, when it was read, of the press before it. */
  readonly mark?: Mark;
  /** The key of the device's draft that is this form's, null for none (once-draft.ts `mine`). Not given, every draft of the thing is. */
  readonly holds?: () => string | null;
  readonly landed: (value: T, how: Landing) => void;
  /** A press of this thing that this form did not wait on was refused (in the form's words), or came to nothing (null). */
  readonly refused?: (why: string | null) => void;
}

export interface Once<T> {
  /** A press of this form is out, or is asking. */
  readonly busy: boolean;
  readonly say: Say;
  /** There is an older press a press from here would ask after or wait on. */
  readonly older: boolean;
  /** A press of this thing is out or unanswered now, so closing the form keeps its words. */
  readonly out: () => boolean;
  /** Ask after the older presses, then send unless one of them was this. Gives the refusal for the form to show, if any. */
  readonly press: (note: OnceNote, send: () => Promise<Answer<T>>) => Promise<Refusal | null>;
  /** What a draft of the form's words is to say of the press before it. */
  readonly mark: Mark;
  /** What another tab's draft says of it. */
  readonly adopt: (mark: Mark) => void;
}

export function useOnce<T>({ api, account, about, said, empty: blank, whole = false, onScreen = true, kept: fromDraft = false, barred = false, mark: opened = null, holds, word, unneeded, landed, refused }: OnceIn<T>): Once<T> {
  const empty = blank ?? said === null;
  const store = useMemo(() => presses(api), [api]);
  const hub = useMemo(() => (account === null ? null : words(api, account)), [api, account]);
  /*
   * Redraws as a press is kept or settled, in this tab or another. Not `useUnanswered`: a store read by useSyncExternalStore renders at once
   * when it changes, so a form on a thread would render the page in the middle of a session's change, and the channels would join again for it.
   */
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => { redraw(); return store.subscribe(redraw); }, [store]);
  const [busy, setBusy] = useState(false);
  const busyNow = useRef(false);
  /* The press that is out has sent its words, and is past asking after older ones. */
  const sentNow = useRef(false);
  /* What asking told this form, until the next press. */
  const [told, setTold] = useState<Exclude<Say, 'none'> | 'old' | null>(() => {
    if (opened !== null) return opened;
    if (!fromDraft || account === null) return null;
    return store.unanswered(account, WORDS_KIND, about, { any: true }).length === 0 && store.waiting(account, WORDS_KIND, [about]).length === 0 ? 'nothing' : null;
  });
  /* Read after every wait and by the listener: what the form holds, whose it is, and the latest callbacks. */
  const saidNow = useRef(said);
  saidNow.current = said;
  const barredNow = useRef(barred);
  barredNow.current = barred;
  const emptyNow = useRef(empty);
  emptyNow.current = empty;
  const onScreenNow = useRef(onScreen);
  onScreenNow.current = onScreen;
  const wordNow = useRef(word);
  wordNow.current = word;
  const unneededNow = useRef(unneeded);
  unneededNow.current = unneeded;
  const accountNow = useRef(account);
  accountNow.current = account;
  const give = useRef(landed);
  give.current = landed;
  const tellRefused = useRef(refused);
  tellRefused.current = refused;
  const holdsNow = useRef(holds);
  holdsNow.current = holds;
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  /* The unanswered presses this form has seen: another tab may settle one, and it is then listed no more, yet the next press must still ask after it. */
  const shown = useRef(new Map<Id, Kept>());
  const pending = account === null ? [] : store.unanswered(account, WORDS_KIND, about, { any: true });
  for (const k of pending) shown.current.set(k.press.request, k);
  /* Those the form says are unanswered: not one another page may still be sending. */
  const listed = pending.length > 0 && account !== null ? store.unanswered(account, WORDS_KIND, about) : pending;
  /* With nothing written and no press of this form running, one that is listed no more is over: words written next are a new thing. */
  useEffect(() => {
    if (!emptyNow.current || busyNow.current || account === null) return;
    const listedNow = new Set(store.unanswered(account, WORDS_KIND, about, { any: true }).map((k) => k.press.request));
    for (const request of shown.current.keys()) if (!listedNow.has(request)) shown.current.delete(request);
  });
  const toAsk = (): readonly Kept[] => {
    const found = new Map(shown.current);
    if (account !== null) for (const k of store.unanswered(account, WORDS_KIND, about, { any: true })) found.set(k.press.request, k);
    return [...found.values()].sort((a, b) => a.press.at - b.press.at);
  };

  useEffect(() => { if (empty && (told === 'second' || told === 'nothing')) setTold(null); }, [empty, told]);

  /* A press nobody pressed for just now, as the page's asking or the press of a form that was left heard of it. */
  const take = (was: string, note: OnceNote, value: T) => {
    const same = was === saidNow.current;
    const other = !same && !emptyNow.current;
    setTold(other ? 'second' : null);
    give.current(value, { note, clear: same, second: other, quiet: true, found: true, left: false });
  };
  const heard = useRef<Pick<OpenWords, 'hear' | 'refused'>>({ hear: () => {}, refused: () => {} });
  heard.current = {
    hear: ({ kept, came, value }: Outcome) => {
      /* The page may settle an older press while this one waits its turn, and drop it: it is kept here, so this press still asks after it and does not send it again. */
      if (busyNow.current) { if (!sentNow.current) shown.current.set(kept.press.request, kept); return; }
      shown.current.delete(kept.press.request);
      if (came === 'landed') take(kept.said, kept.note as OnceNote, value as T);
      /* One that landed is still said: the press that came to nothing may be another tab's. */
      else if (came === 'nothing') setTold((was) => (emptyNow.current ? null : was === 'second' ? was : 'nothing'));
      else setTold((was) => (was === 'second' ? was : 'old'));
    },
    refused: (why) => {
      if (busyNow.current) return;
      if (why === null) setTold((was) => (was === 'second' || emptyNow.current ? was : 'nothing'));
      else tellRefused.current?.(why);
    },
  };
  const self = useRef<OpenWords>({ hear: (o) => heard.current.hear(o), refused: (why) => heard.current.refused(why), shown: () => onScreenNow.current, holds: (draft) => holdsNow.current === undefined || holdsNow.current() === draft });
  useEffect(() => hub?.register(about, self.current), [hub, about]);
  useEffect(() => { if (onScreen) hub?.show(about, self.current); }, [hub, about, onScreen]);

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

  const press = async (note: OnceNote, send: () => Promise<Answer<T>>): Promise<Refusal | null> => {
    const mine = saidNow.current;
    if (busyNow.current || mine === null || account === null || hub === null) return null;
    const idle = unneededNow.current !== undefined;
    busyNow.current = true;
    sentNow.current = false;
    setBusy(true);
    setTold(null);
    const signedOut = store.leaving(account);
    const left = () => !mounted.current;
    /* A form that was left does not hear of a sign-out, so the store says it, though the account be back. */
    const gone = () => accountNow.current !== account || (left() && signedOut());
    /* Whether the player cannot see what the form would say. */
    const away = () => left() || !onScreenNow.current;
    const notSent = (why: Refusal | null) => { if (away()) hub.left(about, note, why === null ? null : (wordNow.current?.(why) ?? why.error)); };
    /* The place is held for the whole press, so a form of the same thing pressed meanwhile waits for it and does not send too. */
    const ahead = store.waiting(account, WORDS_KIND, [about]);
    const over = store.wait(account, WORDS_KIND, about);
    let came: Went | null = null;
    try {
      const before = (await Promise.all(ahead)).filter((w) => w !== null);
      if (gone()) return null;
      const found: { same?: Went; other?: Went } = {};
      /* A whole form stays for words changed since what landed, even where that is what was pressed. */
      const changed = (was: string) => whole && saidNow.current !== was;
      const asked = await askAfter(store, account, before, toAsk, gone, {
        answered: (request) => { shown.current.delete(request); },
        landed: (one) => {
          if (one.request !== undefined) shown.current.delete(one.request);
          const same = one.said === mine;
          if (same) found.same ??= one; else found.other = one;
          const sent = one.note as OnceNote;
          if (left() && same) clearSent(sent);
          const stays = !same || changed(one.said);
          give.current(one.value as T, { note: sent, clear: !stays, second: stays, quiet: stays, found: true, left: left() });
        },
      });
      if (asked === null) return null;
      came = found.same ?? found.other ?? null;
      /* An older press landed and these words are not it: nothing is sent, and the form says a send now would make a second one. */
      const second = () => {
        setTold('second');
        const d = left() && note.draft !== null ? readDraft(note.draft) : null;
        if (d) writeDraft(note.draft!, { ...d, second: true });
      };
      if (found.same) {
        /* The older one was this press: its landing is the answer. */
        if (changed(mine)) second();
        return null;
      }
      if (found.other) {
        second();
        notSent(null);
        return null;
      }
      if (asked.stopped !== null) {
        const { why } = asked.stopped;
        if (why.uncertain || why.notSent) {
          /* No answer to the asking: the older press is still unanswered, and told in its time where it said this. */
          if (!asked.asked.some((k) => k.said === mine)) notSent(null);
          if (why.uncertain) { setTold('unanswered'); return null; }
          return why;
        }
        notSent(why);
        return why;
      }
      if (idle) {
        if (saidNow.current === mine) unneededNow.current?.();
        return null;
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
        const stays = changed(mine);
        if (left()) clearSent(note);
        if (stays) setTold('second');
        give.current(answer.value, { note, clear: !stays, second: stays, quiet: false, found: false, left: left() });
        return null;
      }
      if (kept !== null) { shown.current.set(kept.press.request, kept); return null; }
      notSent(answer);
      return answer;
    } finally {
      over(came);
      busyNow.current = false;
      setBusy(false);
    }
  };

  const adopt = useRef((is: Mark) => setTold((was) => is ?? (was === 'second' || was === 'old' ? null : was))).current;
  const say: Say = told === 'second' ? 'second' : told === 'unanswered' || listed.length > 0 ? 'unanswered' : told === 'old' ? 'none' : told ?? 'none';
  const waiting = () => account !== null && store.waiting(account, WORDS_KIND, [about]).length > 0;
  const out = () => busyNow.current || waiting() || (account !== null && store.unanswered(account, WORDS_KIND, about, { any: true }).length > 0);
  return { busy, say, mark: told === 'second' || told === 'old' ? told : null, older: shown.current.size > 0 || (!busy && waiting()), out, press, adopt };
}
