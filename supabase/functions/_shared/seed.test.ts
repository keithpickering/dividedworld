import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceSeed } from './seed.ts';
import { DEFAULT_ANONYMOUS } from '../../../engine/rules/instance.ts';
import { isFixed, type PullPack } from '../../../engine/rules/packs.ts';
import { chooseInstance, conduct, instance } from './instance.ts';
import { MOVE_KINDS } from '../../../engine/system/moves.ts';
import { BBCODE_TAGS } from '../../../engine/bbcode/parse.ts';
import { PREDICATES } from '../../../engine/rules/predicates.ts';
import { DEMAND_KINDS } from '../../../engine/system/demands.ts';
import { PRONOUN_PRESETS } from '../../../engine/rules/pronouns.ts';
import type { Persona } from '../../../engine/rules/types.ts';
import { PHASE_CAPS } from '../../../engine/system/phases.ts';

test('the seed carries every setting, class, reaction, card and board of the instance, in the shape seed_instance() reads', () => {
  const seed = instanceSeed(instance, conduct);
  assert.deepEqual(Object.keys(seed.settings).sort(), [...Object.keys(instance.settings), 'copy', 'systemLines', 'personaLines', 'systemMoveWords', 'systemThreadTitles', 'packNames', 'conductVersion', 'conductSections'].sort());
  assert.equal(seed.settings.conductVersion, conduct.version, 'the version an account must have accepted (0340)');
  assert.deepEqual(seed.settings.conductSections, conduct.sections.map((c) => c.key), 'the sections a report may name, by key (0340)');
  assert.deepEqual(seed.settings.conduct, instance.settings.conduct, 'the open-report limit and the admin address ride with the instance\'s settings');
  assert.deepEqual(seed.settings.systemLines, instance.system.stockLines, 'the tick (0048) fills these lines in SQL');
  assert.deepEqual(seed.settings.personaLines, Object.fromEntries(instance.system.roster.map((p) => [p.key, p.stockLines])), 'each roster persona\'s own set, by key, where the SQL speaks a staff line');
  assert.deepEqual(seed.settings.systemMoveWords, Object.fromEntries(MOVE_KINDS.map((m) => [m.key, m.plain])), '{move}, in plain words, by kind');
  assert.equal('announcementsTitle' in seed.system, false, 'no announcements thread is made from the seed: a move lands in its own staff thread (0437)');
  assert.deepEqual(seed.settings.systemThreadTitles, instance.system.threadTitles, 'the titles of a move\'s thread, by kind, where move_thread_title reads them (0437)');
  assert.deepEqual(seed.settings.copy, { ...instance.copy, handoverThreadTitle: instance.system.handoverThreadTitle }, 'the handover\'s title is read from copy (0437, hand_over)');
  assert.deepEqual(seed.settings.seasonLength, instance.settings.seasonLength);
  assert.deepEqual(seed.classes, instance.classes.map((c) => ({ key: c.key, name: c.name })));
  assert.deepEqual(seed.reactions, instance.reactions.map((r) => ({ key: r.key, emoji: r.emoji, quadrant: r.quadrant, ...(r.retired === true ? { retired: true } : {}) })));
  const readKeys = (c: (typeof instance.cards)[number]) => (c.reads ?? []).map((r) => (typeof r === 'string' ? r : r.key));
  assert.deepEqual(seed.cards, instance.cards.map((c) => ({
    key: c.key, name: c.name, alignment: c.alignment, stack: c.stack ?? 1, seeded: c.seeded === true, reads: readKeys(c),
    rarity: c.rarity, play: c.play ?? 'cast', trap: c.trap, gimmick: c.gimmick, refunds: c.refunds, cuts: c.cuts, discipline: c.discipline, lasts: c.lasts, skim: c.skim, scoresAs: c.scoresAs, duel: c.duel, reaches: c.reaches ?? ['post'], pins: c.pins === true, writes: c.writes !== undefined, replies: c.replies === true, keeps: c.keeps === true,
    draws: c.draws, drive: c.drive, needsMessage: c.needsMessage, veil: c.veil, rewind: c.rewind, addsReaction: c.reaction === true, surface: c.surface !== undefined, drawsEffect: c.drawsEffect !== undefined, clearsForGood: c.drawsEffect?.final === true, wraps: c.wraps === true, retired: c.retired === true, eventOnly: c.eventOnly === true,
  })));
  assert.deepEqual(seed.cards.filter((c) => c.surface).map((c) => c.key), instance.cards.filter((c) => c.surface !== undefined).map((c) => c.key), 'the SQL knows which cards hold a wall by this flag alone');
  assert.ok(seed.cards.some((c) => c.surface), 'a surface card is flagged');
  assert.deepEqual(seed.cards.filter((c) => c.drawsEffect).map((c) => c.key), instance.cards.filter((c) => c.drawsEffect !== undefined).map((c) => c.key), 'the SQL knows which cards draw an effect by this flag alone (0411)');
  assert.ok(seed.cards.some((c) => c.drawsEffect) && seed.cards.some((c) => !c.drawsEffect), 'a card that draws is flagged, and a card that does not is not');
  const finalCard = instanceSeed({ ...instance, cards: [...instance.cards, { ...instance.cards[0]!, key: 'test-final', drawsEffect: { cleared: () => true, final: true } }] }, conduct).cards;
  assert.deepEqual(finalCard.filter((c) => c.clearsForGood).map((c) => c.key), [...instance.cards.filter((c) => c.drawsEffect?.final === true).map((c) => c.key), 'test-final'], 'a card whose drawsEffect is final carries clearsForGood, and no other does (0454)');
  assert.deepEqual(finalCard.filter((c) => c.drawsEffect).map((c) => c.key).slice(-1), ['test-final'], 'a final card draws an effect');
  // A card that wraps another carries the flag (0457): the SQL knows only this flag, never which card.
  const wrapping = instanceSeed({ ...instance, cards: [...instance.cards, { ...instance.cards[0]!, key: 'wrapping', wraps: true }] }, conduct).cards;
  assert.deepEqual(wrapping.filter((c) => c.wraps).map((c) => c.key), [...instance.cards.filter((c) => c.wraps === true).map((c) => c.key), 'wrapping'], 'a card that wraps another carries wraps, and no other does');
  assert.deepEqual(seed.cards.filter((c) => c.wraps).map((c) => c.key), instance.cards.filter((c) => c.wraps === true).map((c) => c.key), 'the SQL knows which cards wrap by this flag alone');
  assert.deepEqual(seed.cards.find((c) => c.key === 'whoops'), {
    key: 'whoops', name: 'Whoops!', alignment: 'salty', stack: 3, seeded: true, reads: ['whoops.perLength', 'whoops.lengthStep', 'whoops.mostAdded'],
    rarity: 'common', play: 'cast', trap: undefined, gimmick: undefined, refunds: undefined, cuts: undefined, discipline: undefined, lasts: undefined, skim: undefined, scoresAs: undefined, duel: undefined, reaches: ['post'], pins: false, writes: false, replies: false, keeps: false, draws: undefined, drive: undefined, needsMessage: undefined, veil: undefined, rewind: undefined, addsReaction: false, surface: false, drawsEffect: true, clearsForGood: false, wraps: false, retired: false, eventOnly: false,
  }, 'the stack, the seed, the economy numbers its rules read, its rarity and its play reach the SQL (0039, screen_settings\'s cardEconomy; 0054)');
  // A card that replies and a card that keeps (0348): the SQL knows only these two flags, never which card. A card of each the instance may not hold is seeded here too.
  assert.deepEqual(seed.cards.filter((c) => c.replies).map((c) => c.key), instance.cards.filter((c) => c.replies === true).map((c) => c.key), 'the SQL knows which cards carry a reply by this flag alone');
  assert.deepEqual(seed.cards.filter((c) => c.keeps).map((c) => c.key), instance.cards.filter((c) => c.keeps === true).map((c) => c.key), 'the SQL knows which cards keep by this flag alone');
  const flagged = instanceSeed({ ...instance, cards: [...instance.cards, { ...instance.cards[0]!, key: 'replying', replies: true }, { ...instance.cards[0]!, key: 'keeping', keeps: true }] }, conduct).cards;
  assert.deepEqual(flagged.filter((c) => c.replies).map((c) => c.key).slice(-1), ['replying'], 'a card that replies carries the flag');
  assert.deepEqual(flagged.filter((c) => c.keeps).map((c) => c.key).slice(-1), ['keeping'], 'a card that keeps carries the flag');
  assert.equal(flagged.find((c) => c.key === 'replying')!.keeps, false);
  assert.equal(flagged.find((c) => c.key === 'keeping')!.replies, false);
  // A discipline effect travels as the card wrote it (card_kinds.discipline); a card without one travels with none.
  const disciplined = instanceSeed({ ...instance, cards: [...instance.cards, { ...instance.cards[0]!, key: 'disciplined', discipline: { kind: 'watch', weight: 2 } }] }, conduct).cards;
  assert.deepEqual(disciplined.find((c) => c.key === 'disciplined')!.discipline, { kind: 'watch', weight: 2 }, 'the seed carries the discipline');
  assert.deepEqual(disciplined.filter((c) => c.discipline !== undefined).map((c) => c.key), [...instance.cards.filter((c) => c.discipline !== undefined).map((c) => c.key), 'disciplined'], 'a card without one travels with none');
  // A card that cuts travels as the card wrote it (card_kinds.cuts, 0405); a card without one travels with none, and no card's key is read by the SQL.
  const cutting = instanceSeed({ ...instance, cards: [...instance.cards, { ...instance.cards[0]!, key: 'cutting', cuts: { upTo: 'rare' } }] }, conduct).cards;
  assert.deepEqual(cutting.find((c) => c.key === 'cutting')!.cuts, { upTo: 'rare' }, 'the seed carries the cuts');
  assert.deepEqual(cutting.filter((c) => c.cuts !== undefined).map((c) => c.key), [...instance.cards.filter((c) => c.cuts !== undefined).map((c) => c.key), 'cutting'], 'a card without one travels with none');
  // A card with a duel travels as the card wrote it (card_kinds.duel, 0506); a card without one travels with none.
  const duelling = instanceSeed({ ...instance, cards: [...instance.cards, { ...instance.cards[0]!, key: 'duelling', duel: { banDays: 3, restDays: 7 } }] }, conduct).cards;
  assert.deepEqual(duelling.find((c) => c.key === 'duelling')!.duel, { banDays: 3, restDays: 7 }, 'the seed carries the duel');
  assert.deepEqual(duelling.filter((c) => c.duel !== undefined).map((c) => c.key), [...instance.cards.filter((c) => c.duel !== undefined).map((c) => c.key), 'duelling'], 'a card without one travels with none');
  // The packs and the machine's slots (0139): the pulls as the instance writes them, a slot's item flattened to `card` or `pack`, in grid order.
  const pulled = seed.packs.filter((p): p is Extract<typeof p, { pulls: unknown }> => 'pulls' in p);
  assert.deepEqual(pulled.map((p) => [p.key, p.pulls.length, p.leaves]), instance.packs.filter((p): p is PullPack => !isFixed(p)).map((p) => [p.key, p.pulls.length, [...(p.leaves ?? [])]]));
  assert.deepEqual(pulled[0]!.pulls[4], { weights: { uncommon: 74, rare: 24, legendary: 2 } }, 'the hit pull reaches the SQL as written');
  // A fixed pack (0377) reaches the SQL with its cards in order and no pulls, whatever the instance holds; a pull pack carries no `contents`.
  const fixedSeed = instanceSeed({ ...instance, packs: [...instance.packs, { key: 'welcome-test', contents: [instance.cards[1]!.key, instance.cards[0]!.key] }] }, conduct).packs;
  assert.deepEqual(fixedSeed.find((p) => p.key === 'welcome-test'), { key: 'welcome-test', contents: [instance.cards[1]!.key, instance.cards[0]!.key] }, 'a fixed pack goes as its cards, in order');
  assert.equal(fixedSeed.filter((p) => 'contents' in p).length, instance.packs.filter(isFixed).length + 1);
  assert.ok(pulled.every((p) => !('contents' in p)), 'a pull pack carries no contents');
  assert.deepEqual(seed.machine.map((m) => ('card' in m ? m.card : m.pack)), instance.machine.map((m) => ('card' in m.item ? m.item.card : m.item.pack)));
  assert.deepEqual(seed.machine.find((m) => 'pack' in m), { pack: 'booster', availability: 'onSale', price: 300 });
  assert.deepEqual(seed.machine.find((m) => 'card' in m && m.card === 'main-event'), { card: 'main-event', availability: 'hidden', price: 300 });
  assert.deepEqual(seed.boards, instance.boards.map((b) => ({ ...b, system: b.system === true })));
  assert.deepEqual(seed.boards.filter((b) => b.system).map((b) => b.slug), ['announcements'], 'one board is The System\'s, said in the seed');
  assert.deepEqual(seed.pipStyles, instance.pipStyles, 'the pip styles a profile may name');
  assert.equal(seed.classes.length, instance.classes.length);
  assert.equal(seed.reactions.length, 17);
});

