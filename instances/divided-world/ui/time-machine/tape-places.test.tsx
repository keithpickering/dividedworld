/**
 * Where the read-out of a tape outside the body stands, and what each tape measures of itself (docs/plans/2026-12-23-rewind-tape-plan.md, Task 2). The pieces are elements of the test's own, and the content
 * area is a box round the effect with an inline top padding, as a sign taped over the border leaves it. jsdom lays nothing out, so the places are read from the custom properties; e2e/time-machine.spec.ts
 * reads the boxes.
 */
import { act, cleanup, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createFake } from '../../../../engine/ui/data/fake.ts';
import type { BroughtPiece } from '../../../../engine/ui/cards/types.ts';
import { renderIn, testInstance } from '../../../../engine/ui/test-world.tsx';
import { TimeMachineEffect } from './Effect.tsx';

let made: HTMLElement[] = [];

beforeEach(() => { localStorage.clear(); });
afterEach(() => {
  cleanup();
  for (const el of made) el.remove();
  made = [];
});

function element(): HTMLElement {
  const el = document.body.appendChild(document.createElement('div'));
  made.push(el);
  return el;
}
const piece = (kind: BroughtPiece['kind'], shut = true): BroughtPiece => {
  const over = element();
  Object.defineProperty(over, 'clientWidth', { value: 640 });
  Object.defineProperty(over, 'clientHeight', { value: 36 });
  return { kind, over, line: kind === 'bar' || kind === 'view' ? element() : null, shut };
};

let plays = 0;
async function draw(brought: readonly BroughtPiece[], { still = true, point = true }: { readonly still?: boolean; readonly point?: boolean } = {}) {
  const fake = createFake({ instance: testInstance });
  const ana = fake.seed.account('ana');
  const { act: id } = fake.seed.thread('general', fake.seed.character(ana, 'Ana Face', 'face'), 'Hello', 'The first words.');
  fake.signInAs(ana);
  const post = (await fake.act(id))!;
  const play = `places-${++plays}`;
  let set!: (next: readonly BroughtPiece[]) => void;
  function Stage() {
    const [now, setNow] = useState(brought);
    set = setNow;
    return (
      <div data-kb-content-area="" style={{ paddingTop: '80px' }}>
        <TimeMachineEffect
          post={post} plays={[{ id: play, card: 'time-machine', layer: 1, caster: 'caster', message: '', config: {}, playedAt: post.createdAt, post: post.id, ...(point ? { rewindAt: post.createdAt } : {}), ends: new Date(fake.clock.now() + 3_600_000).toISOString() }]}
          states={{}} released={new Set()} written={new Map()} tally={null} covered={false} reader={{ author: false, caster: false }} place="thread" reach="post" still={still} moment={null}
          save={async () => ({ ok: false, error: 'no' })} release={async () => ({ ok: false, error: 'no' })} show={() => {}} settling={() => {}} obscure={() => {}} followed={() => {}} holdScreen={() => {}} holdLandings={() => {}} marks={null}
          nameOf={() => 'Somebody'} give={async () => ({ ok: false, error: 'no' })} moreGifts={async () => {}} wallet={{ balance: 500, cap: 1000 }} ink={{ claim: () => () => {}, topAt: () => false }} brought={now}
        >
          <p>The words.</p>
        </TimeMachineEffect>
      </div>
    );
  }
  const view = renderIn(fake, <Stage />, { instance: testInstance });
  await waitFor(() => expect(document.querySelector('.dw-tm-layer')).not.toBeNull());
  return { ...view, give: (next: readonly BroughtPiece[]) => act(() => { set(next); }) };
}

const tape = (of: ParentNode) => of.querySelector<HTMLElement>('.dw-tm-layer')!;
const host = () => document.querySelector<HTMLElement>('.dw-tm')!;

describe('the read-out outside the body', () => {
  test('over a fill it stands below the room a sign holds over the words, and the strip is measured from it', async () => {
    const fill = piece('fill');
    await draw([fill]);
    await waitFor(() => expect(tape(fill.over).style.getPropertyValue('--dw-tm-top')).toBe('80px'));
    expect(tape(fill.over).style.getPropertyValue('--dw-tm-right')).not.toBe('');
  });

  test('over a cover it takes no room for the sign, which lies under the shut cover', async () => {
    const cover = piece('cover');
    await draw([cover]);
    expect(tape(cover.over).querySelector('.dw-tm-readout')).not.toBeNull();
    expect(tape(cover.over).style.getPropertyValue('--dw-tm-top')).toBe('');
    expect(host().style.getPropertyValue('--dw-tm-strip')).toBe('');
  });
});

describe('a piece’s tape', () => {
  test('takes the piece’s own size, and its layer is left to CSS', async () => {
    const bar = piece('bar');
    await draw([bar]);
    await waitFor(() => expect(tape(bar.over)).not.toBeNull());
    expect(tape(bar.over).style.getPropertyValue('--dw-tm-w')).toBe('640px');
    expect(tape(bar.over).style.getPropertyValue('--dw-tm-h')).toBe('36px');
    expect(tape(bar.over).style.width).toBe('');
    expect(tape(bar.over).style.getPropertyValue('--dw-tm-top')).toBe('');
  });
});

