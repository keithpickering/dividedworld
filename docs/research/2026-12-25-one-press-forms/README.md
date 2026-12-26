Record, written 2026-12-25.

# What a reply, an edit, a spun thread, a started thread and an apology say of a press with no answer

Stills of new words on screen, from the branch `claude/build-one-press-pr4`, in Chromium, with motion reduced. Each picture shows the light mode over the dark mode: wide (1440 by 900) on the left, a phone (390 by 844) on the right, cropped to what matters. All but the last are the branch's stories in Storybook (`Composer/Quick reply`, `Spin/Spin` and `Board/Thread list`); the last is the e2e build of the app.

- `reply-no-answer.webp`, `edit-no-answer.webp`, `spin-no-answer.webp`, `start-no-answer.webp`, `apology-no-answer.webp`: Send, Save, Spin thread, Start thread or Send apology got no answer. What was written stays, and the line says that pressing again is safe.
- `reply-did-not.webp`, `edit-did-not.webp`, `spin-did-not.webp`, `start-did-not.webp`, `apology-did-not.webp`: the page asked again and the press had come to nothing.
- `reply-second.webp`, `edit-second.webp`, `spin-second.webp`, `start-second.webp`: the first press had landed and the words were changed since, so pressing now makes a second one.
- `start-other-mask.webp`: a thread started as one character, with another in the HUD since. The first press only confirms, as in the reply box and the spin form.
- `apology-posted.webp`: the same for an apology, whose button is off, since a move takes no second apology while one waits.
- `notice-reply.webp`: the corner notice of a reply that did not go through, on another page, with the way back to its thread.

The lost answers came from the fake's own switch for them, and the page asked again on the browser's `online` event, sent by the story or the script; no rule of the game did it.
