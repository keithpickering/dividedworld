/** The letter's dialog (docs/plans/2026-12-21-the-pound-plan.md, Task 13): each state it can be in, each boundary, and the dark build. */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { axeViolations, describeViolations } from '../a11y.ts';
import { dayAndTime } from '../characters/format.ts';
import { LOST_ANSWER, type PoundMask } from '../data/api.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { Letter } from './Letter.tsx';

const mode = vi.hoisted(() => ({ where: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return mode.where; } }));

beforeEach(() => { localStorage.clear(); mode.where = 'dev'; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const PUBLIC = 'One letter is chosen, or none. The ruling is public and may touch on what the letters said, so leave out anything you want kept private.';
const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/gu, ' ').trim();
const said = () => norm(document.body.textContent);

interface Options {
  readonly settings?: Record<string, unknown>;
  /** Characters the reader plays already. */
  readonly mine?: number;
  readonly retired?: number;
  readonly waiting?: number;
  readonly mask?: (now: number) => Partial<PoundMask>;
  readonly before?: (fake: ReturnType<typeof buildWorld>) => void | Promise<void>;
}

async function world(o: Options = {}) {
  const settings = { systemEnabled: true, charactersPerPlayer: 3, ...o.settings };
  const fake = buildWorld(settings as never);
  const giver = fake.seed.account('giver');
  const me = fake.seed.account('me');
  fake.seed.wallet(me, 500);
  const spritey = fake.seed.character(giver, 'Spritey', 'face');
  for (let i = 0; i < (o.mine ?? 0); i += 1) fake.seed.character(me, `Mine ${'abcdefgh'[i]}`, 'face');
  for (let i = 0; i < (o.retired ?? 0); i += 1) fake.seed.character(me, `Gone ${'abcdefgh'[i]}`, 'face', { retired: true });
  fake.signInAs(me);
  for (let i = 0; i < (o.waiting ?? 0); i += 1) await fake.giveUp(fake.seed.character(me, `Waits ${'abcdefgh'[i]}`, 'face'));
  fake.signInAs(giver);
  await fake.giveUp(spritey);
  fake.signInAs(me);
  await o.before?.(fake);
  const onClose = vi.fn();
  const mask = o.mask === undefined ? undefined : { id: spritey, name: 'Spritey', pronouns: testInstance.settings.pronouns, tagline: '', standing: 0, since: new Date(fake.clock.now()).toISOString(), file: null, ...o.mask(fake.clock.now()) };
  const view = renderIn(fake, <Letter character={spritey} onClose={onClose} {...(mask ? { mask } : {})} />, { path: '/pound', settings: settings as never });
  return { fake, spritey, onClose, view };
}

const box = () => screen.findByRole('textbox', { name: /^Your letter/u });
const send = () => screen.getByRole('button', { name: 'Send the letter' });
const heel = () => screen.getByRole('radio', { name: /Heel/u });
const heading = () => screen.getByRole('heading', { name: /^A letter/u });
const file = (now: number, ms: number, full = false) => ({ file: { closesAt: new Date(now + ms).toISOString(), full } });
async function fill(words = 'I would look after it.') {
  await userEvent.type(await box(), words);
  await userEvent.click(heel());
}

describe('the dark build', () => {
  test('draws nothing and reads nothing', async () => {
    mode.where = 'deployed';
    let reads: ReturnType<typeof vi.spyOn> | undefined;
    await world({ before: (fake) => { reads = vi.spyOn(fake, 'poundPage'); } });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(said()).toBe('');
    expect(reads).not.toHaveBeenCalled();
  });
});

describe('the read', () => {
  test('until it lands the dialog is busy and names nobody', async () => {
    await world({ before: (fake) => { vi.spyOn(fake, 'poundPage').mockReturnValue(new Promise(() => {})); } });
    const dialog = await screen.findByRole('dialog', { name: 'A letter' });
    expect(dialog.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  test('a failed read says so, and Try again reads again with focus kept in the dialog', async () => {
    await world({ before: (fake) => { fake.seed.failNextRead('offline'); } });
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await box()).toBeInTheDocument();
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
  });

  test('it pages until the character is found', async () => {
    let reads: ReturnType<typeof vi.fn> | undefined;
    await world({
      before: (fake) => {
        const real = fake.poundPage.bind(fake);
        reads = vi.fn(async (before: unknown) => (before === null ? { masks: [], next: { at: '2030-01-01T00:00:00Z', id: 'z' } } : await real(null)));
        fake.poundPage = reads as never;
      },
    });
    expect(await screen.findByRole('dialog', { name: 'A letter for Spritey' })).toBeInTheDocument();
    expect(await box()).toBeInTheDocument();
    expect(reads).toHaveBeenCalledTimes(2);
  });

  test('at the last page without it, it is not in the Pound, with a Close', async () => {
    const w = await world({ before: (fake) => { fake.poundPage = vi.fn(async () => ({ masks: [], next: null })); } });
    await waitFor(() => expect(said()).toContain('Spritey is not in the Pound.'));
    expect(screen.queryByRole('textbox')).toBeNull();
    await userEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!);
    expect(w.onClose).toHaveBeenCalled();
  });

  test('a mask passed in is not read again', async () => {
    let reads: ReturnType<typeof vi.spyOn>[] = [];
    await world({ mask: () => ({ name: 'Passed' }), before: (fake) => { reads = [vi.spyOn(fake, 'poundPage'), vi.spyOn(fake, 'characters')]; } });
    expect(await screen.findByRole('dialog', { name: 'A letter for Passed' })).toBeInTheDocument();
    expect(await box()).toBeInTheDocument();
    expect(reads[0]).not.toHaveBeenCalled();
  });
});

describe('the form', () => {
  test('says the price, who sees it, that the ruling is public, and that a letter opens a file', async () => {
    await world();
    await box();
    for (const words of ['A letter costs 0.50 Aura.', "No other player sees who wrote it. You pay whether or not you're chosen.", PUBLIC, 'Your letter opens a file, which takes letters for 24 hours.', 'No other player is told which class you pick.', "Its class, if you're chosen"]) expect(said()).toContain(words);
    /* The dialog's own, and no second one in the foot beside Send. */
    expect(screen.getAllByRole('button', { name: 'Close' })).toHaveLength(1);
    expect(said()).not.toContain('A file is open.');
    expect(said()).not.toContain("can't give it up");
  });

  test('with a file open it says when that closes', async () => {
    let closes = '';
    await world({ mask: (now) => { closes = file(now, 3_600_000).file.closesAt; return file(now, 3_600_000); } });
    await box();
    expect(said()).toContain(`A file is open. It closes ${dayAndTime(closes)}.`);
    expect(said()).not.toContain('Your letter opens a file');
  });

  test('with a giveUp wait it says how long a chosen writer keeps it', async () => {
    await world({ settings: { poundWaits: { giveUp: { unit: 'day', count: 7 } } } });
    await box();
    expect(said()).toContain("If you're chosen, you can't give it up for 7 days.");
  });

  test('Send with no class says so and focuses the classes; picking one clears it', async () => {
    await world();
    await userEvent.type(await box(), 'words');
    await userEvent.click(send());
    expect(screen.getByRole('alert')).toHaveTextContent('Pick a class.');
    expect(document.activeElement).toHaveAttribute('type', 'radio');
    await userEvent.type(await box(), ' more');
    expect(screen.getByRole('alert')).toHaveTextContent('Pick a class.');
    await userEvent.click(heel());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('Send with a blank letter says so and focuses the box', async () => {
    const w = await world();
    const sent = vi.spyOn(w.fake, 'writeLetter');
    await fill('  ');
    await userEvent.click(send());
    expect(screen.getByRole('alert')).toHaveTextContent('Write your letter first.');
    expect(document.activeElement).toBe(await box());
    expect(await box()).toHaveAttribute('aria-invalid', 'true');
    await userEvent.type(await box(), 'a');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(sent).not.toHaveBeenCalled();
  });

  test('a letter of 1001 characters is refused here, and one of 1000 is sent', async () => {
    const w = await world();
    const sent = vi.spyOn(w.fake, 'writeLetter');
    await userEvent.click(await box());
    await userEvent.paste('a'.repeat(1001));
    await userEvent.click(heel());
    expect(said()).toContain('1001 of 1000');
    await userEvent.click(send());
    expect(screen.getByRole('alert')).toHaveTextContent('A letter is at most 1000 characters.');
    expect(document.activeElement).toBe(await box());
    expect(sent).not.toHaveBeenCalled();
    await userEvent.type(await box(), '{Backspace}');
    await userEvent.click(send());
    await waitFor(() => expect(sent).toHaveBeenCalledWith(w.spritey, 'heel', 'a'.repeat(1000)));
  });

  test('a send whose read back never answers still ends', async () => {
    const w = await world();
    await fill();
    vi.spyOn(w.fake, 'myCharacters').mockReturnValue(new Promise(() => {}));
    vi.spyOn(w.fake, 'writeLetter').mockResolvedValue({ ok: false, error: 'no answer', uncertain: true });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await userEvent.dblClick(send());
      expect(w.fake.writeLetter).toHaveBeenCalledTimes(1);
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      expect(send()).not.toHaveAttribute('aria-busy', 'true');
    } finally { vi.useRealTimers(); }
  });

  test('sent, it says when the file closes, with focus on those words and the wallet read again', async () => {
    const w = await world();
    const wallet = vi.spyOn(w.fake, 'myCharactersPage');
    const reads = vi.spyOn(w.fake, 'wallet');
    await fill();
    reads.mockClear(); wallet.mockClear();
    await userEvent.click(send());
    const closes = dayAndTime(new Date(w.fake.clock.now() + 24 * 3_600_000).toISOString());
    await waitFor(() => expect(said()).toContain(`Sent. The file closes ${closes}. An alert and your log will say what became of your letter.`));
    await waitFor(() => expect(document.activeElement).toHaveTextContent(/^Sent\. The file closes/u));
    await waitFor(() => expect(reads.mock.calls.length + wallet.mock.calls.length).toBeGreaterThan(0));
    expect(screen.queryByRole('textbox')).toBeNull();
    await userEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!);
    expect(w.onClose).toHaveBeenCalled();
  });

  test('a lost answer keeps the words, says to look first, and reads the wallet again', async () => {
    const w = await world();
    await fill();
    const reads = [vi.spyOn(w.fake, 'wallet'), vi.spyOn(w.fake, 'myCharactersPage')];
    w.fake.seed.loseNextAnswer(true);
    await userEvent.click(send());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(new RegExp(LOST_ANSWER.slice(1), 'u')));
    expect(await box()).toHaveValue('I would look after it.');
    await waitFor(() => expect(reads.reduce((n, r) => n + r.mock.calls.length, 0)).toBeGreaterThan(0));
  });

  test('a refusal keeps the words and says why', async () => {
    const w = await world();
    w.fake.writeLetter = vi.fn(async () => ({ ok: false as const, error: 'your wallet holds less than that' }));
    await fill();
    await userEvent.click(send());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Your wallet holds less than that.'));
    expect(await box()).toHaveValue('I would look after it.');
    expect(heel()).toBeChecked();
  });

  test('a call that throws is a lost answer', async () => {
    const w = await world();
    w.fake.writeLetter = vi.fn(async () => { throw new Error('boom'); });
    await fill();
    await userEvent.click(send());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(new RegExp(LOST_ANSWER.slice(1), 'u')));
  });
});

