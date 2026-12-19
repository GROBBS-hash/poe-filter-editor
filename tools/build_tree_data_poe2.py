"""Builds the PoE 2 passive tree drawing data the app ships with (same shape as tools/build_tree_data.py makes for PoE 1).

    public/tree_poe2.json
    {
      "bounds": [min_x, min_y, max_x, max_y],
      "nodes": {id: [x, y, kind, name, [stats], ascendancy or "", {class: [name, [stats]]} (only when it differs by class)]},
      "edges": [[a, b] | [a, b, cx, cy, r]],   # with a centre + radius when the line is an arc
    }
    kind: 0 small, 1 notable, 2 keystone, 3 (unused), 4 jewel socket, 5 class start, 6 ascendancy start
    "locks": {id: [ids]}: passives hidden in game until every passive listed is taken (PoB's unlockConstraint)

Source: Path of Building (PoE 2)'s tree, src/TreeData/<version>/tree.lua in
https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2 (a Lua table; read here without Lua).
Node ids are the game's own, the same ids Mobalytics guides keep as "node-<id>".
Usage: python tools/build_tree_data_poe2.py <path to tree.lua> [out]
"""

import json
import math
import re
import sys

TOK = re.compile(r'\s*(?:(\{)|(\})|(,)|(=)|\[("(?:[^"\\]|\\.)*"|-?\d+)\]|("(?:[^"\\]|\\.)*")'
                 r'|(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)|(true|false|nil)|([A-Za-z_]\w*))', re.S)


def read_lua(text):
    """A `return { ... }` Lua table literal → Python (tables with keys 1..n become lists)."""
    toks, pos = [], text.index("return") + 6
    while True:
        m = TOK.match(text, pos)
        if not m:
            break
        pos = m.end()
        toks.append(m)
    i = 0

    def val():
        nonlocal i
        m = toks[i]
        i += 1
        if m.group(1):
            return table()
        if m.group(6):
            return json.loads(m.group(6))
        if m.group(7):
            s = m.group(7)
            return float(s) if re.search(r"[.eE]", s) else int(s)
        if m.group(8):
            return {"true": True, "false": False, "nil": None}[m.group(8)]
        raise SyntaxError(m.group(0))

    def table():
        nonlocal i
        d, n = {}, 1
        while True:
            m = toks[i]
            if m.group(2):
                i += 1
                break
            if m.group(3):
                i += 1
                continue
            if m.group(5) is not None and toks[i + 1].group(4):
                k = m.group(5)
                k = json.loads(k) if k.startswith('"') else int(k)
                i += 2
                d[k] = val()
            elif m.group(9) and toks[i + 1].group(4):
                i += 2
                d[m.group(9)] = val()
            else:
                d[n] = val()
                n += 1
        if d and all(isinstance(k, int) for k in d) and sorted(d) == list(range(1, len(d) + 1)):
            return [d[k] for k in range(1, len(d) + 1)]
        return {str(k): v for k, v in d.items()}

    return val()


def lines(v):
    """A list of stat lines (an empty Lua table reads as {}; older trees kept two lines in one with a newline)."""
    v = v if isinstance(v, list) else list(v.values()) if isinstance(v, dict) else []
    return [x for s in v for x in str(s).split("\n")]


def main(src, out):
    d = read_lua(open(src, encoding="utf-8").read())
    radii = d["constants"]["orbitRadii"]
    angles = d["constants"]["orbitAnglesByOrbit"]
    groups = d["groups"]
    group = (lambda g: groups[g - 1]) if isinstance(groups, list) else (lambda g: groups[str(g)])
    nodes, info = {}, {}
    for nid, n in d["nodes"].items():
        if "group" not in n or n.get("isOnlyImage"):
            continue
        g = group(n["group"])
        r = radii[n["orbit"]]
        a = angles[n["orbit"]][n["orbitIndex"]] if r else 0
        x, y = g["x"] + r * math.sin(a), g["y"] - r * math.cos(a)
        kind = (6 if n.get("isAscendancyStart") else 5 if n.get("classesStart") else 2 if n.get("isKeystone")
                else 4 if n.get("isJewelSocket") else 1 if n.get("isNotable") else 0)
        nodes[nid] = [round(x, 1), round(y, 1), kind, n.get("name", ""), lines(n.get("stats")), n.get("ascendancyName", "")]
        if isinstance(n.get("options"), dict):  # the class start areas: some passives are another passive for some classes
            nodes[nid].append({c: [o.get("name", ""), lines(o.get("stats"))] for c, o in n["options"].items()})
        info[nid] = (n["group"], n["orbit"], n.get("ascendancyName", ""), kind)

    edges, seen = [], set()
    for nid, n in d["nodes"].items():
        if nid not in nodes:
            continue
        for c in n.get("connections", []):
            o = str(c["id"])
            key = tuple(sorted((int(nid), int(o))))
            if o not in nodes or key in seen:
                continue
            seen.add(key)
            ga, oa, asc_a, ka = info[nid]
            gb, ob, asc_b, kb = info[o]
            if asc_a != asc_b or (ka == 5 and kb == 5):
                continue  # no lines from an ascendancy to the main tree, or between class starts
            if ga == gb and oa == ob and oa != 0:
                g = group(ga)
                edges.append([int(nid), int(o), round(g["x"], 1), round(g["y"], 1), radii[oa]])
            else:
                edges.append([int(nid), int(o)])

    # Passives the game hides until others are taken (19 Dec 2026: Viridi's Boon only appears once you have Spring
    # Forest and Autumn Forest; ~200 passives exist only for an Oracle with The Unseen Path).
    locks = {nid: n["unlockConstraint"]["nodes"] for nid, n in d["nodes"].items()
             if nid in nodes and isinstance(n.get("unlockConstraint"), dict) and n["unlockConstraint"].get("nodes")}

    xs = [v[0] for v in nodes.values() if not v[5]]
    ys = [v[1] for v in nodes.values() if not v[5]]
    data = {"bounds": [min(xs), min(ys), max(xs), max(ys)], "nodes": nodes, "edges": edges,
            "classes": [c["name"] for c in d["classes"]], "locks": locks}
    json.dump(data, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(len(nodes), "nodes,", len(edges), "edges")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "public/tree_poe2.json")
