/**
 * Acceptance (docs/plans/2027-01-01-deplatformer-plan.md, Task 11): Deplatformer in Divided World, its rules as the instance lists them and its words as the
 * screens read them. The card is found through the instance's lists, so no file of its own is imported. A straight or a typeset apostrophe will do.
 */
import { describe, expect, test } from 'vitest';
import { decidePlay, decideSet, playOf, postTarget, staffConfigOf, staffOffers, type CardEffect, type CardRules } from '../../../engine/rules/cards.ts';
import { instanceProblems } from '../../../engine/rules/instance.ts';
import { instanceUiProblems } from '../../../engine/ui/tips/problems.ts';
import { instance } from '../index.ts';
import { instanceUi } from './index.ts';

const KEY = 'deplatformer';
const SOUNDS = ['jump', 'land', 'step', 'fall', 'flop', 'slip', 'hose', 'get', 'send', 'away', 'bell', 'chair', 'squash', 'shove', 'star', 'rise', 'gears', 'fanfare'].map((s) => `deplatformer.${s}`);
type Settings = typeof instance.settings;
const straight = (s: string | undefined) => s?.replace(/’/g, '\'');

function card(): CardRules {
  const found = instance.cards.find((c) => c.key === KEY);
  expect(found, `${KEY} is in instance.cards`).toBeDefined();
  return found!;
}
function ui() {
  const found = instanceUi.cards?.find((c) => c.key === KEY);
  expect(found, `${KEY} is in instanceUi.cards`).toBeDefined();
  return found!;
}

const post = (length = 40, author?: string) => postTarget('p1', 'post', 'a'.repeat(length), undefined, undefined, author);
const play = (settings: Settings, effects: readonly CardEffect[] = [], length = 40) => decidePlay(card(), settings, post(length), effects, {}, '');
function priceOf(settings: Settings, length: number): number {
  const got = play(settings, [], length);
  expect(got.ok, got.ok ? '' : got.why).toBe(true);
  return got.ok ? got.value.price : Number.NaN;
}
const economy = (changed: Record<string, number>): Settings => ({ ...instance.settings, economy: { ...instance.settings.economy, ...changed } });
const changed = () => economy({ 'deplatformer.perLength': 10, 'deplatformer.lengthStep': 100, 'deplatformer.mostAdded': 30 });

describe('Deplatformer\'s rules', () => {
  test('are a legendary Pepperoni Move named DEPLATFORMER, seeded, one to a post, drawing an effect with no author clear and no end', () => {
    const c = card();
    expect(c.name).toBe('DEPLATFORMER');
    expect(c.alignment).toBe('pepperoni');
    expect(c.rarity).toBe('legendary');
    expect(c.seeded).toBe(true);
    expect(c.stack ?? 1).toBe(1);
    expect(playOf(c)).toBe('cast');
    expect(c.drawsEffect).toBeDefined();
    expect(c.drawsEffect?.cleared).toBeUndefined();
    expect(c.lasts).toBeUndefined();
  });

  test('keep no configuration, whatever is given: the seed is the server\'s', () => {
    const c = card();
    for (const given of [{}, undefined, { seed: 4, x: 1 }]) expect(c.validateConfig(given)).toStrictEqual({ ok: true, value: {} });
  });

  test('cost more for a longer post: 0.25 for each 500 characters, up to 2.00', () => {
    card();
    for (const [length, price] of [[0, 0], [499, 0], [500, 25], [999, 25], [1000, 50], [4000, 200], [100000, 200]] as const) {
      expect(priceOf(instance.settings, length), `length ${length}`).toBe(price);
    }
  });

  test('charge what Deplatformer\'s own three settings say', () => {
    card();
    for (const [length, price] of [[99, 0], [100, 10], [1000, 30]] as const) expect(priceOf(changed(), length), `length ${length}`).toBe(price);
  });

  test('take no notice of Whoops!\'s setting', () => {
    card();
    expect(priceOf(economy({ 'whoops.perLength': 999 }), 1000)).toBe(50);
  });

  test('are set face down at no price with no configuration, on a post of any length', () => {
    for (const length of [0, 40, 1000, 100000]) {
      const got = decideSet(card(), instance.settings, post(length), [], {}, instance.cards);
      expect(got.ok, got.ok ? '' : got.why).toBe(true);
      if (got.ok) expect(got.value).toEqual({ price: 0, config: {} });
    }
  });

  test('land on the player\'s own post', () => {
    const got = decidePlay(card(), instance.settings, post(40, 'c1'), [], {}, '', { caster: 'c1' });
    expect(got.ok, got.ok ? '' : got.why).toBe(true);
  });

  test('refuse a second on a post that wears a live one, and not one that has ended', () => {
    const worn = (ends?: string): CardEffect => ({ card: KEY, act: 'e1', drawing: true, ...(ends ? { ends } : {}) });
    expect(play(instance.settings).ok).toBe(true);
    expect(play(instance.settings, [worn()]).ok).toBe(false);
    expect(play(instance.settings, [worn(new Date(Date.now() - 3_600_000).toISOString())]).ok).toBe(true);
  });

  test('are offered to a staff persona, which gives no configuration and has no options of its own', () => {
    const c = card();
    expect(staffOffers(c)).toBe(true);
    expect(staffConfigOf(c, () => 0.5)).toStrictEqual({});
    expect(c.staffOptions).toBeUndefined();
  });

  test('are read by a model as who made the post a tower and when', () => {
    const seen = (by: string | null) => straight(card().seen!({ config: {}, state: null, text: null, covered: null, by, ago: '2 hours ago', amountWords: () => 'some' }));
    expect(seen('Sam')).toBe('Sam turned this post into a tower, 2 hours ago. Each reader climbs it once, and it stays open for them.');
    expect(seen(null)).toBe('Someone turned this post into a tower, 2 hours ago. Each reader climbs it once, and it stays open for them.');
  });

  test('are sold by the machine at 5.00, and leave the instance with no problem', () => {
    card();
    const slots = instance.machine.filter((s) => 'card' in s.item && s.item.card === KEY);
    expect(slots).toHaveLength(1);
    expect(slots[0]!.price).toBe(500);
    expect(instanceProblems(instance)).toEqual([]);
  });
});

