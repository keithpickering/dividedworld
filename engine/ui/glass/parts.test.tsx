/**
 * The glass's shared parts: the page head (a title, an optional eyebrow, lead, actions and count)
 * and the skewed button with its row. A screen draws these and not its own copy.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { RouterProvider } from '../router.tsx';
import { Routes, type Route } from '../routes.tsx';
import { contrastRatio, luminance } from '../../../tools/check-glass-contrast.mjs';
import { renderInWorld } from '../test-world.tsx';
import { BORDER_RULES, FIELD_RULES, notTextFields, PRIMARY_RULES, borderContrast, fieldSelectors, resolveColor, ruleOf, tokenDefaults } from './border-contrast.ts';
import { ButtonRow, GlassButton } from './Button.tsx';
import { PageHead } from './PageHead.tsx';
import { light } from './light.ts';
import { FormFoot } from './FormFoot.tsx';

const here = path.dirname(fileURLToPath(import.meta.url));
const sheet = (name: string) => fs.readFileSync(path.join(here, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the rules whose selector list contains exactly `selector`, whitespace squashed. */
function declsOf(css: string, selector: string): Record<string, string> {
  const squash = (x: string) => x.replace(/\s+/g, ' ').trim();
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!m[1]!.split(/,(?![^(]*\))/).map(squash).includes(selector)) continue;
    for (const d of m[2]!.split(';')) {
      const i = d.indexOf(':');
      if (i > 0) out[d.slice(0, i).trim()] = squash(d.slice(i + 1));
    }
  }
  return out;
}

/**
 * The `@media (forced-colors: active)` blocks of a sheet (each with its braces balanced, so a media query nested in one stays in it), and the sheet with them taken out.
 * A test names the rules it reads in the blocks' text, so the number of blocks the sheet has, and where a rule sits among them, is not a thing a test counts.
 */
function forcedColors(css: string): { readonly blocks: readonly string[]; readonly rest: string } {
  const head = '@media (forced-colors: active)';
  const blocks: string[] = [];
  let rest = '';
  let from = 0;
  for (;;) {
    const at = css.indexOf(head, from);
    if (at < 0) return { blocks, rest: rest + css.slice(from) };
    rest += css.slice(from, at);
    const open = css.indexOf('{', at);
    let depth = 0;
    let i = open;
    for (; i < css.length; i += 1) {
      if (css[i] === '{') depth += 1;
      else if (css[i] === '}' && (depth -= 1) === 0) break;
    }
    blocks.push(css.slice(open + 1, i));
    from = i + 1;
  }
}

/** The selectors of every rule that declares `prop` with the value `value`, one per selector of its list. */
function selectorsSetting(css: string, prop: string, value: string): string[] {
  const out: string[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const has = m[2]!.split(';').some((d) => { const i = d.indexOf(':'); return i > 0 && d.slice(0, i).trim() === prop && d.slice(i + 1).replace(/\s+/g, ' ').trim() === value; });
    if (has) out.push(...m[1]!.split(/,(?![^(]*\))/).map((x) => x.replace(/\s+/g, ' ').trim()));
  }
  return out;
}

