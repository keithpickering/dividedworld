/**
 * The snapshot: the deployed board as a reader sees it (docs/plans/2026-12-21-effects-deck-plan.md, Task 6;
 * docs/plans/2026-12-05-effects-deck-design.md, section 3; docs/plans/2026-12-21-effects-deck-design.md, section 4).
 *
 * The owner runs it on their own machine, signed in as a reader account that holds no character, on an inbox of its
 * own:
 *
 *   node --experimental-strip-types tools/deck/snapshot.ts --url https://<project> --key <publishable key> \
 *     --email <reader address> --threads <id,…> --out <file>
 *
 * It reads through the app's own adapter (`createSupabaseApi`), with the same calls the screens make, so what it keeps
 * is what any reader receives under the server's own policies: there is no second list of what is public to drift
 * from them. It signs in by the code mailed to the reader, read from the terminal, so no token or password is asked
 * for, and it writes none down: the adapter's session lives in this process's memory and ends with it. It prints the
 * project's host before it reads, and never the key. A build session runs only its tests, on the fake.
 */
import { writeFileSync } from 'node:fs';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import type { Id, KayfaApi, ProfilePage, StaffProfile, ThreadPage, ThreadSummary } from '../../engine/ui/data/api.ts';

export interface SnapshotThread {
  readonly id: Id;
  /** `api.thread(id)`'s answer. */
  readonly thread: ThreadSummary;
  /** `api.threadPage(id, { page }, null, effectCards)` for every page from 1 to the thread's last, in order. */
  readonly pages: readonly ThreadPage[];
  /** `api.profilePage(c)` for each character that authored a post on those pages, keyed by character id. */
  readonly profiles: Readonly<Record<Id, ProfilePage | null>>;
  /** `api.staffProfile(s)` for each Mod Bot author, keyed by its staff key. */
  readonly staff: Readonly<Record<string, StaffProfile | null>>;
}

export interface DeckSnapshot {
  readonly format: 'kayfabb-deck-snapshot/1';
  /** When it was read, ISO 8601. */
  readonly at: string;
  readonly threads: readonly SnapshotThread[];
}

export const HOLDS_A_CHARACTER = 'this account holds a character; sign in as a reader who holds none';

/** The Acts a character writes in a thread's words: a post, and a spun thread's opening. */
const AUTHORED = new Set(['post', 'spin']);

/**
 * Reads each thread, whole, as the signed-in account sees it. It refuses, before any other read, an account that
 * holds a character: a player's reads mark their own masks, reactions and classes, which a reader's do not.
 */
export async function snapshot(api: KayfaApi, options: { readonly threads: readonly string[]; readonly effectCards: readonly string[] }): Promise<DeckSnapshot> {
  const mine = await api.myCharacters();
  if (mine.length > 0) throw new Error(HOLDS_A_CHARACTER);
  const at = new Date().toISOString();
  const threads: SnapshotThread[] = [];
  const perPage = (await api.settings()).postsPerPage;
  for (const id of options.threads) {
    const thread = await api.thread(id);
    if (thread === null) throw new Error(`no thread ${id} is readable here`);
    const last = Math.max(1, Math.ceil(thread.lastSeq / perPage));
    const pages: ThreadPage[] = [];
    for (let p = 1; p <= last; p++) {
      const page = await api.threadPage(id, { page: p }, null, options.effectCards);
      if (page === null) throw new Error(`page ${p} of thread ${id} could not be read`);
      pages.push(page);
    }
    const authors = new Set<Id>();
    for (const page of pages) {
      for (const act of [...page.acts, ...page.under.map((u) => u.act)]) {
        if (act.character !== null && AUTHORED.has(act.kind)) authors.add(act.character);
      }
    }
    const staffKeys = new Set<string>();
    for (const page of pages) {
      for (const person of page.people) {
        if (authors.has(person.character.id) && person.character.staff !== undefined) staffKeys.add(person.character.staff);
      }
    }
    const profiles: Record<Id, ProfilePage | null> = {};
    for (const c of authors) profiles[c] = await api.profilePage(c);
    const staff: Record<string, StaffProfile | null> = {};
    for (const s of staffKeys) staff[s] = await api.staffProfile(s);
    threads.push({ id, thread, pages, profiles, staff });
  }
  return { format: 'kayfabb-deck-snapshot/1', at, threads };
}

