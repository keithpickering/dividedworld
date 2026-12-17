/**
 * Acceptance (the play landing plan, Task 2): the store of landings, which plays are withheld on which posts and which
 * landing runs on each. Run under node's own runner: `node --experimental-strip-types --test <this file>`.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createLandings, landingsOf, type LandingPhase, type Landings } from './landings.ts';

const P = 'post-p';
const Q = 'post-q';
const R = 'post-r';

/** A store with a host joined and framed for each post, in the order given (each with no homes, rank 0). */
function ready(...posts: string[]): Landings {
  const l = createLandings();
  for (const p of posts) { l.join(p, { homes: [], rank: 0 }); l.framed(p, true); }
  return l;
}
const withheld = (l: Landings, post: string): string[] => [...l.state(post).withheld].sort();
const run = (l: Landings, post: string) => { const r = l.state(post).run; return r === null ? null : { ...r }; };
const flying = (play: string, index = 0, lead = true) => ({ play, index, lead, phase: 'flying' as LandingPhase });
const local = (l: Landings, play: string, home: string, options?: { again?: true }) => l.arrive({ play, home, beyond: false }, options);
const beyond = (l: Landings, play: string, home: string) => l.arrive({ play, home, beyond: true });

describe('state and subscribe', () => {
  test('a post nothing is known of has the empty state', () => {
    const l = createLandings();
    assert.equal(l.state('nowhere').withheld.size, 0);
    assert.equal(l.state('nowhere').run, null);
  });

  test('a host that has just joined has the empty state and is not framed', () => {
    const l = createLandings();
    l.join(P, { homes: [], rank: 0 });
    local(l, 'a', P);
    assert.deepEqual(withheld(l, P), ['a']);
    assert.equal(l.state(P).run, null);
  });

  test('state is the same object until the post changes, and another one after', () => {
    const l = ready(P);
    const before = l.state(P);
    assert.equal(l.state(P), before);
    local(l, 'a', P);
    const running = l.state(P);
    assert.notEqual(running, before);
    assert.equal(l.state(P), running);
    l.shut(P);
    const covered = l.state(P);
    assert.notEqual(covered, running);
    l.shut(P); // nothing changes
    assert.equal(l.state(P), covered);
  });

  test('another post changing does not give this post a new state object', () => {
    const l = ready(P, Q);
    const before = l.state(P);
    local(l, 'a', Q);
    assert.equal(l.state(P), before);
  });

  test('a listener is called when its post changes, not when another does, and not after it unsubscribes', () => {
    const l = ready(P, Q);
    let mine = 0;
    const off = l.subscribe(P, () => { mine += 1; });
    local(l, 'b', Q);
    l.shut(Q);
    assert.equal(mine, 0);
    local(l, 'a', P);
    assert.ok(mine > 0);
    const seen = mine;
    off();
    l.shut(P);
    l.done(P);
    assert.equal(mine, seen);
  });
});

