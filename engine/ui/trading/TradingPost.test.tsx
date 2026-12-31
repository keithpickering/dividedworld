/**
 * The Trading Post page (the Trading Post plan, Task 7; the look design, section 4): every state against the fake, the list and its rail drawn side by side, the phone's switch of three parts, the rows' words, Withdraw asking
 * once, a stale Take, the short pages "only ones I can fill" can read, the address's focus and part, and that no page, dialog or status line says a character or an account.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { shortDate } from '../postbit/dates.ts';
import { LoadedTrading } from '../loaded.tsx';
import { useLocation } from '../router.tsx';
import { renderIn } from '../test-world.tsx';
import { TRADE_SCAN_MOST } from '../data/fake.ts';
import { card1, FACES, gear1, PACKS, players, post, PRIVATE, wantAny, wantCard, type Players } from './test-trading.tsx';

beforeEach(() => document.documentElement.setAttribute('data-kb-motion', 'reduce'));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); document.documentElement.removeAttribute('data-kb-motion'); });

function At() {
  const { path, query } = useLocation();
  return <output data-testid="at">{`${path}${query.size > 0 ? `?${query.toString()}` : ''}`}</output>;
}
const show = (p: Players, path = '/trading') => renderIn(p.fake, <><LoadedTrading /><At /></>, { instance: p.instance, cards: FACES, packs: PACKS as never, path });
const rowsOf = async (list: string) => (await within(await screen.findByRole('list', { name: list })).findAllByRole('listitem')).filter((li) => li.hasAttribute('data-kb-offer'));
/** The open offers' rows, the reader's own, and the trades. */
const rows = () => rowsOf('Open offers');
const mine = () => rowsOf('Your offers');
const traded = () => rowsOf('Recently traded');
/** A window narrower than the board's switch: the glass lays the page out as the phone's one column (matchMedia answers no to every width). */
const narrow = () => vi.stubGlobal('matchMedia', () => ({ matches: false, media: '', addEventListener: () => {}, removeEventListener: () => {} }));
const tab = (name: string | RegExp) => screen.findByRole('tab', { name });

