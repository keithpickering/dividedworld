Record, written 2027-01-02.

# The door without its bot trap, and a limit on its own emails: design

Two changes to the sign-in and registration door, both settled by the owner on January 2, 2027 ("Yep, restart both, and
remove the bot trap thanks"): #3103 and #3018. The plan is `docs/plans/2027-01-02-door-trap-and-email-limit-plan.md`.

## 1. The trap goes (#3103)

Sign in and the application each hold a field no person can see. A request that carries a value from it is told a code is on
its way, and nothing is sent, counted, saved or logged. On January 1 that happened to a real person. The field, its styles,
its place in the client's interface and the server's check all go.

**Weighed:** keeping the trap but making it survivable, with an answer that says so and a count an admin can see. The owner
chose removal.

**A page already open.** A page loaded before the hotfix may still send the field. The function stops reading it, so that
request is treated exactly as one without it, whatever the field holds.

**The hotfix (#3104)** stopped the live client from sending what the field holds. It has done its work and nothing of it is
undone: the request the client sends is the same as today. Its comments go, since there is nothing left to hold back, and
its test stays as a check of exactly what the client sends.

### What still stands in a bot's way

Read from `supabase/functions/account/core.ts`, in the order a request meets them. The issue's list is right for an
application and too generous for Sign in, which has no least time on the page.

| What | Sign in | Application | What it does |
|---|---|---|---|
| The list of throwaway domains | yes | yes | Refused, and says why |
| The character's name, class and pronouns | no | yes | Refused, and says why |
| 10 requests an hour from one network; 3 for one address from it | yes | yes | Refused, and says why. **With no IP key nothing is counted** |
| An invite, where registration asks for one, or registration closed | no | yes | Refused, and says why. Divided World is open, so it asks for none |
| 2 seconds on the page | **no** | yes | Dropped without a word (section 2) |
| The code, sent by email | yes | yes | No session without reading that inbox, and no account without a session |
| Auth's own limits: one code to an address each minute, 300 emails an hour in all | yes | yes | Codes only, never the door's own two emails |

- **Sign in makes no login**, so a bot there gains nothing but emails sent to other people. That is what section 3 limits.
- **There is no CAPTCHA here.** Auth's CAPTCHA closes Auth's own endpoints, and this function is let past it by design.
- The form's checkboxes and placement questions are checked in the page alone. They stop no script.
- What the trap's removal costs is small: since the hotfix it has caught only a script that posts to the function directly and
  chooses to fill in a field called `website`.

## 2. Where else "a code is on its way" can be untrue

| When | Who meets it | Does the silence protect a private fact? | What becomes of it |
|---|---|---|---|
| An application sent under `door.minSeconds` | Nobody at Divided World: the form waits 2 seconds and the setting is 2. On an instance that sets it higher, a real person would | **No** | #2965, still open. It is the one other check that drops a person on purpose. This plan leaves it |
| The instance's settings could not be read, and the address has no account or is a variant | A real person, in an outage. Codes still go out | **No** as to the outage, but only those two addresses go without, so saying it after the check would name them | Left. Asking again works |
| Auth has sent this address a code within the minute, or the project has sent its 300 | A real person who asks again quickly | **Yes**: an address with no account at Sign in never reaches Auth | Stays |
| Auth refuses the address, or does not answer twice; the database's check fails; the mail provider fails | A real person, in an outage or with an address Auth will not take | **Yes**: what fails depends on which email was owed | Stays. Each is logged without the address |
| The door's own email has gone to this address three times in the hour (section 3) | A real person whose address already holds three of them | **Yes**: only an address with no account, or a variant, is counted | New here. Stays |

Each of these ends by asking again, within the hour at most. Both pages carry "Stuck? No code arrived … The admins can help."

## 3. Three of the door's own emails to one address in an hour (#3018)

The door sends two emails itself: to an address with no account, and to one that is a variant of an account's. Auth's limits do
not see them. Where a request has an IP key the door's count limits them, and where it has none nothing does.

- **The limit.** Three in any hour to one mailbox, both kinds together, with or without an IP key. Past that nothing is sent. Three is
  fixed in the function; it is not a setting.
- **When.** After the answer has gone, and after the check that says which email is owed. The answer's words and time do not change.
- **Where it is kept.** `register_attempts`, the door's hourly counter, as rows of their own kind: `mail:` and the address's digest. They
  never add to the limit on requests, nor those to this.
- **No readable address.** The row holds `address_key(address)`, a SHA-256 digest, and a time. Someone who can read the
  database could test a guess against it, as they can with the digests already there. Players can read none of it. An
  export carries this table today, and so carries these rows.
- **Cleared.** Each count first removes every row over an hour old, as each request with an IP key does. In a stretch with no requests at
  all, the last hour's rows wait for the next one.

**One mailbox, not one spelling.** The digest is of the folded address, so `name+1@` and `name+2@` are one. *Weighed:* the exact
address, which a script gets past with a new `+tag` each time. The cost: where a provider gives `+` addresses to different people,
they share the three.

**The count comes before the send**, so two requests at once cannot both be the third. An email the provider then fails to take
has still used one. Where the count itself fails, nothing is sent: otherwise the limit would go exactly when the database is in trouble.

**What a stranger can do with it.** They can use up an address's three, so that its owner's own request sends nothing for that hour. By
then the owner has three copies of that same email. Codes are never counted, so no one with an account can be held out. Kept up all day, it is
still 72 emails to one person; the number is the owner's.

**At a busy instance.** One more short call for each sign-in by an address with no account or a variant, after the answer. It
counts at most three rows through an index, and locks one mailbox. Past the limit it writes nothing, so a loop on one address adds no
rows. The table never holds much more than an hour of requests.

**What it does not limit:** how many *different* addresses a script writes to. With an IP key that is 10 an hour from one network. With none,
nothing bounds it, as today. Divided World reads the network from a header (`cf-connecting-ip`), so there it takes a request that arrives
without one. This is not in #3018, and is left for the owner to take up or not.

## 4. Masks, layers, ways out

- **Masks.** Nothing new is in any answer. Whether an address was counted says whether it has an account, so neither the count nor its result
  reaches the answer, its time, or a later answer. The log line says which kind of email was not sent, and never the address.
- **Layers.** All of it is engine. No instance content changes.
- **Ways out.** The one new state is an address that has had its three. It ends by itself within the hour, and Register is on the same page throughout.

## 5. Order

Two PRs, the trap first. They share `core.ts` and nothing else. **No flag:** each is complete on its own. Neither needs a
release in any order: a new page works with the old function, and an old page with the new one; migrations land before functions.

**The migration is 1006.** 1005 and 1010 and up are other plans' and production is at 1000. A migration numbered below the newest one live
stops the release. So if a higher one reaches main first, PR 2 renumbers above it before it merges.
