import fs from 'node:fs';
const R = fs.readdirSync('results').filter(f => f.endsWith('.json')).map(f => ({ i: +f.replace('.json',''), ...JSON.parse(fs.readFileSync('results/'+f,'utf8')) })).sort((a,b)=>a.i-b.i);
const isLoad = t => /^node::(.+)::\1@1$/.test(t) || /::\s*$/.test(t);
const detected = m => m.vitest === 'Killed' || m.vitest === 'Timeout' || m.node === 'Killed';
const agg = { sampledCases: 0, sKill: 0, sUnique: 0, sInCover: 0, allCases: 0, aKill: 0, aUnique: 0, aCover: 0, mutants: 0, killed: 0, minutes: 0, files: 0, sampledFiles: 0, sFilesNoUnique: 0 };
const rows = []; const perFileUnique = [];
const over = [];
for (const r of R) {
  if ((r.errors || []).some(e => /stryker exit (143|null)/.test(e))) { over.push(r); rows.push(`${String(r.i).padStart(2)} ${r.sampled.padEnd(66)} OVER BUDGET: the vitest run passed its 30-minute cap (${Object.keys(r.mutants).length} mutants instrumented, ${r.vitestFiles.length} vitest files)`); continue; }
  if ((r.errors || []).some(e => /No tests were executed/.test(e))) r.notes = 'every vitest importer mocks the subject wholesale; vitest part skipped';
  if (r.errors?.length && !Object.keys(r.tests).length) { rows.push(`${r.i} ${r.sampled}: ERROR ${r.errors[0].slice(0,120)}`); continue; }
  const tests = Object.fromEntries(Object.entries(r.tests).filter(([t]) => !isLoad(t)));
  const killers = new Map(); for (const [t, ks] of Object.entries(tests)) for (const k of new Set(ks)) killers.set(k, [...(killers.get(k)||[]), t]);
  const uniq = new Set(); for (const [k, ts] of killers) if (ts.length === 1) uniq.add(ts[0]);
  // greedy set cover of every mutant some case kills; ties prefer cases outside the sampled file, so the sampled file's share is not flattered
  const left = new Set(killers.keys()); const cover = new Set();
  while (left.size) { let best = null, bn = 0; for (const [t, ks] of Object.entries(tests)) { if (cover.has(t)) continue; const n = new Set(ks.filter(k => left.has(k))).size; if (n > bn || (n === bn && n > 0 && best && best.includes(r.sampled) && !t.includes(r.sampled))) { best = t; bn = n; } } if (!best) break; cover.add(best); for (const k of tests[best]) left.delete(k); }
  const names = Object.keys(tests); const mine = names.filter(t => t.split('::')[1] === r.sampled);
  const ms = Object.values(r.mutants); const kd = ms.filter(detected).length;
  const kill = names.filter(t => tests[t].length), mk = mine.filter(t => tests[t].length), mu = mine.filter(t => uniq.has(t)), mc = mine.filter(t => cover.has(t));
  agg.sampledCases += mine.length; agg.sKill += mk.length; agg.sUnique += mu.length; agg.sInCover += mc.length;
  agg.allCases += names.length; agg.aKill += kill.length; agg.aUnique += names.filter(t=>uniq.has(t)).length; agg.aCover += cover.size;
  agg.mutants += ms.length; agg.killed += kd; agg.minutes += r.minutes; agg.sampledFiles++; if (mine.length && !mu.length) agg.sFilesNoUnique++;
  // per test file in the run: does the file hold any unique kill?
  const files = [...new Set(names.map(t => t.split('::')[1]))];
  for (const f of files) { const fc = names.filter(t => t.split('::')[1] === f); perFileUnique.push({ run: r.i, f, cases: fc.length, unique: fc.filter(t=>uniq.has(t)).length, kill: fc.filter(t=>tests[t].length).length }); }
  rows.push(`${String(r.i).padStart(2)} ${r.sampled.padEnd(66)} mut ${String(ms.length).padStart(4)} det ${(100*kd/Math.max(1,ms.length)).toFixed(0).padStart(3)}% | own ${String(mine.length).padStart(3)} kill ${String(mk.length).padStart(3)} uniq ${String(mu.length).padStart(3)} cover ${String(mc.length).padStart(3)} | run ${String(names.length).padStart(4)} cases ${files.length} files, cover ${cover.size} | ${r.minutes.toFixed(1)}m${r.notes ? ' [' + r.notes.slice(0,40) + ']' : ''}${r.errors?.length && !r.notes ? ' ERR' : ''}`);
}
console.log(rows.join('\n'));
const pct = (a, b) => `${a}/${b} (${(100*a/Math.max(1,b)).toFixed(0)}%)`;
console.log(`\nSampled files' own cases: ${agg.sampledCases}; kill ≥1 mutant ${pct(agg.sKill, agg.sampledCases)}; hold a unique kill ${pct(agg.sUnique, agg.sampledCases)}; in the greedy minimal cover ${pct(agg.sInCover, agg.sampledCases)}`);
console.log(`All cases in the runs: ${agg.allCases}; kill ≥1 ${pct(agg.aKill, agg.allCases)}; unique ${pct(agg.aUnique, agg.allCases)}; minimal cover ${pct(agg.aCover, agg.allCases)}`);
console.log(`Over budget (excluded): ${over.length} item(s)`);
console.log(`Mutants ${agg.mutants}, detected ${pct(agg.killed, agg.mutants)}; ${agg.minutes.toFixed(0)} minutes; sampled files with no unique kill: ${agg.sFilesNoUnique}/${agg.sampledFiles}`);
const fu = perFileUnique; console.log(`Test files in runs: ${fu.length}; files with no unique kill: ${fu.filter(x=>!x.unique).length}; files killing nothing: ${fu.filter(x=>!x.kill).length}`);
fs.writeFileSync('perfile.json', JSON.stringify(fu));
