/** The builder's tests of the Pound's lines in the log, the conduct line of a post whose character moved (#2457 F1) and the Acts both need. */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Act, ConductLogRow, LetterRow, Log, MyCharacter, PoundRow, WalletEvent } from '../data/api.ts';
import { screen, waitFor } from '@testing-library/react';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { Log as LogScreenPart } from './Log.tsx';
import { actsNamed, logRows, type LogData, type LogRow, type Words } from './lines.ts';

const mode = vi.hoisted(() => ({ where: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return mode.where; } }));
beforeEach(() => { mode.where = 'dev'; });

const empty: Log = { infractions: [], bans: [], groupMoves: [], reports: [], appeals: [], settlements: [], wallet: [], cards: [], packs: [], playsOnMine: [], writes: [], saves: [], setEnds: [], caught: [], ended: [], cosmetics: [], falls: [], before: null };
const words: Words = {
  instance: testInstance,
  ui: { reasonWords: (r) => r, quadrantLabels: { excitedNegative: 'Heat', excitedPositive: 'Hype', boredNegative: 'Groan', calmPositive: 'Calm' }, cards: [], copy: { siteName: '', siteTagline: '', roleWord: 'The Boss', staffWord: 'The staff', gameWord: 'the game', staffBoardTag: '', stickyPrefix: '', adminStaffPins: '', adminUnpin: '', adminUnpinRefused: '', shopName: 'Shop', tradingPostName: 'Trading Post', marketName: 'Market', reducedMotionCard: '' }, packs: {} },
  postsPerPage: 20,
  economy: {},
  now: Date.parse('2026-11-30T00:00:00.000Z'),
};
const char = (id: string, name: string): MyCharacter => ({ id, name } as unknown as MyCharacter);
const data = (over: Partial<LogData> & { readonly rows?: Partial<Log> }): LogData => ({
  mine: [], estimate: null, standings: {}, season: null, turns: [], nextSettlement: null, acts: new Map(), names: new Map(), titles: new Map(), states: new Map(), ...over, log: { ...empty, ...over.rows },
});
const rows = (d: LogData, tab: string | null = null, cap = 600): readonly LogRow[] => logRows(d, words, cap, tab);
const text = (r: LogRow) => r.details.map((s) => (typeof s === 'string' ? s : s.text)).join('');
const act = (id: string, o: Partial<Act> = {}): Act => ({ id, character: 'c1', kind: 'give_up', thread: 'tp', targetActId: null, seq: 3, createdAt: '2026-11-02T12:00:00.000Z', payload: {}, ...o } as unknown as Act);

const AT = '2026-11-02T12:00:00.000Z';
const pound = (kind: PoundRow['kind'], o: Partial<PoundRow> = {}): PoundRow => ({ act: null, kind, character: 'c1', name: 'Spritey', at: AT, why: null, ...o });
const letter = (outcome: LetterRow['outcome'], o: Partial<LetterRow> = {}): LetterRow => ({
  letter: 'l1', character: 'c1', name: 'Spritey', class: 'heel', price: 70, at: AT, closesAt: '2026-11-03T12:00:00.000Z', ruledAt: outcome === 'waiting' ? null : '2026-11-03T13:00:00.000Z', outcome, refunded: false, ...o,
});
const paid: WalletEvent = { settlement: null, kind: 'letter', change: -70, overflow: 0, floored: 0, balanceAfter: 430, ref: 'l1', at: AT };
const back: WalletEvent = { settlement: null, kind: 'refund', change: 70, overflow: 0, floored: 0, balanceAfter: 600, ref: 'l1', at: '2026-11-03T13:00:00.000Z' };

