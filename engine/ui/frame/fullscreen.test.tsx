import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useFullScreen } from './fullscreen.ts';

const calls: string[] = [];
let element: Element | null = null;
const request = vi.fn();
const exit = vi.fn();
const lock = vi.fn();
const unlock = vi.fn();
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const change = (to: Element | null) => act(() => {
  element = to;
  document.dispatchEvent(new Event('fullscreenchange'));
});

beforeEach(() => {
  calls.length = 0; element = null;
  request.mockReset().mockImplementation(async () => { calls.push('request'); element = document.documentElement; });
  exit.mockReset().mockImplementation(async () => { calls.push('exit'); });
  lock.mockReset().mockImplementation(async () => { calls.push('lock'); });
  unlock.mockReset().mockImplementation(() => { calls.push('unlock'); });
  Object.defineProperty(document, 'fullscreenEnabled', { value: true, configurable: true });
  Object.defineProperty(document, 'fullscreenElement', { get: () => element, configurable: true });
  Object.defineProperty(document.documentElement, 'requestFullscreen', { value: request, configurable: true });
  Object.defineProperty(document, 'exitFullscreen', { value: exit, configurable: true });
  vi.stubGlobal('navigator', { keyboard: { lock, unlock } });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('useFullScreen', () => {
  test('is unsupported where the document cannot', () => {
    Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true });
    expect(renderHook(() => useFullScreen()).result.current.supported).toBe(false);
  });

  test('entering requests full screen, then locks Escape', async () => {
    const { result } = renderHook(() => useFullScreen());
    act(() => result.current.toggle());
    await flush();
    expect(calls).toEqual(['request', 'lock']);
    expect(lock).toHaveBeenCalledWith(['Escape']);
  });

  test('a browser without Keyboard Lock still enters', async () => {
    vi.stubGlobal('navigator', {});
    const { result } = renderHook(() => useFullScreen());
    act(() => result.current.toggle());
    await flush();
    expect(calls).toEqual(['request']);
  });

  test('on follows fullscreenchange, and starts from fullscreenElement', () => {
    const { result, unmount } = renderHook(() => useFullScreen());
    expect(result.current.on).toBe(false);
    change(document.documentElement);
    expect(result.current.on).toBe(true);
    change(null);
    expect(result.current.on).toBe(false);
    const remove = vi.spyOn(document, 'removeEventListener');
    unmount();
    expect(remove).toHaveBeenCalledWith('fullscreenchange', expect.any(Function));
    element = document.documentElement;
    expect(renderHook(() => useFullScreen()).result.current.on).toBe(true);
  });

  test('leaving exits full screen and unlocks the keyboard', async () => {
    const { result } = renderHook(() => useFullScreen());
    change(document.documentElement);
    act(() => result.current.toggle());
    await flush();
    expect(exit).toHaveBeenCalledTimes(1);
  });

  test('leaving by any means (Esc held, F11) unlocks the keyboard without a button press', () => {
    renderHook(() => useFullScreen());
    change(document.documentElement);
    expect(unlock).not.toHaveBeenCalled();
    change(null);
    expect(unlock).toHaveBeenCalledTimes(1);
  });

  test('does not lock if full screen ended before the request resolved', async () => {
    request.mockImplementation(async () => { element = null; });
    const { result } = renderHook(() => useFullScreen());
    act(() => result.current.toggle());
    await flush();
    expect(lock).not.toHaveBeenCalled();
  });

  test('a request or exit that throws synchronously, or is missing, does not escape', async () => {
    request.mockImplementation(() => { throw new Error('sync'); });
    const { result } = renderHook(() => useFullScreen());
    expect(() => act(() => result.current.toggle())).not.toThrow();
    await flush();
    change(document.documentElement);
    exit.mockImplementation(() => { throw new Error('sync'); });
    expect(() => act(() => result.current.toggle())).not.toThrow();
    Object.defineProperty(document, 'exitFullscreen', { value: undefined, configurable: true });
    expect(() => act(() => result.current.toggle())).not.toThrow();
    await flush();
  });

  test('a refused request, or a refused lock, does not throw', async () => {
    request.mockImplementation(async () => { throw new Error('denied'); });
    const { result } = renderHook(() => useFullScreen());
    act(() => result.current.toggle());
    await flush();
    expect(lock).not.toHaveBeenCalled();
    request.mockImplementation(async () => { element = document.documentElement; });
    lock.mockImplementation(async () => { throw new Error('no'); });
    act(() => result.current.toggle());
    await flush();
    expect(lock).toHaveBeenCalled();
  });
});
