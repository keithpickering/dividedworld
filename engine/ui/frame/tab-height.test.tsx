/**
 * The tab's height is one number. Hud.tsx's `TAB` writes it as `--tab-h` beside the four points (`--tab-a` to `--tab-d`), on the HUD and on the drawer, and
 * every rule that draws a shape from the tab reads it: the bar's cut, the ground's cut (glass/base.css), and the hand's sheet (its foot, its cut, its padding).
 * A literal 24px in one of those would be a second list of the same number, which drifts the first time `TAB` is changed (the phone HUD tab plan, Task 3).
 */
import fs from 'node:fs';
import { describe, expect, test } from 'vitest';

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const FILES = ['engine/ui/frame/frame.css', 'engine/ui/glass/base.css'] as const;
const rules = (file: string) => [...strip(fs.readFileSync(file, 'utf8')).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1]!.replace(/\s+/g, ' ').trim(), decls: m[2]!.split(';').map((d) => d.trim()).filter(Boolean) }));
const PHONE_SHEET = ":where(:root[data-kb-layout='phone']) .kb-hand-drawer.kb-glass-pane";

describe('the tab\'s height in the stylesheets', () => {
  test('the notch\'s outer points are clamped to the shape\'s own width, so a narrow HUD (320px) never folds the polygon over itself', () => {
    const drawn = FILES.flatMap((file) => rules(file).flatMap((r) => r.decls.filter((d) => /var\(--tab-[ad]\)/u.test(d)).map((d) => ({ at: `${file} ${r.selector}`, d: d.replace(/\s+/g, ' ') }))));
    expect(drawn.length).toBeGreaterThanOrEqual(3);
    for (const { at, d } of drawn) {
      expect(d, `${at}: --tab-a is at least 0`).toMatch(/max\(0px, (?:calc\()?var\(--tab-a\)/u);
      expect(d, `${at}: --tab-d is at most the width`).toMatch(/min\(100%, (?:calc\()?var\(--tab-d\)/u);
    }
  });
  test('no declaration that draws from the tab\'s points carries a literal height: it reads --tab-h', () => {
    const drawn = FILES.flatMap((file) => rules(file).flatMap((r) => r.decls.filter((d) => /var\(--tab-[a-d]\)/u.test(d)).map((d) => ({ file, selector: r.selector, d }))));
    expect(drawn.length, 'the bar, the ground and the sheet each cut to the tab').toBeGreaterThanOrEqual(3);
    for (const { file, selector, d } of drawn) {
      expect(d, `${file} ${selector}`).not.toMatch(/\b24px\b/u);
      expect(d, `${file} ${selector}`).toMatch(/var\(--tab-h\)/u);
    }
  });
  test('the sheet\'s foot, cut and padding read it, and no literal 24px stands for the tab in its rule', () => {
    const sheet = rules('engine/ui/frame/frame.css').find((r) => r.selector === PHONE_SHEET && r.decls.some((d) => d.startsWith('bottom:')));
    expect(sheet, 'the sheet\'s rule').toBeDefined();
    const text = sheet!.decls.join(';');
    expect(text).not.toMatch(/\b24px\b/u);
    expect(sheet!.decls.find((d) => d.startsWith('bottom:'))).toMatch(/- var\(--tab-h\)/u);
    expect(sheet!.decls.find((d) => d.startsWith('scroll-padding-bottom:'))).toMatch(/^scroll-padding-bottom:\s*calc\(var\(--tab-h\) \+ var\(--kb-glass-space-m\)\)$/u);
    expect(sheet!.decls.find((d) => d.startsWith('padding-bottom:'))).toMatch(/var\(--tab-h\) \+ var\(--kb-glass-space-m\)/u);
  });
});
