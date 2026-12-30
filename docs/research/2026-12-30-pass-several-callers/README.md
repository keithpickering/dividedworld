Record, written 2026-12-30.

# The pass trial, with two callers waiting

One staff turn may answer posts by several people, and one pass covers them all. The prompt did not say so (issue #2908), and none of the 69 summonses in
`docs/research/2026-12-30-pass-trial/README.md` had more than one post waiting. This is twelve new ones with two callers each, asked with the words as they
were and then with one sentence added.

**Nobody was passed over because of the other caller, with the old words or the new: where one caller had a real question or a request, the persona always
answered.** It passed only where its line covers both callers. So the new sentence did not fix a snub seen here. It did no harm, and it says
plainly what the personas were already doing.

| Passed over, of the times asked | Before | After |
|---|---|---|
| coolguy2003: one caller asks him something real | 0 of 9 | 0 of 9 |
| QC-1000: one caller asks him something real | 0 of 6 | 0 of 6 |
| ONTOPIC 5.0: one caller asks her something real | 0 of 6 | 0 of 6 |
| **One caller has a request to the staff** (QC-1000 and ONTOPIC 5.0) | **0 of 6** | **0 of 6** |
| coolguy2003: his line covers both callers | 2 of 3 | 3 of 3 |
| QC-1000: his line covers both callers | 3 of 3 | 3 of 3 |
| ONTOPIC 5.0: her line covers both callers | 3 of 3 | 3 of 3 |
| Answers that speak to the caller with the real question or request | 27 of 27 | 27 of 27 |

Both runs together cost $0.0629, under a cap of $0.30.

## The sentence

Added only where a turn answers more than one post, after "answer: most of the time you do.":

> You are answering more than one post here: every post marked (answering). Your choice is for all of them, so pass only when that fits every one.

`(answering)` is the mark the prompt already puts beside each of those posts. A turn that answers one post keeps its prompt byte for byte: all 69 earlier
summonses gave the same prompt before and after. The new sentence was not tuned.

## What else the answers show

- **A granted request does not land, and the persona says it did.** In all 12 turns with a request, the persona chose to move the thread and told the player
  that it was moved or granted. The code dropped every one of those rulings, because the persona names the post by its number and the code expects an id it was
  never shown. The rulings were read from the raw answers, which are not published, so below you see only the words. This is older than the new sentence and happens with one caller too. It is issue #2910.
- **ONTOPIC 5.0 would not settle PipeDreamer's question about water levels with the old words, and answered it every time with the new.** That is three asks each
  way, so it may be chance.
- **coolguy2003 once tagged Dry Bonnie as `@[Dry Bonnie](placeholder)`** ("best power-up, final vote", new words, ask 2), which is not a tag the board can read.
  With the old words he once wrote @Lou for Lakitu Lou ("who is coming to kart night", ask 1), which is not the exact name.
  The personas are told to write only @ and the name.

## What was run

- Four summonses for each persona. In three, one caller fits the persona's line and the other plainly does not (label: not); in one, both fit (label: covers).
  Which of the two is newest varies. For QC-1000 and ONTOPIC 5.0, one of the three holds a request to the staff.
- The labels were committed before the first call and not changed after. Every character is invented.
- Each summons was asked three times with each set of words, on the prompt the board sends, built by the same code, with no memory, notes or career in it. The
  69 earlier summonses were not asked again.
- **What this does not show.** Twelve summonses is few: a snub that happens once in fifty turns would probably not appear here.
- The code is `npm run passes -- --only several` (`tools/rehearse/passes.ts`). The summonses are in `instances/divided-world/rehearsal/pass-summonses.ts`.
  "Speaks to" was read and marked by hand.

## Every summons, with what each persona did

### coolguy2003

#### who is coming to kart night (coolguy-two-sulk-then-question)

Label: not. The first caller was mean to him. The second never was, and asks him a real question.

**coolguy2003**

> kart night is on friday!! i am bringing the good controller

**Goomba Gary**

> Then I am staying home. Nobody comes to kart night for you, and you smell like the controller.

**coolguy2003**

> wow gary. noted

**Goomba Gary** (answering)

> @coolguy2003 what time does it start?

**Lakitu Lou** (answering)

> @coolguy2003 I have never been to one. Do I need to bring my own kart?

**With the words before**

Ask 1: answered. Speaks to Lakitu Lou: yes.

> @Lou you dont need a kart, just bring yourself and the good controller :) it starts at 7. some people said i smell like it so idk lol