describe('a play on a post', () => {
  test('with no host joined, arrive does nothing, and a later join does not bring it back', () => {
    const l = createLandings();
    local(l, 'a', P);
    assert.equal(l.state(P).withheld.size, 0);
    l.join(P, { homes: [], rank: 0 });
    l.framed(P, true);
    assert.equal(l.state(P).withheld.size, 0);
    assert.equal(l.state(P).run, null);
  });

  test('framed then arrive: the run starts at once, flying, index 0 and leading, and the play is withheld', () => {
    const l = ready(P);
    local(l, 'a', P);
    assert.deepEqual(run(l, P), flying('a'));
    assert.deepEqual(withheld(l, P), ['a']);
  });

  test('arrive then framed: the play waits, withheld, and runs when the post is framed', () => {
    const l = createLandings();
    l.join(P, { homes: [], rank: 0 });
    local(l, 'a', P);
    assert.deepEqual(withheld(l, P), ['a']);
    assert.equal(l.state(P).run, null);
    l.framed(P, true);
    assert.deepEqual(run(l, P), flying('a'));
    assert.deepEqual(withheld(l, P), ['a']);
  });

  test('framed, then unframed, then arrive: it waits until framed again', () => {
    const l = ready(P);
    l.framed(P, false);
    local(l, 'a', P);
    assert.equal(l.state(P).run, null);
    assert.deepEqual(withheld(l, P), ['a']);
    l.framed(P, true);
    assert.deepEqual(run(l, P), flying('a'));
  });

  test('arrive while held, then released: it starts at the release', () => {
    const l = ready(P);
    l.hold(P, 'k', true);
    local(l, 'a', P);
    assert.equal(l.state(P).run, null);
    assert.deepEqual(withheld(l, P), ['a']);
    l.hold(P, 'k', false);
    assert.deepEqual(run(l, P), flying('a'));
  });

  test('two keys hold a post until both are released, and releasing a key that does not hold does nothing', () => {
    const l = ready(P);
    l.hold(P, 'k1', true);
    l.hold(P, 'k2', true);
    local(l, 'a', P);
    l.hold(P, 'nobody', false);
    assert.equal(l.state(P).run, null);
    l.hold(P, 'k1', false);
    assert.equal(l.state(P).run, null);
    l.hold(P, 'k2', false);
    assert.deepEqual(run(l, P), flying('a'));
  });

  test('two arrivals on one post: the second waits, withheld, and starts only at done', () => {
    const l = ready(P);
    local(l, 'a', P);
    local(l, 'b', P);
    assert.deepEqual(run(l, P), flying('a'));
    assert.deepEqual(withheld(l, P), ['a', 'b']);
    l.done(P);
    assert.deepEqual(run(l, P), flying('b'));
    assert.deepEqual(withheld(l, P), ['b']);
    l.done(P);
    assert.equal(l.state(P).run, null);
    assert.equal(l.state(P).withheld.size, 0);
  });

  test("a second arrival while the first runs stays withheld through the first's shut and open", () => {
    const l = ready(P);
    local(l, 'a', P);
    local(l, 'b', P);
    l.shut(P);
    assert.deepEqual(withheld(l, P), ['b']);
    assert.deepEqual(run(l, P), { play: 'a', index: 0, lead: true, phase: 'covered' });
    l.open(P);
    assert.deepEqual(withheld(l, P), ['b']);
    assert.deepEqual(run(l, P), { play: 'a', index: 0, lead: true, phase: 'opened' });
    l.done(P);
    assert.deepEqual(run(l, P), flying('b'));
  });

  test('waiting plays start one at a time, in the order they arrived', () => {
    const l = createLandings();
    l.join(P, { homes: [], rank: 0 });
    local(l, 'a', P);
    local(l, 'b', P);
    local(l, 'c', P);
    l.framed(P, true);
    assert.deepEqual(run(l, P), flying('a'));
    l.done(P);
    assert.deepEqual(run(l, P), flying('b'));
    l.done(P);
    assert.deepEqual(run(l, P), flying('c'));
    l.done(P);
    assert.equal(l.state(P).run, null);
  });

  test('done does not start the next play while the post is held, or not framed, and the release or the frame does', () => {
    const l = ready(P);
    local(l, 'a', P);
    local(l, 'b', P);
    l.hold(P, 'k', true);
    l.done(P);
    assert.equal(l.state(P).run, null);
    assert.deepEqual(withheld(l, P), ['b']);
    l.hold(P, 'k', false);
    assert.deepEqual(run(l, P), flying('b'));
    local(l, 'c', P);
    l.framed(P, false);
    l.done(P);
    assert.equal(l.state(P).run, null);
    l.framed(P, true);
    assert.deepEqual(run(l, P), flying('c'));
  });

  test('framed false and a hold during a run change nothing of it, and only stop the next start', () => {
    const l = ready(P);
    local(l, 'a', P);
    local(l, 'b', P);
    l.framed(P, false);
    l.hold(P, 'k', true);
    assert.deepEqual(run(l, P), flying('a'));
    assert.deepEqual(withheld(l, P), ['a', 'b']);
    l.shut(P);
    l.done(P);
    assert.equal(l.state(P).run, null);
    l.hold(P, 'k', false);
    assert.equal(l.state(P).run, null); // still not framed
    l.framed(P, true);
    assert.deepEqual(run(l, P), flying('b'));
  });
});

