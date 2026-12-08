/**
 * Divided World's front door: the made-up thread a signed-out visitor reads in place of the board, the developer persona's note under it,
 * and the HUD's prompt (docs/plans/2026-11-23-wiggler-front-door-design.md). The thread is the forum's half of the Wiggler thread
 * (docs/plans/2026-11-22-wiggler-thread-design.md): an earnest sprite sheet, a Heel's insult, a confused Jabroni, a rant taped over, the
 * Face's burn, the shading critique, the "fix", the AI accusation and the exit. The Mods' half stays with the film. The words are the owner's.
 *
 * The cast is one character of each posting class, each shown through the postbit's real "Revealed:" line; the Lurker reads the room and
 * never posts, so it is absent by design. They are made-up names with no profile behind them. Hotel Mario (the Heel) is named for the game
 * Hotel Mario, so Chadluminum's "7 hotels in one night" on #6 reads as a joke about that character and never as a shot at a player.
 *
 * `{{setting:<path>}}` marks a number a retune would change; the engine fills it from the settings in force, so no number is typed here.
 * `rank` is an index into the instance's ranks (../index.ts), so the pips differ.
 *
 * The counts are a quiet thread's: a post gets nought to two reactions of one kind, and only the hits get several. #3 (the burn on the
 * sheet) is thrown tomatoes, #5's seven thumbs-ups answer Hotel Mario's complaint about the one on #3, and #6's skulls are Chadluminum's burn landing.
 * A visitor's own reactions are added on their screen alone (docs/plans/2026-11-07-front-door-play-design.md).
 *
 * Where each card sits, and why:
 * - **Graffiti on #1**, the opener, cast by D-Guy (the Tweener, who plays both sides) and drawn on by Serious Deer, Hotel Mario and D-Guy over
 *   Snuckles's sheet: the wall is the critique, and a visitor sees a surface card before anything else.
 * - **Whoops! on #3**, thrown by Chadluminum ("Try a taste-a my spaghetti sauce 🤌") in `#e8402a`, a custom hex near the 🍅 so the splat reads as "your post got lots of tomatoes"
 *   (seed 1, picked from a scan of seeds for one that covers most of the words). Hotel Mario, whose post it is, has washed part of it in a hurry:
 *   two messy, slanted streaks through his words, no more than leaves each line just legible at a desktop's width and a phone's (most of the
 *   ink stays): the play's saved state is his wash. The Lens reports the wash truthfully, and a visitor can scrub further on their own screen.
 * - **Autocorrect x3 on #5** at layers 1 to 3, tape over Hotel Mario's rant: D-Guy's, then two of Chadluminum's, so a visitor sees that one
 *   character may play a card on a post more than once.
 * - **Overreaction on #6**, D-Guy's skull, scored as Hype and counted under its local key (`x-1f480`), with two Feelin' Fabs (a stack that
 *   glows: D-Guy's, and Snuckles's "I get it!", each hearted) and a Steel Chair.
 * - **Laugh Track on #4**, Chadluminum cueing the studio audience at "Steamboat Willie is a classic", the line Snuckles means sincerely.
 * - **THIS on #8**, D-Guy pointing at "I think I fixed it" with nothing after the THIS, to an eye roll and a light bulb: the setup for Serious
 *   Deer's AI accusation on #9.
 * - **Feelin' Fab on #2** (Chadluminum's, "Positive World") and **Below the Fold on #9**, the thread's small plays.
 * - **It's Curtains and Steel Chair x3 on #10**, Snuckles's exit. D-Guy hangs a red curtain over it, so a visitor opens it
 *   to a drumroll and a ta-da, and the post's effects start only then: Hotel Mario, Chadluminum and Serious Deer, who argued all thread, unite
 *   against him. The first two throw folding chairs and the third a fire extinguisher, the rarest thing the card throws. What a throw is gets
 *   rolled from its play's id (./steel-chair/objects.ts), so these three plays name their ids, each picked from a scan for the roll it gives.
 *
 * #7, Serious Deer's note on the pillow shading, wears nothing: one plain post among the loud ones, and not every card in the deck is shown.
 *
 * The graffiti and the wash are shapes (./front-door/marks.ts: an arrow, a ring, "??", a heart, a scribble, wash passes across bands) turned into
 * the cards' own strokes with a fixed seed, so every visitor sees the same hand-drawn marks; move one by changing a number. A graffiti mark is a group on the
 * picture or the words it points at (marks.ts), so it keeps its place on a phone as on a desktop; the wash's `aspect` is post #3's body, width over height, as measured on a desktop board. The two sprite sheets are bundled (`?url`) and written root-relative; the
 * page makes them absolute against its own origin.
 *
 * The glass may joke where it describes the game, and it never bluffs (CLAUDE.md, "The fiction may lie; the log never does").
 */
