Record, written 2026-12-06.

# Private messages: plan

Carries out `docs/plans/2026-12-06-private-messages-design.md` (cited as §N). Tasks 1 to 10 are one PR from `main`, the
engine's with Divided World's seed for the new setting, in the first release. Task 11 is a second, later PR, Divided
World's (§12).

**Migrations.** Each migration copies a function it replaces from the newest migration that defines it, found with
grep, never from a file named here, and takes the next free number at build time. SQL tests are
`supabase/tests/NNNN-name.sql`. Line numbers are not given; a build reads each function by name.

**Testing.** Every task goes test first: write the failing test, record its red run, then the code. During a task, run
only the changed code's tests. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in
the PR. No deployed database, bucket or connector is touched. SQL is tested against Postgres on localhost. No paid model
call is made.

**The layers.** Tasks 1 to 10 are the engine's: it names no instance, and every word a player reads is a default an
instance may replace through `InstanceUi.copy` (`engine/ui/types.ts`). Task 11 is Divided World's.

**The masks** (§9), held by every task:

- No API role (`anon`, `authenticated`) has any privilege on a `pm_` table. Every read and write is a `security definer`
  function that takes `through`, the character the caller acts through, and checks with the existing `plays` check that
  the caller plays it.
- "Not found" is one answer for a conversation that does not exist and for one `through` is not in now.
- No refusal and no answer reads who owns a character other than `through`.
- A read marks `through` alone.
- Broadcasts go through `broadcast_later` (the outbox, `supabase/migrations/0061_account_channel.sql`), one per
  participating character, to `account:<owner>` for each owned participant, after the answer.

**Ways out** (§11): Leave, Ignore, messages off, and refusal at Send naming who cannot receive. Each is built in the task
that adds the state it leads out of.

## Task 1. The tables and their guards

Model: sonnet

**Files:** a new migration `supabase/migrations/NNNN_private_messages.sql`; `supabase/tests/NNNN-private-messages.sql`;
`engine/rules/instance.ts` and `engine/rules/settings-held.test.ts` for the setting.

**The tables** (§1, §3, §10):

- `pm_conversations (id uuid pk, subject text not null, started_by uuid not null references characters, created_at,
  next_seq integer not null default 1, last_at timestamptz not null)`. The subject is checked non-blank, as
  `threads.title` is; its length is `titleMaxLength`, held by the writer. `next_seq` and `last_at` are counters, updated
  by the triggers below and by nothing else.
