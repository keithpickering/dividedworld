/**
 * Booster packs board 01, the machine (docs/research/2026-11-07-booster-packs/01-machine.html, 1440 by 1080), as the story `Boards/Booster packs`,
 * `Machine` (engine/ui/vending/Packs.board.stories.tsx) draws it with the Booster selected by a press, as a player does: the wallet and the hand, the
 * machine's slots in the admin's order (the Booster in A1, the machine's ten on-sale slots, the Boss's pull and mark-up on two of them, every uncommon and rarer card hidden and drawing no slot), the selected pack's price, what is in it and Buy beside the slots, and the column to the right: the pack's odds, and the Boss's moves in
 * force in plain words. The plan is docs/plans/2026-11-04-booster-packs-plan.md, Task 5.
 *
 * Departures, by decision, each named where it is set:
 *  - The menu is the glass's, as every glass page holds it (e2e/boards/07-vending.ts): Back is held by its y and height, and its key cap is hidden from its name.
 *  - The type: the head's eyebrow, the wallet's figures and Buy are the glass's sizes (body 21px, display-s 26px, 32px) where the board draws 20, 30 and 40px, and
 *    the moves' heading is the label's 20px where the board draws 19, so each is held by its place and not its type; the odds' caption is the glass's display
 *    size (40px, `--kb-glass-type-heading-size`) where the board draws 44px. The glass's type scale is the owner's (the glass polish, design section 7).
 *  - The words of a move are the engine's, from the move's kind and its demand's catalog (machine-words.ts), where the board's are drawn by hand: the board
 *    says "once 12 different characters post in Tomato Talk (7 so far)", the build "if its demand is met: 12 different characters to post in <the board>
 *    (7 of 12 so far)". So only the bold clause that opens each is found by its words, and the rest of each is held by its place.
 *  - A sold out slot's chip says "SOLD OUT" alone: with the code beside it ("A2 · SOLD OUT"), the chip and the info control would not fit one shelf at the
 *    glass's type size, and a wrapped shelf makes every row of the machine taller. The slot's own name carries the code's place.
 *  - The kind word is the instance's (Move, Reversal, Gimmick) where the board draws Cast, Set and Use. The machine's slots are the instance's rule (instances/divided-world/machine.ts), not the
 *    board's drawing: the Booster, then the common cards on sale by play and name (Autocorrect, Below the Fold, Feelin' Fab, Hype-Up, Overreaction, Stick Around, THIS, Whoops!, You Were Saying?),
 *    and every uncommon, rare and legendary card hidden, which draws no slot. That is ten slots in the board's ten places, so each slot is held by its place with no shift, and what stands in a place is the
 *    build's (`buildName`) where the board draws other cards: the board's A2 (Whoops!, pulled) is the build's Autocorrect, and the build's Whoops! stands in E1 (pulled, as the story seeds it), Stick Around, the one
 *    marked up (the board's mark was on E1), in D1, and You Were Saying? in the board's sealed E2. The moves' words are the build's (Whoops! pulled, Stick Around marked up).
 *    Stick Around's marked-up plate ("D1 · 0.50 0.75") is too wide to share its shelf with the info button, so the shelf wraps and its row grows (the engine's vending.css); the rows share the
 *    height, so each row under the first stands about 38px lower than the row above it does (36, 74, 113 and 151px at rows B to E).
 *  - A slot's price is "orbs" and the board's "orb" (the glass's names say "0.50 orbs" and "2.50 orbs", as board 07 holds them).
 *  - The wallet's name says "buying Booster", where the board draws "buying the Booster": a card's reads "buying Whoops!" and a pack is named as one.
 *  - The machine's sign is a marquee the instance picks at random, and the machine's drawing is the instance's art (`data-kb-art`): not compared.
 *  - The "1 slot empty" line under the Boss's moves is the machine's own and no board draws it (E2 is the board's sealed slot): not compared.
 */
import type { BoardManifest, Landmark } from '../../board-match.ts';
import { withMoves, type Moves, themedBack } from '../../board-moves.ts';
import { PRESSES } from './02-reveal.ts';

const PACK = 'Buy Booster, 2.50 orbs, a pack of 5 postcards';

