/**
 * Time Machine's effect (Effect.tsx, docs/plans/2026-11-21-time-machine-design.md, section 4.6): the engine has already swapped in the rewound words, so the
 * effect draws them under tape: scanlines and a tracking line over the post's content area, a read-out of the point's date at its top right, and, the first
 * time a play is drawn on a page, a 600 ms rewind of streaks. jsdom has no layout, so the content area's box is stubbed.
 */
import { act, cleanup } from '@testing-library/react';
import { renderInWorld as render } from '../../../../../engine/ui/test-world.tsx';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ratio } from '../../../../../engine/ui/contrast.ts';
import { NO_INK } from '../../../../../engine/ui/cards/claims.ts';
import type { CardPlay, EffectProps } from '../../../../../engine/ui/cards/types.ts';
import type { Act } from '../../../../../engine/ui/data/api.ts';
import { TimeMachineEffect, STREAK_MS } from '../../time-machine/Effect.tsx';
import { readOut } from '../../time-machine/readout.ts';
import { ui } from './ui.ts';
import { timeMachine } from '../../../cards/time-machine.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const sheet = readFileSync(path.resolve(here, '../../time-machine/time-machine.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
const rule = (selector: string): string => new RegExp(`${selector.replace(/[.[\]]/gu, '\\$&')}\\s*\\{([^}]*)\\}`, 'u').exec(sheet)?.[1] ?? '';

const post = { id: 'p1', character: 'c1', kind: 'post', thread: 't1', targetActId: null, seq: 1, createdAt: '2026-11-14T12:00:00Z', payload: { body: 'hi' }, currentPayload: { body: 'hi' }, editedAt: null, shownEditedAt: null } as unknown as Act;
const POINT = '2026-11-14T21:02:00.000Z';
let n = 0;
const play = (extra: Partial<CardPlay> = {}): CardPlay => ({ id: `tm${++n}`, card: 'time-machine', layer: 1, caster: 'c2', message: '', config: { to: 'v1' }, playedAt: '2026-11-20T12:00:00Z', post: 'p1', rewindAt: POINT, ...extra });
const props = (plays: CardPlay[], extra: Partial<EffectProps> = {}): EffectProps => ({
  post, plays, states: {}, released: new Set(), written: new Map(), reader: { author: false, caster: false }, place: 'thread', reach: 'post', still: false, moment: null,
  show: () => {}, obscure: () => {}, settling: () => {}, followed: () => {}, ink: NO_INK, holdScreen: () => {}, marks: null, save: vi.fn(), release: vi.fn(), nameOf: () => 'Spritey', give: async () => ({ ok: false, error: 'no' }), moreGifts: async () => {}, wallet: null,
  children: <p data-kb-words>Old words.</p>, ...extra,
} as EffectProps);
/** The date as the reader's own time zone writes it, worked out here from the local getters and not the effect's formatter. */
const expected = (iso: string): string => {
  const d = new Date(iso);
  const hour = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12;
  return `${['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][d.getMonth()]} ${d.getDate()} ${hour}:${String(d.getMinutes()).padStart(2, '0')}${d.getHours() < 12 ? 'AM' : 'PM'}`;
};

/** Mounts the effect so a test can hand it other props later (a render in the world has no rerender of its own). */
let hand: (p: EffectProps) => void = () => {};
function mount(first: EffectProps) {
  function Holder() { const [p, set] = useState(first); hand = set; return <TimeMachineEffect {...p} />; }
  return render(<Holder />);
}
const host = () => document.querySelector<HTMLElement>('.dw-tm')!;
const layer = () => document.querySelector<HTMLElement>('.dw-tm-layer')!;
const streaks = () => document.querySelectorAll('[data-tm-streak]');

