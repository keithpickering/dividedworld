/** The edit's command: `--length` reads only the takes' notes, so it can be printed before the pictures and sounds are kept; and small takes cut inside. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const edit = (args: string[]) => spawnSync(process.execPath, ['tools/deck/edit.mjs', ...args], { encoding: 'utf8' });

test('--length prints the deck\'s length from the takes\' notes alone', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'deck-edit-'));
  try {
    writeFileSync(path.join(dir, 'sheet.json'), JSON.stringify([{ id: 'a' }, { id: 'end' }]));
    writeFileSync(path.join(dir, 'a.json'), JSON.stringify({ frames: 600, length: 10 }));
    writeFileSync(path.join(dir, 'end.json'), JSON.stringify({ frames: 241, length: 241 / 60 }));
    const r = edit(['--length', '--sheet', path.join(dir, 'sheet.json'), '--takes', dir]);
    assert.equal(r.stderr, '');
    assert.equal(r.stdout.trim(), '0:14.02');
    assert.equal(r.status, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('--length names a segment with no note', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'deck-edit-'));
  try {
    writeFileSync(path.join(dir, 'sheet.json'), JSON.stringify([{ id: 'a' }, { id: 'missing-take' }]));
    writeFileSync(path.join(dir, 'a.json'), JSON.stringify({ frames: 60 }));
    const r = edit(['--length', '--sheet', path.join(dir, 'sheet.json'), '--takes', dir]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /missing-take/u);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('--music with no file after it is refused, not ignored', () => {
  const r = edit(['--music']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--music needs a file/u);
});

const ffmpeg = (args: string[]) => {
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { maxBuffer: 1 << 28 });
  assert.equal(r.status, 0, String(r.stderr));
  return r.stdout;
};

/** A folder with a sheet of two takes, `a` (3 s) and `end` (1 s), and the cut list given; `whole` makes their pictures and sounds too. */
function small(cuts: unknown, whole = false) {
  const dir = mkdtempSync(path.join(tmpdir(), 'deck-edit-'));
  writeFileSync(path.join(dir, 'sheet.json'), JSON.stringify([{ id: 'a' }, { id: 'end' }]));
  writeFileSync(path.join(dir, 'cuts.json'), JSON.stringify(cuts));
  for (const [id, frames] of [['a', 180], ['end', 60]] as const) {
    writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ frames, fps: 60 }));
    if (!whole) continue;
    /* Each frame is one flat gray that says its number, and the sound is a tone whose phase a bad join would break. */
    ffmpeg(['-f', 'lavfi', '-i', `color=black:s=192x108:r=60:d=${frames / 60},format=gray,geq=lum='20+N'`, '-frames:v', String(frames), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-qp', '0', path.join(dir, `${id}.mp4`)]);
    ffmpeg(['-f', 'lavfi', '-i', `sine=frequency=${id === 'a' ? 317 : 211}:r=48000:d=${frames / 60},volume=4`, '-ac', '2', path.join(dir, `${id}.wav`)]);
  }
  const args = ['--sheet', path.join(dir, 'sheet.json'), '--takes', dir];
  return { dir, args, cutArgs: [...args, '--cuts', path.join(dir, 'cuts.json')], done: () => rmSync(dir, { recursive: true, force: true }) };
}
const probe = (file: string, stream: string) => Number(spawnSync('ffprobe', ['-v', 'error', '-select_streams', stream, '-count_frames', '-show_entries', stream === 'v' ? 'stream=nb_read_frames' : 'stream=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }).stdout.trim().replace(',', ''));

/** The peak of a film's sound above 3 kHz from one sample to another: a tone has nothing there, and a click has. */
function highest(file: string, from: number, to: number) {
  const pcm = ffmpeg(['-i', file, '-af', 'highpass=f=3000:p=2,highpass=f=3000:p=2', '-ac', '1', '-ar', '48000', '-f', 'f32le', '-']);
  const s = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length - pcm.length % 4));
  return s.slice(from, to).reduce((m, x) => Math.max(m, Math.abs(x)), 0);
}

test('--length with --cuts prints the length after the cuts', () => {
  const t = small({ a: [{ from: 30, to: 60 }, { from: 100, to: 150 }] });
  try {
    const r = edit(['--length', ...t.cutArgs]);
    assert.equal(r.stderr, '');
    assert.equal(r.stdout.trim(), '0:02.67');
    assert.equal(edit(['--length', ...t.args]).stdout.trim(), '0:04.00');
  } finally { t.done(); }
});

test('--cuts refuses a bad stretch by name, a missing file and a flag with no file', () => {
  const t = small({ a: [{ from: 170, to: 181 }] });
  try {
    const r = edit(['--length', ...t.cutArgs]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /"a".*170 to 181/u);
    const none = edit(['--length', ...t.args, '--cuts', path.join(t.dir, 'nowhere.json')]);
    assert.equal(none.status, 1);
    assert.match(none.stderr, /no cut list at .*nowhere\.json/u);
    const bare = edit(['--length', ...t.args, '--cuts']);
    assert.equal(bare.status, 1);
    assert.match(bare.stderr, /--cuts needs a file/u);
  } finally { t.done(); }
});

test('a track long enough only for the cut deck is taken with the cuts and refused without them', () => {
  const t = small({ a: [{ from: 30, to: 150 }] }, true);
  try {
    const track = path.join(t.dir, 'track.wav'), out = path.join(t.dir, 'out.mp4');
    ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=97:r=48000:d=2.5', '-ac', '2', track]);
    const r = edit([...t.cutArgs, '--music', track, '--out', out]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /0:02\.00/u);
    const whole = edit([...t.args, '--music', track, '--out', out]);
    assert.equal(whole.status, 1);
    assert.match(whole.stderr, /1\.50 s short/u);
  } finally { t.done(); }
});

test('the track is at its full level from the first moment to the last, with no fade', () => {
  const t = small({}, true);
  try {
    /* With no sound from the game, the track is never dipped, so a steady tone should come out steady. */
    for (const [id, d] of [['a', 3], ['end', 1]] as const) ffmpeg(['-f', 'lavfi', '-i', `anullsrc=r=48000:cl=stereo:d=${d}`, path.join(t.dir, `${id}.wav`)]);
    const track = path.join(t.dir, 'track.wav'), out = path.join(t.dir, 'out.mp4');
    ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=440:r=48000:d=5', '-ac', '2', track]);
    const r = edit([...t.args, '--music', track, '--out', out]);
    assert.equal(r.status, 0, r.stderr);
    const pcm = ffmpeg(['-i', out, '-ac', '1', '-ar', '48000', '-f', 'f32le', '-']);
    const s = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length - pcm.length % 4));
    const level = (from: number, to: number) => Math.sqrt(s.slice(from * 48000, to * 48000).reduce((n, x) => n + x * x, 0) / ((to - from) * 48000));
    const middle = level(1.5, 2);
    for (const [from, to] of [[0.02, 0.1], [3.1, 3.2], [3.85, 3.95]] as const) {
      const share = level(from, to) / middle;
      assert.ok(share > 0.9 && share < 1.1, `from ${from} s the track is at ${share.toFixed(2)} of its level in the middle`);
    }
  } finally { t.done(); }
});

