/**
 * Guard: every view, policy and function that reads who owns a character says which owner it means.
 *
 *   node tools/check-owner-reads.mjs [directory]     (default: supabase/migrations/)
 *
 * A mask can pass from one player to another (0514, docs/plans/2026-12-21-the-pound-design.md, section 3), so
 * "the owner" is three questions, and `characters.owner` answers only the first:
 *
 *   now     whose the mask is as this runs: who may play it, who is poked, what a screen lists as theirs.
 *   then    whose it was at the moment of the row being read: a player's own record. It asks `held_by`, `holder_at` or
 *           `stretches_of` (or `my_stretches`, the caller's own stretches, which is how a view asks `stretches_of`), or reads
 *           `character_owners` by `from_at` itself.
 *   payer   the account a thing came from, whoever holds the mask: a refund goes there.
 *
 * A read added with `c.owner = auth.uid()` out of habit answers `now`, and a mask's next player then reads the last
 * one's ballots, appeals or reports. Nothing fails when that happens, so each read is put in a list below with its reason, and
 * a read in none fails the build.
 *
 * What it reads: each migration in name order is parsed with Postgres's own parser, and the newest definition of each
 * view, policy and function is kept, through replacements, renames and drops; a policy is named `table.policy`. A
 * definition reads the owner when its text, comments left out, names `owner` and either `characters` or a trigger's
 * `new.owner` / `old.owner`. A view, a policy or a `my_` function also reads it by naming `my_characters` or
 * `played_by`, which answer for the owner now; any other function that names one is taken to act as a mask, which is
 * the owner's now to do. That is wider than a read of the column, on purpose: a definition it takes in by mistake
 * costs one line here, and one it missed would cost a mask. It reads the text of the definition only: a view that reads
 * any other view is held by the one it reads, and SQL built as a string by a DO block is not seen.
 *
 * `ownerReadProblems` takes `[{ path, text }]` in order, so tools/test-owner-reads.mjs drives it red without the
 * repository; the command's exit status is what the build reads: 0 clean, 1 problems.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadModule, parseSync } from 'libpg-query';
import { createKey, moveFunctions, namedKeys, ROUTINES } from './check-qualified-writes.mjs';

await loadModule();

const here = path.dirname(fileURLToPath(import.meta.url));

/** Whose the mask is as this runs. */
const NOW = {
  my_characters: 'the masks a player can play now',
  my_characters_page: 'the page of the masks a player can play now',
  punishments_now: 'the punishments in force on a character are told to whoever holds it now, who may appeal or apologize for them',
  'characters.own': 'a player reads the whole row of a mask that is theirs now',
  'pending_turns.own': 'a Turn waiting to happen is the act of whoever holds the mask when it lands',
  my_wardrobe: 'counts the copies the masks held now are wearing: gear belongs to the account, and the mask it is worn on to whoever holds it',
  played_by: 'who is playing the mask now: whether an account may act as it, and whether two masks are one player\'s now',
  presence_mask: 'only a mask of the caller\'s now can be shown as present',
  decide: 'asks whether the version\'s writer still holds the mask as the admin decides: only one who does is asked to edit the post',
  mail_for_decision: 'the same question as decide\'s, for the writer\'s mail',
  give_up: 'whoever plays the mask now gives it up, and the stay holds that account',
  reclaim: 'the account whose open stay it is takes the mask back, and only while the mask is still its own now',
  retire_character: 'locks the account that holds the character now, before the character\'s row',
  characters_within_cap: 'the cap counts the masks an account holds now',
  roster_full: 'counts the masks an account holds now, as the cap does, for a letter\'s writer and a waiting reclaim',
  close_file: 'a waiting mask is still its giver\'s: the stay\'s account is locked, told what became of the mask, and given it back where its own letter won',
  refund_stale_files: 'locks the account each waiting mask\'s open stay holds, whose mask it still is, before closing its file',
  create_character: 'writes a new mask\'s first owner, and counts the masks the account holds now',
  restore_character: 'a player brings back a mask that is theirs now',
  mark_read: 'reads as a mask of the caller\'s now',
  set_outfit: 'dresses a mask of the caller\'s now',
  random_event: 'lands on a mask of the caller\'s now',
  profile_cosmetics: 'offers the wardrobe to the player who can dress the mask now',
  save_effect_state: 'acts as a mask of the caller\'s now',
  wash_surface: 'acts as a mask of the caller\'s now',
  surface_apply: 'acts as a mask of the caller\'s now',
  open_gift: 'opens a gift as a mask of the caller\'s now',
  donate: 'gives as a mask of the caller\'s now',
  play_card: 'plays as a mask of the caller\'s now',
  place_cast: 'plays as a mask of the caller\'s now',
  post_offer: 'offers as a mask of the caller\'s now, and counts the copies the caller\'s masks wear now: gear is the account\'s',
  trade_picks_problem: 'counts the copies the caller\'s masks wear now, which gear the account owns cannot also be traded',
  trading_page_rows: 'marks the offers of the caller\'s masks now, and counts the copies they wear now: gear is the account\'s, not the mask\'s',
  file_visit: 'files a visit as a mask of the caller\'s now',
  write_reply: 'writes as a mask of the caller\'s now',
  write_alert: 'an alert goes to whoever holds the mask when it is written',
  grant_gear: 'gear is given to whoever holds the mask now',
  seed_instance: 'writes an instance\'s first masks and their owners',
  move_mask: 'moves the owner itself, and writes the new stretch beside it',
  character_owner_agrees: 'holds the owner now to the newest stretch',
  characters_first_owner: 'writes a new mask\'s first stretch from its owner',
  link_party: 'an admin\'s links page names the masks each account holds now, to judge whether two accounts are one person now',
  take_back: 'a back is taken only through a setter that is the caller\'s now; the refusal for one that is not asks the same',
};

