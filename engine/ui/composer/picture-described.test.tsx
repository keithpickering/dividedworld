// The machine's description under a picture's box (the laid tests hold the words and their place).
import { useState } from 'react';
import { describe, expect, test } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Editor } from './Editor.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';

const A = 'https://x.example/a.png';
const B = 'https://x.example/b.png';

function mount(start: string) {
  const fake = buildWorld();
  const asked: string[][] = [];
  fake.pictureWords = async (addresses) => { asked.push([...addresses]); return addresses.includes(A) ? [{ address: A, description: 'A cat.', motion: '', words: '' }] : []; };
  function Harness() {
    const [draft, setDraft] = useState(start);
    return <Editor label="Box" value={draft} onChange={setDraft} max={500} />;
  }
  renderIn(fake, <Harness />);
  return asked;
}
const settle = (ms: number) => act(() => new Promise<void>((done) => { setTimeout(done, ms); }));

describe('under a picture\'s box', () => {
  test('the box is described by the line, and a picture with none has no line', async () => {
    mount(`[img]${A}[/img] [img]${B}[/img]`);
    await userEvent.setup().click(screen.getByText('Describe your pictures'));
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Picture 1: a.png' })).toHaveAccessibleDescription('A machine\'s description: A cat.'));
    expect(screen.getByRole('textbox', { name: 'Picture 2: b.png' })).not.toHaveAccessibleDescription();
    expect(screen.getAllByText(/^A machine's description:/)).toHaveLength(1);
  });

  test('an address being typed is not asked about at every keystroke', async () => {
    const asked = mount('[img]https://x.example/[/img]');
    const box = screen.getByRole('textbox', { name: 'Box' }) as HTMLTextAreaElement;
    await settle(20);
    const first = asked.length;
    const user = userEvent.setup();
    await user.type(box, 'abcdef', { initialSelectionStart: '[img]https://x.example/'.length, initialSelectionEnd: '[img]https://x.example/'.length });
    expect(asked.length).toBe(first);
    await waitFor(() => expect(asked.at(-1)).toEqual(['https://x.example/abcdef']), { timeout: 2000 });
    expect(asked.length).toBe(first + 1);
  });
});
