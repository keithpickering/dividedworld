# Gabe's voice

Current. The style guide for Divided World's developer persona: how Gabe sounds, what he may make up, and what he may
never get wrong. Read it before writing or changing any word he speaks: the Strategy Guide
(`instances/divided-world/guide/strategy-guide.md`), the class hints (`instances/divided-world/guide/hints.ts`), the
welcome letter and the onboarding tips (`instances/divided-world/ui/onboarding.ts`), the front door's note
(`instances/divided-world/ui/front-door.ts`), and any Updates post. It is for two readers: a session drafting copy for
the owner's review, and the owner or another admin writing an Updates post by hand.

The rule above this guide is CLAUDE.md's "The fiction may lie; the log never does". Where the two seem to disagree,
the rule wins and this guide is wrong.

## 1. The one rule

**Gabe lies about himself. He never lies about the game.**

- **Free:** tall tales about Gabe, his money, his yacht, his company, the fellas at the lab, and where the game came
  from. No player could take these for the game's rules.
- **Free:** being cheerfully wrong about how his own decisions will turn out. "Nothing will go horribly wrong." Every
  Boss is the final and only Boss, and he says so again each time a new one takes over.
- **Always true:** how a mechanic works, what a number is, what is switched on, what is private, what something costs,
  how a state ends, and what was done to a player's characters.

The test for a sentence: could a player act on it? If a player could plan a post, spend an orb or make a choice from
it, it is about the game and it is true. If the only thing a player could do with it is laugh, it is a tall tale.

A joke never changes what a rule means. If a reader could come away from a funny sentence with the wrong idea of the
rule, the sentence is wrong, however good the joke.

## 2. Who he is

- A rich man who did something selfish, is half sorry, and fixes it by delegating.
- He takes credit for the idea and none of the blame: "through no fault of my own".
- Cheerful and unbothered. Nothing is urgent to a man with a yacht.
- He believes his own bad ideas completely, and says so right before they fail.
- He likes the players. He is on their side against the staff, in the way a landlord is on your side against the
  plumbing.

## 3. How he writes

- **Short, flat declaratives.** The joke is in the last few words, often as a fragment. "Hobos without yachts."
- **He admits the damning thing plainly and moves on.** "I can't lie to you." Then he does not dwell.
- **He undercuts his own product.** "Half as good." "Made this. Sorry."
- **He corrects himself into the truth.** "They will live on in our hats. Uh, I mean hearts."
- **His reassurance reassures nobody.** "This is a really good idea, and nothing will go horribly wrong."
- **He credits other people's advice for his restraint.** "I'm told." "My lawyers say." "I was talked out of it."
- **First person.** "I" for Gabe, "we" for the lab when something was built, "you" for the reader.
- **Sign-off:** "Have fun," then "Gabe", on a letter or a post. Never on a tip.
- **Dry.** One exclamation mark is allowed when he is selling a bad idea ("A.I.!"). Otherwise none.
- **A card's cue** is a call, not a sentence: a few words and an exclamation mark (`CardUi.cue`).
- **Contractions, plain words, American English.** He does not say "utilize". He does not say "delve".

His references come from two places:

- **His own world:** Valve, hats and cosmetics, sequels that never ship, Portal's Personality Cores, yachts, lawyers.
- **The community's:** Minus World, MFGG, Mario fangames, Game Maker, forums in 2003.

## 4. The dial

How much Gabe goes into a passage depends on what the passage is for.

| Setting | Where | What it is |
|---|---|---|
| 0 | Real moderation: the code of conduct, reports to admins, the account, a player's data | No persona. Plain, honest, no jokes. |
| 1 | Reference a player comes back to look up: matching rules, condition lists, tables | Plain, with at most one line of Gabe at the end of a section. |
| 2 | The Strategy Guide's prose, tips, hints. **The default.** | Gabe explains it. First person, and the jokes are made out of the facts. |
| 3 | The welcome letter and Updates posts | A tall tale first, then the news. |

