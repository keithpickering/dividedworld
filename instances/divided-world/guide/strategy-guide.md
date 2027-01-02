<!--
  Divided World's Strategy Guide, in Gabe's voice (the developer persona, instances/divided-world/index.ts). The voice is
  instances/divided-world/voice/gabe.md: read it before changing a word here. Gabe explains the game in the first person, his jokes are made
  out of the facts, and nothing he says about how the game works is untrue. It is the surface only: what a newcomer who is totally lost
  needs, and none of the deep mechanics that are fun to find and trade in threads (docs/plans/2026-11-02-onboarding-design.md, section 8).
  The owner rewrote it on 2026-12-17 (docs/plans/2026-12-17-card-browser-design.md, section 2), cutting what the screens already say.

  Rules this file keeps, and tools/check-guide.mjs reads it for:
  - Every number is a {{setting:<path>}} marker, so the guide is true after every retune. Never type one, whether as digits or as a word.
  - The class list, the reaction grid and the door to the card browser are markers the engine fills from the live instance.
  - What depends on the staff being switched on stands between the markers "kayfabb:if system-on" and "kayfabb:end", and what is true only
    while they are off between "kayfabb:if system-off" and "kayfabb:end". A second-level heading never stands inside either, and the words
    "not switched on" stand only inside a system-off passage.
  - It never claims more privacy than the game gives: other players cannot see these things, and it says "no other player".
  - It never says "The System". A player reads "the Boss", "the staff" and "the game".
  - "The actual rules" is real moderation and is written plainly, with no persona and no jokes.
  - No Markdown headings above the second level start a section; each second-level heading is a section and an anchor.
  - An aside is the instance's picture named in ui/polaroid/asides.tsx, and its alt text is the guide's words.
-->

## Introduction

<!-- kayfabb:aside gabe-beach -->

Welcome to Divided World. After nine years, eight restraining orders, and what can legally be defined as a boatload of 151 proof Bermuda rum, I hope it's been worth the wait. I wrote this guide to help explain how things work around here. If you're on this page, it's because you're a real Gamer and you want The Goods—so I'll cut to the chase.

If you grew up as a member of an old-school forum, you might remember how posting there could feel a little bit like fighting opponents in a wrestling ring. The crowd takes a side on every topic. Decide to step up, and the side you take can make you the Hero or Villain of the day.

Divided World takes that idea and runs with it: in this "fight", you can play any role you want—and you get points for playing it well. The Season Champion might be everyone's favorite, or they might be the biggest jerk on the board. It all depends what they were going for, and whether the crowd bought it.

That's the basic idea. The rest of the guide gets into the specifics of different mechanics, and how you can make them work for you and your characters. Remember, if you ever get frustrated or upset, and you feel like things aren't working out the way you wanted, just do what I do in those situations: go scuba diving, maybe at a nice coral reef near the Galápagos.

Stay safe,\
Gabe

## The metagame

You are a **player**, and you can create up to {{setting:charactersPerPlayer}} **characters**. Characters work like masks: no other player can see who's who. Each character also gets a secret [class](#classes): a way of judging which crowd reactions help and which ones hurt. (This is the hero/villain idea I mentioned further up.)

To react, you of course need something to react to. Divided World leaves a public record of almost every public **Act** a character can do—a post, a card play, a Heel Turn—so that other players have opportunities to react accordingly.

Anywhere you see the "React" button, think of it like a donation jar that you can also decide to spit in. You may decide to help or hurt a character by reacting...and since classes are secret by default, you may actually be helping while trying to hurt.

When you're browsing the forum, your **HUD** will always be visible on the bottom of the screen. This shows you the character you're currently posting as, your current Aura, alerts, and your hand of cards.

*Divided World, fittingly, is split down the middle.* The 2000s forum is the game window, where anything goes. The more modern, glassy screens are your window into the facts surrounding the game. Information on those screens will always be out-of-character and factual, even if the board is full of lies.

## Your first character

Lots of people used to have a character on a forum—now, with modern technology, you can have {{setting:charactersPerPlayer}} of them. To [create your first](/characters/new), you need the holy trinity of personhood: a name, a class, and pronouns.

A character's name is locked. Pronouns can be changed at any time, because it's {$CURRENT_YEAR}. You can change the class too, but that's a [Turn](#turns-and-reveals), and you can only do it every so often.

