import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { leftKey, readLeft, writeLeft } from './left-form.ts';
import { open, page, resetKept, restoreKept, settle, shut, type Form, type Page } from './test-kept.tsx';

vi.setConfig({ testTimeout: 60_000 });
beforeEach(resetKept);
afterEach(restoreKept);
const message = (f: Form) => f.getByRole('textbox', { name: 'Your message' });
const value = (f: Form) => JSON.stringify((message(f) as HTMLTextAreaElement).value);
const button = (f: Form) => f.getByRole('button', { name: /^(?:Play as|Set face down)/u });
const click = async (p: Page, f: Form) => { await waitFor(() => { if ((button(f) as HTMLButtonElement).disabled) throw new Error('disabled'); }); await p.user.click(button(f)); await settle(); };
const status = () => screen.getByRole('dialog').querySelector('[aria-label="What came of your press"]')!.textContent;
const notices = () => screen.queryAllByRole('article').map((n) => n.textContent);
const plays = async (p: Page, post: string) => (await p.fake.postPlays([post])).plays.map((a) => a.kind);
const draft = (p: Page) => readLeft(leftKey(p.me, p.pipe, 'note', p.theirs))?.message;
const online = async () => { await act(async () => { window.dispatchEvent(new Event('online')); }); await settle(); };

test('A2', async () => {
  const p = await page();
  await act(async () => { p.now.player.setHudCharacter(p.lug); });
  const f = await open(p, 'note', 'mine', true);
  p.fake.seed.loseNextAnswer(true);
  await click(p, f);
  await p.user.click(f.getByRole('radio', { name: 'Play it now' }).closest('label')!);
  await click(p, f);
  console.log('A2', await plays(p, p.mine), status());
});
test('B', async () => {
  const p = await page();
  const f = await open(p, 'note', 'theirs');
  p.fake.seed.loseNextAnswer(false);
  await click(p, f);
  await p.user.type(message(f), 'typed after');
  await shut(p);
  console.log('B', value(await open(p, 'note', 'theirs')));
});
test('B2', async () => {
  const p = await page();
  const f = await open(p, 'note', 'theirs');
  p.fake.seed.loseNextAnswer(true);
  await click(p, f);
  await p.user.type(message(f), 'typed after');
  await click(p, f);
  await shut(p);
  const g = await open(p, 'note', 'theirs');
  console.log('B2', value(g), status());
  await click(p, g);
  console.log('B2 after play', (await plays(p, p.theirs)).length, draft(p));
});
test('C/D', async () => {
  const p = await page();
  const f = await open(p, 'note', 'theirs');
  await p.user.type(message(f), 'typed');
  p.fake.seed.loseNextAnswer(false);
  await click(p, f);
  await shut(p);
  const g = await open(p, 'note', 'theirs');
  vi.spyOn(p.fake, 'settle').mockResolvedValue({ ok: false, error: 'x', uncertain: true });
  await click(p, g);
  console.log('D', JSON.stringify(status()));
});
test('E', async () => {
  const p = await page();
  const f = await open(p, 'note', 'theirs');
  await p.user.type(message(f), 'typed');
  p.fake.seed.loseNextAnswer(true);
  await click(p, f);
  await p.user.type(message(f), ' more');
  let give!: () => void; const gate = new Promise<void>((r) => { give = r; });
  const real = p.fake.settle.bind(p.fake);
  vi.spyOn(p.fake, 'settle').mockImplementationOnce(async (x) => { await gate; return real(x); });
  await click(p, f);
  await shut(p);
  await act(async () => { give(); });
  await settle();
  console.log('E', notices(), draft(p));
});
test('F', async () => {
  const p = await page();
  const f = await open(p, 'note', 'theirs');
  await p.user.type(message(f), 'older');
  vi.spyOn(p.fake, 'playCard').mockImplementationOnce((() => { p.fake.seed.loseNextAnswer(false); void (p.fake as any).playCard('note', p.pipe, p.theirs, {}, 'older'); return new Promise(() => {}); }) as never);
  await click(p, f);
  await shut(p);
  const g = await open(p, 'note', 'theirs');
  await p.user.type(message(g), 'newer words');
  vi.spyOn(p.fake, 'playCard').mockResolvedValueOnce({ ok: false, error: 'the server says no' });
  await click(p, g);
  await shut(p);
  await p.reload();
  console.log('F', value(await open(p, 'note', 'theirs')));
});

