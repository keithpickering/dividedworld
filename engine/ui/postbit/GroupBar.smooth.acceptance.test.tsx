/**
 * Acceptance (the bar styles plan, Task 3): a group's bar says its ground (plain or stripe) and, where the instance gave the
 * group a 144 by 19 picture, that picture, for the stylesheet to draw in the gel, flat and pixel styles. An office bar is
 * always plain and never smooth. The stylesheet is the builder's own tests'.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { GroupBar, OfficeBar } from './GroupBar.tsx';

afterEach(cleanup);

const look = { key: 'regulars', name: 'Regulars', badge: 'Regular', color: '#2f6fb0', stripe: false };
const striped = { ...look, stripe: true };
const prop = (el: HTMLElement, name: string) => el.style.getPropertyValue(name);
/** The one span the bar renders, with its words as it holds them. */
const bar = (container: HTMLElement): HTMLElement => {
  expect(container.children).toHaveLength(1);
  const el = container.firstElementChild as HTMLElement;
  expect(el.tagName).toBe('SPAN');
  expect(el.classList.contains('kb-group-bar')).toBe(true);
  expect(el.children).toHaveLength(0);
  expect(el.textContent).toBe('Regular');
  return el;
};

type Row = { readonly name: string; readonly look: typeof look; readonly art?: string; readonly smooth?: string; readonly ground: 'plain' | 'stripe'; readonly smoothMark: boolean; readonly smoothValue: string; readonly face: string };
const rows: readonly Row[] = [
  { name: 'stripe false, neither picture', look, ground: 'plain', smoothMark: false, smoothValue: '', face: 'hatch' },
  { name: 'stripe true, neither picture', look: striped, ground: 'stripe', smoothMark: false, smoothValue: '', face: 'stripe' },
  { name: 'stripe false, art only', look, art: '/a/cores.png', ground: 'plain', smoothMark: false, smoothValue: '', face: 'art' },
  { name: 'stripe true, art only', look: striped, art: '/a/cores.png', ground: 'stripe', smoothMark: false, smoothValue: '', face: 'art' },
  { name: 'stripe false, smooth only', look, smooth: '/a/cores.svg', ground: 'plain', smoothMark: true, smoothValue: 'url("/a/cores.svg")', face: 'hatch' },
  { name: 'stripe true, smooth only', look: striped, smooth: '/a/cores.svg', ground: 'stripe', smoothMark: true, smoothValue: 'url("/a/cores.svg")', face: 'stripe' },
  { name: 'stripe false, both pictures', look, art: '/a/cores.png', smooth: '/a/cores.svg', ground: 'plain', smoothMark: true, smoothValue: 'url("/a/cores.svg")', face: 'art' },
  { name: 'a smooth URL with a quote and parentheses', look, smooth: '/a/co"re(s).svg', ground: 'plain', smoothMark: true, smoothValue: 'url("/a/co\\"re\\(s\\).svg")', face: 'hatch' },
];

describe('the group bar: ground, smooth and face', () => {
  test.each(rows)('$name', (row) => {
    const { container } = render(<GroupBar look={row.look} art={row.art} smooth={row.smooth} />);
    const el = bar(container);
    expect(el.getAttribute('data-kb-ground')).toBe(row.ground);
    expect(el.hasAttribute('data-kb-smooth')).toBe(row.smoothMark);
    if (row.smoothMark) expect(el.getAttribute('data-kb-smooth')).toBe('');
    expect(prop(el, '--kb-bar-smooth')).toBe(row.smoothValue);
    expect(el.getAttribute('data-kb-face')).toBe(row.face);
  });

  const blanks: readonly (readonly [string, typeof look, 'plain' | 'stripe', string])[] = [
    ["''", look, 'plain', 'hatch'],
    ["'   '", look, 'plain', 'hatch'],
    ["'' on a striped group", striped, 'stripe', 'stripe'],
    ["'   ' on a striped group", striped, 'stripe', 'stripe'],
  ];
  test.each(blanks)('an empty or blank smooth (%s) is none', (name, l, ground, face) => {
    const { container } = render(<GroupBar look={l} smooth={name.startsWith("'   '") ? '   ' : ''} />);
    const el = bar(container);
    expect(el.getAttribute('data-kb-ground')).toBe(ground);
    expect(el.hasAttribute('data-kb-smooth')).toBe(false);
    expect(prop(el, '--kb-bar-smooth')).toBe('');
    expect(el.getAttribute('data-kb-face')).toBe(face);
  });

  test('[holds] --kb-bar-art is unchanged by smooth, and the color and the absence of data-kb-stripe stay', () => {
    const { container } = render(<GroupBar look={look} art="/a/cores.png" smooth="/a/cores.svg" />);
    const el = container.firstElementChild as HTMLElement;
    expect(prop(el, '--kb-bar-art')).toBe('url("/a/cores.png")');
    expect(prop(el, '--kb-group-color')).toBe('#2f6fb0');
    expect(el.hasAttribute('data-kb-stripe')).toBe(false);
    const smoothOnly = render(<GroupBar look={look} smooth="/a/cores.svg" />);
    expect(prop(smoothOnly.container.firstElementChild as HTMLElement, '--kb-bar-art')).toBe('');
  });

  test('[holds] the words are the badge, else the name, as on main', () => {
    const a = render(<GroupBar look={look} smooth="/a/cores.svg" />);
    expect(a.container.firstElementChild?.textContent).toBe('Regular');
    const b = render(<GroupBar look={{ ...look, badge: undefined }} smooth="/a/cores.svg" />);
    expect(b.container.lastElementChild?.textContent).toBe('Regulars');
  });
});

describe('the office bar: always plain, never smooth', () => {
  const cases: readonly (readonly ['boss' | 'mod', string | undefined])[] = [['boss', undefined], ['boss', '#aa3322'], ['mod', undefined], ['mod', '#2244aa']];
  test.each(cases)('the %s office, color %s', (office, color) => {
    const { container } = render(<OfficeBar office={office} color={color} />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.getAttribute('data-kb-ground')).toBe('plain');
    expect(el.hasAttribute('data-kb-smooth')).toBe(false);
    expect(prop(el, '--kb-bar-smooth')).toBe('');
  });
});
