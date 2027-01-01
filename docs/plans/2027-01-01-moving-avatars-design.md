Record, written 2027-01-01.

# Moving avatars: design

From #3078. The owner, on the newly launched board: "animated gif avatars become stationary webp's", and on timing, "No
rush either way." The owner answered three questions in the session and took the recommendation each time. The plan is
`docs/plans/2027-01-01-moving-avatars-plan.md`. The measurements are in
`docs/research/2027-01-01-moving-avatars/README.md`.

## 1. What changes

A player who chooses an animated GIF, animated WebP or APNG gets an avatar that moves. It moves beside the character's
posts and on its profile, for as long as it is on screen. Everywhere else it is the still it is today, and the still is
always made, so nothing here can leave a player without an avatar.

**No migration.** Section 4 says why none is needed. Avatars already stored need nothing and stay as they are; a player
who wants one to move uploads the picture again, since the original was never kept.

**Layers.** All of it is engine. An instance adds nothing and no interface changes for one. **World:** the cropper is in the
glass, and the avatar is on the board; neither gets a new screen.

## 2. Where it moves, and how it stops

**Decided by the owner:** the postbit (side and stacked) and the profile's avatar, a staff character's included. Lists, the
fold bar, the HUD, alerts, toasts, the Lens and event bands keep the still. *Weighed:* everywhere, which makes each page of
faces download moving files, and the profile alone.

**Decided by the owner:** it loops while on screen, as a 2003 forum's did, and the Motion setting stops it. Motion: Off,
or a device that asks for less motion with Motion at "Follow my device", shows the still, at once when it changes. That
setting already says "Off stops every animation", so the sentence stays true and is the way lasting motion is stopped (WCAG
2.2.2). *Weighed:* a switch of its own, which needs a migration, and five seconds then rest.

**At a busy instance.** The moving file is fetched only once its avatar comes into view with motion on, and it is one file
for every post by that character. So a page costs at most 400 KB for each character who has one and is scrolled to, however
many posts they wrote. A browser does not animate what is off screen: 20 in view took 12% of a core and 20 out of view
none. A list of hundreds of faces costs what it costs today. Each character stores at most 1.1 MB.

## 3. Making it, in the player's browser

Nothing but the crops is sent, as now. The work is the same in every browser:

1. **Split.** The file is read in plain TypeScript into one-frame files of its own kind (a GIF into one-frame GIFs, an APNG
   into PNGs, a WebP into WebPs), with each frame's place, delay, disposal and blend.
2. **Draw.** The browser opens each one-frame file as it opens any picture, and it is composited on one canvas.
3. **Cut and encode.** Each composited frame is cut at the player's frame and encoded by the WebAssembly WebP encoder
   already shipped for Safari. Only the rectangle that changed since the last frame is encoded.
4. **Put together** as an animated WebP, in plain TypeScript.

*Weighed:* `ImageDecoder`, which is shorter but which Safari does not have (caniuse lists no version of iOS Safari with
it); a GIF library and a WebP animation library, two dependencies for what is about 200 lines; and video, which has no
transparency everywhere and may refuse to start by itself on a phone.

**iPhone Safari.** It opens one-frame GIF, PNG and WebP files, and it already uses this encoder for stills. So every step
has what it needs, but none of it could be measured here. The owner tries it on an iPhone before the lifting PR merges.

**The files.** The moving portrait is 256 to 320 wide at the portrait's own shape, at most 400,000 bytes. The moving square
is 192 by 192, at most 200,000. The postbit draws a portrait 120 pixels wide and the profile 128, so 320 is sharp on a
phone's or laptop's double-density screen. A file over its bytes is tried again smaller: portrait at quality 60 and 45 at
full size, then 45 and 30 at 256 wide; square at 60, 45 and 30. The stills keep the sizes they have.

**Recropping the square** cuts the new still square from the stored still portrait, as now, and the new moving square from
the stored moving portrait. If the moving one cannot be read back or made, the square is saved still and the player is
told.

## 4. Storing it: the still's name says it moves

