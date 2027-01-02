Record, written 2027-01-01.

# Signing in with Bluesky / atproto and Discord: plan

Carries out `docs/plans/2027-01-01-connected-accounts-design.md` (§N below). Eight tasks, eight PRs. The acceptance pack
is `docs/plans/2027-01-01-connected-accounts-acceptance/`; each build lays its own task's tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2027-01-01-connected-accounts-acceptance --pr <n>`).

Each task goes test first: the builder's own failing test, its red run, then the code. No deployed database, bucket or
connector is touched, and no test calls a real provider. No setting is added or changes shape. **The masks:** §4. **The
ways out:** §5. **The layers:** §6. **The world:** the glass, plain and never in character.

Flags: connected-accounts

**Migration numbers** 1000 and 1010 are free as this is written; a build that finds one taken renumbers it. (Task 8's 1010 was built as
1021: main took 1020 first.)

**Words used here.** A provider is `atproto` or `discord`. A *connection* ties a provider's account (its `subject`: a DID
or a Discord user id) to an account here. An *attempt* is one trip to a provider. A *claim* is a connection waiting for its
player to prove their email address.

## Task 1. The providers, as rules

Model: sonnet
PR: 1, after none

**Files:**

- `engine/rules/providers.ts` (pure):
  - `type ProviderKey = 'atproto' | 'discord'`; `PROVIDERS: Readonly<Record<ProviderKey, { label: string; name: string }>>`,
    `label` the button's words after "Continue with", `name` the word in a sentence.
  - `CONNECT_PATH = '/connect'`, `CLIENT_METADATA_PATH = '/oauth-client-metadata.json'`.
  - `handleOf(typed: string): string | null`, what a player typed as the atproto client takes it.
  - `clientMetadata(site: string, name: string)`, the public file an atproto app is known by.
  - `providersProblems(given: unknown): string[]`.
- `engine/rules/types.ts`: `Instance.providers?: readonly ProviderKey[]`. `engine/rules/instance.ts`: `instanceProblems`
  adds `providersProblems`. `instances/divided-world/index.ts`: `providers: ['atproto', 'discord']`.

Nothing reads the list yet, so this needs no flag.

Boundary: engine/rules/providers.ts, instances/divided-world/index.ts

Spec:

1. **Words.** `atproto` is label "Bluesky / atproto", name "Bluesky"; `discord` is "Discord" for both. Red on main.
2. **A handle.** `handleOf` trims, lowers the case, and drops one leading `@` and any of U+200B to U+200F, U+202A to U+202E,
   U+2066 to U+2069 and U+FEFF. `Name.bsky.social`, `@name.bsky.social`, `at://name.bsky.social` and
   `https://bsky.app/profile/name.bsky.social` are all `name.bsky.social`. Red on main.
3. **Other forms.** A `did:plc:` followed by 24 of a to z and 2 to 7, and a `did:web:` with a host name, are kept as they
   are. Any other `https://` address is its origin: `https://pds.example.com/some/page` is `https://pds.example.com`. Red
   on main.
4. **What is no handle** is null: empty, `name` (no dot), `name@example.com`, `name..social`, a label that begins or ends
   with a hyphen, one over 63 characters, a whole over 253, a last label that begins with a digit (so `127.0.0.1`), a last
   label of `local`, `localhost`, `internal`, `arpa`, `onion`, `invalid`, `example` or `alt`, `http://pds.example.com`, and an
   `https://` address with a user, a password or a port. Red on main.
5. **The file.** `clientMetadata('https://board.test', 'Test Board')` is exactly `{ client_id:
   'https://board.test/oauth-client-metadata.json', client_name: 'Test Board', client_uri: 'https://board.test',
   redirect_uris: ['https://board.test/connect'], scope: 'atproto', grant_types: ['authorization_code'], response_types:
   ['code'], token_endpoint_auth_method: 'none', application_type: 'web', dpop_bound_access_tokens: true }`. A site with a
   trailing slash gives the same. One that is not `https:`, or has a port, throws. Red on main.
6. **The list.** `providersProblems` is `[]` for undefined, `[]` and both keys; it names the key for an unknown one and for
   one given twice, and gives a problem for what is no list. Divided World's `providers` are `atproto`, `discord`, in that
   order. Red on main.

Acceptance: `engine/rules/providers.acceptance.test.ts`, `instances/divided-world/connect-providers.acceptance.test.ts`

## Task 2. The database holds connections

Model: sonnet
PR: 2, after 1

**Files:**

