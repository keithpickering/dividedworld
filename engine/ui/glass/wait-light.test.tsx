/**
 * The light on links and tabs, past the plan's acceptance (wait-light.acceptance.test.tsx): both sides of the flag, and the rules of
 * the line and the text light, which only a browser draws (e2e/wait-light.spec.ts).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Routes, type Route } from '../routes.tsx';
import { renderInWorld } from '../test-world.tsx';
import { GlassWaits } from '../wait.ts';
import { GlassLink } from './Link.tsx';
import { Tabs } from './Tabs.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole('link', { name })); });

const routes: Route[] = [
  { path: '/', render: () => <p>here</p> },
  { path: '/t/:id', load: () => new Promise<unknown>(() => undefined), key: (p) => p.id!, render: () => <p>there</p> },
];

function mount(element: React.ReactElement) {
  renderInWorld(<><GlassWaits value={true}>{element}</GlassWaits><Routes routes={routes} /></>, { path: '/' });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
}

const row = <Tabs as="nav" label="Places" current="one" items={[{ id: 'one', label: 'One', to: '/' }, { id: 'two', label: 'Two', to: '/t/two' }]} />;

describe('dark, the drawings are as they were', () => {
  test('a GlassLink has the spinner after its words from the press', async () => {
    where.value = 'deployed';
    mount(<GlassLink to="/t/a">Go</GlassLink>);
    await press('Go');
    const link = screen.getByRole('link', { name: 'Go' });
    expect(link.lastElementChild).toHaveClass('kb-spinner');
    await tick(500);
    expect(link.querySelector('.kb-wait-line')).toBeNull();
    expect(link).not.toHaveAttribute('data-kb-waiting');
  });

  test('a link tab has its spinner over its words and no line', async () => {
    where.value = 'deployed';
    mount(row);
    await press('Two');
    await tick(500);
    const two = screen.getByRole('link', { name: 'Two' });
    expect(two.querySelector('.kb-spinner')).not.toBeNull();
    expect(two.querySelector('.kb-wait-line')).toBeNull();
    expect(two).toHaveAttribute('aria-busy', 'true');
  });
});

test('lit, a tab row holds no spinner at all, and a waiting link tab says its wait is its own', async () => {
  mount(row);
  expect(document.querySelector('.kb-tabs .kb-spinner')).toBeNull();
  await press('Two');
  await tick(150);
  const two = screen.getByRole('link', { name: 'Two' });
  expect(two).toHaveAttribute('data-kb-waiting', 'own');
  expect(two.querySelector('.kb-spinner')).toBeNull();
});

describe('the sheets', () => {
  const sheet = (name: string) => readFileSync(resolve(process.cwd(), 'engine/ui', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  /** The declarations of the rules whose selector list contains exactly `selector`, whitespace squashed. */
  function declsOf(css: string, selector: string): Record<string, string> {
    const squash = (x: string) => x.replace(/\s+/g, ' ').trim();
    const out: Record<string, string> = {};
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!m[1]!.split(/,(?![^(]*\))/).map(squash).includes(selector)) continue;
      for (const d of m[2]!.split(';')) {
        const i = d.indexOf(':');
        if (i > 0) out[squash(d.slice(0, i))] = squash(d.slice(i + 1));
      }
    }
    return out;
  }
  const css = sheet('glass/wait.css');
  const TEXT = "[data-kb-waiting='text'][data-kb-pending][href]";

  test('a box link places its line at no weight; the line is at its foot, inside it, and takes no pointer', () => {
    expect(declsOf(css, ":where([data-kb-waiting='box'])")).toEqual({ position: 'relative' });
    expect(declsOf(css, '.kb-wait-line')).toMatchObject({ position: 'absolute', 'inset-inline': '0', bottom: '0', height: '4px', overflow: 'hidden', 'pointer-events': 'none' });
    expect(declsOf(css, '.kb-wait-line::after')['animation']).toBe('kb-wait-line 0.95s linear infinite');
  });

  test('a link of words is lit by its own background, one length along all its lines, again until the wait ends', () => {
    expect(declsOf(css, TEXT)).toMatchObject({ 'box-decoration-break': 'slice', '-webkit-box-decoration-break': 'slice', animation: 'kb-wait-text 0.95s linear infinite' });
    expect(declsOf(css, TEXT)['background-size']).toBe('300% 3px, 100% 3px');
  });

  test('with motion off both are a solid line 3px thick, by the player\'s setting and by the device\'s', () => {
    for (const root of [":root[data-kb-motion='reduce']", ":root:not([data-kb-motion='full'])"]) {
      expect(declsOf(css, `${root} .kb-wait-line`)).toMatchObject({ height: '3px', background: 'currentColor' });
      expect(declsOf(css, `${root} .kb-wait-line::after`)).toMatchObject({ content: 'none' });
      expect(declsOf(css, `${root} ${TEXT}`)).toMatchObject({ animation: 'none', 'background-size': '100% 3px' });
    }
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  });

  test('forced colors drops gradients and repaints fills, so the line is the system highlight and a link of words is underlined in it', () => {
    const forced = css.slice(css.indexOf('@media (forced-colors: active)'));
    expect(declsOf(forced, '.kb-wait-line')['background']).toBe('Highlight !important');
    expect(declsOf(forced, TEXT)).toMatchObject({ 'text-decoration-line': 'underline', 'text-decoration-color': 'Highlight', 'text-decoration-thickness': '3px' });
  });

  test('a tab keeps its words while busy unless a spinner takes their place, and its line stands above its bar', () => {
    const tabs = sheet('glass/tabs.css');
    expect(declsOf(tabs, ".kb-glass-tab[aria-busy='true'] .kb-glass-label:not(:only-child)")['opacity']).toBe('0');
    expect(declsOf(tabs, ".kb-glass-tab[aria-busy='true'] .kb-glass-label")['opacity']).toBeUndefined();
    expect(declsOf(tabs, '.kb-glass-tab-bar + .kb-wait-line')['bottom']).toBe('var(--kb-glass-line-mark)');
  });

  test('where the current tab\'s bar is down its side the line is at the foot, and on the phone, where Settings\' bar is at the foot again, above it', () => {
    expect(declsOf(sheet('glass/tabs.css'), ".kb-tabs[data-kb-direction='down'] .kb-glass-tab-bar + .kb-wait-line")['bottom']).toBe('0');
    const nav = ":where(:root[data-kb-layout='phone']) .kb-tabs.kb-settings-nav[data-kb-direction='down']";
    const account = sheet('account/account.css');
    expect(declsOf(account, `${nav} > .kb-tabs-list > li > .kb-glass-tab > .kb-glass-tab-bar`)['inset-block']).toBe('auto 0');
    expect(declsOf(account, `${nav} .kb-glass-tab-bar + .kb-wait-line`)['bottom']).toBe('var(--kb-glass-line-mark)');
  });

  test('the line stands above the bar of the menu\'s current tab and of its strip\'s current link', () => {
    for (const link of ['.kb-glass-menu-tab', '.kb-glass-menu-strip-link']) {
      expect(declsOf(sheet('glass/shell.css'), `${link}[aria-current='page'] > .kb-wait-line`)['bottom']).toBe('var(--kb-glass-line-mark)');
    }
  });

  test('Back\'s line lies on the glass\'s ground, so a light theme\'s button under it at large text does not swallow it', () => {
    const line = declsOf(sheet('glass/shell.css'), '.kb-glass-menu-back > .kb-wait-line');
    expect(line['background']).toBe('color-mix(in srgb, currentColor var(--kb-glass-strength-mid), var(--kb-glass-ground))');
    expect(line['box-shadow']).toBe('0 -2px 0 var(--kb-glass-ground)');
  });

  test('the archive\'s dates are dressed without dressing the line, which is a span in the same link', () => {
    const updates = sheet('updates/updates.css');
    expect(declsOf(updates, '.kb-updates-archive a span:not(.kb-wait-line)')['color']).toBe('var(--kb-glass-text-2)');
    expect(declsOf(updates, '.kb-updates-archive a span')).toEqual({});
  });
});
