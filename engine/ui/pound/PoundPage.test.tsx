/** The Pound page (docs/plans/2026-12-21-the-pound-plan.md, Task 14): what its acceptance tests leave open. A file that closes while the page is open, More, the re-read after a letter, the System off. */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { PoundPage } from '../data/api.ts';
import type { PoundDoc } from '../glass-docs.ts';
import { LoadedPound } from '../loaded.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { PoundScreen } from './PoundPage.tsx';

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

const HOUR = 3_600_000;
const INTRO = 'Characters whose players gave them up wait here for someone new. Write a letter to ask for one.';
const CLOSED = 'The Pound is closed right now. No letters can be sent.';
const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/gu, ' ').trim();
const said = () => norm(document.body.textContent);

function world() {
  const settings = { systemEnabled: true, pound: { letterPrice: 50, fileHours: 24, staleHours: 48, lettersMost: 5, rulingsPerDay: 20 } };
  const instance = { ...testInstance, settings: { ...testInstance.settings, ...settings } };
  const fake = buildWorld(settings, instance);
  const account = (name: string) => { const id = fake.seed.account(name); fake.seed.wallet(id, 500); return id; };
  const me = account('me');
  const giver = account('giver');
  const give = async (who: string, name: string) => {
    const id = fake.seed.character(who, name, 'face');
    fake.signInAs(who);
    await fake.giveUp(id);
    return id;
  };
  /** `n` characters in the Pound, a minute apart, oldest first. */
  const many = async (n: number) => {
    const ids: string[] = [];
    for (let i = 0; i < n; i++) { fake.clock.advance(60_000); ids.push(await give(giver, `Waiting ${String(i).padStart(2, '0')}`)); }
    return ids;
  };
  const letter = async (id: string) => {
    const writer = account(`writer-${id}`);
    fake.signInAs(writer);
    await fake.writeLetter(id, 'heel', 'I would look after it.');
    return writer;
  };
  /** The page, with The System switched off since the letters were sent where `off` says so. */
  const open = (off = false) => { fake.signInAs(me); return renderIn(fake, <LoadedPound />, { path: '/pound', settings: off ? { ...settings, systemEnabled: false } : settings, instance }); };
  return { fake, settings, instance, me, giver, give, many, letter, open };
}

const rowOf = (id: string) => document.querySelector<HTMLElement>(`a[href="/c/${id}"]`)?.closest('li') ?? null;
const findRow = async (id: string) => { await waitFor(() => expect(rowOf(id)).not.toBeNull()); return rowOf(id)!; };
const write = (row: HTMLElement) => within(row).queryByRole('button', { name: /^Write a letter/u });
const linkOf = (row: HTMLElement) => within(row).getByRole('link');

const firstPage = async (w: ReturnType<typeof world>): Promise<PoundPage> => w.fake.poundPage(null);

/** The next read of the Pound, held until `land`: it answers `page`, or fails where that is null. */
function held(w: ReturnType<typeof world>, page: PoundPage | null) {
  let release!: () => void;
  const gate = new Promise<void>((done) => { release = done; });
  const read = vi.spyOn(w.fake, 'poundPage').mockImplementationOnce((async () => {
    await gate;
    if (page === null) throw new Error('offline');
    return page;
  }) as never);
  return { read, land: () => act(async () => { release(); }) };
}

