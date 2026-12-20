# Amendments

A test found wrong is an amendment, `amendments/<NN>-<test file's base name>`, with a line here:
`<NN> <target> (Task <n>): <reason>`.

01 instances/divided-world/ui/adflock/ads.acceptance.test.ts (Task 10): the lift makes `ADS` the fourteen (Task 10's spec), so Task 3's case that `dealt('dev')` is `ADS` less its `wigglers` placeholder, then `TOY_ADS`, can no longer hold: the placeholder is gone from `ADS` and the toy ads are in it. The case now reads that `dealt('dev')` is `ADS`, fourteen ads, ending with `TOY_ADS`, which is what the lit deal was. Nothing else in the file changes.
