/**
 * One row, for any place that draws a post (`usePostRow`, thread/row.tsx): the fold, the covers and the fills held together as the thread's post holds them, so the ORIGIN box,
 * the front door and a moment can draw the same row with the same effects. These tests drive the hook over a `Plays` store in a harness row and say that it gives what the three hooks
 * give alone, that the row's element is marked `data-kb-row` under either class, and that `rowOf` and `areaOfRow` (cards/body.ts) find the row and its content area from what is inside it.
 * The cards here are the engine's own test cards, never an instance's.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { useRef, type ReactNode } from 'react';
import { afterEach, describe, expect, test } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { areaOfRow, rowOf } from '../cards/body.ts';
import { createPlays, type Plays } from '../cards/plays.ts';
import type { Act } from '../data/api.ts';
import { useReleaseEffect } from '../cards/release.ts';
import type { CardUi, EffectProps } from '../cards/types.ts';
import { buildWorld, testInstance } from '../test-world.tsx';
import { useRowCovering } from './cover.tsx';
import { useRowFilling } from './fill.tsx';
import { FoldBar } from './FoldBar.tsx';
import { FoldedRow, useRowFolding } from './fold.tsx';
import { usePostRow } from './row.tsx';

const rules = (key: string): CardRules => ({
  key, name: key, alignment: 'pepperoni', rarity: 'rare', reaches: ['post'], playPrice: () => 0, validateConfig: (c) => ok(c ?? {}),
  canApply: (t, e, _c, now) => landsOn({ key, reaches: ['post'] }, t, e, now), lasts: { unit: 'day', count: 1 },
});
const instance: Instance = { ...testInstance, cards: [...testInstance.cards, rules('folder'), rules('curtain'), rules('inker')] };
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const ui = (key: string, extra: Partial<CardUi>): CardUi => ({ key, art, describe: () => `${key}.`, Effect: ({ children }: EffectProps) => <>{children}</>, ...extra });
const cards: CardUi[] = [
  ui('folder', { foldsRow: true }),
  ui('curtain', { coversRow: true, Cover: () => <span data-testid="cover-body" /> }),
  ui('inker', { fillsRow: true }),
];
const order = ['curtain', 'inker', 'folder'];

const T0 = Date.UTC(2026, 10, 3, 12, 0);
const NOW = T0 + 60_000;
const card = (id: string, key: string): Act => ({
  id, character: 'c-caster', kind: 'card', thread: 't1', targetActId: 'p1', seq: null, createdAt: new Date(T0).toISOString(),
  payload: { card: key, message: '', config: {}, layer: 1 }, currentPayload: { card: key, message: '', config: {}, layer: 1 }, editedAt: null, shownEditedAt: null,
});
const stocked = (...keys: string[]): Plays => { const plays = createPlays(); plays.add(keys.map((k) => card(`play-${k}`, k))); return plays; };

const wrap = (children: React.ReactNode) => {
  const kayfa = { api: buildWorld({}, instance), instance, ui: { cards, glass: {} }, settings: {} } as unknown as Kayfa;
  return <KayfaProvider value={kayfa}>{children}</KayfaProvider>;
};

/* What a row's three states say, in words a test can compare. */
const said = (fold: { folding: boolean; rowFold: { open: boolean } | null }, cover: { covering: boolean; shut: number; rowCover: { total: number } | null; shutCards: readonly string[]; overZ: number; host: unknown }, fill: { layers: unknown; overZ: number }) =>
  JSON.stringify({ folding: fold.folding, open: fold.rowFold?.open ?? null, covering: cover.covering, shut: cover.shut, total: cover.rowCover?.total ?? null, shutCards: cover.shutCards, overZ: cover.overZ, host: cover.host !== null, layers: fill.layers !== null, fillZ: fill.overZ });

function Alone({ plays, on }: { readonly plays: Plays; readonly on: (s: string) => void }) {
  const article = useRef<HTMLElement>(null);
  const args = { plays, actId: 'p1', eligible: true, now: NOW, cards };
  const fold = useRowFolding({ ...args, article });
  const cover = useRowCovering({ ...args, grid: fold.grid, post: 'p1', order, release: useReleaseEffect(plays) });
  const fill = useRowFilling({ ...args, order, covering: cover });
  on(said(fold, cover, fill));
  return <article ref={article} />;
}

