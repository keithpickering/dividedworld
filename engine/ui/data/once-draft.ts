/**
 * The words of an edit, a spun thread or a started thread once its button has been pressed (docs/plans/2026-12-24-one-press-plan.md,
 * Task 5): kept on the device under the account's draft prefix until they land or are thrown away, followed as they are typed and
 * between tabs. Two tabs that each pressed words of their own keep both (draft.ts `freeKey`). Words never pressed are not kept here.
 * Also whose words a form holds, so a sign-out starts it afresh.
 */
import { useEffect, useRef, useState } from 'react';
import { freeKey, holdsWords, keptKey, readDraft, writeDraft, type Draft } from '../composer/draft.ts';
import { usePlayer } from '../player.tsx';
import type { Id } from './api.ts';

/**
 * The account a form's words are of, and a key that changes when that account leaves the page (signed out, or another signed in), by
 * the same rule its drafts leave the device (player.tsx): signed in with no account for a moment keeps both.
 */
export function useAccountKey(): { readonly key: number; readonly account: Id | null } {
  const { session } = usePlayer();
  const held = useRef<{ was: Id | null; key: number }>({ was: null, key: 0 });
  const now = held.current;
  if (now.was !== null && (!session.signedIn || (session.account !== null && session.account !== now.was))) { now.key += 1; now.was = null; }
  if (session.account !== null) now.was = session.account;
  return { key: now.key, account: now.was };
}

/** The draft on the device as a form opens, read before its first frame. */
export function useOpenedDraft(key: string | null): Draft | null {
  const [opened] = useState(() => (key === null ? null : readDraft(keptKey(key))));
  return opened;
}

export interface KeptDraft {
  /** The press: the form's words are kept from now, where it has any. */
  readonly keep: (draft: Draft) => void;
  /** They landed or were thrown away. */
  readonly drop: () => void;
  /** Whether the words are kept. */
  readonly held: () => boolean;
  /** The key of the device's draft this form's press is kept with: the thing's own, unless other words were there. */
  readonly at: () => string | null;
  /** That key where the draft there is this form's, null where it keeps none. */
  readonly mine: () => string | null;
}

/**
 * `now` is what the form holds and `written` whether that is anything of the player's. Another tab's draft of the same thing is taken
 * in (`adopt`, null where it went), unless this form holds words never pressed, which nothing may overwrite.
 */
export function useKeptDraft(key: string | null, opened: Draft | null, now: Draft, written: boolean, adopt: (draft: Draft | null) => void): KeptDraft {
  const stored = useRef(opened !== null);
  /* Where this form's words are kept: null under the thing's own key, which is also where the draft it would take in with none of its own is. */
  const [opensAt] = useState(() => (key === null || opened === null ? null : keptKey(key)));
  const beside = useRef(opensAt);
  const latest = useRef({ now, written, adopt });
  latest.current = { now, written, adopt };
  const words = JSON.stringify(now);
  /* Not as the form opens: what it shows then is the device's own. */
  const first = useRef(words);
  useEffect(() => {
    if (words === first.current) return;
    first.current = '';
    const at = beside.current ?? key;
    if (at !== null && stored.current) writeDraft(at, latest.current.now);
  }, [key, words]);
  useEffect(() => {
    if (key === null) return;
    const heard = (e: StorageEvent) => {
      if (e.key !== (beside.current ?? key) || (!stored.current && latest.current.written)) return;
      const draft = readDraft(e.key!);
      stored.current = draft !== null;
      if (draft === null) beside.current = null;
      latest.current.adopt(draft);
    };
    window.addEventListener('storage', heard);
    return () => window.removeEventListener('storage', heard);
  }, [key]);
  const at = () => beside.current ?? key;
  return {
    keep: (draft) => {
      if (key === null || (!stored.current && !holdsWords(draft))) return;
      if (!stored.current) beside.current = freeKey(key);
      stored.current = true;
      writeDraft(at()!, draft);
    },
    drop: () => {
      if (!stored.current || key === null) return;
      stored.current = false;
      writeDraft(at()!, { text: '', as: null });
      beside.current = null;
    },
    held: () => stored.current && readDraft(at()!) !== null,
    at,
    mine: () => (stored.current ? at() : null),
  };
}
