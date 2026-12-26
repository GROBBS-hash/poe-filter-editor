"""Fetches poe.ninja prices once for everyone (run hourly by GitHub Actions)
and writes small, simple files the app downloads:

    prices/poe1.json, prices/poe2.json            (the current league: what "Automatic" uses)
    prices/poe1_hardcore-covens.json, ...         (poe.ninja's other leagues, at most every 6 hours)
    prices/leagues.json                           ({"poe1": [{"id": "Covens", "file": "poe1.json"}, ...], ...})
    {
      "game": "poe1", "league": "...", "updated": "2026-11-18T02:17:00Z",
      "unit": "chaos",
      "items": [{"name": "Divine Orb", "base": "Divine Orb", "cat": "Currency", "value": 180.0}, ...]
    }

poe.ninja asks desktop apps not to call its API from every user's PC, so
the app never talks to poe.ninja directly; it reads these files instead.
Standard library only.
"""

import base64
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone

UA = "poe-filter-editor price cache (github.com/GROBBS-hash/poe-filter-editor)"
BASE = "https://poe.ninja"

POE1_EXCHANGE = ["Currency", "Fragment", "DivinationCard", "Scarab", "Essence", "Fossil", "Resonator", "Oil",
                 "DeliriumOrb", "Omen", "Tattoo", "Runegraft", "AllflameEmber", "Artifact", "Astrolabe", "Ducat", "Thread"]
POE1_STASH = ["UniqueWeapon", "UniqueArmour", "UniqueAccessory", "UniqueFlask", "UniqueJewel", "UniqueTincture",
              "UniqueRelic", "Incubator", "Invitation", "Memory", "Vial", "Corpse", "Wombgift",
              "Map", "BlightedMap", "BlightRavagedMap", "Beast", "SkillGem"]
# poe.ninja's sidebar, checked 19 Dec 2026 (PoE 2 1.0). "Forgemarks" (Forgemarks & Bloodmarks) was missing: Auric
# Gold had no price, so the price window went by trade-site sellers at 10ex (price fixers) while it traded at ~430ex.
POE2_EXCHANGE = ["Currency", "Fragments", "Abyss", "UncutGems", "LineageSupportGems", "Essences", "SoulCores",
                 "Idols", "Runes", "Ritual", "Expedition", "Delirium", "Breach", "Verisium", "Forgemarks"]
POE2_STASH = ["UniqueWeapons", "UniqueArmours", "UniqueAccessories", "UniqueFlasks", "UniqueCharms", "UniqueJewels",
              "UniqueSanctumRelics", "UniqueTablets"]

debug = {}
# Item name -> picture URL, collected along the way (written to <game>_icons.json).
icons = {"poe1": {}, "poe2": {}}
CDN = "https://web.poecdn.com"


def tinted(url):
    """A generated picture with a conqueror's mark baked in ("mc": e.g. Veritania's on 'Map (Tier 16)'), or another
    influence mark. poe.ninja lists each map tier several times (plain + one per conqueror); the plain one is the
    item's real look (he spotted the Veritania mark on Originator maps, 23 Nov)."""
    m = re.search(r"/gen/image/([^/]+)/", url or "")
    if not m:
        return False
    try:
        raw = base64.urlsafe_b64decode(m.group(1) + "=" * (-len(m.group(1)) % 4)).decode("utf-8", "ignore")
        opts = json.loads(raw)[2]
    except Exception:
        return False
    # Plain art only has these; anything else is a mark: "mc" conqueror (Veritania…), "mg"/"mi" Elder guardian,
    # "mm" Maven's, and so on (poe.ninja's 'Map (Tier 16)' lines, 23 Nov).
    plain = {"f", "w", "h", "scale", "mn", "mt"}
    return isinstance(opts, dict) and any(k not in plain for k in opts)


def add_icon(game, name, url):
    if not (name and url):
        return
    url = url if url.startswith("http") else CDN + url
    have = icons[game].get(name)
    # First one wins, except a plain picture replaces one with a conqueror's mark.
    if have is None or (tinted(have) and not tinted(url)):
        icons[game][name] = url
poe2_exalted_per_divine = 1.0  # set from the exchange data before uniques are read


def get(path, **params):
    url = f"{BASE}{path}?{urllib.parse.urlencode(params)}" if params else f"{BASE}{path}"
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001 - keep going, one bad category shouldn't stop the rest
            if attempt == 2:
                print(f"  ! {url}: {e}", file=sys.stderr)
                return None
            time.sleep(2 + attempt * 3)
        finally:
            time.sleep(0.6)  # be gentle


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def trend(spark):
    """poe.ninja's last-7-days line: % change each day from a week ago, and the total change. Kept only when
    there's a line to draw (the app shows it in the price window)."""
    data = [num(x) for x in ((spark or {}).get("data") or [])]
    data = [x for x in data if x is not None]
    if len(data) < 2:
        return {}
    change = num((spark or {}).get("totalChange"))
    return {"trend": [round(x, 1) for x in data], "change": round(change if change is not None else data[-1], 1)}


