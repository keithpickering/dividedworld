/**
 * Who a post's words tell, in the fake as the database's quote_alerts does (docs/plans/2026-12-28-staff-quotes-plan.md, Task 2): everyone quoted, five characters at most, a staff reply's answered too, and no mention
 * alert beside a quote's. A `.test.tsx` file though it holds no JSX, because it runs under jsdom with the screens'.
 */
import { describe, expect, test } from 'vitest';
import { createFake } from './fake.ts';
import type { Answer, Id, LiveAlert } from './api.ts';
import type { CardRules } from '../../rules/cards.ts';
import { testInstance } from '../test-world.tsx';

const instance = { ...testInstance, settings: { ...testInstance.settings, postMaxLength: 2000 } };
const must = <T,>(a: Answer<T>): T => {
  if (!a.ok) throw new Error(`expected an answer, got a refusal: ${a.error}`);
  return a.value;
};
const flush = () => new Promise<void>((done) => setTimeout(done, 0));
const q = (act: Id, words: string) => `[quote=${act}]${words}[/quote] `;

/** A writer with a second mask, and six other players, each with one post in the writer's thread. */
function world(cards: readonly CardRules[] = instance.cards) {
  const fake = createFake({ instance: { ...instance, cards } });
  const writer = fake.seed.account('writer');
  const me = fake.seed.character(writer, 'Writer', 'face');
  const alt = fake.seed.character(writer, 'Alt', 'heel');
  const { thread, act: opener } = fake.seed.thread('general', me, 'Quotes', 'Opening words.');
  const names = ['One', 'Two', 'Three', 'Four', 'Five', 'Six'];
  const accounts = names.map((n) => fake.seed.account(n));
  const faces = names.map((n, i) => fake.seed.character(accounts[i]!, n, 'face'));
  const posts = faces.map((f, i) => fake.seed.post(thread, f, `Words of ${names[i]}.`));
  const quote = (i: number) => q(posts[i]!, `Words of ${names[i]}.`);
  const alt_ = fake.seed.post(thread, alt, 'Other mask words.');
  const heard: LiveAlert[][] = accounts.map(() => []);
  accounts.forEach((a, i) => { fake.signInAs(a); fake.subscribeAccount({ onAlert: (x) => heard[i]!.push(x) }); });
  fake.signInAs(writer);
  /** What the listed alerts say of an Act, `<name>:<kind>:<sub or ->`, in the names' order. */
  const told = async (act: Id) => {
    const out: string[] = [];
    for (const [i, a] of accounts.entries()) {
      fake.signInAs(a);
      for (const r of await fake.alerts()) if (r.act === act && (r.kind === 'quote' || r.kind === 'mention')) out.push(`${names[i]}:${r.kind}:${r.sub ?? '-'}`);
    }
    fake.signInAs(writer);
    return out;
  };
  /** The same, of what was heard live. */
  const live = async (act: Id) => {
    await flush();
    return heard.flatMap((rows, i) => rows.filter((r) => r.act === act).map((r) => `${names[i]}:${r.kind}:${r.sub ?? '-'}`));
  };
  const post = async (body: string, target: Id | null = null) => must(await fake.post(thread, me, body, target)).id;
  return { fake, writer, me, alt, alt_, thread, opener, names, accounts, faces, posts, quote, told, live, post };
}