- `supabase/migrations/1000_connections.sql`. Row-level security on every table and every grant revoked; every function but
  `my_connections` is for `service_role` alone.
  - `connections (account uuid → accounts on delete cascade, provider text, subject text, fingerprint text, at timestamptz,
    primary key (account, provider), unique (provider, subject))`. `provider` is checked by its shape (`^[a-z]+$`) and not
    against a list, so that a later adapter needs no migration.
  - `connection_attempts (state_key text primary key, hold_key text, provider, purpose text in ('sign-in', 'connect'),
    account uuid, data jsonb, expires_at)`, ten minutes. `connection_claims (claim_key text primary key, provider, subject,
    fingerprint, expires_at)`, an hour. `connection_partings (fingerprint, provider, account, at)`. Each has an index on its
    time, and partings one on `(fingerprint, at)`.
  - `connection_counted(ip_key text) returns boolean`: the door's counter (`register_attempts`) under the key
    `connect|<ip_key>`, with the door's locking and prune, refusing past three times `door.perIp` in an hour; a null key is
    counted nowhere and is true.
  - `begin_connection(state_key, hold_key, provider, purpose, account, data) returns void`: removes lapsed attempts, then
    writes the row.
  - `take_connection(state_key, hold_key) returns jsonb`: deletes the attempt and answers `{ provider, purpose, account,
    data }`; null where there is none, it lapsed, or the hold is another's. Another's hold leaves the row, so that a stranger
    who has seen a `state` cannot end the player's attempt.
  - `connection_login(provider, subject) returns jsonb`: `{ login, email }` or null, the address as Auth holds it now.
  - `hold_claim(claim_key, provider, subject, fingerprint) returns void`, removing lapsed claims first.
  - `connect_account(account, provider, subject, fingerprint) returns text`: `connected`, `same`, `held` or `full`.
  - `claim_connection(account, claim_key) returns jsonb`: `{ provider, outcome }`, `outcome` as above, and the claim is
    gone; null where there is none or it lapsed.
  - `disconnect_account(account, provider) returns boolean`: removes the connection and writes the parting.
  - `my_connections() returns jsonb`: a list of `{ provider, at }`, oldest first. **Granted to nobody here.**
  - `mail_outbox_template_check`, taken again from its latest (0545) with `signInConnected` and `signInDisconnected`.
- `engine/mail/conduct.ts`: the two templates, each with the one slot `provider`. `supabase/functions/_shared/mail/conduct.ts`:
  `resolved` turns that slot's key into the provider's `name`.
- `tools/instance-files.mjs`: attempts, claims and partings join `NOT_CARRIED`, with why (minutes, an hour, and a digest no
  other project can make); `connections` is carried. `supabase/tests/e2e/0003-export.ts` follows.
- The flag is raised as `note_network` raises one (0531): signal `connection`, evidence `{ provider }`, never the subject,
  under the same lock, for no pair already known or already flagged for it.

Nothing calls any of it yet, so this needs no flag.

Boundary: engine/mail/conduct.ts, engine/mail/types.ts

Spec: **the database** (`supabase/tests/1000-connections.acceptance.sql`). Accounts are the fixtures'. "As the service" is
`tests.become_service()`.

1. **Connect.** `connect_account` for a free pair answers `connected`, and `connection_login` then gives that account's id
   and its login's address. A change of the address in `auth.users` shows at once.
2. **Again and again.** The same call answers `same` and changes nothing. Another subject of that provider for the same
   account answers `full`, and the first stands. Another provider beside it is `connected`.
3. **Held.** A subject another account holds answers `held`, nothing changes, and there is one open flag: signal
   `connection`, the two accounts as `least` and `greatest`, evidence exactly `{ "provider": "discord" }`. A second try adds
   none. For a pair in `known_links`, none is raised.
4. **Disconnect.** True, and `connection_login` is null; again, false. The same account connects it again with no flag.
5. **Moved.** Disconnected from one account and connected to another: `connected`, and one flag as in case 3. Where the
   parting is older than `linkSignals.networkDays` days, none.
6. **Mail.** `connected` queues one `signInConnected` for that account with facts exactly `{ "provider": "discord" }`; a
   disconnect that removed something queues one `signInDisconnected`. `same`, `held`, `full` and an empty disconnect queue
   nothing. A claim that connects queues the same mail.
7. **Attempts.** `take_connection` with both keys answers what was begun, once; then null. With another hold it is null and
   the right hold still takes it. Ten minutes on, null. `begin_connection` removes lapsed rows.
8. **Claims.** `claim_connection` connects, answers `{ provider, outcome: 'connected' }`, and the same key is null
   afterward. An hour on, null, and nothing is connected. A claim whose subject another account connected meanwhile answers
   `held`, and the claim is gone.
9. **The count.** With `door.perIp` 2, six `connection_counted` for one key are true and the seventh false; another key is
   true, and so is `register_attempt` for the first key. Null is always true.
10. **Mine.** `my_connections`, with the caller's claims set and the role left alone, gives that account's providers and
    dates, no subject and no fingerprint, and nothing of another's.
11. **Barred.** `connect_account` and `claim_connection` for a barred account are refused in the words `refuse_if_barred`
    gives, and nothing is connected. The claim is not spent.
12. **Closed to everyone.** `anon` and `authenticated` can read none of the four tables and call none of the functions but
    `my_connections`. Whether they can call that one is not for this file.

**The emails** (`engine/mail/connected.acceptance.test.ts`), through `renderMail`:

13. `signInConnected` with `{ provider: 'Discord' }`: subject and heading "Discord is connected to your account"; the
    paragraphs "You can now sign in with your Discord account." and "If this was not you, disconnect it in Settings, under
    Account, and reply to this email."; no facts, no button. `signInDisconnected`: "Discord is no longer connected to your
    account"; "It no longer signs you in. The code we email you still does."; "If this was not you, reply to this email.".
    Each throws with no `provider`, and with a further key. Red on main.

