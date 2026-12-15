/**
 * Acceptance (the event band plan, Task 4): the band's face. What stands on the band's pane, drawn from an EventCard
 * by props alone: its root, the sentence a screen reader gets, the star, the name, the plates, the line, the effect
 * and the controls, and which of them are hidden from a screen reader.
 */
import { cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, test } from 'vitest';
import { EventFace } from './EventFace.tsx';
import type { EventCard } from './event.ts';

afterEach(cleanup);

const C = (key: string): string => `Class ${key}`;
const date = (iso: string): string => `on ${iso}`;

const reveal: EventCard = { kind: 'reveal', story: 'unseal', from: null, to: 'ghost', line: '', effect: null, sentence: 'Mara revealed: Class ghost' };
const cutSlam: EventCard = { kind: 'turn', story: 'cut-slam', from: 'a', to: 'b', line: '', effect: null, sentence: 'Mara has Turned from Class a to Class b.' };
const cutMount: EventCard = { kind: 'turn', story: 'cut-mount', from: 'a', to: null, line: '', effect: null, sentence: 'Mara has Turned, leaving Class a.' };
const slam: EventCard = { kind: 'turn', story: 'slam', from: null, to: 'b', line: '', effect: null, sentence: 'Mara has Turned to Class b.' };
const scan: EventCard = { kind: 'turn', story: 'scan', from: null, to: null, line: '', effect: null, sentence: 'Mara has Turned.' };

interface Extra {
  readonly pattern?: (key: string) => string | undefined;
  readonly controls?: ReactNode;
}
const draw = (card: EventCard, extra: Extra = {}) => {
  const { container } = render(
    <EventFace
      card={card}
      name="Mara"
      className={C}
      star={<span data-testid="the-star">S</span>}
      meta={<a data-testid="the-meta" href="#act">Dec 14</a>}
      date={date}
      {...extra}
    />,
  );
  const root = container.firstElementChild as HTMLElement;
  return { container, root };
};
const all = (root: HTMLElement, sel: string): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(sel)];
/** The one element matching, asserting there is exactly one. */
const one = (root: HTMLElement, sel: string): HTMLElement => {
  const got = all(root, sel);
  expect(got, sel).toHaveLength(1);
  return got[0]!;
};
const hidden = (el: HTMLElement): boolean => el.closest('[aria-hidden="true"]') !== null;
const before = (a: HTMLElement, b: HTMLElement): boolean => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

const CARDS: readonly EventCard[] = [reveal, cutSlam, cutMount, slam, scan];

describe('the face\'s root', () => {
  test('is the one element rendered: a div with the class kb-event-face', () => {
    for (const card of CARDS) {
      const { container, root } = draw(card);
      expect(container.children).toHaveLength(1);
      expect(root.tagName).toBe('DIV');
      expect(root.classList.contains('kb-event-face')).toBe(true);
      cleanup();
    }
  });

  test('says its card\'s kind and story', () => {
    for (const card of CARDS) {
      const { root } = draw(card);
      expect(root.getAttribute('data-kb-event-kind')).toBe(card.kind);
      expect(root.getAttribute('data-kb-event-story')).toBe(card.story);
      cleanup();
    }
  });
});

describe('what is always drawn', () => {
  test('the sentence is one visually hidden paragraph, read by a screen reader', () => {
    for (const card of CARDS) {
      const { root } = draw(card);
      const said = one(root, '.kb-event-said');
      expect(said.tagName).toBe('P');
      expect(said.classList.contains('kb-visually-hidden')).toBe(true);
      expect(said.textContent).toBe(card.sentence);
      expect(hidden(said)).toBe(false);
      cleanup();
    }
  });

  test('the star holds the star and is hidden', () => {
    const { root } = draw(reveal);
    const star = one(root, '.kb-event-star');
    expect(star.querySelector('[data-testid="the-star"]')).not.toBeNull();
    expect(hidden(star)).toBe(true);
  });

  test('the kind says Reveal for a reveal and Turn for a Turn, and is hidden', () => {
    const r = one(draw(reveal).root, '.kb-event-kind');
    expect(r.textContent).toBe('Reveal');
    expect(hidden(r)).toBe(true);
    cleanup();
    for (const card of [cutSlam, cutMount, slam, scan]) {
      const t = one(draw(card).root, '.kb-event-kind');
      expect(t.textContent).toBe('Turn');
      expect(hidden(t)).toBe(true);
      cleanup();
    }
  });

  test('the meta holds the meta and is read', () => {
    const { root } = draw(reveal);
    const meta = one(root, '.kb-event-meta');
    expect(meta.querySelector('[data-testid="the-meta"]')).not.toBeNull();
    expect(hidden(meta)).toBe(false);
  });

  test('the name says the name and is hidden', () => {
    const name = one(draw(reveal).root, '.kb-event-name');
    expect(name.textContent).toBe('Mara');
    expect(hidden(name)).toBe(true);
  });
});

