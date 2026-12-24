import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ALERT_KINDS, WRITTEN_KINDS, DERIVED_KINDS, EVERYONE_KINDS, RULING_SUBS, CARD_ENDED_SUBS, CARD_ON_YOURS_SUBS, CONDUCT_SUBS, isWritten, isForEveryone } from './alerts.ts';

// The alerts design, section 2's catalog, as the plan's Task 3 names its keys.
const catalog = ['quote', 'cardOnYours', 'trapStruck', 'trapSprang', 'settlement', 'hint', 'followed', 'update', 'seasonNews', 'ruling', 'cardEnded', 'framed', 'mention', 'trophy', 'beltLost', 'beltBack', 'gift', 'conduct', 'tradeTaken', 'tradeExpired', 'tradeClosed'];

test('the catalog holds the design\'s kinds, each once', () => {
  assert.deepEqual([...ALERT_KINDS].sort(), [...catalog].sort());
  assert.equal(new Set(ALERT_KINDS).size, ALERT_KINDS.length);
});

test('written, derived and everyone\'s kinds partition the catalog: every kind is in exactly one', () => {
  const sets = [WRITTEN_KINDS, DERIVED_KINDS, EVERYONE_KINDS];
  for (const kind of ALERT_KINDS) {
    const holding = sets.filter((s) => (s as readonly string[]).includes(kind));
    assert.equal(holding.length, 1, `${kind} is in ${holding.length} of the three sets`);
  }
  const all = sets.flat();
  assert.equal(all.length, ALERT_KINDS.length, 'a set holds a kind the catalog does not');
  assert.deepEqual([...all].sort(), [...ALERT_KINDS].sort());
});

test('the settlement and followed threads are derived when read, never stored; everyone gets an update and season news', () => {
  assert.deepEqual([...WRITTEN_KINDS].sort(), ['beltBack', 'beltLost', 'cardEnded', 'cardOnYours', 'conduct', 'framed', 'gift', 'hint', 'mention', 'quote', 'ruling', 'tradeClosed', 'tradeExpired', 'tradeTaken', 'trapSprang', 'trapStruck', 'trophy']);
  assert.deepEqual([...DERIVED_KINDS].sort(), ['followed', 'settlement']);
  assert.deepEqual([...EVERYONE_KINDS].sort(), ['seasonNews', 'update']);
  assert.equal(isWritten('quote'), true);
  assert.equal(isWritten('settlement'), false);
  assert.equal(isWritten('update'), false);
  assert.equal(isForEveryone('update'), true);
  assert.equal(isForEveryone('hint'), false);
});

test('a ruling names what landed in its sub-key (rulings design, section 7)', () => {
  assert.deepEqual([...RULING_SUBS], ['warning', 'ban', 'fallTaken', 'reportJudged', 'reportRefunded', 'appealAnswered', 'appealRefunded', 'grouped', 'threadMoved', 'trophyReversed', 'pollClosed', 'gearGiven', 'letterChosen', 'letterNotChosen', 'letterRefunded', 'reclaimLanded', 'reclaimDropped', 'adopted', 'apologyReturned']);
  assert.deepEqual([...CARD_ENDED_SUBS], ['onYours', 'refunded']);
  assert.deepEqual([...CARD_ON_YOURS_SUBS], ['drew']);
  assert.deepEqual([...CONDUCT_SUBS], ['hide', 'hideUntilEdited', 'hideMoved', 'unhide', 'approve']);
});

test('each sub list holds no duplicate', () => {
  for (const subs of [RULING_SUBS, CARD_ENDED_SUBS, CARD_ON_YOURS_SUBS, CONDUCT_SUBS]) assert.equal(new Set(subs).size, subs.length);
});

test('the kinds in TypeScript are the kinds the toast choice accepts, in the column\'s check, set_preferences and the toastDefaults setting (the lists are one list)', () => {
  /* The latest redefinition of all three is 0484's (the Trading Post's three kinds, added last); 0480 added mentions, 0423 added the rulings and missing alerts, and 0213 added trophy, beltLost and beltBack the same way. */
  const sql = fs.readFileSync(path.join(import.meta.dirname, '../../supabase/migrations/0484_trade_moves.sql'), 'utf8');
  const lists = [...sql.matchAll(/array\[((?:'[A-Za-z]+',?\s*)+)\]/g)].map((m) => [...m[1]!.matchAll(/'([A-Za-z]+)'/g)].map((k) => k[1]!).sort());
  /* The migration redefines the check, set_preferences and settings_held with the trade kinds added; its other arrays are not kind lists. */
  /* The kind lists are the ones that name trapSprang. */
  const kindLists = lists.filter((l) => l.includes('trapSprang'));
  assert.equal(kindLists.length, 3, 'the check, the function and the setting each list the kinds');
  for (const list of kindLists) assert.deepEqual(list, [...ALERT_KINDS].sort());
});
