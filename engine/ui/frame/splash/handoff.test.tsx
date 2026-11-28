import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { claimSplash, takeSplashLanding, useEndSplash } from './handoff.ts';

const root = document.documentElement;
function End() { useEndSplash(); return null; }
const put = () => {
  document.body.insertAdjacentHTML('afterbegin', '<div id="kb-splash"></div>');
  root.classList.add('kb-splash-js');
  root.setAttribute('aria-busy', 'true');
};
beforeEach(() => { document.getElementById('kb-splash')?.remove(); takeSplashLanding(); });
afterEach(() => { cleanup(); root.classList.remove('kb-splash-js'); root.removeAttribute('aria-busy'); document.getElementById('kb-splash')?.remove(); });

test('claiming marks the splash so the script\'s limit stands down', () => {
  put();
  claimSplash();
  expect(document.getElementById('kb-splash')?.hasAttribute('data-kb-claimed')).toBe(true);
});

test('claiming with no splash does nothing', () => {
  expect(() => claimSplash()).not.toThrow();
});

test('ending removes the splash, the root\'s aria-busy and its class; a second end is a no-op', () => {
  put();
  render(<End />);
  expect(document.getElementById('kb-splash')).toBeNull();
  expect(root.hasAttribute('aria-busy')).toBe(false);
  expect(root.classList.contains('kb-splash-js')).toBe(false);
  expect(takeSplashLanding()).toBe(true);
  render(<End />);
  expect(takeSplashLanding()).toBe(false);
});

test('takeSplashLanding is true once after an end, and false when no splash was showing', () => {
  render(<End />);
  expect(takeSplashLanding()).toBe(false);
  put();
  render(<End />);
  expect(takeSplashLanding()).toBe(true);
  expect(takeSplashLanding()).toBe(false);
});

test('a landing not taken in the commit that ended the splash is dropped, so a later meter starts empty', async () => {
  put();
  render(<End />);
  await Promise.resolve();
  expect(takeSplashLanding()).toBe(false);
});