async function cancel() {
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

async function fill(name: string) {
  const dialog = await screen.findByRole('dialog', { name: `A letter for ${name}` });
  await userEvent.type(await within(dialog).findByRole('textbox', { name: /^Your letter/u }), 'I would look after it.');
  await userEvent.click(within(dialog).getByRole('radio', { name: /Heel/u }));
  await userEvent.click(within(dialog).getByRole('button', { name: 'Send the letter' }));
  await waitFor(() => expect(said()).toContain('Sent. The file closes'));
  return dialog;
}

async function send(name: string) {
  const dialog = await fill(name);
  /* The dialog's own Close, at its foot: the bar's cross is named Close too. */
  await userEvent.click(within(dialog).getAllByRole('button', { name: 'Close' }).find((b) => b.textContent === 'Close')!);
}

describe('the head', () => {
  test('one plain sentence under the heading', async () => {
    const w = world();
    await w.give(w.giver, 'Spritey');
    w.open();
    await waitFor(() => expect(said()).toContain(INTRO));
    expect(said()).not.toContain(CLOSED);
  });

  test('with The System off it says the Pound is closed, lists who waits and their files, draws no button to write, and promises no ruling', async () => {
    const w = world();
    const past = await w.give(w.giver, 'Spritey');
    await w.letter(past);
    w.fake.clock.advance(25 * HOUR);
    const open = await w.give(w.giver, 'Sprocket');
    await w.letter(open);
    const none = await w.give(w.giver, 'Pipewrench');
    w.open(true);
    const row = await findRow(none);
    expect(said()).toContain(CLOSED);
    expect(said()).not.toContain(INTRO);
    expect(norm(row.textContent)).toContain('No letters yet');
    expect(norm(rowOf(open)!.textContent)).toContain('A file is open. It closes');
    expect(norm(rowOf(past)!.textContent)).toContain('This file has closed.');
    expect(said()).not.toContain('ruling');
    for (const id of [past, open, none]) expect(write(rowOf(id)!)).toBeNull();
  });
});

describe('the rows', () => {
  test('each button is told apart, and nothing marks the reader\'s own row', async () => {
    const w = world();
    const own = await w.give(w.me, 'Spritey');
    const theirs = await w.give(w.giver, 'Sprocket');
    w.open();
    const a = await findRow(own);
    const b = await findRow(theirs);
    expect(write(a)).toHaveAccessibleName('Write a letter for Spritey');
    expect(write(b)).toHaveAccessibleName('Write a letter for Sprocket');
    /* The face's letter is the name's own first one, so it is taken out with the name. */
    const shape = (row: HTMLElement, id: string, name: string) => row.outerHTML.replaceAll(id, 'ID').replaceAll(name, 'NAME').replace(`>${name[0]}<`, '>LETTER<');
    expect(shape(a, own, 'Spritey')).toBe(shape(b, theirs, 'Sprocket'));
  });

  test('a file that closes while the page is open says so and loses its button, and focus moves to the name', async () => {
    const w = world();
    const id = await w.give(w.giver, 'Spritey');
    await w.letter(id);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    w.open();
    const row = await findRow(id);
    write(row)!.focus();
    await act(async () => { w.fake.clock.advance(25 * HOUR); await vi.advanceTimersByTimeAsync(25 * HOUR); });
    expect(norm(row.textContent)).toContain('This file has closed. The ruling is on its way.');
    expect(write(row)).toBeNull();
    expect(document.activeElement).toBe(linkOf(row));
  });
});

describe('the faces', () => {
  const face = (row: HTMLElement) => {
    const found = row.querySelector<HTMLElement>('.kb-list-face');
    expect(found, 'the row draws a face').not.toBeNull();
    return found!;
  };
  const picture = (row: HTMLElement) => face(row).querySelector('img')?.getAttribute('src') ?? null;
  /** The reads of faces asked for, as their ids: the rest of the app asks `characters` too, for characters that are not waiting. */
  const faceReads = (spy: { readonly mock: { readonly calls: readonly (readonly (readonly string[])[])[] } }, ids: readonly string[]) => spy.mock.calls.map((c) => [...c[0]!]).filter((c) => c.length === 0 || c.some((id) => ids.includes(id)));

  test('a row draws its character\'s picture, or its first letter where it has none, and none says whose it is', async () => {
    const w = world();
    const own = await w.give(w.me, 'Spritey');
    const bare = await w.give(w.giver, 'Sprocket');
    w.fake.seed.avatar(own, { square: '/spritey.webp' });
    w.open();
    const a = await findRow(own);
    await waitFor(() => expect(picture(a)).toBe('/spritey.webp'));
    expect(picture(rowOf(bare)!)).toBeNull();
    expect(face(rowOf(bare)!).textContent).toBe('S');
    expect(document.querySelector('.kb-pound-row [data-kb-own]')).toBeNull();
    expect(face(a)).toHaveAttribute('aria-hidden', 'true');
  });

  test('each page read asks for that page\'s faces once, and an empty one asks for none', async () => {
    const w = world();
    const ids = await w.many(30);
    const spy = vi.spyOn(w.fake, 'characters');
    w.open();
    await findRow(ids[29]!);
    const newest = [...ids].reverse();
    expect(faceReads(spy, ids)).toEqual([newest.slice(0, 25)]);
    spy.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    await findRow(ids[0]!);
    expect(faceReads(spy, ids)).toEqual([newest.slice(25)]);
    spy.mockClear();
    await userEvent.click(write(rowOf(ids[2]!)!)!);
    await cancel();
    await act(async () => {});
    expect(faceReads(spy, ids)).toEqual([newest.slice(25)]);
    spy.mockClear();
    vi.spyOn(w.fake, 'poundPage').mockReturnValueOnce({ masks: [], next: null } as never);
    await userEvent.click(write(rowOf(ids[29]!)!)!);
    await cancel();
    await act(async () => {});
    expect(spy.mock.calls.filter((c) => c[0].length === 0)).toEqual([]);
  });

  test('a read of the faces that fails, or never answers, leaves the letters and the rows as usable', async () => {
    for (const answer of [() => Promise.reject(new Error('offline')), () => new Promise<never>(() => {})]) {
      const w = world();
      const id = await w.give(w.giver, 'Spritey');
      w.fake.seed.avatar(id, { square: '/spritey.webp' });
      vi.spyOn(w.fake, 'characters').mockImplementation(answer as never);
      w.open();
      const row = await findRow(id);
      await act(async () => {});
      expect(face(row).textContent).toBe('S');
      expect(said()).not.toContain("That didn't load.");
      await userEvent.click(write(row)!);
      expect(await screen.findByRole('dialog', { name: 'A letter for Spritey' })).toBeInTheDocument();
      cleanup();
      vi.restoreAllMocks();
    }
  });

  test('a picture that lands late takes no focus, and an older read does not undo a newer one', async () => {
    const w = world();
    const id = await w.give(w.giver, 'Spritey');
    w.fake.seed.avatar(id, { square: '/new.webp' });
    let release!: () => void;
    const gate = new Promise<void>((done) => { release = done; });
    const real = w.fake.characters.bind(w.fake);
    const stale = (await real([id])).map((c) => ({ ...c, avatarSquare: '/old.webp' }));
    vi.spyOn(w.fake, 'characters').mockImplementationOnce((async () => { await gate; return stale; }) as never);
    w.open();
    const row = await findRow(id);
    await userEvent.click(write(row)!);
    await cancel();
    await waitFor(() => expect(picture(row)).toBe('/new.webp'));
    linkOf(row).focus();
    await act(async () => { release(); });
    expect(picture(row)).toBe('/new.webp');
    expect(document.activeElement).toBe(linkOf(row));
  });
});

describe('after a letter', () => {
  test('only that row\'s page is read again, a newcomer pushes no row out, and focus returns to its button', async () => {
    const w = world();
    const ids = await w.many(30);
    w.open();
    await findRow(ids[29]!);
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    const row = await findRow(ids[2]!);
    const read = vi.spyOn(w.fake, 'poundPage');
    await userEvent.click(write(row)!);
    await send('Waiting 02');
    await waitFor(() => expect(norm(rowOf(ids[2]!)!.textContent)).toContain('A file is open.'));
    expect(read).toHaveBeenCalledTimes(1);
    expect(read.mock.calls[0]![0]).not.toBeNull();
    expect(document.querySelectorAll('li.kb-pound-row')).toHaveLength(30);
    await waitFor(() => expect(document.activeElement).toBe(write(rowOf(ids[2]!)!)));
  });

  test('the first page read again keeps the row a newcomer pushed past its end', async () => {
    const w = world();
    const ids = await w.many(25);
    w.open();
    const row = await findRow(ids[0]!);
    w.fake.clock.advance(60_000);
    await w.give(w.giver, 'Newcomer');
    w.fake.signInAs(w.me);
    await userEvent.click(write(row)!);
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await act(async () => {});
    expect(document.querySelectorAll('li.kb-pound-row')).toHaveLength(25);
    expect(rowOf(ids[0]!)).not.toBeNull();
  });

  test('a character that left meanwhile goes, and focus moves to the row that took its place', async () => {
    const w = world();
    const ids = await w.many(3);
    w.open();
    const row = await findRow(ids[1]!);
    await userEvent.click(write(row)!);
    await screen.findByRole('dialog');
    const writer = await w.letter(ids[1]!);
    w.fake.closeFile(ids[1]!, 'placed', writer);
    w.fake.signInAs(w.me);
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(rowOf(ids[1]!)).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(linkOf(rowOf(ids[0]!)!)));
  });

  test('a character past the page is still offered by More where one that left drew it into the re-read', async () => {
    const w = world();
    const ids = await w.many(26);
    w.open();
    const row = await findRow(ids[24]!);
    await userEvent.click(write(row)!);
    await screen.findByRole('dialog');
    const writer = await w.letter(ids[25]!);
    w.fake.closeFile(ids[25]!, 'placed', writer);
    w.fake.signInAs(w.me);
    await cancel();
    await waitFor(() => expect(rowOf(ids[25]!)).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    await findRow(ids[0]!);
    expect(document.querySelectorAll('li.kb-pound-row')).toHaveLength(25);
  });

  test('More goes where the re-read finds nothing past the list any longer', async () => {
    const w = world();
    const ids = await w.many(26);
    w.open();
    await userEvent.click(write(await findRow(ids[24]!))!);
    await screen.findByRole('dialog');
    const writer = await w.letter(ids[0]!);
    w.fake.closeFile(ids[0]!, 'placed', writer);
    w.fake.signInAs(w.me);
    expect(screen.queryByRole('button', { name: 'More' })).not.toBeNull();
    await cancel();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'More' })).toBeNull());
    expect(document.querySelectorAll('li.kb-pound-row')).toHaveLength(25);
  });

  test('two given up in one millisecond are told apart by the rest of their times, and by id where those are the same', async () => {
    const part = '2026-12-24T10:00:00.123456+00:00';
    const whole = '2026-12-24T10:00:00+00:00';
    for (const [since, at, stays] of [['2026-12-24T10:00:00.123789+00:00', part, false], ['2026-12-24T10:00:00.1234+00:00', part, true], ['2026-12-24T10:00:00.1235+00:00', part, false], [part, part, true], [whole, whole, true], ['2026-12-24T10:00:00.000001+00:00', whole, false]] as const) {
      const w = world();
      await w.many(2);
      const [low, high] = [...(await firstPage(w)).masks].sort((x, y) => (x.id < y.id ? -1 : 1));
      const edge = { ...high!, since: at };
      const other = { ...low!, since };
      const next = { at: edge.since, id: edge.id };
      w.fake.signInAs(w.me);
      renderIn(w.fake, <PoundScreen doc={{ page: { masks: [other, edge], next } }} />, { path: '/pound', settings: w.settings, instance: w.instance });
      await userEvent.click(write(await findRow(edge.id))!);
      const read = held(w, { masks: [edge], next });
      await cancel();
      await read.land();
      expect(rowOf(other.id) !== null, since).toBe(stays);
      cleanup();
      vi.restoreAllMocks();
    }
  });

  test('a letter sent stays said when the read after it fails', async () => {
    const w = world();
    const id = await w.give(w.giver, 'Spritey');
    w.open();
    const row = await findRow(id);
    await userEvent.click(write(row)!);
    vi.spyOn(w.fake, 'poundPage').mockRejectedValue(new Error('offline'));
    await send('Spritey');
    await act(async () => {});
    expect(norm(row.textContent)).toContain('A file is open. It closes');
    expect(norm(row.textContent)).not.toContain('No letters yet');
  });

  test('the dialog keeps the terms it opened with and the typed words while a late read changes its row', async () => {
    const w = world();
    const id = await w.give(w.giver, 'Spritey');
    w.open();
    const row = await findRow(id);
    const late = held(w, { masks: [{ ...(await firstPage(w)).masks[0]!, file: { closesAt: new Date(Date.now() + HOUR).toISOString(), full: true } }], next: null });
    await userEvent.click(write(row)!);
    await cancel();
    await userEvent.click(write(row)!);
    const dialog = await screen.findByRole('dialog');
    const box = await within(dialog).findByRole('textbox', { name: /^Your letter/u });
    await userEvent.type(box, 'I would look after it.');
    await late.land();
    expect(norm(row.textContent)).toContain('This file is full.');
    expect(norm(dialog.textContent)).toContain('Your letter opens a file');
    expect(norm(dialog.textContent)).not.toContain('This file is full.');
    expect(box).not.toHaveAttribute('readonly');
    expect(box).toHaveValue('I would look after it.');
  });
});

