/**
 * Guard: the web app reads only public projections and the player's own rows.
 *
 *   node tools/check-web-reads.mjs
 *
 * "A response never proves a private fact." The database already refuses most of what a
 * browser must not read, but not all: a table granted to its owner's rows (`characters`,
 * `class_history`, `ledger`) is readable as yourself, and a screen reading one where a narrow
 * view exists starts depending on columns no screen should hold (a character's owner, its
 * class history's ids, whose gaps count other players' Turns). A read of a private table changes
 * no screen a test looks at; it puts a private fact in a browser, where any player can see it in
 * the network panel. So the names the app may read are a list here, read on every build.
 *
 * Read from the TypeScript AST of every tracked file in web/, engine/ui/ and instances/<name>/ui/
 * (`git ls-files` on purpose: an untracked scratch file neither fails the build nor makes it pass):
 * - `.from('x')` on anything but a built-in (`Array`, `Buffer`, `Object`, `Set`, `Map`, any typed array,
 *   alone or read through `globalThis.`/`window.`), and `.rpc('x')`, name a table, view or
 *   function, written as a property or as `client['from']`, through parentheses, casts and `!`;
 *   each must be in ALLOWED_READS or ALLOWED_RPCS. One the guard cannot read (a variable) fires,
 *   since it could name anything. A `.from()` is read at once with `.select()`: one stored,
 *   returned, or followed by anything else fires, and a `.insert()`, `.upsert()`, `.update()` or
 *   `.delete()` fires whatever it names, since every write goes through a function (`act`, an
 *   allowed rpc), which holds the rules.
 * - `from`, `rpc` and `schema` taken off a client without being called at once (destructured,
 *   `.bind`-ed, assigned) fire; `.schema()` is read at once with `.from()`.
 * - `.storage.from('x')` names a bucket; only ALLOWED_BUCKETS (the public avatar bucket) is clean.
 * - A string holding `/rest/v1/x` or `/rest/v1/rpc/x` is held to the same lists; one that ends at
 *   `/rest/v1`, `/rest/v1/` or `/rest/v1/rpc/` (a path built in pieces) fires, unreadable.
 * - A `.select()` that asks for a count (`{ count: 'exact' }`, and 'planned' and 'estimated' as well) fires
 *   unless the table and the kind of count are in ALLOWED_COUNTS with a stated reason. A count of rows is
 *   work per view that grows with the table ("Weigh a design at the scale of a busy instance"): a profile
 *   that counted a character's Acts to show a number it discarded, a board index that counted every board's
 *   threads, each paid more with every post. A total a screen shows is a counter a trigger keeps
 *   (board_counts, character_post_counts, season_size) or an index range on the server. Options the
 *   guard cannot read (a variable, a spread) fire as well, since they could hold a count.
 * - ALLOWED_FIELD_READS is the one way past "a .from read without a call": a plain data field named like a
 *   client member (the event card's `from`), read as `<receiver>.<member>` in a named file, each entry with
 *   its reason; calls and destructures are still judged, and an entry no read uses is itself a fault.
 * - `@supabase/supabase-js` is imported, exported from, `import()`-ed or `require()`-d only in
 *   web/src/data/, the one place a client lives ("Portable by construction").
 *
 * The detection is exported and pure so tools/test-web-reads.mjs drives every branch red.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The files the guard reads. */
export const SOURCE = /^(web\/|engine\/ui\/|instances\/[^/]+\/ui\/).*\.(ts|tsx|mts|js|mjs)$/;
const DATA_LAYER = /^web\/src\/data\//;

/**
 * The tables and views a screen may read: public projections, then the player's own rows, each a
 * view or a table whose policy is the caller's own (supabase/migrations/; 0030_screens_reads.sql
 * adds the my_* views, thread_list and screen_settings). The web asks for some of them itself; others only a
 * screen function reads (the log's my_* views, through log_page), and supabase/tests/e2e/0016-screen-reads.ts
 * holds every screen function's reads to this same list.
 */