Cases 1 to 12 are one file, red on main. The builder's own test holds that `my_connections` is granted to nobody.

Acceptance: `supabase/tests/1000-connections.acceptance.sql`, `engine/mail/connected.acceptance.test.ts`

## Task 3. atproto, through a guarded fetch

Model: sonnet
PR: 3, after 1

**Files:**

- `supabase/functions/connect/provider.ts`, the adapters' one interface:
  ```ts
  export interface Provider {
    /** `input` is handleOf's answer, or null. `data` is kept for `finish`; `state` is what the provider sends back. */
    begin(o: { input: string | null; signal?: AbortSignal }): Promise<
      { url: string; state: string; data: unknown } | { refused: 'notFound' | 'noAnswer' }>;
    finish(o: { params: Readonly<Record<string, string>>; data: unknown; signal?: AbortSignal }): Promise<
      { subject: string } | { refused: 'canceled' | 'failed' | 'noAnswer' }>;
  }
  ```
- `supabase/functions/connect/guarded-fetch.ts`: `guardedFetch({ fetch, resolve }): typeof globalThis.fetch`, `resolve:
  (host: string) => Promise<readonly string[]>` giving a name's addresses. `dnsAddresses(fetch)` is the real `resolve`, A and
  AAAA by DNS over HTTPS.
- `supabase/functions/connect/atproto.ts`: `atprotoProvider({ site, name, fetch, resolve }): Provider`, over
  `@atproto/oauth-client` with `responseMode: 'query'`, the guarded fetch as its `fetch` and `safeFetch`, and
  `AtprotoDohHandleResolver` at `https://cloudflare-dns.com/dns-query` (with the plain fetch for that one address). Its
  `stateStore` lives for one call: `begin` hands the row out as `data` with the key as a JWK (`JoseKey` of
  `@atproto/jwk-jose`), `finish` puts it back. Its `sessionStore` is memory, and the session is signed out of, best effort,
  once the DID is read. With no input it starts at `https://bsky.social`. Nothing it throws is logged but its class's name.
- `supabase/functions/connect/deno.json`: the import map, each package at the exact version `package.json` has:
  `@atproto/oauth-client` 0.12.0, `@atproto/jwk-jose` 0.3.0, `@atproto-labs/handle-resolver` 0.5.0. They are `dependencies`
  in `package.json`, so Node's tests run the same code.
- `tools/check-edge-functions.mjs`, a new rule **E8**: a bare import in a function's `.ts` is in its `deno.json` as
  `npm:<name>@<exact version>`, the version `package.json` has; every entry of the map is used. Poisons in its self-test: a
  bare import with no map, a range, a version that differs from `package.json`, an entry nothing imports.
- No `index.ts` yet, so nothing is deployed.
- **For the builder:** `AtprotoDohHandleResolver` needs `safeFetch` of its own. The client wraps what goes wrong, so
  `noAnswer` is told from `notFound` and `failed` by what the adapter's own fetch saw. `dnsAddresses` has no laid test, since
  it is the real network's edge: the builder's own tests hold it, a lookup that fails counting as no address. The 5 seconds
  are kept with `setTimeout` or `AbortSignal.timeout`, which are what the laid test can move.

The prototype that settled this is in the design, §3. It found that the client's POSTs follow redirects unless the fetch
given refuses them, and that a stand-in's DID document needs a non-empty `@context`.

Boundary: supabase/functions/connect/provider.ts, supabase/functions/connect/guarded-fetch.ts, supabase/functions/connect/atproto.ts

Spec: **the guarded fetch.** Each refusal is a rejected promise, and the given `fetch` is not called.

1. **Where it will not go.** `http:`, a port other than 443, a user or a password in the address, an IPv4 or IPv6 literal,
   `localhost`, a name with no dot, and a name ending `.localhost`, `.local` or `.internal`. Red on main.
2. **Private addresses.** A name any of whose addresses is in 0/8, 10/8, 100.64/10, 127/8, 169.254/16, 172.16/12, 192.0.0/24,
   192.168/16, 198.18/15, 224/4, 240/4, `::`, `::1`, `fc00::/7`, `fe80::/10`, `ff00::/8`, `64:ff9b::/96`, `64:ff9b:1::/48`,
   `2002::/16`, `2001::/32`, or an IPv4-mapped IPv6 address of a private one; a name with no address; and one whose `resolve`
   rejects. 93.184.216.34 and `2606:2800:220:1::1` are let through. Red on main.
3. **No redirect.** The given fetch is always called with `redirect: 'error'`, whatever was asked, for a URL and for a
   `Request`. The method, body and headers go through. Red on main.
4. **Size and time.** An answer over 512 KB, by its `Content-Length` or as it is read with none given, rejects. A fetch that
   has not answered in 5 seconds is aborted through its signal, and so is one whose caller's signal aborts. Red on main.