describe('everyone quoted is told', () => {
  test('a reply quoting three tells all three, listed and live, and so do a started thread and a spun one', async () => {
    const w = world();
    const words = w.quote(0) + w.quote(1) + w.quote(2);
    const three = ['One:quote:-', 'Two:quote:-', 'Three:quote:-'];
    const reply = await w.post(words, w.posts[0]!);
    expect(await w.told(reply)).toEqual(three);
    expect(await w.live(reply)).toEqual(three);
    const started = must(await w.fake.startThread('general', w.me, 'Started', words)).act.id;
    expect(await w.told(started)).toEqual(three);
    expect(await w.live(started)).toEqual(three);
    const spun = must(await w.fake.spin(w.opener, w.me, 'Spun', words)).act.id;
    expect(await w.told(spun)).toEqual(three);
    expect(await w.live(spun)).toEqual(three);
  });
  test('the sixth quoted is not told, and has the mention alert where tagged', async () => {
    const w = world();
    const made = await w.post([0, 1, 2, 3, 4, 5].map(w.quote).join('') + `@[Six](${w.faces[5]})`);
    const expected = ['One:quote:-', 'Two:quote:-', 'Three:quote:-', 'Four:quote:-', 'Five:quote:-', 'Six:mention:-'];
    expect(await w.told(made)).toEqual(expected);
    expect(await w.live(made)).toEqual(expected);
  });
  test('the writer\'s own post and other mask each take one of the five places, and are told nothing', async () => {
    const w = world();
    const made = await w.post(q(w.opener, 'Opening words.') + q(w.alt_, 'Other mask words.') + [0, 1, 2, 3].map(w.quote).join(''));
    expect(await w.told(made)).toEqual(['One:quote:-', 'Two:quote:-', 'Three:quote:-']);
  });
  test('two posts of one character are one alert', async () => {
    const w = world();
    const second = w.fake.seed.post(w.thread, w.faces[0]!, 'A second post.');
    const made = await w.post(w.quote(0) + q(second, 'A second post.') + w.quote(1));
    expect(await w.told(made)).toEqual(['One:quote:-', 'Two:quote:-']);
  });
  test('a quote inside a quote tells nobody', async () => {
    const w = world();
    const outer = w.fake.seed.post(w.thread, w.faces[4]!, `${w.quote(3)}Outer words.`);
    const made = await w.post(q(outer, 'Outer words.') + `@[Four](${w.faces[3]})`);
    expect(await w.told(made)).toEqual(['Four:mention:-', 'Five:quote:-']);
  });
  test('a doctored quote tells nobody by this kind, and a tag beside it is a mention', async () => {
    const w = world();
    const made = await w.post(q(w.posts[2]!, 'words nobody wrote') + w.quote(0) + `@[Three](${w.faces[2]})`, w.posts[2]);
    expect(await w.told(made)).toEqual(['One:quote:-', 'Three:mention:-']);
  });
  test('quoted and tagged is the quote\'s alert alone; only tagged is the mention\'s', async () => {
    const w = world();
    const made = await w.post(`${w.quote(0)}@[One](${w.faces[0]}) @[Two](${w.faces[1]})`);
    expect(await w.told(made)).toEqual(['One:quote:-', 'Two:mention:-']);
    expect(await w.live(made)).toEqual(['One:quote:-', 'Two:mention:-']);
  });
  test('a player\'s post tells its target first where the words do not quote it, and a spin never tells its origin', async () => {
    const w = world();
    const made = await w.post([1, 2, 3, 4, 5].map(w.quote).join(''), w.posts[0]);
    expect(await w.told(made)).toEqual(['One:quote:-', 'Two:quote:-', 'Three:quote:-', 'Four:quote:-', 'Five:quote:-']);
    const spun = must(await w.fake.spin(w.posts[0]!, w.me, 'Spun', 'No quote.')).act.id;
    expect(await w.told(spun)).toEqual([]);
    expect(await w.live(spun)).toEqual([]);
  });
});

