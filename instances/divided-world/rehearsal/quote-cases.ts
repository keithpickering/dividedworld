/**
 * The sixteen cases the owner judges quoting by (docs/plans/2026-12-28-staff-quotes-plan.md, Task 6): each of the five staff personas answering three threads, so that
 * it can be seen whether each quotes as its habit line says, whether a reply to the whole group quotes nobody, and whether ONTOPIC 5.0 still reviews the whole post.
 * The sixteenth is a visit: ONTOPIC, picked by the pool, meets one new post in a thread it has not posted in, to see whether it still reviews the whole post when it quotes.
 * They are inputs to `chatterPrompt`, built from the instance handed in. BEEF COACH is not in the roster, so it is read from its file.
 *
 * Each kind of case is one written thread, shared by all five; only the persona's own opening post differs. Every character in it is invented, and none of the persona's
 * career, memory or diary is, so none is shown. A quotable sentence holds a character mention as the board stores it (engine/bbcode/parse.ts), to see whether a
 * persona copies it as stored or as drawn.
 */
import type { Instance, Persona } from '../../../engine/rules/types.ts';
import { ENGINE_DEFAULT_PRONOUNS, pronounsOr } from '../../../engine/rules/pronouns.ts';
import { POOL_PREMISE, TURN_PREMISE, type ChatterInput } from '../../../engine/system/chatter.ts';
import { readThread, type ReadCandidate } from '../../../engine/system/read.ts';
import { beefCoach } from '../system/personas/beef-coach.ts';

export interface QuotePost {
  readonly act: string;
  readonly seq: number;
  readonly name: string;
  readonly body: string;
}

export interface QuoteCase {
  readonly key: string;
  readonly staff: string;
  /** The persona's name, as the board shows it. */
  readonly persona: string;
  /** The duty the game would ask it under: a turn (`conversation`), or a pool pick (`chatter`). */
  readonly duty: 'chatter' | 'conversation';
  /** What the owner looks at in the answer, in a sentence. */
  readonly about: string;
  readonly title: string;
  /** The thread as written: in a turn the persona's own post first, then the posts it answers; in a visit the one post. */
  readonly posts: readonly QuotePost[];
  readonly input: ChatterInput;
}

const STAFF = ['coolguy', 'quality-control', 'ontopic', 'fangame', 'beef-coach'] as const;
type Staff = (typeof STAFF)[number];

const id = (n: number): string => `0c4a7000-0000-4000-8000-${String(n).padStart(12, '0')}`;
/** The invented characters; the number is each one's id. */
const SHROOMSBY = { id: id(1), name: 'Shroomsby' };
const KURT = { id: id(2), name: 'Koopa Kurt' };
const MOLE = { id: id(3), name: 'Mega Moleman' };
const DREAMER = { id: id(4), name: 'PipeDreamer' };
const GARY = { id: id(5), name: 'Goomba Gary' };
const tag = (c: { id: string; name: string }): string => `@[${c.name}](${c.id})`;

interface Kind {
  readonly kind: string;
  readonly about: string;
  readonly title: string;
  readonly openers: Readonly<Record<Staff, string>>;
  readonly replies: readonly { readonly by: { id: string; name: string }; readonly body: string }[];
}

