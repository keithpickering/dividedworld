/**
 * Acceptance (docs/plans/2026-12-21-the-pound-plan.md, Task 14): the Pound page on the glass. The scenes are set through the fake's own methods, with a file lasting 24 hours.
 * A character's row is taken to be all that surrounds its profile link and no other character's.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { axeViolations, describeViolations } from '../a11y.ts';
import { LoadedPound } from '../loaded.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); });

const HOUR = 3_600_000;
const norm = (s: string | null | undefined) => (s ?? '').replace(/[‘’]/gu, "'").replace(/\s+/gu, ' ').trim();

function world(options: { readonly lettersMost?: number } = {}) {
  const settings = { systemEnabled: true, pound: { letterPrice: 50, fileHours: 24, staleHours: 48, lettersMost: options.lettersMost ?? 5, rulingsPerDay: 20 } };
  const instance = { ...testInstance, settings: { ...testInstance.settings, ...settings } };
  const fake = buildWorld(settings, instance);
  const account = (name: string) => {
    const id = fake.seed.account(name);
    fake.seed.wallet(id, 500);
    return id;
  };
  const me = account('me');
  const giver = account('giver');
  const give = async (who: string, name: string, tagline = '') => {
    const id = fake.seed.character(who, name, 'face');
    fake.signInAs(who);
    if (tagline) await fake.setProfile(id, tagline, '', 'default');
    await fake.giveUp(id);
    return id;
  };
  const letters = async (id: string, n: number) => {
    for (let i = 0; i < n; i++) {
      fake.signInAs(account(`writer-${id}-${i}`));
      await fake.writeLetter(id, 'heel', 'I would look after it.');
    }
  };
  const open = (as: string | null = me) => {
    fake.signInAs(as);
    return renderIn(fake, <LoadedPound />, { path: '/pound', settings, instance });
  };
  return { fake, account, me, giver, give, letters, open };
}

const profileLinks = (id: string) => screen.queryAllByRole('link').filter((a) => a.getAttribute('href') === `/c/${id}`);
async function rowOf(id: string, others: readonly string[] = []): Promise<HTMLElement> {
  await waitFor(() => expect(profileLinks(id).length).toBeGreaterThan(0));
  let row: HTMLElement = profileLinks(id)[0]!;
  while (row.parentElement && row.parentElement !== document.body && !others.some((o) => profileLinks(o).some((a) => row.parentElement!.contains(a)))) row = row.parentElement;
  return row;
}
const writeButton = (row: HTMLElement) => within(row).queryAllByRole('button').find((b) => norm(b.textContent).startsWith('Write a letter')) ?? null;
/** A row's words with its character's name taken out. */
const anonymous = (row: HTMLElement, name: string) => norm(row.textContent).replaceAll(name, '_');