import type { FrontDoorUi } from '../../../engine/ui/types.ts';
import snucklesPortrait from './avatars/snuckles_portrait.png?url';
import snucklesSquare from './avatars/snuckles_square.png?url';
import hotelPortrait from './avatars/hotelmario_portrait.png?url';
import hotelSquare from './avatars/hotelmario_square.png?url';
import chadPortrait from './avatars/robochad_portrait.jpg?url';
import chadSquare from './avatars/robochad_square.jpg?url';
import deerPortrait from './avatars/deer_portrait.jpg?url';
import deerSquare from './avatars/deer_square.jpg?url';
import dguyPortrait from './avatars/dguy_portrait.jpg?url';
import dguySquare from './avatars/dguy_square.jpg?url';
import sheet from './front-door/wiggler-sheet.gif?url';
import sheetShadow from './front-door/wiggler-sheet-dropshadow.gif?url';
import { frontDoorId } from '../../../engine/ui/front-door/ids.ts';
import { arrow, drawOver, glyphs, heart, onImage, onWords, postContent, ring, scribble, washPasses } from './front-door/marks.ts';

/** When the sample cast revealed their classes: a fixed day, so the postbit's dated line reads the same for every visitor. */
const REVEALED_AT = '2026-10-03T12:00:00Z';

/** Post #3's body, as the Effect measures it at a desktop board: width over height (the Whoops! wash is drawn at it). */
const WASH_ASPECT = 2.8;

/** Post #1's words, and the graffiti on them. */
const SHEET_BODY = `Hi divided world, it's ya boy Snuckles here with my first ever sprite sheet. He's an original character I invented after I saw him in a Mario game.\n\n[img]${sheet}[/img]\n\nLet me know what you think!`;
/** The sheet as the post shows it at a desktop board, 15px to the em: 188 px across (12.5 ems) and 390 tall, below the first paragraph. Where the graffiti falls back to when a screen cannot find the picture or the words. */
const SHEET_EM = 12.5;
const SHEET = { version: frontDoorId('0'), body: SHEET_BODY, box: { w: 65.9, h: 38.5 }, images: [{ left: 0, top: 6, w: SHEET_EM, h: (SHEET_EM * 390) / 188 }], words: (at: number): [number, number] => [(at - (postContent(SHEET_BODY).text.lastIndexOf('\n', at - 1) + 1)) * 0.5, 36] } as const;
/** The words the heart goes on. */
const WHAT_YOU_THINK = 'what you think!';
const WORDS_AT = postContent(SHEET_BODY).text.indexOf(WHAT_YOU_THINK);
if (WORDS_AT < 0) throw new Error('post #1 no longer says what the heart is drawn on');

/*
 * The marks on post #1, each a group on the picture or the words it points at, in that group's own units (image widths, ems), from its center. The picture's
 * shares are read off wiggler-sheet-dropshadow.gif, 191 by 393 (the sheet and its drop shadow are one drawing to within a few pixels).
 */
const SHEET_MARKS = [
  /* Serious Deer's ring around the Example Wiggler (the sprite in the "Example:" frame, about 62 by 128 px: 0.325 across and 0.326 down), and the arrow running in to it from off the sheet's right edge. */
  onImage(0, [0.325, 0.326], SHEET_EM, 'red', 'stock', ring([0, 0], 0.17, 0.115, 3), arrow([1.0, 0.22], [0.24, 0.04], 4)),
  /* Hotel Mario's "??" beside the "Build Your Own" row, to the right of its sprites and mostly past the sheet's right edge (the row is at 0.52 down). */
  onImage(0, [1.0, 0.52], SHEET_EM, 'black', 'stock', glyphs('??', [-0.04, -0.15], 0.3, 5)),
  /* Hotel Mario's black bar over the credit block ("This sheet was made by..."): a fat back-and-forth scribble across the whole red block, which runs 0.07 to 0.91 across and 0.675 to 0.955 down (the brush is about 0.11 of an image width in radius, so the strokes stop short of the block's edges by that). */
  onImage(0, [0.49, 0.815], SHEET_EM, 'black', 'fat', scribble({ x0: -0.31, y0: -0.19, x1: 0.31, y1: 0.19 }, 6)),
  /* D-Guy's heart beside the end of "what you think!", just clear of the "!" and level with its line (the heart is 2.6 ems tall and its brush half an em). */
  onWords(WORDS_AT, WHAT_YOU_THINK.length, [10.3, 0.7], 'pink', 'stock', heart([0, 0], 2.6, 7)),
];

