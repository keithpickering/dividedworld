/**
 * The camera finds Playwright's headless shell wherever this machine put it: a browsers folder holds `chromium_headless_shell-<build>`,
 * and under it one folder per platform holds the executable. Each test builds a folder shaped like one layout and asks for the path.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findHeadlessShell, browserRoots, chromiumArgs, loadPage, Cdp, pageScripts, checkScore } from './camera.mjs';
import { scoreScript } from '../deck/score.mjs';

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

const make = (...parts) => {
  const dir = mkdtempSync(join(tmpdir(), 'kb-camera-test-'));
  const file = join(dir, ...parts);
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, '');
  return { dir, file };
};

test('the Linux layout: chrome-headless-shell under a platform folder', () => {
  const { dir, file } = make('chromium_headless_shell-1243', 'chrome-headless-shell-linux64', 'chrome-headless-shell');
  assert.equal(findHeadlessShell([dir], 'linux'), file);
});

test('the older Linux name: headless_shell', () => {
  const { dir, file } = make('chromium_headless_shell-1000', 'chrome-linux', 'headless_shell');
  assert.equal(findHeadlessShell([dir], 'linux'), file);
});

test('the Windows layout: the executable ends in .exe', () => {
  const { dir, file } = make('chromium_headless_shell-1200', 'chrome-win', 'headless_shell.exe');
  assert.equal(findHeadlessShell([dir], 'win32'), file);
});

test('the newest build wins', () => {
  const { dir } = make('chromium_headless_shell-1000', 'chrome-linux', 'headless_shell');
  const newer = join(dir, 'chromium_headless_shell-1243', 'chrome-headless-shell-linux64', 'chrome-headless-shell');
  mkdirSync(join(newer, '..'), { recursive: true });
  writeFileSync(newer, '');
  assert.equal(findHeadlessShell([dir], 'linux'), newer);
});

test('builds are ordered by number, not by spelling', () => {
  const { dir } = make('chromium_headless_shell-999', 'chrome-linux', 'headless_shell');
  const newer = join(dir, 'chromium_headless_shell-1243', 'chrome-headless-shell-linux64', 'chrome-headless-shell');
  mkdirSync(join(newer, '..'), { recursive: true });
  writeFileSync(newer, '');
  assert.equal(findHeadlessShell([dir], 'linux'), newer);
});

test('roots are tried in order, and a missing root is skipped', () => {
  const { dir, file } = make('chromium_headless_shell-1243', 'x', 'chrome-headless-shell');
  assert.equal(findHeadlessShell([join(dir, 'nowhere'), dir], 'linux'), file);
});

test('an executable of the other platform is not found', () => {
  const { dir } = make('chromium_headless_shell-1200', 'chrome-win', 'headless_shell.exe');
  assert.throws(() => findHeadlessShell([dir], 'linux'));
});

test('none found: the error names every place looked', () => {
  const a = mkdtempSync(join(tmpdir(), 'kb-camera-test-'));
  const b = join(a, 'missing');
  assert.throws(() => findHeadlessShell([a, b], 'linux'), (/** @type {Error} */ e) => e.message.includes(a) && e.message.includes(b));
});

test('the roots, in order: PLAYWRIGHT_BROWSERS_PATH, /opt/pw-browsers, LOCALAPPDATA, ~/.cache', () => {
  const roots = browserRoots({ PLAYWRIGHT_BROWSERS_PATH: '/p', LOCALAPPDATA: '/l' }, '/h');
  assert.deepEqual(roots, ['/p', '/opt/pw-browsers', join('/l', 'ms-playwright'), join('/h', '.cache', 'ms-playwright')]);
  assert.deepEqual(browserRoots({}, '/h'), ['/opt/pw-browsers', join('/h', '.cache', 'ms-playwright')]);
});

/* The camera's launch flags and init scripts. */

test('Chromium is always started with --no-sandbox, root or not (CI is not root and has no usable sandbox)', () => {
  assert.ok(chromiumArgs('/tmp/p').includes('--no-sandbox'));
});

test('init scripts are given to the page before it is navigated, in the order given, and none means navigation alone', async () => {
  const sent = [];
  const S = async (method, params) => { sent.push([method, params]); };
  await loadPage(S, 'https://example.test/story', ['window.__a = "one"', 'window.__b = "two"']);
  assert.deepEqual(sent, [
    ['Page.addScriptToEvaluateOnNewDocument', { source: 'window.__a = "one"' }],
    ['Page.addScriptToEvaluateOnNewDocument', { source: 'window.__b = "two"' }],
    ['Page.navigate', { url: 'https://example.test/story' }],
  ]);
  sent.length = 0;
  await loadPage(S, 'https://example.test/story');
  assert.deepEqual(sent, [['Page.navigate', { url: 'https://example.test/story' }]]);
});

/* A CDP call or event still waited on when the socket closes is refused, never left pending: Chromium may close the socket before it
 * answers Browser.close, and a camera's close() that waits on that answer would hang its caller with nothing left to wake it. */

/** A socket that sends nowhere and closes when told. */
const deadEnd = () => Object.assign(new EventTarget(), { send() {} });
/** How `p` settled within 200 ms: 'resolved', 'rejected: <message>' or 'pending'. */
const settled = (p) => Promise.race([p.then(() => 'resolved', (e) => `rejected: ${e.message}`), sleep(200).then(() => 'pending')]);

test('a call waiting when the socket closes is rejected, not left pending', async () => {
  const ws = deadEnd();
  const cdp = new Cdp(ws);
  const call = cdp.send('Browser.close');
  ws.dispatchEvent(new Event('close'));
  assert.match(await settled(call), /^rejected: Browser\.close: /u);
  assert.equal(cdp.waiting.size, 0);
});

test('a call made after the socket closed is rejected at once', async () => {
  const ws = deadEnd();
  const cdp = new Cdp(ws);
  ws.dispatchEvent(new Event('close'));
  assert.match(await settled(cdp.send('Page.navigate')), /^rejected: Page\.navigate: /u);
});

test('an event waited on when the socket closes is rejected, and so is one waited on after', async () => {
  const ws = deadEnd();
  const cdp = new Cdp(ws);
  const event = cdp.once('Emulation.virtualTimeBudgetExpired');
  ws.dispatchEvent(new Event('close'));
  assert.match(await settled(event), /^rejected: Emulation\.virtualTimeBudgetExpired: /u);
  assert.match(await settled(cdp.once('Page.loadEventFired')), /^rejected: Page\.loadEventFired: /u);
});

test('pageScripts: with the score on, its recorder comes first, so an init script that makes an AudioContext is recorded; off, init as given', () => {
  assert.deepEqual(pageScripts(['a', 'b'], true), [scoreScript(), 'a', 'b']);
  assert.deepEqual(pageScripts(['a', 'b'], false), ['a', 'b']);
});

test('checkScore: a score with no faults is returned as it is; one with faults throws, naming the first (relative to zero) and the count', () => {
  const ok = { zero: 1, events: [], faults: [], buffers: {}, bytes: {}, media: {} };
  assert.equal(checkScore(ok), ok);
  const bad = { ...ok, zero: 1, faults: [{ t: 3.25, message: 'score: GainNode has no "pan"' }, { t: 4, message: 'other' }] };
  assert.throws(() => checkScore(bad), (/** @type {Error} */ e) => /2 times/.test(e.message) && /2\.250 s/.test(e.message) && /GainNode has no "pan"/.test(e.message) && !/other/.test(e.message));
  assert.throws(() => checkScore({ ...bad, faults: [bad.faults[0]] }), /1 time[^s]/);
});