describe('a read after a letter that would empty the list', () => {
  test('takes what it found where the one row left and another was given up, with focus on the newcomer', async () => {
    const w = world();
    const alpha = await w.give(w.giver, 'Alpha');
    w.open();
    await userEvent.click(write(await findRow(alpha))!);
    await screen.findByRole('dialog');
    const writer = await w.letter(alpha);
    w.fake.closeFile(alpha, 'placed', writer);
    w.fake.clock.advance(60_000);
    const beta = await w.give(w.giver, 'Beta');
    w.fake.signInAs(w.me);
    await cancel();
    const row = await findRow(beta);
    expect(rowOf(alpha)).toBeNull();
    expect(said()).not.toContain('Nobody is waiting.');
    await waitFor(() => expect(document.activeElement).toBe(linkOf(row)));
  });

  test('takes what it found where every row has gone and older ones are past the page', async () => {
    const w = world();
    const ids = await w.many(26);
    w.open();
    await findRow(ids[25]!);
    const older = await w.fake.poundPage((await firstPage(w)).next);
    vi.spyOn(w.fake, 'poundPage').mockReturnValueOnce(older as never);
    await userEvent.click(write(rowOf(ids[25]!)!)!);
    await cancel();
    const row = await findRow(ids[0]!);
    expect(document.querySelectorAll('li.kb-pound-row')).toHaveLength(1);
    await waitFor(() => expect(document.activeElement).toBe(linkOf(row)));
  });

  test('reads from the start where the emptied page is a later one, since those given up since are there', async () => {
    const w = world();
    const ids = await w.many(26);
    w.open();
    await findRow(ids[25]!);
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    await findRow(ids[0]!);
    const nobody = { masks: [], next: null };
    const read = vi.spyOn(w.fake, 'poundPage').mockReturnValueOnce(nobody as never).mockReturnValueOnce(nobody as never);
    await userEvent.click(write(rowOf(ids[25]!)!)!);
    await cancel();
    await waitFor(() => expect(document.querySelectorAll('li.kb-pound-row')).toHaveLength(1));
    await userEvent.click(write(rowOf(ids[0]!)!)!);
    await cancel();
    await findRow(ids[25]!);
    expect(read.mock.calls.at(-1)![0]).toBeNull();
    expect(said()).not.toContain('Nobody is waiting.');
  });

  test('says nobody is waiting, with focus on the line, where nobody is', async () => {
    const w = world();
    const id = await w.give(w.giver, 'Spritey');
    w.open();
    await findRow(id);
    vi.spyOn(w.fake, 'poundPage').mockReturnValueOnce({ masks: [], next: null } as never);
    await userEvent.click(write(rowOf(id)!)!);
    await cancel();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByText('Nobody is waiting.')));
  });
});

