Record, written 2026-12-13.

# Paper confetti, and Present For You's looming box: design

A follow-up to the skeuomorphism audit's seven designs, from the owner's note once those plans were building: It's
Curtains and Present For You throw the same confetti, and it is "relatively standard SaaS confetti" beside Glitter
Bomb's glitter, which looks like glitter. The mocks and pictures are in `docs/research/2026-12-13-confetti/`. While
looking at the gift's fountain the owner widened the session to the gift's box itself (section 5).

Everything here is the instance's (`instances/divided-world/`). The engine is not changed: the box uses the glass's
`Overlay`, `Tooltip` and `GlassButton` as any instance screen may. No Act, migration, payload or Realtime event is
added or changed.

## 1. Why today's confetti reads as a web page's

`instances/divided-world/ui/its-curtains/confetti.ts` draws 200 flat rectangles, each one flat color. A piece's flip
is its height scaled by a cosine, so both its sides are the same and it never catches light. It sways on a sine and
falls at a steady rate, and it is gone the moment it reaches the post's floor. One shape, one material, no air.

## 2. The pieces: paper and foil

Decided with the owner, from `01-throw.jpg` and `04-throw.jpg`:

- A piece is a thin sheet with a face and a back. It tumbles about an axis that lies in its own plane, is drawn as
  that sheet seen from the front, and is shaded by its angle to one light. Its back is paler than its face.
- About three pieces in ten are foil, gold or silver: darker than paper while turned from the light, and a white flash
  as the face passes it. This is what Glitter Bomb's flakes do, at a piece's size.
- Shapes: slips, punched circles, and three to six streamers in a throw of 170.
- Air acts on a sheet by its angle: face on to its fall it is braked, edge on it slips sideways and drops. That is
  the flutter. The throw is fast out and braked hard, then a slow fall.
- A piece that reaches the post's floor lies there about a second and a half, then fades.

Weighed and left: pieces prerendered in Blender as tumble sheets, as the sponge and the spray can are. A piece is 5
to 15 px, so little of a render's detail would show, and every fabric and wrapping would need its own tint. Lit
drawing does at that size what a render does at a sponge's.

## 3. Streamers

The first draft drew a streamer along where its thrown end had been. The owner's note on it: the tail stayed fixed in
space while the nose arced, and after the nose landed the tail "never folds/collapses the way you'd expect (it just
fades out frozen in midair)". The second draft, which the owner kept (`03-streamers.jpg`): a streamer is a roll thrown
with the rest, paying ribbon out behind it. It is a chain of 30 points. Ribbon that has left the roll is paper: braked
hard, falling slowly, wavering. No two neighbors are ever farther apart than the ribbon between them, so the roll
drags its tail after it, and every point comes down and lies on the floor before the ribbon fades. The ribbon keeps
the twist it was wound with: each stretch shows its face or its paler back, wide when it faces the reader and thin
edge on.

## 4. Where it is thrown from

Today both cards throw from along the content area's bottom edge, so a gift's confetti does not come out of the gift.
Decided: each card has its own source.

- It's Curtains: two cannons at the content area's bottom corners, aimed up and in, as a stage's are.
- Present For You: a fountain straight up out of the opened box's mouth, fanned to both sides
  (`05-from-the-box.jpg`). The mouth is already measured for the puff and the fizzle (`Geo.spout`).

Weighed and left: corners for both (the gift's confetti would frame the post and ignore the box), and today's bottom
edge.

The content area is the frame (CLAUDE.md, "An effect fills the post, border to border"). The confetti's floor is the
area's bottom border and pieces lie on it. A piece may cross the top border by up to 160 px and a side by up to
120 px: a burst that will not stay in its frame is the joke, as it is today (80 px). It is one fixed canvas the
window's size, which takes no pointer, so it covers nothing a reader presses and no word for longer than a piece
takes to pass.

Unchanged: the throw is seeded by the play's id; the colors are the fabric's light shade or the wrapping's paper and
ribbon, with white, cream and gold; a tall post's throw is worked out against at most 900 px of height; under reduced
motion nothing is thrown, and the sounds still play.

A throw ends by itself: every piece has begun to fade by 9 seconds, and the canvas is removed when the last is gone.

## 5. Present For You's box

The owner, on the fountain's mock: the box should be laid out as the mock stood, "a looming gift box that anybody
would be tempted to click/open, but only the receiver can". Today it is 96 px wide at the left, beside the line "A
present for (username)", which "sort of spoils the mystique". Decided (`07-looming-box.jpg`,
`08-live-looming-box.html`):

