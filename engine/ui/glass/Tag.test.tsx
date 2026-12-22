/**
 * Tag (the glass look plan, Task 7; the glass language design, section 9): the chip's tones. The drawing is tabs.css's, read here as the rules it holds.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test, vi } from 'vitest';
import { renderInWorld } from '../test-world.tsx';
import { Tag } from './Tag.tsx';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = (name: string) => fs.readFileSync(path.join(here, name), 'utf8');
const sheet = (name: string) => source(name).replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the rules whose selector list contains exactly `selector`, whitespace squashed. */
function declsOf(css: string, selector: string): Record<string, string> {
  const squash = (x: string) => x.replace(/\s+/g, ' ').trim();
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!m[1]!.split(/,(?![^(]*\))/).map(squash).includes(selector)) continue;
    for (const d of m[2]!.split(';')) {
      const i = d.indexOf(':');
      if (i > 0) out[d.slice(0, i).trim()] = squash(d.slice(i + 1));
    }
  }
  return out;
}

describe('Tag', () => {
  test('a lead is the chip\'s first child, before its words and outside their upright; with none the words come first', () => {
    const { container } = renderInWorld(<Tag tone="outline" lead={<i data-testid="lead" />}>Toad</Tag>);
    const tag = container.querySelector('.kb-glass-tag')!;
    expect([...tag.children].map((c) => c.tagName)).toEqual(['I', 'SPAN']);
    expect(tag.lastElementChild).toHaveClass('kb-glass-upright');
    expect(tag.lastElementChild).toHaveTextContent('Toad');
  });

  test('a class\'s chip carries its lead too, and so does the outline a bad key falls back to', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const key of ['heel', 'Not A Key']) {
      const { container, unmount } = renderInWorld(<Tag tone={{ class: key }} lead={<i />}>Toad</Tag>);
      expect(container.querySelector('.kb-glass-tag')!.firstElementChild!.tagName, key).toBe('I');
      unmount();
    }
    warn.mockRestore();
  });

  test('a skewed chip with its label upright, in the label role, as a span with no role of its own', () => {
    const { container } = renderInWorld(<Tag tone="yours">Yours</Tag>);
    const tag = container.querySelector('.kb-glass-tag')!;
    expect(tag.tagName).toBe('SPAN');
    expect(tag).toHaveClass('kb-glass-skew-tag');
    expect(tag).toHaveAttribute('data-kb-tone', 'yours');
    expect(tag.firstElementChild).toHaveClass('kb-glass-upright');
    expect(tag).toHaveTextContent('Yours');
    expect(tag.getAttribute('role')).toBeNull();
    expect(declsOf(sheet('tabs.css'), '.kb-glass-tag')['font']).toBe('var(--kb-glass-type-label)');
  });

  test('outline is the pane\'s edge and the text color', () => {
    const { container } = renderInWorld(<Tag tone="outline">Open</Tag>);
    expect(container.querySelector('.kb-glass-tag')).toHaveAttribute('data-kb-tone', 'outline');
    /* The tones as drawn in every mode but forced colors, whose own rules follow them. */
    const css = sheet('tabs.css');
    const drawn = css.slice(0, css.lastIndexOf('@media (forced-colors: active)'));
    expect(declsOf(css, ".kb-glass-tag[data-kb-tone='outline']")['color']).toBe('var(--kb-glass-text)');
    expect(declsOf(drawn, ".kb-glass-tag[data-kb-tone='yours']")['background']).toBe('var(--kb-glass-neon)');
    expect(declsOf(drawn, ".kb-glass-tag[data-kb-tone='yours']")['color']).toBe('var(--kb-glass-ink-neon)');
  });

  test('a class\'s tone reads the instance\'s fill and ink for that key, falls back to the outline look where the instance has none, and names no class itself', () => {
    const { container } = renderInWorld(<Tag tone={{ class: 'zesty' }}>Zesty</Tag>);
    const tag = container.querySelector<HTMLElement>('.kb-glass-tag')!;
    expect(tag).toHaveAttribute('data-kb-tone', 'class');
    /* Each property reads the key's own token and, where the instance wrote none for it, the outline tone's: no fill, the text color and the controls' flat hairline for a ring (the glass flat controls design, section 3). */
    expect(tag.style.getPropertyValue('--kb-tag-fill')).toBe('var(--kb-glass-class-zesty-fill, transparent)');
    expect(tag.style.getPropertyValue('--kb-tag-ink')).toBe('var(--kb-glass-class-zesty-ink, var(--kb-glass-text))');
    expect(tag.style.getPropertyValue('--kb-tag-ring')).toBe('var(--kb-glass-class-zesty-fill, var(--kb-glass-control-edge))');
    for (const old of ['--kb-tag-ring-hi', '--kb-tag-ring-lo', '--kb-tag-ring-warm']) expect(tag.style.getPropertyValue(old)).toBe('');
    const css = sheet('tabs.css');
    expect(declsOf(css, ".kb-glass-tag[data-kb-tone='class']")['color']).toBe('var(--kb-tag-ink)');
    /* A flat face, as every resting control's: one fill and one ring, no gradient. */
    expect(declsOf(css, ".kb-glass-tag[data-kb-tone='class']")['background']).toBe('var(--kb-tag-fill)');
    expect(declsOf(css, ".kb-glass-tag[data-kb-tone='class']")['border-color']).toBe('var(--kb-tag-ring)');
    expect(css.match(/\.kb-glass-tag\[data-kb-tone='class'\]\s*\{[^}]*\}/u)![0]).not.toMatch(/gradient/u);
    /* Neither the part nor its sheet spells a class out: only the key the caller gives. */
    expect(css).not.toMatch(/--kb-glass-class-/u);
    expect(source('Tag.tsx').replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/--kb-glass-class-[a-z]/u);
  });

  test('a class\'s fill is the tag\'s background color, so the measurement reads the ground its ink stands on (e2e/glass-text-page.ts reads a background color, not a gradient layer)', () => {
    expect(declsOf(sheet('tabs.css'), ".kb-glass-tag[data-kb-tone='class']")['background']).toBe('var(--kb-tag-fill)');
  });

  test('a key that could not name a token is the outline tone and says so in development, rather than writing a property that is never read', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      for (const bad of ['Zesty', 'two words', 'a;b', '', 'a)b']) {
        const { container, unmount } = renderInWorld(<Tag tone={{ class: bad }}>Odd</Tag>);
        const tag = container.querySelector<HTMLElement>('.kb-glass-tag')!;
        expect(tag, bad).toHaveAttribute('data-kb-tone', 'outline');
        expect(tag.getAttribute('style') ?? '', bad).not.toContain('--kb-glass-class-');
        unmount();
      }
      expect(warn).toHaveBeenCalledTimes(5);
      expect(String(warn.mock.calls[0]![0])).toMatch(/Tag: class key/u);
      const ok = renderInWorld(<Tag tone={{ class: 'a-b-2' }}>Fine</Tag>);
      expect(ok.container.querySelector('.kb-glass-tag')).toHaveAttribute('data-kb-tone', 'class');
      expect(warn).toHaveBeenCalledTimes(5);
    } finally { warn.mockRestore(); }
  });

  test('in forced colors the tones are told apart: yours is a system fill, a class has an inner ring, outline has neither', () => {
    const css = sheet('tabs.css');
    const forced = css.slice(css.lastIndexOf('@media (forced-colors: active)'));
    expect(declsOf(forced, ".kb-glass-tag[data-kb-tone='yours']")).toMatchObject({ background: 'Highlight', color: 'HighlightText' });
    expect(declsOf(forced, ".kb-glass-tag[data-kb-tone='class']")).toMatchObject({ outline: 'var(--kb-glass-line-edge) solid ButtonText', 'outline-offset': '-3px' });
    expect(declsOf(forced, ".kb-glass-tag[data-kb-tone='outline']")).toEqual({});
  });
});
