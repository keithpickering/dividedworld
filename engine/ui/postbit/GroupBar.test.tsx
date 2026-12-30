import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { contrastFailures, tokensOf } from '../contrast.ts';
import { BannedBar, GroupBar, OFFICE_WORDS, OfficeBar } from './GroupBar.tsx';

const tokensCss = readFileSync(join(process.cwd(), 'engine/ui/tokens.css'), 'utf8');
/** The stylesheet with its comments gone, so a rule commented out is no rule. */
const css = readFileSync(join(process.cwd(), 'engine/ui/postbit/postbit.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
const tokens = tokensOf(tokensCss);

const look = { key: 'regulars', name: 'Regulars', color: '#2f6fb0', stripe: false, staff: false };
/** The body of the `@media (query)` block, nested rules included. */
function media(query: string): string {
  const start = css.indexOf(`@media (${query}) {`);
  if (start < 0) throw new Error(`no @media (${query})`);
  let depth = 0;
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(css.indexOf('{', start) + 1, i);
  }
  throw new Error(`unclosed @media (${query})`);
}
/** The pixel style's scope: the root's mark. */
const PIXEL = ':root[data-kb-bars="pixel"] ';
const GEL = ':root:not([data-kb-bars="pixel"]) ';
/** The gel style: any root that is neither pixel nor flat, so an unknown or empty mark is still the gel bar. */
const GELONLY = ':root:not([data-kb-bars="pixel"], [data-kb-bars="flat"]) ';
/** The selector of a block cut at its closing brace: the text between the last two braces. */
function selOf(block: string): string {
  const head = block.slice(0, Math.max(block.lastIndexOf('{'), 0));
  return head.slice(head.lastIndexOf('{') + 1);
}
const barOf = (container: HTMLElement): HTMLElement => container.firstElementChild as HTMLElement;
/** The declarations of the first rule whose selector is exactly `selector`. */
/** An OpenType font's em and its ascender and descender, read from its `head` and `hhea` tables. */
function fontMetrics(bytes: Buffer): { unitsPerEm: number; ascender: number; descender: number } {
  const tables = new Map<string, number>();
  for (let i = 0, n = bytes.readUInt16BE(4); i < n; i++) tables.set(bytes.toString('latin1', 12 + i * 16, 16 + i * 16), bytes.readUInt32BE(20 + i * 16));
  const head = tables.get('head')!;
  const hhea = tables.get('hhea')!;
  return { unitsPerEm: bytes.readUInt16BE(head + 18), ascender: bytes.readInt16BE(hhea + 4), descender: bytes.readInt16BE(hhea + 6) };
}

function rule(selector: string): string {
  const esc = selector.replace(/[.[\]()*+?^$|\\]/gu, '\\$&');
  const m = new RegExp(`(?:^|\\})\\s*${esc}\\s*\\{([^}]*)\\}`, 'u').exec(css);
  if (!m) throw new Error(`no rule ${selector}`);
  return m[1]!;
}

describe('outside the pack: the art URL', () => {
  test('an empty art is no art: the hatch face, nothing set', () => {
    const el = barOf(render(<GroupBar look={look} art="" />).container);
    expect(el.getAttribute('data-kb-face')).toBe('hatch');
    expect(el.style.getPropertyValue('--kb-bar-art')).toBe('');
  });

  test('a quote, a backslash and a parenthesis are escaped inside url("..."), so the declaration stays one value', () => {
    const el = barOf(render(<GroupBar look={look} art={'/a/x") ; background: red; /*\\(y).png'} />).container);
    const v = el.style.getPropertyValue('--kb-bar-art');
    expect(v).toBe('url("/a/x\\"\\) ; background: red; /*\\\\\\(y\\).png")');
    expect(el.getAttribute('data-kb-face')).toBe('art');
  });

  test('a padded art URL is trimmed: the face is art and the variable holds the trimmed URL', () => {
    const el = barOf(render(<GroupBar look={look} art=" /a.png " />).container);
    expect(el.getAttribute('data-kb-face')).toBe('art');
    expect(el.style.getPropertyValue('--kb-bar-art')).toBe('url("/a.png")');
  });

  test('a plain URL is written as it is', () => {
    expect(barOf(render(<GroupBar look={look} art="/a/cores.png" />).container).style.getPropertyValue('--kb-bar-art')).toBe('url("/a/cores.png")');
  });

  test.each([
    ['a newline', '/a/x\n.png', 'url("/a/x\\a .png")'],
    ['a carriage return and newline, as one break', '/a/x\r\n.png', 'url("/a/x\\a .png")'],
    ['a form feed', '/a/x\f.png', 'url("/a/x\\a .png")'],
    ['a close parenthesis', '/a/x).png', 'url("/a/x\\).png")'],
  ])('%s in the URL cannot end the string', (_n, art, want) => {
    expect(barOf(render(<GroupBar look={look} art={art} />).container).style.getPropertyValue('--kb-bar-art')).toBe(want);
  });

  test('an art of only whitespace is no art: the hatch face, nothing set', () => {
    const el = barOf(render(<GroupBar look={look} art="   " />).container);
    expect(el.getAttribute('data-kb-face')).toBe('hatch');
    expect(el.style.getPropertyValue('--kb-bar-art')).toBe('');
  });
});

describe('the banned bar', () => {
  test('its color is the engine\'s token, and no inline color stands in a theme\'s way', () => {
    const el = barOf(render(<BannedBar until="Dec 30" />).container);
    expect(el.style.getPropertyValue('--kb-group-color')).toBe('');
    expect(rule('.kb-group-bar[data-kb-banned]')).toMatch(/--kb-group-color:\s*var\(--kb-banned-bar-color\)/u);
    expect(tokens.light['--kb-banned-bar-color']).toBe('#b3261e');
  });

  test('a theme that sets a color its word cannot be read on is a contrast failure', () => {
    expect(contrastFailures(tokensCss).filter((f) => f.includes('--kb-banned-bar-color'))).toEqual([]);
    const pale = contrastFailures(tokensCss, ':root { --kb-banned-bar-color: #f2b8b5; }');
    expect(pale.some((f) => f.includes('--kb-banned-bar-color'))).toBe(true);
  });
});

describe('the office bar', () => {
  test('says its office in words and takes the instance color where it names one', () => {
    expect(OFFICE_WORDS).toEqual({ boss: 'Administrator', mod: 'Moderator' });
    const el = barOf(render(<OfficeBar office="mod" color="#2e7d4f" />).container);
    expect(el.textContent).toBe('Moderator');
    expect(el.childElementCount).toBe(0);
    expect(el.style.getPropertyValue('--kb-group-color')).toBe('#2e7d4f');
  });

  test('names no color: none is set, and the stylesheet gives the neutral token', () => {
    const el = barOf(render(<OfficeBar office="boss" />).container);
    expect(el.style.getPropertyValue('--kb-group-color')).toBe('');
    expect(rule('.kb-group-bar[data-kb-office]')).toMatch(/--kb-group-color:\s*var\(--kb-office-bar-color\)/u);
    expect(rule('.kb-group-bar[data-kb-class]')).toMatch(/--kb-group-color:\s*var\(--kb-office-bar-color\)/u);
  });

  test('an inline color wins over the office default: the default is not !important, and the inline one is set', () => {
    expect(rule('.kb-group-bar[data-kb-office]')).not.toContain('!important');
    const el = barOf(render(<OfficeBar office="mod" color="#2e7d4f" />).container);
    expect(el.style.getPropertyValue('--kb-group-color')).toBe('#2e7d4f');
    expect(el.style.getPropertyPriority('--kb-group-color')).toBe('');
  });
});

describe('the stylesheet draws the bar', () => {
  test('the face comes from bar-face.otf, drawn as a block', () => {
    expect(css).toMatch(/@font-face\s*\{[^}]*font-family:\s*"KayfaBB Bar"[^}]*url\("\.\/bar-face\.otf"\)[^}]*font-display:\s*block/u);
  });

  test('144 by 22, an edge 65% toward the halo, the lettering from the token, capitals, clipped without an ellipsis', () => {
    const r = rule(`${PIXEL}.kb-group-bar`);
    expect(r).toMatch(/width:\s*144px/u);
    expect(r).toMatch(/height:\s*22px/u);
    expect(r).toMatch(/max-width:\s*100%/u);
    expect(r).toMatch(/box-sizing:\s*border-box/u);
    expect(r).toMatch(/border:\s*2px solid color-mix\(in srgb, var\(--kb-group-color\) 35%, var\(--kb-group-bar-halo\) 65%\)/u);
    expect(r).toMatch(/font:\s*16px\/1 var\(--kb-font-bar\)/u);
    expect(r).toMatch(/text-transform:\s*uppercase/u);
    expect(r).toMatch(/text-align:\s*center/u);
    expect(r).toMatch(/white-space:\s*nowrap/u);
    expect(r).toMatch(/overflow:\s*hidden/u);
    expect(r).not.toContain('ellipsis');
    expect(r).toMatch(/color:\s*var\(--kb-group-bar-ink\)/u);
  });

  test("the capitals' top sits three art pixels (6px) under the bar's top, read from the font's own metrics", () => {
    const font = fontMetrics(readFileSync(join(process.cwd(), 'engine/ui/postbit/bar-face.otf')));
    const r = rule(`${PIXEL}.kb-group-bar`);
    const [, size, lineHeight] = /font:\s*(\d+)px\/(\d+(?:\.\d+)?)\s/u.exec(r)!.map(Number);
    const edge = Number(/border:\s*(\d+)px solid/u.exec(r)![1]);
    const padTop = Number(/padding:\s*(\d+)px/u.exec(r)![1]);
    const scale = size! / font.unitsPerEm;
    /* The line box is font-size × line-height; the font's content area (ascender to descender) is centered in it, and the capitals'
       top is the ascender, since a capital is as tall as the face's rows. */
    const halfLeading = (size! * lineHeight! - (font.ascender - font.descender) * scale) / 2;
    const capTop = edge + padTop + halfLeading;
    expect(capTop).toBe(6);
    const capHeight = font.ascender * scale;
    expect(capHeight).toBe(10);
    expect(22 - capTop - capHeight).toBe(6);
  });

  test('the outline is eight text-shadows at 2px in the halo, with no blur', () => {
    const shadow = /text-shadow:([^;]*);/u.exec(rule(`${PIXEL}.kb-group-bar`))![1]!.split(',').map((x) => x.trim().replace(/\s+/gu, ' '));
    expect(shadow).toHaveLength(8);
    expect(new Set(shadow).size).toBe(8);
    for (const part of shadow) expect(part).toMatch(/^(?:0|-?2px) (?:0|-?2px) 0 var\(--kb-group-bar-halo\)$/u);
  });

  test('the hatch is a mask tile drawn without blending, 28% toward the ink, with the bevel 40% toward the ink and 25% toward the halo', () => {
    expect(css).toMatch(/\.kb-group-bar\[data-kb-face="hatch"\]::before\s*\{[^}]*color-mix\(in srgb, var\(--kb-group-color\) 72%, var\(--kb-group-bar-ink\) 28%\)/u);
    expect(css).toContain('shape-rendering=\'crispEdges\'');
    expect(css).toMatch(/mask-image:\s*url\("data:image\/svg\+xml/u);
    const face = css.slice(css.indexOf('[data-kb-face="hatch"],'), css.indexOf('[data-kb-face="art"]'));
    expect(face).toContain('var(--kb-group-color) 60%, var(--kb-group-bar-ink) 40%');
    expect(face).toContain('var(--kb-group-color) 75%, var(--kb-group-bar-halo) 25%');
  });

  test('the stripe is bands of the color and of the color 45% toward the halo, with the same bevel', () => {
    expect(css).toMatch(/\[data-kb-face="stripe"\]::before\s*\{[^}]*color-mix\(in srgb, var\(--kb-group-color\) 55%, var\(--kb-group-bar-halo\) 45%\)/u);
    expect(css).toMatch(/\[data-kb-face="hatch"\],\s*:root\[data-kb-bars="pixel"\] \.kb-group-bar\[data-kb-face="stripe"\]\s*\{/u);
  });

  test('the art face is the picture at 144 by 22, pixelated, with no hatch and no bevel, the edge over its outer pixel', () => {
    const r = rule(`${PIXEL}.kb-group-bar[data-kb-face="art"]`);
    expect(r).toMatch(/background:[^;]*var\(--kb-bar-art\)/u);
    expect(r).toMatch(/background:[^;]*0 0 \/ 144px 22px/u);
    expect(r).toMatch(/background-origin:\s*border-box/u);
    expect(r).toMatch(/image-rendering:\s*pixelated/u);
    expect(css).toMatch(/\[data-kb-face="art"\]::before\s*\{[^}]*display:\s*none/u);
    expect(r).not.toContain('linear-gradient');
  });

  test('more contrast: the edge goes to the halo and the pattern goes, the outlined lettering stays', () => {
    const m = media('prefers-contrast: more');
    expect(m).toMatch(/\.kb-group-bar\s*\{[^}]*border-color:\s*var\(--kb-group-bar-halo\)/u);
    expect(m).toMatch(/\.kb-group-bar::before\s*\{[^}]*display:\s*none/u);
    const pixel = /:root\[data-kb-bars="pixel"\] \.kb-group-bar\s*\{([^}]*)\}/u.exec(m)![1]!;
    expect(pixel).not.toContain('text-shadow');
  });

  test('forced colors: system colors for the edge, the lettering and the ground, no outline, no pattern', () => {
    const m = media('forced-colors: active');
    const bar = /\.kb-group-bar\[data-kb-face\]\s*\{([^}]*)\}/u.exec(m)?.[1] ?? '';
    expect(bar).toMatch(/forced-color-adjust:\s*none/u);
    expect(bar).toMatch(/border-color:\s*CanvasText/u);
    expect(bar).toMatch(/(?:^|[\s;])color:\s*CanvasText/u);
    expect(bar).toMatch(/background:\s*Canvas\s*;/u);
    expect(bar).toMatch(/text-shadow:\s*none/u);
    expect(m).toMatch(/\.kb-group-bar::before\s*\{[^}]*display:\s*none/u);
  });
});

