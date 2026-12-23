Record, written 2026-12-18.

# One account per person: the door for open registration, and the signals that find a second account

A design session with the owner on issue #1933. Its question: nothing stops one person from holding several accounts,
and opening registration beyond invites would widen that. Divided World stays on `registrationMode: 'invite'` for now;
this design is the form registration should keep once it opens, and it applies under invites too. Each question was
put to the owner one at a time, with alternatives and a recommendation. The plan is
`docs/plans/2026-12-18-one-account-plan.md`.

## Where it stood

- Registration was always meant to open. The first design (`docs/plans/2026-10-28-kit-step-1-design.md`, section 1)
  says "Registration is open, so nobody who likes the idea is stopped", and the core loop
  (`docs/plans/2026-10-28-core-loop-design.md`) made the playtest invite-only "since the real moderation tools are not
  in this slice". Those tools are the conduct design (`docs/plans/2026-11-02-conduct-design.md`), built.
- The door was the invite (`supabase/migrations/0009_registration.sql`, `0020_admins_invites.sql`: three open invites a
  player, a week each) and a confirmed code. An invite is not tied to an address, so a player can spend one on their own
  second inbox.
- Nothing compared addresses. `supabase/functions/account/core.ts` trims an address and checks its shape. To Auth,
  `name+alt@gmail.com`, `n.ame@gmail.com` and `name@gmail.com` are three people.
- That also undid a ban. The conduct design's answer of 2026-11-12 says a banned address may not register again,
  "since a ban that a fresh sign-up undoes is not a ban"; a `+tag` was a fresh sign-up.
- Auth's own rate limits were not in the repository (`supabase/config.toml`'s header says so), so a `config push`
  resets them to the CLI's defaults.
- PR #1494 (the Fighter Application build, open) carries bot checks for registration: a honeypot, a minimum time on
  the page, and hourly limits by IP and by address in `register_attempts`, keyed by HMAC. Its design
  (`docs/plans/2026-12-05-fighter-application-design.md`, section 6) is where the owner chose "our own checks, no
  third-party service", with Turnstile open as an instance switch.

## 1. A second account is against the rules, enforced quietly

**Decided** (the owner, A): a second account breaks the code of conduct. Friction at the door makes one costly;
signals tell admins when one may exist; admins judge and act through the conduct tools. No player ever sees a sock
"proven". The owner: "There's no reason to have multiple accounts for non-testing purposes. We already allow 6
characters."

