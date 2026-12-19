/**
 * Acceptance tests for a loop that starts from a point (Task 1): `createMixer(deps).loop(slot)` with a slot's `loopFrom` loops
 * the part of the buffer from there to its end, and every other call leaves the source's loop points alone.
 * Boundary: engine/ui/audio/mixer.ts, engine/ui/audio/types.ts.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createMixer } from './mixer.ts';
import type { SoundSlot } from './types.ts';

class Param {
  value = 1;
  cancelScheduledValues() {}
  setValueAtTime(v: number) { this.value = v; }
  linearRampToValueAtTime() {}
  setTargetAtTime() {}
}
class Gain {
  gain = new Param();
  connect() {}
  disconnect() {}
}
/** A source whose `loopStart` and `loopEnd` record each assignment, so "never assigned" can be seen. */
class Source {
  buffer: unknown = null;
  loop = false;
  onended: (() => void) | null = null;
  playbackRate = new Param();
  assigned: Array<['loopStart' | 'loopEnd', number]> = [];
  set loopStart(v: number) { this.assigned.push(['loopStart', v]); }
  set loopEnd(v: number) { this.assigned.push(['loopEnd', v]); }
  connect() {}
  disconnect() {}
  start() {}
  stop() {}
}
class Context {
  currentTime = 10;
  destination = {};
  sources: Source[] = [];
  async resume() {}
  async suspend() {}
  createGain() { return new Gain(); }
  createBufferSource() { const s = new Source(); this.sources.push(s); return s; }
  async decodeAudioData() { return { duration: 5 }; }
}

async function made(extra: Partial<SoundSlot>, how: 'loop' | 'play'): Promise<Source> {
  const ctx = new Context();
  const mixer = createMixer({ makeContext: () => ctx, fetchBytes: async () => new ArrayBuffer(8), now: () => 0 } as never);
  mixer.setBus('game', { on: true, volume: 100 });
  await mixer.unlock();
  const slot: SoundSlot = { key: 'music', src: '/music.mp3', bus: 'game', caption: 'Music', captionKind: 'incidental', loop: true, ...extra };
  if (how === 'loop') assert.notEqual(await mixer.loop(slot), null);
  else assert.notEqual(await mixer.play(slot), null);
  assert.equal(ctx.sources.length, 1);
  return ctx.sources[0]!;
}

describe('a loop from a point', () => {
  it('loopFrom 2 on a 5 s buffer loops from 2 to 5', async () => {
    const s = await made({ loopFrom: 2 }, 'loop');
    assert.equal(s.loop, true);
    assert.deepEqual(s.assigned.filter(([k]) => k === 'loopStart').map(([, v]) => v), [2]);
    assert.deepEqual(s.assigned.filter(([k]) => k === 'loopEnd').map(([, v]) => v), [5]);
  });

  it('loopFrom 4.999 loops from 4.999 to 5', async () => {
    const s = await made({ loopFrom: 4.999 }, 'loop');
    assert.equal(s.loop, true);
    assert.deepEqual(s.assigned.filter(([k]) => k === 'loopStart').map(([, v]) => v), [4.999]);
    assert.deepEqual(s.assigned.filter(([k]) => k === 'loopEnd').map(([, v]) => v), [5]);
  });

  it('[holds] no loopFrom loops the whole buffer and never assigns loopStart or loopEnd', async () => {
    const s = await made({}, 'loop');
    assert.equal(s.loop, true);
    assert.deepEqual(s.assigned, []);
  });

  for (const from of [0, 5, 7, -1, NaN]) {
    it(`[holds] loopFrom ${from} loops the whole buffer and never assigns loopStart or loopEnd`, async () => {
      const s = await made({ loopFrom: from }, 'loop');
      assert.equal(s.loop, true);
      assert.deepEqual(s.assigned, []);
    });
  }

  it('[holds] play with loopFrom 2 does not loop and never assigns loopStart or loopEnd', async () => {
    const s = await made({ loopFrom: 2 }, 'play');
    assert.equal(s.loop, false);
    assert.deepEqual(s.assigned, []);
  });
});
