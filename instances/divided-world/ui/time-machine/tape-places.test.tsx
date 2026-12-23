/**
 * Where the read-out of a tape outside the body stands, and what each tape measures of itself (docs/plans/2026-12-23-rewind-tape-plan.md, Task 2). The pieces are elements of the test's own, and the content
 * area is a box round the effect with an inline top padding, as a sign taped over the border leaves it. jsdom lays nothing out, so the places are read from the custom properties; e2e/time-machine.spec.ts
 * reads the boxes.
 */
import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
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

async function draw(brought: readonly BroughtPiece[]) {
  const fake = createFake({ instance: testInstance });
  const ana = fake.seed.account('ana');
  const { act: id } = fake.seed.thread('general', fake.seed.character(ana, 'Ana Face', 'face'), 'Hello', 'The first words.');
  fake.signInAs(ana);
  const post = (await fake.act(id))!;
  const view = renderIn(fake, (
    <div data-kb-content-area="" style={{ paddingTop: '80px' }}>
      <TimeMachineEffect
        post={post} plays={[{ id: `places-${brought.map((p) => p.kind).join()}`, card: 'time-machine', layer: 1, caster: 'caster', message: '', config: {}, playedAt: post.createdAt, post: post.id, rewindAt: post.createdAt, ends: new Date(fake.clock.now() + 3_600_000).toISOString() }]}
        states={{}} released={new Set()} written={new Map()} tally={null} covered={false} reader={{ author: false, caster: false }} place="thread" reach="post" still moment={null}
        save={async () => ({ ok: false, error: 'no' })} release={async () => ({ ok: false, error: 'no' })} show={() => {}} settling={() => {}} obscure={() => {}} followed={() => {}} holdScreen={() => {}} holdLandings={() => {}} marks={null}
        nameOf={() => 'Somebody'} give={async () => ({ ok: false, error: 'no' })} moreGifts={async () => {}} wallet={{ balance: 500, cap: 1000 }} ink={{ claim: () => () => {}, topAt: () => false }} brought={brought}
      >
        <p>The words.</p>
      </TimeMachineEffect>
    </div>
  ), { instance: testInstance });
  await waitFor(() => expect(document.querySelector('.dw-tm-readout')).not.toBeNull());
  return view;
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
