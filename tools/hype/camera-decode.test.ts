/**
 * The camera's decode of a clip (tools/hype/camera.mjs `decodeClip`), which runs ffmpeg and ffprobe: what it does not keep, what it names,
 * and what it leaves behind when the process is stopped. These need ffmpeg, so they run with the camera's browser tests in the acceptance
 * job, which installs it, and not in the build's unit tests (tools/hype/camera.test.mjs keeps the decode's refusals, which run no ffmpeg).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodeClip } from './camera.mjs';

const CLIP = fileURLToPath(new URL('../../instances/divided-world/ui/haze-motion/wide.vp9.webm', import.meta.url));

test('a failed decode is not kept: the same address decodes once it answers', { timeout: 60_000 }, async () => {
  /* A missing file is refused before any promise is cached; an address that fails inside the cached promise (a 404) is the case. */
  const missing = join(mkdtempSync(join(tmpdir(), 'kb-camera-test-')), 'late.webm');
  await assert.rejects(async () => decodeClip(pathToFileURL(missing).href));
  let there = false;
  const server = createServer((req, res) => { if (!there) { res.statusCode = 404; res.end(); } else res.end(readFileSync(CLIP)); });
  await new Promise<void>((r) => { server.listen(0, '127.0.0.1', () => { r(undefined); }); });
  const url = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/late.webm`;
  try {
    await assert.rejects(decodeClip(url), /answered 404/);
    there = true;
    const clip = await decodeClip(url);
    assert.ok(clip.frames > 0 && existsSync(clip.dir));
  } finally { server.close(); }
});

test('a file with no video stream is named as such', { timeout: 60_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kb-camera-test-'));
  const file = join(dir, 'audio-only.wav');
  await new Promise<void>((resolve, reject) => { spawn('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=0.1', file]).on('exit', (c) => (c === 0 ? resolve() : reject(new Error('ffmpeg')))); });
  await assert.rejects(decodeClip(pathToFileURL(file).href), (e: Error) => e.message.endsWith('has no video stream') && e.message.includes('audio-only.wav'));
});

/* The temp folders of a decode are removed when the process is stopped by a signal, which skips 'exit'. */
for (const signal of ['SIGINT', 'SIGTERM']) {
  test(`${signal} removes the decoded frames, and the process still ends by that signal`, { timeout: 60_000 }, async () => {
    const camera = fileURLToPath(new URL('./camera.mjs', import.meta.url));
    const child = spawn(process.execPath, ['--input-type=module', '-e', `import { decodeClip } from ${JSON.stringify(camera)}; const c = await decodeClip(${JSON.stringify(pathToFileURL(CLIP).href)}); console.log(c.dir); setInterval(() => {}, 1000);`], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    const dir = await new Promise<string>((resolve, reject) => { child.stdout.on('data', (d) => { out += d; if (out.includes('\n')) resolve(out.trim()); }); child.on('exit', () => reject(new Error('left early'))); });
    assert.ok(existsSync(dir), 'the frames are there while it runs');
    const ended = new Promise<{ code: number | null; sig: NodeJS.Signals | null }>((resolve) => { child.on('exit', (code, sig) => resolve({ code, sig })); });
    child.kill(signal as NodeJS.Signals);
    const { code, sig } = await ended;
    assert.equal(existsSync(dir), false, 'the frames are gone');
    assert.equal(sig, signal, `ended by ${signal} (code ${code})`);
  });
}