test('a held scene stays on its last frame, and the track plays on under it', () => {
  const t = small({ end: { hold: 30, why: 'the track rings out' } }, true);
  try {
    const track = path.join(t.dir, 'track.wav'), out = path.join(t.dir, 'out.mp4');
    ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=97:r=48000:d=5', '-ac', '2', track]);
    const r = edit([...t.cutArgs, '--music', track, '--out', out]);
    assert.equal(r.status, 0, r.stderr);
    const grays = [...ffmpeg(['-i', out, '-vf', 'crop=200:200:800:400,scale=1:1:flags=area,format=gray', '-f', 'rawvideo', '-'])];
    assert.equal(grays.length, 270);
    grays.slice(240).forEach((g, i) => assert.ok(Math.abs(g - 79) <= 1, `held frame ${i}: gray ${g} is not the last frame's 79`));
    assert.ok(Math.abs(probe(out, 'a') - 4.5) < 0.03, `the sound is ${probe(out, 'a')} s`);
    const pcm = ffmpeg(['-i', out, '-ss', '4.2', '-t', '0.2', '-ac', '1', '-f', 'f32le', '-']);
    const s = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length - pcm.length % 4));
    assert.ok(s.reduce((m, x) => Math.max(m, Math.abs(x)), 0) > 0.05, 'the track is silent under the hold');
  } finally { t.done(); }
});

