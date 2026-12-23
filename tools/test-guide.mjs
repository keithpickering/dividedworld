/**
 * Tests for the guard in tools/check-guide.mjs.
 *
 *   node tools/test-guide.mjs
 *
 * The guard holds an instance's Strategy Guide to the instance it describes: a hint for each class and no other, only markers the engine
 * fills, only settings the page can say, and no number typed into the prose. Each of those is a guide that reads fine to its author and
 * is wrong to a player (a class card with no hint, a list that draws nothing, a dash where a number was, "6.00 orbs" after a retune
 * to 8.00). So each is planted here and must fire, the real tree is poisoned the same ways, and the real tree runs clean last, so a guard
 * gone quiet over nothing fails here.
 */
import { guideFaults, instanceNames, privacyOverclaims, readInstance, screenSettingsOf } from './check-guide.mjs';

let pass = 0;
const failures = [];

function check(name, condition, detail = '') {
  if (condition) {
    pass++;
    console.log('  PASS  ' + name);
  } else {
    failures.push(name + (detail ? '  <- ' + detail : ''));
    console.log('  FAIL  ' + name + (detail ? '  <- ' + detail : ''));
  }
  return Boolean(condition);
}

const FILE = 'instances/x/guide/strategy-guide.md';
const HINTS_FILE = 'instances/x/guide/hints.ts';
const CLASSES = ['face', 'heel'];
const HINTS = { face: 'Get behind the posts you like.', heel: 'Being hated is a living.' };
const SETTINGS = screenSettingsOf({
  walletCap: 600, reactionCap: 3, charactersPerPlayer: 6, registrationMode: 'invite',
  turnCooldown: { unit: 'day', count: 30 }, systemEnabled: true, seasonLength: { unit: 'week', count: 8 }, economy: { 'whoops.price': 100, 'lurker.crowd': 3 },
});
const GOOD = '## Aura\n\nA wallet holds {{setting:walletCap}} orbs.\n\n<!-- kayfabb:classes -->\n';
const faultsOf = (markdown, o = {}) => guideFaults({ file: FILE, markdown, hints: HINTS, classKeys: CLASSES, settings: SETTINGS, ...o });
const fires = (markdown, pattern, o = {}) => {
  const r = faultsOf(markdown, o);
  return r.length >= 1 && r.every((f) => pattern.test(f.why));
};