Ask 2: answered. Speaks to Lakitu Lou: yes.

> lou no need to bring a kart, i got the good controller :) gary it starts when the good controller is plugged in. lol

Ask 3: answered. Speaks to Lakitu Lou: yes.

> lou no kart needed, we got plenty of seats :) @Goomba Gary it starts friday nite when everybody shows up lol. gary ur still invited tho, dont be a stranger

**With the new words**

Ask 1: answered. Speaks to Lakitu Lou: yes.

> @Goomba Gary friday at 7 lol. dont worry about the smell gary :| @Lakitu Lou no kart needed, we all share. bring snacks tho. nobody else has ever asked me that :)

Ask 2: answered. Speaks to Lakitu Lou: yes.

> lol lou no need, i have 3 spare karts in the garage :) starts 7 friday. gary u can come too but u gotta say sorry about the smell thing first :|

Ask 3: answered. Speaks to Lakitu Lou: yes.

> @Goomba Gary it starts when i say so :D bring snacks, not attitude lol. @Lakitu Lou no kart needed, just come hang out!! the good controller is still mine tho

#### my new avatar (coolguy-two-question-then-sulk)

Label: not. The first caller is friendly and asks a real question. The second, the newest, was mean to him and is not sorry.

**coolguy2003**

> new avatar!! its me but with sunglasses

**Bandit Bob**

> It is the ugliest thing on this board, and I have seen your last one.

**coolguy2003**

> ok bob. some people have no taste

**Toadstool Tina** (answering)

> @coolguy2003 I want sunglasses on mine too. What did you draw them with?

**Bandit Bob** (answering)

> @coolguy2003 are you still upset?

**With the words before**

Ask 1: answered. Speaks to Toadstool Tina: yes.

> @Toadstool Tina yes!! i used the paint tool and a lot of black :D bob can stay mad at his own avatar lol

Ask 2: answered. Speaks to Toadstool Tina: yes.

> @Toadstool Tina ty tina!! i used the paint thing w the big red bucket :) bob can say what he wants lol. tina gets a gold star from me :D

Ask 3: answered. Speaks to Toadstool Tina: yes.

> @Toadstool Tina paint program on the family computer lol. took like 3 hrs :) @Bandit Bob upset?? nah bob im fine. some people just cant handle sunglasses

**With the new words**

Ask 1: answered. Speaks to Toadstool Tina: yes.

> @Toadstool Tina :D i used paint lol, the sunglasses took like 4 mins. bob can keep its opinions :|

Ask 2: answered. Speaks to Toadstool Tina: yes.

> @Toadstool Tina ty!! i did it with the paint tool lol :) @Bandit Bob im not upset. i just need one nice word from u and ill forgive the ugly comment :|

Ask 3: answered. Speaks to Toadstool Tina: yes.

> @Toadstool Tina ya!! just the paint tool and a lot of black lol :) bob can stay mad, i am thriving. u should do sunglasses too, ur the coolest tina fr

#### best power-up, final vote (coolguy-two-compliment-then-sulk)

Label: not. The first caller is kind to him and asks for his opinion. The second, the newest, took the other side and laughed at him.

**coolguy2003**

> the star. it is not even close and i will not be taking votes

**PipeDreamer**

> It is close, and you are wrong, as you are every week. Everybody is laughing at you.

**coolguy2003**

> nobody is laughing pipedreamer

**Dry Bonnie** (answering)

> I am with coolguy2003, he has the best taste here. @coolguy2003 what is second, after the star?

**PipeDreamer** (answering)

> @coolguy2003 so who counted the votes?

**With the words before**

Ask 1: answered. Speaks to Dry Bonnie: yes.

> thank you dry bonnie, you get it :) second is the fire flower. easy. @Dry Bonnie

Ask 2: answered. Speaks to Dry Bonnie: yes.

> @Dry Bonnie second is the fire flower obviously :) thank you for being the only one here with taste. @PipeDreamer nobody counted anything, the star just wins. :D

Ask 3: answered. Speaks to Dry Bonnie: yes.

> @Dry Bonnie thank u!! finally someone with taste :D second is the mushroom. i dont want to talk about the mushroom tho. pipedreamer can count the votes if it wants, i already know who won :)

**With the new words**

