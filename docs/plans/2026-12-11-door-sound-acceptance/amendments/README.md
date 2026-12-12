# Amendments

01 engine/ui/audio/sound.door-sound.acceptance.test.tsx (Task 1): the caption-levels plan (`docs/plans/2026-12-11-caption-levels-plan.md`, Task 2) makes `SoundSlot.captionKind` and `SoundPreference.captions` required, so the test's two slot literals gain `captionKind: 'important'` and its `pref` gains `captions: 'important'` (the default level, which shows them). No case's meaning changes.
02 engine/ui/front-door/FrontDoor.door-sound.acceptance.test.tsx (Task 2): likewise, the test's two slot literals gain `captionKind: 'important'`, which the now-required field asks for. No case's meaning changes.
