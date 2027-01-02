import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { instanceProblems, settingsProblems } from '../../engine/rules/instance.ts';
import { instance, playtestInstance } from './index.ts';
import { defaults, playtest, playtestOverrides } from './settings.ts';
import { reactions } from './reactions.ts';
import { QUADRANTS } from '../../engine/rules/types.ts';
import { hintPatterns } from '../../engine/rules/hints.ts';
import { hintWords } from './ui/hint-words.ts';
import { laughTrack } from './cards/laugh-track.ts';

test('the defaults hold every setting the engine reads, in range', () => {
  assert.deepEqual(settingsProblems(defaults), []);
});

test('the one-account door and link signals are given (in range: the test above): the Cloudflare header names the IP (one-account design, sections 3 and 5)', () => {
  assert.deepEqual(defaults.door, { ipHeader: 'cf-connecting-ip', perIp: 10, perAddress: 3, minSeconds: 2, throwaway: true });
  assert.deepEqual(defaults.linkSignals, { votes: 10, days: 14, share: 0.5, networkDays: 30 });
});

test('the toast defaults are the alerts design\'s section 8: news of your own characters toasts, followed threads, hints and season news do not', () => {
  // A trophy given, a belt lost and a belt come back are news of the player's own characters (the cosmetics plan, Task 12), and so is a
  // post that mentions one (the mentions plan, Task 7); and so is the end of the player's own trade offer (the Trading Post plan, Task 4).
  assert.deepEqual([...defaults.toastDefaults].sort(), ['beltBack', 'beltLost', 'cardEnded', 'cardOnYours', 'mention', 'quote', 'ruling', 'settlement', 'tradeClosed', 'tradeExpired', 'tradeTaken', 'trapSprang', 'trapStruck', 'trophy', 'update']);
  assert.deepEqual(playtest.toastDefaults, defaults.toastDefaults);
  assert.deepEqual(settingsProblems({ ...defaults, toastDefaults: ['quote', 'quote'] }).length > 0, true, 'a kind named twice is a problem');
});

test('the playtest settings hold every setting the engine reads, in range', () => {
  assert.deepEqual(settingsProblems(playtest), []);
});

test('the defaults are the design\'s section 10 table, in hundredths of an orb', () => {
  assert.equal(defaults.walletCap, 600);
  assert.equal(defaults.vote, 10);
  assert.equal(defaults.halving, 0.5);
  assert.equal(defaults.debateDays, 3);
  assert.equal(defaults.reactionCap, 3);
  assert.equal(defaults.pollOptionsMax, 10);
  assert.equal(defaults.pollQuestionMax, 200);
  assert.equal(defaults.pollOptionMax, 100);
  assert.deepEqual(defaults.pollLastsMin, { unit: 'hour', count: 1 });
  assert.deepEqual(defaults.pollLastsMax, { unit: 'day', count: 14 });
  assert.equal(defaults.crowdPayEach, 4);
  assert.equal(defaults.crowdFloor, 2);
  assert.equal(defaults.crowdPayMost, 10);
  assert.equal(defaults.warmConnections, 2);
  assert.equal(defaults.charactersPerPlayer, 6);
  assert.deepEqual(defaults.seasonLength, { unit: 'month', count: 3 });
  assert.deepEqual(defaults.turnCooldown, { unit: 'day', count: 21 });
  assert.equal(defaults.registrationMode, 'invite');
  assert.equal(defaults.postMaxLength, 20_000);
  assert.equal(defaults.titleMaxLength, 120);
  assert.equal(defaults.postsPerPage, 20);
  assert.equal(defaults.hotReplies, 10);
  assert.deepEqual(defaults.presenceWindow, { unit: 'minute', count: 5 });
  assert.equal(defaults.presenceNames, 15);
  assert.equal(defaults.presencePollSeconds, 30);
  assert.match(defaults.settlementCron, /^\d+ \d+ \* \* \*$/, 'daily');
});