test('the finished film\'s true peak is no higher than -1 dBTP, encoded', () => {
  const t = small({}, true);
  try {
    for (const [id, d] of [['a', 3], ['end', 1]] as const) ffmpeg(['-f', 'lavfi', '-i', `anullsrc=r=48000:cl=stereo:d=${d}`, path.join(t.dir, `${id}.wav`)]);
    const track = path.join(t.dir, 'track.wav'), out = path.join(t.dir, 'out.mp4');
    /* A hard-edged hit twice a second: the encoder overshoots its edges, as it does a game's loudest hits. */
    ffmpeg(['-f', 'lavfi', '-i', "aevalsrc='0.9*sgn(sin(2*PI*90*t))*exp(-25*mod(t,0.5))':s=48000:d=5", '-ac', '2', track]);
    const r = edit([...t.args, '--music', track, '--out', out]);
    assert.equal(r.status, 0, r.stderr);
    const log = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', out, '-vn', '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
    const peak = Number(/Peak:\s+(-?[\d.]+) dBFS/u.exec(log)?.[1]);
    assert.ok(peak <= -1, `the true peak is ${peak} dBTP`);
  } finally { t.done(); }
});

test('the film leaves out exactly the frames named, and its sound is cut with them with no click at the joins', () => {
  const t = small({ a: [{ from: 31, to: 62 }, { from: 101, to: 150 }] }, true);
  try {
    const out = path.join(t.dir, 'out.mp4');
    const r = edit([...t.cutArgs, '--out', out]);
    assert.equal(r.status, 0, r.stderr);
    /* The picture: every frame's gray, read back, is the next kept frame's number. */
    const grays = [...ffmpeg(['-i', out, '-vf', 'crop=200:200:800:400,scale=1:1:flags=area,format=gray', '-f', 'rawvideo', '-'])];
    const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => 20 + from + i);
    const want = [...range(0, 31), ...range(62, 101), ...range(150, 180), ...range(0, 60)];
    assert.equal(grays.length, want.length);
    grays.forEach((g, i) => assert.ok(Math.abs(g - want[i]!) <= 1, `frame ${i}: gray ${g} is not ${want[i]}`));
    assert.equal(probe(out, 'v'), 160);
    assert.ok(Math.abs(probe(out, 'a') - 160 / 60) < 0.03, `the sound is ${probe(out, 'a')} s`);
    /* The sound around each join stays far under the tone. */
    for (const join of [31, 70]) {
      const peak = highest(out, join * 800 - 1500, join * 800 + 1500);
      assert.ok(peak < 0.004, `the join at frame ${join} clicks: ${peak}`);
    }
  } finally { t.done(); }
});

test('a cut from a take\'s first frame or to its last opens and closes the sound without a click', () => {
  const t = small({ a: [{ from: 0, to: 31 }, { from: 149, to: 180 }] }, true);
  try {
    const out = path.join(t.dir, 'out.mp4');
    assert.equal(edit([...t.cutArgs, '--out', out]).status, 0);
    assert.ok(highest(out, 0, 1500) < 0.004, `the start clicks: ${highest(out, 0, 1500)}`);
    /* The next take's tone starts on this sample too, which alone measures 0.004; an end with no fade measures over 0.2. */
    const end = highest(out, 118 * 800 - 1500, 118 * 800 + 1500);
    assert.ok(end < 0.02, `the end clicks: ${end}`);
  } finally { t.done(); }
});

