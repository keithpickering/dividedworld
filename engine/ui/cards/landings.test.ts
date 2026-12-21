/** The builder's tests for the store of landings (the acceptance pack holds the rest). */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createLandings } from './landings.ts';

const host = (rank = 0, homes: string[] = []) => ({ homes, rank });

describe('landings, the builder\'s own tests', () => {
  test('a run starts when the host is framed', () => {
    const l = createLandings();
    l.join('p', host());
    l.arrive({ play: 'a', home: 'p', beyond: false });
    assert.equal(l.state('p').run, null);
    l.framed('p', true);
    assert.deepEqual({ ...l.state('p').run }, { play: 'a', index: 0, lead: true, phase: 'flying' });
  });

  test('shut then done: covered, released from withheld, then gone', () => {
    const l = createLandings();
    l.join('p', host());
    l.framed('p', true);
    l.arrive({ play: 'a', home: 'p', beyond: false });
    assert.ok(l.state('p').withheld.has('a'));
    l.shut('p');
    assert.equal(l.state('p').run?.phase, 'covered');
    assert.ok(!l.state('p').withheld.has('a'));
    l.done('p');
    assert.equal(l.state('p').run, null);
  });

  test('the cascade runs by ascending rank among ready hosts, index counting up and only the first leading', () => {
    const l = createLandings();
    for (const [p, rank] of [['c', 3], ['a', 1], ['b', 2]] as const) { l.join(p, host(rank, ['t'])); l.framed(p, true); }
    l.arrive({ play: 'x', home: 't', beyond: true });
    assert.deepEqual(['a', 'b', 'c'].map((p) => [l.state(p).run?.index, l.state(p).run?.lead]), [[0, true], [1, false], [2, false]]);
  });

  test('leaving mid-run drops the state, and the way out is safe after a re-join', () => {
    const l = createLandings();
    const leave = l.join('p', host());
    l.framed('p', true);
    l.arrive({ play: 'a', home: 'p', beyond: false });
    let calls = 0;
    l.subscribe('p', () => { calls += 1; });
    leave();
    assert.equal(l.state('p').run, null);
    assert.equal(l.state('p').withheld.size, 0);
    assert.ok(calls > 0);
  });

  test('a post is told when its run is replaced by the next play, though both are flying, and not when nothing about it changed', () => {
    const l = createLandings();
    l.join('p', host());
    l.framed('p', true);
    l.arrive({ play: 'a', home: 'p', beyond: false });
    l.arrive({ play: 'b', home: 'p', beyond: false });
    let calls = 0;
    l.subscribe('p', () => { calls += 1; });
    const before = l.state('p');
    /* The host leaving the frame changes nothing the post draws: no call, and the same state. */
    l.framed('p', false);
    assert.equal(calls, 0);
    assert.equal(l.state('p'), before);
    l.framed('p', true);
    assert.equal(calls, 0);
    /* The run ends while it is still flying, and the next play, flying from its start, takes its place. */
    l.done('p');
    assert.equal(calls, 1);
    assert.notEqual(l.state('p'), before);
    assert.equal(l.state('p').run?.play, 'b');
  });
});

