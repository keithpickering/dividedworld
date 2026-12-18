/**
 * Divided World's front door: the made-up thread a signed-out visitor reads in place of the board, the developer persona's note under it,
 * and the HUD's prompt (docs/plans/2026-11-23-wiggler-front-door-design.md). The thread is the forum's half of the Wiggler thread
 * (docs/plans/2026-11-22-wiggler-thread-design.md): an earnest sprite sheet, a Heel's insult, a confused Jabroni, a rant taped over, the
 * Face's burn, the shading critique, the "fix", the AI accusation and the exit. The Mods' half stays with the film. The words are the owner's.
 *
 * The cast is one character of each posting class, each shown through the postbit's real "Revealed:" line; the Lurker reads the room and
 * never posts, so it is absent by design. They are made-up names with no profile behind them. Hotel Mario (the Heel) is named for the game
 * Hotel Mario, so Chadluminum's "7 hotels in one night" on #6 reads as a joke about that character and never as a shot at a player.
 * Reply Guy is named for what he does first, the reply on #2, so a visitor who has never used a forum reads the page as a thread of replies.
 *
 * `{{setting:<path>}}` marks a number a retune would change; the engine fills it from the settings in force, so no number is typed here.
 * `rank` is an index into the instance's ranks (../index.ts), so the pips differ.
 *
 * The counts are a quiet thread's: a post gets nought to two reactions of one kind, and only the hits get several. #3 (the burn on the
 * sheet) is thrown tomatoes, #5's seven thumbs-ups answer Hotel Mario's complaint about the one on #3, and #6's skulls are Chadluminum's burn landing.
 * A visitor's own reactions are added on their screen alone (docs/plans/2026-11-07-front-door-play-design.md).
 *
 * Where each card sits, and why:
 * - **#1 and #2 wear nothing.** The thread opens as a plain forum would, Snuckles's sheet and Reply Guy's kind word, so the Whoops! on #3 is the
 *   first card a visitor sees and lands on the first inflammatory post.
 * - **Whoops! on #3**, thrown by Chadluminum ("Try a taste-a my spaghetti sauce 🤌") in `#e8402a`, a custom hex near the 🍅 so the splat reads as "your post got lots of tomatoes"
 *   (seed 1, picked from a scan of seeds for one that covers most of the words). Hotel Mario, whose post it is, has washed part of it in a hurry:
 *   two messy, slanted streaks through his words, no more than leaves each line just legible at a desktop's width and a phone's (most of the
 *   ink stays): the play's saved state is his wash. The Lens reports the wash truthfully, and a visitor can scrub further on their own screen.
 * - **Autocorrect x3 on #5** at layers 1 to 3, tape over Hotel Mario's rant: Reply Guy's, then two of Chadluminum's, so a visitor sees that one
 *   character may play a card on a post more than once.
 * - **Overreaction on #6**, Reply Guy's skull, scored as Hype and counted under its local key (`x-1f480`), with two Feelin' Fabs (a stack that
 *   glows: Reply Guy's, and Snuckles's "I get it!", each hearted) and a Steel Chair.
 * - **Below the Fold on #8**, Snuckles's "fix", folded away by Serious Deer: she hid the shaded sheet once she had decided it was AI, and
 *   #9 says so, which is what sends Snuckles out on #10. A plain post between the fold and the curtain keeps the two plays (and their cues)
 *   from landing back to back.
 * - **It's Curtains and Steel Chair x3 on #10**, Snuckles's exit. Reply Guy hangs a red curtain over it, so a visitor opens it
 *   to a drumroll and a ta-da, and the post's effects start only then: Hotel Mario, Chadluminum and Serious Deer, who argued all thread, unite
 *   against him. The first two throw folding chairs and the third a fire extinguisher, the rarest thing the card throws. What a throw is gets
 *   rolled from its play's id (./steel-chair/objects.ts), so these three plays name their ids, each picked from a scan for the roll it gives.
 *
 * #4, Snuckles's sincere defense of Steamboat Willie, #7, Serious Deer's note on the pillow shading, and #9, her AI accusation, wear
 * nothing: plain posts among the loud ones, so the cues on the Whoops!, the Autocorrects, the fold and the curtain read one at a time,
 * and not every card in the deck is shown.
 *
 * The wash is shapes (./front-door/marks.ts, wash passes across bands) turned into the card's own strokes with a fixed seed, so every visitor
 * sees the same hand-drawn passes; move one by changing a number. The wash's `aspect` is post #3's body, width over height, as measured on a
 * desktop board. The two sprite sheets are bundled (`?url`) and written root-relative; the page makes them absolute against its own origin.
 *
 * Each line of the note's list opens with one of the instance's prose icons (./prose-icons/icons.tsx), drawn where its bullet was.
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
import replyGuyPortrait from './avatars/replyguy_portrait.png?url';
import replyGuySquare from './avatars/replyguy_square.png?url';
import sheet from './front-door/wiggler-sheet.gif?url';
import sheetShadow from './front-door/wiggler-sheet-dropshadow.gif?url';
import { washPasses } from './front-door/marks.ts';

/** When the sample cast revealed their classes: a fixed day, so the postbit's dated line reads the same for every visitor. */
const REVEALED_AT = '2026-10-03T12:00:00Z';

/** Post #3's body, as the Effect measures it at a desktop board: width over height (the Whoops! wash is drawn at it). */
const WASH_ASPECT = 2.8;

/** Post #1's words. */
const SHEET_BODY = `Hi divided world, it's ya boy Snuckles here with my first ever sprite sheet. He's an original character I invented after I saw him in a Mario game.\n\n[img]${sheet}[/img]\n\nLet me know what you think!`;

