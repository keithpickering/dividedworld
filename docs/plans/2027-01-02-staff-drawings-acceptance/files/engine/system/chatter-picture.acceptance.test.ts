/** Acceptance for Task 5 of docs/plans/2027-01-02-staff-drawings-plan.md: a picture is offered. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHATTER_PASS_RULE, CHATTER_RULE, PITCH_RULE, chatterPrompt, chatterSchema, pitchSchema, repairChatter, repairPitch, type ChatterInput, type OfferedCard, type RepairFacts } from './chatter.ts';
import { schemaProblems } from './schema.ts';

const input = {
  premise: 'You are on the board.', persona: { selfPrompt: 'You are Inkwell.' }, office: 'member',
  offices: { boss: { premise: 'Boss.', answerRules: 'Rules.' }, mod: { premise: 'Mod.', answerRules: 'Rules.' }, member: { premise: 'Member.', answerRules: 'Rules.' } },
  pronouns: { subject: 'it', object: 'it', determiner: 'its', possessive: 'its', reflexive: 'itself', plural: false },
  career: { led: [], offices: [] }, memory: null, notes: [], diary: [], looseEnds: [], takesACard: 'You take it well.', see: {}, title: null, read: null, trigger: 'named', now: 0, offeredCards: [], startThread: true,
  limits: { readMost: 1000, postMaxLength: 20000, titleMaxLength: 120 },
} as unknown as ChatterInput;
const system = (picture?: unknown) => chatterPrompt({ ...input, ...(picture === undefined ? {} : { picture }) } as ChatterInput).system;

test('1. [holds] a prompt with no picture says nothing of one', () => {
  assert.deepEqual(chatterPrompt({ ...input }), chatterPrompt({ ...input, picture: undefined } as ChatterInput));
  assert.ok(!system().includes('picture.shows') && !system().includes('picture.caption'));
});

test('2. an offer names both fields, what the persona draws and its recent pictures', () => {
  const said = system({ draws: 'wax crayon maps of sewers', recent: ['A drain at dusk.', 'A pipe with a hat on.'] });
  for (const word of ['picture.shows', 'picture.caption', 'wax crayon maps of sewers', 'A drain at dusk.', 'A pipe with a hat on.']) assert.ok(said.includes(word), word);
});

test('2. each recent picture is cut to 300 characters', () => {
  const said = system({ draws: 'crayons', recent: [`${'r'.repeat(300)}QQQ`] });
  assert.ok(said.includes('r'.repeat(200)), 'the recent picture');
  assert.ok(!said.includes('QQQ') && !said.includes('r'.repeat(301)), 'cut');
});

test('2. where none can be made the prompt says so, and names neither field', () => {
  const said = system('none');
  assert.notEqual(said, system());
  assert.ok(!said.includes('picture.shows') && !said.includes('picture.caption'));
});

type Shape = { type?: string; properties: Record<string, Shape>; required?: string[]; additionalProperties?: boolean };
const chatter = (picture?: boolean) => chatterSchema({ askedTitle: true, offered: [], mayPass: true, ...(picture === undefined ? {} : { picture }) } as Parameters<typeof chatterSchema>[0]) as unknown as Shape;
const pitch = pitchSchema as (o?: { picture?: boolean }) => Record<string, unknown>;

for (const [what, schema] of [['chatterSchema', () => chatter(true)], ['pitchSchema', () => pitch({ picture: true }) as unknown as Shape]] as const) {
  test(`3. ${what} offers an optional picture of shows and caption, after words`, () => {
    const s = schema();
    const picture = s.properties['picture'];
    assert.ok(picture, 'no picture property');
    assert.equal(picture.type, 'object');
    assert.deepEqual(Object.keys(picture.properties), ['shows', 'caption']);
    assert.deepEqual([picture.properties['shows']!.type, picture.properties['caption']!.type], ['string', 'string']);
    assert.deepEqual([...(picture.required ?? [])].sort(), ['caption', 'shows']);
    assert.equal(picture.additionalProperties, false);
    assert.ok(!(s.required ?? []).includes('picture'), 'optional');
    const keys = Object.keys(s.properties);
    assert.ok(keys.indexOf('picture') > keys.indexOf('words'), keys.join());
  });
}

test('3. [holds] without a picture, or with it false, both schemas are as today', () => {
  assert.deepEqual(chatter(false), chatter());
  assert.ok(!('picture' in chatter().properties));
  const today = {
    type: 'object',
    properties: { decision: { type: 'string', enum: ['write', 'pass'] }, title: { type: 'string' }, words: { type: 'string' }, reason: { type: 'string' }, note: { type: 'string' } },
    required: ['decision', 'title', 'words', 'reason'],
    additionalProperties: false,
  };
  assert.deepEqual(pitch(), today);
  assert.deepEqual(pitch({ picture: false }), today);
});

type Picture = { shows: string; caption: string };
interface Repaired { picture: Picture | undefined; words: string; trims: { path: string; predicate: string }[] }
const facts = (picture: boolean): RepairFacts => ({ postMaxLength: 20000, titleMaxLength: 120, askedTitle: false, offered: [], ...(picture ? { picture: true } : {}) } as RepairFacts);
function reply(picture: unknown, offered = true): Repaired {
  const out = repairChatter({ words: 'Look at this.', picture }, facts(offered));
  assert.ok(out.ok, 'the words stand');
  return { picture: (out.answer as { picture?: Picture }).picture, words: out.answer.words, trims: [...out.trims] };
}
function opening(picture: unknown, offered = true): Repaired {
  const out = repairPitch({ decision: 'write', title: 'T', words: 'Look at this.', reason: '', picture }, { titleMaxLength: 120, postMaxLength: 20000, ...(offered ? { picture: true } : {}) } as Parameters<typeof repairPitch>[1]);
  assert.ok(out.ok && out.answer.decision === 'write', 'the words stand');
  return { picture: (out.answer as { picture?: Picture }).picture, words: out.answer.words, trims: [...out.trims] };
}

for (const [what, repair] of [['repairChatter', reply], ['repairPitch', opening]] as const) {
  test(`4. ${what} keeps a good picture`, () => {
    assert.deepEqual(repair({ shows: 'A red hill.', caption: 'Level one' }).picture, { shows: 'A red hill.', caption: 'Level one' });
  });

  test(`4, 7. ${what} makes each field one line, cuts it at a word and names the cut`, () => {
    const out = repair({ shows: 'one\ntwo '.repeat(80), caption: 'red\r\nfox '.repeat(40) });
    const { shows, caption } = out.picture ?? { shows: '', caption: '' };
    assert.ok(shows.length > 300 && shows.length <= 400, `shows is ${shows.length}`);
    assert.ok(caption.length > 120 && caption.length <= 160, `caption is ${caption.length}`);
    assert.match(shows.replace(/…$/, ''), /^one two( one| two)*$/);
    assert.match(caption.replace(/…$/, ''), /^red fox( red| fox)*$/);
    assert.ok(out.trims.some((t) => t.path === 'picture.shows') && out.trims.some((t) => t.path === 'picture.caption'), JSON.stringify(out.trims));
  });

  test(`4. ${what} reads a missing, blank or wrongly typed caption as empty`, () => {
    for (const caption of [undefined, null, '', '   ', 5, ['a']]) assert.deepEqual(repair({ shows: 'A hill.', caption }).picture, { shows: 'A hill.', caption: '' }, JSON.stringify(caption));
  });

  test(`5. ${what} drops a picture with no shows, with a trim, and the words stand`, () => {
    for (const picture of ['a hill', 7, [], {}, { caption: 'x' }, { shows: '' }, { shows: '  \n ' }, { shows: 12, caption: 'x' }]) {
      const out = repair(picture);
      assert.equal(out.picture, undefined, JSON.stringify(picture));
      assert.equal(out.words, 'Look at this.');
      assert.ok(out.trims.some((t) => t.path.startsWith('picture')), `${JSON.stringify(picture)}: ${JSON.stringify(out.trims)}`);
    }
  });

  test(`5. ${what} drops a picture nobody offered, and says notAsked`, () => {
    const out = repair({ shows: 'A hill.', caption: 'x' }, false);
    assert.equal(out.picture, undefined);
    assert.ok(out.trims.some((t) => t.path === 'picture' && t.predicate === 'notAsked'), JSON.stringify(out.trims));
  });
}

test('6. a pitch answered pass has no picture, where a write has one', () => {
  const picture = { shows: 'A hill.', caption: 'x' };
  assert.deepEqual(opening(picture).picture, picture);
  const out = repairPitch({ decision: 'pass', reason: 'No.', picture }, { titleMaxLength: 120, postMaxLength: 20000, picture: true } as Parameters<typeof repairPitch>[1]);
  assert.ok(out.ok);
  assert.equal((out.answer as { picture?: Picture }).picture, undefined);
});

test('8. each rule of the model layer has an optional picture of any kind', () => {
  for (const [what, rule] of Object.entries({ CHATTER_RULE, CHATTER_PASS_RULE, PITCH_RULE })) {
    const picture = (rule as { fields: Record<string, { type: string; optional?: boolean }> }).fields['picture'];
    assert.deepEqual([picture?.type, picture?.optional], ['any', true], what);
  }
});

test('9. the largest offer, with a picture, has nothing the provider refuses', () => {
  const offered: OfferedCard[] = ['one', 'two', 'three'].map((key) => ({
    key, name: key, play: 'set',
    options: { prompt: 'Choose.', schema: { type: 'object', properties: { pick: { type: 'string', enum: ['a', 'b'] } }, required: ['pick'], additionalProperties: false } },
  }));
  for (const ruling of [{ office: 'boss' as const }, { office: 'mod' as const, conferred: [{ key: 'pariah', name: 'Pariah' }] }]) {
    const offer = { askedTitle: true, mayPass: true, ruling, offered, picture: true };
    const schema = chatterSchema(offer as unknown as Parameters<typeof chatterSchema>[0]) as unknown as Shape;
    assert.ok(schema.properties['picture'], `${ruling.office}: no picture property`);
    assert.deepEqual(schemaProblems(schema), [], ruling.office);
  }
});
