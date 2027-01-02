/** An edit review's two decisions while one is out (the glass-loading plan, Task 6), the flag lit and dark. */
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LoadedReports } from '../loaded.tsx';
import { attrs, BUSY, HELD, hold, REST } from '../test-wait.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const APPROVE = 'Approve the edit';
const HIDE = 'Hide again until edited';
async function open() {
  const fake = buildWorld();
  const cls = testInstance.classes[0]!.key;
  const author = fake.seed.account('reports-author');
  const ada = fake.seed.character(author, 'Ada', cls);
  const t = fake.seed.thread(testInstance.boards.find((b) => !b.system)!.slug, ada, 'A thread', 'Opening words.');
  fake.seed.conductReview({ post: fake.seed.post(t.thread, ada, 'Words.'), words: 'Better words.' });
  fake.signInAs(fake.seed.account('reports-admin', { admin: true }));
  renderIn(fake, <LoadedReports />, { path: '/admin/reports' });
  await screen.findByRole('button', { name: APPROVE });
  return hold(fake, 'decide');
}
const button = (name: string) => screen.getByRole('button', { name });

describe('an edit review', () => {
  test.each([[APPROVE, HIDE], [HIDE, APPROVE]])('lit: %s pressed is busy with focus and the other held', async (pressed, other) => {
    const held = await open();
    await userEvent.click(button(pressed));
    expect(attrs(button(pressed))).toEqual(BUSY);
    expect(attrs(button(other))).toEqual(HELD);
    expect(button(pressed)).toHaveFocus();
    await userEvent.click(button(other));
    await userEvent.click(button(pressed));
    expect(held.spy).toHaveBeenCalledTimes(1);
    await held.answer({ ok: false, error: 'No.' });
    await screen.findByRole('alert');
    expect(attrs(button(pressed))).toEqual(REST);
    expect(attrs(button(other))).toEqual(REST);
    expect(button(pressed)).toHaveFocus();
  });

  test('dark: both spin, as they did', async () => {
    where.value = 'deployed';
    await open();
    await userEvent.click(button(APPROVE));
    for (const name of [APPROVE, HIDE]) {
      expect(attrs(button(name))).toEqual(BUSY);
      expect(button(name)).toHaveAttribute('data-kb-waiting', '');
    }
  });
});
