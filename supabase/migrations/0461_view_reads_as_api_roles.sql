-- The views a client reads may call the functions they call (the owner's report of 2026-11-28: "I'm seeing the moderation log fail to load"; the deployed log: `permission denied for function staff_request_days`).
-- A function a view calls is checked against the user reading the view, not the view's owner, so a view granted to a role is only readable by it if that role may execute each function the view calls.
--   1. staff_request_days()  executable by anon and authenticated. moves_log (0424, section 4) computes a waiting request's `lapses_at` with it, and 0424 had revoked it from both, so every read of moves_log by
--                            a client was refused once 0424 landed, the moderation log's included. What it answers is one setting, staffRequests.daysMost (3 where the setting is not there yet), the same for every
--                            caller and computed from no private fact; moves_log already shows it to anyone, as `lapses_at` less the request's `at`.
--   2. move_expires_at(uuid) executable by anon too. moves_log and bars_now, both granted to anon on purpose (0046, 0129: a Boss's moves and a board's bars are computed from Acts anyone can read), read a move's
--                            end through it, and 0129 had granted it to authenticated alone, so a visitor's read of either was refused. What it answers is the end of a move Act, from the move's own payload
--                            and an appeal's ruling on it, both public Acts, and nothing for any other id: the expires_at column both views already show a visitor.
--                            Any id a visitor could pass, a signed-in player has been able to since 0129, and anyone may sign up, so the grant widens no one's reach past what authenticated already had.
-- The view reads the setting through its function and not a copy of the read, so the setting stays read in one place. supabase/tests/0461-view-reads-as-api-roles.sql reads every view granted to anon or
-- authenticated as that role, and checks every function each one calls against its reader in the catalog, so a view that calls a function its reader cannot execute fails the suite.
-- No setting changes. Nothing else changes.

grant execute on function staff_request_days() to anon, authenticated;
grant execute on function move_expires_at(uuid) to anon;