describe('reads that answer out of turn', () => {
  test('an older read of a page does not undo a newer one', async () => {
    const w = world();
    const id = await w.give(w.giver, 'Spritey');
    w.open();
    const row = await findRow(id);
    const stale = held(w, { masks: [], next: null });
    await userEvent.click(write(row)!);
    await cancel();
    await userEvent.click(write(row)!);
    await cancel();
    await stale.land();
    expect(rowOf(id)).not.toBeNull();
  });

  test('a read asked for before a letter was taken does not unsay it', async () => {
    const w = world();
    const id = await w.give(w.giver, 'Spritey');
    w.open();
    const row = await findRow(id);
    const stale = held(w, await firstPage(w));
    await userEvent.click(write(row)!);
    await cancel();
    await userEvent.click(write(row)!);
    await fill('Spritey');
    await stale.land();
    expect(norm(row.textContent)).toContain('A file is open.');
  });

  test('a More that lands after the list was taken whole brings no row twice', async () => {
    const w = world();
    const ids = await w.many(27);
    w.open();
    await findRow(ids[26]!);
    const rest = await w.fake.poundPage((await firstPage(w)).next);
    const late = held(w, rest);
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    late.read.mockReturnValueOnce(rest as never);
    await userEvent.click(write(rowOf(ids[26]!)!)!);
    await cancel();
    await waitFor(() => expect(rowOf(ids[26]!)).toBeNull());
    await late.land();
    expect([...document.querySelectorAll<HTMLElement>('li.kb-pound-row')].map((r) => r.dataset.kbMask)).toEqual([ids[1], ids[0]]);
  });

  test('a More dropped that way leaves the button ready, and its next press reads on from the new end', async () => {
    const w = world();
    const ids = await w.many(52);
    w.open();
    await findRow(ids[51]!);
    const second = await w.fake.poundPage((await firstPage(w)).next);
    const late = held(w, second);
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    late.read.mockReturnValueOnce(second as never);
    await userEvent.click(write(rowOf(ids[51]!)!)!);
    await cancel();
    await waitFor(() => expect(rowOf(ids[51]!)).toBeNull());
    await late.land();
    const button = screen.getByRole('button', { name: 'More' });
    expect(button).not.toHaveAttribute('aria-busy', 'true');
    await userEvent.click(button);
    await findRow(ids[0]!);
    expect(document.querySelectorAll('li.kb-pound-row')).toHaveLength(27);
  });

  test('a row that left while its dialog was open hands focus to the first row, and to the line where none is left', async () => {
    for (const left of [1, 0]) {
      const w = world();
      const ids = await w.many(1 + left);
      w.open();
      const row = await findRow(ids[left]!);
      const page = await firstPage(w);
      const stale = held(w, { masks: page.masks.slice(1), next: null });
      await userEvent.click(write(row)!);
      await cancel();
      await userEvent.click(write(row)!);
      await screen.findByRole('dialog');
      await stale.land();
      expect(rowOf(ids[left]!)).toBeNull();
      /* The read after this close fails, so what focus finds is the list as it stands. */
      stale.read.mockRejectedValueOnce(new Error('offline'));
      await cancel();
      await waitFor(() => expect(document.activeElement).toBe(left ? linkOf(rowOf(ids[0]!)!) : screen.getByText('Nobody is waiting.')));
      cleanup();
    }
  });

  test('a button that went while its dialog was open hands focus to its row\'s name', async () => {
    const w = world();
    const older = await w.give(w.giver, 'Sprocket');
    await w.letter(older);
    w.fake.clock.advance(HOUR);
    const id = await w.give(w.giver, 'Spritey');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    w.open();
    const row = await findRow(older);
    await userEvent.click(write(row)!);
    await screen.findByRole('dialog');
    await act(async () => { w.fake.clock.advance(25 * HOUR); await vi.advanceTimersByTimeAsync(25 * HOUR); });
    expect(rowOf(id)).not.toBeNull();
    /* The dialog says the file closed: its button is Close now. */
    await userEvent.click((await screen.findAllByRole('button', { name: 'Close' })).find((b) => b.textContent === 'Close')!);
    await waitFor(() => expect(document.activeElement).toBe(linkOf(row)));
  });
});

