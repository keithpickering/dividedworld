// The check before the new prompts ship (docs/plans/2026-12-28-staff-meeting-plan.md, Task 2): what it asks, what it shows and what it does when something fails. The models are
// fakes; nothing here makes a call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBosses, checkPage, exitCode, main, parseArgs, runCheck, type CheckResult } from './meetings.ts';
import { situations } from '../../instances/divided-world/rehearsal/situations.ts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { instance } from '../../instances/divided-world/index.ts';
import type { ChatRequest, Models } from '../../engine/system/model.ts';
import type { Situation } from '../../engine/rehearsal/situation.ts';

const BOARD = '577fd370-bc5b-4f5e-aa85-b31d51a857ff';
const MARK = 'A premise only the new side has.';
/** The instance as it stands, with a premise of its own in the Boss's chair and every office, so the two sides can be told apart. */
const current = {
  ...instance,
  system: { ...instance.system, offices: Object.fromEntries(Object.entries(instance.system.offices).map(([k, v]) => [k, { ...v, premise: `${MARK} ${k}` }])) as typeof instance.system.offices },
};

const rename = { kind: 'renameBoard', params: { board: BOARD, name: 'Pirate Puns <Palace>', premise: 'Puns.', description: 'Arr.' }, demand: { kind: 'postsOnBoard', params: { board: BOARD, count: 5 } }, go_live_at: '2027-01-05T00:00:00Z', expires_in_hours: 72, why: 'The sheds bored me.', line: '' };
function fake(o: { fail?: (r: ChatRequest) => string | undefined } = {}) {
  const calls: ChatRequest[] = [];
  const models: Models = {
    async chat(r) {
      calls.push(r);
      const why = o.fail?.(r);
      if (why !== undefined) throw new Error(why);
      const value = r.duty === 'meeting'
        ? { moves: [rename, { ...rename, kind: 'summonDragon' }], inherited: [], orders: [], patrols: [], points: [], minutes: 'We met & <decided>.' }
        : { words: `A post by ${r.staff} about <warp> pipes.` };
      return { value, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 };
    },
    async complete() { throw new Error('no completion is asked'); },
  };
  return { models, calls };
}
const never = () => false;

test('the command takes check and one mode, and says what is wrong with anything else', () => {
  assert.deepEqual(parseArgs(['check']), { ok: true, command: 'check', mode: 'record' });
  assert.deepEqual(parseArgs(['check', '--stub']), { ok: true, command: 'check', mode: 'stub' });
  for (const [argv, says] of [[[], /Name a command/], [['hold'], /Unknown command "hold"/], [['check', '--live'], /Unknown flag --live/], [['check', '--stub', '--fresh'], /not several/], [['check', 'now'], /Unexpected argument "now"/]] as const) {
    const parsed = parseArgs(argv);
    assert.equal(parsed.ok, false, argv.join(' '));
    assert.match(parsed.ok ? '' : parsed.error, says);
    assert.match(parsed.ok ? '' : parsed.error, /Usage: npm run meetings/);
  }
});

test('each of the four real meetings is chaired by a different Boss, its own where no other meeting has taken that one', () => {
  const saved = [{ key: 'a', boss: 'two' }, { key: 'b', boss: 'two' }, { key: 'c', boss: 'two' }, { key: 'd', boss: 'one' }];
  assert.deepEqual(checkBosses(saved, ['one', 'two', 'three', 'four']), [{ situation: 'a', boss: 'two' }, { situation: 'b', boss: 'three' }, { situation: 'c', boss: 'four' }, { situation: 'd', boss: 'one' }]);
});

test('the check holds four meetings and six posts, each with the old words and the new, and shows both', async () => {
  const m = fake();
  const result = await runCheck({ instance: current, models: m.models, capReached: never });
  assert.equal(result.meetings.length, 4);
  assert.equal(result.posts.length, 6);
  assert.equal(new Set(result.meetings.map((x) => x.boss)).size, 4);
  const posts = m.calls.filter((c) => c.duty !== 'meeting');
  assert.equal(posts.length, 12);
  assert.equal(posts.filter((c) => c.system.includes(MARK)).length, 6, 'new');
  assert.equal(posts.filter((c) => !c.system.includes(MARK)).length, 6, 'old');
  assert.ok(m.calls.some((c) => c.duty === 'meeting' && c.system.includes('You have been petty for years')), 'the old words reach a meeting');
  assert.ok(m.calls.some((c) => c.duty === 'meeting' && c.system.includes(`${MARK} boss`)), 'the new words reach a meeting');
  const page = checkPage(result, current);
  for (const shown of ['Old prompts', 'New prompts', 'The Boss renamed a board to &quot;Pirate Puns &lt;Palace&gt;&quot;', 'The sheds bored me.', 'We met &amp; &lt;decided&gt;.', 'A post by ontopic about &lt;warp&gt; pipes.']) assert.ok(page.includes(shown), shown);
  assert.match(page, /moves\[1\][^<]*/, 'what was dropped, and why');
  for (const raw of ['<Palace>', '<decided>', '<warp>']) assert.ok(!page.includes(raw), raw);
});

