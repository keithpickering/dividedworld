import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { tokensOf } from '../contrast.ts';
import { GroupBar, OFFICE_WORDS, OfficeBar } from './GroupBar.tsx';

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
    const r = rule('.kb-group-bar');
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
    const r = rule('.kb-group-bar');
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
    const shadow = /text-shadow:([^;]*);/u.exec(rule('.kb-group-bar'))![1]!.split(',').map((x) => x.trim().replace(/\s+/gu, ' '));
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
    expect(css).toMatch(/\[data-kb-face="hatch"\],\s*\.kb-group-bar\[data-kb-face="stripe"\]\s*\{/u);
  });

  test('the art face is the picture at 144 by 22, pixelated, with no hatch and no bevel, the edge over its outer pixel', () => {
    const r = rule('.kb-group-bar[data-kb-face="art"]');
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
    expect(m).not.toContain('text-shadow');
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
    const barWidth = /(\d+px)/u.exec(rule('.kb-group-bar').match(/(?:^|;)\s*width:\s*(\d+px)/u)![1]!)![1]!;
    expect(col).toMatch(new RegExp(`^minmax\\(\\s*max\\(\\s*8em,\\s*calc\\(${barWidth} / \\(1 - 2 \\* var\\(--kb-postbit-pad\\)\\)\\)\\s*\\),`, 'u'));
    const postbit = /\.kb-act-grid > \.kb-postbit,\s*\.kb-act-grid > \.kb-postbit-system\s*\{[^}]*\}/u.exec(thread)![0];
    expect(postbit).toMatch(/padding:\s*0\.5em calc\(var\(--kb-postbit-pad\) \* 100%\)/u);
    const head = /\.kb-acts-head > span\s*\{[^}]*\}/u.exec(thread)![0];
    expect(head).toMatch(/padding:\s*0\.45em calc\(var\(--kb-postbit-pad\) \* 100%\)/u);
  });

  test('the two bars sit 2px apart: the bar has no margin inside the group column', () => {
    expect(rule('.kb-postbit-group .kb-group-bar')).toMatch(/margin:\s*0\b/u);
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
    const bar = Number(/(?:^|;)\s*width:\s*(\d+)px/u.exec(rule('.kb-group-bar'))![1]);
    expect(col).toBeGreaterThanOrEqual(bar + 2 * pad);
  });
});
