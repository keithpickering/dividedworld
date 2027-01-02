-- The author's veil, swept (supabase/migrations/0357_post_veils.sql; docs/plans/2026-11-11-card-notes-part-3-plan.md, Task 2, "veil-sweep"): the guard that the list of reads a veil changes is whole.
--
-- A fixture: author A's post P opens a thread, with an edit, a use card of A's on it, another character's quote of it, a spin from it, a follower, an alert about it to a third player R, a card R played on it that an
-- admin ended, and a card R played on A's character from a post of A's elsewhere, and another from a second post of A's (P4), which names A and points at P4: a veil on P4 is refused, and P, which nothing was played from, is veiled.
-- R reads everything below as a third player would.
--
--  1. THE DETECTOR'S POISON. Before the cast, every probe below must find what it looks for (A's id or name, or the veiled Acts' ids, or the stand-in's emptiness). A probe that cannot go red on the unveiled
--     fixture proves nothing, so the test fails on one that does not; a probe that carries no character at all says so (`fires` false) and can only show absence.
--  2. After the cast, as R, no probe finds it. The reads are those the plan names: the thread's page, acts_public (by id, by thread, by character A and by the stand-in), thread_open, thread_list and thread_last, the board and the index,
--     the profile of A (P absent) and of the stand-in (P present), the record, alerts, the log, followed threads, the caster's ended plays, a play's moment, the effects above a page's characters, post tails, boot, and the
--     staff presence box. Search (search_posts, search_threads, search_suggest) is swept too, with the functions under it and post_search.
--  3. COMPLETENESS. One list holds every table, view and function a signed-in player may read or run, each marked `swept`, `no author` (with its reason) or `pending`, and the test fails on a name the catalog holds and the
--     list does not (and on one the list holds and the catalog does not). Its poison: the test makes a granted view `select id, character from acts`, asserts the check names it, and drops it.
--
--  A read that still carries the author and is another task's to close is marked `pending` (in the list and in its probe), and is asserted to STILL find the author, so the day its task closes it this test fails and
--  says to move it to `swept`. None is pending now.

create function pg_temp.coded(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

-- The text a statement answers to a signed-in account, or its refusal.
create function pg_temp.read_as(account uuid, stmt text) returns text language plpgsql as $$
declare res text; ctx text;
begin
  perform tests.become(account);
  begin
    execute stmt into res;
  exception when others then
    get stacked diagnostics ctx = pg_exception_context;
    perform tests.unbecome();
    return 'refused ' || sqlstate || ' ' || sqlerrm || ' in ' || replace(ctx, E'\n', ' < ');
  end;
  perform tests.unbecome();
  return coalesce(res, 'null');
end $$;

create function pg_temp.hand(who uuid, variadic keys text[]) returns void language sql as $$
  insert into card_ledger (account, card, kind, price) select who, k, 'bought', 0 from unnest(keys) k
$$;

create function pg_temp.cards() returns void language plpgsql as $$
begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack, gimmick) values
    ('swauthor', 'Sw Whodunnit', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1, null),
    ('swplain', 'Sw Plain', 'sweet', 'common', 'cast', '{post}', null, null, 1, null),
    ('swuse', 'Sw Use', 'salty', 'uncommon', 'use', '{post}', interval '7 days', null, 1, '{"kind": "ward", "cards": ["swnothing"]}'),
    ('swchar', 'Sw Char', 'salty', 'uncommon', 'cast', '{character}', interval '1 day', null, 1, null)
  on conflict (key) do nothing;
  -- A surface card (Graffiti's kind, 0317): a wall on a post that anyone may draw on and only the post's own character may wash.
  insert into card_kinds (key, name, alignment, rarity, play, reaches, stack, surface) values ('swwall', 'Sw Wall', 'pepperoni', 'rare', 'cast', '{post}', 1, true) on conflict (key) do nothing;
  -- A present (0457): a card that wraps another, left face up on a post and opened by the post's author.
  insert into card_kinds (key, name, alignment, rarity, play, reaches, stack, draws_effect, wraps) values ('swbox', 'Sw Present', 'sweet', 'uncommon', 'cast', '{post}', 1, true, true), ('swbox2', 'Sw Present Two', 'sweet', 'uncommon', 'cast', '{post}', 1, true, true) on conflict (key) do nothing;
  -- A rewind card (0413): a play of it names a point of the post, and rewind_view answers with the post as the projection shows it.
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, rewind) values ('swrewind', 'Sw Rewind', 'salty', 'rare', 'cast', '{post}', interval '3 days', 1, 'rare') on conflict (key) do nothing;
end $$;

