/**
 * The draft kept on the device, per account and thing written (a reply's thread, an edit's post, a spin's origin), and the guard that makes a changed HUD
 * character ask before anything is sent ("posting as the wrong mask is the one mistake that
 * unmasks you").
 */
import { useCallback, useEffect, useState } from 'react';
import type { Id, PollDraft } from '../data/api.ts';

export interface Draft {
  /** The box's words: a reply, a post's edit, a thread's opening post. */
  readonly text: string;
  /** A new thread's title, and the board a spin form's player has picked. */
  readonly title?: string;
  readonly board?: string;
  /** An edit that takes the post's poll away. */
  readonly removed?: true;
  /** The character the draft was being written as. */
  readonly as: Id | null;
  /** The poll being written with it, if one is open. */
  readonly poll?: PollDraft;
  /** An earlier send of other words landed, so the form says that sending these makes a second one (data/once.ts). Kept so a reload still says it. */
  readonly second?: true;
  /** Its press grew too old to ask after, so whether it landed is not known, and the form says nothing of it. */
  readonly old?: true;
}

/** What a draft says of the press before it. */
export type Mark = 'second' | 'old' | null;
export const markOf = (d: Draft | null | undefined): Mark => (d?.second ? 'second' : d?.old ? 'old' : null);
/** The same as a draft carries it. */
export const marked = (mark: Mark): Pick<Draft, 'second' | 'old'> => (mark === 'second' ? { second: true } : mark === 'old' ? { old: true } : {});

export const draftKey = (account: Id, thread: Id) => `kb-draft:${account}:${thread}`;

/** A kept poll, if it is shaped as a draft is; anything else is dropped. */
function pollOf(v: unknown): PollDraft | null {
  if (typeof v !== 'object' || v === null) return null;
  const p = v as Record<string, unknown>;
  const lasts = p.lasts as { unit?: unknown; count?: unknown } | undefined;
  return typeof p.question === 'string' && Array.isArray(p.options) && p.options.every((o) => typeof o === 'string') && typeof p.pick === 'number' && typeof p.secret === 'boolean'
    && typeof lasts === 'object' && lasts !== null && typeof lasts.unit === 'string' && typeof lasts.count === 'number'
    ? (p as unknown as PollDraft) : null;
}

/* What the device would not take (a private window, a full disk), kept while the page lives: a form closed over an unanswered press opens again on its words. */
const refused = new Map<string, Draft>();
/** Whether this page alone holds words, so a reload would lose them. */
export const draftsOnlyHere = (): boolean => refused.size > 0;

/** Every access is guarded: a private window or a full disk keeps nothing past the page, and the reply still goes. */
export function readDraft(key: string): Draft | null {
  const here = refused.get(key);
  if (here) return here;
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return null;
    const d = JSON.parse(raw) as { text?: unknown; title?: unknown; board?: unknown; removed?: unknown; as?: unknown; poll?: unknown; second?: unknown; old?: unknown };
    const poll = pollOf(d.poll);
    if (typeof d.text !== 'string') return null;
    const draft: Draft = {
      text: d.text, as: typeof d.as === 'string' ? d.as : null,
      ...(typeof d.title === 'string' && d.title !== '' ? { title: d.title } : {}), ...(typeof d.board === 'string' ? { board: d.board } : {}),
      ...(d.removed === true ? { removed: true as const } : {}), ...(poll ? { poll } : {}), ...marked(d.second === true ? 'second' : d.old === true ? 'old' : null),
    };
    return holdsWords(draft) ? draft : null;
  } catch { return null; }
}

/**
 * Two tabs may each hold words of their own for one thing. The first pressed are kept under the thing's key and the others beside it, so no tab
 * writes over what another kept; each tab remembers which are its own, for its reload.
 */
const BESIDE = '~';

/** Where a form keeps words that are not kept yet: the thing's own key, or beside it where other words are there. */
export function freeKey(key: string): string {
  if (readDraft(key) === null) return key;
  const at = `${key}${BESIDE}${crypto.randomUUID()}`;
  try { globalThis.sessionStorage?.setItem(key, at); } catch { /* a reload opens on the first kept */ }
  return at;
}

/** Whose words a form opens on: this tab's own, else those under the thing's key, else any left beside it. */
export function keptKey(key: string): string {
  const mine: (string | null)[] = [key];
  try { mine.unshift(globalThis.sessionStorage?.getItem(key) ?? null); } catch { /* none remembered */ }
  try { mine.push(...Object.keys(globalThis.localStorage ?? {}).filter((k) => k.startsWith(key + BESIDE)).sort()); } catch { /* none kept */ }
  mine.push(...[...refused.keys()].filter((k) => k.startsWith(key + BESIDE)));
  return mine.find((k) => k !== null && readDraft(k) !== null) ?? key;
}

/**
 * Whether any draft of the account holds words, on the device or in this page alone, which is what a sign-out would delete. A card's kept form
 * and an unanswered press stand under the same prefix and are not drafts: each is asked after by its own module (cards/left-form.ts, data/unanswered.ts).
 */
export function hasDrafts(account: Id): boolean {
  const prefix = draftKey(account, '');
  const keys = [...refused.keys()];
  /* Added to what this page holds, so a device that cannot be read still leaves those found. */
  try { keys.push(...Object.keys(globalThis.localStorage ?? {})); } catch { /* none kept */ }
  return keys.some((k) => k.startsWith(prefix) && !k.startsWith(`${prefix}play:`) && !k.startsWith(`${prefix}press:`) && readDraft(k) !== null);
}

/** Every draft an account kept on this device: it leaves with the account's sign-out. */
export function clearDrafts(account: Id): void {
  for (const key of refused.keys()) if (key.startsWith(draftKey(account, ''))) refused.delete(key);
  try {
    const prefix = `kb-draft:${account}:`;
    for (const store of [globalThis.localStorage, globalThis.sessionStorage]) for (const key of Object.keys(store ?? {})) if (key.startsWith(prefix)) store.removeItem(key);
  } catch { /* nothing kept, nothing to clear */ }
}

export function writeDraft(key: string, draft: Draft): void {
  refused.delete(key);
  try {
    if (!holdsWords(draft)) globalThis.localStorage?.removeItem(key);
    else globalThis.localStorage?.setItem(key, JSON.stringify(draft));
  } catch { if (holdsWords(draft)) refused.set(key, draft); }
}

/** Anything a player wrote or chose that a send would carry. A board picked is not words. */
export const holdsWords = (d: Draft) => d.text !== '' || !!d.title || !!d.poll || d.removed === true;

/**
 * Who a draft is being written as. `as` follows the HUD while nothing is written; once something
 * is, a different HUD character is `changed`, and stays so until `confirm` or the HUD swaps back.
 */
export function useWhoPosts(hud: Id | null, dirty: boolean, kept: Id | null = null) {
  const [as, setAs] = useState<Id | null>(kept ?? hud);
  useEffect(() => {
    if (hud !== null && (as === null || !dirty)) setAs(hud);
  }, [hud, dirty, as]);
  const confirm = useCallback(() => setAs(hud), [hud]);
  return { as, changed: dirty && as !== null && hud !== null && as !== hud, confirm, adopt: setAs };
}
