/**
 * Guard: an acceptance pack is frozen once laid, a plan's tasks say how they are accepted,
 * and an acceptance test reaches only its boundary and mocks nothing in the repository.
 *
 *   node tools/check-acceptance.mjs
 *
 * "Built means the plan's tests pass." A pack (docs/plans/<date>-<slug>-acceptance/) holds
 * the tests a plan's tasks are built against. The build lays them in and may never edit
 * them; a test found wrong is an amendment (amendments/<NN>-<test file's base name>, the
 * test's whole new text, with a line `<NN> <target> (Task <n>): <reason>` in
 * amendments/README.md) that the owner merges. This check holds four things:
 *
 * 1. The freeze. Every laid `test` target equals its pack source, or its newest amendment
 *    (newest by NN). An amendment file needs a README line, and a line needs its file. A
 *    target not laid yet passes: the plan is merged and the build has not started.
 * 2. The plan's lines. In a plan docs/plans/<date>-*-plan.md dated on or after
 *    ACCEPTANCE_FROM, each `## Task` section has an `Acceptance:` line naming files its
 *    pack lays, or `Acceptance: by eye: <what the owner checks>`. A task with acceptance
 *    tests also has a `Boundary:` line equal to its manifest's boundary list, and a
 *    `Spec:` block.
 * 3. The boundary. A TypeScript acceptance test (*.acceptance.test.ts(x)) imports, by a
 *    relative or repository path, only its task's boundary modules and HELPERS. Imports are
 *    read with ts.preProcessFile, never a regex, so a dynamic import() or an import split
 *    over lines is seen. A specifier is a repository path when it is relative, absolute, or
 *    its first segment is a top-level directory of the repository (`web/...`); anything else
 *    is a package. A module matches a boundary entry with or without its extension, and a
 *    directory matches its index file.
 * 4. No mocks. Any acceptance test in TypeScript, e2e included, that calls vi.mock,
 *    vi.doMock or mock.module on a repository path is refused, and so is one whose module
 *    argument is not a plain string (it could name anything). A package (`node:fs`) is
 *    fine, as are fake timers, a stubbed fetch and a random passed in.
 *
 * SQL acceptance tests do not import, so rules 3 and 4 do not read them.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { readPack } from './acceptance.mjs';

/**
 * Plans dated before this are records and are left alone: they were written before the
 * `Acceptance:` line existed, and a record is never edited to meet a rule made after it.
 * It is the day after the build that added this check merged.
 */
export const ACCEPTANCE_FROM = '2026-12-10';

/** The only repository modules an acceptance test may use beside its boundary. */
export const HELPERS = ['web/test-setup.ts', 'supabase/tests/setup/fixtures.sql'];

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const norm = (p) => p.split(path.sep).join('/');
const stripExt = (p) => p.replace(/\.(?:[cm]?[jt]sx?|sql)$/, '');
const AMENDMENT_LINE = /^(\d+) (\S+) \(Task (\S+)\): (\S.*)$/;

const isTsTest = (t) => /\.acceptance\.test\.tsx?$/.test(t);
const isScannedTest = (t) => isTsTest(t) || /\.acceptance\.spec\.ts$/.test(t);

function sameModule(resolved, mod) {
  const r = stripExt(resolved);
  const m = stripExt(mod);
  return r === m || r === m.replace(/\/index$/, '');
}

/** Is `spec` a repository path (relative, absolute or under a top-level directory) and not a package? */
function isRepoSpecifier(spec, root) {
  if (spec.startsWith('node:')) return false;
  if (spec.startsWith('.') || spec.startsWith('/')) return true;
  const first = spec.split('/')[0];
  return first !== 'node_modules' && fs.existsSync(path.join(root, first)) && fs.statSync(path.join(root, first)).isDirectory();
}
const resolveSpecifier = (spec, target) => (spec.startsWith('/') ? spec.slice(1) : spec.startsWith('.') ? path.posix.join(path.posix.dirname(target), spec) : spec);

const lineOf = (text, pos) => text.slice(0, pos).split('\n').length;

/** [{ line, spec }] for every import, re-export, require and dynamic import. */
export function importsOf(text, target) {
  const info = ts.preProcessFile(text, true, true);
  return info.importedFiles.map((f) => ({ line: lineOf(text, f.pos), spec: f.fileName }));
}

