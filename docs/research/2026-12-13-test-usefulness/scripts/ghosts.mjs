import fs from 'node:fs'; import { execSync } from 'node:child_process';
const files = execSync('git ls-files', { encoding: 'utf8' }).trim().split('\n');
const isTest = f => /\.(test|spec|acceptance)\.|^e2e\/|^tools\/|^docs\/|\.stories\.|(^|\/)(test-world|loaded|support|fake|test-kit|[\w-]+-world|fixtures?)(\.|\/)/.test(f);
const prod = files.filter(f => /^(engine|instances|web|supabase)\//.test(f) && /\.(ts|tsx|sql|css|html|json|md)$/.test(f) && !isTest(f));
const corpus = prod.map(f => fs.readFileSync(f, 'utf8')).join('\n\u0000\n');
const tests = files.filter(f => /\.(test|spec)\.(ts|tsx)$/.test(f) && /^(engine|instances|web|supabase|e2e)\//.test(f));
// negative assertion forms whose argument is a literal string or a simple regex
const PATTERNS = [
  /queryBy\w+\(\s*(['"`])((?:(?!\1).){3,}?)\1[^)]*\)\s*\)?\s*\.(?:not\.toBeInTheDocument|toBeNull)\(\)/g,
  /\.not\.(?:toContain|toMatch|toHaveTextContent|toHaveProperty)\(\s*(['"`])((?:(?!\1).){3,}?)\1/g,
  /assert\.doesNotMatch\([^,]+,\s*\/((?:\\\/|[^\/\n])+)\/[a-z]*\)/g,
  /\.not\.(?:toMatch|toHaveTextContent)\(\s*\/((?:\\\/|[^\/\n])+)\/[a-z]*\)/g,
  /assert\.(?:ok|equal)\(\s*!\s*[\w.()]+\.includes\(\s*(['"`])((?:(?!\1).){3,}?)\1\)/g,
];
let total = 0; const ghosts = []; const byFile = new Map();
for (const t of tests) {
  const src = fs.readFileSync(t, 'utf8');
  for (const re of PATTERNS) for (const m of src.matchAll(re)) {
    const isRe = m.length === 2; let lit = isRe ? m[1] : m[2];
    if (!isRe && /\$\{/.test(lit)) continue;
    total++;
    let found;
    if (isRe) { let r; try { r = new RegExp(lit, 'i'); } catch { continue; } found = r.test(corpus); }
    else found = corpus.includes(lit) || corpus.toLowerCase().includes(lit.toLowerCase());
    if (!found) { const line = src.slice(0, m.index).split('\n').length; ghosts.push(`${t}:${line}  ${isRe ? '/' + lit + '/' : JSON.stringify(lit)}`); byFile.set(t, (byFile.get(t) || 0) + 1); }
  }
}
fs.writeFileSync(process.argv[2], ghosts.join('\n') + '\n');
console.log('negative literal assertions', total, 'whose literal is nowhere in product files', ghosts.length, 'in files', byFile.size);
