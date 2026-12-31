/** The move itself, on a screen that stays mounted once it has moved, as one held for its exit does (glass/Held.tsx). */
import { act } from '@testing-library/react';
import { useState } from 'react';
import { expect, test } from 'vitest';
import { BootProvider } from '../boot.tsx';
import type { Boot } from '../data/api.ts';
import { useNavigate } from '../router.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';
import { useMoveOn } from './move-on.ts';

let set: { boot: (b: Boot) => void; next: (n: string) => void; go: (to: string) => void };

function Door() {
  const [boot, setBoot] = useState<Boot | null>(null);
  const [next, setNext] = useState('/one');
  set = { boot: setBoot, next: setNext, go: useNavigate() };
  return <BootProvider boot={boot}><Move next={next} /></BootProvider>;
}
function Move({ next }: { readonly next: string }) { useMoveOn('a', next); return null; }

const at = () => window.location.pathname;
const open = async () => { const fake = buildWorld(); fake.signInAs(fake.seed.account('ada')); renderIn(fake, <Door />); await act(async () => {}); return fake; };

test('a boot that lands once the move has, does not make it again over where the player has gone', async () => {
  const fake = await open();
  expect(at()).toBe('/one');
  act(() => set.go('/two'));
  const boot = await fake.boot();
  act(() => set.boot(boot));
  expect(at()).toBe('/two');
});

test('a page asked for that is another moves again', async () => {
  await open();
  act(() => set.next('/three'));
  expect(at()).toBe('/three');
});
