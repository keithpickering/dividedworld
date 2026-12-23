/**
 * Acceptance, Task 2: the tape goes on every piece (docs/plans/2026-12-23-rewind-tape-plan.md). `TimeMachineEffect` is given `brought` directly, with
 * elements of the test's own standing for the row's pieces.
 */
import { act, cleanup, waitFor } from '@testing-library/react';
import { useState, type ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createFake } from '../../../../engine/ui/data/fake.ts';
import { renderIn, testInstance } from '../../../../engine/ui/test-world.tsx';
import { TimeMachineEffect } from './Effect.tsx';

type Props = ComponentProps<typeof TimeMachineEffect>;
type Kind = 'bar' | 'cover' | 'fill' | 'view';
interface Piece { readonly kind: Kind; readonly over: HTMLElement; readonly line: HTMLElement | null; readonly shut: boolean }

const HIDDEN = /Showing this post as it was on /u;
const WORDS = 'The words.';
let made: HTMLElement[] = [];
/* Each test plays a rewind of its own: a play's streaks run once on a page. */
let plays = 0;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'full');
});
afterEach(() => {
  cleanup();
  for (const el of made) el.remove();
  made = [];
  document.documentElement.removeAttribute('data-kb-motion');
});

function element(): HTMLElement {
  const el = document.body.appendChild(document.createElement('div'));
  made.push(el);
  return el;
}
/* A bar and a view have a line of their own; a cover and a fill have none. */
const piece = (kind: Kind, shut = true): Piece => ({ kind, over: element(), line: kind === 'bar' || kind === 'view' ? element() : null, shut });

async function draw(brought?: readonly Piece[]) {
  const fake = createFake({ instance: testInstance });
  const ana = fake.seed.account('ana');
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
  const { act: id } = fake.seed.thread('general', anaFace, 'Hello', 'The first words.');
  fake.signInAs(ana);
  const post = (await fake.act(id))!;
  const play = `rewind-${++plays}`;
  const base: Props = {
    post, plays: [{ id: play, card: 'time-machine', layer: 1, caster: 'caster', message: '', config: {}, playedAt: post.createdAt, post: post.id, rewindAt: post.createdAt, ends: new Date(fake.clock.now() + 3_600_000).toISOString() }],
    states: {}, released: new Set(), written: new Map(), tally: null, covered: false, reader: { author: false, caster: false }, place: 'thread', reach: 'post', still: false, moment: null,
    save: async () => ({ ok: false, error: 'no' }), release: async () => ({ ok: false, error: 'no' }), show: () => {}, settling: () => {}, obscure: () => {}, followed: () => {}, holdScreen: () => {}, holdLandings: () => {}, marks: null,
    nameOf: () => 'Somebody', give: async () => ({ ok: false, error: 'no' }), moreGifts: async () => {}, wallet: { balance: 500, cap: 1000 },
    ink: { claim: () => () => {}, topAt: () => false }, children: <p>{WORDS}</p>,
  };
  let set!: (next: readonly Piece[] | undefined) => void;
  function Stage() {
    const [now, setNow] = useState(brought);
    set = setNow;
    const extra = now === undefined ? {} : { brought: now };
    return <TimeMachineEffect {...base} {...extra} />;
  }
  const view = renderIn(fake, <Stage />, { instance: testInstance });
  /* Some tape, wherever it stands: a tape is drawn a commit after the first. */
  await waitFor(() => expect(document.querySelector('.dw-tm-layer')).not.toBeNull());
  return { ...view, give: (next: readonly Piece[]) => act(() => { set(next); }) };
}
type Drawn = Awaited<ReturnType<typeof draw>>;

