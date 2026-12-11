"""The PoE 2 passive tree's pictures (node icons and frames) for the guide tree (12 Dec 2026).

Source: Grinding Gear Games' own export for tool makers, https://github.com/grindinggear/poe2-skilltree-export
(data.json plus assets/). Download it, then:

    python tools/build_tree_art_poe2.py <export folder> [public/tree2]

Writes, next to the sheets it copies (skills.webp, skills-disabled.webp, frame.webp):
    art.json {"scale": 0.5,
              "icons": {node id: [x, y, size]},      # the same spot on skills.webp (taken) and skills-disabled.webp
              "frames": {name: [x, y, w, h]}}        # on frame.webp
Node ids are the game's, the same as public/tree_poe2.json.
"""

import json
import os
import shutil
import sys

FRAMES = ["PSSkillFrame", "PSSkillFrameActive", "NotableFrameUnallocated", "NotableFrameAllocated",
          "KeystoneFrameUnallocated", "KeystoneFrameAllocated", "JewelFrameUnallocated", "JewelFrameAllocated",
          "AscendancyFrameNormalUnallocated", "AscendancyFrameNormalAllocated",
          "AscendancyFrameNotableUnallocated", "AscendancyFrameNotableAllocated", "AscendancyStartNode"]


def main(src, out):
    data = json.load(open(os.path.join(src, "data.json"), encoding="utf-8"))
    sheet = json.load(open(os.path.join(src, "assets", "skills.json")))
    frame = json.load(open(os.path.join(src, "assets", "frame.json")))
    spots = sheet["frames"]
    icons = {}
    for nid, n in data["nodes"].items():
        icon = n.get("icon")
        if not icon or n.get("isMastery") or n.get("isJewelSocket"):
            continue
        first = "keystone" if n.get("isKeystone") else "notable" if n.get("isNotable") else "normal"
        for kind in [first, "notable", "normal", "keystone"]:
            f = spots.get(f"{kind}Active:{icon}")
            if f:
                f = f["frame"]
                icons[nid] = [f["x"], f["y"], f["w"]]
                break
    frames = {}
    for name in FRAMES:
        f = frame["frames"][f"frame:{name}"]["frame"]
        frames[name] = [f["x"], f["y"], f["w"], f["h"]]
    os.makedirs(out, exist_ok=True)
    for f in ["skills.webp", "skills-disabled.webp", "frame.webp"]:
        shutil.copyfile(os.path.join(src, "assets", f), os.path.join(out, f))
    json.dump({"scale": float(sheet["meta"]["scale"]), "icons": icons, "frames": frames},
              open(os.path.join(out, "art.json"), "w", encoding="utf-8"), separators=(",", ":"))
    print(len(icons), "icons,", len(frames), "frames")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "public/tree2")
