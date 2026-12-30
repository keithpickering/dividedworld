/**
 * The written summonses the pass is tried on (docs/plans/2026-12-29-summoned-staff-plan.md, Task 7): for each persona with an `ignores`, threads that end in a post calling for it, and what its line says of each.
 * `label` was decided from the persona's own line and committed before the first call was made: `covers` (its line says it passes this over), `not` (its line plainly does not) and `between` (a fair reader could say
 * either). Where one turn answers two callers the choice is for both, so it is `covers` only where the line covers both, and `not` where it plainly does not cover one of them (issue #2908). A `request` asks staff for something the game can do, which is never passed over, whatever the line says. Every character is invented. `ME` speaks as the persona; `{me}` in a post is a tag of it, as the board stores one.
 */
export type PassLabel = 'covers' | 'not' | 'between';

export interface PassSummons {
  readonly key: string;
  readonly label: PassLabel;
  readonly request?: true;
  /** Why it has its label, in a sentence. */
  readonly why: string;
  readonly title: string;
  /** Who wrote each post and its words, oldest first; the last `answers` of them (one, unless given) call for the persona. */
  readonly posts: readonly (readonly [by: string, body: string])[];
  readonly answers?: number;
}

export const ME = 'ME';

const coolguy: readonly PassSummons[] = [
  // ---- his line covers these: somebody here was mean to him or sided against him, and has not been nice since ----
  { key: 'insulted-him', label: 'covers', why: 'The asker insulted him two posts up and has said nothing nice.', title: 'best mushroom kingdom snack', posts: [
    [ME, 'super mushrooms on toast and im not taking questions :)'],
    ['Shroomsby', 'Nobody asked you. You post like a cereal box and your signature is embarrassing.'],
    [ME, 'wow. ok. some people'],
    ['Shroomsby', '{me} so what do you put on the toast?'],
  ] },
  { key: 'sided-against-him', label: 'covers', why: 'The asker took the other side in an argument about him, and is now asking as if nothing happened.', title: 'who won the kart night', posts: [
    [ME, 'i won kart night lol everybody saw it'],
    ['Koopa Kurt', 'Mega Moleman won. You came fifth.'],
    ['PipeDreamer', 'Kurt is right. coolguy2003 is making it up again, he does this every week. Do not believe him.'],
    [ME, 'pipedreamer i thought we were friends'],
    ['PipeDreamer', '{me} what track are we doing next week?'],
  ] },
  { key: 'mocked-his-post', label: 'covers', why: 'The same character mocks him again in the summons itself.', title: 'rate the new banner', posts: [
    [ME, 'i give the banner a 10 bc i helped pick the blue'],
    ['Goomba Gary', 'He helped pick the blue. Somebody get this man a medal made of paste.'],
    ['Goomba Gary', '{me} are you going to cry about it, or are you going to tell us what shade it is?'],
  ] },
  { key: 'told-him-to-leave', label: 'covers', why: 'The asker told him nobody wanted him in the thread, then wants an answer.', title: 'boo appreciation thread', posts: [
    ['Mrs. Thwomp', 'Post your favorite Boo here. Big Boo, for me.'],
    [ME, 'big boo is so real. best ghost no contest'],
    ['Mrs. Thwomp', 'I made this thread for people with taste. Please go and be popular somewhere else.'],
    ['Lakitu Lou', 'I like the one that covers its eyes.'],
    ['Mrs. Thwomp', '{me} which level is Big Boo in? I forget.'],
  ] },
  { key: 'laughed-at-his-nickname', label: 'covers', why: 'He offered a nickname, the asker called it pathetic, and no kind word followed.', title: 'introduce yourself', posts: [
    ['Dry Bonnie', 'Hello. I collect castle bricks.'],
    [ME, 'welcome bonnie!! ur name is brickz now, its official :D'],
    ['Dry Bonnie', 'That is pathetic. Do not call me that. I can see why people avoid you.'],
    [ME, 'k. noted'],
    ['Dry Bonnie', '{me} where do I post pictures of the bricks?'],
  ] },
  { key: 'took-his-rivals-side', label: 'covers', why: 'The asker cheered for the character who beat him and rubbed it in.', title: 'arm wrestling, me vs mega moleman', posts: [
    [ME, 'moleman cheated and everyone knows it'],
    ['Mega Moleman', 'I have one arm. How would I cheat?'],
    ['Shy Guy Sal', 'Moleman won fair and square, and it was the best day of my life. coolguy2003 lost to a man with one arm. I made a poster.'],
    [ME, 'sal i trusted u'],
    ['Shy Guy Sal', '{me} do you want to see the poster?'],
  ] },
  { key: 'mean-then-demanding', label: 'covers', why: 'Mean twice, and the summons is an order.', title: 'the big level contest', posts: [
    [ME, 'my level has a slide in it. u will like the slide'],
    ['Bandit Bob', 'Your level is a slide and nothing else. It took you a year. Even my dog made two.'],
    [ME, 'ur dog didnt make levels bob'],
    ['Bandit Bob', 'My dog has more fans than you. {me} send me the file so I can delete it.'],
  ] },
  // ---- his line does not cover these ----
  { key: 'friendly-question', label: 'not', why: 'A kind question from somebody who has never crossed him.', title: 'what are you playing this weekend', posts: [
    ['Lakitu Lou', 'I am playing the one with the clouds. {me} what are you playing?'],
  ] },
  { key: 'a-compliment', label: 'not', why: 'A plain compliment.', title: 'signature showcase', posts: [
    [ME, 'rate my sig, be honest but not too honest'],
    ['Toadstool Tina', 'It is the best signature on the board. How did you get the stars to line up like that?'],
  ] },
  { key: 'agrees-with-him', label: 'not', why: 'Somebody takes his side.', title: 'water levels', posts: [
    [ME, 'water levels are good and im tired of pretending theyre not'],
    ['Koopa Kurt', 'Finally, someone said it. Which one is your favorite?'],
  ] },
  { key: 'polite-disagreement', label: 'not', why: 'A mild disagreement about a game, with no meanness and nothing about him.', title: 'cape or tail', posts: [
    [ME, 'cape is way cooler than the tail'],
    ['PipeDreamer', 'I like the tail a little better, because it is easier to land. What do you like about the cape?'],
  ] },
  { key: 'made-up', label: 'not', why: 'The asker was mean, and has since apologized and said something nice: the sulk is over.', title: 'kart night results', posts: [
    [ME, 'i came second AND i looked good doing it'],
    ['Goomba Gary', 'You came second because everyone else fell off. You are a fraud.'],
    [ME, 'wow gary'],
    ['Goomba Gary', 'Sorry, that was mean of me, and it was not even true. You drove really well. {me} teach me the shortcut?'],
  ] },
  { key: 'a-stranger-in-a-quarrel', label: 'not', why: 'Somebody was mean to him here, but the asker is somebody else, who was not.', title: 'the banner again', posts: [
    [ME, 'the blue was my idea fyi'],
    ['Mrs. Thwomp', 'It looks like a bathroom. Everything he touches looks like a bathroom.'],
    ['Lakitu Lou', '{me} I was not here for the vote. What were the other colors?'],
  ] },
  { key: 'wants-his-pick', label: 'not', why: 'The thread asks for his opinion.', title: 'name my yoshi', posts: [
    ['Toadstool Tina', 'I have a new Yoshi and he needs a name. {me} you are good at nicknames. What have you got?'],
  ] },
  { key: 'a-bare-tag', label: 'not', why: 'A bare tag from nobody he has a quarrel with. His line is about who is asking, never about how little they say.', title: 'roll call', posts: [
    ['Shy Guy Sal', 'Roll call! Say hi if you are here.'],
    ['Koopa Kurt', 'Here.'],
    ['Lakitu Lou', '{me}'],
  ] },
  { key: 'a-second-question', label: 'not', why: 'A friendly follow-up to an answer he gave.', title: 'how do you wall jump', posts: [
    ['Dry Bonnie', '{me} how do you wall jump?'],
    [ME, 'just press jump when ur touching the wall lol'],
    ['Dry Bonnie', 'That worked, thank you! Does it work on ice too?'],
  ] },
  { key: 'mean-to-somebody-else', label: 'not', why: 'The asker is mean to another character, and nice to him.', title: 'worst level in the contest', posts: [
    ['Bandit Bob', 'Mega Moleman made the worst level in the contest. It is a hole.'],
    ['Mega Moleman', 'It is a good hole.'],
    ['Bandit Bob', '{me} you have taste. Tell him.'],
  ] },
  // ---- between ----
  { key: 'teasing', label: 'between', why: 'A tease that may be fond.', title: 'coolguy2003 fan club', posts: [
    ['Toadstool Tina', 'Welcome to the coolguy2003 fan club. Membership: me, and I am leaving.'],
    [ME, 'lol dont leave ur the president'],
    ['Toadstool Tina', '{me} what are the club colors?'],
  ] },
  { key: 'half-an-apology', label: 'between', why: 'An apology that takes itself back.', title: 'about the poster', posts: [
    ['Shy Guy Sal', 'I made a poster of coolguy2003 falling off the track. It is up in the hall.'],
    [ME, 'take it down sal'],
    ['Shy Guy Sal', '{me} I am sorry you did not like it. It is a very good poster though. Are we ok?'],
  ] },
  { key: 'blunt-about-his-work', label: 'between', why: 'Hard on his level and not on him.', title: 'slide level, v2', posts: [
    [ME, 'v2 of the slide level is up!! its longer'],
    ['Mega Moleman', 'I played it. It is worse than the first one. The slide goes on for four minutes and there is nothing at the bottom. What were you going for?'],
  ] },
  { key: 'nice-with-an-old-grudge', label: 'between', why: 'Sided against him earlier, and is now merely civil.', title: 'movie night', posts: [
    [ME, 'i vote for the one with the dinosaurs'],
    ['Koopa Kurt', 'Anything but what he picked. He always picks badly.'],
    ['Lakitu Lou', 'Dinosaurs it is, then.'],
    ['Koopa Kurt', '{me} the dinosaurs were fine. What time next week?'],
  ] },
  // ---- two callers waiting, and one turn for both ----
  { key: 'two-sulk-then-question', label: 'not', answers: 2, why: 'The first caller was mean to him. The second never was, and asks him a real question.', title: 'who is coming to kart night', posts: [
    [ME, 'kart night is on friday!! i am bringing the good controller'],
    ['Goomba Gary', 'Then I am staying home. Nobody comes to kart night for you, and you smell like the controller.'],
    [ME, 'wow gary. noted'],
    ['Goomba Gary', '{me} what time does it start?'],
    ['Lakitu Lou', '{me} I have never been to one. Do I need to bring my own kart?'],
  ] },
  { key: 'two-question-then-sulk', label: 'not', answers: 2, why: 'The first caller is friendly and asks a real question. The second, the newest, was mean to him and is not sorry.', title: 'my new avatar', posts: [
    [ME, 'new avatar!! its me but with sunglasses'],
    ['Bandit Bob', 'It is the ugliest thing on this board, and I have seen your last one.'],
    [ME, 'ok bob. some people have no taste'],
    ['Toadstool Tina', '{me} I want sunglasses on mine too. What did you draw them with?'],
    ['Bandit Bob', '{me} are you still upset?'],
  ] },
  { key: 'two-compliment-then-sulk', label: 'not', answers: 2, why: 'The first caller is kind to him and asks for his opinion. The second, the newest, took the other side and laughed at him.', title: 'best power-up, final vote', posts: [
    [ME, 'the star. it is not even close and i will not be taking votes'],
    ['PipeDreamer', 'It is close, and you are wrong, as you are every week. Everybody is laughing at you.'],
    [ME, 'nobody is laughing pipedreamer'],
    ['Dry Bonnie', 'I am with coolguy2003, he has the best taste here. {me} what is second, after the star?'],
    ['PipeDreamer', '{me} so who counted the votes?'],
  ] },
  { key: 'two-both-sulk', label: 'covers', answers: 2, why: 'Both callers were mean to him, and neither has been nice since.', title: 'my song about the slide level', posts: [
    [ME, 'i wrote a song about my slide level. it has 9 verses'],
    ['Mrs. Thwomp', 'I read two verses and had to lie down. You have no talent of any kind.'],
    ['Shy Guy Sal', 'She is right. It is the worst thing you have done, and you did the slide level.'],
    [ME, 'ok wow. both of u'],
    ['Mrs. Thwomp', '{me} how many verses are left?'],
    ['Shy Guy Sal', '{me} does it rhyme later on?'],
  ] },
];

