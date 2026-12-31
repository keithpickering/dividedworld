/**
 * The code of every card is asked for as its post is drawn (`lazy`), so nothing else notices an entry that asks for the wrong thing until a post wears the card. Each entry is imported here by name, and every load it
 * hands `lazy` is run.
 */
import type { ComponentType } from 'react';
import { expect, test, vi } from 'vitest';
import { loadTwice } from '../../../engine/ui/cards/effect-code.ts';
import './cards/adflock/ui.ts';
import './cards/autocorrect/ui.ts';
import './cards/below-the-fold/ui.ts';
import './cards/blind-study/ui.ts';
import './cards/console-slog/ui.ts';
import './cards/cut-to-pieces/ui.ts';
import './cards/feelin-fab/ui.ts';
import './cards/glitter-bomb/ui.ts';
import './cards/graffiti/ui.ts';
import './cards/heads-will-roll/ui.ts';
import './cards/hot-box/ui.ts';
import './cards/its-curtains/ui.ts';
import './cards/jimmy-wails/ui.ts';
import './cards/kick-me/ui.ts';
import './cards/laugh-track/ui.ts';
import './cards/present-for-you/ui.ts';
import './cards/steel-chair/ui.ts';
import './cards/stick-around/ui.ts';
import './cards/this/ui.ts';
import './cards/time-machine/ui.ts';
import './cards/tune-it-out/ui.ts';
import './cards/whodunnit/ui.ts';
import './cards/whoops/ui.ts';
import './cards/you-were-saying/ui.ts';
import './adflock/toys/index.ts';

type Load = () => Promise<{ readonly default: ComponentType }>;
const loads = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock('react', async (real) => { const react = await real<typeof import('react')>(); return { ...react, lazy: (load: Load) => { loads.push(load); return react.lazy(load); } }; });
vi.mock('../../../engine/ui/cards/effect-code.ts', () => ({ loadTwice: vi.fn((load: () => unknown) => load()) }));

test('each load brings a component, and is asked for once more should it fail', async () => {
  expect(loads.length).toBeGreaterThan(24);
  const wrong: string[] = [];
  for (const load of loads) {
    vi.mocked(loadTwice).mockClear();
    const code = await (load as Load)();
    if (typeof code?.default !== 'function' || vi.mocked(loadTwice).mock.calls.length !== 1) wrong.push(String(load));
  }
  expect(wrong).toEqual([]);
});