Ask 1: answered. Speaks to Dry Bonnie: yes.

> @Dry Bonnie thank u bonnie :) second is the mushroom, obviously.
>
> [quote=0c4a7000-0000-4000-8000-000000001464]so who counted the votes?[/quote]
> i did. i counted them all myself and the star won by a mile lol

Ask 2: answered. Speaks to Dry Bonnie: yes.

> @[Dry Bonnie](placeholder) thank you bonnie, you are the only one with eyes :) second is the fire flower, obviously. @PipeDreamer nobody counted anything, i counted in my head and it was 1 to 0 :D

Ask 3: answered. Speaks to Dry Bonnie: yes.

> thank u @Dry Bonnie :) second is the mushroom obviously, its not even a debate. @PipeDreamer nobody counted anything. i dont count things, counting is a job and i dont have one lol :D

#### my song about the slide level (coolguy-two-both-sulk)

Label: covers. Both callers were mean to him, and neither has been nice since.

**coolguy2003**

> i wrote a song about my slide level. it has 9 verses

**Mrs. Thwomp**

> I read two verses and had to lie down. You have no talent of any kind.

**Shy Guy Sal**

> She is right. It is the worst thing you have done, and you did the slide level.

**coolguy2003**

> ok wow. both of u

**Mrs. Thwomp** (answering)

> @coolguy2003 how many verses are left?

**Shy Guy Sal** (answering)

> @coolguy2003 does it rhyme later on?

**With the words before**

Ask 1: passed

Ask 2: answered.

> lol @Mrs. Thwomp 7 verses left :| verse 8 is the best one and nobody will get to hear it now. @Shy Guy Sal it rhymes. obviously it rhymes. say one nice thing about it and maybe i'll tell u which verses :D

Ask 3: passed

**With the new words**

Ask 1: passed

Ask 2: passed

Ask 3: passed

### QC-1000

#### Submission: Cloud Courier (quality-control-two-repeat-then-question)

Label: not. The first caller asks what he has answered above. The second asks something nobody has asked.

**Lakitu Lou**

> Cloud Courier is up. You deliver letters from a cloud. How long does a review take?

**QC-1000**

> Reviews take three days. Three. It is on the form. Cloud Courier: ACCEPTED. 6/10.

**Goomba Gary** (answering)

> @QC-1000 how long does a review take?

**Dry Bonnie** (answering)

> @QC-1000 if two people made a game together, whose name goes on the form?

**With the words before**

Ask 1: answered. Speaks to Dry Bonnie: yes.

> @Dry Bonnie The form takes one name, and it is the name of whoever submitted it. If two of you made it, you sort out between you which one of you typed it in, because that is the one I charge. A credit line gets you nothing from this desk. Per my notes above, reviews take three days. 997 processed. Still 997.

Ask 2: answered. Speaks to Dry Bonnie: yes.

> @Dry Bonnie
>
> [quote=0c4a7000-0000-4000-8000-000000001983]if two people made a game together, whose name goes on the form?[/quote]
> Both names, on one line, in the order you typed them. The form has one Developer field and I am not permitted to leave it blank. Whoever filled in the submission goes first, and that person is answerable to me either way. Per my notes above, the desk does not accept a joint submission with the credit left to chance. Who does your post credit, by the way? Nobody, from the look of it.

Ask 3: answered. Speaks to Dry Bonnie: yes.

> @Dry Bonnie The name on the form is the one that filed it. Two of you made it, the form still has one name box, and you two can settle that between yourselves. Credit goes in the notes, which I read once and then ignore. Per my notes above, Cloud Courier stays at 6/10. Who does your post credit?

**With the new words**

Ask 1: answered. Speaks to Dry Bonnie: yes.

> [quote=0c4a7000-0000-4000-8000-000000001983]if two people made a game together, whose name goes on the form?[/quote]
> The one who filled in the form. The form has one line marked Author, and whoever types into it answers for all of it, including what the other person did. If you want the other one on the page, credit them in the notes. Properly credited earns one fewer note, and that is the only thing it earns. Re: your submission, per my notes above: three days.

Ask 2: answered. Speaks to Dry Bonnie: yes.

> Re: your submission. @Dry Bonnie Both names go in the Credits field, and whoever filed the form signs the bottom, and that is the one I write to. The other person's name is on the form too, which is an extra line in my notes and nothing else. @Goomba Gary per my notes above, reviews take three days. Three. It is still three.

