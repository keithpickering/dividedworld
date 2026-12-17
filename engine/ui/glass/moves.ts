/**
 * The glass's named moves: the small vocabulary an entrance is cut from (docs/plans/2026-12-14-event-band-design.md,
 * sections 5 and 6). Each is a pure description, `move(name, ms, feel)`, of the keyframes and options one element
 * animates with (Web Animations), and `play` runs it. They are the glass's, not the band's: the band is the first to
 * use them and the glass's entrances (docs/plans/2026-12-15-glass-entrances-plan.md, docs/plans/2026-12-16-title-ram-design.md) append `unroll`, `pop` and `ram`.
 *
 * Every move ends at the element's rest state, and `play` cancels the animation when it finishes, so nothing is left on
 * the element at rest. That matters most for `clip-path` and `filter` (motion.ts's header): a filter makes an element
 * the containing block of the glass's fixed smoke, and a clip left on would cut a glow. A move that clips therefore
 * ends on `CLEAR`, a clip that clips nothing, and one that filters ends on `none`; the cancel then drops the rest.
 * While a move that names opacity, a filter, a clip or a mask runs, its element wears the cut-off mark (cutoff.ts), so
 * the blurred surfaces inside it draw their solid stand-in instead of a haze; `drain`, `rise`, `ram` and the other moves
 * that name none of those leave the mark alone.
 * Easing is the active feel's, resolved with the instance's overrides and passed in (`useFeel`, motion.ts); `slam` and `ram` alone carry a harder ease on their first run, so that each stops dead.
 *
 * `drift` and `slam` assume the element rests at the glass skew (`--kb-glass-skew`, base.css, which is negative), as
 * the band's plates do, so each ends on it. `rise`, `fade` and `ram` assume nothing: each names no transform, so its element keeps the one
 * its CSS gives it, leaning or upright. `drain` and `part` end where the element's CSS rests (hollow and slipped
 * along the cut; open). `drain` starts whole, with no slip, and its last frame names none, so each piece it is played on slips to
 * its own rest: the two halves of a cut plate part in two directions. It is played on the pieces, never on what holds them. The caller's parameters are custom properties on the element: `--kb-move-fill` (drain's fill,
 * default currentColor), `--kb-move-ink` (drain's ink while filled, default `--kb-glass-pane-solid`), `--kb-move-part` (how far
 * `part` slides, default 102%), `--kb-move-span` (how far `sweep` runs, default 100%), `--kb-move-turn` (the angle `cross` is drawn at, default 0deg; the event band's blade sets -64deg) and `--kb-move-reach` (how far past its own width a `ram` starts, default 0px).
 */
import type { FeelTokens } from '../types.ts';
import { cutsOff, holdCutOff } from './cutoff.ts';

export const MOVE_NAMES = ['open', 'wipe', 'rise', 'slam', 'punch', 'glint', 'drain', 'part', 'cross', 'sweep', 'fade', 'flare', 'drift', 'unroll', 'pop', 'ram'] as const;
export type MoveName = (typeof MOVE_NAMES)[number];

/** A clip-path that clips nothing, even a glow outside the box; what a clipping move ends on. */
export const CLEAR = 'inset(-100% -100% -100% -100%)';

export interface MoveFrames {
  readonly keyframes: readonly Keyframe[];
  readonly options: { readonly duration: number; readonly easing: string; readonly fill: 'none' | 'backwards' };
}

