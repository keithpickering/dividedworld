/**
 * Divided World's reactions: four per quadrant, laid out as the grid in
 * docs/plans/2026-12-15-reaction-grid-design.md. Each quadrant is listed in reading order, left to right and then down,
 * so that its strongest kind stands in the grid's outer corner. 🦗 is retired: it is kept so the Acts that hold it still
 * read, but it is no longer offered. The key is what the database stores and the URL carries, and it names what the
 * emoji pictures, since the screens read it aloud ("eye-roll" is "Eye roll"); the emoji is what a player sees.
 */
import type { ReactionKind } from '../../engine/rules/types.ts';

export const reactions: readonly ReactionKind[] = Object.freeze([
  { key: 'laughing', emoji: '😂', quadrant: 'excitedPositive' },
  { key: 'fire', emoji: '🔥', quadrant: 'excitedPositive' },
  { key: 'hundred-points', emoji: '💯', quadrant: 'excitedPositive' },
  { key: 'heart', emoji: '❤️', quadrant: 'excitedPositive' },
  { key: 'cursing', emoji: '🤬', quadrant: 'excitedNegative' },
  { key: 'tomato', emoji: '🍅', quadrant: 'excitedNegative' },
  { key: 'vomiting', emoji: '🤮', quadrant: 'excitedNegative' },
  { key: 'red-flag', emoji: '🚩', quadrant: 'excitedNegative' },
  { key: 'thumbs-up', emoji: '👍', quadrant: 'calmPositive' },
  { key: 'folded-hands', emoji: '🙏', quadrant: 'calmPositive' },
  { key: 'light-bulb', emoji: '💡', quadrant: 'calmPositive' },
  { key: 'salute', emoji: '🫡', quadrant: 'calmPositive' },
  { key: 'facepalm', emoji: '🤦', quadrant: 'boredNegative' },
  { key: 'thumbs-down', emoji: '👎', quadrant: 'boredNegative' },
  { key: 'yawn', emoji: '🥱', quadrant: 'boredNegative' },
  { key: 'eye-roll', emoji: '🙄', quadrant: 'boredNegative' },
  { key: 'crickets', emoji: '🦗', quadrant: 'boredNegative', retired: true },
]);
