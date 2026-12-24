Record, written 2026-12-24.

# An apology nobody judged is handed back: design

For issue #2616, found in PR #2611's final review. The owner's answers came through the coordinating session. The plan is
`docs/plans/2026-12-24-apology-return-plan.md`. **Owner** marks what the owner decided and **default** what this session
chose.

## 1. What is wrong

A character barred from a board apologizes to the move that barred it, and the move's staff member judges the apology. The
judging is the seventh of the staff run's eight jobs, which share one run's time for AI calls. An apology can wait without
end while the provider hangs, while The System is off, or while earlier jobs use every run's time. Until it is ruled on the
character can't write another (`apologize`, 0444). That breaks "No player is ever stuck".

`apologies` already has the state for this. A judgment that fails sets the row to `returned`, which opens the next apology
at once. Nothing sets it by time.

## 2. Decisions

- **D1. An apology still `pending` 48 hours after it was written is handed back** (owner). The run's job order stays as it
  is (owner).
- **D2. The 48 hours is a setting, `apology.apologyStaleHours`, a whole number from 1 to 720** (default). These are
  `pound.staleHours`'s bounds. The field may be left out, and is then 48. *Rejected:* a required field. Five laid
  acceptance tests hold a typed `apology` of three fields and each would need an amendment. An optional one also lets this
  land in one release, with an older row still whole.
- **D3. The tick hands it back, as a tenth step of `system_tick`** (default). The tick is SQL on the database's own
  schedule: it needs no model, no Edge Function and no switch, as it needs none to file a visit that nobody wrote up.
  *Rejected:* the staff run, where the Pound's stale files are refunded. An earlier job can end that run before it gets
  there, which is this very fault.
- **D4. The return is the row's state, set through `rule_apology(id, 'returned', '')`** (default). There is one way for an
  apology to be returned, whoever does it. The apology's Act and its thread are untouched, and no Act is written: nothing
  was ruled, and the state has lived in the `apologies` row since 0130 ("Append-only").
- **D5. The character may write again at once.** A returned apology does not count toward `apologyEveryHours`, as today. An
  apology costs no Aura and no card, so nothing is refunded.
- **D6. The player is told by one alert**, `ruling` with the new sub `apologyReturned`, linking to the apology. Its words are in
  section 3 (proposed, see section 9).
- **D7. The alert is sent on every return, a failed judgment's too** (proposed, see section 9). The same thing happened to the player, who today
  finds out only by opening the barred board.
- **D8. It is sent only where its words are true** (default): the bar is still in force, and the player who wrote the
  apology still plays the character, which is neither waiting in the Pound nor retired. In every other case the row is
  returned and nobody is told, because there is nothing to write another apology for, or nobody who can.
- **D9. The judge is not handed an apology past its time** (default). `pending_apologies` leaves it out, so a run that
  comes back after an outage doesn't pay for a ruling that the tick is about to make void.
- **D10. A second ruling answers instead of raising** (default). `rule_apology` on a settled row changes nothing and
  answers `already: true` with the state that stands, as `refund_appeal` does. Today it raises, and the raise ends the
  judge's whole batch. The run records what stands and goes on to the next apology.
- **D11. One PR and no flag** (default). The change stands complete by itself.

## 3. What a player reads

| Where | Words |
| --- | --- |
| The alert | Pipewrench's apology was not heard |
| Its detail | You can write another. In *the thread's title*. |
| The box on the barred board, unchanged | Your last apology couldn't be judged. You can write another. |

The alert's words follow the one for an appeal ("Pipewrench's appeal was not heard"). They are true of a return by time and
of a failed judgment alike. The log gains no line: nothing was done to the character and no Aura moved. The apology stays
in the log as the thread it is.

## 4. Races

- **A judgment at the same moment.** `rule_apology` locks the row. The tick takes the rows it can lock and skips the rest,
  so it never waits on the judge. Whichever commits first stands; the other finds the row settled and writes no state, no
  post and no alert.
- **The bar ends first.** Its end doesn't touch the apology. The row is returned at its 48 hours with no alert. The tick
  ends expired moves before this step, so a bar that ends in the same tick counts as ended.
- **The character is given up, adopted or retired.** The row is returned with no alert. An adopter who is still barred saw
  "An apology is with the Boss", and now sees the button to write one. `punishments_now` (0555) already keeps a returned
  apology from the next player, so nothing tells them how it ended. A player who takes the character back sees the box's
  line.
- **The character is banned too.** The player is told. A ban ends by itself, and the next apology opens when it does, as
  the appeal's and the group's alerts already have it.
- **A new apology right after a return.** It is a new row with 48 hours of its own. A late ruling on the old row finds that
  row settled and never touches the new one.
- **A retune.** The time is the row's `created_at` plus the setting as it stands, so a change reaches apologies already
  waiting.

## 5. Masks

The public sees nothing new: `apologies` has no public read, and the thread is unchanged. Whether and when a row is
returned comes from the apology's public time and the setting. The alert goes to the player's own account over its own
channel. It is held back by who plays the character, and only that player could notice. An adopter learns nothing: with or
without an alert elsewhere, their box changes in the same way.

## 6. Ways out

This adds no state. It gives `pending` its end by time. A bar still ends by its expiry, an accepted apology, an appeal or
an admin.

## 7. Other filings that wait on a model

None of the filings the staff judge or write has this gap, so none is in this plan.

| What waits | What ends it |
| --- | --- |
| A report, an appeal | Refunded after minutes by the staff run, with The System on or off (`refund_stale_reports`, `refund_stale_appeals`) |
| A file in the Pound | Refunded after `pound.staleHours` by the staff run, with The System on or off |
| A visit, a quiz, a concession, a ban entry, an owed line, a request to the staff | Settled by the tick |

The first two rows rely on the staff run reaching them. They come before the apologies in it, and each is made outside the
time kept for AI calls.

## 8. Layers

All of it is engine. Divided World sets the number (48) and nothing else.

## 9. Open

Two answers are asked of the owner, and the build waits for both:

- the alert's words (section 3);
- whether a failed judgment sends the alert too (D7).
