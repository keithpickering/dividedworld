/**
 * 0880_fresh_project.sql on a project whose jobs have run (#2749). A new project is migrated days before it is seeded, and its scheduled jobs run from the first minute, so by the time 0880 arrives the old
 * record_job_run and the log check have left their rows. Where there are no settings the migration takes those rows out and the jobs leave none after it, so an import finds the project empty; when the settings
 * arrive, every scheduled job's row begins, and the jobs record as before. An instance that has settings keeps every row as it was.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { databaseBefore, insideOne } from './psql-db.ts';

const psqlOn = (url: string, text: string) =>
  execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', url, '-f', '-'], { input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();

/** Every job the migrations schedule, run once as pg_cron runs it: each command in a session of its own. */
const runJobs = (url: string): string[] => {
  const jobs = JSON.parse(psqlOn(url, `select jsonb_agg(jsonb_build_object('job', jobname, 'command', command) order by jobname) from cron.job where jobname like 'kayfabb-%'`)) as { job: string; command: string }[];
  for (const { command } of jobs) psqlOn(url, command);
  return jobs.map((j) => j.job);
};
const recorded = (url: string) => psqlOn(url, `select coalesce(string_agg(job, ',' order by job), '') from job_runs where last_ok_at is not null`);
const counts = (url: string) => psqlOn(url, 'select (select count(*) from job_runs) || $$|$$ || (select count(*) from landed_check)');

test('a project with no settings is emptied of what its jobs left, and they leave nothing more until the settings arrive', () => {
  const db = databaseBefore('0880');
  try {
    const jobs = runJobs(db.url);
    assert.equal(recorded(db.url), jobs.join(','), 'before 0880 every job leaves its row on a project with no settings');
    assert.equal(counts(db.url), `${jobs.length}|1`, 'and the log check its record');

    psqlOn(db.url, `begin;\n${insideOne(db.remaining)}\ncommit;`);
    assert.equal(counts(db.url), '0|0', 'the migration leaves neither');
    // Every job scheduled by then, those of a later migration (1005's) too.
    const scheduled = runJobs(db.url);
    assert.ok(jobs.every((job) => scheduled.includes(job)), 'no job is lost');
    assert.equal(counts(db.url), '0|0', 'nor do the jobs after it');

    psqlOn(db.url, `insert into settings (key, value) values ('warmConnections', '0')`);
    assert.equal(psqlOn(db.url, `select string_agg(job, ',' order by job) from job_runs where last_ok_at is null`), scheduled.join(','), 'the settings begin a row for every scheduled job');
    runJobs(db.url);
    assert.equal(recorded(db.url), scheduled.join(','), 'and each job records its run from then on');
    assert.equal(psqlOn(db.url, 'select last_run is not null and run_began is null from landed_check'), 't', 'the log check keeps its record, and its run ended');
    assert.equal(psqlOn(db.url, `select claim_job_run('kayfabb-mail', gen_random_uuid(), 150)`), 't', 'a run may claim its job');
  } finally {
    db.drop();
  }
});

test('an instance that has settings keeps its jobs\' rows and the log check\'s record', () => {
  const db = databaseBefore('0880');
  try {
    psqlOn(db.url, `insert into settings (key, value) values ('warmConnections', '0')`);
    const jobs = runJobs(db.url);
    // The rows of the jobs it had: a job a later migration schedules begins a row of its own.
    const rows = () => psqlOn(db.url, `select (select jsonb_agg(to_jsonb(r) order by r.job) from job_runs r where r.job = any ('{${jobs.join(',')}}'))::text || (select to_jsonb(c) from landed_check c)::text`);
    const held = rows();
    assert.match(held, /kayfabb-search-rebuild/);
    psqlOn(db.url, `begin;\n${insideOne(db.remaining)}\ncommit;`);
    assert.equal(rows(), held);
  } finally {
    db.drop();
  }
});
