// BRAZZ & BLOOD - Expansion trader converter
// Works out what every placed trader lets players BUY and SELL, from:
//   ExpansionMod/Traders/*.json   (trader menus: categories and item overrides)
//   ExpansionMod/Market/*.json    (market categories: the items in each)
//   mission expansion/traders/*.map (where each trader menu is placed on the map)
// Modes in trader files: 0 = buy only, 1 = buy and sell, 2 = sell only, 3 = hidden
// (3 = not in the menu, only comes as an attachment). No number = buy and sell.
// Writes market.json for the website. Prices are left out on purpose.
(function (root) {
  "use strict";
  // Map file -> name players know. A file not listed here uses its own name, tidied up.
  var PLACE_NAMES = {
    "main_trader": "Main Trader",
    "black_market_cold": "Black Market (Arctic)",
    "black_market_warm": "Black Market (North Haven)",
    "blackmarket_cold": "Black Market (Arctic)",
    "blackmarket_warm": "Black Market (North Haven)",
    "boat_trader": "Boat Trader",
    "drug_dealer": "Drug Trader",
    "heli_trader": "Heli Trader",
    "hunting_trader": "Hunting Trader",
    "shooting_range_trader": "Shooting Range",
    "vehicle_trader_racetrack": "Car Trader (race track)",
    "cannibal_trade": "Blood Coin Trader",
    "parachute_trader": "Parachute Trader"
  };
  // Map files that are not shops for this list (free arena gear, garages, spawn points)
  var SKIP_FILES = /paintball|parking|parachute_spawns/i;

  function parse(text, path, errors) {
    try { return JSON.parse(String(text).replace(/^﻿/, "")); }
    catch (e) { errors.push(path + ": " + e.message); return null; }
  }
  function base(p) { return p.replace(/\\/g, "/").split("/").pop().replace(/\.(json|map)$/i, ""); }
  function nice(s) {
    s = String(s || "").replace(/^#STR_EXPANSION_MARKET_TRADER.*$/i, "").replace(/\s*-\s*stock\s*$/i, "").replace(/_/g, " ").trim();
    return s.toLowerCase().replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); })
      .replace(/\bBm\b/g, "BM").replace(/\bNbc\b/g, "NBC").replace(/\bDna\b/g, "DNA").replace(/\bAtv\b/g, "ATV").replace(/\bJmc\b/g, "JMC");
  }

  function convert(files) {
    var errors = [], notes = [], traders = {}, market = {}, vendors = [];
    Object.keys(files).forEach(function (path) {
      var p = path.replace(/\\/g, "/"), low = p.toLowerCase();
      if (/\/(playerdata|atm|logs|groups)\//i.test("/" + low)) return;           // never read player data
      if (/\.map$/i.test(p)) {
        var file = base(p);
        if (SKIP_FILES.test(file)) return;
        String(files[path]).split(/\r?\n/).forEach(function (line) {
          line = line.trim(); if (!line || line.indexOf("//") === 0) return;
          var parts = line.split("|"), cls = parts[0], dot = cls.indexOf(".");
          if (dot < 0 || !parts[1]) return;
          var xyz = parts[1].trim().split(/\s+/).map(Number);
          vendors.push({ file: file, menu: cls.slice(dot + 1), x: xyz[0], y: xyz[2] });
        });
        return;
      }
      if (!/\.json$/i.test(p)) return;
      var j = parse(files[path], p, errors); if (!j || typeof j !== "object") return;
      if (Array.isArray(j.Categories) && (j.Currencies !== undefined || j.Items !== undefined) && !Array.isArray(j.Items)) traders[base(p).toLowerCase()] = j;
      else if (Array.isArray(j.Items) && j.Items.length && j.Items[0] && j.Items[0].ClassName !== undefined) market[base(p).toLowerCase()] = j;
    });

    // Menus actually placed on the map
    var menuIds = {}, menus = [];
    vendors.forEach(function (v) {
      var key = v.menu.toLowerCase();
      if (menuIds[key] !== undefined) { v.mi = menuIds[key]; return; }
      var t = traders[key];
      if (!t) { errors.push("Trader " + v.menu + " is placed in " + v.file + ".map but has no trader file"); v.mi = -1; return; }
      var catModes = {}, cats = [];
      (t.Categories || []).forEach(function (c) {
        var parts = String(c).split(":"), name = parts[0].trim(), mode = parts.length > 1 && parts[1] !== "" ? Number(parts[1]) : 1;
        if (!market[name.toLowerCase()]) { errors.push("Trader " + v.menu + ": market category " + name + " not found"); return; }
        catModes[name.toLowerCase()] = mode; cats.push(name.toLowerCase());
      });
      var over = {}; Object.keys(t.Items || {}).forEach(function (k) { over[k.toLowerCase()] = Number(t.Items[k]); });
      var outCats = [];
      cats.forEach(function (cn) {
        var m = market[cn], list = [];
        (m.Items || []).forEach(function (it) {
          var names = [it.ClassName].concat(it.Variants || []);
          names.forEach(function (n) {
            if (!n) return;
            var mode = over[String(n).toLowerCase()] !== undefined ? over[String(n).toLowerCase()] : (over[String(it.ClassName).toLowerCase()] !== undefined ? over[String(it.ClassName).toLowerCase()] : catModes[cn]);
            if (mode === 3 || mode === undefined || isNaN(mode)) return;
            list.push([n, mode]);
          });
        });
        if (list.length) outCats.push({ n: nice(m.DisplayName) || nice(cn), items: list });
      });
      var dn = nice(t.DisplayName) || nice(v.menu);
      menus.push({ n: dn, cats: outCats });
      menuIds[key] = v.mi = menus.length - 1;
    });

    // Group vendors into places: same map file and within 400 m of each other
    var places = [];
    vendors.forEach(function (v) {
      if (v.mi < 0) return;
      var pl = null;
      for (var i = 0; i < places.length; i++) {
        var q = places[i]; if (q.file !== v.file) continue;
        if (Math.abs(q.x - v.x) < 400 && Math.abs(q.y - v.y) < 400) { pl = q; break; }
      }
      if (!pl) { pl = { file: v.file, x: v.x, y: v.y, menus: [] }; places.push(pl); }
      if (pl.menus.indexOf(v.mi) < 0) pl.menus.push(v.mi);
    });
    var byFile = {}; places.forEach(function (p) { (byFile[p.file] = byFile[p.file] || []).push(p); });
    var out = places.map(function (p) {
      var name = PLACE_NAMES[p.file.toLowerCase()] || nice(p.file);
      if (byFile[p.file].length > 1) name += p.y > 8192 ? " (north)" : " (south)";
      return { n: name, p: [Math.round(p.x), Math.round(p.y)], menus: p.menus };
    }).filter(function (p) {
      var any = p.menus.some(function (mi) { return menus[mi].cats.length; });
      if (!any) notes.push(p.n + ": nothing to buy or sell, left out");
      return any;
    });
    var order = ["Main Trader"];
    out.sort(function (a, b) { var x = order.indexOf(a.n), y = order.indexOf(b.n); return (x < 0 ? 9 : x) - (y < 0 ? 9 : y) || a.n.localeCompare(b.n); });
    var nItems = 0; menus.forEach(function (m) { m.cats.forEach(function (c) { nItems += c.items.length; }); });
    return {
      data: { generated: Math.floor(Date.now() / 1000), places: out, menus: menus },
      report: { places: out.length, menus: menus.length, items: nItems, traderFiles: Object.keys(traders).length, marketFiles: Object.keys(market).length, vendors: vendors.length, notes: notes, errors: errors }
    };
  }
  root.BrazzMarketConvert = convert;
  if (typeof module !== "undefined") module.exports = convert;
})(typeof window !== "undefined" ? window : globalThis);
