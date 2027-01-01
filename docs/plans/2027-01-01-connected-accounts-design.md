Record, written 2027-01-01.

# Signing in with Bluesky / atproto and Discord: design

A player may connect an account they already hold somewhere else and sign in with it. Two providers come first: Bluesky,
which means any account on the AT Protocol (atproto), and Discord. Settled with the owner on 2027-01-01. It answers the
Google, Discord and passkey issue (#2493) for the providers it builds; passkeys stay with that issue.

## 1. What was decided

1. **A provider signs you in and comes along when you register.** Everyone still registers with an email address and
   confirms it once, and the emailed code always works. Weighed and turned down: a provider only for signing in, connected
   from Settings alone (a newcomer would meet it too late to gain from it); and a provider in place of an email (no way to
   write to a player whose login is lost, and the one-address rule would have nothing to hold).
2. **Bluesky / atproto and Discord.** Google is left out: it adds little for this community, and a Google account often
   carries a real name. It would be one more adapter (§3).
3. **Every atproto server counts, not only Bluesky's.** The sign-in goes to whichever server holds the player's account.
   The button says "Continue with Bluesky / atproto".
4. **The email form stays first.** Below it, a ruled line, "Or use an account you have connected.", and the two buttons.
   Turned down: provider buttons above the form, since most players have connected nothing.
5. **One short step for Bluesky / atproto, the same for everyone**: "Your handle", then Continue; under it "Don't know your
   handle? Go to Bluesky", which starts at Bluesky's own server with no handle. Discord needs no step.
6. **Both logos are used, unmodified, without asking first.** The owner chose this knowing that Bluesky's trademark page
   asks for written permission and that Discord's guidelines do not plainly cover a button like this one. `LICENSING.md`
   says the logos are their owners' and not offered under ours.

The approved layout is `docs/research/2027-01-01-connected-accounts/signin-A-desktop.png` and `signin-A-phone.png`. They
were drawn before the label, the logos and the handle step were settled: the words here win.

## 2. The rules of a connection

- One Bluesky / atproto account and one Discord account for each player's account. A provider's account belongs to one
  account here.
- What is kept: the provider's permanent id for the account (an atproto DID, a Discord user id) and the date. No name, no
  picture, no address and no token. Settings says "Connected January 1, 2027" and not which handle.
- An address a provider reports is never asked for, read or matched. A server anyone can run could claim any address.
- The player gets a short email whenever one is connected or disconnected.
- It is shown to the player alone, in Settings. Nothing is on the board, in a profile or in the log.
- An export carries the connections, and an import brings them back. Discord's ids are the same for every app, and a DID is
  everyone's, so they work on the new instance once it has its own Discord app.
- Connecting one that another account holds is refused, "That Discord account is already connected to another account
  here.", and raises a flag for admins on the links page, beside the network and vote-feeding signals. For 30 days after a
  disconnect (`linkSignals.networkDays`) a keyed fingerprint of the id is kept, so that moving one from account to account
  raises the same flag. The move itself is allowed: a flag is a hint, never a ruling.

### Pressed by someone with no connection

On Sign in the page says "No account here uses this Bluesky account yet" and offers **Register** and **I already have an
account**. Either way the connection is made once the player has proved their email address with the code or its link. On
Register the player goes straight to the form, which says the account will be connected.

**Only in the same browser.** The waiting connection is held by a secret in the browser that did the provider's step, and
never by the email address. Otherwise this would work: an attacker presses "Continue with Bluesky" with their own account,
then fills in the form with a victim's address; the victim uses the code they were sent, and the attacker's Bluesky account
opens the victim's account from then on. Entered in another browser, the code signs the player in and connects nothing.
The form says what is waiting and offers "Don't connect it", so that a person at a shared computer sees what the last one
left. It lapses after an hour.

## 3. How it works

**Supabase Auth's own providers are not used.** Discord is one of them, but its sign-in goes around the door (the
application, the limits, the throwaway check), makes a login for anyone, and keeps the person's name and picture. Its
custom providers need one fixed server and a client secret; atproto has neither. So a new edge function, `connect`, runs
both, and Auth is asked only for the session at the end.

`connect` is its own function and not part of `account`: it is the first function here to use a package, and a fault in
that package must never stop the emailed code.

1. `begin` asks the provider's adapter for the address to send the browser to, and keeps the attempt for ten minutes under
   two keys: the provider's `state` and a secret the browser holds. Both are kept as digests.
2. The provider sends the browser back to `/connect` on the site, which posts what came back with its secret to `finish`.
   The attempt is used once. Without the secret of the browser that began, it is refused, so a link someone else sends does
   nothing.
3. The adapter answers the permanent id and the tokens are dropped. A connected id signs in. An unknown one is answered
   with a claim, a second secret, for §2.
