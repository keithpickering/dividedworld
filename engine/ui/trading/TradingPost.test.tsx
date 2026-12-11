/**
 * The Trading Post page (the Trading Post plan, Task 7; its design, section 7): every state of the brief's 7.4 against the fake, the tablist's keys, the rows' words, Withdraw asking once, a stale Take, the short pages
 * "only ones I can fill" can read, and that no page, dialog or status line says a character or an account.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { shortDate } from '../postbit/dates.ts';
import { LoadedTrading } from '../loaded.tsx';
import { useLocation } from '../router.tsx';
import { renderIn } from '../test-world.tsx';
import { TRADE_SCAN_MOST } from '../data/fake.ts';
import { card1, FACES, gear1, PACKS, players, post, PRIVATE, wantAny, wantCard, type Players } from './test-trading.tsx';

beforeEach(() => document.documentElement.setAttribute('data-kb-motion', 'reduce'));
afterEach(() => { cleanup(); vi.restoreAllMocks(); document.documentElement.removeAttribute('data-kb-motion'); });

function At() {
  const { path, query } = useLocation();
  return <output data-testid="at">{`${path}${query.size > 0 ? `?${query.toString()}` : ''}`}</output>;
}
const show = (p: Players, path = '/trading') => renderIn(p.fake, <><LoadedTrading /><At /></>, { instance: p.instance, cards: FACES, packs: PACKS as never, path });
const rows = async () => (await within(await screen.findByRole('list', { name: 'Offers' })).findAllByRole('listitem')).filter((li) => li.hasAttribute('data-kb-offer'));
const tab = (name: string) => screen.findByRole('tab', { name });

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
    expect(row).toHaveTextContent('any 2 Sweet cards');
    expect(within(row!).getByRole('button', { name: 'Take: 3 Whoops! for any 2 Sweet cards' })).toBeInTheDocument();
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

  test('a page that cannot be read says so and tries again', async () => {
    const p = players();
    await post(p, 'bo', [card1('whoops', 3)], [wantCard('stick', 1)]);
    p.as('ana');
    show(p);
    await rows();
    vi.spyOn(p.fake, 'tradingPage').mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Only ones I can fill' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The offers could not be read.');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect((await rows()).length).toBeGreaterThanOrEqual(0);
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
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
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Item' }), 'Headband');
    await waitFor(async () => expect(await rows()).toHaveLength(1));
    expect((await rows())[0]).toHaveTextContent('Headband');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Item' }), 'Tall Hat');
    expect(await screen.findByText('No open offers match.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear the filter' }));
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
    expect(screen.queryByText('No open offers match.')).toBeNull();
  });

  test('with nothing the reader can fill at the end of the list it says no offer matches', async () => {
    const p = players();
    await post(p, 'bo', [card1('whoops', 3)], [wantCard('hush', 9)]);
    p.as('ana');
    show(p);
    await rows();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Only ones I can fill' }));
    expect(await screen.findByText('No open offers match.')).toBeInTheDocument();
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

describe('the tabs', () => {
  test('a real tablist: Open offers is selected, the arrow keys move along it and open the tab, End and Home go to the ends', async () => {
    const p = players();
    const user = userEvent.setup();
    show(p);
    const open = await tab('Open offers');
    expect(screen.getByRole('tablist', { name: 'Trading Post' })).toBeInTheDocument();
    expect(open).toHaveAttribute('aria-selected', 'true');
    open.focus();
    await user.keyboard('{ArrowRight}');
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Mine' })).toHaveAttribute('aria-selected', 'true'));
    expect(screen.getByRole('tab', { name: 'Mine' })).toHaveFocus();
    expect(screen.getByTestId('at')).toHaveTextContent('/trading?tab=mine');
    await user.keyboard('{End}');
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Recently traded' })).toHaveAttribute('aria-selected', 'true'));
    expect(screen.getByTestId('at')).toHaveTextContent('/trading?tab=recent');
    await user.keyboard('{ArrowRight}');
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Open offers' })).toHaveAttribute('aria-selected', 'true'));
    expect(screen.getByTestId('at')).toHaveTextContent('/trading');
    expect(screen.getByTestId('at')).not.toHaveTextContent('tab=');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', open.id);
  });

  test('the address names the tab: an alert opens Mine', async () => {
    const p = players();
    await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    show(p, '/trading?tab=mine');
    expect(await tab('Mine')).toHaveAttribute('aria-selected', 'true');
    expect(await rows()).toHaveLength(1);
  });

  test('Mine: the count, the time left, and Withdraw, which asks once and then gives the cards back', async () => {
    const p = players();
    await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    await post(p, 'bo', [card1('whoops', 2)], [wantCard('stick', 1)]);
    p.as('ana');
    const withdrawn = vi.spyOn(p.fake, 'withdrawOffer');
    show(p, '/trading?tab=mine');
    expect(await screen.findByText('1 of 5 open')).toBeInTheDocument();
    const [row] = await rows();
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
    expect((await p.fake.myCards()).find((c) => c.card === 'whoops')?.held).toBe(6);
  });

  test('Recently traded: what went for what, a TRADED stamp and how long ago, and no one', async () => {
    const p = players();
    const offer = await post(p, 'bo', [card1('whoops', 3)], [wantCard('stick', 2)]);
    p.as('ana');
    expect((await p.fake.takeOffer(offer, [[{ item: 'card', card: 'stick', n: 2 }]])).ok).toBe(true);
    show(p, '/trading?tab=recent');
    const [row] = await rows();
    expect(within(row!).getByText('Gave')).toBeInTheDocument();
    expect(row).toHaveTextContent('3 Whoops!');
    expect(row).toHaveTextContent('2 Stick Around');
    expect(within(row!).getByText('Traded')).toBeInTheDocument();
    expect(within(row!).getByText('just now')).toBeInTheDocument();
    expect(within(row!).queryByRole('button')).toBeNull();
  });

  test('with nothing traded yet, Recently traded says so', async () => {
    const p = players();
    show(p, '/trading?tab=recent');
    expect(await screen.findByText('Nothing has been traded yet.')).toBeInTheDocument();
  });
});

describe('Post an offer at the cap', () => {
  test('is off, says why in words, and opens nothing', async () => {
    const p = players({ ana: { whoops: 40 } });
    for (let i = 0; i < 5; i++) await post(p, 'ana', [card1('whoops', 1)], [wantCard('stick', 1)]);
    show(p);
    const button = await screen.findByRole('button', { name: 'Post an offer' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    const reason = 'You have 5 of 5 offers open. Withdraw one on the Mine tab, or wait for one to end.';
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
    /* The line is about the screen it was said on: another tab starts without it. */
    await userEvent.click(await tab('Mine'));
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Mine' })).toHaveAttribute('aria-selected', 'true'));
    await waitFor(() => expect(screen.queryByText('You took the offer. You received 3 Whoops!.')).toBeNull());
  });
});

