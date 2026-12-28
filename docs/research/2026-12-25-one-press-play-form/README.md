Record, written 2026-12-25.

# What the play form and its notices say of a play with no answer

Stills of new words on screen, taken from the e2e build of the branch `claude/build-one-press-pr3` at commit 25be721d, in Chromium, with motion reduced. Each picture shows the light and the dark mode, one over the other: wide (1440 by 900) on the left, a phone (390 by 844) on the right, both cropped to what matters. The form is a glass surface, so it looks much the same in the two modes.

- `form-no-answer.webp`: a play got no answer and the form is still open: "No answer came back for your Stick Around. What you filled in is kept. Playing it again is safe: it won't go through twice."
- `form-no-answer-whoops.webp`: the same for Whoops!, whose own name ends the sentence.
- `form-back.webp`: that form closed and opened again: "What you filled in last time is back. Playing it again is safe: it won't go through twice."
- `form-second-whoops.webp`: the older press had landed and the words were changed since: "That play landed, so playing this makes a second one."
- `form-second.webp`: the same on a card a post carries once, so no second one can be made: "Your Stick Around went through. What you filled in is kept.", with "This post already carries that card." and Play off.
- `form-back-second.webp`: a form left while it asked after an older press that had landed, and opened again on its changed words: "What you filled in last time is back." and "That play landed, so playing this makes a second one."
- `form-did-not.webp`: the press came to nothing with the form open: "Your Stick Around didn't go through. What you filled in is kept."
- `notice-unanswered.webp`, `notice-went-through.webp`, `notice-did-not.webp`: the corner notices for a form that was left.
- `notice-went-through-kept.webp`: the notice of the form in `form-back-second.webp`, before it is opened again: "Your Whoops! went through" with "What you filled in is kept."
- `present-no-answer.webp`: the author's open of a present got no answer: "No answer came back, and the box is still shut. Press Open to try again."

The lost answers were given by the script that took the pictures, through the fake's own switch for them, not by a rule of the game. The script also held a play's answer until the form was closed, sent the browser's `online` event so the page asked what came of a press, gave the demo player cards and Aura, closed the card tips, and for the present seeded the thread and the gift and signed in as its author.
