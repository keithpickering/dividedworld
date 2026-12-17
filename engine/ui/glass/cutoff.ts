/**
 * The cut-off mark: an attribute a moving element wears while a move on it cuts what is inside it off from the page's
 * smoke (docs/plans/2026-12-17-glass-stand-in-design.md).
 *
 * An element with `opacity` below 1, a `filter`, a `clip-path` or a mask is a backdrop root: a `backdrop-filter` inside
 * it reads only what is painted inside that element, not the smoke behind the page. An element's own opacity does not
 * cut off its own backdrop-filter, but it cuts off its descendants', and a pane's face is its pane's child. The glass's
 * moves (a screen change, the swap, a dialog's box, a part's entrance, the rows a press brings) put exactly those
 * properties on what they move, so while one runs every blurred surface inside has almost nothing to blur and its thin
 * fill shows as a haze; when the move ends the property comes off in one frame and the blur snaps back. While the mark
 * is on an ancestor, base.css draws each blurred surface's solid color instead, and eases back to its fill when the
 * mark comes off.
 *
 * Holds are counted per element, so nested or overlapping moves on one element keep the mark until the last of them
 * ends; the CSS reads the mark on any ancestor, so a move inside a moving element needs nothing more. Each release works
 * once. The attribute is this module's alone: the last release takes it off whoever put it on first.
 */
export const CUT_OFF_ATTR = 'data-kb-cut-off' as const;

const holds = new WeakMap<Element, number>();

/** Puts CUT_OFF_ATTR on `el` (value '') and returns its release. Counted per element. */
export function holdCutOff(el: Element): () => void {
  const count = holds.get(el) ?? 0;
  holds.set(el, count + 1);
  if (count === 0) el.setAttribute(CUT_OFF_ATTR, '');
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const left = (holds.get(el) ?? 1) - 1;
    if (left > 0) { holds.set(el, left); return; }
    holds.delete(el);
    el.removeAttribute(CUT_OFF_ATTR);
  };
}

/** The keys, under each spelling a keyframe or a Motion target uses, whose property makes its element a backdrop root. */
const CUTTING = ['opacity', 'filter', 'clipPath', 'clip-path', 'mask', 'maskImage', 'WebkitMaskImage', 'webkitMaskImage'] as const;

/**
 * Whether a move's frames cut off a backdrop: a WAAPI keyframe list, or one Motion target. Only a frame's own keys in
 * CUTTING are read, never their values, so `filter: 'none'` counts; a Motion target's `transition` and `transitionEnd`
 * and a keyframe's `offset`, `easing` and `composite` are never looked inside.
 */
export function cutsOff(frames: readonly Readonly<Record<string, unknown>>[] | Readonly<Record<string, unknown>>): boolean {
  const list: readonly Readonly<Record<string, unknown>>[] = Array.isArray(frames) ? frames : [frames as Readonly<Record<string, unknown>>];
  return list.some((frame) => CUTTING.some((key) => Object.hasOwn(frame, key)));
}
