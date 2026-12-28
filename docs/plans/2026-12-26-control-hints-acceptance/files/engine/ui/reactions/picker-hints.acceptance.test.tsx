/**
 * Acceptance: the React menu shows the control hints (docs/plans/2026-12-26-control-hints-plan.md, Task 2). Written from
 * the plan's Spec before the code; laid in unchanged by the build.
 *
 * That an arrow key was pressed is remembered for the life of the page, so each test takes fresh modules (`vi.resetModules`
 * and dynamic imports), which stand for a fresh page. jsdom has no `matchMedia`; a test that needs a device stubs one. The
 * row's tally and the reader's own reactions are kept in stores the row reads through a small interface, written here as
 * plain objects of that shape, since the stores' own modules are not this task's boundary.
 */
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

beforeEach(() => { vi.resetModules(); });
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

const LINE = 'Arrow keys: Move. Enter: React.';

/** `coarse` or `fine`: a device whose `(pointer: coarse)` matches or not. `none`: no `matchMedia` at all. Every other query does not match. */
type Device = 'coarse' | 'fine' | 'none';
function device(kind: Device) {
  vi.stubGlobal('matchMedia', kind === 'none' ? undefined : (media: string) => ({
    media,
    matches: kind === 'coarse' && /\(\s*pointer\s*:\s*coarse\s*\)/.test(media),
    onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {},
  }));
}

function tallyStore(counts: Readonly<Record<string, number>> = {}) {
  const held = Object.freeze({ ...counts });
  return { get: () => held, merge: () => false, subscribe: () => () => {} };
}

function mineStore(held: readonly object[]) {
  const none = Object.freeze([]);
  return { pending: () => none, hold: () => false, release: () => null, get: () => held, add: () => false, merge: () => false, subscribe: () => () => {} };
}

/** Another player's post, with `sent` the kinds the reader has already left on it, and the picker opened from its React button. */
async function opened(sent: readonly string[] = []) {
  const { buildWorld, renderIn } = await import('../test-world.tsx');
  const { Reactions } = await import('./Reactions.tsx');
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const { act: theirs } = fake.seed.thread('general', spritey, 'A thread', 'their post');
  fake.signInAs(me);
  const held = Object.freeze(sent.map((kind) => ({ act: theirs, kind, character: pipe })));
  renderIn(fake, <Reactions act={theirs} author={spritey} authorName="Spritey" tallies={tallyStore() as never} mine={mineStore(held) as never} />);
  await userEvent.click(await screen.findByRole('button', { name: 'React' }));
  return screen.getByRole('dialog', { name: /^React to / });
}

/** The picker opened with `onlyNew`, as a card that draws the reactions opens it, on another player's post that already holds `fire`. */
async function openedNew() {
  const { buildWorld, renderIn } = await import('../test-world.tsx');
  const { useReactionRow } = await import('./Reactions.tsx');
  const { useRef } = await import('react');
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const { act: theirs } = fake.seed.thread('general', spritey, 'A thread', 'their post');
  fake.signInAs(me);
  const tallies = tallyStore({ fire: 1 });
  const mine = mineStore([]);
  const Opener = () => {
    const row = useReactionRow({ act: theirs, author: spritey, tallies: tallies as never, mine: mine as never });
    const ref = useRef<HTMLButtonElement>(null);
    return <><button ref={ref} type="button" onClick={() => row.picker.open(ref, true)}>Open new</button>{row.picker.node}</>;
  };
  renderIn(fake, <Opener />);
  await userEvent.click(await screen.findByRole('button', { name: 'Open new' }));
  const dialog = screen.getByRole('dialog', { name: /^React to / });
  expect(within(dialog).queryByRole('button', { name: /^Fire, Hype/ })).toBeNull();
  return dialog;
}

/** Whether the picker holds the line as text a screen reader is given. */
const holdsLine = (dialog: HTMLElement) => [...dialog.querySelectorAll('*')].some((el) => el.textContent === LINE && !el.closest('[aria-hidden="true"]'));
const kind = (dialog: HTMLElement, name: string) => within(dialog).getByRole('button', { name });

