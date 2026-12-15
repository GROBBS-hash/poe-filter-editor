# Handoff: where the PoE Filter Editor is at

Read this first in a new session. The owner (GROBBS) is non-technical: keep updates short, plain English, no code jargon.
He tests on Windows by running `Start editor.bat`, which pulls from GitHub every 30s and rebuilds (`npm run tauri dev`),
so **commit and push after every change** (end commits with the attribution lines the session gives you).

## PoE 2 1.0 launch watch (11 Dec 2026, launch 19:00 UTC)
Work is on branch `claude/confident-thompson-axccwg`. Two scheduled tasks drive it: "PoE 2 launch watch (hourly)"
(:30 each hour until 01:00 UTC 12 Dec) and "PoE 2 1.0 just launched: verify filter" (once, 19:20 UTC).
**If GROBBS starts a new cloud session to take this over** (the old one showed up under his ironscape-optimal repo):
find both tasks with list_triggers, recreate each with the same name, schedule and prompt pointed at the new session
(create_trigger with no session id), then delete the old ones. Re-clone NeverSink's PoE 2 filter to
`/home/user/neversinkdev/neversink-filter-for-poe2` (`GIT_LFS_SKIP_SMUDGE=1 git clone --depth 50 ...`).
Last seen: NeverSink PoE 2 a7d1650 (1.0.0a, 11 Dec 22:21 UTC), PoE 1 8.21.2 (30 Nov); checked 13 Dec, his app's copies are byte-identical. Before that: e19f653 (1.0.0, 11 Dec ~16:30 UTC); poe2db Version_1.0.0 "Updates for" 10/12 and 11/12 (NZT) read, nothing to change;
poe.ninja PoE 2 leagues only Standard/Hardcore. **Challenge list filled 09:35 UTC 11 Dec** (version 2; on main since 11:40 UTC, GROBBS said yes, commit d7d8d2f touches only that file).
Waiting on GROBBS: the Exiles Base link (to re-check its searches).

## Installer and updates (from 21 Nov 2026)
- `tools/release.ps1 -Notes "…"` (PowerShell 7) bumps the patch version, builds the NSIS installer (per-user, no admin),
  signs it with `%USERPROFILE%\.tauri\poe-filter-editor.key` (no password; **never commit it, losing it means installed
  editors can't take updates**), commits "Release x.y.z", and publishes GitHub release `vx.y.z` with the installer and
  `latest.json`. First release: 0.2.0.
- The installed editor (`src-tauri/src/updates.rs`, release builds only) checks
  `releases/latest/download/latest.json` 20s after start and every 3 hours, downloads a newer version in the
  background, and shows "Version x is ready · Restart to update" at the top of the main window (`UpdateBar` in App.tsx).
  It never installs or restarts by itself (he hated pop-ups mid-game).
- Once he has switched to the installed editor: release after each finished change he should get (a few small
  changes can share one release). `Start editor.bat` / `npm run tauri dev` stays the dev way; don't run both at
  once (hotkeys clash, both write the same settings folder).

## Name and icon (21 Nov 2026)
The app is now called **PoE Lodestone** on screen: window title, gold title bar (gem symbol in `MainTitleBar`),
sidebar, tray tooltip, page title. New icon: `app-icon.svg` (gold lodestone + compass needle); regenerate every size
with `npx tauri icon app-icon.svg`. **Deliberately unchanged:** `productName` ("PoE Filter Editor") and `identifier`
in tauri.conf.json, so updates keep installing over the same program and settings stay in the same folder. Changing
productName makes the NSIS installer put a second copy beside the old one; switch it later together with a one-time
fresh install (uninstall old, install new), and tell GROBBS first. The repo/folder name also stays.

## PoE 1 and PoE 2 (from 7 Dec 2026)
Title bar switch (auto from the game window). Each game has its own filters, builds, tracker data, wishlists etc.
(`game_dir`: PoE 2's files in the data folder's poe2). PoE 1-only pages hidden in PoE 2 (`POE1_ONLY`).
**PoE 2 feature research and ranked ideas: `docs/poe2-research.md`** (PoE 2 1.0 launches 11 Dec 2026).
**0.2.206 (13 Dec):** Price window: a plain white base shows the uniques an Orb of Chance could make, with pictures and prices (Mageblood on a Utility Belt in PoE 2).
**0.2.205 (13 Dec):** price window leads with what sellers really ask (1 chaos, 1 alch) plus PoE 2 rates; Tiers > Gold grouped (In maps / While levelling / All other gold), plain names, one look per pile size.
**0.2.204 (13 Dec):** gold edits no longer write `Class == "Gold"` (PoE 2 refused the whole filter); a filter built on its own file (FilterBlade) keeps that file's sounds when moved onto NeverSink (`carry::sounds`); NeverSink downloads count any change, not only a new VERSION.
**0.2.203 (13 Dec):** hotkeys swallowed by a low-level keyboard hook (key_hook.rs) so the game never sees them; Ctrl+D no longer walks right with WASD.

**0.2.202 (13 Dec):** guide gems tagged with weapon set I/II/both (gemSets in GuideParts.tsx; unmarked stages borrow from the writer's other stages).

**0.2.201 (12 Dec):** PoE 2 weapons: per-element damage lines read, Physical/Elemental/Total DPS rows; PoE 2 searches use equipment_filters (trade_api::for_game).

**0.2.200 (12 Dec):** travel nodes no longer tagged as weapon set points (cleanSets drops main-tree nodes from Mobalytics set lists).

**0.2.199 (12 Dec):** weapon sets clearer: notables list names each set's smalls (setPlan in treeSets.ts, test in tools/treeSets.test.ts); tree buttons show one weapon set at a time.

**0.2.198 (12 Dec):** panels keep their layout after a minimised start (breakpoint from width, not lagging state); F10 resizable with a size per tab; tidier Make a search.
**0.2.197 (12 Dec):** guide changes in detail (guideWatch.stageDiff; "changed" stage tags and a What changed box, also in F6); F10 Make a search tab (the whole Stash searches page, window grows to 1120x860 and stays on screen).
**0.2.196 (12 Dec):** shared Panels.tsx; Home and F7 atlas window as panels; hide/show panels; F6 guide in-game layout (guide-panels-game-v1); F6 width re-measure fix.
**0.2.195 (12 Dec):** F6 shows the Mobalytics guide when there is no PoB build (GuideInWindow.tsx); open_editor hides the F6 window first.
**0.2.194 (12 Dec):** editor window comes back maximised after a restart behind the game or from the tray (win_place::bring_up, restore-to-maximised when minimised).
**0.2.193 (12 Dec):** guide tree hover box works inside the panels again, styled like Solved Exile (portal to the page).
**0.2.192 (12 Dec):** a line between a weapon set I and a set II passive is no longer coloured.
**0.2.191 (12 Dec):** guide tree in the game's colours: weapon set I red, II green; new this stage bright blue, take back pink.
**0.2.190 (12 Dec):** guide tree panels keep their size across stages, stage without a tree shows the last one with a note, weapon set I (blue) / II (purple) points tagged on the tree and in Notables.
**0.2.189 (12 Dec):** price check falls back to in-person sellers when instant buyout finds none (new league's first hours). Note: gh is only signed in inside Claude's private AppData, so price_tick.rs can't ask GitHub until he runs gh auth login himself.
**0.2.188 (12 Dec):** merged claude/confident-thompson-axccwg: PoE 2 act timer reads PoE 2's log, Nebula/Sunprism styles, Waystone tiers, PoE 2 challenges + rewards (main's own versions kept where both had the same feature).
**0.2.187 (12 Dec):** PoE 2 1.0 class renames when filters are written (Socketable -> Augment, exact Jewel/Logbook), so pre-1.0 filters load.
**0.2.186 (12 Dec):** PoE 2 Shadow and Duelist presets; guide "Check for changes" at the top; guide panels follow the page width.
**0.2.185 (12 Dec):** Build guides keep themselves up to date (guideWatch.ts: background check of the Mobalytics guide every 3 minutes, says what changed; "Check for changes").
**0.2.184 (12 Dec):** My build guide as panels he drags and resizes (Reset layout), PoE 2 guide tree with GGG's own node art (TreeCanvas), clickable notables, one-click Send to Solved Exile.
**0.2.183 (12 Dec):** PoE 2 1.0 item types in presets (Daggers, One/Two Hand Swords, Traps; "Shields" split into Tower/Crest Shields and Targes, old "Shields" Class lines rewritten in profiles.rs so filters load). Safety net limit per game with its own currency (hide_guard_unit, hide_guard_poe2, hide_guard_poe2_unit; src/SafetyNet.tsx), also a Home tile.

**Regex and tools site: https://exilesbase.com/** (11 Dec 2026, his pick; NOT poe.re). Use it for the PoE 1 and PoE 2
regex work (maps, waystones, stash, vendor), and take whatever other tools from it fit Lodestone.

## Design notes (impeccable plugin, from 21 Nov 2026)
GROBBS uses the `impeccable` design plugin for UI polish. `PRODUCT.md` (repo root) holds the product facts it reads:
public release planned, "one app for everything", PoE 1 and PoE 2. No DESIGN.md yet (`/impeccable document` would
record the current look).

## What the app is
Tauri 2 + React/TS desktop app with a Rust core crate (`core/`, `filter-core`) for Path of Exile loot filters, plus
in-game overlays. Built on NeverSink's filters (tags `$type->… $tier->…`), user changes stored as rules that survive updates.

## Hotkeys
- **F2** quick edit: the item under the mouse (Ctrl+C in inventory, or reads the ground label + game hover box), shows
  what the filter does, **why** (rule box with "Modify this rule" → opens the main app on that rule), and buttons to change it.
- **F3** batch mode, **F4** reload filter in game, **F5** cycle filters (off by default), **F6** build window (PoB gems/gear/tree).
- **F7** atlas strategy window (`atlas`; While you play → Atlas tree picks which one).
- What each key does, in plain words, lives in one place: `src/hotkeys.ts` (Home's "In game" card, Settings → Hotkeys,
  Help and the sidebar's gold key badges all read it). Change the wording there, not in the pages.
- **Ctrl+D** price check (new, own window `trade`). Changeable in Settings; skipped quietly if another app owns it.
- **Alt+F** price search (26 Nov, window `pricesearch`): type an item name, see its price. Not Ctrl+F on purpose: that is
  the game's own stash/inventory search (he asked for Ctrl+F; ask him before switching it). Changeable in Settings → Hotkeys.
- **` (backtick)** brings the editor's main window to the front (26 Nov, he asked; `key_editor`, clearable). Like every key it's
  only held while the game or one of our windows is in front, so ` types normally in the editor and other programs; in
  the game's chat it can't be typed while the key is set.
- **Mercenary check (28 Nov, window `merc`, no key):** comes up by itself (no focus) when a Mercenary talks to you; while it's up, Ctrl+D on its items and gems fills it instead of the price window. Its skills and supports are read off the screen when its window opens after the duel; Ctrl+D on its skill list reads them again, and on a support not known yet learns it from its hover box.
- **Play windows (22 Nov):** **F8** levelling route, **F9** map tracker + XP/h + stopwatch, **F10** saved searches,
  **F11** cheat sheets (Syndicate, blight oils, today's lab layout + his pictures), notes (no key by default), **Alt+W** wiki page of the hovered
  item, **Alt+R** read the altar / remnant / reward screen under the mouse.
  Like the atlas key, a clash or a key another program owns skips just that key with a warning. Clear a key with ✕.

## Done (recent sessions)
- **Presets: build once, two layers, with pictures (11 Dec, 0.2.182; he asked to rework presets/levelling like NeverSink/FilterBlade "for starting a new league… I'm looking for daggers specifically", liked that FilterBlade's campaign part "doesn't adjust all your rules"; picked mock-up B (https://claude.ai/artifact/QFDnByLqSLpTA6kPaBNLWw) plus C's drop preview, clickable to change looks).** FilterBlade (looked 11 Dec): Auto-Adjust has independent Campaign and Endgame parts; class picks preset weapon/armour types with item pictures; campaign extras = vendor rares/magics per act; endgame extras = prioritise picked types, show T4/T5, hide crafting bases < 82, hide rares/magics without a tier. Ours (`src/LevelSetup.tsx`): "Your build" (PoE 2: its 8 classes; PoE 1: build styles; weapon/armour tiles with base art from `src/typeIcons.json`, PoE 1 from poe.ninja's icons, PoE 2 from repoe-fork's art) + **Levelling** switch (as before, now stops at `search::maps_from`: 68 PoE 1, 65 PoE 2) + **Endgame** switch (`search::endgame_rules`, prefix "Preset: Endgame": rares of your weapon and armour types stand out from maps_from, optional hide rares of other weapon types) + **On the ground** preview (Levelling / In maps): click your weapon, armour or rare-to-sell to change its look (`weapon_look`, `armour_look`, `vendor_look`, `endgame_look` in `LevelOptions`; armour and rares to sell keep NeverSink's look until you pick one). PoE 2 gained Talismans. Not done from FilterBlade: T4/T5 and crafting-base options, per-act vendor ranges (still by level).
- **New filter starts on NeverSink's own (kept up to date) by default (11 Dec; he wants a fresh PoE 2 filter for 1.0 that starts as NeverSink's plain Regular, no old edits).** That was already Filters > "New filter (e.g. for PoE 2)…" > PoE 2 > NeverSink's latest filter, Regular > name it > Create filter; but `Setup.tsx` pre-picked the newest NeverSink-looking file in his game folder (his FilterBlade exports), which never gets updates. Now NeverSink's own stays picked and folder files say "(it won't get NeverSink's updates)". NeverSink's PoE 2 repo was still 0.10.4 (15 Oct) at 11 Dec; the hourly check rebuilds strictness filters when his version changes, so the new filter becomes 1.0 by itself (if he moves to a new repo or file names for 1.0, `neversink.rs` URLs need changing: owned by the poe2-launch-watch task).
- **Safety net for items hidden by name (11 Dec, released in 0.2.181; he asked that the economy baseline follow NeverSink: "say something is not worth a lot and it's hidden on my filter, but then his update makes it worth a lot, it should show again").** Hiding a whole tier already follows NeverSink (an item he moves up leaves the hidden tier). Hiding one item by name (Override hide with `BaseType ==`) or moving a base down a tier (MoveBase) didn't. `core/src/guard.rs`: on each NeverSink download that changed, the old and new files are compared per named item (`standing`: best *shown* tier number, and whether one on its own shows; hidden-tier reshuffles like t8 -> t7chance don't count); moved up = the edit is switched off (kept in My edits, `off`). Hourly, after prices: a named hide whose item (or biggest hidden stack, from `StackSize <`) is worth >= Settings > League and prices > "Safety net" limit (`hide_guard_chaos`, default 20c, PoE 2 converted to chaos, 0 = prices off) is switched off too; rares/uniques are left out. The editor shows a bar (`RescuedBar` in App.tsx: "Keep showing" / "Hide it again"); hiding again of a price rescue remembers its worth (`store.kept_hidden`) and it only comes back once it doubles. Notes are in `store.rescues`. NeverSink is now checked every hour (was 6). The note (`RescuedBar`, he asked 11 Dec that it be very clear and stay until answered, never time out) is an amber card above every page, kept in `store.rescues` across restarts and updates until he presses Keep showing or Hide it again. "Why did it come back?" opens `details` (his edit and filter, NeverSink's tier before/after with version, or the poe.ninja price, stack and limit), "Go to your edit" (switches to that filter, My edits, by `rule_label`), "Open its NeverSink tier" (Tiers page), and the other items in that tier (`nearby`: price, "moved up too", "you hide this" with "Show this too" = `rescued_show_too`, switching off his name hide in that filter or its parents). Dry run 11 Dec on his filters: nothing rescued (his named hides are all under 1c); replaying NeverSink 8.21.1 -> 8.21.2 flagged ~246 real promotions in the whole file, none of them his named hides.
- **Build guides from Mobalytics (11 Dec, 0.2.177; he asked to bring in everything a guide writer puts on Mobalytics: searches, what to look for, gems and where to get them, quest rewards):** `src/mobaGuide.ts` reads a guide page's `window.__PRELOADED_STATE__` (GraphQL cache: `poe2State.apollo.graphqlV2.queries[*].state.data.game.documents.userGeneratedDocumentBySlug.data`; stages = the ContentVariants widget's `childrenVariants` paired with `data.buildVariants.values`, their Equipment/SkillGems widgets' `description…` rich text = gear priorities and gem sources; `data.questRewards.quests`; other RichText widgets = notes). Tested against the real Shadow guide in the built-in browser (3 stages, 30 rewards, its vendor regex). Shown on My build (`src/GuideView.tsx`, `guide.css`; stage tabs, "you're here" from the character level, Put in game / Save to F10, reward ticks) and in the F8 levelling window (`GuideStrip`: the stage's search, "Here:" gems and rewards for the zone you're in). Saved in `guides.json` (`guides_app.rs`: `guides_get`/`guides_save`). **Getting the page:** Mobalytics answers plain downloads with a Cloudflare check (403) and calling its internal API was refused by the safety check, so (his choice, 11 Dec) Mobalytics is a Web tool (`webtools.rs` SITES): My build's Add guide sends the (hidden) Mobalytics window to the link (`webtool_go`, same host only) and `webtool_read_guide` reads the page with `eval_with_callback` (waits up to 20 s; reloads once when the cache is another page's; says to open Web tools > Mobalytics and tick the human check if it never loads). Web tools > Mobalytics also has "Add this guide to My build". **Drawn with pictures (11 Dec, 0.2.179; he said it was walls of text with no icons and picked "option A" from a mock-up; he wants to follow a guide "to a T" without opening Mobalytics):** `src/GuideParts.tsx` (`LookFor`: "Slot: A > B / C" lines as slot picture + numbered tags; `Gems`; `Notes`: short lines become headings, "X -> Y" combos become gems in order, "Place: Gem" / "Place - Gem" list lines become rows), pictures from the guide (`picsOf`: gem art except Mobalytics' BlankGem, gear by slot/name; `supportIcons` now read from `subSkills[].iconURL`). **Passive tree per stage (11 Dec, 0.2.180; he wants to follow a guide "to a T" without opening Mobalytics):** each `buildVariants.values[i].passiveTree` has `mainTree.selectedSlugs` ("node-<game passive id>"), `set1Tree`/`set2Tree` (weapon set points), `ascendancyTree.selectedSlugs`, `priorityList`s (the writer's "take in this order", with names and icons) and `attributeNodes` (which attribute on each). `treeOf` in mobaGuide.ts saves it as `GuideStage.tree`; `Guide.pob` keeps `data.pobCode` when the writer gave one (the Shadow guide has none; the site's "Build Planner Export" file is made on the page, not stored). Shown by `src/GuideTree.tsx` under the stage: the tree (TreeView, now `game="Poe2"` + `cls` for class-specific start passives, `badges` = order numbers on the map, `extra` = "Pick: Dexterity" / weapon set in the tip), new since the last stage green, the ascendancy box, the ordered ascendancy and notable lists with icons, and "Copy PoB code" when there is one. PoE 2 tree drawing data: `public/tree_poe2.json` from Path of Building PoE 2's `src/TreeData/1_0/tree.lua` via `tools/build_tree_data_poe2.py` (reads the Lua table itself; checked: all 127 of the Shadow guide's ids are in it, names match, Shadow starts top-right). Re-run it when PoB adds a new tree folder. **Open in Solved Exile / Copy PoB code (11 Dec, 0.2.180; he asked for the guide's tree to go into Solved Exile, "a better version of PoB"):** `src/guidePob.ts` makes a PoB PoE 2 code from the guide's trees (one `<Spec>` per stage titled like the stage, `classInternalId`/`ascendancyInternalId` from a small table, WeaponSet1/2, AttributeOverride; zlib deflate via CompressionStream + base64 with -_; the writer's own `pob` wins when there is one). Solved Exile has no import-by-link (checked its scripts: no URL parameter takes a build, and it refuses Mobalytics links), so the button copies the code and shows where to paste it (build name at top left > Import > Paste a build > Ctrl+V > Import as new build) with a "Go to Solved Exile" button. Tested 11 Dec in the built-in browser with the real Shadow guide: imported as "Lv 65 Assassin" on its 1.0 tree, all three stages as tree sets, both weapon sets 24/24, ascendancy 6/8. It shows 95/88 points at level 65: the guide's last stage really uses 71 + 24 weapon-set points (the game counts one set), not a bug. Picture for him: `side-session-notes/.../guide-passive-tree.jpg`. **Opens on his guide (11 Dec, 0.2.178; he said it "just goes to the homepage" and doesn't link to the build he follows):** `WebToolPage` waits for `guides.json`, then passes `start` = the active guide for the game he's in (else the first one of that game) to `webtool_show`, which goes there when the window is new or the game switched; a "Your guide" button in the bar; no guide yet → a note saying to open his build's guide and press Add this guide. Mobalytics' PoE 1 start page is now mobalytics.gg/poe/builds (was the PoE 2 one for both). **Whole build into Solved Exile (11 Dec, after 0.2.180; he said Solved Exile is "supposed to be a Path of Building equivalent so we can actually compare gear", so not just the tree):** `guidePob.ts` now also writes, per stage and titled like the stage (PoB/Solved Exile loadouts pair them by name): an `<ItemSet>` of the guide's gear (`<Item>` raw text: rares named "Guide <slot>" with the guide's mods, "#" placeholder mods dropped; plain bases as NORMAL; uniques by name only, untested since the Shadow guide has none) and a `<SkillSet>` of the gem groups (`<Gem nameSpec>`; weapon-set groups get set1/set2; skill gem level guessed as level/3.5, supports level 1). `mainSocketGroup` = the group with the most supports (the guide doesn't say which skill is main; Shroud first gave 0 DPS). Tested 11 Dec in the built-in browser: imported as "Lv 65 Viper Strike Assassin, 101 DPS", every slot filled incl. both daggers, gems as groups, loadout per stage. **Weapons were missing everywhere:** Mobalytics keeps weapons one level deeper (`equipment.mainHand.set1.commonItem`, set2 = swap); `gearOf` now reads them ("Weapon", "Off hand", "Weapon swap", "Off hand swap"). `Guide.read` / `GUIDE_READ` (now 3) makes MyBuild read a saved guide again once when the reading improved (replaces the "no tree key" check). **PoE 2 1.0 class renames (12 Dec, launch check):** `poe2_split_shields` (profiles.rs) now renames every old class on Class lines when a PoE 2 filter is written: Shields → Tower/Crest Shields + Targes, Socketable(s) → Augment (runes and soul cores, per NeverSink 1.0.0), and with == only: Expedition Logbooks / Logbook → Expedition Logbook, Jewel → Jewels. His "Red maps - d2 sounds" (custom D2 base from May) had `Class == "Socketable"`, which 1.0 would refuse. `start_rebuild_old` rebuilds changed filters 12 s after start, so updating fixes it. Dev check: `cargo test -p filter-core his_poe2_filters_1_0 -- --ignored`. Launch audit the same day: leagues come from the trade site (Conquerors of Wraeclast already listed there and on poe.ninja), NeverSink PoE 2 is on 1.0.0; left: "Mid-Game PoE 2" has `Class == "Gold"` (not in NeverSink's 1.0 list, unverified), and wishlist guides keep old league names (Runes of Aldur, Forbidden Rites). **Guide kept up to date by itself (12 Dec; he watches GuyThatDies edit the guide live on stream):** `src/guideWatch.ts` (started in App.tsx) checks the active guide every 3 minutes (first a minute after start): `webtool_fetch_guide` (webtools.rs) makes the Mobalytics window `fetch()` the guide page in the background (his Web tools page isn't moved; same storage so the human check passes; `?ls=<time>` because Mobalytics' Cloudflare cache serves pages up to ~6 min old, tested: cached HIT vs fresh MISS with newer data) and cuts the guide out of `__PRELOADED_STATE__` like READ_GUIDE. If any stage's tree/gems/gear/notes/searches, the guide notes, rewards, title or PoB code changed (`guideChanges`), the saved guide is replaced (stage pick and reward ticks stay) and My build shows "The writer updated the guide (x min ago). Changed: Level 52-65: gems, passive tree" at the top plus "last checked x min ago"; MyBuild now follows `guides-changed`. The Update button is now "Check for changes", at the top of the guide with the "last checked" line (he asked for it at the top; falls back to the old navigate-and-read when the fetch fails). **Panels he moves himself (12 Dec, replaces layout "C" below; after 0.2.182 he said "even on my one big screen I still have to scroll" and "a little bit cluttered"):** `src/GuidePanels.tsx` (react-grid-layout, Responsive + WidthProvider): every part of a stage is a panel (Passive tree, Notables in order, Gems, Gear, Search, What to look for, Where to get gems, How to play, Ascendancy, Quest rewards, Guide notes), dragged by its title and sized by its edge/corner, remembered in localStorage `guide-panels-v1` per width ("lg" 1800+, "md" 1000+ = upright 1440 screens, "sm" one column), "Reset layout" puts them back (remounts the grid). Panels a stage has nothing for are left out but keep their spot. **Game-art tree (12 Dec; he said the tree is "not that easy to read... look at Solved Exile, look at Path of Building"):** `src/TreeCanvas.tsx` draws the PoE 2 guide tree on a canvas with GGG's own node icons and frames (`public/tree2/`: skills.webp taken, skills-disabled.webp not taken, frame.webp, art.json; made by `tools/build_tree_art_poe2.py` from https://github.com/grindinggear/poe2-skilltree-export, GGG's export for tool makers, no licence file; node positions match our PoB 1.0 tree to a few units, so `tree_poe2.json` stays). Your path thick gold with a glow (new this stage green, take back red), the rest dimmed; attribute picks as S/D/I coloured letters; the writer's order numbered; taken notable names written on the tree when zoomed in; dots when zoomed far out. **Clickable notables:** `GuideNotables` (GuideTree.tsx) lists them in the writer's order; a click flies the tree to that passive with a pulsing ring (`focus` prop). PoE 1 guides still use TreeView. **One-click Send to Solved Exile (12 Dec; the two-step pop-up confused him):** `sendToSolvedExile` copies the code, switches to Web tools > Solved Exile and its page shows "Your build is copied" with where to paste (`se-note` event / `window.__seNote`). Tested 12 Dec in the preview with the real Shadow guide (not committed): wide and upright pictures in side-session-notes. **Stage layout "C" (11 Dec; asked for a stage to fit one 2560x1440 screen; he picked C from three mock-ups and asked that it also works on an upright second screen):** GuideView: 1900 px and wider = the stage's cards on the left (search, gems, what to look for, gear; gear in two columns) and small tabs on the right (Passive tree / Where to get gems / How to play); 1100-1900 px (upright 1440 screens) = the same cards with the tabs under them and a taller tree; under 1100 = the old single column. Quest rewards fold (open under 1100) and lay out in 5 columns; My build is full width (`.content.wide`) and the guide card comes before "Your builds" when there is a guide. **Tree in its own window (11 Dec; he wants the tree outside the game too, "in case someone wants to leave that on their second screen"):** "Pop out" on the tree card calls `guide_tree_window` (guides_app.rs: a normal framed window labelled `guidetree`, added to capabilities; the window-state plugin remembers where it was). `src/GuideTreeWindow.tsx` shows the active guide's stage tabs and the tree at window height, follows `guides-changed`, and picking a stage there moves My build too. Preview: `preview-app.html?game=poe2&page=guide` (My build), `&guidetree` (the pop-out). Don't commit guide text: `src/preview-guide.json` is a made-up sample.
- **Web tools: Solved Exile inside Lodestone (11 Dec, 0.2.178; he asked to dock every web tool he uses so he never alt-tabs, Solved Exile first for PoE 2 1.0; he wants docked sites to look exactly like the real website).** Sidebar group **Web tools** > Solved Exile (`src/WebToolPage.tsx`, `src/webTools.ts`, `web-tools.css`, `src-tauri/src/webtools.rs`). The site refuses iframes (X-Frame-Options DENY, CSP frame-ancestors 'none'), and a second webview inside the main window (Tauri "unstable" multi-webview) makes `get_webview_window("main")` return None app-wide, so each site gets its own borderless window (`webtool-<id>`), owned by the main window, that the page keeps laid exactly over its area (full page width, `content wide`): follows moves/resizes (main window events + a 200 ms watcher), hides when you leave the page, open Search, minimise or close to the tray, and keeps its page while hidden. Uses the editor's own browser storage, so its sign-in stays between restarts. Pop-ups (sign-in, Polar payments) open as normal windows (`on_new_window`, `webtool-pop-N`) that the site can talk to. Bar: Back, Forward, Reload, Home, Open in browser, and "A fan site by …, not made by Lodestone". **To add a site:** one line in `SITES` (webtools.rs) and `WEB_TOOLS` (webTools.ts), plus its icon/colour in App.tsx. Tested 11 Dec in a test copy (loads, sits in place, hides and comes back); sign-in not tested (needs his account).
- **Web tools: the trade site + trade extensions (11 Dec, 0.2.178; he asked for the trade site as the 2nd web tool and for trade-site extensions like "POE2 TradeUX" inside it).** Web tools > Trade site opens pathofexile.com/trade in PoE 1 and /trade2 in PoE 2, and switches page when the title-bar game switches (`GAME_OF` in webtools.rs). It has **its own browser storage** (`WebTools` in the local app data folder, `own_browser: true`): WebView2 only switches extensions on per storage folder, and every window sharing a folder must agree, so the editor's own folder stays as it is. `copy_login` copies POESESSID into it before its first page: the editor browser's live cookie (where "Log in with pathofexile.com" signed in), else the saved one, and only when it changed (a fingerprint in `WebTools/login-copied.txt`), so a sign-in done on the trade page itself stays. Found 11 Dec: the saved POESESSID was refused by the site (expired), which is why the live cookie comes first. Cloudflare's "Just a moment" check, if it comes, is on the visible page for him to tick. **Extensions** (Extensions button on the trade page): add from a Chrome Web Store link (the .crx comes from Google's public update address, `clients2.google.com/service/update2/crx?response=redirect…`, tested 11 Dec with the TFT/PoE Trade Extension: 200, 6.9 MB, unpacks, `read_manifest` reads "PoE Trade Extension 3.0.63"; `CRX_FILE=<file> cargo test -p poe-filter-editor real_crx -- --ignored`), a .crx/.zip file or an unpacked folder; switch off; remove. Kept unpacked in `extensions/` in the data folder, listed in `extensions.json`; `sync_extensions` (ICoreWebView2Profile7: GetBrowserExtensions, Enable, Remove, AddBrowserExtension) makes the profile match the list and reloads. Not tested: actually loading one into the trade page (my test click was blocked as an install; his to try). WebView2 has no extensions toolbar, so an extension's pop-up/options page can't be opened. "POE2 TradeUX" wasn't found by name on 11 Dec (search turned up TFT Trade Extension, PoE2 Trading Buddy, POE2 Trade Butler, Better PathOfExile Trading): ask him for its Web Store link. Two builds of a site window at once froze the app in testing: `BUILDING` lock. After signing in, pathofexile.com lands on its front/account page, so `after_load` sends the trade window back to the game's trade page (11 Dec, he said it didn't go to trade2). Every web tool window saves and fills in passwords (`remember_passwords`, like the login window); the trade site's own storage can't see the login window's saved password, so he types it once there. Not done (nice-to-have): Lodestone's own trade links opening in this page instead of the browser. **Saved login (11 Dec, 0.2.179):** the trade page's own sign-in box doesn't fill in his password (separate storage), so `after_load` emits `webtool-trade-login` on /login pages and the bar shows "Sign in with your saved login": `poe_login` (the main profile's login window, password saved there), then on `poe-login` ok `webtool_relogin` force-copies POESESSID (`copy_login(.., force)`) and opens the trade page.
- **Stash searches for PoE 2 (11 Dec, 0.2.176, launch day; modelled on Exiles Base's PoE 2 regex tools, which he picked as the reference, but our own data and code):** with the title-bar switch on PoE 2, Endgame > Stash searches shows `src/StashSearches2.tsx` (PoE 1 keeps `StashSearches.tsx`; "searches" is no longer in `POE1_ONLY`). Kinds: **Waystones** (mods you won't run as one `"!a|b"`; minimums for tier, from the name "Waystone (Tier 15)", and the property lines Item Rarity / Pack Size / Waystone Drop Chance / Monster Rarity / Monster Effectiveness: a waystone adds its mods' rewards into those lines, so rewards are minimums), **Tablets** (8 kinds of tablet, then their bonuses: kind-of-tablet AND any bonus), **Relics** (Sekhemas boons in honour / sacred water / rewards / merchant / monsters / you; any of / all of), **Gear and vendor** (297 mods equipment can roll, find box, rarity any-of + item level 80+ / has quality on top), **My prices** ("~price"/"~b/o" at least / at most / between N exalted, divine or chaos; "0.5" compared right, "1/60" rates never match), **Paste your own**. Data `core/data/poe2_stash_mods.json`, built by `node tools/build_poe2_searches.mjs` from RePoE's PoE 2 export (repoe-fork.github.io/poe2, 0.5.5.10 on 11 Dec: **re-run it once RePoE has 1.0's files**, then `cargo test -p filter-core --test poe2_stash_mods`). Each mod line keeps the shortest piece no other line of those items has (other mods, the item's own lines, magic affix names); lines found inside longer ones ("+# to maximum Life" is in "Minions have +# to maximum Life") use `^`/`$` (the PoE 2 search reads each line on its own, as Exiles Base's strings rely on) and `.+`/`\d+` over numbers. Number helpers moved to `src/searchRegex.ts` (`atLeast` now shorter for round numbers and no longer counts 0.5 as "at least 1"; `between`, `priceNote`). Not checked in game yet: `^`/`$`, and the property line wording.
- **Stash searches page, the "regex overhaul" (10 Dec, 0.2.175; he asked for "a full regex overhaul" after seeing Exiles Base, and picked layout B from a mock-up):** Endgame > Stash searches (`src/StashSearches.tsx`, `stash-searches.css`, `RoomBar.tsx`). Kinds down the left, quick picks on the right, the search stuck to the bottom with dots for room left of 250, Copy, Put in game and Save to F10. Kinds: **Maps** (the Map mods page inside it, now with each mod's character cost and the room bar), **Gear and vendor** (links, R-G-B, 6 sockets, move speed, life, res, +1 gems, rare/unique/influenced, ilvl 86+, quality gems; any of / all of), **Flasks** (51 mod families from RePoE in `core/data/poe1_flask_mods.json`, each tier's name shortened to a piece found in no other flask name or line; best tier / best 2 / any; prefix AND suffix or either), **Chaos recipe** (unid rares ilvl 60-74 or 75+ by slot, using the "Item Class" line), **Worth money** (poe.ninja items in a category at or above an amount, dearest first, as many as fit; Rust command `stash_price_list`), **My prices** ("~price"/"~b/o" at or above N div/chaos/exalted), **My build** (the F10 "made for you" searches), **Paste your own**. PoE 2 kinds: see the 11 Dec entry above.
- **Split timer in PoE 2 (11 Dec, cloud session, not released yet):** the act timer (Alt+T) only ever read PoE 1's log. It now follows the game the app is in: PoE 2's Client.txt, its own splits.json in the poe2 folder, **6 acts** (1.0 has Acts 1-6, no Interludes). PoE 2's act comes from the area id ("G3_town" = act 3, "G5_2" = act 5, the endgame town "G_Endgame_Town" or a map ends act 6), since 1.0's Acts 5-6 aren't in the levelling data yet; Cruel ("C_G1_…") and old Interlude ("P1_…") areas don't count. Old PoE 1 runs keep 10 acts (`Run.acts` 0 = 10). Switching game swaps the splits and the log; a save never writes one game's splits into the other's folder. Test `poe2_campaign`. If 1.0's Act 5-6 area ids don't start "G5_"/"G6_", the timer stops at act 4: read his log and fix `poe2_act`.
- **NeverSink's Nebula and Sunprism styles (11 Dec, cloud session, not released yet):** he saw NeverSink's 1.0 post (new styles NEBULA and SUNPRISM) and asked to restyle his filter with them. Themes page now lists "NeverSink: Nebula (PoE 2)" and "NeverSink: Sunprism (PoE 2)", and the six older PoE 2 styles (Aura, Cobalt, Darkmode, Mythic, Vaal, Zen) are rebuilt from his 1.0 files (`core/data/styles/poe2_*.json`). Two fixes so a style matches his file exactly, not just roughly: a colour his style leaves out is now taken out (Darkmode etc. drop some backgrounds and borders; before, your filter's old one stayed), and his font sizes come over too (`StyleData.sizes`: only where the style's size differs from his plain filter; Nebula changes 49, Sunprism 133, Aura 310). Your own edits still sit above, so they keep their looks. Builder: `STYLE_DIR="<checkout>/(STYLE) NEBULA" PLAIN_DIR=<checkout> STYLE_ID=poe2_nebula STYLE_NAME=Nebula STYLE_GAME=poe2 STYLE_OUT=core/data/styles/poe2_nebula.json cargo test -p filter-core make_style_file -- --ignored --nocapture` (rebuilds the old Aura file exactly, checked). `NS_DIR=<checkout> cargo test -p filter-core real_styles_match_neversink -- --ignored --nocapture`: each style on his plain filters vs his own style filters, all 7 strictnesses: 0 of ~2,500 shown rules differ for all eight. PoE 1 styles keep their old files (colours only, now also taking out what the style leaves out).
- **PoE 2 challenges, getting the list in (11 Dec, cloud session, not released yet):** he asked for the PoE 2 challenges "just like we've done for PoE one". The list itself isn't public before the patch; the 1.0.0 patch notes (poe2db.tw/us/Version_1.0.0) give the rewards: Lordsworn Armour Set pieces at 2, 4, 6 and 8 challenges and a Conquerors of Wraeclast Totem piece for every challenge. Those are in `challenges_poe2.json` now, and the Challenges page's "list isn't out yet" card lists them (`View.rewards`). New `tools/build_challenges_poe2.mjs <saved poe2db page>`: reads poe2db's "<League>_challenges" page (challenge tab: name, "Quantity: N", description, steps; rewards tab: "Completed: N" + reward, the every-challenge hideout piece kept once) into `challenges_poe2.json`, keeps league/starts and bumps `version`. Mode: no steps = total, steps = quantity -> each, more steps -> any (fewer steps than the quantity prints CHECK). Tried on last league's page (poe2db.tw/us/Runes_of_Aldur_challenges): 8 challenges (Runeseeker, Hunter, Ascendant, Master, Reliquarian, Artisan, Cartographer, Vanquisher) and Knight of Aldur boots/gloves/body/helmet at 2/4/6/8, reads fine (`CHALLENGES_FILE=<file> cargo test -p filter-core challenge_file -- --ignored`; `check_list` also runs on the built-in PoE 2 list in `poe2_list_reads`). The hourly launch watch checks poe2db.tw/us/Conquerors_of_Wraeclast_challenges and runs the tool when it appears. **Installed editors only get the list from main** (`challenges_app::ensure_list` fetches main's file hourly; a higher version wins), so it goes live once it's on main.
- **Waystone tiers in PoE 2 (11 Dec, cloud session, not released yet):** Tiers > "Map tiers" was empty in PoE 2 (NeverSink's PoE 2 filter keeps them under `$type->waystones` with tiers `waystone_t1`–`t16`, not `maps->…maps_a_t16`), and its waystone rules have no item lists, so they weren't anywhere else either. Now the same panel reads them in PoE 2 as **Waystone tiers**: (1) show waystones from tier N up / click a tier to hide it, (2) a look per group (15–16, 12–14, 6–11, 1–5: NeverSink's own border groups `decomap1`–`4`), (3) extra borders (upgrade borders `deco_wsup_tN`, tier group borders, corruption enchantment border), (4) special waystones (enchanted, 7+ mod corrupted), all saved as tier edits so they survive NeverSink updates. `tiers::map_tiers` picks waystones when the filter has no PoE 1 map tiers (`MapTiers.base`/`poe2`); `MapTiers.tsx` takes its path and words from that. Threads entry hidden in PoE 2 (PoE 1 only). F2's "Modify this rule" on a waystone opens the panel. Tests `waystone_tier_rules` (hide tiers 1–3: a tier 2 waystone is hidden, tier 9 shows) and `real_poe2_waystones` (ignored; run with `POE2_FILTER=<NeverSink PoE 2 filter>`: 16 tiers, 5 special rules, 3 borders on 11 Dec's filter).
- **League challenges: page, in-game tracker, Ctrl+D map lines (10 Dec, 0.2.160; he asked for "a tool for Lodestone" to see what's left and "which maps we need to combine, which mods we need to combine to get as many challenges done as efficiently as possible"; picked mock-ups A page + B in-game window + C map check, and "an optional overlay tracker too, like our map tracker").** Data: `core/data/challenges_poe1.json` = the 40 Covens challenges with every step (poedb.tw/us/Covens_challenges), rewards by count, and the 100 non-unique atlas maps (poedb.tw/us/Atlas_of_Worlds; "Intrepid Investigator" gets them as its steps). Redo the file each league. Logic `core/src/challenges.rs` (tests): `status` merges, strongest first, his own ticks (`manual`, "Challenge" or "Challenge|Step"), the website read (`Progress`) and the map tracker's runs (maps run tick Intrepid, unique maps and Nightmare map counts; exact names, so "Maze of the Minotaur" isn't "Maze"); `map_hits(RunSpec)` = what one map counts for, only unfinished steps (Foretold, Sigil Slayer, Tangled Threads, Atlas Adventure, Zana, Intrepid, uniques, Nightmare, Maven, thread type -> Atlas Authorities + Woven Wonders, Grand Goal's two T16 steps, Brilliant Branding fate, Overpowering Omens map); `plan` tries every candidate map (Omens maps left, Nightmare left, 12 unrun maps, any T16) with the best thread type and tier 3 fate, best of each kind of map first. Assumes 4 Voidstones (every map tier 16). App `src-tauri/src/challenges_app.rs` (challenges.json in the game folder): `challenges_view`, `challenges_tick`, `challenges_clear_ticks`, `for_map` (Ctrl+D: `PriceCheck.challenges`, and remembers the map so the tracker knows it when he opens it within 15 min), `challenges_read`. **Reading his progress:** pathofexile.com answers 403 Cloudflare "Just a moment..." to curl and to the browser pane (10 Dec), so `challenges_read` opens `/account/view-profile/<Name-1234>/challenges` in a hidden editor webview (label `poechallenges`, shares the login window's cookies), shows it after 10 s if it's stuck (human check, login), runs `page_script` (finds each challenge block by its title, sub-items with finished/incomplete classes and "n/m" counts) which hands the result back via `#lodestone=<json>` in the URL; the raw result is saved to `challenges_page.json` in the game folder. **First real read 10 Dec (0.2.160) worked:** 40 blocks, steps with true/null and "n/m". Finished challenges carry no mark (`d` null) and unfinished ones `d:false`, so `from_site` (fixed after 0.2.160, which showed 15 instead of 18) counts a challenge done when its "n/m" is full, or it has no numbers and isn't marked unfinished. Each block's first two sub-items are the count and the description (harmless). Check against his file: `CHALLENGES_PAGE=<challenges_page.json> cargo test -p filter-core real_page -- --ignored --nocapture`. Best runs (10 Dec, after he asked to see "what each of those challenges actually need"): each run lists its challenges as rows (`RunHits`): what it adds, progress now → after, "Counts when:" chips from `Hit.needs` (plain words written per hit in `map_hits`), and the game's own wording (`Progress.descs` / `Status.said`, the long sub-item from the page; needs a fresh read). Atlas Authorities +1 per run is a guess (a map with 8 Threads may give more). `real_page` with PREVIEW_OUT=src/preview-challenges.json rebuilds the preview sample from his read. **PoE 2 challenges framework (10 Dec, 0.2.167).** He asked to get PoE 2 ready: PoE 2 1.0 launches 11 Dec 2026 11 am Pacific (19:00 UTC) with the **Conquerors of Wraeclast** league; its challenge list wasn't public on 10 Dec. Each game has its own list: `core/data/challenges_poe1.json` / `challenges_poe2.json` (`version`, `league`, `starts`, rewards, challenges). `challenges::data()` is the list in use (`set_data`); `challenges_app::ensure_list` loads the active game's built-in list (or a newer cached one, `challenges_list.json` in the game folder) and **once an hour fetches `raw.githubusercontent.com/GROBBS-hash/poe-filter-editor/main/core/data/challenges_<game>.json`**: a higher `version` is swapped in and cached, no release needed. **At launch: fill `challenges_poe2.json` from poe2db/the in-game list (bump `version` to 2), push main, done.** PoE 1-only parts (plans, setup, Thread picks, map lines, website read, read-after-map) stay empty/off for PoE 2: no source shows PoE 2 progress on pathofexile.com, so in PoE 2 he ticks them himself (page says so). The page shows "list isn't out yet, starts …" while the list is empty. PoE 1 also gets new leagues this way (bump version). **Setup keep/drop + Viron's guide (10 Dec, 0.2.164).** He asked the page to say at the top what he no longer needs ("you no longer have to run 24 threads because you've done all these") and linked the guide he uses every league: Viron's "Covens of Umbra Challenge Analysis/Newbie guide" docs.google.com/document/d/1LXZa-Xmz2px35GsJk_glpOM_LNWxw5z0nSIXjwYXqFY (public: `/export?format=txt` downloads it; updated 9 Dec). Its tips are in `challenges_poe1.json` as each challenge's `guide` {rating, skip36 (its 40/40 tag), tips, step_tips, easiest} (redo each league; a few step tips didn't match step names: Vital Voidstones, Agonising essence, Fundamental logbooks, Grand Goal 100 rares). Shown as "Viron's guide" under each run row and opened in What's left, ★ on easiest picks, 💡 step tips, a "40/40 only" tag. From the guide: a map holds 8 Threads per type in up to 3 slots (24), one map counts Woven Wonders for up to 3 types, Threads count only when the boss dies, tier 3 Fate = 2 of the same Fate. So `RunSpec.more_threads` (2nd/3rd slot types), `plan` fills 3 slots (guide's easiest Atlas Authorities types first, then any 8 for Tangled), and "any tier 3 Fate" when no particular Fate is needed. `setup_parts`: each setup part (Threads, same-type Threads, Fate, tier 3 Fate, 100% Atlas Drops, rare, T16, Maven, Originator) with the unfinished challenges still needing it; the page's "Your map setup now" card shows Still worth it / You can drop (NEW tag when a read just finished one; "Only on these maps" when only Omens/Nests/Uniques need it); the tracker shows "You can skip now". **Read after each map (10 Dec, 0.2.163; he asked to "auto-track our progress so it's clearer if we can drop certain things as we go"):** play_app `MapChange::Finished` calls `challenges_app::map_finished`: if setting `challenges_auto` (default on, a tick box on the Challenges page) and he has read by hand once, 30 s later `start_read(quiet)` reads the page in the hidden window and never shows it (90 s timeout; a human check or error leaves `auto_note` on the page instead). Each read that changes something stores `moves` (challenge from → to, finished) + `moves_map`; `missed` = what his Ctrl+D of that map (LAST_MAP, now always remembered even with the Ctrl+D box off) said it would move but didn't (tracker-counted Intrepid/uniques/Nightmare left out). Shown as "After <map>" card on the page and in the tracker window (last 3 h). Unknown: how fast the website updates after a map (if it lags, moves show at the next map's read). Ctrl+D map lines are **off by default** (0.2.161) (setting `price_challenges`, Settings > Price check): he said it can't see the Threads he'll put on, so it guesses 8 Threads + a T3 Fate. Last map warning (10 Dec, 0.2.172; he finished Woven Wonders and the page still said to run it until the website caught up): `challenges::last_map` takes the "any tier 16 map" plan's hits, and from the last read finds what that one map finishes (a timed step within reach: Grand Goal's Threads step +3, others +1; a total within reach; an untimed step only when it ends the challenge), then compares `setup_parts`/`thread_picks` with those finished to list what to drop. View `last`/`last_drop`; `LastMap` box on the page and tracker. Also: with only "any one type" left, plans say "8 of any one type in each slot" instead of naming a type. Main window place, 2nd try (10 Dec, 0.2.174): the plugin still lost it (it keeps a maximised window's screen badly and restores before our start). Now "main" is on the plugin's denylist and `win_place` saves Windows' own placement (GetWindowPlacement: normal rect + maximised) to `main_window.json` on move/resize (1 s), before updates/restarts and on quit, and `start_main` puts it back with SetWindowPlacement (hidden) before showing, then maximises. First run takes the old `.window-state.json` spot. Main window place kept over updates (10 Dec, 0.2.171; he had to move it back to his other screen after every update): tauri-plugin-window-state only saves on a normal quit, and `updates::install` exits through the installer. `win_place::save_main` now saves it 1 s after the main window moves/resizes and in `mark_front` (update, restart). Which Threads, clearer (10 Dec, 0.2.170; he asked "does that mean I don't have to run as many threads?" after Tangled finished, and wants to know when a mechanic must be done): `ThreadPick.todo/do_it` (do_it = it counts for Atlas Authorities, which counts encounters; Woven Wonders and Grand Goal only need the finished map). `ANY_THREAD` pick ("Any one type") fills leftover slots while Grand Goal's "8 Threads of one mechanic" step is a contender (each full slot counts once); `plan` fills 3 slots for it too. "What's a tier 3 Fate?" (`FateHelp`, 10 Dec, 0.2.169; he found "tier 3 omens" confusing: Overpowering Omens wants a tier 3 *Fate* = 2 of the same Fate on the boss, they merge): shown on any run row whose needs, or open challenge whose desc/steps, say "tier 3 Fate". Front end `src/Challenges.tsx` + `challenges.css`: page (Endgame > Challenges, PoE 1 only), `ChallengesWindow` (label `challenges`, no key by default: Settings > Hotkeys "Challenge tracker", Game windows tile, chat !challenges; stays up in maps; gets `play-update`), `MapChallenges` in the price window's map check. Preview: `preview-app.html?play=challenges` (data `src/preview-challenges.json` from his real map runs).
- **Map search: minimums on a pasted search, and originator maps (9 Dec, he asked: add the numbers to a pasted search "but it should also be an option not to", and "we don't have the option to search for originator maps").** `MapTool.pasted_add_wants` (tick box under the paste box, off by default): `MapTool::pasted_with_wants` puts the minimums part (`regex(&[], &[], wants)`) after the pasted text; `active()` uses it, so Ctrl+D and the Searches window get it too. "Originator maps only" tick box in What you want in a map sets `wants.kind = originator` (same field as the trade Kind picker) and adds `"riginator"` to the stash search (implicit "Area is Influenced by the Originator's Memories").
- **Map search: Atlas drops, pack size, rarity first (9 Dec; he asked for map regex on "Atlas drop %, monster pack size %, item rarity %", not knowing the Maps page had it).** 3.30 maps show only three numbers (checked on trade 9 Dec: properties `[AtlasDropScaling|Atlas Drops]`, Item Rarity, Monster Pack Size; trade filter `map_bonus` = Atlas Drops). The Map mods page called Atlas Drops "Item quantity"; now "What you want in a map" shows Atlas drops / Monster pack size / Item rarity, with More maps/currency/threads/cards folded under "Older map lines". Stash text for Atlas Drops is now `las d` (was `as d`, which could also hit "…has d…"). Field names in `MapWants` unchanged (quantity = Atlas drops), so saved choices carry over.
- **Ground reader: green labels on bright floors (6 Dec, not released yet; Ctrl+D on an Exalted Orb in T16 City Square failed 3 times: read "ORB", "E4!TEöORB", "EXALTED").** Two causes in `screen.rs`. (1) `colour_in` took the most common colour in a word's tight box as the background; the label box is see-through, so over ice it is many shades while pure green text is one, and text/background came out swapped for some words, so "EXALTED" and "ORB" looked like two labels and weren't joined (and the label colours sent to rarity guessing were wrong). Now the box is grown by a quarter of the text height and whichever colour fills more of that band is the background. (2) Every "try harder" look used the darkest colour channel, where pure green is 0 like the dark box, so a nameplate ("Cassia") over the label's left half never got a clean second look. New look 1b `keyed`: only pixels near the label's own text colour (from the first piece found under the mouse), black on white, at 2x and 3x; tried once, as soon as some look has found that colour. Matching (`ground::match_base`): a last fallback for reads too short for the sliding fit, e.g. "E4!TEöORB": same first letter and last three, at least 70% of the length, its real letters in the name in order, Jaro-Winkler 0.8+ and 0.04 clear of the next name (confidence 0.6). On 12,700 made-up garbles of the game's names it was wrong about 1 in 400 (the older fits about 1 in 10). Tests: `screen::tests::saved_ground_reads` runs the real reader (Windows OCR) on the three snapshots, cut down to 700x140 in `src-tauri/tests/reader/` (mouse at 350,70), matched against the NeverSink fixture; `ground::tests::letters_lost_in_the_middle`. Dev check for any snapshot: `READER_BMP=<file> READER_X=.. READER_Y=.. READER_DEBUG=1 cargo test -p poe-filter-editor snapshot_read -- --ignored --nocapture` (READER_DEBUG prints every look).
- **One editor at a time (6 Dec; a second copy had been started by my computer-use `open_application` while his editor sat in the tray, giving two map trackers, he asked "We shouldnt be able to have 2 of our app open?").** `tauri-plugin-single-instance` (Windows only, first plugin in `run()`): opening the editor again shows, unminimises and focuses the running one's main window and the new copy exits. The lock goes in `cleanup_before_exit`, so tray "Restart editor" and updates still restart. The `--pob-worker` helper returns before the builder, so it isn't blocked. Note: `npm run tauri dev` now won't start while the installed editor runs (same identifier); that was already the rule. For Claude: to show his editor, never `open_application` it; ask him to open it from the tray.
- **Altar / remnant reader warns about the build's own ticks (6 Dec, he asked).** Alt+R and the altar marks over the game used `settings.map_avoid` (his old Settings list: less max res, no regen, Hexproof, fewer flask charges), not the Map mods ticks Ctrl+D uses. `play_app::reader_avoid` now turns the shown build's ticked mods into the map check's danger names (each " / " line of a mod, so "reduced block / less armour" gives both), and falls back to `map_avoid` when none of the ticks has a known name. Test `choices::altar_downsides_from_a_build_list`.
- **Map tracker counts the Maven's Crucible as its own run (6 Dec, released in 0.2.147; his F9 screenshot: 18 div/hour on City Square T16 with "Many bosses (Destructive Play)", and the Orb of Conflict / Maven's Chisel of Proliferation from his invitation runs weren't counted).** His log: after a map he opens the map device in the hideout and goes to area `MavenHub` ("The Maven's Crucible", the Maven's boss gauntlet), about 40-80 s, then back to the hideout. `is_map_area` left the hub out on purpose (23 Nov), so those visits were hideout time and their drops were nobody's. `MavenHub` is now in `DEVICE_AREAS`: a run of its own (timed, deaths, portals back in, bags read going in and coming out, priced loot), so the session's maps, chaos and div/hour include it. Named by the game ("The Maven's Crucible"), or by the invitation when he Ctrl+D'd one in the 10 minutes before (`journey::invitation_label`, `is_invitation_area`; `Entered` no longer overwrites a name the app gave). Test `maven_crucible_is_its_own_run` replays his 6 Dec 20:37-20:43. 7 Dec he said a Maven invitation (The Elderslayers, 07:42) wasn't counted: his running editor was still 0.2.146 (started 6 Dec 20:44, the update not installed yet), so not a new bug; a rare invitation's own name ("Nova Passage") is now left off the run's label. Older Crucible runs can't be recovered. Not done: loot picked up in the hideout after a run is still not credited (can't tell it from stash moves).
- **Compare with your in-game atlas tree from a screenshot (6 Dec, not released yet; he sent a screenshot of Atlas Skills next to the tool's tree: "its REALLY hard to tell what im missing").** pathofexile.com has no page for your atlas tree (tried get-atlas-skills / get-atlas-passive-skills / get-atlas-tree: 404, profile /atlas: Cloudflare), so the picture is read: `src/atlasShot.ts` `readAtlasShot(blob, tree)`. Taken points are joined by light-blue lines in game (blue: b>90, b-r>35, b>g+12), the rest brown. Find the tree: on a small copy every blue cell votes for the start point's place, once per line middle (same-cell middles count once), sizes 0.8-1.2× of "95% of the picture's height" first (zoomed out, his 2000×1233 shot: 0.0782 px/unit), 0.35-1.7× if that finds under 25 points; then a finer search on line middles and on whole lines. A line lit along 80%+ of its middle (20-80%) = both ends taken; points must join up to the start (two taken neighbours count as joined: the big ring's long lines are drawn a little curved in game). Lines under 6 px and off-picture ones can't be read. His shot: 148 points read, all match; the 2 missing sit under the Apply Points button. Also checked at 0.6×, 1.6×, JPEG and shifted copies (same result, ~0.7-1.2 s); the editor's own page is refused ("No atlas tree found"). UI: Atlas tree > Compare (now shown with just one saved tree) has a "Compare with your game" box: Ctrl+V a screenshot anywhere on that page or "Pick a screenshot…"; it joins the pickers as "Your game (screenshot, date)" (localStorage `atlas-ingame`, id -1), becomes A, and B is the closest saved tree ("N points different"). Mastery choices can't be read. Front-end only. His 6 Dec tree vs "Many bosses … + Pack size (optimiser)": 8 off (Anomie instead of Malignant Modifiers; Shaper instead of Elder pack size; the other side of the Conqueror pack size wheel). Checked in preview-app.html.
- **Map search per build, and pasting a guide's map search (5 Dec; he asked: "save a certain regex for filtering maps for certain builds, because every build has different regex" and "copy paste an actual regex line into our tool ... some guides come with a regex").** Each saved build (`pob_builds.json`, `SavedPob.map_tool`) keeps its own Map mods choices: `pob_remember_stage` stores the current `settings.map_tool` on the build you leave, `pob_show` swaps the new build's in (a build without one keeps what you had). Map mods page: "For build" picker at the top (saves, then `pob_switch`; reloads on `pob-imported`). "Made here" / "Paste one from a guide": `MapTool.pasted` + `use_pasted`; `MapTool::active()` is what Ctrl+D's Copy map regex and the Searches window use. "Tick its mods below" (`map_regex_read` → `mapregex::bad_from_regex`) matches the pasted "!a|b|c" pieces to poe.re's codes and ticks those mods, so Ctrl+D warns about the same ones. The Searches window (F10) also lists every other build's map search ("Map regex: <build>"). Checked in preview-app.html. 6 Dec fix (he said the fields should match the build, and the regex should carry to Ctrl+D): a build with no map search yet starts with `map_bad_for_build` (the "Suggest from my build" ticks from its PoB) and keeps the wants; pasting runs `map_regex_read` on every change and ticks those mods (the button is gone), so Ctrl+D (which reads the ticks) warns about the same mods.
- **Shayd Wretched Defiler Spectre Necromancer: wishlist + build guide + maxroll links in My build (4 Dec, not released yet; from a cloud chat. He wants a low-effort character for 40/40 challenges in a day or two, 100+ div, and will convert his level 95 Elementalist: "Make me a wish list, make me a build guide, and like a step-by-step tick-off box for our app ... Shade's build guide"; he also pointed at youtube.com/@ShaydPoE for the crafting videos).** Source: maxroll.gg/poe/build-guides/wretched-defiler-spectre-necromancer-league-starter (updated 3 Dec; curl/WebFetch blocked, read in the browser pane) and its PoB maxroll.gg/poe/pob/w41lw40g (planner JSON `planners.maxroll.gg/profiles/poe/w41lw40g`, `data` is JSON with `pobCode`; decoded in the page): sets Leveling, Early Mapping, EarlyMappingAnimateGuardian, DefilerSwap, DoryaniSwap, Endgame, Aspirational, AspirationalSublime; its Notes are empty. (His character PoB is bk3pds02.) **My build:** `pob::raw_url` now turns maxroll.gg/poe/pob/<id> links into the planner API and `pob::code_from_download` unwraps the JSON (used in `pob_import`), so he can paste the maxroll link into Add build (tests in `share_links`; core tests pass; the Tauri crate wasn't compiled here: run `cargo check -p poe-filter-editor`). No PoB code file was made this time (the code couldn't be brought out of the browser pane). **Wishlist:** 10th built-in list `SHAYD_WD` (id shayd-defiler, "Wretched Defiler Spectres"): Setup (add the maxroll link, Elementalist to Necromancer ascendancy, respec to DefilerSwap, /global 6666 spectre sharing, support spectres first, swap gear in town, his map regex), Phase 1 DefilerSwap ~8d (base), Phase 2 DoryaniSwap ~54d (base; Doryani's ~1.5d, Mahuxotl's ~4d, Congregation ~4.3d, two Reflected Bone Rings + Reflected talisman ~11d each est. (Reflecting Mist 9.9d), Lethal Pride Rakiata, Massive Thread of Hope, Watcher's Eye Determination crit), Phase 3 Endgame ~180d (Greater Spell Echo ~83d, Perfect Forest Tiger ~42d, Valako tattoos ~4.2d, Hunter crafts), Phase 4 Aspirational (not counted). 11th built-in list `shayd-defiler-guide` ("Wretched Defiler build guide") from `src/data/guides/shayd-defiler-guide.md`: how to set up and play it (ascendancy, spectre mechanics, gem links per phase, Doryani's damage-shift rules, endgame rolls, maps). Prices: poe.ninja 3 Dec (prices branch). **The trade site showed a Cloudflare human check in the browser pane, so nothing was searched live:** rares and rolled uniques are marked "est.", and only name searches are used for Buy (no stat-filtered Buy queries yet: add them on his PC, where the trade stat list is reachable, e.g. Watcher's Eye Determination crit / Purity of Fire 20%, Thread of Hope Massive, Lethal Pride Rakiata, Bound by Destiny 4-Hunter chaos, Wraithlord +2, the 25% 2% cluster). Checked in preview-app.html (both lists show, prices, Buy buttons).
- **MasterT Holy Fire Elementalist: wishlist + build (4 Dec, not released yet; he sent the mobalytics guide mobalytics.gg/poe/profile/mastert/builds/3-30-mastert-s-stars-aligned-holy-fire-elementalist and video youtu.be/tZZA733kaA8: "new build, do our usual, price it, pob it, add to build, add to wishlist.. this might be the one ive been looking for").** Divine Ire of Holy Lightning ignite/explode Elementalist (Witch, CI, ES, spectres for auras), same class as NerfDis. The page blocks curl (5 KB stub): the PoB code is in the page's "Path of Building Code" box, read in the browser pane and saved through a local POST receiver (form submit to 127.0.0.1; fetch() is blocked). One PoB holds both versions (Stars NOT Aligned = play this, Stars ALIGNED = hand-crafted chase) + one Animate Guardian set. `tools/mastert_holyfire/merge.mjs` puts NOT Aligned first, drops the duplicate AG set and adds `tools/mastert_holyfire/notes.txt` (short guide from the page + video transcript) as notes; output `MasterT Holy Fire Elementalist (PoB code).txt` in the repo root (untracked). Added straight to his `pob_builds.json` as "MasterT Holy Fire Elementalist (3.30)" (not made active; backup `pob_builds.json.bak-4dec`). PoB 2.69 headless (needed ElegantHubris.zip/.bin copied from his install `D:\POB\Path of Building Community` into the scratch PoB source: the downloaded copies lacked it): NOT Aligned 25.1M DPS / 6397 ES / 232k EHP (matches his page), ALIGNED 31.0M / 6473 ES / 133k EHP. Wishlist: 9th built-in list `MASTERT_HF` (id mastert-holyfire): Setup, Phase 1 NOT Aligned without Headhunter, Phase 2 Headhunter ~115d (baseline ends here), Phase 3 skippable (Foulborn Witchbane curse explosion ~70d / 16 listed, Kingmaker ~32d, Watcher's Eye Malevolence, Sublime Vision), Phase 4 Stars ALIGNED chase. Prices poe.ninja 3 Dec + live trade 4 Dec (16s+ apart; the site slowed to ~1 search a minute): baseline ~152d = Phase 1 ~37d (Congregation ~4.3d, Oriath's End ~5d, gloves with both Eater implicits and good ES ~2-8d (15 listed; any ~10c), Unnatural Instinct ~3d, Greater Prosthetic Leg ~3d, Stormshroud ~2.7d, chest explode ~2-3d (with recover ES on kill 30d+, 10 listed), 23 ES tattoos ~2.2d, the rest under 1d: Dragonfang +3 Divine Ire 3-5c, helmet both mods ~0.5d, recover-ES-on-block shield 25c-1d, Hubris Caspiro ~1d) + Headhunter ~115d. Checked in preview-app.html (list, prices, pictures).
- **Farm finder: Mercenaries can be picked (3 Dec; his screenshot of What to farm today: "Mercenaries arent even a option on our atlas page.. I want to farm for a good one").** Mercenaries moved from `boosters` to `mechanics` in `core/data/farms.json`: a tile under I want to run, its own card, mixes with it, Build this tree / Farm this. Its priced drops are the "… of Trarthus" gems (listed only, so it scores low and says Crowded: he farms them for a good Mercenary, not money); warrants and their gear are "not counted". No Mercenary Thread exists. Every card with Mercenaries says the Mercenary check comes up by itself and says recruit or kill. `tools/build_atlas_meta.mjs` now reads Mercenaries' own trees too; `atlas_meta.json` is still the 24 Nov data with only Mercenaries' pairings (19,569 trees) spliced in from 3 Dec (snapshot 0502-20261203-45678), because a full refresh reshuffles the ranking (Essence players fell from 5% to 1%, so Essence alone jumps to 100): his call. Test `own_results_go_on_the_right_card` now finds its tree by what it farms, not by its copy count.
- **Ruetoo's Destructive Link Merc: wishlist + build (2 Dec, released in 0.2.126; he asked: "i wanna just follow ruetoo destructive link merc build for now. Can we make sure that one has a wishlist, and its fully imported into my build section").** Source: Ruetoo's 3.30 build sheet (docs.google.com/spreadsheets/d/e/2PACX-1vRAhg1X-85RpOMaeTbJMudRYjn-3_22WRWru3ntixOtfQHtbxdrcvixKzIxxs0Ir4lshiJY0sU-LY_p/pubhtml, linked from his "My 3.30 Starters" video youtu.be/3co25Im7t_Q; pubhtml/sheet?headers=false&gid=0 has the table): row "Luminary Merc Bot Destructive" pobb.in/Sxucs8oJswYU (jung's levelling, labs, Merc Lab, T16, Aura Bot Swap, Aura Bot Budget 95 + "Merc Gear for Swap" / "Merc Budget") and "Luminary Endgame" (you /ksYiAMLU4UsB, Mercenary /Jjla3u6P_sQm). The old "Frost Blades Luminary" in My build was a mix (his KF twink levelling + OrionNotOnion's swap + Ruetoo's 3.29 PoBs); kept. New `Ruetoo Destructive Link Merc (PoB code).txt` in the repo root (untracked): 9 stages for you + 3 "Mercenary:" stages (Frost Blades + EDwA + Hypothermia + Faster Attacks, Static Strike + More Duration, Dash, from his notes); notes = a short guide + his notes from all three PoBs (Wickerman list, crafts). Re-make: `node tools/ruetoo_destructive/merge.mjs <scratch dir> tools/ruetoo_destructive/notes.txt "Ruetoo Destructive Link Merc (PoB code).txt"`. Added straight into his `pob_builds.json` as "Ruetoo Destructive Link Merc (3.30)" (not made active; backup `pob_builds.json.bak-2dec`). Wishlist: 8th built-in list `RUETOO_DL` (id ruetoo-destructive): Setup, Phase 1 Aura Bot Swap + Mercenary swap gear, Phase 2 Budget 95 (baseline), Phase 3 Endgame you, Phase 4 Endgame Mercenary. Prices poe.ninja 1 Dec + live trade 2 Dec, 16s apart: baseline ~28d (two Enlighten 4 ~7d each, Bubonic Trail 2 sockets ~4d, Unnatural Instinct ~4d, the rest chaos); endgame Voices 3 small passives ~255d, Mageblood ~270d, Focused +2 amulet ~28d, Impossible Escape Pain Attunement ~56d, Mercenary claw ~14d, fractured-socket chest ~24d; budget Hubris 104680 ~1d (15 listed); endgame Hubris 130400 ~470d (5 listed) and Forbidden Necromancer pair (none listed) not counted.
- **Wishlist "Look for" lines: rolls, breakpoints and flask enchants (3 Dec, released in 0.2.127; he asked: "On flasks we need the enchantment show. Use when charges full etc" and "the rings, Ventors gambles. It should show what roll ranges we are lookiung , there might be bereakpoints ruetoo is vouching on").** New optional `rolls?: string[]` on WishItem, shown as gold ▸ lines under the row (`.wish-rolls` in wishlist.css). Filled for every Destructive Link item from his PoBs (each mod's range and his roll), e.g. Ventor 15% max (swap pair 11%), Hand of Phrecia aura effect 20-40% (his 40), Bubonic 16-24% reservation (his 24), Ungil 250-350% crit, Abyssus/Marylene/Taming versions; flasks: all "Used when Charges reach full" (Instilling Orb) + Abundant prefix, suffixes per stage, and a new Mageblood flasks row (increased effect prefixes). Ruetoo writes no numeric breakpoints except Mercenary belt 43%+ elemental attack damage with 120+ life and gloves 14-16% attack speed. Live trade 3 Dec: Phrecia 38%+ ~1c vs 40% ~10d; Bubonic 2 sockets 22%+ ~5d vs 24% ~16d; Ungil 300%+ 1c; Ventor 15% ~10c (extra Buy buttons for these). Other lists can use `rolls` too.
- **Mercenary Buy skips warrants with a second main attack (3 Dec; his screenshot: Frost Blades warrants with Spectral Helix came up, "seem low damage").** `merc::avoid` now also rules out 14 common main attacks (Spectral Helix / Throw, Cyclone, Lacerate, Cleave, ... and Frost Blades itself when it isn't the main), never one the build's own stage has. The list is short on purpose: the trade site answers "Query is too complex" past about 30 filter ids (logged out). Live 3 Dec, Ruetoo's Frost Blades stage: 604 for sale, cheapest 35c, none with Helix (before: 612, the cheap ones with Helix). The checker's red flags (`bricks`) flag them too.
- **Long-term Mercenary research + Buy reads each warrant (3 Dec; he asked "which merc is actually the best to aim for long term", then "do both").** Every Frost Blades Combatant warrant has the same kit (Inspiring Cry, Herald of Ice, Frost Blades, Static Strike + two of Wrath / Purity of Ice / Frostblink / Dash); gems can never change. The trade site can't tell which skill a support is on: of the cheap Frost Blades + Greater EDwA 3 + Greater Hypothermia 3 matches nearly all have EDwA on Static Strike; the real ones (both on Frost Blades, Ruetoo's endgame Mercenary PoB) were ~30-65d (6 listed), + Greater Faster Attacks none. Wishlist: Phase 4 starts with "The long-term Mercenary: Combatant warrant" (~30d, look-for lines). My build: `buy_build_merc` now fetches the cheapest 40 of each try (up to 3 tries), keeps the ones with the wanted supports on the main skill (`merc::check_listing`), opens nothing, and the row lists them (price, name, the main skill's supports, his other skills) each with a Buy that searches that seller only (`merc::for_seller`, `buy_merc_from`; account filter checked live), plus "All N on the trade site (not checked)". Preview: `?` app preview's sample build has a "Mercenary: endgame" stage and a fake answer.
- **NerfDis next steps from MASTER T's full 3.30 guide (1 Dec, released in 0.2.126; he sent youtu.be/o8atttVd-ek: "MasterT has made a 3.30 full guide and update. Look at it, update it, and help me know what to progress on my own lightning tendrils build with steps").** 7th built-in Wishlist list `nerfdis-next` from `src/data/guides/nerfdis-next-steps.md` (added to START in `src/Wishlist.tsx` so it's offered once). Sources: the video transcript (YouTube transcript panel), the mobalytics page (same URL, revamped 30 Nov) and its new PoB (the code is inline in the page HTML; saved as `MasterT Tendrils 3.30 full guide (PoB code).txt` in the repo root, untracked). Guide change: High Budget (Soul Eater) now stays on Duskdawn + top armour + Darkness Enthroned with two abyss jewels + 21/20 Tendrils + Runegraft of the Jeweller (a tattoo-like "Runegraft Mastery" that replaces any allocated mastery: 10% damage per unlinked socket in the 2H weapon; staff re-socketed 2-link + 4 single via bench); the +6 staff and a Twilight Regalia ES chest moved to Very High Budget. PoB 2.69 headless, guide config set "High Budget (Soul Eater)" on his imported character (his items/passives fetched with the app's login; Wickerman/viscera parts can't be imported): him 40M / 195k EHP; guide Endgame 70M/221k, High 142M/331k, Very High 292M/410k, Mageblood 593M (matches the page). Deltas on him: Darkness + 2 guide jewels +30% (but Dex 72 < 98 needed and chaos res 65->56), Tendrils 21 +13%, Runegraft +4.5%, together 61M; guide's 4 Wickerman parts +22% DPS/+15% EHP (74M); guide's body/helm +41% EHP each, gloves +18%, all four armour pieces 340k. Prices live trade 1 Dec (16s apart): Darkness 90%+ ~8c, crit multi + cast speed abyss jewel 5-15c, Eccentricity 21/x ~3-5d (21/20 ~17d), Runegraft 64c, Totemic Visage more max lightning ~3d, Orrery ~13c, Pocked Leg ~45c. The crafting list's "where you are" and order were updated to match. `pobcalc.lua` now takes POBCALC_KEYS for extra outputs (Str,ReqStr,Dex,ReqDex...). PoB source must be re-downloaded when the scratchpad is wiped (GitHub tag zip v2.69.0).
- **Wishlist tab (30 Nov, released in 0.2.122; he asked for "a checklist to progress towards the next build, or craft or purchase etc. Almost like a wishlist", design A Checklist with C's savings bar).** Build and gear > Wishlist (`src/Wishlist.tsx`, `src/wishlist.css`, `src/wishlistGuides.ts`). One list per goal (pills on top, + New list: empty or from a guide; rename by clicking the name; delete / clear ticks with a confirm). Top card: your stash worth (last whole-stash scan) / divines left to buy for the baseline (then the next unfinished step), a bar, "N of M pieces done", and days to go at the last 3 days' growth; lists with no prices show steps done instead. Rows: one tick box per piece, the item's picture, Craft/Buy tag, the guide's price, and "How to craft it" steps with pictures. Items with stash words (`find`) tick themselves green when the last stash scan has them (`wealth_find`, local only). "+ Add an item" for your own (name, cost in divines, how many; its name is the stash search). Two lists to start: **SebK Fireball swap** (the save-craft-swap plan, phases A-C = ~210d baseline, steps 3-6) and **NerfDis Tendrils crafting**, read from `src/data/guides/mastert-tendrils-crafting.md` (written by the NerfDis session from MASTER T's guide and videos: "## " section, "### " group, "- [ ]" tick, other lines notes, **bold** and YouTube links clickable; a line's picture is the longest item name in it). Kept in localStorage ("wishlists"), front-end only (no Rust change). Tick ids come from the line's words, so editing the guide keeps other ticks. Checked in the browser preview with his real stash index (Enlighten and Skeleton Wheel ticked themselves). **Later (30 Nov, released in 0.2.123):** a third list **NerfDis build check** (`src/data/guides/nerfdis-build-check.md`: bleed/stun gaps, the chest's lightning res vs The Wise Oak, cheap damage, wasted mods, plus "Passes" and "Things to know" notes). Built-in lists added later appear once in saved lists (`wishlist.offered`; deleting one keeps it gone). Gems can need a level (`level` on an item): his level 1 Enlighten had ticked "Enlighten, level 4" (he asked why), now it doesn't. **Buy buttons (30 Nov, released in 0.2.123; he asked for "BUY links for whatever we can buy"):** guide lines carry `{buy: Name}` (the trade site's own search box), `{buy: Base; ilvl 84; clean}` `{buy Label: {trade query json}}` or `{buy Regal Orb: bulk regal}` (currency: the bulk exchange, since single-listing search finds none) (`parseBuys` in `src/wishlistGuides.ts`); SebK's uniques, gems and bases get one from their name (Enlighten asks gem level 4+). The button opens the trade site with the search in the link (`?q=`, instant buyout, cheapest first, league from the stash scan). No account call. Beasts aren't on the trade site, so the Croaker line has none. All 34 item searches found listings on the live trade API (+1/+1 Lapis Amulet only 5); the bulk links' ids come from the site's own list and Regal Orb checked live (8 sellers). Testing too fast hit the site's 30-minute IP lockout once: keep 15s+ between test searches. **Flame Link aura bot list (30 Nov, released in 0.2.124; he sent Crouching Tuna's video youtu.be/LmPlhW97buY + Maxroll planner yv3bhk0g: "build it into our wishlist and price it up. Im contemplating building into this").** `TUNA` in `src/wishlistGuides.ts` (4th built-in list, id tuna-flamelink): read from the planner's own JSON (planners.maxroll.gg/profiles/poe/yv3bhk0g: profiles "Omni Merc" and "Mageblood/HH", gear per slot, gems, tattoo ids, which map to names in PoB's Data/TattooPassives.lua) and the video transcript (YouTube's transcript panel in the browser pane; the timedtext API returns nothing). Phases: 1 your gear + 2 the Mercenary (baseline), 3 Animate Guardian (Kingmaker, Garb), 4 Headhunter (he says before Mageblood), 5 Mageblood + Melding, Optional (Tuna's +1-curse Omniscience, 900d-3 mirrors on trade, not counted; Paradoxica bossing swap). Prices: poe.ninja (prices_poe1.json) and live trade searches 30 Nov, 16s apart. Surprises: Impossible Escape Vaal Pact 20c (he said 60-100d), no Elegant Hubris 4891 listed, Replica Dragonfang +3 Flame Link 15d+, Watcher's Eye Haste phasing ~1d but with Determination 50d+, Aegis Aurora +2 duration ~20d, Mercenary gloves/boots with a fractured abyss socket ~23d each (boots counted as plain), Omniscience +1 curse 900d+. Totals: your gear ~98d + Mercenary ~65d = ~163d baseline; Animate Guardian ~32d, Headhunter ~190d, Mageblood + Melding + flasks ~291d. Checked in the browser preview (list appears, prices, pictures, Buy buttons). **Redvile EK shrine list (30 Nov, released in 0.2.125; he has a level 95 Elementalist and asked to "add the low budget EK gear to my wishlist and the progression steps"; the first version went into commit ca527ae by accident, with the HANDOFF of 0.2.124).** `REDVILE_EK` in `src/wishlistGuides.ts` (5th built-in list, id redvile-ek). Setup ticks (respec to "EK Low budget", block the two map mods, spectres, Vaal Clarity), Phase 1 = his Low budget PoB piece by piece (baseline ~144d: two shrine + extra-projectile Covetous Dark ~20d each, Lost Unity 23d, Elegant Hubris 26220 ~45d (5 listed), Enlighten 4 ~7d, Greater Bat's Wings ~5.7d, Stormshroud ~5d), then what each next tier changes, diffed from his PoBs: Phase 2 Mid (Headhunter, Watcher's Eye Clarity mana ~25d, Unnatural Instinct; drops the Inspired Learnings), Phase 3 Mid-high in his order (Progenesis ~163d, Focused amulet, Aurseize Despair implicit ~50d, Oriath's End; Wine, Forbidden Flame+Flesh Void Beacon ~111d+25d, Impossible Escape Ghost Dance ~5d, Hubris 121020 ~180d), Phase 4 High (his amulet/ring pastebin crafts, Foulborn Headhunter minimap icons ~800d, Impossible Escape Pain Attunement ~60d; Hubris 56340 800d+ not counted). Prices poe.ninja + live trade 30 Nov, 16s apart. His PoBs have no shrine / Inspired Learning buffs switched on, so their defence numbers are the un-ramped build (he pointed this out). Checked in preview-app.html (list, prices, pictures, Buy buttons). **Dual Strike Gladiator list (30 Nov, released in 0.2.126; he sent Ruetoo's sheet rows Dual Strike Cheap / Swap with new Claw / Crit Dual Strike: "Make a wishlist, pob, gear price etc. I wanna maybe play it").** `RUETOO_DS` in `src/wishlistGuides.ts` (6th built-in list, id ruetoo-dualstrike): Setup (Duelist to Gladiator: his Cyclone Slayer; add the PoB; ES before Chaos Inoculation), Phase 1 = Cheap PoB piece by piece (baseline ~40d: Covetous Dark shrine ~18d, Stormshroud ~5d, Watcher's Eye Wrath pen ~4d, the rest cheap), Phase 2 = new claw swap (three Feed the Fury dual-wield large clusters ~28d each = the whole gain, 22m to 33m in PoB; Zana's, Manifold ring, Light of Meaning; Forbidden Impact pair none for sale; his Precision Watcher's Eye ~85d gives only +4%, not counted), Phase 3 = Crit (Diamond shrine Screams ~600d, Lethal Pride 14812 ~28d, Kingmaker ~31d AG, Wickerman parts). PoB 2.69 headless with his settings: Cheap 19m DPS 10.4k ES, Swap 33m 12.4k, Crit 742m 15.3k. `Ruetoo Dual Strike Gladiator (PoB code).txt` in the repo root (untracked): the three PoBs as stages (+ his two AG gear sets), notes = a short guide; re-make with `node tools/ruetoo_dualstrike/merge.mjs <scratch dir> tools/ruetoo_dualstrike/notes.txt "Ruetoo Dual Strike Gladiator (PoB code).txt"`. Checked in preview-app.html (list, prices, Buy buttons); Wickerman parts and the Guise have no pictures.
- **My build shows every item's lines like PoB (29 Nov, released in 0.2.121; he said jewels with implicits "like Corrupted blood immunity" weren't shown, "everything PoB shows is important for our build app to show").** `BuildView` `ItemMods`: read from the item's game-style `copy` (keeps implicits apart): item level / quality / "Limited to" in one muted block, then enchants, implicits, mods (crafted / fractured marked), and Corrupted / Mirrored in red, split by thin lines. Always shown (no more "Show its mods" / click to open) on the Jewels tab, the Gear and gems detail and the gear list. Jewel rows also show each implicit as a red tag under the name (SebK's "Corrupted Blood cannot be inflicted on you" Cobalt Jewel). `pob::item_gear`: a magic item's base is now its real base (`copy_base`: "Vivid Cobalt Jewel of the Elements" -> Cobalt Jewel) for its picture; Buy already asked for the implicit. Checked in preview-app.html?build=real on SebK's code.
- **Pop-up checks an identified item's mods (29 Nov, released in 0.2.120; he asked why a Ritual reward "Dragon Bite" Eagle Claw showed in game when the pop-up said Hidden by raresendgame).** NeverSink's identified-mods rules (`$type->rareid`, `rareblendid`, `magicid`, `exoticmods`…) use `HasExplicitMod` with the game's mod names, which the pop-up only knew for jewels. `craft::gear_mod_names` names each explicit mod of a copied identified magic/rare item: its line's wording finds the mod family on that base (`poe1_craft.json`), its first number picks the tier (catalyst quality taken off); None (stays "could differ") if any mod can't be named; crafted mods are skipped. `read_item` fills `Item.mod_names` with it. `evaluate` now counts like the game: the item's mods whose name contains one of the words ("Tacati" matches "Tacati's"; NeverSink's vowel mod-count trick relies on it). His claw (Flaming, Electrocuting, of Incision, of Destruction, mana regen) = 3 of the list -> `rareid › weapon_elepure`, Show. Test `claw_mod_names`.

- **Map tracker follows a character switch; Ritual fragment counted (29 Nov, released in 0.2.118; he reported "An Audience with the King" from a Ritual map wasn't counted).** Not a Ritual problem: at 17:15 he logged out of PeeOhEe and played NerfDis. The game log never names the character you pick (only level-ups do), so the tracker kept reading PeeOhEe's bags: his Sanctuary (Ritual reward and all) and Citadel came out with no loot, not even "loot not read", and NerfDis's deaths weren't counted. Checked live: the site's `lastLoginTime` is each character's last zone change (NerfDis 17:42:28 = his last zone load, PeeOhEe stuck at 17:15:34). Now a login-server line (`journey::is_login_line`: character select or reconnect) or an editor start marks the character unsure; the next bag read asks get-characters which one saved at that zone change (`loot::now_playing`), and a read still unsaved on its second try asks too (`play_app::check_character`). A switch moves the name, level, deaths and loot reads to the new character and drops bags read from the old one (that visit shows "loot not read" instead of counting their whole bags). Also: "An Audience With The King" now sorts as Fragments, not Other (it was already priced, about 40-49c). Tests `reads_the_character_you_switched_to`, `ritual_fragment_is_a_fragment`, `spots_logging_in_again`. The two lost maps can't be recovered. **Follow-up (29 Nov, released in 0.2.119):** he updated to 0.2.118 inside City Square; the bags kept from going in were PeeOhEe's (read by 0.2.117), the switch dropped them, and nothing re-read NerfDis's, so the map said "your bags weren't read as you went in". `prime` now always re-reads the bags when the editor starts inside a map (the site still holds them as of going in), not only when none were kept. Machinist's Vault, Moment of Reverence and City Square (17:48-18:03) are lost too.
- **SebK's life-stacking Fireball Gladiator as a budget ladder (29 Nov; he asked to farm with it on a budget: "help me … figure out a budget to get it going").** Source: SebK's PoB pobb.in/XV1WIKD4z8pC (video cytG-TVmqSE). `SebK Fireball life stacker (PoB code).txt` in the repo root (untracked): 6 steps, each a cheaper copy of his PoB (own gear, gems, tree copy, config), using real trade listings of 29 Nov for the stand-in rings/amulet and the Shaper-mod claw he's buying. Path of Building numbers per step (with his settings; PoB default settings give ~18x less, MASTER T's Tendrils PoB drops ~15x the same way): 1 ~220d 16m DPS 16.4k life 2.6 casts/s; 2 +Greater Spell Echo ~300d 28m; 3 +Kalandra and an 80d Simplex amulet ~400d 40m 17.8k; 4 +cast-speed Helical rings ~560d 70m 18.7k; 5 +Voices ~800d 85m 20.1k; 6 +Echoing Screams ~1950d 148m 17.3k (his own gear: 160m, 17.6k). Found by PoB: Massive is the best Screams version short of Echoing (~0.5d vs ~1150d); Reclaimed Malevolence (~140d) and level 5 Awakened Enhance (~150d each) add ~nothing, so they're left out; the claw's Exarch "triple damage" line does nothing for Fireball (attacks with the weapon only), Shaper's +1 projectile is the one to want. His jewels, gloves and boots (kept in every step) cost ~150d on trade 29 Nov, mostly The Adorned 90%+ (~47d) and 8 corrupted magic jewels (~3-6d each); the Prodigious Defence/Mage Hunter/Thaumophage large cluster had no listings (craft). tools/pob_headless/importchar.lua turns a pathofexile.com character into PoB XML. 29 Nov later: he keeps NerfDis (Tendrils) as main and saves/crafts toward this; the Guide is now a save-craft-swap plan (phases A-C to a ~210d baseline = step 2, then steps 3-6), with PoB-tested choices: 75-89% The Adorned (~1d, -5% vs 90%+ at ~47d), uncorrupted Apostate (-6% vs ~150d corrupted), jewel corruption implicits ~3% total, Force of Darkness anoint +13% (Prismatic Oil ~10d), Mage Hunter carries the spell cluster (Prodigious Defence can't roll on spell clusters in 3.30). Ring/amulet crafting via Deafening Essence of Scorn is unproven: Heist experimented bases show negative mods on trade, cause unknown. Re-make: `node tools/sebk_fireball/ladder.mjs <scratch dir> tools/sebk_fireball/notes.txt "SebK Fireball life stacker (PoB code).txt"`.
- **Path of Building from the command line (29 Nov): `tools/pob_headless`.** PoB's own calculations without its window, so build questions get real numbers instead of guesses: PoB's source zip (GitHub release tag; 2.69.0 used, ~660 MB, unzip outside the repo), a tiny Rust runner for PoB's LuaJIT (`luahost`, loads PoB's runtime/lua51.dll) and `pobcalc.lua` (adds the real Inflate/Deflate through PoB's zlib1.dll; without it timeless/abyss jewels fail and life comes out at ~3.5k). Takes PoB XML, prints life/DPS/EHP/res per build; matched SebK's PoB exactly. Note: PoB counts one Fireball hit per cast, so extra projectiles don't show in its DPS.
- **Redvile's EK shrine stacker as one build for My build (29 Nov, released in 0.2.117; he asked: "take all the pobs and notes and info for the ek shrine stacker and make me a pob, progression guide etc. I want to transition into this in our app").** Source: Redvile's Google sheet (3.30 tab). `Redvile EK shrine stacker (PoB code).txt` in the repo root (untracked, like Ruetoo's): 16 stages = his Kinetic Blast Necromancer levelling PoB (pobb.in/3f6OilA5w4Kv, 10 stages; his "Level 28 KB optional" gem set left out) then his six EK Elementalist tiers (Low 200d, Mid 450d, Mid-high 700d+, High 1500d+, Giga weapon swap, Giga Original Sin), each with its own tree, gems, gear and config set. Nothing of his changed except the Perfect Guardian Turtle put on every EK Raise Spectre gem (his notes). Notes = a stage-by-stage checklist written for GROBBS (how the build works; getting there from the Scion Luminary: new Witch, change ascendancy by refunding the points and redoing a Lab, flagged as unchecked for 3.30; map mods to block), a Wickerman list for the KB stages (his pastebin), then Redvile's own words: sheet notes per tier, amulet/ring/wand/shield crafts, the KBoC checklist and his levelling notes. Re-make it (e.g. after he updates his PoBs): `node tools/redvile_ek/merge.mjs <scratch dir> tools/redvile_ek/notes.txt "Redvile EK shrine stacker (PoB code).txt"` (downloads the codes itself).
- **Wickerman parts from PoB's own slots, per stage (29 Nov, released in 0.2.117; Redvile keeps them there, not in notes).** `pob::parse`: gear in the Head / Body / Arm / Leg slots becomes `Stage.wickerman` (`slot_wicker`: version from the item's own mod, else Lesser/Greater; poedb's picture, drops and search; the item's mod and a by-name search where poedb lacks that version, e.g. Greater Skeletal Tail) and is no longer in the stage's gear. The Wickerman tab shows the stage's parts, else the notes' list. `notes_wickerman` now also uses the part's name written in the guide ("Greater Skeletal Tail: …"), reads poedb's "Uber"/"High2" versions as Greater, and keeps the guide's own mod when none of poedb's versions fits. Test `wickerman_parts_in_pobs_own_slots`.
- **My build > Guide tab (29 Nov, released in 0.2.117).** `Build.notes` (the PoB's notes as written); the Guide tab (only when a build has notes) shows them with PoB's ^x colours and a tick box on every "[ ]" line (kept with the have-ticks, key "guide|<line>").
- **Spectres and Animate Guardian gear from the guide's notes (28 Nov, released in 0.2.115; he saw 0.2.113's empty tabs on Ruetoo's guide: "SURELY the guides talk about this").** Ruetoo names them only in the PoB notes ("Spectres - Perfect Spirit of Fortune and Perfect Forest Warrior / (Carnage Chieftan and Warcaller until …)", "Early Game gear for Animate Guardian: Dying Breath, Leer Cast, Belly of the Beast, Southbound, Rare boots …"). `pob::notes_minions`: lines with "spectre" (+ a following "(…)" line = for-now picks) matched against PoB's spectre names (longest first, "chieftan" typo), lines about Animate Guardian/AG gear + the next two lines matched against `gear::uniques` (slot from its class; names our list lacks, like Dying Breath, become "Guide item N" with picture, no Buy). Used when the gem has no pick / no item set; the guide's words show as a gold quote on both tabs. Test `minions_from_the_guide_notes`.
- **Wickerman parts from the guide's notes (28 Nov, released in 0.2.116; he said: "we dont have wickerman parts on our PoB for the luminary").** Ruetoo's notes have a "Wickerman progression" list: HEAD / ARM / Torso / LEG headings, each part written as where it drops + its mod ("Map: Armoury Warmonger (15-20)% increased maximum Energy Shield"), "Med"/"High" lines, "Endgame" after a gap. `pob::notes_wickerman` matches each to the game's part from `core/data/poe1_viscera.json` (164 parts from poedb: slot, drop bosses, Low/Med/High mods and poedb's trade query; `node tools/viscera_data.mjs` re-makes it): boss/zone named, share of the mod's words, version word, and the mod's numbers (versions share words). `Build.wickerman`; My build > Gear and gems > **Wickerman** tab (not on Mercenary stages): picture, "Lesser/Greater" name, mod, drops from, the guide's own lines, have tick, Buy (`buy_wicker_part`: poedb's query, instant buyout, cheapest first; checked live in Covens). Test `wickerman_parts_from_the_guide_notes` (all 8 of Ruetoo's, incl. "Boneshaper" poedb doesn't know, matched by its mod to Greater Bonestalker's Ribcage).
- **Filters > "Make a copy" card reworded (28 Nov, released in 0.2.116; he asked how to make a levelling copy of Blasting: "its not clear how to use").** Was "Save “X” as a new filter" / "Keep following". Now says what the copy gets, the tick box reads Linked / Separate in words, and a line says to pick the copy in game under Options → Game → Item filter.

- **Ctrl+D: Path of Building's verdict (28 Nov, automatic in 0.2.113, a button since 0.2.114; he picked "PoB numbers in more places").** Command `pob_check` (worn_app.rs): the copied text as is (PoB reads Ctrl+C and Ctrl+Alt+C, checked with his Berek's Respite) in each slot it could go in (`compare::slots_for`, both rings) of the build stage shown on My build; `PobCheck` (src/PobLine.tsx, shared `PobLine` with Upgrades) under Better than mine?: "Path of Building · Luminary, Swap at Merciless Lab", a PoB line per slot ("Ring 1 instead of …"). **An option, not automatic** (he: "This should be a OPTION not mandatory on the price checker"): gear shows an "Ask Path of Building" link, and an "Always" tick (localStorage `pob.ctrl-d.always`, off by default) makes it ask by itself. Nothing for items that don't go in a slot; "No numbers: …" when PoB isn't installed. Live: Berek's Respite in his Ring 1: Life −214, ES −68, cold −41%, chaos −45%, EHP −1,930. Buy can't have it (it opens the trade site in the browser).

- **Gear and gems as the game's character screen, a tab each for you / Mercenary / Animate Guardian / Spectres (28 Nov, released in 0.2.113 with the atlas Import a tree line, built from a clean worktree of b68fa6b so the Ctrl+D PoB work (5715285) is NOT in 0.2.113 although the v0.2.113 tag points at it; he asked for minion info: "which spectres, how many and what gear the animate guardian uses", then that the sheet was too long and the alternatives unexplained; he picked mock-up "F").** `pob::parse` gives each stage `minions`: Raise Spectre gems' `skillMinion` (main) + the build's `<Spectre>` list (PoB's spectre library), names from `core/data/poe1_spectres.json` (PoB's Spectres.lua, made by `tools/build_check_data.mjs`), `spectre_limit` from `buildcheck::spectre_limit` (PoB's gem level table to 40, `spectres`/`spectresQ` in poe1_buildcheck.json; + gem levels from gear, socketed levels, "+N to maximum number of Spectres" from tree/gear/jewels; no supports), and the Animate Guardian's item set (gem's `skillMinionItemSet`, else a set named "Animate Guardian"/"AG"/"guardian"; a named set wins over a pointed set the player wears; that set is no longer its own stage). `BuildView` `GearDoll`: items in the game's layout with their pictures and a gem count, click one for its sockets, its gems (each linked group a line), Buy / Price / Craft, have-tick and mods. Owner tabs: Mercenary = the "Mercenary:" stage named most like this one (dropdown for others) with "A Mercenary like this" and its skills. "Alternatives" are now a folded "Spare items in the guide", grouped by item class with "instead of your …", doubles counted (×2), uniques you already wear left out. Magic items (flasks) get their base's picture (`magicBase` in icons.tsx). My build list: **Copy code** and **Edit code** (paste a newer PoB export over it; `pob_code` in lib.rs). Checked in preview-app.html?build=real (POB_JSON=public/_pob_sample.json pobdump) on pobb.in/1pm8DU7V1vN6, GNjgonpFbGsW, d3eVCew-AbSN and his Ruetoo code; test `minions_spectres_and_guardian_gear`.

- **Buy asks for totals (28 Nov, released in 0.2.111; he asked: resistances "(except chaos) and max life etc are PSeudo tags, so we can filter by how much").** `buy_query` on a rare / magic item: total life, fire / cold / lightning resistance and Str / Dex / Int (`compare::totals` of its own rolled mods, crafted and implicit left out) become the trade site's pseudo totals; the mods that make them up aren't asked for one by one. **No numbers in them** (0.2.111 put a minimum a tenth under; he said "IM NOT SAYING TO PUT A MINIMUM IN", "the numbers in them are irrelevant": he types his own), movement speed is a total too, and fire / cold / lightning are one `pseudo_total_elemental_resistance` (he: "doesnt have to specify which") (released in 0.2.112). Chaos and everything else as before (no numbers). Checked live: his level 68 gloves as Murder Mitts with life 81+, fire 36+, cold 31+: 210 for sale.

- **My build > Best points (4 Dec, not released yet; he sent pobredux.com and said "start it").** PoB Redux (github.com/pobredux/pob-redux, MIT, Tauri + Svelte, runs PoB's Lua through mlua/LuaJIT and bundles PoB, so no install needed) was checked: our worker already does the same through his installed PoB, so we took its features instead. Its Node Power is PoB's own `CalcsTab:PowerBuilder`; ours is `nodePower` in `src-tauri/pob/worker.lua` (cmd "power"): every non-ascendancy notable/keystone up to 12 points away is tried with `addNodes` = its whole `node.path`, and every taken one with `removeNodes` = `node.depends`; answers the change in damage (PoB Full DPS when the build ticks skills for it, else the main skill's CombinedDPS, else its minions'), TotalEHP, Life, ES, plus the path ids. `pob_worker::power` + `worn_app::pob_power`; `src/BestPoints.tsx` (tabs More damage / More toughness / Points to take back, sorted per point, "On tree" rings the path in gold on the Tree tab via TreeView `marks`). ~4-10 s per stage, kept while the editor is open. Checked on MasterT Holy Fire "Stars NOT Aligned" (365 passives): Slum Lord +8% (right: his guide takes minion-damage clusters), Searing Heat +13% for 4 points, Sanctuary big EHP; refunding Supreme Ostentation shows +EHP but PoB doesn't check gear requirements (warned). Test: `POB_WORKER_EXE=<built editor> POB_FILE=<PoB code file> POB_STAGE=<stage> cargo test -p poe-filter-editor pob_power_live -- --ignored --nocapture`. Next from PoB Redux if he wants: "what's wrong with this build" list, compare two builds side by side.
- **Real Path of Building numbers in Upgrades (28 Nov, released in 0.2.110; he said "build it in" after the try-out).** `src-tauri/src/pob_worker.rs`: finds PoB Community (its uninstall entry, `reg query`, else usual folders), starts the editor again as `--pob-worker <PoB folder> <scripts>` (`run()` checks first, no window), which loads PoB's own lua51.dll with `libloading` and runs `src-tauri/pob/worker.lua` (PoB's HeadlessWrapper + `_SimpleGraphic.def.lua`, MIT, see `src-tauri/pob/NOTICE.md`; our `inflate.lua` for timeless jewel data). JSON lines in, "@@POB@@" lines out; started on first use (~2.7 s incl. loading the build), kept, restarted if it died, killed after an error. `listing_text` writes a trade listing in PoB's layout (mods can be text or records with "description"). Upgrades (from a build, logged in): each result gets `pob` = PoB's numbers minus the stage's (Life, ES, EHP, DPS, resistances, attributes...), shown as a "PoB" line in green / red; `pob_note` says why when there are none. Checked live on his Luminary "Swap at Merciless Lab": Deicide Mask listings came out e.g. Life +61, ES −87, Fire res +26, EHP +520, and one with less life EHP −929; release build works too, helpers close with the editor. Dev tests (need PoB + his PoB file): `POB_WORKER_EXE=<built editor> cargo test -p poe-filter-editor pob_live pob_trade_live -- --ignored`.

- **Weapons in Upgrades (28 Nov, released in 0.2.110; he picked it from the Left to do list).** A rare / magic / normal attack weapon in Weapon 1 / 2 gets a plan with `Plan.dps` (`upgrade::dps_of`): base damage and attack time from `core/data/poe1_weapons.json` (361 bases, `node tools/build_weapons.mjs`, from RePoE base_items), plus local flat damage, % physical, attack speed, quality counted at least 20% like the trade site (its listings say `dps_aug`, checked live). The search is the same weapon category with `weapon_filters` pdps / edps / dps above yours, wearable at the stage level, cheapest first; listings are scored by the site's own `extended` DPS. The page shows "141 physical DPS" with Physical / Elemental / Total to pick what to beat. Uniques (picked for what they do; levelling uniques scale with level) and spell weapons aren't listed. Live check: wands 142+ pdps at level 68 or lower: 10,000+ for sale from 1 alch.

- **Dust tiers start at 100k / 50k / 25k (28 Nov, released in 0.2.110; he asked after changing his own).** The first defaults (50k / 20k / 10k at item level 84) lit up 6 in 10 of the 1,349 uniques (typical unique about 16k); now about the top 1 in 9, 1 in 6 and 1 in 3. Only filters that never saved dust settings get the new numbers.

- **Hourly prices fixed after an auto-update (28 Nov, released in 0.2.109).** His prices were 4.5 h old: `ask_github.txt` said "couldn't ask: … gh auth login" though `gh` is signed in (keyring). `gh` run without APPDATA says exactly that, and the editor restarted by the updater seems to run without it. `price_tick::ask` now sets APPDATA for `gh` (the data folder's parent, from `dirs::data_dir`) when it's missing. I started the price job by hand the same day so his prices caught up.

- **Ctrl+D and F2 show a unique's dust (28 Nov, released in 0.2.109; `dust::of_unique` existed but nothing showed it).** Command `unique_dust` (dust_app.rs, PoE 1 uniques by name, Foulborn stripped): dust at the copy's item level, quality and influence count; `UniqueDust` in Dust.tsx under the base-worth line in both windows: "Disenchants for about 26k Thaumaturgic Dust (a level 84+ one gives 53k)". Corrupted implicits aren't counted (the tooltip says they add more).

- **Atlas optimiser: Close call (28 Nov, released in 0.2.109; the plan's "solid or guess by re-solving with shaken weights").** After the plan is built, `optimise_with` solves it again 6 times in parallel with every income source the model marks `conf: "guess"` paying 70-130% of its number (`Problem::shake(seed)`, deterministic). `NodeWork.kept` = share of those trees that keep the point; under 2/3 shows a gold **Close call** badge in Build a tree (tooltip: stayed in N of 6, worth testing in your own maps). Adds about 50 ms in release (Profit ~145 ms). Checked: Ritual, Legion + Harvest, Breach, Expedition + Essence keep 23-27 of their main points in every re-solve; one or two per plan are close calls.

- **Built trees remember what they're built for (28 Nov, released in 0.2.109; the plan's "save his Threads / goal with a strategy").** `Strategy.ask` keeps the optimiser's Ask (goals, mechanics, priority, Always / Never, Threads, altar, maps, build) when Build a tree saves; its Threads also go in `device` so the in-game panel's map device notes list them. My trees → a built tree → **Change what it's built for** reopens Build a tree set up exactly as it was built (`rebuild` in Atlas.tsx writes the `atlas-picks-*` / `atlas-opt-*` keys and remounts AtlasPicks). Trees saved before this have no setup to reopen.

- **Mobalytics creator picks: looked 28 Nov, not built.** Its 3.30 atlas content is one early-atlas guide (Big Ducks) and community profiles; the old atlas-strategy pages 404. Any poeplanner / Mobalytics tree link already imports through "Add a tree from a link". Look again next league.
- **Optimiser vs his own maps: too few maps yet (28 Nov).** 12 maps on the Ritual tree, 4 Terror Shrine, 15 Many bosses + Harvest, 40 with no tree. Check `tree_results` against the optimiser's ranking once each tree has ~50 maps.
- **Farm finder: Copy for Claude (28 Nov, released in 0.2.109; the planned "AI part").** A link under the results (`forClaude` in FarmFinder.tsx) copies everything the finder knows as plain text: data dates and divine price, his filter choices, creator strategies' div/hour and costs, the top 8 mechanics/mixes with score, verdict, Threads, maps, top drops, why / careful notes and his own maps' numbers, his own trees, then a question to ask. Numbers only, no account details.

- **Game windows say which are open (28 Nov, released in 0.2.109; the gap left from UI pass 3).** `play_windows_state` reports each window as open / map (put away for the map, `HIDDEN_FOR_MAP`) / closed; the Windows part checks it every 1.5 s and after each click. Tiles show **Hide + a green "Open"** or **Show**, "Away for the map" when put away, and an open tile gets a green border (`WinStates` context in Play.tsx).

- **Build Buy respects the stage's level (28 Nov, released in 0.2.109; he said the level 68 swap stage's trade links found rares needing level 84).** `buy_build_item` takes the stage title; `buildcheck::title_level` ("level 68-90" -> 68) caps the search with `req_filters.lvl.max` (or your character's level from the game's log when that's higher, `play_app::char_level`) (`trade::max_level`, checked live: Torturer's Mask rares 9293 any level, 0 at 80, all at 90). If a rare's base itself needs more than the stage's level (`buildcheck::wear_level`; Torturer's Mask, Phantom Mitts and Phantom Boots need 84), Buy searches the best base of the same kind you can wear (`buildcheck::wearable_base`: same item class, same defence type or Str/Dex/Int pattern, highest level that fits; his helmet -> Deicide Mask, gloves -> Murder Mitts, boots -> Assassin's Boots) with the same explicit mods (`trade::swap_base` drops the old implicits); he asked: "If the base is too high level, we should use the lower level bases with similar modifiers". Checked live: 47 Deicide Mask rares with his helmet's four mods at level 68 or lower. The Check tab's "Not wearable yet" note names the base to wear until then, and the Gear and gems list tags the row itself ("needs level 84 · wear Deicide Mask until then", `StageCheck.later`). Uniques can't swap: the note says "this base needs level N". Nothing wearable: it shows every level and says so. Dev tool: `core/examples/buyof.rs`.

- **Map tracker Track box (28 Nov, released in 0.2.108; he's levelling a new character through maps and asked "couldn't we just have a Track checkbox? Itd still be cool to see what drops even if its not tracking against a strategy").** The tracker always records maps (it reads Client.txt whether its window is open or not, and catches up after the editor was closed). Unticking Track (`PlayStore.untracked`, `tracker_set_tracking`) makes this map and the next ones count for no atlas strategy (`atlas: None`); they're still timed and their loot still shows. Picking a strategy in the drop-down ticks it again. Already-run maps: My maps → Map runs, tick them, "None (leave them out)".

- **Look editor keeps your place (28 Nov, released in 0.2.106; he said: "everytime i click save look, our previous window jumps back to the top. Persistent windows /.placement is better").** `StyleEditor` remembers the page's scroll when it opens and goes back there on Save or Cancel (retrying for a second while the page's lists reload); on open it brings itself into view with its heading.

- **Prices page fixes and copy/paste looks (28 Nov, released in 0.2.105; he asked after 0.2.104: the bases price "is it divine or chaos?", "copy the look of tier 1, or any look i want and add to another filter/look", and the dust list "look like rare bases").** Bases: the box now says "chaos or more" with the divine amount beside it and a "Use 1 divine" link. Dust list shows the unique names (orange) with "Unique <base>" under them (`DustPick.names`). The dust and price tier lists were squashed by the Tiers page's `.tiers` grid; that rule is now `div.tiers`. Look editor (`StyleEditor`, used on every page) has Copy this look / Paste copied look, kept in localStorage `look.copied`.
- **Dust uniques (28 Nov, released in 0.2.104; he asked: "a filter option for Dust uniques with a threshold of how much dust they give? or tiers").** Prices page, card "Uniques that give lots of dust" (PoE 1 only, off by default, saved with the page; works with price tiers off). Tiers like price tiers: "gives N dust or more", own look each (default 50k / 20k / 10k, NeverSink's own exdust look: orange on dark blue, purple beam; tier 1 sound 3). The game's formula (poedb.tw/us/Kingsmarch, Disenchant tab, 3.30): dust = 5 * floor(25 * value * clamp(ilvl - 64, 1, 20) * (1 + 0.5 * (influences + corrupted implicits) + 2 * quality / 100)); `value` is per unique, so item level matters most (84+ = 20x of 65). A filter sees only the base, so a base counts at its lowest-dust ground unique (Replica / Foulborn left out), and each tier gets one rule per item level it needs (`dust::level_for`). Quality etc. not counted (only ever more). Bases NeverSink already makes loud (uniques t1, t2, multispecialhigh) are left to him; six-links too; price tiers come first. Data: `core/data/poe1_dust.json` from `node tools/build_dust.mjs` (poedb values + trade site `data/items` for bases; 582 bases; 46 trade uniques have no poedb value and are skipped, mostly new 3.30 names such as Bloodboil, Deshret's Vise). Code: `core/src/dust.rs` (5 tests incl. the real NeverSink file), `src-tauri/src/dust_app.rs` (`dust_picks` for the card's base list with item pictures), `src/Dust.tsx`. Rerun the build script each league.
- **"A Mercenary like this" on Mercenary stages (28 Nov, released in 0.2.100; Greater supports / instant buyout in 0.2.102; he asked: "still dont have trade links for mercenaries").** My build, any stage whose title has "mercenar" and gems: a first row with Buy and Price. `merc::from_build(groups, index, need)`: main attack = the group with the most supports whose skill is a Mercenary skill on the trade site; supports match in any tier ("Hypothermia (Tier 2)" or "Greater Hypothermia (Tier 3)"). Buy (`buy_build_merc`) searches instant-buyout Mercenary Warrants (28 Nov, he asked; was "and in person" in 0.2.100) with that skill and all its supports as Greater (Tier 3), no bricks (0.2.103, `merc::avoid`: Wild Strike, Kinetic Bolt, Leap Slam, Flicker Strike, Brutality; Pierce on Frost Blades; Dash on bow/wand Mercenaries; Kinetic Rain and Deadly Ailments aren't trade stats; 28 Nov he asked; a listed brick support is never asked for); with none for sale, one Greater support fewer down to two, then any tier. Live 28 Nov: 54 for sale with all three Greater, cheapest 10c = Frost Blades with Greater EDwA + Greater Hypothermia on it (the any-tier search's 1c tops were weak: Pierce, supports on other skills). Price (`price_build_merc`) opens the price window with a warrant copy (`warrant_text`), supports tickable there. Live 28 Nov: Frost Blades + EDwA/Hypothermia/Faster Attacks found 4,723 Combatant warrants from 1c. The trade site counts a support on any of the warrant's skills, not only the main one. `pobdump` prints the search with POB_BUY on a Mercenary stage. His combined Ruetoo code's Mercenary stages now hold the Mercenary's own skills (Frost Blades + 3 supports, Static Strike + More Duration, Dash).
- **Mercenary gear sets show in My build (28 Nov, released in 0.2.99; he asked after Ruetoo's Luminary guide showed no Mercenary gear).** `pob::parse`: a gear set no stage picked up (no tree or gem set named after it, e.g. "Merc Gear for Swap", "Mercenary Ideal Gear (Combatant)", "AG gear") becomes its own stage after the others, gear and abyss jewels only. `stage_act` returns None for titles with "mercenar" (not "merc": Ruetoo's "Merc Lab" is the Merciless Lab), so follow-my-game never lands there. `buildcheck::check_stage` skips stages with no tree that are gear-only or Mercenary (one ok note), and Check hides the Str/Dex/Int line when it has nothing. Tests: `unworn_gear_sets_become_stages`, `mercenary_gear_is_not_checked_against_you`. Checked with `pobdump` on Ruetoo's and OrionNotOnion's codes. His combined guide code is in the repo root, untracked: "Ruetoo Luminary aurabot (PoB code).txt" (all stages, his twink levelling gear, four "Mercenary:" stages with gem sets of the same name).
- **UI pass 3: fixes from the second whole-app check (28 Nov, released in 0.2.104; score 24/40, he said "fix them all, start with the error screen").** Error note (`ErrorBoundary`): plain words, Try again / Copy details / Report it (GitHub issues), technical message folded; boundaries now also around each side-list part (`SideList` `page` prop) and each Settings part, and a part that crashed is forgotten (`side.<page>`, `settings.section`) so the page doesn't reopen into it. `pageTop()` in SideList.tsx scrolls the document (the side list used to scroll `.content`, which doesn't scroll). Tiers: section list folds by group (`openGroups`), 12 items per tier before +N more. Settings save by themselves 0.7 s after a change (no Save button). "Describe a change" is the one name for the type-a-change box; chat-key example is Alt+H. Crafting: key for the E/B badges, 10.5px labels to 11.5px. Note: the Crafting contradictions the check saw (Ring vs Boots, no mods vs bench mod) are the preview's fixed sample files, not the app. **Page moves (he said yes):** Change an item is off the menu (`HIDDEN` in App.tsx; still opens from search and F2), **My maps** is its own page under Endgame (tab `runs`, `PlayTools view="maps"`: session, deaths, map runs), Price check has a side list (Price check / Currency exchange / Blight oils; `ExchangeCheck` and `OilsCard` exported from Play.tsx), Game windows keeps Windows / Levelling / Searches and sheets. Also: colour pickers name the picked colour (Presets, Batch), Presets farm rows flat, Price alerts shows Loading, Compare hides a zero count, Home recent changes wrap to 2 lines instead of cutting off, Filters Delete set apart, Home type sizes folded (13px floor for small text). Game windows Show/hide state: done later the same day (see "Game windows say which are open").
- **UI pass 2: clean-up inside pages (28 Nov, released in 0.2.101; he chose "finish the clean-up", kept today's look after 5 new-look pictures).** One gold button per screen (Atlas Today: only the top Farm this, FarmBoard row 1 or else the best mix; creator trees: first Use this tree; Import from a link is plain). No boxes in boxes: `.card.plain` for a card that only holds a grid of cards (What to farm today, What each window does); saved trees, atlas totals groups and crafting ways are flat rows, the picked/best one tinted. No coloured bars down one side of a box (tips, F2's why box, build check lines, atlas notes, rule scope): a soft full border instead. `--spring` no longer overshoots. Blight oils show 15 rows + Show more (search or ticked oils: up to 60). Atlas plan words: "Most important points" / "Points just for the path". "My strategies" → "My trees" everywhere. Home: "Getting started" (3 steps: first change, build, atlas tree) for new users, gone once done or hidden (`home.start-hidden`). Design checker: nothing left on changed files.
- **UI pass 1: long pages get a side list (28 Nov, released in 0.2.98; he asked for a whole-app UI check; picked "side list" over tabs from pictures).** Impeccable critique (local only, `.impeccable/critique/2026-11-28T00-56-30Z__src-app-tsx.md`, 26/40, was 28): Atlas ~11 screens, Game windows ~9, three page layouts with no rule. **Rule now: a page over about 2 screens or with more than 4 sections uses `src/SideList.tsx`** (`useSidePart(page, parts)` remembers the part in localStorage `side.<page>`; same look as Settings' `.set-nav`, plus `.side-badge` counts). Atlas: Today (farm finder + Farming now) / Build a tree (creator trees, build my own, add from a link) / My trees (list + selected tree + notes) / Compare (only with 2+ trees). Game windows: Windows (+ chat commands) / My maps (session, deaths, map runs) / Levelling (route + campaign runs) / Searches and sheets / Look-ups (exchange check, blight oils). Stash worth: the four number tiles stay on top, then Worth / Find and tabs / To sell / Earnings / Price alerts (not logged in: connect card + price alerts as before). **Sidebar (same day, he picked "A · four groups" from pictures):** Loot filter (Filters, Presets, Themes, Change an item, Tiers, Price tiers, My edits, Batch mode) / Build and gear / Endgame (Atlas tree, Map mods, Game windows) / Money; the grey line under each group is now its hover tip; tighter rows and Settings + Help on one row (last block of styles.css), so it fits without scrolling at about 1,000 px tall. **Home keys (same day, he picked "A · keys in a strip"):** Home's In game card is now key + one or two words (`Hotkey.short` in hotkeys.ts, `KeyList strip`), how it works on hover, links to Help (full list stays there) and Settings. Left from the critique: sidebar F2 badge sits on My edits (kept: its hover says it's the in-game key), Fixed the same day: 10.5px labels now 11-11.5px, dim group hints use --muted, heading order on Home/Help via aria-level (no look change), Map runs legend "Scarabs" → "Threads" (loot.rs counts "… Thread" items in the old scarabs kind, key unchanged so old runs still read), Atlas totals no longer add up tier numbers (`AtlasTotals.tsx` `FIXED`: "Tier 1-15", "1 tier higher" stay as written).
- **Mercenary skills read off the screen (28 Nov, released in 0.2.107; he asked: "read from screen and build a database of icons, they all have their own"; picked look A, read both by itself and on Ctrl+D, learn unknown icons as he goes).** Ctrl+D copies nothing from a Mercenary's skill list. Its window after the duel has one row per skill: icon, name as text, then supports as round gem icons with a Roman numeral tier. Core `core/src/merc_screen.rs` (tests; `his_screenshot`: `MERC_SHOT=<png/webp> cargo test -p filter-core --lib his_screenshot -- --ignored --nocapture`): `read_rows` finds rows by the skill names the screen reader read (matched to the trade site's Mercenary skills, `StatIndex::merc`), then the gem-coloured runs right of each name; `print_of` = 8x8 colour grid of the gem (corners and the numeral's bottom right left out), `tier` counts the numeral's pale upright strokes; `identify` = nearest known print if under 26 and 5 clear of any other support. Known prints: `core/data/merc_icons_seed.json` (48 supports whose families are normal support gems, from the gem art in icons_poe1.json, built by `cargo run -p filter-core --example merc_icons -- <folder of PNGs named by family> core/data/merc_icons_seed.json`), `merc_icons_seen.json` (prints read off screenshots: Increased Area of Effect from his 28 Nov one), and `merc_icons.json` in the data folder (learned in game). A support's "family" drops Lesser/Greater/Increased (`Greater Area of Effect (Tier 3)` and `Increased Area of Effect (Tier 2)` share a picture); `tier_name` turns family + numeral into the trade name. 106 of the 154 Mercenary support families (Ironwood, Snaking, Reactor, the Gilded ones …) aren't normal gems: no art online (trade listings have no support icons; poedb has none), so they're learned: hover one, Ctrl+D, `tooltip_support` reads the hover box title. App `merc_app.rs`: `watch` from the beaten stage grabs the game window and reads it every 1.2 s (`screen::grab_and_read`) until its window has closed (4 misses) or 3 min (10 once seen); `take_copy` with an empty copy calls `read_panel(from_hover)` (falls through to the ground reader when no Mercenary window is on screen); our own window's text is left out; rows are merged (a hover box hides rows: the fuller read wins); `apply` names supports, sets the gems for "one like it" and flags bricks (`merc::bricks`, from `avoid`). Checked on his screenshot: the screen reader read every name ("LEAP SAM" → Leap Slam), the panel and the hover box; tiers II, III, III / III, II / II right; Brutality (a brick) twice and Pulverise known from the art. Ignored test `screen::tests::merc_window` (`MERC_RAW` raw RGBA, `MERC_W`, `MERC_H`, `MERC_STATS`) runs Windows' reader on a screenshot. Front end: `Merc.tsx` look A (each skill, its supports by name and tier, bricks red, unknown "?" yellow with a hint). Second screenshot (28 Nov, his 0.2.104 test "the checker isnt doing anything": 0.2.104 has none of this, and Ctrl+D on supports went to the ground reader, ReaderSnapshots show it) fixed three things: a name wrapped onto two lines ("LEAP SLAM OF" / "GROUNDBREAKING") is joined; a grey-silver support is found by anything lit, not only colour; the numeral's strokes must end on one line (a pale gem edge higher up was counted as a stroke). The hover box title can say more than the trade name ("Cooldown Recovery Rate" → Cooldown Recovery). The strip's grey "Check" tag (looked like a button) is gone. Not done: his learned `merc_icons.json` could be copied into `merc_icons_seen.json` for everyone.
- **Mercenary checker (28 Nov, released in 0.2.97; he asked: "price check Mercenaries … sometimes you want to recruit, sometimes you want loot"; picked look A + C from mock-ups).** How it works in 3.30 (his Client.txt + guides; Reddit/poewiki not read): a Mercenary walks up and talks, you duel it, then choose: take ONE of its items (or its pockets), recruit it for gold, or send it packing. So kill value = its single dearest item, not the sum; recruit value = what a Mercenary Warrant with the same skill and Tier 3 supports sells for. He confirmed Ctrl+D works on its items in its window (gems: not known yet). Core `core/src/merc.rs` (tests; `real_log`: `MERC_LOG=<Client.txt> cargo test -p filter-core --lib merc::tests::real_log -- --ignored --nocapture`, 381 past Mercenaries found in his log): `log_event` reads its lines ("Name: …", lines only Mercenaries say or any with "Trarth"; met / beaten / joined / took), `gem` + `fill_tier` read a copied gem (support tier from the trade site's names: "Pierce (Tier 2)" vs "Greater Pierce (Tier 3)"), `warrant_text` writes its gems like a warrant copy so `trade::setup`'s Mercenary rows search "one like it" (skill + Tier 3 supports ticked; tested live 28 Nov: Wrath + Greater Multiple Projectiles found listings), `helps` (auras, cries, links, curses: "Wrath: helps you"), `verdict` (kill vs recruit; cheap gear + helpful skills and no warrant price says recruit). App `src-tauri/src/merc_app.rs`: `on_line` from the log watcher; only a name first heard in this area is new (a recruited one keeps talking: recruited names kept in `merc_seen.json`); `take_copy` in `price_check` sends Ctrl+D there until you change area / hide it / 15 min; items priced one at a time (poe.ninja, else the trade search's "sells for about"); Details opens the normal price window for an item or for "one like it". Front end `src/Merc.tsx` + `merc.css`: the strip (name, stage, Ctrl+D hint) grows into the verdict window (two boxes, items best first with icons, gem chips). Preview `preview-app.html?play=merc` (`&strip`). Dev tool: `cargo run -p filter-core --example merc -- stats.json "Wrath" "Greater Multiple Projectiles Support"`. Not done: a Warrant rematch of a Mercenary you met before won't bring the strip up (only Ctrl+D a warrant), and the gold cost of hiring isn't counted.
- **Upgrades: weighted-sum trade search per slot you wear (27 Nov, not released yet; he asked: "you can do SUM of values on the trade site").** My build > Upgrades (`src/UpgradeFinder.tsx`, `core/src/upgrade.rs`, `worn_app::upgrade_plans` / `upgrade_search`). For each worn slot except weapons: life (or energy shield when your gear is mostly ES), each elemental resistance your *gear* is short of 135% (tree/jewels/auras unknown: the reason says so, untick if capped; unticks are remembered per slot), Str/Dex/Int the build checker says you lack (`StageCheck.short`, ×2), chaos res ×0.5, movement speed ×3 on boots. One trade search `{type:"weight", value:{min: your item's score + 1}}` over the pseudo totals (`pseudo.pseudo_total_life`, `…_fire_resistance`…), category of the slot, max level = your character level, instant buyout, cheapest first; the ten cheapest are fetched and scored the same way (`compare::totals`), "+N better". **The trade site only runs weighted searches for logged-in users** (anonymous gets "Query is too complex" even with one weight, tested 27 Nov), so the search sends his POESESSID (`trade_api::search_logged_in`); without a login it opens the same search in the browser. Lists "Yours also has (not counted)" so a cheap item that beats the score doesn't silently lose chaos res / ES / suppression. Tested live with his worn gear (boots: 10,000 beat it, cheapest 1c). Dev tool: `cargo run -p filter-core --example upgrade -- worn.json [slot]`. Not real PoB damage numbers (still the big next step).
- **Build checker: My build > Check (27 Nov, not released yet; he asked after I checked his KF twink guide by hand).** `core/src/buildcheck.rs`, data `core/data/poe1_buildcheck.json` from `tools/build_check_data.mjs` (Path of Building's Gems/Skills/Bases data + the official tree export; re-run after a big patch). Per stage: the level (from the title, else guessed from the tree's points), Str/Dex/Int from class + tree + masteries + gear + jewels (radius jewels: "X from Passives in Radius is Transformed to Y", Unnatural Instinct), then: items and gems you can't wear/use yet (level), can't meet Str/Dex/Int (an item's own attributes don't count for itself; PoB's gem requirement formula), more gems than sockets, tree points vs about what you'd have by the next stage, mana after auras (34 + 6/level + Int/2, flat and % mana, reservation efficiency; main skill's cost with support multipliers, reduced cost, Watcher's Eye "while affected by" only with that aura up), and Kinetic Fusillade's breakpoint (duration rounded to 0.033 s ticks vs attack time, dual-wield 10% more, weapon local speed). Sent with `pob_get` (`PobState.checks`); tab "Check" with red/yellow counts and every stage's badge. Tests: the old KF guide shows the Poet's Pen 47 Int / Doedre's 21 Int / Haste mana problems, the fixed one is clean. Dev tool: `cargo run -p filter-core --example buildcheck -- code.txt`. Not damage numbers.
- **Campaign split timer (27 Nov, released in 0.2.94; he asked to race his past campaign times, picked look C: its own window).** Window `splits`, **Alt+T** (`key_splits`; F12 is Steam's screenshot key), comes up by itself (no focus) when a new character reaches level 2, hides in maps like F8. Core `core/src/splits.rs` (tests, plus `real_log`: `SPLITS_LOG=<Client.txt> cargo test -p filter-core --lib real_log -- --ignored --nocapture`): a run starts at level 2; act N ends on the first zone of act N+1 (labs don't count); act 10 ends at Karui Shores or a map. Clock = time played: gaps between log lines, a silence over 10 min is a break, time on another character doesn't count (spotted by its level-ups, or a map/campaign zone 8+ levels above the run; hideouts are 60 and don't count as a switch). Compares against the fastest finished run ("best run"), gold = fastest ever act, "best possible" = best acts added up; acts under 60 s are log mix-ups and ignored. App `src-tauri/src/splits_app.rs` follows the PoE 1 Client.txt itself from `splits.json` `read_to`, so the first start reads the whole log (his 146 MB: 0.2 s, 28 past runs; best AssIsAssInAss 2:12:20) and time played with the editor shut is caught up. Front end `src/Splits.tsx` (+ `splits.css`): the window and a "Campaign runs" card on Play tools (Hide leaves a run out). Replaces the 24 Nov race splits (`journey::Races`, `race_get`, the F8 race line and Race splits card are gone). Preview `preview-app.html?play=splits`.
- **Alternatives in a PoB build, and corrupted uniques on Buy (27 Nov, released in 0.2.93; he asked for "good options as alternatives").** `pob::Build.alternatives`: every `<Item>` no `<Slot>` or tree `<Socket>` points at (a guide's spare items and upgrades). F6 / My build "Gear and gems" lists them under "Alternatives in this build" on every stage, with Buy / Price / Craft and the have tick. Buy on a corrupted unique asks for its implicit (the Vaal Orb's, "+2 to Level of Socketed Projectile Gems", at least that number) and corrupted only (`trade::buy_query`). His Scion KF code has 4: corrupted Tabula +2 projectile (about 6c) / +2 duration, Skin of the Loyal +2 projectile (about 2 div), Goldrim "Skills fire an additional Projectile" (15 div). `pobdump` prints alternatives first.
- **My build: save several builds and swap between them (27 Nov, released in 0.2.91; he asked).** `pob_builds.json` in the data folder keeps every build you load (name, link, code, the stage you were on); `pob.txt` stays the one shown, so F6, Home and the levelling guide work as before. "Add build" adds one (the same link updates its build), "Show this one" swaps (the one you leave keeps its stage), Update re-reads a link, Rename, Remove. Names start as main skill + ascendancy (`pob_name`). The build you already had becomes the first saved one. Commands `pob_list` / `pob_switch` / `pob_rename` / `pob_remove` in lib.rs; `src/MyBuild.tsx`. The "have it" ticks are still shared by all builds.
- **Gem level and quality as rows in the price window (26 Nov, released in 0.2.86).** He couldn't untick "Quality 23+%" on a corrupted Mirror Arrow: gem level and quality were fixed parts of the search, shown only as labels. `trade::setup` now adds them as "property" rows (`prop.gem_level`, `prop.quality` → misc filters, `trade_rules::property_query`), ticked at your gem's own numbers; untick or change them like any row.
- **Mercenary Warrants priced by their supports (26 Nov, released in 0.2.86; he asked: "some sell for a fortune").** Ctrl+D searched a warrant by name only (10,000 listed at 1c). `trade::mercenary_rows` turns each skill and support on the warrant into the site's "Mercenary" stats ("Greater Multiple Projectiles (Tier: 3)" → "… (Tier 3)"), one row each; Tier 3 supports come ticked (live check on his Cicero warrant: its five Tier 3 supports matched 7 for sale at 35c to 1 div+). Words the site lists twice ("Gilded Extra Targets (Tier 3)": two ids) are searched as either (`any_of:` → a "count" group; `StatIndex::ids`). Price window tags: "support T3" / "skill", heading "Mercenary".
- **Atlas strategy per map, set by hand (26 Nov, released in 0.2.90; he switches trees in game and the editor can't see that).** Map tracker "Strategy" select (`play_app::tracker_use_atlas`: puts it in use via `atlas_app::use_strategy` and tags the current map); Game windows > Map runs: tick boxes + "were run on" (`maps_set_atlas`, by area + start). Next idea he agreed to: guess a map's strategy from what it had (lifeforce = Harvest, splinters = Ritual) and ask when it doesn't match.
- **Div an hour: time in maps plus his usual turnaround (26 Nov, released in 0.2.85; he picked it over "maps only" and "real hours").** `journey::usual_turnaround` = the middle of his gaps under 10 minutes between one map's end and the next one's start (90 s until there are 3; 20 to 300 s). Each map counts its time inside plus that, so breaks, alt-tabs and AFK never count: the map tracker's session "div / hour" (`loot_secs`), Farm this's profit an hour (`farming::runs_on`) and Atlas "Your trees so far" (`atlas::tree_results`). Worked out from the saved runs each time, so his past maps use it too. Earnings sessions ("session per hour") are still real hours.
- **Map tracker: div an hour counts time in maps only (26 Nov, released in 0.2.85; he asked).** The session's "N div / hour" divided the loot by the time from the first looted map's start to the last one's end, so hideout time and breaks between maps lowered it. `loot_secs` (`play_app::tracker_view`) is now the sum of time inside those maps (the current one up to now). "Played" still shows the whole session. Left as they were, for him to decide: Farm this's profit an hour (`farming::runs_on`) and Atlas "Your trees so far" (`atlas::tree_results`) still count the hideout time up to the next map (up to an hour), to match the creator farms' "per real hour".
- **Price search window can be moved (26 Nov, released in 0.2.85).** He couldn't drag the Alt+F window. Its search bar (around the typing box) and bottom line are drag handles now (`data-tauri-drag-region`, move cursor), and it opens where he last put it (`pricesearch` in `win_place::PLACED`; the first time, top middle as before).
- **Price search, Alt+F (26 Nov, not released yet; his idea "search a item to find its price, like poe.ninja but easier"; he picked mock-up B, `.claude/mock-price-search.html`).** `core/src/price_search.rs` (versions grouped into one entry, most-listed version first; ranking: exact name, starts with, a word starts with, contains, all words, base; poe.ninja and trade links) + `src-tauri/src/price_search_app.rs` (`price_search`, `price_search_hide`, `toggle` puts it top middle of the screen the mouse is on and takes focus) + `src/PriceSearch.tsx` / `price-search.css`. Searches the price file in memory for the active filter's game and the league picker's league: no network while typing. List left (picture, kind, sold/listed, week change, price or version range, divines), chosen item right (big price, week line, every version, Open on trade / poe.ninja). Keys: ↑↓, ←→ version, Enter trade, Ctrl+Enter poe.ninja, Esc back to the game; a link leaves the browser in front. Setting `key_find` (default Alt+F, clearable). Browser preview: `preview-app.html?play=pricesearch` (sample `src/preview-price-search.json`). Gems: one price only (the file keeps the cheapest version), said under the price.
- **What to farm today: proven farms leaderboard (26 Nov, released in 0.2.83; he picked mock-up B).** `src/FarmBoard.tsx` (+ `.fb-*` in farm.css), on top of the farm finder when nothing is picked under "I want to run"; the mechanic cards follow under "By mechanic". One row per creator farm (`Finder.strategies`, strategies.rs): rank, item picture + mechanic icon, creator and sample, a bar of div an hour after costs (striped purple = jackpots, "+ 🎲"), cost icons and cost a run, the "Needs a big sample" badge, Farm this. Click a row: how to run it, a receipt (each item a run at today's price and how much of it sells, the creator's other loot, every cost, profit a run x runs an hour), one-item warning, items with no price, the creator's own words and a Watch the video link. "Regular drops only" ranks without jackpots. Farm this sends the farm's own ask (goals, altar, Threads), costs (map, rolling, Vaal Orbs, entry items), runs an hour and the creator's div an hour (test `reads_a_creator_farm_from_the_page`).
- **Atlas page: Compare two trees (26 Nov, released in 0.2.83; he asked via the bug-fixing session, picked mock-up B with the Compare / with dropdowns, `.claude/mock-atlas-compare.html`).** `src/AtlasCompare.tsx`, a card under the strategy preview (shown with 2+ saved trees; every strategy's trees are in the dropdowns). Tree A on the left with the points only it has in red, tree B on the right with its own points in green (AtlasTreeView `hint`), "+N only in B / −N only in A / N in both", the notables only in each (click one: that tree zooms to it), and Totals A → B (`AtlasTotals` `base` + new `label`). ⇄ swaps them; the pair is remembered (localStorage `atlas-compare`). A "Compare" link on each row of My strategies makes that tree A and scrolls there.
- **Guardian and conqueror map pictures, Map tiers "Remove it" (26 Nov, released in 0.2.84).** 0.2.82 still showed the plain picture for his Constrictor and Veritania maps: the advanced copy writes "The Constrictor(...)" / "Veritania's Citadel(...)"; `item::map_occupant` drops the "(...)". Map tiers' "Your edit wins" → "Remove it, use this look" did nothing when the edit is in the filter this one is built on (his "Rare Map (Tier 16)" is in Red-Maps): it now finds it there (`get_rule` `inherited`), removes it, and says from which filter. His Alt key trouble (26 Nov): not stuck when checked; his own AutoHotkey script `Desktop\fastauto.ahk` (F1 Ctrl-click spam) runs alongside; asked him what exactly Alt fails to do.
- **Creator farms: the maths (26 Nov, released in 0.2.82; the cards come after he picks a mock-up, `.claude/mock-creator-farms.html`).** `core/src/strategies.rs` + `core/data/farm_strategies.json` (hand-kept, from the 26 Nov research): Vaal Temple boss rush (Vascor), Sanctuary vault rush (SnooBAE85), Catarina medallions (Exile Mind), Reverence memory chain (Big Ducks), Essences + Crystal Resonance (FGKorbyn21), 1-Thread Thread farming (Squid RPG). Each: key items priced live from poe.ninja (`strategies::item` takes the most-traded variant, e.g. the 4-flask Mageblood), the creator's other loot in divines, costs a run (map, rolling, Threads, Vaal Orbs, entry items, all live), the creator's runs an hour. Profit per real hour = runs an hour x (loot after selling - costs); jackpots (vault Headhunters…) apart, ranked at half, with `big_sample`. `farm::Finder.strategies`. The Vaal Temple boss drop is priced as a Soul Core (the ~8 div Vaal item on poe.ninja; Vascor didn't name it): check in game. On 26 Nov: Vaal Temple ~76 div/h, Essences ~31, Reverence ~23, Threads ~17, Sanctuary ~16 + jackpots, Catarina ~9 (medallions went from 2.9 to 3.9 div). **Sell-through** (`strategies::sell_through`): maps 75%, inscribed Ultimatums / warrants 65%, thinly traded items 75-90%; used on creator farms and on his own loot in Farm this (`farming::sold`). **Farm this** keeps a creator farm's own ask (goals, altar, Threads: `FarmNow.ask`) and has cost lines for rolling, Vaal Orbs a map and entry items (live), and shows the creator's pace next to his (`runs_hour`, `creator_div_hour`).
- **Price window: the right map picture and price (26 Nov, released in 0.2.82).** Ctrl+D showed the plain T16 picture and price for his Originator, Drox and Elder maps. The header now uses `mapItemIcon` (as F2 does); `item::map_occupant` skips "Area is influenced by The Elder/Shaper" and the advanced copy's " — Unscalable Value" (his Elder map's owner was read as "The Elder — Unscalable Value"); `ninja_price` uses "Drox Map (Tier 16)" etc. Originator maps: the game marks their picture (silver-blue ring, `"mm":true` in the signed CDN link, so it can't be made up): `get_icons` adds "Originator Map (Tier 16)" from his own map and learns other tiers from his bags (`learn_icons`, `learned_icons.json`).
- **Map tracker loot: special maps priced apart (26 Nov, released in 0.2.81).** Elder guardian and conqueror maps were counted as plain T16s (2c). `wealth::value_item` now reads a map's implicits (`item::map_occupant`, now public) and prices "The Eradicator Map (Tier 16)", "Drox Map (Tier 16)"… by poe.ninja's own entry (conqueror T16s about 33c, guardian T16s about 5c on 26 Nov); Originator maps are listed apart at the plain price (poe.ninja has none for them). Also counts in stash worth.
- **Atlas builder: values from the 26 Nov research (26 Nov, released in 0.2.81).** `atlas_model.rs` + `data/atlas_model.json` (research: `.claude/atlas-research/report_new_since_22nov.md`). (a) **Lost Shipments**: own source `shipments`, a flat amount a map (250c a shipment, 6% of ore deposits) that only counts with Lost in Transit (`gate`), more with multiple ore deposits and Mirages; flat money with no time cost, so it weighs most on quick maps. The old ore x6 factor is gone. (b) **Mirage copies the boss**: shared amount `mirage` = 1 + chance of a Mirage (1 when every map has one), full weight on boss income (final boss, extra bosses, boss maps, chisels). (c) **Thread steps** (`thread_gain`, `thread_steps` per mechanic): a little per Thread and a step at 3 / 6 / 8 (Ultimatum big steps at 6 and 8); 8 Threads are worth what they were. Guaranteed Thread mods 1 / 2 / 3 for 1-3 / 4-7 / 8+ Threads add to the map mods count (`thread_mods`). (d) 3+ Breach Threads: Hives count a tenth (Fortresses), so Breach plans go Unstable; 3+ Abyss Threads add danger (`abyssDanger`, weak builds pay most). Plan notes say both, and "5 Legion Threads: 6 pays more" (`atlas_opt::thread_notes`). (e) Rarity: full on bosses, the final boss, div cards and Blight; still nothing on Harvest and Ultimatum (Fates aren't in the model). (f) Vaults (`anomalies`) now on boss farms too (`needs: boss`), and Phantom Anomalies counts nothing there (vaults move to objectives a rush walks past). Essences: Crystal Resonance copies, rogue exiles imprisoned, Atlas Drops. Expert-likeness score 0.655 (was 0.657). Test `research_26_nov`.
- **Map price check: map kind and enchants (26 Nov, released in 0.2.81).** His Elder map (occupied by The Eradicator) and Originator map priced as plain T16s. `trade::setup` now ticks a map's influence lines (Elder / Shaper, "occupied by", Citadel, Originator) and its enchants, and the price window shows them without opening "Search by map mods too" (`mapKind` in `TradeWindow.tsx`). `trade::mods` dropped a line the copy marks "(enchant)" when it had no number ("Area is dominated by Terror Shrines"): kept now. "Area contains 8 additional Shrines" stays not searchable (the site only has "an additional Shrine").
- **Altar marks (26 Nov, released in 0.2.81; he picked mock-up B of four).** In a map, when the mouse rests on an Eldritch altar, a see-through window (`altar`, never takes clicks) draws a green box and tick round the better option and dims the other with a red cross and its danger. No key, no pausing; he still clicks. `play_app::start_altar_watch` reads 1500x1000 round the mouse only while it rests (every 0.35 s, less often over things that aren't altars), with `screen::read_placed_near_mouse` (line positions) → `choices::read_placed` (each option's `area`) → `choices::altar_marks`. The marks window is left out of its own screen reads. Play tools has a tick box to switch it off (`altar_off`); Alt+R still works. Not tried in game: where the boxes land depends on the reader's line positions.
- **Monsters left never showed (26 Nov, released in 0.2.81).** His map tracker sits in the top right, on the game's map info ("More than 50 monsters remain"), and the screen read saw the tracker instead. While reading that corner, the tracker is now left out of the screen picture (`play_app::out_of_pictures`, Windows' exclude-from-capture, about 60 ms every 1.2 s; it stays on screen for him). Only when it overlaps the info box. Not tried on his screen yet.
- **Three F2 fixes from his in-game screenshots (26 Nov, released in 0.2.81).** (a) "Modify this rule" on an edit saved in the filter this one is built on (his "Normal Map (Tier 16)" is in Red-Maps; he plays Blasting) said "That edit lives in another profile". `get_rule` takes `inherited: true` (only `ItemPanel.openRule` passes it) and walks the parent chain; it returns that filter's name, shown in the editing banner ("It's saved in Red-Maps, so filters built on Red-Maps change too"). `update_rule` / `delete_rule` now rebuild the filters built on the changed one (`rebuild_with_children`), so Blasting gets the change. (b) An Elder map read off the ground showed the plain T16 picture: the hover box's "Map is occupied by The Enslaver" (or a conqueror line) is now read (`TooltipRead.occupied_by`) and fills `item.occupied_by`, which `mapIcons.ts` already uses. Only with the info box showing: the label alone can't say. (c) A magic Large Cluster Jewel was read as a unique and priced as The Voices: NeverSink's cluster jewel looks depend on passives the label doesn't show, so every rarity but unique counted as hidden and unique won, and the hover box's blue name was then thrown out. Now a guess that doesn't look like the label (`ground::LABEL_CLOSE`) doesn't overrule the box, a poor unique guess becomes Normal, and the panel asks which rarity it is (note reworded).
- **Craft: what now? (26 Nov, released in 0.2.81; he picked mock-up A, "one next click").** From the crafting research (`.claude/craft-research/`: MasterT, Korbyn, other sources; the atlas half is `.claude/atlas-research/report_new_since_22nov.md`). `core/src/craft/now.rs` + `craft_now` + `WhatNowCard` in `src/Craft.tsx` (under the copied item, once the plan has a mod): sorts the item's mods (wanted / too low / junk), the best next click (clearing a junk mod with a lock + Annul when a side has no room, counting the lock as an Annul target; random adds before bench crafts; never a full reroll), two other choices, what's left to spend (average + a 1-in-10 unlucky run), buy a finished one and sell it as it is (trade searches on a click), a verdict, and warnings (item level too low for a tier, a second bench mod, corrupted / mirrored). "I clicked it, check again" reads the clipboard. Mock-ups: `.claude/mock-craft-what-now.html`. Not done: recipe checklists, Recombinator / Dominance / beast steps.
- **League picker (26 Nov, released in 0.2.80; he picked mock-up B).** Settings > League and prices: Automatic (the newest softcore league, as before) or another one, per game he has filters for. `league_app.rs` + `League.tsx`, `Settings.leagues`; `fetch_prices` reads that league's file, so prices, price tiers, trade searches and stash all follow (`trade_league` still goes by the loaded file). `fetch_prices.py` also writes poe.ninja's other leagues (`poe1_standard.json`…, `leagues.json`), each at most every 6 hours and after the main files. A picked league with no prices (ended) falls back to Automatic and says so. Stash worth keeps tabs, scan, profiles, earnings tabs and a running session (paused) per league (`wealth::switch_league`, `wealth_app::settle`; also when the filter in use changes game); Find in stash and the shop watcher start fresh; price alerts stay quiet across a switch. Saving Settings no longer overwrites the earnings tabs with the page's older copy. No Ruthless or private leagues (poe.ninja has no prices). This was number 12, the last of the research session's mistakes list.
- **Prices hourly while the editor is open (26 Nov, released in 0.2.80; he asked for it "only when our app is open and running").** GitHub still drops most scheduled runs. `src-tauri/src/price_tick.rs`: when the prices are 50+ min old, his editor asks GitHub to run the price job (`gh workflow run`, no window) and takes the new file 7 min later. Only with `ask_github.txt` in the data folder (`%APPDATA%\com.grobbs.poefiltereditor`; it holds the last ask and result; delete it to stop) and `gh` signed in, so nobody else's editor asks. The job skips prices under 50 min old when asked too, unless `force`. Not done, on purpose: a job that stays on for hours (GitHub's Actions terms).
- **The mistakes list, the atlas pieces (25 Nov, released in 0.2.79).** (a) The F7 atlas window redrew for ever, also while hidden: `useSize` in `AtlasOverlay.tsx` now watches the element once and ignores an unchanged size. (b) A damaged `atlas.json` comes back from its good copy (`keep.rs`), like the other files. (c) Divines an hour: `MapRun.divine` keeps the rate when loot is priced; older maps use the nearest stash scan's rate within 3 days (`wealth::divine_at`), else today's. Used by the farm finder (`OwnTree.divines`) and Farm this (`Profit.hour_div`). Left as it was: time idle in the hideout (up to an hour) still counts for the map before it (`tree_results`, `farming::runs_on`).
- **Five research ideas (25 Nov, released in 0.2.79; he said "just build them all, except the craft what now").**
  - **Better than mine?** `core/src/worn.rs` + `src-tauri/src/worn_app.rs` + `src/WornCompare.tsx`. Ctrl+D compares with the gear he wears, best swap first, build guide one tab away. The gear comes with the map tracker's bag reads (`worn_app::note` in `read_bags`), or is read when he checks an item (old copy over 5 min, one or two site requests, quietly); no login: "I'm wearing this" per slot. Kept in `worn.json`. `compare.rs` now also compares weapon DPS, crit, armour, evasion, ES, ward, block (as written on the item) and shows all-gear resistances before → after (gear only: no tree, jewels, auras). No PoB damage numbers: that's the next step if he wants it (idea 3 in the research report 05).
  - **Worth picking up.** `tools/fetch_prices.py` `base_types()` writes `bases` ([base, ilvl, influence, chaos, listings]; 10c+ and 10+ listed, plain or one influence) into poe1.json. `core/src/bases.rs`, `bases_app.rs`, `src/Bases.tsx`: a line in F2 and Ctrl+D, and a "Bases worth picking up" card on Price tiers (saves by itself, off until ticked, `PriceSettings.bases_min`). Filter rules: Rarity <= Rare, not corrupted / mirrored / fractured, under 5 links, from the lowest item level above which every listed level asks that much. Asking prices, so it always says how many are for sale.
  - **Farm this.** Button on each What to farm today card. `core/src/farming.rs`, `farming_app.rs`, `src/FarmNow.tsx`: saves "Farm: <title>" with the optimiser (or reuses it), puts it in use, lists Threads for N maps against the last stash scan (Buy opens the trade site), maps, map search, and "Make its drops stand out" (one `Preset: Farm (…)` edit; Stop takes it out). Profit = loot on that tree's ordinary maps − (map + Threads + other), with a likely range from resampling his own maps (5+). Kept in `farm_now.json`.
  - **Death notes.** `core/src/deaths.rs`, `deaths_app.rs`, `src/Deaths.tsx`: each death in a map kept in `deaths.json`; Game windows page shows maps and mods he dies in (gold = at least twice as often as elsewhere, 4+ maps), "Can't run it" ticks the Maps page; the Ctrl+D map check says "You died in 2 of 5 maps with it". Says what was around him, never what killed him (the log doesn't). Mods are only known for maps he pressed Ctrl+D on (1 of his last 50).
  - **Tonight.** `core/src/tonight.rs`, `tonight_app.rs`, `src/Tonight.tsx`: top of Home, 15 / 30 / 60 min, up to three cards (sell, run, fix). A card is left out rather than guessed.
  Checked with his real price, map and stash files (read only) and the browser previews (`preview.html`, `preview-app.html`); not run in game or against his login.
- **The research session's mistakes list, second half (25 Nov, released in 0.2.79).** (6) PoE 2 money: its price file is in exalted but a Chaos Orb counted as 1; money in the app is chaos for both games now (`prices::chaos_per_unit` in rates, Ctrl+D, stash worth, loot, alerts, whispers); worth lines and price tiers stay in the file's unit. Old PoE 2 stash history isn't converted. (7) PoB loadout tags ("Endgame {2}") match gems and gear to trees, and stage names like "Acts 1-3", "A4", "Level 12", "Levelling" are understood (`pob.rs`, tested on pobb.in/-qaBw-u7dKYl and his build). (8) Map advice goes by whole skill names (Blade Vortex isn't Vortex) and the last non-levelling stage. (9) A Simulacrum counts as a run (`AfflictionTown`, from poedb; not seen in his log). (10) Bench locks are paid for every reroll, and scouring takes them off (Maxroll / general metacraft rules; still says to check the new 3.30 1-2 mod locks in game); no Shaper's / Elder's Exalted Orb. (11) RePoE's generation weights on caster weapons (601 mods; Platinum Kris pool 167,954 to 129,772). Handed to the atlas session: `AtlasOverlay.tsx` useSize loop, `atlas.rs` load / save (use `keep.rs`), `farm.rs` own_of. Left: 12, the league picker (mock-up first).
- **The research session's mistakes list, first half (25 Nov, released in 0.2.79).** (1) A damaged settings / history / saved searches / stash worth / map history / phone file no longer counts as empty and gets overwritten: `core/src/keep.rs` sets it aside (`.broken-<time>`), loads the last good copy (`.good`, kept at each good load), says so in a bar (`TroubleBar`), and saves are flushed to disk. (3) Uniques with versions (Voices, Bubonic Trail, Mageblood, Foulborn): `prices::unique_price` reads the version off the item (passives, abyssal sockets, flasks, charges), else counts the cheapest and shows "to X by version"; stash worth, loot, Ctrl+D, F2; whispers give no verdict. Invitation drops still list the dearest (deliberate, tested). (4) "Twice Corrupted" and "Unidentified (Tier 4)" are read (trade search asks for twice corrupted). (5) `WaystoneTier`, and copied items know Fractured / Synthesised / Replica / Foulborn / transfigured (`Item.kinds`).
- **Maps page: "Must have" lines for buying maps (25 Nov, released in 0.2.78; he wants Terror Shrine maps).** Tiles (Terror Shrines, extra shrines / strongboxes, Ambush, Blight, Vaal Vessel, extra atlas notable) or search any of the trade site's 520 map lines (`mapregex::map_stats`, `map_tool_stats`), each with "at least", all / any one of them; also at most N chaos, instant buyout only, Blighted / Blight-ravaged. `MapWants.extras` etc. (`trade_query`, test). Saved with the rest; the stash regex doesn't use them. Checked live: 1,019 Terror Shrine maps.
- **Atlas goals gave nearly the same tree (25 Nov, released in 0.2.77; "changed between 2 strats, nothing changed").** Currency / maps / Threads shared 141-146 of 150 points, his two boss goals 109. Goals now learn from trees with that goal (`goal:<key>` in atlas_shares.json, rules in build_atlas_shares.mjs, few trees = leans on everyone's), have a `core` (research) in atlas_model.json, boss loot no longer follows map bonuses, Threads / Maps found multiply, a one-Thread filler no longer brings its mechanic's points. Test: no two goals share over 120 points (now 58-116). Fillers no longer cost time either. Creator score 0.657.
- **Atlas builder rebuilt (25 Nov, released in 0.2.76; he said ours "doesn't choose the best nodes").** Build my own now scores what a point does, not its words. `core/src/atlas_model.rs` = what a tree is worth (effects in `data/atlas_effects.json`, built by `tools/build_atlas_effects.mjs` when the tree changes; sources, weights, traps, default options, goals and tips in `data/atlas_model.json`, hand-kept, each with a confidence; what people take in `data/atlas_shares.json`, `tools/build_atlas_shares.mjs`, needs his `.claude/atlas-research`). `atlas_search.rs` = finding one (grow, cut, regrow; fixed seed, about 0.1 s). `atlas_opt.rs` = the ask (mechanics, goals, Threads, altar side or Maven, what every map has, map quality, build strength), one-per-map choices tried side by side, reasons (`gain`, `share`, `sure`), options by today's prices (`atlas_app::priced`). Held-out test against 22 creator trees (`atlas_opt::tests::score`): wF1 0.541 before, 0.647 now; all-round notables 0.22 -> 0.51; same points 0.46 -> 0.55. It measures likeness to experts, not income. Dev look: `atlas_opt::show` (ATLAS_OPT, ATLAS_GOAL, ATLAS_HAS).
- **Cheap cards: what they go for now (25 Nov, released in 0.2.75; The Fletcher "6.63c" sold 1:1, Atziri's Arsenal "5.34c" and The Feast "5.51c" don't sell).** Cards under 20c with under 500 sold show the second cheapest seller when that's well under poe.ninja's average: "1 each, to sell now · up to 5c if you wait" (`bulk::asking` `wait`, card only, test with the live asks). Under 20 sold and under 20c: "Hardly sells". The ground filter still goes by poe.ninja's price.
- **Price job really hourly (25 Nov).** GitHub dropped most hourly runs (2-3 a day, prices up to 12 h old; The Fletcher was 3.2c live). `prices.yml` now tries every 10 minutes and skips when the prices are under 50 minutes old.
- **Tiers: every item is clickable (25 Nov, released in 0.2.75; his idea).** A chip opens that item under its step, like F2 / Change an item, on "Just this item" (`itemOfChip`, `ItemPanel justItem`; a stack step opens it at that stack). Part-names ("Small", "Omen of") say why not. "Your own edits hide these" rows open too; ones hidden by the parent filter get "Show 6+ in this filter" (`only_show_stack`). Show on an item the parent filter hides adds an edit here. F2 hint: Hide covers every stack size. Messages on Tiers stay in view at the bottom.
- **Cards nobody buys say so, with no price (25 Nov, released in 0.2.74; his 2 x The Pack Leader "30c", No Stock on the exchange).** poe.ninja lists every card that traded, so a card missing from it (53 of 456) sold none (`prices::unsold_card`, `sold` 0). Ctrl+D used to fall back to the sellers' stock-weighted asks and call the cheap ones fixers. Now "Doesn't sell / Hardly sells" instead of a number when under 5 sold and the cheapest quarter ask under 50c (`unsold` in TradeWindow.tsx, `bulk::asking` without a market price, test with its 31 live sellers); dearer ones keep a price marked as a guess. All cheap listings show.
- **"Only show N+" really shows, and Tiers names your own hides (25 Nov, released in 0.2.74; his 20x Alteration, 16x Fusing, 9x Jeweller's, 38x Transmutation stayed hidden).** Cause: whole-item `Hide:` edits (24 Nov) that hide every stack; "Only show 3+" was only added beside them, and Tiers showed the steps ticked. Now `rules::only_show` replaces that hide and `show_hidden_stacks` adds an edit for sizes still hidden by a worth line, strictness or the parent filter (`only_show_stack`, test). Tiers: "Your own edits hide these…" with Remove, the items struck through (`tiers::hidden_by_edits`). F2's chip says "every stack size". My edits follows an edit that changed place in the list (`onMoved`).
- **Scan profiles: Edit tabs on every profile (25 Nov, released in 0.2.74; he couldn't find how).** Edit only showed while that profile was in use. Now `Edit tabs` sits on each chip, re-reads the tab list on opening (ticks follow moved tabs), Tick all / Untick all, "(tab 8)" where two tabs share a name. `wealth::save_profile` (test) keeps its place and the one in use, refuses a name already taken.
- **Map tracker hides under the merchant tabs too (25 Nov, released in 0.2.74; "sometimes does sometimes doesn't").** `panel_open` left side knows MERCHANT; the "Highlight Items" row is read as a second try whenever the name isn't (always in the hideout, every 4th look in a map), not only when the tracker sits on the name. His screenshot reads as MERCHANT / Highlight Items.
- **Map tracker: the session's loot, and a drag handle (24 Nov, released in 0.2.71; his idea).** Map / Session / Both buttons over the loot (`TrackerLoot`, `LootBlock` in Play.tsx; kept in localStorage `trk.lootview`). The grip under each list drags for more or fewer rows (`trk.rows.map`/`.session`; dragged, the ones under the chaos minimum show too), double-click puts back the best four.
- **Map tracker's loot block stays put (24 Nov, released in 0.2.71; he saw it lose its loot when dying or leaving).** It went blank while the bags were being read, when a map's loot was missed, and after an app restart mid-map (his 21:33 City Square; the bags are kept over a restart now, see below). Now the last counted map stays up with one line saying what's going on (`loot_reading`, missed, shows when you leave), and the window only gets shorter after staying shorter 1.5 s (`useFitHeight`).
- **Escape pause: coming back to an open menu (24 Nov, released in 0.2.71; on 0.2.70 "alt-tab pauses, Escape doesn't").** Caught live: the menu is read perfectly and his clock did stop, but (from the code, not seen live) Escape, alt-tab, back with the menu still open set it running and it never stopped again (the check only acted on a change). Now it looks straight away on coming back, keeps the clock stopped while the menu is up, and looks every 1-2 s instead of 2-4. (Dev check: `screen.rs` dev check `pause_watch`, PAUSE_LOG=file: what the check sees each second, pictures of frozen screens.)
- **Blood-filled Vessels priced by their unique monsters (24 Nov, released in 0.2.71; his question).** The trade site can only search how many uniques a vessel holds, not which; its listings name them. `trade::vessel` reads the copied text, `vessel_rows` adds the two counts (uniques ticked), `trade_search` looks through the 30 cheapest and `same_monsters` puts ones with all of yours first; 3+ of them decide the price. Monsters under every row. `previewCheck(check, result)` takes a result now.
- **After a relaunch the windows reopen and the tracker carries on (24 Nov, released in 0.2.71; his question).** `open.json`: which of tracker/level/sheet/notes/searches/build/atlas/earnings are open (every 5 s, on restart, update and quit); `win_place::reopen` opens them where they were, giving the keyboard back, within 12 h. `play_live.json` (`play_app::Kept`): session, stopwatch, level, the bags for loot, the map check. `catch_up` counts what the log says happened meanwhile (`journey::missed`, test); loot only when that's under 90 s old. Closed over 10 minutes inside a map: the clock stands still meanwhile. A pause that was on when it closed ends at the first look at the game.
- **Stash tabs under the wrong names (24 Nov, released in 0.2.73; his Div cards under "Fossil", Frags under "BREACH").** The tab list was read once and kept; he'd added and moved tabs since. Every scan (and the shop watcher) reads it first (`refresh_tabs`), and scan profiles, earnings tabs and a running session follow their tabs by the site's id (`wealth::moved_tabs`, test with his lists; older lists by name and kind). Find in stash and the shop watcher's memory drop places that are another tab now.
- **"Only cards that really sell" on the cards' worth line (24 Nov, released in 0.2.73; 3 x The Lich "8.85c" showed: 85 sellers, 4 sold).** `GroupSettings::min_sold` (None = 5, 0 = all; price tiers use it too), slider and the list of cards that don't count on Tiers > Divination cards (`ReallySells`, `price_thin_cards`). Under it a card under 50c counts as worthless, stacks too: 0.2.71's "stacks of 2+ count" is gone (2 x The Pack Leader, under 1 sold, hides again unless he unticks it).
- **Map tracker: monsters left, and out of the way of the stash (24 Nov, released in 0.2.72; his ideas).** Monsters left is read every 1.2 s from the map info in the game's top right ("More than 50 monsters remain"; `journey::monsters_left`, `LeftSettle` for misreads; `left-update` event), or /remaining's answer in the log. `start_panel_watch` reads the panel titles (STASH / INVENTORY, only on a side the tracker covers; ATLAS and the Ritual window's FAVOURS anywhere) every 0.35 s and hides the tracker with a raw ShowWindow (no focus change; it still counts as open); F9 brings it back until the panel closes; Settings > Map tracker switches it off (`over_panels`). Dev check `panel_watch` (PANEL_LOG).
- **Loot after starting mid-map (24 Nov, released in 0.2.72; "That visit's loot wasn't counted" after the 0.2.71 update).** `prime` reads the bags the site still holds from going in (it saves on zone change).
- **Hardly traded cards in stacks, and where a worth line sends you (24 Nov, released in 0.2.71; 2 x The Pack Leader "8c" hidden by the 4c line).** `thin_card` made a card under 5 sold worth nothing at any stack; `card_stacks` (test) keeps that for a single one (The Calling, 21 Nov) but lets 2+ count at the price shown. F2's note and Modify this rule on a "worth under" line now go to that line on Tiers (they said Price tiers: he switched those off for Blasting to test, which changes nothing here).
- **Cards worth the line show, stacks too (24 Nov, released in 0.2.71; he asked why 5 x The Master Artisan at 1.18c was hidden with the line at 4c).** The line only hid cheaper ones; a stack past it fell through to NeverSink, whose uber strict hides that card. `prices::card_show_blocks` (test) adds Show rules under the line for cards in a step strictness hides: singles worth the line or more and stacks from ceil(line / price), in that step's own look with the theme; a step he unticked himself stays hidden, hardly traded cards (under 5 sold) count as worthless as before, his edits still win (they sit on top). On Blasting: 31 rules, 9 single cards of 4-5c now show. Dev check `status_real::cards_line`. The worth lines on currency, essences, oils, omens, fragments and corpses still only hide (asked him: lifting strictness there would show e.g. chromatics at 1.6c with his 1c line).
- **An update rebuilds filters (24 Nov, released in 0.2.70).** After 0.2.69 his Threads page said "always shows" but the game hid them: the page works it out fresh, the file on disk was still the old version's until something was saved (9:41:19, removing an edit). Now 12 s after the start `start_rebuild_old` rebuilds any of our filter files whose text isn't what this version builds (`profiles::out_of_date`, test; only files with our START marker), and the main window says "… was rebuilt after the update. Press F4" (`RebuiltBar`). Dev checks `status_real::out_of_date`, `file_item`.
- **Map tracker pauses on the Escape menu by reading it (24 Nov, released in 0.2.70; his screenshot: GAME PAUSED on screen, tracker "in map").** The old check wanted 55% of the bottom-bar dots changed; his bar is mostly dark, so the menu's dimming changes about half (0.51 at half brightness) and it was missed. Now `journey::pause_box` (middle, 0.14-0.56 of the height, sized by the window height) is read with Windows OCR and `is_pause_menu` looks for GAME PAUSED or two of the buttons (tests; Windows read his own screenshot perfectly in 55 ms): every 2 s when it's up, the bar is dimmed (`brightness` < 0.85) or the screen is still, else every 4. No set-up. The bar check stays for the skill tree.
- **Threads page tells the truth (24 Nov, released in 0.2.69; he unticked it and 2x Incursion Thread stayed hidden).** The Fragments page's "hide worth under 4c" line also covered Threads (NeverSink lists them there) and he had an edit hiding single Incursion Threads, while the page said "always shows". `section_hide_blocks` now leaves Threads to their own page's line (test); the Fragments line doesn't count them. `get_threads` works out from his built filter from what stack each Thread shows (`preview::shows_from`) and names what hides the rest, with Remove for his own edit. Dev check `status_real::threads_show` (Blasting: all from 1 except Incursion from 2, his edit).
- **Ctrl+D on hardly traded bulk items (24 Nov, released in 0.2.69; he doubted The Gambler at 8.65c).** poe.ninja's price came from about 13 sold (swinging 0.8-8.7c all week) and every seller under it was called a price fixer: 33 of 80 asked 1-5c. `bulk::asking` (test): under 50 sold and 10+ sellers (a quarter or more) well under poe.ninja = the sellers are the market: the headline is the price a quarter of all sellers are at or under, marked low confidence, with the reason; fixers are judged against that. Trend over 100% on few sales says "few sales, jumps around". `trade_bulk` takes market + sold. Not changed: price tiers, stash worth and the farm finder still use poe.ninja's number for such cards (`thin_card` only drops those under 5 sold).
- **League mechanics show their own icons (24 Nov, released in 0.2.69; he asked: clearer than the threads).** He picked from a sheet of 11 sets: the game's minimap icons, Abyss from Exile UI (the minimap one is only a green glow; the atlas symbols tried first weren't what he meant). `src/mechArt.tsx` (`MechArt m="ritual"`), files in `public/mech`. Used on the farm finder, Build an atlas from strategies and the atlas Totals; also Shrines, Strongboxes, Mirage, Mercenaries, Settlers. Bosses, rare / magic monsters, memories, div cards have no minimap icon: item pictures. Thread pictures stay where a Thread itself is meant (costs).
- **Farm finder: look up any mechanic or mix (24 Nov, released in 0.2.68; he asked: "what if our user wants to run Ritual").** "I want to run" tiles on top (`FarmAsk.want`): first card = exactly the picked ones ("Your pick", shown whatever it's worth, any cost), then mixes adding to it: ones with evidence and each other mechanic; pairs players rarely take (under 0.7x chance) say so on the card and come after the rest (`Farm.warn`, `with_wanted`). More than three kinds of Thread: a note. Clicking an idea or a row of the mechanics table opens it as your pick (it used to build the tree straight away). Scores are now always against the best mix there is, so One mechanic no longer shows its best as 100. Test `any_mix_can_be_looked_up`. Boosters (Shrines, Mirage…) can't be picked here: tick them under Build my own.
- **Farm finder: his own div per hour (24 Nov, released in 0.2.67).** Each card's "Your own maps" = loot per hour of maps run on a saved tree that farms exactly those mechanics; "Your trees so far" lists every tree with maps (best first), also ones with no card. `farm::farmed(nodes)` works out what a tree farms (9+ of its points, Delirium 6+; agrees with poe.ninja on 2,129 of 2,141 clear cases, test). Only ordinary maps (`MapWorlds…`) with loot read count, hideout time between maps included; under 10 maps says "early". `atlas_app::own_trees`, `TreeResult.loot/secs`. The ranking itself doesn't use his numbers. Needs runs from 0.2.65 on (older ones have no tree).
- **Missing map loot (24 Nov, released in 0.2.67).** From the saved runs: no loot from 23 Nov 16:50 to 24 Nov 13:41 (17 runs), working again from 24 Nov 19:29 (all 6 since have loot). Most likely the pathofexile.com login had run out (he reported exactly that on 23 Nov 16:50; the stash scan at 24 Nov 13:49 needs a login); nothing is logged, so not proven. The saving itself is fine. So it's noticed next time: `LoginBar` on top of the main window (App.tsx) and the login message on the tracker even when the last map had loot; `MapRun.loot_missed` (bags couldn't be read, or the editor restarted mid-map) shows "loot not read" in the history and is left out of the earnings per tree. Old runs aren't marked.
- **Kirac's invitations in Ctrl+D (24 Nov, released in 0.2.66; his "Fate Offer" Maven's Invitation).** `maps::runs_like_map` (Misc Map Items with "Invitation"): map check against his can't-run list like a map (flavour text left out), mods never ticked for a price; when the trade site doesn't list the base (`ItemTypes::sells`) the window is only the map check, "can't be sold", no search (`MapInfo.no_sale`). Test `invitations_are_checked_like_maps`.
- **Temples have prices (24 Nov, released in 0.2.66; he pointed out rooms sell on the trade site).** `core/src/temple.rs` + `core/data/temples.json` (survey of every Tier 3 room, level 75+, `node tools/build_temples.mjs`, ~10 min). 24 Nov: plain 10c, Cradle of Creation 55c, Locus of Corruption and Doryani's Institute ~1 div, Doryani + Cradle (and all three) ~2 div. Farm finder: Incursion counts listed temples over a plain one at 10% like beasts (a temple with two good rooms once) and Why? lists the setups; the app re-reads the good rooms every 12 h when the Atlas page opens (`farm_app::refresh_temples`, one per 20 s, leaves room for his price checks). Ctrl+D on a Chronicle lists its open rooms, good ones ticked, with area level. Obstructed rooms don't count. A few room names on the item differ from the trade site's ("Grand Reactor"): those just aren't listed.
- **Farm finder: "What to farm today" on the Atlas page (24 Nov, released in 0.2.65; he picked layout B and asked for regular drops, 2-5 mechanics together, and maps).**
  - Core `core/src/farm.rs` (tests; dev look `farm::tests::real`, FARM_OUT=.claude/farm.json feeds preview-app.html), command `farm_find` (`src-tauri/src/farm_app.rs`), `src/FarmFinder.tsx`, `src/farm.css`. Yardstick = divines of a mechanic's drops traded (poe.ninja volume) per 1% of players' trees going for it: regular drops (under a div), big drops, raw currency (estimate: Stacked Deck, Valdo's Box, Foulborn Exalted, Ancient, Annulment shared out by maxroll's ranking Legion 1 / Beasts 0.8 / Abyss 0.5, everyone 0.25), beasts = 10% of listings (estimate). Abyss jewels, temples, logbooks etc. have no price list: shown as "not counted" (temples priced since, see above).
  - Mixes: only ones with evidence (much-copied player trees, creator trees, pairs taken 1.3x+ more than chance, known pairings); each mechanic counts by how many points real mixed trees give it; helping pairs +15% each up to 30%. Max 3 kinds of Thread. Cards differ from each other.
  - Maps: `core/data/farms.json` (hand-kept facts with source: maxroll, guide sites, patch notes; also pairings, altar → Thread drops, maps to skip), plus creators' maps; his own average minutes from the map tracker. Toxic Sewer left out: sources disagree whether it's on the 3.30 atlas.
  - Players' trees: `core/data/atlas_meta.json`, by hand with `node tools/build_atlas_meta.mjs <snapshot>` (poe.ninja's 100,000 trees; Harvest = its "Wildwood"). poe.ninja answers scripts 403 on its pages, so the snapshot number has to come from a browser and it can't run in the price job; don't work round it. The app itself never asks poe.ninja. Refresh before releases.
  - `public/atlas_picks.json` now has threads / altar / rolls (build_atlas_picks.mjs). "Build this tree" opens Build my own with the farm's mechanics; Mirage tile added there.
  - Next: his own div per hour per farm (`MapRun.atlas` is in since 0.2.65). "Copy for Claude" done 28 Nov.
- **Price check: Wickerman body parts (24 Nov, released in 0.2.65).** 3.30's "Item Class: Viscera" items are copied with no Rarity line, so `parse_item` gave up ("No item was copied"). Now Rarity defaults to Normal when there's an Item Class; their unmarked mod is an implicit (`trade::mods`) and ticked at your roll. Test `wickerman_body_part` (text from the trade site's own copy of Blackened Lungs; search checked live: 1,050 for 25%+).
- **Themes page: cards show real drops (24 Nov, released in 0.2.65; he asked: Divine is red on white in his filter, the card showed orange).** Cards used a fixed item per value level. Now command `theme_cards` (`core/src/preview.rs`): 8 sample drops this filter shows, each with its own look (Divine first; ones the theme colours first, found by comparing with a Classic PoE render), run through the whole filter with each theme (~33 in parallel). A gold dot = your own look, same in every theme. Theme editor examples come from the filter too (`level_examples`). Dev: `theme_cards_real` with THEME_CARDS_OUT=.claude/theme-cards.json feeds preview-app.html.
- **24 Nov, cloud session while he was out (merged and released in 0.2.65).** "Build everything else" on the Left to do list:
  - **Phone alerts (8a)** — `src-tauri/src/phone_app.rs`, `core/src/shop.rs` (tests), Settings → **Phone** (`src/Phone.tsx`,
    saves as you change it; phone.json). ntfy (`POST {server}/{topic}`, Title header) and/or a Discord webhook. Buyer
    whisper (with `check_price` verdict), that buyer joining your area (whispered in the last 15 min), and sales. Default
    "only while I'm away" = the game isn't the window in front. **Sales:** the shop watcher (off by default, every N≥2
    min) reads the trade tabs (`wealth_app::shop_tabs`: tabs named ~price/~b/o + tabs where the last scan found listed
    items) and diffs listed items by id (gone or smaller stack = sold, "or moved"); first read only remembers. Sales log
    (500) in phone.json. `note_chaos` reads "~price 5 chaos" and "~price 10/20 chaos". Not tested live: ntfy.sh and
    pathofexile.com are blocked from the cloud, so try "Send a test message" and "Check now" on his PC first.
  - **Phone stats page (8b)** — same module: std `TcpListener` on 0.0.0.0:port (default 7777, off by default), every
    request needs `?k=<secret>` (`page_key`, "New secret link"), `/` = `src-tauri/src/phone_page.html` (self-contained,
    refreshes every minute), `/data.json` = sales, stash worth snapshots, strategies, current session, map tracker
    session + last 20 maps with loot. Address shown with the PC's LAN IP. Windows Firewall asks the first time.
    Away from home = Tailscale (nothing opened to the internet). Rendered with sample data here (phone width).
  - **Chat commands (7d)** — `journey::chat_command` (tests: only your own lines, local/party/guild/global or "@To you"),
    `play_app::run_chat_command`: !next, !filter <word>, !reload, !done, !start/!stop/!lap/!reset, !level/!tracker/
    !sheet/!notes/!searches. Commands that type in game wait 400 ms for the chat box to close. On/off + list on Play tools
    (`chat_off` in play.json). Private: whisper yourself "@CharName !next".
  - **Atlas: what each tree earned (plan step 4 option 3)** — `MapRun.atlas` and `Session.atlas` record the active atlas
    tree (`atlas_app::active_id`) at map start / session start; `atlas::tree_results` (test) → `atlas_results`; each
    saved tree on the Atlas page shows "≈ Nc an hour · N maps" (sessions first, else tracked loot per hour), best ★.
    Only counts runs from now on (old runs have no tree).
  - **Race splits (the rank tracker, done differently; replaced 27 Nov by the campaign split timer, see Done)** — a live ladder rank isn't possible: GGG's ladder API needs an
    approved OAuth app and the site no longer sends experience. `journey::Races` (test): race clock from level 2,
    first entry to each act (maps = 11) per character; `race_get`; levelling window line (⏱ clock, this act ± your best,
    next act time to beat) and a Race splits card on Play tools. play.json `races`.
  - **PoE 2 campaign route** — `core/data/levelling_poe2.json` from Exile UI's "[leveltracker] default guide 2.json" +
    "areas 2.json" (MIT), `node tools/build_levelling_poe2.mjs <guide> <areas>` (raw.githubusercontent.com/Lailloken/
    Exile-UI/HEAD/data/english/…). Rebuilt 11 Dec for 1.0 from Exile UI's "ready for 1.0" guide: 314 steps, Acts
    1–4 only (Interludes gone), then a closing step saying Act 5 onwards has no route yet (the script adds it while the
    guide has fewer than 6 acts, so re-running it after Exile UI adds Acts 5–6 drops it). `journey::route_for(poe2)`,
    `area_key` (PoE 2 ids are lower-cased: the log says "G1_4"). Picked by the active filter's game. No quest gem
    rewards / gem search / res reminder for PoE 2 (no data / changes between patches). Test `poe2_route_follows_zones`.
  - **Crafting: Awakener's Orb** as a way for influence mods (guaranteed with a single-mod donor; donor price unknown so
    not ranked). Veiled/unveil odds can't be worked out from RePoE (unveiled mods carry no per-base weights);
    recombinators only exist in some leagues; both stay in "More ways". **PoE 2 crafting not started**: its data
    (RePoE's poe2 export) isn't reachable from the cloud and its rules differ (no Chaos reroll etc.), so it needs its
    own engine — a bigger job to plan with him.
- **Corruption implicits in price check (24 Nov, released in 0.2.63).** The advanced copy says `{ Corruption Implicit Modifier … }`; `trade::mod_source` only looked for "Corrupted Implicit", so the line had no source, looked like a fixed base mod (no range) and TradeWindow tucked it away unticked. Now source "corrupted" and ticked at least your roll. Test `corruption_implicit_counts` (from his saved sample).
- **F2 "Reset to NeverSink's" (24 Nov, he asked; released in 0.2.63).** Command `reset_item(item, from_screen, apply)` (lib.rs): in a loop, removes this filter's edit deciding the item (and the next one down); for a NeverSink step, removes this filter's changes to that step and the item's moves in the section (`rules::touching`) and, when the parent filter changed it, adds a change putting NeverSink's step back (`rules::restore`, from the base file rendered with no edits). apply=false previews (what + "NeverSink shows/hides it"). F2 `ResetLine` under the rule box. Tests `reset_puts_neversink_back`; dev check `status_real::blasting_reset_alchemy`. Note: his Blasting t5 (Stacks of 6+) is NeverSink-shown; Red-Maps hid it.
- **Tier changes on a filter built on another (24 Nov, released in 0.2.63).** Blasting's "show Stacks of 6+ Tier 5" didn't stick: `apply_with_extra` applied all rules newest-first (right for your own top rules) so Red-Maps' older "hide Tier 5" came last and won. Now top rules newest-first, tier changes / moved bases oldest-first. Test `newest_tier_change_wins`; dev check `status_real::blasting_tier5`.
- **Freeze fix (24 Nov, released in 0.2.62).** He reported "app crashed": the installed 0.2.60 was alive but Not Responding, idle CPU (a deadlock). `register_hotkeys_now` held `state.hotkeys` while calling `global_shortcut().register`, which runs on the main thread and waits (plugin: run_on_main_thread + rx.recv); the hotkey handler on the main thread locks `state.hotkeys` → each waits forever. Happens when a hotkey is pressed just as the game comes to the front (start_hotkey_focus_watcher re-registers). Now registers into a local map and swaps it in after. Scans for other lock-order / lock-while-waiting-on-main-thread cases found nothing real (scripts were ad hoc).
- **Tiers → Threads (24 Nov, released in 0.2.62).** NeverSink has no Threads section (Fragments t3, with the Goddess items; its stacked-fragments rule is off). App page `src/Threads.tsx` (key `__threads` in Tiers.tsx, under Maps): every Thread poe.ninja prices (`prices::thread_prices`, cat "Thread"), "Hide Threads worth under N" = `section_hide["threads"]` (stacks count at total worth, regenerated with prices) and new `section_stack["threads"]` = always show stacks of N+. Command `get_threads`. Test `threads_worth_line`. Section pictures: Charts → Coral Reef Chart, Enshrouded → Karui Enshrouding Crystal (the old pictures 404 / missing).
- **Jewels with my mods (24 Nov, option C he picked from mock-ups; released in 0.2.62).** One edit "Highlight:/Style: every Jewels with my mods": `Class == "Jewels"`, `Identified True`, `HasExplicitMod [>=N] "Shimmering" …` (regular jewel mod names are unique: 145, craft data dom "jewel"). `MatchOpts.mods/mods_min` + `RuleDetail.mods/mods_min` (kept by edited_rule; same_slot/shadowed_by don't treat it as covering every jewel). `craft::jewel_mods()` / `jewel_mods_in(text)` (mod lines matched by shape); copied jewels get `Item.mod_names` so F2's checker can answer HasExplicitMod. UI: `src/jewelMods.ts` shared; Tiers.tsx `JewelModsCard`; ItemPanel.tsx `JewelModsBox`. Abyss jewels not covered (their names repeat across tiers).
- **poe.ninja atlas links (24 Nov, released in 0.2.61).** `poe.ninja/poe1/atlas-trees/<league>/tree/<code>` holds a pathofexile.com v6 code → `Link::Official`. Test `poe_ninja_links`. New-league items need no app update: prices hourly (price job), trade site stat/item lists refresh daily (`trade_api::data`, 24 h).
- **Import poeplanner atlas links, for mobalytics (24 Nov, released in 0.2.60).** mobalytics pages sit behind a Cloudflare check (the app can't read them, and we don't get round it); their PoE 1 guides link trees on poeplanner.com. `/atlas-tree/<code>`: base64, little-endian u16 version (5), u16 tree version, PoE 2 byte, u16 count + u16 ids, gzipped notes; no option picks. `/a/<id>` short links: GET `api.poeplanner.com/api/b/<id>` returns the code. `atlas::decode_poeplanner` / `from_poeplanner`, site key `poeplanner`, test `poeplanner_links`.
- **Import from Atlas Tree Planner (24 Nov, released in 0.2.59).** atlas-blush-beta.vercel.app links keep the tree after `#`: byte 0xA1, then a breadth-first walk of *their* data.json graph (neighbours in number order, no masteries), one bit per newly reached node, then 3 bits per taken choice notable (index into `variantEffects`). Older "id,id.option" and pathofexile.com codes also work. `atlas::decode_planner` / `from_planner`, app fetches `<page dir>/data.json` (1.4 MB) each import so the graph matches. His link (read off a screenshot, `PI` not `Pl`) gives 150 points + 3 picks; dev check `planner_real` (ignored, needs `PLANNER_DATA`). Site key `planner`.
- **Atlas: one influence per map + Find on the atlas (23 Nov, released in 0.2.57).** He saw Ritual + Pack size + Map mod
  take both Eater of Worlds and Searing Exarch pack size; a map only has one Eldritch influence (and one of Conquerors /
  Shaper / Elder). atlas_opt.rs `ONE_PER_MAP`: the optimiser tries each side (`grow` per combination), keeps the best
  tree, and nodes for the other side are worth nothing (still walkable). Locking (Always) a node of a side forces that
  side. `Plan.notes` says the side taken; shown under "3 · Your tree" (`.ap-notes`). Test `one_influence_per_map`.
  Search: AtlasTreeView has "Find on the atlas" (name, stats or choice text, 3+ letters) on every atlas tree; all
  matches ringed and named (when 12 or fewer notables), Enter / Shift+Enter steps through, Esc clears.
- **Atlas optimiser fixes from his Ritual test (23 Nov, released in 0.2.56).** Ritual only skipped Flexible Dogma etc. and
  took Harvest nodes (+265% Sacred Flora): the only "Ritual" creator tree is mostly Harvest and creator popularity
  counted for every node. Now (atlas_opt.rs `values`): picked-mechanic nodes weigh 2× (notables 6), creator trees only
  help nodes for a picked mechanic or all-round ones, other mechanics' nodes get nothing. Test `ritual_takes_ritual`
  (Balanced has every Ritual notable, no Harvest notable). New travel options (`TRAVEL`): pack size, map mod effect,
  threads found, maps found, item rarity, as an "Also spend points on" row on Build my own (not used for creator-tree
  matching). Scrolling over the atlas (and character) tree zooms it only, the page stays put (non-passive wheel listener).
- **One rule in charge: F2 "Whole group / Just this item" + "Your edit wins" notes (23 Nov, released in 0.2.56).** He
  had F2 edits "Rare/Normal Map (Tier 16)" (GOOD MAP look) covering every T16 map, so the Originator look on Map
  tiers never showed. He picked 1A + 2A + 3A from `.claude/mock-one-rule.html`:
  - F2: when a NeverSink tier decides the item (not your edit), a switch **Whole group / Just this item** (remembered,
    `f2.scope`, default whole group) and a line saying what changes. Whole group → new command `apply_to_tier` (tier
    edit: show/hide, style or saved look) so the Tiers / Map tiers page and the game match; Just this item → your own
    edit as before. Stack cut-offs stay item edits.
  - Map tiers: each band's top tier and each Originator / citadel rule gets a sample rare map asked via `item_status`;
    when your edit decides it, a gold **Your edit wins** note with its look, Change my edit (opens it) and Remove it.
  - Checked on his real Red-Maps.filter: rare Originator T16 → "Style: Rare Map (Tier 16)" (`status_real` test, ignored).
- **Right map pictures (23 Nov).** He saw Veritania's conqueror art on Originator maps. poe.ninja lists each map tier
  several times (plain + per conqueror / Elder guardian); the price job took the first. `tools/fetch_prices.py` `tinted()`:
  a picture with any extra mark (mc conqueror, mg/mi Elder guardian, mm Maven…) loses to the plain one (live on the prices
  branch 23 Nov, no release needed). `src/mapIcons.ts`: `tierMapIcons` (Map tiers → Special maps rows: each conqueror's /
  Elder guardian's map, Blighted / Blight-ravaged, Valdo, Nightmare, Shaper Guardian, plain for Originator, which is how
  the game shows them) and `mapItemIcon` (F2). Core `Item.occupied_by` from "Map contains Drox's Citadel" / "Map is occupied
  by The Enslaver" / "Area is influenced by Veritania, …" (tested). Released in 0.2.56.
- **Price window: "Which stat to untick?" fits (23 Nov, released in 0.2.56).** It was width 100% plus the window's 12px side margin, so it ran off the right edge; now it fills between the margins like the rest (`.tw-untick-ask`, `.tw-untick` use margin-block).
- **No false "that tier is gone" lines (23 Nov, released in 0.2.56).** Saving a look showed 11 "Couldn't change … that tier
  is gone" lines: Red-Maps (Uber Strict) inherits Mid-Game's (Very Strict) tier edits, and NeverSink switches those tiers
  off at Uber Strict ("#Show # $type->… $tier->…"). He chose to just hide the message (not switch them on for Show
  edits): `filter::has_commented` → no warning when the tier is there but switched off (rules.rs apply). Real tiers that
  really vanish still warn. Dev check on his file: `cargo test -p filter-core --lib commented_tests -- --include-ignored`.
- **Map tracker: clock no longer stops while you play; Last map names the map (23 Nov, released in 0.2.55).** His Forge of
  the Phoenix showed 0:12 "paused": the log has ~3 min inside, play.json had in_map 12 / paused 159 (earlier maps the
  same: 10/325, 1/61). The auto-learnt bar look on his 3840x2160 screen didn't match the bar, so moving play looked like
  a menu. Now `MenuLook::covered_still` also needs the bar to hold still for a second (menus don't move, play does), and
  a finished map paused for most of its time (`pause_look_suspect`: paused ≥ 60 s and > 2× in_map) clears the learnt
  look so it's learnt again next map (his bad look clears after the next map). The "1 death" and Orb of Conflict were
  real: the Maven fight (MavenBoss counts as a map since 0.2.50); the loot box now says "Last map · <name>".
- **"Log in again" right where the login error shows (23 Nov, released in 0.2.55).** He asked after Sell in bulk said his login
  had expired. `src/LoginNeeded.tsx`: `PoeLogin` (moved from Wealth.tsx, re-exported there) and `ErrNote`: an error that
  mentions the login (`needsLogin`) shows "Your pathofexile.com login has run out" + a gold **Log in again** button (the
  site's own login window); once logged in, `onRetry` re-runs what failed (Stash worth: the last action; Sell in bulk:
  the stash read or live prices; map tracker: carries on next map). Used on Stash worth, Sell in bulk, map tracker,
  price window and trades window. No pop-up by itself (it could jump up mid-map).
- **Build my own: click a node to see what it does + Totals (23 Nov, released in 0.2.54).** From his screenshot: clicking a
  "Doing the most" row opens what that node does (the picked option for multiple-choice ones) and zooms the tree to it
  (outlined); the Totals panel now shows under the optimiser's tree too (AtlasPicks.tsx BuildOwn, `.ap-does`).
- **In-game keys only while the game is in front (23 Nov, released in 0.2.53).** He couldn't refresh his browser with F5:
  the keys were held for the whole PC. Now `start_hotkey_focus_watcher` (lib.rs) checks the window in front every 150 ms:
  the game, or one of our windows over it (not the editor's main window) → keys registered; anything else → all let go,
  like Awakened PoE Trade. `register_hotkeys` still checks every key on save/start, then lets them go if the game isn't
  in front; re-registering on alt-tab is quiet (no repeated "key unavailable" warnings).
- **Sell in bulk (23 Nov, released in 0.2.52).** New page Money → Sell in bulk (Bulky-style helper; he picked mock-up B
  "groups + sell basket" from `.claude/mock-bulk-sell.html`, not committed). Reads the last Stash worth scan
  (`WealthStore.last_items`, so top 3000 by value; "Read my stash again" runs `wealth_scan`), adds up unlisted items by
  name and groups them by poe.ninja category (`core/src/bulk.rs`: Currency, Essences, Div cards, Fragments, Lifeforce,
  Threads, Catalysts, Fossils, Oils, Delirium orbs, Omens, Eldritch, Maps, Tattoos & runegrafts; uniques, gems, rares and
  Chaos Orbs left out). Left: group cards + the group's items (tick, hide stacks under N chaos). Right: sell basket with a
  "market −N%" slider (0–30, default 10), the total, per item the amount to type in the game's Exact price box
  (`price_note`: whole-number fraction "total/count" in chaos, reduced, e.g. 43/12; divines with one decimal for items
  worth a divine or more after the discount), "sell N of M", Highlight in stash (Wealth's `HighlightInStash`), and a
  WTS post for Discord/TFT (title + "IGN: @name" remembered). "Check live prices" asks the bulk exchange for the 12 most
  valuable picks one at a time (`bulk_live`, stock-weighted middle like Ctrl+D); a live rate more than 3x off poe.ninja
  is ignored (`fair_live`; tested live 23 Nov: Wild Lifeforce's cheapest chaos offer was 1c each vs 0.02c on
  poe.ninja, Deafening Greed 10c vs 6.15c). Nothing is listed or traded for him: GGG gives apps no way to set prices.
  Code: `core/src/bulk.rs` (tests), `src-tauri/src/bulk_app.rs` (`bulk_get`, `bulk_basket`, `bulk_live`), `src/Bulk.tsx`,
  `src/bulk.css`; preview mocks in `src/preview-app.tsx`.
- **Atlas: edit a saved tree + Totals (23 Nov, released in 0.2.52).** He picked layout B and asked for poeatlas-style totals.
  - Atlas page → a strategy → **Edit this tree**: click a grey point to add it (shortest way there), a gold one to take
    it off (with anything only joined through it); hover shows it first in green/red with "+N / −N points". Side panel:
    points / 150 (red when over), each change with its points and its own Undo, Undo last, Cancel, Save or "Save as a
    new strategy" (keeps the old one). Core `AtlasStore::set_tree` + `Graph::joined_order` (atlas.rs, tested);
    command `atlas_save_tree`; `Strategy.edited`. Front: `src/AtlasEditor.tsx`, `src/atlasEdit.ts` (pathTo / cutOff),
    AtlasTreeView `hint` / `onPick` / `onHoverNode`.
  - **Totals** under every tree (`src/AtlasTotals.tsx`): same stat lines added up ("+435% Surpassing Chance to contain a
    Shrine"), grouped by mechanic with its picture (threads where there is one); while editing each line shows
    +N / −N / new / removed and changed lines come first.
- **Saved looks, edits switched off, share packs (PoeFilterX ideas 7a–7c, 23 Nov, released in 0.2.51).** He picked
  layout A for both from mock-ups (`.claude/mock-saved-looks.html`, `.claude/mock-share-packs.html`, not committed).
  - Saved looks: `Store.looks` (global, like themes) = name + `CustomStyle`. Edits point at one with `look` on
    `Rule::Override` / `Rule::Tier`; `Store::save_look` re-writes every linked edit's actions in every filter (and
    renames links), `delete_look` keeps the colours and drops the link. Hidden edits can't take a look. Any hand-made
    look change on an edit (Customise, quick sound…) stops it following the saved look.
    F2: "My saved looks" label buttons under Quick highlight + "+ Save this look" (names the item's current look).
    Batch mode: a "Saved look" choice per item (and "A saved look…" for all). My edits: "My saved looks" card on top
    (Change / Rename / Delete, "used by N edits", + New look); a gold tag on edits that use one. Code: `src/Looks.tsx`,
    styles in `src/looks.css` (kept out of styles.css so the atlas session's edits don't clash).
  - Off switch: `off` on every rule kind; `apply_with_extra` skips it, `shadowed_by` / Tiers' "changed" marks ignore it.
    Green switch per edit on My edits; off edits stay listed, greyed, "Off · not in the filter". Any change to a tier
    edit switches it back on. Older settings files load unchanged (`core/tests/looks_and_off.rs`).
  - Share packs (`core/src/share.rs`): edits (parent's first) + the looks they use + theme (a custom one travels whole)
    + price settings + levelling choices + strictness; never NeverSink's file. Short code `LODE1:` + zlib + URL-safe
    base64, or a `.lodestone` JSON file. Import adds a new filter on a fresh download of the pack's strictness (or your
    own base for that game), switches to it; a look/theme name you already use for something else comes in as
    "<name> (<pack name>)". Filters page → "Share with friends" box (`src/Share.tsx`).
  - Not built: 7d chat commands (low priority).
- **Atlas optimiser: "Build my own" tab (23 Nov, released in 0.2.51).** Step 3 of ATLAS_STRATEGY_PLAN.md; layout A he chose.
  - Second tab in "Build an atlas from strategies", same mechanic tiles (+ Div cards). Fewest points / Balanced / Most
    profit with their point counts, the tree, "Doing the most" (why each notable: "Harvest node · taken by 5 of 7
    Harvest/Breach trees") and "Doing little", Always / Never on each (chips to undo), Save as my strategy (site
    "optimiser", notes say how it was built). Picks, priority and Always/Never are remembered (localStorage).
  - Core `core/src/atlas_opt.rs`: node value = 3x(notable) x text/area match for the mechanics (MECHANICS table: words +
    the tree area names, e.g. "Sacred Flora" = Harvest) + 2x share of the creator trees for those mechanics taking it
    + 0.3x share of all creator trees. Then best value-per-point path from the start (locks first, never through
    blocks) to 150 points; Fewest / Balanced cut that order at 60% / 85% of its value (Harvest + Breach: 76 / 120 / 150).
    Multiple-choice notables pick the effect naming a picked mechanic. Commands `atlas_optimise`, `atlas_save_plan`.
    Dev look: `ATLAS_OPT=harvest,breach cargo test -p filter-core --lib atlas_opt::show -- --ignored --nocapture`.
  - Creator trees now carry their nodes in `public/atlas_picks.json` (targets/exclude; filled by fill_paths) for this.
  - Mock-ups: `.claude/mock-atlas-optimiser.html` (not committed).
- **Atlas: "Build an atlas from strategies" (creator picks, 23 Nov, released in 0.2.50).** Step 1 of ATLAS_STRATEGY_PLAN.md.
  - Top of the Atlas page (he picked layout C from 4 mock-ups): tiles to pick what to farm (each with its thread picture;
    scarabs are gone since 3.30), then creator trees that fit, best match first ("✓ Both" / "1 of 2"), Maxroll team
    before Community. With nothing picked it shows the Maxroll team picks. "Use this tree" = the normal maxroll import
    (your own copy in My strategies, shown in game; the creator's original is untouched); already saved → "In My strategies".
  - Data: `public/atlas_picks.json`, 19 hand-picked maxroll strategies for 3.30 with hand-set mechanics, built by
    `node tools/build_atlas_picks.mjs` (ids + tags at its top; one request a second). Refresh each league. The tree is
    read live when he presses Use. maxroll's team has no Ritual tree this league; its community list is mostly unnamed tests.
  - Files: `src/AtlasPicks.tsx`, `.ap-*` styles. Mock-ups: `.claude/mock-atlas-picks.html` (not committed).
- **F2 "Modify this rule" + hover, memory maps tracked (23 Nov, released in 0.2.50).** From his 0.2.49 play.
  - F2: the button says "Modify this rule" again (he prefers it), and the Shown by box lights up gold on hover and
    opens the rule when clicked, like before (ItemPanel `RuleBox`, `.qm-rule.can-open`).
  - Map tracker missed "Rewritten Distant Memory": its area id is `Synthesis_MapGuardian4`, not "Map…". `is_map_area`
    (journey.rs) now also counts `DEVICE_AREAS`: Originator memories / Venarius, conquerors + Sirus, Maven, breachstones,
    league bosses (from his Client.txt). Not the Maven hub, the settlement or sub-areas inside a map.
- **One search, on Ctrl+F (23 Nov, released in 0.2.49).** He asked to merge the Find page and Ctrl+K and make Ctrl+F the key.
  - Ctrl+F opens the search box (Ctrl+K still works quietly); the sidebar button and Home show Ctrl+F. It lists items first,
    then Tiers rules, pages, help, and for 3+ words a "Make a change: “…”" row that runs the plain-words box.
  - The Find page is now **Change an item** (same menu spot, so Ctrl+1…9 are unchanged): no search box of its own; it
    shows the item you picked (with "Another item Ctrl+F") or a Search button, and the "Describe a change in your own
    words" box (a change typed in the search box arrives here and is worked out straight away; it still asks "Do it?").
  - preview-app.tsx: item_status sample now has the fields the panel needs.
- **F2 one button, tracker fits its content, fairer "sells for about" (23 Nov, released in 0.2.49).** After his 0.2.48 test.
  - F2: "Change this look" moved into the Shown by box, bottom right (the box itself is no longer a button; it went to the
    same place, he wanted one).
  - Map tracker: he meant "big enough to show everything", not zoom. The A−/A+ buttons are gone from it; `useFitHeight`
    (WinFrame.tsx) sizes the window to its content (width 280, never taller than the screen), so no scrolling.
    `useWinScale` / `SizeButtons` stay in WinFrame for later, unused.
  - Price window: "sells for about" / Typical = the 3rd cheapest seller (each seller once) when there are 5+, else the
    middle one (was the middle of the cheapest ten: 90c on his Xirgil's Crank with 60, 60, 70, 74c instant listings; now 70c).
- **Price window: tier badges on totals, exact unique rolls, buyout switch (23 Nov, released in 0.2.48).** From his screenshots.
  - Total rows (+94% total Elemental Resistance, total Life…) had no T1/T2 badge: `trade_rules::totals` now gives them the
    best tier among the mods adding up to them, and a lone mod's roll bar / range / affix (tooltip says "best tier among the mods").
  - Uniques open at exactly your rolls (was 10% of each range below, Awakened-style); the −10% / −20% buttons still loosen.
  - "Instant buyout only" was a label that said "click to switch": now a real switch for that search (`TradeSetup.buyout`,
    None = Settings, which defaults to on, as he wants); off reads "Any seller". The other grey labels come from the item.
- **F2 shows which rule decides the item; one clearer Find page (23 Nov, released in 0.2.48).** He asked "a way for our user
  to see what rule is currently applied" and why there are three searches.
  - F2 card: a "Shown by / Hidden by" box (`RuleLine` in ItemPanel.tsx) under the chips: "Crafting bases › Tier 1 bases,
    item level 86+" with that step's conditions as chips (`Source.conds`, from `conds_of`, Class and mod lists left
    out), or "your edit …", "preset …", the price tier, "no rule". Click opens it (same as Change this look).
    `Source.tier_name` now uses `tiers::step_name` (the Tiers page's names). The 20 Nov jargon box stays gone.
  - Searches: Ctrl+K finds anything (items, Tiers rules, pages, help). The Find page (Ctrl+F) is the item page: its box
    now also lists Tiers sections/steps under the items ("quality gem" works; `useTierHits` / `matchTiers` shared with
    Ctrl+K), comes first, and the AI box is second, renamed "Or describe a change in your own words" with a line saying
    what it does. The Tiers page's own box only searches that page.
- **Map tracker: bigger/smaller, honest unidentified uniques (23 Nov, released in 0.2.48).** He asked to enlarge the tracker
  and saw an unidentified Legion Sword counted as a 2 div tier 1 drop (fixed itself after the map).
  - A− / A+ in the tracker's title bar (`useWinScale` / `SizeButtons` in WinFrame.tsx): 100–200% in steps of 20; CSS zoom
    on the page and the window grown to match (base 280×360), remembered on this PC (localStorage). Other windows can use it.
  - Unidentified uniques (no name) count at the cheapest ground-drop unique on their base (`with_lookup` "unique" with no
    name; "unique-max" = the best one) and the line shows the range, "8c – 2 div" (`LootLine.high`); the tier and the
    totals use the low end. Stash worth counts them the same way now. Test `unidentified_unique_counts_low`.
  - 30 Nov: each line keeps its unidentified items' ids (`LootLine.unid`). Every bag read and Wealth stash scan calls
    `play_app::reprice_identified`: an id now identified leaves the line and comes back at its real price
    (`loot::identified`, test `identified_unique_gets_its_real_price`). Relies on PoE keeping the item id when identified.
- **F2 read a rare as its base's unique (23 Nov, released in 0.2.47).** He pressed F2 on a rare unidentified Twilight
  Regalia (Red-Maps filter, Shaper's Realm) and got "The only unique Twilight Regalia: Mantle of Dreams". A ground label
  has no item level, and without one the filter hides rares in maps, so `label_distance` gave "rare" the 200k hidden
  penalty and the unique won; the hover box's "rare" was then judged against the same item-level-less item. Now
  `label_distance` tries item levels (none, 75, 84, 86) for non-unique gear with no item level and keeps the closest,
  and `apply_tooltip_checked` compares with the box's item level. On his filter: rare 5531 vs unique 221748 (was 204731
  vs 221748). Test `ground_rare_isnt_read_as_its_unique`.
- **Tiers: prices on items, "hide if worth under" anywhere, search, pictures, clearer menu (23 Nov, released in 0.2.47).**
  After his 0.2.46 look ("we need pictures for everything", group names "too blended in", search found nothing for
  "quality", "only show corpses worth x chaos").
  - Every item chip shows its poe.ninja worth ("3c", "20 div"; uniques "up to …" = best unique on that base).
    `tiers::attach_prices` fills `Section.prices` in `get_tiers`.
  - "Hide items here worth under N" on every section with prices (not Uniques / Divination cards, which keep their own
    WorthLine): `SectionWorth` in WorthLine.tsx saves `PriceSettings.section_hide` ("corpses" -> 5.0);
    `prices::section_hide_blocks` (called from `render_profile`) hides that section's priced items under the line,
    a stack at its total worth (`StackSize < ceil(line / price)`). Unpriced items stay with NeverSink. Hidden ones are
    struck through on the page. Test `section_worth_line`.
  - Ctrl+K search lists Tiers sections and steps (by name, section and condition words, with simple synonyms like
    "qual", "6l", "ilvl"); Enter opens the Tiers page on it and the menu scrolls there.
  - Pictures: the hourly price job (`tools/fetch_prices.py` `extra_icons`) adds the trade site's static item list and
    every base item's art from the RePoE export (dds path -> web.poecdn.com/image/….png), only where poe.ninja has none:
    6248 pictures (was 3837), every Tiers item but NeverSink's partial names, which use the first matching item
    (`partialIcon` in icons.tsx). Checked on GitHub Actions. Dev preview: public/_icons.json (git-ignored) = merged list.
  - Tiers menu group names: look A, gold capitals with a line (he picked it from four mock-ups). Missing menu
    pictures filled in (`SECTION_ICON`), falling back to the section's first item.
- **Tiers: every NeverSink rule on the page (23 Nov, released in 0.2.46).** He said "do them all" after gear. Every known
  section now lists all its steps (`sections` uses `section_at` for every KNOWN entry, so steps that pick by item
  class, links or mods show too: Uniques 20 -> 30 steps, Divination cards 8 -> 10). New sections:
  - **Flasks and gems** (new group): Flasks, Tinctures (maps), Exceptional gems, Quality and level gems, Other gems.
  - **Heist** (new group): Contracts, Blueprints, Cloaks, Brooches, Heist gear, Tools, Rogue's Markers, Heist targets, unique contracts.
  - **League items** (new group): Idols, Expedition logbooks, Voidstones/trinkets, Sanctum relics and research, Charts,
    Reliquary keys and league items, Invitations and Labyrinth items, Enshrouded gear.
  - Gear: identified rares with good mods (52 steps, `mods_step_name` words "amu_2corecaster" as "Amulets: caster (2 key
    mods)"), identified rares by base, identified corrupted, identified magic items, memory strand gear, rare gear by
    size, Crucible gear, abyss socket gear (+ chancing / white crafting bases / R-G-B in maps when the strictness has them).
  - League currency: Ducats, Wombgifts, Allflame embers, Other currency, League-only currency. Fragments: Timeless
    splinters. Uniques: Unique maps. Before maps: 3-links, Act 2 / later acts gear, minion gear, quality flasks,
    tinctures, the rare weapon/armour/jewellery steps by act, rares and magic items by size, Animate Weapon bases.
  - Left out on purpose: transmutation / augmentation stacks (he didn't want them), NeverSink's hide layers, quest items,
    the plain map rules (the Map tiers panel covers those).
  - "+ Add a condition" per kind of section (`MENUS` in StepConds.tsx, chosen by `menuFor` in Tiers.tsx): gems get gem
    level / quality / transfigured, currency / cards / fragments get stack size / area level, uniques get links / sockets
    / corrupted / replica / foulborn, levelling gets area level / drop level / links, flasks get quality / item level.
  - New condition words: Fated, Imbued, Vestigial, Zana memory, Crucible tree…; "no corruption mod"; "any influence";
    named-mod lists no longer show the count as a name. Section pictures fall back to the first item when the chosen one
    has none (poe.ninja has no Heist / league item art, so those menu rows stay blank).
- **Tiers: every gear rule of NeverSink's (23 Nov, released in 0.2.46).** Second group after jewels (see next entry).
  Gear now lists, in NeverSink's order: Rare gear by item tier, 6-linked items, Influenced gear, Searing Exarch / Eater of
  Worlds implicits, Special mods (veiled, Incursion, Delve, beasts, mercenary…), High-quality bases, Crafting bases
  (by item level), Corrupted gear (twice-corrupted, corrupted rings/quivers), Enchanted and anointed, Sockets and links
  (5-links, R-G-B, 6 sockets), Fractured bases, Veiled items, Exotic bases, Rare gear by base, Rare rings and amulets,
  Rare belts. Every step of these is listed, also the ones that pick by item class (`sections` now uses `section_at`
  for the Gear group too), with plain names (`gear_tier_name` / `step_name` in tiers.rs, per section, so NeverSink's
  shared words like "any" or "t1" can mean different things) and a picture per section (`SECTION_ICON`).
  "+ Add a condition" on gear (`ADD_GEAR`): item level, item tier, rarity, corrupted, corruption mod, number of mods,
  identified, quality, links, sockets, fractured, mirrored, area level. New condition words: Exarch / Eater implicit
  level, socket colours ("linked R-G-B sockets", "an abyss socket", not editable). Test `gear_step_conditions`
  (crafting bases lowered from 86 to 84 catch an item level 84 Crystal Belt). Next group: flasks, gems, currency, maps.
- **Tiers: change NeverSink's step conditions, jewels first (23 Nov, released in 0.2.46).** He said the jewel section "isn't good
  enough, we can't set ilvl … how many mods … corrupted, NeverSink does this really well", then "revise EVERY section".
  He picked mock-up **C "NeverSink's own steps, click any condition to change it"** (and: "remember icons for items").
  - Every step on the Tiers page now shows its conditions as chips (`core/src/conds.rs`: `conds_of` reads them, plain
    words like "item level 86+", "up to 8 passives", "5+ mods", "item level 68–74"). Gold-edged chips open a small box
    (at least / at most / exactly / from…to; yes/no; rarity ticks), "Remove this condition", "Back to NeverSink's".
    "+ Add a condition": item level, corrupted, corruption mod (`CorruptedMods >= 1`), number of mods (identified only,
    so it adds `Identified True` too; written as NeverSink's `HasExplicitMod >=N "a" "e" "i" "o" "u" "y"` trick, key
    "ModCount"), cluster passives (cluster sections only), rarity, identified, mirrored; other sections also get
    quality, area level, stack size, links, sockets, fractured. Class / named-mod lists / cluster enchants are shown, not editable.
  - Stored as `Rule::Tier.conds` (keyword -> new value, "" = removed), applied by `Block::set_conds`; command
    `set_tier_conds` (set + undo); `tiers::mark_changed` tells the page which chips you changed (filled gold). Survives
    NeverSink updates like other tier edits.
  - Jewel sections now list every step (abyss steps pick by item class, so they were missing before) with plain names
    ("Corrupted rare, 5+ mods", "Rare, very high item level"…). Each step has an item picture; cluster / abyss / plain
    jewels fall back to the game's own art (`JEWEL_ART` in icons.tsx; poe.ninja's list has none; Hypnotic Eye has no
    known art URL). Jewels note: a jewel takes the first step it fits; ones that fit none stay hidden
    (test `jewel_step_conditions`: rare jewels raised to item level 84+ hide a level 70 one, show a level 85 one).
  - Next: the same chips are already on every section; review each group (currency stacks, gear, flasks, gems, maps…)
    for the most useful "+ Add a condition" choices and NeverSink settings he'd want, one group at a time.
- **Clearer sidebar, hotkeys explained, Price check page (22 Nov, released in 0.2.44).** He said the sidebar's subheadings
  didn't make sense ("Maps/Atlas too vague", "Your character" isn't only levelling) and the Home hotkey card would confuse
  new players (what does F2 change?). He picked sidebar mock-up **B "Sorted by what you're doing"** and hotkey card **C
  "Grouped by what they're for"**, and asked for the price check to have its own entry.
  - Sidebar (`MENU` in App.tsx): Your loot filter (Filters, Presets, Themes) · How items look (Find, Tiers, **Price
    tiers**) · Your changes (My edits, Batch mode) · Build and gear (My build, **Unique finder** = was Levelling gear,
    Crafting) · While you play (**Game windows** = was Play tools, **Map mods** = was Maps, **Atlas tree** = was Atlas) ·
    Money (**Price check**, new, Ctrl+D badge; **Stash worth** = was Wealth). Each group's line and each page's hint
    rewritten to say what's there (the hint is also the page subtitle and what Ctrl+K matches). Ctrl+1…9 order unchanged.
    Footer "F2 keys work in game" → "Gold keys work in game". Old page names fixed in visible text everywhere
    (atlas window, map check, searches window, Settings, Help, three Rust messages).
  - Keys: `src/hotkeys.ts` holds each key's short name, how it works and its group; `KeyList.tsx` draws the grouped list
    (Change your filter · Look up an item · Windows over the game). Home's card now lists all 12 keys (was 8); Help has a
    "What each key does in game" list; Settings → Hotkeys shows the same name + line, in the same order; sidebar badge
    tooltips read "In game: name. how".
  - **Price check page** (`PriceCheck.tsx`, tab `pricecheck`): how to use Ctrl+D (steps, and what it does on maps,
    currency and gear), your saved searches with Go live / delete (same `saved_*` commands as the price window), and
    buttons into Settings → Price check / Looks / Hotkeys and Map mods (sets `settings.section` then opens Settings).
  - Preview: `preview-app.html` has sample saved searches. Checked: tsc, cargo check, every changed page in the preview.
- **"Log in with pathofexile.com" button (22 Nov, released in 0.2.43).** He asked for one-click login like other tools.
  GGG's OAuth is closed to new apps (see Left to do), so: `wealth_app::poe_login` opens the site's own login page in
  a small editor window (label `poelogin`, deliberately not in `capabilities/default.json`, so the page has no access
  to the app). A thread reads that window's POESESSID cookie (`Webview::cookies_for_url`) every 1.2 s; since the site
  gives every visitor a POESESSID, it checks it with `trade_api::account_for_session` (pathofexile.com/my-account:
  401 logged out, logged in the title is "View Profile - Path of Exile - Name#1234"; the old get-account-name call is
  404 now) whenever the cookie or page changes (at most every 3 s, else every 15 s). Logged in: saves account +
  POESESSID, closes the window, emits `poe-login`. The login stays in the editor's own browser storage, so the next
  time is one click. Buttons: Wealth → Connect your stash (pasting POESESSID is now under "Or paste it yourself") and
  Settings → Map tracker → Loot per map (`PoeLogin` in Wealth.tsx). Expired-login messages point to the button.
  Tested live: his saved login gives his account name, a made-up session gives none (test `account_name_from_profile_page`).
  Not tried: the window itself (only his installed editor was running; a second copy would clash).
- **Map tracker pauses by itself, clearer key wording (23 Nov, released in 0.2.45).** He reported the timer kept running
  when he alt-tabbed or pressed Escape. Cause: Set up was never pressed (his `play.json` had an empty `menu.hud`), and
  alt-tab was deliberately ignored. Now (`play_app::start_pause_watch`): the normal bottom bar is learnt by itself 4 s+
  into a map, once 3 readings a second apart agree (<10% changed), and again when the game window changes size; another
  program in front for 2 s stops the clock (our own windows don't count: `ours_in_front`, same process id); back in the
  game the menu check takes over. Set up / Escape menu buttons stay as fixes. Key wording in `src/hotkeys.ts` rewritten so
  each says what it changes (F2 "Change how an item drops": your loot filter, from now on). Game windows tiles renamed
  to match (Stash searches, Which one should I pick?, Open on the wiki).
  - **Login window froze the whole app (found 23 Nov in 0.2.44):** `poe_login` was a plain (sync) command, which runs
    on the main thread; building a window there deadlocks on Windows. Symptoms he saw: grey login window, an invisible
    window in the middle of the screen eating game clicks, Set up stuck on "Reading…", the price window cut off (it
    couldn't resize). Now `async`. Rule: any command that builds a window must be `async`. Tested 23 Nov with a test
    copy: the window loads the real sign-in page, both editors keep responding.
  - **Login window saves the password** (WebView2 `SetIsPasswordAutosaveEnabled`, via `webview2-com`), so it's typed
    once; "Remember me" keeps him logged in. He asked for Chrome's saved logins: not possible (Chrome locks them from
    other programs). The proper route is GGG's OAuth ("Sign in with pathofexile.com" opens his own browser, like
    poe.ninja), which needs GGG to approve an app; he said "not now" (23 Nov) to drafting the application.
  - **Test copy beside his installed editor (dev builds only):** `LODESTONE_DATA_DIR=<folder>` gives it its own
    settings folder (put `<unix time> shown` in `alive.txt` there so it starts minimised); `LODESTONE_TEST_LOGIN=1`
    opens the login window by itself and prints its address. Run with `npm run tauri dev`.
- **Map tracker: timer stops in menus, loot per map, div per hour (22 Nov, released in 0.2.42).** After his 0.2.41 test.
  - **Pause:** the game doesn't log the Escape menu or skill tree, so (like Exile UI's "screen checks") the editor
    samples ~110 dots of the game's bottom bar once a second (only inside a map, only with the game in front;
    `screen::sample_points`, one tiny BitBlt) and compares them with a picture saved by **Settings → Map tracker →
    Set up**. 55%+ of the dots changed = covered (skill tree, or the Escape menu darkening the screen); optional
    second picture of the Escape menu's middle (`centre_points`, matched within 20%). Two readings in a row before it
    flips (`journey::Steady`). `MapTracker::set_paused` banks the visit up to the pause; `MapRun.paused` = seconds
    stood still (shown as "+m:ss paused" in the history). A zone load ends a pause. On/off in Settings
    (`PlayStore.pause_off`, `menu: MenuLook`); a new game window size needs Set up again. Tests `pauses_in_menus`, `spots_menus`.
  - **Loot:** `core/src/loot.rs`. The app reads the character's items (`trade_api::character_items`,
    get-items, own rate kind "items": 30/60s, 100/30min; get-characters now kind "chars": 10/60s, 50/30min) ~4 s
    after each map entry and exit, checking `character.lastLoginTime` (= the site's save at the zone change) and
    retrying. `loot::gained` diffs the bags (stackables by count, the rest by item id; used-up things ignored),
    `kind` sorts (currency, cards, uniques, maps, scarabs, fragments, gems, gear, other), priced with the Wealth
    page's lookup (`wealth_app::with_lookup`), unique tier by worth (T1 ≥ 1 div, T2 ≥ 10c). Stored per run
    (`MapRun.loot`, merged across portal visits, max 60 lines). One worker thread runs the reads in order. Settings:
    on/off, kinds shown, list-from N chaos (`LootPrefs`). Done pressed inside a map counts the bags as of the last
    zone change. Tests `finds_what_you_picked_up`, `kinds_and_tiers`; checked against his live bags.
  - **Look C** (he picked it from three mock-ups): tracker shows the total (chaos + div), one colour bar by kind, the
    top 4 drops with pictures (the biggest glows), "+ N smaller drops", and a session line with **div per hour**
    (his ask: session loot / time from the first counted map's start to the last one's end, or now mid-map;
    `SessionSummary.loot_secs`). Play tools history: mini bar, loot, best drop; click a map for everything by kind.
  - **Fixes from his screenshot:** XP per hour always showed 0: pathofexile.com no longer sends experience
    (checked live), so it's gone; the tracker shows "name · level N" (get-characters every 10 min while open, picks
    the log's character or the latest `lastLoginTime`). The session said 1 map while Today said 2: an editor restart
    started a new session; `journey::session_start` now carries on through runs less than 30 min apart (test `session_carries_on`).
- **Crafting jewels and cluster jewels (22 Nov, not released yet).** After his 0.2.39 test ("crafting is important for
  clusters especially"). `tools/build_craft_data.mjs` now keeps normal jewels (Cobalt, Crimson, Viridian), abyss jewels
  (Murderous / Searching / Hypnotic / Ghastly Eye) and cluster jewels: one crafting base per enchant
  ("Large Cluster Jewel: Lightning Damage", 55 of them, the enchant's tag added, so each notable has the game's weight
  for that enchant). Mods carry their domain (`dom`): jewel mods only roll on jewels and the other way round (the
  base's tags get a "dom:…" tag, `weight()` checks it). Fossils carry `only` (Hollow / Glyphic). Prismatic and
  Timeless are unique-only, Assembled Eye left out.
  - Engine (`core/src/craft.rs`, `routes.rs`): jewels hold 2 prefixes + 2 suffixes, a rare gets 3 mods (2 in 3) or
    4 (1 in 3), checked against Craft of Exile on his Large lightning cluster (Chaos Orb → Thunderstruck 5.2% there,
    5.05% here; with Widespread Destruction 0.41% / 0.42%; weights 364 / 727 identical). No influences, essences,
    bench crafts, bench locks, fracturing or Eldritch on jewels; Harvest reforges, fossils (CoE lists them for
    clusters too), Alteration / Augmentation / Regal / Exalted are. New route for any item: "Alteration, then Regal
    for the last mod" (the Regal rolls the third mod; the usual 3-notable cluster craft). When a slam on a jewel misses
    there's no fixing it, so "Exalted Orb" there is priced as "start again from the top". `craft::start` reads a
    cluster's enchant line (or PoB's "Cluster Jewel Skill:") → its crafting base, and "Adds N Passive Skills".
    `plan_item_text` writes the real base + enchant for "buy instead".
  - Crafting page: influences hidden for jewels, "x/2 prefixes", the card shows the cluster's enchant and passive
    count, and a "Start from a Large Cluster Jewel with …, item level N+" box above the columns (the route's first step
    says the same). Build window: Craft button on every non-unique jewel (Timeless / Prismatic still hidden).
  - Tests: `jewel_rules`, `cluster_from_his_build`, `three_notable_cluster`, `jewel_alt_regal`.
  - Fix after his 0.2.40 test (Cobalt Jewel, lightning cast speed + energy shield, both prefixes: the Plan said Chaos
    Orb was cheapest). The Plan box only offered Alteration for at most 1 prefix + 1 suffix. Now `magic_then_regal`
    tries every split of 2–3 planned mods into "on the magic item" (Alteration, or Alteration + Augmentation) and "from
    the Regal", pricing a miss as Scouring + Transmutation and a fresh start; plus a "+ Exalted Orb" version (the Regal
    lands on the other side, so an Exalt still has a go). Harvest reforges in the Plan box and the single-mod list are
    now priced (lifeforce, same table as the routes). The "Alteration, then Regal" route got the Exalt follow-up too.
    With poe.ninja prices that case reads: Harvest reforge Defence ~150–190c, Alteration + Regal + Exalt ~600c,
    Alteration + Regal ~890c, Chaos ~950c. It's really that dear because a Cobalt jewel can roll ~45 prefixes (about 55
    Alterations, then a 1-in-73 Regal). Fossil prices checked live: Dense Fossil 14.31c on poe.ninja (the app showed
    13.9–14.9c), so the lookup is right. Test `jewel_two_prefixes_alt_regal`.
- **Play tools (22 Nov, from the "what do players want" research: Exile UI, Exiled Exchange 2, PoE Overlay, Path of
  Leveling, Reddit/forum asks).** Built on branch `ccr-26676017-7ecilq` while he was out; merged and released in 0.2.39 (22 Nov).
  Core `core/src/journey.rs` (tested), app `src-tauri/src/play_app.rs`, front end `src/Play.tsx` + `src/play.css`,
  main-window page "Play tools" (Your character group), windows `level`, `tracker`, `searches`, `sheet`, `notes`.
  - The Client.txt watcher (`start_whisper_watcher`) now always follows the log and hands every line to
    `play_app::on_line`; trade pop-ups still only when the trade helper is on. On finding the log, `play_app::prime`
    reads the last 4 MB for current zone + character. Live events are stamped with real time (the log's clock is local).
  - **Levelling (F8):** route/zones/quest rewards from HeartofPhos/exile-leveling (MIT), rebuilt with
    `node tools/build_levelling.mjs <exile-leveling clone>` → `core/data/levelling.json`. Step pointer per character
    (play.json `level_pos`), moves on "Generating level N area <id>" (enter/waypoint to that zone, logout = act town;
    looks 30 steps ahead, 12 behind). Options: league start, bandits, library, follow on/off, jump to act (Play tools
    page). Shows quest gems your PoB build wants for your class ("Take X as your reward" / "Buy X from Nessa"), zone
    level vs yours with PoE 1's XP penalty, and a vendor search of your build's gems (shortest unique bits, 250 chars).
    PoE 1 only (the route is PoE 1's campaign).
  - **Map tracker (F9):** `MapTracker` counts runs from zone loads (map areas start "Map", same seed = same map, portals
    back in counted, hideout time not counted), deaths of your character, Done button. A Ctrl+D map check in the
    10 minutes before attaches its mods. With an earnings session running, `made` = session value change over the run
    (rough: sessions check every few minutes). History (500) in play.json; table on the Play tools page.
    ~~XP per hour~~ (removed 22 Nov: the site stopped sending experience; see the newer entry above). Stopwatch with laps.
  - **Searches (F10):** saved searches (play.json, editable on the page; defaults: movement speed, 3-links, RGB,
    life/res, quality gems) plus "made for you" (build gems, Maps page regex). Click = focus game, Ctrl+F, Ctrl+A,
    Ctrl+V (pasted, not typed, so stray letters never hit skill keys; clipboard restored). Wealth → Worth selling has
    "Highlight in stash" (`stash_highlight`, item names, 250-char cap, most valuable first).
  - **Today's lab (cheat sheets tab):** `lab_layout` reads the poelab.com page for Normal/Cruel/Merciless/Uber
    (slugs in `lab_page`), takes the `labfiles/..._<lab>.jpg` picture and keeps it in the data folder's `labs` (one per lab).
    Levelling's "Today's lab" button calls `show_lab` (opens the sheet window on the right lab).
  - **Cheat sheets (F11):** Syndicate table from Lailloken/Exile-UI Betrayal.json (MIT, data dated 12 Nov 2026),
    rebuilt with `node tools/build_syndicate.mjs <Betrayal.json>` → `src/data/syndicate.json`; click cells to mark
    picks (localStorage), find box dims the rest. Plus his own pictures: added on the page, copied to the data
    folder's `cheatsheets`, shown as tabs.
  - **Notes** window (notes.txt, saved as you type) and **wiki key** (Ctrl+C the hovered item → poewiki.net /
    poe2wiki.net, uniques by name, else base).
  - Checked here: cargo check of the app (Linux), all Rust tests, tsc, and screenshots of every window with sample data.
- **Play windows design pass (22 Nov, after 0.2.39):** impeccable polish of all play windows; cheat sheets in look A
  (`REWARD_ART` in Play.tsx maps Syndicate rewards to poe.ninja icon names); blight oils list recipes using any ticked
  oil, best match first; play windows scroll instead of clipping (`.bo.pw > .bo-body`). Browser preview of every play
  window with sample data: `preview-app.html?play=level|tracker|searches|sheet|notes|choice` (`src/preview-play.ts`).
  Jewel / cluster crafting is being built in a separate session (he asked for a Craft button on jewels, clusters most).
- **QoL wave 2 (22 Nov, same branch, from "be the player" review; his picks):**
  - **Crafting search** (`core/src/craft/search.rs`, command `craft_search`, `CraftSearchBox` in the Plan card): planned
    mods -> stash regex, "this tier or better" = at least that tier's lowest roll (`at_least`, up to 4 digits), words cut to
    the shortest start no other mod on the base shares; any / all; Copy / Put it in game / Add to my searches (F10).
    Limit stated in the UI: searches read numbers, not tiers.
  - **Crafting verdict** (`Verdict` in RouteSummary: Easy / Worth a try / Pricey / Usually not worth, from the cheapest
    route's cost in divines and risk) and **buy price for planned items** with no copied item (`craft_buy_plan`: a
    made-up copy from `plan_item_text`, every non-junk stat ticked at its value).
  - **Trades pop-up:** "Underpriced? / Fair / Good sale" vs poe.ninja (`whispers::check_price`, `trade_price_check`);
    **Show in stash** draws a pulsing box on the whisper's cell (`stashbox` window, click-through, 20s; `stash_cell`:
    grid starts 16/1080 x 161/1080 of the game height, cell 52.8/1080, quad = half; past 12 = quad; "(quad)" button).
    The geometry is a best guess: CHECK IN GAME.
  - **Map check verdict:** big "Safe to run / Don't run" + how to reroll (Chaos on rare, Alteration on magic, corrupted = put aside).
  - **Session summary** (`SessionSummary` in tracker view: new session after 30 quiet minutes; maps, made, XP gained,
    levels, deaths, best map) in the tracker window and on Play tools.
  - **Levelling:** trials count per lab ("Normal trials 4/6", from the route's trial steps vs your position), "Trial of
    Ascendancy in this zone", "Today's lab" once a lab's trials are done (opens the cheat sheets on that lab), res -30/-60 reminder, a note
    on PoE 2 that the route is PoE 1's.
  - **Wealth:** "Check your prices" (listed items under 70% / over 150% of poe.ninja; `Valued.note` now kept),
    "Divination cards" (sets from `Valued.max_stack`, all tabs), **price alerts** (play.json `alerts`, checked after each
    hourly price fetch by `check_alerts`, shown once per crossing in the trades pop-up).
  - **Read a choice (Alt+R):** `screen::read_lines_near_mouse` (Windows OCR of a 1500x1000 box, NOT testable here) ->
    `core/src/choices.rs` (altar headings split top/bottom, rewards scored by words, dangers = MAP_DANGER filtered by his
    can't-run list and outweigh rewards; remnants; reward screens priced by exact poe.ninja names) -> `choice` window.
  - **Play windows hide in maps** (level, searches, sheet, notes; back on leaving; play.json `keep_in_maps` = off switch on Play tools).
  - **Blight oils** (`src/data/anoints.json` from Exile UI, MIT, `node tools/build_anoints.mjs`): search by notable or
    stat, tick oils you have, recipe cost from poe.ninja. Tab in F11 and a card on Play tools.
  - **Currency exchange check** on Play tools (`price_names`): your rate vs poe.ninja.
- Filter editing: Find, Tiers (FilterBlade-style drag & drop, show/hide, restyle, copy/paste, stack sizes, item tiers 3.30),
  "Opened rule" view for any NeverSink rule that isn't a tier list, Presets (levelling like FilterBlade auto-adjust:
  build buttons, weapon types, armour types, vendor rares, rares-only after area 16), Themes, Prices (off by default),
  My edits, Batch, Help tips, side-menu UI polish.
- Levelling: gear helper (uniques by level/skill, trade links), My build (PoB import, stages follow the game, tree view
  with new points, ascendancy, masteries).
- Ground reader (`src-tauri/src/screen.rs`, core `ground.rs`): Windows OCR of a strip round the mouse; splits side-by-side
  labels; only picks the label actually under the mouse; rejoins labels with lost letters; boosted passes for washed-out
  (HDR) screens incl. 3x local-contrast; reads the game's hover box (lines packed round a real "Item Level: N" line; ignores
  quest tracker / other windows) for base, rarity, item level, unidentified. Hover box rarity only used when the colour is
  clearly a rarity colour AND fits how the filter draws that rarity (stops white items reading as unique). Failed reads
  save a picture + note in `My Games/Path of Exile/ReaderSnapshots` (stage them through the device bridge to debug).
  Matching: short names must be whole words (no "Hope" inside "cHOPPEr"), partial reads ("CHOPP") match the one item
  containing them, cut-off names ("SHARKSKII") match by start.
- Price check (Ctrl+D) — `core/src/trade.rs` (tested offline), `src-tauri/src/trade_api.rs`, `src/TradeWindow.tsx`:
  advanced copy (Ctrl+Alt+C) with mod tiers; stats that matter ticked (T1–T2 mods, total life/res pseudos), junk mods
  dimmed and never ticked; mouse-wheel minimums; white/unidentified items search the base at that ilvl+; poe.ninja price
  instantly; trade site search with listings (price, ilvl, age, seller, Whisper copies the message); (the poeprices.info AI
  estimate was removed 21 Nov 2026: the site is gone, its domain is for sale); bulk exchange rates for currency/scarabs/etc. (pay in chaos or divines); follows the
  trade site's rate-limit headers and says how long to wait instead of getting timed out; window placed on the side of
  the mouse with more room and kept on screen (both pop-ups). Confirmed working in game (search returned listings).

- Map check (Ctrl+D on a map) — `core/src/maps.rs`: reads every map mod (also ones without numbers), flags those on
  the Settings list "Map check" (`settings.map_avoid`, None = all), "Suggest from my build" uses the PoB endgame stage
  (main skill elemental/physical/minion/DoT → reflect, curses → hexproof, leech, ailments, always max res + no regen).
- Trade helper — `core/src/whispers.rs` + `start_whisper_watcher` in lib.rs: tails Client.txt, trade whispers pop up
  in the `trades` window (TradesWindow.tsx; shown without taking focus: re-focuses the game via `focus_game`).
  Invite / Trade / Thanks / Kick: each press = `focus_game` + one `type_in_chat` line. Turns green when the buyer
  joins your area. Settings: on/off, thanks message, chat hotkeys (`settings.chat_keys`, HotAction::Chat).
- Saved & live searches — `core/src/saved.rs` (saved_searches.json in the data folder), price window "Save search" +
  "Saved searches" list (Run / Live / delete; also shown when Ctrl+D has nothing to price). Live = background
  re-search every 90s (max 3 live), only when `trade_api::has_room` leaves spare requests and not within 20s of a
  manual price check; new listings pop up in the `trades` window with a Whisper button (types the whisper in game).
  Official websocket live search needs a POESESSID login, so this polls instead.

- Price window shows chaos AND divine for every price (orb icons via `CurrencyIcon`, falls back to "c"/"div" text);
  bulk shows "1 div ≈ N items" ratios.
- Maps page (main app, Endgame → Maps; `src/Maps.tsx`, `core/src/mapregex.rs`): tick mods you can't run + minimums
  (quantity, pack size, rarity, more maps/currency/scarabs/cards) → stash regex (`"!tok|tok" "as d.*([8-9]\d|\d{3})%"`,
  250-char limit shown) and "Find maps like this on trade" (stats `not` with the mods' trade ids, map_filters
  map_tier/map_bonus/map_packsize/map_iir, pseudo more-drops, conqueror/elder/shaper/originator implicits).
  Ctrl+D map window has "Copy map regex". Mod list + search codes + trade ids are poe.re's generated data
  (data.poe.re, downloaded daily with UA `poe-filter-editor/0.1 (local app)`, fallback copy in core/data/poere).
  Their data terms: fine for own tools with credit (shown on the page). He confirmed 11 Dec it's only for his own use, so no licence question.
  Not verified in game yet: the stat-line fragments (from poe.re's English settings) and the trade map filter names.
  Pasted search on trade (10 Dec, 0.2.167; he asked for poe.re's "paste your regex, buy maps without it"): with
  "Paste your own" on, the trade search also takes the pasted search's minimums and "riginator" (`mapregex::wants_from_regex`:
  each `"<words>.*<number>%"` part matched to a stat line's words, minimum = least number 1-999 its number part matches;
  `with_pasted` = the higher of his own and the pasted). Its mods were already ticked on paste. Shown under the trade button.
  Originator + kind (10 Dec, 0.2.173; he wanted a Shaper guardian map that's also an Originator map): `MapWants.originator`
  (separate from `kind`; old kind "originator" still read via `is_originator`). Checked on trade (Covens, 10 Dec): Shaper guardian maps
  (base "Shaper Guardian Map", which guardian isn't on the listing) and Nightmare maps are never Originator (0); Elder guardian (~2000)
  and conqueror (~700) can be. Maps page warns on the impossible pairs; Challenges plans no longer say "An Originator map" for them.
  Nightmare maps on trade (10 Dec, 0.2.168; he asked "why is there no option for nightmare maps"): kind "nightmare" =
  query `type: "Nightmare Map"` (its own base on trade) and no `map_tier` (they show no tier; checked live, Covens).

- Reader fixes (19 Nov): our own pop-ups are hidden before the screen picture (their "item level 68+" text was read
  as a hover box → wrong base/rarity); a hover box name missing a letter ("HROATSTABBER") is accepted; `rarity_unsure`
  on Picked when the filter draws Normal/Magic/Rare alike (NeverSink tiered gear) → note in the F2 panel.
- Transfigured gems price check: `trade_api::item_types` (api/trade/data/items `disc`) rewrites the search type to
  {option, discriminator} (was "Unknown item base type").

- Price check, Awakened PoE Trade ideas (MIT; studied SnosMe/awakened-poe-trade, written fresh in
  `core/src/trade_rules.rs`): totals table (life incl. Str/2, mana incl. Int/2, ele res with x2/x3 multipliers,
  chaos, Str/Dex/Int, attack/cast/move speed, crit, spell/ele damage) looked up by text in the site's pseudo list;
  mods a total counts are removed from the list (hybrids that also give something else stay); uniques only get a
  total when 2+ of their mods add to it. Weapon pDPS/eDPS/total DPS and armour/evasion/ES/ward at 20% quality
  (ticked: single-defence armour; total DPS when phys+ele; pDPS on axes/swords/bows/warstaves) → armour_filters /
  weapon_filters, replacing the local mods. "Open prefix/suffix" from the advanced copy's headings (unticked).
  Price window: "Minimums: exact / −10% / −20%" buttons. Foulborn = name without "Foulborn " + misc mutated,
  mods looked up as "mutated" first; two-line mods joined; numberless mods kept under headings; minimums start
  at the item's roll; status "available" (instant buyout + in person).
- Awakened ideas, done 21 Nov (all checked against the live trade site, Covens):
  - Uniques: every mod that rolls is ticked, minimum 10% of its roll range below yours ("+90(80-100)" -> 88), exactly
    yours on a perfect roll; fixed mods and plain copies stay unticked. `ModLine.width` = roll-range width.
    Uniques also search "not corrupted" / "corrupted" like yours (`TradeSetup.corrupted`, a switch under "Also searching for").
  - Anoints: "Allocates X (enchant)" on amulets and rings is ticked (stat list has them as `enchant.stat_2954116742|<node>`).
    The line has no number, so `mods()` keeps lines starting "Allocates ".
  - Cluster jewels (non-unique): "Adds # Passive Skills" ticked and exact (`StatFilter.max` = min) and the small-passive
    "grant" enchant ticked; the jewel-socket enchant stays off (asking for it finds nothing). Live: Behemoth Wound -> 27.
  - Flasks / tinctures: always this base (a magic flask used to search any flask!); without tiers every positive mod
    counts; downsides ("66% reduced Amount Recovered") are not ticked.
  - Heist: categories for heist gear/tools/cloaks/brooches, contracts, blueprints; `trade_rules::heist_props` adds
    area level (ticked), a blueprint's total wings (ticked), revealed wings / escape routes / reward rooms and job levels
    (to tick). No item-level filter on contracts. Live: a Bunker blueprint, area 83, 4 wings -> 301.
  - Sentinels: skipped. The trade site has no Sentinel category any more (league mechanic gone).
  - Influences: the trade site dropped its "Shaper Item" switches; they're "Has Shaper Influence" pseudo stats now.
    Each influence is a row under "Influence" (unticked); "As a base" ticks it (the old `shaper_item` misc filter was a
    silent bug). Item level was already a tick box beside "<base> only".
  - "Also searching for" fold under the Search button (`trade_hidden` command, `trade::describe`): instant buyout,
    name/base, rarity, kind of item, item level, corrupted, links, map tier, in plain words. Open/closed is remembered.

- Price check "Compared with your build (PoB)" (`core/src/compare.rs`): checked item vs the PoB stage's gear in the
  same slot (both rings), totals for life(+Str/2)/ES/mana/each res/attributes/speeds/suppress/crit multi/spell dmg,
  plus mods only one side has. Collapsible (remembered). 20 Nov: PoB gear keeps only the selected variant's lines and
  rolls "(60-80)" ranges at PoB's {range} (`roll_ranges` in pob.rs); window re-laid out (section headings, "yours /
  this" table with ▲▼, one mod per line folding after four, verdict badge, highlighted minimum preset).
- Price window, 20 Nov (2): "Search trade did nothing" was the window capped at 900px with results below the edge;
  now capped at screen height, the page scrolls (`body.overlay.scroll`) and results scroll into view.
  trade_search / trade_bulk / rare_estimate are `#[tauri::command(async)]` (they used to block the main thread).
  Roll bars: `roll_of` in trade.rs reads the advanced copy's "(25-29)" → `StatFilter.roll` 0..1 (within the tier
  for rares, the whole range for uniques), shown as low / mid / high roll. Settings → Price check: `price_compare`
  and `price_rolls` (both on by default).
- Price window, 20 Nov (3): every Ctrl+D searches trade at once (not only rares). Big price box at the top
  (`PriceHero`: trade typical price, else exchange / poe.ninja; divines when ≥ 1 div). Listings as a table
  (price with chaos value for alch etc., ilvl, listed, seller). Tier badges coloured T1 green → T6+ red; roll line
  shows "T3 range 6–11" (`StatFilter.range`, `range_text` in trade.rs).
- **Preview page (dev tool):** with the editor running (`npm run tauri dev` serves vite on :1420), open
  http://localhost:1420/preview.html. It renders the price window in a browser with mocked Tauri calls
  (`src/preview.tsx`). The app saves every price check and trade result to `%APPDATA%\com.grobbs.poefiltereditor\samples`
  (newest 60, local only); vite.config.ts serves them to the preview's dropdown. Use it to check layout changes
  before asking GROBBS to test in game.
- **F2 pop-up preview (dev tool):** http://localhost:1420/preview-qm.html?state=hide|icon|show renders ItemPanel with a sample
  item (`src/preview-qm.tsx`). If the running editor seems to show an old version after a bad edit, the dev server may
  have kept a stale copy: `touch` the file (seen 20 Nov with ItemPanel.tsx).
- **App preview (dev tool):** http://localhost:1420/preview-app.html renders the main window with sample data
  (`src/preview-app.tsx`, mocks `overview` and `wealth_get`; opens on Wealth). Other pages show their loading state.
- **Clean glass look (20 Nov, he picked it from three mockups):** new colour tokens and card style, gold bar on the
  current menu item, page title icons, page/card fade-in (`.page-in`, keyed on the tab), springy buttons, focus rings,
  shimmering placeholders (`LoadingShell` in App.tsx, `PageLoading` in Loading.tsx), stat tiles (`.tiles`) on Wealth.
  All in the "Clean glass" block at the end of styles.css; motion is off when Windows asks for reduced motion.
  Main window opens at 1240×860 and remembers size/position (tauri-plugin-window-state; pop-ups are on its denylist).
- Map price check, 20 Nov: maps were searched as type "Map (Tier 2)" with every T1 map mod ticked (hidden in the
  window), so nothing matched. Now: type `{option:"Map", discriminator:"map"}` for "Map (Tier N)" bases, `map_tier`
  min=max, rarity filter, no mods ticked; mods behind "Search by map mods too" in the window. Gems: empty ilvl hidden.
  Then, like Awakened (`renderer/src/web/price-check/filters/pseudo/maps.ts`): `map_props` in trade_rules.rs adds
  Item Quantity / Atlas Drops / Pack Size (ticked), Item Rarity (ticked unless a More Currency/Scarabs/Div Cards bonus),
  More Currency/Scarabs/Div Cards (ticked), More Maps (not ticked), "8 mods" (ticked when 8 mod headings). They
  go to `map_filters` (map_iiq/map_bonus/map_iir/map_packsize) or the pseudo map stats. Rarity filter = nonunique.
  Live check: his tier 2 map (78% atlas, 46% rarity, 30% pack) → 24 listed.
- **"Something's wrong?" button** (price window): saves his note plus check/setup/result/error to
  `%APPDATA%\com.grobbs.poefiltereditor\reports\<unix time>.json` (`report_problem`). Read these when he says he
  reported something.
- Wealth page (Endgame → Wealth; `core/src/wealth.rs`, `src-tauri/src/wealth_app.rs`, `src/Wealth.tsx`,
  `src/EarningsWindow.tsx`, window "earnings"): reads the stash via the session API
  (character-window/get-stash-items, Cookie POESESSID, realm pc/poe2, rate-limited as kind "stash", learns
  X-Rate-Limit-Account too). Values with poe.ninja (uniques by name, gems at their cheapest variant, everything else
  by base; rares/gear skipped). Whole-stash scan → snapshot history (wealth.json, newest 400) + chart + by-tab, and
  "Worth selling": unlisted items ≥ N chaos. Earnings sessions: tick dump tabs, name a strategy, start → tabs
  valued now and every N minutes (`start_session_timer`), overlay shows time / made / per hour; pause, stop & save;
  "Best strategies" averages per name. OAuth would need GGG to register the app, hence POESESSID (kept local).
  Not tested against the live site: realm for PoE 2 and the exact error shapes.
  20 Nov: scan profiles like WealthyExile (`ScanProfile` in WealthStore: name + tabs; `active` = None for whole stash;
  `wealth_profile_save/delete/use`, `wealth_tabs_refresh`). Snapshots carry `profile`, so each profile has its own
  total and history. "Worth selling" (`missed`) now adds up the same unlisted item across stacks and tabs before
  comparing with the threshold (`Valued.places`), and the page shows "×10 in 3 places · 1.2c each".
- Price check 20 Nov (4): jewels have max 2 prefixes / 2 suffixes in "Open prefix/suffix"; reversed ranges like
  "29(30-25)% reduced …" count the bigger number as the better roll and show "25–30".
- Wealth scan 20 Nov (2): price file lacked threads (poe.ninja exchange type "Thread"), maps, blighted maps,
  beasts and gems, so they counted as 0. Added to tools/fetch_prices.py (gems cut to each gem's cheapest version).
  Scarabs are gone this league (Covens; threads replaced them). New groups are scan-only (`Group::of` → None) and
  gems are skipped by `price_of` (cheapest version would undersell). Items in a tab named "~price …" count as listed.
- Unique price tiers 20 Nov: Replica and Foulborn uniques don't drop as plain ground uniques, so they no longer set a
  base's value (`drops_on_ground` in prices.rs). Mixed bases (cheapest unique below tier 1, e.g. Headhunter + Wurm's
  Molt on Leather Belt) go no higher than tier 2: no divine sound for every Leather Belt. "Could be one of N uniques"
  list (`BaseUniques.tsx`, command `base_uniques`) in the F2 pop-up and Ctrl+D for uniques without a name.
- Fractured items 20 Nov: fractured mods keep their own row even when a total or the 20%-quality defence counts
  them (unticked then). "Fractured item" box searches base + ilvl+ + only fractured mods (Awakened-style). `StatIndex::find`
  now falls back to "… (Local)" stats (e.g. local % ES on armour). Live: his Fossilised Spirit Shield → 6 listed.
  Item-level bands (`ilvl_band` / `ilvlBand`): 1–67, 68–74, 75–81, 82–83, 84–85, 86+; base searches use the item's
  level up to its band top (`TradeSetup.ilvl_max`). Fractured box is one row: "Fractured · Price as base · ilvl 73–74".
- Related items 20 Nov (Awakened-style): Ctrl+D on a fragment, invitation, boss key, Maven's Writ etc. shows the
  rest of its set with prices and the whole-set total, "made from 10 × Crescent Splinter" (parts vs whole), and the
  boss's drops with poe.ninja prices, dearest first. Data `core/data/related_items.json` from Awakened PoE Trade's
  item-drop.json (MIT), rebuilt with `node tools/build_related_items.mjs`; core `related.rs`, command
  `related_items`, `src/RelatedItems.tsx`. Preview page has "Fragment: …" examples using the real price file.
  20 Nov: merged into main; the panel now sits beside the price window (`.tw-wrap` / `.tw-side`, window widens to fit),
  e.g. lifeforce shows its four types.
  Families (`family` in related.rs): threads, delirium orbs, fossils, resonators, omens, oils, runegrafts, embers,
  astrolabes (poe.ninja category) and catalysts show the rest of their kind, dearest first (max 12). Awakened's
  non-set groups only show when their names share a word (`one_kind`), and then without the mechanic's loot; mixed
  league-mechanic groups (Expedition: Ancient Orb + Astragali + keys) show only drops ("Can reroll a unique into").
  The preview page's mock of `related_items` is a rough JS copy; trust the Rust tests.
  15 Dec: PoE 2 families too (`family2`: omens, bones, emotions, catalysts, runes, soul cores, essences, verisium…);
  PoE 2 shows only families (the sets/drops data is PoE 1's). The command returns chaos (front end shows exalted).

- Tiers → **Map tiers** (20 Nov, FilterBlade-style; `src/MapTiers.tsx`, core `tiers::map_tiers`, commands
  `get_map_tiers` / `set_tiers`): "Show maps from tier N and up" (hides NeverSink's `$type->maps $tier->maps_<band>_t<N>`
  blocks below N), one chip per tier to toggle, one look per band (d = T1–5 whites, c = T6–10, b = T11–13, a = T14–16),
  and the special kinds (`maps->influenced/blighted/nightmare/vaaltemple/specialmods/enchanted`) with a tick and "Open".
  All saved as normal Tier rules, so they survive NeverSink updates. Searching "map" on the Tiers page offers it.
  Not done: rarity-specific map hiding (e.g. only hide white maps), which would need an Override block.
  20 Nov (2), after GROBBS found it confusing: panel is now four numbered steps, each with a one-line "what this does
  in game" (1 which tiers show, 2 how each group looks, 3 extra borders, 4 special maps). "Extra borders" =
  NeverSink's Continue decorators (`deco_mapup_*` upgrade border, `deco_zone*` group borders, `decor_implicit`,
  `deco_corruptedmod`) as on/off switches (`MapTiers.extras`; off = Tier rule with an empty look via
  `set_tiers(clear_style)`, on = reset). NeverSink's map rule names are plain words everywhere (`map_rule_name` in
  tiers.rs: "Tier 16 maps", "Upgrade border: tier 13+ maps while you run lower", "Valdo's maps"…), and
  "Modify this rule" on a map opens the Map tiers panel instead of the raw "Maps" rule list.
  FilterBlade's map section couldn't be read (its page only renders in a browser), so wording follows NeverSink's own
  section names in the filter.
- Ground reader 20 Nov: a label stacked right under another (grey "MAP (TIER 4)" under a dark "SPINY ROUND SHIELD")
  was joined into one text and picked the shield. Stacked lines now also need the same background colour
  (`other_label` in screen.rs). The game's hover highlight wasn't used: the little squares at the end of labels in his
  screenshot look like socket colours, not a hover marker.
- Build window (F6) 20 Nov: opens 780×900, Clean glass look (gold heading bar, card header, pill tabs, tree fills the
  window height). "Open with the passive tree (P)" tick box in the window and in Settings (`build_with_tree`,
  `key_tree`): `start_tree_watcher` in lib.rs polls the key with GetAsyncKeyState (does NOT take the key from the
  game), only while the game is in front; opens on the Tree tab without taking focus; P or Esc closes it if it opened
  that way. Enter toggles a "chat may be open" guard so typing P in chat doesn't open it.
  Preview: http://localhost:1420/preview-app.html?build renders the window with a sample build.
- Atlas strategies 20 Nov (Endgame → Atlas; `core/src/atlas.rs`, `src-tauri/src/atlas_app.rs`, `src/Atlas.tsx`,
  `src/AtlasOverlay.tsx`, `src/AtlasTreeView.tsx`; saved in atlas.json in the data folder). Paste a link → one request:
  maxroll farming strategy planner (JSON at `planners.maxroll.gg/profiles/poe/<id>`; each profile × step = one tree,
  picked nodes + `pathing.include` joined to the start with shortest paths avoiding `pathing.exclude`; notes are
  Lexical rich text → lines; map device / threads / map rolls from `metadata.strategy`) or a pathofexile.com atlas
  tree link (`/atlas-skill-tree/<code>`, passive-tree v6 code; checked on the live site: a link we make shows the
  same tree there). Name, rename, delete, "In game" pick, own notes, "Open on pathofexile.com". poe.ninja/poeplanner
  links: not supported (says to use their pathofexile.com export). Window `atlas` (F7, `settings.key_atlas`; a
  clash only skips this key) shows without taking focus (re-focuses the game), Tree / Notes tabs, strategy and tree
  pickers. Tree data: `public/atlas_poe1.json` (3.30.0, rebuild with tools/build_atlas_data.mjs for a new patch).
  Preview: http://localhost:1420/preview-app.html (Atlas page) and `?atlas-window` for the F7 window.
  Dev check of a saved maxroll reply: `ATLAS_SAMPLE=<file> cargo test -p filter-core --lib atlas::sample -- --ignored --nocapture`.
  21 Nov, after his first look ("a good start"): steps like maxroll's "Leveling Path" (`Graph::steps`: points in the
  order taken, a step ends at a notable/keystone or where the next point isn't joined; matches maxroll's list exactly
  for vg1ga30g). `fill_paths` now keeps the picks' order. Strategies saved earlier get steps on first load
  (`add_missing_steps`: maxroll ones re-read once). Arrows step through ("13/105"); the tree shows only points up to
  that step, this step green and named; Steps list on the page (left of the tree) and a Steps tab in F7; the step is
  remembered per tree (localStorage, shared by page and window). Tree decluttered: area names off (button "Area
  names"), no notable names except the current step's, rest of the atlas faint, bigger taken notables, text sized
  to the window.
  21 Nov (2), after testing in game: F7 window opens 780×820 like the build window (same title bar), remembers its
  size and place (`atlas_window.json`, saved half a second after a move/resize via `on_window_event`; restored on
  open and pulled onto a screen). Steps list on the left and the tree on the right in one view (list hidden when the
  window is under 560px wide; arrows stay); Tree / Notes tabs. No scrollbar on the window: the tree is sized to the
  space, lists scroll in their own panel with a thin scrollbar that shows on hover. Preview `?atlas-window` fills the page.
- Windows over the game, 21 Nov ("consistency is key"): one title bar for all (`WinBar` in `src/WinFrame.tsx`: drag
  to move, ✕ hides) in F7 atlas, F6 build, trades list and earnings box; resize grips (`ResizeGrips`: left/right/bottom
  edges and a diagonal-lines grip in the bottom-right corner, `startResizeDragging`, capability
  `core:window:allow-start-resize-dragging`) on F6 and F7. Place memory in one module (`src-tauri/src/win_place.rs`,
  windows.json in the data folder): build + atlas keep place and size, trades + earnings keep place (they size
  themselves). Shown windows go through `win_place::show_over_game` / `restore`. The Ctrl+D price window still places
  itself by the mouse.
- 21 Nov (3): atlas "Options picked" list under the tree (`ChoiceList`: multiple-choice nodes taken up to the step with
  the strategy's pick, this step's highlighted, click → `find` zooms the tree to it), in F7 and on the Atlas page.
  F6 fits its window like F7 (`.bv-panel` under the tabs fills the rest; tree sized to it; lists and masteries scroll
  inside it). Scroll bars everywhere are thin and only show while the mouse is over what scrolls (global
  `::-webkit-scrollbar` rules at the end of styles.css).
- 21 Nov (4): changing atlas step glides the view (0.4 s, `glide` in AtlasTreeView; straight there with reduced motion) to
  fit everything taken so far incl. the new step; the first view fits the steps taken too. Zoom/drag stop a glide.
- Price fixers 20 Nov: item listings count each seller once (`summary` in trade.rs, middle of the cheapest ten
  sellers). Bulk exchange shows a stock-weighted going rate (`bulkTypical` in TradeWindow.tsx), poe.ninja beside it,
  and marks offers well under it with little stock as "low stock" (likely fixers). His Stacked Deck: 3c, not 1c.

- Search like Awakened 20 Nov (checked in its source, CheckedItem.vue): Ctrl+D searches at once only for uniques,
  unidentified items, ground reads and items with no gear category (gems, corpses…); bulk uses the exchange. Rares,
  gear, jewels and maps wait: moving the mouse onto Search from inside the window searches (or click). Changing a
  filter afterwards clears the prices until you search again (`searchKey`). Settings → Price check →
  "Search every item straight away" (`price_instant_all`, off by default) brings back the old behaviour.

- Bulk pricing matched to Awakened 20 Nov (read in its TradeBulk.vue / pathofexile-bulk.ts / TradeListing.vue): the
  headline is poe.ninja's price (in-game Currency Exchange) when it has the item, else our going rate; a gold "market
  price (poe.ninja)" row sits among the offers at that price; "Only sellers with at least <stack> in stock" sends the
  exchange `minimum` (off by default, like Awakened); "fills N" / ⚠ per offer. Item listings: same seller + same price
  in a row shows once with "× N". The preview mocks `trade_bulk` with his deck offers.

- Stat rows in game order 20 Nov: defences/DPS, totals, enchants, implicits, prefixes, suffixes, open-affix rows last
  (`ModLine.affix` / `StatFilter.affix` from the advanced copy's heading; stable sort at the end of `setup` in trade.rs).
  Rows sit under small headings in full words (`rowGroup` in TradeWindow.tsx): Defences/Damage, Totals, Enchant,
  Implicit, Prefixes / Suffixes ("up to 3 on an item", jewels 2), Open slots. (P/S badges tried first; he found them unclear.)
  Bulk fixers: judged against poe.ninja's price when it has one (`bulkTypical(…, market)`), hidden by default with a
  "show" link; our going rate is only shown when poe.ninja has no price.

- Wealth rares 21 Nov: tested live on his account first (stash API fine; limit 30/min, 100/30 min). A scan now keeps
  his identified rare gear and jewels (`wealth::rares_in_tab`, `WealthStore.rares`) with Ctrl+C-style text built from
  the stash JSON (`wealth::item_text`: mods come as `{description, flags}`). "Price N rares" (`wealth_price_rares`)
  runs each through the price check's usual search (`trade::setup` + `query`) and keeps the middle of the cheapest
  sellers (`trade::summary`) per item id in `WealthStore.rare_prices`: 40 per click, waits for room under the trade
  limit and while he price checks by hand (`LAST_MANUAL`). Prices count for 7 days, re-priced after 2. They're added to
  the last scan's total, tabs, "By tab" and "Worth selling" (`add_rares`), marked "rare · trade guess"; later scans and
  earnings sessions use the cached prices. Live check, his TENDY tab: Woe Buckle ≈ 1 div, Maelström chest ≈ 100c,
  most 1–10c, one ring with nothing like it listed = 0. Rares with nothing worth ticking price as "any rare of that
  base". Dev tool: `cargo run -p filter-core --example rarequeries -- tab.json trade_stats_poe1.json`.
  Fix same day: his first try stopped on "Unknown item base type": 3.30 rare blighted maps ("Blighted Map (Tier 2)",
  a "Map Area" line, no "Map Tier") weren't seen as maps, so they went to the trade site as gear and poe.ninja's map
  price was skipped. `is_gear` knows that shape now; and a 400 for one rare is saved as 0 and the run carries on.

- Quiet restarts 21 Nov: `npm run tauri dev` restarts the app whenever the 30s `git pull` brings Rust changes, and
  each restart popped the editor up mid-screen. The main window now starts hidden (`"visible": false`) and
  `win_place::start_main` decides: a heartbeat file (`alive.txt`, "time shown|hidden", every 10s) under 45s old means a
  restart → minimised to the taskbar without focus (`SW_SHOWMINNOACTIVE`), or stays in the tray if it was hidden;
  otherwise it opens as before. Checked on his PC: after a restart the window was minimised and not in front.
  Tray "Open editor" un-minimises too.
  0.2.2: the heartbeat also says "front" (main window focused; written on every focus change and just before
  "Restart to update"): a restart then comes back in front, as he asked. Open behind other windows: quiet as before.

- 21 Nov (0.2.1): Wealth "Count rares in my worth" (`WealthStore.skip_rares`, `wealth_count_rares`; `add_rares` puts
  rares in or out of the last snapshot, last_items and sessions, but always in "Worth selling"). Gear checklist in
  `BuildView.tsx` (F6 + My build): a tick per item, key `slot|name|base`, in localStorage `build.have` (shared by both
  windows via the storage event), "Have N of M" bar with "hide what I have" (`build.hideHave`).

- Crafted chaos 21 Nov (0.2.18, his Demon Cowl): a crafted "+15% to Fire and Chaos Resistances" was counted into the
  elemental total and hidden, and the chaos total was skipped (bench craft only), so chaos vanished. Now the chaos
  total shows, unticked (trade_rules: bench_only).

- Crafting routes 21 Nov (0.2.32, replaced 0.2.31's single `recipe()`): `core/src/craft/routes.rs` `routes()` builds
  several whole routes for the plan and prices each (avg chaos, clicks, risk 0/1/2, "check in game" notes, badges
  Cheapest / Fewest clicks / Safest): spam it all; roll one side → bench lock → Harvest-reforge the other side (3.30
  locks: 1 Div a mod, 2 for 2; full side lock 4 Div + 1 Sacred weapon / 4 Blessed armour+quiver / 8 Exalted jewellery);
  magic first (Alteration or Alt+Aug, Regal); roll the hardest then add the rest; essence first; fracture the hardest
  (Fracturing Orb ≈ 1 in 4.3 on a 4–6 mod item); Eldritch (one implicit makes its side dominant, Eldritch Chaos rerolls
  that side 1–3 mods: a guess, flagged); keep what the copied item has. Key idea: a reroll step only counts when it
  leaves room for later steps (`Cfg.cap`). Adding one mod: Exalt + annul (dropped when annul loses more than it gains),
  bench filler on the other side, Cannot roll Attack/Caster, Eldritch Exalt, lock + exalt + scour. Harvest priced from
  lifeforce (Maxroll 3.24 amounts). Chaos/essences/fossils are assumed not to work with a lock on (Harvest and Scouring
  do). Mod groups now have one stable number (`group_id`) so fossil pools and kept mods line up. Commands
  `craft_routes` (+ the item's lines) and `craft_buy` (Ctrl+D's trade search on the copied item). UI: `RouteSummary`
  (left column) + `RoutesPanel` (wide, over columns 2–3) in Craft.tsx, styles in craft-recipe.css. Dev tool:
  `cargo run --release -p filter-core --example routesof -- "Paladin Boots" 86 "Movement Speed:2" "to maximum Life:5"`
  (CRAFT_JSON=public writes the preview files; preview-app.html mocks `craft_routes` / `craft_buy`).
  Research notes: Craft of Exile only works out one method at a time (plus a fossil optimiser); it has no route
  planner, so the routes are ours. poewiki blocks automated reads.

- Local stats 21 Nov (0.2.30): armour/weapons tried the site's "(Local)" stat first for every mod, so ES on a staff
  (Xirgil's Crank) and attack speed on gloves searched stats those items can't have. `local_fits` (trade.rs): weapons use
  local only for non-defence mods, armour only for non-weapon (damage/speed/crit/accuracy) mods.

- Flask quality + jewels 21 Nov (0.2.28): `prop.quality` row (trade_rules `property_filters`) when quality > 20 (not gems or
  maps), ticked on flasks/tinctures, searched as misc_filters.quality. Tiers `KNOWN` lists NeverSink's jewels->generic /
  abyss / cluster / clustereco / special / leveling (only the ones the filter has show).

- Corrupted only 21 Nov (0.2.27): `MatchOpts.corrupted` / `RuleEdit.corrupted` / `RuleDetail.corrupted` (rules.rs) add "Corrupted True"
  and a "Corrupted" label prefix; a corrupted-only edit has its own slot and doesn't shadow plain ones. F2 panel offers "Only
  corrupted ones" when the item is corrupted. Double title bar: tauri-plugin-window-state restored "decorated: true" from
  .window-state.json; now it keeps only size, position and maximised (lib.rs).

- Frame + fixes 21 Nov (0.2.24): main window has no Windows frame (`"decorations": false`), `MainTitleBar` in
  WinFrame.tsx (gold-trimmed, drag / double-click maximise, min / max / close; close still hides to the tray) and a
  thin gold border (`body:has(.mt-bar)`); needs window permissions minimize / toggle-maximize / is-maximized / close.
  Compare look was empty: the trade site now sends listing mods as `{ description, … }` objects, not strings
  (trade.rs `listings` reads both). Settings look picker shows a small drawing of each look (`LookPreview`). Crafting:
  item card shows the base picture; mods marked fractured (Fracturing Orb icon + note) or crafted (⚒), carried as
  "prefix|fractured|text"; bench-only mods on the item are found by whole wording (clickable); mods outside the pool
  get a "how to get it" note (`how_to`: beastcraft for "Aspect of the …", bench, veiled/delve otherwise).

- Looks + sidebar 21 Nov (0.2.23): price window has 5 looks (`TW_STYLES` in TradeWindow.tsx, localStorage `tw.style`,
  shared with Settings → Price check "Look of the price window"; "Style: … ›" at the bottom cycles): classic,
  tooltip (game-tooltip header, price moved down above Search), split (`.tw-market` side panel: hero, trend,
  `MarketStats`, `PriceSpread`), compare (each listing's mods vs yours: `ListingMods`, trade.rs `Listing.mods` from
  implicit/fractured/explicit/crafted), price first (hero + spread above the item). Sidebar: group headings gold with a
  rule; in-game keys from Settings beside their pages (gold chips: My edits F2, Batch F3, My build F6, Atlas F7,
  Prices Ctrl+D, Filters F4), Ctrl+N shows on hover; footer links to Settings for changing hotkeys.

- Crafting page 21 Nov (0.2.20): new "Crafting" page (Endgame menu) + "Craft this" link in the Ctrl+D window (gear,
  not uniques; passes the item through localStorage `craft.item`, opens the editor on the page). Data:
  `core/data/poe1_craft.json` from RePoE via `node tools/build_craft_data.mjs` (bases with tags, prefix/suffix mods
  with spawn weights, essences, fossils, bench crafts). `core/src/craft.rs`: `pool()` = every mod family on a base at
  an item level (+ influences, which add "<tag>_shaper" etc.), tiers, how often one Chaos Orb gives it (20k simulated
  rolls: 4/5/6 mods at 8/3/1 in 12, max 3+3, one per group, by weight), essence / bench / fossil options, which ones
  the item has; `ways()` = Chaos Orb, essences, bench, best fossils (single + pairs) for "tier N or better", with
  poe.ninja cost. Bench/essence-only mods are folded away; on armour pieces, bench/essence mods for a defence the base
  lacks are hidden. "Open in Craft of Exile" copies the item and opens their site (they have no import link).
  Dev tool: `cargo run -p filter-core --example craftof -- "Eternal Burgonet" 85 "maximum Life"` (CRAFT_JSON=public
  saves files for the page preview).
  0.2.21: `ways()` takes the item's mods + rarity and groups methods ("Guaranteed" / "Reroll" / "Add a mod"): adds
  Orb of Alteration (magic: 1 or 2 mods, even split, 1+1), Harvest reforge per mod tag (first mod forced among that
  tag), Exalted Orb on a rare with a free slot (exact: weight share of what can still go on), Augmentation / Regal on
  a magic item; with no item, a rough Exalted. Item lines carry "prefix|"/"suffix|" (Item Rarity is both) and
  two-line mods (Mammoth's) count once. "More ways" panel lists what isn't worked out (veiled, conqueror exalts,
  awakener, eldritch, recombinator, fracturing, metamods, beastcraft). Not modelled: harvest costs (lifeforce).
  0.2.22: page rebuilt to fit one screen (full width: `.content.wide`; bar + three scrolling columns: your item as a
  game tooltip with P/S + tier per mod, clickable / plan / mod list / detail). Influence-only mods are listed on any
  base (`Family.needs`, coloured per influence, icon = that influence's Exalted Orb picture); their ways are the
  "<Influence>'s Exalted Orb" (weight share of that influence's own mods) and Chaos on an item that has it.
  Calculator: `plan()` = chance per method of hitting several mods at once (`simulate_all`, essences force one
  target, fossils that help any and block none, Harvest per tag, Alteration when ≤1 prefix + ≤1 suffix); "+" on a mod
  adds it, tier per target. Catalyst quality on the item ("quality|Life and Mana|20" in `have`) is taken off before
  reading tiers. Icons for orbs, essences, fossils, bench costs. Pool returns `item_mods`.

- Price check sweep 21 Nov (0.2.19): ran every saved sample through `setupof` (now prints UNKNOWN lines too).
  Mods written over 2–3 lines (Foulborn Asenath's corpse/Blinded/explode) are matched joined, as the site lists them.
  Map mods with no chance ("Monsters Hinder on Hit with Spells", "Monsters Inflict Withered…") retry as "Monsters
  have 100% chance to …"; any line retries as "100% chance to …" (replaces the Curse-only rule). Still unknown: "Players
  have -20% to amount of Suppressed Spell Damage Prevented" (not on the site's list). Map rows in the price window sit
  under "Map" instead of "Defences at 20% quality".

- Curse on Hit 21 Nov (0.2.17): "Curse Enemies with Punishment on Hit" (Foulborn Asenath's) is the site's "#% chance to
  Curse Enemies with Punishment on Hit" at 100% (listings show hash explicit.stat_2950697759, magnitude 100): setup
  retries "Curse Enemies with …" lines as "100% chance to …". All 334 Foulborn Asenath's listed have that mod, so his
  15c price was right. Left: multi-line unique mods ("…explode, dealing
3% of their Life…") still show not searchable.

- Foulborn local mods 21 Nov (0.2.16): Foulborn items looked their mods up as "mutated" first, and that lookup quietly
  fell back to the global stat, skipping the local one: Foulborn Ghostwrithe's "+183 to maximum Energy Shield" searched
  the jewellery stat and found 0. Now a mutated match counts only if its id is mutated.*, then local, then global.
  Live: 183+ ES, 90+ life, 35% → 34 listed from 250c (poe.ninja said 25c). Dev tool: examples/setupof.rs reruns a
  saved price check (samples/*.json) and lists the stats it picks.

- Wealth thin cards 21 Nov (0.2.15): the stash worth skips cards prices::thin_card() calls hardly traded (his
  Assassin's Favour "2.25c", ~1 sold). The Fletcher stays (~11 sold at 3.3c per poe.ninja).

- Buy base 21 Nov (0.2.14, his idea + guide: reforge clusters at Harvest instead of buying exact ones): cluster
  jewels in F6/My build Jewels get "Buy base" (buy_base_item → trade::cluster_base_query): same base, passive count and
  small-passive enchant, rarity non-unique, item level ≥ the highest notable needs. Notable item levels in
  core/data/cluster_notables.json (301 notables; levels 1/50/68/75) from RePoE mods.min.json via
  tools/build_cluster_levels.mjs; checked against poedb (Inspired Oppression 75, Doryani's Lesson 68, Overshock 50;
  poewiki blocks automated reads). Live: his jewel → 3480 bases from 1c (ilvl 76–85).

- Buy loosens 21 Nov (0.2.13, his large lightning cluster found nothing): (1) the cluster's "N Added Passive Skills are
  Jewel Sockets" line made every search 0 (as enchant or explicit), so buy_query leaves it out for cluster jewels;
  (2) nobody sold all 3 notables: buy_build_item now retries with trade::buy_loosen (enchants / seed stay required,
  the other mods go in a "count" group needing one, two, three fewer) and opens the first with results; the button
  says "any 2 of 3 mods". Live: 8 passives + lightning + any 2 of his 3 notables = 234.

- Thin cards 21 Nov (0.2.12, his The Calling: poe.ninja "5c", 2 sold, 1c listings unsold): fetch_prices.py keeps the
  exchange's volumePrimaryValue as `volume`; PriceItem::sold() = volume / value; thin_card() = card under 50c with
  under 5 sold → values_by_base counts it 0 (worth line, price tiers). Price window shows "Hardly traded: about N sold"
  (PriceCheck.sold). On 21 Nov: 48 of 198 cards priced 5c+ were thin; rare valuable ones (Father's Love) keep their price.

- Ctrl+D one after another 21 Nov (0.2.11): price_check stopped when the game wasn't in front, and the open price
  window had focus. game_back_in_front(): if one of our overlay windows (not "main") is focused, focus_game() and wait
  for it, then copy as usual (the old price window closes on blur, the new one opens).

- Worth line 21 Nov (0.2.10, his Ritual idea): Tiers → Divination cards / Uniques have "Hide … worth under N c"
  (WorthLine.tsx). It's the price settings' hide_below for that group (same box as on the Prices page), and
  price_blocks now writes hide rules even with price tiers off. Cards count a stack at its total worth: hide blocks
  grouped by the stack size that reaches the line ("StackSize < k"). price_count_below gives "hides N of M".

- Polish 5, 21 Nov (0.2.9, his screenshots): F6/F7 were see-through (.bo at 97%: another window showed through);
  .qm and .bo now solid #12151a; gold top line on .bo too; F6 tabs styled like F7's pill row; "level N in PoB" back in
  the normal font; "Ctrl+F" tag next to Find in the menu.

- Tray menu 21 Nov (0.2.8): Open editor · Check for updates · Restart editor · Quit. "Check for updates" checks now
  (updates::from_tray): installs and restarts if there's one, else shows "Up to date (x)" for 6s; the updater renames
  it "Downloading x…" / "Update to x and restart" when one is found in the background (TrayItem in app state).
  Restarts he asks for (tray, update) come back in front (win_place::mark_front).

- Polish 4, 21 Nov (0.2.7, tidy-up): F6 with no build and F7 with no strategy get an "Open My build" / "Open the
  Atlas page" button (open_editor command: shows the main window and emits open-tab to it); card headings 19px in
  the game lettering (an older rule had them at 15.5px). Pages without preview data (Presets, Themes, Prices, My
  edits, Batch, Filters, Levelling gear) weren't looked at in the preview: check them in the real app.

- Polish 3, 21 Nov (0.2.6, feel): main window keys (App.tsx): Ctrl+F = Find with the cursor in its box, Ctrl+1–9 =
  menu pages in order, Alt+← = previous page; each page's scroll position kept (localStorage scroll.<tab>, the window
  scrolls, restored a few times while data loads); Find and Find-in-stash keep their text (usePersist.ts); Wealth
  "also price new rares" (on by default) runs Price rares after a scan; spinners on Wealth buttons; hints on the
  last symbol-only buttons.

- Polish 2, 21 Nov (0.2.5, game look): Fontin isn't installable from GGG (Cloudflare blocks), so --game-font falls
  back to Alegreya SC (npm @fontsource/alegreya-sc, @import at the top of styles.css). Page titles, card headings,
  item names, F6 headings use it; pop-up headers look like the game tooltip (dark band, gold rule); gem pills show the
  gem's picture (GemPic: icons[name] or "name Support").

- Polish 1, 21 Nov (0.2.4, windows over the game): one frame for every pop-up (.qm and .bo share glass, edge, shadow;
  thin gold line on .qm), fade-and-settle each time a window appears (main.tsx: visibilitychange + price-check /
  item-picked / build-shown re-trigger #root.pop-in), Spinner + counting big price (useCountUp) in the price window,
  plain-English errors everywhere (src/errors.ts friendly(): trade 400/5xx, no internet, odd replies).

- Gear and gems 21 Nov (0.2.3, his pick of 3 mock-ups): the Gems tab is gone; Gear shows each item's sockets
  (`SocketStrip`, from its "Sockets: R-G-B B" line) and the gem groups whose PoB slot is that item under it; groups
  with no slot or a slot this stage has no item for (e.g. "Weapon 1 Swap") go under "Other gems". "New gems this
  stage" sits on top. A saved "gems" tab choice opens Gear.

- Find in stash 21 Nov (Wealth page, PoeStash-style "search every tab"): each scan keeps every item of the tabs it
  read, socketed gems too (`wealth::found_in_tab` → `Found`: tab index + name, spot, kind, ilvl, mods text from
  `item_text`, price note, scan value), replacing those tabs' old entries, in its own file `stash_index.json`
  (`StashIndex` in wealth_app.rs; kept out of wealth.json, which is saved on every view). `wealth_find` searches it
  (`wealth::find`: every word in name/kind/tab/mods, "-word" leaves out, name matches first, then worth; first 200).
  Results: tab and spot, worth, mods on click, "Copy" puts `"name"` on the clipboard for the game's stash search.
  Quiet restarts: the 45s window was too short (a rebuild took longer and the editor popped up mid-game); now 30 min.

- Wealth "By tab" card 20 Nov: a scan keeps every priced item (`WealthStore.last_items`, top 3000 by value); the card shows
  a chip per tab (worth + bar), and the picked tab's items grouped by name, most valuable first, listed ones marked.
  Scans from before this only have totals (the card says to scan again).

- One map list 20 Nov: the Maps page's "Mods you can't run" (`map_tool.bad`, poe.re ids) is the only list. Ctrl+D flags map
  mods by matching their wording to the ticked mods (`maps::map_info_bad`, numbers and poe.re's "(20-40)" ranges ignored); `map_avoid` only seeds the
  first default. Settings → Map check is now a note + "Open the Maps page" (window event `goto-tab`). Maps page buttons:
  "Suggest from my build" (`map_suggest`) and "Tick the usual dangers".

- 20 Nov: the main window went blank because a React hook was added after an early return on the Maps page (hooks must
  come before any `return`). Fixed, and every page is now wrapped in `ErrorBoundary` (src/ErrorBoundary.tsx): a crash shows
  the error in that page with "Try again" instead of blanking the window. preview-app mocks `map_tool_get` now.

- Unidentified rares 20 Nov: "Unidentified (Tier N)" counts as unidentified; a name with extra words in front of the base
  ("Fated Composite Ring") is cut down to a base the trade site knows (`ItemTypes.bases` + `fix_query`). Live: 91 listed.

- Bulk 20 Nov: items worth ≥ half a divine on poe.ninja search the exchange paying in divines first, and a chaos search with
  no offers retries in divines (Maven's Chisel of Avarice: 0 chaos sellers, 3 divine). Side panel families now also
  match by name: "Maven's Chisel of …" (and catalysts), in `family` in related.rs.

- F2 pop-up 20 Nov: Show · Hide · Minimap icon only as three buttons, the item's current state lit up (`qm-seg`).
  Show on an item hidden by your own edit deletes that edit (NeverSink's look returns); otherwise it adds a visible look.
  All three only add/change a rule for that item (Class + BaseType, + rarity unless "every rarity"), never a whole tier.
  Notes about older edits whose NeverSink tier is gone ("… is gone in this version") no longer block the reload or
  replace "Saved" (My edits lists them).

- F2 pop-up tidied 20 Nov: order is item, status card, Show · Hide · Minimap, sound, quick highlight, Customise;
  stack sizes/tiers, When, every rarity and auto reload sit under "More options" (remembered, localStorage qm-more).
  Rarity choices only for gear and maps (not currency/fragments/cards/gems/corpses).

- F2 Show on an item NeverSink hides (e.g. single Orb of Unmaking, $tier->t5alchemy is a Hide block in his Red-Maps)
  now uses that hiding block's own look (it keeps its colours), not a plain default look.

- F2 status card "option B" 20 Nov (he picked it from three mockups): pill + label preview, chips (sound, beam, icon /
  "Hidden on the ground"), one "Change this look" / "Change this rule" button (opens your edit or the NeverSink rule).
  The "Shown by NeverSink · Maps (low value) · NeverSink › maps › restex" box is gone (`Why` is no longer used).

- 20 Nov: the item panel in the main window (Find, Tiers… `inGame=false`) is one sheet in two columns (`.qm-sheet`): main
  controls left, stack sizes / When / rarity right, nothing folded; the "More options" fold is only in game.
  preview-qm.html?editor=1 shows that version. Price box: "Your 732 ≈ …" = the hovered stack's worth (`stack` prop on
  PriceHero, from the item's stack size).

- Build items on trade 21 Nov: every gear item, flask, jewel and gem in F6 / My build has a "Price" button (gems: click the
  pill) that opens the normal price window for it (command `price_build_item`; no "compared with your build" box).
  `pob::Gear.copy` is the item written like the game's Ctrl+C (`game_copy`: class from the base, PoB's "Maelstrom" -> the
  game's "Maelström", magic bases found inside the name, implicit/crafted/fractured tags), `gem_copy` for gems. Also hides
  PoB bookkeeping ("Has Alt Variant Two", "Intangibility"); Watcher's Eye keeps every alt variant's mod. Dev check:
  `POB_COPY=1 cargo run -p filter-core --example pobdump -- <pob.txt>` (all 30-odd items of his build read back).

- **Search as a base** 21 Nov (he asked for Awakened's "base item" search; read in its create-presets.ts /
  create-stat-filters.ts / create-item-filters.ts, written fresh as `base_item` in trade.rs): offered for magic/rare
  identified gear and jewels that aren't finished (no crafted mod, quality not exactly 20, not corrupted/mirrored) and
  are worth something to crafters (fractured, synthesised, influenced, cluster jewel, magic jewel, gear ilvl 82+).
  Keeps fractured mods + enchants, implicits when not influenced/fractured, magic items' tier 1-2 mods; same base,
  item level min(ilvl, 86)+ (cluster jewels by bracket 1/50/68/75/84, other jewels none), influence / fractured /
  synthesised switches (`TradeSetup.misc` -> misc_filters). Replaces the old fractured-only box ("Fractured · Price as
  base"). Magic items search their real base (`plain_base`, also `TradeSetup.base` for the "<base> only" label).
  21 Nov (2), after his feedback: Awakened-style tabs "This item" / "As a base <why>" at the top of the stats; the base
  tab swaps in the base search's ticks (your own search is kept for switching back) and shows "Searching for: Stygian
  Vise · item level 85+ · Fractured · +47 to maximum Energy Shield"; no auto search. Fractured / synthesised items get it
  even with a crafted mod or 20% quality (Awakened wouldn't; his fractured Woe Buckle / Entropy Grasp had crafts).
  Fractured mods only search as "fractured" in the base search (`query`: fractured_item switch on); on "This item"
  they search as the normal mod, so any item with that mod counts (he asked, 21 Nov).
  The base tab shows only the rows the base search uses (unknown mods hidden too); "This item" shows them all again.
  " — Unscalable Value" and the zero-width space before granted skills ("Grants Level 20 ​Aspect of the Spider")
  are cut off copied lines (both were "not searchable"). Preview hook:
  `window.previewCheck(check)` on preview.html; `BASE_SETUP=<sample name>` on basecheck prints that sample's setup.
  Live 21 Nov on his saved checks: velour boots 2015, magic dagger 121, magic burgonet 1947. Dev check:
  `cargo run -p filter-core --example basecheck -- <data dir>/trade_stats_poe1.json <data dir>/samples`.

- "Which stat to untick?" 21 Nov (he asked): after a search finds nothing, a button under the price box runs
  `trade_untick_one`: the search again without each ticked stat (and without "<base> only" / item level), one search
  request each, at most 8, stopping early if the trade site's limit is near; lists "Untick <stat> · N for sale", most first;
  click = untick + search. Preview: "Trade: nothing found" mode mocks it.
- Build gems 21 Nov: PoB lists 21/20 gems; level > 20 or quality > 20 is now searched as corrupted (`gem_copy`), no fake
  "Item Level: 1". Live: Lightning Tendrils of Eccentricity 21/20 uncorrupted 0, corrupted 13. (Confirmed in game.)
  Support gems get " Support" on the end (PoB's "Arcane Surge" = trade "Arcane Surge Support"; was "Unknown item base type").
  "Open on the trade site" now shows after every search, also when nothing is listed.
- Timeless jewels 21 Nov (next price-check extra, from Awakened's pseudo/timeless-jewel.ts): the seed line ("Denoted service of
  7000 dekhara in the akhara of Balbala", trade id explicit.pseudo_timeless_jewel_<conqueror>) is ticked and searched exactly
  (min = max); a row "Seed N under any conqueror (…)" (id `timeless_any:<ids>`, `StatIndex::timeless_family`) searches a
  count group needing one of them. −10%/−20% leave seeds alone. Buy from the build also searches the seed. Live with his
  Brutal Restraint 7000 Balbala: 2 listed; any conqueror: 5.
- Price trend 21 Nov (next price-check extra): tools/fetch_prices.py keeps poe.ninja's 7-day sparkline per item (`trend`: %
  change each day from a week ago, `change`: the week's total; exchange "sparkline", stash "sparkLine"). `prices::trend_of`
  (same item as price_of, not gems) -> `PriceCheck.trend` -> "This week ▲/▼ N%" line under the price box (`TrendLine`).
  Shows once the price job has run with the new script (GitHub Actions on push / hourly).
- Tiers menu 21 Nov (he asked): item pictures before every section (`SECTION_ICON` in Tiers.tsx: game icons by name, GGG's
  CDN art for flasks / gold / cards, "×3" / "×6" badges on stacks; else the section's first item). Transmutation and
  augmentation stacks are no longer listed. New group "Before maps" (`tiers::LEVELLING`): campaign currency (+ stacks),
  life / mana / hybrid / utility flasks (named "Small life flask"…), wand and weapon upgrades ("Step N"), first areas,
  Act 1 gear, R-G-B and 4-linked items, other magic items. Steps without item lists come from `section_at`, so every step
  shows (tick = show/hide, look editable); plain names in `levelling_tier_name`. R-G-B is commented out in his Very
  Strict filter, so it doesn't show there. Dev: `tierdump` example (`--json` > public/_tiers.json, git-ignored) feeds the
  app preview's Tiers page; preview-app now loads real icons from the running editor.
- Prefix / suffix limits 21 Nov: `trade_rules::affix_limits` reads implicits like the Cogwork Ring's "-1 Prefix Modifier
  allowed" / "+1 Suffix Modifier allowed" (jewels 2/2, other rares 3/3); open-slot rows and the "Prefixes · up to N on this
  item" headings use it (`TradeSetup.affix_max`). His Dragon Turn: 2/4, so 1 free prefix + 1 free suffix (was "2 free prefixes").
  His Entropy Grasp "none listed" was real: the 5 ticked stats together aren't for sale; without Aspect of the Spider 16.
  Dev tools: `BASE_SETUP=<sample>` on basecheck prints a sample's setup; `queryof` example turns a setup into its search.

- **Buy from your build** 21 Nov (he wants PoB's mods -> trade site in one click): gold "Buy" on each item / jewel in F6
  and My build. After two tries he showed PoEStash's build links and we copied that shape (`trade::buy_query`): exact
  base, rarity rare/magic, every mod the item has as "has this mod" with no numbers (crafted ones on the page but
  unticked), uniques by name (Watcher's Eye "while affected by" mods added), cluster passive counts exact. One search,
  opened in the browser, "N for sale" under the button. No totals, no count groups, no minimums (he found those jank).
  Matching fixes that help Ctrl+D too: armour/weapon mods use the site's "(Local)" stat first, numbers that are part
  of a stat's text ("for 4 seconds"), "-#"/"+#", "a Charge"/"# Charges", plurals, trailing " Skill", word-for-word
  stats (cluster notables), pick-one stats ("id|14" -> `stat_json` option), cluster category `jewel.cluster`, renamed
  uniques cut to the real name (`ItemTypes.uniques`). Eldritch implicits stay as PoB writes them (plain, like PoEStash).
  Live 21 Nov: gloves 1, helmet 1, belt 5, cluster 15; others 0 (PoB guide's ideal mod sets; untick on the page).
  Dev check: `POB_STAGE="Endgame" POB_BUY=<data dir>/trade_stats_poe1.json cargo run -p filter-core --example pobdump -- <pob.txt>`
  (add POB_BUY_DEBUG=1 to see each item's copy).
  27 Nov, released in 0.2.91 (he found uniques searched by name only, his KF Scion levelling build): a unique's Buy also asks for its
  anoint (PoB's "{crafted}Allocates X" is now written "(enchant)" in the game copy, `pob.rs`) and every mod that rolls
  (`unique_rolls` from `core/data/poe1_uniques.json`) at PoB's number ("reduced" = at most the negative). Only rolls
  that can land either side of zero are ticked (Timeclasp's -20 to 20% duration); the rest are on the page, unticked.
  Live: Timeclasp -18% 801 for sale, Fleetfoot Karui Ward 2. Status "available" matters: "online" found 0-30 (most
  3.30 sellers are instant buyout, not online).
  Later 27 Nov (he asked, tired of switching it by hand): Buy, Buy base and the Unique finder's trade links search
  "securable" = the site's "Instant Buyout" (Blackheart: 1908 vs 2491 with in-person). Price checks stay "available".

- Resistances like Awakened 21 Nov (he asked; read in its pseudo/index.ts): elemental total always ticked, chaos total ticked
  (left out when its only source is a crafted chaos mod), fire / cold / lightning totals unticked; on rares every
  resistance mod is folded into them (fire+chaos mods too). The "any resistance, chaos too" row is gone. Buy uses the
  elemental + chaos totals only.

- Price box design 2 (he picked it from five mockups, 20 Nov): with a stack, two tiles "YOUR N" (gold, big) and "EACH",
  both with orb icons; bulk items get "N <item> = 1 [divine]" under them (replaces the old "1 div ≈ …" line lower down).


## Still to check in game (keep this list current)
- [ ] (0.2.217) **Alt+R in PoE 2 saves a picture of the game for Claude (15 Dec; for the Expedition remnant reward prices he asked for, but his small keyboard has no Print Screen and Windows+Shift+S walks him with WASD):** PoE 2 had no Alt+R; now it grabs the whole game window and saves it with the text Windows read (`snap_game` in lib.rs) to `Documents\My Games\Path of Exile 2\ReaderSnapshots` (read-*.bmp/.txt, newest 15), logged in hotkeys.log. Next: read his remnant picture and build remnant reward prices (likely: recognise the reward list on screen, price each with poe.ninja incl. the new Verisium category). Check: Alt+R in PoE 2 adds a new picture there.
- [ ] (0.2.216) **PoE 2 family prices beside the price check (15 Dec; his Omen of Greater Exaltation showed only its own price, and PoE 1 already shows the family):** the "Goes with" panel beside the Ctrl+D window now works in PoE 2 (`related::family2`, command `related_items` now converts to chaos like the rest of the window; `RelatedItems.tsx` shows exalted in PoE 2). Families, dearest first, max 12 always including yours: all omens, abyssal bones, liquid emotions, soul cores, idols, essences, verisium, lineage gems, expedition flux; catalysts (not Breachstone/Splinter); runes split into Warding / Ancient / plain tiered runes (named ones with all runes); uncut gems by level; fragments only where names match (the Fates, Crisis Fragments, Reliquary Keys, Sevira's Signets, Origin pieces); currency only Lesser/Greater/Perfect of the same orb, the Orbs of Sacrifice and the Vaal Infusers. poe.ninja's live PoE 2 types checked 15 Dec: the 13 we fetch plus a new **Verisium** (24 items: alloys, starlit ores, crests), now added to `fetch_prices.py` (arrives with the next hourly price job). Test `poe2_families`. Check: Ctrl+D on an omen shows the other omens with pictures and prices beside it.
- [ ] (0.2.216) **Ctrl+D walked him again in a Ritual window (15 Dec):** the keyboard hook (0.2.203) only ate Ctrl+D while the focus watcher had the keys on, which lags a few hundred ms behind the game coming back in front, and Windows silently drops a hook that answers slowly once (e.g. while the game loads), after which every Ctrl+D leaks. Now (`key_hook.rs`) the hook also eats a hotkey whenever the game is in front at that moment, and is put back every 30 s and whenever the keys come on. If a hotkey still reaches the game, hotkeys.log says "the hook missed Ctrl+D" and the hook is put back at once: read hotkeys.log if he reports it again. Not testable without the game. Check: in a Ritual reward window, Ctrl+D several times quickly, also right after closing the price window; the character never moves.
- [ ] (0.2.215) **Tests page (15 Dec; he said "I forget, there's too many things we're trying" and wants a checkbox and notes per test "as evidence"):** Build and gear > Tests (`src/Tests.tsx`). Built-in tests in `src/testsList.ts` (group, title, why, steps, `fields` = columns written down per run, icon), plus "+ My own test". Each has a tick, a row per run, notes and a verdict, saved to `tests.json` in the data folder (`tests_app.rs` `tests_get`/`tests_save`, pretty JSON) so Claude can read the results: **read it before advising on the Assassin**. First tests: Eclipse vs Eclipse + Tacati's Ire (no Inner Rage), then + Inner Rage, poisons before Viper's Bite vs Necrotic after, Conceal at full Rage, map clear feel, PoB 2 update + Best gains first, tree planner. Add new tests there when asking him to try something. Check: the page shows, runs and notes stay after a restart.
- [ ] (0.2.214) **Best gains first (15 Dec; he asked for a priority list of "the biggest upgrades for the easiest", gear and tree, for what he has now; picked option E of `mockups/best-gains-first.html`; he suggested PoB's node power):** a panel on own builds (`src/BestGains.tsx`). He pastes his character's PoB code (PoB for PoE 2: import from account, Copy; saved as `Guide.charPob`, "Use as Your tree now" copies its tree into stage 1). "Work it out" (`measure`) makes changes: the route from his tree to the stage aimed at (this stage, or the next planned one from stage 1), with a respec first (take back + refill the first steps) and each step on top of the last; the planned gem links per skill (XML variant: supports swapped in the active SkillSet's group); and the 4 cheapest trade listings of each wishlist item PoB can put in a slot (`SLOT`: daggers, gloves, rings, amulet, Bristleboar, Ngamahu's). Coins, soul cores and anoints are listed as "not measured". Rust: `gains_app.rs` (`pob2_gains`, `pob2_found`, `gain_listings`: trade2 search sorted by price, fetch, `listing_text` now adds `{rune}` mods, price in divines from PoE 2 rates), `pob_worker::gains` with its own PoE 2 worker (`find_pob2`: uninstall entry "Path of Building Community (PoE2)", else D:\POB), worker.lua `gains` (addNodes/removeNodes, repSlotName/repItem, or a whole other XML, reloading the base after). List: "I have now" divines + free points and Damage / Toughness / Both; rows you can afford now biggest gain first, the rest best value first (gain / (div + points/10)). Tested: the worker on his PoE 2 PoB (node add/remove, items, XML variants answer); planning in the preview with GuyThatDies's lvl 75 build as a stand-in; layout with made-up numbers (preview mocks). **Blocker found:** his Path of Building for PoE 2 is 0.24.0 (8 Dec), which has no 1.0 tree (TreeData stops at 0_5) and doesn't know 1.0 bases like Ritual Dagger; 0.26.0 (14 Dec) has both. `gains` now says to update it when the tree folder is missing. Check: update PoB for PoE 2 (open it, accept the update), import your Assassin there, copy the code into Best gains first, Work it out. Do the numbers look right next to PoB itself?
- [ ] (0.2.214) **Our own build + tree planner in My build (15 Dec; he said following GuyThatDies is pointless now and asked for an easy way to plan the tree into My build; picked B + D from `mockups/my-build-own-and-tree-planner.html`):** My build > Build guides has "Make our build": a guide `source: "own"` (`src/ownGuide.ts`, url `own:rage-poison-assassin`) titled "Rage poison Assassin (ours)" with notes tagged by who said it (Blakeu / Spud the King / Uncovering / You), stages "Your tree now" (copy of the followed guide's last tree), "Rage setup" (Blakeu's gem links) and "Endgame" (no tree yet). Own guides are never checked on Mobalytics (guideWatch, MyBuild refresh skip them); "Rename stage" and "+ Stage". **Planner** (`src/TreePlanner.tsx`, logic `src/ownTree.ts`): "Edit tree" on the tree; click a passive = shortest way from your tree (white dashed preview + "take it, N points" in the tip), click a taken one = it and everything cut off from the class start go; Add to Shared / Weapon set I / II; points + "new" + "to take back" vs the stage before; Undo; Start from: blank, the stage before, any saved guide's stage, or a pasted PoB code (`treeFromPob`: open Spec nodes, WeaponSet1/2, AttributeOverride; round-trip tested with guidePob). **Route** (`RoutePanel`, replaces "Notables in order" on own guides): take back first, then each notable in your click order with the points on the way, ticked off (stored in `done` as `route:<stage>:<id>`), "Next:" at the top. Tested in the preview (create, edit, save, route). Not yet tried with a real poe.ninja PoB export. Check: My build → Make our build → Rage setup → Edit tree, click Fast Acting Toxins (about 14 points away), Save; the route says what to take next. Paste Blakeu's PoB code (poe.ninja) into Endgame → Start from.
- [ ] (0.2.212; 15 Dec research update in 0.2.213) **PoE 2 wishlist "Rage poison Assassin" (14 Dec, updated 15 Dec with ladder/patch research: Corrosion, set 2 Ethereal Knives, Engulf/Pustule dagger mods, Bristleboar untested):** built-in list (`RAGE_ASSASSIN` in wishlistGuides.ts, appears by itself in PoE 2). Viper Strike + Inner Rage, Viper's Bite + Tacati's Ire (2% faster poison per Rage); drop Eclipse/Shade nodes, keep Shroud + Conceal; no Lethal Venom. Phases: gems/tree, cheap Rage gear (Rage coins ~1c, Bristleboar ~1 alch, Ngamahu's Chosen), damage gear (300 pDPS daggers, Soul Core of Tacati, flat phys gloves/rings, +melee amulet), min-max (12%+ faster coins, Tzamoto's Ferocity core, Grace of the Ancestors anoint). From Blakeu_Assa (poe.ninja), Spud the King, Uncovering and poe2db; live prices 14 Dec. Not checked in PoB. Check: Wishlist in PoE 2 → the list shows, Buy buttons open trade2 with the right search.
- [ ] (0.2.211) **Chance bases: going rate vs what the dear ones ask (14 Dec):** "the bases for mageblood and headhunter to chance are way more". Checked live (Conquerors of Wraeclast, white only, instant buyout): over 10,000 white Heavy and Utility Belts listed each; the cheapest sell at 1-2 alch, but about 5,800 ask 1 ex or more, about 3,000 (Heavy) / 1,500 (Utility) ask 10 ex or more, and 268 / 186 ask a divine or more (up to mirrors). The dear ones look the same as the cheap ones (item level 51-73, 1-2 charm slots, not corrupted, nothing else), so the going rate really is 1-2 alch; poe2db shows no item level rule for Orb of Chance, and Headhunter/Mageblood roll 1-3 charm slots of their own. The "Orb of Chance could make it" box now says both: the going rate ("what you can sell it for") and how many ask a divine or more and why (`trade_dear_count`, one extra search, only when the box shows). Check: Ctrl+D on a white Heavy Belt.
- [ ] (0.2.210) **White items search white only (14 Dec):** "you're searching for magic heavy belts … normal rarity are worth a lot because they can be chanced". The price search asked for "Not unique" (any rarity but unique), so a white Heavy Belt was priced from magic ones. Now every item searches its own rarity (`trade::query`): Normal only / Magic only / Rare only (a rare is no longer priced from magic ones either), also for PoE 2 classes we have no category for. Checked live: white Heavy Belt (1+ charm slot) and white Utility Belt (2 charm slots) return only white belts, and they sell for 1-2 alch (over 10,000 listed each), so the plain base is still cheap. Check: Ctrl+D on a white belt shows the "Normal only" chip and its listings are white.
- [ ] (0.2.209) **Price window money, his pick B (14 Dec):** "the conversion of all the different currencies looks a little bit messy … out of line … a little bit small". The price now shows as tiles: what it's listed at (gold), the same in exalted (PoE 1: chaos) and in divines; today's rates ("1 div = 79 ex", "1 chaos = 4.3 ex") sit in their own blue "Today's rates" strip. Every currency has its picture, header and rows (Orb of Alchemy, Chance, Regal…: `CURRENCY_NAME` in icons.tsx), and each listing row shows "= 0.81 [ex]" lined up. Mock-ups in mockups/price-header-a/b/c.png. Preview: preview.html?poe2 shows PoE 2 money and pictures. Check: Ctrl+D on a PoE 2 item priced in alch or chance.
- [ ] (0.2.208) **Price check on Prospero's Coins (PoE 2 1.0, 14 Dec):** Ctrl+D on a coin said "Trade site error … filters must be an object" and "No trade price". The coin's name is its base plus its suffix's name ("Prospero's Coin - Weapon Mastery: Malice"); the trade site only knows the base "Prospero's Coin" (it answered "Unknown item base type"). Now the base is cut at " - " (`trade::plain_base`), and `ItemTypes::fix_query` also finds a known base with words after it. Checked live: both his coins (Malice, Whoever Pays Best) search fine with their two mods ticked. Check: Ctrl+D on a coin shows "Base: Prospero's Coin" and a price. **Still failed in 0.2.207** ("belt works now, coins dont?"): `trade_api::for_game` (PoE 2's rewrite of weapon/armour filters) indexed `q["query"]["filters"]`, which adds `"filters": null` when a search has none, and only coins' searches have none (an unidentified coin worked: it has the "unidentified" filter). The site refuses null with "filters must be an object" (reproduced live). Fixed with `get_mut` (not released yet); both his identified coins (Malice, Incessant Cacophony) search fine live.
- [ ] (0.2.207) **Charm slots on PoE 2 belts (14 Dec):** his Utility Belt's "Has 2 Charm Slots" showed under Not searchable (the copy says "Slots", the trade site "Has # Charm Slot"). Now `StatIndex::find` also tries the line without its last "s", and charm slots are ticked with at least your number (`trade::setup`). Checked live: Utility Belt with 2+ charm slots finds only 2-slot belts. Check: Ctrl+D on a belt shows "Has 2 Charm Slots" ticked at 2.
- [ ] (0.2.181) **Newest league everywhere (11 Dec, PoE 2 1.0):** at launch poe.ninja dropped Runes of Aldur before adding Conquerors of Wraeclast, so PoE 2 "Automatic" fell to Standard and Ctrl+D searched Standard trade. Now trade searches, stash and wishlists use the game's own trade site's newest league (`league_app::refresh_current`, `current_leagues.json`, `trade_league_of`; prices still from poe.ninja, Settings > League says when they lag). A new league lets go of a league picked by hand. The price job (`fetch_prices.py current_first`) puts that league first once poe.ninja lists it. Wishlists and builds from an older league hide behind "Old leagues (n)" (`SavedList.league`, `SavedPob.league`; PoE 2 builds saved before 1.0 count as old). Check: Settings > League says Automatic (Conquerors of Wraeclast); Ctrl+D in PoE 2 opens Conquerors trade; Wishlist and My build in PoE 2 show Old leagues.
- [ ] (0.2.181) **PoE 2 levelling route for 1.0:** rebuilt from Exile UI's 10 Dec route (Acts 1-4, interludes gone). Acts 5-6 aren't routed by anyone yet: redo with `node tools/build_levelling_poe2.mjs "<guide 2.json>" "<areas 2.json>"` once Exile UI adds them. F8 also gets a "Speed tips" box per zone, Acts 1-2 from his two Mobalytics act guides, Acts 3-4 from his YouTube "I Won Exilecon. Here's How To Speedrun Campaign" (Apr 2026, read through YouTube's transcript panel in the built-in browser): 65 zones, 93 tips, our own words, each links its source; Acts 5-6 when he covers them (GuyThatDies, `src/zoneTips.json`, `ZoneTips.tsx`, `LevelView.zone_id`). Check: F8 follows you through Act 1 and shows tips in zones that have them.
- [ ] **His launch build:** GuyThatDies "[1.0] The ULTIMATE Shadow Leveling Build" (Assassin, poison daggers; mobalytics.gg/poe-2/builds/shadow-daggers-league-starter, updated 11 Dec 09:38 UTC): read fine from here (3 stages to 65, 30 rewards). Add it on My build > Build guides (paste the link, Add guide).
- [ ] (not released yet) **Switching PoE 1 <-> PoE 2 no longer opens the split timer** (11 Dec: it popped up by itself each switch and had to be closed). Cause: the switch swaps the timer's saved times to the other game's, and the log reader, still "caught up", re-read the log from that store's spot and took old characters for a new run. Now a switch restarts the reader quietly (`splits_app` GEN). Check: switch games at the top a few times; the timer stays shut.
- [ ] (0.2.178) **Mobalytics opens on your guide:** after adding a guide in My build, Web tools > Mobalytics opens on it (and "Your guide" goes back to it); in PoE 1 its start page is the PoE 1 builds, not PoE 2.
- [ ] (0.2.179) **Build guides look clearer:** My build > Build guides. Each gear slot is its own line with its picture and what to look for as numbered tags (1 = most wanted); gems show their pictures with supports beside them (press Update once so supports get pictures); "Where to get them" and "How to play" are split under place names, combos (Shroud > Ethereal Knives > Viper Strike) shown as gems in order. Hover a gear picture for its stats.
- [ ] (0.2.180) **Guide tree into Solved Exile:** on a guide stage's Passive tree press Open in Solved Exile, then Go to Solved Exile, and follow the note (build name top left > Import > Paste a build > Ctrl+V > Import as new build). The build opens as the guide's class with each stage as its own tree.
- [ ] **Whole guide build into Solved Exile:** Open in Solved Exile on a guide stage, paste as before. The build should come with gear (both daggers too) and gems for every stage, Viper Strike as the main skill, and the loadout button next to the level switching stages. Compare your own gear against it there.
- [ ] **Price check on a new league:** in PoE 2 1.0's first hours, Ctrl+D on an item (e.g. a unique ring): instead of "None listed", it shows sellers, with a note that no one sells it by instant buyout yet.
- [ ] **Guide tree after switching stages:** My build, Shadow guide: click through all four stages and back. The tree and Notables panels keep their size (before, they shrank to two empty bars). Level 52-65 shows a note that GuyThatDies hasn't added that tree yet, with Level 14-51's tree.
- [ ] **Hover a passive on the guide tree:** My build, Passive tree panel: hold the mouse over any passive. A box like Solved Exile's shows its name, kind and stats, plus what the guide says (take it Nth, weapon set, new this stage). Before, nothing showed inside the panels.
- [ ] **Editor window keeps its size after a restart:** with the editor maximised, restart it (tray > Restart editor, or an update) while the game is in front, and once while it's closed to the tray. Opening it from the taskbar or the tray, it should come back maximised on the same screen (before, only a restart while you were using it did; otherwise it came back at its smaller size).
- [ ] **Your guide in F6:** in PoE 2 (no Path of Building link, Mobalytics guide added), press F6 in game: the window shows your guide (stages, tree, notables, gems, gear) instead of "No build yet". Its Craft / Open My build buttons now close F6 so the editor isn't hidden behind it.
- [ ] **Home and F7 as panels:** Home's cards (filter, recent changes, price tiers, safety net, build, atlas, crafting, in-game keys) and the F7 atlas window (tree, steps, notables and choices, notes, all at once) can be dragged by their title and sized by their edges, like My build; Reset layout puts them back. Each remembers its own layout.
- [x] (confirmed 12 Dec, "F6 works") **Hide panels, F6 in-game layout:** every panel has a "–" to hide it; hidden ones show as "+ name" buttons in the bar to bring back. F6 keeps its own layout, separate from My build, and starts with only the tree, notables, gems and gear. Plan (12 Dec, agreed): pages shown in game = the same page with its own in-game layout; next F7 and Stash searches, then check keys and speed while playing.
- [ ] **Price window shows what sellers really ask (13 Dec; PoE 2 Font of Power: the cheapest sellers asked 1 chaos, the window said "2 ex"):** when the typical seller asks in another currency than the one prices show in, the big price is theirs ("1 chaos", "1 alch") with "= 4.3 ex = 0.05 div" beside it; PoE 2 adds today's rates under it (1 div = 79 ex · 1 chaos = 4.3 ex, from poe.ninja). `PriceHero` in TradeWindow.tsx. Check: Ctrl+D a PoE 2 item whose cheap listings are in chaos.
- [ ] **Gold page made simple (13 Dec; he found "Stackxl1lvl, Stack2lvl, 500, 100, 250, 400…" a mess):** Tiers > Gold now has headings In maps (Huge / Large / Medium piles) · While levelling (Large piles, early/late campaign; Medium piles, start/mid/late campaign) · All other gold (Small piles), a note on why campaign rows take smaller piles, and one look per size: restyling or pasting onto Large piles also restyles the campaign Large rows (`styleTier`, `GOLD_SIZE` in Tiers.tsx; names in `gold_name`, tiers.rs). Check: restyle Medium piles → the three campaign Medium rows change too.
- [ ] **What an Orb of Chance could make (13 Dec; he Ctrl+D'd a white Utility Belt at 1 alch and asked about Mageblood):** a plain white base now lists the uniques on that base with pictures and poe.ninja prices ("Orb of Chance could make it one of 3 uniques"), only when one is worth half a divine or more, in ex/div in PoE 2. On PoE 2 data Mageblood is on Utility Belt (~127 div), Headhunter on Heavy Belt. `BaseUniques chance`, TradeWindow.tsx. Check: Ctrl+D a white Utility Belt (PoE 2) or Leather Belt (PoE 1).
- [ ] **Gold edits no longer break the filter (13 Dec; he changed how gold looks and PoE 2 said "Line 5: … No item classes found exactly matching \"Gold\""):** edits wrote `Class == "Gold"`, a class the game hasn't got. New edits name gold by BaseType only (`quick_rule`), and older saved ones are written without it (`game_safe` in rules.rs); his "Mid-Game PoE 2" had one and is fixed by the rebuild on start. Check: F2 on gold > change its look > F4 in PoE 2: no error, gold shows in the new look.
- [ ] **Move "Red maps - d2 sounds" onto NeverSink, keeping the Diablo 2 sounds (13 Dec; it was built on a FilterBlade file from May, v0.52, so it never updated):** Filters page > that filter > Built on > Semi-strict. The note should say "Kept 87 sounds from your old file" and list 18 that had no place (rune/core sounds: NeverSink 1.0 merged runes and cores into one Sockets list; a few tiers he removed). In PoE 2 press F4: a Mirror still plays the Shaper voice, a Divine/Chaos tier its D2 sound. `carry::sounds` (core/src/carry.rs), called from `set_base` when a filter moves from its own file to NeverSink. Colours become NeverSink 1.0's.
- **NeverSink updates now notice any change** (13 Dec), not only a new VERSION line: `download_neversink` compares the whole file.
- [x] **Hotkeys no longer leak to the game (Ctrl+D walking right):** **Confirmed in game 13 Dec (0.2.203): "ctrl+d works now".** PoE 2 reads the keyboard itself (raw input), so with WASD the D of Ctrl+D moved him and closed reward windows (13 Dec). `key_hook.rs`: a low-level keyboard hook eats a registered hotkey's key while the keys are on (game in front) and runs `fire_hotkey` itself; injected keys (our own Ctrl+C) are left alone; letters, digits and F-keys only. If the hook can't start, the plugin's hotkeys work as before. Check: Ctrl+D on a reward window item prices it without walking; F-key windows still open.
- [ ] **Which weapon set each skill goes on:** the guide's Gems panel tags each skill I (red) or II (green), as on the tree, or "both sets". Mobalytics marks it per gem (`weaponSet` "set1"/"set2"), but GuyThatDies marked it only in his Level stages, not his "End of Act" ones, so an unmarked skill takes the set from the nearest stage that marks the same skill (shown with a *). Matches his written note (Viper Strike, Blade of Night, Pestilent Volley on set 1; Ethereal Knives on set 2). `gemSets` in GuideParts.tsx.
- [ ] **PoE 2 weapon DPS and searches:** a PoE 2 weapon with physical and elemental damage shows Physical, Elemental and Total DPS (PoE 2 writes "Lightning Damage: 1-47", one line per element; `props` in trade_rules.rs now reads them). Total is ticked unless one kind is two-thirds of it. PoE 2 searches with DPS or armour ticked no longer fail: its trade site wants `equipment_filters` ("Unknown filter group: weapon_filters" before), renamed in `trade_api::for_game` and `poe2Filters` (wishlistGuides.ts). Tested live: dagger search with dps/pdps/edps found 4,787.
- [ ] **Weapon sets made clearer:** each set notable in the list says "Take on weapon set I/II" and names the small passives of the same set joined to it; set smalls joined to no notable are listed after ("Also on weapon set II: Impale Magnitude (beside Lasting Anguish)"). Buttons above the tree, Everything / Weapon set I / Weapon set II, fade the rest and name every passive of that set. Checked against Mobalytics' own counter (12 Dec: he thought one small wasn't set I; it was). Travel nodes no longer tagged as set I/II: Mobalytics also lists main-tree travel nodes in its set lists (Guy's End of Act 2 on: 51741, 31288, 64667, 12237), so `cleanSets` (mobaGuide.ts) drops any node that's in the main tree.
- [ ] **Panels keep their layout after a restart:** Home and F6 came back as one thin column each restart (the editor starts minimised, so the narrow layout got copied into the wide one). Fixed 12 Dec; squashed saved layouts repair themselves.
- [ ] **F10 resizable:** drag its edges or corner; Saved and Make a search each remember their own size. Make a search is tighter and its search bar sits flush at the bottom.
- [ ] **F10 Make a search:** the F10 window has two tabs. Saved is the old quick list. Make a search is the whole Stash searches page from the editor (PoE 1 or 2, whichever you play); the window grows for it and shrinks back. Check typing in its boxes doesn't go to the game, Put in game works, and it stays on screen.
- [ ] **What the writer changed:** when the guide check finds a change, the changed stage tabs get a gold "changed" tag, and that stage opens with a box listing exactly what changed (gems added or taken out, supports, gear per slot, tree points and new notables, new lines in the notes). "Got it" clears it for that stage. Also in F6.
- [ ] **Guide panels:** My build on your 2560x1440 screen: the tree, notables, gems and gear fill the first screen. Drag a panel by its title somewhere else and drag its corner to resize it; switch tabs and come back, it stays. Reset layout puts it back. On the upright screen it's two columns. The guide's daggers show under Gear.
- [ ] **Clearer guide tree:** the tree shows the game's own node pictures when you zoom in, your path in thick gold (new this stage green), S/D/I letters on attribute passives, order numbers, and notable names. Click a notable in "Notables in order": the tree flies to it.
- [ ] **Guide updates by itself:** while GuyThatDies edits his guide, leave Lodestone open. Within about 3 minutes of him saving, My build should say "The writer updated the guide" and what changed, and the stage shows the new gems/tree. "Check for changes" does it straight away. Browsing Mobalytics in Web tools at the same time shouldn't jump pages.
- [ ] **1.0 item types in old filters:** start the updated editor; within ~15 s it rebuilds your filters. In game, load "Red maps - d2 sounds": it should load without an error (it used the old "Socketable" type, now "Augment").
- [ ] **Shadow and Duelist presets:** Presets in PoE 2: "Start from your class" now has Shadow (daggers, traps; evasion) and Duelist (swords, targes; armour/evasion).
- [ ] **One-click Solved Exile:** Send to Solved Exile on the tree: Solved Exile opens with a note saying the build is copied and where to paste it.
- [ ] **Tree pop-out:** press Pop out on the guide's tree. A separate window opens with the tree; move it to your second screen and pick stages there or in My build (both follow each other). Close and reopen: it comes back where you left it.
- [ ] (0.2.180) **Guide passive tree:** My build > Build guides, Shadow guide: each stage shows the passive tree with your guide's points (new ones green), numbered notables in the order to take them, and the Assassin picks in order. Hover a passive: attribute passives say which attribute to pick. Re-add the guide first (Add guide) so it picks up the tree.
- [ ] (0.2.177) **Build guides from Mobalytics:** My build > Build guides: paste https://mobalytics.gg/poe-2/builds/shadow-daggers-league-starter and press Add guide. It should show 3 stages ("you're here" on yours), the vendor search (Put in game), what to look for, gems and where to get them, and 30 quest rewards to tick. If it says the page didn't load: Web tools > Mobalytics, tick the human check if there is one, press "Add this guide to My build". In game, F8 shows the guide's search and "Here:" lines in zones the guide names (e.g. Clearfell).
- [ ] (0.2.179) **Trade site: "Sign in with your saved login":** on the trade site's sign-in page a note offers it; it opens Lodestone's own pathofexile.com sign-in (fills in your password), then the trade site opens signed in. (In 0.2.178 his password didn't fill in on the trade page, so he couldn't sign in.)
- [ ] (0.2.178) **Trade site inside Lodestone:** Web tools > Trade site. (1) It's the real trade site at full size, and you're signed in (if not, sign in on the page once: it should offer to save the password, it stays signed in, and after signing in it comes back to the trade page for your game); (2) if a "Just a moment" check shows, tick it; (3) switch PoE 1 / PoE 2 at the top: the page switches between the two trade sites; (4) Extensions: paste the Chrome Web Store link of a trade extension (e.g. POE2 TradeUX, if you find its link) and press Add: the trade page reloads with it working; switch it off and remove it again.
- [ ] (0.2.178) **Solved Exile inside Lodestone:** sidebar Web tools > Solved Exile. (1) The site fills the page and looks like it does in Chrome; (2) sign in (Path of Exile, Google, Twitch or Discord): the sign-in window opens and you end up signed in; (3) restart the editor: still signed in; (4) move and resize the editor, open another page and come back: the site stays in place and where you left it; (5) Back, Reload, Open in browser work.
- [ ] (after 1.0) **Fresh PoE 2 filter:** Filters > New filter > Path of Exile 2 > NeverSink's latest filter, Regular > name e.g. "PoE2 1.0" > Create; in PoE 2 press F4 (or Options > Game > Item filter: "PoE2 1.0"). Once NeverSink publishes his 1.0 filter, the editor's note says it updated; check the file's version is 1.x (Filters page).
- [ ] (0.2.182) **Presets: build once:** Presets page (PoE 2 switch on), click your class (e.g. Ranger): bows and quivers light up with pictures; switch Endgame on; on "On the ground" click the bow and change its colour, Save, F4. In the campaign your bows stand out in that look; in a waystone map (area 65+) rare bows still stand out and the levelling hides are gone. Same in PoE 1 with Claw & Dagger.
- [ ] (0.2.181) **Safety net for items hidden by name:** Settings > League and prices > "Safety net for things you hid" shows the limit (20 chaos). To see it work: set it to 0.1, wait a minute: a bar at the top should say e.g. "Orb of Augmentation in Mid-Game: a stack of 7 is worth about 2c", with Keep showing / Hide it again; press Hide it again on each, then set the limit back to 20. Also: the bar stays after closing and reopening the editor; "Why did it come back?" explains it and lists the other items in the same tier; "Go to your edit" opens My edits on it. After NeverSink's next update, any item he moved up that you'd hidden by name shows in the same bar.
- [ ] (0.2.176) **PoE 2 stash searches:** switch the title bar to PoE 2, Endgame > Stash searches. In PoE 2 with your stash open, "Put in game" for: (1) Waystones: tick a mod you hate and set Tier at least 15, only tier 15-16 stones without it stay lit; (2) Waystones: Item rarity at least 50 lights only stones showing Item Rarity +50% or more; (3) Gear: "+X to maximum Life" lights life items but not minion life ones; (4) Tablets: pick Breach Tablet and a Breach bonus; (5) Relics: "X% increased maximum Honour"; (6) My prices: at most 5 exalted lights your cheap priced items. If something lights nothing, tell Claude which one.
- [ ] (PoE 2 styles, 11 Dec) **Nebula and Sunprism:** Themes page (PoE 2 filter): pick "NeverSink: Nebula (PoE 2)", the cards should look like NeverSink's Nebula pictures (pink and blue, some labels bigger). Save, reload the filter in game and check a few drops. Same for Sunprism. If you used one of NeverSink's older PoE 2 styles before, its sizes now match his too.
- [ ] (PoE 2 split timer, 11 Dec) **Act timer in PoE 2:** with the app in PoE 2, start a new character: Alt+T shows a run from level 2 with Acts 1-6, each act's time filling in as you reach the next act. If it stops after act 4, tell me (1.0's new acts may have other area names).
- [ ] (PoE 2 challenges, 11 Dec) **Challenges page in PoE 2:** Endgame > Challenges. Before the list is out it lists the rewards (Lordsworn pieces at 2/4/6/8, a Totem piece each challenge). Once the list is out (and on main), within an hour it shows every challenge with its steps; tick what you've done and the count and "Next reward" follow.
- [ ] (Waystone tiers, 11 Dec) **Waystone tiers in PoE 2:** Loot filter > Tiers > Waystone tiers (top of the list). Set "Show waystones from tier 5", press F4 in game: tier 1–4 waystones on the ground are hidden, 5+ show. Untick "Upgrade borders": the red border on higher-tier waystones goes. The Tiers list has no "Threads" entry in PoE 2.
- [ ] (0.2.175) **Stash searches page:** Endgame > Stash searches. In game with your stash open, try each kind's "Put in game": (1) Gear: 6-link or R-G-B lights the right items; (2) Flasks: pick "Increased Recovery rate" and "Increased Armour during Effect" in your flask tab; (3) **Chaos recipe**: the slot picks use the "Item Class" line; if picking Helmets lights nothing, tell me (the game may not search that line); (4) Worth money: Divination cards worth 50+ chaos in your card tab; (5) My prices: a priced item lights up; (6) Save to F10 puts it in the Searches window. Map mods page: each mod shows its character cost.
- [x] (0.2.160, 10 Dec: "it looks to work") **Challenges page reads your progress:** (count was 15, should be 18: fixed in 0.2.161, check it says 18/40 after the next read) Endgame > Challenges > "Read my progress from pathofexile.com". If a window with a human check pops up, tick it. After a few seconds it should say "Read N challenges" and the Done count should match the game (press H in game, or the website). If it's wrong or finds nothing, tell Claude (it saved what it saw).
- [ ] (0.2.173) **Originator + a kind of map together:** Endgame > Maps: tick "Originator maps only" AND pick Elder guardian (or Conqueror) in Kind of map, then "Find maps like this on trade": only Originator Elder guardian maps. Shaper guardian or Nightmare + Originator shows a warning (none exist).
- [ ] (0.2.172) **"Last map for …" warning:** when a challenge (or a Thread type's 10 maps) is one map from done, an orange "🏁 Last map for …" box shows at the top of the Challenges page and the tracker BEFORE you run it, with what you can drop after it. Next one to watch for: Grand Goal's Threads step near 150, Atlas Adventure near 25,000.
- [ ] (0.2.174) **Editor stays on your other screen after an update (2nd try):** 0.2.171 wasn't enough (10 Dec: after 0.2.173 it still opened on the main screen). Put the editor on the other screen (maximised or not), take the next update: it should open there, maximised if it was.
- [ ] (0.2.171) **Editor stays where you put it after an update:** put the editor on the other screen, wait a second, then take the NEXT update after this one (this update itself still opens in the old spot, as the old version installs it): it opens back on the other screen.
- [ ] (0.2.170) **Which Threads, clearer:** Challenges > Which Threads: each type says "Just the Threads" (put 8 in, kill the boss, no need to do the mechanic) or "Do the mechanic" (Atlas Authorities), and with Tangled Threads done a 3rd "Any one type" slot shows for Grand Goal (24 Threads in Best runs, Grand Goal +3 a map).
- [ ] (0.2.168) **Buy Nightmare maps:** Endgame > Maps > Kind of map: Nightmare, then "Find maps like this on trade": only Nightmare maps show (the tier box greys out: they have no tier on trade). (10 Dec: he sees Nightmare in the drop-down; search not tried yet.)
- [ ] (0.2.167) **Buy maps with a pasted search:** Endgame > Maps > Paste your own, paste a guide's map search with a minimum in it (e.g. Atlas drops 80%), then "Find maps like this on trade": the note under the button lists what it read, and the maps found have none of its mods and at least that much.
- [ ] (0.2.167) **PoE 2 Challenges page:** switch to PoE 2: Endgame > Challenges says the Conquerors of Wraeclast list isn't out yet and when the league starts. After launch, once Claude adds the list, the page fills in by itself within an hour (no update).
- [ ] (0.2.166) **Which Threads to run:** the setup box's "Which Threads" lists the 3 Thread types to put in (closest to finishing a challenge first, e.g. Blight for Atlas Authorities 23/30) and why; Best runs and the tracker use the same 3. He asked 10 Dec: "which threads we still need to run ... run as many threads as we can, but at the same time run those specific ones". Code: `thread_picks` (only an any-N challenge's closest N-have+1 steps count, so a type far from finishing doesn't win), `plan` uses its picks for the 3 slots.
- [ ] (0.2.165) **After-map lines are clearer:** each line has a green +gain tag, old → new number, a 🏁 finish number, and a bar (grey = before, green = this map, gold when done). He asked 10 Dec: "more apparent that we've moved from the white number to the green number and that the 1,000 threads is the finish point".
- [ ] (0.2.164) **Your map setup now + Viron's guide:** the Challenges page shows what to keep and what you can drop (Maven is droppable now; Fates only on Omens maps). Best runs now use 24 Threads in 3 slots. Each challenge has "Viron's guide" tips; ★ marks his easiest picks.
- [ ] (0.2.163) **Progress updates by itself after each map:** finish a map, wait ~30 s: the Challenges page and the tracker show "After <map>" with what moved (Done! in gold), and "Didn't count" if a Ctrl+D'd map missed something. Nothing should pop up or take focus in game. If it says it couldn't update, press Read once.
- [ ] (0.2.161) **Best runs say what each needs:** each challenge under a run shows "How:" steps (reworded 10 Dec after 0.2.161: he found "+8 / threads in map device" confusing; now e.g. "Fill all 8 Thread slots in the map device: every Thread is +1", "Get the map to 100% Atlas Drops or more"; 0.2.162), now → after numbers, and "The game's wording" (press Read my progress once first). After a run, Read again: the numbers should have moved.
- [ ] (0.2.160) **Best runs make sense:** the top runs on the Challenges page match what you'd do (map, Thread type, Fate, Maven). Tick a challenge done by hand and it drops out of the runs.
- [ ] (0.2.160) **Challenge tracker over the game:** Game windows > Challenge tracker > Show (or set a key in Settings > Hotkeys). Ctrl+D a map, open it: the tracker's "this map" lists what it counts for.
- [x] (0.2.160, 10 Dec: works, but he wants it optional, now off by default: Settings > Price check) **Ctrl+D on a map** shows a green "Counts for N challenges" box under the map mods.
- [ ] (0.2.159) Map mods > Paste your own: tick "Also add my minimums", set Atlas drops 80 below, Copy, paste in the map stash: the guide's search plus your 80% both apply. Untick: only the guide's.
- [ ] (0.2.159) Map mods > What you want in a map: tick "Originator maps only", Copy, paste in the map stash: only 8-mod originator maps light up.
- [ ] (0.2.158) Map mods > What you want in a map: type Atlas drops 80 (and/or Monster pack size, Item rarity), Copy, paste in the map stash search: only maps with at least that much light up.
- [ ] (0.2.154) **Price window doesn't steal the game's focus** (7 Dec: after Ctrl+D, other keys and clicks only closed the window, and Ctrl+click to stash took two clicks; Awakened PoE Trade does the same): the Ctrl+D window now opens without taking the keyboard (`show_trade_quietly`). A click anywhere outside it closes it and still reaches the game (so one Ctrl+click stashes the item), Escape closes it, Ctrl+D on the next item just replaces it. Click into the window to change the search and it works as before (closes when you click back in the game). Check: Ctrl+D, then Ctrl+click the item into the stash in one click; Ctrl+D one item then another; typing in the window still works.
- [x] (Confirmed 7 Dec: "Fixed now".) (0.2.154) **PoE 2: item tooltip no longer stays pinned after Ctrl+D** (7 Dec: the hover box stayed on screen with a pin icon, PoE 2 only; Exiled Exchange 2 had the same bug). `send_copy` now lets go of Ctrl/Alt 15 ms after tapping C, like EE2 (the game was missing the instant release). If it still pins: try plain Ctrl+C without Alt in PoE 2.
- [ ] (0.2.154) **Filters page shows only the chosen game's filters** (7 Dec: PoE 1 filters showed with PoE 2 picked). Check: PoE 2 on top shows only PoE 2 filters, PoE 1 only PoE 1.
- [ ] (0.2.155) **PoE 2 filters load again after the Runes of Aldur renames** (7 Dec: "line 692: no base types found matching Expert Altar Robe"; his "Red maps - D2 sounds" is built on a FilterBlade file from 18 Nov). PoE 2 builds now leave out item names the newest NeverSink PoE 2 filter doesn't have (Expert/Advanced bases, Precursor Tablets, Distilled emotions, old Omens), outside the editor's own section; a block left empty is commented out. Check: load "Red maps - d2 sounds" in PoE 2 (F4 / Options), no error. Longer term he may want a fresh FilterBlade export.
- [ ] (0.2.154) **Ctrl+D in PoE 2 after a restart** (7 Dec: "ctrl+d moves me, cant price check" with the test copy): if taking the hotkeys failed when the game came to the front, the focus watcher counted it as done and the keys stayed off until he left the game window. Now it lets go and tries again every 2 s, and writes `hotkeys.log` in the data folder (when keys went on, and why one failed: read it if a key stops working).
- [ ] (0.2.154) **PoE 2 prices in exalted** (7 Dec, he picked mock-up A): in PoE 2, Ctrl+D, Stash worth (tiles, graph, "By tab", Worth selling), the earnings overlay and Sell in bulk show exalted under a divine and divines above it, not tiny chaos ("0.13c"). PoE 1 unchanged. Ctrl+D bulk items ask the exchange "pay in exalted / divine" in PoE 2. Money is still counted in chaos inside; `money_unit` (lib.rs) + `src/money.tsx` (`useSmall`, `SmallPrice`, `MoneyShort`, `moneyText`) turn it into exalted for showing. Sellers' own prices (listings, bulk offers) show in the currency they ask (`Price real`). Not changed: Price alerts, Map tracker loot, Home, Atlas/farm pages (PoE 1 only anyway). Wishlist was already in divines.
- [ ] (0.2.155) **PoE 2 Stash worth: "your items for sale" (7 Dec, after poe2stash):** switch to PoE 2, Stash worth → **Read my listings**. It reads what your account has up for sale on the PoE 2 trade site (no login needed, just your account name; unpriced and private tabs can't be seen) and shows poe.ninja's price next to yours, with "maybe too cheap" (under 70%) and "maybe too dear" (over 150%). Checked from here on 7 Dec: all **199** of his listings read in 9 searches (the trade site gives 100 a search, so it pages up by price; his 156 items at "~price 15 exalted" are read split by rarity and kind). Takes about a minute; Ctrl+D still goes first. Check: the count matches the trade site, names/tabs look right, the poe.ninja column makes sense for uniques and currency (rares show "no price"). Code: `poe2_listed.rs`, `Poe2Listed.tsx`.
- [ ] (0.2.154) **Money tools in both games (7 Dec check):** first **log in again** (Stash worth → "Log in again": the saved pathofexile.com login had run out on 7 Dec, so no stash scan could work). Then: (1) Settings → League and prices shows a **PoE 2** row even with no PoE 2 filter; it should say **Runes of Aldur** (the price job's "Automatic" took poe.ninja's first league, Forbidden Rites, until `current_first` in `tools/fetch_prices.py` went live on main; pick Runes of Aldur by hand there if it still says Forbidden Rites). (2) **PoE 2 stash can't be read** (checked 7 Dec, logged in: get-stash-items realm=poe2 answers 400 "Invalid query", get-characters lists only PoE 1 characters), so in PoE 2 Stash worth and Sell in bulk say so instead of scanning (`POE2_NO_STASH`); in PoE 1 scan: Covens tabs and the old graph, no PoE 2 points in it (scans and earnings sessions now carry their game, `Snapshot.game` / `Session.game`; a scan before that game's prices have loaded now says so instead of reading "Standard"). (3) Ctrl+D in PoE 2 searches trade2 Runes of Aldur (checked from here: works without login). (4) Sell in bulk in PoE 2: price notes and the Discord post are in **exalted** (or divine), not chaos (`bulk::Small`); "Live price" asks the exchange in exalted. (5) Unique finder is hidden in PoE 2 (PoE 1 uniques and trade only). (6) Wishlist savings bar in PoE 2 uses the PoE 2 stash total. Prices update hourly for both games whichever game you're in (fixed, not a Settings choice); price tiers in each filter use its own game's prices.
- [ ] (0.2.154) **Copy your look from the other game** (7 Dec, he asked: players who set up one game's filter want the other to "feel like home"): Themes page → "Copy your look from PoE 1/2" → pick a filter from the other game, tick Theme / Tier looks / Item looks / What I hid (off by default), see what would come over and what can't (with why), then Copy. One undo step in My edits. Theme: same NeverSink style if the other game has it (Cobalt, Vaal), else a new theme of his own "… (from PoE 1)"; tier looks: same tier, else similar tiers in the same section and importance (at most 3); item looks only when every named item exists in the other game. Dry run on his filters: blasting → his PoE 2 D2 filter = Abyss theme (as "NeverSink: Abyss (from PoE 1)") + 7 item looks; no tier looks fit (different sections). (`core/src/carry.rs`, `carry_look`, `CarryLook` in Themes.tsx.) Check it in game: does PoE 2 look like home, and do the D2 sounds stay?
- [ ] (0.2.154) **PoE 2 wishlist "ZooRUs upgrades"** (7 Dec): in PoE 2, Wishlist has a second list for his Spirit Walker zoo (ZooRUs, lvl 92), made from Path of Building 2's last import (`D:\POB\Path of Building Community (PoE2)\poe_api_response.json`, written on every Import; no need to save) against Zizaran's Maxroll guide (planner data planners.maxroll.gg/profiles/load/poe2/7c456i0y). Phase 1 gem swaps + Primate Idol, Phase 2 life gloves/boots/ring, Phase 3 jewels. Buy buttons open the **PoE 2** trade site (trade2, Runes of Aldur); PoE 2 items have pictures (`WishItem.art`). PoE 2 guides (`Guide.poe2`) show only in PoE 2's "+ New list". Check the Buy buttons land on PoE 2 trade with sensible results.
- [ ] (0.2.155) **PoE 2 wishlist "Twister Gemling (Forbidden Rites)"** (7 Dec, redone the same day to follow one guide, he asked for "a really good build guide" for 0.5.5 with trees, gems, everything, and the in-game Build Planner): follows AnimePrincess's Mobalytics guide "[1.0] TWISTER GEMLING Legionnaire" (0.5.5 FR, Verified, updated 2 Dec; page has a PoB code and a "Download Build File" for the in-game planner), variant Budget Endgame, against his PoB 2 save `Documents\Path of Building (PoE2)\Builds\0.5\GROBBS TWISTER.xml` (lvl 72, 1,704 life, 57% fire / 41% lightning / 0% chaos). Shows on its own in PoE 2 Wishlist. Setup (Build Planner file, PoB code, weapon sets), Phase 1 res + chaos, Phase 2 her gem links + Precision Salvo anoint, Phase 3 trials, Phase 4 her own trade searches per slot (`AP_Q`, copied from her page), Phase 5 The Taming / Berek's rings / Ordained. `Guide.league`: its Buy buttons search **Forbidden Rites**. Check the Buy buttons land on Forbidden Rites trade with sensible results. **Reordered 7 Dec evening (not released yet)** into priority steps: "Do first" belt + ring + chaos boots (~8 ex total, live prices 8 pm, searches capped at level 72), "Do second" gems, "Do third" trials, "Later" her gear, "Big goal" The Taming, "Extras" setup at the bottom.
- [ ] (0.2.154) **Builds and atlas follow the game:** in PoE 2, My build lists only PoE 2 builds (none yet: Home says "No build yet", F6 is empty); import a PoE 2 build there and it stays PoE 2's. Switch to PoE 1: your Necromancer and other builds are back, on the stage you left. **Each game is its own profile** (he asked 7 Dec: everything from PoE 1 that fits PoE 2, with separate settings): PoE 2's map runs/tracker (F9, My maps), deaths, split timer, searches (F10), notes, cheat sheets, stash index, saved trade searches and wishlists are its own (data folder poe2; PoE 1's stay where they were). Switch games and back: each has its own. **Off in PoE 2 (PoE 1 data only):** Atlas tree + F7, Map mods, Crafting, Tonight, Mercenary pop-ups, Eldritch altar marks, Alt+R, dust line and "Craft this" in Ctrl+D. Hotkeys and account settings are shared. (`POE1_ONLY` in App.tsx, `poe1_only_off`, `game_dir`, `leave_game`/`enter_game`.) (`PobBuilds::active_poe2`, `SavedPob::game`, `pob_follow_game`.)
- [ ] (released in 0.2.153) **PoE 1 / PoE 2 switch** at the top of the editor: open PoE 2 and the switch jumps to PoE 2 by itself (green "Auto" dot on), the editor turns crimson (frame, top bar, highlights; prices stay gold); open PoE 1 and it goes back to gold. Click a side to switch by hand; click Auto to stop it switching by itself. In PoE 2, Ctrl+D prices with PoE 2 trade and the map tracker reads PoE 2's log (before, the app was stuck on PoE 1 because all your filters are PoE 1). Under "Editing" only that game's filters are listed; with none it says "No PoE 2 filter yet · Set one up", the filter pages and Home's filter card offer to set one up (it starts on PoE 2), and F4 won't load a PoE 1 filter in PoE 2. (`switch_game`, `start_game_watcher`, `GameSwitch`.)
- [ ] (released in 0.2.153) **PoE 2:** Ctrl+D an item in the stash (hold Ctrl, tap D): the stash stays open and you don't walk. It used to close because the copy let go of Ctrl while D was still down, and D walks in PoE 2. Now the copy (`send_copy`) skips pressing/letting go of any Ctrl/Alt/Shift you're already holding, like Awakened/Exiled Exchange. Same for F2.
- [ ] (released in 0.2.152) Ctrl+D an **Inscribed Ultimatum**: the window shows an "Ultimatum" group with its Reward and Sacrifice ticked (Challenge and Area level there to tick), and the listings are ultimatums with the same reward and sacrifice item (7 Dec live test: Broken Truce x3 / doubles div cards found 69, not 10,000 of any kind). A unique-for-unique one also ticks "Gives <unique>". The sacrifice count (x3) can't be searched on the trade site. (`trade::ultimatum_rows`.)
- [ ] (released in 0.2.151) Atlas tree: add a tree (link, a pick, or Build my own). It shows selected on My trees but the one in game (and the map tracker's) stays the same until you press Use on the new one.
- [ ] (released in 0.2.150) With the editor running, double-click the desktop "PoE Filter Editor" icon: no second editor or second map tracker; the running editor's window comes up instead. Then tray > Restart editor: it comes back (only one).
- [ ] (released in 0.2.149) Alt+R on an Eldritch altar with NerfDis (Shayd's 5 mods ticked on Map mods): a "Player gains ... less Recovery Rate of Life and Energy Shield" (or less armour / block, less aura effect, can't regenerate) downside is crossed out as dangerous; a "-% maximum resistances" one isn't (not on that build's list).
- [ ] (released in 0.2.147) Map tracker: after a map, open the Maven's Crucible (or a Maven's invitation) from the map device. On F9 it shows as its own run ("The Maven's Crucible", or the invitation's name if you Ctrl+D'd it first) with its own timer; back in the hideout its drops (Orb of Conflict, Maven's Chisel...) show priced under This map, and the session's maps and div/hour go up with it. Then the next map starts as a new run.
- [ ] (0.2.154) Wishlist > Wretched Defiler Phase 3 is now two steps: **Step 1 "buy while you farm"** (Greater Spell Echo 3, ES +2 Raise Spectre boots, Tiger + Congregation 3, trigger-craft wand, Minion Damage/Pierce 20/20; each row says its Path of Building gain on NerfDis) and **Step 2 "switch kit"** (does nothing until the switch), **Step 3 "after the switch, set it up like this"** (the how-to, moved below the shopping 6 Dec: "confusing"), then "Later: perfect rolls". Buy buttons checked live 6 Dec. Does the order read clearly?
- [ ] (0.2.154) Atlas tree > Compare: in game open Atlas Skills, scroll to zoom all the way out, press Print Screen, come back to the editor and press Ctrl+V. It says "Read N points" (the game's count, minus any hidden under the Apply/Cancel buttons), shows "Your game" as A and your closest saved tree as B, with what's different in red and green.
- [ ] (released in 0.2.143) Map mods: "For build" at the top. Tick a mod, swap to another build there, tick something else, swap back: your first ticks come back. Each build's search is also in the Searches window (F10).
- [ ] (released in 0.2.143; renamed "Paste your own" in 0.2.148) Map mods > "Paste your own" (was "Paste one from a guide"): paste a guide's map search, Copy, paste in the map stash: it filters like the guide says. Ctrl+D on a map > Copy map regex gives the pasted one too. "Tick its mods below" ticks the mods it hides.
- [ ] (released in 0.2.146) Map mods, 6 Dec fix: switch to a build you haven't used there yet: its ticks are the mods THAT build can't run (like "Suggest from my build"), not a copy of the last build's. Your Raise Spectre Necromancer already got a copy: press "Suggest from my build" on it once. Pasting a guide's search ticks its mods by itself; Ctrl+D on a map then warns about those same mods.
- [ ] (0.2.154) Ctrl+D **The Light of Meaning** (or any unique jewel whose line is "Passive Skills in Radius also grant ..."): that line is ticked at your roll (+5 life), so the price is for that roll, not any Light of Meaning.
- [ ] (0.2.154) Build window (F6) on your left screen: size it, then restart the editor (tray > Restart editor). It comes back the same size and place, not two thirds the size. (His screens have different scaling; the window used to be sized before moving to the left screen, and Windows shrank it on the way.)
- [ ] (0.2.154) Ctrl+D a **Mysterious Wombgift** (or anything poe.ninja prices from a handful of listings): the price is what sellers ask (about 1 div), not poe.ninja's 2.8 div from a single listing. (`prices::thin_listed` feeds the listing count to `bulk::asking` when there's no exchange sales count; 3 sellers under is enough when the price is from 1-2 trades.)
- [ ] (0.2.154) My build > **Best points** tab: press "Work out the best points" (about 10 seconds). More damage / More toughness list passives near your tree, best per point first; Points to take back lists the ones you have that do least. "On tree" opens the Tree tab with that passive and the way there ringed in gold. Do the top picks make sense for your build?
- [ ] (released in 0.2.130) My build > Add build: paste maxroll.gg/poe/pob/w41lw40g. It loads Shayd's Wretched Defiler build with stages Leveling ... DefilerSwap, DoryaniSwap, Endgame, Aspirational.
- [ ] (released in 0.2.133) Wishlist: ONE list **Wretched Defiler Spectres** (4 Dec: two Defiler lists were "confusing AF"). The step-by-step guide (shayd-defiler-guide.md) is folded in by `withSteps`: a how-to group at the top of Setup, Phase 1, 2 and 3, plus a new "Maps and bosses" phase. The old "build guide" list disappears by itself and its ticks move over.
- [ ] (released in 0.2.134) My build > Buy on a rare with a negative roll (DoryaniSwap ring: -86% lightning res): the search asks for that mod as negative (max -1). Before, it was dropped and the site listed +38% rings. Tested live: Bone Ring, minion damage, negative lightning = 1,094 listed. Also, a rare's base implicit (Convening Wand's minion damage) is on the page but unticked.
- [ ] (released in 0.2.135) Wishlist > Wretched Defiler Phase 2 reflected jewellery: live trade prices from 4 Dec. Clean rings (only minion damage + negative lightning, checked by empty prefix/suffix slots) from 20d each, 27 listed. The 4-6d ones have flipped downsides. Clean talisman with life from 33d; a budget talisman with only a reduced-ES downside is 1-15d and fine in Phase 2. Buy buttons for each. Phase 2 is now ~94d.
- [ ] (released in 0.2.141-142) Wishlist > Wretched Defiler Phase 3 (Endgame, CI): Dawnbreaker Buy filters 19%+ cold and lightning shift (3c) or perfect 20% (20d). Every item checked line by line against Shayd's PoB on 5 Dec, with Buy buttons (Watcher's Eye 20% Purity of Fire, ES clusters, Feasting Fiends LARGE 8-passive cluster, block + 2% max fire jewels, +2 Raise Spectre boots, wand, reflected talisman with the +1 spectre ENCHANT, gloves, belt). Bound By Destiny marked skip-unless-4-Hunter. Also: Buy on a unique whose capitals differ from the trade site ("Bound by Destiny") now uses the site's spelling. Lesson: talisman "+1 to maximum number of Spectres" is an enchant (enchant.stat_125218179), and the +1% max res jewels are why "1c" block jewels look cheap.
- [ ] (released in 0.2.140) Wishlist > Wretched Defiler Phase 2 > "+2% maximum fire resistance + life" jewels: Buy finds +2% max fire, cold OR lightning with 5%+ life, not corrupted. He swaps the resistance to fire with Harvest (works on the maximum line, he has done it). 5 Dec: 160c-1d vs 300c-2d for fire.
- [ ] (released in 0.2.139) My build > Buy on a timeless jewel: PoB titles it "Lethal Pride 14537; 2; Mind Over Matter" and the site said "Unknown item name". The name is now cut to "Lethal Pride" (5 Dec).
- [ ] (released in 0.2.138) My build > Gear and gems: a gem PoB lists twice in one group shows once, as you socket it in game. Example: Shayd's boots have two Raise Spectres, one per support spectre, only for PoB's maths. He asked: "show the player what we need, not what pob calcs are doing" (4 Dec).
- [ ] (released in 0.2.137: My build > Buy on a unique now asks for its version line; numberless " is Doubled" lines are read; two-line trade stats match by their first line) (released in 0.2.136) Trade searches with a pick-one stat (`id|N`) other than enchants now send the id whole. Live 4 Dec: The Dark Monarch Raised Spectres version `explicit.stat_56473917|4` gave 430 whole and 0 split. Anoints and cluster enchants are still split; clusters work either way. The wishlist's Dark Monarch now says which version (he bought a Phantasms one) and has a Buy for the Raised Spectres version (~4-6d).
- [ ] (released in 0.2.132) Wishlist > Wretched Defiler how-to steps: every step has a picture. Markdown guide lines can name one: `- [ ] {Raise Spectre} text` (without it the list still guesses from the words).
- [ ] (released in 0.2.132) Wishlist, any priced list: a "where to start" row under the savings bar. Each phase shows what it still costs, plus the phases before it, against his stash worth. The furthest one he can afford is gold, and clicking a phase scrolls to it. He asked (4 Dec) because he's far into the league and doesn't start fresh. With ~87 div he should see Defiler Phase 2.
- [ ] (0.2.154) Price check an item your character can't wear right now (red "You cannot use this item" warning): it prices normally, with its real name and base.
- [ ] (in his dev editor 4 Dec, not in a release yet) Wishlist: a ninth list **Holy Fire Elementalist** (MasterT) shows up on its own: Setup, Phase 1 Stars NOT Aligned gear with prices and Buy buttons, Phase 2 Headhunter, Phase 3 extras (Witchbane, Kingmaker), Phase 4 Stars ALIGNED. My build: "MasterT Holy Fire Elementalist (3.30)" is in the list with stages Stars NOT Aligned, Stars ALIGNED, Animate Guardian, and a Guide tab.
- [ ] (0.2.154) Atlas tree > What to farm today: a **Mercenaries** tile under I want to run. Pick it: a Mercenaries card (Trarthus gems as drops, the Mercenary check note under Why?), then mixes like Beasts + Mercenaries; Farm this saves and uses a Mercenaries tree.
- [ ] (0.2.129) My build > a Mercenary stage > "A Mercenary like this" > Buy: takes a little while ("Checking…"), then lists only warrants with the supports on Frost Blades itself, each with its own Buy (opens that seller's warrant). Wishlist Phase 4: "The long-term Mercenary" row.
- [ ] (0.2.128) My build > a Mercenary stage > "A Mercenary like this" > Buy: no warrants with a second attack (Spectral Helix etc.) any more.
- [ ] (0.2.127) Wishlist, Destructive Link Merc: gold ▸ "look for" lines under items (Ventor's reservation roll, Phrecia 38%+, flasks "Used when Charges reach full"), extra Buy buttons for the top rolls.
- [ ] (0.2.126) Wishlist: an eighth list **Destructive Link Merc** (Ruetoo) shows up on its own: Setup, Phase 1 Aura Bot Swap, Phase 2 Budget 95, Phase 3 Endgame you, Phase 4 Endgame Mercenary, with prices and Buy buttons. My build: "Ruetoo Destructive Link Merc (3.30)" is in the list; it has 9 stages for you, 3 Mercenary stages, and a Wickerman tab.
- [ ] (0.2.126) Wishlist: a seventh list **NerfDis next steps** shows up on its own: Safety first, Cheap damage (Darkness Enthroned, abyss jewel, Dexterity warning, Tendrils 21, Runegraft), Wickerman parts, Armour pieces with Path of Building numbers, Tree tweaks, Very High Budget. Buy buttons open the trade site. The "NerfDis Tendrils crafting" list's top now points to it.
- [ ] (0.2.122) Build and gear > **Wishlist**: two lists, SebK Fireball swap and NerfDis Tendrils crafting, with pictures. Tick a box, restart the editor: still ticked. After a stash scan (Stash worth), things in your stash tick themselves green and the top shows "your stash / divines left" with days to go. "How to craft it" opens the steps; the YouTube links in the Tendrils list open in your browser. "+ Add an item" adds your own.
- [ ] (0.2.126) Wishlist: a sixth list **Dual Strike Gladiator** (Ruetoo) shows up on its own: Setup, Phase 1 Cheap (~40d) with prices and Buy buttons, Phase 2 new claw swap, Phase 3 Crit. My build: paste "Ruetoo Dual Strike Gladiator (PoB code).txt": three stages + an Animate Guardian gear stage.
- [ ] (0.2.125) Wishlist: a fifth list **Redvile EK shrine** shows up on its own: Setup ticks, Phase 1 low budget gear (~144d) with pictures, prices and Buy buttons, then Phases 2-4 (Mid, Mid-high, High). Press Buy on the claws: the trade site lists Covetous Darks with the shrine and extra projectile mods.
- [ ] (0.2.124) Wishlist: a fourth list **Flame Link aura bot** (Crouching Tuna's Luminary) shows up on its own: your gear, the Mercenary's, Animate Guardian, Headhunter, Mageblood, with prices and Buy buttons. Tick what PeeOhEe already has.
- [ ] (0.2.124) Map tracker: pick up an unidentified unique in a map (it shows "1c – 1 div"), then identify it. At your next zone change (or the next stash scan, if you stashed it first) the line switches to its real name and price, and div per hour follows. Only uniques picked up from now on: older ones can't be matched.
- [ ] (0.2.123) Wishlist: a third list **NerfDis build check** shows up on its own. "Enlighten, level 4" in the SebK list is no longer ticked by your level 1 Enlighten. Lines you can buy have gold "Buy ↗" buttons that open the trade site with the search filled in.
- [ ] (0.2.121) My build, SebK's Fireball build > Jewels: every jewel shows its lines without clicking; the magic Cobalt Jewel has a red "Corrupted Blood cannot be inflicted on you" tag under its name and a picture; Gear and gems shows the picked item's mods straight away.
- [ ] (0.2.120) F2 / the pop-up on an identified rare weapon with good mods (like the Dragon Bite claw) says Shown by NeverSink's "identified rare" rule, not Hidden, with no "could differ with its mods" note.
- [ ] (no app change; works in 0.2.119) My build: Add build, paste the whole of "SebK Fireball life stacker (PoB code).txt". 6 stages "Step 1: start (~130d)" … "Step 6: + Echoing belt (~1800-1900d)"; Guide tab = the ladder with tick boxes and the PoB numbers; Wickerman tab = Shaper's Head, Greater Corrupted Carapace, Desert Sword, Skeleton Wheel. He's buying the Shaper-mod Covetous Dark (3100c) and may convert his Cyclone Slayer (Duelist) to Gladiator: check how ascendancy changes in 3.30.
- [ ] (0.2.118) Map tracker after switching characters: log out to character select, pick another character, run a map. Its loot shows on the tracker (not 0c), deaths on it count, and the name under the session is the new character. A Ritual reward bought at the altar (e.g. An Audience With The King) shows under Fragments for that map.
- [ ] (0.2.117) My build: Add build, paste the whole of "Redvile EK shrine stacker (PoB code).txt". 16 stages: Level 1-11 … Level 90+ 40-50+d CI swap, then six "EK …" stages. A **Guide** tab shows the progression checklist (tick boxes) and Redvile's notes. On "EK Low budget": Wickerman tab = Shaper's Head, Greater Bat's Wings, Severed Scythe-hand, Greater Smouldering Leg with pictures; "EK High budget" has Greater Skeletal Archer's Arm instead of the Scythe-hand; Buy opens each. Spectres tab: Perfect Guardian Turtle (+ Pain Artist). Levelling stages: Wickerman tab lists the KB parts (Greater Skeletal Tail, Greater Goatman's Horn …).
- [ ] (0.2.117) In game: changing a Witch from Necromancer to Elementalist (refund the ascendancy points, redo a Labyrinth, pick at the altar) works in 3.30 as the guide says.
- [ ] (0.2.115) My build, Ruetoo's "Swap at Merciless Lab": Animate Guardian tab shows Leer Cast, Belly of the Beast, Southbound, Legacy of Fury and Dying Breath with the guide's sentence above them; Spectres tab: "Raise these" Perfect Spirit of Fortune and Perfect Forest Warrior, "Also mentioned" Carnage Chieftain and Warcaller.
- [ ] (0.2.116) My build, Ruetoo's guide: a **Wickerman** tab next to You / Mercenary. Head: Lesser Bandit Rogue's Head (Kraityn), then "Endgame" General's Head and Pit Fighter's Helm; Arm: Crescent Blade; Torso: Greater Bonestalker's Ribcage, Searing Exarch's Descry; Leg: Greater Captain's Leg, Greater Galvanic Tentacle. Pictures show; Buy opens the trade site with that part.
- [ ] (0.2.116) Filters tab: the "Make a copy of …" card explains itself (Linked / Separate), and the copy shows up in game's Item filter list.
- [ ] (not released yet) Atlas > My trees: under the list there's an "Import a tree" box. Paste a maxroll, pathofexile.com, poeplanner, poe.ninja or Atlas Tree Planner link, press Import (or Enter): the tree joins the list, is ticked "In game" and opens below. (Same import as Build a tree's "Add a tree from a link"; shown there too when you have no trees yet.)
- [ ] (0.2.113) My build > Gear and gems: your gear shows like the game's character screen with item pictures (flasks too). Click an item: on the right its sockets, the gems that go in it, Buy / Price. On Ruetoo's "Swap at Merciless Lab": tabs You / Mercenary / Animate Guardian / Spectres ×2; Mercenary shows "at the swap (Merciless Lab)" gear and Frost Blades. Spare items in the guide opens grouped ("Body Armours · instead of your Victario's Influence"). Then add a minion build (pobb.in/1pm8DU7V1vN6): Animate Guardian tab shows its 6 uniques, Spectres tab says how many and which.
- [ ] (0.2.113) My build list: Copy code, then paste into Path of Building (Import/Export Build) and it loads. Edit code: paste a changed export, Save, and the build updates.
- [ ] (0.2.107) Mercenary skills off the screen: beat a Mercenary and open its window (Take Item / Rematch / Hire). Within a couple of seconds the strip lists its skills, each with its supports by name and tier (II, III), and "Recruit: one like it" gets a price. Brick skills/supports (Leap Slam, Brutality …) show red. A support shown as "?": hover it in game and press Ctrl+D; it gets its name, and next time it's known straight away. Tell me if a row is missing or a support is named wrong.
- [ ] (0.2.105) Prices page: Bases says "chaos or more" with the divine amount; dust tiers sit in neat rows; the dust list names the uniques.
- [ ] (0.2.108) Map tracker: untick Track while levelling. Run a map: timer and drops still show; My maps → Map runs shows it with no strategy. Tick Track (or pick a strategy) and the next map counts again.
- [ ] (0.2.109) My build, a stage named with a level ("Swap at Merciless Lab (level 68-90)"): Buy on a rare shows "wearable at level 68" under it and the trade page only lists items you can wear at 68. On the Torturer's Mask it says "as Deicide Mask (Torturer's Mask needs level 84)" and the trade page lists Deicide Masks with the same mods. Check tab and the helmet's own row: "wear Deicide Mask until then".
- [ ] (0.2.109) Game windows → Windows: open the map tracker (F9) and the tile says Open with Hide; press Hide and it says Show. Close one with its own X or hotkey and the page catches up within 2 seconds.
- [ ] (0.2.109) Atlas → Today: "Copy for Claude" under the results, paste into a Claude chat: it has the top farms, your own trees' numbers and a question.
- [ ] (0.2.109) Atlas → Build a tree: save a tree, then My trees → it → "Change what it's built for": Build a tree opens with the same picks, maps and Threads. In game (F7) its map device notes list the Threads.
- [ ] (0.2.109) Atlas → Build a tree: most points show Solid / Maths / Players as before; now and then one also has a gold "Close call" (rest the mouse on it).
- [ ] (0.2.109) Ctrl+D or F2 on any unique: a line "Disenchants for about N Thaumaturgic Dust" (higher on item level 84+ copies). Disenchant one at Faustus to compare.
- [ ] (0.2.109) After the next update, leave the editor open 2 hours: Price tiers' "updated" never gets more than about 1¼ hours old (the data folder's ask_github.txt says "asked", not "couldn't ask").
- [ ] (0.2.110) My build > Upgrades with a rare attack weapon (e.g. the KF build's wand stages): a Weapon row first with its DPS; Find better lists cheaper weapons with more DPS ("+28 DPS"); Physical / Elemental / Total switch what counts.
- [ ] (0.2.110) My build > Upgrades (logged in, Path of Building installed): Find better on any slot; each result has a "PoB" line (Life, ES, Effective HP, DPS, resistances: green better, red worse). The first search takes a few seconds longer (Path of Building starting), later ones don't.
- [ ] (0.2.114) Ctrl+D any gear piece with a build on My build: under Better than mine? an "Ask Path of Building" link (not on gems, currency...); press it: a box says what it does to that build's shown stage, per slot (both rings). Tick Always and it asks by itself next time. The first one takes a few seconds.
- [ ] (0.2.104) Dust uniques: Prices page, tick "Uniques that give lots of dust", press Save, then F4 in game. A unique on a high-dust base at a high item level shows orange on dark blue with a purple beam (tier 1 also plays a sound); the list on the card shows which bases. Disenchant one at Faustus and check the dust is at least what the card says (at item level 84 without quality).
- [ ] (0.2.104) Sidebar: "My maps" under Endgame (your map runs, deaths, session); Price check has Currency exchange and Blight oils in its side list; "Change an item" is gone from the menu but opens when you pick an item in Ctrl+F search or press Modify this rule in F2.
- [ ] (0.2.104) Settings: no Save button any more, changes save a moment later ("Saving…" then "Saved"). Tiers: the list on the left folds by group, each tier shows one row with "+N more". If a page part ever breaks, it shows a short plain note with Copy details instead of code.
- [ ] (0.2.102) Today's lab: press F11, click "Today's lab". Normal, Cruel, Merciless and Uber each show today's poelab map with the date. While levelling, once a lab's trials are done, "Today's lab" in the levelling window opens it straight on that lab.
- [x] (Confirmed 28 Nov: "seems to work".) (0.2.102) My build: re-import "Ruetoo Luminary aurabot (PoB code).txt", open a "Mercenary:" stage. The first row says "A Mercenary like this" (Frost Blades). Buy opens the trade site with instant-buyout warrants with Greater supports and no Pierce, and says how many are for sale; Price opens the price window with its skills listed.
- [x] (Confirmed 28 Nov: "seems to work".) (0.2.99) My build: load "Ruetoo Luminary aurabot (PoB code).txt". After the 9 stages for you come 4 "Mercenary:" stages with its gear and skills; the Check tab on those says it's Mercenary gear. Then load OrionNotOnion's guide (pobb.in/Gh8uoWkHJixY): its "Mercenary Ideal Gear" and "AG gear" sets now show as stages at the end. Follow my game in maps should never jump to a Mercenary stage.
- [ ] (0.2.101) Clean-up: Atlas Today has one gold Farm this (the top one), saved trees and crafting ways are flat rows, tips have a thin gold border instead of a bar down the side, blight oils show 15 rows with Show more. A new player sees "Getting started" on Home (you won't: you've done all three).
- [ ] (0.2.98) Long pages split up: Atlas tree, Game windows and Stash worth now have a small list down the left (like Settings). Click each part; the page remembers the one you were on. Atlas: "Build this tree" on a Today card opens Build a tree; picking or importing a tree opens My trees; Compare on a tree opens Compare with it as A.
- [ ] (0.2.98) Sidebar: four groups (Loot filter, Build and gear, Endgame, Money), no grey lines under them (rest the mouse on a group name to see it), Settings and Help side by side. It should fit without scrolling on your maximised editor.
- [ ] (0.2.98) Home: the In game keys are a short strip now; rest the mouse on one to see what it does. "What each one does" opens Help with the full list.
- [ ] (0.2.97) Mercenary check: when a Mercenary talks to you in a map, a small strip comes up by itself (the game keeps the keyboard). Hover each of its items and press Ctrl+D: each lands in the strip with a price, and the top says Kill (take X, about Y) or Recruit. (Its skill gems: 28 Nov, Ctrl+D copies nothing; now read off the screen, see the item above.) Esc or ✕ hides it; after you leave the area, Ctrl+D is the normal price window again. Your own recruited Mercenary talking shouldn't bring it up.
- [ ] (0.2.96) My build > Upgrades: "Improve on" picks this build's shown stage (default; follows the stage arrows) or what your character wears. Each slot lists what counts; untick a resistance you're capped on, press Find better: the cheapest items that beat yours, with price and "+N", and "Open on the trade site" shows the same search. "Yours also has" lists what the search doesn't count.
- [ ] (0.2.95) My build > Check: load "Scion KF levelling (PoB code).txt": each stage has a badge; Level 1 lists items you can wear from level 2-4; Level 25 shows Fusillade fires after 0.23 s and the mana line. An old or random guide shows red where something can't be worn.
- [ ] (0.2.94) Split timer: Alt+T shows it; on a new character it comes up by itself at level 2 without taking the keyboard. Each act ends as you enter the next act's first zone, with green/red against your best run (AssIsAssInAss, 2:12:20). The big clock stops after 10 minutes AFK and while on another character, and goes on when you're back. Play tools → Campaign runs lists your past characters; Hide on one drops it from the bests.
- [ ] (0.2.91) My build: your current build shows in "Your builds". Add a second one (e.g. "Scion KF levelling (PoB code).txt"), press "Show this one" on each in turn: F6 in game and the levelling guide follow, and each build comes back on the stage you left it on. Rename and Remove work.
- [ ] (0.2.91) My build > Buy on a unique: anointed amulets ask for the anoint (Karui Ward with Fleetfoot); Timeclasp asks for its duration roll; the unique's other rolls are on the trade page, unticked, at the guide's numbers. Try it with "Scion KF levelling (PoB code).txt".
- [ ] (0.2.90) Switch atlas tree in game, then change "Strategy" on the map tracker to match: the map you're in and the next ones count for it (F7 shows that tree too). Game windows > Map runs: tick maps run on another tree, pick the right strategy; the Strategy column changes and Atlas > Your trees so far moves with it.
- [ ] (0.2.89) ` brings the editor up over the game; press ` again in the editor (not in a text box) and you're back in the game.
- [ ] (0.2.89) Alt-tab from the game to the editor itself: the tracker goes away too (0.2.88 left it up). Opening it from the editor's Play page still shows it.
- [ ] (0.2.88, he confirmed alt-tab to other programs hides it) Alt-tab out of the game: the map tracker goes away; back in the game it returns (not if the stash/shop is still open). Then: shop open, tracker over the inventory, it hides? (26 Nov his screenshot showed it up over the shop, but switching to the screenshot tool used to bring it back, so unclear.)
- [ ] (0.2.87) Ctrl+D a map, then open a *different* map: the tracker shows no mods (it used to show the checked map's). Open the checked one: its mods show.
- [ ] (0.2.87) Map tracker "Today … per hour" (maps an hour) doesn't drop after a long hideout break (now time inside + usual turnaround, like div / hour).
- [ ] (0.2.86) Ctrl+D on a quality gem: "Gem level" and "Quality" rows, ticked; untick quality and Search again: more results (any quality).
- [ ] (0.2.86) Ctrl+D on a Mercenary Warrant: its skills and supports are listed, Tier 3 supports ticked; the price is for warrants with those supports, not 1c.
- [ ] (0.2.85) After a break in the hideout, the tracker's "div / hour", Farm this's profit an hour and Atlas "Your trees so far" don't drop; past trees' numbers changed a bit (now steady-mapping hours).
- [ ] (0.2.85) Map tracker: run two maps with a long hideout break between: "This session … div / hour" stays about the same as after the first map, not lower. (now: time inside plus his usual turnaround)
- [ ] (0.2.85) Alt+F: drag the window by its bottom line or the edges of the search bar; close and open it: it comes back where you left it.
- [ ] (0.2.87) In game press ` (the key left of 1): the editor comes to the front; alt-tab back to the game. Typing ` in the editor still works.
- [ ] (0.2.87) In game press Alt+F: a search box opens in the top middle, ready to type. Type "mageb": Mageblood shows with 4 versions, the 4-flask one first; ←→ picks another; Enter opens the trade site and the box goes; Alt+F again, Esc: back in the game with the keyboard working. Try "divine", "doctor", "enlighten". Ctrl+F in the stash still does the game's own search.
- [ ] (0.2.87) Atlas tree > What to farm today: "Proven farms, best first" lists six farms (Vaal Temple rush first), Sanctuary and Catarina say Needs a big sample; click a row: the receipt adds up. Farm this on Reverence: a "Farm: Reverence memory chain" tree is saved and used, the panel shows a Memory of Reverence line under costs and "The creator's pace… about 23 div an hour".
- [ ] (0.2.87) Atlas tree page: press Compare on one of your strategies: the page jumps to Compare two trees with it as A; pick another in "with": red points only in A, green only in B, the notables listed under each (click one to find it), Totals say what changes from A to B; ⇄ swaps them.
- [ ] (0.2.84) Ctrl+D on a Constrictor (or other guardian) and a Veritania (or other conqueror) map: each shows its own picture and price.
- [ ] (0.2.84) Map tiers > Originator maps > "Your edit wins" > Remove it, use this look: the note says it was removed from Red-Maps; after F4 Originator maps show the Originator look (and rare T16s lose that edit's look everywhere).
- [ ] (0.2.87) Farm this panel: "What a map costs you" has Rolling it and Vaal Orbs boxes; typing a number changes the profit. Loot a map now reads "sold" (maps and thinly traded items count a bit less than poe.ninja).
- [ ] (0.2.87) Vaal Temple map boss: what is the ~8 div drop called? We price it as a Soul Core.
- [ ] (0.2.82) Ctrl+D on an Originator T16, a Drox and an Elder guardian map: each shows its own picture (Originator: silver-blue ring) and the conqueror/guardian map its own poe.ninja price.
- [ ] (0.2.81) Map tracker loot: an Elder guardian or conqueror map you pick up shows on its own line ("Drox Map (Tier 16)") with its own price, not inside "Map (Tier 16)".
- [ ] (0.2.81) Atlas tree > Build my own > Boss rush: the tree takes Lost in Transit, Emerging Realities and the Mirage nodes, not Phantom Anomalies; the coloured income bar shows Lost Shipments. Breach with 8 Threads says Hives become Fortresses; Abyss with a weak build says 3+ Abyss Threads are dangerous.
- [ ] (0.2.81) Ctrl+D on an Elder guardian, conqueror or Originator map: its "occupied by" / "influenced by" line is ticked at the top; on a Terror Shrine map, "Area is dominated by Terror Shrines" is ticked too; the price is for that kind of map.
- [ ] (0.2.81) In a map, rest the mouse on an Eater or Exarch altar: within about half a second the better option has a green box and tick, the other is dimmed with a red cross; the boxes sit on the right text; they go when you move away; the game doesn't stutter.
- [ ] (0.2.81) Map tracker in its usual top-right spot: in a map, monsters left shows and counts down; the tracker doesn't flicker.
- [ ] (0.2.81) F2 on an item coloured by one of your Red-Maps edits while playing Blasting: Modify this rule opens it, says it's saved in Red-Maps; change the colour, F4: Blasting shows the new colour.
- [ ] (0.2.81) F2 on an Elder or conqueror map while its info box shows: its own picture (The Enslaver's, Drox's…), not the plain map.
- [ ] (0.2.81) F2 on a magic or rare cluster jewel: not called unique or priced as The Voices; with the info box showing it says Magic / Rare.
- [ ] (0.2.82) Crafting: Ctrl+C a half-made rare, Plan this whole item, take one mod out of the plan's tiers or add one: "What now?" shows a sensible next click, left to spend, and Check / Price it find listings; craft, Ctrl+C again, "I clicked it, check again" updates.
- [ ] (0.2.80) Settings > League and prices: pick Standard: Ctrl+D says Standard and its prices, Stash worth asks for a fresh scan there; back to Automatic: your Covens tabs, profiles and last scan are as you left them.
- [ ] (0.2.80) Leave the editor open two hours: Price tiers' "updated" time is never more than about an hour and a quarter old, and no window flashes up.
- [ ] (0.2.79) F7 atlas window: opens, resizes, Notes and back to Tree all still work; the PC is quieter with it hidden.
- [ ] (0.2.79) Atlas tree > Your trees so far: div an hour stays about the same from day to day when the divine's price moves.
- [ ] (0.2.79) Ctrl+D a rare ring, gloves, weapon: "Better than mine?" against what you wear, both rings, best swap first; weapons show DPS; "Read again" after changing gear and zone.
- [ ] (0.2.79) Ctrl+D or F2 on a plain base (Focused Amulet, Stygian Vise 86): what it lists at and how many are for sale (after the next hourly prices).
- [ ] (0.2.79) Price tiers > Bases worth picking up: tick it, 1 divine; F4; a Simplex / Dusk Ring at 83+ stands out; untick, F4: back to before.
- [ ] (0.2.79) Atlas tree > Farm this: the panel appears on top, F7 shows its tree, Threads count what your stash has, Buy opens sellers; Make its drops stand out + F4; Stop undoes the filter.
- [ ] (0.2.79) After a few maps on that tree: loot, costs and profit a map and an hour show; changing the costs changes them.
- [ ] (0.2.79) Die in a map: Game windows > Death notes shows it with the map and how far in; with Ctrl+D pressed on the map first, its mods too.
- [ ] (0.2.79) Home > Tonight: 15 / 30 / 60 min; Sell highlights in the stash; Run opens the plan; Fix does what it says.
- [x] (0.2.71, he confirmed 24 Nov) Map tracker: Map / Session / Both; drag the grip under a list for more or fewer rows (the window follows), double-click resets it; all still so after a restart.
- [x] (0.2.71, he confirmed 24 Nov) In a map press Escape: "paused" within 2 s; alt-tab out and back with the menu still open: still paused; close it: the clock goes on within 2 s.
- [x] (0.2.71, he confirmed 24 Nov) Map tracker: die, leave, open the next map: the loot block keeps the last map and says "Reading what it dropped…", then this map's loot; the window doesn't jump.
- [x] (0.2.71, he confirmed 24 Nov) Ctrl+D a Blood-filled Vessel with uniques: "Unique monsters" row ticked, the monsters under each listing, green ticks on ones with yours.
- [ ] (0.2.77) Atlas tree → Build my own: switching between goals (e.g. the two Many bosses) clearly changes the tree.
- [ ] (0.2.76) Atlas tree → Build my own: pick a goal (Boss rush, Raw currency…) and / or a mechanic; the tree, the coloured income bar, +% and Solid / Maths / Players badges show; changing Maps, build, altars, "Every map has" and Threads changes the tree; Save as my strategy works.
- [ ] (0.2.79) PoE 2: Ctrl+D prices in chaos / divines, a stash scan's total looks right (was in exalted shown as chaos).
- [ ] (0.2.79) My build: a PoB with loadouts ({1}, {2}) shows each stage's own gems and gear; levelling stages follow your act.
- [ ] (0.2.79) Map mods > Suggest from my build: sensible reflect advice for your skill.
- [ ] (0.2.79) A Simulacrum shows as its own run on the map tracker.
- [ ] (0.2.79) Crafting: "lock and reroll" routes cost a lock per try; check in game that a reforge / Scouring really takes the bench lock off.
- [ ] (0.2.79) Ctrl+D and F2 on a unique with versions (e.g. Bubonic Trail, Voices, a Foulborn one): its own version's price, or a range "by version"; stash worth doesn't jump from one.
- [ ] (0.2.79) Ctrl+D on a Twice Corrupted item finds twice corrupted ones; F2 on a copied fractured / unidentified (Tier N) item names the rule that really decides in game.
- [ ] (0.2.78) Maps page > Must have > Terror Shrines > Find maps like this on trade: maps listed, Open on the trade site shows the same search; add "at least 8" on Extra shrines; At most 120 chaos and Instant buyout only work.
- [ ] (0.2.75) Ctrl+D on The Fletcher and Atziri's Arsenal: about 1c "to sell now", up to a few c if you wait; The Feast: "Hardly sells".
- [ ] (0.2.75) Tiers: click any item: it opens under its step; Show / Hide / Only show 6+ change just that item; click it again to close. Dragging still works.
- [ ] (0.2.75) Tiers > Stacks of 6+: Orb of Transmutation (hidden in Red-Maps) > Show 6+ in this filter, F4: big stacks show.
- [x] (0.2.74, he confirmed 25 Nov: 20x Alteration shows) Tiers > Stacks of 6+: a list on top names the orbs your own edits hide; Remove this edit, F4, a big stack of Fusing shows.
- [ ] (0.2.74) My edits > Orb of Alteration > Edit > Only show 3+: the whole-item Hide is gone, F4, 3 or more show and 1-2 stay hidden.
- [ ] (0.2.74) Ctrl+D on The Pack Leader: "Doesn't sell, none sold recently" instead of 30c; The Doctor or Hope still shows a price.
- [ ] (0.2.74) Map tracker hides when the merchant tabs open (tracker top left), every time, and comes back.
- [ ] (0.2.74) Stash worth → Edit tabs on CURRENCY EXCHANGE STUFF: ticks right, change some, Save changes; the scan uses them.
- [ ] (0.2.71) Map tracker open in a map, tray > Restart editor: the tracker is back in the same spot with the same map, session, loot and stopwatch, the game keeps the keyboard, and the clock still pauses and goes on. Same with the cheat sheet or atlas window open. Not run on his PC yet (he was playing).
- [ ] (0.2.73) Stash worth > scan: Div cards under Div, fragments under Frags, as in game; the profile CURRENCY EXCHANGE STUFF still ticks the right tabs (the renamed ~price 5 chaos quad tab needs ticking again).
- [ ] (0.2.73) Tiers > Divination cards: "Only cards that really sell", slider at 5: 3 x The Lich hides; unticked, it shows; the list shows which cards don't count.
- [ ] (0.2.72) Map tracker in a map: skull with 50+, then the number, then "clear". Not read while the map info (top right) is covered or closed: the number greys out.
- [ ] (0.2.72) Open the map device / Atlas, the Ritual window, or the stash or inventory under the tracker: it goes away within about half a second and comes back when closed; the game keeps the keyboard; F9 brings it back early.
- [ ] (0.2.71) Cards worth line at 4c: 4+ The Master Artisan show (Ritual window too), 1-3 stay hidden; 4-5c singles (Hope, The Wolverine) show.
- [ ] (0.2.70) After an update that changes filters: a "was rebuilt after the update, press F4" bar on the main window. (Only when the filter really changed.)
- [ ] (0.2.70) In a map press Escape: within about 4 s the tracker says paused and the clock stops; close it: the clock goes on within about 2 s. Nothing pauses while playing; alt-tab and the skill tree still pause it.
- [ ] (0.2.69) Tiers → Threads with the line off: every Thread "always shows" except ones his edit hides (named, with Remove); after F4 a 2x Incursion Thread shows.
- [ ] (0.2.69) Ctrl+D on The Gambler (or another card few people trade): the price is what sellers ask (about 5c), with a line saying why; a Stacked Deck or Divine still shows poe.ninja's price.
- [ ] (0.2.69) Atlas tree page: mechanics show their minimap icons (red Breach hand, Legion crystal…), Threads only in costs.
- [ ] (0.2.68) What to farm today → I want to run: pick Ritual (and Ritual + Harvest): its own card first, mixes after; Clear goes back; clicking an idea opens it.
- [ ] (0.2.67) Atlas page → What to farm today: after a few maps with a tree "In game", "Your trees so far" lists it with div an hour, and the card for the same mechanics shows it.
- [ ] (0.2.67) When the pathofexile.com login runs out: a "Log in again" bar on top of the main window and on the tracker; maps meanwhile say "loot not read" in the history.
- [ ] (0.2.66) Ctrl+D on a Maven's invitation from Kirac: only the map check (Run / Don't run), no price.
- [ ] (0.2.66) Ctrl+D on a Chronicle of Atzoatl: its open rooms are listed, Locus / Doryani / Cradle ticked, listings found. Atlas page → One mechanic: Incursion shows with temple prices.
- [ ] (0.2.65) Atlas tree page → What to farm today: three cards with pictures, best maps, Threads cost; Why? explains; Build this tree opens Build my own with those mechanics; the choices (regular drops only, cheap Threads, one / two or more) change the cards.
- [ ] (0.2.65) Ctrl+D on Wickerman body parts (Blackened Lungs etc.): price window opens, the mod ticked, listings found.
- [ ] (0.2.65) Themes: each card's Divine Orb etc. looks like it does in game with that theme (NeverSink's own = red on white); gold dots on your own looks.
- [ ] (0.2.65) Settings → Phone: ntfy topic or Discord webhook → "Send a test message" arrives; a buyer whisper
  sends "Buyer: … · Fair price" while the game isn't in front; the buyer joining sends "… is in your hideout".
- [ ] (0.2.65) Watch my trade tabs → Check now twice (first only remembers); sell something → "Sold (or moved)" alert and a line under Sales.
- [ ] (0.2.65) Stats page on: open the shown link on the phone (same Wi-Fi); Windows Firewall prompt → allow private networks.
- [ ] (0.2.65) Chat commands: "@YourName !next" switches filter and loads it; !done, !start, !level work.
- [ ] (0.2.65) Atlas page: after a few maps with a tree "In game", that tree shows "≈ …c an hour · N maps".
- [ ] (0.2.65) PoE 2 filter active → F8 shows the PoE 2 route and moves on as you enter zones.
- [ ] (0.2.65) Crafting: an influence mod on a base without that influence lists "Awakener's Orb + a … item with this mod".
- [ ] (0.2.64) F2 reset button now says "Reset to base filter" and names the filter yours starts from (24 Nov: he may use his own filter, not NeverSink's).
- [ ] (0.2.62) Jewels with my mods: Tiers → Jewels → type "energy shield" → add it; after F4 an identified Cobalt jewel with % max ES is highlighted purple, others unchanged. F2 on an identified jewel: a "Jewels with my mods" box lists its mods → tick → Save to my jewel list. "2+" needs two of the mods. Change the look from the card.
- [ ] (0.2.61) F2 on Omen of Return (hidden with "Just this item"): the chip says "Only Omen of Return hidden" and a gold "Just this item" line says the rest of its tier still shows. `Source.only_base` (evaluate.rs) = the one BaseType an edit names.
- [ ] (0.2.61) Import a poe.ninja atlas tree (poe.ninja → Atlas Trees → open one → copy the link): it comes in whole. Price check on an empty slot / ground label now says "No item was copied: hold the mouse over the item itself…" instead of "That doesn't look like an item".
- [ ] (0.2.60) Import a poeplanner atlas link (e.g. from a mobalytics guide: right-click the tree link → copy → paste): the tree comes in (no option picks: poeplanner doesn't keep them). A mobalytics page link explains to use the poeplanner link instead.
- [ ] (0.2.60) Build my own: click any point on the tree → it shows at the top of the side panel (what it does, in your tree or not) with Always / Never; Never takes it out and the tree stays zoomed where it was. Search matches word starts ("ore" finds Ore nodes, not "more").
- [ ] (0.2.59) Atlas tree page → Add a strategy from a link → paste an Atlas Tree Planner link (atlas-blush-beta.vercel.app/#…): it imports with all 150 points and the options picked; "Open on Atlas Tree Planner" opens it again.
- [ ] (0.2.59) Find on the atlas: type a mechanic ("harvest", "ritual", "div") → every node for it lights up blue, including ones in its area and ones not taken ("harvest" found 1 before, 56 now). Shared word list `src/atlasGroups.ts` (same as Totals) + nearest area name.
- [ ] (0.2.58) Edit this tree → take points off → Save: no "This page hit a problem" (reading 'nodes'). Cause: the remembered step was past the end of the shorter tree for one render; `useStep` now clamps what it returns.
- [ ] (0.2.58) Edit this tree: zoom in, click points on and off; the view stays where you zoomed (it used to jump back to the whole tree on every click). AtlasTreeView skips the refit while `onPick` is set.
- [ ] (0.2.57) Build my own, Ritual + Pack size + Map mod effect: only Eater of Worlds (or only Exarch) nodes, never both, and the gold note under "3 · Your tree" says which; Always on Word of the Exarch switches to the Exarch side. Type "pack size" in "Find on the atlas": nodes ringed, Enter steps through them.
- [ ] (0.2.56) Build my own: Ritual only → every Ritual notable (Flexible Dogma, A Light in the Dark…) and no Sacred Flora totals; tick Pack size → pack size nodes join; scrolling over the tree doesn't scroll the page.
- [ ] (0.2.56) Map tiers: the Originator and Tier 16 rows say "Your edit wins: Rare Map (Tier 16)"; Remove it → the Originator look shows on the ground after F4. F2 on an Originator map: "Whole group" changes the Originator look on the Map tiers page; "Just this item" makes your own edit.
- [ ] (0.2.56) Map pictures: a plain T16 map shows the plain XVI art (not Veritania's); Map tiers → Special maps rows show conqueror / Elder guardian / Blighted / Valdo pictures; F2 on a conqueror map shows that conqueror's art.
- [ ] (0.2.55) Map tracker: run two maps; the clock keeps going while you play (only stops in the Escape menu / skill tree / alt-tabbed), and the loot box says "Last map · <name>".
- [ ] (0.2.55) When the pathofexile.com login runs out: the red message has a "Log in again" button on that page; after logging in, it carries on (Sell in bulk reads the stash again).
Everything below was built since GROBBS last tested and has only been checked with sample data. Tick items off
(move them to "Confirmed in game") as he reports back, and add new features here as they land.
Confirmed in game so far: 13 Dec (0.2.203): Ctrl+D on a reward window no longer walks him right ("ctrl+d works now"); 12 Dec (0.2.192): guide tree weapon set I red / II green, no line coloured between the two sets ("It works now"); 10 Dec (0.2.169): "What's a tier 3 Fate?" box on Challenges ("I like the way you've explained that"); 28 Nov (0.2.112): Buy asks for pseudo totals with empty boxes ("That looks much better!"); 28 Nov (0.2.105-0.2.106): copy / paste looks, look editor keeps your place; 23 Nov (0.2.53): F5 works outside the game, F2 works in game; basic Ctrl+D price check (trade search returned listings); 20 Nov: weapon + armour
windows work (totals, DPS/defences, build box in the right slot). He found them cluttered, so they were re-laid out.

**Sell in bulk (23 Nov, released in 0.2.52):**
- [ ] Money → Sell in bulk: your groups show with item pictures (after a Stash worth scan, or "Read my stash again").
- [ ] Tick a few essences or currency: the basket shows the total, and per item what to type. Right-click one in a public
  premium tab → Exact price → type it (e.g. 43/12, chaos): the trade site shows the right price each.
- [ ] "Check live prices": the live rate shows under each item; lifeforce says "too far off: kept poe.ninja".
- [ ] Highlight in stash lights up the basket's items; Copy post gives a sensible Discord post.

**Saved looks, switch edits off, share packs (23 Nov, released in 0.2.51):**
- [ ] F2 on a highlighted item → "+ Save this look" → name it "My chase look": it appears as a label button.
  F2 on another item → click it: that item gets the same look after F4.
- [ ] My edits → My saved looks → Change "My chase look" (e.g. beam colour), Save: every item using it changes after F4.
  Rename it: the gold tag on those edits shows the new name. Delete it: the items keep their colours.
- [ ] Batch mode: pick "Saved look" for an item (or "A saved look…" for all), Save: they take that look.
- [ ] My edits: click the green switch on an edit: it greys out, "Off · not in the filter"; after F4 the item is back to
  NeverSink's look. Switch it on again: your edit is back.
- [ ] Filters → Share with friends → Copy share code, paste it into the "Use a friend's" box: it shows the summary;
  "Add as a new filter" adds a copy (downloads that strictness) and switches to it. "Save as a file…" / "Open a pack
  file…" do the same with a file.

**Tiers: step conditions, jewels first (23 Nov, released in 0.2.46):**
- [ ] (0.2.49) Ctrl+F opens the search box: pick an item and its edit panel opens; type "hide normal 2h swords"
  and Enter: the editor works out the change and asks "Do it?".
- [ ] (0.2.50) F2: one gold "Modify this rule" button inside the Shown by box; the box glows gold on hover.
- [ ] (0.2.50) Map tracker starts a run in memory maps (Rewritten Distant Memory) and boss fights (conquerors, Maven).
- [ ] (0.2.49) Map tracker shows everything without scrolling (grows and shrinks with what it shows).
- [ ] (0.2.49) Ctrl+D "sells for about" sits near the 3rd cheapest listing.
- [ ] (0.2.48) Ctrl+D: resist / life total rows show a T badge; a unique opens with its own numbers; "Instant buyout
  only" can be clicked off ("Any seller") and back on, then Search again.
- [ ] (0.2.48) F2 on any item: a "Shown by" box names the Tiers section and step (with its conditions); click opens it.
- [ ] (0.2.48) Find page: typing "quality gem" lists the Tiers gem sections under the items.
- [ ] (0.2.48) Map tracker: A+ makes it bigger (text and window), A− smaller; it stays that size next time.
- [ ] (0.2.48) An unidentified unique in a map shows "low – high" in the tracker and counts the low price.
- [ ] (0.2.47) F2 on an unidentified rare on the ground (e.g. Twilight Regalia) says Rare, not "the only unique …".
- [ ] (0.2.47) Tiers → Corpses: every corpse shows its price. Tick "Hide items here worth under", type 5:
  cheap corpses get struck through; after F4 a single 1c corpse is hidden but a stack worth 5c+ still shows.
- [ ] (0.2.47) Ctrl+K → "quality gems" → Enter opens Quality and level gems.
- [ ] Pictures on Heist items, flasks, cards and league items (arrive with the next price download, no release needed).
- [ ] (0.2.47) Tiers menu: group names in gold capitals with a line.
- [ ] Tiers menu: new groups Flasks and gems, Heist, League items; Uniques shows 6-link / corrupted / 6-socket steps.
  Quality and level gems → "Level 20, 20% quality" → click "quality 20+", set 18: 18% level 20 gems show after F4.
- [ ] Currency step → + Add a condition → Stack size 5: only stacks of 5+ get that step's look.
- [ ] Tiers → Gear: the menu lists 17 gear sections (Influenced gear, Crafting bases, Sockets and links…), each with a
  picture, and every step has a plain name. Crafting bases → "Tier 1 bases, item level 86+" → click "item level 86+",
  set 84: item level 84 Crystal Belts / Conquest Lamellars now show with that look after F4.
- [ ] Gear + Add a condition → "Number of mods" on a Rare gear step: only identified rares with that many mods match.
- [ ] Tiers → Abyss jewels: every step shows a picture and its conditions as chips. Click "item level 86+" on
  "Rare, very high item level", change it to 84, Save: the chip turns gold. Press F4; a rare abyss jewel of item level
  84–85 now gets that step's look. "Back to NeverSink's" in the same box undoes it.
- [ ] Tiers → Jewels → "Rare jewels" → + Add a condition → Item level, set it to 75: rare Cobalt/Crimson/Viridian jewels
  below 75 stop showing in maps.
- [ ] + Add a condition → "Number of mods" on a step: only identified jewels with that many mods match.
- [ ] Cluster jewels: change "up to 8 passives" or the item level on a Large step; Cluster jewels show their picture.

**Log in with pathofexile.com (22 Nov, released in 0.2.43):**
- [ ] Wealth page → click your account name (top right of the stash card) → **Log in with pathofexile.com**: a window
  with the website's login opens; log in; it closes by itself and the page says "Logged in as Name#1234" and loads tabs.
- [ ] Clicking it again later logs in at once (the window may flash and close).
- [ ] Settings → Map tracker → Loot per map shows "Logged in to pathofexile.com".

**Clearer sidebar, hotkeys explained, Price check page (22 Nov, released in 0.2.44):**
- [ ] Sidebar reads well: Your loot filter · How items look · Your changes · Build and gear · While you play · Money,
  each with a line saying what's in it. New names: Price tiers, Unique finder, Game windows, Map mods, Atlas tree,
  Price check, Stash worth. Hover a page: the hint makes sense. Anything still confusing?
- [ ] Home → "In game" card: 12 keys in three groups, each with a name and how it works. Clear to a new player?
- [ ] Price check page: steps make sense; your saved searches show; **Go live** / ✕ work; the four Settings buttons
  open the right part of Settings (and Map mods).
- [ ] Settings → Hotkeys and Help → "What each key does in game" use the same words as Home.

**Map tracker pauses by itself, clearer key wording (23 Nov, released in 0.2.45):**
- [ ] Enter a map and play normally for 10 s (nothing open). Then press Escape: within ~2 s the tracker says paused
  and the clock stops; close it and it goes on. Same with the passive tree.
- [ ] Alt-tab to another program for a few seconds: the clock stops; back in the game it goes on. Clicking the
  tracker window itself doesn't stop it.
- [ ] Home → "In game" card and Settings → Hotkeys: does each key now say plainly what it does (F2 especially)?
- [ ] Log in with pathofexile.com: the window shows the website's login page (no grey box, nothing frozen after).
  Tick Remember me; it should offer to save the password, and next time fill it in.
- [ ] Ctrl+D price window isn't cut off on the right (it was while the app was frozen).

**Map tracker: menus, loot, div per hour (22 Nov, released in 0.2.42):**
- [ ] Settings → Map tracker → **Set up**: click it, click into the game within 5 s with nothing open. Then in a map,
  open the passive tree: within ~2 s the tracker tag says "paused" and the clock stops; close it and it goes on.
- [ ] Same with the Escape menu. If it doesn't stop: press **Escape menu**, click into the game and press Escape
  within 5 s, then try again.
- [ ] Nothing pauses by mistake while playing normally (flasks, skills on cooldown, big fights, inventory open).
- [ ] Loot: run a map and portal out; within ~10 s the tracker shows "Last map" / "This map" with a total, the colour
  bar and the best drops. Portal back in and out again: the second visit adds to it. Totals look right?
- [ ] Session line shows maps · chaos · a map · **div / hour** after a few maps; Play tools → Map runs shows the
  bar, loot and best drop; clicking a map lists everything by kind.
- [ ] Settings: unticking a kind hides it from the list (still in the total); "List an item from N chaos" works.
- [ ] Tracker shows "NerfDis · level 91" instead of the old XP line; This session counts the same maps as Today.

**Crafting jewels and cluster jewels (22 Nov, not released yet):**
- [ ] Build window → Jewels tab: every non-unique jewel (clusters, Cobalt etc., abyss jewels) has a Craft button.
- [ ] Craft on his Large lightning cluster: the Crafting page opens on "Large Cluster Jewel: Lightning Damage" with
  Overshock, Thunderstruck, Widespread Destruction and the life regen planned; the "Start from…" box names the
  enchant, 8 passives and item level 50+; "How to make it" lists routes cheapest first (no bench / essence steps).
- [x] (0.2.40 fix) Cobalt Jewel, lightning cast speed + energy shield in the plan: the Plan box now lists Harvest
  reforge Defence first, then "Alteration + Regal Orb + Exalted Orb" and "Alteration + Regal Orb", all cheaper than
  Chaos Orbs. **Confirmed in game 22 Nov** (Harvest reforge Defence cheapest, then Alteration + Regal, Chaos near the
  bottom). Small mismatch for later: the Plan list says Harvest Defence 1 in 149 / ~198c while the "How to make it"
  panel says 1 in 174 / ~230c for the same step.
- [ ] Do the odds feel right next to Craft of Exile for a cluster he actually crafts? (Weights and mod counts were
  matched against Craft of Exile on 22 Nov.)

**Play tools (22 Nov, released in 0.2.39):**
- [ ] F8 levelling window: opens over the game without taking focus; moves to the next step when you enter a zone;
  ‹ › arrows; quest reward lines name your build's gems; "Type it" puts the gem search in a vendor's search box.
- [ ] Levelling options on the Play tools page (league start, bandits, jump to act) keep your place.
- [x] F9 map tracker: timer, maps per hour, deaths, Done button (**confirmed in game 22 Nov**, Park T16). Still unchecked:
  a Ctrl+D map check just before shows that map's mods; portals back in counted.
- [x] ~~XP per hour~~: showed 0 in his test. pathofexile.com no longer sends a character's experience (checked live
  22 Nov: get-characters and get-items only give name, class, league, level, lastLoginTime), so XP per hour was removed;
  the tracker shows "name · level N" instead.
- [ ] Stopwatch start / pause / lap / reset.
- [ ] F10 searches: clicking one with the stash or a vendor open puts it in the search box (and nothing happens in
  game when no search box is open). Your own searches can be added on the Play tools page.
- [ ] Wealth → Worth selling → "Highlight in stash" lights up those items.
- [x] F11 opens and both tabs work (22 Nov). He asked for game pictures and a better layout: done as look A (he picked it
  from three mock-ups): oil pictures, coloured Syndicate divisions, reward cards with pictures, cost in chaos/divine.
- [x] F11 look A (confirmed 22 Nov, he asked for oil names too: added): pictures show for oils and most Syndicate rewards; ticking oils lists recipes that use them
  ("you have 2 of 3", missing oils faded); marking cells sticks; added pictures show as tabs.
- [ ] Map tracker window scrolls when its content is taller than the window (the session summary used to be cut off).
- [ ] Notes window (set a key first) saves as you type; Esc gives the game back its focus.
- [ ] Alt+W opens the wiki page of the item under the mouse.
- [ ] None of F8-F11 / Alt+W / Alt+R clash with his other tools (Settings → Hotkeys to change or clear).
- [ ] Crafting: plan 2+ mods → "Crafting search" lights the item up in the stash when one rolls (any / all); "Add to my
  searches" puts it in F10. Verdict line under "How to make it"; "Or just buy one" works without a copied item.
- [ ] Trades: price line on a whisper looks sensible; **Show in stash** box lands on the right square (normal and quad tab).
- [ ] Ctrl+D on a map: "Safe to run" / "Don't run" with the reroll hint.
- [ ] Session summary in the tracker after a few maps; levelling trials count, "Trial in this zone", lab link, res reminder.
- [ ] Wealth: Check your prices, Divination cards, price alert pops up over the game when it crosses.
- [ ] Alt+R on an Eldritch altar picks top/bottom sensibly; on a remnant flags your can't-run mods; on a Ritual/reward
  screen lists prices. (Reads the screen: tell me what it got wrong.)
- [ ] Play windows hide while in a map and come back in town.
- [ ] Blight oils tab (F11) and the exchange check on Play tools.

**Next test session (planned 21 Nov night, for 22 Nov).** Walk him through it a few at a time, between maps.
Latest release is 0.2.155 (22 Nov, adds jewel Alteration + Regal routes and clearer Syndicate rows; 0.2.40 added jewel and cluster crafting, cheat sheets look A, scrolling play windows; 0.2.39 added the Play tools + QoL wave 2 above); everything below is in it (0.2.38 added fixed base mods hidden, mod source badges, docked price window).
**He plays on the installed release** (`%LOCALAPPDATA%\PoE Filter Editor\poe-filter-editor.exe`), not the dev
editor, so unreleased things (e.g. Settings → Main window look) only reach him after a release.
**22 Nov results:** 1. Grouped layout, low confidence and Dragon Turn +57 seen working; he wanted low confidence more
obvious → now a solid red badge and a red-tinted price box. Flat layout not tried yet. 2. Batch mode works; the small
box was cut off → it now sizes itself to fit. 3. Guild stash not tried yet. 4. Main window look missing because it
isn't released. Also: the "search straight away" setting reworded ("Search rares and gear straight away too" + a
plain explanation underneath). Flat layout confirmed. He picked menu mock-up A (six small groups, each with a
"what's in here" line) with C's colours (blue = filter, amber = your changes, green = playing, purple = money and
items) and Settings mock-up 1 (side menu: Hotkeys, Price check, Trading, Maps and area, Looks, AI). Both built
22 Nov, in 0.2.37. Group colours only show in the Colourful look; the calm looks keep gold/grey headings.
Price window: he wants Awakened PoE Trade as the template, made nicer: everything needed one click away (nothing
behind "More"), the item's own picture, currency icons, game icons everywhere. Round 2 mock-ups (answer first, chips,
strip, ladder…) passed over. Built 22 Nov, in 0.2.37: three new looks (Style button / Settings → Looks):
**Awakened** (item picture + filter chips under it: base only, ilvl band, Vaal-orb corrupted toggle for uniques, and
the "Also searching for" filters shown as chips; stats; Search; price; listings; bottom bar with icons: Trade site,
Craft, Save search, Saved, Style, Layout, Report), **Awakened + price** (adds a price bar under the item with
cheapest / typical / listed tiles) and **Awakened tooltip** (same inside the game's tooltip frame). Also: exalted
orb picture on exalt prices, orb pictures in the market tiles (Split look too). Next: he tries them in game and
picks one (then maybe make it the default and drop the looks he doesn't use). 22 Nov after 0.2.37: **Awakened +
price is his favourite so far** (not final). Base mods with no roll range (same on every item of that base, e.g.
Cogwork's four) are now hidden behind "4 base mods the same on every Cogwork Ring · show", like Awakened's "Show
hidden" (`hide_const_roll`); only when the copy had ranges (advanced copy), never ticked ones or maps. In 0.2.38.
**Mod source badges** (22 Nov, in 0.2.38): like Awakened's tags, a coloured badge (with the game's little icon from
`public/mod-icons/`, copied from Awakened's repo) after any mod that needs something special: Exarch / Eater (eldritch),
Essence, Delve, Veiled, Incursion, the six influences, Infamous, Rare only, Synthesised, Corrupted. Read from the
advanced copy's "{ … Modifier "name" }" heading (`mod_source` in core/src/trade.rs, Awakened's name lists);
`StatFilter.source`. Crafted / fractured / foulborn tags now coloured too. Eldritch implicits are never hidden as
"fixed base mods". **Docked price window** (22 Nov, in 0.2.38): like Awakened, the Ctrl+D window opens at the top
of the game beside its side panel, every time: just left of the inventory when you price check on the right half of
the game, just right of the stash on the left half (panel = game height × 370/600, Awakened's figure;
`place_beside_panel` + `TRADE_DOCK` in lib.rs keep that edge when the window grows). Falls back to beside the mouse
when the game window isn't found. Check in game: the window's spot, and that it doesn't cover the inventory.
1. Price window (Ctrl+D on a rare): stats in groups (Minimum rolls, Prefixes "1 of 2 used", Suffixes...); More → Layout
   → Flat gives one list with a tag on each row. An item with under 5 listed shows amber "low confidence".
   Cogwork Ring (Dragon Turn): Intelligence reads +57 (not +46).
2. Batch mode: F3, Ctrl+C a few items (small box says "Added"), F3 again, pick Hide/Highlight, Save, F4.
   After any filter change: "✓ Saved … · Undo" note at the bottom; Undo puts it back.
3. Wealth page: tick "Include my guild stash", scan: "Guild · …" tabs appear in the list and the total.
4. Settings → Main window look: try Colourful, Calm, Tooltip Gold, Mono Amber; pick a favourite. Small grey text easy
   to read on every page? Home page + Ctrl+K search feel easier?

**Batch mode (21 Nov, in 0.2.36)**
- [x] (Confirmed 24 Nov: "all of them work".) 0.2.63: corruption implicits in Ctrl+D (ticked, Corrupted tag); Stacks of 6+ Tier 5 on Blasting sticks; F2 reset button.
- [x] (Confirmed 24 Nov: "threads worked".) Tiers → Maps → Threads: hide Threads worth under N, stacks count at their total worth.
- [x] (Confirmed 24 Nov.) F2 → Hide → "Just this item" on Omen of Return: hidden on the ground in Red-Maps (shows only with the filter off). The Ritual favours window keeps an item's old look until it's closed and reopened (game behaviour, he saw it still bright there).
- [x] (Confirmed 22 Nov, "seems good".) Box was cut off at its fixed 250×64 size; it now fits itself to its text
  (in 0.2.37; check the box shows its close button and whole second line).
- [ ] Press F3 in game: the editor no longer pops up over the game; a small "Batch mode · N items" box shows instead
  (drag it anywhere, it remembers). Ctrl+C items: it says "Added: …" or "Already listed: …". Press F3 again: the
  editor opens on Batch mode with the list. Each row says what the filter does now ("now Hidden"); hidden items start
  on Highlight, shown ones on Hide; "Leave as is" takes it off with no edit. Save, then F4.
  Code: the list lives in the app (`BATCH_LIST`, `batch_list` / `batch_forget`), so switching pages loses nothing;
  window label "batch" (`BatchWindow` in src/Batch.tsx). Uniques are told apart by name.

**Tiers page and build window (21 Nov, after 0.2.33)**
- [ ] Tiers: every tier now has a plain name (e.g. cluster jewels "Large, 8 passives (best item level)", uniques
  "Could be worth something (several uniques share the base)", currency "Tier 2 · about a Divine Orb", "New items, not
  tiered yet" for NeverSink's restex safety net). Viscera / Essences / Delirium orbs say why there's no tier 1
  (NeverSink comments it out: nothing is worth that much).
- [ ] Jewels page: after "Show them" on corrupted rare jewels, "How they look" opens the look editor (saves as a
  "Style: Corrupted Rare every Jewels" edit; Back to NeverSink's removes it).
- [ ] Build window (F6): rare/magic gear has a "Craft" button: opens Crafting with every mod planned, from a fresh base at
  item level 86 (PoB copies say item level 1). Not on uniques, flasks or jewels.

**Price check (Ctrl+D)**
- [ ] Awakened ideas (21 Nov, after 0.2.33): price a unique with rolls (mods ticked, minimums a little below yours,
  "Not corrupted" in "Also searching for"); an anointed amulet (the anoint ticked); a rare cluster jewel (passive count
  and the small-passive line ticked); a magic utility flask (searches that flask base only); a heist blueprint or
  contract (area level, wings); an influenced item (an "Influence" row to tick; "As a base" ticks it). Open "Also
  searching for" and check it reads right.
- 21 Nov polish (impeccable): armour/ES rows no longer repeat "(at 20% quality)"; Save search sits beside the Search
  button; the small links (trade site, Craft this, Saved searches, Style, Something's wrong?) share one footer row;
  Compare look: listings no longer in a cut-off inner scroll box (the window scrolls), "Like yours / Also has" mods
  line up in a column. Tick boxes drawn dark/gold to match (were browser-white); unsearchable mods under their own
  "Not searchable" heading, lined up with the rows.
- [ ] "min: exact / −10% / −20%" buttons change the results, and the picked one stays highlighted.
- [ ] Your gear's mods in the build box show real numbers, not "(60-80)". (New layout: he said it looks tidier.)
- [ ] "Search trade" on a tall window (e.g. Duskdawn): prices appear and the window scrolls to them.
- [ ] Roll bars and "T3 range 6–11" numbers look right; tier badges coloured. (Roll bars confirmed 20 Nov.)
- [ ] Every Ctrl+D shows a trade price straight away (uniques, corpses, gems too) in the big box at the top.
      (Confirmed 20 Nov for a unique, a unique belt and a gem.)
- [x] (Confirmed 21 Nov.) A search with nothing listed: "Which stat to untick?" lists what each stat left out would find; clicking one searches.
- [x] (Confirmed 21 Nov.) Cogwork Ring: "Prefixes · up to 2", "Suffixes · up to 4", open prefix / suffix counts right.
- [x] (Confirmed 21 Nov: Woe Buckle base search, 3 listed.) "This item / As a base" tabs (Awakened-style): "As a base" shows on fractured / influenced / synthesised items, magic jewels, cluster
      jewels and unfinished gear of item level 82+, says why, and the prices look like Awakened's base search. Not on
      finished items (crafted mod, 20% quality, corrupted). Magic items keep only their tier 1-2 mods.
- [x] Price window rows read in game order (confirmed 20 Nov).
- [ ] Price window: small headings "Prefixes · up to 3 on an item", "Suffixes", "Totals", "Implicit", "Open slots".
- [ ] Bulk: likely price fixers hidden ("N likely price fixers hidden · show"), judged against poe.ninja's price.
- [ ] Rares wait for Search: move the mouse onto Search to search; changing a stat clears the prices. Uniques/currency still instant.
- [ ] Bulk items (e.g. Stacked Deck): big price = poe.ninja (about 3c), market-price row in the list, fixers marked "low stock",
      "Only sellers with at least N in stock" works; repeat item listings show "× N".
- [ ] Related items panel beside the price window: lifeforce, fragments, invitations, boss keys.
- [x] Wealth "By tab" works (confirmed 20 Nov).
- [x] Maps: a mod ticked on the Maps page shows in red on Ctrl+D and the stash search hides those maps (confirmed 20 Nov).
- [ ] Unidentified rares like "Fated Composite Ring" price as "Composite Ring" (no "Unknown item base type").
- [ ] Maven's chisels: side panel lists the other chisels; offers show (paid in divines).
- [x] F2: Show / Hide / Minimap work; Show brings items back with NeverSink's look (confirmed 20 Nov), "More options" fold works (design may change).
- [ ] F2 card: chips and "Change this look" button; no NeverSink jargon box.
- [ ] Main window item panel (Find): one sheet, two columns, nothing folded.
- [x] Price box tiles "YOUR N" / "EACH" with orb icons and "N items = 1 divine" (confirmed 20 Nov).
- [ ] Menu icons: each page has its own colour tile (Find blue, Tiers coral, Wealth gold…), page title matches.
- [ ] New Clean glass look: opens bigger and remembers its size; pages fade in; Wealth tiles look right; nothing broken on other pages.
- [ ] Unidentified unique (e.g. Karui Sceptre): no false tier 1 / divine sound; the "Could be one of N uniques" list shows in F2 and Ctrl+D.
- [ ] Jewel "Open prefix/suffix" never says more than 2 free; reduced-mod rolls (curse effect) show the right high/low.
- [ ] Rare/magic map: priced by tier + drop bonuses (Atlas Drops, Rarity, Pack Size, More Currency…), shown as
      tick boxes; the price looks sensible next to Awakened's. (Tier-only price confirmed 20 Nov.)
- [ ] "Something's wrong?" saves a report (he'll mention it in chat; check the reports folder).
- [ ] Settings → Price check: turning off the build comparison / roll bars hides them.
- [ ] Prices shown in chaos and divines with orb icons; bulk "1 div ≈ N items".
- [ ] Transfigured gem: searches without "Unknown item base type".
- [ ] Foulborn / mutated unique searches correctly.
- [ ] Ctrl+D on an invitation / Shaper or Elder fragment / Maven's Writ: the set (with total), parts and boss drops
      show with prices at the bottom of the window.
- [ ] Save search, Saved searches list (Run / Live / delete); a live search pops up new listings with a Whisper button.

- [x] (Confirmed 21 Nov, matches PoEStash.) Build window (F6) / My build: gold "Buy" opens the trade site in your browser with the item's mods filled in, and
      says how many are for sale ("any 3 of 4 mods" when it had to loosen). Try a rare, a cluster jewel, Watcher's Eye.
- [x] (Confirmed 27 Nov: "it works now, instant buyout opens".) 0.2.92: Buy (My build / F6), Buy base and Unique finder trade links open with "Instant Buyout" already picked.
- [x] (Confirmed 27 Nov: "it works, alternatives show up".) 0.2.93: My build with the new "Scion KF levelling (PoB code).txt": "Alternatives in this build" at the bottom of Gear and gems lists the corrupted Tabula Rasas, Skin of the Loyal and Goldrim (plus the guide's spare flasks / jewels); Buy on a corrupted Tabula opens the trade site with "+2 to Level of Socketed Projectile Gems" and Corrupted set.
- [ ] Ctrl+D on a cluster jewel in game finds listings (it searched the wrong category before 21 Nov).
- [x] (Confirmed 21 Nov: gems incl. 21/20 and supports.) Build window (F6) / My build: "Price" on a gear item, flask or jewel, or a click on a gem, opens the price window for it
      (Duskdawn as Maelström Staff, rares with their mods ready to search). Jewel mods no longer show "Has Alt Variant Two".

- [x] (Confirmed 21 Nov.) Price check on gear with resistances: "total Elemental Resistance" and "total to Chaos Resistance" ticked, fire /
      cold / lightning totals there to tick, no single resistance mods left in the list.

- [ ] Ctrl+D on a timeless jewel (Brutal Restraint): seed line ticked, prices for that exact seed; "any conqueror" row works.
- [ ] Price window: "This week" line with ▲/▼ % under the price for currency, cards, uniques… (after the price file updates).

**Crafted chaos (21 Nov, 0.2.18)**
- [x] (Confirmed 21 Nov.) Ctrl+D on gear with a crafted "X and Chaos Resistances": "+N% total to Chaos Resistance" is there to tick.

**Crafting routes (21 Nov, 0.2.32)**
- [ ] Crafting with a copied item: "Plan this whole item" puts its mods in the plan. "Searing Exarch Item" / "Eater of
      Worlds Item" no longer count as suffixes.
- [ ] "How to make it" (left column) names the cheapest route; "Compare all N routes →" opens the wide panel: routes
      sorted Cheapest / Fewest clicks / Safest, each with cost (chaos + Divines), clicks, risk; click one for its steps,
      "N other ways" per step. "Or just buy one" → Check the price searches trade and says if buying is cheaper.
- [ ] In game: the 3.30 bench lock ("1 Prefix Modifier cannot be changed") survives a Harvest reforge and an Orb of
      Scouring (routes marked "check in game" depend on it). Also: does Chaos Orb keep locked mods?
- [ ] In game (if he tries Eldritch): one Lesser Eldritch Ember alone makes prefixes dominant; how many mods an Eldritch
      Chaos Orb adds.

**Corrupted jewels (21 Nov, 0.2.31)**
- [ ] Tiers → Jewels → Jewels: a "Corrupted rare jewels" card; Show them / Hide them / Back to NeverSink's; after F4,
      corrupted rare Cobalt / Crimson / Viridian jewels show highlighted.
- [ ] F2 with "Only corrupted ones" ticked: a gold note says to pick a colour or Hide (ticking alone saves nothing).

**Local stats fix (21 Nov, 0.2.30)**
- [ ] Ctrl+D on Xirgil's Crank (or any staff/weapon with +maximum Energy Shield): ticked rolls find listings again.
- [ ] Gloves with "increased Attack Speed" (e.g. Phoenix Clutches) find listings with that roll.

**Flask quality + jewels on Tiers (21 Nov, 0.2.28)**
- [ ] Ctrl+D on a flask with quality over 20% (e.g. 26%): a ticked "Quality: 26%" row; the search finds 26%+ flasks.
- [ ] Tiers page: a Jewels group (Jewels, Cluster jewels, Cluster jewels (cheap), Special jewels) with jewel pictures.

**Corrupted only + frame fix (21 Nov, 0.2.27)**
- [ ] F2 on a corrupted item (e.g. a corrupted rare Cobalt Jewel): an "Only corrupted ones" tick; highlight with it ticked:
      corrupted rare jewels show, ordinary ones stay hidden.
- [ ] Editor window has only the gold title bar (the Windows one is gone; the saved window state no longer brings it back).
      21 Nov: he still saw both, but was running 0.2.24 (the fix is in 0.2.27): check after "Restart to update".
- [ ] General polish (after 0.2.27): name shows once (gold title bar; the sidebar no longer repeats it); pages use up
      to 1280px and sit centred beside the sidebar on wide windows; every tick box in the app is dark with a gold tick.
      (In 0.2.28.)
- [ ] Tiers page polish (after 0.2.28): the "?" help opens under the heading in normal letters (was squeezed beside it
      in small caps); help boxes everywhere have a soft gold frame; tiers aren't a box inside a box; item chips show as pills.
      (In 0.2.29.)
- [ ] "Polish everything" pass (21 Nov, released after 0.2.29): card headings one size everywhere (ones beside a
      button were smaller: Filters, My edits, Batch, Prices, Wealth); hint text in empty boxes easier to read; Help says
      "Filters" (not "Profiles"/"Built on"), adds price check + crafting answers and every hotkey; Atlas page opens at the
      top (the step list used to scroll the whole page down to the current step); Maps wishes three per row (labels no
      longer wrap); Levelling gear main skill box fills its row; Themes: the one in use reads "✓ In use on …"; Presets
      tiles flatter; F2 "Pick a sound…" link gold instead of web blue; F7 strategy picker shows the whole name.
      Dev: preview-app.html now has sample data for Presets, Themes, Levelling gear and Prices; `await __go("Themes")`
      in the console opens a page.
- [ ] Home page, calmer sidebar and Ctrl+K search (21 Nov, in 0.2.32): the editor now always opens on
      **Home** (your filter, recent changes, prices on/off, build, atlas strategy, crafting, and the in-game hotkeys;
      "Reload in game" button). Alt+← still goes back to the page you had open last time. Sidebar: Home, then two
      groups ("Your filter", "Playing"), Settings + Help pinned at the bottom; only the gold in-game keys show (Ctrl+1…9
      still work, listed in each item's tooltip). **Ctrl+K** (or the Search button) finds items (opens them on Find,
      ready to change), pages and Help answers. Check: does it feel easier? Is anything missing on Home?
      Undo: Home.tsx / Search.tsx are self-contained; App.tsx MENU/BOTTOM hold the sidebar.
- [ ] Price window clean-up, every style (21 Nov, in 0.2.33): window 480px wide so long mods fit on one line;
      price box reads "sells for about" with "20c to 1 div · 32 listed"; unticked stats fade back; each stat keeps its
      tier and roll bar plus the roll range (no "high roll" words); headings without hints (hover for them); small
      "This item / As a base" switch; no "Instant" tag on listings; item level column only when levels differ;
      footer = Open on the trade site · Craft this · More (saved searches, Style, Something's wrong?).
      **New setting, on by default: Settings → Price check → "Instant buyout only"** (trade status "securable",
      checked on the live site: Stygian Vise 7,029 vs 7,913 listings). GROBBS dropped the "Quick look" style idea:
      roll ranges matter for most rare/unique prices. (In 0.2.33.)
- [ ] "Saved" note + less reading (21 Nov, in 0.2.34): after any change to the filter, from any page or F2, the
      editor shows a small note at the bottom: "✓ Saved <what> · Press F4 in game to see it · Undo". It fades after a
      few seconds (stays while the mouse is on it); Undo goes back one change and reloads the open page. (Rust: every
      change goes through `remember()`, which now emits `filter-changed` to the main window.) Long explanations at the
      top of Filters, My edits, Themes, Prices, Maps, Atlas, Crafting and Settings cut to one line; the detail moved
      into the "?" next to the heading.
- [ ] Price window: two layouts + low confidence + Cogwork numbers (21 Nov, in 0.2.34). 22 Nov: Grouped, low
      confidence, +57 Int and Flat confirmed in game; low confidence changed from amber to red (in 0.2.37).
      **Grouped** (default): headings Minimum rolls · Defences (at 20% quality) · Totals (all mods added up) · Base mods
      (implicit) · Prefixes "1 of 2 used" · Suffixes "3 of 4 used" (open-slot rows sit inside their group, "1 open
      prefix · room to craft") · Base and item level · For sale now. **Flat** (like Awakened): no stat headings, a tag
      on each row (total, base mod, prefix, crafted prefix, suffix, open slot, 20% quality); mods already counted in a
      total (resistances, life, mana, attributes) tucked behind "N mods are inside the totals · show". Switch under
      More → "Layout", or Settings → Price check → "How the stats are listed". Fewer than 5 listed: amber
      "low confidence · only N listed" instead of "sells for about" (his Dragon Turn showed 45 div from 1 listing;
      live check: ~55 similar rings, 50c–3 div). Cogwork Ring: mods marked "— 25% Increased" in the advanced copy now
      use the in-game numbers (+46 Int → +57, range 53–62); GROBBS rejected splitting Totals into Resistances / Life.
- [ ] Wealth: guild stash (21 Nov, approved and released in 0.2.35).
      Wealth page → "Include my guild stash" (off by default: guild items aren't always yours). On: the guild's tabs
      join the tab list as "Guild · <name>" (stored at index 1000+ so they never clash with your own), and scans,
      scan profiles, earnings tabs and Find in stash use them like any other tab. Off: they leave the list, profiles
      and earnings tabs. Checked live 21 Nov: his login reads the guild stash (3 tabs: normal, currency, quad).
      Endpoint: character-window/get-guild-stash-items (same POESESSID and rate limits as get-stash-items).
- [ ] Design review fixes + main window looks (21 Nov, in 0.2.37). Whole-app impeccable critique scored 28/40
      (saved in .impeccable/critique/). Done from it: small grey text readable everywhere (--muted lifted), faded
      price-window rows and roll ranges clearer, no labels under 11px; wording (Setup says Filters, atlas key says
      Atlas page, "More > Style/Layout", Help shows his own hotkeys, "Rebuild filter", "Save report" not "Save for
      Claude"); calmer stash sign-in panel. GROBBS kept F2 and the rare price check as they are (Awakened also waits
      on rares). "Sign in with Path of Exile" (GGG OAuth) isn't possible: GGG isn't taking new app registrations, and
      guild stash access would need a special request. **Settings → Main window look**: Colourful (old), Calm (plain
      menu icons, gold for the current page, Home leads with the filter), Tooltip Gold (game tooltip frames, bronze,
      Fontin headings) and Mono Amber (plain greys, amber accent). Main window only; the overlays keep their own looks.
      GROBBS is a visual learner: show design options as mock-up pictures.

**Frame + fixes (21 Nov, 0.2.24)**
- [ ] Editor window: no Windows title bar, a gold one instead; drag it to move, double-click to maximise, the three
      buttons work, close hides to the tray; the window still resizes from its edges and snaps to screen sides.
- [x] (Confirmed 21 Nov, "compare works".) Compare look after a search: each listing shows its mods in green / red / blue.
- [ ] 0.2.25: Compare splits each listing into "Like yours" (green/red/blue) and "Also has"; the Crafting item card
      has the fracture symbol (or influence symbols) at both ends of its title, like the game.
- [ ] Settings → Price check: a small picture of each look; clicking one picks it.
- [ ] Crafting with a copied item: base picture on the card; fractured mod has the fracture icon and a note; a crafted
      mod (⚒) opens its bench cost; "Aspect of the Spider" shows how to get it (beastcraft).

**Looks + sidebar (21 Nov, 0.2.23)**
- [ ] Ctrl+D → "Style: Classic ›" at the bottom switches the look (Tooltip, Split, Compare, Price first) and it sticks;
      Settings → Price check has the same choice. Compare: each listing's mods green (better) / red (worse) than yours.
- [ ] Sidebar: group headings easy to read; in-game keys beside My edits, Batch mode, My build, Atlas, Prices, Filters
      (they follow what you set in Settings); hovering a page shows its Ctrl+number.

**Crafting page (21 Nov, 0.2.20)**
- 21 Nov polish (impeccable): the mod list column is wider (fewer mods wrap); "per Chaos Orb" labels the odds
  column beside each Prefixes/Suffixes heading (the cramped legend line is gone); "+ Add to plan" stays on one line;
  way cards say "price unknown" instead of "≈ price unknown".
- [ ] Editor → Crafting: pick a base (e.g. Eternal Burgonet), item level, influence: prefixes and suffixes listed with
      "1 in N" per Chaos Orb; click a mod → tiers, ways to get it (Chaos, essence, bench, fossils) with costs.
- [ ] Ctrl+D on a rare helmet/ring/weapon → "Craft this": the editor opens on Crafting with that item, its mods marked "yours".
- [ ] "Open in Craft of Exile": their site opens; Import item + Ctrl+V brings your item in.
- [ ] 0.2.21: a mod's "Ways to get it" also lists Orb of Alteration, Harvest reforges, and (with your item brought
      over) Exalted Orb on a rare with a free slot / Augmentation and Regal on a magic item; cheapest is outlined.
- [ ] 0.2.22: the page fits one screen; a copied item (e.g. Entropy Grasp) shows its mods on the left with P/S and
      tier, click one to see it; search "shaper" or a Hunter mod on a plain base: it shows, coloured with the orb icon,
      "needs Hunter"; press + on 2–3 mods: the Plan box shows the odds of all of them at once.

**Price check sweep (21 Nov, 0.2.19)**
- [ ] Ctrl+D on a map with "Monsters Hinder on Hit with Spells" or "Monsters Inflict Withered…": no longer "not
      searchable"; Atlas Drops / Rarity / Pack Size sit under a "Map" heading.
- [ ] Ctrl+D on Foulborn Asenath's Gentle Touch: the corpse / Blinded / explode mod is one row you can tick.

**Foulborn (21 Nov, 0.2.16–0.2.17)**
- [x] (Confirmed 21 Nov.) Foulborn Asenath's Gentle Touch: "Curse Enemies with Punishment on Hit" searchable.
- [x] (Confirmed 21 Nov.) Ctrl+D on a Foulborn unique armour/weapon (e.g. Foulborn Ghostwrithe): ticked rolls find listings.

**Buy base (21 Nov, 0.2.14)**
- [x] (Confirmed 21 Nov: "cluster base worked well".) F6 → Jewels → "Buy base" on a cluster jewel: trade site opens with cheap bases at the right item level; the note
      says "N bases · item level 75+ (Inspired Oppression)".

**Buy (21 Nov, 0.2.13)**
- [ ] F6 → Jewels → Buy on the "8 Passive Only" large cluster: the trade site opens with results, button says
      "… for sale · any 2 of 3 mods".

**Thin cards (21 Nov, 0.2.12)**
- [ ] With the 5c card line on: The Calling and other hardly-traded cheap cards are hidden after F4; Ctrl+D on one says
      "Hardly traded: about N sold". Valuable cards still show.

**Ctrl+D again (21 Nov, 0.2.11)**
- [x] (Confirmed 21 Nov.) With the price window open, hover another item and press Ctrl+D: it prices the new item straight away.

**Worth line (21 Nov, 0.2.10)**
- [ ] Tiers → Divination cards: tick "Hide cards worth under", set e.g. 5c, F4 in game: cheap single cards hidden,
      a stack worth 5c+ (e.g. Rain of Chaos ×17) still shows; good cards look as before. Same on Uniques.

**Tray menu (21 Nov, 0.2.8)**
- [x] (Confirmed 21 Nov, "updates works too"; restart editor: comes back in front.) Tray "Check for updates" says "Up to date (0.2.8)";
      when the next version is out it says "Update to … and restart" and clicking it updates.

**Polish (21 Nov)**
- [ ] 0.2.4: pop-ups (Ctrl+D, F2, F6, F7, trades) fade in quickly and share one look; price window shows a spinner
      while it checks and the big price counts up; errors read in plain English.
- [ ] 0.2.5: headings and item names in the game-style lettering; Ctrl+D / F2 header looks like the game tooltip;
      gem pictures in F6 / My build.
- [ ] 0.2.6: Ctrl+F, Ctrl+1–9, Alt+← in the editor; pages come back scrolled where you left them; Find text stays;
      Wealth scan goes on to price new rares (tick box).
- [ ] 0.2.7: F6 / F7 with nothing loaded show an "Open …" button that brings up the editor on that page; card
      headings readable; every page looks even (say which one looks off).

**Installer (21 Nov, release 0.2.0)**
- [x] (21 Nov: installed, "everything's there".) Still check: hotkeys work in game with the installed editor.
- [ ] When 0.2.1 is out: "Version 0.2.1 is ready · Restart to update" shows at the top; clicking it updates and reopens.
- [x] (Confirmed 21 Nov, "works for now, will refine more".) 0.2.3: F6 / My build "Gear and gems" tab: each item shows its socket colours and links with its gems under it;
      gems not in an item under "Other gems"; clicking a gem still price checks it.
- [ ] 0.2.2: restart (update) while using the editor: it comes back in front; while it was behind other windows: stays on the taskbar.
- [ ] 0.2.1: Wealth "Count rares in my worth" tick box: unticked, the total drops by the rares at once; ticked, back.
- [ ] 0.2.1: Gear checklist (F6 Gear / Jewels tabs and My build): tick items you have, "Have N of M", "hide what I
      have"; a tick in F6 shows on My build too, and stays ticked in other stages using the same item.

**Editor restarts (21 Nov)**
- [ ] When the editor restarts by itself (new version pulled) while you play, it stays on the taskbar instead of
      popping up in the middle of the screen; starting it with "Start editor.bat" still opens it normally.

**Tiers menu (21 Nov)**
- [ ] Pictures next to every section; Transmutation / Augmentation stacks gone.
- [ ] "Before maps" group: hiding a step (e.g. Act 1 boots, or small life flasks) works in game after F4; looks change.

**Maps**
- [ ] Ctrl+D on a map: flags the mods on the "Map check" list; "Suggest from my build" picks sensible mods.
- [ ] Maps page: stash regex highlights the right maps in game; "Find maps like this on trade" opens a working search
      (the stat-line fragments and trade map filter names were never verified).
- [ ] "Copy map regex" from the Ctrl+D map window.

**Trade helper**
- [ ] A trade whisper pops up without stealing focus from the game.
- [ ] Invite / Trade / Thanks / Kick each type exactly one chat line in game; turns green when the buyer arrives.
- [ ] Chat hotkeys (e.g. /hideout) work.

**Map tiers (Tiers → Map tiers, new 20 Nov)**
- [ ] "Show maps from tier N" hides lower white maps on the floor after F4; special maps (blighted etc.) still show.
- [ ] Band look (e.g. make tier 14–16 bigger) shows in game; Reset puts it back.
- [ ] The panel makes sense now (numbered steps with plain explanations); F2 → "Modify this rule" on a map opens it.
- [ ] Unticking "Upgrade borders" drops the red border on higher-tier maps; ticking puts it back.
- [ ] Step 3 "with / without" example labels match what the maps look like in game (colours from NeverSink's
      rules: `MapExtra.border` + `sample_tier`, drawn with the tier's own look).
- [ ] F2 on a map on the ground: shows "Map (Tier 14)", class Maps, the red tier-14 look and NeverSink's tier 14 map
      rule (not the pink "anything left over"); "Modify this rule" opens Tiers → Map tiers. (Confirmed 20 Nov.)
      (`match_base` turns "… MAP (TIER N)" into base "Map (Tier N)"; `ground_item` sets map_tier.)
- [ ] Special maps, F2 (ground) and Ctrl+C: blighted, blight-ravaged, Valdo, Nightmare, Shaper guardian, Vaal Temple,
      influenced (Elder / Conqueror, from Ctrl+C) each show NeverSink's own rule for them and its look; "Modify this
      rule" opens Map tiers with that kind glowing in step 4. Hide/highlight on a blighted map only covers blighted maps.
      How: Item has `blighted`, `uber_blighted`, `zana_memory`, `influences`, `map_kind_known` (`item::map_kind` strips
      "Blighted " / "Blight-ravaged " from the name); evaluate checks BlightedMap / UberBlightedMap / ZanaMemory /
      HasInfluence from them; quick rules on maps add "BlightedMap True/False". Special bases ("Valdo Map"…) come from
      the filter's own BaseType names, keeping the label's tier. Not verified: the exact label text of these maps in
      3.30, the Ctrl+C line for Originator's memories (`Originator's Memories` / "Contains memories of" guessed), and
      unique maps on the ground (read as their base's tier map; the hover box then gives rarity Unique).
      Editing such an edit again in My edits drops its BlightedMap condition (RuleDetail doesn't carry it).
- [x] (Confirmed 20 Nov: F2 shows the Originator rule.) Originator (Zana memory) maps: F2 on one on the ground shows NeverSink's Originator rule (purple on white for
      tier 14+, purple on grey below) instead of the pink "Maps (low value)", and "Modify this rule" opens Map tiers
      with the new "Originator maps" row glowing. That row shows both looks next to the plain map look; click one to
      change it. How: the label only says "Map (Tier N)", so `ground_item` compares the label's colours with the
      filter's look for a Zana map vs a plain map (`label_distance`) and sets `zana_memory` when the Zana look fits
      far better. `map_tiers` splits NeverSink's `maps->influenced` rules into "Originator maps" (zanamap, zanamaplow)
      and the other influenced maps. Ctrl+C: "Originator's Memories" / "Originator Item" lines (guessed, unverified).
- [x] (Confirmed 20 Nov: citadel maps show purple in game.) Citadel (conqueror) maps ("Map contains Drox's Citadel" implicit): purple look in game (NeverSink's own rule, which
      he ships commented out), F2 / Ctrl+C show "maps › implicitmod", "Modify this rule" opens the new "Citadel
      (conqueror) maps" row in Map tiers step 4 (looks clickable, with "plain map" examples; untick hides them).
      How: `filter::enable_commented` switches on NeverSink's `#Show … $type->maps->implicitmod` blocks in place on every
      build (`rules::apply_with_extra`), so tier edits on them work and survive updates. `Item.has_implicit` from the
      copy ("{ Implicit Modifier }" or "(implicit)"); evaluate checks `HasImplicitMod` on maps from it; ground maps use
      the label colours like Originator maps. Lower-tier citadel and lower-tier Originator maps share NeverSink's
      colours exactly, so on the ground those read as Originator (same look in game; Ctrl+C tells them apart).

**Clickable looks (everywhere, 20 Nov)**
- [ ] Every label preview has a gold outline and "✎ edit look" on hover; clicking opens the look editor for that rule:
      Tiers rows, Map tiers groups / border examples / special maps, Prices tiers, My edits, the F2 / Find item panel,
      Themes (opens the theme's colour editor; NeverSink's and built-in themes make a copy first).
      Shared `LookButton` in StyleEditor.tsx. Saved as normal edits (survive NeverSink updates).

**Build window (F6, new look 20 Nov)**
- [ ] Opens bigger and easier to read; the tree fills the window.
- [ ] With "Open with the passive tree (P)" ticked: pressing P in game opens it on the Tree tab and the game's tree
      opens too; P or Esc closes it; typing a P in chat doesn't open it.
- [ ] Jewels tab (new): his 10 tree jewels (clusters with their notables, Watcher's Eye, Brutal Restraint, Cobalts) and
      the belt's abyss jewel, click one for its mods; "on tree" centres and lights up its socket; jewel sockets have a
      ring on the tree (hover = jewel name, click = open it in the list). Gear tab lists flasks under "Flasks".
      How: `pob::Jewel` from each Spec's `<Sockets><Socket nodeId itemId>` (items looked up by id) and the item set's
      "… Abyssal Socket N" slots; `Stage.jewels`. Checked against his pob.txt with
      `cargo run -p filter-core --example pobdump -- %APPDATA%\com.grobbs.poefiltereditor\pob.txt`: matches his PoB.
      Cluster jewels' own small passives aren't drawn on the tree (PoB's generated nodes aren't in the tree data).
      Gems: every skill group parses (30 gems in "Endgame Whispers", incl. item-granted Herald of Purity/RF);
      if some still look missing in F6, ask which stage and which gems.

**Atlas strategies (Endgame → Atlas, F7, new 20 Nov)**
- [ ] (0.2.54) Build my own: click a name under "Doing the most": it shows what the node does and the tree zooms to it; Totals show under the tree.
- [ ] (0.2.52) Atlas page → a strategy → Edit this tree: hover shows green/red with points; click adds/removes; Undo one change; Save as new keeps the old one; F7 shows the edited tree. Totals under the tree read right (e.g. shrine surpassing chance).
- [ ] (0.2.51) Atlas page → Build my own: pick e.g. Harvest + Breach; the three point counts show; the tree looks sensible for those mechanics; Never on a node rebuilds without it; Save as my strategy → shows on F7.
- [ ] (0.2.50) Atlas page "Build an atlas from strategies": pick e.g. Harvest + Breach, press Use this tree on one; it lands in My strategies, shows in game on F7, and matches what maxroll shows.
- [ ] Import a maxroll farming strategy link and a pathofexile.com atlas tree link; both show the tree on the page.
- [ ] Rename / delete / "In game" pick work and are still there after restarting the editor.
- [ ] F7 in game shows the window without taking the game's focus (you can keep moving); F7 again hides it.
- [ ] The window's Tree / Notes tabs, tree picker, dragging it, and resizing it from its edges.
- [ ] The tree matches the site's (points count and the big notables), and "Open on pathofexile.com" shows the same tree.
- [ ] 21 Nov: steps: ‹ › arrows walk through the tree like maxroll's Leveling Path (same order and counts), the Steps
      tab jumps to a step, and F7 reopens on the step you were on. Tree is readable at the window's size (no area names
      unless "Area names" is on). His already-saved strategy gets its steps by itself after the editor restarts.
      (Steps confirmed working 21 Nov.)
- [ ] 21 Nov (2): F7 opens big enough (like F6), steps list beside the tree, no scrollbar on the window's edge;
      move and resize it, hide and reopen (and restart the editor): it comes back in the same place and size.
      (Size memory confirmed 21 Nov.)
- [ ] 21 Nov: corner grip (bottom right) resizes F6 and F7 both ways at once; left/right/bottom edges resize too.
      F6 now remembers its place and size like F7. Trades list and earnings box: same title bar, and they come back
      where you dragged them.
- [ ] 21 Nov (3): F7 lists "Options picked" under the tree (e.g. Blended Realities → its option), click one zooms to it.
      F6 has no scroll bar down its side (tree fills the window; masteries scroll inside). Scroll bars in the price
      window, F2 pop-up, trades list and main window are thin and only show on mouse-over.
- [ ] 21 Nov (4): stepping (arrows or clicking a step) smoothly moves the tree so the new step's green points are on screen.

**Ground reader (F2)**
- [ ] 6 Dec (released in 0.2.150): Ctrl+D / F2 on a coloured label (e.g. green Exalted Orb) over a bright floor, or with a player's name over it, reads the whole name and prices it.
- [ ] 20 Nov: two labels on top of each other (e.g. a map right under a shield): F2 on the lower one picks it, not the upper one.
- [ ] 19 Nov fixes: our own pop-ups no longer get read as the item; names missing a letter are still found;
      the "rarity unsure" note shows on NeverSink tiered gear.

**Wealth page (Endgame → Wealth)**
- [x] Connected with account name + POESESSID (20 Nov). Still check: clear message if the POESESSID is wrong.
- [ ] Scan whole stash: total, by-tab breakdown and history chart look right; "Worth selling" lists unlisted items.
- [x] (Confirmed 21 Nov.) Find in stash (after a fresh scan): typing finds items in any tab (names, "rare", mods like
      "maximum life", "-unique"); tab and spot right; click shows mods; Copy + Ctrl+F in the stash lights it up.
- [x] (Confirmed 21 Nov.) After a scan, "Price N rares" prices his rares (about 10 a minute, progress shown); the total goes up,
      rares show "rare · trade guess" in By tab / Worth selling, and the prices look sensible next to Ctrl+D.
- [x] Scan profiles: made one, scanned it, own total and history (confirmed 20 Nov). Still check: switching back to Whole stash.
- [x] "Worth selling" adds up stacks; threads and gems now priced (confirmed 20 Nov: 50 Blight threads = 133c).
- [ ] Earnings session: tick dump tabs, start, overlay shows time / made / per hour, pause, stop & save,
      "Best strategies" ranks runs.

## Left to do (agreed order)
- **Next for "Better than mine?":** weighted-sum upgrade search done 27 Nov (My build > Upgrades). Still: real Path of Building numbers (BUILT INTO UPGRADES 28 Nov, see Done; Ctrl+D done 28 Nov too (Buy opens the browser, so it can't); try-out WORKS, he said run it: `tools/pob-tryout/README.md`. PoB at D:POB runs without its window through PoB's own lua51.dll: start 2.3 s, build 0.9 s, one item swap 0.002 s, timeless jewels load with `inflate.lua`. Next: a worker process the app starts (the editor exe with a flag, JSON over stdin/stdout, so a PoB crash can't take the editor down), then use it to rank Upgrades / Buy results and Ctrl+D "Better than mine?" by PoB's own life / ES / DPS change. Needs PoB installed (find it from the Start menu shortcut), and the wrapper files fetched from PoB's GitHub. Original note: the web PoB at pob.cool works but can't be driven from the app; report 05 idea 3). Large, try-out first. Weapons in Upgrades done 28 Nov (attack weapons by DPS; spell weapons not yet).
0. **24 Nov cloud work (see Done): merged and released in 0.2.65.** Phone alerts + stats
   page (8a/8b), chat commands (7d), atlas earnings per tree (5), race splits (instead of a live rank: GGG's ladder is
   OAuth-only), PoE 2 campaign route, Awakener's Orb crafting. Still not built: **PoE 2 crafting** (needs its own data
   and rules: plan with him), veiled/unveil odds (no data), recombinators (league-only).
1. **GROBBS to work through "Still to check in game" above**; fix what he reports.
2. Wealth tracker follow-ups (real account tested and rares priced via the trade site, 21 Nov):
   "search every tab" done 21 Nov; guild stash built 21 Nov on branch `guild-stash` (awaiting approval); crafting planner done (0.2.32).
3. Price check polish: done 21 Nov (Awakened ideas: unique roll ranges, anoints, cluster jewels, flasks, heist,
   influences, "Also searching for"). Waiting on his in-game check.
4. ~~One-click login~~ **Dropped 24 Nov (his call: too much red tape with GGG's app approval).** POESESSID + the "Log in with pathofexile.com" button stay as they are.
5. **Atlas Strategy Builder (idea 23 Nov; step 1 creator picks + step 3 optimiser done 23 Nov, see Done; tree editing + totals done 23 Nov; wealth-tracker results per tree done 24 Nov; left: Mobalytics/YouTube creator picks).** Pick strategies (e.g. Ritual + Harvest) → creator-pick trees
   (Maxroll, Mobalytics, YouTube) to load and adjust, plus an optimiser for his own trees. Full plan: `ATLAS_STRATEGY_PLAN.md`.
   Optimiser rebuilt 25 Nov (see Done). Left: check it against his own maps (`tree_results`), better numbers for the sources marked guess in `atlas_model.json`.
6. Deferred earlier: PoE 2 coverage. Batch mode tidy-up done 21 Nov (see "Batch mode"). (Installer + auto-update done 21 Nov: see "Installer and updates".)
7. **Ideas from PoeFilterX (he asked 23 Nov; 7a, 7b and 7c done 23 Nov, see Done; 7d left).** github.com/SteffenBlake/PoeFilterX is a
   code-style filter "transpiler" (multi-file, .fss style sheets, JSON/env variables, npm packages). Its syntax doesn't
   fit our no-code users, and profiles-with-parent + price tiers already cover its inheritance and variables. Worth taking:
   - 7a. **Saved looks** (their style sheets): save a look once ("My chase look": text/border/background, size, beam,
     icon, sound) and point edits at it by name; changing the look updates every edit that uses it. Today each
     `Rule::Override` / `Rule::Tier` keeps its own copy of the actions. Keep it per profile or global, and let F2 /
     batch mode pick a saved look in one click.
   - 7b. **Switch an edit off without deleting it** (their `[ .. ]` blocks): an on/off toggle per saved edit, skipped in
     `apply_with_extra`; useful for trying stricter settings and going back.
   - 7c. **Share packs with friends** (their package system, made simple): export a profile's edits + saved looks +
     theme + price settings as a file / short code, import onto your own NeverSink base. Matters once friends use it.
   - 7d. DONE 24 Nov (see Done). **chat commands** (on their "investigating" list): read typed commands like "!strict" from
     Client.txt (journey.rs already tails it) to switch filters or change a rule. F5 already cycles filters.
8. **Shop sales and stats on his phone (he asked 24 Nov; BUILT 24 Nov in the cloud, see Done — he said "build everything
   else" while out, so it's built with sensible defaults; adjust to taste once he tries it).**
   PoE has no "sold" event, so a sale is a buyer whisper / buyer arriving (whispers.rs, game must be running) or an item
   gone from a premium trade tab between stash reads (wealth tracker, works with the game closed). PC + editor must be on.
   Alerts and stats only: no answering or finishing trades from the phone (against GGG's rules).
   - 8a. **Phone alerts:** send a push when a buyer whispers ("wants X for Y", with the poe.ninja Fair/Underpriced check),
     arrives in the hideout, or an item vanishes from a trade tab. Options: ntfy (ntfy.sh, free app, just a topic name)
     or a Discord webhook to his own channel. Settings: on/off per kind, only while away from the PC (idle/game unfocused).
   - 8b. **Stats page on his phone:** the editor serves a small read-only web page on the home network (sales log, stash
     worth over time, chaos/div per hour per strategy, recent maps). Away from home via Tailscale (private, nothing
     open to the internet). A hosted site with logins only later, if it goes public.

## Known caveats
- **PoE 2 stashes can't be read with POESESSID** (7 Dec): only GGG's OAuth API (account:stashes, realm poe2) can, and that needs app approval (dropped 24 Nov). Stash worth, Sell in bulk and the wealth savings bar are PoE 1 only until then; PoE 2 Stash worth reads only your **listed** items from the trade site instead (`poe2_listed.rs`; 6 rarity/kind splits per price with 100+ items, at most 16 searches a read; the trade site allows 30 searches per 5 minutes with a 30-minute lockout).
- This cloud workspace can't reach pathofexile.com / poe.ninja / poeprices.info, so network code is only tested by
  GROBBS in game. Windows-only code (`screen.rs` imp module) can't be compiled here: keep logic in the plain functions
  above it (they have tests) and write the Windows part carefully.
- Trade site User-Agent: `OAuth poe-filter-editor/0.1 (contact: github repo)`; if Cloudflare starts blocking, revisit.
- Linux type-check of the app: install libwebkit2gtk-4.1-dev libgtk-3-dev libxdo-dev, then `cargo check -p poe-filter-editor`.
- Test harness: Playwright scripts mocking `window.__TAURI_INTERNALS__` (render `dist/` after `npm run build`); the
  `trade` window is chosen by window label in `src/main.tsx`.
