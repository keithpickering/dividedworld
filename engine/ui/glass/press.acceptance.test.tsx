/**
 * Acceptance: the button's timing, `held`, `WaitSwap`, `waitAttrs` and `usePress`
 * (docs/plans/2026-12-30-glass-loading-plan.md, Task 5). Held on a fake clock where a wait has a time.
 */
import { act, cleanup, fireEvent, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLayoutEffect, useState, type FormEvent, type ReactElement } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Routes, type Route } from '../routes.tsx';
import { renderInWorld } from '../test-world.tsx';
import { GlassWaits } from '../wait.ts';
import { GlassButton } from './Button.tsx';
import { usePress, waitAttrs, WaitSwap } from './press.tsx';

afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

const clock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const button = () => screen.getByRole('button', { name: 'Send' });

describe('a busy GlassButton', () => {
  test('is aria-busy at once and waiting from 150 ms until busy ends, gone in that render', async () => {
    const commits: (string | null)[] = [];
    let set: (busy: boolean) => void = () => undefined;
    function Probe({ busy }: { readonly busy: boolean }) {
      useLayoutEffect(() => { commits.push(document.querySelector('button')!.getAttribute('data-kb-waiting')); });
      return <GlassButton busy={busy}>Send</GlassButton>;
    }
    function Host() {
      const [busy, setBusy] = useState(false);
      set = setBusy;
      return <Probe busy={busy} />;
    }
    renderInWorld(<Host />);
    clock();
    await act(async () => { set(true); });
    expect(button()).toHaveAttribute('aria-busy', 'true');
    expect(button()).not.toHaveAttribute('data-kb-waiting');
    await tick(149);
    expect(button()).not.toHaveAttribute('data-kb-waiting');
    await tick(1);
    expect(button()).toHaveAttribute('data-kb-waiting', '');
    await tick(5000);
    expect(button()).toHaveAttribute('data-kb-waiting', '');
    const from = commits.length;
    await act(async () => { set(false); });
    expect(commits[from]).toBeNull();
    expect(button()).not.toHaveAttribute('data-kb-waiting');
    expect(button()).not.toHaveAttribute('aria-busy');
  });

  test('calls no onClick at any time while busy [holds]', async () => {
    const onClick = vi.fn();
    renderInWorld(<GlassButton busy onClick={onClick}>Send</GlassButton>);
    clock();
    fireEvent.click(button());
    await tick(100);
    fireEvent.click(button());
    await tick(1000);
    fireEvent.click(button());
    expect(onClick).not.toHaveBeenCalled();
  });

  test('is never disabled, and focus on it stays on it [holds]', async () => {
    function Host() {
      const [busy, setBusy] = useState(false);
      return <GlassButton busy={busy} onClick={() => setBusy(true)}>Send</GlassButton>;
    }
    renderInWorld(<Host />);
    clock();
    act(() => button().focus());
    await act(async () => { fireEvent.click(button()); });
    for (const ms of [0, 150, 1000]) {
      await tick(ms);
      expect(button()).toBeEnabled();
      expect(button()).toHaveFocus();
    }
  });
});

test('a GlassButton with to says own once shown, with no wait line, where a busy one with no load says it waits', async () => {
  let land: (doc: unknown) => void = () => undefined;
  const routes: Route[] = [
    { path: '/', render: () => <p>here</p> },
    { path: '/t', load: () => new Promise<unknown>((resolve) => { land = resolve; }), key: () => 't', render: () => <p>there</p> },
  ];
  clock();
  renderInWorld(<><GlassWaits value={true}><GlassButton to="/t">Go</GlassButton><GlassButton busy>Send</GlassButton></GlassWaits><Routes routes={routes} /></>, { path: '/' });
  const go = screen.getByRole('link', { name: 'Go' });
  await act(async () => { fireEvent.click(go); });
  expect(go).toHaveAttribute('aria-busy', 'true');
  expect(go).not.toHaveAttribute('data-kb-waiting');
  await tick(150);
  expect(go).toHaveAttribute('data-kb-waiting', 'own');
  expect(go).toHaveAttribute('aria-busy', 'true');
  expect(go.querySelector('.kb-wait-line')).toBeNull();
  expect(button()).toHaveAttribute('data-kb-waiting', '');
  await act(async () => { land('doc'); });
  expect(go).not.toHaveAttribute('aria-busy');
  expect(go).not.toHaveAttribute('data-kb-waiting');
});

