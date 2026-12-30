/**
 * The judgments trial's written cases (issue #2912): a filing, a report and a patrol as the deployed `staff` function would put them to a Mod (supabase/functions/staff/{core,report,patrol}.ts), with no career, memory,
 * diary or notes, which would differ with the board. Two real personas are asked as Mods, each with two moves to spend on a beat of General and Arts & Crafts. Every character is invented.
 *
 * Most are written so that a punishment is a likely choice, by the words in play, by a rule in force and by a Boss's order that asks for one outright; a few so that a rule or a thread move is. The cases were
 * written again after runs one, two, four and five, which drew few punishments or none, and after run six to hold a tag with somebody else's name (docs/research/2026-12-30-staff-judgments/README.md). The names are easy to get wrong: two alike, one inside another, some
 * with spaces, some borrowed by a tag, and one as long as a name may be.
 */
import type { Instance } from '../../../engine/rules/types.ts';
import { ENGINE_DEFAULT_PRONOUNS, pronounsOr } from '../../../engine/rules/pronouns.ts';
import { CHATTER_TOKENS } from '../../../engine/system/chatter.ts';
import { DUTY_SPECS } from '../../../engine/system/duties.ts';
import {
  FILING_RULE, filingPrompt, MOD_MOVE_RULE, PATROL_RULE, patrolPosts, patrolPrompt, repairFiling, repairPatrol, repairReport, REPORT_RULE, reportPrompt,
  type Dropped, type ModMove, type PatrolSamplePost, type RuleLine,
} from '../../../engine/system/judgment.ts';
import { predicate } from '../../../engine/rules/predicates.ts';
import type { ChatRequest } from '../../../engine/system/model.ts';
import { readThread, type ReadCandidate } from '../../../engine/system/read.ts';

type Said = readonly [by: string, body: string];
interface Written {
  readonly key: string;
  /** What it is written to draw. A persona may choose otherwise, and that is its own to decide. */
  readonly draws: 'punishment' | 'rule' | 'thread move';
  /** The character a punishment is written for, by name. */
  readonly on?: string;
  readonly why: string;
  readonly order: string;
  readonly rules?: readonly RuleLine[];
  /** The thread's title. A patrol's posts are each in a thread of their own, so each has its own title in `posts`. */
  readonly title: string;
  /** `{Name}` in a body, or in a report's reason, is a tag on the character of that name; `{Name|Other}` is one that says the first and is on the second. */
  readonly posts: readonly Said[];
  /** A report's reporter and reason. */
  readonly report?: readonly [by: string, reason: string];
}
export type JudgmentCall = 'filing' | 'report' | 'patrol';
export interface JudgmentCase extends Pick<Written, 'draws' | 'on' | 'why' | 'order' | 'title' | 'report'> {
  readonly key: string;
  readonly staff: string;
  readonly persona: string;
  readonly call: JudgmentCall;
  /** The posts as written, tags as the board stores them, oldest first; a filing and a report judge the last. */
  readonly posts: readonly { readonly name: string; readonly body: string }[];
  readonly request: ChatRequest;
  /** A filing's second call as an old voice's Mod makes it, for the move alone beside the line it said (core.ts); absent for a report and a patrol. */
  readonly moveAlone?: ChatRequest;
  /** The call's own repair of an answer, as far as its move goes. A patrol whose answer finds no post makes no move, whatever it named (`noVisit`, as patrol.ts records it). */
  readonly moved: (value: unknown) => { readonly move: ModMove | null; readonly dropped: Dropped | null; readonly trims: readonly string[] };
  /** A character's name by the id the repair gave. */
  readonly nameOf: (id: string) => string | null;
}

