/**
 * The presses that got no answer, kept on this device (engine/ui/data/unanswered.ts): docs/plans/2026-12-24-one-press-plan.md, Task 4.
 * The backend is the fake; a second api object on the same localStorage stands for another tab or a later page life.
 */
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testInstance } from '../../rules/test-instance.ts';
import { clearDrafts } from '../composer/draft.ts';
import { renderInWorld } from '../test-world.tsx';
import { LOST_ANSWER, type Answer, type KayfaApi, type Unanswered } from './api.ts';
import { createFake, type Fake } from './fake.ts';
import { presses, pressesOnlyHere, useAsking, useUnanswered, type Kept, type Outcome } from './unanswered.ts';

function world() {
  const fake = createFake({ instance: testInstance });
  const me = fake.seed.account('me');
  const mine = fake.seed.character(me, 'Pipewrench', testInstance.classes[0]!.key);
  const { thread } = fake.seed.thread('general', mine, 'a thread', 'the first post');
  fake.signInAs(me);
  return { fake, me, mine, thread };
}
type World = ReturnType<typeof world>;

/** The same backend as another object: its own store, as another tab or a later page life has. */
const another = (fake: Fake): Fake => ({ ...fake });
const what = (said = 'hello', about = 't') => ({ kind: 'reply', about, said, note: { words: said } });
const send = (w: World, api: KayfaApi = w.fake, body = 'hello') => () => api.post(w.thread, w.mine, body, null);
/** A press whose answer is lost, kept by `api`'s store. */
async function lose(w: World, went: boolean, body = 'hello', api: Fake = w.fake, about = 't') {
  w.fake.seed.loseNextAnswer(went);
  const made = await presses(api).make(w.me, what(body, about), send(w, api, body));
  return made.kept!;
}
const listed = (api: KayfaApi, account: string, about?: string) => presses(api).unanswered(account, 'reply', about).map((k) => k.said);
const stored = () => Object.keys(localStorage).filter((k) => k.includes(':press:'));
const posts = async (w: World) => (await w.fake.thread(w.thread))!.lastSeq;
/** Counts settles and sends. */
function spy(api: Fake) {
  return { settle: vi.spyOn(api, 'settle'), post: vi.spyOn(api, 'post') };
}
const heard = () => { const got: Outcome[] = []; return { got, hear: (o: Outcome) => { got.push(o); } }; };
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const lost: Answer<never> = { ok: false, error: LOST_ANSWER, uncertain: true };
const hold = () => { let free!: (a: Answer<never>) => void; const p = new Promise<Answer<never>>((r) => { free = r; }); return { p, free }; };
/** A send that hands over a press and never answers, as a page closed mid-press leaves it. */
function midPress(w: World, api: Fake = w.fake, body = 'hello') {
  const held = hold();
  const made = presses(api).make(w.me, what(body), () => { void api.post(w.thread, w.mine, body, null); return held.p; });
  return { ...held, made };
}

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('one store for each api', () => {
  it('is the same object for the same api and another for another', () => {
    const w = world();
    expect(presses(w.fake)).toBe(presses(w.fake));
    expect(presses(another(w.fake))).not.toBe(presses(w.fake));
  });
});

describe('whether an account has any press held', () => {
  it('has none, then one still being sent, then one with no answer, and none once the account left the device', async () => {
    const w = world();
    const store = presses(w.fake);
    expect(store.any(w.me)).toBe(false);
    const m = midPress(w);
    expect(store.any(w.me)).toBe(true);
    m.free(lost);
    await m.made;
    expect(store.any(w.me)).toBe(true);
    expect(store.any('somebody-else')).toBe(false);
    store.forget(w.me);
    expect(store.any(w.me)).toBe(false);
  });

  it('asks nothing of the server, settles nothing and drops nothing, however old the press', async () => {
    const w = world();
    await lose(w, true);
    const calls = spy(w.fake);
    const { got, hear } = heard();
    presses(w.fake).listen('reply', hear);
    vi.setSystemTime(Date.now() + 8 * 86_400_000);
    expect(presses(w.fake).any(w.me)).toBe(true);
    expect(stored()).toHaveLength(1);
    expect(got).toEqual([]);
    expect(calls.settle).not.toHaveBeenCalled();
    expect(calls.post).not.toHaveBeenCalled();
  });
});