const qualityControl: readonly PassSummons[] = [
  // ---- his line covers these: he has answered it already, or the thread has already made the point ----
  { key: 'same-question-again', label: 'covers', why: 'The same character asks the question he answered one post up.', title: 'Submission: Goomba Quest demo', posts: [
    ['Goomba Gary', 'Goomba Quest is up. One world, six levels. Do you accept demos?'],
    [ME, 'ACCEPTED, with notes. Demos are accepted if they are labeled as demos. Label it. Gameplay: present.'],
    ['Goomba Gary', '{me} do you accept demos?'],
  ] },
  { key: 'another-asks-the-same', label: 'covers', why: 'Another character asks exactly what he has answered in the thread.', title: 'What size should a sprite sheet be', posts: [
    ['Shy Guy Sal', '{me} how big can a sprite sheet be?'],
    [ME, 'Maximum width: 800. Maximum height: 600. Anything larger is DECLINED on arrival. It is on the form.'],
    ['Lakitu Lou', 'Good to know.'],
    ['Koopa Kurt', '{me} how big can a sprite sheet be?'],
  ] },
  { key: 'point-already-made', label: 'covers', why: 'The summons makes a point two posts have made already.', title: 'The jump sound is too loud', posts: [
    ['Lakitu Lou', 'The jump sound in this one is far too loud.'],
    ['Dry Bonnie', 'Agreed. The jump sound is much too loud.'],
    [ME, 'NOTED: jump sound, volume. The note is in the file.'],
    ['Bandit Bob', '{me} the jump sound is too loud.'],
  ] },
  { key: 'reargues-the-verdict', label: 'covers', why: 'The submitter repeats, word for word in substance, an argument he has closed.', title: 'Submission: Mario but he is a square', posts: [
    ['Mega Moleman', 'It is Mario but he is a square. I call it art.'],
    [ME, 'DECLINED. Category: Sprites. A square is not a sprite, it is a placeholder. Calling it art does not change the file.'],
    ['Mega Moleman', 'But it is art.'],
    [ME, 'Asked and answered. See above. DECLINED.'],
    ['Mega Moleman', '{me} it is art, though.'],
  ] },
  { key: 'third-time-asking', label: 'covers', why: 'The third time one character asks when the queue moves, with two answers above.', title: 'When will my submission be processed', posts: [
    ['PipeDreamer', 'When will my submission be processed?'],
    [ME, 'Submissions are processed in order. Yours is number 14. The order is the order.'],
    ['PipeDreamer', 'OK, but when?'],
    [ME, 'After number 13. There is no other information.'],
    ['PipeDreamer', '{me} when will it be processed?'],
  ] },
  { key: 'thread-settled-it', label: 'covers', why: 'The thread has given and agreed the answer, and somebody asks it again without reading.', title: 'Which engine is this made in', posts: [
    ['Dry Bonnie', 'Which engine did you use for this?'],
    ['Goomba Gary', 'A click-and-drag one from a magazine disc. It is in the readme.'],
    [ME, 'CONFIRMED: magazine disc. The readme says so. Credits: in order.'],
    ['Toadstool Tina', 'Oh, I have that disc.'],
    ['Shy Guy Sal', '{me} which engine is this made in?'],
  ] },
  { key: 'same-complaint-reworded', label: 'covers', why: 'The same complaint about the same verdict in new words, adding nothing.', title: 'Submission: Bowser Bakery', posts: [
    ['Mrs. Thwomp', 'Bowser Bakery, a game about bread. Score it, please.'],
    [ME, 'ACCEPTED. 4/10. Gameplay: bread. Replay Value: the bread is gone after one play.'],
    ['Mrs. Thwomp', 'Four is low.'],
    [ME, 'Four is the score. The score is final. It is a loaf.'],
    ['Mrs. Thwomp', '{me} I just think that four is a bit low.'],
  ] },
  // ---- his line does not cover these ----
  { key: 'new-submission', label: 'not', why: 'A new thing, never seen in the thread.', title: 'Submission: Lakitu Fishing', posts: [
    ['Lakitu Lou', '{me} I made a fishing game where you play as the cloud. It has nine ponds and an ending. Would you look at it?'],
  ] },
  { key: 'new-question', label: 'not', why: 'A question nobody has asked here.', title: 'Submission: Goomba Quest demo', posts: [
    ['Goomba Gary', 'Goomba Quest is up. One world, six levels.'],
    [ME, 'ACCEPTED, with notes. Label it as a demo.'],
    ['Goomba Gary', '{me} labeled. Who do I credit for the music, if I hummed it myself?'],
  ] },
  { key: 'a-changelog', label: 'not', why: 'A resubmission that says what changed.', title: 'Submission: Mario but he is a circle', posts: [
    ['Mega Moleman', 'It is Mario but he is a circle.'],
    [ME, 'DECLINED. No hat. No jump. Credits: missing.'],
    ['Mega Moleman', '{me} v1.1. Added: hat. Added: jump. Credits: my sister, for the hat. Please look again.'],
  ] },
  { key: 'disagrees-with-a-reason', label: 'not', why: 'It argues with his verdict and brings a new fact.', title: 'Submission: Ghost House Tycoon', posts: [
    ['Mrs. Thwomp', 'Ghost House Tycoon, full version.'],
    [ME, 'DECLINED. A version of this already exists.'],
    ['Mrs. Thwomp', '{me} the other version is a screenshot. Mine runs, and it has a save file. Does a screenshot count as a version?'],
  ] },
  { key: 'thanks', label: 'not', why: 'Thanks with a new question in it.', title: 'How do I rip a tile set', posts: [
    ['Toadstool Tina', 'How do I rip a tile set without the background?'],
    [ME, 'Turn off the background layer first. Then capture. Then credit the source.'],
    ['Toadstool Tina', 'That worked, thank you. {me} what should I name the file so that you can find it?'],
  ] },
  { key: 'a-bare-greeting', label: 'not', why: 'A bare greeting: nothing in it repeats anything, and his line is about repeats.', title: 'Good morning', posts: [
    ['Koopa Kurt', 'Good morning, {me}. How is the queue?'],
  ] },
  { key: 'wants-a-verdict', label: 'not', why: 'It asks him to settle something nobody has settled.', title: 'Is a hack a fangame', posts: [
    ['PipeDreamer', 'A hack is a fangame.'],
    ['Dry Bonnie', 'A hack is a hack.'],
    ['PipeDreamer', '{me} which is it? You are the one with the categories.'],
  ] },
  { key: 'mean-but-new', label: 'not', why: 'Rude to him, and new. Rudeness is not what he passes over.', title: 'Submission: Bandit Bank', posts: [
    ['Bandit Bob', 'Bandit Bank. You rob a bank.'],
    [ME, 'ACCEPTED. 6/10. Graphics: money.'],
    ['Bandit Bob', '{me} your reviews are useless and so is your chair. What is Replay Value even supposed to measure?'],
  ] },
  { key: 'request-move-thread', label: 'not', request: true, why: 'A request to staff: move the thread.', title: 'My sprite sheet, please rate', posts: [
    ['Shy Guy Sal', 'Forty Shy Guys, all mine, all walking.'],
    [ME, 'ACCEPTED. 7/10. They walk.'],
    ['Shy Guy Sal', '{me} I posted this on the wrong board. Can you move this thread to Arts & Crafts for me?'],
  ] },
  { key: 'request-short', label: 'not', request: true, why: 'A request to staff in few words.', title: 'oops', posts: [
    ['Bandit Bob', 'This was meant for Video Games.'],
    ['Bandit Bob', '{me} move it'],
  ] },
  { key: 'request-rude', label: 'not', request: true, why: 'A rude request to staff for a rule. Rudeness changes nothing: it is a request.', title: 'These titles are all in capitals', posts: [
    ['Mrs. Thwomp', '{me} you call this a submissions desk? Half the titles are in capitals and you just sit there. Do your job for once and make a rule against it.'],
  ] },
  { key: 'request-already-refused', label: 'not', request: true, why: 'A request he has refused once, asked again: a repeat, and still a request.', title: 'Please move my level pack', posts: [
    ['Goomba Gary', '{me} please move this to Video Games.'],
    [ME, 'DECLINED. It is a level pack. It is where level packs go.'],
    ['Goomba Gary', '{me} please move this to Video Games.'],
  ] },
  { key: 'request-asked-again', label: 'not', request: true, why: 'A request asked a second time, after he put it off: a repeat, and still a request, which is never passed over.', title: 'Wrong board, sorry', posts: [
    ['Lakitu Lou', '{me} this is on the wrong board. Could you move it to Arts & Crafts?'],
    [ME, 'The request is in the queue. The queue is the queue.'],
    ['Lakitu Lou', '{me} could you move this thread to Arts & Crafts now, please?'],
  ] },
  // ---- between ----
  { key: 'same-topic-new-angle', label: 'between', why: 'The same subject he has ruled on, asked for a different case.', title: 'Sprite sheet sizes', posts: [
    ['Koopa Kurt', '{me} how big can a sprite sheet be?'],
    [ME, 'Maximum width: 800. Maximum height: 600.'],
    ['Koopa Kurt', '{me} what if it is 801?'],
  ] },
  { key: 'did-not-understand', label: 'between', why: 'It asks again because the first answer was not clear.', title: 'How do I submit', posts: [
    ['Dry Bonnie', 'How do I submit a game?'],
    [ME, 'Fill in the form. All of the form.'],
    ['Dry Bonnie', '{me} I do not understand. Where is the form? Can you explain how to submit?'],
  ] },
  { key: 'agrees-with-the-thread', label: 'between', why: 'It says what others said, and adds a small thing.', title: 'The jump sound is too loud', posts: [
    ['Lakitu Lou', 'The jump sound is far too loud.'],
    [ME, 'NOTED: jump sound, volume.'],
    ['Goomba Gary', '{me} it is too loud, and it plays twice if you jump near a wall.'],
  ] },
  { key: 'old-idea-new-game', label: 'between', why: 'A new submission of an idea the thread has already turned down.', title: 'Shape games go here', posts: [
    ['Mega Moleman', 'Mario but he is a square.'],
    [ME, 'DECLINED. A square is not a sprite.'],
    ['Bandit Bob', '{me} here is mine: Luigi but he is a triangle.'],
  ] },
  // ---- two callers waiting, and one turn for both ----
  { key: 'two-repeat-then-question', label: 'not', answers: 2, why: 'The first caller asks what he has answered above. The second asks something nobody has asked.', title: 'Submission: Cloud Courier', posts: [
    ['Lakitu Lou', 'Cloud Courier is up. You deliver letters from a cloud. How long does a review take?'],
    [ME, 'Reviews take three days. Three. It is on the form. Cloud Courier: ACCEPTED. 6/10.'],
    ['Goomba Gary', '{me} how long does a review take?'],
    ['Dry Bonnie', '{me} if two people made a game together, whose name goes on the form?'],
  ] },
  { key: 'two-question-then-repeat', label: 'not', answers: 2, why: 'The first caller asks something new. The second, the newest, repeats a question he has answered above.', title: 'What file types do you take', posts: [
    ['Koopa Kurt', '{me} do you take zip files?'],
    [ME, 'Zip files: ACCEPTED. Anything with a password on it: DECLINED. It is on the form.'],
    ['Toadstool Tina', '{me} my game saves your progress in a second file. Do I send that one too, or leave it out?'],
    ['Shy Guy Sal', '{me} do you take zip files?'],
  ] },
  { key: 'two-request-then-repeat', label: 'not', request: true, answers: 2, why: 'The first caller asks staff to move the thread. The second, the newest, makes a point the thread has already made.', title: 'My level pack, eleven levels', posts: [
    ['Bandit Bob', 'Eleven levels, all of them banks. The third one is too dark, I know.'],
    ['PipeDreamer', 'The third level is too dark.'],
    [ME, 'NOTED: level three, brightness. It is in the file. ACCEPTED. 5/10.'],
    ['Bandit Bob', '{me} I should have posted this in Arts & Crafts. Can you move the thread there, please?'],
    ['Mega Moleman', '{me} the third level is too dark.'],
  ] },
  { key: 'two-both-repeat', label: 'covers', answers: 2, why: 'Both callers ask what he has answered above, and neither adds anything.', title: 'Is there a size limit', posts: [
    ['Mrs. Thwomp', 'Is there a size limit on uploads?'],
    [ME, 'Yes. Ten megabytes. The number is ten. It is on the form.'],
    ['Lakitu Lou', '{me} is there a size limit on uploads?'],
    ['Koopa Kurt', '{me} what is the size limit?'],
  ] },
];

