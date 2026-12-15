-- The editor's Path of Building worker (28 Nov 2026, GROBBS: "real Path of Building numbers").
-- Runs inside the user's own Path of Building (its lua51.dll, working folder = the PoB install), started by the
-- editor with `--pob-worker`. One JSON request per line on stdin; every answer is one line starting "@@POB@@" on
-- stdout (PoB prints its own messages too, the editor skips those).
--   {"cmd":"load","xml":"<PathOfBuilding>...","stage":"Swap at Merciless Lab (level 68-90)"}
--   {"cmd":"compare","slot":"Helmet","items":["Rarity: RARE\n..."]}
arg = {}
package.path = "lua/?.lua;lua/?/init.lua;" .. package.path
package.cpath = "./?.dll;" .. package.cpath
SG_DEF = WORKER_DIR .. "/_SimpleGraphic.def.lua"
POST_DEF = WORKER_DIR .. "/inflate.lua"

local json
local function reply(t)
	io.write("@@POB@@", json.encode(t), "\n")
	io.flush()
end

dofile(WORKER_DIR .. "/HeadlessWrapper.lua")
json = require("dkjson")
if STARTUP_ERROR then
	reply({ error = "Path of Building didn't start: " .. tostring(STARTUP_ERROR) })
	return
end

-- The numbers the editor shows.
local KEYS = { "Life", "EnergyShield", "Mana", "Armour", "Evasion", "FireResist", "ColdResist", "LightningResist",
	"ChaosResist", "CombinedDPS", "TotalEHP", "Str", "Dex", "Int", "Spirit", "Ward" }
local function summary(o)
	local t = {}
	for _, k in ipairs(KEYS) do
		local v = o[k]
		if type(v) == "number" and v == v and v ~= math.huge and v ~= -math.huge then t[k] = v end
	end
	return t
end

-- The item set and tree named like the stage (the editor's stages are PoB's item sets).
local function pickStage(title)
	if not title or title == "" then return end
	local it = build.itemsTab
	for _, id in ipairs(it.itemSetOrderList) do
		local s = it.itemSets[id]
		if s and s.title == title then it:SetActiveItemSet(id) break end
	end
	for i, spec in ipairs(build.treeTab.specList) do
		if spec.title == title then build.treeTab:SetActiveSpec(i) break end
	end
	build.buildFlag = true
	runCallback("OnFrame")
end

-- Node power (4 Dec 2026, idea from PoB Redux, which uses PoB's own node power): what each notable and keystone
-- does to the loaded stage. Not taken (up to `depth` points away): the change from taking it with the points on the
-- way there. Taken: the change from refunding it with the points only it holds up. Damage is PoB's Full DPS (the
-- skills the build's author ticked "Include in Full DPS", so aura spectres don't count), else the main skill's,
-- else its minions' (minion builds); toughness is its Effective Hit Pool.
local function dps(o, full)
	if full then return o.FullDPS or 0 end
	local own = o.CombinedDPS or 0
	if own > 0 then return own end
	return o.Minion and o.Minion.CombinedDPS or 0
