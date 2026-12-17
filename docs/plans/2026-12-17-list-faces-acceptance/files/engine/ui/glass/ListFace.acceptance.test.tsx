/**
 * Acceptance (the list faces plan, Task 3): `ListFace`, the face a glass list draws beside a character's name, and `ListWho`, the face and
 * the name's link as one unit. The face is decoration (aria-hidden, a picture with no alt), lazy, and its letter is the name's first code point.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { Avatar } from './Avatar.tsx';
import { ListFace, ListWho } from './ListFace.tsx';

afterEach(cleanup);

const face = (container: HTMLElement) => container.firstElementChild as HTMLElement;

describe('ListFace', () => {
  test('is one aria-hidden span, kb-avatar kb-list-face, with no own mark and no size by default', () => {
    const { container } = render(<ListFace src="sq.webp" name="Pipewrench" own={false} />);
    expect(container.children).toHaveLength(1);
    const f = face(container);
    expect(f.tagName).toBe('SPAN');
    expect(f).toHaveClass('kb-avatar', 'kb-list-face');
    expect(f).toHaveAttribute('aria-hidden', 'true');
    expect(f.hasAttribute('data-kb-own')).toBe(false);
    expect(f.hasAttribute('data-kb-size')).toBe(false);
  });

  test('with a src, its one child is an img with that src, no alt text and lazy loading', () => {
    const { container } = render(<ListFace src="https://avatars.test/sq.webp" name="Pipewrench" own={false} />);
    const f = face(container);
    expect(f.children).toHaveLength(1);
    const img = f.firstElementChild as HTMLImageElement;
    expect(img.tagName).toBe('IMG');
    expect(img).toHaveAttribute('src', 'https://avatars.test/sq.webp');
    expect(img).toHaveAttribute('alt', '');
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(f.textContent).toBe('');
  });

  test('with no src there is no img, and its text is the name\'s first letter', () => {
    const { container } = render(<ListFace src={null} name="Pipewrench" own={false} />);
    const f = face(container);
    expect(f.querySelector('img')).toBeNull();
    expect(f.textContent).toBe('P');
  });

  test('the letter is the first code point, so a name that starts with an emoji is not split', () => {
    const { container } = render(<ListFace src={null} name="🎉Party" own={false} />);
    expect(face(container).textContent).toBe('🎉');
    expect(face(container).querySelector('img')).toBeNull();
  });

  test('own marks it with an empty data-kb-own, with a picture or a letter', () => {
    const a = render(<ListFace src="sq.webp" name="Pipewrench" own />);
    expect(face(a.container)).toHaveAttribute('data-kb-own', '');
    a.unmount();
    const b = render(<ListFace src={null} name="Pipewrench" own />);
    expect(face(b.container)).toHaveAttribute('data-kb-own', '');
  });

  test('size card marks it data-kb-size="card"; the line size, named or not, carries no mark', () => {
    const card = render(<ListFace src="sq.webp" name="Pipewrench" own={false} size="card" />);
    expect(face(card.container)).toHaveAttribute('data-kb-size', 'card');
    expect(face(card.container)).toHaveClass('kb-avatar', 'kb-list-face');
    card.unmount();
    const line = render(<ListFace src="sq.webp" name="Pipewrench" own={false} size="line" />);
    expect(line.container.firstElementChild!.hasAttribute('data-kb-size')).toBe(false);
  });
});

describe('ListWho', () => {
  test('is a span.kb-list-who holding a line face, then the children', () => {
    const { container } = render(<ListWho src="sq.webp" name="Pipewrench" own={false}><a href="/c/1">Pipewrench</a></ListWho>);
    const who = container.firstElementChild as HTMLElement;
    expect(who.tagName).toBe('SPAN');
    expect(who).toHaveClass('kb-list-who');
    expect(who.children).toHaveLength(2);
    const f = who.children[0] as HTMLElement;
    expect(f).toHaveClass('kb-avatar', 'kb-list-face');
    expect(f.hasAttribute('data-kb-size')).toBe(false);
    expect(f.querySelector('img')).toHaveAttribute('src', 'sq.webp');
    expect(who.children[1]).toBe(screen.getByRole('link'));
  });

  test('the face takes the name and the own mark; with no src it shows the letter', () => {
    const { container } = render(<ListWho src={null} name="Spritey" own><a href="/c/2">Spritey</a></ListWho>);
    const f = container.querySelector('.kb-list-face') as HTMLElement;
    expect(f.textContent).toBe('S');
    expect(f).toHaveAttribute('data-kb-own', '');
  });

  test('its accessible name is the children\'s alone', () => {
    const { container } = render(<ListWho src={null} name="Spritey" own={false}><a href="/c/2">Spritey</a></ListWho>);
    expect(screen.getByRole('link', { name: 'Spritey' })).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(1);
    /* the face is hidden from a reader, so what the box says in words is the name once */
    expect(container.querySelector('.kb-list-face')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('Avatar', () => {
  test('[holds] without lazy renders its img with no loading attribute', () => {
    const { container } = render(<Avatar src="sq.webp" name="Pipewrench" />);
    const img = container.querySelector('img')!;
    expect(img).toHaveAttribute('src', 'sq.webp');
    expect(img.hasAttribute('loading')).toBe(false);
  });
});
