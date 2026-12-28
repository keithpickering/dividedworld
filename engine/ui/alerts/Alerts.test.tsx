/**
 * Alerts at /alerts (the alerts plan, Task 9; the alerts design, sections 2, 4 and 12; board 02-alerts.html): the player's alerts and the two kinds
 * every player gets, newest first, with a divider at the account's mark, filters by character, cards on one target batched among the new, Older to
 * page, Unfollow on a followed row, and plain words that name no caster and no reactor. Opening the page moves the mark, forward only.
 */
import { useState } from 'react';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Fake } from '../data/fake.ts';
import { ALERTS_PAGE, type Alert, type AlertsPage } from '../data/api.ts';
import { buildWorld, holdReads, renderIn } from '../test-world.tsx';
import { onAlertsSeen } from './toast-fresh.ts';

const must = <T,>(a: { readonly ok: boolean; readonly value?: T }) => { expect(a.ok).toBe(true); return a.value as T; };
import { LoadedAlerts } from '../loaded.tsx';
import { loadAlerts } from '../glass-docs.ts';
import { AlertsScreen } from './Alerts.tsx';

const entered = vi.hoisted(() => ({ calls: [] as Element[] }));
vi.mock('motion/react', async (orig) => ({
  ...(await orig<typeof import('motion/react')>()),
  animate: (el: Element) => { entered.calls.push(el); return { then: () => {}, stop: () => {} }; },
}));

beforeEach(() => { localStorage.clear(); });
afterEach(() => { vi.restoreAllMocks(); });

const T0 = Date.UTC(2026, 10, 2, 0);
const H = 3_600_000;
const MIN = 60_000;
const iso = (ms: number) => new Date(ms).toISOString();

/**
 * Pipewrench and Mrs. Hooligan are the player's; Spritey is another player's; Bo Face is the one who quotes and plays cards (a caster no line may name).
 * Oldest to newest: a quote (2h), a follow (3h, the newest post in Pipewrench's thread), a card (4h), a hint (5h), a ruling on Mrs. Hooligan (6h), a
 * settlement (7h), an update (8h) and the Boss's arrival (9h).
 */
function world(o: { mark?: number | null; cards?: number; joinedAt?: number } = {}) {
  const fake = buildWorld();
  const { seed } = fake;
  const me = seed.account('me', o.joinedAt === undefined ? undefined : { joinedAt: o.joinedAt });
  const other = seed.account('other');
  const bo = seed.account('bo');
  const pipe = seed.character(me, 'Pipewrench', 'heel');
  const hoo = seed.character(me, 'Mrs. Hooligan', 'face');
  const spritey = seed.character(other, 'Spritey', 'face');
  const boFace = seed.character(bo, 'Bo Face', 'heel');
  const { thread, act: opener } = seed.thread('general', pipe, 'who keeps splatting my posts', 'opening', { at: T0 + H });
  seed.post(thread, boFace, `[quote=${opener}]opening[/quote]quoting you`, { quote: opener, at: T0 + 2 * H });
  seed.post(thread, spritey, 'more words', { at: T0 + 3 * H });
  for (let i = 0; i < (o.cards ?? 1); i++) seed.card(boFace, opener, 'whoops', { at: T0 + 4 * H + i * MIN });
  seed.alert(me, { kind: 'hint', act: opener, character: pipe, sub: 'thunder', at: T0 + 5 * H });
  seed.alert(me, { kind: 'ruling', act: opener, character: hoo, sub: 'x', at: T0 + 6 * H });
  seed.settle({ at: T0 + 7 * H, ledger: [{ character: pipe, reason: 'heel.drewHeat', amount: 40 }, { character: hoo, reason: 'face.cheered', amount: 20 }] });
  seed.update({ title: 'Traps now bite board cards', body: 'Words.', at: T0 + 8 * H });
  seed.staff('boss', 'Gloomba Prime', 'boss');
  seed.handover({ boss: 'boss', at: T0 + 9 * H });
  fake.signInAs(me);
  return { fake, me, bo, pipe, hoo, spritey, boFace, thread, opener, mark: o.mark === undefined ? T0 + 4.5 * H : o.mark };
}

