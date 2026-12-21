/**
 * Acceptance, Task 4: the controls stand in a box (docs/plans/2026-12-19-lens-marks-plan.md). Where a card's view has controls, the State section
 * and the Act section are drawn inside one group named "Controls" (a fieldset); a card with none draws the State section as before. Cards here
 * are test cards whose effects say a view through `show`.
 */
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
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
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const art = { color: 'red', ink: 'white', canvas: '', mark: '/mark.svg', credit: 'Test' };
const run = vi.fn();
const withControl: CardView = { progress: null, state: 'Four layers on top', ends: 'Ends when you scrub it off.', yours: false, report: 'The last save did not get through.', controls: [{ kind: 'press', label: 'Wash it', run }], notes: {} };
const withNone: CardView = { progress: null, state: 'Nothing to press', ends: 'Ends by itself.', yours: false, controls: [], notes: {} };

/** Says `withControl`. */
function Controlled({ show, children }: EffectProps) {
  useEffect(() => { show(withControl); }, [show]);
  return <>{children}</>;
}
/** Says a view with no controls. */
function Bare({ show, children }: EffectProps) {
  useEffect(() => { show(withNone); }, [show]);
  return <>{children}</>;
}
/** Says the view with a control, or the one with none, as the test flips it. */
const flip: { set: (on: boolean) => void } = { set: () => {} };
function Flipping({ show, children }: EffectProps) {
  const [on, setOn] = useState(true);
  flip.set = setOn;
  useEffect(() => { show(on ? withControl : withNone); }, [show, on]);
  return <>{children}</>;
}

const KEYS = ['k1', 'k2', 'k3', 'k4'] as const;
const instance = { ...testInstance, cards: KEYS.map((key, i) => ({ ...testInstance.cards[0]!, key, name: `Card ${i + 1}` })) };
const cardUi = (key: string, extra: Partial<CardUi> = {}): CardUi => ({ key, effect: () => 'Does a thing. And more.', summary: `Summary of ${key}.`, art, ...extra });
/* Card 1 has a control, Card 2 has no effect at all, Card 3 has an effect whose view has no controls, Card 4 flips between the two views. */
const cards: CardUi[] = [cardUi('k1', { Effect: Controlled }), cardUi('k2'), cardUi('k3', { Effect: Bare }), cardUi('k4', { Effect: Flipping })];

