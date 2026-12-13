import fs from 'node:fs'; import path from 'node:path';
import ts from 'typescript';
import { execSync } from 'node:child_process';
const files = execSync('git ls-files', { encoding: 'utf8' }).trim().split('\n');
const isTest = f => /\.(test|spec|acceptance)\.|^e2e\/|(^|\/)test-[\w-]+\.(mjs|ts)$|^tools\/fixtures\/|^docs\//.test(f);
const HELPER = /(^|\/)(test-world|loaded|support|fake-gl|test-kit|[\w-]+-world|test-setup)\.(ts|tsx)$/;
const code = files.filter(f => /\.(ts|tsx|mjs|js|sql|json|html|css)$/.test(f) && !/package-lock|bpe\.json|\.data\.ts$/.test(f));
const prodText = code.filter(f => !isTest(f) && !HELPER.test(f));
// identifier tokens per non-test file, after stripping comments (so a name only mentioned in prose is not a use)
const strip = (t, f) => /\.(ts|tsx|mjs|js)$/.test(f) ? t.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`])\/\/.*$/gm, '$1') : t;
const tok = new Map(); // name -> set of files
for (const f of prodText) { let t; try { t = strip(fs.readFileSync(f, 'utf8'), f); } catch { continue; } for (const m of new Set(t.match(/[A-Za-z_$][\w$]*/g) || [])) { if (!tok.has(m)) tok.set(m, new Set()); tok.get(m).add(f); } }
const counts = (f, name) => { const t = strip(fs.readFileSync(f,'utf8'), f); return (t.match(new RegExp(`(?<![\\w$])${name.replace(/\$/g,'\\$')}(?![\\w$])`, 'g')) || []).length; };
const mods = files.filter(f => /^(engine|instances|web\/src|supabase\/functions)\/.*\.(ts|tsx)$/.test(f) && !isTest(f) && !HELPER.test(f) && !/\.stories\.|\.d\.ts$/.test(f));
const testOnly = [];
for (const f of mods) {
  const sf = ts.createSourceFile(f, fs.readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const names = [];
  for (const st of sf.statements) {
    const exp = ts.canHaveModifiers(st) && ts.getModifiers(st)?.some(m => m.kind === ts.SyntaxKind.ExportKeyword);
    if (!exp || ts.isInterfaceDeclaration(st) || ts.isTypeAliasDeclaration(st)) continue;
    if (ts.getModifiers(st).some(m => m.kind === ts.SyntaxKind.DefaultKeyword)) continue;
    if ((ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st) || ts.isEnumDeclaration(st)) && st.name) names.push(st.name.text);
    if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) if (ts.isIdentifier(d.name)) names.push(d.name.text);
  }
  for (const n of names) {
    const others = [...(tok.get(n) || [])].filter(g => g !== f);
    const selfUses = counts(f, n) - 1; // minus its declaration
    if (!others.length && selfUses <= 0) testOnly.push([f, n]);
  }
}
// which tests import them
const testFiles = files.filter(f => /\.(test|spec)\.(ts|tsx)$/.test(f) && !/^(docs|tools\/fixtures)\//.test(f));
const usedBy = new Map();
for (const t of testFiles) { const txt = fs.readFileSync(t, 'utf8'); for (const [f, n] of testOnly) if (new RegExp(`(?<![\\w$])${n.replace(/\$/g,'\\$')}(?![\\w$])`).test(txt)) { const k = f + ' ' + n; usedBy.set(k, [...(usedBy.get(k) || []), t]); } }
let tested = 0; const out = [];
for (const [f, n] of testOnly) { const u = usedBy.get(f + ' ' + n) || []; if (u.length) tested++; out.push(`${u.length ? 'TESTED ' : 'unused '} ${f} ${n}${u.length ? '  <- ' + u.join(', ') : ''}`); }
fs.writeFileSync(process.argv[2], out.sort().join('\n') + '\n');
console.log('modules', mods.length, 'test-only or unused exports', testOnly.length, 'of which tests use', tested);
