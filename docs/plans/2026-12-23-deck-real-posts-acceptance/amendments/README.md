# Amendments

A test found wrong is an amendment, `amendments/<NN>-<test file's base name>`, with a line here:
`<NN> <target> (Task <n>): <reason>`.

01 instances/divided-world/ui/deck/deck-real.acceptance.test.tsx (Task 1): the owner's answer on #2447 (2026-12-23) is one account for each author. With all five on `world.others`, a take signed in as one showed Edit on the others' posts and listed all five in the mask picker, which says one player holds them. `DeckWorld.authors` no longer requires `account` to be `world.others`, only that it holds the character; a case is added for `world.json`: the five accounts differ from each other, from `others` and from the seats', and each holds its author alone, which is what the board offers Edit and the mask picker lists by. The two as drawn are outside this task's boundary, so `deck-seat.test.tsx` holds them: signed in as one author, no other author's post offers Edit and the picker lists that author alone. The sample's authors may stay with `others`, as the 2026-12-21 pack's test holds them to.
