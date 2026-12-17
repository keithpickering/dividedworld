/**
 * The window's media query and WINDOW_MAX are one number said twice (the board-window plan, Task 3): every `min-width` that says
 * "windowed" in the engine's stylesheets is WINDOW_MAX + 1 px, and the token `--kb-window-max` is WINDOW_MAX. The engine's alone: it never
 * reads an instance (CLAUDE.md, "KayfaBB never knows which instance it runs"), and the window is the engine's to draw.
 * Both are read from their sources. A stylesheet that draws the window must hold a windowed query, so a rename cannot empty the check.
 * Run under node's own runner: `node --experimental-strip-types --test <this file>`.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, test } from 'node:test';
import { WINDOW_MAX } from './window-place.ts';

const root = join(import.meta.dirname, '..', '..', '..');
function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : cssFiles(p);
    return e.name.endsWith('.css') ? [p] : [];
  });
}
const sheets = cssFiles(join(root, 'engine'));
/** The `min-width` of each media query in a sheet whose width is within a pixel of the window's, so a 1280 or a 1282 is caught as a drift. */
const windowQueries = (css: string) => [...css.matchAll(/@media[^{]*\(min-width:\s*(\d+(?:\.\d+)?)px\)/g)].map((m) => Number(m[1])).filter((w) => Math.abs(w - (WINDOW_MAX + 1)) <= 2);

describe('the windowed media query', () => {
  test('is WINDOW_MAX + 1 in every stylesheet that draws the window', () => {
    for (const f of sheets) {
      for (const w of windowQueries(readFileSync(f, 'utf8'))) assert.equal(w, WINDOW_MAX + 1, `${relative(root, f)} says min-width: ${w}px`);
    }
  });

  test('is in the six stylesheets that draw the window', () => {
    const has = (rel: string) => windowQueries(readFileSync(join(root, rel), 'utf8')).length > 0;
    for (const rel of ['engine/ui/frame/frame.css', 'engine/ui/frame/toolbar.css', 'engine/ui/frame/scrollbar.css', 'engine/ui/base.css', 'engine/ui/thread/thread.css', 'engine/ui/frame/splash/splash.css']) {
      assert.ok(has(rel), `${rel} has no windowed query`);
    }
  });

  test('the token --kb-window-max is WINDOW_MAX', () => {
    const m = /--kb-window-max:\s*(\d+)px/.exec(readFileSync(join(root, 'engine/ui/tokens.css'), 'utf8'));
    assert.ok(m, 'tokens.css sets no --kb-window-max in px');
    assert.equal(Number(m[1]), WINDOW_MAX);
  });
});
