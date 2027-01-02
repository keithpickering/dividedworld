# dividedworld

**Divided World** (dw.gripe) is a kayfabe forum game: a message board where each person plays several masked
characters with hidden classes, everything anyone does is a public Act, and an arbitrary machine, The System, runs the
board. It is built on **KayfaBB**, an open-source engine that lives here until it is first published.

The engine's core loop is built (`docs/plans/2026-10-28-core-loop-engine-plan.md`), and the screens are being built
(`docs/plans/2026-10-29-screens-web-plan.md`). Where things stand:

- `spec.md`: the MVP specification the owner wrote with Gemini, read as input, not as the plan.
- `docs/plans/2026-10-28-kit-step-1-design.md`: the premise, nouns, stack and method decided from it, and what the spec
  review left for the design sessions ahead.
- `CLAUDE.md`: the working rules every session follows.
- `engine/`: KayfaBB's rules as pure TypeScript (`engine/rules/`: the instance interface, votes, the settlement, the
  actions and cards) and its BBCode parser (`engine/bbcode/`). It never imports an instance.
- `instances/divided-world/`: Divided World's classes, cards, reactions, settings and words, plugged into the engine.
- `supabase/migrations/`: the schema, its policies and its SQL functions, in plain SQL.
- `supabase/functions/`: the Edge Functions (`act`, `account`, `settle`, `seed`), the one place that imports both the
  engine and an instance.
- `engine/ui/`: KayfaBB's screens in React; `instances/divided-world/ui/`: Divided World's theme and words for them;
  `web/`: the Vite app where the two meet (`npm run dev:web`, `npm run storybook`, and `npm run test:e2e` for the
  keyboard flows in `e2e/`, which need a browser).
