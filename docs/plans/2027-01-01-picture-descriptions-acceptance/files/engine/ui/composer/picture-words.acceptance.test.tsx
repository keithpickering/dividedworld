// Acceptance for Task 4 of docs/plans/2027-01-01-picture-descriptions-plan.md: the composer's "Describe your pictures" part.
import { useState } from 'react';
import { describe, expect, test } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Editor } from './Editor.tsx';

const URL_A = 'https://x.example/wiggler.gif';
const URL_B = 'https://x.example/b.png';
const HEADING = 'Describe your pictures';

function Harness({ start }: { readonly start: string }) {
  const [draft, setDraft] = useState(start);
  return <Editor label="Box" value={draft} onChange={setDraft} max={500} />;
}
const draftBox = () => screen.getByRole('textbox', { name: 'Box' }) as HTMLTextAreaElement;
const setDraft = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
  await user.clear(draftBox());
  if (text !== '') { draftBox().focus(); await user.paste(text); }
};
const isOpen = (heading: HTMLElement): boolean => {
  const press = heading.closest('summary, button');
  if (press === null) throw new Error('the heading is not something to press');
  if (press.tagName === 'SUMMARY') return (press.parentElement as HTMLDetailsElement).open;
  expect(press).toHaveAttribute('aria-expanded');
  return press.getAttribute('aria-expanded') === 'true';
};

describe('Describe your pictures', () => {
  test('10 a draft with no picture shows no part; with two it shows it folded, and opened it has a box for each', async () => {
    const user = userEvent.setup();
    render(<Harness start="no pictures" />);
    expect(screen.queryByText(HEADING)).toBeNull();
    await setDraft(user, `a [img]${URL_A}[/img] b [img=my son]${URL_B}[/img]`);
    const heading = screen.getByText(HEADING);
    expect(isOpen(heading)).toBe(false);
    await user.click(heading);
    expect(isOpen(screen.getByText(HEADING))).toBe(true);
    expect(screen.getByText("For anyone who can't see them. A screen reader reads your words in place of the picture.")).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Picture 1: wiggler.gif' })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: 'Picture 2: b.png' })).toHaveValue('my son');
  });

  test('10 typing in the second box writes that picture\'s words into the draft, and the box keeps its focus', async () => {
    const user = userEvent.setup();
    render(<Harness start={`a [img]${URL_A}[/img] b [img]${URL_B}[/img]`} />);
    await user.click(screen.getByText(HEADING));
    const second = screen.getByRole('textbox', { name: 'Picture 2: b.png' });
    await user.type(second, 'my son ');
    expect(second).toHaveFocus();
    expect(second).toHaveValue('my son ');
    expect(draftBox().value.startsWith(`a [img]${URL_A}[/img] b [img=`)).toBe(true);
    expect(draftBox().value).toContain('my son');
    expect(draftBox().value.endsWith(`]${URL_B}[/img]`)).toBe(true);
  });

  test('10 taking a picture out of the draft takes its box away', async () => {
    const user = userEvent.setup();
    const view = render(<Harness start={`[img]${URL_A}[/img] [img]${URL_B}[/img]`} />);
    await user.click(screen.getByText(HEADING));
    expect(within(view.container).getByRole('textbox', { name: 'Picture 2: b.png' })).toBeInTheDocument();
    await setDraft(user, `[img]${URL_A}[/img]`);
    expect(screen.queryByRole('textbox', { name: 'Picture 2: b.png' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Picture 1: wiggler.gif' })).toBeInTheDocument();
    await setDraft(user, 'none now');
    expect(screen.queryByText(HEADING)).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Picture 1: wiggler.gif' })).toBeNull();
  });
});
