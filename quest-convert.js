// BRAZZ & BLOOD - Expansion quest converter
// Turns the Expansion "Quests" folder (Quests/, Objectives/, NPCs/) into one small quests.json
// that the website reads. Used by update-quests.html in the browser (and can run in Node).
// files: { "Quests/Quests/QUEST_5.json": "<text>", ... }  (any path, only the folder names matter)
(function (root) {
  "use strict";

  // Where each quest giver stands (by NPC name). Unknown names just show the name.
  var PLACES = {
    "peter": "Main Trader",
    "quest board": "Main Trader",
    "steve": "Race track (Bayville)",
    "hunter joe": "Hunting Trader",
    "the vending machine guy": "Drug Trader",
    "cliff mccool": "Airdrop respawn plane"
  };
  var OBJ = { 2: "kill", 3: "travel", 4: "collect", 5: "deliver", 6: "treasure", 7: "patrol", 8: "camp", 9: "escort", 10: "action", 11: "craft" };
  var MONEY = /^ExpansionBanknote/i;

  function parse(text, path, errors) {
    try { return JSON.parse(String(text).replace(/^﻿/, "")); }
    catch (e) { errors.push(path + ": " + e.message); return null; }
  }
  function clean(s) {
    s = String(s || "").replace(/%1/g, "survivor").replace(/\r/g, "").trim();
    return /^placeholder$/i.test(s) ? "" : s;
  }
  function targetKind(classes) {
    var c = (classes || []).join(" ");
    if (/eAI_/i.test(c)) return "AI";
    if (/Zmb[MF]_/i.test(c)) return "Infected";
    if (/Animal_/i.test(c)) return "Animals";
    return "";
  }
  function sumItems(list) {
    var order = [], by = {};
    (list || []).forEach(function (r) {
      var k = String(r.ClassName || r.Name || "").trim(); if (!k) return;
      var key = k.toLowerCase();
      if (!by[key]) { by[key] = { c: k, n: 0, ch: 1 }; order.push(key); }
      by[key].n += Number(r.Amount) || 1;
      if (r.Chance !== undefined && Number(r.Chance) < 1) by[key].ch = Number(r.Chance);
    });
    return order.map(function (k) { var o = by[k]; var a = [o.c, o.n]; if (o.ch < 1) a.push(o.ch); return a; });
  }

  function convert(files) {
    var errors = [], quests = [], objectives = {}, npcs = {};
    Object.keys(files).forEach(function (path) {
      var p = path.replace(/\\/g, "/");
      if (!/\.json$/i.test(p)) return;
      var j = parse(files[path], p, errors); if (!j || typeof j !== "object") return;
      // Recognise each file by what is inside it, not by its folder
      if (Array.isArray(j.Objectives) && j.ID !== undefined) quests.push(j);
      else if (j.ObjectiveType !== undefined && j.ID !== undefined) objectives[j.ObjectiveType + ":" + j.ID] = j;
      else if (j.NPCName !== undefined && j.ID !== undefined) npcs[j.ID] = j;
    });

    var npcOut = {};
    Object.keys(npcs).forEach(function (id) {
      var n = npcs[id], name = clean(n.NPCName) || ("NPC " + id);
      npcOut[id] = { name: name, at: PLACES[name.toLowerCase()] || "", board: n.NPCType === 1 };
      if (n.Position && n.Position.length >= 3) npcOut[id].p = [Math.round(n.Position[0]), Math.round(n.Position[2])];
    });

    var skipped = [], out = [];
    quests.sort(function (a, b) { return a.ID - b.ID; }).forEach(function (q) {
      if (!q.Active) { skipped.push(q.ID + " " + clean(q.Title)); return; }
      var d = (q.Descriptions || []).map(clean);
      var objs = (q.Objectives || []).map(function (ref) {
        var o = objectives[ref.ObjectiveType + ":" + ref.ID];
        var t = OBJ[ref.ObjectiveType] || "other";
        if (!o) { errors.push("Quest " + q.ID + ": objective " + t + " #" + ref.ID + " not found"); return { t: t, x: "" }; }
        var r = { t: t, x: clean(o.ObjectiveText) };
        if (o.Collections && o.Collections.length) r.items = sumItems(o.Collections);
        if (t === "kill") {
          r.n = Number(o.Amount) || 1;
          r.k = targetKind(o.ClassNames);
          if (o.AllowedWeapons && o.AllowedWeapons.length) r.w = o.AllowedWeapons.slice();
          if (o.AllowedDamageZones && o.AllowedDamageZones.length) r.z = o.AllowedDamageZones.slice();
        }
        if (t === "craft" && o.ItemNames) r.items = o.ItemNames.map(function (c) { return [c, Number(o.ExecutionAmount) || 1]; });
        if (o.MarkerName && t !== "deliver") r.m = clean(o.MarkerName);
        // Map position (X, Y on the map) for places players have to go to
        var pos = null;
        if ((t === "travel" || t === "escort") && o.Position) pos = o.Position;
        else if (t === "camp" && o.AISpawns && o.AISpawns[0] && o.AISpawns[0].Waypoints) pos = o.AISpawns[0].Waypoints[0];
        else if (t === "patrol" && o.AISpawn && o.AISpawn.Waypoints) pos = o.AISpawn.Waypoints[0];
        if (pos && pos.length >= 3 && (pos[0] || pos[2])) r.p = [Math.round(pos[0]), Math.round(pos[2])];
        if (t === "escort" && o.NPCName) r.who = clean(o.NPCName);
        if (o.TimeLimit > 0) r.time = Math.round(o.TimeLimit / 60);
        if (t === "patrol" || t === "camp") r.x = r.x || "Kill all the bandits at the marked location";
        return r;
      });
      var money = 0, chips = {}, items = [];
      sumItems(q.Rewards).forEach(function (r) {
        if (MONEY.test(r[0])) money += r[1];
        else items.push(r);
      });
      var giver = (q.QuestGiverIDs || [])[0], turnin = (q.QuestTurnInIDs || [])[0];
      var Q = {
        id: q.ID,
        title: clean(q.Title),
        giver: giver !== undefined ? giver : null,
        turnin: turnin !== undefined ? turnin : null,
        story: d[0] || "",
        task: d[1] || "",
        done: d[2] || "",
        obj: objs,
        money: money,
        rewards: items
      };
      if (q.Repeatable) Q.repeat = q.IsDailyQuest ? "daily" : q.IsWeeklyQuest ? "weekly" : "yes";
      if (q.IsGroupQuest) Q.group = 1;
      if (q.IsAchievement) Q.achievement = 1;
      if (q.CancelQuestOnPlayerDeath) Q.dieFail = 1;
      if (q.NeedToSelectReward) Q.pick = 1;
      if (q.RandomReward) Q.random = 1;
      if (q.ReputationReward > 0) Q.rep = q.ReputationReward;
      if (q.PreQuestIDs && q.PreQuestIDs.length) Q.pre = q.PreQuestIDs.slice();
      if (q.FollowUpQuest > 0) Q.next = q.FollowUpQuest;
      out.push(Q);
    });

    // Quest givers that have no NPC file
    out.forEach(function (q) {
      [["giver", q.giver], ["hand-in", q.turnin]].forEach(function (g) {
        if (g[1] !== null && g[1] !== undefined && !npcOut[g[1]]) errors.push("Quest " + q.id + " (" + q.title + "): " + g[0] + " NPC " + g[1] + " has no NPC file, so nobody hands it out in game");
      });
    });
    // Quests that are only unlocked by another quest also count as "after" that quest
    var ids = {}; out.forEach(function (q) { ids[q.id] = q; });
    out.forEach(function (q) {
      if (q.next && ids[q.next]) { var n = ids[q.next]; n.pre = n.pre || []; if (n.pre.indexOf(q.id) < 0) n.pre.push(q.id); }
      if (q.pre) q.pre = q.pre.filter(function (p) { if (!ids[p]) { errors.push("Quest " + q.id + " needs quest " + p + ", which is off or missing"); } return true; });
    });

    return {
      data: { generated: Math.floor(Date.now() / 1000), npcs: npcOut, quests: out },
      report: { quests: out.length, skipped: skipped, npcs: Object.keys(npcOut).length, objectives: Object.keys(objectives).length, errors: errors }
    };
  }

  root.BrazzQuestConvert = convert;
  if (typeof module !== "undefined") module.exports = convert;
})(typeof window !== "undefined" ? window : globalThis);
