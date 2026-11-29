// BRAZZ & BLOOD - Ninjins zone converter
// Turns the Ninjins PvP/PvE Upgraded "zones" folder into a small zones.json for the website map.
// files: { "zones/NoBuildZones/NO_BUILD_MAIN_TRADER.json": "<text>", ... }
// Event zones (airdrops, heli crashes, grave crosses) move around, so they're left out.
(function (root) {
  "use strict";
  function parse(text, path, errors) {
    try { return JSON.parse(String(text).replace(/^﻿/, "")); }
    catch (e) { errors.push(path + ": " + e.message); return null; }
  }
  function nice(s) {
    return String(s || "").trim().toLowerCase().replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); })
      .replace(/\bBm\b/g, "BM").replace(/\bKmuc\b/g, "KMUC").replace(/\bRcfi\b/g, "RCFI").replace(/\bAi\b/g, "AI");
  }
  // Clean names for the website (key = the zone's name in the Ninjins file, in capitals).
  // A zone that isn't listed here keeps its own name, tidied up.
  var NAMES = {
    "NO BUILD MAIN TRADER": "Main Trader (1,100 m)",
    "NO BUILD HUNTING TRADER": "Hunting Trader (1,000 m)",
    "NO BUILD DRUG DEALER": "Drug Trader (1,000 m)",
    "NO BUILD HELI TRADER": "Heli Trader (1,000 m)",
    "NO BUILD NORTH BOAT TRADER": "Boat Trader north (1,000 m)",
    "NO BUILD SOUTH BOAT TRADER": "Boat Trader south (1,000 m)",
    "NO BUILD KMUC": "KMUC (1,000 m)",
    "NO BUILD SWANVILLE": "Swanville",
    "NO BUILD RCFI": "RCFI & the Altar",
    "NO BUILD RIGS": "Oil rigs & wind turbines",
    "NO BUILD SHOOTING RANGE": "Shooting range",
    "NO BUILD TOP LEFT": "North-west: Black Market & islands",
    "NO BUILD TOP RIGHT": "North-east: Area 42, the Arctic & STAG Island",
    "NO BUILD BOTTOM RIGHT": "South-east: Crater, Prison Island & Alcatraz",
    "NO FLY ZONE": "No-fly zone (Deer Isle quest area)",
    "MAIN TRADER": "Main Trader safe zone",
    "HUNTING TRADER": "Hunting Trader area",
    "BLACK MARKET COLD": "Black Market (Arctic)",
    "BLACK MARKET WARM": "Black Market (north-west)",
    "BOAT TRADER NORTH": "Boat Trader (north)",
    "BOAT TRADER SOUTH": "Boat Trader (south)",
    "BRIDGE TO BM": "Bridge to the Black Market",
    "PATH TO WARM BM": "Path to the Black Market",
    "DRUG DEALER": "Drug Trader",
    "HELI TRADER": "Heli Trader",
    "PARKING LOT": "Parking lot",
    "SHOOTING RANGE": "Shooting range",
    "VEHICLE IMPOUND ZONE": "Vehicle impound",
    "PAINTBALL ARENA": "Paintball Arena",
    // Expansion base building zones (BaseBuildingSettings.json)
    "BRAZZ COIN TRADER": "Blood Coin Trader",
    "BLACK MARKET TRADER": "Black Market (Arctic) area",
    "DRUG DEALER": "Drug Trader",
    "OLD TOWN": "Old Town",
    "ARCHAPELIGO": "Archipelago",
    "FIGHT ARENA": "Fight arena",
    "CASTLE": "Castle",
    "MINE": "Mine",
    "POWER PLANT": "Power plant",
    "TEMPLE": "Temple",
    "SWAN ISLAND": "Swan Island",
    "AIRFIELD": "Airfield",
    "BOTTOM LEFT CORNER": "South-west corner",
    "SWAMP AND ALTER": "Swamp & the Altar",
    "AREA 42": "Area 42",
    "NORTH HAVEN": "North Haven",
    "EAST HARBOUR": "East Harbour",
    "CRATOR MILITARY": "Crater military base",
    "CRATOR": "Crater",
    "COOL TOWER": "Cool Tower",
    "NEW RIG": "New oil rig",
    "RACE TRACK": "Race track",
    "PORTLAND QUEST": "Portland (quest area)",
    "SWANVILLE QUEST": "Swanville (quest area)",
    "SCHOOL ON MOUNTAIN": "Mountain School (quest area)"
  };
  // Expansion base-building zones whose names contain these words are left off the map
  // (small hidden spots players should find themselves). They are still no-build in game.
  var HIDE = /underground/i;
  // Expansion trader zones that aren't shops (arena kill zones, helper zones, free paintball gear)
  var TZ_SKIP = /kill|arena|needed|parking|paintball/i;
  var TZ_NAMES = {
    "MAIN TRADER ZONE": "Main Trader trade zone",
    "BLACKMARKET COLD": "Black Market (Arctic) trade zone",
    "BLACKMARKET WARM": "Black Market (North Haven) trade zone",
    "BLOOD COIN": "Blood Coin Trader trade zone",
    "BOAT TRADER ZONE": "Boat Trader (south) trade zone",
    "BOAT TRADER ZONE NORTH": "Boat Trader (north) trade zone",
    "DRUG DEALER TRADER ZONE": "Drug Trader trade zone",
    "HELI TRADER ZONE": "Heli Trader trade zone",
    "HUNTING TRADER ZONE": "Hunting Trader trade zone",
    "SHOOTING RANGE": "Shooting Range trade zone",
    "PARACHUTE": "Parachute Trader trade zone",
    "RACE TRACK TRADER ZONE": "Car Trader trade zone",
    "RACETRACK TRADER ZONE": "Car Trader trade zone",
    "SOUTH BOAT TRADER ZONE": "Boat Trader (south) trade zone",
    "NEW BLACK MARKET TRADER ZONE": "Black Market (North Haven) trade zone"
  };
  function convert(files) {
    var errors = [], zones = [], skipped = [];
    Object.keys(files).forEach(function (path) {
      var p = path.replace(/\\/g, "/");
      if (!/\.json$/i.test(p) || /backup/i.test(p)) return;
      var z = parse(files[path], p, errors);
      if (!z || typeof z !== "object") return;
      // Expansion BaseBuildingSettings.json: a list of circle zones
      if (Array.isArray(z.Zones) && z.ZonesAreNoBuildZones !== undefined) {
        if (!z.ZonesAreNoBuildZones) { skipped.push("BaseBuildingSettings zones (ZonesAreNoBuildZones is 0)"); return; }
        var seen = [];
        z.Zones.forEach(function (bz) {
          var nm = String(bz.Name || "Zone").trim(), c = bz.Center || [];
          if (HIDE.test(nm)) { skipped.push(nm + " (hidden spot)"); return; }
          if (!(c[0] || c[2]) || !(bz.Radius > 0)) { errors.push(nm + ": no centre or radius"); return; }
          var key = Math.round(c[0] / 5) + ":" + Math.round(c[2] / 5);
          if (seen.indexOf(key) >= 0) { errors.push(nm + ": same centre as another zone, left out (check its Center)"); return; }
          seen.push(key);
          zones.push({ n: NAMES[nm.toUpperCase()] || nice(nm), cat: "nobuild", c: [Math.round(c[0]), Math.round(c[2])], r: Math.round(bz.Radius), src: "x" });
        });
        return;
      }
      // Expansion trader zones (expansion/traderzones/*.json): where trading works
      if (z.m_DisplayName !== undefined && z.Position && z.Radius !== undefined) {
        var tn = String(z.m_DisplayName || p.split("/").pop()).trim();
        if (TZ_SKIP.test(tn) || TZ_SKIP.test(p)) { skipped.push(tn + " (not a shop)"); return; }
        if (!(z.Radius > 0)) return;
        zones.push({ n: TZ_NAMES[tn.toUpperCase()] || nice(tn.replace(/\s*trader\s*zone\s*/i, " ")), cat: "trade", c: [Math.round(z.Position[0]), Math.round(z.Position[2])], r: Math.round(z.Radius) });
        return;
      }
      if (z.shape === undefined && z.vertices === undefined) return;
      var name = z.displayName || z.name || p.split("/").pop().replace(/\.json$/i, "");
      if (!z.enabled) { skipped.push(name + " (off)"); return; }
      if (z.isEvent) { skipped.push(name + " (event zone)"); return; }
      var presets = (z.actionSettings && z.actionSettings.presetKeys) || [];
      var folder = (p.split("/").slice(-2, -1)[0] || "").toLowerCase();
      var cat = "area";
      if (presets.some(function (k) { return /nobuild/i.test(k); }) || folder === "nobuildzones") cat = "nobuild";
      else if (z.type === "SafeZone" || folder === "safezone") cat = "safe";
      else if (/no.?fly/i.test(name)) cat = "nofly";
      else if (z.type === "RaidZone" || /paintball/i.test(name)) cat = "paintball";
      var o = { n: NAMES[String(name).trim().toUpperCase()] || nice(name), cat: cat };
      if (String(z.shape).toUpperCase() === "CIRCLE") {
        var c = z.center || [];
        if (!(c[0] || c[2])) { errors.push(name + ": circle with no centre"); return; }
        o.c = [Math.round(c[0]), Math.round(c[2])]; o.r = Math.round(Number(z.radius) || 0);
      } else {
        var pts = (z.vertices || []).filter(function (v) { return v && v.length >= 3; })
          .map(function (v) { return [Math.round(v[0]), Math.round(v[2])]; });
        if (pts.length < 3) { errors.push(name + ": shape has fewer than 3 points"); return; }
        o.pts = pts;
      }
      zones.push(o);
    });
    var seenZ = {};
    zones = zones.filter(function (z) {
      var k = z.cat + "|" + z.n + "|" + (z.c ? z.c.join(",") + "|" + z.r : JSON.stringify(z.pts));
      if (seenZ[k]) { skipped.push(z.n + " (exact duplicate)"); return false; }
      seenZ[k] = 1; return true;
    });
    var order = { nobuild: 0, safe: 1, trade: 2, area: 3, paintball: 4, nofly: 5 };
    zones.sort(function (a, b) { return order[a.cat] - order[b.cat] || a.n.localeCompare(b.n); });
    return {
      data: { generated: Math.floor(Date.now() / 1000), zones: zones },
      report: { zones: zones.length, skipped: skipped, errors: errors }
    };
  }
  root.BrazzZoneConvert = convert;
  if (typeof module !== "undefined") module.exports = convert;
})(typeof window !== "undefined" ? window : globalThis);
