/**
 * Board 05, the Cards board (docs/research/2026-10-29-two-worlds/05-cards.html, 1440 by 1080), its
 * left part: the hand sheet. The build side is its story, engine/ui/cards/Hand.board.stories.tsx,
 * opened through the end-to-end build's story route at the board's moment (the player at 21:51 on
 * Oct 29, with three cards in hand). The glass plan's section 7 lists what is compared: Stick Around
 * and Whoops! in hand, the second armed, the sealed slot, the three state chips, and "On the board,
 * the same card reads like this" with the card's tag on a 2003 post.
 *
 * The board's right part, the play form open on Gloomba's #46, is the app, not a story, and a
 * manifest's first build side is one moment or story, so it is the manifest's second side (`also`,
 * e2e/board-match.ts): the app at the board's moment, pressed as the player reaches the form (the
 * hand, the second Whoops! armed, then "Play Whoops! here" on the last post of the page), with the
 * board's message typed in. Where it differs from the board, by decision:
 *  - The post is Gloomba's #46 and not Spritey's #41 (the glass plan, section 3, item 3), so the target
 *    line is compared by its place, its link by place alone and its words not at all.
 *  - A card is paid for at the Vending Machine; playing it costs only what the post adds (the core loop's
 *    design: a price to buy, and more for a long post when played). The board charges the
 *    card again, "Card 1.00 ... Total 1.25, 4.62 -> 3.37", and the form draws what the server charges: the
 *    card paid ("Card: Paid"), the long post 0.25, "To pay now" 0.25 and a wallet of 4.87 after. The owner
 *    decided it (#78, the glass plan's section 2.1): a card is paid for once, at the machine. So the card's row
 *    and the total's words are the build's (`buildName`) and the amounts are compared as the build draws them.
 *
 * Not compared: a card's face, which is the instance's art (each article is compared by its box and
 * its name; its parts are aria-hidden pictures and words said once by the article's name and
 * description), the heading's type (drawn in outline on the board, solid in the build, where the
 * glass measures no translucent type), and the 2003 window's words, which are the board's own.
 */
import type { BoardManifest } from '../board-match.ts';

