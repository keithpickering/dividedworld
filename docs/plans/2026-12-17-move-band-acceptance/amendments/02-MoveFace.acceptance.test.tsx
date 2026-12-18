/**
 * Acceptance (the move band plan, Task 5): the move band's face. What stands on the band's pane for a move, drawn from a `MoveCard` by props
 * alone: the sentence a screen reader gets, the star, the kind `Move`, the meta, the label, the chip with its halves, blade, meter and scan, the
 * bloom, the chevron and plate where the move has ended, the ghost word, the move's own line, the sub and the controls. "Hidden" means the
 * element or an ancestor has aria-hidden="true", and "read" that none has.
 */
import { cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, test } from 'vitest';
import { MoveFace } from './MoveFace.tsx';
import type { MoveCard } from './move-card.ts';

afterEach(cleanup);

/** A card spelled out: the face is read from the card's shape, not from the card function. */
const force: MoveCard = {
  state: 'force', story: 'land', label: 'The Boss renamed this board', title: 'Board renamed', chip: { text: 'WAY OUT: 6 OF 12 POSTERS', meter: 0.5, lit: false }, plate: null,
  ghost: 'In force', sub: 'Landed Dec 10 · Counted Dec 12', said: 'The Boss renamed this board. It is in force. 6 of 12 posters, counted Dec 12.', playKey: 'move-1',
};
const done: MoveCard = {
  state: 'ended', story: 'met', label: 'The Boss renamed this board', title: 'Board renamed', chip: { text: 'WAY OUT: MET', meter: 1, lit: true }, plate: { word: 'Demand met', cap: 'met', hollow: false },
  ghost: 'Demand met', sub: 'Landed Dec 10 · Ended Dec 14', said: 'The Boss renamed this board. It has ended: its demand was met.', playKey: 'move-1:end-1',
};

interface Extra { readonly card?: MoveCard; readonly controls?: ReactNode }
const draw = (extra: Extra = {}) => {
  const { container } = render(
    <MoveFace
      card={extra.card ?? force}
      star={<span data-testid="the-star">S</span>}
      meta={<a data-testid="the-meta" href="#act">Dec 10</a>}
      line={<span data-testid="the-line">The Boss has spoken.</span>}
      {...(extra.controls === undefined ? {} : { controls: extra.controls })}
    />,
  );
  const root = container.firstElementChild as HTMLElement;
  return { container, root };
};
const all = (root: HTMLElement, sel: string): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(sel)];
const one = (root: HTMLElement, sel: string): HTMLElement => {
  const got = all(root, sel);
  expect(got, sel).toHaveLength(1);
  return got[0]!;
};
const hidden = (el: HTMLElement): boolean => el.closest('[aria-hidden="true"]') !== null;
const before = (a: HTMLElement, b: HTMLElement): boolean => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('the move face\'s root', () => {
  test('is the one element rendered: a div with the class kb-move-face', () => {
    const { container, root } = draw();
    expect(container.children).toHaveLength(1);
    expect(root.tagName).toBe('DIV');
    expect(root.classList.contains('kb-move-face')).toBe(true);
  });

  test('says the card\'s story and state', () => {
    expect(draw().root.getAttribute('data-kb-move-story')).toBe('land');
    expect(draw().root.getAttribute('data-kb-move-state')).toBe('force');
    cleanup();
    const ended = draw({ card: { ...done, story: 'short' } }).root;
    expect(ended.getAttribute('data-kb-move-story')).toBe('short');
    expect(ended.getAttribute('data-kb-move-state')).toBe('ended');
  });
});

