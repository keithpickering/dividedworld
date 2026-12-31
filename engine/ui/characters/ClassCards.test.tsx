import { describe, expect, test } from 'vitest';
import { render, screen } from '@testing-library/react';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { ClassCards, Marks } from './ClassCards.tsx';

describe('Marks', () => {
  test('a class with splits draws its two cells facing each other and one bar, named as one image', () => {
    const label = 'Earns from a room split between hype and heat, hurt by the shrug';
    render(<Marks id="m" marks={{ label, splits: ['excitedNegative', 'excitedPositive'], hurts: ['boredNegative', 'calmPositive'] }} />);
    const img = screen.getByRole('img', { name: label });
    expect([...img.children].map((c) => c.getAttribute('data-kb-mark'))).toEqual(['splits', 'splits', 'hurts', 'hurts', null]);
    expect([...img.children].map((c) => c.getAttribute('data-kb-toward'))).toEqual(['right', 'left', null, null, null]);
    const bars = img.querySelectorAll('.kb-class-split-bar');
    expect(bars).toHaveLength(1);
    expect(bars[0]!.getAttribute('aria-hidden')).toBe('true');
  });

  test('a class without splits has no bar', () => {
    render(<Marks id="m" marks={{ label: 'Earns from hype', earns: ['excitedPositive'] }} />);
    expect(screen.getByRole('img').querySelector('.kb-class-split-bar')).toBeNull();
  });
});

describe('the placed class', () => {
  test('one card is tagged Placed, stays a choice under its class name alone, and is described Placed first', () => {
    const w = buildWorld();
    const [first, second] = testInstance.classes;
    const { container } = renderIn(w, <ClassCards legend="Class" value={null} onChange={() => {}} placed={second!.key} />, { path: '/characters/new' });
    const radio = screen.getByRole('radio', { name: second!.name });
    expect(radio).toHaveAccessibleDescription(/^Placed\b/u);
    expect(radio).toBeEnabled();
    expect(screen.getByRole('radio', { name: first!.name })).not.toHaveAccessibleDescription(/Placed/u);
    /* Each card's description names only parts that are drawn, its words among them where it has any. */
    for (const r of screen.getAllByRole('radio')) for (const id of (r.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean)) expect(document.getElementById(id)).not.toBeNull();
    for (const words of container.querySelectorAll('.kb-class-description, .kb-class-hurt')) expect(words.closest('label')!.querySelector('input')!.getAttribute('aria-describedby')!.split(' ')).toContain(words.id || 'no id');
    expect(container.querySelector('.kb-class-name[data-kb-large]')).toBeNull();
    const tags = container.querySelectorAll('.kb-class-now');
    expect(tags).toHaveLength(1);
    expect(tags[0]).toHaveTextContent('Placed');
    expect(radio.closest('label')).toContainElement(tags[0] as HTMLElement);
  });
});
