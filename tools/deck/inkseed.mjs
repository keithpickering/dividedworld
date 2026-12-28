/**
 * Where a take's Whoops! lands. The splat is drawn from the play's `config.seed`, and a play the fake backend makes carries none, so its effect hashes the
 * play's id (instances/divided-world/cards/whoops/Effect.tsx `seedOf`, copied here as it is not exported). A splat lies mostly in the middle of the post, so
 * few ids put one over words in a corner: a take that wants its words covered asks which id ahead does, and spends the ids between (`deck.spare`).
 * A child node strips the types of the card's own splat.ts, as thrown.mjs does.
 */
import { spawnSync } from 'node:child_process';

/** Every word at least half under the splat, and nine points in ten of them all. With `closest`, when no id in reach does that: the first of those with the most words half under, then the most points. */
const SEARCH = `
import { makeSplat, covers } from './instances/divided-world/cards/whoops/splat.ts';
const { head, next, box, words, most, closest } = JSON.parse(process.argv[1]);
const seedOf = (id) => { let h = 7; for (const ch of id) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0; return h; };
let best = { skip: -1, half: -1, under: -1 };
for (let skip = 0; skip < most; skip++) {
  const splat = makeSplat(seedOf(head + (next + skip).toString(16).padStart(12, '0')));
  let all = 0, under = 0, half = 0, bare = false;
  for (const [left, top, w, h] of words) {
    let n = 0, hit = 0;
    for (let x = left + 1; x < left + w; x += 3) for (let y = top + 3; y <= top + h - 3; y += 4) { n++; if (covers(splat, box, x / box.w, y / box.h)) hit++; }
    if (hit * 2 < n) { bare = true; if (!closest) break; } else half++;
    all += n; under += hit;
  }
  if (!bare && under >= 0.9 * all) { console.log(skip); process.exit(0); }
  if (closest && (half > best.half || (half === best.half && under > best.under))) best = { skip, half, under };
}
console.log(best.skip);
`;

/**
 * How many ids to spend so that the play whose id is `head` + (`next` + that many, in 12 hex digits) lays its ink over `words`, each `[left, top, width,
 * height]` in px from the corner of the content area `box` `{ w, h }`. Throws when none of the next `most` does, unless `closest` is set: a long post's
 * words may have no splat that covers each of them, and then the id that leaves the fewest bare is given.
 * @param {{ head: string, next: number, box: { w: number, h: number }, words: number[][], most?: number, closest?: boolean }} spec
 */
export function inkSkip({ head, next, box, words, most = 20_000, closest = false }) {
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings=ExperimentalWarning', '--input-type=module', '-e', SEARCH, JSON.stringify({ head, next, box, words, most, closest })], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`could not ask the splat of the ids ahead: ${r.stderr}`);
  const skip = Number(r.stdout.trim());
  if (skip < 0) throw new Error(`no id within ${most} of ${head}${next.toString(16).padStart(12, '0')} lays its ink over the words`);
  return skip;
}