function Together({ plays, on, className }: { readonly plays: Plays; readonly on: (s: string) => void; readonly className?: string }) {
  const article = useRef<HTMLElement>(null);
  const { fold, cover, fill } = usePostRow({ plays, actId: 'p1', eligible: true, now: NOW, cards, order, article });
  on(said(fold, cover, fill));
  return (
    <article ref={article}>
      <FoldedRow fold={fold} cover={cover} fill={fill} id="row" bar={{ person: undefined, name: 'Someone', spoken: 'someone', seq: 1, marks: null }} {...(className ? { className } : {})}>
        <div data-testid="words" />
      </FoldedRow>
    </article>
  );
}

const both = (keys: string[]) => {
  let alone = '';
  let together = '';
  const plays = stocked(...keys);
  render(wrap(<><Alone plays={plays} on={(s) => { alone = s; }} /><Together plays={plays} on={(s) => { together = s; }} /></>));
  return { alone, together };
};

describe('usePostRow', () => {
  afterEach(cleanup);

  test.each([['a fold', ['folder']], ['a cover', ['curtain']], ['a fill', ['inker']], ['all three', ['folder', 'curtain', 'inker']], ['none', []]] as const)('gives what the three hooks give alone, for %s', (_name, keys) => {
    const { alone, together } = both([...keys]);
    expect(together).toBe(alone);
    const got = JSON.parse(together) as { folding: boolean; covering: boolean; layers: boolean };
    expect(got.folding).toBe(keys.includes('folder' as never));
    expect(got.covering).toBe(keys.includes('curtain' as never));
    expect(got.layers).toBe(keys.includes('inker' as never));
  });

  test('the row element carries data-kb-row under either class', () => {
    const plays = createPlays();
    const { rerender } = render(wrap(<Together plays={plays} on={() => {}} />));
    expect(screen.getByTestId('words').parentElement).toHaveAttribute('data-kb-row', '');
    expect(screen.getByTestId('words').parentElement).toHaveClass('kb-act-grid');
    rerender(wrap(<Together plays={plays} on={() => {}} className="kb-origin-row" />));
    expect(screen.getByTestId('words').parentElement).toHaveAttribute('data-kb-row', '');
    expect(screen.getByTestId('words').parentElement).toHaveClass('kb-origin-row');
    expect(screen.getByTestId('words').parentElement).not.toHaveClass('kb-act-grid');
  });
});

describe('rowOf and areaOfRow', () => {
  afterEach(cleanup);
  const mount = () => {
    document.body.innerHTML = `
      <div data-kb-row="" id="row">
        <div class="kb-row-cover"><span id="in-cover"></span></div>
        <div class="kb-row-layer"><span id="in-layer"></span></div>
        <div class="kb-act-meta"><div class="kb-origin"><div data-kb-content-area="" id="nested-area"></div></div></div>
        <div class="kb-act-main" data-kb-content-area="" id="own-area">
          <span id="in-words"></span>
        </div>
      </div>`;
    return (id: string) => document.getElementById(id)!;
  };

  test('rowOf finds the row from inside a layer and a cover, and is null from inside the words', () => {
    const el = mount();
    expect(rowOf(el('in-cover'))).toBe(el('row'));
    expect(rowOf(el('in-layer'))).toBe(el('row'));
    expect(rowOf(el('in-words'))).toBeNull();
    expect(rowOf(el('row'))).toBeNull();
  });

  test('areaOfRow is the first content area in the row that is not inside a nested ORIGIN box', () => {
    const el = mount();
    expect(areaOfRow(el('row'))).toBe(el('own-area'));
    el('own-area').removeAttribute('data-kb-content-area');
    expect(areaOfRow(el('row'))).toBeNull();
  });

  test('areaOfRow finds the area of a row that is itself inside an ORIGIN box (the box\'s own row)', () => {
    document.body.innerHTML = `
      <div class="kb-origin"><div class="kb-origin-band"></div>
        <div data-kb-row="" class="kb-origin-row" id="row"><div class="kb-origin-area" data-kb-content-area="" id="area"></div></div>
      </div>`;
    expect(areaOfRow(document.getElementById('row')!)).toBe(document.getElementById('area'));
  });
});

describe('FoldBar', () => {
  afterEach(cleanup);
  const bar = (marks: ReactNode | null) => <FoldBar person={undefined} name="Staff" spoken="Staff" seq={3} open={false} toggle={() => {}} marks={marks} controls="r" />;

  test('draws the marks anchor when given marks, and none when marks is null (the ORIGIN box\'s bar)', () => {
    const { container, rerender } = render(bar(<span>m</span>));
    expect(container.querySelector('.kb-fold-marks')).not.toBeNull();
    rerender(bar(null));
    expect(container.querySelector('.kb-fold-marks')).toBeNull();
  });
});
