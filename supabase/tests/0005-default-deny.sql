-- What the API roles can reach, read from the catalog so every later migration is held to it:
-- no sequence (a counter is a clock: the class_history id moving says when a character's class
-- was set), no table or view they were not granted on purpose, and no function they can execute
-- unless it is one of the actions. And the append-only triggers fire always, so not even a
-- session in replica mode, as a restore runs, can change an Act.
do $$
declare
  bad text := '';
  r record;
  -- What the API roles are granted, on purpose; a new grant joins this list with its migration.
  readable text[] := array['class_kinds', 'reaction_kinds', 'post_reaction_kinds', 'card_kinds', 'boards', 'threads', 'acts',
                           'characters_public', 'acts_public', 'accounts', 'characters', 'class_history', 'reaction_tallies',
                           'seasons', 'season_results', 'seasons_finished', 'settlements', 'standings', 'ledger', 'wallets', 'wallet_events',
                           'card_ledger', 'my_cards', 'effect_state',
                           -- A surface's derived row (0317): the covered cells, the owners and the live list, all of them public facts of public Acts.
                           'surfaces',
                           -- Where each group of a draw is attached, for each version of the post (0456): public facts of public Acts, written by the draw and the edit alone.
                           'surface_places',
                           -- Gear (0205): the kinds and what each mask wears are public, the ledger is cut to the caller's own rows by its policy, and the wardrobe and an admin's grant check the caller inside.
                           'gear_kinds', 'gear_ledger', 'gear_worn',
                           -- Random Events (0207): a player reads their own account's events by policy; the roll clock and the lines are no one's to read.
                           'random_events',
                           -- The machine (0139): its slots as players see them, a pack's pulls, and a buyer's own packs (through my_packs alone since 0377: the packs table is no API role's, so a sealed pack's cards are not). The slots table itself is nobody's to read.
                           'machine_now', 'pack_kinds', 'my_packs', 'my_invites', 'pending_turns', 'effect_releases',
                           'reading', 'my_reactions', 'thread_view_counts',
                           'pip_styles', 'account_preferences', 'character_profiles',
                           'class_reveals', 'turns_announced',
                           'my_characters', 'my_wallet', 'my_ledger', 'my_ledger_shares', 'my_crowd_paid', 'my_scored_as', 'my_wallet_events', 'my_card_ledger', 'my_posts_played_on', 'my_effects_saved', 'my_posts_written_on', 'my_draws', 'my_walls_drawn_on', 'screen_settings', 'thread_list',
                           -- A board's threads with their newest Act's place (0770): the columns of thread_list that boot and index_page read, with its stand-in and its threads left out.
                           'thread_last', 'character_post_counts', 'season_size', 'board_counts', 'current_standings', 'current_season',
                           'staff_now', 'staff_office_now', 'staff_profile_now', 'boards_now', 'moves_log', 'bars_now', 'face_down', 'gift_box', 'my_face_down', 'my_caught', 'my_cards_ended', 'my_veiled_posts', 'play_reach', 'play_moments', 'play_moment_layers', 'spin_moments', 'spin_moment_layers',
                           -- A rewind's picture and the states copied at edits (0510): ids, saved states and times a signed-in player already reads, written by triggers alone.
                           'edit_states', 'rewind_pictures', 'rewind_layers',
                           -- The replies a play in force draws under their parents (0348): every column is a public fact of public Acts, written by play_card alone.
                           'post_under',
                           'alerts', 'thread_follows', 'my_followed_threads', 'thread_open',
                           -- The log's lines for the Mod Bots (0111): each the caller's own characters' rows.
                           'my_infractions', 'my_bans', 'my_duels', 'my_falls_taken', 'my_reports', 'my_appeals', 'my_reports_left', 'my_group_moves',
                           -- The search index (0117): one row per post or spin, readable as the Acts are; the table is no client's to write.
                           'post_search',
                           -- The admins' re-review list (0340): the versions brought back by an author's edit, read by admins alone (the view is empty for anyone else).
                           'reviews_due',
                           -- Polls (0395): every poll's counts, the same for every caller (characters counted, no owner read), and the caller's own ballots, a secret one's character and picks included.
                           'poll_counts', 'my_ballots', 'my_latest_ballots',
                           -- The poll reads (0396): the caller's own ballots' sibling, an admin's closes of the caller's own polls, read by the log alone.
                           'my_poll_closes',
                           -- My log's moved threads (0423): the moves of threads the caller's own characters started, read by the log alone.
                           'my_threads_moved',
                           -- The Pound (0575): the adoptions, a character and a time, both public on the Act; and the caller's own letters and give-ups (auth.uid()).
                           'placements_public', 'my_letters', 'my_pound',
                           -- A persona's `seen` on a post of the caller's own characters (0840), read by the log alone.
                           'my_seen'];
  callable text[] := array['react(uuid,uuid,text)', 'start_thread(text,uuid,text,text,uuid[],jsonb)', 'post(uuid,uuid,text,uuid,uuid[],jsonb)',
                           -- A press run once (0570): run as the player, run_call reaches only what the caller may call already; the answers are the caller's own account's; request_keep_mine writes nothing outside act_once.
                           'act_once(uuid,text,text,jsonb)', 'run_call(text,jsonb)', 'request_answer(uuid,text)', 'settle_request(uuid)', 'request_keep_mine(uuid,text,jsonb)',
                           'edit_post(uuid,uuid,text,jsonb,jsonb)',
                           -- A ballot and a poll's two closes (0395): the player's doors, which verify the caller plays the character; an admin's close checks the caller inside. The poll's draft is written inside post, start_thread and edit_post.
                           'cast_ballot(uuid,uuid,integer[])', 'close_poll(uuid,uuid)', 'close_poll_as_admin(uuid)', 'close_offer_as_admin(uuid)',
                           -- The Trading Post's reads (0485): the open, mine and Recently traded pages, definers that name no account, taker or pack id, and the caller's own trade lines for the log, which log_page reads.
                           'trading_page(text,jsonb,boolean,jsonb)', 'trading_page_rows(text,jsonb,boolean,jsonb)', 'trades_recent(jsonb)', 'my_trade_log_rows(timestampwithtimezone,integer)',
                           -- A public poll's ballots, every one and 50 at a time (0396): an invoker over acts_public, the same for every caller; a secret poll is refused whatever the caller.
                           'poll_ballots(uuid,timestampwithtimezone,uuid)',
                           -- The two readers behind it and behind thread_page's voters (0396): definers that read the ids of a public poll's ballots newest first (nothing for a secret poll), which the invokers then read through acts_public by id.
                           'poll_voter_acts(uuid,timestampwithtimezone,integer)', 'poll_ballot_acts(uuid,timestampwithtimezone,uuid,integer)',
                           -- Whether a poll is secret (0395): a column of acts_public's projection of a ballot, whose reader executes it (a view's functions run as its reader); a public fact of any poll id, naming no one.
                           'ballot_secret(uuid)',
                           -- Whether a live author veil covers an Act, and whether a veil play is a live author veil (0434): acts_public's checks, read by key, which its reader runs; what acts_public already shows every reader (the stand-in or the author).
                           'author_veil_covers(uuid)', 'author_veil_live(uuid)',
                           -- The stand-in's own Acts from the live veils (0434), which profile_page and record_page read for the stand-in: ids acts_public shows under the stand-in to every reader.
                           'stand_in_acts(uuid,text[],integer,integer)', 'spin(uuid,uuid,text,text,uuid[],uuid,text)', 'whoami()', 'card_target(uuid)', 'card_of_play(uuid)', 'play_landed_at(uuid)', 'withdraw_turn(uuid)', 'create_invite()', 'reissue_invite(bigint)', 'open_account(text,integer)', 'create_character(text,text,jsonb)', 'next_settlement_at(timestampwithtimezone)', 
                           -- What a window counts by (0705): one public number for everybody, which boot() reads as its caller.
                           'multiplier_in_force(timestampwithtimezone)', 'release_effect(uuid)', 'origin_moment(uuid)', 'mark_read(uuid,integer,uuid)', 'set_preferences(text,text,text,text,text,integer,text,text,text,integer,text,integer,text,text[],boolean,text,text,boolean,text)', 'close_cue(text)', 'follow_cue(text)', 'see_welcome()', 'see_tip(text)', 'skip_tips()', 'restore_tips()', 'resume_tips()', 'replay_tour()', 'my_account_opened()', 'see_alerts(timestampwithtimezone)', 'see_settlement(timestampwithtimezone)', 'follow_thread(uuid,boolean)', 'following_thread(uuid)', 'my_alerts(timestampwithtimezone,integer)', 'my_alerts_unread()', 'my_stretches()', 'my_settlement_moved(bigint)', 'set_profile(uuid,text,text,text,jsonb)', 'is_admin()', 'retire_character(uuid)', 'restore_character(uuid)', 'span_interval(jsonb)',
                           'open_pack(uuid)', 'unmask(uuid,uuid,text)', 'turn(uuid,text,text,boolean,boolean,uuid)', 'announce_turn(uuid,uuid,boolean,boolean)', 'standing_place(uuid)', 'standings_page(integer,integer)', 'standings_season()', 'admin_queue()', 'admin_machine()', 'set_slot(uuid,text,integer)', 'move_slot(uuid,text)', 'save_machine(jsonb)', 'hold_move(bigint)', 'replace_queued_description(bigint,text)', 'describe_board(uuid,text)', 'reverse_move(uuid)', 'reverse_card(uuid)', 'card_ended(uuid)', 'post_tails(uuid[])', 'replace_successor(bigint,text)', 'set_office(text,text)', 'boss_roster_names()', 'dismiss_handover_todo(bigint)', 'unpin_staff_thread(uuid)', 'admin_staff_pins()', 'move_progress(uuid)',
                           'here(text,uuid,uuid)', 'set_presence_hidden(uuid,boolean)',
                           -- The box here() ends with (0093), readable without marking a mask.
                           'presence_box(text,uuid)',
                           -- A board's page and the index, each in one read (0095): invoker, stable, and readable by a signed-in player alone.
                           'board_page(text,integer,text[])', 'index_page()',
                           -- The cosmetics every screen's face carries (0210): a public fact of its argument (a worn piece, a shown or held trophy), a definer because trophy_shelf is not the caller's to run.
                           'profile_cosmetics(uuid)',
                           -- A character's two pages, each in one read (0096): invoker and stable, held to the web's read lists by the screen-function guard.
                           'profile_page(uuid)', 'record_page(uuid,text,integer)',
                           -- A player's wardrobe and an admin's grant of gear (0205): each asks who is calling inside.
                           'my_wardrobe()', 'grant_gear(uuid,text,integer)',
                           -- Trophies (0206): a character's standing awards and a belt's line of holders, each a public fact of its argument, and an admin's three (give, take back, make), which check the caller inside.
                           'trophies_of(uuid,timestampwithtimezone,integer,uuid)', 'trophy_award_failures(timestampwithtimezone,integer,uuid,boolean)', 'give_failed_award(uuid,uuid)', 'belt_lineage(text,timestampwithtimezone,integer,uuid)', 'award_trophy(text,uuid,text)', 'reverse_award(uuid)', 'make_trophy(text,text,text,boolean,integer,integer)',
                           -- The trophies admin page's two reads (0212), each asking who is calling inside.
                           'admin_awards(timestampwithtimezone,integer,uuid)', 'admin_character_named(text)',
                           -- A finished season's results (0099): its list, a page of 50 and a character's place, invoker reads for a signed-in player.
                           'finished_seasons()', 'results_page(integer,integer)', 'result_place(integer,uuid)',
                           -- A thread's page in one read (0094), a security invoker function.
                           'thread_page(uuid,integer,integer,integer,text[])',
                           -- A drive's gifts (0153): its total, count and donor wall, and the next 20, security invoker reads of the donation Acts, which every Act is public.
                           'drive_gifts(uuid[])', 'drive_gifts_page(uuid,timestampwithtimezone,uuid)',
                           -- The frame and the HUD in one read (0097): a signed-in player's own boot document, stable, writing nothing.
                           'boot()',
                           -- The glass screens, each in one read (the glass-load plan, Tasks 5 to 9): invoker, stable, a signed-in player alone, writing nothing.
                           -- The Characters screen (0115).
                           'my_characters_page()',
                           -- The Season screen, Rankings and News (0117).
                           'season_page(text,integer,uuid,integer)',
                           -- The Alerts screen (0119).
                           'alerts_page(timestampwithtimezone)',
                           -- The Updates screen and the admin queue (0121).
                           'updates_page(uuid,timestampwithtimezone,integer)', 'queue_page()',
                           -- The player's own log by pages (0690, granted 0695; the one log_page since 0805), the names of its lines (a definer for auth.uid() alone) and the walk of the pointers its lines follow.
                           'log_page(timestampwithtimezone,integer)', 'log_keys(timestampwithtimezone,integer)', 'log_reached(uuid[])',
                           -- The refusal a SQL-standard screen function raises through (0094).
                           'screen_refusal(text)',
                           -- Cards beyond a post (0055): a target's effects for the act function, and a page's plays above its posts and its board's pins.
                           -- A surface's live Acts and each draw's share, for the Lens (0317): a security invoker read of public Acts and the row's counts.
                           'surface_acts(uuid)',
                           -- Each live draw's painted cells (0456): the one fact of the grids the Lens shows, a count of a public Act.
                           'surface_shares(uuid)',
                           -- A post's current version and a draw's places at it (0456): thin definers over post_version, which a player cannot call; each reads public edits and a public draw's own rows, never an owner, a class or a reaction.
                           'post_current_version(uuid)', 'surface_places_now(uuid,uuid)',
                           'card_target_reach(text,uuid,uuid)', 'effects_above(uuid[],uuid,uuid)', 'pinned_threads(uuid)',
                           -- Updates (0062): an admin's post_update, and the page's read.
                           'post_update(text,text,jsonb)', 'updates(timestampwithtimezone,integer)',
                           -- Season news (0063): the season page's News tab.
                           'season_news(timestampwithtimezone,integer)',
                           -- A play's moment (0072): what was on a post when a play landed.
                           'play_moment(uuid)',
                           -- A rewind's view (0413): the post as it stood at the point a rewind play names, the same bytes for every reader, as play_moment is.
                           'rewind_view(uuid)',
                           -- The same view (0518), a rewound wall's strokes left out where thread_page (security invoker) asks for it: the same for every reader.
                           'rewind_view_of(uuid,boolean)',
                           -- The moments a rewind of a post may name (0510): public edits and plays and their times, the same for every caller.
                           'rewind_points(uuid)',
                           -- Whether a post's totals are withheld from the caller's own account (0358, a totals veil): the reaction_tallies policy calls it, as the reader. It takes no account: the two-argument form, which does, is granted to no one.
                           'my_totals_withheld(uuid)',
                           -- A spin's moment (0351): what was on the post a spin was pressed at, the same bytes for every reader.
                           'spin_moment(uuid)',
                           -- A persona's career (0083): public facts about staff.
                           'staff_career(text)',
                           -- A persona's last seven crowd days (0479): the four quadrant counts, outcome, stance and reason its profile shows every reader, and an `about` that is what acts_public shows; the same for every caller.
                           'staff_days_crowd(text)',
                           -- How players reach an admin (0081): a visitor and a player read the contact, an admin writes it.
                           'admin_contact()', 'set_admin_contact(jsonb)',
                           -- The bar and the ban (0104): columns of characters_public, whose reader executes the functions that compute them; public facts, the same for any id. The lockout (0402) is the same: thread_page and my_characters read lockout_ends and locked_out_until as their readers.
                           'warn_points(uuid)', 'banned_until(uuid)', 'lockout_ends(uuid)', 'locked_out_until(uuid,uuid)',
                           -- The bar's own ban (0850): thread_page asks it as its reader; which kind a ban is is public in its payload, the same for any id.
                           'bar_full_until(uuid)',
                           -- The group (0128): a column of characters_public and my_characters, whose reader executes the function; public facts, the same for any id.
                           'group_now(uuid)', 'move_expires_at(uuid)',
                           -- A request's days to wait (0461): moves_log's lapses_at, whose reader executes the function; one setting, the same for every caller.
                           'staff_request_days()',
                           -- The bar and the apology (0130): barred() is a public fact, from bars_now, for any character and board; apologize() is the barred character's door, which verifies the caller
                           -- plays the character and that it is not banned. The ruling and the judge's queue are the service's.
                           'barred(uuid,uuid)', 'bars_of(uuid)', 'apologize(uuid,uuid,text,text,uuid[],text)',
                           -- The barred box's read (0133): the caller's own character's apologies, empty for any other id.
                           'my_apologies(uuid)',
                           -- A report (0107): the player's door, which verifies the caller plays the character and is not banned. Its closing, its refund and its budget are the service's.
                           'open_report(uuid,uuid,text)',
                           -- An interception (0108): the player's door, which verifies the caller plays the character, that it is not banned and its own wallet. And the question a quiz visit asks,
                           -- with its choices and never its answer, which thread_page (invoker) reads for the signed-in player.
                           'intercept(uuid,uuid,text)', 'visit_quiz(uuid)',
                           -- A visit's outcome posts (0451): the ids of the public posts a Mod wrote for it, with their kinds, never a source or a refusal, the same for every caller; and the page's join from the
                           -- posts on a page to the visits they answer (thread_page, an invoker, reads it), ids only, over the page's own posts.
                           'visit_outcome_posts(uuid)', 'outcome_page_rows(uuid[])',
                           -- An appeal (0109): the punished character's door, which verifies the caller plays the character (and does not refuse a banned one: a ban is appealed by the banned).
                           -- Its ruling, its refund, its sweep and its helpers are the service's.
                           'open_appeal(uuid,uuid,text)',
                           -- The screens' reads (0111): the report's judge, and the two functions the log's views call, each a public fact about any id (a view's functions run as its reader).
                           'beat_mod_name(uuid)', 'punishment_words(uuid)', 'infraction_relief(uuid)',
                           -- What the discipline cards took off an infraction and when a ban ends (0361): the log's views and the bar call them (a view's functions run as its reader); public facts about any id.
                           'card_relief(uuid)', 'ban_ends(uuid)', 'fall_spent(uuid)',
                           -- Which kind of ban a payload is (0507): my_infractions, and since 0508 my_appeals and moves_log, call it as their reader. Pure, reading no table.
                           'ban_from_bar(jsonb)',
                           -- Pure predicates a CHECK calls, granted to PUBLIC by 0080 so a direct writer is not refused (each reads no table).
                           'tip_keys_ok(text[])', 'update_payload_problem(jsonb)', 'reaches_hold(text[])', 'pronouns_hold(jsonb)',
                           -- A surface Act's payload check (0456), called by acts_surface_payload: pure, reading no table.
                           'surface_coat_string_ok(text)', 'surface_takes_ok(jsonb)',
                           -- The search index's words (0117): the folded text an index of names and titles is written with, the stemming language and the words of a text, each reading nothing but a
                           -- setting and its arguments; the search reads (security invoker) call them. act_forged (0393) reads an Act's verdict (its payload's `forged`) out of the payload it is given, which the readers pass to bbcode_plain and search_words.
                           'fold_text(text)', 'bbcode_plain(text,uuid[])', 'act_forged(jsonb)', 'quote_check(text)', 'bbcode_plain_u16len(text)', 'bbcode_plain_url_ok(text,text[],boolean)',
                           -- 0118: the helpers bbcode_plain calls for the tags it learned (quote heads, video addresses); each reads nothing but its arguments.
                           'bbcode_plain_trim(text)', 'bbcode_plain_quote_head(text)', 'bbcode_plain_pct(text)', 'bbcode_plain_query_v(text)', 'bbcode_plain_ipv4_number(text)', 'bbcode_plain_punycode_ok(text)', 'bbcode_plain_host_ok(text)', 'bbcode_plain_video_ok(text)',
                           -- 0142: the phrase matcher a face-down Move's spring asks of a post's plain words, and the case fold it reads them through; each reads nothing but its arguments.
                           'phrase_in(text,text)', 'phrase_fold(text)', 'phrase_norm(text)', 'bbcode_walk(text,uuid,uuid[],boolean,boolean)', 'quote_norm(text)', 'quote_run_cap(text)', 'bbcode_plain_quote_act(text)', 'phrase_word_class()',
                           -- The cosmetics log's rows (0213): log_page runs it as the caller, and it reads only the caller's own characters' rows by auth.uid().
                           'cosmetic_log_rows(timestampwithtimezone,integer)',
                           'search_lang()', 'search_words(text,text)', 'search_words(text,text,regconfig,uuid[])',
                           -- The search reads (0117): three screens' reads, security invoker and stable, and the functions they call. The two definers say only a public fact of their arguments: the Updates thread's id,
                           -- and the id and name of a debuted character a prefix finds (all characters_public shows of one; `characters` is owner-only).
                           'search_posts(text,uuid,uuid,timestampwithtimezone,timestampwithtimezone,boolean,text,jsonb,integer)', 'search_threads(text,uuid,uuid,timestampwithtimezone,timestampwithtimezone,boolean,text,jsonb,integer)',
                           'search_suggest(text,text[],uuid,boolean,integer)', 'search_suggest_threads(text,uuid,boolean,integer)', 'suggest_characters(text,integer)',
                           'search_matches(text,uuid,uuid,timestampwithtimezone,timestampwithtimezone,boolean,boolean,timestampwithtimezone,uuid,integer)', 'search_walk(text,uuid,uuid,timestampwithtimezone,timestampwithtimezone,boolean,boolean,timestampwithtimezone,uuid,integer,integer)',
                           'search_cursor_ok(jsonb,boolean)', 'search_cursor_cast(jsonb)', 'search_updates_thread()',
                           'search_thread_matches(uuid,tsquery,uuid,timestampwithtimezone,timestampwithtimezone,boolean)', 'search_post_cards(uuid)',
                           -- The pulls check on pack_kinds (0139), granted to PUBLIC like them, and the count of a hand, which the ledger's policy cuts to the caller's own cards (my_cards calls it).
                           -- Whether a spring or a take-back of a back exists (0340), the one fact card_held, which runs as its caller, can no longer read from the Acts' payload.
                           'pack_pulls_problem(jsonb)', 'card_held(uuid,text)', 'back_closed(uuid)',
                           -- A board's page reads the stubs of the threads moved away from it and, for a closed board, where its threads went (0326); the page is a signed-in read of public facts.
                           'board_stubs(uuid)', 'board_closed_to(uuid)',
                           -- The staff threads a board's page lists first, pinned in the open season (0448): board_page runs as its caller and asks. A public fact of the board, the same for every caller.
                           'staff_stickies(uuid)', 'board_page_ids(uuid,integer,integer)',
                           -- The title of a moved thread and the board it left, for a move's sentence (0327): public facts.
                           'move_thread_names(jsonb)',
                           -- Which card or pack a machine move is about, with its price at the landing (0523): public facts; a slot asked for by its own id is answered to an admin alone, in the function.
                           'move_slots(jsonb)',
                           -- Conduct (0340). The player's doors: the code accepted, a report to admins and the caller's own bar and log. The admin's: deciding and reading a version's words,
                           -- each refused to anyone who is not an admin. And the two functions acts_public calls as its reader: whether a version is hidden, a public fact
                           -- of its id as acts_public's `hidden` is, what the layer of a quoting post's body comes to, and what a payload shows.
                           'accept_conduct(integer)', 'conduct_accepted()', 'report_post(uuid,text,text)', 'my_bar()', 'my_conduct_log(integer)',
                           'admin_reports()', 'admin_failed_mail()', 'decide_report(bigint,jsonb)', 'decide(uuid,uuid,text,timestampwithtimezone,text)', 'admin_version(uuid)', 'my_hidden_version(uuid)', 'my_open_reports()',
                           -- The caller's own application whose name was taken (0930, granted in 0950): it takes no argument and reads auth.uid()'s row alone.
                           'my_application()',
                           -- What is said of the pictures at the addresses given (0985, granted in 1005): of the addresses alone, the same for every caller.
                           'picture_words(text[])',
                           'version_hidden(uuid,uuid)', 'quote_hidden(uuid)', 'conceal_layer(uuid)', 'shown_payload(jsonb,boolean,boolean,boolean,text)',
                           -- Whether an Act's kind is a post for a card (0374, granted in 0375): thread_page is a security invoker and asks it as the signed-in player. It reads nothing, takes one text and says nothing about anyone.
                           'post_kind(text)',
                           -- The place of a thread spun from a report, a verdict, an appeal or a ruling (0422): thread_open is read as its caller and calls it; a definer answering the public names, post and punishment of one public Act.
                           'spin_answer_place(uuid)',
                           -- The board a spin of an Act lands on, and what the spin form reads (0444): a board is public and so are the caller's own character's bars; spin_places asks acting() first.
                           'spin_board(uuid)', 'spin_places(uuid,uuid)',
                           -- Who has entered, and where (0491): thread_page is a security invoker and asks it as the signed-in player; it reads characters_public and acts_public alone, so it answers what both already show every reader.
                           'character_entrances(uuid[])',
                           -- One character's returns after its adoptions (0590): character_entrances, a security invoker, asks it as the signed-in player; a definer for the give_ups it reads from acts, it answers the ids of public Acts, the same for every caller.
                           'character_returns(uuid,uuid)',
                           -- What a move is now (0493): thread_page, a security invoker, asks it as the signed-in player; a definer for open_moves' stored count alone, it answers public Acts of staff characters and a public count, the same for every caller.
                           'moves_now(uuid[])',
                           -- The jobs' health (0450): job_status() is the schedule, the active flag, the first and last good run and the grace of each kayfabb- job, the same for every caller and readable by a visitor; admin_jobs() adds pg_cron's last run and whether two Vault secrets exist (never a value) and refuses anyone who is not an admin.
                           'job_status()', 'admin_jobs()',
                           -- The links page (0531): an admin's read (and admin_address_set, the one boolean the admin pages' strip asks), two closes and an allowed address's write and removal, each checking is_admin() inside (the page is null for anyone else, a write is refused). note_network and flag_vote_feeding are service_role's alone.
                           'admin_links()', 'admin_address_set()', 'close_link_flag(bigint,text)', 'remove_known_link(uuid,uuid)', 'allow_door_address(bigint,text)', 'remove_address_allowance(bigint)',
                           -- What an Alerts page's ruling, gift and drew rows name, merged into the page (0423): alerts_page is read as its caller and calls it; public Acts and public names, from the caller's own page.
                           'alert_line_refs(jsonb)',
                           -- The ids of the Acts that cut a given list of plays (0405), a definer reading the one expression acts_cut_play holds: ids of card Acts whose `cut` acts_public already shows, never a caller's own.
                           'cutting_acts(uuid[])',
                           -- The plays on a post (0410). The three definers behind the reads read the kept rows (play_post, post_kinds), which no API role does, and answer ids and counts alone, for any list of posts and the same for every caller:
                           -- a post's plays in force and each kind's two stand-ins (the ids), a post's counts by kind, and the springs and take-backs of a list of backs (the ids). They are granted because thread_page, a security invoker, calls them
                           -- as the signed-in player, and the Acts themselves are read through acts_public as the caller.
                           'post_play_ids(uuid[])', 'post_kind_counts(uuid[])', 'play_rider_ids(uuid[])',
                           -- The live rewind plays of a list of posts (0413): the definer behind thread_page's `rewinds`, the ids of face-up plays on public posts from the kept rows, the same for every caller; granted as post_play_ids is.
                           'post_rewind_plays(uuid[])',
                           -- The board cards written in a thread within a page's span (0438): the definer behind thread_page's `boardCards`, ids alone from the kept Acts, the same for every caller; granted as post_play_ids is, because thread_page is a security invoker.
                           'board_card_ids(uuid,integer,integer,integer)',
                           -- The infractions that name a list of visits (0467): the definer behind thread_page's visit step, the ids alone through acts_infractions_by_visit (payload is not granted), for visits that are public facts of the page and the same for every caller; granted as post_play_ids is.
                           'visit_infractions(uuid[])',
                           -- A page of a kind's plays that are over on a post (0410): the definer behind kind_plays, the ids of the page from the kept rows, newest first from a cursor; a public fact of the post and the kind.
                           'kind_play_ids(uuid,text,timestampwithtimezone,uuid,integer)',
                           -- A post's plays and counts in one read (0410): the plays of up to 200 posts, in force and each kind's stand-ins, with their riders, through acts_public. An invoker for a signed-in player, writing nothing, the same for every caller.
                           'post_plays(uuid[])',
                           -- Which way a card row moves a copy (0463): pure, reading no table; card_held, a security invoker the signed-in player calls, counts through it.
                           'card_row_sign(text,uuid,uuid)',
                           -- A kind's older plays on a post, a page at a time (0410): an invoker for a signed-in player, writing nothing; the page is the same for every caller but for the caller's own reactions (`mine`), read through my_reactions.
                           'kind_plays(uuid,text,timestampwithtimezone,uuid,integer)',
                           -- The Pound (0575): the caller's own give-up, take-back and letter; the page of who waits, the same for every caller; and the punishments on a character, for whoever holds it now.
                           'give_up(uuid)', 'reclaim(uuid)', 'write_letter(uuid,text,text)', 'pound_page(timestampwithtimezone,uuid)', 'punishments_now(uuid)',
                           -- The member list (1025): how many members and a page of 50, definers over the counts, the live veils and the Pound, the same for every signed-in caller; and last active, which profile_page (an invoker) and the list read,
                           -- from public facts alone: the character's newest post, spun thread or card play that no live author veil covers.
                           'member_count()', 'members_page(text,integer)', 'last_active(uuid)'];
  -- What a visitor (anon) may execute, on purpose; each is also in the list above.
  visitor_callable text[] := array['move_progress(uuid)', 'staff_career(text)', 'staff_days_crowd(text)',
                           -- Which kind of ban a payload is (0508): moves_log calls it for an appeal's post, and a visitor reads moves_log. Pure, reading no table.
                           'ban_from_bar(jsonb)',
                           -- A move's end and a request's days to wait (0461): moves_log and bars_now, which a visitor reads, call them, and each answers what those views already show, the same for every caller.
                           'move_expires_at(uuid)', 'staff_request_days()',
                           -- A visit's outcome posts (0451): a visitor reads the thread and its Lens, and the answer is public posts' ids, the same for every caller; and the page's join thread_page reads for them.
                           'visit_outcome_posts(uuid)', 'outcome_page_rows(uuid[])',
                           -- The contact (0081): the player who most needs a person is often one who cannot sign in. One setting, the same for every caller.
                           'admin_contact()',
                           -- Each kayfabb- job's schedule, whether it is active, its first and last good run and the grace (0450): jobs, the same for every caller, so a visitor's page can say a job is late.
                           'job_status()',
                           -- The same three CHECK predicates, which PUBLIC (so anon too) may execute by 0080; pure, reading no table.
                           'tip_keys_ok(text[])', 'update_payload_problem(jsonb)', 'reaches_hold(text[])', 'pronouns_hold(jsonb)', 'pack_pulls_problem(jsonb)',
                           -- A surface Act's payload check (0456): a coat string is 10,000 characters of the coat alphabet, and a wash's takes are a list of such; pure, reading no table.
                           'surface_coat_string_ok(text)', 'surface_takes_ok(jsonb)'];
