import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { buildWorld, renderIn } from './test-world.tsx';
import { useShownTitle, useTitle } from './title.ts';

function Page({ page }: { readonly page: string | null }) {
  useTitle(page);
  return <p data-testid="shown">{useShownTitle()}</p>;
}

const SITE = { copy: { siteName: 'Test Site' } };

describe('the page title', () => {
  test('a page sets document.title to "<page> - <site>" and the shown title reads the same', () => {
    renderIn(buildWorld(), <Page page="General" />, SITE);
    expect(document.title).toBe('General - Test Site');
    expect(screen.getByTestId('shown').textContent).toBe('General - Test Site');
  });

  test('null is the site name alone', () => {
    renderIn(buildWorld(), <Page page={null} />, SITE);
    expect(document.title).toBe('Test Site');
    expect(screen.getByTestId('shown').textContent).toBe('Test Site');
  });

  test('a change of page rewrites it, and unmounting keeps the last one (a loading page keeps the title it had)', () => {
    const first = renderIn(buildWorld(), <Page page="One" />, SITE);
    expect(document.title).toBe('One - Test Site');
    first.unmount();
    expect(document.title).toBe('One - Test Site');
    renderIn(buildWorld(), <Page page="Two" />, SITE);
    expect(document.title).toBe('Two - Test Site');
  });

  test('a page that something else retitled gets its title back when its screen sets it again', () => {
    const { unmount } = renderIn(buildWorld(), <Page page="One" />, SITE);
    document.title = 'Something else';
    unmount();
    renderIn(buildWorld(), <Page page="One" />, SITE);
    expect(document.title).toBe('One - Test Site');
  });

  test('with no KayfaProvider a screen renders and no title is written', () => {
    document.title = 'Left alone';
    render(<Page page="General" />);
    expect(document.title).toBe('Left alone');
  });
});