const manifest: BoardManifest = {
  board: '2026-11-07-booster-packs/01-machine',
  size: { width: 1440, height: 1148 },
  build: { story: 'boards-booster-packs--machine' },
  press: [{ role: 'button', name: PACK }],
  landmarks: [
    { id: 'menu', role: 'navigation', name: 'Menu', type: false },
    themedBack({ id: 'menu-back', role: 'link', name: 'ESC BACK TO THE BOARD', buildName: 'Back to the board', within: 'menu', box: 'height' }),
    /*
     * The Market tab and the strip under the bar on its pages (docs/plans/2026-12-11-trading-post-look-design.md section 3):
     * the board is redrawn with the strip (the bar is 153px, its first row 85 and the strip 68), and the page under it
     * stands 68px lower. The links are held by their y and height, as board 07 holds them.
     */
    { id: 'menu-market', role: 'link', name: 'Market', within: 'menu', box: 'height' },
    { id: 'strip-vending', role: 'link', name: 'Vending Machine', within: 'menu', box: 'height' },
    { id: 'strip-trading', role: 'link', name: 'Trading Post', within: 'menu', box: 'height' },

    /*
     * The spacing scale moved the machine (docs/plans/2026-12-03-glass-language-design.md section 10), each part by what is measured: the page's top room is the `xl` step, 32px where it was 36, so the head stands 4px
     * higher; the title takes the `solid` leading, 7.97px taller than 0.95 made it; the wallet's side room is the `l` step (24px where it was 20, 4px further in) and its top room the `m` step (16 where it was 18, 2px),
     * so the wallet's words stand 5.97px lower below the taller title; the machine's column gap is the `xl` step (32px where it was 36), so the machine and its panel stand 4px left and the right column 8px; the slots' padding
     * and gap are the `m` step (16px where they were 14), 2px further in each side, and the rows' gap the `xs` step (8px where it was 6), 2px more at each row.
     */
    { id: 'eyebrow', role: 'text', name: 'Spend Aura', type: false, buildShift: { y: -4 } },
    { id: 'title', role: 'heading', name: 'Vending Machine', type: false, buildShift: { y: -4, height: 7.97 } },
    { id: 'wallet', role: 'region', name: 'Your wallet', box: 'across', type: false },
    { id: 'wallet-orbs', role: 'img', name: 'Wallet: 5.62 of 6.00; buying the Booster leaves 2.62', buildName: 'Wallet: 5.62 of 6.00; buying Booster leaves 3.12', within: 'wallet', box: 'across', type: false, buildShift: { x: 4 } },
    { id: 'wallet-after', role: 'text', name: '2.62', buildName: '3.12', within: 'wallet', box: 'position', type: false, buildShift: { x: 4, y: 5.97 } },
    { id: 'hand', role: 'link', name: 'Your hand 2 → 7', box: 'none', type: false },

    /* The slots: each by its button, in the admin's order. */
    { id: 'slot-a1', role: 'button', name: 'Buy Booster, 3.00 orb, a pack of 5 postcards, selected', buildName: `${PACK}, selected`, type: false, box: 'position', buildShift: { x: -2, y: -2 } },
    { id: 'slot-a2', role: 'button', name: 'Whoops!, sold out: pulled by the Boss until Nov 9', buildName: 'Buy Autocorrect, 0.50 orbs, common Move', type: false, box: 'position', buildShift: { x: -3, y: -2 } },
    { id: 'slot-b1', role: 'button', name: 'Buy Stick Around, 1.00 orb, common Cast', buildName: 'Buy Below the Fold, 0.50 orbs, common Move', type: false, box: 'position', buildShift: { x: -2, y: 36 } },
    { id: 'slot-b2', role: 'button', name: 'Buy Autocorrect, 1.00 orb, common Cast', buildName: "Buy Feelin' Fab, 0.20 orbs, common Move", type: false, box: 'position', buildShift: { x: -3, y: 36 } },
    { id: 'slot-c1', role: 'button', name: 'Buy Bluff, 0.25 orb, common Set', buildName: 'Buy Hype-Up, 0.50 orbs, common Move', type: false, box: 'position', buildShift: { x: -2, y: 76 } },
    { id: 'slot-c2', role: 'button', name: "Buy Feelin' Fab, 0.20 orb, common Cast", buildName: 'Buy Overreaction, 0.50 orbs, common Move', type: false, box: 'position', buildShift: { x: -3, y: 76 } },
    { id: 'slot-d1', role: 'button', name: 'Buy Trap Card, 1.50 orb, uncommon Set', buildName: 'Buy Stick Around, 0.75 orbs, marked up from 0.50, common Move', type: false, box: 'position', buildShift: { x: -2, y: 117 } },
    { id: 'slot-d2', role: 'button', name: 'Buy Force Field, 1.50 orb, uncommon Use', buildName: 'Buy THIS, 0.20 orbs, common Move', type: false, box: 'position', buildShift: { x: -3, y: 117 } },
    { id: 'slot-e1', role: 'button', name: 'Buy Glitter Bomb, 2.25 orb, marked up from 1.50, uncommon Cast', buildName: 'Whoops!, sold out: pulled by the Boss until Nov 9', type: false, box: 'position', buildShift: { x: -2, y: 157 } },
    { id: 'slot-e2', role: 'img', name: 'Empty slot E2, waiting for a future postcard', buildRole: 'button', buildName: 'Buy You Were Saying?, 0.50 orbs, common Move', type: false, box: 'position', buildShift: { x: -3, y: 157 } },

    /* Beside the slots: the pick, what is in the pack, and Buy. */
    { id: 'selected', role: 'region', name: 'Selected', buildRole: 'status', buildName: 'Selected: A1, Booster, 2.50', type: false, box: 'across', buildShift: { x: -4 } },
    { id: 'in-pack', role: 'region', name: 'In this pack', type: false, box: 'across', buildShift: { x: -4 } },
    { id: 'buy', role: 'button', name: 'Buy Booster · 3.00', buildName: 'Buy Booster · 2.50', box: 'across', type: false, buildShift: { x: -4 } },

    /* The column to the right: the pack's odds, and the Boss's moves in force. */
    { id: 'about', role: 'complementary', name: 'About the Booster', box: 'across', type: false, buildShift: { x: -8 } },
    { id: 'odds', role: 'table', name: 'Booster odds', box: 'across', type: false, buildShift: { x: -8 } },
    { id: 'moves-heading', role: 'heading', name: 'The Boss\'s moves', box: 'across', type: false, buildShift: { x: -8 } },
    { id: 'move-pull', role: 'text', name: 'Whoops! is pulled', box: 'across', buildShift: { x: -8 } },
    { id: 'move-markup', role: 'text', name: 'Glitter Bomb is marked up', buildName: 'Stick Around is marked up', box: 'across', buildShift: { x: -8 } },
  ],
};

