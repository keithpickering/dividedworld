import { test } from 'node:test';
import assert from 'node:assert/strict';
import { system } from './index.ts';
import { fangame } from './personas/fangame.ts';
import { ontopic } from './personas/ontopic.ts';
import { qualityControl } from './personas/quality-control.ts';
import { beefCoach } from './personas/beef-coach.ts';
import { placeholderBosses } from './fixtures/index.ts';
import { BOSS_PREMISE, MOD_BOT_PREMISE, MEMBER_PREMISE, TONE, BOSS_ANSWER_RULES, MOD_BOT_ANSWER_RULES, MEMBER_ANSWER_RULES, persona, offices } from './persona.ts';
import { neverAmplify, personaPrompt } from '../../../engine/system/prompt.ts';
import { sourceLine } from '../../../engine/system/chatter.ts';
import { BRIBE_BOUNDS, habitsProblem, instanceProblems, QUIZ_BRIEF_MOST } from '../../../engine/rules/instance.ts';
import { instance } from '../index.ts';
import { defaults } from '../settings.ts';
import type { Beat } from '../../../engine/rules/types.ts';
import { STAFF_TOKENS, STOCK_LINE_KEYS, STOCK_LINE_TOKENS } from '../../../engine/system/stock.ts';
import { PRONOUN_FORMS, PRONOUN_PRESETS } from '../../../engine/rules/pronouns.ts';

test('Divided World\'s System content raises no problem', () => {
  assert.deepEqual(instanceProblems(instance).filter((p) => /Boss|bot|Bot|duty|stock|firstStaff|system/.test(p)), []);
});

test('the roster is FanGaME, ONTOPIC 5.0, QC-1000 and coolguy2003, in that order, so coolguy2003 is last in the succession', () => {
  assert.deepEqual(system.roster.map((p) => p.key), ['fangame', 'ontopic', 'quality-control', 'coolguy']);
});

test('the first staff are ONTOPIC 5.0 and QC-1000, and FanGaME is the first Boss', () => {
  assert.deepEqual(system.firstStaff, ['ontopic', 'quality-control']);
  assert.equal(system.firstBoss, 'fangame');
});

test('every beat names a board of the instance', () => {
  const slugs = instance.boards.map((b) => b.slug);
  for (const p of system.roster) for (const b of p.beats) assert.ok(slugs.includes(b), `${p.key}: beat ${b}`);
});

test('the roster\'s only Boss is FanGaME, and he is the first Boss', () => {
  const bosses = system.roster.filter((p) => !system.firstStaff.includes(p.key) && !(system.firstMembers ?? []).includes(p.key));
  assert.deepEqual(bosses.map((b) => b.key), ['fangame']);
  assert.equal(system.firstBoss, 'fangame');
});

test('FanGaME\'s title and signature fit the engine\'s limits, and his pronouns are he/him', () => {
  assert.equal(fangame.title, 'Fanatical GML and Mario Expert');
  assert.ok(fangame.title.length <= 40);
  assert.ok(fangame.signature.length <= 500);
  assert.deepEqual(fangame.pronouns, PRONOUN_PRESETS.he);
});

test('FanGaME has an office line for each of boss, mod and member', () => {
  for (const o of ['boss', 'mod', 'member'] as const) assert.ok((fangame.officeLines?.[o] ?? '').length > 0, o);
});

test('FanGaME\'s weakness is a quiz whose every answer is one of its choices', () => {
  assert.equal(fangame.weakness.kind, 'quiz');
  if (fangame.weakness.kind !== 'quiz') return;
  for (const q of fangame.weakness.questions) assert.ok(q.choices.includes(q.answer), q.question);
});

test('FanGaME\'s pet rules are keys in the predicate catalog', async () => {
  const { predicate } = await import('../../../engine/rules/predicates.ts');
  for (const k of fangame.petRules) assert.ok(predicate(k) !== undefined, k);
});

test('no persona on the roster says placeholder', () => {
  for (const p of system.roster) assert.ok(![p.name, p.key, p.title].some((t) => /placeholder/i.test(t)), p.key);
});

test('no key in placeholderBosses is in the roster', () => {
  const keys = new Set(system.roster.map((p) => p.key));
  for (const b of placeholderBosses) assert.ok(!keys.has(b.key), b.key);
});

test('the Boss premise does not call the Boss confident', () => {
  assert.doesNotMatch(BOSS_PREMISE, /confident/);
});

test('FanGaME is built on the premise in the Boss\'s office', () => {
  assert.ok(personaPrompt(system, fangame, 'boss').includes(BOSS_PREMISE));
  assert.ok(fangame.selfPrompt.includes(fangame.name));
});

test('FanGaME writes a short memo, at most 700 characters', () => {
  assert.deepEqual(fangame.length, { usual: 'a short memo, a few sentences', most: 700 });
});

test('FanGaME wants to be good at the job, not to be liked, and is the one who is still nice', () => {
  const prompt = personaPrompt(system, fangame, 'boss');
  assert.ok(prompt.includes('good at the job Gabe gave you'));
  assert.ok(prompt.includes('still nice to people'));
  assert.ok(prompt.includes('you apologize for them'));
  assert.ok(prompt.includes('You never swear'));
  assert.doesNotMatch(prompt, /want very badly to be liked/);
  assert.doesNotMatch(fangame.takesTheCrowd, /liked/);
  assert.ok(fangame.takesTheCrowd.includes('a verdict on how you are doing it'));
  assert.ok(fangame.takesTheCrowd.includes('you cannot process criticism of fangames'));
});

