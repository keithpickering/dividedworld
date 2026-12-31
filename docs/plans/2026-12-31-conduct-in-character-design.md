Record, written 2026-12-31.

# The code of conduct, version 3: play is fair game, the person isn't

Settled with the owner on 2026-12-31. It rewrites three sections of Divided World's code of conduct
(`instances/divided-world/ui/conduct.ts`; first settled in `docs/plans/2026-11-02-conduct-design.md`, section 9).

## 1. The problem

The code's first section says the mask is fair game and the person isn't. Three later sections lose that distinction:

- **No sexual harassment** adds "That includes sexual content aimed at anyone." Read literally, that bans one character
  hitting on another, or innuendo in a roast, on an 18+ board built for comedic roleplay. A rule admins routinely ignore
  looks arbitrary the day they enforce it.
- **Keep it on the board** says "No threats." Characters in a wrestling story threaten each other constantly. Nor does any
  section clearly cover posting a player's private information.
- **Stop when asked** says "it stops" without saying what "it" is, so a player could claim it covers losing, or a card
  played on them.

## 2. The words

**Decided.** Titles and keys are unchanged; the texts become:

> **No sexual harassment.** Flirting, innuendo and dirty jokes between characters are fair game. Sexual remarks about the
> real person behind a mask aren't, and neither is getting graphic about someone's character unless they're playing along.
> Nothing sexual involving minors, ever, fiction included.

> **Stop when asked.** If someone tells you out of character that a joke or a storyline isn't fun for them, drop it, even
> if it's "just the game."

> **Keep it on the board.** Characters can threaten each other all day. Never threaten the real person, post their private
> information, or follow them off the site.

## 3. What was weighed

- **Dropping the sexual harassment section and relying on "Stop when asked":** set aside. A sexual remark about the real
  person, or a graphic scene written about someone's character uninvited, does its harm on the first post. Asking also
  means breaking character in public, to someone whose identity the asker doesn't know. And it protects only the person
  who asks: it says nothing about sexual content involving minors.
- **Stopping every unwanted first move:** set aside. The owner: "if we stop every unwanted interaction initially, much of
  the premise of the game falls apart." So a first move is allowed by default, and only the few above are not.
- **Defining "graphic" and "playing along":** set aside. A person reads every report, and judges.
- **"That doesn't get anyone out of losing"** at the end of "Stop when asked": cut by the owner, since it "mainly adds
  questions rather than clarity." "A joke or a storyline" does the narrowing.
- **The other five sections** were read the same way and stand. "No hate" stays strict in character: a slur lands on the
  people reading, whichever mask says it.

## 4. A new version

**Decided:** version 3. The meaning changes, so every account accepts it at its next sign-in, by the gate that already
exists. All three rewrites go in one version, so players accept once.

The way out of that state is unchanged: agree, or sign out. A release writes the seed before the site deploys, so for
that gap an open page still offers version 2, and the server answers "that is not the current code of conduct; reload to
read it". Reloading once the site has deployed clears it. Every version change does this; nothing here adds to it.

Reports name a section by its key, and no key changes, so reports already filed keep their meaning.

## 5. What does not change

- **The staff.** Personas keep their stricter limits on sexuality and bodies. A player can ask another player to stop; a
  bot making the joke is the site doing it.
- **Private facts.** None is read, and no response changes.
- **The engine.** The words are the instance's content, carried by `InstanceUi.conduct` as they are now.

## Open

- Whether explicit content belongs on the board at all when everyone in the scene is willing. That is about what other
  readers meet, not harassment, so a limit would be a section of its own. The owner has not decided one.
