/**
 * The HUD's height as the window's bottom inset: the HUD is fixed over the bottom of the window, so what sits under it is not in view
 * (docs/plans/2026-11-29-staff-tip-design.md, section 2: the staff tip asks once a badge is fully in view). The HUD publishes its measured
 * height as `--kb-hud-measured` on the root (Hud.tsx) and removes it when it unmounts. A module value rather than a context, read where
 * it is needed; its listeners share one watch of the root's style, made with the first and dropped with the last, so a thread of many
 * posts listening costs one observer, and a write to another of the root's properties wakes only that one.
 */
type Listener = (inset: number) => void;

const root = (): HTMLElement | null => (typeof document === 'undefined' ? null : document.documentElement);

/** The HUD's height in pixels, or 0 where no HUD is drawn. */
export function hudInset(): number {
  return Number.parseFloat(root()?.style.getPropertyValue('--kb-hud-measured') ?? '') || 0;
}

const listeners = new Set<Listener>();
let watch: { observer: MutationObserver; last: number } | null = null;

/** Calls `listener` with the new height whenever it changes; the returned function stops. */
export function onHudInset(listener: Listener): () => void {
  const el = root();
  if (!el || typeof MutationObserver === 'undefined') return () => {};
  listeners.add(listener);
  if (!watch) {
    const made: { observer: MutationObserver; last: number } = {
      last: hudInset(),
      observer: new MutationObserver(() => {
        const now = hudInset();
        if (now === made.last) return;
        made.last = now;
        for (const l of [...listeners]) l(now);
      }),
    };
    made.observer.observe(el, { attributes: true, attributeFilter: ['style'] });
    watch = made;
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && watch) { watch.observer.disconnect(); watch = null; }
  };
}