Why it matters to the game, in the owner's words: "Reactions are how you get aura, and you can't react to your own
characters. You can't just farm aura out of nowhere. So multiple accounts would just be kind of a free aura
generator." The settlement's one vote per player, the halving and "a player's characters cannot react to each other"
all count by account (`supabase/migrations/0002_reactions.sql`'s `reactor_account`), so each holds only while one
account is one person.

Weighed: the same, plus The System or a Mod Bot "catching" a suspected sock in character (B: fun, but it accuses
friends in public on evidence that is a private fact, against "A response never proves a private fact"); tolerating a
second account as more masks (C: nothing reliable to re-key the per-player rules to).

## 2. An address and its variants are one address

**Decided** (the owner, A): an address is folded to a key, and one key holds one login.

- **The fold.** Lowercase and trim; drop everything in the local part from the first `+`; `googlemail.com` is
  `gmail.com`; for `gmail.com`, drop the local part's dots. Every domain gets the `+` rule; only Gmail the dots. The
  fold lives in SQL alone (`fold_address`), so there is one fold and not two that must agree.
- **One key, one login.** A login's key is kept in `login_keys` under a unique constraint, written by a trigger as Auth
  writes the login. Two sign-ups racing past every check still cannot both make a login: the second insert fails inside
  Auth's request, which runs after the answer and is dropped as any refusal there is.
- **A variant asking for a code.** The screen says what every request sees. In the slot after the answer where Auth
  would be asked, the address that asked is sent a plain email instead, and no login is made. A banned account's
  variants get the same email, so a `+tag` no longer undoes a ban; the original address meets the existing bar.
- **What the email says.** That this address matches an account that already exists here, that addresses differing
  only by dots, capitals or a `+tag` count as one, to sign in with the address first used, and that someone who never
  made an account here can reply and an admin will sort it out.
  - *Changed after the owner's first confirmation, and confirmed by the owner* ("leave the address out of the email"):
    the first wording named the
    original address ("sign in with `name@gmail.com`"). On Gmail every variant is the same inbox, but the `+` rule
    applies to every domain, and a provider that does not alias `+` could deliver a variant to a different person.
    Naming the original would then tell that person an address has an account, so the email names none.

Weighed: signing a variant into the existing account (B: one account answering to many addresses blurs which address
conduct mail and the ban rule follow); refusing on screen (C: proves an address has an account, against the masks).

## 3. The door

**Decided** (the owner, A): #1494's own checks, taken into the engine's sign-up path so they hold with or without the
Fighter Application, plus a throwaway-domain list. No third-party service.

- **A honeypot field** that people never see and a bot fills. A request with it filled is answered as any request is,
  and nothing is sent.
- **A minimum time on the page** before a request that may make a login, measured as how long the page was open
  (`shownFor`, from #1494: a skewed device clock cannot lock anyone out). One that comes too soon is answered as any
  request is, and nothing is sent; "ask again" (the answer's own words) is the way out.
- **Hourly limits** of 10 requests per IP and 3 for one folded address from one IP (#1494's numbers), counted before
  anything else is judged. The address key is the fold's with the IP's, so `+1`, `+2`, `+3` from one IP share three. The
  refusal is the same words for every address and says when to try again.
  - *Added after the owner's answer on #2275 (2026-12-22)*: the limit counts an address per IP, so another IP's asks
    never hold the address's owner; with no IP key the address is not counted, and Auth's per-address interval and the
    project's email cap (#2278) bound mail to one address.
- **The IP header the instance trusts** is a setting (#1494's open question 1). A self-hosted instance without
  Cloudflare names its own proxy's header, or none, and then nothing is counted and the miss is logged. Divided World names
  `cf-connecting-ip`.
- **Throwaway domains are refused**, from a list in the engine that a tool refreshes from the public
  disposable-email-domains list (CC0). The refusal says to use an address you keep. It depends on the domain alone, so
  it says nothing of any account. An instance can switch the list off.
- **Auth's own rate limits** are written into `supabase/config.toml`, so a push carries them.
- **Turnstile** stays open, an instance switch to build if spam arrives. Nothing is built for it now.

IP addresses are never stored as written: each is an HMAC under the service key, as #1494 keyed them, since the space
of IP addresses is small enough to search. A folded address is stored as a plain SHA-256 digest: `auth.users` holds the
address itself beside it, so a key would hide nothing.

Weighed: the same without the domain list (B); Turnstile on by default (C: reverses the owner's Fighter Application
answer).

**#1494** stays open, for its own session. Its checks now live here; whichever of the two lands second takes them out
of its own code (Open, below).

## 4. No probation

**Decided** (the owner, A): a new account plays as any other. A probation that weighs a new account's votes less would
weaken every honest newcomer to slow a rare cheater, and the settled sums would show that a character's reactors were
new, a private fact outside the scoring exception. Open, to revisit if admins start finding socks.

## 5. The signals, and how admins hear of them

**Decided** (the owner, A, and email): three signals raise flags that only admins read; nothing acts on a flag by
itself. The owner: "This ultimately is a conduct violation, so there's no reason it should use a different system."

- **The door.** A variant asking for a code raises a flag on the account its key belongs to. One open door flag an
  account at a time.
- **The network.** Each successful sign-in writes the HMAC of the request's IP (under the trusted header) against the
  account, kept 30 days (`linkSignals.networkDays`). Two accounts sharing one in that window raise a flag for the pair.
  Housemates and shared Wi-Fi are the false alarms, and the known-link mark is their way out.
- **Vote-feeding.** After each settlement, in the settlement job, a check reads the votes of the last 14 days
  (`linkSignals.days`): for each account that gave at least 10 (`linkSignals.votes`), a pair is flagged where at least
  half (`linkSignals.share`) went to one other account's characters. A vote is one account's reactions on one Act, as
  the shared vote counts it. The check reads only the reactions in its window, by `reactions_created`, so it grows with
  the votes given, not with every Act.
- **Known links.** An admin marks a pair as known (a test account beside its owner's, housemates), and no new flag is
  raised for it. An admin can remove the mark. Accounts whose addresses already fold together when the migration runs
  get a known link from the migration, so the owner's test accounts do not fail it.
- **The alert.** A new flag queues one email to each admin through the conduct outbox
  (`supabase/migrations/0341_conduct_mail.sql`), which already retries and shows failed sends. An admin with an alert
  still unsent gets no second one, so a run's flags are one email.
- **The screen.** `/admin/links`, plain as the other admin pages (the conduct design: "It doesn't matter what that
  looks like"). The open flags, newest first, each with its two accounts, their characters, and what the signal saw, in
  a plain sentence. Its actions: dismiss, mark the pair as known, or act on either account with the existing outcome
  form (`decide`). The known links are listed beneath, each with a remove.

Weighed: the door and the network only (B: misses a careful sock on another network, and vote-feeding is the harm
itself); adding "never online together" (C: noisy, costly at a busy instance's scale, and the detective work the clues
design gives to players). An in-app badge for the alert: an admin who is not on the admin pages would not see it.

## 6. The code of conduct says it

**Decided** (the owner, A): Divided World's code (`instances/divided-world/ui/conduct.ts`) gains an eighth section, and
becomes version 2. Every account accepts it at its next sign-in, by the path that exists.

> **One account per person.** You get six characters; that's your cover. Your characters can't react to each other,
> and a second account would just be a way around that.

The owner cut a clause ("even one you never use") as detail a player would not otherwise think about, and asked that
the text say why. Test accounts are not named in the code; an admin's known link covers them.

Weighed: no known-link mark, each flag dismissed by hand (B: housemates flagged again every 30 days); naming test
accounts in the code every player reads (C).

## 7. The layers

The engine holds the fold, the door's checks, the throwaway list and its tool, the signals and their tables, the admin
screen, the two emails' mechanism and default words, and the shapes of the two new settings. Divided World holds the
code's eighth section, the settings' values, and its words for the two emails where it overrides them. Nothing in the
engine names an instance.

## 8. The masks

- A code request's answer, status and time are the same for every address: the variant path runs after the answer, in
  the slot Auth's request used.
- The variant email goes only to the address that asked, and names no other.
- A limit's refusal counts by keys, never by account, and reads the same for an address with a login as for one without.
- A throwaway refusal reads the domain alone.
- Flags, network keys, known links and login keys are readable only through admin functions; no payload, Realtime
  event or log line a player sees is computed from them.
- The vote-feeding check reads who reacted and who owns what, inside the settlement job, which the scoring exception
  already allows to, and shows nothing to any player.
- Noting a sign-in's network runs inside the floored answer and changes nothing in it.

## 9. Ways out

| State | Way out |
|---|---|
| A second person whose address folds into an account | The variant email: reply, and an admin makes their login and marks the pair known |
| A request refused by a limit | The refusal says to try again within the hour |
| A throwaway domain refused | The refusal says to use an address you keep |
| A request dropped by the honeypot or the minimum time | The answer's own "ask again" |
| An open flag | An admin dismisses it, marks the pair known, or acts with the outcome form |
| A known link | An admin removes it |
| A login the migration left without a key (its address folds into an older login's) | It signs in as before; the pair is a known link |

## 10. Settings

Two settings, each optional with the engine's defaults, so the two-release rule
(`docs/plans/2026-11-27-release-order-design.md`) does not bite: functions that predate them never read them, and the
new functions accept their absence.

- `door`: `{ ipHeader, perIp, perAddress, minSeconds, throwaway }`. Defaults `null`, 10, 3, 2, `true`. `perIp` is asks
  from one IP, an hour; `perAddress` is asks for one address from one IP, an hour. Divided World
  sets `ipHeader: 'cf-connecting-ip'`.
- `linkSignals`: `{ votes, days, share, networkDays }`. Defaults 10, 14, 0.5, 30.

## Open

- **Probation** for new accounts (section 4).
- **Turnstile**, as an instance switch, if spam arrives.
- **Never online together** as a fourth signal.
- **When Divided World opens.** A one-line settings change, the owner's to make.
- **#1494.** Its bot checks are built here. Whichever lands second takes them out of its own code; its form, placement
  and bios are its own session's.