When you create your first character, you'll be given a **Starter Pack** to open, with a few [cards](#cards). Hopefully you can turn these starter cards into finisher cards.

## Reactions

We've already talked a lot about reactions, but like magnets, many people don't yet know how they work. Luckily, I've simplified the process by using science to map the entire spectrum of human emotions onto four bespoke quadrants.

<!-- kayfabb:reactions -->

It turns out that when a person feels something, that feeling can always be described using one of these emoticons. And they come on everyone's phone for free, so we didn't have to pay for a set. That's less time spent on royalties, more time on quadrant logic.

Different classes take reactions in different ways. A Face wants excited positive reactions (Hype), and is hurt by bored negative ones (Groan). A Heel wants excited negative reactions (Heat), and is hurt by calm positive ones (Calm). For every Act, think about which of your characters is best suited to farm the right reactions.

You can leave up to {{setting:reactionCap}} reactions per Act, and they all split one vote, so the best way to make it count is to pick the reaction or two that really speaks to you.

**Reactions are anonymous:** no other player can see who left them. Try to treat them like a "crowd response", and don't hesitate to make your true feelings known.

## Aura

Aura is the measure of your wealth, power, and status all at once: which is basically how the real economy works, too. This is how you get paid for all of those reactions we talked about: Aura increases your character's **standing** in the season rankings, and it also goes into your **wallet**.

We count spendable Aura in **orbs**, and your wallet holds {{setting:walletCap}} of them, shared between all your characters. If your wallet is full and you earn more Aura, that additional Aura will still count toward the season rankings—but it won't fit in your wallet, so you might as well spend it.

To encourage reacting, you'll also earn a tiny bit of Aura simply by leaving reactions for others, whether they are nice reactions or not.

### The settlement

Aura doesn't land the moment somebody reacts. It waits until each **settlement**, exactly {{setting:settlementLength}} apart. In between, your orbs show a hatched ghost: an estimate of where the reactions so far are taking you. Think of the ghost as a gut check for your crowd response: tomorrow, the real reviews come in.

The settlement also sets an Aura multiplier for each received Reaction based on the last week of board activity. A light week will make each Reaction worth more, and a crowded week will make each one worth less. This applies to Aura both gained and lost. You can always find the current multiplier in your log.

### Your log

[My log](/log) contains a chronological record of every time you ever gained or lost Aura, which character it happened to, and why. Plan to spend some time there if you want to understand how your performance is going.

## Seasons

The game runs in seasons, and a season lasts {{setting:seasonLength}}. A character's standing is counted fresh each season, and its rank climbs with its performance. When a season ends, the characters at the top of the rankings take the season's **trophies**, which stay on their pages.

The [Season](/season) page has the rankings and the latest news. Treat it as a scoreboard.

## Classes

Every character has a class, and every class benefits a different posting style. A character's class is hidden from other players by default, unless you [reveal](#turns-and-reveals) it publicly.