describe('the pound rows', () => {
  test('a row links its character to its Act in the Pound thread where the Act was read', () => {
    const [row] = rows(data({ rows: { pound: [pound('gaveUp', { act: 'a1' })] }, acts: new Map([['a1', act('a1', { seq: 23 })]]) }));
    expect(row!.details).toEqual(['You gave up ', { text: 'Spritey', href: '/t/tp?page=2#post-23' }, '.']);
    expect(row).toMatchObject({ kind: 'pound', at: AT, aura: 0, wallet: null });
  });
  test('an Act with no number yet links the thread, and one not read leaves plain words', () => {
    const [linked] = rows(data({ rows: { pound: [pound('adopted', { act: 'a1' })] }, acts: new Map([['a1', act('a1', { seq: null })]]) }));
    expect(linked!.details).toEqual([{ text: 'Spritey', href: '/t/tp?page=1' }, ' was adopted.']);
    const [bare] = rows(data({ rows: { pound: [pound('tookBack', { act: 'gone' })] } }));
    expect(bare!.details).toEqual(['You took back ', 'Spritey', '.']);
  });
  test('a dropped take-back with no cause says only that it did not come back', () => {
    expect(text(rows(data({ rows: { pound: [pound('reclaimDropped')] } }))[0]!)).toBe("Spritey didn't come back.");
  });
  test('sits in the tab of the character the player holds now, and one they no longer hold in every tab', () => {
    const d = data({ mine: [char('c1', 'Spritey'), char('c2', 'Quill')], rows: { pound: [pound('gaveUp'), pound('adopted', { character: 'c9', name: 'Gone' })] } });
    expect(rows(d, 'c1').map((r) => r.characters)).toEqual([['c1'], []]);
    expect(rows(d, 'c2').map(text)).toEqual(['Gone was adopted.']);
    expect(rows(d, null)).toHaveLength(2);
  });
  test('has no line in a deployed build', () => {
    mode.where = 'deployed';
    expect(rows(data({ rows: { pound: [pound('gaveUp')], letters: [letter('chosen')] } }))).toEqual([]);
  });
});

describe('the letter rows', () => {
  test('a waiting letter is one row, the price taken and the wallet after it', () => {
    const all = rows(data({ rows: { letters: [letter('waiting')], wallet: [paid] } }));
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ kind: 'letter', at: AT, aura: -70, wallet: 430 });
    expect(text(all[0]!)).toBe('You wrote a letter for Spritey.');
  });
  test('a ruled letter is two rows, the outcome at its ruling and newest first, with distinct keys', () => {
    const all = rows(data({ rows: { letters: [letter('chosen')], wallet: [paid] } }));
    expect(all.map((r) => [r.at, r.aura, r.wallet, text(r)])).toEqual([
      ['2026-11-03T13:00:00.000Z', 0, null, "Your letter for Spritey was chosen. It became yours, as Heel. You paid 0.70 Aura."],
      [AT, -70, 430, 'You wrote a letter for Spritey.'],
    ]);
    expect(new Set(all.map((r) => r.key)).size).toBe(2);
  });
  test('a refunded letter says the price came back, adds it, and says what the cap held back', () => {
    const [plainBack] = rows(data({ rows: { letters: [letter('setAside', { refunded: true })], wallet: [paid, back] } }));
    expect(text(plainBack!)).toBe("Your letter for Spritey was set aside: you couldn't take on a character when the ruling came. Your letter's price came back.");
    expect(plainBack).toMatchObject({ aura: 70, wallet: 600 });
    const [capped] = rows(data({ rows: { letters: [letter('unruled', { refunded: true })], wallet: [{ ...back, overflow: 40 }] } }));
    expect(text(capped!)).toBe("The file on Spritey closed without a ruling. Your letter's price came back. Your wallet holds at most 6.00, so 0.40 of this was not added.");
  });
  test('a refund or price event of another letter is not this one\'s', () => {
    const all = rows(data({ rows: { letters: [letter('unruled', { refunded: true })], wallet: [{ ...paid, ref: 'l2' }, { ...back, ref: 'l2' }] } }));
    expect(all.map((r) => r.wallet)).toEqual([null, null]);
  });
  test('a letter not chosen keeps its price', () => {
    expect(text(rows(data({ rows: { letters: [letter('notChosen')] } }))[0]!)).toBe("Your letter for Spritey wasn't chosen. You paid 0.70 Aura.");
  });
});

