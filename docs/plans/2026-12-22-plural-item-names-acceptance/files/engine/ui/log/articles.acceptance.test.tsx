/**
 * Acceptance: docs/plans/2026-12-22-plural-item-names-plan.md, Task 2. The log's article before a card's name suits it,
 * and a card the instance cannot name is "a card".
 */
import { describe, expect, test } from 'vitest';
import { testInstance } from '../test-world.tsx';
import { logRows, type LogData, type Words } from './lines.ts';

const empty: LogData['log'] = { infractions: [], bans: [], groupMoves: [], reports: [], appeals: [], settlements: [], wallet: [], cards: [], packs: [], playsOnMine: [], writes: [], saves: [], setEnds: [], caught: [], ended: [], cosmetics: [], falls: [], before: null };
const at = '2026-10-30T10:00:00.000Z';
const mine: LogData['mine'] = [{ id: 'p', name: 'Pipewrench', pronouns: testInstance.settings.pronouns, class: 'heel', classSince: '2026-10-01T00:00:00.000Z', classShownAt: null, classDueAt: null, turnOpensAt: null, debutedAt: '2026-10-01T00:00:00.000Z', retiredAt: null, pendingTurn: null, presenceHidden: false }];
const data = (over: Partial<LogData>): LogData => ({
  log: empty, mine, estimate: null, standings: {}, season: null, turns: [], nextSettlement: null, acts: new Map(), names: new Map(), titles: new Map(), states: new Map(), ...over,
});
const wordsFor = (instance: Words['instance']): Words => ({
  instance,
  ui: { reasonWords: (r) => r, quadrantLabels: { excitedNegative: 'Heat', excitedPositive: 'Hype', boredNegative: 'Groan', calmPositive: 'Calm' }, cards: [], copy: { siteName: '', siteTagline: '', roleWord: 'The Boss', staffWord: 'The staff', gameWord: 'the game', staffBoardTag: '', stickyPrefix: 'Sticky:', adminStaffPins: '', adminUnpin: '', adminUnpinRefused: '', shopName: 'Shop', tradingPostName: 'Trading Post', marketName: 'Market', reducedMotionCard: '' }, packs: {} },
  postsPerPage: 20,
  economy: {},
  now: Date.parse('2026-11-30T00:00:00.000Z'),
});
const text = (row: { readonly details: readonly (string | { readonly text: string })[] }) => row.details.map((d) => (typeof d === 'string' ? d : d.text)).join('');

const card = (key: string, name: string) => ({ ...testInstance.cards[0]!, key, name });
const w = wordsFor({ ...testInstance, cards: [...testInstance.cards, card('autocorrect', 'Autocorrect'), card('overreaction', 'Overreaction'), card('buzzkill', 'Buzzkill')] });

/** A card a player's set card caught, where the spring's Act is not among the loaded Acts. */
const caught = (key: string): string => {
  const rows = logRows(data({ log: { ...empty, cards: [{ card: key, kind: 'caught', act: 'sp', price: 0, at }] } }), w, 600, null);
  expect(rows).toHaveLength(1);
  return text(rows[0]!);
};

type Act = LogData['acts'] extends ReadonlyMap<string, infer A> ? A : never;
const act = (id: string, kind: Act['kind'], over: Partial<Act> = {}): Act =>
  ({ id, kind, character: 'p', thread: 'th', targetActId: null, seq: null, createdAt: at, payload: {}, currentPayload: {}, editedAt: null, shownEditedAt: null, ...over });

/** The row of a play on a post that another card ended early. */
const cutShort = (by: string): string => {
  const acts = [
    act('post3', 'post', { seq: 3 }),
    act('k1', 'card', { targetActId: 'post3', payload: { card: 'whoops' } }),
    act('k2', 'card', { targetActId: 'post3', createdAt: '2026-10-30T11:00:00.000Z', payload: { card: by, cut: { play: 'k1', card: 'whoops' } } }),
  ];
  const log = { ...empty, cards: [{ card: 'whoops', kind: 'played' as const, act: 'k1', price: 0, at }] };
  const row = logRows(data({ log, acts: new Map(acts.map((a) => [a.id, a])) }), w, 600, null).find((r) => r.kind === 'gimmickEnded');
  expect(row).toBeDefined();
  return text(row!);
};

describe('a caught card whose spring is not loaded', () => {
  test('"an Autocorrect"', () => {
    expect(caught('autocorrect')).toBe('A card set face down caught an Autocorrect; it went to your hand.');
  });

  test('[holds] "a Whoops!"', () => {
    expect(caught('whoops')).toBe('A card set face down caught a Whoops!; it went to your hand.');
  });

  test('a card the instance does not have is "a card"', () => {
    expect(caught('nosuchcard')).toBe('A card set face down caught a card; it went to your hand.');
  });
});

describe('a play another card ended early', () => {
  test('"An Overreaction ended it early."', () => {
    expect(cutShort('overreaction')).toMatch(/\. An Overreaction ended it early\.$/u);
  });

  test('[holds] "A Buzzkill ended it early."', () => {
    expect(cutShort('buzzkill')).toMatch(/\. A Buzzkill ended it early\.$/u);
  });

  test('a card the instance does not have: "A card ended it early."', () => {
    expect(cutShort('nosuchcard')).toMatch(/\. A card ended it early\.$/u);
  });
});