beforeEach(() => {
  vi.useFakeTimers();
  document.documentElement.removeAttribute('data-kb-motion');
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const area = this.hasAttribute('data-kb-content-area');
    return { x: 0, y: 0, left: area ? 10 : 0, top: area ? 20 : 0, right: 0, bottom: 0, width: area ? 300 : 280, height: area ? 140 : 120, toJSON: () => ({}) };
  });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.hasAttribute('data-kb-content-area') ? 300 : 0; });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.hasAttribute('data-kb-content-area') ? 140 : 0; });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); document.documentElement.removeAttribute('data-kb-motion'); });

describe('the effect', () => {
  test('in the pinned zone (America/Los_Angeles) the words are literal', () => {
    expect(process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('America/Los_Angeles');
    expect(readOut(POINT)).toBe('NOV 14 1:02PM');
    render(<TimeMachineEffect {...props([play()])} />);
    act(() => { vi.advanceTimersByTime(STREAK_MS + 1); });
    expect(document.querySelector('.dw-tm-readout')!.textContent).toBe('PLAYNOV 14 1:02PM');
    expect(document.querySelector('.kb-visually-hidden')!.textContent).toBe('Showing this post as it was on NOV 14 1:02PM');
    expect(ui.logPlay!({ to: 'v1' }, { rewindsTo: POINT })).toBe('That post shows as it was on Nov 14, 1:02 PM until it ends.');
  });

  test('it draws the post\'s words, the read-out with the point\'s date, and the hidden label', () => {
    render(<TimeMachineEffect {...props([play()])} />);
    expect(host().textContent).toContain('Old words.');
    expect(readOut(POINT)).toBe(expected(POINT));
    act(() => { vi.advanceTimersByTime(STREAK_MS + 1); });
    const out = document.querySelector('.dw-tm-readout')!;
    expect(out.getAttribute('aria-hidden')).toBe('true');
    expect(out.textContent).toBe(`PLAY${expected(POINT)}`);
    expect(out.querySelector('svg[aria-hidden="true"]'), 'the arrow is a drawn mark').not.toBeNull();
    const label = document.querySelector('.kb-visually-hidden')!;
    expect(label.textContent).toBe(`Showing this post as it was on ${expected(POINT)}`);
    expect(label.closest('[aria-hidden="true"]'), 'the label is for assistive technology, so it is not inside what is hidden from it').toBeNull();
  });

  test('the date reads 12-hour in uppercase: midnight and noon', () => {
    const at = (h: number) => new Date(2026, 10, 3, h, 5).toISOString();
    expect([readOut(at(0)), readOut(at(12)), readOut(at(13))]).toEqual(['NOV 3 12:05AM', 'NOV 3 12:05PM', 'NOV 3 1:05PM']);
  });

  test('a play with no point draws the words and no read-out and no label', () => {
    render(<TimeMachineEffect {...props([play({ rewindAt: undefined })])} />);
    expect(host().textContent).toContain('Old words.');
    expect(document.querySelector('.dw-tm-readout')).toBeNull();
    expect(document.querySelector('.kb-visually-hidden')).toBeNull();
  });

  test('with no plays it draws only the words', () => {
    render(<TimeMachineEffect {...props([])} />);
    expect(document.querySelector('.dw-tm')).toBeNull();
    expect(document.body.textContent).toContain('Old words.');
  });
});

describe('a play that is over', () => {
  /* The engine's clock (the fake's `clock`), which is not Date.now: a play's end is judged by it, as the engine judges its own. */
  const at = (fake: { clock: { now(): number } }, ms: number) => new Date(fake.clock.now() + ms).toISOString();
  const world = () => mount(props([])).fake;
  const draw = (fake: ReturnType<typeof world>, ...plays: CardPlay[]) => { act(() => { hand(props(plays)); }); void fake; };
  test('one whose time is up by the engine\'s clock draws the words and no tape, no read-out and no label', () => {
    const fake = world();
    draw(fake, play({ ends: at(fake, -1000) }));
    expect(document.body.textContent).toContain('Old words.');
    expect(document.querySelector('.dw-tm-layer')).toBeNull();
    expect(document.querySelector('.dw-tm-readout')).toBeNull();
    expect(document.querySelector('.kb-visually-hidden')).toBeNull();
  });
  test('one an admin ended draws none', () => {
    const fake = world();
    draw(fake, play({ ends: at(fake, 60_000), reversed: true }));
    expect(document.querySelector('.dw-tm-layer')).toBeNull();
  });
  test('a live one draws, and is gone when its time comes', () => {
    const fake = world();
    draw(fake, play({ ends: at(fake, 5000) }));
    expect(document.querySelector('.dw-tm-layer')).not.toBeNull();
    act(() => { fake.clock.advance(6000); vi.advanceTimersByTime(6000); });
    expect(document.querySelector('.dw-tm-layer')).toBeNull();
    expect(document.body.textContent).toContain('Old words.');
  });
  test('with two held it draws the latest played that is still up, as the engine rewinds with it', () => {
    const fake = world();
    const older = play({ ends: at(fake, 60_000), rewindAt: '2026-11-10T20:00:00.000Z', playedAt: at(fake, -5000) });
    const newer = play({ ends: at(fake, 60_000), rewindAt: POINT, playedAt: at(fake, -1000) });
    draw(fake, older, newer);
    act(() => { vi.advanceTimersByTime(STREAK_MS + 1); });
    expect(document.querySelector('.dw-tm-readout')!.textContent).toContain(readOut(POINT));
    draw(fake, older, { ...newer, reversed: true });
    act(() => { vi.advanceTimersByTime(STREAK_MS + 1); });
    expect(document.querySelector('.dw-tm-readout')!.textContent).toContain(readOut('2026-11-10T20:00:00.000Z'));
  });
});

describe('the rewind', () => {
  test('the first draw of a play streaks for 600 ms; drawn again on the same page it does not', () => {
    const p = play();
    render(<TimeMachineEffect {...props([p])} />);
    expect(STREAK_MS).toBe(600);
    expect(streaks().length).toBeGreaterThan(0);
    act(() => { vi.advanceTimersByTime(599); });
    expect(streaks().length).toBeGreaterThan(0);
    act(() => { vi.advanceTimersByTime(2); });
    expect(streaks().length).toBe(0);
    cleanup();
    render(<TimeMachineEffect {...props([p])} />);
    expect(streaks().length, 'once per play per page load').toBe(0);
  });

  test('every streak crosses the whole area and is done within the 600 ms the rewind is held', () => {
    render(<TimeMachineEffect {...props([play()])} />);
    expect(layer().style.getPropertyValue('--dw-tm-w'), 'the area\'s width, which the streaks travel').toBe('280px');
    expect(sheet).toMatch(/translateX\(calc\(-1 \* \(var\(--dw-tm-w[^)]*\) \+ 100%\)\)\)/u);
    for (const s of streaks() as NodeListOf<HTMLElement>) expect(parseFloat(s.style.animationDelay) + parseFloat(s.style.animationDuration), 'delay plus duration').toBeLessThanOrEqual(STREAK_MS);
  });

  test('a newer rewind becoming the latest play streaks on its own first draw', () => {
    const first = play(), newer = play();
    mount(props([first]));
    act(() => { vi.advanceTimersByTime(STREAK_MS + 1); });
    expect(streaks().length).toBe(0);
    act(() => { hand(props([first, newer])); });
    expect(streaks().length).toBeGreaterThan(0);
  });

  test('while the rewind runs the read-out says REW with no date, then PLAY with the date', () => {
    render(<TimeMachineEffect {...props([play()])} />);
    expect(document.querySelector('.dw-tm-readout')!.textContent).toBe('REW');
    expect(document.querySelectorAll('.dw-tm-osd').length, 'one box, no date').toBe(1);
    expect(document.querySelectorAll('.dw-tm-readout svg polygon').length, 'rew is two left triangles').toBe(2);
    act(() => { vi.advanceTimersByTime(STREAK_MS + 1); });
    expect(document.querySelector('.dw-tm-readout')!.textContent).toBe(`PLAY${expected(POINT)}`);
    expect(document.querySelectorAll('.dw-tm-osd').length, 'the arrow and word, and the date').toBe(2);
    expect(document.querySelectorAll('.dw-tm-readout svg polygon').length, 'play is one right triangle').toBe(1);
    expect(document.querySelector('.kb-visually-hidden')!.textContent, 'the label is the same throughout').toBe(`Showing this post as it was on ${expected(POINT)}`);
  });

  test('a moment, a History row and a play already seen say PLAY with the date from the start', () => {
    render(<TimeMachineEffect {...props([play()], { moment: { at: Date.parse('2026-11-21T00:00:00Z') } })} />);
    expect(document.querySelector('.dw-tm-readout')!.textContent).toBe(`PLAY${expected(POINT)}`);
    cleanup();
    render(<TimeMachineEffect {...props([play()], { still: true })} />);
    expect(document.querySelector('.dw-tm-readout')!.textContent).toBe(`PLAY${expected(POINT)}`);
    cleanup();
    const p = play();
    render(<TimeMachineEffect {...props([p])} />);
    act(() => { vi.advanceTimersByTime(STREAK_MS + 1); });
    cleanup();
    render(<TimeMachineEffect {...props([p])} />);
    expect(document.querySelector('.dw-tm-readout')!.textContent).toBe(`PLAY${expected(POINT)}`);
  });

  test('under reduced motion there is no streak and no band, and the read-out says PLAY from the start', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    render(<TimeMachineEffect {...props([play()])} />);
    expect(streaks().length).toBe(0);
    expect(document.querySelector('.dw-tm-track'), 'the band is not rendered').toBeNull();
    expect(document.querySelector('.dw-tm-readout')!.textContent).toBe(`PLAY${expected(POINT)}`);
    expect(document.querySelector('.dw-tm-foot'), 'the foot and the snow stay, held still by the stylesheet').not.toBeNull();
    expect(document.querySelector('.dw-tm-snow')).not.toBeNull();
    /* The sheet holds the foot and the snow still in both ways: the device's setting (inside the media query) and the player's own override. Each is read as a rule whose body says `animation: none`. */
    const media = sheet.slice(sheet.indexOf('@media (prefers-reduced-motion: reduce)'));
    const inMedia = media.slice(media.indexOf('{') + 1, media.indexOf('\n}'));
    const held = (text: string, lead: RegExp) => {
      const m = new RegExp(`${lead.source}[^{}]*\\.dw-tm-foot[^{}]*\\.dw-tm-snow[^{}]*\\{([^{}]*)\\}`, 'u').exec(text);
      return m === null ? null : m[1]!;
    };
    expect(sheet, 'the device setting is a media query').toMatch(/@media \(prefers-reduced-motion: reduce\)/u);
    expect(held(inMedia, /:root:not\(\[data-kb-motion='full'\]\)/u), 'the media query holds the foot and the snow').toMatch(/animation:\s*none\s*;/u);
    expect(held(sheet.replace(media.slice(0, media.indexOf('\n}') + 2), ''), /:root\[data-kb-motion='reduce'\]/u), 'the override holds the foot and the snow').toMatch(/animation:\s*none\s*;/u);
  });

  test('the seven streaks are strips of the noise band', () => {
    render(<TimeMachineEffect {...props([play()])} />);
    expect(streaks().length).toBe(7);
    expect(rule('.dw-tm-streak')).toMatch(/noise-band\.webp/u);
  });

  test('with motion allowed the band drifts for 9 s, wrapping, and shivers in 3 steps', () => {
    render(<TimeMachineEffect {...props([play()])} />);
    expect(document.querySelector('.dw-tm-track')).not.toBeNull();
    expect(rule('.dw-tm-track')).toMatch(/animation:\s*dw-tm-drift 9s linear infinite,\s*dw-tm-shiver 240ms steps\(3\) infinite/u);
    expect(rule('.dw-tm-track')).toMatch(/noise-band\.webp/u);
  });

  test('a moment and a History row draw no streak', () => {
    render(<TimeMachineEffect {...props([play()], { moment: { at: Date.parse('2026-11-21T00:00:00Z') } })} />);
    expect(streaks().length).toBe(0);
    cleanup();
    render(<TimeMachineEffect {...props([play()], { still: true })} />);
    expect(streaks().length).toBe(0);
  });
});

