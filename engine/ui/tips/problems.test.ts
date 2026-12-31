/** `instanceUiProblems`, driven red on a poisoned instance: a missing tip key, an extra one, a blank title or line, and no letter. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceUiProblems } from './problems.ts';
import { ACTION_TIPS, TIP_KEYS } from './keys.ts';
import type { CardUi } from '../cards/types.ts';
import type { FrontDoorUi, InstanceUi, OnboardingUi } from '../types.ts';
import { localKey } from '../../rules/emoji.ts';
import { MESSAGE_MOST } from '../../rules/cards.ts';
import { coatsOf, paintedCount, type SurfaceStroke } from '../../rules/surface.ts';

const tips = () => Object.fromEntries(TIP_KEYS.map((k) => [k, { title: `T ${k}`, line: `L ${k}`, ...((ACTION_TIPS as readonly string[]).includes(k) ? { action: `A ${k}` } : {}) }])) as unknown as Record<string, { title: string; line: string }>;
/** The rules the front door is held to: two reactions, three ranks and two classes. */
const rules = { reactions: [{ key: 'fire' }, { key: 'tea' }], ranks: [{ name: 'A' }, { name: 'B' }, { name: 'C' }], classes: [{ key: 'face' }, { key: 'heel' }], cards: [{ key: 'feelin-fab', lasts: { unit: 'day', count: 1 }, stack: 3 }] } as never;
const goodDoor = (): FrontDoorUi => ({
  title: 'T', label: 'Made up', note: 'N', prompt: { title: 'P', line: 'L' },
  cast: [{ key: 'a', name: 'Ann', rank: 0, posts: 1, revealed: { class: 'heel', at: '2026-10-03T12:00:00Z' } }, { key: 'b', name: 'Bo', rank: 2, posts: 9 }],
  posts: [
    { by: 'a', body: 'Hi', reactions: { fire: 1 } },
    { by: 'b', body: 'Yo', reactions: { tea: 2 }, plays: [{ card: 'whoops', by: 'a', config: { seed: 1 } }] },
  ],
});
const cards = [{ key: 'whoops', summary: 'A card.', status: 'Ink on this post' }] as unknown as readonly CardUi[];
/** Each class's look as the cards need it: how it earns in `description`, what hurts it in `hurtsBy`. */
const looks = (): Record<string, unknown> => ({
  face: { description: () => 'The crowd favorite. Earns from cheers.', hurtsBy: () => 'Hurt by boos.' },
  heel: { description: () => 'Earns heat.', hurtsBy: () => 'Hurt by the polite shrug.' },
});
const copy = { siteName: 'S', siteTagline: 't', roleWord: 'The Boss', staffWord: 'The staff', gameWord: 'the game', staffBoardTag: 'Staff post here; you react and spin', stickyPrefix: 'Sticky:', adminStaffPins: 'Pinned staff threads', adminUnpin: 'Unpin', adminUnpinRefused: 'That thread has no live pin.', shopName: 'Shop', marketName: 'Market', tradingPostName: 'Trading Post', reducedMotionCard: 'x' };
const goodConduct = (): InstanceUi['conduct'] => ({ version: 1, sections: [{ key: 'person', title: 'T.', text: 'Words.' }, { key: 'hate', title: 'U.', text: 'More words.' }] });
const goodLicensing = (): InstanceUi['licensing'] => ({ source: 'https://example.com/source', terms: 'Terms.', credits: [] });
const ui = (onboarding: unknown, frontDoor: unknown = goodDoor(), marquees?: unknown, badges?: unknown) => ({
  onboarding: onboarding as OnboardingUi, conduct: goodConduct(), licensing: goodLicensing(), frontDoor: frontDoor as FrontDoorUi, cards, classLooks: looks() as unknown as InstanceUi['classLooks'],
  copy: { ...copy, ...(marquees === undefined ? {} : { marquees: marquees as readonly string[] }), ...(badges === undefined ? {} : { badges: badges as InstanceUi['copy']['badges'] }) },
});
const good = { tips: tips(), letter: 'Hi.' };
const door = (change: (d: { -readonly [K in keyof FrontDoorUi]: FrontDoorUi[K] }) => void) => {
  const d = goodDoor() as { -readonly [K in keyof FrontDoorUi]: FrontDoorUi[K] };
  change(d);
  return instanceUiProblems(ui({ tips: tips(), letter: 'Hi.' }, d), rules);
};