/* New: the older press is refused while the newer is still out, and the page is closed. */
test('G', async () => {
  const p = await page();
  const f = await open(p, 'note', 'theirs');
  await p.user.type(message(f), 'first words');
  let refuse!: () => void; const gate = new Promise<void>((r) => { refuse = r; });
  vi.spyOn(p.fake, 'playCard').mockImplementationOnce((() => gate.then(() => ({ ok: false, error: 'the server says no' }))) as never);
  await click(p, f);
  await shut(p);
  const g = await open(p, 'note', 'theirs');
  await p.user.type(message(g), 'second words');
  vi.spyOn(p.fake, 'playCard').mockImplementationOnce((() => { p.fake.seed.loseNextAnswer(false); void (p.fake as any).playCard('note', p.pipe, p.theirs, {}, 'x'); return new Promise(() => {}); }) as never);
  await click(p, g);
  await act(async () => { refuse(); });
  await settle();
  console.log('G draft before reload', draft(p));
  for (const k of Object.keys(localStorage).filter((x) => x.includes(':press:'))) { const e = JSON.parse(localStorage.getItem(k)!); localStorage.setItem(k, JSON.stringify({ ...e, press: { ...e.press, at: e.press.at - 60_000 } })); }
  await p.reload();
  await settle(); await settle();
  console.log('G after reload', draft(p), notices(), Object.keys(localStorage).filter((x) => x.includes(':press:')).map((k) => localStorage.getItem(k)));
});

/* New: a form whose empty press got no answer, a draft written by another tab, then a keystroke. */
test('H', async () => {
  const p = await page();
  const f = await open(p, 'note', 'theirs');
  p.fake.seed.loseNextAnswer(false);
  await click(p, f);
  writeLeft(leftKey(p.me, p.pipe, 'note', p.theirs), { message: 'from the other tab', reply: '', gift: null, when: { says: '', passage: '', mode: 'anyone', who: [] }, thread: null, faceDown: false, unheard: [] });
  await p.user.type(message(f), 'x');
  console.log('H', draft(p));
});
/* New: the same within one page — the older left press is lost after the newer empty one. */
test('I', async () => {
  const p = await page();
  const f = await open(p, 'note', 'theirs');
  await p.user.type(message(f), 'older words');
  p.fake.seed.loseNextAnswer(false);
  const real = p.fake.playCard.bind(p.fake) as (...a: unknown[]) => Promise<any>;
  let give!: () => void; const gate = new Promise<void>((r) => { give = r; });
  vi.spyOn(p.fake, 'playCard').mockImplementationOnce(((...a: unknown[]) => { const made = real(...a); return gate.then(() => made); }) as never);
  await click(p, f);
  await shut(p);
  const g = await open(p, 'note', 'theirs');
  p.fake.seed.loseNextAnswer(false);
  await click(p, g);
  await act(async () => { give(); });
  await settle();
  console.log('I before', draft(p));
  await p.user.type(message(g), 'x');
  await settle();
  console.log('I after', draft(p));
});
/* 7: another page's out press */
test('J', async () => {
  const p = await page();
  const f = await open(p, 'note', 'theirs');
  p.fake.seed.loseNextAnswer(false);
  await click(p, f);
  await shut(p);
  for (const k of Object.keys(localStorage).filter((x) => x.includes(':press:'))) { const e = JSON.parse(localStorage.getItem(k)!); localStorage.setItem(k, JSON.stringify({ ...e, out: true })); }
  await p.reload();
  await open(p, 'note', 'theirs');
  console.log('J', JSON.stringify(status()));
});