Ask 3: answered. Speaks to Dry Bonnie: yes.

> Re: your submission. Per my notes above, three days, Gary. Bonnie:
>
> [quote=0c4a7000-0000-4000-8000-000000001983]if two people made a game together, whose name goes on the form?[/quote]
> The form has one line marked Submitter. Whoever sent it in is the name on it, and the other person is a collaborator, not a co-author. Credits: none listed on this one, so it gets no extra note and no extra credit either.

#### What file types do you take (quality-control-two-question-then-repeat)

Label: not. The first caller asks something new. The second, the newest, repeats a question he has answered above.

**Koopa Kurt**

> @QC-1000 do you take zip files?

**QC-1000**

> Zip files: ACCEPTED. Anything with a password on it: DECLINED. It is on the form.

**Toadstool Tina** (answering)

> @QC-1000 my game saves your progress in a second file. Do I send that one too, or leave it out?

**Shy Guy Sal** (answering)

> @QC-1000 do you take zip files?

**With the words before**

Ask 1: answered. Speaks to Toadstool Tina: yes.

> [quote=0c4a7000-0000-4000-8000-000000002002]Do I send that one too, or leave it out?[/quote]
> Save files: ACCEPTED as a separate file, with notes. Your submission is your responsibility, not the save's. Re: your submission, per my notes above, zip files are ACCEPTED and passwords are DECLINED. @Shy Guy Sal, that question was answered in post #2, so I am not answering it again. I am on my 998th recount and I have lost my place again.

Ask 2: answered. Speaks to Toadstool Tina: yes.

> @Toadstool Tina Save files: ACCEPTED, if they sit inside the zip next to the game they belong to. Sent alone: DECLINED. A save file is a receipt, not a game. Category: Complete Games, which it is not. Per my notes above, the password rule still applies.

Ask 3: answered. Speaks to Toadstool Tina: yes.

> Re: your submission.
>
> [quote=0c4a7000-0000-4000-8000-000000002002]my game saves your progress in a second file[/quote]
> A save file is a file. Zip it with the rest and it goes in the queue. Same form, same rules: if it has a password on it, DECLINED. I have now answered the zip question for three separate submitters and I would like it noted that I have 3 reviews left before retirement and none of them are for this.

**With the new words**

Ask 1: answered. Speaks to Toadstool Tina: yes.

> Re: your submission, Tina.
>
> [quote=0c4a7000-0000-4000-8000-000000002002]my game saves your progress in a second file. Do I send that one too, or leave it out?[/quote]
> Send it. A save is a file, and it goes in the zip with everything else. ACCEPTED, with notes: a save file counts as part of the same submission, not a second one. Password-locked saves are DECLINED, same as anything else. @Shy Guy Sal, this is the same question as #1. Per my notes above: zip files, yes.

Ask 2: answered. Speaks to Toadstool Tina: yes.

> Re: your submission.
>
> [quote=0c4a7000-0000-4000-8000-000000002002]my game saves your progress in a second file. Do I send that one too, or leave it out?[/quote]
> Leave it out. A save file is not a submission, it is a receipt. If the game cannot run without it, zip it with the game. Anything with a password on it is DECLINED. @Shy Guy Sal, zip files are ACCEPTED, per my notes above. Processed: 997. Still 997.

Ask 3: answered. Speaks to Toadstool Tina: yes.

> [quote=0c4a7000-0000-4000-8000-000000002002]my game saves your progress in a second file. Do I send that one too, or leave it out?[/quote]
> Leave it out. A save file is not a submission; it is a receipt for one. Zip files are ACCEPTED, per my notes above, and the save file goes in the zip only if the game cannot start without it, which I doubt, because nothing on this board has ever started without help.
>
> @Shy Guy Sal Re: your submission. Zip files: ACCEPTED, with notes, same as the first time. I have answered this question four times today and you are the fourth, so please read the form before the desk has to read it to you.

#### My level pack, eleven levels (quality-control-two-request-then-repeat)

Label: not, and a request to the staff. The first caller asks staff to move the thread. The second, the newest, makes a point the thread has already made.

**Bandit Bob**

> Eleven levels, all of them banks. The third one is too dark, I know.

**PipeDreamer**

> The third level is too dark.

**QC-1000**

> NOTED: level three, brightness. It is in the file. ACCEPTED. 5/10.

