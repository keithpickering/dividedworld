/**
 * Build-time flag registries against the plans that own them (docs/plans/2026-12-18-smaller-prs-design.md, section 2.4).
 *
 *   node tools/check-flags.mjs
 *
 * Reads engine/flags.ts and every instances/<name>/flags.ts, and every call `flags({...})` in them with the TypeScript
 * parser. Each flag's plan must exist, carry a `Flags:` line listing the flag, and have a `Lifts:` line listing it in a
 * task of the plan's highest-numbered PR (`planPrs`; any task for a plan with no PR lines). That PR must also follow every
 * other PR of the plan, directly or through others (the transitive closure of each PR's `after`), or the lift could land
 * before a PR it depends on; the problem names the flag, the plan and the PRs it does not follow. A name in two registries is a
 * problem. A registry the parser cannot read as plain literals is a problem naming its file. Self-test: tools/test-flags.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { planPrs, taskId } from './acceptance.mjs';

const list = (line, tag) => line.slice(tag.length).split(',').map((s) => s.trim());

/** @param {string} file @param {string} rel @returns {{ entries: { name: string, plan: string, file: string }[], problems: string[] }} */
function readRegistry(file, rel) {
  const entries = [];
  const problems = [];
  const sf = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const bad = (why) => problems.push(`${rel}: a flags(...) call ${why}`);
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'flags') {
      const arg = node.arguments[0];
      if (node.arguments.length !== 1 || !ts.isObjectLiteralExpression(arg)) bad('is not given one object literal');
      else {
        for (const p of arg.properties) {
          const key = ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : undefined;
          if (key === undefined || !ts.isPropertyAssignment(p)) {
            bad('has an entry that is not `name: { plan: "..." }` with a string or identifier name');
            continue;
          }
          const plan = ts.isObjectLiteralExpression(p.initializer)
            ? p.initializer.properties.find((q) => ts.isPropertyAssignment(q) && (ts.isIdentifier(q.name) || ts.isStringLiteral(q.name)) && q.name.text === 'plan')
            : undefined;
          if (!plan || !ts.isPropertyAssignment(plan) || !ts.isStringLiteral(plan.initializer)) bad(`has the entry "${key}" whose plan is not a string literal`);
          else entries.push({ name: key, plan: plan.initializer.text, file: rel });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return { entries, problems };
}

/** @param {string} root @returns {string[]} */
export function checkFlags(root) {
  const problems = [];
  const registries = [];
  if (fs.existsSync(path.join(root, 'engine/flags.ts'))) registries.push('engine/flags.ts');
  const instances = path.join(root, 'instances');
  if (fs.existsSync(instances)) {
    for (const d of fs.readdirSync(instances).sort()) {
      const f = path.join(instances, d, 'flags.ts');
      if (!fs.existsSync(f)) continue;
      if (fs.statSync(f).isFile()) registries.push(`instances/${d}/flags.ts`);
      else problems.push(`instances/${d}/flags.ts: is not a file, so it cannot hold a registry`);
    }
  }
  const entries = [];
  for (const rel of registries) {
    const r = readRegistry(path.join(root, rel), rel);
    entries.push(...r.entries);
    problems.push(...r.problems);
  }

  const files = new Map();
  for (const e of entries) files.set(e.name, [...new Set([...(files.get(e.name) ?? []), e.file])]);
  for (const [name, where] of files) {
    if (where.length > 1) problems.push(`flag "${name}" is in two registries: ${where.join(', ')}`);
  }

  for (const { name, plan, file } of entries) {
    const at = `flag "${name}" (${file})`;
    const p = path.join(root, plan);
    if (!fs.existsSync(p)) {
      problems.push(`${at}: its plan ${plan} does not exist`);
      continue;
    }
    const text = fs.readFileSync(p, 'utf8');
    const lines = text.split(/\r?\n/);
    if (!lines.some((l) => l.startsWith('Flags:') && list(l, 'Flags:').includes(name))) problems.push(`${at}: ${plan} has no "Flags:" line naming it`);

    const { prs, problems: prProblems } = planPrs(text);
    const last = prs.length ? prs[prs.length - 1] : undefined;
    let lifted = false;
    let current;
    for (const l of lines) {
      if (l.startsWith('## ')) current = /^## Task\b/.test(l) ? taskId(l) : undefined;
      else if (current !== undefined && last?.tasks.includes(current) && l.startsWith('Lifts:') && list(l, 'Lifts:').includes(name)) lifted = true;
    }
    if (last) {
      const seen = new Set();
      const walk = (n) => {
        for (const a of prs.find((q) => q.pr === n)?.after ?? []) if (!seen.has(a)) { seen.add(a); walk(a); }
      };
      walk(last.pr);
      const unfollowed = prs.filter((q) => q.pr !== last.pr && !seen.has(q.pr)).map((q) => q.pr);
      if (unfollowed.length) problems.push(`${at}: the lifting PR ${last.pr} of ${plan} does not follow PR ${unfollowed.join(', ')}, so it could land before ${unfollowed.length > 1 ? 'them' : 'it'}`);
    }
    if (!lifted) {
      const why = prProblems.length ? ` (its PR: lines did not all parse: ${prProblems.join('; ')})` : '';
      problems.push(`${at}: no task of the last PR of ${plan} has a "Lifts:" line naming it${why}`);
    }
  }
  return problems;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const problems = checkFlags(root);
  for (const p of problems) console.error(p);
  if (problems.length) process.exit(1);
  console.log('check-flags: ok');
}