test('the seed carries the groups: the ladder with its rung indexes and conditions, then the conferred groups with their tones (0128)', () => {
  const { groups } = instanceSeed(instance, conduct);
  const ladder = groups.filter((g) => g.source === 'ladder');
  assert.deepEqual(ladder.map((g) => [g.key, 'rung' in g ? g.rung : null, 'condition' in g ? g.condition : null]),
    instance.groups.ladder.map((r, i) => [r.key, i, r.when.kind]), 'lowest first, each rung numbered by its place');
  assert.deepEqual(groups.find((g) => g.key === 'regulars'), { key: 'regulars', name: 'Regulars', badge: 'Regular', color: '#2f6fb0', stripe: false, source: 'ladder', rung: 1, condition: 'posts', atLeast: 100 });
  assert.deepEqual(groups.find((g) => g.key === 'trialMembers'), { key: 'trialMembers', name: 'Trial Members', badge: 'Trial Member', color: '#d2691e', stripe: true, source: 'conferred', tone: 'punishment' });
  assert.equal(groups.length, instance.groups.ladder.length + instance.groups.conferred.length);
});

test('the seed carries the roster as staff characters, one kind of persona, the first staff named, and no prompt', () => {
  const seed = instanceSeed(instance, conduct);
  const { roster, firstStaff } = instance.system;
  assert.deepEqual(seed.system.staff.map((s) => s.key), roster.map((p) => p.key));
  assert.equal('staffGroup' in seed.system, false, 'the staff rung is a group of the ladder (seed.groups), not a setting');
  assert.deepEqual(seed.system.firstStaff, [...firstStaff]);
  assert.equal(seed.system.firstBoss, instance.system.firstBoss, 'the first season\'s Boss');
  for (const s of seed.system.staff) {
    const p = roster.find((r) => r.key === s.key)!;
    assert.deepEqual(Object.keys(s).sort(), (p.weakness.kind === 'quiz' ? ['aftermath', 'arc', 'beats', 'challenge', 'concessions', 'holdsBack', 'key', 'name', 'phaseDays', 'pronouns', 'quiz', 'signature', 'title', 'visitHours'] : ['aftermath', 'arc', 'beats', 'challenge', 'concessions', 'holdsBack', 'key', 'name', 'phaseDays', 'pronouns', 'signature', 'title', 'visitHours']));
    assert.deepEqual((s as { pronouns?: unknown }).pronouns, p.pronouns, 'a persona\'s pronouns travel on its roster entry');
    assert.deepEqual(s.beats, [...p.beats], 'the beat preferences travel, for beat_of (0103)');
    assert.deepEqual((s as { concessions?: unknown }).concessions, [...p.concessions], 'a persona\'s own concessions travel, for seed_instance to keep where no client can read them (the concession post, Task 1)');
    // A quiz persona's questions travel as a list of their own, beside the challenge (never in it), for seed_instance to keep where no client can read them (0108).
    if (p.weakness.kind === 'quiz') assert.deepEqual((s as { quiz?: unknown }).quiz, p.weakness.questions.map((q) => ({ question: q.question, choices: [...q.choices], answer: q.answer })), 'a quiz persona\'s questions and answers travel');
    assert.deepEqual(s.visitHours, p.strictness.visitHours, 'the persona\'s visit hours travel, for start_visit (0105)');
    assert.equal(s.challenge.kind, p.weakness.kind);
    assert.ok(!JSON.stringify(s.challenge).includes('answer') && !('questions' in s.challenge && typeof s.challenge.questions !== 'number'), 'a challenge carries a count, never a question or an answer');
    if (p.weakness.kind === 'quiz') assert.equal(s.challenge.questions, p.weakness.questions.length, 'a quiz carries how many questions it has');
    assert.ok(s.title.length <= 40 && s.signature.length <= 500, 'the SQL cuts these in silence; instanceProblems holds them');
  }
  const bytes = JSON.stringify(seed);
  for (const b of roster) assert.ok(!bytes.includes(b.selfPrompt.slice(0, 80)), `${b.key}'s prompt stays in the instance module`);
});

