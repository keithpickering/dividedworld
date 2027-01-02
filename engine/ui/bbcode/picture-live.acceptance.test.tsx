// Acceptance for Task 5 of docs/plans/2027-01-01-picture-descriptions-plan.md: a picture's description on the page and in the composer.
import { useState } from 'react';
import { describe, expect, test } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BbCode } from './render.tsx';
import { altOf } from './picture-alt.ts';
import { Editor } from '../composer/Editor.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';

type Words = { address: string; description: string; motion: string; words: string };
const about = (address: string, description = 'A caterpillar.', motion = '', words = ''): Words => ({ address, description, motion, words });

/** A world whose backend records each ask for descriptions and answers with those it knows. */
function world(known: readonly Words[] | 'refuses') {
  const fake = buildWorld();
  const asked: string[][] = [];
  (fake as unknown as { pictureWords: (addresses: readonly string[]) => Promise<Words[]> }).pictureWords = (addresses) => {
    asked.push([...addresses]);
    return known === 'refuses' ? Promise.reject(new Error('refused')) : Promise.resolve(known.filter((k) => addresses.includes(k.address)));
  };
  return { fake, asked };
}
const settle = () => act(() => new Promise<void>((done) => { setTimeout(done, 150); }));
const alts = (root: HTMLElement) => Array.from(root.querySelectorAll('img.kb-bb-img')).map((i) => i.getAttribute('alt'));

describe('altOf', () => {
  const alt = altOf as unknown as (p: { own?: string | undefined; machine: { description: string; motion: string; words: string } | null; src: string }) => string;
  const src = 'https://x.example/a.png';

  test('6 the player\'s words alone, else the machine\'s, else the host', () => {
    const machine = { description: 'A cat.', motion: 'It waves.', words: 'HI' };
    expect(alt({ own: 'my son', machine, src })).toBe('my son');
    expect(alt({ own: undefined, machine, src })).toBe('Described by a machine: A cat. It waves. Words in the picture: HI');
    expect(alt({ own: undefined, machine: { description: 'A cat.', motion: '', words: '' }, src })).toBe('Described by a machine: A cat.');
    expect(alt({ own: undefined, machine: { description: 'A cat.', motion: '', words: 'HI' }, src })).toBe('Described by a machine: A cat. Words in the picture: HI');
    expect(alt({ own: undefined, machine: { description: 'A cat.', motion: 'It waves.', words: '' }, src })).toBe('Described by a machine: A cat. It waves.');
    expect(alt({ own: undefined, machine: null, src })).toBe('Image from x.example');
  });
});

describe('a post\'s pictures', () => {
  test('7 one ask holds both addresses, and the described picture takes its description', async () => {
    const a = 'https://x.example/7a.png';
    const b = 'https://x.example/7b.png';
    const { fake, asked } = world([about(a, 'A cat.', 'It waves.')]);
    const view = renderIn(fake, <BbCode text={`[img]${a}[/img] [img]${b}[/img]`} />);
    await waitFor(() => expect(alts(view.container)).toEqual(['Described by a machine: A cat. It waves.', 'Image from x.example']));
    await settle();
    expect(asked.map((x) => [...x].sort())).toEqual([[a, b]]);
    view.unmount();
    const plain = world([]);
    renderIn(plain.fake, <BbCode text="only words" />);
    await settle();
    expect(plain.asked).toEqual([]);
  });

  test('7 a failed ask leaves today\'s words and shows the player nothing', async () => {
    const a = 'https://x.example/7c.png';
    const b = 'https://x.example/7d.png';
    const { fake, asked } = world('refuses');
    const view = renderIn(fake, <BbCode text={`words [img]${a}[/img] [img]${b}[/img]`} />);
    const before = view.container.textContent;
    await waitFor(() => expect(asked.length).toBe(1));
    await settle();
    expect(alts(view.container)).toEqual(['Image from x.example', 'Image from x.example']);
    expect(view.container.textContent).toBe(before);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('8 the same picture drawn again on the page asks nothing more', async () => {
    const a = 'https://x.example/8a.png';
    const { fake, asked } = world([about(a)]);
    function Page() {
      const [again, setAgain] = useState(false);
      return (
        <>
          <BbCode text={`[img]${a}[/img]`} />
          <button type="button" onClick={() => setAgain(true)}>Again</button>
          {again && <BbCode text={`once more [img]${a}[/img]`} />}
        </>
      );
    }
    const user = userEvent.setup();
    const view = renderIn(fake, <Page />);
    const said = 'Described by a machine: A caterpillar.';
    await waitFor(() => expect(alts(view.container)).toEqual([said]));
    await user.click(screen.getByRole('button', { name: 'Again' }));
    await waitFor(() => expect(alts(view.container)).toEqual([said, said]));
    await settle();
    expect(asked).toEqual([[a]]);
  });

  test('9 a picture with the player\'s own words has them as its alt and is not asked about', async () => {
    const a = 'https://x.example/9a.png';
    const b = 'https://x.example/9b.png';
    const { fake, asked } = world([about(a), about(b)]);
    const view = renderIn(fake, <BbCode text={`[img=my son]${a}[/img] [img]${b}[/img]`} />);
    expect(alts(view.container)[0]).toBe('my son');
    await waitFor(() => expect(alts(view.container)[1]).toBe('Described by a machine: A caterpillar.'));
    await settle();
    expect(alts(view.container)[0]).toBe('my son');
    expect(asked).toEqual([[b]]);
  });
});

describe('the composer', () => {
  const line = 'A machine\'s description: A caterpillar. It waves. Words in the picture: HI';

  /** Opens the part over a draft holding one picture, and waits for the line under its box. */
  async function described(address: string, start: string) {
    const { fake } = world([about(address, 'A caterpillar.', 'It waves.', 'HI')]);
    function Harness() {
      const [draft, setDraft] = useState(start);
      return <Editor label="Box" value={draft} onChange={setDraft} max={500} />;
    }
    const user = userEvent.setup();
    const view = renderIn(fake, <Harness />);
    await user.click(screen.getByText('Describe your pictures'));
    const box = screen.getByRole('textbox', { name: `Picture 1: ${address.split('/').pop()}` });
    await waitFor(() => expect(view.container.textContent).toContain(line));
    const under = screen.getByText((_, el) => (el?.textContent ?? '').startsWith(line) && !Array.from(el?.children ?? []).some((c) => (c.textContent ?? '').startsWith(line)));
    expect(box.compareDocumentPosition(under) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    return box;
  }

  test('13 a described picture\'s box has all the machine said under it, and stays empty', async () => {
    const a = 'https://x.example/13a.png';
    const box = await described(a, `[img]${a}[/img]`);
    expect(box).toHaveValue('');
    expect(screen.getByRole('textbox', { name: 'Box' })).toHaveValue(`[img]${a}[/img]`);
  });

  test('13 the machine\'s description is asked for a picture that has the player\'s own words too', async () => {
    const a = 'https://x.example/13b.png';
    const box = await described(a, `[img=my son]${a}[/img]`);
    expect(box).toHaveValue('my son');
  });
});