describe('PageHead', () => {
  test('is one h1, and the lead is a p after it', () => {
    const { container } = renderInWorld(<PageHead title="Rankings" lead="Who is up." eyebrow="Week 3" count="(2 of 3)" actions={<GlassButton>Go</GlassButton>} />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const h1 = container.querySelector('h1')!;
    expect(h1).toHaveTextContent('Rankings');
    expect(h1.closest('[data-kb-calm-region]')).toBeNull();
    expect(h1).toHaveClass('kb-glass-display');
    const lead = container.querySelector('p.kb-page-head-lead')!;
    expect(lead).toHaveAttribute('data-kb-calm-region');
    expect(lead).toHaveTextContent('Who is up.');
    expect(h1.compareDocumentPosition(lead) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Go' })).toBeInTheDocument();
  });

  test('keeps the oversized display title, and a lead goes under it rather than shrink it', () => {
    const css = sheet('parts.css');
    expect(declsOf(css, '.kb-page-head-title')['font']).toBe('var(--kb-glass-type-display)');
    expect(css).not.toContain('.kb-page-head[data-kb-size');
    expect(declsOf(css, ":where(:root[data-kb-layout='phone']) .kb-page-head-title")['font-size']).toBe('min(var(--kb-glass-type-display-size), 17vw)');
    expect(declsOf(css, ".kb-page-head-title")['flex']).toBe('0 0 auto');
    const { container } = renderInWorld(<PageHead title="Your characters" />);
    expect(container.querySelector('.kb-page-head')).not.toHaveAttribute('data-kb-size');
  });

  test('the row gap is the title gap, and the eyebrow is a calm region too', () => {
    const css = sheet('parts.css');
    expect(declsOf(css, '.kb-page-head')['row-gap']).toBe('var(--kb-glass-measure-title-gap)');
    const { container } = renderInWorld(<PageHead title="Log" eyebrow="Week 3" />);
    /* The eyebrow stands in the fact strip, on a bar pane, so it needs no calm of its own. */
    expect(container.querySelector('p.kb-page-head-eyebrow')?.closest('[data-kb-pane="bar"]')).not.toBeNull();
    expect(declsOf(css, '.kb-page-head')['margin-bottom']).toBe('var(--kb-glass-space-xl)');
  });

  test('can be told to set its lead under the title at any width, as the character forms\' boards draw it', () => {
    const css = sheet('parts.css');
    expect(declsOf(css, ".kb-page-head[data-kb-lead='under'] .kb-page-head-lead")['flex-basis']).toBe('100%');
    const { container } = renderInWorld(<PageHead title="New character" lead="Out of character." leadUnder />);
    expect(container.querySelector('.kb-page-head')).toHaveAttribute('data-kb-lead', 'under');
    const beside = renderInWorld(<PageHead title="Rankings" lead="Who is up." />);
    expect(beside.container.querySelector('.kb-page-head')).not.toHaveAttribute('data-kb-lead');
  });

  test('the count stands in the fact strip under the title and is never broken', () => {
    const css = sheet('parts.css');
    expect(declsOf(css, '.kb-page-head-count')['white-space']).toBe('nowrap');
    const { container } = renderInWorld(<PageHead title="Your characters" count="(3 of 6)" />);
    /* Still the heading's own, read with it. */
    expect(screen.getByRole('heading', { level: 1, name: 'Your characters (3 of 6)' })).toBe(container.querySelector('h1'));
  });

  test("the title's words say how far their ram comes: the head's bleed to the window's edge and the lean's reach over their face box", () => {
    expect(declsOf(sheet('parts.css'), '.kb-page-head-title-text')['--kb-move-reach']).toBe('calc(var(--kb-head-bleed) + 0.3em)');
  });

  test('leaves out what it is not given', () => {
    const { container } = renderInWorld(<PageHead title="Log" />);
    expect(container.querySelector('p')).toBeNull();
    expect(container.querySelector('.kb-button-row')).toBeNull();
  });

  test('lays the lead under a title it would be narrower than 18em beside', () => {
    const css = sheet('parts.css');
    expect(css).toMatch(/\.kb-page-head-lead\s*\{[^}]*flex:\s*1 1 18em/);
    expect(css).toMatch(/\.kb-page-head-title\s*\{[^}]*flex:\s*0 0 auto[^}]*max-width:\s*100%/);
  });
});

describe('the title lockup (the glass language design, section 3; the glass look plan, Task 8)', () => {
  const CSS = sheet('parts.css');
  /* The sheet without its media blocks, whose rules would merge into those a test names. */
  const { blocks: FORCED_BLOCKS, rest } = forcedColors(CSS);
  const PLAIN = rest.replace(/@media [^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');

  test('the title is the display role in the high text color, with no halo', () => {
    const title = declsOf(CSS, '.kb-page-head-title');
    expect(title['text-shadow']).toBeUndefined();
    expect(title['color']).toBe('var(--kb-glass-text-hi)');
    expect(title['font']).toBe('var(--kb-glass-type-display)');
  });

  test('the title stands on a slab pane, and the slab is the heading\'s only neighbor in it', () => {
    const { container } = renderInWorld(<PageHead title="Your characters" eyebrow="Out of character" count="(3 of 6)" />);
    const slab = container.querySelector('.kb-page-head-slab')!;
    expect(slab).toHaveAttribute('data-kb-pane', 'slab');
    expect(slab).toHaveAttribute('data-kb-cut', 'none');
    expect(slab.querySelector('h1')).toBe(container.querySelector('h1'));
    /* A face, an edge and the title: nothing else is drawn on the slab, so no cyan bar closes it. */
    expect(Array.from(slab.children).map((c) => c.tagName + '.' + c.className)).toEqual(['SPAN.kb-glass-pane-face', 'SPAN.kb-glass-pane-edge', expect.stringMatching(/^H1\./)]);
  });

  test('a bare head draws its title in the display role with no slab: no pane, face, edge or spill behind it', () => {
    const { container } = renderInWorld(<PageHead bare inset title="Error" lead="Something went wrong." />);
    const h1 = container.querySelector('h1')!;
    expect(h1).toHaveClass('kb-page-head-title', 'kb-glass-display');
    expect(container.querySelector('.kb-page-head-slab')).toBeNull();
    expect(container.querySelector('[data-kb-pane="slab"]')).toBeNull();
    expect(container.querySelector('.kb-glass-pane-face, .kb-glass-pane-edge')).toBeNull();
    expect(h1.parentElement).toHaveClass('kb-page-head-bare');
  });

  test('the title\'s words stand in a block that holds their face box, which the heading (a flow root) gives back, so the sheared words are never wider than their box', () => {
    const { container } = renderInWorld(<PageHead title="Your characters" count="(3 of 6)" />);
    const h1 = container.querySelector('h1')!;
    /* The words are the span's own text, not the heading's: the layout check reads the span as the text block. */
    expect(Array.from(h1.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE && /\S/.test(n.textContent ?? ''))).toEqual([]);
    expect(h1.querySelector(':scope > .kb-page-head-title-text')).toHaveTextContent('Your characters');
    expect(declsOf(CSS, '.kb-page-head-title')['display']).toBe('flow-root');
    const words = declsOf(CSS, '.kb-page-head-title-text');
    expect(words['padding-block']).toBe('var(--kb-title-face-pad)');
    expect(words['margin-block']).toBe('calc(-1 * var(--kb-title-face-pad))');
    expect(parseFloat(words['--kb-title-face-pad']!)).toBeGreaterThan(0.2);
  });

  test('draws no slash: no pseudo-element on the lockup or in its lit gradient', () => {
    expect(CSS).not.toMatch(/\.kb-page-head[\w-]*[^{}]*::(?:before|after)/);
    expect(CSS).not.toMatch(/\.kb-page-head[\w-]*[^{}]*:(?:before|after)/);
    const lit = Object.entries(declsOf(CSS, '.kb-page-head-slab > .kb-glass-pane-face')).map(([k, v]) => `${k}:${v}`).join(' ');
    expect(lit).not.toMatch(/neon|cyan/);
  });

  test('the count and the eyebrow stand in the fact strip under the slab, and the heading\'s name still holds the count', () => {
    const { container } = renderInWorld(<PageHead title="Your characters" eyebrow="Out of character" count="(3 of 6)" />);
    const slab = container.querySelector('.kb-page-head-slab')!;
    const strip = container.querySelector('.kb-page-head-strip')!;
    expect(strip).toHaveAttribute('data-kb-pane', 'bar');
    expect(slab.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(strip).toContainElement(container.querySelector('.kb-page-head-eyebrow') as HTMLElement);
    expect(strip).toContainElement(container.querySelector('.kb-page-head-count') as HTMLElement);
    expect(slab.querySelector('.kb-page-head-count')).toBeNull();
    /* The heading is still found by its name with the count, as the boards find it. */
    expect(screen.getByRole('heading', { level: 1, name: 'Your characters (3 of 6)' })).toBe(container.querySelector('h1'));
    /* The count is read once: in the heading's name, not again in the strip. */
    expect(container.querySelector('.kb-page-head-count')).toHaveAttribute('aria-hidden', 'true');
    expect(strip).toHaveTextContent('Out of character');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Your characters$/);
  });

  test('a head with neither an eyebrow nor a count draws no strip, and a title alone is named by itself', () => {
    const { container } = renderInWorld(<PageHead title="Log" />);
    expect(container.querySelector('.kb-page-head-strip')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Log' })).toBeInTheDocument();
  });

  test('the strip is in the label role', () => {
    expect(declsOf(CSS, '.kb-page-head-strip')['font']).toBe('var(--kb-glass-type-label)');
  });

  test('the slab hangs from the menu bar with no gap: no margin or padding above it, and its edge is on its sides and its foot only', () => {
    const slab = declsOf(CSS, '.kb-page-head-slab');
    expect(slab['margin-block']).toBeUndefined();
    /* The slab holds the title's ink (e2e/glass-layout.spec.ts measures it against the slab at every layout) and no more: the room above and below the line is in its padding, not under the bar, and a small part of the em. */
    expect(slab['padding']).toMatch(/^var\(--kb-slab-room-top\) \S+ var\(--kb-slab-room-foot\) /);
    /* The room inside the slab is the reference board's (its .lockup padding-top 20px and .lockup h1 padding-bottom 10px; the owner's note of 2026-12-06 on the Register screenshot): 20px above the title's line, and
       below it the descenders' depth (0.087em: Anton's ink hangs that far past a line of 0.95) and 4px of air, the board's 3px or so under its own descenders, and never under the board's 10px; each to a whole pixel. */
    expect(slab['--kb-slab-room-top']).toBe('calc(var(--kb-glass-space-m) + var(--kb-glass-space-2xs))');
    expect(slab['--kb-slab-room-foot']).toBe('round(up, max(calc(var(--kb-glass-space-xs) + var(--kb-glass-space-3xs)), calc(0.087em + var(--kb-glass-space-2xs))), 1px)');
    /* The lockup is a whole number of pixels tall (the line is rounded to one, and so is the foot), so what stands under it is on the pixel grid. */
    expect(declsOf(CSS, '.kb-page-head-title')['line-height']).toBe('var(--kb-glass-leading-display-line)');
    /* The leaning is paint: the face and the edge lean, and the title; the slab's own box stays square, so no box a player reads leaves the window. */
    expect(slab['transform']).toBeUndefined();
    expect(declsOf(CSS, '.kb-page-head-slab > .kb-glass-pane-face')['transform']).toBe('skewX(var(--kb-glass-skew))');
    expect(declsOf(CSS, '.kb-page-head-slab > .kb-glass-pane-edge')['transform']).toBe('skewX(var(--kb-glass-skew))');
    expect(declsOf(CSS, '.kb-page-head-title')['transform']).toBe('skewX(var(--kb-glass-skew))');
    const head = declsOf(CSS, '.kb-page-head');
    expect(head['padding-top']).toBeUndefined();
    /* A page's own wrapper pads its top; the padding above a head that opens it goes (e2e/glass-layout.spec.ts holds every page's slab to the bar's foot). */
    expect(selectorsSetting(PLAIN, 'padding-top', '0').filter((x) => x.includes('.kb-page-head'))).toHaveLength(1);
    const edge = declsOf(CSS, ".kb-page-head-slab.kb-glass-pane[data-kb-cut='none'] > .kb-glass-pane-edge");
    expect(edge['background']).toContain('var(--kb-glass-edge-hi)');
    expect(edge['background']).not.toContain('edge-lo');
    /* A U: the left bar, the foot and the right bar, one pixel wide; no polygon point on the top edge between the bars. */
    expect(edge['clip-path']).toMatch(/^polygon\(0 0, 1px 0, 1px calc\(100% - 1px\), calc\(100% - 1px\) calc\(100% - 1px\), calc\(100% - 1px\) 0, 100% 0, 100% 100%, 0 100%\)$/);
  });

  test('the fill is the slab\'s thin one, top to foot, with the spill behind it', () => {
    const face = declsOf(CSS, '.kb-page-head-slab > .kb-glass-pane-face');
    expect(face['background']).toContain('var(--kb-glass-slab-top)');
    expect(face['background']).toContain('var(--kb-glass-slab-foot)');
    expect(declsOf(PLAIN, '.kb-page-head-slab')['background']).toContain('var(--kb-glass-slab-spill)');
  });

  test('under the high key and forced colors the spill is not drawn', () => {
    expect(declsOf(CSS, ":root[data-kb-contrast='high'] .kb-page-head-slab")['background']).toBe('none');
    expect(FORCED_BLOCKS.map((b) => declsOf(b, '.kb-page-head-slab')['background'])).toContain('none');
  });

  test('the slab stands on the light a pane does: it registers with the light, and the head adds no listener of its own', () => {
    const register = vi.spyOn(light, 'register').mockImplementation(() => () => undefined);
    const add = vi.spyOn(globalThis, 'addEventListener');
    const pointers = () => add.mock.calls.filter(([type]) => /pointer|mouse/.test(String(type))).length;
    try {
      /* The provider's own page-wide listeners (the ink's pointerdown) are the baseline: a mount with nothing in it; the head adds none beyond it. */
      renderInWorld(<span />).unmount();
      const baseline = pointers();
      add.mockClear();
      const { container } = renderInWorld(<PageHead title="Log" eyebrow="Day 3" />);
      const registered = register.mock.calls.map((c) => c[0]);
      expect(registered).toContain(container.querySelector('.kb-page-head-slab'));
      expect(registered).toContain(container.querySelector('.kb-page-head-strip'));
      expect(container.querySelector('.kb-page-head-slab')).toHaveAttribute('data-kb-pane', 'slab');
      expect(pointers()).toBe(baseline);
    } finally {
      register.mockRestore();
      add.mockRestore();
    }
  });

  /* The two rules that are the page's own head's (the flush with the bar, the bleed off the column's edge) read as selectors against a real tree. */
  describe('only a head at the top of the page\'s column is flush and bleeds', () => {
    /* The bleed is the gutter and the room a wide window leaves at the column's left, so the head reaches the window's edge (#1497). */
    const bleed = selectorsSetting(PLAIN, '--kb-head-bleed', 'calc(var(--kb-glass-measure-gutter) + var(--kb-head-reach))');
    const flush = selectorsSetting(PLAIN, 'padding-top', '0').filter((x) => x.includes('.kb-page-head'));
    const tree = (head: string, wrap: (inner: string) => string) => {
      const host = document.createElement('div');
      host.innerHTML = `<div class="kb-glass-screen">${wrap(head)}</div>`;
      return host;
    };
    const plain = '<div class="kb-page-head"></div>';
    const inset = '<div class="kb-page-head" data-kb-inset=""></div>';
    const hits = (host: HTMLElement, selectors: string[], target: string) => selectors.some((sel) => host.querySelector(target)?.matches(sel) === true);

    test('the head that is a page wrapper\'s first child, or the screen\'s own child, bleeds', () => {
      expect(bleed.length).toBeGreaterThan(0);
      expect(hits(tree(plain, (h) => `<div class="kb-roster">${h}</div>`), bleed, '.kb-page-head')).toBe(true);
      expect(hits(tree(plain, (h) => h), bleed, '.kb-page-head')).toBe(true);
    });

    test('the wrapper that opens with it loses its top padding, and a screen child that is the head does not need to', () => {
      expect(hits(tree(plain, (h) => `<div class="kb-roster">${h}</div>`), flush, '.kb-roster')).toBe(true);
    });

    test('a head in a panel, which asks for `inset`, neither bleeds nor takes the panel\'s padding', () => {
      const host = tree(inset, (h) => `<section class="kb-glass-pane kb-glass-unavailable-panel">${h}</section>`);
      expect(hits(host, bleed, '.kb-page-head')).toBe(false);
      /* The same wrapper with a head that does not ask for `inset` is the one the rule opens, so the assertion below can be true of something. */
      const open = tree(plain, (h) => `<section class="kb-roster kb-glass-unavailable-panel">${h}</section>`);
      expect(hits(open, flush, '.kb-roster')).toBe(true);
      expect(hits(tree(inset, (h) => `<section class="kb-roster kb-glass-unavailable-panel">${h}</section>`), flush, '.kb-roster')).toBe(false);
    });

    test('a head deeper in the page than its wrapper\'s first child, or after something else, is an ordinary one', () => {
      const deep = tree(plain, (h) => `<div class="kb-roster"><div class="kb-card">${h}</div></div>`);
      expect(hits(deep, bleed, '.kb-page-head')).toBe(false);
      expect(hits(deep, flush, '.kb-card')).toBe(false);
      expect(hits(deep, flush, '.kb-roster')).toBe(false);
      const after = tree(plain, (h) => `<div class="kb-roster"><p></p>${h}</div>`);
      expect(hits(after, bleed, '.kb-page-head')).toBe(false);
      expect(hits(after, flush, '.kb-roster')).toBe(false);
    });

    test('the page head renders `inset` as the mark the rules read, and an inset one is not the column\'s', () => {
      const { container } = renderInWorld(<PageHead title="Nothing" inset />);
      expect(container.querySelector('.kb-page-head')).toHaveAttribute('data-kb-inset');
      const plainOne = renderInWorld(<PageHead title="Log" />).container;
      expect(plainOne.querySelector('.kb-page-head')).not.toHaveAttribute('data-kb-inset');
    });
  });

  test('on the phone the slab spans the width and the strip wraps', () => {
    const slab = declsOf(CSS, ":where(:root[data-kb-layout='phone']) .kb-page-head-slab");
    expect(slab['margin-right']).toBeDefined();
    expect(declsOf(CSS, '.kb-page-head-strip')['flex-wrap']).toBe('wrap');
  });
});

describe('PageHead tabs', () => {
  test('a screen with no tabs passes false and gets no empty tabs wrapper (it could add a row gap on the phone)', () => {
    const { container } = renderInWorld(<PageHead title="Log" tabs={false} />);
    expect(container.querySelector('.kb-page-head-tabs')).toBeNull();
  });

  test('tabs that are given are drawn in their wrapper', () => {
    const { container } = renderInWorld(<PageHead title="Log" tabs={<nav aria-label="Characters" />} />);
    expect(container.querySelector('.kb-page-head-tabs nav')).not.toBeNull();
  });
});

describe('every tab strip of GlassButtons', () => {
  /*
   * An unselected tab is `secondary` everywhere: `quiet` fails contrast on the bare smoke. A tab strip is a
   * `kind={x ? 'primary' : '<other>'}`, so any other word in the else place is a refusal.
   */
  test('draws its unselected tabs as secondary', () => {
    const root = path.join(here, '..');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else if (/\.tsx$/u.test(e.name) && !/\.(test|stories|board\.stories)\.tsx$/u.test(e.name)) files.push(full);
      }
    };
    walk(root);
    const wrong: string[] = [];
    for (const f of files) {
      for (const m of fs.readFileSync(f, 'utf8').matchAll(/kind=\{[^{}]*\?\s*'primary'\s*:\s*'(\w+)'\s*\}/gu)) {
        if (m[1] !== 'secondary') wrong.push(`${path.relative(root, f)}: unselected tab is '${m[1]}'`);
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe('GlassButton', () => {
  test('is a button, or a link with `to`', () => {
    renderInWorld(<><GlassButton>Save</GlassButton><GlassButton to="/log">Open</GlassButton></>);
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('type', 'button');
    expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/log');
  });

  test('says its kind and size, and holds the label in the upright span', () => {
    renderInWorld(<><GlassButton kind="primary" size="s">Do it</GlassButton><GlassButton>Plain</GlassButton></>);
    const b = screen.getByRole('button', { name: 'Do it' });
    expect(b).toHaveAttribute('data-kb-kind', 'primary');
    expect(b).toHaveAttribute('data-kb-size', 's');
    expect(b).toHaveClass('kb-glass-skew');
    expect(b.querySelector('.kb-glass-upright')).toHaveTextContent('Do it');
    const plain = screen.getByRole('button', { name: 'Plain' });
    expect(plain).toHaveAttribute('data-kb-kind', 'secondary');
    expect(plain).toHaveAttribute('data-kb-size', 'm');
  });

  test('says its tone, on a button, a link and a disabled link, and says none where it has none', () => {
    renderInWorld(<>
      <GlassButton kind="primary" tone="salty">Spend</GlassButton>
      <GlassButton kind="primary" tone="ready" to="/log">Claim</GlassButton>
      <GlassButton kind="primary" tone="ready" to="/log" disabled>Later</GlassButton>
      <GlassButton kind="primary">Plain</GlassButton>
      <GlassButton to="/log">Plain link</GlassButton>
    </>);
    expect(screen.getByRole('button', { name: 'Spend' })).toHaveAttribute('data-kb-tone', 'salty');
    expect(screen.getByRole('link', { name: 'Claim' })).toHaveAttribute('data-kb-tone', 'ready');
    expect(screen.getByText('Later').closest('a')).toHaveAttribute('data-kb-tone', 'ready');
    expect(screen.getByRole('button', { name: 'Plain' })).not.toHaveAttribute('data-kb-tone');
    expect(screen.getByRole('link', { name: 'Plain link' })).not.toHaveAttribute('data-kb-tone');
  });

  test('passes button props through', () => {
    renderInWorld(<GlassButton disabled>Wait</GlassButton>);
    expect(screen.getByRole('button', { name: 'Wait' })).toBeDisabled();
  });

  test('takes its measure from the control tokens, the phone layout through a rule the root cannot outrank', () => {
    const css = sheet('parts.css');
    expect(css).toMatch(/--kb-glass-control-m-height/);
    expect(css).toMatch(/:where\(:root\[data-kb-layout='phone'\]\)\s*\.kb-glass-button/);
    const tokens = sheet('tokens.css');
    for (const s of ['m', 's']) for (const p of ['height', 'pad', 'size']) {
      expect(tokens).toContain(`--kb-glass-control-${s}-${p}:`);
      /* A role's size swaps by itself on the phone layout, so the control keeps no phone size of its own. */
      if (p !== 'size') expect(tokens).toContain(`--kb-glass-control-${s}-${p}-phone:`);
    }
    expect(tokens).toContain('--kb-glass-control-spacing:');
  });
});

describe('ButtonRow', () => {
  test('wraps its controls between them; a label wraps inside its own control, never across two', () => {
    const { container } = renderInWorld(<ButtonRow align="end"><GlassButton>A</GlassButton><GlassButton>B</GlassButton></ButtonRow>);
    const row = container.querySelector('.kb-button-row')!;
    expect(row).toHaveAttribute('data-kb-align', 'end');
    expect(row.querySelectorAll('.kb-glass-button')).toHaveLength(2);
    const css = sheet('parts.css');
    expect(css).toMatch(/\.kb-button-row\s*\{[^}]*flex-wrap:\s*wrap[^}]*align-items:\s*stretch/);
    /* A label may wrap inside its own control (never held on one line), within the line it stands on. */
    expect(css).not.toMatch(/\.kb-glass-button\s*\{[^}]*white-space:\s*nowrap/);
    expect(css).toMatch(/\.kb-glass-button\s*\{[^}]*max-width:\s*100%/);
  });
});

/* ---- the border a button stands on the control pane with ---- */

/**
 * The worst pixel a resting control's face can stand on: the brightest the `control` pane draws over any surface, blurred or, where the
 * browser cannot blur, solid (e2e/glass-ceilings.json's `panes.control`).
 */
function controlWorst(): number {
  const all = JSON.parse(fs.readFileSync(path.join(here, '..', '..', '..', 'e2e', 'glass-ceilings.json'), 'utf8')) as Record<string, { surfaces: Record<string, { panes?: Record<string, { worst: number; solidWorst: number }> }> }>;
  return Math.max(...Object.values(all).flatMap((i) => Object.values(i.surfaces).flatMap((x) => [x.panes?.['control']?.worst ?? 0, x.panes?.['control']?.solidWorst ?? 0])));
}

/*
 * The owner's answer of 2026-12-12 (the flat controls design, section 7), which reverses the one of 2026-12-05: the resting hairline is held to 3:1. A primary's ink on
 * its fill is held to 4.5:1 by tools/check-glass-contrast.mjs through the ink tokens' `on` lists.
 */
describe('a resting control\'s hairline on the control pane', () => {
  test('reads the control pane the surfaces allow', () => {
    /* A sanity floor, that the ceilings file was read and holds a real pane. */
    expect(controlWorst()).toBeGreaterThan(0.01);
    expect(luminance('#ffffff')).toBe(1);
  });
  test('holds the resting button\'s and the tab\'s rules, and the header says the answer of 2026-12-05 is reversed', () => {
    expect(BORDER_RULES.map(([name]) => name)).toEqual(['button', 'tab']);
    const header = fs.readFileSync(path.join(here, 'border-contrast.ts'), 'utf8').split('*/')[0]!;
    expect(header).toContain('2026-12-05');
    expect(header).toContain('reverses');
    expect(fs.readFileSync(path.join(here, 'border-contrast.ts'), 'utf8')).not.toContain('LABEL_RULES =');
  });
  /* With the tokens' plain defaults; web/src/contrast.test.ts holds each instance's keys to the same. */
  for (const [name, sel] of BORDER_RULES) {
    const css = () => sheet(name === 'tab' ? 'tabs.css' : 'parts.css');
    test(`the ${name} hairline reaches 3:1 with the tokens' defaults`, () => {
      expect(borderContrast(css(), sel, tokenDefaults(sheet('tokens.css')), controlWorst())).toBeGreaterThanOrEqual(3);
    });
    test(`the ${name} check fails on a hairline no brighter than the pane (the poison)`, () => {
      const dull = { ...tokenDefaults(sheet('tokens.css')), '--kb-glass-text': '#202020' };
      expect(borderContrast(css(), sel, dull, controlWorst())).toBeLessThan(3);
    });
  }
});

/**
 * The worst pixel a text field's edge can stand on: the brightest the `pane` or `control` pane draws over any surface, blurred or solid (a field
 * stands in a pane or on the air of one). The primary's border is read at the same pixel, the worse of it and the control pane's.
 */
function fieldWorst(): number {
  const all = JSON.parse(fs.readFileSync(path.join(here, '..', '..', '..', 'e2e', 'glass-ceilings.json'), 'utf8')) as Record<string, { surfaces: Record<string, { panes?: Record<string, { worst: number; solidWorst: number }> }> }>;
  return Math.max(...Object.values(all).flatMap((i) => Object.values(i.surfaces).flatMap((x) => ['pane', 'control'].flatMap((k) => [x.panes?.[k]?.worst ?? 0, x.panes?.[k]?.solidWorst ?? 0]))));
}

/*
 * The primary's border in each tone and every text field's edge (the glass screens plan, Task 11): each is held to 3:1 on the worst pixel it stands on, with the tokens'
 * defaults here and in each instance's keys in web/src/contrast.test.ts. Each check has its poison: the same rule read with its color made no brighter than the pane.
 */
describe('the primary\'s border in each tone, and the text fields\' edges', () => {
  const root = path.join(here, '..', '..', '..');
  const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const vars = () => tokenDefaults(sheet('tokens.css'));
  /** Every color a field's edge or a primary's border is drawn in, made no brighter than the pane. */
  const dull = () => ({ ...vars(), ...Object.fromEntries(['neon', 'ready', 'salty', 'over', 'loss', 'salty-text', 'neon-text', 'edge-hi'].map((n) => [`--kb-glass-${n}`, '#202020'])) });

  test('reads a pixel a field can stand on', () => expect(fieldWorst()).toBeGreaterThan(0.01));

  for (const [tone, sel] of PRIMARY_RULES) {
    test(`the ${tone} primary's border reaches 3:1 with the tokens' defaults`, () => {
      expect(borderContrast(sheet('parts.css'), sel, vars(), fieldWorst())).toBeGreaterThanOrEqual(3);
    });
    test(`the ${tone} primary's check fails on a border no brighter than the pane (the poison)`, () => {
      expect(borderContrast(sheet('parts.css'), sel, dull(), fieldWorst())).toBeLessThan(3);
    });
  }

  for (const [file, selector] of FIELD_RULES) {
    test(`${selector} (${path.basename(file)}) reaches 3:1 with the tokens' defaults`, () => {
      expect(borderContrast(read(file), ruleOf(selector), vars(), fieldWorst())).toBeGreaterThanOrEqual(3);
    });
    test(`${selector}'s check fails on an edge no brighter than the pane (the poison)`, () => {
      expect(borderContrast(read(file), ruleOf(selector), dull(), fieldWorst())).toBeLessThan(3);
    });
  }

  test('every text field the engine\'s glass sheets draw is named: held, or no text field', () => {
    const known = new Set<string>(FIELD_RULES.map(([f, sel]) => `${f} ${sel}`));
    const walk = (dir: string): string[] => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name.endsWith('.css') ? [`${dir}/${e.name}`] : []));
    const unknown = walk('engine/ui').flatMap((f) => fieldSelectors(fs.readFileSync(path.join(root, f), 'utf8')).filter((sel) => !known.has(`${f} ${sel}`) && !(sel in notTextFields())).map((sel) => `${f}: ${sel}`));
    expect(unknown).toEqual([]);
  });

  test('every named field is a rule that is still there, and no name is listed twice', () => {
    const all = FIELD_RULES;
    for (const [file, selector] of all) expect(fieldSelectors(fs.readFileSync(path.join(root, file), 'utf8')), `${file} ${selector}`).toContain(selector);
    expect(new Set(all.map(([f, sel]) => `${f} ${sel}`)).size).toBe(all.length);
  });
});

/* ---- the controls' looks and the lit state (the glass language design, section 8) ---- */

describe('a control at rest and lit', () => {
  /* The forced-colors blocks are read on their own below (whatever their number), so they do not merge into the rules the other tests name. */
  const { blocks: FORCED, rest: css } = forcedColors(sheet('parts.css'));
  const kind = (k: string) => declsOf(css, `.kb-glass-button[data-kb-kind='${k}']`);

  test('no kind has a glow at rest, and the primary is one flat block of the neon with its ink', () => {
    for (const k of ['primary', 'secondary', 'quiet']) {
      const d = kind(k);
      expect(d['box-shadow'] ?? 'none', `${k} box-shadow`).toBe('none');
    }
    const p = kind('primary');
    expect(Object.keys(p)).toEqual(['--kb-control-border', 'border-color', 'background', '-webkit-backdrop-filter', 'backdrop-filter', '--kb-stand-in', 'color']);
    expect(p['--kb-control-border']).toBe('var(--kb-glass-line-frame)');
    expect(p['border-color']).toBe('var(--kb-glass-neon)');
    expect(p['background']).toBe('var(--kb-glass-neon)');
    expect(p['-webkit-backdrop-filter']).toBe('none');
    expect(p['backdrop-filter']).toBe('none');
    expect(p['color']).toBe('var(--kb-glass-ink-neon)');
    expect(kind('secondary')['color']).toBe('var(--kb-glass-text)');
  });

  test('the primary\'s face is drawn after the resting faces, and the lit and disabled rules after it', () => {
    const at = (needle: string) => {
      const i = css.indexOf(needle);
      expect(i, needle).toBeGreaterThan(-1);
      return i;
    };
    const primary = at(".kb-glass-button[data-kb-kind='primary'] {");
    expect(at(".kb-glass-button:where(:not([data-kb-kind='quiet'])) {")).toBeLessThan(primary);
    expect(at(".kb-glass-button[data-kb-over]:where(:not([data-kb-kind='quiet'])),")).toBeLessThan(primary);
    expect(at('.kb-glass-button:disabled,')).toBeGreaterThan(primary);
    expect(at(':is(:focus-visible, :active)::before,')).toBeGreaterThan(primary);
    expect(declsOf(css, '.kb-glass-button:where(:not(:disabled, [aria-disabled=\'true\'], [data-kb-waiting])):is(:focus-visible, :active)::before')['inset']).toBe('calc(var(--kb-control-border, 1px) * -1)');
  });

  test('every kind but quiet takes the control pane\'s face, filter and edge', () => {
    const face = declsOf(css, ".kb-glass-button:where(:not([data-kb-kind='quiet']))");
    const text = Object.values(face).join(' ');
    expect(text).toContain('--kb-glass-control-uses-fill');
    expect(text).toContain('--kb-glass-control-edge');
    /* The blur under the face is drawn in base.css, where the light is (tools/check-ui-tokens.mjs, LIGHT): the face's selector there carries it. */
    const blur = Object.values(declsOf(sheet('base.css'), ".kb-glass-button:where(:not([data-kb-kind='quiet']))")).join(' ');
    expect(blur).toContain('--kb-glass-control-blur');
    expect(blur).toContain('--kb-glass-control-saturate');
    expect(blur).toContain('--kb-glass-control-dim');
    expect(text).not.toMatch(/blur\(/);
    expect(kind('quiet')['background']).toBeUndefined();
    expect(kind('quiet')['backdrop-filter']).toBeUndefined();
  });

  test('a control over art or a post keeps the opaque face', () => {
    const over = declsOf(css, ".kb-glass-button[data-kb-over]:where(:not([data-kb-kind='quiet']))");
    expect(over['background']).toContain('--kb-glass-pane-solid');
    expect(over['backdrop-filter']).toBe('none');
    /* The same face where the browser cannot blur, and under the high key. */
    expect(declsOf(css, ":where(:root[data-kb-pane-solid]) .kb-glass-button:where(:not([data-kb-kind='quiet']))")['background']).toContain('--kb-glass-pane-solid');
    expect(declsOf(css, ":where(:root[data-kb-contrast='high']) .kb-glass-button:where(:not([data-kb-kind='quiet']))")['background']).toContain('--kb-glass-pane-solid');
  });

  /* A disabled control and one that shows its wait are never lit by these rules. A wait not yet shown changes nothing, so a quick answer does not blink the light. */
  const OFF = ":not(:disabled, [aria-disabled='true'], [data-kb-waiting]";
  const BUTTON = `.kb-glass-button:where(${OFF}))`;
  const NOT_PRIMARY = `.kb-glass-button:where(${OFF}, [data-kb-kind='primary']))`;
  const PRIMARY = `.kb-glass-button[data-kb-kind='primary']:where(${OFF}))`;
  const TONED = ":is([data-kb-tone='ready'], [data-kb-tone='salty'])";
  const K = ':is(:focus-visible, :active)';
  const HOST = `.kb-glass-lit-host${K} .kb-glass-lit`;
  const CHOICE = '.kb-glass-choice input:focus-visible + .kb-glass-lit';
  const CHOICE_LABEL = '.kb-glass-lit:has(> input:focus-visible)';
  /* Every list the lit state is written for, as it stands: the keys and the press light on every device; the pointer lights only on a device that hovers (the same rules again, inside `@media (hover: hover)`). */
  const NP_KEYS = [`${NOT_PRIMARY}${K}`, `.kb-glass-lit${K}`, HOST, CHOICE_LABEL, CHOICE];
  const NP_HOVER = [`${NOT_PRIMARY}:is(:hover)`, '.kb-glass-lit:is(:hover)'];
  const PR_KEYS = [`${PRIMARY}${K}`];
  const PR_HOVER = [`${PRIMARY}:is(:hover)`];
  const SHEEN_KEYS = [`${BUTTON}${K}`, `.kb-glass-lit${K}`, HOST, CHOICE_LABEL, CHOICE];
  const SHEEN_HOVER = [`${BUTTON}:is(:hover)`, '.kb-glass-lit:is(:hover)'];
  const NP_PRESS = [`${NOT_PRIMARY}:active`, '.kb-glass-lit:active', '.kb-glass-lit-host:active .kb-glass-lit'];
  const PR_PRESS = [`${PRIMARY}:active`];
  const TNP_KEYS = [`.kb-glass-button${TONED}:where(${OFF}, [data-kb-kind='primary']))${K}`, `.kb-glass-lit${TONED}${K}`, `${HOST}${TONED}`];
  const TNP_HOVER = [`.kb-glass-button${TONED}:where(${OFF}, [data-kb-kind='primary']))${':is(:hover)'}`, `.kb-glass-lit${TONED}:is(:hover)`];
  const TPR_KEYS = [`.kb-glass-button[data-kb-kind='primary']${TONED}:where(${OFF}))${K}`];
  const TPR_HOVER = [`.kb-glass-button[data-kb-kind='primary']${TONED}:where(${OFF}))${':is(:hover)'}`];
  const TNP_PRESS = [`.kb-glass-button${TONED}:where(${OFF}, [data-kb-kind='primary'])):active`, `.kb-glass-lit${TONED}:active`, `.kb-glass-lit-host:active .kb-glass-lit${TONED}`];
  const TPR_PRESS = [`.kb-glass-button[data-kb-kind='primary']${TONED}:where(${OFF})):active`];
  const mix = (color: string, step: string, into: string) => `color-mix(in srgb, var(${color}) var(--kb-glass-strength-${step}), var(${into}))`;

  test('a lit control that is not a primary is the neon line and a soft tint, with the neon words: no gradient, no filter, no shadow, in every list it is written for', () => {
    for (const sel of [...NP_KEYS, ...NP_HOVER]) {
      const d = declsOf(css, sel);
      expect(Object.keys(d).length, sel).toBeGreaterThan(0);
      expect(d['border-color'], sel).toBe('var(--kb-glass-neon)');
      expect(d['background'], sel).toBe(mix('--kb-glass-neon', 'soft', '--kb-glass-field'));
      expect(d['color'], sel).toBe('var(--kb-glass-neon-text)');
      expect(d['backdrop-filter'], sel).toBe('none');
      expect(d['-webkit-backdrop-filter'], sel).toBe('none');
      expect(d['box-shadow'], sel).toBe('none');
      expect(d['overflow'], `${sel}: a lit control is not clipped, so what reaches past it stays under the pointer`).toBeUndefined();
      expect(JSON.stringify(d), sel).not.toContain('gradient');
      expect(d['--kb-glass-lit-ink'], sel).toBeUndefined();
    }
    for (const [hover, keys] of [[NP_HOVER[0]!, NP_KEYS[0]!], [NP_HOVER[1]!, NP_KEYS[1]!]] as const) expect(declsOf(css, hover), hover).toEqual(declsOf(css, keys));
  });

  test('a lit primary is its lit-high color, flat, border and fill, and keeps its ink', () => {
    for (const sel of [...PR_KEYS, ...PR_HOVER]) {
      const d = declsOf(css, sel);
      expect(d['border-color'], sel).toBe('var(--kb-glass-lit-hi)');
      expect(d['background'], sel).toBe('var(--kb-glass-lit-hi)');
      expect(d['color'], sel).toBeUndefined();
      expect(JSON.stringify(d), sel).not.toContain('gradient');
    }
    expect(declsOf(css, PR_HOVER[0]!)).toEqual(declsOf(css, PR_KEYS[0]!));
  });

  test('pressed: the tint steps from soft to mid, and a primary to its lit-high color at the dense strength into the high text color', () => {
    for (const sel of NP_PRESS) expect(declsOf(css, sel), sel).toEqual({ background: mix('--kb-glass-neon', 'mid', '--kb-glass-field') });
    for (const sel of PR_PRESS) expect(declsOf(css, sel), sel).toEqual({ 'border-color': 'transparent', background: mix('--kb-glass-lit-hi', 'dense', '--kb-glass-text-hi') });
  });

  test('the sheen is the ::before: the light at its place over nothing, no fill, in every list that lights a control', () => {
    for (const sel of [...SHEEN_KEYS, ...SHEEN_HOVER]) {
      const d = declsOf(css, `${sel}::before`);
      expect(d['background'], sel).toMatch(/^radial-gradient\(circle at var\(--kb-light-x, [^)]+\) var\(--kb-light-y, [^)]+\), var\(--kb-glass-lit-shine\), transparent 120px\)$/);
      expect(d['background'], sel).not.toContain('linear-gradient');
      expect(d['inset'], sel).toBe('calc(var(--kb-control-border, 1px) * -1)');
      expect(d['z-index'], sel).toBe('-1');
      expect(d['pointer-events'], sel).toBe('none');
      expect(d['content'], sel).toBe("''");
    }
    expect(declsOf(css, `${SHEEN_HOVER[0]}::before`)).toEqual(declsOf(css, `${SHEEN_KEYS[0]}::before`));
  });

  /* Words inside a lit element keep their own colors: the lit state hands down no ink (Task 4 removes the screens' readers of it). */
  test('no rule sets --kb-glass-lit-ink any more', () => {
    expect(sheet('parts.css')).not.toMatch(/--kb-glass-lit-ink\s*:/u);
  });

  /* A Choice's key focus is on its hidden input, so the lit state the keys give a face is written for the face beside the focused input (Choice.tsx). */
  /* #1636: a label that wraps its hidden radio and wears `.kb-glass-lit` is lit by the keys through every rule a Choice's face is, in each key the lit state is drawn in. */
  test('every rule that lights a Choice\'s face under the keys lights a lit label that wraps its radio, in the same lists', () => {
    const raw = sheet('parts.css');
    const lists = [...raw.matchAll(/([^{}]+)\{/g)].map((m) => m[1]!.replace(/\s+/g, ' ').trim()).filter((l) => l.includes(CHOICE));
    expect(lists.length, 'the lit state has rules for a Choice\'s face').toBeGreaterThanOrEqual(4);
    for (const l of lists) {
      const suffix = /\.kb-glass-lit(::before|::after)?(,|$)/u.exec(l.slice(l.indexOf('+ .kb-glass-lit')))?.[1] ?? '';
      expect(l, l).toContain(`.kb-glass-lit:has(> input:focus-visible)${suffix}`);
    }
    expect(declsOf(raw, '.kb-glass-lit:has(> input:focus-visible)')).toMatchObject({ outline: 'var(--kb-glass-focus)', 'outline-offset': 'calc(var(--kb-glass-line-mark) * -1)' });
  });

  /*
   * A lit host (`.kb-glass-lit-host`, the glass screens plan, Task 1; the owner's answer on #1554, 2026-12-11): a thing with art whose focusable element is the card, not the plate,
   * lights its name plate (a `.kb-glass-lit` inside it) when the card is under the keys or pressed. The pointer reaches the plate itself, so the hover rules stay the plate's own.
   */
  describe('a lit host lights the lit plate inside it', () => {
    test('the plate takes the keys\' line, tint, words, sheen and press, as a lit element does', () => {
      expect(declsOf(css, HOST)).toEqual(declsOf(css, `.kb-glass-lit${K}`));
      expect(declsOf(css, `${HOST}::before`)).toEqual(declsOf(css, `.kb-glass-lit${K}::before`));
      expect(declsOf(css, '.kb-glass-lit-host:active .kb-glass-lit')).toEqual(declsOf(css, '.kb-glass-lit:active'));
      expect(declsOf(css, `${HOST}${TONED}`)).toEqual(declsOf(css, `.kb-glass-lit${TONED}${K}`));
      expect(declsOf(css, `.kb-glass-lit-host:active .kb-glass-lit${TONED}`)).toEqual(declsOf(css, `.kb-glass-lit${TONED}:active`));
    });
    test('under the high key the plate is the solid ground in the neon edge, with no sheen or disc', () => {
      const d = declsOf(css, `:root[data-kb-contrast='high'] ${HOST}`);
      expect(d['background']).toBe('var(--kb-glass-field)');
      expect(d['border-color']).toBe('var(--kb-glass-neon)');
      for (const pseudo of ['::before', '::after']) expect(declsOf(css, `:root[data-kb-contrast='high'] ${HOST}${pseudo}`)['display']).toBe('none');
    });
    test('under forced colors the plate is Canvas with a Highlight frame', () => {
      const forced = FORCED.join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
      const d = declsOf(forced, HOST);
      expect(d['background']).toBe('Canvas !important');
      expect(d['outline-color']).toBe('Highlight !important');
      for (const pseudo of ['::before', '::after']) expect(declsOf(forced, `${HOST}${pseudo}`)['display']).toBe('none');
    });
  });

  /*
   * Every `:hover` selector of the lit state stands inside `@media (hover: hover)`, and says what the keys' rule says: a touch screen keeps :hover
   * on what was last tapped, and that control is not "what the next press does".
   */
  test('the pointer lights a control only on a device that hovers, with the same body as the keys', () => {
    const raw = fs.readFileSync(path.join(here, 'parts.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const stack: string[] = [];
    const bare: string[] = [];
    let head = '';
    for (const ch of raw) {
      if (ch === '{') {
        const h = head.trim();
        /* A style rule that names :hover, outside every hover query, lights on a touch screen's sticky :hover (a disabled control's edge does not light it). */
        if (!h.startsWith('@') && h.includes(':hover') && !/^\.kb-glass-button(?::disabled|\[aria-disabled='true'\]:where\(:not\(\[data-kb-wait-held\]\)\)):hover/.test(h) && !stack.some((x) => x.startsWith('@media (hover: hover)'))) bare.push(h);
        stack.push(h);
        head = '';
      } else if (ch === '}') { stack.pop(); head = ''; } else if (ch === ';') head = '';
      else head += ch;
    }
    expect(bare, 'a :hover lit rule outside @media (hover: hover)').toEqual([]);
    for (const [hover, keys, pseudo] of [
      [NP_HOVER[0]!, NP_KEYS[0]!, ''], [NP_HOVER[1]!, NP_KEYS[1]!, ''], [PR_HOVER[0]!, PR_KEYS[0]!, ''], [TNP_HOVER[0]!, TNP_KEYS[0]!, ''], [TNP_HOVER[1]!, TNP_KEYS[1]!, ''], [TPR_HOVER[0]!, TPR_KEYS[0]!, ''],
      [SHEEN_HOVER[0]!, SHEEN_KEYS[0]!, '::before'], [SHEEN_HOVER[1]!, SHEEN_KEYS[1]!, '::before'],
    ] as const) {
      const h = declsOf(css, `${hover}${pseudo}`);
      expect(Object.keys(h).length, `${hover}${pseudo} is written`).toBeGreaterThan(0);
      expect(h, `${hover}${pseudo} says what the keys' rule says`).toEqual(declsOf(css, `${keys}${pseudo}`));
    }
  });

  test('no control owns its face: the pack opening\'s gold button is a `ready` primary that the lit rules light, and no sheet or source names the hook', () => {
    const root = path.resolve(here, '..');
    const src = fs.readFileSync(path.join(root, 'vending/PackOpening.tsx'), 'utf8');
    const line = src.split('\n').find((l) => l.includes('<GlassButton') && l.includes('kb-opening-gold'));
    expect(line, 'PackOpening.tsx draws the gold button').toBeDefined();
    expect(line).toContain('kind="primary"');
    expect(line).toContain('tone="ready"');
    expect(line, 'no stylesheet draws a gold face, so the button is lit by the parts').not.toContain('data-kb-own-face');
    const opening = fs.readFileSync(path.join(root, 'vending/opening.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(opening.match(/\.kb-opening-gold[^{]*\{[^}]*\}/gu)?.join('\n')).not.toMatch(/background|border|box-shadow|color\s*:/u);
  });

  /* The engine's own sheets; an instance's are held by its own test (instances/divided-world/ui/index.test.tsx), since the engine never reaches an instance. */
  test('no sheet under engine/ui names --kb-glass-lit-ink or data-kb-own-face', () => {
    const roots = [path.resolve(here, '..')];
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.name === 'node_modules') continue;
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(css|tsx?)$/u.test(e.name) && !/\.(test|acceptance\.test|spec)\.tsx?$/u.test(e.name)) {
          const text = fs.readFileSync(p, 'utf8');
          if (/--kb-glass-lit-ink|data-kb-own-face/u.test(text)) found.push(p);
        }
      }
    };
    for (const r of roots) walk(r);
    expect(found).toEqual([]);
  });

  test('the Leave? dialog\'s Stay is a plain primary that the lit rules light: it does not say it owns its face', () => {
    const src = fs.readFileSync(path.resolve(here, '..', 'cards/play.tsx'), 'utf8');
    const line = src.split('\n').find((l) => l.includes('<GlassButton') && l.includes('>Stay<'));
    expect(line, 'play.tsx draws the Stay button').toBeDefined();
    expect(line).toContain('kind="primary"');
    expect(line, 'no stylesheet draws a Stay face, so owning one leaves it with no fill, hover, focus or press').not.toContain('data-kb-own-face');
  });

  test('an element that says `.kb-glass-lit` is a stacking context, so its sheen and disc never go behind the pane it stands in', () => {
    const d = declsOf(sheet('parts.css'), ':where(.kb-glass-lit)');
    expect(d['position']).toBe('relative');
    expect(d['isolation']).toBe('isolate');
  });

  test('the resting solid face is no more specific than the lit and disabled rules drawn over it', () => {
    for (const key of ["data-kb-pane-solid", "data-kb-contrast='high'"]) {
      const selector = `:where(:root[${key}]) .kb-glass-button:where(:not([data-kb-kind='quiet']))`;
      expect(declsOf(css, selector)['background'], selector).toContain('--kb-glass-pane-solid');
    }
    expect(css).not.toMatch(/^:root\[data-kb-(?:pane-solid|contrast='high')\] \.kb-glass-button:where\(:not\(\[data-kb-kind='quiet'\]\)\)/m);
  });

  test('no lit control has a bloom: no ::after of the lit state draws one, and base.css blurs none', () => {
    const all = sheet('parts.css');
    for (const m of all.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!/::after/.test(m[1]!)) continue;
      expect(m[2], m[1]!.trim()).not.toMatch(/bloom/u);
    }
    expect(all).not.toMatch(/--kb-glass-bloom|--kb-tone-bloom/u);
    for (const sel of [...SHEEN_KEYS, ...SHEEN_HOVER]) expect(declsOf(sheet('base.css'), `${sel}::after`)['filter'], sel).toBeUndefined();
    expect(declsOf(sheet('base.css'), `${CHOICE}::after`)['filter']).toBeUndefined();
  });

  /* The plain defaults give a lit primary a step of its own (#1655, the owner's answer of 2026-12-13): lit-high is not the rest fill, and every ink reads on both. */
  describe('a lit primary in the tokens\' plain defaults', () => {
    const tokens = tokenDefaults(sheet('tokens.css'));
    const color = (name: string) => resolveColor(tokens[name]!, tokens);
    const ratio = (a: string, b: string) => {
      const [x, y] = [color(a), color(b)];
      return contrastRatio([x.r, x.g, x.b] as never, [y.r, y.g, y.b] as never);
    };
    const FACES = [
      ['the neon', '--kb-glass-neon', '--kb-glass-lit-hi', '--kb-glass-ink-neon'],
      ['gold', '--kb-glass-ready', '--kb-glass-lit-ready-hi', '--kb-glass-ink-ready'],
      ['Salty', '--kb-glass-salty', '--kb-glass-lit-salty-hi', '--kb-glass-ink-salty'],
    ] as const;
    for (const [name, rest, hi, ink] of FACES) {
      test(`${name}: the lit-high color is a visible step (1.3:1 or more) from the rest fill`, () => {
        expect(tokens[hi], hi).not.toBe(tokens[rest]);
        expect(ratio(hi, rest), `${hi} against ${rest}`).toBeGreaterThanOrEqual(1.3);
      });
      test(`${name}: the primary's ink reads at 4.5:1 on its rest fill and on its lit-high color`, () => {
        expect(ratio(ink, rest), `${ink} on ${rest}`).toBeGreaterThanOrEqual(4.5);
        expect(ratio(ink, hi), `${ink} on ${hi}`).toBeGreaterThanOrEqual(4.5);
      });
      test(`${name}: the step check fails when lit-high is the rest fill (the poison)`, () => {
        expect(ratio(rest, rest)).toBeLessThan(1.3);
      });
    }
  });

  test('parts.css has no doubled blank line and no rule closed deeper than it opens', () => {
    const raw = fs.readFileSync(path.join(here, 'parts.css'), 'utf8');
    expect(raw).not.toMatch(/\n\n\n/u);
    /* A rule at the top of a media block closes at two spaces; four is for a rule inside two blocks. */
    expect(raw).not.toMatch(/\n    \}\n\}/u);
  });

  describe('the ink', () => {
    test('every read of the ink radius has a fallback, so a value missing outside the animation draws no ink and never makes the background invalid', () => {
      const sheets = [css, fs.readFileSync(path.join(here, '..', 'rankings', 'rankings.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')].join('\n');
      const reads = [...sheets.matchAll(/var\(--kb-(?:row-)?ink-r\b[^)]*\)/gu)].map((r) => r[0]);
      expect(reads.length).toBeGreaterThanOrEqual(5);
      for (const r of reads) expect(r, r).toMatch(/^var\(--kb-(?:row-)?ink-r, 0px\)$/u);
    });
    const ink = declsOf(css, '[data-kb-ink]::after');
    test('is one disc over the control\'s border box, drawn as a hard-edged gradient at the press, in the mark\'s own rule, and the control is not clipped', () => {
      expect(ink['content']).toBe("''");
      expect(ink['position']).toBe('absolute');
      /* The border's width where the element says it draws one; a borderless tile (a `.kb-glass-lit` with no `--kb-control-border`) has none, so its disc stops at its own box. */
      expect(ink['inset']).toBe('calc(var(--kb-control-border, 0px) * -1)');
      expect(ink['z-index']).toBe('-1');
      expect(ink['pointer-events']).toBe('none');
      expect(ink['animation']).toBe('kb-ink-a var(--kb-motion-enter, 380ms) var(--kb-motion-ease, ease-out) both');
      expect(declsOf(css, "[data-kb-ink='b']::after")['animation-name']).toBe('kb-ink-b');
      /* The ink never clips the control: a roster plate's reach (`.kb-roster-hit`) stays under the pointer while it is marked. */
      expect(declsOf(css, '[data-kb-ink]')['overflow']).toBeUndefined();
      expect(declsOf(css, '[data-kb-ink]')['clip-path']).toBeUndefined();
      for (const sel of ['[data-kb-ink]', '[data-kb-ink]::after']) {
        expect(declsOf(css, sel)['overflow'], sel).toBeUndefined();
        expect(declsOf(css, sel)['clip-path'], sel).toBeUndefined();
      }
      expect(css).not.toMatch(/\[data-kb-ink[^{]*\{[^}]*(overflow|clip-path)\s*:/u);
    });
    test('the radius is a registered length the keyframes animate, to one that covers the widest control from any press', () => {
      const base = sheet('base.css');
      expect(base).toMatch(/@property --kb-ink-r\s*\{[^}]*syntax:\s*'<length>'[^}]*inherits:\s*false[^}]*initial-value:\s*0px/u);
      expect(ink['background']).toBe('radial-gradient(circle at var(--kb-ink-x, 50%) var(--kb-ink-y, 50%), color-mix(in srgb, var(--kb-glass-neon) var(--kb-glass-strength-strong), transparent) var(--kb-ink-r, 0px), transparent var(--kb-ink-r, 0px))');
      /* A press at one edge of a control 1100px wide reaches 1100px to the far edge: the disc ends at a radius past that (the widest control the glass draws is a tile in a wide pane, under 1000px). */
      const widest = 1100;
      for (const n of ['kb-ink-a', 'kb-ink-b']) {
        const m = new RegExp(`@keyframes ${n}\\s*\\{\\s*from\\s*\\{[^}]*--kb-ink-r:\\s*0px[^}]*\\}\\s*to\\s*\\{[^}]*--kb-ink-r:\\s*(\\d+)px`, 'u').exec(base);
        expect(m, n).not.toBeNull();
        expect(Number(m![1]), n).toBeGreaterThanOrEqual(widest);
      }
    });
    test('every rule that names the keyframes is on the mark alone: no state, no class', () => {
      const names = [...css.matchAll(/([^{}]+)\{([^{}]*kb-ink-[ab][^{}]*)\}/g)].map((m) => m[1]!.trim());
      expect(names.length).toBeGreaterThanOrEqual(2);
      for (const sel of names) expect(sel, sel).toMatch(/^\[data-kb-ink(?:='b')?\]::after$/u);
    });
    test('its color: the primary\'s own ink (the tone\'s on a toned primary) at the strong strength on a primary, the tone\'s (the neon\'s where it has none) at the strong strength elsewhere', () => {
      const disc = (c: string, step: string) => `radial-gradient(circle at var(--kb-ink-x, 50%) var(--kb-ink-y, 50%), color-mix(in srgb, var(${c}) var(--kb-glass-strength-${step}), transparent) var(--kb-ink-r, 0px), transparent var(--kb-ink-r, 0px))`;
      expect(ink['background']).toBe(disc('--kb-glass-neon', 'strong'));
      expect(declsOf(css, "[data-kb-ink]:is([data-kb-tone='ready'], [data-kb-tone='salty'])::after")['background']).toBe(disc('--kb-tone-fill', 'strong'));
      expect(declsOf(css, "[data-kb-ink][data-kb-kind='primary']::after")['background']).toBe(disc('--kb-glass-ink-neon', 'strong'));
      expect(declsOf(css, "[data-kb-ink][data-kb-kind='primary']:is([data-kb-tone='ready'], [data-kb-tone='salty'])::after")['background']).toBe(disc('--kb-tone-ink', 'strong'));
    });
    test('both keyframes are written in base.css, the same pulse from nothing to the widest button, and the duration is the feel\'s enter', () => {
      const base = sheet('base.css');
      const frames = (n: string) => new RegExp(`@keyframes ${n}\\s*\\{\\s*from\\s*\\{([^}]*)\\}\\s*to\\s*\\{([^}]*)\\}`, 'u').exec(base);
      const a = frames('kb-ink-a');
      const b = frames('kb-ink-b');
      expect(a).not.toBeNull();
      expect(a!.slice(1)).toEqual(b!.slice(1));
      expect(a![1]).toMatch(/--kb-ink-r: 0px; opacity: 1/u);
      expect(a![2]).toMatch(/--kb-ink-r: \d+px; opacity: 0/u);
      expect(declsOf(base, ':root')['--kb-motion-enter']).toBe('var(--kb-motion-smooth-enter, 380ms)');
      expect(declsOf(base, ":root[data-kb-motion-feel='snappy']")['--kb-motion-enter']).toBe('var(--kb-motion-snappy-enter, 180ms)');
    });
    test('is not drawn in the high key, in forced colors or with motion off', () => {
      expect(declsOf(css, ":root[data-kb-contrast='high'] [data-kb-ink]::after")['display']).toBe('none');
      expect(declsOf(css, ":root[data-kb-motion='reduce'] [data-kb-ink]::after")['display']).toBe('none');
      expect(declsOf(css, ":root:not([data-kb-motion='full']) [data-kb-ink]::after")['display']).toBe('none');
      expect(sheet('parts.css')).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*:root:not\(\[data-kb-motion='full'\]\) \[data-kb-ink\]::after/u);
      expect(declsOf(FORCED.join('\n'), '[data-kb-ink]::after')['display']).toBe('none');
    });
  });

  test('a lit tile with no border of its own takes the edge as an inset outline, under :where so a focus ring outranks it', () => {
    const tile = declsOf(css, `:where(.kb-glass-lit:not(.kb-glass-button, .kb-glass-tab)${K})`);
    expect(declsOf(css, `:where(.kb-glass-lit-host${K} .kb-glass-lit:not(.kb-glass-button, .kb-glass-tab))`)).toEqual(tile);
    expect(tile['outline']).toBe('var(--kb-glass-line-edge) solid var(--kb-lit-edge, var(--kb-glass-neon))');
    expect(tile['outline-offset']).toBe('calc(var(--kb-glass-line-edge) * -1)');
    /* A Choice's face lit by its radio under the keys is a lit tile as any other: the same two shapes the lit rules name. */
    expect(declsOf(css, ':where(.kb-glass-lit:has(> input:focus-visible):not(.kb-glass-button, .kb-glass-tab))')).toEqual(tile);
    expect(declsOf(css, ':where(.kb-glass-choice input:focus-visible + .kb-glass-lit:not(.kb-glass-button, .kb-glass-tab))')).toEqual(tile);
  });

  test('a disabled control and one that shows its wait are never lit, and disabled takes no fill and keeps its dashed edge', () => {
    expect(BUTTON).toContain(':not(:disabled');
    expect(BUTTON).toContain('[data-kb-waiting]');
    const dis = declsOf(css, '.kb-glass-button:disabled');
    expect(dis['border']).toBe('var(--kb-glass-line-edge) dashed var(--kb-glass-text-hi)');
    expect(dis['background']).toBe('none');
    expect(dis['backdrop-filter']).toBe('none');
    expect(dis['cursor']).toBe('not-allowed');
  });

  test('under the high key a lit control is the solid ground in a frame-weight edge, a primary keeps its fill with a high-text edge, and no sheen or disc is drawn', () => {
    const H = ":root[data-kb-contrast='high'] ";
    for (const sel of [...NP_KEYS, ...NP_HOVER]) {
      expect(declsOf(css, `${H}${sel}`), sel).toEqual({ 'border-color': 'var(--kb-glass-neon)', background: 'var(--kb-glass-field)', color: 'var(--kb-glass-neon-text)' });
    }
    for (const sel of [...PR_KEYS, ...PR_HOVER, ...PR_PRESS]) expect(declsOf(css, `${H}${sel}`), sel).toEqual({ 'border-color': 'var(--kb-glass-text-hi)', background: 'var(--kb-glass-neon)' });
    for (const sel of NP_PRESS) expect(declsOf(css, `${H}${sel}`), sel).toEqual({ background: 'var(--kb-glass-field)' });
    for (const sel of [...NP_KEYS, ...NP_HOVER]) expect(declsOf(css, `:where(${H}${sel})`)['outline'], sel).toBe('var(--kb-glass-line-frame) solid currentColor');
    for (const sel of [...SHEEN_KEYS, ...SHEEN_HOVER]) for (const pseudo of ['::before', '::after']) expect(declsOf(css, `${H}${sel}${pseudo}`)['display'], `${sel}${pseudo}`).toBe('none');
  });

  test('under forced colors lit is Canvas and CanvasText in a Highlight frame, with no sheen and no disc', () => {
    const block = FORCED.join('\n');
    expect(block).toContain('background: Canvas !important');
    expect(block).toContain('color: CanvasText !important');
    expect(block).toContain('outline-color: Highlight !important');
    expect(block).not.toContain('HighlightText');
    expect(block).toMatch(/::after[^{]*\{[^}]*display:\s*none/);
    expect(block).not.toContain('--kb-glass-lit-ink');
  });

  test('a class\'s tag that is a lit plate keeps its fill and ink, and no rule clears its background', () => {
    const d = declsOf(css, ".kb-glass-tag[data-kb-tone='class'].kb-glass-lit");
    expect(d).toEqual({ color: 'var(--kb-tag-ink)', background: 'var(--kb-tag-fill)' });
    expect(css).not.toMatch(/kb-glass-tag\[data-kb-tone='class'\]\.kb-glass-lit:(?:is|hover)/u);
  });

  /* The tone's rules: a tone's line and tint are the neon's with the tone's color and text; a tone's primary steps to the tone's lit-high color. */
  test('a tone lights in its colors: its fill for the line and the tint, its text for the words, its lit-high for a primary, and the press steps the same way', () => {
    for (const sel of [...TNP_KEYS, ...TNP_HOVER]) {
      expect(declsOf(css, sel), sel).toEqual({
        '--kb-lit-edge': 'var(--kb-tone-fill)', 'border-color': 'var(--kb-tone-fill)', background: mix('--kb-tone-fill', 'soft', '--kb-glass-field'), color: 'var(--kb-tone-text)',
      });
    }
    for (const sel of [...TPR_KEYS, ...TPR_HOVER]) expect(declsOf(css, sel), sel).toEqual({ 'border-color': 'var(--kb-tone-hi)', background: 'var(--kb-tone-hi)' });
    for (const sel of TNP_PRESS) expect(declsOf(css, sel), sel).toEqual({ background: mix('--kb-tone-fill', 'mid', '--kb-glass-field') });
    for (const sel of TPR_PRESS) expect(declsOf(css, sel), sel).toEqual({ 'border-color': 'transparent', background: mix('--kb-tone-hi', 'dense', '--kb-glass-text-hi') });
    const H = ":root[data-kb-contrast='high'] ";
    for (const sel of TNP_KEYS) expect(declsOf(css, `${H}${sel}`), sel).toEqual({ 'border-color': 'var(--kb-tone-fill)', color: 'var(--kb-tone-text)' });
    for (const sel of TPR_KEYS) expect(declsOf(css, `${H}${sel}`), sel).toEqual({ background: 'var(--kb-tone-fill)' });
  });

  test('no color literal in the controls\' rules', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe('GlassButton as a link', () => {
  test('forwards anchor props to the anchor', () => {
    let clicked = 0;
    renderInWorld(<GlassButton to="/log" aria-label="Open the log" id="x" title="t" target="_blank" onClick={() => { clicked += 1; }}>Log</GlassButton>);
    const a = screen.getByRole('link', { name: 'Open the log' });
    expect(a).toHaveAttribute('id', 'x');
    expect(a).toHaveAttribute('title', 't');
    expect(a).toHaveAttribute('target', '_blank');
    fireEvent.click(a);
    expect(clicked).toBe(1);
  });

  for (const props of [{ disabled: true }, { 'aria-disabled': true }] as const) {
    test(`a link with ${Object.keys(props)[0]} has no href, is not focusable and does not navigate`, () => {
      let clicked = 0;
      renderInWorld(<GlassButton to="/log" {...props} onClick={() => { clicked += 1; }}>Log</GlassButton>);
      const a = screen.getByRole('link', { name: 'Log' });
      expect(a).not.toHaveAttribute('href');
      expect(a).not.toHaveAttribute('tabindex');
      /* An anchor with no href and no tabindex is outside the tab order. */
      expect(a.matches('a[href], [tabindex]')).toBe(false);
      expect(a).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(a);
      expect(clicked).toBe(0);
    });
  }
});

/*
 * Every button variant answers a hover (something the player can see change) and a keyboard focus (a ring). Each variant is drawn here as the
 * screens draw it, and the stylesheets are asked for a `:hover` rule and a `:focus-visible` rule that select it.
 */
describe('every button variant has a visible hover and a focus-visible style', () => {
  const root = path.resolve(here, '..');
  const sheets = [path.join(here, 'parts.css'), path.join(here, 'shell.css'), path.join(here, 'base.css'), path.join(root, 'frame/frame.css'), path.join(root, 'vending/vending.css'), path.join(root, 'characters/characters.css')]
    .map((f) => fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''));
  /* A selector that ends in the lit state's `:is(:hover, :focus-visible, :active)` answers each of the three. */
  const LIT_STATES: Record<string, string[]> = { ':is(:focus-visible, :active)': [':focus-visible', ':active'], ':is(:hover)': [':hover'] };
  const expand = (s: string) => { const suffix = Object.keys(LIT_STATES).find((k) => s.endsWith(k)); return suffix ? LIT_STATES[suffix]!.map((p) => s.slice(0, -suffix.length) + p) : [s]; };
  const rules = sheets.flatMap((css) => [...css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map((m) => ({ selectors: m[1]!.split(/,(?![^(]*\))/).map((s) => s.replace(/\s+/g, ' ').trim()).flatMap(expand), body: m[2]! })));
  /** The rules whose selector ends in `pseudo` and, without it, selects `el`. */
  const answering = (el: Element, pseudo: ':hover' | ':focus-visible') => rules.filter((r) => r.selectors.some((s) => {
    if (!s.endsWith(pseudo)) return false;
    try { const base = s.slice(0, -pseudo.length); return el.matches(base.endsWith(' ') ? `${base}*` : base === '' ? '*' : base); } catch { return false; }
  }));
  const VISIBLE = /(?:^|;|\s)(?:color|background|background-color|border-color|box-shadow|filter|text-decoration)\s*:/;

  const html = (cls: string, tag = 'a', attrs = '') => { const w = document.createElement('div'); w.className = 'kb-glass'; w.innerHTML = `<${tag} class="${cls}" ${attrs}></${tag}>`; return w.firstElementChild!; };
  const variants: Record<string, () => Element> = {
    'primary GlassButton': () => html('kb-glass-button kb-glass-skew', 'button', 'data-kb-kind="primary"'),
    'secondary GlassButton': () => html('kb-glass-button kb-glass-skew', 'button', 'data-kb-kind="secondary"'),
    'quiet GlassButton': () => html('kb-glass-button kb-glass-skew', 'button', 'data-kb-kind="quiet"'),
    'disabled GlassButton': () => html('kb-glass-button kb-glass-skew', 'button', 'data-kb-kind="secondary" disabled'),
    'a link drawn as a button': () => html('kb-glass-button kb-glass-skew', 'a', 'data-kb-kind="primary" href="/x"'),
    'a disabled link drawn as a button': () => html('kb-glass-button kb-glass-skew', 'a', 'data-kb-kind="primary" aria-disabled="true"'),
    /* Task 8 of the glass screens plan: the HUD's controls are lit plates, and the lit state is what answers the pointer. */
    'the HUD\'s Menu button': () => html('kb-hud-menu kb-glass-skew kb-glass-lit', 'button'),
    'the HUD\'s Hand button': () => html('kb-hud-hand kb-glass-skew kb-glass-lit', 'button', 'data-kb-tone="salty"'),
    'the HUD\'s alerts bell': () => html('kb-hud-alerts kb-glass-skew kb-glass-lit', 'a', 'href="/alerts"'),
    'the HUD\'s orbs link': () => html('kb-hud-orbs kb-glass-lit', 'a', 'data-kb-tone="ready" href="/log"'),
    'the HUD\'s Turn tag': () => html('kb-hud-class kb-glass-tag kb-glass-lit', 'span'),
    'the Vending Machine\'s Your hand': () => html('kb-vending-hand kb-glass-button kb-glass-skew', 'a', 'data-kb-kind="primary" data-kb-tone="salty" href="/"'),
    'the Vending Machine\'s Buy': () => html('kb-vending-buy kb-glass-button kb-glass-skew', 'button', 'data-kb-kind="primary" data-kb-tone="salty"'),
    'a vending slot\'s code and price plate': () => html('kb-vending-slot-code kb-glass-lit', 'span'),
    'a menu tab': () => html('kb-glass-menu-tab kb-glass-skew', 'a', 'href="/x"'),
    'the menu\'s Back': () => html('kb-glass-menu-back kb-glass-skew', 'a', 'href="/x"'),
    /* The three that had no hover until e2e/glass-hover.spec.ts found them. */
    'a dialog\'s Close cross': () => html('kb-glass-dialog-close', 'button'),
    /* Task 3 of the glass screens plan: the arrow is a GlassButton, and a roster card's name plate is what the lit state lights. */
    'the roster\'s arrow': () => html('kb-glass-button kb-glass-skew kb-class-arrow', 'button', 'data-kb-kind="secondary" data-kb-size="s"'),
    'a roster card\'s name plate': () => html('kb-roster-plate kb-glass-lit', 'span'),
  };
  for (const [name, make] of Object.entries(variants)) {
    test(`${name} changes something visible on hover`, () => {
      const hover = answering(make(), ':hover');
      expect(hover.length, 'no :hover rule selects it').toBeGreaterThan(0);
      expect(hover.some((r) => VISIBLE.test(r.body))).toBe(true);
    });
    test(`${name} has a focus ring, and nothing takes it away`, () => {
      const el = make();
      const ring = answering(el, ':focus-visible').filter((r) => /outline:\s*(?:3px solid|var\(--kb-glass-focus\))/.test(r.body));
      expect(ring.length, 'no :focus-visible ring selects it').toBeGreaterThan(0);
      for (const r of rules) {
        if (!r.selectors.some((s) => { try { const base = s.replace(/:focus(?:-visible)?$/, ''); return el.matches(base.endsWith(' ') ? `${base}*` : base); } catch { return false; } })) continue;
        expect(r.body).not.toMatch(/outline(?:-style)?:\s*(?:none|0)\b/);
      }
    });
  }
});

describe('FormFoot', () => {
  test('is one line saying what will happen beside the form\'s buttons, the line first', () => {
    const { container } = renderInWorld(<FormFoot line="It is on the board at once."><GlassButton>Cancel</GlassButton><GlassButton kind="primary">Make it</GlassButton></FormFoot>);
    const foot = container.querySelector('.kb-glass-form-foot')!;
    expect(foot.children[0]).toHaveTextContent('It is on the board at once.');
    expect(foot.children[1]).toHaveClass('kb-button-row');
    expect(foot.querySelectorAll('button')).toHaveLength(2);
    const css = sheet('parts.css');
    /* The form's own gap sets it a section gap from the last section, so the foot adds none (it would double). */
    expect(declsOf(css, '.kb-glass-form-foot')['margin-top']).toBeUndefined();
  });
});

describe('the busy button', () => {
  test('keeps its name, says it is busy, and a press does nothing; focus stays', () => {
    const onClick = vi.fn();
    const { container } = renderInWorld(<GlassButton busy onClick={onClick}>Send it</GlassButton>);
    const b = screen.getByRole('button', { name: 'Send it' });
    expect(b).toHaveAttribute('aria-busy', 'true');
    expect(b).not.toBeDisabled();
    b.focus();
    fireEvent.click(b);
    expect(onClick).not.toHaveBeenCalled();
    expect(b).toHaveFocus();
    expect(container.querySelector('.kb-spinner')).toHaveAttribute('aria-hidden', 'true');
  });

  test('a busy submit button does not submit on a click or on Enter in a field', async () => {
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    renderInWorld(<form onSubmit={onSubmit}><input aria-label="Name" /><GlassButton type="submit" busy>Save</GlassButton></form>);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'x{Enter}');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  test('a busy button focused takes Enter and Space and calls nothing', async () => {
    const onClick = vi.fn();
    renderInWorld(<GlassButton busy onClick={onClick}>Send it</GlassButton>);
    screen.getByRole('button', { name: 'Send it' }).focus();
    await userEvent.keyboard('{Enter} ');
    expect(onClick).not.toHaveBeenCalled();
  });

  test('a button\'s spinner animates only while the button shows its wait: an idle one is hidden, and its four moving bars would each hold a compositor layer', () => {
    const decls = declsOf(sheet('parts.css'), '.kb-glass-button:not([data-kb-waiting]) .kb-spinner > i');
    expect(decls['animation']).toBe('none');
  });

  test('a button at rest has no aria-busy and a press lands', () => {
    const onClick = vi.fn();
    renderInWorld(<GlassButton onClick={onClick}>Send it</GlassButton>);
    const b = screen.getByRole('button', { name: 'Send it' });
    expect(b).not.toHaveAttribute('aria-busy');
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('the label and the spinner share one grid cell, so the width is the label\'s', () => {
    const { container } = renderInWorld(<GlassButton busy>Send it</GlassButton>);
    const upright = container.querySelector('.kb-glass-upright')!;
    expect([...upright.children].map((c) => c.className)).toEqual(['kb-glass-label', 'kb-spinner']);
    const css = sheet('parts.css');
    expect(declsOf(css, '.kb-glass-button.kb-glass-skew > .kb-glass-upright')['display']).toBe('inline-grid');
    expect(declsOf(css, '.kb-glass-button .kb-glass-label')['grid-area']).toBe('1 / 1');
    expect(declsOf(css, '.kb-glass-button .kb-spinner')['grid-area']).toBe('1 / 1');
    expect(declsOf(css, '.kb-glass-button[data-kb-waiting]')['cursor']).toBe('progress');
    expect(declsOf(css, '.kb-glass-button[data-kb-waiting] .kb-glass-label')['opacity']).toBe('0');
  });

  test('the swap a tile or an icon button draws is the button\'s: its children and the meter in one cell, faded as the wait shows, the meter still until then', () => {
    const css = sheet('parts.css');
    expect(declsOf(css, '.kb-wait-swap')['display']).toBe('inline-grid');
    expect(declsOf(css, '.kb-wait-swap > *')).toMatchObject({ 'grid-area': '1 / 1', transition: declsOf(css, '.kb-glass-button .kb-glass-label')['transition'] });
    expect(declsOf(css, '.kb-wait-swap > .kb-spinner')['opacity']).toBe('0');
    expect(declsOf(css, '.kb-wait-swap[data-kb-waiting] > *')['opacity']).toBe('0');
    expect(declsOf(css, '.kb-wait-swap[data-kb-waiting] > .kb-spinner')['opacity']).toBe('1');
    expect(declsOf(css, '.kb-wait-swap:not([data-kb-waiting]) > .kb-spinner > i')['animation']).toBe('none');
    expect(declsOf(css, ":root[data-kb-motion='reduce'] .kb-wait-swap > *")['transition']).toBe('none');
    expect(declsOf(css, ":root:not([data-kb-motion='full']) .kb-wait-swap > *")['transition']).toBe('none');
  });

  test('a held button keeps its look: a dead control\'s rules leave it alone, a tone\'s own rule takes it, and no light does', () => {
    const css = sheet('parts.css');
    /* The rules a button of these attributes takes, each read as if the pointer were on it. */
    const rules = (attrs: string) => {
      const host = document.createElement('div');
      host.innerHTML = `<button class="kb-glass-button" data-kb-kind="primary" data-kb-tone="salty" ${attrs}></button>`;
      const own = [...css.matchAll(/([^{}]+)\{[^{}]*\}/gu)].flatMap((m) => m[1]!.split(/,(?![^(]*\))/u)).map((x) => x.trim()).filter((sel) => sel.startsWith('.kb-glass-button') && !sel.includes('::'));
      return own.filter((sel) => host.firstElementChild!.matches(sel.replace(/:is\(:hover\)|:hover/gu, '')));
    };
    const rest = rules('');
    const still = rest.filter((sel) => !sel.includes(':hover'));
    expect(still.length).toBeLessThan(rest.length);
    expect(still.some((sel) => sel.includes("[data-kb-tone='salty']"))).toBe(true);
    expect(rules('aria-disabled="true"').some((sel) => sel.startsWith(".kb-glass-button[aria-disabled='true']"))).toBe(true);
    expect(rules('aria-disabled="true" data-kb-wait-held=""').filter((sel) => sel !== '.kb-glass-button[data-kb-wait-held]')).toEqual(still);
    expect(declsOf(css, '.kb-glass-button[data-kb-wait-held]')).toEqual({ cursor: 'default' });
  });

  test('under reduced motion the bars run no animation and stand at four heights', () => {
    const css = sheet('spinner.css');
    const reduce = ":root[data-kb-motion='reduce'] .kb-spinner > i";
    expect(declsOf(css, reduce)['animation']).toBe('none');
    const heights = [1, 2, 3, 4].map((n) => declsOf(css, `${reduce}:nth-child(${n})`)['transform']);
    expect(heights).toEqual(['skewX(var(--kb-glass-skew)) scaleY(0.4)', 'skewX(var(--kb-glass-skew)) scaleY(0.6)', 'skewX(var(--kb-glass-skew)) scaleY(0.8)', 'skewX(var(--kb-glass-skew)) scaleY(1)']);
    const parts = sheet('parts.css');
    expect(declsOf(parts, ":root[data-kb-motion='reduce'] .kb-glass-button .kb-glass-label")['transition']).toBe('none');
  });
});

describe('a busy link button', () => {
  const kayfa = { ui: { copy: { siteName: 'Test Board' } } } as unknown as Kayfa;
  test('is busy while its load is out, ignores a second press, and is not busy once it lands', async () => {
    let resolve: (d: unknown) => void = () => undefined;
    const load = vi.fn(() => new Promise<unknown>((r) => { resolve = r; }));
    const routes: Route[] = [
      { path: '/', render: () => <GlassButton to="/t/a">Open it</GlassButton> },
      { path: '/t/:id', load, key: (p) => p.id!, render: () => <p>there</p> },
    ];
    window.history.replaceState(null, '', '/');
    render(<KayfaProvider value={kayfa}><RouterProvider><Routes routes={routes} /></RouterProvider></KayfaProvider>);
    const link = screen.getByRole('link', { name: 'Open it' });
    expect(link).not.toHaveAttribute('aria-busy');
    await userEvent.click(link);
    expect(screen.getByRole('link', { name: 'Open it' })).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(screen.getByRole('link', { name: 'Open it' }));
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => { resolve('doc'); });
    expect(screen.queryByRole('link', { name: 'Open it' })).toBeNull();
    expect(screen.getByText('there')).toBeInTheDocument();
  });

  /* A route with a loader the test answers by hand, and a button toward it. */
  function mountLink() {
    let resolve: (d: unknown) => void = () => undefined;
    let reject: (e: unknown) => void = () => undefined;
    const load = vi.fn(() => new Promise<unknown>((res, rej) => { resolve = res; reject = rej; }));
    const routes: Route[] = [
      { path: '/', render: () => <p>here</p> },
      { path: '/t/:id', load, key: (p) => p.id!, render: () => <p>there</p> },
    ];
    window.history.replaceState(null, '', '/');
    /* The button sits outside the routes, as a menu bar's does, so a failure screen does not take it away. */
    render(<KayfaProvider value={kayfa}><RouterProvider><GlassButton to="/t/a">Open it</GlassButton><Routes routes={routes} /></RouterProvider></KayfaProvider>);
    return { reject: (e: unknown) => reject(e) };
  }

  test('every way a button waits, a busy prop and a link\'s load out, is outside the idle rule that stills the spinner, and an idle one is inside it', async () => {
    const idleRule = '.kb-glass-button:not([data-kb-waiting])';
    const shown = (el: HTMLElement) => waitFor(() => expect(el.matches(idleRule)).toBe(false));
    mountLink();
    const link = () => screen.getByRole('link', { name: 'Open it' });
    expect(link().matches(idleRule)).toBe(true);
    await userEvent.click(link());
    await shown(link());
    expect(link().querySelector('.kb-spinner > i')).not.toBeNull();
    render(<KayfaProvider value={kayfa}><RouterProvider><GlassButton busy>Saving</GlassButton><GlassButton>Rest</GlassButton></RouterProvider></KayfaProvider>);
    await shown(screen.getByRole('button', { name: 'Saving' }));
    expect(screen.getByRole('button', { name: 'Rest' }).matches(idleRule)).toBe(true);
  });

  test('a load cancelled with Escape leaves the button on screen and not busy', async () => {
    mountLink();
    await userEvent.click(screen.getByRole('link', { name: 'Open it' }));
    expect(screen.getByRole('link', { name: 'Open it' })).toHaveAttribute('aria-busy', 'true');
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('link', { name: 'Open it' })).not.toHaveAttribute('aria-busy');
  });

  test('a load that fails leaves the button on screen and not busy', async () => {
    const { reject } = mountLink();
    await userEvent.click(screen.getByRole('link', { name: 'Open it' }));
    expect(screen.getByRole('link', { name: 'Open it' })).toHaveAttribute('aria-busy', 'true');
    await act(async () => { reject(new Error('down')); });
    expect(screen.getByRole('link', { name: 'Open it' })).not.toHaveAttribute('aria-busy');
  });

  test('a busy link with no pending load still does not navigate', async () => {
    window.history.replaceState(null, '', '/');
    renderInWorld(<GlassButton to="/elsewhere" busy>Go</GlassButton>);
    await userEvent.click(screen.getByRole('link', { name: 'Go' }));
    expect(window.location.pathname).toBe('/');
  });
});

describe('a button\'s tone (the glass screens plan, Task 1)', () => {
  const { rest: css } = forcedColors(sheet('parts.css'));
  const ALIVE = ':where(:not(:disabled, [aria-disabled=\'true\']), [data-kb-wait-held])';
  const rest = (tone: string) => declsOf(css, `.kb-glass-button[data-kb-kind='primary'][data-kb-tone='${tone}']${ALIVE}`);

  test('the tone is the mark on the control, and none is the neon\'s: no mark', () => {
    renderInWorld(<><GlassButton kind="primary" tone="salty">Spend</GlassButton><GlassButton kind="primary" tone="ready">Claim</GlassButton><GlassButton kind="primary">Plain</GlassButton><GlassButton to="/log" kind="primary" tone="ready">Go</GlassButton></>);
    expect(screen.getByRole('button', { name: 'Spend' })).toHaveAttribute('data-kb-tone', 'salty');
    expect(screen.getByRole('button', { name: 'Claim' })).toHaveAttribute('data-kb-tone', 'ready');
    expect(screen.getByRole('button', { name: 'Plain' })).not.toHaveAttribute('data-kb-tone');
    expect(screen.getByRole('link', { name: 'Go' })).toHaveAttribute('data-kb-tone', 'ready');
  });

  test('a salty primary has a fill at rest, the Salty fill with its dark ink, as the primary\'s ring and fill are written over', () => {
    const salty = rest('salty');
    expect(salty).toEqual({
      '--kb-control-border': 'var(--kb-glass-line-frame)',
      'border-color': 'var(--kb-glass-salty)',
      'background': 'var(--kb-glass-salty)',
      'color': 'var(--kb-glass-ink-salty)',
    });
  });

  test('a ready primary at rest is the primary\'s flat block in gold, with the gold\'s ink', () => {
    expect(rest('ready')).toEqual({
      '--kb-control-border': 'var(--kb-glass-line-frame)',
      'border-color': 'var(--kb-glass-ready)',
      'background': 'var(--kb-glass-ready)',
      'color': 'var(--kb-glass-ink-ready)',
    });
  });

  test('no primary at rest declares a ring or a fill stop, and no resting face holds a gradient', () => {
    for (const t of [undefined, 'ready', 'salty']) {
      const d = t ? rest(t) : declsOf(css, ".kb-glass-button[data-kb-kind='primary']");
      for (const name of Object.keys(d)) expect(name, `${t ?? 'plain'} primary`).not.toMatch(/^--kb-(ring|fill)-/u);
      expect(d['background'], `${t ?? 'plain'} primary`).not.toContain('gradient');
    }
    const tabs = sheet('tabs.css');
    const faces: Array<[string, string, string]> = [
      ['parts.css', ".kb-glass-button:where(:not([data-kb-kind='quiet']))", css],
      ['parts.css', ".kb-glass-button[data-kb-over]:where(:not([data-kb-kind='quiet']))", css],
      ['parts.css', '.kb-glass-stepper', css],
      ['tabs.css', '.kb-glass-tab', tabs],
      ['tabs.css', ":where(.kb-glass-tab)[data-kb-over]", tabs],
      ['tabs.css', ".kb-glass-tag[data-kb-tone='outline']", tabs],
    ];
    for (const [file, selector, text] of faces) {
      const d = declsOf(text, selector);
      expect(JSON.stringify(d), `${file} ${selector}`).not.toContain('gradient');
      expect(d['border-color'] ?? d['border'], `${file} ${selector}`).toContain('var(--kb-glass-control-edge)');
    }
    expect(declsOf(css, ".kb-glass-button:where(:not([data-kb-kind='quiet']))")['background']).toBe('color-mix(in srgb, var(--kb-glass-control-uses-solid) var(--kb-stand-in), var(--kb-glass-control-uses-fill))');
    expect(declsOf(css, ".kb-glass-button[data-kb-over]:where(:not([data-kb-kind='quiet']))")['background']).toBe('var(--kb-glass-pane-solid)');
    expect(declsOf(tabs, '.kb-glass-tab')['background']).toBe('color-mix(in srgb, var(--kb-glass-control-uses-solid) var(--kb-stand-in), var(--kb-glass-control-uses-fill))');
    expect(declsOf(tabs, ":where(.kb-glass-tab)[data-kb-over]")['background']).toBe('var(--kb-glass-pane-solid)');
  });

  test('the hairline is declared once, as the text color at the strong strength', () => {
    expect(declsOf(sheet('tokens.css'), ':root')['--kb-glass-control-edge']).toBe('color-mix(in srgb, var(--kb-glass-text) var(--kb-glass-strength-strong), transparent)');
  });

  test('over art, under the solid pane and in the high key a primary keeps its tone\'s fill: its rule stands after the solid faces in the sheet (source order)', () => {
    const primary = css.indexOf(".kb-glass-button[data-kb-kind='primary'] {");
    const solids = [".kb-glass-button[data-kb-over]:where(:not([data-kb-kind='quiet'])),", ":where(:root[data-kb-pane-solid]) .kb-glass-button:where(:not([data-kb-kind='quiet'])),", ":where(:root[data-kb-contrast='high']) .kb-glass-button:where(:not([data-kb-kind='quiet'])) {"];
    for (const needle of solids) expect(css.indexOf(needle), needle).toBeGreaterThan(-1);
    for (const needle of solids) expect(css.indexOf(needle), needle).toBeLessThan(primary);
    /* The solid faces' highest specificity is a class and an attribute (0,2,0), the primary's own, so a tie is settled by the order checked above. */
    expect(css.indexOf("[data-kb-over] .kb-glass-button:where(")).toBeGreaterThan(-1);
    expect(css.indexOf("[data-kb-over] .kb-glass-button:where("), '[data-kb-over] ancestor form').toBeLessThan(primary);
    const tones = [`[data-kb-tone='ready']${ALIVE}`, `[data-kb-tone='salty']${ALIVE}`];
    for (const t of tones) expect(css.indexOf(t), t).toBeGreaterThan(primary);
  });

  test('a disabled primary is still drawn by the disabled rule: the dashed edge and no fill', () => {
    const dis = declsOf(css, '.kb-glass-button:disabled');
    expect(dis['border']).toBe('var(--kb-glass-line-edge) dashed var(--kb-glass-text-hi)');
    expect(dis['background']).toBe('none');
    /* Neither tone's rule reaches a disabled control. */
    expect(css).toContain(`[data-kb-tone='ready']${ALIVE}`);
    expect(css).toContain(`[data-kb-tone='salty']${ALIVE}`);
    /* It stands after every resting face (the buttons', the primary's, each tone's) at a specificity no lower, so no kind or tone keeps its fill or edge: the rest set a border-color and a background the disabled rule's `border` and `none` follow. */
    const disabledAt = css.indexOf('.kb-glass-button:disabled,');
    for (const needle of [".kb-glass-button:where(:not([data-kb-kind='quiet'])) {", ".kb-glass-button[data-kb-kind='primary'] {", `[data-kb-tone='ready']${ALIVE} {`, `[data-kb-tone='salty']${ALIVE} {`]) {
      expect(css.indexOf(needle), needle).toBeGreaterThan(-1);
      expect(css.indexOf(needle), needle).toBeLessThan(disabledAt);
    }
    expect(css.indexOf('.kb-glass-button[aria-disabled=\'true\']:where(:not([data-kb-wait-held])) {')).toBeGreaterThan(disabledAt);
  });

  test('each tone sets its colors once, as properties on the mark, and the lit rules read only those', () => {
    const TONES = {
      ready: { '--kb-tone-hi': '--kb-glass-lit-ready-hi', '--kb-tone-fill': '--kb-glass-ready', '--kb-tone-text': '--kb-glass-ready-text', '--kb-tone-ink': '--kb-glass-ink-ready' },
      salty: { '--kb-tone-hi': '--kb-glass-lit-salty-hi', '--kb-tone-fill': '--kb-glass-salty', '--kb-tone-text': '--kb-glass-salty-text', '--kb-tone-ink': '--kb-glass-ink-salty' },
    } as const;
    for (const [tone, props] of Object.entries(TONES)) {
      const set = declsOf(css, `[data-kb-tone='${tone}']`);
      expect(Object.keys(set).sort(), tone).toEqual(Object.keys(props).sort());
      for (const [prop, token] of Object.entries(props)) expect(set[prop], `${tone} ${prop}`).toBe(`var(${token})`);
    }
    /* One set of lit rules for both tones: no rule of the sheet names a tone's own lit, text or ink token (Salty's ink is also the resting fill's), outside the two property blocks. */
    const rules = css.replace(/\[data-kb-tone='(?:ready|salty)'\](?::where\(:not\(:disabled, \[aria-disabled='true'\]\), \[data-kb-wait-held\]\))?\s*\{[^}]*\}/gu, '');
    expect(rules).not.toMatch(/--kb-glass-(?:lit|bloom)-(?:ready|salty)|--kb-glass-(?:ready|salty)-text|--kb-glass-ink-ready|--kb-tone-(?:lo|bloom)/u);
  });

  test('tokens.css declares every lit-high token the tones\' lit rules read', () => {
    const tokens = sheet('tokens.css');
    for (const name of ['--kb-glass-lit-salty-hi', '--kb-glass-lit-ready-hi', '--kb-glass-salty-text', '--kb-glass-ready-text']) expect(tokens, name).toContain(`${name}:`);
  });
});

describe('.kb-glass-earned (the glass screens plan, Task 1)', () => {
  const css = sheet('base.css');
  test('is one bloom behind the element, in the ready bloom and no color of its own, the lit control\'s size and blur, drawn at rest', () => {
    const own = declsOf(css, '.kb-glass-earned');
    expect(own['position']).toBe('relative');
    expect(own['isolation']).toBe('isolate');
    const bloom = declsOf(css, '.kb-glass-earned::after');
    expect(bloom['content']).toBe("''");
    expect(bloom['background'], 'the ready bloom unless a caller gives it a class\'s fill').toBe('var(--kb-glass-earned-bloom, var(--kb-glass-bloom-ready))');
    expect(bloom['filter']).toBe('blur(12px)');
    expect(bloom['inset']).toBe('-2px');
    expect(bloom['z-index']).toBe('-2');
    expect(bloom['pointer-events']).toBe('none');
    expect(Object.values(bloom).join(' ')).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/iu);
  });
  test('is not drawn in forced colors, which draw no bloom', () => {
    const { blocks } = forcedColors(css);
    expect(blocks.join('\n')).toMatch(/\.kb-glass-earned::after\s*\{[^}]*display:\s*none/u);
  });
  test('says in its header that nothing else may be drawn at rest', () => {
    const raw = fs.readFileSync(path.join(here, 'base.css'), 'utf8');
    const at = raw.indexOf('.kb-glass-earned {');
    expect(raw.slice(Math.max(0, at - 1200), at)).toMatch(/Nothing else may be/u);
    expect(raw.slice(Math.max(0, at - 1200), at), 'the third bloom is drawn behind what was just earned or just named').toMatch(/just earned or just named/u);
  });
});

describe('.kb-glass-keyline and .kb-glass-scrim (the glass screens plan, Task 1)', () => {
  const css = sheet('base.css');
  test('the keyline is two 1.5px drop-shadows of the field, and is off under forced colors', () => {
    const k = declsOf(forcedColors(css).rest, '.kb-glass-keyline')['filter']!;
    expect(k.match(/drop-shadow\(0 0 1\.5px var\(--kb-glass-field\)\)/gu)).toHaveLength(2);
    expect(forcedColors(css).blocks.join('\n')).toMatch(/\.kb-glass-keyline\s*\{[^}]*filter:\s*none/u);
  });
  test('the scrim blurs what is behind it, and does not where the platform asks for less transparency; its color is the caller\'s', () => {
    const s = declsOf(css.replace(/@media \(prefers-reduced-transparency: reduce\)\s*\{[^{}]*\{[^{}]*\}\s*\}/u, ''), '.kb-glass-scrim');
    expect(s['backdrop-filter']).toBe('blur(5px) saturate(0.7)');
    expect(s['background']).toBeUndefined();
    expect(s['background-color']).toBeUndefined();
    expect(css).toMatch(/@media \(prefers-reduced-transparency: reduce\)\s*\{\s*\.kb-glass-scrim\s*\{[^}]*backdrop-filter:\s*none/u);
  });
});

describe('.kb-glass-stat-row (the glass screens plan, Task 1)', () => {
  const css = sheet('parts.css');
  test('is a label and its control on one line, the control at the end, with a hairline between rows', () => {
    const row = declsOf(css, '.kb-glass-stat-row');
    expect(row['display']).toBe('flex');
    expect(row['justify-content']).toBe('space-between');
    expect(declsOf(css, '.kb-glass-stat-row + .kb-glass-stat-row')['border-top']).toContain('var(--kb-glass-edge-lo)');
  });
});

describe('--kb-stand-in: a surface in motion draws its solid color instead of its thin fill (the glass stand-in design, sections 1.1, 1.3, 1.6, 1.7)', () => {
  const base = sheet('base.css');
  const parts = sheet('parts.css');
  const tabsCss = sheet('tabs.css');
  const contrastCss = sheet('contrast.css');
  const BLURRED: ReadonlyArray<readonly [string, string, string, readonly string[]]> = [
    ['base.css', '.kb-glass-pane-face', forcedColors(base).rest, ['var(--kb-pane-solid)', 'var(--kb-pane-fill)']],
    ['parts.css', '.kb-page-head-slab > .kb-glass-pane-face', parts, ['var(--kb-pane-solid)', 'var(--kb-glass-slab-top)', 'var(--kb-glass-slab-foot)']],
    ['parts.css', ".kb-glass-button:where(:not([data-kb-kind='quiet']))", parts, ['var(--kb-glass-control-uses-solid)', 'var(--kb-glass-control-uses-fill)']],
    ['tabs.css', '.kb-glass-tab', tabsCss, ['var(--kb-glass-control-uses-solid)', 'var(--kb-glass-control-uses-fill)']],
  ];
  const NO_BLUR: ReadonlyArray<readonly [string, string, string]> = [
    ['base.css', ':root[data-kb-pane-solid] .kb-glass-pane-face', base],
    ['base.css', '.kb-glass-pane[data-kb-solid] > .kb-glass-pane-face', base],
    ['base.css', '.kb-glass-dialog .kb-glass-pane > .kb-glass-pane-face', base],
    ['base.css', '.kb-glass-dialog .kb-glass-button', base],
    ['base.css', ':root[data-kb-smoke-held] .kb-glass-page .kb-glass-pane-face', base],
    ['base.css', ':root[data-kb-smoke-held] .kb-glass-page .kb-glass-button', base],
    ['parts.css', '.kb-glass-button[data-kb-over]:where(:not([data-kb-kind=\'quiet\']))', parts],
    ['parts.css', ":where(:root[data-kb-contrast='high']) .kb-glass-button:where(:not([data-kb-kind='quiet']))", parts],
    ['parts.css', ".kb-glass-button[data-kb-kind='primary']", parts],
    ['parts.css', '.kb-glass-lit:is(:focus-visible, :active)', parts],
    ['parts.css', '.kb-glass-lit:is(:hover)', parts],
    ['parts.css', '.kb-glass-button:disabled', parts],
    ['tabs.css', ":where(.kb-glass-tab)[data-kb-over]", tabsCss],
    ['tabs.css', ":where(:root[data-kb-contrast='high']) .kb-glass-tab", tabsCss],
    ['tabs.css', '.kb-glass-dialog .kb-glass-tab', tabsCss],
    ['tabs.css', ":root[data-kb-smoke-held] .kb-glass-page .kb-glass-tab", tabsCss],
    ['contrast.css', ":root[data-kb-contrast='high'] .kb-glass-pane-face", contrastCss],
  ];

  test('the property is a percentage that does not inherit and starts at 0%', () => {
    const m = /@property --kb-stand-in\s*\{([^}]*)\}/.exec(base);
    expect(m, '@property --kb-stand-in in base.css').not.toBeNull();
    const d = Object.fromEntries(m![1]!.split(';').filter((x) => x.includes(':')).map((x) => { const i = x.indexOf(':'); return [x.slice(0, i).trim(), x.slice(i + 1).trim().replace(/^'|'$/g, '')]; }));
    expect(d).toEqual({ syntax: '<percentage>', inherits: 'false', 'initial-value': '0%' });
  });

  test('the exit duration and easing resolve per feel beside the enter', () => {
    expect(declsOf(base, ':root')['--kb-motion-exit']).toBe('var(--kb-motion-smooth-exit, 300ms)');
    expect(declsOf(base, ':root')['--kb-motion-feel-ease']).toBe('var(--kb-motion-smooth-ease, cubic-bezier(0.22, 1, 0.36, 1))');
    expect(declsOf(base, ":root[data-kb-motion-feel='snappy']")['--kb-motion-exit']).toBe('var(--kb-motion-snappy-exit, 140ms)');
    expect(declsOf(base, ":root[data-kb-motion-feel='snappy']")['--kb-motion-feel-ease']).toBe('var(--kb-motion-snappy-ease, cubic-bezier(0.22, 1, 0.36, 1))');
  });

  test('--kb-motion-ease is set nowhere, so the screen change and the ink keep the fallbacks they ease by on main (motion-gl.ts mirrors the screen\'s)', () => {
    for (const name of ['base.css', 'parts.css', 'tabs.css', 'contrast.css']) expect(sheet(name), name).not.toMatch(/--kb-motion-ease\s*:/u);
  });

  test.each(BLURRED)('%s: %s mixes the solid into its fill by --kb-stand-in', (_file, selector, text, names) => {
    const bg = declsOf(text, selector)['background'] ?? '';
    expect(bg).toContain('var(--kb-stand-in)');
    expect(bg).toContain('color-mix(in srgb,');
    for (const n of names) expect(bg, n).toContain(n);
  });

  test('the slab\'s light stays on top of its mixed gradient, and its spill and edge are not mixed', () => {
    const face = declsOf(parts, '.kb-page-head-slab > .kb-glass-pane-face')['background'] ?? '';
    expect(face.indexOf('radial-gradient')).toBeLessThan(face.indexOf('linear-gradient'));
    expect(declsOf(parts, '.kb-page-head-slab')['background']).not.toContain('--kb-stand-in');
    expect(declsOf(parts, ".kb-page-head-slab.kb-glass-pane[data-kb-cut='none'] > .kb-glass-pane-edge")['background']).not.toContain('--kb-stand-in');
  });

  test.each(BLURRED)('%s: %s eases --kb-stand-in with the exit duration, beside whatever it already transitions', (_file, selector, _text, _names) => {
    const t = declsOf(base, selector)['transition'] ?? declsOf(parts, selector)['transition'] ?? declsOf(tabsCss, selector)['transition'] ?? '';
    expect(t).toContain('--kb-stand-in var(--kb-motion-exit, 300ms) var(--kb-motion-feel-ease, ease-out)');
  });

  test.each(BLURRED)('%s: under a cut-off mark %s is solid at once', (_file, selector, text) => {
    const marked = declsOf(text === tabsCss ? tabsCss : base, `[data-kb-cut-off] ${selector}`);
    expect(marked['--kb-stand-in']).toBe('100%');
    expect(marked['transition-duration']).toBe('0s');
  });

  test.each(NO_BLUR)('%s: %s pins --kb-stand-in at 0%, beating the mark', (_file, selector, text) => {
    expect(declsOf(text, selector)['--kb-stand-in']).toBe('0% !important');
  });

  test('forced colors pins the face too, in the media block', () => {
    const block = forcedColors(base).blocks.join('\n');
    expect(declsOf(block, '.kb-glass-pane-face')['--kb-stand-in']).toBe('0% !important');
  });

  test('a rule that takes the blur away never leaves the stand-in free', () => {
    for (const [file, text] of [['base.css', base], ['parts.css', parts], ['tabs.css', tabsCss]] as const) {
      for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (!/(^|;)\s*backdrop-filter:\s*none\s*(;|$)/.test(m[2]!) || /^\s*\.kb-glass-scrim/.test(m[1]!)) continue;
        /* base.css names a tab only to blur it (base.test.tsx); tabs.css's rules with the same selectors carry the pin. */
        if (file === 'base.css' && m[1]!.split(',').every((x) => /\.kb-glass-tab\s*$/.test(x))) continue;
        expect(m[2], `${file}: ${m[1]!.trim().slice(0, 80)}`).toMatch(/--kb-stand-in:\s*0% !important/);
      }
    }
  });
});

describe('a wait that shows (issue #3042)', () => {
  test('a glass button fades the meter in as the label fades out', () => {
    const css = sheet('parts.css');
    expect(declsOf(css, '.kb-glass-button[data-kb-waiting] .kb-spinner')['opacity']).toBe('1');
    expect(declsOf(css, '.kb-glass-button[data-kb-waiting] .kb-glass-label')['opacity']).toBe('0');
  });

  test('a tile whose meter is hidden holds it still', () => {
    expect(declsOf(sheet('parts.css'), '.kb-wait-swap:not([data-kb-waiting]) > .kb-spinner > i')['animation']).toBe('none');
  });

  test('the vending machine\'s Buy says it is working with the pointer', () => {
    expect(declsOf(sheet('../vending/vending.css'), '.kb-vending-buy.kb-glass-button[data-kb-waiting]')['cursor']).toBe('progress');
  });
});
