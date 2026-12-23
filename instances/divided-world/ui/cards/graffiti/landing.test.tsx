/**
 * Graffiti's landing (docs/plans/2026-12-23-graffiti-spray-on-design.md): its own drawing arrives at the end of it, so the cover opens on time and the wall goes on in view,
 * without waiting for the wall to settle. The host is the engine's real one (`Landing.tsx`) and the card's screen entry the real one; the store is driven by hand and the
 * sound, the framed watch and `Element.animate` are stood in for, as in the engine's own Landing.test.tsx.
 */
import { act, cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { KayfaProvider, type Kayfa } from '../../../../../engine/ui/context.tsx';
import type { Act } from '../../../../../engine/ui/data/api.ts';
import { feelTokens } from '../../../../../engine/ui/glass/motion.ts';
import { Landing } from '../../../../../engine/ui/cards/Landing.tsx';
import { landingBeats, LANDING_FRAMED_MS } from '../../../../../engine/ui/cards/landing-beats.ts';
import { landingsOf } from '../../../../../engine/ui/cards/landings.ts';
import { createPlays } from '../../../../../engine/ui/cards/plays.ts';
import { createSettling } from '../../../../../engine/ui/cards/settling.ts';
import { buildWorld, testGlass, testInstance } from '../../../../../engine/ui/test-world.tsx';
import { ShutCardsCtx } from '../../../../../engine/ui/thread/cover.tsx';
import { landsOn, ok, type CardRules } from '../../../../../engine/rules/cards.ts';
import type { Instance } from '../../../../../engine/rules/types.ts';
import { ui as graffiti } from './ui.ts';

vi.mock('../../../../../engine/ui/audio/sound.ts', async (original) => ({ ...(await original<typeof import('../../../../../engine/ui/audio/sound.ts')>()), useSound: () => ({ play: () => Promise.resolve(null) }), useWarmSounds: () => undefined }));
const framed = vi.hoisted(() => ({ onChange: null as ((framed: boolean) => void) | null }));
vi.mock('../../../../../engine/ui/cards/framed.ts', () => ({ watchFramed: (_area: Element, onChange: (framed: boolean) => void) => { framed.onChange = onChange; return () => {}; } }));

const rules: CardRules = {
  key: 'graffiti', name: 'graffiti', alignment: 'sweet', rarity: 'common', reaches: ['post'], stack: 3, playPrice: () => 0, validateConfig: (c: unknown) => ok(c), lasts: { unit: 'day', count: 1 },
  canApply: (t, e, _config, now) => landsOn({ key: 'graffiti', reaches: ['post'] }, t, e, now),
};
const instance: Instance = { ...testInstance, cards: [rules] };
const POST: Act = { id: 'p1', character: 'c1', kind: 'post', thread: 't1', targetActId: null, seq: 1, createdAt: '2026-10-29T12:00:00.000Z', payload: { body: 'hi' }, currentPayload: { body: 'hi' }, editedAt: null, shownEditedAt: null };
const PLAY: Act = { id: 'x1', character: 'c9', kind: 'card', thread: 't1', targetActId: 'p1', seq: null, createdAt: '2026-10-29T12:00:01.000Z', payload: { card: 'graffiti', layer: 1, message: '', config: {} }, currentPayload: {}, editedAt: null, shownEditedAt: null };
const landingUi = { throws: { sweet: 'throw-sweet', salty: 'throw-salty', back: 'throw-back' }, hits: { sweet: 'hit-sweet', salty: 'hit-salty', back: 'hit-back' } };

beforeEach(() => {
  vi.useFakeTimers();
  framed.onChange = null;
  Element.prototype.animate = (() => ({ cancel: () => {}, effect: { setKeyframes: () => {} }, finished: Promise.resolve() })) as never;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete (Element.prototype as { animate?: unknown }).animate;
});

test('the cover opens on its beat while the wall has not settled', () => {
  const plays = createPlays();
  const settles = createSettling();
  const kayfa = { api: buildWorld({}, instance), instance, ui: { cards: [graffiti], glass: testGlass, landing: landingUi, copy: {}, rowOrder: [] }, settings: instance.settings } as unknown as Kayfa;
  function Stage() {
    const seat = useRef<HTMLElement | null>(null);
    return (
      <ShutCardsCtx.Provider value={[]}>
        <div data-kb-post-row>
          <div data-kb-content-area><div ref={(el) => { seat.current = el; }} /><Landing plays={plays} post={POST} seat={seat} settles={settles} /></div>
        </div>
      </ShutCardsCtx.Provider>
    );
  }
  render(<KayfaProvider value={kayfa}><Stage /></KayfaProvider>);
  act(() => { framed.onChange!(true); vi.advanceTimersByTime(LANDING_FRAMED_MS); });
  act(() => { plays.add([PLAY], { arrived: true }); });
  /* The wall says it is busy, as it would with a drawing still to go on. */
  settles.set('graffiti', true);
  act(() => { vi.advanceTimersByTime(landingBeats('cover', feelTokens('smooth').pace).endsAt); });
  expect(landingsOf(plays).state('p1').run?.phase).toBe('opened');
});
