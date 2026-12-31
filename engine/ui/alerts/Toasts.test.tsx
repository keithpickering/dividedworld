import { act, fireEvent, render, renderHook as renderHookPlain, screen, waitFor, within, type RenderHookOptions } from '@testing-library/react';
import type { ReactNode } from 'react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { DEFAULT_PREFERENCES, type AccountListener, type Alert, type KayfaApi, type Preferences, type ReachListener, type Update } from '../data/api.ts';
import { seededChance, type Chance } from '../chance.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { RouterProvider } from '../router.tsx';
import { testGlass } from '../test-world.tsx';
import { CUE_WORLD, heard } from '../glass/cue-recorder.ts';
import { AlertIcon } from './AlertIcon.tsx';
import { ALERT_GLYPHS } from './icons.ts';
import { Toasts, type Notice } from './Toasts.tsx';
import { TOAST_DEFAULTS, toastsOn } from './toast-kinds.ts';
import { announceToastChoice } from './toast-choice.ts';
import { announceAlertsSeen, toastsNow, TOAST_FRESH_MS } from './toast-fresh.ts';
import { REACH_SPREAD_MS, useAlertFeed } from './useAlertFeed.ts';

vi.mock('../audio/mixer.ts', async (orig) => (await import('../glass/cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

/* The feed reads its spread from the context's chance: a fresh seeded one for each test; a test that picks the draw sets this. */
let chance: Chance = seededChance('toasts-test');
const fixed = (n: number): Chance => ({ random: () => n, seed: () => 0 });
beforeEach(() => { chance = seededChance('toasts-test'); });
const withChance = ({ children }: { children: ReactNode }) => <KayfaProvider value={{ chance } as unknown as Kayfa}>{children}</KayfaProvider>;
const renderHook = <R, P>(callback: (props: P) => R, options?: RenderHookOptions<P>) => renderHookPlain(callback, { wrapper: withChance, ...options });

const ACCOUNT = 'acc';
const NOW = '2026-11-02T10:00:00Z';

/** A backend that holds the listeners, so a test can send an alert or news as the server would. */
function backend(options: { unread?: () => number; updates?: readonly Update[]; rows?: () => readonly Alert[]; moved?: (id: string) => { count: number; at: string } | null; toasts?: Preferences['toasts'] } = {}) {
  const heard: { account: AccountListener | null; reach: ReachListener | null; accountOff: number; reachOff: number } = { account: null, reach: null, accountOff: 0, reachOff: 0 };
  const api = {
    now: () => Date.now(),
    alertsUnread: vi.fn(async () => options.unread?.() ?? 0),
    subscribeAccount: vi.fn((l: AccountListener) => { heard.account = l; return () => { heard.accountOff += 1; }; }),
    subscribeReach: vi.fn((l: ReachListener) => { heard.reach = l; return () => { heard.reachOff += 1; }; }),
    actsById: vi.fn(async () => []),
    characters: vi.fn(async () => []),
    thread: vi.fn(async () => null),
    updates: vi.fn(async () => options.updates ?? []),
    alerts: vi.fn(async () => options.rows?.() ?? []),
    settlementMoved: vi.fn(async (id: string) => options.moved?.(id) ?? null),
    preferences: vi.fn(async () => ({ ...DEFAULT_PREFERENCES, toasts: options.toasts ?? null })),
  } as unknown as KayfaApi;
  return { api, heard };
}

const quote = (id: string, over: Partial<{ kind: Alert['kind']; sub: string | null; act: string | null; at: string }> = {}) =>
  ({ id, kind: 'quote' as const, sub: null, act: null, character: null, at: NOW, ...over });

const focusBack = vi.fn();
function Harness({ api, hand = false, path = '/' }: { readonly api: KayfaApi; readonly hand?: boolean; readonly path?: string }) {
  const feed = useAlertFeed(api, ACCOUNT, path);
  return (
    <>
      <output data-testid="unread">{feed.unread === null ? 'none' : feed.unread}</output>
      <Toasts arrivals={feed.arrivals} hold={hand} returnFocus={focusBack} />
    </>
  );
}

function mount(b: ReturnType<typeof backend>, props: { hand?: boolean; path?: string; toastDefaults?: readonly Alert['kind'][]; toastMs?: number; cues?: boolean } = {}) {
  const kayfa = {
    api: b.api, instance: { cards: [] }, ui: { glass: testGlass, copy: {}, ...(props.cues ? { sounds: CUE_WORLD.sounds, glassSounds: CUE_WORLD.glassSounds } : {}) }, chance, settings: { postsPerPage: 20, walletCap: 600, ...(props.toastDefaults ? { toastDefaults: props.toastDefaults } : {}), ...(props.toastMs ? { toastMs: props.toastMs } : {}) },
  } as unknown as Kayfa;
  const tree = (hand: boolean, path: string) => (
    <RouterProvider><KayfaProvider value={kayfa}><Harness api={b.api} hand={hand} path={path} /></KayfaProvider></RouterProvider>
  );
  const view = render(tree(props.hand ?? false, props.path ?? '/'));
  return { ...view, again: (next: { hand?: boolean; path?: string }) => view.rerender(tree(next.hand ?? props.hand ?? false, next.path ?? props.path ?? '/')) };
}

/** An alert reaches the account, and what resolving its words reads settles. */
const send = async (b: ReturnType<typeof backend>, a: ReturnType<typeof quote>) => { await act(async () => { b.heard.account?.onAlert?.(a); }); };
const toasts = () => screen.queryAllByRole('article');
const reduceMotion = (on: boolean) => { if (on) document.documentElement.setAttribute('data-kb-motion', 'reduce'); else document.documentElement.setAttribute('data-kb-motion', 'full'); };

beforeEach(() => { window.history.replaceState(null, '', '/'); reduceMotion(true); focusBack.mockClear(); });
afterEach(() => { vi.useRealTimers(); document.documentElement.removeAttribute('data-kb-motion'); });

describe('which kinds toast', () => {
  test('the design\'s defaults: quotes, mentions, cards on yours, traps, rulings, settlements, trophies, lost belts and updates on; followed threads, hints and season news off', () => {
    expect(Object.entries(TOAST_DEFAULTS).filter(([, on]) => on).map(([k]) => k).sort()).toEqual(['beltBack', 'beltLost', 'cardEnded', 'cardOnYours', 'conduct', 'framed', 'gift', 'mention', 'quote', 'ruling', 'settlement', 'tradeClosed', 'tradeExpired', 'tradeTaken', 'trapSprang', 'trapStruck', 'trophy', 'update']);
    expect(toastsOn(null, 'quote')).toBe(true);
    expect(toastsOn(null, 'framed')).toBe(true);
    expect(toastsOn(null, 'seasonNews')).toBe(false);
  });
  test('a player\'s own choice beats the defaults, and a never-chosen null leaves them', () => {
    expect(toastsOn({ toasts: ['hint'] }, 'hint')).toBe(true);
    expect(toastsOn({ toasts: ['hint'] }, 'quote')).toBe(false);
    expect(toastsOn({ toasts: null }, 'quote')).toBe(true);
    expect(toastsOn(null, 'hint', { ...TOAST_DEFAULTS, hint: true })).toBe(true);
  });
});

describe('the column', () => {
  test('is a polite live region, there before anything arrives', () => {
    const { container } = mount(backend());
    const live = container.querySelector('[aria-live]');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByRole('status', { name: 'New alerts' })).toBe(live);
  });

  test('three show, and the rest fold into "+N more", which opens Alerts', async () => {
    const b = backend();
    mount(b);
    for (const id of ['1', '2', '3', '4', '5']) await send(b, quote(id));
    expect(toasts()).toHaveLength(3);
    const more = screen.getByRole('link', { name: '+2 more alerts' });
    expect(more).toHaveAttribute('href', '/alerts');
    await userEvent.click(more);
    expect(window.location.pathname).toBe('/alerts');
    /* They are all read there: the toasts and the fold leave the column. */
    await waitFor(() => expect(toasts()).toHaveLength(0));
    expect(screen.queryByRole('link', { name: /more alerts/ })).toBeNull();
  });

  test('a toast holds its icon, the line, its time and a dismiss button of at least 44px; dismissing removes it and the next rises', async () => {
    const b = backend();
    mount(b);
    for (const id of ['1', '2', '3', '4']) await send(b, quote(id));
    expect(toasts()).toHaveLength(3);
    const first = toasts()[0]!;
    expect(within(first).getByText('your post was quoted')).toBeInTheDocument();
    expect(first.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(first.querySelector('time')).toHaveAttribute('datetime', NOW);
    const dismiss = within(first).getByRole('button', { name: /^Dismiss/ });
    expect(dismiss.className).toContain('kb-toast-x');
    await userEvent.click(dismiss);
    await waitFor(() => expect(toasts()).toHaveLength(3));
    expect(screen.queryByRole('link', { name: /more alerts/ })).toBeNull();
  });

  test('fades by itself after about six seconds, and the next one rises', async () => {
    vi.useFakeTimers();
    const b = backend();
    mount(b);
    for (const id of ['1', '2', '3', '4']) await send(b, quote(id));
    expect(toasts()).toHaveLength(3);
    await act(async () => { await vi.advanceTimersByTimeAsync(5_500); });
    expect(toasts()).toHaveLength(3);
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    /* The first three have all had their six seconds together; the fourth rose and has its own. */
    expect(toasts()).toHaveLength(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(6_500); });
    expect(toasts()).toHaveLength(0);
  });

  test('stays as long as the settings say, where the world sets a lifetime (the boards fixture holds its toasts)', async () => {
    vi.useFakeTimers();
    const b = backend();
    mount(b, { toastMs: 600_000 });
    for (const id of ['1', '2', '3', '4', '5']) await send(b, quote(id));
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(toasts()).toHaveLength(3);
    expect(screen.getByRole('link', { name: '+2 more alerts' })).toBeInTheDocument();
  });

  test('a hovered toast stays past its time and goes with the time it had left once the pointer leaves', async () => {
    vi.useFakeTimers();
    const b = backend();
    mount(b);
    await send(b, quote('1'));
    const card = toasts()[0]!;
    await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
    fireEvent.pointerEnter(card, { pointerType: 'mouse' });
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(toasts()).toHaveLength(1);
    fireEvent.pointerLeave(card, { pointerType: 'mouse' });
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(toasts()).toHaveLength(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(toasts()).toHaveLength(0);
  });

  test('a focused toast stays past its time and goes after focus leaves it', async () => {
    vi.useFakeTimers();
    const b = backend();
    mount(b);
    await send(b, quote('1'));
    const dismiss = within(toasts()[0]!).getByRole('button', { name: /^Dismiss/ });
    act(() => dismiss.focus());
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(toasts()).toHaveLength(1);
    act(() => dismiss.blur());
    await act(async () => { await vi.advanceTimersByTimeAsync(7_000); });
    expect(toasts()).toHaveLength(0);
  });

  test('a toast with a way offers one link, and following it dismisses the toast', async () => {
    const b = backend({ updates: [{ act: 'u1', name: 'Dev', title: 'Traps bite', at: NOW } as Update] });
    mount(b);
    await send(b, quote('1', { kind: 'update', act: 'u1' }));
    const card = toasts()[0]!;
    expect(within(card).getByText('New update from Dev: “Traps bite”')).toBeInTheDocument();
    const links = within(card).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['Read it in Updates']);
    await userEvent.click(links[0]!);
    expect(window.location.pathname).toBe('/updates');
    expect(toasts()).toHaveLength(0);
  });

  test('the same alert arriving twice toasts once', async () => {
    const b = backend();
    mount(b);
    await send(b, quote('same'));
    await send(b, quote('same'));
    expect(toasts()).toHaveLength(1);
    await send(b, quote('other'));
    expect(toasts()).toHaveLength(2);
  });

  test('a kind turned off does not toast, but counts', async () => {
    let unread = 0;
    const b = backend({ unread: () => unread });
    mount(b);
    unread = 1;
    await send(b, quote('1', { kind: 'hint', sub: 'leading:x' }));
    expect(toasts()).toHaveLength(0);
    expect(screen.queryByRole('link', { name: /more alerts/ })).toBeNull();
    await waitFor(() => expect(screen.getByTestId('unread')).toHaveTextContent('1'));
    unread = 2;
    await send(b, quote('2', { kind: 'seasonNews', sub: 'tally' }));
    await waitFor(() => expect(screen.getByTestId('unread')).toHaveTextContent('2'));
    expect(toasts()).toHaveLength(0);
  });

  test('the kinds the player chose toast, whatever the instance\'s defaults say; the rest count and wait in Alerts', async () => {
    let unread = 0;
    const b = backend({ unread: () => unread, toasts: ['hint'] });
    mount(b);
    await act(async () => {});
    unread = 1;
    await send(b, quote('1'));
    expect(toasts()).toHaveLength(0);
    await waitFor(() => expect(screen.getByTestId('unread')).toHaveTextContent('1'));
    unread = 2;
    await send(b, quote('2', { kind: 'hint', sub: 'leading:x' }));
    expect(toasts()).toHaveLength(1);
    await waitFor(() => expect(screen.getByTestId('unread')).toHaveTextContent('2'));
  });

  test('a player who never chose gets the instance\'s defaults, and a choice of nothing silences every kind', async () => {
    const instanceOnly = backend({ toasts: null });
    const first = mount(instanceOnly, { toastDefaults: ['seasonNews'] });
    await act(async () => {});
    await send(instanceOnly, quote('1'));
    expect(toasts()).toHaveLength(0);
    await send(instanceOnly, quote('2', { kind: 'seasonNews', sub: 'tally' }));
    expect(toasts()).toHaveLength(1);
    first.unmount();
    const silent = backend({ toasts: [] });
    mount(silent);
    await act(async () => {});
    await send(silent, quote('3'));
    expect(toasts()).toHaveLength(0);
  });

  test('a change made in Settings reaches the toasts with no reload, and a reset goes back to the instance\'s defaults', async () => {
    const b = backend({ toasts: null });
    mount(b);
    await act(async () => {});
    await send(b, quote('1', { kind: 'hint', sub: 'leading:x' }));
    expect(toasts()).toHaveLength(0);
    await act(async () => { announceToastChoice(['hint']); });
    await send(b, quote('2', { kind: 'hint', sub: 'leading:y' }));
    expect(toasts()).toHaveLength(1);
    await act(async () => { announceToastChoice(null); });
    await send(b, quote('3', { kind: 'hint', sub: 'leading:z' }));
    expect(toasts()).toHaveLength(1);
  });

  test('news that lands on reach toasts when its kind is on, once however often it is heard', async () => {
    const b = backend({ updates: [{ act: 'u1', name: 'Dev', title: 'Traps bite', at: NOW } as Update] });
    mount(b);
    const news = { kind: 'update' as const, sub: null, act: 'u1', at: NOW };
    await act(async () => { b.heard.reach?.onNews?.(news); b.heard.reach?.onNews?.(news); });
    expect(toasts()).toHaveLength(1);
    await act(async () => { b.heard.reach?.onNews?.({ kind: 'seasonNews', sub: 'tally', act: 't1', at: NOW }); });
    expect(toasts()).toHaveLength(1);
  });
});

describe('season news', () => {
  test('new Turns, announced as a tally with no count, toast in the words of their Alerts row (#2973)', async () => {
    const b = backend();
    mount(b, { toastDefaults: ['seasonNews'] });
    await act(async () => { b.heard.reach?.onNews?.({ kind: 'seasonNews', sub: 'tally', act: 't1', at: NOW }); });
    await waitFor(() => expect(toasts()).toHaveLength(1));
    expect(toasts()[0]).toHaveTextContent('New Turns are in');
    expect(toasts()[0]).not.toHaveTextContent(/debut|Turned/u);
    expect(within(toasts()[0]!).getByRole('link', { name: 'Read it on the Season page' })).toHaveAttribute('href', '/season?tab=news');
  });
});

describe('a settlement', () => {
  const moved = (count = 2) => ({ count, at: '2026-11-02T08:00:01Z' });
  const settled = (b: ReturnType<typeof backend>, id: string) => act(async () => { b.heard.reach?.onSettled?.({ id, at: '2026-11-02T08:00:01Z' }); });
  beforeEach(() => { chance = fixed(0); });
  afterEach(() => { vi.restoreAllMocks(); });

  test('that moved the player\'s characters toasts when it is announced, in the Alerts row\'s words, from settlementMoved alone, and the count is read again', async () => {
    let unread = 0;
    const b = backend({ unread: () => unread, moved: (id) => (id === '7' ? moved() : null) });
    mount(b);
    unread = 1;
    await settled(b, '7');
    await waitFor(() => expect(toasts()).toHaveLength(1));
    expect(toasts()[0]).toHaveTextContent('A settlement is in');
    expect(toasts()[0]).toHaveTextContent('It moved 2 of your characters.');
    expect(within(toasts()[0]!).getByRole('link', { name: 'Open it in My log' })).toBeInTheDocument();
    expect(b.api.settlementMoved).toHaveBeenCalledWith('7');
    expect(b.api.alerts).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId('unread')).toHaveTextContent('1'));
  });

  test('that moved none of them toasts nothing, and one announced twice toasts once', async () => {
    let answer: ReturnType<typeof moved> | null = null;
    const b = backend({ moved: () => answer });
    mount(b);
    await settled(b, '8');
    await waitFor(() => expect(b.api.settlementMoved).toHaveBeenCalledWith('8'));
    expect(toasts()).toHaveLength(0);
    answer = moved();
    await settled(b, '9');
    await settled(b, '9');
    await waitFor(() => expect(toasts()).toHaveLength(1));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(toasts()).toHaveLength(1);
    expect(b.api.settlementMoved).toHaveBeenCalledTimes(2);
    expect(b.api.alerts).not.toHaveBeenCalled();
  });

  test('a settlement that cannot be read toasts nothing and loses nothing', async () => {
    const b = backend();
    (b.api.settlementMoved as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('down'));
    mount(b);
    await settled(b, '3');
    await waitFor(() => expect(b.api.settlementMoved).toHaveBeenCalled());
    expect(toasts()).toHaveLength(0);
  });
});

