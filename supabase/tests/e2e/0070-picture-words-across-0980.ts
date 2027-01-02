/**
 * 0980_picture_words.sql makes again what was stored from a walk of a body holding `[img=` (docs/plans/2027-01-01-picture-descriptions-plan.md, Task 4). On a database built from the migrations before 0980, posts are written
 * with the old walk. The migration's function change alone then leaves an honest quote of an old post judged forged. The migration is applied as a deploy applies it, held before it asks for its lock: posts, edits and a hide
 * land during the fill, a post and a hide are in flight when the lock is asked for, and an unhide comes while it is held.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { MAX_DEPTH } from '../../../engine/bbcode/parse.ts';
import { databaseBefore } from './psql-db.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const psqlOn = (url: string, text: string) =>
  execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', url, '-f', '-'], { input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).trim();

const PIC = 'https://x.example/a.png';

/** Each post or spin with a name it is looked up by. */
const SEED = `
  create table public.pw_seed (name text primary key, act uuid not null);
  do $x$
  declare
    a uuid := tests.character(tests.account('pwx-ann'), 'Pwx Ann'); t uuid := tests.thread('Pwx thread'); titled uuid := tests.thread('Pwx headline'); p uuid; admin uuid := tests.account('pwx-admin');
  begin
    insert into admins (account) values (admin);
    perform tests.post(a, t, 'Opening.');
    p := tests.post(a, t, 'Alpha [img=my son]${PIC}[/img] omega.'); insert into pw_seed values ('words', p);
    p := tests.post(a, t, 'Capital [IMG=Mum]${PIC}[/IMG] mother.'); insert into pw_seed values ('capitals', p);
    p := tests.post(a, t, 'Keeps [img=x]javascript:y[/img] text.'); insert into pw_seed values ('bad', p);
    p := tests.post(a, t, 'Nothing [img]${PIC}[/img] here.'); insert into pw_seed values ('none', p);
    p := tests.post(a, t, 'First words.'); insert into pw_seed values ('edited', p);
    perform tests.act(a, 'edit', t, jsonb_build_object('body', 'Later [img=cousin]${PIC}[/img] words.'), p);
    p := tests.post(a, t, 'Was [img=uncle]${PIC}[/img] here.'); insert into pw_seed values ('edited away', p);
    perform tests.act(a, 'edit', t, '{"body": "Now gone."}', p);
    p := tests.act(a, 'spin', tests.thread('Pwx spun'), jsonb_build_object('body', 'Spun [img=aunt]${PIC}[/img] out.'), p); insert into pw_seed values ('spin', p);
    p := tests.post(a, titled, 'Opener [img=niece]${PIC}[/img] line.'); insert into pw_seed values ('opener', p);
    p := tests.post(a, t, 'Secret [img=nephew]${PIC}[/img] thing.'); insert into pw_seed values ('hidden', p);
    insert into conduct_decisions (version_act, post, admin, outcome) values (p, p, admin, 'hide');
    p := tests.post(a, t, 'Will be [img=gran]${PIC}[/img] edited.'); insert into pw_seed values ('edited during', p);
    p := tests.post(a, t, 'Will be [img=grandad]${PIC}[/img] hidden.'); insert into pw_seed values ('hidden during', p);
    p := tests.post(a, t, 'Held [img=godson]${PIC}[/img] back.'); insert into pw_seed values ('hidden at the lock', p);
    p := tests.post(a, t, 'Shown [img=stepson]${PIC}[/img] again.'); insert into pw_seed values ('unhidden under the lock', p);
    insert into conduct_decisions (version_act, post, admin, outcome) values (p, p, admin, 'hide');
  end $x$;`;

/** Everything written so far is two hours old: older than the catch-up looks back, so only the fill can have read it. */
const AGED = `alter table acts disable trigger acts_no_update; update acts set created_at = created_at - interval '2 hours' where true; alter table acts enable always trigger acts_no_update;`;

/** A staff character, whose moves an honest quote is held to as a post is. */
const STAFF = `
  select seed_instance(jsonb_build_object('settings', jsonb_build_object('systemEnabled', true), 'groups', jsonb_build_array(
      jsonb_build_object('key', 'members', 'name', 'Members', 'color', '#7a7a7a', 'source', 'ladder', 'rung', 0, 'condition', 'default'),
      jsonb_build_object('key', 'trialMembers', 'name', 'Trial Members', 'color', '#d2691e', 'stripe', true, 'source', 'conferred', 'tone', 'punishment')),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'pwx-boss', 'firstStaff', '[]'::jsonb,
      'staff', jsonb_build_array(jsonb_build_object('key', 'pwx-boss', 'name', 'Pwx Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb)),
      'moves', jsonb_build_array(jsonb_build_object('key', 'conferGroup', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss', 'mod'), 'derived', jsonb_build_array('groupName'))),
      'demands', '[]'::jsonb, 'predicates', '[]'::jsonb)));`;
