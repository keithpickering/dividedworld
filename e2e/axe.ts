import { createRequire } from 'node:module';
import type { Page } from '@playwright/test';
import { screenAtRest } from './settled.ts';

/**
 * axe-core in the page, for the specs that read it. It lives here and not in a spec because a spec
 * that imports another spec runs all of its tests too. The caller sets `test.use({ bypassCSP: true })`: the site's policy (e2e/csp.spec.ts holds it)
 * would block the injected script and style.
 *
 * Two passes (deterministic end-to-end plan, Task 10; design section 3). An effect marks the root of anything it draws over the forum that holds controls of its own with
 * `data-kb-obstacle` (engine/ui/cards/types.ts, above `EffectProps`); AdFlock's ads and Heads Will Roll's heads layer are two. CLAUDE.md's "An accessible path costs what the
 * obstacle costs" governs an obstacle and the forum's standard does not, so each is judged on its own terms:
 * - `pageViolations` is the forum's pass: it gives every `[data-kb-obstacle]` `visibility: hidden`, which keeps the layout (an obstacle that pushes the forum aside still pushes it, so a forum
 *   failure the push causes is found; e2e/axe.spec.ts holds that) and which axe skips, then runs every rule. The forum's target floor is unchanged.
 * - `obstacleViolations` is the obstacles' pass: only inside `[data-kb-obstacle]`, every rule but target size, which is the obstacle's cost and which the card's own accessible path answers for
 *   (names, labels, roles and keyboard reach hold there).
 * `violations` is the entry a spec that judges a whole page calls: both passes, the obstacles' only where the page has any. `pageViolations` is pass 1 alone, and the way to judge a sub-tree
 * on purpose (its `within`); `obstacleViolations` is pass 2 alone.
 * A hidden obstacle is out of the forum's tab order for the first pass, and axe does not tab: no rule it runs reads the order, and the order is held by the cards' own keyboard cases.
 */
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const OBSTACLE = '[data-kb-obstacle]';
/* The phone's toolbar, slid up out of the window by a scroll down (engine/ui/frame/Toolbar.tsx; a story that scrolls a post into view leaves it so). Its controls stand wholly above the
   window's top, where a reader presses none of them, but axe's target-size rule still counts them as neighbors of whatever else has scrolled just above the window (the Divided logo, 22px
   tall), and fails that for a crowding nobody can meet. Hidden like an obstacle for the forum's pass, its own bar's 1px sliver stays. The bar is held, shown, by e2e/toolbar.spec.ts and every unscrolled page here. */
const SLID_AWAY = '.kb-tb[data-kb-tb-hidden] > *';
/* The same toolbar while it is shown: stuck to the window's top, it covers part of whatever the page has scrolled under it, and axe's target-size rule fails a link for the strip left
   showing (the Divided logo again, once a story has scrolled a post into view). A reader scrolls it clear, so a scrolled page's target that only the bar covers or crowds is let go. At the
   page's top there is no scroll to clear it, and a neighbor of the page's own is no part of the bar: both are still found. */
const TOOLBAR = '.kb-tb';

interface Found { readonly id: string; readonly impact: string | null; readonly nodes: readonly { readonly target: unknown; readonly html: string; readonly any?: readonly { readonly relatedNodes?: readonly { readonly target: unknown }[] }[] }[] }

async function arm(page: Page): Promise<void> {
  /* A glass screen is judged once its entrance has ended: a part mid-fade is text at part of its opacity, which axe reads as low contrast the player sees only for a moment. */
  await screenAtRest(page);
  /* Each smoke layer is a full-rect div with a translucent background color, and its shape is only a mask-image, which axe
     cannot see: it reads the layer as a solid fill under the text and fails contrast the player never sees (the old SVG smoke
     was an unknown background to it). Only the layers' container is hidden. Text over the smoke is held by
     tools/check-glass-contrast.mjs (every recipe's layers at full noise against every text token) and e2e/glass-text.spec.ts
     (the rendered text, measured). */
  if (!(await page.evaluate(() => document.getElementById('kb-axe-smoke') !== null))) await page.addStyleTag({ content: '.kb-smoke-layers { display: none !important; }' }).then((h) => h.evaluate((el) => { (el as HTMLElement).id = 'kb-axe-smoke'; }));
  if (!(await page.evaluate(() => 'axe' in window))) await page.addScriptTag({ path: axePath });
}

