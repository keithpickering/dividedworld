/**
 * Acceptance (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 6): Cut to Pieces in Divided World, its rules as the instance lists them and its
 * words as the screens read them. The card is found through the instance's lists, so no file of its own is imported.
 */
import { describe, expect, test } from 'vitest';
import { decidePlay, decideSet, playOf, postTarget, staffConfigOf, staffOffers, type CardEffect, type CardRules } from '../../../engine/rules/cards.ts';
import { instanceProblems } from '../../../engine/rules/instance.ts';
import { instanceUiProblems } from '../../../engine/ui/tips/problems.ts';
import { instance } from '../index.ts';
import { instanceUi } from './index.ts';

const KEY = 'cut-to-pieces';
const SOUNDS = ['cutToPieces.blade', 'cutToPieces.burst', 'cutToPieces.click', 'cutToPieces.drop', 'cutToPieces.finish'];
type Settings = typeof instance.settings;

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

const body = (length: number) => 'a'.repeat(length);
const post = (length = 40) => postTarget('p1', 'post', body(length));
const play = (settings: Settings, config: unknown, effects: readonly CardEffect[] = [], length = 40) => decidePlay(card(), settings, post(length), effects, config, '');
function priceOf(settings: Settings, pieces: number, length = 40): number {
  const got = play(settings, { pieces }, [], length);
  expect(got.ok, got.ok ? '' : got.why).toBe(true);
  return got.ok ? got.value.price : Number.NaN;
}

/** The settings with what 24 and 48 pieces are charged changed. */
const charged = (at24: number, at48: number): Settings => ({ ...instance.settings, economy: { ...instance.settings.economy, 'cutToPieces.add24': at24, 'cutToPieces.add48': at48 } });

describe('Cut to Pieces\' rules', () => {
  test('are a rare Salty Move named Cut to Pieces, one to a post, drawing an effect with no author clear', () => {
    const c = card();
    expect(c.name).toBe('Cut to Pieces');
    expect(c.alignment).toBe('salty');
    expect(c.rarity).toBe('rare');
    expect(c.stack ?? 1).toBe(1);
    expect(playOf(c)).toBe('cast');
    expect(c.drawsEffect).toBeDefined();
    expect(c.drawsEffect?.cleared).toBeUndefined();
  });

  test('cut into 12 pieces unless 24 or 48 is chosen, and keep nothing else', () => {
    const c = card();
    for (const given of [{}, undefined, { pieces: 12 }]) expect(c.validateConfig(given)).toEqual({ ok: true, value: { pieces: 12 } });
    for (const pieces of [24, 48]) {
      expect(c.validateConfig({ pieces })).toEqual({ ok: true, value: { pieces } });
      expect(c.validateConfig({ pieces, x: 1 })).toStrictEqual({ ok: true, value: { pieces } });
    }
  });

  test('refuse any other number of pieces', () => {
    const c = card();
    for (const pieces of [13, '24', null, 0, 1, 36, 96, -12, 12.5, Number.NaN, [12]]) expect(c.validateConfig({ pieces }).ok, String(pieces)).toBe(false);
  });

  test('cost nothing to play for 12 pieces, 2.00 for 24 and 6.00 for 48, on a post of any length', () => {
    for (const length of [0, 1, 200, 5000, 100000]) {
      expect([12, 24, 48].map((n) => priceOf(instance.settings, n, length)), `length ${length}`).toEqual([0, 200, 600]);
    }
  });

  test('charge what the two settings say, and quote the larger of them where no size is chosen', () => {
    const changed = charged(100, 900);
    expect([12, 24, 48].map((n) => priceOf(changed, n))).toEqual([0, 100, 900]);
    expect(card().playPrice(instance.settings, post(), {}, [])).toBe(600);
    expect(card().playPrice(changed, post(), {}, [])).toBe(900);
    expect(card().playPrice(charged(700, 300), post(), {}, [])).toBe(700);
  });

  test('are set face down as 12 pieces at no price, whichever size was chosen', () => {
    for (const config of [{}, { pieces: 12 }, { pieces: 24 }, { pieces: 48 }]) {
      const got = decideSet(card(), instance.settings, post(), [], config, instance.cards);
      expect(got.ok, got.ok ? '' : got.why).toBe(true);
      if (got.ok) expect(got.value).toEqual({ price: 0, config: { pieces: 12 } });
    }
    expect(decideSet(card(), instance.settings, post(), [], { pieces: 13 }, instance.cards).ok).toBe(false);
  });

  test('refuse a second on a post that wears a live one, and not one that has ended', () => {
    const worn = (ends?: string): CardEffect => ({ card: KEY, act: 'e1', drawing: true, ...(ends ? { ends } : {}) });
    expect(play(instance.settings, {}).ok).toBe(true);
    expect(play(instance.settings, {}, [worn()]).ok).toBe(false);
    expect(play(instance.settings, { pieces: 48 }, [worn(new Date(Date.now() + 3_600_000).toISOString())]).ok).toBe(false);
    expect(play(instance.settings, {}, [worn(new Date(Date.now() - 3_600_000).toISOString())]).ok).toBe(true);
  });

  test('are offered to a staff persona, which always cuts into 12', () => {
    const c = card();
    expect(staffOffers(c)).toBe(true);
    for (const draw of [0, 0.1, 0.25, 0.49, 0.5, 0.51, 0.75, 0.999999]) {
      const config = staffConfigOf(c, () => draw);
      expect(config, `draw ${draw}`).not.toBeNull();
      expect(c.validateConfig(config), `draw ${draw}`).toEqual({ ok: true, value: { pieces: 12 } });
    }
  });

  test('are read by a model as who cut the post, into how many and when', () => {
    const seen = (config: unknown, by: string | null = 'Sam') => card().seen!({ config, state: null, text: null, covered: null, by, ago: '2 hours ago', amountWords: () => 'some' });
    expect(seen({ pieces: 48 })).toBe('Sam cut this post into 48 pieces, 2 hours ago. Each reader puts it back together, and it stays whole for them.');
    expect(seen({ pieces: 24 })).toBe('Sam cut this post into 24 pieces, 2 hours ago. Each reader puts it back together, and it stays whole for them.');
    for (const config of [{}, null, undefined]) expect(seen(config)).toBe('Sam cut this post into pieces, 2 hours ago. Each reader puts it back together, and it stays whole for them.');
    expect(seen({ pieces: 12 }, null)).toContain('into 12 pieces, 2 hours ago.');
    expect(seen({ pieces: 12 }, null)).not.toMatch(/null|undefined/);
  });

  test('are sold by the machine at 3.00, and leave the instance with no problem', () => {
    card();
    const slots = instance.machine.filter((s) => 'card' in s.item && s.item.card === KEY);
    expect(slots).toHaveLength(1);
    expect(slots[0]!.price).toBe(300);
    expect(instanceProblems(instance)).toEqual([]);
  });
});

