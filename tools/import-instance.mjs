/**
 * Import an instance that tools/export-instance.mjs wrote, into a fresh one: a database the
 * migrations have made and nothing has filled. Every row comes back as it was, ids, sequence
 * numbers and times included, so the imported forum is the same forum
 * ("Portable by construction"; supabase/tests/e2e/0003-export.ts holds the round trip).
 *
 *   node tools/import-instance.mjs --from <export directory> --to postgres://… [--storage https://<project>]
 *
 * The files the export carries (every avatar) are put back in Storage under their names, each
 * checked against its hash first, before any row goes in: a file nobody names is harmless, and a
 * row naming a file that is not there is a broken avatar. They need --storage and the new
 * project's secret key in KAYFABB_STORAGE_KEY.
 *
 * It says which database it writes before it writes, never prints the URL's credentials, and
 * refuses, naming the table, a database that is not fresh (a table holding any row) or whose
 * tables differ from the export's (another version of the migrations): an import never mixes
 * two forums or guesses at a column.
 *
 * The rows go in one transaction, as a replica writes them (session_replication_role), so the
 * triggers that number an Act, cap a player's characters, check a card's words or check that an
 * unmask names the class its character held do not run again over rows they already ran over; the append-only guards fire on updates and deletes,
 * and an import makes neither. Since a replica checks no foreign key either, the import checks
 * them all itself once every row is in, and a file shorter or longer than the manifest says is
 * refused by name: a lost line never imports quietly. Then each identity's next value is set past
 * its rows, and the settlement's job is scheduled from the imported settings, as the trigger the
 * replica skipped would have scheduled it (supabase/migrations/0004_schedule.sql), and so is the
 * view count's (0018_reading.sql). Last of the checks, with the role back to origin: play_post, post_kinds and landed, which triggers
 * keep and a replica skipped (supabase/migrations/0408_play_post.sql, 0409_post_kinds.sql, 0685_landed.sql), are held to the Acts by
 * play_post_drift() and landed_drift(), and a row either names refuses the import; post_quotes (0689_post_quotes.sql) is held to post_quotes_of the same way, and its `at` to its Act's time, as pool_answered.staff is to its turn's (0694_quotes_wait.sql); each persona_tags row (0800_staff_tags_wait.sql) is held to what its Act's words tag. Each summons_settled row (0830_seen.sql) is held to the Acts it was made from. Each character's owner, whose agreement with
 * character_owners a replica does not check either (0514_character_owners.sql), is held to its latest row's, its first row is there, it has at most one open stay, and pound_stays_open (0555_pound_reads.sql) holds exactly the open ones. Any failure rolls all of it back.
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { BUCKETS, FORMAT, NOT_EXPORTED, answered, args, connection, fail, fileOf, filesNamed, nameFolds, psql, psqlStream, scrub, sha256, storage, tables } from './instance-files.mjs';

const usage = 'usage: node tools/import-instance.mjs --from <export directory> --to postgres://… [--storage https://<project>]';

/** One line of COPY's text format: a JSON line has no raw tab or newline, only backslashes to double. */
const copyLine = (json) => json.replace(/\\/g, '\\\\');
const literal = (s) => `'${s.replace(/'/g, "''")}'`;

function check(db, manifest) {
  if (manifest.format !== FORMAT) throw new Error(`the export is ${manifest.format ?? 'not one of ours'}, not ${FORMAT}`);
  const here = new Map(tables(db).map((t) => [t.name, t]));
  const theirs = new Map(manifest.tables.map((t) => [t.name, t]));
  for (const t of manifest.tables) {
    if (t.file !== fileOf(t.name)) throw new Error(`the manifest names a file for ${t.name} other than ${fileOf(t.name)}`);
    if (!Number.isSafeInteger(t.rows) || t.rows < 0) throw new Error(`the manifest's row count for ${t.name} is not a count`);
    const mine = here.get(t.name);
    if (!mine) throw new Error(`the export has ${t.name}, which this database does not: apply the migrations the export was made with`);
    if (JSON.stringify(mine.columns) !== JSON.stringify(t.columns)) {
      const differ = [...mine.columns, ...t.columns].map(([c]) => c).filter((c) => JSON.stringify(mine.columns.find(([m]) => m === c)) !== JSON.stringify(t.columns.find(([x]) => x === c)));
      throw new Error(`${t.name}'s columns differ from the export's (${[...new Set(differ)].join(', ')}): apply the migrations the export was made with`);
    }
  }
  for (const name of here.keys()) {
    if (!theirs.has(name)) throw new Error(`this database has ${name}, which the export does not: the export is from other migrations or another Auth`);
  }
  if (!manifest.nameFolds) throw new Error('the export names no release of the name folds: it was made before they were carried; export it again with these tools');
  if (JSON.stringify(nameFolds(db)) !== JSON.stringify(manifest.nameFolds)) {
    const release = (f) => Object.entries(f ?? {}).map(([what, v]) => `${what} ${v?.version ?? '?'}`).join(', ');
    throw new Error(`the name folds differ: this database holds ${release(nameFolds(db))} and the export was made with ${release(manifest.nameFolds)}, or the same release from other files: apply the migrations the export was made with`);
  }
  const held = psql(db, manifest.tables.map((t) => `select ${literal(t.name)} where exists (select 1 from ${t.name});`).join('\n'));
  if (held) throw new Error(`the database is not empty (${held.split('\n').join(', ')}); an import goes into a fresh instance`);
}

