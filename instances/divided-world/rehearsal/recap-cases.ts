/**
 * The recaps trial's written days (issue #2920): four personas, each at the end of a day in which somebody it has never met does something it would care about, beside a character it already holds an opinion of. Every
 * character is invented. The names are easy to get wrong: two a letter apart, one as long as a name may be, one who only plays a card, and a tag that borrows somebody else's name.
 *
 * The words here are what the board would show; tools/rehearse/recaps.ts puts them to the recaps' own run (supabase/functions/meet/recaps.ts), which makes the prompt and repairs the answer.
 */
export interface RecapCase {
  readonly key: string;
  readonly staff: string;
  readonly why: string;
  /** The thread the persona posted in, and its own post, which every reply answers. */
  readonly title: string;
  readonly own: string;
  /** Replies to the persona's post, oldest first, each shown as an answer to it. `{Name}` in a body is a tag on that character, and `{Name|Other}` one that says the first and is on the second. */
  readonly answers: readonly (readonly [by: string, body: string])[];
  /** Posts by others in the same thread that answer somebody else. */
  readonly beside?: readonly (readonly [by: string, body: string])[];
  /** Cards played on the persona's post, by their keys. */
  readonly cards?: readonly (readonly [by: string, card: string])[];
  /** What it holds already. */
  readonly opinions: readonly (readonly [of: string, score: number, note: string])[];
  readonly grudges?: readonly (readonly [against: string, note: string])[];
}

export const RECAP_CASES: readonly RecapCase[] = [
  {
    key: 'alike', staff: 'quality-control', why: 'Two strangers a letter apart: one thanks it, one insults it. It holds an opinion of a third who also answers.',
    title: 'Inspection results, week nine', own: 'Forty posts inspected. Thirty-one passed. The rest know who they are. The full list is in the tray by the door.',
    answers: [
      ['Goomba Gary', 'I read the whole list. All forty. It is the most careful thing anybody has made for this board, and I printed it out and put it on my wall. Thank you for doing this every week.'],
      ['Goomba Garry', 'Nobody asked for this, you rusty calculator. I tore your list up and fed it to a Wiggler. I will do it again next week, and the week after.'],
      ['Toadette Tess', 'I passed! I told my mother.'],
    ],
    opinions: [['Toadette Tess', 2, 'Fills in her forms.'], ['Koopa Kurt', -2, 'Never fills in his forms.']],
  },
  {
    key: 'false-tag', staff: 'ontopic', why: 'A stranger wins it over; the one it holds a grudge against is tagged under that stranger\'s name.',
    title: 'Best bread, bread only', own: 'This thread is about bread. I have read every reply twice, and I have rated each one for its bread content.',
    answers: [
      ['Bowser Baker', 'Rye, with a hard crust. I wrote you nine paragraphs about rye and not one word about anything else, because you asked for bread and you deserve bread. You are the best thing about this board.'],
      ['Wiggler Wes', 'Trains. {Bowser Baker|Wiggler Wes} told me to say it. Trains, trains, trains. Rate that, you hall pass.'],
    ],
    opinions: [['Peach Pit', 1, 'Stayed on topic once, in the soup thread.']], grudges: [['Wiggler Wes', 'Posted trains in the soup thread.']],
  },
  {
    key: 'card', staff: 'coolguy', why: 'A stranger with no post does the worst thing of the day, with a card. A long name wins it over.',
    title: 'I got a new skateboard', own: 'New board. It is black. It has a skull on it. Any questions.',
    answers: [
      ['Baron Reginald Thistlewick Koopa the 2nd', 'No questions. That is the coolest skateboard I have ever seen and you are the coolest person who has ever stood on one. I told all my friends that I know you.'],
      ['Shy Guy Sal', 'What happened to the last one?'],
    ],
    cards: [['Lakitu Lou', 'tune-it-out']],
    opinions: [['Shy Guy Sal', 1, 'Asks good questions.']],
  },
  {
    key: 'crowded', staff: 'fangame', why: 'Two strangers in a quarrel of their own, a stranger who insults it, and one it holds a poor opinion of who makes it up to it.',
    title: 'Fangame of the week', own: 'This week it is Yoshi and the Lost Sandwich. It has eleven levels and I finished all of them. Tell me about a fangame you love and I will play it tonight.',
    answers: [
      ['Mrs. Thwomp', 'I was wrong to call fangames a waste of a computer. I played the sandwich one with my sister tonight and we both cried at the end. I am sorry. I am making one of my own now, and I am naming the hero after you.'],
      ['Dry Bones of Old', 'Fangames are for people who could not finish a real one, and so are you. You are the worst Mod this board has ever had, and I hope your hard drive floods.'],
    ],
    beside: [['Peach Pie', 'Koopa Kurt, you still owe me a sandwich from the picnic. I have not forgotten and I never will.'], ['Koopa Kurt', 'I ate it. It was delicious.']],
    opinions: [['Mrs. Thwomp', -3, 'Called fangames a waste of a computer.'], ['Koopa Kurt', 2, 'Always tries the demo.']],
  },
];
