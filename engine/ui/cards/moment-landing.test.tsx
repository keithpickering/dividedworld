/**
 * "As it landed" plays the landing (docs/plans/2026-12-16-play-landing-plan.md, Task 7): a play's own moment draws the post as it stood before the play, then the card is thrown
 * (the post's landing host, `Landing.tsx`, over the moment's own store) and the play's effect is drawn from the moment the run has shut; a Reset plays it again; a moment
 * with a `source` ("As it was spun") has no play of its own to land and is drawn whole from the first frame. The framed watch, the sound and `Element.animate` are stood in for,
 * as `Landing.test.tsx` does; the cards are the engine's own test cards.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import type { Act, PlayMoment } from '../data/api.ts';
import { feelTokens } from '../glass/motion.ts';
import { buildWorld, testGlass, testInstance } from '../test-world.tsx';
import { CueProvider } from './Cue.tsx';
import { momentStore } from './Effects.tsx';
import { LensProvider } from './Lens.tsx';
import { MomentView } from './Moment.tsx';
import { landingBeats, LANDING_FRAMED_MS } from './landing-beats.ts';
import { landingsOf } from './landings.ts';
import type { CardPlay, CardUi, EffectProps } from './types.ts';

const sound = vi.hoisted(() => ({ play: vi.fn(() => Promise.resolve(null)), warm: vi.fn() }));
vi.mock('../audio/sound.ts', async (original) => ({ ...(await original<typeof import('../audio/sound.ts')>()), useSound: () => ({ play: sound.play }), useWarmSounds: sound.warm }));

const watched = vi.hoisted(() => ({ areas: [] as { area: Element; onChange: (framed: boolean) => void }[] }));
vi.mock('./framed.ts', () => ({
  watchFramed: (area: Element, onChange: (framed: boolean) => void) => {
    const w = { area, onChange };
    watched.areas.push(w);
    return () => { watched.areas = watched.areas.filter((x) => x !== w); };
  },
}));

const smear: CardRules = {
  key: 'smear', name: 'Smear', alignment: 'salty', rarity: 'common', stack: 3, playPrice: () => 0, validateConfig: (c: unknown) => ok(c),
  canApply: (t, e, _config, now) => landsOn({ key: 'smear' }, t, e, now),
};
const instance: Instance = { ...testInstance, cards: [smear] };
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const cards: CardUi[] = [{ key: 'smear', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'smear.', Effect: ({ children }: EffectProps) => <div data-kb-wrap="smear">{children}</div> }];
const landingUi = { throws: { sweet: 'throw-sweet', salty: 'throw-salty', back: 'throw-back' }, hits: { sweet: 'hit-sweet', salty: 'hit-salty', back: 'hit-back' } };

const at = (minutes: number) => new Date(Date.UTC(2026, 10, 3, 12, minutes)).toISOString();
const version: Act = { id: 'p1', character: 'c-author', kind: 'post', thread: 't1', targetActId: null, seq: 1, createdAt: at(0), payload: { body: 'then' }, currentPayload: { body: 'then' }, editedAt: null, shownEditedAt: null };
const played: Act = { id: 'k1', character: 'c-caster', kind: 'card', thread: 't1', targetActId: 'p1', seq: null, createdAt: at(1), payload: { card: 'smear', message: '', config: {}, layer: 1 }, currentPayload: { card: 'smear', message: '', config: {}, layer: 1 }, editedAt: null, shownEditedAt: null };
const moment: PlayMoment = { version, layers: [{ act: played, state: null }], above: [], recorded: true, at: at(1) };
const play: CardPlay = { id: 'k1', card: 'smear', layer: 1, caster: 'c-caster', message: '', config: {}, playedAt: at(1), post: 'p1' };

const BEATS = landingBeats('cover', feelTokens('smooth').pace);
let world: ReturnType<typeof buildWorld>;

function mount(source?: { spin: string }) {
  const kayfa = { api: world, instance, ui: { cards, glass: testGlass, landing: landingUi, copy: {} }, settings: instance.settings } as unknown as Kayfa;
  return render(
    <KayfaProvider value={kayfa}><LensProvider><CueProvider memory={null}>
      <article data-kb-post-row><div data-kb-content-area data-testid="area">
        <MomentView play={play} place="thread" nameOf={() => ''} onView={() => {}} bodyOf={() => <span>then</span>} back={() => {}} now={<span>now</span>} {...(source ? { source } : {})} />
      </div></article>
    </CueProvider></LensProvider></KayfaProvider>,
  );
}
const landings = () => landingsOf(momentStore(moment, instance.cards, cards));
const drawn = () => document.querySelector('[data-kb-wrap="smear"]') !== null;
const tick = (ms: number): void => { act(() => { vi.advanceTimersByTime(ms); }); };
/** The moment's content area is framed: the observer says so, and the host's wait for it to hold passes. */
function frame(): void {
  const w = watched.areas.at(-1);
  if (!w) throw new Error('no area is watched');
  act(() => { w.onChange(true); vi.advanceTimersByTime(LANDING_FRAMED_MS); });
}

beforeEach(() => {
  sound.play.mockClear();
  watched.areas = [];
  world = buildWorld({}, instance);
  Element.prototype.animate = function () { return { cancel: vi.fn(), finished: Promise.resolve() } as unknown as Animation; } as never;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (Element.prototype as { animate?: unknown }).animate;
});

