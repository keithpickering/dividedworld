/** The small words of copy: a share of a vote for a card's payout (Mooch's 0.1, Toll's 0.5, 4D Chess's 1), a name's article, and a Random Event's line cut around the item it names. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { eventWords, fractionWords, shareWords, withArticle } from './copy-words.ts';

describe('a share of a vote, in words', () => {
  test('says the shares a card pays plainly: a vote, half a vote, a tenth of a vote', () => {
    assert.equal(shareWords(1), 'a vote');
    assert.equal(shareWords(0.5), 'half a vote');
    assert.equal(shareWords(0.1), 'a tenth of a vote');
  });
  test('says a share it has no word for as a percent, and a larger one as votes, so a retuned card is still said true', () => {
    assert.equal(shareWords(0.25), 'a quarter of a vote');
    assert.equal(shareWords(0.2), 'a fifth of a vote');
    assert.equal(shareWords(0.75), 'three quarters of a vote');
    assert.equal(shareWords(0.15), '15% of a vote');
    assert.equal(shareWords(2), '2 votes');
    assert.equal(shareWords(1.5), '1.5 votes');
  });
});

describe('a share as a bare fraction of something', () => {
  const table: ReadonlyArray<readonly [number, string]> = [[1, 'all'], [0.75, 'three quarters'], [0.5, 'half'], [0.25, 'a quarter'], [0.2, 'a fifth'], [0.1, 'a tenth'], [0.15, '15%']];
  for (const [share, words] of table) test(`${share} is "${words}"`, () => assert.equal(fractionWords(share), words));
});

describe('a name after its article', () => {
  const said = (article: 'a' | 'an', names: readonly string[]) => { for (const name of names) test(`${article} ${name}`, () => assert.equal(withArticle(name), `${article} ${name}`)); };
  /* The letter says the sound. */
  said('an', ['Orange Beanie', 'autocorrect', 'Eyepatch', 'It\'s Curtains', 'Ultra Happy Heart', 'Umbrella Hat', 'Uninvited Guest', 'Usher Cap']);
  said('a', ['Beanie', 'Hall Pass', 'You Were Saying?', 'THIS', 'Whoops!']);
  /* A mark before the name is not said. */
  said('an', ['"I Really Wish" Button', '(Odd) Sock']);
  said('a', ['"Kick Me" Sign']);
  /* A vowel letter said "you" or "won". */
  said('a', ['Unicorn Horn', 'Uniform', 'Unique Hat', 'Union Cap', 'Unit', 'Universal Remote', 'Used Sock', 'Utility Belt', 'Ukulele', 'UFO', 'Unicycle', 'European Beret', 'Ewe Mask', 'One-Hit Wonder', 'One', 'Once-Over', 'Onesie', 'Ouija Board', 'U-Boat']);
  said('an', ['Onerous Task']);
  /* A letter said by its name. */
  said('an', ['X-Ray Specs', 'L Plate', 'A-Frame']);
  said('a', ['T-Shirt', 'Xylophone', 'Lens', 'S\'more', 'M’Lady Fedora']);
  /* A silent h. */
  said('an', ['Hourglass', 'Honest Mistake', 'Honorary Cap', 'Heirloom Ring']);
  said('a', ['Honey Badger', 'Heist Mask', 'Hound Mask']);
  /* Names the rules on their letters would misread: a silent-h look-alike, and a "u" said "you" or by its name. */
  said('a', ['Honolulu Shirt', 'Unanimous Vote', 'Uranium Ring', 'USB Stick']);
  /* A number, by how it is read. */
  said('an', ['8 Ball', '80s Headband', '11th Hour', '18 Wheeler']);
  said('a', ['4D Chess', '1UP', '10-Gallon Hat', '110 Percent', '180 Turn']);
});

describe('a Random Event\'s line around its item', () => {
  const filled = (line: string, item: string | null) => eventWords(line, item).join(item ?? '');
  test('the article before the item suits its name, at the head of the line and inside it', () => {
    assert.deepEqual(eventWords('You find a {item} under a bench.', 'Orange Beanie'), ['You find an ', ' under a bench.']);
    assert.deepEqual(eventWords('A {item} falls out.', 'Autocorrect'), ['An ', ' falls out.']);
    assert.equal(filled('You find a {item} under a bench.', 'Beanie'), 'You find a Beanie under a bench.');
  });
  test('an article written "an" is put right the other way', () => {
    assert.equal(filled('An {item} falls out of an oak.', 'Beanie'), 'A Beanie falls out of an oak.');
  });
  test('only an article just before the item is touched', () => {
    assert.equal(filled('You find a loose {item} in a pocket.', 'Autocorrect'), 'You find a loose Autocorrect in a pocket.');
    assert.equal(filled('You meet Anna {item} and Dr. B-a {item}.', 'Autocorrect'), 'You meet Anna Autocorrect and Dr. B-a Autocorrect.');
    assert.equal(filled('A sofa {item}, a', 'Autocorrect'), 'A sofa Autocorrect, a');
    assert.equal(filled('A sofa {item} and the {item}.', 'Autocorrect'), 'A sofa Autocorrect and the Autocorrect.');
    assert.equal(filled('{item}, a hat', 'Autocorrect'), 'Autocorrect, a hat');
    assert.equal(filled('It is a', 'Autocorrect'), 'It is a');
  });
  test('each place the line names the item is put right', () => {
    assert.equal(filled('A {item}? Yes, a {item}.', 'Autocorrect'), 'An Autocorrect? Yes, an Autocorrect.');
  });
  test('a line with no item is left as it is', () => {
    assert.deepEqual(eventWords('A {item} fell.', null), ['A ', ' fell.']);
  });
});

describe('a name spoken of as a pair', () => {
  const filled = (line: string) => eventWords(line, 'Shades', true).join('Shades');
  test('is "a pair of", whatever its first letter', () => {
    for (const name of ['Shades', 'Orange Mittens', '3D Glasses']) assert.equal(withArticle(name, true), `a pair of ${name}`);
    assert.equal(withArticle('Orange Beanie', false), 'an Orange Beanie');
  });
  test('the article before the item becomes "a pair of", and keeps its capital', () => {
    assert.equal(filled('You find a {item} under a bench.'), 'You find a pair of Shades under a bench.');
    assert.equal(filled('An {item} fell.'), 'A pair of Shades fell.');
    assert.equal(filled('A {item}? Yes, a {item}.'), 'A pair of Shades? Yes, a pair of Shades.');
  });
  test('with no article just before the item, nothing is added', () => {
    assert.equal(filled('You find the {item}.'), 'You find the Shades.');
    assert.equal(filled('You found {item}.'), 'You found Shades.');
    assert.equal(filled('You find a loose {item}.'), 'You find a loose Shades.');
  });
});
