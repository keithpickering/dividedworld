/** The line for a hidden post's own player who has nothing to edit, and the read that decides it (the Pound's plan, Task 13; #2467). */
import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { axeViolations, describeViolations } from '../a11y.ts';
import { HiddenNoEdit, useMyHidden } from './Hidden.tsx';

const mode = vi.hoisted(() => ({ where: 'dev' as 'dev' | 'deployed', read: vi.fn() }));
vi.mock('../where.ts', () => ({ get WHERE() { return mode.where; } }));
/* One api for every render, as the app's is: a new one each time would read again and hide a late answer. */
const kayfa = vi.hoisted(() => ({ value: {} as object }));
vi.mock('../context.tsx', () => ({ useKayfa: () => kayfa.value }));
kayfa.value = { api: { myHiddenVersion: mode.read } };
beforeEach(() => { mode.where = 'dev'; mode.read.mockReset(); });

const SAID = "You can't edit this post. Only an admin can bring it back.";

describe('the no-edit line', () => {
  test('says so plainly, with no word of the character moving, and passes axe', async () => {
    const { container } = render(<main><HiddenNoEdit /></main>);
    expect(screen.getByText(SAID)).toBeInTheDocument();
    expect(describeViolations(await axeViolations(container))).toBe('');
  });
  test('is nothing in a deployed build', () => {
    mode.where = 'deployed';
    const { container } = render(<HiddenNoEdit />);
    expect(container).toBeEmptyDOMElement();
  });
});

function Probe({ post = 'p1' }: { readonly post?: string }) {
  const own = useMyHidden(post, true, true);
  return <p>{own === undefined ? 'unread' : own === null ? 'nothing more' : own.status}</p>;
}

describe('the read behind it', () => {
  test('answers null when the server has nothing more', async () => {
    mode.read.mockResolvedValue(null);
    render(<Probe />);
    expect(await screen.findByText('nothing more')).toBeInTheDocument();
  });
  test('a failed read stays unread, so the line is never said over it', async () => {
    mode.read.mockRejectedValue(new Error('no network'));
    render(<Probe />);
    await waitFor(() => expect(mode.read).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByText('unread')).toBeInTheDocument();
  });
  test('an answer that comes after another post was read leaves that post\'s answer', async () => {
    let land: (v: unknown) => void = () => {};
    mode.read.mockImplementation((post: string) => (post === 'p1' ? new Promise((yes) => { land = yes; }) : Promise.resolve(null)));
    const { rerender } = render(<Probe />);
    rerender(<Probe post="p2" />);
    expect(await screen.findByText('nothing more')).toBeInTheDocument();
    await act(async () => { land({ status: 'late' }); await new Promise((r) => setTimeout(r, 0)); });
    expect(screen.getByText('nothing more')).toBeInTheDocument();
  });
  test('a failure that comes after another post was read leaves that post\'s answer', async () => {
    let fail: (e: Error) => void = () => {};
    mode.read.mockImplementation((post: string) => (post === 'p1' ? new Promise((_, no) => { fail = no; }) : Promise.resolve(null)));
    const { rerender } = render(<Probe />);
    rerender(<Probe post="p2" />);
    expect(await screen.findByText('nothing more')).toBeInTheDocument();
    await act(async () => { fail(new Error('no network')); await new Promise((r) => setTimeout(r, 0)); });
    expect(screen.getByText('nothing more')).toBeInTheDocument();
  });
});
