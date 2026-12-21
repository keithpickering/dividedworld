Record, written 2026-12-21.

# A backfire that opens no visit says so: design

For issue #846. The owner wants it fixed; the issue gives the direction. The plan is
`docs/plans/2026-12-21-backfire-no-visit-plan.md`. It changes what two screens say, never what a report does.

## 1. What happens today, checked against main

The issue's functions have newer definitions, and the fault is unchanged in them.

| The issue names | Newest on main |
|---|---|
| `close_report` (0107) | `supabase/migrations/0423_rulings_alerts.sql` |
| `start_visit` (0357) | `supabase/migrations/0437_move_threads.sql` |
| `log_page` (0377) | `supabase/migrations/0485_trade_reads.sql` |
| `my_reports` | `supabase/migrations/0422_spin_answers.sql` |

On a `backfire`, `close_report` calls `start_visit` on the reporter's latest post. No visit opens when the reporter has
no post, when that post's author is hidden, or when an ended visit of it already carried the charge. The verdict is then
written with no `visit_act`. What each place says of it:

| Place | Says | True? |
|---|---|---|
| The reporter's log (`engine/ui/log/lines.ts`) | "a visit went to Pipewrench's latest post" | No |
| The report form (`engine/ui/cards/Forms.tsx`) | "a visit is on its way to Pipewrench's latest post" | No |
| The ORIGIN box of a thread spun from the verdict (`engine/ui/spin/exchange.ts`) | "judged it a backfire, but no visit opened." | Yes |
| The Mod's moderation log (`engine/ui/profile/modlog.ts`) | "backfired, but no visit opened" | Yes |
| The alert (`engine/ui/alerts/words.ts`) | "it backfired" | Yes |

The log is also untrue for a report closed before #616's change (0401) whose `visit` verdict opened nothing: it says "judged it and sent
a visit".

## 2. What is decided

1. **`my_reports` carries `visit_opened`**, whether the verdict names a visit (`payload ? 'visit_act'`), null until there
   is a verdict. `log_page` carries it too. It is computed when read, so reports already closed become true with no
   backfill. It is not called `visited`, as `moves_log` calls it, because `my_reports.refund` already has a value
   `visited` that means nearly the opposite.
2. **The log and the form say "but no visit opened"** (section 3), in the words the ORIGIN box already uses.
3. **No reason is given** for a backfire or for a report closed before #616's change (section 4).
4. **No refund changes.** A backfire's price stays spent, and nothing is paid back for old reports, both as #616's design
   has it (`docs/plans/2026-11-20-report-no-visit-design.md`, sections 3 and 8).

Weighed for 1: carrying the visit's id instead of a boolean. No screen would use it.

## 3. The words

These are recommendations, sent to the owner with the PR. The owner's answer is written here before the build.

| Place and case | Today | Becomes |
|---|---|---|
| Log, backfire, no visit | "The Clerk judged it a backfire: a visit went to Pipewrench's latest post. The 0.25 Aura was spent." | "The Clerk judged it a backfire, but no visit opened. The 0.25 Aura was spent." |
| Log, `visit` verdict, no visit, no refund (before #616's change) | "The Clerk judged it and sent a visit." | "The Clerk judged it a visit, but no visit opened. The 0.25 Aura was spent." |
| Form, backfire, no visit | "Your report backfired: a visit is on its way to Pipewrench's latest post, for wasting the staff's time. Your 0.25 Aura is spent." | "Your report backfired, but no visit opened. Your 0.25 Aura is spent." |

Every other line stays as it is. The Mod's own line, quoted after the form's sentence, is in character and may still
bluff.

## 4. What the reporter may learn

- **`visit_opened` is already public.** It is read from the verdict's payload, a public Act that `acts_public`,
  `moves_log` and the ORIGIN box show to everyone. `my_reports` still returns only the caller's own characters' rows.
- **It does not say why no visit opened**, and neither do the words. The reason was never stored, and it could not go in
  the verdict: "Pipewrench's latest post was hidden", in a public Act, would tell every reader who wrote a hidden post.
  Storing it privately was weighed and left out: it needs a new record for a detail that changes nothing the player can
  do.
- **The reporter can often work the reason out**, from facts that are theirs: whether they have a post, and whether it is
  hidden (`my_veiled_posts` tells the author). For an old `visit` verdict, a hidden author was already shown as the
  stand-in to every reader.
- **No timing changes.** The value comes from a row the view already joins.

**A clue that exists already, which this neither adds to nor closes.** Anyone can see in the public verdict that a
backfire opened no visit. If the reporter has posts on show and none was visited for a backfire, a reader can infer that
their latest post is hidden, and look for it among the posts shown under the stand-in. Whether that is a clue the game
likes or one to close is the owner's choice and a separate matter.

## 5. Found here: the log's "Spin thread" button

`docs/plans/2026-11-23-spin-mod-answers-design.md` puts "Spin thread" on each answered report and appeal in the player's
log. 0422 added `verdict_act` and `ruling_act` to the views, but no `log_page` since has selected them. The log is read
through `log_page` a page at a time (the views are read only when more rows share one instant than a page holds), so on
an instance the button is all but never drawn. The plan's migration rewrites the same two lists, so it adds the two
columns there. This restores what the owner already chose and adds no new behavior.

## 6. Layers, states and scale

- **Layers.** All engine. No instance content and no new interface.
- **States.** None added, so no way out is owed.
- **Scale.** One key test on a payload already read, for at most 200 rows a page. Nothing grows with the instance.
- **Append-only.** Nothing is written.
