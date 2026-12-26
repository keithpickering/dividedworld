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
/** Where an opened box's parts are, measured once when its open begins, in the post's content area's px (what `Lid`'s `area` and `drawn` are, and the puff's spout). */
export interface Geo {
  readonly area: { readonly width: number; readonly height: number };
  readonly drawn: { readonly left: number; readonly top: number; readonly width: number };
  readonly spout: { readonly x: number; readonly y: number };
}
/**
 * `problem` is the line under a box still shut, kept here so a remount while the open is asked after does not lose it; `focus` says the box's button is still owed the focus, after a press here.
 * `unwrapping` is the request: the box shakes for as long as it is out and not a moment longer. Once the answer is in, the open is told in beats (timing.ts): `opening` is 'hush' while the box sits
 * still and shut, 'open' while it plays its opening frames (the lid is thrown), 'held' while it stays open as the burst plays out, 'fade' while it fades under the gift, then null. Each beat is moved on
 * by a timer that writes here, and only from the beat before it, so a remount (the gift's landing causes one) neither repeats a beat nor loses one. The burst's flags are set once, at the burst's beat,
 * from `burstOf` and nothing else, and each is cleared by the part it belongs to: `lid` is a lid still flying, `smoke` a puff still billowing, `fizzle` a fizzle not yet over, and `confetti` a throw
 * still owed, cleared by the pass that throws it before it throws, so a remount throws nothing again. `geo` (where the parts start from) is measured once the box pops, and is null until then.
 */
export interface Entry {
  readonly post: Id; readonly problem: { readonly words: string; readonly focus: boolean } | null; readonly gone: boolean; readonly unwrapping: boolean; readonly said: string | null; readonly inside: Inside | null; readonly moved: boolean;
  /** Opened by the page's own asking, with no press waiting. */
  readonly unasked: boolean;
  readonly opening: 'hush' | 'open' | 'held' | 'fade' | null; readonly geo: Geo | null; readonly confetti: boolean; readonly lid: boolean; readonly smoke: boolean; readonly fizzle: boolean;
}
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
export const fresh = (post: Id): Entry => ({ post, problem: null, gone: false, unwrapping: false, said: null, inside: null, moved: false, unasked: false, opening: null, geo: null, confetti: false, lid: false, smoke: false, fizzle: false });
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
