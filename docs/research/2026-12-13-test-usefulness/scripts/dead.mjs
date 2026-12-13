import fs from 'node:fs'; import path from 'node:path';
const S = process.env.STUDY_WORK ?? (await import('node:os')).tmpdir() + '/test-usefulness';
const rd = f => new Set(fs.readFileSync(`${S}/${f}`,'utf8').trim().split('\n'));
const web = rd('reach-web.txt'), fn = rd('reach-fn.txt'), tools = rd('reach-tools.txt');
const tests = fs.readFileSync(`${S}/alltests.txt`,'utf8').trim().split('\n').filter(f=>!/^(docs|tools\/fixtures)\//.test(f));
const isTest = f => /\.(test|spec|stories|acceptance)\.|(^|\/)(test-setup|a11y-stories|a11y-share)\.|^e2e\//.test(f);
const resolve = (from, spec) => {
  if (!spec.startsWith('.')) return null;
  const base = path.normalize(path.join(path.dirname(from), spec));
  for (const c of [base, base.replace(/\.js$/,'.ts'), base+'.ts', base+'.tsx', base+'.mjs', base+'/index.ts', base+'/index.tsx']) if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  return null;
};
const imports = f => { const t = fs.readFileSync(f,'utf8'); const out=[]; for (const m of t.matchAll(/(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s+['"]([^'"]+)['"]/g)) { const r = resolve(f, m[1]||m[2]||m[3]); if (r) out.push(r);} return out; };
const res = { shipped:[], toolsOnly:[], testOnly:[], noSubject:[] }; const deadSubjects = new Map();
for (const t of tests) {
  const subj = imports(t).filter(x => !isTest(x) && /\.(ts|tsx|mjs)$/.test(x) && !/\.d\.ts$/.test(x));
  if (!subj.length) { res.noSubject.push(t); continue; }
  if (subj.some(s => web.has(s) || fn.has(s))) res.shipped.push(t);
  else if (subj.some(s => tools.has(s) || s.startsWith('tools/'))) res.toolsOnly.push(t);
  else { res.testOnly.push(t); for (const s of subj) deadSubjects.set(s, [...(deadSubjects.get(s)||[]), t]); }
}
for (const [k,v] of Object.entries(res)) console.log(k, v.length);
console.log('\n--- tests whose every subject is reached by nothing shipped or tooling ---');
for (const t of res.testOnly) console.log(t, '->', imports(t).filter(x=>!isTest(x)).join(', '));
console.log('\n--- no subject ---'); console.log(res.noSubject.join('\n'));
