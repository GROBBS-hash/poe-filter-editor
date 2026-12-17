"""Builds core/data/exchange_names.json: the game's Currency Exchange item ids (metadata paths) -> names, for the
Convert helper (17 Dec 2026, idea from Arbiter). GGG's hourly exchange digest names items by metadata path only
("Metadata/Items/Currency/CurrencyAddModToRare" = Exalted Orb); RePoE's base_items has the names.

    python -I tools/build_exchange_names.py POE1_BASE_ITEMS POE1_DIGEST POE2_BASE_ITEMS POE2_DIGEST

base_items: https://repoe-fork.github.io/base_items.min.json and https://repoe-fork.github.io/poe2/base_items.min.json
digest:     https://web.poecdn.com/api/currency-exchange/{unix_hour} and .../currency-exchange/poe2/{unix_hour}
Keeps every item seen in the digest, plus every item of the stackable classes the exchange trades (so items that
didn't trade that hour still get a name). Ids are stored without "Metadata/Items/".
"""
import json
import os
import sys

CLASSES = {"StackableCurrency", "SoulCore", "Omen", "MapFragment", "VaultKey", "PinnacleKeyStackable", "Breachstone",
           "DelveStackableSocketableCurrency", "AtlasCurrency", "UncutSkillGemStackable", "UncutReservationGemStackable",
           "UncutSupportGemStackable", "IncubatorStackable", "Expedition2Logbooks"}
PREFIX = "Metadata/Items/"


def names(base_path, digest_path):
    with open(base_path, encoding="utf-8") as f:
        base = json.load(f)
    with open(digest_path, encoding="utf-8") as f:
        digest = json.load(f)
    seen = {i for m in digest["markets"] for i in m["market_pair"]}
    out = {}
    for k, v in base.items():
        if (k in seen or v.get("item_class") in CLASSES) and v.get("name") and k.startswith(PREFIX):
            out[k[len(PREFIX):]] = v["name"]
    return dict(sorted(out.items()))


def main():
    a = sys.argv[1:]
    if len(a) != 4:
        sys.exit(__doc__)
    data = {"poe1": names(a[0], a[1]), "poe2": names(a[2], a[3])}
    here = os.path.dirname(os.path.abspath(__file__))
    path = os.path.join(here, "..", "core", "data", "exchange_names.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print(f"poe1 {len(data['poe1'])}, poe2 {len(data['poe2'])} -> {os.path.normpath(path)}")


if __name__ == "__main__":
    main()
