/* BRAZZ & BLOOD economy tool - engine
   Reads Expansion Market / Traders files, types.xml files and item stats (data.json),
   checks them for problems, prices items fairly from their stats, and writes the files back.
   Runs in the browser (economy.html) and in Node for testing. Nothing is uploaded anywhere. */
(function (root) {
  "use strict";

  // ---------------- helpers ----------------
  var lc = function (s) { return String(s || "").toLowerCase(); };
  var isNum = function (v) { return v !== null && v !== undefined && v !== "" && /^-?\d+(\.\d+)?$/.test(String(v).trim()); };
  var baseName = function (p) { return String(p).split(/[\\/]/).pop(); };
  var stem = function (p) { return baseName(p).replace(/\.[^.]+$/, ""); };
  function detectIndent(text) {
    var m = /\n([ \t]+)\S/.exec(text);
    if (!m) return 4;
    return m[1].indexOf("\t") >= 0 ? "\t" : m[1].length;
  }
  function median(a) { if (!a.length) return NaN; var s = a.slice().sort(function (x, y) { return x - y; }); var m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  // round to a "nice" price
  function nice(p) {
    if (!(p > 0)) return 0;
    var step = p < 20 ? 1 : p < 100 ? 5 : p < 1000 ? 10 : p < 5000 ? 50 : p < 20000 ? 100 : p < 100000 ? 500 : 1000;
    return Math.max(1, Math.round(p / step) * step);
  }

  // Files from private folders are never read
  var PRIVATE = /webhook|\/(playerdata|atm|logs?|groups|personalstorage|p2pmarket)\//i;

  // Stats used to score each kind of item. w = weight, low = smaller number is better.
  var SCORE_RULES = {
    "Guns": [["Damage (Health)", 3], ["Fire Modes", 1.5], ["Fire Rate (rpm)", 1.5], ["Muzzle Speed (m/s)", 1], ["Mag Capacity", 1], ["Dispersion", 1, true]],
    "Magazines": [["Capacity", 2], ["Mag Capacity", 2]],
    "Ammo": [["Damage (Health)", 3], ["Damage (Shock)", 0.5], ["Speed (m/s)", 0.5]],
    "Weapon Attachments": [["Durability", 0.5]],
    "Clothing And Armour": [["Bullet Protection %", 3], ["Melee Protection %", 1], ["Infected Protection %", 0.5], ["Cargo Slots", 2], ["Heat Isolation", 1]],
    "Food And Drink": [["Energy (whole item)", 1], ["Water (whole item)", 1], ["Cooked Energy (whole item)", 0.5]],
    "Vehicles": [["Total Storage", 2], ["Seats", 1], ["Durability", 1], ["Fuel Tank (L)", 0.5], ["Max Speed (km/h)", 2], ["Engine Power", 2]],
    "Vehicle Parts": [["Durability", 1]],
    "Tools Medical And Other": [["Melee Damage", 1], ["Durability", 0.5], ["Cargo Slots", 1]]
  };
  // Armour: protection decides. Clothing and backpacks: cargo slots decide. The other stats still count, just less.
  SCORE_RULES["Armour"] = [["Bullet Protection %", 6], ["Bullet Shock Protection %", 1], ["Melee Protection %", 1], ["Explosion Protection %", 1], ["Cargo Slots", 1], ["Heat Isolation", 0.5]];
  SCORE_RULES["Clothing"] = [["Cargo Slots", 6], ["Heat Isolation", 1], ["Melee Protection %", 0.5], ["Infected Protection %", 0.5]];
  SCORE_RULES["Backpacks"] = [["Cargo Slots", 6], ["Heat Isolation", 0.5], ["Melee Protection %", 0.5]];
  // The stat that matters most for these kinds (used by the fairness check below)
  var PRIMARY_STAT = { "Armour": "Bullet Protection %", "Clothing": "Cargo Slots", "Backpacks": "Cargo Slots" };
  var GENERIC_RULE = [["Damage (Health)", 2], ["Bullet Protection %", 2], ["Cargo Slots", 1], ["Durability", 0.5]];

  // Stat value for scoring. Fire modes become a number (auto 3, burst 2, semi 1).
  // A missing "more is better" stat (like cargo slots or protection) counts as 0.
  function statVal(st, rule) {
    if (!st) return null;
    var v = st.s[rule[0]];
    if (rule[0] === "Fire Modes") { if (!v) return null; v = String(v).toLowerCase(); return /auto/.test(v) ? 3 : /burst/.test(v) ? 2 : 1; }
    if (isNum(v)) return parseFloat(v);
    return rule[2] ? null : 0;
  }

  // Market files that hold currency, donor gear or exchanges are left alone by default
  var DEFAULT_SKIP = /DONOR|^(db_)?EXCHANGE|COIN|CASINO|CRYPTO|GOLD|SILVER|PAINTBALL|COLLECT|TOKEN|EVENT/i;
  // Single items left alone wherever they are: anything gold, silver or collectable can be special
  var SKIP_ITEMS = /gold|silver|collect|trophy|token|medal|souvenir/i;
  // Gas-zone gear: its real value (gas protection) isn't in the stats, so it's handled on its own
  var GAS_GEAR = /nbc|gas ?mask|gp5|airborne ?mask|respirator|hazmat|cbrn|po-?x/i;

  // ---------------- loading ----------------
  function emptyState() {
    return { market: {}, marketOrder: [], traders: {}, maps: {}, zones: {}, types: {}, typesFiles: [], stats: null, statsCount: 0, errors: [], ignored: [], economyCore: null };
  }

  function addFiles(state, files) {
    // files: [{ path, text }]
    var cores = files.filter(function (f) { return /cfgeconomycore\.xml$/i.test(f.path); });
    if (cores.length) state.economyCore = parseEconomyCore(cores[0].text);
    files.forEach(function (f) {
      var p = "/" + f.path.replace(/\\/g, "/");
      if (PRIVATE.test(p)) { state.ignored.push(f.path + " (private, skipped)"); return; }
      if (/\.map$/i.test(f.path)) {
        var lines = [];
        f.text.replace(/^\uFEFF/, "").split(/\r?\n/).forEach(function (raw) {
          var parts = raw.trim().split("|");
          if (parts.length < 2 || parts[0].indexOf(".") < 0) return;
          var dot = parts[0].indexOf(".");
          lines.push({ npc: parts[0].slice(0, dot), trader: parts[0].slice(dot + 1), pos: parts[1], ori: parts[2] || "0 0 0", rest: parts.slice(3) });
        });
        if (lines.length) state.maps[lc(stem(f.path))] = { name: baseName(f.path), lines: lines };
        return;
      }
      if (/\.xml$/i.test(f.path)) {
        if (/<types[\s>]/i.test(f.text)) addTypes(state, f);
        return;
      }
      if (!/\.json$/i.test(f.path)) return;
      var obj;
      try { obj = JSON.parse(f.text.replace(/^\uFEFF/, "")); }
      catch (e) {
        if (/\/market\//i.test(p) || /\/traders\//i.test(p)) state.errors.push({ file: f.path, msg: "Not valid JSON: " + e.message });
        return;
      }
      if (obj && Array.isArray(obj.Items) && (obj.Items.length === 0 || obj.Items[0].ClassName !== undefined) && obj.DisplayName !== undefined && !obj.Categories) {
        var key = lc(stem(f.path));
        if (!state.market[key]) state.marketOrder.push(key);
        state.market[key] = { key: key, name: baseName(f.path), path: f.path, text: f.text, obj: obj, indent: detectIndent(f.text), eol: /\r\n/.test(f.text) ? "\r\n" : "\n", bom: /^\uFEFF/.test(f.text) };
      } else if (obj && obj.Categories !== undefined && obj.Items && !Array.isArray(obj.Items)) {
        state.traders[lc(stem(f.path))] = { name: baseName(f.path), path: f.path, obj: obj, text: f.text, eol: /\r\n/.test(f.text) ? "\r\n" : "\n", bom: /^\uFEFF/.test(f.text) };
      } else if (obj && obj.m_DisplayName !== undefined && Array.isArray(obj.Position) && obj.Radius !== undefined) {
        state.zones[lc(stem(f.path))] = { name: baseName(f.path), obj: obj, indent: detectIndent(f.text) };
      } else if (obj && Array.isArray(obj.items) && Array.isArray(obj.fields) && obj.items.length && obj.items[0].k !== undefined) {
        loadStats(state, obj);
      }
    });
    return state;
  }

  function parseEconomyCore(text) {
    var list = [];
    var re = /<ce\s+folder="([^"]+)"\s*>([\s\S]*?)<\/ce>/gi, m;
    while ((m = re.exec(text))) {
      var fr = /<file\s+name="([^"]+)"\s+type="types"/gi, f;
      while ((f = fr.exec(m[2]))) list.push(lc(m[1] + "/" + f[1]));
    }
    return list;
  }

  function addTypes(state, f) {
    var path = f.path.replace(/\\/g, "/");
    // with cfgeconomycore.xml loaded, only db/types.xml and the files it lists count
    if (state.economyCore) {
      var tail = lc(path.split("/").slice(-2).join("/"));
      var isDb = /(^|\/)db\/types\.xml$/i.test(path);
      if (!isDb && state.economyCore.indexOf(tail) < 0) { state.ignored.push(f.path + " (not in cfgeconomycore.xml)"); return; }
    }
    var re = /<type\s+name="([^"]+)"\s*>([\s\S]*?)<\/type>/gi, m, n = 0;
    while ((m = re.exec(f.text))) {
      var body = m[2];
      var nom = /<nominal>\s*(-?\d+)\s*<\/nominal>/i.exec(body);
      var cat = /<category\s+name="([^"]+)"/i.exec(body);
      state.types[lc(m[1])] = { name: m[1], nominal: nom ? parseInt(nom[1], 10) : 0, category: cat ? cat[1] : "", file: f.path };
      n++;
    }
    state.typesFiles.push({ path: f.path, count: n });
  }

  function loadStats(state, D) {
    var stats = {};
    D.items.forEach(function (it, i) {
      var s = {};
      if (it.s) Object.keys(it.s).forEach(function (fi) { s[D.fields[fi]] = it.s[fi]; });
      stats[lc(it.k)] = { cls: it.k, name: it.n || it.k, cat: (D.cats || [])[it.c] || "", group: s.Group || "", mod: (D.mods || [])[it.m] || "", s: s, i: i, t: it.t || {}, f: it.f || [] };
    });
    // which items each item takes as attachments (for vehicle parts)
    var byIdx = []; Object.keys(stats).forEach(function (k) { byIdx[stats[k].i] = stats[k]; });
    Object.keys(stats).forEach(function (k) {
      var it = stats[k], takes = [], slots = {};
      Object.keys(it.t).forEach(function (si) {
        var name = (D.slots || [])[si] || ("Slot " + si);
        slots[name] = [];
        (it.t[si] || []).forEach(function (j) { if (byIdx[j]) { takes.push(lc(byIdx[j].cls)); slots[name].push(lc(byIdx[j].cls)); } });
      });
      it.takes = takes; it.slots = slots;
    });
    // vehicles: total storage = own cargo + the biggest add-on storage (crate, barrel, chest, case...) for each slot
    Object.keys(stats).forEach(function (k) {
      var it = stats[k];
      if (it.cat !== "Vehicles" || !it.slots) return;
      var own = isNum(it.s["Cargo Slots"]) ? +it.s["Cargo Slots"] : 0, extra = 0;
      Object.keys(it.slots).forEach(function (slot) {
        var best = 0;
        it.slots[slot].forEach(function (c) { var s2 = stats[c]; if (s2 && isNum(s2.s["Cargo Slots"])) best = Math.max(best, +s2.s["Cargo Slots"]); });
        extra += best;
      });
      it.s["Total Storage"] = String(own + extra);
      it.s["Add-on Storage"] = String(extra);
    });
    state.stats = stats;
    // how each placed trader treats each item (data.json from the mod 1.6+): 0 buy only, 1 buy & sell, 2 sell only
    state.dbModes = null;
    if (Array.isArray(D.traders) && Array.isArray(D.menus)) {
      var dm = {};
      D.traders.forEach(function (t) {
        (t.menus || []).forEach(function (mi) {
          var m = D.menus[mi]; if (!m) return;
          (m.cats || []).forEach(function (cat) {
            (cat.items || []).forEach(function (x) {
              var c = lc(x[0]); (dm[c] = dm[c] || []).push({ trader: t.n, mode: +x[1] });
            });
          });
        });
      });
      state.dbModes = dm;
    }
    state.statsCount = D.items.length;
  }

  // Compare prices in the loaded Market files with the "Buy Price" in the item database (data.json).
  // The database comes from whichever server last ran the BRAZZ Item Database mod, so differences
  // show where that server (e.g. a test server) and these files don't match.
  function compareDb(state) {
    var out = [], n = 0;
    if (!state.stats) return out;
    state.marketOrder.forEach(function (key) {
      state.market[key].obj.Items.forEach(function (it, i) {
        var st = state.stats[lc(it.ClassName)];
        var bp = st && dbPrice(st.s["Buy Price"]);
        if (!bp) return;
        var mine = +it.MinPriceThreshold, mx = +it.MaxPriceThreshold;
        if ((bp[0] === mine && bp[1] === mx) || (bp[0] === bp[1] && (bp[0] === mine || bp[0] === mx))) return;
        out.push({ id: "d" + (n++), kind: "dbprice", level: "info", file: key, i: i, cls: it.ClassName, text: "These files: " + mine + (mx !== mine ? " to " + mx : "") + ". Item database: " + bp[0] + (bp[1] !== bp[0] ? " to " + bp[1] : "") + "." });
      });
    });
    return out;
  }

  // "1250" or "1250 - 1500" (min - max) from the item database
  function dbPrice(v) { var m = /^\s*(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?\s*$/.exec(String(v == null ? "" : v)); return m ? [+m[1], m[2] ? +m[2] : +m[1]] : null; }

  // ---------------- exploit check ----------------
  // Things players could farm for endless money:
  //  - an item that sells back for more than it costs
  //  - the same item cheaper in one place than it sells for in another
  //  - things anyone can craft by hand or pick/grow for free, if traders buy them
  var HANDMADE = /^(rag|rope|longwoodenstick|woodenstick|firewood|bark_(oak|birch)|handdrillkit|splint|torch|longtorch|stoneknife|smallstone|burlapstrip|sharpwoodenstick|woodenlog|woodenplank|improvisedfishingrod|courierbag|improvisedbag|netting|fireplace|bandageimprovised|improvisedbandage|armband_?improvised|bonehook|bonebait|bone|guts)$/i;
  var GROWN = /^(tomato|greenbellpepper|zucchini|pumpkin|slicedpumpkin|potato|apple|plum|pear|kiwi|banana|orange|caninaberry|sambucusberry|.*mushroom.*|agaricusmushroom|[a-z]*berr(y|ies))$/i;  // [a-z]* (no _ or digits) so gear like GhillieSuit_Burberry isn't counted as food
  var DRUGS = /cannabis|weed|marijuana|cocaine|meth|opium|drug|joint|bong/i;
  var DEFAULT_SELL = 75; // Expansion's usual sell percent when an item says -1
  function sellPct(it) { var v = +it.SellPricePercent; return v >= 0 ? v : DEFAULT_SELL; }
  // how each trader treats an item: 0 buy only, 1 buy & sell, 2 sell only, 3 hidden
  function traderModes(state, cls, fileKey) {
    var out = [], c = lc(cls);
    Object.keys(state.traders).forEach(function (tk) {
      var t = state.traders[tk], o = t.obj, mode = null;
      Object.keys(o.Items || {}).forEach(function (k) { if (lc(k) === c) mode = +o.Items[k]; });
      if (mode === null) (o.Categories || []).forEach(function (catStr) {
        var parts = String(catStr).split(":"); if (lc(parts[0]) === fileKey) mode = parts.length > 1 ? +parts[1] : 1;
      });
      if (mode !== null) out.push({ trader: tk, mode: mode });
    });
    return out;
  }
  function exploits(state, opts) {
    opts = opts || {};
    var out = [], n = 0, ix = marketIndex(state), hasTraders = Object.keys(state.traders).length > 0;
    var add = function (o) { o.id = "x" + (n++); out.push(o); };
    state.marketOrder.forEach(function (key) {
      if ((opts.skipFiles || {})[key]) return;
      state.market[key].obj.Items.forEach(function (it, i) {
        if (+it.SellPricePercent > 100) add({ kind: "sellabove", level: "fix", fixable: !state.fromDb, file: key, i: i, cls: it.ClassName, text: "Sells back for " + it.SellPricePercent + "% of its price, more than it costs. Buy, sell, repeat = free money. Fix: use the normal sell price." });
      });
    });
    Object.keys(ix.items).forEach(function (c) {
      var list = ix.items[c];
      if (list.length < 2) return;
      var rows = list.map(function (l) { var it = state.market[l.file].obj.Items[l.i]; return { l: l, buy: +it.MinPriceThreshold, sell: +it.MaxPriceThreshold * sellPct(it) / 100 }; });
      var cheapest = rows.reduce(function (a, b) { return b.buy < a.buy ? b : a; });
      var dearSell = rows.reduce(function (a, b) { return b.sell > a.sell ? b : a; });
      if (cheapest.buy > 0 && dearSell.sell > cheapest.buy && cheapest.l.file !== dearSell.l.file) {
        var top = Math.max.apply(null, rows.map(function (r) { return +state.market[r.l.file].obj.Items[r.l.i].MinPriceThreshold; }));
        add({ kind: "arbitrage", level: "fix", fixable: !state.fromDb, cls: state.market[list[0].file].obj.Items[list[0].i].ClassName, places: list, price: top,
          text: "Costs " + cheapest.buy + " in " + state.market[cheapest.l.file].name + " but sells for up to " + Math.round(dearSell.sell) + " in " + state.market[dearSell.l.file].name + ". Buy in one, sell in the other = free money. Fix: same price everywhere (" + top + ")." });
      }
    });
    // hand-made and grown things traders buy
    var seen = {};
    state.marketOrder.forEach(function (key) {
      if ((opts.skipFiles || {})[key]) return;
      state.market[key].obj.Items.forEach(function (it) {
        var c = lc(it.ClassName);
        if (seen[c] || DRUGS.test(c)) return;
        var hand = HANDMADE.test(c), grown = GROWN.test(c);
        if (!hand && !grown) return;
        if (grown && opts.allowGrown) return;
        seen[c] = 1;
        var st = state.stats && state.stats[c], name = st ? st.name : it.ClassName;
        if (hasTraders) {
          var sellers = traderModes(state, it.ClassName, key).filter(function (m) { return m.mode === 1 || m.mode === 2; });
          if (!sellers.length) return;
          add({ kind: hand ? "handmade" : "grown", level: "fix", fixable: true, cls: it.ClassName, file: key, sellers: sellers,
            text: name + (hand ? " can be made by hand for free" : " can be grown or picked for free") + ", and " + sellers.length + " trader" + (sellers.length > 1 ? "s buy" : " buys") + " it. Fix: players can still buy it, but can't sell it (" + sellers.map(function (s) { return state.traders[s.trader].name; }).join(", ") + ")." });
        } else if (state.dbModes) {
          // no Traders folder, but data.json says how each trader treats it
          var buyers = (state.dbModes[c] || []).filter(function (m) { return m.mode === 1 || m.mode === 2; });
          if (!buyers.length) return;   // buy only (or not on any trader): nothing to farm
          var tn = {}; buyers.forEach(function (b) { tn[b.trader] = 1; });
          add({ kind: hand ? "handmade" : "grown", level: "fix", cls: it.ClassName, file: key,
            text: name + (hand ? " can be made by hand for free" : " can be grown or picked for free") + ", and " + Object.keys(tn).length + " trader" + (Object.keys(tn).length > 1 ? "s buy" : " buys") + " it (" + Object.keys(tn).join(", ") + "). Fix: make it buy only. Load your Traders folder to fix it here." });
        } else {
          add({ kind: hand ? "handmade" : "grown", level: "warn", cls: it.ClassName, file: key,
            text: name + (hand ? " can be made by hand for free" : " can be grown or picked for free") + " and is in your market. Load your Traders folder to stop traders buying it." });
        }
      });
    });
    return out;
  }
  // apply exploit fixes: market values via setVal, trader modes via setMode
  function setMode(t, cls, mode) {
    t.modes = t.modes || {};
    var key = null; Object.keys(t.obj.Items || {}).forEach(function (k) { if (lc(k) === lc(cls)) key = k; });
    var old = key !== null ? +t.obj.Items[key] : null;
    t.obj.Items[key || cls] = mode;
    t.modes[key || cls] = { mode: mode, existed: key !== null };
    t.dirty = true;
    return old;
  }
  function applyExploitFixes(state, list, chosen, hide) {
    var market = [], traders = [];
    list.forEach(function (x) {
      if (!x.fixable || (chosen && chosen.indexOf(x.kind) < 0)) return;
      if (x.kind === "sellabove") { var m = state.market[x.file], it = m.obj.Items[x.i]; market.push({ f: m.name, c: it.ClassName, k: "SellPricePercent", o: it.SellPricePercent, n: -1 }); setVal(m, x.i, "SellPricePercent", -1); }
      if (x.kind === "arbitrage") x.places.forEach(function (l) {
        var m = state.market[l.file], it = m.obj.Items[l.i];
        if (+it.MinPriceThreshold === x.price) return;
        var ratio = +it.MinPriceThreshold > 0 ? +it.MaxPriceThreshold / +it.MinPriceThreshold : 1;
        market.push({ f: m.name, c: it.ClassName, o: [it.MinPriceThreshold, it.MaxPriceThreshold], n: [x.price, ratio === 1 ? x.price : nice(x.price * ratio)] });
        setVal(m, l.i, "MinPriceThreshold", x.price); setVal(m, l.i, "MaxPriceThreshold", ratio === 1 ? x.price : nice(x.price * ratio));
      });
      if (x.kind === "handmade" || x.kind === "grown") x.sellers.forEach(function (s) {
        var t = state.traders[s.trader], nm = hide || s.mode === 2 ? 3 : 0;
        var old = setMode(t, x.cls, nm);
        traders.push({ t: t.name, c: x.cls, o: old, n: nm, cat: s.mode });
      });
    });
    return { market: market, traders: traders };
  }
  function patchTrader(t) {
    var text = t.text.replace(/^\uFEFF/, "");
    var ik = text.search(/"Items"\s*:\s*\{/); if (ik < 0) return null;
    var open = text.indexOf("{", ik), close = findClose(text, open);
    var body = text.slice(open + 1, close), adds = [];
    Object.keys(t.modes || {}).forEach(function (k) {
      var md = t.modes[k];
      if (md.existed) {
        var re = new RegExp('("' + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '"\\s*:\\s*)(-?\\d+)');
        if (re.test(body)) body = body.replace(re, function (a, kk) { return kk + md.mode; });
        else adds.push(k);
      } else adds.push(k);
    });
    if (adds.length) {
      var lineM = /\n([ \t]+)"/.exec(body), ind = lineM ? lineM[1] : "    ";
      var trimmed = body.replace(/\s+$/, ""), tail = body.slice(trimmed.length);
      var hasAny = /"/.test(trimmed);
      body = trimmed + (hasAny ? "," : "") + adds.map(function (k) { return "\n" + ind + JSON.stringify(k) + ": " + t.modes[k].mode; }).join(",") + (tail || "\n");
    }
    var out = text.slice(0, open + 1) + body + text.slice(close);
    if (t.eol === "\r\n") out = out.replace(/\r?\n/g, "\r\n");
    return (t.bom ? "\uFEFF" : "") + out;
  }
  function writeTraders(state) {
    var out = [];
    Object.keys(state.traders).forEach(function (k) {
      var t = state.traders[k]; if (!t.dirty) return;
      var text = patchTrader(t) || JSON.stringify(t.obj, null, detectIndent(t.text));
      out.push({ path: "Traders/" + t.name, text: text, trader: k });
    });
    return out;
  }
  function verifyTraders(state, files) {
    var problems = [];
    files.forEach(function (f) {
      if (!f.trader) return;
      var o; try { o = JSON.parse(f.text.replace(/^\uFEFF/, "")); } catch (e) { problems.push(f.path + ": not valid JSON (" + e.message + ")"); return; }
      var want = state.traders[f.trader].obj;
      Object.keys(want.Items || {}).forEach(function (k) { if (+o.Items[k] !== +want.Items[k]) problems.push(f.path + ": " + k + " didn't write correctly"); });
      if ((o.Categories || []).join("|") !== (want.Categories || []).join("|")) problems.push(f.path + ": categories changed");
    });
    return problems;
  }

  // Real Market files made from the item database, laid out like the BRAZZ & BLOOD ones
  // (infinite stock 1/1, normal sell price, 75% starting stock). For a brand-new server.
  function dbMarketFiles(state) {
    var out = [];
    state.marketOrder.forEach(function (k) {
      var m = state.market[k]; if (!m.readOnly) return;
      var o = { m_Version: 12, DisplayName: m.display || m.obj.DisplayName, Icon: "Deliver", Color: "FBFCFEFF", IsExchange: 0, InitStockPercent: 75, Items: m.obj.Items };
      out.push({ path: "Market/" + m.name, text: JSON.stringify(o, null, 2) });
    });
    return out;
  }

  // ---------------- trader pack for a new map ----------------
  /* Builds trader files (profiles/ExpansionMod/Traders), .map files (mission/expansion/traders)
     and trader zones (mission/expansion/traderzones) that match the market files.
     mode "mine-blank": your own traders, NPCs and zones, with every position set to 0 0 0 (new map)
     mode "mine-keep":  your own setup exactly as it is (same map, just a clean copy)
     mode "fresh":      a basic set of traders made from the market files (Weapons, Clothing, Food...)
     Positions of 0 0 0 are valid, so the server always starts; those traders just stand in the map corner
     until the real coordinates are filled in (see _READ_ME_FIRST.txt). */
  var FRESH_TRADERS = [
    ["Weapons", ["Guns", "Magazines", "Ammo", "Weapon Attachments"], "Rifle"],
    ["Clothing", ["Clothing And Armour"], "Shirt"],
    ["Food", ["Food And Drink"], "Food"],
    ["Vehicles", ["Vehicles", "Vehicle Parts"], "Car"],
    ["General", ["Tools Medical And Other", "Books", ""], "Deliver"]
  ];
  function traderPack(state, opts) {
    opts = opts || {};
    var mode = opts.mode || "fresh", files = [], todo = [], zeros = 0;
    var json = function (o, ind) { return JSON.stringify(o, null, ind || 4); };
    var zeroPos = function () { return "0 0 0"; };
    var haveMine = Object.keys(state.traders).length && Object.keys(state.maps).length;
    if (mode !== "fresh" && haveMine) {
      Object.keys(state.traders).forEach(function (k) {
        var t = state.traders[k], o = JSON.parse(JSON.stringify(t.obj));
        o.Categories = (o.Categories || []).filter(function (c) { return state.market[lc(String(c).split(":")[0])]; });
        files.push({ path: "profiles/ExpansionMod/Traders/" + t.name, text: json(o, detectIndent(t.text)) });
      });
      Object.keys(state.maps).forEach(function (k) {
        var m = state.maps[k];
        var text = m.lines.map(function (l) {
          var pos = mode === "mine-blank" ? zeroPos() : l.pos, ori = mode === "mine-blank" ? "0 0 0" : l.ori;
          if (pos === "0 0 0") { zeros++; todo.push({ file: m.name, what: l.npc + " selling " + l.trader }); }
          return [l.npc + "." + l.trader, pos, ori].concat(l.rest).join("|");
        }).join("\n") + "\n";
        files.push({ path: "mpmissions/YOUR_MISSION/expansion/traders/" + m.name, text: text });
      });
      Object.keys(state.zones).forEach(function (k) {
        var z = state.zones[k], o = JSON.parse(JSON.stringify(z.obj));
        if (mode === "mine-blank") { o.Position = [0, 0, 0]; o.Stock = {}; zeros++; todo.push({ file: z.name, what: "trader zone " + o.m_DisplayName }); }
        files.push({ path: "mpmissions/YOUR_MISSION/expansion/traderzones/" + z.name, text: json(o, z.indent) });
      });
    } else {
      var byKind = {};
      state.marketOrder.forEach(function (key) {
        if ((opts.skipFiles || {})[key] || (state.market[key].readOnly && !opts.fromDb)) return;
        var cats = {};
        state.market[key].obj.Items.forEach(function (it) { var st = state.stats && state.stats[lc(it.ClassName)]; var c = st ? st.cat : ""; cats[c] = (cats[c] || 0) + 1; });
        var main = Object.keys(cats).sort(function (a, b) { return cats[b] - cats[a]; })[0] || "";
        var tr = FRESH_TRADERS.filter(function (f) { return f[1].indexOf(main) >= 0; })[0] || FRESH_TRADERS[4];
        (byKind[tr[0]] = byKind[tr[0]] || []).push(stem(state.market[key].name));
      });
      var zoneNames = [];
      FRESH_TRADERS.forEach(function (f) {
        var list = byKind[f[0]]; if (!list || !list.length) return;
        var name = f[0].toUpperCase() + "_TRADER";
        var items = {};
        // money loopholes closed from the start: hand-made and grown things can be bought, not sold
        list.forEach(function (fs) { var m = state.market[lc(fs)]; if (m) m.obj.Items.forEach(function (it) { var c = lc(it.ClassName); if (!DRUGS.test(c) && (HANDMADE.test(c) || (GROWN.test(c) && !opts.allowGrown))) items[it.ClassName] = 0; }); });
        var o = { m_Version: 13, DisplayName: f[0], MinRequiredReputation: 0, MaxRequiredReputation: 9999999, RequiredFaction: "", RequiredCompletedQuestID: -1,
          TraderIcon: f[2], Currencies: ["expansionbanknotehryvnia"], DisplayCurrencyValue: 1, DisplayCurrencyName: "", UseCategoryOrder: 0,
          Categories: list.map(function (s) { return s + ":1"; }), Items: items };
        files.push({ path: "profiles/ExpansionMod/Traders/" + name + ".json", text: json(o) });
        files.push({ path: "mpmissions/YOUR_MISSION/expansion/traders/" + name + ".map", text: "ExpansionTraderLinda." + name + "|0 0 0|0 0 0\n" });
        files.push({ path: "mpmissions/YOUR_MISSION/expansion/traderzones/" + name + ".json", text: json({ m_Version: 6, m_DisplayName: f[0] + " trader", Position: [0, 0, 0], Radius: 150.0, BuyPricePercent: 100.0, SellPricePercent: 50.0, Stock: {} }) });
        zeros += 2; todo.push({ file: name + ".map", what: "ExpansionTraderLinda selling " + f[0] }); todo.push({ file: name + ".json (traderzones)", what: "trader zone for " + f[0] });
        zoneNames.push(name);
      });
    }
    var rm = [
      "READ ME FIRST - TRADER SETUP" + (mode === "mine-keep" ? "" : " FOR A NEW MAP"),
      "========================================",
      "",
      "Made by the BRAZZ & BLOOD economy tool on " + new Date().toDateString() + ".",
      "",
      "WHAT'S IN HERE",
      "  profiles/ExpansionMod/Traders/          what each trader buys and sells",
      "  mpmissions/YOUR_MISSION/expansion/traders/      where each trader NPC stands (.map files)",
      "  mpmissions/YOUR_MISSION/expansion/traderzones/  the area around each trader (stock and prices)",
      "Put each folder's files into the same folder on your server. YOUR_MISSION is your mission folder,",
      "for example dayzOffline.deerisle.",
      ""
    ];
    if (zeros) {
      rm.push("THE ONE THING YOU HAVE TO DO: FILL IN THE POSITIONS",
        "Every trader and zone below is at position 0 0 0. That's safe: the server starts fine, the trader",
        "just stands in the far corner of the map where nobody goes. Put each one where you want it:",
        "",
        "1. Stand where you want the trader, in game, as admin.",
        "2. Copy your position with your admin tool (VPP, COT...). It's three numbers: X  height  Z.",
        "   No admin tool? Use the iZurvive map for your map: click a spot to see X and Z, and use a",
        "   height close to the ground there (you can fine-tune in game).",
        "3. In the .map file, replace the first  0 0 0  with your three numbers.",
        "   The second  0 0 0  is which way the trader faces: first number = turn (0-360).",
        "   Example:  ExpansionTraderLinda.WEAPONS_TRADER|5522.3 41.2 6226.8|90 0 0",
        "4. In the matching traderzones file, put the same X, height, Z in \"Position\": [X, height, Z].",
        "   \"Radius\" is how far the trade area reaches, in metres.",
        "5. Restart the server and check the trader is there.",
        "",
        "TO DO (" + todo.length + "):");
      todo.forEach(function (t) { rm.push("  [ ] " + t.file + "  -  " + t.what); });
      rm.push("");
    }
    rm.push("GOOD TO KNOW",
      "- Back up your server's folders before copying anything in.",
      "- Hand-made and grown things (rags, rope, sticks, firewood, vegetables, fruit...) are set so players",
      "  can buy them but not sell them, so nobody can farm free money. Weed and drugs are left alone.",
      "- Donor gear, coins, casino chips and similar special files aren't put on any trader. Add them to a",
      "  trader's Categories yourself if you want them sold (\"FILE_NAME:1\" = buy and sell, \":0\" = buy only,",
      "  \":2\" = sell only, \":3\" = hidden).");
    files.push({ path: "_READ_ME_FIRST.txt", text: rm.join("\r\n") + "\r\n" });
    return { files: files, zeros: zeros, todo: todo, mode: (mode !== "fresh" && haveMine) ? mode : "fresh" };
  }

  // ---------------- "quick check" straight from the item database ----------------
  // Builds read-only market lists from data.json (Trader Category + Buy Price), so the whole
  // economy can be checked without picking any files. Downloads need the real Market folder.
  function marketFromStats(state) {
    if (!state.stats) return state;
    var groups = {};
    Object.keys(state.stats).forEach(function (c) {
      var st = state.stats[c], s = st.s;
      var bp = dbPrice(s["Buy Price"]);
      if (!s["Sold At"] || !bp) return;
      var cat = s["Trader Category"] || "Other";
      var safe = cat.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || ("Category_" + (Object.keys(groups).length + 1));
      var key = lc("db_" + safe);
      if (!groups[key]) groups[key] = { key: key, name: safe + ".json", display: cat, path: "(item database)/" + cat, text: "", obj: { DisplayName: cat, Items: [] }, indent: 2, eol: "\n", readOnly: true };
      groups[key].obj.Items.push({ ClassName: st.cls, MaxPriceThreshold: bp[1], MinPriceThreshold: bp[0], SellPricePercent: -1, MaxStockThreshold: 1, MinStockThreshold: 1, QuantityPercent: -1, SpawnAttachments: [], Variants: [] });
    });
    Object.keys(groups).sort().forEach(function (k) { state.market[k] = groups[k]; state.marketOrder.push(k); });
    state.fromDb = true;
    return state;
  }

  // ---------------- vehicle checks ----------------
  // For every vehicle that's sold: is every part it needs sold somewhere? Do parts cost more than the vehicle?
  var NOT_A_PART = /keychain|camo ?net|crate|barrel|^back$|shoulder|sea chest|first aid|cooking|storage case|pouch|cargo|seat ?cover|flag|sticker|radio|shovel|axe|tool|jerry|canister|weapon|gun|ammo/i;
  var NEED_TO_RUN = /wheel|battery|spark|glow|igniter|radiator|hose|harness|rotor|engine/i;
  function vehicleCheck(state) {
    var out = [];
    if (!state.stats) return out;
    var ix = marketIndex(state);
    var priceOf = function (c) { var l = ix.items[c]; if (l) return +state.market[l[0].file].obj.Items[l[0].i].MinPriceThreshold || 0; var v = ix.variants[c]; if (v && ix.items[v]) { var l2 = ix.items[v]; return +state.market[l2[0].file].obj.Items[l2[0].i].MinPriceThreshold || 0; } return null; };
    var sold = function (c) { return priceOf(c) !== null; };
    var partsSold = {}, vehiclesFor = {};
    Object.keys(state.stats).forEach(function (vc) { var st = state.stats[vc]; if (st.cat === "Vehicles" && st.takes) st.takes.forEach(function (c) { vehiclesFor[c] = (vehiclesFor[c] || 0) + 1; }); });
    Object.keys(state.stats).forEach(function (vc) {
      var st = state.stats[vc];
      if (st.cat !== "Vehicles" || !st.slots) return;
      var vp = priceOf(vc);
      if (vp === null) return;
      var v = { cls: st.cls, name: st.name, price: vp, file: ix.items[vc] ? ix.items[vc][0].file : "", problems: [] };
      Object.keys(st.slots).forEach(function (slot) {
        if (NOT_A_PART.test(slot)) return;
        var fits = st.slots[slot];
        if (!fits.length) return;
        var isPartSlot = fits.some(function (c) { var s2 = state.stats[c]; return s2 && (s2.cat === "Vehicle Parts" || /battery|spark ?plug|glow ?plug|igniter|radiator|headlight|wheel|hydraulic|wiring/i.test(s2.name)); });
        if (!isPartSlot) return;
        var soldFits = fits.filter(sold);
        soldFits.forEach(function (c) { partsSold[c] = true; });
        var needed = NEED_TO_RUN.test(slot);
        if (!soldFits.length) {
          v.problems.push({ level: needed ? "bad" : "warn", slot: slot, text: (needed ? "Can't be driven after damage: " : "Can't be fully repaired: ") + "no " + slot + " is sold.", options: fits.slice(0, 6).map(function (c) { return state.stats[c] ? state.stats[c].cls : c; }) });
          return;
        }
        soldFits.forEach(function (c) {
          if ((vehiclesFor[c] || 0) > 5) return; // shared parts (batteries, plugs...) fit lots of vehicles; not compared
          var pp = priceOf(c);
          if (vp > 0 && pp > vp) v.problems.push({ level: "warn", slot: slot, text: (state.stats[c] ? state.stats[c].name : c) + " costs " + pp + ", more than the vehicle itself (" + vp + ")." });
        });
      });
      if (v.problems.length) out.push(v);
    });
    // parts that fit only vehicles nobody sells
    var fitsSoldVehicle = {};
    Object.keys(state.stats).forEach(function (vc) { var st = state.stats[vc]; if (st.cat === "Vehicles" && priceOf(vc) !== null) st.takes.forEach(function (c) { fitsSoldVehicle[c] = true; }); });
    var orphans = [];
    Object.keys(ix.items).forEach(function (c) {
      var st = state.stats[c];
      if (!st || st.cat !== "Vehicle Parts" || fitsSoldVehicle[c]) return;
      if (!st.f || !st.f.length) return; // doesn't list any vehicle, can't tell
      orphans.push(st.cls);
    });
    // vehicles with exactly the same problems are shown together
    var byName = {}, merged = [];
    out.forEach(function (v) {
      var key = v.problems.map(function (p) { return p.text.replace(/\(\d+\)\.$/, ""); }).join("|");
      if (byName[key]) { byName[key].versions.push(v.cls); if (byName[key].names.indexOf(v.name) < 0) byName[key].names.push(v.name); return; }
      v.versions = [v.cls]; v.names = [v.name]; byName[key] = v; merged.push(v);
    });
    out = merged;
    out.sort(function (a, b) { var bad = function (v) { return v.problems.filter(function (p) { return p.level === "bad"; }).length; }; return bad(b) - bad(a) || b.problems.length - a.problems.length; });
    out.orphans = orphans;
    return out;
  }

  // ---------------- index of market items ----------------
  function marketIndex(state) {
    var idx = {}; // lc class -> [{file, i}]
    var variants = {};
    state.marketOrder.forEach(function (key) {
      var m = state.market[key];
      m.obj.Items.forEach(function (it, i) {
        var c = lc(it.ClassName);
        (idx[c] = idx[c] || []).push({ file: key, i: i });
        (it.Variants || []).forEach(function (v) { variants[lc(v)] = c; });
      });
    });
    return { items: idx, variants: variants };
  }

  // ---------------- health check ----------------
  // Each issue: { id, kind, level: "fix"|"warn"|"info", text, file, cls, fixable }
  function health(state) {
    var out = [], ix = marketIndex(state), n = 0;
    var add = function (o) { o.id = "h" + (n++); out.push(o); };
    state.errors.forEach(function (e) { add({ kind: "json", level: "warn", text: e.msg, file: e.file }); });
    state.marketOrder.forEach(function (key) {
      var m = state.market[key];
      m.obj.Items.forEach(function (it, i) {
        var lo = it.MinPriceThreshold, hi = it.MaxPriceThreshold;
        if (isNum(lo) && isNum(hi) && +lo > +hi) add({ kind: "minmax", level: "fix", fixable: true, file: key, i: i, cls: it.ClassName, text: "Min price " + lo + " is higher than max price " + hi + ". Fix: swap them." });
        if (!(+lo > 0) && !(+hi > 0)) add({ kind: "zero", level: "info", file: key, i: i, cls: it.ClassName, text: "Price is 0, so it's free or can only be sold. Left as is." });
        var sl = it.MinStockThreshold, sh = it.MaxStockThreshold;
        if (isNum(sl) && isNum(sh) && +sl > +sh) add({ kind: "stock", level: "fix", fixable: true, file: key, i: i, cls: it.ClassName, text: "Min stock " + sl + " is higher than max stock " + sh + ". Fix: swap them." });
        if (/\s/.test(it.ClassName) || it.ClassName !== String(it.ClassName).trim()) add({ kind: "space", level: "fix", fixable: true, file: key, i: i, cls: it.ClassName, text: "Class name has spaces in it. Fix: remove them." });
        var c = lc(it.ClassName);
        if (Object.keys(state.types).length && !state.types[c] && !(state.stats && state.stats[c]))
          add({ kind: "notypes", level: "info", file: key, i: i, cls: it.ClassName, text: "Not in any loaded types file. Fine if it's a vehicle part, kit or mod item that never spawns as loot; a typo if not." });
      });
    });
    Object.keys(ix.items).forEach(function (c) {
      var list = ix.items[c];
      if (list.length > 1) add({ kind: "dupe", level: "warn", cls: state.market[list[0].file].obj.Items[list[0].i].ClassName, files: list.map(function (x) { return state.market[x.file].name; }), text: "Listed in " + list.length + " market files: " + list.map(function (x) { return state.market[x.file].name; }).join(", ") + ". Expansion only keeps one of them." });
      if (ix.variants[c] && ix.variants[c] !== c) add({ kind: "varstand", level: "info", cls: c, text: "Listed on its own and also as a variant of " + ix.variants[c] + "." });
    });
    Object.keys(state.traders).forEach(function (tk) {
      var t = state.traders[tk];
      (t.obj.Categories || []).forEach(function (cat) {
        var name = lc(String(cat).split(":")[0]);
        if (!state.market[name]) add({ kind: "trader", level: "warn", file: t.name, text: "Trader " + t.name + " uses market file \"" + cat + "\", which isn't loaded or doesn't exist." });
      });
      Object.keys(t.obj.Items || {}).forEach(function (cls) {
        if (!ix.items[lc(cls)] && !ix.variants[lc(cls)]) add({ kind: "traderitem", level: "warn", file: t.name, cls: cls, text: "Trader " + t.name + " lists " + cls + ", but no market file has it, so it won't show." });
      });
    });
    return out;
  }

  function applyFixes(state, issues, chosenIds) {
    var done = 0;
    issues.forEach(function (h) {
      if (!h.fixable || (chosenIds && chosenIds.indexOf(h.id) < 0)) return;
      var it = state.market[h.file].obj.Items[h.i];
      var m = state.market[h.file];
      if (h.kind === "minmax") { var a = it.MinPriceThreshold; setVal(m, h.i, "MinPriceThreshold", it.MaxPriceThreshold); setVal(m, h.i, "MaxPriceThreshold", a); }
      else if (h.kind === "stock") { var b = it.MinStockThreshold; setVal(m, h.i, "MinStockThreshold", it.MaxStockThreshold); setVal(m, h.i, "MaxStockThreshold", b); }
      else if (h.kind === "space") { setVal(m, h.i, "ClassName", String(it.ClassName).replace(/\s+/g, "")); }
      else return;
      done++;
    });
    return done;
  }

  // ---------------- scoring ----------------
  function itemInfo(state, cls) {
    var st = state.stats && state.stats[lc(cls)];
    var ty = state.types[lc(cls)];
    return { st: st, ty: ty };
  }

  // Group key for pricing: stats category + type (e.g. "Guns / Assault Rifle"), else the market file
  function groupKeyFor(state, fileKey, cls, byCat) {
    var st = state.stats && state.stats[lc(cls)];
    if (byCat && st && st.cat) {
      // clothing and armour are priced separately: armour = anything that stops bullets
      if (st.cat === "Clothing And Armour") {
        if (isNum(st.s["Bullet Protection %"]) && +st.s["Bullet Protection %"] > 0) return "Armour";
        // worth what they do, not their slots: only compared with their own kind
        if (/parachute|parabag/i.test(cls)) return "Parachutes";
        if (/diving|scuba|oxygen|rebreather/i.test(cls)) return "Diving Gear";
        return /^back$/i.test(String(st.s["Worn Slot"] || "")) && !/ghillie/i.test(cls) ? "Backpacks" : "Clothing";
      }
      return st.cat;
    }
    if (st && st.cat === "Clothing And Armour") return groupKeyFor(state, fileKey, cls, true) + (st.group ? " / " + st.group : ""); // e.g. "Armour / Vest", "Backpacks / Back"
    if (st && st.cat) return st.cat + (st.group ? " / " + st.group : "");
    return "File: " + state.market[fileKey].obj.DisplayName.replace(/\s*-\s*Stock$/i, "");
  }

  function buildGroups(state, opts) {
    opts = opts || {};
    var skip = opts.skipFiles || {};
    var groups = {}, order = [];
    state.marketOrder.forEach(function (key) {
      if (skip[key]) return;
      var m = state.market[key];
      m.obj.Items.forEach(function (it, i) {
        var stn = state.stats && state.stats[lc(it.ClassName)];
        if (opts.skipItems !== false && (SKIP_ITEMS.test(it.ClassName) || (stn && SKIP_ITEMS.test(stn.name)))) return;
        if (opts.skipItems !== false && stn && stn.cat === "Clothing And Armour" && (GAS_GEAR.test(it.ClassName) || GAS_GEAR.test(stn.name))) return;
        var g = groupKeyFor(state, key, it.ClassName, opts.byCat);
        if (!groups[g]) { groups[g] = { key: g, items: [] }; order.push(g); }
        var info = itemInfo(state, it.ClassName);
        groups[g].items.push({ file: key, i: i, cls: it.ClassName, lc: lc(it.ClassName), min: +it.MinPriceThreshold || 0, max: +it.MaxPriceThreshold || 0,
          st: info.st, nominal: info.ty ? info.ty.nominal : null, name: info.st ? info.st.name : it.ClassName });
      });
    });
    order.forEach(function (g) { scoreGroup(groups[g]); });
    order.sort(function (a, b) { return groups[b].items.length - groups[a].items.length; });
    return { groups: groups, order: order };
  }

  // percentile-rank scoring inside a group
  function scoreGroup(g) {
    var cat = g.key.split(" / ")[0];
    var rules = SCORE_RULES[cat] || GENERIC_RULE;
    var pools = {};
    rules.forEach(function (r) {
      var vals = [];
      var any = g.items.some(function (x) { return x.st && (isNum(x.st.s[r[0]]) || (r[0] === "Fire Modes" && x.st.s[r[0]])); });
      if (any) g.items.forEach(function (x) { var v = statVal(x.st, r); if (v !== null) vals.push(v); });
      vals.sort(function (a, b) { return a - b; });
      if (vals.length >= 2 && vals[0] !== vals[vals.length - 1]) pools[r[0]] = vals;
    });
    var used = Object.keys(pools);
    g.statsUsed = used;
    g.items.forEach(function (x) {
      // items with no real stats for this kind (e.g. a cooking pot listed with food) aren't scored or compared
      var real = x.st && rules.some(function (r) { var raw = x.st.s[r[0]]; return r[0] === "Fire Modes" ? !!raw : isNum(raw) && +raw !== 0; });
      if (!real) { x.score = null; return; }
      var tot = 0, w = 0;
      rules.forEach(function (r) {
        var vals = pools[r[0]];
        var v = statVal(x.st, r);
        if (!vals || v === null) return;
        var below = 0, equal = 0;
        for (var k = 0; k < vals.length; k++) { if (vals[k] < v) below++; else if (vals[k] === v) equal++; }
        var pct = (below + equal / 2) / vals.length;
        if (r[2]) pct = 1 - pct;
        tot += pct * r[1]; w += r[1];
      });
      x.score = w ? tot / w : null;
    });
    // rarity: share of the group that spawns more often (0 = most common, 1 = rarest)
    var noms = g.items.filter(function (x) { return x.nominal !== null && x.nominal > 0; }).map(function (x) { return x.nominal; }).sort(function (a, b) { return a - b; });
    g.items.forEach(function (x) {
      if (x.nominal === null || noms.length < 2) { x.rarity = null; return; }
      if (x.nominal <= 0) { x.rarity = 1; return; }
      var more = 0; for (var k = 0; k < noms.length; k++) if (noms[k] > x.nominal) more++;
      x.rarity = more / (noms.length - 1);
    });
  }

  // ---------------- pricing ----------------
  // Pool-adjacent-violators: smallest change that makes values non-decreasing (weighted, in log space)
  function isotonic(vals, weights) {
    var blocks = [];
    vals.forEach(function (v, i) {
      blocks.push({ v: v, w: weights[i], n: 1 });
      while (blocks.length > 1 && blocks[blocks.length - 2].v > blocks[blocks.length - 1].v) {
        var b = blocks.pop(), a = blocks.pop();
        blocks.push({ v: (a.v * a.w + b.v * b.w) / (a.w + b.w), w: a.w + b.w, n: a.n + b.n });
      }
    });
    var out = [];
    blocks.forEach(function (b) { for (var k = 0; k < b.n; k++) out.push(b.v); });
    return out;
  }

  // log(price) = a + b*score, least squares, b kept >= 0
  function fitLine(pts) {
    if (pts.length < 2) return null;
    var n = pts.length, sx = 0, sy = 0, sxx = 0, sxy = 0;
    pts.forEach(function (p) { sx += p[0]; sy += p[1]; sxx += p[0] * p[0]; sxy += p[0] * p[1]; });
    var d = n * sxx - sx * sx;
    var b = d ? (n * sxy - sx * sy) / d : 0;
    if (!(b > 0)) b = 0;
    return { a: (sy - b * sx) / n, b: b };
  }

  var THEMES = { hardcore: 1.5, balanced: 1, generous: 0.7 };
  var RARITY = { off: 0, small: 0.15, large: 0.5 };

  /* settings: {
       theme: "balanced", rarity: "small",
       groups: { [groupKey]: { mode: "keep"|"fair"|"anchors", anchors: { lcClass: price } } },
       locks: { lcClass: price },
       skipFiles: { fileKey: true }
     }
     returns proposals: [{ file, i, cls, oldMin, oldMax, newMin, newMax, group, why, flags[] }] */
  // plain-words reasons: which stats are better and by how much
  var STAT_WORDS = { "Cargo Slots": "cargo slots", "Heat Isolation": "warmth", "Bullet Protection %": "bullet protection", "Bullet Shock Protection %": "shock protection", "Melee Protection %": "melee protection", "Explosion Protection %": "explosion protection", "Infected Protection %": "infected protection", "Damage (Health)": "damage", "Damage (Shock)": "shock damage", "Fire Modes": "fire modes", "Fire Rate (rpm)": "fire rate", "Muzzle Speed (m/s)": "muzzle speed", "Mag Capacity": "magazine size", "Capacity": "capacity", "Dispersion": "accuracy", "Speed (m/s)": "bullet speed", "Energy (whole item)": "energy", "Water (whole item)": "water", "Cooked Energy (whole item)": "cooked energy", "Total Storage": "storage", "Seats": "seats", "Durability": "durability", "Fuel Tank (L)": "fuel tank", "Max Speed (km/h)": "top speed", "Engine Power": "engine power", "Melee Damage": "melee damage" };
  function nm(x) { return x.name && x.name !== x.cls ? x.name : x.cls; }
  function money(v) { return Math.round(v).toLocaleString("en-US"); }
  function shortNum(v, raw) { if (raw && /^[a-z]/i.test(String(raw))) return String(raw).toLowerCase(); return Math.abs(v) >= 100 ? Math.round(v).toLocaleString("en-US") : String(+(+v).toFixed(3)); }
  function diffText(a, b, rules) {
    var more = [], same = [];
    rules.forEach(function (r) {
      var va = statVal(a.st, r), vb = statVal(b.st, r);
      if (va === null || vb === null) return;
      var w = STAT_WORDS[r[0]] || r[0].toLowerCase();
      var tol = Math.max(Math.abs(va), Math.abs(vb)) * 0.02;
      if (Math.abs(va - vb) <= tol) { same.push(w); return; }
      var better = r[2] ? va < vb : va > vb;
      var txt = (better ? (r[2] ? "better " : "more ") : (r[2] ? "worse " : "less ")) + w + " (" + shortNum(va, a.st.s[r[0]]) + " vs " + shortNum(vb, b.st.s[r[0]]) + ")";
      (better ? more : same).push(better ? txt : "slightly " + txt);
    });
    var out = more.length ? "has " + more.join(", ") : "is at least as good on every stat";
    var eq = same.filter(function (s) { return !/^slightly/.test(s); }), worse = same.filter(function (s) { return /^slightly/.test(s); });
    if (eq.length) out += "; same " + eq.join(", ");
    if (worse.length) out += "; " + worse.join(", ");
    return out;
  }

  function price(state, built, settings) {
    settings = settings || {};
    var themeMul = THEMES[settings.theme] || 1;
    var rarityAmt = RARITY[settings.rarity] !== undefined ? RARITY[settings.rarity] : 0.15;
    var locks = settings.locks || {};
    var props = [], notes = [], notesSeen = {};
    built.order.forEach(function (gk) {
      var g = built.groups[gk], cfg = (settings.groups || {})[gk] || {};
      var mode = cfg.mode || "keep";
      if (mode === "keep") return;
      var anchors = cfg.anchors || {};
      var items = g.items.filter(function (x) { return x.score !== null && x.score !== undefined; });
      var noStats = g.items.filter(function (x) { return x.score === null || x.score === undefined; });
      noStats.forEach(function (x) { x._flag = "no stats"; });
      if (!items.length) return;
      var priced = items.filter(function (x) { return x.min > 0; });
      var line = fitLine(priced.map(function (x) { return [x.score, Math.log(x.min)]; }));
      var target = {};
      if (mode === "anchors") {
        var an = items.filter(function (x) { return anchors[x.lc] > 0; }).map(function (x) { return { s: x.score, p: Math.log(anchors[x.lc] * themeMul) }; })
          .sort(function (a, b) { return a.s - b.s; });
        if (!an.length) return;
        var slope = line && line.b > 0 ? line.b : Math.log(4);
        items.forEach(function (x) {
          var lp;
          if (an.length === 1) lp = an[0].p + slope * (x.score - an[0].s);
          else if (x.score <= an[0].s) { var s0 = (an[1].p - an[0].p) / Math.max(1e-6, an[1].s - an[0].s); lp = an[0].p + Math.max(0, s0) * (x.score - an[0].s); }
          else if (x.score >= an[an.length - 1].s) { var A = an[an.length - 2], B = an[an.length - 1], s1 = (B.p - A.p) / Math.max(1e-6, B.s - A.s); lp = B.p + Math.max(0, s1) * (x.score - B.s); }
          else { for (var k = 0; k < an.length - 1; k++) if (x.score >= an[k].s && x.score <= an[k + 1].s) { var t = (x.score - an[k].s) / Math.max(1e-6, an[k + 1].s - an[k].s); lp = an[k].p + t * (an[k + 1].p - an[k].p); break; } }
          // past the outer anchors, prices only carry on a little (up to 1.5x above, down to half below)
          if (an.length && x.score > an[an.length - 1].s) lp = Math.min(lp, an[an.length - 1].p + Math.log(1.5));
          if (an.length && x.score < an[0].s) lp = Math.max(lp, an[0].p - Math.log(2));
          target[x.lc + "|" + x.file + "|" + x.i] = lp;
        });
      } else {
        // fair: keep each item's own price level, then make sure stronger never costs less
        items.forEach(function (x) {
          var lp = x.min > 0 ? Math.log(x.min) : (line ? line.a + line.b * x.score : NaN);
          target[x.lc + "|" + x.file + "|" + x.i] = lp + Math.log(themeMul);
        });
      }
      // rarity bump
      items.forEach(function (x) {
        var k = x.lc + "|" + x.file + "|" + x.i;
        if (!isFinite(target[k])) return;
        if (mode === "anchors" && rarityAmt && x.rarity !== null && !(anchors[x.lc] > 0)) target[k] += Math.log(1 + rarityAmt * x.rarity);
      });
      // fairness: an item that beats another on EVERY stat must not cost less than it.
      // Underpriced stronger items are raised; your anchors and fixed prices are never moved.
      var list = items.filter(function (x) { return isFinite(target[x.lc + "|" + x.file + "|" + x.i]); }).sort(function (a, b) { return a.score - b.score; });
      var pinned = function (x) { return locks[x.lc] > 0 ? Math.log(locks[x.lc]) : (mode === "anchors" && anchors[x.lc] > 0 ? Math.log(anchors[x.lc] * themeMul) : null); };
      var rules = (SCORE_RULES[gk.split(" / ")[0]] || GENERIC_RULE).filter(function (r) { return g.statsUsed.indexOf(r[0]) >= 0; });
      // "beats" = at least as good on every stat (within 2%) and clearly better on at least 2 of them
      var needBetter = Math.min(settings.strict === "loose" ? 1 : 2, rules.length);
      var prim = PRIMARY_STAT[gk.split(" / ")[0]];
      var primRule = prim && rules.filter(function (r) { return r[0] === prim; })[0];
      var others = primRule ? rules.filter(function (r) { return r !== primRule; }) : rules;
      var beatsOn = function (x, y, rs, need) {
        var better = 0, n = 0;
        for (var k = 0; k < rs.length; k++) {
          var a = statVal(x.st, rs[k]), b = statVal(y.st, rs[k]);
          if (a === null || b === null) continue;
          n++;
          var tol = Math.max(Math.abs(a), Math.abs(b)) * 0.02;
          if (Math.abs(a - b) <= tol) continue;
          if (rs[k][2] ? a > b : a < b) return false;
          better++;
        }
        need = Math.min(need, n);
        return n > 0 && need > 0 && better >= need;
      };
      var bySlot = !!prim; // wearables are only compared with things worn in the same place (a vest with a vest, gloves with gloves)
      var beats = function (x, y) {
        if (bySlot && String(x.st && x.st.s["Worn Slot"] || "") !== String(y.st && y.st.s["Worn Slot"] || "")) return false;
        if (primRule) {
          // the main stat decides: clearly more of it (and a better overall score, so the other stats still count) = stronger.
          // Same main stat: then it must win on the other stats without losing on any.
          var a = statVal(x.st, primRule), b = statVal(y.st, primRule);
          if (a !== null && b !== null) {
            var tol = Math.max(Math.abs(a), Math.abs(b)) * 0.02;
            if (a - b > tol) return x.score !== null && y.score !== null && x.score >= y.score;
            if (b - a > tol) return false;
            return beatsOn(x, y, others, settings.strict === "loose" ? 1 : 2);
          }
        }
        var better = 0, n = 0;
        for (var k = 0; k < rules.length; k++) {
          var a = statVal(x.st, rules[k]), b = statVal(y.st, rules[k]);
          if (a === null || b === null) continue;
          n++;
          var tol = Math.max(Math.abs(a), Math.abs(b)) * 0.02;
          if (Math.abs(a - b) <= tol) continue;
          if (rules[k][2] ? a > b : a < b) return false;
          better++;
        }
        return n >= needBetter && better >= needBetter;
      };
      list.forEach(function (x) { var p = pinned(x); x._lp = p !== null ? p : target[x.lc + "|" + x.file + "|" + x.i]; x._lp0 = x._lp; });
      // gaps bigger than 3x usually mean the pricier item has something the stats don't show
      // (explosive rounds, gas protection, a special effect), so those are only noted, never changed
      var GAP = Math.log(3);
      var noteOutlier = function (pricey, cheap) {
        var k = pricey.lc + "|" + pricey.file;
        if (notesSeen[k]) { notesSeen[k].n++; return; }
        notesSeen[k] = { cls: pricey.cls, name: pricey.name, file: pricey.file, group: gk, price: Math.round(Math.exp(pricey._lp)), vs: cheap.cls, vsPrice: Math.round(Math.exp(cheap._lp)), n: 1 };
        notes.push(notesSeen[k]);
      };
      if (settings.fairDir === "lower") {
        // lower the weaker item down to the price of the stronger one that costs less
        for (var k2 = list.length - 1; k2 >= 0; k2--) {
          var y2 = list[k2];
          for (var j2 = list.length - 1; j2 > k2; j2--) {
            var x2 = list[j2];
            if (!beats(x2, y2) || x2._lp >= y2._lp - 1e-9) continue;
            if (y2._lp0 - x2._lp > GAP) { noteOutlier(y2, x2); continue; }
            if (pinned(y2) !== null) { y2._flag = "costs more than " + x2.cls + ", which beats it on every stat"; continue; }
            y2._lp = x2._lp; y2._lowered = x2.cls; y2._by = x2; y2._byP = nice(Math.exp(x2._lp));
          }
        }
      } else {
        list.forEach(function (x, k) {
          for (var j = 0; j < k; j++) {
            var y = list[j];
            if (!beats(x, y) || x._lp >= y._lp - 1e-9) continue;
            if (y._lp - x._lp0 > GAP) { noteOutlier(y, x); continue; } // measured from its own starting price, so raises can't stack past 3x
            if (pinned(x) !== null) { x._flag = "beats " + y.cls + " on every stat but your price for it is lower"; continue; }
            x._lp = y._lp; x._clamped = y.cls; x._by = y; x._byP = nice(Math.exp(y._lp));
          }
        });
      }
      list.forEach(function (x) {
        var raw = Math.exp(x._lp);
        var p = (x.min > 0 && Math.abs(raw - x.min) / x.min < 0.005) ? x.min : nice(raw);
        if (!(p > 0)) return;
        var ratio = x.min > 0 && x.max > 0 ? x.max / x.min : 1;
        var newMin = p, newMax = ratio === 1 ? p : (p === x.min ? x.max : nice(p * ratio));
        var strength = x.score !== null && x.score !== undefined ? " It rates stronger than about " + Math.round(x.score * 100) + "% of " + gk + "." : "";
        var why;
        if (locks[x.lc] > 0) why = "Your fixed price, never changed.";
        else if (mode === "anchors" && anchors[x.lc] > 0) why = "One of your weak/top anchor prices.";
        else if (x._clamped) why = "Raised to match " + nm(x._by) + ", which costs " + money(x._byP) + ". This one " + diffText(x, x._by, rules) + ", so it shouldn't cost less." + strength;
        else if (x._lowered) why = "Lowered to match " + nm(x._by) + " (" + money(x._byP) + "), which " + diffText(x._by, x, rules) + " but costs less." + strength;
        else if (mode === "anchors") why = "Priced between your weak and top prices by its stats." + strength;
        else why = "Price kept: nothing weaker costs more than it." + strength;
        var flags = []; if (x._flag) flags.push(x._flag);
        if (x.min > 0 && (newMin / x.min > 3 || newMin / x.min < 1 / 3)) flags.push("Big change: " + money(x.min) + " to " + money(newMin) + " (" + (newMin > x.min ? (newMin / x.min).toFixed(1) + "x more" : (x.min / newMin).toFixed(1) + "x less") + "). Its value may come from something the stats don't show, so check it before using.");
        props.push({ file: x.file, i: x.i, cls: x.cls, name: x.name, group: gk, score: x.score, rarity: x.rarity, oldMin: x.min, oldMax: x.max, newMin: newMin, newMax: newMax, why: why, flags: flags });
        delete x._lp; delete x._clamped; delete x._lowered; delete x._flag; delete x._by; delete x._byP;
      });
    });
    props.notes = notes;
    return props;
  }

  // ---------------- stock ----------------
  /* stock settings: { default: "keep"|"infinite"|"tune", groups: { gk: mode }, lo: 5, hi: 100 }
     "infinite" sets min and max stock to 1 (unlimited in Expansion).
     "tune" gives stronger and rarer items less stock: max stock goes from hi (weakest, most common) to lo (strongest, rarest). */
  function stock(state, built, cfg) {
    cfg = cfg || {};
    var lo = Math.max(2, Math.round(+cfg.lo || 5)), hi = Math.max(lo, Math.round(+cfg.hi || 100));
    var out = [];
    built.order.forEach(function (gk) {
      var mode = (cfg.groups || {})[gk] || cfg.default || "keep";
      if (mode === "keep") return;
      built.groups[gk].items.forEach(function (x) {
        var it = state.market[x.file].obj.Items[x.i];
        var oMin = +it.MinStockThreshold, oMax = +it.MaxStockThreshold, nMin, nMax;
        if (mode === "infinite") { nMin = 1; nMax = 1; }
        else {
          var parts = [], w = 0;
          if (x.score !== null && x.score !== undefined) { parts.push(x.score); w++; }
          if (x.rarity !== null && x.rarity !== undefined) { parts.push(x.rarity); w++; }
          var t = w ? parts.reduce(function (a, b) { return a + b; }, 0) / w : 0.5;
          nMax = Math.round(hi - (hi - lo) * t);
          nMin = Math.max(1, Math.round(nMax / 10));
          if (nMin >= nMax) nMax = nMin + 1;
        }
        if (nMin === oMin && nMax === oMax) return;
        out.push({ kind: "stock", file: x.file, i: x.i, cls: x.cls, name: x.name, group: gk, oldMin: oMin, oldMax: oMax, newMin: nMin, newMax: nMax,
          why: mode === "infinite" ? "infinite stock (1 / 1)" : "stock tuned: " + (x.score != null ? "strength " + Math.round(x.score * 100) : "") + (x.rarity != null ? ", rarity " + Math.round(x.rarity * 100) : ""), flags: [] });
      });
    });
    return out;
  }
  function applyStock(state, props) {
    var changes = [];
    props.forEach(function (p) {
      var it = state.market[p.file].obj.Items[p.i];
      if (!it || lc(it.ClassName) !== lc(p.cls)) return;
      changes.push({ s: 1, f: state.market[p.file].name, c: it.ClassName, o: [it.MinStockThreshold, it.MaxStockThreshold], n: [p.newMin, p.newMax] });
      setVal(state.market[p.file], p.i, "MinStockThreshold", p.newMin); setVal(state.market[p.file], p.i, "MaxStockThreshold", p.newMax);
    });
    return changes;
  }

  // ---------------- special items (gold, silver, collectables) ----------------
  // Never repriced automatically. Gold and silver versions get a SUGGESTED price above their normal
  // version (gold 3x, silver 2x) when they cost about the same as it. You tick the ones you want.
  var MULT = { gold: 3, golden: 3, silver: 2 };
  function specials(state) {
    var ix = marketIndex(state), out = [], seen = {};
    var priceAt = function (l) { var it = state.market[l.file].obj.Items[l.i]; return [+it.MinPriceThreshold || 0, +it.MaxPriceThreshold || 0]; };
    Object.keys(ix.items).forEach(function (c) {
      var m = /(^|[_\s-])(gold|golden|silver)(?=$|[_\s-])/i.exec(c);
      if (!m) return;
      var base = c.replace(/(^|[_\s-])(gold|golden|silver)(?=$|[_\s-])/i, "").replace(/__+/g, "_").replace(/^[_\s-]+|[_\s-]+$/g, "");
      var bl = ix.items[base];
      ix.items[c].forEach(function (l) {
        var it = state.market[l.file].obj.Items[l.i], st = state.stats && state.stats[c];
        var name = st ? st.name : it.ClassName, p = priceAt(l);
        if (!bl) { if (!seen[c]) { seen[c] = 1; out.push({ kind: "special", file: l.file, i: l.i, cls: it.ClassName, name: name, group: "Special items", oldMin: p[0], oldMax: p[1], newMin: p[0], newMax: p[1], why: "special item, no normal version found to compare with, so left as is", flags: [], info: true }); } return; }
        var bp = priceAt(bl[0]), k = MULT[m[2].toLowerCase()];
        if (!(bp[0] > 0) || p[0] >= bp[0] * 1.5) return; // already priced well above the normal one
        var nMin = nice(bp[0] * k), nMax = bp[1] > bp[0] ? nice(bp[1] * k) : nMin;
        out.push({ kind: "special", file: l.file, i: l.i, cls: it.ClassName, name: name, group: "Special items", oldMin: p[0], oldMax: p[1], newMin: nMin, newMax: nMax,
          why: "Suggestion: this is the " + m[2].toLowerCase() + " version of " + state.market[bl[0].file].obj.Items[bl[0].i].ClassName + ", which costs " + money(bp[0]) + ". Gold and silver versions are rare show-off items, so " + (k === 3 ? "gold is suggested at 3x" : "silver at 2x") + " the normal one (" + money(bp[0] * k) + "). Same stats, so without this it would just be a normal item in a different colour.", flags: ["Suggestion only: tick it if you agree"] });
      });
    });
    // NBC / gas gear: worth more than normal clothing for the same body slot, because it gets you into gas zones.
    // Suggest at least 2x what a typical (75th percentile) normal item for that slot costs.
    if (state.stats) {
      var slotPrices = {};
      state.marketOrder.forEach(function (key) {
        if (DEFAULT_SKIP.test(key)) return;
        state.market[key].obj.Items.forEach(function (it) {
          var st = state.stats[lc(it.ClassName)];
          if (!st || st.cat !== "Clothing And Armour" || GAS_GEAR.test(it.ClassName) || GAS_GEAR.test(st.name) || !(+it.MinPriceThreshold > 0)) return;
          (slotPrices[st.group] = slotPrices[st.group] || []).push(+it.MinPriceThreshold);
        });
      });
      var gasSeen = {};
      Object.keys(ix.items).forEach(function (c) {
        var st = state.stats[c];
        if (!st || st.cat !== "Clothing And Armour" || !(GAS_GEAR.test(c) || GAS_GEAR.test(st.name)) || gasSeen[c]) return;
        gasSeen[c] = 1;
        var l = ix.items[c][0], it = state.market[l.file].obj.Items[l.i], p = priceAt(l);
        var ps = (slotPrices[st.group] || []).slice().sort(function (a, b) { return a - b; });
        if (ps.length < 3) { out.push({ kind: "special", gas: true, file: l.file, i: l.i, cls: it.ClassName, name: st.name, group: "Gas zone gear", oldMin: p[0], oldMax: p[1], newMin: p[0], newMax: p[1], why: "gas zone gear: not enough normal " + (st.group || "clothing") + " to compare with, left as is", flags: [], info: true }); return; }
        var typical = ps[Math.floor((ps.length - 1) * 0.75)], floor = nice(typical * 2);
        if (p[0] >= floor) { out.push({ kind: "special", gas: true, file: l.file, i: l.i, cls: it.ClassName, name: st.name, group: "Gas zone gear", oldMin: p[0], oldMax: p[1], newMin: p[0], newMax: p[1], why: "gas zone gear, already priced well above normal " + (st.group || "clothing"), flags: [], info: true }); return; }
        var ratio = p[0] > 0 ? p[1] / p[0] : 1;
        out.push({ kind: "special", gas: true, file: l.file, i: l.i, cls: it.ClassName, name: st.name, group: "Gas zone gear", oldMin: p[0], oldMax: p[1], newMin: floor, newMax: ratio === 1 ? floor : nice(floor * ratio),
          why: "Suggestion: this gets players into gas zones, where the best loot is. The stats can't show that, so it's suggested at no less than 2x a typical " + (st.group || "clothing") + " item (" + money(typical) + "), which keeps gas zones something you work up to.", flags: ["Suggestion only: tick it if you agree"] });
      });
    }
    return out;
  }

  // ---------------- guided pricing ----------------
  // For each kind of item (Guns, Clothing...), you say what the weakest and strongest should cost.
  // Everything else is priced between those by strength. Returns settings for price().
  function guided(built, wishes) {
    var settings = { groups: {}, locks: {} };
    Object.keys(wishes).forEach(function (cat) {
      var w = wishes[cat], g = built.groups[cat];
      if (!g || !(w.best > 0) || !(w.low > 0)) return;
      var scored = g.items.filter(function (x) { return x.score !== null && x.score !== undefined; }).sort(function (a, b) { return a.score - b.score; });
      if (scored.length < 2) return;
      var lo = scored[Math.floor((scored.length - 1) * 0.1)], hi = scored[Math.ceil((scored.length - 1) * 0.9)], an = {};
      if (lo === hi) { lo = scored[0]; hi = scored[scored.length - 1]; }
      an[lo.lc] = Math.min(w.low, w.best); an[hi.lc] = Math.max(w.low, w.best);
      settings.groups[cat] = { mode: "anchors", anchors: an };
    });
    return settings;
  }
  // suggested starting numbers: what your weakest and strongest items cost now
  function guidedDefaults(built) {
    var out = {};
    built.order.forEach(function (cat) {
      var g = built.groups[cat];
      var scored = g.items.filter(function (x) { return x.score !== null && x.score !== undefined && x.min > 0; });
      if (scored.length < 5) return;
      var ps = scored.map(function (x) { return x.min; }).sort(function (a, b) { return a - b; });
      var q = function (f) { return ps[Math.min(ps.length - 1, Math.floor(ps.length * f))]; };
      var bySc = g.items.filter(function (x) { return x.score !== null && x.score !== undefined; }).sort(function (a, b) { return a.score - b.score; });
      var pick = function (list) { var seen = {}, r = []; list.forEach(function (x) { if (r.length < 3 && !seen[x.name]) { seen[x.name] = 1; r.push({ name: x.name, cls: x.cls, price: x.min }); } }); return r; };
      out[cat] = { count: g.items.length, scored: scored.length, low: nice(q(0.1)), best: nice(q(0.95)), statsUsed: g.statsUsed, weakest: pick(bySc), strongest: pick(bySc.slice().reverse()) };
    });
    return out;
  }

  // ---------------- missing items ----------------
  // Items that spawn (nominal >= 1) but no trader sells, plus vehicle parts for vehicles that are sold
  function missing(state, built) {
    if (!Object.keys(state.types).length) return [];
    var ix = marketIndex(state), out = [];
    // where items of each stats group / types category usually live
    var homes = {};
    var bump = function (k, key) { (homes[k] = homes[k] || {})[key] = (homes[k][key] || 0) + 1; };
    var keysFor = function (c) {
      var st = state.stats && state.stats[c], ty = state.types[c], ks = [];
      if (st) { ks.push("g|" + st.cat + "|" + st.group + "|" + st.mod); ks.push("g|" + st.cat + "|" + st.group); ks.push("c|" + st.cat + "|" + st.mod); }
      if (ty && ty.category) ks.push("t|" + ty.category + "|" + (st ? st.mod : "")); 
      if (ty && ty.category) ks.push("t|" + ty.category);
      return ks;
    };
    state.marketOrder.forEach(function (key) {
      state.market[key].obj.Items.forEach(function (it) { keysFor(lc(it.ClassName)).forEach(function (k) { bump(k, key); }); });
    });
    var best = function (o) { if (!o) return ""; var k = Object.keys(o).filter(function (x) { return !DEFAULT_SKIP.test(x); }); k.sort(function (a, b) { return o[b] - o[a]; }); return k[0] || ""; };
    var inMarket = function (c) { return ix.items[c] || ix.variants[c]; };
    Object.keys(state.types).forEach(function (c) {
      var ty = state.types[c];
      if (ty.nominal < 1 || inMarket(c)) return;
      var file = "", ks = keysFor(c);
      for (var q = 0; q < ks.length && !file; q++) file = best(homes[ks[q]]);
      out.push({ cls: ty.name, lc: c, reason: "spawns as loot (nominal " + ty.nominal + ") but no trader sells it", file: file, nominal: ty.nominal });
    });
    // vehicle parts: nominal 0 is normal for them, but they should be sold where their vehicle is
    if (state.stats) {
      Object.keys(ix.items).forEach(function (vc) {
        var st = state.stats[vc];
        if (!st || st.cat !== "Vehicles") return;
        var vfile = ix.items[vc][0].file;
        st.takes.forEach(function (pc) {
          var ps = state.stats[pc];
          if (inMarket(pc) || !ps || ps.cat !== "Vehicle Parts") return;
          if (out.some(function (o) { return o.lc === pc; })) return;
          out.push({ cls: ps.cls, lc: pc, reason: "part for " + st.name + ", which is sold, but the part isn't", file: vfile, nominal: state.types[pc] ? state.types[pc].nominal : 0, part: true });
        });
      });
    }
    // price suggestion: the closest items you already sell (same kind, nearest main stat); else the file's median
    out.forEach(function (o) {
      var s = suggestPrice(state, o.lc, ix);
      if (s) { o.price = s.price; o.priceWhy = s.why; o.similar = s.similar; return; }
      var f = state.market[o.file];
      if (!f) { o.price = 0; return; }
      var prices = f.obj.Items.map(function (it) { return +it.MinPriceThreshold; }).filter(function (p) { return p > 0; });
      o.price = nice(median(prices)) || 0;
      o.priceWhy = "typical price in " + f.name + " (no close match with stats)";
    });
    return out;
  }

  // Suggest a price for an item from the most similar items already sold:
  // same kind (and same group, e.g. Vest or Back), closest on the stat that matters most for that kind.
  var MAIN_STAT = { "Guns": "Damage (Health)", "Ammo": "Damage (Health)", "Magazines": "Mag Capacity", "Clothing And Armour": "Cargo Slots", "Vehicles": "Total Storage", "Food And Drink": "Energy (whole item)" };
  function suggestPrice(state, c, ix) {
    var st = state.stats && state.stats[c]; if (!st) return null;
    ix = ix || marketIndex(state);
    var key = MAIN_STAT[st.cat] || "Cargo Slots";
    if (st.cat === "Clothing And Armour" && isNum(st.s["Bullet Protection %"]) && +st.s["Bullet Protection %"] > 0) key = "Bullet Protection %";
    var mine = isNum(st.s[key]) ? +st.s[key] : null, cands = [];
    Object.keys(ix.items).forEach(function (k) {
      var o = state.stats[k]; if (!o || o.cat !== st.cat || k === c) return;
      var l = ix.items[k][0], it = state.market[l.file].obj.Items[l.i], pr = +it.MinPriceThreshold;
      if (!(pr > 0) || DEFAULT_SKIP.test(l.file) || SKIP_ITEMS.test(k)) return;
      var v = isNum(o.s[key]) ? +o.s[key] : null;
      var d = (o.group === st.group ? 0 : 1) + (mine !== null && v !== null ? Math.abs(v - mine) / Math.max(1, Math.abs(mine), Math.abs(v)) : 0.5);
      cands.push({ k: k, name: o.name, price: pr, v: v, d: d, file: state.market[l.file].name });
    });
    if (!cands.length) return null;
    cands.sort(function (a, b) { return a.d - b.d; });
    var top = cands.slice(0, 3), base = median(top.map(function (x) { return x.price; }));
    // scale a little by the main stat when the neighbours differ from it (capped, so one odd stat can't run away)
    var vs = top.filter(function (x) { return x.v > 0; }).map(function (x) { return x.v; });
    if (mine > 0 && vs.length) { var ratio = mine / median(vs); base *= Math.max(0.6, Math.min(1.6, ratio)); }
    return { price: nice(base), why: "matched to " + top.map(function (x) { return x.name + " (" + x.price + (x.v !== null ? ", " + x.v + " " + key.replace(/ \(.*\)| %/g, "").toLowerCase() : "") + ")"; }).join(", ") + (mine !== null ? "; this item: " + mine + " " + key.replace(/ \(.*\)| %/g, "").toLowerCase() : ""), similar: top };
  }

  // Vehicle price calculator: what a vehicle really costs with every part it comes with, and how it compares by storage
  function vehiclePrices(state) {
    if (!state.stats) return [];
    var ix = marketIndex(state), out = [];
    var priceOf = function (c) { c = lc(c); var l = ix.items[c] || (ix.variants[c] && ix.items[ix.variants[c]]); if (!l) return null; return +state.market[l[0].file].obj.Items[l[0].i].MinPriceThreshold || 0; };
    Object.keys(ix.items).forEach(function (k) {
      var st = state.stats[k]; if (!st || st.cat !== "Vehicles") return;
      var l = ix.items[k][0]; if (DEFAULT_SKIP.test(l.file)) return; // donor / special files are priced on purpose
      var it = state.market[l.file].obj.Items[l.i], base = +it.MinPriceThreshold || 0;
      var parts = [], missing = [];
      (it.SpawnAttachments || []).forEach(function (a) { var p = priceOf(a); if (p === null) missing.push(a); else parts.push({ c: a, p: p }); });
      var partsTotal = parts.reduce(function (s, x) { return s + x.p; }, 0);
      var storage = isNum(st.s["Total Storage"]) ? +st.s["Total Storage"] : null;
      out.push({ cls: it.ClassName, name: st.name, file: state.market[l.file].name, base: base, parts: parts, partsTotal: partsTotal, missingParts: missing, total: base + partsTotal, storage: storage, seats: st.s["Seats"] || null, heli: /heli/i.test(st.group + " " + it.ClassName) });
    });
    // compare like with like: helis with helis, cars with cars, by price per storage slot
    [true, false].forEach(function (heli) {
      var g = out.filter(function (v) { return v.heli === heli && v.storage > 0 && v.total > 0; });
      var per = median(g.map(function (v) { return v.total / v.storage; }));
      g.forEach(function (v) {
        v.suggest = nice(per * v.storage);
        var r = v.total / v.suggest;
        v.note = r > 1.6 ? "costs a lot for its storage compared with your other " + (heli ? "helis" : "vehicles") : r < 0.6 ? "cheap for its storage compared with your other " + (heli ? "helis" : "vehicles") : "";
      });
    });
    return out.sort(function (a, b) { return b.total - a.total; });
  }

  // Warnings: things that can break the game or be abused
  function warnings(state) {
    var out = [], ix = marketIndex(state);
    if (state.stats) {
      Object.keys(state.stats).forEach(function (k) {
        var st = state.stats[k], slots = +st.s["Cargo Slots"] || 0, sold = !!(ix.items[k] || ix.variants[k]);
        if (st.cat === "Clothing And Armour" && slots > 1000 && !/admin/i.test(k + " " + st.name + " " + (st.s.Description || "")))
          out.push({ kind: "bigcargo", cls: st.cls, name: st.name, text: st.name + " holds " + slots + " slots but isn't named or described as admin gear. If players can get it, it's a storage exploit.", sold: sold });
        else if (st.cat !== "Vehicles" && st.cat !== "Clothing And Armour" && slots >= 500 && sold)
          out.push({ kind: "bigbox", cls: st.cls, name: st.name, text: st.name + " is sold and holds " + slots + " slots. Huge containers can be stacked inside each other (cargo in cargo), making near-endless storage. Check it's meant to be sold." });
      });
      Object.keys(state.types).forEach(function (k) {
        var ty = state.types[k];
        if (ty.nominal > 0 && !state.stats[k]) out.push({ kind: "notingame", cls: ty.name, text: ty.name + " is set to spawn (nominal " + ty.nominal + ") but doesn't exist in the game's item list. The mod may be removed or the name misspelled. It spams the server log and spawns nothing." });
      });
    }
    return out;
  }

  // File comparison: what changed between two sets of files (market prices/items, types loot counts)
  function compareStates(a, b) {
    var out = [], ia = marketIndex(a), ib = marketIndex(b);
    var get = function (s, ix, c) { var l = ix.items[c]; return l ? s.market[l[0].file].obj.Items[l[0].i] : null; };
    var all = {}; Object.keys(ia.items).concat(Object.keys(ib.items)).forEach(function (c) { all[c] = 1; });
    Object.keys(all).forEach(function (c) {
      var x = get(a, ia, c), y = get(b, ib, c);
      if (x && !y) out.push({ kind: "removed", cls: x.ClassName, text: "removed from the market (was " + x.MinPriceThreshold + ")" });
      else if (!x && y) out.push({ kind: "added", cls: y.ClassName, text: "added to the market at " + y.MinPriceThreshold + (y.MaxPriceThreshold !== y.MinPriceThreshold ? "-" + y.MaxPriceThreshold : "") });
      else if (+x.MinPriceThreshold !== +y.MinPriceThreshold || +x.MaxPriceThreshold !== +y.MaxPriceThreshold) out.push({ kind: "price", cls: y.ClassName, text: "price " + x.MinPriceThreshold + "-" + x.MaxPriceThreshold + " -> " + y.MinPriceThreshold + "-" + y.MaxPriceThreshold, from: +x.MinPriceThreshold, to: +y.MinPriceThreshold });
      else if (+x.SellPricePercent !== +y.SellPricePercent) out.push({ kind: "sell", cls: y.ClassName, text: "sell percent " + x.SellPricePercent + " -> " + y.SellPricePercent });
    });
    Object.keys(b.types).forEach(function (c) {
      var x = a.types[c], y = b.types[c];
      if (!x) out.push({ kind: "tadded", cls: y.name, text: "new types entry (nominal " + y.nominal + ")" });
      else if (x.nominal !== y.nominal) out.push({ kind: "tnom", cls: y.name, text: "loot count (nominal) " + x.nominal + " -> " + y.nominal });
    });
    Object.keys(a.types).forEach(function (c) { if (!b.types[c]) out.push({ kind: "tremoved", cls: a.types[c].name, text: "types entry removed" }); });
    return out;
  }

  function addMissing(state, list) {
    var added = [];
    list.forEach(function (o) {
      var f = state.market[o.file]; if (!f) return;
      var tpl = f.obj.Items[0] || { MaxPriceThreshold: 0, MinPriceThreshold: 0, SellPricePercent: -1, MaxStockThreshold: 1, MinStockThreshold: 1, QuantityPercent: -1, SpawnAttachments: [], Variants: [] };
      var it = {};
      Object.keys(tpl).forEach(function (k) { it[k] = Array.isArray(tpl[k]) ? [] : tpl[k]; });
      it.ClassName = o.cls;
      it.MinPriceThreshold = o.price; it.MaxPriceThreshold = o.price;
      f.obj.Items.push(it); (f.adds = f.adds || []).push(it); f.dirty = true;
      added.push({ file: o.file, cls: o.cls, price: o.price });
    });
    return added;
  }


  // ---------------- colour versions (Variants) ----------------
  // Items in the same market file that are the same item in another colour or pattern
  // (same base item, same stats) can be listed once, with the others as its Variants.
  // Players then pick the colour in one trader slot instead of scrolling past 12 copies.
  var STAT_SKIP = { "Group": 1, "Built On": 1, "Sold At": 1, "Trader Category": 1, "Buy Price": 1, "Weight (g)": 1 };
  function sameStats(a, b) {
    if (!a || !b) return null;
    var keys = {}; Object.keys(a.s).concat(Object.keys(b.s)).forEach(function (k) { if (!STAT_SKIP[k]) keys[k] = 1; });
    return Object.keys(keys).every(function (k) { return String(a.s[k] == null ? "" : a.s[k]) === String(b.s[k] == null ? "" : b.s[k]); });
  }
  function variantBunches(state, opts) {
    opts = opts || {};
    var skip = opts.skipFiles || {}, out = [];
    // classnames already listed as someone's variant anywhere are left alone
    // donor names (from DONOR_GEAR_<Name> files): items with a donor's name are theirs alone, never bunched
    var donors = [];
    state.marketOrder.forEach(function (k) { var mm = /donor(?:_gear)?_(.+)$/i.exec(k.replace(/\.json$/i, "")); if (mm && mm[1].length >= 3 && !/brazz|pattern|backpack/i.test(mm[1])) donors.push(lc(mm[1])); });
    var isDonor = function (c) { return donors.some(function (d) { var at = c.indexOf(d); return at >= 0 && (at === 0 || c[at - 1] === "_") && (at + d.length === c.length || c[at + d.length] === "_"); }); };
    var isVariant = {};
    state.marketOrder.forEach(function (k) { state.market[k].obj.Items.forEach(function (it) { (it.Variants || []).forEach(function (v) { isVariant[lc(v)] = 1; }); }); });
    state.marketOrder.forEach(function (key) {
      var m = state.market[key];
      if (skip[key] || m.readOnly) return;
      var fam = {}, byLc = {};
      m.obj.Items.forEach(function (it, i) {
        var c = lc(it.ClassName); if (!c || isVariant[c] || SKIP_ITEMS.test(c) || isDonor(c)) return;
        var st = state.stats && state.stats[c];
        // vehicles and boats are left alone: their parts and skins have to match
        if (st && st.cat === "Vehicles" || /heli|boat|car_|_car\b|truck|vehicle|plane|bike|atv/i.test(key + " " + c)) return;
        byLc[c] = i;
        var base = st && st.s["Built On"] ? lc(st.s["Built On"]) : (/_/.test(c) ? c.replace(/_[^_]+$/, "") : c);
        if (base.length < 3) return;
        (fam[base] = fam[base] || []).push(i);
      });
      // the plain item (e.g. Shirt) joins its colours (Shirt_Red, Shirt_Blue) as the main one
      Object.keys(fam).forEach(function (base) {
        if (byLc[base] !== undefined && fam[base].indexOf(byLc[base]) < 0) {
          var own = Object.keys(fam).filter(function (b) { return fam[b].indexOf(byLc[base]) >= 0; })[0];
          if (own && fam[own].length === 1) delete fam[own];
          if (own && fam[own]) fam[own] = fam[own].filter(function (x) { return x !== byLc[base]; });
          fam[base].unshift(byLc[base]);
        }
      });
      Object.keys(fam).forEach(function (base) {
        var idx = fam[base]; if (!idx || idx.length < 2) return;
        var items = idx.map(function (i) { return m.obj.Items[i]; });
        var mainI = byLc[base] !== undefined && idx.indexOf(byLc[base]) >= 0 ? byLc[base] : idx.slice().sort(function (a, b) { return m.obj.Items[a].ClassName.length - m.obj.Items[b].ClassName.length || a - b; })[0];
        var main = m.obj.Items[mainI];
        var notes = [], ok = true;
        var priceSame = items.every(function (it) { return +it.MinPriceThreshold === +main.MinPriceThreshold && +it.MaxPriceThreshold === +main.MaxPriceThreshold; });
        if (!priceSame) { ok = false; notes.push("Prices differ (" + money(Math.min.apply(null, items.map(function (it) { return +it.MinPriceThreshold; }))) + " to " + money(Math.max.apply(null, items.map(function (it) { return +it.MaxPriceThreshold; }))) + "). Variants all use the main item's price."); }
        var sellSame = items.every(function (it) { return +it.SellPricePercent === +main.SellPricePercent; });
        if (!sellSame) { ok = false; notes.push("Sell percent differs between them."); }
        var att = JSON.stringify(main.SpawnAttachments || []);
        if (!items.every(function (it) { return JSON.stringify(it.SpawnAttachments || []) === att; })) { ok = false; notes.push("They come with different attachments; variants use the main item's."); }
        var mst = state.stats && state.stats[lc(main.ClassName)], noStats = !mst, diff = [];
        items.forEach(function (it) {
          if (it === main) return;
          var s2 = state.stats && state.stats[lc(it.ClassName)];
          if (!s2) noStats = true; else if (mst && sameStats(mst, s2) === false) diff.push(it.ClassName);
        });
        if (diff.length) return; // different stats: really different items, never bunched
        if (noStats) { ok = false; notes.push("No item stats for some of them, so it can't confirm they're the same item."); }
        out.push({ id: key + "|" + lc(main.ClassName), file: key, fileName: m.name, main: main.ClassName, mainName: mst ? mst.name : main.ClassName,
          price: [+main.MinPriceThreshold, +main.MaxPriceThreshold],
          vars: items.filter(function (it) { return it !== main; }).map(function (it) { return { cls: it.ClassName, price: [+it.MinPriceThreshold, +it.MaxPriceThreshold] }; }),
          ok: ok, notes: notes });
      });
    });
    return out;
  }
  // Records the bunching on the file; the text is edited when the file is written.
  function applyBunches(state, list) {
    var done = [];
    list.forEach(function (b) {
      var m = state.market[b.file]; if (!m) return;
      var main = m.obj.Items.find(function (x) { return lc(x.ClassName) === lc(b.main); }); if (!main) return;
      var removed = [], newVars = (main.Variants || []).slice();
      b.vars.forEach(function (v) {
        var it = m.obj.Items.find(function (x) { return lc(x.ClassName) === lc(v.cls); }); if (!it) return;
        removed.push(JSON.parse(JSON.stringify(it)));
        [it.ClassName].concat(it.Variants || []).forEach(function (c) { if (!newVars.some(function (x) { return lc(x) === lc(c); })) newVars.push(c); });
      });
      if (!removed.length) return;
      m.textOps = m.textOps || [];
      removed.forEach(function (it) { m.textOps.push({ op: "remove", cls: it.ClassName }); });
      m.textOps.push({ op: "variants", cls: main.ClassName, list: newVars });
      m.dirty = true;
      done.push({ f: m.name, main: main.ClassName, oldVars: (main.Variants || []).slice(), items: removed });
    });
    return done;
  }
  function objAt(text, cls) {
    var re = new RegExp('"ClassName"\\s*:\\s*"' + cls.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '"', "i"), mm = re.exec(text);
    if (!mm) return null;
    var s = text.lastIndexOf("{", mm.index); return { s: s, e: findClose(text, s) + 1 };
  }
  function runTextOps(text, m) {
    (m.textOps || []).forEach(function (o) {
      var at = objAt(text, o.cls); if (!at) return;
      if (o.op === "remove") {
        var b = at.s - 1; while (b >= 0 && /\s/.test(text[b])) b--;
        if (text[b] === ",") { text = text.slice(0, b) + text.slice(at.e); return; }
        var f = at.e; while (f < text.length && /\s/.test(text[f])) f++;
        if (text[f] === ",") { f++; while (f < text.length && /\s/.test(text[f])) f++; text = text.slice(0, at.s) + text.slice(f); }
        else { var b2 = at.s - 1; while (b2 >= 0 && /\s/.test(text[b2])) b2--; text = text.slice(0, b2 + 1) + text.slice(f); }
      } else if (o.op === "variants") {
        var seg = text.slice(at.s, at.e), vk = seg.search(/"Variants"\s*:\s*\[/);
        if (vk < 0) return;
        var open = at.s + seg.indexOf("[", vk), close = findClose(text, open);
        var ls = text.lastIndexOf("\n", at.s + vk) + 1, ind = text.slice(ls, at.s + vk).replace(/\S.*$/, "");
        var unit = typeof m.indent === "number" ? new Array(m.indent + 1).join(" ") : "\t";
        var arr = o.list.length ? "[\n" + o.list.map(function (c) { return ind + unit + JSON.stringify(c); }).join(",\n") + "\n" + ind + "]" : "[]";
        text = text.slice(0, open) + arr + text.slice(close + 1);
      }
    });
    return text;
  }
  function expectedItems(m) {
    var items = JSON.parse(JSON.stringify(m.obj.Items));
    (m.textOps || []).forEach(function (o) {
      var k = items.findIndex(function (x) { return lc(x.ClassName) === lc(o.cls); }); if (k < 0) return;
      if (o.op === "remove") items.splice(k, 1); else items[k].Variants = o.list.slice();
    });
    return items;
  }

  // ---------------- applying & writing ----------------
  // Changes are recorded per file and written by editing only those values in the original text,
  // so everything else (spacing, tabs, 75.0 vs 75, key order) stays exactly as it was.
  function setVal(m, i, key, val) {
    m.obj.Items[i][key] = val;
    m.edits = m.edits || {};
    m.edits[i] = m.edits[i] || {};
    m.edits[i][key] = val;
    m.dirty = true;
  }
  function numText(oldTok, n) { return /\./.test(oldTok) && Number.isInteger(n) ? n.toFixed(1) : String(n); }
  function patchText(m) {
    var text = m.text.replace(/^﻿/, "");
    // the i-th "ClassName" key in the file belongs to Items[i]
    var re = /"ClassName"\s*:/g, pos = [], mm;
    while ((mm = re.exec(text))) pos.push(mm.index);
    var origCount = m.obj.Items.length - (m.adds ? m.adds.length : 0) + (m.removals ? m.removals.length : 0);
    if (pos.length !== origCount) return null; // unusual layout: fall back to a full rewrite
    var starts = pos.map(function (q) { return text.lastIndexOf("{", q); });
    var itemsKey = text.search(/"Items"\s*:\s*\[/);
    var itemsClose = findClose(text, text.indexOf("[", itemsKey));
    var order = Object.keys(m.edits || {}).map(Number).sort(function (a, b) { return a - b; });
    var pieces = [], last = 0;
    order.forEach(function (i) {
      if (i >= starts.length) return;
      var s = starts[i], e = i + 1 < starts.length ? starts[i + 1] : itemsClose;
      var seg = text.slice(s, e);
      Object.keys(m.edits[i]).forEach(function (key) {
        var val = m.edits[i][key];
        if (key === "ClassName") { seg = seg.replace(/("ClassName"\s*:\s*)"[^"]*"/, function (a, k) { return k + JSON.stringify(val); }); return; }
        seg = seg.replace(new RegExp('("' + key + '"\\s*:\\s*)(-?[\\d.]+)'), function (a, k, tok) { return k + numText(tok, val); });
      });
      pieces.push(text.slice(last, s), seg); last = e;
    });
    pieces.push(text.slice(last));
    var out = pieces.join("");
    if (m.removals && m.removals.length) {
      m.removals.slice().sort(function (a, b) { return b - a; }).forEach(function (i) {
        var r2 = /"ClassName"\s*:/g, p2 = [], m2;
        while ((m2 = r2.exec(out))) p2.push(out.lastIndexOf("{", m2.index));
        if (i >= p2.length) return;
        var s0 = p2[i], e0 = findClose(out, s0) + 1;
        if (i > 0) s0 = out.lastIndexOf("}", p2[i]) + 1;
        else if (p2.length > 1) e0 = p2[1];
        out = out.slice(0, s0) + out.slice(e0);
      });
    }
    if (m.adds && m.adds.length) {
      // new items go at the end of the Items list, with the same indentation as the last item
      var ik = out.search(/"Items"\s*:\s*\[/), open = out.indexOf("[", ik), close = findClose(out, open);
      var lastObjEnd = out.lastIndexOf("}", close);
      var hasItems = lastObjEnd > open;
      var ind, unit = typeof m.indent === "number" ? new Array(m.indent + 1).join(" ") : "\t";
      if (hasItems) { var objStart = out.lastIndexOf("{", out.lastIndexOf('"ClassName"', lastObjEnd)); var ls = out.lastIndexOf("\n", objStart) + 1; ind = out.slice(ls, objStart); if (/\S/.test(ind)) ind = unit + unit; }
      else ind = unit + unit;
      var blocks = m.adds.map(function (it) { return JSON.stringify(it, null, unit).split("\n").map(function (l) { return ind + l; }).join("\n"); }).join(",\n");
      if (hasItems) out = out.slice(0, lastObjEnd + 1) + ",\n" + blocks + out.slice(lastObjEnd + 1);
      else out = out.slice(0, open + 1) + "\n" + blocks + "\n" + ind.slice(unit.length) + out.slice(close);
    }
    if (m.eol === "\r\n") out = out.replace(/\r?\n/g, "\r\n");
    return (m.bom ? "﻿" : "") + out;
  }
  function findClose(s, open) {
    var depth = 0, inStr = false;
    for (var k = open; k < s.length; k++) {
      var ch = s[k];
      if (inStr) { if (ch === "\\") k++; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') inStr = true; else if (ch === "[" || ch === "{") depth++; else if (ch === "]" || ch === "}") { depth--; if (!depth) return k; }
    }
    return s.length - 1;
  }

  function applyPrices(state, props) {
    var changes = [];
    props.forEach(function (p) {
      var it = state.market[p.file].obj.Items[p.i];
      if (!it || lc(it.ClassName) !== lc(p.cls)) return;
      if (it.MinPriceThreshold === p.newMin && it.MaxPriceThreshold === p.newMax) return;
      changes.push({ f: state.market[p.file].name, c: it.ClassName, o: [it.MinPriceThreshold, it.MaxPriceThreshold], n: [p.newMin, p.newMax] });
      setVal(state.market[p.file], p.i, "MinPriceThreshold", p.newMin); setVal(state.market[p.file], p.i, "MaxPriceThreshold", p.newMax);
    });
    return changes;
  }

  // Undo a logged change set on the loaded files (only where the price still matches what was set)
  function revert(state, entry) {
    var done = 0, skipped = 0, byName = {};
    state.marketOrder.forEach(function (k) { byName[lc(state.market[k].name)] = state.market[k]; });
    (entry.changes || []).forEach(function (ch) {
      var f = byName[lc(ch.f)]; if (!f) { skipped++; return; }
      var it = f.obj.Items.find(function (x) { return lc(x.ClassName) === lc(ch.c); });
      if (!it) { skipped++; return; }
      var kLo = ch.s ? "MinStockThreshold" : "MinPriceThreshold", kHi = ch.s ? "MaxStockThreshold" : "MaxPriceThreshold";
      if (+it[kLo] !== +ch.n[0] || +it[kHi] !== +ch.n[1]) { skipped++; return; }
      var ii = f.obj.Items.indexOf(it);
      setVal(f, ii, kLo, ch.o[0]); setVal(f, ii, kHi, ch.o[1]); done++;
    });
    var tByName = {}; Object.keys(state.traders).forEach(function (k) { tByName[lc(state.traders[k].name)] = state.traders[k]; });
    (entry.traders || []).forEach(function (ch) {
      var t = tByName[lc(ch.t)]; if (!t) { skipped++; return; }
      var key = null; Object.keys(t.obj.Items || {}).forEach(function (k) { if (lc(k) === lc(ch.c)) key = k; });
      if (key === null || +t.obj.Items[key] !== +ch.n) { skipped++; return; }
      setMode(t, key, ch.o === null || ch.o === undefined ? ch.cat : ch.o); done++;
    });
    (entry.sells || []).forEach(function (ch) {
      var f = byName[lc(ch.f)]; if (!f) { skipped++; return; }
      var ii = f.obj.Items.findIndex(function (x) { return lc(x.ClassName) === lc(ch.c); });
      if (ii < 0 || +f.obj.Items[ii].SellPricePercent !== +ch.n) { skipped++; return; }
      setVal(f, ii, "SellPricePercent", ch.o); done++;
    });
    (entry.added || []).forEach(function (a) {
      var f = byName[lc(a.f)]; if (!f) { skipped++; return; }
      var k = f.obj.Items.findIndex(function (x) { return lc(x.ClassName) === lc(a.c); });
      if (k < 0) { skipped++; return; }
      f.obj.Items.splice(k, 1); (f.removals = f.removals || []).push(k); f.dirty = true; done++;
    });
    (entry.bunches || []).forEach(function (b) {
      var f = byName[lc(b.f)]; if (!f) { skipped++; return; }
      var main = f.obj.Items.find(function (x) { return lc(x.ClassName) === lc(b.main); });
      if (!main || b.items.some(function (it) { return f.obj.Items.some(function (x) { return lc(x.ClassName) === lc(it.ClassName); }); })) { skipped++; return; }
      f.textOps = f.textOps || []; f.textOps.push({ op: "variants", cls: main.ClassName, list: b.oldVars });
      b.items.forEach(function (it) { var c = JSON.parse(JSON.stringify(it)); f.obj.Items.push(c); (f.adds = f.adds || []).push(c); });
      f.dirty = true; done++;
    });
    return { done: done, skipped: skipped };
  }

  function writeFiles(state, onlyChanged) {
    var out = [];
    state.marketOrder.forEach(function (k) {
      var m = state.market[k];
      if (onlyChanged && !m.dirty) return;
      var text = m.text;
      if (m.dirty) {
        text = patchText(m);
        if (text === null) { text = JSON.stringify(m.obj, null, m.indent); if (m.eol === "\r\n") text = text.replace(/\n/g, "\r\n"); if (m.bom) text = "\uFEFF" + text; }
        if (m.textOps && m.textOps.length) { var crlf = /\r\n/.test(text); text = runTextOps(text.replace(/\r\n/g, "\n"), m); if (crlf) text = text.replace(/\n/g, "\r\n"); }
      }
      out.push({ path: "Market/" + m.name, text: text, key: k });
    });
    return out;
  }

  // Final check on the files about to be downloaded: valid JSON, same items, prices written right
  function verify(state, files) {
    var problems = [];
    files.forEach(function (f) {
      if (!f.key) return;
      var o;
      try { o = JSON.parse(f.text.replace(/^﻿/, "")); } catch (e) { problems.push(f.path + ": not valid JSON (" + e.message + ")"); return; }
      var want = expectedItems(state.market[f.key]);
      if (!Array.isArray(o.Items) || o.Items.length !== want.length) { problems.push(f.path + ": item count doesn't match"); return; }
      o.Items.forEach(function (it, i) {
        if (lc(it.ClassName) !== lc(want[i].ClassName)) problems.push(f.path + ": item " + (i + 1) + " is " + it.ClassName + ", expected " + want[i].ClassName);
        else if (+it.MinPriceThreshold !== +want[i].MinPriceThreshold || +it.MaxPriceThreshold !== +want[i].MaxPriceThreshold) problems.push(f.path + ": " + it.ClassName + " price didn't write correctly");
        else if (+it.MinStockThreshold !== +want[i].MinStockThreshold || +it.MaxStockThreshold !== +want[i].MaxStockThreshold) problems.push(f.path + ": " + it.ClassName + " stock didn't write correctly");
        if (JSON.stringify((it.Variants || []).map(lc)) !== JSON.stringify((want[i].Variants || []).map(lc))) problems.push(f.path + ": " + it.ClassName + " variants didn't write correctly");
        if (+it.MinPriceThreshold > +it.MaxPriceThreshold) problems.push(f.path + ": " + it.ClassName + " min price is above max price");
      });
    });
    return problems;
  }

  // ---------------- tiny zip writer (no compression) ----------------
  var CRC = (function () { var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function utf8(s) { if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(s); return Uint8Array.from(Buffer.from(s, "utf8")); }
  function zip(files) {
    var parts = [], central = [], off = 0;
    var d = new Date(), dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF, dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
    files.forEach(function (f) {
      var name = utf8(f.path), data = typeof f.text === "string" ? utf8(f.text) : f.text, crc = crc32(data);
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
      h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, dt, true); c.setUint16(14, dd, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
      c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), name);
      off += 30 + name.length + data.length;
    });
    var csize = central.reduce(function (a, b) { return a + b.length; }, 0);
    var e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
    return parts.concat(central, [new Uint8Array(e.buffer)]);
  }

  var api = { emptyState: emptyState, addFiles: addFiles, health: health, applyFixes: applyFixes, buildGroups: buildGroups, price: price,
    missing: missing, addMissing: addMissing, verify: verify, marketFromStats: marketFromStats, vehicleCheck: vehicleCheck, traderPack: traderPack, dbMarketFiles: dbMarketFiles, exploits: exploits, applyExploitFixes: applyExploitFixes, writeTraders: writeTraders, verifyTraders: verifyTraders, specials: specials, guided: guided, guidedDefaults: guidedDefaults, compareDb: compareDb, stock: stock, applyStock: applyStock, applyPrices: applyPrices, revert: revert, writeFiles: writeFiles, zip: zip, crc32: crc32,
    variantBunches: variantBunches, applyBunches: applyBunches, suggestPrice: suggestPrice, vehiclePrices: vehiclePrices, warnings: warnings, compareStates: compareStates,
    nice: nice, isotonic: isotonic, DEFAULT_SKIP: DEFAULT_SKIP, SKIP_ITEMS: SKIP_ITEMS, GAS_GEAR: GAS_GEAR, THEMES: THEMES, RARITY: RARITY, marketIndex: marketIndex };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.BrazzEconomy = api;
})(this);
