/**
 * The glass's shapes (docs/plans/2026-10-30-glass-to-the-boards-plan.md, section 5), pinned in the
 * stylesheet. jsdom paints no clip-path, so these read base.css as text: the shape tokens, each cut
 * class's polygon, the HUD tab's four points, and the upright inner element. What a shape looks
 * like is the boards' comparison (Part 2); what its name and geometry are is this file's.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'base.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/** The declarations of the one rule whose selector is exactly `selector`, whitespace squashed. */
function rule(selector: string): string {
  const out: string[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1]!.split(',').map(squash).includes(selector)) out.push(squash(m[2]!));
  }
  if (out.length === 0) throw new Error(`base.css has no rule for ${selector}`);
  return out.join(' ');
}
const decl = (selector: string, prop: string): string | undefined =>
  rule(selector).split(';').map((d) => d.trim()).find((d) => d.startsWith(`${prop}:`))?.slice(prop.length + 1).trim();

describe('the shape tokens', () => {
  it.each([
    ['--kb-glass-skew', '-10deg'], ['--kb-glass-skew-tag', '-12deg'],
    ['--kb-glass-chamfer-1', '16px'], ['--kb-glass-chamfer-2', '20px'], ['--kb-glass-chamfer-3', '24px'],
    ['--kb-glass-chamfer-4', '34px'], ['--kb-glass-chamfer-5', '40px'],
  ])('%s is %s', (name, value) => {
    expect(decl(':root', name)).toBe(value);
  });
});

describe('the cuts', () => {
  const c = 'var(--kb-cut)';
  const ci = 'var(--kb-cut-in)';
  const poly = (...pts: string[]) => `polygon(${pts.join(', ')})`;
  const outer = {
    'kb-glass-cut-panel': poly('0 0', `calc(100% - ${c}) 0`, `100% ${c}`, '100% 100%', '0 100%'),
    'kb-glass-cut-dialog': poly('0 0', `calc(100% - ${c}) 0`, `100% ${c}`, '100% 100%', `${c} 100%`, `0 calc(100% - ${c})`),
    'kb-glass-cut-button': poly('0 0', '100% 0', `100% calc(100% - ${c})`, `calc(100% - ${c}) 100%`, '0 100%'),
  } as const;
  const inner = {
    'kb-glass-cut-panel': poly('0 0', `calc(100% - ${ci}) 0`, `100% ${ci}`, '100% 100%', '0 100%'),
    'kb-glass-cut-dialog': poly('0 0', `calc(100% - ${ci}) 0`, `100% ${ci}`, '100% 100%', `${ci} 100%`, `0 calc(100% - ${ci})`),
    'kb-glass-cut-button': poly('0 0', '100% 0', `100% calc(100% - ${ci})`, `calc(100% - ${ci}) 100%`, '0 100%'),
  } as const;

  for (const cls of Object.keys(outer) as (keyof typeof outer)[]) {
    it(`.${cls} cuts only its own corners`, () => {
      expect(decl(`.${cls}`, 'clip-path')).toBe(outer[cls]);
    });
    it(`.${cls} draws its border on the cut: an inner element one border in, cut by the same polygon`, () => {
      expect(decl(`.${cls}::after`, 'clip-path')).toBe(inner[cls]);
      expect(decl(`.${cls}::after`, 'inset')).toBe('var(--kb-border)');
    });
  }

  it('a cut is the third chamfer step unless the component sets another, and the inner cut allows for the border', () => {
    expect(squash(css)).toContain(':where(.kb-glass-cut-panel, .kb-glass-cut-dialog, .kb-glass-cut-button) { --kb-cut: var(--kb-glass-chamfer-3);');
    expect(decl('.kb-glass-cut-panel', '--kb-cut-in')).toBe('calc(var(--kb-cut) - var(--kb-border) * 0.5858)');
  });

  /*
   * The overlay and the screens load their stylesheets on first use (web/src/App.tsx), so base.css may come after a piece's own: a
   * piece's size, edge color or ground (the dialog's ::after, shell.css) then lost to the default by order alone, and the React
   * picker drew the 82% panel where its ground is solid. The defaults sit at no specificity, so any piece's rule outranks them.
   */
  it('the size and colors a piece sets are set by base.css only at no specificity', () => {
    const owned = /^(?:--kb-cut|--kb-border|background(?:-color)?)\s*:/u;
    const loud = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      /* A bare cut class (or its ::after) is one class, a piece's own rule's weight, so order alone decides between them; a state (the
         cut button's hover) outranks a piece's rule in any order. */
      .filter((m) => m[1]!.split(',').map(squash).every((sel) => /^\.kb-glass-cut-(?:panel|dialog|button)(?:::after)?$/u.test(sel)))
      /* Forced colors' system colors are meant to outrank every piece, and say so with !important. */
      .flatMap((m) => m[2]!.split(';').map(squash).filter((d) => owned.test(d) && !d.includes('!important')).map((d) => `${squash(m[1]!)} { ${d} }`));
    expect(loud).toEqual([]);
  });

  it('the old ad hoc shapes are gone', () => {
    expect(css).not.toMatch(/kb-glass-chamfer\b(?!-)/);
    /* A tab's own shape is tabs.css's: base.css names the tab only to blur under its face (the control pane's, where the light is drawn). */
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!/\.kb-glass-tab\b/.test(m[1]!)) continue;
      expect(m[2]!.split(';').map((d) => d.split(':')[0]!.trim()).filter(Boolean).filter((p) => !/backdrop-filter$/.test(p))).toEqual([]);
    }
  });
});