test('the sound left out is the picture\'s own frames, to the frame', () => {
  const t = small({ a: [{ from: 30, to: 60 }] }, true);
  try {
    /* A tone that sounds only in frames 20 to 25 and 70 to 75, which are kept, and in 32 to 58, which are not. */
    const on = (from: number, to: number) => `between(t,${from}/60,${to}/60-1/48000)`;
    ffmpeg(['-f', 'lavfi', '-i', `aevalsrc='0.5*sin(2*PI*600*t)*(${on(20, 25)}+${on(32, 58)}+${on(70, 75)})':s=48000:d=3`, '-ac', '2', path.join(t.dir, 'a.wav')]);
    ffmpeg(['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo:d=1', path.join(t.dir, 'end.wav')]);
    const out = path.join(t.dir, 'out.mp4');
    assert.equal(edit([...t.cutArgs, '--out', out]).status, 0);
    const pcm = ffmpeg(['-i', out, '-ac', '1', '-ar', '48000', '-f', 'f32le', '-']);
    const s = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length - pcm.length % 4));
    const level = Array.from({ length: 210 }, (_, f) => Math.sqrt(s.slice(f * 800, f * 800 + 800).reduce((n, x) => n + x * x, 0) / 800)), top = Math.max(...level);
    assert.deepEqual(level.flatMap((l, f) => (l > top / 2 ? [f] : [])), [20, 21, 22, 23, 24, 40, 41, 42, 43, 44]);
  } finally { t.done(); }
});

test('a whole take gets no filter of the cuts, with no list, an empty one or one for another take', () => {
  const t = small({}, true);
  try {
    /* An ffmpeg in front of the real one that writes down what it was asked. */
    const log = path.join(t.dir, 'asked.txt'), real = spawnSync('which', ['ffmpeg'], { encoding: 'utf8' }).stdout.trim();
    writeFileSync(path.join(t.dir, 'ffmpeg'), `#!/bin/sh\nprintf '%s\\n' "$@" >> "${log}"\nexec "${real}" "$@"\n`, { mode: 0o755 });
    const asked = (args: string[]) => {
      rmSync(log, { force: true });
      const r = spawnSync(process.execPath, ['tools/deck/edit.mjs', ...args, '--out', path.join(t.dir, 'out.mp4')], { encoding: 'utf8', env: { ...process.env, PATH: `${t.dir}:${process.env.PATH}` } });
      assert.equal(r.status, 0, r.stderr);
      return readFileSync(log, 'utf8').split('\n').filter((l) => l.includes('concat='));
    };
    const plain = asked(t.args), film = readFileSync(path.join(t.dir, 'out.mp4'));
    assert.equal(plain.length, 2);
    for (const filter of ['select=', 'asplit', 'start_sample', 'acrossfade', 'afade']) assert.ok(!plain.join().includes(filter), filter);
    assert.deepEqual(asked(t.cutArgs), plain);
    assert.ok(readFileSync(path.join(t.dir, 'out.mp4')).equals(film));
    writeFileSync(path.join(t.dir, 'cuts.json'), JSON.stringify({ a: [{ from: 30, to: 60 }] }));
    const end = (chains: string[]) => chains.map((chain) => chain.split(';').find((c) => c.startsWith('[1:')));
    assert.ok(end(plain).every(Boolean) && end(plain).length === 2);
    assert.deepEqual(end(asked(t.cutArgs)), end(plain));
  } finally { t.done(); }
});

test('a dropped scene is not in the film, needs no take on disk, and comes back when its line goes', () => {
  const t = small({ a: { drop: 'nothing new to see' } }, true);
  try {
    const out = path.join(t.dir, 'out.mp4');
    assert.equal(edit(['--length', ...t.args]).stdout.trim(), '0:04.00');
    for (const ext of ['json', 'mp4', 'wav']) rmSync(path.join(t.dir, `a.${ext}`));
    const r = edit([...t.cutArgs, '--out', out]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /0:01\.00/u);
    const grays = [...ffmpeg(['-i', out, '-vf', 'crop=200:200:800:400,scale=1:1:flags=area,format=gray', '-f', 'rawvideo', '-'])];
    assert.equal(grays.length, 60);
    grays.forEach((g, i) => assert.ok(Math.abs(g - (20 + i)) <= 1, `frame ${i}: gray ${g} is not the end card's`));
  } finally { t.done(); }
});