test('the clock is the launch design\'s (section 5): settlement at 10:00 UTC, the meeting an hour later, three-month seasons, a Turn every 21 days', () => {
  assert.equal(defaults.settlementCron, '0 10 * * *');
  assert.equal(defaults.meetingCron, '0 11 * * *');
  assert.deepEqual(defaults.seasonLength, { unit: 'month', count: 3 });
  assert.deepEqual(defaults.turnCooldown, { unit: 'day', count: 21 });
});

test('the classes\' and cards\' numbers are the table\'s, as settings', () => {
  assert.deepEqual(defaults.economy, {
    'lurker.earlyPlayers': 3, 'lurker.earlyMatch': 10, 'lurker.crowd': 3, 'lurker.spunThreadRepliers': 3, 'lurker.spunThread': 20,
    'lurker.postsAllowed': 3, 'lurker.overPosting': -10,
    'tweener.catalyst': 20, 'tweener.catalystVoices': 3, 'tweener.catalystReturned': 2,
    'heel.saltyOutdraws': 20, 'heel.heatVotes': 2,
    'face.cardOutdraws': -20,
    'jabroni.saltyLanded': 20, 'jabroni.groanVotes': 2,
    'technician.evergreen': 5, 'technician.evergreenDays': 3,
    'whoops.perLength': 25, 'whoops.lengthStep': 1000, 'whoops.mostAdded': 100,
    'consoleSlog.perLength': 25, 'consoleSlog.lengthStep': 500, 'consoleSlog.mostAdded': 200,
    'autocorrect.perVolume': 25, 'autocorrect.volumeStep': 100, 'autocorrect.mostAdded': 100, 'autocorrect.holdHours': 24, 'hotBox.holdHours': 24,
    'laughTrack.perPlace': 5, 'laughTrack.freePlaces': 5, 'laughTrack.mostAdded': 100,
    'youWereSaying.baseTokens': 50, 'youWereSaying.stepTokens': 50, 'youWereSaying.stepPrice': 25, 'youWereSaying.mostTokens': 300,
    'itsCurtains.secondAdd': 100, 'itsCurtains.thirdAdd': 200,
    'cutToPieces.add24': 200, 'cutToPieces.add48': 600,
    'jimmyWails.gift1': 10, 'jimmyWails.gift2': 25, 'jimmyWails.gift3': 50, 'jimmyWails.gift4': 100, 'jimmyWails.overhead': 25,
    'machine.pullMost': 2, 'machine.moveDaysMost': 7, 'machine.repriceLeast': 50, 'machine.repriceMost': 200, 'machine.flashHoursLeast': 24, 'machine.flashHoursMost': 48,
  });
  assert.ok(Object.isFrozen(defaults.economy));
});

test('every card set face down stays set a week if nothing springs it', () => {
  assert.deepEqual(defaults.setLasts, { unit: 'day', count: 7 });
});

test('the playtest overrides are separate values, not edits of the defaults', () => {
  assert.deepEqual(playtestOverrides, { seasonLength: { unit: 'week', count: 3 }, turnCooldown: { unit: 'day', count: 7 } });
  assert.deepEqual(defaults.seasonLength, { unit: 'month', count: 3 });
  assert.deepEqual(defaults.turnCooldown, { unit: 'day', count: 21 });
  assert.deepEqual(playtest.seasonLength, { unit: 'week', count: 3 });
  assert.deepEqual(playtest.turnCooldown, { unit: 'day', count: 7 });
  assert.notEqual(playtest, defaults);
  assert.ok(Object.isFrozen(defaults), 'the defaults cannot be edited in place');
  assert.ok(Object.isFrozen(defaults.seasonLength) && Object.isFrozen(defaults.turnCooldown), 'not even their spans');
  assert.throws(() => { (defaults.seasonLength as { count: number }).count = 99; }, TypeError);
  const { seasonLength: _s, turnCooldown: _t, ...restPlaytest } = playtest;
  const { seasonLength: _s2, turnCooldown: _t2, ...restDefaults } = defaults;
  assert.deepEqual(restPlaytest, restDefaults, 'the playtest changes only what it overrides');
});