describe('a press is kept from the moment it is made', () => {
  it('is on the device while it is out, and is not one of the unanswered of this page', async () => {
    const w = world();
    const m = midPress(w);
    expect(stored()).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(stored()[0]!)!)).toMatchObject({ kind: 'reply', about: 't', said: 'hello', out: true, press: { action: 'post' } });
    expect(listed(w.fake, w.me)).toEqual([]);
    m.free(lost);
    await m.made;
    expect(listed(w.fake, w.me)).toEqual(['hello']);
  });

  it('with no answer stays, and a later page life has it', async () => {
    const w = world();
    const kept = await lose(w, true);
    expect(kept).toMatchObject({ out: false, about: 't', note: { words: 'hello' }, press: { action: 'post' } });
    expect(listed(another(w.fake), w.me, 't')).toEqual(['hello']);
    expect(listed(another(w.fake), w.me, 'elsewhere')).toEqual([]);
  });

  it('answered, is gone', async () => {
    const w = world();
    const made = await presses(w.fake).make(w.me, what(), send(w));
    expect(made.answer.ok).toBe(true);
    expect(made.kept).toBeNull();
    expect(stored()).toEqual([]);
  });

  it('refused by a certain answer, is gone', async () => {
    const w = world();
    const made = await presses(w.fake).make(w.me, what(), send(w, w.fake, ''));
    expect(made.answer.ok).toBe(false);
    expect(stored()).toEqual([]);
  });

  it('never made, being offline, keeps nothing', async () => {
    const w = world();
    w.fake.seed.offline(true);
    const made = await presses(w.fake).make(w.me, what(), send(w));
    expect(made).toMatchObject({ kept: null, answer: { ok: false, notSent: true } });
    expect(stored()).toEqual([]);
  });

  it('whose send throws is unanswered under the id heard', async () => {
    const w = world();
    const made = await presses(w.fake).make(w.me, what(), () => { void w.fake.post(w.thread, w.mine, 'hello', null); throw new Error('lost'); });
    expect(made.answer).toMatchObject({ ok: false, uncertain: true, error: LOST_ANSWER, unanswered: { action: 'post' } });
    expect(made.kept!.press).toEqual((made.answer as { unanswered: Unanswered }).unanswered);
    expect(listed(w.fake, w.me)).toEqual(['hello']);
  });

  it('whose send rejects with no press known keeps nothing', async () => {
    const w = world();
    const made = await presses(w.fake).make(w.me, what(), () => Promise.reject(new Error('lost')));
    expect(made).toMatchObject({ kept: null, answer: { ok: false, uncertain: true } });
    expect(stored()).toEqual([]);
  });

  it('takes the press the answer names over the one heard', async () => {
    const w = world();
    const named = { request: 'named', action: 'post', at: Date.now() };
    const made = await presses(w.fake).make(w.me, what(), () => Promise.resolve<Answer<never>>({ ...lost, unanswered: named }));
    expect(made.kept!.press).toEqual(named);
    expect(listed(another(w.fake), w.me)).toEqual(['hello']);
  });
});

describe('a press that waits on older ones', () => {
  const went = { about: 'a', said: 's', note: null, value: 1 };

  it('is known to a later one of the same thing until it is over, with what came of it', async () => {
    const w = world();
    const store = presses(w.fake);
    expect(store.waiting(w.me, 'reply', ['a'])).toEqual([]);
    const over = store.wait(w.me, 'reply', 'a');
    const seen = store.waiting(w.me, 'reply', ['a', 'b']);
    expect(seen).toHaveLength(1);
    over(went);
    over(null);
    expect(await seen[0]).toEqual(went);
    expect(store.waiting(w.me, 'reply', ['a'])).toEqual([]);
  });

  it('is none to another thing, another kind, another account or another page', () => {
    const w = world();
    const store = presses(w.fake);
    store.wait(w.me, 'reply', 'a');
    expect(store.waiting(w.me, 'reply', ['b'])).toEqual([]);
    expect(store.waiting(w.me, 'play', ['a'])).toEqual([]);
    expect(store.waiting('someone' as typeof w.me, 'reply', ['a'])).toEqual([]);
    expect(presses(another(w.fake)).waiting(w.me, 'reply', ['a'])).toEqual([]);
    expect(stored()).toEqual([]);
  });

  it('gives its place to a later one, whose end alone frees it', () => {
    const w = world();
    const store = presses(w.fake);
    const first = store.wait(w.me, 'reply', 'a');
    const second = store.wait(w.me, 'reply', 'a');
    first(null);
    expect(store.waiting(w.me, 'reply', ['a'])).toHaveLength(1);
    second(null);
    expect(store.waiting(w.me, 'reply', ['a'])).toEqual([]);
  });

  it('is gone with its account', () => {
    const w = world();
    const store = presses(w.fake);
    const left = store.leaving(w.me);
    store.wait(w.me, 'reply', 'a');
    expect(left()).toBe(false);
    store.forget(w.me);
    store.on(w.me);
    expect(left()).toBe(true);
    expect(store.leaving(w.me)()).toBe(false);
    expect(store.waiting(w.me, 'reply', ['a'])).toEqual([]);
  });
});