**The adapter**, over a stand-in network handed in as `fetch` and `resolve`, for the site `https://board.test` and the name
`Test Board`. The stand-in holds the handle `alice.test` (DNS TXT `did=<her DID>` at the DoH address), her DID document at
`plc.directory`, her server `pds.test`, and its authorization server `auth.test` with a pushed-request endpoint that first
answers `use_dpop_nonce`. `bsky.social` is an authorization server there too.

5. **Begin with a handle.** `url` is `auth.test`'s authorization endpoint with the `client_id`
   `https://board.test/oauth-client-metadata.json` and the `request_uri` it was given. The pushed request had `scope`
   `atproto`, `redirect_uri` `https://board.test/connect`, `login_hint` `alice.test`, `code_challenge_method` `S256` and
   `state` equal to the answer's. `data` survives `JSON.parse(JSON.stringify(data))`. Red on main.
6. **Finish.** With that `data`, `{ state, code, iss: 'https://auth.test' }` gives `{ subject: <her DID> }`, from a second
   adapter that never saw the first. Red on main.
7. **No handle.** `begin({ input: null })` starts at `bsky.social`, with no `login_hint`; its finish gives the DID whose
   own document leads back to that server. Red on main.
8. **A false server.** A token answer whose `sub` is a DID whose document leads to another server, and an `iss` that is not
   the one begun with, are `{ refused: 'failed' }`. Red on main.
9. **What goes wrong.** `begin`: a handle with no DID, or whose DID document does not name it, is `notFound`; a server that
   answers 500 or rejects is `noAnswer`. `finish`: `{ error: 'access_denied', state, iss }` is `canceled`; a wrong or missing
   `state`, a missing `code`, or `data` that is not one of ours is `failed`; a token endpoint that rejects is `noAnswer`.
   None of them throws. Red on main.
10. **Guarded.** With a `resolve` that gives `pds.test` a private address, `begin` with `alice.test` is refused and `pds.test`
    is never fetched. Red on main.

Acceptance: `supabase/functions/connect/guarded-fetch.acceptance.test.ts`, `supabase/functions/connect/atproto.acceptance.test.ts`

## Task 4. Discord

Model: sonnet
PR: 4, after 3

**Files:** `supabase/functions/connect/discord.ts`: `discordProvider({ site, clientId, clientSecret, fetch, random? }):
Provider`, plain OAuth with PKCE, over `fetch` with a 10 second limit. `data` is the verifier. No index, nothing deployed.

Boundary: supabase/functions/connect/provider.ts, supabase/functions/connect/discord.ts

Spec: for the site `https://board.test`, the id `app-id` and the secret `app-secret`.

1. **Begin.** The `url` is `https://discord.com/oauth2/authorize` with `response_type=code`, `client_id=app-id`,
   `scope=identify`, `redirect_uri=https://board.test/connect`, `prompt=none`, the answer's `state`, `code_challenge_method=S256`
   and a `code_challenge` that is the base64url SHA-256 of the verifier sent later. Two begins share no `state` and no
   challenge, each `state` at least 22 characters. Nothing is fetched, `input` is ignored, and the secret is in neither `url`
   nor `data`. Red on main.
2. **Finish.** `POST https://discord.com/api/v10/oauth2/token`, form-encoded, with the grant type, code, `redirect_uri`, verifier,
   id and secret; then `GET https://discord.com/api/v10/users/@me` with the bearer token. `{ id: '80351110224678912', … }` gives
   `{ subject: '80351110224678912' }`. Red on main.
3. **What goes wrong.** `error: 'access_denied'` is `canceled` and fetches nothing; any other `error`, no `code`, a 400 from
   the token endpoint, and an `id` that is not 1 to 20 digits are `failed`; a 5xx, a 429 or a rejected fetch is `noAnswer`.
   None throws. `data` that is not ours is `failed`. Red on main.

Acceptance: `supabase/functions/connect/discord.acceptance.test.ts`

## Task 5. The function

Model: sonnet
PR: 5, after 2, 3, 4

**Files:**

- `engine/flags.ts`: `connected-accounts`, with this plan.
- `supabase/functions/_shared/gotrue.ts`: `sessionFor(login: string, email: string): Promise<{ session: Session } |
  { refused: 'barred' }>`, on a type of its own (`AuthSession`) so that `account`'s fakes do not change. Its two calls and
  their traps are the design's §3: `admin/generate_link` with the secret key, then `verify` by the hash.
- `supabase/functions/account/core.ts`: `opened`, `noteNetwork`, `BARRED` and the floor's wrapping are exported for this
  function; nothing there changes what it answers.
- `supabase/functions/connect/core.ts`:
  ```ts
  export interface ConnectDeps {
    readonly lit: boolean;
    /** The instance's providers, in its order. One with no adapter is not set up (a missing secret). */
    readonly providers: readonly ProviderKey[];
    readonly adapters: Partial<Record<ProviderKey, Provider>>;
    readonly auth: AuthSession;
    readonly service: Db;
    readonly player: (token: string) => Db;
    readonly clock: Clock;
    readonly ip?: string | null;
    readonly secret: string;
    readonly random: () => string;
  }
  export function runConnect(deps: ConnectDeps, request: unknown, bearer: string | null): Promise<AccountAnswer>;
  ```
  Keys are SHA-256 digests of `state`, the hold and the claim; the fingerprint is `connect:` and HMAC-SHA-256 with `secret`
  over `<provider>:<subject>`. Who asks is `whoami` through `player(bearer)`.
