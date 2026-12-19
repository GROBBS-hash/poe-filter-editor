# Lodestone's own trade helper: plan (19 Dec 2026)

**What he asked for:** "take all the good from the other extensions, make our own and then add our own stuff too. Including
all the stuff you just mentioned." He then asked whether this needs extensions at all. The answer is no: it is built into
Lodestone. Once it covers everything, he can switch off Better PathOfExile Trading (Vali-98) and TierFill.

Mock-ups: `mockups/trade-helper.html` (`?s=a`, `?s=b`, `?s=panel`, `?s=game`). It uses the trade site's real style sheets,
copied into `.local/tradecss/` from web.poecdn.com, with `url(/` pointed at web.poecdn.com. Pictures sent 19 Dec: A (in
the site's own style) or B (a Lodestone gold strip under each listing). **His pick (19 Dec): A**, in the trade site's own style.

The feature survey covered about 45 extensions and userscripts on the Chrome Web Store, Firefox add-ons and Greasy Fork
(19 Dec, research agent). The best sources of ideas were Vali-98's Better PathOfExile Trading, Wraeclast Market,
PoE Trade Extension (formerly TFT), TierFill, Poe Trade Plus, PoE2 Trade Compare, Trade Monkey and PoE Trade Helper.

## How it plugs in (for whoever builds it)
- **No extension.** A script of ours goes into every trade-site window, before the page's own script:
  `initialization_script` on the trade windows' builder in `webtools.rs`. It runs on pathofexile.com/trade and
  /trade2, and on pathofexile2.com/trade, and checks `location.host` first.
- It runs in the page's main world, so it can wrap `fetch`/`XMLHttpRequest`. That lets it read the site's own
  `/api/trade/fetch` answers: the full item data, mod tiers and ranges (`extended.mods`/`hashes`), prices, seller and
  listing time. No scraping of text, and **no extra requests to GGG**: it only reads what the page already fetched.
- **Talking to the app, without opening Tauri's IPC to a remote site** (that would expose app commands to a web page):
  - The app pushes data in with `eval`: the price file, his worn gear per slot, his wishlist, his settings.
  - The page puts events in a queue (`window.__lodestone.events`): live hits, Travel/Whisper clicks, "pin this",
    "add to wishlist".
  - The app drains the queue with `eval_json` about once a second, only for trade windows.
- Anything added to the page looks like the trade site (his rule: docked sites look like the real site). Lodestone's
  own panels (the side list, the boxes in game) use the Eclipse look.
- **Rate limit:** live searches run in the site's own page (its websocket), so they cost nothing extra. Anything that
  asks GGG on its own (watchers, re-checks) shares `trade_api`'s limiter with Ctrl+D, or isn't built.

## Build order
1. **The basics on every listing** (BUILT 19 Dec, waiting for his check; DPS and defence totals dropped, because the site already shows them)
   - The price in exalted and divine, from the hourly poe.ninja file.
   - Cheap, fair or expensive, and a bait warning, wherever poe.ninja has a price (uniques, currency, gems).
   - The searched mods lit up.
   - A tier badge and roll % on each mod.
   - DPS and defence totals on each listing.
2. **"Better than yours?"** (BUILT 19 Dec, waiting for his check. PoE 2 gear comes from a pasted Path of Building code: pathofexile.com has no PoE 2 characters)
   - On every listing, against the gear he wears (the same comparison as `core/src/worn.rs`): "+94 life, −10% move
     speed vs your Seven-League Step".
   - A gold edge on listings that meet a wishlist item's stats.
   - Later: a "good enough tier" for his build, not always T1.
3. **Buttons on each listing** (BUILT 19 Dec, waiting for his check. The ignore list and pins live in Lodestone, so step 4's tabs can show them)
   - Pin; + Wishlist; Copy for Path of Building; wiki and PoEDB links.
   - On a listing's mod: add it to the search, leave it out, or set its minimum, then search again.
   - Ignore this seller.
   - Fold one seller's duplicate listings into one row, and group by seller.
   - A warning when one seller lists the same item at two prices, and a "new" badge on listings under 5 minutes old.
4. **The side list's tabs** (BUILT 19 Dec, waiting for his check: `TradeSide.tsx`; live hits merge from every tab, background ones too)
   - Wishlist; Favourites (saved searches in folders, plus pinned items); Recent (every search, with Back and Forward);
     Live (live searches merged into one list); Ignore list.
   - Saved searches open in the new league when a league changes.
5. **Live search alerts while he plays** (BUILT 19 Dec, waiting for his check: the Trades box over the game, Alt+L, switches in the Live tab, meter under the side list)
   - A sound and a box in game with the item's picture, price and "upgrade for you", plus a key that opens the listing
     in Lodestone.
   - Each live search can be switched on or off, set to sound or no sound, and set to alert only while he plays.
   - A "requests left" meter shared with Ctrl+D.
6. **Buying** (BUILT 20 Dec, waiting for his check: Buying cards and "Bought it?" in the Trades box, seller tags and Next cheapest on the trade page, "Didn't answer you" in the side list)
   - After a whisper: a 2-minute timer, and a mark on sellers he has already contacted.
   - From the game's chat log (Client.txt, which `whispers.rs` already reads): did the seller answer or trade? Sellers
     who never answer go on his own list, and it suggests the next-cheapest listing.
   - After Travel to hideout or a whisper: "Bought it?" ticks the wishlist item with the price paid and logs it for
     Resell.
7. **Search helpers** (BUILT 20 Dec, waiting for his check: Ctrl+V an item, tier list on stat minimums, Quick filters and saved sets, typed shortcuts, Shift+F / Shift+S, automatic "~", the side list's Build tab)
   - Paste an item copied in game (Ctrl+C) and the search filters fill in.
   - A tier picker on stat filters that fills in the minimum (TierFill's main feature).
   - Quick filter presets (instant buyout, corrupted or not, quality, your own saved sets).
   - Shortcuts (Shift+F, Shift+S, typed shortcuts like `soc;6w`) and automatic "~" so partial words match.
   - A build's gear turned into one search per slot (wishlist Buy links already do some of this).
- **Later, large:** what an item does to his build in Path of Building's own maths (the PoB worker in HANDOFF
  "Left to do").

## Not doing: these break GGG's rules or eat his limit
- Travel to hideout or whisper by itself on a live hit; auto-buying; clicking a button again after the site disabled it.
- Mass "ignore player" clicking.
- Background re-checks of listings or sellers on a timer, and "load every result" clicking.
- Sending his trade login, or trade requests, through outside sites or cloud services.

Every whisper, travel and buy stays a click by him.