export default manifest;

/*
 * Booster packs board 04, the phone (docs/research/2026-11-07-booster-packs/04-phone.html): four screens at 390 by 844 side by side on one page. A phone board
 * has one parent and is compared at 390 by 844 (e2e/boards.spec.ts), so this export is the whole board: the machine is its own side, and the reveal's two
 * screens are further sides (`also`), each its own build against the same page; the fourth, the machine's admin page, is the third side (the plan's Task 6).
 * The board page is opened at 390 wide with its screens at x = 20, 430, 840 and 1250; each landmark of a screen is found as that screen's nth and measured
 * from that screen's menu bar (the admin screen's bar is the page's nth navigation, 1), or, for a reveal (it has none), from its dialog's corner (`origin`), so a screen's place on the page is never compared.
 *
 * What the phone board draws that the build does not follow, by decision:
 *  - The board draws the machine "scrolled to the selected Booster": the menu bar, then the pick, what is in the pack, Buy and the odds. The build is the
 *    stack of the whole page (the head, the wallet, the machine's slots, then the pick), so the pick is wherever the page puts it and the parts of the
 *    selected pack are held from each other (`origin`, from the pick's foot), never from the bar.
 *  - The build holds the pick, what is in the pack and Buy inside the machine's body (12px in on each side, the machine's frame), where the board draws them
 *    the column's width, so their widths are not compared, and the odds stand 12px further left than the machine's parts. The tray (the machine's art,
 *    `data-kb-art`) and the machine's frame stand between Buy and the odds, which the board omits: the odds are 102px lower. The bar is the signed-in
 *    bar, with its row of tabs under Back, which the board's bar does not draw, so only Back is compared.
 *  - A button is the glass's phone control, 40px tall where the board draws 48 and 44, so a button is held by its y with that height, and what stands
 *    under a button's row follows. After the last card the build's second row is "Back to the machine" (the board's phone has Done alone), so the line under
 *    it stands 53px lower than the board's.
 *  - The type is the glass's phone tokens (the odds 17px, its caption 26px) where the board draws the desktop's sizes and 34px; no type is compared.
 *  - The board's Turn the next card is "TAP FOR THE NEXT CARD" and its hint "Tap the card, or swipe it away, to turn the next one."; the build's button says
 *    "Turn the next card" at every width (a tap on the pile or a swipe turns it too), and its hint adds that all five are already in the hand. The board's phone
 *    has no key cap on Close.
 *  - The admin screen (`The machine, for an admin`; the story is engine/ui/admin/Machine.board.stories.tsx) is held as board 05 holds the 1440 page
 *    (e2e/boards/2026-11-07-booster-packs/05-admin.ts), each part from a part above it, with its departures: the board's phone has no lead under the title (the
 *    1440 board's lead does not appear on it), so the lead is not compared; the board draws "seven more slots, then Save changes" and no Save, so only the first three
 *    slots (Booster, Whoops!, Stick Around) are held. The strip's buttons are the glass's phone control (The machine 12px narrower than the board's, and standing 103px further right of the board's for the Reports button the reports plan, Task 7, put before it), the
 *    first row stands 16px lower under the strip, and the third 39px higher under the second (the board's Whoops! row draws a tag line that the build's Autocorrect row does not), and the move
 *    arrows and the price stand 18, 9 and 17px to the left of the board's, 10px lower, for the glass's control measure. Move down is 15px nearer the board's
 *    than Move up because a glass button is at least as wide as the spinner it holds in its label's cell (Button.tsx, parts.css), so the arrow before it is wider. The title stands 17px lower under the bar
 *    and the strip 178px under the title, for the lead the build draws between them. A slot's name in the build reads "Move up" as "<slot>: move up", as board 05 names it. The glass's controls are
 *    its own measure, so a control is held by its place and not its size, and the title's type is the glass's.
 */
