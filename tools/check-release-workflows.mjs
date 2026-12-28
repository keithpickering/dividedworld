/**
 * The shape of the daily release, held by a build check.
 *
 *   node tools/check-release-workflows.mjs
 *
 * Production moves once a day, in `.github/workflows/release.yml`, and nowhere else (design
 * docs/plans/2026-11-05-daily-release-design.md, sections 1 and 3): the candidate is main's head,
 * it is built, its SQL suite and e2e flows run, and only then does `production` fast-forward to
 * it. Netlify builds `production`. The release is a handful of `needs:` edges, a ref passed
 * down to three called workflows and a push that must never force, and a quiet edit to any one
 * of them (a dropped job, a `--force`, a second workflow that also pushes, a production-only
 * build command) leaves the site deploying something the tests never saw. This check fails the
 * build on each; its rules R1 to R7 are the design's section 4. R8 and R9 are not the release's.
 * R10 to R13 are the backend design's section 4 (docs/plans/2026-11-12-release-backend-design.md),
 * whose own numbers R8 to R11 were taken here: its R8 is R10, its R9 is R11, its R10 is R12 and
 * its R11 is R13. R1's chain there grows to build, sql, web, schema, functions, seed, promote.
 * R6 as the owner narrowed it (#1215, option 1, 2026-11-27): "No workflow but `release.yml` names `production` as a push target,
 * and no workflow but `migration-order.yml` runs on `push`; that one runs on `push` to `main` only, reads `contents` and nothing
 * else, and names no secret and no Environment."
 * R8: the Postgres every workflow's service starts is named by version and digest, and is one
 * string across all of them. The `postgres:17` tag moved from 17.11 to 17.12 on 2026-11-12 and
 * every SQL run failed (issue #596), and two workflows that must name one image are two lists
 * that must agree, which a workflow file cannot check of another. R9 holds the e2e shards in
 * web.yml: the job that runs `npm run test:e2e` has a matrix whose only key is `shard`, a list
 * that is exactly 1 to n in order, and a command that is exactly `--cost-shard=${{ matrix.shard }}/${{ strategy.job-total }}`
 * (the shards are cut by cost, tools/e2e-cost.mjs, not by Playwright's `--shard` count), so the matrix is the one list. A list with a gap, or a command whose total is larger than the
 * list, runs fewer tests and stays green (issue #605), and a second matrix key would multiply
 * `job-total`.
 *
 * R10: only `schema`, `functions` and `seed` name `environment: production`, and each does, so
 * the secrets are readable by no pull-request workflow. R11: only those three jobs name the four
 * Supabase and jobs-key secrets, and no other workflow does; they come through `env:`, never
 * inside a `run:` line. R12: no workflow runs `--include-all`, `db reset` or `functions delete`,
 * and no backend job traces its shell (`set -x`), which would print a secret. R13: `schema` runs
 * check-deployed-migrations --before, then `db push`, then the check --after, then
 * tools/release/seed-database.ts (the seed before the functions, release-order design D3), in that
 * order, and each backend job checks out the candidate. R11 also reads everything outside the jobs, release.yml's
 * top level included; R12 also reads a `bash -x` shell named by a step, a job's or the workflow's
 * `defaults.run.shell` and `--debug` in a backend job. R14 (the design's D8): the seed job goes red on
 * anything but a 200, so its curl writes the status (`-w '%{http_code}'`), the step compares it to 200,
 * and `--fail`, `--fail-with-body` and `-f` never decide, since they pass any 2xx or 3xx and a 302 would
 * seed nothing and let `promote` move the site. R15 (docs/plans/2026-11-15-warm-reads-design.md, section 3):
 * `release.yml` runs `tools/check-data-api.mjs` exactly once (in a job with no `strategy`), with `--set` and a
 * `--declared <file>` that exists (the one spelling the tool parses, read after a trailing comment is cut off), in a
 * job that names `environment: production`, and no other workflow runs it. Without the step the Data API's pool
 * drifts back to automatic unnoticed and a page's kept plan has no connection to be used again on; without `--set`
 * the step only reads; a second runner would write the pool from a workflow that holds no secret.
 *
 * R16 holds the SQL shards in sql.yml as R9 holds the e2e ones (docs/plans/2026-11-25-sql-suite-split-design.md, section 5):
 * the job that runs `npm run test:sql` has a matrix whose only key is `shard`, a list that is exactly 1 to n, fail-fast
 * off so a failed shard still reports, a command whose total is `${{ strategy.job-total }}` and that writes a report, and
 * an upload of that report named `sql-report-<shard>` that runs when the shard failed. A job `sql-total` needs the shards,
 * runs when one failed (`always()`, and not for a draft, as the shards are not run), reads their result, downloads every
 * report and gathers them (`node tools/test-sql.mjs --gather=<dir>`), which fails unless every file on disk ran. Without
 * it a gap in the list, or a shard that never reported, loses files and stays green.
 *
 * R16 also holds: the shards' job `if` is exactly the draft-skip condition, `sql-total`'s is exactly `always() && (<draft-skip>)`
 * (parentheses required), the upload's is exactly `always()` with `if-no-files-found: error`, `continue-on-error` appears nowhere
 * in sql.yml, the result step's run is exactly `[ "$SHARDS" = success ]`, and both jobs' `timeout-minutes` is present and at most 30,
 * so the limit cannot creep back up unnoticed. No `sql-total` step has `if`, `shell`, `working-directory` or
 * `continue-on-error`, no `defaults` appears, and the gather and result steps' `run` is exactly their one command.
 *
 * R17 holds `.github/workflows/job-health.yml` (the hourly check of the scheduled jobs, apart from Release so that a stopped job never
 * holds a release), and R10, R11 and R12 allow it exactly one job: `check`, in the `production` Environment, reading SUPABASE_DB_URL
 * and no other secret through `env:`, never traced. It runs on `schedule` (cron `7 * * * *`) and `workflow_dispatch` and on nothing
 * else: a `pull_request`, `pull_request_target` or `push` trigger would let a run that is not the owner's read the database URL.
 * Its steps are a checkout, Node, `npm ci`, `psql --version` and the one command `node tools/check-job-health.mjs --db "$SUPABASE_DB_URL"`.
 * Keys are whitelisted: the workflow's are `name`, `on`, `permissions` (exactly `{ contents: read }`), `concurrency` and `jobs`; the job's
 * are `runs-on` (exactly `ubuntu-latest`), `environment`, `timeout-minutes` (a number) and `steps`; a step's are `name`, `uses`, `with`,
 * `run` and `env`. So no `shell`, `defaults`, `working-directory`, `container`, `services` or other key can send the secret elsewhere.
 * R8 only reads workflows that declare a Postgres service, and this one declares none.
 *
 * R18 holds the `prices` job in release.yml (docs/plans/2026-12-10-build-wait-design.md, section 4), the one job that writes to main. It
 * needs `candidate` and `web`, and no job needs it but `report`, so a red one never holds the release. Its `permissions` are exactly
 * `{ contents: write, issues: write }`, it names no `environment`, and its only secret expression is `github.token` (no `secrets`
 * anywhere in it, and no `${{ }}` inside a `run:` line). Every `git push` line in it is exactly `git push origin HEAD:refs/heads/main`,
 * so no force, no `+`, no delete and no other ref; its checkout's `ref` is `main`; `continue-on-error` appears nowhere in it; its
 * actions are checkout, setup-node and download-artifact alone, and no line of it names `git/refs` or `git update-ref`, so neither
 * an action nor the refs API can move main another way; and no other job of release.yml and no other workflow pushes to main.
 *
 * R19 holds every artifact a job gathers (#1256): an `upload-artifact` step whose name a `download-artifact` step of any workflow could
 * match has `overwrite: true`. A re-run keeps the artifacts of the attempts before it, and the download takes the highest id of a name,
 * which is not always the newest, so without it a shard that failed and then passed could still be read as failed. With it the upload
 * deletes the report it replaces, and a shard that was not re-run keeps the one it has. An upload that nothing gathers is left alone.
 *
 * Carried from currents' check of the same name, cut down: its state paths, ignore script,
 * alive check and cockpit reference stay behind.
 *
 * `problems(files)` is pure: `files` maps a repository path to its text (every
 * `.github/workflows/*.yml` and `netlify.toml`), and it returns one string per broken rule,
 * each naming the file and the rule. The CLI reads the files from disk and exits 1 on any.
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const WORKFLOWS = '.github/workflows';
const RELEASE = `${WORKFLOWS}/release.yml`;
const CALLED = ['build', 'sql', 'web'];
const BACKEND = ['schema', 'functions', 'seed'];
/** The hourly job-health check (docs/plans/2026-11-20-job-health-design.md, section 3): one job, one secret, never a pull-request run. */
const JOB_HEALTH = `${WORKFLOWS}/job-health.yml`;
const JH_JOB = 'check';
const JH_SECRET = 'SUPABASE_DB_URL';
const JH_CRON = '7 * * * *';
const JH_COMMAND = 'node tools/check-job-health.mjs --db "$' + JH_SECRET + '"';
const JH_RUNS = ['npm ci --no-audit --no-fund', 'psql --version', JH_COMMAND];
const JH_USES = ['actions/checkout', 'actions/setup-node'];
/** Each action's version, anchored, and the `with` keys it may carry: none for checkout, two for setup-node. */
const JH_USES_RE = { 'actions/checkout': /^actions\/checkout@[\w.-]+$/, 'actions/setup-node': /^actions\/setup-node@[\w.-]+$/ };
const JH_WITH = { 'actions/checkout': [], 'actions/setup-node': ['node-version', 'cache'] };
const JH_ENV = '${{ secrets.' + JH_SECRET + ' }}';
/**
 * The one workflow that may run on push (#1215, the owner's answer, option 1, 2026-11-27): the migration-order check on
 * every push to main (docs/plans/2026-11-27-release-order-design.md, D2). R6 holds it to main only, read-only, no secret, no Environment.
 */