- `supabase/functions/connect/index.ts`, as `account/index.ts` is made, with a 16 KB body, `DISCORD_CLIENT_ID` and
  `DISCORD_CLIENT_SECRET`, and the site and name of `mailTheme`. `supabase/config.toml`: `[functions.connect]`.
- `supabase/tests/e2e/`, the next free number: the real migration under `runConnect` with stand-in adapters and Auth, from
  `begin` through a claim to a sign-in, since case 1's fakes cannot show that the two agree.

Boundary: supabase/functions/connect/core.ts, supabase/functions/connect/provider.ts, supabase/functions/account/core.ts, supabase/functions/_shared/gotrue.ts, supabase/functions/_shared/rpc.ts

Spec: `runConnect` over fakes handed in: adapters, Auth, a service database that answers each function of Task 2 and writes
down every call, a virtual clock. `lit` is true unless a case says otherwise. Every answer is held to `ANSWER_FLOOR_MS`.

1. **Dark.** With `lit` false every action is 404 and nothing is called. Red on main.
2. **Begin.** `{ action: 'begin', provider: 'discord', purpose: 'sign-in' }` is 200 `{ url, hold }`: the adapter's `url`, and a
   hold the database never saw as it is. `connection_counted` was called first, then `begin_connection` with the purpose, a
   null account, the adapter's `data`, and 64 hex digits for each key. For `atproto`, `handle` goes through `handleOf`; with
   `handle` absent or null the adapter's `input` is null. Red on main.
3. **Begin, refused.** Each writes no attempt. A provider the instance does not list: 400 on `provider`. A handle that is
   none: 400 on `handle`, "Type your whole handle, such as name.bsky.social.". `notFound`: 400 on `handle`, "That handle could
   not be found. Check the spelling.". `noAnswer`: 503, "Bluesky did not answer. Try again, or use your email.". One listed
   with no adapter: 503, "Signing in with Discord is not working right now. Use your email.". A refused count: 429, "Too many
   tries from here. Try again within the hour, or use your email.", and the adapter is not asked. Red on main.
4. **Begin to connect.** `purpose: 'connect'` with a bearer whose `whoami` is an account binds the attempt to it. With none,
   401 and nothing begun. Red on main.
5. **Finish, signs in.** `{ action: 'finish', hold, params }` for a connected subject: 200 `{ session, account: true }`.
   `sessionFor` was called with the login and address `connection_login` gave, and `note_network` was called. A `note_network`
   that throws changes nothing. Red on main.
6. **Finish, barred.** 403, with the same body a barred code gives from `runAccount`. Red on main.
7. **Finish, nobody's.** A subject no account holds: 200 `{ unknown: { provider, claim } }`. `hold_claim` got the claim's
   digest, never the claim; Auth was not asked. Red on main.
8. **Finish, connects.** An attempt begun to connect, finished with the same account's bearer: `connect_account`, then 200
   `{ connected: 'discord' }` for `connected` and for `same`. `held`: 400, "That Discord account is already connected to another
   account here.". `full`: 400, "Your account already has a Discord account connected. Disconnect it first.". With another
   account's bearer, or none, it is refused as in case 9 and nothing is connected. Red on main.
9. **Finish, refused.** A `take_connection` of null (another browser, used, or lapsed) is 400 "That did not finish. Start
   again.", and no adapter is asked. `canceled`: 400 "Discord was not connected, because it was canceled there." where the
   purpose is to connect, and "Signing in with Discord was canceled." where it is to sign in. `failed`: 400 "That did not
   finish. Start again.". `noAnswer`: 503, as in case 3 to sign in, and "Discord did not answer. Try again." to connect, since
   someone connecting is signed in already; the other two refusals of case 3 leave email out there too. In none is a session made or a claim held. Red on main.
10. **Claim.** `{ action: 'claim', claim }` with a bearer whose `whoami` is an account: 200 `{ connected: 'discord' }` for
    `connected` and `same`; `held` and `full` as in case 8; null from the database, 400 "That did not finish. Connect it from
    Settings.". With no account, 401 and the claim is not spent. Red on main.
11. **Disconnect.** `{ action: 'disconnect', provider }` with a bearer: 200 `{ disconnected: 'discord' }`, whether or not there
    was one, and for a provider the instance no longer lists. With no bearer, 401. Red on main.
12. **Nothing leaks.** Over every case above, what was logged holds no subject, handle, hold, claim, code, session or
    address; a database error is 503 "That could not be done right now. Try again.". Red on main.
13. **The session** (`gotrue`, with a `fetch` handed in). `sessionFor('L', 'p@example.test')` posts `/auth/v1/admin/generate_link`
    with the secret key in `apikey` and `{ type: 'magiclink', email }`, then `/auth/v1/verify` with the publishable key and
    `{ type: 'email', token_hash }`, and gives the session. A link whose answer's `id` is not `L`, or whose
    `verification_type` is not `magiclink`, throws and nothing is verified. `otp_expired` from `verify` begins once more from
    the first call; a second throws. `user_banned` is `{ refused: 'barred' }`. No thrown message holds the key, the hash or
    the address. Red on main.

