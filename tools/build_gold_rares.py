"""PoE 2 "Rares for gold" (17 Dec 2026): what an identified rare of each base sells to a vendor for, by item level.

Writes core/data/poe2_gold_rares.json. Inputs:
  1. a folder with the game's price tables as CSV, from RePoE's export of the current game data
     https://raw.githubusercontent.com/repoe-fork/dat-export/develop/current/poe2/heuristics/csv/<Table>.csv
     (BaseItemTypes, ItemClasses, GoldBaseTypePrices, GoldModPrices, Mods)
  2. core/data/poe2_craft.json (mods with their spawn tags and weights, for rolling likely rares)
  3. (optional) RePoE's base_items.min.json, https://repoe-fork.github.io/poe2/ , for the tags of bases the crafting data
     doesn't have: traps (19 Dec 2026: a rare Medallion Trap in the campaign had no gold look, because poe2_craft.json was
     made before traps and every trap was left out). Those are rolled after the rest, so no other base's numbers move.

Bases the game's GoldBaseTypePrices has no row for yet (19 Dec 2026: the 1.0 rings, amulets and belts such as Abyssal
Signet, Two-Stone Ring and Corona Amulet, missing even from the newest export) get their class's price when every base
of the class has the same one (rings 1000, amulets 1500, belts 800), else the price of the same class's base nearest in
drop level. They're rolled last too.

The sell price, as worked out from the game client by fans (LocalExile2's Poe2Shops) and checked against these tables:
  value = base cost (GoldBaseTypePrices) + for each explicit mod: its GoldModPrices value + base cost x its percent / 100
  identified rare: value x 2 (unidentified: base cost x 6); then x (100 + quality) / 100; gold = value x 11 / 100.
Size, sockets and corruption don't change it. Item level only does through the mod tiers it can roll, so each base is
rolled many times at a few item levels (4, 5 or 6 mods; jewels 3 or 4) and the average kept.

Run: python -I tools/build_gold_rares.py <csv folder> core/data/poe2_craft.json core/data/poe2_gold_rares.json [base_items.min.json]
"""
import csv, collections, json, random, sys

D, CRAFT, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
REPOE = sys.argv[4] if len(sys.argv) > 4 else None
BANDS = [20, 45, 65, 75, 82]
ROLLS = 400
SELL = 0.11


def rows(n):
    with open(f"{D}/{n}.csv", encoding="utf-8") as f:
        return list(csv.DictReader(f))


bit, ic, gb, gm, M = rows("BaseItemTypes"), rows("ItemClasses"), rows("GoldBaseTypePrices"), rows("GoldModPrices"), rows("Mods")
icn = {int(r["rownum"]): r["Name"] for r in ic}
cost = {int(r["BaseItemType"]): int(r["Cost"]) for r in gb}
mod_row = {int(r["rownum"]): r for r in M}
gold = {mod_row[int(r["Mod"])]["Id"]: (int(r["Value"]), int(r["BasePricePercent"])) for r in gm if int(r["Mod"]) in mod_row}

GEAR = {"Amulets", "Rings", "Belts", "Body Armours", "Helmets", "Gloves", "Boots", "Bows", "Crossbows", "Quivers",
        "Daggers", "Claws", "One Hand Swords", "One Hand Axes", "One Hand Maces", "Two Hand Swords", "Two Hand Axes",
        "Two Hand Maces", "Spears", "Flails", "Quarterstaves", "Staves", "Wands", "Sceptres", "Talismans", "Foci",
        "Bucklers", "Tower Shields", "Crest Shields", "Targes", "Traps", "Jewels"}
info, uncosted = {}, []
for r in bit:
    i = int(r["rownum"])
    cls = icn.get(int(r["ItemClass"]), "?")
    if cls not in GEAR or not r["Name"] or "[DNT]" in r["Name"]:
        continue
    if "Unique" in r["Id"] or "Demigod" in r["Id"]:
        continue
    if i not in cost:
        uncosted.append(r)
        continue
    info.setdefault(r["Name"], (cls, int(r["Width"]), int(r["Height"]), cost[i]))

# A price for the bases with no row (see the top), kept apart so they're rolled after the rest.
by_class = collections.defaultdict(list)
for r in bit:
    i = int(r["rownum"])
    if i in cost and r["Name"] and "Unique" not in r["Id"]:
        by_class[icn.get(int(r["ItemClass"]), "?")].append((int(r["DropLevel"] or 1), cost[i]))
