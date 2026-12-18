# Amendments

01 tools/flags.acceptance.test.ts (Task 5): the owner's answer on #1930 (2026-12-18, "Yeah go ahead and fix the reader") is that the web reader stays dark whatever the build's NODE_ENV says. Vite sets PROD from NODE_ENV, so `PROD === true` let a production-mode build with NODE_ENV=development read dev and light every flag. `whereOf` is now dev exactly when there is no env or MODE is `development`, `test` or `e2e`, and deployed otherwise, `{ PROD: false, MODE: 'production' }` included. Only the `whereOf` case changes.