-- ---------------------------------------------------------------------------------------------------------------- the list ----
-- Every table, view and function in `public` a signed-in player may read or run, by name (an overloaded function once), and what the sweep does about it. `swept`: read in the probes below. `no author`: carries no
-- post's author, for the reason given. `pending`: carries it today and is another task's to close.
create temp table listed (kind text not null, name text not null, mark text not null check (mark in ('swept', 'no author', 'pending')), why text not null, primary key (kind, name));
insert into listed (kind, name, mark, why)
select 'relation', n, m, w from (values
  -- tables and views
  ('acts', 'no author', 'every column but `character` is granted (0357) and `select character from acts` is refused (0304-post-veils.sql); no other column names an author'),
  ('acts_public', 'swept', 'the projection: by id, by thread, by character and by the stand-in'),
  ('account_preferences', 'no author', 'the caller''s own preferences (row security)'),
  ('accounts', 'no author', 'the caller''s own account (row security)'),
  ('alerts', 'no author', 'the caller''s own alerts: `character` is the character alerted, the caller''s own'),
  ('bars_now', 'no author', 'a character''s bars from a board: a public fact of the character, never of a post'),
  ('board_counts', 'no author', 'counters of threads'),
  ('boards', 'no author', 'the instance''s boards'),
  ('boards_now', 'no author', 'boards by their name now'),
  ('card_kinds', 'no author', 'the instance''s catalog'),
  ('card_ledger', 'no author', 'the caller''s own ledger (row security)'),
  ('my_draws', 'swept', 'the caller''s own drawings and the washes that cut them: the washer of a drawing on a veiled post is its author, so the row shows the stand-in for it (shown_author)'),
  ('reviews_due', 'no author', 'an admin''s list of edits awaiting a second look (0340_conduct): a decision, a post, a version, a time and a thread by id, and no character, name or account; empty for a player'),
  ('my_walls_drawn_on', 'no author', 'the walls on the caller''s own posts, read by their author: the post''s character is the caller''s own, and the rows name who drew or washed, public Acts'),
  ('surfaces', 'no author', 'a wall''s covered count, the ids of its live Acts and the draws each wash changed, and its limit: no character'),
  ('surface_places', 'no author', 'where each group of a draw is attached for each version of a post: ids, a number and an attachment (an offset, an image index or none): no character'),
  ('character_post_counts', 'swept', 'a view over the stored counts (character_post_counts_base, granted to no one) that counts a veiled post, and the cards its author made on it (never a post or a spin of the author''s own that targets it, which acts_public leaves with them), for the stand-in and not for its author while the veil is live: A''s count equals what the profile can list, the stand-in''s includes P, and A''s is whole again at the end'),
  ('character_profiles', 'no author', 'a character''s public profile'),
  ('characters', 'no author', 'the caller''s own characters (row security)'),
  ('characters_public', 'no author', 'a debuted character''s public name and office; the stand-in is one of them'),
  ('class_history', 'no author', 'the caller''s own classes (row security)'),
  ('class_kinds', 'no author', 'the instance''s classes'),
  ('class_reveals', 'no author', 'a reveal is the character''s own public Act, never a post'),
  ('current_season', 'no author', 'the open season'),
  ('current_standings', 'no author', 'a character''s standing: public, never tied to a post'),
  ('effect_releases', 'no author', 'the caller''s own releases of effects'),
  ('effect_state', 'no author', 'play, state and saved_at, the three columns granted (0357): `saved_by`, the character that saved the state and so the post''s author, is not granted to a player, and the check by column below holds it so'),
  ('face_down', 'no author', 'the caller''s own face-down cards (row security)'),
  ('gift_box', 'no author', 'the caller''s own wrapped gifts (row security), as face_down is'),
  ('ledger', 'no author', 'the caller''s own ledger (row security)'),
  ('machine_now', 'no author', 'the machine''s grid'),
  ('moves_log', 'no author', 'a Boss''s moves: staff, public'),
  ('my_appeals', 'no author', 'the caller''s own appeals'),
  ('my_bans', 'no author', 'the caller''s own bans, and for one a duel card laid the other side: a post a card was played from, or whose back sprang, takes no veil, so its play names both in public'),
  ('my_duels', 'no author', 'the caller''s own decided duels and the other side of each: a post a duel card was played from, or whose back sprang, takes no veil, so its play names both in public'),
  ('my_card_ledger', 'no author', 'the caller''s own card ledger'),
  ('my_cards', 'no author', 'the caller''s own hand'),
  ('my_cards_ended', 'swept', 'the caller''s ended plays, naming a post''s author as the projection shows it'),
  ('my_letters', 'no author', 'the caller''s own letters to the Pound: the character written for, which waits under its own public give-up, never a post''s author'),
  ('my_pound', 'no author', 'what became of the characters the caller gave up: their own character and Act ids, never a post''s author'),
  ('placements_public', 'no author', 'the adoptions: the character and the time of each, both public on its Act'),
  ('my_caught', 'no author', 'the caller''s own caught cards'),
  ('my_characters', 'no author', 'the caller''s own characters'),
  ('my_face_down', 'no author', 'the caller''s own face-down cards'),
  ('my_falls_taken', 'no author', 'the falls taken for the caller''s own characters'' posts (0361): a row exists only once a filing landed on the taker, which only a Mod Bot''s visit makes, and a visited post takes no veil (section 4 of 0304-post-veils.sql), so no row is ever about a veiled post; the taker is named as the fall play names it, a public Act'),
  ('my_followed_threads', 'swept', 'its columns name no character; it leaves the caller''s own posts out of a count by their true author, which is the caller''s own fact and the same answer for anyone else (its sweep can only show absence)'),
  ('my_group_moves', 'no author', 'the caller''s own group moves'),
  ('my_infractions', 'no author', 'the caller''s own infractions'),
  ('my_invites', 'no author', 'the caller''s own invitations'),
  ('my_ledger', 'no author', 'the caller''s own ledger'),
  ('my_crowd_paid', 'no author', 'the caller''s own crowd pay: the settlement and the Act, by id'),
  ('my_ledger_shares', 'no author', 'the caller''s own ledger shares'),
  ('my_packs', 'no author', 'the caller''s own packs'),
  ('my_posts_played_on', 'no author', 'plays on the caller''s own posts: the character played on is the caller''s own'),
  ('my_effects_saved', 'no author', 'effects saved on the caller''s own posts'),
  ('my_posts_written_on', 'no author', 'texts written on the caller''s own posts'),
  ('my_reactions', 'no author', 'the caller''s own reactions'),
  ('my_reports', 'no author', 'the caller''s own reports'),
  ('my_reports_left', 'no author', 'how many reports the caller''s own characters have left'),
  ('my_scored_as', 'no author', 'the caller''s own scored-as plays'),
  ('poll_counts', 'no author', 'a poll''s counts of characters, its end and whether it is over (0395): the same for every caller, no character and no owner'),
  ('my_ballots', 'no author', 'the caller''s own ballots by design (0395): a secret ballot names its character and picks to its own player alone, and the view filters by auth.uid()'),
  ('my_latest_ballots', 'no author', 'the caller''s own latest ballot on each poll (0395): the same player''s own fact as my_ballots, read from poll_latest_ballots, filtered by auth.uid()'),
  ('my_poll_closes', 'no author', 'the caller''s own polls'' closes by an admin (0396): the poll''s character was the caller''s own when it closed (my_stretches), read from the base Act because the projection may show the veil''s stand-in for it'),
  ('my_seen', 'no author', 'the `seen` Acts on posts of the caller''s own characters (0840), a veiled post''s too: the author''s own fact, and nobody else''s row (my_stretches)'),
  ('my_threads_moved', 'no author', 'the moves of threads the caller''s own characters started (0423): the starter is the caller''s own character (the view joins my_characters), and a move and the board it left are public Acts'),
  ('my_veiled_posts', 'no author', 'the caller''s own rows by design: a live author veil on a post of a character the caller held when it was written (0304-post-veils.sql: nobody else''s)'),
  ('my_wallet', 'no author', 'the caller''s own wallet'),
  ('my_wallet_events', 'no author', 'the caller''s own wallet events'),
  ('pack_kinds', 'no author', 'the instance''s packs'),
  ('pending_turns', 'no author', 'the caller''s own pending Turns'),
  ('pip_styles', 'no author', 'the instance''s pip styles'),
  ('play_moment_layers', 'no author', 'the layers of a play''s moment: play ids and saved states'),
  ('play_moments', 'no author', 'the version of a post a play was made on: ids'),
  ('edit_states', 'no author', 'the states copied at an edit (0510): edit and play ids and saved states, as play_moment_layers'),
  ('rewind_layers', 'no author', 'the cards of a rewind''s picture (0510): play ids and saved states'),
  ('rewind_pictures', 'no author', 'which rewinds have a picture (0510): play ids and a time'),
  ('spin_moment_layers', 'no author', 'the layers on the post a spin was pressed at (0351): play ids and saved states, as play_moment_layers'),
  ('spin_moments', 'no author', 'the version of the post a spin was pressed at (0351): ids'),
  ('play_reach', 'no author', 'a play beyond a post: its target character, thread or board, which is public; a card on a character is played from one of its posts, so its Act points at that post and names its author: land_refusal refuses a veil on such a post, and none is played from a veiled one (the stand-in is no target), both held below and in 0304-post-veils.sql'),
  ('post_under', 'no author', 'a reply a Line Cutter cut in under a post (0348): the play, the parent, the reply and the thread, all ids of public Acts. The reply is its caster''s post, and the record names it (the card Act), so a veil is refused on a reply and on a post its own author cut in under (0304-post-veils.sql, section 16)'),
  ('post_search', 'swept', 'granted every column but `character`; the search reads it through the projection'),
  ('reaction_kinds', 'no author', 'the instance''s reactions'),
  ('post_reaction_kinds', 'no author', 'a post-local reaction (0359): the post, the key, the emoji, the quadrant and the card''s play, which a card Act states in public; the post''s author is on neither'),
  ('reaction_tallies', 'no author', 'counts of reactions to an Act: no character'),
  ('reading', 'no author', 'the caller''s own reading places (row security)'),
  ('screen_settings', 'no author', 'public settings'),
  ('season_results', 'no author', 'a season''s results per character: public, never tied to a post'),
  ('season_size', 'no author', 'a count'),
  ('seasons', 'no author', 'seasons'),
  ('seasons_finished', 'no author', 'seasons'),
  ('settlements', 'no author', 'settlement windows'),
  ('staff_now', 'no author', 'the staff''s keys: public'),
  ('staff_office_now', 'no author', 'the staff''s offices: public'),
  ('staff_profile_now', 'no author', 'a Boss''s in-character profile: public'),
  ('standings', 'no author', 'standings per character: public, never tied to a post'),
  ('thread_follows', 'no author', 'the caller''s own follows (row security)'),
  ('thread_last', 'swept', 'a thread''s last poster'),
  ('thread_list', 'swept', 'a thread''s first and last poster'),
  ('thread_open', 'swept', 'a thread''s first and last poster'),
  ('thread_view_counts', 'no author', 'view counts of a thread'),
  ('threads', 'no author', 'a thread''s title and counters'),
  ('turns_announced', 'no author', 'a Turn is the character''s own public Act, never a post'),
  ('wallet_events', 'no author', 'the caller''s own wallet events'),
  ('wallets', 'no author', 'the caller''s own wallet'),
  ('gear_kinds', 'no author', 'the instance''s gear catalog (key, rarity): no character'),
  ('gear_ledger', 'no author', 'the caller''s own gear, by account (row security)'),
  ('gear_worn', 'no author', 'the outfit a public character wears (0205): a fact of the character, never of a post'),
  ('random_events', 'no author', 'the caller''s own random events (row security)'),
  ('trophy_kinds', 'no author', 'the trophy catalog (key, name, line, belt, art): no character')
) t(n, m, w);
insert into listed (kind, name, mark, why)
select 'function', n, m, w from (values
  ('spin_answer_place', 'no author', 'the place of a thread spun from a report, a verdict, an appeal or a ruling (thread_open calls it): the asker is read as acts_public shows it, the stand-in under a live author veil (supabase/tests/0422-spin-answers.sql, section 5, drives it red against a read of acts.character); the staff and the names are public'),
  ('spin_board', 'no author', 'the board a spin of an Act lands on (its thread''s board, the first open board for The System''s): a fact of the thread, never of a character (supabase/tests/0428-spin-board.sql)'),
  ('spin_places', 'no author', 'the open boards and the caller''s own character''s bars on them (acting() first): boards and bars are public, no post or author is read (supabase/tests/0428-spin-board.sql)'),
  ('admin_contact', 'no author', 'one setting, the same for every caller'),
  ('job_status', 'no author', 'each scheduled kayfabb- job''s schedule, whether it is active, its first and last good run and the grace (0450): jobs, never a character or a post; the same for every caller'),
  ('admin_jobs', 'no author', 'an admin''s read of the jobs: job_status''s columns, pg_cron''s last run and whether two Vault secrets exist, never a value (0450); refused to a player'),
  ('accept_conduct', 'no author', 'a write: the caller''s own acceptance of the code of conduct'),
  ('admin_failed_mail', 'no author', 'an admin''s read of the mail that failed: the account it was for and the template, never a post or a character; refused to a player'),
  ('admin_reports', 'swept', 'an admin''s open reports and edits awaiting a look: real moderation speaks plainly and names the author''s ACCOUNT (never the character, its name or the stand-in) beside the words, as admin_queue names its true author by design; it is probed as an admin against a reported veiled post, and refused to a player'),
  ('admin_version', 'no author', 'an admin''s read of one version''s words: text, no character'),
  ('back_closed', 'no author', 'whether a face-down play has sprung or been taken back: a boolean'),
  ('conceal_layer', 'no author', 'whether a version''s quote layer is made, and its words (null for a hidden version): no character; the concealment keys on the Act, never on who asks'),
  ('conduct_accepted', 'no author', 'whether the caller''s own account has accepted the current code'),
  ('decide', 'no author', 'an admin''s write: answers the decision id it wrote'),
  ('decide_report', 'no author', 'an admin''s write: answers the decision ids it wrote'),
  ('my_bar', 'no author', 'the caller''s own account''s suspension or ban'),
  ('my_conduct_log', 'no author', 'the caller''s own decisions on the caller''s own posts, by id: no character'),
  ('my_hidden_version', 'swept', 'a hidden post''s words and state, to its own player alone (the answer takes as long for anyone and is null for another player); probed as a third player against a veiled post'),
  ('my_open_reports', 'no author', 'how many reports the caller''s own account has open'),
  ('my_application', 'no author', 'the caller''s own application, waiting on a name (0930): a name, a class and pronouns they sent themself, no post and no character'),
  ('quote_hidden', 'no author', 'whether any version of a post is hidden: a boolean'),
  ('report_post', 'no author', 'a write: answers the report id it wrote, whoever owns the post (it reads no character)'),
  ('shown_payload', 'no author', 'a pure function of its arguments'),
  ('post_kind', 'no author', 'a pure function of its argument: whether an Act''s kind is a post for a card'),
  ('version_hidden', 'no author', 'whether a version is hidden: a boolean'),
  ('act_forged', 'no author', 'a pure function of its argument (an Act''s payload: the posts its quotes forge, 0393)'),
  ('admin_machine', 'no author', 'an admin''s screen of the machine'),
  ('admin_queue', 'no author', 'an admin''s queue: real moderation speaks plainly and admins see the true author by design (decided in planning); refused to a player'),
  ('alerts_page', 'swept', 'the caller''s alerts and the Acts they lead to'),
  ('alert_line_refs', 'no author', 'what alerts_page''s ruling, gift and drew rows name (0423), merged into the caller''s own page: the Acts and the drawer are read through acts_public, which shows the stand-in under a live author veil; a fallTaken''s taker is an infraction''s public payload and a warning''s Mod a staff character'),
  ('apologize', 'no author', 'a write: answers the Act it wrote, to the caller who wrote it'),
  ('ban_from_bar', 'no author', 'a pure function of its argument: which kind of ban a payload is'),
  ('banned_until', 'no author', 'a character''s ban: a public fact of the character'),
  ('bar_full_until', 'no author', 'a character''s ban from a full warn bar (0850): a public fact of the character, never of a post'),
  ('ban_ends', 'no author', 'when one ban ends (0361): a public fact of the ban and its character, never of a post'),
  ('lockout_ends', 'no author', 'when one lockout ends (0402): a public fact of the spring and its character, never of a post'),
  ('locked_out_until', 'no author', 'a character''s lockout in a thread: a public fact of the character, never of a post'),
  ('barred', 'no author', 'a character''s bar from a board: a public fact of the character'),
  ('card_relief', 'no author', 'the points the cards played on a character took off one infraction (0361): a public fact of the character, never of a post'),
  ('bars_of', 'no author', 'a character''s bars: a public fact of the character'),
  ('bbcode_plain', 'no author', 'a pure function of its argument'),
  ('bbcode_plain_host_ok', 'no author', 'a pure function of its argument'),
  ('bbcode_plain_ipv4_number', 'no author', 'a pure function of its argument'),
  ('bbcode_plain_pct', 'no author', 'a pure function of its argument'),
  ('bbcode_plain_punycode_ok', 'no author', 'a pure function of its argument'),
  ('bbcode_plain_query_v', 'no author', 'a pure function of its argument'),
  ('bbcode_plain_quote_act', 'no author', 'a pure function of its argument'),
  ('bbcode_plain_quote_head', 'no author', 'a pure function of its argument'),
  ('bbcode_plain_trim', 'no author', 'a pure function of its argument'),
  ('bbcode_plain_u16len', 'no author', 'a pure function of its argument'),
  ('bbcode_plain_url_ok', 'no author', 'a pure function of its argument'),
  ('bbcode_plain_video_ok', 'no author', 'a pure function of its argument'),
  ('bbcode_walk', 'no author', 'a pure function of its arguments'),
  ('quote_norm', 'no author', 'a pure function of its argument'),
  ('quote_run_cap', 'no author', 'a pure function of its argument'),
  ('beat_mod_name', 'no author', 'a Mod Bot''s name for a board'),
  ('board_page', 'swept', 'a board''s page: its threads'' first and last posters'),
  ('board_closed_to', 'no author', 'a closed board''s ways out: boards by name'),
  ('board_stubs', 'no author', 'the threads that moved off a board: ids, titles and boards'),
  ('staff_stickies', 'no author', 'a board''s pinned staff threads: ids and the time each was pinned'),
  ('board_page_ids', 'no author', 'a board page''s thread ids: listed threads, newest activity first'),
  ('move_thread_names', 'no author', 'the titles and boards of the threads a move names'),
  ('move_slots', 'no author', 'the card or pack and the price a move on the machine names'),
  ('boot', 'swept', 'the app''s first read: the caller''s own characters and public settings'),
  ('boss_roster_names', 'no author', 'staff names'),
  ('cutting_acts', 'no author', 'the ids of the card Acts that cut a given list of plays (0405): ids alone, of Acts whose cut acts_public already shows; the Acts are read through acts_public by id, which applies every veil'),
  ('post_play_ids', 'no author', 'the ids of the plays in force on a list of posts and each kind''s newest and most drawn (0410): ids alone, from the kept rows of public Acts; the Acts are read through acts_public by id, which applies every veil'),
  ('post_rewind_plays', 'no author', 'the live rewind plays on a list of posts (0413): play ids, posts and played times alone, from the kept rows of public Acts; each view is read through rewind_view_of, which reads acts_public and applies every veil'),
  ('moves_now', 'no author', 'what each move is now (0493): the move, its latest end and keep and a public count, all Acts of staff characters (no player writes a move, an end or a keep) and a count of characters and posts; no post of a player is read, so no author veil applies'),
  ('board_card_ids', 'no author', 'the ids of the board cards written in a thread, within a page''s span (0438): ids alone, found by the thread and the card''s reach; the Acts are read through acts_public by id, which applies every veil'),
  ('visit_infractions', 'no author', 'the ids of the infractions that name a list of visits (0467), through acts_infractions_by_visit: ids alone; the Acts are read through acts_public by id, which applies every veil'),
  ('post_kind_counts', 'no author', 'how many plays a post has had of each kind, and how many took (0410): counts of public plays by their public kind, a back counted as a back'),
  ('play_rider_ids', 'no author', 'the ids of the springs and take-backs of a list of backs (0410): ids alone; the Acts are read through acts_public by id, which applies every veil'),
  ('kind_play_ids', 'no author', 'the ids of a page of a kind''s plays that are over on a post (0410): ids alone, from the kept rows; the Acts are read through acts_public by id, which applies every veil'),
  ('post_plays', 'swept', 'the plays of a list of posts (0410): the Acts through acts_public, so the veil is applied as in thread_page'),
  ('kind_plays', 'swept', 'a page of a kind''s older plays on a post (0410): the Acts through acts_public and the casters'' heads through characters_public, so the veil is applied as in thread_page'),
  ('card_ended', 'no author', 'whether a play has ended'),
  ('card_held', 'no author', 'the count of a card in the caller''s own hand'),
  ('card_row_sign', 'no author', 'which way a card row moves a copy (0463): pure, reads no table and takes no post or character'),
  ('card_of_play', 'no author', 'the card a play is of'),
  ('play_landed_at', 'no author', 'when a play landed: its card Act''s public time'),
  ('card_target', 'no author', 'a post''s words, length and the plays on it: no character'),
  ('card_target_reach', 'swept', 'what is up above a post, read from the character shown'),
  ('create_character', 'no author', 'a write: the caller''s own new character'),
  ('create_invite', 'no author', 'a write: the caller''s own invitation'),
  ('act_once', 'no author', 'runs one of the caller''s own calls, itself listed here, and answers what it answered (0570)'),
  ('run_call', 'no author', 'runs, with the caller''s privileges, a function the caller may call already, each listed here (0570)'),
  ('request_answer', 'no author', 'the answer the caller''s own earlier press was given, for their own account alone (0570)'),
  ('settle_request', 'no author', 'as request_answer, or closes the caller''s own id (0570)'),
  ('request_keep_mine', 'no author', 'a write that answers nothing, and refused outside act_once (0570)'),
  ('describe_board', 'no author', 'an admin''s write'),
  ('dismiss_handover_todo', 'no author', 'an admin''s write'),
  ('unpin_staff_thread', 'no author', 'an admin''s write: a staff thread''s pin'),
  ('admin_staff_pins', 'no author', 'an admin''s read: the live pins of staff threads, with their titles'),
  ('drive_gifts', 'no author', 'a drive''s donors: characters that gave, public, never a post''s author'),
  ('drive_gifts_page', 'no author', 'a drive''s donors: characters that gave, public, never a post''s author'),
  ('author_veil_live', 'no author', 'whether a veil play is a live author veil (0434): acts_public''s own check, which its reader runs; it answers what the projection shows every reader and names no one'),
  ('stand_in_acts', 'no author', 'the stand-in''s own Acts from the live veils (0434), for its profile and record: the ids acts_public shows under the stand-in to every reader, null for any other character; it names no author'),
  ('author_veil_covers', 'no author', 'whether a live author veil covers an Act (0434): acts_public''s own check, which its reader runs; it answers what the projection shows every reader (the stand-in or the author) and names no one'),
  ('ballot_secret', 'no author', 'whether a poll is secret (0395): a public fact of the poll, which acts_public''s reader runs; it names no one'),
  ('cast_ballot', 'no author', 'a write (0395): answers the ballot through the projection, which names no character on a secret poll, and the poll''s counts of characters'),
  ('poll_ballots', 'no author', 'a public poll''s ballots through acts_public (0396), whose projection puts the stand-in where a veiled author''s own ballot is (0395); the post''s author is not read, and a secret poll is refused'),
  ('poll_voter_acts', 'no author', 'the ids of a public poll''s counted ballots (0396), nothing for a secret poll: ids alone, which acts_public then projects by primary key, the veil''s stand-in included'),
  ('poll_ballot_acts', 'no author', 'the ids of a public poll''s ballots (0396), nothing for a secret poll: ids alone, which acts_public then projects by primary key, the veil''s stand-in included'),
  ('close_poll', 'no author', 'a write (0395): answers the close through the projection and the poll''s counts, to the poll''s own author'),
  ('close_offer_as_admin', 'no author', 'a write (0484): an admin''s close of a trade offer has no character; it answers the offer''s id alone, never an account or a pack'),
  ('trading_page', 'no author', 'the Trading Post''s open and mine tabs (0485): offers by id, lines and times, with `mine` the caller''s own bit; no account, character, taker or pack id at any depth'),
  ('trading_page_rows', 'no author', 'the definer behind trading_page (0485): the same answer, no account, character, taker or pack id'),
  ('trades_recent', 'no author', 'the taken offers (0485): each offer''s lines and what its taker gave, by kind and month; no account, character, taker or pack id'),
  ('my_trade_log_rows', 'no author', 'the caller''s own trade events (0485), named by the offer''s id and its lines; never the other side or a pack id'),
  ('close_poll_as_admin', 'no author', 'a write (0395): an admin''s close has no character; answers the close through the projection and the poll''s counts'),
  ('edit_post', 'no author', 'a write: answers the Act it wrote through the projection, to its author'),
  ('effects_above', 'swept', 'the plays above the characters of a page, which are the characters shown'),
  ('fall_spent', 'no author', 'whether a filing took a fall play (0361): the play and the infraction that names it are public Acts, and no character is answered'),
  ('finished_seasons', 'no author', 'seasons'),
  ('fold_text', 'no author', 'a pure function of its argument'),
  ('follow_thread', 'no author', 'a write: the caller''s own follow'),
  ('following_thread', 'no author', 'whether the caller follows a thread'),
  ('group_now', 'no author', 'a character''s group: a public fact of the character, made from the same projected count as character_post_counts (character_counts_shown), so it follows the count a player reads and never the true one'),
  ('here', 'no author', 'the presence poll: answers presence_box (swept) after writing the caller''s own presence'),
  ('hold_move', 'no author', 'an admin''s write'),
  ('index_page', 'swept', 'the index: each board''s latest thread (no poster is read today; its sweep can only show absence)'),
  ('infraction_relief', 'no author', 'the caller''s own infraction'),
  ('intercept', 'no author', 'a write: the caller''s own answer to a Mod Bot'),
  ('is_admin', 'no author', 'whether the caller is an admin'),
  ('log_page', 'swept', 'the caller''s log and the Acts it names'),
  ('log_keys', 'no author', 'the names of the caller''s own lines (a source, an id of an Act or row, a time) and never a character'),
  ('log_reached', 'no author', 'ids of the Acts given and of those they point at, by target and payload pointers acts_public shows as they are: no character'),
  ('mark_read', 'no author', 'a write: the caller''s own reading place'),
  ('open_pack', 'no author', 'a write: the caller''s own sealed pack opened (0377); a pack that is not the caller''s is refused as one that does not exist'),
  ('close_cue', 'no author', 'a write: the caller''s own closed cue'),
  ('follow_cue', 'no author', 'a write: the caller''s own followed cue'),
  ('move_expires_at', 'no author', 'a move''s time'),
  ('move_progress', 'no author', 'a move''s progress, computed from public Acts'),
  ('multiplier_in_force', 'no author', 'one number for everybody, what a window counts by'),
  ('move_slot', 'no author', 'an admin''s write'),
  ('my_account_opened', 'no author', 'the caller''s own account'),
  ('my_alerts', 'no author', 'the caller''s own alerts: the character alerted is the caller''s own'),
  ('my_alerts_unread', 'no author', 'a count of the caller''s own alerts'),
  ('my_apologies', 'no author', 'the caller''s own apologies'),
  ('my_stretches', 'no author', 'when the caller held each mask they have ever held (0517): it takes no argument and answers auth.uid() alone, so it says nothing of who held a mask before or after'),
  ('my_characters_page', 'no author', 'the caller''s own characters'),
  ('my_settlement_moved', 'no author', 'the caller''s own settlement'),
  ('my_totals_withheld', 'no author', 'whether a post''s totals are withheld from the caller''s own account (a totals veil, 0358): a boolean about the totals, never a character; the reaction_tallies policy calls it'),
  ('next_settlement_at', 'no author', 'a time'),
  ('open_account', 'no author', 'a write: the caller''s own account'),
  ('open_appeal', 'no author', 'a write: the caller''s own appeal'),
  ('open_report', 'no author', 'a write: refuses a post whose author is hidden, in words that name no one'),
  ('pack_pulls_problem', 'no author', 'a pure function of its argument'),
  ('phrase_fold', 'no author', 'a pure function of its argument'),
  ('phrase_in', 'no author', 'a pure function of its arguments'),
  ('phrase_norm', 'no author', 'a pure function of its argument'),
  ('phrase_word_class', 'no author', 'a constant'),
  ('pinned_threads', 'no author', 'a board''s pinned threads: ids'),
  ('play_moment', 'swept', 'a play''s moment: the post as the projection shows it'),
  ('rewind_points', 'no author', 'the moments a rewind may name (0510): ids of the post, its edits and its card plays, their times and card keys; no character'),
  ('rewind_view', 'swept', 'a rewind''s view (0413): the post as the projection shows it at the point the play names, through act_projection and acts_public as play_moment reads it'),
  ('rewind_view_of', 'swept', 'the same view (0518), a rewound wall''s strokes left out where a thread''s page asks for it'),
  ('spin_moment', 'no author', 'a spin''s moment (0351) is of the post it was pressed at, which is never veiled: a spin is refused at a veiled post (spin_written reads the shown author) and a veil is refused on a post a spin was pressed at (land_refusal), both in 0304-post-veils.sql, section 9b; it reads its version and the plays as play_moment does, through the projection'),
  ('post', 'no author', 'a write: answers the Act it wrote through the projection, to its author'),
  ('post_tails', 'swept', 'the words written on posts: no character'),
  ('post_update', 'no author', 'an admin''s write'),
  ('presence_box', 'swept', 'who is here: the staff listed leave out the stand-in'),
  ('profile_page', 'swept', 'a profile and its newest Acts'),
  ('members_page', 'swept', 'the member list (1025): each row''s posts are the number shown, and its last active skips what a live author veil covers'),
  ('member_count', 'no author', 'how many members there are (1025): a number of characters, never of a post'),
  ('last_active', 'no author', 'a character''s newest post, spin or card as the board shows its author (1025): a time, naming no one; that it skips a veiled Act is held by 1025-members.sql'),
  ('pronouns_hold', 'no author', 'a pure function of its argument'),
  ('punishment_words', 'no author', 'the words of the caller''s own punishment'),
  ('quote_check', 'no author', 'answers which posts a draft''s real quotes doctor (0393): ids the draft itself names, judged against versions an admin has not hidden, which the History shows everyone, and nothing of an owner, a class or a reader'),
  ('queue_page', 'no author', 'an admin''s queue'),
  ('reaches_hold', 'no author', 'a pure function of its argument'),
  ('react', 'no author', 'a write: answers the tally of an Act, no character'),
  ('record_page', 'swept', 'a character''s record of Acts'),
  ('reissue_invite', 'no author', 'a write: the caller''s own invitation'),
  ('release_effect', 'no author', 'a write: a play''s release'),
  ('replace_queued_description', 'no author', 'an admin''s write'),
  ('replace_successor', 'no author', 'an admin''s write'),
  ('replay_tour', 'no author', 'a write: the caller''s own preference'),
  ('restore_character', 'no author', 'a write: the caller''s own character'),
  ('restore_tips', 'no author', 'a write: the caller''s own preference'),
  ('result_place', 'no author', 'a season''s result for a character: public'),
  ('results_page', 'no author', 'a season''s results: public, per character'),
  ('resume_tips', 'no author', 'a write: the caller''s own preference'),
  ('retire_character', 'no author', 'a write: the caller''s own character'),
  ('reverse_card', 'no author', 'an admin''s write: answers the card_end it wrote'),
  ('reverse_move', 'no author', 'an admin''s write'),
  ('save_machine', 'no author', 'an admin''s write'),
  ('screen_refusal', 'no author', 'a refusal''s words'),
  ('search_cursor_cast', 'no author', 'a pure function of its argument'),
  ('search_cursor_ok', 'no author', 'a pure function of its arguments'),
  ('search_lang', 'no author', 'a setting'),
  ('search_matches', 'swept', 'a definer; returns shown_author, so a veiled post is the stand-in''s'),
  ('search_post_cards', 'no author', 'the cards on a post: no character'),
  ('search_posts', 'swept', 'returns the projection''s character (shown_author), never post_search.character'),
  ('search_suggest', 'swept', 'suggests thread titles, boards and characters by name: no post''s author (its sweep can only show absence)'),
  ('search_suggest_threads', 'no author', 'suggests thread titles and boards: no author'),
  ('search_thread_matches', 'swept', 'a definer; counts by author through the veil as search_match_conds does'),
  ('search_threads', 'swept', 'returns the projection''s character (shown_author), never post_search.character'),
  ('search_updates_thread', 'no author', 'the Updates thread''s id'),
  ('search_walk', 'swept', 'a definer; its rows come from search_matches_sql''s text, so a veiled post is the stand-in''s'),
  ('search_words', 'no author', 'a pure function of its arguments'),
  ('season_news', 'no author', 'season news: public'),
  ('season_page', 'no author', 'a season''s page: results per character, public'),
  ('see_alerts', 'no author', 'a write: the caller''s own mark'),
  ('see_settlement', 'no author', 'a write: the caller''s own mark'),
  ('see_tip', 'no author', 'a write: the caller''s own tips'),
  ('see_welcome', 'no author', 'a write: the caller''s own mark'),
  ('set_admin_contact', 'no author', 'an admin''s write'),
  ('set_office', 'no author', 'an admin''s write'),
  ('set_preferences', 'no author', 'a write: the caller''s own preferences'),
  ('set_presence_hidden', 'no author', 'a write: the caller''s own character''s presence'),
  ('set_profile', 'no author', 'a write: the caller''s own profile'),
  ('give_up', 'no author', 'a write: the caller''s own character into the Pound, answering its own Act'),
  ('reclaim', 'no author', 'a write: the caller''s own character back out of the Pound'),
  ('write_letter', 'no author', 'a write: the caller''s own letter for a waiting character'),
  ('pound_page', 'no author', 'the characters waiting in the Pound, each under its own public give-up; it reads no post'),
  ('picture_words', 'no author', 'what a machine said of the pictures at the addresses asked about (1005): no post, no character and no count, and the same answer whoever posted one'),
  ('punishments_now', 'no author', 'the bans and bars on a character the caller holds: ids, rules and dates, no character'),
  ('set_slot', 'no author', 'an admin''s write'),
  ('skip_tips', 'no author', 'a write: the caller''s own tips'),
  ('span_interval', 'no author', 'a pure function of its argument'),
  ('spin', 'no author', 'a write: answers the Act it wrote through the projection, to its author'),
  ('staff_career', 'no author', 'a staff character''s career: public'),
  ('staff_days_crowd', 'no author', 'a persona''s last seven days of crowd response (0479): four counts, an outcome, a stance and a reason, and for the Act a stance is about only its ids ({ act, thread, seq }, read through acts_public and nothing hidden); no character, name or account, so a veil on the post changes nothing it shows, and the same answer for every caller'),
  ('staff_request_days', 'no author', 'how many days a request waits for a ruling (0461): one setting, the same for every caller'),
  ('standing_place', 'no author', 'a character''s place: public'),
  ('standings_page', 'no author', 'standings: public, per character'),
  ('standings_season', 'no author', 'a season number'),
  ('start_thread', 'no author', 'a write: answers the Act it wrote through the projection, to its author'),
  ('suggest_characters', 'no author', 'characters by name prefix: all characters_public shows, the stand-in included'),
  ('surface_acts', 'swept', 'a wall''s live draws and washes, through acts_public: a wash is the post''s own character''s, so on a veiled post it is the stand-in''s'),
  ('post_current_version', 'no author', 'the id of a post''s latest edit Act (or the post itself): both public, the same version acts_public already shows as `version`; no owner, class or reaction'),
  ('surface_places_now', 'no author', 'a draw''s places (group and spot) for a post''s current version: public Act data a viewer already sees drawn, with no character, owner, class or reaction'),
  ('surface_shares', 'no author', 'each live draw''s painted cells, by the draw''s id: a count, no character'),
  ('thread_page', 'swept', 'a thread''s page'),
  ('character_entrances', 'swept', 'a character''s entrance (0491), read from acts_public: a veiled first post is the stand-in''s, so it is never its author''s entrance while the veil is live; here A entered before P, so the probe can only show absence, and a veiled first post is 0491-entrances.acceptance.sql''s'),
  ('character_returns', 'swept', 'a character''s returns after its adoptions (0590): its give_ups, public Acts no veil covers, and the posts after them read from acts_public, so a veiled post is no return while the veil is live'),
  ('tip_keys_ok', 'no author', 'a pure function of its argument'),
  ('surface_coat_string_ok', 'no author', 'a pure function of its argument'),
  ('surface_takes_ok', 'no author', 'a pure function of its argument'),
  ('turn', 'no author', 'a write: the caller''s own character'),
  ('announce_turn', 'no author', 'a write: the caller''s own character; answers the Act it wrote through the projection, to its author'),
  ('unmask', 'no author', 'a write: answers the Act it wrote through the projection, to its author'),
  ('update_payload_problem', 'no author', 'a pure function of its argument'),
  ('updates', 'no author', 'the developer''s updates: public, written by an admin'),
  ('updates_page', 'no author', 'the developer''s updates: public, written by an admin'),
  ('origin_moment', 'no author', 'a spun thread''s origin moment (0372): decided from the thread''s origin place and answered by play_moment and spin_moment, which read the post''s author as shown_author; it names no character itself'),
  ('visit_quiz', 'no author', 'a visit''s quiz: no character'),
  ('visit_outcome_posts', 'no author', 'the ids of a visit''s outcome posts (0451), public posts by the visit''s Mod: no character, and the same answer for every caller'),
  ('outcome_page_rows', 'no author', 'from the page''s posts, the visits their outcome posts answer (0451): ids and the outcome''s kind, for public posts, the same answer for every caller'),
  ('warn_points', 'no author', 'a character''s warn points: a public fact of the character'),
  ('whoami', 'no author', 'the caller''s own account'),
  ('withdraw_turn', 'no author', 'a write: the caller''s own character'),
  ('admin_links', 'no author', 'an admin''s read of the link flags and known links (0531): accounts and the names of their characters beside the evidence of a signal, real moderation that speaks plainly; no post, no author of one'),
  ('admin_address_set', 'no author', 'an admin''s read of whether the instance has an admin address (0531), for the admin pages'' strip: one boolean, null for anyone else; no post, no author'),
  ('close_link_flag', 'no author', 'an admin''s close of a link flag (0531): names a flag and a word, returns nothing; no post'),
  ('remove_known_link', 'no author', 'an admin''s removal of a known link (0531): names two accounts, returns nothing; no post'),
  ('allow_door_address', 'no author', 'an admin''s allowance of one address on a door flag (0531): names a flag and an address, returns nothing; no post'),
  ('remove_address_allowance', 'no author', 'an admin''s removal of an allowed address (0531): names an allowance, returns nothing; no post'),
  ('admin_awards', 'no author', 'an admin''s read of the awards given: each names the recipient character, its giver in words (a Boss or the season) and the award''s move, a staff Act; no post'),
  ('admin_character_named', 'no author', 'an admin''s lookup of a character by its name, for an award: a name is public'),
  ('award_trophy', 'no author', 'an admin''s write: an award to a named character'),
  ('belt_lineage', 'no author', 'a belt''s holders in order: characters that were given it, by award, never by post'),
  ('cosmetic_log_rows', 'no author', 'the caller''s own cosmetic log rows: gear and trophies of the caller''s own characters'),
  ('give_failed_award', 'no author', 'an admin''s write: an award a failed move left owing'),
  ('grant_gear', 'no author', 'an admin''s write: gear to a character'),
  ('make_trophy', 'no author', 'an admin''s write: a trophy kind'),
  ('my_wardrobe', 'no author', 'the caller''s own gear'),
  ('profile_cosmetics', 'no author', 'a public character''s outfit and trophy shelf, by character id: a fact of the character, never of a post'),
  ('reverse_award', 'no author', 'an admin''s write: takes an award back'),
  ('trophies_of', 'no author', 'a public character''s trophies, by character id: each names its giver in words and its move, a staff Act'),
  ('trophy_award_failures', 'no author', 'an admin''s read of the awards a failed move left owing: characters by name')
) t(n, m, w);

