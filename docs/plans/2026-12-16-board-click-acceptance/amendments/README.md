# Amendments

01 engine/ui/router.move-start.acceptance.test.tsx (Task 1): `tools/check-web-reads.mjs` fails the build on an uncalled `.from` whose receiver is not a plain name it has an allowance for, and thirteen cases read `told[n]!.from`; they now read it through one helper, `fromOf(told[n]!)`, whose `s.from` has an allowance. No case's meaning changes.
