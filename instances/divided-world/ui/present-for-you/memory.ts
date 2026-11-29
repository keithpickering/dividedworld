/**
 * Present For You's memory of its boxes on this screen, apart from the effect so that the card's UI entry can ask it (`CardUi.lingers`) without loading the effect.
 */
import type { Id } from '../../../../engine/ui/data/api.ts';
import type { CardPlay } from '../../../../engine/ui/cards/types.ts';

/**
 * What this screen has seen of its boxes' opens, kept outside the component. When the gift lands the post's effects nest anew (the gift's card wraps, or is wrapped by, this one), and React mounts
 * this effect afresh: state held in it, and the timer it set, are lost with the unwrap half played, and the box (which the page's own plays learn is opened only later) is drawn again with its Open.
 * It is kept per box (its unwrap, its being over, the line saying what became of it, whether focus is owed to that line), per account (a sign-out and a sign-in as another on the same backend starts
 * empty) and per backend (`api`, so a world and a test start empty). An entry is dropped once the page's own plays report its box opened, keeping only the line a returned gift said.
 */
/** What an open Act says was inside a box: a card or a piece of gear. `became` is the card given when the wrapped one was renamed while the box waited. */
export type Inside = { readonly card: string; readonly became?: string } | { readonly gear: string };
export interface Entry { readonly post: Id; readonly gone: boolean; readonly unwrapping: boolean; readonly said: string | null; readonly inside: Inside | null; readonly moved: boolean }
export interface Memory { boxes: ReadonlyMap<Id, Entry>; readonly listeners: Set<() => void> }
const memories = new WeakMap<object, Map<string, Memory>>();
export const memoryOf = (api: object, account: Id | null): Memory => {
  let byAccount = memories.get(api);
  if (!byAccount) { byAccount = new Map(); memories.set(api, byAccount); }
  const key = account ?? '';
  let m = byAccount.get(key);
  if (!m) { m = { boxes: new Map(), listeners: new Set() }; byAccount.set(key, m); }
  return m;
};
export const fresh = (post: Id): Entry => ({ post, gone: false, unwrapping: false, said: null, inside: null, moved: false });
/** Changes one box's entry (made when there is none), or drops it when the change says null. */
export const remember = (m: Memory, box: Id, post: Id, change: (was: Entry) => Entry | null): void => {
  const next = new Map(m.boxes);
  const to = change(m.boxes.get(box) ?? fresh(post));
  if (to === null) next.delete(box); else next.set(box, to);
  m.boxes = next;
  for (const l of [...m.listeners]) l();
};

/** Whether this screen still has something of an opened box to show its opener: the line that says what became of it, or an open still out. */
export const presentLingers = (api: object, account: Id | null, play: CardPlay): boolean => memoryOf(api, account).boxes.has(play.id);