export const ALLOWED_READS = Object.freeze([
  // Public: what anyone could have watched.
  'boards', 'boards_now', 'moves_log', 'staff_profile_now', 'threads', 'thread_list', 'thread_last', 'thread_open', 'acts_public', 'characters_public', 'character_profiles', 'gear_worn', 'class_kinds', 'reaction_kinds', 'card_kinds', 'machine_now',
  // A surface's derived row (0317): the covered cells, the owners and the live list of a play whose layer any character may add to, all public facts of public Acts. The web reads it only through thread_page and surface_acts.
  'surfaces',
  // The reply a play carried and where a play beyond a post reaches (0348, 0055): ids and dates of public Acts, every column public. The web reads them only through thread_page (0349: `under`, `cut`, `kept`).
  'post_under', 'play_reach',
  'reaction_tallies', 'effect_state', 'pip_styles', 'thread_view_counts', 'settlements',
  'class_reveals', 'turns_announced', 'post_search', 'screen_settings', 'character_post_counts', 'season_size', 'board_counts',
  // Public: a finished season's frozen results; who plays whom is in none of it (supabase/migrations/0099_season_results.sql). The web reads them only
  // through profile_page, record_page, results_page, result_place and finished_seasons, whose dependencies supabase/tests/e2e/0016-screen-reads.ts checks.
  'season_results', 'seasons_finished',
  // A character's standing in the season the standings read, through standings_season() on the server. The
  // standings table itself is not here: a read of it must choose a season, and the rule for which is written
  // once, in SQL (supabase/migrations/0030_screens_reads.sql), not again in the app.
  'current_standings',
  // The season a screen names beside them, by the same rule; seasons itself is not here, for the same reason.
  'current_season',
  // The player's own.
  'my_characters', 'my_wallet', 'my_ledger', 'my_ledger_shares', 'my_crowd_paid', 'my_scored_as', 'my_wallet_events', 'my_card_ledger', 'my_packs', 'my_posts_played_on', 'my_effects_saved', 'my_posts_written_on', 'my_draws', 'my_walls_drawn_on', 'my_cards', 'my_reactions', 'my_invites', 'reading', 'my_followed_threads',
  'account_preferences', 'effect_releases',
  // The player's own cards set face down and plays a trap caught (0054_card_plays.sql), and the card plays an admin ended (0092_card_end.sql): each filtered to the caller's own characters on the server.
  'my_face_down', 'my_caught', 'my_cards_ended',
  // The player's own veiled posts (0357_post_veils.sql): the live author veils on posts of the caller's own characters, filtered on the server; thread_page reads it for its `veiled`, and the author's player learns a post is theirs from it alone.
  'my_veiled_posts',
  // The player's own punishments, reports and appeals for the log (0111_mod_screens.sql): each filtered to the caller's own characters on the server.
  'my_infractions', 'my_bans', 'my_duels', 'my_falls_taken', 'my_group_moves', 'my_reports', 'my_appeals', 'my_reports_left',
  // Polls (0395, 0396): a poll's counts, characters counted and no owner read, the same for every caller; the caller's own ballots, a secret one's character and picks included, and an admin's closes of the caller's own polls (the log's).
  // thread_page and log_page read them; the web reads them through those and through cast_ballot's answer.
  'poll_counts', 'my_ballots', 'my_poll_closes',
  // A persona's `seen` on a post of the caller's own characters (0840): log_page reads it for the log.
  'my_seen',
  // The player's own letters to the Pound and what became of the characters they gave up (0555), for the log: each the caller's own rows alone (auth.uid()), and nothing of a later holder.
  'my_letters', 'my_pound',
  // The adoptions out of the Pound (0555), which make a revealed class out of date: the character and the time of each, both public on its Act, and never who took the character.
  'placements_public',
]);

/**
 * The reads that may ask PostgREST for a count of rows, each `{ table, count, why }`; the reason is what makes
 * a count here more than a convenience. Empty: every total a screen shows is a counter, and an entry added here
 * is a read whose cost grows with a table, argued in the open. The reason is checked by tools/test-web-reads.mjs.
 */
export const ALLOWED_COUNTS = Object.freeze(/** @type {readonly { table: string, count: string, why?: string }[]} */ ([]));

/**
 * Uncalled reads of a plain data field that happens to be named like a client member, each
 * `{ file, receiver, member, why }`: `<receiver>.<member>` (the receiver an identifier, or `name[]` for any element of a list, through `?.`,
 * parentheses, casts and `!`) read without a call, in exactly that file, is not the fault "a .from read
 * without a call". It allows nothing else: a CALL on the receiver is still judged as a table read, a
 * destructure still fires, and the same receiver in another file or another receiver in this one fires.
 * An entry whose file or read is gone is reported by staleAllowances, so the list cannot rot. The reason
 * and the staleness are checked by tools/test-web-reads.mjs and on every run of this guard.
 */
