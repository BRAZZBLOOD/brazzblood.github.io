BRAZZ & BLOOD HOME PAGE - README
================================
This folder = your GitHub repository "brazzblood.github.io" (the home page).
The other folder, brazz-items, = your item database repository. It has its own README.

When you're done, the new site lives at:   https://brazzblood.github.io/
The item database stays where it is:       https://brazzblood.github.io/brazz-items/

It's all free (GitHub Pages). About 10 minutes.


PART 1 - MAKE THE NEW REPOSITORY (one time only)
------------------------------------------------
1. Go to https://github.com and sign in as BRAZZBLOOD.
2. Click the + at the top right > New repository.
3. Repository name: type exactly   brazzblood.github.io
   (all lowercase, with the dots. It MUST be exactly this.)
4. Pick Public.
5. Tick "Add a README file".
6. Click "Create repository".


PART 2 - UPLOAD THE FILES
-------------------------
Upload these 26 files from this folder (they sit next to each other, no folders):

   banner-camp.jpg       banner-deerisle.jpg   banner-help.jpg       banner-main.jpg
   banner-rules.jpg      bear-zone.jpg         favicon.png           g-group.jpg
   g-patch.jpg           g-sniper.jpg          hooded.jpg            index.html
   logo-badge.jpg        logo-title.png        loot-tiers.jpg        map-legend.jpg
   map-poi.jpg           market-convert.js     market.json           paintball-suits.jpg
   quest-convert.js      quests.json           update-mods.js        update-quests.html
   zone-convert.js       zones.json

Easy way: open this folder, select everything EXCEPT this README and mod-updates.yml.
(mod-updates.yml is used in Part 6.)

1. In the new repository click "Add file" > "Upload files".
2. Drag all 26 files into the box (or click "choose your files" and select them).
3. Wait until all 26 show in the list.
4. In the "Commit changes" box type:   Home page 2026-11-28
5. Click the green "Commit changes" button.


PART 3 - TURN ON THE WEBSITE
----------------------------
1. In the repository click "Settings" (top menu, the gear).
2. In the left menu click "Pages".
3. Under "Build and deployment":
      Source: Deploy from a branch
      Branch: main      Folder: / (root)
   Click Save.
4. Wait 1 to 2 minutes, then open https://brazzblood.github.io/
   (If it still shows 404, wait another minute and refresh.)


PART 4 - UPDATE THE ITEM DATABASE TO MATCH
------------------------------------------
Open the brazz-items folder and follow its README (HOW_TO_UPDATE_THE_WEBSITE.txt), section
"NEW LOOK UPDATE". It's one file to upload. Do this AFTER Part 3, because the item database
borrows the logo from this home page.


PART 5 - THE OLD GOOGLE SITE (keep it simple)
---------------------------------------------
Now that the GitHub page is the main site, the Google Site only needs to send people there.
Then you never have to type the rules twice.

1. Open https://sites.google.com and open your BRAZZ & BLOOD site.
2. On the Home page, near the top:  Insert (right panel) > Button.
      Name:  ENTER THE NEW BRAZZ & BLOOD SITE
      Link:  https://brazzblood.github.io/
   Click Insert. Drag it to the top of the page.
3. Add a second button the same way:
      Name:  ITEM DATABASE
      Link:  https://brazzblood.github.io/brazz-items/
4. (Optional) Delete the old long rules / donation / terms text from the Google Site,
   so there is only one place with the rules (the new site).
   Keep the server IPs and the Discord widget if you like.
5. Click "Publish" (top right) > Publish.

Optional: show the whole new site inside the Google Site:
   Insert > Embed > "By URL" > paste  https://brazzblood.github.io/  > Insert,
   then drag the box corners to make it big. Publish.


PART 6 - TURN ON THE AUTOMATIC MOD UPDATE CHECKER (one time, about 5 minutes)
----------------------------------------------------------------------------
Every 3 hours GitHub asks the DZSA Launcher which mods both servers run, asks Steam when each
mod last updated, and saves the answer in a file called mods.json. The "Mod Updates" tab reads it.
Free, no passwords, nothing to run on your PC. update-mods.js (uploaded in Part 2) does the work.

