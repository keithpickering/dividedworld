import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { codewordHash } from '../../rules/emoji.ts';
import { axeViolations, describeViolations } from '../a11y.ts';
import { BbCode } from '../bbcode/render.tsx';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { RouterProvider } from '../router.tsx';
import { EmojiText, splitSecrets, type SecretEntry } from './SecretEmoji.tsx';

const ART = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>')}`;
const entry: SecretEntry = { hash: codewordHash(':example:'), name: 'a grinning face', art: ART };
const pool = new Map([[entry.hash, entry]]);
const withPool = (node: React.ReactNode) => (
  <RouterProvider><KayfaProvider value={{ ui: { secretEmoji: [entry] } } as unknown as Kayfa}>{node}</KayfaProvider></RouterProvider>
);

describe('splitSecrets', () => {
  test('cuts a codeword in the pool out of its text, case-folded, and leaves the rest as strings', () => {
    expect(splitSecrets('hi :example: there', pool)).toEqual(['hi ', { codeword: ':example:', entry }, ' there']);
    expect(splitSecrets(':EXAMPLE:', pool)).toEqual([{ codeword: ':example:', entry }]);
  });
  test('adjacent, nested, edge and punctuated runs', () => {
    const c = { codeword: ':example:', entry };
    expect(splitSecrets(':example::example:', pool)).toEqual([c, c]);
    expect(splitSecrets(':a_:example:', pool)).toEqual([':a_', c]);
    expect(splitSecrets(':example: end', pool)).toEqual([c, ' end']);
    expect(splitSecrets('start :example:', pool)).toEqual(['start ', c]);
    expect(splitSecrets('(:example:),', pool)).toEqual(['(', c, '),']);
    expect(splitSecrets('12:30:45', pool)).toEqual(['12:30:45']);
  });
  test('a codeword not in the pool, or no pool, is text', () => {
    expect(splitSecrets('a :other_1: b', pool)).toEqual(['a :other_1: b']);
    expect(splitSecrets('a :example: b', new Map())).toEqual(['a :example: b']);
  });
});

describe('a secret emoji drawn', () => {
  test('its picture is named by its spoken name and its codeword, and is not draggable', () => {
    render(withPool(<EmojiText text=":example:" />));
    const img = screen.getByRole('img', { name: 'a grinning face, :example:' });
    expect(img).toHaveAttribute('src', ART);
    expect(img).toHaveAttribute('draggable', 'false');
  });
  test('a chip\'s or button\'s picture takes no focus of its own', () => {
    const { container } = render(withPool(<EmojiText text=":example:" />));
    expect(container.querySelector('.kb-secret-emoji')).not.toHaveAttribute('tabindex');
  });
  test('in a post it carries a tip with its codeword, hidden from a screen reader', () => {
    const { container } = render(withPool(<BbCode text="hi :example:" />));
    const tip = container.querySelector('.kb-secret-tip');
    expect(tip).toHaveTextContent(':example:');
    expect(tip).toHaveAttribute('aria-hidden', 'true');
    expect(tip).toHaveAttribute('data-kb-quotable', 'shown');
    expect(container.querySelector('.kb-secret-emoji')).toHaveAttribute('tabindex', '-1');
  });
  test('text that is not in the pool is drawn as the text', () => {
    render(withPool(<EmojiText text=":other_1:" />));
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText(':other_1:')).toBeInTheDocument();
  });
  test('a post holding one has no accessibility violations', async () => {
    const { container } = render(withPool(<main><BbCode text="hi :example: there" /></main>));
    expect(describeViolations(await axeViolations(container))).toBe('');
  });
});
