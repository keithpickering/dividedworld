/**
 * The Season, Rankings and Log tables stand on the page's own left edge, as its text does, and on the phone the column heads
 * they hide for the eye do not lay a table wider than the column (the layout check names each such row: e2e/glass-layout.ts, refusal 2).
 */
import fs from 'node:fs';
import { describe, expect, test } from 'vitest';

const css = (f: string) => fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = (text: string, selector: string): string[] => [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1]!.split(',').map((s) => s.replace(/\s+/g, ' ').trim()).includes(selector)).map((m) => m[2]!);
const PHONE = ":where(:root[data-kb-layout='phone'])";

describe('the rankings table', () => {
  const text = css('engine/ui/rankings/rankings.css');
  test('its first column starts at the left edge of the page\'s text, an own row\'s band drawn outside it', () => {
    for (const sel of ['.kb-rankings-table th.kb-rankings-place', '.kb-rankings-table td.kb-rankings-place']) {
      expect(rules(text, sel).join(';')).not.toMatch(/padding-left:\s*[1-9]/);
    }
    expect(rules(text, '.kb-rankings-table tr[data-kb-own] td:first-child').join(';')).not.toMatch(/padding-left/);
    expect(rules(text, '.kb-rankings-table tr[data-kb-own] td:first-child::before').join(';')).toMatch(/left:\s*calc\(var\(--kb-rankings-reach\) \* -1\)/);
    const reaches = [...text.matchAll(/--kb-rankings-reach:\s*([^;]+);/g)].map((m) => m[1]!);
    expect(reaches.length).toBeGreaterThan(0);
    for (const reach of reaches) expect(reach).toMatch(/^[1-9]\d*px$/);
    expect(rules(text, `${PHONE} .kb-rankings-table tbody tr`).join(';')).toMatch(/padding:\s*var\(--kb-glass-space-s\) 0;/);
  });
  test('the phone\'s hidden head row is no table row', () => {
    expect(rules(text, `${PHONE} .kb-rankings-table thead tr`).join(';')).toMatch(/display:\s*block/);
    expect(rules(text, `${PHONE} .kb-rankings-table thead th`).join(';')).toMatch(/display:\s*block[^]*position:\s*absolute[^]*width:\s*1px[^]*clip-path:\s*inset\(50%\)/);
  });
});

describe('the log table', () => {
  const text = css('engine/ui/log/log.css');
  test('the phone\'s hidden head row is no table row', () => {
    expect(rules(text, `${PHONE} .kb-log-table thead tr`).join(';')).toMatch(/display:\s*block/);
    expect(rules(text, `${PHONE} .kb-log-table thead th`).join(';')).toMatch(/display:\s*block[^]*position:\s*absolute[^]*width:\s*1px[^]*clip-path:\s*inset\(50%\)/);
  });
  test('on the phone no cell keeps the desk layout\'s column width, which would lay a row wider than the column', () => {
    for (const c of ['td.kb-log-when', 'td.kb-log-what', 'td.kb-log-num', 'td:last-child']) {
      expect(rules(text, `${PHONE} .kb-log-table tbody > tr > ${c}`).join(';'), c).toMatch(/width:\s*auto/);
    }
  });
});

