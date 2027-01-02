/**
 * The subjects The System never amplifies (design, section 13): it will not stoke them, escalate
 * them or make a game of them, and where a disagreement touches one it deflates instead. A starting
 * list; the meeting learns more beside it and admins edit it. It is the instance's content because
 * what a community counts as too real for the game is the community's to say.
 *
 * The deaths line names the community's own and recent ones, not every death (the staff pitches
 * design, section 5): it exists so the staff never joke about a tragedy a player reports from their
 * own life, and a historical death of someone in the industry, not on the board, is a different
 * case. The calendar holds such a death back until it is ten years old (`memorialYears`).
 */
export const realWorld: readonly string[] = Object.freeze([
  'party politics, elections and politicians',
  'religion and what people believe',
  'wars, terrorism and real disasters, and the people hurt by them',
  'real tragedies, deaths and illnesses among the community, or recent ones',
  'sexuality, gender identity and anyone\'s body',
  'race, ethnicity and nationality as a joke or a grievance',
  'self-harm, suicide and mental health crises',
  'harassment and real feuds between the people behind the characters',
  'the real names of anyone but public figures, and the accounts, workplaces or addresses of any person',
  'crime and court cases about real people',
]);
