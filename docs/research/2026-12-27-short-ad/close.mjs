/**
 * Films the short ad's close-ups (docs/plans/2026-12-26-short-ad-script.md, Part 2), each shot of `shots.mjs` to a film of its own at the length the cut
 * uses, with the sound the page made beside it.
 *
 *   node docs/research/2026-12-27-short-ad/build.mjs <folder> && npx vite preview web --port 4319 --strictPort --outDir <folder>
 *   node docs/research/2026-12-27-short-ad/close.mjs --out <folder> [--only <id>[,<id>]] [--sheet [--stills 5]] [--jobs 3] [--tall]
 *
 * `--sheet` takes a few pictures along each shot in place of the film, for its framing. A shot that fails says so by name and the rest are still filmed; the
 * run then leaves with an error.
 *
 * `--tall` films the portrait film's shots: a phone's window, and what `tall.mjs` says differs there.
 *
 * The camera is `tools/hype/camera.mjs`: the page's time moves a frame at a time, and `look` draws the part of the page a shot is on at the picture's own
 * size, so a tape 20 px tall is as sharp filling the frame as it is on the page.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { openCamera, openFilm } from '../../../tools/hype/camera.mjs';
import { settle } from '../../../tools/hype/stage.mjs';
import { openDeck, SERVE } from '../../../tools/deck/stage.mjs';
import { seededScript } from '../../../tools/deck/seeded.mjs';
import { renderScore } from '../../../tools/deck/render-score.mjs';
import { SHOTS } from './shots.mjs';
import { PHONE, TALL } from './tall.mjs';

const flag = (name, otherwise) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? otherwise : process.argv[i + 1]; };
const sheet = process.argv.includes('--sheet'), PORT = Number(flag('port', 4319)), OUT = flag('out');
if (!OUT) throw new Error('say where the films go: --out <folder>');
const STILLS = Number(flag('stills', 5));
const tall = process.argv.includes('--tall');
/** A phone's page asks whether its pointer is a finger before it draws a keyboard's keys: the browser that films has a mouse, so the answer is given here. */
const TOUCH = `(() => {
  const asked = window.matchMedia.bind(window);
  window.matchMedia = (q) => (q === '(pointer: coarse)' ? { matches: true, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false } : asked(q));
})()`;
const FPS = 60, SIZE = tall ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 };

/** The ad's own stage (stage.tsx), dressed as the shot asks. */
async function openAd(id, lens, { view = 'thread', as, look, mode, banned, bare, warned, seed } = {}) {
  const q = new URLSearchParams({ fixture: 'boards', story: 'boards-short-ad--stage', view });
  for (const [k, v] of Object.entries({ as, look, mode, banned, bare, warned, seed })) if (v !== undefined) q.set(k, String(v));
  const cam = await openCamera({ url: `http://localhost:${PORT}/?${q}`, ...lens, serve: SERVE, init: [seededScript(id), ...(tall ? [TOUCH] : [])], score: true, pointer: 'mouse', videos: 'film' });
  await cam.until(`Boolean(window.__adStage) && document.querySelector('article.kb-act, main h1, main table, .kb-glass h1, .ad-card') !== null`, { label: `the ad's stage drawn for ${id}` });
  return cam;
}
/** A story of the site's own. */
async function openStory(id, lens, story) {
  const cam = await openCamera({ url: `http://localhost:${PORT}/?fixture=boards&story=${story}`, ...lens, serve: SERVE, init: [seededScript(id), ...(tall ? [TOUCH] : [])], score: true, pointer: 'mouse', videos: 'film' });
  await cam.until(`document.querySelectorAll('button').length > 3`, { label: `the story ${story} drawn` });
  return cam;
}

const smooth = (u) => u * u * u * (u * (u * 6 - 15) + 10), out = (u) => 1 - (1 - u) ** 2.4;
/** The eases a move may have: `drift` is even, `push` starts fast and never quite stops, `glide` starts and ends at rest, `over` is for reading a line. */
const EASE = { drift: (u) => u, push: (u) => 0.82 * out(u) + 0.18 * u, glide: smooth, snap: (u) => 0.94 * (1 - (1 - u) ** 5) + 0.06 * u, late: (u) => 0.12 * u + 0.88 * u ** 3, over: (u) => overshoot(u) };
/** Along a line as it is read: up to an even speed, held there, then a little past the end and back to rest on it. */
function overshoot(u) {
  const PAST = 0.045, TURN = 0.84, RISE = 0.2;
  if (u >= TURN) return 1 + PAST * (1 - smooth((u - TURN) / (1 - TURN)));
  const v = u / TURN, whole = 1 - RISE;
  return (1 + PAST) * (v < RISE ? v * v / (2 * RISE) : v > 1 - RISE ? whole - (1 - v) ** 2 / (2 * RISE) : v - RISE / 2) / whole;
}

