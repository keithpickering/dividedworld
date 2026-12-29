/** The builder's tests of the effect (Effect.tsx), beside the acceptance tests'. */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { CutToPiecesEffect } from './Effect.tsx';
import { moved, setCount } from './status.ts';

afterEach(cleanup);
const play = { id: 'cut-own-effect', card: 'cut-to-pieces' };
const props = (over: Record<string, unknown>) => ({ plays: [play], cover: { shut: 1 }, released: new Set(), moment: null, show: vi.fn<(v: CardView | null) => void>(), followed: vi.fn(), children: <p>words</p>, ...over }) as unknown as EffectProps;

describe('the effect', () => {
  test('takes its view back as it goes', () => {
    const show = vi.fn<(v: CardView | null) => void>();
    render(<CutToPiecesEffect {...props({ show })} />).unmount();
    expect(show.mock.calls.at(-1)).toEqual([null]);
  });

  test('takes its view back though the cover came after it did', () => {
    const show = vi.fn<(v: CardView | null) => void>();
    const { rerender, unmount } = render(<CutToPiecesEffect {...props({ show, cover: undefined })} />);
    rerender(<CutToPiecesEffect {...props({ show })} />);
    unmount();
    expect(show.mock.calls.at(-1)).toEqual([null]);
  });

  test('a count after the reader is released changes nothing it says', () => {
    const show = vi.fn<(v: CardView | null) => void>();
    render(<CutToPiecesEffect {...props({ show, released: new Set([play.id]) })} />);
    act(() => { setCount(play.id, { placed: 1, of: 12 }); });
    expect(show.mock.calls.at(-1)![0]).toMatchObject({ state: 'Back together', progress: 1 });
    act(() => { setCount(play.id, null); });
  });

  test('where a post has no row, a piece moved elsewhere is not followed here', () => {
    const followed = vi.fn();
    render(<CutToPiecesEffect {...props({ followed, cover: undefined })} />);
    moved(play.id);
    expect(followed).not.toHaveBeenCalled();
  });
});
