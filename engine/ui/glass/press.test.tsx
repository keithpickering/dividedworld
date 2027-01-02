/**
 * The button's wait past the plan's acceptance (press.acceptance.test.tsx): the flag dark, a link button off the glass and on a screen
 * that leaves, what a held press sounds and submits, a held button that is dead of its own accord, and the group's rest.
 */
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type FormEvent, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { RouterHold } from '../router.tsx';
import { Routes, type Route } from '../routes.tsx';
import { renderInWorld } from '../test-world.tsx';
import { GlassWaits } from '../wait.ts';
import { GlassButton } from './Button.tsx';
import { CUE_WORLD, heard } from './cue-recorder.ts';
import { LitSwap, usePress, WaitSwap, waitOf, type OldWait } from './press.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));
vi.mock('../audio/mixer.ts', async (orig) => (await import('./cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

beforeEach(() => { where.value = 'dev'; heard(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const clock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const press = (el: HTMLElement) => act(async () => { fireEvent.click(el); });
const go = () => screen.getByRole('link', { name: 'Go' });
const button = (name: string) => screen.getByRole('button', { name });

/** The children beside a route whose load is out until `land`. */
function mount(children: ReactNode) {
  let land: (doc: unknown) => void = () => undefined;
  const routes: Route[] = [
    { path: '/', render: () => <p>here</p> },
    { path: '/t', load: () => new Promise<unknown>((resolve) => { land = resolve; }), key: () => 't', render: () => <p>there</p> },
  ];
  clock();
  renderInWorld(<>{children}<Routes routes={routes} /></>, { path: '/' });
  return { land: () => act(async () => { land('doc'); }) };
}

describe('while the flag is dark the swap is drawn with the press, as it always was', () => {
  beforeEach(() => { where.value = 'deployed'; });

  test('a busy button and a swap wait at once', () => {
    render(<WaitSwap on><b>words</b></WaitSwap>);
    expect(screen.getByText('words').parentElement).toHaveAttribute('data-kb-waiting', '');
    renderInWorld(<GlassButton busy>Send</GlassButton>);
    expect(button('Send')).toHaveAttribute('data-kb-waiting', '');
  });

  test('a link button waits at once and rests when its load lands', async () => {
    const at = mount(<GlassWaits value={true}><GlassButton to="/t">Go</GlassButton></GlassWaits>);
    expect(go()).not.toHaveAttribute('data-kb-waiting');
    await press(go());
    expect(go()).toHaveAttribute('data-kb-waiting', 'own');
    await at.land();
    expect(go()).not.toHaveAttribute('data-kb-waiting');
  });
});

describe('a link button', () => {
  test('off the glass, where the router marks no link, says its own wait from 150 ms', async () => {
    const at = mount(<GlassButton to="/t">Go</GlassButton>);
    await press(go());
    await tick(149);
    expect(go()).toHaveAttribute('aria-busy', 'true');
    expect(go()).not.toHaveAttribute('data-kb-waiting');
    await tick(1);
    expect(go()).toHaveAttribute('data-kb-waiting', 'own');
    await at.land();
    expect(go()).not.toHaveAttribute('data-kb-waiting');
  });

  test('told it is busy with no load out says own from 150 ms, on the glass too', async () => {
    mount(<GlassWaits value={true}><GlassButton to="/t" busy>Go</GlassButton></GlassWaits>);
    await tick(149);
    expect(go()).not.toHaveAttribute('data-kb-waiting');
    await tick(1);
    expect(go()).toHaveAttribute('data-kb-waiting', 'own');
  });

  test('on a screen held as it leaves loses the mark with its load', async () => {
    function Leaving() {
      const [hold, setHold] = useState(false);
      return <><RouterHold held={hold}><GlassWaits value={true}><GlassButton to="/t">Go</GlassButton></GlassWaits></RouterHold><button type="button" onClick={() => setHold(true)}>hold</button></>;
    }
    const at = mount(<Leaving />);
    await press(go());
    await tick(150);
    expect(go()).toHaveAttribute('data-kb-waiting', 'own');
    await press(button('hold'));
    await at.land();
    await tick(500);
    expect(go()).not.toHaveAttribute('data-kb-waiting');
  });
});

describe('a held button', () => {
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });

  test('sounds nothing, not even the dead press', async () => {
    renderInWorld(<><GlassButton held>Send</GlassButton><GlassButton>Free</GlassButton></>, { path: '/', ...CUE_WORLD });
    await userEvent.click(button('Send'));
    await settle();
    expect(heard()).toEqual([]);
    await userEvent.click(button('Free'));
    await settle();
    expect(heard()).toEqual(['btn.secondary']);
  });

  test('submits no form on Enter in a field', async () => {
    const onSubmit = vi.fn((e: FormEvent) => e.preventDefault());
    renderInWorld(<form onSubmit={onSubmit}><input aria-label="Name" /><GlassButton type="submit" held>Save</GlassButton></form>);
    await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'x{Enter}');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  test('dead of its own accord stays drawn dead, and a press on it still does nothing', async () => {
    const onClick = vi.fn();
    renderInWorld(<><GlassButton held aria-disabled="true" onClick={onClick}>Send</GlassButton><GlassButton held aria-disabled={true} onClick={onClick}>Other</GlassButton></>);
    for (const name of ['Send', 'Other']) {
      expect(button(name)).toHaveAttribute('aria-disabled', 'true');
      expect(button(name)).not.toHaveAttribute('data-kb-wait-held');
      await userEvent.click(button(name));
    }
    expect(onClick).not.toHaveBeenCalled();
  });

  test('at rest says neither', () => {
    renderInWorld(<GlassButton held={false}>Send</GlassButton>);
    expect(button('Send')).not.toHaveAttribute('aria-disabled');
    expect(button('Send')).not.toHaveAttribute('data-kb-wait-held');
  });
});

test('a swap keeps the class it is given beside its own', () => {
  render(<><WaitSwap on={false} className="mine"><b>one</b></WaitSwap><WaitSwap on={false}><b>two</b></WaitSwap></>);
  expect(screen.getByText('one').parentElement).toHaveAttribute('class', 'kb-wait-swap mine');
  expect(screen.getByText('two').parentElement).toHaveAttribute('class', 'kb-wait-swap');
});

test('a group that has rested runs again, by the same run', async () => {
  const { result } = renderHook(() => usePress<'a' | 'b'>());
  const { run } = result.current;
  const work = vi.fn(() => Promise.resolve());
  await act(async () => { expect(await run('a', work)).toBe(true); });
  await act(async () => { await expect(run('b', () => Promise.reject(new Error('no')))).rejects.toThrow('no'); });
  await act(async () => { expect(await run('b', work)).toBe(true); });
  expect(work).toHaveBeenCalledTimes(2);
  expect(result.current.run).toBe(run);
});

describe('what waitOf spreads', () => {
  const rows: readonly (readonly [OldWait, 'a' | 'b' | null, boolean, readonly [boolean, boolean, boolean]])[] = [
    /* old, out, off, dark [busy, held, disabled] */
    ['disabled', null, false, [false, false, false]], ['disabled', null, true, [false, false, true]],
    ['disabled', 'a', false, [false, false, true]], ['disabled', 'b', false, [false, false, true]],
    ['others', null, false, [false, false, false]], ['others', 'a', false, [true, false, false]],
    ['others', 'b', false, [false, false, true]], ['others', 'a', true, [true, false, true]], ['others', null, true, [false, false, true]],
    ['busy', null, false, [false, false, false]], ['busy', 'a', false, [true, false, false]],
    ['busy', 'b', false, [true, false, false]], ['busy', null, true, [false, false, true]],
  ];

  test.each(rows)('dark, %s with %s out, off %s', (old, out, off, [busy, held, disabled]) => {
    where.value = 'deployed';
    expect(waitOf<'a' | 'b'>(out, 'a', old, off)).toEqual({ busy, held, disabled });
  });

  test.each(rows)('lit, %s with %s out, off %s: the one pressed busy, the others held, disabled only by off', (old, out, off) => {
    expect(waitOf<'a' | 'b'>(out, 'a', old, off)).toEqual({ busy: out === 'a', held: out === 'b', disabled: off });
  });

  test('off is no by default', () => {
    expect(waitOf(null, 'a', 'disabled')).toEqual({ busy: false, held: false, disabled: false });
  });
});

describe('a LitSwap', () => {
  const draw = (on: boolean) => render(<button type="button"><LitSwap on={on} className="x"><b>Go</b></LitSwap></button>).container.firstElementChild!;

  test('dark, its children stand alone, waiting or not', () => {
    where.value = 'deployed';
    for (const on of [false, true]) { expect(draw(on).outerHTML).toBe('<button type="button"><b>Go</b></button>'); cleanup(); }
  });

  test('lit, it is a WaitSwap with its class', async () => {
    clock();
    const swap = draw(true).firstElementChild!;
    expect(swap).toHaveClass('kb-wait-swap', 'x');
    expect(swap.querySelector(':scope > .kb-spinner')).not.toBeNull();
    expect(swap).not.toHaveAttribute('data-kb-waiting');
    await tick(150);
    expect(swap).toHaveAttribute('data-kb-waiting');
  });
});
