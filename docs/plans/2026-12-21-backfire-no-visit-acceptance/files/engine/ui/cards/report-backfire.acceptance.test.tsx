/**
 * Acceptance tests for docs/plans/2026-12-21-backfire-no-visit-plan.md, Task 1: a backfire in the in-memory backend starts a visit on the reporter's latest post, and the report form says so
 * only when the answer names one.
 */
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import type { Fake } from '../data/fake.ts';
import { ReportForm } from './Forms.tsx';

type ReportResult = Extract<Awaited<ReturnType<Fake['fileReport']>>, { ok: true }>['value'];

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const HOUR = 3_600_000;
const STAFF_TIME = 'wasting the staff\'s time';

/* A veil card of this file's own, for the case where the reporter's latest post has its author hidden. */
const veil: (typeof testInstance)['cards'][number] = { key: 'whodunnit', name: 'Whodunnit?', alignment: 'pepperoni', rarity: 'rare', reaches: ['post'], lasts: { unit: 'day', count: 3 }, veil: 'author', playPrice: () => 0, validateConfig: (c) => ({ ok: true, value: c ?? {} }), canApply: () => ({ ok: true, value: undefined }) };
const instance: typeof testInstance = { ...testInstance, cards: [veil], machine: [{ item: { card: 'whodunnit' }, availability: 'onSale', price: 100 }] };

