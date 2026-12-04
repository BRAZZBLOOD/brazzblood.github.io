// BRAZZ & BLOOD server builder engine.
// Reads a mission folder (and profiles), works out which map it's set up for, and can move
// the loot setup (types) to another map: tiers squeezed to the new map's tiers, places that
// don't exist there swapped or turned off, custom categories and user groups carried over.
// Runs in the browser (window.BrazzBuild) and in node (require).
(function (root) {
  "use strict";
  var lc = function (s) { return String(s || "").toLowerCase(); };
  var baseName = function (p) { return String(p).replace(/\\/g, "/").split("/").pop(); };

  // ---------- reading the limits files ----------
  function parseLimits(t) {
    var g = function (k) { var out = [], re = new RegExp("<" + k + "\\s+name=\"([^\"]+)\"", "g"), m; while ((m = re.exec(t))) out.push(m[1]); return out; };
    return { tiers: g("value"), usages: g("usage"), categories: g("category"), tags: g("tag") };
  }
  function parseUser(t) {
    var o = { usage: {}, value: {} };
    [["usage", "usageflags"], ["value", "valueflags"]].forEach(function (k) {
      var m = new RegExp("<" + k[1] + ">([\\s\\S]*?)</" + k[1] + ">").exec(t || ""); if (!m) return;
      var re = /<user\s+name="([^"]+)"\s*>([\s\S]*?)<\/user>/g, u;
      while ((u = re.exec(m[1]))) { var mem = [], r2 = new RegExp("<" + k[0] + "\\s+name=\"([^\"]+)\"", "g"), x; while ((x = r2.exec(u[2]))) mem.push(x[1]); o[k[0]][u[1]] = mem; }
    });
    return o;
  }
  function parseCore(t) {
    // cfgeconomycore.xml: which extra folders and types files the server loads
    var out = [], re = /<ce\s+folder="([^"]+)"\s*>([\s\S]*?)<\/ce>/g, m;
    while ((m = re.exec(t || ""))) { var f = /<file\s+name="([^"]+)"\s+type="([^"]+)"/g, x; while ((x = f.exec(m[2]))) out.push({ folder: m[1], file: x[1], type: lc(x[2]) }); }
    return out;
  }

  // ---------- which map is this? ----------
  function detectMap(mission, MAPS) {
    // mission: { limits, user, initc, name }
    var name = lc(mission.name || "");
    for (var k in MAPS) if (MAPS[k].mission && name.indexOf(lc(MAPS[k].mission)) >= 0) return { key: k, why: "the mission folder is named " + String(mission.name).replace(/\/$/, "") };
    var init = lc(mission.initc || "");
    var hints = { chernarus: /chernarus/, livonia: /enoch|livonia/, sakhal: /sakhal/, nasdara: /nasdara/, deerisle: /deerisle|deer_isle|deer isle/ };
    for (k in hints) if (hints[k].test(init) || hints[k].test(name)) return { key: k, why: "init.c or the folder name mentions " + k };
    var L = mission.limits;
    if (L && L.usages.some(function (u) { return /^(fortknox|templemjhead|crypt)$/i.test(u); })) return { key: "deerisle", why: "it has Deer Isle places (Fort Knox, the temples, the crypt)" };
    if (L && L.tiers.filter(function (t) { return /^tier\d+$/i.test(t); }).length === 3) return { key: "livonia", why: "it has 3 tiers, like Livonia" };
    return { key: "", why: "couldn't tell from the files" };
  }

  // ---------- planning the move ----------
  function tierNum(t) { var m = /^tier(\d+)$/i.exec(t); return m ? +m[1] : null; }
  // Spread evenly: with 9 tiers going to 4, tiers 1-2 become 1, 3-4 become 2, 5-6 become 3, 7-9 become 4.
  function tierPlan(src, dst) {
    var s = src.map(tierNum).filter(function (n) { return n !== null; }).sort(function (a, b) { return a - b; });
    var d = dst.map(tierNum).filter(function (n) { return n !== null; }).sort(function (a, b) { return a - b; });
    var N = s.length ? s[s.length - 1] : 0, M = d.length ? d[d.length - 1] : 0, plan = {};
    s.forEach(function (n) { plan["Tier" + n] = "Tier" + Math.max(1, Math.min(M, Math.ceil(n * M / N))); });
    return plan;
  }
  // Places that only exist on some maps, and the nearest match elsewhere. "" = no match: drop it.
  var NEAREST = {
    fortknox: "Military", crypt: "Historical", temple: "Historical", templemjhandle: "", templemjhead: "",
    mine: "Industrial", underground: "Military", plantsa: "Farm", plantsb: "Farm", plantsc: "Farm",
    militaryeast: "Military", militarywest: "Military", smk: "", staff: "", special: ""
  };
  function usagePlan(src, dst) {
    var has = {}; dst.forEach(function (u) { has[lc(u)] = u; });
    var plan = {};
    src.forEach(function (u) {
      if (has[lc(u)]) { plan[u] = has[lc(u)]; return; }
      var n = NEAREST[lc(u)];
      plan[u] = n !== undefined && (n === "" || has[lc(n)]) ? (n ? has[lc(n)] : "") : "";
    });
    return plan;
  }

  // ---------- moving one types file ----------
  // Edits only the tier and place lines inside each <type>, so everything else stays exactly as it was.
  function moveTypes(text, plan, stats) {
    var tierMap = plan.tiers, useMap = plan.usages, out = [];
    var res = String(text).replace(/(<type\s+name="([^"]+)"\s*>)([\s\S]*?)(<\/type>)/g, function (all, open, name, body, close) {
      var had = { use: 0, val: 0 }, left = { use: 0, val: 0 }, changed = false, seen = {}, notes = [];
      var nb = body.replace(/([ \t]*)<value\s+name="([^"]+)"\s*\/>[ \t]*\r?\n?/g, function (line, ind, v) {
        had.val++;
        var to = tierMap[v] || tierMap["Tier" + tierNum(v)] || (lc(v) === "unique" ? "Unique" : null);
        if (!to) { changed = true; notes.push("tier " + v + " doesn't exist on the new map, removed"); return ""; }
        if (seen["v" + to]) { changed = true; return ""; }
        seen["v" + to] = 1; left.val++;
        if (to !== v) changed = true;
        return line.replace('"' + v + '"', '"' + to + '"');
      }).replace(/([ \t]*)<usage\s+name="([^"]+)"\s*\/>[ \t]*\r?\n?/g, function (line, ind, u) {
        had.use++;
        var to = useMap[u];
        if (to === undefined) to = u;
        if (!to) { changed = true; notes.push(u + " doesn't exist on the new map"); return ""; }
        if (seen["u" + to]) { changed = true; return ""; }
        seen["u" + to] = 1; left.use++;
        if (to !== u) { changed = true; notes.push(u + " -> " + to); }
        return line.replace('"' + u + '"', '"' + to + '"');
      });
      var users = /<(usage|value)\s+user="/.test(nb);
      // it had places, and none are left: it would never spawn on the new map, so turn it off
      if (had.use && !left.use && !users) {
        var nom = /<nominal>\s*(\d+)\s*<\/nominal>/.exec(nb);
        if (nom && +nom[1] > 0) { nb = nb.replace(/<nominal>\s*\d+\s*<\/nominal>/, "<nominal>0</nominal>").replace(/<min>\s*\d+\s*<\/min>/, "<min>0</min>"); notes.push("only spawned in places the new map doesn't have, so it's turned off (nominal 0)"); stats.off.push(name); }
      }
      if (changed) { stats.changed++; if (notes.length) stats.notes.push(name + ": " + notes.join("; ")); }
      stats.types++;
      return open + nb + close;
    });
    return res;
  }

  // ---------- new limits files for the target map ----------
  function mergedLimits(targetText, extraCats, extraTags) {
    var t = String(targetText);
    if (extraCats.length) t = t.replace(/(<categories>)/, "$1\n" + extraCats.map(function (c) { return "        <category name=\"" + c + "\"/>"; }).join("\n") + "\n        <!-- kept from your old setup -->");
    if (extraTags.length) t = t.replace(/(<tags>)/, "$1\n" + extraTags.map(function (c) { return "        <tag name=\"" + c + "\"/>"; }).join("\n"));
    return t;
  }
  function userXml(user) {
    var blk = function (kind) {
      return Object.keys(user[kind]).map(function (n) {
        return "        <user name=\"" + n + "\">\n" + user[kind][n].map(function (m) { return "            <" + kind + " name=\"" + m + "\" />"; }).join("\n") + "\n        </user>";
      }).join("\n");
    };
    return "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<user_lists>\n    <usageflags>\n" + blk("usage") + "\n    </usageflags>\n    <valueflags>\n" + blk("value") + "\n    </valueflags>\n</user_lists>\n";
  }

  // ---------- the whole move ----------
  // files: [{path, text}] from the old mission; target: { key, limits, user, limitsText, name }
  function planMove(files, target) {
    var byName = {}; files.forEach(function (f) { byName[lc(baseName(f.path))] = byName[lc(baseName(f.path))] || f; });
    var limF = byName["cfglimitsdefinition.xml"], userF = byName["cfglimitsdefinitionuser.xml"], coreF = byName["cfgeconomycore.xml"];
    var src = limF ? parseLimits(limF.text) : { tiers: [], usages: [], categories: [], tags: [] };
    var srcUser = parseUser(userF ? userF.text : "");
    // every place and tier the types actually use (some files use names the limits file doesn't list)
    var typeFiles = typesFiles(files, coreF);
    var usedU = {}, usedV = {};
    typeFiles.forEach(function (f) { var re = /<usage\s+name="([^"]+)"/g, m; while ((m = re.exec(f.text))) usedU[m[1]] = 1; re = /<value\s+name="([^"]+)"/g; while ((m = re.exec(f.text))) usedV[m[1]] = 1; });
    var allU = src.usages.concat(Object.keys(usedU).filter(function (u) { return src.usages.indexOf(u) < 0; }));
    var allV = src.tiers.concat(Object.keys(usedV).filter(function (v) { return src.tiers.indexOf(v) < 0; }));
    var tiers = tierPlan(allV, target.limits.tiers);
    var usages = usagePlan(allU, target.limits.usages);
    var extraCats = src.categories.filter(function (c) { return target.limits.categories.map(lc).indexOf(lc(c)) < 0; });
    var extraTags = src.tags.filter(function (c) { return target.limits.tags.map(lc).indexOf(lc(c)) < 0; });
    // user groups: the new map's own, plus yours with their members moved too
    var user = { usage: JSON.parse(JSON.stringify(target.user.usage || {})), value: JSON.parse(JSON.stringify(target.user.value || {})) };
    Object.keys(srcUser.usage).forEach(function (n) { if (user.usage[n]) return; var m = uniq(srcUser.usage[n].map(function (u) { return usages[u] === undefined ? u : usages[u]; }).filter(Boolean)); if (m.length) user.usage[n] = m; });
    Object.keys(srcUser.value).forEach(function (n) { if (user.value[n]) return; var m = uniq(srcUser.value[n].map(function (v) { return tiers[v] || v; })); if (m.length) user.value[n] = m; });
    return { src: src, srcUser: srcUser, tiers: tiers, usages: usages, extraCats: extraCats, extraTags: extraTags, user: user, typeFiles: typeFiles, wrongCase: Object.keys(usedV).filter(function (v) { return /^tier\d+$/.test(v); }) };
  }
  function uniq(a) { var s = {}; return a.filter(function (x) { if (s[x]) return false; s[x] = 1; return true; }); }
  function typesFiles(files, coreF) {
    var core = parseCore(coreF ? coreF.text : ""), want = {};
    core.forEach(function (c) { if (c.type === "types") want[lc(c.folder + "/" + c.file)] = 1; });
    return files.filter(function (f) {
      var p = lc(f.path.replace(/\\/g, "/"));
      if (/(^|\/)db\/types\.xml$/.test(p)) return true;
      var tail = p.split("/").slice(-2).join("/");
      return want[tail] || (!coreF && /types/.test(baseName(p)) && !/spawnable/.test(baseName(p)) && /<types[\s>]/i.test(f.text));
    });
  }
  function runMove(files, target, plan) {
    plan = plan || planMove(files, target);
    var stats = { types: 0, changed: 0, notes: [], off: [] }, out = [];
    plan.typeFiles.forEach(function (f) {
      var t = moveTypes(f.text, plan, stats);
      if (t !== f.text) out.push({ path: f.path, text: t });
    });
    out.push({ path: "cfglimitsdefinition.xml", text: mergedLimits(target.limitsText || "", plan.extraCats, plan.extraTags) });
    out.push({ path: "cfglimitsdefinitionuser.xml", text: userXml(plan.user) });
    return { files: out, stats: stats, plan: plan };
  }

  var api = { parseLimits: parseLimits, parseUser: parseUser, parseCore: parseCore, detectMap: detectMap, tierPlan: tierPlan, usagePlan: usagePlan, moveTypes: moveTypes, planMove: planMove, runMove: runMove, typesFiles: typesFiles, userXml: userXml, NEAREST: NEAREST };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.BrazzBuild = api;
})(this);