export const ALLOWED_FIELD_READS = Object.freeze(/** @type {readonly { file: string, receiver: string, member: string, why?: string }[]} */ ([
  { file: 'instances/divided-world/ui/deplatformer/music/song.js', receiver: 'c', member: 'from', why: 'a chord\'s from is the step of its bar it begins on (song.js chords), a number, not a client member' },
  { file: 'instances/divided-world/ui/deplatformer/music/song.js', receiver: 'out[]', member: 'from', why: 'a chord\'s from is the step of its bar it begins on (song.js chords), a number, not a client member' },
  { file: 'engine/ui/thread/EventFace.tsx', receiver: 'card', member: 'from', why: 'the event card\'s from is the class a Turn leaves (engine/ui/thread/event.ts EventCard), a string, not a client member' },
  { file: 'engine/ui/thread/event.acceptance.test.ts', receiver: 'got', member: 'from', why: 'the event card\'s from is the class a Turn leaves (engine/ui/thread/event.ts EventCard), a string, not a client member' },
  { file: 'engine/ui/glass/enter.ts', receiver: 'batch', member: 'from', why: 'a late batch\'s from is each fresh entrant\'s index in the read (engine/ui/glass/late.ts LateBatch), an array of numbers, not a client member' },
  { file: 'engine/ui/glass/late.acceptance.test.ts', receiver: 'batch', member: 'from', why: 'a late batch\'s from is each fresh entrant\'s index in the read (engine/ui/glass/late.ts LateBatch), an array of numbers, not a client member' },
  { file: 'engine/ui/glass/late.acceptance.test.ts', receiver: 'b', member: 'from', why: 'a late batch\'s from is each fresh entrant\'s index in the read (engine/ui/glass/late.ts LateBatch), an array of numbers, not a client member' },
  { file: 'engine/ui/glass/late.test.ts', receiver: 'a', member: 'from', why: 'a late batch\'s from is each fresh entrant\'s index in the read (engine/ui/glass/late.ts LateBatch), an array of numbers, not a client member' },
  { file: 'engine/ui/glass/late.test.ts', receiver: 'b', member: 'from', why: 'a late batch\'s from is each fresh entrant\'s index in the read (engine/ui/glass/late.ts LateBatch), an array of numbers, not a client member' },
  { file: 'instances/divided-world/ui/confetti/paper.acceptance.test.ts', receiver: 'c', member: 'from', why: 'a throw\'s from is where the confetti is thrown from (instances/divided-world/ui/confetti/paper.ts From), a plain object in the test\'s own configuration, not a client member' },
  { file: 'engine/ui/frame/nav-click.ts', receiver: 'start', member: 'from', why: 'a move start\'s from is the location shown when the board started a move (engine/ui/router.tsx MoveStart), a plain object the router makes, not a client member' },
  { file: 'engine/ui/frame/nav-click.acceptance.test.ts', receiver: 'r', member: 'from', why: 'a move start\'s from is the location shown when the board started a move (engine/ui/router.tsx MoveStart), a plain object the router makes, not a client member' },
  { file: 'engine/ui/frame/nav-click.press.acceptance.test.ts', receiver: 'r', member: 'from', why: 'a move start\'s from is the location shown when the board started a move (engine/ui/router.tsx MoveStart), a plain object the router makes, not a client member' },
  { file: 'engine/ui/router.move-start.acceptance.test.tsx', receiver: 's', member: 'from', why: 'a move start\'s from is the location shown when the board started a move (engine/ui/router.tsx MoveStart), a plain object the router makes, not a client member' },
  { file: 'engine/ui/router.move-start.acceptance.test.tsx', receiver: 't', member: 'from', why: 'a move start\'s from is the location shown when the board started a move (engine/ui/router.tsx MoveStart), a plain object the router makes, not a client member' },
  { file: 'engine/ui/router.test.tsx', receiver: 'first', member: 'from', why: 'a move start\'s from is the location shown when the board started a move (engine/ui/router.tsx MoveStart), a plain object the router makes, not a client member' },
  { file: 'engine/ui/glass-docs.ts', receiver: 'newest', member: 'from', why: 'the newest settlement\'s from is the instant its page of the log is read from (engine/ui/data/api.ts LogPage), a string, not a client member' },
  { file: 'web/src/data/supabase.ts', receiver: 'newest', member: 'from', why: 'the newest settlement\'s from is the instant its page of the log is read from (engine/ui/data/api.ts LogPage), a string, not a client member' },
  { file: 'engine/ui/log/older-pages.acceptance.test.tsx', receiver: 'got', member: 'from', why: 'the newest settlement\'s from is the instant its page of the log is read from (engine/ui/data/api.ts LogPage), a string, not a client member' },
]));

