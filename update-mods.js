// BRAZZ & BLOOD - mod update checker
// Run by GitHub Actions (.github/workflows/mod-updates.yml) every few hours.
// 1. Asks the DZSA Launcher which mods each server is running.
// 2. Asks Steam when each of those Workshop mods was last updated.
// 3. Writes mods.json, which the website reads.
// No keys or passwords needed. Node 18+ (built-in fetch).

const fs = require("fs");

// ---- Servers: name, IP and QUERY port (not the game port) ----
const SERVERS = [
  { key: "S1", label: "Server 1 (USA)", ip: "85.237.203.27", queryPort: 2492 },
  { key: "S2", label: "Server 2 (UK)", ip: "194.50.234.85", queryPort: 3059 },
];
const OUT = "mods.json";
const KEEP_CHANGES = 60; // how many entries to keep in the change log

function readOld() {
  try { return JSON.parse(fs.readFileSync(OUT, "utf8")); } catch (e) { return null; }
}

async function getJson(url, opts) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 25000);
  try {
    const r = await fetch(url, { ...opts, signal: ctrl.signal, headers: { "User-Agent": "BRAZZ-BLOOD-site (github.io)", ...(opts && opts.headers) } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

// DZSA Launcher: https://dayzsalauncher.com/api/v1/query/<ip>/<queryport>
async function serverMods(s) {
  const j = await getJson(`https://dayzsalauncher.com/api/v1/query/${s.ip}/${s.queryPort}`);
  const res = j && (j.result || j);
  const list = (res && (res.mods || res.Mods)) || [];
  const mods = list.map(m => ({
    id: String(m.steamWorkshopId || m.steamWorkshopID || m.workshopId || m.id || "").trim(),
    name: String(m.name || m.Name || "").trim(),
  })).filter(m => /^\d+$/.test(m.id));
  if (!mods.length) throw new Error("no mods in reply" + (j && j.error ? ": " + j.error : ""));
  return {
    mods,
    name: res.name || "",
    players: typeof res.players === "number" ? res.players : null,
    maxPlayers: typeof res.maxPlayers === "number" ? res.maxPlayers : null,
  };
}

// Steam: last update time for Workshop items (no key needed)
async function steamDetails(ids) {
  const out = {};
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const body = new URLSearchParams();
    body.set("itemcount", String(chunk.length));
    chunk.forEach((id, k) => body.set(`publishedfileids[${k}]`, id));
    const j = await getJson("https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/", {
      method: "POST", body, headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });
    for (const d of (j.response && j.response.publishedfiledetails) || []) {
      if (d.result !== 1) continue;
      out[String(d.publishedfileid)] = {
        title: d.title || "",
        updated: Number(d.time_updated) || null,
        created: Number(d.time_created) || null,
        size: Number(d.file_size) || null,
      };
    }
  }
  return out;
}

async function main() {
  const old = readOld();
  const oldMods = {};
  ((old && old.mods) || []).forEach(m => { oldMods[m.id] = m; });
  const now = Math.floor(Date.now() / 1000);

  // 1. Mod lists per server. If a server can't be reached, keep its last known list.
  const servers = {};
  const onServer = {}; // id -> Set of server keys
  const names = {};
  for (const s of SERVERS) {
    try {
      const r = await serverMods(s);
      servers[s.key] = { label: s.label, ok: true, checked: now, name: r.name, players: r.players, maxPlayers: r.maxPlayers, modCount: r.mods.length };
      r.mods.forEach(m => { (onServer[m.id] = onServer[m.id] || new Set()).add(s.key); if (m.name) names[m.id] = m.name; });
      console.log(`${s.key}: ${r.mods.length} mods`);
    } catch (e) {
      console.log(`${s.key}: could not read mod list (${e.message}) - keeping last known list`);
      const prev = old && old.servers && old.servers[s.key];
      servers[s.key] = { ...(prev || { label: s.label, modCount: 0 }), ok: false, lastError: e.message, failedAt: now };
      Object.values(oldMods).forEach(m => {
        if ((m.servers || []).includes(s.key)) (onServer[m.id] = onServer[m.id] || new Set()).add(s.key);
      });
    }
  }

  // Fallback: optional mod-ids.txt (one Workshop ID per line) if nothing at all could be read
  let ids = Object.keys(onServer);
  if (!ids.length && fs.existsSync("mod-ids.txt")) {
    ids = fs.readFileSync("mod-ids.txt", "utf8").split(/\s+/).filter(x => /^\d+$/.test(x));
    ids.forEach(id => { onServer[id] = new Set(SERVERS.map(s => s.key)); });
    console.log(`Using mod-ids.txt: ${ids.length} mods`);
  }
  if (!ids.length) {
    console.log("No mod list available. Nothing written.");
    process.exitCode = 1;
    return;
  }

  // 2. Steam update dates
  let steam = {};
  try { steam = await steamDetails(ids); console.log(`Steam details: ${Object.keys(steam).length}`); }
  catch (e) { console.log(`Steam lookup failed (${e.message}) - keeping old dates`); }

  // 3. Build list + change log
  const changes = ((old && old.changes) || []).slice();
  const mods = ids.map(id => {
    const st = steam[id] || {};
    const prev = oldMods[id] || {};
    const m = {
      id,
      name: names[id] || prev.name || st.title || id,
      title: st.title || prev.title || "",
      updated: st.updated || prev.updated || null,
      size: st.size || prev.size || null,
      servers: Array.from(onServer[id]).sort(),
    };
    if (old) {
      if (!oldMods[id]) changes.push({ t: now, type: "added", id, name: m.name, servers: m.servers });
      else if (m.updated && prev.updated && m.updated > prev.updated) changes.push({ t: m.updated, type: "updated", id, name: m.name, servers: m.servers });
    }
    return m;
  });
  if (old) {
    Object.values(oldMods).forEach(p => { if (!onServer[p.id]) changes.push({ t: now, type: "removed", id: p.id, name: p.name, servers: p.servers }); });
  }
  changes.sort((a, b) => b.t - a.t);
  mods.sort((a, b) => (b.updated || 0) - (a.updated || 0));

  const data = { generated: now, servers, mods, changes: changes.slice(0, KEEP_CHANGES) };

  // Only rewrite the file when something real changed (keeps the commit history clean)
  const strip = d => JSON.stringify({ ...d, generated: 0, servers: Object.fromEntries(Object.entries(d.servers || {}).map(([k, v]) => [k, { ...v, checked: 0, failedAt: 0, players: 0 }])) });
  if (old && strip(old) === strip(data)) { console.log("No changes."); return; }
  fs.writeFileSync(OUT, JSON.stringify(data, null, 1) + "\n");
  console.log(`Wrote ${OUT}: ${mods.length} mods, ${data.changes.length} change log entries.`);
}

main().catch(e => { console.error(e); process.exitCode = 1; });