/** Sets the account's mark before the page opens, as an earlier visit would have. */
async function show(w: ReturnType<typeof world>, path = '/alerts') {
  if (w.mark !== null) await w.fake.seeAlerts(iso(w.mark));
  /* Boot is read as the app's first load reads it, so the player's characters are the frame's before the page is drawn. */
  return renderIn(w.fake, <LoadedAlerts />, { path, boot: await w.fake.boot() });
}
const rows = () => screen.getAllByRole('listitem').filter((li) => li.classList.contains('kb-alerts-row'));
const rowWith = (text: RegExp | string) => rows().find((r) => (typeof text === 'string' ? r.textContent!.includes(text) : text.test(r.textContent!)))!;
const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('the page', () => {
  test('is a heading, the filters, and every kind of the player\'s alerts newest first, each with its words and its link', async () => {
    const w = world();
    await show(w);
    expect(await screen.findByRole('heading', { level: 1, name: 'Alerts' })).toBeInTheDocument();
    await screen.findByText('Gloomba Prime', { exact: false });
    const lines = rows().map((r) => r.querySelector('.kb-alerts-line')!.textContent);
    expect(lines).toEqual([
      'A new Boss has arrived: Gloomba Prime',
      'New update from The developers: “Traps now bite board cards”',
      'A settlement is in',
      'A ruling landed on Mrs. Hooligan',
      'A pattern in the reactions to Pipewrench\'s post',
      'Whoops! was played on Pipewrench\'s post #1',
      '2 new posts in who keeps splatting my posts',
      'Pipewrench\'s post was quoted',
    ]);
    const link = (row: Element, name: string) => within(row as HTMLElement).getByRole('link', { name });
    expect(link(rowWith('Gloomba'), 'Read it on the Season page')).toHaveAttribute('href', '/season?tab=news');
    expect(link(rowWith('New update'), 'Read it in Updates')).toHaveAttribute('href', expect.stringMatching(/^\/updates\?update=/u));
    expect(link(rowWith('settlement'), 'Open the summary')).toHaveAttribute('href', '/log/settlement');
    expect(link(rowWith('A ruling'), 'Go to the post')).toHaveAttribute('href', `/t/${w.thread}?page=1#post-1`);
    expect(link(rowWith('A pattern'), 'Go to the post')).toHaveAttribute('href', `/t/${w.thread}?page=1#post-1`);
    expect(link(rowWith('Whoops!'), 'Go to the post')).toHaveAttribute('href', `/t/${w.thread}?page=1#post-1`);
    expect(link(rowWith('new posts in'), 'First unread post')).toHaveAttribute('href', `/t/${w.thread}?page=1#post-1`);
    expect(link(rowWith('was quoted'), 'Go to the post')).toHaveAttribute('href', `/t/${w.thread}?page=1#post-2`);
  });

  test('a tagged character\'s face comes from boot with no read of its own; one boot does not hold, or all with no boot, is read, and the tag is its words alone if that read fails', async () => {
    const w = world();
    const boot = await w.fake.boot();
    const without = { ...boot, faces: boot.faces.filter((f) => f.id !== w.pipe) };
    const read = vi.spyOn(w.fake, 'characters');
    const drawnWith = async (given: typeof boot | undefined, face: boolean) => {
      read.mockClear();
      const view = renderIn(w.fake, <LoadedAlerts />, { path: '/alerts', ...(given ? { boot: given } : {}) });
      await screen.findByText('A settlement is in');
      const tag = () => rowWith('was quoted').querySelector('.kb-alerts-who')!;
      if (face) await waitFor(() => expect(tag().querySelector('.kb-list-face')).not.toBeNull());
      else {
        await waitFor(() => expect(read).toHaveBeenCalled());
        expect(tag().querySelector('.kb-list-face')).toBeNull();
        expect(tag()).toHaveTextContent(/^Pipewrench$/u);
      }
      const asked = read.mock.calls.map(([ids]) => [...ids].sort());
      view.unmount();
      return asked;
    };
    const both = boot.characters.map((c) => c.id).sort();
    expect(await drawnWith(boot, true)).toEqual([]);
    expect(await drawnWith(without, true)).toEqual([[w.pipe]]);
    expect(await drawnWith(undefined, true)).toEqual([both]);
    read.mockRejectedValue(new Error('down'));
    expect(await drawnWith(without, false)).toEqual([[w.pipe]]);
  });

  test('each row carries its character or whose it is, and its time in UTC as a time element', async () => {
    const w = world();
    await show(w);
    await screen.findByText('A settlement is in');
    expect(within(rowWith('was quoted')).getByText('Pipewrench').closest('.kb-alerts-who')).not.toBeNull();
    expect(within(rowWith('A ruling')).getByText('Mrs. Hooligan').closest('.kb-alerts-who')).not.toBeNull();
    expect(within(rowWith('A settlement')).getByText('All yours')).toBeInTheDocument();
    expect(within(rowWith('New update')).getByText('Everyone')).toBeInTheDocument();
    const time = within(rowWith('A ruling')).getByText(/Nov 2/u);
    expect(time.tagName).toBe('TIME');
    expect(time).toHaveAttribute('datetime', iso(T0 + 6 * H));
    expect(time).toHaveTextContent('Nov 2 · 06:00 UTC');
  });

  test('says nothing of who played a card or quoted, and nothing of who reacted', async () => {
    const w = world();
    w.fake.seed.react(w.bo, w.boFace, w.opener, 'fire');
    await show(w);
    await screen.findByText('A settlement is in');
    expect(document.body.textContent).not.toMatch(/Bo Face|Spritey|reacted|reaction by/iu);
    expect(rows().some((r) => /reacted/iu.test(r.textContent!))).toBe(false);
  });
});

describe('a staff reply that quotes nothing', () => {
  /** The world with a staff character's reply to Pipewrench's post, holding no quote, at `at`. */
  const replied = (at = T0 + 2.5 * H) => {
    const w = world();
    const mod = w.fake.seed.staff('qc', 'QC-1000', 'mod');
    w.fake.seed.staffPost(mod, w.thread, 'Reviewed. Two stars.', { answers: w.opener, at });
    /* The page's document names only a third link's author (alerts_page, 0423), so never a reply's writer; the fake's names every author. */
    const page = w.fake.alertsPage.bind(w.fake);
    vi.spyOn(w.fake, 'alertsPage').mockImplementation(async (before) => { const doc = await page(before); return { ...doc, people: doc.people.filter((c) => c.id !== mod) }; });
    return { ...w, mod };
  };

  test('says who replied, while a post that holds a quote was quoted', async () => {
    const w = replied();
    await show(w);
    await screen.findByText("QC-1000 replied to Pipewrench's post");
    expect(rows().filter((r) => /was quoted/u.test(r.textContent!))).toHaveLength(1);
    expect(within(rowWith('QC-1000') as HTMLElement).getByRole('link', { name: 'Go to the post' })).toHaveAttribute('href', `/t/${w.thread}?page=1#post-4`);
  });

  test('where its writer cannot be read, says the post got a reply and never that it was quoted', async () => {
    const w = replied();
    const names = w.fake.characters.bind(w.fake);
    vi.spyOn(w.fake, 'characters').mockImplementation(async (ids) => { if (ids.includes(w.mod)) throw new Error('down'); return names(ids); });
    await show(w);
    expect(await screen.findByText("Pipewrench's post got a reply")).toBeInTheDocument();
  });

  test('that comes with the document read again, names its writer', async () => {
    const w = replied();
    const env = { api: w.fake, signedIn: () => true };
    const doc = await loadAlerts(env, () => Promise.resolve()) as AlertsPage;
    const earlier = { ...doc, alerts: doc.alerts.filter((a) => a.kind !== 'quote') };
    function Again() {
      const [page, setPage] = useState<AlertsPage>(earlier);
      return <><button type="button" onClick={() => setPage(doc)}>Read again</button><AlertsScreen doc={page} /></>;
    }
    renderIn(w.fake, <Again />, { path: '/alerts', boot: await w.fake.boot() });
    await screen.findByText('A settlement is in');
    expect(document.body.textContent).not.toMatch(/was quoted|QC-1000/u);
    await userEvent.click(screen.getByRole('button', { name: 'Read again' }));
    expect(await screen.findByText("QC-1000 replied to Pipewrench's post")).toBeInTheDocument();
  });

  test('on an older page, names its writer too', async () => {
    const w = replied();
    for (let i = 0; i < ALERTS_PAGE; i++) w.fake.seed.alert(w.me, { kind: 'hint', act: w.opener, character: w.pipe, sub: `h${i}`, at: T0 + 10 * H + i * MIN });
    await show(w);
    await screen.findByRole('button', { name: 'Older' });
    expect(document.body.textContent).not.toContain('QC-1000');
    await userEvent.click(screen.getByRole('button', { name: 'Older' }));
    expect(await screen.findByText("QC-1000 replied to Pipewrench's post")).toBeInTheDocument();
  });
});

