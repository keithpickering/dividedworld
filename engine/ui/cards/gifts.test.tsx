/** What a drive's screen is told of a gift with no answer (engine/ui/cards/gifts.tsx), where the drive is drawn later than its post. */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { presses } from '../data/unanswered.ts';
import { didNotGo } from '../once-words.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import type { PlayedDrive } from './drives.ts';
import { useGifts } from './gifts.tsx';

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const drives: readonly PlayedDrive[] = [{ id: 'd1', card: 'drive', plays: [], closes: Infinity, open: true }];
let draw!: () => void;
function Post() {
  const { lines, hearing } = useGifts(drives, false);
  const [drawn, setDrawn] = useState(false);
  draw = () => setDrawn(true);
  return <>{hearing}{drawn && lines && <Screen draws={lines.draws} news={lines.news('d1')} />}</>;
}
function Screen({ draws, news }: { readonly draws: (drive: string) => () => void; readonly news: string | null }) {
  useEffect(() => draws('d1'), [draws]);
  return <output>{news ?? ''}</output>;
}

test('a gift is asked after once its drive is drawn, so what came of it is always said', async () => {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  fake.seed.character(me, 'Pipewrench', 'heel');
  fake.signInAs(me);
  /* A gift this device kept with no answer. */
  await presses(fake).make(me, { kind: 'gift:d1', about: 'd1', said: 'x', note: null }, async () => { fake.seed.loseNextAnswer(true); return fake.donate('nobody', 'd1', 10); });
  expect(presses(fake).unanswered(me, 'gift:d1')).toHaveLength(1);
  const settle = vi.spyOn(fake, 'settle').mockResolvedValue({ ok: true, value: { did: 'nothing' } });
  renderIn(fake, <Post />);
  await act(async () => { await new Promise((r) => { setTimeout(r, 50); }); });
  expect(settle).not.toHaveBeenCalled();
  act(() => draw());
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(didNotGo('gift')));
});

test('a post redraws for a press of its own drive, and not for any other press on the page', async () => {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  fake.seed.character(me, 'Pipewrench', 'heel');
  fake.signInAs(me);
  let drawn = 0;
  function Counted() { drawn += 1; const { lines } = useGifts(drives, false); return <output>{lines?.waiting('d1') ? 'waiting' : 'nothing'}</output>; }
  renderIn(fake, <Counted />);
  await act(async () => { await new Promise((r) => { setTimeout(r, 50); }); });
  const lost = (kind: string) => act(async () => { await presses(fake).make(me, { kind, about: 'd1', said: 'x', note: null }, async () => { fake.seed.loseNextAnswer(true); return fake.donate('nobody', 'd1', 10); }); });
  const before = drawn;
  await lost('buy');
  expect(drawn).toBe(before);
  await lost('gift:d1');
  expect(screen.getByRole('status')).toHaveTextContent('waiting');
});