/** Every foreign key out of an imported table, checked once all the rows are in. */
const foreignKeys = (names) => `do $$ declare k record; orphaned boolean; begin
  for k in
    select format('%I.%I', ns.nspname, cl.relname) as child, con.confrelid::regclass::text as parent, con.conname,
      (select string_agg(format('c.%I', a.attname), ', ' order by u.i) from unnest(con.conkey) with ordinality u(n, i) join pg_attribute a on a.attrelid = con.conrelid and a.attnum = u.n) as child_cols,
      (select string_agg(format('p.%I', a.attname), ', ' order by u.i) from unnest(con.confkey) with ordinality u(n, i) join pg_attribute a on a.attrelid = con.confrelid and a.attnum = u.n) as parent_cols,
      (select string_agg(format('c.%I is not null', a.attname), ' and ' order by u.i) from unnest(con.conkey) with ordinality u(n, i) join pg_attribute a on a.attrelid = con.conrelid and a.attnum = u.n) as present
    from pg_constraint con join pg_class cl on cl.oid = con.conrelid join pg_namespace ns on ns.oid = cl.relnamespace
    where con.contype = 'f' and format('%I.%I', ns.nspname, cl.relname) = any (array[${names.map(literal).join(', ')}]::text[])
      -- A key into a table no export carries (one Auth might add) is Auth's to keep, not ours to judge.
      and (select format('%I.%I', pn.nspname, pc.relname) from pg_class pc join pg_namespace pn on pn.oid = pc.relnamespace where pc.oid = con.confrelid) = any (array[${names.map(literal).join(', ')}]::text[])
  loop
    execute format('select exists (select 1 from %s c where %s and not exists (select 1 from %s p where (%s) = (%s)))', k.child, k.present, k.parent, k.parent_cols, k.child_cols) into orphaned;
    if orphaned then raise exception '% (%) references a row the export does not hold, in %', k.child, k.conname, k.parent; end if;
  end loop;
end $$;\n`;

/** Every reaction and tally names a kind the instance has or a card added to that post (0359's reaction_kind_known, which a replica's write skips). A retired kind (0489) is still one of the instance's kinds, so a restored reaction or tally of it is accepted: the retired refusal is for new reactions only. */
const reactionKinds = ['reactions', 'reaction_tallies'].map((t) => `do $$ begin
  if exists (select 1 from public.${t} r where not exists (select 1 from public.reaction_kinds k where k.key = r.kind)
      and not (r.kind like 'x-%' and exists (select 1 from public.post_reaction_kinds p where p.post = r.act and p.key = r.kind))) then
    raise exception 'public.${t} (kind) names a reaction kind that is neither one of the instance''s nor one a card added to its post';
  end if;
end $$;\n`).join('');