describe('in place of the form', () => {
  test('the Pound closed by the instance, in a live region that was there before it', async () => {
    let land: () => void = () => {};
    await world({ settings: { systemEnabled: false }, before: (fake) => {
      const read = fake.poundPage.bind(fake);
      vi.spyOn(fake, 'poundPage').mockImplementation(async (b) => { await new Promise<void>((r) => { land = r; }); return read(b); });
    } });
    const region = within(await screen.findByRole('dialog')).getByRole('status');
    expect(region).toBeEmptyDOMElement();
    land();
    await waitFor(() => expect(region).toHaveTextContent('The Pound is closed right now.'));
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  test('a full file', async () => {
    let closes = '';
    await world({ mask: (now) => { const f = file(now, 3_600_000, true); closes = f.file.closesAt; return f; } });
    await waitFor(() => expect(said()).toContain(`This file is full. It closes ${dayAndTime(closes)}.`));
    /* The dialog's own, and one in the foot where Send would be. */
    expect(screen.getAllByRole('button', { name: 'Close' })).toHaveLength(2);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send the letter' })).toBeNull();
  });

  test('a file at its close has closed', async () => {
    await world({ mask: (now) => file(now, 0, true) });
    await waitFor(() => expect(said()).toContain('This file has closed. The ruling is on its way.'));
    expect(said()).not.toContain('This file is full');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  test('a file that closes while the page is open, with nothing typed, keeps focus in the dialog', async () => {
    const w = await world({ mask: (now) => file(now, 100) });
    (await box()).focus();
    w.fake.clock.advance(200);
    await waitFor(() => expect(said()).toContain('This file has closed.'), { timeout: 4000 });
    expect(screen.queryByRole('textbox')).toBeNull();
    await waitFor(() => expect(document.activeElement).toHaveTextContent('This file has closed. The ruling is on its way.'));
  });

  test('a file that closes over typed words keeps them, and says so', async () => {
    const w = await world({ mask: (now) => file(now, 1500) });
    await fill();
    w.fake.clock.advance(2000);
    await waitFor(() => expect(said()).toContain('This file has closed. The ruling is on its way. What you wrote is still here, to copy.'), { timeout: 4000 });
    expect(await box()).toHaveValue('I would look after it.');
    expect(await box()).toHaveAttribute('readonly');
    expect(screen.queryByRole('button', { name: 'Send the letter' })).toBeNull();
    await waitFor(() => expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true));
  });

  test('no free slot, with a way to My characters', async () => {
    await world({ mine: 3 });
    await waitFor(() => expect(said()).toContain('You have no free slot. Give up a character on My characters to free one.'));
    expect(screen.getByRole('link', { name: 'My characters' })).toHaveAttribute('href', '/characters');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  test('retired and waiting characters take no slot', async () => {
    await world({ mine: 2, retired: 1, waiting: 1 });
    expect(await box()).toBeInTheDocument();
    expect(said()).not.toContain('no free slot');
  });

  test('passes axe', async () => {
    await world({ mine: 3 });
    await waitFor(() => expect(said()).toContain('no free slot'));
    expect(describeViolations(await axeViolations(screen.getByRole('dialog')))).toBe('');
  });
});
