// What the laid tests of a picture's description do not reach: the batch across posts, the minute before a miss is asked again, a redraw that keeps the picture, hiding, and a copy.
import { useState } from 'react';
import { afterEach, describe, expect, test } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { altOf } from './picture-alt.ts';
import { BbCode } from './render.tsx';
import { coverPictures } from '../cards/judge.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import type { PictureDescription } from '../data/api.ts';

const about = (address: string, description = 'A caterpillar.'): PictureDescription => ({ address, description, motion: '', words: '' });
const SAID = 'Described by a machine: A caterpillar.';
const HOST = 'Image from x.example';

function world(known: readonly PictureDescription[] = [], refuses = false) {
  const fake = buildWorld();
  const asked: string[][] = [];
  let up: () => void = () => {};
  const held = { hold: false, release: () => up() };
  fake.pictureWords = async (addresses) => {
    asked.push([...addresses]);
    if (held.hold) await new Promise<void>((done) => { up = done; });
    if (refuses) throw new Error('refused');
    return known.filter((k) => addresses.includes(k.address));
  };
  return { fake, asked, held };
}
const settle = () => act(() => new Promise<void>((done) => { setTimeout(done, 50); }));
const img = (root: ParentNode) => root.querySelector<HTMLImageElement>('img.kb-bb-img')!;

describe('what is asked', () => {
  test('pictures of two posts mounted together are one ask', async () => {
    const [a, b] = ['https://x.example/two-a.png', 'https://x.example/two-b.png'];
    const { fake, asked } = world();
    renderIn(fake, <><BbCode text={`[img]${a}[/img]`} /><BbCode text={`[img]${b}[/img]`} /></>);
    await settle();
    expect(asked).toEqual([[a, b]]);
  });

  test('an http picture is a link and is not asked about', async () => {
    const { fake, asked } = world();
    renderIn(fake, <BbCode text="[img]http://x.example/plain.png[/img]" />);
    await settle();
    expect(asked).toEqual([]);
  });

  test.each([['one not described', false], ['a failed ask', true]])('%s is not asked again for a minute, then is by the next mount', async (_, refuses) => {
    const a = 'https://x.example/later.png';
    const { fake, asked } = world([], refuses);
    function Page() {
      const [n, setN] = useState(0);
      return <><button type="button" onClick={() => setN(n + 1)}>Again</button><BbCode key={n} text={`[img]${a}[/img]`} /></>;
    }
    const user = userEvent.setup();
    renderIn(fake, <Page />);
    await settle();
    fake.clock.advance(30_000);
    await user.click(screen.getByRole('button', { name: 'Again' }));
    await settle();
    expect(asked).toEqual([[a]]);
    fake.clock.advance(31_000);
    await settle();
    expect(asked).toEqual([[a]]);
    await user.click(screen.getByRole('button', { name: 'Again' }));
    await settle();
    expect(asked).toEqual([[a], [a]]);
  });

  test('with no backend around them, words still draw', () => {
    const view = render(<BbCode text="[img]https://x.example/bare.png[/img]" />);
    expect(img(view.container).alt).toBe(HOST);
  });
});

describe('when a description arrives', () => {
  test('only the alt changes: the same picture, the focus kept, a cover\'s aria-hidden kept', async () => {
    const a = 'https://x.example/same.png';
    const { fake, held } = world([about(a)]);
    held.hold = true;
    const view = renderIn(fake, <BbCode text={`[url=https://x.example/][img]${a}[/img][/url]`} />);
    await settle();
    const before = img(view.container);
    const link = view.container.querySelector('a')!;
    link.focus();
    coverPictures(view.container, () => true);
    await act(async () => { held.release(); });
    await waitFor(() => expect(img(view.container).alt).toBe(SAID));
    expect(img(view.container)).toBe(before);
    expect(document.activeElement).toBe(link);
    expect(before.getAttribute('aria-hidden')).toBe('true');
  });

  test('a picture in a closed spoiler is hidden with its description, and shown once it is opened', async () => {
    const a = 'https://x.example/spoiled.png';
    const { fake } = world([about(a)]);
    const view = renderIn(fake, <BbCode text={`[spoiler=Bug][img]${a}[/img][/spoiler]`} />);
    await waitFor(() => expect(img(view.container).alt).toBe(SAID));
    expect(img(view.container)).not.toBeVisible();
    fireEvent.click(view.container.querySelector('summary')!);
    await waitFor(() => expect(img(view.container)).toBeVisible());
  });

  test('a picture in a closed inline spoiler is not exposed to a screen reader, and is once opened', async () => {
    const a = 'https://x.example/inline.png';
    const { fake } = world([about(a)]);
    const user = userEvent.setup();
    const view = renderIn(fake, <BbCode text={`[ispoiler][img]${a}[/img][/ispoiler]`} />);
    await waitFor(() => expect(img(view.container).alt).toBe(SAID));
    expect(screen.queryByRole('img', { name: SAID })).toBeNull();
    await user.click(screen.getByRole('button'));
    expect(screen.getByRole('img', { name: SAID })).toBeTruthy();
  });
});

test('an address whose host cannot be read still has words', () => {
  expect(altOf({ machine: null, src: 'https://1.2.3.999/a.png' })).toBe('Image from another site');
});

describe('a copy', () => {
  afterEach(() => { window.getSelection()?.removeAllRanges(); });

  test.each(['copy', 'cut', 'dragstart'])('a %s of the page carries the plain alt, and the description comes back', async (kind) => {
    const a = `https://x.example/${kind}.png`;
    const { fake } = world([about(a)]);
    const view = renderIn(fake, <BbCode text={`words [img]${a}[/img] [img=mine]https://x.example/own.png[/img]`} />);
    await waitFor(() => expect(img(view.container).alt).toBe(SAID));
    const read: string[] = [];
    const look = () => { read.push(...Array.from(view.container.querySelectorAll('img'), (i) => i.alt)); };
    document.addEventListener(kind, look);
    fireEvent(view.container.querySelector('.kb-bb')!, new Event(kind, { bubbles: true }));
    document.removeEventListener(kind, look);
    expect(read).toEqual([HOST, 'mine']);
    await settle();
    expect(img(view.container).alt).toBe(SAID);
  });

  test('two at once still give the description back', async () => {
    const a = 'https://x.example/twice.png';
    const { fake } = world([about(a)]);
    const view = renderIn(fake, <BbCode text={`[img]${a}[/img]`} />);
    await waitFor(() => expect(img(view.container).alt).toBe(SAID));
    for (const kind of ['copy', 'cut']) fireEvent(view.container.querySelector('.kb-bb')!, new Event(kind, { bubbles: true }));
    expect(img(view.container).alt).toBe(HOST);
    await settle();
    expect(img(view.container).alt).toBe(SAID);
  });
});
