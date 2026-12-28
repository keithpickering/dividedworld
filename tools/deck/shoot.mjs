/**
 * The deck's shooter (docs/plans/2026-12-21-effects-deck-plan.md, Task 10): films one take of the Effects Deck, or all of them.
 *
 *   node tools/deck/shoot.mjs --segment <id> | --all [--still] [--port 4319]
 *
 * It reads the run sheet (instances/divided-world/ui/deck/run-sheet.json), runs the segment's module `tools/deck/segments/<id>.mjs` (`export async
 * function take(deck)`), and writes beside it in `.runs/deck/`: `<id>.mp4` (the film, no audio), `<id>.wav` (the page's score, rendered,
 * tools/deck/render-score.mjs) and `<id>.json` (its note: `frames`, `fps`, `length`, the pile-up's `alternates`, and what the take recorded). The
 * seed of every source of chance is the segment's id. `--still` also writes `.runs/deck/stills/<id>-<n>.png`, one for each still the take asked for.
 * `proof` is the one id accepted that is not on the sheet: its take (segments/proof.mjs) proves the stage's whole definition, and it is shot alone.
 * `--all` films the sheet's segments in order, and REFUSES, before it films any, when a segment has no module yet, naming every one that has not
 * (a sheet filmed with a hole in it is not the deck, and a take silently skipped would be found out only in the edit).
 *
 * THE RUN SHEET'S WORLD AND LOOKS (docs/plans/2026-12-23-deck-real-posts-plan.md, Task 1). An entry may carry `world: "snapshot"`, which the stage's
 * address takes so it reads world.json (the sample otherwise; any other word is refused), and its post ids are then that file's. It may carry `looks`,
 * `{ "<example>": { "look": "midnight" } | { "look": "house", "mode": "dark" } }`, a look for any of its `examples`; a take puts one on the page with
 * take.mjs's `lookAs(deck, example)`, and the stage opens in the entry's own `look`.
 *
 * THE CONTRACT with a segment module (Tasks 11 to 15):
 *   export async function take(deck)    required. The stage is open and drawn, the pointer drawn and the page settled; nothing is filmed yet.
 *   export const posts = [...]          required of a sheet segment (segments.test.mjs): the post keys it names (snapshot Act ids, or keys it writes itself),
 *                                       each one of its run-sheet entry's posts, as is every such key written in its source.
 *   export const stage = { look, mode, as, view, world, chance }    optional. The stage's address; a sheet segment's default is its entry's `look`, `mode`,
 *                                       `seat` (as `as`) and `world`; the proof, which is not on the sheet, says its own.
 * `deck` holds:
 *   deck.id, deck.entry (the sheet's entry, or null for the proof), deck.seed, deck.fps (60), deck.css, deck.cam (the camera: evaluate, until, move,
 *   press, release, key, wheel, frame, drawPointer, score), deck.t (seconds filmed so far), deck.frames, deck.note (an object the take fills; it is
 *   merged into the JSON, and the pile-up MUST set `note.alternates`).
 *   deck.start()          The order of a take: it marks the score and starts the film on its FIRST frame (`freeze` then `markScore`). Call it once, first.
 *   deck.frame()          One filmed frame (the page's time moves 1/60 s, the picture is written); returns the frame's JPEG.
 *   deck.run(s, each?)    Films `s` seconds; `each(t, i)` is called before each frame, t seconds from the start of the run, to move a pointer or press a key.
 *   deck.play({ seat, card, seq, thread?, config?, message?, first?, reach?, use? })   Lands a card LIVE, through the backend's own play path, as the seat; resolves the play's id.
 *                                       `first` is the play's first draw (a surface card's, Graffiti's tag), passed on to that path. `reach: 'thread'` casts a thread card on the
 *                                       post's thread, from that post. `use: true` plays a Use (Kick Me) through the backend's use path.
 *   deck.play({ id, card, config?, seed?, message?, drawn?, caster | seat, post | seq, thread? })   With `id`, a real play replayed, live, under that id: by the
 *                                       character `caster` (or the seat's) on the Act `post` (or post `seq`), `seed` as its `config.seed`, `drawn` the key the
 *                                       server drew. An id an Act already has is refused. A seat's play given `drawn` and no id is written the same way under the backend's
 *                                       own id, since the backend's play path draws no key. A seed given with neither is refused.
 *   deck.replay(id)       Lands the snapshot's play `id` again with its own caster, post, card, config, seed, drawn key, message and id; resolves the id.
 *   deck.spare(n)         Spends `n` of the backend's ids, so the next play's id is another (a Steel Chair's object is rolled from its id: tools/deck/thrown.mjs).
 *   deck.check(label, expr)   Evaluates `expr` in the page and asserts it (tools/hype/shot-commentary-2.mjs's `assert`): throws "the page does not show:
 *                             <label>" and records the result in the note. `deck.assert(label, ok)` is the same for a value the take already holds.
 *   deck.still(label)     Keeps the last filmed frame as a still, in time order; written only with `--still`. A take stills its start, its beat and its end.
 * The take does not end the film or render the score: the shooter does, after `take` returns.
 *   export async function after(deck, { score, wav })    optional. Called once the score is rendered, for what only the sound can say: `score` is the page's
 *                                       score (events `t` in the page's seconds; `score.zero` is the film's first frame) and `wav` is `{ rate, mono, rms(from, to) }`,
 *                                       the render's two channels summed and the RMS of a span in seconds from the film's start. `deck.assert` and `deck.note` work in it.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openFilm } from '../hype/camera.mjs';
import { settle } from '../hype/stage.mjs';
import { renderScore } from './render-score.mjs';
import { readWav } from './wav.mjs';
import { flag, openDeck, OUT, SERVE } from './stage.mjs';

export const SHEET = 'instances/divided-world/ui/deck/run-sheet.json';
export const SEGMENTS = new URL('./segments/', import.meta.url).pathname;
export const PROOF = 'proof';
const FPS = 60;
const SIZE = { width: 2880, height: 1620 };

export const readSheet = (file = SHEET) => JSON.parse(readFileSync(file, 'utf8'));

/** The sheet's entry for `id`, or `{ id: 'proof' }` for the proof take; throws naming the id for any other. */
export function findSegment(sheet, id) {
  if (id === PROOF) return { id: PROOF };
  const hit = sheet.find((e) => e.id === id);
  if (!hit) throw new Error(`the run sheet holds no segment "${id}" (it holds ${sheet.map((e) => e.id).join(', ')}; "${PROOF}" is the one more accepted)`);
  return hit;
}