describe('with a reaction left, on a device that is not a touch one', () => {
  for (const [what, on] of [['(pointer: coarse) does not match', 'fine'], ['there is no matchMedia', 'none']] as const) {
    test(`where ${what}, the picker holds the line`, async () => {
      device(on);
      const dialog = await opened();
      expect(holdsLine(dialog)).toBe(true);
    });

    test(`where ${what}, it still holds the line with one reaction left of three`, async () => {
      device(on);
      const dialog = await opened(['fire', 'tea']);
      expect(holdsLine(dialog)).toBe(true);
    });
  }
});

describe('with a reaction left, where (pointer: coarse) matches', () => {
  /* The test world's grid: tomato top left, fire top right, zzz bottom left, tea bottom right. */
  const MOVES = [
    ['ArrowRight', 'Tomato, Heat', 'Fire, Hype'],
    ['ArrowDown', 'Tomato, Heat', 'Zzz, Groan'],
    ['ArrowLeft', 'Fire, Hype', 'Tomato, Heat'],
    ['ArrowUp', 'Zzz, Groan', 'Tomato, Heat'],
  ] as const;
  for (const [key, from, to] of MOVES) {
    test(`the picker does not hold the line until ${key} is pressed in it, and that arrow still moves focus to the next kind`, async () => {
      device('coarse');
      const dialog = await opened();
      act(() => kind(dialog, from).focus());
      expect(holdsLine(dialog)).toBe(false);
      expect(dialog).not.toHaveTextContent('Arrow keys');
      await userEvent.keyboard(`{${key}}`);
      expect(holdsLine(dialog)).toBe(true);
      expect(document.activeElement).toBe(kind(dialog, to));
    });
  }
});

describe('the old line', () => {
  for (const on of ['fine', 'none', 'coarse'] as const) {
    test(`its words are nowhere in the picker on a ${on} device, before or after an arrow`, async () => {
      device(on);
      const dialog = await opened(['fire']);
      const gone = () => {
        expect(dialog.textContent).not.toContain('Outlined');
        expect(dialog.textContent).not.toContain('Arrow keys move, Enter reacts');
      };
      gone();
      act(() => kind(dialog, 'Tomato, Heat').focus());
      await userEvent.keyboard('{ArrowRight}');
      gone();
    });
  }
});

describe('with no reaction left', () => {
  for (const on of ['fine', 'none', 'coarse'] as const) {
    test(`the picker holds no control hint on a ${on} device, before or after an arrow [holds]`, async () => {
      device(on);
      const dialog = await opened(['fire', 'tea', 'zzz']);
      expect(dialog).toHaveTextContent('You have left all 3 of your reactions on this post.');
      const none = () => {
        expect(dialog.querySelector('.kb-control-hints, [data-kb-key]')).toBeNull();
        expect(dialog).not.toHaveTextContent('Arrow keys');
      };
      none();
      await userEvent.keyboard('{ArrowRight}');
      none();
    });
  }
});

describe('a kind already sent', () => {
  for (const on of ['fine', 'none', 'coarse'] as const) {
    test(`keeps its name ending "your reaction" and is aria-disabled on a ${on} device [holds]`, async () => {
      device(on);
      const dialog = await opened(['fire']);
      expect(kind(dialog, 'Fire, Hype, your reaction')).toHaveAttribute('aria-disabled', 'true');
      expect(kind(dialog, 'Tomato, Heat')).not.toHaveAttribute('aria-disabled');
    });
  }
});

describe('a picker that offers only new kinds', () => {
  for (const on of ['fine', 'none'] as const) {
    test(`holds the line on a ${on} device, and none of the old words`, async () => {
      device(on);
      const dialog = await openedNew();
      expect(holdsLine(dialog)).toBe(true);
      expect(dialog.textContent).not.toContain('Outlined');
      expect(dialog.textContent).not.toContain('Arrow keys move, Enter reacts');
    });
  }

  test('where (pointer: coarse) matches, holds the line only once an arrow is pressed in it, and the arrow still moves focus', async () => {
    device('coarse');
    const dialog = await openedNew();
    act(() => kind(dialog, 'Tomato, Heat').focus());
    expect(holdsLine(dialog)).toBe(false);
    expect(dialog.textContent).not.toContain('Outlined');
    await userEvent.keyboard('{ArrowDown}');
    expect(holdsLine(dialog)).toBe(true);
    expect(document.activeElement).toBe(kind(dialog, 'Zzz, Groan'));
  });
});