const PHONE = '2026-11-07-booster-packs/04-phone';

/** The menu bar of the screen that is the board page's `nth` (the machine's), and Back in it, as the phone's bar draws them. */
const bar = (nth: number): Landmark[] => [
  { id: 'menu', role: 'navigation', name: 'Menu', nth, buildNth: 0, type: false, box: 'none' },
  { id: 'menu-back', role: 'link', name: '‹ BACK TO THE BOARD', buildName: 'Back to the board', within: 'menu', origin: 'menu', box: 'height', type: false },
];

/** A part held by its place, x and y, measured from `origin`, shifted by what the phone's type and the build's words make. */
const at = (id: string, role: string, name: string, origin: string, shift: Landmark['buildShift'] = {}, more: Partial<Landmark> = {}): Landmark => ({
  id, role, name, origin, box: 'position', type: false, buildShift: shift, ...more,
});

/** A reveal screen of the board page: the dialog is the `nth`, and every part is measured from its corner. */
const reveal = (nth: number): Landmark => ({ id: 'dialog', role: 'dialog', name: 'Opening a Booster', nth, buildNth: 0, type: false, box: 'none' });

/**
 * The glass's scales (docs/plans/2026-12-03-glass-scales-plan.md, Task 11; docs/plans/2026-12-03-glass-language-design.md section 10): each move below is measured from this board's build before and after the
 * step the screens' stylesheets take, and is added to the shift a landmark already has (e2e/board-moves.ts).
 *  - On the phone the lead and the note are the `body` role's 17px (21px): the table's first row stands 49px higher where they wrap fewer lines, less 4px for the page strip's xl margin (32px for 28px): the title's move and the
 *    machine's move are -45.5px. Each row's code is the `body` role at 17px and its arrows, price and availability stand 2.8px to 4.7px higher and 2px to 3.8px narrower in the rows' flex line.
 */
