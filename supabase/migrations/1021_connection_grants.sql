-- Signing in with Bluesky / atproto and Discord lights (docs/plans/2027-01-01-connected-accounts-plan.md, Task 8). my_connections() (1000), the one read of a connection a
-- player has, is granted to a signed-in player: Settings lists what their account has connected, each by its provider and date. It takes no argument and reads auth.uid()'s rows
-- alone, so it says nothing of anyone else. Nobody else is granted it, and no grant on a table or on another function changes: connecting, claiming and disconnecting stay
-- the connect function's (the service role's).
-- Ways out: it adds no state; a connection ends by disconnect_account (1000), which Settings asks the connect function for.
-- A busy instance: one account's rows, at most one for each provider.

grant execute on function my_connections() to authenticated;