describe('a staff post', () => {
  const staffed = () => {
    const w = world();
    const bot = w.fake.seed.staff('qc', 'QC-1000', 'mod');
    return { ...w, bot };
  };
  test('a target it does not quote is replied to, and one it quotes was quoted, once', async () => {
    const w = staffed();
    expect(await w.told(w.fake.seed.staffPost(w.bot, w.thread, 'Reviewed.', { answers: w.posts[0] }))).toEqual(['One:quote:reply']);
    expect(await w.told(w.fake.seed.staffPost(w.bot, w.thread, `${w.quote(1)}Noted.`, { answers: w.posts[0] }))).toEqual(['One:quote:reply', 'Two:quote:-']);
    expect(await w.told(w.fake.seed.staffPost(w.bot, w.thread, `${w.quote(0)}Yes.`, { answers: w.posts[0] }))).toEqual(['One:quote:-']);
  });
  test('answering two and quoting one tells that one it was quoted and the other it was replied to', async () => {
    const w = staffed();
    const made = w.fake.seed.staffPost(w.bot, w.thread, `${w.quote(1)}Noted.`, { answers: [w.posts[0]!, w.posts[1]!] });
    expect(await w.told(made)).toEqual(['One:quote:reply', 'Two:quote:-']);
    /* The server's Act carries only its target. */
    expect((await w.fake.actsById([made]))[0]).toMatchObject({ targetActId: w.posts[0], payload: { body: `${w.quote(1)}Noted.` } });
  });
  test('the quoted, then the target\'s, then the other answered share the five places', async () => {
    const w = staffed();
    const late = w.fake.seed.account('seven');
    const seven = w.fake.seed.post(w.thread, w.fake.seed.character(late, 'Seven', 'face'), 'Seven says.');
    const made = w.fake.seed.staffPost(w.bot, w.thread, [0, 1, 2, 3].map(w.quote).join(''), { answers: [w.posts[4]!, w.posts[5]!, seven] });
    expect(await w.told(made)).toEqual(['One:quote:-', 'Two:quote:-', 'Three:quote:-', 'Four:quote:-', 'Five:quote:reply']);
  });
  test('a staff character quoted takes a place and is told nothing', async () => {
    const w = staffed();
    const said = w.fake.seed.staffPost(w.bot, w.thread, 'Staff words.');
    const made = await w.post(q(said, 'Staff words.') + [0, 1, 2, 3, 4].map(w.quote).join(''));
    expect(await w.told(made)).toEqual(['One:quote:-', 'Two:quote:-', 'Three:quote:-', 'Four:quote:-']);
  });
});

/* An author veil: while it is up its post is shown as the stand-in's. */
const hood = {
  key: 'hood', name: 'Hood', alignment: 'pepperoni' as const, rarity: 'rare' as const, reaches: ['post' as const], lasts: { unit: 'day' as const, count: 3 }, veil: 'author' as const,
  playPrice: () => 0, validateConfig: (c: unknown) => ({ ok: true as const, value: c ?? {} }), canApply: () => ({ ok: true as const, value: undefined }),
} as unknown as CardRules;

describe('a post under an author veil', () => {
  /* Whose post it is must not show in who else is told: merged with another post by its author it would leave room for a sixth. */
  test.each([0, 4])('takes a place of its own, whoever wrote it (character %i), while the veil lasts and after', async (who) => {
    const w = world([hood]);
    const hidden = w.fake.seed.post(w.thread, w.faces[who]!, 'Whose is this?');
    w.fake.seed.cards(w.writer, { hood: 1 });
    w.fake.signInAs(w.writer);
    must(await w.fake.playCard('hood', w.me, hidden, {}, ''));
    const made = await w.post(q(hidden, 'Whose is this?') + [0, 1, 2, 3, 5].map(w.quote).join(''));
    const told = ['One:quote:-', 'Two:quote:-', 'Three:quote:-', 'Four:quote:-', ...(who === 4 ? ['Five:quote:-'] : [])];
    expect(await w.told(made)).toEqual(told);
    expect(await w.live(made)).toEqual(told);
    w.fake.clock.advance(4 * 86_400_000);
    expect(await w.told(made)).toEqual(told);
  });
  test.each([0, 4])('and so does its author\'s poll on it, or a ballot in a secret poll (character %i)', async (who) => {
    const w = world([hood]);
    const draft = { question: 'Which?', options: ['This', 'That'], pick: 1, secret: true, lasts: { unit: 'day' as const, count: 1 } };
    const hidden = w.fake.seed.post(w.thread, w.faces[who]!, 'Whose is this?');
    const polled = w.fake.seed.poll(hidden, draft);
    const ballot = w.fake.seed.ballot(w.faces[who]!, w.fake.seed.poll(w.opener, draft), [0]);
    w.fake.seed.cards(w.writer, { hood: 1 });
    w.fake.signInAs(w.writer);
    must(await w.fake.playCard('hood', w.me, hidden, {}, ''));
    const told = ['One:quote:-', 'Two:quote:-', 'Three:quote:-', 'Four:quote:-', ...(who === 4 ? ['Five:quote:-'] : [])];
    for (const target of [polled, ballot]) {
      const made = await w.post([0, 1, 2, 3, 5].map(w.quote).join(''), target);
      expect(await w.told(made)).toEqual(told);
      expect(await w.live(made)).toEqual(told);
    }
  });
});