export const segmentFile = (id, dir = SEGMENTS) => path.join(dir, `${id}.mjs`);

/** Throws naming `file` unless the module it was imported as exports `take` as a function. */
export function checkTake(file, mod) {
  if (typeof mod?.take !== 'function') throw new Error(`${file} does not export \`take\`: a segment module's \`export async function take(deck)\` is what the shooter runs`);
}

/** The segment's module, checked; throws naming the file when it is missing or has no `take`. */
export async function loadTake(id, dir = SEGMENTS) {
  const file = segmentFile(id, dir);
  if (!existsSync(file)) throw new Error(`no module for "${id}": ${file} is missing`);
  const mod = await import(pathToFileURL(file).href);
  checkTake(file, mod);
  return mod;
}

/** The ids of the sheet's segments (all of its entries, `end` included) for which `has(id)` is false, in the sheet's order. */
export const missingModules = (sheet, has) => sheet.filter((e) => !has(e.id)).map((e) => e.id);

/** Throws unless the note a take wrote says what the edit reads: `frames`, `fps` 60 and a `length` that agrees, and for the pile-up its `alternates`. */
export function checkNote(entry, note) {
  if (!Number.isInteger(note.frames) || note.frames <= 0) throw new Error(`${entry.id}: the note's frames is ${note.frames}: nothing was filmed`);
  if (note.fps !== FPS) throw new Error(`${entry.id}: the note's fps is ${note.fps}, not ${FPS}`);
  if (Math.abs(note.length - note.frames / note.fps) > 1e-6) throw new Error(`${entry.id}: the note's length ${note.length} is not its frames over its fps`);
  if (entry.id === 'pile-up' && !Array.isArray(note.alternates)) throw new Error(`${entry.id}: the note must hold \`alternates\`, the alternates its take used (an empty list when it used none)`);
}