A moving avatar's still is stored as `<id>.moves.webp`, and the file that moves as `<id>.moving.webp`, the same random id.
So the second name follows from the first, and every page, payload and function that carries a still's address already
carries the answer. An address without `.moves` has no moving file.

*Weighed:* two columns on `character_profiles`. That is the ordinary form, but more than twenty SQL functions answer with an
avatar's key, and each that feeds a postbit or a profile would be redefined to carry one more, in a migration, to state a
fact the name can hold. *Also weighed:* the animated file alone, with its first frame as the still. Every list would then
download it, and a browser offers no way to hold one still.

What must know of the pair, each through the one function that derives the name: the edge function (it stores both, and
removes both when an avatar is replaced), the sweep (a moving file is named by its still), and the export and import
(both files are carried).

## 5. What is refused, and what the player is told

Each of these saves the still, and says so. None is a dead end.

| Case | When it is told |
|---|---|
| Over 20 MB, over 4 million pixels a frame, or over 60 seconds | On choosing the picture |
| Its frames cannot be read | On choosing the picture |
| It flashes | On saving |
| It is over its bytes even at the lowest quality | On saving |
| This browser could not make it | On saving |

**Frames.** At most 120 are kept. A longer animation is thinned evenly, each kept frame lasting until the next, so it
plays at the same speed with less detail rather than being refused. A delay under 20 ms is read as 100 ms, as browsers do.
An animation always loops, whatever its file says.

**Flashing. Decided by the owner:** a picture that flashes more than three times in a second stays still. Each frame, as
cut, is drawn over white at 24 by 24. A cell turns when its relative luminance moves by 0.1 or more, and the darker side is
below 0.8, or when it turns to or from a saturated red (WCAG 2.3.1's definitions). A frame is a turn of the picture when a
quarter of its cells turn the same way at once. More than six turns, each opposite to the last, within one second is
flashing; the loop's seam is counted. WCAG lets a small enough area flash, and this does not use that, because a page may
show one avatar many times. On 15 pictures it held the strobe and nothing else.

This is the player's own browser judging, so a hand-made request could send a strobe. A reader's way out is Motion: Off.

## 6. What the server proves

`readMoving` (in `engine/rules/`, so the browser and the edge function share one reading) accepts a file only when every
byte is accounted for:

- the RIFF's length is the file's, and every pad byte is zero;
- an extended header of its exact size, first, with the animation flag, perhaps the alpha flag, and no other bit;
- one animation chunk of six zero bytes: no background color, loop forever;
- then 2 to 120 frames and nothing else. Each lies inside the canvas, lasts at least 20 ms, has no reserved bit, and
  replaces what it covers. Each holds one key-frame picture of exactly its size, with one alpha part before it only where
  the header says alpha, and nothing after;
- the first frame fills the canvas, and the whole is at most 60 seconds.

So EXIF, XMP, a color profile and any unknown chunk have no place to be, at the top or inside a frame. As for stills today,
what is inside a picture's own compressed data is not decoded, and the byte limits bound it. The moving portrait has to be
the still portrait's shape. The server cannot tell that the two show the same picture; both are the player's own.

`readWebp` is unchanged and still refuses animation, so trophies and stills are as strict as they were
(`docs/plans/2026-11-11-rendered-card-art-design.md` keeps card art still for its own reasons).

## 7. The masks

Nothing is computed from a private fact. Both files are public and written at the same moment, as the two stills are today;
their names are random and no one can list the bucket. Whether an avatar moves is plain to anyone who looks at it. Two
masks with one GIF is a clue the player leaves, as it is with a still.

## 8. Ways out

| State | Way out |
|---|---|
| An avatar that stays still though its picture moved | Choose another picture, or the same one in another browser; the words say which |
| An avatar that moves and its player is tired of it | Choose a picture again |
| A reader who wants stillness | Motion: Off |

## 9. Open

- **Which frame is the still.** It is the first, as today. A GIF that starts blank gives a blank still. Choosing the frame
  would be a control of its own, for when somebody meets it.
- **An admin cannot take down an avatar,** still or moving. That was so before this and is a separate subject.
