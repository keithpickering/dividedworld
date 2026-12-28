/**
 * The score's proof takes (docs/plans/2026-12-21-effects-deck-plan.md, Task 3): two short films of a real page, each filmed with the score
 * on, the score rendered to a WAV, and the two muxed, so that what the page played can be heard laid under what it drew. The test of
 * render-score.mjs proves the renderer on a page made for it; these prove it on the game's own sound.
 *
 *   node tools/deck/proof-score.mjs --take whoops|tune [--port 4319]
 *
 *   whoops   two Whoops! land on the post on the hype stage, and a hand scrubs them (tools/hype/shot-scrub.mjs's post, coats and `buzz`)
 *   tune     Tune It Out on its board story (Boards/26 Origin effects): a reader turns both dials of the set onto the station by keys
 *            (e2e/tune-dial.ts does the same in Playwright), and the set locks and reveals the post
 *
 * Writes into .runs/deck/proof/: `<take>.mp4` (the film with the rendered score), `<take>.wav`, `<take>-still.png` (a frame from the middle
 * of the take) and `<take>-events.json` (the score's events within a quarter second of the still, `t` in seconds from the film's start).
 * Prints the frames, the length, the WAV's peak and how long it took. Takes are a few seconds, since the software renderer is slow.
 *
 * The camera's score starts at the film's first frame (`markScore` straight after `freeze`). Tune It Out's clips are videos that play on
 * their own clock until the video clock exists (Task 5), so their sound is NOT placed by this proof: the take says so when the score
 * names a media element. Task 10's proof (tools/deck/segments/proof.mjs) places it on the video clock (Task 5) and asserts it.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { openCamera, openFilm } from '../hype/camera.mjs';
import { buzz, glide, seeded } from '../hype/pointer.mjs';
import { flag, openStage, settle } from '../hype/stage.mjs';
import { renderScore } from './render-score.mjs';

const take = flag('take', '');
const port = Number(flag('port', 4319));
const OUT = '.runs/deck/proof';
if (take !== 'whoops' && take !== 'tune') throw new Error('--take names the take: whoops or tune');
mkdirSync(OUT, { recursive: true });

/**
 * Holds the page's game bus on. A board story's account has the device's default preference (game sound off), which the story's own
 * preferences hook tells the mixer after the story route's "on", so a take of the story is a silent score unless the bus is staged on, as a
 * player turns it on in Settings. The page keeps no handle on its sound module, so the built chunk is imported (the e2e build's own, by the
 * address the page loaded it from) and the export that is `stageSound` (the one whose source calls `.stageSound(`) is called. The name of an
 * export is the minifier's; its source is not.
 */
async function soundOn(cam) {
  const staged = await cam.evaluate(`(async () => {
    const chunk = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\\/assets\\/sound-[^/]*\\.js$/.test(n));
    if (!chunk) return 'no sound chunk was loaded';
    const mod = await import(chunk);
    const stage = Object.values(mod).find((f) => typeof f === 'function' && /\\.stageSound\\(/.test(f.toString()) && f.toString().length < 120);
    if (!stage) return 'the sound chunk has no stageSound export';
    window.__heldSound = stage({ gameSound: 'on' });
    return 'on';
  })()`);
  if (staged !== 'on') throw new Error(`the game sound could not be held on: ${staged}`);
}

const started = Date.now();
const wall = () => ((Date.now() - started) / 1000).toFixed(0);
let frames = 0;
let cam;
const serve = {};
const film = { path: `${OUT}/${take}-silent.mp4` };

/** The frames after which the take ends, and the take itself: it moves the pointer and keys on each frame it films. */
if (take === 'whoops') {
  cam = await openStage({ skin: 'default', css: { width: 1120, height: 630 }, quiet: ['toasts', 'host', 'hud', 'selection'], score: true });
  await soundOn(cam);
} else {
  cam = await openCamera({ url: `http://localhost:${port}/?fixture=boards&story=boards-26-origin-effects--tune-it-out`, css: { width: 1120, height: 630 }, scale: 2, score: true });
  await cam.until(`document.querySelector('.dw-tune [role=slider]') !== null`, { label: 'the set drawn' });
  await soundOn(cam);
}