describe('the class a Turn leaves', () => {
  test('is drawn as a hollow plate of two halves, each saying the class, and is hidden', () => {
    const { root } = draw(cutSlam);
    const from = one(root, '.kb-event-from');
    expect(from.getAttribute('data-kb-class')).toBe('a');
    const halves = all(from, '.kb-event-half');
    expect(halves).toHaveLength(2);
    for (const half of halves) expect(half.textContent).toBe('Class a');
    expect(hidden(from)).toBe(true);
  });

  test('comes with a hidden chevron', () => {
    const { root } = draw(cutMount);
    expect(hidden(one(root, '.kb-event-chevron'))).toBe(true);
    expect(one(root, '.kb-event-from').getAttribute('data-kb-class')).toBe('a');
  });

  test('is not drawn, nor the chevron, where the card leaves no class', () => {
    for (const card of [reveal, slam, scan]) {
      const { root } = draw(card);
      expect(one(root, '.kb-event-said')).not.toBeNull();
      expect(all(root, '.kb-event-from')).toHaveLength(0);
      expect(all(root, '.kb-event-chevron')).toHaveLength(0);
      cleanup();
    }
  });
});

describe('the class a band lands on', () => {
  test('is a plate that says the class, with one word and one cap, and is hidden', () => {
    for (const card of [reveal, cutSlam, slam]) {
      const { root } = draw(card);
      const plate = one(root, '.kb-event-plate');
      expect(plate.getAttribute('data-kb-class')).toBe(card.to);
      expect(one(plate, '.kb-event-word').textContent).toBe(`Class ${card.to}`);
      one(plate, '.kb-event-cap');
      expect(hidden(plate)).toBe(true);
      cleanup();
    }
  });

  test('has its pattern as an inline --kb-event-pattern where the pattern gives a string', () => {
    const seen: string[] = [];
    const pattern = (key: string): string => {
      seen.push(key);
      return 'repeating-linear-gradient(45deg, red, blue)';
    };
    const { root } = draw(cutSlam, { pattern });
    const plate = one(root, '.kb-event-plate');
    expect(plate.style.getPropertyValue('--kb-event-pattern')).toBe('repeating-linear-gradient(45deg, red, blue)');
    expect(seen).toContain('b');
    expect(seen).not.toContain('a');
  });

  test('has no --kb-event-pattern where the pattern gives undefined', () => {
    const { root } = draw(slam, { pattern: () => undefined });
    const plate = one(root, '.kb-event-plate');
    expect(plate.getAttribute('data-kb-class')).toBe('b');
    expect(plate.style.getPropertyValue('--kb-event-pattern')).toBe('');
  });

  test('has no --kb-event-pattern where there is no pattern function', () => {
    const { root } = draw(slam);
    const plate = one(root, '.kb-event-plate');
    expect(plate.getAttribute('data-kb-class')).toBe('b');
    expect(plate.style.getPropertyValue('--kb-event-pattern')).toBe('');
  });

  test('has a hidden ghost word that says the class', () => {
    for (const card of [reveal, cutSlam, slam]) {
      const { root } = draw(card);
      const ghost = one(root, '.kb-event-ghost');
      expect(ghost.textContent).toBe(`Class ${card.to}`);
      expect(hidden(ghost)).toBe(true);
      cleanup();
    }
  });

  test('is a mount that says Class not named, and no plate or ghost, where the card names no class', () => {
    for (const card of [cutMount, scan]) {
      const { root } = draw(card);
      const mount = one(root, '.kb-event-mount');
      expect(mount.textContent).toBe('Class not named');
      expect(hidden(mount)).toBe(true);
      expect(all(root, '.kb-event-plate')).toHaveLength(0);
      expect(all(root, '.kb-event-ghost')).toHaveLength(0);
      cleanup();
    }
  });

  test('has no mount where the card names a class', () => {
    for (const card of [reveal, cutSlam, slam]) {
      const { root } = draw(card);
      expect(one(root, '.kb-event-plate')).not.toBeNull();
      expect(all(root, '.kb-event-mount')).toHaveLength(0);
      cleanup();
    }
  });
});

