/**
 * The camera finds Playwright's headless shell wherever this machine put it: a browsers folder holds `chromium_headless_shell-<build>`,
 * and under it one folder per platform holds the executable. Each test builds a folder shaped like one layout and asks for the path.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findHeadlessShell, browserRoots, chromiumArgs, loadPage, Cdp, rangeResponse, steppedTime, decodeClip, pageScripts, checkScore, openCamera } from './camera.mjs';
import { scoreScript } from '../deck/score.mjs';

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

const make = (...parts) => {
  const dir = mkdtempSync(join(tmpdir(), 'kb-camera-test-'));
  const file = join(dir, ...parts);
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, '');
  return { dir, file };
};

test('the Linux layout: chrome-headless-shell under a platform folder', () => {
  const { dir, file } = make('chromium_headless_shell-1243', 'chrome-headless-shell-linux64', 'chrome-headless-shell');
  assert.equal(findHeadlessShell([dir], 'linux'), file);
});

test('the older Linux name: headless_shell', () => {
  const { dir, file } = make('chromium_headless_shell-1000', 'chrome-linux', 'headless_shell');
  assert.equal(findHeadlessShell([dir], 'linux'), file);
});

test('the Windows layout: the executable ends in .exe', () => {
  const { dir, file } = make('chromium_headless_shell-1200', 'chrome-win', 'headless_shell.exe');
  assert.equal(findHeadlessShell([dir], 'win32'), file);
});

test('the newest build wins', () => {
  const { dir } = make('chromium_headless_shell-1000', 'chrome-linux', 'headless_shell');
  const newer = join(dir, 'chromium_headless_shell-1243', 'chrome-headless-shell-linux64', 'chrome-headless-shell');
  mkdirSync(join(newer, '..'), { recursive: true });
  writeFileSync(newer, '');
  assert.equal(findHeadlessShell([dir], 'linux'), newer);
});

test('builds are ordered by number, not by spelling', () => {
  const { dir } = make('chromium_headless_shell-999', 'chrome-linux', 'headless_shell');
  const newer = join(dir, 'chromium_headless_shell-1243', 'chrome-headless-shell-linux64', 'chrome-headless-shell');
  mkdirSync(join(newer, '..'), { recursive: true });
  writeFileSync(newer, '');
  assert.equal(findHeadlessShell([dir], 'linux'), newer);
});

test('roots are tried in order, and a missing root is skipped', () => {
  const { dir, file } = make('chromium_headless_shell-1243', 'x', 'chrome-headless-shell');
  assert.equal(findHeadlessShell([join(dir, 'nowhere'), dir], 'linux'), file);
});

test('an executable of the other platform is not found', () => {
  const { dir } = make('chromium_headless_shell-1200', 'chrome-win', 'headless_shell.exe');
  assert.throws(() => findHeadlessShell([dir], 'linux'));
});

test('none found: the error names every place looked', () => {
  const a = mkdtempSync(join(tmpdir(), 'kb-camera-test-'));
  const b = join(a, 'missing');
  assert.throws(() => findHeadlessShell([a, b], 'linux'), (/** @type {Error} */ e) => e.message.includes(a) && e.message.includes(b));
});

test('the roots, in order: PLAYWRIGHT_BROWSERS_PATH, /opt/pw-browsers, LOCALAPPDATA, ~/.cache', () => {
  const roots = browserRoots({ PLAYWRIGHT_BROWSERS_PATH: '/p', LOCALAPPDATA: '/l' }, '/h');
  assert.deepEqual(roots, ['/p', '/opt/pw-browsers', join('/l', 'ms-playwright'), join('/h', '.cache', 'ms-playwright')]);
  assert.deepEqual(browserRoots({}, '/h'), ['/opt/pw-browsers', join('/h', '.cache', 'ms-playwright')]);
});

/* The camera's launch flags and init scripts. */