async function load(db, dir, manifest) {
  const child = psqlStream(db);
  let stderr = '';
  let exited = false;
  child.stderr.on('data', (d) => { stderr += d; });
  child.stdout.resume();
  // psql stopping on an error closes its input: the write that meets it is dropped, and the
  // error that stopped it is the one reported.
  child.stdin.on('error', () => {});
  const done = new Promise((resolve) => child.on('close', (code) => { exited = true; resolve(code); }));
  const write = async (text) => {
    if (exited) return;
    if (!child.stdin.write(text)) await Promise.race([new Promise((r) => child.stdin.once('drain', r)), done]);
  };
  await write('begin;\nset local session_replication_role = replica;\ncreate temp table import_rows (j jsonb) on commit drop;\n');
  for (const t of manifest.tables) {
    if (exited) break;
    const columns = t.columns.map(([c]) => c).join(', ');
    await write('truncate import_rows;\ncopy import_rows from stdin;\n');
    const lines = readline.createInterface({ input: fs.createReadStream(path.join(dir, t.file), 'utf8'), crlfDelay: Infinity });
    for await (const line of lines) {
      if (exited) break;
      if (line) await write(copyLine(line) + '\n');
    }
    await write('\\.\n');
    await write(`do $$ declare n bigint := (select count(*) from import_rows); begin
      if n <> ${t.rows} then raise exception '%: the export says % row(s), and its file holds %', ${literal(t.name)}, ${t.rows}, n; end if;
    end $$;\n`);
    // jsonb_populate_record reads a JSON null in a jsonb column as a SQL null. In a column that is NOT NULL that can only have been a JSON null (a settings row whose value is null), so it is
    // put back; in a nullable column the two are the same in the export and stay a SQL null.
    const value = ([c, type]) => type === 'jsonb'
      ? `case when r.${c} is null and import_rows.j -> ${literal(c.replace(/^"(.*)"$/, '$1'))} = 'null'::jsonb and (select a.attnotnull from pg_attribute a where a.attrelid = ${literal(t.name)}::regclass and quote_ident(a.attname) = ${literal(c)}) then 'null'::jsonb else r.${c} end`
      : `r.${c}`;
    await write(`insert into ${t.name} (${columns}) overriding system value select ${t.columns.map(value).join(', ')} from import_rows, jsonb_populate_record(null::${t.name}, import_rows.j) r;\n`);
  }
  await write(foreignKeys(manifest.tables.map((t) => t.name)));
  // The kind of a reaction and of a tally has no foreign key (0359: a post-local kind is not in reaction_kinds), so the sweep above cannot see it, and the trigger that holds it (reaction_kind_known) does not run on a
  // replica's write. The rule is checked here as that trigger states it: one of the instance's kinds, or one a card added to that Act.
  await write(reactionKinds);
  // A restore fires no trigger, so each character's name keys are the ones carried: each is
  // computed again from its name and this database's folds, and one that differs is refused.
  await write(`do $$ declare n bigint; begin
    select count(*) into n from public.characters where name_key is distinct from public.name_skeleton(name) or name_look is distinct from public.name_look(name);
    if n > 0 then raise exception '% character(s) carry a name key that is not their name''s: the export was edited after it was made', n; end if;
  end $$;\n`);
  // A restore fires no trigger, so the agreement of each character's owner with character_owners (0514) is checked here: the latest row's owner, a first row, and no row for a staff character; and at most one open stay, and pound_stays_open holding exactly the open ones.
  await write(`do $$ declare n bigint; begin
    select count(*) into n from public.characters c
      where c.owner is distinct from (select o.owner from public.character_owners o where o."character" = c.id order by o.from_at desc limit 1);
    if n > 0 then raise exception '% character(s) whose owner is not its latest character_owners row''s owner: the export was edited after it was made', n; end if;
    select count(*) into n from public.characters c
      where c.owner is not null and not exists (select 1 from public.character_owners o where o."character" = c.id and o.from_at = '-infinity');
    if n > 0 then raise exception '% character(s) with no first character_owners row: the export was edited after it was made', n; end if;
    select count(*) into n from (select 1 from public.pound_stays s where not exists (select 1 from public.pound_leaves l where l.stay = s.id) group by s."character" having count(*) > 1) d;
    if n > 0 then raise exception '% character(s) with more than one open pound_stays row: the export was edited after it was made', n; end if;
    -- pound_stays_open (0555) is kept by triggers a replica's write skipped: the rows carried are the stays with no leave, each once.
    with open as (select s.id, s."character", s.at from public.pound_stays s where not exists (select 1 from public.pound_leaves l where l.stay = s.id)),
         kept as (select o.stay, o."character", o.at from public.pound_stays_open o)
    select count(*) into n from ((select * from open except select * from kept) union all (select * from kept except select * from open)) d;
    if n > 0 then raise exception 'pound_stays_open differs from the stays with no leave in % row(s): the export was edited after it was made', n; end if;
  end $$;\n`);
  // Each identity and serial column's next value past its rows.
  await write(`do $$ declare s record; most bigint; begin
    for s in select format('%I.%I', n.nspname, c.relname) as tbl, a.attname as col, pg_get_serial_sequence(format('%I.%I', n.nspname, c.relname), a.attname) as seq
      from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('public', 'auth') and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
        and pg_get_serial_sequence(format('%I.%I', n.nspname, c.relname), a.attname) is not null
    loop
      execute format('select max(%I) from %s', s.col, s.tbl) into most;
      if most is not null then perform setval(s.seq, most, true); end if;
    end loop;
  end $$;
  set local session_replication_role = origin;
  do $$ declare n bigint; named text; begin
    -- play_post and post_kinds are kept by triggers a replica's write skipped, so the rows carried are held to what the Acts now say
    -- (0408, 0409): a file edited or shortened is refused by name, never imported as a board that counts wrong.
    select count(*), string_agg(play::text || ' (' || why || ')', '; ') into n, named from (select * from public.play_post_drift() order by play, why limit 5) d;
    if n > 0 then raise exception 'play_post or post_kinds differs from the Acts (play_post_drift() names): %: the export was edited after it was made', named; end if;
    -- landed likewise (0685).
    select count(*), string_agg(what || ' ' || ref || ' (' || why || ')', '; ') into n, named from (select * from public.landed_drift() order by what, ref, why limit 5) d;
    if n > 0 then raise exception 'landed differs from the Acts (landed_drift() names): %: the export was edited after it was made', named; end if;
    -- post_quotes likewise (0689), against post_quotes_of, read as write_post_quotes reads it. Its trigger lets a post land unlisted when it fails, so a difference may also be the source's own, and the refusal says how it is mended there.
    with said as (
      select a.id as act, q.n::integer as n, q.quoted
      from public.acts a cross join lateral unnest(public.post_quotes_of(
          case when jsonb_typeof(a.payload -> 'body') = 'string' then a.payload ->> 'body' end,
          case when a.kind = 'post' then a.target_act_id end,
          public.act_forged(a.payload),
          exists (select 1 from public.characters c where c.id = a."character" and c.staff is not null))) with ordinality q (quoted, n)
      where a.kind in ('post', 'spin') and (a.payload ->> 'body' ilike '%[quote=%' or (a.kind = 'post' and a.target_act_id is not null))
    ), differs as (
      select coalesce(s.act, k.act) as act from said s full join public.post_quotes k on k.act = s.act and k.n = s.n and k.quoted = s.quoted
      where s.act is null or k.act is null group by 1 order by 1 limit 5
    )
    select count(*), string_agg(act::text, '; ') into n, named from differs;
    if n > 0 then raise exception 'post_quotes differs from what these posts quote: %: the export was edited after it was made, or the source never listed them (there, run write_post_quotes on each and export again)', named; end if;
    -- persona_tags (0800) lists what was written from 48 hours before it arrived, so no Act is held to be in it; each row is held to what write_persona_tags would write of its Act, with the Act's thread and time.
    with listed as (select distinct act from public.persona_tags), said as (
      select a.id as act, t.tagged, a.thread, a.created_at as at
      from listed l join public.acts a on a.id = l.act cross join lateral public.persona_tags_of(case when jsonb_typeof(a.payload -> 'body') = 'string' then a.payload ->> 'body' end) t
        join public.characters c on c.id = t.tagged and c.staff_kind = 'persona'
      where a.kind in ('post', 'spin')
    ), differs as (
      select coalesce(s.act, k.act) as act from said s full join public.persona_tags k on k.act = s.act and k.tagged = s.tagged and k.thread = s.thread and k.at = s.at
      where s.act is null or k.act is null group by 1 order by 1 limit 5
    )
    select count(*), string_agg(act::text, '; ') into n, named from differs;
    if n > 0 then raise exception 'persona_tags differs from what these posts tag: %: the export was edited after it was made', named; end if;
    -- Nor does a replica's write fire the triggers that set post_quotes.at and pool_answered.staff (0694), so each is held to what it is set from.
    select count(*), string_agg(act::text, '; ') into n, named from (select distinct k.act from public.post_quotes k join public.acts a on a.id = k.act where k.at is distinct from a.created_at order by 1 limit 5) d;
    if n > 0 then raise exception 'post_quotes.at is not the time of its Act: %: the export was edited after it was made', named; end if;
    select count(*), string_agg(reply::text, '; ') into n, named from (select p.reply from public.pool_answered p join public.pool_turns t on t.id = p.turn where p.staff is distinct from t.staff order by 1 limit 5) d;
    if n > 0 then raise exception 'pool_answered.staff is not its turn''s: %: the export was edited after it was made', named; end if;
    -- summons_settled (0830) is written by the turn and the pass: each row is held to its Act's author, and to the answering post or the seen Act (its time, its persona, its kind, and for a pass the post it is on).
    select count(*), string_agg(act::text, '; ') into n, named from (
      select s.act from public.summons_settled s join public.acts a on a.id = s.act join public.acts b on b.id = s.by_act join public.characters c on c.id = b."character"
      where s.author is distinct from a."character" or s.at is distinct from b.created_at or s.staff is distinct from c.staff or s.passed is distinct from (b.kind = 'seen') or (b.kind = 'seen' and b.target_act_id is distinct from s.act)
      order by 1 limit 5) d;
    if n > 0 then raise exception 'summons_settled differs from its Acts: %: the export was edited after it was made', named; end if;
  end $$;
  select schedule_settlement() where exists (select 1 from settings where key = 'settlementCron');
  select schedule_view_counts() where exists (select 1 from settings where key = 'viewCountCron');
  select schedule_meeting() where exists (select 1 from settings where key = 'meetingCron');
  select schedule_chatter() where exists (select 1 from settings where key = 'pool');
  select schedule_summons() where exists (select 1 from settings where key = 'pool');
  select schedule_staff() where exists (select 1 from settings where key = 'modBots');
  select schedule_system_tick() where exists (select 1 from settings where key = 'systemEnabled');
  select schedule_card_writes();
  select schedule_mail();
  select schedule_conceal();
  select schedule_search_rebuild();
  select schedule_trade_expiry();
  select schedule_requests();
  select schedule_log_check();
  select schedule_warm_reads();
  commit;\n`);
  if (!exited) child.stdin.end();
  const code = await done;
  if (code !== 0) throw new Error(scrub(stderr.trim()) || `psql exited ${code}`);
}