test('actsNamed names the Acts the pound rows hold, and nothing for a row with none', () => {
  expect(actsNamed({ ...empty, pound: [pound('gaveUp', { act: 'a1' }), pound('reclaimWaits')] }, null, [])).toEqual(['a1']);
});

describe('the conduct line of a post whose character moved', () => {
  const at = '2026-10-30T08:17:00.000Z';
  const conductRow = (outcome: ConductLogRow['outcome']): ConductLogRow => ({ decision: 1, outcome, versionAct: 'v1', post: 'p1', thread: 't1', at } as ConductLogRow);
  const said = (outcome: ConductLogRow['outcome'], character: string | null, real: readonly string[] | undefined, mine = [char('mine', 'Pipewrench')]) =>
    text(rows(data({ mine, conduct: [conductRow(outcome)], acts: new Map([['v1', act('v1', { character, kind: 'post' })]]), ...(real ? { conductAuthors: new Set(real) } : {}) }))[0]!);
  const HID = 'An admin hid your post in a thread (code of conduct)';
  const MAIL = ' An admin may have emailed you the details.';

  test('a character known to be somebody else\'s says only an admin can bring it back', () => {
    for (const outcome of ['hide', 'hideUntilEdited'] as const) expect(said(outcome, 'gone', ['gone'])).toBe(`${HID}. Only an admin can bring it back.${MAIL}`);
  });
  test('a character still the player\'s says it is hidden until edited, as before', () => {
    expect(said('hideUntilEdited', 'mine', ['mine'])).toBe(`${HID} until you edit it.${MAIL}`);
    expect(said('hide', 'mine', ['mine'])).toBe(`${HID}.${MAIL}`);
  });
  test('a character waiting in the Pound says it must come back before the edit', () => {
    const waiting = { ...char('mine', 'Pipewrench'), inPoundSince: at } as MyCharacter;
    expect(said('hideUntilEdited', 'mine', ['mine'], [waiting])).toBe(`${HID} until you edit it. Pipewrench is in the Pound, so you can edit it once you take Pipewrench back.${MAIL}`);
    expect(said('hide', 'mine', ['mine'], [waiting])).toBe(`${HID}.${MAIL}`);
  });
  test('an author that cannot be told, a veil\'s stand-in or none, claims neither', () => {
    for (const [character, real] of [['stand-in', []], [null, []], ['gone', undefined]] as const) expect(said('hideUntilEdited', character, real)).toBe(`${HID}.${MAIL}`);
  });
  test('an unhide and an approval are not touched', () => {
    expect(said('unhide', 'gone', ['gone'])).toBe('An admin brought back your post in a thread.');
    expect(said('approve', 'gone', ['gone'])).toBe('An admin approved your edit in a thread.');
  });
  test('a deployed build says it as before', () => {
    mode.where = 'deployed';
    expect(said('hideUntilEdited', 'gone', ['gone'])).toBe(`${HID} until you edit it.${MAIL}`);
  });
});

test('with the player\'s characters unread, a conduct line never says the character is somebody else\'s', async () => {
  const fake = buildWorld();
  fake.signInAs(fake.seed.account('me'));
  vi.spyOn(fake, 'myCharacters').mockRejectedValue(new Error('down'));
  const d = data({ conduct: [{ decision: 1, outcome: 'hide', versionAct: 'v1', post: 'p1', thread: 't1', at: AT } as ConductLogRow], acts: new Map([['v1', act('v1', { character: 'c9' })]]), conductAuthors: new Set(['c9']) });
  renderIn(fake, <LogScreenPart data={d} tab={null} onTab={() => {}} open={new Set()} onToggle={() => {}} />);
  await waitFor(() => expect(screen.getByRole('table')).toHaveTextContent('An admin hid your post in a thread (code of conduct).'));
  await waitFor(() => expect(screen.getByRole('table')).not.toHaveTextContent('Only an admin can bring it back.'));
});
