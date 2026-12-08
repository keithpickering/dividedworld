import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { cutArgs, parseTime, upsertRow } from './cut.ts';

const base = { source: 'in.mp4', start: '1:02.5', end: '1:30', lufs: -18 };

const head = ['-y', '-hide_banner', '-nostats', '-ss', '1:02.5', '-to', '1:30', '-i', 'in.mp4', '-vf', 'scale=-2:360'];
const audio = ['-ac', '1', '-af', 'loudnorm=I=-18:TP=-1:LRA=11'];

test('cutArgs gives the webm two passes, the first writing only its log', () => {
  const vp9 = ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-b:v', '180k'];
  assert.deepEqual(cutArgs({ ...base, out: 'a.webm', kind: 'webm', passlog: '/t/a-webm' }), [
    [...head, ...vp9, '-pass', '1', '-passlogfile', '/t/a-webm', '-an', '-f', 'null', '-'],
    [...head, ...audio, ...vp9, '-pass', '2', '-passlogfile', '/t/a-webm', '-c:a', 'libopus', '-b:a', '40k', '-cues_to_front', '1', 'a.webm'],
  ]);
});

test('cutArgs gives the mp4 its one run, as it always has', () => {
  assert.deepEqual(cutArgs({ ...base, out: 'a.mp4', kind: 'mp4', passlog: '/t/a-mp4' }), [
    [...head, ...audio, '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-b:v', '260k', '-c:a', 'aac', '-b:a', '48k', '-movflags', '+faststart', 'a.mp4'],
  ]);
});

test("the webm's pass 1 writes no audio and no file, and both passes share the log", () => {
  const [one, two] = cutArgs({ ...base, out: 'a.webm', kind: 'webm', passlog: '/t/x' });
  assert.ok(one.includes('-an') && one.at(-1) === '-' && !one.some((a) => a.startsWith('loudnorm')));
  assert.equal(one[one.indexOf('-passlogfile') + 1], '/t/x');
  assert.equal(two[two.indexOf('-passlogfile') + 1], '/t/x');
  assert.equal(two.at(-1), 'a.webm');
});

test('cutArgs takes the loudness target it is given', () => {
  assert.ok(cutArgs({ ...base, lufs: -20, out: 'a.mp4', kind: 'mp4', passlog: '/t/x' })[0].includes('loudnorm=I=-20:TP=-1:LRA=11'));
});

test('parseTime reads SS, MM:SS and HH:MM:SS.mmm', () => {
  assert.equal(parseTime('7'), 7);
  assert.equal(parseTime('1:02.5'), 62.5);
  assert.equal(parseTime('1:01:01.250'), 3661.25);
});

test('parseTime throws on anything else', () => {
  for (const bad of ['x', '', '1:2:3:4', '1:-2', '-5', '1::2', '1:75', ' 3']) assert.throws(() => parseTime(bad), /time/i, bad);
});

test('upsertRow replaces in place and appends at the end', () => {
  const m = [{ key: 'a', n: 1 }, { key: 'b', n: 1 }, { key: 'c', n: 1 }];
  assert.deepEqual(upsertRow(m, { key: 'b', n: 2 }), [{ key: 'a', n: 1 }, { key: 'b', n: 2 }, { key: 'c', n: 1 }]);
  assert.deepEqual(upsertRow(m, { key: 'd', n: 2 }).map((r) => r.key), ['a', 'b', 'c', 'd']);
  assert.equal(m.length, 3, 'the input is not changed');
});

// The refusals of tools/cut-clip.mjs, spawned over a scratch --root. Each is decided before ffmpeg is needed, so these
// run with or without it on the path.
const made: string[] = [];
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const tool = fileURLToPath(new URL('../cut-clip.mjs', import.meta.url));

function scratch(manifest = '[]\n') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cut-clip-test-'));
  const ui = path.join(root, 'instances', 'divided-world', 'ui');
  made.push(root);
  fs.mkdirSync(path.join(ui, 'tune-it-out', 'clips'), { recursive: true });
  fs.writeFileSync(path.join(ui, 'sounds.ts'), 'export const TARGET_LUFS = -18;\n');
  fs.writeFileSync(path.join(ui, 'tune-it-out', 'clips', 'clips.json'), manifest);
  fs.writeFileSync(path.join(root, 'src.mp4'), 'not really a video');
  return { root, clips: path.join(ui, 'tune-it-out', 'clips') };
}

function run(root: string, args: string[]) {
  const r = spawnSync(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings=ExperimentalWarning', tool, ...args, '--root', root],
    { encoding: 'utf8' },
  );
  return { status: r.status, err: r.stderr };
}

test('cut-clip refuses a cut over 75 seconds, changing nothing', () => {
  const { root, clips } = scratch();
  const r = run(root, [path.join(root, 'src.mp4'), '0', '76', 'ok-key']);
  assert.equal(r.status, 1);
  assert.match(r.err, /at most 75/);
  assert.deepEqual(fs.readdirSync(clips), ['clips.json']);
});

test('cut-clip refuses a key that is not kebab case', () => {
  const { root, clips } = scratch();
  const r = run(root, [path.join(root, 'src.mp4'), '0', '5', 'Bad_Key']);
  assert.equal(r.status, 1);
  assert.match(r.err, /kebab case/);
  assert.deepEqual(fs.readdirSync(clips), ['clips.json']);
});

test('cut-clip refuses an unknown flag and a flag value that starts with --', () => {
  const { root } = scratch();
  const pos = [path.join(root, 'src.mp4'), '0', '5', 'ok-key'];
  const unknown = run(root, [...pos, '--bogus', 'x']);
  assert.equal(unknown.status, 1);
  assert.match(unknown.err, /unknown flag --bogus/);
  const eaten = run(root, [...pos, '--caption', '--instance']);
  assert.equal(eaten.status, 1);
  assert.match(eaten.err, /--caption needs a value/);
});

test('cut-clip refuses a malformed clips.json before cutting, writing nothing', () => {
  const { root, clips } = scratch('{ not json');
  const r = run(root, [path.join(root, 'src.mp4'), '0', '5', 'ok-key']);
  assert.equal(r.status, 1);
  assert.match(r.err, /clips\.json/);
  assert.match(r.err, /not valid JSON/);
  assert.deepEqual(fs.readdirSync(clips), ['clips.json']);
  assert.equal(fs.readFileSync(path.join(clips, 'clips.json'), 'utf8'), '{ not json');
});
