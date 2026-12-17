# Amendments

01 engine/ui/cards/facts.acceptance.test.ts (Task 1): the type row's two "no kinds" cases passed `undefined` to `valueOf`'s `k` parameter, whose default is Divided World's kinds, so `cardFacts` was always given kinds and no build could return "Cast" or "Set". Those two cases call `cardFacts` with no kinds argument; what they expect is unchanged.