describe('Deplatformer on the screen', () => {
  test('covers the row, with a cover and an effect and no form, and neither folds, fills, takes over nor leaves it', () => {
    const u = ui();
    expect(u.coversRow).toBe(true);
    expect(u.Cover).toBeDefined();
    expect(u.Effect).toBeDefined();
    expect(u.ConfigForm).toBeUndefined();
    expect(u.foldsRow).toBeUndefined();
    expect(u.fillsRow).toBeUndefined();
    expect(u.takeover).toBeFalsy();
    expect(u.leavesRow).toBeUndefined();
  });

  test('says its status, its cue and its tagline, and names its eighteen sounds, all but the tune', () => {
    const u = ui();
    expect(u.status).toBe('Deplatformed');
    expect(u.cue).toEqual({ words: 'Get to the top!', gesture: 'tap' });
    expect(u.art.tagline).toBe('Read it and leap.');
    expect(u.sounds).toEqual(SOUNDS);
  });

  test('says on its face, in its facts and in its effect what it does', () => {
    const u = ui();
    const s = instance.settings;
    expect(straight(typeof u.summary === 'function' ? u.summary(s) : u.summary)).toBe('Turns a post into a tower. Each reader has to climb to the star to read it.');
    expect(straight(u.lasts?.(s))).toBe('Until each reader reaches the star');
    expect(u.setNote).toBeUndefined();
    expect(straight(u.effect?.(s))).toBe('Turns the post into a tower to climb, built out of its own words. Each reader who reaches the star at the top can read the post, on every device, from then on. Until then they can\'t read it, react to it, quote it or edit it, even if they wrote it. There are reactions on the way up: touch one and it\'s left on the post 5 seconds later, unless it\'s let go or knocked loose first. A longer post is a taller tower. The tower can also be climbed in words, with the keyboard or with buttons.');
  });

  test('says the extra Aura a long post costs, as the settings have it', () => {
    const u = ui();
    expect(u.extra?.(instance.settings)).toBe('Long post, +0.25 per 500 characters');
    expect(u.extra?.(changed())).toBe('Long post, +0.10 per 100 characters');
  });

  test('takes its place among the rows\' layers, and leaves the screens with no problem', () => {
    ui();
    expect(instanceUi.rowOrder).toEqual(['tune-it-out', 'its-curtains', 'cut-to-pieces', KEY, 'hot-box', 'adflock']);
    expect(instanceUiProblems(instanceUi, instance)).toEqual([]);
  });
});
