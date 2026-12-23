"""PoE 2: the level each active skill and each unique can first be used at (23 Dec 2026, he asked that a guide's stage only
shows skills he can use there). From Path of Building's PoE 2 data on GitHub (MIT); bases from core/data/poe2_bases.json.
Run after a patch: python tools/build_gem_levels.py  ->  src/data/gemLevels.json, src/data/gearLevels.json"""
import json, pathlib, re, urllib.request

PB = "https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/dev/src/Data/"
ROOT = pathlib.Path(__file__).resolve().parent.parent
get = lambda p: urllib.request.urlopen(PB + p, timeout=60).read().decode("utf-8")

levels = {}
for f in ["act_int", "act_str", "act_dex", "other"]:
    for m in re.finditer(r'\nskills\["([^"]+)"\] = \{(.*?)(?=\nskills\["|\Z)', get(f"Skills/{f}.lua"), re.S):
        lv = {int(a): int(b) for a, b in re.findall(r"\[(\d+)\] = \{[^\n]*?levelRequirement = (\d+)", m[2])}
        if lv: levels.setdefault(m[1], lv)
gems = {}
for b in re.split(r'\n\t\["Metadata/', get("Gems.lua"))[1:]:
    field = lambda k: (re.search(k + r' = "?([^",\n]+)"?,', b) or [0, None])[1]
    name = re.search(r'\tname = "((?:[^"\\]|\\.)*)"', b)
    tier = int(field("Tier") or 0)
    # Tier 0: a skill that comes with an item. Usable whenever the item is.
    if not name or tier <= 0 or field("gemType") == "Support": continue
    need = levels.get(field("grantedEffectId"), {}).get(tier)
    if need is not None: gems[name[1]] = min(gems.get(name[1], 999), max(need, 1))
assert len(gems) > 200 and gems["Incinerate"] > 1, "Path of Building's files changed shape"

data = json.loads((ROOT / "core/data/poe2_bases.json").read_text(encoding="utf-8"))
rows = data if isinstance(data, list) else next(v for v in data.values() if isinstance(v, list))
bases = {r["n"]: max(r["l"], 1) for r in rows}
# Jewellery, flasks and charms aren't in that file.
for k in ["amulet", "ring", "belt", "flask", "charm", "boots"]:
    try: text = get(f"Bases/{k}.lua")
    except Exception: continue
    for block in re.split(r'\nitemBases\["', text)[1:]:
        n, r = re.search(r'\tname = "([^"]+)"', block), re.search(r"\treq = \{[^\n]*?level = (\d+)", block)
        if n: bases.setdefault(n[1], int(r[1]) if r else 1)
gear = dict(bases)
KINDS = "amulet ring belt body boots gloves helmet shield wand staff sword mace crossbow bow spear focus sceptre quiver flask jewel axe dagger flail claw".split()
for k in KINDS:
    try: text = get(f"Uniques/{k}.lua")
    except Exception: continue
    for block in re.findall(r"\[\[\n(.*?)\]\]", text, re.S):
        lines = block.strip().split("\n")
        if len(lines) < 2: continue
        need = re.search(r"^(?:Requires Level|LevelReq:?) (\d+)", block, re.M)
        lv = int(need[1]) if need else bases.get(lines[1])
        if lv: gear[lines[0]] = lv
for file, d in [("gemLevels", gems), ("gearLevels", gear)]:
    (ROOT / f"src/data/{file}.json").write_text("{\n" + ",\n".join(f"{json.dumps(k, ensure_ascii=False)}:{v}" for k, v in sorted(d.items())) + "\n}\n", encoding="utf-8")
    print(file, len(d))
