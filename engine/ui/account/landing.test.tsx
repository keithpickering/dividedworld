/** How long a screen that signed someone in keeps its button busy (engine/ui/account/landing.ts): its four ends. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Session } from '../data/api.ts';
import { LOAD_LIMIT_MS } from '../ahead.ts';
import { useRef } from 'react';
import { useLanding } from './landing.ts';

const player = vi.hoisted(() => ({ value: null as { arriving: boolean; heard: Session | null } | null }));
vi.mock('../player.tsx', () => ({ usePlayerIfAny: () => player.value }));

const session = { signedIn: true, account: 'a', bar: null, conductAccepted: true } as Session;
afterEach(() => vi.useRealTimers());

function Screen() {
  const landing = useLanding();
  const landed = useRef<() => void>(() => {});
  return <>
    <button onClick={() => { landed.current = landing.press(); }}>press</button>
    <button onClick={() => landed.current()}>answered</button>
    <span data-testid="busy">{String(landing.busy)}</span>
  </>;
}
const busy = () => screen.getByTestId('busy').textContent;
function start(heard: Session | null = null) {
  player.value = { arriving: false, heard };
  const r = render(<Screen />);
  const tell = (over: Partial<NonNullable<typeof player.value>>) => { player.value = { ...player.value!, ...over }; r.rerender(<Screen />); };
  fireEvent.click(screen.getByText('press'));
  return { tell };
}
const answer = () => fireEvent.click(screen.getByText('answered'));

describe('useLanding', () => {
  test('is busy from the answer, not from the press', () => {
    start();
    expect(busy()).toBe('false');
    answer();
    expect(busy()).toBe('true');
  });
  test('ends when the arrival out is dropped', () => {
    const s = start();
    s.tell({ arriving: true, heard: session });
    answer();
    expect(busy()).toBe('true');
    s.tell({ arriving: false, heard: { ...session, signedIn: false } });
    expect(busy()).toBe('false');
  });
  test('ends where a session was heard since the press and started no arrival, even one before the answer', () => {
    const s = start();
    s.tell({ heard: session });
    answer();
    expect(busy()).toBe('false');
  });
  test('goes on where the first word heard, after the press, is that no one is signed in; a later session that starts no arrival ends it', () => {
    const s = start();
    s.tell({ heard: { ...session, signedIn: false, account: null } });
    answer();
    expect(busy()).toBe('true');
    s.tell({ heard: session });
    expect(busy()).toBe('false');
  });
  test('ends where a session signed in at the press is heard to have ended', () => {
    const s = start(session);
    answer();
    s.tell({ heard: { ...session, signedIn: false, account: null } });
    expect(busy()).toBe('false');
  });
  test('ends LOAD_LIMIT_MS after the answer where no session is heard, and not while one is arriving', () => {
    vi.useFakeTimers();
    const s = start();
    answer();
    act(() => { vi.advanceTimersByTime(LOAD_LIMIT_MS - 1); });
    expect(busy()).toBe('true');
    act(() => { vi.advanceTimersByTime(1); });
    expect(busy()).toBe('false');
    fireEvent.click(screen.getByText('press'));
    s.tell({ arriving: true, heard: session });
    answer();
    act(() => { vi.advanceTimersByTime(LOAD_LIMIT_MS * 2); });
    expect(busy()).toBe('true');
  });
});

describe('useLanding with no player', () => {
  test('sees no arrival, so it ends at the limit', () => {
    vi.useFakeTimers();
    player.value = null;
    render(<Screen />);
    fireEvent.click(screen.getByText('press'));
    answer();
    act(() => { vi.advanceTimersByTime(LOAD_LIMIT_MS); });
    expect(busy()).toBe('false');
  });
});
