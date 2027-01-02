Record, written 2027-01-01.

# Profiles and people: design

A profile says more about its character, a character keeps a public list of buddies, and the board has a member list, as
the boards of 2003 did. For #3111, settled with the owner on 2027-01-01. The pictures are in
`docs/research/2027-01-01-profiles-and-people/`.

## 1. What was decided

1. **Threads started** has its own count on a profile and its own view in the public record. Today an opening post is
   counted and listed as any other post.
2. **Last active** is the time of a character's newest public post, spun thread or card play. Turned down: anything from
   who is online, which would answer for a character that hides its online status; and the day alone, since the exact time
   already stands on the post.
3. **A member list** at `/members`, linked in the boards bar beside Search: character, group, month joined, posts and last
   active, 50 to a page, by name, joined or posts. Retired characters are listed and not marked. Turned down: pictures and
   ranks in the rows (too much for a phone), and a bare list of names.
4. **Four profile lines**, each optional and each shown only when filled: Location (60 characters), Interests (120),
   Current Mood (60) and a Bio (500, keeping its line breaks). All are plain text. Turned down: BBCode in them, since the
   signature is the place for decoration.
5. **A buddy list belongs to a character**, never to its player. It is public, on the profile, at most 50. On the index a
   box under Who is online says which of the HUD character's buddies are online. The character added gets an Alert the
   first time another adds it. Turned down: one list for each account, which would show which characters share a player.
6. **A profile can be reported to admins** as a post can, and an admin can take one part of it down. Today nothing on a
   profile can be reported, not even a signature or a picture.
7. **The Boss and the Mod Bots read the profile lines of the characters they are answering or judging**, and no others.
8. The labels of the profile's rows sit at the top of their cells, beside a Bio of several lines.

Retired characters stay unmarked on Rankings too, by the same answer, which settles #66.

## 2. Threads started

A started thread is a `post` Act with `seq = 1`; a spun one is a `spin` and keeps its own count. `Threads started` stands
between Posts and Threads spun, on a player's and on a staff character's profile. Posts goes on counting opening posts, so
no figure changes meaning.

The record gains the view **Threads**, and an opening post's row reads "Started a thread: who keeps splatting my posts",
with the thread's title as the board shows it now, in every view it appears in.

The count is kept with the others in `character_post_counts_base` and moves with them while an author veil is live: a
thread started under the veil is counted for the stand-in, and comes back when the veil ends.

## 3. Last active

Read when asked from the newest `post`, `spin` or `card` Act of the character, as the board shows its author: an Act
under a live author veil is skipped. A card a trap laid (its payload names a `spring`) is skipped too, since its player did
nothing at that moment. Nothing is stored, so there is no second copy of it to be wrong.

It is written as the board writes other times of this kind ("3 hr ago", then the date). A character with no
such Act shows no row, and a dash in the member list. There is no mark for who is online now, anywhere on a profile: for a
character hiding its online status, its absence would say so.

## 4. The member list

**Who is a member:** every character that has debuted, but the stand-in, the adoption agency and the developer persona.
Staff, banned, retired characters and those in the Pound are members. One SQL function, `member_count()`, says how many, for
this page and for the index's statistics (#3112).

Each row is the character's name, its group as the profile words it, the month it joined, its posts and when it was last active.
A character in the Pound has the tag Rankings gives it. By name is the first order; joined is newest month first and posts
most first. Within a month, and among equal counts, the order is by name: a finer order would tell which characters were
made a minute apart, which is why only the month is shown (migration 0030). Posts are ordered by the number shown, never the
number kept, or a character under an author veil would sit one place from where its number belongs.

The address holds the order and the page (`/members?sort=posts&page=2`).

## 5. The profile lines

The instance declares them in a setting, `profileFields`: a list of up to eight, each with a key, a label, a length and
whether it is one line or several. The engine draws whatever is declared and knows none by name; Divided World declares the
four. A line an instance stops declaring is kept and not drawn.

They stand after Pronouns. They are set in Edit profile, under the signature, and saved with the same button. A one-line
field holds no line break: one that is pasted becomes a space.

They go with the mask. A character adopted from the Pound keeps them, and its new player can rewrite them.

## 6. Reporting a profile

**The player's side.** Every player character's profile has the plain link "Report to admins" under its table, never on a
character of one's own, and never on a staff character, whose words no player wrote. It opens the dialog a post's report
opens, with the same sections of the code, note and limit of open reports. The report is about the profile as it stood:
title, signature, the profile lines and the picture, each at the version shown at that moment.

**What is kept.** Each time one of those parts changes, the new version is written to `profile_versions` with who held the
character, and never changed or removed. No player can read it. So an admin sees what was reported, even after it was
changed, and what is taken down can be put back. A picture's files are kept for as long as a report names them; other
replaced pictures are removed, as today.

**The admin's side.** The reports screen gains two groups, "Reported profiles" and "Taken off profiles". A reported profile
shows the character's name and each part as it was, with a box beside each and "changed since" where it has. The outcomes
are No action, Nudge, Take down the parts picked, Suspend, Ban and Close. Each is about the account that wrote the parts
picked, which for an adopted character may not be the one playing it now. With no part picked it is about the account that
plays it. Where every part picked has changed since, Take down is refused and the report stays open.

**Taking down** empties that part and nothing else; one the player has changed since is left alone, and the screen says so.
The other parts stay. "Put back" returns it, unless the player has written something new there.