/** A Staff move whose words hold a picture. */
const MOVE = (name: string, body: string) => `
  insert into pw_seed select '${name}', (write_staff_act('pwx-boss', 'move', (select (s.value #>> '{}')::uuid from settings s where s.key = 'systemAnnouncements'), null,
    jsonb_build_object('kind', 'conferGroup', 'body', '${body}', 'params', jsonb_build_object('character', gen_random_uuid()::text, 'group', 'trialMembers'))) ->> 'id')::uuid;`;
/**
 * A post that puts words in another's mouth: they are the poster's own, in its search words and in what a quote of it may say. The same quote again past the nesting cap is where the verdict changes what a quote may say: text as
 * written with it, cut without it.
 */
const FORGED = (name: string, word: string) => `
  insert into pw_seed select '${name}', tests.post(${WHO}, ${THREAD}, format('[quote=%1$s]${word}[/quote] mine [img=wordy]${PIC}[/img] end. ${'[i]'.repeat(MAX_DEPTH)}[quote=%1$s]deep[/quote]${'[/i]'.repeat(MAX_DEPTH)}', act)) from pw_seed where name = 'none';`;

const WHO = `(select id from characters where name = 'Pwx Ann')`;
const THREAD = `(select thread from acts where id = (select act from pw_seed where name = 'words'))`;
const DURING = `
  insert into pw_seed select 'posted during', tests.post(${WHO}, ${THREAD}, 'During [img=sister]${PIC}[/img] fill.');
  select tests.act(${WHO}, 'edit', ${THREAD}, jsonb_build_object('body', 'Replaced [img=gramps]${PIC}[/img] meanwhile.'), act) from pw_seed where name = 'edited during';
  insert into conduct_decisions (version_act, post, admin, outcome) select act, act, (select id from auth.users where email = 'pwx-admin@test.invalid'), 'hide' from pw_seed where name = 'hidden during';
  insert into pw_seed select 'spun during', tests.act(${WHO}, 'spin', tests.thread('Pwx spun meanwhile'), jsonb_build_object('body', 'Spinning [img=nan]${PIC}[/img] meanwhile.'), act) from pw_seed where name = 'none';
  ${FORGED('forged during', 'yelpword')}
  ${MOVE('move during', `Moving [img=clerk]${PIC}[/img] meanwhile.`)}`;
const BEFORE = `insert into pw_seed select 'begun before', tests.post(${WHO}, ${THREAD}, 'Begun [img=cousin]${PIC}[/img] before.');`;
const IN_FLIGHT = `insert into pw_seed select 'in flight', tests.post(${WHO}, ${THREAD}, 'Flying [img=brother]${PIC}[/img] post.');`;

/** An admin's decision on a post, by its name. */
const DECIDE = (name: string, outcome: string) => `insert into conduct_decisions (version_act, post, admin, outcome) select act, act, (select id from auth.users where email = 'pwx-admin@test.invalid'), '${outcome}' from pw_seed where name = '${name}';`;

const QUOTE = (name: string, words: string) => `select quote_forged(format('[quote=%s]${words}[/quote]', act), clock_timestamp()) = '{}' from pw_seed where name = '${name}'`;

/** Rows whose stored text differs from what is read of the Acts now; none when all is well. */
const STALE = `
  select 'search ' || s.name from pw_seed s join post_search p on p.act = s.act where p.words is distinct from search_words_of(s.act, search_lang())
  union all
  select 'source ' || coalesce(a.payload ->> 'body', '') from acts a join quote_sources q on q.act = a.id, lateral bbcode_walk(a.payload ->> 'body', null, act_forged(a.payload), true) w
    where q.source is distinct from w.source or q.digest is distinct from md5(w.source)`;

/** Each stored row with its transaction: a row that was written again has another. */
const ROWS = (names: string) => `
  select 'search ' || s.name || ' ' || p.xmin::text from pw_seed s join post_search p on p.act = s.act where s.name in (${names})
  union all select 'source ' || s.name || ' ' || q.xmin::text from pw_seed s join quote_sources q on q.act = s.act where s.name in (${names})
  order by 1`;