describe('a new document', () => {
  async function swapped() {
    const w = world();
    const ids = await w.many(30);
    const first = { page: await firstPage(w) };
    const gamma = { page: { masks: first.page.masks.slice(0, 1), next: first.page.next } };
    let swap!: (doc: PoundDoc) => void;
    function Harness() {
      const [doc, setDoc] = useState<PoundDoc>(first);
      swap = setDoc;
      return <PoundScreen doc={doc} />;
    }
    w.fake.signInAs(w.me);
    renderIn(w.fake, <Harness />, { path: '/pound', settings: w.settings, instance: w.instance });
    await findRow(ids[29]!);
    return { w, ids, first, renew: () => act(async () => { swap(gamma); }), fail: () => act(async () => { swap({ page: null }); }) };
  }
  const count = () => document.querySelectorAll('li.kb-pound-row').length;

  test('starts the list over', async () => {
    const { renew } = await swapped();
    expect(count()).toBe(25);
    await renew();
    expect(count()).toBe(1);
  });

  test('takes nothing from a More asked for under the old one', async () => {
    const { w, renew } = await swapped();
    const late = held(w, await w.fake.poundPage((await firstPage(w)).next));
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    await renew();
    await late.land();
    expect(count()).toBe(1);
  });

  test('takes no failure from one either', async () => {
    const { w, renew } = await swapped();
    const late = held(w, null);
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    await renew();
    await late.land();
    expect(said()).not.toContain("That didn't load.");
  });

  test('takes nothing from a re-read asked for under the old one', async () => {
    const { w, ids, renew } = await swapped();
    const late = held(w, { masks: [], next: null });
    await userEvent.click(write(rowOf(ids[29]!)!)!);
    await cancel();
    await renew();
    await late.land();
    expect(count()).toBe(1);
  });

  test('a dialog closed over a document that did not load takes what its read finds', async () => {
    const { ids, fail } = await swapped();
    await userEvent.click(write(rowOf(ids[29]!)!)!);
    await screen.findByRole('dialog');
    await fail();
    await cancel();
    await findRow(ids[29]!);
    expect(count()).toBe(25);
    expect(said()).not.toContain("That didn't load.");
  });
});

