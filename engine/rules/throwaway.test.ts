import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isThrowaway } from './throwaway.ts';

test('a listed domain, its subdomains and its capitals are throwaways', () => {
  for (const a of ['x@mailinator.com', 'x@MAILINATOR.com', ' x@sub.mailinator.com ', 'x@a.b.c.mailinator.com', '\tx@mailinator.com\n']) assert.equal(isThrowaway(a), true, a);
});
test('providers, look-alike suffixes, a bare domain, a dot-ended or empty domain are not', () => {
  for (const a of ['x@gmail.com', 'x@xmailinator.example', 'mailinator.com', '', '@', 'x@', 'x@com', 'x@mailinator.com.evil.test']) assert.equal(isThrowaway(a), false, a);
});
test('a domain written with its root dot is the same domain: the dot does not slip past the list', () => {
  for (const a of ['x@mailinator.com.', 'x@sub.mailinator.com.', 'x@MAILINATOR.COM. ']) assert.equal(isThrowaway(a), true, a);
  assert.equal(isThrowaway('x@gmail.com.'), false);
});
test('the domain is what follows the last @', () => {
  assert.equal(isThrowaway('mailinator.com@gmail.com'), false);
  assert.equal(isThrowaway('a@gmail.com@mailinator.com'), true);
});
test('the list holds none of the providers the refresh refuses', () => {
  for (const d of ['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'yahoo.com', 'icloud.com', 'proton.me', 'protonmail.com', 'aol.com', 'gmx.com']) assert.equal(isThrowaway(`x@${d}`), false, d);
});