describe('where it is drawn', () => {
  test('the layer fills the content area border to border, in a thread and in the ORIGIN box, whatever the post\'s padding', () => {
    for (const cls of ['kb-act-main', 'kb-origin-area']) {
      const { unmount } = render(<div className={cls} data-kb-content-area style={{ padding: '12px' }}><TimeMachineEffect {...props([play()])} /></div>);
      const l = layer();
      const area = document.querySelector<HTMLElement>('[data-kb-content-area]')!;
      const band = l.closest<HTMLElement>('[data-kb-band="screen"]');
      expect(band?.parentElement, `${cls}: the tape is in the area's screen band`).toBe(area);
      expect(l.closest('[data-kb-band-slot]')?.getAttribute('data-kb-play'), cls).toMatch(/^tm\d+$/u);
      expect([l.style.left, l.style.top, l.style.width, l.style.height], `${cls}: from the slot's corner, the area's size`).toEqual(['0px', '0px', '300px', '140px']);
      expect(l.hasAttribute('data-kb-effect-ink'), 'the band orders it, not the thread\'s ink lift').toBe(false);
      expect(host().getAttribute('style') ?? '', 'the effect\'s own box adds no margin or padding').not.toMatch(/margin|padding/u);
      unmount();
    }
  });

  test('with no content area the tape is in a screen band of the effect\'s own box', () => {
    render(<TimeMachineEffect {...props([play()])} />);
    expect(layer().closest('[data-kb-band="screen"]')?.parentElement).toBe(host());
  });

  test('when the area resizes the layer and the streaks\' travel are placed again', () => {
    const fires: (() => void)[] = [];
    const seen: Element[] = [];
    vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { fires.push(cb); } observe(el: Element) { seen.push(el); } unobserve() {} disconnect() {} });
    render(<div className="kb-act-main" data-kb-content-area><TimeMachineEffect {...props([play()])} /></div>);
    expect(seen.some((e) => e.hasAttribute('data-kb-content-area')), 'the area is watched').toBe(true);
    expect(layer().style.height).toBe('140px');
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.hasAttribute('data-kb-content-area') ? 220 : 0; });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.hasAttribute('data-kb-content-area') ? 410 : 0; });
    act(() => { for (const f of fires) f(); });
    expect([layer().style.height, layer().style.width, layer().style.getPropertyValue('--dw-tm-w')]).toEqual(['220px', '410px', '410px']);
    vi.unstubAllGlobals();
  });

  describe('the strip above the words follows the read-out', () => {
    type Seen = { cb: () => void; seen: Element[]; off: boolean };
    let observers: Seen[] = [];
    let readout = { height: 20, top: 6 };
    const isReadout = (e: unknown): boolean => e instanceof HTMLElement && e.classList.contains('dw-tm-readout');
    /** Fires the read-out's own observer (the area's observer also re-measures the strip, so it would hide a read-out observer that does nothing). */
    const fireLive = () => act(() => { for (const o of observers) if (o.seen.some(isReadout) && !o.off) o.cb(); });
    const ownOf = (name: 'offsetHeight' | 'offsetTop') => Object.getOwnPropertyDescriptor(HTMLElement.prototype, name);
    let saved: [PropertyDescriptor | undefined, PropertyDescriptor | undefined] = [undefined, undefined];
    beforeEach(() => {
      observers = [];
      readout = { height: 20, top: 6 };
      saved = [ownOf('offsetHeight'), ownOf('offsetTop')];
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get(this: HTMLElement) { return isReadout(this) ? readout.height : 0; } });
      Object.defineProperty(HTMLElement.prototype, 'offsetTop', { configurable: true, get(this: HTMLElement) { return isReadout(this) ? readout.top : 0; } });
      vi.stubGlobal('ResizeObserver', class {
        rec: Seen = { cb: () => {}, seen: [], off: false };
        constructor(cb: () => void) { this.rec.cb = cb; observers.push(this.rec); }
        observe(el: Element) { this.rec.seen.push(el); }
        unobserve() {}
        disconnect() { this.rec.off = true; }
      });
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      for (const [name, d] of [['offsetHeight', saved[0]], ['offsetTop', saved[1]]] as const) {
        if (d) Object.defineProperty(HTMLElement.prototype, name, d); else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
      }
    });

    test('when the read-out grows the strip grows with it, as the observer reports it', () => {
      mount(props([play()]));
      expect(host().style.getPropertyValue('--dw-tm-strip')).toBe('26px');
      expect(observers.some((o) => o.seen.some(isReadout)), 'the read-out is watched').toBe(true);
      readout = { height: 46, top: 6 };
      fireLive();
      expect(host().style.getPropertyValue('--dw-tm-strip')).toBe('52px');
    });

    describe('where another card has made room for itself above the words', () => {
      /* A card that needs room above the words grows the area's own top padding inline, from the 8 px the sheet gives it. */
      const area = () => document.querySelector<HTMLElement>('[data-kb-content-area]')!;
      const inArea = (room: string) => render(<div data-kb-content-area style={{ paddingTop: room }}><TimeMachineEffect {...props([play()])} /></div>);
      const top = () => layer().style.getPropertyValue('--dw-tm-top');
      const strip = () => host().style.getPropertyValue('--dw-tm-strip');
      /** Fires every observer that watches `el`. */
      const fire = (el: Element) => act(() => { for (const o of observers) if (o.seen.includes(el) && !o.off) o.cb(); });

      test('the read-out stands below that room, and the strip holds it with no more room than before', () => {
        inArea('80px');
        readout = { height: 20, top: 80 };
        fire(area());
        expect(top()).toBe('80px');
        expect(strip()).toBe('26px');
        readout = { height: 46, top: 80 };
        fireLive();
        expect(strip()).toBe('52px');
      });

      test('it goes back to the top as the room is given up, and follows it as it changes', () => {
        inArea('80px');
        expect(top()).toBe('80px');
        area().style.paddingTop = '60px';
        /* The area's padding can change with no change to its content box, so the slot, which is as large as the padding box, is watched too. */
        fire(layer().parentElement!);
        expect(top()).toBe('60px');
        area().style.paddingTop = '';
        fire(area());
        expect(top()).toBe('');
        readout = { height: 20, top: 6 };
        fireLive();
        expect(strip()).toBe('26px');
      });
    });

    test('once the effect is gone the read-out is no longer watched', () => {
      const { unmount } = mount(props([play()]));
      const mine = observers.filter((o) => o.seen.some(isReadout));
      expect(mine.length).toBeGreaterThan(0);
      expect(mine.every((o) => !o.off)).toBe(true);
      unmount();
      expect(mine.every((o) => o.off), 'every observer of the read-out is disconnected').toBe(true);
    });
  });

  test('with no content area above it the layer is the effect\'s own box, from its top-left', () => {
    render(<TimeMachineEffect {...props([play()])} />);
    const l = layer();
    expect([l.style.left, l.style.top, l.style.width, l.style.height]).toEqual(['0px', '0px', '280px', '120px']);
  });

  test('every layer takes no pointer, so a link or spoiler in the words stays pressable', () => {
    expect(rule('.dw-tm-layer')).toMatch(/position:\s*absolute/u);
    expect(rule('.dw-tm-layer')).toMatch(/pointer-events:\s*none/u);
    expect(rule('.dw-tm-layer')).toMatch(/overflow:\s*hidden/u);
    expect(rule('.dw-tm-layer')).not.toMatch(/margin/u);
    for (const cls of ['.dw-tm-scan', '.dw-tm-track', '.dw-tm-foot', '.dw-tm-snow', '.dw-tm-readout', '.dw-tm-streaks']) expect(rule(cls), cls).toMatch(/pointer-events:\s*none/u);
  });
});

