import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

/**
 * A theme may set the board's headings in a face of its own (minimal-green plan, Task 1). The engine's own stylesheets alone (no
 * instance's files) are loaded in a real browser with a small markup of each heading piece, and `font-family` is read. Unset, every
 * heading piece is the monospace (the 2003 board), as `.kb-bb-code` is. Only the family is read: each selector changed one
 * word of a `font:` shorthand, so size and weight are untouched. An instance's own head bands (Divided World's `.dw-fold-bar`) are
 * the instance's to test, not this engine spec's. With `--kb-font-heading` set, each heading piece takes it while
 * `.kb-bb-code`, `.kb-mono` and `.kb-origin-head` (inside a post) keep the monospace. A guard that has been red: before the selectors
 * read the token, the "set" case fails on every piece.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'engine', 'ui');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const sheet = ['tokens.css', 'base.css', 'frame/frame.css', 'thread/thread.css', 'thread/fold.css', 'composer/composer.css', 'search/board-search.css', 'cards/hand-board.css', 'bbcode/bbcode.css', 'spin/spin.css']
  .map((f) => read(f).replace(/@import[^;]*;/gu, ''))
  .join('\n');

const HEADINGS: Record<string, string> = {
  h1: '<h1>Title</h1>',
  h2: '<h2>Section</h2>',
  h3: '<h3>Part</h3>',
  'table head': '<table class="kb-table"><thead><tr><th>Board</th></tr></thead><tbody><tr><td class="kb-bar">Online</td></tr></tbody></table>',
  'section bar': '<table class="kb-table"><tbody><tr><td class="kb-bar" id="bar">Who is online</td></tr></tbody></table>',
  'box head': '<div class="kb-box"><div class="kb-box-head">Box</div></div>',
  'modal head': '<div class="kb-modal"><div class="kb-modal-head">Modal</div></div>',
  logo: '<div class="kb-logo">Logo</div>',
  'composer head': '<form class="kb-form"><div class="kb-box-head">Reply</div></form>',
  'acts head': '<div class="kb-acts-head"><span>Author</span></div>',
  'fold bar': '<div class="kb-fold-bar">Fold</div>',
  'search head': '<div class="kb-search-head">Search</div>',
  'hand board bar': '<div class="kb-hand-board-post-bar">Bar</div>',
};
const SELECTORS: Record<string, string> = {
  h1: 'h1',
  h2: 'h2',
  h3: 'h3',
  'table head': '.kb-table th',
  'section bar': '.kb-table td.kb-bar#bar',
  'box head': '.kb-box > .kb-box-head',
  'modal head': '.kb-modal-head',
  logo: '.kb-logo',
  'composer head': '.kb-form > .kb-box-head',
  'acts head': '.kb-acts-head > span',
  'fold bar': '.kb-fold-bar',
  'search head': '.kb-search-head',
  'hand board bar': '.kb-hand-board-post-bar',
};
const KEPT = '<pre class="kb-bb-code">code</pre><span class="kb-mono">mono</span><div class="kb-origin"><div class="kb-origin-head">Origin</div></div>';

async function families(page: import('@playwright/test').Page, extra: string): Promise<Record<string, string>> {
  const body = Object.values(HEADINGS).join('') + KEPT;
  await page.setContent(`<!doctype html><style>${sheet}${extra}</style><body>${body}</body>`);
  return page.evaluate((sel) => {
    const out: Record<string, string> = {};
    const fam = (s: string) => {
      const el = document.querySelector(s);
      if (!el) throw new Error(`no element for ${s}`);
      return getComputedStyle(el).fontFamily;
    };
    for (const [name, s] of Object.entries(sel)) out[name] = fam(s);
    out['.kb-bb-code'] = fam('.kb-bb-code');
    out['.kb-mono'] = fam('.kb-mono');
    out['.kb-origin-head'] = fam('.kb-origin-head');
    return out;
  }, SELECTORS);
}

test('unset: every heading piece is the monospace, as .kb-bb-code is', async ({ page }) => {
  const f = await families(page, '');
  for (const name of Object.keys(HEADINGS)) expect.soft(f[name], name).toBe(f['.kb-bb-code']);
});

test('set: every heading piece takes the heading face; code, .kb-mono and the origin head keep the monospace', async ({ page }) => {
  const f = await families(page, ':root{--kb-font-heading:serif}');
  const mono = (await families(page, ''))['.kb-bb-code'];
  for (const name of Object.keys(HEADINGS)) expect.soft(f[name], name).toBe('serif');
  for (const name of ['.kb-bb-code', '.kb-mono', '.kb-origin-head']) expect.soft(f[name], name).toBe(mono);
});
