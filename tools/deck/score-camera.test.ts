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