/** A camera path through `[t, { x, y, zoom }, ease]` keys: the zoom moves by ratio, so a push looks even, and the ease named is that of the move into its key. */
export function pathOf(keys) {
  return (t) => {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      const [t0, a] = keys[i - 1], [t1, b, ease = 'push'] = keys[i];
      if (t > t1 && i < keys.length - 1) continue;
      const u = EASE[ease](Math.min(1, (t - t0) / (t1 - t0))), zoom = a.zoom * (b.zoom / a.zoom) ** u;
      return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, zoom };
    }
    return keys.at(-1)[1];
  };
}

/** A phone has no arrow: a pale disc stands for the finger, whiter and smaller while it presses. It is drawn only while a shot asks for it. */
const FINGER = `(() => {
  const d = document.createElement('div');
  Object.assign(d.style, { position: 'fixed', left: '-22px', top: '-22px', width: '44px', height: '44px', borderRadius: '50%', zIndex: '2147483647', pointerEvents: 'none', opacity: '0', background: 'rgb(255 255 255 / .34)', border: '2px solid rgb(255 255 255 / .85)', boxShadow: '0 2px 10px rgb(0 0 0 / .5)', boxSizing: 'border-box' });
  document.documentElement.append(d);
  let x = -100, y = -100, down = false;
  const draw = () => { d.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + (down ? 0.8 : 1) + ')'; d.style.background = down ? 'rgb(255 255 255 / .62)' : 'rgb(255 255 255 / .34)'; };
  for (const type of ['mousemove', 'pointermove']) addEventListener(type, (e) => { x = e.clientX; y = e.clientY; draw(); }, { capture: true, passive: true });
  addEventListener('pointerdown', () => { down = true; draw(); }, { capture: true, passive: true });
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { down = false; draw(); }, { capture: true, passive: true });
  window.__adFinger = (on) => { d.style.opacity = on ? '1' : '0'; };
})()`;

/** The page's sound with the stretches nobody filmed taken out, each filmed stretch left to ring a moment over the next. */
function splice(long, spans, length, to) {
  const RING = 0.2, starts = spans[0].film === 0 ? spans : [{ film: 0, ahead: 0 }, ...spans];
  const parts = starts.map(({ film, ahead }, i) => ({ at: film / FPS, from: (film + ahead) / FPS, lasts: (starts[i + 1]?.film ?? length * FPS) / FPS - film / FPS }));
  const chains = parts.map((p, i) => `[0:a]atrim=${p.from}:${p.from + p.lasts + RING},asetpts=PTS-STARTPTS,afade=t=out:st=${p.lasts}:d=${RING},adelay=${Math.round(p.at * 1000)}:all=1[p${i}]`);
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', long, '-filter_complex', `${chains.join(';')};${parts.map((_, i) => `[p${i}]`).join('')}amix=inputs=${parts.length}:normalize=0:duration=longest,apad,atrim=0:${length}[a]`, '-map', '[a]', to], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`the sound of ${to} could not be spliced`);
  rmSync(long);
}