begin
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'S'
             and (has_sequence_privilege('anon', c.oid, 'usage,select,update') or has_sequence_privilege('authenticated', c.oid, 'usage,select,update'))
  loop bad := bad || format(E'\n  sequence %s', r.relname); end loop;
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p')
             and (has_table_privilege('anon', c.oid, 'select,insert,update,delete,truncate,references,trigger') and not c.relname in ('screen_settings', 'staff_now', 'staff_office_now', 'staff_profile_now', 'boards_now', 'moves_log', 'bars_now', 'machine_now', 'pack_kinds')
                  -- screen_settings (0030) is a view a visitor reads: the sign-up page must know whether the instance asks for an invite.
                  -- staff_now (0043) is the other, and staff_office_now (0082) its source: the staff are known to be staff, signed in or not.
                  -- staff_profile_now (0044) is the third: a Boss's in-character profile is a public page.
                  -- boards_now and moves_log (0046) are the last two: a board's name now, and a Boss's moves with how each ended, are
                  -- computed from Acts anyone can read.
                  or has_table_privilege('anon', c.oid, 'insert,update,delete,truncate,references,trigger')
                  or (has_table_privilege('authenticated', c.oid, 'select,insert,update,delete,truncate,references,trigger') and not c.relname = any (readable))
                  or has_table_privilege('authenticated', c.oid, 'insert,update,delete,truncate,references,trigger'))
  loop bad := bad || format(E'\n  table or view %s', r.relname); end loop;
  for r in select p.oid::regprocedure::text as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public'
             and ((has_function_privilege('anon', p.oid, 'execute') and not replace(p.oid::regprocedure::text, ' ', '') = any (visitor_callable))
                  -- move_progress (0050) is the one function a visitor may call: a move's way out is computed from Acts anyone can read.
                  or (has_function_privilege('authenticated', p.oid, 'execute') and not replace(p.oid::regprocedure::text, ' ', '') = any (callable)))
  loop bad := bad || format(E'\n  function %s', r.fn); end loop;
  if bad <> '' then raise exception 'the API roles can reach what they were never granted:%', bad; end if;

  for r in select t.tgname from pg_trigger t where t.tgrelid = 'public.acts'::regclass and t.tgname in ('acts_no_update', 'acts_no_truncate') and t.tgenabled <> 'A'
  loop bad := bad || format(E'\n  trigger %s does not fire always', r.tgname); end loop;
  if (select count(*) from pg_trigger t where t.tgrelid = 'public.acts'::regclass and t.tgname in ('acts_no_update', 'acts_no_truncate')) is distinct from 2 then
    bad := bad || E'\n  an append-only trigger is missing';
  end if;
  if bad <> '' then raise exception 'acts can be changed:%', bad; end if;

  -- The dependencies of the moves (0329) are insert-only too, and no client's: the guards fire always, so not even a restore in replica mode can change one.
  for r in select t.tgname from pg_trigger t where t.tgrelid = 'public.move_dependencies'::regclass and not t.tgisinternal and t.tgenabled <> 'A'
  loop bad := bad || format(E'\n  trigger %s does not fire always', r.tgname); end loop;
  if (select count(*) from pg_trigger t where t.tgrelid = 'public.move_dependencies'::regclass and t.tgname in ('move_dependencies_insert', 'move_dependencies_no_update', 'move_dependencies_no_truncate')) is distinct from 3 then
    bad := bad || E'\n  a guard of move_dependencies is missing';
  end if;
  if bad <> '' then raise exception 'move_dependencies can be changed:%', bad; end if;

  -- A beat's events (0332) are insert-only too, and no client's: four guards (insert, update, delete, truncate), each firing always.
  for r in select t.tgname from pg_trigger t where t.tgrelid = 'public.arc_beat_events'::regclass and not t.tgisinternal and t.tgenabled <> 'A'
  loop bad := bad || format(E'\n  trigger %s does not fire always', r.tgname); end loop;
  if (select count(*) from pg_trigger t where t.tgrelid = 'public.arc_beat_events'::regclass and t.tgname in ('arc_beat_events_insert', 'arc_beat_events_no_update', 'arc_beat_events_no_delete', 'arc_beat_events_no_truncate')) is distinct from 4 then
    bad := bad || E'\n  a guard of arc_beat_events is missing';
  end if;
  if bad <> '' then raise exception 'arc_beat_events can be changed:%', bad; end if;

  -- A Boss's farewell and handoff (0337) are insert-only too, and no client's: it is out of character and never shown to players. Three guards (update, delete, truncate), each firing
  -- always, and no grant to an API role on the table or on the view that reads its latest row.
  for r in select t.tgname from pg_trigger t where t.tgrelid = 'public.handoffs'::regclass and not t.tgisinternal and t.tgenabled <> 'A'
  loop bad := bad || format(E'\n  trigger %s does not fire always', r.tgname); end loop;
  if (select count(*) from pg_trigger t where t.tgrelid = 'public.handoffs'::regclass and t.tgname in ('handoffs_no_update', 'handoffs_no_delete', 'handoffs_no_truncate')) is distinct from 3 then
    bad := bad || E'\n  a guard of handoffs is missing';
  end if;
  for r in select c.relname, a.rolname from pg_class c cross join (values ('anon'), ('authenticated')) a(rolname)
    where c.relname in ('handoffs', 'handoffs_latest') and c.relnamespace = 'public'::regnamespace and has_table_privilege(a.rolname, c.oid, 'select, insert, update, delete')
  loop bad := bad || format(E'\n  %s can reach %s', r.rolname, r.relname); end loop;
  if bad <> '' then raise exception 'handoffs can be changed or read:%', bad; end if;

  -- The Roster Report's tables (0440) are insert-only and no client's: guards firing always, and no grant to an API role (the service role reaches them through its functions).
  for r in select t.tgname from pg_trigger t where t.tgrelid in ('public.roster_entries'::regclass, 'public.roster_seen'::regclass, 'public.roster_pending'::regclass) and not t.tgisinternal and t.tgenabled <> 'A'
  loop bad := bad || format(E'\n  trigger %s does not fire always', r.tgname); end loop;
  if (select count(*) from pg_trigger t where t.tgrelid in ('public.roster_entries'::regclass, 'public.roster_seen'::regclass, 'public.roster_pending'::regclass) and t.tgname ~ '_no_(update|delete|truncate)$') is distinct from 9 then
    bad := bad || E'\n  a guard of the roster is missing';
  end if;
  for r in select c.relname, a.rolname from pg_class c cross join (values ('anon'), ('authenticated'), ('service_role')) a(rolname)
    where c.relname in ('roster_entries', 'roster_seen', 'roster_pending') and c.relnamespace = 'public'::regnamespace and has_table_privilege(a.rolname, c.oid, 'select, insert, update, delete')
  loop bad := bad || format(E'\n  %s can reach %s', r.rolname, r.relname); end loop;
  if bad <> '' then raise exception 'the roster can be changed or read:%', bad; end if;

  -- The Trading Post's tables (0483) are insert-only and no client's: guards firing always (an update-delete guard and a truncate guard each), row level security with no policy, and no grant to an API role.
  for r in select t.tgname from pg_trigger t where t.tgrelid in ('public.trade_offers'::regclass, 'public.trade_lines'::regclass, 'public.trade_ends'::regclass, 'public.trade_picks'::regclass, 'public.pack_moves'::regclass)
                                                  and not t.tgisinternal and t.tgenabled <> 'A'
  loop bad := bad || format(E'\n  trigger %s does not fire always', r.tgname); end loop;
  if (select count(*) from pg_trigger t where t.tgrelid in ('public.trade_offers'::regclass, 'public.trade_lines'::regclass, 'public.trade_ends'::regclass, 'public.trade_picks'::regclass, 'public.pack_moves'::regclass)
                                              and t.tgname ~ '_no_(update|truncate)$') is distinct from 10 then
    bad := bad || E'\n  a guard of the trading tables is missing';
  end if;
  for r in select c.relname, a.rolname from pg_class c cross join (values ('anon'), ('authenticated'), ('service_role')) a(rolname)
    where c.relname in ('trade_offers', 'trade_lines', 'trade_ends', 'trade_picks', 'pack_moves', 'trade_open') and c.relnamespace = 'public'::regnamespace and has_table_privilege(a.rolname, c.oid, 'select, insert, update, delete')
  loop bad := bad || format(E'\n  %s can reach %s', r.rolname, r.relname); end loop;
  for r in select c.relname from pg_class c where c.relname in ('trade_offers', 'trade_lines', 'trade_ends', 'trade_picks', 'pack_moves', 'trade_open') and c.relnamespace = 'public'::regnamespace
                                                  and (not c.relrowsecurity or exists (select 1 from pg_policy p where p.polrelid = c.oid))
  loop bad := bad || format(E'\n  %s has no row level security or has a policy', r.relname); end loop;
  if has_function_privilege('authenticated', 'public.pack_holder(uuid)', 'execute') or has_function_privilege('anon', 'public.pack_holder(uuid)', 'execute') or has_function_privilege('service_role', 'public.pack_holder(uuid)', 'execute') then
    bad := bad || E'\n  an API role can execute pack_holder';
  end if;
  if bad <> '' then raise exception 'the trading tables can be changed or read:%', bad; end if;