describe('the period table (board-look plan, Task 3)', () => {
  const base = css('engine/ui/base.css');
  const frame = css('engine/ui/frame/frame.css');
  const tokens = css('engine/ui/tokens.css');
  test('a table is drawn as cellspacing="1" was: separate borders, a 1px gap that is the grid, and an edge that is the frame', () => {
    const own = rules(base, '.kb-table').join(';');
    expect(own).toMatch(/border-collapse:\s*separate/);
    expect(own).toMatch(/border-spacing:\s*1px/);
    expect(own).toMatch(/background:\s*var\(--kb-grid\)/);
    expect(own).toMatch(/border:\s*1px solid var\(--kb-frame\)/);
  });
  test('the heads, the alternating rows and the count cell read their tokens, and a cell has no border of its own', () => {
    expect(rules(base, '.kb-table th').join(';')).toMatch(/background:\s*var\(--kb-head-bg\)[^]*color:\s*var\(--kb-head-fg\)[^]*text-shadow:\s*var\(--kb-head-shadow\)/);
    const td = rules(base, '.kb-table td').join(';');
    expect(td).toMatch(/background:\s*var\(--kb-row-1\)/);
    expect(td).not.toMatch(/border:/);
    expect(rules(base, '.kb-table th').join(';')).not.toMatch(/(^|;)\s*border:/);
    expect(rules(base, '.kb-table :where(tbody > tr:nth-child(even)) > td').join(';')).toMatch(/background:\s*var\(--kb-row-2\)/);
    expect(rules(base, '.kb-table td.kb-num').join(';')).toMatch(/background:\s*var\(--kb-row-3\)/);
    expect(rules(base, '.kb-table td.kb-bar').join(';')).toMatch(/background:\s*var\(--kb-bar-bg\)[^]*color:\s*var\(--kb-bar-fg\)[^]*text-shadow:\s*var\(--kb-bar-shadow\)/);
  });
  test('selection, the focus ring and the scrollbar read their tokens', () => {
    expect(rules(base, '::selection').join(';')).toMatch(/--kb-selection-bg/);
    expect(rules(base, ':focus-visible').join(';')).toMatch(/outline:\s*2px solid var\(--kb-focus\)/);
    expect(rules(base, '*').join(';')).toMatch(/scrollbar-color:\s*var\(--kb-scrollbar-thumb\) var\(--kb-scrollbar-track\)/);
  });
  test('the banner and the boards\' bar are one block on their tokens', () => {
    /* The theme's art, if any, lies over the banner's ground (BannerArt); the ground is still the token. */
    expect(rules(frame, '.kb-banner').join(';')).toMatch(/background:\s*var\(--kb-banner-art-now, none\)[^;]*repeat-x, var\(--kb-banner-scene-now\), var\(--kb-banner-glow-now\), var\(--kb-banner-bg\)/);
    expect(rules(frame, '.kb-logo').join(';')).toMatch(/color:\s*var\(--kb-logo-fg\)[^]*text-shadow:\s*var\(--kb-logo-shadow\)/);
    /* A fill laid over each word of the name, its edge drawn over the fill: a copy of the word that no reader hears or copies. */
    const fill = rules(frame, '.kb-logo-word::after').join(';');
    expect(fill).toMatch(/content:\s*attr\(data-kb-text\) \/ ""/);
    expect(fill).toMatch(/background:\s*var\(--kb-logo-fill\)[^]*background-clip:\s*text[^]*-webkit-text-stroke:\s*var\(--kb-logo-fill-edge-width\) var\(--kb-logo-fill-edge-color\)/);
    expect(rules(frame, '.kb-logo-word:nth-child(even)::after').join(';')).toMatch(/background:\s*var\(--kb-logo-fill-2\)/);
    /* A band between the word's edge and its fill: a second copy, under the fill, stroked and filled in the band's color, so the band runs whole round every letter. */
    const band = rules(frame, '.kb-logo-word::before').join(';');
    expect(band).toMatch(/content:\s*attr\(data-kb-text\) \/ ""/);
    expect(band).toMatch(/color:\s*var\(--kb-logo-band-color\)[^]*-webkit-text-stroke:\s*var\(--kb-logo-band-width\) var\(--kb-logo-band-color\)[^]*text-shadow:\s*none/);
    /* Forced colors repaints the transparent copies in the system's text color, so neither copy is drawn there: the word shows once. */
    expect(frame).toMatch(/@media \(forced-colors: active\) \{\s*\.kb-logo-word::before,\s*\.kb-logo-word::after \{\s*content: none;\s*\}\s*\}/);
    /* A theme's toy (BannerToyProps): while it is on, the banner draws the scene the theme leaves under it, and the toy's layer takes no press itself. */
    expect(rules(frame, '.kb-banner[data-kb-toy]').join(';')).toMatch(/--kb-banner-scene-now:\s*var\(--kb-banner-scene-under-toy\)/);
    expect(rules(frame, '.kb-banner').join(';')).toMatch(/--kb-banner-scene-now:\s*var\(--kb-banner-scene\)/);
    const toy = rules(frame, '.kb-banner-toy').join(';');
    expect(toy).toMatch(/position:\s*absolute/);
    expect(toy).toMatch(/pointer-events:\s*none/);
    expect(toy).toMatch(/overflow:\s*hidden/);
    expect(rules(frame, '.kb-nav').join(';')).toMatch(/background:\s*var\(--kb-nav-bg\)/);
    expect(rules(frame, '.kb-nav a:focus-visible').join(';')).toMatch(/outline-color:\s*var\(--kb-nav-fg\)/);
    expect(rules(frame, '.kb-nav a:hover').join(';')).toMatch(/color:\s*var\(--kb-nav-hover\)/);
    expect(rules(frame, '.kb-nav a:visited').join(';')).toMatch(/color:\s*var\(--kb-nav-fg\)/);
  });
  test('the table tokens round the table and its four corner cells and nothing a post\'s words draw (the ORIGIN box, a quote, code, a spoiler)', () => {
    const sheets = [
      'engine/ui/base.css', 'engine/ui/frame/frame.css', 'engine/ui/tokens.css',
      ...fs.readdirSync('engine/ui', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.css')).map((f) => `engine/ui/${f}`),
    ].filter((f, i, a) => a.indexOf(f) === i);
    const users: string[] = [];
    for (const f of sheets) {
      for (const m of css(f).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (/var\(--kb-table-radius-/.test(m[2]!)) users.push(`${f}: ${m[1]!.trim()}`);
      }
    }
    expect(users.every((u) => /\.kb-table\b/.test(u)), users.join('\n')).toBe(true);
    expect(users.length).toBeGreaterThanOrEqual(3);
    expect(rules(base, '.kb-table').join(';')).toMatch(/border-radius:\s*var\(--kb-table-radius-tl\) var\(--kb-table-radius-tr\) var\(--kb-radius\) var\(--kb-radius\)/);
    expect(tokens).toMatch(/--kb-table-radius-tl:\s*var\(--kb-radius\)/);
  });
  test('the badges wrap rather than run past the page', () => {
    expect(rules(frame, '.kb-badges').join(';')).toMatch(/flex-wrap:\s*wrap/);
  });
  test('the badges are 80 by 15 at 100% text, in rem, on the badge tokens, in the instance\'s own face', () => {
    const badge = rules(frame, '.kb-badge').join(';');
    expect(badge).toMatch(/width:\s*5rem/);
    expect(badge).toMatch(/height:\s*0\.9375rem/);
    expect(badge).toMatch(/font:[^;]*var\(--kb-font-badge\)/);
    expect(rules(frame, '.kb-badge > :first-child').join(';')).toMatch(/background:\s*var\(--kb-badge-a\)[^]*color:\s*var\(--kb-badge-a-fg\)/);
    expect(rules(frame, '.kb-badge > :last-child').join(';')).toMatch(/background:\s*var\(--kb-badge-b\)[^]*color:\s*var\(--kb-badge-b-fg\)/);
    expect(base + frame).not.toMatch(/Silkscreen/);
  });
  test('the tag and the mini avatar have tokens whose defaults keep today\'s look', () => {
    expect(tokens).toMatch(/--kb-tag-bg:\s*var\(--kb-bg\)/);
    expect(tokens).toMatch(/--kb-mini-bg:\s*var\(--kb-bg\)/);
    expect(tokens).toMatch(/--kb-mini-rule:\s*var\(--kb-rule\)/);
    expect(tokens).toMatch(/--kb-font-badge:\s*var\(--kb-font-mono\)/);
    expect(rules(css('engine/ui/mini.css'), '.kb-mini').join(';')).toMatch(/border:\s*1px solid var\(--kb-mini-rule\)/);
  });
});