test('an item that fails shows its error and the rest are held; no model\'s id reaches the page', async () => {
  const id = instance.settings.modelTiers.light;
  const m = fake({ fail: (r) => (r.duty !== 'meeting' && r.staff === 'quality-control' ? `${id} is <overloaded>` : undefined) });
  const result = await runCheck({ instance: current, models: m.models, capReached: never });
  const page = checkPage(result, current);
  assert.ok(page.includes('the light tier is &lt;overloaded&gt;'), 'the error, with the tier for the id');
  assert.ok(page.includes('A post by coolguy'), 'the rest');
  for (const model of Object.values(instance.settings.modelTiers)) assert.ok(!page.includes(model), 'a model id');
});

test('once the cap is reached no further call is made, and the page says what was not held', async () => {
  const m = fake();
  const result = await runCheck({ instance: current, models: m.models, capReached: () => m.calls.length >= 6 });
  assert.equal(m.calls.length, 6);
  const page = checkPage(result, current);
  assert.ok(page.includes('Not held: the cost cap was reached'), 'said');
  assert.equal(result.posts.filter((p) => p.old.held === false && p.new.held === false).length, 6, 'no post was asked');
});

test('a machine move names what the slot sells, and the threads and boards a move names are called by name', () => {
  const situation = { key: 'x', slot: '', since: '', note: '', offices: { ontopic: 'boss' }, characters: [], digest: { boards: { list: [{ id: 'b-1', name: 'Sheds' }, { id: 'b-2', name: 'Docks' }] }, threads: { list: [{ thread: 't-1', title: 'Warp pipes', board: 'Sheds' }] } }, memory: {}, days: {}, bank: 0, pitches: [], given: [] } as unknown as Situation;
  const facts = { machine: [{ id: 's-1', card: 'feelin-fab', pack: null }, { id: 's-2', card: null, pack: 'booster' }], conferred: [], pitchBoards: [], careers: {} };
  const move = (kind: string, params: Record<string, unknown>) => ({ kind, params });
  const held = { situation: 'x', boss: 'ontopic', status: 'ok', error: null, payload: { moves: [move('pullSlot', { slot: 's-1' }), move('repriceSlot', { slot: 's-2', percent: 150 }), move('moveThread', { thread: 't-1', board: 'b-2' })] } };
  const side = { held: true as const, value: held, error: null };
  const page = checkPage({ meetings: [{ situation, facts, boss: 'ontopic', old: side, new: side }], posts: [] }, instance);
  const fab = instance.cards.find((c) => c.key === 'feelin-fab')!.name.replace(/'/g, '&#39;');
  assert.ok(page.includes(`Details: slot: ${fab}`), 'a card slot');
  assert.ok(page.includes('slot: booster pack'), 'a pack slot');
  assert.ok(page.includes('The Boss moved &quot;Warp pipes&quot; from Sheds to Docks.'), 'a moved thread');
});

test('only the real meetings are held, however many others the list has', async () => {
  const written = { ...situations[0]!, key: 'written-one', source: 'written' as const };
  const result = await runCheck({ instance, models: fake().models, capReached: never, situations: [written, ...situations, { ...written, key: 'written-two' }] });
  assert.deepEqual(result.meetings.map((m) => m.situation.key), situations.filter((s) => s.source === 'real').map((s) => s.key));
});

test('each meeting is chaired by the Boss it is shown under', async () => {
  const result = await runCheck({ instance, models: fake().models, capReached: never });
  for (const m of result.meetings) for (const side of [m.old, m.new]) assert.equal(side.held && side.value?.payload?.['boss'], m.boss, m.situation.key);
});

test('a cap reached in the middle of a meeting stops its next call, and the meeting is not held', async () => {
  const m = fake();
  const result = await runCheck({ instance, models: m.models, capReached: () => m.calls.length >= 2 });
  assert.equal(m.calls.length, 2);
  assert.deepEqual(result.meetings[0]!.old, { held: false });
});

test('a meeting that fails whole says it failed', async () => {
  const m = fake({ fail: (r) => (r.duty === 'meeting' ? 'the line is down' : undefined) });
  const result = await runCheck({ instance, models: m.models, capReached: never });
  const side = result.meetings[0]!.new;
  assert.ok(side.held && side.error !== null, JSON.stringify(side));
  assert.ok(checkPage(result, instance).includes('Failed: '), 'on the page');
});

test('a part of a meeting that fails is shown, though the meeting goes on', async () => {
  const m = fake({ fail: (r) => (r.duty === 'meeting' && r.messages.length === 5 ? 'staff part refused' : undefined) });
  const page = checkPage(await runCheck({ instance, models: m.models, capReached: never }), instance);
  assert.match(page, /<h4>Parts that failed<\/h4><ul><li class="bad">staff: [^<]*staff part refused/);
});

test('a move\'s post is shown, and a bundle\'s parts are said in words like any move', () => {
  const situation = { ...situations[0]!, digest: { boards: { list: [{ id: BOARD, name: 'Sheds' }] } } };
  const move = { kind: 'createBoard', params: { name: 'Docks', premise: 'Boats.' }, line: 'Behold the docks.' };
  const held = { situation: 'x', boss: 'ontopic', status: 'ok', error: null, payload: { moves: [move], bundles: [{ name: 'Harbor', beat: null, parts: [{ kind: 'createBoard', params: { name: 'Piers', premise: 'Planks.' }, demand: { kind: 'postsOnBoard', params: { count: 5 } }, why: 'Boats need piers.' }] }] } };
  const side = { held: true as const, value: held, error: null };
  const page = checkPage({ meetings: [{ situation, facts: { machine: [], conferred: [], pitchBoards: [], careers: {} }, boss: 'ontopic', old: side, new: side }], posts: [] }, instance);
  assert.ok(page.includes('Posts: Behold the docks.'), 'the post');
  assert.ok(page.includes('Harbor') && page.includes('The Boss made a board named &quot;Piers&quot;. Its subject is: Planks.'), 'the part, in words');
  assert.ok(page.includes('Why: Boats need piers.') && page.includes('Demand: kind: postsOnBoard'), 'the part\'s reason and demand, as a move\'s');
  assert.ok(!page.includes('kind: createBoard'), 'not as raw fields');
});

test('a model id the settings do not name is left off the page too', async () => {
  const id = ['claude', 'zeta', '9'].join('-');
  const m = fake({ fail: (r) => (r.duty === 'meeting' ? undefined : `${id} is busy`) });
  const page = checkPage(await runCheck({ instance, models: m.models, capReached: never }), instance);
  assert.ok(page.includes('a model is busy') && !page.includes(id));
});

test('the page says what neither side is shown', () => {
  const page = checkPage({ meetings: [], posts: [] }, instance);
  for (const said of ['post&#39;s reactions and cards', 'public record', 'talking points', 'cards', 'notes', 'ruling', 'saved career', 'reactions to its posts', 'today&#39;s engine']) assert.ok(page.includes(said), said);
  // The meetings do show the cards played and the machine, so the page does not say they are left out; what the stand-in answers empty, it says.
  const meetings = page.slice(page.indexOf('The meetings leave out'), page.indexOf('</p>', page.indexOf('The meetings leave out')));
  assert.ok(!meetings.includes('card'), meetings);
  for (const said of ['season\'s plot', 'handoff', 'nomination', 'rules in force', 'groups', 'moods', 'last word']) assert.ok(meetings.includes(said.replace("'", '&#39;')), said);
});

const ran = (...sides: CheckResult['posts'][number]['old'][]): CheckResult => ({ meetings: [], posts: sides.map((side, i) => ({ key: `${i}`, staff: 'ontopic', about: 'x', old: side, new: side })) });
const WELL = { held: true as const, value: { words: 'w', trims: [] }, error: null };

test('the command fails when anything failed or was not held', () => {
  assert.equal(exitCode(ran(WELL)), 0);
  assert.equal(exitCode(ran(WELL, { held: true, value: null, error: 'no' })), 1);
  assert.equal(exitCode(ran(WELL, { held: false })), 1);
});

test('a paid mode with no key stops before anything is asked; a free one needs none', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'meetings-'));
  try {
    const run = async (argv: string[], env: Record<string, string>) => {
      let asked = 0;
      const said: string[] = [];
      const code = await main(argv, { env, out: dir, log: (line) => said.push(line), run: async () => { asked++; return ran({ held: false }); } });
      return { code, asked, said: said.join('\n') };
    };
    for (const argv of [['check'], ['check', '--fresh']]) {
      const no = await run(argv, {});
      assert.deepEqual([no.code, no.asked], [2, 0], argv.join(' '));
      assert.match(no.said, /ANTHROPIC_API_KEY/);
    }
    for (const [argv, env] of [[['check', '--stub'], {}], [['check', '--offline'], {}], [['check'], { ANTHROPIC_API_KEY: 'placeholder' }]] as const) {
      assert.deepEqual((await run([...argv], env)).asked, 1, argv.join(' '));
    }
    assert.equal((await run(['check', '--stub'], {})).code, 1, 'something not held');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
