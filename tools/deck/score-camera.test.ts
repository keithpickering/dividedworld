/**
 * The score's faults through the real camera (tools/hype/camera.mjs `score: true`): a page whose sound code reaches a member the
 * recorder does not have, and swallows the throw as the mixer does, films a take that FAILS when the camera reads its score; a page
 * that stays inside what the recorder has reads clean. It opens the camera's headless shell, as the score's acceptance test does.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openCamera } from '../hype/camera.mjs';

const page = (body: string) => 'data:text/html,' + encodeURIComponent(`<!doctype html><title>faults</title><body>faults<script>${body}</script>`);

test('a swallowed throw from a member the recorder lacks fails the take when the camera reads the score, naming it', { timeout: 60_000 }, async () => {
  const cam = await openCamera({ url: page('const c = new AudioContext(); try { c.createOscillator(); } catch {} window.ready = true;'), css: { width: 200, height: 100 }, scale: 1, score: true } as any);
  try {
    await cam.until('window.ready === true', { label: 'the page ran' });
    await assert.rejects((cam as any).score(), /faulted 1 time;.*AudioContext has no "createOscillator"/);
  } finally { await cam.close(); }
});

test('a page inside what the recorder has reads clean', { timeout: 60_000 }, async () => {
  const cam = await openCamera({ url: page('const c = new AudioContext(); const g = c.createGain(); g.connect(c.destination); window.ready = true;'), css: { width: 200, height: 100 }, scale: 1, score: true } as any);
  try {
    await cam.until('window.ready === true', { label: 'the page ran' });
    const s = await (cam as any).score();
    assert.deepEqual(s.faults, []);
    assert.ok(s.events.length >= 2);
  } finally { await cam.close(); }
});

/* Under virtual time's 'advance' policy each frame in which the page starts a load runs up to 10 ms over its budget, and the overshoots add up: a
   take that plays sounds and draws pictures stamps its last events past the film's end, and the score is refused. */
test('a page that loads things while it is filmed keeps the film\'s time: no event is stamped past the last frame', { timeout: 60_000 }, async () => {
  const body = `const g = new AudioContext().createGain(); let n = 0;
    const f = () => { if (window.go) { n++; g.gain.setValueAtTime(1, performance.now() / 1000); if (n % 5 === 0) fetch('data:text/plain,' + n); if (n % 7 === 0) setTimeout(() => { new Image().src = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' + n; }, 8); } requestAnimationFrame(f); };
    requestAnimationFrame(f); window.ready = true;`;
  const cam = await openCamera({ url: page(body), css: { width: 200, height: 100 }, scale: 1, score: true } as any) as any;
  try {
    await cam.until('window.ready === true', { label: 'the page ran' });
    await cam.freeze();
    await cam.markScore();
    await cam.evaluate('window.go = true');
    const frames = 60, length = frames / 60;
    for (let i = 0; i < frames; i++) await cam.frame(true);
    const now = await cam.evaluate('performance.now() / 1000 - window.__deckScore().zero');
    assert.ok(Math.abs(now - length) < 0.001, `after ${frames} frames the page's time is ${now} s from zero, not ${length}`);
    const score = await cam.score();
    /* The same millisecond as above: the page's clock is rounded to a tenth of one, so the last frame's event can read a step past the end. */
    const past = score.events.filter((e: { t: number }) => e.t - score.zero > length + 0.001);
    assert.equal(past.length, 0, `${past.length} events past the film's end`);
  } finally { await cam.close(); }
});
