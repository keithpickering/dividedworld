/**
 * Acceptance (docs/plans/2026-12-17-covered-landings-plan.md, Task 2): a moment's effects are told the row's cover. A moment drawn inside a
 * shut cover (`CoveredCtx` true) gives each effect it draws `covered: true`. The card is the test world's own `whoops`, given an effect of
 * the test's own that records what it is given.
 */
import { act, cleanup } from '@testing-library/react';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { afterEach, describe, expect, test } from 'vitest';
import { buildWorld, renderIn, testInstance, type WorldOptions } from '../test-world.tsx';
import { CoveredCtx } from '../thread/cover.tsx';
import { MomentEffects } from './Effects.tsx';

type Moment = ComponentProps<typeof MomentEffects>['moment'];

const AT = '2026-12-17T12:00:00.000Z';
const version = { id: 'p1', character: 'c-author', kind: 'post', thread: 't1', targetActId: null, seq: 1, createdAt: '2026-12-17T11:00:00.000Z', payload: { body: 'then' }, currentPayload: { body: 'then' }, editedAt: null, shownEditedAt: null };
const play = { id: 'k1', character: 'c-caster', kind: 'card', thread: 't1', targetActId: 'p1', seq: null, createdAt: AT, payload: { card: 'whoops', message: '', config: {}, layer: 1 }, currentPayload: { card: 'whoops', message: '', config: {}, layer: 1 }, editedAt: null, shownEditedAt: null };
const moment = { version, layers: [{ act: play, state: null }], above: [], recorded: true, at: AT } as unknown as Moment;

/* What each draw of the effect was given for `covered`, in order. */
const given: unknown[] = [];
function Spy({ children, covered }: { readonly children?: ReactNode; readonly covered?: boolean }) {
  given.push(covered);
  return <div data-kb-spy>{children}</div>;
}
const cards = [{ key: 'whoops', art: { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' }, describe: () => 'Whoops.', Effect: Spy }] as unknown as WorldOptions['cards'];

/* The moment drawn inside a CoveredCtx provider the test can turn (null: no provider at all). */
let turn: (covered: boolean) => void = () => {};
function Host({ start }: { readonly start: boolean | null }) {
  const [covered, set] = useState(start);
  turn = set;
  const moments = <MomentEffects moment={moment} place="thread" nameOf={() => 'someone'} onView={() => {}}><span data-kb-words>then</span></MomentEffects>;
  return covered === null ? moments : <CoveredCtx.Provider value={covered}>{moments}</CoveredCtx.Provider>;
}
const draw = (start: boolean | null) => renderIn(buildWorld({}, testInstance), <Host start={start} />, { cards });

afterEach(() => { cleanup(); given.length = 0; });

describe('a moment gives its effects the row\'s cover (#1841)', () => {
  test('[holds] with no CoveredCtx provider, each effect is given covered: false', () => {
    draw(null);
    expect(given.length).toBeGreaterThan(0);
    expect(new Set(given)).toEqual(new Set([false]));
  });

  test('[holds] inside CoveredCtx false, each effect is given covered: false', () => {
    draw(false);
    expect(given.length).toBeGreaterThan(0);
    expect(new Set(given)).toEqual(new Set([false]));
  });

  test('inside CoveredCtx true, each effect is given covered: true', () => {
    draw(true);
    expect(given.length).toBeGreaterThan(0);
    expect(new Set(given)).toEqual(new Set([true]));
  });

  test('inside CoveredCtx true, then false, each effect is given covered: true, then false on the next render', () => {
    draw(true);
    expect(given.length).toBeGreaterThan(0);
    expect(new Set(given)).toEqual(new Set([true]));
    given.length = 0;
    act(() => turn(false));
    expect(given.length).toBeGreaterThan(0);
    expect(given[given.length - 1]).toBe(false);
  });
});