test('Chromium is always started with --no-sandbox, root or not (CI is not root and has no usable sandbox)', () => {
  assert.ok(chromiumArgs('/tmp/p').includes('--no-sandbox'));
});

test('init scripts are given to the page before it is navigated, in the order given, and none means navigation alone', async () => {
  const sent = [];
  const S = async (method, params) => { sent.push([method, params]); };
  await loadPage(S, 'https://example.test/story', ['window.__a = "one"', 'window.__b = "two"']);
  assert.deepEqual(sent, [
    ['Page.addScriptToEvaluateOnNewDocument', { source: 'window.__a = "one"' }],
    ['Page.addScriptToEvaluateOnNewDocument', { source: 'window.__b = "two"' }],
    ['Page.navigate', { url: 'https://example.test/story' }],
  ]);
  sent.length = 0;
  await loadPage(S, 'https://example.test/story');
  assert.deepEqual(sent, [['Page.navigate', { url: 'https://example.test/story' }]]);
});

/* A CDP call or event still waited on when the socket closes is refused, never left pending: Chromium may close the socket before it
 * answers Browser.close, and a camera's close() that waits on that answer would hang its caller with nothing left to wake it. */

/** A socket that sends nowhere and closes when told. */
const deadEnd = () => Object.assign(new EventTarget(), { send() {} });
/** How `p` settled within 200 ms: 'resolved', 'rejected: <message>' or 'pending'. */
const settled = (p) => Promise.race([p.then(() => 'resolved', (e) => `rejected: ${e.message}`), sleep(200).then(() => 'pending')]);

test('a call waiting when the socket closes is rejected, not left pending', async () => {
  const ws = deadEnd();
  const cdp = new Cdp(ws);
  const call = cdp.send('Browser.close');
  ws.dispatchEvent(new Event('close'));
  assert.match(await settled(call), /^rejected: Browser\.close: /u);
  assert.equal(cdp.waiting.size, 0);
});

test('a call made after the socket closed is rejected at once', async () => {
  const ws = deadEnd();
  const cdp = new Cdp(ws);
  ws.dispatchEvent(new Event('close'));
  assert.match(await settled(cdp.send('Page.navigate')), /^rejected: Page\.navigate: /u);
});

test('an event waited on when the socket closes is rejected, and so is one waited on after', async () => {
  const ws = deadEnd();
  const cdp = new Cdp(ws);
  const event = cdp.once('Emulation.virtualTimeBudgetExpired');
  ws.dispatchEvent(new Event('close'));
  assert.match(await settled(event), /^rejected: Emulation\.virtualTimeBudgetExpired: /u);
  assert.match(await settled(cdp.once('Page.loadEventFired')), /^rejected: Page\.loadEventFired: /u);
});

/* A pointer that is a mouse is the browser's own setting: Emulation.setEmulatedMedia ignores hover and pointer in this Chromium. */

test('with pointer: mouse Chromium is told its device has hover and a fine pointer; without it, it is not told', () => {
  const flag = (args) => args.find((a) => a.startsWith('--blink-settings='));
  assert.equal(flag(chromiumArgs('/tmp/p', { pointer: 'mouse' })), '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4');
  assert.equal(flag(chromiumArgs('/tmp/p')), undefined);
  assert.equal(flag(chromiumArgs('/tmp/p', {})), undefined);
  assert.equal(flag(chromiumArgs('/tmp/p', { pointer: 'touch' })), undefined);
});

/* A served file answers Range requests, since a video that cannot seek in what it is handed has nothing seekable. */

test('no Range header: the whole file, 200, and it says it takes ranges', () => {
  assert.deepEqual(rangeResponse(undefined, 100), { status: 200, start: 0, end: 99, headers: { 'Accept-Ranges': 'bytes', 'Content-Length': '100' } });
});