const SCALES_THE_MACHINE_FOR_AN_ADMIN: Moves = {
  moves: { y: -45.5 },
  machine: { y: -45.5 },
  'a1-code': { y: -2.8, width: -3.2, height: -5.8 },
  'a1-up': { y: -2.9 },
  'a1-down': { y: -2.9 },
  'a1-availability': { y: -4.7, width: -2 },
  'a1-price': { y: -4.7 },
  'a2-code': { width: -3.8, height: -5.8 },
  'a2-up': { y: -2.9 },
  'a2-down': { y: -2.9 },
  'a2-availability': { y: -4.7, width: -2 },
  'a2-price': { y: -4.7 },
  'b1-code': { width: -3.1, height: -5.8 },
  'b1-up': { y: -2.9 },
  'b1-down': { y: -2.9 },
  'b1-availability': { y: -4.7, width: -2 },
  'b1-price': { y: -4.7 },
};

const phoneDrawn: BoardManifest = withMoves({
  board: PHONE,
  size: { width: 390, height: 844 },
  build: { story: 'boards-booster-packs--machine-phone' },
  press: [{ role: 'button', name: PACK }],
  landmarks: [
    ...bar(0),
    /*
     * The strip of the Market's pages under the bar (docs/plans/2026-12-11-trading-post-look-design.md section 3), two equal chips 40px tall, as the app draws them on a phone. The board draws the bar as Back alone, and the build's
     * bar holds the tab row between Back and the strip, so the chips are held by their place from the menu's foot (what the bar holds above is not compared), by their y and height.
     */
    at('strip-vending', 'link', 'VENDING MACHINE', 'menu', {}, { buildName: 'Vending Machine', within: 'menu', originEdge: 'bottom', box: 'height' }),
    at('strip-trading', 'link', 'TRADING POST', 'menu', {}, { buildName: 'Trading Post', within: 'menu', originEdge: 'bottom', box: 'height' }),
    { id: 'selected', role: 'region', name: 'Selected', buildRole: 'status', buildName: 'Selected: A1, Booster, 2.50', type: false, box: 'none' },
    /* The panel's gap is the spacing scale's `m` step, 16px where it was 18, so each part stands 2px nearer the one above it (docs/plans/2026-12-03-glass-language-design.md section 10). */
    at('in-pack', 'region', 'In this pack', 'selected', { y: -2 }, { originEdge: 'bottom' }),
    at('buy', 'button', 'Buy Booster · 3.00', 'in-pack', { y: -2 }, { buildName: 'Buy Booster · 2.50', originEdge: 'bottom' }),
    at('about', 'complementary', 'About the Booster', 'buy', { x: -12, y: 102 }, { originEdge: 'bottom' }),
    at('odds', 'table', 'Booster odds', 'about'),
  ],
  also: [
    {
      name: 'The reveal, three turned',
      build: { story: 'boards-booster-packs--machine-phone' },
      press: [...PRESSES, { role: 'button', name: 'Turn the next card' }, { role: 'button', name: 'Turn the next card' }, { role: 'button', name: 'Turn the next card' }],
      landmarks: [
        reveal(0),
        at('title', 'heading', 'Booster', 'dialog', {}, { within: 'dialog', box: 'height' }),
        at('count', 'text', '3 OF 5 TURNED OVER', 'dialog', {}, { within: 'dialog', box: 'height' }),
        at('turn', 'button', 'TAP FOR THE NEXT CARD', 'dialog', { height: -8 }, { buildName: 'Turn the next card', within: 'dialog', box: 'height' }),
        at('all', 'button', 'TURN ALL', 'dialog', { y: -8, height: -4 }, { buildName: 'Turn all', within: 'dialog', box: 'height' }),
        at('close', 'button', 'CLOSE', 'dialog', { y: -8, height: -4 }, { within: 'dialog', box: 'height' }),
        at('hint', 'text', 'Tap the card, or swipe it away, to turn the next one.', 'dialog', { y: -12, height: 26 }, { buildName: 'Tap the card, or swipe it away, to turn the next one. All five are already in your hand.', within: 'dialog', box: 'height' }),
      ],
    },
    {
      name: 'The reveal, all turned',
      build: { story: 'boards-booster-packs--machine-phone' },
      press: [...PRESSES, { role: 'button', name: 'Turn all' }],
      landmarks: [
        reveal(1),
        at('title', 'heading', 'Booster', 'dialog', {}, { within: 'dialog', box: 'height' }),
        at('count', 'text', '5 OF 5 · ALL IN YOUR HAND', 'dialog', {}, { within: 'dialog', box: 'height' }),
        at('tag', 'text', 'RARE · MAIN EVENT', 'dialog', { height: 3 }, { within: 'dialog', box: 'height' }),
        at('done', 'button', 'DONE', 'dialog', { height: -8 }, { within: 'dialog', box: 'height' }),
        at('hint', 'text', 'These five are already in your hand.', 'dialog', { y: 53, height: 25 }, { buildName: 'These five are already in your hand. Main Event isn\'t sold on its own; this is one of the ways to get it.', within: 'dialog', box: 'height' }),
      ],
    },
    {
      name: 'The machine, for an admin',
      build: { story: 'boards-00-admin-machine--admin-machine-phone' },
      landmarks: [
        ...bar(1),
        at('title', 'heading', 'THE MACHINE', 'menu', { y: 17 }, { buildName: 'The machine', originEdge: 'bottom' }),
        at('moves', 'link', 'MOVES', 'title', { y: 178 }, { buildName: 'Moves', originEdge: 'bottom' }),
        at('machine', 'link', 'THE MACHINE', 'title', { x: 91, y: 178 }, { buildName: 'The machine', originEdge: 'bottom' }),
        ...([['a1', 'A1', 'Booster', 'moves', 'Booster'], ['a2', 'A2', 'Whoops!', 'a1-code', 'Autocorrect'], ['b1', 'B1', 'Stick Around', 'a2-code', 'Below the Fold']] as const).flatMap(([k, code, card, from, built], i) => [
          at(`${k}-code`, 'text', code, from, k === 'a1' ? { y: 16 + 42.3 } : k === 'b1' ? { y: -39 } : {}, { originEdge: 'bottom' }),
          at(`${k}-up`, 'button', 'Move up', `${k}-code`, { x: -18, y: 10 }, { buildName: `${built}: move up`, nth: i, buildNth: 0 }),
          at(`${k}-down`, 'button', 'Move down', `${k}-code`, { x: -9, y: 10 }, { buildName: `${built}: move down`, nth: i, buildNth: 0 }),
          at(`${k}-availability`, 'combobox', `${card}: availability`, `${k}-code`, {}, { buildName: `${built}: availability` }),
          at(`${k}-price`, 'textbox', `${card}: price`, `${k}-code`, { x: -17 }, { buildName: `${built}: price` }),
        ]),
      ],
    },
  ],
}, {}, { 'The machine, for an admin': SCALES_THE_MACHINE_FOR_AN_ADMIN });

