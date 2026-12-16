/**
 * Acceptance (the debut band plan, Task 5): the debut's face. What stands on the band's pane for a first post, drawn from the debut
 * card (`debutCard(name)`, exactly the card spelled out below) by props alone: the sentence a screen reader gets, the star, the kind
 * `Debut`, the meta, the name with its glint, the bloom and the ghost word, and none of what a class's story draws. "Hidden" means the
 * element or an ancestor has aria-hidden="true", and "read" that none has.
 */
import { cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { EventFace } from './EventFace.tsx';
import type { EventCard } from './event.ts';

afterEach(cleanup);

const date = (iso: string): string => `on ${iso}`;

/** What `debutCard('Mara')` is, spelled out: the face is read from the card's shape, not from the card function. */
const card: EventCard = { kind: 'debut', story: 'debut', from: null, to: null, line: '', effect: null, sentence: 'Mara debuts.' };

interface Extra {
  readonly name?: string;
  readonly controls?: ReactNode;
  readonly className?: (key: string) => string;
  readonly pattern?: (key: string) => string | undefined;
  readonly card?: EventCard;
}
const draw = (extra: Extra = {}) => {
  const className = extra.className ?? ((key: string) => `Class ${key}`);
  const { container } = render(
    <EventFace
      card={extra.card ?? card}
      name={extra.name ?? 'Mara'}
      className={className}
      star={<span data-testid="the-star">S</span>}
      meta={<a data-testid="the-meta" href="#act">Dec 15</a>}
      date={date}
      {...(extra.pattern === undefined ? {} : { pattern: extra.pattern })}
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

describe('the debut face\'s root', () => {
  test('[holds] is the one element rendered: a div with the class kb-event-face', () => {
    const { container, root } = draw();
    expect(container.children).toHaveLength(1);
    expect(root.tagName).toBe('DIV');
    expect(root.classList.contains('kb-event-face')).toBe(true);
  });

  test('[holds] says the debut kind and the debut story', () => {
    const { root } = draw();
    expect(root.getAttribute('data-kb-event-kind')).toBe('debut');
    expect(root.getAttribute('data-kb-event-story')).toBe('debut');
  });
});

describe('what a debut draws', () => {
  test('[holds] the sentence is one visually hidden paragraph saying the card\'s sentence, read by a screen reader', () => {
    const { root } = draw();
    const said = one(root, '.kb-event-said');
    expect(said.tagName).toBe('P');
    expect(said.classList.contains('kb-visually-hidden')).toBe(true);
    expect(said.textContent).toBe('Mara debuts.');
    expect(hidden(said)).toBe(false);
  });

  test('[holds] the sentence is the card\'s own words, whatever they are', () => {
    const { root } = draw({ card: { ...card, sentence: 'Quite another sentence.' } });
    expect(one(root, '.kb-event-said').textContent).toBe('Quite another sentence.');
  });

  test('[holds] the star holds the star and is hidden', () => {
    const star = one(draw().root, '.kb-event-star');
    expect(star.querySelector('[data-testid="the-star"]')).not.toBeNull();
    expect(hidden(star)).toBe(true);
  });

  test('the kind says Debut and is hidden', () => {
    const kind = one(draw().root, '.kb-event-kind');
    expect(kind.textContent).toBe('Debut');
    expect(hidden(kind)).toBe(true);
  });

  test('[holds] the meta holds the meta and is read', () => {
    const meta = one(draw().root, '.kb-event-meta');
    expect(meta.querySelector('[data-testid="the-meta"]')).not.toBeNull();
    expect(hidden(meta)).toBe(false);
  });

  test('the name says the name, holds one glint, and is hidden', () => {
    const name = one(draw().root, '.kb-event-name');
    expect(name.textContent).toBe('Mara');
    expect(all(name, '.kb-event-glint')).toHaveLength(1);
    expect(hidden(name)).toBe(true);
  });

  test('the name is whichever name is given', () => {
    const name = one(draw({ name: 'Mara Jade-Skywalker' }).root, '.kb-event-name');
    expect(name.textContent).toBe('Mara Jade-Skywalker');
    expect(all(name, '.kb-event-glint')).toHaveLength(1);
  });

  test('one bloom is drawn, and is hidden', () => {
    expect(hidden(one(draw().root, '.kb-event-bloom'))).toBe(true);
  });

  test('one ghost word says the name, and is hidden', () => {
    const ghost = one(draw().root, '.kb-event-ghost');
    expect(ghost.textContent).toBe('Mara');
    expect(hidden(ghost)).toBe(true);
    cleanup();
    expect(one(draw({ name: 'Ness' }).root, '.kb-event-ghost').textContent).toBe('Ness');
  });
});

describe('what a debut does not draw', () => {
  test('no class it leaves or lands on, no chevron, no plate, no mount, no line and no effect', () => {
    const { root } = draw();
    for (const sel of ['.kb-event-from', '.kb-event-chevron', '.kb-event-plate', '.kb-event-mount', '.kb-event-line', '.kb-event-effect']) {
      expect(all(root, sel), sel).toHaveLength(0);
    }
  });

  test('[holds] className and pattern are never called', () => {
    const className = vi.fn((key: string) => `Class ${key}`);
    const pattern = vi.fn((_key: string) => 'url(x)');
    draw({ className, pattern });
    expect(className).not.toHaveBeenCalled();
    expect(pattern).not.toHaveBeenCalled();
  });
});

describe('the controls', () => {
  test('[holds] are drawn only when given: one, holding them, read', () => {
    expect(all(draw().root, '.kb-event-controls')).toHaveLength(0);
    cleanup();
    const { root } = draw({ controls: <button type="button" data-testid="replay">Replay</button> });
    const controls = one(root, '.kb-event-controls');
    expect(controls.querySelector('[data-testid="replay"]')).not.toBeNull();
    expect(hidden(controls)).toBe(false);
  });
});

describe('the order', () => {
  test('[holds] the sentence comes first in the document\'s order', () => {
    const { root } = draw({ controls: <button type="button">Replay</button> });
    const said = one(root, '.kb-event-said');
    for (const el of all(root, '[class*="kb-event-"]')) {
      if (el !== said && !said.contains(el)) expect(before(said, el), el.className).toBe(true);
    }
  });
});
