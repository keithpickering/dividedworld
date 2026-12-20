/**
 * The Controls box (Lens.tsx), the builder's own tests: its shape, and where focus goes when the last control takes the box away.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CardUi, CardView, EffectProps } from './types.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { ThreadScreen } from '../thread/Thread.tsx';

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.restoreAllMocks(); });

const art = { color: 'red', ink: 'white', canvas: '', mark: '/mark.svg', credit: 'Test' };
const none: CardView = { progress: null, state: 'Nothing to press', ends: 'Ends by itself.', yours: false, controls: [], notes: {} };

/** Says a view whose one control switches the effect's own view to one with no controls. */
function Vanishing({ show, children }: EffectProps) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    show(on ? { progress: null, state: 'Pressable', ends: 'Ends when pressed.', yours: false, controls: [{ kind: 'press', label: 'Wash it', run: () => { setOn(false); } }], notes: {} } : none);
  }, [show, on]);
  return <>{children}</>;
}

const instance = { ...testInstance, cards: [{ ...testInstance.cards[0]!, key: 'k1', name: 'Card 1' }] };
const cards: CardUi[] = [{ key: 'k1', effect: () => 'Does a thing. And more.', summary: 'Summary of k1.', art, Effect: Vanishing }];

async function opened() {
  const fake = buildWorld(undefined, instance);
  const me = fake.seed.account('me');
  const spritey = fake.seed.character(fake.seed.account('other2'), 'Spritey', 'face');
  fake.seed.character(me, 'Pipewrench', 'heel');
  const gloomba = fake.seed.character(fake.seed.account('other'), 'Gloomba', 'heel');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const second = fake.seed.post(thread, spritey, 'post 2');
  fake.signInAs(me);
  fake.clock.advance(60_000);
  fake.seed.card(gloomba, second, 'k1', { message: 'k1 by Gloomba' });
  const doc = (await fake.threadPage(thread, { page: null, seq: null }, null, []))!;
  renderIn(fake, <ThreadScreen thread={thread} doc={doc} />, { path: `/t/${thread}`, instance, cards, boot: await fake.boot() });
  const post = await screen.findByRole('article', { name: /^Post 2 /u });
  await userEvent.click(await within(post).findByRole('button', { name: /^Card 1, \d plays?/u }));
  return screen.getByRole('dialog', { name: 'Cards on this post' });
}

describe('the Controls box', () => {
  test('is a fieldset led by a legend reading Controls, and holds both sections with their classes', async () => {
    const lens = await opened();
    const group = within(lens).getByRole('group', { name: 'Controls' });
    expect(group.tagName).toBe('FIELDSET');
    expect(group).toHaveClass('kb-lens-controls');
    expect(group.firstElementChild?.tagName).toBe('LEGEND');
    expect(group.firstElementChild).toHaveTextContent('Controls');
    expect(group.querySelector('.kb-lens-section.kb-lens-state')).not.toBeNull();
    expect(group.querySelector('.kb-lens-section.kb-lens-act')).not.toBeNull();
  });

  test('when the last control takes the box away, focus lands on the Lens\'s panel, never the page body', async () => {
    const lens = await opened();
    const button = within(lens).getByRole('button', { name: 'Wash it' });
    button.focus();
    await userEvent.click(button);
    await waitFor(() => { expect(within(lens).queryByRole('group', { name: 'Controls' })).toBeNull(); });
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(within(lens).getByRole('tabpanel'));
  });
});