/** `me` plays Pipewrench, who has no post until a case seeds one; `post` is Spritey's, the one reported. */
function world() {
  const fake = buildWorld({}, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const clerk = fake.seed.staff('clerk', 'The Clerk', 'mod');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const post = fake.seed.post(thread, spritey, 'post 2');
  const elsewhere = fake.seed.thread('off-topic', spritey, 'Another thread', 'elsewhere 1').thread;
  fake.seed.wallet(me, 500);
  fake.signInAs(me);
  return { fake, me, other, pipe, spritey, clerk, thread, post, elsewhere };
}
type World = ReturnType<typeof world>;

/** A post of Pipewrench's, later than every post seeded before it. */
function pipePost(w: World, thread = w.thread, body = 'Pipewrench says') {
  w.fake.clock.advance(1000);
  return w.fake.seed.post(thread, w.pipe, body);
}

async function backfire(w: World) {
  w.fake.seed.judging({ report: 'backfire' });
  const a = await w.fake.fileReport(w.pipe, w.post, 'rude');
  if (!a.ok) throw new Error(a.error);
  return a.value;
}

/** What the verdict's Act names as its visit: undefined where the key is absent. */
async function namedVisit(fake: Fake, answer: ReportResult) {
  const verdict = await fake.act(answer.answer!);
  return verdict!.payload['visit_act'];
}

const backfireCharge = { cause: 'backfire' as const, rule: STAFF_TIME, ruleNumber: null, band: 'minor' as const };

/** An earlier visit of `post` carrying a backfire charge, ended with `outcome`. */
function endedBackfire(w: World, post: string, outcome: 'filed' | 'intercepted' | 'reversed') {
  const v = w.fake.seed.visit(w.clerk, post, { at: Date.now() - 2 * HOUR, charges: [backfireCharge] });
  w.fake.seed.visitEnd(v, { outcome, line: 'Done.', at: Date.now() - HOUR });
  return v;
}

/** A visit is on `post`, started by this backfire: named by the answer and by the verdict, with the one charge. */
async function expectNewVisit(w: World, answer: ReportResult, post: string) {
  expect(answer.visit).not.toBeNull();
  const visit = await w.fake.act(answer.visit!);
  expect(visit!.kind).toBe('visit');
  expect(visit!.targetActId).toBe(post);
  expect(visit!.payload['charges']).toHaveLength(1);
  expect((visit!.payload['charges'] as unknown[])[0]).toMatchObject({ cause: 'backfire', rule: STAFF_TIME, rule_number: null, band: 'minor' });
  expect(await namedVisit(w.fake, answer)).toBe(answer.visit);
}

describe('the fake\'s backfire', () => {
  test('starts a visit on the reporter\'s newest post, in another thread, with one minor backfire charge, and the verdict names it', async () => {
    const w = world();
    pipePost(w, w.thread, 'older');
    const newest = pipePost(w, w.elsewhere, 'newest');
    const answer = await backfire(w);
    await expectNewVisit(w, answer, newest);
  });

  test('a spin is as good as a post: the newest of the two is visited', async () => {
    const w = world();
    pipePost(w, w.thread, 'older');
    w.fake.clock.advance(1000);
    const spun = await w.fake.spin(w.post, w.pipe, 'Spun off', 'Discuss.');
    if (!spun.ok) throw new Error(spun.error);
    const answer = await backfire(w);
    await expectNewVisit(w, answer, spun.value.act.id);
  });

  test('an earlier backfire visit of the post that was reversed does not count: a new visit starts', async () => {
    const w = world();
    const latest = pipePost(w);
    const earlier = endedBackfire(w, latest, 'reversed');
    const answer = await backfire(w);
    await expectNewVisit(w, answer, latest);
    expect(answer.visit).not.toBe(earlier);
  });

  test('an ended visit of the post on another charge does not count: a new visit starts', async () => {
    const w = world();
    const latest = pipePost(w);
    const earlier = w.fake.seed.visit(w.clerk, latest, { at: Date.now() - 2 * HOUR, charges: [{ cause: 'report' }] });
    w.fake.seed.visitEnd(earlier, { outcome: 'filed', line: 'Filed.', at: Date.now() - HOUR });
    const answer = await backfire(w);
    await expectNewVisit(w, answer, latest);
    expect(answer.visit).not.toBe(earlier);
  });

  test('where the post\'s open visit already carries a backfire charge, the answer is that visit and no new one is written', async () => {
    const w = world();
    const latest = pipePost(w);
    const open = w.fake.seed.visit(w.clerk, latest, { at: Date.now() - HOUR, charges: [backfireCharge] });
    const answer = await backfire(w);
    expect(answer.visit).toBe(open);
    expect(await namedVisit(w.fake, answer)).toBe(open);
    const page = await w.fake.threadPage(w.thread, { page: 1 }, 20, []);
    expect(page!.visits).toHaveLength(1);
  });

  /** An open visit of `post` on a report charge alone, no backfire. */
  const openOnAnother = (w: World, post: string) => w.fake.seed.visit(w.clerk, post, { at: Date.now() - HOUR / 2, charges: [{ cause: 'report' }] });
  /** The answer and the verdict name `visit`, the one visit of the thread's posts still open, and no other was written beside those `written` seeded. */
  async function expectOpenVisit(w: World, answer: ReportResult, visit: string, written: number) {
    expect(answer.visit).toBe(visit);
    expect(await namedVisit(w.fake, answer)).toBe(visit);
    const page = await w.fake.threadPage(w.thread, { page: 1 }, 20, []);
    expect(page!.visits).toHaveLength(written);
  }

  test('where the post\'s open visit carries only another charge, the answer and the verdict name it and no second visit is written', async () => {
    const w = world();
    const open = openOnAnother(w, pipePost(w));
    const answer = await backfire(w);
    await expectOpenVisit(w, answer, open, 1);
  });

  test('where the post also had a backfire visit that ended and was not reversed, the answer is still the open visit', async () => {
    const w = world();
    const latest = pipePost(w);
    endedBackfire(w, latest, 'filed');
    const open = openOnAnother(w, latest);
    const answer = await backfire(w);
    await expectOpenVisit(w, answer, open, 2);
  });

  test('a latest post whose author is hidden by a veil names none, though a visit of it is open [holds]', async () => {
    const w = world();
    const latest = pipePost(w);
    w.fake.seed.cards(w.me, { whodunnit: 3 });
    const played = await w.fake.playCard('whodunnit', w.pipe, latest, {}, '');
    if (!played.ok) throw new Error(played.error);
    /* Seeded after the veil: play refuses a veil on a post a Mod Bot has been to, so this order is the one way to hold both. */
    openOnAnother(w, latest);
    const answer = await backfire(w);
    expect(answer.visit).toBeNull();
    expect(await namedVisit(w.fake, answer)).toBeUndefined();
  });

  test('a reporter with no post or spin gets no visit, and the verdict names none [holds]', async () => {
    const w = world();
    const answer = await backfire(w);
    expect(answer.visit).toBeNull();
    expect(await namedVisit(w.fake, answer)).toBeUndefined();
  });

  test('a latest post whose author is hidden by a veil gets no visit, and an older post is not visited in its place [holds]', async () => {
    const w = world();
    pipePost(w, w.elsewhere, 'older');
    const latest = pipePost(w);
    w.fake.seed.cards(w.me, { whodunnit: 3 });
    const played = await w.fake.playCard('whodunnit', w.pipe, latest, {}, '');
    if (!played.ok) throw new Error(played.error);
    const answer = await backfire(w);
    expect(answer.visit).toBeNull();
    expect(await namedVisit(w.fake, answer)).toBeUndefined();
  });

  test('a latest post already visited on a backfire charge, the visit ended and not reversed, gets no visit [holds]', async () => {
    for (const outcome of ['filed', 'intercepted'] as const) {
      const w = world();
      endedBackfire(w, pipePost(w), outcome);
      const answer = await backfire(w);
      expect(answer.visit).toBeNull();
      expect(await namedVisit(w.fake, answer)).toBeUndefined();
    }
  });

  test('a backfire refunds nothing and its price stays spent, with a visit or without one [holds]', async () => {
    const seeds: ((w: World) => void)[] = [
      () => {},
      (w) => { pipePost(w); },
      (w) => { endedBackfire(w, pipePost(w), 'filed'); },
      (w) => { w.fake.seed.visit(w.clerk, pipePost(w), { charges: [backfireCharge] }); },
    ];
    for (const seed of seeds) {
      const w = world();
      seed(w);
      const answer = await backfire(w);
      expect(answer.refund).toBeNull();
      expect(await w.fake.wallet()).toMatchObject({ balance: 475 });
    }
  });
});

describe('the report form after a verdict', () => {
  /** Renders the form on Spritey's post, sends a report, and returns the status region. */
  async function sent(w: World) {
    renderIn(w.fake, <ReportForm post={w.post} seq={2} ready={{ left: 3, judge: null }} />, { instance, copy: { modRole: 'A Moderator' } });
    await userEvent.type(await screen.findByRole('textbox', { name: 'Why (shown with your report)' }), 'rude');
    await userEvent.click(screen.getByRole('button', { name: 'Report · 0.25 Aura' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).not.toBe(''));
    return screen.getByRole('status');
  }

  /** The form's status for an answer with this verdict and visit, the Mod saying "Noted." */
  async function said(verdict: 'visit' | 'dismissed' | 'backfire', visit: string | null) {
    const w = world();
    vi.spyOn(w.fake, 'fileReport').mockImplementation(() => Promise.resolve({ ok: true as const, value: { report: 'r1', verdict, line: 'Noted.', visit, refund: null, answer: 'v1' } }));
    return (await sent(w)).textContent;
  }

  test('a backfire whose answer names a visit says one is on its way to the latest post [holds]', async () => {
    expect(await said('backfire', 'visit-1')).toBe('Your report backfired: a visit is on its way to Pipewrench\'s latest post, for wasting the staff\'s time. Your 0.25 Aura is spent. A Moderator said: “Noted.”');
  });

  test('a backfire whose answer names no visit says no visit opened, then the Mod\'s line', async () => {
    expect(await said('backfire', null)).toBe('Your report backfired, but no visit opened. Your 0.25 Aura is spent. A Moderator said: “Noted.”');
  });

  test('a backfire from a mask with nothing posted says no visit opened', async () => {
    const w = world();
    w.fake.seed.judging({ report: 'backfire' });
    const status = await sent(w);
    expect(status.textContent).toMatch(/^Your report backfired, but no visit opened\. Your 0\.25 Aura is spent\. A Moderator said: “/u);
  });

  test('the words for a visit and a dismissal are unchanged [holds]', async () => {
    expect(await said('visit', 'visit-1')).toBe('Your report was heard: a visit is on its way to post #2. Your 0.25 Aura is spent. A Moderator said: “Noted.”');
    cleanup();
    expect(await said('dismissed', null)).toBe('Your report was heard and dismissed. Your 0.25 Aura is spent. A Moderator said: “Noted.”');
  });
});