try {
  let length = 0;
  let stillAt = 0;
  const shots = [];
  if (take === 'whoops') {
    const COATS = [['D-Guy', '#ff2bd6', 101, 'classy'], ['Serious Deer', '#19e3ff', 202, 'eleven colors']];
    const land = (n) => `window.__shot.splat(${n}, '${COATS[n - 1][0]}', '${COATS[n - 1][1]}', ${COATS[n - 1][2]}, '${COATS[n - 1][3]}')`;
    await cam.evaluate('window.__shot.place(150)');
    await settle(cam, 30);
    await cam.drawPointer();
    const box = await cam.evaluate('window.__shot.place(150)');
    await settle(cam, 20);
    const F = cam.fps, seed = 41;
    const rnd = seeded(seed + 7);
    const off = { x: cam.css.width + 30, y: box.y + box.h * 1.5 };
    const first = { x: box.x + box.w * 0.3, y: box.y + box.h * 0.4 };
    const approach = glide(off, first, 0.9, { seed, settle: false });
    const hand = buzz({ box, seed, from: first, energy: 0.6 });
    const within = (p) => p.x > box.x + 2 && p.x < box.x + box.w - 2 && p.y > box.y + 2 && p.y < box.y + box.h - 2;
    const film$ = openFilm({ path: film.path, fps: F });
    console.log(`the clocks are ${(await cam.freeze()).toFixed(2)}ms apart`);
    await cam.markScore();
    const total = 4.5;
    let down = false, p = off, map = null, layers = '';
    await cam.move(off.x, off.y);
    for (; frames / F < total; frames++) {
      const t = frames / F;
      if (frames === Math.round(0.3 * F)) await cam.evaluate(land(1));
      if (frames === Math.round(0.9 * F)) await cam.evaluate(land(2));
      if (frames % 6 === 0) {
        layers = (await cam.evaluate('window.__shot.state().layers')) ?? '';
        if (frames % 12 === 0 || !map) map = await cam.evaluate('window.__shot.ink()');
      }
      if (t >= 0.5 && t < 1.4) { p = approach.at(t - 0.5); await cam.move(p.x, p.y); }
      else if (t >= 1.4) {
        if (map && frames % 24 === 0) {
          const high = Math.max(...map.top);
          if (high >= 0) {
            const cells = map.top.flatMap((l, i) => (l === high ? [i] : []));
            const i = cells[Math.floor(rnd() * cells.length)];
            hand.seek({ x: box.x + ((i % map.cols) + 0.5) * (box.w / map.cols), y: box.y + (Math.floor(i / map.cols) + 0.5) * (box.h / map.rows) });
          }
        }
        for (let half = 0; half < 2; half++) {
          p = hand.step(0.5 / F);
          await cam.move(p.x, p.y);
          const live = layers.split(' ').flatMap((l, i) => (l === 'live' ? [i] : []));
          if (down && (!within(p) || live.length === 0)) { await cam.release(); down = false; }
          else if (!down && live.length > 0 && within(p) && await cam.evaluate(`window.__shot.inkAt(${p.x}, ${p.y})`)) { await cam.press(); down = true; }
        }
      }
      const buf = await cam.frame(true);
      await film$.write(buf);
      if (frames === Math.round((total * F) / 2)) shots.push(buf);
      if (frames % 120 === 0) console.log(`frame ${frames} at ${wall()}s ${layers}`);
    }
    await film$.end();
    length = frames / F;
    stillAt = length / 2;
  } else {
    const F = cam.fps;
    const station = await cam.evaluate(`(() => { try { return JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('kb-reader:')))).station; } catch { return null; } })()`);
    if (!station) throw new Error(`the set kept no station (no kb-reader:* in the page's storage)`);
    const dial = (name) => `document.querySelector('.dw-tune [role=slider][aria-label="${name}"]')`;
    const read = (name) => cam.evaluate(`(() => { const d = ${dial(name)}; return d ? Number(d.getAttribute('aria-valuenow')) / 1000 : null; })()`);
    const press = (name, key) => cam.evaluate(`(() => { const d = ${dial(name)}; if (!d) return; d.focus(); d.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true, cancelable: true })); })()`);
    const STEP = 0.008, STILL = 2;
    await settle(cam, 20);
    const film$ = openFilm({ path: film.path, fps: F });
    console.log(`the clocks are ${(await cam.freeze()).toFixed(2)}ms apart; the station is`, station);
    await cam.markScore();
    let after = 0, set = true;
    for (; frames / F < 10; frames++) {
      const t = frames / F;
      /* A reader turns one dial, then the other: a key every few frames, a page of five steps while far off, an arrow near. */
      if (set && t >= 0.4 && frames % 4 === 0) {
        for (const [name, target] of [['Fine tuning', station.x], ['Vertical hold', station.y]]) {
          const at = await read(name);
          if (at === null) { set = false; break; }
          const diff = target - at;
          if (Math.abs(diff) <= 0.012) continue;
          await press(name, Math.abs(diff) > 5 * STEP ? (diff > 0 ? 'PageUp' : 'PageDown') : diff > 0 ? 'ArrowRight' : 'ArrowLeft');
          break;
        }
      }
      if (frames % 12 === 0) set = (await cam.evaluate(`document.querySelector('.dw-tune') !== null`)) && (await read('Fine tuning')) !== null;
      if (!set && after === 0) { after = t; console.log(`  ${t.toFixed(2)}s: the set is gone`); }
      const buf = await cam.frame(true);
      await film$.write(buf);
      if (frames === STILL * F) shots.push(buf);
      if (!set && t >= after + 1.2) { frames++; break; }
      if (frames % 120 === 0) console.log(`frame ${frames} at ${wall()}s`);
    }
    await film$.end();
    length = frames / cam.fps;
    stillAt = STILL;
    if (after === 0) console.log('the set never locked within the take');
  }

  const score = await cam.score();
  console.log(`filmed ${frames} frames (${length.toFixed(2)}s) in ${wall()}s; errors:`, cam.errors);
  console.log(`the score: ${score.events.length} events, zero ${score.zero.toFixed(3)}, media`, JSON.stringify(score.media));
  const rel = (e) => ({ ...e, t: Number((e.t - score.zero).toFixed(4)) });
  const near = score.events.filter((e) => Math.abs(e.t - score.zero - stillAt) <= 0.25).map(rel);
  writeFileSync(`${OUT}/${take}-events.json`, JSON.stringify({ still: stillAt, window: 0.25, events: near }, null, 1));
  if (shots[0]) writeFileSync(`${OUT}/${take}-still.png`, shots[0]);
  writeFileSync(`${OUT}/${take}-score.json`, JSON.stringify({ ...score, bytes: Object.fromEntries(Object.keys(score.bytes ?? {}).map((k) => [k, `${score.bytes[k].length} base64 chars`])) }));

  await renderScore(score, { length, out: `${OUT}/${take}.wav`, serve });
  const wav = readFileSync(`${OUT}/${take}.wav`);
  let peak = 0;
  for (let i = 44; i + 1 < wav.length; i += 2) peak = Math.max(peak, Math.abs(wav.readInt16LE(i)) / 32768);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', film.path, '-i', `${OUT}/${take}.wav`, '-c:v', 'copy', '-c:a', 'aac', '-shortest', `${OUT}/${take}.mp4`]);
  console.log(`${take}: ${frames} frames, ${length.toFixed(2)}s, WAV peak ${peak.toFixed(3)} (${(20 * Math.log10(peak || 1e-9)).toFixed(1)} dBFS), ${wall()}s wall; ${near.length} events near the still (t=${stillAt.toFixed(2)}s)`);
  if (Object.keys(score.media ?? {}).length > 0) console.log('NOTE: the score names media elements; their sound plays from the logged times only (the video clock is Task 5), so it is not claimed placed.');
} finally {
  await cam.close();
}
