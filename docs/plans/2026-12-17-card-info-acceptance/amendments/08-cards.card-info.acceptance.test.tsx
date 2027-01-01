/* A `.tsx` file though it holds no JSX: the cards' UI imports components, which `test:engine`'s plain node cannot load, so it runs here, under jsdom. */
/**
 * The owner's words for Divided World's 57 cards (docs/plans/2026-12-17-card-info-plan.md, Task 2): the copy drafted and
 * reviewed with the owner on the review page, exported here. Every string is what the screens show under the instance's
 * default settings. This file is the only copy: a build never edits it, and a string it finds wrong is an amendment.
 */
import { describe, expect, test } from 'vitest';
import { cardFacts } from '../../../engine/ui/cards/facts.ts';
import { instance } from '../index.ts';
import { instanceUi } from './index.ts';
import { cardsUi } from './cards.ts';

interface Entry {
  readonly key: string;
  readonly name: string;
  readonly rows: Record<string, string>;
  readonly faceDownNote: string | null;
  readonly effect: string;
  readonly summary: string;
  readonly tagline: string;
}
const settings = instance.settings;
const kinds = instanceUi.copy.cardKinds;
const uiOf = (key: string) => cardsUi.find((u) => u.key === key);

/** Each card the instance has, with its words, or what is wrong with how they are joined. */
const each = <T,>(read: (entry: Entry, key: string) => T | undefined): T[] => instance.cards.flatMap((rules) => {
  const entry = COPY.find((c) => c.key === rules.key);
  return entry === undefined ? [] : [read(entry, rules.key)].filter((r): r is T => r !== undefined);
});

describe('Divided World\'s cards in the owner\'s words', () => {
  test('[holds] the copy has one entry for each card, and no other', () => {
    const keys = COPY.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect([...keys].sort()).toEqual(instance.cards.map((c) => c.key).sort());
    expect(instance.cards).toHaveLength(59);
  });

  test('every card\'s rows are the copy\'s, value for value', () => {
    const wrong = each((entry, key) => {
      const rules = instance.cards.find((c) => c.key === key)!;
      const ui = uiOf(key);
      if (ui === undefined) return `${key}: no CardUi`;
      const rows = cardFacts(rules, ui, settings, kinds).rows;
      const said = Object.fromEntries(rows.map((r) => [r.key, r.value]));
      const keys = Object.keys(entry.rows);
      const same = rows.length === keys.length && keys.every((k) => said[k] === entry.rows[k]);
      return same ? undefined : `${key}: ${JSON.stringify(said)} is not ${JSON.stringify(entry.rows)}`;
    });
    expect(wrong).toEqual([]);
  });

  test('every card\'s face-down explanation is the copy\'s note, and absent where the copy has none', () => {
    const wrong = each((entry, key) => {
      const rules = instance.cards.find((c) => c.key === key)!;
      const row = cardFacts(rules, uiOf(key)!, settings, kinds).rows.find((r) => r.key === 'faceDown')!;
      const said = row.explain ?? null;
      return said === entry.faceDownNote ? undefined : `${key}: ${JSON.stringify(said)} is not ${JSON.stringify(entry.faceDownNote)}`;
    });
    expect(wrong).toEqual([]);
  });

  test('every card\'s effect is the copy\'s', () => {
    const wrong = each((entry, key) => {
      const said = cardFacts(instance.cards.find((c) => c.key === key)!, uiOf(key)!, settings, kinds).effect;
      return said === entry.effect ? undefined : `${key}: ${JSON.stringify(said)} is not ${JSON.stringify(entry.effect)}`;
    });
    expect(wrong).toEqual([]);
  });

  test('every card\'s face line is the copy\'s summary', () => {
    const wrong = each((entry, key) => {
      const summary = uiOf(key)?.summary;
      const said = typeof summary === 'function' ? summary(settings) : summary;
      return said === entry.summary ? undefined : `${key}: ${JSON.stringify(said)} is not ${JSON.stringify(entry.summary)}`;
    });
    expect(wrong).toEqual([]);
  });

  test('every card\'s tagline is the copy\'s', () => {
    const wrong = each((entry, key) => {
      const said = uiOf(key)?.art.tagline;
      return said === entry.tagline ? undefined : `${key}: ${JSON.stringify(said)} is not ${JSON.stringify(entry.tagline)}`;
    });
    expect(wrong).toEqual([]);
  });
});

