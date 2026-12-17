/** The band's face: what the builder holds beyond the acceptance pack (the plate's class variables, the line as text, the order of the plates). */
import { cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';
import { EventFace } from './EventFace.tsx';
import type { EventCard } from './event.ts';

afterEach(cleanup);

const card: EventCard = { kind: 'turn', story: 'cut-slam', from: 'a', to: 'b', line: '', effect: null, sentence: 'Mara has Turned from A to B.' };
const draw = (c: EventCard, pattern?: (k: string) => string | undefined) =>
  render(<EventFace card={c} name="Mara" className={(k) => k.toUpperCase()} pattern={pattern} star={<i />} meta={<i />} date={(i) => i} />)
    .container.firstElementChild as HTMLElement;

describe('EventFace', () => {
  test('the plate and the hollow plate carry their own class colors', () => {
    const root = draw(card);
    const plate = root.querySelector<HTMLElement>('.kb-event-plate')!;
    const from = root.querySelector<HTMLElement>('.kb-event-from')!;
    expect(plate.style.getPropertyValue('--kb-class-fill')).toBe('var(--kb-glass-class-b-fill)');
    expect(plate.style.getPropertyValue('--kb-class-ink')).toBe('var(--kb-glass-class-b-ink)');
    expect(from.style.getPropertyValue('--kb-class-fill')).toBe('var(--kb-glass-class-a-fill)');
  });

  test('the plate says its class in capitals through the className function', () => {
    const root = draw(card);
    expect(root.querySelector('.kb-event-word')!.textContent).toBe('B');
  });

  test('the pattern is asked for only the class the card lands on', () => {
    const asked: string[] = [];
    draw(card, (k) => { asked.push(k); return undefined; });
    expect(asked).toEqual(['b']);
  });

  test('a line is text, never markup', () => {
    const root = draw({ ...card, line: '<img src=x>' });
    expect(root.querySelector('img')).toBeNull();
  });

  test('a card that leaves no class and names none draws the mount alone', () => {
    const root = draw({ ...card, from: null, to: null, story: 'scan' });
    expect(root.querySelector('.kb-event-mount')).not.toBeNull();
    expect(root.querySelector('.kb-event-plate, .kb-event-from')).toBeNull();
  });

  test('the pattern lands inline on the plate, and is absent where it gives undefined', () => {
    const plate = draw(card, () => 'linear-gradient(red, blue)').querySelector<HTMLElement>('.kb-event-plate')!;
    expect(plate.style.getPropertyValue('--kb-event-pattern')).toBe('linear-gradient(red, blue)');
    cleanup();
    const bare = draw(card, () => undefined).querySelector<HTMLElement>('.kb-event-plate')!;
    expect(bare.style.getPropertyValue('--kb-event-pattern')).toBe('');
  });

  describe('the entrance\'s parts, drawn only where the story uses them, and hidden from a screen reader', () => {
    const parts = (c: EventCard) => {
      const root = draw(c);
      return Object.fromEntries(['blade', 'shutters', 'scan', 'bloom', 'glint'].map((p) => [p, root.querySelector(`.kb-event-${p}`)]));
    };
    const drawn = (c: EventCard) => Object.entries(parts(c)).filter(([, el]) => el !== null).map(([p]) => p).sort();

    test('a Turn from one class to another has the blade, the bloom and the glint', () => {
      expect(drawn(card)).toEqual(['blade', 'bloom', 'glint']);
    });
    test('a reveal has the shutters, the bloom and the glint, and no blade', () => {
      expect(drawn({ ...card, kind: 'reveal', story: 'unseal', from: null })).toEqual(['bloom', 'glint', 'shutters']);
    });
    test('a Turn that only leaves a class has the blade and nothing that lands', () => {
      expect(drawn({ ...card, story: 'cut-mount', to: null })).toEqual(['blade']);
    });
    test('a Turn that names only its class has the bloom and the glint', () => {
      expect(drawn({ ...card, story: 'slam', from: null })).toEqual(['bloom', 'glint']);
    });
    test('a Turn that names neither has the scan light', () => {
      expect(drawn({ ...card, story: 'scan', from: null, to: null })).toEqual(['scan']);
    });
    test('each is aria-hidden, the blade stands in the class it leaves, and the bloom and plate share a holder', () => {
      const root = draw({ ...card, kind: 'reveal', story: 'unseal', from: null });
      for (const p of ['shutters', 'bloom', 'glint']) expect(root.querySelector(`.kb-event-${p}`)!.closest('[aria-hidden="true"]')).not.toBeNull();
      const root2 = draw(card);
      expect(root2.querySelector('.kb-event-from > .kb-event-blade')).not.toBeNull();
      const land = root2.querySelector('.kb-event-land')!;
      expect(land.querySelector(':scope > .kb-event-bloom')).not.toBeNull();
      expect(land.querySelector(':scope > .kb-event-plate .kb-event-glint')).not.toBeNull();
      expect(root2.querySelector('.kb-event-bloom')!.getAttribute('style')).toContain('--kb-class-fill');
    });
  });

  describe('the debut\'s face', () => {
    const debut: EventCard = { kind: 'debut', story: 'debut', from: null, to: null, line: '', effect: null, sentence: 'Mara debuts.' };
    test('the bloom stands in the name\'s holder, the glint in the name, and the story row holds nothing', () => {
      const root = draw(debut);
      expect(root.querySelector('.kb-event-who > .kb-event-bloom')).not.toBeNull();
      expect(root.querySelector('.kb-event-name > .kb-event-glint')).not.toBeNull();
      expect(root.querySelector('.kb-event-story')!.childElementCount).toBe(0);
      expect(root.querySelector('.kb-event-ghost')!.textContent).toBe('Mara');
    });
    test('the bloom is in the glass\'s violet token, and the empty story row takes no height', () => {
      const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'event-band.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
      expect(css).toMatch(/kb-event-who > \.kb-event-bloom[^{]*\{[^}]*--kb-glass-violet/u);
      expect(css).toMatch(/kb-event-story:empty[^{]*\{[^}]*display:\s*none/u);
    });
    test('a reveal still draws its plate and a kind of Reveal', () => {
      const root = draw({ ...card, kind: 'reveal', story: 'unseal', from: null });
      expect(root.querySelector('.kb-event-kind')!.textContent).toBe('Reveal');
      expect(root.querySelector('.kb-event-plate')).not.toBeNull();
    });
  });

  /* The Random Event dialog (events.css) is an older .kb-event-* family; an unscoped band rule of the same name restyled its line (bolder, tighter) and shortened the dialog 22px. */
  test('a band class is scoped to the face, so it never restyles the Random Event dialog', () => {
    const rules = (file: string) => [...readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '').matchAll(/(?:^|\})\s*([^{}@]+?)\s*\{/gu)].flatMap((m) => m[1]!.split(',').map((s) => s.trim()));
    const dialog = new Set(rules('../events/events.css').flatMap((s) => s.match(/\.kb-event-[\w-]+/gu) ?? []));
    const unscoped = rules('./event-band.css').filter((s) => /^\.kb-event-[\w-]+$/u.test(s) && dialog.has(s));
    expect(unscoped).toEqual([]);
  });
});
