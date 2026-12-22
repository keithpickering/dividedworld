# Character faces in the glass's name lists, mocked

Record, written 2026-12-17. Pictures for the owner, who asked for a mockup of avatars on the season's results, and on
other glass lists that name characters without a picture. A build would follow this as its own design and plan.

Nothing here is product code, and no design or plan has been written from it. `mock.cjs` photographs the end-to-end
build's React board stories (`npx vite web --mode e2e --port 5199`) and lays a face beside each character's name in the
glass Avatar's own markup (`engine/ui/glass/Avatar.tsx`): a picture, or the name's first letter where a character has
none. `mock.css` sizes them. The faces are SVG stand-ins drawn by the script, so none is anyone's picture. Thwompson,
Ringside 3, Ringside 4 and Dr. Bones are left without one, to show the letter.

The sizes and edges are the ones the Lens already draws (`engine/ui/cards/lens.css`): 1.5rem and 1.75rem faces with
the edge's line, and 2.75rem with the frame's.

- `0-results-today.png`: Season 1's final table as the build has it.
- **A, Inline** (`a-results-inline.png`, `a-standings-inline.png`): a 1.75rem face before the name. The rows keep their
  height. The player's own characters' faces are edged in neon and everyone else's in the secondary text color. The live
  standings are the same table, so they take whichever option the results take.
- **B, Column** (`b-results-column.png`, `b-results-column-phone.png`): a 2.75rem face, the size of a Lens play row's.
  The rows grow by about a third, so a page of fifty is longer. On the phone the face sits at the head of each stacked
  row.
- **C, Season news** (`c-news-podium.png`): each podium card gets a 4.5rem face at its left, with place, name and standing
  stacked beside it. A debut or Turn item's name link gets a 1.5rem face.
- **D, Alerts** (`d-alerts.png`): the character tag on each row carries its face at its start. "All yours" and
  "Everyone" get none.
- **E, Admin Trophies** (`e-admin-trophies.png`): Recent awards' To column gets a 1.5rem face.

Not mocked, and also lists of names: the Search page's thread results (each thread's starter), a staff profile's
moderation log, the admin queue, and the character tabs of My log, the settlement summary and Alerts' filters. Tabs
already have their names in the display face and may not want a face beside them.

What a build would need, and what each leaves open:
- **Data.** `Standing` and `SeasonResultRow` (`engine/ui/data/api.ts`) and the season news items carry a name and no
  picture. A character's square avatar is public (`avatarSquare`), so each list's read would add it, or the page would
  ask for faces by character. A finished season's table could show the face as it is now or as it stood when the season
  ended. The first is simpler; the second keeps the record as it was.
- **A face is decoration.** Avatar is `aria-hidden`, so a screen reader hears the name as it does today, and the row's
  one tab stop is still the name's link.
- **Weight.** A page of fifty standings becomes fifty small images. They are small WebP crops, but at a busy instance's
  scale the page asks for them all at once, so a build should load them lazily.
- **The letter.** Many characters may have no picture. In A and B a column of letters reads as a second column of
  initials. A could draw nothing for a faceless character instead, at the cost of names no longer lining up.

## Built

Photographs of the built faces, from the board stories with the same kind of drawn stand-ins (`engine/ui/story-faces.ts`), in `built/`, taken at
`deviceScaleFactor: 2`, 1440 wide or the phone's 390 (`-phone`): `rankings-standings.png`, `rankings-standings-phone.png`, `rankings-results.png`,
`rankings-results-phone.png`, `season-news.png`, `season-news-phone.png`, `alerts.png`,
`alerts-phone.png`, `alerts-rulings.png`, `admin-trophies.png`, `admin-trophies-phone.png`.

**The live standings, on a phone**

![The live standings, on a phone](built/rankings-standings-phone.png)

**A finished season, on a phone**

![A finished season, on a phone](built/rankings-results-phone.png)

**Season news, on a phone**

![Season news, on a phone](built/season-news-phone.png)

**Alerts, on a phone**

![Alerts, on a phone](built/alerts-phone.png)

**Admin Trophies, on a phone**

![Admin Trophies, on a phone](built/admin-trophies-phone.png)

**The live standings, wide**

![The live standings, wide](built/rankings-standings.png)

**A finished season, wide**

![A finished season, wide](built/rankings-results.png)

**Season news, wide**

![Season news, wide](built/season-news.png)

**Alerts, wide**

![Alerts, wide](built/alerts.png)

**Alerts with every kind of row, wide**

![Alerts with every kind of row, wide](built/alerts-rulings.png)

**Admin Trophies, wide**

![Admin Trophies, wide](built/admin-trophies.png)

To compare with: the results before the faces, and the mockups of the rows and the podium.

![The results before the faces](0-results-today.png)

![Mock A, the face in the name's line](a-results-inline.png)

![Mock C, the podium](c-news-podium.png)