/** `context` is axe's (null: the document), `off` the rules left out. */
async function run(page: Page, context: unknown, off: readonly string[]): Promise<string[]> {
  const found = await page.evaluate(async ([tags, scope, disabled, bar]) => {
    const axe = (window as unknown as { axe: { run(c: unknown, o: unknown): Promise<{ violations: Found[] }> } }).axe;
    const rules = Object.fromEntries((disabled as string[]).map((id) => [id, { enabled: false }]));
    const inBar = (target: unknown): boolean => Array.isArray(target) && target.length === 1 && typeof target[0] === 'string' && document.querySelector(target[0])?.closest(bar as string) != null;
    const onlyTheBar = (n: Found['nodes'][number]): boolean => {
      const by = (n.any ?? []).flatMap((check) => check.relatedNodes ?? []);
      return window.scrollY > 0 && !inBar(n.target) && by.length > 0 && by.every((r) => inBar(r.target));
    };
    const { violations } = await axe.run(scope ?? document, { runOnly: { type: 'tag', values: tags as string[] }, rules });
    return violations.map((v) => (v.id === 'target-size' ? { ...v, nodes: v.nodes.filter((n) => !onlyTheBar(n)) } : v));
  }, [TAGS, context, off, TOOLBAR] as const);
  /* The page's own scroll is the viewport's, which every browser scrolls from the keyboard: base.css keeps the body's scrollbar on so screens do not jump,
     and axe reads that body as a scrollable region with nothing focusable in it on a screen that has no control (a sheet of cards). Only the body or
     the root itself is let go; a scroller inside the page that no key reaches is still found. */
  const kept = found.map((v) => v.id === 'scrollable-region-focusable'
    ? { ...v, nodes: v.nodes.filter((n) => !(Array.isArray(n.target) && n.target.length === 1 && (n.target[0] === 'body' || n.target[0] === 'html'))) }
    : v).filter((v) => v.nodes.length > 0);
  return kept.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 12).map((n) => `${JSON.stringify(n.target)} ${n.html.slice(0, 100)}`).join(' | ')}`);
}

/** The forum's pass. `within` is a selector to run axe on alone (its subtree is the context); omitted, the whole document. */
export async function pageViolations(page: Page, within?: string): Promise<string[]> {
  await arm(page);
  /* The hiding is for this run alone: left on, the obstacles' pass would judge hidden nodes (axe skips them) and a spec's later steps would see them gone. */
  const hide = await page.addStyleTag({ content: `${OBSTACLE}, ${SLID_AWAY} { visibility: hidden !important; }` });
  try {
    return await run(page, within ? { include: [[within]] } : null, []);
  } finally {
    /* A page that navigated during the run has no such handle: that must not stand in for the real axe error. */
    await hide.evaluate((el) => (el as HTMLElement).remove()).catch(() => undefined);
  }
}

/** Both passes over the whole page: the forum's, then the obstacles' where the page has any. A spec that judges a whole page calls this; one that judges a sub-tree on purpose calls `pageViolations(page, within)`. */
export async function violations(page: Page): Promise<string[]> {
  return [...await pageViolations(page), ...await obstacleViolations(page)];
}

/** How many obstacles the page holds, for a spec that must know the second pass had something to judge. */
export const obstacleCount = (page: Page): Promise<number> => page.locator(OBSTACLE).count();

/** The obstacles' pass. A page with no obstacle has nothing to judge and gives none (axe refuses an empty context); a spec that needs one asserts `obstacleCount`. */
export async function obstacleViolations(page: Page): Promise<string[]> {
  if ((await obstacleCount(page)) === 0) return [];
  await arm(page);
  return run(page, { include: [[OBSTACLE]] }, ['target-size']);
}