export interface RunDeps {
  /** Makes the adapter for a project; the command's own makes the app's (`createSupabaseApi`). */
  readonly makeApi: (url: string, key: string) => KayfaApi | Promise<KayfaApi>;
  /** Reads the mailed code from the person running the command. */
  readonly askCode: () => Promise<string>;
  readonly say: (line: string) => void;
  /** The cards whose effect states the pages carry (`thread_page`'s `effect_cards`). */
  readonly effectCards: readonly string[];
}

const FLAGS = ['url', 'key', 'email', 'threads', 'out'] as const;
const USAGE = 'usage: node --experimental-strip-types tools/deck/snapshot.ts --url https://<project> --key <publishable key> --email <reader address> --threads <id,…> --out <file>';

function parse(argv: readonly string[]): Record<(typeof FLAGS)[number], string> {
  const got: Partial<Record<string, string>> = {};
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i]!.replace(/^--/, '');
    if (!argv[i]!.startsWith('--') || !(FLAGS as readonly string[]).includes(name)) throw new Error(`unknown argument ${argv[i]}\n${USAGE}`);
    const value = argv[++i];
    if (value === undefined || value.startsWith('--')) throw new Error(`--${name} needs a value\n${USAGE}`);
    got[name] = value;
  }
  for (const f of FLAGS) if (!got[f]) throw new Error(`--${f} is missing\n${USAGE}`);
  return got as Record<(typeof FLAGS)[number], string>;
}

/** The command: sign in by code, read, write the file. */
export async function run(argv: readonly string[], deps: RunDeps): Promise<void> {
  const args = parse(argv);
  const threads = args.threads.split(',').map((t) => t.trim()).filter(Boolean);
  if (threads.length === 0) throw new Error(`--threads names no thread\n${USAGE}`);
  let host: string;
  try {
    host = new URL(args.url).host;
  } catch {
    throw new Error(`--url is not a URL: ${args.url}\n${USAGE}`);
  }
  deps.say(`Reading ${host} as ${args.email}.`);
  const api = await deps.makeApi(args.url, args.key);
  const asked = await api.requestCode(args.email, null, null);
  if (!asked.ok) throw new Error(`the code was not sent: ${asked.error}`);
  deps.say('A code was mailed to the reader.');
  const code = (await deps.askCode()).trim();
  const signed = await api.verifyCode(args.email, code);
  if (!signed.ok) throw new Error(`not signed in: ${signed.error}`);
  const shot = await snapshot(api, { threads, effectCards: deps.effectCards });
  writeFileSync(args.out, `${JSON.stringify(shot, null, 2)}\n`);
  deps.say(`Wrote ${shot.threads.length} thread(s) to ${args.out}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    await run(process.argv.slice(2), {
      makeApi: async (url, publishableKey) => {
        /*
         * The adapter's client keeps its session in Web Storage where the runtime has one (auth-js), which a newer
         * Node may give it on disk (`--localstorage-file`). Hidden, auth-js holds the session in memory, and it ends
         * with this process: the command writes no token down.
         */
        Object.defineProperty(globalThis, 'localStorage', { value: undefined, configurable: true });
        const { createSupabaseApi } = await import('../../web/src/data/supabase.ts');
        const { fallbackSettings } = await import('../../web/src/data/settings.ts');
        return createSupabaseApi({ url, publishableKey, settingsFallback: fallbackSettings });
      },
      askCode: () => rl.question('The code from the email: '),
      say: (line) => console.log(line),
      /*
       * Every card of the instance. The app passes the cards its UI draws an effect for (`effectCards(instanceUi)`,
       * engine/ui/cards/plays.ts), a list that lives in .tsx, which Node cannot load. `thread_page` uses the list only
       * to choose which plays' effect states it returns, so the whole roster carries every one the app's list would,
       * and a card added later is never missing from the snapshot.
       */
      effectCards: (await import('../../instances/divided-world/index.ts')).instance.cards.map((c) => c.key),
    });
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  } finally {
    rl.close();
  }
}
