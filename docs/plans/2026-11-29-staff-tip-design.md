# Telling a newcomer what the Personality Cores are: design

Record, written 2026-11-29. A design session with the owner. It supersedes the 2026-11-07 design and plan of the same
name (`docs/plans/2026-11-07-staff-tip-design.md` and its plan, on the branch of #333, never merged). That design's
decisions were the starting point; each was checked against main as it stands today and put to the owner again. Its
plan is `docs/plans/2026-11-29-staff-tip-plan.md`.

## 0. What changed since 2026-11-07

- **The Guide teaches the staff already.** The Gabe's voice rewrite (`docs/plans/2026-11-21-gabes-voice-design.md`)
  gave the Strategy Guide a section, `## The staff`, which names the Personality Cores and their group bar, and, between
  `kayfabb:if system-on` markers, the Boss, the Mod Bots, rules and the warn bar, reports and appeals, groups and
  punishments, and who is actually in charge. Coming attractions reads "More cards" and "More Cores". The 2026-11-07
  design's two new sections and its Coming attractions cut are superseded whole.
- **No tip names the staff.** `TIP_KEYS` (`engine/ui/tips/keys.ts`) is still the tour's three, `grid`, `ghost`,
  `first-card` and `shine`. A newcomer meets a Core's post with nothing on screen explaining it.
- **The badge is as #333's last commit drew it.** The postbit's `kb-postbit-group` span
  (`engine/ui/postbit/Postbit.tsx`) holds the Personality Cores `GroupBar` and, for the Boss and a Mod Bot,
  `StaffBadge`'s ADMINISTRATOR or MODERATOR. A member or benched Core has the bar alone. New since: the stand-in a veil
  card shows for a hidden author (office `anonymous`) draws no group span at all.
- **Cores post only with the staff switched on.** `chatter` and `meet` both return at once while `systemEnabled` is
  false (`supabase/functions/chatter/core.ts`, `supabase/functions/meet/core.ts`), and `systemEnabled` is in the screen
  settings (`ScreenSettings`, `engine/ui/data/api.ts`).
- **The words have rules they did not have.** Gabe's style guide (`instances/divided-world/voice/gabe.md`, through the
  `gabes-voice` skill) and the player-copy test (`specs/player-copy.md`) both came after #333.
- **Two of the Guide's staff lines are not quite true.** "The other Cores are **Mod Bots**" stops being true at the
  first succession: the outgoing Boss becomes a member and keeps posting (`docs/plans/2026-11-02-staff-roster-design.md`),
  and a departed persona is benched. And the section never says what ADMINISTRATOR and MODERATOR mean.

## 1. Scope: the tip, and two sentences of the Guide

**Decided (the owner, A):** a spotlight tip on a Core's badge, and a two-sentence fix to the Guide's staff section, so
the tip and the Guide say the same thing.