const sessions: { kill(): void }[] = [];

/** A psql of our own on the database, fed statement by statement. */
function held(url: string) {
  const child = spawn('psql', ['-X', '-qtA', '-v', 'ON_ERROR_STOP=1', url], { stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '';
  let err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  const done = new Promise<number | null>((r) => child.on('close', r));
  let n = 0;
  const session = {
    send(text: string) { child.stdin.write(`${text}\n`); },
    async settled() {
      const mark = `<<${++n}>>`;
      child.stdin.write(`\\echo ${mark}\n`);
      for (let i = 0; !out.includes(mark); i++) {
        assert.ok(i < 2400 && child.exitCode === null, `no answer; err ${err}`);
        await new Promise((r) => setTimeout(r, 25));
      }
    },
    async close() { child.stdin.end(); assert.equal(await done, 0, err); },
    kill() { child.kill(); },
  };
  sessions.push(session);
  return session;
}

test('0980 makes again what was stored of a picture with words, whatever is written while it runs', async () => {
  const old = databaseBefore('0980', 'pictures');
  assert.equal(old.crossing, '0980_picture_words.sql');
  try {
    psqlOn(old.url, fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
    psqlOn(old.url, SEED);
    psqlOn(old.url, `${STAFF}\n${MOVE('move', `Ruled [img=boss]${PIC}[/img] upon.`)}\n${FORGED('forged', 'nopeword')}\n${AGED}`);
    assert.equal(psqlOn(old.url, `select count(*) from acts a join pw_seed s on s.act = a.id where s.name = 'forged' and act_forged(a.payload) <> '{}'`), '1', 'the forged quote has its verdict');
    const migration = old.remaining[0]!;
    const untouched = psqlOn(old.url, ROWS("'none', 'bad'"));
    const title = psqlOn(old.url, "select p.words::text from post_search p join pw_seed s on s.act = p.act where s.name = 'hidden'");

    // The new function alone: the old post's stored source still holds the tag, so an honest quote of what it says now is forged.
    const fill = migration.indexOf('\n-- ---- 2.');
    assert.ok(fill > 0, 'the migration has its fill step');
    assert.equal(psqlOn(old.url, `${migration.slice(0, fill)}\n${QUOTE('words', 'Alpha omega.')};\nrollback;`), 'f', 'stale source: the quote is forged');

    const lock = migration.indexOf('\nlock table public.acts');
    assert.ok(lock > 0, 'the migration has its lock step');
    // A post whose transaction began before the migration's is dated before it, and lands after the fill has looked.
    const begun = held(old.url);
    begun.send(`begin;\n${BEFORE}`);
    await begun.settled();
    const m = held(old.url);
    m.send(migration.slice(0, lock));
    await m.settled();
    begun.send('commit;');
    await begun.close();
    // The fill holds no writer: a lock taken by now would fail these at the lock timeout.
    psqlOn(old.url, DURING);
    const inFlight = held(old.url);
    inFlight.send(`begin;\n${IN_FLIGHT}`);
    await inFlight.settled();
    const deciding = held(old.url);
    deciding.send(`begin;\n${DECIDE('hidden at the lock', 'hide')}`);
    await deciding.settled();
    /** Waits until someone waits for a lock on a relation (or for a row's writer), as the query's `on` says. */
    const waits = async (on: string, why: string) => {
      for (let i = 0; psqlOn(old.url, `select exists (select 1 from pg_locks where not granted and ${on})`) !== 't'; i++) {
        assert.ok(i < 2400, why);
        await new Promise((r) => setTimeout(r, 25));
      }
    };
    const sources = migration.indexOf('\nalter table public.quote_sources disable');
    assert.ok(sources > lock, 'the migration writes the search rows before the sources');
    m.send(migration.slice(lock, sources));
    await waits("relation = 'public.acts'::regclass", 'the migration never waited for the post in flight');
    inFlight.send('commit;');
    await inFlight.close();
    await waits("(relation = 'public.post_search'::regclass or locktype = 'transactionid')", 'the migration never waited for the hide in flight');
    deciding.send('commit;');
    await deciding.close();
    await m.settled();
    // Under the lock: the unhide waits, and then reads with the new walk.
    const unhiding = held(old.url);
    unhiding.send(DECIDE('unhidden under the lock', 'unhide'));
    await waits('true', 'the unhide never waited for the migration');
    m.send(migration.slice(sources));
    await m.close();
    await unhiding.close();

    assert.equal(psqlOn(old.url, STALE), '');
    for (const [name, gone, kept] of [['words', 'son', 'alpha & omega'], ['capitals', 'mum', 'capital & mother'], ['edited', 'cousin', 'later & words'], ['edited away', 'uncle', 'now & gone'],
      ['spin', 'aunt', 'spun & out'], ['opener', 'niece', 'headline & opener & line'], ['edited during', 'gran | gramps', 'replaced & meanwhile'], ['spun during', 'nan', 'spinning & meanwhile'], ['begun before', 'cousin', 'begun & before'], ['posted during', 'sister', 'during & fill'], ['in flight', 'brother', 'flying & post'], ['unhidden under the lock', 'stepson', 'shown & again'],
      ['forged', 'wordy', 'nopeword & mine & end'], ['forged during', 'wordy', 'yelpword & mine & end']]) {
      assert.equal(psqlOn(old.url, `select (p.words @@ to_tsquery(search_lang(), '${gone}'))::text || ' ' || (p.words @@ to_tsquery(search_lang(), '${kept}'))::text from post_search p join pw_seed s on s.act = p.act where s.name = '${name}'`), 'false true', name);
    }
    // A fresh write of the same body gives the same words.
    psqlOn(old.url, `insert into pw_seed select 'fresh', tests.post(${WHO}, ${THREAD}, a.payload ->> 'body') from acts a join pw_seed s on s.act = a.id where s.name = 'words'`);
    assert.equal(psqlOn(old.url, "select count(distinct p.words::text) from post_search p join pw_seed s on s.act = p.act where s.name in ('words', 'fresh')"), '1');
    // A hidden post keeps what conduct left it, whether it was hidden before the migration or during it.
    assert.equal(psqlOn(old.url, "select p.words::text from post_search p join pw_seed s on s.act = p.act where s.name = 'hidden'"), title);
    assert.equal(psqlOn(old.url, "select (p.words @@ to_tsquery(search_lang(), 'hidden | grandad'))::text from post_search p join pw_seed s on s.act = p.act where s.name = 'hidden during'"), 'false');
    assert.equal(psqlOn(old.url, "select (p.words @@ to_tsquery(search_lang(), 'held | godson'))::text from post_search p join pw_seed s on s.act = p.act where s.name = 'hidden at the lock'"), 'false');

    assert.equal(psqlOn(old.url, QUOTE('words', 'Alpha omega.')), 't', 'an honest quote of the old post');
    assert.equal(psqlOn(old.url, QUOTE('words', 'Alpha my son omega.')), 'f', 'the picture\'s words are not the post\'s');
    assert.equal(psqlOn(old.url, QUOTE('move', 'Ruled upon.')), 't', 'an honest quote of an old Staff move');
    assert.equal(psqlOn(old.url, QUOTE('move during', 'Moving meanwhile.')), 't', 'an honest quote of a move made during the fill');
    assert.equal(psqlOn(old.url, QUOTE('forged', 'nopeword mine end.')), 't', 'words forged on another are their poster\'s, to quote as such');
    assert.equal(psqlOn(old.url, ROWS("'none', 'bad'")), untouched, 'rows with nothing to change are not written');

    assert.equal(psqlOn(old.url, "select string_agg(tgenabled::text, '') from pg_trigger where tgname in ('quote_sources_no_update', 'quote_sources_no_truncate')"), 'AA');
    for (const write of ['update quote_sources set source = source where true', 'delete from quote_sources where true', 'truncate quote_sources']) {
      assert.throws(() => psqlOn(old.url, `set session_replication_role = replica; ${write}`), /never edited or removed/, write);
    }

    const all = "'words', 'capitals', 'bad', 'none', 'edited', 'edited away', 'spin', 'opener', 'hidden', 'edited during', 'hidden during', 'posted during', 'in flight', 'hidden at the lock', 'unhidden under the lock', 'forged', 'forged during', 'move', 'move during', 'spun during', 'begun before'";
    const before = psqlOn(old.url, ROWS(all));
    psqlOn(old.url, migration);
    assert.equal(psqlOn(old.url, ROWS(all)), before, 'a second run writes nothing');
  } finally {
    for (const s of sessions) s.kill();
    old.drop();
  }
});
