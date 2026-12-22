import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { renderInWorld } from '../test-world.tsx';
import { Frame } from './Frame.tsx';

/** A window this wide, as matchMedia and the window answer it (jsdom has none; the document's clientWidth is 0, so innerWidth decides). */
function width(px: number) {
  vi.stubGlobal('matchMedia', (q: string) => {
    const m = /\((min|max)-width:\s*([\d.]+)px\)/.exec(q);
    const matches = m ? (m[1] === 'min' ? px >= Number(m[2]) : px <= Number(m[2])) : false;
    return { matches, media: q, addEventListener: () => {}, removeEventListener: () => {} } as unknown as MediaQueryList;
  });
  vi.stubGlobal('innerWidth', px);
}

const PEEK = 'Armed · Whoops!, press to put it back';
const ARMED_WORDS = 'Whoops! is armed. Press Play Whoops! on a post, the dashed + mark beside its date, to play it there, or press the armed card or Esc to put it back.';
const PUT_BACK_WORDS = 'Whoops! is put back.';

/** The Frame over a signed-in account that holds the test instance's Whoops!, on a board `px` wide, with the hand closed. */
async function frame(px: number) {
  width(px);
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
  renderInWorld(<Frame><p>page</p></Frame>, {
    seed: (fake) => {
      const me = fake.seed.account('me', { seasoned: true });
      fake.seed.character(me, 'Pipewrench', 'face');
      fake.seed.settle({ wallet: { [me]: 240 } });
      fake.seed.cards(me, { whoops: 1 });
      fake.signInAs(me);
    },
  });
  await screen.findByRole('button', { name: /^Hand, 1 postcard/u });
}

const handButton = () => screen.getByRole('button', { name: /^Hand, / });
const peeks = () => screen.queryAllByRole('button', { name: PEEK });
const status = () => screen.getByRole('status', { name: 'Playing a card' });
const drawer = () => screen.getByRole('dialog', { name: 'Your hand' });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });

/** Opens the hand and presses its Whoops!, which arms it and puts the hand away. */
async function arm() {
  await userEvent.click(handButton());
  await userEvent.click(within(drawer()).getByRole('button', { name: /^Whoops!, Salty/u }));
  await settle();
}

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.replaceState(null, '', '/'); });
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-kb-motion');
});

describe('the peek on the Main board', () => {
  beforeEach(() => frame(1440));

  test('with a card armed and the hand closed it is one button, and with none armed or the hand open there is none', async () => {
    expect(peeks()).toHaveLength(0);
    await arm();
    expect(handButton()).toHaveAttribute('aria-expanded', 'false');
    expect(peeks()).toHaveLength(1);
    await userEvent.click(handButton());
    expect(handButton()).toHaveAttribute('aria-expanded', 'true');
    expect(peeks()).toHaveLength(0);
  });

  test('pressing it puts the card back, leaves the hand closed, focuses the hand button and says so', async () => {
    await arm();
    await userEvent.click(screen.getByRole('button', { name: PEEK }));
    await settle();
    expect(peeks()).toHaveLength(0);
    expect(handButton()).toHaveAttribute('aria-expanded', 'false');
    expect(handButton()).toHaveFocus();
    expect(status()).toHaveTextContent(PUT_BACK_WORDS);
  });

  test('Enter on it does the same', async () => {
    await arm();
    screen.getByRole('button', { name: PEEK }).focus();
    await userEvent.keyboard('{Enter}');
    await settle();
    expect(peeks()).toHaveLength(0);
    expect(handButton()).toHaveAttribute('aria-expanded', 'false');
    expect(handButton()).toHaveFocus();
    expect(status()).toHaveTextContent(PUT_BACK_WORDS);
  });

  test('Space on it does the same', async () => {
    await arm();
    screen.getByRole('button', { name: PEEK }).focus();
    await userEvent.keyboard(' ');
    await settle();
    expect(peeks()).toHaveLength(0);
    expect(handButton()).toHaveAttribute('aria-expanded', 'false');
    expect(handButton()).toHaveFocus();
    expect(status()).toHaveTextContent(PUT_BACK_WORDS);
  });

  test('a click whose detail is 2 leaves the card armed', async () => {
    await arm();
    fireEvent.click(screen.getByRole('button', { name: PEEK }), { detail: 2 });
    await settle();
    expect(peeks()).toHaveLength(1);
    expect(status()).not.toHaveTextContent(PUT_BACK_WORDS);
  });

  test('right after arming the status names the armed card as a way out', async () => {
    await arm();
    expect(status()).toHaveTextContent(ARMED_WORDS);
  });

  test('[holds] Esc puts the card back with the hand closed', async () => {
    await arm();
    expect(handButton()).toHaveAttribute('aria-expanded', 'false');
    await userEvent.keyboard('{Escape}');
    await settle();
    await waitFor(() => expect(status()).toHaveTextContent(PUT_BACK_WORDS));
    expect(handButton()).toHaveAttribute('aria-expanded', 'false');
  });

  test('[holds] the hand opened again and the armed card pressed there puts it back and leaves the hand open', async () => {
    await arm();
    await userEvent.click(handButton());
    await userEvent.click(within(drawer()).getByRole('button', { name: /^Whoops!/u }));
    await settle();
    await waitFor(() => expect(status()).toHaveTextContent(PUT_BACK_WORDS));
    expect(handButton()).toHaveAttribute('aria-expanded', 'true');
    expect(drawer()).toBeVisible();
  });
});

describe('the Phone board', () => {
  test('[holds] with a card armed there is exactly one button of the peek\'s name, the hand button', async () => {
    await frame(390);
    const hand = handButton();
    await arm();
    const named = screen.getAllByRole('button', { name: PEEK });
    expect(named).toHaveLength(1);
    expect(named[0]).toBe(hand);
  });
});
