/**
 * The page knows when a full bar's ban ends (docs/plans/2026-12-29-warn-thermometer-plan.md, Task 1, spec 8 to 11), in the fake.
 * Not decided by the Spec, so not asserted: in the fake, a ban a heart lifted or an appeal ended early, and both kinds of ban running at once.
 */
import { describe, expect, test } from 'vitest';
import { buildWorld, testInstance } from '../test-world.tsx';
import type { Fake } from './fake.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/* A duel card of the test's own, as engine/ui/data/fake-duel.acceptance.test.tsx writes one. */
const faceOff = {
  key: 'face-off', name: 'Face Off', alignment: 'salty', rarity: 'legendary', reaches: ['character'], duel: { banDays: 3, restDays: 7 }, lasts: { unit: 'day', count: 2 },
  playPrice: () => 0, validateConfig: () => ({ ok: true, value: {} }), canApply: () => ({ ok: true, value: undefined }),
} as unknown as (typeof testInstance.cards)[number];

/** A character with a post in a thread, so that a page of it carries the character. */
function world() {
  const fake = buildWorld();
  const account = fake.seed.account('Ann', { seasoned: true });
  const who = fake.seed.character(account, 'Pipewrench', 'face');
  const { thread, act } = fake.seed.thread('general', who, 'A thread', 'A post.');
  const mod = fake.seed.staff('clerk', 'Clerk', 'mod');
  fake.signInAs(account);
  return { fake, who, thread, post: act, mod };
}

/** The bar's own ban, ending `ms` from now. */
function barBan({ fake, who, post, mod }: ReturnType<typeof world>, ms: number): void {
  const visit = fake.seed.visit(mod, post);
  const infraction = fake.seed.infraction(visit, { points: 10, band: 'severe' });
  fake.seed.ban(who, fake.now() + ms, { infraction });
}

async function read(fake: Fake, thread: string, who: string) {
  const page = await fake.threadPage(thread, {}, null, []);
  const person = page?.people.find((p) => p.character.id === who);
  expect(person, 'setup: the page carries the character').toBeDefined();
  return person!.character;
}

describe('barFullUntil in the fake', () => {
  test('a character banned from a full bar has barFullUntil equal to its bannedUntil', async () => {
    const w = world();
    barBan(w, HOUR);
    const c = await read(w.fake, w.thread, w.who);
    expect(c.bannedUntil, 'setup: the ban holds').toBe(new Date(w.fake.now() + HOUR).toISOString());
    expect(c.barFullUntil).toBe(c.bannedUntil);
  });

  test('[holds] a character with no ban has no barFullUntil', async () => {
    const w = world();
    const c = await read(w.fake, w.thread, w.who);
    expect(c.bannedUntil, 'setup: no ban').toBeUndefined();
    expect(c.barFullUntil).toBeUndefined();
  });

  test('once the clock passes the ban\'s end, neither barFullUntil nor bannedUntil is there', async () => {
    const w = world();
    barBan(w, HOUR);
    const before = await read(w.fake, w.thread, w.who);
    expect(before.barFullUntil, 'barFullUntil is there while the ban runs').toBe(new Date(w.fake.now() + HOUR).toISOString());
    w.fake.clock.advance(HOUR + 1000);
    const after = await read(w.fake, w.thread, w.who);
    expect(after.bannedUntil).toBeUndefined();
    expect(after.barFullUntil).toBeUndefined();
  });

  test('[holds] a character banned by a settled duel has bannedUntil and no barFullUntil', async () => {
    const fake = buildWorld(undefined, { ...testInstance, cards: [...testInstance.cards, faceOff] });
    const ann = fake.seed.account('Ann', { seasoned: true });
    const bo = fake.seed.account('Bo', { seasoned: true });
    const caster = fake.seed.character(ann, 'Pipewrench', 'face');
    const target = fake.seed.character(bo, 'Spritey', 'heel');
    const { thread } = fake.seed.thread('general', caster, 'A duel', 'A post.');
    const post = fake.seed.post(thread, target, 'A reply.');
    fake.seed.cards(ann, { 'face-off': 1 });
    const start = fake.now();
    fake.seed.settle({ at: start, ledger: [] });
    fake.seed.nextSettlementAt(start + DAY);
    fake.clock.advance(1000);
    fake.signInAs(ann);
    const cast = await fake.playCard('face-off', caster, target, {}, '', 'character', post);
    expect(cast.ok, 'setup: the duel is cast').toBe(true);
    /* The window opens at the next settlement and the one after decides it: the caster earns the less and is banned. */
    fake.clock.advance(start + DAY - fake.now());
    fake.seed.settle({ at: start + DAY, ledger: [] });
    fake.seed.nextSettlementAt(start + 2 * DAY);
    fake.clock.advance(start + 2 * DAY - fake.now());
    fake.seed.settle({ at: start + 2 * DAY, ledger: [{ character: target, reason: 'face.cheered', amount: 100 }] });
    const c = await read(fake, thread, caster);
    expect(c.bannedUntil, 'setup: the duel banned the caster').toBeDefined();
    expect(c.barFullUntil).toBeUndefined();
  });
});
