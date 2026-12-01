-- Path of Building without its window, for checking build numbers from the command line (29 Nov 2026).
-- Setup: download PoB's source zip from GitHub (PathOfBuildingCommunity/PathOfBuilding, a release tag) and unzip it;
-- build the runner: cargo build --release --manifest-path tools/pob_headless/luahost/Cargo.toml
-- Run (from PoB's src folder, with its runtime folder on PATH):
--   luahost.exe <PoB>/runtime <repo>/tools/pob_headless/pobcalc.lua build1.xml [build2.xml ...]
-- Prints life, DPS, EHP, resistances etc. for each build (PoB XML, not the code). Checked: matches SebK's PoB exactly.
-- Run from PoB's src folder:  luahost <runtime> pobcalc.lua <build.xml> [more.xml ...]
local args = POBCALC_SETUP_ONLY and {} or { ... }
package.path = "../runtime/lua/?.lua;../runtime/lua/?/init.lua;" .. package.path
package.cpath = "../runtime/?.dll;" .. package.cpath
arg = {}
io.read = function() return "" end
-- Real Inflate/Deflate through PoB's own zlib1.dll (the headless stubs return "").
local ffi = require("ffi")
ffi.cdef [[
typedef struct { const unsigned char *next_in; unsigned avail_in; unsigned long total_in;
  unsigned char *next_out; unsigned avail_out; unsigned long total_out; const char *msg; void *state;
  void *zalloc; void *zfree; void *opaque; int data_type; unsigned long adler; unsigned long reserved; } z_stream;
int inflateInit2_(z_stream *s, int windowBits, const char *version, int size);
int inflate(z_stream *s, int flush); int inflateEnd(z_stream *s);
int deflateInit2_(z_stream *s, int level, int method, int windowBits, int memLevel, int strategy, const char *version, int size);
int deflate(z_stream *s, int flush); int deflateEnd(z_stream *s);
const char *zlibVersion(void);
]]
local z = ffi.load("../runtime/zlib1.dll")
local function pump(init, step, finish, data)
  local s = ffi.new("z_stream"); init(s)
  s.next_in = data; s.avail_in = #data
  local out, buf, n = {}, ffi.new("unsigned char[?]", 65536), 65536
  repeat
    s.next_out = buf; s.avail_out = n
    local r = step(s)
    out[#out + 1] = ffi.string(buf, n - s.avail_out)
    if r ~= 0 and r ~= 1 then finish(s); return nil, "zlib error " .. r end
  until r == 1
  finish(s); return table.concat(out)
end
local _SGInflate = function(data)
  return pump(function(s) z.inflateInit2_(s, 47, z.zlibVersion(), ffi.sizeof("z_stream")) end,
    function(s) return z.inflate(s, 0) end, function(s) z.inflateEnd(s) end, data)
end
local _SGDeflate = function(data, isGzip)
  return pump(function(s) z.deflateInit2_(s, 9, 8, isGzip and 31 or 15, 8, 0, z.zlibVersion(), ffi.sizeof("z_stream")) end,
    function(s) return z.deflate(s, 4) end, function(s) z.deflateEnd(s) end, data)
end
local l_dofile = dofile
dofile = function(p, ...)
  local r = { l_dofile(p, ...) }
  if p == "_SimpleGraphic.def.lua" then Inflate = _SGInflate; Deflate = _SGDeflate end
  return unpack(r)
end
dofile("HeadlessWrapper.lua")
if POBCALC_SETUP_ONLY then return end
local keys = { "Life", "EnergyShield", "Ward", "Mana", "TotalDPS", "CombinedDPS", "FullDPS", "AverageHit", "Speed", "CritChance", "CritMultiplier",
  "TotalEHP", "PhysicalMaximumHitTaken", "FireMaximumHitTaken", "ColdMaximumHitTaken", "LightningMaximumHitTaken", "ChaosMaximumHitTaken",
  "FireResist", "ColdResist", "LightningResist", "ChaosResist", "SpellBlockChance", "BlockChance", "EffectiveMovementSpeedMod", "ProjectileCount", "AreaOfEffectRadius", "AreaOfEffectRadiusMetres" }
-- More outputs on request, e.g. POBCALC_KEYS="Str,ReqStr,Dex,ReqDex" (any key of PoB's main output).
for k in (os.getenv("POBCALC_KEYS") or ""):gmatch("[^,%s]+") do keys[#keys + 1] = k end
for _, path in ipairs(args) do
  local f = assert(io.open(path, "rb")); local xml = f:read("*a"); f:close()
  loadBuildFromXML(xml, path)
  for _ = 1, 3 do runCallback("OnFrame") end
  if __mainObject__.promptMsg then print("PROMPT: " .. tostring(__mainObject__.promptMsg)) end
  build = __mainObject__.main.modes["BUILD"]
  local o = build.calcsTab and build.calcsTab.mainOutput
  if not o then print("no output; calcsTab=" .. tostring(build.calcsTab)) end
  local line = { "== " .. path }
  local g = build.skillsTab.socketGroupList[build.mainSocketGroup]
  if g and g.displayLabel then line[#line + 1] = "[" .. g.displayLabel .. "]" end
  for _, k in ipairs(keys) do
    local v = o[k]
    if type(v) == "number" then line[#line + 1] = string.format("%s=%.6g", k, v) end
  end
  print(table.concat(line, "  "))
end
