/**
 * The Controls box (Lens.tsx), the builder's own tests: its shape, and where focus goes when the last control takes the box away.
 */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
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

/** Says a view with a control until the test flips it to none. */
const flip: { set: (on: boolean) => void } = { set: () => {} };
function Flipping({ show, children }: EffectProps) {
  const [on, setOn] = useState(true);
  flip.set = setOn;
  useEffect(() => {
    show(on ? { progress: null, state: 'Pressable', ends: 'Ends when flipped.', yours: false, controls: [{ kind: 'press', label: 'Wash it', run: () => {} }], notes: {} } : none);
  }, [show, on]);
  return <>{children}</>;
}

const instance = { ...testInstance, cards: [{ ...testInstance.cards[0]!, key: 'k1', name: 'Card 1' }, { ...testInstance.cards[0]!, key: 'k2', name: 'Card 2' }, { ...testInstance.cards[0]!, key: 'k3', name: 'Card 3' }] };
const cards: CardUi[] = [
  { key: 'k1', effect: () => 'Does a thing. And more.', summary: 'Summary of k1.', art, Effect: Vanishing },
  { key: 'k2', effect: () => 'Does a thing. And more.', summary: 'Summary of k2.', art },
  { key: 'k3', effect: () => 'Does a thing. And more.', summary: 'Summary of k3.', art, Effect: Flipping },
];
const openedTwo = () => opened('k1', 'k2');
const openedFlipping = () => opened('k3');

async function opened(...kinds: string[]) {
  if (kinds.length === 0) kinds = ['k1'];
  const fake = buildWorld(undefined, instance);
  const me = fake.seed.account('me');
  const spritey = fake.seed.character(fake.seed.account('other2'), 'Spritey', 'face');
  fake.seed.character(me, 'Pipewrench', 'heel');
  const gloomba = fake.seed.character(fake.seed.account('other'), 'Gloomba', 'heel');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const second = fake.seed.post(thread, spritey, 'post 2');
  fake.signInAs(me);
  fake.clock.advance(60_000);
  for (const k of kinds) { fake.clock.advance(60_000); fake.seed.card(gloomba, second, k, { message: `${k} by Gloomba` }); }
  const doc = (await fake.threadPage(thread, { page: null, seq: null }, null, []))!;
  renderIn(fake, <ThreadScreen thread={thread} doc={doc} />, { path: `/t/${thread}`, instance, cards, boot: await fake.boot() });
  const post = await screen.findByRole('article', { name: /^Post 2 /u });
  await userEvent.click(await within(post).findByRole('button', { name: new RegExp(`^Card ${kinds[0]!.slice(1)}, \\d plays?`, 'u') }));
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

  test('the panel takes focus without scrolling, so the reader keeps their place in the Lens', async () => {
    const lens = await opened();
    const button = within(lens).getByRole('button', { name: 'Wash it' });
    button.focus();
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    await userEvent.click(button);
    await waitFor(() => { expect(within(lens).queryByRole('group', { name: 'Controls' })).toBeNull(); });
    const panel = within(lens).getByRole('tabpanel');
    const onPanel = focus.mock.calls.filter((_, i) => focus.mock.contexts[i] === panel);
    expect(onPanel).toEqual([[{ preventScroll: true }]]);
  });

  test('pressing the tab of a card with no controls, from a boxed card, leaves focus on that tab', async () => {
    const lens = await openedTwo();
    await userEvent.click(within(lens).getByRole('tab', { name: 'Card 2' }));
    expect(within(lens).queryByRole('group', { name: 'Controls' })).toBeNull();
    expect(document.activeElement).toBe(within(lens).getByRole('tab', { name: 'Card 2' }));
  });

  test('pressing All from a boxed card leaves focus on All', async () => {
    const lens = await openedTwo();
    const row = within(lens).getByRole('tablist');
    Object.defineProperty(row, 'clientWidth', { configurable: true, value: 330 });
    Object.defineProperty(row, 'scrollWidth', { configurable: true, value: 700 });
    fireEvent.scroll(row);
    await userEvent.click(await within(lens).findByRole('button', { name: 'All 2' }));
    expect(lens.querySelector('.kb-lens-kinds')).not.toBeNull();
    expect(within(lens).queryByRole('group', { name: 'Controls' })).toBeNull();
    expect(document.activeElement).toBe(within(lens).getByRole('button', { name: 'All 2' }));
  });

  test('All pressed by a pointer that does not take focus (as Safari\'s does), with focus on a control in the box: the grid opens and focus goes to the panel, never the page', async () => {
    const lens = await openedTwo();
    const row = within(lens).getByRole('tablist');
    Object.defineProperty(row, 'clientWidth', { configurable: true, value: 330 });
    Object.defineProperty(row, 'scrollWidth', { configurable: true, value: 700 });
    fireEvent.scroll(row);
    const all = await within(lens).findByRole('button', { name: 'All 2' });
    within(lens).getByRole('button', { name: 'Wash it' }).focus();
    fireEvent.click(all);
    await waitFor(() => { expect(lens.querySelector('.kb-lens-kinds')).not.toBeNull(); });
    expect(within(lens).queryByRole('group', { name: 'Controls' })).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(within(lens).getByRole('tabpanel'));
  });

  test('the box going while focus is on the page leaves focus there', async () => {
    const lens = await openedFlipping();
    expect(within(lens).getByRole('group', { name: 'Controls' })).toBeInTheDocument();
    (document.activeElement as HTMLElement).blur();
    expect(document.activeElement).toBe(document.body);
    act(() => flip.set(false));
    await waitFor(() => { expect(within(lens).queryByRole('group', { name: 'Controls' })).toBeNull(); });
    expect(document.activeElement).toBe(document.body);
  });
});
