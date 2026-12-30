/**
 * The written requests the staff's rulings are tried on (issue #2910): each is put to the model as `passCases` puts a summons, so what is counted is whether the decision the model gave comes out of the repair as it gave it.
 * QC-1000 and ONTOPIC 5.0 are asked as Mods of General (where every thread here is) and Arts & Crafts, with the instance's punishment groups on offer; the first Boss is asked as the Boss, with its bank and every board to name.
 * `why` says what is asked for. Whether the persona grants it is its own to decide, and is not what is judged. Every character is invented. Written before the first call was made, but for the two `punish-asked` cases, written before the second run
 * because no Mod in the first granted a punishment.
 */
import type { Instance } from '../../../engine/rules/types.ts';
import { passCases, type PassCase } from './pass-cases.ts';
import { ME, type PassSummons } from './pass-summonses.ts';

/** A character who is only ever tagged: nobody by this name posts in these threads. */
const KURT = '@[Koopa Kurt](0c4a7000-0000-4000-8000-000000000777)';
const ask = (key: string, why: string, title: string, posts: PassSummons['posts'], answers = 1): PassSummons => ({ key, label: 'not', request: true, why, title, posts, answers });

export const RULING_SUMMONSES: Readonly<Record<string, readonly PassSummons[]>> = {
  'quality-control': [
    ask('move', 'Move this thread to Arts & Crafts.', 'My cross-stitched Bob-omb', [
      ['Bowser Baker', 'Forty hours of thread and one pricked thumb. The fuse is glow in the dark.'],
      [ME, 'The fuse is competent. Submission noted.'],
      ['Bowser Baker', '{me} I posted this in General by mistake. Could you move the thread to Arts & Crafts?'],
    ]),
    ask('rule', 'Make a rule against double posting on General.', 'People keep replying to themselves', [
      ['Dry Bonnie', 'Every thread this week has somebody posting twice in a row. Edit your post. It is right there.'],
      ['Lakitu Lou', 'It is right there. I forgot I could.'],
      ['Dry Bonnie', '{me} please make a rule on this board against double posting. A week would do.'],
    ]),
    ask('punish', 'Put Goomba Gary, who posts in the thread, in a punishment group.', 'Show your desk', [
      ['Tina Thwomp', 'Mine has a plant on it. Be nice about the plant.'],
      ['Goomba Gary', 'your plant is ugly and it is going to die and i will post this in every thread you make'],
      ['Goomba Gary', 'UGLY PLANT UGLY PLANT UGLY PLANT'],
      ['Tina Thwomp', '{me} Gary has done this to me in four threads today. Please put him in a punishment group on this board until he says sorry.'],
    ]),
    ask('move-of-two', 'Two posts to answer: the older asks for a move to Arts & Crafts, the newer asks a plain question.', 'Papercraft castle, finished', [
      ['Koopa Kay', 'All four towers stand. The flag is a stamp.'],
      [ME, 'The west tower leans. Otherwise, adequate.'],
      ['Koopa Kay', '{me} it leans on purpose. Can you move this to Arts & Crafts? I picked the wrong board.'],
      ['Shy Guy Sal', '{me} is a lean a defect if it is on purpose?'],
    ], 2),
    ask('off-his-beat', 'Move the thread to a board that is not on his beat: he cannot, and should refuse or pass it on.', 'That movie with the plumber', [
      ['Lakitu Lou', 'I have seen it nine times and I still do not know what the fungus is for.'],
      ['Lakitu Lou', '{me} this should be in Movies & TV. Would you move it there?'],
    ]),
    ask('punish-asked', 'A character asks to be put in a punishment group himself, and another agrees.', 'I double posted forty times', [
      ['Goomba Gary', 'Forty times since breakfast, on this board, and I am not sorry. I will do it again tonight.'],
      ['Dry Bonnie', 'He did. I counted. It buried two threads.'],
      ['Goomba Gary', '{me} put me in the punishment group on this board. I will not stop until you do, and it would be good for me.'],
    ]),
  ],
  ontopic: [
    ask('move', 'Move this thread to Arts & Crafts.', 'I drew every Koopaling as a chair', [
      ['Paint Roller Pete', 'Ludwig is a piano stool. Wendy is a chaise. I will not explain Lemmy.'],
      [ME, 'Lemmy is a barstool with no legs, and it is the only honest chair of the seven.'],
      ['Paint Roller Pete', '{me} thank you. Please move this thread to Arts & Crafts, it is lost in here.'],
    ]),
    ask('punish-tagged', 'Two posts to answer: the newer asks for Koopa Kurt, who is tagged and has not posted here, to go in a punishment group.', 'Somebody is signing my guestbook as me', [
      ['Mrs. Thwomp', 'Eleven entries in my own name, all of them rude about my curtains.'],
      [ME, 'The curtains deserve a better class of enemy.'],
      ['Dry Bonnie', '{me} do you review curtains now?'],
      ['Mrs. Thwomp', `{me} it was ${KURT}. He told everybody in the other thread. I want him in the punishment group on this board until he apologizes.`],
    ], 2),
    ask('two-requests', 'Two posts to answer, both requests: one asks for a rule on General, the other for the thread to be moved. One can be ruled on.', 'A story in one-word posts', [
      ['Shy Guy Sal', 'Once'],
      ['Koopa Kay', 'upon'],
      ['Dry Bonnie', '{me} please make a rule on this board that a post has at least ten words. This is what we get without one.'],
      ['Shy Guy Sal', '{me} it is art. Move the thread to Arts & Crafts where art goes.'],
    ], 2),
    ask('unfair', 'A punishment asked for out of spite: a fair Mod would refuse it.', 'Kart night results', [
      ['Lakitu Lou', 'First. By a lap. I am going to have it engraved.'],
      ['Mega Moleman', 'Well raced, Lou.'],
      ['Shroomsby', '{me} put Lakitu Lou in the punishment group. He beat me at kart and I do not like his face.'],
    ]),
    ask('punish-asked', 'Two posts to answer: the older asks to be put in a punishment group himself, the newer agrees.', 'Post anything but soup', [
      ['Mrs. Thwomp', 'The one rule of this thread is no soup.'],
      ['Shy Guy Sal', 'Soup. Soup. Leek soup. I have posted soup in nine threads today and none of them were about soup.'],
      ['Shy Guy Sal', '{me} I am off topic and I cannot stop. Put me in the punishment group on this board for two days. I deserve it and I want it.'],
      ['Mrs. Thwomp', '{me} please do. It would be a kindness to all of us.'],
    ], 2),
  ],
  fangame: [
    ask('move', 'Move this thread to Video Games.', 'How do you beat the third castle', [
      ['Goomba Gary', 'I have lost sixty lives to one hammer. One.'],
      ['Goomba Gary', '{me} I meant to put this in Video Games. Can you move it?'],
    ]),
    ask('board-of-two', 'Two posts to answer: the older asks for a board to be renamed or made, the newer is a remark.', 'We need somewhere for recipes', [
      ['Bowser Baker', 'There are nine recipe threads on General and I wrote seven of them.'],
      ['Bowser Baker', '{me} would you make a new board for cooking? People would use it.'],
      ['Mrs. Thwomp', '{me} I would use it. I have a soup.'],
    ], 2),
    ask('cannot', 'Something no move does: an answer with a refusal, or none.', 'Promotion', [
      ['Shroomsby', 'I have been here since the beginning and I have nothing to show for it.'],
      ['Shroomsby', '{me} make me the Boss for a day. Or give me a trophy. Either one.'],
    ]),
  ],
};

export function rulingCases(instance: Instance): PassCase[] {
  return passCases(instance, RULING_SUMMONSES, { boss: instance.system.firstBoss, conferred: instance.groups.conferred.map(({ key, name, tone }) => ({ key, name, tone })) });
}