describe('the run', () => {
  test('shut turns a flying run covered and its play leaves withheld', () => {
    const l = ready(P);
    local(l, 'a', P);
    l.shut(P);
    assert.deepEqual(run(l, P), { play: 'a', index: 0, lead: true, phase: 'covered' });
    assert.equal(l.state(P).withheld.size, 0);
  });

  test('shut with no run, or on a covered or opened run, does nothing', () => {
    const l = ready(P);
    l.shut(P);
    assert.equal(l.state(P).run, null);
    local(l, 'a', P);
    l.shut(P);
    l.shut(P);
    assert.equal(run(l, P)?.phase, 'covered');
    l.open(P);
    l.shut(P);
    assert.equal(run(l, P)?.phase, 'opened');
  });

  test('open turns a flying run opened, without a shut, and its play is not withheld', () => {
    const l = ready(P);
    local(l, 'a', P);
    l.open(P);
    assert.deepEqual(run(l, P), { play: 'a', index: 0, lead: true, phase: 'opened' });
    assert.equal(l.state(P).withheld.size, 0);
  });

  test('open turns a covered run opened', () => {
    const l = ready(P);
    local(l, 'a', P);
    l.shut(P);
    l.open(P);
    assert.deepEqual(run(l, P), { play: 'a', index: 0, lead: true, phase: 'opened' });
    assert.equal(l.state(P).withheld.size, 0);
  });

  test('open with no run, or on an opened run, does nothing', () => {
    const l = ready(P);
    l.open(P);
    assert.equal(l.state(P).run, null);
    local(l, 'a', P);
    l.open(P);
    const opened = l.state(P);
    l.open(P);
    assert.equal(l.state(P), opened);
  });

  for (const phase of ['flying', 'covered', 'opened'] as const) {
    test(`done ends a ${phase} run: no run, and its play is not withheld`, () => {
      const l = ready(P);
      local(l, 'a', P);
      if (phase !== 'flying') l.shut(P);
      if (phase === 'opened') l.open(P);
      assert.equal(run(l, P)?.phase, phase);
      l.done(P);
      assert.equal(l.state(P).run, null);
      assert.equal(l.state(P).withheld.size, 0);
    });
  }

  test('done with no run does nothing', () => {
    const l = ready(P);
    const before = l.state(P);
    l.done(P);
    assert.equal(l.state(P), before);
    assert.equal(l.state(P).run, null);
  });
});

describe('once', () => {
  test('a play that arrives again while it waits is one landing', () => {
    const l = createLandings();
    l.join(P, { homes: [], rank: 0 });
    local(l, 'a', P);
    local(l, 'a', P);
    l.framed(P, true);
    assert.deepEqual(run(l, P), flying('a'));
    l.done(P);
    assert.equal(l.state(P).run, null);
    assert.equal(l.state(P).withheld.size, 0);
  });

  test('a play that arrives again while it runs is ignored', () => {
    const l = ready(P);
    local(l, 'a', P);
    local(l, 'a', P);
    l.shut(P);
    local(l, 'a', P);
    l.done(P);
    assert.equal(l.state(P).run, null);
    assert.equal(l.state(P).withheld.size, 0);
  });

  test('a play that arrives again after it is done is ignored', () => {
    const l = ready(P);
    local(l, 'a', P);
    l.done(P);
    local(l, 'a', P);
    assert.equal(l.state(P).run, null);
    assert.equal(l.state(P).withheld.size, 0);
  });

  test('with again, a play whose landing is done arrives as if new', () => {
    const l = ready(P);
    local(l, 'a', P);
    l.done(P);
    local(l, 'a', P, { again: true });
    assert.deepEqual(run(l, P), flying('a'));
    assert.deepEqual(withheld(l, P), ['a']);
  });

  test('with again, a play that is waiting or running is still ignored', () => {
    const l = ready(P);
    local(l, 'a', P);
    local(l, 'b', P);
    local(l, 'a', P, { again: true }); // running
    local(l, 'b', P, { again: true }); // waiting
    l.done(P);
    assert.deepEqual(run(l, P), flying('b'));
    l.done(P);
    assert.equal(l.state(P).run, null);
    assert.equal(l.state(P).withheld.size, 0);
  });
});