describe('the look', () => {
  test('the tape is the design\'s: a strip above the words, a 28 px band, a 9 px foot, the snow at 128 px', () => {
    expect(rule('.dw-tm-scan')).toContain('repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.05) 0 1px, transparent 1px 3px)');
    expect(rule('.dw-tm')).toMatch(/padding-top:\s*var\(--dw-tm-strip, 26px\)/u);
    expect(rule('.dw-tm')).toMatch(/padding-bottom:\s*6px/u);
    expect(rule('.dw-tm-track')).toMatch(/height:\s*28px/u);
    expect(rule('.dw-tm-foot')).toMatch(/height:\s*9px/u);
    expect(rule('.dw-tm-foot')).toMatch(/animation:[^;]*steps\(4\)/u);
    expect(rule('.dw-tm-snow')).toMatch(/background-size:\s*128px/u);
    expect(rule('.dw-tm-snow')).toMatch(/animation:[^;]*500ms steps\(4\)/u);
    expect(sheet).not.toMatch(/mix-blend-mode/u);
  });

  test('the read-out is white 16px Silkscreen on black, at the top right, with monospace behind it, and wraps within the area', () => {
    expect(sheet).toMatch(/@font-face\s*\{[^}]*font-family:\s*'DW Tape'[^}]*Silkscreen-Regular\.woff2[^}]*font-display:\s*block/u);
    const out = rule('.dw-tm-readout');
    expect(out).toMatch(/top:\s*var\(--dw-tm-top, 6px\)/u);
    expect(out).toMatch(/right:\s*var\(--dw-tm-right, 8px\)/u);
    expect(out).toMatch(/flex-wrap:\s*wrap/u);
    expect(out).toMatch(/max-width:/u);
    const box = rule('.dw-tm-osd');
    expect(box).toMatch(/background:\s*#000/u);
    expect(box).toMatch(/color:\s*#fff/u);
    expect(box).toMatch(/font:\s*16px\s*'DW Tape',\s*monospace/u);
    expect(ratio('#ffffff', '#000000')).toBeGreaterThanOrEqual(4.5);
  });
});