end $$;

-- Who held each mask, and the Pound's stays and leaves (0514) and the open ones (0555), are private: row level security with no policy, append-only guards firing always, read by the service role alone and written by no API role. The reads
-- and the move are the service role's: no client calls them.
do $$
declare bad text := ''; r record; f text;
begin
  for r in select t.tgname from pg_trigger t where t.tgrelid in ('public.character_owners'::regclass, 'public.pound_stays'::regclass, 'public.pound_leaves'::regclass) and t.tgname ~ '_no_(update|truncate)$' and t.tgenabled <> 'A'
  loop bad := bad || format(E'\n  trigger %s does not fire always', r.tgname); end loop;
  if (select count(*) from pg_trigger t where t.tgrelid in ('public.character_owners'::regclass, 'public.pound_stays'::regclass, 'public.pound_leaves'::regclass) and t.tgname ~ '_no_(update|truncate)$') is distinct from 6 then
    bad := bad || E'\n  an append-only guard is missing';
  end if;
  for r in select c.relname, a.rolname, p.what from pg_class c cross join (values ('anon'), ('authenticated'), ('service_role')) a(rolname) cross join (values ('select'), ('insert'), ('update'), ('delete'), ('truncate')) p(what)
    where c.relname in ('character_owners', 'pound_stays', 'pound_leaves', 'pound_stays_open') and c.relnamespace = 'public'::regnamespace and not (a.rolname = 'service_role' and p.what = 'select') and has_table_privilege(a.rolname, c.oid, p.what)
  loop bad := bad || format(E'\n  %s can %s %s', r.rolname, r.what, r.relname); end loop;
  for r in select c.relname from pg_class c where c.relname in ('character_owners', 'pound_stays', 'pound_leaves', 'pound_stays_open') and c.relnamespace = 'public'::regnamespace
                                                  and (not c.relrowsecurity or exists (select 1 from pg_policy p where p.polrelid = c.oid) or not has_table_privilege('service_role', c.oid, 'select'))
  loop bad := bad || format(E'\n  %s has no row level security, has a policy, or is not read by the service role', r.relname); end loop;
  foreach f in array array['public.held_by(uuid, uuid, timestamptz)', 'public.stretches_of(uuid)', 'public.move_mask(uuid, uuid, uuid, timestamptz)', 'public.waiting(uuid)'] loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute') or not has_function_privilege('service_role', f, 'execute') then
      bad := bad || format(E'\n  %s is not the service role''s alone', f);
    end if;
  end loop;
  if bad <> '' then raise exception 'who held a mask can be changed or read:%', bad; end if;
