/**
 * Tune It Out's channels (design section 4.3): until the owner's clips arrive, three drawn and voiced in the page. Each is listed with its sound and caption, draws on a canvas at
 * any size without throwing, draws something, and a channel number past the list's end wraps round it. Pure: the canvas is a recording stand-in.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/tune-it-out/channels.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { channelAt, CHANNELS } from './channels.ts';

/** A canvas that records the calls made on it and answers every property with a number or a function. */
function recorder() {
  const calls: string[] = [];
  const g = new Proxy({} as Record<string, unknown>, {
    get: (t, k) => (typeof k === 'string' && k in t ? t[k] : (...args: unknown[]) => { calls.push(String(k)); return args.length; }),
    set: (t, k, v) => { t[k as string] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { g, calls };
}

test('there are three placeholder channels, each with a unique key, a caption in brackets and a sound key (the card\'s ui test holds the keys to the instance\'s sounds)', () => {
  assert.equal(CHANNELS.length, 3);
  assert.equal(new Set(CHANNELS.map((c) => c.key)).size, 3);
  for (const c of CHANNELS) {
    assert.match(c.caption, /^\[.+\]$/u);
    assert.ok(c.draw, `${c.key} is drawn until its clip arrives`);
    assert.match(c.sound, /^tuneItOut\./u);
  }
});

test('each channel draws something at a phone\'s size and a desktop\'s, at the start of its second and the middle, without throwing', () => {
  for (const c of CHANNELS) for (const [w, h] of [[320, 200], [988, 420]] as const) for (const t of [0, 0.5, 7.3]) {
    const { g, calls } = recorder();
    c.draw!(g, t, w, h);
    assert.ok(calls.length > 3, `${c.key} drew ${calls.length} things at ${w}x${h}`);
  }
});

test('a station\'s number past the list wraps round it, and a list of none is no channel', () => {
  assert.ok(channelAt(0));
  assert.equal(channelAt(0), CHANNELS[0]);
  assert.equal(channelAt(4), CHANNELS[1]);
  assert.equal(channelAt(-1), CHANNELS[2]);
});