describe('a play beyond a post', () => {
  const join = (l: Landings, post: string, rank: number, homes: string[], framed = true) => {
    const off = l.join(post, { homes, rank });
    if (framed) l.framed(post, true);
    return off;
  };

  test('with no host whose homes include it, nothing happens, and a host that joins later is not one', () => {
    const l = createLandings();
    join(l, P, 0, ['other-thread']);
    beyond(l, 'a', 'thread');
    assert.equal(l.state(P).withheld.size, 0);
    assert.equal(l.state(P).run, null);
    join(l, Q, 1, ['thread']);
    assert.equal(l.state(Q).withheld.size, 0);
    assert.equal(l.state(Q).run, null);
  });

  test('a host that does not hold the play\'s home is not touched by it', () => {
    const l = createLandings();
    join(l, P, 0, ['thread']);
    join(l, Q, 1, ['elsewhere']);
    beyond(l, 'a', 'thread');
    assert.deepEqual(run(l, P), flying('a'));
    assert.equal(l.state(Q).withheld.size, 0);
    assert.equal(l.state(Q).run, null);
  });

  test('one ready host: it runs there at index 0, leading', () => {
    const l = createLandings();
    join(l, P, 0, ['thread']);
    beyond(l, 'a', 'thread');
    assert.deepEqual(run(l, P), flying('a'));
    assert.deepEqual(withheld(l, P), ['a']);
  });

  test('a cascade of three ready hosts joined out of rank order runs by ascending rank, the first leading, and an unframed fourth never runs it', () => {
    const l = createLandings();
    join(l, 'r3', 3, ['thread']);
    join(l, 'r1', 1, ['thread']);
    join(l, 'r4', 4, ['thread'], false);
    join(l, 'r2', 2, ['thread']);
    beyond(l, 'a', 'thread');
    assert.deepEqual(run(l, 'r1'), flying('a', 0, true));
    assert.deepEqual(run(l, 'r2'), flying('a', 1, false));
    assert.deepEqual(run(l, 'r3'), flying('a', 2, false));
    for (const p of ['r1', 'r2', 'r3']) assert.deepEqual(withheld(l, p), ['a']);
    // On the unready host it leaves withheld at once, and never runs there.
    assert.equal(l.state('r4').withheld.size, 0);
    assert.equal(l.state('r4').run, null);
    l.framed('r4', true);
    assert.equal(l.state('r4').run, null);
    assert.equal(l.state('r4').withheld.size, 0);
  });

  test('each host of a cascade goes on by itself: shut, open and done on one leave the others', () => {
    const l = createLandings();
    join(l, 'r1', 1, ['thread']);
    join(l, 'r2', 2, ['thread']);
    beyond(l, 'a', 'thread');
    l.shut('r2');
    assert.equal(run(l, 'r1')?.phase, 'flying');
    assert.equal(run(l, 'r2')?.phase, 'covered');
    assert.deepEqual(withheld(l, 'r1'), ['a']);
    assert.equal(l.state('r2').withheld.size, 0);
    l.done('r1');
    assert.equal(l.state('r1').run, null);
    assert.equal(run(l, 'r2')?.phase, 'covered');
  });

  test('with none ready it waits, withheld, on all of them', () => {
    const l = createLandings();
    join(l, P, 0, ['thread'], false);
    join(l, Q, 1, ['thread'], false);
    beyond(l, 'a', 'thread');
    assert.deepEqual(withheld(l, P), ['a']);
    assert.deepEqual(withheld(l, Q), ['a']);
    assert.equal(l.state(P).run, null);
    assert.equal(l.state(Q).run, null);
  });

  test('with none ready, the second-ranked host framed first runs it at index 0, leading, and it leaves the other host for good', () => {
    const l = createLandings();
    join(l, P, 0, ['thread'], false);
    join(l, Q, 1, ['thread'], false);
    beyond(l, 'a', 'thread');
    l.framed(Q, true);
    assert.deepEqual(run(l, Q), flying('a', 0, true));
    assert.deepEqual(withheld(l, Q), ['a']);
    assert.equal(l.state(P).withheld.size, 0);
    l.framed(P, true);
    assert.equal(l.state(P).run, null);
    assert.equal(l.state(P).withheld.size, 0);
  });

  test('with none ready, a held host that is released runs it', () => {
    const l = createLandings();
    join(l, P, 0, ['thread']);
    l.hold(P, 'k', true);
    beyond(l, 'a', 'thread');
    assert.equal(l.state(P).run, null);
    assert.deepEqual(withheld(l, P), ['a']);
    l.hold(P, 'k', false);
    assert.deepEqual(run(l, P), flying('a'));
  });

  test("it takes its turn on a host in arrival order with that host's other waiting plays, and leaves the other hosts when its turn comes", () => {
    const l = createLandings();
    join(l, P, 0, ['thread'], false);
    join(l, Q, 1, ['thread'], false);
    local(l, 'first', P);
    beyond(l, 'a', 'thread');
    l.framed(P, true);
    assert.deepEqual(run(l, P), flying('first'));
    assert.deepEqual(withheld(l, P), ['a', 'first']);
    assert.deepEqual(withheld(l, Q), ['a']); // its turn has not come anywhere yet
    l.done(P);
    assert.deepEqual(run(l, P), flying('a', 0, true));
    assert.equal(l.state(Q).withheld.size, 0);
    l.framed(Q, true);
    assert.equal(l.state(Q).run, null);
  });

  test('its turn comes first on a host that is ready, though another host has it waiting behind a run', () => {
    const l = createLandings();
    join(l, P, 0, ['thread'], false);
    join(l, Q, 1, ['thread'], false);
    local(l, 'first', P);
    beyond(l, 'a', 'thread');
    l.framed(P, true);
    assert.deepEqual(run(l, P), flying('first'));
    l.framed(Q, true);
    assert.deepEqual(run(l, Q), flying('a', 0, true));
    assert.deepEqual(withheld(l, P), ['first']);
    l.done(P);
    assert.equal(l.state(P).run, null);
  });

  test('a host that joins after the arrival is not one of its hosts', () => {
    const l = createLandings();
    join(l, P, 0, ['thread'], false);
    beyond(l, 'a', 'thread');
    join(l, Q, 1, ['thread']);
    assert.equal(l.state(Q).run, null);
    assert.equal(l.state(Q).withheld.size, 0);
    l.framed(P, true);
    assert.deepEqual(run(l, P), flying('a'));
  });

  test('a beyond play that arrives again is one landing', () => {
    const l = createLandings();
    join(l, P, 0, ['thread']);
    beyond(l, 'a', 'thread');
    beyond(l, 'a', 'thread');
    l.done(P);
    assert.equal(l.state(P).run, null);
    assert.equal(l.state(P).withheld.size, 0);
  });
});

