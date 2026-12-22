/**
 * Acceptance (the list faces plan, Task 7): the admin Trophies page's Recent awards. Each award row's To cell holds a `.kb-list-who` with a line
 * `.kb-list-face` (the awarded character's picture, or its first letter) and then the character's name; a reversed award is drawn the same.
 */
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { buildWorld, renderIn } from '../test-world.tsx';
import { TrophiesScreen } from './Trophies.tsx';

afterEach(cleanup);

const PIPE = 'https://avatars.test/pipe.webp';

function world() {
  const fake = buildWorld();
  const root = fake.seed.account('root', { admin: true });
  const ana = fake.seed.account('ana');
  const pipe = fake.seed.character(ana, 'Pipewrench', 'heel');
  const bones = fake.seed.character(ana, 'Dr. Bones', 'face');
  fake.seed.avatar(pipe, { square: PIPE });
  fake.seed.award(bones, 'p1', { by: 'season', at: Date.parse('2026-10-01T00:00:00Z') });
  fake.seed.award(pipe, 'p2', { by: 'admin', at: Date.parse('2026-10-30T00:00:00Z') });
  fake.signInAs(root);
  return { fake, pipe, bones, ana };
}

const rows = async () => (await within(await screen.findByRole('region', { name: 'Recent awards' })).findAllByRole('row')).slice(1);
const toCell = (row: HTMLElement) => [...row.querySelectorAll('td, th')].find((c) => c.querySelector('.kb-list-who')) as HTMLElement;

describe('the Recent awards', () => {
  test('each row\'s To cell holds a kb-list-who: a line face, then the character\'s name', async () => {
    const w = world();
    renderIn(w.fake, <TrophiesScreen />, { path: '/admin/trophies' });
    const r = await rows();
    expect(r).toHaveLength(2);
    const [pipeRow, bonesRow] = r as [HTMLElement, HTMLElement];
    for (const [row, name, src] of [[pipeRow, 'Pipewrench', PIPE], [bonesRow, 'Dr. Bones', null]] as const) {
      const cell = toCell(row);
      expect(cell, name).toBeDefined();
      const who = cell.querySelector('.kb-list-who') as HTMLElement;
      const face = who.firstElementChild as HTMLElement;
      expect(face).toHaveClass('kb-list-face');
      expect(face.hasAttribute('data-kb-size')).toBe(false);
      if (src) expect(face.querySelector('img')).toHaveAttribute('src', src);
      else {
        expect(face.querySelector('img')).toBeNull();
        expect(face.textContent).toBe([...name][0]);
      }
      expect(who).toHaveTextContent(name);
      expect(who.textContent!.endsWith(name)).toBe(true);
    }
  });

  test('a reversed award is drawn the same', async () => {
    const w = world();
    await w.fake.reverseAward((await w.fake.adminAwards() as { ok: true; value: { awards: readonly { award: string; character: string }[] } }).value.awards.find((a) => a.character === w.pipe)!.award);
    renderIn(w.fake, <TrophiesScreen />, { path: '/admin/trophies' });
    const r = await rows();
    const reversed = r.find((row) => row.querySelector('[data-kb-taken]') !== null);
    expect(reversed).toBeDefined();
    const who = toCell(reversed!).querySelector('.kb-list-who') as HTMLElement;
    expect(who.firstElementChild).toHaveClass('kb-list-face');
    expect(who.firstElementChild!.querySelector('img')).toHaveAttribute('src', PIPE);
  });
});
