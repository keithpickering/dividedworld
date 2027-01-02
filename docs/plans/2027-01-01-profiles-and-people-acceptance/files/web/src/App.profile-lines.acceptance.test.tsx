/**
 * Acceptance for Task 5 of docs/plans/2027-01-01-profiles-and-people-plan.md, cases 8 to 10: the profile lines on Edit profile and on
 * the profile page. `<App api={fake} />` over the demo world, signed in as the demo player, editing Pipewrench.
 *
 * Not decided by the Spec, so not asserted: where the new fields stand against Pip style and Pronouns on Edit profile; how a count is
 * worded beyond "N of MAX" (the field's own description, as the title's is); how the line break in Bio is drawn (a `<br>`, separate
 * blocks or a kept newline); the words of the refusal beyond its naming Location. Case 9 puts the 61 characters in the field at once,
 * so that a field that stops typing at 60 does not decide the case.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFake, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo, type Demo } from './demo.ts';

const WAIT = { timeout: 4_000 };
const LIMIT = 30_000;
const LABELS = ['Location', 'Interests', 'Current Mood', 'Bio'] as const;
const MOST = { Location: 60, Interests: 120, 'Current Mood': 60, Bio: 500 } as const;

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { vi.restoreAllMocks(); });

const words = (el: Element) => (el.textContent ?? '').replace(/\s+/gu, ' ').trim();

function world(): { fake: Fake; demo: Demo } {
  const fake = createFake({ instance, settings: fallbackSettings });
  const demo = seedDemo(fake);
  fake.signInAs(demo.me);
  return { fake, demo };
}

function open(fake: Fake, path: string): void {
  cleanup();
  window.history.pushState(null, '', path);
  render(<App api={fake} />);
}

/** Edit profile, with Pipewrench chosen. */
async function edit(fake: Fake, demo: Demo): Promise<void> {
  open(fake, '/characters/edit');
  const chooser = await screen.findByRole('combobox', { name: 'Character' }, WAIT);
  await userEvent.selectOptions(chooser, demo.characters.pipewrench);
  await screen.findByRole('heading', { name: 'Edit Pipewrench' }, WAIT);
}

const field = (label: string) => screen.findByRole('textbox', { name: label }, WAIT);

async function save(): Promise<void> {
  await userEvent.click(screen.getByRole('button', { name: 'Save the profile' }));
}
const saved = () => waitFor(() => expect(screen.queryAllByRole('status').map(words).join(' ')).toContain('Profile saved.'), WAIT);

/** The rows of Pipewrench's About table that have a label, as label and value cell. */
async function about(fake: Fake, demo: Demo): Promise<{ label: string; value: HTMLElement }[]> {
  open(fake, `/c/${demo.characters.pipewrench}`);
  const table = await screen.findByRole('table', { name: 'About Pipewrench' }, WAIT);
  return within(table).getAllByRole('row').flatMap((row) => {
    const head = within(row).queryByRole('rowheader');
    if (!head) return [];
    const cells = within(row).getAllByRole('cell');
    return [{ label: words(head), value: cells[cells.length - 1]! }];
  });
}

/** The text of a cell with each `<br>` and each block's end as a newline. */
function broken(el: Node): string {
  if (el.nodeName === 'BR') return '\n';
  if (el.nodeType === Node.TEXT_NODE) return el.textContent ?? '';
  const inside = [...el.childNodes].map(broken).join('');
  return ['DIV', 'P', 'LI'].includes(el.nodeName) ? `\n${inside}\n` : inside;
}

test('8. Edit profile has Location, Interests, Current Mood and Bio after Signature, each with its count', async () => {
  const { fake, demo } = world();
  await edit(fake, demo);
  let before: HTMLElement = await field('Signature');
  for (const label of LABELS) {
    const next = await field(label);
    expect(before.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING, `${label} comes after the field before it`).not.toBe(0);
    expect(next).toHaveAccessibleDescription(new RegExp(`\\b0 of ${MOST[label]}\\b`, 'u'));
    before = next;
  }
  await userEvent.type(await field('Location'), 'a swamp');
  expect(await field('Location')).toHaveAccessibleDescription(/\b7 of 60\b/u);
}, LIMIT);

test('8. saved, they show directly after Pronouns in that order, Bio with its line break; one left empty has no row', async () => {
  const { fake, demo } = world();
  await edit(fake, demo);
  await userEvent.type(await field('Location'), 'a swamp');
  await userEvent.type(await field('Interests'), 'wrenches');
  await userEvent.type(await field('Current Mood'), 'damp');
  await userEvent.type(await field('Bio'), 'Line one{Enter}Line two');
  await save();
  await saved();

  let rows = await about(fake, demo);
  let at = rows.findIndex((r) => r.label === 'Pronouns');
  expect(at, 'a Pronouns row').toBeGreaterThanOrEqual(0);
  expect(rows.slice(at + 1, at + 5).map((r) => r.label)).toEqual([...LABELS]);
  expect(rows.slice(at + 1, at + 4).map((r) => words(r.value))).toEqual(['a swamp', 'wrenches', 'damp']);
  expect(broken(rows[at + 4]!.value).trim()).toMatch(/^Line one[ \t]*\n\s*Line two$/u);

  await edit(fake, demo);
  await waitFor(async () => expect(await field('Current Mood')).toHaveValue('damp'), WAIT);
  await userEvent.clear(await field('Current Mood'));
  await save();
  await saved();
  rows = await about(fake, demo);
  at = rows.findIndex((r) => r.label === 'Pronouns');
  expect(rows.slice(at + 1, at + 4).map((r) => r.label)).toEqual(['Location', 'Interests', 'Bio']);
  expect(rows.map((r) => r.label)).not.toContain('Current Mood');
}, LIMIT);

test('9. with 61 characters in Location, saving is refused in words that name Location, and what was typed stays', async () => {
  const { fake, demo } = world();
  await edit(fake, demo);
  const long = 'x'.repeat(61);
  fireEvent.change(await field('Location'), { target: { value: long } });
  await userEvent.type(await field('Interests'), 'wrenches');
  await save();
  await waitFor(() => expect(screen.queryAllByRole('alert').map(words).join(' ')).toMatch(/Location/u), WAIT);
  expect(await field('Location')).toHaveValue(long);
  expect(await field('Interests')).toHaveValue('wrenches');
  const labels = (await about(fake, demo)).map((r) => r.label);
  expect(labels).not.toContain('Location');
  expect(labels).not.toContain('Interests');
}, LIMIT);

test('10. [b]hi[/b] in Bio reads as typed', async () => {
  const { fake, demo } = world();
  await edit(fake, demo);
  // userEvent reads `[` as the start of a key's name; doubled, it is one typed.
  await userEvent.type(await field('Bio'), '[[b]hi[[/b]');
  expect(await field('Bio')).toHaveValue('[b]hi[/b]');
  await save();
  await saved();
  const bio = (await about(fake, demo)).find((r) => r.label === 'Bio');
  expect(bio, 'a Bio row').toBeDefined();
  expect(words(bio!.value)).toBe('[b]hi[/b]');
}, LIMIT);