/**
 * The title lockup on the phone (docs/plans/2026-12-03-glass-look-plan.md, Task 8; docs/plans/2026-12-03-glass-language-design.md section 3): the title leans on a slab that spans the width and holds its line in the board's room, 20px above it and 10px below it (the owner's note of 2026-12-06)
 * (the phone's title is capped at 17vw, and wraps where the words are long), so what follows the head stands lower than the board draws it. Each move below is the distance of this board's landmark from the build's, measured with the lockup as it stands, and is
 * added to the shift a landmark already has (e2e/board-moves.ts).
 * The heading stands 12px higher than the board draws it: the slab's top is the menu bar's foot and the title's line begins 20px below it, the board's own room above the line (the owner's note of 2026-12-06 on the title lockup's padding; the glass language design, section 3); the board draws its title the rest of the way lower.
 */
const PHONE_LOCKUP_THE_MACHINE_FOR_AN_ADMIN: Moves = {
  title: { y: -12 },
  moves: { y: 6 },
  machine: { y: 6 },
};

/**
 * The strip of the admin's pages is the glass's tabs (docs/plans/2026-12-03-glass-screens-plan.md, Task 10): on a phone it is one row that scrolls sideways with the current tab in view, so Moves stands 98px to the left of
 * where the board draws it and The machine 80px, and the row no longer wraps to a second line (the 42.3px in the first slot's shift above), so the slots stand 42px higher and 98px further right from Moves.
 */
const PHONE_TABS_THE_MACHINE_FOR_AN_ADMIN: Moves = {
  moves: { x: -98.5 },
  machine: { x: -80 },
  'a1-code': { x: 98.5, y: -42 },
};

export const phone: BoardManifest = withMoves(withMoves(phoneDrawn, {}, {'The machine, for an admin': PHONE_LOCKUP_THE_MACHINE_FOR_AN_ADMIN}), {}, {'The machine, for an admin': PHONE_TABS_THE_MACHINE_FOR_AN_ADMIN});
