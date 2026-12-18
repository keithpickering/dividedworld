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
 * amendments/README.md) that the owner merges. This check holds five things:
 *
 * 1. The freeze. Every laid `test` target equals its pack source, or its newest amendment
 *    (newest by NN). An empty newest amendment means the test is removed: the target must not
 *    exist then, and nothing else is read of it. An amendment file needs a README line, and a line needs its file. A
 *    target not laid yet passes: the plan is merged and the build has not started. So this check
 *    alone cannot tell a deleted test from one never laid; the acceptance workflow refuses a
 *    deletion that comes without an empty amendment (`packsFor`'s `removed`, tools/acceptance.mjs).
 *    An empty amendment for a test never laid is accepted: it drops a case before the build, and
 *    the owner merges the PR that adds it.
 * 2. The plan's lines. In a plan docs/plans/<date>-*-plan.md dated on or after
 *    ACCEPTANCE_FROM, each `## Task` section has an `Acceptance:` line naming files its
 *    pack lays, or `Acceptance: by eye: <what the owner checks>`. A task with acceptance
 *    tests also has a `Boundary:` line equal to its manifest's boundary list, and a
 *    `Spec:` block.
 * 3. The boundary. A TypeScript acceptance test (*.acceptance.test.ts(x)) imports, by a
 *    relative or repository path, only its task's boundary modules and HELPERS. Imports are
 *    read with ts.preProcessFile, never a regex, so a dynamic import() or an import split
 *    over lines is seen. A specifier is a package only if it is a node builtin or its name
 *    exists under the repository's node_modules/; anything else (a path alias like `@/x`
 *    included) is a repository path. A module matches a boundary entry with or without its
 *    extension, and a directory and its index file match, whichever side names which.
 * 4. No mocks. Any acceptance test in TypeScript, e2e included, that calls vi.mock,
 *    vi.doMock or mock.module on a repository path is refused, and so is one whose module
 *    argument is not a plain string (it could name anything). A package (`node:fs`) is
 *    fine, as are fake timers, a stubbed fetch and a random passed in.
 *
 * 5. The plan's PR: lines. In the same plans, each problem `planPrs` (tools/acceptance.mjs) finds in the tasks' `PR:` lines
 *    (a task missing its line where others have one, a PR that does not follow the one before it, a line that is not one of
 *    the forms, an `after` that is not an earlier PR) is reported with the plan's path. A plan with no `PR:` line adds none.
 *
 * SQL acceptance tests do not import, so rules 3 and 4 do not read them.
 */
import fs from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { planPrs, readPack, taskId } from './acceptance.mjs';

/**
 * Plans dated before this are records and are left alone: they were written before the
 * `Acceptance:` line existed, and a record is never edited to meet a rule made after it.
 * It is the first day a design session can have read the rule: the day after the PR that added this check (#1511)
 * merges, which is when the rule and the design-session skill reach main. A plan dated earlier was written by a session
 * that had never seen it (2026-12-10-haze-motion-plan.md merged while #1511 was open, and failed a cutoff of that day).
 * CLAUDE.md and the design-session skill name the same date.
 */
export const ACCEPTANCE_FROM = '2026-12-11';

/**
 * The only repository modules an acceptance test may use beside its boundary. engine/ui/test-world.tsx is the engine's
 * own instance for tests: an acceptance test under engine/ takes it in place of an instance, which the engine may not
 * import (check-engine-boundary; the owner's answer on #1584).
 */
export const HELPERS = ['web/test-setup.ts', 'supabase/tests/setup/fixtures.sql', 'engine/ui/test-world.tsx'];

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const norm = (p) => p.split(path.sep).join('/');
const stripExt = (p) => p.replace(/\.(?:[cm]?[jt]sx?|sql)$/, '');
const AMENDMENT_LINE = /^(\d+) (\S+) \(Task (\S+)\): (\S.*)$/;

const isTsTest = (t) => /\.acceptance\.test\.tsx?$/.test(t);
const isScannedTest = (t) => isTsTest(t) || /\.acceptance\.spec\.ts$/.test(t);

function sameModule(resolved, mod) {
  const bare = (p) => stripExt(p).replace(/\/index$/, '');
  return bare(resolved) === bare(mod);
}

/**
 * Is `spec` a repository path? Anything is, unless it is a node builtin or its package name
 * (`name` or `@scope/name`) exists under the repository's node_modules/. So a path alias
 * (`@/x`, `~/x`) is held to the boundary like any other repository path.
 */
function isRepoSpecifier(spec, root) {
  if (spec.startsWith('.') || spec.startsWith('/')) return true;
  if (spec.startsWith('node:') || builtinModules.includes(spec.split('/')[0])) return false;
  const parts = spec.split('/');
  const name = spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
  return !fs.existsSync(path.join(root, 'node_modules', name));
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
  /* Names bound to vitest's `vi` and node:test's `mock`, however they are imported. */
  const viNames = new Set(['vi']);
  const mockNames = new Set(['mock']);
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !ts.isStringLiteral(st.moduleSpecifier) || !st.importClause?.namedBindings) continue;
    const from = st.moduleSpecifier.text;
    const nb = st.importClause.namedBindings;
    if (!ts.isNamedImports(nb)) continue;
    for (const el of nb.elements) {
      const orig = (el.propertyName ?? el.name).text;
      if (from === 'vitest' && orig === 'vi') viNames.add(el.name.text);
      if ((from === 'node:test' || from === 'test') && orig === 'mock') mockNames.add(el.name.text);
    }
  }
  const visit = (n) => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
      const callee = n.expression;
      const objText = callee.expression.getText(sf);
      const name = callee.name.text;
      const isMock = ((viNames.has(objText) || objText.endsWith('.vi')) && (name === 'mock' || name === 'doMock')) || (name === 'module' && (mockNames.has(objText) || objText.endsWith('.mock')));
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

