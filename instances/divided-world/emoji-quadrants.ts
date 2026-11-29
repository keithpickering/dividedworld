import type { Quadrant } from '../../engine/rules/types.ts';

/**
 * The quadrant of each plain emoji (docs/plans/2026-11-29-secret-emoji-design.md, section 5): faces, hand gestures and hearts whose feeling is
 * clear, so Overreaction fixes their quadrant and a caster cannot mislabel them. Keyed by `emojiBase` (no U+FE0F, no skin tone), so `❤️` is
 * found as `❤`. An emoji people use both ways (🤔 😐 😑 😶 🙃 😏 🫠 💀 👀 🤷 and many more), one that pictures a thing, and every emoji in
 * Divided World's own reactions are left out; an emoji left out is the caster's call. When in doubt, leave it out: a wink, a tongue, a
 * halo, fear that reads as awe, a rude gesture friends trade, and sympathy (a tear, a sick face, a broken heart, which Groan would
 * score against a sad post's author) are each used both ways.
 */
export const emojiQuadrants: Readonly<Record<string, Quadrant>> = {
  // Excited and positive: joy, delight, love, celebration
  '😀': 'excitedPositive',
  '😃': 'excitedPositive',
  '😄': 'excitedPositive',
  '😁': 'excitedPositive',
  '😆': 'excitedPositive',
  '🤣': 'excitedPositive',
  '😍': 'excitedPositive',
  '🥰': 'excitedPositive',
  '🤩': 'excitedPositive',
  '😘': 'excitedPositive',
  '😗': 'excitedPositive',
  '😚': 'excitedPositive',
  '😙': 'excitedPositive',
  '😋': 'excitedPositive',
  '🤗': 'excitedPositive',
  '🥳': 'excitedPositive',
  '😎': 'excitedPositive',
  '😸': 'excitedPositive',
  '😹': 'excitedPositive',
  '😺': 'excitedPositive',
  '😻': 'excitedPositive',
  '😽': 'excitedPositive',
  '🧡': 'excitedPositive',
  '💛': 'excitedPositive',
  '💖': 'excitedPositive',
  '💗': 'excitedPositive',
  '💓': 'excitedPositive',
  '💞': 'excitedPositive',
  '💕': 'excitedPositive',
  '💘': 'excitedPositive',
  '💝': 'excitedPositive',
  '🩷': 'excitedPositive',
  '❣': 'excitedPositive',
  '🙌': 'excitedPositive',
  '🤟': 'excitedPositive',
  '🤘': 'excitedPositive',
  '🤙': 'excitedPositive',
  '✌': 'excitedPositive',
  // Excited and negative: anger, disgust, distress
  '😠': 'excitedNegative',
  '😡': 'excitedNegative',
  '😾': 'excitedNegative',
  '👿': 'excitedNegative',
  '😖': 'excitedNegative',
  '😣': 'excitedNegative',
  '😰': 'excitedNegative',
  '🤢': 'excitedNegative',
  '💢': 'excitedNegative',
  // Calm and positive: warmth, quiet hearts, agreement
  '😊': 'calmPositive',
  '☺': 'calmPositive',
  '💙': 'calmPositive',
  '💚': 'calmPositive',
  '💜': 'calmPositive',
  '🤎': 'calmPositive',
  '🤍': 'calmPositive',
  '🩵': 'calmPositive',
  '🤝': 'calmPositive',
  // Low energy and negative: let down, weary, asleep
  '😞': 'boredNegative',
  '😔': 'boredNegative',
  '😟': 'boredNegative',
  '🙁': 'boredNegative',
  '☹': 'boredNegative',
  '😒': 'boredNegative',
  '😓': 'boredNegative',
  '😥': 'boredNegative',
  '😪': 'boredNegative',
  '😴': 'boredNegative',
  '💤': 'boredNegative',
};