guessed = {}
for r in uncosted:
    cls, lvl = icn.get(int(r["ItemClass"]), "?"), int(r["DropLevel"] or 1)
    known_costs = by_class.get(cls)
    if not known_costs or r["Name"] in info or r["Name"] in guessed:
        continue
    c = known_costs[0][1] if len({c for _, c in known_costs}) == 1 else min(known_costs, key=lambda x: abs(x[0] - lvl))[1]
    guessed[r["Name"]] = (cls, int(r["Width"]), int(r["Height"]), c)

cr = json.load(open(CRAFT, encoding="utf-8"))
W = cr["weights"]
mods = [m for m in cr["mods"] if not m["essence"] and m["gen"] in ("prefix", "suffix")]


def weight(m):
    return W.get(f"{m['group']}|{m['lvl']}", W.get(m["group"], 1000))


def pool(tags, lvl):
    t = set(tags)
    out = []
    for m in mods:
        if m["lvl"] > lvl:
            continue
        w = next((w for tag, w in m["sw"] if tag in t), 0)
        if w > 0:
            out.append((m, weight(m)))
    return out


def roll(p, n, maxside):
    chosen, groups, side = [], set(), collections.Counter()
    for _ in range(n):
        cand = [(m, w) for m, w in p if m["group"] not in groups and side[m["gen"]] < maxside]
        if not cand:
            break
        x = random.random() * sum(w for _, w in cand)
        for m, w in cand:
            x -= w
            if x <= 0:
                break
        chosen.append(m)
        groups.add(m["group"])
        side[m["gen"]] += 1
    return chosen


def jewel_mod_gold():
    """Jewel mods aren't in poe2_craft.json: their average price row (Mods domain 11 = jewels)."""
    vals = [gold[r["Id"]] for r in M if r["Domain"] == "11" and r["GenerationType"] in ("1", "2") and r["Id"] in gold]
    if not vals:
        return 1406, 40
    return sum(v for v, _ in vals) / len(vals), sum(p for _, p in vals) / len(vals)


def rolled(tags, c):
    """The average gold of an identified rare of this base, at each item level band."""
    vals = []
    for lvl in BANDS:
        p = pool(tags, lvl)
        if not p:
            vals.append(int(c * 2 * SELL))
            continue
        tot = 0
        for _ in range(ROLLS):
            r = random.random()
            n = 4 if r < 7 / 12 else (5 if r < 11 / 12 else 6)
            v = c
            for m in roll(p, n, 3):
                gv, gp = gold.get(m["id"], (0, 0))
                v += gv + c * gp // 100
            tot += int(v * 2 * SELL)
        vals.append(tot // ROLLS)
    return vals


random.seed(1)
jv, jp = jewel_mod_gold()
out, missing = [], []
for name in sorted(info):
    cls, w, h, c = info[name]
    if cls == "Jewels":
        # 3 or 4 mods, the same at any item level we care about.
        per_mod = jv + c * jp / 100
        g = int((c + 3.5 * per_mod) * 2 * SELL)
        vals = [g] * len(BANDS)
    else:
        b = cr["bases"].get(name)
        if not b:
            missing.append(name)
            continue
        vals = rolled(b[2], c)
    out.append([name, cls, w, h, vals])

# Bases the crafting data doesn't have (traps), with their tags from RePoE; their own random numbers, after the rest.
released = {}
if REPOE:
    for v in json.load(open(REPOE, encoding="utf-8")).values():
        if v.get("domain") == "item" and v.get("name"):
            ok = v.get("release_state") == "released"
            if ok or v["name"] not in released:
                released[v["name"]] = (ok, v.get("tags", []))
    random.seed(2)
    for name in missing:
        if released.get(name, (False,))[0]:
            cls, w, h, c = info[name]
            out.append([name, cls, w, h, rolled(released[name][1], c)])
# Then the bases with a guessed price (released ones only, when RePoE says), after that.
random.seed(3)
for name in sorted(guessed):
    cls, w, h, c = guessed[name]
    if released and not released.get(name, (False,))[0]:
        continue
    tags = cr["bases"][name][2] if name in cr["bases"] else released.get(name, (False, None))[1]
    if not tags or "not_for_sale" in tags:   # made by skills (Energy Blade), never dropped
        continue
    out.append([name, cls, w, h, rolled(tags, c)])
out.sort(key=lambda b: b[0])

# Not drops in 1.0: crafted Runeforged bases, and claws (the game doesn't have them yet). Flails and axes went in on
# 19 Dec 2026: the trade site lists them now (the app still leaves out any name the game doesn't have).
NOT_DROPS = {"Claws"}
out = [b for b in out if not b[0].startswith(("Runeforged ", "Runemastered ")) and b[1] not in NOT_DROPS]
json.dump({"bands": BANDS, "sell": "identified rare, average gold", "bases": out}, open(OUT, "w", encoding="utf-8"),
          separators=(",", ":"))
print(len(out), "bases written")