describe('As it landed plays the landing', () => {
  test("a play's own moment draws without the play's effect first, and with it once the run has shut", async () => {
    vi.spyOn(world, 'playMoment').mockResolvedValue(moment);
    mount();
    await screen.findByRole('button', { name: 'Reset' });
    vi.useFakeTimers();
    expect(screen.getByText('then')).toBeInTheDocument();
    expect(drawn()).toBe(false);
    expect(landings().state('p1').withheld.has('k1')).toBe(true);
    frame();
    expect(landings().state('p1').run?.phase).toBe('flying');
    expect(drawn()).toBe(false);
    tick(BEATS.shutAt);
    expect(landings().state('p1').run?.phase).toBe('covered');
    expect(drawn()).toBe(true);
  });

  test('a moment with a source is drawn whole from the first frame, and no run starts', async () => {
    vi.spyOn(world, 'spinMoment').mockResolvedValue(moment);
    mount({ spin: 'spin-a' });
    await screen.findByRole('group', { name: /As it was spun/ });
    vi.useFakeTimers();
    expect(drawn()).toBe(true);
    frame();
    tick(BEATS.endsAt);
    expect(drawn()).toBe(true);
    expect(landings().state('p1').run).toBeNull();
    expect(landings().state('p1').withheld.size).toBe(0);
    expect(document.querySelector('.kb-landing-layer')).toBeNull();
  });

  test('Reset starts a second run, and the effect is withheld again until it has shut', async () => {
    vi.spyOn(world, 'playMoment').mockResolvedValue(moment);
    mount();
    const reset = await screen.findByRole('button', { name: 'Reset' });
    vi.useFakeTimers();
    frame();
    tick(BEATS.endsAt);
    tick(250);
    expect(landings().state('p1').run).toBeNull();
    expect(drawn()).toBe(true);
    act(() => { fireEvent.click(reset); });
    expect(drawn()).toBe(false);
    frame();
    expect(landings().state('p1').run?.phase).toBe('flying');
    expect(drawn()).toBe(false);
    tick(BEATS.shutAt);
    expect(drawn()).toBe(true);
  });
});

/*
 * The hung tag's place (`useRing`'s measure, Moment.tsx): jsdom has no layout, so the elements are given one. Each element's layout is read from its data attributes
 * (l: offsetLeft, t: offsetTop, w: offsetWidth, ct: clientTop; none is 0), and the tag, which the moment draws itself, is 10 tall. Every offsetParent is null, so
 * `layoutOffset` is the element's own offset.
 */
describe('the hung tag stands on the date, and stops short of the first thing to its right on the bar', () => {
  const readNum = (el: HTMLElement, key: string) => Number(el.dataset[key] ?? 0);
  const getters: [string, (el: HTMLElement) => number][] = [
    ['offsetLeft', (el) => readNum(el, 'l')], ['offsetTop', (el) => readNum(el, 't')], ['offsetWidth', (el) => readNum(el, 'w')],
    ['clientTop', (el) => readNum(el, 'ct')], ['clientLeft', () => 0], ['offsetHeight', (el) => (el.hasAttribute('data-kb-hung') ? 10 : readNum(el, 'h'))],
  ];
  const saved = getters.map(([name]) => [name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)] as const);
  beforeEach(() => {
    for (const [name, get] of getters) Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get(this: HTMLElement) { return get(this); } });
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', { configurable: true, get: () => null });
  });
  afterEach(() => {
    for (const [name, d] of saved) { if (d) Object.defineProperty(HTMLElement.prototype, name, d); else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name]; }
    delete (HTMLElement.prototype as unknown as Record<string, unknown>)['offsetParent'];
  });

  /* The post: a date bar (100 left, 400 wide) holding the date at 130 and the given items, then the body (40 down, a 1 px border) holding the moment. */
  async function hung(items: readonly { readonly l: number; readonly w: number }[]) {
    vi.spyOn(world, 'playMoment').mockResolvedValue(moment);
    const kayfa = { api: world, instance, ui: { cards, glass: testGlass, landing: landingUi, copy: {} }, settings: instance.settings } as unknown as Kayfa;
    render(
      <KayfaProvider value={kayfa}><LensProvider><CueProvider memory={null}>
        <article data-kb-post-row>
          <div className="kb-act-meta" data-l="100" data-w="400"><time data-l="130" data-w="60">then</time>{items.map((i) => <a key={i.l} href="#x" data-l={i.l} data-w={i.w}>x</a>)}</div>
          <div data-kb-content-area data-t="40" data-ct="1">
            <MomentView play={play} place="thread" nameOf={() => ''} onView={() => {}} bodyOf={() => <span>then</span>} back={() => {}} now={<span>now</span>} />
          </div>
        </article>
      </CueProvider></LensProvider></KayfaProvider>,
    );
    await screen.findByRole('button', { name: 'Reset' });
    return document.querySelector<HTMLElement>('.kb-moment-tag')!;
  }

  test('with nothing else on the bar: from the date, to the bar\'s right edge less the gap, its foot on the body\'s top edge', async () => {
    const tag = await hung([]);
    expect(tag).toHaveAttribute('data-kb-hung');
    expect(tag.style.left).toBe('130px');
    expect(tag.style.maxWidth).toBe('362px');
    expect(tag.style.top).toBe('31px');
  });

  test('with a mark right of the date: it stops a gap short of the mark', async () => {
    const tag = await hung([{ l: 300, w: 20 }]);
    expect(tag.style.left).toBe('130px');
    expect(tag.style.maxWidth).toBe('162px');
  });

  test('a mark left of the date, or one with no width, does not shorten it', async () => {
    const tag = await hung([{ l: 110, w: 10 }, { l: 300, w: 0 }]);
    expect(tag.style.maxWidth).toBe('362px');
  });
});
