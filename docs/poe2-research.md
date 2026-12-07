# PoE 2 tools research (7 Dec 2026)

Three web research passes (overlay apps, websites, game mechanics). Reddit was blocked to the tools; threads worth
pasting are listed at the end. Re-check after **PoE 2 1.0 / "Conquerors of Wraeclast" on 11 Dec 2026** (Acts 5-6,
Shadow and Duelist, atlas tree cut to ~70 nodes, commanders that run waystones, 100 castles, new crafting).

## Ideas, ranked (merged from all three)
| # | Idea | Who has it | Effort |
|---|------|-----------|--------|
| 1 | Waystone / tablet / Trial of Chaos mod danger check on Ctrl+D (per-build red/amber/green marks, overall rating) | Sidekick, PoE2 Oracle, Exile UI | S-M (reuse PoE 1 map check) |
| 2 | Waystone / tablet / relic / rare-item regex maker in the Searches window (50-char limit) | poe2.re (github.com/veiset/poe.re) | S-M |
| 3 | Price tiers for PoE 2 filters from exchange + unique prices | poe2filter.com | S (reuse PoE 1) |
| 4 | Loot value per map and per session, best map, waystone mods vs. results, Delirious % vs. loot | DillaPoE2Stat, Exile UI, PoE Overlay II | M (on our tracker) |
| 5 | Price trend / 7-day chart on price checks (sell now or hold) | poe2scout API (free, MIT), PoE2 Oracle | S |
| 6 | Currency exchange fair-rate helper and flip finder | Maxroll guide, PoE2 Oracle | S-M |
| 7 | XP per hour / time to level HUD from Client.txt | PoE2 Oracle, Exiled Exchange 2 | S |
| 8 | Affix tiers and unrevealed mods in the price window; "what if" price after runes/augments | Exiled Exchange 2 (Item Editor V2) | S-M / M-L |
| 9 | Farming strategy ranking ("Tonight" for PoE 2), profit per hour at live prices | Farm of Exile | M, after 11 Dec |
| 10 | 1.0 commander / stronghold timers | new league | M, wait for patch notes |
| 11 | Endgame progress checklist (gates, towers, citadels, pinnacle keys) | fan guides | M, 1.0 changes it |
| 12 | Price lists: omens, runes, soul cores, essences, Wombgifts, ritual rewards | poe.ninja | S |
| 13 | Crafting route/cost planner, "next craft step", open in Craft of Exile | POE2HTC, craftgaz, PoE2 Oracle | S (link) to L |
| 14 | Sekhemas trial helper (boons/afflictions, run log), gemcutting hints in levelling | Exile UI | M |
| 15 | Whisper panel with invite/trade/thanks, sales history | poe2k, Poe-Lurker | M |
| 16 | Atlas map-node overlay (layout, boss, past runs) | Exile UI Statlas | L (screen reading) |
| 17 | PoE 2 atlas tree planner with creator presets | Maxroll, Mobalytics | L, after 11 Dec |

Don't copy: memory readers / automation (POEFixer, GameHelper2, Hiveblood) break the rules. One key = one chat command.

## Data sources
- poe.ninja PoE 2 economy: `/poe2/api/economy/leagues`, `/poe2/api/economy/exchange/current/overview?league=&type=` (builds API is internal).
- poe2scout: api.poe2scout.com (swagger), wants a contact User-Agent for heavy use.
- poe2db.tw (mods, waystones, tablets, tools directory: https://poe2db.tw/us/Tools), RePoE.
- GGG froze new OAuth apps: keep POESESSID for stash/character reads.

## PoE 2 Client.txt facts
- Area: `Generating level 20 area "G1_town" with seed 1`; name on `[SCENE] Set Source [Clearfell Encampment]` (skip `(null)`).
  **PoE 2 never writes "You have entered"** (fixed in `journey::parse_line`, 7 Dec).
- Ids: campaign `G{act}_{n}` (`G4_11_1a`), towns `G1_town`, interlude `P1_1..4` / `P1_Town`, hideouts `HideoutCanal` etc.,
  Sekhemas `Sanctum_4_Foyer_1`, maps `Map<Name>` (`MapSavanna`). Wiki Cargo `areas` table has is-map / is-hideout.
- Level-up `: Name (Ranger) is now level 3`; death `: Name has been slain.`; passive points, quest rewards,
  whispers, `Trade accepted.` are logged. No trial-result line.
- Trackers worth reading: github.com/DoofDilla/dillapoe2stat, Exiled Exchange 2 XP tracker.

## Tools seen
Exiled Exchange 2, Sidekick, Exile UI, PoE2 Oracle, PoE Overlay II, poe2k, DillaPoE2Stat, Path of Levelling 2,
Xiletrade, Poe-Lurker, ExileCompass; sites poe2db, poe.ninja/poe2, poe2scout, poe2.re, Maxroll planner, Mobalytics,
Craft of Exile, POE2HTC, craftgaz, Farm of Exile, poe2filter.com, PoB PoE2, Savecraft (PoB in Claude/ChatGPT chat).

## Reddit threads to paste (blocked to us)
- https://www.reddit.com/r/PathOfExile2/comments/1ik79i1/ (poe2.re waystone regex update)
- https://www.reddit.com/r/PathOfExile2/comments/1jgi19d/ (Exile UI campaign tracker)
- https://www.reddit.com/r/PathOfExile2/comments/1jqz0i8/path_of_exile_2_levelling_overlay/