describe('the hand', () => {
  test('nothing toasts while the hand is open; the toasts rise when it closes, and none was lost', async () => {
    const b = backend();
    const view = mount(b, { hand: true });
    await send(b, quote('1'));
    await send(b, quote('2'));
    expect(toasts()).toHaveLength(0);
    view.again({ hand: false });
    await waitFor(() => expect(toasts()).toHaveLength(2));
  });

  test('a toast on screen when the hand opens waits, and keeps the time it had left', async () => {
    vi.useFakeTimers();
    const b = backend();
    const view = mount(b);
    await send(b, quote('1'));
    await act(async () => { await vi.advanceTimersByTimeAsync(4_000); });
    view.again({ hand: true });
    expect(toasts()).toHaveLength(0);
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    view.again({ hand: false });
    expect(toasts()).toHaveLength(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    expect(toasts()).toHaveLength(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1_500); });
    expect(toasts()).toHaveLength(0);
  });
});

describe('motion', () => {
  test('reduced motion renders no transform, on arrival or after', async () => {
    reduceMotion(true);
    const b = backend();
    mount(b);
    await send(b, quote('1'));
    const card = toasts()[0]!;
    for (const el of [card, card.parentElement!]) expect(el.style.transform === '' || el.style.transform === 'none').toBe(true);
  });

  test('with motion the toast slides in (a transform), so the check above can tell', async () => {
    reduceMotion(false);
    const b = backend();
    mount(b);
    await send(b, quote('1'));
    expect(toasts()[0]!.style.transform).toContain('translateY');
  });

  test('with motion a dismissed toast still leaves', async () => {
    reduceMotion(false);
    const b = backend();
    mount(b);
    await send(b, quote('1'));
    await userEvent.click(within(toasts()[0]!).getByRole('button', { name: /^Dismiss/ }));
    await waitFor(() => expect(toasts()).toHaveLength(0));
  });
});