describe('two tabs', () => {
  it('keep a press each, and neither overwrites the other', async () => {
    const w = world();
    const b = another(w.fake);
    await lose(w, false, 'one');
    await lose(w, false, 'two', b);
    expect(stored()).toHaveLength(2);
    expect(listed(another(w.fake), w.me).sort()).toEqual(['one', 'two']);
  });

  it('one that another settled is still asked after here, and is told it was not first', async () => {
    const w = world();
    const b = another(w.fake);
    const kept = await lose(w, true);
    const a = heard();
    const other = heard();
    presses(w.fake).listen('reply', a.hear);
    presses(b).listen('reply', other.hear);
    await presses(b).settle(w.me, presses(b).unanswered(w.me, 'reply')[0]!);
    expect(other.got).toMatchObject([{ came: 'landed', first: true }]);
    expect(listed(another(w.fake), w.me)).toEqual([]);
    await presses(w.fake).settle(w.me, kept);
    expect(a.got).toMatchObject([{ came: 'landed', first: false }]);
    expect(listed(w.fake, w.me)).toEqual([]);
  });

  it('one that another page read and a third settled is not listed by the reader', async () => {
    const w = world();
    await lose(w, false);
    const b = another(w.fake);
    expect(listed(b, w.me)).toEqual(['hello']);
    await presses(w.fake).settle(w.me, presses(w.fake).unanswered(w.me, 'reply')[0]!);
    expect(listed(b, w.me)).toEqual([]);
  });

  it('one whose later note the device refused is still told it was not first, once another settled it', async () => {
    const w = world();
    const kept = await lose(w, true);
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    presses(w.fake).renote(w.me, kept, { words: 'changed' });
    full.mockRestore();
    await presses(another(w.fake)).settle(w.me, kept);
    const { got, hear } = heard();
    presses(w.fake).listen('reply', hear);
    await presses(w.fake).settle(w.me, kept);
    expect(got).toMatchObject([{ came: 'landed', first: false, kept: { note: { words: 'changed' } } }]);
  });

  it('one that this page holds is asked after though another settled it', async () => {
    const w = world();
    const kept = await lose(w, true);
    const b = another(w.fake);
    presses(b).hold(w.me, kept);
    await presses(w.fake).settle(w.me, kept);
    expect(stored()).toEqual([]);
    expect(listed(b, w.me)).toEqual(['hello']);
    const { got, hear } = heard();
    presses(b).listen('reply', hear);
    await presses(b).settle(w.me, kept);
    expect(got).toMatchObject([{ came: 'landed', first: false }]);
    expect(listed(b, w.me)).toEqual([]);
  });

  it('one that this page holds is left to the page still sending it, as before', async () => {
    const w = world();
    midPress(w);
    const b = another(w.fake);
    const { settle } = spy(b);
    presses(b).on(w.me);
    presses(b).listen('reply', () => {});
    presses(b).hold(w.me, presses(b).unanswered(w.me, 'reply', 't', { any: true })[0]!);
    expect(listed(b, w.me)).toEqual([]);
    presses(b).ask(w.me);
    await tick(1_000);
    expect(settle).not.toHaveBeenCalled();
    await tick(45_000);
    expect(settle).toHaveBeenCalledTimes(1);
  });

  it('one that this page holds is over there once it leaves the device, though the other page was still sending it', async () => {
    const w = world();
    midPress(w);
    const b = another(w.fake);
    const kept = presses(b).unanswered(w.me, 'reply', 't', { any: true })[0]!;
    presses(b).hold(w.me, kept);
    expect(listed(b, w.me)).toEqual([]);
    await presses(another(w.fake)).settle(w.me, kept);
    expect(listed(b, w.me)).toEqual(['hello']);
  });

  it.each([['held here', true], ['made here', false]] as const)('one %s that another tab takes off the device is asked after at once, and any other write asks nothing', async (_w, theirs) => {
    const w = world();
    const [here, there] = theirs ? [another(w.fake), w.fake] : [w.fake, another(w.fake)];
    const { got, hear } = heard();
    presses(here).on(w.me);
    presses(here).subscribe(() => {});
    const kept = await lose(w, true);
    presses(here).hold(w.me, kept);
    presses(here).listen('reply', hear);
    const { settle } = spy(here);
    settle.mockResolvedValueOnce(lost);
    await tick(6_000);
    settle.mockClear();
    const write = async () => { window.dispatchEvent(new StorageEvent('storage', { key: stored()[0] ?? `kb-draft:${w.me}:press:x` })); await tick(); };
    await write();
    expect(settle).not.toHaveBeenCalled();
    await presses(there).settle(w.me, kept);
    await write();
    expect(got).toMatchObject([{ came: 'landed', first: false }]);
    expect(settle).toHaveBeenCalledTimes(1);
  });

  it('another tab\'s next press of a thing is held here once a line was shown for it, until one landed', async () => {
    const w = world();
    const b = another(w.fake);
    presses(b).on(w.me);
    presses(b).subscribe(() => {});
    const { got, hear } = heard();
    presses(b).listen('reply', hear);
    /** The other tab presses, and is answered before this page hears of it. */
    const pressThere = async (about = 't') => {
      const made = presses(w.fake).make(w.me, what('hello', about), send(w));
      const key = stored()[0]!;
      const newValue = localStorage.getItem(key);
      await made;
      for (const v of [newValue, null]) { window.dispatchEvent(new StorageEvent('storage', { key, newValue: v })); await tick(); }
    };
    await pressThere();
    expect(got).toEqual([]);
    const kept = await lose(w, false);
    presses(b).hold(w.me, kept);
    await presses(w.fake).settle(w.me, kept);
    window.dispatchEvent(new StorageEvent('storage', { key: `kb-draft:${w.me}:press:${kept.press.request}` }));
    await tick();
    expect(got.map((o) => o.came)).toEqual(['nothing']);
    await pressThere('elsewhere');
    expect(got).toHaveLength(1);
    await pressThere();
    expect(got.map((o) => o.came)).toEqual(['nothing', 'landed']);
    await pressThere();
    expect(got).toHaveLength(2);
  });

  it('a press made and answered here ends the following of that thing, and so does a sign-out', async () => {
    const w = world();
    const b = another(w.fake);
    presses(b).subscribe(() => {});
    const { got, hear } = heard();
    presses(b).listen('reply', hear);
    const later = async () => {
      const made = presses(w.fake).make(w.me, what(), send(w));
      const key = stored()[0]!;
      const newValue = localStorage.getItem(key);
      await made;
      for (const v of [newValue, null]) { window.dispatchEvent(new StorageEvent('storage', { key, newValue: v })); await tick(); }
    };
    for (const end of [async () => { await presses(b).make(w.me, what(), send(w, b)); }, async () => { presses(b).forget(w.me); presses(b).on(w.me); }]) {
      presses(b).on(w.me);
      const kept = await lose(w, false);
      presses(b).hold(w.me, kept);
      await presses(w.fake).settle(w.me, kept);
      await presses(b).settle(w.me, kept);
      got.length = 0;
      await end();
      await later();
      expect(got).toEqual([]);
    }
  });

  it('two of one thing are asked after oldest first, though the older one was just asked after; another thing does not wait', async () => {
    const w = world();
    const { got, hear } = heard();
    const { settle } = spy(w.fake);
    presses(w.fake).on(w.me);
    presses(w.fake).listen('reply', hear);
    await lose(w, false, 'first');
    settle.mockResolvedValueOnce(lost);
    presses(w.fake).ask(w.me);
    await tick();
    expect(settle).toHaveBeenCalledTimes(1);
    await lose(w, true, 'second');
    await lose(w, true, 'elsewhere', w.fake, 'other');
    presses(w.fake).ask(w.me);
    await tick(1_000);
    expect(got.map((o) => o.kept.said)).toEqual(['elsewhere']);
    await tick(5_000);
    expect(got.map((o) => [o.kept.said, o.came])).toEqual([['elsewhere', 'landed'], ['first', 'nothing'], ['second', 'landed']]);
  });

  it('another tab\'s next press is never asked after before the older one, though the older one\'s asks failed until the newer one was over', async () => {
    const w = world();
    const b = another(w.fake);
    const { got, hear } = heard();
    const { settle } = spy(b);
    presses(b).on(w.me);
    presses(b).subscribe(() => {});
    presses(b).listen('reply', hear);
    const written = async (key: string, newValue: string | null) => { window.dispatchEvent(new StorageEvent('storage', { key, newValue })); await tick(); };
    const first = await lose(w, false, 'first');
    presses(b).hold(w.me, first);
    settle.mockResolvedValue(lost);
    /* The other tab learns the first came to nothing and presses again; every ask here fails meanwhile. */
    const firstKey = stored()[0]!;
    await presses(w.fake).settle(w.me, first);
    await written(firstKey, null);
    await tick(1);
    const second = midPress(w, w.fake, 'second');
    const key = stored()[0]!;
    await written(key, localStorage.getItem(key));
    await tick(12_000);
    second.free(lost);
    await second.made;
    await written(key, localStorage.getItem(key));
    await tick(6_000);
    expect(settle.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(got).toEqual([]);
    settle.mockRestore();
    await tick(45_000);
    presses(b).ask(w.me);
    await tick(6_000);
    expect(got.map((o) => [o.kept.said, o.came])).toEqual([['first', 'nothing'], ['second', 'landed']]);
  });

  it('a press another tab made since is not asked after while an older one of the same thing is still being sent here, and both are once it is over', async () => {
    const w = world();
    const b = another(w.fake);
    const { got, hear } = heard();
    presses(w.fake).on(w.me);
    presses(w.fake).listen('reply', hear);
    w.fake.seed.loseNextAnswer(false);
    const here = midPress(w, w.fake, 'here');
    await tick(1);
    const older = presses(b).unanswered(w.me, 'reply', 't', { any: true });
    await presses(b).settle(w.me, older[0]!);
    await lose(w, true, 'there', b);
    await lose(w, true, 'elsewhere', b, 'other');
    presses(w.fake).ask(w.me);
    await tick(12_000);
    expect(got.map((o) => o.kept.said)).toEqual(['elsewhere']);
    here.free(lost);
    await here.made;
    await tick(5_000);
    expect(got.map((o) => [o.kept.said, o.came])).toEqual([['elsewhere', 'landed'], ['here', 'nothing'], ['there', 'landed']]);
  });

  it.each([
    ['a newer one', async (w: World) => { await lose(w, true, 'asked'); await tick(1); midPress(w); }],
    ['an older one of another kind', async (w: World) => { const { p } = hold(); void presses(w.fake).make(w.me, { ...what(), kind: 'edit' }, () => { void send(w)(); return p; }); await tick(1); await lose(w, true, 'asked'); }],
    ['an older one that another page is sending', async (w: World) => { midPress(w, another(w.fake)); await tick(1); await lose(w, true, 'asked'); }],
  ])('a press does not wait for %s', async (_what, set) => {
    const w = world();
    const { got, hear } = heard();
    presses(w.fake).on(w.me);
    presses(w.fake).listen('reply', hear);
    await tick();
    await set(w);
    presses(w.fake).ask(w.me);
    await tick();
    expect(got.map((o) => [o.kept.said, o.came])).toEqual([['asked', 'landed']]);
  });

  it('a press that waits for one being sent here is looked at again every 5 s, not sooner', async () => {
    const w = world();
    presses(w.fake).on(w.me);
    presses(w.fake).listen('reply', () => {});
    midPress(w);
    await tick(1);
    await lose(w, true, 'newer', another(w.fake));
    presses(w.fake).ask(w.me);
    await tick();
    const looked = vi.fn();
    presses(w.fake).subscribe(looked);
    await tick(14_000);
    expect(looked).toHaveBeenCalledTimes(2);
  });

  it('an ask that is refused is not made again by itself, though a newer press of the same thing waits on it', async () => {
    const w = world();
    const { got, hear } = heard();
    const { settle } = spy(w.fake);
    presses(w.fake).on(w.me);
    presses(w.fake).listen('reply', hear);
    await lose(w, false, 'first');
    await tick(1);
    await lose(w, true, 'second');
    settle.mockResolvedValue({ ok: false, error: 'refused' });
    presses(w.fake).ask(w.me);
    await tick(60_000);
    expect(settle).toHaveBeenCalledTimes(1);
    settle.mockRestore();
    presses(w.fake).ask(w.me);
    await tick();
    expect(got.map((o) => [o.kept.said, o.came])).toEqual([['first', 'nothing'], ['second', 'landed']]);
  });

  it('one that is held here goes with the account at a sign-out', async () => {
    const w = world();
    const kept = await lose(w, false);
    const b = another(w.fake);
    presses(b).forget(w.me);
    presses(b).hold(w.me, kept);
    localStorage.clear();
    presses(b).on(w.me);
    expect(listed(b, w.me)).toEqual([]);
  });

  it('a press settled elsewhere while it was out is not written to the device again', async () => {
    const w = world();
    const m = midPress(w);
    const b = another(w.fake);
    await presses(b).settle(w.me, presses(b).unanswered(w.me, 'reply', 't', { any: true })[0]!);
    expect(stored()).toEqual([]);
    m.free(lost);
    await m.made;
    expect(stored()).toEqual([]);
  });

  it('a change another tab made is heard', () => {
    const w = world();
    const fn = vi.fn();
    const stop = presses(w.fake).subscribe(fn);
    window.dispatchEvent(new StorageEvent('storage', { key: `kb-draft:${w.me}:press:x` }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'kb-hud:x' }));
    expect(fn).toHaveBeenCalledTimes(1);
    /* The whole device cleared. */
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    expect(fn).toHaveBeenCalledTimes(2);
    stop();
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

describe('a device that keeps nothing', () => {
  const full = () => vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });

  it('still keeps the press for this page, and tells it first', async () => {
    full();
    const w = world();
    await lose(w, true);
    expect(listed(w.fake, w.me)).toEqual(['hello']);
    const h = heard();
    presses(w.fake).listen('reply', h.hear);
    await presses(w.fake).settle(w.me, presses(w.fake).unanswered(w.me, 'reply')[0]!);
    expect(h.got).toMatchObject([{ came: 'landed', first: true }]);
    expect(listed(w.fake, w.me)).toEqual([]);
  });

  it('forgets it at sign-out', async () => {
    full();
    const w = world();
    await lose(w, true);
    presses(w.fake).forget(w.me);
    presses(w.fake).on(w.me);
    expect(listed(w.fake, w.me)).toEqual([]);
  });

  it('says this page alone holds it, until it is settled, signed out of or taken by the device', async () => {
    const w = world();
    await lose(w, true, 'kept');
    expect(pressesOnlyHere()).toBe(false);
    full();
    await lose(w, true, 'settled', w.fake, 'u');
    expect(pressesOnlyHere()).toBe(true);
    await presses(w.fake).settle(w.me, presses(w.fake).unanswered(w.me, 'reply', 'u')[0]!);
    expect(pressesOnlyHere()).toBe(false);
    await lose(w, true, 'left', w.fake, 'v');
    expect(pressesOnlyHere()).toBe(true);
    presses(w.fake).forget(w.me);
    expect(pressesOnlyHere()).toBe(false);
    presses(w.fake).on(w.me);
    await lose(w, true, 'saved later', w.fake, 'x');
    expect(pressesOnlyHere()).toBe(true);
    vi.restoreAllMocks();
    presses(w.fake).renote(w.me, presses(w.fake).unanswered(w.me, 'reply', 'x')[0]!, {});
    expect(pressesOnlyHere()).toBe(false);
  });

  it('says nothing of a press the device already holds for another page: a note it would not take is not the press', async () => {
    const w = world();
    const kept = await lose(w, true);
    const later = another(w.fake);
    full();
    presses(later).renote(w.me, kept, {});
    expect(pressesOnlyHere()).toBe(false);
  });
});

describe('what the device holds wrong', () => {
  const press = { request: 'r1', action: 'post', at: 0 };
  it.each([
    ['not JSON', '{'],
    ['null', 'null'],
    ['no press', JSON.stringify({ kind: 'reply', about: 't', said: '', note: null, out: false })],
    ['an id that is not the key', JSON.stringify({ press: { ...press, request: 'other' }, kind: 'reply', about: 't', said: '', note: null, out: false })],
    ['no time', JSON.stringify({ press: { request: 'r1', action: 'post' }, kind: 'reply', about: 't', said: '', note: null, out: false })],
    ['no words', JSON.stringify({ press, kind: 'reply', about: 't', note: null, out: false })],
  ])('%s is dropped', (_what, raw) => {
    const w = world();
    localStorage.setItem(`kb-draft:${w.me}:press:r1`, raw);
    expect(listed(w.fake, w.me)).toEqual([]);
    expect(stored()).toEqual([]);
  });
});

describe('sign-out and another account', () => {
  it.each(['landed', 'nothing', 'lost'] as const)('an answer to a settling that comes after (%s) tells nothing and writes nothing', async (came) => {
    const w = world();
    const kept = await lose(w, true);
    const h = heard();
    presses(w.fake).listen('reply', h.hear);
    const held = hold();
    vi.spyOn(w.fake, 'settle').mockReturnValue(held.p);
    const asked = presses(w.fake).settle(w.me, kept);
    clearDrafts(w.me);
    presses(w.fake).forget(w.me);
    held.free((came === 'lost' ? lost : { ok: true, value: { did: came, value: 1 } }) as Answer<never>);
    expect(await asked).toMatchObject({ ok: false, uncertain: true });
    expect(h.got).toEqual([]);
    expect(stored()).toEqual([]);
  });

  it('an answer to a press that comes after does not write it again, even signed in again', async () => {
    const w = world();
    const m = midPress(w);
    clearDrafts(w.me);
    presses(w.fake).forget(w.me);
    presses(w.fake).on(w.me);
    m.free(lost);
    expect((await m.made).kept).toBeNull();
    expect(stored()).toEqual([]);
    expect(listed(w.fake, w.me)).toEqual([]);
  });

  describe.each([['away as the answer comes', false], ['away and back before it', true]] as const)('with the account %s', (_when, backFirst) => {
    it.each([['refused', false], ['answered', true]] as const)('a press %s stays, is told as no answer, and is asked after once the account is back', async (_how, went) => {
      const w = world();
      const store = presses(w.fake);
      store.on(w.me);
      const h = heard();
      store.listen('reply', h.hear);
      const gate = hold();
      const made = store.make(w.me, what(), async () => {
        if (!went) w.fake.seed.loseNextAnswer(false);
        const a = await w.fake.post(w.thread, w.mine, 'hello', null);
        await gate.p;
        return went ? a : { ok: false, error: 'no' };
      });
      store.on(null);
      const back = () => { store.on(w.me); store.ask(w.me); };
      if (backFirst) back();
      gate.free(lost);
      const { answer, kept } = await made;
      expect(answer).toMatchObject({ ok: false, uncertain: true });
      expect(kept).not.toBeNull();
      if (!backFirst) {
        expect(listed(w.fake, w.me)).toEqual(['hello']);
        expect(h.got).toEqual([]);
        back();
      }
      await tick(6_000);
      expect(h.got.map((o) => o.came)).toEqual([went ? 'landed' : 'nothing']);
      expect(stored()).toEqual([]);
    });

    it.each([['asked by the page', true], ['asked by a form', false]] as const)('an answer to a settling %s leaves the press for the next asking', async (_how, byPage) => {
      const w = world();
      const kept = await lose(w, false);
      const store = presses(w.fake);
      store.on(w.me);
      const gate = hold();
      const real = w.fake.settle.bind(w.fake);
      vi.spyOn(w.fake, 'settle').mockImplementationOnce(async (press) => { await gate.p; return real(press); });
      const h = heard();
      store.listen('reply', h.hear);
      if (byPage) await tick();
      const asked = store.settle(w.me, kept);
      store.on(null);
      const back = () => { store.on(w.me); store.ask(w.me); };
      if (backFirst) back();
      /* Longer than the gap between two askings, so the one asked for on the return has joined this one. */
      await tick(6_000);
      gate.free(lost);
      expect(await asked).toMatchObject({ ok: false, uncertain: true });
      expect(h.got).toEqual([]);
      expect(stored()).toHaveLength(1);
      if (!backFirst) back();
      await tick(6_000);
      expect(h.got.map((o) => o.came)).toEqual(['nothing']);
      expect(stored()).toEqual([]);
    });
  });

  it('a press over six days old is not dropped while the page has no account', async () => {
    const w = world();
    await lose(w, false);
    const store = presses(w.fake);
    store.on(w.me);
    store.on(null);
    store.listen('reply', () => {});
    await tick(6 * 86_400_000 + 1);
    expect(listed(w.fake, w.me)).toEqual([]);
    expect(stored()).toHaveLength(1);
  });

  it('nothing of the account that left is listed or asked after', async () => {
    const w = world();
    const kept = await lose(w, true);
    const { settle } = spy(w.fake);
    presses(w.fake).listen('reply', () => {});
    presses(w.fake).forget(w.me);
    expect(listed(w.fake, w.me)).toEqual([]);
    presses(w.fake).ask(w.me);
    await presses(w.fake).settle(w.me, kept);
    await tick(60_000);
    expect(settle).not.toHaveBeenCalled();
  });

  it('the rest of a round is not asked once the account has left', async () => {
    const w = world();
    await lose(w, true, 'one');
    await lose(w, true, 'two');
    const held = hold();
    const settle = vi.spyOn(w.fake, 'settle').mockReturnValue(held.p);
    presses(w.fake).listen('reply', () => {});
    presses(w.fake).ask(w.me);
    await tick();
    presses(w.fake).forget(w.me);
    held.free({ ok: true, value: { did: 'nothing' } } as unknown as Answer<never>);
    await tick(60_000);
    expect(settle).toHaveBeenCalledTimes(1);
  });

  it('the provider forgets at sign-out, and asks when the player has loaded', async () => {
    let me = '';
    let kept!: Kept;
    const r = renderInWorld(<p />, { seed: (fake) => {
      me = fake.seed.account('me');
      fake.signInAs(me);
      kept = { press: { request: 'r1', action: 'post', at: Date.now() }, kind: 'reply', about: 't', said: 's', note: null, out: false };
      localStorage.setItem(`kb-draft:${me}:press:r1`, JSON.stringify(kept));
    } });
    const h = heard();
    const forget = vi.spyOn(presses(r.fake), 'forget');
    presses(r.fake).listen('reply', h.hear);
    await act(() => tick(100));
    expect(h.got).toMatchObject([{ came: 'nothing' }]);
    await act(async () => { await r.fake.signOut(); await tick(100); });
    expect(forget).toHaveBeenCalledWith(me);
  });
});

describe('45 seconds, and six days', () => {
  it('a press another page is still sending is one of the unanswered only from 45 s, or to a second read', async () => {
    const w = world();
    midPress(w);
    const b = presses(another(w.fake));
    await tick(44_999);
    expect(b.unanswered(w.me, 'reply')).toEqual([]);
    expect(b.unanswered(w.me, 'reply', 't', { any: true })).toHaveLength(1);
    await tick(1);
    expect(b.unanswered(w.me, 'reply')).toHaveLength(1);
  });

  it('a press this page is still sending is none, to any read', async () => {
    const w = world();
    midPress(w);
    await tick(60_000);
    expect(presses(w.fake).unanswered(w.me, 'reply', 't', { any: true })).toEqual([]);
  });

  it('a press that becomes askable is asked after by a timer', async () => {
    const w = world();
    midPress(w);
    const b = another(w.fake);
    const { settle } = spy(b);
    const h = heard();
    presses(b).on(w.me);
    presses(b).listen('reply', h.hear);
    presses(b).ask(w.me);
    await tick(44_999);
    expect(settle).not.toHaveBeenCalled();
    await tick(1);
    expect(settle).toHaveBeenCalledTimes(1);
    expect(h.got).toHaveLength(1);
  });

  it('a press older than six days is dropped and told as old', async () => {
    const w = world();
    await lose(w, true);
    const b = another(w.fake);
    const h = heard();
    presses(b).listen('reply', h.hear);
    await tick(6 * 86_400_000);
    expect(listed(b, w.me)).toEqual(['hello']);
    await tick(1);
    expect(listed(b, w.me)).toEqual([]);
    await tick();
    expect(stored()).toEqual([]);
    expect(h.got).toMatchObject([{ came: 'old', first: true, kept: { said: 'hello' } }]);
  });

  it('an old press of a kind nothing listens to waits for its form', async () => {
    const w = world();
    await lose(w, true);
    await tick(7 * 86_400_000);
    const b = presses(another(w.fake));
    expect(b.unanswered(w.me, 'reply')).toEqual([]);
    expect(stored()).toHaveLength(1);
    const h = heard();
    b.on(w.me);
    b.listen('reply', h.hear);
    await tick();
    expect(h.got).toMatchObject([{ came: 'old' }]);
    expect(stored()).toEqual([]);
  });
});

describe('settling', () => {
  it('two at once share one request', async () => {
    const w = world();
    const kept = await lose(w, true);
    const { settle } = spy(w.fake);
    const h = heard();
    presses(w.fake).listen('reply', h.hear);
    const [a, b] = await Promise.all([presses(w.fake).settle(w.me, kept), presses(w.fake).settle(w.me, kept)]);
    expect(a).toBe(b);
    expect(settle).toHaveBeenCalledTimes(1);
    expect(h.got).toHaveLength(1);
  });

  it('forgets before it tells, and hands on the value', async () => {
    const w = world();
    const kept = await lose(w, true);
    let atTelling: unknown;
    presses(w.fake).listen('reply', (o) => { atTelling = [listed(w.fake, w.me), stored(), (o.value as { kind: string }).kind]; });
    await presses(w.fake).settle(w.me, kept);
    expect(atTelling).toEqual([[], [], 'post']);
  });

  it('a throw is uncertain, and the press stays', async () => {
    const w = world();
    const kept = await lose(w, true);
    vi.spyOn(w.fake, 'settle').mockRejectedValue(new Error('no'));
    expect(await presses(w.fake).settle(w.me, kept)).toMatchObject({ ok: false, uncertain: true });
    expect(listed(w.fake, w.me)).toEqual(['hello']);
  });

  it('never sends a press', async () => {
    const w = world();
    const kept = await lose(w, false);
    const { post } = spy(w.fake);
    const before = await posts(w);
    await presses(w.fake).settle(w.me, kept);
    expect(post).not.toHaveBeenCalled();
    expect(await posts(w)).toBe(before);
    expect(listed(w.fake, w.me)).toEqual([]);
  });

  it('a note can be changed while the press is held, and not after', async () => {
    const w = world();
    const kept = await lose(w, false);
    const p = presses(w.fake);
    p.renote(w.me, kept, { words: 'adopted' });
    expect(presses(another(w.fake)).unanswered(w.me, 'reply')[0]!.note).toEqual({ words: 'adopted' });
    expect(p.unanswered(w.me, 'reply')[0]!.note).toEqual({ words: 'adopted' });
    await p.settle(w.me, kept);
    p.renote(w.me, kept, null);
    expect(stored()).toEqual([]);
  });
});

describe('asking', () => {
  it('is one at a time, oldest first', async () => {
    const w = world();
    await lose(w, true, 'one');
    await tick(10);
    await lose(w, true, 'two');
    const held = hold();
    const settle = vi.spyOn(w.fake, 'settle').mockReturnValueOnce(held.p);
    presses(w.fake).listen('reply', () => {});
    presses(w.fake).ask(w.me);
    await tick();
    expect(settle).toHaveBeenCalledTimes(1);
    expect(settle.mock.calls[0]![0]).toEqual(presses(w.fake).unanswered(w.me, 'reply')[0]!.press);
    held.free({ ok: true, value: { did: 'nothing' } } as unknown as Answer<never>);
    await tick();
    expect(settle).toHaveBeenCalledTimes(2);
  });

  it('after no answer asks nothing more until the next event', async () => {
    const w = world();
    await lose(w, true, 'one');
    await lose(w, true, 'two');
    const settle = vi.spyOn(w.fake, 'settle').mockResolvedValue(lost);
    presses(w.fake).listen('reply', () => {});
    presses(w.fake).ask(w.me);
    await tick(600_000);
    expect(settle).toHaveBeenCalledTimes(1);
    presses(w.fake).ask(w.me);
    await tick();
    expect(settle).toHaveBeenCalledTimes(2);
  });

  it('asks a press once in five seconds, and makes an ask inside them when they are over', async () => {
    const w = world();
    await lose(w, true);
    const settle = vi.spyOn(w.fake, 'settle').mockResolvedValue(lost);
    presses(w.fake).listen('reply', () => {});
    presses(w.fake).ask(w.me);
    await tick(1000);
    presses(w.fake).ask(w.me);
    presses(w.fake).ask(w.me);
    await tick(3999);
    expect(settle).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(settle).toHaveBeenCalledTimes(2);
    await tick(600_000);
    expect(settle).toHaveBeenCalledTimes(2);
  });

  it('an event while the ask is out is not lost to its having no answer', async () => {
    const w = world();
    await lose(w, true);
    const held = hold();
    const settle = vi.spyOn(w.fake, 'settle').mockReturnValueOnce(held.p).mockResolvedValue(lost);
    presses(w.fake).listen('reply', () => {});
    presses(w.fake).ask(w.me);
    await tick(10);
    presses(w.fake).ask(w.me);
    held.free(lost);
    await tick(5000);
    expect(settle).toHaveBeenCalledTimes(2);
  });

  it('with no listener asks nothing, and a listener added asks', async () => {
    const w = world();
    await lose(w, true);
    const { settle } = spy(w.fake);
    presses(w.fake).on(w.me);
    presses(w.fake).ask(w.me);
    await tick(60_000);
    expect(settle).not.toHaveBeenCalled();
    const h = heard();
    const stop = presses(w.fake).listen('reply', h.hear);
    await tick();
    expect(h.got).toHaveLength(1);
    stop();
  });

  function Asking({ w, loaded }: { readonly w: World; readonly loaded: boolean }) {
    useAsking(w.fake, w.me, loaded);
    const waiting = useUnanswered(w.fake, w.me, 'reply', 't');
    return <p>{waiting.length}</p>;
  }

  it('asks once loaded, at online and when the page is seen again, and a form follows', async () => {
    const w = world();
    await lose(w, true);
    const settle = vi.spyOn(w.fake, 'settle').mockResolvedValue(lost);
    presses(w.fake).listen('reply', () => {});
    const r = render(<Asking w={w} loaded={false} />);
    await act(() => tick());
    window.dispatchEvent(new Event('online'));
    await act(() => tick());
    expect(settle).not.toHaveBeenCalled();
    r.rerender(<Asking w={w} loaded />);
    await act(() => tick());
    expect(settle).toHaveBeenCalledTimes(1);
    await act(() => tick(5000));
    window.dispatchEvent(new Event('online'));
    await act(() => tick());
    expect(settle).toHaveBeenCalledTimes(2);
    await act(() => tick(5000));
    const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await act(() => tick());
    expect(settle).toHaveBeenCalledTimes(2);
    seen.mockReturnValue('visible');
    settle.mockRestore();
    expect(r.container.textContent).toBe('1');
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); await tick(); });
    expect(r.container.textContent).toBe('0');
  });
});