/** The stage's address for a segment: the module's own `stage`, over what the sheet's entry says. */
export function stageOf(entry, mod) {
  const fromSheet = entry.look ? { look: entry.look, ...(entry.mode ? { mode: entry.mode } : {}), ...(entry.seat ? { as: entry.seat } : {}) } : {};
  const stage = { ...fromSheet, ...(entry.world === undefined ? {} : { world: entry.world }), ...(mod.stage ?? {}) };
  if (stage.world !== undefined && stage.world !== 'snapshot') throw new Error(`${entry.id}: world is "${stage.world}": a stage's world is "snapshot", or none for the sample`);
  return stage;
}

const png = (jpeg, file) => {
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-i', '-', '-frames:v', '1', file], { input: jpeg });
  if (r.status !== 0) throw new Error(`ffmpeg could not write ${file}: ${String(r.stderr ?? '').trim().split('\n').slice(-5).join(' | ') || `exit ${r.status}`}`);
};

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Removes a take's files in `dir`, and only that take's, so a failed or interrupted take never leaves the last good note and sound beside a new, broken
 * film: every `<id>.<rest>` (its `.json`, `.wav`, `.mp4`, and any scratch file a take names `<id>.<what>.<ext>`, as the proof's `proof.without-clip.wav`)
 * and its stills, `stills/<id>-<n>.png`. Segment ids hold no dot, so `<id>.` never reaches a longer id (`02-kick-me-extra.json` is not `02-kick-me`'s),
 * and a still is matched by its number, so `02-kick-me-extra-1.png` is not either.
 */
export function clearTake(id, dir = OUT) {
  if (!existsSync(dir)) return;
  const own = new RegExp(`^${escape(id)}\\.[^/]+$`), still = new RegExp(`^${escape(id)}-\\d+\\.png$`);
  for (const f of readdirSync(dir)) if (own.test(f)) rmSync(`${dir}/${f}`, { force: true });
  const stillDir = `${dir}/stills`;
  if (!existsSync(stillDir)) return;
  for (const f of readdirSync(stillDir)) if (still.test(f)) rmSync(`${stillDir}/${f}`, { force: true });
}

/** Films one take; returns its note. @param {string} id @param {{ still?: boolean, port?: number }} options */
export async function shoot(id, { still = false, port = Number(flag('port', 4319)) } = {}) {
  const sheet = readSheet();
  const entry = findSegment(sheet, id);
  const mod = await loadTake(id);
  const started = Date.now();
  const wall = () => (Date.now() - started) / 1000;
  mkdirSync(OUT, { recursive: true });
  clearTake(id, OUT);
  const cam = await openDeck({ ...stageOf(entry, mod), seed: id, port });
  let film = null, frames = 0, last = null, begun = false, ended = false;
  const stills = [], asserts = [], note = {};
  const finish = async () => { if (!ended) { ended = true; await film?.end(); } };
  const deck = {
    id, entry: id === PROOF ? null : entry, seed: id, fps: FPS, css: cam.css, cam, note,
    get frames() { return frames; },
    get t() { return frames / FPS; },
    async start() {
      if (begun) throw new Error('a take starts its film once');
      begun = true;
      const gap = await cam.freeze();
      await cam.markScore();
      return gap;
    },
    async frame() {
      if (!begun) throw new Error('the take filmed a frame before `deck.start()`: the score and the film start on the same first frame');
      const buf = await cam.frame(true);
      await film.write(buf);
      frames++;
      last = buf;
      if (frames % 120 === 0) console.log(`  frame ${frames} (${deck.t.toFixed(1)}s) at ${wall().toFixed(0)}s wall`);
      return buf;
    },
    async run(seconds, each) {
      const n = Math.round(seconds * FPS), from = frames;
      for (let i = 0; i < n; i++) { if (each) await each(i / FPS, i); await deck.frame(); }
      return frames - from;
    },
    spare: (n = 1) => cam.evaluate(`window.__deckTake.spare(${n})`),
    play: (spec) => cam.evaluate(`window.__deckTake.play(${JSON.stringify(spec)})`),
    replay: (playId) => cam.evaluate(`window.__deckTake.replay(${JSON.stringify(playId)})`),
    assert(label, ok) {
      asserts.push({ label, ok: Boolean(ok), t: Number(deck.t.toFixed(3)) });
      console.log(`  ${ok ? 'ok' : 'FAILED'} @${deck.t.toFixed(2)}s (${wall().toFixed(0)}s wall): ${label}`);
      if (!ok) throw new Error(`the page does not show: ${label}`);
    },
    async check(label, expr) { const v = await cam.evaluate(expr); deck.assert(label, v); return v; },
    still(label) {
      if (last === null) throw new Error('a still is of a filmed frame: film one first');
      stills.push({ label, t: Number(deck.t.toFixed(3)), buf: last });
    },
  };
  try {
    film = openFilm({ path: `${OUT}/${id}.mp4`, fps: FPS, out: SIZE, preset: 'veryfast' });
    await cam.drawPointer();
    await settle(cam, 60);
    await mod.take(deck);
    if (!begun) throw new Error(`${id}: the take never called deck.start()`);
    await finish();
    const score = await cam.score();
    const length = frames / FPS;
    await renderScore(score, { length, out: `${OUT}/${id}.wav`, serve: SERVE });
    const wav = readWav(`${OUT}/${id}.wav`);
    const peak = wav.peak;
    if (typeof mod.after === 'function') await mod.after(deck, { score, wav });
    const written = [];
    if (still) {
      mkdirSync(`${OUT}/stills`, { recursive: true });
      if (stills.length < 3) console.log(`NOTE: ${id} kept ${stills.length} stills; a take's done wants its start, its beat and its end`);
      stills.forEach((s, n) => { const file = `${OUT}/stills/${id}-${n + 1}.png`; png(s.buf, file); written.push({ n: n + 1, label: s.label, t: s.t, file }); });
    }
    const out = { ...note, id, seed: id, frames, fps: FPS, length, peak: Number(peak.toFixed(4)), wall: Number(wall().toFixed(1)), stills: written, asserts, errors: cam.errors };
    checkNote(entry, out);
    writeFileSync(`${OUT}/${id}.json`, JSON.stringify(out, null, 1));
    console.log(`${id}: ${frames} frames, ${length.toFixed(2)}s, WAV peak ${peak.toFixed(3)} (${(20 * Math.log10(peak || 1e-9)).toFixed(1)} dBFS), ${wall().toFixed(0)}s wall, ${(statSync(`${OUT}/${id}.mp4`).size / 1e6).toFixed(1)} MB film; ${asserts.length} asserts passed; page errors: ${cam.errors.length}`);
    return out;
  } finally {
    await finish().catch(() => {});
    await cam.close();
  }
}

async function main() {
  const still = process.argv.includes('--still');
  const only = flag('segment', null);
  if (process.argv.includes('--all') === (only !== null)) throw new Error('say which: --segment <id> or --all (and --still for stills)');
  const sheet = readSheet();
  if (only !== null) { await shoot(only, { still }); return; }
  const missing = missingModules(sheet, (id) => existsSync(segmentFile(id)));
  if (missing.length > 0) throw new Error(`--all refuses: ${missing.length} of the sheet's segments have no module yet (${missing.map((id) => segmentFile(id, 'tools/deck/segments/')).join(', ')}); film one with --segment <id>`);
  for (const { id } of sheet) await shoot(id, { still });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