const MIGRATION_ORDER = `${WORKFLOWS}/migration-order.yml`;
const JOBS = ['candidate', 'build', 'sql', 'web', ...BACKEND, 'promote', 'report'];
const SECRET_NAMES = ['SUPABASE_ACCESS_TOKEN', 'SUPABASE_DB_URL', 'SUPABASE_PROJECT_REF', 'KAYFABB_JOBS_KEY'];
const SECRET_NAME = new RegExp(`\\b(?:${SECRET_NAMES.join('|')})\\b`);
const SECRET_NAME_G = new RegExp(SECRET_NAME.source, 'g');
/** A job that holds the production Environment's secrets: release.yml's three, and job-health.yml's one. */
const isBackendJob = (path, jobName) => (path === RELEASE && BACKEND.includes(jobName)) || (path === JOB_HEALTH && jobName === JH_JOB);
const SHA = '${{ needs.candidate.outputs.sha }}';
const REF = '${{ inputs.ref }}';
/**
 * `push` as git's subcommand, after any global options (`git -C . push`, `git -c k=v push`), and
 * never a word later in another command's arguments (`git commit -m "fix push"`).
 */
const GIT_PUSH = /\bgit(?:\s+(?:-[Cc]\s+\S+|--?[\w-]+(?:=\S+)?))*\s+push\b/;

/** A Postgres image: Docker's official one, under any of its three names. */
const POSTGRES_IMAGE = /^(?:(?:docker\.io\/)?library\/)?postgres(?:[:@]|$)/;
/** The one accepted spelling: a version tag and the digest Docker actually pulls by. */
const PINNED_POSTGRES = /^(?:(?:docker\.io\/)?library\/)?postgres:[0-9][\w.-]*@sha256:[0-9a-f]{64}$/;