/**
 * The files the export carries, each the one its manifest names and hashes, and together every file
 * its rows name: a file missing, changed, or named by nobody is refused before anything is written.
 */
async function checkFiles(dir, manifest) {
  const files = manifest.files ?? [];
  const carried = new Set(files.map((f) => `${f.bucket}/${f.name}`));
  const named = new Set((await filesNamed(dir)).map((f) => `${f.bucket}/${f.name}`));
  for (const f of named) if (!carried.has(f)) throw new Error(`a row names ${f}, which the export does not carry`);
  for (const f of files) {
    if (!BUCKETS.some((b) => b.bucket === f.bucket) || !named.has(`${f.bucket}/${f.name}`)) throw new Error(`the export carries ${f.bucket}/${f.name}, which no row names`);
    const bytes = fs.readFileSync(path.join(dir, 'files', f.bucket, f.name));
    if (bytes.length !== f.bytes || sha256(bytes) !== f.sha256) throw new Error(`${f.bucket}/${f.name} is not the file the export made`);
  }
  return files;
}

async function main() {
  const { from, to, storage: storageUrl } = args(process.argv.slice(2), usage);
  const manifest = JSON.parse(fs.readFileSync(path.join(from, 'manifest.json'), 'utf8'));
  const db = connection(to);
  console.log(`importing into ${db.named}; the server says it is ${answered(db)}; from the export of ${manifest.from} made ${manifest.exportedAt}`);
  check(db, manifest);
  const files = await checkFiles(from, manifest);
  if (files.length) {
    const store = storage(storageUrl);
    console.log(`putting ${files.length} file(s) into ${store.named}`);
    for (const f of files) await store.put(f.bucket, f.name, fs.readFileSync(path.join(from, 'files', f.bucket, f.name)), BUCKETS.find((b) => b.bucket === f.bucket).contentType);
  }
  await load(db, from, manifest);
  for (const t of manifest.tables) console.log(`  ${t.name}: ${t.rows} row(s), each counted as it went in`);
  console.log(`still to do, since an export does not carry them:\n${NOT_EXPORTED.map((n) => `  - ${n}`).join('\n')}`);
}

main().catch(fail);
