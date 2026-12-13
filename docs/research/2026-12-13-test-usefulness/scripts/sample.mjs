// Pick test files at random (seeded) and work out, for each, the subjects to mutate and the tests to run.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const WORK = process.env.STUDY_WORK ?? (await import('node:os')).tmpdir() + '/test-usefulness';
process.chdir(new URL('../../../..', import.meta.url).pathname);
const all = fs.readFileSync(WORK + '/alltests.txt','utf8').trim().split('\n');
const HELPER = /(^|\/)(test-world|loaded|support|fake|fake-gl|a11y|story|[\w-]+-world|test-setup)\.(ts|tsx)$|\.stories\.|\.d\.ts$/;
const isTest = f => /\.(test|spec|acceptance)\.|^e2e\//.test(f);
const vit = f => /\.test\.tsx$/.test(f) || /^(web|e2e)\/.*\.test\.ts$/.test(f);
const eligible = all.filter(f => /^(engine|instances|supabase\/functions|web\/src)\//.test(f) && /\.test\.tsx?$/.test(f));
const resolve = (from, spec) => { if (!spec.startsWith('.')) return null; const b = path.normalize(path.join(path.dirname(from), spec));
  for (const c of [b, b+'.ts', b+'.tsx', b+'/index.ts', b+'/index.tsx']) if (fs.existsSync(c) && fs.statSync(c).isFile()) return c; return null; };
const imports = f => [...fs.readFileSync(f,'utf8').matchAll(/(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)/g)].map(m=>resolve(f,m[1]||m[2])).filter(Boolean);
import ts from 'typescript';
const typeOnly = f => { const sf = ts.createSourceFile(f, fs.readFileSync(f,'utf8'), ts.ScriptTarget.Latest, false, f.endsWith('x')?ts.ScriptKind.TSX:ts.ScriptKind.TS); return sf.statements.every(st => ts.isInterfaceDeclaration(st)||ts.isTypeAliasDeclaration(st)||ts.isImportDeclaration(st)||(ts.isExportDeclaration(st))); };
const subjectsOf = t => [...new Set(imports(t).filter(x => !isTest(x) && /\.tsx?$/.test(x) && !HELPER.test(x) && !/\.data\.ts$/.test(x)))];
const importers = new Map();
for (const t of eligible) for (const s of subjectsOf(t)) importers.set(s, [...(importers.get(s)||[]), t]);
const rank = f => crypto.createHash('sha256').update('study-2026-12-13:'+f).digest('hex');
const N = Number(process.argv[2] || 40);
const picked = []; for (const t of [...eligible].sort((a,b)=>rank(a).localeCompare(rank(b)))) {
  const base = path.basename(t).replace(/\..*$/,'');
  const sib = [path.join(path.dirname(t), base+'.ts'), path.join(path.dirname(t), base+'.tsx')].find(f => fs.existsSync(f) && !typeOnly(f));
  const all = [...new Set([...subjectsOf(t), ...(sib ? [sib] : [])])]; if (!all.length) continue;
  const primary = all.filter(s => path.basename(s).replace(/\..*$/,'') === base);
  const subj = all.filter(s => primary.includes(s) || (importers.get(s)||[]).length <= 20);
  if (!subj.length) { picked.push({ sampled: t, skipped: 'every subject is a hub', hubs: all.map(s=>[s, importers.get(s).length]) }); continue; }
  const tests = [...new Set([t, ...subj.flatMap(s => importers.get(s) || [])])];
  picked.push({ sampled: t, mutate: subj, hubs: all.filter(s=>!subj.includes(s)).map(s=>[s, importers.get(s).length]), vitest: tests.filter(vit), node: tests.filter(x=>!vit(x)) });
  if (picked.filter(p=>!p.skipped).length === N) break;
}
console.log(JSON.stringify(picked, null, 1));
console.error('eligible', eligible.length, 'with subjects', eligible.filter(t=>subjectsOf(t).length).length);
for (const p of picked) console.error(p.sampled.padEnd(66), p.skipped ? 'SKIP '+JSON.stringify(p.hubs) : `mut ${p.mutate.length} vit ${p.vitest.length} node ${p.node.length} hubs ${p.hubs.length}`);