describe('instanceUiProblems', () => {
  test('reports what is wrong with the application form against the instance\'s classes, and passes a sound one or none', () => {
    const form = (classes: readonly string[]): InstanceUi['application'] => ({
      title: 'T', subtitle: 'S',
      sections: [{ title: 'Q', questions: [{ kind: 'email', key: 'email', label: 'E' }, { kind: 'name', key: 'name', label: 'N' }, { kind: 'choice', key: 'c', label: 'C', options: classes.map((c) => ({ label: c, weights: { [c]: 1 } })) }] }],
      placement: { section: 'Q', lines: ['Done.'] },
    });
    assert.deepEqual(instanceUiProblems(ui(good), rules), []);
    assert.deepEqual(instanceUiProblems({ ...ui(good), application: form(['face', 'heel']) }, rules), []);
    assert.deepEqual(instanceUiProblems({ ...ui(good), application: form(['face']) }, rules), ['no set of answers places the class "heel"']);
  });
  test('refuses a card\'s cue with no words, over six words, or a gesture the engine does not draw, each naming the card', () => {
    const withCue = (cue: unknown) => instanceUiProblems({ ...ui(good), cards: [{ key: 'whoops', summary: 'A card.', status: 'Ink on this post', cue }] as unknown as readonly CardUi[] }, rules);
    assert.deepEqual(withCue(undefined), []);
    assert.deepEqual(withCue({ words: 'Scrub the goop!', gesture: 'scrub' }), []);
    for (const words of ['', '   ', undefined]) assert.deepEqual(withCue({ words, gesture: 'scrub' }), ['the card "whoops" has a cue with no words']);
    assert.deepEqual(withCue({ words: 'one two three four five six', gesture: 'tap' }), []);
    assert.deepEqual(withCue({ words: 'one two three four five six seven', gesture: 'tap' }), ['the card "whoops"\'s cue is 7 words, over the 6 a cue holds']);
    assert.deepEqual(withCue({ words: ' one  two   three ', gesture: 'tap' }), []);
    assert.deepEqual(withCue({ words: 'Wiggle!', gesture: 'wiggle' }), ['the card "whoops"\'s cue names the gesture "wiggle", which the engine does not draw']);
    assert.deepEqual(withCue({ words: 'Wiggle!' }), ['the card "whoops"\'s cue names the gesture "undefined", which the engine does not draw']);
  });
  test('the first-card tip is not one the engine has: an onboarding with it is refused', () => {
    assert.deepEqual(instanceUiProblems(ui({ ...good, tips: { ...tips(), 'first-card': { title: 'T', line: 'L' } } }), rules), ['the onboarding has a tip "first-card", which is not one of the engine\'s tips']);
  });
  test('reports a licensing source that is blank or not https, and blank terms (AGPL section 13 needs a real source)', () => {
    const withLicensing = (licensing: unknown) => instanceUiProblems({ ...ui(good), licensing: licensing as InstanceUi['licensing'] }, rules);
    assert.deepEqual(withLicensing(goodLicensing()), []);
    for (const source of ['', '  ', 'http://example.com/source', 'example.com/source', 'javascript:alert(1)']) assert.deepEqual(withLicensing({ ...goodLicensing(), source }), ['the licensing source is not an https URL']);
    for (const terms of ['', ' \n ']) assert.deepEqual(withLicensing({ ...goodLicensing(), terms }), ['the licensing has no terms']);
    assert.deepEqual(withLicensing(undefined), ['the instance UI has no licensing']);
  });
  test('reports a conduct section with empty text (the poison the check exists for)', () => {
    const withConduct = (conduct: unknown) => instanceUiProblems({ ...ui(good), conduct: conduct as InstanceUi['conduct'] }, rules);
    for (const text of ['', ' \n ']) assert.deepEqual(withConduct({ version: 1, sections: [{ key: 'a', title: 'A.', text }] }), ['the conduct section "a" has no text']);
  });
  test('reports a conduct mail override with an unknown template, field or slot', () => {
    const withMail = (mail: unknown) => instanceUiProblems({ ...ui(good), conduct: { ...goodConduct(), mail: mail as never } }, rules);
    assert.deepEqual(withMail({ nudge: { subject: 'Hi about {thread}' } }), []);
    assert.deepEqual(withMail({ nope: { subject: 'x' } }), ['the conduct mail has a template "nope", which is not one of the engine\'s (reportRead, nudge, hidden, hiddenUntilEdited, hiddenMoved, suspended, banned, lifted, linkFlags)']);
    assert.deepEqual(withMail({ nudge: { subject: 'Until {until}' } }), ['the conduct mail "nudge" uses the slot {until}, which that template does not have']);
    assert.deepEqual(withMail({ reportRead: { heading: 'Outcome {outcome}' } }), ['the conduct mail "reportRead" uses the slot {outcome}, which that template does not have']);
    assert.deepEqual(withMail({ nudge: { colour: 'x' } }), ['the conduct mail "nudge" has a field "colour", which is not subject, preheader, heading, paragraphs or note']);
  });
  test('holds a conduct key to the shape of an id, reports a missing key and an entry that is not a section', () => {
    const withConduct = (conduct: unknown) => instanceUiProblems({ ...ui(good), conduct: conduct as InstanceUi['conduct'] }, rules);
    const one = (key: unknown) => withConduct({ version: 1, sections: [{ key, title: 'A.', text: 'x' }] });
    assert.deepEqual(one('two words'), ['the conduct section key "two words" is not an id: a letter, then letters, digits, hyphens or underscores']);
    assert.deepEqual(one('1st'), ['the conduct section key "1st" is not an id: a letter, then letters, digits, hyphens or underscores']);
    assert.deepEqual(one('onBoard'), []);
    assert.deepEqual(one(''), ['a conduct section has no key']);
    assert.deepEqual(one(undefined), ['a conduct section has no key']);
    assert.deepEqual(withConduct({ version: 1, sections: [null] }), ['a conduct section is not a section']);
    assert.deepEqual(withConduct({ version: 1, sections: ['x'] }), ['a conduct section is not a section']);
  });
  test('reports a bad conduct and a missing onboarding together', () => {
    const { onboarding: _o, ...rest } = ui(good);
    const bad = { ...rest, conduct: { version: 0, sections: [{ key: 'a', title: 'A.', text: 'x' }] } } as never;
    assert.deepEqual(instanceUiProblems(bad, rules), ['the conduct version is not a positive whole number', 'the instance UI has no onboarding']);
  });
  test('holds the code of conduct to a positive whole version, unique keys, and a title and words in every section', () => {
    const withConduct = (conduct: unknown) => instanceUiProblems({ ...ui(good), conduct: conduct as InstanceUi['conduct'] }, rules);
    const sec = (key: string, title: string, text: string) => ({ key, title, text });
    assert.deepEqual(withConduct(goodConduct()), []);
    for (const version of [0, -1, 1.5, '1', undefined]) assert.deepEqual(withConduct({ ...goodConduct(), version }), ['the conduct version is not a positive whole number']);
    assert.deepEqual(withConduct({ version: 1, sections: [sec('a', 'A.', 'x'), sec('a', 'B.', 'y')] }), ['the conduct has two sections with the key "a"']);
    assert.deepEqual(withConduct({ version: 1, sections: [sec('a', '  ', 'x')] }), ['the conduct section "a" has no title']);
    assert.deepEqual(withConduct({ version: 1, sections: [] }), ['the conduct has no sections']);
    assert.deepEqual(withConduct(undefined), ['the instance UI has no conduct']);
  });
  test('holds a theme\'s modes to the keys of its preview', () => {
    const withThemes = (themes: unknown) => instanceUiProblems({ ...ui(good), themes: themes as InstanceUi['themes'] }, rules);
    const t = (modes: string, preview: unknown) => [{ key: 'night', name: 'Night', href: '/n.css', modes, preview }];
    assert.deepEqual(withThemes(t('dark', { dark: {} })), []);
    assert.deepEqual(withThemes(t('both', { light: {}, dark: {} })), []);
    assert.deepEqual(withThemes(t('both', { dark: {} })), ['the theme "night" says it holds light and dark, and its file holds dark']);
    assert.deepEqual(withThemes(t('dark', { light: {}, dark: {} })), ['the theme "night" says it holds dark, and its file holds light and dark']);
  });
  test('refuses a shine tip with no action label, or a blank one', () => {
    for (const action of [undefined, '  ']) {
      const t = tips();
      t['shine'] = { title: 'T', line: 'L', ...(action === undefined ? {} : { action }) } as never;
      assert.deepEqual(instanceUiProblems(ui({ tips: t, letter: 'Hi.' }), rules), ['the tip "shine" has an action button and no action label']);
    }
  });
  test("refuses a class with no hurtsBy, naming it: its card could not set the hurt apart", () => {
    const withLooks = (l: Record<string, unknown>) => ({ ...ui(good), classLooks: l as unknown as InstanceUi['classLooks'] });
    const { heel: _heel, ...face } = looks();
    assert.deepEqual(instanceUiProblems(withLooks({ ...face, heel: { description: () => 'Earns heat.' } }), rules), ['the class "heel" has no hurtsBy, so its card cannot set what hurts it apart']);
    assert.deepEqual(instanceUiProblems(withLooks(face), rules), ['the class "heel" has no look, so its card has no earns and no hurtsBy']);
    assert.deepEqual(instanceUiProblems(withLooks({ ...face, heel: { description: () => 'Earns heat.', hurtsBy: () => '  ' } }), rules), ['the class "heel" has a hurtsBy with no words in it']);
  });
  test("refuses a class whose description still says \"Hurt by\": the split was not made, and the hurt would be said twice", () => {
    const withLooks = (l: Record<string, unknown>) => ({ ...ui(good), classLooks: l as unknown as InstanceUi['classLooks'] });
    const problems = instanceUiProblems(withLooks({ ...looks(), face: { description: () => 'The crowd favorite. Earns from cheers. Hurt by boos.', hurtsBy: () => 'Hurt by boos.' } }), rules);
    assert.deepEqual(problems, ['the class "face" has a description that still says "Hurt by"; what hurts it belongs in hurtsBy']);
  });
  test("refuses a class whose splits is not a pair of side-by-side quadrants of the instance, none also earned, hurt or called", () => {
    const withSplits = (marks: unknown) => instanceUiProblems({ ...ui(good), classLooks: { ...looks(), heel: { description: () => 'Earns heat.', hurtsBy: () => 'Hurt by the polite shrug.', marks } } as unknown as InstanceUi['classLooks'] }, rules);
    assert.deepEqual(withSplits({ label: 'x', splits: ['excitedNegative', 'excitedPositive'] }), []);
    assert.deepEqual(withSplits({ label: 'x', splits: ['boredNegative', 'calmPositive'] }), []);
    assert.deepEqual(withSplits({ label: 'x', splits: ['excitedNegative', 'calmPositive'] }), ['the class "heel" splits excitedNegative and calmPositive, which do not sit side by side in one row of the map']);
    assert.deepEqual(withSplits({ label: 'x', splits: ['boredNegative', 'boredNegative'] }), ['the class "heel" splits boredNegative with itself, and a split needs two quadrants']);
    assert.deepEqual(withSplits({ label: 'x', splits: ['excitedNegative', 'excitedPositive'], hurts: ['excitedPositive'] }), ['the class "heel" splits excitedPositive and also hurts it']);
    assert.deepEqual(withSplits({ label: 'x', splits: ['excitedNegative', 'excitedPositive'], earns: ['excitedNegative'] }), ['the class "heel" splits excitedNegative and also earns it']);
    assert.deepEqual(withSplits({ label: 'x', splits: ['excitedNegative', 'excitedPositive'], calls: ['excitedNegative'] }), ['the class "heel" splits excitedNegative and also calls it']);
    assert.deepEqual(withSplits({ label: 'x', splits: ['excitedNegative', 'boredNegative'] }), ['the class "heel" splits excitedNegative and boredNegative, which do not sit side by side in one row of the map']);
    assert.deepEqual(withSplits({ label: 'x', splits: 'excitedNegative' }), ['the class "heel" has a splits that is not a pair of quadrants']);
    assert.deepEqual(withSplits({ label: 'x', splits: ['excitedNegative'] }), ['the class "heel" has a splits that is not a pair of quadrants']);
    assert.deepEqual(withSplits({ label: 'x', splits: ['excitedNegative', 'excitedPositive', 'boredNegative'] }), ['the class "heel" has a splits that is not a pair of quadrants']);
    assert.deepEqual(withSplits({ label: 'x', splits: ['excitedNegative', 'sleepy'] }), ['the class "heel" splits "sleepy", which is not a quadrant']);
  });
  test("refuses a card's status that is a sentence or runs past six words, naming the card (the Lens's roles)", () => {
    const withCards = (list: unknown[]) => ({ ...ui(good), cards: [{ key: 'whoops', summary: 'A card.', status: 'Ink on this post' }, ...list] as unknown as readonly CardUi[] });
    const eight = 'Turning away every card up to the rarity';
    assert.deepEqual(instanceUiProblems(withCards([{ key: 'whoops2', summary: 'A card.', status: eight }]), rules), [`the card "whoops2": the status "${eight}" is 8 words, over the 6 a status may run`]);
    const sentence = 'It never holds you: you wrote this post';
    assert.match(instanceUiProblems(withCards([{ key: 'stick-around', summary: 'A card.', status: sentence }]), rules).join('\n'), /the card "stick-around": the status ".*" is a sentence/u);
    assert.deepEqual(instanceUiProblems(withCards([{ key: 'whoops', summary: 'A card.', status: 'Holding you on this post' }, { key: 'hall-pass', summary: 'A card.', status: 'Set, face down to everyone else' }]), rules), []);
  });
  test("refuses a card with no status, naming it: its Lens heading would be its summary, a sentence", () => {
    const withCards = (list: unknown[]) => ({ ...ui(good), cards: [{ key: 'whoops', summary: 'A card.', status: 'Ink on this post' }, ...list] as unknown as readonly CardUi[] });
    assert.deepEqual(instanceUiProblems(withCards([{ key: 'feelin-fab', summary: 'Gives a post a rainbow. Up to three.' }]), rules), ['the card "feelin-fab" has no status, so its Lens heading would be a sentence']);
  });
  test('refuses a card that folds the row and has no Effect, or is a takeover (CardUi.foldsRow)', () => {
    const Effect = () => null;
    const withCards = (list: unknown[]) => ({ ...ui(good), cards: [{ key: 'whoops', summary: 'A card.', status: 'Ink on this post' }, ...list] as unknown as readonly CardUi[] });
    const folds = { key: 'below', summary: 'A card.', status: 'Folded', foldsRow: true as const };
    assert.deepEqual(instanceUiProblems(withCards([{ ...folds, Effect }]), rules), [], 'a well-formed folding card');
    assert.deepEqual(instanceUiProblems(withCards([folds]), rules), ['the card "below" folds the row and has no Effect to draw the fold where a post has no row']);
    assert.deepEqual(instanceUiProblems(withCards([{ ...folds, Effect, takeover: true }]), rules), ['the card "below" folds the row and is a takeover, which lifts the post out of the row the fold hides']);
  });
  test('refuses a card that redraws the words and also takes over, covers, fills or folds the row, writes, or has no Effect (CardUi.redraws)', () => {
    const Effect = () => null;
    const Cover = () => null;
    const withCards = (list: unknown[], more: unknown[] = []) => instanceUiProblems({ ...ui(good), cards: [{ key: 'whoops', summary: 'A card.', status: 'Ink on this post' }, ...list] as unknown as readonly CardUi[] }, { ...(rules as object), cards: [...(rules as { cards: unknown[] }).cards, ...more] } as never);
    const redraws = { key: 'typist', summary: 'A card.', status: 'Typed out', redraws: true as const };
    const only = (list: unknown[], more: unknown[] = []) => withCards(list, more).filter((p) => p.includes('redraws the words'));
    assert.deepEqual(withCards([{ ...redraws, Effect }]), [], 'a well-formed redrawing card');
    assert.deepEqual(only([redraws]), ['the card "typist" redraws the words and has no Effect to redraw them']);
    assert.deepEqual(only([{ ...redraws, Effect, takeover: true }]), ['the card "typist" redraws the words and is a takeover, which holds the whole screen and leaves no words to redraw']);
    assert.deepEqual(only([{ ...redraws, Effect, Cover, coversRow: true }]), ['the card "typist" redraws the words and covers the row, which hides the words it redraws']);
    assert.deepEqual(only([{ ...redraws, Effect, fillsRow: true }]), ['the card "typist" redraws the words and fills the row, which draws it in a layer apart from the words']);
    assert.deepEqual(only([{ ...redraws, Effect, foldsRow: true }]), ['the card "typist" redraws the words and folds the row, which hides the words it redraws']);
    assert.deepEqual(only([{ ...redraws, Effect }], [{ key: 'typist', writes: {} }]), ['the card "typist" redraws the words and its rules write a tail, which a redrawn post has no place for']);
  });
  test('refuses a card that covers the row and has no Cover or no Effect, is a takeover, or also folds (CardUi.coversRow)', () => {
    const Effect = () => null;
    const Cover = () => null;
    const withCards = (list: unknown[]) => ({ ...ui(good), rowOrder: ['above'], cards: [{ key: 'whoops', summary: 'A card.', status: 'Ink on this post' }, ...list] as unknown as readonly CardUi[] });
    const covers = { key: 'above', summary: 'A card.', status: 'Covered', coversRow: true as const };
    assert.deepEqual(instanceUiProblems(withCards([{ ...covers, Effect, Cover }]), rules), [], 'a well-formed covering card');
    assert.deepEqual(instanceUiProblems(withCards([{ ...covers, Effect }]), rules), ['the card "above" covers the row and has no Cover to draw over it']);
    assert.deepEqual(instanceUiProblems(withCards([{ ...covers, Cover }]), rules), ['the card "above" covers the row and has no Effect to cover the content area where a post has no row']);
    assert.deepEqual(instanceUiProblems(withCards([{ ...covers, Effect, Cover, takeover: true }]), rules), ['the card "above" covers the row and is a takeover, which lifts the post out of the row the cover hides']);
    assert.deepEqual(instanceUiProblems(withCards([{ ...covers, Effect, Cover, foldsRow: true }]), rules), ['the card "above" covers the row and also folds it; a card does one or the other']);
  });
  test('holds the row layers\' order to the cards that cover or fill the row (InstanceUi.rowOrder)', () => {
    const Effect = () => null;
    const Cover = () => null;
    const cover = { key: 'curtain', summary: 'A card.', status: 'Covered', coversRow: true as const, Effect, Cover };
    const fill = { key: 'ads', summary: 'A card.', status: 'Filled', fillsRow: true as const, Effect };
    const run = (list: unknown[], rowOrder?: readonly string[]) => instanceUiProblems({ ...ui(good), ...(rowOrder === undefined ? {} : { rowOrder }), cards: [{ key: 'whoops', summary: 'A card.', status: 'Ink on this post' }, ...list] as unknown as readonly CardUi[] }, rules);
    assert.deepEqual(run([cover, fill], ['curtain', 'ads']), [], 'a clean order');
    assert.deepEqual(run([{ key: 'plain', summary: 'A card.', status: 'Plain', Effect }]), [], 'no layers and no order');
    assert.deepEqual(run([cover, fill], ['ads']), ['the card "curtain" covers or fills the row and is missing from rowOrder']);
    assert.deepEqual(run([cover, fill], ['curtain']), ['the card "ads" covers or fills the row and is missing from rowOrder']);
    assert.deepEqual(run([cover], ['curtain', 'ghost']), ['rowOrder lists "ghost", which is no card']);
    assert.deepEqual(run([cover, { key: 'plain', summary: 'A card.', status: 'Plain', Effect }], ['curtain', 'plain']), ['rowOrder lists "plain", which neither covers nor fills the row']);
    assert.deepEqual(run([fill, { key: 'lent', summary: 'A card.', status: 'Lent', drawnBy: 'ads' }], ['ads']), ['the card "lent" is drawnBy "ads", which fills the row; its effect is drawn in a layer of its own, and a lent play would not reach it']);
    assert.deepEqual(run([cover], ['curtain', 'curtain']), ['rowOrder lists "curtain" twice']);
    assert.deepEqual(run([{ ...cover, fillsRow: true }], ['curtain']), ['the card "curtain" both covers and fills the row; a card does one or the other']);
    assert.deepEqual(run([{ ...cover, leavesRow: true }, { ...fill, leavesRow: true }], ['curtain', 'ads']), [], 'leavesRow on a card that covers or fills');
    assert.deepEqual(run([cover, { key: 'plain', summary: 'A card.', status: 'Plain', Effect, leavesRow: true }], ['curtain']), ['the card "plain" leaves the row and neither covers nor fills it; leavesRow means nothing there']);
  });
  test('refuses a card drawn by another that names no card with an Effect, has an Effect itself, or names a card that is itself drawn by another (CardUi.drawnBy)', () => {
    const Effect = () => null;
    const withCards = (list: unknown[]) => ({ ...ui(good), cards: [{ key: 'whoops', summary: 'A card.', status: 'Ink on this post' }, ...list] as unknown as readonly CardUi[] });
    const lent = { key: 'glam', summary: 'A card.', status: 'Lifting every post' };
    assert.deepEqual(instanceUiProblems(withCards([{ key: 'fab', summary: 'A card.', status: 'Rainbowed', Effect }, { ...lent, drawnBy: 'fab' }]), rules), [], 'a well-formed pair');
    assert.deepEqual(instanceUiProblems(withCards([{ ...lent, drawnBy: 'ghost' }]), rules), ['the card "glam" is drawnBy "ghost", which has no CardUi']);
    assert.deepEqual(instanceUiProblems(withCards([{ ...lent, drawnBy: 'whoops' }]), rules), ['the card "glam" is drawnBy "whoops", which has no Effect to draw it']);
    assert.deepEqual(instanceUiProblems(withCards([{ key: 'fab', summary: 'A card.', status: 'Rainbowed', Effect }, { ...lent, drawnBy: 'fab', Effect }]), rules), ['the card "glam" has both drawnBy and an Effect; a card is drawn by another or draws itself, never both']);
    assert.deepEqual(instanceUiProblems(withCards([{ key: 'fab', summary: 'A card.', status: 'Rainbowed', Effect }, { key: 'mid', summary: 'A card.', status: 'Handing on', drawnBy: 'fab' }, { ...lent, drawnBy: 'mid' }]), rules), ['the card "glam" is drawnBy "mid", which is itself drawn by "fab"; a chain is refused']);
  });
  test('holds a card\'s Effect and its drawsEffect declaration to each other, for a card that reaches a post (drawsEffectProblems)', () => {
    const Effect = () => null;
    const run = (list: unknown[], ruled: unknown[]) => instanceUiProblems({ ...ui(good), cards: [{ key: 'whoops', summary: 'A card.', status: 'Ink on this post' }, ...list] as unknown as readonly CardUi[] }, { ...(rules as object), cards: ruled } as never);
    const stat = { summary: 'A card.', status: 'Marked' };
    assert.deepEqual(run([{ key: 'ink', ...stat, Effect }], [{ key: 'ink', lasts: { unit: 'day', count: 1 }, stack: 1, drawsEffect: {} }]), [], 'an Effect and a declaration');
    assert.deepEqual(run([{ key: 'ink', ...stat, Effect }], [{ key: 'ink', lasts: { unit: 'day', count: 1 }, stack: 1 }]), ['the card "ink" draws an effect and its rules do not declare drawsEffect, so the post limit would not count it']);
    assert.deepEqual(run([{ key: 'ink', ...stat }], [{ key: 'ink', lasts: { unit: 'day', count: 1 }, stack: 1, drawsEffect: {} }]), ['the card "ink" declares drawsEffect and draws no effect, so the post limit would count a play that draws nothing']);
    assert.deepEqual(run([{ key: 'mark', ...stat }], [{ key: 'mark', lasts: { unit: 'day', count: 1 }, stack: 1 }]), [], 'a post card with neither');
    assert.deepEqual(run([{ key: 'fab', ...stat, Effect }, { key: 'glam', ...stat, drawnBy: 'fab' }], [{ key: 'fab', lasts: { unit: 'day', count: 1 }, drawsEffect: {} }, { key: 'glam', lasts: { unit: 'day', count: 1 }, drawsEffect: {} }]), [], 'a drawnBy card draws');
    assert.deepEqual(run([{ key: 'fab', ...stat, Effect }, { key: 'glam', lasts: { unit: 'day', count: 1 }, ...stat, drawnBy: 'fab' }], [{ key: 'fab', lasts: { unit: 'day', count: 1 }, drawsEffect: {} }, { key: 'glam' }]), ['the card "glam" draws an effect and its rules do not declare drawsEffect, so the post limit would not count it']);
    assert.deepEqual(run([{ key: 'mark', ...stat, Effect }], [{ key: 'mark', lasts: { unit: 'day', count: 1 }, reaches: ['character'] }]), [], 'a card that reaches no post is not held to it');
  });
  test('refuses a card that names a sound the instance\'s sounds do not have, naming both (CardUi.sounds)', () => {
    const withSounds = (sounds: readonly string[]) => ({
      ...ui(good), cards: [{ key: 'whoops', summary: 'A card.', status: 'Ink on this post' }, { key: 'feelin-fab', summary: 'A card.', status: 'Rainbowed', sounds }] as unknown as readonly CardUi[],
      sounds: { slots: [{ key: 'x.one', src: '/x1.mp3', bus: 'game' as const, caption: 'One', captionKind: 'incidental' as const }, { key: 'x.two', src: '/x2.mp3', bus: 'game' as const, caption: 'Two', captionKind: 'incidental' as const }] },
    });
    assert.deepEqual(instanceUiProblems(withSounds(['x.one', 'x.two']), rules), [], 'every sound it names is one the instance has');
    assert.deepEqual(instanceUiProblems(withSounds(['x.one', 'x.nope']), rules), ['the card "feelin-fab" names the sound "x.nope", which the instance\'s sounds do not have']);
    assert.deepEqual(instanceUiProblems({ ...withSounds(['x.one']), sounds: undefined }, rules), ['the card "feelin-fab" names the sound "x.one", which the instance\'s sounds do not have'], 'an instance with no sounds has none');
  });
  test('refuses a function status that answers with a sentence, naming the card', () => {
    const withCards = (list: unknown[]) => ({ ...ui(good), cards: [{ key: 'whoops', summary: 'A card.', status: 'Ink on this post' }, ...list] as unknown as readonly CardUi[] });
    const problems = instanceUiProblems(withCards([{ key: 'feelin-fab', summary: 'A card.', status: (p: readonly unknown[]) => `Stacked ${p.length}. Grander now.` }]), rules);
    assert.equal(problems.length, 3, 'one for each count it is tried at');
    assert.match(problems[0]!, /^the card "feelin-fab": the status "Stacked 1\. Grander now\." is a sentence/u);
  });
  test("tries a function status at each count up to the card's own stack, not a fixed three", () => {
    const status = (p: readonly unknown[]) => (p.length === 4 ? 'All four. Wow' : `${p.length} of 4 stacked`);
    const withStack = (stack: number) => instanceUiProblems({ ...ui(good), cards: [{ key: 'whoops', summary: 'A card.', status: 'Ink on this post' }, { key: 'feelin-fab', summary: 'A card.', status }] as never }, { ...(rules as object), cards: [{ key: 'feelin-fab', lasts: { unit: 'day', count: 1 }, stack }] } as never);
    assert.deepEqual(withStack(3), []);
    assert.match(withStack(4).join('\n'), /the card "feelin-fab": the status "All four\. Wow" is a sentence/u);
  });
  test('holds a status that is a function of the card\'s plays to the same words at each count up to the card\'s stack', () => {
    const withCards = (list: unknown[]) => ({ ...ui(good), cards: [{ key: 'whoops', summary: 'A card.', status: 'Ink on this post' }, ...list] as unknown as readonly CardUi[] });
    const fab = (status: (plays: readonly unknown[]) => string) => withCards([{ key: 'feelin-fab', summary: 'A card.', status }]);
    assert.deepEqual(instanceUiProblems(fab((p) => `${p.length} of 3 stacked`), rules), []);
    assert.match(instanceUiProblems(fab((p) => (p.length === 3 ? 'All three are stacked. Wow' : `${p.length} of 3 stacked`)), rules).join('\n'), /the card "feelin-fab": the status "All three are stacked. Wow" is a sentence/u);
  });
  test('passes an instance that fills every tip exactly', () => {
    assert.deepEqual(instanceUiProblems(ui({ tips: tips(), letter: 'Hi.' }), rules), []);
  });
  test('refuses a tip key that is missing, naming it', () => {
    const t = tips();
    delete t['grid'];
    assert.deepEqual(instanceUiProblems(ui({ tips: t, letter: 'Hi.' }), rules), ['the onboarding has no tip "grid"']);
  });
  test('refuses a tip key the engine does not have, naming it', () => {
    const problems = instanceUiProblems(ui({ tips: { ...tips(), 'made-up': { title: 'x', line: 'y' } }, letter: 'Hi.' }), rules);
    assert.deepEqual(problems, ['the onboarding has a tip "made-up", which is not one of the engine\'s tips']);
  });
  test('refuses a tip with a blank title or line', () => {
    const problems = instanceUiProblems(ui({ tips: { ...tips(), ghost: { title: ' ', line: '' } }, letter: 'Hi.' }), rules);
    assert.deepEqual(problems, ['the tip "ghost" has no title', 'the tip "ghost" has no line']);
  });
  test('refuses an instance with no letter, and one with no onboarding at all', () => {
    assert.deepEqual(instanceUiProblems(ui({ tips: tips(), letter: '' }), rules), ['the onboarding has no letter']);
    assert.deepEqual(instanceUiProblems(ui(undefined), rules), ['the instance UI has no onboarding']);
  });

  test('reports an icon in the front door\'s note that the instance\'s prose icons do not have, and passes one they do', () => {
    const noted = (proseIcons: InstanceUi['proseIcons']) => instanceUiProblems({ ...ui(good, { ...goodDoor(), note: '- {{icon:mask}} One.\n- {{icon:ghost}} Two.' }), ...(proseIcons === undefined ? {} : { proseIcons }) }, rules);
    assert.deepEqual(noted({ mask: 'M', ghost: 'G' }), []);
    assert.deepEqual(noted({ mask: 'M' }), ['the front door\'s note names the icon "ghost", which the instance\'s proseIcons do not have']);
    assert.deepEqual(noted(undefined), [
      'the front door\'s note names the icon "mask", which the instance\'s proseIcons do not have',
      'the front door\'s note names the icon "ghost", which the instance\'s proseIcons do not have',
    ]);
  });
  test('reports an icon in the Strategy Guide that the instance\'s prose icons do not have', () => {
    const guided = { ...ui(good), guide: { markdown: '## A\n\n- {{icon:mask}} One.\n- {{icon:ghost}} Two.', hints: {} }, proseIcons: { mask: 'M' } };
    assert.deepEqual(instanceUiProblems(guided, rules), ['the Strategy Guide names the icon "ghost", which the instance\'s proseIcons do not have']);
  });
  describe('an aside in the welcome letter', () => {
    const held = { pic: { draw: 'D', alt: 'A picture.', width: { desktop: 100, phone: 50 } } };
    const lettered = (letter: string) => instanceUiProblems({ ...ui(good), onboarding: { ...ui(good).onboarding, letter }, guide: { markdown: '## A', hints: {}, asides: held } as unknown as InstanceUi['guide'] }, rules);
    const bad = (name: string) => `the welcome letter names the aside "${name}", which the instance's guide.asides do not have`;
    test('may name one the instance holds, and a letter with none has no problem', () => {
      assert.deepEqual(lettered('Hello.\n\n<!-- kayfabb:aside pic -->'), []);
      assert.deepEqual(lettered('Hello.\n\n<!-- kayfabb:letter -->'), []);
    });
    test('one the instance lacks, a prototype\'s key too, is a problem once for each name, inside a passage too', () => {
      assert.deepEqual(lettered('<!-- kayfabb:aside x -->\n\n<!-- kayfabb:aside x -->\n\n<!-- kayfabb:aside constructor -->'), [bad('x'), bad('constructor')]);
      assert.deepEqual(lettered('<!-- kayfabb:if system-on -->\n<!-- kayfabb:aside x -->\n<!-- kayfabb:end -->'), [bad('x')]);
    });
  });
  describe('guide asides', () => {
    const A = (over: object = {}) => ({ draw: 'D', alt: 'A picture.', width: { desktop: 100, phone: 50 }, ...over });
    const guided = (markdown: string, asides?: unknown) => instanceUiProblems({ ...ui(good), guide: { markdown, hints: {}, ...(asides === undefined ? {} : { asides }) } as unknown as InstanceUi['guide'] }, rules);
    const MD = '## A\n\n<!-- kayfabb:aside pic -->';
    test('a guide that names an aside the instance holds, with alt and widths, has no problem; one with no aside line and no asides has none', () => {
      assert.deepEqual(guided(MD, { pic: A() }), []);
      assert.deepEqual(guided('## A\n\nWords.'), []);
    });
    test('a named aside that asides lacks, or that only the record\'s prototype has, is a problem, once for each name', () => {
      const missing = 'the Strategy Guide names the aside "pic", which the instance\'s guide.asides do not have';
      assert.deepEqual(guided(MD), [missing]);
      assert.deepEqual(guided(MD, { other: A() }), [missing]);
      assert.deepEqual(guided('<!-- kayfabb:aside constructor -->\n\n<!-- kayfabb:aside constructor -->'), ['the Strategy Guide names the aside "constructor", which the instance\'s guide.asides do not have']);
    });
    test('asides that is not an object holds no asides: a named aside is missing, and nothing throws', () => {
      const missing = 'the Strategy Guide names the aside "pic", which the instance\'s guide.asides do not have';
      for (const asides of ['pic', ['pic'], null]) assert.deepEqual(guided(MD, asides), [missing]);
    });
    test('an alt that is empty or white space is a problem, for an aside the guide names or not', () => {
      for (const alt of ['', '  \n ']) {
        assert.deepEqual(guided(MD, { pic: A({ alt }) }), ['the guide aside "pic" has no alt text']);
        assert.deepEqual(guided('## A', { spare: A({ alt }) }), ['the guide aside "spare" has no alt text']);
      }
    });
    test('a width that is not a finite number above zero is one problem for the aside, however many of its widths are bad', () => {
      const bad = 'the guide aside "pic" has a width that is not a positive number of pixels';
      for (const width of [{ desktop: 0, phone: 50 }, { desktop: 100, phone: -1 }, { desktop: NaN, phone: 50 }, { desktop: 100, phone: Infinity }, { desktop: '9', phone: 50 }, { desktop: 100 }]) assert.deepEqual(guided(MD, { pic: A({ width }) }), [bad]);
      assert.deepEqual(guided(MD, { pic: A({ width: { desktop: 0, phone: 0 } }) }), [bad]);
      assert.deepEqual(guided(MD, { pic: A({ width: undefined }) }), [bad]);
    });
    test('an unnamed aside with a bad width is a problem all the same, and a bad alt and a bad width are two problems', () => {
      assert.deepEqual(guided('## A', { spare: A({ width: { desktop: 0, phone: 1 } }) }), ['the guide aside "spare" has a width that is not a positive number of pixels']);
      assert.deepEqual(guided(MD, { pic: A({ alt: '', width: { desktop: 0, phone: 0 } }) }), ['the guide aside "pic" has no alt text', 'the guide aside "pic" has a width that is not a positive number of pixels']);
    });
  });
  test('passes a front door whose every name is the instance\'s', () => {
    assert.deepEqual(door(() => {}), []);
  });
  test('refuses a post by a key the cast does not have, naming the post', () => {
    assert.deepEqual(door((d) => { d.posts = [d.posts[0]!, { ...d.posts[1]!, by: 'ghost' }]; }), ['front door post 1 is by "ghost", who is not in the cast']);
  });
  test('refuses a play by a key the cast does not have, naming the post', () => {
    const problems = door((d) => { d.posts = [{ ...d.posts[0]!, plays: [{ card: 'whoops', by: 'ghost', config: {} }] }, d.posts[1]!]; });
    assert.deepEqual(problems, ['front door post 0 has a play by "ghost", who is not in the cast']);
  });
  test('refuses a reaction key the instance does not have, naming the post', () => {
    assert.deepEqual(door((d) => { d.posts = [{ ...d.posts[0]!, reactions: { nope: 1 } }, d.posts[1]!]; }), ['front door post 0 has a reaction "nope", which the instance does not have']);
  });
  test('refuses a reaction key the instance has retired, naming the post', () => {
    const retired = { ...(rules as { reactions: object[] }), reactions: [{ key: 'fire' }, { key: 'tea', retired: true }] } as never;
    const d = goodDoor();
    assert.deepEqual(instanceUiProblems(ui({ tips: tips(), letter: 'Hi.' }, d), retired), ['front door post 1 has a reaction "tea", which is retired']);
  });
  test('refuses a play id the thread uses twice, naming both places', () => {
    const problems = door((d) => {
      d.posts = [{ ...d.posts[0]!, plays: [{ id: 'x', card: 'whoops', by: 'a', config: {} }] }, { ...d.posts[1]!, plays: [{ id: 'x', card: 'whoops', by: 'a', config: {} }] }];
    });
    assert.deepEqual(problems.filter((p) => /id "/u.test(p)), ['front door post 1 play 0 has the id "x", which post 0 play 0 already has']);
  });
  test('refuses a play of a card with no CardUi, naming the post', () => {
    const problems = door((d) => { d.posts = [d.posts[0]!, { ...d.posts[1]!, plays: [{ card: 'mystery', by: 'a', config: {} }] }]; });
    assert.deepEqual(problems, ['front door post 1 plays "mystery", which has no CardUi']);
  });
  test('refuses a rank outside the instance\'s ranks, and a duplicate cast key', () => {
    assert.deepEqual(door((d) => { d.cast = [{ ...d.cast[0]!, rank: 3 }, d.cast[1]!]; }), ['front door character "a" has rank 3, which is not one of the instance\'s 3 ranks']);
    assert.deepEqual(door((d) => { d.cast = [d.cast[0]!, { ...d.cast[1]!, key: 'a' }]; }).filter((p) => /twice/u.test(p)), ['front door cast key "a" is used twice']);
  });
  test('refuses a revealed class the instance does not have, and a reveal with no date', () => {
    assert.deepEqual(door((d) => { d.cast = [{ ...d.cast[0]!, revealed: { class: 'wizard', at: '2026-10-03T12:00:00Z' } }, d.cast[1]!]; }), ['front door character "a" is revealed as "wizard", which is not one of the instance\'s classes']);
    assert.deepEqual(door((d) => { d.cast = [{ ...d.cast[0]!, revealed: { class: 'heel', at: 'soon' } }, d.cast[1]!]; }), ['front door character "a" is revealed on "soon", which is not a date']);
  });
  test('refuses a front door with no posts, and an instance with no front door', () => {
    assert.deepEqual(door((d) => { d.posts = []; }), ['the front door has no posts']);
    assert.deepEqual(instanceUiProblems(ui({ tips: tips(), letter: 'Hi.' }, null), rules), ['the instance UI has no front door']);
  });
  test('passes a marquee list of names within 20 characters, and no list at all', () => {
    assert.deepEqual(instanceUiProblems(ui(good, goodDoor(), ['AURA-MATIC 3000', 'NO FOOD, ONLY CARDS']), rules), []);
    assert.deepEqual(instanceUiProblems(ui(good, goodDoor(), ['X'.repeat(20)]), rules), []);
  });
  test('passes badges of two short words each, and none at all', () => {
    assert.deepEqual(instanceUiProblems(ui(good, goodDoor(), undefined, [['Game', 'On'], ['Kilter', 'Off']]), rules), []);
  });
  test('refuses an empty badge list, a badge that is not a pair of words, and one too wide for 80 pixels', () => {
    assert.deepEqual(instanceUiProblems(ui(good, goodDoor(), undefined, []), rules), ['the copy has a badges list with nothing in it']);
    assert.deepEqual(instanceUiProblems(ui(good, goodDoor(), undefined, [['Game']]), rules), ['the badge 1 is not a pair of words']);
    assert.deepEqual(instanceUiProblems(ui(good, goodDoor(), undefined, [['Game', ' ']]), rules), ['the badge 1 is not a pair of words']);
    assert.deepEqual(instanceUiProblems(ui(good, goodDoor(), undefined, [['Masks', 'On'], ['Kilterrr', 'Offffff']]), rules), ['the badge "Kilterrr Offffff" is 16 characters, over the 12 an 80 by 15 badge holds']);
  });
  test('refuses more than 6 badges, and a pair listed twice', () => {
    const six = ['A', 'B', 'C', 'D', 'E', 'F'].map((w) => [w, 'On']);
    assert.deepEqual(instanceUiProblems(ui(good, goodDoor(), undefined, six), rules), []);
    assert.deepEqual(instanceUiProblems(ui(good, goodDoor(), undefined, [...six, ['G', 'On']]), rules), ['the copy has 7 badges, over the 6 a footer row holds']);
    assert.deepEqual(instanceUiProblems(ui(good, goodDoor(), undefined, [['Game', 'On'], ['Kilter', 'Off'], ['Game', 'On']]), rules), ['the badge 3 repeats the badge 1 ("Game On")']);
  });
  test('refuses an empty marquee list', () => {
    assert.deepEqual(instanceUiProblems(ui(good, goodDoor(), []), rules), ['the copy has a marquees list with nothing in it']);
  });
  test('refuses a marquee that is empty after trimming, naming its place', () => {
    assert.deepEqual(instanceUiProblems(ui(good, goodDoor(), ['OK', '  ']), rules), ['the marquee 2 is empty']);
    assert.deepEqual(instanceUiProblems(ui(good, goodDoor(), ['']), rules), ['the marquee 1 is empty']);
  });
  test('refuses a marquee over 20 characters, naming it', () => {
    assert.deepEqual(instanceUiProblems(ui(good, goodDoor(), ['X'.repeat(21)]), rules), [`the marquee "${'X'.repeat(21)}" is 21 characters, over the 20 the sign holds`]);
  });
  test('refuses a Trading Post name that is empty after trimming, absent or over 20 characters', () => {
    for (const bad of [' ', undefined]) {
      const poisoned = ui(good);
      (poisoned.copy as Record<string, unknown>)['tradingPostName'] = bad;
      assert.deepEqual(instanceUiProblems(poisoned, rules), ['the copy has no tradingPostName']);
    }
    const long = ui(good);
    (long.copy as Record<string, unknown>)['tradingPostName'] = 'X'.repeat(21);
    assert.deepEqual(instanceUiProblems(long, rules), [`the tradingPostName "${'X'.repeat(21)}" is 21 characters, over the 20 its menu tab holds`]);
    const edge = ui(good);
    (edge.copy as Record<string, unknown>)['tradingPostName'] = 'X'.repeat(20);
    assert.deepEqual(instanceUiProblems(edge, rules), []);
  });
  test('refuses a Market name that is empty after trimming, absent or over 20 characters', () => {
    for (const bad of [' ', undefined]) {
      const poisoned = ui(good);
      (poisoned.copy as Record<string, unknown>)['marketName'] = bad;
      assert.deepEqual(instanceUiProblems(poisoned, rules), ['the copy has no marketName']);
    }
    const long = ui(good);
    (long.copy as Record<string, unknown>)['marketName'] = 'X'.repeat(21);
    assert.deepEqual(instanceUiProblems(long, rules), [`the marketName "${'X'.repeat(21)}" is 21 characters, over the 20 its menu tab holds`]);
    const edge = ui(good);
    (edge.copy as Record<string, unknown>)['marketName'] = 'X'.repeat(20);
    assert.deepEqual(instanceUiProblems(edge, rules), []);
  });
  test('refuses a copy that names no one who speaks for the board', () => {
    for (const key of ['roleWord', 'staffWord', 'gameWord', 'staffBoardTag', 'stickyPrefix', 'adminStaffPins', 'adminUnpin', 'adminUnpinRefused']) {
      const poisoned = ui(good);
      (poisoned.copy as Record<string, unknown>)[key] = ' ';
      assert.deepEqual(instanceUiProblems(poisoned, rules), [`the copy has no ${key}`]);
    }
  });
  test('refuses a card kind word that is empty, missing or not text, and takes the three words', () => {
    const words = { cast: 'Move', set: 'Reversal', use: 'Gimmick' };
    const withKinds = (kinds: unknown) => { const u = ui(good); (u.copy as Record<string, unknown>).cardKinds = kinds; return u; };
    assert.deepEqual(instanceUiProblems(withKinds(words), rules), []);
    for (const key of ['cast', 'set', 'use']) {
      for (const value of [' ', undefined, 7]) assert.deepEqual(instanceUiProblems(withKinds({ ...words, [key]: value }), rules), [`the copy's cardKinds has no ${key}`]);
    }
  });
  test('refuses a copy key that is missing, and one that is not a string', () => {
    for (const key of ['roleWord', 'staffWord', 'gameWord', 'staffBoardTag', 'stickyPrefix', 'adminStaffPins', 'adminUnpin', 'adminUnpinRefused']) {
      const missing = ui(good);
      delete (missing.copy as Record<string, unknown>)[key];
      assert.deepEqual(instanceUiProblems(missing, rules), [`the copy has no ${key}`]);
      for (const value of [7, null, ['The staff'], {}]) {
        const odd = ui(good);
        (odd.copy as Record<string, unknown>)[key] = value;
        assert.deepEqual(instanceUiProblems(odd, rules), [`the copy has no ${key}`]);
      }
    }
  });

  describe('the front door\'s plays held to their cards\' rules', () => {
    const ok = (value: unknown) => ({ ok: true as const, value });
    const no = (why: string) => ({ ok: false as const, why });
    const strokes = (x: number, width = 0.1) => [{ width, aspect: 1, points: [[x, 0.5]] }];
    const lands = () => ok(undefined);
    const inkRules = {
      key: 'ink', name: 'Ink', lasts: { unit: 'day', count: 1 }, stack: 1, canApply: lands,
      validateConfig: (c: unknown) => (typeof (c as { seed?: unknown })?.seed === 'number' ? ok(c) : no('needs a seed')),
      validateState: (s: unknown) => (typeof (s as { wet?: unknown })?.wet === 'boolean' ? ok(s) : no('wet is yes or no')),
      surface: {
        limitKey: 'wallLimit', mostLive: 2, coats: { line: 20, most: 40 },
        validateDraw: (d: unknown) => (Array.isArray((d as { strokes?: unknown })?.strokes) ? ok({ strokes: (d as { strokes: unknown[] }).strokes, payload: {} }) : no('a draw has strokes')),
        validateWash: () => no('x'),
      },
    };
    /* Plain lands where its phrase, if it names one, is in the post's visible text, and once on a post: the check hands it both. */
    const plainRules = {
      key: 'plain', name: 'Plain', lasts: { unit: 'day', count: 1 }, stack: 1, validateConfig: (c: unknown) => ok(c ?? {}),
      canApply: (t: { text: string }, effects: readonly { card: string | null }[], c?: { phrase?: string }) => {
        if (c?.phrase !== undefined && !t.text.includes(c.phrase)) return no(`"${c.phrase}" is not in this post`);
        return effects.some((e) => e.card === 'plain') ? no('this post already wears one') : ok(undefined);
      },
    };
    const reactRules = { key: 'react', name: 'React', lasts: { unit: 'day', count: 1 }, stack: 1, reaction: true, validateConfig: () => ok({}), canApply: lands };
    const withRules = { ...(rules as object), cards: [inkRules, plainRules, reactRules], settings: { cardSettings: { wallLimit: 2 } } } as never;
    type Play = NonNullable<FrontDoorUi['posts'][number]['plays']>[number];
    const withPlay = (play: Partial<Play> & { state?: unknown; draws?: unknown }, reactions?: Record<string, number>, card = 'ink') => {
      const d = goodDoor() as { -readonly [K in keyof FrontDoorUi]: FrontDoorUi[K] };
      d.posts = [d.posts[0]!, { ...d.posts[1]!, ...(reactions ? { reactions } : {}), plays: [{ card, by: 'a', config: { seed: 1 }, ...play } as Play] }];
      return instanceUiProblems({ ...ui(good, d), cards: [{ key: 'ink', summary: 'A card.', status: 's' }, { key: 'plain', summary: 'A card.', status: 's' }, { key: 'react', summary: 'A card.', status: 's' }] as unknown as readonly CardUi[] }, withRules);
    };
    const draw = (by: string, x: number, width = 0.1) => ({ by, draw: { strokes: strokes(x, width) } });
    test('a valid play with a state, draws and a local reaction count has no problem', () => {
      assert.deepEqual(withPlay({ state: { wet: true }, draws: [draw('a', 0.2), draw('b', 0.2)] }), []);
      assert.deepEqual(withPlay({ config: { emoji: '💀', quadrant: 'excitedNegative' } }, { tea: 2, [localKey('💀')]: 3 }, 'react'), []);
    });
    test('names a config the card refuses', () => assert.deepEqual(withPlay({ config: {} }), ['front door post 1 play 0 ("ink") has a config the card refuses: needs a seed']));
    test('names a play the card refuses where it lands, given the post\'s visible text', () => {
      assert.deepEqual(withPlay({ config: { phrase: 'Yo' } }, undefined, 'plain'), []);
      assert.deepEqual(withPlay({ config: { phrase: 'Hey' } }, undefined, 'plain'), ['front door post 1 play 0 ("plain") is refused where it lands: "Hey" is not in this post']);
    });
    test('gives the card the plays before it on the post, as a thread would', () => {
      const d = goodDoor() as { -readonly [K in keyof FrontDoorUi]: FrontDoorUi[K] };
      d.posts = [d.posts[0]!, { ...d.posts[1]!, plays: [{ card: 'plain', by: 'a', config: {} }, { card: 'plain', by: 'b', config: {} }] }];
      const problems = instanceUiProblems({ ...ui(good, d), cards: [{ key: 'plain', summary: 'A card.', status: 's' }] as unknown as readonly CardUi[] }, withRules);
      assert.deepEqual(problems, ['front door post 1 play 1 ("plain") is refused where it lands: this post already wears one']);
    });
    test('names a message over the caster\'s bound, as a cast would be refused', () => {
      assert.deepEqual(withPlay({ message: 'Positive World' }, undefined, 'plain'), []);
      assert.deepEqual(withPlay({ message: 'x'.repeat(MESSAGE_MOST + 1) }, undefined, 'plain'), [`front door post 1 play 0 ("plain") has a message the card refuses: the message is at most ${MESSAGE_MOST} characters`]);
    });
    test('names a state the card refuses', () => assert.deepEqual(withPlay({ state: { wet: 'maybe' } }), ['front door post 1 play 0 ("ink") has a state the card refuses: wet is yes or no']));
    test('names a state on a card with no validateState', () => assert.deepEqual(withPlay({ state: { a: 1 } }, undefined, 'plain'), ['front door post 1 play 0 ("plain") has a state, and the card keeps none']));
    test('names draws on a card with no surface', () => assert.deepEqual(withPlay({ draws: [draw('a', 0.2)] }, undefined, 'plain'), ['front door post 1 play 0 ("plain") has draws, and the card has no surface']));
    test('names a draw by someone outside the cast', () => assert.deepEqual(withPlay({ draws: [draw('ghost', 0.2)] }), ['front door post 1 play 0 draw 0 is by "ghost", who is not in the cast']));
    test('names a draw the card refuses', () => assert.deepEqual(withPlay({ draws: [{ by: 'a', draw: {} }] }), ['front door post 1 play 0 draw 0 is one the card refuses: a draw has strokes']));
    test('names one draw more than the card holds live', () => assert.deepEqual(withPlay({ draws: [draw('a', 0.2, 0.05), draw('a', 0.2, 0.05), draw('a', 0.2, 0.05)] }), ['front door post 1 play 0 has 3 draws, over the 2 the card holds live']));
    test('names draws that cover more than the surface\'s limit, each draw paid for whatever it overlaps', () => {
      const problems = withPlay({ draws: [draw('a', 0.2, 0.2), draw('b', 0.2, 0.2)] });
      assert.equal(problems.length, 1);
      assert.equal(problems[0], `front door post 1 play 0 draws cover ${2 * paintedCount(coatsOf(strokes(0.2, 0.2) as unknown as SurfaceStroke[], { line: 20, most: 40 }))} cells, over the 200 its surface holds`);
      assert.deepEqual(withPlay({ draws: [draw('a', 0.2), draw('b', 0.2)] }), [], 'two overlapping dabs of 80 cells each fit in 200');
    });
    describe('a staged draw\'s marks held to their post (the graffiti-everywhere plan, Task 9)', () => {
      /* Post 1's body has one picture (a bundled file's root-relative address, which the page makes absolute) and ten characters of visible text. */
      const body = 'Yo [img]/x/a.png[/img] there';
      const groups = (...anchors: unknown[]) => ({ by: 'a', draw: { strokes: strokes(0.2), groups: anchors.map((anchor) => ({ anchor })) } });
      const image = (over: Record<string, unknown> = {}) => ({ kind: 'image', version: 'front-door:1', n: 0, src: '/x/a.png', nth: 0, x: 0.5, y: 0.5, ...over });
      const text = (over: Record<string, unknown> = {}) => ({ kind: 'text', version: 'front-door:1', at: 0, len: 2, dx: 1, dy: 0, ...over });
      const rulesOf = (card: typeof inkRules) => ({ ...(rules as object), cards: [card, plainRules, reactRules], settings: { cardSettings: { wallLimit: 2 } } }) as never;
      /* The fake card keeps a draw's groups in its payload, as Graffiti's keeps its own. */
      const keeping = { ...inkRules, surface: { ...inkRules.surface, validateDraw: (d: unknown) => ok({ strokes: (d as { strokes: unknown[] }).strokes, payload: { groups: (d as { groups?: unknown[] }).groups ?? [] } }) } };
      const run = (...anchors: unknown[]) => {
        const d = goodDoor() as { -readonly [K in keyof FrontDoorUi]: FrontDoorUi[K] };
        d.posts = [d.posts[0]!, { ...d.posts[1]!, body, plays: [{ card: 'ink', by: 'a', config: { seed: 1 }, draws: [groups(...anchors)] } as Play] }];
        return instanceUiProblems({ ...ui(good, d), cards: [{ key: 'ink', summary: 'A card.', status: 's' }, { key: 'plain', summary: 'A card.', status: 's' }, { key: 'react', summary: 'A card.', status: 's' }] as unknown as readonly CardUi[] }, rulesOf(keeping as never));
      };
      test('a draw whose marks are on its post\'s image, words and box has no problem', () => assert.deepEqual(run(image(), text(), { kind: 'box' }), []));
      test('names an image attachment on an image the post does not have', () => assert.deepEqual(run(image({ n: 3 })), ['front door post 1 play 0 draw 0 group 0 is on image 3, and the post has 1 image']));
      test('names an image attachment with another address than the post\'s image', () => assert.deepEqual(run(image({ src: '/x/b.png' })), ['front door post 1 play 0 draw 0 group 0 is on image 0 as "/x/b.png", and the post\'s image 0 is "/x/a.png"']));
      test('names an image attachment on another copy of the picture than the post\'s', () => assert.deepEqual(run(image({ nth: 1 })), ['front door post 1 play 0 draw 0 group 0 is on image 0 as copy 1 of "/x/a.png", and the post\'s image 0 is copy 0']));
      test('names a text attachment past the end of the post\'s visible text', () => assert.deepEqual(run(text({ at: 20, len: 5 })), ['front door post 1 play 0 draw 0 group 0 is on the words 20 to 25, past the post\'s 10 characters of visible text']));
      test('names an attachment of another version than the post\'s', () => assert.deepEqual(run(image({ version: 'front-door:0' }), text({ version: 'elsewhere' })), [
        'front door post 1 play 0 draw 0 group 0 is on the version "front-door:0", and the post\'s is "front-door:1"',
        'front door post 1 play 0 draw 0 group 1 is on the version "elsewhere", and the post\'s is "front-door:1"',
      ]));
    });
    test('names a surface limit the settings do not hold, and does not throw', () => {
      const d = goodDoor() as { -readonly [K in keyof FrontDoorUi]: FrontDoorUi[K] };
      d.posts = [d.posts[0]!, { ...d.posts[1]!, plays: [{ card: 'ink', by: 'a', config: { seed: 1 }, draws: [draw('a', 0.2)] } as Play] }];
      const bare = { ...(withRules as object), settings: { cardSettings: {} } } as never;
      const problems = instanceUiProblems({ ...ui(good, d), cards: [{ key: 'ink', summary: 'A card.', status: 's' }, { key: 'plain', summary: 'A card.', status: 's' }, { key: 'react', summary: 'A card.', status: 's' }] as unknown as readonly CardUi[] }, bare);
      assert.deepEqual(problems, ['front door post 1 play 0 reads a limit "wallLimit" the settings do not hold']);
    });
    test('names a local reaction key no play adds', () => {
      assert.deepEqual(withPlay({}, { [localKey('💀')]: 1 }, 'plain'), [`front door post 1 has a reaction "${localKey('💀')}", which the instance does not have`]);
    });
  });
});

describe('instanceUiProblems holds a card\'s face line, effect, lasts and extra', () => {
  const stand = (over: Record<string, unknown> = {}, rulesOver: Record<string, unknown> = {}) => {
    const probe = { key: 'zz-probe', name: 'Probe', alignment: 'sweet', rarity: 'common', lasts: { unit: 'day', count: 7 }, playPrice: () => 0, ...rulesOver };
    const card = { key: 'zz-probe', status: 'Ink on this post', summary: 'Does a thing.', effect: () => 'Does it.', ...over };
    return instanceUiProblems({ ...ui(good), cards: [card] as unknown as readonly CardUi[] }, { ...(rules as object), cards: [probe], settings: {} } as never).filter((p) => p.includes('zz-probe'));
  };
  test('a card with all its words raises nothing', () => assert.deepEqual(stand(), []));
  test('an empty face line, a string or a function, is refused', () => {
    for (const summary of ['', () => '']) assert.match(stand({ summary }).join('\n'), /"zz-probe".*face line/u);
  });
  test('a face line over 120 code points names its length, and exactly 120 is fine', () => {
    assert.match(stand({ summary: 'x'.repeat(121) }).join('\n'), /"zz-probe".*face line is 121 characters/u);
    assert.deepEqual(stand({ summary: '😀'.repeat(120) }), []);
  });
  test('an empty effect is refused', () => assert.match(stand({ effect: () => '' }).join('\n'), /"zz-probe".*effect/u));
  test('no lasts is refused unless the card is set, instant or gives lasts words', () => {
    assert.match(stand({}, { lasts: undefined }).join('\n'), /"zz-probe".*lasts/u);
    assert.deepEqual(stand({}, { lasts: undefined, cuts: { upTo: 'common' } }), []);
    assert.deepEqual(stand({ lasts: () => 'No limit' }, { lasts: undefined }), []);
  });
  test('a card the instance has no rules for is held to its words alone, and does not stop the check', () => {
    const card = { key: 'zz-probe', status: 'Ink on this post', summary: 'Does a thing.', effect: () => 'Does it.' };
    const run = (over: Record<string, unknown>) => instanceUiProblems({ ...ui(good), cards: [{ ...card, ...over }] as unknown as readonly CardUi[] }, { ...(rules as object), cards: [], settings: {} } as never).filter((p) => p.includes('zz-probe'));
    assert.deepEqual(run({}), []);
    assert.match(run({ summary: '' }).join('\n'), /"zz-probe".*face line/u);
  });
  test('a dearer play on a very long post with no extra words is refused', () => {
    const dearer = { playPrice: (_s: unknown, t: { reach: string; length: number }) => Math.min(200, t.reach === 'post' ? t.length : 0) };
    assert.match(stand({}, dearer).join('\n'), /"zz-probe".*extra/u);
    assert.deepEqual(stand({ extra: () => '+0.25' }, dearer), []);
  });
});

describe('the front door\'s stacking layers and plays in a day', () => {
  const door2 = (plays: unknown[]) => instanceUiProblems(ui({ tips: tips(), letter: 'Hi.' }, { ...goodDoor(), posts: [{ by: 'a', body: 'Hi', plays }] }), { ...(rules as object), cards: [{ key: 'feelin-fab', stack: 3, validateConfig: (c: unknown) => ({ ok: true, value: c }), canApply: () => ({ ok: true, value: undefined }) }, { key: 'whoops', validateConfig: (c: unknown) => ({ ok: true, value: c }), canApply: () => ({ ok: true, value: undefined }) }] } as never).filter((p) => /layer|has \d+ plays/u.test(p));
  const fab = (layer?: number) => ({ card: 'feelin-fab', by: 'a', config: {}, ...(layer === undefined ? {} : { layer }) });

  test('a stacking card whose layer does not rise names the post, card and layers', () => {
    assert.deepEqual(door2([fab(2), fab(1)]), ['front door post 0 plays "feelin-fab" at layer 1 after layer 2; a later play stacks higher']);
  });
  test('an equal layer is no rise, and an absent layer counts as 1', () => {
    assert.deepEqual(door2([fab(1), fab(1)]), ['front door post 0 plays "feelin-fab" at layer 1 after layer 1; a later play stacks higher']);
    assert.deepEqual(door2([fab(), fab()]), ['front door post 0 plays "feelin-fab" at layer 1 after layer 1; a later play stacks higher']);
  });
  test('a non-stacking card may fall, and another card between plays is no part of the rise', () => {
    const whoops = (layer: number) => ({ card: 'whoops', by: 'a', config: { seed: 1 }, layer });
    assert.deepEqual(door2([whoops(2), whoops(1)]), []);
    assert.deepEqual(door2([fab(1), whoops(5), fab(2)]), []);
  });
  test('[holds] a rising stack raises nothing', () => {
    assert.deepEqual(door2([fab(1), fab(2)]), []);
  });
  test('1,440 plays are a problem with the count in plain digits; 1,439 are not', () => {
    const many = (n: number) => Array.from({ length: n }, () => ({ card: 'whoops', by: 'a', config: { seed: 1 } }));
    assert.deepEqual(door2(many(1440)).filter((p) => /has 1440 plays/u.test(p)), ['front door post 0 has 1440 plays; a post holds at most 1,439']);
    assert.deepEqual(door2(many(1439)).filter((p) => /has \d+ plays/u.test(p)), []);
  });
});