describe('the account', () => {
  test('hears the account\'s channel and reach, lets go of both on unmount, and the count is read again on a new page', async () => {
    let unread = 0;
    const b = backend({ unread: () => unread });
    const view = mount(b);
    expect(b.api.subscribeAccount).toHaveBeenCalledTimes(1);
    expect(b.api.subscribeReach).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByTestId('unread')).toHaveTextContent('0'));
    unread = 4;
    view.again({ path: '/b/general' });
    await waitFor(() => expect(screen.getByTestId('unread')).toHaveTextContent('4'));
    expect(b.api.subscribeAccount).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(b.heard.accountOff).toBe(1);
    expect(b.heard.reachOff).toBe(1);
  });
});

describe('from the quality review of Task 10', () => {
  const pointer = (type: 'mouse' | 'touch') => ({ pointerType: type });
  const ms = (n: number) => act(async () => { await vi.advanceTimersByTimeAsync(n); });

  test('a toast tapped on a touch device is not held by the tap and still times out; a mouse over it holds it', async () => {
    vi.useFakeTimers();
    const b = backend();
    mount(b);
    await send(b, quote('1'));
    const card = toasts()[0]!;
    fireEvent.pointerEnter(card, pointer('touch'));
    await ms(6_500);
    expect(toasts()).toHaveLength(0);
    await send(b, quote('2'));
    const second = toasts()[0]!;
    fireEvent.pointerEnter(second, pointer('mouse'));
    await ms(30_000);
    expect(toasts()).toHaveLength(1);
    fireEvent.pointerLeave(second, pointer('mouse'));
    await ms(6_500);
    expect(toasts()).toHaveLength(0);
  });

  test('hovered and focused together, leaving one while the other holds keeps the toast, and leaving both lets it go', async () => {
    vi.useFakeTimers();
    const b = backend();
    mount(b);
    await send(b, quote('1'));
    const card = toasts()[0]!;
    const dismiss = within(card).getByRole('button', { name: 'Dismiss' });
    fireEvent.pointerEnter(card, pointer('mouse'));
    act(() => dismiss.focus());
    fireEvent.pointerLeave(card, pointer('mouse'));
    await ms(30_000);
    expect(toasts()).toHaveLength(1);
    fireEvent.pointerEnter(card, pointer('mouse'));
    act(() => dismiss.blur());
    await ms(30_000);
    expect(toasts()).toHaveLength(1);
    fireEvent.pointerLeave(card, pointer('mouse'));
    await ms(6_500);
    expect(toasts()).toHaveLength(0);
  });

  test('a toast with under 200ms left when the hand opens survives it and rises after, with its 100ms', async () => {
    reduceMotion(false);
    vi.useFakeTimers();
    const b = backend();
    const view = mount(b);
    await send(b, quote('1'));
    await ms(5_900);
    view.again({ hand: true });
    await ms(1_000);
    view.again({ hand: false });
    expect(toasts()).toHaveLength(1);
    await ms(50);
    expect(toasts()).toHaveLength(1);
    await ms(100);
    await ms(600);
    expect(toasts()).toHaveLength(0);
  });

  test('a hand opened and closed does not draw the toasts again: the same elements, so a live region does not say them twice', async () => {
    const b = backend();
    const view = mount(b);
    await send(b, quote('1'));
    const before = toasts()[0]!;
    view.again({ hand: true });
    expect(toasts()).toHaveLength(0);
    view.again({ hand: false });
    expect(toasts()[0]).toBe(before);
  });

  test('an arrival does not restart the clock of a toast already on screen', async () => {
    vi.useFakeTimers();
    const b = backend();
    mount(b);
    await send(b, quote('1'));
    await ms(3_000);
    /* (Wrapped by hand and put back as it was: a spy's restore would leave the fake clock's function behind.) */
    const real = globalThis.setTimeout;
    const delays: unknown[] = [];
    globalThis.setTimeout = ((fn: () => void, delay?: number, ...rest: unknown[]) => { delays.push(delay); return (real as (...a: unknown[]) => unknown)(fn, delay, ...rest); }) as typeof setTimeout;
    try {
      await send(b, quote('2'));
      await ms(10);
    } finally { globalThis.setTimeout = real; }
    expect(delays.filter((d) => d === 3_000)).toHaveLength(0);
  });

  test('"+N more" is named for what it opens, and it and a toast\'s link are 44px targets', async () => {
    const b = backend({ updates: [{ act: 'u1', name: 'Dev', title: 'T', at: NOW } as Update] });
    mount(b);
    await send(b, quote('1', { kind: 'update', act: 'u1' }));
    for (const id of ['2', '3', '4']) await send(b, quote(id));
    expect(screen.getByRole('link', { name: '+1 more alerts' }).textContent).toBe('+1 more');
    expect(getComputedStyle(screen.getByRole('link', { name: '+1 more alerts' })).minHeight).toBe('44px');
    expect(getComputedStyle(screen.getByRole('link', { name: 'Read it in Updates' })).minHeight).toBe('44px');
  });

  /* A toast stands over the board and not the air, so it is a solid Pane (the glass screens plan, Task 5); its controls are the glass's. */
  test('a toast is a solid Pane over the board, its dismiss is lit by the lit state, and "+N more" is a glass button over the board', async () => {
    const b = backend({});
    mount(b);
    for (const id of ['1', '2', '3', '4']) await send(b, quote(id));
    const toast = toasts()[0]!;
    expect(toast).toHaveClass('kb-glass-pane');
    expect([toast.getAttribute('data-kb-pane'), toast.getAttribute('data-kb-solid'), toast.getAttribute('data-kb-cut')]).toEqual(['pane', '', 'panel']);
    expect(toast.getAttribute('data-kb-over'), 'it says it stands over the board').toBe('');
    expect(toast.querySelector(':scope > .kb-glass-pane-face')).not.toBeNull();
    expect(toast.querySelector(':scope > .kb-glass-pane-edge')).not.toBeNull();
    /* Its name is still its line, and it is still an article. */
    expect(toast.tagName).toBe('ARTICLE');
    expect(toast).toHaveAccessibleName(toast.querySelector('.kb-toast-line')!.textContent!);
    expect(within(toast).getByRole('button', { name: 'Dismiss' })).toHaveClass('kb-glass-lit');
    const more = screen.getByRole('link', { name: '+1 more alerts' });
    expect([more.classList.contains('kb-glass-button'), more.getAttribute('data-kb-kind'), more.hasAttribute('data-kb-over')]).toEqual([true, 'secondary', true]);
    expect(more.textContent).toBe('+1 more');
  });

  test('dismissing the toast that has focus moves it to the next toast\'s dismiss button, and to the caller when none is left', async () => {
    const b = backend();
    mount(b);
    await send(b, quote('1'));
    await send(b, quote('2'));
    const [first, second] = toasts();
    const one = within(first!).getByRole('button', { name: 'Dismiss' });
    one.focus();
    await userEvent.click(one);
    expect(within(second!).getByRole('button', { name: 'Dismiss' })).toHaveFocus();
    expect(focusBack).not.toHaveBeenCalled();
    const last = within(second!).getByRole('button', { name: 'Dismiss' });
    await userEvent.click(last);
    expect(focusBack).toHaveBeenCalledTimes(1);
  });

  test('the device\'s own reduced-motion setting is honored when the player has made no choice', async () => {
    document.documentElement.removeAttribute('data-kb-motion');
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('prefers-reduced-motion'), media: q, addEventListener: () => {}, removeEventListener: () => {} }));
    try {
      const b = backend();
      mount(b);
      await send(b, quote('1'));
      expect(toasts()[0]!.style.transform === '' || toasts()[0]!.style.transform === 'none').toBe(true);
    } finally { vi.unstubAllGlobals(); }
  });

  test('a burst of arrivals reads the count once, a little after the last', async () => {
    const b = backend();
    mount(b);
    await waitFor(() => expect(b.api.alertsUnread).toHaveBeenCalledTimes(1));
    for (const id of ['1', '2', '3', '4']) await send(b, quote(id));
    expect(b.api.alertsUnread).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(b.api.alertsUnread).toHaveBeenCalledTimes(2));
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
    expect(b.api.alertsUnread).toHaveBeenCalledTimes(2);
  });

  test('a burst of news and a settlement makes one count read, at a moment of the spread and not at 250ms', async () => {
    vi.useFakeTimers();
    chance = fixed(0.5);
    const b = backend();
    mount(b);
    await ms(0);
    const base = (b.api.alertsUnread as ReturnType<typeof vi.fn>).mock.calls.length;
    const n = (i: number) => ({ kind: 'update' as const, sub: null, act: `u${i}`, at: `2026-11-02T10:00:0${i}Z` });
    await act(async () => { for (let i = 0; i < 4; i++) b.heard.reach?.onNews?.(n(i)); b.heard.reach?.onSettled?.({ id: '4', at: NOW }); });
    await ms(1);
    await ms(300);
    expect(b.api.alertsUnread).toHaveBeenCalledTimes(base);
    await ms(REACH_SPREAD_MS * 0.5 - 400);
    expect(b.api.alertsUnread).toHaveBeenCalledTimes(base);
    await ms(200);
    expect(b.api.alertsUnread).toHaveBeenCalledTimes(base + 1);
    await ms(REACH_SPREAD_MS);
    expect(b.api.alertsUnread).toHaveBeenCalledTimes(base + 1);
    vi.restoreAllMocks();
  });

  test('the count is read at the moment the context\'s chance draws within the spread: the same seed, the same moment', async () => {
    vi.useFakeTimers();
    chance = seededChance('spread');
    const due = Math.floor(seededChance('spread').random() * REACH_SPREAD_MS);
    expect(due, 'a draw far enough from both ends to tell').toBeGreaterThan(1000);
    const b = backend();
    mount(b);
    await ms(0);
    const base = (b.api.alertsUnread as ReturnType<typeof vi.fn>).mock.calls.length;
    await act(async () => { b.heard.reach?.onSettled?.({ id: '4', at: NOW }); });
    await ms(due - 100);
    expect(b.api.alertsUnread).toHaveBeenCalledTimes(base);
    await ms(200);
    expect(b.api.alertsUnread).toHaveBeenCalledTimes(base + 1);
  });

  test('an arrival on the account\'s own channel still reads the count at 250ms', async () => {
    vi.useFakeTimers();
    const b = backend();
    mount(b);
    await ms(0);
    const base = (b.api.alertsUnread as ReturnType<typeof vi.fn>).mock.calls.length;
    await act(async () => { b.heard.account?.onAlert?.(quote('1')); });
    await ms(200);
    expect(b.api.alertsUnread).toHaveBeenCalledTimes(base);
    await ms(100);
    expect(b.api.alertsUnread).toHaveBeenCalledTimes(base + 1);
  });

  test('the news toast shows before the spread read fires', async () => {
    vi.useFakeTimers();
    chance = fixed(0.99);
    const b = backend({ updates: [{ act: 'u1', name: 'Dev', title: 'Traps bite', at: NOW } as Update] });
    mount(b);
    await ms(0);
    const base = (b.api.alertsUnread as ReturnType<typeof vi.fn>).mock.calls.length;
    await act(async () => { b.heard.reach?.onNews?.({ kind: 'update', sub: null, act: 'u1', at: NOW }); });
    await ms(500);
    expect(toasts()).toHaveLength(1);
    expect(b.api.alertsUnread).toHaveBeenCalledTimes(base);
    vi.restoreAllMocks();
  });

  test('a teardown before the spread fires makes no call', async () => {
    vi.useFakeTimers();
    chance = fixed(0.99);
    const b = backend({ moved: () => ({ count: 1, at: NOW }) });
    const { rerender } = renderHook(({ account }) => useAlertFeed(b.api, account, '/'), { initialProps: { account: 'a' as string | null } });
    await ms(0);
    await act(async () => { b.heard.reach?.onNews?.({ kind: 'update', sub: null, act: 'u1', at: NOW }); b.heard.reach?.onSettled?.({ id: '1', at: NOW }); });
    rerender({ account: null });
    const before = (b.api.alertsUnread as ReturnType<typeof vi.fn>).mock.calls.length;
    await ms(REACH_SPREAD_MS * 2);
    expect(b.api.alertsUnread).toHaveBeenCalledTimes(before);
    expect(b.api.settlementMoved).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  test('an answer still in flight when the account changes is kept for no one, and the next account hears the same settlement for itself', async () => {
    chance = fixed(0);
    let release: (v: { count: number; at: string } | null) => void = () => {};
    const b = backend();
    (b.api.settlementMoved as ReturnType<typeof vi.fn>).mockImplementationOnce(() => new Promise((r) => { release = r; }));
    const { result, rerender } = renderHook(({ account }) => useAlertFeed(b.api, account, '/'), { initialProps: { account: 'a' as string | null } });
    await act(async () => { b.heard.reach?.onSettled?.({ id: '1', at: NOW }); });
    await waitFor(() => expect(b.api.settlementMoved).toHaveBeenCalledTimes(1));
    rerender({ account: 'b' });
    await act(async () => { release({ count: 3, at: NOW }); await Promise.resolve(); });
    expect(result.current.arrivals).toEqual([]);
    (b.api.settlementMoved as ReturnType<typeof vi.fn>).mockResolvedValue({ count: 1, at: NOW });
    await act(async () => { b.heard.reach?.onSettled?.({ id: '1', at: NOW }); });
    await waitFor(() => expect(result.current.arrivals).toHaveLength(1));
    expect(result.current.arrivals[0]).toMatchObject({ id: 'settlement|1', count: 1 });
    vi.restoreAllMocks();
  });
});

