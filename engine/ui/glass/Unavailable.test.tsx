import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { buildWorld, renderIn } from '../test-world.tsx';
import { GlassCannotDisplay, GlassCannotFind } from './Unavailable.tsx';

const ADDRESS = '/t/3f2a9c1e';

function displayed(onRetry: () => void = () => {}, kind: 'offline' | 'silent' | 'server' | 'broken' = 'silent') {
  return renderIn(buildWorld(), <main><GlassCannotDisplay kind={kind} onRetry={onRetry} /></main>, { path: ADDRESS });
}

function notFound() {
  return renderIn(buildWorld(), <main><GlassCannotFind /></main>, { path: ADDRESS });
}

describe('the two screens\' panel', () => {
  test.each([
    ['cannot display', () => displayed()],
    ['cannot find', () => notFound()],
  ] as const)('%s is a Pane cut as a panel, not the retired cut class', (_name, show) => {
    const { container } = show();
    const panel = container.querySelector('.kb-glass-unavailable-panel')!;
    expect(panel.tagName).toBe('SECTION');
    expect(panel).toHaveClass('kb-glass-pane');
    expect(panel).toHaveAttribute('data-kb-pane', 'pane');
    expect(panel).toHaveAttribute('data-kb-cut', 'panel');
    expect(panel).not.toHaveClass('kb-glass-cut-panel');
  });
});

describe('the four screens\' heading', () => {
  test.each([
    ['offline', () => displayed(() => {}, 'offline')],
    ['silent', () => displayed(() => {}, 'silent')],
    ['server', () => displayed(() => {}, 'server')],
    ['broken', () => displayed(() => {}, 'broken')],
    ['nothing here', () => notFound()],
  ] as const)('%s: the title stands in the panel with no slab band behind it', (_name, show) => {
    const { container } = show();
    const h1 = container.querySelector('h1')!;
    expect(h1).toHaveClass('kb-glass-display');
    expect(container.querySelector('.kb-page-head-slab')).toBeNull();
    expect(container.querySelector('[data-kb-pane="slab"]')).toBeNull();
    /* Still a head in a panel: it never bleeds off the panel to the window's edge. */
    expect(container.querySelector('.kb-page-head')).toHaveAttribute('data-kb-inset');
  });
});

describe('GlassCannotDisplay', () => {
  test.each([
    ['offline', "You're offline", 'Your device reports no connection, so nothing was sent. Reconnect, then try again.'],
    ['silent', 'Error', "The server didn't answer within 20 seconds, or the connection dropped on the way. Loading a screen changes nothing, so nothing was lost."],
  ] as const)('%s: its title, line and buttons read exactly', (kind, title, lead) => {
    displayed(() => {}, kind);
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByText(lead)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toHaveAttribute('data-kb-kind', 'primary');
    expect(screen.getByRole('button', { name: 'Back to the board' })).toHaveAttribute('data-kb-kind', 'secondary');
    expect(screen.queryByRole('link', { name: 'tell an admin' })).toBeNull();
  });

  test.each([
    ['server', 'The server answered with an error. Your connection is fine, and nothing was lost. Try again in a moment. If it keeps happening, '],
    ['broken', 'Something went wrong while loading this screen. Nothing was lost. Try again, and if it keeps happening, '],
  ] as const)('%s: its words, with "tell an admin" a link to the contact page', (kind, lead) => {
    const { container } = displayed(() => {}, kind);
    expect(screen.getByRole('heading', { level: 1, name: 'Error' })).toBeInTheDocument();
    expect(container.textContent).toContain(`${lead}tell an admin.`);
    expect(screen.getByRole('link', { name: 'tell an admin' })).toHaveAttribute('href', '/contact');
    expect(screen.getByRole('button', { name: 'Back to the board' })).toBeInTheDocument();
  });

  test('Try again calls onRetry', async () => {
    const onRetry = vi.fn();
    displayed(onRetry);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  test('it names no address, not even the one it was given', () => {
    const { container } = displayed();
    expect(container.textContent).not.toContain('3f2a9c1e');
  });
});

describe('GlassCannotFind', () => {
  test('its title, line and button read exactly', () => {
    notFound();
    expect(screen.getByRole('heading', { level: 1, name: "There's nothing here" })).toBeInTheDocument();
    expect(screen.getByText('Nothing on this address can be shown: it may never have existed, or it has gone.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back to the board' })).toHaveAttribute('data-kb-kind', 'primary');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  test('it names no address', () => {
    const { container } = notFound();
    expect(container.textContent).not.toContain('3f2a9c1e');
  });
});

describe('the page\'s title', () => {
  test('a glass screen sets the document\'s title to its heading and the site\'s', () => {
    notFound();
    expect(document.title).toBe("There's nothing here - Test");
  });
});
