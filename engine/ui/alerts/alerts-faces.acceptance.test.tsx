/**
 * Acceptance (the list faces plan, Task 6): Alerts' character tag. A row about one of the player's characters has, as the first element child of
 * its `.kb-alerts-who` tag, a `.kb-list-face` marked own, showing that character's picture or its first letter. A tag reading "All yours" or
 * "Everyone" has no face. The tag's words are the same as before.
 */
import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { buildWorld, renderIn } from '../test-world.tsx';
import { AlertsScreen } from './Alerts.tsx';

afterEach(cleanup);

const T0 = Date.UTC(2026, 10, 2, 0);
const H = 3_600_000;
const PIPE = 'https://avatars.test/pipe.webp';

/** Pipewrench (with a picture) and Mrs. Hooligan (with none) are the player's; a hint on the first, a ruling on the second, a settlement and an update. */
function world() {
  const fake = buildWorld();
  const { seed } = fake;
  const me = seed.account('me');
  const other = seed.account('other');
  const pipe = seed.character(me, 'Pipewrench', 'heel');
  const hoo = seed.character(me, 'Mrs. Hooligan', 'face');
  const spritey = seed.character(other, 'Spritey', 'face');
  seed.avatar(pipe, { square: PIPE });
  seed.avatar(spritey, { square: 'https://avatars.test/spritey.webp' });
  const { act: opener } = seed.thread('general', pipe, 'who keeps splatting my posts', 'opening', { at: T0 + H });
  seed.alert(me, { kind: 'hint', act: opener, character: pipe, sub: 'thunder', at: T0 + 5 * H });
  seed.alert(me, { kind: 'ruling', act: opener, character: hoo, sub: 'x', at: T0 + 6 * H });
  seed.settle({ at: T0 + 7 * H, ledger: [{ character: pipe, reason: 'heel.drewHeat', amount: 40 }, { character: hoo, reason: 'face.cheered', amount: 20 }] });
  seed.update({ title: 'Traps now bite board cards', body: 'Words.', at: T0 + 8 * H });
  fake.signInAs(me);
  return { fake };
}

async function show() {
  const w = world();
  const doc = await w.fake.alertsPage(null);
  renderIn(w.fake, <AlertsScreen doc={doc} />, { path: '/alerts', boot: await w.fake.boot() });
  await screen.findByRole('heading', { level: 1, name: 'Alerts' });
  await waitFor(() => expect(document.querySelectorAll('li.kb-alerts-row').length).toBeGreaterThanOrEqual(4));
  return w;
}

const tagOf = (line: RegExp | string) => {
  const row = [...document.querySelectorAll<HTMLElement>('li.kb-alerts-row')].find((r) => (typeof line === 'string' ? r.querySelector('.kb-alerts-line')!.textContent === line : line.test(r.querySelector('.kb-alerts-line')!.textContent!)))!;
  return row.querySelector<HTMLElement>('.kb-alerts-who')!;
};
/** The tag's words without the face's letter. */
const words = (tag: HTMLElement) => {
  const copy = tag.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('.kb-list-face').forEach((f) => f.remove());
  return copy.textContent;
};

describe('a row about one of the player\'s characters', () => {
  test('its tag\'s first element child is a face marked own, showing the character\'s picture', async () => {
    await show();
    const tag = tagOf(/^A pattern in the reactions to Pipewrench/u);
    const face = tag.firstElementChild as HTMLElement;
    expect(face).toHaveClass('kb-list-face');
    expect(face).toHaveAttribute('data-kb-own', '');
    expect(face.querySelector('img')).toHaveAttribute('src', PIPE);
  });

  test('a character with no picture shows its first letter', async () => {
    await show();
    const tag = tagOf('A ruling landed on Mrs. Hooligan');
    const face = tag.firstElementChild as HTMLElement;
    expect(face).toHaveClass('kb-list-face');
    expect(face).toHaveAttribute('data-kb-own', '');
    expect(face.querySelector('img')).toBeNull();
    expect(face.textContent).toBe('M');
  });

  test('[holds] the tag\'s text is the same words as before: the character\'s name', async () => {
    await show();
    expect(words(tagOf(/^A pattern in the reactions to Pipewrench/u))).toBe('Pipewrench');
    expect(words(tagOf('A ruling landed on Mrs. Hooligan'))).toBe('Mrs. Hooligan');
  });
});

describe('a tag that is no character\'s', () => {
  test('[holds] "All yours" and "Everyone" have no face', async () => {
    await show();
    const all = tagOf('A settlement is in');
    const every = tagOf(/^New update from/u);
    expect(all.textContent).toBe('All yours');
    expect(every.textContent).toBe('Everyone');
    expect(all.querySelector('.kb-list-face')).toBeNull();
    expect(every.querySelector('.kb-list-face')).toBeNull();
  });
});
