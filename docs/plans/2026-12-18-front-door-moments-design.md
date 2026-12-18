Record, written 2026-12-18.

# As it landed on the front door: design

The owner, 2026-12-18: add As it landed to the front door, "a pretty easy way to show off those animations and the feel
of playing a card for a logged-out user, as well as the logic of stacking over time." Designed with the owner in one
session. The plan is `docs/plans/2026-12-18-front-door-moments-plan.md`.

## 1. What a visitor gets

The front door (`engine/ui/front-door/FrontDoor.tsx`) draws its sample thread with the thread's own pieces, but its
Lens leaves out As it landed (`moments={false}`), since a staged thread had no moment to read
(`docs/plans/2026-11-07-front-door-play-design.md`). Now every play staged on a post has As it landed in its Lens row,
as a thread's has. Pressing it draws the play's moment in place of the post's body, as in a thread
(`docs/plans/2026-11-16-playable-moments-design.md`): the ring, the tag "As it landed · Reset · Back to now", and the
strip under the content area, whose "nothing you do here is saved" is true on the door. The pressed play starts from
its landing state and runs its landing (`docs/plans/2026-12-16-play-landing-design.md`, and #1941): a Steel Chair
flies, a Whoops splats, Autocorrect's tape goes down. Reset runs it again, and Back to now shows the live post. Spin
thread and Go to post stay out of the door's Lens, as now.

A play beyond a post (`reach`) has no As it landed in a thread either. The door stages none.

## 2. Stacking over time

Every staged Act carries one instant today (`STAGED_AT`), and `layer` orders only a stacking card's own plays. So a
moment could not say what came before what.

**Decided: every post and play on the door has its own time, taken from list order.** The owner asked whether giving
every play a different time resolved the ordering. It does, and the times come from the order the instance lists the
posts and plays in, so the instance writes no times:

- The door's own "now" stays the staged instant (`STAGED_NOW`, 2026-01-01T00:00Z). Every play is live at it, as now.
- Post `i` of `n` is written `n - i` days before it.
- Post `i`'s play `j` lands `j + 1` minutes after its post.

So a thread reads over days, a post's plays land minutes apart in the order listed, and the Lens rows say so. The list
order is already the order the instance's check lands each play in (`frontDoorProblems` judges a play with the plays
before it as its effects). A stacking card's `layer` must now rise with that order, and the check says so.

*Weighed:* an optional `at` on each play (the tag would read like a real thread, but there's more to write and keep in
agreement), and layers alone (any other card's moment would show it alone on the post, which hides the cross-card
stacking the owner asked to show).

**Decided: in a moment, the plays before the pressed one show as each landed** (the owner, 2026-12-18). A play's
moment on the door holds that play and every play listed before it on the post, each with no saved state, and the
post's words as the instance wrote them. Only the pressed play runs its landing. The door's saved states (Whoops's wash
on its first post) belong to the live post: the door has one frozen "now", so "as it landed" is the only "then" it
can claim without inventing history. A surface play's draws are made after it lands, so a moment shows none.

*Weighed:* the door's current states (closer to the live post, but they claim that every saved state came before every
later play), and an optional state for each play at each later moment (the most expressive, but a new shape to write,
check and keep in agreement).

## 3. Nothing is read

The door builds each moment itself (a `PlayMoment`, the shape `api.playMoment` answers with) and keeps it in its Lens
store before any mark is drawn (`seedMoment`, as the ORIGIN box keeps the moment its page carried). As it landed finds
it kept and reads nothing. The door still calls no API method, and nothing a visitor does is saved or sent.

**The masks.** The moments are built from the instance's committed words alone. They are the same for every visitor
and are computed from no private fact. No response, payload, event or timing is added.

**Ways out.** A shown moment has Back to now and Reset, and it goes when its Lens closes, as in a thread. A reload
shows the live door.

## 4. The layers

Engine only (`engine/ui/front-door/`, `engine/ui/tips/problems.ts`). `FrontDoorUi` doesn't change shape, no instance
file changes, and no engine file names a card.

## 5. Copy

None. The button is the thread's own, and the door's cues already lead a visitor into the Lens. The owner chose to let
visitors find it (`specs/player-copy.md`) over a line in the developer persona's note or a new cue.

## 6. Open

Nothing.