test('every reaction key is unique, plain, and has a quadrant', () => {
  const keys = reactions.map((r) => r.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const r of reactions) {
    assert.match(r.key, /^[a-z][a-z0-9-]*$/, `${r.key} is a plain key, safe in SQL and a URL`);
    assert.ok(QUADRANTS.includes(r.quadrant), `${r.key} has a quadrant`);
  }
});

test('the system settings are the plan\'s numbers, and the System is switched on', () => {
  assert.equal(defaults.systemEnabled, true);
  assert.match(defaults.meetingCron, /^\d+ \d+ \* \* \*$/, 'daily');
  assert.notEqual(defaults.meetingCron, defaults.settlementCron);
  assert.deepEqual(defaults.phases.honeymoon, { days: 14, weeklyMoves: 2, bankCap: 4, moveExpiryMostDays: 7 });
  assert.deepEqual(defaults.phases.reign, { weeklyMoves: 5, bankCap: 10, moveExpiryMostDays: 28 });
  assert.deepEqual(defaults.phases.meltdown, { days: 21, weeklyMoves: 8, bankCap: 14, moveExpiryMostDays: 42 });
  assert.equal(defaults.inheritanceGraceDays, 3);
  assert.equal(defaults.rosterRecentExcluded, 2);
  assert.equal(defaults.structuralHoldHours, 24);
  assert.equal(defaults.boardNameMaxLength, 60);
  assert.equal(defaults.demandCheckMinutes, 5);
  assert.equal(defaults.demandChecksPerTick, 40);
  assert.deepEqual(defaults.modBots, { allowanceMost: 3, ruleDaysMost: 7, visitHours: { least: 2, most: 12 }, patrolsPerDay: 6, patrolSample: 5, patrolPool: 20, reportPrice: 25, reportsPerDay: 3, judgmentsPerDay: 60, filingLinesPerDay: 60, appealPrice: 50, tailHours: 24, cap: { punishments: 3, days: 7 }, filingCron: '*/5 * * * *', filingGraceMinutes: 10, quizQuestionsPerDay: 60, quizWriteMinutes: 15, concessionsPerDay: 60, concessionWriteMinutes: 15 });
  assert.deepEqual(defaults.warnBar, { size: 10, bands: { minor: 2, moderate: 4, severe: 7 }, decay: { unit: 'day', count: 14 }, banDays: [1, 3, 7] });
  assert.deepEqual(defaults.apology, { apologyEveryHours: 24, apologyJudgeBatch: 10, apologyRulingMaxWords: 80, apologyStaleHours: 48 });
  assert.deepEqual(defaults.staffRequests, { daysMost: 3, meetingMost: 10 });
  assert.deepEqual(defaults.modelTiers, { strong: 'claude-opus-5-6', steady: 'claude-sonnet-5-6', light: 'claude-haiku-5-5' });
  assert.equal(defaults.modelTiers.steady, 'claude-sonnet-5-6');
  assert.deepEqual(defaults.recap, { pivotalSiteFactor: 2, pivotalCrowdFactor: 2, pivotalCrowdLeast: 10, diaryDays: 7, itemsMost: 6, looseEndsMost: 4, changesMost: 3, looseEndDays: 5, threadsMost: 8, postsMost: 6, repliesMost: 8 });
  assert.ok(Object.isFrozen(defaults.recap));
  assert.ok(Object.isFrozen(defaults.phases) && Object.isFrozen(defaults.phases.reign) && Object.isFrozen(defaults.modelTiers) && Object.isFrozen(defaults.warnBar.banDays) && Object.isFrozen(defaults.apology));
});

test('the new settings validate, in the defaults and the playtest, and reject what is out of range', () => {
  assert.deepEqual(settingsProblems(defaults), []);
  assert.deepEqual(settingsProblems(playtest), []);
  assert.match(settingsProblems({ ...defaults, boardNameMaxLength: 0 }).join(), /boardNameMaxLength/);
  assert.match(settingsProblems({ ...defaults, modelTiers: { strong: '', steady: 'y', light: 'x' } }).join(), /modelTiers/);
  assert.match(settingsProblems({ ...defaults, modelTiers: { strong: 'a', steady: '', light: 'x' } }).join(), /modelTiers/);
});