describe('what a move face draws', () => {
  test('the sentence is one visually hidden paragraph saying the card\'s sentence, read by a screen reader, and the first thing in the face', () => {
    const { root } = draw();
    const said = one(root, '.kb-event-said');
    expect(said.tagName).toBe('P');
    expect(said.classList.contains('kb-visually-hidden')).toBe(true);
    expect(said.textContent).toBe(force.said);
    expect(hidden(said)).toBe(false);
    for (const other of all(root, '*')) if (other !== said && !said.contains(other)) expect(before(said, other) || other.contains(said), `${other.className} follows the sentence`).toBe(true);
    cleanup();
    expect(one(draw({ card: done }).root, '.kb-event-said').textContent).toBe(done.said);
  });

  test('the star holds the star and is hidden', () => {
    const star = one(draw().root, '.kb-event-star');
    expect(star.querySelector('[data-testid="the-star"]')).not.toBeNull();
    expect(hidden(star)).toBe(true);
  });

  test('the kind says Move and is hidden', () => {
    const kind = one(draw().root, '.kb-event-kind');
    expect(kind.textContent).toBe('Move');
    expect(hidden(kind)).toBe(true);
  });

  test('the meta holds the meta and is read', () => {
    const meta = one(draw().root, '.kb-event-meta');
    expect(meta.querySelector('[data-testid="the-meta"]')).not.toBeNull();
    expect(hidden(meta)).toBe(false);
  });

  test('the name says the card\'s title and is hidden', () => {
    const name = one(draw().root, '.kb-event-name');
    expect(name.textContent).toBe('Board renamed');
    expect(hidden(name)).toBe(true);
    cleanup();
    expect(one(draw({ card: { ...force, title: 'Board created' } }).root, '.kb-event-name').textContent).toBe('Board created');
  });

  test('one bloom is drawn, and is hidden', () => {
    expect(hidden(one(draw().root, '.kb-event-bloom'))).toBe(true);
  });

  test('one ghost word says the card\'s ghost, and is hidden', () => {
    const ghost = one(draw().root, '.kb-event-ghost');
    expect(ghost.textContent).toBe('In force');
    expect(hidden(ghost)).toBe(true);
    cleanup();
    expect(one(draw({ card: done }).root, '.kb-event-ghost').textContent).toBe('Demand met');
  });

  test('the line holds the move\'s sentence and is read', () => {
    const line = one(draw().root, '.kb-event-line');
    expect(line.querySelector('[data-testid="the-line"]')).not.toBeNull();
    expect(hidden(line)).toBe(false);
  });

  test('the sub says the card\'s sub and is read', () => {
    const sub = one(draw().root, '.kb-move-sub');
    expect(sub.textContent).toBe('Landed Dec 10 · Counted Dec 12');
    expect(hidden(sub)).toBe(false);
    cleanup();
    expect(one(draw({ card: done }).root, '.kb-move-sub').textContent).toBe('Landed Dec 10 · Ended Dec 14');
  });
});

describe('the chip', () => {
  test('one chip is drawn, hidden, with two halves that each say the chip\'s text, and one blade', () => {
    const chip = one(draw().root, '.kb-move-chip');
    expect(hidden(chip)).toBe(true);
    const halves = all(chip, '.kb-event-half');
    expect(halves).toHaveLength(2);
    for (const half of halves) expect(half.textContent).toBe('WAY OUT: 6 OF 12 POSTERS');
    expect(all(chip, '.kb-event-blade')).toHaveLength(1);
    cleanup();
    for (const half of all(one(draw({ card: done }).root, '.kb-move-chip'), '.kb-event-half')) expect(half.textContent).toBe('WAY OUT: MET');
  });

  test('is lit exactly when the card\'s chip is', () => {
    expect(one(draw().root, '.kb-move-chip').hasAttribute('data-kb-lit')).toBe(false);
    cleanup();
    expect(one(draw({ card: done }).root, '.kb-move-chip').hasAttribute('data-kb-lit')).toBe(true);
  });

  test('has a meter exactly when the chip has one, set to the meter times 100 as a percentage', () => {
    for (const [meter, want] of [[0.5, '50%'], [1, '100%'], [0.25, '25%'], [0, '0%']] as const) {
      cleanup();
      const chip = one(draw({ card: { ...force, chip: { ...force.chip, meter } } }).root, '.kb-move-chip');
      const m = one(chip, '.kb-move-meter');
      expect(m.style.getPropertyValue('--kb-move-meter'), String(meter)).toBe(want);
    }
  });

  test('[holds] has no meter where the chip has none', () => {
    const { root } = draw({ card: { ...force, chip: { text: 'WAY OUT: NOT COUNTED YET', meter: null, lit: false } } });
    expect(all(root, '.kb-move-meter')).toHaveLength(0);
  });

  test('a short story has one scan inside the chip', () => {
    const { root } = draw({ card: { ...done, story: 'short' } });
    expect(all(one(root, '.kb-move-chip'), '.kb-event-scan')).toHaveLength(1);
    expect(all(root, '.kb-event-scan')).toHaveLength(1);
  });

  test('[holds] no other story has a scan', () => {
    for (const story of ['land', 'met', 'drain', 'struck', 'handover'] as const) {
      cleanup();
      expect(all(draw({ card: { ...done, story } }).root, '.kb-event-scan'), story).toHaveLength(0);
    }
  });
});