end $$;

-- The kept rows of a post's plays (0408) are no API role's, and the check that holds them to the Acts is the service role's alone: not in `callable`, since no client calls it.
do $$
begin
  if not exists (select 1 from pg_class c where c.relname = 'play_post' and c.relnamespace = 'public'::regnamespace and c.relrowsecurity) then raise exception 'play_post has no row-level security'; end if;
  if has_table_privilege('anon', 'play_post', 'select,insert,update,delete') or has_table_privilege('authenticated', 'play_post', 'select,insert,update,delete') or has_table_privilege('service_role', 'play_post', 'select,insert,update,delete') then
    raise exception 'an API role can reach play_post';
  end if;
  if has_function_privilege('anon', 'play_post_drift()', 'execute') or has_function_privilege('authenticated', 'play_post_drift()', 'execute') or not has_function_privilege('service_role', 'play_post_drift()', 'execute') then
    raise exception 'play_post_drift is not the service role''s alone';
  end if;
end $$;

-- The kept list of what landed on a character (0685) likewise: no API role's table, and its drift check the service role's alone.
do $$
begin
  if not exists (select 1 from pg_class c where c.relname = 'landed' and c.relnamespace = 'public'::regnamespace and c.relrowsecurity) then raise exception 'landed has no row-level security'; end if;
  if has_table_privilege('anon', 'landed', 'select,insert,update,delete') or has_table_privilege('authenticated', 'landed', 'select,insert,update,delete') or has_table_privilege('service_role', 'landed', 'select,insert,update,delete') then
    raise exception 'an API role can reach landed';
  end if;
  if has_function_privilege('anon', 'landed_drift()', 'execute') or has_function_privilege('authenticated', 'landed_drift()', 'execute') or not has_function_privilege('service_role', 'landed_drift()', 'execute') then
    raise exception 'landed_drift is not the service role''s alone';
  end if;