function world() {
  const fake = buildWorld(undefined, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const spritey = fake.seed.character(fake.seed.account('other2'), 'Spritey', 'face');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const gloomba = fake.seed.character(other, 'Gloomba', 'heel');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const second = fake.seed.post(thread, spritey, 'post 2');
  fake.signInAs(me);
  const play = (kind: string, by = gloomba) => { fake.clock.advance(60_000); return fake.seed.card(by, second, kind, { message: `${kind} by ${by}` }); };
  return { fake, spritey, pipe, gloomba, thread, second, play };
}
type World = ReturnType<typeof world>;

async function show(w: World) {
  const doc = (await w.fake.threadPage(w.thread, { page: null, seq: null }, null, []))!;
  renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}`, instance, cards, boot: await w.fake.boot() });
}
const article = (seq: number) => screen.findByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') });
const markOf = async (card: string) => within(await article(2)).findByRole('button', { name: new RegExp(`^${card}, \\d plays?`, 'u') });
const lens = () => screen.getByRole('dialog', { name: 'Cards on this post' });
const panel = () => within(lens()).getByRole('tabpanel');
const box = () => within(lens()).queryByRole('group', { name: 'Controls' });
const tab = (name: string) => within(lens()).getByRole('tab', { name });
const before = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
/** A world with the given kinds played on post 2, shown, with the Lens open on the first of them. */
async function opened(...kinds: string[]) {
  const w = world();
  for (const k of kinds) w.play(k);
  await show(w);
  await userEvent.click(await markOf(`Card ${kinds[0]!.slice(1)}`));
  return w;
}

describe('the box', () => {
  test('holds the state, the ends, the report and the control\'s button, in that order, with the card\'s line before it and Who\'s button after, both outside', async () => {
    await opened('k1');
    const group = box()!;
    expect(group).not.toBeNull();
    const state = panel().querySelector('.kb-lens-line')!;
    const ends = panel().querySelector('.kb-lens-ends')!;
    const report = panel().querySelector('.kb-lens-report')!;
    const button = within(group).getByRole('button', { name: 'Wash it' });
    for (const part of [state, ends, report]) expect(group).toContainElement(part as HTMLElement);
    expect(before(state, ends)).toBe(true);
    expect(before(ends, report)).toBe(true);
    expect(before(report, button)).toBe(true);
    const about = panel().querySelector('.kb-lens-about')!;
    expect(group).not.toContainElement(about as HTMLElement);
    expect(before(about, group)).toBe(true);
    const fold = panel().querySelector<HTMLElement>('.kb-lens-fold')!;
    expect(group).not.toContainElement(fold);
    expect(before(group, fold)).toBe(true);
  });

  test('[holds] a view with no controls, and a card with no effect at all, draw no box, and the state still shows after the card\'s line and before Who\'s button', async () => {
    const w = world();
    w.play('k2'); w.play('k3');
    await show(w);
    await userEvent.click(await markOf('Card 2'));
    for (const name of ['Card 2', 'Card 3']) {
      await userEvent.click(tab(name));
      expect(box()).toBeNull();
      const about = panel().querySelector('.kb-lens-about')!;
      const state = panel().querySelector('.kb-lens-line')!;
      const fold = panel().querySelector('.kb-lens-fold')!;
      expect(state.textContent).not.toBe('');
      expect(before(about, state)).toBe(true);
      expect(before(state, fold)).toBe(true);
    }
  });

  test('when the effect\'s view changes from one control to none while the Lens is open the box goes and the new view\'s state shows; changing back brings the box', async () => {
    await opened('k4');
    expect(box()).not.toBeNull();
    act(() => flip.set(false));
    expect(box()).toBeNull();
    expect(panel().querySelector('.kb-lens-line')).toHaveTextContent('Nothing to press');
    act(() => flip.set(true));
    expect(box()).not.toBeNull();
    expect(within(box()!).getByRole('button', { name: 'Wash it' })).toBeInTheDocument();
  });

  test('beside a card that has the box, moving to the tab of a card with no controls draws no box', async () => {
    const w = world();
    w.play('k1'); w.play('k2');
    await show(w);
    await userEvent.click(await markOf('Card 1'));
    expect(box()).not.toBeNull();
    await userEvent.click(tab('Card 2'));
    expect(box()).toBeNull();
    await userEvent.click(tab('Card 1'));
    expect(box()).not.toBeNull();
  });

  test('while the All grid shows there is no box, and the card\'s tab has it again after', async () => {
    await opened('k1', 'k2');
    expect(box()).not.toBeNull();
    const row = within(lens()).getByRole('tablist');
    Object.defineProperty(row, 'clientWidth', { configurable: true, value: 330 });
    Object.defineProperty(row, 'scrollWidth', { configurable: true, value: 700 });
    fireEvent.scroll(row);
    await userEvent.click(await within(lens()).findByRole('button', { name: 'All 2' }));
    expect(lens().querySelector('.kb-lens-kinds')).not.toBeNull();
    expect(box()).toBeNull();
    await userEvent.click(within(lens()).getByRole('button', { name: 'All 2' }));
    expect(box()).not.toBeNull();
  });

  test('on the visit\'s tab there is no box, and a card\'s tab beside it has one', async () => {
    const w = world();
    w.play('k1');
    const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod');
    w.fake.seed.visit(clerk, w.second, { at: w.fake.clock.now(), endsInMs: 161 * 60_000, line: 'Routine inspection.' });
    await show(w);
    await userEvent.click(await within(await article(2)).findByRole('button', { name: /to this post.*Opens the visit\.$/u }));
    const visit = screen.getByRole('dialog', { name: /^Visit/u });
    expect(within(visit).queryByRole('group', { name: 'Controls' })).toBeNull();
    await userEvent.click(within(visit).getByRole('tab', { name: 'Card 1' }));
    expect(within(visit).queryByRole('group', { name: 'Controls' })).not.toBeNull();
    await userEvent.click(within(visit).getAllByRole('tab')[0]!);
    expect(within(visit).queryByRole('group', { name: 'Controls' })).toBeNull();
  });

  test('[holds] pressing the control runs it once', async () => {
    run.mockClear();
    await opened('k1');
    await userEvent.click(within(lens()).getByRole('button', { name: 'Wash it' }));
    expect(run).toHaveBeenCalledTimes(1);
  });
});
