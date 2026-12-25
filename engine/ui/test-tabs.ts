/**
 * Two tabs on one device, for a screen's test. A press is lost on the screen as one tab draws it, then the screen is drawn again as another tab whose page was
 * open all along: the press is written to the device only once that one is up, as when it was made there later. `{ ...fake }` is another page on the same backend.
 */
import { act, cleanup } from '@testing-library/react';
import type { Answer, Id } from './data/api.ts';
import type { Fake } from './data/fake.ts';
import { presses } from './data/unanswered.ts';

const ofPress = (key: string) => /^kb-draft:[^:]*:press:/u.test(key);
const settled = () => new Promise<void>((r) => { setTimeout(r, 30); });
/** A browser tells only the other tabs of a write; the tests' tabs share a window, so it is said here. */
const written = (key: string, newValue: string | null = null) => act(async () => { window.dispatchEvent(new StorageEvent('storage', { key, newValue })); await settled(); });

/** Ends the first tab's screen, where a press has just been lost, and answers the page of a second one with what the first does next. */
export function secondTab(first: Fake, me: Id) {
  cleanup();
  const store = presses(first);
  /* Still open, with its player on it: only its screen is gone. */
  store.on(me);
  const [key, raw] = Object.entries(localStorage).find(([k]) => ofPress(k)) as [string, string];
  const kept = store.unanswered(me, (JSON.parse(raw) as { kind: string }).kind)[0]!;
  localStorage.removeItem(key);
  return {
    page: { ...first } as Fake,
    /** The first tab makes the press, and gets no answer. Waits for the second's page to have loaded, since a page asks as it does. */
    loses: async () => { await act(settled); localStorage.setItem(key, raw); await written(key, raw); },
    /** The first tab learns what came of it and takes it off the device. */
    learns: async () => { await store.settle(me, kept); await written(key); },
    /** The first tab makes the same press again, and is answered: the second hears of it only once it is over, as a tab in the background may. */
    pressesAgain: async (send: () => Promise<Answer<unknown>>) => {
      const made = store.make(me, { kind: kept.kind, about: kept.about, said: kept.said, note: kept.note }, send);
      const [now, value] = Object.entries(localStorage).find(([k]) => ofPress(k)) as [string, string];
      const { answer } = await made;
      if (!answer.ok) throw new Error(answer.error);
      await written(now, value);
      await written(now);
    },
  };
}