test('a roster entry carries pronouns only when its persona declares them, and the developer when he does', () => {
  const [first, second] = instance.system.roster;
  const { pronouns: _dropped, ...undeclared } = second!;
  const seed = instanceSeed({
    ...instance,
    system: { ...instance.system, roster: [{ ...first!, pronouns: PRONOUN_PRESETS.she }, undeclared as unknown as Persona, ...instance.system.roster.slice(2)] },
  }, conduct);
  const [a, b] = seed.system.staff as { pronouns?: unknown }[];
  assert.deepEqual(a!.pronouns, PRONOUN_PRESETS.she, 'she/her travels on the entry that declares it');
  assert.ok(!('pronouns' in b!), 'an entry whose persona names none carries no key, so the instance default applies in SQL');
  assert.ok(!('pronouns' in instanceSeed({ ...instance, developer: { name: 'Dev', tagline: 'Hi.' } }, conduct).developer), 'a developer who names none carries none');
});

test('the seed carries the engine\'s catalogs of moves (with whether each is structural, shapes a board, and which offices make it, and the tokens SQL derives for its words) and demands', () => {
  const { moves, demands } = instanceSeed(instance, conduct).system;
  assert.deepEqual(moves, MOVE_KINDS.map((m) => ({ key: m.key, structural: m.structural, shapesBoard: m.shapesBoard, lasting: m.lasting, offices: m.offices, derived: m.derived ?? [] })));
  assert.deepEqual(moves, [
    { key: 'renameBoard', structural: true, shapesBoard: true, lasting: false, offices: ['boss'], derived: [] },
    { key: 'nameSuccessor', structural: true, shapesBoard: false, lasting: false, offices: ['boss'], derived: [] },
    { key: 'setRule', structural: false, shapesBoard: false, lasting: false, offices: ['boss', 'mod'], derived: [] },
    { key: 'conferGroup', structural: false, shapesBoard: false, lasting: false, offices: ['boss', 'mod'], derived: ['groupName'] },
    { key: 'pullSlot', structural: false, shapesBoard: false, lasting: false, offices: ['boss'], derived: ['slotName'] },
    { key: 'repriceSlot', structural: false, shapesBoard: false, lasting: false, offices: ['boss'], derived: ['slotName'] },
    { key: 'flashSale', structural: false, shapesBoard: false, lasting: false, offices: ['boss'], derived: ['slotName'] },
    { key: 'awardTrophy', structural: false, shapesBoard: false, lasting: false, offices: ['boss'], derived: ['trophyName', 'characterName'] },
    { key: 'createBoard', structural: true, shapesBoard: true, lasting: true, offices: ['boss'], derived: [] },
    { key: 'moveThread', structural: false, shapesBoard: false, lasting: true, offices: ['boss', 'mod'], derived: [] },
    { key: 'mergeBoard', structural: true, shapesBoard: true, lasting: true, offices: ['boss'], derived: [] },
  ]);
  assert.deepEqual(demands.map((d) => d.key), DEMAND_KINDS.map((d) => d.key));
  assert.ok(demands.length >= 5);
});