const KEYFRAMES: Readonly<Record<MoveName, readonly Keyframe[]>> = {
  open: [{ clipPath: 'inset(50% 0 50% 0)' }, { clipPath: CLEAR }],
  wipe: [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: CLEAR }],
  /* By `translate` alone, which is laid over the element's own transform: a part that leans (the band's name) leans the whole way up, and one that stands upright inside a leaning parent (a page's title in its heading) is not leaned a second time. */
  rise: [{ translate: '0 110%' }, { translate: '0 0' }],
  slam: [
    { opacity: 0, transform: 'skewX(var(--kb-glass-skew-slam)) translateX(260px) scaleX(1.5)', easing: 'cubic-bezier(0.7, 0, 0.6, 1)' },
    { opacity: 1, transform: 'skewX(var(--kb-glass-skew)) translateX(-6px) scaleX(1)', offset: 0.72 },
    { opacity: 1, transform: 'skewX(var(--kb-glass-skew))' },
  ],
  punch: [{ transform: 'scale(1.02)' }, { transform: 'scale(1)' }],
  glint: [{ transform: 'translateX(-120%)' }, { transform: 'translateX(420%)' }],
  drain: [
    { background: 'var(--kb-move-fill, currentColor)', color: 'var(--kb-move-ink, var(--kb-glass-pane-solid))', transform: 'none' },
    { background: 'transparent', color: 'var(--kb-move-fill, currentColor)' },
  ],
  part: [{ transform: 'none' }, { transform: 'translateX(var(--kb-move-part, 102%))' }],
  /* A line drawn from its middle at the turn the element sets, ending at the element's own rest: its last frame names no opacity, so the band's blade (resting at 0) fades out and a tab's underline (resting drawn) stays. */
  cross: [
    { opacity: 1, transform: 'rotate(var(--kb-move-turn, 0deg)) scaleX(0)' },
    { opacity: 1, transform: 'rotate(var(--kb-move-turn, 0deg)) scaleX(1)', offset: 0.5 },
    { transform: 'rotate(var(--kb-move-turn, 0deg)) scaleX(1)' },
  ],
  sweep: [
    { opacity: 1, transform: 'translateX(0)' },
    { opacity: 1, transform: 'translateX(var(--kb-move-span, 100%))' },
    { opacity: 1, transform: 'translateX(0)' },
    { opacity: 0, transform: 'translateX(0)' },
  ],
  /* By `translate` alone, as `rise` is: a control that leans (a glass button, a tag) keeps its own transform the whole way in. Naming a transform stood it upright for the fade and snapped it to its lean at the end. */
  fade: [{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }],
  flare: [{ opacity: 0 }, { opacity: 0.95, offset: 0.08 }, { opacity: 0 }],
  drift: [{ opacity: 0, transform: 'translateX(140px) skewX(var(--kb-glass-skew))' }, { opacity: 1, transform: 'translateX(0) skewX(var(--kb-glass-skew))' }],
  unroll: [{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: CLEAR }],
  pop: [
    { opacity: 0, transform: 'scale(0.4)' },
    { opacity: 1, transform: 'scale(1.12)', offset: 0.6 },
    { opacity: 1, transform: 'scale(1)' },
  ],
  /* By `translate` alone, as `rise` is, so the element keeps its own lean: in along its row from wholly outside the window (its own width and `--kb-move-reach` past its rest), overshooting 12px and settling. The first run carries `slam`'s hard ease, so it stops dead. */
  ram: [
    { translate: 'calc(-100% - var(--kb-move-reach, 0px)) 0', easing: 'cubic-bezier(0.7, 0, 0.6, 1)' },
    { translate: '12px 0', offset: 0.72 },
    { translate: '0 0' },
  ],
};

/** The keyframes and options one element animates a move with. Pure. */
export function move(name: MoveName, ms: number, feel: Pick<FeelTokens, 'ease'>): MoveFrames {
  return { keyframes: KEYFRAMES[name], options: { duration: ms, easing: feel.ease, fill: name === 'punch' || name === 'glint' ? 'none' : 'backwards' } };
}

/**
 * Plays a move on an element after `delay` ms. The first frame is shown through the delay (not for `punch` and `glint`, which would hold a scale or a bar), and when it finishes the
 * animation is cancelled, so the element is left as its styles draw it. A move whose keyframes cut the element off from
 * the smoke (`cutsOff`) holds the cut-off mark on it from the start, through the delay, until it finishes or is cancelled.
 */
export function play(el: Element, name: MoveName, ms: number, delay: number, feel: Pick<FeelTokens, 'ease'>): Animation {
  const { keyframes, options } = move(name, ms, feel);
  const animation = el.animate(keyframes as Keyframe[], { ...options, delay });
  const release = cutsOff(keyframes) ? holdCutOff(el) : () => undefined;
  void animation.finished.then(() => { animation.cancel(); release(); }, release);
  return animation;
}