-- ---------------------------------------------------------------------------------------------------------------- the columns ----
-- A relation judged by its name says nothing of a column that names a character (`effect_state` was marked `no author` for "no character" while it kept `saved_by`, the post's author, for every reader). So every COLUMN a signed-in
-- player may read that can name a character is listed by name here: a uuid column with a foreign key to characters(id) (a table's), and any column of a table or a view whose name says it may (`charact`, `saved_by`, `setter`,
-- `author`, or ending in `by`: a view carries no foreign key). `swept`: the relation is swept (probed below) and the column is read there. `no author`: the reason is true of how the column is written: the caller's own row,
-- a public fact of the character that no post's author's presence is part of, or text that names no character. A column that could name a veiled post's author to anyone but that author's player is marked in neither way: it
-- fails the check, and is fixed (shown as the projection shows it, or not granted) or reported as open, never listed away.
create temp table listed_columns (rel text not null, col text not null, mark text not null check (mark in ('swept', 'no author')), why text not null, primary key (rel, col));
insert into listed_columns (rel, col, mark, why) values
  ('acts_public', 'character', 'swept', 'the projection: the stand-in for a veiled post and the Acts derived from it'),
  ('alerts', 'character', 'no author', 'the character alerted: a row of the caller''s own account (policy `account = auth.uid()`)'),
  ('bars_now', 'character', 'no author', 'the character a board bars (a conferGroup move): a public fact of the character, never of a post'),
  ('character_post_counts', 'character', 'swept', 'counts as acts_public shows them; the stored count (character_post_counts_base) is granted to no one'),
  ('character_profiles', 'character', 'no author', 'a debuted character''s public profile (policy: characters_public)'),
  ('class_history', 'character', 'no author', 'the caller''s own characters'' classes, those begun while the caller held the character (policy: my_stretches)'),
  ('class_reveals', 'character', 'no author', 'a reveal, a Turn or an unmask is the character''s own public Act, never a post or its author'),
  ('current_standings', 'character', 'no author', 'a character''s standing: public, never tied to a post'),
  ('gear_ledger', 'through', 'no author', 'the caller''s own gear (policy `account = auth.uid()`) and the character it was given through, theirs'),
  ('gear_worn', 'character', 'no author', 'the outfit a public character wears (policy: characters_public)'),
  ('ledger', 'character', 'no author', 'the caller''s own ledger (policy `account = auth.uid()`)'),
  ('moves_log', 'ended_by', 'no author', 'text: why and by whom a Boss''s move ended (a Boss or the admin), staff and public'),
  ('moves_log', 'kept_by', 'no author', 'text: the staff key that kept a move: staff, public'),
  ('my_appeals', 'character', 'no author', 'the caller''s own appeals (the view filters by auth.uid())'),
  ('my_bans', 'against', 'no author', 'the other side of the match a duel card made: a post a card was played from, or whose back sprang, takes no veil, so the play names it in public'),
  ('my_bans', 'against_name', 'no author', 'that side''s name, which the play names in public'),
  ('my_bans', 'card', 'no author', 'text: a card''s key'),
  ('my_bans', 'character', 'no author', 'the caller''s own bans (the view filters by auth.uid())'),
  ('my_bans', 'play', 'no author', 'the duel card''s play, a public Act'),
  ('my_duels', 'against', 'no author', 'the other side of the caller''s own duel: the play names it in public'),
  ('my_duels', 'against_name', 'no author', 'that side''s name, which the play names in public'),
  ('my_duels', 'card', 'no author', 'text: a card''s key'),
  ('my_duels', 'character', 'no author', 'the caller''s own side (the view filters by auth.uid())'),
  ('my_duels', 'play', 'no author', 'the duel card''s play, a public Act'),
  ('my_cards_ended', 'character', 'no author', 'the caller''s own plays, found through the characters the caller held at the play (owner rights, filtered by my_stretches, 0517): the caller is the caster'),
  ('my_cards_ended', 'post_author_name', 'swept', 'the name of the post''s author as the projection shows it (shown_author): the stand-in while a veil is up'),
  ('my_draws', 'character', 'swept', 'the caller''s own drawings and the washes that cut them: a wash is the post''s own character''s, so it shows the stand-in while the post''s veil is up'),
  ('my_face_down', 'ended_by', 'no author', 'text: sprung, taken back or time, of the caller''s own back'),
  ('my_group_moves', 'character', 'no author', 'the caller''s own character a group move was made on (security invoker over characters: the caller''s own)'),
  ('my_group_moves', 'ended_by', 'no author', 'text: how a group move ended'),
  ('my_infractions', 'character', 'no author', 'the caller''s own infractions (the view filters by auth.uid())'),
  ('my_falls_taken', 'character', 'no author', 'the caller''s own character a fall was taken for (the view filters by auth.uid()): a filing names it, and only a visit files, so the post was visited and takes no veil'),
  ('my_ledger', 'character', 'no author', 'the caller''s own ledger'),
  ('my_ledger_shares', 'character', 'no author', 'the caller''s own ledger shares (the ledger row is the caller''s)'),
  ('my_posts_played_on', 'target_character', 'no author', 'the character played on, which the view''s own filter makes the caller''s (the caller held the post''s, the target''s or the thread''s opener''s character at the play)'),
  ('my_reactions', 'character', 'no author', 'the caller''s own reactor character (reactor_account = auth.uid())'),
  ('my_reports', 'character', 'no author', 'the reporter: the caller''s own character; the reported post is named by its id and its author is not read'),
  ('my_reports_left', 'character', 'no author', 'how many reports each of the caller''s own characters has left'),
  ('my_scored_as', 'character', 'no author', 'the caller''s own character a scored-as play was named for (held by the caller then: my_stretches)'),
  ('my_ballots', 'character', 'no author', 'the caller''s own character a ballot was cast through (held by the caller then: my_stretches), a secret ballot''s too: the player''s own fact'),
  ('my_latest_ballots', 'character', 'no author', 'the caller''s own character a ballot was cast through (held by the caller then: my_stretches), a secret ballot''s too: the player''s own fact'),
  ('my_poll_closes', 'character', 'no author', 'the caller''s own character that wrote the poll an admin closed (held by the caller then: my_stretches): the player''s own fact'),
  ('my_seen', 'character', 'no author', 'the caller''s own character that wrote the post a persona read (held by the caller then: my_stretches): the player''s own fact'),
  ('my_seen', 'by', 'no author', 'the staff persona that read the post: public as the Act is'),
  ('my_threads_moved', 'character', 'no author', 'the caller''s own character that started the moved thread (held by the caller at the move: my_stretches): the player''s own fact'),
  ('my_veiled_posts', 'character', 'no author', 'the caller''s own rows by design: a live author veil on a post of a character the caller held when it was written (0304-post-veils.sql: nobody else''s)'),
  ('my_walls_drawn_on', 'character', 'no author', 'the drawer or washer of a mark on a wall on the caller''s own post: a draw is a public Act of any character, a wash is the post''s own character''s, the caller''s'),
  ('pending_turns', 'character', 'no author', 'the caller''s own pending Turns (policy: the character''s owner is auth.uid())'),
  ('play_reach', 'character', 'no author', 'the TARGET of a card at character reach, public as the play is; the post it was played from is the target''s own and names it, so a veil is refused there and none is played from a veiled post (0304-post-veils.sql, section 9)'),
  ('random_events', 'character', 'no author', 'the caller''s own random events (policy `account = auth.uid()`)'),
  ('reading', 'first_character', 'no author', 'the caller''s own character at their first read of a thread (policy `account = auth.uid()`; mark_read refuses one the caller does not play)'),
  ('season_results', 'character', 'no author', 'a season''s result per character: public, never tied to a post'),
  ('season_size', 'characters', 'no author', 'a count of characters in a season'),
  ('standings', 'character', 'no author', 'standings per character: public, never tied to a post'),
  ('thread_last', 'last_character', 'swept', 'a thread''s last poster, under thread_open''s own stand-in (0770)'),
  ('thread_list', 'first_character', 'swept', 'a thread''s first poster, as the projection shows it (shown_author)'),
  ('thread_list', 'last_character', 'swept', 'a thread''s last poster, as the projection shows it (shown_author)'),
  ('thread_open', 'first_character', 'swept', 'a thread''s first poster, as the projection shows it (shown_author)'),
  ('thread_open', 'last_character', 'swept', 'a thread''s last poster, as the projection shows it (shown_author)'),
  ('turns_announced', 'character', 'no author', 'a Turn is the character''s own public Act, never a post');

-- The columns of a view that reads characters.name, characters.id or acts.character (itself or through another view: pg_temp.reads_character), each judged one by one, grouped by what is true of them all. The view's rule is
-- what the catalog can say of a column's source, so each text or uuid column of such a view is named here, and a column added to one is a column to judge: it reads the sweep red until it is. `swept`: the relation is probed below.
-- A group's reason says what the columns are; a column that reads a character's name or id by a path of its own has its own row (my_cards_ended.caster_name, which a signed-in player read as the true name of a veiled post's author).
insert into listed_columns (rel, col, mark, why)
select g.rel, c, g.mark, g.why
from (values
  ('acts_public', array['id', 'kind', 'target_act_id', 'thread'], 'swept', 'the Act''s own id, kind, target and thread: public, the same for every reader (only `character` is the projection''s)'),
  ('characters_public', array['id', 'name', 'group', 'office', 'staff'], 'no author', 'a debuted character''s public face (policy: characters_public): its id, name, group, office and staff key; the stand-in is one of them, and no post''s author is in a name or an id'),
  ('class_reveals', array['act', 'class', 'thread', 'via'], 'no author', 'a reveal is the character''s own public Act: its id, the class revealed, its thread and how (reveal, Turn or unmask)'),
  ('moves_log', array['bundle', 'ended_why', 'id', 'kind', 'role', 'staff', 'thread'], 'no author', 'a Boss''s move, staff and public: the move''s id, kind, role, staff key, thread, bundle and the reason it ended'),
  ('my_appeals', array['appeal', 'punishment', 'punishment_kind', 'refund', 'ruling_act', 'thread', 'verdict'], 'no author', 'the caller''s own appeal (the view filters by auth.uid()): ids, the punishment''s kind, the refund, the verdict and the ruling''s id (a public Act of a staff character)'),
  ('my_appeals', array['hearer_name'], 'no author', 'the name of the Mod Bot that heard the appeal: a staff persona, public as it signs its rulings'),
  ('my_bans', array['ban', 'infraction', 'rule', 'ruling', 'thread'], 'no author', 'the caller''s own ban (the view filters by auth.uid()): ids, the rule and the ruling'),
  ('my_duels', array['ban'], 'no author', 'the ban of the caller''s own side of a duel, null where that side was not banned: a public Act''s id'),
  ('my_cards_ended', array['card', 'card_end', 'play', 'reach', 'side'], 'no author', 'the caller''s own plays and the plays on the caller''s own posts: ids, the card''s key, its reach and which side of the play the caller is; no character'),
  ('my_cards_ended', array['target_name'], 'no author', 'the name of what a play was aimed at: the character a card at character reach named (public as the play is, play_reach), or a thread or a board; never a post''s author'),
  ('my_cards_ended', array['caster_name'], 'swept', 'the caster of a play as the projection shows it: the caller''s own character on a play the caller made, and on a play on the caller''s own post the name acts_public shows for the play (the stand-in for a card a veiled post''s own back laid, while the veil is up)'),
  ('my_letters', array['letter', 'character', 'name', 'class', 'body', 'outcome'], 'no author', 'the caller''s own letter (the view filters by auth.uid()): its id and words, the class asked, the outcome, and the character written for, whose wait is a public Act'),
  ('my_pound', array['act', 'kind', 'character', 'name', 'why'], 'no author', 'the caller''s own give-ups (the view filters by the stay''s owner, auth.uid()): the character given up, the Act and what happened'),
  ('placements_public', array['character'], 'no author', 'an adoption is a public Act: the character adopted, never who took it'),
  ('my_characters', array['id', 'name', 'group', 'class', 'pending_class', 'pending_loudness', 'pending_announce_act', 'pending_announce_thread', 'pending_announce_title'], 'no author', 'the caller''s own characters (the view filters by owner = auth.uid()); a pending announcement Act and its thread are the caller''s own character''s (0435)'),
  ('my_draws', array['act', 'kind', 'mine', 'play', 'post'], 'swept', 'the caller''s own drawings and the washes that cut them: the Act''s id and kind, the wall''s play and post, and whether the drawing is the caller''s; never a name'),
  ('my_followed_threads', array['board', 'thread', 'title'], 'swept', 'a followed thread''s id, its board and its title'),
  ('my_group_moves', array['board', 'board_name', 'demand', 'ended_why', 'group', 'move', 'office', 'ruled_office', 'ruling', 'thread'], 'no author', 'the caller''s own group moves: ids, the board, the demand, the group and office and how the move ended'),
  ('my_infractions', array['band', 'infraction', 'post', 'rule', 'thread'], 'no author', 'the caller''s own infractions (the view filters by auth.uid()): ids, the rule and its band'),
  ('my_infractions', array['mod_name'], 'no author', 'the name of the Mod Bot that ruled: a staff persona, public as it signs its rulings'),
  ('my_infractions', array['fall_play'], 'no author', 'the fall play a filing landed on the caller''s own character (0361): the caller''s own public Act, by id'),
  ('my_bans', array['lifted_card'], 'no author', 'the key of the card whose play lifted the caller''s own ban (0361); no character'),
  ('my_falls_taken', array['infraction', 'post', 'rule', 'thread'], 'no author', 'a fall taken for the caller''s own character (the view filters by auth.uid()): ids, the rule; the post was visited, so it takes no veil'),
  ('my_falls_taken', array['mod_name'], 'no author', 'the name of the Mod Bot that ruled: a staff persona, public as it signs its rulings'),
  ('my_falls_taken', array['taker_name'], 'no author', 'the name of the character that took the fall: public, as its fall play is its own public Act on the post'),
  ('my_posts_played_on', array['play', 'post', 'reach'], 'no author', 'a play on the caller''s own post: the play''s id, the post''s id and the reach'),
  ('my_caught', array['play', 'card', 'post', 'trap', 'spring'], 'no author', 'the caller''s own card a trap caught: ids and card keys; who set the trap is not read'),
  ('my_scored_as', array['play', 'card', 'named_class'], 'no author', 'the caller''s own character''s scored-as play: its id, a card''s key and a class''s key'),
  ('my_effects_saved', array['play', 'post'], 'no author', 'an effect saved on the caller''s own post: the play''s id and the post''s id'),
  ('my_posts_played_on', array['target_name'], 'no author', 'the name of the character played on, which the view''s own filter makes the caller''s'),
  ('my_posts_written_on', array['play', 'post', 'version'], 'no author', 'a text written on the caller''s own post: ids'),
  ('my_reports', array['post', 'refund', 'report', 'thread', 'verdict', 'verdict_act'], 'no author', 'the caller''s own report: the report, the reported post''s id (not its author), the verdict, the verdict''s id (a public Act of a staff character) and the refund'),
  ('my_reports', array['mod_name'], 'no author', 'the name of the Mod Bot that ruled: a staff persona, public as it signs its rulings'),
  ('my_ballots', array['act', 'poll'], 'no author', 'the caller''s own ballot: its id and its poll (the view filters by auth.uid())'),
  ('my_poll_closes', array['act', 'poll'], 'no author', 'the admin''s close of the caller''s own poll: its id and its poll (the view filters by auth.uid())'),
  ('poll_counts', array['poll'], 'no author', 'the poll''s id; its counts are of characters and the same for every caller, with no character and no owner (0395)'),
  ('my_seen', array['act', 'post', 'thread'], 'no author', 'the `seen` Act, the post of the caller''s own character it is on and that post''s thread (the view filters by auth.uid())'),
  ('my_threads_moved', array['move', 'thread', 'from_board', 'to_board', 'title', 'from_name', 'to_name'], 'no author', 'a move of a thread the caller''s own character started: the move''s and the thread''s ids, its title, and the boards it left and went to, by id and name: public Acts'),
  ('thread_last', array['board', 'id', 'title'], 'swept', 'a thread''s board, id and title: public, the same for every reader (the last poster is listed above)'),
  ('thread_list', array['board', 'first_act', 'id', 'last_act', 'origin_act_id', 'origin_thread', 'title'], 'swept', 'a thread''s id, board, title and the ids of its opening, first and last Acts: public, the same for every reader (the first and last poster are listed above)'),
  ('thread_open', array['board', 'first_act', 'id', 'last_act', 'origin_act_id', 'origin_thread', 'title'], 'swept', 'a thread''s id, board, title and the ids of its opening, first and last Acts: public, the same for every reader (the first and last poster are listed above)'),
  ('turns_announced', array['act', 'was'], 'no author', 'a Turn is the character''s own public Act: its id and the class the character was')
) g(rel, cols, mark, why), unnest(g.cols) c;

-- The columns a signed-in player may read that can name a character, against the list: those it lacks, and those it holds that the catalog no longer has.
-- Whether a view's rule reads characters.name, characters.id or acts.character, itself or through the views it is built over (the catalog's own record of which table columns a rule references: pg_depend, with the column in
-- refobjsubid). It is the view's, not each output column's: a rule's dependencies are not kept per output column, so every text or uuid column of such a view is judged (name_like). A column's own source is not derived
-- from the catalog, because a column read through a CTE or a subquery has no dependency of its own to find (my_cards_ended.caster_name was one, and passed for want of a name that says it).
create function pg_temp.reads_character(rel oid) returns boolean language sql as $$
  with recursive seen(v) as (
    select rel
    union
    select d.refobjid from seen s
    join pg_rewrite r on r.ev_class = s.v
    join pg_depend d on d.classid = 'pg_rewrite'::regclass and d.objid = r.oid and d.refclassid = 'pg_class'::regclass and d.refobjid <> s.v
    join pg_class c on c.oid = d.refobjid and c.relkind = 'v'
  )
  select exists (
    select 1 from seen s
    join pg_rewrite r on r.ev_class = s.v
    join pg_depend d on d.classid = 'pg_rewrite'::regclass and d.objid = r.oid and d.refclassid = 'pg_class'::regclass
    join pg_class c on c.oid = d.refobjid
    join pg_attribute a on a.attrelid = c.oid and a.attnum = d.refobjsubid
    where c.relnamespace = 'public'::regnamespace and ((c.relname = 'characters' and a.attname in ('name', 'id')) or (c.relname = 'acts' and a.attname = 'character')
      -- landed (0685) keeps the characters of lines, a veiled caster's `by` among them, and views read it from 0690.
      or (c.relname = 'landed' and a.attname in ('character', 'by'))))
$$;
create function pg_temp.name_like(rel_kind "char", col text, col_type oid, rel oid, att smallint) returns boolean language sql as $$
  select (rel_kind in ('r', 'p') and col_type = 'uuid'::regtype and exists (select 1 from pg_constraint k where k.conrelid = rel and k.contype = 'f' and k.confrelid = 'public.characters'::regclass and att = any (k.conkey)))
      or col ~ 'charact|saved_by|setter|author|by$'
      or (rel_kind = 'v' and col_type in ('text'::regtype, 'uuid'::regtype, 'character varying'::regtype) and pg_temp.reads_character(rel))
$$;
create function pg_temp.unlisted_columns() returns text language sql as $$
  select coalesce(string_agg(x.rel || '.' || x.col, ', ' order by x.rel, x.col), '') from (
    select c.relname::text as rel, a.attname::text as col
    from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
      and has_column_privilege('authenticated', c.oid, a.attnum, 'select')
      and pg_temp.name_like(c.relkind, a.attname::text, a.atttypid, c.oid, a.attnum)
  ) x
  where not exists (select 1 from listed_columns l where l.rel = x.rel and l.col = x.col)
$$;
create function pg_temp.stale_columns() returns text language sql as $$
  select coalesce(string_agg(l.rel || '.' || l.col, ', ' order by l.rel, l.col), '') from listed_columns l
  where not exists (
    select 1 from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relname = l.rel and a.attname = l.col and c.relkind in ('r', 'p', 'v', 'm')
      and has_column_privilege('authenticated', c.oid, a.attnum, 'select')
      and pg_temp.name_like(c.relkind, a.attname::text, a.atttypid, c.oid, a.attnum))
$$;

-- What the catalog holds that a signed-in player may read or run, against what the list holds: names the list lacks, and names it holds that the catalog no longer does.
create function pg_temp.unlisted() returns text language sql as $$
  select coalesce(string_agg(x.kind || ' ' || x.name, ', ' order by x.kind, x.name), '') from (
    select 'relation' as kind, c.relname::text as name
    from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p')
      and (has_table_privilege('authenticated', c.oid, 'select')
           or exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and has_column_privilege('authenticated', c.oid, a.attnum, 'select')))
    union
    select 'function', p.proname::text from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prokind in ('f', 'p') and has_function_privilege('authenticated', p.oid, 'execute')
  ) x
  where not exists (select 1 from listed l where l.kind = x.kind and l.name = x.name)
