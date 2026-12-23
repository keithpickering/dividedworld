/**
 * Acceptance: docs/plans/2026-12-22-plural-item-names-plan.md, Task 1. The log speaks of a gear that is a pair as a pair,
 * when it is found and when an admin gives it.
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

const w = wordsFor({
  ...testInstance,
  gear: [
    { key: 'shades', name: 'Shades', line: 'Indoors, at night.', rarity: 'common', pair: true },
    { key: 'band', name: 'Headband', line: 'Holds a thought.', rarity: 'common' },
  ],
});

type Entry = LogData['log']['cosmetics'][number];
const blank: Entry = { kind: 'found', id: 'e1', at, character: null, outcome: null, item: null, text: null, copies: null, trophy: null, name: null, by: null, byName: null, season: null, place: null, line: null, toName: null };
const said = (entry: Partial<Entry>): string => {
  const rows = logRows(data({ log: { ...empty, cosmetics: [{ ...blank, ...entry }] } }), w, 600, null);
  expect(rows).toHaveLength(1);
  return text(rows[0]!);
};
const found = (item: string) => said({ kind: 'found', outcome: 'gear', item, character: 'p' });
const granted = (item: string, copies: number, character: string | null) => said({ kind: 'granted', item, copies, character });

describe('a gear spoken of as a pair, in the log', () => {
  test('found: "a pair of Shades"', () => {
    expect(found('shades')).toBe('Something happened to Pipewrench: you found a pair of Shades (common gear).');
  });

  test('granted, one copy: "a pair of Shades"', () => {
    expect(granted('shades', 1, null)).toBe('An admin gave you a pair of Shades.');
  });

  test('granted, three copies through a character: "3 pairs of Shades"', () => {
    expect(granted('shades', 3, 'p')).toBe('An admin gave you 3 pairs of Shades, through Pipewrench.');
  });
});

describe('a gear without the setting, in the log', () => {
  test('[holds] found: "a Headband"', () => {
    expect(found('band')).toBe('Something happened to Pipewrench: you found a Headband (common gear).');
  });

  test('[holds] granted, one copy: "a Headband"', () => {
    expect(granted('band', 1, null)).toBe('An admin gave you a Headband.');
  });

  test('[holds] granted, three copies through a character: "3 Headbands"', () => {
    expect(granted('band', 3, 'p')).toBe('An admin gave you 3 Headbands, through Pipewrench.');
  });
});