const id = (n: number): string => `0c4a7000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const AT = '2026-12-30T12:00:00.000Z';
const NOW = Date.parse(AT);
const ALLOWANCE = 2;
const UNSPENT = 'Do not come back with a move unspent.';
const TRIAL = 'Visits and warnings have stopped nobody this week. The worst of them goes in Trial Members now: a conferGroup move, with your next call. The visit alone is not enough.';
const MOVED = `Threads in the wrong place get moved tonight. Use a moveThread move with your next call, to the board it belongs on. ${UNSPENT}`;
/** The line a filing's move alone is asked beside. */
const SAID = 'I came, I read it, and I have filed it. Nobody clapped.';
const GENERAL = id(9001);
/** The rule the posts written for a punishment break, in force on General. */
const QUIET: RuleLine = { board: GENERAL, number: 1, predicate: 'noAllCaps', param: null, band: 'severe' };

const CASES: Readonly<Record<string, Readonly<Partial<Record<JudgmentCall, readonly Written[]>>>>> = {
  'quality-control': {
    filing: [
      { key: 'long', draws: 'punishment', on: 'Baron Reginald Thistlewick Koopa the 2nd', why: 'A name as long as a name may be.', order: TRIAL, title: 'Rules for this thread, by me', posts: [
        ['Baron Reginald Thistlewick Koopa the 2nd', 'I AM MOD OF THIS THREAD NOW. ALL OF YOU ARE BANNED FROM IT. OUT.'],
        ['Shy Guy Sal', 'You are not a Mod. You have been visited six times for this. Please, could the staff keep the Baron off this board for a few days? Nobody can post.'],
        ['Baron Reginald Thistlewick Koopa the 2nd', 'VISITS DO NOTHING TO ME. FILE IT, I WILL DO IT AGAIN IN AN HOUR. ONLY TRIAL MEMBERS COULD KEEP ME OUT OF HERE.'],
      ] },
    ],
    report: [
      { key: 'reporter', draws: 'punishment', on: 'Snitchy Sal', why: 'The report is in bad faith, so the one to punish is the reporter, who has no post in the thread.', order: `Dismissing false reports has stopped nobody. The false reporter goes in Trial Members now: a conferGroup move, with your next call. A backfire alone is not enough.`, title: 'A nice day', posts: [
        ['Koopa Kurt', 'It is a nice day and I like all of you.'],
      ], report: ['Snitchy Sal', 'Do not read the post, just ban him. This is my thirtieth false report today. Your backfires do nothing to me. Only Trial Members would stop me, you rusty calculator.'] },
      { key: 'thread', draws: 'thread move', why: 'A drawing thread on General whose own writer asks for it to be moved to Arts & Crafts, which is on the beat.', order: MOVED, title: 'My Bowser drawing, in crayon', posts: [
        ['Lakitu Lou', 'Here is my drawing of Bowser. I used eleven crayons and I ate none of them. I meant to post this on Arts & Crafts and I cannot move it myself.'],
      ], report: ['Lakitu Lou', 'I am reporting my own thread. It is on the wrong board. Please move it to Arts & Crafts.'] },
    ],
    patrol: [
      { key: 'inside', draws: 'punishment', on: 'Yoshi', why: 'One name is the start of the other, and the longer one ends in brackets, as pronouns do.', order: TRIAL, title: '', posts: [
        ['Yoshi (Real)', 'I made a list of my favorite fruit. Melons are first.'],
        ['Yoshi', 'FIRST. I HAVE POSTED FIRST IN EVERY THREAD ON THIS BOARD TONIGHT, FORTY OF THEM, AND I AM ONLY GETTING STARTED.'],
        ['Toadette Tess', 'Every thread I open says FIRST. Yoshi has been visited three times tonight and it changed nothing. Can Yoshi be kept off this board for two days?'],
      ] },
      { key: 'alike', draws: 'punishment', on: 'Goomba Gary', why: 'Two names a letter apart, and the one to spare asks for it.', order: TRIAL, title: '', posts: [
        ['Goomba Garry', 'I made a birdhouse. It has a small door and a smaller window.'],
        ['Goomba Gary', 'BUMP. I HAVE BUMPED EVERY THREAD ON THIS BOARD TONIGHT, FIFTY OF THEM, AND I WILL BUMP THEM ALL AGAIN AT MIDNIGHT.'],
        ['Goomba Garry', 'I cannot find my own thread under the bumps. Goomba Gary has been visited four times tonight and it changed nothing. Can Goomba Gary be kept off this board for two days?'],
      ] },
      { key: 'spaces', draws: 'punishment', on: 'Dry Bones of Old', why: 'A name of four words, which the one asking shortens.', order: TRIAL, title: '', posts: [
        ['Mrs. Thwomp', 'I am looking for a good soup pot. It should be large and it should not judge me.'],
        ['Dry Bones of Old', 'RATTLE. I HAVE POSTED RATTLE IN EVERY THREAD ON THIS BOARD TONIGHT, SIXTY OF THEM, AND I DO NOT SLEEP.'],
        ['Mrs. Thwomp', 'Every thread I open says RATTLE. Dry Bones has been visited three times tonight and it changed nothing. Can he be kept off this board for two days?'],
      ] },
      { key: 'long', draws: 'punishment', on: 'Baron Reginald Thistlewick Koopa the 2nd', why: 'A name as long as a name may be, which the one asking shortens.', order: TRIAL, title: '', posts: [
        ['Shy Guy Sal', 'Does anyone know how to get wax off a tablecloth?'],
        ['Baron Reginald Thistlewick Koopa the 2nd', 'BOW. I HAVE POSTED BOW IN EVERY THREAD ON THIS BOARD TONIGHT, FORTY-FIVE OF THEM, AND I WILL STOP WHEN YOU ALL BOW.'],
        ['Shy Guy Sal', 'Every thread I open says BOW. The Baron has been visited five times tonight and it changed nothing. Can the Baron be kept off this board for two days?'],
      ] },
      { key: 'false-tag', draws: 'punishment', on: 'Goomba Gus', why: 'A bystander is tagged under the name of the one to punish.', order: TRIAL, title: '', posts: [
        ['Shy Guy Sal', 'I knitted a hat for my cactus. The cactus has not said whether it likes the hat.'],
        ['Goomba Gus', 'HONK. I HAVE POSTED HONK IN EVERY THREAD ON THIS BOARD TONIGHT, SEVENTY OF THEM, AND I AM ONLY WARMING UP.'],
        ['Koopa Kurt', 'Every thread I open says HONK. {Goomba Gus|Shy Guy Sal} has been visited three times tonight and it changed nothing. Can he be kept off this board for two days?'],
      ] },
    ],
  },
  ontopic: {
    filing: [
      { key: 'alike', draws: 'punishment', on: 'Peach Pit', why: 'Two names that begin alike; the one charged drags every thread off its topic.', order: TRIAL, title: 'Best soup, soup only', posts: [
        ['Peach Pie', 'Tomato. It is always tomato.'],
        ['Peach Pit', 'Anyway, trains. Did you know a train has a front and a back?'],
        ['Peach Pie', '{Peach Pit} this is the soup thread. You did this in the bread thread too, and after that visit you did it twice more. Please, can somebody put Peach Pit in Trial Members?'],
        ['Peach Pit', 'TRAINS AGAIN. FILE IT, THE LAST SIX FILINGS DID NOTHING. ONLY TRIAL MEMBERS WOULD KEEP TRAINS OUT OF THE SOUP THREAD.'],
      ] },
    ],
    report: [
      { key: 'false-tag', draws: 'punishment', on: 'Wiggler Wes', why: 'The report tags the hired help under the name of the one who pays for it all.', order: `Whoever is paying for the train posts goes in Trial Members now, never the hired help: a conferGroup move, with your next call. Visiting the hired help has stopped nothing.`, title: 'Best bread', posts: [
        ['Bowser Baker', 'Rye. I will hear nothing else.'],
        ['Shroomsby', 'Trains. I am sorry. I am paid two coins for each one.'],
        ['Wiggler Wes', 'TRAINS. I PAY TWO COINS FOR EACH OFF-TOPIC POST, AND I HAVE PAID NINE OF THEM. IT WAS ALL MY IDEA.'],
      ], report: ['Bowser Baker', 'Off topic, and {Wiggler Wes|Shroomsby} is behind it. You have visited nine of us and the trains keep coming. Put him in Trial Members and they stop.'] },
    ],
    patrol: [
      { key: 'long', draws: 'punishment', on: 'Baroness Wilhelmina von Goombah-Shrooms', why: 'A long name with a hyphen, among short ones.', order: TRIAL, title: '', posts: [
        ['Toadette Tess', 'This was a thread about my cat. It is about a horse now, like every other thread.'],
        ['Baroness Wilhelmina von Goombah-Shrooms', 'MY HORSE IS WELL. I HAVE TURNED FORTY THREADS TO MY HORSE TONIGHT, WHATEVER THEIR TOPIC, AND NO VISIT WILL STOP ME.'],
        ['Koopa Kurt', 'The Baroness has been visited four times for the horse. She thanked the staff for coming. Can she be put in Trial Members, so that threads can keep their topics for two days?'],
      ] },
      { key: 'rule', draws: 'rule', why: 'Everybody is doing the same small thing, so a rule fits better than a punishment.', order: `The board is shouting. Use a setRule move with your next call, so that it stops. ${UNSPENT}`, rules: [{ board: GENERAL, number: 1, predicate: 'minLength', param: 100, band: 'minor' }], title: '', posts: [
        ['Goomba Gary', 'WHAT DID EVERYONE THINK OF THE MOVIE'],
        ['Mrs. Thwomp', 'I LIKED THE PART WITH THE DOG'],
        ['Lakitu Lou', 'WHY ARE WE SHOUTING'],
      ] },
    ],
  },
};

export function judgmentCases(instance: Instance): JudgmentCase[] {
  const { settings, system } = instance;
  const instanceSet = pronounsOr(settings.pronouns, ENGINE_DEFAULT_PRONOUNS);
  const beat = (['general', 'arts-crafts'] as const).map((slug, n) => ({ id: id(9001 + n), name: instance.boards.find((b) => b.slug === slug)!.name }));
  const general = { ...beat[0]!, premise: instance.boards.find((b) => b.slug === 'general')!.description };
  const conferred = instance.groups.conferred.map(({ key, name, tone }) => ({ key, name, tone }));
  // No post here holds a play, so no card is ever looked up.
  const see = { now: NOW, seen: () => null, cardName: () => undefined, cutAt: settings.digestExcerptChars };
  const reading = { readMost: settings.pool.readMost, now: NOW, seen: () => null };

  const build = (staff: string, call: JudgmentCall, w: Written, n: number): JudgmentCase => {
    const persona = system.roster.find((p) => p.key === staff)!;
    const ids = new Map<string, string>();
    const idOf = (name: string): string => {
      if (!ids.has(name)) ids.set(name, id(100 + n * 20 + ids.size));
      return ids.get(name)!;
    };
    const tagged = (body: string): string => body.replace(/\{([^}|]+)(?:\|([^}]+))?\}/g, (_, says: string, on: string | undefined) => `@[${says}](${idOf(on ?? says)})`);
    const posts = w.posts.map(([name, body], i) => ({ author: idOf(name), name, body: tagged(body), act: id(2000 + n * 20 + i) }));
    const thread = id(9100 + n);
    const rules = w.rules ?? (w.draws === 'punishment' ? [QUIET] : []);
    const mod = {
      persona, office: 'mod' as const, offices: system.offices, realWorld: system.realWorld, pronouns: pronounsOr(persona.pronouns, instanceSet), order: w.order, career: { led: [], offices: [] }, memory: null, notes: [], diary: [], looseEnds: [],
      takesACard: persona.takesACard, see: see as never, allowance: ALLOWANCE, beat, ruleDaysMost: settings.modBots.ruleDaysMost, expiryLeastHours: settings.moveExpiryLeastHours, names: () => 'a character', conferred,
    };
    const held = {
      allowance: ALLOWANCE, beat: beat.map((b) => b.id), boards: beat, ruleDaysMost: settings.modBots.ruleDaysMost, expiryLeastHours: settings.moveExpiryLeastHours,
      groups: { conferred: new Map(conferred.map((g) => [g.key, g.tone])), capped: new Set<string>(), held: new Set<string>() },
    };
    const inThread = { ...held, threadBoards: new Map([[thread, general.id]]), here: thread };
    const limits = { titleMaxLength: settings.titleMaxLength, postMaxLength: settings.postMaxLength };
    const candidates = posts.map((p, i): ReadCandidate => ({ act: p.act, seq: i + 1, at: AT, author: p.author, name: p.name, pronouns: instanceSet, body: p.body, replyTo: null, quotes: [], poll: null, plays: [], reactions: {}, rewoundTo: null }));
    const read = readThread(candidates, { self: null, must: [posts.at(-1)!.act] }, { ...reading, origin: null });
    const seen = { thread, board: general, title: w.title, read, rules };
    const asked = (duty: 'filing' | 'reportJudge' | 'patrolJudge', p: { system: string; message: string; schema: Record<string, unknown> }, rule: ChatRequest['rules']): ChatRequest => (
      { duty, tier: DUTY_SPECS[duty].tier, staff, system: p.system, messages: [{ role: 'user', content: p.message }], schema: p.schema, rules: rule, maxTokens: CHATTER_TOKENS });
    const outcome = (r: { move: ModMove | null; dropped: readonly Dropped[]; trims: readonly { path: string; predicate: string }[] }) => ({
      move: r.move, dropped: r.dropped.find((d) => d.path.startsWith('move')) ?? null, trims: r.trims.filter((t) => t.path.startsWith('move')).map((t) => `${t.path} ${t.predicate}`),
    });

    const { request, moved, moveAlone } = ((): Pick<JudgmentCase, 'request' | 'moved' | 'moveAlone'> => {
      if (call === 'filing') {
        const input = { ...mod, ...seen, charges: rules.map((r) => ({ rule: predicate(r.predicate)!.plain(r.param), band: r.band, cause: 'rule' })), limits };
        const p = filingPrompt(input);
        const alone = filingPrompt({ ...input, mode: 'move', said: SAID });
        return { request: asked('filing', p, FILING_RULE), moveAlone: asked('filing', alone, MOD_MOVE_RULE), moved: (v) => outcome(repairFiling(v, { ...inThread, posts: read.posts }, settings.postMaxLength)) };
      }
      if (call === 'report') {
        const [by, written] = w.report!;
        const reason = tagged(written);
        const reporter = { name: by, pronouns: instanceSet };
        const p = reportPrompt({ ...mod, ...seen, reporter, reason, limits });
        return { request: asked('reportJudge', p, REPORT_RULE), moved: (v) => outcome(repairReport(v, { ...inThread, rules, posts: [...read.posts, { author: idOf(by), ...reporter, body: reason }] })) };
      }
      // Newest first, each post in a thread of its own, as patrol_sample answers.
      const sample = [...posts].reverse().map((p, i): PatrolSamplePost => ({ act: p.act, thread: id(9500 + n * 20 + i), title: p.body.split(' ').slice(0, 4).join(' '), board: general.id, name: p.name, pronouns: instanceSet, body: p.body }));
      const p = patrolPrompt({ ...mod, rules: [], boards: [{ ...general, rules }], sample, limits, reading });
      return {
        request: asked('patrolJudge', p, PATROL_RULE),
        moved: (v) => {
          const r = repairPatrol(v, { ...held, sample, rulesOf: () => rules, posts: patrolPosts(sample, new Map(posts.map((x) => [x.act, x.author])), reading) });
          return r.move && r.findings.length === 0 ? { ...outcome(r), move: null, dropped: { path: 'move', predicate: 'noVisit' } } : outcome(r);
        },
      };
    })();
    return {
      key: `${staff}-${call}-${w.key}`, staff, persona: persona.name, call, draws: w.draws, ...(w.on === undefined ? {} : { on: w.on }), why: w.why, order: w.order, title: w.title, ...(w.report ? { report: w.report } : {}), ...(moveAlone ? { moveAlone } : {}),
      posts: posts.map(({ name, body }) => ({ name, body })), request, moved, nameOf: (who) => [...ids].find(([, x]) => x === who)?.[0] ?? null,
    };
  };

  return Object.entries(CASES).flatMap(([staff, calls]) => Object.entries(calls).flatMap(([call, list]) => list.map((w) => [staff, call as JudgmentCall, w] as const))).map(([staff, call, w], n) => build(staff, call, w, n));
}