test('the seed carries the rule predicates, each with its parameter kind, its bounds and its words as a template', () => {
  const { predicates } = instanceSeed(instance, conduct).system;
  assert.deepEqual(predicates.map((p) => p.key), PREDICATES.map((p) => p.key));
  const by = Object.fromEntries(predicates.map((p) => [p.key, p]));
  assert.deepEqual(by['minLength'], { key: 'minLength', param: 'count', least: 1, most: 200, plain: 'posts of at least {param} characters' });
  assert.deepEqual(by['noDoublePost'], { key: 'noDoublePost', param: 'none', least: null, most: null, plain: 'no double posting' });
  assert.deepEqual(by['bannedWord'], { key: 'bannedWord', param: 'word', least: 1, most: 40, plain: 'the word "{param}" is banned' });
  assert.equal(by['noTag']!.param, 'tag');
  assert.deepEqual((by['noTag'] as { tags?: string[] }).tags, [...BBCODE_TAGS], 'the tags a rule may name are the parser\'s');
  assert.ok(predicates.filter((p) => p.key !== 'noTag').every((p) => !('tags' in p)));
});

test('the deployed instance is chosen by profile: the playtest\'s shorter season, or the defaults', () => {
  assert.deepEqual(chooseInstance('playtest').settings.turnCooldown, { unit: 'day', count: 7 });
  assert.deepEqual(chooseInstance(undefined).settings.turnCooldown, { unit: 'day', count: 21 });
  assert.throws(() => chooseInstance('staging'), /profile/);
});