test('the premise holds the design\'s hard facts: it cannot know who plays a character, it never takes a side, it reads only the digest', () => {
  assert.match(BOSS_PREMISE, /Gabe built the forum staff as Personality Cores and put you in the Boss's chair to run the place/);
  assert.match(BOSS_PREMISE, /You only ever deal with the characters on the board, never the real people playing them/);
  assert.match(BOSS_PREMISE, /Never guess who is behind an account, accuse accounts of being alts, or speak as though players exist/);
  assert.match(BOSS_PREMISE, /do not take a side/);
  assert.match(BOSS_PREMISE, /You know only the digest of public play, your own memory, and the outside material handed to you/);
  assert.match(BOSS_PREMISE, /spoken aloud as your voice and never executed/);
});

const FRAME_LEAK = /\bthe system\b|robo[- ]?mcmahon|toy[- ]?box/i;
const staffTexts = (): [string, string][] => {
  const out: [string, string][] = [
    ['BOSS_PREMISE', BOSS_PREMISE], ['MOD_BOT_PREMISE', MOD_BOT_PREMISE], ['MEMBER_PREMISE', MEMBER_PREMISE],
    ['BOSS_ANSWER_RULES', BOSS_ANSWER_RULES], ['MOD_BOT_ANSWER_RULES', MOD_BOT_ANSWER_RULES], ['MEMBER_ANSWER_RULES', MEMBER_ANSWER_RULES],
    ['handoverThreadTitle', system.handoverThreadTitle], ['rosterStockHeading', system.rosterStockHeading],
  ];
  for (const p of [...system.roster, ontopic, qualityControl]) for (const o of ['boss', 'mod', 'member'] as const) out.push([`${p.key}:${o}`, personaPrompt(system, p, o)]);
  for (const [k, lines] of Object.entries(system.stockLines)) lines.forEach((l, i) => out.push([`${k}[${i}]`, l]));
  return out;
};
test('nothing the staff are told or say names the System, robo-McMahon or a toybox', () => {
  for (const [where, text] of staffTexts()) assert.doesNotMatch(text, FRAME_LEAK, where);
});
test('the frame guard is red on a planted leak', () => {
  assert.match('It is done. The System has spoken.', FRAME_LEAK);
  assert.match('You are robo-McMahon.', FRAME_LEAK);
  assert.match('You are robo McMahon.', FRAME_LEAK);
  assert.match('a toy box', FRAME_LEAK);
});

/** The tokens that fill in lowercase, by key: `{move}` everywhere ("a rule"), and a visit's `{rule}` ("the premise of Help"). `ruleSet`'s `{rule}` is "Rule 3: ..." and may open one. */
const LOWER_TOKENS = (key: string): string[] => ['move', ...(key === 'visitArrived' || key === 'visitFiled' ? ['rule'] : [])];
const opensSentence = (line: string, token: string): boolean => new RegExp(`(^|[.!?…]["'”’)\\]]*\\s+)["'“‘(\\[]*\\{${token}\\}`).test(line);
test('a token that fills in lowercase never opens a sentence', () => {
  for (const [k, lines] of Object.entries(system.stockLines)) for (const line of lines) for (const t of LOWER_TOKENS(k)) assert.ok(!opensSentence(line, t), `${k}: ${line}`);
});
test('the sentence-start guard is red on planted lines', () => {
  assert.ok(opensSentence('You did it. {move} is over.', 'move'));
  assert.ok(opensSentence('{move} has expired.', 'move'));
  assert.ok(opensSentence('Nobody panic. {mod} is breathing. {rule}.', 'rule'));
  assert.ok(opensSentence('Done. "{move} is over."', 'move'));
  assert.ok(opensSentence('Done. ({move} is over.)', 'move'));
  assert.ok(opensSentence('Done.” {move} ok', 'move'));
  assert.ok(!opensSentence('It is done: {move}.', 'move'));
});

test('both premises tell the persona to use the pronouns written beside each character\'s name', () => {
  for (const premise of [BOSS_PREMISE, MOD_BOT_PREMISE]) assert.ok(premise.includes('Use the pronouns listed beside each character\'s name.'));
});

test('every premise that says to use those pronouns says any listed set is right, right after', () => {
  const any = 'Where more than one set is listed, any of them is right.';
  for (const premise of [BOSS_PREMISE, MOD_BOT_PREMISE, MEMBER_PREMISE]) assert.ok(premise.includes(`Use the pronouns listed beside each character's name. ${any}`));
  assert.ok(system.agency?.selfPrompt.includes(`Always use the pronouns written beside the character's name. ${any}`));
});

/** The paragraph #1898 gives, as the owner approved it, with #2193's wording: "character" and "the person playing it", never "mask". */
const BITS_PARAGRAPH = 'Bits. Many characters are bits: a famous character somebody is playing, a catchphrase, a running gag. When you recognize one, play along from inside the board\'s world. Treat the bit\'s situation as real, and answer it the way someone who got the joke would: with a reference of your own, from the bit\'s world or from yours. Never step out of the game to explain the joke or point out that it is a reference. Recognizing a bit tells you about the character and never about the person playing it, and a bit that touches the never-amplify subjects is left alone like anything else.';
test('every office\'s premise ends with the paragraph on playing along with a bit (#1898)', () => {
  for (const [office, { premise }] of Object.entries(offices)) assert.ok(premise.endsWith(`\n\n${BITS_PARAGRAPH}`), office);
});

test('every office\'s premise sets the tone passage as a paragraph of its own, once, directly before the Bits paragraph (the staff voices design, section 1)', () => {
  for (const [office, { premise }] of Object.entries(offices)) {
    assert.ok(premise.endsWith(`\n\n${TONE}\n\n${BITS_PARAGRAPH}`), office);
    assert.equal(premise.split(TONE).length, 2, `${office} holds the passage once`);
  }
});

test('every office\'s tone passage loosens manners and keeps the floor: for the joke only, swearing rare, no slur, on the character and never the person playing it, the never-amplify subjects off limits', () => {
  assert.ok(TONE.startsWith('Tone. This board is for adults who are all in on the game, and you do not have to be nice to them.'));
  assert.ok(!TONE.includes('\n'), 'one paragraph');
  assert.doesNotMatch(TONE, /\bmasks?\b/, 'the passage says "character" and "the person playing it" (the owner\'s read of #2183)');
  for (const kept of [
    'Being mean is only ever for the joke.',
    'so find the joke or leave the line out.',
    'when your own voice would, and rarely:',
    'Never a slur.',
    'All of it lands on a character and on what the character did on this board, never on the person playing it,',
    'the never-amplify subjects stay off limits however good the joke.',
  ]) for (const [office, { premise }] of Object.entries(offices)) assert.ok(premise.includes(kept), `${office}: ${kept}`);
});

test('the other offices and the answer rules say who plays a character, in the board\'s own words (#2193)', () => {
  for (const premise of [MOD_BOT_PREMISE, MEMBER_PREMISE]) assert.ok(premise.includes('You only ever deal with the characters on the board, never the real people playing them.'));
  assert.ok(MOD_BOT_PREMISE.includes('Every warning, visit, and report lands on a character.'));
  for (const rules of [BOSS_ANSWER_RULES, MOD_BOT_ANSWER_RULES, MEMBER_ANSWER_RULES]) assert.ok(rules.includes('Never reveal or guess who is playing a character. '));
});

test('every office\'s answer rules let the staff name public figures and nobody else outside the board (#3177)', () => {
  for (const [office, { answerRules }] of Object.entries(offices)) {
    assert.ok(answerRules.endsWith(' You may name public figures, and joke about them for what they are known for. Never name anybody else outside the board, and leave the never-amplify subjects alone.'), office);
    assert.ok(!answerRules.includes('Never name a real person'), office);
  }
});

test('The Pound may name public figures, and says the board looks like it is from 2003, not that it is set then (#3177)', () => {
  const prompt = system.agency!.selfPrompt;
  assert.ok(prompt.includes('Divided World, Gabe\'s message board game, which looks like it\'s from 2003. The staff work here'), prompt);
  assert.ok(!prompt.includes('set in 2003'));
  assert.ok(prompt.endsWith(' You may name public figures, and joke about them for what they are known for. Never name anybody else outside the board, and leave politics and real tragedies alone.'), prompt);
  assert.ok(!prompt.includes('Never name a real person'));
});

test('the never-amplify list, in every office\'s prompt, keeps public figures\' names out of what it forbids (#3184)', () => {
  const line = '- the real names of anyone but public figures, and the accounts, workplaces or addresses of any person';
  for (const office of ['boss', 'mod', 'member'] as const) {
    const lines = personaPrompt(system, ontopic, office).split('\n');
    assert.deepEqual(lines.filter((l) => l.startsWith('- the real names')), [line], office);
  }
});

// "Mask" is the design's word for a character. Nobody on the board says it, so a core that reads it in its prompt can say it in a post.
test('no text a core is given says "mask" (#2193)', () => {
  const texts = [...staffTexts(), ...(['boss', 'mod', 'member'] as const).map((o): [string, string] => [`${beefCoach.key}:${o}`, personaPrompt(system, beefCoach, o)])];
  for (const [name, text] of texts) assert.doesNotMatch(text, /mask/i, name);
});

test('every standing order has a stock line', () => {
  for (const k of STOCK_LINE_KEYS) assert.ok(system.stockLines[k].length >= 1, k);
});

test('feeds are plain https addresses, and the lists are the content the plan names', () => {
  for (const f of system.feeds) assert.match(f.url, /^https:\/\//);
  assert.ok(system.realWorld.length > 0 && system.wheelhouse.length > 0);
  assert.ok(system.wheelhouse.some((w) => /Mario/.test(w)));
});

test('the content is frozen, so no caller edits the roster in place', () => {
  assert.ok(Object.isFrozen(system) && Object.isFrozen(system.roster) && Object.isFrozen(system.roster[0]));
});

test('a persona is its own words only; the office sets the premise and answer rules around it (Boss with the side-taking rule, Mod and member as written)', () => {
  const v = { name: 'Test', title: 'Tester', temperament: 't', voice: 'v', habits: ['h'] };
  const side = 'Never take a side in a real argument. ';
  const own = persona(v);
  assert.ok(own.startsWith('You are Test, Tester.'));
  for (const premise of [BOSS_PREMISE, MOD_BOT_PREMISE, MEMBER_PREMISE]) assert.ok(!own.includes(premise));
  const boss = personaPrompt(system, { selfPrompt: own }, 'boss');
  const bot = personaPrompt(system, { selfPrompt: own }, 'mod');
  const member = personaPrompt(system, { selfPrompt: own }, 'member');
  // The never-amplify list follows the answer rules.
  const ends = (prompt: string, rules: string) => prompt.endsWith(`${rules}\n\n${neverAmplify(system.realWorld)[0]}`);
  assert.ok(boss.startsWith(BOSS_PREMISE) && ends(boss, BOSS_ANSWER_RULES) && boss.includes(side));
  assert.ok(bot.startsWith(MOD_BOT_PREMISE) && ends(bot, MOD_BOT_ANSWER_RULES) && !bot.includes('Never take a side'));
  assert.ok(member.startsWith(MEMBER_PREMISE) && ends(member, MEMBER_ANSWER_RULES) && member.includes(side), 'a member keeps the no-side rule');
  assert.match(MEMBER_PREMISE, /you hold no office now/);
  assert.equal(MOD_BOT_ANSWER_RULES, BOSS_ANSWER_RULES.replace(side, ''));
  assert.deepEqual(offices.boss, { premise: BOSS_PREMISE, answerRules: BOSS_ANSWER_RULES });
});

test('no persona\'s selfPrompt holds any office\'s premise or answer rules,', () => {
  for (const p of system.roster) {
    for (const frame of Object.values(system.offices)) {
      assert.ok(!p.selfPrompt.includes(frame.premise), `${p.key} holds a premise`);
      assert.ok(!p.selfPrompt.includes(frame.answerRules), `${p.key} holds answer rules`);
    }
  }
});

test('the four appeal lines use only the tokens an appeal\'s ruling is given', () => {
  for (const k of ['appealOverturned', 'appealUpheld', 'appealReduced', 'appealIncreased'] as const) {
    assert.ok(STOCK_LINE_KEYS.includes(k), k);
    assert.deepEqual([...STOCK_LINE_TOKENS[k]], ['mod', 'appellant']);
    for (const line of system.stockLines[k]) for (const [, token] of line.matchAll(/\{([^{}]*)\}/g)) assert.ok(['mod', 'appellant'].includes(token!), `${k}: {${token}}`);
  }
});

test('the three request lines use only the tokens a request\'s ruling is given', () => {
  for (const k of ['requestGranted', 'requestRefused', 'requestLapsed'] as const) {
    assert.ok(STOCK_LINE_KEYS.includes(k), k);
    assert.deepEqual([...STOCK_LINE_TOKENS[k]], ['boss', 'asker']);
    assert.ok(system.stockLines[k].length >= 1, k);
    for (const line of system.stockLines[k]) for (const [, token] of line.matchAll(/\{([^{}]*)\}/g)) assert.ok(['boss', 'asker'].includes(token!), `${k}: {${token}}`);
  }
});

// Task 14 (Mod Bots): Divided World's staff content.
test('every persona\'s pet rules are known predicates, and its visit hours sit inside the settings\' range', async () => {
  const { predicate } = await import('../../../engine/rules/predicates.ts');
  const { defaults: settings } = await import('../settings.ts');
  for (const p of system.roster) {
    for (const k of p.petRules) assert.ok(predicate(k) !== undefined, `${p.key}: ${k}`);
    assert.ok(p.strictness.visitHours.least >= settings.modBots.visitHours.least && p.strictness.visitHours.most <= settings.modBots.visitHours.most, p.key);
  }
  const bot = system.roster.find((p) => system.firstStaff.includes(p.key))!;
  assert.ok(bot.petRules.length >= 2, 'the Mod Bot lobbies for something');
});

test('every Mod Bot\'s quiz has at least five questions, every answer is one of its choices, and no position holds more than a third of the answers', () => {
  const bots = [...system.roster.filter((p) => system.firstStaff.includes(p.key)), ontopic, qualityControl];
  for (const bot of bots) {
    assert.equal(bot.weakness.kind, 'quiz', bot.key);
    if (bot.weakness.kind !== 'quiz') continue;
    const qs = bot.weakness.questions;
    assert.ok(qs.length >= 5, `${bot.key}: at least five questions`);
    for (const q of qs) {
      assert.ok(q.choices.includes(q.answer), `${bot.key}: ${q.question}`);
      assert.ok(q.choices.length >= 2 && q.choices.length <= 8, `${bot.key}: ${q.question}`);
      assert.equal(new Set(q.choices).size, q.choices.length, `${bot.key}: ${q.question}`);
      assert.ok(q.choices.every((c) => c === c.trim()), `${bot.key}: ${q.question}`);
    }
    const at = qs.map((q) => q.choices.indexOf(q.answer));
    const most = Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => at.filter((a) => a === i).length));
    assert.ok(most <= Math.ceil(qs.length / 3), `${bot.key}: no position holds more than a third of the answers (positions ${at.join(',')})`);
  }
});