/** An artifact's name or a download's pattern as a list of characters, `null` for "any run of characters": an expression, or a glob's `*`. */
const nameParts = (text, glob) => {
  /* A glob with more than `*` in it (a brace list, a class) is read as matching anything, so it can only ask for more. */
  if (glob && /[?[\]{}()!+@]/.test(text.replace(/\$\{\{[\s\S]*?\}\}/g, ''))) return [null];
  return text.split(/(\$\{\{[\s\S]*?\}\})/).flatMap((t, k) => (k % 2 ? [null] : [...t].map((c) => (glob && c === '*' ? null : c))));
};
/** Whether some one name fits both. @param {(string | null)[]} a @param {(string | null)[]} b @returns {boolean} */
const canMatch = (a, b) => {
  if (!a.length || !b.length) return [...a, ...b].every((c) => c === null);
  if (a[0] === null) return canMatch(a.slice(1), b) || canMatch(a, b.slice(1));
  if (b[0] === null) return canMatch(a, b.slice(1)) || canMatch(a.slice(1), b);
  return a[0] === b[0] && canMatch(a.slice(1), b.slice(1));
};

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
/** The trigger names a workflow's `on:` declares, whether it is a string, a list or a map. */
const triggers = (doc) => {
  const on = doc?.on;
  return isObj(on) ? Object.keys(on) : list(on).map(String);
};
const checkoutSteps = (job) => list(job?.steps).filter((s) => String(s?.uses ?? '').startsWith('actions/checkout'));
/** A step's shell with its comment lines gone and backslash continuations joined. */
const shellLines = (step) =>
  String(step?.run ?? '')
    .replace(/\\\n/g, ' ')
    .split('\n')
    .filter((l) => !/^\s*#/.test(l));

/** @param {Record<string,string>} files @returns {string[]} */
// A shell named with an x among its single-dash flags, in any flag group: `bash -x {0}`, `bash --noprofile -e -x {0}`, `sh -eux {0}`.
const TRACING_SHELL = /\b(ba)?sh\b(\s+\S+)*?\s+-[a-z]*x[a-z]*(\s|$)/;

export function problems(files, exists = (p) => fs.existsSync(p)) {
  const out = [];
  const docs = {};
  const paths = Object.keys(files).filter((p) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(p)).sort();
  for (const path of paths) {
    try {
      docs[path] = parse(files[path]);
    } catch (e) {
      out.push(`${path}: does not parse as YAML (${String(e.message).split('\n')[0]})`);
    }
    if (path in docs && !isObj(docs[path])) {
      out.push(`${path}: does not parse into a workflow (not a mapping)`);
      delete docs[path];
    }
  }

  // R1 to R4: the release.
  const rel = docs[RELEASE];
  if (!rel) {
    if (!(RELEASE in files)) out.push(`${RELEASE}: R1 the release workflow is missing`);
  } else {
    const jobs = isObj(rel.jobs) ? rel.jobs : {};
    const missing = JOBS.filter((j) => !isObj(jobs[j]));
    const chain = [['sql', 'build'], ['web', 'sql'], ['schema', 'web'], ['functions', 'schema'], ['seed', 'functions'], ['promote', 'seed']];
    const broken = chain.filter(([job, before]) => isObj(jobs[job]) && !list(jobs[job].needs).includes(before));
    const bad1 = [
      ...(missing.length ? [`jobs missing: ${missing.join(', ')}`] : []),
      ...broken.map(([j, b]) => `the chain build -> sql -> web -> schema -> functions -> seed -> promote is broken: ${j} does not need ${b}`),
    ];
    if (bad1.length) out.push(`${RELEASE}: R1 ${bad1.join('; ')}`);

    const bad = [];
    for (const name of CALLED) {
      const job = jobs[name];
      if (!isObj(job)) continue;
      if (job.uses !== `./${WORKFLOWS}/${name}.yml`) bad.push(`${name} calls ${JSON.stringify(job.uses)}, not ./${WORKFLOWS}/${name}.yml`);
      if (job.with?.ref !== SHA) bad.push(`${name} passes ref ${JSON.stringify(job.with?.ref)}, not ${SHA}`);
    }
    if (bad.length) out.push(`${RELEASE}: R2 ${bad.join('; ')}`);

    if (isObj(jobs.promote)) {
      const promote = jobs.promote;
      const bad3 = [];
      const pushes = list(promote.steps).flatMap(shellLines).filter((l) => GIT_PUSH.test(l));
      if (!pushes.length) bad3.push('has no git push');
      for (const line of pushes) {
        if (/--force/.test(line)) bad3.push(`forces its push (${line.trim()})`);
        if (/\s-[A-Za-z]*f[A-Za-z]*(\s|$)/.test(line)) bad3.push(`passes -f (${line.trim()})`);
        if (/(^|[\s"'])\+|:\+/.test(line.replace(/\$\{\{[^}]*\}\}/g, 'X'))) bad3.push(`pushes a + refspec (${line.trim()})`);
        if (/(^|\s)(--delete|--mirror|--prune|-[A-Za-z]*d[A-Za-z]*)(\s|$)/.test(line)) bad3.push(`deletes or mirrors refs (${line.trim()})`);
        if (!/[^\s"':]:refs\/heads\/production(["'\s]|$)/.test(line.replace(/\$\{\{[^}]*\}\}/g, 'X'))) bad3.push(`does not push to refs/heads/production (${line.trim()})`);
      }
      const perms = promote.permissions;
      if (!isObj(perms) || Object.keys(perms).length !== 1 || perms.contents !== 'write') {
        bad3.push(`permissions are ${JSON.stringify(perms)}, not exactly { contents: write }`);
      }
      if (bad3.length) out.push(`${RELEASE}: R3 promote ${bad3.join('; ')}`);
    }

    // Nothing else in the release pushes: a push anywhere but promote is a way to move a ref unseen.
    const strays = Object.entries(jobs)
      .filter(([name]) => name !== 'promote' && name !== 'prices')
      .filter(([, job]) => list(job?.steps).flatMap(shellLines).some((l) => GIT_PUSH.test(l)))
      .map(([name]) => name);
    if (strays.length) out.push(`${RELEASE}: R3 job ${strays.join(', ')} has a git push; only promote and prices push (prices, to main, under R18)`);

    const on = triggers(rel).sort();
    const dispatch = isObj(rel.on) ? rel.on.workflow_dispatch : undefined;
    const schedule = isObj(rel.on) ? rel.on.schedule : undefined;
    const bad4 = [];
    if (on.join(',') !== 'schedule,workflow_dispatch') bad4.push(`runs on ${on.join(', ') || 'nothing'}, not exactly schedule and workflow_dispatch`);
    else {
      if (!list(schedule).length) bad4.push('has an empty schedule');
      if (isObj(dispatch) && ('inputs' in dispatch)) bad4.push('its workflow_dispatch takes inputs');
    }
    if (bad4.length) out.push(`${RELEASE}: R4 ${bad4.join('; ')}`);
  }

  // R5: the called workflows.
  for (const name of CALLED) {
    const path = `${WORKFLOWS}/${name}.yml`;
    if (!(path in files)) {
      out.push(`${path}: R5 the workflow is missing`);
      continue;
    }
    const doc = docs[path];
    if (!doc) continue;
    const call = isObj(doc.on) ? doc.on.workflow_call : undefined;
    const ref = isObj(call) && isObj(call.inputs) ? call.inputs.ref : undefined;
    const bad5 = [];
    if (!isObj(doc.on) || !('workflow_call' in doc.on)) bad5.push('takes no workflow_call');
    else if (!isObj(ref) || ref.type !== 'string' || ref.required !== true) bad5.push('workflow_call has no required string input ref');
    const checkouts = Object.values(isObj(doc.jobs) ? doc.jobs : {}).flatMap(checkoutSteps);
    if (!checkouts.length) bad5.push('has no checkout');
    if (checkouts.some((s) => s.with?.ref !== REF)) bad5.push(`a checkout does not read ref: ${REF}`);
    if (bad5.length) out.push(`${path}: R5 ${bad5.join('; ')}`);
  }

  // R6: production moves in release.yml and nowhere else, and nothing runs on push but migration-order.yml,
  // which runs on push to main only, reads contents and nothing else, and names no secret and no Environment.
  for (const [path, doc] of Object.entries(docs)) {
    const bad6 = [];
    if (path !== MIGRATION_ORDER) {
      if (triggers(doc).includes('push')) bad6.push('runs on push');
    } else {
      const on = triggers(doc);
      const push = isObj(doc.on) ? doc.on.push : undefined;
      const branches = isObj(push) ? push.branches : undefined;
      if (on.join(',') !== 'push') bad6.push(`runs on ${on.join(', ') || 'nothing'}, not on push alone`);
      if (!isObj(doc.on) || !isObj(push) || Object.keys(push).join(',') !== 'branches' || !Array.isArray(branches) || branches.length !== 1 || branches[0] !== 'main') {
        bad6.push(`push must be exactly { branches: [main] }, with no other branch, tags, paths or ignore (it is ${JSON.stringify(isObj(doc.on) ? doc.on.push ?? null : doc.on)})`);
      }
      const readOnly = (perms) => isObj(perms) && Object.keys(perms).length === 1 && perms.contents === 'read';
      if (!readOnly(doc.permissions)) bad6.push(`permissions are ${JSON.stringify(doc.permissions)}, not exactly { contents: read }`);
      for (const [jobName, job] of Object.entries(isObj(doc.jobs) ? doc.jobs : {})) {
        if (job?.permissions !== undefined && !readOnly(job.permissions)) bad6.push(`job ${jobName} permissions are ${JSON.stringify(job.permissions)}, not exactly { contents: read }`);
        if (job?.environment !== undefined) bad6.push(`job ${jobName} names an Environment`);
      }
      if (/\bsecrets\b/.test(JSON.stringify(doc))) bad6.push('names a secret (any `secrets` context)');
    }
    if (path !== RELEASE) {
      for (const [jobName, job] of Object.entries(isObj(doc.jobs) ? doc.jobs : {})) {
        for (const step of list(job?.steps)) {
          const lines = shellLines(step);
          const text = lines.join('\n');
          const pushes = lines.some((l) => GIT_PUSH.test(l));
          const env = JSON.stringify(step?.env ?? {});
          if ((pushes && (/production/.test(text) || /production/.test(env))) || /refs\/heads\/production/.test(text)) {
            bad6.push(`job ${jobName} pushes to production`);
          }
          const withs = Object.values(isObj(step?.with) ? step.with : {}).map(String);
          if (withs.some((v) => /^(refs\/heads\/)?production$/.test(v.trim()))) bad6.push(`job ${jobName} names production in a step's inputs`);
        }
      }
    }
    if (bad6.length) out.push(`${path}: R6 ${[...new Set(bad6)].join('; ')}`);
  }

  // R7: no netlify.toml context sets its own build command.
  if (typeof files['netlify.toml'] === 'string') {
    let table = '';
    const ctx = new Set();
    for (const line of files['netlify.toml'].split('\n')) {
      const head = line.match(/^\s*\[\[?\s*([^\]]+?)\s*\]\]?\s*(#.*)?$/);
      if (head) table = head[1];
      else if (/^context\./.test(table) && /^\s*command\s*=/.test(line)) ctx.add(`[${table}]`);
    }
    if (ctx.size) out.push(`netlify.toml: R7 ${[...ctx].join(', ')} sets its own command; production must build what a branch deploy builds`);
  }

  // R8: every Postgres service image is `postgres:<version>@sha256:<digest>`, one string in all.
  // A Postgres image is Docker's official one under any of its names (`postgres`,
  // `library/postgres`, `docker.io/library/postgres`), with any tag or digest after it. Other
  // images (redis, another publisher's such as supabase/postgres) are not held to it.
  const pinned = new Map();
  for (const [path, doc] of Object.entries(docs)) {
    for (const [jobName, job] of Object.entries(isObj(doc.jobs) ? doc.jobs : {})) {
      for (const [svc, def] of Object.entries(isObj(job?.services) ? job.services : {})) {
        const image = String(def?.image ?? '');
        if (!POSTGRES_IMAGE.test(image)) continue;
        const where = `${path}: R8 job ${jobName} service ${svc}`;
        if (!PINNED_POSTGRES.test(image)) out.push(`${where} image ${JSON.stringify(image)} is not postgres:<version>@sha256:<64 hex>`);
        else pinned.set(`${path} job ${jobName} service ${svc}`, image);
      }
    }
  }
  if (new Set(pinned.values()).size > 1) {
    const by = [...pinned].map(([where, image]) => `${where} is ${image}`);
    out.push(`${WORKFLOWS}: R8 the Postgres images differ: ${by.join('; ')}`);
  }

  // R9: web.yml's e2e shards are one list, and the command takes its total from it.
  const web = docs[`${WORKFLOWS}/web.yml`];
  if (web) {
    const path = `${WORKFLOWS}/web.yml`;
    const isE2e = (s) => /npm run test:e2e/.test(String(s?.run ?? ''));
    const jobs = Object.values(isObj(web.jobs) ? web.jobs : {}).filter((j) => list(j?.steps).some(isE2e));
    if (!jobs.length) out.push(`${path}: R9 no job runs npm run test:e2e; the release would run no e2e`);
    for (const job of jobs) {
      const matrix = job.strategy?.matrix;
      const bad9 = [];
      const keys = isObj(matrix) ? Object.keys(matrix) : [];
      if (keys.length !== 1 || keys[0] !== 'shard') bad9.push(`its matrix's only key must be shard (it has ${keys.join(', ') || 'no matrix'})`);
      const shard = isObj(matrix) ? matrix.shard : undefined;
      if (keys.includes('shard') && !(Array.isArray(shard) && shard.length >= 1 && shard.every((v, i) => v === i + 1))) {
        bad9.push(`the shard list must be the integers 1 to n in order, with no gap or repeat (it is ${JSON.stringify(shard)})`);
      }
      for (const step of list(job.steps).filter(isE2e)) {
        // The whole command, not a part of it: a digit after the total, a second shard flag, or the
        // flag behind a `#` would each run fewer tests and stay green; the old `--shard=` would cut by count.
        if (String(step.run).trim() !== 'npm run test:e2e -- --cost-shard=${{ matrix.shard }}/${{ strategy.job-total }}') {
          bad9.push('the command must be exactly npm run test:e2e -- --cost-shard=${{ matrix.shard }}/${{ strategy.job-total }}');
        }
      }
      if (bad9.length) out.push(`${path}: R9 the e2e job: ${bad9.join('; ')}`);
    }
  }

  // R16: sql.yml's shards are one list, and sql-total gathers every report.
  const sqlDoc = docs[`${WORKFLOWS}/sql.yml`];
  if (sqlDoc) {
    // An `if` compared as written less its `${{ }}` wrapper and extra whitespace.
    const normIf = (v) => String(v ?? '').trim().replace(/^\$\{\{\s*([\s\S]*?)\s*\}\}$/, '$1').replace(/\s+/g, ' ').trim();
    const DRAFT_SKIP = "github.event_name != 'pull_request' || github.event.pull_request.draft == false";
    const hasContinue = (v) => JSON.stringify(v ?? {}).includes('"continue-on-error"');
    const hasDefaults = [sqlDoc, ...Object.values(isObj(sqlDoc.jobs) ? sqlDoc.jobs : {})].some((x) => isObj(x) && 'defaults' in x);
    if (hasDefaults) out.push(`${WORKFLOWS}/sql.yml: R16 defaults appears (a workflow's or a job's); it could change the shell every step runs in`);
    if (hasContinue(sqlDoc)) out.push(`${WORKFLOWS}/sql.yml: R16 continue-on-error appears; a failed job or step must stay failed`);
    const path = `${WORKFLOWS}/sql.yml`;
    const isSuite = (s) => /npm run test:sql/.test(String(s?.run ?? ''));
    const jobsOf = isObj(sqlDoc.jobs) ? sqlDoc.jobs : {};
    const suiteJobs = Object.entries(jobsOf).filter(([, j]) => list(j?.steps).some(isSuite));
    if (!suiteJobs.length) out.push(`${path}: R16 no job runs npm run test:sql; the release would run no SQL suite`);
    const COMMAND = 'npm run test:sql -- --shard=${{ matrix.shard }}/${{ strategy.job-total }} --report=';
    for (const [shardJobName, job] of suiteJobs) {
      const matrix = job.strategy?.matrix;
      const bad16 = [];
      const keys = isObj(matrix) ? Object.keys(matrix) : [];
      if (keys.length !== 1 || keys[0] !== 'shard') bad16.push(`its matrix's only key must be shard (it has ${keys.join(', ') || 'no matrix'})`);
      const shard = isObj(matrix) ? matrix.shard : undefined;
      if (keys.includes('shard') && !(Array.isArray(shard) && shard.length >= 1 && shard.every((v, i) => v === i + 1))) {
        bad16.push(`the shard list must be the integers 1 to n in order, with no gap or repeat (it is ${JSON.stringify(shard)})`);
      }
      if (normIf(job.if) !== DRAFT_SKIP) bad16.push(`the shards' job (${shardJobName}) if must be exactly ${DRAFT_SKIP}`);
      if (!(typeof job['timeout-minutes'] === 'number' && job['timeout-minutes'] <= 30)) bad16.push('timeout-minutes must be present and at most 30 on the shards');
      if (job.strategy?.['fail-fast'] !== false) bad16.push('fail-fast must be false, or one failed shard cancels the others before they report');
      for (const step of list(job.steps).filter(isSuite)) {
        const run = String(step.run).trim();
        if (!(run.startsWith(COMMAND) && /^\S+$/.test(run.slice(COMMAND.length).replace(/\$\{\{[^}]*\}\}/g, 'X')))) {
          bad16.push(`the command must be exactly ${COMMAND}<path>`);
        }
      }
      const uploads = list(job.steps).filter((st) => String(st?.uses ?? '').startsWith('actions/upload-artifact'));
      if (!uploads.some((st) => st.with?.name === 'sql-report-${{ matrix.shard }}' && normIf(st.if) === 'always()' && st.with?.['if-no-files-found'] === 'error')) {
        bad16.push('no upload-artifact step named sql-report-${{ matrix.shard }} with if exactly always() and if-no-files-found: error, so a failed shard would leave no report, or an absent one would pass');
      }
      for (const st of list(job.steps).filter((x) => /test-sql-drift\.mjs/.test(String(x?.run ?? '')))) {
        if (!/matrix\.shard\s*==\s*1\b/.test(String(st.if ?? ''))) bad16.push('test-sql-drift.mjs must run in the first shard only (if: matrix.shard == 1)');
      }
      const total = jobsOf['sql-total'];
      if (!isObj(total)) bad16.push('there is no sql-total job to gather the reports');
      else {
        if (!list(total.needs).includes(shardJobName)) bad16.push(`sql-total does not need ${shardJobName}, the shards' job (needs: ${JSON.stringify(total.needs ?? null)})`);
        if (normIf(total.if) !== `always() && (${DRAFT_SKIP})`) bad16.push(`sql-total if must be exactly always() && (${DRAFT_SKIP}), with the parentheses, so it runs when a shard failed and not for a draft`);
        if (!(typeof total['timeout-minutes'] === 'number' && total['timeout-minutes'] <= 30)) bad16.push('timeout-minutes must be present and at most 30 on sql-total');
        const resultSteps = list(total.steps).filter((st) => JSON.stringify(st ?? {}).includes(`needs.${shardJobName}.result`));
        if (!resultSteps.some((st) => String(st.run ?? '').trim() === '[ "$SHARDS" = success ]'
          && st.if === undefined && normIf(st.env?.SHARDS) === `needs.${shardJobName}.result`)) {
          bad16.push(`sql-total result step: a step with no if must run [ "$SHARDS" = success ] with SHARDS from needs.${shardJobName}.result, so a cancelled or skipped shard turns it red`);
        }
        const downloads = list(total.steps).filter((st) => String(st?.uses ?? '').startsWith('actions/download-artifact'));
        const dl = downloads.find((st) => st.with?.pattern === 'sql-report-*' && st.with?.['merge-multiple'] === true && typeof st.with?.path === 'string');
        if (!dl) bad16.push('sql-total has no download-artifact step with pattern: sql-report-*, merge-multiple: true and a path');
        for (const st of list(total.steps)) {
          for (const k of ['if', 'shell', 'working-directory', 'continue-on-error']) {
            if (isObj(st) && k in st) bad16.push(`a sql-total step has ${k} (${JSON.stringify(st.run ?? st.uses ?? '')}); none may, or it could be skipped or always pass`);
          }
        }
        const gathers = list(total.steps).filter((st) => /--gather\b/.test(String(st?.run ?? '')));
        const dir = dl?.with?.path;
        if (!gathers.some((st) => String(st.run).trim() === `node tools/test-sql.mjs --gather=${dir}` && dir)) {
          bad16.push(`sql-total must run node tools/test-sql.mjs --gather=<the directory it downloaded to${dir ? `: ${dir}` : ''}>`);
        }
      }
      if (bad16.length) out.push(`${path}: R16 the ${shardJobName} job: ${bad16.join('; ')}`);
    }
  }

  // R10: the Environment holding the secrets is named by the three backend jobs and job-health's one, and no other.
  if (docs[RELEASE]) {
    const rj = isObj(docs[RELEASE].jobs) ? docs[RELEASE].jobs : {};
    for (const name of BACKEND) if (!isObj(rj[name])) out.push(`${RELEASE}: R10 job ${name} is missing, so nothing declares environment production for it`);
  }
  for (const [path, doc] of Object.entries(docs)) {
    for (const [jobName, job] of Object.entries(isObj(doc.jobs) ? doc.jobs : {})) {
      const env = job?.environment;
      const named = typeof env === 'string' ? env : isObj(env) ? env.name : undefined;
      const isBackend = isBackendJob(path, jobName);
      if (isBackend && named !== 'production') out.push(`${path}: R10 job ${jobName} declares environment ${JSON.stringify(named)}, not production`);
      if (!isBackend && env !== undefined) out.push(`${path}: R10 job ${jobName} names an environment; only schema, functions and seed in release.yml, and check in job-health.yml, do`);
    }
  }

  // R11: the secrets' names appear in the three backend jobs and job-health's one and nowhere else, and only in `env:`.
  // job-health's job may name SUPABASE_DB_URL and no other secret.
  for (const [path, doc] of Object.entries(docs)) {
    const found = new Set();
    const text = (v) => JSON.stringify(v ?? {});
    for (const [jobName, job] of Object.entries(isObj(doc.jobs) ? doc.jobs : {})) {
      const isBackend = isBackendJob(path, jobName);
      if (!isBackend && SECRET_NAME.test(text(job))) found.add(`job ${jobName} names a secret; only schema, functions and seed in release.yml, and check in job-health.yml, may`);
      if (isBackend) {
        for (const step of list(job?.steps)) {
          if (/\$\{\{\s*secrets\./.test(String(step?.run ?? ''))) found.add(`job ${jobName} puts \${{ secrets.* }} inside a run line; pass it through env:`);
          for (const [k, v] of Object.entries(isObj(step?.env) ? step.env : {})) {
            const m = String(v).match(/^\$\{\{\s*secrets\.(\w+)\s*\}\}$/);
            if (SECRET_NAMES.includes(k) && !(m && m[1] === k)) found.add(`job ${jobName} env ${k} is not \${{ secrets.${k} }}`);
          }
        }
        if (SECRET_NAME.test(text({ ...job, steps: undefined })) ) found.add(`job ${jobName} names a secret outside a step's env`);
        if (path === JOB_HEALTH) {
          const others = new Set([
            ...[...text(job).matchAll(SECRET_NAME_G)].map((m) => m[0]),
            ...[...text(job).matchAll(/secrets\.(\w+)/g)].map((m) => m[1]),
          ]);
          others.delete(JH_SECRET);
          for (const n of others) found.add(`job ${jobName} names ${n}; job-health.yml may name ${JH_SECRET} only`);
        }
      }
    }
    // Everything outside the jobs, release.yml's own top level included.
    const top = text({ ...doc, jobs: undefined });
    if (SECRET_NAME.test(top) || (path === JOB_HEALTH && /secrets\./.test(top))) found.add('names a secret outside a job');
    // job-health.yml: each `secrets` anywhere in it, as a context, a function's argument or an index, is exactly secrets.SUPABASE_DB_URL.
    if (path === JOB_HEALTH) {
      const all = JSON.stringify(doc);
      const bare = (all.match(/\bsecrets\b/g) ?? []).length;
      const named = (all.match(new RegExp(`\\bsecrets\\.${JH_SECRET}\\b`, 'g')) ?? []).length;
      if (bare !== named) found.add(`a \`secrets\` is not exactly secrets.${JH_SECRET} (toJSON(secrets), secrets['X'] and secrets[format(...)] are refused)`);
    }
    if (found.size) out.push(`${path}: R11 ${[...found].join('; ')}`);
  }

  // R12: nothing runs a command that destroys or skips what the deploy protects.
  for (const [path, doc] of Object.entries(docs)) {
    const bad12 = new Set();
    for (const [jobName, job] of Object.entries(isObj(doc.jobs) ? doc.jobs : {})) {
      const isBackend = isBackendJob(path, jobName);
      if (isBackend) {
        // A shell named with the x flag traces every command, whether a step, the job or the workflow names it.
        const shells = [doc.defaults?.run?.shell, job?.defaults?.run?.shell, ...list(job?.steps).map((st) => st?.shell)];
        for (const sh of shells) if (typeof sh === 'string' && TRACING_SHELL.test(sh)) bad12.add(`job ${jobName} traces its shell, which would print a secret (shell: ${sh})`);
      }
      for (const step of list(job?.steps)) {
        for (const l of shellLines(step)) {
          if (isBackend && /(^|\s)--debug\b/.test(l)) bad12.add(`job ${jobName} runs --debug, which would print a secret (${l.trim()})`);
          if (/--include-all\b/.test(l)) bad12.add(`job ${jobName} runs --include-all (${l.trim()})`);
          if (/\bdb\s+reset\b/.test(l)) bad12.add(`job ${jobName} runs db reset (${l.trim()})`);
          if (/\bfunctions\s+delete\b/.test(l)) bad12.add(`job ${jobName} runs functions delete (${l.trim()})`);
          if (isBackend && (/(^|[;&|\s])set\s+(-[a-z]*x|[+-]o\s+xtrace)/.test(l) || /\bbash\s+-[a-z]*x/.test(l))) bad12.add(`job ${jobName} traces its shell, which would print a secret (${l.trim()})`);
        }
      }
    }
    if (bad12.size) out.push(`${path}: R12 ${[...bad12].join('; ')}`);
  }

  // R13: schema's order, and every backend job runs the candidate's code.
  const rel13 = docs[RELEASE];
  if (rel13 && isObj(rel13.jobs)) {
    const bad13 = [];
    for (const name of BACKEND) {
      const job = rel13.jobs[name];
      if (!isObj(job)) continue;
      const cos = checkoutSteps(job);
      if (!cos.length || cos.some((s) => s.with?.ref !== SHA)) bad13.push(`${name} does not check out ${SHA}`);
    }
    if (isObj(rel13.jobs.schema)) {
      const lines = list(rel13.jobs.schema.steps).flatMap(shellLines);
      const at = (re) => lines.findIndex((l) => re.test(l));
      const before = at(/check-deployed-migrations\S*\s.*--before\b/);
      const push = at(/\bsupabase\s+db\s+push\b/);
      const after = at(/check-deployed-migrations\S*\s.*--after\b/);
      if (before < 0) bad13.push('schema never runs check-deployed-migrations --before');
      if (push < 0) bad13.push('schema never runs supabase db push');
      if (after < 0) bad13.push('schema never runs check-deployed-migrations --after');
      const seed = at(/tools\/release\/seed-database\.ts\b/);
      if (seed < 0) bad13.push('schema never runs tools/release/seed-database.ts');
      if (before >= 0 && push >= 0 && after >= 0 && !(before < push && push < after)) bad13.push('schema must run --before, then db push, then --after, in that order');
      else if (after >= 0 && seed >= 0 && seed < after) bad13.push('schema must run seed-database.ts after --after, in that order: --before, db push, --after, seed');
    }
    if (bad13.length) out.push(`${RELEASE}: R13 ${bad13.join('; ')}`);
  }

  // R14: the seed job is green only on a 200.
  if (rel13 && isObj(rel13.jobs) && isObj(rel13.jobs.seed)) {
    const lines = list(rel13.jobs.seed.steps).flatMap(shellLines);
    const bad14 = [];
    const curls = lines.filter((l) => /\bcurl\b/.test(l));
    if (!curls.length) bad14.push('has no curl step');
    if (curls.some((l) => /(^|\s)(--fail(-with-body)?|-[A-Za-z]*f[A-Za-z]*)(\s|$)/.test(l))) bad14.push('its curl uses --fail, --fail-with-body or -f, which passes any 2xx or 3xx');
    if (curls.length && !lines.some((l) => /=\s*"?200"?\s*\]/.test(l) && /\$\{?code\b/.test(l))) bad14.push('never compares the status to 200 ([ "$code" = 200 ])');
    if (curls.length && !curls.some((l) => /-w\s+'%\{http_code\}'/.test(l))) bad14.push('its curl does not write the status (-w \'%{http_code}\')');
    if (bad14.length) out.push(`${RELEASE}: R14 seed ${bad14.join('; ')}`);
  }

  // R17: job-health.yml, the hourly check of the scheduled jobs: its triggers, its cron, its one job and its one command.
  if (!(JOB_HEALTH in files)) out.push(`${JOB_HEALTH}: R17 the workflow is missing`);
  else if (docs[JOB_HEALTH]) {
    const doc = docs[JOB_HEALTH];
    const bad17 = [];
    const on = triggers(doc);
    for (const t of on.filter((x) => x !== 'schedule' && x !== 'workflow_dispatch')) {
      bad17.push(`has the trigger ${t}, which a run that is not the owner's could use to read the secret; only schedule and workflow_dispatch`);
    }
    for (const t of ['schedule', 'workflow_dispatch']) if (!on.includes(t)) bad17.push(`lacks the ${t} trigger`);
    const crons = list(isObj(doc.on) ? doc.on.schedule : undefined).map((e) => (isObj(e) ? e.cron : undefined));
    if (on.includes('schedule') && !(crons.length === 1 && crons[0] === JH_CRON)) bad17.push(`its cron must be exactly one entry, '${JH_CRON}' (it is ${JSON.stringify(crons)})`);
    const jobs = isObj(doc.jobs) ? doc.jobs : {};
    if (Object.keys(jobs).length !== 1 || !isObj(jobs[JH_JOB])) bad17.push(`it must have exactly one job, named ${JH_JOB} (it has ${Object.keys(jobs).join(', ') || 'none'})`);
    if (JSON.stringify(doc).includes('"continue-on-error"')) bad17.push('continue-on-error appears; a failed step must stay failed');
    if ('env' in doc) bad17.push('the workflow has an env; only the check step has one');
    // Keys are whitelisted, as R16 holds sql.yml: a key this check never read (shell, defaults, container, a self-hosted runner, a
    // widened permission) could carry the secret to code nobody reviewed while every other rule stays green.
    const only = (what, obj, allowed) => {
      for (const k of Object.keys(isObj(obj) ? obj : {})) if (!allowed.includes(k)) bad17.push(`${what} has the key ${k}; only ${allowed.join(', ')}`);
    };
    only('the workflow', doc, ['name', 'on', 'permissions', 'concurrency', 'jobs']);
    if (!(isObj(doc.permissions) && JSON.stringify(doc.permissions) === '{"contents":"read"}')) bad17.push(`permissions must be exactly { contents: read } (it is ${JSON.stringify(doc.permissions ?? null)})`);
    if ('concurrency' in doc && JSON.stringify(doc.concurrency) !== '{"group":"job-health","cancel-in-progress":false}') bad17.push(`concurrency must be exactly { group: job-health, cancel-in-progress: false } (it is ${JSON.stringify(doc.concurrency)})`);
    const job = jobs[JH_JOB];
    if (isObj(job)) {
      only('the job', job, ['runs-on', 'environment', 'timeout-minutes', 'steps']);
      if (job['runs-on'] !== 'ubuntu-latest') bad17.push(`runs-on must be exactly ubuntu-latest, a GitHub-hosted runner (it is ${JSON.stringify(job['runs-on'] ?? null)})`);
      if (typeof job['timeout-minutes'] !== 'number') bad17.push(`timeout-minutes must be a plain number (it is ${JSON.stringify(job['timeout-minutes'] ?? null)})`);
      for (const step of list(job.steps)) only(`a step (${JSON.stringify(step?.run ?? step?.uses ?? '')})`, step, ['name', 'uses', 'with', 'run', 'env']);
      if ('if' in job) bad17.push('the job has an if, which could skip the check and leave it green');
      let commands = 0;
      for (const step of list(job.steps)) {
        if (isObj(step) && 'if' in step) bad17.push(`a step has an if (${JSON.stringify(step.run ?? step.uses ?? '')}), which could skip it`);
        if (typeof step?.run === 'string') {
          const run = step.run.trim();
          if (!JH_RUNS.includes(run)) bad17.push(`a step runs ${JSON.stringify(run)}; the steps are a checkout, Node, ${JH_RUNS.map((r) => `\`${r}\``).join(', ')} and nothing else`);
          if (run === JH_COMMAND) commands += 1;
          if ('with' in step) bad17.push('a run step has a with');
        } else {
          const u = JH_USES.find((x) => JH_USES_RE[x].test(String(step?.uses ?? '')));
          if (!u) bad17.push(`a step uses ${JSON.stringify(step?.uses)}; only ${JH_USES.join(' and ')}, each at one version tag`);
          else {
            const extra = Object.keys(isObj(step.with) ? step.with : {}).filter((k) => !JH_WITH[u].includes(k));
            if (extra.length || (step.with !== undefined && !isObj(step.with))) bad17.push(`${u} has a with it may not carry (${extra.join(', ') || 'not a map'}); ${JH_WITH[u].length ? `only ${JH_WITH[u].join(' and ')}` : 'none'}`);
          }
        }
        // env: only the check step has one, and it is exactly the one secret.
        if (isObj(step) && 'env' in step) {
          const isCheck = step.run?.trim?.() === JH_COMMAND;
          const e = isObj(step.env) ? step.env : {};
          if (!isCheck) bad17.push(`a step other than the check has an env (${JSON.stringify(step.run ?? step.uses ?? '')}); only the check step does`);
          else if (Object.keys(e).length !== 1 || e[JH_SECRET] !== JH_ENV) bad17.push(`the check step's env must be exactly { ${JH_SECRET}: ${JH_ENV} } (it is ${JSON.stringify(step.env)})`);
        }
      }
      if ('env' in job) bad17.push('the job has an env; only the check step has one');
      if (commands !== 1) bad17.push(`it must run the one command ${JH_COMMAND} exactly once (it runs it ${commands} times)`);
    }
    if (bad17.length) out.push(`${JOB_HEALTH}: R17 ${bad17.join('; ')}`);
  }

  // R18: the prices job writes e2e/cost.json to main by fast-forward, and nothing else writes to main.
  {
    const pushesMain = (l) => GIT_PUSH.test(l) && /(^|[\s:"'+])(refs\/heads\/)?main(["'\s]|$)/.test(l.replace(/\$\{\{[^}]*\}\}/g, 'X'));
    const PRICES_PUSH = 'git push origin HEAD:refs/heads/main';
    const rj = docs[RELEASE] && isObj(docs[RELEASE].jobs) ? docs[RELEASE].jobs : undefined;
    if (rj) {
      const bad18 = [];
      const pj = rj.prices;
      if (!isObj(pj)) bad18.push('the prices job is missing');
      else {
        for (const need of ['candidate', 'web']) if (!list(pj.needs).includes(need)) bad18.push(`prices does not need ${need}`);
        const perms = pj.permissions;
        if (!isObj(perms) || Object.keys(perms).length !== 2 || perms.contents !== 'write' || perms.issues !== 'write') {
          bad18.push(`prices' permissions are ${JSON.stringify(perms)}, not exactly { contents: write, issues: write }`);
        }
        if ('environment' in pj) bad18.push('prices names an environment; it holds no secret but github.token');
        const text = JSON.stringify(pj);
        if (/\bsecrets\b/.test(text)) bad18.push('prices names a secret (any `secrets` context); its only secret is github.token');
        for (const step of list(pj.steps)) {
          if (/\$\{\{/.test(String(step?.run ?? ''))) bad18.push(`a prices run line holds a \${{ }} expression; pass it through env: (${String(step.run).split('\n').find((l) => l.includes('${{'))?.trim()})`);
        }
        if (/"continue-on-error"/.test(text)) bad18.push('prices has continue-on-error; a failed step must stay failed');
        for (const line of list(pj.steps).flatMap(shellLines).filter((l) => GIT_PUSH.test(l))) {
          if (line.trim() !== PRICES_PUSH) bad18.push(`prices has a push that is not exactly ${PRICES_PUSH} (${line.trim()})`);
        }
        /* What else could move main: an action that pushes, or the refs API. Its actions are the three it needs. */
        const PRICES_ACTIONS = ['actions/checkout@', 'actions/setup-node@', 'actions/download-artifact@'];
        for (const step of list(pj.steps)) {
          const uses = step?.uses;
          if (uses !== undefined && !PRICES_ACTIONS.some((a) => String(uses).startsWith(a))) bad18.push(`prices uses the action ${uses}; its actions are checkout, setup-node and download-artifact alone`);
        }
        for (const line of list(pj.steps).flatMap(shellLines)) {
          if (/git\/refs\b|\bgit\s+update-ref\b/.test(line)) bad18.push(`prices touches refs other than by its one push (${line.trim()})`);
        }
        const checkouts = checkoutSteps(pj);
        if (!checkouts.length) bad18.push('prices has no checkout');
        for (const co of checkouts) if (co.with?.ref !== 'main') bad18.push(`prices' checkout ref is ${JSON.stringify(co.with?.ref)}, not main`);
      }
      for (const [name, job] of Object.entries(rj)) {
        if (name !== 'report' && name !== 'prices' && list(job?.needs).includes('prices')) bad18.push(`job ${name} needs prices; only report may`);
        if (name !== 'prices' && list(job?.steps).flatMap(shellLines).some(pushesMain)) bad18.push(`job ${name} pushes to main; only prices does`);
      }
      if (bad18.length) out.push(`${RELEASE}: R18 ${bad18.join('; ')}`);
    }
    for (const [path, doc] of Object.entries(docs)) {
      if (path === RELEASE) continue;
      const names = Object.entries(isObj(doc.jobs) ? doc.jobs : {}).filter(([, job]) => list(job?.steps).flatMap(shellLines).some(pushesMain)).map(([n]) => n);
      if (names.length) out.push(`${path}: R18 job ${names.join(', ')} pushes to main; only release.yml's prices job does`);
    }
  }

  // R19: a gathered artifact replaces the one an earlier attempt of its run left. A called workflow's uploads are gathered by its
  // caller, so every workflow's downloads are read against every workflow's uploads.
  const stepsUsing = (action) => Object.entries(docs).flatMap(([path, doc]) => Object.entries(isObj(doc.jobs) ? doc.jobs : {})
    .flatMap(([jobName, job]) => list(job?.steps).filter((s) => String(s?.uses ?? '').startsWith(`actions/${action}`)).map((s) => ({ path, jobName, w: isObj(s.with) ? s.with : {} }))));
  /* A download with a name takes that one, with a pattern what it matches, and with neither (or with ids) anything. */
  const gathered = stepsUsing('download-artifact').map(({ w }) => (w.name !== undefined ? nameParts(String(w.name), false) : w.pattern !== undefined ? nameParts(String(w.pattern), true) : [null]));
  for (const { path, jobName, w } of stepsUsing('upload-artifact')) {
    const name = String(w.name ?? 'artifact');
    if (w.overwrite !== true && gathered.some((g) => canMatch(g, nameParts(name, false)))) {
      out.push(`${path}: R19 job ${jobName} uploads ${name}, which a job gathers, without overwrite: true, so after a re-run an earlier attempt's report could be read in its place`);
    }
  }

  // R15: the Data API's pool is set by the release, once, and by nothing else.
  const runsDataApi = (l) => /\bcheck-data-api\.mjs\b/.test(l);
  for (const [path, doc] of Object.entries(docs)) {
    const hits = [];
    for (const [jobName, job] of Object.entries(isObj(doc.jobs) ? doc.jobs : {})) {
      for (const step of list(job?.steps)) for (const l of shellLines(step)) if (runsDataApi(l)) hits.push({ jobName, job, line: l });
    }
    if (path !== RELEASE) {
      if (hits.length) out.push(`${path}: R15 runs tools/check-data-api.mjs; only release.yml does`);
      continue;
    }
    const bad15 = [];
    if (hits.length !== 1) bad15.push(`runs tools/check-data-api.mjs ${hits.length} times, not exactly once`);
    for (const { jobName, job, line } of hits) {
      const env = job?.environment;
      const named = typeof env === 'string' ? env : isObj(env) ? env.name : undefined;
      if (named !== 'production') bad15.push(`job ${jobName} runs it without naming environment: production`);
      if (job?.strategy !== undefined) bad15.push(`job ${jobName} has a strategy, so it would run the tool more than once`);
      const code = line.replace(/\s#.*$/, '');
      if (!/(^|\s)--set(\s|$)/.test(code)) bad15.push(`job ${jobName} runs it without --set (${line.trim()})`);
      const declared = code.match(/(?:^|\s)--declared\s+["']?([^\s"']+)/)?.[1];
      if (!declared) bad15.push(`job ${jobName} runs it with no --declared <file> (the tool parses only that spelling, not --declared=<file>)`);
      else if (!exists(declared)) bad15.push(`job ${jobName} names --declared ${declared}, which does not exist`);
    }
    if (bad15.length) out.push(`${RELEASE}: R15 ${bad15.join('; ')}`);
  }
  return out;
}

/**
 * Every workflow and netlify.toml, read from disk.
 * @returns {Record<string, string>}
 */
export function readFiles(root = '.') {
  /** @type {Record<string, string>} */
  const files = {};
  const dir = `${root}/${WORKFLOWS}`;
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => /\.ya?ml$/.test(n)).sort() : []) {
    files[`${WORKFLOWS}/${f}`] = fs.readFileSync(`${dir}/${f}`, 'utf8');
  }
  if (fs.existsSync(`${root}/netlify.toml`)) files['netlify.toml'] = fs.readFileSync(`${root}/netlify.toml`, 'utf8');
  return files;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const found = problems(readFiles());
  for (const p of found) console.error(`  ${p}`);
  process.exit(found.length ? 1 : 0);
}
