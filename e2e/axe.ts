import { createRequire } from 'node:module';
import type { Page } from '@playwright/test';

/**
 * axe-core in the page, for the specs that read it. It lives here and not in a spec because a spec
 * that imports another spec runs all of its tests too. The caller sets `test.use({ bypassCSP: true })`: the site's policy (e2e/csp.spec.ts holds it)
 * would block the injected script and style.
 */
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

interface Found { readonly id: string; readonly impact: string | null; readonly nodes: readonly { readonly target: unknown; readonly html: string }[] }

/** A rule a page's own obstacle is let go of on exactly these selectors (the caller names why, where it passes it); a rule may have several entries. */
export interface Allowed { readonly rule: string; readonly selectors: string }

/**
 * The cards' own obstacles, let go on every page that draws them, so every spec reads one list ("Two lists that must agree are one list"). Each is a
 * game obstacle small on purpose ("An accessible path costs what the obstacle costs"), with its keyboard path held in e2e/season-two-cards.spec.ts:
 * - AdFlock's close and no-thanks controls (the ones axe flags), each a real button that Tab reaches and Enter presses.
 * - Heads Will Roll's heads: a head is sized by its count and turns in a 3D orbit, so it is small and overlaps others for a moment. The owner, on
 *   #1279: "Agree with A, this is the nature of a 3D orbit, a head that is too small will become larger a moment later anyway." Every head is a
 *   button in the tab order that Enter reels in.
 * Only target-size goes, on these selectors alone; every other rule stays on for them.
 */
export const CARD_OBSTACLES: readonly Allowed[] = [
  { rule: 'target-size', selectors: '.dw-ad-x, .dw-ad-nt' },
  { rule: 'target-size', selectors: '.dw-hwr-head' },
];

/** `within` is a selector to run axe on alone (its subtree is the context); omitted, the whole document. */
export async function pageViolations(page: Page, allowed: readonly Allowed[] = CARD_OBSTACLES, within?: string): Promise<string[]> {
  /* Each smoke layer is a full-rect div with a translucent background color, and its shape is only a mask-image, which axe
     cannot see: it reads the layer as a solid fill under the text and fails contrast the player never sees (the old SVG smoke
     was an unknown background to it). Only the layers' container is hidden. Text over the smoke is held by
     tools/check-glass-contrast.mjs (every recipe's layers at full noise against every text token) and e2e/glass-text.spec.ts
     (the rendered text, measured). */
  await page.addStyleTag({ content: '.kb-smoke-layers { display: none !important; }' });
  await page.addScriptTag({ path: axePath });
  const found = await page.evaluate(async ([tags, let_go, scope]) => {
    const axe = (window as unknown as { axe: { run(c: unknown, o: unknown): Promise<{ violations: Found[] }> } }).axe;
    const all = (await axe.run(scope ? { include: [[scope as string]] } : document, { runOnly: { type: 'tag', values: tags as string[] } })).violations;
    /* Only the nodes of an allowed rule that are exactly the allowed selectors go; anything else of that rule stays. */
    return all.map((v) => {
      const rules = (let_go as Allowed[]).filter((a) => a.rule === v.id);
      return rules.length === 0 ? v : { ...v, nodes: v.nodes.filter((n) => !(Array.isArray(n.target) && n.target.length === 1 && typeof n.target[0] === 'string' && rules.some((r) => document.querySelector((n.target as string[])[0]!)?.matches(r.selectors)))) };
    }).filter((v) => v.nodes.length > 0);
  }, [TAGS, allowed, within ?? null] as const);
  /* The page's own scroll is the viewport's, which every browser scrolls from the keyboard: base.css keeps the body's scrollbar on so screens do not jump,
     and axe reads that body as a scrollable region with nothing focusable in it on a screen that has no control (a sheet of cards). Only the body or
     the root itself is let go; a scroller inside the page that no key reaches is still found. */
  const kept = found.map((v) => v.id === 'scrollable-region-focusable'
    ? { ...v, nodes: v.nodes.filter((n) => !(Array.isArray(n.target) && n.target.length === 1 && (n.target[0] === 'body' || n.target[0] === 'html'))) }
    : v).filter((v) => v.nodes.length > 0);
  return kept.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 12).map((n) => `${JSON.stringify(n.target)} ${n.html.slice(0, 100)}`).join(' | ')}`);
}