def exchange(game, league, typ):
    """Exchange overview. Lines carry an id and a value in the 'primary'
    currency; names come from core.items. Converted to the game's unit."""
    data = get(f"/{game}/api/economy/exchange/current/overview", league=league, type=typ)
    if not data:
        return []
    core = data.get("core") or {}
    if typ in ("Currency",) and f"{game}:exchange" not in debug:
        debug[f"{game}:exchange"] = {
            "core_keys": list(core.keys()),
            "core_primary": core.get("primary"),
            "core_secondary": core.get("secondary"),
            "core_rates": core.get("rates"),
            "core_items_sample": (core.get("items") or [])[:3],
            "line_sample": (data.get("lines") or [])[:3],
            "top_keys": list(data.keys()),
        }
    names = {}
    for it in (data.get("items") or []) + (core.get("items") or []):
        if isinstance(it, dict) and it.get("id") is not None:
            names[str(it["id"])] = it.get("name") or it.get("text") or str(it["id"])
            add_icon(game, it.get("name"), it.get("image") or it.get("icon"))
    # PoE 2 prices come in Divine Orbs; convert to Exalted Orbs for finer steps.
    factor = 1.0
    if game == "poe2":
        factor = num((core.get("rates") or {}).get("exalted")) or 1.0
    out = []
    for line in data.get("lines") or []:
        value = num(line.get("primaryValue"))
        name = names.get(str(line.get("id"))) or line.get("name")
        if value is None or not name:
            continue
        # How much changed hands recently (value x number sold): tells a real price from a sale or two.
        vol = num(line.get("volumePrimaryValue"))
        extra = {"volume": round(vol * factor, 2)} if vol is not None else {}
        out.append({"name": name, "base": name, "cat": typ, "value": round(value * factor, 4), **extra, **trend(line.get("sparkline"))})
    return out, core


def stash_items(game, league, typ):
    data = get(f"/{game}/api/economy/stash/current/item/overview", league=league, type=typ)
    if not data:
        return []
    if f"{game}:stash" not in debug and data.get("lines"):
        debug[f"{game}:stash"] = {"line_sample": [{k: v for k, v in l.items() if k not in ("sparkLine", "lowConfidenceSparkLine", "explicitModifiers", "implicitModifiers", "flavourText", "tradeInfo")} for l in data["lines"][:2]]}
    out = []
    for line in data.get("lines") or []:
        add_icon(game, line.get("name"), line.get("icon"))
        if typ.startswith("Unique"):
            pass  # a unique's picture isn't its base's picture
        elif line.get("baseType"):
            add_icon(game, line.get("baseType"), line.get("icon"))
        links = line.get("links") or 0
        if links >= 5:  # 5/6-link prices would wildly overrate the base
            continue
        if line.get("corrupted") and typ.startswith("Unique"):
            continue
        if typ.startswith("Unique") and (line.get("listingCount") or 0) < 3:
            continue  # too few listings to trust (price fixing, typos)
        value = num(line.get("chaosValue")) if game == "poe1" else num(line.get("primaryValue"))
        if game == "poe2" and value is not None:
            value *= poe2_exalted_per_divine
        name = line.get("name")
        if value is None or not name:
            continue
        out.append({"name": name, "base": line.get("baseType") or name, "cat": typ, "value": round(value, 4),
                    "variant": line.get("variant"), "listings": line.get("listingCount"), **trend(line.get("sparkLine"))})
    if typ == "SkillGem":
        # Thousands of level/quality versions: keep each gem's cheapest (what a stash scan counts), so the file stays small.
        cheapest = {}
        for o in out:
            if o["name"] not in cheapest or o["value"] < cheapest[o["name"]]["value"]:
                cheapest[o["name"]] = {**o, "variant": None}
        out = list(cheapest.values())
    return out


INFLUENCES = {"", "Shaper", "Elder", "Crusader", "Hunter", "Redeemer", "Warlord"}