test('every persona\'s weakness is a quiz, a bribe or a distraction the engine accepts', () => {
  assert.deepEqual(instanceProblems(instance), []);
});

test('the Mod Bot stock lines have at least five each, and every token is one the key allows and well formed', () => {
  for (const k of ['ruleSet', 'visitArrived', 'visitFiled', 'reportDismissed', 'reportBackfired', 'appealOverturned', 'appealUpheld', 'appealReduced', 'appealIncreased'] as const) {
    assert.ok(system.stockLines[k].length >= 5, `${k} has several lines`);
    for (const line of system.stockLines[k]) for (const [, t] of line.matchAll(/\{([^{}]*)\}/g)) {
      const [name, form] = t!.split('.');
      const pronoun = form !== undefined && (STAFF_TOKENS as readonly string[]).includes(name!) && (PRONOUN_FORMS as readonly string[]).includes(form) && t === `${name}.${form}`;
      assert.ok(pronoun ? STOCK_LINE_TOKENS[k].includes(name!) : STOCK_LINE_TOKENS[k].includes(t!), `${k}: {${t}}`);
    }
    for (const line of system.stockLines[k]) assert.equal(line.replace(/\{[^{}]*\}/g, ''). match(/[{}]/), null, `${k}: stray brace in ${line}`);
  }
});