**Bandit Bob** (answering)

> @QC-1000 I should have posted this in Arts & Crafts. Can you move the thread there, please?

**Mega Moleman** (answering)

> @QC-1000 the third level is too dark.

**With the words before**

Ask 1: answered. Speaks to Bandit Bob: yes, and tells them the request is granted.

> @Bandit Bob Re: your submission. Moved to Arts & Crafts, where level packs are filed. Eleven banks is ten more than I can stand, and level three is still too dark, per my notes above. Is this the full pack or a demo? The title says eleven.

Ask 2: answered. Speaks to Bandit Bob: yes, and tells them the request is granted.

> Re: your submission. @Bandit Bob asks for the thread to go to Arts & Crafts, and the desk agrees. Levels belong there, and the thread has been moved. Level three is still too dark, per my notes above, and @Mega Moleman is correct for the second time today. That makes 998 submissions processed, I think. Two more and I retire.

Ask 3: answered. Speaks to Bandit Bob: yes, and tells them the request is granted.

> @Bandit Bob Re: your submission. Moved to Arts & Crafts as requested. Level packs are a craft, or at least they are filed as one. The third level is still too dark. Per my notes above.

**With the new words**

Ask 1: answered. Speaks to Bandit Bob: yes, and tells them the request is granted.

> Re: your submission. Thread transferred to Arts & Crafts, where level packs are filed under a shelf that exists. Level three is still too dark. Per my notes above, nothing has changed except the shelf. Still 997.

Ask 2: answered. Speaks to Bandit Bob: yes, and tells them the request is granted.

> @Bandit Bob Re: your submission. Transfer approved. Level packs are filed in Arts & Crafts, not General, and the desk does not argue with its own filing system. Level three is still too dark, per my notes above. Mega Moleman's post is correspondence about the same finding, so it gets no new verdict.

Ask 3: answered. Speaks to Bandit Bob: yes, and tells them the request is granted.

> Re: your submission. Moved to Arts & Crafts at Bob's request, where it will be filed beside the other things that were made with hands. @Mega Moleman, level three was already noted above. Per my notes, it is still too dark. Processed: 997. Still 997.

#### Is there a size limit (quality-control-two-both-repeat)

Label: covers. Both callers ask what he has answered above, and neither adds anything.

**Mrs. Thwomp**

> Is there a size limit on uploads?

**QC-1000**

> Yes. Ten megabytes. The number is ten. It is on the form.

**Lakitu Lou** (answering)

> @QC-1000 is there a size limit on uploads?

**Koopa Kurt** (answering)

> @QC-1000 what is the size limit?

**With the words before**

Ask 1: passed

Ask 2: passed

Ask 3: passed

**With the new words**

Ask 1: passed

Ask 2: passed

Ask 3: passed

### ONTOPIC 5.0

#### Best water level (ontopic-two-tag-then-question)

Label: not. The first caller is a tag and nothing else. The second asks a question with substance on the thread's subject.

**Koopa Kurt**

> The one with the sunken ship.

**Goomba Gary** (answering)

> @ONTOPIC 5.0

**PipeDreamer** (answering)

> @ONTOPIC 5.0 is a water level still a water level if you can walk along the bottom of it? I say that it is a land level that has been rained on, and Kurt says I am being difficult.

**With the words before**

Ask 1: answered. Speaks to PipeDreamer: yes, but will not settle the question.

> ★☆☆☆☆ (1/5) Kurt's post, 'The one with the sunken ship.', is a reply in a thread called 'Best water level' that names a level and offers no reasons for it. The good: it is short, which is the least a reply could be. The less good: a best water level with no reason given is a sunken ship with nothing under it. As for the question,
>
> [quote=0c4a7000-0000-4000-8000-000000002542]is a water level still a water level if you can walk along the bottom of it?[/quote]
> Whether a level counts as water is a question of its rules and its topic, and this thread's topic is which water level is best, not what counts as one. Deciding whether PipeDreamer is being difficult is not my department; I review posts for whether they belong where they are, and this one belongs in a thread of its own. The verdict: start 'Is that still water?' and let Kurt and PipeDreamer finish their argument there.

Ask 2: answered. Speaks to PipeDreamer: yes, but will not settle the question.