test('a card\'s trap (and its match), gimmick and time up travel in the seed as the engine holds them, and an absent one is absent in the JSON', () => {
  const trap = { trigger: { on: 'cast' as const }, match: { flavors: ['salty' as const], upTo: 'uncommon' as const } };
  const set = { ...instance.cards[0]!, key: 'test-trap', play: 'set' as const, rarity: 'uncommon' as const, trap };
  const gimmick = { kind: 'ward' as const, upTo: 'uncommon' as const, flavors: ['salty' as const] };
  const ward = { ...instance.cards[0]!, key: 'test-ward', play: 'use' as const, rarity: 'uncommon' as const, gimmick, lasts: { unit: 'day' as const, count: 7 } };
  const seed = instanceSeed({ ...instance, cards: [set, ward] }, conduct);
  assert.deepEqual(JSON.parse(JSON.stringify(seed.cards[0])).trap, trap, 'a trap carries its match');
  assert.equal('lasts' in JSON.parse(JSON.stringify(seed.cards[0])), false, 'seed_instance reads a missing time up as none');
  assert.equal('gimmick' in JSON.parse(JSON.stringify(seed.cards[0])), false, 'seed_instance reads a missing gimmick as none');
  assert.equal('ward' in JSON.parse(JSON.stringify(seed.cards[1])), false, 'the ward flag is gone from the seed');
  assert.deepEqual([seed.cards[1]!.play, seed.cards[1]!.gimmick, seed.cards[1]!.lasts], ['use', gimmick, { unit: 'day', count: 7 }]);
});

test('a card\'s skim, its scored-as flag and a trap\'s outcome travel in the seed, and an absent one is absent in the JSON', () => {
  const skim = { ...instance.cards[0]!, key: 'test-skim', skim: { share: 0.1 }, lasts: { unit: 'week' as const, count: 1 } };
  const named = { ...instance.cards[0]!, key: 'test-named', reaches: ['character' as const], scoresAs: true as const };
  const trap = { trigger: { on: 'cast' as const }, outcome: { kind: 'ride' as const, share: 1 } };
  const ride = { ...instance.cards[0]!, key: 'test-ride', play: 'set' as const, trap };
  const sent = JSON.parse(JSON.stringify(instanceSeed({ ...instance, cards: [skim, named, ride] }, conduct).cards));
  assert.deepEqual([sent[0].skim, 'scoresAs' in sent[0]], [{ share: 0.1 }, false], 'seed_instance reads a missing scored-as flag as false');
  assert.deepEqual([sent[1].scoresAs, 'skim' in sent[1]], [true, false], 'and a missing skim as none');
  assert.deepEqual(sent[2].trap, trap, 'a trap carries its outcome');
});

test('the seed carries the developer persona: the instance\'s, or the engine\'s plain default, and no prompt (a model never writes it)', () => {
  assert.deepEqual(instanceSeed(instance, conduct).developer, { name: 'Gabe', title: 'Made this. Sorry.', avatar: 'gabe', pronouns: PRONOUN_PRESETS.he }, 'Divided World\'s is Gabe, with his tagline as the profile title');
  assert.deepEqual(instanceSeed({ ...instance, developer: undefined }, conduct).developer, { name: 'The developers', title: '' }, 'an instance with no persona gets the engine\'s plain one, with no avatar key');
  assert.deepEqual(instanceSeed({ ...instance, developer: { name: 'Dev', tagline: 'Hi.' } }, conduct).developer, { name: 'Dev', title: 'Hi.' });
  assert.ok(!instanceSeed(instance, conduct).system.staff.some((s) => s.key === 'developer'), 'the developer is not in the roster a model is handed');
  assert.ok(!('developer' in instanceSeed(instance, conduct).system), 'nothing under `system`, which is all the Director reads, names the developer');
});