const manifest: BoardManifest = {
  board: '05-cards',
  size: { width: 1440, height: 1080 },
  build: { story: 'boards-05-cards--sheet' },
  landmarks: [
    { id: 'eyebrow', role: 'text', name: 'Your hand · 3 cards' },
    { id: 'title', role: 'heading', name: 'Postcards', type: false },

    /* The cards, each rotated a few degrees on the board, so a box is the turned card's own bounds. */
    { id: 'stick-around', role: 'article', name: 'Stick Around, a Sweet postcard', type: false },
    { id: 'whoops', role: 'article', name: 'Whoops!, a Salty postcard, armed', type: false },
    { id: 'sealed', role: 'article', name: 'An empty slot for a future postcard', type: false },
    { id: 'sealed-head', role: 'heading', name: 'Sealed', within: 'sealed' },
    { id: 'sealed-says', role: 'text', name: 'A slot in the Vending Machine waiting for the next postcard.', within: 'sealed' },

    /* The three states, as chips. */
    { id: 'chip-held', role: 'text', name: 'In hand' },
    { id: 'chip-armed', role: 'text', name: 'Armed · pick a post' },
    { id: 'chip-later', role: 'text', name: 'Coming later' },

    /* Where the card meets the board. */
    /* The glass tag is taller than the board's line of words, so the window is compared by where it starts. */
    { id: 'onboard', role: 'region', name: 'How it reads on the board', type: false, box: 'position' },
    { id: 'onboard-head', role: 'text', name: 'On the board, the same card reads like this', within: 'onboard' },
  ],
  also: [{
    name: 'play form',
    build: { moment: '05-cards' },
    press: [
      { role: 'button', name: 'Hand, 3 postcards' },
      /* The Main hand's card names its tagline too (cardLabel in engine/ui/cards/Postcard.tsx), and, as the hand arc draws one face per kind, its two copies: "2 in hand" (the hand-arc design, section 5). */
      { role: 'button', name: 'Whoops!, Salty, Move. Splat a post in ink., common postcard, 2 in hand' },
      /* The last post of the page, #46, the longest of them. */
      { role: 'button', name: 'Play Whoops! on post 46' },
      { role: 'textbox', name: 'Your message', fill: 'you dropped your ink' },
    ],
    landmarks: [
      /*
       * Docked 64px from the window's top as the board draws it, and 48px from its edge where the board draws 40: the overlay's side padding is the spacing scale's `2xl` step (48px;
       * the mapping's step for a 40px length), so the dialog stands 8px left of the board's (docs/plans/2026-12-03-glass-language-design.md section 10). Its height is the card's own form's (below).
       * Its own side room is the `l` step, 24px where the board draws 28 (`xl`, 32px, would wrap the six swatches), so what stands in it is a further 4px left, to 13px in all, and its
       * words and rows are 10px wider than the board's 362px (the `l` step takes 4px from each side, where the tree before the scales was 2px wider than the board's). Its top room is the `xl` step, 32px where the board draws 28, so the bar's words stand 4px lower:
       * the kicker and the title were 1px higher than the board's, and are 3px lower now (3 and 2.8, the line boxes' own half-leading).
       * The target line moved 2px, from 6.8 below the board's to 8.8 (not 4: the bar's 4px, and 2px back from the form's top margin, the `m` step, 16px where it was 18; it was held within the 8px and had no shift).
       * The message box is 2.3px shorter and its hint and count 2.1px shorter: the `snug` leading, 25.2px a line where they were 27.3px (3 lines in the box, 6.3px, and its padding the `s` step, 12px where it was 10, 4px back); the cost rows are 5.8px
       * wider than the board's (the same side room; they were 2.2px narrower).
       * Held from the picture at 1440 (e2e/report/boards/05-cards-play form/build.png): the target line wraps to two lines as the board's does, nothing wrapped or moved under the title, the six swatches stand in one row.
       */
      { id: 'dialog', role: 'dialog', name: 'Whoops!', box: 'position', buildShift: { x: -8 } },
      { id: 'kicker', role: 'text', name: 'Play a card', within: 'dialog', box: 'position', buildShift: { x: -13, y: 3 } },
      { id: 'title', role: 'heading', name: 'Whoops!', within: 'dialog', buildShift: { x: -13, y: 2.8 } },
      /* Close stands on the middle line of the kicker and the title (the owner, 2026-11-17: the bar's parts share one middle line, glass/shell.css), where the board tops it with the kicker. */
      { id: 'close', role: 'button', name: 'Close', within: 'dialog', type: false, buildShift: { x: -5, y: 16.5 } }, // 4px lower than it was, with the bar's words (the `xl` top room); 5px left (the dock's 8px less Close's inset, the `xs` step, 8px where the board draws 6px, and its 4px less side room)
      { id: 'target', role: 'link', name: 'Spritey\'s post #41', buildName: 'Gloomba\'s post #46', within: 'dialog', box: 'position', type: false, buildShift: { x: -13, y: 8.8 } },

      { id: 'ink', role: 'group', name: 'Ink color', within: 'dialog', box: 'none', type: false },
      { id: 'ink-legend', role: 'text', name: 'Ink color', within: 'dialog', buildShift: { x: -13 } },
      ...['Magenta', 'Cyan', 'Yellow', 'Green', 'Orange', 'Violet'].map((name) => ({ id: `ink-${name.toLowerCase()}`, role: 'radio', name, within: 'dialog', type: false, buildShift: { x: -13 } })),

      { id: 'message-label', role: 'text', name: 'Your message', within: 'dialog', box: 'size', buildShift: { width: 10 } },
      { id: 'message', role: 'textbox', name: 'Your message', within: 'dialog', box: 'size', buildShift: { width: 10, height: -2.3 } },
      { id: 'message-hint', role: 'text', name: 'Shown on the card\'s Act. Plain text.', within: 'dialog', box: 'size', buildShift: { height: -2.1 } },
      { id: 'message-count', role: 'text', name: '20 / 200', within: 'dialog', box: 'size', buildShift: { height: -2.1 } },

      /*
       * The card's own form is taller than the board's six swatches (the picker and the preview of the
       * ink, the screens' design, section 11), so the dialog is taller than the board's 952px and
       * everything between it and the foot stands lower than on the board and is compared by its size;
       * the rows' words are the build's where #78 decided a card is paid once (see the header).
       */
      { id: 'cost-card', role: 'text', name: 'Card', within: 'dialog', box: 'none' },
      { id: 'cost-long', role: 'text', name: 'Long post, +0.25 per 500 characters', buildName: 'Long post, +0.25 per 1000 characters', within: 'dialog', box: 'size', buildShift: { width: 5.8 } },
      /* "Total" is "To pay now" in the build, and 22px on the board where the closed list's nearest is body's 21. */
      { id: 'cost-total', role: 'text', name: 'Total', buildName: 'To pay now', buildSize: 21, within: 'dialog', box: 'none' },
      /* The amounts. The board charges the card again (1.00, total 1.25); the build says it is paid and charges the post's 0.25 (#78). */
      { id: 'cost-card-amount', role: 'text', name: '1.00', buildName: 'Paid', within: 'dialog', box: 'none', type: false },
      { id: 'cost-long-amount', role: 'text', name: '0.25', within: 'dialog', box: 'none', type: false },
      { id: 'cost-total-amount', role: 'text', name: '1.25', buildName: '0.25', within: 'dialog', box: 'none', type: false },
      { id: 'wallet', role: 'img', name: 'Wallet after playing: 3.37 of 6.00', buildName: 'Wallet after playing: 4.87 of 6.00', within: 'dialog', box: 'size', type: false },
      { id: 'fine', role: 'text', name: 'Playing is a public Act under Pipewrench\'s name. Only solid Aura is spent; the ghost doesn\'t count.', within: 'dialog', box: 'size', buildShift: { width: 10 } },

      /* The foot follows the taller form down the dialog, so the buttons are compared by size. */
      /*
       * The two buttons are GlassButtons in a ButtonRow (the glass polish, design section 2; the play form is one of the dialogs on the parts): 48px
       * of Barlow Condensed at the body's 21px, where the board draws 60px of Anton at 24px. Held by the layout check (e2e/glass-layout.spec.ts)
       * and parts.test.tsx, and not compared here.
       */
      { id: 'play', role: 'button', name: 'Play as Pipewrench', within: 'dialog', box: 'none', type: false },
      { id: 'cancel', role: 'button', name: 'Cancel', within: 'dialog', box: 'none', type: false },
    ],
  }],
};

export default manifest;
