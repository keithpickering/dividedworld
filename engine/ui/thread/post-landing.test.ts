import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { LANDING_EXPECT_MS, NO_LANDING, createLandingExpectations, land, type LandingState } from './post-landing.ts';

interface Row { readonly now: number; readonly play: 'full' | 'still' | null; readonly showAt: number; readonly state: LandingState }

/** Folds `land` over posts landing every `gapMs`, from time 0, each given the state the one before left. */
function burst(motion: boolean, leadMs: number, gapMs: number, count: number): Row[] {
  const rows: Row[] = [];
  let state: LandingState = NO_LANDING;
  for (let i = 0; i < count; i++) {
    const now = i * gapMs;
    const got = land(state, now, leadMs, motion);
    rows.push({ now, ...got });
    state = got.state;
  }
  return rows;
}

/** The gaps between consecutive times. */
function gaps(times: readonly number[]): number[] {
  return times.slice(1).map((t, i) => t - times[i]!);
}

describe('a burst of posts landing every 50 ms, for four seconds, with a lead of 224 ms', () => {
  test('under motion, the stamps that play are never closer than the lead', () => {
    const rows = burst(true, 224, 50, 80);
    const stamps = rows.filter((r) => r.play === 'full').map((r) => r.showAt);
    assert.ok(stamps.length >= 2, `expected several full sounds, got ${stamps.length}`);
    assert.deepEqual(gaps(stamps).filter((g) => g < 224), [], 'two stamps that play fell closer than the lead');
  });

  test('under motion, every post shows at a stamp that plays, at or after it lands', () => {
    const rows = burst(true, 224, 50, 80);
    const stamps = new Set(rows.filter((r) => r.play === 'full').map((r) => r.showAt));
    assert.deepEqual(rows.filter((r) => !stamps.has(r.showAt) || r.showAt < r.now).map((r) => r.now), [], 'a post shows at no stamp that plays, or before it landed');
  });

  test('under motion, no post waits longer than the lead, and none shows before it lands', () => {
    const rows = burst(true, 224, 50, 80);
    assert.deepEqual(
      rows.filter((r) => r.showAt < r.now || r.showAt - r.now > 224).map((r) => r.now),
      [],
      'a post waited longer than the lead, or shows before it landed',
    );
  });

  test('under reduced motion, the sounds are never closer than the lead', () => {
    const rows = burst(false, 224, 50, 80);
    const sounds = rows.filter((r) => r.play !== null).map((r) => r.now);
    assert.ok(sounds.length >= 2, `expected several sounds, got ${sounds.length}`);
    assert.deepEqual(gaps(sounds).filter((g) => g < 224), [], 'two sounds fell closer than the lead');
  });

  test('under reduced motion, every post shows at once', () => {
    const rows = burst(false, 224, 50, 80);
    assert.deepEqual(rows.filter((r) => r.showAt !== r.now).map((r) => r.now), [], 'a post waited for a stamp under reduced motion');
  });
});

describe('the edges of the reduced-motion window and the motion join', () => {
  test('reduced motion one millisecond before the window ends shows at once with no sound, and keeps its stamp', () => {
    assert.deepEqual(land({ stampAt: 1000 }, 1223, 224, false), { play: null, showAt: 1223, state: { stampAt: 1000 } });
  });

  test('under reduced motion the first post sounds even when the clock has run for less than the lead', () => {
    assert.deepEqual(land(NO_LANDING, 100, 224, false), { play: 'still', showAt: 100, state: { stampAt: 100 } });
  });

  test('with motion one millisecond before a stamp ahead, the post joins it', () => {
    assert.deepEqual(land({ stampAt: 1224 }, 1223, 224, true), { play: null, showAt: 1224, state: { stampAt: 1224 } });
  });
});

describe('the landing expectations, asked too late', () => {
  test('an expectation taken at 15,000 ms is forgotten, so a take at 1,000 ms is false too', () => {
    const e = createLandingExpectations();
    e.expect('t1', 0);
    assert.equal(e.take('t1', LANDING_EXPECT_MS), false);
    assert.equal(e.take('t1', 1000), false);
  });
});

describe('a lead of 0 under reduced motion', () => {
  test('landing twice at the same instant plays still both times', () => {
    const first = land(NO_LANDING, 5, 0, false);
    const second = land(first.state, 5, 0, false);
    assert.deepEqual([first.play, second.play], ['still', 'still']);
    assert.deepEqual([first.showAt, second.showAt], [5, 5]);
  });
});