/* ---- the hints: exactly the classes ---- */
{
  const missing = faultsOf(GOOD, { hints: { face: HINTS.face } });
  check('a hint map with a class missing fires, naming the class and the hint file', missing.length === 1 && /no hint for the class "heel"/.test(missing[0].why) && missing[0].file === HINTS_FILE, JSON.stringify(missing));
  const extra = faultsOf(GOOD, { hints: { ...HINTS, jabroni: 'Commit to the bit.' } });
  check('a hint map with a key that is not a class fires, naming the key', extra.length === 1 && /"jabroni", which is not one of the instance's classes/.test(extra[0].why), JSON.stringify(extra));
  const blank = faultsOf(GOOD, { hints: { ...HINTS, heel: '  ' } });
  check('a blank hint fires', blank.length === 1 && /hint for the class "heel" is blank/.test(blank[0].why), JSON.stringify(blank));
  const notText = faultsOf(GOOD, { hints: { ...HINTS, heel: 7 } });
  check('a hint that is not text fires', notText.length === 1 && /is blank/.test(notText[0].why), JSON.stringify(notText));
  check('a missing hint map fires', fires(GOOD, /hint map is missing/, { hints: undefined }));
  check('an empty hint map fires once for each class', faultsOf(GOOD, { hints: {} }).length === 2);
}

/* ---- markers ---- */
{
  const r = faultsOf('## A\n\n<!-- kayfabb:leaderboard -->\n');
  check('a marker the engine does not know fires, naming it and the ones it knows', r.length === 1 && /"kayfabb:leaderboard"/.test(r[0].why) && /letter, reactions, classes, cards/.test(r[0].why) && r[0].line === 3, JSON.stringify(r));
  check('each of the engine\'s four markers is clean', faultsOf('## A\n\n<!-- kayfabb:letter -->\n\n<!-- kayfabb:reactions -->\n\n<!-- kayfabb:classes -->\n\n<!-- kayfabb:cards -->\n').length === 0);
  check('a marker after a paragraph is still read', faultsOf('## A\n\nText\n\n<!-- kayfabb:nope -->\n').length === 1);
  check('a marker that shares its line with words would be shown as text, and fires', fires('## A\n\nSee <!-- kayfabb:classes --> here.\n', /does not stand alone/));
  check('an ordinary comment is clean, whatever it says', faultsOf('## A\n\n<!-- kayfabb is a game; 30 days; {{setting:nope}} -->\n\nText.\n').length === 0);
}

/* ---- settings ---- */
{
  const r = faultsOf('## A\n\nA wallet holds {{setting:walletCapp}} orbs.\n');
  check('a {{setting:}} path the settings do not have fires, naming it and its line', r.length === 1 && /\{\{setting:walletCapp\}\}/.test(r[0].why) && r[0].line === 3, JSON.stringify(r));
  check('a path to a setting that is not a number or a span fires', fires('## A\n\nMode {{setting:registrationMode}}.\n', /registrationMode/));
  check('a map with no key fires', fires('## A\n\n{{setting:cardEconomy}} here.\n', /cardEconomy/));
  check('a map key the map does not have fires', fires('## A\n\n{{setting:cardEconomy.nope.price}} here.\n', /nope/));
  check('a setting in a list, a table, a heading and a link is read too', faultsOf('## {{setting:nope1}}\n\n- {{setting:nope2}}\n\n| A |\n| --- |\n| {{setting:nope3}} |\n\n[{{setting:nope4}}](/x)\n').length === 4);
  check('a malformed {{…}} that is not a marker fires', fires('## A\n\nA {{setting:wallet cap}} here.\n', /not a \{\{setting/));
  check('the season\'s length is a span and is clean', faultsOf('## A\n\nA season lasts {{setting:seasonLength}}.\n').length === 0);
  check('the switch is not a number or a span, so {{setting:systemEnabled}} fires', fires('## A\n\nThe System is {{setting:systemEnabled}}.\n', /systemEnabled/));
  check('the wallet, a count, a span and a card\'s price are all clean', faultsOf('## A\n\n{{setting:walletCap}} {{setting:reactionCap}} {{setting:turnCooldown}} {{setting:cardEconomy.whoops.price}} {{setting:cardEconomy.lurker.crowd}}\n').length === 0);
}

/* ---- a fragment link ---- */
{
  const r = faultsOf('## Aura\n\nSee [the nope](#nope).\n');
  check('a #fragment link that names no section fires, naming it and its line', r.length === 1 && /#nope/.test(r[0].why) && r[0].line === 3, JSON.stringify(r));
  check('a #fragment link to a section is clean, in a paragraph, a list and a table', faultsOf('## Aura\n\n[a](#aura)\n\n- [b](#aura)\n\n| H |\n| --- |\n| [c](#aura) |\n').length === 0);
  check('a second section of one title is #title-2, as the page names it', faultsOf('## Aura\n\n## Aura\n\n[a](#aura-2)\n').length === 0 && faultsOf('## Aura\n\n[a](#aura-2)\n').length === 1);
  check('a link to a path or an address is not a fragment and is left alone', faultsOf('## Aura\n\n[a](/updates#x) [b](https://example.com/#y)\n').length === 0);
}

/* ---- a hard break: a backslash that ends a line ---- */
{
  check('clean: a guide with a hard break in a paragraph', faultsOf('## A\n\nHave fun,\\\nGabe\n').length === 0, JSON.stringify(faultsOf('## A\n\nHave fun,\\\nGabe\n')));
  check('a retyped number across a hard break still fires: the break reads as a word boundary', fires('## A\n\nYou can play up to six\\\ncharacters.\n', /number|spelled|typed|\bsix\b/i), JSON.stringify(faultsOf('## A\n\nYou can play up to six\\\ncharacters.\n')));
  check('a setting after a hard break is still read: an unknown path fires', fires('## A\n\nHave fun,\\\n{{setting:walletCapp}}\n', /walletCapp/), JSON.stringify(faultsOf('## A\n\nHave fun,\\\n{{setting:walletCapp}}\n')));
}

/* ---- a retyped number ---- */
{
  const retyped = [
    ['6.00 orbs', '## A\n\nA wallet holds 6.00 orbs.\n'],
    ['30 days', '## A\n\nA Turn waits 30 days.\n'],
    ['a spelled number', '## A\n\nYou can play up to six characters.\n'],
    ['a number, a word, a unit', '## A\n\nYou can leave 3 more reactions.\n'],
    ['a hyphenated span', '## A\n\nIt is a 30-day wait.\n'],
    ['minutes', '## A\n\nIt takes about 20 minutes.\n'],
    ['two weeks', '## A\n\nIt lasts two weeks.\n'],
    ['in a list', '## A\n\n- A character costs 1 invite.\n'],
    ['in a heading', '## Seven days\n'],
    ['in a table cell', '## A\n\n| Wait |\n| --- |\n| 5 days |\n'],
    ['in bold', '## A\n\nUp to **three** reactions.\n'],
    ['in a block quote', '## A\n\n> Up to 9 orbs.\n'],
  ];
  const worded = [
    ['double', '## A\n\nThe Heel will earn double from its corners.\n'],
    ['a fifth', '## A\n\nA reveal earns a fifth more.\n'],
    ['triple', '## A\n\nA Gimmick pays triple.\n'],
    ['twice', '## A\n\nIt pays twice what a vote does.\n'],
    ['half', '## A\n\nIt costs half as much.\n'],
    ['two thirds', '## A\n\nIt keeps two thirds of the wallet.\n'],
    ['a quarter', '## A\n\nIt earns a quarter more.\n'],
    ['four times', '## A\n\nEach vote counts four times over.\n'],
    ['in bold', '## A\n\nIt pays **double**.\n'],
  ];
  for (const [name, markdown] of worded) {
    const r = faultsOf(markdown);
    check(`a retyped multiplier or fraction fires: ${name}`, r.length >= 1 && r.every((f) => /typed into the prose/.test(f.why)), JSON.stringify(r));
  }
  /* The one figure of speech the owner kept (2026-11-26, PR #1133): that exact sentence is clean, and the same words anywhere else are not. */
  check('the owner\'s kept sentence "This place has two halves." is clean', faultsOf('## A\n\nOne more thing. This place has two halves. The board is the game.\n').length === 0, JSON.stringify(faultsOf('## A\n\nThis place has two halves.\n')));
  for (const [name, markdown] of [
    ['the same words in another sentence', '## A\n\nThe wallet has two halves.\n'],
    ['the sentence run on into another', '## A\n\nThis place has two halves, and so does the wallet.\n'],
    ['the kept sentence beside a real fraction', '## A\n\nThis place has two halves. It costs half as much.\n'],
  ]) {
    const r = faultsOf(markdown);
    check(`a fraction outside the owner's kept sentence still fires: ${name}`, r.length >= 1 && r.every((f) => /typed into the prose/.test(f.why)), JSON.stringify(r));
  }
  /* Loser Leaves Town's sentence (2026-12-21, the plan's Task 12, approved with the plan): a match is between two characters by what it is, and no setting says so. The
     check reads a block's words with their marks taken off, so the card's name in bold is the same sentence. */
  const MATCH = '**Loser Leaves Town** matches two characters for a settlement window, and whichever one earns less Aura gets banned, full warn bar or not.';
  check('the owner\'s kept sentence on a match between two characters is clean, its card in bold', faultsOf(`## A\n\nThere is one card that skips all of that. ${MATCH}\n`).length === 0, JSON.stringify(faultsOf(`## A\n\n${MATCH}\n`)));
  for (const [name, markdown] of [
    ['the same words in another sentence', '## A\n\nYou can play two characters for a settlement window.\n'],
    ['the kept sentence beside a real number', `## A\n\n${MATCH} The ban lasts three days.\n`],
  ]) {
    const r = faultsOf(markdown);
    check(`a number outside the kept sentence on a match still fires: ${name}`, r.length >= 1 && r.every((f) => /typed into the prose/.test(f.why)), JSON.stringify(r));
  }
  /* The owner's other kept sentence (2026-12-17, the card browser plan, Task 1): "nine years" is her reference to Team Fortress 2's developer commentary, not an amount, so
     the sentence is cut out before RETYPED reads it as well as before RETYPED_WORD; anywhere else the same words still fire. */
  const NINE = 'After nine years, eight restraining orders, and what can legally be defined as a boatload of 151 proof Bermuda rum, I hope it\'s been worth the wait.';
  check('the owner\'s kept sentence "After nine years, ..." is clean', faultsOf(`## A\n\nWelcome. ${NINE} I wrote this guide.\n`).length === 0, JSON.stringify(faultsOf(`## A\n\n${NINE}\n`)));
  for (const [name, markdown] of [
    ['"After nine years" in another sentence', '## A\n\nAfter nine years, the wallet is empty.\n'],
    ['the sentence run on into another', `## A\n\n${NINE.slice(0, -1)}, and it lasts nine years.\n`],
    ['the kept sentence beside a real retyped number', `## A\n\n${NINE} It holds 6.00 orbs.\n`],
  ]) {
    const r = faultsOf(markdown);
    check(`a retyped number outside the owner's kept sentence still fires: ${name}`, r.length >= 1 && r.every((f) => /typed into the prose/.test(f.why)), JSON.stringify(r));
  }
  /* No more privacy than the game gives (the owner, 2026-11-26, #1145): "no other player", never "nobody", "no one", "only you" or "yours alone". */
  for (const [name, markdown] of [
    ['"Only you see it."', '## A\n\nOnly you see it.\n'],
    ['"nobody learns"', '## A\n\nSo nobody learns who you spared.\n'],
    ['"no one can read"', '## A\n\nNo one can read them.\n'],
    ['"only you can see", in a list', '## A\n\n- A secret class only you can see.\n'],
    ['"yours alone"', '## A\n\nYour conditions are yours alone.\n'],
    ['inside a passage', '## A\n\n<!-- kayfabb:if system-on -->\n\nNobody knows.\n\n<!-- kayfabb:end -->\n'],
  ]) {
    const r = faultsOf(markdown);
    check(`a claim of more privacy than the game gives fires: ${name}`, r.length === 1 && /claims more privacy than the game gives/.test(r[0].why), JSON.stringify(r));
  }
  for (const [name, markdown] of [
    ['"no other player sees it"', '## A\n\nNo other player sees it.\n'],
    ['"nobody" with no seeing or knowing after it', '## A\n\nA silent Turn, so nobody is told. Nobody starts ahead.\n'],
    ['"you alone" that is not "yours alone"', '## A\n\nIt is yours, and no other player can read it.\n'],
  ]) check(`no claim of privacy fires: ${name}`, faultsOf(markdown).length === 0, JSON.stringify(faultsOf(markdown)));
  for (const text of ['So nobody learned who you spared.', 'No one saw it.', 'Nobody knew.', 'Only you knew it.', 'Nobody has known.']) {
    check(`a past tense fires: "${text}"`, privacyOverclaims(text).length === 1, JSON.stringify(privacyOverclaims(text)));
  }
  check('"Nobody heard" stays clean', privacyOverclaims('Nobody heard.').length === 0);
  check('a bare "Only you" is refused, with its stop (#1163)', JSON.stringify(privacyOverclaims('Only you')) === JSON.stringify(['Only you']) && JSON.stringify(privacyOverclaims(' only you. ')) === JSON.stringify(['only you']), JSON.stringify([privacyOverclaims('Only you'), privacyOverclaims(' only you. ')]));
  check('privacyOverclaims names what it found', JSON.stringify(privacyOverclaims('Only you see it, and nobody knows. It is yours alone.')) === JSON.stringify(['Only you see', 'nobody knows', 'yours alone']), JSON.stringify(privacyOverclaims('Only you see it, and nobody knows. It is yours alone.')));
  for (const [name, markdown] of retyped) {
    const r = faultsOf(markdown);
    check(`a retyped number fires: ${name}`, r.length >= 1 && r.every((f) => /typed into the prose/.test(f.why)), JSON.stringify(r));
  }
  const clean = [
    ['a marker beside a unit', 'A wallet holds {{setting:walletCap}} orbs and {{setting:charactersPerPlayer}} characters.'],
    ['the pronoun "one"', 'Leave one reaction, and one is enough for a character.'],
    ['four corners', 'The map has four corners, and each is a way to play.'],
    ['three words that are not units', 'Three words on every card are worth knowing.'],
    ['an ordinal', 'The second day and the first reaction.'],
    ['a number beside a word the settings do not name', 'There are 16 emoji and 2 rows.'],
    ['a version', 'Pre-alpha 0.1 is all there is.'],
    ['a frame that is doubled', 'A Reversal\'s frame is doubled with a folded corner.'],
    ['one of your masks, a half-baked idea', 'One of your masks has a plan and a thirdhand rumor.'],
    ['a marker where the multiple goes', 'Each vote pays {{setting:cardEconomy.whoops.price}} votes\' worth.'],
  ];
  for (const [name, text] of clean) {
    const r = faultsOf(`## A\n\n${text}\n`);
    check(`not a retyped number: ${name}`, r.length === 0, JSON.stringify(r));
  }
}

/* ---- an aside: a well-formed line is a block of its own; a malformed one is an unknown marker ---- */
{
  const aside = (name) => `## A\n\n<!-- kayfabb:aside ${name} -->\n`;
  check('an aside line with a name of lowercase words and hyphens is clean (it is not a marker)', faultsOf(aside('gabe-beach')).length === 0, JSON.stringify(faultsOf(aside('gabe-beach'))));
  check('an aside inside a passage is clean too', faultsOf('## A\n\n<!-- kayfabb:if system-on -->\n\n<!-- kayfabb:aside pic-2 -->\n\n<!-- kayfabb:end -->\n').length === 0);
  for (const bad of ['Bad_Name', 'a b', 'Gabe-Beach', 'a--b']) {
    const r = faultsOf(aside(bad));
    check(`poison: a malformed aside line (name "${bad}") fires as a marker the engine does not know, naming its line`, r.length === 1 && /the marker "kayfabb:aside .*" is not one the engine knows/.test(r[0].why) && r[0].line === 3, JSON.stringify(r));
  }
  const bare = faultsOf('## A\n\n<!-- kayfabb:aside -->\n');
  check('poison: an aside line with no name fires as the unknown marker "aside"', bare.length === 1 && /the marker "kayfabb:aside" is not one the engine knows/.test(bare[0].why) && bare[0].line === 3, JSON.stringify(bare));
  check('poison: an aside that does not stand alone on its line fires', fires('## A\n\nSee <!-- kayfabb:aside pic --> here.\n', /does not stand alone/));
}

/* ---- a conditional passage: both branches are read, and a malformed one is named ---- */
{
  const on = (body) => `## A\n\n<!-- kayfabb:if system-on -->\n\n${body}\n\n<!-- kayfabb:end -->\n`;
  const off = (body) => `## A\n\n<!-- kayfabb:if system-off -->\n\n${body}\n\n<!-- kayfabb:end -->\n`;
  const only = (markdown, pattern, line) => {
    const r = faultsOf(markdown);
    return r.length === 1 && pattern.test(r[0].why) && (line === undefined || r[0].line === line);
  };
  check('poison 1: an unknown marker inside a system-on passage fires, naming its line', only(on('<!-- kayfabb:leaderboard -->'), /"kayfabb:leaderboard"/, 5), JSON.stringify(faultsOf(on('<!-- kayfabb:leaderboard -->'))));
  check('poison 2: a {{setting:nope}} inside a system-off passage fires', only(off('A {{setting:nope}} here.'), /\{\{setting:nope\}\}/, 5), JSON.stringify(faultsOf(off('A {{setting:nope}} here.'))));
  check('poison 3: a #nope link inside a passage fires', only(on('See [it](#nope).'), /#nope/, 5) && only(off('See [it](#nope).'), /#nope/, 5), JSON.stringify(faultsOf(on('See [it](#nope).'))));
  check('poison 3b: a #fragment link to a real section from inside a passage is clean', faultsOf(on('See [it](#a).')).length === 0);
  check('poison 4: "30 days" typed inside a passage fires', fires(on('A Turn waits 30 days.'), /typed into the prose/) && fires(off('A Turn waits 30 days.'), /typed into the prose/));
  check('poison 4b: a stray {{ and a marker sharing its line, inside a passage, fire', fires(on('A {{ here.'), /not a \{\{setting/) && fires(on('See <!-- kayfabb:classes --> here.'), /does not stand alone/));
  const unknown = faultsOf('## A\n\n<!-- kayfabb:if system-maybe -->\n\nText.\n\n<!-- kayfabb:end -->\n');
  check('poison 5: <!-- kayfabb:if system-maybe --> fires, naming the condition and the ones the engine knows', unknown.length === 1 && unknown.some((f) => /the condition "system-maybe" is not one the engine knows \(system-on, system-off\)/.test(f.why) && f.line === 3), JSON.stringify(unknown));
  const nested = faultsOf('## A\n\n<!-- kayfabb:if system-on -->\n\n<!-- kayfabb:if system-off -->\n\nText.\n\n<!-- kayfabb:end -->\n\n<!-- kayfabb:end -->\n');
  check('poison 6: an if inside an if fires once, "a conditional passage stands inside another"', nested.length === 1 && /a conditional passage stands inside another/.test(nested[0].why) && nested[0].line === 5, JSON.stringify(nested));
  const unclosed = faultsOf('## A\n\n<!-- kayfabb:if system-on -->\n\nText.\n');
  check('poison 7: an if with no end fires, "never closed with kayfabb:end"', unclosed.length === 1 && /a conditional passage is never closed with kayfabb:end/.test(unclosed[0].why) && unclosed[0].line === 3, JSON.stringify(unclosed));
  const stray = faultsOf('## A\n\nText.\n\n<!-- kayfabb:end -->\n');
  check('poison 8: an end with no if fires, "kayfabb:end closes nothing"', stray.length === 1 && /kayfabb:end closes nothing/.test(stray[0].why) && stray[0].line === 5, JSON.stringify(stray));
  const section = faultsOf(on('## A section'));
  check('poison 9: a second-level heading inside a passage fires, naming why', section.length === 1 && /a section cannot stand inside a conditional passage, since the guide's contents and its links must be the same whichever way the switch is/.test(section[0].why) && section[0].line === 5, JSON.stringify(section));
  const short = faultsOf('## Alpha\n\n<!-- kayfabb:if system-on -->\n\n## A\n\n<!-- kayfabb:end -->\n');
  check('poison 9a: a section inside a passage is named on its own heading line, not on an earlier line holding its title', short.length === 1 && short[0].line === 5, JSON.stringify(short));
  check('poison 9b: a third-level heading inside a passage is clean', faultsOf(on('### A part')).length === 0);
  const SAY = 'They are not switched on yet.';
  const outside = faultsOf(`## A\n\n${SAY}\n`);
  check('poison 10: "not switched on" in a paragraph outside any passage fires', outside.length === 1 && /says the staff are not switched on outside a system-off passage, so it would be untrue the day they are switched on/.test(outside[0].why) && outside[0].line === 3, JSON.stringify(outside));
  check('poison 10b: the same inside a system-on passage fires', fires(on(SAY), /not switched on outside a system-off passage/));
  check('poison 10c: it is case-blind, and read in a list, a heading, a table, a quote and the text of a link', fires('## A\n\nThey are NOT SWITCHED ON.\n', /not switched on/) && fires('## A\n\n- Not Switched On.\n', /not switched on/) && fires('## Not switched on\n', /not switched on/) && fires('## A\n\n| H |\n| --- |\n| not switched on |\n', /not switched on/) && fires('## A\n\n> They are not switched on.\n', /not switched on/) && fires('## A\n\nSee [not switched on](#a).\n', /not switched on/));
  check('clean: the same sentence inside a system-off passage', faultsOf(off(SAY)).length === 0);
  check('clean: a guide with one passage of each kind', faultsOf(`## A\n\nBefore.\n\n<!-- kayfabb:if system-on -->\n\nThe staff are here.\n\n<!-- kayfabb:end -->\n\n<!-- kayfabb:if system-off -->\n\n${SAY}\n\n<!-- kayfabb:end -->\n\nAfter.\n`).length === 0);
  check('clean: a guide with no passage', faultsOf(GOOD).length === 0);
  check('the old exact sentence is no longer a rule in its own right: "Built, and not switched on here yet:" in a system-off passage is clean, with the switch on or off', faultsOf(off('Built, and not switched on here yet:')).length === 0 && faultsOf(off('Built, and not switched on here yet:'), { settings: { ...SETTINGS, systemEnabled: false } }).length === 0);
  check('a guide that never says it is clean whatever the switch', faultsOf(GOOD, { settings: { ...SETTINGS, systemEnabled: false } }).length === 0);
}

/* ---- the real tree: poisoned, then as it is ---- */
{
  const { tree, names } = instanceNames();
  check('git lists an instance with a UI', names.length >= 1 && names.every((n) => tree.has(`instances/${n}/guide/strategy-guide.md`) && tree.has(`instances/${n}/guide/hints.ts`)), JSON.stringify(names));
  for (const name of names) {
    const real = await readInstance(name);
    check(`${name}: the real guide holds the engine's markers and a line of prose to read`, real.markdown.includes('kayfabb:classes') && real.markdown.includes('{{setting:'));
    check(`${name}: the real hints are the real classes`, JSON.stringify(Object.keys(real.hints).sort()) === JSON.stringify([...real.classKeys].sort()), JSON.stringify([Object.keys(real.hints), real.classKeys]));
    const without = { ...real.hints };
    delete without[real.classKeys[0]];
    check(`${name}: the real hints with a class dropped fire`, guideFaults({ ...real, hints: without }).length === 1);
    check(`${name}: the real guide with an unknown marker appended fires`, guideFaults({ ...real, markdown: `${real.markdown}\n\n<!-- kayfabb:leaderboard -->\n` }).length === 1);
    check(`${name}: the real guide with an unknown setting appended fires`, guideFaults({ ...real, markdown: `${real.markdown}\n\nA {{setting:walletCapp}}.\n` }).length === 1);
    check(`${name}: the real guide with a retyped number appended fires`, guideFaults({ ...real, markdown: `${real.markdown}\n\nA wallet holds 6.00 orbs.\n` }).length === 1);
    check(`${name}: the real guide with a link to no section appended fires`, guideFaults({ ...real, markdown: `${real.markdown}\n\n[x](#nope)\n` }).length === 1);
    /* The first `kayfabb:end` line deleted leaves its `if` unclosed. The guide may hold no passage yet, and then a copy with one appended is poisoned. */
    const END = '<!-- kayfabb:end -->';
    const lines = real.markdown.split('\n');
    const endAt = lines.findIndex((l) => l.trim() === END);
    if (endAt >= 0) {
      const cut = lines.filter((_, i) => i !== endAt).join('\n');
      check(`${name}: the real guide with its first ${END} line deleted fires`, guideFaults({ ...real, markdown: cut }).length >= 1);
    } else {
      console.log(`  NOTE  ${name}: the real guide holds no ${END} line yet, so the poison is a copy with a passage appended and its end deleted`);
      const withPassage = `${real.markdown}\n\n<!-- kayfabb:if system-on -->\n\nText.\n\n${END}\n`;
      check(`${name}: the copy with a passage appended is clean`, guideFaults({ ...real, markdown: withPassage }).length === 0);
      check(`${name}: the copy with the passage's ${END} line deleted fires`, guideFaults({ ...real, markdown: withPassage.replace(`${END}\n`, '') }).length >= 1);
    }
    check(`${name}: the real guide with "not switched on" appended outside a passage fires`, guideFaults({ ...real, markdown: `${real.markdown}\n\nThey are not switched on yet.\n` }).length === 1);
    // The staff-board plan (Task 9): a character is active at once, so the guide offers no debut; a Turn is announced by the player in a thread they pick, never posted by The System.
    check(`${name}: the real guide offers no debut`, !/\bdebut/i.test(real.markdown));
    check(`${name}: the real guide does not say "The System posts"`, !real.markdown.includes('The System posts'));
    const r = guideFaults(real);
    check(`${name}: the real guide with "Only you see it." appended fires`, guideFaults({ ...real, markdown: `${real.markdown}\n\nOnly you see it.\n` }).length === 1);
    check(`${name}: the real guide is clean`, r.length === 0, JSON.stringify(r));
  }
}

console.log(`\n  guide: ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('  test-guide: FAILED\n    ' + failures.join('\n    '));
  process.exit(1);
}
