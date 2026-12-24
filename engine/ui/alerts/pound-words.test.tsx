/** The builder's tests of the Alerts words for the Pound's rulings (the Pound's plan, Task 13). */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Act, Alert } from '../data/api.ts';
import { plainText, wordsFor, type WordsContext } from './words.ts';

const mode = vi.hoisted(() => ({ where: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return mode.where; } }));
beforeEach(() => { mode.where = 'dev'; });

const AT = '2026-11-02T09:41:00.000Z';
const ruled = { id: 'r', character: 'j', kind: 'placement', thread: 'tp', targetActId: 'g', seq: 4, createdAt: AT, payload: {}, currentPayload: {}, editedAt: null, shownEditedAt: null } as unknown as Act;
const ctx = { instance: { cards: [] }, ui: { copy: {} }, acts: new Map([['r', ruled]]), reading: null, startedBy: new Map(), perPage: 20, newestSettlement: null } as unknown as WordsContext;
const row = (sub: string, name: string | null = 'Spritey'): Alert => ({ kind: 'ruling', sub, act: 'r', character: 'c1', at: AT, thread: 'tp', name, title: 'The Pound', count: null });
const said = (sub: string, name?: string | null) => { const s = wordsFor(row(sub, name), ctx); return { line: plainText(s.line), detail: plainText(s.detail), ways: s.ways, who: s.who }; };
const MINE = [{ text: 'Open My characters', to: '/characters' }];
const LOG = [{ text: 'Open My log', to: '/log' }];
const RULING = [{ text: 'Go to the post', to: '/t/tp?page=1#post-4' }];

describe('the words of the Pound\'s rulings', () => {
  test.each([
    ['letterChosen', 'Your letter for Spritey was chosen', 'Spritey is yours now.', MINE],
    ['letterNotChosen', "Your letter for Spritey wasn't chosen", 'In The Pound.', RULING],
    ['letterRefunded', 'Your letter for Spritey was refunded', 'The log says why.', LOG],
    ['reclaimLanded', 'Spritey is back', 'Nobody was chosen when the file closed.', MINE],
    ['reclaimDropped', "Spritey didn't come back", 'The log says why.', LOG],
    ['adopted', 'Spritey was adopted', 'In The Pound.', RULING],
  ] as const)('%s', (sub, line, detail, ways) => {
    expect(said(sub)).toEqual({ line, detail, ways, who: 'Spritey' });
  });
  test.each([
    ['letterChosen', 'Your letter for a character was chosen'],
    ['reclaimLanded', 'A character is back'],
    ['adopted', 'A character was adopted'],
  ] as const)('%s with no name still reads', (sub, line) => {
    expect(said(sub, null).line).toBe(line);
  });
  test('a deployed build keeps the generic ruling words', () => {
    mode.where = 'deployed';
    expect(said('letterChosen').line).toBe('A ruling landed on Spritey');
  });
});