export const frontDoor: FrontDoorUi = Object.freeze({
  title: 'Look At My Wiggler Sprites',
  label: 'Sample Thread',
  cast: Object.freeze([
    Object.freeze({ key: 'snuckles', name: 'Snuckles', rank: 0, posts: 2817, revealed: Object.freeze({ class: 'jabroni', at: REVEALED_AT }), avatarPortrait: snucklesPortrait, avatarSquare: snucklesSquare }),
    Object.freeze({ key: 'hotelmario', name: 'Hotel Mario', rank: 1, posts: 212, revealed: Object.freeze({ class: 'heel', at: REVEALED_AT }), avatarPortrait: hotelPortrait, avatarSquare: hotelSquare }),
    Object.freeze({ key: 'chadluminum', name: 'Chadluminum', rank: 3, posts: 1204, revealed: Object.freeze({ class: 'face', at: REVEALED_AT }), avatarPortrait: chadPortrait, avatarSquare: chadSquare }),
    Object.freeze({ key: 'deer', name: 'Serious Deer', rank: 2, posts: 388, revealed: Object.freeze({ class: 'technician', at: REVEALED_AT }), avatarPortrait: deerPortrait, avatarSquare: deerSquare }),
    Object.freeze({ key: 'replyguy', name: 'Reply Guy', rank: 4, posts: 1224, revealed: Object.freeze({ class: 'tweener', at: REVEALED_AT }), avatarPortrait: replyGuyPortrait, avatarSquare: replyGuySquare }),
  ]),
  posts: Object.freeze([
    Object.freeze({
      by: 'snuckles',
      body: SHEET_BODY,
      reactions: Object.freeze({ heart: 1 }),
    }),
    Object.freeze({
      by: 'replyguy',
      body: 'The walk looks like it was hard to make 💪',
      reactions: Object.freeze({ heart: 1 }),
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
    }),
    Object.freeze({
      by: 'hotelmario',
      body: 'Who was that react from?! Come fight me like a man and I\'ll show ya where to put that thumbs up.',
      reactions: Object.freeze({ 'thumbs-up': 7, tomato: 2 }),
      plays: Object.freeze([
        Object.freeze({ card: 'autocorrect', by: 'replyguy', layer: 1, config: Object.freeze({ phrase: 'a man', replacement: 'a Goomba' }) }),
        Object.freeze({ card: 'autocorrect', by: 'chadluminum', layer: 2, config: Object.freeze({ phrase: 'where', replacement: 'how' }) }),
        Object.freeze({ card: 'autocorrect', by: 'chadluminum', layer: 3, config: Object.freeze({ phrase: 'put that thumbs up', replacement: 'do the Mario' }), reactions: Object.freeze({ laughing: 2 }) }),
      ]),
    }),
    Object.freeze({
      by: 'chadluminum',
      body: 'Big talk from a guy whose girlfriend went to 7 hotels in one night.',
      reactions: Object.freeze({ 'x-1f480': 4, fire: 2, 'hundred-points': 1 }),
      plays: Object.freeze([
        Object.freeze({ card: 'overreaction', by: 'replyguy', config: Object.freeze({ emoji: '💀', quadrant: 'excitedPositive' }) }),
        Object.freeze({ card: 'feelin-fab', by: 'replyguy', layer: 1, config: Object.freeze({}), reactions: Object.freeze({ heart: 2 }) }),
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
      plays: Object.freeze([Object.freeze({ card: 'below-the-fold', by: 'deer', config: Object.freeze({}) })]),
    }),
    Object.freeze({
      by: 'deer',
      body: 'After analyzing the pixels in this sprite sheet I have come to the unfortunate conclusion that it was created with the assistance of generative AI.',
      reactions: Object.freeze({ 'thumbs-down': 1 }),
    }),
    Object.freeze({
      by: 'snuckles',
      body: 'That does it! I\'ll kindly take my Wigglers elsewhere!!!',
      reactions: Object.freeze({ laughing: 2 }),
      plays: Object.freeze([
        Object.freeze({ card: 'its-curtains', by: 'replyguy', config: Object.freeze({ fabric: 'red' }) }),
        Object.freeze({ id: 'pile-on-1', card: 'steel-chair', by: 'hotelmario', layer: 1, config: Object.freeze({}) }),
        Object.freeze({ id: 'pile-on-2', card: 'steel-chair', by: 'chadluminum', layer: 2, config: Object.freeze({}) }),
        Object.freeze({ id: 'pile-on-44', card: 'steel-chair', by: 'deer', layer: 3, config: Object.freeze({}) }),
      ]),
    }),
  ]),
  note: [
    'UH...NO?',
    '',
    'Sorry about all that. Everyone on this forum is such a Character. Want to be one too?',
    '',
    '- {{icon:masks}} **{{Setting:charactersPerPlayer}} alts. Zero receipts.** Play up to {{setting:charactersPerPlayer}} secret identities, each with a class no other player can see.',
    '- {{icon:megaphone}} **Find your bit and commit.** Every class thrives on a different posting style. Clock what gets the crowd going, and milk it for all it\'s worth.',
    '- {{icon:cards}} **Stack Aura daily.** Reactions pay out as Aura at the daily settlement. Spend it on booster packs for Cards to add effects to posts and spark even bigger reactions.',
    '- {{icon:robot}} **Charm the powers that be.** Slip past Mod Bots and appease the almighty "Administrator". Learn what makes them tick, and you might even sweet-talk them onto your side.',
    '',
    'This is rated M. Or it probably would be, if the ESRB would get back to me. I think they might not rate this kind of thing.',
  ].join('\n'),
  prompt: Object.freeze({
    title: 'Who will you play?',
    line: 'Divided World: a forum and a fighting game all-in-one.',
  }),
});