A) Let GitHub save the file:
1. In the brazzblood.github.io repository click Settings.
2. Left menu: Actions > General.
3. Scroll down to "Workflow permissions". Pick "Read and write permissions". Click Save.

B) Add the timer file:
1. Open mod-updates.yml from the zip in Notepad. Press Ctrl+A, then Ctrl+C to copy all of it.
2. Back in the repository (Code tab), click "Add file" > "Create new file".
3. In the file name box type exactly:   .github/workflows/mod-updates.yml
   (When you type each / GitHub turns it into a folder. That's correct.)
4. Click in the big text box and press Ctrl+V to paste.
5. Click "Commit changes...", message:  Mod update checker , then "Commit changes".

C) Run it the first time:
1. Click the "Actions" tab at the top of the repository.
2. On the left click "Mod updates", then on the right "Run workflow" > the green "Run workflow".
3. Wait about 1 minute and refresh. A green tick = it worked. A file called mods.json appears
   in the repository, and the Mod Updates tab on the site fills in (give Pages a minute).
After that it runs on its own every 3 hours. It only saves when something actually changed.

If you get a red X instead:
- Click the run, then click "check" to see the messages, and send them to Claude.
- "could not read mod list" for both servers usually means the DZSA Launcher blocked GitHub.
  Backup plan: make a file called mod-ids.txt in the repository with one Steam Workshop number
  per line (the number at the end of each mod's Workshop link). The checker then uses that list.
- "Permission denied" or "403" when saving: redo step A.

Good to know:
- If one server is offline during a check, its last known mod list is kept.
- "Last update" is when the mod maker updated it on Steam. Servers pick it up at their next restart.
- GitHub pauses timers on repositories with no activity for 60 days. If you ever get an email about that,
  open the Actions tab and click "Enable workflow".
- Changing the servers later (new IP or query port): edit the SERVERS lines at the top of update-mods.js.


PART 7 - THE QUEST LIST (on the Quests & Secrets page)
------------------------------------------------------
The quest list reads quests.json (uploaded in Part 2). It shows every active quest: who gives it,
where, what to do, the items needed and the rewards. Item names and links come from your
Item Database, so they always match.

UPDATING THE QUEST LIST (after you add or change quests in Expansion):
1. Copy the Quests folder from your server to your PC:  profiles/ExpansionMod/Quests
   (the folder that has Quests, Objectives and NPCs inside).
2. Open https://brazzblood.github.io/update-quests.html
3. Click the box and pick that Quests folder (or drag the folder onto the box).
   It says "Ready: ... quests". If it lists "Things to check", read them; the rest still works.
4. Click "Download quests.json".
5. Upload quests.json to the brazzblood.github.io repository
   (Add file > Upload files > Commit changes, message like  Quest update 2026-12-05).
6. Wait 1-2 minutes, open the Quests & Secrets page and press Ctrl+F5.

Good to know:
- Quests with "Active": 0 are left out automatically.
- If a quest's giver or hand-in NPC has no NPC file, the page lists it under "Things to check".
  That quest can't be picked up in game until the NPC file is back in ExpansionMod/Quests/NPCs.
- Where each quest giver stands (Main Trader, Hunting Trader...) is set at the top of
  quest-convert.js (the PLACES list). A NEW quest giver just shows its name until it's added there.
  Ask Claude, or edit that list on GitHub with the pencil icon.
- The 3 identical "Take the leap" plane quests show as one card.
- The interactive map on the Maps & DNA page also reads quests.json: every quest place with a
  position (go to, escort, bandit camps) becomes a red marker. Update the quests and the map updates too.
  The gold trader markers are set in index.html (search for "var TRADERS").
- The page only reads quests.json. Your server files are never uploaded anywhere by update-quests.html.


PART 8 - MAP ZONES (no-build zones, safe zones, trader areas on the interactive map)
------------------------------------------------------------------------------------
The map reads zones.json (uploaded in Part 2), made from your Ninjins PvP/PvE Upgraded zone files.
Overlapping zones of the same kind are drawn as one area. Clicking a spot tells players which
zones they're in and whether they can build there.

UPDATING THE ZONES (after you add, move or resize zones, trader zones or Expansion no-build zones):
1. Copy two folders from your server to your PC:
     - the Ninjins zones folder:  profiles/Ninjins_Upgraded/Ninjins_PvP_PvE_Upgraded_Zones/Config/zones
       (only the zones folder, NOT the whole Config folder: Webhooks.json in there holds your
       Discord webhook links, which are like passwords. The page skips files called Webhooks anyway.)
     - the mission expansion folder:  mpmissions/<your mission>/expansion
       (it has traderzones and settings/BaseBuildingSettings.json)
2. Open https://brazzblood.github.io/update-quests.html and scroll to "Map zones".
3. Pick the zones folder, then pick the expansion folder. They add up.
4. Click "Download zones.json", upload it to the repository, Ctrl+F5.

Good to know:
- Zone backups and event zones (airdrops, heli crashes, grave crosses) are left out automatically.
- Expansion no-build zones with "underground" in the name are left off the map on purpose (hidden spots
  players should find themselves). They are still no-build in game. The list is HIDE in zone-convert.js.
- Trader zones that aren't shops (arena kill zones, "needed_zone", parking meter, paintball) are left out
  (TZ_SKIP in zone-convert.js).
- The clean names shown on the map (like "North-east: Area 42, the Arctic & STAG Island") are set
  at the top of zone-convert.js (the NAMES list). A new zone shows its own name, tidied up, until
  it's added there.
- The gold trader pins are set in index.html (search for "var TRADERS").


PART 9 - TRADER GUIDE (what you can buy and sell where, under the map)
---------------------------------------------------------------------
The trader guide reads market.json (uploaded in Part 2). It lists every placed trader, what it lets
players buy and/or sell (from the numbers in your trader files: 0 buy, 1 buy & sell, 2 sell, 3 hidden),
and lets players search an item to see which traders take it. Prices are NOT shown on purpose
(they change with stock). Hidden items (3) are never shown.

UPDATING IT (after changing traders, market files or trader positions):
1. Copy to your PC: your ExpansionMod profile folder (has Traders and Market inside) and the mission
   expansion folder (has traders/*.map). Player data, ATM, logs and groups are skipped and never read.
2. Open https://brazzblood.github.io/update-quests.html and scroll to "Trader guide".
3. Pick the ExpansionMod folder, then the expansion folder.
4. Click "Download market.json", upload it to the repository, Ctrl+F5.

Good to know:
- Paintball gear, parking garages and the parachute spawn points are not listed as shops.
- Trader names come from the map file name (PLACE_NAMES at the top of market-convert.js).


CHANGING TEXT LATER
-------------------
1. Open https://github.com/BRAZZBLOOD/brazzblood.github.io and click index.html.
2. Click the pencil icon (Edit) at the top right of the file.
3. Use Ctrl+F to find the words you want to change, and type the new words.
   Only change the normal words. Don't touch anything inside < > signs.
4. Click "Commit changes...", type a short message like  Rules update 2026-12-05,
   then Commit changes. The site updates in about a minute.
Or just send the change to Claude with this README and the index.html.

Changing an IMAGE: upload a new picture with exactly the same file name (for example
banner-main.jpg). It replaces the old one. Keep pictures under about 1 MB so the page stays fast.

Adding a NEW TAB or menu item: ask Claude, and remember the item database has the same menu,
so its index.html needs the same change.


GOOD TO KNOW
------------
- Live player count: each server card shows the DayzMetrics status card and reloads it every
  2 minutes. If DayzMetrics is down or changes its card, a "Check live player count" link shows instead.
- Discord "online" number on the home page only appears if the Discord server widget is on:
  Discord > Server Settings > Widget > "Enable Server Widget". If it's off, it just says "Join us".
- The page has a link per tab you can share in Discord, for example:
     https://brazzblood.github.io/#rules
     https://brazzblood.github.io/#building
     https://brazzblood.github.io/#help
     https://brazzblood.github.io/#paintball
     https://brazzblood.github.io/#support
     https://brazzblood.github.io/#mods
     https://brazzblood.github.io/#quest-list


CHANGING THE QUEST RESET TIMER
------------------------------
The countdown at the top of the Home page uses the reset time from your
Expansion QuestSettings.json (WeeklyResetDay, WeeklyResetHour, DailyResetHour).
It is set in UTC. Quests reset on the first restart after that time, so the
timer also uses RESTARTS_UTC (your 4-hour restarts, in UTC: 2, 6, 10, 14, 18, 22;
2 UTC is 9 PM Toronto in winter). If you change the reset or restart times:
1. Open index.html on GitHub and click the pencil (Edit).
2. Press Ctrl+F and search for: QUEST_RESET
3. Change weeklyDay (0 Sunday, 1 Monday, 2 Tuesday, 3 Wednesday, 4 Thursday,
   5 Friday, 6 Saturday) and hourUTC (0-23). Search RESTARTS_UTC to change
   the restart hours.
4. Click Commit changes.
Every visitor sees the time in their own time zone automatically.


ADDING SOMEONE TO THE TEAM THANK-YOU LINE (bottom of the Support page)
---------------------------------------------------------------------
1. Open index.html on GitHub and click the pencil (Edit).
2. Press Ctrl+F and search for: A big thank you to
3. Add the new person in the same style, for example:
   <b>Name</b> (Moderator)
4. Click Commit changes.


PART 10 - THE ECONOMY TOOL (admin only, hidden)
-----------------------------------------------
Address: https://brazzblood.github.io/admin.html  (Admin area > Economy tool)
It sits behind the admin password (Part 11). Your item stats load by themselves, and the health
check also compares your Market prices with the item database, so you can spot where the server
you ran the item mod on (for example your test server) differs from these files.

What it does: checks your Expansion Market files for problems, fixes prices where a stronger item
costs less than a weaker one, finds items that spawn but aren't sold, sets stock (keep, infinite
or fine-tuned), and gives you back Market files with only the numbers changed. Every download is
logged on the page with an Undo button.

Files it needs (all in this folder):
  economy.html, economy-engine.js, admin.html, admin-gate.js
They are uploaded with everything else in Part 2.

How to use it: open the page; the instructions are on the page itself, step by step.
Short version: pick your Market folder, Traders folder and mission folder, click
"Use BRAZZ & BLOOD item stats", click "Fair-fix all", then "Work out new prices", read the
recommended next steps, then download. ALWAYS back up your Market folder before copying the
new files onto the server, and stop the server first.

The change log is kept in your browser. Click "Save log to a file" now and then, so clearing
your browser doesn't lose it.


PART 11 - THE ADMIN AREA AND ITS PASSWORD (one time, about 3 minutes)
---------------------------------------------------------------------
There's a small grey "Admin" link at the very bottom of every page. It opens admin.html, with links
to the economy tool, the update page, your GitHub files, visitor stats and the Bohemia list.

Set your password:
1. Open https://brazzblood.github.io/admin.html
2. It says no password is set yet. Type the password you want and click "Make my code".
3. Copy the line it shows you (it starts with  var ADMIN_HASH = ).
4. On GitHub, open admin-gate.js in the brazzblood.github.io repository and click the pencil (Edit).
5. Replace the line   var ADMIN_HASH = "";   with the line you copied.
6. Click "Commit changes". Wait 1-2 minutes and reload admin.html. Now it asks for the password.
To change it later: put  var ADMIN_HASH = "";  back, then do steps 1-6 again.
The password is never stored on GitHub, only a scrambled code made from it.

Honest note: this keeps visitors out, but it isn't real security. A website on GitHub Pages can't
check passwords on a server. The admin tools only work on files you pick on your own PC, so there
is nothing private on these pages to steal. Don't put anything secret on them, and don't reuse a
password you use anywhere else.


PART 12 - VISITOR COUNTER AND "WAS THIS PAGE USEFUL?" (one time, about 5 minutes)
-------------------------------------------------------------------------------
Uses GoatCounter: free, no cookies, no cookie banner needed.
1. Go to https://www.goatcounter.com and click "Sign up".
2. For the code, type exactly:   brazzblood
   (so your stats live at https://brazzblood.goatcounter.com). Fill in your email and a password.
3. After logging in: Settings > tick "Allow adding visitor counts on your website" > Save.
   That turns on the "visits" number at the bottom of the site.
4. Done. Visits per page show on your GoatCounter dashboard. The Yes / No votes show there as
   events named like  useful-yes/rules  or  useful-no/help .
If you pick a different code, change GC_CODE = "brazzblood" in index.html to match.
GoatCounter is free for non-commercial sites; a donation-supported community server is normally fine,
but read their terms if you're unsure.