describe('useAlertFeed on its own', () => {
  test('it carries queuedMs on an arrival, from an alert and from news', async () => {
    const b = backend();
    const { result } = renderHook(() => useAlertFeed(b.api, 'a', '/'));
    await act(async () => { b.heard.account?.onAlert?.({ ...quote('q'), queuedMs: 900_000 }); b.heard.reach?.onNews?.({ kind: 'update', sub: null, act: null, at: NOW, queuedMs: 5 }); });
    expect(result.current.arrivals.find((a) => a.id === 'q')?.queuedMs).toBe(900_000);
    await waitFor(() => expect(result.current.arrivals.find((a) => a.kind === 'update')?.queuedMs).toBe(5));
  });

  test('its mark is the seed\'s, then the latest announced, never backward, and starts again with the account', async () => {
    const b = backend();
    const seed = { boot: null, loader: false, doc: null, mark: '2026-12-13T10:00:00.000Z' };
    const { result, rerender } = renderHook(({ account }) => useAlertFeed(b.api, account, '/', seed), { initialProps: { account: 'a' as string | null } });
    expect(result.current.mark).toBe('2026-12-13T10:00:00.000Z');
    await act(async () => { announceAlertsSeen('2026-12-13T10:05:00.000Z'); });
    expect(result.current.mark).toBe('2026-12-13T10:05:00.000Z');
    await act(async () => { announceAlertsSeen('2026-12-13T10:01:00.000Z'); });
    expect(result.current.mark).toBe('2026-12-13T10:05:00.000Z');
    rerender({ account: 'b' });
    expect(result.current.mark).toBe('2026-12-13T10:00:00.000Z');
  });

  test('a seed mark that arrives later for the same account is taken, and never moves the mark backward', async () => {
    const b = backend();
    const { result, rerender } = renderHook(({ mark }) => useAlertFeed(b.api, 'a', '/', { boot: null, loader: false, doc: null, mark }), { initialProps: { mark: null as string | null } });
    expect(result.current.mark).toBeNull();
    rerender({ mark: '2026-12-13T10:00:00.000Z' });
    await waitFor(() => expect(result.current.mark).toBe('2026-12-13T10:00:00.000Z'));
    rerender({ mark: '2026-12-13T09:00:00.000Z' });
    await act(async () => {});
    expect(result.current.mark).toBe('2026-12-13T10:00:00.000Z');
  });

  test('without a seed mark, the mark is null', () => {
    const b = backend();
    const { result } = renderHook(() => useAlertFeed(b.api, 'a', '/'));
    expect(result.current.mark).toBeNull();
  });

  test('an account change clears what was heard and counted, closes the old channels and opens new ones', async () => {
    const b = backend({ unread: () => 4 });
    const { result, rerender } = renderHook(({ account }) => useAlertFeed(b.api, account, '/'), { initialProps: { account: 'a' as string | null } });
    await waitFor(() => expect(result.current.unread).toBe(4));
    await act(async () => { b.heard.account?.onAlert?.(quote('x')); });
    expect(result.current.arrivals).toHaveLength(1);
    rerender({ account: 'b' });
    expect(b.heard.accountOff).toBe(1);
    expect(b.heard.reachOff).toBe(1);
    expect(b.api.subscribeAccount).toHaveBeenCalledTimes(2);
    expect(result.current.arrivals).toEqual([]);
    expect(result.current.unread).toBeNull();
    await act(async () => { b.heard.account?.onAlert?.(quote('x')); });
    expect(result.current.arrivals).toHaveLength(1);
  });

  test('what it remembers having heard is bounded: after more than it keeps, the oldest may toast again', async () => {
    const b = backend();
    const { result } = renderHook(() => useAlertFeed(b.api, 'a', '/'));
    await act(async () => { for (let i = 0; i < 150; i++) b.heard.account?.onAlert?.(quote(`id${i}`)); });
    expect(result.current.arrivals).toHaveLength(100);
    await act(async () => { b.heard.account?.onAlert?.(quote('id0')); });
    expect(result.current.arrivals.at(-1)?.id).toBe('id0');
  });
});