/** The SQL functions a screen may call directly; every other write goes through the `act` function. */
// intercept (0108): one try to talk a visit down, through a character the caller plays; the server holds every rule (a refusal says why).
// admin_machine, set_slot, move_slot, save_machine (0141): the machine's admin page, each an admin's alone (only_admins; a player is refused with 42501) and the same for any admin.
// beat_mod_name (0111): the public name of the Mod on a board's beat and the board's name, the same for everyone (who judges a report).
// my_apologies (0133): the caller's own character's apologies and when the next may be written, empty for any other id.
// pound_page (0555): the characters waiting in the Pound, the same for every caller, from public facts and whether a file holds the most letters it can; it reads no caller.
// punishments_now (0555, #2467): the bans and bars in force on a character the caller holds now, with their apologies and whether each was appealed, the same text whoever held it before; empty for any other id.
// quote_check (forged quotes): the composer's check of a draft's real quotes against the posts they name, the same for every caller, from versions anyone can read; it returns the Acts whose quotes are doctored.
// visit_outcome_posts (the outcome-posts plan, replacing visit_concession_post): the posts a Mod wrote for a visit's outcomes (a filing, a talk-down, an infraction's ruling), by the visit's id, as [{kind, about, post}]; only public posts' ids, never an outcome's error or source.
// visit_quiz (0108): a thread_page helper that returns one visit's drawn question and its choices, never the answer.
// origin_moment (0372): the other thread_page helper (SCREEN_HELPERS below, never called by the web): the moment of a spun thread's origin play, or null where play_moment and spin_moment would refuse, so that a raise never fails the page; security invoker, stable, the same for every caller.
// search_posts, search_threads and search_suggest (0117) are the search screens' reads, held to the screen-function rules by supabase/tests/e2e/0016-screen-reads.ts. The functions they call (the matches, the
// cursor check, the suggested threads and characters, the stemming language, the folded text, the plain words of a post) are not listed: the web never calls them, and a call to one is a fault.
// move_slots (0523; `moveSlots`): the card or pack each machine move is about, with the prices stamped on its public Act, the same for every signed-in caller; a slot asked for by itself answers only an admin, by is_admin(); it reads no owner, account or reaction.
// surface_acts (0317): a surface play's live draws and washes and each draw's share, security invoker over acts_public and surfaces, the same for everyone; the owners of the cells are never returned, only how many each draw owns.
// my_wardrobe, trophies_of, belt_lineage (0205, 0206): a player's own copies of gear and where their own masks wear them, a character's standing awards and a belt's holders, each as the SQL computes it for the caller.
// grant_gear, award_trophy, reverse_award, make_trophy, trophy_award_failures: an admin's alone (only_admins; a player is refused with 42501). set_outfit, show_trophies and random_event are the service's alone and go through the wardrobe function.
// drive_gifts and drive_gifts_page (0153): a drive's total, count and donor wall, by character, its public name and amount; security invoker over acts_public and characters_public, and nothing of any wallet or of who owns a character.
// spin_places (0444; origin, through): what the spin form reads, today's board's slug for the origin and the open boards that are not The System's with the character's own bars on them; acting() first, so it answers only for a character the caller acts through, and it reads boards and bars, which are public, never an owner, a class or a reaction.
// poll_ballots (0396; poll, before, before_id): a public poll's every ballot (the changes too), newest first, 50 at a time by the keyset (at, act) of the last one, each with its character's public name and avatar; security invoker over acts_public, the same for everyone, and it refuses a secret poll whatever the caller. poll_voter_acts and poll_ballot_acts (SCREEN_HELPERS) are the definers behind it and behind thread_page's voters: the ids of a public poll's ballots, nothing for a secret poll.
// cutting_acts (0405): the ids of the landed card Acts whose `cut` names one of the plays asked; the cut is public on acts_public already, and it reads no owner, account or reaction.
// post_plays (0410): the plays of up to 200 posts as acts_public shows them (in force, each kind's newest and most-drawn, their springs, take-backs and ends) and each kind's count of plays and of plays that took, from the kept rows; security invoker, the same for everyone, and a back's kind names no card.
// kind_plays (0410): a page of a post's older plays of a kind (null for backs), newest first by a keyset on (date, id), with their ends, public tallies, the caller's own reactions, the threads spun from them and their casters' heads; security invoker over acts_public, reaction_tallies and my_reactions, so only `mine` is the caller's and no reactor is read.
// staff_days_crowd (0479): a staff persona's last seven days of crowd response (each day's reaction counts by kind, its outcome, stance, the public post it was about and its reason), from the persona's own staff rows alone; the same rows for every caller, anonymous included, and it reads no owner, account or reactor.
// character_entrances (0491; `entrances`): for each character asked, its first post or spin where that was its entrance and whether it has entered, and (0590) its returns after an adoption and whether one is still to come, from acts_public and characters_public alone; security invoker, the same for every caller. The thread reads it for authors it meets live (the debut band).
// bar_full_until (0850; `characters`): when a character's running ban from a full warn bar ends, or null; a ban is a public Act and its payload says which kind it is, so the answer is the same for every caller. thread_page asks it for its heads, and the web for the banned characters it reads by id.
// picture_words (0985, granted in 1005; `addresses`): what a machine said of each picture's address asked about, left out alike for one never posted and one not yet described; the same for every signed-in caller, and it reads no post, character or account.
// members_page and member_count (1025): the member list, 50 rows in name, joined-month or posts-shown order, and how many members there are; the same for every signed-in caller, computed as the board shows authors, and naming no owner.
export const ALLOWED_RPCS = Object.freeze([
  // The caller's own connected accounts, provider and date alone (1000_connections.sql).
  'my_connections', 'picture_words', 'bar_full_until', 'whoami', 'spin_moment', 'my_bar', 'conduct_accepted', 'accept_conduct', 'is_admin', 'next_settlement_at', 'mark_read', 'set_preferences', 'close_cue', 'follow_cue', 'see_welcome', 'see_tip', 'skip_tips', 'restore_tips', 'resume_tips', 'replay_tour', 'my_account_opened', 'see_alerts', 'see_settlement', 'follow_thread', 'following_thread', 'my_alerts', 'my_alerts_unread', 'my_settlement_moved', 'set_profile', 'release_effect', 'card_target', 'standing_place', 'standings_page', 'admin_queue', 'hold_move', 'reverse_move', 'replace_successor', 'replace_queued_description', 'describe_board', 'move_progress', 'here', 'presence_box', 'screen_refusal', 'boot', 'index_page', 'board_page', 'thread_page', 'intercept', 'profile_page', 'record_page', 'set_presence_hidden', 'effects_above', 'pinned_threads', 'post_tails', 'play_moment', 'updates', 'season_news', 'finished_seasons', 'results_page', 'result_place', 'post_update', 'staff_career', 'staff_days_crowd', 'boss_roster_names', 'dismiss_handover_todo', 'admin_contact', 'set_admin_contact', 'visit_quiz', 'visit_outcome_posts', 'beat_mod_name', 'my_apologies', 'quote_check', 'my_characters_page', 'my_application', 'season_page', 'alerts_page', 'updates_page', 'queue_page', 'admin_reports', 'admin_failed_mail', 'job_status', 'admin_jobs', 'decide_report', 'decide', 'report_post', 'my_open_reports', 'my_hidden_version', 'my_conduct_log', 'log_page', 'search_posts', 'search_threads', 'search_suggest', 'admin_machine', 'admin_staff_pins', 'unpin_staff_thread', 'set_slot', 'move_slot', 'save_machine', 'my_wardrobe', 'trophies_of', 'belt_lineage', 'grant_gear', 'award_trophy', 'reverse_award', 'make_trophy', 'trophy_award_failures', 'give_failed_award', 'admin_awards', 'admin_character_named', 'drive_gifts', 'drive_gifts_page', 'cutting_acts', 'post_plays', 'kind_plays', 'rewind_view', 'rewind_points', 'move_thread_names', 'surface_acts', 'open_pack', 'poll_ballots', 'spin_places', 'trading_page', 'trades_recent', 'close_offer_as_admin', 'character_entrances', 'moves_now', 'admin_links', 'admin_address_set', 'close_link_flag', 'remove_known_link', 'allow_door_address', 'remove_address_allowance', 'move_slots', 'pound_page', 'punishments_now', 'members_page', 'member_count']);
