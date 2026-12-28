// Acceptance (docs/plans/2026-12-28-staff-quotes-plan.md, Task 1): outerQuotes, the Act of each real quote that stands inside no other real quote.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from './parse.ts';
import { outerQuotes } from './visible.ts';

const A = 'aaaaaaaa-0000-4000-8000-00000000000a';
const B = 'bbbbbbbb-0000-4000-8000-00000000000b';
const C = 'cccccccc-0000-4000-8000-00000000000c';
const q = (act: string, words = 'words') => `[quote=${act}]${words}[/quote]`;
const of = (body: string, forged?: ReadonlySet<string>) => outerQuotes(parse(body, undefined, forged));

test('lists each quoted Act, lowercase, in the order the quotes open', () => {
  assert.deepEqual(of(`${q(B.toUpperCase())} no ${q(A)} yes`), [B, A], 'two quotes, the first written in capitals');
});

test('lists an Act quoted twice once, at its first place', () => {
  assert.deepEqual(of(`${q(A)} x ${q(B)} y ${q(A.toUpperCase())}`), [A, B], 'a second quote of the same post adds nothing');
});

test('lists a quote inside bold, a list or a spoiler', () => {
  assert.deepEqual(of(`[b]${q(A)}[/b] [list][*]${q(B)}[/list] [spoiler]${q(C)}[/spoiler]`), [A, B, C], 'quotes inside other tags');
});

test('lists no quote that stands inside another real quote', () => {
  assert.deepEqual(of(q(A, `${q(B)} and more`)), [A], 'the nested quote');
  assert.deepEqual(of(`${q(A, q(B))} ${q(B)}`), [A, B], 'a post quoted inside a quote and again on its own is listed for the second');
});

test('lists a real quote that stands inside a counterfeit one', () => {
  assert.deepEqual(of(`[quote=Somebody]${q(B)}[/quote]`), [B], 'a quote by name is no real quote');
  assert.deepEqual(of(q(A, q(B)), new Set([A])), [B], 'a forged quote is no real quote');
});

test('lists no tag written in code or noparse', () => {
  assert.deepEqual(of(`[code]${q(A)}[/code] [noparse]${q(B)}[/noparse] ${q(C)}`), [C], 'only the quote outside them');
});

test('lists nothing where there is no real quote', () => {
  assert.deepEqual(of('plain words [quote=Somebody]said[/quote]'), [], 'no real quote');
});