/**
 * Pair a pack's amendments with its tests: `amendments/<NN>-<test's base name>` and its README line
 * `<NN> <target> (Task <n>): <reason>`. Returns { byTarget, problems }: byTarget maps a test target to its amendments
 * [{ nn, file }], oldest first, so the last is the newest. The red check lays that newest text (tools/check-acceptance-red.mjs).
 */
export function amendmentsOf(packDir, tests, root = ROOT) {
  const problems = [];
  const rel = (p) => norm(path.relative(root, p));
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

  return { byTarget, problems };
}

function checkPack(root, packDir, problems) {
  const rel = (p) => norm(path.relative(root, p));
  let manifest;
  try {
    manifest = readPack(packDir, root);
  } catch (e) {
    problems.push(e.message.split(norm(root) + '/').join(''));
    return null;
  }
  const tests = manifest.files.filter((e) => e.kind === 'test');
  const { byTarget, problems: amendmentProblems } = amendmentsOf(packDir, tests, root);
  problems.push(...amendmentProblems);

  for (const e of tests) {
    const ams = byTarget.get(e.target) || [];
    const laid = path.join(root, e.target);
    if (ams.length && fs.statSync(ams[ams.length - 1].file).size === 0) {
      if (fs.existsSync(laid)) problems.push(`${e.target}: the newest amendment ${rel(ams[ams.length - 1].file)} is empty, which removes the test, but the target still exists`);
      continue;
    }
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

const LABEL = /^(?:Acceptance|Boundary|Spec):/;

/**
 * A labelled block of a task: the line starting with `label` and the lines after it up to a blank
 * line, the next labelled line, a bullet or a heading, so a list wrapped at 120 columns is read whole.
 * Returns { line (1-based), text (label removed, lines joined) } or undefined.
 */
function labelled(body, firstLine, label) {
  const k = body.findIndex((l) => l.startsWith(label));
  if (k < 0) return undefined;
  const parts = [body[k].slice(label.length)];
  for (let i = k + 1; i < body.length; i++) {
    const l = body[i];
    if (!l.trim() || LABEL.test(l) || /^\s*(?:[-*]|\d+\.) /.test(l) || l.startsWith('#')) break;
    parts.push(l);
  }
  return { line: firstLine + k, text: parts.join(' ').trim() };
}

function checkPlan(root, planRel, manifests, problems) {
  const lines = fs.readFileSync(path.join(root, planRel), 'utf8').split('\n');
  for (const p of planPrs(lines.join('\n')).problems) problems.push(`${planRel}: ${p}`);
  const entries = manifests.filter((m) => m.plan === planRel);
  const sections = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^## Tasks\b/.test(lines[i])) {
      problems.push(`${planRel}:${i + 1}: "${lines[i].replace(/^## /, '')}" groups tasks; one task a section, each with its own Acceptance: line`);
    } else if (/^## Task\b/.test(lines[i])) {
      let j = i + 1;
      while (j < lines.length && !lines[j].startsWith('## ')) j++;
      sections.push({ head: lines[i], at: i + 1, body: lines.slice(i + 1, j) });
      i = j - 1;
    }
  }
  for (const s of sections) {
    const id = taskId(s.head);
    const name = `${planRel}:${s.at}: ${s.head.replace(/^## /, '')}`;
    const acc = labelled(s.body, s.at + 1, 'Acceptance:');
    if (acc === undefined) {
      problems.push(`${name}: the task has no Acceptance: line`);
      continue;
    }
    const at = `${planRel}:${acc.line}: ${s.head.replace(/^## /, '')}`;
    const text = acc.text;
    const laidFiles = entries.flatMap((m) => m.files.filter((f) => f.task === id).map((f) => f.target));
    const packTests = entries.flatMap((m) => m.files.filter((f) => f.task === id && f.kind === 'test'));
    let hasTests = packTests.length > 0;
    if (/^by eye:/.test(text)) {
      if (!text.slice('by eye:'.length).trim()) problems.push(`${at}: "Acceptance: by eye:" says nothing about what the owner checks`);
    } else {
      hasTests = true;
      const named = text ? listOf(text) : [];
      if (!named.length) problems.push(`${at}: the Acceptance: line is empty`);
      for (const f of named) if (!laidFiles.includes(f)) problems.push(`${at}: the Acceptance: line names ${f}, which no pack entry for this task lays`);
    }
    if (!hasTests) continue;
    const b = labelled(s.body, s.at + 1, 'Boundary:');
    if (b === undefined) problems.push(`${name}: the task has acceptance tests and no Boundary: line`);
    else {
      const got = [...new Set(listOf(b.text))].sort().join(', ');
      const want = [...new Set(entries.flatMap((m) => m.boundary[id] || []))].sort().join(', ');
      if (got !== want) problems.push(`${planRel}:${b.line}: ${s.head.replace(/^## /, '')}: the Boundary: line (${got || 'empty'}) differs from the manifest's boundary (${want || 'empty'})`);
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