/** The copy, one entry per card. */
const COPY: readonly Entry[] = [
  {
    "key": "4d-chess",
    "name": "4D Chess",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Salty",
      "type": "Reversal",
      "landsOn": "Your own post",
      "lasts": "Until it springs, or 7 days (then back to your hand)",
      "max": "1 per post",
      "faceDown": "Set only",
      "extra": "None"
    },
    "faceDownNote": "Everyone sees a card back on your post. It springs once, the first time what EFFECT names happens.",
    "effect": "Pick a Move (uncommon or lower) and a reaction type. When that Move is played on your post, each matching vote on it earns you a vote. If one of your own characters plays it, it still springs and pays nothing.",
    "summary": "Set face down. Name a Move (uncommon or lower) and a reaction; matching votes on it here earn the card's player a vote.",
    "tagline": "Get paid for the Move you saw coming."
  },
  {
    "key": "adflock",
    "name": "AdFlock",
    "rows": {
      "rarity": "Rare",
      "alignment": "Salty",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "No limit",
      "max": "1 per post",
      "faceDown": "Can set",
      "extra": "None"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Cover a post with pop-up ads, which can be dragged and/or closed. Some close buttons are false. Some ads have minigames, and some play music. Every reader gets ads, the author included, and a fresh load always brings them back.",
    "summary": "Covers a post with pop-up ads that come back on every load. Drag them aside or close them, if the button is honest.",
    "tagline": "Let the pop-ups loose."
  },
  {
    "key": "autocorrect",
    "name": "Autocorrect",
    "rows": {
      "rarity": "Common",
      "alignment": "Pepperoni",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "Until the author peels it",
      "max": "3 per post",
      "faceDown": "Can set",
      "extra": "+0.25 per 100 characters it covers, 1.00 at most"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. A set one waits for a quote whose own words hold its phrase. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Find and replace a word or phrase within a post, anywhere it occurs, with a magic marker and masking tape. The tape can be lifted, allowing anybody to peek underneath. After 24 hours, the author can choose to peel the tape off permanently.",
    "summary": "Tapes new words over a phrase all through a post. Anyone can peek under; after 24 hours the author can peel it.",
    "tagline": "Tape over a word, everywhere."
  },
  {
    "key": "below-the-fold",
    "name": "Below the Fold",
    "rows": {
      "rarity": "Common",
      "alignment": "Salty",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "No limit",
      "max": "1 per post",
      "faceDown": "Can set",
      "extra": "None"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Folds the post under a bar. Pressing the bar opens the post for a reader until they leave the page; pressing it again slams it shut.",
    "summary": "Folds a post under a bar. Any reader opens it with a press, and can slam it shut again.",
    "tagline": "Fold a post away."
  },
  {
    "key": "blind-study",
    "name": "Blind Study",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Pepperoni",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "3 days",
      "max": "1 per post",
      "faceDown": "Can set",
      "extra": "None"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Hides the post's reaction totals from everyone but its author and you. Everyone can still react, and settlement counts every reaction as usual. The totals show again when it ends.",
    "summary": "For 3 days, hides a post's reaction totals from everyone but its author and the card's player.",
    "tagline": "React in the dark."
  },
  {
    "key": "buzzkill",
    "name": "Buzzkill",
    "rows": {
      "rarity": "Rare",
      "alignment": "Salty",
      "type": "Move",
      "landsOn": "A post or a character",
      "lasts": "Instant",
      "max": "—",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Ends one Gimmick you pick, rare or lower. The Gimmick isn't refunded, and what it already did stands. Doesn't work against effects that turn away Salty cards, and doesn't guard against traps.",
    "summary": "Ends one chosen Gimmick on a post or a character, rare or lower.",
    "tagline": "End a Gimmick early."
  },
  {
    "key": "card-collector",
    "name": "Card Collector",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Salty",
      "type": "Reversal",
      "landsOn": "Your own post",
      "lasts": "Until it springs, or 7 days (then back to your hand)",
      "max": "1 per post",
      "faceDown": "Set only",
      "extra": "None"
    },
    "faceDownNote": "Everyone sees a card back on your post. It springs once, the first time what EFFECT names happens.",
    "effect": "Name one card played on posts, uncommon or lower. If that card is played on your post, it goes into your hand instead of landing.",
    "summary": "Set face down. Name a card (uncommon or lower); if it's played here, the card's player takes it instead of it landing.",
    "tagline": "Take a named card off your post."
  },
  {
    "key": "cheap-shot",
    "name": "Cheap Shot",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Salty",
      "type": "Gimmick",
      "landsOn": "Your own character",
      "lasts": "Your next Move, within 3 days",
      "max": "1 per character",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Your character's next Move gets past any card that would turn it away or catch it, uncommon or lower. A trap it slips past stays face down, and only you find out. Doesn't work for a Move that springs from a quote.",
    "summary": "The character's next Move within 3 days gets past cards that would turn it away or catch it, uncommon or lower.",
    "tagline": "Your next Move slips past defenses."
  },
  {
    "key": "class-clown",
    "name": "Class Clown",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Pepperoni",
      "type": "Gimmick",
      "landsOn": "Your own character",
      "lasts": "3 days",
      "max": "1 per character",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Each 😂 and 🙄 on your character's posts earns a vote more, whatever its class thinks of them, if it's that player's first Hype or Groan reaction to the post. Only counts players who first react to the post while this card is active.",
    "summary": "For 3 days, each 😂 and 🙄 on the character's posts earns a vote more.",
    "tagline": "Earn more from laughs and eye rolls."
  },
  {
    "key": "console-slog",
    "name": "Console Slog",
    "rows": {
      "rarity": "Rare",
      "alignment": "Salty",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "Until each reader types it out",
      "max": "1 per post",
      "faceDown": "Can set",
      "extra": "On a long post: +0.25 per 500 characters, 2.00 at most"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Turns the post into a blank command prompt. Each reader types it out by mashing keys or tapping; a steady rhythm types faster. Once they finish, it stays typed out for them on every device.",
    "summary": "Turns a post into a command prompt. Each reader mashes keys to type it out.",
    "tagline": "Make them type it out."
  },
  {
    "key": "cut-to-pieces",
    "name": "Cut to Pieces",
    "rows": {
      "rarity": "Rare",
      "alignment": "Salty",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "Until each reader puts it back together",
      "max": "1 per post",
      "faceDown": "Can set",
      "extra": "24 pieces +2.00, 48 pieces +6.00"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. A set one is always cut into 12 pieces. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Cuts the post, side panel and all, into a jigsaw. Each reader puts it back together, and then it stays whole for them on every device. Until then they can't read it, react to it, quote it or edit it, even if they wrote it. A long post is cut from its top part only. The pieces can also be placed with the keyboard or with buttons, by their shapes and words.",
    "summary": "Cuts a post into 12, 24 or 48 pieces. Each reader has to put it back together to read it.",
    "tagline": "Some assembly required."
  },
  {
    "key": "feelin-fab",
    "name": "Feelin' Fab",
    "rows": {
      "rarity": "Common",
      "alignment": "Sweet",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "No limit",
      "max": "3 per post",
      "faceDown": "Can set",
      "extra": "None"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Puts a rainbow behind the post's words. Up to three can be stacked, and each one makes the rainbow flashier.",
    "summary": "Puts a rainbow behind a post's words. Up to three stack, each one flashier.",
    "tagline": "Give a post a rainbow."
  },
  {
    "key": "feelin-glam",
    "name": "Feelin' Glam",
    "rows": {
      "rarity": "Rare",
      "alignment": "Sweet",
      "type": "Move",
      "landsOn": "A thread, from its title",
      "lasts": "A week",
      "max": "1 per thread",
      "faceDown": "Can set",
      "extra": "None"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post's thread at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Gives every post in a thread a Feelin' Fab rainbow, or a flashier one for posts that already have one, up to Feelin' Fab's flashiest. Posts written that week keep it; the rest lose it when the week is up.",
    "summary": "For a week, every post in a thread gets a flashier Feelin' Fab rainbow. Posts written that week keep it.",
    "tagline": "Give a whole thread a rainbow."
  },
  {
    "key": "force-field",
    "name": "Force Field",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Sweet",
      "type": "Gimmick",
      "landsOn": "Your own post",
      "lasts": "A week",
      "max": "1 per post",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Turns away every card played on the post, uncommon or lower. Rarer cards still get through, and it never stops a trap.",
    "summary": "For a week, turns away cards played on the post, uncommon or lower.",
    "tagline": "Turn away cards from your post."
  },
  {
    "key": "front-row",
    "name": "Front Row",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Pepperoni",
      "type": "Gimmick",
      "landsOn": "Your own character",
      "lasts": "3 days",
      "max": "1 per character",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Every vote on a card your character plays earns half a vote more: its Moves, its Gimmicks, and its traps when they spring. Votes on its posts are counted normally. Only counts players who first react to that card while this one is active.",
    "summary": "For 3 days, each vote on a card the character plays earns half a vote more.",
    "tagline": "Earn more from your cards' votes."
  },
  {
    "key": "glitter-bomb",
    "name": "Glitter Bomb",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Pepperoni",
      "type": "Move",
      "landsOn": "A character, from any of its posts",
      "lasts": "A week",
      "max": "1 per character",
      "faceDown": "Can set",
      "extra": "None"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post's character at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Makes every one of a character's posts sparkle with glitter, even posts written before the card was played. Posts written while this card is active keep their glitter permanently; the rest stop when it ends.",
    "summary": "For a week, every post by a character sparkles. Posts written that week keep it.",
    "tagline": "Make a character sparkle."
  },
  {
    "key": "good-vibes",
    "name": "Good Vibes",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Sweet",
      "type": "Gimmick",
      "landsOn": "A thread your character started",
      "lasts": "3 days",
      "max": "1 per thread",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Casting a Salty card in the thread, or on a post in it, costs everyone 0.25 more.",
    "summary": "For 3 days, Salty cards cost 0.25 more in the thread.",
    "tagline": "Salty cards cost more here."
  },
  {
    "key": "graffiti",
    "name": "Graffiti",
    "rows": {
      "rarity": "Rare",
      "alignment": "Pepperoni",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "Until the author washes it",
      "max": "1 per post",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Turns the post into a wall anyone can tag with spray cans, freehand or by stencil, up to 40% of the post. Readers can scrub the paint off for themselves until they leave the page; the author can wash it off for everyone. A Whoops! splat always goes on top.",
    "summary": "Turns a post into a wall anyone can tag. The author can wash it off; anyone can tag it again.",
    "tagline": "Turn a post into a wall."
  },
  {
    "key": "hall-pass",
    "name": "Hall Pass",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Sweet",
      "type": "Reversal",
      "landsOn": "Your own post",
      "lasts": "Until it springs, or 7 days (then back to your hand)",
      "max": "1 per post",
      "faceDown": "Set only",
      "extra": "None"
    },
    "faceDownNote": "Everyone sees a card back on your post. It springs once, the first time what EFFECT names happens.",
    "effect": "The next Mod Bot visit to your post ends the moment it starts, before the Mod Bot does anything.",
    "summary": "Set face down. Ends the next Mod Bot visit to the post the moment it starts.",
    "tagline": "Wave a Mod Bot's visit away."
  },
  {
    "key": "happy-heart",
    "name": "Happy Heart",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Sweet",
      "type": "Move",
      "landsOn": "A character, from any of its posts",
      "lasts": "Instant",
      "max": "—",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Takes the oldest 2 warn points off a character's warn bar.",
    "summary": "Takes the oldest 2 warn points off a character's warn bar.",
    "tagline": "Take a notch off a warn bar."
  },
  {
    "key": "heads-will-roll",
    "name": "Heads Will Roll",
    "rows": {
      "rarity": "Rare",
      "alignment": "Pepperoni",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "No limit",
      "max": "1 per post",
      "faceDown": "Can set",
      "extra": "None"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "The post's reactions become a solar system of floating heads. React by catching one; by keyboard, press Enter or Space to reel it in.",
    "summary": "Sends a post's reactions into orbit as floating heads. A reader catches one to react.",
    "tagline": "Send the reactions into orbit."
  },
  {
    "key": "heat-magnet",
    "name": "Heat Magnet",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Salty",
      "type": "Gimmick",
      "landsOn": "Your own character",
      "lasts": "3 days",
      "max": "1 per character",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Each negative vote on your character's posts earns three quarters of a vote more, whatever its class thinks of it. Only counts players who first react to the post while this card is active.",
    "summary": "For 3 days, each negative vote on the character's posts earns three quarters of a vote more.",
    "tagline": "Earn more from negative votes."
  },
  {
    "key": "hot-box",
    "name": "Hot Box",
    "rows": {
      "rarity": "Common",
      "alignment": "Salty",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "Until the author airs it out",
      "max": "1 per post",
      "faceDown": "Can set",
      "extra": "None"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Fills the post with smoke in a color you choose. Readers wave it away to read, but it rolls back in. Over 3 days it thins to a haze. After 24 hours, the author can air it out permanently.",
    "summary": "Fills a post with smoke. Readers wave it away, and it rolls back in until the author airs it out.",
    "tagline": "Smoke out a post."
  },
  {
    "key": "hype-up",
    "name": "Hype-Up",
    "rows": {
      "rarity": "Common",
      "alignment": "Sweet",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "3 days",
      "max": "1 per post",
      "faceDown": "Can set",
      "extra": "None"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Each positive vote on the post earns its author a vote more, whatever their class thinks of it. Only counts players who first react to the post while this card is active. Mod Bot posts earn nothing from it.",
    "summary": "For 3 days, each positive vote on a post earns its author a vote more.",
    "tagline": "Give a post a push."
  },
  {
    "key": "its-curtains",
    "name": "It's Curtains",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Pepperoni",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "Until each reader opens it",
      "max": "3 per post",
      "faceDown": "Can set",
      "extra": "2nd curtain +1.00, 3rd +2.00"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Hangs a curtain in the fabric you choose over the post. Each reader opens it for themselves with one press, and the post's other effects don't start until they do. Stacked curtains open one at a time.",
    "summary": "Hangs a curtain over a post, author and all. Each reader opens it with a press, to a drumroll.",
    "tagline": "Hide it behind a curtain. Ta-da!"
  },
  {
    "key": "jimmy-wails",
    "name": "Jimmy Wails",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Sweet",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "A week after the latest appeal",
      "max": "3 per post, sharing one drive",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Write a sob story for a donation banner under the post. Anyone can give through it as often as they like; a quarter of each gift goes to overhead and the rest to the author. Every gift is public. The drive closes a week after its latest appeal.",
    "summary": "Puts a sob story on a donation banner under a post. Anyone can send its author Aura; a quarter goes to overhead.",
    "tagline": "Put your sob story on a banner."
  },
  {
    "key": "kick-me",
    "name": "Kick Me",
    "rows": {
      "rarity": "Common",
      "alignment": "Pepperoni",
      "type": "Gimmick",
      "landsOn": "Your own post",
      "lasts": "3 days",
      "max": "1 per post",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Tapes a Kick Me sign to your post. Each Heat or Groan vote on it earns you a vote more. The first three Salty Moves played on it still land, but go back to their players' hands.",
    "summary": "For 3 days, Heat and Groan votes on the post earn its player a vote more, and the first 3 Salty Moves bounce back.",
    "tagline": "Earn more when your post bombs."
  },
  {
    "key": "last-word",
    "name": "Last Word",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Salty",
      "type": "Gimmick",
      "landsOn": "Your own post",
      "lasts": "A week",
      "max": "1 per post",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Nobody can quote your post, you included; a reply without the quote goes through. Can't share a post with a trap, and no trap can be set there while this card is active.",
    "summary": "For a week, nobody can quote the post.",
    "tagline": "Stop quotes of your post."
  },
  {
    "key": "laugh-track",
    "name": "Laugh Track",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Pepperoni",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "No limit",
      "max": "1 per post",
      "faceDown": "Can set",
      "extra": "+0.05 per place past 5"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. A set one waits for a quote that says its first phrase. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Pick up to five phrases in the post and give each a laugh, cheer or boo. Readers set the audience off wherever a phrase appears. Captions show every sound unless a reader turns them off.",
    "summary": "Cues a studio audience to laugh, cheer or boo at up to five phrases in a post.",
    "tagline": "Give a post a studio audience."
  },
  {
    "key": "line-cutter",
    "name": "Line Cutter",
    "rows": {
      "rarity": "Rare",
      "alignment": "Pepperoni",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "No limit",
      "max": "1 per post",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Write a reply that sits right under the post you play it on, however many replies come after. If an admin ends the card, the reply drops back to its place in the thread.",
    "summary": "Posts a reply right under a post, where it stays however long the thread grows.",
    "tagline": "Reply right under a post."
  },
  {
    "key": "loser-leaves-town",
    "name": "Loser Leaves Town",
    "rows": {
      "rarity": "Legendary",
      "alignment": "Salty",
      "type": "Move",
      "landsOn": "A character, from any of its posts",
      "lasts": "One settlement window",
      "max": "1 at a time per character",
      "faceDown": "Can set",
      "extra": "None"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post's character at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Matches your character with another, from the next settlement to the one after. Whichever earns less Aura in that window is banned for 3 days, and a tie bans both. The ban doesn't touch the warn bar or make a later ban longer, and it can be appealed. After a match, a character can't be in another for 7 days.",
    "summary": "Two characters face each other for one settlement window. Whichever earns less Aura is banned for 3 days.",
    "tagline": "One of you is leaving."
  },
  {
    "key": "main-event",
    "name": "Main Event",
    "rows": {
      "rarity": "Rare",
      "alignment": "Sweet",
      "type": "Move",
      "landsOn": "A thread, from its title",
      "lasts": "A day",
      "max": "1 per thread",
      "faceDown": "Can set",
      "extra": "None"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post's thread at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Pins the thread above the first page of its board.",
    "summary": "Pins a thread to the top of its board for a day.",
    "tagline": "Pin a thread to the top of its board."
  },
  {
    "key": "mooch",
    "name": "Mooch",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Salty",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "A week",
      "max": "4 per post, one per kind of reaction",
      "faceDown": "Can set",
      "extra": "None"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Name a reaction type. Each vote of that type on the post, from a player reacting to it for the first time, earns you a tenth of a vote. It takes nothing from the author, and pays nothing on your own posts.",
    "summary": "Name a reaction on a post. For a week, each new one earns the card's player a tenth of a vote, at no cost to the author.",
    "tagline": "Ride a post's reactions."
  },
  {
    "key": "off-day",
    "name": "Off Day",
    "rows": {
      "rarity": "Legendary",
      "alignment": "Salty",
      "type": "Move",
      "landsOn": "A character, from any of its posts",
      "lasts": "One settlement window",
      "max": "1 per character per window",
      "faceDown": "Can set",
      "extra": "None"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post's character at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Name a class. From the next settlement to the one after, a character is scored as that class; its real class doesn't change. Everyone sees which class you named, but only the character's player learns whether it made a difference.",
    "summary": "Name a class. From the next settlement to the one after, a character is scored as that class.",
    "tagline": "Give a character somebody else's day."
  },
  {
    "key": "overreaction",
    "name": "Overreaction",
    "rows": {
      "rarity": "Common",
      "alignment": "Pepperoni",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "No limit",
      "max": "3 per post",
      "faceDown": "Can set",
      "extra": "None"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Adds an emoji of your choice to the post's reactions, any one the forum doesn't already use. Faces, gestures and hearts score the way they read; for anything else, you pick Hype, Heat, Calm or Groan. Anyone can then react with it, on this post only.",
    "summary": "Adds a chosen emoji to a post's reactions, scored the way the card's player says.",
    "tagline": "Bring your own emoji."
  },
  {
    "key": "pay-it-forward",
    "name": "Pay It Forward",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Sweet",
      "type": "Reversal",
      "landsOn": "Your own post",
      "lasts": "Until it springs, or 7 days (then back to your hand)",
      "max": "1 per post",
      "faceDown": "Set only",
      "extra": "None"
    },
    "faceDownNote": "Everyone sees a card back on your post. It springs once, the first time what EFFECT names happens.",
    "effect": "The first Sweet Move, uncommon or lower, played on your post still lands, then goes back to its player's hand.",
    "summary": "Set face down. The first Sweet Move played here (uncommon or lower) lands, then goes back to its player's hand.",
    "tagline": "Give a Sweet Move back to its player."
  },
  {
    "key": "pop-steal",
    "name": "Pop Steal",
    "rows": {
      "rarity": "Common",
      "alignment": "Salty",
      "type": "Reversal",
      "landsOn": "Your own post",
      "lasts": "Until it springs, or 7 days (then back to your hand)",
      "max": "1 per post",
      "faceDown": "Set only",
      "extra": "None"
    },
    "faceDownNote": "Everyone sees a card back on your post. It springs once, the first time what EFFECT names happens.",
    "effect": "The first common Sweet Move played on your post goes into your hand instead of landing.",
    "summary": "Set face down. The first common Sweet Move played here goes to the card's player's hand instead of landing.",
    "tagline": "Steal a Sweet Move."
  },
  {
    "key": "present-for-you",
    "name": "Present For You",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Pepperoni",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "Until the author opens it",
      "max": "1 per post",
      "faceDown": "No",
      "extra": "None for the box; a wrapped Move costs its own price"
    },
    "faceDownNote": null,
    "effect": "Wrap a card or a piece of gear in a box and leave it on a post. Only the author can open it, and no other player sees what's inside until they do. A wrapped Move plays as yours when the box is opened. You pay for it when you leave the box, and it isn't refunded if the box is never opened; if it can't land, you get it back with its price. If an admin ends the box, what's inside comes back to you.",
    "summary": "Wraps a card or a piece of gear in a box on a post. Only the post's author can open it.",
    "tagline": "Shhh, it's a surprise!"
  },
  {
    "key": "publicity-tour",
    "name": "Publicity Tour",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Sweet",
      "type": "Gimmick",
      "landsOn": "Your own character",
      "lasts": "3 days",
      "max": "1 per character",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Each positive vote on your character's posts earns half a vote more, whatever its class thinks of it. Only counts players who first react to the post while this card is active.",
    "summary": "For 3 days, each positive vote on the character's posts earns half a vote more.",
    "tagline": "Earn more from positive votes."
  },
  {
    "key": "required-reading",
    "name": "Required Reading",
    "rows": {
      "rarity": "Common",
      "alignment": "Sweet",
      "type": "Gimmick",
      "landsOn": "Your own post",
      "lasts": "A week",
      "max": "1 per post",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Each Calm vote on your post earns you a vote more, whatever your class thinks of it. Only counts players who first react to the post while this card is active.",
    "summary": "For a week, each Calm vote on the post earns its player a vote more.",
    "tagline": "Earn more from calm praise on a post."
  },
  {
    "key": "rope-break",
    "name": "Rope Break",
    "rows": {
      "rarity": "Common",
      "alignment": "Sweet",
      "type": "Reversal",
      "landsOn": "Your own post",
      "lasts": "Until it springs, or 7 days (then back to your hand)",
      "max": "1 per post",
      "faceDown": "Set only",
      "extra": "None"
    },
    "faceDownNote": "Everyone sees a card back on your post. It springs once, the first time what EFFECT names happens.",
    "effect": "The first common Salty Move played on your post goes into your hand instead of landing.",
    "summary": "Set face down. The first common Salty Move played here goes to the card's player's hand instead of landing.",
    "tagline": "Catch a Salty Move."
  },
  {
    "key": "so-very-happy",
    "name": "SoVeryHappy",
    "rows": {
      "rarity": "Rare",
      "alignment": "Salty",
      "type": "Reversal",
      "landsOn": "Your own post",
      "lasts": "Until it springs, or 7 days (then back to your hand)",
      "max": "1 per post",
      "faceDown": "Set only",
      "extra": "None"
    },
    "faceDownNote": "Everyone sees a card back on your post. It springs once, the first time what EFFECT names happens.",
    "effect": "The first Move, rare or lower, played on your post that isn't Sweet still lands, but locks its player out of that thread for 24 hours.",
    "summary": "Set face down. The first non-Sweet Move here (rare or lower) lands, and locks its player out of the thread for 24 hours.",
    "tagline": "Play it Sweet or get locked out"
  },
  {
    "key": "steel-chair",
    "name": "Steel Chair",
    "rows": {
      "rarity": "Common",
      "alignment": "Salty",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "No limit",
      "max": "3 per post",
      "faceDown": "Can set",
      "extra": "None"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Hits the post with a folding chair and dents it; the words bend around the dent.",
    "summary": "Hits a post with a folding chair and leaves a dent.",
    "tagline": "Dent a post."
  },
  {
    "key": "stick-around",
    "name": "Stick Around",
    "rows": {
      "rarity": "Common",
      "alignment": "Sweet",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "No limit",
      "max": "1 per post",
      "faceDown": "Can set",
      "extra": "None"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Pulls whoever reads the post in until it fills their screen. They escape by checking off your sentence to certify they read it, or by scrolling hard past either end (or pressing Break free or Esc) until a bar fills. The author and you are never held.",
    "summary": "Holds a reader on a post until they check off a sentence, or break free.",
    "tagline": "Hold a reader on a post."
  },
  {
    "key": "sugar-coat",
    "name": "Sugar Coat",
    "rows": {
      "rarity": "Rare",
      "alignment": "Sweet",
      "type": "Gimmick",
      "landsOn": "Your own post",
      "lasts": "A week",
      "max": "1 per post",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Turns away every Salty and Pepperoni card played on the post. You can still set a trap there.",
    "summary": "For a week, turns away Salty and Pepperoni cards played on the post.",
    "tagline": "Only Sweet cards land on your post."
  },
  {
    "key": "super-happy-heart",
    "name": "Super Happy Heart",
    "rows": {
      "rarity": "Rare",
      "alignment": "Sweet",
      "type": "Move",
      "landsOn": "A character, from any of its posts",
      "lasts": "Instant",
      "max": "—",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Clears a character's warn bar.",
    "summary": "Clears a character's warn bar.",
    "tagline": "Empty a warn bar."
  },
  {
    "key": "sweet-heat",
    "name": "Sweet Heat",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Pepperoni",
      "type": "Gimmick",
      "landsOn": "Your own character",
      "lasts": "3 days",
      "max": "1 per character",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Each excited vote on your character's posts, positive or negative, earns half a vote more, whatever its class thinks of it. Only counts players who first react to the post while this card is active.",
    "summary": "For 3 days, each excited vote on the character's posts earns half a vote more.",
    "tagline": "Earn more from excited votes."
  },
  {
    "key": "take-the-fall",
    "name": "Take the Fall",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Sweet",
      "type": "Move",
      "landsOn": "Another character's post",
      "lasts": "Until a Mod Bot visit files",
      "max": "1 per post",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "The next time a Mod Bot visit to the post files, its warn points and any ban hit your character instead of the author. Can be played mid-visit, and your character can appeal the filing.",
    "summary": "The next Mod Bot filing on another character's post lands on the card's character instead.",
    "tagline": "Take the blame for a post."
  },
  {
    "key": "tattle-tale",
    "name": "Tattle-Tale",
    "rows": {
      "rarity": "Rare",
      "alignment": "Salty",
      "type": "Move",
      "landsOn": "A character, from any of its posts",
      "lasts": "A week",
      "max": "1 per character",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Mod Bot patrols weigh a character's posts double when picking what to look at. A look is likelier, never a ruling.",
    "summary": "For a week, Mod Bot patrols weigh a character's posts double when picking what to look at.",
    "tagline": "Point the Mod Bots at someone."
  },
  {
    "key": "thick-skin",
    "name": "Thick Skin",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Sweet",
      "type": "Gimmick",
      "landsOn": "Your own character",
      "lasts": "3 days",
      "max": "1 per character",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Whenever a reaction costs your character Aura, half that loss comes back.",
    "summary": "For 3 days, the character loses half as much Aura from reactions.",
    "tagline": "Lose half as much from reactions."
  },
  {
    "key": "this",
    "name": "THIS",
    "rows": {
      "rarity": "Common",
      "alignment": "Pepperoni",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "No limit",
      "max": "3 per post",
      "faceDown": "Can set",
      "extra": "None"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. A set one waits for a quote whose own words hold its phrase. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Choose words in the post and pin a note under them: THIS, an arrow, and up to 60 characters of your own. The note names nobody, but the Lens shows who played it. If the author edits the words out, the note moves to the bottom and quotes them.",
    "summary": "Points at words in a post with THIS, an arrow, and a note.",
    "tagline": "Point at it."
  },
  {
    "key": "time-machine",
    "name": "Time Machine",
    "rows": {
      "rarity": "Rare",
      "alignment": "Pepperoni",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "3 days",
      "max": "1 per post",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Shows the post as it was at an earlier moment you pick: its words, and every card on it as it looked then. Nothing you clean is saved. While this card is active, no card rare or lower can be played on it.",
    "summary": "For 3 days, shows a post as it was at a chosen point. No card rare or lower can be played on it.",
    "tagline": "Go back to better days."
  },
  {
    "key": "toll",
    "name": "Toll",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Pepperoni",
      "type": "Gimmick",
      "landsOn": "Your own post",
      "lasts": "A week",
      "max": "1 per post",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Each vote on a Move another player plays on your post earns you half a vote, and costs that player nothing.",
    "summary": "For a week, each vote on a Move someone else plays on the post earns its player half a vote.",
    "tagline": "Get paid when a Move lands here."
  },
  {
    "key": "tune-it-out",
    "name": "Tune It Out",
    "rows": {
      "rarity": "Uncommon",
      "alignment": "Salty",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "Until each reader tunes it in",
      "max": "1 per post",
      "faceDown": "Can set",
      "extra": "None"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Turns the post into a TV tuned to static. Each reader turns two dials to find the post on their own station; once found, it stays tuned in for them on every device.",
    "summary": "Tunes a post to static. Each reader turns two dials to find it.",
    "tagline": "Change the channel."
  },
  {
    "key": "ultra-happy-heart",
    "name": "Ultra Happy Heart",
    "rows": {
      "rarity": "Legendary",
      "alignment": "Sweet",
      "type": "Move",
      "landsOn": "A banned character, from any of its posts",
      "lasts": "Instant",
      "max": "—",
      "faceDown": "No",
      "extra": "None"
    },
    "faceDownNote": null,
    "effect": "Ends a character's ban at once. A ban from a full warn bar still counts toward the length of their next ban this season.",
    "summary": "Ends a banned character's ban at once.",
    "tagline": "End a ban on the spot."
  },
  {
    "key": "whodunnit",
    "name": "Whodunnit?",
    "rows": {
      "rarity": "Rare",
      "alignment": "Pepperoni",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "3 days",
      "max": "1 per post",
      "faceDown": "Can set",
      "extra": "None"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Hides who wrote the post from every other player, everywhere: its name, picture and profile become a stand-in. Anyone who read it before still knows. The author is still paid. When it ends, the name comes back and the post says so. Can't be played on a staff post or one a Mod Bot has visited, and Mod Bots stay away while this card is active.",
    "summary": "For 3 days, hides who wrote a post from everyone else.",
    "tagline": "Who wrote this?"
  },
  {
    "key": "whoopee-cushion",
    "name": "Whoopee Cushion",
    "rows": {
      "rarity": "Common",
      "alignment": "Pepperoni",
      "type": "Reversal",
      "landsOn": "Your own post",
      "lasts": "Until it springs, or 7 days (then back to your hand)",
      "max": "1 per post",
      "faceDown": "Set only",
      "extra": "None"
    },
    "faceDownNote": "Everyone sees a card back on your post. It springs once, the first time what EFFECT names happens.",
    "effect": "The first common card played on your post springs it. That card still lands, but every vote it draws from then on earns you a quarter of a vote. Pays nothing if one of your own characters played it.",
    "summary": "Set face down. The first common card played here lands, and each vote it draws earns the card's player a quarter vote.",
    "tagline": "Get paid when a common card lands."
  },
  {
    "key": "whoops",
    "name": "Whoops!",
    "rows": {
      "rarity": "Common",
      "alignment": "Salty",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "Until the author washes it",
      "max": "3 per post",
      "faceDown": "Can set",
      "extra": "On a long post: +0.25 per 1000 characters, 1.00 at most"
    },
    "faceDownNote": "Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.",
    "effect": "Splats the post in an ink you choose. Readers can scrub it off for themselves; the author can wash it off for everyone.",
    "summary": "Splats a post with ink. Readers scrub it; only the author can wash it off for everyone.",
    "tagline": "Splat a post in ink."
  },
  {
    "key": "you-were-saying",
    "name": "You Were Saying?",
    "rows": {
      "rarity": "Common",
      "alignment": "Pepperoni",
      "type": "Move",
      "landsOn": "Any post",
      "lasts": "Until the author erases it",
      "max": "3 per post",
      "faceDown": "No",
      "extra": "Longer replies: +0.25 per step, 1.25 at most"
    },
    "faceDownNote": null,
    "effect": "A chatbot from 2021 reads the post and keeps writing after the author stops. You choose how much, from a paragraph to a rant. The author can erase it, all at once. Its words are the chatbot's, never the author's.",
    "summary": "Hands a post to a chatbot from 2021, which keeps writing after the author stops.",
    "tagline": "Let an old chatbot keep going."
  }
];
