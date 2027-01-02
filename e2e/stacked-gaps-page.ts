/**
 * What stands one above another with almost no room between, read in the page (e2e/stacked-gaps.spec.ts): every pair of drawn controls inside
 * `within` (a button, a link drawn as one, a field) where the lower starts less than `least` px under the upper and the two share some width.
 * It is handed to `page.evaluate`, so it reaches for nothing outside itself.
 *
 * No stack, and left out: a link inside a line of words, a control inside another, one that is not drawn, and two side by side.
 */
export interface StackedPair { readonly upper: string; readonly lower: string; readonly gap: number }

export function stackedPairs({ least, within }: { readonly least: number; readonly within: string }): StackedPair[] {
  const name = (el: Element) => (el.getAttribute('aria-label') ?? (el as HTMLInputElement).labels?.[0]?.textContent ?? el.textContent ?? '').replace(/\s+/gu, ' ').trim();
  const controls = [...document.querySelectorAll(':is(button, a[href], input, select, textarea)')]
    .filter((el) => el.closest(within) !== null && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && getComputedStyle(el).display !== 'inline')
    .map((el) => ({ el, r: el.getBoundingClientRect() }));
  const out: StackedPair[] = [];
  for (const a of controls) {
    for (const b of controls) {
      if (a === b || a.el.contains(b.el) || b.el.contains(a.el)) continue;
      if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) <= 4) continue;
      const gap = b.r.top - a.r.bottom;
      /* One that starts well above the other's foot lies beside it or over it. */
      if (gap >= least || gap < -Math.min(a.r.height, b.r.height) / 2) continue;
      out.push({ upper: name(a.el), lower: name(b.el), gap: Math.round(gap * 10) / 10 });
    }
  }
  return out;
}