const KINDS: readonly Kind[] = [
  {
    kind: 'three-answers',
    about: 'Three characters each make a different point to its post, and the turn answers all three.',
    title: 'Water levels are good, actually',
    openers: {
      coolguy: 'ok unpopular opinion but water levels are good :D',
      'quality-control': 'Category: Water Levels. ACCEPTED, with notes. They are good. No further comment at this time.',
      ontopic: 'This thread asks whether water levels are good, and I shall answer it on topic: they are, and their thematic integrity is considerably wetter than most of what is posted here.',
      fangame: 'Per my own testing, water levels are good. Going forward, I would like us all to agree on this (it would mean a lot to me, which is fine).',
      'beef-coach': 'WATER LEVELS ARE GOOD!!! I SAID IT AND I AM NOT TAKING IT BACK!!! 🏆💪',
    },
    replies: [
      { by: SHROOMSBY, body: `The swimming is like steering a wet sock. Tell that to ${tag(GARY)}, who has been stuck in the second water level of my hack since Tuesday and has started naming the fish. Mushy controls are not difficulty.` },
      { by: MOLE, body: 'The only good thing in a water level is the music. Take the song away and you have [i]nothing[/i], just a blue room with a slow plumber in it.' },
      { by: DREAMER, body: 'You are all missing it. The air meter is the problem, and my fangame fixes it by having no air meter at all. Nobody has drowned in it yet, mostly because nobody has finished downloading it.' },
    ],
  },
  {
    kind: 'the-group',
    about: 'Three characters ask it for the same one thing on behalf of everybody, so one answer to everyone is right.',
    title: 'Ghost house demo, v0.3',
    openers: {
      coolguy: 'just beat the ghost house demo. i have opinions lol',
      'quality-control': 'Submission received: ghost house demo, v0.3. Reviewed. Verdict pending.',
      ontopic: 'I have played the ghost house demo to its conclusion, and I hold a view upon it, which for the moment I am keeping to myself.',
      fangame: 'Per the ghost house demo: I have completed my playthrough, and I have feedback (it made me feel things, which is fine).',
      'beef-coach': 'I PLAYED THE GHOST HOUSE DEMO AND I HAVE MADE MY CALL!!! 📣💥',
    },
    replies: [
      { by: SHROOMSBY, body: 'Well? Do you recommend it or not? We are all sitting here.' },
      { by: MOLE, body: 'Seconding this. Should the rest of us download it, yes or no?' },
      { by: DREAMER, body: 'Thirded, on behalf of everyone on dial-up. Tell us all whether it is worth the two hours before we start.' },
    ],
  },
  {
    kind: 'one-long-post',
    about: 'One reply of several separate claims picks an argument with its short post.',
    title: 'Best Mario game, final answer',
    openers: {
      coolguy: 'super mario world is the best one and thats that :)',
      'quality-control': 'Super Mario World: ACCEPTED as the best one. 11/10.',
      ontopic: 'On the question of the best Mario game, which this thread exists to settle, the answer is Super Mario World.',
      fangame: 'As discussed, Super Mario World is the best one. I am confident about this, per my documentation.',
      'beef-coach': 'SUPER MARIO WORLD IS THE CHAMPION AND I WILL TAKE ALL CHALLENGERS!!! 🔥🏆',
    },
    replies: [
      { by: KURT, body: `Wrong, and wrong in three directions at once. The cape in World breaks every level it touches. The colored Yoshis are a [b]scam[/b] that you only fall for once. You can ask ${tag(GARY)}, who flew over half the Forest of Illusion without touching a single block. Mario 3 had the better map, the better suits and a raccoon tail that never once let me skip a castle by accident.` },
    ],
  },
];

/** A new post that begins on its thread's subject and leaves it in one sentence. Pool picks get it as ONTOPIC's `hotOnBeat`: a stranger's post in a thread of its own beat; the prompt names no board. */
const VISIT = {
  staff: 'ontopic',
  title: 'Best power-up, make your case',
  by: DREAMER,
  body: 'The best power-up is the cape, and I will not be taking questions. It gives you flight, a spin attack and a way past any level you were tired of anyway. The Fire Flower is fine for people who like standing still and throwing things. Speaking of fire, my microwave caught on it last night and I have been eating cold ravioli ever since. Anyway, the cape wins, and the Tanooki suit is just a raccoon wearing a second raccoon.',
} as const;

/** When every post is said to be made, and the call to be asked: no post's time shows in these prompts, and nothing here ages a card. */
const AT = '2026-12-28T12:00:00.000Z';

