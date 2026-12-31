/** What moves the carousel's row to a chosen card: the value it opens on, one that arrives later, and the player's own pick. jsdom lays nothing out, so the row's lengths are given. */
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useState } from 'react';
import { buildWorld, renderIn } from '../test-world.tsx';
import { Carousel } from './Carousel.tsx';

const ITEMS = [{ key: 'a' }, { key: 'b' }, { key: 'c' }];
const scrollTo = vi.fn();
const intoView = vi.fn();
const was = { to: Element.prototype.scrollTo, view: Element.prototype.scrollIntoView };

/* Each card 300 wide in a column of 320: one whole at a time. */
beforeEach(() => {
  scrollTo.mockReset();
  intoView.mockReset();
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300);
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(320);
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(900);
  Element.prototype.scrollTo = scrollTo as unknown as typeof was.to;
  Element.prototype.scrollIntoView = intoView;
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); Element.prototype.scrollTo = was.to; Element.prototype.scrollIntoView = was.view; });

let give: (key: string) => void;
function Row({ first }: { readonly first: string | null }) {
  const [value, setValue] = useState(first);
  give = setValue;
  return (
    <Carousel
      role="radiogroup" label="Row" items={ITEMS} value={value} onChange={setValue}
      renderItem={(i, { selected, props }) => <label key={i.key} {...props}><input type="radio" name="r" checked={selected} onChange={() => setValue(i.key)} />{i.key}</label>}
    />
  );
}
const draw = (first: string | null) => renderIn(buildWorld(), <Row first={first} />);

test('a value it opens on is brought into view as it is drawn, not as one that arrived late', () => {
  draw('c');
  expect(intoView).toHaveBeenCalledTimes(1);
  expect(scrollTo).not.toHaveBeenCalled();
  expect(screen.getByRole('group', { name: 'Row' })).toHaveClass('kb-class-cards');
});

test('a first value that arrives late moves the row to its card, and never the page', () => {
  draw(null);
  act(() => give('c'));
  expect(scrollTo.mock.calls).toEqual([[{ left: 600 }]]);
  expect(intoView).not.toHaveBeenCalled();
});

test('a late value whose card is in view already moves nothing', () => {
  draw(null);
  act(() => give('a'));
  expect(scrollTo).not.toHaveBeenCalled();
});

test('only the first late value moves the row', () => {
  draw(null);
  act(() => give('c'));
  act(() => give('b'));
  expect(scrollTo).toHaveBeenCalledTimes(1);
});

test('a value that arrives while the player is in the row moves nothing', () => {
  draw(null);
  act(() => screen.getByRole('radio', { name: 'a' }).focus());
  act(() => give('c'));
  expect(screen.getByRole('radio', { name: 'c' })).toBeChecked();
  expect(scrollTo).not.toHaveBeenCalled();
});

test('the count names one card in view by its number alone, and several as a range', () => {
  const width = vi.spyOn(Element.prototype, 'clientWidth', 'get');
  const left = vi.spyOn(Element.prototype, 'scrollLeft', 'get').mockReturnValue(300);
  width.mockReturnValue(320);
  draw(null);
  expect(document.querySelector('.kb-class-count')).toHaveTextContent(/^2 of 3$/u);
  width.mockReturnValue(620);
  left.mockReturnValue(0);
  act(() => { document.querySelector('.kb-class-grid')!.dispatchEvent(new Event('scroll')); });
  expect(document.querySelector('.kb-class-count')).toHaveTextContent(/^1–2 of 3$/u);
});
