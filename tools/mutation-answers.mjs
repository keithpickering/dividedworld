/**
 * The check's answers, with no run: the PR description's `## Equivalent mutants` lines, and the answer for a saved result.
 *
 * tools/check-mutants.mjs writes `{ version: 1, head, sample, survivors }` (its `survivorsOut`) when it ends with no
 * problem, and the mutation workflow keeps it as an artifact named for the head. A description edit that only changes the
 * answers is then judged here, from that file, in seconds: `recheck` reads the saved survivors against the new answers.
 * This file imports only Node's own modules, so the answers run needs no `npm ci`.
 *
 *   node tools/mutation-answers.mjs --saved <file> --answers <file> --head <sha>
 *
 * logs the lines tools/check-mutants.mjs logs for survivors, stale answers and problems, and exits 0 when ok, else 1 (2 for
 * a bad command line or an unreadable file).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HEADING = '## Equivalent mutants';

/**
 * The `path:line:column mutator: reason` lines under `## Equivalent mutants` in a PR description, up to the next heading. Blank
 * lines, HTML comments and a bullet's `- ` or `* ` are skipped or stripped; any other line without a reason is refused.
 * @param {string} text
 * @returns {Map<string, string>} `path:line:column mutator` to its reason
 */
export function answers(text) {
  const out = new Map();
  let inside = false;
  for (const raw of text.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (/^#{1,6}\s/.test(line)) { inside = line === HEADING; continue; }
    if (!inside || !line) continue;
    const m = /^(?:[-*]\s+)?`?(.+?):(\d+):(\d+) (\w+)`?(?::(.*))?$/.exec(line);
    if (!m) throw new Error(`under "${HEADING}": "${line}" is not "path:line:column mutator: reason"`);
    const id = `${m[1]}:${m[2]}:${m[3]} ${m[4]}`;
    const reason = (m[5] ?? '').trim();
    if (!reason) throw new Error(`under "${HEADING}": "${id}" has no reason`);
    out.set(id, reason);
  }
  return out;
}

const strings = (x) => Array.isArray(x) && x.every((v) => typeof v === 'string');

/**
 * The check's answer for a saved result, with no run: each saved survivor with its answer (or null), sorted by id; the
 * answers that name no saved survivor, as `id: reason`; and the problems. `ok` when no survivor is unanswered and there is
 * no problem.
 * @param {unknown} saved
 * @param {string} answersText
 * @param {string} head
 * @returns {{ ok: boolean, survivors: { key: string, answer: string | null }[], stale: string[], problems: string[] }}
 */
export function recheck(saved, answersText, head) {
  const bad = (problem) => ({ ok: false, survivors: [], stale: [], problems: [problem] });
  const s = /** @type {any} */ (saved);
  if (!s || typeof s !== 'object' || s.version !== 1 || typeof s.head !== 'string' || !strings(s.sample) || !strings(s.survivors)) {
    return bad('the saved result is not { version: 1, head, sample, survivors } with string lists');
  }
  let given;
  try { given = answers(answersText); } catch (e) { return bad(e.message); }
  const problems = [];
  if (s.head !== head) problems.push(`the saved result is for ${s.head}, not for ${head}`);
  const survivors = [...new Set(s.survivors)].sort((a, b) => a.localeCompare(b)).map((key) => ({ key, answer: given.get(key) ?? null }));
  const stale = [...given].filter(([k]) => !survivors.some((x) => x.key === k)).map(([k, r]) => `${k}: ${r}`);
  const open = survivors.filter((x) => x.answer === null).length;
  return { ok: !open && !problems.length, survivors, stale, problems };
}

/**
 * The lines the check logs for its result: each survivor, each stale answer, each problem, then the summary. One function
 * for tools/check-mutants.mjs and this file's command line, so the two cannot drift.
 * @param {{ survivors: { key: string, answer: string | null }[], stale: string[], problems: string[], base: string }} r
 * @param {(line: string) => void} log
 */
export function report({ survivors, stale, problems, base }, log) {
  for (const s of survivors) log(`  survivor  ${s.key}  ${s.answer === null ? 'unanswered' : `answered: ${s.answer}`}`);
  for (const s of stale) log(`  stale     ${s}  (names no survivor)`);
  for (const p of problems) log(`  PROBLEM   ${p}`);
  const open = survivors.filter((s) => s.answer === null).length;
  log(`mutants on ${base}: ${survivors.length} survivor(s), ${open} unanswered${stale.length ? `, ${stale.length} stale answer(s)` : ''}${problems.length ? `, ${problems.length} problem(s)` : ''}`);
}

/** `--saved <file> --answers <file> --head <sha>`. */
function parseArgs(argv) {
  const o = { saved: null, answers: null, head: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const name = ['saved', 'answers', 'head'].find((n) => a === `--${n}` || a.startsWith(`--${n}=`));
    if (!name) throw new Error(`unknown argument ${a}`);
    o[name] = a === `--${name}` ? (argv[++i] ?? null) : a.slice(name.length + 3);
  }
  if (!o.saved || o.answers === null || !o.head) throw new Error('usage: node tools/mutation-answers.mjs --saved <file> --answers <file> --head <sha>');
  return o;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  let r;
  let head;
  try {
    const args = parseArgs(process.argv.slice(2));
    head = args.head;
    r = recheck(JSON.parse(fs.readFileSync(args.saved, 'utf8')), fs.readFileSync(args.answers, 'utf8'), head);
  } catch (e) {
    console.log(`  PROBLEM   ${e.message}`);
    process.exit(2);
  }
  report({ ...r, base: `${head} (saved result)` }, console.log);
  process.exit(r.ok ? 0 : 1);
}
