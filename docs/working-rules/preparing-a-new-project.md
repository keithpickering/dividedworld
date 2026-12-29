# Preparing a new project

Incident. On 2026-12-29 the owner asked what stood between the test project and the final instance, and how much of the
README's runbook a session could do. Most of the dashboard work could be done through Supabase's, Resend's and Netlify's
own interfaces, but every step was reserved for the owner, whatever it touched. An unseeded project holds no player, no
season and no words, so a mistake in one costs a rebuild and nothing else. The permission stops where that stops being
true: at the seed, which opens a season, and at whatever the nightly release or a player can reach. The schema push stays
the owner's too: a cloud session could not reach the database's own port that day. Reading the runbook against the code
also found it had lost the mail functions' two secrets, the CAPTCHA and the address players' appeals go to.

The owner's words. "How much of the runbook can be automated if I add necessary secrets to the session environment
first?" and, to the offer of a PR that fixes the runbook and drafts this permission for approval, "Yes let's fix up the
runbook." (the owner, 2026-12-29).