test('Divided World holds the old voice settings', () => {
  assert.equal(defaults.oldVoiceWindow, 1024);
  assert.equal(defaults.oldVoiceTokenizer, 'gpt2');
  assert.equal(defaults.oldVoicePromptFloor, 256);
  assert.equal(defaults.cardWriteFullShare, 0.9);
  assert.equal(defaults.cardWriteTopUps, 3);
  assert.equal(defaults.cardWritePieceTokens, 75);
  assert.equal(defaults.cardWriteQuietSeconds, 300);
});

test('Divided World\'s whole instance has no problems', () => {
  assert.deepEqual(instanceProblems(instance), []);
  assert.deepEqual(instanceProblems(playtestInstance), []);
});

test('Autocorrect\'s five screen settings are held, and an instance missing one is refused at load', () => {
  const held = defaults.cardSettings;
  assert.deepEqual([held['autocorrect.pace'], held['autocorrect.pickMs'], held['autocorrect.give'], held['autocorrect.peekStayMs'], held['autocorrect.peekSettle']], [90, 1000, 34, 300, 300]);
  assert.equal('autocorrect.peelMs' in held, false, 'peelMs is gone');
  assert.deepEqual(playtest.cardSettings, held);
  const { 'autocorrect.pace': _gone, ...rest } = held;
  const without = { ...instance, settings: { ...instance.settings, cardSettings: rest } };
  assert.match(instanceProblems(without).join(), /card setting "autocorrect.pace", which the settings do not hold/);
  const slow = { ...instance, settings: { ...instance.settings, cardSettings: { ...held, 'autocorrect.pace': 19 } } };
  assert.match(instanceProblems(slow).join(), /autocorrect.pace/, 'out of its bounds is refused too');
});

test('hints: the thresholds are valid and a hint needs a crowd, a clear lead, and a real split', () => {
  assert.deepEqual(defaults.hints, { least: 8, share: 0.6, split: 0.3, window: { unit: 'minute', count: 360 } });
  assert.deepEqual(settingsProblems({ ...defaults, hints: defaults.hints }), []);
  assert.ok(Object.isFrozen(defaults.hints), 'frozen with the rest');
  assert.deepEqual(playtest.hints, defaults.hints);
});

test('hints: the instance has words for every pattern, for a post and for a card, and they are plain text', () => {
  for (const pattern of hintPatterns) {
    for (const card of [false, true]) {
      const w = hintWords(pattern, { card });
      assert.ok(w, `${pattern} (card ${card}) has words`);
      assert.ok(w.line.length > 0 && w.line.length <= 60, `${pattern} line fits a toast: ${w.line}`);
      assert.ok(w.detail.length > 0, `${pattern} detail`);
      assert.doesNotMatch(w.line + w.detail, /[<>]/, 'plain text, never markup');
    }
  }
  assert.equal(hintWords('leading:excitedNegative', { card: false })?.line, 'Your post is picking up heat');
  assert.equal(hintWords('somethingNew', { card: false }), undefined, 'a pattern it has no words for is the engine\'s to say');
});

test('hints: a post is never called a card, nor a card a post, and the thunder says which side the player is on', () => {
  for (const pattern of hintPatterns.filter((p) => p !== 'thunder')) {
    assert.match(hintWords(pattern, { card: false })!.line, /post/i, pattern);
    assert.match(hintWords(pattern, { card: true })!.line, /card/i, pattern);
    assert.doesNotMatch(hintWords(pattern, { card: true })!.line, /post/i, pattern);
  }
  assert.match(hintWords('thunder', { card: false })!.line, /post/i);
  assert.match(hintWords('thunder', { card: true })!.line, /card/i);
});

test('hints: the thunder says "lately", since it compares the window\'s reactions and never the post\'s whole count (#149 F2)', () => {
  assert.equal(hintWords('thunder', { card: false })!.detail, 'A card played on your post has drawn more reactions lately than the post itself. The card is the main event now.');
  assert.equal(hintWords('thunder', { card: true })!.detail, 'The card you played has drawn more reactions lately than the post it landed on. You are the main event now.');
});