describe('the HUD tab', () => {
  it('is the plan\'s polygon, its four points set by the aura block\'s position', () => {
    expect(decl('.kb-glass-hud-tab', 'clip-path')).toBe(
      'polygon(0 var(--tab-h), max(0px, var(--tab-a)) var(--tab-h), var(--tab-b) 0, var(--tab-c) 0, min(100%, var(--tab-d)) var(--tab-h), 100% var(--tab-h), 100% 100%, 0 100%)',
    );
  });

  it('has no seam of its own any more: the one Seam draws it (Seam.tsx)', () => {
    expect(css).not.toMatch(/\.kb-glass-seam-glow|\.kb-glass-seam-core/);
  });
});

describe('the smoke\'s layers', () => {
  const layer = '.kb-smoke-layer';
  it('are masked elements the size the component sets, held at the window\'s corner and moved by its offset', () => {
    expect(decl(layer, 'position')).toBe('absolute');
    expect(decl(layer, 'translate')).toBe('var(--kb-field-x, 0px) var(--kb-field-y, 0px)');
    expect(decl(layer, 'mask-image')).toBe('var(--kb-field-mask)');
    expect(decl(layer, '-webkit-mask-image')).toBe('var(--kb-field-mask)');
    expect(decl(layer, 'mask-size')).toBe('100% 100%');
  });
  it('take their color from the ink and alpha the component hands over, mixed in the stylesheet, so the engine writes no color', () => {
    expect(decl(layer, 'background-color')).toBe('color-mix(in srgb, var(--kb-field-ink, transparent) calc(var(--kb-field-alpha, 0) * 100%), transparent)');
  });
  it('cross-fade their color over the motion feel\'s screen duration, 400ms and ease-in-out until the feel defines them', () => {
    expect(decl(layer, 'transition')).toBe('background-color var(--kb-motion-screen, 400ms) var(--kb-motion-ease, ease-in-out)');
  });
  it('stand still, on no compositor layer of their own: no animation, no will-change, no drift keyframes', () => {
    expect(decl(layer, 'animation')).toBeUndefined();
    expect(decl(layer, 'will-change')).toBeUndefined();
    expect(css).not.toMatch(/@keyframes kb-field-drift/);
  });
  it('stop fading under the device\'s reduced motion unless the player chose full, and under the player\'s Off', () => {
    const off = 'transition: none;';
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*:root:not\(\[data-kb-motion='full'\]\) \.kb-smoke-layer \{ transition: none; \}/);
    expect(rule(`:root[data-kb-motion='reduce'] ${layer}`)).toBe(off);
  });
});

describe('the haze\'s loop', () => {
  it('is laid over the whole smoke and fades in over the still masks', () => {
    expect(decl('.kb-smoke-motion', 'position')).toBe('absolute');
    expect(decl('.kb-smoke-motion', 'inset')).toBe('0');
    expect(decl('.kb-smoke-motion', 'animation')).toBe('kb-motion-in var(--kb-motion-screen, 400ms) var(--kb-motion-ease, ease-in-out) both');
    /* A canvas held (a modal's page, a full hold's every one) is hidden and draws nothing; its fade starts again when the mark goes. */
    expect(rule(".kb-smoke-motion[data-kb-held]")).toBe('visibility: hidden; animation: none; opacity: 0;');
    expect(css).toMatch(/@keyframes kb-motion-in \{\s*from \{ opacity: 0; \}\s*to \{ opacity: 1; \}/);
  });
});

describe('the skew', () => {
  it('skews buttons, tabs and plates by the skew token, and tags by the tag token', () => {
    expect(decl('.kb-glass-skew', 'transform')).toBe('skewX(var(--kb-glass-skew))');
    expect(decl('.kb-glass-skew-tag', 'transform')).toBe('skewX(var(--kb-glass-skew-tag))');
  });

  it('sets the text inside upright by the opposite skew on an inner element', () => {
    expect(decl('.kb-glass-skew > .kb-glass-upright', 'transform')).toBe('skewX(calc(var(--kb-glass-skew) * -1))');
    expect(decl('.kb-glass-skew-tag > .kb-glass-upright', 'transform')).toBe('skewX(calc(var(--kb-glass-skew-tag) * -1))');
  });
});