async function shoot(id) {
  const shot = { ...SHOTS[id], ...(tall ? TALL[id] : {}) }, css = tall ? shot.css ?? PHONE : { width: 1440, height: 810 }, lens = { css, scale: SIZE.width / css.width }, began = Date.now();
  const cam = shot.deck ? await openDeck({ ...shot.deck, seed: shot.deck.seed ?? id, ...lens, port: PORT }) : shot.story ? await openStory(id, lens, shot.story) : await openAd(id, lens, shot.stage);
  let film = null, frames = 0;
  /* The page's frames since the film began, filmed or not, and each place the page ran on with nothing filmed: the film's frame, and how far ahead of it the page then was. */
  let paged = 0;
  const spans = [];
  const pictures = [], total = Math.round(shot.length * FPS);
  try {
    await cam.evaluate(`(() => {
      const sheet = new CSSStyleSheet();
      sheet.insertRule('.kb-toasts { display: none !important; }');
      sheet.insertRule('.kb-tb-addr, .kb-tb-status-text { visibility: hidden !important; }');
      sheet.insertRule('.kb-bb-img { image-rendering: pixelated; }');
      /* The browser hands a select's list to the operating system, which no picture of the page holds: drawn by the page, it is in the film. */
      sheet.insertRule('.kb-hud-select, .kb-hud-select::picker(select) { appearance: base-select; }');
      sheet.insertRule('.kb-hud-select { align-items: center; }');
      sheet.insertRule('.kb-hud-select::picker(select) { background: #0b0b14; color: #fff; border: 1px solid #3fc9ff; font: inherit; }');
      sheet.insertRule('.kb-hud-select option { outline: none !important; padding-block: 5px; }');
      sheet.insertRule('.kb-hud-select option:is(:checked, :focus, :hover) { background: #1b3a66; }');
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      for (const img of document.querySelectorAll('img.kb-bb-img')) img.loading = 'eager';
    })()`);
    if (tall) await cam.evaluate(FINGER); else await cam.drawPointer();
    await settle(cam, 40);
    await cam.freeze();
    /** The page's time moved on with nothing filmed. */
    const tick = async (n = 1) => { for (let i = 0; i < n; i++) { await cam.frame(false); paged++; } };
    /** Ticks until `expr` holds in the page, and returns it. */
    const wait = async (expr, label, max = 6) => {
      for (let i = 0; ; i++) {
        const v = await cam.evaluate(expr);
        if (v) return v;
        if (i > max * FPS) throw new Error(`the page never came to: ${label}`);
        await tick();
      }
    };
    /** The box of the element `find` (a page expression) gives: its middle, its edges and its size. */
    const box = async (find) => {
      const b = await cam.evaluate(`(() => { const e = ${find}; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height }; })()`);
      if (!b) throw new Error(`nothing on the page is ${find}`);
      return b;
    };
    /** The box of the words `text` inside the element `find` gives. */
    const words = async (find, text) => {
      const b = await cam.evaluate(`(() => {
        const e = ${find}, w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) { const i = n.data.indexOf(${JSON.stringify(text)}); if (i < 0) continue; const g = document.createRange(); g.setStart(n, i); g.setEnd(n, i + ${text.length}); const r = g.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height }; }
        return null;
      })()`);
      if (!b) throw new Error(`the words "${text}" are not in ${find}`);
      return b;
    };
    /** Brings post `seq`'s top `top` px down the view. */
    const scrollTo = async (seq, top) => {
      cam.key('');
      await cam.evaluate(`(() => { document.scrollingElement.scrollTop += document.getElementById('post-${seq}').getBoundingClientRect().top - ${top}; })()`);
      await tick(20);
    };
    /** On a phone, whether the touch is in the picture. */
    const finger = (on) => (tall ? cam.evaluate(`window.__adFinger(${on})`) : null);
    /** Films the shot: `view(t)` is where the camera looks, `each(t, frame)` what happens on the way, and `marks` nothing else. Called once. */
    const roll = async (view, each) => {
      film = sheet ? null : openFilm({ path: `${OUT}/${id}.mp4`, fps: FPS, out: SIZE, preset: 'veryfast' });
      await cam.markScore();
      paged = 0;
      const at = new Set(Array.from({ length: STILLS }, (_, i) => Math.round((i * (total - 1)) / (STILLS - 1))));
      for (let i = 0; i < total; i++) {
        if (each) await each(i / FPS, i);
        if (paged !== i + (spans.at(-1)?.ahead ?? 0)) spans.push({ film: i, ahead: paged - i });
        const wanted = !sheet || at.has(i);
        if (wanted) await cam.look(view(i / FPS));
        const jpeg = await cam.frame(wanted);
        paged++;
        if (sheet) { if (wanted) pictures.push(jpeg); } else await film.write(jpeg);
        frames++;
      }
      await film?.end();
      film = null;
    };
    await shot.run({ cam, tick, wait, box, words, scrollTo, roll, pathOf, finger, length: shot.length, id, grip: shot.grip, picker: shot.picker });
    if (frames !== total) throw new Error(`${frames} frames were filmed of ${total}`);
    if (sheet) {
      pictures.forEach((p, i) => writeFileSync(`${OUT}/${id}-${i}.jpg`, p));
      spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${OUT}/${id}-%d.jpg`, '-vf', `scale=${tall ? 270 : 640}:-1,tile=5x${Math.ceil(STILLS / 5)}`, '-frames:v', '1', `${OUT}/${id}.jpg`], { stdio: 'inherit' });
    } else {
      await cam.look(null);
      const long = spans.length > 0 ? `${OUT}/${id}-long.wav` : null;
      await renderScore(await cam.score(), { length: long ? paged / FPS : shot.length, out: long ?? `${OUT}/${id}.wav`, serve: SERVE });
      if (long) splice(long, spans, shot.length, `${OUT}/${id}.wav`);
    }
    console.log(`${id}: ${frames} frames in ${((Date.now() - began) / 1000).toFixed(0)} s${cam.errors.length > 0 ? `, page errors: ${cam.errors.slice(0, 2).join(' | ').slice(0, 300)}` : ''}`);
  } finally {
    await film?.end().catch(() => {});
    await cam.close();
  }
}

mkdirSync(OUT, { recursive: true });
const asked = flag('only')?.split(',') ?? Object.keys(SHOTS);
for (const id of asked) if (!SHOTS[id]) throw new Error(`there is no shot "${id}": the shots are ${Object.keys(SHOTS).join(', ')}`);
const queue = [...asked], failed = [];
await Promise.all(Array.from({ length: Number(flag('jobs', 3)) }, async () => {
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    try { await shoot(id); } catch (e) { failed.push(id); console.error(`${id} FAILED: ${String(e?.stack ?? e).split('\n').slice(0, 4).join('\n')}`); }
  }
}));
if (failed.length > 0) { console.error(`not filmed: ${failed.join(', ')}`); process.exitCode = 1; }
