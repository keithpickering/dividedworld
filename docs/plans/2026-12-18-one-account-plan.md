Record, written 2026-12-18.

# One account per person: plan

Carries out `docs/plans/2026-12-18-one-account-design.md` (issue #1933). One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-18-one-account-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-18-one-account-acceptance`). The PR says `Closes #1933`.

Every task goes test first: the builder's own failing test, its red run, then the code. During a task, run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, and put the tail in
the PR. No deployed database, bucket or connector is touched; SQL runs against Postgres on localhost.

**Release order.** Two migrations and two new settings, both optional with the engine's defaults (design, section 10).
Functions that predate them never read them, and the new functions accept their absence, so one release.

**The layers.** Tasks 1 to 6 and 8 to 9 are engine and name no instance. Task 7 is Divided World's: its settings'
values and its code of conduct's eighth section.

**The world.** One screen is added, `/admin/links`, in the admin pages' plain style (the conduct design: "It doesn't
matter what that looks like"). The sign-up form gains a field no person sees. No player-facing screen changes.

**Ways out.** Design, section 9. Each is built in the task that adds its state: the limit's and the throwaway's
refusal words (Task 5), the variant email (Tasks 4 and 5), the flag's three actions and the known link's remove
(Task 8), and the migration's known links for collisions (Task 1).

**The masks.** Design, section 8. The answer's floor (`ANSWER_FLOOR_MS`) and its "same words for every address" hold
over every new path: Task 5's tests compare an address with a login and one without on each.

**#1494.** Its `register_attempts` and `register_attempt` (its migration 0484) are rebuilt here as Task 1's, keyed by
the fold. Nothing in #1494 is merged or copied by this build; the PR says that whichever of the two lands second takes
the checks out of its own code.

## Task 1. One address, one login: migration 0520

Model: sonnet

**Files:** `supabase/migrations/0520_one_address.sql` (new), `supabase/tests/0520-one-address.sql` (new, the builder's).
The header comment carries the design's sections 2 and 3 reasoning: the fold lives in SQL alone, the unique constraint
is the race guard, and why the address key is a plain digest and the IP key an HMAC.

Boundary: supabase/migrations/0520_one_address.sql

Spec:

```sql
-- The fold: lowercase and trim; the local part is cut at its first '+'; 'googlemail.com' becomes 'gmail.com';
-- for 'gmail.com' the local part's dots are dropped. The split is at the last '@'. Immutable.
fold_address(address text) returns text

-- One row per login whose fold is held: written by a trigger after insert, and after update of email, on auth.users.
-- `key` is encode(digest(fold_address(email), 'sha256'), 'hex'). Unique. A login whose fold is already held by
-- another login cannot be inserted: the trigger lets the unique violation stand, so Auth's insert fails.
table login_keys (login uuid primary key references auth.users (id) on delete cascade, key text not null unique)

-- A pair of accounts an admin knows to be linked and allowed. Stored once, with a < b.
table known_links (a uuid not null references accounts (id), b uuid not null references accounts (id),
  at timestamptz not null default now(), by uuid references accounts (id), primary key (a, b), check (a < b))

-- A flag. `b` is null for a door flag. `signal` is 'door', 'network' or 'votes'. `evidence` is an object.
table link_flags (id bigint generated always as identity primary key, a uuid not null references accounts (id),
  b uuid references accounts (id), signal text not null, evidence jsonb not null default '{}', at timestamptz not null default now())
-- A flag's close: one row, with how it closed ('dismissed', 'known' or 'acted') and who closed it.
table link_flag_closes (flag bigint primary key references link_flags (id), as_ text not null, by uuid references accounts (id), at timestamptz not null default now())

-- The door's hourly counter (PR #1494's, keyed by the fold): one row per key per request.
table register_attempts (key text not null, at timestamptz not null default now())

-- Count one request against its keys. `ip_key` may be null (no trusted header): nothing is counted, and true. The
-- address key is 'address:' || the login_keys digest of fold_address(address) || '|' || ip_key. Prunes rows older than
-- an hour first. False, and nothing recorded, where either key already holds its limit within the last hour: the IP key
-- `door.perIp` (default 10, asks from one IP), the address key `door.perAddress` (default 3, asks for one address from
-- one IP), read from the `door` setting. Else true, and a row for each key. One lock for each key, taken in sorted
-- order, so two at once cannot both pass a count under the limit.
register_attempt(ip_key text, address text) returns boolean

-- Which kind of address asked: 'same' where a login's email equals it (case-insensitively, trimmed); else 'variant'
-- where login_keys holds its fold's key (and then a door flag is raised on that login's account, if it has one and no
-- door flag on that account is open); else 'none'.
door_check(address text) returns text
```

- Grants: `fold_address` to nobody but the owner and `service_role`; `register_attempt` and `door_check` to
  `service_role` alone. `anon` and `authenticated` reach none of the five tables (row-level security on, every grant
  revoked) and none of these functions.
- Fold examples: `' Name+Alt@GMail.com '` → `name@gmail.com`; `'n.a.me@googlemail.com'` → `name@gmail.com`;
  `'first.last+x@example.org'` → `first.last@example.org`; `'a+b+c@x.io'` → `a@x.io`; `'q"x@y"@z.io'` splits at the
  last `@` → `q"x@y"@z.io` lowercased as is.
- Backfill: every login present when the migration runs gets its key, oldest `created_at` first. A login whose key is
  already held gets no row, and if both logins have accounts, a known link (`by` null) is recorded for the pair. The
  migration never fails on a collision.
- `register_attempt` with an IP key: the 11th call within the hour from one IP is false, whatever the addresses; the
  4th for one fold from one IP (`a+1@x.io`, `a+2@x.io`, `A@x.io`, `a+3@x.io`) is false, and another IP's ask for it
  passes. With no IP key every ask passes and leaves no row. A false leaves no row. A
  row older than an hour counts for nothing. A `door` setting with `perIp` 2 and `perAddress` 1 (written whole, every
  field present, as Task 2's `settings_held` requires) makes those limits 2 and 1. No `door` row: the defaults.
- `door_check`: for a login `name@gmail.com`, `'name@gmail.com'` and `'NAME@gmail.com'` are `'same'`;
  `'n.ame+x@googlemail.com'` is `'variant'` and raises one door flag on its account (`b` null, evidence `{}`); asking
  again while that flag is open raises none; after the flag is closed, the next variant raises a new one.
  `'other@gmail.com'` is `'none'`.
- A second login with a variant address, inserted into `auth.users` directly, fails with a unique violation and
  leaves no login.

Acceptance: `supabase/tests/0520-one-address.acceptance.sql`

**Added after the owner's answer on #2007 (commits b46ca963, c2f8dbc5).** A second person whose address folds into an
account's (a `+tag` at a provider that does not alias it) was held forever, with no way out. The migration gains
`address_allowances` and `address_allowance_uses`: an admin, acting on the holder's open door flag, records the one
exact address the newcomer replied from, lowercased and trimmed. `login_keys_hold` lets that address's login be made
(holding no key), and `door_check` answers it `'none'`, so a code is sent and no flag is raised; every other spelling is
still a variant. The allowance binds to the holder: it works only while the holder's login holds the fold. The
functions are Task 2's, and the screen is Task 8's.

**Added after the owner's answer on #2275 (2026-12-22, amendment 09).** The limit counts an address per IP, so another
IP's asks never hold the address's owner; with no IP key the address is not counted, and Auth's per-address interval and
the project's email cap (#2278) bound mail to one address. The edge logs an ask with no IP key, naming neither the
address nor the IP.

**Added after the owner's answer on #2014 (amendment 08).** A door flag may name a login that has no account yet: a login
that signed in and never opened its account still holds its key, and the newcomer's email promises an admin can act.
`link_flags.a` and `address_allowances.holder` reference `auth.users (id)` and not `accounts (id)` (the two ids are one
uuid), so `door_check` raises one open door flag for any holding login, under the same lock and the same `link_flags_door`
guard. The signals still read only accounts, so every other flag names an account. Nothing is updated when the account
opens: the account is read by that id at read time.

## Task 2. The network and vote-feeding signals, the admin reads, the alert: migration 0521

Model: sonnet

**Files:** `supabase/migrations/0521_link_signals.sql` (new), `supabase/tests/0521-link-signals.sql` (new). It widens
`mail_outbox`'s template check with `'linkFlags'` (the check is in `0341_conduct_mail.sql`; replace it by name). It
copies `settings_held` whole from its latest (find it: `grep -ln "function public.settings_held" supabase/migrations/*.sql | tail -1`)
and adds the `door` and `linkSignals` cases, holding Task 3's shapes; `supabase/tests/0079-settings-held.sql` gains
their poisons and goods (#1494's build met this).

Boundary: supabase/migrations/0521_link_signals.sql

Spec:

```sql
-- Sign-ins' networks: one row per sign-in, the account and the HMAC of its IP, made by the account function.
table sign_in_networks (account uuid not null references accounts (id), key text not null, at timestamptz not null default now())

-- A sign-in's network. Prunes rows older than `linkSignals.networkDays` (default 30) days. Records the row. For each
-- other account with a row of the same key in that window, a 'network' flag for the pair (a < b) is raised unless the
-- pair is a known link or already has an open network flag; its evidence is {"sign_ins": <rows of that key, both
-- accounts, in the window>, "days": <networkDays>}. A login with no account records nothing. Returns the flags raised.
note_network(login uuid, key text) returns integer

-- Vote-feeding over the `linkSignals.days` (default 14) days before `until`. A vote is a distinct (act, reactor_account)
-- in reactions with created_at in [until - days, until), on an Act whose character belongs to an account other than
-- the reactor's. For each reactor account A with at least `linkSignals.votes` (default 10) votes, and each author
-- account B that got at least `linkSignals.share` (default 0.5) of them, a 'votes' flag (a = A, b = B) is raised unless
-- {A, B} is a known link or (A, B) already has an open votes flag. Evidence: {"votes": <to B>, "of": <A's total>, "days": <days>}.
-- Returns the flags raised.
flag_vote_feeding(until timestamptz) returns integer

-- The links page, for an admin; null for anyone else.
-- {"flags": [...open flags, newest first, at most 200], "more": bool, "known": [...known links, newest first]}
-- A flag: {"id", "signal", "at", "evidence", "a": {"account", "characters": [names, oldest first]}, "b": same or null}
-- A known link: {"a": {...}, "b": {...}, "at"}
admin_links() returns jsonb

-- Close an open flag (admin only). as_ is 'dismissed', 'known' or 'acted'. 'known' needs b: it records the known link
-- and closes every open flag of the pair, of any signal. Refused (kayfabb.refusal) for a closed or missing flag, a
-- non-admin, or 'known' on a door flag.
close_link_flag(flag bigint, as_ text) returns void

-- Remove a known link (admin only), given in either order. Refused for a pair with none.
remove_known_link(a uuid, b uuid) returns void
```

- The alert: an `after insert` trigger on `link_flags` queues, for each account in `admins`, one `mail_outbox` row
  (`template 'linkFlags'`, facts `{}`), unless that admin already has a `linkFlags` row with no `sent` or `refused`
  attempt. Ten flags raised in one statement queue one row an admin.
- Grants: `note_network` and `flag_vote_feeding` to `service_role` alone; `admin_links`, `close_link_flag` and
  `remove_known_link` to `authenticated`, each checking `is_admin()`. A player reads none of the tables.
- Vote-feeding examples (votes 10, share 0.5, days 14): A reacts once each to 12 Acts, 7 of them by B's characters,
  within the window → one flag (A, B) with `{"votes": 7, "of": 12, "days": 14}`. A with 9 votes, all to B → none. A
  with 12 votes, 6 to B and 6 to C → two flags. Two reactions (two kinds) by A on one Act count one vote. Reactions
  before `until - 14 days` or at or after `until` count for nothing. A known link {A, B} → no flag. A second run over
  the same window raises nothing new while the flag is open. A `linkSignals` row (written whole) with `votes` 3,
  `share` 0.9 and `days` 2 changes each.
- Network examples: accounts X and Y each sign in once with key `k` → one flag (X, Y), evidence `sign_ins` 2. A third
  sign-in by X with `k` raises nothing while it is open. A row 31 days old is pruned and counts for nothing.

Acceptance: `supabase/tests/0521-link-signals.acceptance.sql`

**Added after the owner's answer on #2007.** The migration also holds `allow_door_address(flag, address)` (the address
must fold into the flag's account's key and be no login's address yet; it is recorded and the flag is closed as
`'known'`), `remove_address_allowance(allowance)` (refused once the allowance has been used), `admin_links`' list of
allowances not yet used, and `open_account` replaced whole, so that a login made from an allowed address opens its
account as a known link with the holder and writes the allowance's use. Granted to `authenticated`, each checking
`is_admin()` inside, like the other admin functions. Test: `supabase/tests/0521-door-allowance.sql`.

**Added after the owner's answer on #2014.** `admin_links` gives each flag `opened`, whether its account exists, and its
party then has no characters. `close_link_flag` refuses `known` and `acted` on a flag whose login has no account, in
plain words, and still dismisses it. `allow_door_address` works on it unchanged. `open_account` writes the allowance's
use when the newcomer's account opens and records the known link once both accounts exist: when the newcomer's opens if
the holder's does, and otherwise when the holder's opens. Both orders end with one known link.

## Task 3. The two settings

Model: haiku

**Files:** `engine/rules/types.ts` (`Settings` gains the two optional keys), `engine/rules/instance.ts` (their checks,
their defaults, and `SETTING_FIELDS` entries so a stray key is refused), `engine/rules/instance.test.ts`.

Boundary: engine/rules/instance.ts

Spec:

```ts
// engine/rules/types.ts, on Settings
readonly door?: { readonly ipHeader: string | null; readonly perIp: number; readonly perAddress: number; readonly minSeconds: number; readonly throwaway: boolean };
readonly linkSignals?: { readonly votes: number; readonly days: number; readonly share: number; readonly networkDays: number };

// engine/rules/instance.ts
export const DEFAULT_DOOR: Required<NonNullable<Settings['door']>>; // { ipHeader: null, perIp: 10, perAddress: 3, minSeconds: 2, throwaway: true }
export const DEFAULT_LINK_SIGNALS: Required<NonNullable<Settings['linkSignals']>>; // { votes: 10, days: 14, share: 0.5, networkDays: 30 }
/** The setting where it is given, the default where it is not. */
export function doorOf(settings: Settings): NonNullable<Settings['door']>;
export function linkSignalsOf(settings: Settings): NonNullable<Settings['linkSignals']>;
export function settingsProblems(settings: Settings): string[]; // as today, now also for the two keys
```

- `settingsProblems` names the key in each problem (`door`, `linkSignals`). Absent: no problem. Given, every field is
  required:
  - `ipHeader`: `null`, or a string matching `/^[a-z0-9-]{1,64}$/` (`'cf-connecting-ip'` passes; `'CF-Connecting-IP'`,
    `''` and `'x forwarded'` fail).
  - `perIp`, `perAddress`: whole, 1 to 1000. `minSeconds`: whole, 0 to 60. `throwaway`: boolean.
  - `votes`: whole, 1 to 10000. `days`, `networkDays`: whole, 1 to 365. `share`: a number above 0, at most 1.
  - A key the shape does not list (`door.extra`) is a problem.
- `doorOf({...s})` with no `door` deep-equals `DEFAULT_DOOR`; with one, it is that object. Likewise `linkSignalsOf`.

Acceptance: `engine/rules/instance.one-account.acceptance.test.ts`

## Task 4. The throwaway list, and the two emails

Model: sonnet

**Files:** `engine/rules/throwaway.ts` (new), `engine/rules/throwaway-domains.json` (new), `engine/rules/throwaway.test.ts`;
`tools/refresh-throwaway.mjs` (new) and `tools/test-refresh-throwaway.mjs` (new; its poison: a fetched list with a
domain in uppercase and a duplicate, which the tool must fold and dedupe, and a fetched list missing `gmail.com` from
its own allow list is fine but one that contains `gmail.com` must fail the refresh); `engine/mail/conduct.ts`
(`linkFlags`), `engine/mail/door.ts` (new), their tests; `engine/ui/tips/problems.ts` reads `CONDUCT_TEMPLATES` and
needs no change. The JSON is fetched by the tool from
`https://raw.githubusercontent.com/disposable-email-domains/disposable-email-domains/main/disposable_email_blocklist.conf`
(CC0); record its source and license where `LICENSING.md` says third-party data is recorded. The tool refuses to write
a list that contains any of `gmail.com`, `googlemail.com`, `outlook.com`, `hotmail.com`, `yahoo.com`, `icloud.com`,
`proton.me`, `protonmail.com`, `aol.com`, `gmx.com`.

Boundary: engine/rules/throwaway.ts, engine/mail/conduct.ts, engine/mail/door.ts

Spec:

```ts
// engine/rules/throwaway.ts
/** Whether the address's domain, or any domain it is a subdomain of, is on the list. Case-insensitive; trims. An address with no '@' is not. */
export function isThrowaway(address: string): boolean;

// engine/mail/conduct.ts
export const CONDUCT_TEMPLATES: readonly [...today's seven, 'linkFlags'];
// TEMPLATES.linkFlags has no slots. Its words, exactly:
//   subject 'New account-link flags'
//   preheader 'The account checks raised new flags for an admin to look at.'
//   heading 'New account-link flags'
//   paragraphs ['The account checks raised new flags. They are on the links page, /admin/links, with what each check saw.',
//               'Nothing has been done to any account. A flag is a hint for an admin to judge.']
//   note 'You get this because you are an admin here.'

// engine/mail/door.ts
export type DoorTemplate = 'variantAddress' | 'variantAddressNoReply';
/** The variant email, in the wording its template names. No slots: any fact given throws. */
export function renderDoorMail(template: DoorTemplate, facts?: Readonly<Record<string, unknown>>): Mail;
// Its words, exactly:
//   subject 'About signing in here'
//   preheader 'This address matches an account that already exists.'
//   heading 'This address already has an account'
//   paragraphs ['Someone asked to sign in or sign up with this address. It matches an account that already exists here: addresses that differ only by dots, capital letters or a +tag count as one address.',
//               'Sign in with the address you first used.',
//               'If you have never made an account here, reply to this email from this address and say you are a different person. An admin can let this address have a login of its own; then ask for a code again.']
//   note 'If you did not ask, you can ignore this email.'
// 'variantAddressNoReply' is sent where the instance has no admin address (Settings.conduct.adminAddress): the same subject,
// preheader, heading, first two paragraphs and note, and this third paragraph, which has no reply line:
//   'If you have never made an account here, this email has no reply address yet. Ask for a code again later; once the admins have set one, the email you get will say how to ask them for a login.'
```

(Amendment 07 to the acceptance test carries the third paragraph and the second wording: the owner's answers on #2007 and
#1981. #2007: the newcomer's way through is the links page's allowance, see Tasks 1, 2 and 8. #1981: with no admin address
the email is still sent, since the form said a code may be coming.)

- `isThrowaway`: `'x@mailinator.com'`, `'x@MAILINATOR.com'`, `' x@sub.mailinator.com '`, `'x@guerrillamail.com'` are
  true; `'x@gmail.com'`, `'x@outlook.com'`, `'x@proton.me'`, `'x@notmailinator.com'`, `'mailinator.com'` are false.
- `renderMail('linkFlags', {})` gives those words; `renderMail('linkFlags', {post: '/p'})` throws. The mail's blocks
  hold the paragraphs in order. `renderDoorMail('variantAddress')` gives its words; with `{address: 'a@b.c'}` it throws.
  Neither email contains an `@` in any block's text.

Acceptance: `engine/rules/throwaway.acceptance.test.ts`, `engine/mail/one-account-mail.acceptance.test.ts`

## Task 5. The account function: the door

Model: sonnet

**Files:** `supabase/functions/account/core.ts`, `supabase/functions/account/core.test.ts`,
`supabase/functions/account/index.ts` (the edge: reads the instance's settings with `withDatabaseSettings`
(`supabase/functions/_shared/settings.ts`) once per request, reads the IP from the header `doorOf(...).ipHeader` names,
builds `sendVariant` from the Resend mailer and reply-to address the `mail` function uses (find how
`supabase/functions/mail/index.ts` builds them; with no admin address `variantMail(null, ...)` still sends, in
`'variantAddressNoReply'`'s wording and with `replyTo: null`, which the mailer sends as no reply-to header), and passes `secret` as the HMAC key). The header comment gains the
door's order and why each step is where it is.

Boundary: supabase/functions/account/core.ts

Spec:

```ts
// supabase/functions/account/core.ts: runAccount's deps gain
{
  door?: NonNullable<Settings['door']>;          // DEFAULT_DOOR where absent
  ip?: string | null;                             // the trusted header's value; null or absent: none
  secret?: string;                                // the HMAC key for the IP; required where ip is given
  sendVariant?: (address: string) => Promise<void>; // sends renderDoorMail('variantAddress') to the address ('variantAddressNoReply' where the instance has no admin address)
}
// A requestCode request may carry `shownFor` (milliseconds the page was open) and `website` (the honeypot).
```

`requestCode`, in this order, each before the answer unless it says otherwise:

1. The address's shape, as today (400 `email`).
2. `website` is a non-empty string: the answer is exactly the ordinary one (202, `SENT_CODE`, no note) and there is no
   `later`. Nothing is counted.
3. `door.throwaway` and `isThrowaway(address)`: 400, field `email`, error exactly
   `'use an address you keep: this site does not take throwaway addresses'`. Nothing is counted.
4. `service.rpc('register_attempt', { ip_key, address })`, where `ip_key` is `'ip:' + hex(HMAC-SHA-256(secret, ip))`
   or null where there is no ip, and `address` is the address as given. False: 429, error exactly
   `'too many requests from here or for this address; try again within the hour'`.
5. The invite, as today, deciding `create`.
6. Where `create` is true and `shownFor` is missing, not a finite number, or below `door.minSeconds * 1000`: the
   ordinary 202 answer (with the invite's note as today) and no `later`.
7. The answer, as today. Its `later` first calls `service.rpc('door_check', { address })`. `'variant'`: it calls
   `sendVariant(address)` and does not call `auth.requestCode`. Otherwise `auth.requestCode` as today.

`verifyCode` and `verifyLink`: after a session is had (whether or not the account opened), where there is an ip,
`service.rpc('note_network', { login: session.user.id, key: <the same ip key> })`. A throw from it is logged and the
sign-in answer is unchanged.

- Every answer still waits for the floor (`ANSWER_FLOOR_MS`), the 429 and the throwaway refusal included.
- For a fake `door_check` that answers `'variant'` for one address and `'none'` for another, the two requests' status,
  body and floor are identical; only the `later` differs.
- `register_attempt` is called with the same `ip_key` for the same ip and secret, and a different one for a different
  ip; never with the raw ip.
- The sign-in form and the answer are the same whether or not the instance has an admin address; only the email's wording
  and its reply-to differ (#1981).
- A thrown `sendVariant` is caught inside `later` (the edge already catches a `later`'s throw; the core's must not
  throw past it either).

Acceptance: `supabase/functions/account/core.one-account.acceptance.test.ts`

## Task 6. The sign-in form: the honeypot and the time on the page

Model: sonnet

**Files:** `engine/ui/account/SignIn.tsx`, `engine/ui/account/SignIn.test.tsx`, `engine/ui/data/api.ts` (`requestCode`
gains an optional fourth argument), `engine/ui/data/fake.ts`, `web/src/data/supabase.ts` (sends both fields),
`engine/ui/account/account.css` (the field's hiding).

Boundary: engine/ui/account/SignIn.tsx, engine/ui/data/api.ts, engine/ui/data/fake.ts, engine/ui/test-world.tsx

Spec:

```ts
// engine/ui/data/api.ts, on the data interface
// `door` is a new optional argument after today's last (`conduct`), so callers that pass three or four are unchanged.
requestCode(email: string, invite: string | null, next: string | null, conduct?: number | null, door?: { readonly shownFor: number; readonly website: string }): Promise<...as today>;
// engine/ui/data/fake.ts records the last `door` it was given as `fake.lastDoor` (undefined until a call carries one).
```

- The form renders one more input, `name="kb_xq7"` (the owner's answer on #1980: a name autofill does not target; the door still carries it as `website`), inside an element with `aria-hidden="true"`; the input has
  `tabindex="-1"` and `autocomplete="off"`, and no label a screen reader reaches. It is not focusable by Tab.
- Asking for a code passes `door`: `shownFor` is the milliseconds since the form first rendered (a whole number, at
  least 0), and `website` is the hidden input's value (`''` when untouched).
- A test that advances fake timers by 5000 ms between render and submit sees `shownFor >= 5000`.
- Nothing else the form shows or says changes.

Acceptance: `engine/ui/account/SignIn.one-account.acceptance.test.tsx`

## Task 7. Divided World: its settings and its code of conduct

Model: inline

**Files:** `instances/divided-world/settings.ts` (`door: { ipHeader: 'cf-connecting-ip', perIp: 10, perAddress: 3,
minSeconds: 2, throwaway: true }`, `linkSignals: { votes: 10, days: 14, share: 0.5, networkDays: 30 }`, each with a
comment pointing to the design), `instances/divided-world/ui/conduct.ts` (version 2, and the section below appended
last), `supabase/tests/setup/fixtures.sql` only if a fixture must name the new settings (it need not: both are
optional), `instances/divided-world/settings.test.ts`.

The section, exactly: `{ key: 'oneAccount', title: 'One account per person.', text: 'You get {{setting:charactersPerPlayer}} characters; that\'s
your cover. Your characters can\'t react to each other, and a second account would just be a way around that.' }`.
The file's header comment says version 2 adds it (issue #1933).

Boundary: instances/divided-world/ui/conduct.ts, instances/divided-world/settings.ts

Spec:

- `conduct.version` is 2; its sections are the seven of version 1, unchanged and in order, then `oneAccount` as above.
- Divided World's settings pass `settingsProblems` and carry the two objects above.

Acceptance: `instances/divided-world/one-account.acceptance.test.ts`

## Task 8. The links page

Model: sonnet

**Files:** `engine/ui/admin/Links.tsx` (new), `engine/ui/admin/links.css` (new), `engine/ui/admin/Links.test.tsx`,
`engine/ui/admin/Links.board.stories.tsx`; `engine/ui/glass-routes.tsx` (`/admin/links`, by the `chunk` pattern that
`/admin/jobs` uses); `engine/ui/admin/AdminPages.tsx` (the link to it beside the others); `engine/ui/data/api.ts`,
`engine/ui/data/fake.ts`, `web/src/data/supabase.ts`; `tools/check-web-reads.mjs` if it lists the reads (#1494's build
met this). The account outcome form is new (see the Spec); read `engine/ui/admin/Reports.tsx` for the reports form's
look and reuse what it can.

Boundary: engine/ui/admin/Links.tsx, engine/ui/data/api.ts, engine/ui/data/fake.ts, engine/ui/test-world.tsx

Spec:

```ts
// engine/ui/data/api.ts
export interface LinkAccount { readonly account: Id; readonly characters: readonly string[] }
export interface LinkFlag {
  readonly id: number; readonly signal: 'door' | 'network' | 'votes'; readonly at: string;
  readonly evidence: Readonly<Record<string, number>>; readonly a: LinkAccount; readonly b: LinkAccount | null;
}
export interface KnownLink { readonly a: LinkAccount; readonly b: LinkAccount; readonly at: string }
export interface LinksPage { readonly flags: readonly LinkFlag[]; readonly more: boolean; readonly known: readonly KnownLink[] }
// on the data interface:
linksPage(): Promise<LinksPage | null>;                                  // admin_links
closeLinkFlag(flag: number, as: 'dismissed' | 'known' | 'acted'): Promise<Answer<null>>;
removeKnownLink(a: Id, b: Id): Promise<Answer<null>>;
// engine/ui/data/fake.ts: fake.setLinks(page: LinksPage | null) sets what linksPage answers; closeLinkFlag and
// removeKnownLink change it as the SQL would (a 'known' close moves the pair to `known` and drops all its open flags).

// engine/ui/admin/Links.tsx
export function LinksScreen(): JSX.Element;
```

- Heading `Account links`. A caller for whom `linksPage` is null sees exactly `This page is for admins.`.
- No open flags: `No open flags.`. Otherwise one `<li>` a flag, newest first as given, each with its sentence:
  - door: `A different spelling of this account's address asked for a code.`
  - network: `Signed in from the same network {sign_ins} times in {days} days.`
  - votes: `{votes} of {of} votes in {days} days went to the second account's characters.`
- Each account is shown by its characters' names joined by `, ` (or `No characters` for none), the first as
  `First account` and the second as `Second account`.
- A door flag (`b` null) shows no second account.
- Buttons, by accessible name: `Dismiss` (every flag), `Mark as known link` (only where `b` is not null), and
  `Act on first account` / `Act on second account` (the second only where `b` is not null), which open an outcome
  form for that account. No account-level outcome form exists today (`/admin/reports` decides through
  `decideReport`), so this task builds one over `api.decide({ account }, outcome, until, note)` with the outcomes
  `decide` takes for an account, plain like the reports form. Deciding there closes the flag as `'acted'`. Opening
  the form closes nothing.
- `Known links`: one `<li>` a link, its two accounts as above, and a `Remove` button. None: `No known links.`
- Pressing `Dismiss` calls `closeLinkFlag(id, 'dismissed')` and the flag leaves the list; `Mark as known link` calls
  it with `'known'` and the pair appears under `Known links`; `Remove` calls `removeKnownLink(a, b)`.

Acceptance: `engine/ui/admin/Links.acceptance.test.tsx`

**Added after the owner's answer on #2007.** A door flag also shows a labeled address field and an `Allow this address`
button (the form is named `Allow an address`), which calls `allow_door_address`; the flag closes as known. Under the
open flags, `Allowed addresses` lists the allowances not yet used, each with a `Remove`. This is the newcomer's step the
variant email names: they reply from the address they want, and an admin allows exactly that address.

**Added after the owner's answer on #1981.** While `Settings.conduct.adminAddress` is unset, every admin page's strip
says so (`engine/ui/admin/AdminPages.tsx`: "No admin address is set (Settings.conduct.adminAddress). Until it is,
moderation emails wait unsent, and the door's variant-address email goes out with no reply address: it tells a newcomer
to sign in with the address they first used, or to ask for a code again later."), because the client holds no settings
rows. The strip is not shown on the Reports page, which has its own notice. It reads `admin_address_set` (0521), one
boolean, rather than `reportsPage`, once per page, and a read that fails shows nothing.

**Added after the owner's answer on #2014.** A flag with `opened: false` reads "A login that has not opened its account
yet asked, in a different spelling of its address, for a code." with "No account and no characters yet." It offers
Dismiss and `Allow this address`; `Mark as known link` and the Act buttons are left out, with a line saying why. Once the
account opens the row reads as any door flag.

## Task 9. The settlement job runs the vote check; Auth's limits in the config

Model: inline

**Files:** `supabase/functions/settle/core.ts` (after each window `apply_settlement` applies, `db.rpc('flag_vote_feeding',
{ until: window.end })`; a throw is logged and never the settlement's failure, as the roster's is),
`supabase/functions/settle/core.test.ts`; `supabase/config.toml` (an `[auth.rate_limit]` block: `email_sent = 2`,
`sign_in_sign_ups = 30`, `token_verifications = 30`, `token_refresh = 150`, each with the comment that these are
Supabase's documented defaults written down so a push keeps them, and the header's sentence that rate limits are not
written here is removed). The PR asks the owner to compare these with the live project's dashboard.

Boundary: supabase/functions/settle/core.ts, supabase/functions/_shared/instance.ts

Spec:

- A run that applies two windows calls `flag_vote_feeding` twice, once with each window's end, each after that
  window's `apply_settlement`.
- A run with nothing to settle calls it not at all.
- A `flag_vote_feeding` that throws leaves the run's outcome what it would have been.

Acceptance: `supabase/functions/settle/vote-check.one-account.acceptance.test.ts`

## Review focus

- Logins that already exist: the backfill's order and its known links. A deployed instance's test accounts must fold
  without failing the migration, and no login may lose its ability to sign in.
- Auth's insert failing inside `later` on a unique violation: confirm on the local stack that Auth answers an error and
  writes no half login, and that nothing about it reaches the answer.
- The trigger on `auth.users`: it must not slow or break Auth's own updates (an email change to a variant of another
  login's address should fail plainly, not corrupt `login_keys`).
- The vote check's cost at a busy instance: one scan of the window's reactions by `reactions_created`, grouped; check
  the plan with `explain` on a seeded window of 100k reactions.
- The IP header: a client-set header is trusted only because the instance named it; the default is none.
- The answer's floor and words on every new refusal: compare an address with a login and one without, for the
  honeypot, the time check, the limit and the throwaway refusal.
- The alert's coalescing: a burst of flags across two settlement runs while the first alert is unsent must still be one
  email an admin.
- The variant email names no address; confirm in the rendered HTML as well as the blocks.