const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
const tapesIn = (el: Element) => [...el.querySelectorAll<HTMLElement>('.dw-tm-layer')];
/* The tapes that are in no piece: the body's. */
const bodyTapes = (view: Drawn) => tapesIn(view.container);
const readouts = () => all('.dw-tm-readout');
/* The innermost elements that hold the hidden line's words. */
const hidden = () => all('body *').filter((el) => HIDDEN.test(el.textContent ?? '') && ![...el.children].some((c) => HIDDEN.test(c.textContent ?? '')));
const strips = (view: Drawn) => [...view.container.querySelectorAll<HTMLElement>('[style]')].filter((el) => el.style.getPropertyValue('--dw-tm-strip') === '0px');
const classesOf = (tape: Element) => [...tape.children].map((c) => c.getAttribute('class')!).filter((c) => !/readout|streaks/u.test(c)).sort();

async function oneTapeIn(p: Piece) {
  await waitFor(() => expect(tapesIn(p.over), `the tape over the ${p.kind}`).toHaveLength(1));
  return tapesIn(p.over)[0]!;
}

describe('with nothing brought back', () => {
  test.each([['absent', undefined], ['empty', [] as Piece[]]])('[holds] brought %s: one tape in the body with the read-out, and the hidden line in the effect’s own box', async (_how, brought) => {
    const view = await draw(brought);
    expect(all('.dw-tm-layer')).toHaveLength(1);
    expect(bodyTapes(view)).toHaveLength(1);
    expect(bodyTapes(view)[0]).not.toHaveAttribute('data-tm-piece');
    expect(bodyTapes(view)[0]!.querySelector('.dw-tm-readout')).not.toBeNull();
    expect(bodyTapes(view)[0]!.querySelector('.dw-tm-track')).not.toBeNull();
    expect(hidden()).toHaveLength(1);
    expect(view.container.contains(hidden()[0]!)).toBe(true);
    expect(strips(view)).toEqual([]);
  });
});

describe('the tapes', () => {
  test('one in every piece, marked with its kind, holding what the body’s tape holds', async () => {
    const bar = piece('bar');
    const fill = piece('fill');
    const view = await draw([bar, fill]);
    for (const p of [bar, fill]) expect(await oneTapeIn(p)).toHaveAttribute('data-tm-piece', p.kind);
    /* A bar and a fill leave the body's tape, which has no mark of a piece. */
    expect(bodyTapes(view)).toHaveLength(0);
    const cover = piece('cover');
    await view.give([bar]);
    expect(bodyTapes(view)).toHaveLength(1);
    expect(bodyTapes(view)[0]).not.toHaveAttribute('data-tm-piece');
    const body = classesOf(bodyTapes(view)[0]!);
    expect(body).toContain('dw-tm-track');
    expect(classesOf(await oneTapeIn(bar))).toEqual(body);
    await view.give([cover]);
    expect(classesOf(await oneTapeIn(cover))).toEqual(body);
    expect(tapesIn(cover.over)[0]).toHaveAttribute('data-tm-piece', 'cover');
  });

  test.each([['cover'], ['fill'], ['view']] as const)('none in the body where a %s was brought back', async (kind) => {
    const bar = piece('bar');
    const other = piece(kind);
    const view = await draw([bar, other]);
    await oneTapeIn(bar);
    await oneTapeIn(other);
    expect(bodyTapes(view)).toHaveLength(0);
    expect(all('.dw-tm-layer')).toHaveLength(2);
  });

  test('under reduced motion no tape has the drifting band', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const bar = piece('bar');
    const cover = piece('cover');
    await draw([bar, cover]);
    await oneTapeIn(bar);
    await oneTapeIn(cover);
    expect(all('.dw-tm-track')).toEqual([]);
    expect(all('[data-tm-streak]')).toEqual([]);
  });

  test('the streaks run in every tape when the play is first drawn, the read-out saying REW while they do', async () => {
    const bar = piece('bar');
    const cover = piece('cover');
    await draw([bar, cover]);
    for (const p of [bar, cover]) {
      const tape = await oneTapeIn(p);
      expect(tape.querySelector('[data-tm-streak]')).not.toBeNull();
    }
    expect(readouts()[0]!.textContent).toContain('REW');
    await waitFor(() => expect(all('[data-tm-streak]')).toEqual([]), { timeout: 3000 });
    expect(readouts()[0]!.textContent).not.toContain('REW');
  });
});

