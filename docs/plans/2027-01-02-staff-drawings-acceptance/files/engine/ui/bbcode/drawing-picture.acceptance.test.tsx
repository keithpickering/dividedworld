// Acceptance for Task 1 of docs/plans/2027-01-02-staff-drawings-plan.md: a drawing as it is shown in the app.
import { describe, expect, test } from 'vitest';
import { BbCode } from './render.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';

const url = (file: string) => `https://files.example/drawings/${file}`;

function shown(body: string): HTMLImageElement[] {
  const fake = buildWorld();
  (fake as unknown as { drawingUrl: (file: string) => string }).drawingUrl = url;
  const view = renderIn(fake, <BbCode text={body} />);
  const found = [...view.container.querySelectorAll('img')];
  view.unmount();
  return found;
}

describe('a drawing in a post', () => {
  test('5 is an image of class kb-bb-img at the address the backend gives for its file', () => {
    const found = shown('[img]drawing:a1-b2.png[/img]');
    expect(found).toHaveLength(1);
    expect(found[0]!.className).toBe('kb-bb-img');
    expect(found[0]!.getAttribute('src')).toBe(url('a1-b2.png'));
  });

  test('5 has its words as its alt', () => {
    expect(shown('[img=a red hat]drawing:a1-b2.png[/img]')[0]?.getAttribute('alt')).toBe('a red hat');
  });

  test('5 with no words says it is a drawing by the staff', () => {
    expect(shown('[img]drawing:a1-b2.png[/img]')[0]?.getAttribute('alt')).toBe('A drawing by the staff');
  });
});