describe('a held GlassButton', () => {
  test('is aria-disabled and says it is held, takes focus, calls no onClick and submits no form', async () => {
    const onClick = vi.fn();
    const onSubmit = vi.fn((e: FormEvent) => e.preventDefault());
    const at = (held: boolean): ReactElement => <form onSubmit={onSubmit}><GlassButton type="submit" held={held} onClick={onClick}>Send</GlassButton></form>;
    let set: (held: boolean) => void = () => undefined;
    function Host() {
      const [held, setHeld] = useState(true);
      set = setHeld;
      return at(held);
    }
    renderInWorld(<Host />);
    expect(button()).toHaveAttribute('aria-disabled', 'true');
    expect(button()).toHaveAttribute('data-kb-wait-held', '');
    expect(button()).toBeEnabled();
    act(() => button().focus());
    expect(button()).toHaveFocus();
    await userEvent.click(button());
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(onClick).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
    act(() => set(false));
    expect(button()).not.toHaveAttribute('aria-disabled');
    await userEvent.click(button());
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  test('that is busy too is busy: aria-busy and no aria-disabled', () => {
    renderInWorld(<><GlassButton held>Other</GlassButton><GlassButton busy held>Send</GlassButton></>);
    expect(screen.getByRole('button', { name: 'Other' })).toHaveAttribute('aria-disabled', 'true');
    expect(button()).toHaveAttribute('aria-busy', 'true');
    expect(button()).not.toHaveAttribute('aria-disabled');
  });
});

describe('WaitSwap', () => {
  test('on, keeps its children beside one meter and is waiting from 150 ms, and off it is not', async () => {
    let set: (on: boolean) => void = () => undefined;
    function Host() {
      const [on, setOn] = useState(false);
      set = setOn;
      return <WaitSwap on={on}><span>the words</span></WaitSwap>;
    }
    renderInWorld(<Host />);
    clock();
    const waiting = () => document.querySelector('[data-kb-waiting]');
    expect(screen.getByText('the words')).toBeInTheDocument();
    expect(waiting()).toBeNull();
    await act(async () => { set(true); });
    await tick(149);
    expect(waiting()).toBeNull();
    await tick(1);
    expect(waiting()).toHaveAttribute('data-kb-waiting', '');
    expect(waiting()).toContainElement(screen.getByText('the words'));
    expect(waiting()!.querySelectorAll('.kb-spinner')).toHaveLength(1);
    expect(screen.getByText('the words').querySelector('.kb-spinner')).toBeNull();
    await act(async () => { set(false); });
    expect(waiting()).toBeNull();
    expect(screen.getByText('the words')).toBeInTheDocument();
  });
});

test('waitAttrs says busy, else held, else nothing', () => {
  expect(waitAttrs(true)).toStrictEqual({ 'aria-busy': true });
  expect(waitAttrs(true, true)).toStrictEqual({ 'aria-busy': true });
  expect(waitAttrs(false, true)).toStrictEqual({ 'aria-disabled': true, 'data-kb-wait-held': '' });
  expect(waitAttrs(false)).toStrictEqual({});
});

describe('usePress', () => {
  type Key = 'a' | 'b';
  const hook = () => renderHook(() => usePress<Key>());
  const deferred = () => {
    let resolve: (v: unknown) => void = () => undefined;
    let reject: (e: unknown) => void = () => undefined;
    const promise = new Promise<unknown>((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
  };
  const rest = (press: ReturnType<typeof hook>['result']['current']) => {
    expect(press.out).toBeNull();
    expect(press.of('a')).toEqual({ busy: false, held: false });
    expect(press.of('b')).toEqual({ busy: false, held: false });
  };

  test('holds the group while one key\'s work is out, refuses another, and rests when it resolves', async () => {
    const { result } = hook();
    rest(result.current);
    const work = deferred();
    const other = vi.fn(() => Promise.resolve());
    let first!: Promise<boolean>;
    act(() => { first = result.current.run('a', () => work.promise); });
    expect(result.current.out).toBe('a');
    expect(result.current.of('a')).toEqual({ busy: true, held: false });
    expect(result.current.of('b')).toEqual({ busy: false, held: true });
    await act(async () => {
      expect(await result.current.run('b', other)).toBe(false);
      expect(await result.current.run('a', other)).toBe(false);
    });
    expect(other).not.toHaveBeenCalled();
    expect(result.current.out).toBe('a');
    await act(async () => { work.resolve('done'); expect(await first).toBe(true); });
    rest(result.current);
  });

  test('refuses a second run made in the same tick as the first', async () => {
    const { result } = hook();
    const work = deferred();
    const other = vi.fn(() => Promise.resolve());
    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    act(() => {
      const press = result.current;
      first = press.run('a', () => work.promise);
      second = press.run('a', other);
    });
    await act(async () => { expect(await second).toBe(false); });
    expect(other).not.toHaveBeenCalled();
    await act(async () => { work.resolve('done'); expect(await first).toBe(true); });
  });

  test('rests and passes the same error on when the work rejects', async () => {
    const { result } = hook();
    const work = deferred();
    const error = new Error('refused');
    let first!: Promise<boolean>;
    act(() => { first = result.current.run('a', () => work.promise); });
    const failed = expect(first).rejects.toBe(error);
    await act(async () => { work.reject(error); await failed; });
    rest(result.current);
  });

  test('rests and passes the same error on when the work throws before it gives a promise', async () => {
    const { result } = hook();
    const error = new Error('at once');
    await act(async () => {
      await expect(result.current.run('a', () => { throw error; })).rejects.toBe(error);
    });
    rest(result.current);
  });

  test('unmounted while out, says nothing and throws nothing', async () => {
    const said = vi.spyOn(console, 'error');
    const warned = vi.spyOn(console, 'warn');
    const { result, unmount } = hook();
    const work = deferred();
    let first!: Promise<boolean>;
    act(() => { first = result.current.run('a', () => work.promise); });
    unmount();
    await act(async () => { work.resolve('done'); await first; });
    expect(said).not.toHaveBeenCalled();
    expect(warned).not.toHaveBeenCalled();
  });
});