$$;
create function pg_temp.stale() returns text language sql as $$
  select coalesce(string_agg(l.kind || ' ' || l.name, ', ' order by l.kind, l.name), '') from listed l
  where not exists (
    select 1 from pg_class c where l.kind = 'relation' and c.relnamespace = 'public'::regnamespace and c.relname = l.name and c.relkind in ('r', 'v', 'm', 'p')
      and (has_table_privilege('authenticated', c.oid, 'select')
           or exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and has_column_privilege('authenticated', c.oid, a.attnum, 'select'))))
    and not exists (select 1 from pg_proc p where l.kind = 'function' and p.pronamespace = 'public'::regnamespace and p.proname = l.name and p.prokind in ('f', 'p') and has_function_privilege('authenticated', p.oid, 'execute'))
$$;

-- ---------------------------------------------------------------------------------------------------------------- the migration exists ----
select tests.unbecome();
do $$
begin
  if to_regclass('post_veils') is null then raise exception 'post_veils exists'; end if;
end $$;

-- ---------------------------------------------------------------------------------------------------------------- 3. completeness ----
do $$
declare got text;
begin
  got := pg_temp.unlisted();
  if got <> '' then raise exception 'the sweep''s list lacks what a signed-in player may read or run: %. List each as swept (and probe it below) or as no author with its reason.', got; end if;
  got := pg_temp.stale();
  if got <> '' then raise exception 'the sweep''s list holds what is no longer granted: %', got; end if;
  -- The three helpers that build and run a search's text call stand_in() and shown_author(), which no API role may execute, so a call of theirs by a player could only fail; the two definers that run them own the right
  -- to (0357 revokes it), and the list above holds none of them.
  got := (select string_agg(p.oid::regprocedure::text, ', ' order by p.proname) from pg_proc p
          where p.pronamespace = 'public'::regnamespace and p.proname in ('search_match_conds', 'search_matches_sql', 'search_walk_sql')
            and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute')));
  if got is not null then raise exception 'a search helper is still granted to an API role: %', got; end if;
  -- Its poison: a granted view that carries a post's character, which the check must name.
  create view public.sweep_poison as select id, character from acts;
  grant select on public.sweep_poison to authenticated;
  got := pg_temp.unlisted();
  if got is distinct from 'relation sweep_poison' then raise exception 'the completeness check did not name a granted view of acts.character: %', got; end if;
  drop view public.sweep_poison;
  if pg_temp.unlisted() <> '' then raise exception 'the poison left something behind'; end if;
  -- And one function.
  create function public.sweep_poison_fn() returns uuid language sql security definer as 'select id from acts limit 1';
  grant execute on function public.sweep_poison_fn() to authenticated;
  got := pg_temp.unlisted();
  if got is distinct from 'function sweep_poison_fn' then raise exception 'the completeness check did not name a granted function: %', got; end if;
  drop function public.sweep_poison_fn();
  -- BY COLUMN. Every column of that kind a player may read is listed with its mark, and the list holds none that is gone.
  got := pg_temp.unlisted_columns();
  if got <> '' then raise exception 'the sweep''s list lacks columns a signed-in player may read that can name a character: %. List each as swept (the relation is probed below) or as no author with the reason it is true of, or take the column from the grant.', got; end if;
  got := pg_temp.stale_columns();
  if got <> '' then raise exception 'the sweep''s column list holds what is no longer granted: %', got; end if;
  if exists (select 1 from listed_columns c where c.mark = 'swept' and not exists (select 1 from listed l where l.kind = 'relation' and l.name = c.rel and l.mark = 'swept')) then
    raise exception 'a column marked swept is of a relation the list does not mark swept: %', (select string_agg(c.rel || '.' || c.col, ', ') from listed_columns c where c.mark = 'swept' and not exists (select 1 from listed l where l.kind = 'relation' and l.name = c.rel and l.mark = 'swept'));
  end if;
  if exists (select 1 from listed_columns where length(btrim(why)) < 5) then raise exception 'a listed column has no reason'; end if;
  -- Its poisons. (1) effect_state.saved_by as it was: granted to a player, and the post's author. The check must name it (the column is not granted now, so the grant is made and taken back).
  grant select (saved_by) on effect_state to authenticated;
  got := pg_temp.unlisted_columns();
  revoke select (saved_by) on effect_state from authenticated;
  if got is distinct from 'effect_state.saved_by' then raise exception 'the column check did not name effect_state.saved_by when it was granted: %', got; end if;
  -- (2) A granted table with a uuid column that references characters(id), and a granted view with a column that says it is an author's: each named, then dropped.
  create table public.sweep_poison_t (id uuid primary key default gen_random_uuid(), whose uuid references characters (id));
  grant select on public.sweep_poison_t to authenticated;
  got := pg_temp.unlisted_columns();
  if got is distinct from 'sweep_poison_t.whose' then raise exception 'the column check did not name a granted uuid column that references characters: %', got; end if;
  drop table public.sweep_poison_t;
  create view public.sweep_poison_v as select id, kind as posted_by from acts;
  grant select on public.sweep_poison_v to authenticated;
  got := pg_temp.unlisted_columns();
  if got is distinct from 'sweep_poison_v.posted_by' then raise exception 'the column check did not name a granted view column that says it is an author: %', got; end if;
  drop view public.sweep_poison_v;
  -- (3) A granted view whose columns carry a character by what they read and not by what they are called (my_cards_ended.caster_name was `(select cp.name from characters_public ...)` and passed for want of a name that says it): the
  -- column that is read from characters.name and its id are named, so is one that reads them through another view, and a view that reads neither acts.character nor characters is left alone.
  create view public.sweep_poison_w as select a.id, (select c.name from characters c where c.id = a.character) as shown from acts a;
  create view public.sweep_poison_x as select shown as again from sweep_poison_w;
  create view public.sweep_poison_y as select id, kind as what from acts;
  grant select on public.sweep_poison_w, public.sweep_poison_x, public.sweep_poison_y to authenticated;
  got := pg_temp.unlisted_columns();
  drop view public.sweep_poison_x; drop view public.sweep_poison_y; drop view public.sweep_poison_w;
  if got is distinct from 'sweep_poison_w.id, sweep_poison_w.shown, sweep_poison_x.again' then raise exception 'the column check did not name the columns a view reads from characters.name, characters.id or acts.character: %', got; end if;
  if pg_temp.unlisted_columns() <> '' then raise exception 'the column poison left something behind'; end if;
  -- The marks mean what they say: every swept name has a probe below (checked at the end of the sweep), and nothing is marked `no author` with an empty reason.
  if exists (select 1 from listed where length(btrim(why)) < 5) then raise exception 'a listed name has no reason'; end if;
end $$;

-- ---------------------------------------------------------------------------------------------------------------- the sweep ----
select tests.unbecome();
do $$
declare
  ann uuid := tests.account('sw-ann'); bob uuid := tests.account('sw-bob'); ray uuid := tests.account('sw-ray'); adm uuid := tests.account('sw-admin');
  a uuid := tests.character(ann, 'Sw Ann'); b uuid := tests.character(bob, 'Sw Bob'); r uuid := tests.character(ray, 'Sw Ray');
  general uuid := (select id from boards where slug = 'general');
  t uuid := tests.thread('Sw sweep thread'); t3 uuid := tests.thread('Sw elsewhere');
  stand uuid;
  p uuid; p2 uuid; p4 uuid; p5 uuid; back uuid; back5 uuid; q5 uuid; q6 uuid; spring6 uuid; laid5 uuid; laid6 uuid; linked boolean; qa uuid; wall uuid; wash uuid; edit uuid; used uuid; quoted uuid; ray_card uuid; vplay uuid; spun jsonb; on_a uuid; on_p4 uuid; counts0 jsonb;
  veiled uuid[]; rwd uuid; box1 uuid; box2 uuid; open1 uuid; open2 uuid;
  probe record; res text; leaks boolean; found text[] := '{}'; missed text[] := '{}'; phase text;
begin
  perform pg_temp.cards();
  insert into admins (account) values (adm);
  insert into characters (name, staff, staff_kind, debuted_at) values ('Anonymous', 'anonymous', 'anonymous', now()) returning characters.id into stand;
  insert into character_profiles (character, title, signature) values (stand, 'Could be anyone.', '');
  -- A's picture: its key names A as surely as A's name does, so an answer that shows the stand-in's name beside A's face shows A.
  insert into character_profiles (character, avatar_square, square_frame) values (a, 'sq-sw-ann.webp', '{"x": 0, "y": 0, "w": 1, "h": 1}');
  insert into settings (key, value) values ('systemEnabled', 'true') on conflict (key) do update set value = 'true';
  perform pg_temp.hand(ann, 'swuse', 'swplain', 'swplain');
  perform pg_temp.hand(bob, 'swauthor', 'swauthor');
  perform pg_temp.hand(ray, 'swplain', 'swchar');

  -- The fixture: A's post opens the thread, with an edit, a use card of A's, B's quote of it, a spin from it, a follower and an alert; A has another post elsewhere.
  perform tests.post(r, t3, 'Ray opens the other thread.');
  p := tests.post(a, t, 'Sweep words about pie.');
  edit := tests.act(a, 'edit', t, jsonb_build_object('body', 'Sweep words about pie, reworded.'), p);
  quoted := tests.act(b, 'post', t, jsonb_build_object('body', 'Quoting the sweep.'), p);
  p2 := tests.post(a, t3, 'A post of A''s elsewhere.');
  p2 := tests.post(a, t3, 'A post of A''s elsewhere.');
  p4 := tests.post(a, t3, 'A post a card is played from.');
  -- A's own quote of P, in the other thread: a post of its own, so a veil on P does not take it (who quoted what is the game's clue, and anyone may quote P); it is A's in every read, and counted as A's.
  qa := tests.act(a, 'post', t3, jsonb_build_object('body', 'A quote of her own post.'), p);
  perform tests.post(r, t3, 'Ray has the last word there.');
  perform tests.post(r, t, 'Ray replies in the thread.');
  perform tests.become_service();
  used := (play_card(ann, 'swuse', a, p, '{}', 0, '') ->> 'id')::uuid;
  ray_card := (play_card(ray, 'swplain', r, p, '{}', 0, '') ->> 'id')::uuid;
  perform tests.unbecome();
  -- A card of R's on A's character, played from A's post elsewhere an hour before (written as play_card writes it, so it is older than the cards below: a play's moment reads the plays above that were up before it).
  on_a := tests.act(r, 'card', t3, jsonb_build_object('card', 'swchar', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', a, 'ends', now() + interval '1 day', 'targetName', 'Sw Ann'), p2, now() - interval '1 hour');
  insert into play_reach (play, reach, character, ends_at) values (on_a, 'character', a, now() + interval '1 day');
  -- Another, played from P4: the Act points at P4 and names A in its payload and in its play_reach row, all public, so no veil lands on P4.
  on_p4 := tests.act(r, 'card', t3, jsonb_build_object('card', 'swchar', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', a, 'ends', now() + interval '1 day', 'targetName', 'Sw Ann'), p4, now() - interval '1 hour');
  insert into play_reach (play, reach, character, ends_at) values (on_p4, 'character', a, now() + interval '1 day');
  perform tests.become(adm); perform reverse_card(ray_card); perform tests.unbecome();
  perform tests.become(bob); spun := spin(p, b, 'Sw spun thread', 'A spin from the sweep post.'); perform tests.unbecome();
  insert into thread_follows (account, thread, follow) values (ray, t, true);
  perform write_alert(r, 'quote', null, p, null);
  -- A wall on P: R's card, R's drawing on it, and the author's own wash of it (only the post's own character may wash, so a wash names the post's author wherever it is read).
  insert into acts (character, kind, thread, target_act_id, payload) values (r, 'card', t, p, '{"card": "swwall", "message": "", "config": {}, "layer": 1}') returning id into wall;
  perform open_surface(wall);
  -- A rewind on P, written as place_cast writes one (0413): the point it names is now, so the view shows P as it stands. Its time is already up, so its freeze does not turn away the plays on P below; rewind_view
  -- answers for a rewind whether or not it is still up, so the probe reads it all the same.
  insert into acts (character, kind, thread, target_act_id, payload) values (r, 'card', t, p, jsonb_build_object('card', 'swrewind', 'message', '', 'config', '{}'::jsonb, 'reach', 'post', 'ends', now() - interval '1 second', 'rewind_at', now())) returning id into rwd;
  perform tests.become_service();
  perform draw_on_surface(ray, r, wall, '{"groups": []}', repeat('k', 300) || repeat('0', 9700), '[]', 4000);
  wash := (wash_surface(ann, a, wall, '{"cuts": []}', (select jsonb_agg(jsonb_build_object('draw', c.draw, 'takes', repeat('E', 100) || repeat('0', 9900))) from surface_coats c where c.play = wall)) ->> 'id')::uuid;
  perform tests.unbecome();

  -- A's own backs (a card set face down, which only the post's own author may do): one on P, still face down at the cast, and one on a second post (P5) that springs now, on Bob's quote, before any cast: its card is A's
  -- on Bob's quote, naming the spring that targets P5, a public Act that ties A to P5 (so a veil on P5 is refused below, and that card is the detector's poison for the link probe).
  p5 := tests.post(a, t3, 'A post whose back sprang before any veil.');
  perform tests.become_service();
  back := (set_card(ann, 'swplain', a, p, '{}', 0) ->> 'id')::uuid;
  back5 := (set_card(ann, 'swplain', a, p5, '{}', 0) ->> 'id')::uuid;
  perform tests.unbecome();
  perform tests.become(bob); q5 := (post(t3, b, 'Bob quotes the post that holds a back.', p5) ->> 'id')::uuid; perform tests.unbecome();
  select k.id into laid5 from acts k where k.kind = 'card' and k.target_act_id = q5 and k.character = a;
  if laid5 is null then raise exception 'the back on the second post did not spring'; end if;

  -- A report on P by R (real moderation: the filer's account and the version, never a character): an admin reads it with the author's account, and no probe below may find the character in it.
  perform tests.become(ray); perform report_post(p, 'mask', 'Whose words are these?'); perform tests.unbecome();

  -- A play of A's on P that is over (0410): kind_plays pages the over plays of a kind, so with one the probe of kind_plays has the author to find before the cast and to miss after it.
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
  select a, 'card', t, p, jsonb_build_object('card', u.payload ->> 'card', 'ends', now() - interval '1 day'), now() - interval '2 days' from acts u where u.id = used;

  -- Two presents R left on P (0457), face up, the gift a card of R's: A opens the first now, before any veil, and the second after the cast, while it is live. An open is A's Act on the box (whose character is R's), so a veil
  -- that covers A's Acts by the character of the post they target alone would leave both showing A.
  perform pg_temp.hand(ray, 'swbox', 'swbox2', 'swplain', 'swplain');
  insert into wallets (account, balance) values (ray, 600) on conflict (account) do update set balance = 600;
  perform tests.become_service();
  box1 := (play_card(ray, 'swbox', r, p, '{}', 150, '', 'post', null, null, null, null, '{}', null, 'swplain', '{}', 0) ->> 'id')::uuid;
  box2 := (play_card(ray, 'swbox2', r, p, '{}', 150, '', 'post', null, null, null, null, '{}', null, 'swplain', '{}', 0) ->> 'id')::uuid;
  open1 := (open_gift(ann, box1) -> 'open' ->> 'id')::uuid;
  perform tests.unbecome();
  perform set_config('sweep.box2', box2::text, true);

  perform set_config('sweep.wall', wall::text, true); perform set_config('sweep.rewind', rwd::text, true);
  perform set_config('sweep.a', a::text, true); perform set_config('sweep.stand', stand::text, true); perform set_config('sweep.t', t::text, true);
  perform set_config('sweep.p', p::text, true); perform set_config('sweep.used', used::text, true); perform set_config('sweep.general', general::text, true);

  -- THE LINK PROBE. Whether any Act shown under A, as R reads them, carries in its payload (any string at any depth: `spring`, `set`, `by`, an id key) the id of an Act that targets the given post. A card A laid from a back
  -- names the spring, which targets the post the back was set on: so the card under A says A is that post's author. Its poison is the card above (laid5 on P5, which no veil covers): it must find the link there.
  create function pg_temp.link_leaks(on_post uuid) returns boolean language sql as $f$
    select exists (
      select 1 from acts_public x, jsonb_path_query(x.payload, 'strict $.**') v
      where x.character = current_setting('sweep.a')::uuid and jsonb_typeof(v) = 'string'
        and (v #>> '{}') in (select y.id::text from acts y where y.target_act_id = on_post))
  $f$;

  -- The probes, as R reads them. kind: `id` leaks if A's id, name or avatar key is in the answer; `absent` if any veiled Act's id is; `absent_row` if one is a row of the answer (an object with that id); `present` if the stand-in's answer lacks P; `standname` if the stand-in is named.
  -- fires: whether the detector can go red on the unveiled fixture. pending: still leaks after the cast, and is another task's to close.
  create temp table probes (name text primary key, kind text not null, stmt text not null, fires boolean not null default true, pending boolean not null default false, as_admin boolean not null default false);
  insert into probes (name, kind, stmt, fires, pending) values
    ('thread_page', 'id', 'select thread_page(current_setting(''sweep.t'')::uuid, 1, null, null, null)::text', true, false),
    ('post_plays', 'id', 'select post_plays(array[current_setting(''sweep.p'')::uuid])::text', true, false),
    ('kind_plays', 'id', 'select kind_plays(current_setting(''sweep.p'')::uuid, (select u.payload ->> ''card'' from acts_public u where u.id = current_setting(''sweep.used'')::uuid), null, null, 50)::text', true, false),
    ('acts_public by id', 'id', 'select coalesce(jsonb_agg(to_jsonb(x)), ''[]'')::text from acts_public x where x.id = current_setting(''sweep.p'')::uuid', true, false),
    ('acts_public by thread', 'id', 'select coalesce(jsonb_agg(to_jsonb(x)), ''[]'')::text from acts_public x where x.thread = current_setting(''sweep.t'')::uuid', true, false),
    ('acts_public by character A', 'absent', 'select coalesce(jsonb_agg(x.id), ''[]'')::text from acts_public x where x.character = current_setting(''sweep.a'')::uuid and x.thread = current_setting(''sweep.t'')::uuid', true, false),
    ('acts_public by the stand-in', 'present', 'select coalesce(jsonb_agg(x.id), ''[]'')::text from acts_public x where x.character = current_setting(''sweep.stand'')::uuid', true, false),
    ('thread_open', 'id', 'select coalesce(jsonb_agg(to_jsonb(o)), ''[]'')::text from thread_open o where o.id = current_setting(''sweep.t'')::uuid', true, false),
    ('thread_list', 'id', 'select coalesce(jsonb_agg(to_jsonb(l)), ''[]'')::text from thread_list l where l.board = current_setting(''sweep.general'')::uuid', true, false),
    ('thread_last', 'id', 'select coalesce(jsonb_agg(to_jsonb(l)), ''[]'')::text from thread_last l where l.board = current_setting(''sweep.general'')::uuid', false, false),
    ('board_page', 'id', 'select board_page(''general'', 1, null)::text', true, false),
    ('index_page', 'id', 'select index_page()::text', false, false),
    ('profile_page(A)', 'absent_row', 'select profile_page(current_setting(''sweep.a'')::uuid)::text', true, false),
    ('profile_page(stand-in)', 'present', 'select profile_page(current_setting(''sweep.stand'')::uuid)::text', true, false),
    ('record_page(A)', 'absent_row', 'select record_page(current_setting(''sweep.a'')::uuid, ''all'', 1)::text', true, false),
    ('record_page(stand-in)', 'present', 'select record_page(current_setting(''sweep.stand'')::uuid, ''all'', 1)::text', true, false),
    ('alerts_page', 'rows', 'select alerts_page(null)::text', true, false),
    ('log_page', 'rows', 'select log_page(null)::text', true, false),
    ('my_followed_threads', 'id', 'select coalesce(jsonb_agg(to_jsonb(f)), ''[]'')::text from my_followed_threads f', false, false),
    ('my_cards_ended', 'id', 'select coalesce(jsonb_agg(to_jsonb(e)), ''[]'')::text from my_cards_ended e', true, false),
    ('play_moment', 'id', 'select play_moment(current_setting(''sweep.used'')::uuid)::text', true, false),
    ('play_moment of a box', 'id', 'select play_moment(current_setting(''sweep.box2'')::uuid)::text', true, false),
    ('rewind_view', 'id', 'select rewind_view(current_setting(''sweep.rewind'')::uuid)::text', true, false),
    ('rewind_view_of', 'id', 'select rewind_view_of(current_setting(''sweep.rewind'')::uuid, false)::text', true, false),
    ('effects_above', 'id', 'select coalesce(jsonb_agg(to_jsonb(e)), ''[]'')::text from effects_above(array(select distinct x.character from acts_public x where x.thread = current_setting(''sweep.t'')::uuid and x.character is not null), current_setting(''sweep.t'')::uuid, current_setting(''sweep.general'')::uuid) e', true, false),
    ('card_target_reach', 'nonempty', 'select coalesce(card_target_reach(''post'', current_setting(''sweep.p'')::uuid) -> ''above'' -> ''character'', ''[]'')::text', true, false),
    ('post_tails', 'id', 'select coalesce(jsonb_agg(to_jsonb(x)), ''[]'')::text from post_tails(array[current_setting(''sweep.p'')::uuid]) x', false, false),
    ('character_entrances(A)', 'absent', 'select coalesce(jsonb_agg(to_jsonb(e)), ''[]'')::text from character_entrances(array[current_setting(''sweep.a'')::uuid]) e', false, false),
    ('character_returns(A)', 'absent', 'select coalesce(jsonb_agg(to_jsonb(e)), ''[]'')::text from character_returns(current_setting(''sweep.a'')::uuid, null) e', false, false),
    ('boot', 'id', 'select boot()::text', false, false),
    ('presence_box', 'standname', 'select presence_box(''thread'', current_setting(''sweep.t'')::uuid)::text', false, false),
    ('character_post_counts', 'counts', 'select jsonb_build_object(''counts'', (select n.posts from character_post_counts n where n.character = current_setting(''sweep.a'')::uuid), ''listed'', (select count(*) from acts_public x where x.character = current_setting(''sweep.a'')::uuid and x.kind = ''post''), ''profile'', profile_page(current_setting(''sweep.a'')::uuid) -> ''counts'' -> ''posts'', ''stand'', coalesce((select n.posts from character_post_counts n where n.character = current_setting(''sweep.stand'')::uuid), 0), ''stand_listed'', (select count(*) from acts_public x where x.character = current_setting(''sweep.stand'')::uuid and x.kind = ''post''))::text', false, false),
    ('surface_acts', 'id', 'select surface_acts(current_setting(''sweep.wall'')::uuid)::text', true, false),
    ('my_draws', 'id', 'select coalesce(jsonb_agg(to_jsonb(d)), ''[]'')::text from my_draws d', true, false),
    ('log_page draws', 'id', 'select (log_page(null) -> ''sources'' -> ''draws'')::text || (log_page(null) -> ''people'')::text', true, false),
    ('search_posts', 'id', 'select search_posts(''pie'', null, null, null, null, false, ''newest'', null, 20)::text', true, false),
    ('search_threads', 'id', 'select search_threads(''pie'', null, null, null, null, false, ''newest'', null, 20)::text', true, false),
    ('search_matches', 'id', 'select coalesce(jsonb_agg(to_jsonb(m)), ''[]'')::text from search_matches(''pie'', null, null, null, null, false, true, null, null, 20) m', true, false),
    ('search_walk', 'id', 'select coalesce(jsonb_agg(to_jsonb(w)), ''[]'')::text from search_walk(''pie'', null, null, null, null, false, true, null, null, 20, 100) w', true, false),
    ('search_thread_matches', 'id', 'select search_thread_matches(current_setting(''sweep.t'')::uuid, websearch_to_tsquery(''english'', ''pie''), current_setting(''sweep.a'')::uuid, null, null, false)::text', false, false),
    ('post_search', 'id', 'select coalesce(jsonb_agg(to_jsonb(x)), ''[]'')::text from (select act, thread, board, first, created_at, words from post_search) x', false, false),
    ('search_suggest', 'id', 'select search_suggest(''Sw sweep'', array[''threads''], null, true, 10)::text', false, false),
    ('my_hidden_version', 'id', 'select my_hidden_version(current_setting(''sweep.p'')::uuid)::text', false, false);
  insert into probes (name, kind, stmt, fires) values
    ('members_page', 'counts', 'select jsonb_build_object(''counts'', r -> ''posts'', ''listed'', (select count(*) from acts_public x where x.character = current_setting(''sweep.a'')::uuid and x.kind = ''post''), ''profile'', r -> ''posts'', ''stand'', 0, ''stand_listed'', 0)::text from jsonb_array_elements(members_page(''name'', 1) -> ''rows'') r where r ->> ''id'' = current_setting(''sweep.a'')', false);
  -- thread_last carries a last poster alone, and A is last in no thread here, so its probe can only show absence; 0770-first-arrival-reads.sql holds its stand-in, with a poison.
  -- The conduct work's admin read, as an admin (a player is refused it, below): the open report on P names the author's account and the words, and no character.
  insert into probes (name, kind, stmt, fires, pending, as_admin) values
    ('admin_reports', 'id', 'select admin_reports()::text', false, false, true);

  -- Whether a probe's answer holds what it looks for.
  create function pg_temp.leaks(kind text, res text) returns boolean language plpgsql as $f$
  declare vs uuid[] := string_to_array(current_setting('sweep.veiled', true), ',')::uuid[]; v uuid;
  begin
    if res like 'refused %' then raise exception 'a probe was refused: %', res; end if;
    if kind = 'id' then return res like '%' || current_setting('sweep.a') || '%' or res like '%Sw Ann%' or res like '%sq-sw-ann.webp%'; end if;
    if kind = 'absent' then
      foreach v in array vs loop if res like '%' || v::text || '%' then return true; end if; end loop;
      return false;
    end if;
    -- A veiled Act as a row of the answer (an object with its id), though not an Act that merely points at it: the author's own quote of P is the author's, and its `target_act_id` is P's.
    if kind = 'absent_row' then
      return exists (select 1 from jsonb_path_query(res::jsonb, 'strict $.**') o where jsonb_typeof(o) = 'object' and o ->> 'id' = any (select unnest(vs)::text));
    end if;
    if kind = 'present' then return res not like '%' || current_setting('sweep.p') || '%'; end if;
    if kind = 'standname' then return res like '%Anonymous%'; end if;
    -- A count that is not the number of posts the page can list proves a hidden post: the author's, as read, and as their profile returns it; and the stand-in's, which holds the veiled post.
    if kind = 'counts' then
      return (res::jsonb ->> 'counts')::integer is distinct from (res::jsonb ->> 'listed')::integer or (res::jsonb ->> 'profile')::integer is distinct from (res::jsonb ->> 'listed')::integer
          or (res::jsonb ->> 'stand')::integer is distinct from (res::jsonb ->> 'stand_listed')::integer;
    end if;
    if kind = 'nonempty' then return res not in ('[]', 'null'); end if;
    -- A veiled Act anywhere in the answer, as an object, with its true character.
    if kind = 'rows' then
      return exists (select 1 from jsonb_path_query(res::jsonb, 'strict $.**') o
                     where jsonb_typeof(o) = 'object' and o ->> 'id' = any (select unnest(vs)::text) and o ->> 'character' = current_setting('sweep.a'));
    end if;
    raise exception 'a probe of kind %', kind;
  end $f$;

  -- The Acts that are veiled once the cast has landed: P, its edit, A's use card on it (its character is A's, its target is P). Set before the cast too, so the `absent` probes look for the same ids in both phases.
  veiled := array[p, edit, used, wash, open1];
  perform set_config('sweep.veiled', array_to_string(veiled, ','), true);

  -- ---- 1. The detector's poison: before the cast, every probe that can fire does, as R ----
  for probe in select * from probes order by name loop
    res := pg_temp.read_as(case when probe.as_admin then adm else ray end, probe.stmt);
    if res like 'refused %' then raise exception 'probe % was refused: %', probe.name, res; end if;
    leaks := pg_temp.leaks(probe.kind, res);
    if probe.fires and not leaks then missed := missed || (probe.name || ' answered ' || left(res, 160)); end if;
  end loop;
  if cardinality(missed) > 0 then
    raise exception 'the sweep''s detector found nothing before the cast in: %. A probe that cannot go red on the unveiled fixture proves nothing: fix the fixture or the probe, or mark it as one that carries no character (fires false).', missed;
  end if;

  -- The avatar key's own detector: the name alone reddens the probes above, so each search that carries a face must show A's key here, or its absence after the cast would prove nothing.
  for probe in select * from probes where name in ('search_posts', 'search_threads') loop
    if pg_temp.read_as(ray, probe.stmt) not like '%sq-sw-ann.webp%' then raise exception '% does not show the author''s face before the cast, so the sweep cannot see one that leaks', probe.name; end if;
  end loop;

  -- ---- The cast ----
  perform tests.become_service();
  vplay := (play_card(bob, 'swauthor', b, p, '{}', 0, '') ->> 'id')::uuid;
  perform tests.unbecome();
  if not exists (select 1 from post_veils v where v.play = vplay and v.post = p) then raise exception 'the veil did not land'; end if;

  -- The link probe's detector first: before the veil took effect on anything A made, the card on P5's quote names P5's spring under A, as read by R (the probe goes red on a real link).
  perform tests.become(ray);
  linked := pg_temp.link_leaks(p5);
  perform tests.unbecome();
  if not linked then raise exception 'the link probe cannot find a card of A''s that names the spring on P5, so it proves nothing'; end if;
  -- R quotes the veiled P: A's back on it springs, and lays a card of A's on R's quote, naming the spring that targets P. It is shown under the stand-in, and (with the spring and the set) is among the Acts that are veiled.
  perform tests.become(ray); q6 := (post(t, r, 'Ray quotes the veiled post.', p) ->> 'id')::uuid; perform tests.unbecome();
  select s.id into spring6 from acts s where s.kind = 'spring' and (s.payload ->> 'set') = back::text;
  select k.id into laid6 from acts k where k.kind = 'card' and k.target_act_id = q6 and k.character = a;
  if spring6 is null or laid6 is null then raise exception 'the back on the veiled post did not spring a card of A''s'; end if;
  veiled := veiled || array[back, spring6, laid6];
  -- A opens the second present while the veil is live: the open is A's Act on R's box, and shown under the stand-in like A's other Acts on P.
  perform tests.become_service();
  open2 := (open_gift(ann, box2) -> 'open' ->> 'id')::uuid;
  perform tests.unbecome();
  veiled := veiled || array[open2];
  -- An admin ends that card while the veil is up: R, whose quote it lies on, is told by my_cards_ended and the log who laid it, which must be the stand-in as the card is shown (the `my_cards_ended` probe reads it as R).
  perform set_config('kayfabb.card_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload) values (null, 'card_end', t, laid6, '{"why": "reversed", "by": "admin"}');
  perform set_config('kayfabb.card_end_writer', '', true);
  perform set_config('sweep.veiled', array_to_string(veiled, ','), true);

  -- ---- 2. After the cast, as R, no probe leaks (the pending ones still do, until Task 3) ----
  found := '{}';
  for probe in select * from probes order by name loop
    res := pg_temp.read_as(case when probe.as_admin then adm else ray end, probe.stmt);
    if res like 'refused %' then raise exception 'probe % was refused: %', probe.name, res; end if;
    leaks := pg_temp.leaks(probe.kind, res);
    if leaks and not probe.pending then found := found || (probe.name || ' => ' || left(res, 300)); end if;
    if probe.pending and not leaks then
      raise exception '% no longer finds the author: Task 3 has closed it. Move it from `pending` to `swept` in the list and in the probes, and delete this check''s pending marks.', probe.name;
    end if;
  end loop;
  if cardinality(found) > 0 then raise exception 'after the cast a third player still reads the author in: %', found; end if;

  -- The reviewer's link probe: after the cast, as R, no Act shown under A names an Act that targets the veiled post (the card on R's quote is the stand-in's, with the spring and the set), while the same probe still finds
  -- the link on P5, which no veil covers (its card is A's, as it was).
  perform tests.become(ray);
  linked := pg_temp.link_leaks(p);
  perform tests.unbecome();
  if linked then raise exception 'after the cast an Act shown under A names an Act that targets the veiled post'; end if;
  if (select x.character from acts_public x where x.id = laid6) is distinct from stand or (select x.character from acts_public x where x.id = spring6) is distinct from stand then raise exception 'the card A''s back laid on the veiled post is not the stand-in''s'; end if;
  if (select n.cards from character_post_counts n where n.character = a) is distinct from (select count(*) from acts_public x where x.character = a and x.kind = 'card') then raise exception 'A''s card count is not the cards shown under A'; end if;
  -- And a veil on P5, whose back sprang before any cast, is refused in the record's words, for any caster.
  perform tests.become_service();
  res := pg_temp.coded(format('select play_card(%L, %L, %L, %L, %L, 0, %L)', bob, 'swauthor', b, p5, '{}', ''));
  perform tests.unbecome();
  if res is distinct from '42501 a card set on this post has sprung, so its author is on the record' then raise exception 'a veil on a post whose back sprang: %', res; end if;

  -- The counts probe's own poison: the stored count the view is made from still counts the veiled post, so a read of it that skipped the view would be caught by the same comparison.
  select jsonb_build_object('counts', (select n.posts from character_post_counts_base n where n.character = a), 'listed', (select count(*) from acts_public x where x.character = a and x.kind = 'post'),
                            'profile', (select n.posts from character_post_counts_base n where n.character = a), 'stand', 0, 'stand_listed', 0)
    into counts0;
  if not pg_temp.leaks('counts', counts0::text) then raise exception 'the counts probe cannot tell the stored count from what the page lists: %', counts0; end if;

  -- A post a card was played from names its author through that card's Act, so no veil lands on it, whoever casts: the refusal is the visit's manner, and nothing is written. P, which no card was played from, took the veil above.
  perform tests.become_service();
  res := pg_temp.coded(format('select play_card(%L, %L, %L, %L, %L, 0, %L)', bob, 'swauthor', b, p4, '{}', ''));
  perform tests.unbecome();
  if res is distinct from '42501 a card played from this post names its author, so the author is on the record' then raise exception 'a veil on a post a card was played from: %', res; end if;
  if exists (select 1 from post_veils v where v.post = p4) or exists (select 1 from acts_public x where x.id = p4 and x.character = stand) then raise exception 'a refused veil on the post a card was played from wrote something or hid its author'; end if;
  if res is null or (select count(*) from acts_public x where x.target_act_id = p4 and x.kind = 'card' and (x.payload ->> 'character')::uuid = a) is distinct from 1 then
    raise exception 'the card played from the post is not there to name its author';
  end if;

  -- The author's own quote of P is no content the derived veil covers: it stays A's in the projection and in the counts, which the counts probe above holds against the list of A's posts (a quote hidden by one read and
  -- counted by another would make them differ).
  if (select x.character from acts_public x where x.id = qa) is distinct from a or qa = any (veiled) then raise exception 'the author''s own quote of the veiled post is veiled with it'; end if;

  -- The author's own player reads the same: the projection is one for everybody (their own fact comes from my_veiled_posts alone).
  for probe in select * from probes where not pending and not as_admin and kind in ('id', 'present') and name not in ('profile_page(stand-in)', 'record_page(stand-in)', 'alerts_page', 'log_page', 'my_followed_threads', 'my_cards_ended') order by name loop
    res := pg_temp.read_as(ann, probe.stmt);
    -- The author's name may appear only where the page lists the caller's own masks: boot's `characters` and `faces` (every character the account owns, veiled post or not). Nowhere else, thread_page included: its `veiled`
    -- rows carry the author's own character by id, from my_veiled_posts, and no name.
    if probe.kind = 'id' and (case when probe.name = 'boot' then (res::jsonb - 'characters' - 'faces')::text else res end) like '%Sw Ann%' then raise exception 'the author reads their own name in % after the cast: %', probe.name, left(res, 300); end if;
    if probe.kind = 'present' and pg_temp.leaks('present', res) then raise exception 'the author does not read the stand-in''s answer in %', probe.name; end if;
  end loop;

  -- An admin's read is refused to a player, whoever they are.
  res := pg_temp.read_as(ray, 'select admin_reports()::text');
  if res not like 'refused %' then raise exception 'a player read the admin''s reports: %', left(res, 200); end if;
  if pg_temp.read_as(adm, 'select admin_reports()::text') not like '%Whose words are these?%' then raise exception 'the admin''s reports do not hold the report on the veiled post, so its probe proves nothing'; end if;

  -- Every name the list marks `swept` has a probe, by the name its probe carries (a function by its name, a read of a thread or a page by the read).
  if exists (select 1 from listed l where l.mark = 'swept' and l.name not in ('acts_public', 'thread_open', 'thread_list', 'my_cards_ended', 'my_followed_threads')
               and not exists (select 1 from probes p where p.name = l.name or p.name like l.name || '(%' or p.name like l.name || ' %')) then
    raise exception 'a name the list marks swept has no probe: %', (select string_agg(l.name, ', ') from listed l where l.mark = 'swept' and l.name not in ('acts_public', 'thread_open', 'thread_list', 'my_cards_ended', 'my_followed_threads')
      and not exists (select 1 from probes p where p.name = l.name or p.name like l.name || '(%' or p.name like l.name || ' %'));
  end if;

  -- ---- The end: an admin's end of the veil gives the author's count back by itself, and the stand-in's goes, as every other read shows the author again ----
  perform tests.become(adm); perform reverse_card(vplay); perform tests.unbecome();
  res := pg_temp.read_as(ray, (select stmt from probes where name = 'character_post_counts'));
  if pg_temp.leaks('counts', res) or (res::jsonb ->> 'stand')::integer is distinct from 0 or (res::jsonb ->> 'counts')::integer is distinct from (select n.posts from character_post_counts_base n where n.character = a) then
    raise exception 'after the veil was ended the counts are not whole again: %', res;
  end if;
end $$;
