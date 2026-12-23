// The throwaway list (docs/plans/2026-12-18-one-account-plan.md, Task 4; boundary engine/rules/throwaway.ts): isThrowaway on the Spec's addresses.
//
// Not decided by the Spec, so not asserted: which other domains the list holds (only the two the Spec names, mailinator.com and guerrillamail.com, and that the
// providers the refresh tool refuses are not on it), an address with more than one '@', and an empty string.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isThrowaway } from './throwaway.ts';

test('an address on the list is a throwaway, whatever its case, and whatever surrounds it', () => {
  assert.equal(isThrowaway('x@mailinator.com'), true);
  assert.equal(isThrowaway('x@MAILINATOR.com'), true);
  assert.equal(isThrowaway(' x@sub.mailinator.com '), true);
  assert.equal(isThrowaway('x@guerrillamail.com'), true);
});

test('an address on a subdomain of a listed domain is a throwaway, at any depth', () => {
  assert.equal(isThrowaway('x@a.b.mailinator.com'), true);
  assert.equal(isThrowaway('x@Deep.Sub.GuerrillaMail.COM'), true);
});

test('an address of a mail provider, or of a domain that only ends in a listed name, is not', () => {
  assert.equal(isThrowaway('x@gmail.com'), false);
  assert.equal(isThrowaway('x@outlook.com'), false);
  assert.equal(isThrowaway('x@proton.me'), false);
  assert.equal(isThrowaway('x@plainmailinator.com'), false);
});

test('an address with no @ is not a throwaway, even where it is a listed domain', () => {
  assert.equal(isThrowaway('mailinator.com'), false);
  assert.equal(isThrowaway('  mailinator.com '), false);
});

test('the answer for a throwaway and for a provider differ in one run, so a function that answers one way is caught', () => {
  assert.notEqual(isThrowaway('x@mailinator.com'), isThrowaway('x@gmail.com'));
});
