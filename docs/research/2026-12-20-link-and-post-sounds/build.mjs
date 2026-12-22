/*
 * Writes bench.html, one file with nothing to fetch: the glass link candidates (candidates.mjs) rendered by the glass set's own script, beside the
 * committed sounds they are heard with (the quiet button, a tab, a screen's pane, the menu's closing and the board's click). The post's whoosh is
 * synthesized in the page, under its controls, as the board click's bench did.
 *
 *   node docs/research/2026-12-20-link-and-post-sounds/build.mjs
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const sounds = join(here, '..', '..', '..', 'instances/divided-world/ui/sounds');
const MARK = '/* ---- the mix and the files ---- */';
const make = readFileSync(join(sounds, 'glass/make.mjs'), 'utf8');
if (!make.includes(MARK)) throw new Error('make.mjs has no mix mark to set the candidates before');
/* The copy stands beside make.mjs so its imports resolve, and is removed whatever happens. */
const copy = join(sounds, 'glass', '.link-bench-make.mjs');
const out = mkdtempSync(join(tmpdir(), 'link-bench-'));
try {
  writeFileSync(copy, make.replace(MARK, `${readFileSync(join(here, 'candidates.mjs'), 'utf8')}\n${MARK}`));
  execFileSync(process.execPath, [copy, out]);
  /* The candidates must not have moved the set's one constant: a committed file rendered again is the same bytes. */
  for (const f of ['quiet.wav', 'primary.wav']) {
    if (!readFileSync(join(out, f)).equals(readFileSync(join(sounds, 'glass', f)))) throw new Error(`${f} changed: a candidate is the loudest file of the set`);
  }
  const b64 = (p) => readFileSync(p).toString('base64');
  const files = {
    'link-a': b64(join(sounds, 'glass/quiet.wav')),
    ...Object.fromEntries(['b', 'c', 'd', 'e'].map((k) => [`link-${k}`, b64(join(out, `cand-link-${k}.wav`))])),
    tab: b64(join(sounds, 'glass/tab-3.wav')),
    primary: b64(join(sounds, 'glass/primary.wav')),
    screen: b64(join(sounds, 'glass/screen-smooth-right.wav')),
    'menu-back': b64(join(sounds, 'glass/menu-back.wav')),
    refusal: b64(join(sounds, 'glass/refusal.wav')),
    'board-click': b64(join(sounds, 'board/board-navigate.wav')),
  };
  writeFileSync(join(here, 'bench.html'), readFileSync(join(here, 'bench.src.html'), 'utf8').replace('"__SOUNDS__"', JSON.stringify(files)));
} finally {
  rmSync(copy, { force: true });
  rmSync(out, { recursive: true, force: true });
}