def base_types(game, league):
    """Pictures for every base type, and what plain (or single-influence) bases list at: [base, item level, influence,
    chaos, listings]. Only ones worth 10 chaos or more with at least 10 listed: fewer says nothing (one listing at
    999999c), and the whole list is 19,000 lines."""
    if game != "poe1":
        return []
    data = get(f"/{game}/api/economy/stash/current/item/overview", league=league, type="BaseType")
    out = []
    for line in (data or {}).get("lines") or []:
        name = line.get("baseType") or line.get("name")
        add_icon(game, name, line.get("icon"))
        value, listed, inf = num(line.get("chaosValue")), line.get("listingCount") or 0, line.get("variant") or ""
        if name and value is not None and value >= 10 and listed >= 10 and inf in INFLUENCES:
            out.append([name, line.get("levelRequired") or 0, inf, round(value, 1), listed])
    return out


def fetch_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.load(r)
    except Exception as e:  # a missing extra source only means fewer pictures
        print(f"  ! {url}: {e}", file=sys.stderr)
        return None


def extra_icons(game):
    """Pictures poe.ninja doesn't price (Heist, flasks, cards, league items...), added only where none was found:
    1. the trade site's own item list (currency, fragments, Heist, essences... with pictures),
    2. the game's base item list (RePoE export): every base item's art file, served as PNG by GGG's image server."""
    if game != "poe1":
        return
    static = fetch_json("https://www.pathofexile.com/api/trade/data/static")
    for cat in (static or {}).get("result") or []:
        for e in cat.get("entries") or []:
            add_icon(game, e.get("text"), e.get("image"))
    bases = fetch_json("https://repoe-fork.github.io/base_items.json") or {}
    for b in bases.values():
        dds = ((b.get("visual_identity") or {}).get("dds_file") or "")
        if b.get("name") and dds.endswith(".dds") and b.get("release_state") != "unreleased":
            add_icon(game, b["name"], f"{CDN}/image/{dds[:-4]}.png")
    print(f"  pictures: {len(icons[game])}")


# PoE 2: ten of these become one orb ("A stack of 10 shards becomes a Regal Orb").
SHARDS = {"Regal Shard": "Regal Orb", "Transmutation Shard": "Orb of Transmutation", "Artificer's Shard": "Artificer's Orb",
          "Chance Shard": "Orb of Chance"}


def cap_shards(items):
    """A shard is never worth more than a tenth of its orb. Hardly anyone trades shards, so one silly sale sets
    poe.ninja's price (27 Dec 2026: Regal Shard at 168 exalted from about 25 sold, with a Regal Orb at 1: his filter
    showed every one as "worth 50ex+", with the sound). The week's line of such a price is dropped with it."""
    worth = {i["name"]: i["value"] for i in items}
    for i in items:
        orb = worth.get(SHARDS.get(i["name"]))
        if orb is None or i["value"] <= orb / 10:
            continue
        print(f"  {i['name']}: {i['value']} is too much, a tenth of the orb is {orb / 10:.4f}")
        if i.get("volume") is not None:  # value x number sold: the same number sold
            i["volume"] = round(i["volume"] / i["value"] * orb / 10, 2)
        i["value"] = round(orb / 10, 4)
        i.pop("trend", None)
        i.pop("change", None)


def run(game, exchange_types, stash_types, league, pictures=True):
    league_id = league.get("id") or league.get("name")
    print(f"{game}: league {league_id}")
    items, unit, core_seen = [], "chaos" if game == "poe1" else "exalted", None
    global poe2_exalted_per_divine
    poe2_exalted_per_divine = 1.0
    for t in exchange_types:
        res = exchange(game, league_id, t)
        if res:
            got, core = res
            core_seen = core_seen or core
            if game == "poe2" and num((core.get("rates") or {}).get("exalted")):
                poe2_exalted_per_divine = num(core["rates"]["exalted"])
            items += got
            print(f"  {t}: {len(got)}")
    for t in stash_types:
        got = stash_items(game, league_id, t)
        items += got
        print(f"  {t}: {len(got)}")
    if game == "poe2":
        cap_shards(items)
    bases = base_types(game, league_id)
    print(f"  bases: {len(bases)}")
    if pictures:
        extra_icons(game)
    if game == "poe1" and core_seen and core_seen.get("primary"):
        unit = str(core_seen["primary"])
    return {
        "game": game,
        "league": league_id,
        "league_name": league.get("name"),
        "updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "unit": unit,
        "items": items,
        "bases": bases,
    }


PUBLISHED = "https://raw.githubusercontent.com/GROBBS-hash/poe-filter-editor/prices"
# The other leagues are only read this often: few people play them, and poe.ninja shouldn't be asked for nothing.
OTHERS_EVERY = 6 * 3600
# A league hardly anyone plays (PoE 2 Hardcore: 3 items, 26 Nov) has no prices to go by, not even a Divine Orb's.
ENOUGH = 100


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def write(out_dir, name, what):
    with open(os.path.join(out_dir, name), "w", encoding="utf-8") as f:
        json.dump(what, f, separators=(",", ":"), ensure_ascii=False)