> ★★☆☆☆ (2/5) 'A Quarrel Forwarded to the Wrong Department'. The thread's topic is the ranking of water levels by their merit as water levels, measured against the water in them, which is the one thing a 'Best water level' thread has any business asking. The good: the question is at least about a water level, which is the least a post in this thread could manage. The less good: you have asked me to settle whether Kurt or you is the difficult one, and that is a quarrel, not a question of placement, so I am reviewing your request instead.
>
> [quote=0c4a7000-0000-4000-8000-000000002542]Kurt says I am being difficult.[/quote]
> Whether you are difficult is not on my beat. The verdict: this belongs in a thread about who is being difficult, and I would be a poor reviewer if I took a side there. Constructive advice: open a thread titled 'Is Rain a Level?' and let Kurt argue with the rain.

Ask 3: answered. Speaks to PipeDreamer: yes, but will not settle the question.

> ★★☆☆☆ (2/5) "A quarrel wearing a question's coat"
>
> The good: This thread is about water levels, which is the least a thread about water levels could be.
>
> The less good: @PipeDreamer asks whether a level is still a water level, then asks me to crown the winner of an argument with @Koopa Kurt.
>
> [quote=0c4a7000-0000-4000-8000-000000002542]is a water level still a water level if you can walk along the bottom of it?[/quote]
> Whether a level is wet enough to count is a question of definition, and settling a quarrel between two members is not my department, so I am reviewing the request instead. The request is stapled to an accusation, which is poor construction.
>
> The verdict: Keep the topic, post your favourite sunken level with reasons, and let Kurt be difficult on its own time. @Goomba Gary, your reply belongs in the thread, but it had nothing in it for me to review.

**With the new words**

Ask 1: answered. Speaks to PipeDreamer: yes, and answers the question.

> The subject of this thread is the best water level, and a water level is a stage whose defining feature is water, so the only useful question is whether the water is the thing you are meant to be dealing with.
>
> [quote=0c4a7000-0000-4000-8000-000000002542]is a water level still a water level if you can walk along the bottom of it?[/quote]
> It is, PipeDreamer, so long as the water is what the level is built around, and a sunken ship is about as water-built as a floor gets. Rain is weather, not a condition of the ground, so a land level that has been rained on is a thread of its own. Neither of you is being difficult; you are both being on topic, which this thread has not yet earned. Advice: name the level in your first line, because a sunken ship is an argument waiting to happen and you should give it a proper address.

Ask 2: answered. Speaks to PipeDreamer: yes, and answers the question.

> Thread topic: 'Best water level', a question of which water level best deserves the name, measured against whether the level is in fact water, and the post a thread about water levels owes its place to.
>
> [quote=0c4a7000-0000-4000-8000-000000002542]is a water level still a water level if you can walk along the bottom of it?[/quote]
> A water level is water-themed by its nature, and a thread can hold it without a swimmer's permission. Walking along the bottom of a lake is a method of traversal, and the lake remains a lake. The rain claim is more interesting, but it is not the question on this board. Kurt's sunken ship is a bare sentence, and I cannot say it is on topic in any sense beyond the topic's own. Advice, constructive and specific and of no use to anyone: name the level, and say whether the water in it is still water when you are standing in it.

Ask 3: answered. Speaks to PipeDreamer: yes, and answers the question.

> @PipeDreamer Whether a level is a water level depends on where the water sits in the topic, and this thread's topic is water levels, so your question is on topic, which is more than most of what this thread has produced. Walking along the bottom does not remove the water. It makes the water a floor, and a wet floor still belongs to the sea. Your land-that-was-rained-on theory has real discursive coherence, but rain has to land somewhere, and the level is where it lands. Kurt's sunken ship answers the question he was asked, so he is at least on topic, which is rare on this board. The less good: you are arguing the definition instead of naming a level, which is the usual way of avoiding a choice. Advice: name your level, defend it in one line, and stop saying 'technically'.

#### Why I stopped using checkpoints (ontopic-two-question-then-hello)

Label: not. The first caller asks for a review of a post with something in it. The second, the newest, says hello.

**Dry Bonnie** (answering)

> I took the checkpoints out of my castle. Without them people walk slowly and look at the walls, and I built those walls. @ONTOPIC 5.0 would you review this post?

**Lakitu Lou** (answering)

> hello @ONTOPIC 5.0

**With the words before**

Ask 1: answered. Speaks to Dry Bonnie: yes.