/* Where the read-out stands and, beside it, where the hidden line does: in a piece's line, over a piece, in the body's tape, or in the effect's own box. */
type Place = Kind | 'body';
const CASES: readonly (readonly [string, readonly (readonly [Kind, boolean?])[], Place, Place])[] = [
  ['a view', [['view']], 'view', 'view'],
  ['a view over a shut bar and a cover', [['bar'], ['cover'], ['view']], 'view', 'view'],
  ['a shut bar', [['bar']], 'bar', 'bar'],
  ['a shut bar over a cover', [['cover'], ['bar']], 'bar', 'bar'],
  ['an open bar over a cover', [['bar', false], ['cover']], 'cover', 'cover'],
  ['a cover', [['cover']], 'cover', 'cover'],
  ['an open bar alone', [['bar', false]], 'body', 'body'],
  ['an open bar and a fill', [['bar', false], ['fill']], 'fill', 'body'],
  ['a fill', [['fill']], 'fill', 'body'],
];

describe('the read-out and the hidden line', () => {
  test.each(CASES)('with %s', async (_name, spec, out, words) => {
    const pieces = spec.map(([kind, shut]) => piece(kind, shut ?? true));
    const view = await draw(pieces);
    for (const p of pieces) await oneTapeIn(p);
    const at = (kind: Place) => pieces.find((p) => p.kind === kind)!;
    await waitFor(() => expect(readouts()).toHaveLength(1));
    const readout = readouts()[0]!;
    if (out === 'view' || out === 'bar') expect(at(out).line!.contains(readout)).toBe(true);
    else if (out === 'body') expect(bodyTapes(view)[0]?.contains(readout)).toBe(true);
    else expect(tapesIn(at(out).over)[0]!.contains(readout)).toBe(true);

    expect(hidden()).toHaveLength(1);
    const line = hidden()[0]!;
    expect(line.closest('[aria-hidden="true"]')).toBeNull();
    if (words === 'view' || words === 'bar') expect(at(words).line!.contains(line)).toBe(true);
    else if (words === 'cover') expect(at(words).over.contains(line)).toBe(true);
    else expect(view.container.contains(line)).toBe(true);
  });
});

describe('the strip above the words', () => {
  test('is none with a view, and as it was in every other case', async () => {
    const seen = piece('view');
    const view = await draw([seen]);
    await oneTapeIn(seen);
    await waitFor(() => expect(strips(view).some((el) => el.textContent!.includes(WORDS))).toBe(true));
    for (const next of [[piece('bar')], [piece('cover')], [piece('fill')], []]) {
      await view.give(next);
      expect(strips(view)).toEqual([]);
    }
  });
});

describe('a piece that leaves', () => {
  test('takes its tape with it, and the read-out goes to the new front at once', async () => {
    const bar = piece('bar');
    const cover = piece('cover');
    const view = await draw([bar, cover]);
    await oneTapeIn(bar);
    await oneTapeIn(cover);
    expect(readouts()).toHaveLength(1);
    expect(bar.line!.contains(readouts()[0]!)).toBe(true);

    await view.give([cover]);
    expect(tapesIn(bar.over)).toHaveLength(0);
    expect(bar.line!.textContent).toBe('');
    expect(readouts()).toHaveLength(1);
    expect(tapesIn(cover.over)[0]!.contains(readouts()[0]!)).toBe(true);
    expect(cover.over.contains(hidden()[0]!)).toBe(true);

    await view.give([]);
    expect(tapesIn(cover.over)).toHaveLength(0);
    expect(cover.over.textContent).toBe('');
    expect(readouts()).toHaveLength(1);
    expect(bodyTapes(view)[0]!.contains(readouts()[0]!)).toBe(true);
    expect(hidden()).toHaveLength(1);
    expect(view.container.contains(hidden()[0]!)).toBe(true);
  });
});
