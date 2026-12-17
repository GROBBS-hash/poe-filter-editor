"""Builds core/data/poe2_craft.json for the PoE 2 Crafting page (17 Dec 2026, idea from Arbiter).

    python -I tools/build_craft_data2.py REPOE_POE2_DIR CACHE_DIR

REPOE_POE2_DIR holds base_items.min.json and mods.min.json from https://repoe-fork.github.io/poe2/ (the game's files).
CACHE_DIR keeps the poe2db pages, so a second run fetches nothing (poe2db at most one page every 2 seconds, like
Arbiter does).

What goes in:
- bases: every released gear base (name -> [item class, drop level, tags]).
- mods: every item prefix/suffix that can spawn somewhere, plus the "of the Essence" ones Perfect Essences add.
- weights: each mod tier's weight from poe2db ("DropChance": 1000/800/500/250…), as "Family|level" and "Family". GGG keeps PoE 2's real weights out
  of the game files (RePoE has 1 for every mod), and poe2db says its numbers are estimates: the page says so too.
- essences: each essence's guaranteed mod per item class (poe2db essence pages).
- omens: name and effect (poe2db's Omen page).
"""
import html
import json
import os
import re
import sys
import time
import urllib.request

UA = "Mozilla/5.0 (compatible; Lodestone PoE filter editor, crafting data; +https://github.com/GROBBS-hash/poe-filter-editor)"
GEAR = {"Body Armour", "Helmet", "Gloves", "Boots", "TowerShield", "Buckler", "Focus", "Targe", "CrestShield", "One Hand Mace",
        "Two Hand Mace", "Warstaff", "Crossbow", "Spear", "Bow", "Two Hand Sword", "Talisman", "Ring", "One Hand Sword", "Amulet",
        "Dagger", "One Hand Axe", "Two Hand Axe", "Flail", "Belt", "Wand", "Staff", "Sceptre", "Claw", "Quiver"}
# poe2db pages whose mod lists carry family weights (a missing page is skipped).
ATTR = ["str", "dex", "int", "str_dex", "str_int", "dex_int"]
WEIGHT_PAGES = ([f"{c}_{a}" for c in ["Body_Armours", "Helmets", "Gloves", "Boots"] for a in ATTR]
                + ["Amulets", "Rings", "Belts", "Quivers", "Foci", "Bucklers", "Tower_Shields", "Crest_Shields", "Targes", "Shields_str",
                   "Shields_str_dex", "Shields_str_int", "One_Hand_Maces", "Two_Hand_Maces", "Quarterstaves", "Spears", "Bows", "Crossbows",
                   "Wands", "Staves", "Sceptres", "Daggers", "Claws", "Flails", "Talismans", "One_Hand_Swords", "Two_Hand_Swords",
                   "One_Hand_Axes", "Two_Hand_Axes"])
# poe2db's class names on essence pages -> the game's item classes.
CLASS = {"Belts": ["Belt"], "Body Armours": ["Body Armour"], "Helmets": ["Helmet"], "Gloves": ["Gloves"], "Boots": ["Boots"],
         "Amulets": ["Amulet"], "Rings": ["Ring"], "Quivers": ["Quiver"], "Foci": ["Focus"], "Bucklers": ["Buckler"],
         "Shields": ["TowerShield", "CrestShield", "Targe"], "Tower Shields": ["TowerShield"], "Crest Shields": ["CrestShield"], "Targes": ["Targe"],
         "Bows": ["Bow"], "Crossbows": ["Crossbow"], "Wands": ["Wand"], "Staves": ["Staff"], "Sceptres": ["Sceptre"], "Quarterstaves": ["Warstaff"],
         "Spears": ["Spear"], "Daggers": ["Dagger"], "Claws": ["Claw"], "Flails": ["Flail"], "Talismans": ["Talisman"],
         "One Hand Maces": ["One Hand Mace"], "Two Hand Maces": ["Two Hand Mace"], "One Hand Swords": ["One Hand Sword"],
         "Two Hand Swords": ["Two Hand Sword"], "One Hand Axes": ["One Hand Axe"], "Two Hand Axes": ["Two Hand Axe"]}
last = [0.0]


def page(cache, slug):
    path = os.path.join(cache, slug + ".html")
    if os.path.exists(path):
        with open(path, encoding="utf-8", errors="replace") as f:
            return f.read()
    wait = 2.0 - (time.time() - last[0])
    if wait > 0:
        time.sleep(wait)
    last[0] = time.time()
    try:
        req = urllib.request.Request("https://poe2db.tw/us/" + slug, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=30) as r:
            body = r.read().decode("utf-8", errors="replace")
    except Exception as e:  # a page that isn't there: noted, skipped
        print("  skip", slug, e)
        body = ""
    with open(path, "w", encoding="utf-8") as f:
        f.write(body)
    return body