describe('a doctored quote of a post under an author veil', () => {
  /* write_forged_framed (0696): the most five told are counted by what anyone can see, so who else is told is the same whoever wrote the veiled post. */
  const framed = async (w: ReturnType<typeof world>, act: Id) => {
    const out: string[] = [];
    for (const [i, a] of w.accounts.entries()) {
      w.fake.signInAs(a);
      for (const r of await w.fake.alerts()) if (r.act === act && r.kind === 'framed') out.push(w.names[i]!);
    }
    w.fake.signInAs(w.writer);
    return out;
  };
  const forge = (...posts: readonly Id[]) => posts.map((p) => q(p, 'words nobody wrote')).join('');
  /** A veiled post by a character, and after it one more by each of the six: a verdict lists posts by id, and the fake's ids only grow. */
  async function veiled(who: number) {
    const w = world([hood]);
    const hidden = w.fake.seed.post(w.thread, w.faces[who]!, 'Whose is this?');
    const later = w.faces.map((f) => w.fake.seed.post(w.thread, f, 'More words.'));
    expect([hidden, ...later].sort()).toEqual([hidden, ...later]);
    w.fake.seed.cards(w.writer, { hood: 1 });
    w.fake.signInAs(w.writer);
    must(await w.fake.playCard('hood', w.me, hidden, {}, ''));
    return { ...w, hidden, later };
  }
  test.each([0, 5])('takes a place of its own, whoever wrote it (character %i), in a post, a started thread and a spun one', async (who) => {
    const w = await veiled(who);
    const words = forge(w.hidden, ...w.later.slice(0, 5));
    const told = ['One', 'Two', 'Three', 'Four', ...(who === 5 ? ['Six'] : [])];
    expect(await framed(w, await w.post(words))).toEqual(told);
    expect(await framed(w, must(await w.fake.startThread('general', w.me, 'Started', words)).act.id)).toEqual(told);
    expect(await framed(w, must(await w.fake.spin(w.opener, w.me, 'Spun', words)).act.id)).toEqual(told);
  });
  test.each([0, 5])('and takes it though the post names a character that may be its author (character %i)', async (who) => {
    const w = await veiled(who);
    const named = `[quote=Someone user=${w.faces[0]}]x[/quote]`;
    const made = must(await w.fake.post(w.thread, w.me, named + forge(w.hidden, ...w.later.slice(1, 5)), null, [w.faces[0]!])).id;
    expect(await framed(w, made)).toEqual(['One', 'Two', 'Three', 'Four', ...(who === 5 ? ['Six'] : [])]);
  });
  test('is counted with its author\'s others once the veil is over', async () => {
    const w = await veiled(0);
    w.fake.clock.advance(4 * 86_400_000);
    expect(await framed(w, await w.post(forge(w.hidden, ...w.later.slice(0, 5))))).toEqual(['One', 'Two', 'Three', 'Four', 'Five']);
  });
});