/** Whose the mask was at the moment of the row read. */
const THEN = {
  flag_vote_feeding: 'a vote is for who held the mask when the post was made: the Act\'s created_at',
  'class_history.own': 'the class a mask had is told to the player who had it: started_at',
  my_ballots: 'the ballot\'s created_at',
  my_latest_ballots: 'the ballot\'s created_at',
  my_poll_closes: 'the close\'s created_at',
  my_seen: 'the seen Act\'s created_at',
  my_veiled_posts: 'the post\'s created_at',
  my_posts_played_on: 'the play\'s created_at',
  my_posts_written_on: 'the written text\'s created_at',
  my_draws: 'the mark\'s at',
  my_walls_drawn_on: 'the mark\'s at',
  my_cards_ended: 'a cast card is the play\'s created_at (a lockout\'s setter the set\'s), and a card ended on the caller\'s post, mask or thread is the card_end\'s created_at, when its alert was written',
  my_threads_moved: 'the move\'s created_at',
  my_group_moves: 'the move\'s created_at',
  my_appeals: 'the appeal\'s created_at',
  my_reports: 'the report\'s created_at',
  my_reports_left: 'lists the masks held now, and counts the reports of the caller\'s own stretch',
  my_infractions: 'the infraction\'s created_at',
  my_bans: 'the ban\'s created_at, and a duel\'s ban by its settlement\'s applied_at',
  my_falls_taken: 'the infraction\'s created_at',
  my_duels: 'the settlement\'s applied_at',
  my_scored_as: 'the play\'s created_at',
  my_followed_threads: 'the opening post\'s created_at',
  following_thread: 'the opening post\'s created_at',
  my_alerts_unread: 'counts by the threads my_followed_threads lists: the opening post\'s created_at',
  my_apologies: 'the apology\'s created_at',
  my_hidden_version: 'the version\'s created_at',
  my_conduct_log: 'the version\'s created_at',
  cosmetic_log_rows: 'the award\'s or the reversal\'s at',
  log_page: 'reads the views above, and names the masks the caller once held',
  my_effects_saved: 'the save\'s saved_at',
  conduct_author: 'who held the mask when the version was written',
  conduct_decisions_well_formed: 'who held the mask when the version was written',
  totals_withheld: 'who held the mask when the veiled post was made',
  fire_hint: 'who held the mask when the hinted Act was made',
  intercept: 'who held each interceptor when it tried',
  open_report: 'the reports made while the caller held the mask',
  close_appeal: 'who held the mask when the appeal was made',
  refund_appeal: 'who held the mask when the appeal was made',
  close_report: 'who held the mask when the report was made',
  refund_report: 'who held the mask when the report was made',
  acts_self: 'pokes who held the mask at the changed Act\'s moment and, where the mask\'s state changes, the holder now; the poke says nothing itself',
  ban_lifts_self: 'pokes who held the mask when the ban was written, and the holder now; the poke says nothing itself',
  warn_reliefs_self: 'pokes who held the mask when the infraction was written, and the holder now; the poke says nothing itself',
  settlement_input: 'who held each mask at the last instant before the window\'s end, its earlier holders, and who held a reactor\'s mask when it reacted',
  estimate_input: 'the caller\'s own stretches of the masks they have held, and no one else\'s',
  apply_settlement: 'who held an entry\'s mask at the last instant before the window\'s end, and a crowd-paid Act\'s and its reactor\'s when each was made',
  react: 'who held the Act\'s mask when it was made; and the holder now, who may not react to it either and who alone reacts through a mask',
  rule_apology: 'a returned apology is told to the account that wrote it, and only while that account still plays the mask',
};

