/** A past reign in the trophy case: how it is faded, and whose clock says the year. */
import { cleanup, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { TrophyCase } from './TrophyCase.tsx';

/* `sash` has no art in the test world's UI, so it is drawn as its name. */
const belted: typeof testInstance = {
  ...testInstance,
  trophies: { kinds: [...testInstance.trophies.kinds, { key: 'belt', name: 'Test Belt', belt: true }, { key: 'sash', name: 'Test Sash', belt: true }], seasonPlaces: ['p1', 'p2', 'p3'], boss: ['belt', 'sash'], demandMet: 'met' },
};

const october = (d: number) => Date.UTC(2026, 9, d, 12);

/** A held each belt Oct 18 to 24, and then B took it. */
async function lost(later = 0) {
  const fake = buildWorld(undefined, belted);
  const a = fake.seed.character(fake.seed.account('ann'), 'Ann', 'face', { at: october(1) });
  const b = fake.seed.character(fake.seed.account('bob'), 'Bob', 'heel', { at: october(1) });
  for (const belt of ['belt', 'sash']) {
    fake.seed.award(a, belt, { at: october(18), by: 'admin' });
    fake.seed.award(b, belt, { at: october(24), by: 'admin' });
  }
  fake.signInAs(fake.seed.account('me'));
  fake.clock.advance(later);
  renderIn(fake, <TrophyCase character={a} name="Ann" />, { instance: belted });
  return within(await screen.findByRole('table', { name: /Ann's trophies/u }));
}

const style = document.createElement('style');
afterEach(() => { cleanup(); style.remove(); });

describe('a past reign in the trophy case', () => {
  test('fades a belt\'s picture, and not a belt that is drawn as its name', async () => {
    style.textContent = readFileSync(join(import.meta.dirname, 'profile.css'), 'utf8');
    document.head.append(style);
    const table = await lost();
    const picture = table.getByAltText('Test Belt');
    expect(getComputedStyle(picture).opacity).toBe('0.45');
    expect(getComputedStyle(picture).filter).toBe('grayscale(1)');
    const words = table.getByTitle('Test Sash');
    expect(words.tagName).toBe('SPAN');
    expect(words.closest('tr')).toHaveAttribute('data-kb-past');
    expect(getComputedStyle(words).opacity).not.toBe('0.45');
    expect(getComputedStyle(words).filter).not.toBe('grayscale(1)');
  });

  // The fake's clock is in 2026 whatever the real year is, so a case that read the real clock is caught by one half or the other.
  test('says the year by the clock the page reads', async () => {
    const now = await lost();
    expect(now.getByAltText('Test Belt').closest('tr')).toHaveTextContent(/champion Oct 18 – Oct 24(?!, 2026)/u);
    cleanup();
    const table = await lost(400 * 24 * 60 * 60_000);
    expect(table.getByAltText('Test Belt').closest('tr')).toHaveTextContent('champion Oct 18 – Oct 24, 2026');
  });
});
