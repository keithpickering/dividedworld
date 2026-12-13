// node drive.mjs <index> : one sampled item -> results/<index>.json
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync, spawn } from 'node:child_process'; import os from 'node:os';
const REPO = new URL('../../../..', import.meta.url).pathname.replace(/\/$/, ''); const SCRIPTS = new URL('.', import.meta.url).pathname; const HERE = process.env.STUDY_WORK ?? os.tmpdir() + '/test-usefulness';
const items = JSON.parse(fs.readFileSync(`${HERE}/sample.json`,'utf8')).filter(p => !p.skipped);
const i = Number(process.argv[2]); const it = items[i];
const W = `${HERE}/work/${i}`; fs.rmSync(W, { recursive: true, force: true }); fs.mkdirSync(W, { recursive: true }); fs.mkdirSync(`${HERE}/results`, { recursive: true });
const stryker = `${REPO}/node_modules/.bin/stryker`;
const { dropGlobRanges } = await import(`${REPO}/tools/check-mutants.mjs`);
const mutateList = dropGlobRanges(it.mutate.map(file => ({ file, ranges: [[1, fs.readFileSync(`${REPO}/${file}`, 'utf8').split('\n').length]] })), f => fs.readFileSync(`${REPO}/${f}`, 'utf8'))
  .flatMap(c => c.ranges.length === 1 && c.ranges[0][0] === 1 ? [c.file] : c.ranges.map(([a, b]) => `${c.file}:${a}-${b}`));
const common = { mutate: mutateList, reporters: ['json'], inPlace: false, disableTypeChecks: false, checkers: [], allowConsoleColors: false, dryRunTimeoutMinutes: 15, logLevel: 'warn', timeoutMS: 10000 };
const out = { sampled: it.sampled, mutate: it.mutate, hubs: it.hubs, vitestFiles: it.vitest, nodeFiles: it.node, tests: {}, mutants: {}, errors: [] };
const t0 = Date.now();
function strykerRun(name, cfg) {
  const p = `${W}/${name}.conf.json`; fs.writeFileSync(p, JSON.stringify(cfg, null, 1));
  const r = spawnSync(stryker, ['run', p], { cwd: REPO, encoding: 'utf8', timeout: 30 * 60_000, maxBuffer: 1 << 28 });
  fs.writeFileSync(`${W}/${name}.log`, (r.stdout||'') + (r.stderr||''));
  return r;
}
// ---- vitest: Stryker perTest, bail off: killedBy lists every killing test
if (it.vitest.length) {
  const rep = `${W}/vitest.json`;
  const r = strykerRun('vitest', { ...common, testRunner: 'vitest', coverageAnalysis: 'perTest', disableBail: true, ignoreStatic: true, vitest: { configFile: 'vitest.config.ts' }, testFiles: it.vitest, jsonReporter: { fileName: rep }, tempDirName: `${W}/vsandbox`, cleanTempDir: true });
  if (!fs.existsSync(rep) && /No tests were executed/.test((r.stdout||'')+(r.stderr||''))) out.notes = 'every vitest importer mocks the subject wholesale; vitest part skipped';
  else if (!fs.existsSync(rep)) out.errors.push(`vitest stryker exit ${r.status}: ${(r.stderr||r.stdout||'').slice(-800)}`);
  else {
    const j = JSON.parse(fs.readFileSync(rep, 'utf8'));
    const names = {};
    for (const [f, tf] of Object.entries(j.testFiles || {})) for (const t of tf.tests) { names[t.id] = `vitest::${path.relative(REPO, path.resolve(REPO, f))}::${t.name}`; out.tests[names[t.id]] ??= []; }
    for (const [f, fr] of Object.entries(j.files)) for (const m of fr.mutants) {
      const key = `${f}:${m.location.start.line}:${m.location.start.column} ${m.mutatorName} #${m.id}`;
      out.mutants[m.id] = { key, vitest: m.status };
      for (const k of m.killedBy || []) out.tests[names[k] ?? `vitest::?::${k}`]?.push(m.id) ?? (out.tests[`vitest::?::${k}`] = [m.id]);
    }
  }
}
// ---- node: instrumented sandbox from a dry run, then each mutant through every node test file, per case
if (it.node.length) {
  const cmd = `node --experimental-strip-types --no-warnings=ExperimentalWarning --test ${it.node.join(' ')}`;
  const r = strykerRun('node', { ...common, testRunner: 'command', coverageAnalysis: 'off', commandRunner: { command: cmd }, dryRunOnly: true, jsonReporter: { fileName: `${W}/node.json` }, tempDirName: `${W}/nsandbox`, cleanTempDir: false });
  const sbRoot = `${W}/nsandbox`; const sb = fs.existsSync(sbRoot) ? fs.readdirSync(sbRoot).filter(d => d.startsWith('sandbox')).map(d => `${sbRoot}/${d}`)[0] : null;
  if (!sb) out.errors.push(`node dry run left no sandbox, exit ${r.status}: ${(r.stdout||'').slice(-800)}`);
  else {
    const ids = new Set(); for (const f of it.mutate) for (const m of fs.readFileSync(`${sb}/${f}`, 'utf8').matchAll(/stryMutAct_9fa48\("(\d+)"\)/g)) ids.add(m[1]);
    const run = (id) => new Promise((res) => {
      const env = { ...process.env }; delete env.NODE_TEST_CONTEXT; if (id != null) env.__STRYKER_ACTIVE_MUTANT__ = id;
      const c = spawn('node', ['--experimental-strip-types', '--no-warnings=ExperimentalWarning', '--test', '--test-timeout=20000', `--test-reporter=${SCRIPTS}reporter.mjs`, '--test-concurrency=1', ...it.node], { cwd: sb, env });
      let s = ''; c.stdout.on('data', d => s += d); const k = setTimeout(() => c.kill('SIGKILL'), 120_000);
      c.on('close', () => { clearTimeout(k); res(s.trim().split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } })); });
    });
    const key = (t) => `node::${path.relative(sb, t.file || '?')}::${t.name}@${t.line}`;
    const base = await run(null);
    for (const t of base) out.tests[key(t)] ??= [];
    const baseFail = base.filter(t => !t.ok).map(key); if (baseFail.length) out.errors.push(`node baseline failures: ${baseFail.slice(0,5).join(' | ')}`);
    const queue = [...ids]; const P = Math.max(1, os.cpus().length);
    await Promise.all(Array.from({ length: P }, async () => { for (let id; (id = queue.shift()) != null;) {
      const rs = await run(id); const failed = rs.filter(t => !t.ok).map(key).filter(k => !baseFail.includes(k));
      out.mutants[id] ??= { key: `#${id}` }; out.mutants[id].node = failed.length ? 'Killed' : 'Survived';
      for (const k of failed) (out.tests[k] ??= []).push(id);
    } }));
    fs.rmSync(sbRoot, { recursive: true, force: true });
  }
}
out.minutes = (Date.now() - t0) / 60000;
fs.writeFileSync(`${HERE}/results/${i}.json`, JSON.stringify(out));
const killed = Object.values(out.mutants).filter(m => m.vitest === 'Killed' || m.vitest === 'Timeout' || m.node === 'Killed').length;
console.log(`${i} ${it.sampled}: ${Object.keys(out.mutants).length} mutants, ${killed} killed, ${Object.keys(out.tests).length} cases, ${out.minutes.toFixed(1)} min${out.errors.length ? ' ERR ' + out.errors.join(' / ').slice(0, 300) : ''}`);