/* A page that is laid out: the effect and its row are 1000 by 400 from the page's corner, the content area 780 by 300 at 200, 60, and a ResizeObserver tells who watches a box that changed. */
describe('on a page that is laid out', () => {
  class Watch {
    static readonly all = new Set<Watch>();
    readonly seen = new Set<Element>();
    private readonly tell: () => void;
    constructor(tell: () => void) { this.tell = tell; Watch.all.add(this); }
    observe(el: Element) { this.seen.add(el); }
    unobserve(el: Element) { this.seen.delete(el); }
    disconnect() { this.seen.clear(); Watch.all.delete(this); }
    static changed(el: Element) { act(() => { for (const w of [...Watch.all]) if (w.seen.has(el)) w.tell(); }); }
  }
  const area = () => document.querySelector<HTMLElement>('[data-kb-content-area]')!;
  let size = { w: 780, h: 300 };
  let row = { w: 1000, h: 400 };
  let readout = 20;

  beforeEach(() => {
    size = { w: 780, h: 300 };
    row = { w: 1000, h: 400 };
    readout = 20;
    vi.stubGlobal('ResizeObserver', Watch);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return this.matches('[data-kb-content-area]') ? new DOMRect(200, 60, size.w, size.h) : new DOMRect(0, 0, row.w, row.h);
    });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.matches('[data-kb-content-area]') ? size.w : row.w; });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.matches('[data-kb-content-area]') ? size.h : row.h; });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.matches('.dw-tm-readout') ? readout : 0; });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Watch.all.clear();
  });

  const open = (kind: BroughtPiece['kind'], shut = true): BroughtPiece => ({ kind, over: element(), line: kind === 'bar' || kind === 'view' ? element() : null, shut });
  const vars = (of: HTMLElement) => Object.fromEntries(['w', 'h', 'top', 'right', 'max'].map((name) => [name, of.style.getPropertyValue(`--dw-tm-${name}`)]));
  const strip = () => host().style.getPropertyValue('--dw-tm-strip');

  test('a fill’s read-out is put at the content area’s top right in the row, and again when the row, the area or the room over the words changes', async () => {
    const fill = open('fill');
    await draw([fill]);
    expect(vars(tape(fill.over))).toEqual({ w: '1000px', h: '400px', top: '140px', right: '28px', max: '764px' });
    size = { w: 700, h: 300 };
    Watch.changed(area());
    expect(vars(tape(fill.over))).toMatchObject({ right: '108px', max: '684px' });
    row = { w: 1100, h: 420 };
    Watch.changed(fill.over);
    expect(vars(tape(fill.over))).toMatchObject({ w: '1100px', h: '420px', right: '208px' });
    area().style.paddingTop = '';
    Watch.changed(host());
    expect(vars(tape(fill.over)).top).toBe('66px');
    /* The band's slot is as large as the area's padding box: it tells of a padding that grew. */
    area().style.paddingTop = '50px';
    const slots = [...Watch.all].flatMap((w) => [...w.seen]).filter((el) => ![host(), area(), fill.over].includes(el as HTMLElement) && !el.matches('.dw-tm-readout'));
    expect(slots).toHaveLength(1);
    Watch.changed(slots[0]!);
    expect(vars(tape(fill.over)).top).toBe('110px');
  });

  test('a bar shut in front of the fill takes the read-out’s place away, and opened gives it back', async () => {
    const fill = open('fill'), bar = open('bar');
    const page = await draw([{ ...bar, shut: false }, fill]);
    expect(vars(tape(fill.over))).toMatchObject({ top: '140px', right: '28px', max: '764px' });
    page.give([bar, fill]);
    expect(vars(tape(fill.over))).toEqual({ w: '1000px', h: '400px', top: '', right: '', max: '' });
    page.give([{ ...bar, shut: false }, fill]);
    expect(vars(tape(fill.over))).toMatchObject({ top: '140px', right: '28px', max: '764px' });
  });

  test('the body’s tape is the content area’s size, and follows it', async () => {
    await draw([]);
    const body = tape(document);
    expect([body.style.width, body.style.height]).toEqual(['780px', '300px']);
    expect(vars(body)).toEqual({ w: '780px', h: '300px', top: '80px', right: '', max: '' });
    size = { w: 500, h: 200 };
    Watch.changed(area());
    expect(vars(body)).toMatchObject({ w: '500px', h: '200px' });
  });

  test.each([['the body', []], ['a fill', ['fill']]] as const)('the strip is the read-out’s height over %s, and grows as its boxes wrap', async (_where, kinds) => {
    const page = await draw(kinds.map((kind) => open(kind)));
    expect(strip()).toBe('26px');
    readout = 46;
    Watch.changed(document.querySelector('.dw-tm-readout')!);
    expect(strip()).toBe('52px');
    /* A view leaves the words none, over them or under them, and gives them back when it goes. */
    page.give([open('view')]);
    expect(strip()).toBe('0px');
    expect(host()).toHaveAttribute('data-tm-view', '');
    page.give([]);
    expect(strip()).toBe('52px');
    expect(host()).not.toHaveAttribute('data-tm-view');
  });

  test('the strip is measured again as the read-out’s words change, without a box to tell of it', async () => {
    vi.stubGlobal('ResizeObserver', undefined);
    await draw([], { still: false });
    expect(document.querySelectorAll('.dw-tm-osd')).toHaveLength(1);
    expect(strip()).toBe('26px');
    readout = 46;
    await waitFor(() => expect(document.querySelectorAll('.dw-tm-osd')).toHaveLength(2), { timeout: 3000 });
    expect(strip()).toBe('52px');
  });

  test('a tape that goes watches nothing', async () => {
    const page = await draw([open('bar'), open('fill')]);
    expect(Watch.all.size).toBeGreaterThan(0);
    page.unmount();
    expect(Watch.all.size).toBe(0);
  });
});

test('a rewind with no time to show has its tape, and neither a read-out nor a hidden line', async () => {
  const bar = piece('bar');
  await draw([bar], { point: false });
  expect(document.querySelectorAll('.dw-tm-layer')).toHaveLength(2);
  expect(document.querySelector('.dw-tm-readout')).toBeNull();
  expect(document.body.textContent).not.toContain('Showing this post');
});
