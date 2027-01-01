import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { useMovingPicture } from './moving-picture.ts';

const A = 'https://avatars.fake.test/a.moves.webp';
const B = 'https://avatars.fake.test/b.moves.webp';
const moved = (still: string) => still.replace('.moves.webp', '.moving.webp');

/** A picture, or none; `wrap` swaps the element the picture is drawn in, and so the element itself. */
function Picture({ still, wrap = false }: { readonly still: string | null; readonly wrap?: boolean }) {
  const { ref, src, onError } = useMovingPicture(still);
  if (!src) return <span>none</span>;
  const img = <img ref={ref} src={src} alt="" onError={onError} />;
  return wrap ? <picture>{img}</picture> : img;
}

/** An IntersectionObserver that remembers what it watches and says nothing until the test does. */
function observers() {
  const watched = new Set<Element>();
  const callbacks = new Set<IntersectionObserverCallback>();
  vi.stubGlobal('IntersectionObserver', class {
    constructor(readonly callback: IntersectionObserverCallback) { callbacks.add(callback); }
    observe(el: Element) { watched.add(el); }
    unobserve(el: Element) { watched.delete(el); }
    disconnect() { callbacks.delete(this.callback); }
  });
  const say = () => act(async () => {
    const entries = [...watched].map((target) => ({ target, isIntersecting: true }));
    for (const c of callbacks) c(entries as unknown as IntersectionObserverEntry[], null as unknown as IntersectionObserver);
  });
  return { watched, say };
}
const img = () => document.querySelector('img')!;
const src = () => img().getAttribute('src');

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('useMovingPicture', () => {
  test('stops watching on unmount', () => {
    const { watched } = observers();
    const view = render(<Picture still={A} />);
    expect(watched.size).toBe(1);
    view.unmount();
    expect(watched.size).toBe(0);
  });

  test('stops watching once in view', async () => {
    const { watched, say } = observers();
    render(<Picture still={A} />);
    await say();
    expect(src()).toBe(moved(A));
    expect(watched.size).toBe(0);
  });

  test('watches nothing for an address with no moving file, or none', () => {
    const { watched } = observers();
    render(<><Picture still="https://avatars.fake.test/plain.webp" /><Picture still={null} /></>);
    expect(watched.size).toBe(0);
    expect(document.body.textContent).toBe('none');
  });

  test('watches a picture that arrives after mount', async () => {
    const { say } = observers();
    const view = render(<Picture still={null} />);
    view.rerender(<Picture still={A} />);
    await say();
    expect(src()).toBe(moved(A));
  });

  test('watches the new element when the picture is redrawn before it is in view', async () => {
    const { watched, say } = observers();
    const view = render(<Picture still={A} />);
    view.rerender(<Picture still={A} wrap />);
    expect([...watched]).toEqual([img()]);
    await say();
    expect(src()).toBe(moved(A));
  });

  test('an error while the still shows does nothing', async () => {
    const { say } = observers();
    render(<Picture still={A} />);
    fireEvent.error(img());
    await say();
    expect(src()).toBe(moved(A));
  });

  test('an error is forgotten when the address changes, and changes back', async () => {
    const view = render(<Picture still={A} />);
    await act(async () => {});
    fireEvent.error(img());
    expect(src()).toBe(A);
    view.rerender(<Picture still={B} />);
    expect(src()).toBe(moved(B));
    view.rerender(<Picture still={A} />);
    expect(src()).toBe(moved(A));
  });
});
