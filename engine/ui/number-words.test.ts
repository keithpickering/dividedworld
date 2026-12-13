import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { countWords, numberWords } from './number-words.ts';

describe('numberWords', () => {
  test('says every whole number in words, hyphenating the tens', () => {
    assert.equal(numberWords(0), 'zero');
    assert.equal(numberWords(6), 'six');
    assert.equal(numberWords(13), 'thirteen');
    assert.equal(numberWords(20), 'twenty');
    assert.equal(numberWords(42), 'forty-two');
    assert.equal(numberWords(100), 'one hundred');
    assert.equal(numberWords(305), 'three hundred five');
    assert.equal(numberWords(1000), 'one thousand');
    assert.equal(numberWords(2026), 'two thousand twenty-six');
    assert.equal(numberWords(1_000_001), 'one million one');
    assert.equal(numberWords(999_999_999), 'nine hundred ninety-nine million nine hundred ninety-nine thousand nine hundred ninety-nine');
  });
  test('has a word for every number under twenty and every ten up to ninety', () => {
    const under20 = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
    under20.forEach((word, n) => assert.equal(numberWords(n), word));
    const tens = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
    tens.forEach((word, i) => assert.equal(numberWords((i + 2) * 10), word));
  });
  test('says a negative number with "minus"', () => {
    assert.equal(numberWords(-3), 'minus three');
  });
  test('leaves in digits what it cannot say: a fraction, a billion or more, and anything not finite', () => {
    assert.equal(numberWords(1.5), '1.5');
    assert.equal(numberWords(1_000_000_000), '1000000000');
    assert.equal(numberWords(Number.NaN), 'NaN');
    assert.equal(numberWords(Number.POSITIVE_INFINITY), 'Infinity');
  });
});

describe('countWords', () => {
  test('spells out zero through nine, and gives digits from ten up', () => {
    assert.equal(countWords(0), 'zero');
    assert.equal(countWords(1), 'one');
    assert.equal(countWords(9), 'nine');
    assert.equal(countWords(10), '10');
    assert.equal(countWords(500), '500');
  });
  test('gives digits for a fraction or a negative number', () => {
    assert.equal(countWords(2.5), '2.5');
    assert.equal(countWords(-1), '-1');
  });
});