end
function nodePower(depth)
	local calc = build.calcsTab:GetMiscCalculator()
	local base = calc({}, true)
	-- Full DPS only when the build ticks skills for it.
	local full = (base.FullDPS or 0) > 0
	if not full then base = calc({}) end
	local list = {}
	local function add(node, taken, set, points)
		local o = calc(taken and { removeNodes = set } or { addNodes = set }, full)
		local s, ids = {}, {}
		for i, l in ipairs(node.sd or {}) do s[i] = l end
		for n in pairs(set) do ids[#ids + 1] = n.id end
		list[#list + 1] = {
			id = node.id, name = node.dn or node.name, kind = node.type, taken = taken, points = points, lines = s, path = ids,
			dps = dps(o, full) - dps(base, full), ehp = (o.TotalEHP or 0) - (base.TotalEHP or 0),
			life = (o.Life or 0) - (base.Life or 0), es = (o.EnergyShield or 0) - (base.EnergyShield or 0),
		}
	end
	for _, node in pairs(build.spec.nodes) do
		if (node.type == "Notable" or node.type == "Keystone") and not node.ascendancyName and node.modKey ~= ""
			and not build.calcsTab.mainEnv.grantedPassives[node.id] then
			if node.alloc then
				local set, n = {}, 0
				for _, d in ipairs(node.depends or { node }) do set[d] = true n = n + 1 end
				add(node, true, set, n)
			elseif node.path and #node.path > 0 and #node.path <= depth then
				local set = {}
				for _, p in ipairs(node.path) do set[p] = true end
				add(node, false, set, #node.path)
			end
		end
	end
	return { base = { dps = dps(base, full), full = full, ehp = base.TotalEHP or 0, life = base.Life or 0, es = base.EnergyShield or 0 },
		nodes = list }
end

-- Best gains first (15 Dec 2026, PoE 2 own builds): what each change does to the loaded build. A change is
--   { add = {node ids}, remove = {node ids} }  passives taken / taken back (a route step, a respec)
--   { slot = "Gloves", item = "Rarity: RARE ..." } an item in a slot (a trade listing)
--   { xml = "<PathOfBuilding2>..." }           a whole other version of the build (gem links changed)
-- Answers base and, per change, the new damage / Effective Hit Pool / life / ES, or its error.
function gains(changes, baseXml)
	local calc = build.calcsTab:GetMiscCalculator()
	local first = calc({}, true)
	local full = (first.FullDPS or 0) > 0
	local base = full and first or calc({})
	local function nums(o) return { dps = dps(o, full), ehp = o.TotalEHP or 0, life = o.Life or 0, es = o.EnergyShield or 0 } end
	local out = { base = nums(base), full = full, changes = {} }
	local reload = false
	for i, ch in ipairs(changes or {}) do
		local good, res = pcall(function()
			if ch.xml then
				loadBuildFromXML(ch.xml, "build")
				reload = true
				local c2 = build.calcsTab:GetMiscCalculator()
				return nums(c2({}, full))
			end
			if reload then loadBuildFromXML(baseXml, "build") reload = false calc = build.calcsTab:GetMiscCalculator() end
			if ch.item then
				local item = new("Item"):Item(ch.item)
				if not item.base then return { error = "Path of Building doesn't know this item" } end
				return nums(calc({ repSlotName = ch.slot, repItem = item }, full))
			end
			local add, rem, missing = {}, {}, 0
			for _, id in ipairs(ch.add or {}) do local n = build.spec.nodes[id] if n then add[n] = true else missing = missing + 1 end end
			for _, id in ipairs(ch.remove or {}) do local n = build.spec.nodes[id] if n then rem[n] = true else missing = missing + 1 end end
			local r = nums(calc({ addNodes = next(add) and add or nil, removeNodes = next(rem) and rem or nil }, full))
			r.missing = missing
			return r
		end)
		out.changes[i] = good and res or { error = tostring(res) }
	end
	if reload then loadBuildFromXML(baseXml, "build") end
	return out
end

reply({ ready = true })
for line in io.lines() do
	local ok, err = pcall(function()
		local req = json.decode(line)
		if not req then error("not JSON") end
		if req.cmd == "load" then
			loadBuildFromXML(req.xml, "build")
			pickStage(req.stage)
			local calc = build.calcsTab:GetMiscCalculator()
			reply({ ok = true, base = summary(calc({})) })
		elseif req.cmd == "compare" then
			if not build or not build.calcsTab then error("no build loaded") end
			local calc = build.calcsTab:GetMiscCalculator()
			local out = { base = summary(calc({})), items = {} }
			for i, text in ipairs(req.items or {}) do
				local good, res = pcall(function()
					local item = new("Item"):Item(text)
					if not item.base then return { error = "PoB doesn't know this item" } end
					return summary(calc({ repSlotName = req.slot, repItem = item }))
				end)
				out.items[i] = good and res or { error = tostring(res) }
			end
			reply(out)
		elseif req.cmd == "power" then
			if not build or not build.calcsTab then error("no build loaded") end
			reply(nodePower(req.depth or 12))
		elseif req.cmd == "gains" then
			if not build or not build.calcsTab then error("no build loaded") end
			reply(gains(req.changes, req.xml))
		elseif req.cmd == "ping" then
			reply({ ok = true })
		else
			error("unknown command " .. tostring(req.cmd))
		end
	end)
	if not ok then reply({ error = tostring(err) }) end
end
