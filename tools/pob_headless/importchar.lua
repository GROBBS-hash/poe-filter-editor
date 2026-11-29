-- Turn a character from pathofexile.com into a PoB build XML, without PoB's window (29 Nov 2026).
-- items.json = character-window/get-items, passives.json = character-window/get-passive-skills (same character).
-- Run like pobcalc.lua:  luahost.exe <PoB>/runtime <repo>/tools/pob_headless/importchar.lua items.json passives.json out.xml ["Main skill name"]
local itemsFile, passivesFile, outFile, mainSkill = ...
local here = debug.getinfo(1, "S").source:sub(2):gsub("[^/\\]*$", "")
-- Reuse pobcalc.lua's set-up (real Inflate, arg, no prompts) without its build loop.
POBCALC_SETUP_ONLY = true
dofile(here .. "pobcalc.lua")
local dkjson = require "dkjson"
local function readJson(p) local f = assert(io.open(p, "rb")); local t = f:read("*a"); f:close(); return dkjson.decode(t) end
local items, passives = readJson(itemsFile), readJson(passivesFile)

newBuild()
build = __mainObject__.main.modes["BUILD"]
local charData = items.character
charData.equipment = items.items
charData.passives = passives
charData.jewels = passives.items
build.importTab:ImportPassiveTreeAndJewels(charData, true)
build.importTab:ImportItemsAndSkills(charData, true, true, false)
for _ = 1, 3 do runCallback("OnFrame") end
-- Pick the main skill group: the one holding the named skill, else PoB's own choice.
if mainSkill then
  for i, group in ipairs(build.skillsTab.socketGroupList) do
    for _, gem in ipairs(group.gemList) do
      if gem.nameSpec == mainSkill then build.mainSocketGroup = i end
    end
  end
end
build.buildFlag = true
for _ = 1, 3 do runCallback("OnFrame") end
local xml = build:SaveDB("import")
local f = assert(io.open(outFile, "wb")); f:write(xml); f:close()
local o = build.calcsTab.mainOutput
print(string.format("imported %s: Life=%d TotalDPS=%.4g", charData.name or "?", o.Life or 0, o.TotalDPS or 0))
