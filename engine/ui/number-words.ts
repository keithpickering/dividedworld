/**
 * Numbers said in words, for copy a player reads.
 *
 * Copy follows the usual style for prose: a count from zero through nine is spelled out and one from 10 up is given in digits
 * (`countWords`), and a number that opens a sentence is spelled out whatever its size (`numberWords`). Aura, prices and other
 * figures with decimals are not counts and stay in digits wherever they stand.
 *
 * Pure: no React, no settings. The Strategy Guide's reader (engine/ui/guide/markdown.ts) says its `{{setting:…}}` counts through
 * these, so a setting written into prose follows the style whatever value a retune gives it.
 */

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const SCALES: readonly (readonly [number, string])[] = [[1_000_000, 'million'], [1_000, 'thousand']];

/** Below a thousand: "forty-two", "three hundred five". */
function hundreds(n: number): string {
  const parts: string[] = [];
  if (n >= 100) { parts.push(`${ONES[Math.floor(n / 100)]} hundred`); n %= 100; }
  if (n >= 20) parts.push(n % 10 === 0 ? TENS[Math.floor(n / 10)]! : `${TENS[Math.floor(n / 10)]}-${ONES[n % 10]}`);
  else if (n > 0) parts.push(ONES[n]!);
  return parts.join(' ');
}

/**
 * A whole number in words, American style with no "and": 42 is "forty-two", 2026 "two thousand twenty-six", -3 "minus three". A fraction,
 * anything a billion or more across, and anything not finite are given in digits, as `String` gives them.
 */
export function numberWords(n: number): string {
  if (!Number.isInteger(n) || Math.abs(n) >= 1_000_000_000) return String(n);
  if (n < 0) return `minus ${numberWords(-n)}`;
  if (n === 0) return ONES[0]!;
  const parts: string[] = [];
  let rest = n;
  for (const [size, name] of SCALES) {
    if (rest >= size) { parts.push(`${hundreds(Math.floor(rest / size))} ${name}`); rest %= size; }
  }
  if (rest > 0) parts.push(hundreds(rest));
  return parts.join(' ');
}

/** A count inside a sentence: zero through nine in words, anything else (10 and up, a fraction, a negative) in digits. */
export function countWords(n: number): string {
  return Number.isInteger(n) && n >= 0 && n <= 9 ? ONES[n]! : String(n);
}
