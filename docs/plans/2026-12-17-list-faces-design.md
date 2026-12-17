Record, written 2026-12-17.

# Faces beside names in the lists

Designed with the owner on 2026-12-17, from the mockups in `docs/research/2026-12-17-list-avatars/`. Lists that name a
character as a row's subject show that character's square avatar beside its name, small enough that no row grows. The
owner chose option A of the mockups ("A does the job without having to increase the row height").

The lists are glass screens (`docs/plans/2026-10-29-two-worlds-design.md`), except Search, which is the board's
(section 4). Nothing is in character and no copy is added.

## 1. Which lists

**Decided: every list whose rows are about a character.**
- The season's live standings and a finished season's results (`engine/ui/rankings/Rankings.tsx`, one table).
- Season news (`engine/ui/season/Season.tsx`): the results podium, and the names a debut, a Turn, a roster entry or an
  announcement lists.
- Alerts' character tag (`engine/ui/alerts/Alerts.tsx`).
- Admin Trophies' Recent awards, the To column (`engine/ui/admin/Trophies.tsx`).
- Search's results, the Posted by column, in both the Threads and Posts views (`engine/ui/search/SearchScreen.tsx`).

Left out: tabs (My log's, the settlement summary's, Alerts' filters), where the name is a control already set in the
display face; names inside running prose (a staff profile's moderation log, the admin queue's proposals). Weighed: *the
mocked lists only* (Search waits) and *Rankings only* (the rest wait for designs of their own). The owner chose the
whole set, so one piece draws every face and the lists don't drift apart.

## 2. The face

**Decided: one shared piece, `ListFace`** (`engine/ui/glass/ListFace.tsx`), built on the glass `Avatar`. It is
decoration, `aria-hidden` like every avatar: a screen reader hears the name as today, and the name's link stays the
row's one tab stop. Its picture loads lazily, so a page of fifty standings asks only for the faces on screen.

**Decided: 1.75rem with the edge's line weight, before the name** (mock A; the Lens's draw-row face, `lens.css`). The
face and the name's link sit in one box that doesn't wrap, so they never part across a line, and the row keeps its
height. Weighed: *a 2.75rem face in a column of its own* (mock B, the Lens's play-row face). It reads better but makes
each row about a third taller. Rejected by the owner.

**Decided: the podium takes a 4.5rem face** (mock C). It holds the left of each top-three card, with the place, the
name and the standing stacked beside it. Weighed: *the same 1.75rem face*. Consistent, but small beside a name set
large in the display face, in a card that has the room.

**Decided: a character with no picture shows its first letter**, as `Avatar` draws it everywhere else (posts, the HUD,
the Lens). Names stay lined up and every slot means the same thing. Weighed: *an empty framed slot* (quieter, but a new
look) and *nothing* (names stop lining up). A list where few characters have pictures reads as a column of initials;
that is accepted.

**Decided: the edge is neon for the player's own characters and muted for everyone else's**
(`--kb-glass-neon`, `--kb-glass-text-2`). It is drawn from the player's own rows on the player's own screen, as Yours
is, and repeats what Yours says where the tag wraps on a phone. Alerts' faces are all the player's own, so all neon.
Weighed: *one muted edge everywhere* (Yours stays the tag's job alone) and *neon everywhere* (says nothing, and a long
table is a lot of neon).

**Decided: Search keeps the board's mini avatar.** The board already draws a first-letter `Mini` beside each author
(`SearchScreen.tsx`, `Author`); it starts showing the picture, in the board's own style. `ListFace` is the glass's piece
and does not appear on a board page.

## 3. Where the faces come from

**Decided: each list's own read carries the face.** `standings_page`, `results_page`, `season_page` (which embeds
both and `season_news`), `season_news`, `admin_awards`, `search_threads` and `search_posts` add the row's character's
`character_profiles.avatar_square`, null where it has none. The page is still whole on its first frame (the glass-load
plan), and the cost is one keyed join per page of rows, flat at a busy instance's scale. Weighed: *one faces read per
page*, asked after the page draws: smaller SQL changes, but a second round trip, and faces popping in.

**Decided: Alerts reads boot.** Every face its tag shows is one of the player's own characters, and boot already
carries their public faces (`Boot.faces`, the HUD's avatar). No SQL change for Alerts.

**Decided: a finished season shows the face a character has now.** `season_results` freezes the name, the place, the
standing and what was shown, but a new upload deletes the old avatar file (`supabase/functions/avatar/core.ts`), so the
face at the season's end exists only if files are kept. Weighed: *the face at the season's end*, stored by the season's
end, with the avatar function no longer deleting a file a result names, and those files carried in the export.
Rejected by the owner: files kept indefinitely and a change to how uploads clean up, for a face beside a name that
links to the character as it is now.

## 4. The rules

- **Masks.** An avatar is public (`characters_public`, the profile), and when one was written is a clue the game
  allows (CLAUDE.md, "A response never proves a private fact"). Each read adds the same value for every caller. The
  neon edge is drawn on the player's own screen from their own rows (`usePlayer`, boot), as Yours is, and no request
  says which rows are theirs. Admin Trophies is an admin's page already.
- **Ways out.** No state is added.
- **Layers.** All engine. No instance supplies anything; Divided World is unchanged.
- **Append-only, export.** Nothing is stored. No Act changes.
- **Release order.** One release. The client maps a missing `avatar_square` to no face, so a web build that lands
  before the migration shows every face as its letter until the migration is applied.
- **Accessibility.** The face is decorative and hidden from assistive technology. Its edge is a decoration's edge,
  held to no contrast ratio, as `Avatar`'s edge in the Lens is.

## 5. Open

Nothing.