describe('a post that quotes several', () => {
  test('one post that quotes two of the player\'s characters has a row for each, each its own', async () => {
    const w = world();
    const hers = w.fake.seed.post(w.thread, w.hoo, 'her words', { at: T0 + 10 * H });
    w.fake.seed.post(w.thread, w.boFace, `[quote=${w.opener}]opening[/quote]one [quote=${hers}]her words[/quote]two`, { quote: w.opener, at: T0 + 11 * H });
    const complaints = vi.spyOn(console, 'error').mockImplementation(() => {});
    await show(w);
    await screen.findByText(/Mrs\. Hooligan's post was quoted/);
    const quoted = rows().flatMap((r) => /(\S+)'s post was quoted/.exec(r.textContent!)?.[1] ?? []);
    expect(quoted.slice(0, 2).sort()).toEqual(['Hooligan', 'Pipewrench']);
    /* React draws or drops a row at random when two share a key, and says so. */
    expect(complaints.mock.calls.filter((c) => String(c[0]).includes('same key'))).toEqual([]);
  });
});

describe('the divider', () => {
  test('sits at the account\'s mark: what arrived after it above, Earlier below', async () => {
    const w = world();
    await show(w);
    const fresh = await screen.findByRole('heading', { level: 2, name: 'New since you last looked, Nov 2 · 04:30 UTC' });
    const earlier = screen.getByRole('heading', { level: 2, name: 'Earlier' });
    expect(before(fresh, rowWith('A new Boss'))).toBe(true);
    expect(before(rowWith('A pattern'), earlier)).toBe(true);
    expect(before(fresh, rowWith('A pattern'))).toBe(true);
    expect(before(earlier, rowWith('Whoops!'))).toBe(true);
    expect(before(earlier, rowWith('was quoted'))).toBe(true);
    expect(before(fresh, earlier)).toBe(true);
    expect(rows().filter((r) => before(earlier, r))).toHaveLength(3);
  });

  test('an account that has never looked has everything new and no Earlier', async () => {
    const w = world({ mark: null });
    await show(w);
    expect(await screen.findByRole('heading', { level: 2, name: 'New since you last looked' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'Earlier' })).toBeNull();
    expect(rows()).toHaveLength(8);
  });

  test('an account that has never looked has what arrived since it joined new, and the rest under Earlier (issue #148)', async () => {
    const w = world({ mark: null, joinedAt: T0 + 4.5 * H });
    await show(w);
    const fresh = await screen.findByRole('heading', { level: 2, name: 'New since you joined, Nov 2 · 04:30 UTC' });
    const earlier = screen.getByRole('heading', { level: 2, name: 'Earlier' });
    expect(screen.queryByRole('heading', { level: 2, name: /New since you last looked/ })).toBeNull();
    expect(before(fresh, earlier)).toBe(true);
    expect(rows().filter((r) => before(earlier, r))).toHaveLength(3);
  });

  test('with nothing new it says so plainly and lists everything under Earlier', async () => {
    const w = world({ mark: T0 + 20 * H });
    await show(w);
    expect(await screen.findByText('Nothing is new since you last looked, Nov 2 · 20:00 UTC.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: /New since/u })).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Earlier' })).toBeInTheDocument();
    expect(rows()).toHaveLength(8);
  });
});

describe('opening the page', () => {
  test('moves the mark to the newest row\'s time, and the divider stays where the mark was while the page is open', async () => {
    const w = world();
    const see = vi.spyOn(w.fake, 'seeAlerts');
    await show(w);
    await screen.findByText('A settlement is in');
    await waitFor(() => expect(see).toHaveBeenCalledTimes(2), { timeout: 1500 }); // the test's own setting of the mark, then the page's
    expect(see.mock.calls.at(-1)?.[0]).toBe(iso(T0 + 9 * H));
    expect((await w.fake.preferences()).alertsSeenAt).toBe(iso(T0 + 9 * H));
    expect(await w.fake.alertsUnread()).toBe(0);
    expect(screen.getByRole('heading', { level: 2, name: 'New since you last looked, Nov 2 · 04:30 UTC' })).toBeInTheDocument();
  });

  test('announces the newest row\'s time once the mark is saved, and announces nothing when saving fails', async () => {
    const w = world();
    const heard: string[] = [];
    const off = onAlertsSeen((at) => heard.push(at));
    await show(w);
    await screen.findByText('A settlement is in');
    await waitFor(() => expect(heard).toEqual([iso(T0 + 9 * H)]));
    off();
    cleanup();
    const failing = world();
    await failing.fake.seeAlerts(iso(failing.mark as number));
    vi.spyOn(failing.fake, 'seeAlerts').mockRejectedValue(new Error('down'));
    const again: string[] = [];
    const off2 = onAlertsSeen((at) => again.push(at));
    renderIn(failing.fake, <LoadedAlerts />, { path: '/alerts', boot: await failing.fake.boot() });
    await screen.findByText('A settlement is in');
    await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
    expect(again).toEqual([]);
    off2();
  });

  test('for an account that never looked, the first time passed is the newest row\'s, not the oldest', async () => {
    const w = world({ mark: null });
    const see = vi.spyOn(w.fake, 'seeAlerts');
    await show(w);
    await screen.findByText('A settlement is in');
    await waitFor(() => expect(see).toHaveBeenCalledTimes(1), { timeout: 1500 });
    expect(see.mock.calls[0]![0]).toBe(iso(T0 + 9 * H));
  });

  test('never moves it backward: a page whose newest row is not past the mark does not ask', async () => {
    const w = world({ mark: T0 + 20 * H });
    const see = vi.spyOn(w.fake, 'seeAlerts');
    await show(w);
    await screen.findByText('A settlement is in');
    expect(see).toHaveBeenCalledTimes(1); // the test's own setting of the mark, before the page opened
    expect((await w.fake.preferences()).alertsSeenAt).toBe(iso(T0 + 20 * H));
  });

  test('a second visit has nothing new', async () => {
    const w = world();
    const first = await show(w);
    await screen.findByText('A settlement is in');
    await waitFor(async () => expect((await w.fake.preferences()).alertsSeenAt).toBe(iso(T0 + 9 * H)));
    first.unmount();
    renderIn(w.fake, <LoadedAlerts />, { path: '/alerts' });
    expect(await screen.findByText(/Nothing is new since you last looked/u)).toBeInTheDocument();
  });
});

describe('batching', () => {
  test('cards on one target among the new rows are one row, and the older ones stay as they are', async () => {
    const w = world({ cards: 3, mark: T0 + 3.5 * H });
    await show(w);
    await screen.findByText('A settlement is in');
    const lines = rows().map((r) => r.querySelector('.kb-alerts-line')!.textContent);
    expect(lines).toContain('Whoops! and 2 more were played on Pipewrench\'s post #1');
    expect(lines.filter((l) => l!.startsWith('Whoops!'))).toHaveLength(1);
    const row = rowWith('and 2 more');
    expect(row.querySelector('.kb-alerts-line')).toHaveTextContent('Whoops! and 2 more were played on Pipewrench\'s post #1');
    expect(within(row).getByText('3 cards in all.', { exact: false })).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'Go to the post' })).toHaveAttribute('href', `/t/${w.thread}?page=1#post-1`);
    expect(rows().filter((r) => /was played on/u.test(r.textContent!))).toHaveLength(0);
  });

  test('cards already seen are not batched', async () => {
    const w = world({ cards: 3, mark: T0 + 6 * H });
    await show(w);
    await screen.findByText('A settlement is in');
    expect(rows().filter((r) => r.querySelector('.kb-alerts-line')!.textContent === 'Whoops! was played on Pipewrench\'s post #1')).toHaveLength(3);
    expect(screen.queryByText(/and 2 more/u)).toBeNull();
  });
});

