/**
 * The page's cue lives as long as its provider, however often the tips store under it is made anew: `TipsProvider` makes one for each account the session
 * settles on, often after the page loaded, and a cue page keyed to it forgot what the page followed, closed and hid, and its marks' registrations, so a cue
 * the reader had just followed showed again (the e2e "Below the Fold: its bar pressed before the cue enters keeps the cue from showing").
 * Drawn without the thread: `Loaded` shows nothing while the player's rows are read again, which would remount the provider and prove nothing.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { TipsProvider } from '../tips/Tips.tsx';
import { CueProvider, useCue, useFollowed } from './Cue.tsx';
import { CUE_DELAY_MS, type CueMemory } from './cues.ts';
import { stubViewport, type Viewport } from './cue-view-fake.ts';
import type { CardUi } from './types.ts';

const art = { color: 'red', ink: 'white', canvas: '', mark: '/mark.svg', credit: 'Test' };
const cardUi = (key: string, words: string): CardUi => ({ key, lasts: () => 'Until it ends', effect: () => 'Does a thing.', summary: 'Does a thing.', art, cue: { words, gesture: 'tap' } });
const cards = [cardUi('k1', 'Do the first thing!'), cardUi('k2', 'Do the second thing!')];

/** A post's date row with one mark of `card`, as `useCue` finds it, that says its cue's words while it shows and has a button for the effect's `followed()`. */
function Post({ card, words }: { readonly card: string; readonly words: string }) {
  const el = useRef<HTMLButtonElement>(null);
  const cue = useCue(card, { words, gesture: 'tap' }, el);
  const followed = useFollowed(card);
  return (
    <article>
      <header className="kb-act-meta">
        <span className="kb-marks-anchor">
          <button ref={el} type="button" aria-describedby={cue.id ?? undefined}>{`mark ${card}`}</button>
          {cue.id !== null && <span id={cue.id}>{words}</span>}
          <button type="button" onClick={followed}>{`follow ${card}`}</button>
          <button type="button" onClick={cue.close}>{`close ${card}`}</button>
        </span>
      </header>
      <div data-kb-content-area="" />
    </article>
  );
}

const memory: CueMemory = { kind: 'account', closed: [], followed: [] };
const instance = { ...testInstance };
let view: Viewport;
beforeEach(() => { localStorage.clear(); view = stubViewport(); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('the page\'s cue when the session settles on another account under it', () => {
  test.each(['follow', 'close'] as const)('what the page %s-ed stays gone, and a mark of another card still shows after the delay', async (how) => {
    const fake = buildWorld(undefined, instance);
    const me = fake.seed.account('me');
    const next = fake.seed.account('next');
    fake.signInAs(me);
    renderIn(fake, (
      <TipsProvider>
        <CueProvider memory={memory}>
          <Post card="k1" words="Do the first thing!" />
          <Post card="k2" words="Do the second thing!" />
        </CueProvider>
      </TipsProvider>
    ), { instance, cards });
    /* The session settles as the page loads; the page's marks are read once it has. */
    await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
    await waitFor(() => expect(view.watched()).toHaveLength(2));
    view.show();
    const first = await screen.findByText(/^Do the (first|second) thing!$/u, {}, { timeout: CUE_DELAY_MS * 3 });
    const card = first.textContent === 'Do the first thing!' ? 'k1' : 'k2';
    const other = card === 'k1' ? 'Do the second thing!' : 'Do the first thing!';
    await userEvent.click(screen.getByRole('button', { name: `${how} ${card}` }));
    expect(screen.queryByText(first.textContent!)).toBeNull();
    /* The session settles on another account: the tips store is made anew; the page's cue is not. */
    await act(async () => { fake.signInAs(next); await new Promise((r) => setTimeout(r, 25)); });
    expect(await screen.findByText(other, {}, { timeout: CUE_DELAY_MS * 3 })).toBeInTheDocument();
    expect(screen.queryByText(first.textContent!), 'the cue it followed or closed stays gone').toBeNull();
  });
});
