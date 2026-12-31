/**
 * Divided World's code of conduct (docs/plans/2026-11-02-conduct-design.md, section 9; the owner accepted the draft and said it can be
 * refined over time). A player accepts it beside the 18+ checkbox at registration, and an account that has not accepted the current
 * version accepts it at its next sign-in. Changing the words in a way that needs a new acceptance means a new version.
 *
 * Version 2 added the eighth section, one account per person (issue #1933, docs/plans/2026-12-18-one-account-design.md); in it, the seven
 * of version 1 stood unchanged.
 *
 * Version 3 rewrites `harassment`, `stop` and `onBoard`, so that they follow the first section's distinction between the mask and the person
 * (docs/plans/2026-12-31-conduct-in-character-design.md).
 *
 * The eighth section's number is `{{setting:charactersPerPlayer}}`, which the conduct page fills from the settings in force, so the code stays true when the setting is retuned.
 *
 * Plain, out of character and American English: the glass never speaks as The System or a character (CLAUDE.md, "The fiction may lie; the log
 * never does"). Each `text` is Markdown, drawn through the guide's renderer.
 */
import type { ConductUi } from '../../../engine/ui/types.ts';

export const conduct: ConductUi = Object.freeze({
  version: 3,
  sections: Object.freeze([
    { key: 'person', title: 'The mask is fair game; the person isn\'t.', text: 'Roast a character all you like. Don\'t go after the real person behind it: their looks, their job, their family, their real life.' },
    { key: 'hate', title: 'No hate.', text: 'No slurs, and no attacks on anyone\'s race, gender, sexuality, religion or disability, in character or out of it.' },
    { key: 'harassment', title: 'No sexual harassment.', text: 'Flirting, innuendo and dirty jokes between characters are fair game. Sexual remarks about the real person behind a mask aren\'t, and neither is getting graphic about someone\'s character unless they\'re playing along. Nothing sexual involving minors, ever, fiction included.' },
    { key: 'stop', title: 'Stop when asked.', text: 'If someone tells you out of character that a joke or a storyline isn\'t fun for them, drop it, even if it\'s "just the game."' },
    { key: 'onBoard', title: 'Keep it on the board.', text: 'Characters can threaten each other all day. Never threaten the real person, post their private information, or follow them off the site.' },
    { key: 'reportAbuse', title: 'Don\'t report play as abuse to win.', text: 'Reporting play as abuse to win the game is itself a breach of this code.' },
    { key: 'outing', title: 'Don\'t out a mask with outside knowledge.', text: 'Don\'t reveal on the board who plays a mask using what you know from outside the game. Guessing in character from clues is the game.' },
    { key: 'oneAccount', title: 'One account per person.', text: 'You get {{setting:charactersPerPlayer}} characters; that\'s your cover. Your characters can\'t react to each other, and a second account would just be a way around that.' },
  ]),
});