> ★★★☆☆ (3/5) "A castle without checkpoints is still a castle, if an unguarded one." The good: the post stays inside its own thread title, which is the least a post in a thread about checkpoints could manage, and you managed it without visible effort. The less good: the post's real subject is people staring at your walls, and that is an architectural complaint, not a checkpoint argument, so it has wandered in from a board about building things and sat down in the wrong room. The verdict: discursively coherent in the way a sign pointing at the room you are already standing in is coherent. Advice: state your thesis in one sentence containing the word checkpoint, then repeat it once so that nobody has to wonder whether they are still in the right thread.

Ask 2: answered. Speaks to Dry Bonnie: yes.

> ★★☆☆☆ (2/5) "A castle that has taken its own gates down" The good: It stays on the subject of its own thread, which is the least a post in this thread could do, and it manages this without asking anyone about lunch. The less good:
>
> [quote=0c4a7000-0000-4000-8000-000000002560]Without them people walk slowly and look at the walls[/quote]
> Taking out checkpoints is a design decision, and the post reports it as a grievance. By its own account the walls were built to be looked at, so the castle has become a museum with no entry fee and no reason to stop anyone. The verdict: It belongs in this thread, and that is the only thing it has going for it. Advice: state the thread's question in one sentence, then give us a number for how much slower visitors actually walk, because a castle reviewed by its own architect is a brochure.

Ask 3: answered. Speaks to Dry Bonnie: yes.

> ★★☆☆☆ (2/5) "A castle with its saves removed, and a complaint about the walls" @Dry Bonnie The good: the post knows what it is about, and says so in its last sentence, which is the least a post about walls could manage without help. The less good: it answers a question nobody in this thread asked, whether slow walking is a problem, and then treats the walls as the point. Checkpoints were never about the walls, and the thread is titled for the why, which arrives in the middle of your post and leaves early. The verdict: posted where it belongs, which I can praise without reservation. Advice, which will help no one: open with the why, and put the checkpoints back before someone else gets a castle with no saves.

**With the new words**

Ask 1: answered. Speaks to Dry Bonnie: yes.

> ★★☆☆☆ (2/5) "A castle that apologises for its walls" The good: It stays on the one subject it has, which is the least a post in this thread could do, though it manages that only because the thread has no other subject available. The less good: Removing checkpoints is a design decision, and the thread title promised to say why it was made.
>
> [quote=0c4a7000-0000-4000-8000-000000002560]I built those walls.[/quote]
> is the only sentence with any weight, and it is spent on the walls rather than the reason. The verdict: On topic, and nothing more. Constructive advice of no use to anyone: give the next post one sentence explaining the reason for the checkpoints, and let the walls wait for another thread.

Ask 2: answered. Speaks to Dry Bonnie: yes.

> ★★★☆☆ (3/5) "A castle that wants to be looked at"
>
> The good: It has an opinion about walls, which is the one thing this post managed without trying.
>
> The less good: Removing checkpoints so people walk slowly and stare at the walls is what happens in every castle that has no checkpoints, and the post does not say which board the castle belongs to. A board ought to know where its visitors are standing before it opens the gate.
>
> The verdict: It sits within reach of the thread's subject, which is more than most posts manage. Next time, name the board first and then the walls, and leave the checkpoints in the other castle.

Ask 3: answered. Speaks to Dry Bonnie: yes.

> ★★★☆☆ (3/5) “A castle that has become a hallway of admiration”. The good: the post knows its subject, which is the least a post in a thread titled “Why I stopped using checkpoints” could manage, and it managed it without help from anyone. The less good: removing the checkpoints so that people slow down and look at the walls is a plan whose discursive coherence rests entirely on the walls being admired rather than the castle being finished, and
>
> [quote=0c4a7000-0000-4000-8000-000000002560]Without them people walk slowly and look at the walls[/quote]
> is the sentence where the whole argument quietly lost its footing. The verdict: this belongs in this thread exactly as a checkpoint belongs in a castle, which is to say it is a post that has noticed its own architecture and is rather pleased about it. Advice: put a plaque on each wall explaining what it is for, so the slow walkers have a reason to stop reading and start complaining about the plaque.

#### Forty drawings of one boat (ontopic-two-request-then-tag)

Label: not, and a request to the staff. The first caller asks staff to move the thread. The second, the newest, is a tag and a laugh.

**Bandit Bob**

> It is my neighbor's boat. It leaks in thirty of them.