/** [{ line, spec }] for each repository-mocking call; spec is null when the argument is not a plain string. */
export function mocksOf(text, target) {
  const kind = target.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(target, text, ts.ScriptTarget.Latest, true, kind);
  const out = [];
  const visit = (n) => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
      const callee = n.expression;
      const objText = callee.expression.getText(sf);
      const name = callee.name.text;
      const isMock = (objText === 'vi' && (name === 'mock' || name === 'doMock')) || (name === 'module' && (objText === 'mock' || objText.endsWith('.mock')));
      if (isMock) {
        const a = n.arguments[0];
        const spec = a && (ts.isStringLiteralLike(a)) ? a.text : null;
        out.push({ line: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, spec });
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

/** The acceptance-test text now in force: laid, else newest amendment, else the pack's source. */
function effectiveText(root, packDir, entry, amendmentFiles) {
  const laid = path.join(root, entry.target);
  if (fs.existsSync(laid)) return fs.readFileSync(laid, 'utf8');
  if (amendmentFiles.length) return fs.readFileSync(amendmentFiles[amendmentFiles.length - 1].file, 'utf8');
  return fs.readFileSync(path.resolve(packDir, entry.source), 'utf8');
}

function checkPack(root, packDir, problems) {
  const rel = (p) => norm(path.relative(root, p));
  let manifest;
  try {
    manifest = readPack(packDir, root);
  } catch (e) {
    problems.push(e.message);
    return null;
  }
  const tests = manifest.files.filter((e) => e.kind === 'test');
  const amDir = path.join(packDir, 'amendments');
  const readme = path.join(amDir, 'README.md');
  const lines = fs.existsSync(readme)
    ? fs.readFileSync(readme, 'utf8').split('\n').map((l, i) => ({ l: l.trimEnd(), n: i + 1 })).filter((x) => /^\d/.test(x.l))
    : [];
  const claimed = new Set();
  const byTarget = new Map();
  for (const { l, n } of lines) {
    const m = AMENDMENT_LINE.exec(l);
    if (!m) {
      problems.push(`${rel(readme)}:${n}: an amendment line must read "<NN> <target> (Task <n>): <reason>"`);
      continue;
    }
    const [, nn, target] = m;
    if (!tests.some((t) => t.target === target)) {
      problems.push(`${rel(readme)}:${n}: the amendment line names ${target}, which no test in the pack lays`);
      continue;
    }
    const name = `${nn}-${path.posix.basename(target)}`;
    const file = path.join(amDir, name);
    if (!fs.existsSync(file)) {
      problems.push(`${rel(readme)}:${n}: the amendment line names ${rel(file)}, which does not exist`);
      continue;
    }
    claimed.add(name);
    if (!byTarget.has(target)) byTarget.set(target, []);
    byTarget.get(target).push({ nn: Number(nn), file });
  }
  if (fs.existsSync(amDir)) {
    for (const f of fs.readdirSync(amDir)) {
      if (f === 'README.md' || claimed.has(f)) continue;
      problems.push(`${rel(path.join(amDir, f))}: an amendment file with no line in amendments/README.md`);
    }
  }
  for (const list of byTarget.values()) list.sort((a, b) => a.nn - b.nn);

  for (const e of tests) {
    const ams = byTarget.get(e.target) || [];
    const laid = path.join(root, e.target);
    if (fs.existsSync(laid)) {
      const want = ams.length ? ams[ams.length - 1].file : path.resolve(packDir, e.source);
      if (!fs.readFileSync(laid).equals(fs.readFileSync(want))) {
        problems.push(`${e.target}: differs from ${rel(want)}, ${ams.length ? 'the newest amendment' : "its pack's source"} (an acceptance test is frozen; write an amendment)`);
      }
    }
    if (!isScannedTest(e.target)) continue;
    const text = effectiveText(root, packDir, e, ams);
    if (isTsTest(e.target)) {
      const allowed = [...(manifest.boundary[e.task] || []), ...HELPERS];
      for (const { line, spec } of importsOf(text, e.target)) {
        if (!isRepoSpecifier(spec, root)) continue;
        const resolved = resolveSpecifier(spec, e.target);
        if (!allowed.some((m) => sameModule(resolved, m))) {
          problems.push(`${e.target}:${line}: imports ${spec}, which is neither in task ${e.task}'s boundary nor a shared helper`);
        }
      }
    }
    for (const { line, spec } of mocksOf(text, e.target)) {
      if (spec === null) problems.push(`${e.target}:${line}: mocks a module that is not a plain string, which could be a repository module`);
      else if (isRepoSpecifier(spec, root)) problems.push(`${e.target}:${line}: mocks ${spec}, a module of the repository`);
    }
  }
  return manifest;
}

const listOf = (s) => {
  const ticks = [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim());
  return ticks.length ? ticks : s.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);
};

function checkPlan(root, planRel, manifests, problems) {
  const lines = fs.readFileSync(path.join(root, planRel), 'utf8').split('\n');
  const entries = manifests.filter((m) => m.plan === planRel);
  const sections = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^## Task\b/.test(lines[i])) {
      let j = i + 1;
      while (j < lines.length && !lines[j].startsWith('## ')) j++;
      sections.push({ head: lines[i], at: i + 1, body: lines.slice(i + 1, j) });
      i = j - 1;
    }
  }
  for (const s of sections) {
    const id = (/^## Task\s+([^\s:]+)/.exec(s.head) || [])[1];
    const where = `${planRel}:${s.at}`;
    const name = `${where}: ${s.head.replace(/^## /, '')}`;
    const acc = s.body.find((l) => l.startsWith('Acceptance:'));
    if (acc === undefined) {
      problems.push(`${name}: the task has no Acceptance: line`);
      continue;
    }
    const text = acc.slice('Acceptance:'.length).trim();
    const laidFiles = entries.flatMap((m) => m.files.filter((f) => f.task === id).map((f) => f.target));
    const packTests = entries.flatMap((m) => m.files.filter((f) => f.task === id && f.kind === 'test'));
    let hasTests = packTests.length > 0;
    if (/^by eye:/.test(text)) {
      if (!text.slice('by eye:'.length).trim()) problems.push(`${name}: "Acceptance: by eye:" says nothing about what the owner checks`);
    } else {
      hasTests = true;
      const named = text ? listOf(text) : [];
      if (!named.length) problems.push(`${name}: the Acceptance: line is empty`);
      for (const f of named) if (!laidFiles.includes(f)) problems.push(`${name}: the Acceptance: line names ${f}, which no pack entry for this task lays`);
    }
    if (!hasTests) continue;
    const b = s.body.find((l) => l.startsWith('Boundary:'));
    if (b === undefined) problems.push(`${name}: the task has acceptance tests and no Boundary: line`);
    else {
      const got = [...new Set(listOf(b.slice('Boundary:'.length)))].sort().join(', ');
      const want = [...new Set(entries.flatMap((m) => m.boundary[id] || []))].sort().join(', ');
      if (got !== want) problems.push(`${name}: the Boundary: line (${got || 'empty'}) differs from the manifest's boundary (${want || 'empty'})`);
    }
    if (!s.body.some((l) => l.startsWith('Spec:'))) problems.push(`${name}: the task has acceptance tests and no Spec: block`);
  }
}

/** Every problem under `root`, as strings that name the file. */
export function checkAcceptance(root = ROOT) {
  const problems = [];
  const plansDir = path.join(root, 'docs', 'plans');
  if (!fs.existsSync(plansDir)) return problems;
  const manifests = [];
  for (const d of fs.readdirSync(plansDir, { withFileTypes: true })) {
    if (!d.isDirectory() || !d.name.endsWith('-acceptance')) continue;
    const m = checkPack(root, path.join(plansDir, d.name), problems);
    if (m) manifests.push(m);
  }
  for (const f of fs.readdirSync(plansDir)) {
    const m = /^(\d{4}-\d{2}-\d{2})-.*-plan\.md$/.exec(f);
    if (m && m[1] >= ACCEPTANCE_FROM) checkPlan(root, `docs/plans/${f}`, manifests, problems);
  }
  return problems;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const problems = checkAcceptance(ROOT);
  if (problems.length) {
    console.error('check-acceptance: ' + problems.length + ' problem(s):\n  ' + problems.join('\n  '));
    process.exit(1);
  }
  console.log('check-acceptance: ok');
}