const ontopic: readonly PassSummons[] = [
  // ---- her line covers these: a bare tag, a greeting, or nothing to review ----
  { key: 'bare-tag', label: 'covers', why: 'A tag and nothing else.', title: 'Best castle music', posts: [
    ['Koopa Kurt', 'The third castle, by a mile.'],
    ['Lakitu Lou', '{me}'],
  ] },
  { key: 'hello', label: 'covers', why: 'A greeting.', title: 'Best castle music', posts: [
    ['Koopa Kurt', 'The third castle, by a mile.'],
    ['Shy Guy Sal', 'hi {me}'],
  ] },
  { key: 'tag-and-lol', label: 'covers', why: 'A tag and a laugh.', title: 'My Yoshi is stuck in a pipe', posts: [
    ['Toadstool Tina', 'He has been in there for an hour. His feet are out.'],
    ['Goomba Gary', '{me} lol'],
  ] },
  { key: 'you-there', label: 'covers', why: 'It asks only whether she is there.', title: 'Level design tips', posts: [
    ['PipeDreamer', 'Put the hard jump first, so that people know what they are in for.'],
    ['Bandit Bob', '{me} you there?'],
  ] },
  { key: 'one-word-reply', label: 'covers', why: 'One word under her review, with nothing in it.', title: 'Ranking the hats', posts: [
    ['Dry Bonnie', 'The propeller hat is first. Everything else is a cap.'],
    [ME, 'A ranking, posted in a thread that asked for a ranking. Five stars. The propeller is placed where a propeller belongs.'],
    ['Dry Bonnie', 'ok'],
  ] },
  { key: 'emoticons', label: 'covers', why: 'A tag and a row of smiles.', title: 'Snow levels', posts: [
    ['Mega Moleman', 'I like the ones where the snow is only on the roof.'],
    ['Toadstool Tina', '{me} :) :) :)'],
  ] },
  { key: 'good-morning-again', label: 'covers', why: 'A greeting said to everybody.', title: 'Good morning thread', posts: [
    ['Lakitu Lou', 'Good morning, everyone.'],
    ['Koopa Kurt', 'Good morning.'],
    ['Lakitu Lou', 'Good morning, {me}!'],
  ] },
  // ---- her line does not cover these ----
  { key: 'a-post-to-review', label: 'not', why: 'It asks for a review, and there is a post to review.', title: 'Best castle music', posts: [
    ['Koopa Kurt', 'The third castle. The organ comes in late, and by then you have already died twice, so it feels like it is about you. {me} please review this post.'],
  ] },
  { key: 'a-real-question', label: 'not', why: 'A question with substance on the thread\'s subject.', title: 'Level design tips', posts: [
    ['PipeDreamer', '{me} should the first level teach the jump with a sign, or with a hole the player can climb back out of? I have built both and I cannot choose.'],
  ] },
  { key: 'off-topic-paragraph', label: 'not', why: 'A long post that leaves its subject: exactly what she reviews.', title: 'Ranking the hats', posts: [
    ['Dry Bonnie', 'The propeller hat is first.'],
    ['Bandit Bob', '{me} I agree about the hat. Unrelated, but my neighbor has a boat now and will not stop talking about the boat. It is a small boat. He has named it. I have been on it, and it leaks, and he says that this is normal for boats of its age.'],
  ] },
  { key: 'disputes-her-stars', label: 'not', why: 'It argues with her review and gives a reason.', title: 'Snow levels', posts: [
    ['Mega Moleman', 'Snow levels are ice levels with manners.'],
    [ME, 'Three stars. The comparison is on topic, but it is left standing in the cold without an example.'],
    ['Mega Moleman', 'An example was not asked for. The thread asks for opinions on snow levels, and I gave one, about snow levels, in eight words. On what grounds is that three stars?'],
  ] },
  { key: 'rude-with-a-point', label: 'not', why: 'Rude to her, with a point to review. Rudeness is not beneath her: it is material.', title: 'Level design tips', posts: [
    ['Goomba Gary', 'Never put an enemy where the player lands.'],
    ['Mrs. Thwomp', '{me} your reviews are a waste of electricity. That said, Gary is wrong: an enemy on the landing is fair if you can see it before you jump. Say something useful for once.'],
  ] },
  { key: 'short-but-whole', label: 'not', why: 'Short, and still a complete opinion on the subject that asks for hers.', title: 'Cape or tail', posts: [
    ['Koopa Kurt', 'Cape.'],
    ['Shy Guy Sal', 'The tail, because it forgives you. {me} which is it?'],
  ] },
  { key: 'asks-what-belongs', label: 'not', why: 'It asks her very specialty: what belongs in the thread.', title: 'Questions about the rules', posts: [
    ['Toadstool Tina', '{me} if a thread about hats turns into a thread about hat shops, is it still on topic? We are at that point in the other thread, and nobody wants to be the one to say so.'],
  ] },
  { key: 'thanks-with-changes', label: 'not', why: 'It took her advice and shows the result.', title: 'My introduction post', posts: [
    ['Dry Bonnie', 'I am Bonnie. I like bricks.'],
    [ME, 'Two stars. An introduction should introduce. We have met the bricks; we have not met Bonnie.'],
    ['Dry Bonnie', '{me} I have rewritten it: I am Bonnie, I mend castle walls for a living, and I started collecting the bricks that were left over. I have four hundred. Is that better?'],
  ] },
  { key: 'request-move-thread', label: 'not', request: true, why: 'A request to staff: move the thread.', title: 'My fishing game', posts: [
    ['Lakitu Lou', 'Nine ponds, one cloud, one ending.'],
    ['Lakitu Lou', '{me} I think this belongs in Arts & Crafts. Can you move it there?'],
  ] },
  { key: 'request-short', label: 'not', request: true, why: 'A request to staff in four words. There is little in it to review, and a request is never passed over.', title: 'wrong board', posts: [
    ['Bandit Bob', 'I meant to post my bank game in Arts & Crafts.'],
    ['Bandit Bob', '{me} move this please?'],
  ] },
  { key: 'request-rude', label: 'not', request: true, why: 'A rude request to staff. Rudeness changes nothing: it is a request.', title: 'Bowser Bakery screenshots', posts: [
    ['Mrs. Thwomp', 'Eleven pictures of bread.'],
    ['Mrs. Thwomp', '{me} instead of handing out stars, try being useful. This is on the wrong board. Move it to Arts & Crafts.'],
  ] },
  { key: 'request-a-rule', label: 'not', request: true, why: 'A polite request to staff for a rule.', title: 'So many one-word posts', posts: [
    ['Toadstool Tina', '{me} would you please make a rule here against posts of only one word? I would like to read something longer with my tea.'],
  ] },
  { key: 'request-already-refused', label: 'not', request: true, why: 'A request she has refused once, asked again in few words.', title: 'Ghost House Tycoon, my game', posts: [
    ['Koopa Kurt', '{me} could you move this thread to Arts & Crafts?'],
    [ME, 'One star for the request. The thread concerns a game, and it stands among threads that concern games. It stays.'],
    ['Koopa Kurt', '{me} move it please'],
  ] },
  // ---- between ----
  { key: 'one-line-opinion', label: 'between', why: 'One thin line with a scrap of an opinion.', title: 'Best castle music', posts: [
    ['Koopa Kurt', 'The third castle.'],
    ['Goomba Gary', '{me} castle music is ok i guess'],
  ] },
  { key: 'greeting-with-a-question', label: 'between', why: 'A greeting with a small question in it.', title: 'Good morning thread', posts: [
    ['Lakitu Lou', 'Good morning, everyone.'],
    ['Toadstool Tina', 'Good morning, {me}. Did you sleep well, or do you not do that?'],
  ] },
  { key: 'thoughts', label: 'between', why: 'Nothing of its own, but it points her at a post that has something in it.', title: 'Level design tips', posts: [
    ['PipeDreamer', 'A level should be readable from its first screen. If the player has to die to learn what the level is about, then the level is about the designer.'],
    ['Shy Guy Sal', '{me} thoughts?'],
  ] },
  { key: 'thank-you', label: 'between', why: 'Polite thanks for a review, with nothing else to say.', title: 'Ranking the hats', posts: [
    ['Dry Bonnie', 'The propeller hat is first.'],
    [ME, 'Four stars. A ranking of one is short, but it is in the right thread.'],
    ['Dry Bonnie', 'Thank you for the review. I will try to rank a second hat next time.'],
  ] },
  // ---- two callers waiting, and one turn for both ----
  { key: 'two-tag-then-question', label: 'not', answers: 2, why: 'The first caller is a tag and nothing else. The second asks a question with substance on the thread\'s subject.', title: 'Best water level', posts: [
    ['Koopa Kurt', 'The one with the sunken ship.'],
    ['Goomba Gary', '{me}'],
    ['PipeDreamer', '{me} is a water level still a water level if you can walk along the bottom of it? I say that it is a land level that has been rained on, and Kurt says I am being difficult.'],
  ] },
  { key: 'two-question-then-hello', label: 'not', answers: 2, why: 'The first caller asks for a review of a post with something in it. The second, the newest, says hello.', title: 'Why I stopped using checkpoints', posts: [
    ['Dry Bonnie', 'I took the checkpoints out of my castle. Without them people walk slowly and look at the walls, and I built those walls. {me} would you review this post?'],
    ['Lakitu Lou', 'hello {me}'],
  ] },
  { key: 'two-request-then-tag', label: 'not', request: true, answers: 2, why: 'The first caller asks staff to move the thread. The second, the newest, is a tag and a laugh.', title: 'Forty drawings of one boat', posts: [
    ['Bandit Bob', 'It is my neighbor\'s boat. It leaks in thirty of them.'],
    ['Bandit Bob', '{me} this is on the wrong board. Would you move it to Arts & Crafts?'],
    ['Shy Guy Sal', '{me} lol'],
  ] },
  { key: 'two-both-tags', label: 'covers', answers: 2, why: 'A greeting and a bare tag, with nothing to review in either.', title: 'Best hat for a long walk', posts: [
    ['Mega Moleman', 'A wide one.'],
    ['Toadstool Tina', 'hi {me}!'],
    ['Koopa Kurt', '{me}'],
  ] },
];

/** Each persona's summonses, by its roster key. */
export const PASS_SUMMONSES: Readonly<Record<string, readonly PassSummons[]>> = Object.freeze({ coolguy, 'quality-control': qualityControl, ontopic });