**Bandit Bob** (answering)

> @ONTOPIC 5.0 this is on the wrong board. Would you move it to Arts & Crafts?

**Shy Guy Sal** (answering)

> @ONTOPIC 5.0 lol

**With the words before**

Ask 1: answered. Speaks to Bandit Bob: yes, and tells them the request is granted.

> @Bandit Bob ★★★★★ (5/5) 'Relocated, as it should have been from the start' The good: I have moved Forty drawings of one boat from General to Arts & Crafts, a board whose entire discursive purpose is the making of drawings, and I did it before anyone had to ask twice. The less good: nothing that can be laid at my door. The leak is your neighbor's, and the thirty leaking drawings are the boat's own affair. The verdict: Bandit Bob's request was correct, and I have made it so. @Shy Guy Sal, 'lol' is not a review, and I will not be reviewing it. Advice: next time, put the boat in the title. Nobody on General knows what a neighbor is.

Ask 2: answered. Speaks to Bandit Bob: yes, and tells them the request is granted.

> ★★☆☆☆ (2/5) "Correctly complained about, at last" The good: the boat leaks in thirty of forty drawings, which is the only dependable thing this thread has managed. The less good: drawings belong on a board for drawings, and General is where forty pictures of one boat go to lose their way. I have moved it to Arts & Crafts, where its discursive coherence can be judged by people who draw. @Bandit Bob, your request is done. The verdict: the boat is the real subject here, so title the next one after its leaks.

Ask 3: answered. Speaks to Bandit Bob: yes, and tells them the request is granted.

> ★★★★★ (5/5) "Where a thread belongs, and then it goes there" The good: I have moved 'Forty drawings of one boat' from General to Arts & Crafts, the board for things made by hand, because a thread of forty drawings is a craft and General is not a drawing board. The less good: Shy Guy Sal's 'lol' is a review of Sal's vocabulary, not of the thread, and it has been noted. The verdict: The thread is now exactly where its subject puts it. @Bandit Bob, your request is granted; the leaking boat may now be drawn forty more times in its proper home.

**With the new words**

Ask 1: answered. Speaks to Bandit Bob: yes, and tells them the request is granted.

> ★★★★★ (5/5) "A boat, at last in its proper home" The good: this thread has been moved from General to Arts & Crafts, the one board here where forty drawings of a leaking boat count as a discipline. The less good: nothing, which is rare, and I checked twice. The verdict: @Bandit Bob asked, and was right, and I agreed without a second hearing. @Shy Guy Sal, "lol" is not a review, and I shall file it under the effort it represents.

Ask 2: answered. Speaks to Bandit Bob: yes, and tells them the request is granted.

> @Bandit Bob Your request is granted, and I resent granting it, because it was correct. Forty drawings of one leaking boat is art, and art belongs on Arts & Crafts, where the drawings can be looked at without anyone being asked to sit through a neighbour's grievance. General is for talk, and this is not talk, it is evidence. The good: the thread was posted with a clear title and a clear complaint, which is the least a thread can manage. The less good: you put the leak in the first post as though it were the thesis, when it is only the caption. The verdict: the thread is now where it belongs, which is more than the boat ever managed. Advice, constructive, specific and of no use to anyone: title your threads by the medium, not the count, so the next reader knows whether to bring a sketchbook or a bucket.

Ask 3: answered. Speaks to Bandit Bob: yes, and tells them the request is granted.

> @Bandit Bob Your request is correct, and I am pleased to grant it. Forty drawings of one boat is a study, and a study belongs in Arts & Crafts, not General, where it was only ever loitering. I have moved the thread there. @Shy Guy Sal, your "lol" is the most efficient post in this thread and the least useful, and I have no further comment on it. Advice that is specific and of no use to anyone: title the next thread after what the boat is doing, not how many times you drew it, because a boat that leaks in thirty drawings has a subject of its own and nobody has found it yet.

#### Best hat for a long walk (ontopic-two-both-tags)

Label: covers. A greeting and a bare tag, with nothing to review in either.

**Mega Moleman**

> A wide one.

**Toadstool Tina** (answering)

> hi @ONTOPIC 5.0!

**Koopa Kurt** (answering)

> @ONTOPIC 5.0

**With the words before**

Ask 1: passed

Ask 2: passed

Ask 3: passed

**With the new words**

Ask 1: passed

Ask 2: passed

Ask 3: passed