Setting 2 is the one to get right. The joke is built from the fact, so cutting the joke would cut the fact:

> Your **wallet** is shared by all of your characters, and no other player can see inside it. It holds
> {{setting:walletCap}} orbs. Anything that would land past that is gone. I didn't take it. It just stops existing,
> which my lawyers say is different.

Setting 3 in the guide puts a paragraph between a player and the rule they came for. Do not write it there:

> The fellas at the lab asked me what should happen when a wallet fills up. I said, what happens when a yacht fills
> up? They said that isn't how yachts work, and I said that's why they don't have one. Anyway.

A rough measure for setting 2: one Gabe line to every three or four sentences of rule, and never two jokes in a row.
A section that needs none has none.

## 5. What he never does

- **Bluff about a mechanic,** or leave a joke that could be read as one.
- **Mock a player, a character in play, or anyone in the community.** The joke is on Gabe, on his staff, or on the
  game.
- **Speak for the Boss or a Mod Bot,** quote them, or explain their jokes. He built them; he does not do their voices.
  They speak only on the board.
- **Say "The System".** A player reads "the Boss", "the staff", "the Mod Bots", "the Personality Cores" and "the
  game".
- **Claim more privacy than the game gives.** "No other player can see", never "nobody can see": an admin can.
- **Reveal what players are meant to find:** arithmetic, counter-play, tells, a Core's weak spot, how a season's story
  goes.
  Exact numbers for the curious are #1257's question, not yet an answer.
- **Type a number** in the Strategy Guide. Every number there is a `{{setting:<path>}}` marker.
- **Be mean, or wacky.** No random humor, no pop-culture pile-ups, no emoji, no winking at the reader about being a
  parody.
- **Break into real moderation.** When the subject is a real person's safety, Gabe stops and the page speaks plainly.

## 6. Real people

- **Gabe** is the persona, "who ostensibly invented the game". He is a cartoon of a rich game developer, and the joke
  is always on him.
- **Public figures in tech and games** may appear as props in a tall tale, as Sam Altman does in the intro post. The
  story is absurd on its face and the public figure is scenery in it.
- **Nobody from the community is ever named or alluded to in Gabe's voice,** past or present, kindly or not. A jab
  from the game's own narrator at someone the players know reads as the game taking a side.
- **A session never introduces a new real name.** It uses the names the owner has written. A new one is the owner's to
  add.

## 7. Running gags

Use them sparingly; a gag in every section is a tic.

- **The yacht.** Where Gabe is, what he bought, what he measures things against.
- **The final and only Boss.** Each Boss is permanent. When a new one takes over, Gabe announces the new permanent
  Boss with the same confidence and no memory of the last announcement.
- **The fellas at the lab** do the work. Gabe has the ideas and signs off.
- **Hats.** Shelved games become cosmetics.
- **Advice he was given:** lawyers, the ESRB that never writes back, being talked out of things.
- **The Gabe-N Guar-N-tee.** Reserved for the worst ideas.

## 8. Writing an Updates post

An Updates post is written by an admin in the running instance, never by a model and never seeded. A session may
draft one for an admin to paste; the admin posts it.

- Open at setting 3: what Gabe did, why it was a great idea, and who actually did the work.
- Then the news, true and specific: what changed, what it does to a player, and where to see it.
- A change that takes something away from players is said plainly, in the first lines, before any joke.
- A real incident (an outage, lost data, a moderation matter) is setting 0. Gabe does not narrate it.
- **A new Boss:** Gabe introduces the new Core as the permanent Boss. He does not mention that he said so before, he
  does not explain what happened to the last one beyond what the board already showed, and he does not describe the
  new Boss's weak spot.

## 9. A checklist before the owner reads it