describe('the plate', () => {
  test('[holds] a move in force has no chevron and no plate', () => {
    const { root } = draw();
    expect(all(root, '.kb-event-chevron')).toHaveLength(0);
    expect(all(root, '.kb-event-plate')).toHaveLength(0);
  });

  test('an ended move has one chevron and one plate, each hidden', () => {
    const { root } = draw({ card: done });
    expect(hidden(one(root, '.kb-event-chevron'))).toBe(true);
    expect(hidden(one(root, '.kb-event-plate'))).toBe(true);
  });

  test('the plate has the plate\'s cap, one cap, one word that says the plate\'s word, and one glint', () => {
    const plate = one(draw({ card: done }).root, '.kb-event-plate');
    expect(plate.getAttribute('data-kb-cap')).toBe('met');
    expect(plate.hasAttribute('data-kb-hollow')).toBe(false);
    expect(all(plate, '.kb-event-cap')).toHaveLength(1);
    expect(one(plate, '.kb-event-word').textContent).toBe('Demand met');
    expect(all(plate, '.kb-event-glint')).toHaveLength(1);
  });

  test('a hollow plate says so, and a cap and a word are the card\'s', () => {
    const plate = one(draw({ card: { ...done, story: 'handover', plate: { word: 'Set aside', cap: 'hand', hollow: true } } }).root, '.kb-event-plate');
    expect(plate.getAttribute('data-kb-cap')).toBe('hand');
    expect(plate.hasAttribute('data-kb-hollow')).toBe(true);
    expect(one(plate, '.kb-event-word').textContent).toBe('Set aside');
    cleanup();
    const gone = one(draw({ card: { ...done, story: 'drain', plate: { word: 'Ran out', cap: 'gone', hollow: false } } }).root, '.kb-event-plate');
    expect(gone.getAttribute('data-kb-cap')).toBe('gone');
    expect(gone.hasAttribute('data-kb-hollow')).toBe(false);
  });
});

describe('the controls', () => {
  test('[holds] there are none where none are given', () => {
    expect(all(draw().root, '.kb-event-controls')).toHaveLength(0);
  });

  test('where they are given, one holds them and is read', () => {
    const controls = one(draw({ controls: <button type="button" data-testid="the-controls">Go</button> }).root, '.kb-event-controls');
    expect(controls.querySelector('[data-testid="the-controls"]')).not.toBeNull();
    expect(hidden(controls)).toBe(false);
  });
});

describe('what a move face does not draw', () => {
  test('[holds] no from, no mount, no shutters and no effect', () => {
    for (const card of [force, done]) {
      cleanup();
      const { root } = draw({ card });
      for (const sel of ['.kb-event-from', '.kb-event-mount', '.kb-event-shutters', '.kb-event-effect']) expect(all(root, sel), sel).toHaveLength(0);
    }
  });
});
