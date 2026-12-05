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
 * It does not follow the light yet: it registers with it in Task 4, and until then the styles' resting place stands.
 */
import type { ComponentPropsWithRef, ElementType } from 'react';
import type { GlassPaneKind } from '../types.ts';

/** The cuts a pane takes: the panel's (top right), the dialog's (top right and bottom left), or none. The same corners `.kb-glass-cut-panel` and `-dialog` cut. */
export type PaneCut = 'panel' | 'dialog' | 'none';

type PaneProps<T extends ElementType> = {
  readonly as?: T;
  readonly kind?: GlassPaneKind;
  readonly cut?: PaneCut;
} & Omit<ComponentPropsWithRef<T>, 'as' | 'kind' | 'cut'>;

export function Pane<T extends ElementType = 'div'>({ as, kind = 'pane', cut = 'panel', className, children, ...rest }: PaneProps<T>) {
  const Tag: ElementType = as ?? 'div';
  return (
    <Tag {...rest} className={className ? `kb-glass-pane ${className}` : 'kb-glass-pane'} data-kb-pane={kind} data-kb-cut={cut}>
      <span className="kb-glass-pane-face" aria-hidden="true" />
      <span className="kb-glass-pane-edge" aria-hidden="true" />
      {children}
    </Tag>
  );
}