describe('how late an arrival may be and still toast', () => {
  test('an unparseable mark counts as no mark', () => {
    expect(toastsNow({ at: NOW }, 'not a time')).toBe(true);
  });

  test('one that waited over TOAST_FRESH_MS is not drawn, and one at exactly TOAST_FRESH_MS is', async () => {
    const b = backend();
    mount(b);
    await send(b, { ...quote('late'), queuedMs: TOAST_FRESH_MS + 1 } as never);
    await send(b, { ...quote('edge'), queuedMs: TOAST_FRESH_MS } as never);
    await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    expect(toasts()).toHaveLength(1);
  });
});

describe('what a screen reader is told', () => {
  const said = () => Array.from(screen.getByRole('status', { name: 'New alerts' }).querySelectorAll('p')).map((p) => p.textContent);

  test('a toast is announced once, on arrival, in a region that is never the visual list', async () => {
    const b = backend();
    mount(b);
    expect(said()).toEqual([]);
    await send(b, quote('1'));
    expect(said()).toEqual(['your post was quoted']);
    const region = screen.getByRole('status', { name: 'New alerts' });
    expect(region).not.toHaveAttribute('hidden');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region.querySelector('article')).toBeNull();
    expect(toasts()[0]!.closest('[aria-live]')).toBeNull();
  });

  test('one that arrives while the hand is open is not announced until the hand closes, and then once', async () => {
    const b = backend();
    const view = mount(b, { hand: true });
    await send(b, quote('1'));
    expect(said()).toEqual([]);
    view.again({ hand: false });
    await waitFor(() => expect(said()).toEqual(['your post was quoted']));
    view.again({ hand: true });
    view.again({ hand: false });
    expect(said()).toEqual(['your post was quoted']);
  });

  test('nothing is said twice, and the region empties after a couple of seconds', async () => {
    vi.useFakeTimers();
    const b = backend();
    const view = mount(b);
    await send(b, quote('1'));
    await send(b, quote('1'));
    view.again({ hand: true });
    view.again({ hand: false });
    expect(said()).toEqual(['your post was quoted']);
    await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
    expect(said()).toEqual([]);
    view.again({ hand: true });
    view.again({ hand: false });
    expect(said()).toEqual([]);
  });

  test('the line and its detail are said as one sentence each', async () => {
    const b = backend({ updates: [{ act: 'u1', name: 'Dev', title: 'Traps bite', at: NOW } as Update] });
    mount(b);
    await send(b, { ...quote('1'), kind: 'settlement' as never, sub: '7' });
    expect(said()[0]).toBe('A settlement is in. It moved your characters.');
  });
});

