import { expect, test, type Page } from '@playwright/test';
import { enteredFaults, type EnteredFact, type EnteredRead } from './glass-entered.ts';
import { PAGES, open, type Screen } from './glass-screens.ts';

/**
 * Every part enters (docs/plans/2026-12-15-entrance-coverage-plan.md, Task 5; the design's section 5): on every page of e2e/glass-screens.ts, at
 * 1440 wide and on a phone 390 wide, with motion on, each control and each element that holds words of its own, in the window on the glass
 * screen at its first rest, was played a move of the entrance (engine/ui/glass/enter.ts), or is taken out with `data-kb-enter="none"`.
 * e2e/glass-entered.ts is the judgment (e2e/glass-entered.test.ts drives each defect red on plain data); this spec records the elements a
 * glass move is played on, gathers each part's facts in the page and hands them over.
 *
 * Each page is read at its first rest, before any press its list entry scripts for it (`then`); two entries that open the same address the
 * same way are read once, under the first one's name.
 */
test.use({ bypassCSP: true, deviceScaleFactor: 1 });

const SIZES = [['1440', { width: 1440, height: 900 }], ['a phone, 390', { width: 390, height: 844 }]] as const;

/** A page of `PAGES` that draws no glass screen, and why: the check reads glass screens. */
const BOARD_PAGE = 'a board page: the HUD and the hand are the glass over the board, with no glass screen to enter';
export const EXEMPT: Readonly<Record<string, string>> = {
  "The HUD, on the Main board's moment": BOARD_PAGE,
  'The HUD, signed out': BOARD_PAGE,
  'The HUD, with a wallet past its cap': BOARD_PAGE,
  'The hand, open': BOARD_PAGE,
  'The hand, with a card armed': BOARD_PAGE,
};

/** What the entrance is read on: each page once, as it opens, with no press of its own. */
const READS: readonly Screen[] = (() => {
  const seen = new Set<string>();
  const out: Screen[] = [];
  for (const s of PAGES) {
    const key = `${s.path}\n${s.signedOut === true}\n${s.asAdmin === true}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...s, then: undefined });
  }
  return out;
})();

/** Before the page loads: keeps each element a move with `fill: 'backwards'` is played on (the glass's moves, engine/ui/glass/moves.ts; motion's own are not). */
async function record(page: Page) {
  await page.addInitScript(() => {
    const moved: Element[] = [];
    (window as unknown as { __kbMoved: Element[] }).__kbMoved = moved;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, keyframes: Keyframe[] | PropertyIndexedKeyframes | null, options?: number | KeyframeAnimationOptions) {
      if (typeof options === 'object' && options.fill === 'backwards') moved.push(this);
      return animate.call(this, keyframes, options);
    };
  });
}

/** The glass screen's controls and words of its own, in the window, as facts: whether each entered, and whether it is taken out. */
async function gather(page: Page): Promise<{ screen: boolean; facts: EnteredFact[] }> {
  return page.evaluate(() => {
    const screens = [...document.querySelectorAll('.kb-glass-screen:not([data-kb-exiting])')];
    const root = screens[screens.length - 1];
    if (root === undefined) return { screen: false, facts: [] };
    const moved = (window as unknown as { __kbMoved: Element[] }).__kbMoved;
    const CONTROLS = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="tab"]';
    const seen = (el: Element) => {
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
      if (el.closest('.kb-visually-hidden') !== null) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < window.innerWidth && r.top < window.innerHeight;
    };
    const reading = (el: Element) => {
      const words = (el.textContent ?? '').trim().replace(/\s+/gu, ' ').slice(0, 40);
      const cls = typeof el.className === 'string' && el.className.trim() !== '' ? `.${el.className.trim().split(/\s+/u).join('.')}` : '';
      return `${el.localName}${cls}${words ? ` "${words}"` : ''}`;
    };
    const fact = (el: Element, kind: 'control' | 'text'): { who: string; kind: 'control' | 'text'; entered: boolean; out: boolean } => ({
      who: reading(el),
      kind,
      entered: moved.some((m) => m === el || m.contains(el)),
      out: el.closest('[data-kb-enter="none"]') !== null,
    });
    const facts: ReturnType<typeof fact>[] = [];
    for (const el of root.querySelectorAll('*')) {
      if (el.matches(CONTROLS)) {
        if (seen(el)) facts.push(fact(el, 'control'));
        continue;
      }
      if (el.closest(CONTROLS) !== null) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '');
      if (own && seen(el)) facts.push(fact(el, 'text'));
    }
    return { screen: true, facts };
  });
}

test('every name in EXEMPT is a page of PAGES', () => {
  const names = new Set(PAGES.map((s) => s.name));
  expect(Object.keys(EXEMPT).filter((n) => !names.has(n))).toEqual([]);
});

for (const s of READS) {
  test(`${s.name.replace(' › ', ' > ')}: every control and every word enters, or is taken out`, async ({ page }) => {
    test.setTimeout(120_000);
    await record(page);
    const faults: string[] = [];
    for (const [label, viewport] of SIZES) {
      await page.setViewportSize(viewport);
      await open(page, s);
      const read: EnteredRead = { name: s.name, size: label, exempt: EXEMPT[s.name] ?? null, ...(await gather(page)) };
      faults.push(...enteredFaults(read));
    }
    expect(faults, faults.join('\n')).toEqual([]);
  });
}

test('the check itself: a button added to the screen after rest is the one fault, and it is named', async ({ page }) => {
  test.setTimeout(120_000);
  await record(page);
  await page.setViewportSize(SIZES[0][1]);
  const signIn = PAGES.find((s) => s.name === 'Sign in')!;
  await open(page, signIn);
  const read = async (): Promise<EnteredRead> => ({ name: signIn.name, size: '1440', exempt: null, ...(await gather(page)) });
  expect(enteredFaults(await read())).toEqual([]);
  await page.evaluate(() => {
    const screens = document.querySelectorAll('.kb-glass-screen:not([data-kb-exiting])');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'poison-button';
    b.textContent = 'Poison';
    screens[screens.length - 1]!.prepend(b);
  });
  const faults = enteredFaults(await read());
  expect(faults).toHaveLength(1);
  expect(faults[0]).toContain('poison-button');
});
