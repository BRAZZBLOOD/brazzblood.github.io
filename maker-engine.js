/* BRAZZ & BLOOD Types & Market maker engine.
   Reads a mod's .pbo files (config.bin or config.cpp inside) or config.cpp text, finds every item players
   can have (scope = 2), and builds types.xml entries and an Expansion Market file for them, using the
   server's own files as the guide: types copied from the closest vanilla/parent item, prices from the
   same piece in the donor files (donor gear) or from similar items already sold.
   Works in the browser and in node (for tests). */
(function (root) {
  "use strict";
  var lc = function (s) { return String(s == null ? "" : s).toLowerCase(); };

  // ---------------- PBO ----------------
  function u8(buf) { return buf instanceof Uint8Array ? buf : new Uint8Array(buf); }
  function asciiz(b, p) { var s = ""; while (p < b.length && b[p] !== 0) s += String.fromCharCode(b[p++]); return [s, p + 1]; }
  function u32(b, p) { return (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0; }
  // LZSS used by compressed PBO entries (rare in DayZ mods, but supported)
  function lzss(src, outLen) {
    var out = new Uint8Array(outLen), o = 0, p = 0;
    while (o < outLen && p < src.length) {
      var flags = src[p++];
      for (var bit = 0; bit < 8 && o < outLen && p < src.length; bit++) {
        if (flags & (1 << bit)) out[o++] = src[p++];
        else {
          var a = src[p++], b = src[p++], rel = a | ((b & 0xF0) << 4), len = (b & 0x0F) + 3, pos = o - rel;
          for (var k = 0; k < len && o < outLen; k++) { out[o] = pos + k < 0 ? 0x20 : out[pos + k]; o++; }
        }
      }
    }
    return out;
  }
  function readPbo(buf) {
    var b = u8(buf), p = 0, entries = [], props = {};
    while (p < b.length) {
      var r = asciiz(b, p), name = r[0]; p = r[1];
      var method = u32(b, p), orig = u32(b, p + 4), size = u32(b, p + 16); p += 20;
      if (!name && method === 0x56657273) { // "Vers": properties follow
        while (true) { var k = asciiz(b, p); p = k[1]; if (!k[0]) break; var v = asciiz(b, p); p = v[1]; props[k[0]] = v[0]; }
        continue;
      }
      if (!name) break;
      entries.push({ name: name.replace(/\\/g, "/"), method: method, orig: orig, size: size });
    }
    entries.forEach(function (e) {
      var data = b.subarray(p, p + e.size); p += e.size;
      e.data = e.method === 0x43707273 && e.orig ? lzss(data, e.orig) : data;
    });
    return { props: props, prefix: props.prefix || "", files: entries };
  }

  // ---------------- config.bin (rapified) ----------------
  function readRap(buf) {
    var b = u8(buf);
    if (!(b[0] === 0 && b[1] === 0x72 && b[2] === 0x61 && b[3] === 0x50)) throw new Error("not a rapified config");
    var dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    function cint(p) { var v = 0, s = 0, c; do { c = b[p++]; v |= (c & 0x7F) << s; s += 7; } while (c & 0x80); return [v, p]; }
    function arr(p) {
      var r = cint(p), n = r[0], out = []; p = r[1];
      for (var i = 0; i < n; i++) {
        var t = b[p++];
        if (t === 0 || t === 4) { var s = asciiz(b, p); out.push(s[0]); p = s[1]; }
        else if (t === 1) { out.push(dv.getFloat32(p, true)); p += 4; }
        else if (t === 2) { out.push(dv.getInt32(p, true)); p += 4; }
        else if (t === 3) { var a = arr(p); out.push(a[0]); p = a[1]; }
        else throw new Error("bad array element " + t);
      }
      return [out, p];
    }
    function body(p, name) {
      var par = asciiz(b, p); p = par[1];
      var r = cint(p), n = r[0]; p = r[1];
      var cls = { name: name, parent: par[0], props: {}, classes: [], order: [] };
      for (var i = 0; i < n; i++) {
        var t = b[p++];
        if (t === 0) { var nm = asciiz(b, p); p = nm[1]; var off = u32(b, p); p += 4; cls.classes.push(body(off, nm[0])); }
        else if (t === 1) { var st = b[p++]; var k = asciiz(b, p); p = k[1];
          if (st === 0 || st === 4) { var sv = asciiz(b, p); cls.props[lc(k[0])] = sv[0]; p = sv[1]; }
          else if (st === 1) { cls.props[lc(k[0])] = dv.getFloat32(p, true); p += 4; }
          else if (st === 2) { cls.props[lc(k[0])] = dv.getInt32(p, true); p += 4; }
          else if (st === 6) { cls.props[lc(k[0])] = Number(dv.getBigInt64 ? dv.getBigInt64(p, true) : 0); p += 8; }
          else throw new Error("bad value type " + st); }
        else if (t === 2) { var an = asciiz(b, p); p = an[1]; var a = arr(p); cls.props[lc(an[0])] = a[0]; p = a[1]; }
        else if (t === 5) { p += 4; var an2 = asciiz(b, p); p = an2[1]; var a2 = arr(p); cls.props[lc(an2[0])] = a2[0]; p = a2[1]; }
        else if (t === 3 || t === 4) { var ex = asciiz(b, p); p = ex[1]; cls.classes.push({ name: ex[0], parent: "", props: {}, classes: [], external: true }); }
        else throw new Error("bad entry type " + t);
      }
      return cls;
    }
    return body(16, "");
  }

  // ---------------- config.cpp (text) ----------------
  function readCpp(text) {
    // drop comments and preprocessor lines
    text = String(text).replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ").replace(/^\s*#[^\n]*(\\\r?\n[^\n]*)*/gm, " ");
    var toks = [], re = /"((?:[^"]|"")*)"|([A-Za-z_][A-Za-z0-9_]*)|(-?\d*\.?\d+(?:[eE][-+]?\d+)?)|(\+=|[{}\[\];:=,])/g, m;
    while ((m = re.exec(text))) {
      if (m[1] !== undefined) toks.push({ s: m[1].replace(/""/g, '"') });
      else if (m[2] !== undefined) toks.push({ w: m[2] });
      else if (m[3] !== undefined) toks.push({ n: parseFloat(m[3]) });
      else toks.push({ p: m[4] });
    }
    var i = 0;
    function isP(c) { return toks[i] && toks[i].p === c; }
    function val() {
      var t = toks[i];
      if (isP("{")) { i++; var out = []; while (i < toks.length && !isP("}")) { if (isP(",")) { i++; continue; } out.push(val()); } i++; return out; }
      i++;
      if (t.s !== undefined) return t.s; if (t.n !== undefined) return t.n; return t.w;
    }
    function block(name, parent) {
      var cls = { name: name, parent: parent || "", props: {}, classes: [] };
      while (i < toks.length && !isP("}")) {
        var t = toks[i];
        if (t.w === "class") {
          i++; var nm = toks[i++].w, par = "";
          if (isP(":")) { i++; par = toks[i++].w; }
          if (isP("{")) { i++; var c = block(nm, par); i++; cls.classes.push(c); }
          else cls.classes.push({ name: nm, parent: par, props: {}, classes: [], external: true });
          if (isP(";")) i++;
          continue;
        }
        if (t.w === "delete") { i += 2; if (isP(";")) i++; continue; }
        if (t.w !== undefined) {
          i++; var key = t.w; var isArr = false;
          if (isP("[")) { i += 2; isArr = true; }
          if (isP("=") || isP("+=")) { i++; var v = val(); cls.props[lc(key)] = isArr && !Array.isArray(v) ? [v] : v; }
          // values without quotes (e.g. displayName = $STR_x;) can span words: skip to ;
          while (i < toks.length && !isP(";") && !isP("}")) i++;
          if (isP(";")) i++;
          continue;
        }
        i++;
      }
      return cls;
    }
    return block("", "");
  }

  // ---------------- class tree ----------------
  // Merge all configs; keep every class under CfgVehicles / CfgWeapons / CfgMagazines with its parent and props.
  var ROOTS = { cfgvehicles: "CfgVehicles", cfgweapons: "CfgWeapons", cfgmagazines: "CfgMagazines" };
  function collect(tree, out, patches) {
    (tree.classes || []).forEach(function (c) {
      if (lc(c.name) === "cfgpatches") { c.classes.forEach(function (p) { patches.push(p.name); }); return; }
      var r = ROOTS[lc(c.name)];
      if (!r) return;
      c.classes.forEach(function (k) {
        var key = lc(k.name), have = out[key];
        if (k.external) { if (!have) out[key] = { name: k.name, parent: "", props: {}, root: r, external: true }; return; }
        out[key] = { name: k.name, parent: k.parent, props: k.props, root: r, external: false };
      });
    });
  }
  function readMod(files) {
    // files: [{ name, data(Uint8Array) or text }]
    var classes = {}, patches = [], found = [], problems = [], strings = {};
    files.forEach(function (f) {
      try {
        if (/\.pbo$/i.test(f.name)) {
          var pbo = readPbo(f.data);
          pbo.files.forEach(function (e) {
            if (/(^|\/)config\.bin$/i.test(e.name)) { collect(readRap(e.data), classes, patches); found.push(f.name + " > " + e.name); }
            else if (/(^|\/)config\.cpp$/i.test(e.name)) { collect(readCpp(new TextDecoder("utf-8").decode(e.data)), classes, patches); found.push(f.name + " > " + e.name); }
            else if (/stringtable\.csv$/i.test(e.name)) readStrings(new TextDecoder("utf-8").decode(e.data), strings);
          });
        } else if (/\.bin$/i.test(f.name)) { collect(readRap(f.data), classes, patches); found.push(f.name); }
        else if (/stringtable\.csv$/i.test(f.name)) readStrings(f.text, strings);
        else { collect(readCpp(f.text), classes, patches); found.push(f.name); }
      } catch (e) { problems.push(f.name + ": " + e.message); }
    });
    return { classes: classes, patches: patches, found: found, problems: problems, strings: strings };
  }
  function readStrings(text, out) {
    String(text).split(/\r?\n/).forEach(function (line, n) {
      if (!n) return;
      var m = /^"([^"]+)","((?:[^"]|"")*)"/.exec(line); if (m) out[lc(m[1])] = m[2].replace(/""/g, '"');
    });
  }
  // value of a property, looking up the parent chain inside the mod
  function prop(mod, key, name) {
    var seen = 0, c = mod.classes[lc(key)];
    while (c && seen++ < 40) { if (name in c.props) return c.props[name]; c = mod.classes[lc(c.parent)]; }
    return undefined;
  }
  // parent chain: mod classes first, then the first class that isn't in the mod (a vanilla or other-mod class)
  function chain(mod, key) {
    var out = [], c = mod.classes[lc(key)], n = 0;
    while (c && n++ < 40) { out.push(c.name); if (!c.parent) break; var nx = mod.classes[lc(c.parent)]; if (!nx || nx.external) { out.push(c.parent); break; } c = nx; }
    return out;
  }

  // What kind of item it is, from its root and its parents' names
  function kindOf(mod, key) {
    var c = mod.classes[lc(key)], ch = chain(mod, key).map(lc).join(" ");
    if (c.root === "CfgMagazines") return /ammo|round|bullet|cartridge/.test(ch) && !/mag_/.test(ch) && !/magazine_base/.test(ch) ? "Ammo" : "Magazines";
    if (c.root === "CfgWeapons") return /pistol|deagle|1911|fnx|glock|cz75|makarov/.test(ch) ? "Guns" : /optic|suppressor|bttstck|hndgrd|compensator|light|bayonet/.test(ch) ? "Weapon Attachments" : "Guns";
    if (/carscript|car_|offroad|sedan|hatchback|truck|helicopter|heli|boat|expansionvehicle/.test(ch)) return "Vehicles";
    // weapon attachments (optics, suppressors, stocks, handguards, grips, bipods, lasers) live in CfgVehicles:
    // spot them by what they change on a gun, or by their family name, before the clothing check
    var sim = String(prop(mod, key, "simulation") || "").toLowerCase();
    var mods = ["recoilmodifier", "swaymodifier", "dispersionmodifier", "noiseshootmodifier"].some(function (p) { return prop(mod, key, p) !== undefined; });
    if (!/binocular|rangefinder/.test(ch) && (sim === "itemoptics" || /itemoptics|itemsuppressor|suppressor_base|suppressorbase|optic|suppress|silenc|muzzle|bttstck|buttstock|hndgrd|handguard|bipod|foregrip|_grip|laser|peq|anpeq|choke|compensator|_mount|scopemount|mount_base/.test(ch) || (mods && prop(mod, key, "inventoryslot") !== undefined))) return "Weapon Attachments";
    if (/clothing|_base$|top_base|pants_base|shoes_base|gloves_base|helmet|vest|backpack|bag|mask|glasses|hat|cap|jacket|shirt|hoodie|boots/.test(ch) && !/inventory_base$/.test(ch.split(" ").pop())) return "Clothing And Armour";
    if (/edible|food|drink|can_|bottle|fruit|meat/.test(ch)) return "Food And Drink";
    return "Tools Medical And Other";
  }

  // Items players can have: scope 2, not hidden.
  function items(mod) {
    var out = [];
    Object.keys(mod.classes).forEach(function (k) {
      var c = mod.classes[k]; if (c.external) return;
      if (+prop(mod, k, "scope") !== 2) return;
      var dn = prop(mod, k, "displayname") || c.name;
      if (/^\$str_/i.test(dn)) dn = mod.strings[lc(dn.slice(1))] || mod.strings[lc(dn)] || c.name;
      var tex = prop(mod, k, "hiddenselectionstextures");
      out.push({ cls: c.name, name: String(dn), root: c.root, chain: chain(mod, k), kind: kindOf(mod, k),
        weight: prop(mod, k, "weight"), size: prop(mod, k, "itemsize"), cargo: cargoSlots(prop(mod, k, "itemscargosize")),
        textures: Array.isArray(tex) ? tex.join("|") : "", own: Object.keys(c.props) });
    });
    out.sort(function (a, b) { return a.cls.localeCompare(b.cls); });
    return out;
  }
  function cargoSlots(v) { return Array.isArray(v) && v.length === 2 ? (+v[0]) * (+v[1]) : 0; }

  // ---------------- server side: types, market, donors ----------------
  // types.xml blocks by classname, kept as text so the copy matches the server's own layout
  function typesIndex(files) {
    var idx = {};
    files.forEach(function (f) {
      if (!/types/i.test(f.path) || /spawnable|random|events|limits/i.test(f.path) || !/<types>/i.test(f.text)) return;
      var re = /([ \t]*)<type\s+name\s*=\s*"([^"]+)"[\s\S]*?<\/type>/g, m;
      while ((m = re.exec(f.text))) if (!idx[lc(m[2])]) idx[lc(m[2])] = { text: m[0], file: f.path, indent: m[1] };
    });
    return idx;
  }
  // Compact copy of every types entry, small enough to remember in the browser:
  // name -> [nominal, lifetime, restock, min, quantmin, quantmax, cost, flags, category, usages, values, tags]
  function compactTypes(files) {
    var out = {}, idx = typesIndex(files);
    Object.keys(idx).forEach(function (k) {
      var t = idx[k].text, n = /name\s*=\s*"([^"]+)"/.exec(t)[1];
      var num = function (tag) { var v = typesNumber(t, tag); return v === null ? -9 : v; };
      var fl = /<flags\s+([^/>]*)\/?>/.exec(t), cat = /<category\s+name\s*=\s*"([^"]+)"/.exec(t);
      var all = function (tag) { var re = new RegExp("<" + tag + "\\s+name\\s*=\\s*\"([^\"]+)\"", "g"), m, a = []; while ((m = re.exec(t))) a.push(m[1]); return a; };
      out[n] = [num("nominal"), num("lifetime"), num("restock"), num("min"), num("quantmin"), num("quantmax"), num("cost"), fl ? fl[1].trim() : "", cat ? cat[1] : "", all("usage"), all("value"), all("tag")];
    });
    return out;
  }
  function blockFromCompact(name, a) {
    var L = ['  <type name="' + name + '">'], tags = ["nominal", "lifetime", "restock", "min", "quantmin", "quantmax", "cost"];
    tags.forEach(function (tg, i) { if (a[i] !== -9) L.push("    <" + tg + ">" + a[i] + "</" + tg + ">"); });
    if (a[7]) L.push("    <flags " + a[7] + "/>");
    if (a[8]) L.push('    <category name="' + a[8] + '"/>');
    (a[11] || []).forEach(function (v) { L.push('    <tag name="' + v + '"/>'); });
    (a[9] || []).forEach(function (v) { L.push('    <usage name="' + v + '"/>'); });
    (a[10] || []).forEach(function (v) { L.push('    <value name="' + v + '"/>'); });
    L.push("  </type>");
    return L.join("\n");
  }
  function typesIndexFromCompact(store) {
    var idx = {};
    Object.keys(store || {}).forEach(function (n) { idx[lc(n)] = { text: blockFromCompact(n, store[n]), file: "", indent: "  " }; });
    return idx;
  }
  function typesNumber(block, tag) { var m = new RegExp("<" + tag + ">\\s*(-?\\d+)\\s*</" + tag + ">").exec(block); return m ? +m[1] : null; }
  function typesSetNumber(block, tag, v) { return block.replace(new RegExp("(<" + tag + ">\\s*)-?\\d+(\\s*</" + tag + ">)"), "$1" + v + "$2"); }

  // Market price of every class (variants share their item's price)
  function marketIndex(state) {
    var idx = {};
    state.marketOrder.forEach(function (k) {
      var m = state.market[k];
      m.obj.Items.forEach(function (it) {
        var rec = { cls: it.ClassName, file: k, fileName: m.name, display: m.obj.DisplayName, min: +it.MinPriceThreshold, max: +it.MaxPriceThreshold, sell: it.SellPricePercent, item: it };
        if (!idx[lc(it.ClassName)]) idx[lc(it.ClassName)] = rec;
        (it.Variants || []).forEach(function (v) { if (!idx[lc(v)]) idx[lc(v)] = rec; });
      });
    });
    return idx;
  }

  // Donor files: DONOR_GEAR_<Name>.json. Each piece's price, keyed by the piece with the donor's name taken out.
  function donorIndex(state) {
    var names = [], pieces = {}, files = [];
    state.marketOrder.forEach(function (k) {
      var m = /^(?:db_)?(.+?)_s_donor_gear(\.json)?$/i.exec(state.market[k].name) || /^(?:db_)?(.+?)_donor_gear(\.json)?$/i.exec(state.market[k].name) || /^donor(?:_gear)?_(.+?)(\.json)?$/i.exec(state.market[k].name); if (!m) return;
      names.push(m[1]); files.push(k);
    });
    files.forEach(function (k, n) {
      var who = lc(names[n]);
      state.market[k].obj.Items.forEach(function (it) {
        var base = stripName(it.ClassName, who); if (!base) return;
        (pieces[base] = pieces[base] || []).push({ min: +it.MinPriceThreshold, max: +it.MaxPriceThreshold, sell: it.SellPricePercent, file: state.market[k].name, cls: it.ClassName });
      });
    });
    return { names: names, files: files, pieces: pieces };
  }
  function stripName(cls, who) {
    var c = lc(cls), w = lc(who), at = c.indexOf(w);
    if (!w || at < 0) return c;
    var s = c.slice(0, at) + c.slice(at + w.length);
    return s.replace(/__+/g, "_").replace(/^_|_$/g, "");
  }
  function mostCommon(list) {
    var c = {}, best = null;
    list.forEach(function (p) { var k = p.min + "|" + p.max + "|" + p.sell; c[k] = (c[k] || 0) + 1; if (!best || c[k] > c[best.k]) best = { k: k, p: p }; });
    return best ? { min: best.p.min, max: best.p.max, sell: best.p.sell, count: c[best.k], of: list.length, example: best.p } : null;
  }
  // donor price for a new piece: same piece in the other donor files
  function donorPrice(dix, cls, donorName) {
    var base = stripName(cls, donorName);
    var hits = dix.pieces[base];
    if (!hits) {
      // fall back: try with any known donor name taken out (for files named differently)
      dix.names.some(function (n) { var b2 = stripName(cls, n); if (dix.pieces[b2]) { hits = dix.pieces[b2]; return true; } return false; });
    }
    if (!hits) return null;
    var r = mostCommon(hits); r.all = hits; return r;
  }

  // Similar items already sold: parents first, then items of the same kind with the closest stats
  function similar(state, mi, stats, it, max, donorToo) {
    var out = [], seen = {};
    it.chain.slice(1).forEach(function (p, n) {
      var r = mi[lc(p)]; if (r && !seen[lc(r.cls)]) { seen[lc(r.cls)] = 1; out.push({ cls: r.cls, file: r.fileName, min: r.min, max: r.max, sell: r.sell, why: n === it.chain.length - 2 ? "the base item it's built on" : "its parent in the mod" }); }
    });
    // same family name (e.g. new "Mod_Hoodie_Camo" next to sold "Hoodie_Blue")
    var words = lc(it.cls).split(/_/).slice(1).filter(function (w) { return w.length >= 4; });
    var stem = lc(it.chain[it.chain.length - 1]).replace(/_?(colorbase|colourbase|base)$/, "");
    var cands = [];
    Object.keys(mi).forEach(function (k) {
      var r = mi[k]; if (seen[lc(r.cls)] || lc(r.cls) !== k) return;
      if (!donorToo && /donor/i.test(r.fileName)) return; // donor prices are their own thing
      var st = stats && stats[k], score = 0;
      if (st && st.cat === it.kind) score += 2;
      var toks = k.split(/[_\s]+/);
      words.forEach(function (w) { if (toks.some(function (t) { return t === w || (w.length >= 5 && t.indexOf(w) === 0); })) score += 2; });
      if (stem.length >= 3 && (k === stem || k.indexOf(stem + "_") === 0)) score += 6;
      if (it.cargo && st && +st.s["Cargo Slots"] > 0) score += 2 - Math.min(2, Math.abs(+st.s["Cargo Slots"] - it.cargo) / Math.max(1, it.cargo));
      if (score >= 3) cands.push({ r: r, score: score, st: st });
    });
    cands.sort(function (a, b) { return b.score - a.score; });
    cands.slice(0, (max || 8) - out.length).forEach(function (c) {
      out.push({ cls: c.r.cls, file: c.r.fileName, min: c.r.min, max: c.r.max, sell: c.r.sell, slots: c.st ? +c.st.s["Cargo Slots"] || 0 : 0, why: "similar" + (c.st && c.st.s["Cargo Slots"] ? " (" + c.st.s["Cargo Slots"] + " slots)" : "") });
    });
    return out.slice(0, max || 8);
  }

  // No similar item sold: estimate from what that kind of item usually costs on your server,
  // scaled by its storage (cargo slots) when it has any. Never 0.
  function estimate(mi, stats, it) {
    var same = [], perSlot = [], all = [];
    Object.keys(mi).forEach(function (k) {
      var r = mi[k]; if (lc(r.cls) !== k || !(r.min > 0) || /donor/i.test(r.fileName)) return;
      all.push(r.min);
      var st = stats && stats[k]; if (!st || st.cat !== it.kind) return;
      same.push(r.min);
      var sl = +st.s["Cargo Slots"] || 0; if (sl > 0) perSlot.push(r.min / sl);
    });
    var med = function (a) { a = a.slice().sort(function (x, y) { return x - y; }); return a.length ? a[Math.floor(a.length / 2)] : 0; };
    var nice = function (v) { if (v <= 0) return 100; var m = Math.pow(10, Math.floor(Math.log10(v)) - 1); return Math.max(100, Math.round(v / m) * m); };
    if (it.cargo > 0 && perSlot.length >= 5) {
      var p = nice(med(perSlot) * it.cargo);
      return { price: p, why: "Estimate: nothing similar is sold, so this uses your typical " + it.kind.toLowerCase() + " price per storage slot (" + Math.round(med(perSlot)) + " per slot) x its " + it.cargo + " slots. Check it." };
    }
    if (same.length) return { price: nice(med(same)), why: "Estimate: nothing similar is sold, so this is the typical price of " + it.kind.toLowerCase() + " on your server (middle of " + same.length + " items). Check it." };
    return { price: nice(med(all) || 1000), why: "Estimate: nothing similar is sold, so this is the typical price of any item on your server. Check it." };
  }

  // ---------------- plan ----------------
  /* opts: { modName, donor: "Name" or "", shareNominal: true, bunch: true }
     state: economy-engine state with market (+ stats); typesFiles: [{path, text}] */
  function plan(mod, state, typesFiles, opts) {
    opts = opts || {};
    var list = items(mod), ti = typesFiles && typesFiles.idx ? typesFiles.idx : typesIndex(typesFiles), mi = marketIndex(state), dix = donorIndex(state), stats = state.stats || {};
    // colour versions: an item whose parent is another item in this mod, and that only changes looks
    var LOOKS = /^(scope|displayname|descriptionshort|hiddenselectionstextures|hiddenselectionsmaterials|color|model|hiddenselections|visibilitymodifier)$/;
    var byLc = {}; list.forEach(function (x) { byLc[lc(x.cls)] = x; });
    list.forEach(function (x) {
      var par = byLc[lc(x.chain[1] || "")];
      x.variantOf = opts.bunch !== false && par && x.own.every(function (k) { return LOOKS.test(k); }) ? par.cls : "";
    });
    // a parent that is itself a variant points to the top one
    list.forEach(function (x) { var n = 0; while (x.variantOf && byLc[lc(x.variantOf)] && byLc[lc(x.variantOf)].variantOf && n++ < 10) x.variantOf = byLc[lc(x.variantOf)].variantOf; });
    var famSize = {}; list.forEach(function (x) { var top = x.variantOf || x.cls; famSize[lc(top)] = (famSize[lc(top)] || 0) + 1; });
    list.forEach(function (x) {
      // types template: first class in the chain that the server already has a types entry for
      var tpl = null, tplFrom = "";
      for (var i = 0; i < x.chain.length; i++) { var t = ti[lc(x.chain[i])]; if (t) { tpl = t; tplFrom = x.chain[i]; break; } }
      if (!tpl) {
        // base classes (Hoodie_ColorBase, AliceBag_ColorBase) have no types entry: use a sold colour of it (Hoodie_Blue)
        var stem = lc(x.chain[x.chain.length - 1]).replace(/_?(colorbase|colourbase|base)$/, "");
        if (stem.length >= 3) { var hit = Object.keys(ti).filter(function (k) { return k.indexOf(stem + "_") === 0 || k === stem; }).sort()[0]; if (hit) { tpl = ti[hit]; tplFrom = hit; } }
      }
      x.typesFrom = tpl ? (tplFrom && ti[lc(tplFrom)] ? ti[lc(tplFrom)].text.match(/name\s*=\s*"([^"]+)"/)[1] : tplFrom) : ""; x.typesTpl = tpl;
      var nom = tpl ? typesNumber(tpl.text, "nominal") : null, mn = tpl ? typesNumber(tpl.text, "min") : null;
      var fam = famSize[lc(x.variantOf || x.cls)] || 1;
      if (opts.shareNominal !== false && fam > 1 && nom !== null) { nom = Math.max(nom > 0 ? 1 : 0, Math.round(nom / fam)); mn = Math.min(mn, Math.max(0, Math.round(mn / fam))); }
      if (opts.donor) { nom = 0; mn = 0; } // donor gear never spawns as loot
      x.nominal = nom === null ? 0 : nom; x.min = mn === null ? 0 : mn;
      x.already = !!ti[lc(x.cls)]; x.inMarket = mi[lc(x.cls)] ? mi[lc(x.cls)].fileName : "";
      // price
      x.similar = similar(state, mi, stats, x, 8, !!opts.donor);
      var dp = opts.donor ? donorPrice(dix, x.cls, opts.donor) : null;
      if (!dp && !opts.donor) {
        // looks like a donor piece (same piece as in the donor files, with a new name on the end)?
        var last = x.cls.split("_").pop(), dp2 = last.length >= 3 ? donorPrice(dix, x.cls, last) : null;
        if (dp2 && dix.pieces[stripName(x.cls, last)]) { dp = dp2; x.donorGuess = last; x.nominal = 0; x.min = 0; }
      }
      if (dp && !opts.donor) x.similar = similar(state, mi, stats, x, 8, true);
      if (dp) {
        // loot settings (tiers, usage, lifetime) copied from the same piece in another donor's types
        var tsrc = [dp.example].concat(dp.all || []).filter(function (h) { return ti[lc(h.cls)]; })[0];
        if (tsrc) { x.typesTpl = ti[lc(tsrc.cls)]; x.typesFrom = tsrc.cls; }
        x.nominal = 0; x.min = 0;
      }
      x.isDonor = !!dp;
      if (dp) { x.price = [dp.min, dp.max]; x.sell = dp.sell; x.priceWhy = "Donor setup: the same piece costs " + dp.min + (dp.max !== dp.min ? "-" + dp.max : "") + " in " + dp.count + " of " + dp.of + " donor files (e.g. " + dp.example.cls + ")"; }
      else if (x.similar.length) {
        var s0 = x.similar[0]; x.price = [s0.min, s0.max]; x.sell = s0.sell; x.priceWhy = "Same as " + s0.cls + " (" + s0.why + ")";
        // more or fewer storage slots than the item it's matched to: scale the price (capped 0.6x to 1.6x)
        if (x.cargo > 0 && s0.slots > 0 && x.cargo !== s0.slots) {
          var k = Math.max(0.6, Math.min(1.6, x.cargo / s0.slots)), rd = function (v) { return Math.max(100, Math.round(v * k / 100) * 100); };
          x.price = [rd(s0.min), rd(s0.max)];
          x.priceWhy = "Based on " + s0.cls + " (" + s0.min + ", " + s0.slots + " slots), scaled for this item's " + x.cargo + " slots";
        }
      }
      else { var est = estimate(mi, stats, x); x.price = [est.price, est.price]; x.sell = -1; x.priceWhy = est.why; x.estimated = true; }
      if (x.donorGuess) x.priceWhy += ". Looks like donor gear for " + x.donorGuess + ", so it won't spawn as loot";
      x.pick = !x.already && !x.inMarket && x.kind !== "Vehicles" || (opts.donor && !x.inMarket);
    });
    // colour versions share their main item's price (Expansion uses the main item's price for its variants)
    list.forEach(function (x) { if (x.variantOf && byLc[lc(x.variantOf)]) { var mn2 = byLc[lc(x.variantOf)]; x.price = mn2.price.slice(); x.sell = mn2.sell; x.priceWhy = "Colour version of " + mn2.cls + ": uses its price"; } });
    // most pieces look like gear for the same donor: say who, so the page can switch to donor mode
    var guess = {}; list.forEach(function (x) { if (x.donorGuess) guess[x.donorGuess] = (guess[x.donorGuess] || 0) + 1; });
    var autoDonor = Object.keys(guess).sort(function (a, b) { return guess[b] - guess[a]; })[0] || "";
    if (autoDonor && guess[autoDonor] * 2 < list.length) autoDonor = "";
    return { autoDonor: autoDonor, items: list, donors: dix.names, typesCount: Object.keys(ti).length, marketCount: Object.keys(mi).length };
  }

  // ---------------- output ----------------
  function typesXml(list, opts) {
    var lines = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', "<types>"];
    list.forEach(function (x) {
      var block;
      if (x.typesTpl) {
        block = x.typesTpl.text.replace(/(<type\s+name\s*=\s*")[^"]+(")/, "$1" + x.cls + "$2");
        block = typesSetNumber(typesSetNumber(block, "nominal", x.nominal), "min", x.min);
      } else {
        block = ['    <type name="' + x.cls + '">', "        <nominal>" + x.nominal + "</nominal>", "        <lifetime>14400</lifetime>", "        <restock>0</restock>", "        <min>" + x.min + "</min>",
          "        <quantmin>-1</quantmin>", "        <quantmax>-1</quantmax>", "        <cost>100</cost>",
          '        <flags count_in_cargo="0" count_in_hoarder="0" count_in_map="1" count_in_player="0" crafted="0" deloot="0"/>', "    </type>"].join("\n");
      }
      lines.push(block);
    });
    lines.push("</types>");
    return lines.join("\n") + "\n";
  }
  function marketJson(list, opts, sample) {
    var main = list.filter(function (x) { return !x.variantOf || !list.some(function (y) { return lc(y.cls) === lc(x.variantOf); }); });
    if (sample && !(sample.obj && sample.obj.m_Version)) sample = null;
    var head = sample ? JSON.parse(JSON.stringify(sample.obj)) : { m_Version: 12, DisplayName: "", Icon: "Deliver", Color: "FBFCFEFF", IsExchange: 0, InitStockPercent: 75, Items: [] };
    head.DisplayName = opts.displayName || opts.modName;
    head.Items = main.map(function (x) {
      return { ClassName: x.cls, MaxPriceThreshold: Math.max(x.price[0], x.price[1]), MinPriceThreshold: Math.min(x.price[0], x.price[1]), SellPricePercent: x.sell === undefined ? -1 : x.sell,
        MaxStockThreshold: 1, MinStockThreshold: 1, QuantityPercent: -1, SpawnAttachments: [],
        Variants: list.filter(function (y) { return lc(y.variantOf) === lc(x.cls); }).map(function (y) { return y.cls; }) };
    });
    var unit = sample && typeof sample.indent === "number" ? sample.indent : 4;
    var t = JSON.stringify(head, null, unit);
    return sample && sample.eol === "\r\n" ? t.replace(/\n/g, "\r\n") : t;
  }

  var api = { marketIndex: marketIndex, similar: similar, estimate: estimate, compactTypes: compactTypes, typesIndexFromCompact: typesIndexFromCompact, readPbo: readPbo, readRap: readRap, readCpp: readCpp, readMod: readMod, items: items, plan: plan, typesXml: typesXml, marketJson: marketJson, donorIndex: donorIndex, donorPrice: donorPrice, typesIndex: typesIndex, stripName: stripName };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.BrazzMaker = api;
})(this);