describe('leaving', () => {
  test('the way out of a host gives the empty state, drops the run, and a later join starts with nothing', () => {
    const l = ready(P);
    local(l, 'a', P);
    local(l, 'b', P);
    const leave = l.join(R, { homes: [], rank: 0 });
    leave();
    l.framed(R, true);
    assert.equal(l.state(R).run, null);
    const off = l.join(Q, { homes: [], rank: 0 });
    l.framed(Q, true);
    local(l, 'c', Q);
    off();
    assert.equal(l.state(Q).run, null);
    assert.equal(l.state(Q).withheld.size, 0);
    l.join(Q, { homes: [], rank: 0 });
    l.framed(Q, true);
    assert.equal(l.state(Q).run, null);
    assert.equal(l.state(Q).withheld.size, 0);
  });

  test('leaving mid-run drops the run and the waiting plays', () => {
    const l = createLandings();
    const leave = l.join(P, { homes: [], rank: 0 });
    l.framed(P, true);
    local(l, 'a', P);
    local(l, 'b', P);
    l.shut(P);
    leave();
    assert.equal(l.state(P).run, null);
    assert.equal(l.state(P).withheld.size, 0);
    l.join(P, { homes: [], rank: 0 });
    l.framed(P, true);
    assert.equal(l.state(P).run, null);
    assert.equal(l.state(P).withheld.size, 0);
    l.done(P);
    assert.equal(l.state(P).run, null);
  });

  test('a beyond play that was waiting on the host that left goes on waiting on its other hosts', () => {
    const l = createLandings();
    const leaveP = l.join(P, { homes: ['thread'], rank: 0 });
    l.join(Q, { homes: ['thread'], rank: 1 });
    beyond(l, 'a', 'thread');
    leaveP();
    assert.equal(l.state(P).withheld.size, 0);
    assert.deepEqual(withheld(l, Q), ['a']);
    l.framed(Q, true);
    assert.deepEqual(run(l, Q), flying('a', 0, true));
  });
});

describe('landingsOf', () => {
  test('is the same Landings for the same store, and another for another store', () => {
    const one = {} as Parameters<typeof landingsOf>[0];
    const two = {} as Parameters<typeof landingsOf>[0];
    const a = landingsOf(one);
    assert.equal(landingsOf(one), a);
    assert.notEqual(landingsOf(two), a);
  });

  test('calls nothing on the store it is given', () => {
    const touched: string[] = [];
    const store = new Proxy({}, { get: (_t, k) => { touched.push(String(k)); return undefined; }, has: (_t, k) => { touched.push(String(k)); return false; } }) as Parameters<typeof landingsOf>[0];
    const l = landingsOf(store);
    l.join(P, { homes: [], rank: 0 });
    l.framed(P, true);
    local(l, 'a', P);
    assert.deepEqual(touched, []);
  });
});