describe('the toast\'s sound', () => {
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  test('a toast sounds once as it shows; one held behind the open hand sounds when the hand closes, and not before', async () => {
    const b = backend();
    const view = mount(b, { hand: true, cues: true });
    heard();
    await send(b, quote('1'));
    await settle();
    expect(heard()).toEqual([]);
    view.again({ hand: false });
    await waitFor(() => expect(toasts()).toHaveLength(1));
    await settle();
    expect(heard()).toEqual(['toast']);
    await send(b, quote('2'));
    await settle();
    expect(heard()).toEqual(['toast']);
    view.again({ hand: true });
    view.again({ hand: false });
    await settle();
    expect(heard()).toEqual([]);
  });
});

describe('a duel\'s ban, toasted', () => {
  test('names the other side of the duel', async () => {
    const b = backend({ toasts: ['ruling'] });
    const banAct = { id: 'ban1', character: null, kind: 'ban', thread: 't1', targetActId: null, seq: null, createdAt: NOW, payload: { character: 'cAsh', until: NOW, play_act: 'p', duel: { card: 'face-off', caster: 'cAsh', target: 'cBirch', caster_amount: 1, target_amount: 2 } }, currentPayload: {}, editedAt: null, shownEditedAt: null };
    vi.mocked(b.api.actsById).mockResolvedValue([banAct] as never);
    vi.mocked(b.api.characters).mockImplementation(async (ids) => [{ id: 'cAsh', name: 'Ash' }, { id: 'cBirch', name: 'Birch' }].filter((c) => ids.includes(c.id)) as never);
    mount(b);
    await send(b, { ...quote('r1', { kind: 'ruling', sub: 'ban', act: 'ban1' }), character: 'cAsh' } as never);
    await waitFor(() => expect(toasts()[0]).toHaveTextContent('It settled lower than Birch in a card.'));
  });

  test('a ban from the bar has no other side, so no name is asked for', async () => {
    const b = backend({ toasts: ['ruling'] });
    const banAct = { id: 'ban1', character: null, kind: 'ban', thread: 't1', targetActId: null, seq: null, createdAt: NOW, payload: { character: 'cAsh', until: NOW, infraction: 'i1' }, currentPayload: {}, editedAt: null, shownEditedAt: null };
    vi.mocked(b.api.actsById).mockResolvedValue([banAct] as never);
    mount(b);
    await send(b, { ...quote('r1', { kind: 'ruling', sub: 'ban', act: 'ban1' }), character: 'cAsh' } as never);
    await waitFor(() => expect(toasts()[0]).toHaveTextContent('The warn bar filled.'));
    expect(vi.mocked(b.api.characters).mock.calls.flatMap(([ids]) => ids)).not.toContain(undefined);
  });
});