describe('the filters', () => {
  test('All and each character: a character shows its own rows and not the rows that are no one\'s', async () => {
    const w = world();
    await show(w);
    await screen.findByText('A settlement is in');
    const nav = screen.getByRole('navigation', { name: 'Whose alerts' });
    expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(['All', 'Mrs. Hooligan', 'Pipewrench']);
    expect(within(nav).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(nav).getByRole('button', { name: 'Mrs. Hooligan' }));
    expect(rows().map((r) => r.querySelector('.kb-alerts-line')!.textContent)).toEqual(['A ruling landed on Mrs. Hooligan']);
    expect(within(nav).getByRole('button', { name: 'Mrs. Hooligan' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(nav).getByRole('button', { name: 'Pipewrench' }));
    expect(rows().map((r) => r.querySelector('.kb-alerts-line')!.textContent)).toEqual([
      'A pattern in the reactions to Pipewrench\'s post', 'Whoops! was played on Pipewrench\'s post #1', '2 new posts in who keeps splatting my posts', 'Pipewrench\'s post was quoted',
    ]);
    await userEvent.click(within(nav).getByRole('button', { name: 'All' }));
    expect(rows()).toHaveLength(8);
  });

  /* The character a row concerns is a Tag (the glass screens plan, Task 5, the conversion's table): the outline tone, its row's words inside. */
  test('the character a row concerns is an outline Tag, the same for a row that is no one\'s', async () => {
    const w = world();
    await show(w);
    await screen.findByText('A settlement is in');
    const who = [...document.querySelectorAll<HTMLElement>('.kb-alerts-row > .kb-alerts-who')];
    expect(who.length).toBeGreaterThan(0);
    for (const t of who) {
      expect(t, t.textContent ?? '').toHaveClass('kb-glass-tag');
      expect(t).toHaveAttribute('data-kb-tone', 'outline');
      expect(t.querySelector(':scope > .kb-glass-upright')).not.toBeNull();
    }
    expect(who.some((t) => t.classList.contains('kb-alerts-who-all'))).toBe(true);
    expect(who.some((t) => !t.classList.contains('kb-alerts-who-all'))).toBe(true);
    /* The quieter ink is the row that is no one's, and only it: a character's row keeps the Tag's own. */
    const chipOf = (line: string) => rows().find((r) => r.querySelector('.kb-alerts-line')!.textContent === line)!.querySelector('.kb-alerts-who')!;
    expect(chipOf('A settlement is in')).toHaveClass('kb-alerts-who-all');
    expect(chipOf('A ruling landed on Mrs. Hooligan')).not.toHaveClass('kb-alerts-who-all');
  });

  /* The filters are Tabs' toggles (the glass screens plan, Task 5): main's navigation and its pressed buttons stay, the buttons wear the tab's face. */
  test('the filters are the glass\'s toggles: a group of tab faces inside the navigation, the current one pressed and barred, each a tab stop', async () => {
    const w = world();
    await show(w);
    await screen.findByText('A settlement is in');
    const nav = screen.getByRole('navigation', { name: 'Whose alerts' });
    const group = within(nav).getByRole('group', { name: 'Characters' });
    const buttons = within(group).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['All', 'Mrs. Hooligan', 'Pipewrench']);
    for (const b of buttons) {
      expect(b, `${b.textContent} is a tab's face`).toHaveClass('kb-glass-tab');
      expect(b, `${b.textContent} is no button's face`).not.toHaveClass('kb-glass-button');
      expect(b).not.toHaveAttribute('tabindex', '-1');
    }
    expect(buttons.map((b) => b.querySelector('.kb-glass-tab-bar') !== null)).toEqual([true, false, false]);
    await userEvent.click(within(nav).getByRole('button', { name: 'Pipewrench' }));
    expect(within(nav).getAllByRole('button').map((b) => [b.getAttribute('aria-pressed'), b.querySelector('.kb-glass-tab-bar') !== null])).toEqual([['false', false], ['false', false], ['true', true]]);
  });

  test('a character with nothing says so, and All is a way back', async () => {
    const w = world();
    w.fake.seed.character(w.me, 'Quiet', 'face');
    await show(w);
    await screen.findByText('A settlement is in');
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Whose alerts' })).getByRole('button', { name: 'Quiet' }));
    expect(screen.getByText('Nothing for Quiet yet.', { exact: false })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Whose alerts' })).toBeInTheDocument();
  });
});

describe('a followed thread', () => {
  test('started by one of the player\'s characters: tagged with it, says so, and shows under its filter', async () => {
    const w = world();
    const opening = vi.spyOn(w.fake, 'openingActs');
    const page = vi.spyOn(w.fake, 'alertsPage');
    await show(w);
    await screen.findByText('A settlement is in');
    const row = rowWith('new posts in');
    expect(within(row).getByText('Pipewrench').closest('.kb-alerts-who')).not.toBeNull();
    expect(row).toHaveTextContent('You follow it because Pipewrench started it.');
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Whose alerts' })).getByRole('button', { name: 'Mrs. Hooligan' }));
    expect(screen.queryByText(/new posts in/u)).toBeNull();
    // The followed rows' first posts are the document's: one read of it, none of its own.
    expect(page).toHaveBeenCalledTimes(1);
    expect(opening).not.toHaveBeenCalled();
  });

  test('followed by choice, a thread someone else started stays "Followed" and says nothing about who started it', async () => {
    const w = world();
    const ink = w.fake.seed.thread('general', w.spritey, 'best ink color', 'Defend it.', { at: T0 + 5.5 * H });
    w.fake.seed.post(ink.thread, w.boFace, 'Defending it.', { at: T0 + 5.6 * H });
    w.fake.signInAs(w.me);
    must(await w.fake.follow(ink.thread, true));
    const page = vi.spyOn(w.fake, 'alertsPage');
    await show(w);
    await screen.findByText('A settlement is in');
    const row = rowWith('best ink color');
    expect(within(row).getByText('Followed').closest('.kb-alerts-who')).not.toBeNull();
    expect(row).not.toHaveTextContent('because');
    expect(page).toHaveBeenCalledTimes(1);
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Whose alerts' })).getByRole('button', { name: 'Pipewrench' }));
    expect(screen.queryByText(/best ink color/u)).toBeNull();
  });

  test('Unfollow is named for its thread, so each row\'s own is told apart, and "this thread" when the title is missing', async () => {
    const w = world();
    await show(w);
    await screen.findByText('A settlement is in');
    expect(within(rowWith('new posts in')).getByRole('button', { name: 'Unfollow \u2018who keeps splatting my posts\u2019' })).toHaveTextContent(/^Unfollow$/u);
  });

  test('has Unfollow on its row, which unfollows it and takes the row off the list', async () => {
    const w = world();
    await show(w);
    await screen.findByText('A settlement is in');
    const follow = vi.spyOn(w.fake, 'follow');
    expect(await w.fake.following(w.thread)).toBe(true);
    await userEvent.click(within(rowWith('new posts in')).getByRole('button', { name: 'Unfollow \u2018who keeps splatting my posts\u2019' }));
    await waitFor(() => expect(screen.queryByText(/new posts in/u)).toBeNull());
    expect(follow).toHaveBeenCalledWith(w.thread, false);
    expect(await w.fake.following(w.thread)).toBe(false);
    expect(rows()).toHaveLength(7);
  });

  test('a refusal leaves the row and says why in plain words', async () => {
    const w = world();
    await show(w);
    await screen.findByText('A settlement is in');
    vi.spyOn(w.fake, 'follow').mockResolvedValue({ ok: false, error: 'No such thread.' } as never);
    await userEvent.click(within(rowWith('new posts in')).getByRole('button', { name: 'Unfollow \u2018who keeps splatting my posts\u2019' }));
    expect(await within(rowWith('new posts in')).findByRole('alert')).toHaveTextContent('No such thread.');
    expect(rowWith('new posts in')).toBeTruthy();
  });

  test('a call that fails says so and leaves the row to try again', async () => {
    const w = world();
    await show(w);
    await screen.findByText('A settlement is in');
    vi.spyOn(w.fake, 'follow').mockRejectedValue(new Error('offline'));
    await userEvent.click(within(rowWith('new posts in')).getByRole('button', { name: 'Unfollow \u2018who keeps splatting my posts\u2019' }));
    expect(await within(rowWith('new posts in')).findByRole('alert')).toHaveTextContent('That did not go through. Try again.');
  });
});

describe('a followed row with no title', () => {
  test('names its Unfollow "this thread"', async () => {
    const w = world();
    const real = await w.fake.alertsPage(null);
    vi.spyOn(w.fake, 'alertsPage').mockResolvedValue({ ...real, alerts: real.alerts.map((r) => (r.kind === 'followed' ? { ...r, title: null } : r)) });
    await show(w);
    await screen.findByText('A settlement is in');
    expect(within(rowWith('new posts in')).getByRole('button', { name: 'Unfollow this thread' })).toBeInTheDocument();
  });
});

describe('Older', () => {
  function busy() {
    const w = world({ mark: null });
    const { seed } = w.fake;
    for (let i = 0; i < 40; i++) seed.alert(w.me, { kind: 'hint', act: w.opener, character: w.pipe, sub: `h${i}`, at: T0 + 100 * H + i * MIN });
    return { ...w, mark: T0 + 100 * H + 35.5 * MIN };
  }
  const hints = () => rows().filter((r) => r.querySelector('.kb-alerts-line')!.textContent!.startsWith('A pattern'));

  test('reads the next page without repeating a row, keeps the divider where it was, and goes once the last page is read', async () => {
    const w = busy();
    await show(w);
    await screen.findByRole('heading', { level: 2, name: /New since you last looked/u });
    expect(rows()).toHaveLength(ALERTS_PAGE);
    const older = screen.getByRole('button', { name: 'Older' });
    await userEvent.click(older);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Older' })).toBeNull());
    expect(hints()).toHaveLength(41);
    const earlier = screen.getByRole('heading', { level: 2, name: 'Earlier' });
    // The four hints after the mark are above the divider; everything on the older page is below it.
    expect(rows().filter((r) => before(r, earlier))).toHaveLength(4);
    expect(rows().filter((r) => before(earlier, r))).toHaveLength(rows().length - 4);
    const keys = rows().map((r) => r.getAttribute('data-kb-key'));
    expect(new Set(keys).size).toBe(keys.length);
  });

  test('Older is a busy button while the page loads: aria-busy, its name kept, and a second press reads one page', async () => {
    const w = busy();
    await show(w);
    await screen.findByRole('button', { name: 'Older' });
    const orig = w.fake.alerts.bind(w.fake);
    let release!: () => void;
    const read = vi.spyOn(w.fake, 'alerts').mockImplementationOnce((...args) => new Promise((resolve) => { release = () => resolve(orig(...args)); }));
    await userEvent.click(screen.getByRole('button', { name: 'Older' }));
    const older = screen.getByRole('button', { name: 'Older' });
    expect(older).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(older);
    expect(read).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Older' })).toBeNull());
  });

  test('the rows Older adds enter, and the rows already there do not', async () => {
    const w = busy();
    await show(w);
    await screen.findByRole('button', { name: 'Older' });
    const had = rows().length;
    const first = rows().map((r) => r.getAttribute('data-kb-key'));
    entered.calls.length = 0;
    const orig = w.fake.alerts.bind(w.fake);
    let release!: () => void;
    vi.spyOn(w.fake, 'alerts').mockImplementationOnce((...args) => new Promise((resolve) => { release = () => resolve(orig(...args)); }));
    await userEvent.click(screen.getByRole('button', { name: 'Older' }));
    expect(screen.getByRole('button', { name: 'Older' })).toHaveAttribute('aria-busy', 'true');
    expect(entered.calls).toHaveLength(0);
    release();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Older' })).toBeNull());
    await waitFor(() => expect(entered.calls.length).toBeGreaterThan(0));
    expect(entered.calls.length).toBe(rows().length - had);
    for (const el of entered.calls) expect(first).not.toContain(el.getAttribute('data-kb-key'));
    expect(document.querySelector('[data-kb-entering]')).toBeNull();
  });

  test('a page that fails says so and leaves the rows and the control to try again', async () => {
    const w = busy();
    await show(w);
    await screen.findByRole('button', { name: 'Older' });
    const read = vi.spyOn(w.fake, 'alerts').mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(screen.getByRole('button', { name: 'Older' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The older alerts could not be read. Try again.');
    expect(rows()).toHaveLength(ALERTS_PAGE);
    read.mockRestore();
    await userEvent.click(screen.getByRole('button', { name: 'Older' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Older' })).toBeNull());
  });
});

const deferred = <T,>() => { let release!: (v: T) => void; const promise = new Promise<T>((r) => { release = r; }); return { promise, release }; };
/** A hint row with nothing to open, older than the world's rows (`n` minutes before it began). */
const filler = (n: number, pipe: string): Alert => ({ kind: 'hint', sub: `f${n}`, act: null, character: pipe, at: iso(T0 - n * MIN), thread: null, name: 'Pipewrench', title: null, count: null });

describe('a page that is left or changed while it loads', () => {
  test('a row unfollowed while Older loads does not come back with the page', async () => {
    const w = world({ mark: null });
    const real = await w.fake.alertsPage(null);
    const followed = real.alerts.find((r) => r.kind === 'followed')!;
    const page = deferred<readonly Alert[]>();
    vi.spyOn(w.fake, 'alertsPage').mockResolvedValueOnce({ ...real, alerts: [...real.alerts, ...Array.from({ length: ALERTS_PAGE - real.alerts.length }, (_, i) => filler(i + 1, w.pipe))] });
    vi.spyOn(w.fake, 'alerts').mockReturnValueOnce(page.promise);
    await show(w);
    await screen.findByText('A settlement is in');
    await userEvent.click(screen.getByRole('button', { name: 'Older' }));
    await userEvent.click(within(rowWith('new posts in')).getByRole('button', { name: /^Unfollow/u }));
    await waitFor(() => expect(screen.queryByText(/new posts in/u)).toBeNull());
    page.release([filler(99, w.pipe), followed]);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Older' })).toBeNull());
    expect(screen.queryByText(/new posts in/u)).toBeNull();
    expect(rows().filter((r) => r.getAttribute('data-kb-key')!.includes('f99'))).toHaveLength(1);
  });
});

describe('Older, for the lines that name more than the rows do (0423, section 9)', () => {
  /* What alerts_page loads for the first page, Older reads with the API's own calls: the post an infraction names, the drawer, the taker, the Mod by key, the board, and the post three links from a gift and a drawing. */
  test('the older page\'s warning, fall, move, drawing and gift say their names, boards and amounts', async () => {
    const w = world({ mark: null });
    const real = await w.fake.alertsPage(null);
    vi.spyOn(w.fake, 'alertsPage').mockResolvedValueOnce({ ...real, alerts: [...real.alerts, ...Array.from({ length: ALERTS_PAGE - real.alerts.length }, (_, i) => filler(i + 1, w.pipe))] });
    const at = (n: number) => iso(T0 - (100 + n) * MIN);
    const row = (n: number, kind: Alert['kind'], sub: string | null, act: string): Alert => ({ kind, sub, act, character: w.pipe, at: at(n), thread: w.thread, name: 'Pipewrench', title: 'who keeps splatting my posts', count: null });
    const made = (id: string, kind: string, o: Record<string, unknown>) => ({ id, character: null, kind, thread: w.thread, targetActId: null, seq: null, createdAt: at(0), payload: {}, currentPayload: {}, editedAt: null, shownEditedAt: null, ...o });
    const known = [
      made('post-9', 'post', { character: w.pipe, seq: 1 }),
      made('inf-w', 'infraction', { payload: { about_act: 'post-9', character: w.pipe, points: 3, rule_number: 2, staff: 'mod-1', expires_at: '2026-12-01T00:00:00.000Z' } }),
      made('inf-f', 'infraction', { payload: { about_act: 'post-9', character: 'c-taker', points: 2, staff: 'mod-1' } }),
      made('mv', 'move', { payload: { kind: 'moveThread', params: { thread: w.thread, board: 'b-9' } } }),
      made('draw', 'draw', { character: 'c-drawer', targetActId: 'wall' }),
      made('wall', 'card', { character: 'c-drawer', targetActId: 'post-9', payload: { card: 'whoops', reach: 'post' } }),
      made('gift', 'donation', { character: 'c-drawer', targetActId: 'drv', payload: { amount: 500, overhead: 125, arrives: 375 } }),
      made('drv', 'card', { character: 'c-drawer', targetActId: 'post-9', payload: { card: 'whoops', reach: 'post' } }),
    ];
    vi.spyOn(w.fake, 'alerts').mockResolvedValueOnce([row(1, 'ruling', 'warning', 'inf-w'), row(2, 'ruling', 'fallTaken', 'inf-f'), row(3, 'ruling', 'threadMoved', 'mv'), row(4, 'cardOnYours', 'drew', 'draw'), row(5, 'gift', null, 'gift')]);
    vi.spyOn(w.fake, 'actsById').mockImplementation(async (ids) => known.filter((a) => ids.includes(a.id)) as never);
    vi.spyOn(w.fake, 'characters').mockImplementation(async (ids) => [{ id: 'c-taker', name: 'Gloomba' }, { id: 'c-drawer', name: 'Drizzle' }].filter((c) => ids.includes(c.id)) as never);
    vi.spyOn(w.fake, 'staffNames').mockResolvedValue([{ staff: 'mod-1', name: 'Thwomp', pronouns: { subject: 'it', object: 'it', possessive: 'its', reflexive: 'itself' } }] as never);
    vi.spyOn(w.fake, 'boardNames').mockResolvedValue([{ id: 'b-9', slug: 'crafts', name: 'Crafts', was: 'Crafts' }]);
    await show(w);
    await userEvent.click(await screen.findByRole('button', { name: 'Older' }));
    const text = async (re: RegExp) => (await waitFor(() => { const r = rows().find((x) => re.test(x.textContent!)); expect(r).toBeDefined(); return r!; })).textContent!;
    expect(await text(/got 3 warn points/u)).toContain('Thwomp filed rule 2.');
    expect(await text(/took the fall/u)).toContain("Gloomba took the fall for Pipewrench's post");
    expect(await text(/was moved to/u)).toContain('was moved to the Crafts board');
    expect(await text(/drew on the wall/u)).toContain("Drizzle drew on the wall on Pipewrench's post #1");
    expect(await text(/A gift of/u)).toContain("A gift of 5.00 was given to the drive on Pipewrench's post #1");
  });
});

describe('a duel\'s ban on an older page', () => {
  test('names the other side of the duel, which no row names', async () => {
    const w = world({ mark: null });
    const real = await w.fake.alertsPage(null);
    vi.spyOn(w.fake, 'alertsPage').mockResolvedValueOnce({ ...real, alerts: [...real.alerts, ...Array.from({ length: ALERTS_PAGE - real.alerts.length }, (_, i) => filler(i + 1, w.pipe))] });
    const ban = { id: 'ban-d', character: null, kind: 'ban', thread: w.thread, targetActId: null, seq: null, createdAt: iso(T0 - 100 * MIN), payload: { character: w.pipe, until: iso(T0), play_act: 'p', duel: { card: 'face-off', caster: w.pipe, target: 'c-birch', caster_amount: 1, target_amount: 2 } }, currentPayload: {}, editedAt: null, shownEditedAt: null };
    vi.spyOn(w.fake, 'alerts').mockResolvedValueOnce([{ kind: 'ruling', sub: 'ban', act: 'ban-d', character: w.pipe, at: iso(T0 - 101 * MIN), thread: w.thread, name: 'Pipewrench', title: null, count: null }]);
    vi.spyOn(w.fake, 'actsById').mockImplementation(async (ids) => [ban].filter((a) => ids.includes(a.id)) as never);
    vi.spyOn(w.fake, 'characters').mockImplementation(async (ids) => [{ id: 'c-birch', name: 'Birch' }].filter((c) => ids.includes(c.id)) as never);
    await show(w);
    await userEvent.click(await screen.findByRole('button', { name: 'Older' }));
    await waitFor(() => expect(rows().map((r) => r.textContent).join(' ')).toContain('It settled lower than Birch'));
  });
});

describe('a page that cannot read everything', () => {
  test('without the player\'s characters there are no filters, and the rows are all there', async () => {
    const w = world();
    vi.spyOn(w.fake, 'myCharacters').mockRejectedValue(new Error('offline'));
    renderIn(w.fake, <LoadedAlerts />, { path: '/alerts' });
    await screen.findByText('A settlement is in');
    expect(screen.queryByRole('navigation', { name: 'Whose alerts' })).toBeNull();
    expect(rows()).toHaveLength(8);
  });

  test('a document without the first posts is a followed row tagged "Followed"', async () => {
    const w = world();
    const real = await w.fake.alertsPage(null);
    vi.spyOn(w.fake, 'alertsPage').mockResolvedValue({ ...real, openings: [] });
    await show(w);
    await screen.findByText('A settlement is in');
    expect(within(rowWith('new posts in')).getByText('Followed').closest('.kb-alerts-who')).not.toBeNull();
    expect(rowWith('new posts in')).not.toHaveTextContent('because');
  });

  test('a document without the Acts or the reading places still renders, linking the threads', async () => {
    const w = world();
    const real = await w.fake.alertsPage(null);
    vi.spyOn(w.fake, 'alertsPage').mockResolvedValue({ ...real, acts: [], people: [], reading: {} });
    await show(w);
    await screen.findByText('A settlement is in');
    expect(rows()).toHaveLength(8);
    expect(within(rowWith('new posts in')).getByRole('link', { name: 'First unread post' })).toHaveAttribute('href', expect.stringContaining(`/t/${w.thread}`));
  });
});

describe('what is announced', () => {
  test('the page is whole in its first render, from its document: no status, no empty busy block, and nothing read', async () => {
    const w = world();
    const boot = await w.fake.boot();
    const doc = await w.fake.alertsPage(null);
    const read = holdReads(w.fake, ['session', 'seeAlerts']);
    renderIn(w.fake, <AlertsScreen doc={doc} />, { path: '/alerts', boot });
    expect(screen.getByText('A settlement is in')).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Whose alerts' })).getAllByRole('button')).toHaveLength(3);
    expect(rowWith('new posts in')).toHaveTextContent('You follow it because Pipewrench started it.');
    expect(screen.queryByRole('status')).toBeNull();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    await new Promise((r) => setTimeout(r, 30));
    expect(read).toEqual([]);
  });

  test('the page reads its one document and nothing else of its own', async () => {
    const w = world();
    const page = vi.spyOn(w.fake, 'alertsPage');
    const own = ['alerts', 'preferences', 'accountOpenedAt', 'myCharacters', 'actsById', 'characters', 'openingActs', 'reading'] as const;
    const spies = own.map((n) => vi.spyOn(w.fake, n));
    await show(w);
    await screen.findByText('A settlement is in');
    expect(page).toHaveBeenCalledTimes(1);
    expect(page).toHaveBeenCalledWith(null);
    expect(spies.map((spy) => spy.mock.calls.length)).toEqual(own.map(() => 0));
  });

  test('the mark moves after the page has landed; loading the document alone writes nothing', async () => {
    const w = world({ mark: null });
    const see = vi.spyOn(w.fake, 'seeAlerts');
    const doc = await loadAlerts({ api: w.fake, signedIn: () => true }, () => Promise.resolve());
    expect(see).not.toHaveBeenCalled();
    renderIn(w.fake, <AlertsScreen doc={doc as never} />, { path: '/alerts', boot: await w.fake.boot() });
    await screen.findByText('A settlement is in');
    await waitFor(() => expect(see).toHaveBeenCalledTimes(1));
    expect(see).toHaveBeenCalledWith(iso(T0 + 9 * H));
  });
});

describe('where focus goes', () => {
  test('after Unfollow, to the first control of the next row', async () => {
    const w = world();
    await show(w);
    await screen.findByText('A settlement is in');
    await userEvent.click(within(rowWith('new posts in')).getByRole('button', { name: /^Unfollow/u }));
    await waitFor(() => expect(screen.queryByText(/new posts in/u)).toBeNull());
    expect(document.activeElement).toBe(within(rowWith('was quoted')).getByRole('link', { name: 'Go to the post' }));
  });

  test('after Unfollow of the last row on the page, to the list', async () => {
    const fake = buildWorld();
    const me = fake.seed.account('me');
    const other = fake.seed.account('other');
    const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
    const spritey = fake.seed.character(other, 'Spritey', 'face');
    const { thread } = fake.seed.thread('general', pipe, 'Mine', 'opening', { at: T0 });
    fake.seed.post(thread, spritey, 'a reply', { at: T0 + H });
    fake.signInAs(me);
    renderIn(fake, <LoadedAlerts />, { path: '/alerts' });
    await userEvent.click(await screen.findByRole('button', { name: /^Unfollow/u }));
    await screen.findByText(/Nothing here yet/u);
    expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Your alerts' }));
  });

  test('a failed Older leaves no claim on focus: a later change of rows moves it only to where that change says', async () => {
    const w = world({ mark: null });
    for (let i = 0; i < 40; i++) w.fake.seed.alert(w.me, { kind: 'hint', act: w.opener, character: w.pipe, sub: `h${i}`, at: T0 + 100 * H + i * MIN });
    await show(w);
    await screen.findByRole('button', { name: 'Older' });
    vi.spyOn(w.fake, 'alerts').mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(screen.getByRole('button', { name: 'Older' }));
    await screen.findByRole('alert');
    const before = document.activeElement;
    expect(rows()).toHaveLength(ALERTS_PAGE);
    // The followed row is on the second page, so the page that reads again brings new rows; focus goes to the first of them, once.
    await userEvent.click(screen.getByRole('button', { name: 'Older' }));
    await waitFor(() => expect(rows().length).toBeGreaterThan(ALERTS_PAGE));
    expect(document.activeElement).toBe(rows()[ALERTS_PAGE]);
    expect(before).not.toBe(rows()[ALERTS_PAGE]);
  });

  test('on Older, to the first row that was loaded', async () => {
    const w = world({ mark: null });
    for (let i = 0; i < 40; i++) w.fake.seed.alert(w.me, { kind: 'hint', act: w.opener, character: w.pipe, sub: `h${i}`, at: T0 + 100 * H + i * MIN });
    await show(w);
    await screen.findByRole('button', { name: 'Older' });
    await userEvent.click(screen.getByRole('button', { name: 'Older' }));
    await waitFor(() => expect(rows().length).toBeGreaterThan(ALERTS_PAGE));
    expect(document.activeElement).toBe(rows()[ALERTS_PAGE]);
    expect(rows()[ALERTS_PAGE]).toHaveAttribute('tabindex', '-1');
  });
});

describe('the states', () => {
  test('with nothing yet it says so and what fills the page', async () => {
    const fake = buildWorld();
    fake.signInAs(fake.seed.account('me'));
    renderIn(fake, <LoadedAlerts />, { path: '/alerts' });
    expect(await screen.findByText(/Nothing here yet/u)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Older' })).toBeNull();
  });

  test('a read that fails is the glass\'s, and Try again reads the document again', async () => {
    const w = world();
    vi.spyOn(w.fake, 'alertsPage').mockRejectedValueOnce(new Error('offline'));
    await show(w);
    expect(await screen.findByRole('heading', { name: 'The page cannot be displayed' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('A settlement is in')).toBeInTheDocument();
  });

  test('a visitor is asked to sign in', async () => {
    const fake: Fake = buildWorld();
    renderIn(fake, <LoadedAlerts />, { path: '/alerts' });
    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument();
  });
});
