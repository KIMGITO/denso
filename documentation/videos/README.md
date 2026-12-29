# How-to video scripts

One file per video: `NN-<slug>.md` (NN = order in the playlist). Design:
`docs/superpowers/specs/2026-12-29-howto-videos-design.md`.

Front matter: `title` (at most 100 characters), `description`, `section` (the user-guide section it
comes from), `youtube` (the link, once uploaded; blank before).

Then one block per step, in order:

    ## Step: <id>
    Chapter: <optional: starts a YouTube chapter>
    Shown: <what is on screen>
    Say: <the narration>

After editing, run `npm run videos:catalogue` (builds `catalogue.json`; `npm test` checks it is up to
date). The video tool in `~/Projects/denso-ads/howto` reads the catalogue. When a screen changes, update
the script and rebuild that video in the same change (documentation rule).