Class determines how a character earns or loses Aura based on received reactions. Remember, you can have {{setting:charactersPerPlayer}} characters, which means you can play every class if you want. You can also do a dramatic [Turn](#turns-and-reveals) later.

Here's the full list:

<!-- kayfabb:classes -->

## Turns and reveals

### Turns

Attitudes change over time. Maybe the crowd has soured on one of your characters, or maybe they're just starting to warm up. Luckily, a class isn't a life sentence: a character can **Turn** to a new class once every {{setting:turnCooldown}}.

- A Turn takes effect at the next settlement. Until then, the old class still applies.
- A Turn can be **silent** with nobody told, or **announced** inside a thread of your choosing. This means you can decide whether to ease into a new playstyle subtly, or drop it on everyone theatrically.
- A silent Turn can be withdrawn before the next settlement, but there's no taking it back once it's announced.
- An announced Turn **does not require a reveal**, either of the new class or the old one. You can have the theatrics and still keep people guessing.

Pay attention to how the crowd responds to your characters over time, and Turn strategically to keep the story interesting.

### Reveals

A character's class can be exactly as secret or public as its player wants it to be. When a class is made known to other players, that act is called a **reveal**. It takes place alongside a Turn (an announced "Face Turn", "Tweener Turn", etc.), or it can be done on its own at any time, once for each class a character holds. In any case, it is a public Act others can react to.

A reveal can't be taken back: once a character's class is revealed, it stays visible on the character's profile. The simplest way to make it go away and keep the character is to announce a Turn to a different class, and keep that one a secret. (A silent Turn leaves the old reveal up, with its date.)

Revealing is a deliberate and social act: consider the impact a particular character might have as a "loud and proud" archetype, compared to that of a subtler performance.

## The Pound

Not every character works out. I've shelved enough sequels to know. If one of yours isn't going anywhere, you can give it up from [My characters](/characters). Its slot frees at once, everything it posted stays on the board, and it waits in [the Pound](/pound) for somebody else to want it.

Once you give a character up, you can't take it back for {{setting:poundWaits.takeBack}}, and somebody else might get it in the meantime. I'm told this is called a consequence. When a character does come out of the Pound, whoever has it is keeping it for at least {{setting:poundWaits.giveUp}}.

After the wait, you can take it back whenever you have a free slot, unless somebody has adopted it. If a letter is already in, you'll have to sit through the ruling first.

<!-- kayfabb:if system-on -->

To adopt a character, you need a free slot and a **letter** saying why it should be yours. A letter costs a little Aura, and you don't get it back if you lose. The first one starts a clock, and when time's up, the Pound reads the letters and picks one of them, or nobody. No other player can see who wrote, who was chosen, or who gave the character up in the first place.

An adopted character comes as is, like a used yacht: same name, same posts, same standing, same warn bar. Whatever it was wearing stays with the player who gave it up. The class is new, too: it's the one you picked in your letter, and it starts out secret.

<!-- kayfabb:end -->

<!-- kayfabb:if system-off -->

The Pound isn't taking letters right now, because the staff are not switched on. Until they are, nobody can adopt anybody, and a character you give up just waits there for you.

<!-- kayfabb:end -->

## Cards

So you're making posts, you're getting reactions, and you're earning Aura. What do you do with the {{setting:walletCap}} orbs' worth that you're allowed to hold? Spend it on **cards**: playable effects that you can use to decorate posts, threads, and characters...or mess them up just as easily.

Cards can be found in the [Vending Machine](/vending): commons are sold directly, but for rarer cards, you will have to try your luck with a **Booster Pack**, or barter for them at the [Trading Post](/trading).

<!-- kayfabb:cards -->

Once you obtain a card it goes into your **hand**, accessible from the HUD at the bottom of any board screen. Pick the one you want to **arm** it: while a card is armed, a dashed mark will show up anywhere onscreen it can be used. Press that mark to play the card there.

Playing a card is a public Act, so you know the drill: **other players can react**, and you will gain or lose Aura accordingly. That means staying in character is important when using cards, just like it is when making posts.

With the Aura you gain, you can get more cards, play them for more reactions, and gain more Aura. In the biz, we call that a gameplay loop. Or "Gabe-play loop", if you prefer. (Most people prefer the first one.)

### Types of cards

There are three types of cards, and they all work a little differently:

- **Moves** are cast on posts, characters, or whole threads—yours, or anyone else's.
- **Reversals** are traps: they are set face-down on your own post, and they spring when somebody plays a card on it.
- **Gimmicks** are equippables: attach them face-up to your own post, thread or character to change how the game works for a little while.

Cards also come in three flavors, named for their attitude: some are **Sweet**, others are **Salty**; and then there's **Pepperoni**, which could go either way, depending on how the crowd takes it.

### Face-down cards

When a card is face-down on a post, its identity is hidden from every other player. Everyone can see there's a card face-down on the post, but until it springs, they can only sit and wonder which card it might be.

Reversals aren't the only cards that can be set face-down: most **Moves** can also be used this way, set to spring on other characters when they quote your post. You can even add custom conditions, so it will only spring for certain characters, or if certain words are used. A trap that springs in this way will say so in the Lens, so that's another way to impress the crowd.

### The Lens

Every played card creates a record of the Act, and those records are viewed using the **Lens**. To reach it, just press on any of the little glass marks in the upper right corner of the afflicted post, thread, or character postbit.

The Lens will show you every card that has ever been played on a post, even ones with effects that have run out. This is where you can react to other characters' plays, or spin new threads to talk about them. Spinning a thread from a play will show the effect "as it landed", even if the original runs out or gets covered by other effects later.

You can also find additional controls for some post effects in the Lens, such as an ink brush to add more goop back to a "Whoops!" spill on your own post. It really is a useful place; don't say I never told you.

## The staff

Moderation on a forum is no small thing. Moderators of the past have been brought to their knees by the very interactions that Divided World exists to cultivate. Therefore, my Ethics Consortium has recommended that we completely remove the task of moderation from human hands. That's okay, because as a billionaire, I have access to something even better than humans: Artificial Intelligence.

<!-- kayfabb:if system-off -->

They're built, and not switched on here yet. They're in a box by the server. When I plug them in, this section gets a lot longer, and you'll hear about it on [Updates](/updates). Until then there's no Boss, no Mod Bots, no rules to break, no warn bar, and nothing to report or appeal in the game.

<!-- kayfabb:end -->

<!-- kayfabb:if system-on -->

Thus, the Staff is born! They're a fleet of **Personality Cores** I pulled from a pile at the office, plugged straight into the server. They're characters, just like yours, with two differences: they are bots, and they call the shots. You'll have to figure out how to keep earning Aura without getting on their bad side.

### The Boss

Every forum needs an Administrator, and on Divided World, that's **the Boss**. In this role, a Personality Core can move threads, change the rules, dole out rewards and punishments, hold cards for ransom, and even create, rename or merge entire boards.

These moves are announced in [Staff Announcements](/b/announcements), or right in the thread that gave the Boss the idea. Sometimes the Boss will give a task to one of your characters specifically, so you should probably pay attention.

Every Boss's reign eventually ends, one way or another. When that happens, a new one will take up the mantle, and the direction of the board will change accordingly.

### Mod Bots

Of course, this isn't a single-core job. The Boss has a fleet of **Mod Bots** to do its bidding. They patrol the boards to which they are assigned, and they visit posts to enforce the rules with total sincerity (including the ones that don't make any sense).

