Record, written 2026-12-27.

# The intro post for other forums

The owner's post introducing Divided World on other forums, its pictures, and what its words were checked against. The words
are the owner's, with the changes below proposed to them.

- `post.bbcode`: the post, ready to paste. It uses `[center]`, `[img]`, `[url]` and `[i]` alone, so any old board reads it.
  The video is the teaser, https://youtu.be/69iQBpGvX38, and the Effects Deck is https://youtu.be/0FWXDekkbKY.
- `logo.mjs`: films the logo, the Effects Deck's end card with its six themes opening one over another, slowly and in a loop.
- `draw.mjs`: draws the headings, divider, buttons, rating, portraits and the video's still.
- `gifs.mjs`: cuts the GIFs from takes of the site.
- `preview.mjs`: draws the post as a forum would, light and dark, as one file.

The pictures are in `instances/divided-world/ui/public/intro/`, which the site serves at `https://dw.gripe/intro/` once this is
on main and deployed. Their names must not change after the post is up, because the threads name them.

## The takes

`gif-whoops` and `gif-adflock` are cut from the Effects Deck's previews of 2026-12-21
(`docs/research/2026-12-21-effects-deck/`), which show the whole play with the card's name on it: the ad's own shots of those
cards last under a second. `video.png` is a frame of the teaser that the owner chose
(`teaser-frame.jpg`), with a play button on it.

The rest were filmed on 2026-12-27 from the short ad's branch (PR #2724) with its `close.mjs`: `insult`, `curtains` and
`warnings` as they stand there, and `rosterSix`. `rosterSix` is the ad's `roster` held 2 s in place of 1.5 and ended wider, at
zoom 2.35, so that all six names show:

    [[0, up], [0.36, { ...up, zoom: 4.7 }, 'drift'], [1.5, wide, 'glide'], [2, wide, 'drift']]
    wide = { x: select.x + 40, y: select.y - 106, zoom: 2.35 }

## What was changed, and why

| The draft | The post | Why |
|---|---|---|
| "nobody can see who's who" | "no other player can see who's who" | An admin can, on the links page (`engine/ui/admin/Links.tsx`) |
| React beside "a post, a poll vote, a played card" | "a post, a played card, even a Heel Turn" | A poll or a vote in one is refused a reaction: "a poll is not reacted to; react to the post" (`supabase/migrations/0620_reactions_in_turn.sql`) |
| Boos would end a Face's career | a Technician's | Boos are Heat. A Face loses to Groan, and Heat even pays it the crowd floor. Heat is what a Technician loses to (`classes/face.ts`, `classes/technician.ts`) |
| Aura "enters your wallet as Orbs" | "enters your wallet once a day, as Orbs" | It lands at the daily settlement (`settings.ts`, `settlementLength`) |
| "The highest performer ... gets a Trophy" | "The highest performers ... get Trophies" | First, second and third each get one (`trophies.ts`, `seasonPlaces`) |
| a Turn "every 3 weeks" | "once every 3 weeks" | 21 days is a cooldown, not a schedule (`turnCooldown`) |
| set cards face-down "on posts" | "on your own posts" | A card is set face down on your own post alone (`engine/rules/cards.ts`) |
| (nothing) | the last line: 18 and older, and real people handle real problems | Registration asks for 18 or older, and the draft read as though robots do all the moderating |

Checked and left as written: 6 characters; the 6 classes and their names; Heat, Hype, Groan and Calm; three-month seasons; the
leaderboard; a Heel paid by boos; a card spent when played, and its play open to reactions; over 50 cards (58); cards equipped
to a character for a while; patrols, changing rules and the warn bar; talking a Mod Bot down during a visit; open source.

`gif-warned` was cut again on 2026-12-30, once the warn bar was a thermometer that bursts, from the `burst` shot of
`docs/research/2026-12-29-social-thread/film.mjs`. Its name is the same, so the post is too.

The rant about Mario fangames that ends the post was GPT-2's own output in the draft. The owner wrote the one that stands
there now, on 2026-12-31. Each word tips FanGaME into another memory: a keyboard is a phone's 12 keys, "when pressed" is an
automated queue, and "booth" is Abraham Lincoln's assassination.

The content rating under the buttons is the owner's idea, added on 2026-12-31: a game's rating label whose MATURE is MARIO.
FanGaME's portrait got a ribbon with his name the same day, because nothing before his part of the post says who he is.

The owner posted it on 2026-12-31 as "DIVIDED WORLD: Fight Your Friends", with the final cut of the teaser and closing lines of
their own. `post.bbcode` is the post as it went up, so the last row of the table above tells of a line since rewritten.

## What the links need first

- **Join now:** registration is by invite, and an invite opens one account. A stranger who presses it cannot get in until an
  admin opens registration.
- **Strategy Guide and Card Guide:** both showed a signed-out reader only "The board is for players. Sign in to read it." The
  owner had them opened the same day (issue #2731), on the same branch as this post.