/**
 * The functions a screen function may depend on without the web calling them (supabase/tests/e2e/0016-screen-reads.ts reads each screen function's recorded dependencies against
 * ALLOWED_RPCS and this list): the search reads' helpers (0117), stable, security invoker but the two definers, each a public fact about its arguments; and board_stubs and board_closed_to (0326), definers that board_page reads a board's stubs and where a closed board's threads went through; staff_stickies (0448), the definer board_page reads a board's pinned staff threads through (staff threads and the time each was pinned, the same for every caller); origin_moment (0372), a stable invoker that thread_page asks for the moment of a spun thread's origin play, answering null where play_moment and spin_moment raise (it decides from the thread's origin place, a public fact, the same answer for every caller); and fall_spent (0361), a stable definer that thread_page asks whether an infraction names a fall play (one probe of acts_fall_spent; an infraction is a public Act that no version hiding conceals, the same answer for every caller). A call to one from a screen is a fault.
 */
// post_rewind_plays (0412; SCREEN_HELPERS): the live rewind plays of a list of posts (ids of face-up plays), the same for every caller; thread_page reads it for its `rewinds`. rewind_view (0412; ALLOWED_RPCS, `rewindView`): the post as a rewind play shows it, the same for every caller, strokes and all; thread_page reads each of them through rewind_view_of (0518; SCREEN_HELPERS), the same view with a rewound wall's strokes left out. post_play_ids, post_kind_counts, play_rider_ids, kind_play_ids (0410; SCREEN_HELPERS, never called by the web): the definers behind thread_page, post_plays and kind_plays, which read the kept rows (play_post, post_kinds) no API role can; they answer ids of public Acts and public counts by kind, the same for every caller, and the reads take the Acts themselves from acts_public.
// rewind_points (0510; ALLOWED_RPCS, `rewindPoints`): the moments a rewind of a post may name, from its public versions, plays, ends and saved states, the same for every caller.
// moves_now (0493; ALLOWED_RPCS, `movesNow`): what each move of a page is now, with its latest end and keep and the count it stands at or ended on, the same for every caller; thread_page reads it for its `moves` and the web asks it for the moves a live Act names. A definer for open_moves' stored count alone, granted to the signed-in roles.
// character_returns (0590; SCREEN_HELPERS, never called by the web): what character_entrances asks for one character's returns after its adoptions; a definer for the give_ups it reads from acts, answering ids of public Acts, the same for every caller.
// visit_infractions (0467; SCREEN_HELPERS): the ids of the infractions that name one of the visits asked, by the partial index acts_infractions_by_visit (a payload field acts does not grant and acts_public cannot index); security definer for that column alone, ids only, the same for every caller; thread_page reads the Acts through acts_public by them.
export const SCREEN_HELPERS = Object.freeze(['visit_infractions', 'search_matches', 'search_walk', 'search_cursor_ok', 'search_post_cards', 'search_thread_matches', 'search_suggest_threads', 'suggest_characters', 'search_lang', 'fold_text', 'bbcode_plain', 'profile_cosmetics', 'cosmetic_log_rows', 'my_trade_log_rows', 'trading_page_rows', 'board_stubs', 'board_closed_to', 'staff_stickies', 'board_page_ids', 'card_ended', 'fall_spent', 'origin_moment', 'poll_voter_acts', 'poll_ballot_acts', 'post_play_ids', 'post_kind_counts', 'play_rider_ids', 'kind_play_ids', 'post_rewind_plays', 'rewind_view_of', 'character_returns']);

