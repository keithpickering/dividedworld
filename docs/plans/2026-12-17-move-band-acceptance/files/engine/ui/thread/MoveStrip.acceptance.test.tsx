/**
 * Acceptance (the move band plan, Task 5): the strip a move's end or keep draws in its thread, from a `MoveStripCard` by props alone: the sentence a
 * screen reader gets, the tag and the plate, the move's own line, and the link up to the move with the Act's date. "Hidden" means the element or an
 * ancestor has aria-hidden="true", and "read" that none has.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { MoveStrip } from './MoveStrip.tsx';
import type { MoveStripCard } from './move-card.ts';

afterEach(cleanup);

const ended: MoveStripCard = { kind: 'ended', tag: 'Move ended', plate: 'Demand met', said: 'A move has ended: its demand was met.' };
const kept: MoveStripCard = { kind: 'kept', tag: 'Move kept', plate: 'Kept by Mara', said: 'Mara kept this move.' };

const draw = (strip: MoveStripCard = ended) => {
  const { container } = render(
    <MoveStrip
      strip={strip}
      line={<span data-testid="the-line">The Boss has spoken.</span>}
      toMove={<a data-testid="to-move" href="#move">To the move</a>}
      meta={<a data-testid="the-meta" href="#act">Dec 14</a>}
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

describe('the move strip\'s root', () => {
  test('is the one element rendered: a div with the class kb-move-strip', () => {
    const { container, root } = draw();
    expect(container.children).toHaveLength(1);
    expect(root.tagName).toBe('DIV');
    expect(root.classList.contains('kb-move-strip')).toBe(true);
  });

  test('says the strip\'s kind', () => {
    expect(draw(ended).root.getAttribute('data-kb-strip')).toBe('ended');
    cleanup();
    expect(draw(kept).root.getAttribute('data-kb-strip')).toBe('kept');
  });
});

describe('what a move strip draws', () => {
  test('the sentence is one visually hidden paragraph saying the strip\'s sentence, read by a screen reader, and the first thing in the strip', () => {
    const { root } = draw();
    const said = one(root, '.kb-move-strip-said');
    expect(said.tagName).toBe('P');
    expect(said.classList.contains('kb-visually-hidden')).toBe(true);
    expect(said.textContent).toBe(ended.said);
    expect(hidden(said)).toBe(false);
    for (const other of all(root, '*')) if (other !== said && !said.contains(other)) expect(before(said, other) || other.contains(said), `${other.className} follows the sentence`).toBe(true);
    cleanup();
    expect(one(draw(kept).root, '.kb-move-strip-said').textContent).toBe('Mara kept this move.');
  });

  test('the tag says the strip\'s tag and is hidden', () => {
    const tag = one(draw().root, '.kb-move-strip-tag');
    expect(tag.textContent).toBe('Move ended');
    expect(hidden(tag)).toBe(true);
    cleanup();
    expect(one(draw(kept).root, '.kb-move-strip-tag').textContent).toBe('Move kept');
  });

  test('the plate says the strip\'s plate and is hidden', () => {
    const plate = one(draw().root, '.kb-move-strip-plate');
    expect(plate.textContent).toBe('Demand met');
    expect(hidden(plate)).toBe(true);
    cleanup();
    expect(one(draw(kept).root, '.kb-move-strip-plate').textContent).toBe('Kept by Mara');
  });

  test('the line holds the move\'s sentence and is read', () => {
    const line = one(draw().root, '.kb-move-strip-line');
    expect(line.querySelector('[data-testid="the-line"]')).not.toBeNull();
    expect(hidden(line)).toBe(false);
  });

  test('the meta holds the link up to the move and then the Act\'s date, in that order, and is read', () => {
    const meta = one(draw().root, '.kb-move-strip-meta');
    const toMove = meta.querySelector<HTMLElement>('[data-testid="to-move"]');
    const date = meta.querySelector<HTMLElement>('[data-testid="the-meta"]');
    expect(toMove).not.toBeNull();
    expect(date).not.toBeNull();
    expect(before(toMove!, date!)).toBe(true);
    expect(hidden(meta)).toBe(false);
  });
});