- **Layout.** The box is centered under the post's words, 168 px wide (10.5rem, and never more than half the content
  area's width), with no words beside or under it. It still fills nothing: it is a block after the words, inside the
  content area.
- **One control for every reader.** The box is a button named "A present". It is drawn the same whoever reads it.
- **A reader who cannot open it** (anyone not acting as the post's author, a visitor included) presses it and it
  shakes and rattles for 450 ms, and the glass's tooltip says "Only {author} can open this." No request is sent.
  Under reduced motion there is no shake and the tooltip says the same.
- **The author** presses it and is asked first, because opening cannot be taken back. The owner chose a confirmation
  in the Random Event dialog's style over a line under the box: the glass's modal, titled "OPEN IT?", the box's
  picture beside "Whatever is inside lands on this post or goes to you, and everyone can see what it was.", and a foot
  of "Open it" and "Not yet". "Open it" runs the unwrap as it is today (the request, the shake while it is out, the
  hush, the pop, the burst, the gift's rise). "Not yet", Esc and a press on the dimmed page close it and nothing is
  sent.
- **After.** The gift rises where the box stood, centered, with the line that says what it was under it.
- **The art.** The sheets are rendered again from the same model at 320 by 400 px a frame (192 by 240 today), so the
  larger box is sharp on a dense screen. The art grows from 318 KB to about 565 KB.

Weighed and left: a separate Open button under the centered box (the box itself then tempts and does nothing for its
own receiver), and no confirmation with the warning as a line under the box (the owner: for the author it is a
destructive act; a reader who cannot open it needs no confirmation because their press does nothing).

Unchanged: the Lens says whose the box is and how it ends ("A present for {author}"; "Ends when {author} opens it, or
an admin ends it."), and its own Open control now asks the same question. In a moment and in History the box is a
picture and no button. The refusal and lost-answer lines stand under the box, centered.

## 6. The rules this touches

- **No player is ever stuck.** The confirmation's ways out are "Not yet", Esc and the dimmed page. The tooltip closes
  itself after 3 seconds. A throw ends itself within 11 seconds. The box's own way out is unchanged.
- **A response never proves a private fact.** The box is drawn the same for every reader. Whether a press asks or
  shakes turns on whether the reader is acting as the post's author, which is the reader's own fact, read on their own
  screen; a denied press sends nothing and no other reader sees it. Who a post's author is, is public.
- **The fiction may lie; the log never does.** The tooltip and the confirmation are the glass: plain and true. The
  confirmation does not say what is inside, which this screen does not hold until the answer names it.
- **An accessible path costs what the obstacle costs.** The box is one button for the keyboard and a screen reader as
  for a pointer; its name is "A present" for everyone, and the tooltip's words are said in its polite region. Reduced
  motion drops the shake and the confetti and keeps every word.
- **Weigh a design at the scale of a busy instance.** A throw is 170 pieces at most, drawn on the page's one canvas,
  and lasts 11 seconds at most; throws on a page add up only while a reader is opening things. A present's rest sheet
  is tinted once per color pair, as today; the shake sheet, which only the author's screen needed, is now fetched when
  a reader first points at, focuses or presses a box.

## 7. Open

- A sound for the paper itself (a cannon's thump, a rustle). The ta-da stands; nothing was asked for.
- The denied press's own sound is the rattle. Whether it should have a sound of its own was not weighed.