test('hints: the words claim no more than the threshold proves (a lead is "most", a split is "a real share", never "nobody" or "half")', () => {
  for (const pattern of hintPatterns) {
    for (const card of [false, true]) {
      const w = hintWords(pattern, { card })!;
      assert.doesNotMatch(w.line + ' ' + w.detail, /\b(nobody|no one|everyone|half the|all of)\b/i, `${pattern} (card ${card}) overstates what fired it: ${w.detail}`);
    }
  }
});

test('a Random Event finds a piece of gear or a card now and then: gear about one event in twenty-six, a card about one in sixteen', () => {
  assert.deepEqual(defaults.cosmetics.events.outcomes, { line: 70, gear: 3, card: 5 });
});

test('a Random Event\'s rarity is rolled among the rarities that hold its outcome: common 80, uncommon 15, rare 4, legendary 1', () => {
  assert.deepEqual(defaults.cosmetics.events.eventRarity, { common: 80, uncommon: 15, rare: 4, legendary: 1 });
});

test('Laugh Track\'s mark is set, the dropped numbers are gone, and every held number is inside its bounds', () => {
  const held = defaults.cardSettings;
  assert.equal(held['laughTrack.markMost'], 100);
  for (const key of ['laughTrack.dwellMs', 'laughTrack.band', 'laughTrack.airMs', 'laughTrack.holdMs']) assert.equal(key in held, false, key);
  for (const r of laughTrack.screenReads as readonly { key: string; min: number; max: number }[]) assert.ok(held[r.key]! >= r.min && held[r.key]! <= r.max, r.key);
});

test('the Boss meets at least every third day, and its word outlasts the floor', () => {
  assert.equal(defaults.meetingFloorDays, 3);
  assert.equal(defaults.talkingPointsHours, 96);
  assert.ok(defaults.talkingPointsHours >= defaults.meetingFloorDays * 24 + 6);
  assert.equal(playtest.meetingFloorDays, defaults.meetingFloorDays);
  assert.equal(playtest.talkingPointsHours, defaults.talkingPointsHours);
});

test('Divided World trades for a week, five offers at once, eight lines and sixty copies a side', () => {
  assert.deepEqual(defaults.trading, { offerHours: 168, openMost: 5, linesMost: 8, copiesMost: 60 });
});

test('Divided World\'s pound asks half an orb of Aura a letter, takes letters for a day, refunds after two unruled, holds eight and rules twenty times a day', () => {
  assert.deepEqual(defaults.pound, { letterPrice: 50, fileHours: 24, staleHours: 48, lettersMost: 8, rulingsPerDay: 20 });
  assert.deepEqual(playtest.pound, defaults.pound);
});

// The staff loop's pull (docs/plans/2026-12-21-staff-loop-design.md, section 3): the engine holds the `chain` trigger's strength, and Divided World's seed does not write it, so the
// setting keeps its shape across the release. An admin may still set it.
test('Divided World sets no strengths.chain, and its settings hold with one set', () => {
  assert.equal('chain' in instance.settings.pool.strengths, false);
  assert.deepEqual(settingsProblems(instance.settings), []);
  const withChain = (chain: number) => ({ ...instance.settings, pool: { ...instance.settings.pool, strengths: { ...instance.settings.pool.strengths, chain } } });
  assert.deepEqual(settingsProblems(withChain(3)), []);
  assert.equal(settingsProblems(withChain(0)).filter((p) => p.includes('strengths.chain')).length, 1);
});

test('the Strategy Guide\'s "the last week" is what the Aura multiplier averages', () => {
  const guide = readFileSync(new URL('./guide/strategy-guide.md', import.meta.url), 'utf8');
  assert.ok(guide.includes('an Aura multiplier for each received Reaction based on the last week of board activity'), 'the sentence this test holds to the setting');
  for (const settings of [defaults, playtest]) assert.equal(settings.auraMultiplier?.days, 7, 'the guide says "the last week" (### The settlement): its words are the owner\'s, so a new number of days is asked about');
});