test('a card\'s veil and its reaction flag travel in the seed (0357), and an absent veil is absent in the JSON', () => {
  const veil = { ...instance.cards[0]!, key: 'test-veil', veil: 'author' as const, lasts: { unit: 'day' as const, count: 3 } };
  const react = { ...instance.cards[0]!, key: 'test-react', reaction: true as const };
  const sent = JSON.parse(JSON.stringify(instanceSeed({ ...instance, cards: [veil, react] }, conduct).cards));
  assert.deepEqual([sent[0].veil, sent[0].addsReaction], ['author', false], 'a veil reaches the SQL as its word, and a card that adds no reaction says so');
  assert.deepEqual(['veil' in sent[1], sent[1].addsReaction], [false, true], 'a reaction card sends the flag and no veil');
});

test('a rewind card\'s upTo travels in the seed (0413), and a card with none has none in the JSON', () => {
  const rewind = { ...instance.cards[0]!, key: 'test-rewind', rewind: { upTo: 'rare' as const }, lasts: { unit: 'day' as const, count: 3 } };
  const plain = { ...instance.cards[0]!, key: 'test-plain' };
  const sent = JSON.parse(JSON.stringify(instanceSeed({ ...instance, cards: [rewind, plain] }, conduct).cards));
  assert.deepEqual(sent[0].rewind, { upTo: 'rare' }, 'a rewind reaches the SQL as { upTo }, which seed_instance reads as rewind.upTo');
  assert.ok(!('rewind' in sent[1]), 'a card that is no rewind sends no rewind key');
});

test('the seed carries the anonymous poster: the instance\'s, or the engine\'s plain default, and no prompt (a model never writes it)', () => {
  assert.deepEqual(instanceSeed({ ...instance, anonymous: undefined }, conduct).anonymous, { name: DEFAULT_ANONYMOUS.name, title: DEFAULT_ANONYMOUS.tagline }, 'an instance that names none gets the engine\'s plain one');
  assert.deepEqual(instanceSeed({ ...instance, anonymous: { name: 'Nobody', tagline: 'Could be anyone.', avatar: 'nobody' } }, conduct).anonymous, { name: 'Nobody', title: 'Could be anyone.', avatar: 'nobody' }, 'the tagline is its profile title and the avatar a key');
  assert.deepEqual(instanceSeed({ ...instance, anonymous: { name: 'Nobody', tagline: 'Hi.', pronouns: PRONOUN_PRESETS.they } }, conduct).anonymous, { name: 'Nobody', title: 'Hi.', pronouns: PRONOUN_PRESETS.they }, 'pronouns travel only when named');
  assert.ok(!instanceSeed(instance, conduct).system.staff.some((s) => s.key === 'anonymous'), 'the anonymous poster is not in the roster a model is handed');
  assert.ok(!('anonymous' in instanceSeed(instance, conduct).system), 'nothing under `system`, which is all the Director reads, names the anonymous poster');
});

test('the seed carries the conditions and each persona\'s arc as SQL checks it: keys, conditions, due points, held-back kinds and phase days, never a brief or a template (0332)', () => {
  const first = instance.system.roster[0]!;
  const arced: Persona = {
    ...first,
    phases: { honeymoon: { days: 5 } },
    arc: [{ key: 'one', unlock: [{ kind: 'phase', phase: 'reign' }], due: { phase: 'reign', daysIntoPhase: 7 }, brief: 'A secret.', bundle: { name: 'B', parts: [{ role: 'r', kind: 'createBoard', params: {} }] } }],
    miniArcs: [{ key: 'two', unlock: [{ kind: 'moveReversed' }], brief: 'Another.', repeatable: true }],
    holdsBack: [{ kind: 'createBoard', until: 'one' }],
  };
  const seed = instanceSeed({ ...instance, system: { ...instance.system, roster: [arced, ...instance.system.roster.slice(1)] } }, conduct);
  assert.deepEqual(seed.system.conditions.map((c) => c.key), ['phase', 'beatLanded', 'boardActivity', 'moveReversed', 'demandResolved']);
  const p = seed.system.staff[0]!;
  assert.deepEqual(p.arc, [
    { key: 'one', mini: false, repeatable: false, unlock: [{ kind: 'phase', phase: 'reign' }], due: { phase: 'reign', daysIntoPhase: 7 } },
    { key: 'two', mini: true, repeatable: true, unlock: [{ kind: 'moveReversed' }], due: null },
  ]);
  assert.deepEqual(p.holdsBack, [{ kind: 'createBoard', until: 'one' }]);
  assert.deepEqual(p.phaseDays, { honeymoon: 5 });
  assert.ok(!JSON.stringify(p).includes('A secret') && !JSON.stringify(p).includes('Another'), 'a brief travelled in the seed');
  assert.deepEqual(seed.system.staff[1]!.arc, [], 'a persona with no arc has none');
  assert.equal(seed.system.staff[0]!.beats.length, first.beats.length, 'the patrol beats are as they were');
});