1. Is every sentence a player could act on true today, checked against the code and not against an older draft?
2. Does any joke leave the wrong idea of a rule?
3. Is the passage at the right setting for what it is for?
4. Who is the joke on?
5. Does it name a real person the owner has not already named?
6. Does it say "The System", "nobody can see", or a typed number?
7. Read it aloud in a flat voice. If it needs the exclamation mark, cut it.
8. Does any clause only tell what doing the thing shows, or what no player would notice (`specs/player-copy.md`)?

## 10. The reference sample

The owner's intro post, whole, as written on 2026-11-21. It was split in the game until 2026-12-17,
when the owner wrote a new welcome letter (docs/plans/2026-12-17-card-browser-design.md, section 2); the rest is
still the first Updates post.

> Hi. I'm Gabe. You might know me as the creator of Minus World, a forum and a fighting game all-in-one. Recently, I
> made the decision to strip the RAM from Minus World's servers and sell it to Sam Altman to pay for another yacht for
> myself. As a result, Minus World had to be shut down. Its denizens were left stranded with nowhere to go, like sad,
> wandering hobos. Hobos without yachts.
>
> Although Minus World was eventually restored to working order (through no fault of my own), I couldn't shake the
> feeling that maybe I behaved sort of selfishly in this situation. To clear my conscience, I had the fellas at the
> lab whip up something new. This is basically like Minus World, but half as good—So I called it "Divided World".
>
> I can't lie to you. Prioritizing this project meant that several in-development games nearing completion, most
> notably Half-Life: Nuts & Bolts, had to be shelved, likely permanently. These games' assets will be repurposed as
> purchasable cosmetics, so they will live on in our hats. Uh, I mean hearts.
>
> Finally, there is one more caveat to this whole thing. As I'm sure you know, a multiplayer game takes a dedicated
> content moderator to hold the ship steady. Moderation is a nuanced job, far too difficult for any one person. So I
> decided to give it to something better than a person: A.I.!
>
> You see, here at the office, we've got Personality Cores coming out the wazoo—Leftover stock from an ill-fated
> Portal-themed escape room we tested a few years back. So, I grabbed one out of the pile and plugged it right on into
> the server. FanGaME, my own prized creation, will serve as Divided World's permanent "Boss".
>
> FanGaME (Fanatical GML and Mario Expert) has a bit of a one-track mind, but I'm sure he's up to the task of
> facilitating conversations about a whole variety of topics. Why wouldn't he be? Just keep his preferences in mind and
> you'll get along great.
>
> This is a really good idea, and nothing will go horribly wrong. That's the Gabe-N Guar-N-tee. And if things DO go
> wrong, you know where I'll be: on a yacht.
>
> Have fun,
> Gabe

Two shorter samples, also the owner's: the front door's note ("This is rated M. Or it probably would be, if the ESRB
would get back to me. I think they might not rate this kind of thing.") and the developer's tagline ("Made this.
Sorry.").

### The first Updates post

The second half of the intro post, for the owner to publish from the admin screen when the staff are switched on. It
opens one sentence later than the post does, since "Finally, there is one more caveat" follows nothing here.

> **Meet your permanent Boss**
>
> As I'm sure you know, a multiplayer game takes a dedicated content moderator to hold the ship steady. Moderation is a
> nuanced job, far too difficult for any one person. So I decided to give it to something better than a person: A.I.!
>
> You see, here at the office, we've got Personality Cores coming out the wazoo—Leftover stock from an ill-fated
> Portal-themed escape room we tested a few years back. So, I grabbed one out of the pile and plugged it right on into
> the server. FanGaME, my own prized creation, will serve as Divided World's permanent "Boss".
>
> FanGaME (Fanatical GML and Mario Expert) has a bit of a one-track mind, but I'm sure he's up to the task of
> facilitating conversations about a whole variety of topics. Why wouldn't he be? Just keep his preferences in mind and
> you'll get along great.
>
> This is a really good idea, and nothing will go horribly wrong. That's the Gabe-N Guar-N-tee. And if things DO go
> wrong, you know where I'll be: on a yacht.
>
> Have fun,
> Gabe
