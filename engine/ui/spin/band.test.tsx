/**
 * The ORIGIN box's band (docs/plans/2026-11-11-origin-band-design.md, section 2): the box is a 1px frame on the second row's ground, and its
 * head is the column head's band, edge to edge inside that frame, in the theme's own --kb-head-* tokens. The bright ink never reaches the
 * band, and its link keeps the band's ink with the column head's ring.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//gu, '');
const spin = strip(fs.readFileSync(path.resolve(here, 'spin.css'), 'utf8'));
const thread = strip(fs.readFileSync(path.resolve(here, '../thread/thread.css'), 'utf8'));
/* The declaration blocks of every rule whose comma-separated selector list includes `selector` exactly, trimmed. */
const rules = (text: string, selector: string): string[] => [...text.matchAll(/([^{}]+)\{([^{}]*)\}/gu)]
  .filter((m) => m[1]!.split(',').map((s) => s.replace(/\s+/gu, ' ').trim()).includes(selector))
  .map((m) => m[2]!.trim());

describe('the ORIGIN box', () => {
  test('the box is a 1px frame on the second row\'s ground, with no double rule and no percentage padding', () => {
    const own = rules(spin, '.kb-origin').join(';');
    expect(own).toMatch(/border:\s*1px solid var\(--kb-frame\)/u);
    expect(own).toMatch(/background:\s*var\(--kb-row-2\)/u);
    expect(own).toMatch(/--kb-post-bg:\s*var\(--kb-row-2\)/u);
    expect(own).not.toMatch(/double/u);
    expect(own).not.toMatch(/padding(?:-\w+)?:[^;]*%/u);
  });

  test('the band is the column head\'s: its ground, ink, shadow, weight and rule come from the head tokens, and it keeps the date row\'s min-height', () => {
    const band = rules(spin, '.kb-origin-head').join(';');
    expect(band).toMatch(/background:\s*var\(--kb-head-bg\)/u);
    expect(band).toMatch(/(?<![-\w])color:\s*var\(--kb-head-fg\)/u);
    expect(band).toMatch(/text-shadow:\s*var\(--kb-head-shadow\)/u);
    expect(band).toMatch(/font-weight:\s*bold/u);
    expect(band).toMatch(/border-bottom:\s*1px solid var\(--kb-grid\)/u);
    expect(band).toMatch(/min-height:\s*calc\(var\(--kb-meta-tile\) - 0\.4rem\)/u);
  });

  /*
   * The inset moved (docs/plans/2026-11-15-origin-box-effects-design.md, section 2): the box used to pad by it and the band to take it back with a negative
   * margin, so the box's content area was a padded strip. The box now has no padding and the band no negative margin; the content area under the
   * band pads by the inset and fills the frame's inner edges, so an effect painted on it reaches the frame.
   */
  test('the box sets the inset and pads nothing; the band pads by it with no negative margin; the area pads by it and isolates', () => {
    const box = rules(spin, '.kb-origin').join(';');
    expect(box).toMatch(/--kb-origin-inset:/u);
    expect(box).toMatch(/(?<![-\w])padding:\s*0\s*(?:;|$)/u);
    const band = rules(spin, '.kb-origin-head').join(';');
    expect(band).not.toMatch(/margin(?:-\w+)?:[^;]*-/u);
    expect(band).toMatch(/margin:\s*0\s*;/u);
    expect(band).toMatch(/padding:[^;]*var\(--kb-origin-inset\)/u);
    const inside = rules(spin, '.kb-origin-area').join(';');
    expect(inside).toMatch(/padding:[^;]*var\(--kb-origin-inset\)/u);
    expect(inside).toMatch(/isolation:\s*isolate/u);
    expect(inside).not.toMatch(/min-height|overflow|position/u);
  });

  test('the link on the band keeps the band\'s ink, grows its underline on hover, and rings in the column head\'s focus color; no rule reaches the mark tiles', () => {
    for (const sel of ['.kb-origin-head a', '.kb-origin-head a:visited', '.kb-origin-head a:hover']) {
      expect(rules(spin, sel).join(';'), sel).toMatch(/color:\s*var\(--kb-head-fg\)/u);
    }
    expect(rules(spin, '.kb-origin-head a:hover').join(';')).toMatch(/text-decoration-thickness:/u);
    expect(rules(spin, '.kb-origin-head a:focus-visible').join(';')).toMatch(/outline-color:\s*var\(--kb-head-focus\)/u);
    expect(spin).not.toMatch(/\.kb-origin-head \*?:focus-visible/u);
  });

  test('the open History panel ground covers it whole: the rule that paints the lifted panel also contains the margins of its children, so no strip of ink shows above or below the list', () => {
    const ground = rules(spin, '.kb-origin-lift > :not(:empty)').join(';');
    expect(ground).toMatch(/background:\s*var\(--kb-post-bg\)/u);
    expect(ground).toMatch(/display:\s*flow-root/u);
  });

  test('the box lifted over the opening post\'s ink is as wide as its place, not as wide as its content', () => {
    expect(rules(thread, '[data-kb-content-area] :where(.kb-origin)[data-kb-over-ink]').join(';')).toMatch(/width:\s*auto/u);
  });

  test('the History wrapper lifted over the ORIGIN area\'s ink is as wide as its place, not as wide as its content', () => {
    expect(rules(spin, '.kb-origin-area .kb-origin-lift[data-kb-over-ink]').join(';')).toMatch(/width:\s*auto/u);
  });

  test('bright ink: no rule in spin.css or thread.css whose selector names data-kb-bright-ink names .kb-origin-head, so the bright ink never reaches the band', () => {
    let seen = 0;
    for (const css of [spin, thread]) {
      for (const m of css.matchAll(/([^{}]+)\{[^{}]*\}/gu)) {
        const selector = m[1]!;
        if (selector.includes('data-kb-bright-ink')) { seen++; expect(selector, selector).not.toMatch(/kb-origin-head/u); }
      }
    }
    expect(seen).toBeGreaterThan(0);
    const band = rules(spin, '.kb-origin-head').join(';');
    expect(band).toMatch(/(?<![-\w])color:\s*var\(--kb-head-fg\)/u);
    expect(band).toMatch(/text-shadow:\s*var\(--kb-head-shadow\)/u);
  });
});