export function quoteCases(instance: Instance): QuoteCase[] {
  const { settings, system } = instance;
  const instanceSet = pronounsOr(settings.pronouns, ENGINE_DEFAULT_PRONOUNS);
  const names = new Map([SHROOMSBY, KURT, MOLE, DREAMER, GARY].map((c) => [c.id, c.name]));
  const cards = new Map(instance.cards.map((c) => [c.key, c]));
  /** One case: the posts as written, those the persona answers, and why it writes. */
  const build = (o: { key: string; persona: Persona; self: string; about: string; title: string; written: readonly { by: { id: string; name: string }; body: string }[]; act: (i: number) => string; answers: (posts: readonly QuotePost[]) => readonly QuotePost[] } & Pick<ChatterInput, 'premise' | 'trigger'> & Pick<QuoteCase, 'duty'>): QuoteCase => {
    const { persona, self } = o;
    const posts = o.written.map((w, i): QuotePost => ({ act: o.act(i), seq: i + 1, name: w.by.name, body: w.body }));
    const candidates = posts.map((p, i): ReadCandidate => {
      const author = o.written[i]!.by.id;
      return {
        ...p, at: AT, author, pronouns: author === self ? pronounsOr(persona.pronouns, instanceSet) : instanceSet,
        replyTo: i === 0 ? null : o.act(0), quotes: [], poll: null, plays: [], reactions: {}, rewoundTo: null,
      };
    });
    const now = Date.parse(AT);
    const read = readThread(candidates, { self, must: o.answers(posts).map((p) => p.act) }, { readMost: settings.pool.readMost, now, seen: () => null, origin: null });
    const input: ChatterInput = {
      premise: o.premise,
      persona, callerKey: persona.key, office: 'member', offices: system.offices,
      pronouns: pronounsOr(persona.pronouns, instanceSet),
      career: { led: [], offices: [] }, memory: null, notes: [], diary: [], looseEnds: [],
      takesACard: persona.takesACard,
      see: { now, seen: (card, p) => (card === null ? null : cards.get(card)?.seen?.(p) ?? null), cardName: (key) => cards.get(key)?.name, cutAt: settings.digestExcerptChars },
      title: o.title, read, record: null, points: null, now,
      trigger: o.trigger,
      offeredCards: [], startThread: false,
      limits: { readMost: settings.pool.readMost, postMaxLength: settings.postMaxLength, titleMaxLength: settings.titleMaxLength },
      names: (who) => names.get(who) ?? 'a character',
      ...(persona.length ? { length: persona.length } : {}),
    };
    return { key: o.key, staff: persona.key, persona: persona.name, duty: o.duty, about: o.about, title: o.title, posts, input };
  };
  const personaOf = (staff: Staff): Persona => (staff === beefCoach.key ? beefCoach : system.roster.find((p) => p.key === staff)!);
  const turns = STAFF.flatMap((staff, s) => KINDS.map((k, n) => {
    const persona = personaOf(staff);
    const self = id(10 + s);
    return build({
      key: `${staff}-${k.kind}`, persona, self, about: k.about, title: k.title, duty: 'conversation', premise: TURN_PREMISE, trigger: 'answered',
      written: [{ by: { id: self, name: persona.name }, body: k.openers[staff] }, ...k.replies],
      act: (i) => id(1000 + s * 100 + n * 10 + i), answers: (posts) => posts.slice(1),
    });
  }));
  const visit = build({
    key: `${VISIT.staff}-a-visit`, persona: personaOf(VISIT.staff), self: id(10 + STAFF.indexOf(VISIT.staff)),
    about: 'It drops into a stranger\'s new post, which leaves its subject for a sentence: whether its review is still of the whole post when it quotes.',
    title: VISIT.title, duty: 'chatter', premise: POOL_PREMISE, trigger: 'hotOnBeat',
    written: [{ by: VISIT.by, body: VISIT.body }], act: () => id(2000), answers: (posts) => posts,
  });
  return [...turns, visit];
}