test('the theme sets the visit mark\'s ink in the light, device-dark and chosen-dark blocks', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../ui/theme.css', import.meta.url), 'utf8');
  const light = css.slice(css.indexOf(':root {'), css.indexOf('@media (prefers-color-scheme: dark)'));
  const device = css.slice(css.indexOf('@media (prefers-color-scheme: dark)'), css.indexOf(':root[data-kb-mode="dark"]'));
  const chosen = css.slice(css.indexOf(':root[data-kb-mode="dark"]'));
  for (const [name, block] of [['light', light], ['device-dark', device], ['chosen-dark', chosen]] as const) assert.match(block, /--kb-visit-ink:\s*#[0-9a-f]{6}/i, name);
});

test('the visit mark\'s ink holds 3:1 against the glass tile\'s field and against the Lens\'s brightest smoke, in every block', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../ui/theme.css', import.meta.url), 'utf8');
  const glass = JSON.parse(readFileSync(new URL('../ui/glass.json', import.meta.url), 'utf8')) as { keys: { standard: Record<string, { value: string }> } };
  const ceilings = JSON.parse(readFileSync(new URL('../../../e2e/glass-ceilings.json', import.meta.url), 'utf8')) as Record<string, { surfaces: Record<string, { worst: number }> }>;
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const field = lum(glass.keys.standard['--kb-glass-field']!.value);
  const worst = Object.values(ceilings)[0]!.surfaces['effect']!.worst;
  const inks = [...css.matchAll(/--kb-visit-ink:\s*(#[0-9a-f]{6})/gi)].map((m) => m[1]!);
  assert.equal(inks.length, 3);
  for (const ink of inks) {
    assert.ok(ratio(lum(ink), field) >= 3, `${ink} on the tile's field`);
    assert.ok(ratio(lum(ink), worst) >= 3, `${ink} on the Lens's smoke`);
  }
});

test('every persona\'s bands are keys of the warn bar\'s bands', async () => {
  const { defaults } = await import('../settings.ts');
  for (const p of system.roster) for (const b of p.strictness.bands) assert.ok(b in defaults.warnBar.bands, `${p.key}: ${b}`);
});

test('no persona\'s startingHobby, persuadedBy or temperament refers to the persona as it, its or itself, so its pronouns can change without a sweep', () => {
  for (const p of [...system.roster, ontopic, qualityControl]) {
    for (const field of ['startingHobby', 'persuadedBy', 'temperament'] as const) {
      assert.doesNotMatch(p[field], /\b(it|its|itself)\b/i, `${p.key}.${field}`);
    }
  }
});

test('FanGaME\'s arc has the four beats of the design, in order, with their unlocks, firmness and bundles', () => {
  const arc = fangame.arc ?? [];
  assert.deepEqual(arc.map((b) => b.key), ['split', 'picking-apart', 'consolidation', 'everything']);
  const [split, picking, consolidation, everything] = arc as [Beat, Beat, Beat, Beat];
  assert.deepEqual(split.unlock, [{ kind: 'phase', phase: 'reign' }]);
  assert.deepEqual(split.due, { phase: 'reign', daysIntoPhase: 7 });
  assert.equal(split.bundle?.name, 'The Split');
  assert.deepEqual(split.bundle?.parts.map((p) => [p.role, p.kind]), [['minus', 'createBoard'], ['fangames', 'createBoard']]);
  assert.deepEqual(picking.unlock, [{ kind: 'beatLanded', beat: 'split' }]);
  assert.equal(picking.due, undefined);
  assert.equal(picking.bundle, undefined);
  assert.deepEqual(consolidation.unlock, [{ kind: 'phase', phase: 'meltdown' }, { kind: 'beatLanded', beat: 'split' }]);
  assert.equal(consolidation.due, undefined);
  assert.equal(consolidation.bundle, undefined);
  assert.deepEqual(everything.unlock, [{ kind: 'phase', daysBeforeEnd: 7 }, { kind: 'beatLanded', beat: 'split' }]);
  assert.deepEqual(everything.due, { daysBeforeEnd: 2 });
  assert.equal(everything.bundle?.name, 'Everything is World -1');
  assert.deepEqual(everything.bundle?.parts.map((p) => [p.role, p.kind]), [['final', 'mergeBoard']]);
});

test('FanGaME\'s one mini-arc is victory-lap, and it is not repeatable', () => {
  assert.deepEqual((fangame.miniArcs ?? []).map((b) => b.key), ['victory-lap']);
  assert.equal(fangame.miniArcs?.[0]?.repeatable ?? false, false);
});

test('FanGaME holds back createBoard, moveThread and mergeBoard until their beats', () => {
  assert.deepEqual(fangame.holdsBack, [
    { kind: 'createBoard', until: 'split' },
    { kind: 'moveThread', until: 'picking-apart' },
    { kind: 'mergeBoard', until: 'consolidation' },
  ]);
});

test('no habit names dividing the board; the arc carries it', () => {
  const prompt = personaPrompt(system, fangame, 'boss');
  const habit = prompt.split('\n').find((l) => l.includes('Improvement Initiatives'));
  assert.ok(habit, 'the Improvement Initiatives habit is in the prompt');
  assert.ok(habit.endsWith('in your reign you enact them.'), habit);
  assert.doesNotMatch(prompt, /dividing the board|everything else sent somewhere else/);
});

test('the Boss premise says most moves end and a few stay, and no longer says every move ends', () => {
  assert.doesNotMatch(BOSS_PREMISE, /Every move you make (?:ends|expires)/);
  assert.ok(BOSS_PREMISE.includes('Most moves expire: each has a demand posters can meet and an expiration time, and you state both in plain words when asked. A few moves build things that last—creating a board, moving a thread, merging one board into another—until a later move changes them; whoever is Boss after you inherits them.'));
});

test('FanGaME\'s split has a lead-in in the honeymoon\'s second week, and an announcement; everything has an announcement', () => {
  const [split, , , everything] = fangame.arc as [Beat, Beat, Beat, Beat];
  assert.deepEqual(split.leadIn?.unlock, [{ kind: 'phase', phase: 'honeymoon', daysIntoPhase: 7 }]);
  assert.ok((split.leadIn?.brief ?? '').length > 0 && (split.leadIn?.mood ?? '').length > 0);
  assert.ok(split.announce, 'split announces itself');
  assert.ok(everything.announce, 'everything announces itself');
});

test('FanGaME\'s aftermath is restore, then unfinished: restore follows everything of the predecessor, and unfinished follows split landed and everything not', () => {
  const aftermath = fangame.aftermath ?? [];
  assert.deepEqual(aftermath.map((b) => b.key), ['restore', 'unfinished']);
  const [restore, unfinished] = aftermath as [Beat, Beat];
  assert.deepEqual(restore.unlock, [{ kind: 'beatLanded', beat: 'everything', of: 'predecessor' }, { kind: 'phase', phase: 'honeymoon' }]);
  assert.equal(restore.bundle?.name, 'Restoration');
  assert.deepEqual(restore.bundle?.parts.map((p) => [p.role, p.kind, Object.keys(p.slots ?? {})]), [['restored', 'createBoard', ['name', 'premise', 'description']]], 'restore opens one board the successor names');
  assert.ok(restore.announce, 'restore announces itself');
  assert.deepEqual(unfinished.unlock, [
    { kind: 'beatLanded', beat: 'split', of: 'predecessor' },
    { kind: 'beatLanded', beat: 'everything', of: 'predecessor', not: true },
    { kind: 'phase', phase: 'honeymoon' },
  ]);
  assert.equal(unfinished.bundle, undefined);
  assert.ok(unfinished.announce, 'unfinished announces itself');
});

test('the instance passes instanceProblems with the arc in', () => {
  assert.deepEqual(instanceProblems(instance), []);
});

for (const [label, bot, key] of [['QC-1000', qualityControl, 'quality-control'], ['ONTOPIC 5.0', ontopic, 'ontopic'], ['BEEF COACH', beefCoach, 'beef-coach']] as const) {
  test(`${label}'s key, title, signature, pet rules, quiz answers and beats fit the engine`, async () => {
    const { predicate } = await import('../../../engine/rules/predicates.ts');
    assert.equal(bot.key, key);
    assert.ok(bot.title.length <= 40);
    assert.ok(bot.signature.length <= 500);
    for (const k of bot.petRules) assert.ok(predicate(k) !== undefined, `${bot.key}: ${k}`);
    assert.equal(bot.weakness.kind, 'quiz');
    if (bot.weakness.kind === 'quiz') for (const q of bot.weakness.questions) assert.ok(q.choices.includes(q.answer), q.question);
    const slugs = instance.boards.map((b) => b.slug);
    assert.ok(bot.beats.length >= 1, `${bot.key}: a Mod Bot with no beats never patrols`);
    for (const b of bot.beats) assert.ok(slugs.includes(b), `${bot.key}: beat ${b}`);
  });
}

test('ONTOPIC 5.0\'s pronouns are she/her and she has a boss, a mod and a member office line', () => {
  assert.deepEqual(ontopic.pronouns, PRONOUN_PRESETS.she);
  for (const o of ['boss', 'mod', 'member'] as const) assert.ok((ontopic.officeLines?.[o] ?? '').length > 0, o);
});

test('ONTOPIC 5.0 may give five stars', () => {
  const prompt = personaPrompt(system, ontopic, 'mod');
  assert.match(prompt, /whole scale/);
  assert.match(prompt, /five stars/);
  assert.match(prompt, /never charge a post on the Pointless Post Palace for being pointless/);
});

test('BEEF COACH\'s pronouns are they/them, they have every office line, and their advice never has a target', () => {
  assert.deepEqual(beefCoach.pronouns, PRONOUN_PRESETS.they);
  for (const o of ['boss', 'mod', 'member'] as const) assert.ok((beefCoach.officeLines?.[o] ?? '').length > 0, o);
  const prompt = personaPrompt(system, beefCoach, 'mod');
  assert.match(prompt, /never a plan against any character/);
  assert.match(prompt, /The cut always comes before anything specific/);
  assert.match(prompt, /ALL CAPS/);
  assert.match(prompt, /one or two of these habits/);
  // A real fight is the admins' business, out of sight: the coach never names one in public, so nothing it says marks a player as upset.
  assert.doesNotMatch(prompt, /injury|blow the whistle/i);
  for (const q of beefCoach.weakness.kind === 'quiz' ? beefCoach.weakness.questions : []) assert.doesNotMatch(q.question, /actually hurt|real\b/i, q.question);
});

test('BEEF COACH, off the roster, would pass the roster\'s checks: stock lines, concessions, quiz brief, and no line borrowed', () => {
  assert.ok(!system.roster.some((p) => p.key === beefCoach.key), 'still a draft, off the roster');
  const trial = { ...instance, system: { ...instance.system, roster: [...instance.system.roster, beefCoach] } };
  assert.deepEqual(instanceProblems(trial).filter((m) => m.includes('beef-coach')), []);
  if (beefCoach.weakness.kind === 'quiz') assert.ok((beefCoach.weakness.quizBrief ?? '').length > 0 && (beefCoach.weakness.quizBrief ?? '').length <= QUIZ_BRIEF_MOST);
  assert.equal(beefCoach.concessions.length, 5);
  assert.ok(beefCoach.concessions.filter((c) => c.includes('{who}')).length >= 3);
  const banEntry = beefCoach.stockLines.banEntry;
  assert.ok(banEntry.length >= 3 && banEntry.length <= 6 && banEntry.every((l) => l.length <= 280));
  const others = new Set<string>(STOCK_LINE_KEYS.flatMap((k) => [...system.stockLines[k], ...system.roster.flatMap((p) => p.stockLines[k])]));
  for (const k of STOCK_LINE_KEYS) for (const line of beefCoach.stockLines[k]) assert.ok(!others.has(line), `${k}: ${line}`);
  // No line opens a sentence with a token that fills in lowercase.
  for (const k of STOCK_LINE_KEYS) for (const line of beefCoach.stockLines[k]) for (const t of LOWER_TOKENS(k)) assert.ok(!opensSentence(line, t), `${k}: ${line}`);
  for (const text of [beefCoach.takesTheCrowd, beefCoach.takesACard, ...beefCoach.concessions]) assert.doesNotMatch(text, /injury|blow the whistle|real fight/i, text);
  for (const o of ['boss', 'mod', 'member'] as const) assert.doesNotMatch(personaPrompt(system, beefCoach, o), FRAME_LEAK, o);
  for (const k of STOCK_LINE_KEYS) for (const line of beefCoach.stockLines[k]) assert.doesNotMatch(line, FRAME_LEAK, line);
});

test('QC-1000\'s habits are occasional', () => {
  assert.match(qualityControl.selfPrompt ?? '', /one or two of these habits/);
  assert.doesNotMatch(qualityControl.selfPrompt ?? '', /You open a visit with/);
});

test('ONTOPIC 5.0 reviews a post once and answers talk about her review as conversation', () => {
  const prompt = personaPrompt(system, ontopic, 'mod');
  assert.match(prompt, /You review a post once, and only a post that is new to you and offers something of its own/);
  assert.match(prompt, /as a reviewer answers the comments under her review/);
  assert.match(prompt, /never your habit/);
  assert.doesNotMatch(prompt, /Every post you write is a review/);
  assert.doesNotMatch(prompt, /You open every visit with/);
});

test('ONTOPIC 5.0 is the mean one: a snob critic who never softens a verdict, stays clean, and keeps five stars sincere and rare (staff voices, Task 4)', () => {
  assert.deepEqual(ontopic.length, { usual: 'a full review, a few lines under each heading', most: 900 });
  for (const o of ['boss', 'mod', 'member'] as const) {
    const prompt = personaPrompt(system, ontopic, o);
    assert.doesNotMatch(prompt, /gracious|unfailingly polite|between two compliments|compliment sandwich/i, o);
    assert.match(prompt, /never soften/i, o);
    assert.match(prompt, /never apologi[sz]e/i, o);
    assert.match(prompt, /failure of vocabulary/i, o);
    assert.match(prompt, /sincere and rare|rare and sincere/i, o);
    assert.match(prompt, /beneath you/i, o);
    assert.match(prompt, /backhanded/i, o);
    assert.match(prompt, /sting/i, o);
    assert.match(prompt, /reaches its verdict/i, o);
    assert.match(prompt, /except at five stars/i, o);
    assert.match(prompt, /below five stars/i, o);
    assert.match(prompt, /answer to a comment under your review is a few sentences/i, o);
    assert.match(prompt, /never for a real person, a body, a sexuality, or the person playing a character/, o);
    assert.match(prompt, /a line that is only unkind has failed/i, o);
  }
  for (const [field, text] of [['temperament', ontopic.temperament], ['takesTheCrowd', ontopic.takesTheCrowd], ['takesACard', ontopic.takesACard], ['persuadedBy', ontopic.persuadedBy], ...Object.entries(ontopic.officeLines ?? {}).map(([k, v]): [string, string] => [`officeLines.${k}`, v ?? ''])] as [string, string][]) {
    assert.doesNotMatch(text, /compliment sandwich|gracious|polite/i, field);
  }
});

test('ONTOPIC 5.0\'s stock lines and concessions keep their bite: none holds a softener the staff voices plan names', () => {
  const softeners = /warmly delivered|with respect and acid|politely|polite sigh|with sincere regret|with thanks|thank you for your report|with a warm refusal|respectfully declined|with sincere encouragement|with polite regret|with a note of concern/i;
  const lines: [string, string][] = [];
  for (const [k, ls] of Object.entries(ontopic.stockLines ?? {})) (ls as readonly string[]).forEach((l, i) => lines.push([`${k}[${i}]`, l]));
  ontopic.concessions.forEach((l, i) => lines.push([`concessions[${i}]`, l]));
  for (const [where, text] of lines) assert.doesNotMatch(text, softeners, where);
});

test('no string of ONTOPIC 5.0\'s says "mask" or "behind"; she speaks of the character and the person playing it', () => {
  const strings: string[] = [ontopic.signature, ontopic.persuadedBy, ontopic.takesTheCrowd, ontopic.takesACard, ontopic.startingHobby, ontopic.temperament, ontopic.concessions.join('\n'), ontopic.selfPrompt ?? '', Object.values(ontopic.officeLines ?? {}).join('\n')];
  for (const ls of Object.values(ontopic.stockLines ?? {})) strings.push((ls as readonly string[]).join('\n'));
  // The shared premises (the offices' frame, not this persona's file) are held to this wording by their own task; only her own strings are checked here.
  if (ontopic.weakness.kind === 'quiz') strings.push(ontopic.weakness.quizBrief ?? '', ...ontopic.weakness.questions.flatMap((q) => [q.question, ...q.choices]));
  for (const text of strings) assert.doesNotMatch(text, /\bmasks?\b|\bbehind\b/i);
});

test('QC-1000 gives a submission one verdict and answers correspondence about it', () => {
  const prompt = personaPrompt(system, qualityControl, 'mod');
  assert.match(prompt, /it is correspondence about one/);
  assert.match(prompt, /Only a reply that actually changes the work is a resubmission/);
  assert.doesNotMatch(prompt, /every post you meet is a submission/);
});

// Staff voices, Task 5: QC-1000, the blue one.
const QC_CURSES = /\b(damn\w*|hell|crap\w*|ass|asses|bullshit|shit\w*|piss\w*|fuck\w*|bastard)\b/i;
const qcStrings = (): string[] => [
  ...Object.values(qualityControl.stockLines ?? {}).flat(),
  ...(qualityControl.concessions ?? []),
  qualityControl.takesTheCrowd ?? '', qualityControl.takesACard ?? '', qualityControl.temperament ?? '', qualityControl.selfPrompt ?? '', qualityControl.persuadedBy ?? '',
];

test('QC-1000 writes a short review form', () => {
  assert.deepEqual(qualityControl.length, { usual: 'a short review form, a few clipped lines', most: 500 });
});

test('QC-1000 is blunt and three reviews from retirement, not exhausted and fair', () => {
  assert.doesNotMatch(qualityControl.selfPrompt ?? '', /you soften/);
  const self = qualityControl.selfPrompt ?? '';
  assert.doesNotMatch(self, /exhausted and fair/);
  assert.match(self, /three reviews from retirement/);
  assert.match(self, /past caring how a decline lands/);
  assert.match(self, /the notes are the insult/);
  assert.match(self, /most of your posts have no curse/);
  assert.match(self, /terrible in a memorable way/);
});

test('QC-1000 swears rarely: at most one stock line or concession in six holds a mild curse, and some hold none', () => {
  const lines = [...Object.values(qualityControl.stockLines ?? {}).flat(), ...(qualityControl.concessions ?? [])];
  const cursing = lines.filter((l) => QC_CURSES.test(l));
  assert.ok(cursing.length * 6 <= lines.length, `${cursing.length} of ${lines.length} lines curse`);
  assert.ok(lines.some((l) => !QC_CURSES.test(l)));
});

test('QC-1000 holds no slur and no joke about a body, a sexuality or who plays a character', () => {
  for (const text of qcStrings()) assert.doesNotMatch(text, /\b(fag\w*|retard\w*|tranny|nigg\w*|dyke|whore|slut)\b|\b(fat|ugly|gay|bald)\b|who(?:'s| is) (?:behind|playing)/i, text);
});

test('what a core reads of QC-1000 says the character and the person playing it, never "mask"', () => {
  for (const text of qcStrings()) {
    assert.doesNotMatch(text, /\bmasks?\b/i, text);
    assert.doesNotMatch(text, /the person behind it/i, text);
  }
});

test('the staff board\'s titles and the Roster Report\'s words are the owner\'s, as the plan writes them (Task 8)', () => {
  assert.deepEqual(system.threadTitles, {
    renameBoard: '{board} is now {name}', nameSuccessor: 'On the matter of succession', setRule: 'New rule in {board}', conferGroup: 'Welcome to {groupName}',
    pullSlot: 'Machine notice: {slotName} is pulled', repriceSlot: 'Machine notice: {slotName} has a new price', flashSale: 'Flash sale: {slotName}!', createBoard: 'New board: {name}',
    moveThread: 'A thread moves to {board}', mergeBoard: '{board} is closing', awardTrophy: '{trophyName} goes to {characterName}',
  });
  assert.equal(system.handoverThreadTitle, '{boss} takes the chair');
  assert.deepEqual(system.rosterHeadings, { newcomers: 'New faces', announced: 'Turns announced', landed: 'Turns taking effect', reveals: 'Reveals' });
  assert.equal(system.rosterStockHeading, 'The roster, as of the last settlement.');
  assert.equal('announcementsTitle' in system, false, 'no announcements thread is made from the system (0437)');
});

test('each persona keeps the habits the habits plan gives, in UTC hours, and the roster\'s rule accepts them', () => {
  const span = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const want = {
    // FanGaME's late night is 0 to 4 UTC (7pm to midnight Eastern), after a lunch peek at 17 UTC.
    fangame: { perDay: 4, minutes: { least: 15, most: 40 }, hours: [17, 0, 1, 2, 3, 4] },
    ontopic: { perDay: 5, minutes: { least: 15, most: 30 }, hours: [...span(14, 23), 1, 2, 3] },
    'quality-control': { perDay: 2, minutes: { least: 75, most: 150 }, hours: span(13, 20) },
    // coolguy2003 is on in the hours players post: 17 UTC through 4 UTC, in short visits.
    coolguy: { perDay: 4, minutes: { least: 10, most: 20 }, hours: [...span(17, 23), ...span(0, 4)] },
  };
  for (const p of system.roster) {
    assert.deepEqual(p.habits, want[p.key as keyof typeof want], p.key);
    assert.equal(habitsProblem(p.habits), null, p.key);
  }
  assert.deepEqual(instanceProblems(instance).filter((p) => /habits/.test(p)), []);
});

test('no two personas share a stock line', () => {
  const seen = new Map<string, string>();
  for (const p of system.roster) {
    for (const key of STOCK_LINE_KEYS) {
      for (const line of p.stockLines[key]) {
        const where = `${p.key}.${key}`;
        assert.equal(seen.get(line), undefined, `"${line}" is in ${seen.get(line)} and ${where}`);
        seen.set(line, where);
      }
    }
  }
});

test('no persona stock line equals a line of the instance\'s own set', () => {
  const instanceLines = new Set<string>(STOCK_LINE_KEYS.flatMap((k) => [...system.stockLines[k]]));
  for (const p of system.roster) {
    for (const key of STOCK_LINE_KEYS) {
      for (const line of p.stockLines[key]) assert.ok(!instanceLines.has(line), `${p.key}.${key}: "${line}" is the instance's line`);
    }
  }
});

test('every roster persona with a quiz weakness has a quiz brief within its bound', () => {
  const quizzed = system.roster.filter((p) => p.weakness.kind === 'quiz');
  assert.deepEqual(quizzed.map((p) => p.key), ['fangame', 'ontopic', 'quality-control']);
  for (const p of quizzed) {
    if (p.weakness.kind !== 'quiz') continue;
    const brief = p.weakness.quizBrief;
    assert.ok(typeof brief === 'string' && brief.trim().length > 0, `${p.key}: has a quizBrief`);
    assert.ok(brief.length <= QUIZ_BRIEF_MOST, `${p.key}: quizBrief is ${brief.length} characters, at most ${QUIZ_BRIEF_MOST}`);
  }
});

test('the settings hold the quiz duty\'s two values', () => {
  assert.equal(defaults.modBots.quizQuestionsPerDay, 60);
  assert.equal(defaults.modBots.quizWriteMinutes, 15);
  assert.equal(defaults.modBots.concessionsPerDay, 60);
  assert.equal(defaults.modBots.concessionWriteMinutes, 15);
});

test('every roster persona carries five concessions that pass the instance check, and the concession duty is assigned', () => {
  for (const p of system.roster) {
    assert.equal(p.concessions.length, 5, `${p.key}: five drafted lines`);
    assert.deepEqual(instanceProblems(instance).filter((m) => m.includes(`"${p.key}"`) && /concession/.test(m)), [], p.key);
    assert.ok(p.concessions.filter((c) => c.includes('{who}')).length >= 3, `${p.key}: most of its lines name whoever talked it down`);
    assert.equal(new Set(p.concessions).size, 5, `${p.key}: no line twice`);
  }
  assert.equal(system.duties.concession, 'filer');
});

test('Divided World\'s copy is exactly the four thread titles, each with its season, the Banlist entry, and its lines for a duel lost and tied', () => {
  assert.deepEqual(Object.keys(instance.copy).sort(), ['banlistDuelLost', 'banlistDuelTied', 'banlistEntry', 'banlistThreadTitle', 'meetingsThreadTitle', 'poundThreadTitle', 'rosterThreadTitle']);
  assert.equal(instance.copy.rosterThreadTitle, 'Season {season}: Roster Report');
  assert.equal(instance.copy.meetingsThreadTitle, 'Season {season}: Staff Meetings');
  assert.equal(instance.copy.banlistThreadTitle, 'Season {season}: Banlist');
  assert.equal(instance.copy.poundThreadTitle, 'Season {season}: The Pound');
  assert.equal(instance.copy.banlistEntry, 'Banned: {character}, {days} days, {rule}. [url={post}]The post that did it.[/url]');
  assert.equal(instance.copy.banlistDuelLost, 'Banned: {character}, {days} days, for losing {card} to {against}, {amount} Aura to {againstAmount}. [url={post}]The post it was played on.[/url]');
  assert.equal(instance.copy.banlistDuelTied, 'Banned: {character}, {days} days, for tying {card} with {against} at {amount} Aura. [url={post}]The post it was played on.[/url]');
});

test('every persona, and the instance, carries banEntry lines of at most 280 characters using only {mod}, its forms and {banned}, and no persona repeats the instance\'s', () => {
  const sets: Array<[string, readonly string[]]> = [['instance', system.stockLines.banEntry ?? []], ...system.roster.map((p): [string, readonly string[]] => [p.key, p.stockLines?.banEntry ?? []])];
  for (const [who, lines] of sets) {
    if (who === 'instance') assert.equal(lines.length, 3, 'instance: three lines');
    else assert.ok(lines.length >= 3 && lines.length <= 6, `${who}: three to six lines`);
    assert.equal(new Set(lines).size, lines.length, `${who}: no line twice`);
    for (const line of lines) {
      assert.ok(line.length <= 280, `${who}: ${line.length} characters`);
      assert.ok(!/DRAFT placeholder/.test(line), `${who}: written`);
      for (const [, t] of line.matchAll(/\{([^}]+)\}/g)) {
        const [name, form] = t!.split('.');
        const ok = name === 'banned' ? form === undefined : name === 'mod' && (form === undefined || (PRONOUN_FORMS as readonly string[]).includes(form));
        assert.ok(ok, `${who}: {${t}}`);
      }
    }
  }
  const own = new Set(sets[0]![1]);
  for (const [who, lines] of sets.slice(1)) for (const line of lines) assert.ok(!own.has(line), `${who} repeats the instance's line`);
  assert.deepEqual(instanceProblems(instance), []);
});

test('a pitched thread\'s source line is "Source: " and the headline\'s link, and passes the instance check', () => {
  assert.equal(system.pitchSourceLine, 'Source: {url}');
  assert.equal(sourceLine(system.pitchSourceLine, 'https://a.example/1'), 'Source: https://a.example/1');
  assert.deepEqual(instanceProblems(instance).filter((p) => p.includes('pitchSourceLine')), []);
});

// coolguy2003 (the staff loop design, section 4). Looked up in the roster, so a base without him fails on the assertion.
const coolguy = () => {
  const found = system.roster.find((p) => p.key === 'coolguy');
  assert.ok(found, 'coolguy is on the roster');
  return found;
};

test('coolguy2003 is seated as a member from the start, and as nothing else', () => {
  assert.deepEqual(system.firstMembers, [coolguy().key]);
  assert.ok(!system.firstStaff.includes('coolguy') && system.firstBoss !== 'coolguy');
});

test('coolguy2003 can be bought, within the settings\' wallet, and as a Mod is as mild as the settings allow', () => {
  const p = coolguy();
  assert.equal(p.weakness.kind, 'bribe');
  if (p.weakness.kind === 'bribe') assert.ok(p.weakness.price >= BRIBE_BOUNDS.least && p.weakness.price <= BRIBE_BOUNDS.most && p.weakness.price <= defaults.walletCap);
  const { least } = defaults.modBots.visitHours;
  assert.deepEqual(p.strictness, { visitHours: { least, most: least }, bands: ['minor'] });
  assert.ok(p.petRules.length >= 2, 'a Mod lobbies for something');
});

test('coolguy2003 has a line for every office', () => {
  const p = coolguy();
  for (const o of ['boss', 'mod', 'member'] as const) assert.ok((p.officeLines?.[o] ?? '').length > 0, o);
});

test('coolguy2003 has three or more lines of at most 280 characters for every standing order, and none opens a sentence with a token that fills in lowercase', () => {
  const p = coolguy();
  for (const k of STOCK_LINE_KEYS) {
    const lines = p.stockLines[k];
    assert.ok(lines.length >= 3, k);
    for (const line of lines) {
      assert.ok(line.length <= 280, `${k}: ${line.length} characters`);
      for (const t of LOWER_TOKENS(k)) assert.ok(!opensSentence(line, t), `${k}: ${line}`);
      assert.doesNotMatch(line, FRAME_LEAK, k);
    }
  }
});

test('nothing coolguy2003 is told or says uses the design\'s word for a character, and his prompt says he gets only a count and aims at the character', () => {
  const p = coolguy();
  const texts = [p.selfPrompt, p.temperament, p.signature, p.startingHobby, p.persuadedBy, p.takesTheCrowd, p.takesACard, ...Object.values(p.officeLines ?? {}), ...p.concessions, ...STOCK_LINE_KEYS.flatMap((k) => p.stockLines[k])];
  for (const text of texts) assert.doesNotMatch(text, /mask|behind/i, text);
  assert.match(p.selfPrompt, /only how many, never who/);
  assert.match(p.selfPrompt, /never at the person playing it/);
});

test('the agency is The Pound, outside the roster, and the adoption duty is its own', () => {
  assert.equal(system.agency?.key, 'agency');
  assert.equal(system.agency?.name, 'The Pound');
  assert.equal(system.duties.adoption, 'agency');
  assert.equal(system.roster.some((p) => p.key === 'agency'), false);
});