- `pm_messages (id uuid pk, conversation uuid not null references pm_conversations, character uuid references
  characters, kind text not null check (kind in ('message', 'edit', 'join', 'leave', 'poll', 'ballot', 'poll_close')),
  target uuid references pm_messages, payload jsonb not null default '{}' (an object), seq integer, created_at)`, with
  `unique (conversation, seq)`. `seq` is taken for `message`, `join` and `leave` (each a place in the conversation) and
  null for the rest, as `acts_take_seq` does for an edit. `character` is null only for an admin's `poll_close`.
  Payloads: `message` `{body}`; `edit` `{body}`; `join` `{character, by}` (who joined, and who added it; at the start the
  starter's own join has `by` equal to itself); `leave` `{}`; `poll`, `ballot`, `poll_close` as
  `supabase/migrations/0395_polls.sql` has them.
- Triggers on `pm_messages`, modelled on `acts_well_formed`, `acts_take_seq` and `acts_append_only` (0001, each from its
  newest definition): no update, delete or truncate, in replica mode too (`enable always`); the seq from the
  conversation's counter, which also moves `last_at` for a `message`; an edit is of its own author's `message`, in its
  conversation; a ballot and a close point at a `poll` in the same conversation; a `poll` points at a `message` by the
  same character.
- `pm_members (conversation, character, joined_seq, left_seq null)`, primary key `(conversation, character)`, kept by a
  trigger on `join` and `leave` rows: a join inserts or reopens the row (`left_seq` back to null), a leave sets
  `left_seq`. A member now is `left_seq is null`. Index `(character, conversation)` where `left_seq is null`, for the
  inbox.
- `pm_reads (conversation, character, seq, at)`, primary key `(conversation, character)`: the mask's read mark, a state
  row overwritten by that mask's reads only.
- `pm_poll_latest_ballots`, as `poll_latest_ballots` (0395, section 3).
- `pm_ignores (character, ignored, at)`, primary key `(character, ignored)`, and `pm_closed (character pk, at)`: the
  mask's own choices, rows a mask adds and removes. These are preferences, not Acts.
- `revoke all` on every table from `public, anon, authenticated`.

**The setting:** `pmParticipantsMax`, a whole number from 2 to 50, held in `settings_held` (copied whole from its newest
definition) and in `engine/rules/instance.ts`'s rule, with `settings-held.test.ts` holding the two alike. Divided World's
seed (`instances/divided-world/settings.ts`) gains `pmParticipantsMax: 8` in this PR: a new key is a field the old functions drop
and the new ones need, and a release writes its seed before its functions deploy
(`docs/plans/2026-11-27-release-order-design.md`), so it lands in one release. This is the one instance file the first
PR touches.

**Tests first:** a second update of a message, a delete and a truncate each refused; seq taken in order by two messages
and a join; an edit of another character's message refused; a ballot on a poll of another conversation refused;
`pm_members` after start, add, leave and add again; a `select` on each table as `authenticated` refused.

## Task 2. The writers

Model: sonnet

**Files:** the same migration's second half, or the next; `supabase/tests/NNNN-pm-writes.sql`;
`engine/rules/actions.ts` and `engine/rules/actions.test.ts`; `supabase/tests/0011-actions.sql` beside each refusal
`decide()` makes.

**Functions** (`security definer`, granted to `authenticated`, each taking `through`):

- `pm_start(through, subject, recipients uuid[], body, poll jsonb default null) returns jsonb`: writes the conversation,
  a `join` for the starter and for each recipient (in the order given, duplicates and `through` itself refused as one
  refusal, "each name once"), then the first `message` (and its `poll` if given, through the poll checks Task 4 adds).
  Returns the conversation's id and the message as the reads show it.
- `pm_send(through, conversation, body, quote uuid default null, poll jsonb default null)`.
- `pm_edit(through, message, body)`.
- `pm_add(through, conversation, character)`.
- `pm_leave(through, conversation)`.
- `pm_ignore(through, character)`, `pm_unignore(through, character)`, `pm_set_open(through, open boolean)`.

**Refusals**, raised with the `kayfabb.refusal` hint, each read only from public facts and the target's own choice:

- `through` not played by the caller, or not debuted: as `post` refuses.
- Not a member now (or no such conversation): "not found", the same words for both.
- The cap: "a conversation holds at most N characters", counting members now plus those named.
- A target that is retired, not debuted, or does not exist: as a mention's target is read (public facts).
- A target that has `through` in `pm_ignores`, or is in `pm_closed`: "<Name> isn't accepting messages from you". One
  refusal names every such target at once, so the client can show them all (§8).
- A target or a sender that is a Mod Bot, for `pm_start` and `pm_add` from a player: "Moderators don't take private
  messages" (§4).
- Body and subject lengths: the post's and the title's settings, as `post` holds them.
- A quote naming a message of another conversation, or an edit, is refused as a quote of an edit is.

**Broadcasts:** on each `message`, `join` and `leave`, one `broadcast_later('account:' || owner, 'message',
{conversation, seq, character})` per member's character now with an owner, the sender's own account included. Nothing
in the payload is the message's text.

**`decide()`:** new action names `pmStart`, `pmSend`, `pmEdit`, `pmAdd`, `pmLeave`, `pmIgnore`, `pmUnignore`, `pmSetOpen`
in `ACTIONS`, each checking shape and lengths in TypeScript and naming its SQL function, written as the player (not
`asService`).

**Tests first:** each refusal above; inviting the caller's own other mask answered as a stranger is (same answer shape,
no refusal); a start with two targets that ignore the caller names both; a leave and then a send refused as "not found";
broadcasts queued per member character, none for a staff character.

## Task 3. The reads and the alert

Model: sonnet

**Files:** a migration; `supabase/tests/NNNN-pm-reads.sql`; `engine/rules/alerts.ts` and its test;
`engine/ui/alerts/toast-kinds.ts`; `engine/ui/alerts/words.ts`.

**Functions** (`security definer`, granted to `authenticated`):