test('a closed range: 206 with that slice, its Content-Range and the whole size', () => {
  assert.deepEqual(rangeResponse('bytes=10-19', 100), { status: 206, start: 10, end: 19, headers: { 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes 10-19/100', 'Content-Length': '10' } });
});

test('an open end runs to the end of the file; a last byte past the end is cut to it', () => {
  assert.deepEqual(rangeResponse('bytes=90-', 100), { status: 206, start: 90, end: 99, headers: { 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes 90-99/100', 'Content-Length': '10' } });
  assert.equal(rangeResponse('bytes=0-5000', 100).end, 99);
});

test('an open start is the last bytes of the file', () => {
  const r = rangeResponse('bytes=-30', 100);
  assert.deepEqual([r.status, r.start, r.end, r.headers['Content-Range']], [206, 70, 99, 'bytes 70-99/100']);
  assert.equal(rangeResponse('bytes=-500', 100).start, 0);
});

test('a range that starts past the end is refused with 416 and the size; one that is not a byte range, or runs backward, or is several, is ignored', () => {
  const r = rangeResponse('bytes=100-', 100);
  assert.equal(r.status, 416);
  assert.equal(r.headers['Content-Range'], 'bytes */100');
  assert.equal(rangeResponse('bytes=0-0', 0).status, 416);
  assert.equal(rangeResponse('bytes=5-3', 100).status, 200);
  assert.equal(rangeResponse('bytes=0-4,10-14', 100).status, 200);
  assert.equal(rangeResponse('items=0-4', 100).status, 200);
});

/* The video clock's arithmetic: where a video the page asked to play is on the film's clock. */

test('a video asked to play is where it started plus the film time since, at its own rate', () => {
  assert.equal(steppedTime({ start: 1, askedAt: 1000, now: 1500, rate: 1, loop: false, duration: 10 }), 1.5);
  assert.equal(steppedTime({ start: 0, askedAt: 0, now: 1000, rate: 2, loop: false, duration: 10 }), 2);
  assert.equal(steppedTime({ start: 3, askedAt: 500, now: 500, rate: 1, loop: false, duration: 10 }), 3);
});

test('a looped video wraps by its duration; one that is not stops at its end', () => {
  assert.ok(Math.abs(steppedTime({ start: 0, askedAt: 0, now: 25_000, rate: 1, loop: true, duration: 10 }) - 5) < 1e-9);
  assert.equal(steppedTime({ start: 9, askedAt: 0, now: 1000, rate: 1, loop: true, duration: 10 }), 0);
  assert.equal(steppedTime({ start: 9, askedAt: 0, now: 5000, rate: 1, loop: false, duration: 10 }), 10);
});

test('a duration that is not a number (not loaded) wraps nothing, and a rate of zero leaves the start', () => {
  assert.equal(steppedTime({ start: 2, askedAt: 0, now: 5000, rate: 1, loop: true, duration: NaN }), 7);
  assert.equal(steppedTime({ start: 2, askedAt: 0, now: 5000, rate: 0, loop: true, duration: 10 }), 2);
});

test('a negative rate runs backward: wrapped when it loops, stopped at 0 when it does not', () => {
  assert.equal(steppedTime({ start: 1, askedAt: 0, now: 2000, rate: -1, loop: true, duration: 10 }), 9);
  assert.equal(steppedTime({ start: 1, askedAt: 0, now: 2000, rate: -1, loop: false, duration: 10 }), 0);
});

test('the edges of a suffix range: bytes=-0 is unsatisfiable (416), and bytes= with neither number is no range at all, the whole file', () => {
  const r = rangeResponse('bytes=-0', 100);
  assert.deepEqual([r.status, r.headers['Content-Range']], [416, 'bytes */100']);
  const whole = rangeResponse('bytes=-', 100);
  assert.deepEqual([whole.status, whole.start, whole.end], [200, 0, 99]);
});

/* decodeClip: what it refuses before it runs ffmpeg (what it does not keep, and what it names, need ffmpeg: tools/hype/camera-decode.test.ts). */


test('a blob: or data: address is refused up front, in plain words, not as "fetch failed"', async () => {
  for (const url of ['blob:https://x.example/1234', 'data:video/webm;base64,AAAA']) {
    await assert.rejects(async () => decodeClip(url), (/** @type {Error} */ e) => /decodes only a served, file:, http or https address/.test(e.message) && e.message.includes(url) && !/fetch failed/.test(e.message));
  }
});


test('pageScripts: with the score on, its recorder comes first, so an init script that makes an AudioContext is recorded; off, init as given', () => {
  assert.deepEqual(pageScripts(['a', 'b'], true), [scoreScript(), 'a', 'b']);
  assert.deepEqual(pageScripts(['a', 'b'], false), ['a', 'b']);
});

test('pageScripts: the video clock\'s script comes after the score\'s recorder and before init, and only when the film holds videos', () => {
  const both = pageScripts(['a'], true, true);
  assert.equal(both.length, 3);
  assert.equal(both[0], scoreScript());
  assert.ok(both[1].includes('__kbFilm'), 'the second script is the video clock\'s');
  assert.equal(both[2], 'a');
  assert.deepEqual(pageScripts(['a'], false, false), ['a']);
  assert.equal(pageScripts(['a'], false, true).length, 2);
});

test('checkScore: a score with no faults is returned as it is; one with faults throws, naming the first (relative to zero) and the count', () => {
  const ok = { zero: 1, events: [], faults: [], buffers: {}, bytes: {}, media: {} };
  assert.equal(checkScore(ok), ok);
  const bad = { ...ok, zero: 1, faults: [{ t: 3.25, message: 'score: GainNode has no "pan"' }, { t: 4, message: 'other' }] };
  assert.throws(() => checkScore(bad), (/** @type {Error} */ e) => /2 times/.test(e.message) && /2\.250 s/.test(e.message) && /GainNode has no "pan"/.test(e.message) && !/other/.test(e.message));
  assert.throws(() => checkScore({ ...bad, faults: [bad.faults[0]] }), /1 time[^s]/);
});

/*
 * Held input (openCamera). The stand-in browser behind the real Cdp keeps the renderer's one rule that hung shoots: a press, release,
 * key or wheel is answered only when a frame is begun, and a Runtime.evaluate that arrives while one waits is answered only after it.
 */
function rendererDouble() {
  const sent = [];     // what the browser was asked, in order: an input by its type, everything else by its method
  const waiting = [];  // the ids the renderer has not answered
  let inputs = 0, onMessage;
  const emit = (msg) => queueMicrotask(() => onMessage({ data: JSON.stringify(msg) }));
  const ws = {
    addEventListener: (type, l) => { if (type === 'message') onMessage = l; },
    send(text) {
      const { id, method, params, sessionId } = JSON.parse(text);
      sent.push(method.startsWith('Input.') ? params.type : method);
      if (method.startsWith('Input.') && params.type !== 'mouseMoved') { inputs++; waiting.push(id); return; }
      if (method === 'Runtime.evaluate' && inputs > 0) { waiting.push(id); return; }
      if (method === 'HeadlessExperimental.beginFrame') { inputs = 0; for (const w of waiting.splice(0)) emit({ id: w, result: { result: { value: null } } }); }
      /* The clocks' gap (freeze) is 0; every video has its first picture, and the videos' step is null: the page holds none. */
      const value = params.expression?.includes('requestAnimationFrame') ? 0 : params.expression?.includes('unshown() === 0') ? true : null;
      emit({ id, result: { targetId: 't', sessionId: 's', result: { value } } });
      if (params.budget !== undefined) emit({ method: 'Emulation.virtualTimeBudgetExpired', sessionId, params: {} });
    },
  };
  const profile = mkdtempSync(join(tmpdir(), 'kb-camera-test-'));
  /* The stand-in has only what openCamera touches of the browser's process. */
  return { sent, launch: /** @type {any} */ (async () => ({ chrome: { exitCode: 0, kill() {} }, cdp: new Cdp(ws), profile })) };
}

const answered = async (promise, what) => {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} was not answered in 2 s`)), 2_000); });
  try { return await Promise.race([promise, late]); } finally { clearTimeout(timer); }
};

test('input that waits for a frame is sent after what the frame asks the page and just before it is begun, so the frame is answered', async () => {
  const browser = rendererDouble();
  const cam = await openCamera({ url: 'about:blank', videos: 'film', launch: browser.launch });
  await cam.freeze();
  /** @type {[string, () => unknown, string[]][]} */
  const acts = [
    ['press', () => cam.press(), ['mousePressed']], ['release', () => cam.release(), ['mouseReleased']],
    ['wheel', () => cam.wheel(100), ['mouseWheel']], ['key', () => cam.key('a'), ['keyDown', 'keyUp']],
  ];
  for (const [name, act, events] of acts) {
    browser.sent.length = 0;
    await act();
    await answered(cam.frame(true), `the frame after ${name}`);
    /* The two evaluates are the corner mark and the videos' step. */
    assert.deepEqual(browser.sent.slice(-(events.length + 3)), ['Runtime.evaluate', 'Runtime.evaluate', ...events, 'HeadlessExperimental.beginFrame'], name);
  }
  await cam.close();
});

test('a move is sent at once, and one made after a held press stays after it', async () => {
  const browser = rendererDouble();
  const cam = await openCamera({ url: 'about:blank', videos: 'film', launch: browser.launch });
  browser.sent.length = 0;
  await cam.move(1, 1);
  assert.deepEqual(browser.sent, ['mouseMoved']);
  await cam.press();
  await cam.move(2, 2);
  assert.deepEqual(browser.sent, ['mouseMoved']);
  await answered(cam.frame(false), 'the frame after a press and a move');
  assert.deepEqual(browser.sent.slice(1), ['Runtime.evaluate', 'mousePressed', 'mouseMoved', 'HeadlessExperimental.beginFrame']);
  await cam.close();
});

/* Under `pauseIfNetworkFetchesPending` a fetch that never answers stops the page's time, and the budget never expires: the frame says so instead of waiting for ever. */
test('a frame whose budget never expires throws after its wall-clock timeout, naming the frame and a pending fetch', async () => {
  let onMessage, stalled = false;
  const emit = (msg) => queueMicrotask(() => onMessage({ data: JSON.stringify(msg) }));
  const ws = {
    addEventListener: (type, l) => { if (type === 'message') onMessage = l; },
    send(text) {
      const { id, params, sessionId } = JSON.parse(text);
      const value = params.expression?.includes('requestAnimationFrame') ? 0 : null;
      emit({ id, result: { targetId: 't', sessionId: 's', result: { value } } });
      if (params.budget !== undefined && !stalled) emit({ method: 'Emulation.virtualTimeBudgetExpired', sessionId, params: {} });
    },
  };
  const cam = await openCamera({ url: 'about:blank', frameTimeout: 50, launch: /** @type {any} */ (async () => ({ chrome: { exitCode: 0, kill() {} }, cdp: new Cdp(ws), profile: mkdtempSync(join(tmpdir(), 'kb-stall-')) })) });
  await cam.freeze();
  await cam.frame(false);
  stalled = true;
  await assert.rejects(answered(cam.frame(true), 'the stalled frame'), /frame \d+.*network fetch may be pending/);
  await cam.close();
});

/*
 * The pointer's clock (openCamera, a real browser). Once the page's time is the film's, an input event's timeStamp is on the page's clock: code
 * that measures a gesture by its events' times (glitter's pickup, engine/ui/shine/flakes.ts, ages a move by STALE_MS) sees moves one frame apart
 * as one frame apart, however long the frames take to draw. Unstamped, the browser stamps each event with the wall clock, and a heavy page's
 * frame takes a quarter second of it.
 */
test('after the freeze, pointer events one frame apart are one frame apart on the page\'s clock, however slow the frames on the wall', async () => {
  const html = `<html><body><script>window.log = []; addEventListener('pointermove', (e) => log.push([e.timeStamp, performance.now()]));</script></body></html>`;
  const cam = await openCamera({ url: `data:text/html,${encodeURIComponent(html)}`, pointer: 'mouse' });
  try {
    await cam.freeze();
    for (let i = 0; i < 6; i++) {
      await cam.move(100 + 10 * i, 100);
      await new Promise((r) => setTimeout(r, 150));
      await cam.frame(true);
    }
    /** @type {[number, number][]} */
    const all = await cam.evaluate('log');
    /* The browser may add a move of its own (a hover check after the first layout); the six asked for are the last six. */
    assert.ok(all.length >= 6, `each move was a pointermove (${all.length})`);
    const log = all.slice(-6);
    for (let i = 1; i < log.length; i++) {
      const step = log[i][0] - log[i - 1][0];
      assert.ok(Math.abs(step - cam.dt) < 1, `move ${i} came ${step.toFixed(1)} ms after the one before on its timeStamp, not one frame (${cam.dt.toFixed(1)} ms)`);
      assert.ok(Math.abs(log[i][0] - log[i][1]) <= cam.dt + 1, `move ${i}'s timeStamp ${log[i][0].toFixed(1)} is within a frame of the page's clock as it ran (${log[i][1].toFixed(1)})`);
    }
  } finally { await cam.close(); }
});

/** The pixel size a JPEG's own frame header gives, whatever anyone says of it: [width, height]. */
function jpegSize(b) {
  /* The segments after the start marker, each two bytes of marker and two of length, up to the frame's (SOF0 to SOF2). */
  for (let i = 2; i + 9 <= b.length; i += 2 + b.readUInt16BE(i + 2)) {
    if (b[i] === 0xff && b[i + 1] >= 0xc0 && b[i + 1] <= 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
  }
  throw new Error('the picture is no JPEG with a frame header');
}

/*
 * The picture itself is css x scale (#2582). The page's devicePixelRatio and the film's size are not evidence of it: the emulated ratio reads 2 over a
 * picture at 1, and openFilm's ffmpeg enlarges whatever it is given.
 */
test('a filmed frame is css x scale pixels, by the picture\'s own header, and the page is still css wide with a pixel ratio of scale', async () => {
  for (const scale of [2, 1]) {
    const cam = await openCamera({ url: `data:text/html,${encodeURIComponent('<!doctype html><p>small text')}`, css: { width: 320, height: 180 }, scale });
    try {
      await cam.freeze();
      assert.deepEqual(jpegSize(await cam.frame(true)), [320 * scale, 180 * scale], `the picture at scale ${scale}`);
      assert.deepEqual(await cam.evaluate('[innerWidth, innerHeight, devicePixelRatio]'), [320, 180, scale]);
    } finally { await cam.close(); }
  }
});

/*
 * The scale moves nothing (#2582): the words lie where they lie at scale 1, a press lands where it is aimed and a turn of the wheel is as long. A take is cut by what stands
 * where on which frame, and Chromium launched with a device scale of its own gives as large a picture with the words up to a pixel off.
 */
test('the words, a press and a turn of the wheel are where they are at scale 1, at any scale', async () => {
  const html = `<!doctype html><body style="margin:0;height:3000px;font-family:Verdana,'DejaVu Sans',sans-serif">${[11, 13.75, 15, 17, 18.3].map((px) => `<p style="font-size:${px}px"><a>small words here</a></p>`).join('')}
    <button style="position:absolute;left:200px;top:100px;width:20px;height:20px"></button>
    <script>window.seen=[];addEventListener("mousemove",(e)=>{window.moved=[e.clientX,e.clientY]});addEventListener("mousedown",(e)=>seen.push(["press",e.clientX,e.clientY,e.target.tagName]));addEventListener("wheel",(e)=>seen.push(["turn",e.clientX,e.clientY,e.deltaX,e.deltaY]))</script>`;
  const at = async (scale) => {
    const cam = await openCamera({ url: `data:text/html,${encodeURIComponent(html)}`, css: { width: 320, height: 180 }, scale });
    try {
      await cam.until('document.readyState === "complete" && document.querySelectorAll("a").length === 5', { label: 'the page' });
      const words = await cam.evaluate('[...document.querySelectorAll("a")].map((a) => { const r = a.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })');
      await cam.freeze();
      await cam.move(210, 110);
      await cam.frame(true);
      await cam.frame(true);
      const moved = await cam.evaluate('window.moved');
      await cam.press();
      await cam.frame(true);
      await cam.release();
      await cam.frame(true);
      await cam.wheel(12);
      for (let i = 0; i < 20; i++) await cam.frame(true);
      return { words, moved, seen: await cam.evaluate('seen'), scrolled: await cam.evaluate('scrollY') };
    } finally { await cam.close(); }
  };
  const one = await at(1);
  assert.deepEqual({ ...one, words: 5 }, { words: 5, moved: [210, 110], seen: [['press', 210, 110, 'BUTTON'], ['turn', 210, 110, 0, 12]], scrolled: 12 });
  /* What a listener reads of a turn is the turn over the pixel ratio, as it was before the picture was full size: Stick Around's take is timed on it. */
  for (const scale of [1.5, 2]) assert.deepEqual(await at(scale), { ...one, seen: [one.seen[0], ['turn', 210, 110, 0, 12 / scale]] }, `at scale ${scale}`);
});

/*
 * Chromium scrolls a box by itself while a selection is dragged past its edge, and it looks for the pointer in the window, whose coordinates are the page's times the
 * scale. So a word dragged over in the lower half of the page was past every edge: the form ran to its end and the words were lost (THIS's take, on its form).
 */
test('words dragged over low in a box that scrolls are selected, and the box stays where it is, at any scale', async () => {
  const lines = Array.from({ length: 30 }, (_, i) => `<p id="p${i}" style="margin:0;height:20px;font:15px monospace">hooves</p>`).join('');
  const html = `<!doctype html><body style="margin:0;height:3000px"><div id="box" style="height:180px;overflow-y:auto">${lines}</div>`;
  for (const scale of [1, 1.5, 2]) {
    const cam = await openCamera({ url: `data:text/html,${encodeURIComponent(html)}`, css: { width: 320, height: 180 }, scale });
    try {
      await cam.until('document.getElementById("p29") !== null', { label: 'the lines' });
      await cam.evaluate('document.getElementById("box").scrollTop = 40');
      const word = await cam.evaluate('(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById("p8")); const b = r.getBoundingClientRect(); return { left: b.left, right: b.right, y: b.top + b.height / 2 }; })()');
      await cam.freeze();
      await cam.move(word.left + 1, word.y);
      await cam.frame(true);
      await cam.press();
      for (let i = 0; i <= 10; i++) {
        await cam.move(word.left + 1 + (word.right - word.left - 2) * i / 10, word.y);
        await cam.frame(true);
        /* The box is scrolled by a timer of the browser's own. */
        await sleep(30);
      }
      await cam.release();
      for (let i = 0; i < 3; i++) await cam.frame(true);
      assert.deepEqual(await cam.evaluate('[String(getSelection()), document.getElementById("box").scrollTop, scrollY]'), ['hooves', 40, 0], `at scale ${scale}`);
      await cam.wheel(12);
      for (let i = 0; i < 20; i++) await cam.frame(true);
      assert.equal(await cam.evaluate('document.getElementById("box").scrollTop'), 52, `the box still scrolls after it, at scale ${scale}`);
    } finally { await cam.close(); }
  }
});

/*
 * The board's own page scrolls by its body's overflow, which passes to the window. Holding the root still too would make the body a box of its own, and a press on words
 * would move a bar that sticks to the top, or lose the page's place for good. A dialog sets the body's overflow to hidden, which passes to the window just the same.
 */
test('a press on words moves nothing on a page that scrolls by its body', async () => {
  const pages = {
    'a bar that sticks': '<body style="margin:0;overflow-y:scroll"><div id="bar" style="position:sticky;top:0;height:20px">bar</div><p id="words" style="margin:60px 0">hooves</p><div style="height:3000px"></div>',
    'a page held behind an open dialog': '<body style="margin:0;overflow:hidden"><div id="bar" style="position:sticky;top:0;height:20px">bar</div><p id="words" style="margin:60px 0">hooves</p><div style="height:3000px"></div>',
    'a body as tall as the window': '<style>html,body{height:100%;margin:0}body{overflow-y:auto}</style><div id="bar" style="position:sticky;top:0;height:20px">bar</div><p id="words" style="margin:60px 0">hooves</p><div style="height:3000px"></div>',
  };
  for (const [name, html] of Object.entries(pages)) {
    const cam = await openCamera({ url: `data:text/html,${encodeURIComponent(`<!doctype html>${html}`)}`, css: { width: 320, height: 180 }, scale: 2 });
    try {
      await cam.until('document.readyState === "complete" && document.getElementById("words") !== null', { label: 'the words' });
      await cam.evaluate('scrollTo(0, 40)');
      const place = () => cam.evaluate('[scrollY, document.getElementById("bar").getBoundingClientRect().top, document.getElementById("words").getBoundingClientRect().top]');
      const before = await place(), [, , top] = before;
      assert.deepEqual(before.slice(0, 2), [40, 0], name);
      await cam.freeze();
      await cam.move(10, top + 8);
      await cam.frame(true);
      await cam.press();
      for (let i = 0; i < 3; i++) await cam.frame(true);
      assert.deepEqual(await place(), before, `${name}, the button down`);
      await cam.release();
      for (let i = 0; i < 3; i++) await cam.frame(true);
      assert.deepEqual(await place(), before, `${name}, the button up`);
    } finally { await cam.close(); }
  }
});

/* A frame drawn before the film starts that nobody films asks for no display update: with the haze's WebGL canvases on a software renderer, such a frame's display update was never
 * acknowledged in the Hot Debate look (#2218), and nothing is read from it. Every filmed frame, and every frame once the film's time is frozen, asks for one. */
test('a frame nobody films, before the film starts, asks for no display update; every other frame does', async () => {
  const asked = [];
  let onMessage;
  const emit = (msg) => queueMicrotask(() => onMessage({ data: JSON.stringify(msg) }));
  const ws = {
    addEventListener: (type, l) => { if (type === 'message') onMessage = l; },
    send(text) {
      const { id, method, params, sessionId } = JSON.parse(text);
      if (method === 'HeadlessExperimental.beginFrame') asked.push(params.noDisplayUpdates);
      const value = params.expression?.includes('requestAnimationFrame') ? 0 : null;
      emit({ id, result: { targetId: 't', sessionId: 's', result: { value } } });
      if (params.budget !== undefined) emit({ method: 'Emulation.virtualTimeBudgetExpired', sessionId, params: {} });
    },
  };
  const cam = await openCamera({ url: 'about:blank', launch: /** @type {any} */ (async () => ({ chrome: { exitCode: 0, kill() {} }, cdp: new Cdp(ws), profile: mkdtempSync(join(tmpdir(), 'kb-ndu-')) })) });
  await cam.frame(false);
  await cam.frame(true);
  assert.deepEqual(asked.splice(0), [true, false]);
  await cam.freeze();
  asked.length = 0;
  await cam.frame(false);
  await cam.frame(true);
  assert.deepEqual(asked, [false, false]);
  await cam.close();
});
