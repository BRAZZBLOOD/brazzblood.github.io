/* BRAZZ & BLOOD admin gate.
   Puts a password screen in front of admin pages (admin.html, economy.html).
   This keeps casual visitors out. It is NOT real security: GitHub Pages can't check passwords
   on a server, so never put anything secret on these pages. The admin tools only work on files
   you pick on your own PC, so there's nothing private on them to protect.

   To set or change the password: open admin.html, and if no password is set it shows a box that
   makes the line for you. Paste that line below (replacing the ADMIN_HASH line) on GitHub. */
var ADMIN_HASH = "27aac162ffffbca468c89ccf06554fefe8798c88a4b41ce4fd8e6683343634f8";

(function () {
  "use strict";
  var KEY = "brazzAdminOK";
  function sha(text) {
    var data = new TextEncoder().encode("brazzblood:" + text);
    return crypto.subtle.digest("SHA-256", data).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
    });
  }
  function ok() { try { return ADMIN_HASH && sessionStorage.getItem(KEY) === ADMIN_HASH; } catch (e) { return false; } }
  function remember() { try { sessionStorage.setItem(KEY, ADMIN_HASH); } catch (e) {} }
  if (ok()) return;

  document.documentElement.style.overflow = "hidden";
  var css = "position:fixed;inset:0;z-index:9999;background:#0d0c0a;color:#e9e4d8;display:flex;align-items:center;justify-content:center;font:15px/1.5 Inter,system-ui,sans-serif;padding:20px";
  var box = document.createElement("div");
  box.setAttribute("style", css);
  var setup = !ADMIN_HASH;
  box.innerHTML =
    '<div style="max-width:440px;width:100%;background:#16140f;border:1px solid #2c271d;border-radius:14px;padding:26px">' +
    '<div style="font-family:Oswald,sans-serif;letter-spacing:.2em;color:#c9a24c;font-size:13px">BRAZZ &amp; BLOOD</div>' +
    '<div style="font-family:Oswald,sans-serif;text-transform:uppercase;letter-spacing:.06em;font-size:28px;margin:2px 0 10px">Admin <span style="color:#d23a31">only</span></div>' +
    (setup
      ? '<p style="color:#9a917f;margin:0 0 12px">No admin password is set yet. Type the password you want, then click <b>Make my code</b>.</p>'
      : '<p style="color:#9a917f;margin:0 0 12px">Enter the admin password.</p>') +
    '<input id="agPw" type="password" autocomplete="current-password" style="width:100%;background:#1d1a14;border:1px solid #2c271d;color:#e9e4d8;border-radius:8px;padding:11px 12px;font:inherit">' +
    '<button id="agGo" style="margin-top:12px;background:#c9a24c;color:#17130a;border:0;border-radius:999px;padding:11px 22px;font:inherit;font-weight:600;cursor:pointer">' + (setup ? "Make my code" : "Unlock") + '</button>' +
    '<div id="agMsg" style="margin-top:12px;font-size:14px"></div>' +
    '<p style="color:#6f685a;font-size:12px;margin:16px 0 0"><a href="./" style="color:#c9a24c">← Back to the home page</a></p></div>';
  function mount() { document.body.appendChild(box); document.getElementById("agPw").focus(); }
  if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);

  box.addEventListener("click", function (e) { if (e.target.id === "agGo") go(); });
  box.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
  function go() {
    var pw = document.getElementById("agPw").value, msg = document.getElementById("agMsg");
    if (!pw) return;
    if (!window.crypto || !crypto.subtle) { msg.textContent = "This browser can't check passwords here. Open the page from https://brazzblood.github.io."; return; }
    sha(pw).then(function (h) {
      if (setup) {
        msg.innerHTML = '<b style="color:#c9a24c">Your code line:</b><textarea readonly style="width:100%;height:60px;margin-top:6px;background:#0f0e0b;color:#e9e4d8;border:1px solid #2c271d;border-radius:8px;padding:8px;font:13px monospace">var ADMIN_HASH = "' + h + '";</textarea>' +
          '<ol style="padding-left:18px;color:#9a917f;margin:8px 0 0"><li>Copy that line.</li><li>On GitHub, open <b>admin-gate.js</b> and click the pencil (Edit).</li><li>Replace the line near the top that starts with <code>var ADMIN_HASH</code> with your line.</li><li>Click <b>Commit changes</b>. Wait 1–2 minutes, then reload this page.</li></ol>';
        return;
      }
      if (h === ADMIN_HASH) { remember(); box.remove(); document.documentElement.style.overflow = ""; if (window.onAdminUnlock) window.onAdminUnlock(); }
      else { msg.innerHTML = '<span style="color:#f0a49e">Wrong password.</span>'; document.getElementById("agPw").select(); }
    });
  }
})();