end $$;

-- What a post quotes (0689) is no API role's to read or write, and nor is any function of it. bbcode_walk stays as it was, listed above.
do $$
declare who text; f text;
begin
  if not exists (select 1 from pg_class c where c.relname = 'post_quotes' and c.relnamespace = 'public'::regnamespace and c.relrowsecurity) then raise exception 'post_quotes has no row-level security'; end if;
  foreach who in array array['anon', 'authenticated', 'service_role'] loop
    if has_table_privilege(who, 'post_quotes', 'select,insert,update,delete,truncate') then raise exception '% can reach post_quotes', who; end if;
    foreach f in array array['post_quotes_of(text,uuid,uuid[],boolean)', 'write_post_quotes(acts)', 'acts_post_quotes()', 'post_quotes_append_only()', 'post_quotes_at()', 'pool_answered_staff()', 'without_unquotable(text)'] loop
      if has_function_privilege(who, f, 'execute') then raise exception '% can execute %', who, f; end if;
    end loop;
  end loop;
  if has_function_privilege('anon', 'bbcode_walk(text,uuid,uuid[],boolean,boolean)', 'execute') or not has_function_privilege('authenticated', 'bbcode_walk(text,uuid,uuid[],boolean,boolean)', 'execute') or not has_function_privilege('service_role', 'bbcode_walk(text,uuid,uuid[],boolean,boolean)', 'execute') then
    raise exception 'bbcode_walk''s grants changed';
  end if;