/* The caster's own play (issue #1833): it starts on the post they pressed Play on though that post is not framed; a hold or a run still stops it, and any other play still waits. */
describe('landings, the caster\'s own play', () => {
  test('an own play starts at once on a host that is not framed', () => {
    const l = createLandings();
    l.join('p', host());
    l.arrive({ play: 'a', home: 'p', beyond: false, own: 'p' });
    assert.deepEqual({ ...l.state('p').run }, { play: 'a', index: 0, lead: true, phase: 'flying' });
  });

  test('a play that is not the caster\'s still waits on a host that is not framed', () => {
    const l = createLandings();
    l.join('p', host());
    l.arrive({ play: 'a', home: 'p', beyond: false });
    assert.equal(l.state('p').run, null);
    assert.ok(l.state('p').withheld.has('a'));
  });

  test('an own play still waits while a key holds the post, and starts when it lets go, framed or not', () => {
    const l = createLandings();
    l.join('p', host());
    l.hold('p', 'k', true);
    l.arrive({ play: 'a', home: 'p', beyond: false, own: 'p' });
    assert.equal(l.state('p').run, null);
    l.hold('p', 'k', false);
    assert.equal(l.state('p').run?.play, 'a');
  });

  test('an own play waits for a run in progress, and runs after it', () => {
    const l = createLandings();
    l.join('p', host());
    l.framed('p', true);
    l.arrive({ play: 'x', home: 'p', beyond: false });
    l.framed('p', false);
    l.arrive({ play: 'a', home: 'p', beyond: false, own: 'p' });
    assert.equal(l.state('p').run?.play, 'x');
    l.done('p');
    assert.equal(l.state('p').run?.play, 'a');
  });

  test('an own play jumps a play that is not the caster\'s that waits on an unframed host', () => {
    const l = createLandings();
    l.join('p', host());
    l.arrive({ play: 'x', home: 'p', beyond: false });
    l.arrive({ play: 'a', home: 'p', beyond: false, own: 'p' });
    assert.equal(l.state('p').run?.play, 'a');
    assert.ok(l.state('p').withheld.has('x'));
  });

  test('the channel\'s copy that came first is the caster\'s once the caster\'s own is told, and lands at once', () => {
    const l = createLandings();
    l.join('p', host());
    l.arrive({ play: 'a', home: 'p', beyond: false });
    assert.equal(l.state('p').run, null);
    l.arrive({ play: 'a', home: 'p', beyond: false, own: 'p' });
    assert.equal(l.state('p').run?.play, 'a');
  });

  test('the caster\'s copy that came first is not thrown twice when the channel\'s copy follows', () => {
    const l = createLandings();
    l.join('p', host());
    l.arrive({ play: 'a', home: 'p', beyond: false, own: 'p' });
    l.shut('p'); l.open('p'); l.done('p');
    l.arrive({ play: 'a', home: 'p', beyond: false });
    assert.equal(l.state('p').run, null);
    assert.equal(l.state('p').withheld.size, 0);
  });

  test('a play beyond a post starts at once on the post the caster pressed, and waits on the others that are not framed', () => {
    const l = createLandings();
    l.join('p', host(1, ['t']));
    l.join('q', host(2, ['t']));
    l.arrive({ play: 'a', home: 't', beyond: true, own: 'p' });
    assert.equal(l.state('p').run?.play, 'a');
    assert.equal(l.state('q').run, null);
    l.framed('q', true);
    assert.equal(l.state('q').run, null, 'its turn has come on p, so q is not thrown at too');
  });

  test('a play already told to be the caster\'s is not moved by a later press: it waits where it waits', () => {
    const l = createLandings();
    l.join('p', host(0, ['t']));
    l.arrive({ play: 'a', home: 't', beyond: true, own: 'q' });
    assert.equal(l.state('p').run, null);
    l.arrive({ play: 'a', home: 't', beyond: true, own: 'p' });
    assert.equal(l.state('p').run, null, 'the first answer stands');
    assert.ok(l.state('p').withheld.has('a'));
  });

  test('a caster\'s play that ended is no longer the caster\'s: the same id arriving again waits for the post to be framed', () => {
    const l = createLandings();
    l.join('p', host());
    l.arrive({ play: 'a', home: 'p', beyond: false, own: 'p' });
    assert.equal(l.state('p').run?.play, 'a');
    l.done('p');
    l.arrive({ play: 'a', home: 'p', beyond: false }, { again: true });
    assert.equal(l.state('p').run, null);
    assert.ok(l.state('p').withheld.has('a'));
  });

  test('a beyond play the caster pressed on a post that already withholds another starts on that post at once, and nowhere else', () => {
    const l = createLandings();
    l.join('p', host(0, ['t']));
    l.join('q', host(1, ['t']));
    l.arrive({ play: 'x', home: 't', beyond: true });
    l.arrive({ play: 'y', home: 't', beyond: true, own: 'p' });
    assert.equal(l.state('p').run?.play, 'y');
    assert.equal(l.state('q').run, null);
    assert.ok(!l.state('q').withheld.has('y'), 'its turn has come on p, so q no longer waits for it');
  });
});

