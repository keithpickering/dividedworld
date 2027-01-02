/**
 * Guard: no screen tests a query by `URLSearchParams.size`, which is missing before Safari 17: there it reads undefined, and a
 * test on it drops every query (#1930 and #3121). A query is read by its text (`String(query)`, `searchOf` in engine/ui/router.tsx).
 *
 *   node tools/check-query-size.mjs [directory...]     (default: engine/ui/ and web/src/, tests left out)
 *
 * It reads names, not types: `.size` on `query`, `params` or `searchParams`, and on a `new URLSearchParams(...)`. A Set or a Map
 * goes by another name.
 *
 * `querySizeProblems` takes `[{ path, text }]`, so tools/test-query-size.mjs drives it red without the repository; the command's
 * exit status is what the build reads: 0 clean, 1 problems.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const BY_SIZE = /(?:\b(?:query|params|searchParams)|\bnew\s+URLSearchParams\s*\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))\s*\??\.\s*size\b/g;

/** A source with its comments blanked, line for line. A quoted string is skipped whole, so `//` inside one is no comment. */
const withoutComments = (text) => text.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => (m[0] === '/' ? m.replace(/[^\n]/g, ' ') : m));

export function querySizeProblems(files) {
  return files.flatMap(({ path: file, text }) => {
    const code = withoutComments(text);
    return [...code.matchAll(BY_SIZE)].map((m) => `${file}:${code.slice(0, m.index).split('\n').length}: ${m[0].trim()} is missing before Safari 17, where it drops every query: read the query by its text (String(query), or searchOf in engine/ui/router.tsx)`);
  });
}

const sources = (dir) => fs.readdirSync(dir, { recursive: true })
  .map(String)
  .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f))
  .map((f) => path.join(dir, f));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const dirs = process.argv.length > 2 ? process.argv.slice(2) : [path.join(root, 'engine', 'ui'), path.join(root, 'web', 'src')];
  const files = dirs.flatMap(sources).map((file) => ({ path: path.relative(root, file), text: fs.readFileSync(file, 'utf8') }));
  const problems = files.length === 0 ? ['no source file was found to read'] : querySizeProblems(files);
  if (problems.length > 0) {
    for (const p of problems) console.error(p);
    process.exit(1);
  }
  console.log(`ok   check-query-size (${files.length} files)`);
}