def plain(s):
    """Mod HTML -> game text: "+(120—139) to maximum Life"."""
    s = re.sub(r'<span class="ndash">—</span>', "-", s)
    s = re.sub(r"<br\s*/?>", "\n", s)
    s = re.sub(r"<[^>]+>", "", s)
    return html.unescape(s).replace("—", "-").strip()


def text_of(t):
    """RePoE text "[Quality|Maximum Quality]" -> "Maximum Quality"."""
    return re.sub(r"\[([^\]|]*\|)?([^\]]*)\]", r"\2", t or "")


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    repoe, cache = sys.argv[1], sys.argv[2]
    os.makedirs(cache, exist_ok=True)
    with open(os.path.join(repoe, "base_items.min.json"), encoding="utf-8") as f:
        base_items = json.load(f)
    with open(os.path.join(repoe, "mods.min.json"), encoding="utf-8") as f:
        mods = json.load(f)

    bases = {}
    for v in base_items.values():
        if v.get("domain") == "item" and v.get("release_state") == "released" and v.get("item_class") in GEAR and v.get("name"):
            bases[v["name"]] = [v["item_class"], v.get("drop_level", 1), v.get("tags", [])]

    out_mods = []
    for k, v in mods.items():
        if v.get("domain") != "item" or v.get("generation_type") not in ("prefix", "suffix"):
            continue
        sw = [[s["tag"], s["weight"]] for s in v.get("spawn_weights", [])]
        essence = k.startswith("Essence")
        if not essence and not any(w > 0 for _, w in sw):
            continue
        t = text_of(v.get("text"))
        if not t:
            continue
        out_mods.append({"id": k, "name": v.get("name", ""), "gen": v["generation_type"], "lvl": v.get("required_level", 1), "text": t,
                         "group": (v.get("groups") or [k])[0], "type": v.get("type") or k, "tags": v.get("implicit_tags", []), "sw": sw, "essence": essence})

    weights = {}
    print("family weights from poe2db…")
    for slug in WEIGHT_PAGES:
        body = page(cache, slug)
        # Per tier: "IncreasedLife|1" (family | required level), and each family's biggest as a fallback.
        for m in re.finditer(r'"Level":"(\d+)","ModGenerationTypeID":"\d+","ModFamilyList":\[([^\]]*)\],"DropChance":"(\d+)"', body):
            w = int(m.group(3))
            for fam in re.findall(r'"([^"]+)"', m.group(2)):
                weights[f"{fam}|{m.group(1)}"] = max(weights.get(f"{fam}|{m.group(1)}", 0), w)
                weights[fam] = max(weights.get(fam, 0), w)
    print(f"  {len(weights)} families weighed")

    print("essences from poe2db…")
    listing = page(cache, "Essence")
    slugs = sorted(set(re.findall(r'href="((?:Lesser_|Greater_|Perfect_)?Essence_of_[A-Za-z_]+)"', listing)))
    essences, unknown = [], set()
    for slug in slugs:
        body = page(cache, slug)
        rows = re.findall(r'<tr><td>(.*?)</td><td>(.*?)</td><td>(Prefix|Suffix)</td><td>(\d+)</td></tr>', body, re.S)
        got = {}
        for cls, mod, affix, lvl in rows:
            label = plain(cls)
            for c in CLASS.get(label, []):
                got.setdefault(c, {"text": plain(mod), "affix": affix.lower(), "lvl": int(lvl)})
            if label not in CLASS:
                unknown.add(label)
        if got:
            name = slug.replace("_", " ")
            # What it does, from the list page: "Upgrades a Magic item to a Rare item…" or (Perfect and the special ones)
            # "Removes a random modifier and augments a Rare item…".
            i = listing.find(">" + name + "<")
            does = plain(listing[i:i + 600]) if i >= 0 else ""
            essences.append({"name": name, "perfect": "Removes a random modifier" in does, "mods": got})
    if unknown:
        print("  classes not mapped:", sorted(unknown))
    print(f"  {len(essences)} essences")

    omen_page = page(cache, "Omen")
    omens = []
    for name, effect in re.findall(r'<a class="whiteitem Omen"[^>]*href="[^"]+">([^<]+)</a><div>.*?<div class="explicitMod">(.*?)</div>', omen_page, re.S):
        e = re.sub(r"\s+", " ", plain(effect))
        if not any(o["name"] == name for o in omens):
            omens.append({"name": html.unescape(name), "text": e})
    print(f"  {len(omens)} omens")

    data = {"bases": bases, "mods": out_mods, "weights": weights, "essences": essences, "omens": omens}
    here = os.path.dirname(os.path.abspath(__file__))
    path = os.path.join(here, "..", "core", "data", "poe2_craft.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(bases)} bases, {len(out_mods)} mods -> {os.path.normpath(path)} ({os.path.getsize(path) // 1024} KB)")


if __name__ == "__main__":
    main()
