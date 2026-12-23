/**
 * Divided World's code of conduct as the page draws it (docs/plans/2026-12-18-one-account-design.md, section 5): the eighth section's number is
 * the characters-per-player setting's, filled when the page is drawn, so the code stays true when the setting is retuned.
 */
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { Accept } from '../../../engine/ui/conduct/Accept.tsx';
import { Conduct } from '../../../engine/ui/conduct/Conduct.tsx';
import { renderInWorld } from '../../../engine/ui/test-world.tsx';
import { conduct } from './conduct.ts';

afterEach(() => { cleanup(); });

const oneAccount = (): string => within(document.getElementById('oneAccount')!).getByText(/characters; that/u).textContent ?? '';

describe('the one-account section\'s number', () => {
  test('six while the setting is six, said as a word, never as the marker', () => {
    renderInWorld(<Conduct />, { path: '/conduct', conduct, settings: { charactersPerPlayer: 6 } });
    expect(oneAccount()).toBe('You get six characters; that\'s your cover. Your characters can\'t react to each other, and a second account would just be a way around that.');
    expect(screen.queryByText(/\{\{/u)).toBeNull();
  });

  test('retuned, it follows: four when the setting is four, 12 in digits when it is twelve', () => {
    renderInWorld(<Conduct />, { path: '/conduct', conduct, settings: { charactersPerPlayer: 4 } });
    expect(oneAccount()).toMatch(/^You get four characters;/u);
    cleanup();
    renderInWorld(<Conduct />, { path: '/conduct', conduct, settings: { charactersPerPlayer: 12 } });
    expect(oneAccount()).toMatch(/^You get 12 characters;/u);
  });

  test('the screen that asks an account to accept the code fills it the same way', () => {
    renderInWorld(<Accept />, { path: '/conduct', conduct, settings: { charactersPerPlayer: 4 } });
    expect(oneAccount()).toMatch(/^You get four characters;/u);
    expect(screen.queryByText(/\{\{/u)).toBeNull();
  });
});