describe('the Pound page', () => {
  test('has its heading, and says when nobody is waiting', async () => {
    world().open();
    expect(await screen.findByRole('heading', { name: 'The Pound' })).toBeInTheDocument();
    await waitFor(() => expect(norm(document.body.textContent)).toContain('Nobody is waiting.'));
  });

  test('a row each, newest first, with the name linked, the tagline, the standing, since when, no letters, and a button to write', async () => {
    const w = world();
    const first = w.fake.seed.character(w.giver, 'Spritey', 'face');
    w.fake.seed.settle({ at: w.fake.clock.now(), standings: { [first]: 1420 } });
    w.fake.signInAs(w.giver);
    await w.fake.setProfile(first, 'Seen things', '', 'default');
    await w.fake.giveUp(first);
    w.fake.clock.advance(48 * HOUR);
    const second = await w.give(w.giver, 'Pipewrench', 'Fixes nothing');
    w.open();
    expect(await screen.findByRole('heading', { name: 'The Pound' })).toBeInTheDocument();
    const a = await rowOf(first, [second]);
    const b = await rowOf(second, [first]);
    expect(within(a).getAllByRole('link', { name: /Spritey/u }).some((l) => l.getAttribute('href') === `/c/${first}`)).toBe(true);
    expect(norm(a.textContent)).toContain('Seen things');
    expect(norm(a.textContent)).toContain('14.20');
    expect(norm(a.textContent)).toContain('No letters yet');
    expect(norm(b.textContent)).toContain('Fixes nothing');
    for (const [row, day] of [[a, '29'], [b, '31']] as const) {
      const dated = new RegExp(`Oct(ober)?\\.? ${day}\\b|\\b${day} Oct|\\b10/${day}\\b`, 'u').test(norm(row.textContent)) || row.querySelector(`time[datetime^="2026-10-${day}"]`) !== null;
      expect(dated, norm(row.textContent)).toBe(true);
    }
    expect(profileLinks(second)[0]!.compareDocumentPosition(profileLinks(first)[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(writeButton(a)).not.toBeNull();
    expect(writeButton(b)).not.toBeNull();
  });

  test('Write a letter opens that character\'s letter, and once it is sent and closed the row says a file is open', async () => {
    const w = world();
    const one = await w.give(w.giver, 'Spritey');
    const two = await w.give(w.giver, 'Sprocket');
    w.open();
    const row = await rowOf(one, [two]);
    await waitFor(() => expect(writeButton(row)).not.toBeNull());
    await userEvent.click(writeButton(row)!);
    const dialog = await screen.findByRole('dialog', { name: 'A letter for Spritey' });
    await userEvent.type(await within(dialog).findByRole('textbox', { name: /^Your letter/u }), 'I would look after it.');
    const radio = within(dialog).queryByRole('radio', { name: /Heel/u });
    const select = within(dialog).queryByRole('combobox');
    if (radio) await userEvent.click(radio);
    else if (select) await userEvent.selectOptions(select, 'Heel');
    else await userEvent.click(within(dialog).getByRole('button', { name: /^Heel/u }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send the letter' }));
    await waitFor(async () => expect((await w.fake.wallet()).balance).toBe(450));
    const cancel = screen.queryByRole('button', { name: 'Cancel' });
    if (cancel) await userEvent.click(cancel);
    else await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(norm(document.body.textContent)).toContain('A file is open. It closes'));
    expect(norm((await rowOf(one, [two])).textContent)).toContain('A file is open. It closes');
    expect(norm((await rowOf(two, [one])).textContent)).toContain('No letters yet');
  });

  test('signed out, it draws the sign-in line and no row', async () => {
    const w = world();
    const id = await w.give(w.giver, 'Spritey');
    w.open(null);
    await waitFor(() => expect(norm(document.body.textContent)).toContain('The board is for players. Sign in to read it.'));
    expect(screen.getByRole('link', { name: /sign in/iu })).toBeInTheDocument();
    expect(profileLinks(id)).toEqual([]);
    expect(screen.queryByRole('button', { name: /^Write a letter/u })).toBeNull();
  });

  test('a file open says when it closes and can still be written to', async () => {
    const w = world();
    const id = await w.give(w.giver, 'Spritey');
    await w.letters(id, 1);
    w.open();
    const row = await rowOf(id);
    await waitFor(() => expect(norm(row.textContent)).toMatch(/A file is open\. It closes\D*\d/u));
    expect(writeButton(row)).not.toBeNull();
    expect(describeViolations(await axeViolations(document.body))).toBe('');
  });

  test('a full file says so and has no button to write', async () => {
    const w = world({ lettersMost: 2 });
    const id = await w.give(w.giver, 'Spritey');
    await w.letters(id, 2);
    w.open();
    const row = await rowOf(id);
    await waitFor(() => expect(norm(row.textContent)).toMatch(/This file is full\. It closes\D*\d/u));
    expect(writeButton(row)).toBeNull();
  });

  test('a file whose time has passed says the ruling is on its way, full or not, with no button to write', async () => {
    const w = world({ lettersMost: 2 });
    const one = await w.give(w.giver, 'Spritey');
    const two = await w.give(w.giver, 'Pipewrench');
    await w.letters(one, 1);
    await w.letters(two, 2);
    w.fake.clock.advance(25 * HOUR);
    w.open();
    for (const [id, other] of [[one, two], [two, one]] as const) {
      const row = await rowOf(id, [other]);
      await waitFor(() => expect(norm(row.textContent)).toContain('This file has closed. The ruling is on its way.'));
      expect(writeButton(row)).toBeNull();
    }
  });

  test('one letter and three read alike', async () => {
    const w = world();
    const one = await w.give(w.giver, 'Spritey');
    const three = await w.give(w.giver, 'Sprocket');
    await w.letters(one, 1);
    await w.letters(three, 3);
    w.open();
    const a = await rowOf(one, [three]);
    const b = await rowOf(three, [one]);
    await waitFor(() => expect(norm(a.textContent)).toContain('A file is open.'));
    expect(anonymous(b, 'Sprocket')).toBe(anonymous(a, 'Spritey'));
  });

  test('the reader\'s own character is drawn as any other', async () => {
    const w = world();
    const own = await w.give(w.me, 'Spritey');
    const theirs = await w.give(w.giver, 'Sprocket');
    w.open();
    const a = await rowOf(own, [theirs]);
    const b = await rowOf(theirs, [own]);
    await waitFor(() => expect(norm(a.textContent)).toContain('No letters yet'));
    expect(anonymous(a, 'Spritey')).toBe(anonymous(b, 'Sprocket'));
    expect(writeButton(a)).not.toBeNull();
  });

  test('with more than a page, More shows the next', async () => {
    const w = world();
    const ids: string[] = [];
    for (let i = 0; i < 30; i++) {
      w.fake.clock.advance(60_000);
      ids.push(await w.give(w.giver, `Waiting ${String(i).padStart(2, '0')}`));
    }
    w.open();
    const seen = new Set<string>();
    const look = () => { for (const id of ids) if (profileLinks(id).length > 0) seen.add(id); };
    await rowOf(ids[29]!);
    look();
    expect(seen.size).toBe(25);
    await userEvent.click(screen.queryByRole('button', { name: /^More/u }) ?? screen.getByRole('link', { name: /^More/u }));
    await waitFor(() => { look(); expect(seen.size).toBe(ids.length); });
  });
});
