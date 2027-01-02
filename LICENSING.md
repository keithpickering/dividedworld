# Licensing

This is the one map of who may do what with what is in this repository. It is current, and it points to the lists that
hold the details instead of copying them. The terms are the owner's choice, written carefully; they are not legal
advice, and a lawyer's read is worth having before anyone relies on them beyond a fan community's reuse.

Copyright (C) 2026 Keith Pickering and the KayfaBB contributors.

## The engine: AGPL-3.0-or-later

KayfaBB is free software under the GNU Affero General Public License, version 3 or, at your option, any later version.
The full text is `LICENSE`. Anyone may use, change, share and sell it. Whoever receives a copy gets the source under the
same license, and whoever runs a modified KayfaBB for users must offer those users its source (AGPL section 13).

These paths are the engine: `engine/`, `supabase/`, `tools/`, `web/`, `e2e/`, `scripts/`, the root configuration files
and folders (`.github/`, `.storybook/`, `.impeccable/`), and the repository's own documents and skills (`docs/`,
`specs/`, `.claude/`, `CLAUDE.md`, `README.md`, `PRODUCT.md`, `spec.md`). The engine's own pictures, such as the card
template, are under the same terms.

## Divided World: AGPL-3.0-or-later or CC BY 4.0, your choice

Everything Divided World made in `instances/divided-world/` (its code, its words, its pictures, its prompts and its
personas) is offered under the AGPL-3.0-or-later or under Creative Commons Attribution 4.0 International
(https://creativecommons.org/licenses/by/4.0/legalcode), whichever you pick. The preferred credit is
"Divided World (https://dw.gripe)". The instance's own statement is `instances/divided-world/LICENSE.md`.

The card art already published under CC0 stays CC0, and a CC0 dedication cannot be taken back from copies already out.
The scenes for it, scripts and one Blender file, are CC0 too, where the "Scene scripts for the card art" row of
`instances/divided-world/licenses.json` lists them; the modules they share are under the dual offer above.
New art may name its own terms in its `art.json`; art offered without other terms comes under the dual offer above.

## Files with their own terms

Some files are not ours to license, or carry terms of their own: fonts, sounds, photographs from Wikimedia Commons, and
some fan art. Where a file's terms differ from its layer's, they are declared beside it, in an `art.json`, a
`sounds.json`, a `CREDITS.md` or a `licenses.json` (`engine/licenses.json`, `instances/divided-world/licenses.json`).
Five folders of code carry their own license file instead: `engine/system/tokenizers/gpt2/` (modified MIT, its
`LICENSE`), `engine/ui/button/phosphor/` (MIT, its `LICENSE`), `instances/divided-world/ui/prose-icons/` (MIT, its
`LICENSE`), `instances/divided-world/ui/chromium-compressor/` (BSD 3-clause, its `LICENSE`; a port of Chromium's
audio compressor, used only to render the glass sound files offline) and `.claude/skills/impeccable/` (Apache 2.0, its `LICENSE`). The button and alert icons in `engine/ui/button/phosphor/` ship to every reader's browser, so the engine credits them
itself on `/license`, in every instance; Divided World's prose icons in `instances/divided-world/ui/prose-icons/` are
its own choice, so its credits list them there. `tools/check-licenses.mjs` refuses a media file that none
of them declares. Each instance's License & credits page, at `/license`, lists them for players.

The Bluesky butterfly and the Discord symbol in `engine/ui/account/providers/` are the marks of Bluesky Social, PBC and
of Discord Inc., downloaded from https://bsky.social/about/support/icons and https://discord.com/branding and used
unmodified. They are their owners' and are not offered under our terms.

Divided World's sounds were made with ElevenLabs and are used here under ElevenLabs' terms; they are not offered for
reuse. Fan art that uses Nintendo's characters or marks does not license those, and the Snuckles image grants no rights
in the Snuckles character.

## What is not offered

`docs/research/` holds captures of other sites and works made for research. They are records, kept for what they show,
and are not offered under any license here.

## Names

Neither license grants the names "KayfaBB" or "Divided World". Forks are welcome and may say they are based on KayfaBB
or Divided World, but may not present themselves as the official KayfaBB or Divided World.

## Contributing

A contribution is licensed under the terms of the folder it lands in, or the terms its own declaration names. See
`CONTRIBUTING.md`.