Acceptance: `supabase/functions/connect/core.acceptance.test.ts`, `supabase/functions/_shared/gotrue.session.acceptance.test.ts`

## Task 6. Connect and disconnect, in Settings

Model: sonnet
PR: 6, after 1

**Files:**

- `engine/flags.ts`: `connected-accounts`, if Task 5 has not put it there.
- `engine/ui/data/api.ts`:
  ```ts
  beginProvider(provider: ProviderKey, o: { purpose: 'sign-in' | 'connect'; handle?: string | null }): Promise<Answer<{ url: string; hold: string }>>;
  finishProvider(hold: string, params: Readonly<Record<string, string>>): Promise<Answer<SignedIn | { unknown: { provider: ProviderKey; claim: string } } | { connected: ProviderKey }>>;
  claimProvider(claim: string): Promise<Answer<{ connected: ProviderKey }>>;
  disconnectProvider(provider: ProviderKey): Promise<Answer<{ disconnected: ProviderKey }>>;
  myConnections(): Promise<readonly { provider: ProviderKey; at: string }[]>;
  ```
  `web/src/data/supabase.ts` posts them to `connect` (a session through `signedIn`, as a code's) and reads `my_connections`.
  `engine/ui/data/fake.ts` answers as Task 5 says. Its `url` is this site's own `/connect?state=…&code=…`, so the dev server
  and the e2e build can walk the whole way. `/connect` then goes
  through the router. Test hooks: `seed.provider(provider, outcome)`, `outcome` `{ subject }`,
  `'canceled'` or `'down'` (`{ subject: 'test-<provider>' }` unless set); `seed.connection(account, provider, subject)`;
  `fake.connectionsOf(account)`, a list of `{ provider, subject }`.
- `engine/ui/account/providers/`: `ProviderButton.tsx` (a `GlassButton` with the logo in its upright part, so the skew does
  not reach it), `HandleStep.tsx`, `trip.ts` and the two logos. `trip.ts` keeps what this browser began in `localStorage`, with
  `asked.ts`'s care (a throw is no note, one that lapsed is removed): the hold, the provider, the purpose, where it began
  and `next`. It leaves by the router for an address on this site and by `location.assign` for any other.
- The logos: Bluesky's butterfly and Discord's symbol in white, from each one's own brand page, unmodified, as files.
  `engine/licenses.json` and `LICENSING.md` name them as their owners' marks, not offered. Clear space: the butterfly's
  own size for Bluesky, half the symbol's width for Discord. 16 and 20 pixels high.
- `engine/ui/account/Connect.tsx` at `/connect`, a glass route: takes the address's query out at once, finishes once (also
  under React's double effect), and goes on. Here it has the branch for connecting; Task 7 adds the others. While it waits:
  "Finishing with Discord…", in a status region. With no trip in this browser: "That did not finish. Start again." and a
  link to Sign in, or to Settings for a player signed in.
- `engine/ui/account/Settings.tsx`: the row "Connected accounts" under "Sign-in address", drawn where the instance has
  providers; `engine/ui/glass-docs.ts`: `AccountDoc.connections`, null where they could not be read.
- `engine/ui/admin/Links.tsx` and `api.ts`'s signal: `connection`, whose sentence is "Both accounts used the same Discord
  account to sign in, or tried to." (the provider's name from the evidence).
- Stories for the row, the handle step and `/connect`; the e2e boards list.

Boundary: web/src/App.tsx, web/src/demo.ts, web/src/data/settings.ts, engine/ui/data/fake.ts, engine/ui/data/api.ts, instances/divided-world/index.ts, instances/divided-world/ui/index.ts, engine/ui/admin/Links.tsx

Spec: `<App api={fake} />` over the fake seeded with `seedDemo`, signed in as the demo player, at
`/settings?section=account`. "The row" is the group named "Connected accounts" (`Row` has no such role today: the build
gives this one it). A button is named by the provider's `label`, and a sentence says its `name`.

1. **Nothing connected.** The row says "Sign in with one of these instead of an emailed code. Only you can see them here.",
   and holds "Connect Bluesky / atproto" and "Connect Discord". Red on main.
2. **Discord.** "Connect Discord" pressed: the page ends at Settings' Account section with a status "Discord is connected.",
   the row says "Discord" and "Connected October 29, 2026" (the fake's clock), and holds "Disconnect Discord" and no "Connect
   Discord". `connectionsOf` has it. The address holds no `code` or `state`. Red on main.
3. **Bluesky's step.** "Connect Bluesky / atproto" pressed shows a field "Your handle" with the example "name.bsky.social",
   "Continue", the words "Don't know your handle?" before a button "Go to Bluesky", and "Cancel", and focus is in the field. With `@Name.bsky.social` and
   Continue, `beginProvider` is called with that text and the page ends as in case 2, with "Bluesky is connected." and "Disconnect Bluesky / atproto". "Go to Bluesky" calls it
   with `handle` null. "Cancel" brings the buttons back. Red on main.
4. **A handle that is none.** `name` and Continue: an alert "Type your whole handle, such as name.bsky.social.", the field
   marked invalid, and the text stands. Red on main.
5. **Disconnect.** One press: a status "Discord is disconnected.", the row offers "Connect Discord" again, and
   `connectionsOf` is without it. There is no question first. Red on main.
6. **Held by another.** The subject seeded to another account: back at Settings, an alert "That Discord account is already
   connected to another account here.", and nothing connected. Red on main.
7. **Canceled, down.** With `'canceled'`, Settings with the alert "Discord was not connected, because it was canceled there.".
   With `'down'`, the press's own alert "Discord did not answer. Try again, or use your email.", on the page it was pressed
   on. Red on main.
8. **A trip this browser did not begin.** `/connect?state=x&code=y`: "That did not finish. Start again.", a link to Settings in
   the page, and `finishProvider` is not called. Signed out, the same words and a link to Sign in. Red on main.
9. **An instance with no providers** has no row. `[holds]`
10. **The links page's sentence.** `flagSentence` for signal `connection` and evidence `{ provider: 'discord' }` is the one
    above. Red on main.

Acceptance: `web/src/App.connections.acceptance.test.tsx`, `engine/ui/admin/Links.connection.acceptance.test.tsx`; by eye: the row, the handle step and both logos in Settings, desktop and phone.

## Task 7. Sign in and register with one

Model: sonnet
PR: 7, after 6

**Files:**

- `engine/ui/account/SignIn.tsx`, `Application.tsx`: under the email form, or above the application's sheet so that
  nothing typed is lost, a ruled line and the two buttons (`engine/ui/account/providers/Providers.tsx`). Bluesky's opens the
  handle step where the two buttons stood. Above the form, where a claim waits, the line of case 4.
- `engine/ui/account/Connect.tsx`: a sign-in, an unknown account, and a refusal, which is carried to the page the trip began
  on in memory, as `LinkHand.tsx` carries a link.
- `engine/ui/account/providers/waiting.ts`: the claim in `localStorage` for an hour, beside `trip.ts`. Both are
  timed by `api.now()`, as `asked.ts` is.
  `engine/ui/account/providers/Claim.tsx`, once under the session in `web/src/App.tsx`: when a session gains an account after
  the claim was written, it is claimed and forgotten, once, by whatever way in the session came (code, link, another
  invite). A session that was there when the claim was written never claims it, nor does a reload under that session: the
  sign-in itself marks the claim as its own, and only a marked one is sent. Said in the app's toast. A lost answer keeps the
  marked claim for the next load.
- `engine/ui/account/providers/Claim.test.tsx`, the builder's own: a claim already written under a session that was there
  before it is not sent, nor after a reload; a marked one whose answer was lost is sent again. Case 14 cannot show this, since
  a page may also drop so late an answer.
- Stories and e2e boards: both pages, the handle step, the unknown account, a waiting claim.

Boundary: web/src/App.tsx, web/src/demo.ts, web/src/data/settings.ts, engine/ui/data/fake.ts, engine/ui/data/api.ts, instances/divided-world/index.ts, instances/divided-world/ui/index.ts

Spec: `<App api={fake} />`, signed out, registration `open` unless said. "Connected" is `seed.connection` for the demo
player with the subject the provider gives.

1. **The two buttons.** `/sign-in` has, after "Send a code", the words "Or use an account you have connected." and
   the buttons "Continue with Bluesky / atproto" and "Continue with Discord", in that order. `/register` has both buttons
   before the application's first heading, under "You can connect an account to sign in with. Your application still needs an
   email address.". In `closed` mode `/register` has neither. Red on main.
2. **Signs in.** Connected: "Continue with Discord" at `/sign-in?next=/settings` ends signed in as the demo player, at
   `/settings`. With no `next`, at the board. Red on main.
3. **Nobody's.** Not connected, from Sign in: the heading "No account here uses this Discord account yet", the words "Register,
   or sign in with your email. Discord is connected once you enter the code.", and the buttons "Register" and "I already
   have an account", to those pages with `next` kept. In `closed` mode there is no "Register", and the words are "Registration is closed right now. If you
   have an account, sign in with your email. Discord is connected once you enter the code.". From `/register` the page goes
   straight back to the form. Red on main.
4. **Waiting.** Both pages then say "Your Discord account will be connected once you enter the code." beside a button "Don't
   connect it", and show no provider buttons. Pressed, the words go, the buttons are back, and signing in by code connects
   nothing. Red on main.
5. **Connected by the code.** From case 3, "I already have an account", the demo player's address and the code: signed in,
   `connectionsOf` has it, and "Discord is connected." is said in a status. Signed out again, "Continue with Discord" signs
   in. Red on main.
6. **Connected by registering.** From case 3, "Register", the form filled in and the code entered: the new account has it.
   Red on main.
7. **Another browser.** From case 3, `localStorage` and `sessionStorage` cleared, then the demo player signs in by code:
   nothing is connected. Red on main.
8. **An hour on.** From case 3, the fake's clock moved 61 minutes: neither page says anything waits, and signing in connects
   nothing. Red on main.
9. **Already has one.** From case 3, signing in as a player with another Discord account connected: signed in, and the alert or
   status "Your account already has a Discord account connected. Disconnect it first.". The first stands. Red on main.
10. **Canceled, down.** `'canceled'`: `/sign-in` with the alert "Signing in with Discord was canceled." and the email form.
    `'down'`: the alert on the page it was pressed on. Red on main.
11. **Barred.** A connected, suspended player: the locked screen, as a code gives it. Red on main.
12. **No providers.** An instance with none has neither button and not the words of case 1 on either page. `[holds]`
13. **The emailed link.** As case 5, but the link in the email is used in place of the code: connected. Red on main.
14. **A session from before.** The demo player is signed in, as from another tab, before the provider's answer for a trip
    begun on Sign in comes back as nobody's: nothing is connected, then or after the app is drawn afresh. Red on main.

Acceptance: `web/src/App.providers.acceptance.test.tsx`; by eye: both pages, the handle step and the unknown account against the two pictures in the design's research folder, desktop and phone, standard and high contrast.

## Task 8. It lights

Model: sonnet
PR: 8, after 2, 3, 4, 5, 6, 7
Lifts: connected-accounts

**Files:**

- `engine/flags.ts`: the entry goes, and every read of it.
- `supabase/migrations/1021_connection_grants.sql`: `my_connections()` to `authenticated`.
- `tools/client-metadata.mjs`, a Vite plugin in `web/vite.config.ts`: writes `/oauth-client-metadata.json` from
  `clientMetadata` and the instance's `mailTheme`, as JSON, in the build and the dev server. Nothing but the built file
  answers at that path: `netlify.toml`'s catch-all is not forced, and a test on the built site holds it. An instance with
  no `atproto` has no file.
- `README.md`: registering the Discord app (the redirect `<site>/connect`, scope `identify`), saving `DISCORD_CLIENT_ID` and
  `DISCORD_CLIENT_SECRET` as function secrets, and that atproto needs the site's final address and nothing else.
- `instances/divided-world/ui/`: the Strategy Guide and the tips are read for any words that say a code is the only way to
  sign in, and only those change (`.claude/skills/gabes-voice/SKILL.md` for any word of Gabe's).
- `specs/` and comments that say `account` is the one way in.

The PR waits for the owner: their yes to the migration, both secrets saved, and every by-eye check above answered. After
the release, the owner signs in once with each provider on the deployed site, since no test calls a real one. Then #2493
is left open for passkeys, with a comment saying what was built.

Boundary: engine/flags.ts, engine/rules/providers.ts, tools/client-metadata.mjs, web/src/App.tsx, web/src/demo.ts, web/src/data/settings.ts, engine/ui/data/fake.ts, engine/ui/data/api.ts, instances/divided-world/index.ts, instances/divided-world/ui/index.ts

Spec:

1. **The file, and no flag.** `clientMetadataPlugin({ site, name, providers })`, a Vite plugin: its `generateBundle`, called
   with a context whose `emitFile` is recorded, emits one asset named `oauth-client-metadata.json` whose text parses to
   `clientMetadata(site, name)`, and `engineFlags.names` does not hold `connected-accounts`. Red on main.
2. **No file without atproto.** With `providers` of `['discord']`, and with `[]`, it emits nothing, and with `['atproto']` it
   emits one. Red on main.
3. **Reachable as deployed.** With Vite's mode `production` (`vi.stubEnv('MODE', 'production')` before the app is
   imported), `/sign-in` has "Continue with Discord", and the demo player's Settings has "Connected accounts". Red on main.
4. **The grant** (`supabase/tests/1021-connection-grants.acceptance.sql`): `authenticated` can call `my_connections()`; `anon`
   cannot; neither can call any other function of 1000. Red on main.

Acceptance: `tools/client-metadata.acceptance.test.ts`, `web/src/App.connected-lift.acceptance.test.tsx`, `supabase/tests/1021-connection-grants.acceptance.sql`; by eye: the whole way in with each provider on the deployed site, after the release.

## Review focus

- **The one check that matters most**: that a DID is believed only from the server its own document names. Task 3's case 8
  holds it; any change of the package's version runs it again.
- **`generate_link` makes a login** for an address with none (§3). Look for any path that could ask it for an address the
  database did not just name.
- **The waiting claim**: nothing may tie it to an address, and nothing may claim it for a session that was there before it.
- **What a provider says back** reaches no log and no page: an `error_description`, a package's error message, a URL.
- **A player's own trip, twice**: two tabs, Back from the provider, a reload of `/connect`, a double press. Each ends in a
  sentence or a sign-in, never a blank page.
- **The guarded fetch is the only way out** for an address a player chose: the package must be given no plain `fetch` but
  the DNS one.
- **The package in the deployed bundle**: the first release after Task 5 is the first to deploy one. `connect` is its own
  function so that a failure there leaves sign-in by code alone, but a failed deploy stops the release: check the build's
  log for that step before the next PR merges.
- **The phone**: the Discord app may take over the address and come back to another browser. The sentence there must be
  enough to go on with.
- **Two releases at once**: an old page against the new function, and a new page against the old, are both only dark until
  Task 8, whose functions deploy before its site.