end $$;

-- What a post tags (0800) is no API role's to read or write, and nor is any function of it.
do $$
declare who text; f text;
begin
  if not exists (select 1 from pg_class c where c.relname = 'persona_tags' and c.relnamespace = 'public'::regnamespace and c.relrowsecurity) then raise exception 'persona_tags has no row-level security'; end if;
  foreach who in array array['anon', 'authenticated', 'service_role'] loop
    if has_table_privilege(who, 'persona_tags', 'select,insert,update,delete,truncate') then raise exception '% can reach persona_tags', who; end if;
    if has_table_privilege(who, 'boards_shut_to_staff', 'select,insert,update,delete') then raise exception '% can reach boards_shut_to_staff', who; end if;
    foreach f in array array['persona_tags_of(text)', 'write_persona_tags(acts)', 'acts_persona_tags()', 'persona_tags_append_only()'] loop
      if has_function_privilege(who, f, 'execute') then raise exception '% can execute %', who, f; end if;
    end loop;
  end loop;
end $$;

-- What is settled (0830) is no API role's to read or write; a pass and the bound's read are the service's alone.
do $$
declare who text; f text;
begin
  if not exists (select 1 from pg_class c where c.relname = 'summons_settled' and c.relnamespace = 'public'::regnamespace and c.relrowsecurity) then raise exception 'summons_settled has no row-level security'; end if;
  foreach who in array array['anon', 'authenticated', 'service_role'] loop
    if has_table_privilege(who, 'summons_settled', 'select,insert,update,delete,truncate') then raise exception '% can reach summons_settled', who; end if;
  end loop;
  foreach f in array array['pass_summons(text,bigint,uuid,uuid[],integer)', 'owed_answer(text,uuid[])', 'open_request(uuid[])'] loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute') then raise exception 'an API role can execute %', f; end if;
    if not has_function_privilege('service_role', f, 'execute') then raise exception 'service_role cannot execute %', f; end if;
  end loop;