const WRITES = new Set(['insert', 'upsert', 'update', 'delete']);
const NOT_A_CLIENT = new Set([
  'Array', 'Buffer', 'Object', 'Set', 'Map',
  // every typed array has the same static `.from` (a sound's samples are built with Int16Array.from)
  'Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array',
  'Float32Array', 'Float64Array', 'BigInt64Array', 'BigUint64Array',
]);
/** The storage buckets a screen may touch: the avatar bucket is public, so a read of it proves nothing private. */
export const ALLOWED_BUCKETS = Object.freeze(['avatars']);
const GLOBALS = new Set(['globalThis', 'window', 'self']);
/** The members of a client the guard reads; each must be called at once, with a literal. */
const CLIENT_MEMBERS = new Set(['from', 'rpc', 'schema']);

/** The expression under any parentheses, casts, non-null marks and satisfies. */
function unwrap(node) {
  let n = node;
  while (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n) || ts.isSatisfiesExpression(n) || ts.isTypeAssertionExpression(n)) n = n.expression;
  return n;
}

/** The name a member access reads, `a.x` or `a['x']`, or null for any other node. */
function memberName(node) {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isElementAccessExpression(node) && node.argumentExpression && (ts.isStringLiteral(node.argumentExpression) || ts.isNoSubstitutionTemplateLiteral(node.argumentExpression))) return node.argumentExpression.text;
  return null;
}

/** True when an expression is a built-in (`Array`, `globalThis.Array`) and not a client. */
function isBuiltIn(node) {
  const n = unwrap(node);
  if (ts.isIdentifier(n)) return NOT_A_CLIENT.has(n.text);
  const name = memberName(n);
  return name !== null && NOT_A_CLIENT.has(name) && ts.isIdentifier(unwrap(n.expression)) && GLOBALS.has(unwrap(n.expression).text);
}