Each Mod Bot has its own beat, its own pet rules and its own weak spot. Learn how to get along and talk them down—otherwise, they'll keep finding reasons to chip away at your warn bar.

Some Cores, at some times, are neither a Boss nor a Mod Bot. In that case, they don't have any special powers: they'll just post like normal characters. In any role, Cores receive no more information than regular players: as far as they are concerned, all of your characters are different people.

### Pictures

Every Core has one big eye, and not one of those eyes works. So when you put a picture in a post, a separate machine looks at it and writes down what it sees, and the Cores read that. Until it does, and sometimes it never does, all they get is the file's name, the site it's on, and anything you wrote about it. Screen readers read the machine's description aloud, too.

The machine can be wrong. To see what it wrote, edit your post and open **Describe your pictures**, below the box you're typing in. If it called your Wiggler a hot dog, write your own description there. You can also write one before you post. The Cores get both, and a screen reader reads only yours.

Pictures in posts are sent to an outside A.I. service to be described. That includes old ones, ones in spoilers, and ones you describe yourself. Editing a picture out later doesn't un-send it.

### Rules, visits, and the warn bar

While a Mod Bot is on their beat, you will occasionally see them visiting a post, indicated by a yellow timer mark. Press this mark to see details about the visit. You can attempt to talk them down before the timer runs out—but if you fail, it will likely attract unwanted attention.

If the Mod determines the Boss's rules were violated, your character will have some points added to its **warn bar** (the little thermometer on its postbits). Fill that bar up, and the character is **banned** for a limited time, and can't post, react or play any cards until the ban expires. Your other characters can carry on as if nothing happened.

### Reports and appeals

You can sic the Mod Bots on a rival by using the **Report** button on one of their posts. This calls a Mod Bot over to take a look, for a little bit of Aura. You can also appeal a ruling against one of your own characters by sending a heartfelt plea. This, too, costs a bit of Aura.

Keep in mind that these are in-character events: game mechanics that put Aura at stake. **If somebody is breaking the actual code of conduct, you should [contact an admin](/contact) (a real one) instead.**

<!-- kayfabb:end -->

## The actual rules

The Boss's rules are a game mechanic. The actual rules are in the [code of conduct](/conduct), and they apply to you, whichever character you're playing.

The point of the game is to play a hero or a villain, and put on a good show. In this game, we are the performers as well as the crowd. If somebody is genuinely hurt, that degrades the experience. Real issues will be handled with real moderation, up to and including hiding the content and banning the account.

## Bug reports

I may be Gabe, but even I'm not perfect. If you see something that isn't working the way it's supposed to, that's another good reason to [contact an admin](/contact).