end $$;

-- A visit's overtime (0820) is no API role's to read or write, and nor are the functions that read and write it.
do $$
declare who text; f text;
begin
  if not exists (select 1 from pg_class c where c.relname = 'staff_overtime' and c.relnamespace = 'public'::regnamespace and c.relrowsecurity) then raise exception 'staff_overtime has no row-level security'; end if;
  foreach who in array array['anon', 'authenticated', 'service_role'] loop
    if has_table_privilege(who, 'staff_overtime', 'select,insert,update,delete,truncate') then raise exception '% can reach staff_overtime', who; end if;
    foreach f in array array['overtime_most()', 'session_ends_at(bigint)', 'sessions_open(timestamptz)', 'run_overtime()'] loop
      if has_function_privilege(who, f, 'execute') then raise exception '% can execute %', who, f; end if;
    end loop;
  end loop;
end $$;

-- The log's read by pages and its two helpers (0690, granted 0695) are a signed-in player's alone.
do $$
declare f text; r text;
begin
  foreach f in array array['log_page(timestamp with time zone,integer)', 'log_keys(timestamp with time zone,integer)', 'log_reached(uuid[])'] loop
    if not has_function_privilege('authenticated', f, 'execute') then raise exception 'authenticated cannot call %', f; end if;
    foreach r in array array['anon', 'service_role'] loop
      if has_function_privilege(r, f, 'execute') then raise exception '% can call %', r, f; end if;
    end loop;
  end loop;
