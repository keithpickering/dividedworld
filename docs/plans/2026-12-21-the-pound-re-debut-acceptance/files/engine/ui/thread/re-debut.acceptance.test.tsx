/**
 * Acceptance (the re-debut plan, Task 2): the band's card and face for a re-debut. `debutCard(name, true)` is the debut card with
 * `again` and its own sentence, and `EventFace` says `Re-debut` over it where a first debut says `Debut`, drawing nothing else
 * differently and no class.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { debutCard, type EventCard } from './event.ts';
import { EventFace } from './EventFace.tsx';

afterEach(cleanup);

/** The face of a card, as one detached element, with calls to the class and the pattern counted. */
function draw(card: EventCard) {
  const className = vi.fn((key: string) => `Class ${key}`);
  const pattern = vi.fn((_key: string) => 'url(x)');
  const { container } = render(
    <EventFace
      card={card}
      name="Mara"
      className={className}
      pattern={pattern}
      star={<span data-testid="the-star">S</span>}
      meta={<a href="#act">Dec 21</a>}
      date={(iso) => `on ${iso}`}
      controls={<button type="button">Replay</button>}
    />,
  );
  const root = container.firstElementChild!.cloneNode(true) as HTMLElement;
  cleanup();
  return { root, className, pattern };
}
const kinds = (root: HTMLElement): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('.kb-event-kind')];
/** Everything drawn, less the two things that say which debut it is: the eyebrow's word and the sentence. */
function rest(root: HTMLElement): string {
  const copy = root.cloneNode(true) as HTMLElement;
  for (const el of copy.querySelectorAll('.kb-event-kind, .kb-event-said')) el.textContent = '';
  return copy.outerHTML;
}

describe('debutCard', () => {
  test('[holds] a first debut is as it was, with no `again` key, whether the flag is left out or false', () => {
    const first = { kind: 'debut', story: 'debut', from: null, to: null, line: '', effect: null, sentence: 'Mara debuts.' };
    expect(debutCard('Mara')).toStrictEqual(first);
    expect(debutCard('Mara', false)).toStrictEqual(first);
    expect('again' in debutCard('Mara')).toBe(false);
    expect('again' in debutCard('Mara', false)).toBe(false);
  });

  test('a re-debut is the same card with `again` and the sentence "{name} re-debuts."', () => {
    for (const name of ['Mara', 'Mara Jade-Skywalker']) {
      expect(debutCard(name, true)).toStrictEqual({ ...debutCard(name), again: true, sentence: `${name} re-debuts.` });
    }
  });
});

describe('the face', () => {
  test('[holds] a first debut\'s eyebrow says Debut', () => {
    for (const card of [debutCard('Mara'), debutCard('Mara', false)]) {
      expect(kinds(draw(card).root).map((el) => el.textContent)).toEqual(['Debut']);
    }
  });

  test('a re-debut\'s eyebrow says Re-debut, hidden from a screen reader as Debut is, and its sentence is read', () => {
    const { root } = draw(debutCard('Mara', true));
    const [kind, ...more] = kinds(root);
    expect(more).toHaveLength(0);
    expect(kind?.textContent).toBe('Re-debut');
    expect(kind?.closest('[aria-hidden="true"]')).not.toBeNull();
    const said = root.querySelector('.kb-event-said');
    expect(said?.textContent).toBe('Mara re-debuts.');
    expect(said?.closest('[aria-hidden="true"]')).toBeNull();
  });

  test('a re-debut draws everything else as a first debut does', () => {
    const first = draw(debutCard('Mara')).root;
    const again = draw(debutCard('Mara', true)).root;
    expect(kinds(again)[0]?.textContent).toBe('Re-debut');
    expect(rest(again)).toBe(rest(first));
  });

  test('[holds] neither draws a class', () => {
    for (const card of [debutCard('Mara'), debutCard('Mara', true)]) {
      const { root, className, pattern } = draw(card);
      expect(className).not.toHaveBeenCalled();
      expect(pattern).not.toHaveBeenCalled();
      expect(root.querySelectorAll('.kb-event-from, .kb-event-plate, .kb-event-mount, [data-kb-class]')).toHaveLength(0);
    }
  });
});
