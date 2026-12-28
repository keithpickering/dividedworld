/**
 * The film's world of real posts (docs/plans/2026-12-23-deck-real-posts-plan.md, Task 1; docs/plans/2026-12-23-deck-real-posts-design.md, section 3):
 *
 *   node --experimental-strip-types tools/deck/real-world.ts [--check | --list]
 *
 * It seeds the in-memory backend with instances/divided-world/ui/deck/real-posts.json and reads it back with the film's own snapshot
 * (./snapshot.ts), signed in as a reader who holds no character, so world.json is in the format the deck's stage reads and no one types it.
 * With no flag it writes world.json; `--check` exits 1, naming what differs, when world.json is not what it would write; `--list` prints each
 * post as `key#n  <act id>  <author>: <first words>`, for filling the run sheet from the design's names.
 *
 * The same posts give the same bytes on every day and machine: the backend's ids count up, its clock is held at one instant, and the snapshot's
 * own `at` (the moment it was read) is that instant too. The characters' pictures are not in the file, since plain Node cannot load them: the
 * stage gives them by name (../../instances/divided-world/ui/deck/pictures.ts). The Wiggler sheet's placeholder is kept for the same reason.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createFake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { snapshot, type DeckSnapshot } from './snapshot.ts';

export interface RealThread {
  readonly key: string;
  readonly board: string;
  readonly title: string;
  readonly posts: readonly { readonly by: string; readonly body: string; readonly at: string }[];
}

const DECK = new URL('../../instances/divided-world/ui/deck/', import.meta.url);
export const WORLD = new URL('world.json', DECK);
export const POSTS = new URL('real-posts.json', DECK);

/** When the world was read, and the backend's clock: the day the owner chose the posts, after every one of them. */
const AT = '2026-12-23T00:00:00.000Z';
/** When each character was made: before the first post. */
const JOINED = '2026-11-01T00:00:00.000Z';

export async function realWorld(posts: readonly RealThread[]): Promise<DeckSnapshot> {
  /* The owner's instance has boards the code does not ship with (made in play): they are made here under their own names. */
  const shipped = instance.boards.map((b) => b.name);
  const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const made = [...new Set(posts.map((t) => t.board))].filter((n) => !shipped.includes(n)).map((name) => ({ slug: slug(name), name, description: name }));
  const boards = [...instance.boards, ...made];
  const fake = createFake({ instance: { ...instance, boards }, now: () => Date.parse(AT) });

  /* One player holds every character, with a class that is never revealed: only the words are the owner's to publish. */
  const account = fake.seed.account('deck-real-characters');
  const characters = new Map<string, string>();
  const character = (name: string) => {
    let id = characters.get(name);
    if (id === undefined) {
      id = fake.seed.character(account, name, 'jabroni', { at: Date.parse(JOINED) });
      characters.set(name, id);
    }
    return id;
  };

  const threads: string[] = [];
  for (const t of posts) {
    const board = boards.find((b) => b.name === t.board)!.slug;
    const ids: string[] = [];
    let thread = '';
    for (const p of t.posts) {
      const body = p.body.replace(/\[quote=#(\d+)\]/g, (_, n: string) => {
        const id = ids[Number(n) - 1];
        if (id === undefined) throw new Error(`"${t.title}" quotes #${n}, which is not an earlier post of it`);
        return `[quote=${id}]`;
      });
      const at = Date.parse(p.at);
      if (thread === '') {
        const opened = fake.seed.thread(board, character(p.by), t.title, body, { at });
        thread = opened.thread;
        ids.push(opened.act);
        threads.push(thread);
      } else ids.push(fake.seed.post(thread, character(p.by), body, { at }));
    }
  }

  fake.signInAs(fake.seed.account('deck-real-reader'));
  const shot = await snapshot(fake, { threads, effectCards: instance.cards.map((c) => c.key) });
  /* The ids get a sequence of their own (the variant nibble a000): the sample's come from the same counter, and a run-sheet entry that forgot its `world` would name another post there. */
  const own = JSON.parse(JSON.stringify(shot).replaceAll('00000000-0000-4000-8000-', '00000000-0000-4000-a000-')) as DeckSnapshot;
  return { ...own, at: AT };
}

/** The file's text, laid out as world.sample.json is. */
export const textOf = (shot: DeckSnapshot): string => `${JSON.stringify(shot, null, 1)}\n`;

const MOST = 10;

/** What differs between the file there is and the one that would be written, a line each (at most ten); none when they are the same bytes. */
export function differences(have: string, want: string): string[] {
  if (have === want) return [];
  let had: unknown;
  try { had = JSON.parse(have); } catch { return ['world.json is not JSON']; }
  const out: string[] = [];
  const said = (v: unknown) => (v === undefined ? 'nothing' : JSON.stringify(v).slice(0, 120));
  const walk = (a: unknown, b: unknown, path: string) => {
    if (out.length >= MOST) return;
    if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
        walk((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], Array.isArray(b) ? `${path}[${k}]` : path === '' ? k : `${path}.${k}`);
      }
    } else if (a !== b) out.push(`${path}: world.json has ${said(a)}, the posts give ${said(b)}`);
  };
  walk(had, JSON.parse(want), '');
  return out.length > 0 ? out : ['the same values in other bytes: world.json was laid out by hand'];
}

/** Each post as `key#n  <act id>  <author>: <first words>`, in the posts' order. */
export function listing(shot: DeckSnapshot, posts: readonly RealThread[]): string[] {
  return shot.threads.flatMap((thread, i) => thread.pages.flatMap((page) => page.acts).map((act) => {
    const post = posts[i]!.posts[act.seq! - 1]!;
    const words = post.body.split(/\s+/);
    return `${posts[i]!.key}#${act.seq}  ${act.id}  ${post.by}: ${words.slice(0, 10).join(' ')}${words.length > 10 ? ' …' : ''}`;
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args[0] !== undefined && args[0] !== '--check' && args[0] !== '--list')) {
    console.error('usage: node --experimental-strip-types tools/deck/real-world.ts [--check | --list]');
    process.exit(2);
  }
  const posts = JSON.parse(readFileSync(POSTS, 'utf8')) as RealThread[];
  const shot = await realWorld(posts);
  if (args[0] === '--list') console.log(listing(shot, posts).join('\n'));
  else if (args[0] === '--check') {
    const off = differences(readFileSync(WORLD, 'utf8'), textOf(shot));
    if (off.length > 0) {
      console.error(`world.json is not what real-posts.json gives:\n${off.join('\n')}`);
      process.exitCode = 1;
    } else console.log('world.json is what real-posts.json gives');
  } else {
    writeFileSync(WORLD, textOf(shot));
    console.log(`Wrote ${shot.threads.length} threads to world.json.`);
  }
}
