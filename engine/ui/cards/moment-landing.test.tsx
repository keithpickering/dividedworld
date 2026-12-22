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
import { CoveredCtx } from '../thread/cover.tsx';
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
/** A card that draws its own arrival (`CardUi.entrance`): what its effect was given of the landing, each distinct answer in order. */
const enters: CardRules = { ...smear, key: 'enters', name: 'Enters', canApply: (t, e, _config, now) => landsOn({ key: 'enters' }, t, e, now) };
const given: (string | undefined)[] = [];
const Entering = ({ landing, children }: EffectProps) => {
  const now = landing ? `${landing.play}:${landing.phase}` : undefined;
  if (given.length === 0 || given.at(-1) !== now) given.push(now);
  return <div data-kb-wrap="enters">{children}</div>;
};
const instance: Instance = { ...testInstance, cards: [smear, enters] };
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const cards: CardUi[] = [{ key: 'smear', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'smear.', Effect: ({ children }: EffectProps) => <div data-kb-wrap="smear">{children}</div> },
  { key: 'enters', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'enters.', entrance: true, Effect: Entering }];
const landingUi = { throws: { sweet: 'throw-sweet', salty: 'throw-salty', back: 'throw-back' }, hits: { sweet: 'hit-sweet', salty: 'hit-salty', back: 'hit-back' } };

const at = (minutes: number) => new Date(Date.UTC(2026, 10, 3, 12, minutes)).toISOString();
const version: Act = { id: 'p1', character: 'c-author', kind: 'post', thread: 't1', targetActId: null, seq: 1, createdAt: at(0), payload: { body: 'then' }, currentPayload: { body: 'then' }, editedAt: null, shownEditedAt: null };
const played: Act = { id: 'k1', character: 'c-caster', kind: 'card', thread: 't1', targetActId: 'p1', seq: null, createdAt: at(1), payload: { card: 'smear', message: '', config: {}, layer: 1 }, currentPayload: { card: 'smear', message: '', config: {}, layer: 1 }, editedAt: null, shownEditedAt: null };
const moment: PlayMoment = { version, layers: [{ act: played, state: null }], above: [], recorded: true, at: at(1) };
const play: CardPlay = { id: 'k1', card: 'smear', layer: 1, caster: 'c-caster', message: '', config: {}, playedAt: at(1), post: 'p1' };

const BEATS = landingBeats('cover', feelTokens('smooth').pace);
let world: ReturnType<typeof buildWorld>;

/** The same moment of a play of the card that draws its own arrival. */
const enteredAct: Act = { ...played, payload: { ...played.payload, card: 'enters' }, currentPayload: { ...played.payload, card: 'enters' } };
const enteredMoment: PlayMoment = { ...moment, layers: [{ act: enteredAct, state: null }] };
const enteredPlay: CardPlay = { ...play, card: 'enters' };

function mount(source?: { spin: string }, of: CardPlay = play, covered = false) {
  const kayfa = { api: world, instance, ui: { cards, glass: testGlass, landing: landingUi, copy: {} }, settings: instance.settings } as unknown as Kayfa;
  return render(
    <KayfaProvider value={kayfa}><LensProvider><CueProvider memory={null}><CoveredCtx.Provider value={covered}>
      <article data-kb-post-row><div data-kb-content-area data-testid="area">
        <MomentView play={of} place="thread" nameOf={() => ''} onView={() => {}} bodyOf={() => <span>then</span>} back={() => {}} now={<span>now</span>} {...(source ? { source } : {})} />
      </div></article>
    </CoveredCtx.Provider></CueProvider></LensProvider></KayfaProvider>,
  );
}
const landings = (of: PlayMoment = moment) => landingsOf(momentStore(of, instance.cards, cards));
const drawn = () => document.querySelector('[data-kb-wrap="smear"]') !== null;
const tick = (ms: number): void => { act(() => { vi.advanceTimersByTime(ms); }); };
/** The moment's content area is framed: the observer says so, and the host's wait for it to hold passes. */
function frame(): void {
  const w = watched.areas.at(-1);
  if (!w) throw new Error('no area is watched');
  act(() => { w.onChange(true); vi.advanceTimersByTime(LANDING_FRAMED_MS); });
}

beforeEach(() => {
  given.length = 0;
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

  test('an effect that draws its own arrival is given the run at covered and at opened, as on a live post, and nothing after', async () => {
    vi.spyOn(world, 'playMoment').mockResolvedValue(enteredMoment);
    mount(undefined, enteredPlay);
    await screen.findByRole('button', { name: 'Reset' });
    vi.useFakeTimers();
    frame();
    expect(given, 'withheld while the card flies').toEqual([]);
    tick(BEATS.shutAt);
    expect(given).toEqual(['k1:covered']);
    tick(BEATS.endsAt - BEATS.shutAt);
    expect(landings(enteredMoment).state('p1').run?.phase).toBe('opened');
    tick(250);
    expect(given).toEqual(['k1:covered', 'k1:opened', undefined]);
  });

  test("an effect that draws its own arrival in a moment with a source is given no landing", async () => {
    vi.spyOn(world, 'spinMoment').mockResolvedValue(enteredMoment);
    mount({ spin: 'spin-a' }, enteredPlay);
    await screen.findByRole('group', { name: /As it was spun/ });
    vi.useFakeTimers();
    frame();
    tick(BEATS.endsAt);
    expect(given).toEqual([undefined]);
  });

  test("a beat that comes under the moment's shut cover is not given then", async () => {
    vi.spyOn(world, 'playMoment').mockResolvedValue(enteredMoment);
    mount(undefined, enteredPlay, true);
    await screen.findByRole('button', { name: 'Reset' });
    vi.useFakeTimers();
    frame();
    tick(BEATS.shutAt);
    tick(BEATS.endsAt - BEATS.shutAt);
    expect(landings(enteredMoment).state('p1').run?.phase).toBe('opened');
    tick(250);
    expect(given).toEqual(['k1:covered', undefined]);
  });
});
