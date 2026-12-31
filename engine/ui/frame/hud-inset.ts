/**
 * The HUD's height as the window's bottom inset: the HUD is fixed over the bottom of the window, so what sits under it is not in view
 * (docs/plans/2026-11-29-staff-tip-design.md, section 2: the staff tip asks once a badge is fully in view). The HUD publishes its measured
 * height as `--kb-hud-measured` on the root (Hud.tsx) and removes it when it unmounts. Where the HUD is a rail at the side it stands on
 * none of the foot, and publishes its width as `--kb-hud-side` beside it, which is a change to tell too. A module value rather than a context, read where
 * it is needed; its listeners share one watch of the root's style, made with the first and dropped with the last, so a thread of many
 * posts listening costs one observer, and a write to another of the root's properties wakes only that one.
 */
type Listener = (inset: number) => void;

const root = (): HTMLElement | null => (typeof document === 'undefined' ? null : document.documentElement);

/** The HUD's height in pixels, or 0 where no HUD is drawn. */
export function hudInset(): number {
  return Number.parseFloat(root()?.style.getPropertyValue('--kb-hud-measured') ?? '') || 0;
}

/** The rail's width in pixels where the HUD is at the side (side.ts), or 0 where it is not. */
export function hudSide(): number {
  return Number.parseFloat(root()?.style.getPropertyValue('--kb-hud-side') ?? '') || 0;
}

const listeners = new Set<Listener>();
let watch: { observer: MutationObserver } | null = null;

/** Calls `listener` with the height whenever it, or the rail's width, changes; the returned function stops. */
export function onHudInset(listener: Listener): () => void {
  const el = root();
  if (!el || typeof MutationObserver === 'undefined') return () => {};
  listeners.add(listener);
  if (!watch) {
    let height = hudInset();
    let side = hudSide();
    const observer = new MutationObserver(() => {
      const now = hudInset();
      const wide = hudSide();
      if (now === height && wide === side) return;
      height = now;
      side = wide;
      for (const l of [...listeners]) l(now);
    });
    observer.observe(el, { attributes: true, attributeFilter: ['style'] });
    watch = { observer };
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && watch) { watch.observer.disconnect(); watch = null; }
  };
}
