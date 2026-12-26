Record, written 2026-12-26.

# Trial: calling Claude with no Anthropic key

The question: can an Edge Function call Claude with no Anthropic key, by signing in to its own project's Supabase Auth
and trading that token through Anthropic's Workload Identity Federation? Each side documents its half; neither documents
the pair. `trial.ts` is the whole trial, one function deployed by hand and deleted afterward.

## In the Claude Console, once

Under **Workload identity > Connect workload > Custom OIDC**:

| Field | Value |
| --- | --- |
| Issuer URL | `https://bjohvgmfouioehzmktbm.supabase.co/auth/v1` |
| Key source (JWKS) | discovery |
| Subject | `e9bbcd26-794c-43c6-b994-b5034484fac6`, exactly, with no `*` |
| Audience | `authenticated` |
| Service account | a new one, `divided-world-trial` |
| Workspace | one workspace, with a low spending limit if it is the trial's own |
| Scope | `workspace:inference` |
| Token lifetime | 600 seconds |

The subject is the robot login's id, chosen before the login exists. The subject is what keeps players out: every player's
token has the same issuer and audience, so a rule without the exact subject would accept them all.

The run needs three ids, none of them a secret: the rule's (`fdrl_...`), the organization's (a UUID), and the workspace's
(`wrkspc_...`).

## The run

1. Deploy `trial.ts` as `keyless-trial`, with the platform's JWT check off, since it checks the `kayfabb_jobs` key itself.
2. Call it from the database, as the scheduled jobs are called, so the key never leaves Vault. The body is
   `{"organization": "...", "rule": "fdrl_...", "workspace": "wrkspc_..."}`.
3. Read the answer from `net._http_response`: each step, its status and its time.
4. Call it with `{"remove": true}`, which deletes the robot login, and delete the function. The owner archives the rule,
   the issuer and the service account in the Console, or keeps them for the build.

It adds one login to the live project, with no game account, at an address under `.invalid`, which can receive no mail. It
makes one Haiku call, which the ledger does not record.

## What it settles, and what it does not

It settles whether Auth's token is accepted, the times of the three requests a cold start would add, and whether Auth's
token has a `jti` (with one, each token can be traded once). It does not settle how often functions start cold, which
decides whether Auth's 30 checks per 5 minutes per IP is enough or the token needs a shared cache.