describe('the card\'s screen entry', () => {
  test('its words', () => {
    expect(ui.key).toBe('time-machine');
    expect(ui.art.tagline).toBe('Go back to better days.');
    expect((ui.summary as () => string)()).toBe('For 3 days, shows a post as it was at a chosen point. No card rare or lower can be played on it.');
    expect(ui.status).toBe('Showing an earlier moment');
    expect(ui.Effect).toBeDefined();
  });

  test('the effect and the summary read their numbers from the rules: a changed lasts or upTo changes them', () => {
    const words = (upTo: string) => `Shows the post as it was at an earlier moment you pick: its words, and every card on it as it looked then. Nothing you clean is saved. While this card is active, no card ${upTo} or lower can be played on it.`;
    expect(ui.effect({} as never)).toBe(words('rare'));
    const summary = (lasts: string, upTo: string) => `For ${lasts}, shows a post as it was at a chosen point. No card ${upTo} or lower can be played on it.`;
    const was = { lasts: timeMachine.lasts, rewind: timeMachine.rewind };
    try {
      (timeMachine as { lasts: unknown }).lasts = { unit: 'day', count: 5 };
      (timeMachine as { rewind: unknown }).rewind = { upTo: 'legendary' };
      expect(ui.effect({} as never)).toBe(words('legendary'));
      expect((ui.summary as () => string)()).toBe(summary('5 days', 'legendary'));
    } finally { Object.assign(timeMachine, was); }
  });

  test('its log line names the date from what the play recorded, or says nothing without it', () => {
    expect(ui.logPlay!({ to: 'v1' }, { rewindsTo: POINT })).toBe(`That post shows as it was on ${new Date(POINT).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} until it ends.`);
    expect(ui.logPlay!({ to: 'v1' }, {})).toBeUndefined();
  });
});
