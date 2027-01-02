Record, written 2027-01-02.

# The door without its bot trap, and a limit on its own emails: plan

Carries out `docs/plans/2027-01-02-door-trap-and-email-limit-design.md`. Its pack is
`docs/plans/2027-01-02-door-trap-and-email-limit-acceptance/`.

| PR | What | A player sees | Waits for the owner |
|---|---|---|---|
| 1 | The hidden field and the trap go (#3103) | Nothing, but a request is never dropped for it | Sign-in, and five amendments |
| 2 | Three of the door's own emails to one address in an hour (#3018) | Nothing | A migration |

**No flag.** Each PR stands complete on main. **No deployed database, bucket or connector is touched.** Every task goes test first.

**Beside two builds under way.** Connected accounts PR 7 changes `SignIn.tsx` and `Application.tsx`, and glass loading PR 6 changes
`SignIn.tsx`'s buttons. Neither uses the field. Task 1 takes the same four things from each form: the import, the `website` state, its
place in the request and the element.

- **Either lands first:** Task 1 merges main and takes those four out from wherever they now stand, leaving the other's lines as they are. The
  type check finds any new caller that passes `website`; search the stories and tests for `kb_xq7` too.
- **Task 1 lands first:** the other build merges main and keeps them out. `Honeypot.tsx` is gone, so a bad merge fails the type check.
- Connected accounts PR 5 exports `opened`, `noteNetwork`, `BARRED` and the floor's wrapping from `core.ts`. Keep the exports.

## Task 1. The trap goes

Model: sonnet
PR: 1, after none

**Files:**

- `supabase/functions/account/core.ts`: the `website` check leaves `stopped`, which then needs neither the request nor the trapped
  answer's words. Nothing reads `website` again. The header's list of steps loses step 2 and is renumbered with what refers to it.
- `engine/ui/account/Honeypot.tsx`: deleted.
- `engine/ui/account/SignIn.tsx`, `Application.tsx` (and its `Payload`): the four things above, and the comments that speak of the field.
- `engine/ui/account/account.css`: `.kb-door-pot` and its comment. `.kb-door`'s `position: relative` was there for the field: take it out
  if nothing else in it is placed against it.
- `engine/ui/data/api.ts`, `engine/ui/data/fake.ts`: `door` is `{ readonly shownFor: number }`, and so is `lastDoor`.
- `web/src/data/supabase.ts`: `requestCode`'s comment about `door.website` goes. What it sends does not change.
- `README.md`, section 8: "a trap for bots" leaves the list of what guards an open door.
- The builder's own tests that hold the field: `core.application.test.ts` ("Sign in is held by the honeypot, …"), `core.test.ts`,
  `SignIn.test.tsx` (the block "the hidden website field and the time on the page" keeps its cases about the time),
  `Application.test.tsx`, `CodeStep.test.tsx`, `web/src/App.tour.test.tsx`.
- `web/src/data/supabase.test.tsx`: the hotfix's case stays, for both kinds of request, and holds that the body carries `shownFor` and
  exactly the keys it should.

**Amendments.** Five laid tests, each a new file in its own pack's `amendments/` with a README line. This plan's first draft was tried against
throwaway code, and these are all that failed or no longer type-checked. The issue lists the first four.

| Laid test (pack, task) | What it checks today | After |
|---|---|---|
| `supabase/functions/account/core.one-account.acceptance.test.ts` (one-account, Task 5) | Three "step 2" cases: a filled field answers 202, sends and counts nothing; it goes before the throwaway check; an empty one is no trap. A `honeypot` row in the last table of refusals | The three cases and the row go. This plan's own test holds the reverse. Nothing else changes |
| `supabase/functions/account/core.application.acceptance.test.ts` (short-application, Task 3) | In "6. The door still stands": a filled field is answered as usual, with nothing saved or counted | That block goes. The time, the limit and the throwaway blocks stay |
| `engine/ui/account/SignIn.one-account.acceptance.test.tsx` (one-account, Task 6) | Three cases that the field is there and out of reach; one that its value is sent; `website` is `''` when it is empty | Those four cases and the `hidden` helper go. The first case of "asking for a code passes the door" holds that `door` is `shownFor` alone. Both cases about the time stay |
| `web/src/App.application.acceptance.test.tsx` (short-application, Task 4) | Case 12: the field is out of reach, and what it holds is sent | The case goes |
| `web/src/App.name-taken.acceptance.test.tsx` (short-application, Task 6) | Nothing about the field: its setup passes `website: ''`, which no longer type-checks | The setup passes `{ shownFor: 60_000 }`. No assertion changes |

Boundary: supabase/functions/account/core.ts, web/src/App.tsx, web/src/demo.ts, web/src/data/settings.ts, engine/ui/data/fake.ts, instances/divided-world/index.ts, instances/divided-world/ui/index.ts

Spec: **the function** (`core.door-trap.acceptance.test.ts`), through `runAccount` with everything it reaches handed in. "Filled" is the same request with
`website` added, as `'http://spam.example'`, `' '`, `'x'`, `''`, `7`, `true`, `null`, `{}` and `['x']`. Each case runs for a sign-in and for an application.

1. **A filled request is an ordinary one.** Its status, body and time are those of the request without the field. It makes the same database calls
   with the same arguments before the answer and in `later`, and Auth and the two senders are asked for the same. An application is saved. Red on main.
2. **It is counted.** `register_attempt` is called once. Where it answers false, the answer is the 429. Red on main.
3. **It is checked like any other.** With a throwaway address it is the 400 on `email`, and an application with a taken name the 400 on `name`. Red on main.
4. **The field goes nowhere.** No database call, Auth call or sender is given anything that holds the field's value or its name. Red on main only together with
   case 1's calls, so assert here too that the code was asked for.
5. **Without it nothing changes.** `[holds]` An application under two seconds on the page is still answered 202 with nothing saved and no `later`. A sign-in
   with no `shownFor` still has its `later`.

**The screens** (`web/src/App.door-trap.acceptance.test.tsx`), `<App api={fake} />` over the demo world, signed out, registration `open`.

6. **Sign in has one field.** At `/sign-in` the form "Sign in" holds exactly one `input`, the email address. Red on main.
7. **The application has nothing hidden.** At `/register` no `input`, `textarea` or `select` in the page's form is inside an `aria-hidden` element, and none is named
   `kb_xq7`. Red on main.
8. **The request carries the time alone.** A sign-in's `requestCode` is given a `door` whose only key is `shownFor`, a whole number of 0 or more, and `fake.lastDoor`
   equals it. Red on main.
9. **So does an application's**, filled in and submitted, with `shownFor` at least 2000. Red on main.

Acceptance: `supabase/functions/account/core.door-trap.acceptance.test.ts`, `web/src/App.door-trap.acceptance.test.tsx`

## Task 2. Three of the door's own emails to one address in an hour

Model: sonnet
PR: 2

**Files:**

- `supabase/migrations/1006_door_email_limit.sql` (renumbered above main's newest if a higher one lands first; design, section 5):

  ```sql
  create function door_email_counted(address text) returns boolean
  language plpgsql security definer set search_path = public, pg_temp as $$
  declare
    counted text := 'mail:' || address_key(address);
  begin
    if nullif(btrim(address, E' \t\r\n'), '') is null then return false; end if;
    perform pg_advisory_xact_lock(hashtext(counted));
    delete from register_attempts where at < now() - interval '1 hour';
    if (select count(*) from register_attempts where key = counted) >= 3 then return false; end if;
    insert into register_attempts (key) values (counted);
    return true;
  end $$;
  ```

  Revoked from `public`, `anon`, `authenticated` and `service_role`, then granted to `service_role` alone. Its header says what it counts, why by the fold, and
  why with no IP key.
- `supabase/functions/account/core.ts`, `mailed`: it takes the service and asks `door_email_counted({ address })` first, inside its `try`. On `false` it logs which email was
  not sent, never the address, and stops. A count that throws is logged as a failed email is, and nothing is sent. Any other answer sends: the laid tests' fake database answers
  null to a call it does not know, and the real function answers only true or false. The header's last step says so.
- `supabase/functions/account/core.test.ts`: the builder's own. `supabase/tests/1006-door-email-limit-race.sql`: two counts at once on one address with two counted already, of which one
  is true (`supabase/tests/1000-connections-race.sql` is the pattern). Seen red with the lock taken out.

**No amendment.** The laid tests pass as they stand with this in place.

Boundary: supabase/migrations/1006_door_email_limit.sql, supabase/functions/account/core.ts, supabase/tests/setup/fixtures.sql

Spec: **the database** (`supabase/tests/1006-door-email-limit.acceptance.sql`), called as the service unless said.

1. Three calls for one address are true, the fourth and fifth false. A false one adds no row to `register_attempts`.
2. `N.ame+a@gmail.com`, `name@googlemail.com` and ` NAME@gmail.com ` share the three. Another address has its own.
3. It does not add to `register_attempt`, nor that to it: with an address's three used, `register_attempt` with an IP key is true for it, and with
   `register_attempt`'s limit for an address used up, this is true.
4. No row it writes holds the address, its local part or its domain.
5. With every row moved back 61 minutes the next call is true, and no row over an hour old is left, of any key. Moved back 59 minutes, it is still false.
6. Null, `''` and a blank are false, and write nothing.
7. `service_role` can call it. `anon` and `authenticated` cannot.

**The function** (`supabase/functions/account/core.door-emails.acceptance.test.ts`), through `runAccount`. "The count" is the fake database's `door_email_counted`, true unless said.

8. **Asked once, after the answer, before the send.** For a sign-in whose `door_check` is `none`: not called when the answer comes; then in `later`, in order, `door_check`, the count
   with `{ address }` alone, and the no-account email. Red on main.
9. **A variant too**, from a sign-in and from an application, with the variant email. Red on main.
10. **False sends nothing.** Neither email goes, and Auth is asked for nothing. `later` does not throw. For each of the three ways. Red on main.
11. **The answer never shows it.** With the count true and false, the status, body, time and the calls made before the answer are the same. Red on main only through the count having been
    asked, so assert that it was.
12. **With an IP key and without**, the count is asked alike. Red on main.
13. **A count that throws**, with a message that quotes the address: nothing is sent, `later` does not throw, and nothing written to the console holds the address. Red on main.
14. **Codes are never counted.** `[holds]` A sign-in for `same`, and an application for `none` and for `same`, ask Auth for a code and never ask the count.
15. **A sender that throws** is not tried again, and the count was asked once. Red on main.

Acceptance: `supabase/tests/1006-door-email-limit.acceptance.sql`, `supabase/functions/account/core.door-emails.acceptance.test.ts`

## Review focus

- **Anything that can still drop a person without a word.** Read every path in `core.ts` that answers 202 and compare it with the design's section 2. One that is not in that table is a finding.
- **The timing of later answers.** The new call deletes old rows from a table the next request also prunes. Look for a way a stranger could measure, from a later answer, that an address was counted.
- **Two prunes at once.** `register_attempt`, `connection_counted` and this each delete expired rows under different locks. Is there an order in which two wait on each other?
- **The log.** No line of either PR may hold an address, or say in one place both that a count refused and whose it was.
- **The migration's number** against main and production on the day PR 2 merges.
- **Dead styles and words.** `position: relative` on `.kb-door`, and any comment that still explains itself by the trap.
