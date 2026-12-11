# Map mod data from poe.re

`mapmods.json` (map mods and their short stash-search codes) and `trade_ids.json` (map mod → trade site stat id)
are generated data from [poe.re](https://poe.re) by Vegard Veiset (https://github.com/veiset/poe.re), used
under its data terms (fine for your own tools; credit poe.re; cache the files; send a User-Agent).
The game text belongs to Grinding Gear Games.

These copies are only a fallback: the app downloads the current files from https://data.poe.re
(once a day, User-Agent `poe-filter-editor/0.1 (local app)`) so they follow game patches.

## PoE 2 (11 Dec 2026)

`poe2/waystone.json`, `poe2/tablet.json` and `poe2/relic.json` (waystone, precursor tablet and Sanctum relic mods with
their stash-search codes) and `poe2/*_trade_ids.json` are the same kind of generated data from poe.re's PoE 2 side
(patch 0.5.5.10 copy, taken before the 1.0 launch). Same terms, same daily download (`current.poe2.patch`).
Only the data is used: the search text is made by our own code (`core/src/poe2search.rs`), not poe.re's.