describe('what the page never says', () => {
  test('no tab, row, dialog or line names a character or an account', async () => {
    const p = players();
    p.fake.seed.gear(p.bo, { band: 1 });
    const mine = await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    const theirs = await post(p, 'bo', [card1('whoops', 3), gear1('band')], [wantAny('sweet', 2)]);
    const done = await post(p, 'cy', [card1('whoops', 1)], [wantCard('stick', 1)]);
    p.as('ana');
    expect((await p.fake.takeOffer(done, [[{ item: 'card', card: 'stick', n: 1 }]])).ok).toBe(true);
    void mine; void theirs;
    const everything = () => document.body.textContent ?? '';
    const clean = () => { for (const name of PRIVATE) expect(everything()).not.toContain(name); };
    show(p);
    await rows();
    clean();
    await userEvent.click(await screen.findByRole('button', { name: /^Take: 3 Whoops! and Headband/u }));
    await screen.findByRole('dialog');
    clean();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    await userEvent.click(await tab('Mine'));
    await rows();
    clean();
    await userEvent.click(await tab('Recently traded'));
    await rows();
    clean();
    await userEvent.click(await screen.findByRole('button', { name: 'Post an offer' }));
    await screen.findByRole('dialog');
    clean();
  });
});

describe('what the page keeps across its own moves', () => {
  test('a posted offer is said on Mine, where the post took the player, from Open and from Recently traded', async () => {
    for (const start of ['/trading', '/trading?tab=recent']) {
      const p = players();
      show(p, start);
      await userEvent.click(await screen.findByRole('button', { name: 'Post an offer' }));
      const d = await screen.findByRole('dialog', { name: 'Post an offer' });
      await userEvent.type(await within(d).findByRole('spinbutton', { name: 'Whoops!' }), '1');
      await userEvent.selectOptions(within(d).getByRole('combobox', { name: 'Item, line 1' }), 'Stick Around');
      await userEvent.click(within(d).getByRole('button', { name: 'Post' }));
      await waitFor(() => expect(screen.getByTestId('at')).toHaveTextContent('/trading?tab=mine'));
      expect(await screen.findByText(/^Posted\. It stays open until /u)).toBeInTheDocument();
      expect(await rows()).toHaveLength(1);
      cleanup();
    }
  });

  test('a Show more that is still out when the tab changes lands nowhere: Recently traded holds no Open offers and no Show more', async () => {
    const p = players({ ana: {}, bo: { whoops: 60 } }, 100);
    for (let i = 0; i < 55; i++) await post(p, 'bo', [card1('whoops', 1)], [wantCard('stick', 1)]);
    p.as('ana');
    const real = p.fake.tradingPage.bind(p.fake);
    let release: () => void = () => {};
    const held = new Promise<void>((r) => { release = r; });
    vi.spyOn(p.fake, 'tradingPage').mockImplementation(async (tabName, item, canFill, before) => {
      const page = await real(tabName, item, canFill, before);
      if (before !== null) await held;
      return page;
    });
    show(p);
    expect(await rows()).toHaveLength(25);
    await userEvent.click(screen.getByRole('button', { name: 'Show more offers' }));
    await userEvent.click(await tab('Recently traded'));
    expect(await screen.findByText('Nothing has been traded yet.')).toBeInTheDocument();
    release();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('button', { name: /Show more offers|Keep looking/u })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Offers' })).toBeNull();
  });

  test('after a Withdraw, focus goes to the next row\'s control, and to the tab panel when no row is left', async () => {
    const p = players();
    await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    await post(p, 'ana', [card1('stick', 1)], [wantCard('whoops', 1)]);
    p.as('ana');
    show(p, '/trading?tab=mine');
    const [first] = await rows();
    await userEvent.click(within(first!).getByRole('button', { name: /^Withdraw/u }));
    await userEvent.click(within(first!).getByRole('button', { name: 'Withdraw it' }));
    await waitFor(async () => expect(await rows()).toHaveLength(1));
    const [left] = await rows();
    await waitFor(() => expect(within(left!).getByRole('button', { name: /^Withdraw/u })).toHaveFocus());
    await userEvent.click(within(left!).getByRole('button', { name: /^Withdraw/u }));
    await userEvent.click(within(left!).getByRole('button', { name: 'Withdraw it' }));
    await screen.findByText('You have no open offers.');
    await waitFor(() => expect(screen.getByRole('tabpanel')).toHaveFocus());
  });

  test('an offer that is already gone says so, and focus still lands in the page', async () => {
    const p = players();
    const gone = await post(p, 'ana', [card1('whoops', 2)], [wantCard('stick', 1)]);
    p.as('ana');
    show(p, '/trading?tab=mine');
    const [row] = await rows();
    await userEvent.click(within(row!).getByRole('button', { name: /^Withdraw/u }));
    expect((await p.fake.withdrawOffer(gone)).ok).toBe(true);
    await userEvent.click(within(row!).getByRole('button', { name: 'Withdraw it' }));
    expect((await screen.findAllByText('This offer is no longer open.')).length).toBeGreaterThan(0);
    await screen.findByText('You have no open offers.');
    await waitFor(() => expect(screen.getByRole('tabpanel')).toHaveFocus());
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