describe('the tokens', () => {
  test('the six shape tokens are gone, the ink and the halo stay, and the office color and the family are new', () => {
    for (const gone of ['width', 'height', 'radius', 'edge', 'font', 'gloss']) expect(tokensCss).not.toContain(`--kb-group-bar-${gone}:`);
    for (const kept of ['--kb-group-bar-ink', '--kb-group-bar-halo', '--kb-office-bar-color', '--kb-font-bar']) {
      expect(tokens.light[kept], kept).toBeTruthy();
    }
    expect(tokens.light['--kb-font-bar']).toContain('"KayfaBB Bar"');
  });
});

describe('outside the pack: the bar is never cut or spread', () => {
  const thread = readFileSync(join(process.cwd(), 'engine/ui/thread/thread.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');

  test('the side postbit column is never narrower than the bar plus the postbit padding, both read from one value each', () => {
    const col = /--kb-postbit-column:\s*([^;]+);/u.exec(thread)![1]!;
    const pad = /--kb-postbit-pad:\s*([^;]+);/u.exec(thread)![1]!.trim();
    expect(Number(pad)).toBe(0.06);
    const barWidth = /(\d+px)/u.exec(rule(`${PIXEL}.kb-group-bar`).match(/(?:^|;)\s*width:\s*(\d+px)/u)![1]!)![1]!;
    expect(col).toMatch(new RegExp(`^minmax\\(\\s*max\\(\\s*8em,\\s*calc\\(${barWidth} / \\(1 - 2 \\* var\\(--kb-postbit-pad\\)\\)\\)\\s*\\),`, 'u'));
    const postbit = /\.kb-act-grid > \.kb-postbit,\s*\.kb-act-grid > \.kb-postbit-system\s*\{[^}]*\}/u.exec(thread)![0];
    expect(postbit).toMatch(/padding:\s*0\.5em calc\(var\(--kb-postbit-pad\) \* 100%\)/u);
    const head = /\.kb-acts-head > span\s*\{[^}]*\}/u.exec(thread)![0];
    expect(head).toMatch(/padding:\s*0\.45em calc\(var\(--kb-postbit-pad\) \* 100%\)/u);
  });

  test('the two bars sit 2px apart: the bar has no margin inside the group column', () => {
    expect(rule(':root .kb-postbit-group .kb-group-bar')).toMatch(/margin:\s*0\b/u);
  });

  test('the comment on forced colors and more contrast does not claim the outline stays in forced colors', () => {
    const raw = readFileSync(join(process.cwd(), 'engine/ui/postbit/postbit.css'), 'utf8');
    expect(raw).not.toMatch(/the face's pattern goes, the words and the outline stay/u);
  });
});