export const frontDoor: FrontDoorUi = Object.freeze({
  title: 'Look At My Wiggler Sprites',
  label: 'Sample thread · made up',
  cast: Object.freeze([
    Object.freeze({ key: 'snuckles', name: 'Snuckles', rank: 0, posts: 2817, revealed: Object.freeze({ class: 'jabroni', at: REVEALED_AT }), avatarPortrait: snucklesPortrait, avatarSquare: snucklesSquare }),
    Object.freeze({ key: 'hotelmario', name: 'Hotel Mario', rank: 1, posts: 212, revealed: Object.freeze({ class: 'heel', at: REVEALED_AT }), avatarPortrait: hotelPortrait, avatarSquare: hotelSquare }),
    Object.freeze({ key: 'chadluminum', name: 'Chadluminum', rank: 3, posts: 1204, revealed: Object.freeze({ class: 'face', at: REVEALED_AT }), avatarPortrait: chadPortrait, avatarSquare: chadSquare }),
    Object.freeze({ key: 'deer', name: 'Serious Deer', rank: 2, posts: 388, revealed: Object.freeze({ class: 'technician', at: REVEALED_AT }), avatarPortrait: deerPortrait, avatarSquare: deerSquare }),
    Object.freeze({ key: 'dguy', name: 'D-Guy', rank: 4, posts: 1224, revealed: Object.freeze({ class: 'tweener', at: REVEALED_AT }), avatarPortrait: dguyPortrait, avatarSquare: dguySquare }),
  ]),
  posts: Object.freeze([
    Object.freeze({
      by: 'snuckles',
      body: SHEET_BODY,
      reactions: Object.freeze({ heart: 1 }),
      plays: Object.freeze([Object.freeze({
        card: 'graffiti', by: 'dguy', config: Object.freeze({}),
        draws: Object.freeze([
          { by: 'deer', draw: drawOver(SHEET, SHEET_MARKS[0]!) },
          { by: 'hotelmario', draw: drawOver(SHEET, SHEET_MARKS[1]!) },
          { by: 'hotelmario', draw: drawOver(SHEET, SHEET_MARKS[2]!) },
          { by: 'dguy', draw: drawOver(SHEET, SHEET_MARKS[3]!) },
        ]),
      })]),
    }),
    Object.freeze({
      by: 'dguy',
      body: 'The walk looks like it was hard to make 💪',
      reactions: Object.freeze({ heart: 1 }),
      plays: Object.freeze([Object.freeze({ card: 'feelin-fab', by: 'chadluminum', config: Object.freeze({}), message: 'Positive World' })]),
    }),
    Object.freeze({
      by: 'hotelmario',
      body: 'OF COURSE YOUR SPRITES LOOK LIKE THIS WITH THOSE STEAMBOAT WILLIE ASS FINGERS',
      reactions: Object.freeze({ tomato: 5, 'thumbs-up': 1 }),
      plays: Object.freeze([Object.freeze({
        card: 'whoops', by: 'chadluminum', config: Object.freeze({ color: '#e8402a', seed: 1 }), message: 'Try a taste-a my spaghetti sauce 🤌',
        state: washPasses([{ top: 0.04, bottom: 0.05, left: 0.06, right: 0.93, slant: 0.03 }, { top: 0.13, bottom: 0.14, left: 0.12, right: 0.8, slant: 0.07 }], { aspect: WASH_ASPECT, width: 0.022, seed: 7 }),
        reactions: Object.freeze({ laughing: 2 }),
      })]),
    }),
    Object.freeze({
      by: 'snuckles',
      body: 'I don\'t understand. Is that good or bad? Steamboat Willie is a classic.',
      reactions: Object.freeze({ laughing: 1 }),
      plays: Object.freeze([Object.freeze({ card: 'laugh-track', by: 'chadluminum', config: Object.freeze({ cues: Object.freeze([Object.freeze({ phrase: 'Steamboat Willie is a classic', sound: 'laugh' })]) }) })]),
    }),
    Object.freeze({
      by: 'hotelmario',
      body: 'Who was that react from?! Come fight me like a man and I\'ll show ya where to put that thumbs up.',
      reactions: Object.freeze({ 'thumbs-up': 7, tomato: 2 }),
      plays: Object.freeze([
        Object.freeze({ card: 'autocorrect', by: 'dguy', layer: 1, config: Object.freeze({ phrase: 'a man', replacement: 'a Goomba' }) }),
        Object.freeze({ card: 'autocorrect', by: 'chadluminum', layer: 2, config: Object.freeze({ phrase: 'where', replacement: 'how' }) }),
        Object.freeze({ card: 'autocorrect', by: 'chadluminum', layer: 3, config: Object.freeze({ phrase: 'put that thumbs up', replacement: 'do the Mario' }), reactions: Object.freeze({ laughing: 2 }) }),
      ]),
    }),
    Object.freeze({
      by: 'chadluminum',
      body: 'Big talk from a guy whose girlfriend went to 7 hotels in one night.',
      reactions: Object.freeze({ 'x-1f480': 4, fire: 2, 'hundred-points': 1 }),
      plays: Object.freeze([
        Object.freeze({ card: 'overreaction', by: 'dguy', config: Object.freeze({ emoji: '💀', quadrant: 'excitedPositive' }) }),
        Object.freeze({ card: 'feelin-fab', by: 'dguy', layer: 1, config: Object.freeze({}), reactions: Object.freeze({ heart: 2 }) }),
        Object.freeze({ card: 'feelin-fab', by: 'snuckles', layer: 2, config: Object.freeze({}), message: 'I get it!', reactions: Object.freeze({ heart: 3 }) }),
        Object.freeze({ card: 'steel-chair', by: 'hotelmario', config: Object.freeze({}) }),
      ]),
    }),
    Object.freeze({
      by: 'deer',
      body: 'You would do well to address the pillow shading.',
      reactions: Object.freeze({ 'light-bulb': 1 }),
    }),
    Object.freeze({
      by: 'snuckles',
      body: `What's shading?\n\nEDIT: ok I looked it up. I think I fixed it.\n\n[img]${sheetShadow}[/img]`,
      reactions: Object.freeze({ facepalm: 2 }),
      plays: Object.freeze([Object.freeze({ card: 'this', by: 'dguy', config: Object.freeze({ phrase: 'I think I fixed it', words: '' }), reactions: Object.freeze({ 'eye-roll': 1, 'light-bulb': 1 }) })]),
    }),
    Object.freeze({
      by: 'deer',
      body: 'After analyzing the pixels in this sprite sheet I have come to the unfortunate conclusion that it was created with the assistance of generative AI.',
      reactions: Object.freeze({ 'thumbs-down': 1 }),
      plays: Object.freeze([Object.freeze({ card: 'below-the-fold', by: 'hotelmario', config: Object.freeze({}) })]),
    }),
    Object.freeze({
      by: 'snuckles',
      body: 'That does it! I\'ll kindly take my Wigglers elsewhere!!!',
      reactions: Object.freeze({ laughing: 2 }),
      plays: Object.freeze([
        Object.freeze({ card: 'its-curtains', by: 'dguy', config: Object.freeze({ fabric: 'red' }) }),
        Object.freeze({ id: 'pile-on-1', card: 'steel-chair', by: 'hotelmario', config: Object.freeze({}) }),
        Object.freeze({ id: 'pile-on-2', card: 'steel-chair', by: 'chadluminum', config: Object.freeze({}) }),
        Object.freeze({ id: 'pile-on-44', card: 'steel-chair', by: 'deer', config: Object.freeze({}) }),
      ]),
    }),
  ]),
  note: [
    'Uh, no?',
    '',
    'These characters are all acting it up, as usual. The game is pretty simple:',
    '',
    '- You play up to {{setting:charactersPerPlayer}} anonymous characters, each with a secret class no other player can see.',
    '- Each class benefits from a different posting style. Figure out how the crowd responds to your character, and play it up!',
    '- Crowd reactions turn into Aura at each settlement, {{setting:settlementLength}} apart. Spend Aura on booster packs to get Cards, add effects to posts, and get even more reactions.',
    '- Evade Mod Bots and appease the Boss. Learn what they like and you might be able to sweet-talk them!',
    '',
    'This is rated M. Or it probably would be, if the ESRB would get back to me. I think they might not rate this kind of thing.',
  ].join('\n'),
  prompt: Object.freeze({
    title: 'Who will you play?',
    line: 'Divided World: a kayfabe forum game where everyone plays multiple characters.',
  }),
});
