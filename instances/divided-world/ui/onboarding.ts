/**
 * Divided World's onboarding words, in Gabe's voice (the developer persona, `instance.developer`): the tips the spotlight
 * shows, and the welcome letter. The voice is instances/divided-world/voice/gabe.md; the letter is the owner's own welcome letter, written 2026-12-17 (docs/plans/2026-12-17-card-browser-design.md, section 2).
 *
 * The glass may joke where it describes the game, and it never bluffs and never reveals what is hidden (CLAUDE.md, "The fiction may lie;
 * the log never does"). The Starter Pack's lines are this design's (docs/plans/2026-11-18-starter-pack-design.md), and no setting is retyped as a
 * number, since a retune would leave it untrue. So each line says only what the screen shows the player about their own game, nothing about anyone else's
 * mask, class or reaction. The tips are keyed by the engine's tip keys (engine/ui/tips/keys.ts); `instanceUiProblems` holds this exact.
 */
import type { OnboardingUi } from '../../../engine/ui/types.ts';

export const onboarding: OnboardingUi = Object.freeze({
  tips: Object.freeze({
    'tour-plate': {
      title: 'This is your mask',
      line: 'It\'s the character you\'re posting as. Its class is a secret no other player can see, unless you make it public. Swap masks here, or open the menu to see all of yours.',
    },
    'tour-orbs': {
      title: 'These are your orbs',
      line: 'Aura lands here at each settlement: from reactions to your characters, and from reacting to other players\' posts and cards. Until then, hatched fill shows where you\'re headed. There\'s a most you can hold, so spend it. I would.',
    },
    'tour-hand': {
      title: 'This is your hand',
      line: 'Cards live here, shared by all your characters. A new pack waits here sealed until you open it. Open the hand, arm a card, and pick where it lands.',
    },
    grid: {
      title: 'Four corners',
      line: 'Every reaction sits in a corner of this grid: excited or low-key, positive or negative. Most classes are paid by some corners and hurt by others, so a reaction can lift one character and sink another. The Strategy Guide has the whole chart.',
    },
    ghost: {
      title: 'Ghost means estimate',
      line: 'The hatched fill is a ghost: my estimate of where the reactions so far are taking your Aura. It\'s a guess until the settlement, which is when it becomes real.',
    },
    staff: {
      title: 'The Staff',
      line: 'The game\'s moderation, a trifling thing, has been taken out of human hands and given to my fleet of Personality Cores. You can trust the Boss and Mod Bots to lead with great reason and nuance. (Results may vary)',
    },
    shine: {
      title: 'This post is shiny',
      line: 'Tilt your phone and the light moves across it, like tilting a real foil card.',
      action: 'Turn on tilt',
    },
  }),
  letter: [
    '## Hi, I\'m Gabe.',
    '',
    '<!-- kayfabb:aside gabe-beach -->',
    '',
    'You might know me as the creator of some of your favorite games, such as "Half-Life 1½". But I don\'t do that anymore: now, I live on a boat, and I make forums.',
    '',
    'I\'m so glad you decided to sign up for Divided World. Everyone else here is super lame, but you actually seem really cool.',
    '',
    'There are just a few things left to sort out: select a Board theme and your preferred settings, and then you\'ll be ready to make your first character.',
    '',
    'Have fun,\\',
    'Gabe',
  ].join('\n'),
});
