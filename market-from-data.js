// BRAZZ & BLOOD - market.json from the item database's data.json
// data.json (BRAZZ Item Database mod 1.6+) already holds every trader place, menu and price.
// This turns it into market.json (the backup the trader guide falls back to), with no
// server folders needed. If the mod ever stops working, the folder way still works:
// Admin > Quests, zones and traders > Trader guide.
(function (root) {
  "use strict";
  // Same name tidy as market-convert.js, so both ways give the same menu names
  function nice(s) {
    s = String(s || "").replace(/^#STR_EXPANSION_MARKET_TRADER.*$/i, "").replace(/\s*-\s*stock\s*$/i, "").replace(/_/g, " ").trim();
    return s.toLowerCase().replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); })
      .replace(/'([A-Z])/g, function (m, c) { return "'" + c.toLowerCase(); })
      .replace(/\bBm\b/g, "BM").replace(/\bNbc\b/g, "NBC").replace(/\bDna\b/g, "DNA").replace(/\bAtv\b/g, "ATV").replace(/\bJmc\b/g, "JMC");
  }
  // Names players know, matched by the words in the mod's place name
  var PLACE_RENAME = [[/black\s*market.*(cold|arctic)/i, "Black Market (Arctic)"], [/black\s*market.*(warm|north\s*haven)/i, "Black Market (North Haven)"]];

  // data: parsed data.json. old: parsed current market.json (optional), used to keep the same place names.
  function convert(data, old) {
    var errors = [];
    if (!data || !Array.isArray(data.traders) || !Array.isArray(data.menus) || !data.prices) {
      errors.push("This data.json has no trader data (it needs the BRAZZ Item Database mod 1.6 or newer). Use the folder way instead: Quests, zones and traders > Trader guide.");
      return { data: null, report: { errors: errors } };
    }
    var menus = data.menus.map(function (m) {
      return { n: nice(m.n), cats: (m.cats || []).filter(function (c) { return c.items && c.items.length; })
        .map(function (c) { return { n: nice(c.n), items: c.items.map(function (i) { return [i[0], i[1]]; }) }; }) };
    });
    var oldNames = {};
    ((old && old.places) || []).forEach(function (p) { if (p.p) oldNames[p.p[0] + "," + p.p[1]] = p.n; });
    var places = data.traders.map(function (t) {
      var n = oldNames[t.p[0] + "," + t.p[1]];
      if (!n) { n = t.n; PLACE_RENAME.forEach(function (r) { if (r[0].test(t.n)) n = r[1]; }); }
      return { n: n, p: [Math.round(t.p[0]), Math.round(t.p[1])], menus: t.menus.slice(), b: t.b === undefined ? 100 : t.b, s: t.s === undefined ? -1 : t.s };
    }).filter(function (p) {
      var bad = p.menus.filter(function (mi) { return !menus[mi]; });
      if (bad.length) { errors.push(p.n + ": menu number " + bad.join(", ") + " missing in data.json"); return false; }
      return p.menus.some(function (mi) { return menus[mi].cats.length; });
    });
    var order = ["Main Trader"];
    places.sort(function (a, b) { var x = order.indexOf(a.n), y = order.indexOf(b.n); return (x < 0 ? 9 : x) - (y < 0 ? 9 : y) || a.n.localeCompare(b.n); });
    var inMenu = {}, nItems = 0;
    menus.forEach(function (m) { m.cats.forEach(function (c) { c.items.forEach(function (x) { inMenu[String(x[0]).toLowerCase()] = 1; nItems++; }); }); });
    var pr = {}, noPrice = [];
    Object.keys(data.prices).forEach(function (k) { if (inMenu[k.toLowerCase()]) pr[k.toLowerCase()] = data.prices[k]; });
    Object.keys(inMenu).forEach(function (k) { if (!pr[k]) noPrice.push(k); });
    if (noPrice.length) errors.push(noPrice.length + " item(s) in a menu have no price: " + noPrice.slice(0, 10).join(", "));
    var def = data.meta && data.meta["Default Sell Percent"] !== undefined ? Number(data.meta["Default Sell Percent"]) : 65;
    return {
      data: { generated: Math.floor(Date.now() / 1000), def: def, places: places, menus: menus, pr: pr },
      report: { from: (data.meta && data.meta.date) || "?", places: places.length, menus: menus.length, items: nItems, prices: Object.keys(pr).length, errors: errors }
    };
  }
  root.BrazzMarketFromData = convert;
  if (typeof module !== "undefined") module.exports = convert;
})(this);
