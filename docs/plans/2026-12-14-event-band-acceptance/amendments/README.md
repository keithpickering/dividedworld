# Amendments

01 engine/ui/thread/event-timeline.acceptance.test.ts (Task 2): the glass entrances plan adds the moves unroll and pop
02 engine/ui/thread/event.acceptance.test.ts (Task 1): the card's old class is named `was`, as the Act's payload names it, not `from`: tools/check-web-reads.mjs reads any `.from` in engine/ui/ as a Supabase table read it cannot name, and fails the build on the laid test's `got?.from`
03 engine/ui/thread/EventFace.acceptance.test.tsx (Task 4): the card's old class is named `was`, as in amendment 02
