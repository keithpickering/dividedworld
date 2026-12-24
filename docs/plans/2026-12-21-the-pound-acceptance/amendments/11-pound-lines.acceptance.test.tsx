/**
 * Acceptance (docs/plans/2026-12-21-the-pound-plan.md, Task 13): what the log says of the Pound's rows. Each row's words are its heading and its details together, and a
 * price may be said in the words or in the row's Aura figure.
 */
import { describe, expect, test } from 'vitest';
import type { LetterRow, Log, PoundRow } from '../data/api.ts';
import { testInstance } from '../test-world.tsx';
import { logRows, type LogData, type LogRow, type Words } from './lines.ts';

const empty: Log = { infractions: [], bans: [], groupMoves: [], reports: [], appeals: [], settlements: [], wallet: [], cards: [], packs: [], playsOnMine: [], writes: [], saves: [], setEnds: [], caught: [], ended: [], cosmetics: [], falls: [], before: null };
const words: Words = {
  instance: testInstance,
  ui: { reasonWords: (r) => r, quadrantLabels: { excitedNegative: 'Heat', excitedPositive: 'Hype', boredNegative: 'Groan', calmPositive: 'Calm' }, cards: [], copy: { siteName: '', siteTagline: '', roleWord: 'The Boss', staffWord: 'The staff', gameWord: 'the game', staffBoardTag: '', stickyPrefix: '', adminStaffPins: '', adminUnpin: '', adminUnpinRefused: '', shopName: 'Shop', tradingPostName: 'Trading Post', marketName: 'Market', reducedMotionCard: '' }, packs: {} },
  postsPerPage: 20,
  economy: {},
  now: Date.parse('2026-11-30T00:00:00.000Z'),
};
const rowsOf = (over: Partial<Log>): readonly LogRow[] => {
  const data: LogData = { log: { ...empty, ...over }, mine: [], estimate: null, standings: {}, season: null, turns: [], nextSettlement: null, acts: new Map(), names: new Map(), titles: new Map(), states: new Map() };
  return logRows(data, words, 600, null);
};
const said = (row: LogRow) => `${row.what} ${row.details.map((d) => (typeof d === 'string' ? d : d.text)).join('')}`.replace(/[‘’]/gu, "'").replace(/\s+/gu, ' ');
const rowSaying = (rows: readonly LogRow[], sentence: string) => {
  const found = rows.filter((r) => said(r).includes(sentence));
  expect(found, `one row says ${sentence}; the rows say ${JSON.stringify(rows.map(said))}`).toHaveLength(1);
  return found[0]!;
};

const pound = (kind: PoundRow['kind'], why: PoundRow['why'] = null): PoundRow => ({ act: null, kind, character: 'c1', name: 'Spritey', at: '2026-11-02T12:00:00.000Z', why });
const letter = (outcome: LetterRow['outcome'], price: number, refunded: boolean): LetterRow => ({
  letter: 'l1', character: 'c1', name: 'Spritey', class: 'heel', price, at: '2026-11-02T12:00:00.000Z', closesAt: '2026-11-03T12:00:00.000Z',
  ruledAt: outcome === 'waiting' ? null : '2026-11-03T13:00:00.000Z', outcome, refunded,
});

describe('what became of a character given up', () => {
  test.each([
    ['gaveUp', null, 'You gave up Spritey.'],
    ['tookBack', null, 'You took back Spritey.'],
    ['reclaimWaits', null, 'You asked for Spritey back. You get it if nobody is chosen when its file closes.'],
    ['reclaimDropped', 'chosen', "Spritey didn't come back: somebody was chosen for it."],
    ['reclaimDropped', 'full', "Spritey didn't come back: your roster was full."],
    ['adopted', null, 'Spritey was adopted.'],
  ] as const)('%s %s', (kind, why, sentence) => {
    rowSaying(rowsOf({ pound: [pound(kind, why)] }), sentence);
  });
});

describe('the letters a player wrote', () => {
  test.each([
    ['waiting', false, 'You wrote a letter for Spritey.'],
    ['chosen', false, "Your letter for Spritey was chosen. It became yours, as Heel."],
    ['notChosen', false, "Your letter for Spritey wasn't chosen."],
  ] as const)('%s, with the price paid', (outcome, refunded, sentence) => {
    const row = rowSaying(rowsOf({ letters: [letter(outcome, 70, refunded)] }), sentence);
    expect(said(row).includes('0.70') || row.aura === -70, `the price paid: ${said(row)} (aura ${row.aura})`).toBe(true);
  });

  test.each([
    ['setAside', "Your letter for Spritey was set aside: you couldn't take on a character when the ruling came."],
    ['unruled', 'The file on Spritey closed without a ruling.'],
  ] as const)('%s, with the price that came back', (outcome, sentence) => {
    const row = rowSaying(rowsOf({ letters: [letter(outcome, 90, true)] }), sentence);
    expect(said(row).includes('0.90') || row.aura === 90, `the price that came back: ${said(row)} (aura ${row.aura})`).toBe(true);
  });
});
