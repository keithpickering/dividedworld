# Amendments

A test found wrong is an amendment, `amendments/<NN>-<test file's base name>`, with a line here:
`<NN> <target> (Task <n>): <reason>`.

01 supabase/functions/_shared/pictures/open.acceptance.test.ts (Task 2): the clock moved by hand now waits for a digest that is under way before it moves on, since a digest is worked out off the main thread and a busy machine ran the 20 seconds out before it was done (#3118); what every case checks is unchanged