describe('a reveal\'s line', () => {
  test('is the message between curly quotation marks, and hidden', () => {
    const { root } = draw({ ...reveal, line: 'Surprise!' });
    const line = one(root, '.kb-event-line');
    expect(line.textContent).toBe('“Surprise!”');
    expect(hidden(line)).toBe(true);
  });

  test('holds no element: markup in the line is shown as the characters', () => {
    const { root } = draw({ ...reveal, line: '<b>x</b>' });
    const line = one(root, '.kb-event-line');
    expect(line.textContent).toBe('“<b>x</b>”');
    expect(line.querySelector('*')).toBeNull();
  });

  test('is not drawn where the line is empty', () => {
    const { root } = draw(reveal);
    expect(one(root, '.kb-event-said')).not.toBeNull();
    expect(all(root, '.kb-event-line')).toHaveLength(0);
  });
});

describe('a Turn\'s effect', () => {
  test('says it takes effect at the next settlement, hidden, where it is ahead', () => {
    const { root } = draw({ ...cutSlam, effect: { state: 'ahead' } });
    const effect = one(root, '.kb-event-effect');
    expect(effect.textContent).toBe('Takes effect at the next settlement');
    expect(hidden(effect)).toBe(true);
  });

  test('says when it took effect, in the date function\'s words, hidden, where it has landed', () => {
    const { root } = draw({ ...cutSlam, effect: { state: 'landed', at: '2026-12-01T10:00:00Z' } });
    const effect = one(root, '.kb-event-effect');
    expect(effect.textContent).toBe('Took effect on 2026-12-01T10:00:00Z');
    expect(hidden(effect)).toBe(true);
  });

  test('is not drawn where the card has no effect', () => {
    const { root } = draw(cutSlam);
    expect(one(root, '.kb-event-said')).not.toBeNull();
    expect(all(root, '.kb-event-effect')).toHaveLength(0);
  });
});

describe('the controls', () => {
  test('are held, and read, where they are given', () => {
    const { root } = draw(reveal, { controls: <button type="button" data-testid="replay">Replay</button> });
    const controls = one(root, '.kb-event-controls');
    expect(controls.querySelector('[data-testid="replay"]')).not.toBeNull();
    expect(hidden(controls)).toBe(false);
  });

  test('are not drawn where none are given', () => {
    const { root } = draw(reveal);
    expect(one(root, '.kb-event-said')).not.toBeNull();
    expect(all(root, '.kb-event-controls')).toHaveLength(0);
  });
});

describe('the document\'s order', () => {
  test('the sentence comes before everything else the face draws', () => {
    const { root } = draw(
      { ...cutSlam, line: 'x', effect: { state: 'ahead' } },
      { controls: <button type="button">Replay</button> },
    );
    const said = one(root, '.kb-event-said');
    const others = ['.kb-event-star', '.kb-event-kind', '.kb-event-meta', '.kb-event-name', '.kb-event-from', '.kb-event-chevron',
      '.kb-event-plate', '.kb-event-ghost', '.kb-event-effect', '.kb-event-controls'];
    for (const sel of others) expect(before(said, one(root, sel)), sel).toBe(true);
  });

  test('the class left comes before the chevron, which comes before the plate', () => {
    const { root } = draw(cutSlam);
    const from = one(root, '.kb-event-from');
    const chevron = one(root, '.kb-event-chevron');
    const plate = one(root, '.kb-event-plate');
    expect(before(from, chevron)).toBe(true);
    expect(before(chevron, plate)).toBe(true);
  });

  test('the class left comes before the chevron, which comes before the mount', () => {
    const { root } = draw(cutMount);
    const from = one(root, '.kb-event-from');
    const chevron = one(root, '.kb-event-chevron');
    const mount = one(root, '.kb-event-mount');
    expect(before(from, chevron)).toBe(true);
    expect(before(chevron, mount)).toBe(true);
  });
});
