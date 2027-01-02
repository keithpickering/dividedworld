/** The report form's wait and failure in the Lens (docs/plans/2026-12-30-glass-loading-design.md, section 2.6): the meter is in the body, and a failed read offers Try again. */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { ThreadScreen } from '../thread/Thread.tsx';

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.restoreAllMocks(); });

async function opened(stub: (fake: ReturnType<typeof buildWorld>) => void) {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  fake.seed.post(thread, spritey, 'post 2');
  fake.seed.wallet(me, 500);
  fake.signInAs(me);
  stub(fake);
  const doc = (await fake.threadPage(thread, { page: null, seq: null }, null, []))!;
  renderIn(fake, <ThreadScreen thread={thread} doc={doc} />, { path: `/t/${thread}`, boot: await fake.boot() });
  await userEvent.click(within(await screen.findByRole('article', { name: /^Post 2 /u })).getByRole('button', { name: 'Report' }));
  return screen.findByRole('dialog', { name: 'Report this post' });
}

test('the wait is said and its meter is in the body, not beside the heading', async () => {
  const panel = await opened((fake) => { vi.spyOn(fake, 'reportsLeft').mockReturnValue(new Promise(() => {})); });
  const status = await within(panel).findByText('Loading the report form.');
  const region = within(panel).getByRole('region', { name: 'Report post #2' });
  expect(region).toContainElement(status);
  expect(region).toHaveAttribute('aria-busy', 'true');
  expect(region.querySelector('.kb-spinner')).not.toBeNull();
  expect(panel.querySelectorAll('.kb-spinner')).toHaveLength(region.querySelectorAll('.kb-spinner').length);
});

/* The report's read fails only when it never answers (a refused count reads as unknown), so a failure is the appeal's. */
test('a failed read offers Try again, which lands the form with focus on the part', async () => {
  const fake = buildWorld({}, testInstance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const clerk = fake.seed.staff('clerk', 'The Clerk', 'mod');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const mine = fake.seed.post(thread, pipe, 'post 2 is mine');
  fake.seed.wallet(me, 500);
  fake.signInAs(me);
  const visit = fake.seed.visit(clerk, mine, { at: Date.now() - 4 * 3_600_000, endsInMs: 3_600_000 });
  fake.seed.visitEnd(visit, { outcome: 'filed', line: 'Filed.' });
  const infraction = fake.seed.infraction(visit, { points: 2 });
  const doc = (await fake.threadPage(thread, { page: null, seq: null }, null, []))!;
  renderIn(fake, <ThreadScreen thread={thread} doc={doc} />, { path: `/t/${thread}`, boot: await fake.boot(), copy: { modRole: 'A Moderator' } });
  await userEvent.click(await within(await screen.findByRole('article', { name: /^Post 2 /u })).findByRole('button', { name: /to this post.*Opens the visit\.$/u }));
  const visitPanel = await screen.findByRole('dialog', { name: /^Visit/u });
  await waitFor(() => expect(visitPanel.querySelector('.kb-visit')).not.toHaveAttribute('aria-busy'));
  const real = fake.act.bind(fake);
  let answering = false;
  vi.spyOn(fake, 'act').mockImplementation((id) => (answering || id !== infraction ? real(id) : Promise.reject(new Error('down'))));
  await userEvent.click(await within(visitPanel).findByRole('button', { name: 'Appeal · 0.50 Aura' }));
  const panel = await screen.findByRole('dialog', { name: 'Appeal on this post' });
  const again = await within(panel).findByRole('button', { name: 'Try again' });
  expect(within(panel).getByRole('alert')).toHaveTextContent(/^That didn’t load\.$/u);
  answering = true;
  again.focus();
  fireEvent.click(again);
  await within(panel).findByRole('textbox');
  expect(within(panel).queryByRole('alert')).toBeNull();
  await waitFor(() => expect(document.activeElement).toHaveClass('kb-reading'));
});
