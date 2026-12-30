/** barFullUntil in the fake with both kinds of ban running at once: the bar's end, whichever of the two ends later. The rest is bar-full.acceptance.test.tsx's. */
import { describe, expect, test } from 'vitest';
import { buildWorld, testInstance } from '../test-world.tsx';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const faceOff = {
  key: 'face-off', name: 'Face Off', alignment: 'salty', rarity: 'legendary', reaches: ['character'], duel: { banDays: 3, restDays: 7 }, lasts: { unit: 'day', count: 2 },
  playPrice: () => 0, validateConfig: () => ({ ok: true, value: {} }), canApply: () => ({ ok: true, value: undefined }),
} as unknown as (typeof testInstance.cards)[number];

describe('barFullUntil in the fake with a play\'s ban and the bar\'s running', () => {
  test.each([['shorter', HOUR], ['longer', 30 * DAY]])('is the bar\'s end when that is the %s of the two', async (_which, barMs) => {
    const fake = buildWorld(undefined, { ...testInstance, cards: [...testInstance.cards, faceOff] });
    const ann = fake.seed.account('Ann', { seasoned: true });
    const bo = fake.seed.account('Bo', { seasoned: true });
    const caster = fake.seed.character(ann, 'Pipewrench', 'face');
    const target = fake.seed.character(bo, 'Spritey', 'heel');
    const { thread, act } = fake.seed.thread('general', caster, 'A duel', 'A post.');
    const post = fake.seed.post(thread, target, 'A reply.');
    fake.seed.cards(ann, { 'face-off': 1 });
    const start = fake.now();
    fake.seed.settle({ at: start, ledger: [] });
    fake.seed.nextSettlementAt(start + DAY);
    fake.clock.advance(1000);
    fake.signInAs(ann);
    const cast = await fake.playCard('face-off', caster, target, {}, '', 'character', post);
    expect(cast.ok, 'setup: the duel is cast').toBe(true);
    fake.clock.advance(start + DAY - fake.now());
    fake.seed.settle({ at: start + DAY, ledger: [] });
    fake.seed.nextSettlementAt(start + 2 * DAY);
    fake.clock.advance(start + 2 * DAY - fake.now());
    fake.seed.settle({ at: start + 2 * DAY, ledger: [{ character: target, reason: 'face.cheered', amount: 100 }] });
    const mod = fake.seed.staff('clerk', 'Clerk', 'mod');
    const visit = fake.seed.visit(mod, act);
    const infraction = fake.seed.infraction(visit, { points: 10, band: 'severe' });
    const barEnd = fake.now() + barMs;
    fake.seed.ban(caster, barEnd, { infraction });
    const c = (await fake.threadPage(thread, {}, null, []))!.people.find((p) => p.character.id === caster)!.character;
    const later = Date.parse(c.bannedUntil!);
    expect(barMs === HOUR ? later > barEnd : later === barEnd, 'setup: the two ends are ordered as named').toBe(true);
    expect(c.barFullUntil).toBe(new Date(barEnd).toISOString());
  });
});