4. Connecting from Settings goes the same way, bound to the account that began it.

**The session.** Auth's admin `generate_link` makes a one-time link for the login's own address and sends nothing; its hash
goes through the same check as the emailed link's. Tried on 2027-01-01 against Auth v2.189.0 with the CAPTCHA on: it signs
in, and a barred login is refused as `user_banned`, as after a code. Three things it does that the build must hold:
- For an address with no login it **makes one**. So it is asked only for a login the database named, and its answer's id is
  compared before the link is used.
- A second link ends the first, so of two presses at once one fails. The function asks once more.
- It ends a code already emailed to that player. They are signed in, so the code is not missed.

**atproto.** The official client, `@atproto/oauth-client`, does the protocol: finding the server from the handle, the
pushed request, the one-time key and its server nonces, and the check that the server answering is the one the account
names, without which any server could claim any account. Tried the same day in Supabase's function runtime (v1.77.8)
against a stand-in server: from a handle and from a server it signs in; a server claiming another's account, and an answer
from another server, are refused. Writing our own was turned down: that last check is easy to leave out, and nobody would
notice. We ask for the `atproto` scope alone, which says who the account is and nothing more. An atproto app is known by a
public file at its own address and has no secret, since we keep no token.

**A player chooses the server our function calls**, so those calls go through a guarded fetch: HTTPS on its usual port,
never an address on a private network, no redirect, five seconds, and half a megabyte. An address is looked up before the
call and could in principle change between the two. What closes that is HTTPS: a private service has no certificate for the
attacker's name.

**Discord** is an ordinary OAuth app with an id and a secret, kept as function secrets, asking for `identify` alone.

## 4. The masks

- `begin` answers from what was typed and the provider alone, before anything here is looked up.
- "No account here uses this Bluesky account yet" and "already connected to another account here" are told only to a person
  who has just proved the provider's account is theirs. They learn that an account they hold is connected here, and
  nothing of whose it is.
- `finish`, `claim` and `disconnect` are held to the door's answer floor (`ANSWER_FLOOR_MS`).
- The connections, attempts, claims and fingerprints are readable by no player; a player reads their own connections'
  provider and date through one function. An admin sees a flag with its two accounts and the provider's name, never the id.
- The fingerprint is keyed with the function's secret: Discord's ids can be counted through, so a plain digest hides
  nothing.
- No log line holds an id, a handle, a code, a secret or a provider's answer.
- What a provider learns: that this person signs in to this site. Looking a handle up tells the public DNS service and the
  player's server the same.

## 5. The ways out

| State | Its way out |
|---|---|
| Connected | Disconnect, one press, in Settings. The email still signs in, so nobody is locked out by it. |
| The provider is down, refuses, or the player cancels | Back to Sign in with one plain sentence and the email form, or to Settings where it began there. |
| The provider's app returns to another browser | `/connect` says it did not finish, and where to start again. |
| A waiting connection | The code, "Don't connect it", or an hour. |
| Held by another account | Said plainly. The player signs in to the other account and disconnects it there, or asks an admin. |
| The player lost the provider's account | The emailed code. |
| Barred | The same locked screen as after a code, and its appeal. |
| A provider's service ends for good | The instance drops it from its list; the connections are harmless rows. |

## 6. The layers

The engine has the function, the adapters, the screens, the labels and the logos: nothing in them is Divided World's. An
instance names the providers it offers in `Instance.providers`, and with none it looks as it does today. That list is the
one new interface. Divided World names both. Another provider later is an adapter, a row in the engine's table and a logo.

It is the list in code and not a setting, because turning a provider on also takes an app registered with it.

## 7. What is dark

One flag, `connected-accounts`, covers the buttons, `/connect`, the Settings row, the public file and the function until the
last PR. Before that the function refuses, and the player's read is granted to nobody. Connecting and disconnecting arrive
in the same PR.

Before the lifting PR merges the owner registers the Discord app (the README's steps, written by that PR) and saves its id
and secret. Without them Discord's button answers "Signing in with Discord is not working right now. Use your email." and
everything else works. Bluesky / atproto needs nothing from the owner.

## 8. At a busy instance

Every read is one probe by key: a connection by provider and id or by account, an attempt or a claim by its digest. Lapsed
rows are removed as new ones are written, by an indexed time, each once. `begin` is the one call a stranger can make that
sends requests elsewhere, so it is counted for each network in the door's own counter.

## 9. Open

- **Discord's clear space and least size.** Its brand book did not open in this session. The plan keeps half the logo's
  width clear on every side, at 20 pixels high; the owner compares that with the book.
- **A server someone else runs.** Connecting an account on a small atproto server trusts that server, as an email address
  trusts its host. Nothing on the page says so, and no one asked that it should.
- **Passkeys**: #2493.