test('the seed carries a lead-in\'s unlock and the aftermath beats as SQL checks them, never a brief, a mood or an announcement (0447)', () => {
  const first = instance.system.roster[0]!;
  const announce = { titleHint: 'A hint.', defaultTitle: 'A title', defaultBody: 'A body.', defaultPitch: 'A pitch.', push: 'A push.' };
  const arced: Persona = {
    ...first,
    arc: [{ key: 'one', unlock: [{ kind: 'phase', phase: 'reign' }], brief: 'A secret.', announce,
      leadIn: { unlock: [{ kind: 'phase', phase: 'honeymoon', daysIntoPhase: 7 }], brief: 'A worry.', mood: 'A mood.' } }],
    miniArcs: [{ key: 'two', unlock: [{ kind: 'moveReversed' }], brief: 'Another.' }],
    aftermath: [{ key: 'after', unlock: [{ kind: 'beatLanded', beat: 'one', of: 'predecessor' }], brief: 'A cleanup.', announce,
      leadIn: { unlock: [{ kind: 'phase', phase: 'honeymoon' }], brief: 'A later worry.', mood: 'A later mood.' } }],
  };
  const seed = instanceSeed({ ...instance, system: { ...instance.system, roster: [arced, ...instance.system.roster.slice(1)] } }, conduct);
  const p = seed.system.staff[0]!;
  assert.deepEqual(p.arc, [
    { key: 'one', mini: false, repeatable: false, unlock: [{ kind: 'phase', phase: 'reign' }], due: null, leadIn: { unlock: [{ kind: 'phase', phase: 'honeymoon', daysIntoPhase: 7 }] } },
    { key: 'two', mini: true, repeatable: false, unlock: [{ kind: 'moveReversed' }], due: null },
  ]);
  assert.deepEqual(p.aftermath, [
    { key: 'after', mini: true, repeatable: false, unlock: [{ kind: 'beatLanded', beat: 'one', of: 'predecessor' }], leadIn: { unlock: [{ kind: 'phase', phase: 'honeymoon' }] } },
  ]);
  for (const words of ['secret', 'worry', 'mood', 'cleanup', 'A hint', 'A body', 'A pitch', 'A push']) assert.ok(!JSON.stringify(p).includes(words), `${words} travelled in the seed`);
  assert.deepEqual(seed.system.staff[1]!.aftermath, [], 'a persona with no aftermath has none');
});

test('a persona\'s phase days are seeded as phaseAt reads them: whole, from 1 to the engine\'s cap (0333)', () => {
  const first = instance.system.roster[0]!;
  const days = (h: number, m: number) => instanceSeed({ ...instance, system: { ...instance.system, roster: [{ ...first, phases: { honeymoon: { days: h }, meltdown: { days: m } } }, ...instance.system.roster.slice(1)] } }, conduct).system.staff[0]!.phaseDays;
  assert.deepEqual(days(2.5, 500), { honeymoon: 2, meltdown: PHASE_CAPS.meltdown.days });
  assert.deepEqual(days(0, -3), { honeymoon: 1, meltdown: 1 });
  assert.deepEqual(days(PHASE_CAPS.honeymoon.days, 7), { honeymoon: PHASE_CAPS.honeymoon.days, meltdown: 7 });
  assert.equal(PHASE_CAPS.honeymoon.days, 42, 'SQL\'s arc_season_span cuts at 42 too');
  assert.equal(PHASE_CAPS.meltdown.days, 42, 'SQL\'s arc_season_span cuts at 42 too');
});

test('the seed carries the trophy catalog: the kinds with their words and belts, the three places, the Boss\'s kinds and the met demand\'s (0206)', () => {
  const { trophies } = instanceSeed(instance, conduct);
  assert.deepEqual(trophies.kinds.map((k) => k.key), instance.trophies.kinds.map((k) => k.key));
  assert.deepEqual(trophies.kinds.filter((k) => k.belt).map((k) => k.key), instance.trophies.kinds.filter((k) => k.belt).map((k) => k.key), 'a belt is said as a belt');
  for (const k of trophies.kinds) assert.equal(typeof k.belt, 'boolean');
  assert.deepEqual(trophies.seasonPlaces, [...instance.trophies.seasonPlaces]);
  assert.deepEqual(trophies.boss, [...instance.trophies.boss]);
  assert.equal(trophies.demandMet, instance.trophies.demandMet);
  assert.ok(trophies.kinds.every((k) => !k.key.startsWith('made-')), 'an instance key never begins with the admin page\'s prefix');
});

test('the seed carries the instance\'s Random Event lines, each with its key, outcome and text (0207)', () => {
  const { eventLines } = instanceSeed(instance, conduct);
  assert.ok(eventLines.length > 0, 'the instance has event lines');
  assert.deepEqual(eventLines.map((l) => [l.key, l.outcome, l.text]), instance.events.lines.map((l) => [l.key, l.outcome, l.text]));
  // Event rarity and a named item (0453): the rarity is always written (common when the line says none), the item only when the line names one.
  assert.deepEqual(eventLines.map((l) => [l.key, l.rarity, l.item]), instance.events.lines.map((l) => [l.key, l.rarity ?? 'common', l.item]));
  assert.ok(eventLines.every((l) => 'item' in l === (instance.events.lines.find((x) => x.key === l.key)!.item !== undefined)), 'a line that names no item carries no item key');
  const { gear } = instanceSeed(instance, conduct);
  assert.deepEqual(gear.map((g) => [g.key, g.eventOnly]), instance.gear.map((g) => [g.key, g.eventOnly === true]), 'the SQL knows which gear is event-only by this flag alone');
  assert.ok(['line', 'gear', 'card'].every((o) => eventLines.some((l) => l.outcome === o)), 'every outcome has a line to say');
});