describe('the Trading Post page: its states', () => {
  test('signed out, it says the page is for players and offers no Post', async () => {
    const p = players();
    p.fake.signInAs(null as never);
    show(p);
    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Post an offer' })).toBeNull();
  });

  test('with no offer at all, it says so and offers the first post', async () => {
    const p = players();
    show(p);
    expect(await screen.findByText('No open offers. Post the first.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Post an offer' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Trading Post' })).toBeInTheDocument();
    expect(screen.getByText('You have no open offers.')).toBeInTheDocument();
    expect(screen.getByText('Nothing has been traded yet.')).toBeInTheDocument();
  });

  test('the list and its rail are on the page together, with no tabs at the boards\' width: Post an offer, Your offers and Recently traded', async () => {
    const p = players();
    await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    show(p);
    await rows();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Your offers' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Recently traded' })).toBeInTheDocument();
    expect(await mine()).toHaveLength(1);
    expect(screen.getByLabelText('Show')).toBeInTheDocument();
  });

  test('an open offer is a row: what it gives, what it asks, and a Take named for the offer', async () => {
    const p = players();
    await post(p, 'bo', [card1('whoops', 3)], [wantAny('sweet', 2)]);
    p.as('ana');
    show(p);
    const [row] = await rows();
    expect(within(row!).getByText('Gives')).toBeInTheDocument();
    expect(within(row!).getByText('Wants')).toBeInTheDocument();
    expect(row).toHaveTextContent('3 Whoops!');
    expect(row).toHaveTextContent('2 Sweet cards');
    expect(row).toHaveTextContent('your pick');
    expect(within(row!).getByRole('button', { name: 'Take: 3 Whoops! for any 2 Sweet cards' })).toBeInTheDocument();
  });

  test('a group want keeps its meaning in words, in the list and in the rail: any N, and the taker\'s pick', async () => {
    const p = players();
    await post(p, 'ana', [card1('whoops', 3)], [wantAny('sweet', 2)]);
    show(p);
    const [row] = await rows();
    const said = (el: Element) => (el.textContent ?? '').replace(/\s+/gu, ' ');
    expect(said(within(row!).getByText('Wants').closest('.kb-trade-side')!)).toContain('any 2 Sweet cards your pick');
    const [railRow] = await mine();
    expect(said(railRow!)).toContain('Wants: any 2 Sweet cards, your pick');
  });

  test('the list has its own heading, so Gives and Wants do not fall under Recently traded', async () => {
    const p = players();
    await post(p, 'bo', [card1('whoops', 1)], [wantCard('stick', 1)]);
    show(p);
    const h = await screen.findByRole('heading', { level: 2, name: 'Open offers' });
    expect(h).toHaveClass('kb-visually-hidden');
    expect(await screen.findByRole('list', { name: 'Open offers' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Open offers' })).toBeNull();
  });

  test('a row is a glass pane with the panel\'s cut; the swap mark between its sides, and the card faces, are decoration', async () => {
    const p = players();
    await post(p, 'bo', [card1('whoops', 3)], [wantAny('sweet', 2)]);
    p.as('ana');
    show(p);
    const [row] = await rows();
    expect(row).toHaveAttribute('data-kb-pane', 'pane');
    expect(row).toHaveAttribute('data-kb-cut', 'panel');
    const swap = row!.querySelector('svg.kb-trade-swap');
    expect(swap).toHaveAttribute('aria-hidden', 'true');
    const any = row!.querySelector('.kb-trade-art-group');
    expect(any).toHaveAttribute('aria-hidden', 'true');
    expect(any).toHaveAttribute('data-kb-align', 'sweet');
    for (const face of row!.querySelectorAll('.kb-postcard')) expect([...face.children].every((c) => c.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  test('a row the reader can fill says so in words, and one they cannot does not', async () => {
    const p = players();
    await post(p, 'bo', [card1('whoops', 3)], [wantAny('sweet', 2)]);
    await post(p, 'bo', [card1('hush', 1)], [wantCard('whoops', 40)]);
    p.as('ana');
    show(p);
    const [newer, older] = await rows();
    expect(await within(older!).findByText('You have what it asks')).toBeInTheDocument();
    expect(within(newer!).queryByText('You have what it asks')).toBeNull();
  });

  test('the reader\'s own offer is marked Yours and has no Take', async () => {
    const p = players();
    await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    show(p);
    const [row] = await rows();
    expect(within(row!).getByText('Yours')).toBeInTheDocument();
    expect(within(row!).getByText('Yours').closest('.kb-glass-tag')).toHaveAttribute('data-kb-tone', 'yours');
    expect(within(row!).queryByRole('button', { name: /^Take/u })).toBeNull();
  });

  test('a side of more than four lines folds to "+N more", which opens the rest', async () => {
    const p = players();
    p.fake.seed.gear(p.bo, { band: 1, tall: 1 });
    await post(p, 'bo', [card1('whoops', 2), card1('stick', 1), card1('hush', 1), gear1('band'), gear1('tall')], [wantCard('stick', 1)]);
    p.as('ana');
    show(p);
    const [row] = await rows();
    expect(within(row!).getAllByRole('listitem')).toHaveLength(4 + 1);
    expect(within(row!).queryByText('Tall Hat')).toBeNull();
    const more = within(row!).getByRole('button', { name: '+1 more in gives' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(more);
    expect(within(row!).getByText('Tall Hat')).toBeInTheDocument();
    expect(within(row!).getByRole('button', { name: 'Show fewer in gives' })).toHaveAttribute('aria-expanded', 'true');
  });

  test('a list read that fails says so in the list, and tries again', async () => {
    const p = players();
    await post(p, 'bo', [card1('whoops', 3)], [wantCard('stick', 1)]);
    p.as('ana');
    show(p);
    await rows();
    vi.spyOn(p.fake, 'tradingPage').mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Only ones I can fill' }));
    const list = (await screen.findByRole('heading', { name: 'Open offers' })).closest('section')!;
    expect(await within(list).findByRole('alert')).toHaveTextContent("That didn't load.");
    await userEvent.click(within(list).getByRole('button', { name: 'Try again' }));
    expect(await rows()).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  test('a part whose first read failed says so alone, with Try again, and the other two draw', async () => {
    const p = players();
    await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    const down = vi.spyOn(p.fake, 'tradesRecent').mockRejectedValue(new Error('offline'));
    show(p);
    expect(await rows()).toHaveLength(1);
    expect(await mine()).toHaveLength(1);
    const pane = await screen.findByRole('region', { name: 'Recently traded' });
    expect(await within(pane).findByRole('alert')).toHaveTextContent("That didn't load.");
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.queryByText('Nothing has been traded yet.')).toBeNull();
    down.mockRestore();
    await userEvent.click(within(pane).getByRole('button', { name: 'Try again' }));
    expect(await within(pane).findByText('Nothing has been traded yet.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('Your offers that failed to read says so there, and Try again reads it', async () => {
    const p = players();
    await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    const real = p.fake.tradingPage.bind(p.fake);
    const down = vi.spyOn(p.fake, 'tradingPage').mockImplementation((tab, ...rest) => (tab === 'mine' ? Promise.reject(new Error('offline')) : real(tab, ...rest)));
    show(p);
    const pane = await screen.findByRole('region', { name: 'Your offers' });
    expect(await within(pane).findByRole('alert')).toHaveTextContent("That didn't load.");
    expect(within(pane).queryByText('You have no open offers.')).toBeNull();
    expect(await rows()).toHaveLength(1);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    down.mockRestore();
    await userEvent.click(within(pane).getByRole('button', { name: 'Try again' }));
    expect(await mine()).toHaveLength(1);
  });
});

describe('Your offers past one page', () => {
  /** Ana with `n` offers open, the oldest first posted, on an instance that lets one account hold 50. */
  async function holding(n: number) {
    const p = players({ ana: { whoops: n } }, 50);
    const ids: string[] = [];
    for (let i = 0; i < n; i++) ids.push(await post(p, 'ana', [card1('whoops', 1)], [wantCard('stick', 1)]));
    show(p);
    const pane = await screen.findByRole('region', { name: 'Your offers' });
    await mine();
    return { p, ids, pane, more: () => within(pane).queryByRole('button', { name: 'Show more' }) };
  }
  const withdraw = async (row: HTMLElement) => {
    await userEvent.click(within(row).getByRole('button', { name: /^Withdraw/u }));
    await userEvent.click(within(row).getByRole('button', { name: 'Withdraw it' }));
  };

  test('26 open offers: Show more brings the last, which can be withdrawn', async () => {
    const { p, ids, more } = await holding(26);
    expect(await mine()).toHaveLength(25);
    await userEvent.click(more()!);
    await waitFor(async () => expect(await mine()).toHaveLength(26));
    expect(more()).toBeNull();
    const last = (await mine())[25]!;
    expect(last).toHaveAttribute('data-kb-offer', ids[0]);
    /* The button that was pressed is gone: focus is on the first row it brought. */
    await waitFor(() => expect(within(last).getByRole('button', { name: /^Withdraw/u })).toHaveFocus());
    await withdraw(last);
    await waitFor(async () => expect(await mine()).toHaveLength(25));
    expect((await p.fake.tradingPage('mine', null, false, null)).open).toBe(25);
  }, 20_000);

  test('25 open offers are one page, with no Show more', async () => {
    const { more } = await holding(25);
    expect(await mine()).toHaveLength(25);
    expect(more()).toBeNull();
  }, 20_000);

  test('a withdrawal reads back as many as were shown, so the rows below the first page stay', async () => {
    const { more } = await holding(28);
    await userEvent.click(more()!);
    await waitFor(async () => expect(await mine()).toHaveLength(28));
    await withdraw((await mine())[26]!);
    await waitFor(async () => expect(await mine()).toHaveLength(27));
    await waitFor(async () => expect(within((await mine())[26]!).getByRole('button', { name: /^Withdraw/u })).toHaveFocus());
    expect(more()).toBeNull();
  }, 20_000);

  test('a second press while the page is on its way asks nothing more, and the pane is busy meanwhile', async () => {
    const { p, pane, more } = await holding(26);
    const real = p.fake.tradingPage.bind(p.fake);
    let answer = () => {};
    const gate = new Promise<void>((r) => { answer = r; });
    const read = vi.spyOn(p.fake, 'tradingPage').mockImplementation(async (...a) => { await gate; return real(...a); });
    expect(pane).not.toHaveAttribute('aria-busy');
    await userEvent.click(more()!);
    expect(pane).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(more()!);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith('mine', null, false, expect.objectContaining({ id: expect.any(String) }));
    answer();
    await waitFor(async () => expect(await mine()).toHaveLength(26));
    expect(pane).not.toHaveAttribute('aria-busy');
  }, 20_000);

  test('an old read answered while Show more is on its way is dropped', async () => {
    const { p, pane, more } = await holding(26);
    const real = p.fake.tradingPage.bind(p.fake);
    const never = new Promise<never>(() => {});
    let late = () => {};
    const old = new Promise<void>((r) => { late = r; });
    let asked = 0;
    vi.spyOn(p.fake, 'tradingPage').mockImplementation(async (which, ...rest) => {
      const page = await real(which, ...rest);
      if (which !== 'mine') return page;
      asked++;
      if (asked === 1) { await old; return { ...page, open: 49 }; }
      return asked === 2 ? page : never;
    });
    const go = (path: string) => act(() => { window.history.pushState(null, '', path); window.dispatchEvent(new PopStateEvent('popstate')); });
    go('/trading?tab=mine');
    go('/trading?tab=recent');
    go('/trading?tab=mine');
    await waitFor(() => expect(asked).toBe(2));
    await waitFor(() => expect(pane).not.toHaveAttribute('aria-busy'));
    await userEvent.click(more()!);
    expect(asked).toBe(3);
    await act(async () => { late(); await new Promise((r) => setTimeout(r, 20)); });
    expect(within(pane).getByText('26 of 50 open')).toBeInTheDocument();
    expect(pane).toHaveAttribute('aria-busy', 'true');
  }, 20_000);

  test('a withdrawal with only the first page shown reads only the first page back, and marks the pane busy', async () => {
    const { p, pane, more } = await holding(28);
    const real = p.fake.tradingPage.bind(p.fake);
    let answer = () => {};
    const gate = new Promise<void>((r) => { answer = r; });
    const read = vi.spyOn(p.fake, 'tradingPage').mockImplementation(async (...a) => { await gate; return real(...a); });
    await withdraw((await mine())[0]!);
    await waitFor(() => expect(pane).toHaveAttribute('aria-busy', 'true'));
    answer();
    expect(await within(pane).findByText('27 of 50 open')).toBeInTheDocument();
    expect(await mine()).toHaveLength(25);
    expect(more()).toBeInTheDocument();
    expect(read.mock.calls.filter((c) => c[0] === 'mine')).toEqual([['mine', null, false, null]]);
  }, 20_000);

  test('a withdrawal past the first page asks for the second by the first one\'s cursor', async () => {
    const { p, more } = await holding(28);
    await userEvent.click(more()!);
    await waitFor(async () => expect(await mine()).toHaveLength(28));
    const read = vi.spyOn(p.fake, 'tradingPage');
    await withdraw((await mine())[27]!);
    await waitFor(async () => expect(await mine()).toHaveLength(27));
    expect(read.mock.calls.filter((c) => c[0] === 'mine')).toEqual([['mine', null, false, null], ['mine', null, false, expect.objectContaining({ id: expect.any(String) })]]);
  }, 20_000);

  test('a Show more that fails keeps the rows read, says so, and Try again reads on', async () => {
    const { p, pane, more } = await holding(26);
    const real = p.fake.tradingPage.bind(p.fake);
    const down = vi.spyOn(p.fake, 'tradingPage').mockImplementation((which, ...rest) => (which === 'mine' ? Promise.reject(new Error('offline')) : real(which, ...rest)));
    await userEvent.click(more()!);
    expect(await within(pane).findByRole('alert')).toHaveTextContent("That didn't load.");
    expect(await mine()).toHaveLength(25);
    expect(more()).toBeNull();
    expect(within(pane).getByText('26 of 50 open')).toBeInTheDocument();
    down.mockRestore();
    await userEvent.click(within(pane).getByRole('button', { name: 'Try again' }));
    await waitFor(async () => expect(await mine()).toHaveLength(26));
    expect(within(pane).queryByRole('alert')).toBeNull();
  }, 20_000);
});

describe('the filters', () => {
  test('an item filter keeps the offers that name the item on either side, and says when none do', async () => {
    const p = players();
    p.fake.seed.gear(p.bo, { band: 1 });
    await post(p, 'bo', [card1('whoops', 3)], [wantCard('stick', 1)]);
    await post(p, 'bo', [gear1('band')], [wantCard('hush', 1)]);
    p.as('ana');
    show(p);
    expect(await rows()).toHaveLength(2);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Show' }), 'Headband');
    await waitFor(async () => expect(await rows()).toHaveLength(1));
    expect((await rows())[0]).toHaveTextContent('Headband');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Show' }), 'Tall Hat');
    expect(await screen.findByText('No offers match. Try another item.')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Show' })).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Show' }), 'Any item');
    await waitFor(async () => expect(await rows()).toHaveLength(2));
  });

  test('"Only ones I can fill" keeps the offers the reader\'s hand fills', async () => {
    const p = players();
    await post(p, 'bo', [card1('whoops', 3)], [wantAny('sweet', 2)]);
    await post(p, 'bo', [card1('hush', 1)], [wantCard('whoops', 40)]);
    p.as('ana');
    show(p);
    expect(await rows()).toHaveLength(2);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Only ones I can fill' }));
    await waitFor(async () => expect(await rows()).toHaveLength(1));
    expect((await rows())[0]).toHaveTextContent('3 Whoops!');
  });

  test('a page that is short or empty with more to read is read on until it is not: the match behind a run of offers is found, and "no match" waits for the end', async () => {
    const p = players({ ana: { whoops: 6, stick: 4 }, bo: { whoops: 30 }, cy: { whoops: 30 } });
    /* The one offer the reader can fill is the oldest; behind it, more unfillable offers than one call looks at stand in front. */
    await post(p, 'bo', [card1('whoops', 1)], [wantCard('stick', 1)]);
    for (let i = 0; i < TRADE_SCAN_MOST + 1; i++) await post(p, i % 2 === 0 ? 'bo' : 'cy', [card1('whoops', 1)], [wantCard('hush', 9)]);
    p.as('ana');
    show(p);
    expect(await rows()).toHaveLength(TRADE_SCAN_MOST + 2);
    const asked = vi.spyOn(p.fake, 'tradingPage');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Only ones I can fill' }));
    await waitFor(async () => expect(await rows()).toHaveLength(1));
    expect(asked.mock.calls.filter((c) => c[2] === true).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText('No offers match. Try another item.')).toBeNull();
  });

  test('with nothing the reader can fill at the end of the list it says no offer matches', async () => {
    const p = players();
    await post(p, 'bo', [card1('whoops', 3)], [wantCard('hush', 9)]);
    p.as('ana');
    show(p);
    await rows();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Only ones I can fill' }));
    expect(await screen.findByText('No offers match. Try another item.')).toBeInTheDocument();
  });

  test('more pages are read from the cursor with "Show more offers", each offer once', async () => {
    const p = players({ ana: {}, bo: { whoops: 40 } }, 50);
    for (let i = 0; i < 27; i++) await post(p, 'bo', [card1('whoops', 1)], [wantCard('stick', 1)]);
    p.as('ana');
    show(p);
    expect(await rows()).toHaveLength(25);
    await userEvent.click(screen.getByRole('button', { name: 'Show more offers' }));
    await waitFor(async () => expect(await rows()).toHaveLength(27));
    expect(screen.queryByRole('button', { name: 'Show more offers' })).toBeNull();
    expect(new Set((await rows()).map((r) => r.getAttribute('data-kb-offer'))).size).toBe(27);
  });
});

describe('the rail', () => {
  test('Your offers: how many of the most are open, the time left, and Withdraw, which asks once and then gives the cards back', async () => {
    const p = players();
    await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    await post(p, 'bo', [card1('whoops', 2)], [wantCard('stick', 1)]);
    p.as('ana');
    const withdrawn = vi.spyOn(p.fake, 'withdrawOffer');
    show(p);
    expect(await screen.findByText('1 of 5 open')).toBeInTheDocument();
    const [row] = await mine();
    expect(row).toHaveTextContent('2 Whoops!');
    expect(row).toHaveTextContent('7 days left');
    expect(row).not.toHaveTextContent('Yours');
    await userEvent.click(within(row!).getByRole('button', { name: /^Withdraw/u }));
    expect(withdrawn).not.toHaveBeenCalled();
    expect(within(row!).getByText('Withdraw this offer? 2 Whoops! come back to your hand.')).toBeInTheDocument();
    await userEvent.click(within(row!).getByRole('button', { name: 'Keep it open' }));
    expect(withdrawn).not.toHaveBeenCalled();
    await userEvent.click(within(row!).getByRole('button', { name: /^Withdraw/u }));
    await userEvent.click(within(row!).getByRole('button', { name: 'Withdraw it' }));
    await waitFor(() => expect(withdrawn).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Withdrawn. 2 Whoops! are back in your hand.')).toBeInTheDocument();
    expect(await screen.findByText('You have no open offers.')).toBeInTheDocument();
    expect(await screen.findByText('0 of 5 open')).toBeInTheDocument();
    expect((await p.fake.myCards()).find((c) => c.card === 'whoops')?.held).toBe(6);
    /* The withdrawn offer is gone from the list as well, and the other player's stays. */
    await waitFor(async () => expect(await rows()).toHaveLength(1));
  });

  test('a rail row shows its first line and "+N more" where a side has more, and the offer in full is in the list', async () => {
    const p = players();
    p.fake.seed.gear(p.ana, { band: 1 });
    await post(p, 'ana', [card1('whoops', 2), card1('stick', 1), gear1('band')], [wantCard('hush', 1)]);
    show(p);
    const [row] = await mine();
    expect(row).toHaveTextContent('2 Whoops!');
    expect(within(row!).queryByText('Headband')).toBeNull();
    expect(row).toHaveTextContent('+2 more');
    expect(within(row!).queryByRole('button', { name: /more/u })).toBeNull();
    expect(await rows()).toHaveLength(1);
    expect((await rows())[0]).toHaveTextContent('Headband');
  });

  test('Recently traded: what went for what and how long ago, newest five first, and no one', async () => {
    const p = players();
    const offer = await post(p, 'bo', [card1('whoops', 3)], [wantCard('stick', 2)]);
    p.as('ana');
    expect((await p.fake.takeOffer(offer, [[{ item: 'card', card: 'stick', n: 2 }]])).ok).toBe(true);
    show(p);
    const [row] = await traded();
    expect(row).toHaveTextContent('3 Whoops!');
    expect(row).toHaveTextContent('2 Stick Around');
    expect(within(row!).getByText('just now')).toBeInTheDocument();
    expect(within(row!).queryByRole('button')).toBeNull();
    expect(screen.queryByText('Traded')).toBeNull();
  });

  test('Recently traded shows five, and "Show more" shows what was read, then reads on from the cursor, each trade once', async () => {
    const p = players({ ana: { stick: 40 }, bo: { whoops: 40 } }, 50);
    for (let i = 0; i < 27; i++) {
      const offer = await post(p, 'bo', [card1('whoops', 1)], [wantCard('stick', 1)]);
      p.as('ana');
      expect((await p.fake.takeOffer(offer, [[{ item: 'card', card: 'stick', n: 1 }]])).ok).toBe(true);
    }
    const read = vi.spyOn(p.fake, 'tradesRecent');
    show(p);
    expect(await traded()).toHaveLength(5);
    const pane = screen.getByRole('region', { name: 'Recently traded' });
    await userEvent.click(within(pane).getByRole('button', { name: 'Show more' }));
    await waitFor(async () => expect(await traded()).toHaveLength(25));
    expect(read.mock.calls.filter((c) => c[0] !== null)).toHaveLength(0);
    await userEvent.click(within(pane).getByRole('button', { name: 'Show more' }));
    await waitFor(async () => expect(await traded()).toHaveLength(27));
    expect(read.mock.calls.filter((c) => c[0] !== null)).toHaveLength(1);
    expect(within(pane).queryByRole('button', { name: 'Show more' })).toBeNull();
    expect(new Set((await traded()).map((r) => r.getAttribute('data-kb-offer'))).size).toBe(27);
  });

  test('with a few trades there is no "Show more" past what is shown', async () => {
    const p = players();
    const offer = await post(p, 'bo', [card1('whoops', 3)], [wantCard('stick', 2)]);
    p.as('ana');
    expect((await p.fake.takeOffer(offer, [[{ item: 'card', card: 'stick', n: 2 }]])).ok).toBe(true);
    show(p);
    await traded();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });
});

describe('moves that land late', () => {
  /** 27 trades read, an own offer posted, and a Recently traded read held until `release`. */
  async function lateWorld() {
    const p = players({ ana: { stick: 40, whoops: 5 }, bo: { whoops: 40 } }, 50);
    for (let i = 0; i < 27; i++) {
      const offer = await post(p, 'bo', [card1('whoops', 1)], [wantCard('stick', 1)]);
      p.as('ana');
      expect((await p.fake.takeOffer(offer, [[{ item: 'card', card: 'stick', n: 1 }]])).ok).toBe(true);
    }
    await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    return p;
  }
  const hold = () => { let release: () => void = () => {}; const held = new Promise<void>((r) => { release = r; }); return { held, release }; };

  test('a withdrawal that lands while a Show more read was out leaves Recently traded as that read left it, not busy and not shrunk', async () => {
    const p = await lateWorld();
    const real = p.fake.tradesRecent.bind(p.fake);
    const more = hold();
    vi.spyOn(p.fake, 'tradesRecent').mockImplementation(async (before) => { const page = await real(before); if (before !== null) await more.held; return page; });
    const realWithdraw = p.fake.withdrawOffer.bind(p.fake);
    const late = hold();
    vi.spyOn(p.fake, 'withdrawOffer').mockImplementation(async (id) => { await late.held; return realWithdraw(id); });
    show(p);
    expect(await traded()).toHaveLength(5);
    const pane = screen.getByRole('region', { name: 'Recently traded' });
    await userEvent.click(within(pane).getByRole('button', { name: 'Show more' }));
    await waitFor(async () => expect(await traded()).toHaveLength(25));
    await userEvent.click(within(pane).getByRole('button', { name: 'Show more' }));
    const [row] = await mine();
    await userEvent.click(within(row!).getByRole('button', { name: /^Withdraw/u }));
    await userEvent.click(within(row!).getByRole('button', { name: 'Withdraw it' }));
    more.release();
    await waitFor(async () => expect(await traded()).toHaveLength(27));
    late.release();
    await screen.findByText('You have no open offers.');
    await waitFor(() => expect(pane).not.toHaveAttribute('aria-busy'));
    expect(await traded()).toHaveLength(27);
  });

  test('a Show more that is out cannot be pressed again to read the same page twice', async () => {
    const p = await lateWorld();
    const real = p.fake.tradesRecent.bind(p.fake);
    const more = hold();
    const read = vi.spyOn(p.fake, 'tradesRecent').mockImplementation(async (before) => { const page = await real(before); if (before !== null) await more.held; return page; });
    show(p);
    await traded();
    const pane = screen.getByRole('region', { name: 'Recently traded' });
    await userEvent.click(within(pane).getByRole('button', { name: 'Show more' }));
    await waitFor(async () => expect(await traded()).toHaveLength(25));
    const button = within(pane).getByRole('button', { name: 'Show more' });
    await userEvent.click(button);
    await userEvent.click(button);
    await userEvent.click(button);
    more.release();
    await waitFor(async () => expect(await traded()).toHaveLength(27));
    expect(read.mock.calls.filter((c) => c[0] !== null)).toHaveLength(1);
  });

  test('Try again after a failed "Show more offers" retries that page, not the first', async () => {
    const p = players({ ana: {}, bo: { whoops: 40 } }, 50);
    for (let i = 0; i < 27; i++) await post(p, 'bo', [card1('whoops', 1)], [wantCard('stick', 1)]);
    p.as('ana');
    show(p);
    expect(await rows()).toHaveLength(25);
    const page = vi.spyOn(p.fake, 'tradingPage');
    page.mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(screen.getByRole('button', { name: 'Show more offers' }));
    const list = (await screen.findByRole('heading', { name: 'Open offers' })).closest('section')!;
    await userEvent.click(await within(list).findByRole('button', { name: 'Try again' }));
    await waitFor(async () => expect(await rows()).toHaveLength(27));
    const retried = page.mock.calls.at(-1)!;
    expect(retried[0]).toBe('open');
    expect(retried[3]).not.toBeNull();
  });

  test('an alert to Your offers opened while on the page reads Your offers again', async () => {
    const p = players();
    show(p);
    expect(await screen.findByText('You have no open offers.')).toBeInTheDocument();
    await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    const read = vi.spyOn(p.fake, 'tradingPage');
    act(() => { window.history.pushState(null, '', '/trading?tab=mine'); window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(await mine()).toHaveLength(1);
    expect(read.mock.calls.some((c) => c[0] === 'mine')).toBe(true);
  });
});

describe('the phone: one column, and a switch of three parts', () => {
  test('a real tablist under Post an offer: Open, Yours with the count and Traded, one part at a time, the keys moving along it', async () => {
    narrow();
    const p = players();
    await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    const user = userEvent.setup();
    show(p);
    const open = await tab('Open');
    expect(screen.getByRole('tablist', { name: 'Trading Post' })).toBeInTheDocument();
    expect(open).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Yours · 1' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Traded' })).toBeInTheDocument();
    expect(await rows()).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: 'Your offers' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Recently traded' })).toBeNull();
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', open.id);
    open.focus();
    await user.keyboard('{ArrowRight}');
    const yours = screen.getByRole('tab', { name: 'Yours · 1' });
    await waitFor(() => expect(yours).toHaveAttribute('aria-selected', 'true'));
    expect(yours).toHaveFocus();
    expect(await mine()).toHaveLength(1);
    expect(screen.queryByRole('list', { name: 'Open offers' })).toBeNull();
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', yours.id);
    await user.keyboard('{End}');
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Traded' })).toHaveAttribute('aria-selected', 'true'));
    expect(await screen.findByText('Nothing has been traded yet.')).toBeInTheDocument();
    await user.keyboard('{ArrowRight}');
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Open' })).toHaveAttribute('aria-selected', 'true'));
    expect(await rows()).toHaveLength(1);
  });

  test('Post an offer stands above the switch', async () => {
    narrow();
    const p = players();
    show(p);
    const button = await screen.findByRole('button', { name: 'Post an offer' });
    const list = await screen.findByRole('tablist');
    expect(button.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('a posted offer lands on Yours, where the post took the player, with its line said there', async () => {
    narrow();
    const p = players();
    show(p);
    await userEvent.click(await screen.findByRole('button', { name: 'Post an offer' }));
    const d = await screen.findByRole('dialog', { name: 'Post an offer' });
    await userEvent.click(await within(d).findByRole('button', { name: 'One more Whoops!' }));
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    await userEvent.click(within(d).getByRole('button', { name: 'Post offer' }));
    expect(await screen.findByText(/^Posted\. It stays open until /u)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Yours · 1' })).toHaveAttribute('aria-selected', 'true'));
    expect(await mine()).toHaveLength(1);
    /* The line is about the screen it was said on: another part starts without it. */
    await userEvent.click(await tab('Open'));
    await waitFor(() => expect(screen.queryByText(/^Posted\. It stays open until /u)).toBeNull());
  });

  test('a line a take said is gone when another part is chosen', async () => {
    narrow();
    const p = players({ ana: { whoops: 6, stick: 4 } });
    await post(p, 'bo', [card1('whoops', 3)], [wantCard('stick', 2)]);
    p.as('ana');
    show(p);
    await userEvent.click(await screen.findByRole('button', { name: 'Take: 3 Whoops! for 2 Stick Around' }));
    await userEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: 'Take' }));
    expect(await screen.findByText('You took the offer. You received 3 Whoops!.')).toBeInTheDocument();
    await userEvent.click(await tab(/^Yours/u));
    await waitFor(() => expect(screen.queryByText('You took the offer. You received 3 Whoops!.')).toBeNull());
  });
});

describe('what the address says', () => {
  test('?tab=mine opens a phone on Yours, and ?tab=recent on Traded', async () => {
    narrow();
    const p = players();
    await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    show(p, '/trading?tab=mine');
    expect(await tab(/^Yours/u)).toHaveAttribute('aria-selected', 'true');
    expect(await mine()).toHaveLength(1);
    cleanup();
    show(p, '/trading?tab=recent');
    expect(await tab('Traded')).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('Nothing has been traded yet.')).toBeInTheDocument();
  });

  test('at the boards\' width ?tab=mine moves focus to Your offers\' heading once the page has drawn, and ?tab=recent to Recently traded\'s', async () => {
    const p = players();
    await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    show(p, '/trading?tab=mine');
    const heading = await screen.findByRole('heading', { level: 2, name: 'Your offers' });
    expect(heading).toHaveAttribute('tabindex', '-1');
    await waitFor(() => expect(heading).toHaveFocus());
    cleanup();
    show(p, '/trading?tab=recent');
    const other = await screen.findByRole('heading', { level: 2, name: 'Recently traded' });
    expect(other).toHaveAttribute('tabindex', '-1');
    await waitFor(() => expect(other).toHaveFocus());
  });

  test('the plain address moves focus nowhere, and the load reads each part once', async () => {
    const p = players();
    const open = vi.spyOn(p.fake, 'tradingPage');
    show(p);
    await screen.findByText('No open offers. Post the first.');
    expect(screen.getByRole('heading', { level: 2, name: 'Your offers' })).not.toHaveFocus();
    expect(document.body).toHaveFocus();
    expect(open.mock.calls.filter((c) => c[0] === 'open' && c[3] === null)).toHaveLength(1);
  });
});

describe('Post an offer at the cap', () => {
  test('is off, says why in words, and opens nothing', async () => {
    const p = players({ ana: { whoops: 40 } });
    for (let i = 0; i < 5; i++) await post(p, 'ana', [card1('whoops', 1)], [wantCard('stick', 1)]);
    show(p);
    const button = await screen.findByRole('button', { name: 'Post an offer' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    const reason = 'You have 5 of 5 offers open. Withdraw one in Your offers, or wait for one to end.';
    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(button).toHaveAccessibleDescription(reason);
    await userEvent.click(button);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Take', () => {
  test('a stale Take is answered "no longer open": the dialog closes, a status line says so and the row leaves the list', async () => {
    const p = players({ ana: { whoops: 6, stick: 4 } });
    const offer = await post(p, 'bo', [card1('whoops', 3)], [wantCard('stick', 1)]);
    await post(p, 'bo', [card1('hush', 1)], [wantCard('stick', 1)]);
    p.as('ana');
    show(p);
    expect(await rows()).toHaveLength(2);
    p.as('bo');
    expect((await p.fake.withdrawOffer(offer)).ok).toBe(true);
    p.as('ana');
    await userEvent.click(await screen.findByRole('button', { name: 'Take: 3 Whoops! for Stick Around' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Take' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getAllByRole('status').map((x) => x.textContent).join(' ')).toContain('This offer is no longer open.');
    await waitFor(async () => expect(await rows()).toHaveLength(1));
    expect((await rows())[0]).toHaveTextContent('Hush');
  });

  test('a taken offer is said in words, the cards are in the hand and the row is gone', async () => {
    const p = players({ ana: { whoops: 6, stick: 4 } });
    await post(p, 'bo', [card1('whoops', 3)], [wantCard('stick', 2)]);
    p.as('ana');
    show(p);
    await userEvent.click(await screen.findByRole('button', { name: 'Take: 3 Whoops! for 2 Stick Around' }));
    await userEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: 'Take' }));
    expect(await screen.findByText('You took the offer. You received 3 Whoops!.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('No open offers. Post the first.')).toBeInTheDocument();
    expect((await p.fake.myCards()).find((c) => c.card === 'whoops')?.held).toBe(9);
    expect(await screen.findByText('0 of 5 open')).toBeInTheDocument();
    expect(await traded()).toHaveLength(1);
  });
});

describe('what the page never says', () => {
  test('no tab, row, dialog or line names a character or an account', async () => {
    const p = players();
    p.fake.seed.gear(p.bo, { band: 1 });
    const own = await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    const theirs = await post(p, 'bo', [card1('whoops', 3), gear1('band')], [wantAny('sweet', 2)]);
    const done = await post(p, 'cy', [card1('whoops', 1)], [wantCard('stick', 1)]);
    p.as('ana');
    expect((await p.fake.takeOffer(done, [[{ item: 'card', card: 'stick', n: 1 }]])).ok).toBe(true);
    void own; void theirs;
    const everything = () => document.body.textContent ?? '';
    const clean = () => { for (const name of PRIVATE) expect(everything()).not.toContain(name); };
    show(p);
    await rows();
    clean();
    await userEvent.click(await screen.findByRole('button', { name: /^Take: 3 Whoops! and Headband/u }));
    await screen.findByRole('dialog');
    clean();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    await mine();
    await traded();
    clean();
    await userEvent.click(await screen.findByRole('button', { name: 'Post an offer' }));
    await screen.findByRole('dialog');
    clean();
  });
});

describe('what the page keeps across its own moves', () => {
  test('a posted offer is said where the post lands: Your offers, and the list, read again', async () => {
    const p = players();
    show(p);
    expect(await screen.findByText('No open offers. Post the first.')).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Post an offer' }));
    const d = await screen.findByRole('dialog', { name: 'Post an offer' });
    await userEvent.click(await within(d).findByRole('button', { name: 'One more Whoops!' }));
    await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
    await userEvent.click(within(d).getByRole('button', { name: 'Post offer' }));
    expect(await screen.findByText(/^Posted\. It stays open until /u)).toBeInTheDocument();
    expect(await mine()).toHaveLength(1);
    expect(await rows()).toHaveLength(1);
    expect(screen.getByTestId('at')).toHaveTextContent(/^\/trading$/u);
    expect(await screen.findByText('1 of 5 open')).toBeInTheDocument();
  });

  test('a post reads the list and Your offers again, and a take reads all three', async () => {
    const p = players({ ana: { whoops: 6, stick: 4 } });
    await post(p, 'bo', [card1('whoops', 3)], [wantCard('stick', 2)]);
    p.as('ana');
    const page = vi.spyOn(p.fake, 'tradingPage');
    const recent = vi.spyOn(p.fake, 'tradesRecent');
    show(p);
    await rows();
    const kinds = () => page.mock.calls.map((c) => c[0]);
    expect(kinds().filter((k) => k === 'open')).toHaveLength(1);
    expect(kinds().filter((k) => k === 'mine')).toHaveLength(1);
    expect(recent).toHaveBeenCalledTimes(1);
    await userEvent.click(await screen.findByRole('button', { name: 'Take: 3 Whoops! for 2 Stick Around' }));
    await userEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: 'Take' }));
    await waitFor(() => expect(recent).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(kinds().filter((k) => k === 'open')).toHaveLength(2));
    await waitFor(() => expect(kinds().filter((k) => k === 'mine')).toHaveLength(2));
    expect(await traded()).toHaveLength(1);
  });

  test('a withdrawal reads the list and Your offers again, not Recently traded', async () => {
    const p = players();
    await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    p.as('ana');
    const page = vi.spyOn(p.fake, 'tradingPage');
    const recent = vi.spyOn(p.fake, 'tradesRecent');
    show(p);
    const [row] = await mine();
    await userEvent.click(within(row!).getByRole('button', { name: /^Withdraw/u }));
    await userEvent.click(within(row!).getByRole('button', { name: 'Withdraw it' }));
    await screen.findByText('You have no open offers.');
    await waitFor(() => expect(page.mock.calls.filter((c) => c[0] === 'open')).toHaveLength(2));
    expect(page.mock.calls.filter((c) => c[0] === 'mine')).toHaveLength(2);
    expect(recent).toHaveBeenCalledTimes(1);
  });

  test('after a Withdraw, focus goes to the next row\'s control, and to Your offers\' heading when no row is left', async () => {
    const p = players();
    await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    await post(p, 'ana', [card1('stick', 1)], [wantCard('whoops', 1)]);
    p.as('ana');
    show(p);
    const [first] = await mine();
    await userEvent.click(within(first!).getByRole('button', { name: /^Withdraw/u }));
    await userEvent.click(within(first!).getByRole('button', { name: 'Withdraw it' }));
    await waitFor(async () => expect(await mine()).toHaveLength(1));
    const [left] = await mine();
    await waitFor(() => expect(within(left!).getByRole('button', { name: /^Withdraw/u })).toHaveFocus());
    await userEvent.click(within(left!).getByRole('button', { name: /^Withdraw/u }));
    await userEvent.click(within(left!).getByRole('button', { name: 'Withdraw it' }));
    await screen.findByText('You have no open offers.');
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Your offers' })).toHaveFocus());
  });

  test('an offer that is already gone says so, and focus still lands in the page', async () => {
    const p = players();
    const gone = await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    p.as('ana');
    show(p);
    const [row] = await mine();
    await userEvent.click(within(row!).getByRole('button', { name: /^Withdraw/u }));
    expect((await p.fake.withdrawOffer(gone)).ok).toBe(true);
    await userEvent.click(within(row!).getByRole('button', { name: 'Withdraw it' }));
    expect((await screen.findAllByText('This offer is no longer open.')).length).toBeGreaterThan(0);
    await screen.findByText('You have no open offers.');
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Your offers' })).toHaveFocus());
  });

  test('after a take the hand is read again, so another row does not claim what the take spent', async () => {
    const p = players({ ana: { whoops: 6, stick: 4 } });
    await post(p, 'bo', [card1('hush', 1)], [wantCard('stick', 3)]);
    const other = await post(p, 'bo', [card1('whoops', 1)], [wantCard('stick', 3)]);
    p.as('ana');
    show(p);
    const [newer, older] = await rows();
    await waitFor(() => expect(within(newer!).getByText('You have what it asks')).toBeInTheDocument());
    expect(within(older!).getByText('You have what it asks')).toBeInTheDocument();
    await userEvent.click(within(older!).getByRole('button', { name: /^Take/u }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Take' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(async () => expect(await rows()).toHaveLength(1));
    const [left] = await rows();
    expect(left).toHaveAttribute('data-kb-offer', other);
    await waitFor(() => expect(within(left!).queryByText('You have what it asks')).toBeNull());
  });

  test('a dialog uses the hand the page already read: no second read, and no "Looking at what you hold"', async () => {
    const p = players({ ana: { whoops: 6, stick: 4 } });
    await post(p, 'bo', [card1('whoops', 1)], [wantCard('stick', 1)]);
    p.as('ana');
    const wardrobe = vi.spyOn(p.fake, 'wardrobe');
    show(p);
    const take = await screen.findByRole('button', { name: /^Take/u });
    await waitFor(() => expect(wardrobe).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 100));
    const before = wardrobe.mock.calls.length;
    await userEvent.click(take);
    const d = await screen.findByRole('dialog');
    expect(within(d).queryByText('Looking at what you hold.')).toBeNull();
    await new Promise((r) => setTimeout(r, 50));
    expect(wardrobe).toHaveBeenCalledTimes(before);
  });
});