def league_file(out_dir, name, game, ex, st, league):
    """One of the other leagues: what's published if it's under 6 hours old, else read again (the old one if that
    fails). True when there's a file for it."""
    old = fetch_json(f"{PUBLISHED}/{name}")
    if old and len(old.get("items") or []) < ENOUGH:
        old = None
    if old and old.get("updated"):
        at = datetime.strptime(old["updated"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
        if (datetime.now(timezone.utc) - at).total_seconds() < OTHERS_EVERY:
            write(out_dir, name, old)
            return True
    new = run(game, ex, st, league, pictures=False)
    # PoE 2 without a divine rate would price every unique wrongly.
    good = len(new["items"]) >= ENOUGH and (game == "poe1" or poe2_exalted_per_divine != 1.0)
    keep = new if good else old
    if not keep:
        return False
    write(out_dir, name, keep)
    return True


def trade_league(game):
    """The newest softcore league on the game's own trade site (not Standard, Hardcore, Ruthless or SSF), or None."""
    url = {"poe1": "https://www.pathofexile.com/api/trade/data/leagues", "poe2": "https://www.pathofexile.com/api/trade2/data/leagues"}[game]
    realm = {"poe1": "pc", "poe2": "poe2"}[game]
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=30) as r:
            result = json.load(r).get("result") or []
    except Exception as e:  # noqa: BLE001
        print(f"  ! {url}: {e}", file=sys.stderr)
        return None
    for l in result:
        lid = (l.get("id") or "")
        w = lid.lower()
        if l.get("realm") != realm or l.get("private"):
            continue
        if w in ("standard", "hardcore") or w.startswith(("hc ", "hardcore ")) or "ruthless" in w or "ssf" in w:
            continue
        return lid
    return None


def current_first(game, leagues):
    """The league poe.ninja is following goes first (it's what "Automatic" uses). The game's own trade site says which
    league is newest; that one goes first as soon as poe.ninja lists it (11 Dec 2026, PoE 2 1.0 launch: poe.ninja had
    moved Runes of Aldur to old leagues before adding Conquerors of Wraeclast, so the list was only Standard). Failing
    that, its index-state: its league list starts with the oldest running league (in Dec 2026 PoE 2's said "Forbidden
    Rites" while everyone played "Runes of Aldur", which only index-state marks "indexed": true, softcore)."""
    newest = trade_league(game)
    pick = [l for l in leagues if newest and newest in ((l.get("id") or ""), (l.get("name") or ""))]
    if pick:
        return pick + [l for l in leagues if l not in pick]
    state = get(f"/{game}/api/data/index-state") or {}
    now = [l.get("name") for l in state.get("economyLeagues") or [] if l.get("indexed") and not l.get("hardcore")]
    if len(now) != 1:
        return leagues
    pick = [l for l in leagues if (l.get("id") or l.get("name")) == now[0]]
    return pick + [l for l in leagues if l not in pick]


def main(out_dir):
    os.makedirs(out_dir, exist_ok=True)
    games = (("poe1", POE1_EXCHANGE, POE1_STASH), ("poe2", POE2_EXCHANGE, POE2_STASH))
    leagues, listed = {}, {}
    for game, ex, st in games:
        leagues[game] = current_first(game, get(f"/{game}/api/economy/leagues") or [])
        if not leagues[game]:
            print(f"{game}: no leagues", file=sys.stderr)
            continue
        first = leagues[game][0]
        result = run(game, ex, st, first)
        if result["items"]:
            write(out_dir, f"{game}.json", result)
            listed[game] = [{"id": result["league"], "name": first.get("name") or result["league"], "file": f"{game}.json"}]
        if icons[game]:
            with open(os.path.join(out_dir, f"{game}_icons.json"), "w", encoding="utf-8") as f:
                json.dump(icons[game], f, separators=(",", ":"), ensure_ascii=False)
    # After the main files, so trouble with an odd league never costs anyone their prices.
    for game, ex, st in games:
        for league in leagues[game][1:] if game in listed else []:
            lid = league.get("id") or league.get("name")
            name = f"{game}_{slug(lid)}.json"
            try:
                if league_file(out_dir, name, game, ex, st, league):
                    listed[game].append({"id": lid, "name": league.get("name") or lid, "file": name})
            except Exception as e:  # noqa: BLE001
                print(f"  ! {game} {lid}: {e}", file=sys.stderr)
    write(out_dir, "leagues.json", listed)
    with open(os.path.join(out_dir, "debug.json"), "w", encoding="utf-8") as f:
        json.dump(debug, f, indent=1, ensure_ascii=False, default=str)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "prices")