describe('the fake hands over each press', () => {
  const all = (w: World) => { const got: Unanswered[] = []; const stop = w.fake.onPress((p) => got.push(p)); return { got, stop }; };

  it('as it is made, one for each, until stopped', async () => {
    const w = world();
    const { got, stop } = all(w);
    const one = w.fake.post(w.thread, w.mine, 'one', null);
    expect(got).toEqual([{ request: expect.any(String), action: 'post', at: Date.now() }]);
    await one;
    await w.fake.post(w.thread, w.mine, 'two', null);
    expect(new Set(got.map((p) => p.request)).size).toBe(2);
    stop();
    await w.fake.post(w.thread, w.mine, 'three', null);
    expect(got).toHaveLength(2);
  });

  it('under the id its lost answer carries, and settles every one that landed', async () => {
    const w = world();
    const { got } = all(w);
    w.fake.seed.loseNextAnswer(false);
    const answer = await w.fake.post(w.thread, w.mine, 'one', null);
    expect(!answer.ok && answer.unanswered).toEqual(got[0]);
    const landed = await w.fake.post(w.thread, w.mine, 'two', null);
    expect(await w.fake.settle(got[1]!)).toEqual({ ok: true, value: { did: 'landed', value: landed.ok && landed.value } });
  });

  it('none offline, and none for a settling', async () => {
    const w = world();
    const { got } = all(w);
    await w.fake.settle({ request: 'x', action: 'post', at: 0 });
    w.fake.seed.offline(true);
    await w.fake.post(w.thread, w.mine, 'one', null);
    expect(got).toEqual([]);
  });
});

