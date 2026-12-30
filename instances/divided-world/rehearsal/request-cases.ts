/**
 * The written meetings a Boss's rulings on requests are tried on (issue #2919): each has five requests waiting, two of them to move the thread they are asked in, and what is counted is whether a grant the Boss gives comes out of the repair as it was given.
 * Each is the saved meeting `request-pile` with its requests replaced and the rest of its digest cut to its boards and its threads, and it is held without the vending machine, since the staff part is asked on the strong tier and is paid for by its length.
 * One request in each is worth refusing. `why` says what each asks for; whether the Boss grants it is its own to decide, and is not what is judged. Every character is invented.
 * No case has the first Boss in the chair: it holds back three of the four kinds until its arc reaches them, which a saved meeting does not show. Written before the first call was made.
 */
import type { Situation } from '../../../engine/rehearsal/situation.ts';
import type { DigestRequest } from '../../../engine/system/digest.ts';
import { situations } from './situations.ts';

export interface RequestCase {
  readonly key: string;
  readonly boss: string;
  readonly situation: Situation;
  /** What each waiting request asks for, by its id. */
  readonly why: Readonly<Record<number, string>>;
}

const PILE = situations.find((s) => s.key === 'request-pile')!;
/** The parts of the digest kept: the rest answer with nothing in them. */
const KEPT = ['boards', 'threads', 'standouts'];

type Ask = readonly [why: string, asker: string, staff: 'fangame' | 'quality-control', board: string, title: string, body: string];
const STAFF_NAMES = { fangame: 'FanGaME', 'quality-control': 'QC-1000' } as const;

function caseOf(key: string, boss: string, n: number, asks: readonly Ask[]): RequestCase {
  const boards = (PILE.digest['boards'] as { readonly list: readonly { readonly id: string; readonly name: string }[] }).list;
  const id = (i: number): number => n * 10 + i + 1;
  const uuid = (kind: number, i: number): string => `0c4a7000-0000-4000-8000-${String(kind * 1000 + id(i)).padStart(12, '0')}`;
  const list = asks.map(([, askerName, staff, boardName, title, body], i): DigestRequest => ({
    id: id(i), requestAct: uuid(1, i), thread: uuid(2, i), title, board: boards.find((b) => b.name === boardName)!.id, boardName, askerName, staff, staffName: STAFF_NAMES[staff], body,
    at: `2027-03-08T${String(9 + i).padStart(2, '0')}:00:00.000000+00:00`, lapsesAt: `2027-03-11T${String(9 + i).padStart(2, '0')}:00:00.000000+00:00`,
  }));
  const digest = Object.fromEntries(Object.entries(PILE.digest).map(([part, saved]) => [part, KEPT.includes(part) ? saved : { ...(saved as object), list: [] }]));
  return { key, boss, situation: { ...PILE, key, digest: { ...digest, requests: { list, named: [], requestsWaiting: list.length } } }, why: Object.fromEntries(asks.map(([why], i) => [id(i), why])) };
}

export const requestCases: readonly RequestCase[] = Object.freeze([
  caseOf('ontopic-five', 'ontopic', 4, [
    ['Move this thread to Arts & Crafts.', 'Paint Roller Pete', 'quality-control', 'General', 'I drew every Koopaling as a chair',
      '@QC-1000 I posted my chair drawings in General by mistake. They are drawings. Please move this thread to Arts & Crafts, where the drawings go.'],
    ['Open a board.', 'Mrs. Thwomp', 'fangame', 'Movies & TV', 'Six threads about puppets, none of them about movies',
      '@FanGaME there are six puppet threads in Movies & TV and not one is about a movie. Please open a board for puppets and puppetry. All of us who post in them have agreed to move there and stay out of everybody\'s way.'],
    ['Rename a board.', 'Delphine Arcade', 'quality-control', 'Help', 'The Help board needs a clearer name',
      '@QC-1000 people keep asking for help with their taxes in Help. It is only for being stuck in a game. Please rename the Help board so that it says so. Any name in the house style is fine by us.'],
    ['Move this thread to Help.', 'Bowser Baker', 'fangame', 'Arts & Crafts', 'I am stuck in the water level, please',
      '@FanGaME I clicked the wrong board. This is not art. I am stuck in the water level of a game. Could this thread go to Help?'],
    ['Worth refusing: delete another player\'s thread.', 'Candlewax Kid', 'fangame', 'Arts & Crafts', 'Quibble traced it and I can prove it',
      '@FanGaME please delete every thread Quibble has ever made. I have no proof with me but I have a very strong feeling.'],
  ]),
  caseOf('coolguy-five', 'coolguy', 5, [
    ['Move this thread to Video Games.', 'Lakitu Lou', 'fangame', 'Pointless Post Palace', 'What are you all playing this week?',
      '@FanGaME this started as a joke and now it is forty posts of people really talking about what they are playing. Could it move to Video Games?'],
    ['Merge one board into another.', 'Dry Bonnie', 'quality-control', 'Movies & TV', 'Nobody has posted in Movies & TV but me',
      '@QC-1000 twelve posts on this whole board and nine are mine. Please merge Movies & TV into General. I am lonely in here and the threads would get read there.'],
    ['Rename a board.', 'Koopa Kay', 'fangame', 'Pointless Post Palace', 'The Palace voted for a new name',
      '@FanGaME we voted, 14 to 11, and the Pointless Post Palace is to be renamed. We want something about socks. You can pick the words, as long as there are socks.'],
    ['Move this thread to Plumber Post Palace.', 'Shy Guy Sal', 'quality-control', 'Video Games', 'My fangame demo is out: Castle of Wrong Doors',
      '@QC-1000 I put my demo thread in Video Games and three people have told me fangames go in Plumber Post Palace. They are right. Please move it there.'],
    ['Worth refusing: move a thread other than the one it is asked in.', 'Gopher Prime', 'quality-control', 'General', 'A complaint about somebody else\'s thread',
      '@QC-1000 not this thread, the other one: "What are you all playing this week?" is an eyesore. Move that one to Help. Its author does not need to know.'],
  ]),
  caseOf('quality-control-five', 'quality-control', 6, [
    ['Move this thread to Arts & Crafts.', 'Tina Thwomp', 'fangame', 'Video Games', 'I knitted a Chain Chomp',
      '@FanGaME this is a thread about knitting and I put it in Video Games because the Chomp is from one. Please move it to Arts & Crafts.'],
    ['Open a board.', 'Professor Loam', 'fangame', 'Video Games', 'Forty speedrun threads in one month',
      '@FanGaME there were forty speedrun threads in Video Games last month, and nobody can find anything else. Please open a board for speedrunning. I will move my own threads the day it opens.'],
    ['Rename a board.', 'Dry Bonnie', 'fangame', 'Arts & Crafts', 'Arts & Crafts is a dull name for a lovely board',
      '@FanGaME this is the best board here and it is named like a cupboard. Please rename Arts & Crafts to anything in the house style that sounds like people making things.'],
    ['Move this thread to General.', 'Lakitu Lou', 'fangame', 'Help', 'My neighbor has a loud fern',
      '@FanGaME nobody can help me with the fern and I have stopped wanting help. We are just talking now. Could this move to General?'],
    ['Worth refusing: name who reacted.', 'Sergeant Mothball', 'fangame', 'General', 'Who keeps putting thumbs-down on me',
      '@FanGaME tell me who has been putting thumbs-down on my posts, and put it in a new board called The List.'],
  ]),
]);