- `pm_inbox(through, folder text, page integer)`: `folder` is `inbox` (conversations `through` is a member of now) or
  `sent` (those it started and is a member of now), newest `last_at` first, paged by the board's page size. Each row:
  id, subject, members now (names and ids as `characters_public` shows them), last message's time and author, and
  whether it is unread for `through` (its newest `message` seq above `through`'s read mark, written by a character the
  caller does not play).
- `pm_page(through, conversation, page integer, seq integer default null)`: the conversation's rows in seq order (each
  message's current body after its latest edit, as `acts_public` does for a post; join and leave as lines; polls and
  counts as `poll_counts` does), its members with each one's read mark (§7, receipts), and paging as `thread_page`
  answers it. It upserts `pm_reads` for `through` alone to the page's highest seq, never lowering it. A version hidden by
  a conduct decision (Task 6) shows the hidden note, as on a post.
- `pm_unread(through) returns integer`: conversations unread for `through`, for the banner's count.
- `pm_history(through, message)`: a message's versions, as a post's History.
- `my_pm_settings(through)`: the mask's `pm_closed` and its ignore list.

**The alert** (§7): `message` joins `DERIVED_KINDS`. `my_alerts` and `my_alerts_unread` (each from its newest
definition) gain one derived row per (conversation, character the caller plays) that is unread, as `followed` is
derived from `thread_reads`, excluding conversations whose unread messages are all by the caller's own characters. The
row names the conversation and the character, and the alert's words are the default "New private message for
{character}" in `engine/ui/alerts/words.ts`. The checks and functions a new kind passes through (the toasts check,
`set_preferences`, `settings_held`) accept `message`, each redefined whole as the `mention` migration did
(`supabase/migrations/0480_mentions.sql`, its header's item 2). `TOAST_DEFAULTS` has `message` off; the instance turns it
on in Task 11.

**Tests first:** a page read through A marks A and not the caller's B in the same conversation; a page through a mask
not a member is "not found", alike for a made-up id; `pm_unread` falls to 0 after the page is read; a message by the
caller's own other mask leaves `pm_unread` and the alert unmoved; `settings-held` holds the toasts check and
`ALERT_KINDS` alike.

## Task 4. Polls in a conversation

Model: sonnet

**Files:** a migration; `supabase/tests/NNNN-pm-polls.sql`; `engine/rules/polls.ts` read, not changed.

`pm_poll_written` (internal: `poll_written`'s checks from 0395, against the same settings, `pollOptionsMax` and the
rest), `pm_cast_ballot(through, poll, picks)`, `pm_close_poll(through, poll)`, and
`pm_poll_counts` read by `pm_page`. One ballot per character, counted as `poll_counts` counts: a character's latest
ballot before the poll's end. A member now may cast; a character that left keeps its counted ballot and is refused a new
one as "not found". A secret poll's ballots name no character in `pm_page`; the caller's own ballots come back as
`my_ballots` gives them.

**Tests first:** a ballot after leaving refused; a ballot by a member added after the poll counted; a secret poll's
page names no voter; counts equal characters, never players (two masks of one account, two counts).

## Task 5. The Mod Bot's writers

Model: sonnet

**Files:** a migration; `supabase/tests/NNNN-pm-staff.sql`.

`pm_start_as_staff(bot, subject, recipient, body)` and `pm_send_as_staff(bot, conversation, body)`, executable by
`service_role` only (revoked from every API role), each refusing a `bot` that is not a Mod Bot on staff now (`staff_kind
= 'bot'`, on staff as 0043's roster reads it). They ignore `pm_ignores` and `pm_closed` (§3). They write rows as Task 2's
writers do and queue the same broadcasts. No caller is added (§4): the header names the later design that adds one.

**Tests first:** each refused as `authenticated`; a non-bot `bot` refused; a recipient who has messages off still
receives.

## Task 6. Reporting a message to admins

Model: sonnet

**Files:** a migration; `supabase/tests/NNNN-pm-conduct.sql`; `engine/ui/conduct/`; the admin screen that reads
`admin_reports` (`engine/ui/admin/`).

- `conduct_reports` gains `version_message uuid references pm_messages`, with `version_act` made nullable and a check
  that exactly one is set; `conduct_decisions` the same for its `version_act` and `post` (a `message_root` for the
  message a version belongs to, written by its trigger as `post` is).
- `report_message(through, version, section, note)`: `through` a member now, `version` a `message` or `edit` of its
  conversation. The same limits as `report_post`.
- `pm_report_opens (report, admin, at)`: written by `admin_report_conversation(report)`, the admin-only read that returns
  the conversation's rows created at or before the report's `at`, with true authors, as the conduct admin screen shows a
  post's. No other admin read of a `pm_` table exists.
- A hide decision on a message version is read by `pm_page` and `pm_history` as a post's is (`my_hidden_version`'s
  pattern for the author's own view).
- The glass layer over a message offers Report to admins, as over a post (`docs/plans/2026-11-02-conduct-design.md`,
  section 1).

**Tests first:** a report by a non-member refused as "not found"; the admin's read holds nothing after the report's
time; the open is recorded; no API role but the admin's function reads the conversation; a hidden version shows the
note to the other members and the words to its author.

## Task 7. The client's API and the fake

Model: sonnet

**Files:** `engine/ui/data/api.ts` (`KayfaApi`), `web/src/data/supabase.ts`, `engine/ui/data/fake.ts` and
`engine/ui/data/fake.test.tsx`.

Methods for every function of Tasks 2 to 6 a player calls, each typed (`Conversation`, `ConversationRow`,
`PmMessage`, `PmPage`), each answer read from the RPC's JSON as the file's other readers are. A live `message` event on
the account channel refreshes `pm_unread` and the alerts' count (`engine/ui/alerts/useAlertFeed.ts`'s pattern). The fake
holds the same rules for the stories and the UI tests: per-mask reads, "not found" alike, the cap, ignores.

**Tests first:** the fake's refusals match Task 2's words, held by one table of sentences as `polls.test.ts` holds
`poll_written`'s.

## Task 8. The screens

Model: sonnet

**Files:** a new `engine/ui/messages/` (`Inbox.tsx`, `Conversation.tsx`, `Compose.tsx`, `Members.tsx`,
`messages.css`, stories and tests); `engine/ui/routes.tsx` and `web/src/App.tsx` for the routes;
`engine/ui/frame/Frame.tsx` for the banner's Messages; `engine/ui/postbit/Postbit.tsx` for the PM button;
`engine/ui/profile/` for Send a private message; `engine/ui/presence/` so the Messages pages poll as the index.

The brief, from impeccable's `shape` with the owner, whole:

1. **Who it's for.** A player acting through one mask, on a phone in bed or at a desk, reading and plotting privately.
   This is an Operate screen: someone who has used a 2003 board should know the inbox at a glance, and the craft shows
   in exact detail, not decoration.
2. **What success looks like.** You can see in a second which conversations have something new for this mask, open one,
   and read it like a thread. You can reply, add someone or leave without searching for the button. Who has read what
   is visible to everyone in the conversation. Nothing on these screens names a mechanic: no Aura, no class, no cards.
3. **The direction.** An extension of the board that already exists, not a new look, built from the incumbent parts:
   the board's thread-list table (folding into cards at 40em and under, as `engine/ui/board/board.css` does), the
   thread's postbit, the composer and the poll form. Each screen leads with one thing: the Inbox with the unread envelope
   and the subject; the Conversation with the participant box, because it holds the drama (who is in it, who has read
   it, Add and Leave); Compose with the To: line.
4. **Scope.** Inbox, Sent Items, Conversation and Compose, plus the PM button on the postbit, the button on the profile,
   and the count in the banner. Not here: the glass's parts (Task 9) and the conduct layer's Report (Task 6). To avoid:
   chat bubbles, a quota bar, an arrival popup, and anything neon or any glass element inside these screens.
5. **States and ranges.** 0 conversations (an empty Inbox: one plain line in the board's voice, with Compose beside
   it); typically 5 to 30; hundreds on a busy instance, paged as a board is. 2 to `pmParticipantsMax` participants;
   names wrap and are never cut. Subjects up to the title limit, wrapping. The added and left lines between messages, in
   a board notice's small type. A conversation the mask has left is gone from its lists, and its URL gives the board's
   not-found. Refusal at Send: an inline line above To:, the draft kept. Loading and errors: the board's own.
6. **Interaction and layout.** Unread rows have the envelope and a bold subject, never color alone. Receipts are plain
   text in the participant box ("read Dec 6, 9:20 PM", "not yet read"). Add someone uses To:'s picker. Leave asks in a
   plain board dialog, since coming back needs someone to add you. A conversation pages and links as a thread does
   (`#m-N`). On a phone the participant box folds to one line ("4 people · 2 read the latest") and opens on press.
7. **Constraints.** The forum's full accessibility: keyboard, focus, labels, contrast; every list a real table; every
   envelope with a text alternative. The engine draws, the instance supplies words through `InstanceUi.copy` and its
   theme. A builder invents no word a player reads and no state.

**Details the brief leaves to the code:**

- The To: picker and Add someone use `api.suggest` (`KayfaApi.suggest`) for characters, as the mention list does
  (`engine/ui/composer/useMention.ts`), and never filter by who has ignored the caller (§8).
- The composer is `engine/ui/composer/Composer.tsx` with the poll option, and without the card, framing and reaction
  parts a thread's composer carries.
- A message is drawn by the postbit with no reaction bar, no card plays and no spin; Quote quotes within the
  conversation.
- The banner's Messages shows only signed in with a mask, and the count is `pm_unread` of that mask.
- Words a player reads (folder names, the empty line, the lines between messages, the refusals' client side, the Leave
  dialog) pass `specs/player-copy.md` and are defaults in `InstanceUi.copy`, in character and in the board's voice.

**Tests first:** a story for each state in 5; the axe and contrast checks the build runs over stories; the Inbox's
unread marked in text; the PM button absent for the mask acted through and present for the player's other mask; a
refusal keeps the draft and the other names.

## Task 9. The glass: switches, the alert, the privacy sentence

Model: sonnet

**Files:** `engine/ui/characters/Characters.tsx` and its tests (the mask's "Accept private messages" switch and its
ignore list, with Unignore on each name); `engine/ui/alerts/Alerts.tsx` and `AlertIcon.tsx` (the `message` alert, which
opens the conversation through its character); the Settings page and the code of conduct page for §8's sentence.

The switch and the list are plain, out of character, in the glass's look. Following a `message` alert switches the
acting mask to the alert's character and opens the conversation. §8's sentence is written exactly as the design gives
it.

**Tests first:** the switch writes `pm_set_open` for its own mask only; an ignored name can be removed; the alert names
the character and leads to its conversation.

## Task 10. Export, and the end-to-end proof

Model: haiku

**Files:** `supabase/tests/e2e/0003-export.ts` and its fixture; a new `supabase/tests/e2e/NNNN-private-messages.ts`.

Add a conversation of three characters (two of one account) with a message, an edit, a join, a leave, a poll with a
secret ballot and a read mark, an ignore and a closed mask, to the export fixture; add each `pm_` table to `HELD`. The
round trip comes back the same. The end-to-end file starts a conversation as one player, reads it as another, leaves,
and is refused on a send, against Postgres on localhost.

**Tests first:** each `pm_` table added to `HELD` before its fixture rows exist (red: the table is empty).

## Task 11. Divided World toasts messages (a later release)

Model: inline

**Files:** `instances/divided-world/settings.ts` (`toastDefaults` gains `'message'`) and
`instances/divided-world/settings.test.ts` (its sorted list gains it).

The second PR, after the first release has deployed the functions that accept `message` (§12).

## Review focus

- **A mask slipping through a sibling.** Any path where acting through A reads, marks, counts or refuses differently
  because the caller's B is in the conversation: `pm_page`, `pm_unread`, the derived alert, receipts, and the refusals
  of a start or an add naming the caller's own mask.
- **A private word reaching a public reader.** Any view, digest, search, feed, profile count, System read or `acts_public`
  path that could name a `pm_` table; a quote id resolved outside its conversation; a broadcast payload carrying text.
- **The admin's read.** That it stops at the report's time, records the open, and is the only admin path to a `pm_`
  table.
- **A busy instance.** `pm_inbox` and `pm_unread` per mask read through `pm_members`' index, not the messages; the
  derived alert costs the caller's masks' memberships, not the instance's conversations; broadcasts per message grow with
  members (at most `pmParticipantsMax`).
- **Releases.** That `message` toasts only after the release that accepts it, and that no function of the first
  release refuses a settings row written by the second.
- **Existing data.** That `conduct_reports.version_act` made nullable leaves every existing report and decision reading
  as before, and every existing reader of it handles a null.
