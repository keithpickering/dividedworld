/**
 * engine/bbcode/visible.ts outerQuotes and bbcode_walk's `outer_quotes` (0689) are one rule in two languages: a few thousand made-up bodies, the same every run (a fixed seed), each with a random set of forged posts,
 * walked by both and compared. The fixtures (engine/bbcode/plain.fixtures.ts) spell out the cases; this looks for the ones nobody thought of.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { parse, type BbNode } from '../../../engine/bbcode/parse.ts';
import { outerQuotes } from '../../../engine/bbcode/visible.ts';

const url = process.env.KAYFABB_SCRATCH_URL!;
const IDS = ['0f8fad5b-d9cb-469f-a165-70867728950e', '6ba7b810-9dad-41d1-80b4-00c04fd430c8', '1a2b3c4d-1111-4222-8333-444455556666', 'aaaaaaaa-0000-4000-8000-00000000000a'];
const BODIES = 3000;

let seed = 689;
/** mulberry32: the same bodies on every run and machine. */
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
const id = () => { const a = pick(IDS); return random() < 0.2 ? a.toUpperCase() : a; };

const TAGS = ['b', 'i', 'u', 's', 'spoiler', 'ispoiler', 'center', 'color=red', 'size=3', 'url', 'url=https://a.example/x', 'list', 'code', 'noparse', 'quote', 'quote=Somebody', 'img', 'glow', 'marquee'];
const PIECES: ReadonlyArray<() => string> = [
  () => `[quote=${id()}]`,
  () => `[quote=${id()}]`,
  () => '[/quote]',
  () => '[/quote]',
  () => `[${pick(TAGS)}]`,
  () => `[/${pick(TAGS).split('=')[0]}]`,
  () => `[quote=${id()}]${pick(['w', 'some words', ''])}[/quote]`,
  () => pick(['word ', 'two words ', ' ', '\n', '[', ']', '[quote=', '[quote= ', '[*]', '[hr]', '=', '@', `@[Name](${IDS[0]})`, 'https://a.example/y ']),
  () => `[quote="${id()}" user=${IDS[1]}]`,
];

function body(): string {
  let s = '';
  // Some start at or near the nesting cap (16), so that quotes are cut.
  if (random() < 0.15) s += pick(['[b]', `[quote=${id()}]`, '[i]']).repeat(13 + Math.floor(random() * 5));
  const many = 1 + Math.floor(random() * 30);
  for (let k = 0; k < many; k++) s += pick(PIECES)();
  return s;
}

const cases = Array.from({ length: BODIES }, () => ({ body: body(), forged: random() < 0.3 ? IDS.filter(() => random() < 0.3) : [] }));

const has = (nodes: readonly BbNode[], want: (n: BbNode) => boolean): boolean => {
  const stack: BbNode[] = [...nodes];
  while (stack.length) {
    const n = stack.pop()!;
    if (want(n)) return true;
    if ('children' in n) stack.push(...n.children);
    if (n.type === 'list') for (const item of n.items) stack.push(...item);
  }
  return false;
};

test('outerQuotes and bbcode_walk\'s outer_quotes agree over made-up bodies', () => {
  const sql = `select jsonb_agg((select w.outer_quotes from bbcode_walk(c ->> 'body', null, array(select jsonb_array_elements_text(c -> 'forged'))::uuid[]) w) order by o)
    from jsonb_array_elements($cases$${JSON.stringify(cases)}$cases$::jsonb) with ordinality as x (c, o);`;
  const got: string[][] = JSON.parse(execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', url, '-f', '-'], { input: sql, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
  assert.equal(got.length, BODIES);
  let cut = 0;
  let forged = 0;
  let nested = 0;
  let several = 0;
  cases.forEach((c, i) => {
    const nodes = parse(c.body, undefined, new Set(c.forged));
    const want = outerQuotes(nodes);
    assert.deepEqual(got[i], want, `body ${i}, forged ${JSON.stringify(c.forged)}: ${JSON.stringify(c.body)}`);
    if (has(nodes, (n) => n.type === 'cut')) cut++;
    if (has(nodes, (n) => n.type === 'counterfeit' && n.act !== null)) forged++;
    if (has(nodes, (n) => n.type === 'quote' && has(n.children, (m) => m.type === 'quote' || m.type === 'cut'))) nested++;
    if (want.length >= 2) several++;
  });
  // The corpus really holds what this is here to compare.
  assert.ok(cut >= 50 && forged >= 50 && nested >= 200 && several >= 200, `cuts ${cut}, forged ${forged}, nested ${nested}, several ${several}`);
});