test('the seed carries a card\'s retired flag, the cards\' former names as {key, name, became} and the withdrawn cards (0404)', () => {
  const seed = instanceSeed(instance, conduct);
  assert.deepEqual(seed.cards.filter((c) => c.retired).map((c) => c.key), instance.cards.filter((c) => c.retired === true).map((c) => c.key), 'the SQL knows which cards are out of print by this flag alone');
  assert.ok(seed.cards.every((c) => typeof c.retired === 'boolean'), 'every card says whether it is out of print, so the seed can clear a flag that went');
  assert.deepEqual(seed.formerly, instance.cards.flatMap((c) => (c.formerly ?? []).map((f) => ({ key: f.key, name: f.name, became: c.key }))), 'each former name carries the card that took it');
  assert.deepEqual(seed.withdrawn, instance.withdrawn.map((w) => ({ key: w.key, name: w.name, refund: w.refund })), 'each withdrawn card carries its refund in hundredths');
  // An out-of-print card, a renamed pair and a withdrawn card, built here: the payload says each.
  const base = instance.cards[0]!;
  const made = instanceSeed({
    ...instance,
    cards: [...instance.cards, { ...base, key: 'old-print', retired: true }, { ...base, key: 'new-name', formerly: [{ key: 'old-name', name: 'Old Name' }, { key: 'older-name', name: 'Older Name' }] }],
    withdrawn: [...instance.withdrawn, { key: 'gone', name: 'Gone', refund: 150 }],
  }, conduct);
  assert.equal(made.cards.find((c) => c.key === 'old-print')!.retired, true, 'a retired card travels retired');
  assert.deepEqual(made.formerly.slice(-2), [{ key: 'old-name', name: 'Old Name', became: 'new-name' }, { key: 'older-name', name: 'Older Name', became: 'new-name' }], 'a card\'s every former name travels with the card that took it');
  assert.deepEqual(made.withdrawn.slice(-1), [{ key: 'gone', name: 'Gone', refund: 150 }]);
  assert.equal(made.cards.some((c) => c.key === 'old-name' || c.key === 'gone'), false, 'a key that left is listed in its own list, never as a card');
  assert.deepEqual(JSON.parse(JSON.stringify(made.withdrawn)).every((w: Record<string, unknown>) => Object.keys(w).sort().join() === 'key,name,refund'), true, 'nothing else rides on a withdrawal');
});

test('the seed lists the cards Divided World retired by name: Trap Card as Card Collector, Bluff withdrawn for 1.00 orb', () => {
  const seed = instanceSeed(instance, conduct);
  assert.deepEqual(seed.formerly, [{ key: 'trap-card', name: 'Trap Card', became: 'card-collector' }]);
  assert.deepEqual(seed.withdrawn, [{ key: 'bluff', name: 'Bluff', refund: 100 }]);
});

test('a reaction kind\'s retired flag travels in the seed only when the kind has it (0489)', () => {
  const seed = instanceSeed(instance, conduct);
  assert.deepEqual(seed.reactions.filter((r) => 'retired' in r).map((r) => r.key), instance.reactions.filter((r) => r.retired === true).map((r) => r.key), 'the key is on the retired kinds and on no other');
  const withRetired = instanceSeed({ ...instance, reactions: [instance.reactions[0]!, { ...instance.reactions[1]!, retired: true }] }, conduct).reactions;
  assert.equal('retired' in withRetired[0]!, false);
  assert.equal((withRetired[1] as { retired?: boolean }).retired, true);
  assert.equal(JSON.stringify(withRetired[1]), JSON.stringify({ key: instance.reactions[1]!.key, emoji: instance.reactions[1]!.emoji, quadrant: instance.reactions[1]!.quadrant, retired: true }));
});

test('the seed carries each pack\'s name by key, and a pack with none goes by its key, where the SQL names a slot that sells one', () => {
  assert.deepEqual(instanceSeed(instance, conduct).settings.packNames, { booster: 'Booster', starter: 'Starter Pack' });
  const unnamed = instanceSeed({ ...instance, packs: instance.packs.map(({ name: _, ...p }) => p as PullPack) }, conduct);
  assert.deepEqual(unnamed.settings.packNames, { booster: 'booster', starter: 'starter' });
});

test('the agency is seeded by its key, name and tagline, never its prompt, and only where the Pound is lit', () => {
  const agencyOf = (i: typeof instance, where: 'dev' | 'deployed') => (instanceSeed(i, conduct, where).system as { agency?: unknown }).agency;
  const { key, name, tagline } = instance.system.agency!;
  assert.deepEqual(agencyOf(instance, 'dev'), { key, name, tagline });
  assert.ok(!('agency' in instanceSeed(instance, conduct, 'deployed').system), 'deployed, the payload has no agency at all');
  const { agency: _, ...system } = instance.system;
  assert.ok(!('agency' in instanceSeed({ ...instance, system }, conduct, 'dev').system), 'an instance with none seeds none');
});