describe("outside the pack: the profile preview's postbit holds the bar whole", () => {
  test('its side column is at least the bar plus the side padding', () => {
    const css = readFileSync(join(process.cwd(), 'engine/ui/profile-edit/profile-edit.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
    const col = Number(/\.kb-profile-preview-post\s*\{[^}]*grid-template-columns:\s*(\d+)px/u.exec(css)![1]);
    const pad = Number(/\.kb-profile-preview-side\s*\{[^}]*padding:\s*\d+px (\d+)px/u.exec(css)![1]);
    const bar = Number(/(?:^|;)\s*width:\s*(\d+)px/u.exec(rule(`${PIXEL}.kb-group-bar`))![1]);
    expect(col).toBeGreaterThanOrEqual(bar + 2 * pad);
  });
});

describe('outside the pack: the smooth URL', () => {
  test.each([
    ['a newline', '/a/x\n.svg', 'url("/a/x\\a .svg")'],
    ['a carriage return and newline, as one break', '/a/x\r\n.svg', 'url("/a/x\\a .svg")'],
    ['a form feed', '/a/x\f.svg', 'url("/a/x\\a .svg")'],
  ])('%s in the URL cannot end the string', (_n, smooth, want) => {
    expect(barOf(render(<GroupBar look={look} smooth={smooth} />).container).style.getPropertyValue('--kb-bar-smooth')).toBe(want);
  });

  test('a padded smooth URL is trimmed', () => {
    const el = barOf(render(<GroupBar look={look} smooth=" /a/cores.svg " />).container);
    expect(el.style.getPropertyValue('--kb-bar-smooth')).toBe('url("/a/cores.svg")');
    expect(el.hasAttribute('data-kb-smooth')).toBe(true);
  });

  test('an office bar is plain and never smooth', () => {
    for (const color of [undefined, '#2e7d4f']) {
      const el = barOf(render(<OfficeBar office="boss" color={color} />).container);
      expect(el.getAttribute('data-kb-ground')).toBe('plain');
      expect(el.hasAttribute('data-kb-smooth')).toBe(false);
      expect(el.style.getPropertyValue('--kb-bar-smooth')).toBe('');
    }
  });
});

describe('the stylesheet: three styles, one mark', () => {
  test('every pixel rule is scoped to the root mark, and none reads the ground or the smooth mark', () => {
    const blocks = css.split('}').flatMap((b) => selOf(b).split(',')).filter((sel) => sel.includes(PIXEL.trim()));
    expect(blocks.length).toBeGreaterThan(6);
    for (const sel of blocks) expect(sel).not.toMatch(/data-kb-ground|data-kb-smooth/u);
    /* Every rule that reads the face is a pixel rule. */
    for (const sel of css.split('}').map(selOf).filter((x) => x.includes('data-kb-face'))) expect(sel).toContain(PIXEL.trim());
  });

  test('the gel and flat rules never read the face', () => {
    for (const sel of css.split('}').map(selOf)) {
      if (!/data-kb-ground|data-kb-smooth/u.test(sel)) continue;
      for (const one of sel.split(',')) if (!one.includes(PIXEL.trim())) expect(one).not.toContain('data-kb-face');
    }
    expect(css).toContain(`${GEL}.kb-group-bar`);
    expect(css).toContain(':root[data-kb-bars="flat"] .kb-group-bar');
  });

  test('gel and flat: 144 by 19, an edge 55% toward the halo, Verdana-first bold 10px, tracked capitals, an ellipsis', () => {
    const r = rule(`${GEL}.kb-group-bar`);
    expect(r).toMatch(/width:\s*144px/u);
    expect(r).toMatch(/max-width:\s*100%/u);
    expect(r).toMatch(/height:\s*19px/u);
    expect(r).toMatch(/box-sizing:\s*border-box/u);
    expect(r).toMatch(/border:\s*1px solid color-mix\(in srgb, var\(--kb-group-color\) 45%, var\(--kb-group-bar-halo\) 55%\)/u);
    expect(r).toMatch(/font:\s*bold 10px\/17px var\(--kb-font-bar-smooth\)/u);
    expect(r).toMatch(/letter-spacing:\s*0\.09em/u);
    expect(r).toMatch(/text-transform:\s*uppercase/u);
    expect(r).toMatch(/text-align:\s*center/u);
    expect(r).toMatch(/white-space:\s*nowrap/u);
    expect(r).toMatch(/overflow:\s*hidden/u);
    expect(r).toMatch(/text-overflow:\s*ellipsis/u);
    expect(r).toMatch(/color:\s*var\(--kb-group-bar-ink\)/u);
    expect(r).not.toContain('--kb-font-bar)');
    const shadow = [...r.matchAll(/(-?1px|0) (-?1px|0) 0 color-mix\(in srgb, var\(--kb-group-color\) 35%, var\(--kb-group-bar-halo\) 65%\)/gu)].map((m) => `${m[1]} ${m[2]}`);
    expect(shadow).toHaveLength(8);
    expect(new Set(shadow).size).toBe(8);
    expect(/text-shadow:[^;]*;/u.exec(r)![0].match(/ 0 color-mix/gu)).toHaveLength(8);
  });

  test('gel: corners, a highlight under the top edge and a shadow under the bar; flat has none of the three', () => {
    const gel = rule(`${GELONLY}.kb-group-bar`);
    expect(gel).toMatch(/border-radius:\s*3px/u);
    expect(gel).toMatch(/box-shadow:\s*inset 0 1px 0 color-mix\([^)]*var\(--kb-group-bar-ink\)[^)]*transparent\),\s*0 1px 0 color-mix\([^)]*var\(--kb-group-bar-halo\)[^)]*transparent\)/u);
    // A hard shadow, with no blur: a bar drawn on the glass (the profile editor) may not blur at rest (e2e/glass-rest.ts).
    expect(gel).not.toMatch(/box-shadow:[^;]*\s0 1px [1-9]/u);
    const flat = rule(':root[data-kb-bars="flat"] .kb-group-bar');
    expect(flat).not.toMatch(/border-radius:\s*[1-9]/u);
    expect(flat).not.toMatch(/box-shadow:(?!\s*none)/u);
    expect(flat).toMatch(/border-radius:\s*0/u);
    expect(flat).toMatch(/box-shadow:\s*none/u);
  });

  test('gel plain is the four-stop gloss; flat plain is the color', () => {
    const gel = rule(`${GELONLY}.kb-group-bar[data-kb-ground="plain"]`);
    expect(gel).toContain('var(--kb-group-color) 62%, var(--kb-group-bar-ink) 38%');
    expect(gel).toContain('var(--kb-group-color) 92%, var(--kb-group-bar-ink) 8%) 48%');
    expect(gel).toMatch(/var\(--kb-group-color\) 52%/u);
    expect(gel).toContain('var(--kb-group-color) 80%, var(--kb-group-bar-halo) 20%');
    expect(rule(':root[data-kb-bars="flat"] .kb-group-bar[data-kb-ground="plain"]')).toMatch(/background:\s*var\(--kb-group-color\);\s*$/u);
  });

  test('the stripe is 7px bands of the color and of the color 50% toward the halo, with the gloss over it on gel only', () => {
    const flat = rule(':root[data-kb-bars="flat"] .kb-group-bar[data-kb-ground="stripe"]');
    expect(flat).toMatch(/repeating-linear-gradient\(135deg, var\(--kb-group-color\) 0 7px, color-mix\(in srgb, var\(--kb-group-color\) 50%, var\(--kb-group-bar-halo\) 50%\) 7px 14px\)/u);
    expect(flat).not.toContain('--kb-group-bar-ink');
    const gel = rule(`${GELONLY}.kb-group-bar[data-kb-ground="stripe"]`);
    expect(gel).toContain('repeating-linear-gradient(135deg');
    expect(gel).toMatch(/var\(--kb-group-bar-ink\) 38%, transparent\)/u);
    expect(gel).toMatch(/var\(--kb-group-bar-halo\) 20%, transparent\)/u);
  });

  test('the smooth picture is 144 by 19 from the border box in place of the ground; gel lays the gloss over it, flat does not', () => {
    const flat = rule(':root[data-kb-bars="flat"] .kb-group-bar[data-kb-smooth]');
    expect(flat).toMatch(/background:[^;]*var\(--kb-bar-smooth\) 0 0 \/ 144px 19px no-repeat/u);
    expect(flat).toMatch(/background-origin:\s*border-box/u);
    expect(flat).not.toContain('--kb-group-bar-ink');
    const gel = rule(`${GELONLY}.kb-group-bar[data-kb-smooth]`);
    expect(gel).toMatch(/background:[^;]*var\(--kb-bar-smooth\) 0 0 \/ 144px 19px no-repeat/u);
    expect(gel).toContain('var(--kb-group-bar-ink) 38%, transparent');
    expect(gel).toMatch(/background-origin:\s*border-box/u);
  });

  test('the pixel font is not named by a gel or flat rule, and its @font-face stays', () => {
    expect(css).toContain('@font-face');
    for (const block of css.split('}')) {
      const [sel, body] = block.split('{');
      if (body && /--kb-font-bar(?![\w-])/u.test(body)) expect(sel).toContain(PIXEL.trim());
    }
  });

  test('more contrast: in gel and flat the edge and the outline are the halo and the ground is the color alone', () => {
    const m = media('prefers-contrast: more');
    expect(m).toMatch(/:root:not\(\[data-kb-bars="pixel"\]\) \.kb-group-bar\[data-kb-ground\]\[data-kb-smooth\][^{]*\{[^}]*border-color:\s*var\(--kb-group-bar-halo\)/u);
    const block = /:root:not\(\[data-kb-bars="pixel"\]\) \.kb-group-bar\[data-kb-ground\][^{]*\{([^}]*)\}/u.exec(m)![1]!;
    expect(block).toMatch(/background:\s*var\(--kb-group-color\)/u);
    expect(block).toMatch(/text-shadow:(?:[^;]*var\(--kb-group-bar-halo\)){8}/u);
    expect(block).not.toContain('--kb-bar-smooth');
    // The gel bar's highlight and shadow are part of its gloss, so they go with it.
    expect(block).toMatch(/box-shadow:\s*none/u);
  });

  test('forced colors: gel and flat take the system colors, no outline, no gloss, no picture', () => {
    const m = media('forced-colors: active');
    const block = /:root:not\(\[data-kb-bars="pixel"\]\) \.kb-group-bar\[data-kb-ground\]\[data-kb-smooth\][^{]*\{([^}]*)\}/u.exec(m)![1]!;
    expect(block).toMatch(/forced-color-adjust:\s*none/u);
    expect(block).toMatch(/border-color:\s*CanvasText/u);
    expect(block).toMatch(/(?:^|[\s;])color:\s*CanvasText/u);
    expect(block).toMatch(/background:\s*Canvas\s*;/u);
    expect(block).toMatch(/text-shadow:\s*none/u);
    expect(block).toMatch(/box-shadow:\s*none/u);
  });

  test('the gel rules do not depend on the mark being absent', () => {
    expect(css).not.toMatch(/:not\(\[data-kb-bars\]\)/u);
    expect(css).toContain(`${GELONLY}.kb-group-bar[data-kb-ground="plain"]`);
  });

  test('a striped group with a picture keeps its bands between the picture and the color, in gel and flat', () => {
    const bands = 'repeating-linear-gradient(135deg, var(--kb-group-color) 0 7px, color-mix(in srgb, var(--kb-group-color) 50%, var(--kb-group-bar-halo) 50%) 7px 14px)';
    const gel = rule(`${GELONLY}.kb-group-bar[data-kb-ground="stripe"][data-kb-smooth]`);
    expect(gel).toMatch(/background:[^;]*var\(--kb-group-bar-ink\) 38%, transparent[\s\S]*var\(--kb-bar-smooth\) 0 0 \/ 144px 19px no-repeat,\s*repeating-linear-gradient\(135deg/u);
    expect(gel).toContain(bands);
    const flat = rule(':root[data-kb-bars="flat"] .kb-group-bar[data-kb-ground="stripe"][data-kb-smooth]');
    expect(flat).toMatch(/background:\s*var\(--kb-bar-smooth\) 0 0 \/ 144px 19px no-repeat,\s*repeating-linear-gradient\(135deg/u);
    expect(flat).toContain(bands);
    expect(flat).toMatch(/background-origin:\s*border-box/u);
  });

  test('the art face has one ::before rule, and the dead comment is gone', () => {
    expect(css.match(/\[data-kb-face="art"\]::before/gu)).toHaveLength(1);
    expect(readFileSync(join(process.cwd(), 'engine/ui/postbit/postbit.css'), 'utf8')).not.toContain('More contrast and forced colors keep the lettering');
  });

  test('the office bar takes its color in every style: its rule is not scoped', () => {
    expect(css).toMatch(/(?:^|\})\s*\.kb-group-bar\[data-kb-office\]\s*\{/u);
  });
});

describe('the tokens: the smooth face', () => {
  test('--kb-font-bar-smooth is a Verdana-first stack beside --kb-font-bar', () => {
    expect(tokens.light['--kb-font-bar-smooth']).toBe('Verdana, Geneva, "DejaVu Sans", sans-serif');
    expect(tokensCss.indexOf('--kb-font-bar-smooth:')).toBeGreaterThan(tokensCss.indexOf('--kb-font-bar:'));
  });

  test("the block's comment says the bar has three styles and a theme sets none of the tokens", () => {
    expect(tokensCss).toMatch(/three styles/u);
    expect(tokensCss).toMatch(/picks a style by name and\s+\*\s+sets none of these/u);
  });
});
