// The builder's own: "Describe your pictures" keeps what is typed, writes it only into the picture it was typed for, sends nothing by accident, and names each picture readably.
import { useState } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Editor } from './Editor.tsx';

const A = 'https://x.example/a.png';
const B = 'https://x.example/b.png';
const img = (address: string, words = '') => `[img${words === '' ? '' : `=${words}`}]${address}[/img]`;

function mount(start: string, onSubmit?: () => void) {
  const sent = vi.fn((e: { preventDefault(): void }) => e.preventDefault());
  let set: (next: string) => void = () => {};
  function Harness() {
    const [draft, setDraft] = useState(start);
    set = setDraft;
    return <form onSubmit={sent}><Editor label="Box" value={draft} onChange={setDraft} max={500} {...(onSubmit ? { onSubmit } : {})}><button type="submit">Send</button></Editor></form>;
  }
  const view = render(<Harness />);
  const draft = () => (screen.getByRole('textbox', { name: 'Box' }) as HTMLTextAreaElement).value;
  const box = (name: string) => screen.getByRole('textbox', { name }) as HTMLTextAreaElement;
  const open = () => act(() => { view.container.querySelector<HTMLDetailsElement>('.kb-picture-words')!.open = true; });
  return { view, sent, draft, box, open, set: (next: string) => act(() => set(next)) };
}

describe('what a box holds', () => {
  test('keeps brackets as typed while focused, and shows what the draft holds once left', async () => {
    const user = userEvent.setup();
    const { box, draft, open } = mount(img(A));
    open();
    await user.type(box('Picture 1: a.png'), 'my son [[big] ');
    expect(box('Picture 1: a.png').value).toBe('my son [big] ');
    expect(draft()).toBe(img(A, 'my son (big)'));
    await user.tab();
    expect(box('Picture 1: a.png').value).toBe('my son (big)');
  });

  test('follows the draft when the words change from the words box while it is focused', async () => {
    const user = userEvent.setup();
    const { box, set, open } = mount(img(A));
    open();
    await user.type(box('Picture 1: a.png'), 'one ');
    set(img(A, 'two'));
    expect(box('Picture 1: a.png').value).toBe('two');
  });

  test('is never written into another picture when one before it goes away under it', async () => {
    const user = userEvent.setup();
    const { box, set, draft, open } = mount(`${img(A)} ${img(B, 'bee')}`);
    open();
    await user.type(box('Picture 1: a.png'), 'half ');
    set(img(B, 'bee'));
    expect(box('Picture 1: b.png').value).toBe('bee');
    expect(draft()).toBe(img(B, 'bee'));
  });

  test('stops at 300 characters and takes no line break', async () => {
    const { box, draft, open } = mount(img(A));
    open();
    const one = box('Picture 1: a.png');
    expect(one.maxLength).toBe(300);
    one.focus();
    fireEvent.change(one, { target: { value: 'two\nlines' } });
    expect(one.value).toBe('two lines');
    expect(draft()).toBe(img(A, 'two lines'));
  });
});

describe('keys', () => {
  test('Enter adds no line and sends nothing; Ctrl with Enter sends as it does in the words box', async () => {
    const user = userEvent.setup();
    const submit = vi.fn();
    const { box, sent, open } = mount(img(A), submit);
    open();
    await user.type(box('Picture 1: a.png'), 'x{Enter}y');
    expect(box('Picture 1: a.png').value).toBe('xy');
    expect(sent).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(submit).toHaveBeenCalledTimes(1);
  });
});

describe("a picture's name", () => {
  const label = (address: string) => {
    const { view, open } = mount(img(address));
    open();
    const found = view.container.querySelector('.kb-picture-words label')!.textContent;
    view.unmount();
    return found;
  };
  test('is its file, decoded where that is whole, else as written; with none, its host', () => {
    expect(label('https://x.example/path/two%20heads.gif?x=1#y')).toBe('Picture 1: two heads.gif');
    expect(label('https://x.example/100%.png')).toBe('Picture 1: 100%.png');
    expect(label('https://x.example/')).toBe('Picture 1: x.example');
    expect(label('https://x.example:8080')).toBe('Picture 1: x.example');
    /* An address no browser reads is drawn by the board all the same. */
    expect(label('https://x.example:99999/path/a.png')).toBe('Picture 1: a.png');
  });
  test('is cut when very long, and holds nothing invisible or that turns the text around', () => {
    expect(label(`https://x.example/${'n'.repeat(90)}.png`)).toBe(`Picture 1: ${'n'.repeat(60)}…`);
    expect(label('https://x.example/a%E2%80%AEgnp.exe%E2%80%8B')).toBe('Picture 1: agnp.exe');
  });
});
