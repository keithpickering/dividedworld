# Amendments
01 engine/ui/data/preferences-cues.acceptance.test.tsx (Task 2): the engine may not import an instance (check-engine-boundary); the test takes the engine's testInstance from engine/ui/test-world.tsx instead, and asserts nothing else differently.
02 e2e/cues-followed.acceptance.spec.ts (Task 6): It's Curtains is scrolled to the window's top; centered, Below the Fold's bar above it is wholly in view too, and the design's topmost-first rule rightly shows that cue first.
