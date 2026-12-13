/**
 * Acceptance (the group bars plan, Task 3): a group's bar and a staff office's bar are one span of real text, and say
 * their face (hatch, stripe or art) and their color for the stylesheet to draw.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { GroupBar, OFFICE_WORDS, OfficeBar } from './GroupBar.tsx';

afterEach(cleanup);

const look = { key: 'regulars', name: 'Regulars', badge: 'Regular', color: '#2f6fb0', stripe: false };

/** The one element a bar renders, asserted to be a span with the class and only its words as text. */
const bar = (container: HTMLElement, words: string): HTMLElement => {
  expect(container.children).toHaveLength(1);
  const el = container.firstElementChild as HTMLElement;
  expect(el.tagName).toBe('SPAN');
  expect(el.classList.contains('kb-group-bar')).toBe(true);
  expect(el.children).toHaveLength(0);
  expect(el.querySelector('img')).toBeNull();
  expect(el.textContent).toBe(words);
  return el;
};
const prop = (el: HTMLElement, name: string) => el.style.getPropertyValue(name);

describe('the group bar', () => {
  test('[holds] says the badge as text', () => {
    const { container } = render(<GroupBar look={look} />);
    expect(container.firstElementChild?.textContent).toBe('Regular');
  });

  test('[holds] says the name as text when the group has no badge', () => {
    const { container } = render(<GroupBar look={{ ...look, badge: undefined }} />);
    expect(container.firstElementChild?.textContent).toBe('Regulars');
  });

  test('[holds] carries the group color as --kb-group-color', () => {
    const { container } = render(<GroupBar look={look} />);
    expect((container.firstElementChild as HTMLElement).style.getPropertyValue('--kb-group-color')).toBe('#2f6fb0');
  });

  test('a plain group is a hatch face with the badge and the color, and no art', () => {
    const { container } = render(<GroupBar look={look} />);
    const el = bar(container, 'Regular');
    expect(el.getAttribute('data-kb-face')).toBe('hatch');
    expect(prop(el, '--kb-group-color')).toBe('#2f6fb0');
    expect(prop(el, '--kb-bar-art')).toBe('');
    expect(el.hasAttribute('data-kb-stripe')).toBe(false);
    expect(el.hasAttribute('data-kb-office')).toBe(false);
  });

  test('a group with no badge says its name on a hatch face', () => {
    const { container } = render(<GroupBar look={{ ...look, badge: undefined }} />);
    const el = bar(container, 'Regulars');
    expect(el.getAttribute('data-kb-face')).toBe('hatch');
    expect(prop(el, '--kb-group-color')).toBe('#2f6fb0');
    expect(prop(el, '--kb-bar-art')).toBe('');
  });

  test('a striped group is a stripe face, without the old data-kb-stripe', () => {
    const { container } = render(<GroupBar look={{ ...look, stripe: true }} />);
    const el = bar(container, 'Regular');
    expect(el.getAttribute('data-kb-face')).toBe('stripe');
    expect(prop(el, '--kb-group-color')).toBe('#2f6fb0');
    expect(prop(el, '--kb-bar-art')).toBe('');
    expect(el.hasAttribute('data-kb-stripe')).toBe(false);
    expect(el.hasAttribute('data-kb-office')).toBe(false);
  });

  test('a group with art is an art face that names its picture', () => {
    const { container } = render(<GroupBar look={look} art="/a/cores.png" />);
    const el = bar(container, 'Regular');
    expect(el.getAttribute('data-kb-face')).toBe('art');
    expect(prop(el, '--kb-group-color')).toBe('#2f6fb0');
    expect(prop(el, '--kb-bar-art')).toBe('url("/a/cores.png")');
    expect(el.hasAttribute('data-kb-stripe')).toBe(false);
    expect(el.hasAttribute('data-kb-office')).toBe(false);
  });

  test('a striped group with art is an art face', () => {
    const { container } = render(<GroupBar look={{ ...look, stripe: true }} art="/a/cores.png" />);
    const el = bar(container, 'Regular');
    expect(el.getAttribute('data-kb-face')).toBe('art');
    expect(prop(el, '--kb-group-color')).toBe('#2f6fb0');
    expect(prop(el, '--kb-bar-art')).toBe('url("/a/cores.png")');
    expect(el.hasAttribute('data-kb-stripe')).toBe(false);
  });

  test("the words are the instance's, never uppercased in the text", () => {
    const { container } = render(<GroupBar look={{ ...look, badge: "Teacher's Pet" }} />);
    const el = bar(container, "Teacher's Pet");
    expect(el.getAttribute('data-kb-face')).toBe('hatch');
  });
});

describe('the office bar', () => {
  test('the words are fixed: Administrator and Moderator', () => {
    expect({ ...OFFICE_WORDS }).toEqual({ boss: 'Administrator', mod: 'Moderator' });
  });

  test('boss says Administrator in the office color on a hatch face', () => {
    const { container } = render(<OfficeBar office="boss" color="#b3261e" />);
    const el = bar(container, 'Administrator');
    expect(el.getAttribute('data-kb-office')).toBe('boss');
    expect(el.getAttribute('data-kb-face')).toBe('hatch');
    expect(prop(el, '--kb-group-color')).toBe('#b3261e');
    expect(prop(el, '--kb-bar-art')).toBe('');
  });

  test('mod says Moderator in the office color on a hatch face', () => {
    const { container } = render(<OfficeBar office="mod" color="#2e7d4f" />);
    const el = bar(container, 'Moderator');
    expect(el.getAttribute('data-kb-office')).toBe('mod');
    expect(el.getAttribute('data-kb-face')).toBe('hatch');
    expect(prop(el, '--kb-group-color')).toBe('#2e7d4f');
    expect(prop(el, '--kb-bar-art')).toBe('');
  });

  test('an office with no color sets no --kb-group-color', () => {
    const { container } = render(<OfficeBar office="boss" />);
    const el = bar(container, 'Administrator');
    expect(el.getAttribute('data-kb-office')).toBe('boss');
    expect(el.getAttribute('data-kb-face')).toBe('hatch');
    expect(prop(el, '--kb-group-color')).toBe('');
    expect(prop(el, '--kb-bar-art')).toBe('');
  });
});
