import fs from 'node:fs';
import { execSync } from 'node:child_process';
const files = fs.readFileSync(process.argv[2], 'utf8').trim().split('\n');
const g = (s) => new RegExp('^' + s.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\//g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '(?:.*/)?') + '$');
const engine = ["engine/**/*.test.ts","instances/**/*.test.ts","supabase/functions/**/*.test.ts","tools/rehearse/*.test.ts","tools/release/*.test.ts","tools/clips/*.test.ts","tools/*.acceptance.test.ts","tools/release/database/*.test.ts","tools/rehearse/database/*.test.ts"].map(g);
const vit = ['engine/ui/**/*.test.tsx', 'instances/*/ui/**/*.test.tsx', 'instances/*/cards/**/*.test.tsx', 'web/**/*.test.tsx', 'web/**/*.test.ts', 'e2e/**/*.test.ts'].map(g);
const steps = fs.readFileSync('tools/build.mjs','utf8');
const wf = fs.readdirSync('.github/workflows').map(f=>fs.readFileSync('.github/workflows/'+f,'utf8')).join('\n');
const out = {};
for (const f of files) {
  let by = [];
  if (engine.some(r=>r.test(f))) by.push('node');
  if (vit.some(r=>r.test(f))) by.push('vitest');
  if (/^e2e\/.*\.spec\.ts$/.test(f)) by.push('playwright');
  if (/^docs\/plans\//.test(f)) by.push('pack');
  if (/^tools\/test-.*\.mjs$/.test(f) && (steps.includes(f) || wf.includes(f))) by.push('steps');
  if (/^tools\/[^/]*\.test\.mjs$/.test(f) && (steps.includes(f)||wf.includes(f))) by.push('steps');
  if (!by.length) by.push('NONE');
  (out[by.join('+')] ??= []).push(f);
}
for (const [k,v] of Object.entries(out)) console.log(k, v.length, k==='NONE'||k.includes('+')? '\n  '+v.join('\n  '):'');