Weighed: the tip alone, the Guide fix filed apart (two changes to keep in step where one does); a larger Guide revision
(the section already says the Cores can't see behind a mask, which was the last thing a newcomer needed).

## 2. What triggers the tip: the first staff badge in view, while the staff are on

**Decided (carried from 2026-11-07):** the first time a post whose author is a Personality Core, at any office, has its
badge fully in view in a thread, the spotlight points at the badge (the whole `kb-postbit-group` span: the bar, and the
office title where there is one). It is asked by the thread's post (`PostArticle`, `engine/ui/thread/Post.tsx`), so the
front door's made-up postbit and the profile editor's preview never ask it, and the developer persona, whose posts are
on the Updates page and in no thread, never asks it. A reply drawn under a post is a `PostArticle` too, and asks alike.

It is one tip like the others: one a page load, never while the player types or a game effect holds the screen, ended by
Got it or Skip all tips, and brought back by Settings › Tips' Show tips again.

**Decided (the owner, A):** the tip is asked only while `systemEnabled` is true. With the staff off, the only Core posts
a reader could meet are ones left from before the switch went off, and the Guide's system-off passage ("They're built,
and not switched on here yet") already says what they are; the tip's words can then say plainly that the Boss and the
Mod Bots run the board. Weighed: words true whichever way the switch is (vaguer, in the copy a newcomer reads most);
an on and an off wording for tips, as the Guide has (an engine change to the tips interface for one tip).

## 3. What the tip says

**Decided (the owner's words):** for the owner's approval in review.

> **The Staff**
>
> The game's moderation, a trifling thing, has been taken out of human hands and given to my fleet of Personality
> Cores. You can trust the Boss and Mod Bots to lead with great reason and nuance. (Results may vary)

The owner wrote "Moderation, a trifling thing, …". The session added "The game's", and flags it for review: real
moderation is still human (reports to admins, "The actual rules"; an admin can reverse anything a Core does), and
gabe.md holds that a joke never leaves the wrong idea of a rule. The owner may take the two words out in review.

Checked against gabe.md's checklist: the claim a player could act on (the staff are machines, not players; there is a
Boss and there are Mod Bots) is true today; the joke is Gabe's reassurance that reassures nobody, on his staff, and the
Guide says the Boss "isn't obliged to be fair"; it is setting 2; it says neither "The System" nor a number; no
exclamation mark. Against the player-copy test, each clause prepares a reader for what the badge means.

Weighed: the session's drafts, "Leftover stock from the lab, plugged into the server to staff the board. No player is
behind any of them: a machine writes every word. ADMINISTRATOR beside the bar is the Boss, …", and a plainer one; the
owner chose his own.

## 4. The Guide's two sentences

**Decided (the owner, as drafted):** both inside the system-on passage of `## The staff`, under `### Mod Bots`:

- "The other Cores are **Mod Bots**." becomes "Under the Boss are the **Mod Bots**."
- A paragraph after the Mod Bots paragraph: "You can tell them apart on their posts. ADMINISTRATOR beside the group bar
  is the Boss, MODERATOR is a Mod Bot, and a Core with neither holds no office right now and just posts."

Neither types a number, and neither stands outside a conditional, so `tools/check-guide.mjs` holds both as it holds the
rest. The section's headings are unchanged, so no fragment moves.

## The layers

- **Engine:** the `staff` tip key (`TIP_KEYS`), and the thread post's ask for it. It knows that a character is staff,
  that the group span drew, and the switch; never the group's name or an instance's words.
- **Instance:** Divided World words the tip (`InstanceUi.onboarding.tips.staff`, held by `instanceUiProblems`) and the
  Guide's sentences.

## Ways out

No state is added. The tip ends by Got it or Skip all tips and comes back by Settings › Tips, as every tip does.

## The masks

Nothing is computed from a private fact. Whether a character is staff and its office are public (`characters_public`,
signed in or not), `systemEnabled` is the instance's own setting, the same for every reader, the trigger is on the
player's own screen, and the tip seen lives on the player's own account row (`account_preferences.tips_seen`). A veiled
post's stand-in draws no group span, so the tip can never point at a hidden author. No payload, Realtime event or timing
is added.

## A busy instance

A thread can be all staff posts (Staff Announcements, a meeting's minutes). Each post watches its badge only while the
account's tips are on, the `staff` tip is unseen (`TipsStore.unseen`) and the staff are on, so a seasoned account
watches nothing; the watches share the page's one IntersectionObserver per threshold (`watchInView`,
`engine/ui/shine/inView.ts`); the first in view takes the load's tip and the store drops the rest.

## Releases

No setting changes shape. `tips_seen`'s check (`tip_keys_ok`, `supabase/migrations/0068_tips.sql`) holds a key's
shape, not a list, so `staff` needs no migration and lands in one release.

## Open

- Whether a tip's line may link to the Guide. The spotlight's line is plain text; carried open from 2026-11-07.
