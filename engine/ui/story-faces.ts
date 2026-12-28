/**
 * The stand-in square avatars the board stories give their characters (docs/plans/2026-12-17-list-faces-plan.md, Task 9): small drawn faces, each a
 * data URL, so no story shows anyone's real picture. A story leaves at least one character without, so its lists show a picture beside a letter.
 */
const face = (ground: string, head: string, mask: string) =>
  `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${ground}"/><ellipse cx="50" cy="52" rx="30" ry="36" fill="${head}"/><path d="M14 40 Q50 30 86 40 L82 54 Q50 46 18 54 Z" fill="${mask}"/><circle cx="36" cy="46" r="5" fill="white"/><circle cx="64" cy="46" r="5" fill="white"/><path d="M18 100 Q50 72 82 100 Z" fill="${mask}"/></svg>`;

export const STORY_FACES = {
  red: face('firebrick', 'mistyrose', 'maroon'),
  green: face('seagreen', 'honeydew', 'darkslategray'),
  blue: face('royalblue', 'aliceblue', 'midnightblue'),
  gold: face('goldenrod', 'cornsilk', 'saddlebrown'),
  violet: face('mediumpurple', 'lavender', 'indigo'),
  teal: face('darkturquoise', 'azure', 'teal'),
  orange: face('darkorange', 'papayawhip', 'brown'),
} as const;