describe('the page\'s own notices', () => {
  const two: readonly Notice[] = [{ id: 'n1', outcome: 'worked', line: 'One', detail: 'First.' }, { id: 'n2', outcome: 'didNot', line: 'Two', detail: 'Second.' }];
  const ended: readonly Notice[] = [{ id: 'n3', outcome: 'didNot', line: "Your reply didn't go through.", detail: 'It is kept.' }];
  const kayfa = (b: ReturnType<typeof backend>) => ({ api: b.api, instance: { cards: [] }, ui: { glass: testGlass, copy: {} }, chance, settings: { postsPerPage: 20, walletCap: 600 } }) as unknown as Kayfa;
  function Page({ api, hold = false, composing = false, notices = two, gone }: { readonly api: KayfaApi; readonly hold?: boolean; readonly composing?: boolean; readonly notices?: readonly Notice[]; readonly gone: (id: string) => void }) {
    const feed = useAlertFeed(api, ACCOUNT, '/');
    return <Toasts arrivals={feed.arrivals} hold={hold} notices={notices} composing={composing} onDismissNotice={gone} returnFocus={focusBack} />;
  }
  const show = (b: ReturnType<typeof backend>) => {
    const gone = vi.fn();
    const world = kayfa(b);
    const tree = (props: { hold?: boolean; composing?: boolean }) => <RouterProvider><KayfaProvider value={world}><Page api={b.api} gone={gone} {...props} /></KayfaProvider></RouterProvider>;
    const view = render(tree({}));
    return { gone, again: (props: { hold?: boolean; composing?: boolean }) => view.rerender(tree(props)), view, tree };
  };
  const text = () => toasts().map((t) => t.querySelector('.kb-toast-line')!.textContent);

  test('stay past an alert\'s six seconds, carry no time, and stand under the alerts without being counted in or cleared by "+N more"', async () => {
    vi.useFakeTimers();
    const b = backend();
    show(b);
    for (const id of ['1', '2', '3', '4']) await send(b, quote(id));
    expect(text().slice(3)).toEqual(['One', 'Two']);
    expect(toasts()[3]!.querySelector('time')).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: '+1 more alerts' }));
    expect(text()).toEqual(['One', 'Two']);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(text()).toEqual(['One', 'Two']);
  });

  test('one whose line ends in a period is said with that period alone', () => {
    const b = backend();
    render(<RouterProvider><KayfaProvider value={kayfa(b)}><Page api={b.api} notices={ended} gone={vi.fn()} /></KayfaProvider></RouterProvider>);
    expect(screen.getByRole('status', { name: 'New alerts' }).textContent).toBe("Your reply didn't go through. It is kept.");
  });

  test('each wears the icon of what became of the press, one of its own that no other outcome and no alert has, and says its words alone', async () => {
    const outcomes = ['worked', 'didNot', 'unknown'] as const;
    const b = backend();
    render(<RouterProvider><KayfaProvider value={kayfa(b)}><Page api={b.api} gone={vi.fn()} notices={outcomes.map((outcome) => ({ id: outcome, outcome, line: `${outcome}.`, detail: '' }))} /></KayfaProvider></RouterProvider>);
    await send(b, quote('1'));
    expect(toasts().map((t) => t.getAttribute('data-kb-kind'))).toEqual(['quote', ...outcomes]);
    const icons = toasts().map((t) => t.querySelector('.kb-toast-ico')!);
    expect(icons.every((i) => i.getAttribute('aria-hidden') === 'true' && i.getAttribute('fill') === 'currentColor')).toBe(true);
    const drawn = (of: Element) => of.innerHTML;
    const notices = ['check-circle', 'x-circle', 'question'];
    const alerts = ALERT_GLYPHS.filter((g) => !notices.includes(g)).map((glyph) => drawn(render(<AlertIcon look={{ ink: 'neon', glyph }} />, { wrapper: ({ children }) => <KayfaProvider value={kayfa(b)}>{children}</KayfaProvider> }).container.querySelector('svg')!));
    const own = icons.slice(1).map(drawn);
    expect(alerts).toContain(drawn(icons[0]!));
    expect(own.filter((o) => o === '' || alerts.includes(o))).toEqual([]);
    expect(new Set(own).size).toBe(3);
    expect(screen.getByRole('status', { name: 'New alerts' }).textContent).toBe('worked.didNot.unknown.your post was quoted');
  });

  test('one that learns what came of its press changes its icon where it stands', () => {
    const b = backend();
    const at = (outcome: 'unknown' | 'worked', line: string) => <RouterProvider><KayfaProvider value={kayfa(b)}><Toasts arrivals={[]} hold={false} notices={[{ id: 'press-1', outcome, line, detail: '' }]} /></KayfaProvider></RouterProvider>;
    const view = render(at('unknown', 'No answer'));
    const card = toasts()[0]!;
    const before = card.querySelector('.kb-toast-ico')!.innerHTML;
    view.rerender(at('worked', 'It went through'));
    expect(toasts()).toEqual([card]);
    expect(card).toHaveAttribute('data-kb-kind', 'worked');
    expect(card.querySelector('.kb-toast-ico')!.innerHTML).not.toBe(before);
  });

  test('dismissing one tells the page which, and hands focus to the next', async () => {
    const { gone } = show(backend());
    expect(text()).toEqual(['One', 'Two']);
    await userEvent.click(within(toasts()[0]!).getByRole('button', { name: 'Dismiss' }));
    expect(gone.mock.calls).toEqual([['n1']]);
    expect(within(toasts()[1]!).getByRole('button', { name: 'Dismiss' })).toHaveFocus();
  });

  test('wait while a card\'s own screen is open, the alerts still shown, and come back unsaid a second time', async () => {
    vi.useFakeTimers();
    const b = backend();
    const { again } = show(b);
    const status = screen.getByRole('status', { name: 'New alerts' });
    expect(status).toHaveTextContent('One. First.Two. Second.');
    await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
    await send(b, quote('1'));
    again({ composing: true });
    expect(text()).toEqual(['your post was quoted']);
    await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
    again({});
    expect(text()).toEqual(['your post was quoted', 'One', 'Two']);
    expect(status.textContent).toBe('');
  });

  test('one whose id stays and whose line changes is read out again, and only the new line', async () => {
    vi.useFakeTimers();
    const b = backend();
    const world = kayfa(b);
    const at = (notices: readonly Notice[]) => <RouterProvider><KayfaProvider value={world}><Toasts arrivals={[]} hold={false} notices={notices} /></KayfaProvider></RouterProvider>;
    const view = render(at([{ id: 'press-1', outcome: 'unknown', line: 'No answer', detail: '' }]));
    const status = screen.getByRole('status', { name: 'New alerts' });
    expect(status).toHaveTextContent('No answer');
    /* Changed while the first is still in the region, and again once the region is empty. */
    view.rerender(at([{ id: 'press-1', outcome: 'worked', line: 'It went through', detail: '' }]));
    expect(within(status).getByText('It went through')).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(status.textContent).toBe('');
    view.rerender(at([{ id: 'press-1', outcome: 'unknown', line: 'No answer', detail: '' }]));
    expect(status.textContent).toBe('No answer');
  });
});

