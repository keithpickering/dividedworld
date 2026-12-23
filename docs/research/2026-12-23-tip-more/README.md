# A folded cover's tip at "+N", and a finished effect's tip last

Record, written 2026-12-23.

One post on the front door at a phone's width (390 pixels), for issues #2431 and #2441.

![The tips on a phone, before and after](tips-at-more.webp)

Each picture is taken three and a half seconds after the page is drawn. "Before" is main at 2ad86f56; "after" is that
commit with the fix. The posts are the stories `e2e-tip-pile--pile` and `e2e-tip-pile--aired`
(`e2e/tip-pile.board.stories.tsx`), and `e2e/tip-order.spec.ts` holds both.

- **Graffiti, It's Curtains and Tune It Out.** The set's mark is folded into "+1". Before, the reader got no tip until
  the set was open. After, "Change the channel!" stands at "+1", over the set.
- **Graffiti, then a Hot Box its author aired out.** Before, the tip was "Part the smoke!" on a post with no smoke. After,
  the wall's tip is first.
