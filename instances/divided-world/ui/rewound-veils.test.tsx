/**
 * Whodunnit? and Blind Study on a post a Time Machine shows as it was, their three days over since: the postbit names the anonymous poster, the Lens rows say what each shows, and the totals are
 * withheld from a reader who is neither the author nor a caster. The cards are the instance's own, on the thread screen.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFake } from '../../../engine/ui/data/fake.ts';
import { renderIn } from '../../../engine/ui/test-world.tsx';
import { ThreadScreen } from '../../../engine/ui/thread/Thread.tsx';
import { instance } from '../index.ts';
import { instanceUi } from './index.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => { document.documentElement.removeAttribute('data-kb-motion'); vi.restoreAllMocks(); });

test('a rewound post wears the veils that were up then: the author hidden and the totals hidden', async () => {
  const fake = createFake({ instance });
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const cy = fake.seed.account('cy');
  const eve = fake.seed.account('eve');
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
  const boFace = fake.seed.character(bo, 'Bo Face', 'face');
  const cyFace = fake.seed.character(cy, 'Cy Face', 'face');
  const eveFace = fake.seed.character(eve, 'Eve Face', 'face');
  const { thread, act: post } = fake.seed.thread(instance.boards.find((b) => !b.system)!.slug, anaFace, 'Hello', 'The first words.');
  fake.seed.cards(bo, { 'time-machine': 1 });
  fake.seed.cards(cy, { whodunnit: 1, 'blind-study': 1 });
  const play = async (account: string, card: string, character: string, config: Record<string, unknown> = {}) => {
    fake.signInAs(account);
    expect(await fake.playCard(card, character, post, config, '')).toMatchObject({ ok: true });
  };
  fake.clock.advance(MINUTE);
  await play(cy, 'whodunnit', cyFace);
  await play(cy, 'blind-study', cyFace);
  fake.seed.react(eve, eveFace, post, instance.reactions[0]!.key);
  fake.clock.advance(5 * MINUTE);
  fake.signInAs(ana);
  expect((await fake.edit(post, anaFace, 'The second words.')).ok).toBe(true);
  const point = (await fake.history(post)).at(-1)!.id;
  fake.clock.advance(4 * DAY);
  fake.signInAs(ana);
  expect((await fake.edit(post, anaFace, 'The third words.')).ok).toBe(true);
  await play(bo, 'time-machine', boFace, { to: point });
  fake.signInAs(bo);

  const doc = (await fake.threadPage(thread, {}, 20, instance.cards.map((c) => c.key)))!;
  renderIn(fake, <ThreadScreen thread={thread} doc={doc} />, { path: `/t/${thread}`, instance, cards: instanceUi.cards });
  const rewound = await screen.findByRole('article', { name: `Post 1 by ${instance.anonymous!.name}` }, { timeout: 10_000 });
  await waitFor(() => expect(rewound).toHaveTextContent('The second words.'));
  expect(within(rewound).queryByRole('link', { name: 'Ana Face' })).toBeNull();
  expect(rewound).toHaveTextContent(/Reaction totals are hidden on this post until /u);

  const lensOf = async (name: RegExp) => {
    await userEvent.click(within(rewound).getByRole('button', { name }));
    return screen.findByRole('dialog', { name: 'Cards on this post' });
  };
  const masked = await lensOf(/^Whodunnit\?/u);
  await waitFor(() => expect(masked).toHaveTextContent('Author hidden'), { timeout: 10_000 });
  await userEvent.keyboard('{Escape}');
  const blind = await lensOf(/^Blind Study/u);
  await waitFor(() => expect(blind).toHaveTextContent('Totals hidden'), { timeout: 10_000 });
  expect(blind).not.toHaveTextContent('Totals hidden from you');
}, 30_000);