- `npm run build`: the guard chain (`tools/build.mjs`), which CI runs on every ready pull request.
- `npm run test:sql`: the migrations replayed into a scratch database on a local Postgres, with the assertion files and
  end-to-end tests in `supabase/tests/` (`tools/test-sql.mjs`; it refuses any database but localhost). Every file's
  sessions load pg-safeupdate, as a deployed instance's client sessions do, so the local Postgres needs it:
  `scripts/install-safeupdate.sh` builds it from its pinned commit for each server under `/usr/lib/postgresql/*`
  (`scripts/setup-container.sh` runs it, and a web session's start hook runs it when it is missing).
- `tools/export-instance.mjs` and `tools/import-instance.mjs`: an instance's every table, private ones included, out to
  a directory and back into a fresh instance.

## Rehearsing The System

A rehearsal runs the real schema and the real scheduled jobs on a Postgres of its own, on a fake clock, through a
scenario's days, with filler players acting as people would (`docs/plans/2026-11-11-system-rehearsal-design.md`). It
needs Linux, the Postgres binaries under `/usr/lib/postgresql/*`, libfaketime (`apt-get install -y postgresql
faketime`) and pg-safeupdate (`scripts/install-safeupdate.sh`), which its connection loads once the migrations are in.
It touches no deployed database.

    npm run rehearse -- small-circle-reign --stub --days 2

- `--stub` makes no model call and costs nothing; the build and CI use it. Without a mode flag the run is `record`: it
  replays any answer already in the cassette (`rehearsals/<scenario>/cassette`) and makes live, paid calls for the
  rest. `--offline` replays only; `--fresh` ignores the cassette.
- The cap (`--cap DOLLARS`, default the scenario's `costCapDollars`) counts live calls only, never a replayed one, and
  a run passes it by at most one job.
- Other flags: `--days N`, `--seed N`, `--profile playtest`, `--keep` (leave the cluster running, with the commands to
  reach it), and any scenario field as `--players 6` or, for a range, `--postsPerDay 1-3`.
- `--strong <model>`: the strong tier's model for this run, one the Anthropic price table lists
  (`supabase/functions/_shared/models/prices.ts`); left out, the instance's. The report and `log.json` name it.
- `--steady <model>` and `--light <model>`: the same for the steady and light tiers.
- The report (`report.html`, with `log.json`) is written under `rehearsals/`, which git ignores; the command prints its
  path. `npm run test:rehearse` runs the tests that need Postgres and libfaketime.
- A live run needs an Anthropic key in `ANTHROPIC_API_KEY`, passed from a variable rather than typed out, so the key
  never lands in a chat, a command line, the shell's history or a file (`tools/rehearse/key.ts`). In a cloud session
  whose environment holds the key as `DIVIDED_ANTHROPIC_KEY` (a session started after the variable was added):

  ```bash
  ANTHROPIC_API_KEY="$DIVIDED_ANTHROPIC_KEY" npm run rehearse -- season-opening --cap 5
  ```

  A cloud session's network proxy will not hold a credential for Anthropic's own API, so the key has to come from the
  environment. With no key set, a live run sends a placeholder, which only a proxy holding the key can replace. `--stub`
  and `--offline` never read the key.

`npm run meetings` checks and tries the staff meeting's own prompts and setups on saved meetings, with the same key, the
same `--stub` and `--offline`, and no database:

- `npm run meetings -- check` holds four saved meetings and six chatter posts with the old prompts and the new, at most $5
  a run, and writes `check.html` under `rehearsals/meetings/<stamp>`.
- `npm run meetings -- trial` holds every saved meeting by every setup, three times each, at most $40 ever, and resumes
  when run again. The owner picks blind between models; the old prompts and the new are compared in the counts alone. Its cassette and spend are in `rehearsals/meetings/trial`, and its pages,
  `judge.html` among them, in a stamped directory there. `--cap DOLLARS` only lowers the cap. It was held once,
  beside setups since removed (`docs/research/2026-12-28-meeting-trial/README.md`), and the prompts have changed since:
  running it would pay again.
- `npm run meetings -- score <dir> "<picks>"` scores the line copied from a `judge.html` and writes `reading.html` beside it.

`npm run passes -- --run <name>` asks each persona that may pass the summonses written for it, three times each, with the
key in `DIVIDED_ANTHROPIC_KEY` and no other, at most $1 over every run together (`rehearsals/passes/spend.jsonl`).
`--stub` prints what a run could cost, and `--record <run>[,<run2>] --out <file>` writes the record from finished runs.

## Deploying Divided World

This is the first deploy of dw.gripe, from nothing: a Supabase project for the database, Auth, Storage, Realtime, the
Edge Functions and the schedules; a Netlify site for the web app; and Resend for the emails, those that carry a code
going through Supabase Auth's custom SMTP. It assumes a Pro plan on Supabase and on Netlify, a Resend account and a
Cloudflare account (for its free Turnstile). Every step is the owner's to run, except what `CLAUDE.md` lets a session do
on a new project that holds no season yet ("Preparing a new project", under "A standing permission is written down, or it is only
remembered").

Before the first step, read the known problems at the end of this section.

KayfaBB takes Supabase's publishable and secret keys (`sb_publishable_…`, `sb_secret_…`) and no legacy JWT key
anywhere: a function, the web app and the export tools each refuse a key in the legacy shape, naming the key to use
instead (`docs/plans/2026-11-02-api-keys-design.md`).

### What you need on your own machine

- Node 22.18 or later, since the tools import TypeScript files as they are, and this repository, with `npm ci` run in it. Run `npm run build` once; it should end green.
- The Supabase CLI. `npx supabase` runs it without installing anything; the steps below write `supabase` for short.
- `psql`, which `tools/sweep-avatars.mjs`, `tools/export-instance.mjs` and `tools/import-instance.mjs` call.
- Access to dw.gripe's DNS.

### 1. Resend: a sending domain

1. In Resend, add the domain `dw.gripe` (or a subdomain such as `mail.dw.gripe`, if you would rather keep the root's
   mail records clear). Add the DNS records Resend lists (the DKIM `TXT`, and the `MX` and SPF `TXT` on its `send`
   subdomain) wherever dw.gripe's DNS lives, and wait until Resend shows the domain as verified.
2. Create an API key with **Sending access** only, restricted to that domain. It is the SMTP password in step 4. Keep
   it in your password manager; nothing in this repository stores it.

### 2. Supabase: the project

1. Create a project in your Pro organization, at the **Micro** compute size (1 GB of memory) or larger. Do not run the
   board on Nano, the free plan's size: its half gigabyte is too small, and the server lives in swap. Choose the region
   nearest the players, and a strong database password, which goes in your password manager. Leave Postgres's own memory
   settings, `shared_buffers` among them, as Supabase sets them for the size.
2. Note the project's ref (the `<ref>` in `https://<ref>.supabase.co`).
3. Under **Project Settings > API Keys**, note the `default` publishable key and the `default` secret key. Then
   create a second secret key named `kayfabb_jobs`: the scheduled jobs and the seed call the functions with it, and
   `settle`, `meet` and `seed` accept no other key, so it can be rotated or revoked without touching the key the
   functions reach the database with. Both secret keys go only where these steps say. No legacy key is used anywhere.
4. Stay on the `<ref>.supabase.co` address. A custom Supabase domain would be refused by the site's
   Content-Security-Policy, which allows `https://*.supabase.co` and `wss://*.supabase.co` alone (`netlify.toml`, kept
   equal to `web/headers.ts`); adding one means changing both in a pull request first.
5. **The Data API's pool.** PostgREST, which answers every read, keeps a pool of database connections, and a page's
   query plan is kept on the connection that made it. A plan is only used again if the same connection is used again, so
   the pool is kept small and its connections are kept alive. Each connection holds about 65 MB once it has served every
   kind of page, and about 45 MB after the pages a first visit reads. Planning needs no more than that at its peak.
   Divided World declares a pool of 2 and an idle time of 60 seconds in `instances/divided-world/data-api.json`, and the
   release (step 9) sets the project to that every night, writing only when the deployed value differs, so a night with
   nothing to change does not restart the API's pool. Nothing is set by hand. Keep the pool at 2 on Micro, where it
   comes to about 130 MB. To choose a pool on a larger compute size, multiply it by 65 MB and keep the result inside the
   memory Postgres leaves free; with room to spare, declare a bigger `pool`, or `null` for Supabase's automatic pool. A
   self-hosted Supabase has no management API for this: set PostgREST's `db-pool` and `db-pool-max-idletime` to the same
   two values instead. `tools/check-data-api.mjs` is the tool the release runs, and
   `docs/plans/2026-11-15-warm-reads-design.md` has the reasoning.

   The two figures are the private memory of one Postgres 17 connection as Linux counts it (`RssAnon` in
   `/proc/<pid>/status`), measured on a local database on 2026-12-30 with about 9,000 Acts and pages that hold a poll, a
   spin and card plays. Postgres's own count (`pg_backend_memory_contexts`) says 47 MB where Linux says 65, so do not size
   a pool from it. `docs/plans/2026-12-30-database-memory-design.md` has the measurements.

   The setting `warmConnections` in `instances/divided-world/settings.ts` is how many of the pool's connections the
   `kayfabb-warm-reads` job keeps ready, with their plans made, so the first page after a quiet spell is quick
   (`docs/plans/2026-12-28-first-arrival-design.md`, section 4). It is changed together with `pool`, and 0 is off. With
   `pool` `null` or above 10 it takes a number of its own, from 0 to 10. Divided World's tests hold it at 2 and equal
   to `pool` (`instances/divided-world/warm-connections.acceptance.test.ts`), so a change to either number changes that
   test too, by an amendment. A new project gets the 2 from its first seed, which is right for Micro. The `0` set by hand on
   the test project on 2026-12-30, because Nano has no room for it, stays there and is not carried over.

### 3. Supabase: the schema

From the repository's root:

```bash
supabase login
```

```bash
supabase link --project-ref <ref>
```

```bash
supabase db push
```

`db push` applies every file in `supabase/migrations/` in order. They create the extensions they need (`pg_cron`,
`pg_net`, `pgcrypto`), the tables, policies and functions, the Realtime policies, and the `avatars` bucket. A fresh
project holds no avatar from before `0025_avatars.sql`, so the bucket is public from the start (issue #20).

Then compare the repository's migrations with the project's ("A test that builds its own subject cannot tell you the
subject is missing"):

```bash
supabase migration list
```

Every row should show the same version under Local and Remote. Run it again after every later deploy. From this
first push on, a migration a database holds is never edited in place; a change is a new migration.

**Do not run `supabase config push`.** `supabase/config.toml` holds the Auth settings the code relies on, but not
yet SMTP or token lifetimes, and a push writes the CLI's default over every setting the file leaves out, which would
switch the Resend SMTP off. It would also send the CAPTCHA's secret as the file spells it, unless
`SUPABASE_AUTH_CAPTCHA_SECRET` is set. Step 4 sets Auth in the dashboard instead, to the values the file holds.

### 4. Supabase: Auth and email

In the dashboard, under **Authentication**:

1. **URL Configuration**: Site URL `https://dw.gripe`, no extra redirect URLs.
2. **Sign In / Providers > Email**: email enabled, **Confirm email** on, password sign-in irrelevant (every login's
   password is kept empty by `0012_passwordless.sql`), **Email OTP Expiration** `3600` seconds and **Email OTP
   Length** `6`. Leave new sign-ups allowed: the `account` function asks Auth to make a login only for an application
   (Sign in never makes one), a login alone opens nothing, and an account opens only through the database's
   `open_account()`, as the instance's `registrationMode` allows (step 8).
3. **Emails > SMTP Settings**: enable custom SMTP with host `smtp.resend.com`, port `465`, username `resend`, the
   Resend API key from step 1 as the password, the sender `noreply@dw.gripe` (on the domain you verified) and the
   sender name `Divided World`.
4. **Emails > Templates**: set **Magic Link** to the subject `Your Divided World sign-in code` and the body of
   `supabase/templates/sign-in.html`, and **Confirm signup**, the email an application gets, to the subject
   `Your application to Divided World` and the body of `supabase/templates/sign-up.html`. Both must keep
   `{{ .Token }}`: the `account` function signs in with the code.
   In the browser that asked for the code, within the hour, the page the button opens uses the link by itself; anywhere
   else it asks for one press. The button's link must keep `{{ .RedirectTo }}` and `{{ .TokenHash }}`: the page opens with
   the hash, and the player's `next` rides on the redirect. Paste the files again whenever they change. Auth takes a
   redirect only on its Site URL or its allow list, and otherwise puts the Site URL in the link, so **Authentication > URL
   Configuration > Site URL** must be the instance's own site (scheme, host and port).
5. **Attack Protection**: turn the CAPTCHA on, with Cloudflare Turnstile as the provider. In Cloudflare, make a
   Turnstile widget for `dw.gripe` and paste its **secret key** here. Its site key is used nowhere: no page shows a
   CAPTCHA. The `account` function asks for codes with the secret key, which Auth's CAPTCHA does not check, and
   everyone else who asks Auth directly is refused alike. Without this, anyone holding the site's public key can ask Auth
   whether an address has a login (issue #3).
6. **Rate Limits**: set these to the values under `[auth.rate_limit]` in `supabase/config.toml`: 30 sign-ups and
   sign-ins, 30 token verifications and 150 token refreshes, each in 5 minutes for one IP. Leave the least time between
   two emails to one address at 60 seconds.

   **Emails sent an hour** is the one to choose for the opening. It covers the whole project, and every application and
   every sign-in by an address with a login sends one (the two emails the `account` function sends itself, step 5, are not
   counted). When it is spent, no one gets a code until the hour turns over, the page does not say so, and a few
   people asking for codes they never use can spend it (issue #2278). The file holds 300, chosen for Divided World's
   launch on a Resend plan with no daily limit. Before opening registration, set it above the busiest hour you expect
   and inside what your Resend plan sends in a day, and write the number you chose into `supabase/config.toml` in a
   pull request.

Register from the site once it is up (step 8) and check that the email arrives from your domain.

### 5. Supabase: the Edge Functions

The functions are the directories under `supabase/functions/` other than `_shared`, each listed in
`supabase/config.toml`. Supabase gives each of them
`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEYS` and `SUPABASE_SECRET_KEYS` itself, every key of each kind by its name; the
functions take the ones named `default`, and the secret key named `kayfabb_jobs` as the only key the scheduled calls
may carry (`supabase/functions/_shared/serve.ts`). A function with no `default` key of either kind stops and says
which key to make; `settle`, `meet` and `seed` with no `kayfabb_jobs` key answer every call 401, naming it. Set the
rest as secrets, under **Edge Functions > Secrets** or with the CLI:

- `ANTHROPIC_API_KEY`: the model provider's key for The System. It is read only while the instance's `systemEnabled`
  setting is on, which Divided World ships on (the launch design, `docs/plans/2026-11-13-launch-design.md`, section 5).
- `RESEND_API_KEY`: the Resend key from step 1, or a second one like it. The functions send their own mail with it: the
  moderation emails, the admins' alerts, and the two emails sent in place of a code: to a variant of a known address,
  and to an address that asks to sign in and has no account, which says how to apply. The codes do not use it; they go
  through Auth's SMTP (step 4), so codes can arrive while this mail fails.
- `MAIL_FROM`: the sender of that mail, on the domain you verified, such as `Divided World <noreply@dw.gripe>`. With
  either of the two unset, no such mail is sent.
- `KAYFABB_PROFILE`: `playtest` for the playtest's three-week season and seven-day Turn cooldown; leave it unset for
  the full game's numbers. Any other value is refused (`supabase/functions/_shared/instance.ts`). The release seeds
  with a GitHub variable of the same name (step 9), and the two must match: both unset for the full game.
- `SYSTEM_COMPLETIONS_URL`: the base address of the old voice's server (below), such as `https://old-voice.example.org`,
  without `/v1/completions`, which the code adds (`supabase/functions/_shared/models/completions.ts`). Without it,
  every old-voice call fails: You Were Saying? refunds each cast after three tries, and an old-voice Mod Bot's posts
  and filings fail as any failed model call does. An instance with no server sets its `oldVoice` setting to `false` instead, which takes the card off
  sale.
- `SYSTEM_COMPLETIONS_KEY`: the bearer key the server checks. Optional to the code, but a server on the public internet
  should have one.
- `SYSTEM_COMPLETIONS_MODEL`: the model name the server expects in a request. llama.cpp ignores it; vLLM needs the name
  it serves. Leave it unset for llama.cpp.
- `DOOR_IP_SECRET`: optional. The key the sign-in door hashes an IP with, so no raw IP is ever stored
  (`supabase/functions/account/core.ts`). Unset, the key derives from the service's secret key; set, the IP keys stay
  stable when the service key rotates. Changing the key in use resets the hourly per-IP counts and the sign-in network
  keys.

#### Connected accounts: Bluesky / atproto and Discord

A player may connect either one and sign in with it. The emailed code always works beside them. The `connect` function
runs both, and which are offered is the instance's `providers` list (`instances/divided-world/index.ts`). `<site>` below
is the site's own address, `https://dw.gripe` for Divided World, as its mail theme holds it (`site` in
`instances/divided-world/mail/index.ts`).

**Discord** needs an app of the instance's own:

1. At Discord's developer portal, https://discord.com/developers/applications, make an application. It needs no bot.
2. Under **OAuth2**, add the redirect `<site>/connect`, exactly. The only scope asked for is `identify`.
3. Save its client ID and client secret as the function secrets `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`. They
   apply at once, with no deploy. Without both, Discord's button answers "Signing in with Discord is not working right
   now. Use your email." and everything else works.

**Bluesky / atproto** needs the site's final address and nothing else: no account, no secret. The app is known by a file
the build writes at `<site>/oauth-client-metadata.json`, and that address is its id. Changing the address later changes
the app's id (and needs the new redirect in Discord's app too). Players keep their connections, since an account's DID
does not change.

**Turning one off:**

- Discord, at once: delete either secret. Its button stays and says it is not working.
- Either one, with its button gone: take it out of `providers` and release. People already connected still see
  Disconnect in Settings while the list holds another provider; with the list empty, Settings shows no Connected
  accounts at all. Their email code always works.

**Moving to a new project**: give the new one the same `DOOR_IP_SECRET` if the admins' flag about a Discord or Bluesky
account moving between accounts here is to keep working for imported connections. It helps those made while it was set: the
key is otherwise made from the project's own secret key, and setting it later does not change what is already kept. A
fingerprint made with another key matches nothing on the new project. That loses those flags and nothing else: the
connections still sign in.

#### The old voice's server

The old voice is a 2019–2021 base model on raw completion, run on a server of the instance's own
(`docs/plans/2026-10-30-the-system-design.md`, section 6): GPT-2 XL under llama.cpp's `llama-server` is what Divided
World runs. It needs no GPU. A VPS with 3 vCPUs and 4 GB of memory writes a 200-token tail in well under a minute, and
the tail is written in the background, so speed matters little. On Ubuntu 24.04, as root:

1. Point a hostname at the server (an `A` record), and open only SSH and the web:
   `ufw allow OpenSSH && ufw allow 80,443/tcp && ufw --force enable`. Add 2 GB of swap: converting the model briefly
   needs more than 4 GB of memory.
2. Build the server: install `build-essential cmake git libcurl4-openssl-dev python3-venv python3-pip`, clone
   `https://github.com/ggml-org/llama.cpp` into `/opt/llama`, and build the `llama-server` target with CMake.
3. Fetch `openai-community/gpt2-xl` from Hugging Face (its `*.json`, `*.txt` and `model.safetensors`) and convert it
   with llama.cpp's `convert_hf_to_gguf.py` and `--outtype q8_0`, in a virtual environment holding the converter's
   requirements. The result is about 1.7 GB. If the converter stops with `Can not map tensor 'h.0.attn.bias'`, its
   `conversion/gpt2.py` passes on the tensors its comment says to skip: delete the
   `yield from super().modify_tensors(data_torch, name, bid)` line under `if name.endswith((".attn.bias",
   ".attn.masked_bias")):`, so that branch only returns, and convert again.
4. Make a key without showing it, into a file only root reads:
   `(umask 077; printf 'LLAMA_API_KEY=%s\n' "$(openssl rand -hex 32)" > /etc/llama-server.env)`. `llama-server` reads
   `LLAMA_API_KEY` from its environment.
5. Run it as a systemd service, as an unprivileged user, with `EnvironmentFile=/etc/llama-server.env` and
   `llama-server -m <the .gguf> --host 127.0.0.1 --port 8080 -c 1024 -t 3 -np 1`. GPT-2's window is 1,024 tokens, so
   `-c 1024` is its whole context.
6. Put Caddy in front for HTTPS, serving only `/v1/completions` from `127.0.0.1:8080` and a 404 for every other path.
   Caddy fetches the certificate itself once the hostname resolves.
7. Check it: a `POST` to `https://<host>/v1/completions` with the key as a bearer token and a short prompt answers with
   a `text`, and one without the key answers 401.
8. Set `SYSTEM_COMPLETIONS_URL` and `SYSTEM_COMPLETIONS_KEY` as above, copying the key from `/etc/llama-server.env`
   straight into the dashboard. A cast of You Were Saying? then shows a call in `model_calls` with the outcome `ok`.

You Were Saying? sends llama.cpp's own sampling fields (`top_k`, `min_p`, `repeat_penalty`, `repeat_last_n`,
`ignore_eos`, and `logit_bias` by token id), so its server is `llama-server`; another server would need the request
shaped for it (`docs/plans/2026-11-13-you-were-saying-voice-design.md`, sections 5 and 7).

Seven instance settings beside `oldVoice` say what the server's model can take and how a card writes with it, with
Divided World's defaults in `instances/divided-world/settings.ts` (`docs/plans/2026-11-12-old-voice-window-design.md`
and `docs/plans/2026-12-24-old-voice-pieces-design.md`):

- `oldVoiceWindow` (1024): the model's context window in tokens, prompt and output together. Every old-voice prompt
  is fitted to it, and one that still cannot fit is refused before it is sent.
- `oldVoiceTokenizer` (`gpt2`): the counter the prompts are measured with (`engine/system/tokens.ts`). `gpt2` is exact
  for GPT-2, GPT-Neo and GPT-J; `bytes` counts one token for each byte, a safe bound for any other model.
- `oldVoicePromptFloor` (256): the least prompt a play leaves room for, so the most a card that writes may buy is the
  window less this floor. A floor at or above the window leaves plays one token long, so keep it below.
- `cardWriteFullShare` (0.9) and `cardWriteTopUps` (3): a call that returns less than this share of the tokens it asked
  for was ended by the model itself, and the tail goes on in a new paragraph, at most this many times. The tail is finished once it
  holds this share of the length bought, so a lower share also makes shorter tails, and 0 ends one at its first piece.
- `cardWritePieceTokens` (75): how many tokens one call asks for, from 16 to 256. A tail is written and shown in pieces
  of this size. May be left out, for 75.
- `cardWriteQuietSeconds` (300): how long a tail may go with no new words before it ends, from 60 to 3600. One with
  words keeps them; one with none is refunded. May be left out, for 300.

The window and the tokenizer change with the model: an instance that swaps GPT-2 XL for another model sets both, and
the server's own context (`-c` above) to match.

Then deploy them all:

```bash
supabase functions deploy --use-api
```

The deploy reads `verify_jwt = false` for each function from `supabase/config.toml`: the platform's JWT check takes
the legacy keys only, so every function checks its caller in its own code. In the dashboard, each function's
**Details** should show **Enforce JWT verification** off.

`pictures` describes the pictures in posts for the staff and for screen readers, while `systemEnabled` is on. It opens
the `https` addresses players post and sends each picture to the model provider, within the setting `pictures`: a limit
in dollars for each UTC day, and one on pictures for each character. It refuses number addresses and inside names, but a
public name can point at a private address. **An instance that hosts itself on a home or office network should block its
functions from that network.** On hosted Supabase they do not run inside the project's network.

The functions import the engine and the instance from outside `supabase/functions/` (`engine/`, `instances/`).
Whether the CLI bundles those is one of the checks for the first deploy (issue #5, gathered in #130); if a deploy says
a module is not found, stop there and file what it printed.

### 6. Supabase: the instance and its schedules

1. **Seed the instance.** This writes Divided World's settings, classes, reactions, cards and boards, opens the first
   season, and, through the settings' triggers, schedules the jobs. Run it with the `kayfabb_jobs` secret key in your
   shell's environment, never typed into a file. `read -s` takes it without echoing it or keeping it in the shell's
   history:

   ```bash
   read -rs KAYFABB_JOBS_KEY
   ```

   ```bash
   curl -sS -X POST "https://<ref>.supabase.co/functions/v1/seed" -H "apikey: $KAYFABB_JOBS_KEY"
   ```

   It answers with how many settings, classes, reactions, cards and boards the instance holds. Seeding is safe to run
   again, and the Release workflow runs it every night (step 9). A settings row an admin has changed by hand is marked
   as tuned (`settings.tuned_at`), and the seed keeps it: it only adds the keys the row lacks, at any depth, so a new
   card's numbers still arrive in an economy row whose prices were retuned. A row nobody has tuned gets the code's
   value (the economy row is merged key by key, with the code's numbers winning, so a card the code no longer sells
   keeps its numbers). To hand a tuned row back to the code, clear its mark, and the next seed writes the code's value:

   ```sql
   update settings set tuned_at = null where key = '<key>';
   ```

   The seed answers 200 only when the settings it wrote make the instance whole. A tuned row holding a value the code
   no longer accepts is answered 422, with each problem named. Your tuned values are untouched, since a tuned row is
   only filled, but the rest of that seed has already been written, so the instance stays not whole until you fix
   the row or hand it back. A seed the database refuses outright is a 422 too, and that one writes nothing.
2. **Give the jobs their address and key.** The settlement and the meeting are called by `pg_cron` through `pg_net`
   with two secrets from Vault (`0071_jobs_key.sql`); until both exist those jobs send nothing. In **Integrations >
   Vault**, add `kayfabb_functions_url` with the value `https://<ref>.supabase.co` (no trailing slash), and
   `kayfabb_jobs_key` with the `kayfabb_jobs` secret key, which the jobs send in `apikey`. The Vault screen keeps the
   key out of the SQL editor's history. The next scheduled minute after both exist runs.
3. **Check the schedules.** The admin **Jobs** page (`/admin/jobs`, from the strip's Jobs button or the Admin tab) reads
   all seventeen jobs, each running or stopped since a time: `kayfabb-chatter`, `kayfabb-conceal`, `kayfabb-log-check`, `kayfabb-mail`,
   `kayfabb-meet`, `kayfabb-outbox`, `kayfabb-pictures`, `kayfabb-requests`, `kayfabb-search-rebuild`, `kayfabb-settle`, `kayfabb-staff`, `kayfabb-summons`, `kayfabb-system-tick`, `kayfabb-trade-expiry`,
   `kayfabb-view-counts`, `kayfabb-warm-reads` and `kayfabb-write`. The seed's settings or the migrations schedule them,
   so every one should read running within its grace after the seed, and the two Vault entries of step 2 are what let
   the Edge Function jobs call out and `kayfabb-warm-reads` ping the Data API. The same
   read runs every hour in the **Job health** workflow (`.github/workflows/job-health.yml`, in the `production`
   environment, reading `SUPABASE_DB_URL`): it goes red, and GitHub emails you, when a job has stopped or is missing from
   `cron.job`. It is apart from the Release workflow on purpose, so a stopped job never holds a release; run it once by
   hand under **Actions > Job health > Run workflow** to see it green after a deploy. A `workflow_dispatch` run uses the branch it is dispatched from, so set the `production`
   Environment's deployment-branch rule to allow `main` only (a setting in GitHub that the check cannot see). In the SQL editor,
   `select * from job_status();` is the same read the page and the workflow make, and
   `select jobname, schedule, active from cron.job order by jobname;` lists what is scheduled, with the times in
   `instances/divided-world/settings.ts` (`settlementCron` and the rest).
   `select * from cron.job_run_details order by runid desc limit 10;` shows pg_cron's own record of what it
   started. The engine keeps a week of its own jobs' runs, and each job's latest: `kayfabb-trade-expiry` clears older
   ones a few pages at a time. If it cannot, the database's log has a warning that starts `prune_job_history`.
   `kayfabb-log-check` runs at 09:13 UTC each day. It holds `landed`, the list kept for players' logs, to the
   Acts a part at a time, and mends what differs; its row on the Jobs page says when it last mended something and how many
   entries, and that it is behind when a full check takes more than 30 nights. `select * from landed_drift();` checks
   the whole list at once, and reads every Act to do it.

   **Check the warm reads** once the release that brings `kayfabb-warm-reads` has been live for an hour. Run this
   statement just before that release too, and keep what it says, to compare with. It only reads:

   ```sql
   select
     (select jsonb_build_object('last_good_run', now() - r.last_ok_at) from job_runs r where r.job = 'kayfabb-warm-reads') as job,
     (select jsonb_agg(jsonb_build_object('age', now() - backend_start, 'idle', now() - state_change) order by backend_start)
        from pg_stat_activity where usename = 'authenticator') as pool,
     (select jsonb_object_agg(coalesce(h.status_code::text, 'no answer'), h.n) from (select status_code, count(*) as n from net._http_response where created > now() - interval '1 hour' group by 1) h) as answers,
     (select jsonb_agg(jsonb_build_object('q', left(query, 60), 'calls', calls, 'mean', round(mean_exec_time::numeric, 1), 'total', round(total_exec_time::numeric), 'min', round(min_exec_time::numeric, 1)))
        from pg_stat_statements where query ilike '%"boot"%' or query ilike '%"index_page"%' or query ilike '%"warm_reads"%') as reads;
   ```

   - **It works** when the last good run is under a minute old, two connections besides the listener are many minutes old
     and idle under about 30 seconds, and the answers are 200s or 204s (the other jobs' requests are counted among them).
     PostgREST replaces a connection after half an hour by default, so one may be young: read it again a few minutes
     later.
   - **The key is refused** when there are 401s or 403s among the answers and no good run.
   - **What it gains** is in `reads`: `boot`'s mean since the release is how much its `total` grew between the two
     readings divided by how much its `calls` grew, against the mean before the release. `warm_reads`' own mean is what
     a ping costs.

   Whether Supabase's Data API takes the jobs key in `apikey`, as its Edge Functions do, is not proven until this check
   has been read. If it refuses the key, the answers show 401 or 403, the Jobs page says the job is stopped, and pages
   load as they did before.

### 7. Netlify: the site

1. Add a new site from this GitHub repository, with `production` as its production branch, not `main`. If
   `production` does not exist yet, dispatch **Release** once from the Actions tab first (step 4 says why).
   `netlify.toml` already says the build command (`npm run build:web`), the published directory (`web/dist`), Node 22,
   the single-page redirect and the security headers; leave those fields as the file sets them.
2. Under **Site configuration > Environment variables**, set `VITE_SUPABASE_URL` to `https://<ref>.supabase.co` and
   `VITE_SUPABASE_PUBLISHABLE_KEY` to the `default` publishable key. Both are public by design; no other variable
   belongs here, and no secret key ever does. A build without the two succeeds and the app refuses to start, saying
   so.
3. Deploy, then under **Domain management** add `dw.gripe`, point its DNS at Netlify as Netlify says (or move the
   domain's DNS to Netlify), and let Netlify issue the certificate. Turn on **Force HTTPS**.
4. `production` is moved only by the Release workflow (`.github/workflows/release.yml`), once a night: it builds
   `main`'s head, runs the SQL suite and the e2e flows on it, deploys the schema, the functions and the seed (step
   9), and only then fast-forwards `production`. `main` is a
   branch deploy the team can see. Under **Site configuration > Build & deploy > Branches and deploy contexts**, add
   `main` as a branch deploy.

### 8. The first admin, and open registration

The seed writes `registrationMode` as `invite`, so the site is up and nobody can register until you open it here. Divided
World then stays open: anyone with an email address may register. What guards an open door is already built
(`docs/plans/2026-12-18-one-account-design.md`): one login for an address and all its variants, a list of throwaway
domains, a limit on requests from one IP, and a page that shows admins which accounts may be one person
(`/admin/links`).

1. **Set the address replies go to.** Moderation emails and the admins' alerts wait unsent until it exists, and a player's
   appeal by email arrives there, so use an inbox a person reads. In the SQL editor:

   ```sql
   update settings set value = jsonb_set(value, '{adminAddress}', '"<the address>"') where key = 'conduct';
   ```

2. **Open registration.** From this moment anyone who finds the site can register:

   ```sql
   update settings set value = '"open"' where key = 'registrationMode';
   ```

   Both statements mark their rows as tuned (step 6.1), so the nightly seed keeps what you wrote.
3. On https://dw.gripe, select **Register**, fill in the application with your own address and type the code from the
   email. Your account opens, with your character.
4. Make that account an admin:

   ```sql
   insert into admins (account) select id from auth.users where email = '<your address>';
   ```

5. Reload the site. On the admin screen, fill in **How players reach you**: it is what the public "Reach a person" page
   shows, and until it is filled that page says there is no way to reach an admin (issue #211).
6. Read the Jobs page (step 6.3), then have one other person register from their own device, as a newcomer would, before
   you tell anyone else the site is open.

**To close the door again**, write `'"invite"'` or `'"closed"'` in step 2's statement. Accounts already open are not
touched. Under `invite`, a newcomer needs a link from a player (three open invites each) or from an admin (any number),
made under Settings.

### 9. After the first deploy

- Work through issue #130, the checks that could only be made against a real project, and record each one where it
  lives.
- Every later deploy is the Release workflow's (`.github/workflows/release.yml`,
  `docs/plans/2026-11-12-release-backend-design.md`), once a night or when you dispatch it. Once main's head has
  passed every test, it applies the new migrations (`supabase db push`), sets the Data API's pool to the declared
  one (step 2, item 5), deploys every Edge Function, runs the seed,
  and only then moves the site. A red step stops everything after it, the site stays where it is, and the run's
  summary names the step; the fix goes forward, and every step is safe to run again. It needs three things from you,
  once, in this order:
  1. In GitHub, under **Settings > Environments**, create an environment named `production`, limit its deployment
     branches to `main`, and add four secrets to it: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`,
     `SUPABASE_DB_URL` (the session pooler's connection string from the dashboard's **Connect** dialog) and
     `KAYFABB_JOBS_KEY`. Until those four secrets exist the release goes red at `schema` and the site holds: GitHub
     creates a missing environment empty on its first use, and the release's first check refuses an empty database
     URL. Set no `KAYFABB_PROFILE` variable in GitHub for the full game's numbers; it is the profile the
     release seeds with, and it must match the functions' secret of that name (step 5).
  2. Merge the change that adds the backend jobs to the release.
  3. Dispatch **Release** once and read its summary.
- A deploy by hand is still possible, with the same commands as steps 3, 5 and 6.1 (`npx supabase` runs the version
  `package.json` pins, the one the release runs), and the next release lands on top of it. Before it pushes, the
  release checks that the database holds no migration the repository lacks, so SQL applied by hand without a
  migration file turns it red.
- The release applies the schema before it deploys the functions. `0350_quote_cut.sql` needs the new `conceal`
  function live first, and its header says so under "Deploy order". It matters only on an instance that already
  holds a quote of a hidden post nested more than 32 deep, which nothing on a screen shows you, so run
  `select conceal_request_hidden_quoters();` in the SQL editor once, after the first release that carries it. It is
  harmless where there is no such quote.
- Keep an export. `tools/export-instance.mjs` writes every table and every avatar to a directory only you can read,
  and `tools/import-instance.mjs` brings it back into a fresh project. Use the database's session-pooler connection
  string from the dashboard's **Connect** dialog as `--from`, and the `default` secret key in `KAYFABB_STORAGE_KEY`.
  The export holds who plays every character, so keep it as private as the database.
- The ledger of model calls (`model_calls`) is to be reconciled against Anthropic's bill monthly ("Cost is a column,
  not a report").

### Relaunching on a new project

To launch Divided World on a new Supabase project, leaving the test project behind, run these in order. The new project
is built ahead of time by hand, and on launch day one run of the Release workflow brings it current, seeds it and moves
the site.

Two facts set the order:

- **The seed opens season 1**, and the release seeds whichever project the `production` environment's secrets name, every
  night at 05:13 UTC. So those secrets keep naming the test project until launch day. If they named the new project
  earlier, the next night's release would open season 1 early.
- **A release cannot be a project's first push.** Its first check reads the list of migrations the database holds, and a
  project that has never had a push has no such list, so the release would stop there. So the first push is by hand,
  before launch day.

#### Before launch day

1. **Build the new project**, at the Micro compute size even if the test project runs on Nano. Do steps 2 to 5 of the
   first deploy on it: the project and its keys, the schema, Auth and email, the Edge Functions and all their secrets,
   with `KAYFABB_PROFILE` left unset. The domain and the keys of step 1 carry over from the test project. Do not seed
   (step 6.1). Leave the `production` environment's secrets as they are.

   `supabase migration list` should show every version under both Local and Remote.
2. **Look it over from a branch deploy.** In Netlify, under **Site configuration > Environment variables**, set
   `VITE_SUPABASE_URL` to `https://<new ref>.supabase.co` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the new project's
   `default` publishable key, for the **branch deploy** context only. Nothing is seeded, so the forum is empty; this shows
   that the site reaches the project. Then remove the two overrides.
3. **Choose the hourly email cap** for an open door (step 4.6).

#### Launch day

Allow about two hours, and start well clear of 05:13 UTC, so that the nightly release does not run in the middle. The site
goes on serving the test project until the release's last job, so nothing is down while you wait.

1. **Check that there is something to release.** A release does nothing when `main` has not moved since the last one. If
   `main` and `production` are at the same commit, use "Without the release" below in place of step 5.
2. **Give the jobs their address and key**: the new project's two Vault entries (step 6.2). With them in place first, each
   job can call out from its first run.
3. **Set the site's address.** In Netlify, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the new
   project's for the **production** context. They are read when the site is built, so nothing changes until step 5 builds
   it. A preview or a branch deploy keeps its own context's values, and stops working when the test project is paused.
4. **Point the release at the new project.** In GitHub, under **Settings > Environments > production**, change
   `SUPABASE_PROJECT_REF`, `SUPABASE_DB_URL` and `KAYFABB_JOBS_KEY`, and check that no `KAYFABB_PROFILE` variable is set.
   `SUPABASE_ACCESS_TOKEN` is the account's and stays. The hourly **Job health** workflow reads the new project from now
   on, and is red until the seed schedules the jobs.
5. **Dispatch Release** from the Actions tab. It runs every test, applies the migrations merged since step 1 of "Before
   launch day", seeds, sets the Data API's pool, deploys the functions, and moves `production`, which builds the site. It
   takes about an hour and a quarter. **Season 1 opens when its `schema` job seeds**, a few minutes before the site moves.

   Read the run's summary. A red job stops everything after it and leaves the site on the test project, which is still
   running: fix it and dispatch again. A red test touches nothing. Once the `schema` job has seeded, season 1 is open and
   its three months are running, so mend a later red job the same day.
6. **Check the jobs.** Dispatch **Job health** and read it green. Until each job has had its first good run it may read
   stopped "since" the time of the seed; one that stays so past its due time is a fault. `chatter`, `meet`, `settle`,
   `staff` and `warm-reads` need the Vault entries, so any of those red points at step 2. `outbox`, `write`, `mail`,
   `summons`, `conceal` and `pictures` call out only when something waits, so their green says nothing about the Vault.
7. **Open the door**: step 8 of the first deploy, on the new project.
8. **Keep the test project's record, then pause it.** Export it as "Keep an export" in step 9 says, into a new directory
   kept as private as the database. Give the tool the test project's session-pooler connection string and its `default`
   secret key without typing either into a file or the shell's history:

   ```bash
   read -rs TEST_DB_URL
   ```

   ```bash
   read -rs KAYFABB_STORAGE_KEY && export KAYFABB_STORAGE_KEY
   ```

   ```bash
   node tools/export-instance.mjs --from "$TEST_DB_URL" --to <new directory> --storage https://<test ref>.supabase.co
   ```

   ```bash
   unset TEST_DB_URL KAYFABB_STORAGE_KEY
   ```

   Then pause the test project in the Supabase dashboard. Its scheduled jobs, and what its System spends, stop with it.
   Do this the same day. Delete the project only once you no longer want it running; the export is the record either way.
9. **After launch**, run step 9's checks against the new project.

#### Without the release

By hand, in place of step 5, from the repository's root at the commit `production` is on. The last night's release has
already tested that commit.

```bash
supabase link --project-ref <new ref>
```

```bash
supabase db push
```

```bash
supabase functions deploy --use-api
```

Set the Data API's pool, with a Supabase access token read into the shell as `read -s` does above and exported as
`SUPABASE_ACCESS_TOKEN`:

```bash
node tools/check-data-api.mjs --project <new ref> --declared instances/divided-world/data-api.json --set
```

Then seed (step 6.1), which opens season 1, and rebuild the site under Netlify's **Deploys > Trigger deploy**. Go on at
step 6.

### Known problems before the first deploy

- **Two things about the new keys are confirmed only on a real project (issue #130).** Whether Storage on the
  platform answers a secret key in `apikey` alone, with no `Authorization`, as the gateway's documentation says (the
  avatar function and the export tools rely on it); and, for an instance that self-hosts, whether self-hosted
  Supabase gives its functions container `SUPABASE_SECRET_KEY` and `SUPABASE_PUBLISHABLE_KEY` under those names.
- **Auth's own endpoints are reachable with the public key (issue #3).** On a local stack, Auth answered an address it
  knows unlike one it does not. The CAPTCHA (step 4.5) refuses every such ask alike before any lookup, so a new project is
  not ready for players until it is on.
- **Anyone can spend the project's hourly email cap (issue #2278).** Until that is settled, the cap chosen in step 4.6 is
  what holds.

## License

KayfaBB is free software under the AGPL-3.0-or-later. Divided World's own content is offered under the AGPL-3.0-or-later
or CC BY 4.0, your choice. `LICENSING.md` is the map.
