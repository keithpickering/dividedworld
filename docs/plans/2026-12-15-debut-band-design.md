Record, written 2026-12-15.

# The debut band: a character's first post makes an entrance

Designed with the owner in a design session. The bench is `docs/research/2026-12-15-debut-band/bench.html`, the plan
`docs/plans/2026-12-15-debut-band-plan.md`, and its acceptance pack `docs/plans/2026-12-15-debut-band-acceptance/`.

The owner opened it after the event band (#1735) made a reveal and an announced Turn into hype cards:

> For a character's first ever post, i.e. their initial "drop", is this still something that is announced in Staff
> Announcements? If so, it seems the new entrance-style reveal is a natural fit to replace it, so that a character's
> first introduction to the board is as impactful as a later reveal or turn. Seems we should just wait for them to make
> a first post, and precede it with a reveal.

## 0. What is there today

Nothing announces a debut. The staff-board-threads design (`docs/plans/2026-11-24-staff-board-threads-design.md`,
sections 3 and 4; `supabase/migrations/0436_no_debuts.sql`) made a character active from its creation, took "when it
debuts" and "how loud" off the creation screen, and dropped the debut writers. A character's first public Act is its
entrance, and it is drawn as an ordinary post. The debut `announce` Acts written before then keep their line.

That design weighed "an implicit debut banner in front of the first public Act" and left it as redundant with the Act
itself. This design reopens that, because the event band is no longer a line repeating the post: it is the character's
presentation, the most wrestling thing a thread holds.

## 1. What changes

A player's character's first post is preceded by an **event band**, the debut, the same window onto the glass the
reveal and the Turn have. It holds the character's avatar and name, the eyebrow "Debut" with the post's date and
permalink, and Replay. It has no plate and no line, and no reactions or Spin of its own: those are the post's, right
under it. The post is drawn exactly as today.

## 2. What the owner decided

1. **Drawn from the first post, with no new Act.** Weighed: a written `debut` Act made with the first post, its own
   band with its own reactions and Spin (the Debut mechanic the owner turned down in the staff-board-threads design);
   and an opt-in "Make an entrance" on the first post (the "how loud" choice the owner removed as being about behavior,
   not a setting).
2. **The debut lands on the character, with no plate.** Weighed: a debut that only ever names no class, so a player who
   wants to arrive revealed posts a reveal first and two bands play in a row; and the scan story's empty mount, which
   already means a Turn that names no class.
3. **No reveal at the first post.** The session proposed an "Enter revealed" choice on the first post's composer. The
   owner: since revealing is its own action, "the additional control by the first post creator is probably not
   necessary - this character's profile would show their class badge, so the debut should show it too." A character
   can be revealed before it has ever posted (Reveal… on My characters writes an `unmask` in a thread the player
   picks), and that reveal already plays its unseal band.
4. **Whichever comes first is the entrance.** A character whose first public Act is a reveal has entered with its
   class, and its first post draws no band. Weighed: the debut band on the first post as well, landing on the class
   already revealed (two entrances for one character, often in one thread); and a debut band with a small plate at
   rest (still a second entrance).
5. **Players' characters only.** A staff persona's first post (the Boss's, a Mod Bot's, the stand-in's) draws no
   band. Its arrival is its office's business, and a hype card there would make The System look like a player and
   tell a reader the mask is staff. The other choice offered, an entrance drawn from the persona's office move, is a
   design of its own: #1752.
6. **The band waits for the first post.** A card played, a gift opened or a vote cast before it draws nothing. A
   post opening a thread, a spin's opening post and an apology are posts.
7. **The look and sound are the bench's recommendations.** The name slams in at speed and stops dead (the slam move
   a Turn's plate makes) and takes the hit: the pane punches, the seams flare, a bloom in the house's violet flares
   behind the name and dies, and a glint crosses it. The hit is an open fifth on D (D A D) in steel with its notes in
   glass over it: a chord with no third, so it names no class. Behind the pane the character's name stands huge and
   hollow, where a reveal's class word stands. The air stays the house's. Weighed: the name rising as in every story
   and the star taking the punch; a sus2 (D E A) or one strike on D; no ghost.

## 3. What the session settled by the rules and the decisions

The owner was told these and did not object.

- **The first post is fixed.** It is the earliest post the character wrote, and a post is never destroyed ("The
  System acts; it never destroys what a player wrote"), so the band never moves, with one exception below. An admin
  hiding the post's words leaves the band, which shows only the public avatar and name.
- **"First" is counted over every board.** A restricted board is read by every signed-in player (the staff design,
  section 10), so a post with no band tells a reader nothing they could not find.
- **An old debut announcement was an entrance**, by item 4: a character announced in the old Promos threads drew its
  entrance there, and its first post draws no band. Every other character on an instance gets a band on its first post
  as soon as this lands.
- **An announced Turn before the first post was an entrance too**, by item 4: it is drawn as a band. A character can
  Turn before it has posted, and that Turn's band is the character's first appearance.

**The veil (the one time the band moves).** "Whodunnit?" (`supabase/migrations/0357_post_veils.sql`) withholds a
post's author from every read while its veil is up, and shows the stand-in in its place; the character's post count
leaves the post out for the same time. A band on that post would name its author, so it cannot be drawn there. And if
no band were drawn anywhere, the author's next post would stand without one, which tells a reader who knows the
character is new that an earlier post of theirs is hidden somewhere. So the entrance is read as every reader sees the
board now: while the veil on a first post is up, the author's earliest post that is not veiled is the entrance, and
when the veil ends the band returns to the first. It is the one case the band moves, and it follows the post count.

So the rule, in one line: **a character's entrance is its earliest post, spin, reveal or announcement, as the board
shows it to everyone; a player's character whose entrance is a post or a spin draws the debut band in front of it.**

## 4. How it is drawn

- **The page says which post.** One SQL function, `character_entrances`, answers for a list of characters two
  things: `entrance`, the id of the character's entrance where that is a post or a spin, else null (null for every
  staff persona); and `entered`, whether the character has made an entrance at all (true for every staff persona, so
  nothing is ever drawn for one). `thread_page` gives each author on the page both, and the thread draws the debut
  band in front of the post whose id is its author's `entrance`. Nothing is stored and nothing is written: the
  entrance is read from the Acts each time, by one index probe per character (a new partial index on the four kinds,
  by character and date).
- **A debut that arrives live.** A post that arrives while the thread is open is its author's entrance when the page
  holds the author as not yet `entered`: the post draws the band, and the author is `entered` from then. An author the
  page did not know is read with the others the page reads for a live Act (`ensurePeople`), through the same function,
  which answers after the post is written and so names it. A reveal or a Turn that arrives live marks its author
  `entered`. No read is added for an author the page already holds.
- **The band's id** for "this page has played it" is the post's id, which no other band uses.
- **The band is a row of its own** before the post's article, in the thread's list, with the band's width past the
  column's borders and the corners the reveal's band gets. It is not an article: it is no Act. Its one sentence for a
  screen reader is "Masked Marauder debuts.", the words of the old debut line, and the post under it is read as any
  post.
- **The story `debut`**: the window, the seams, the star and the eyebrow as in every story; then the name slams at
  the story's start (1400ms), the hit 215ms after, the pane's punch, the bloom and the glint on it; no air turn; the
  ghost drifts. At rest, or with motion off, the band sounds the hit once when it is framed, as the others do.
- **The sound**: one more file, `event-hit-debut.wav`, from the same script as the class hits, and the instance's
  `cues.hit`, which the engine already plays for a hit with no class.
- **Where else the post shows** is unchanged: the ORIGIN box of a thread spun from it, search, the profile and the
  log show the post as a post. The ORIGIN box keeps a band's line for the same reason as the event band's §9.

## 5. The rules

- **A response never proves a private fact.** `entrance` is computed from `acts_public`, `characters_public` and
  nothing else: which public Acts a character made, in which order, and whether the character is staff, which its
  postbit already shows. The veil is answered as above. No caller is read, and every caller gets the same page.
- **The fiction may lie; the log never does.** The band's words are "Debut", the date and the name. The log is not
  touched.
- **Append-only.** Nothing is written. The entrance is computed from Acts.
- **No player is ever stuck.** No state is added.
- **KayfaBB never knows which instance it runs.** The story, the face and the reading of `entrance` are the engine's.
  The debut's hit file and its slot are Divided World's, reached through `UiInstance.eventBand.cues.hit`.
- **Weigh a design at the scale of a busy instance.** A thread page reads one index probe per author on it (at most a
  page's authors, about 100), on a partial index of the four kinds. A character with thousands of posts costs the same
  as one with one. A page of a thread where every author is new (a season's first night) holds many bands: the event
  band's queue plays them one at a time, and each band's haze is mounted only near the view.
- **Acts an instance already holds.** Every player character's first post becomes a debut, unless its entrance was a
  reveal, a Turn or an old debut announcement.
- **An effect fills the post, border to border** does not apply: the band is drawn before the post, not on it.

## 6. Open

- **The words.** "Debut" on the eyebrow and "Masked Marauder debuts." for a screen reader are the session's; the
  owner has not read them as copy.
- **The debut chord's shape.** The open fifth's strikes, gap and ring are the bench's guess. The build renders the
  bench's values, and the owner hears the file beside the bench.