/** Every fault in one file. */
function fileFaults(file, text, allowedCounts = ALLOWED_COUNTS, allowedFields = ALLOWED_FIELD_READS, used = new Set()) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out = [];
  const lineOf = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const literal = (node) => (node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : null);
  const fault = (node, name, why) => out.push({ file, line: lineOf(node), name, why });

  /** The node above `node` once parentheses, casts and non-null marks are passed. */
  const up = (node) => {
    let n = node;
    while (n.parent && (ts.isParenthesizedExpression(n.parent) || ts.isAsExpression(n.parent) || ts.isNonNullExpression(n.parent) || ts.isSatisfiesExpression(n.parent) || ts.isTypeAssertionExpression(n.parent))) n = n.parent;
    return n;
  };

  /** The methods a call's result is chained into: `.from('x').insert()` gives ["insert"]. */
  const chained = (call) => {
    const names = [];
    let n = up(call);
    while (n.parent && memberName(n.parent) !== null && n.parent.expression === n && n.parent.parent && ts.isCallExpression(up(n.parent).parent) && up(n.parent).parent.expression === up(n.parent)) {
      names.push(memberName(n.parent));
      n = up(up(n.parent).parent);
    }
    return names;
  };

  /** The Supabase module a call or import names: import('@supabase/x'), require('@supabase/x'). */
  const loadedModule = (node) => {
    if (!ts.isCallExpression(node) || node.arguments.length < 1) return null;
    const callee = node.expression;
    const loads = callee.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(callee) && callee.text === 'require');
    return loads ? literal(node.arguments[0]) : null;
  };

  /** The table a `.from('x')` at the head of a call chain names, or null when the chain does not start with a literal one. */
  const tableOf = (call) => {
    let n = unwrap(call.expression);
    while (n) {
      if (ts.isCallExpression(n)) {
        const callee = unwrap(n.expression);
        if (memberName(callee) === 'from') return literal(n.arguments[0]);
        n = ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee) ? unwrap(callee.expression) : null;
      } else if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) n = unwrap(n.expression);
      else return null;
    }
    return null;
  };

  /** A `.select(columns, options)` whose options ask for a count, or hide what they ask for. */
  const checkSelect = (call) => {
    const options = call.arguments.slice(1);
    for (const o of options) {
      const opts = unwrap(o);
      if (!ts.isObjectLiteralExpression(opts)) { fault(call, tableOf(call), 'select options the guard cannot read, which could ask for a count'); continue; }
      for (const prop of opts.properties) {
        if (ts.isSpreadAssignment(prop)) { fault(prop, tableOf(call), 'a spread in select options, which could hold a count'); continue; }
        const name = prop.name;
        if (name && ts.isComputedPropertyName(name)) { fault(prop, tableOf(call), 'a computed select option the guard cannot read, which could be a count'); continue; }
        if (!name || !(ts.isIdentifier(name) || ts.isStringLiteral(name)) || name.text !== 'count') continue;
        const table = tableOf(call);
        const kind = ts.isPropertyAssignment(prop) ? literal(unwrap(prop.initializer)) : null;
        if (kind === null) fault(prop, table, 'a count whose kind the guard cannot read');
        else if (!allowedCounts.some((a) => a.table === table && a.count === kind)) fault(prop, table, `a count: '${kind}' is work per view that grows with the table; keep a counter a trigger maintains, or add the read to ALLOWED_COUNTS with its reason`);
      }
    }
  };

  const visit = (node) => {
    if (ts.isCallExpression(node) && memberName(unwrap(node.expression)) === 'select') checkSelect(node);
    const spec = (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier ? literal(node.moduleSpecifier) : loadedModule(node);
    if (spec?.startsWith('@supabase/') && !DATA_LAYER.test(file)) fault(node, spec, 'a Supabase client lives only in web/src/data/');

    /* A destructured from or rpc is a client member read where no call shows its name. */
    if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
      const key = node.propertyName ?? node.name;
      const init = node.parent.parent.initializer;
      if (ts.isIdentifier(key) && CLIENT_MEMBERS.has(key.text) && !(init && isBuiltIn(init))) fault(node, key.text, `a .${key.text} taken off a client without calling it at once with a literal`);
    }

    const member = memberName(node);
    if (member !== null && CLIENT_MEMBERS.has(member) && !isBuiltIn(node.expression)) {
      const outer = up(node);
      const call = outer.parent;
      const called = call && ts.isCallExpression(call) && call.expression === outer;
      const name = called ? literal(call.arguments[0]) : null;
      const recv = unwrap(node.expression);
      const storage = member === 'from' && memberName(recv) === 'storage';
      const list = ts.isElementAccessExpression(recv) ? unwrap(recv.expression) : null;
      const receiver = ts.isIdentifier(recv) ? recv.text : list && ts.isIdentifier(list) ? `${list.text}[]` : null;
      const field = !called && receiver !== null ? allowedFields.findIndex((a) => a.file === file && a.receiver === receiver && a.member === member) : -1;
      if (field >= 0) used.add(allowedFields[field]);
      else if (!called) fault(node, member, `a .${member} read without a call: the guard cannot tell what it will name`);
      else if (storage) {
        if (name === null) fault(call, null, 'a storage bucket the guard cannot read, which could be any bucket');
        else if (!ALLOWED_BUCKETS.includes(name)) fault(call, name, 'not the public avatar bucket');
      } else if (member === 'schema') {
        const next = up(call).parent;
        if (!(next && memberName(next) === 'from')) fault(call, null, 'a .schema() is read at once with .from()');
      } else if (name === null) fault(call, null, member === 'from' ? 'a table the guard cannot read, which could be any table' : 'a function the guard cannot read, which could be any function');
      else if (member === 'rpc') {
        if (!ALLOWED_RPCS.includes(name)) fault(call, name, 'not a function the screens may call directly');
      } else if (!ALLOWED_READS.includes(name)) fault(call, name, 'not a public projection or one of the player\'s own views');
      else {
        const [first, ...rest] = chained(call);
        const w = [first, ...rest].find((m) => WRITES.has(m));
        if (w) fault(call, name, `a .${w}(): every write goes through the act function or an allowed rpc`);
        else if (first !== 'select') fault(call, name, 'a .from() is read at once with .select()');
      }
    }

    const s = literal(node) ?? (ts.isTemplateExpression(node) ? [node.head.text, ...node.templateSpans.map((t) => t.literal.text)].join('\0') : null);
    if (s !== null) {
      if (/\/rest\/v1(\/(rpc\/?)?)?(\0|$)/.test(s)) fault(node, null, 'a REST path the guard cannot read, which could name any table');
      else {
        for (const m of s.matchAll(/\/rest\/v1\/(rpc\/)?([A-Za-z_][\w]*)/g)) {
          const ok = m[1] ? ALLOWED_RPCS.includes(m[2]) : ALLOWED_READS.includes(m[2]);
          if (!ok) fault(node, m[2], m[1] ? 'a REST rpc path to a function the screens may not call' : 'a REST path to a table that is not a public projection or one of the player\'s own views');
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}

/**
 * Every fault in a set of files, as `{ file, line, name, why }`; [] is clean.
 * @param {Record<string, string>} files repository path to text
 * @param {readonly { table: string, count: string, why?: string }[]} [allowedCounts] the reads that may count (a test passes its own)
 * @param {readonly { file: string, receiver: string, member: string, why?: string }[]} [allowedFields] the data fields that may be read uncalled
 * @param {Set<object>} [used] filled with each allowed field entry a read matched
 */
export function readFaults(files, allowedCounts = ALLOWED_COUNTS, allowedFields = ALLOWED_FIELD_READS, used = new Set()) {
  const out = [];
  for (const [file, text] of Object.entries(files)) if (SOURCE.test(file)) out.push(...fileFaults(file, text, allowedCounts, allowedFields, used));
  return out;
}

/** The allowed field reads no read in `files` uses any more (its file is gone, or the read is): [] is none. */
export function staleAllowances(files, allowedFields = ALLOWED_FIELD_READS) {
  const used = new Set();
  readFaults(files, ALLOWED_COUNTS, allowedFields, used);
  return allowedFields.filter((a) => !used.has(a));
}

/** The tracked web, screen and instance-ui sources, read from disk. */
export function treeFiles() {
  const tree = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', cwd: repoRoot }).split('\0').filter(Boolean);
  /** @type {Record<string, string>} */
  const files = {};
  for (const p of tree) if (SOURCE.test(p) && fs.existsSync(path.join(repoRoot, p))) files[p] = fs.readFileSync(path.join(repoRoot, p), 'utf8');
  return files;
}

function main() {
  const files = treeFiles();
  /* A guard reading nothing would pass; the data layer is always there, so an empty read is a broken read. */
  if (!Object.keys(files).some((f) => DATA_LAYER.test(f))) {
    console.error('  web-reads: no file in web/src/data/ was read, which cannot be right; refusing to report a pass on nothing');
    process.exit(1);
  }
  const faults = readFaults(files);
  for (const a of staleAllowances(files)) faults.push({ file: a.file, line: 0, name: `${a.receiver}.${a.member}`, why: 'an ALLOWED_FIELD_READS entry no read uses any more; remove it' });
  if (faults.length) {
    console.error(`  web-reads: ${faults.length} read(s) outside the public projections and the player's own rows:`);
    for (const f of faults) console.error(`    ${f.file}:${f.line}  ${f.name ?? '(unreadable)'}  ${f.why}`);
    console.error('  See CLAUDE.md, "A response never proves a private fact"; the lists are in tools/check-web-reads.mjs.');
    process.exit(1);
  }
  console.log(`  web-reads: ${Object.keys(files).length} web, screen and instance-ui file(s), every read a public projection or the player's own`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