describe('More', () => {
  test('a read that fails keeps the rows, says so and can be tried again; then focus goes to the first new row', async () => {
    const w = world();
    const ids = await w.many(30);
    w.open();
    await findRow(ids[29]!);
    const read = vi.spyOn(w.fake, 'poundPage').mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(said()).toContain("That didn't load.");
    expect(document.querySelectorAll('li.kb-pound-row')).toHaveLength(25);
    expect(document.activeElement).toBe(again);
    await userEvent.click(again);
    await findRow(ids[0]!);
    expect(document.querySelectorAll('li.kb-pound-row')).toHaveLength(30);
    expect(read).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(linkOf(rowOf(ids[4]!)!)));
  });
});

describe('More, pressed and answered', () => {
  test('a second press while it reads asks for nothing, and it keeps its words', async () => {
    const w = world();
    const ids = await w.many(30);
    w.open();
    await findRow(ids[29]!);
    const late = held(w, null);
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(late.read).toHaveBeenCalledTimes(1);
    await late.land();
  });

  test('a second failure is said again: the line clears while the retry is out, and the button still says Try again', async () => {
    const w = world();
    const ids = await w.many(30);
    w.open();
    await findRow(ids[29]!);
    vi.spyOn(w.fake, 'poundPage').mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    const before = await screen.findByRole('alert');
    const late = held(w, null);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toHaveAttribute('aria-busy', 'true');
    await late.land();
    expect(screen.getByRole('alert')).toHaveTextContent("That didn't load.");
    expect(screen.getByRole('alert')).not.toBe(before);
  });

  test('an empty last page leaves focus on the last row', async () => {
    const w = world();
    const ids = await w.many(30);
    w.open();
    await findRow(ids[29]!);
    vi.spyOn(w.fake, 'poundPage').mockReturnValueOnce({ masks: [], next: null } as never);
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    await waitFor(() => expect(document.activeElement).toBe(linkOf(rowOf(ids[5]!)!)));
  });

  test('focus that has moved on is left where it is when the last page lands', async () => {
    const w = world();
    const ids = await w.many(30);
    w.open();
    await findRow(ids[29]!);
    const late = held(w, await w.fake.poundPage((await firstPage(w)).next));
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    linkOf(rowOf(ids[29]!)!).focus();
    await late.land();
    expect(rowOf(ids[0]!)).not.toBeNull();
    expect(document.activeElement).toBe(linkOf(rowOf(ids[29]!)!));
  });

  test('focus that is nowhere when the last page lands goes to the first new row', async () => {
    const w = world();
    const ids = await w.many(30);
    w.open();
    await findRow(ids[29]!);
    const late = held(w, await w.fake.poundPage((await firstPage(w)).next));
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    (document.activeElement as HTMLElement).blur();
    await late.land();
    await waitFor(() => expect(document.activeElement).toBe(linkOf(rowOf(ids[4]!)!)));
  });
});

describe('a first read that fails', () => {
  test('says so under the heading, and Try again reads it', async () => {
    const w = world();
    const id = await w.give(w.giver, 'Spritey');
    vi.spyOn(w.fake, 'poundPage').mockRejectedValueOnce(new Error('offline'));
    w.open();
    await screen.findByRole('heading', { name: 'The Pound' });
    await waitFor(() => expect(said()).toContain("That didn't load."));
    expect(said()).not.toContain('Nobody is waiting.');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    const row = await findRow(id);
    await waitFor(() => expect(document.activeElement).toBe(linkOf(row)));
  });
});