describe('what came of a press, when what would say it is gone or fails', () => {
  it('found by the page asking, with nobody left to hear: the press stays, and the next to listen is told', async () => {
    const w = world();
    const store = presses(w.fake);
    await lose(w, false);
    store.on(w.me);
    const out = hold();
    const real = w.fake.settle.bind(w.fake);
    vi.spyOn(w.fake, 'settle').mockImplementationOnce(async (press) => { await out.p; return real(press); });
    const stop = store.listen('reply', () => {});
    await tick();
    stop();
    out.free(lost);
    await tick();
    expect(listed(w.fake, w.me)).toEqual(['hello']);
    const next = heard();
    store.listen('reply', next.hear);
    await tick(6_000);
    expect(next.got.map((o) => [o.kept.note, o.came])).toEqual([[{ words: 'hello' }, 'nothing']]);
    expect(stored()).toEqual([]);
  });

  it('settled by a caller of its own, with nobody listening: the caller has the answer, and the press is gone', async () => {
    const w = world();
    const kept = await lose(w, false);
    expect(await presses(w.fake).settle(w.me, kept)).toMatchObject({ ok: true, value: { did: 'nothing' } });
    expect(stored()).toEqual([]);
  });

  it('a listener that throws stops neither the others nor the asking', async () => {
    const w = world();
    const store = presses(w.fake);
    await lose(w, false, 'one');
    await lose(w, false, 'two');
    store.on(w.me);
    const failed: unknown[] = [];
    vi.stubGlobal('reportError', (e: unknown) => { failed.push(e); });
    const ears = heard();
    store.listen('reply', () => { throw new Error('a fault'); });
    store.listen('reply', ears.hear);
    await tick(6_000);
    vi.unstubAllGlobals();
    expect(ears.got.map((o) => o.kept.said)).toEqual(['one', 'two']);
    expect(failed).toHaveLength(2);
  });
});