/* A veil's play changes the byline of the post it lands on, so the ids its host is reached by change while its own landing runs (issue #2225). */
describe('a host that rejoins its post with new homes', () => {
  const run = (l: ReturnType<typeof createLandings>, post: string) => ({ ...l.state(post).run });

  test('keeps the landing that is running, the plays waiting behind it and the state object, and tells nobody', () => {
    const l = createLandings();
    l.join('p', host(1, ['author', 't']));
    l.framed('p', true);
    l.arrive({ play: 'veil', home: 'p', beyond: false });
    l.arrive({ play: 'b', home: 'p', beyond: false });
    l.arrive({ play: 'c', home: 't', beyond: true });
    l.shut('p');
    const before = l.state('p');
    let calls = 0;
    l.subscribe('p', () => { calls += 1; });
    l.rejoin('p', host(1, ['stand-in', 't']));
    assert.equal(l.state('p'), before);
    assert.equal(calls, 0);
    assert.deepEqual(run(l, 'p'), { play: 'veil', index: 0, lead: true, phase: 'covered' });
    l.done('p');
    assert.equal(l.state('p').run?.play, 'b');
    l.done('p');
    assert.equal(l.state('p').run?.play, 'c');
  });

  test('keeps whether it is framed and the keys that hold it', () => {
    const l = createLandings();
    l.join('p', host(1, ['author']));
    l.framed('p', true);
    l.hold('p', 'k', true);
    l.rejoin('p', host(1, ['stand-in']));
    l.arrive({ play: 'a', home: 'p', beyond: false });
    assert.equal(l.state('p').run, null);
    l.hold('p', 'k', false);
    assert.equal(l.state('p').run?.play, 'a');
  });

  test('is reached by its new homes and no longer by the old, at its new rank', () => {
    const l = createLandings();
    l.join('p', host(1, ['author', 't']));
    l.join('q', host(2, ['t']));
    l.framed('p', true);
    l.framed('q', true);
    l.rejoin('p', host(3, ['stand-in', 't']));
    l.arrive({ play: 'old', home: 'author', beyond: true });
    assert.equal(l.state('p').run, null);
    assert.equal(l.state('p').withheld.size, 0);
    l.arrive({ play: 'both', home: 't', beyond: true });
    assert.deepEqual([l.state('q').run?.index, l.state('p').run?.index], [0, 1]);
    l.done('p');
    l.arrive({ play: 'new', home: 'stand-in', beyond: true });
    assert.equal(l.state('p').run?.play, 'new');
  });

  test('lets go of a waiting play whose home it no longer has, which goes on waiting on its other hosts, and tells its listeners', () => {
    const l = createLandings();
    l.join('p', host(1, ['author', 't']));
    l.join('q', host(2, ['author']));
    l.arrive({ play: 'on-author', home: 'author', beyond: true });
    l.arrive({ play: 'on-thread', home: 't', beyond: true });
    l.arrive({ play: 'on-post', home: 'p', beyond: false });
    let calls = 0;
    l.subscribe('p', () => { calls += 1; });
    l.rejoin('p', host(1, ['stand-in', 't']));
    assert.deepEqual([...l.state('p').withheld], ['on-thread', 'on-post']);
    assert.equal(calls, 1);
    l.framed('p', true);
    assert.equal(l.state('p').run?.play, 'on-thread');
    assert.deepEqual([...l.state('q').withheld], ['on-author']);
    l.framed('q', true);
    assert.equal(l.state('q').run?.play, 'on-author');
  });

  test('a waiting play it keeps still lands on one host alone: when its turn comes on another, it goes from this one', () => {
    const l = createLandings();
    l.join('p', host(1, ['author', 't']));
    l.join('q', host(2, ['t']));
    l.arrive({ play: 'a', home: 't', beyond: true });
    l.rejoin('p', host(1, ['stand-in', 't']));
    l.framed('q', true);
    assert.equal(l.state('q').run?.play, 'a');
    assert.equal(l.state('p').withheld.size, 0);
  });

  test('a play it let go of, waiting nowhere else, is over: it can be thrown again where it is asked for', () => {
    const l = createLandings();
    l.join('p', host(1, ['author']));
    l.arrive({ play: 'a', home: 'author', beyond: true });
    l.rejoin('p', host(1, ['stand-in']));
    l.join('q', host(2, ['author']));
    l.framed('q', true);
    l.arrive({ play: 'a', home: 'author', beyond: true });
    assert.equal(l.state('q').run, null);
    l.arrive({ play: 'a', home: 'author', beyond: true }, { again: true });
    assert.equal(l.state('q').run?.play, 'a');
  });

  test('a landing already running runs on, though its play was on a home the host no longer has', () => {
    const l = createLandings();
    l.join('p', host(1, ['author']));
    l.framed('p', true);
    l.arrive({ play: 'a', home: 'author', beyond: true });
    l.rejoin('p', host(1, ['stand-in']));
    assert.equal(l.state('p').run?.play, 'a');
  });

  test('still leaves for good by the way out its join gave, and a post with no host has nothing to rejoin', () => {
    const l = createLandings();
    const leave = l.join('p', host(1, ['author']));
    l.framed('p', true);
    l.arrive({ play: 'a', home: 'p', beyond: false });
    l.rejoin('p', host(1, ['stand-in']));
    leave();
    assert.equal(l.state('p').run, null);
    l.rejoin('p', host(1, ['author']));
    l.arrive({ play: 'b', home: 'p', beyond: false });
    assert.equal(l.state('p').withheld.size, 0);
    l.join('p', host(1, ['author']));
    l.framed('p', true);
    l.arrive({ play: 'a', home: 'p', beyond: false });
    assert.equal(l.state('p').run, null);
  });
});
