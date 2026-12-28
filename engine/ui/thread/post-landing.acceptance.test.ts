import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { LANDING_EXPECT_MS, NO_LANDING, createLandingExpectations, land, postLandings, type LandingPlay, type LandingState } from './post-landing.ts';

const at = (stampAt: number | null): LandingState => ({ stampAt });

describe('land, with a lead of 224 ms', () => {
  const ROWS: readonly { stampAt: number | null; now: number; motion: boolean; play: LandingPlay; showAt: number; next: number }[] = [
    { stampAt: null, now: 1000, motion: true, play: 'full', showAt: 1224, next: 1224 },
    { stampAt: 1224, now: 1100, motion: true, play: null, showAt: 1224, next: 1224 },
    { stampAt: 1224, now: 1224, motion: true, play: 'full', showAt: 1448, next: 1448 },
    { stampAt: 1224, now: 1300, motion: true, play: 'full', showAt: 1524, next: 1524 },
    { stampAt: null, now: 1000, motion: false, play: 'still', showAt: 1000, next: 1000 },
    { stampAt: 1000, now: 1100, motion: false, play: null, showAt: 1100, next: 1000 },
    { stampAt: 1000, now: 1224, motion: false, play: 'still', showAt: 1224, next: 1224 },
    { stampAt: 1224, now: 1100, motion: false, play: null, showAt: 1224, next: 1224 },
    { stampAt: 1000, now: 1100, motion: true, play: 'full', showAt: 1324, next: 1324 },
  ];
  for (const r of ROWS) {
    test(`from ${r.stampAt === null ? 'none' : `a stamp at ${r.stampAt}`}, a post landing at ${r.now}${r.motion ? '' : ' under reduced motion'} plays ${r.play === null ? 'nothing' : r.play}, shows at ${r.showAt} and leaves ${r.next}`, () => {
      const got = land(at(r.stampAt), r.now, 224, r.motion);
      assert.deepEqual(got, { play: r.play, showAt: r.showAt, state: { stampAt: r.next } });
    });
  }

  test('[holds] it never changes the state it is given', () => {
    const given = Object.freeze({ stampAt: 1224 });
    const before = { ...given };
    land(given, 1300, 224, true);
    land(given, 1100, 224, false);
    assert.deepEqual(given, before);
    assert.deepEqual(NO_LANDING, { stampAt: null });
    land(NO_LANDING, 1000, 224, true);
    assert.deepEqual(NO_LANDING, { stampAt: null });
  });
});

describe('land, with no lead', () => {
  test('a post landing at 5 under motion plays full, shows at 5 and stamps at 5', () => {
    assert.deepEqual(land(NO_LANDING, 5, 0, true), { play: 'full', showAt: 5, state: { stampAt: 5 } });
  });

  test('landing again at 5 from that state plays full again', () => {
    const first = land(NO_LANDING, 5, 0, true);
    assert.deepEqual(land(first.state, 5, 0, true), { play: 'full', showAt: 5, state: { stampAt: 5 } });
  });
});

describe('the landing expectations', () => {
  test('[holds] the window is 15,000 ms', () => {
    assert.equal(LANDING_EXPECT_MS, 15000);
  });

  test('a thread expected at 0 is taken at 1000', () => {
    const e = createLandingExpectations();
    e.expect('t1', 0);
    assert.equal(e.take('t1', 1000), true);
  });

  test('it is taken once, then forgotten', () => {
    const e = createLandingExpectations();
    e.expect('t1', 0);
    assert.deepEqual([e.take('t1', 1000), e.take('t1', 1001)], [true, false]);
  });

  test('it is taken at 14,999 ms after it was expected, and not at 15,000', () => {
    const a = createLandingExpectations();
    a.expect('t1', 0);
    assert.equal(a.take('t1', 14999), true);
    const b = createLandingExpectations();
    b.expect('t1', 0);
    assert.equal(b.take('t1', 15000), false);
  });

  test('[holds] a thread never expected is not taken', () => {
    assert.equal(createLandingExpectations().take('t2', 0), false);
  });

  test('another thread\'s take does not use up an expectation', () => {
    const e = createLandingExpectations();
    e.expect('t1', 0);
    assert.deepEqual([e.take('t2', 10), e.take('t1', 20)], [false, true]);
  });

  test('expecting again renews the window', () => {
    const e = createLandingExpectations();
    e.expect('t1', 0);
    e.expect('t1', 10000);
    assert.equal(e.take('t1', 20000), true);
  });

  test('two sets do not share expectations', () => {
    const a = createLandingExpectations();
    const b = createLandingExpectations();
    a.expect('t1', 0);
    assert.equal(b.take('t1', 10), false);
    assert.equal(a.take('t1', 10), true);
  });

  test('the document\'s set is one set that expects and takes', () => {
    postLandings.expect('t-doc', 0);
    assert.equal(postLandings.take('t-doc', 5), true);
    assert.equal(postLandings.take('t-doc', 6), false);
  });
});
