// The window's state (docs/plans/2026-12-19-window-toy-plan.md, Task 2): `nextWindow` over the three states and four events, `isAway`, and an unknown event throwing an Error that names it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAway, nextWindow, type WindowEvent, type WindowState } from './window-state.ts';

test('open, minimize: becomes minimized', () => {
  const event: WindowEvent = { type: 'minimize' };
  assert.equal(nextWindow('open', event), 'minimized' satisfies WindowState);
});

test('open, open: becomes open', () => {
  const event: WindowEvent = { type: 'open' };
  assert.equal(nextWindow('open', event), 'open' satisfies WindowState);
});

test('open, armed: becomes open', () => {
  const event: WindowEvent = { type: 'armed' };
  assert.equal(nextWindow('open', event), 'open' satisfies WindowState);
});

test('open, moved (closes false): becomes open', () => {
  const event: WindowEvent = { type: 'moved', closes: false };
  assert.equal(nextWindow('open', event), 'open' satisfies WindowState);
});

test('open, moved (closes true): becomes closed', () => {
  const event: WindowEvent = { type: 'moved', closes: true };
  assert.equal(nextWindow('open', event), 'closed' satisfies WindowState);
});

test('minimized, minimize: becomes minimized', () => {
  const event: WindowEvent = { type: 'minimize' };
  assert.equal(nextWindow('minimized', event), 'minimized' satisfies WindowState);
});

test('minimized, open: becomes open', () => {
  const event: WindowEvent = { type: 'open' };
  assert.equal(nextWindow('minimized', event), 'open' satisfies WindowState);
});

test('minimized, armed: becomes open', () => {
  const event: WindowEvent = { type: 'armed' };
  assert.equal(nextWindow('minimized', event), 'open' satisfies WindowState);
});

test('minimized, moved (closes false): becomes open', () => {
  const event: WindowEvent = { type: 'moved', closes: false };
  assert.equal(nextWindow('minimized', event), 'open' satisfies WindowState);
});

test('minimized, moved (closes true): becomes closed', () => {
  const event: WindowEvent = { type: 'moved', closes: true };
  assert.equal(nextWindow('minimized', event), 'closed' satisfies WindowState);
});

test('closed, minimize: becomes closed', () => {
  const event: WindowEvent = { type: 'minimize' };
  assert.equal(nextWindow('closed', event), 'closed' satisfies WindowState);
});

test('closed, open: becomes open', () => {
  const event: WindowEvent = { type: 'open' };
  assert.equal(nextWindow('closed', event), 'open' satisfies WindowState);
});

test('closed, armed: becomes open', () => {
  const event: WindowEvent = { type: 'armed' };
  assert.equal(nextWindow('closed', event), 'open' satisfies WindowState);
});

test('closed, moved (closes false): becomes open', () => {
  const event: WindowEvent = { type: 'moved', closes: false };
  assert.equal(nextWindow('closed', event), 'open' satisfies WindowState);
});

test('closed, moved (closes true): becomes closed', () => {
  const event: WindowEvent = { type: 'moved', closes: true };
  assert.equal(nextWindow('closed', event), 'closed' satisfies WindowState);
});

test('isAway is false while open', () => {
  assert.equal(isAway('open'), false);
});

test('isAway is true while minimized', () => {
  assert.equal(isAway('minimized'), true);
});

test('isAway is true while closed', () => {
  assert.equal(isAway('closed'), true);
});

test('an unknown event throws an Error naming it', () => {
  assert.throws(() => nextWindow('open', { type: 'shrug' } as unknown as WindowEvent), (e: unknown) => e instanceof Error && e.message.includes('shrug'));
});