/** The account a thing came from. */
const PAYER = {
  my_pound: 'the stay\'s owner is the account the stay came from, the one who gave the mask up: each row is told to it, whoever holds the mask now',
  play_payer: 'the account on the back, on the present\'s box or on the `played` row',
  reverse_card: 'the caster told is the account that paid for the play, else who held the mask then',
  refund_card_write: 'the account that paid is refunded and told',
  spring_traps: 'a trap\'s alerts are the account that set it',
};

export const LISTS = { now: NOW, then: THEN, payer: PAYER };

/** SQL with its comments blanked. A quoted string is skipped whole, so `--` inside one is no comment; a dollar-quoted body is read as SQL, so its comments go too. */
export function withoutComments(sql) {
  return sql.replace(/'(?:[^']|'')*'|"[^"]*"|--[^\n]*|\/\*[\s\S]*?\*\//g, (m) => (m[0] === "'" || m[0] === '"' ? m : ' '));
}

/** Whether a definition reads the owner; `record` where it is a view, a policy or a `my_` function, which show a player rows. */
const readsOwner = ({ text, record }) => (record && /\bmy_characters\b|\bplayed_by\s*\(/i.test(text)) || (/\bowner\b/i.test(text) && (/\bcharacters\b/i.test(text) || /\b(new|old)\s*\.\s*owner\b/i.test(text)));
const calls = (text, name) => new RegExp(`\\b${name}\\s*\\(`, 'i').test(text);

/** A relation's name without a public schema. */
const relation = (r) => (r?.schemaname && r.schemaname !== 'public' ? `${r.schemaname}.` : '') + r?.relname;
const listed = (o) => {
  const names = (o.List?.items ?? []).map((n) => n.String?.sval);
  return names[0] === 'public' && names.length > 1 ? names.slice(1) : names;
};
const isView = (stmt) => stmt.ViewStmt || stmt.CreateTableAsStmt?.objtype === 'OBJECT_MATVIEW';

/** The newest text of each definition the migrations leave: functions by name and argument types, views by name, policies by `table.policy`. */
function definitions(files) {
  const functions = new Map();
  const views = new Map();
  const policies = new Map();
  const unread = [];
  for (const { path: file, text } of files) {
    let stmts;
    try {
      stmts = parseSync(text).stmts ?? [];
    } catch (e) {
      unread.push(`${file} cannot be parsed (${e.message}), so what it defines cannot be read`);
      continue;
    }
    const bytes = Buffer.from(text, 'utf8');
    for (const raw of stmts) {
      /** @type {any} A raw statement of the parse tree, one key naming its kind. */
      const stmt = raw.stmt ?? {};
      const start = raw.stmt_location ?? 0;
      const entry = () => ({ file, text: withoutComments(bytes.subarray(start, raw.stmt_len ? start + raw.stmt_len : bytes.length).toString('utf8')) });
      if (stmt.CreateFunctionStmt) functions.set(createKey(stmt.CreateFunctionStmt), entry());
      else if (isView(stmt)) views.set(relation(stmt.ViewStmt?.view ?? stmt.CreateTableAsStmt.into.rel), entry());
      else if (stmt.CreatePolicyStmt) policies.set(`${relation(stmt.CreatePolicyStmt.table)}.${stmt.CreatePolicyStmt.policy_name}`, entry());
      else if (stmt.AlterPolicyStmt) {
        const { table, policy_name: policy, qual, with_check: check } = stmt.AlterPolicyStmt;
        const name = `${relation(table)}.${policy}`;
        const old = policies.get(name);
        // An ALTER that states one of the two expressions leaves the other as it was, so the old text still counts.
        policies.set(name, old && (!qual || !check) && /\bwith\s+check\b/i.test(old.text) ? { file, text: `${old.text}\n${entry().text}` } : qual || check || !old ? entry() : old);
      } else if (stmt.DropStmt) {
        const { removeType: type, objects = [] } = stmt.DropStmt;
        if (ROUTINES.includes(type)) for (const o of objects) for (const k of namedKeys(functions, o.ObjectWithArgs)) functions.delete(k);
        if (type === 'OBJECT_VIEW' || type === 'OBJECT_MATVIEW') for (const o of objects) views.delete(listed(o).join('.'));
        if (type === 'OBJECT_POLICY') for (const o of objects) policies.delete(listed(o).join('.'));
        if (type === 'OBJECT_TABLE') for (const o of objects) for (const k of [...policies.keys()]) if (k.startsWith(`${listed(o).join('.')}.`)) policies.delete(k);
      } else if (stmt.RenameStmt) {
        const { renameType: type, newname: to, relation: rel, subname } = stmt.RenameStmt;
        const move = (map, from, name) => { if (map.has(from)) { map.set(name, map.get(from)); map.delete(from); } };
        if (ROUTINES.includes(type)) moveFunctions(functions, stmt.RenameStmt.object.ObjectWithArgs, () => to);
        if (type === 'OBJECT_VIEW' || type === 'OBJECT_MATVIEW') move(views, relation(rel), to);
        if (type === 'OBJECT_POLICY') move(policies, `${relation(rel)}.${subname}`, `${relation(rel)}.${to}`);
        if (type === 'OBJECT_TABLE') move(views, relation(rel), to); // Postgres lets ALTER TABLE rename a view
        if (type === 'OBJECT_TABLE') for (const k of [...policies.keys()]) if (k.startsWith(`${relation(rel)}.`)) move(policies, k, to + k.slice(relation(rel).length));
      }
    }
  }
  const found = new Map();
  const add = (name, entry) => found.set(name, [...(found.get(name) ?? []), entry]);
  for (const [key, entry] of functions) add(key.slice(0, key.indexOf('(')), { ...entry, record: key.startsWith('my_') });
  for (const map of [views, policies]) for (const [name, entry] of map) add(name, { ...entry, record: true });
  return { found, unread };
}

/**
 * The problems of a migration history, each a sentence naming the definition.
 *
 * @param {{ path: string, text: string }[]} files the migrations, in order
 * @param {{ now: string[], then: string[], payer: string[] }} lists
 * @returns {string[]}
 */
export function ownerReadProblems(files, lists) {
  const { found, unread } = definitions(files);
  const problems = [...unread];
  const all = [...lists.now, ...lists.then, ...lists.payer];
  for (const [name, entries] of [...found].sort(([a], [b]) => a.localeCompare(b))) {
    const reading = entries.find((e) => readsOwner(e));
    if (reading && !all.includes(name)) {
      problems.push(`${name}, as ${reading.file} defines it, reads who owns a character and is in no list: a mask can move, so say whether it means the owner now, the one who held the mask at the row's moment (held_by, stretches_of), or the payer`);
    }
  }
  for (const name of new Set(all)) {
    if (!found.has(name)) problems.push(`${name} is listed and no migration leaves a view, policy or function of that name: take it off the list`);
    else if (all.indexOf(name) !== all.lastIndexOf(name)) problems.push(`${name} is listed more than once: a read means one owner`);
  }
  const answers = ['held_by', 'stretches_of'];
  // holder_at answers only while it reads who held the mask; one that read characters.owner would answer for the owner now.
  if (found.get('holder_at')?.every((e) => /\bcharacter_owners\b/i.test(e.text))) answers.push('holder_at');
  if (found.get('my_stretches')?.every((e) => calls(e.text, 'stretches_of'))) answers.push('my_stretches');
  // A function that reads the stretches themselves, by when each began, asks as they do (one join for every row where a call each would be too slow).
  const asks = (e) => answers.some((a) => calls(e.text, a)) || (/\bcharacter_owners\b/i.test(e.text) && /\bfrom_at\b/i.test(e.text));
  for (const name of new Set(lists.then)) {
    const wrong = found.get(name)?.find((e) => !asks(e));
    if (wrong) problems.push(`${name}, as ${wrong.file} defines it, is listed as reading who held the mask at the row's moment, and calls none of ${answers.join(', ')}, nor reads character_owners by from_at`);
  }
  return problems;
}

function main() {
  const dir = path.resolve(process.argv[2] ?? path.join(here, '..', 'supabase', 'migrations'));
  const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith('.sql')).sort() : [];
  if (!names.length) {
    console.error(`  owner-reads: no migrations in ${dir}`);
    process.exit(1);
  }
  const lists = { now: Object.keys(NOW), then: Object.keys(THEN), payer: Object.keys(PAYER) };
  const problems = ownerReadProblems(names.map((name) => ({ path: name, text: fs.readFileSync(path.join(dir, name), 'utf8') })), lists);
  if (problems.length) {
    console.error(`  owner-reads: ${problems.length} problem(s):`);
    for (const p of problems) console.error(`    ${p}`);
    console.error('  The lists and their reasons are in tools/check-owner-reads.mjs.');
    process.exit(1);
  }
  console.log(`  owner-reads: ${lists.now.length} read(s) of the owner now, ${lists.then.length} of who held the mask then, ${lists.payer.length} of the payer, across ${names.length} migration(s)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
