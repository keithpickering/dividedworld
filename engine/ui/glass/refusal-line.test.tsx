/**
 * The refusal line (docs/plans/2026-11-28-refusal-sentences-design.md, sections 2.1 and 2.2): every refusal a screen draws is made into a
 * sentence at one display point, casing and a final stop only. A name that opens the line (the player's own masks, a card's key or name) keeps
 * its case, and nothing inside the text changes.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { RefusalLine, sentence, useRefusalNames } from './RefusalLine.tsx';

afterEach(cleanup);

describe('sentence', () => {
  test('capitalizes the first letter and adds a stop', () => {
    expect(sentence('that Turn was announced already', [])).toBe('That Turn was announced already.');
    expect(sentence('something went wrong. Try again', [])).toBe('Something went wrong. Try again.');
  });

  test('text that is already a sentence comes back the same', () => {
    for (const s of ["You're offline, so this was not sent.", 'Done!', 'Really?', 'Wait…']) expect(sentence(s, [])).toBe(s);
  });

  test('trailing spaces are trimmed before the stop', () => {
    expect(sentence('no such board  ', [])).toBe('No such board.');
    expect(sentence('Done!  ', [])).toBe('Done!');
  });

  test('nothing inside changes', () => {
    expect(sentence('that did not send: no such board', [])).toBe('That did not send: no such board.');
  });

  test('a name that opens the text keeps its case, matched only before a space or a non-letter', () => {
    expect(sentence('bob is locked out', ['bob'])).toBe('bob is locked out.');
    expect(sentence('bob: gone', ['bob'])).toBe('bob: gone.');
    expect(sentence('bob', ['bob'])).toBe('bob.');
    expect(sentence('bobby is here', ['bob'])).toBe('Bobby is here.');
  });

  test('text that starts with something other than a lowercase letter keeps it', () => {
    expect(sentence('"whoops" is face down', [])).toBe('"whoops" is face down.');
    expect(sentence('3 cards at most', [])).toBe('3 cards at most.');
  });

  test('a stop inside a closing quote or bracket is the stop, so none is added', () => {
    for (const s of ['He said "stop."', 'Done (really.)', 'Gone.”', 'Wait…\'']) expect(sentence(s, [])).toBe(s);
    expect(sentence('he said "stop"', [])).toBe('He said "stop".');
  });

  test('trailing whitespace of any kind is trimmed, and blank text stays empty', () => {
    expect(sentence('no such board\n', [])).toBe('No such board.');
    expect(sentence(' \n\t', [])).toBe('');
  });

  test('a letter whose capital is longer is left alone rather than adding letters', () => {
    expect(sentence('ßeta is gone', [])).toBe('ßeta is gone.');
  });

  test('the empty string stays empty', () => {
    expect(sentence('', [])).toBe('');
    expect(sentence('   ', [])).toBe('');
  });
});

describe('RefusalLine', () => {
  test('draws a p with role alert, passes className, id and data-* through', () => {
    render(<RefusalLine className="x" id="why" data-field="name">no such board</RefusalLine>);
    const line = screen.getByRole('alert');
    expect(line.tagName).toBe('P');
    expect(line).toHaveTextContent('No such board.');
    expect(line).toHaveClass('x');
    expect(line).toHaveAttribute('id', 'why');
    expect(line).toHaveAttribute('data-field', 'name');
  });

  test('as div draws a div', () => {
    render(<RefusalLine as="div">gone</RefusalLine>);
    expect(screen.getByRole('alert').tagName).toBe('DIV');
  });

  test('draws nothing for blank text', () => {
    const { container } = render(<RefusalLine>{'  \n'}</RefusalLine>);
    expect(container).toBeEmptyDOMElement();
  });

  test('draws nothing for null or an empty string', () => {
    const none = render(<RefusalLine>{null}</RefusalLine>);
    expect(none.container).toBeEmptyDOMElement();
    cleanup();
    const empty = render(<RefusalLine>{''}</RefusalLine>);
    expect(empty.container).toBeEmptyDOMElement();
  });

  test('with no PlayerProvider and no KayfaProvider it still renders, capitalized', () => {
    render(<RefusalLine>bob is locked out</RefusalLine>);
    expect(screen.getByRole('alert')).toHaveTextContent('Bob is locked out.');
  });

  test("inside a PlayerProvider, the player's own mask names keep their case", async () => {
    const fake = buildWorld();
    const ana = fake.seed.account('ana');
    fake.seed.character(ana, 'bob', 'face');
    fake.signInAs(ana);
    renderIn(fake, <RefusalLine>bob is locked out</RefusalLine>, { boot: await fake.boot() });
    expect(screen.getByRole('alert')).toHaveTextContent(/^bob is locked out\.$/);
  });

  test("inside a KayfaProvider, a card's key and name keep their case", () => {
    const card = testInstance.cards[0]!;
    const fake = buildWorld();
    renderIn(fake, <><RefusalLine>{`${card.key} is face down`}</RefusalLine><RefusalLine>{`${card.name.toLowerCase()} is gone`}</RefusalLine></>);
    const [byKey, byName] = screen.getAllByRole('alert');
    expect(byKey).toHaveTextContent(new RegExp(`^${card.key} is face down\\.$`));
    expect(byName).toHaveTextContent(new RegExp(`^${card.name.toLowerCase()} is gone\\.$`));
  });

  test("the names hold every card's name as well as its key", () => {
    function Names() { return <output>{JSON.stringify(useRefusalNames())}</output>; }
    renderIn(buildWorld(), <Names />);
    const names = JSON.parse(screen.getByRole('status').textContent ?? '[]') as string[];
    for (const card of testInstance.cards) {
      expect(names).toContain(card.key);
      expect(names).toContain(card.name);
    }
  });
});