describe('Cut to Pieces on the screen', () => {
  test('covers the row, with a cover, an effect and a form, and neither folds, fills, takes over nor leaves it', () => {
    const u = ui();
    expect(u.coversRow).toBe(true);
    expect(u.Cover).toBeDefined();
    expect(u.Effect).toBeDefined();
    expect(u.ConfigForm).toBeDefined();
    expect(u.foldsRow).toBeUndefined();
    expect(u.fillsRow).toBeUndefined();
    expect(u.takeover).toBeFalsy();
    expect(u.leavesRow).toBeUndefined();
  });

  test('says its status, its cue and its tagline, and names its five sounds', () => {
    const u = ui();
    expect(u.status).toBe('In pieces');
    expect(u.cue).toEqual({ words: 'Put it back together!', gesture: 'catch' });
    expect(u.art.tagline).toBe('Some assembly required.');
    expect(u.sounds).toEqual(SOUNDS);
  });

  test('says on its face, in its facts and in its effect what it does', () => {
    const u = ui();
    const s = instance.settings;
    expect(typeof u.summary === 'function' ? u.summary(s) : u.summary).toBe('Cuts a post into 12, 24 or 48 pieces. Each reader has to put it back together to read it.');
    expect(u.lasts?.(s)).toBe('Until each reader puts it back together');
    expect(u.setNote).toBe('A set one is always cut into 12 pieces.');
    expect(u.extra?.(s)).toBe('24 pieces +2.00, 48 pieces +6.00');
    expect(u.effect(s)).toBe('Cuts the post, side panel and all, into a jigsaw. Each reader puts it back together, and then it stays whole for them on every device. Until then they can\'t read it, react to it, quote it or edit it, even if they wrote it. A long post is cut from its top part only. The pieces can also be placed with the keyboard or with buttons, by their shapes and words.');
  });

  test('says the extra Aura the settings charge', () => {
    expect(ui().extra?.(charged(100, 900))).toBe('24 pieces +1.00, 48 pieces +9.00');
  });

  test('takes its place among the rows\' layers, and leaves the screens with no problem', () => {
    ui();
    const order = instanceUi.rowOrder ?? [];
    expect(order).toEqual(['tune-it-out', 'its-curtains', KEY, 'hot-box', 'adflock']);
    expect(instanceUiProblems(instanceUi, instance)).toEqual([]);
  });
});
