/** The plate's state past the plan's acceptance (corner.acceptance.test.tsx): the timers it holds, and what the page's CSS reads of it. */
import { act, render, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { CornerMeter, useCorner } from './CornerMeter.tsx';

beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', 'full'); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { vi.useRealTimers(); document.documentElement.removeAttribute('data-kb-motion'); });

const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

test('it holds no timer at rest, nor once it is up for as long as the move lasts, and one for its slide out', () => {
  /* The plate reads the instance's motion and nothing else. */
  const kayfa = { ui: { glass: {} } } as unknown as Kayfa;
  const hook = renderHook(({ moving }) => useCorner(moving), { initialProps: { moving: false }, wrapper: ({ children }: { readonly children: ReactNode }) => <KayfaProvider value={kayfa}>{children}</KayfaProvider> });
  expect(vi.getTimerCount()).toBe(0);
  hook.rerender({ moving: true });
  pass(150);
  pass(400);
  expect(hook.result.current).toEqual({ on: true, drawn: true });
  expect(vi.getTimerCount()).toBe(0);
  hook.rerender({ moving: false });
  expect(hook.result.current).toEqual({ on: false, drawn: true });
  expect(vi.getTimerCount()).toBe(1);
  pass(180);
  expect(hook.result.current).toEqual({ on: false, drawn: false });
  expect(vi.getTimerCount()).toBe(0);
});

test('its marks are empty attributes, each there only where it is so', () => {
  const marks = (el: ReactNode) => {
    const { container, unmount } = render(el);
    const at = container.firstElementChild!;
    const read = ['data-kb-on', 'data-kb-fixed', 'data-kb-kept'].map((name) => at.getAttribute(name));
    unmount();
    return read;
  };
  expect(marks(<CornerMeter corner={{ on: true, drawn: true }} />)).toEqual(['', null, null]);
  expect(marks(<CornerMeter corner={{ on: false, drawn: true }} fixed kept />)).toEqual([null, '', '']);
});