describe('a staff reply that quotes nothing', () => {
  const MINE = '11111111-aaaa-4aaa-8aaa-111111111111';
  const world = (body: string) => {
    const b = backend();
    vi.mocked(b.api.actsById).mockImplementation(async (ids) => [{ id: 'reply1', kind: 'post', character: 'cQc', thread: 't1', targetActId: MINE, seq: 4, payload: { body } }].filter((a) => ids.includes(a.id)) as never);
    vi.mocked(b.api.characters).mockImplementation(async (ids) => [{ id: 'cPipe', name: 'Pipewrench' }, { id: 'cQc', name: 'QC-1000' }].filter((c) => ids.includes(c.id)) as never);
    vi.mocked(b.api.thread).mockResolvedValue({ title: 'who keeps splatting my posts' } as never);
    return b;
  };
  const arrive = async (b: ReturnType<typeof backend>) => { mount(b); await send(b, { ...quote('r1', { act: 'reply1' }), character: 'cPipe' } as never); };

  test('toasts who replied, and the thread it is in', async () => {
    await arrive(world('Reviewed. Two stars.'));
    await waitFor(() => expect(toasts()[0]).toHaveTextContent("QC-1000 replied to Pipewrench's post"));
    expect(toasts()[0]).toHaveTextContent('In who keeps splatting my posts, post #4.');
  });
  test('a quote toasts as one, and its writer is not read', async () => {
    const b = world(`[quote=${MINE}]words[/quote]No.`);
    await arrive(b);
    await waitFor(() => expect(toasts()[0]).toHaveTextContent("Pipewrench's post was quoted"));
    expect(vi.mocked(b.api.characters).mock.calls.flatMap(([ids]) => ids)).not.toContain('cQc');
  });
  test('a failed read of the writer costs the toast that name alone', async () => {
    const b = world('Reviewed.');
    const names = vi.mocked(b.api.characters).getMockImplementation()!;
    vi.mocked(b.api.characters).mockImplementation(async (ids) => { if (ids.includes('cQc')) throw new Error('down'); return names(ids); });
    await arrive(b);
    await waitFor(() => expect(toasts()[0]).toHaveTextContent("Pipewrench's post got a reply"));
    expect(toasts()[0]).toHaveTextContent('In who keeps splatting my posts, post #4.');
  });
});