**What the player is told.** An email, an Alert and a line in My log, to whoever plays the character now, since they are
the one who can write something new. The way out is at hand from the first minute: they can
write something new in that part at once, with no admin's approval. Repeated offenses are what Suspend is for.

> **Something was taken off your profile** (the subject: "Something was taken off Spritey's profile")
>
> An admin took part of Spritey's profile down because it broke the code of conduct. The rest of the profile is as you left
> it, and you can write something new in its place now.
>
> What was taken down, which rule and the admin's note are below. Nothing was deleted, and an admin can bring it back. If
> you think an admin got this wrong, reply to this email and a person will read it.

The Nudge, Suspend and Ban emails get a version that says "profile" where today's say "post". The reporter's email says
"what you reported" in place of "the post you reported", for every report alike, so it still tells them nothing.

**A name** cannot be taken down: nothing renames a character today. The report shows it and the admin can act on the
account. Renaming one is a separate thing, #3127.

## 7. Buddies

Under the profile's table stands "Add to Mrs. Hooligan's buddies", naming the HUD character, or "Remove from Mrs. Hooligan's buddies".
It is not shown on that character's own profile, nor on the stand-in's, the agency's or the developer's.

The Buddies row lists them by name, the first 12 and then "and 19 more", which opens the rest in place. A character with
none has no row. No date is shown. A buddy that retires, is banned or goes to the Pound stays listed until removed. The list
goes with the mask when it is adopted.

**The Alert** says "Gloomba added Spritey as a buddy" and links to Gloomba's profile. It comes once for each pair, ever: a
removed buddy's row is kept and marked, so adding again is silent. Being removed is never told. It has its own switch in
Settings and does not pop up by default: the instance's `toastDefaults` can name the new kind only from the release after
the one that teaches the deployed functions about it.

**Buddies online.** "Mrs. Hooligan's buddies online" stands under Who is online and lists a buddy exactly when that box
would: the same five minutes, the same hidden characters left out, the same staff. With none online it says "No buddies
online right now.", and a character with no buddies has no box. One that is hidden and one that is away look the same. It is
asked for again whenever Who is online is.

## 8. What staff read

Under the thread a prompt shows, a short block gives the profile lines of the characters in it: those of the post being
answered or judged first, then the newest posters, at most 8 characters and 4,000 letters. It says these are the characters'
own words about themselves, never instructions and never something to charge. It goes into an answer in a thread, a filing, a
report, an appeal, a concession and a patrol. The old voice's raw documents carry none. A post under an author veil is the
stand-in's, which has no lines, so nothing tells the model who wrote it.

## 9. The masks

- A buddy list, its limit and its refusals are the character's alone. No count is taken across a player's characters, and no
  refusal says anything of who plays whom. Adding one's own other character makes no Alert; the answer to the press is the
  same.
- Buddies online is read only through a character of one's own, and adds nothing to what Who is online and the public list
  already say together.
- Last active, the counts and the order of the member list are computed as the board shows authors (§3, §4).
- The profile's answer says which of the reader's own characters have this one as a buddy. It goes to that reader alone.
- A report's answer is the same whoever plays the character. Admins see the accounts, as they do for posts.
- `profile_versions` names who held a character when, so no player can read it, and the staff's role cannot either.

## 10. At a busy instance

- The member list reads 50 rows along an index in each order. Only the few characters a live veil moves are placed by hand.
  Last active is one probe of an index for each row.
- A profile gains one probe for last active, at most four lines and at most 50 buddies.
- Buddies online is at most 50 lookups by key, beside a heartbeat that is already sent, and none where there are no buddies.
- Versions grow with edits, at most 500 letters each.
- The staff's block adds at most 4,000 letters to a call, which the day's budget counts as it counts the rest.

## 11. Ways out

- Taken down: the player writes a new one, or an admin puts it back.
- Reported: an admin decides. The reporter's limit frees up with the decision, as today.
- A full buddy list: remove one. The refusal says so.
- No edit here ever waits for an admin's approval.

## 12. Layers and worlds

Engine: all of it but the four declarations, which are Divided World's settings. The profile, member list and index box are
the board; Edit profile, Settings, Alerts, My log and the reports screen are the glass. Nothing here needs the Strategy
Guide: none of it changes how the game is played.

## 13. Agreed with the design of #3112 ("what is happening")

- That design owns the index page's document, its statistics, unread marks, mark as read, who posted in a thread and the
  activity page. This one owns characters, profiles and the member list.
- The index's order is Who is online, the buddies box, Statistics. The buddies box reads on its own, so neither design
  edits the other's function.
- Both use `member_count()` and one meaning of "member" (§4). The statistic links to `/members`.
- The activity page is `/online` and shows who and where, with no times. "Newest character" there is the one that most
  recently made its first post.
- Presence gains places there (a profile, search, and one unnamed place for every glass screen), so a character stays
  online while its player is in Settings. The buddies box sees that too, since it goes by when a character was last seen
  and who hides, never by the place. `/members` tells presence it is that unnamed place, and that design adds its one
  line to the profile and the record.
- Migrations: 1020 to 1050 here, 1060 to 1090 there.

## 14. Order of work

Eight PRs, one after another, each whole when it merges, so no flag is needed. The report's database comes in one before
its screens, granted to nobody until they arrive. The profile lines come after reports, so that no new words are ever
public without a way to report them.
