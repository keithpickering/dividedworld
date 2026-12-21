/**
 * A pane (the glass look plan, Task 3; the glass language design, section 5): a frame for the air behind it. It renders `as` (default
 * `div`) with its own props, marked with its kind (`data-kb-pane`: `pane`, `bar`, `slab` or `control`, the engine's closed list,
 * `GlassPaneKind`) and its cut (`data-kb-cut`: `panel`, `dialog` or `none`), and its face and its edge as the first two children, both
 * `aria-hidden` and empty, under its content (base.css lays them under it, clipped by the cut). It adds no padding and no words.
 *
 * A pane's backdrop is the air and nothing else (the guard's model, tools/check-glass-contrast.mjs, holds every token against it): stand
 * one on a glass page's own smoke, in flow, or on a window of the field of its own over an opaque ground. Nothing a player reads may pass
 * under one. The e2e measurement (e2e/glass-text.spec.ts) finds a line's pane by the mark and reads it against the kind's worst pixel.
 *
 * `solid` draws the face as the kind's solid fill with no filter (`data-kb-solid`, base.css), for a pane that stands over something that is not air: its edge and its
 * cut are a pane's, and its text is judged by the guards on the kind's `solidWorst`.
 *
 * It registers with the light (light.ts) for its life unless it says `live={false}` (the hand's drawer, which draws nothing, never is, nor is the Phone board's sheet's foot, whose face lies under its smoke; the sheet's heading slab is, while the hand is open), so every other pane is live: a glass page's, an overlay's, a float's and the hand's
 * drawer's. The light writes the pane's own `--kb-light-x` and `--kb-light-y`, never the root's; where there is no light (touch, reduced
 * motion, the pointer out of the window) the styles' resting place stands.
 */
import { useCallback, useState, type ComponentPropsWithRef, type ElementType, type Ref } from 'react';
import type { GlassPaneKind } from '../types.ts';
import { useLight } from './light.ts';

/** The cuts a pane takes: the panel's (top right), the dialog's (top right and bottom left), or none. */
export type PaneCut = 'panel' | 'dialog' | 'none';

type PaneProps<T extends ElementType> = {
  readonly as?: T;
  readonly kind?: GlassPaneKind;
  readonly cut?: PaneCut;
  /** The face is the kind's solid fill with no backdrop filter, for a pane that stands over something that is not air (base.css). */
  readonly solid?: boolean;
  /** Whether the pane is a receiver of the light (default: yes). A pane that is not drawn, or not open, says `live={false}` and is written nothing. */
  readonly live?: boolean;
} & Omit<ComponentPropsWithRef<T>, 'as' | 'kind' | 'cut' | 'solid' | 'live'>;

export function Pane<T extends ElementType = 'div'>({ as, kind = 'pane', cut = 'panel', solid = false, live = true, className, children, ref: theirs, ...rest }: PaneProps<T>) {
  const Tag: ElementType = as ?? 'div';
  const [own, setOwn] = useState<Element | null>(null);
  /* The caller's ref (a ref object or a callback, which may return a cleanup, as in React 19) and the pane's own node, one node. */
  const ref = useCallback((node: Element | null) => {
    setOwn(node);
    const t = theirs as Ref<Element> | undefined;
    if (typeof t === 'function') {
      const cleanup = (t as (n: Element | null) => void | (() => void))(node);
      return () => { setOwn(null); if (typeof cleanup === 'function') cleanup(); else t(null); };
    }
    if (t) (t as { current: Element | null }).current = node;
    return () => { setOwn(null); if (t) (t as { current: Element | null }).current = null; };
  }, [theirs]);
  useLight(live ? own : null);
  return (
    <Tag {...rest} ref={ref} className={className ? `kb-glass-pane ${className}` : 'kb-glass-pane'} data-kb-pane={kind} data-kb-cut={cut} data-kb-solid={solid ? '' : undefined}>
      <span className="kb-glass-pane-face" aria-hidden="true" />
      <span className="kb-glass-pane-edge" aria-hidden="true" />
      {children}
    </Tag>
  );
}