end $$;

-- How many effects a post draws (0411) is the service role's alone: the chatter function reads it to offer no drawing cast on a full post. The helpers under it are no role's.
do $$
begin
  if has_function_privilege('anon', 'post_effects_up(uuid)', 'execute') or has_function_privilege('authenticated', 'post_effects_up(uuid)', 'execute') or not has_function_privilege('service_role', 'post_effects_up(uuid)', 'execute') then
    raise exception 'post_effects_up is not the service role''s alone';
  end if;
  if has_function_privilege('service_role', 'effect_cleared(uuid, uuid)', 'execute') or has_function_privilege('service_role', 'post_room_words(uuid)', 'execute') then
    raise exception 'a helper under post_effects_up is callable';
  end if;
end $$;

-- The kept counts of a post's plays by kind (0409) are no API role's either.
do $$
begin
  if not exists (select 1 from pg_class c where c.relname = 'post_kinds' and c.relnamespace = 'public'::regnamespace and c.relrowsecurity) then raise exception 'post_kinds has no row-level security'; end if;
  if has_table_privilege('anon', 'post_kinds', 'select,insert,update,delete') or has_table_privilege('authenticated', 'post_kinds', 'select,insert,update,delete') or has_table_privilege('service_role', 'post_kinds', 'select,insert,update,delete') then
    raise exception 'an API role can reach post_kinds';
  end if;
end $$;

-- Replica mode, as a restore with triggers disabled runs, still cannot change an Act.
do $$
declare
  p uuid := tests.post(tests.character(tests.account('replica'), 'Replica'), tests.thread());
  refused boolean := false;
begin
  perform set_config('session_replication_role', 'replica', true);
  begin update acts set payload = '{}' where id = p;
  exception when raise_exception then refused := true; end;
  perform set_config('session_replication_role', 'origin', true);
  if not refused then raise exception 'an Act was changed in replica mode'; end if;
end $$;

-- Every table in public has row-level security, so one that is later granted by mistake still answers nothing.
do $$
declare bad text;
begin
  select string_agg(c.relname, ', ' order by c.relname) into bad from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity;
  if bad is not null then raise exception 'tables in public without row-level security: %', bad; end if;
end $$;
