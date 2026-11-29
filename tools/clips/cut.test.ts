import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cutArgs, parseTime, upsertRow } from './cut.ts';

const base = { source: 'in.mp4', start: '1:02.5', end: '1:30', lufs: -18 };

test('cutArgs gives the webm its listed flags, in order', () => {
  assert.deepEqual(cutArgs({ ...base, out: 'a.webm', kind: 'webm' }), [
    '-y', '-hide_banner', '-nostats', '-ss', '1:02.5', '-to', '1:30', '-i', 'in.mp4',
    '-vf', 'scale=-2:360', '-ac', '1', '-af', 'loudnorm=I=-18:TP=-1:LRA=11',
    '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-b:v', '180k', '-c:a', 'libopus', '-b:a', '40k', '-cues_to_front', '1', 'a.webm',
  ]);
});

test('cutArgs gives the mp4 its listed flags, in order', () => {
  assert.deepEqual(cutArgs({ ...base, out: 'a.mp4', kind: 'mp4' }), [
    '-y', '-hide_banner', '-nostats', '-ss', '1:02.5', '-to', '1:30', '-i', 'in.mp4',
    '-vf', 'scale=-2:360', '-ac', '1', '-af', 'loudnorm=I=-18:TP=-1:LRA=11',
    '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-b:v', '260k', '-c:a', 'aac', '-b:a', '48k', '-movflags', '+faststart', 'a.mp4',
  ]);
});

test('cutArgs takes the loudness target it is given', () => {
  assert.ok(cutArgs({ ...base, lufs: -20, out: 'a.mp4', kind: 'mp4' }).includes('loudnorm=I=-20:TP=-1:LRA=11'));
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
