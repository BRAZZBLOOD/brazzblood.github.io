// BRAZZ & BLOOD "Your first 24 hours" animated scene.
// A full day on Deer Isle in 36 seconds: night, a blood-red dawn, a survivor parachuting in
// over Stonington, the lighthouse sweeping the harbour, lights coming on at dusk.
(function () {
  var host = document.getElementById("nhScene"); if (!host) return;
  var NS = "http://www.w3.org/2000/svg";
  var W = 1536, H = 1024, HOR = 610;
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  function rnd(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

  // ---------- painted textures (made once, in a hidden canvas) ----------
  function noiseTex(w, h, period, octaves, seed, paint) {
    var r = rnd(seed), G = [];
    for (var o = 0; o < octaves; o++) { var n = period << o, m = Math.ceil(n * h / w) + 2, g = []; for (var i = 0; i < n * m; i++) g.push(r()); G.push({ n: n, m: m, g: g }); }
    function val(L, x, y) {
      var xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      var a = L.g[(yi % L.m) * L.n + (xi % L.n)], b = L.g[(yi % L.m) * L.n + ((xi + 1) % L.n)], c = L.g[((yi + 1) % L.m) * L.n + (xi % L.n)], d = L.g[((yi + 1) % L.m) * L.n + ((xi + 1) % L.n)];
      return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
    }
    var cv = document.createElement("canvas"); cv.width = w; cv.height = h; var ctx = cv.getContext("2d"), img = ctx.createImageData(w, h), d = img.data;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var v = 0, amp = 0.5, tot = 0;
      for (o = 0; o < octaves; o++) { var L = G[o]; v += val(L, x / w * L.n, y / w * L.n) * amp; tot += amp; amp *= 0.5; }
      paint(d, (y * w + x) * 4, v / tot, x / w, y / h);
    }
    ctx.putImageData(img, 0, 0); return cv.toDataURL("image/png");
  }
  // soft overcast cloud bank, tiles left to right so it can drift forever
  var CLOUDS = noiseTex(768, 210, 5, 5, 41, function (d, i, v, fx, fy) {
    var band = Math.sin(fy * Math.PI) * (0.55 + 0.45 * Math.sin(fy * 5 + 1));
    var a = Math.max(0, Math.min(1, (v - 0.47) * 3.2)) * band;
    var s = 70 + v * 110; d[i] = s; d[i + 1] = s * 0.97; d[i + 2] = s * 0.95; d[i + 3] = a * 235;
  });
  // film grain, so it reads like a photo and not flat paint
  var GRAIN = noiseTex(256, 256, 64, 1, 77, function (d, i, v) { var s = v * 255; d[i] = d[i + 1] = d[i + 2] = s; d[i + 3] = 255; });
  // rock texture for the lighthouse point
  var ROCK = noiseTex(256, 128, 8, 4, 19, function (d, i, v) { var s = 18 + v * 46; d[i] = s; d[i + 1] = s * 0.96; d[i + 2] = s * 0.92; d[i + 3] = 255; });

  // ---------- shapes ----------
  function ridge(y0, amp, seed, rough) {
    // midpoint displacement: natural-looking hills
    var r = rnd(seed), n = 129, p = new Array(n); p[0] = y0 - r() * amp; p[n - 1] = y0 - r() * amp;
    (function sub(a, b, dv) { if (b - a < 2) return; var m = (a + b) >> 1; p[m] = (p[a] + p[b]) / 2 + (r() - 0.5) * dv; sub(a, m, dv * rough); sub(m, b, dv * rough); })(0, n - 1, amp);
    var d = "M0 " + H; for (var i = 0; i < n; i++) d += " L" + (i / (n - 1) * W).toFixed(1) + " " + Math.min(y0 + 10, p[i]).toFixed(1); return d + " L" + W + " " + H + " Z";
  }
  function pine(x, base, h, r) {
    // layered, ragged pine: tiers of drooping branches
    var tiers = 6 + (r() * 4 | 0), w = h * 0.36, L = [], R = [];
    for (var t = 1; t <= tiers; t++) {
      var f = t / tiers, y = base - h + h * f * 0.92, ww = w * (0.18 + 0.82 * f) * (0.85 + r() * 0.3);
      L.push([x - ww, y + h * 0.02], [x - ww * 0.35, y - h * 0.03]); R.push([x + ww * 0.35, y - h * 0.03], [x + ww, y + h * 0.02]);
    }
    var d = "M" + x.toFixed(1) + " " + (base - h).toFixed(1);
    for (t = 0; t < R.length; t += 2) d += " L" + R[t][0].toFixed(1) + " " + R[t][1].toFixed(1) + " L" + R[t + 1][0].toFixed(1) + " " + R[t + 1][1].toFixed(1);
    d += " L" + (x + w * 0.08).toFixed(1) + " " + base + " L" + (x - w * 0.08).toFixed(1) + " " + base;
    for (t = L.length - 1; t >= 1; t -= 2) d += " L" + L[t - 1][0].toFixed(1) + " " + L[t - 1][1].toFixed(1) + " L" + L[t][0].toFixed(1) + " " + L[t][1].toFixed(1);
    return d + " Z";
  }
  function forest(n, base, h0, x0, x1, seed, jitter) { var r = rnd(seed), s = ""; for (var i = 0; i < n; i++) { var x = x0 + r() * (x1 - x0); s += "<path d='" + pine(x, base + (r() - 0.5) * (jitter || 0), h0 * (0.55 + r() * 0.75), r) + "'/>"; } return s; }

  // harbour town on the far shore, windows that light up at night
  var houses = "", roofs = "", wins = "", rr = rnd(11);
  for (var hx = 600; hx < 1150; hx += 30 + rr() * 30) {
    var hw = 26 + rr() * 30, hh = 18 + rr() * 26, hy = HOR - 4 - rr() * 6, pitch = hw * (0.3 + rr() * 0.25);
    houses += "<rect x='" + hx.toFixed(0) + "' y='" + (hy - hh).toFixed(0) + "' width='" + hw.toFixed(0) + "' height='" + hh.toFixed(0) + "'/>";
    roofs += "<path d='M" + (hx - 3).toFixed(0) + " " + (hy - hh).toFixed(0) + " L" + (hx + hw / 2).toFixed(0) + " " + (hy - hh - pitch).toFixed(0) + " L" + (hx + hw + 3).toFixed(0) + " " + (hy - hh).toFixed(0) + " Z'/>";
    var nw = rr() < 0.7 ? (rr() < 0.4 ? 2 : 1) : 0;
    for (var k = 0; k < nw; k++) wins += "<rect class='nhw' x='" + (hx + hw * (0.22 + k * 0.4)).toFixed(0) + "' y='" + (hy - hh * 0.62).toFixed(0) + "' width='5' height='6' style='animation-delay:-" + (rr() * 3).toFixed(2) + "s'/>";
  }
  // a church spire and a pier
  houses += "<path d='M880 " + (HOR - 6) + " v-44 l9 -40 l9 40 v44 Z'/><rect x='840' y='" + (HOR - 2) + "' width='120' height='5'/>";
  var shimmer = "", sr = rnd(3), i;
  for (i = 0; i < 40; i++) { var sy = HOR + 10 + Math.pow(sr(), 1.6) * 170; shimmer += "<rect x='" + (sr() * W).toFixed(0) + "' y='" + sy.toFixed(0) + "' width='" + (20 + sr() * 90 * (sy - HOR) / 120).toFixed(0) + "' height='" + (1 + (sy - HOR) / 90).toFixed(1) + "' rx='1'/>"; }
  var glit = "", gl = rnd(17);
  for (i = 0; i < 46; i++) { var gy2 = HOR + 4 + Math.pow(gl(), 1.3) * 200, spread = 12 + (gy2 - HOR) * 0.55, gw = 6 + gl() * (10 + (gy2 - HOR) * 0.4); glit += "<rect x='" + ((gl() - 0.5) * spread * 2 - gw / 2).toFixed(1) + "' y='" + gy2.toFixed(1) + "' width='" + gw.toFixed(1) + "' height='" + (1 + (gy2 - HOR) / 80).toFixed(1) + "' rx='1' opacity='" + (0.35 + gl() * 0.65).toFixed(2) + "'/>"; }
  var grass = "", gr = rnd(5);
  for (i = 0; i < 260; i++) { var gx = gr() * W, gy = 860 + gr() * 170, gh = 12 + gr() * 40; grass += "<path stroke='" + ["#1c1912", "#241f15", "#15130e", "#2b2416"][gr() * 4 | 0] + "' d='M" + gx.toFixed(0) + " " + gy.toFixed(0) + " q" + (gr() * 10 - 5).toFixed(0) + " " + (-gh / 2).toFixed(0) + " " + (gr() * 18 - 9).toFixed(0) + " " + (-gh).toFixed(0) + "'/>"; }
  var stars = "", st = rnd(7);
  for (i = 0; i < 120; i++) stars += "<circle cx='" + (st() * W | 0) + "' cy='" + (st() * 470 | 0) + "' r='" + (0.6 + st() * 1.6).toFixed(1) + "' opacity='" + (0.25 + st() * 0.75).toFixed(2) + "'/>";

  // ---------- the lighthouse: shaded tower, gallery, glass lantern, keeper's house ----------
  var LX = 1336, LB = HOR + 6, LT = HOR - 228; // centre, base, top of tower
  var half = function (f) { return 22 + 12 * (1 - f); }; // tower half-width at a height fraction
  var bands = "";
  [[0.08, 0.2], [0.42, 0.56], [0.78, 0.9]].forEach(function (b) {
    var y0 = LB - (LB - LT) * b[0], y1 = LB - (LB - LT) * b[1];
    bands += "<path d='M" + (LX - half(b[0])) + " " + y0 + " L" + (LX - half(b[1])) + " " + y1 + " L" + (LX + half(b[1])) + " " + y1 + " L" + (LX + half(b[0])) + " " + y0 + " Z' fill='url(#nhRedBand)'/>";
  });
  var rails = ""; for (i = -30; i <= 30; i += 6) rails += "<line x1='" + (LX + i) + "' y1='" + (LT - 14) + "' x2='" + (LX + i) + "' y2='" + (LT - 2) + "'/>";
  var pr = rnd(29), pts = [], px0;
  for (px0 = 1150; px0 <= 1536; px0 += 9) { var base0 = px0 < 1280 ? HOR + 70 - (px0 - 1150) / 130 * 64 : px0 < 1400 ? HOR + 5 : HOR + 5 + (px0 - 1400) / 136 * 36; pts.push(px0 + " " + (base0 - pr() * 9 - (pr() < 0.15 ? 10 : 0)).toFixed(1)); }
  var point = "M1150 " + (HOR + 90) + " L" + pts.join(" L") + " L1536 " + (HOR + 90) + " Z";
  var pointOld = "M1150 " + (HOR + 70) + " C1190 " + (HOR + 30) + ", 1230 " + (HOR + 10) + ", 1280 " + (HOR + 4) + " L1400 " + (HOR + 2) + " C1450 " + (HOR + 6) + ", 1500 " + (HOR + 20) + ", 1536 " + (HOR + 40) + " L1536 " + (HOR + 90) + " L1150 " + (HOR + 90) + " Z";
  var LH =
    // rocky point with texture and surf
    "<path d='" + point + "' fill='url(#nhRockP)'/><path d='" + point + "' fill='url(#nhRockShade)'/>" +
    "<path id='nhSurf' d='M1150 " + (HOR + 72) + " C1200 " + (HOR + 62) + ", 1240 " + (HOR + 70) + ", 1290 " + (HOR + 64) + "' fill='none' stroke='#d9d6cc' stroke-width='3' stroke-linecap='round' opacity='.35'/>" +
    // keeper's house
    "<g><rect x='1236' y='" + (HOR - 28) + "' width='66' height='32' fill='url(#nhWall)'/><path d='M1230 " + (HOR - 28) + " L1269 " + (HOR - 52) + " L1308 " + (HOR - 28) + " Z' fill='#3b1512'/><rect x='1288' y='" + (HOR - 60) + "' width='7' height='18' fill='#2a2622'/>" +
    "<g id='nhKeeper' fill='#ffcf7a'><rect x='1248' y='" + (HOR - 18) + "' width='8' height='10'/><rect x='1278' y='" + (HOR - 18) + "' width='8' height='10'/></g></g>" +
    // tower
    "<path d='M" + (LX - 34) + " " + LB + " L" + (LX - 22) + " " + LT + " L" + (LX + 22) + " " + LT + " L" + (LX + 34) + " " + LB + " Z' fill='url(#nhTower)'/>" + bands +
    "<path d='M" + (LX - 34) + " " + LB + " L" + (LX - 22) + " " + LT + " L" + (LX + 22) + " " + LT + " L" + (LX + 34) + " " + LB + " Z' fill='url(#nhTowerShade)'/>" +
    "<rect x='" + (LX - 3) + "' y='" + (LB - 120) + "' width='6' height='10' fill='#1a1816' opacity='.8'/><rect x='" + (LX - 3) + "' y='" + (LB - 40) + "' width='6' height='12' fill='#1a1816' opacity='.8'/>" +
    // gallery deck and railing
    "<rect x='" + (LX - 34) + "' y='" + (LT - 2) + "' width='68' height='6' fill='#2b2925'/>" +
    "<g stroke='#2b2925' stroke-width='1.6'>" + rails + "<line x1='" + (LX - 32) + "' y1='" + (LT - 14) + "' x2='" + (LX + 32) + "' y2='" + (LT - 14) + "' stroke-width='2.2'/></g>" +
    // lantern room: glass with mullions, lamp inside
    "<rect x='" + (LX - 17) + "' y='" + (LT - 44) + "' width='34' height='42' fill='#1b1c1e'/>" +
    "<rect id='nhLamp' x='" + (LX - 14) + "' y='" + (LT - 41) + "' width='28' height='36' fill='url(#nhLampG)'/>" +
    "<g stroke='#151412' stroke-width='2.2'><line x1='" + (LX - 6) + "' y1='" + (LT - 44) + "' x2='" + (LX - 6) + "' y2='" + (LT - 2) + "'/><line x1='" + (LX + 6) + "' y1='" + (LT - 44) + "' x2='" + (LX + 6) + "' y2='" + (LT - 2) + "'/><line x1='" + (LX - 17) + "' y1='" + (LT - 24) + "' x2='" + (LX + 17) + "' y2='" + (LT - 24) + "' stroke-width='1.4'/></g>" +
    // dome roof with vent
    "<path d='M" + (LX - 21) + " " + (LT - 44) + " Q" + LX + " " + (LT - 78) + " " + (LX + 21) + " " + (LT - 44) + " Z' fill='url(#nhDome)'/>" +
    "<circle cx='" + LX + "' cy='" + (LT - 66) + "' r='4' fill='#2a2622'/><line x1='" + LX + "' y1='" + (LT - 70) + "' x2='" + LX + "' y2='" + (LT - 84) + "' stroke='#2a2622' stroke-width='2'/>";

  var cloudImg = function (y, w, h, flip) { return [0, 1].map(function (k) { return "<image href='" + CLOUDS + "' x='" + (k * w) + "' y='" + y + "' width='" + w + "' height='" + h + "' preserveAspectRatio='none'" + (flip ? " transform='translate(0 " + (2 * y + h) + ") scale(1 -1)'" : "") + "/>"; }).join(""); };

  host.innerHTML =
    "<svg viewBox='0 0 " + W + " " + H + "' preserveAspectRatio='xMidYMid slice' xmlns='" + NS + "' role='img' aria-label='A survivor parachutes into Deer Isle at dawn'>" +
    "<defs>" +
      "<linearGradient id='nhSky' x1='0' y1='0' x2='0' y2='1'><stop id='nhS0' offset='0'/><stop id='nhS1' offset='.6'/><stop id='nhS2' offset='1'/></linearGradient>" +
      "<radialGradient id='nhSunG'><stop offset='0' stop-color='#fff8e4'/><stop offset='.12' stop-color='#ffe0a0'/><stop offset='.35' stop-color='#ff9a40' stop-opacity='.55'/><stop offset='1' stop-color='#ff6a20' stop-opacity='0'/></radialGradient>" +
      "<radialGradient id='nhMoonG'><stop offset='0' stop-color='#f6f4ea'/><stop offset='.18' stop-color='#e4e1d2'/><stop offset='.3' stop-color='#b9c4d8' stop-opacity='.35'/><stop offset='1' stop-color='#9fb0cc' stop-opacity='0'/></radialGradient>" +
      "<linearGradient id='nhSea' x1='0' y1='0' x2='0' y2='1'><stop id='nhE0' offset='0'/><stop id='nhE1' offset='.35'/><stop offset='1' stop-color='#040507'/></linearGradient>" +
      "<linearGradient id='nhBeamG' x1='1' y1='0' x2='0' y2='0'><stop offset='0' stop-color='#fff1c4' stop-opacity='.7'/><stop offset='.5' stop-color='#fff1c4' stop-opacity='.18'/><stop offset='1' stop-color='#fff1c4' stop-opacity='0'/></linearGradient>" +
      "<radialGradient id='nhVig' cx='.5' cy='.45' r='.78'><stop offset='.5' stop-color='#000' stop-opacity='0'/><stop offset='1' stop-color='#000' stop-opacity='.8'/></radialGradient>" +
      "<linearGradient id='nhChute' x1='0' y1='0' x2='1' y2='0'><stop offset='0' stop-color='#4a0a08'/><stop offset='.45' stop-color='#b3231c'/><stop offset='.6' stop-color='#9a1c16'/><stop offset='1' stop-color='#3a0806'/></linearGradient>" +
      "<linearGradient id='nhTower' x1='0' y1='0' x2='1' y2='0'><stop offset='0' stop-color='#8d877a'/><stop offset='.35' stop-color='#e6dfcf'/><stop offset='.55' stop-color='#d3ccbb'/><stop offset='1' stop-color='#5c574e'/></linearGradient>" +
      "<linearGradient id='nhRedBand' x1='0' y1='0' x2='1' y2='0'><stop offset='0' stop-color='#4d0f0c'/><stop offset='.35' stop-color='#a5241c'/><stop offset='.55' stop-color='#8e1d17'/><stop offset='1' stop-color='#360a08'/></linearGradient>" +
      "<linearGradient id='nhTowerShade' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#000' stop-opacity='0'/><stop offset='.85' stop-color='#000' stop-opacity='.15'/><stop offset='1' stop-color='#000' stop-opacity='.45'/></linearGradient>" +
      "<linearGradient id='nhDome' x1='0' y1='0' x2='1' y2='0'><stop offset='0' stop-color='#1f2a24'/><stop offset='.4' stop-color='#4d6458'/><stop offset='1' stop-color='#161d19'/></linearGradient>" +
      "<linearGradient id='nhWall' x1='0' y1='0' x2='1' y2='0'><stop offset='0' stop-color='#6d675c'/><stop offset='.4' stop-color='#a49c8b'/><stop offset='1' stop-color='#4d4840'/></linearGradient>" +
      "<radialGradient id='nhLampG'><stop offset='0' stop-color='#fffbe8'/><stop offset='.5' stop-color='#ffe3a0'/><stop offset='1' stop-color='#c98b30'/></radialGradient>" +
      "<pattern id='nhRockP' patternUnits='userSpaceOnUse' width='256' height='128'><image href='" + ROCK + "' width='256' height='128'/></pattern>" +
      "<linearGradient id='nhRockShade' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#000' stop-opacity='0'/><stop offset='1' stop-color='#000' stop-opacity='.7'/></linearGradient>" +
      "<linearGradient id='nhGround' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#1d1a13'/><stop offset='.4' stop-color='#110f0b'/><stop offset='1' stop-color='#070605'/></linearGradient>" +
      "<pattern id='nhGrainP' patternUnits='userSpaceOnUse' width='256' height='256'><image href='" + GRAIN + "' width='256' height='256'/></pattern>" +
      "<filter id='nhBlur'><feGaussianBlur stdDeviation='18'/></filter>" +
      "<filter id='nhSoft'><feGaussianBlur stdDeviation='6'/></filter>" +
    "</defs>" +
    "<rect width='" + W + "' height='" + H + "' fill='url(#nhSky)'/>" +
    "<g id='nhStars' fill='#e8e4ff'>" + stars + "</g>" +
    "<circle id='nhSun' r='210' fill='url(#nhSunG)'/>" +
    "<circle id='nhMoon' r='120' fill='url(#nhMoonG)'/>" +
    // two cloud layers drifting at different speeds
    "<g id='nhCl1' opacity='.85'>" + cloudImg(-10, W * 1.5, 420, false) + "</g>" +
    "<g id='nhCl2' opacity='.5'>" + cloudImg(200, W * 1.2, 250, true) + "</g>" +
    "<rect id='nhCloudTint' width='" + W + "' height='" + HOR + "' fill='#000' opacity='0'/>" +
    "<g id='nhBirds' fill='none' stroke='#141010' stroke-width='3' stroke-linecap='round'><path d='M0 0 q10 -8 20 0 q10 -8 20 0'/><path transform='translate(46 18) scale(.8)' d='M0 0 q10 -8 20 0 q10 -8 20 0'/><path transform='translate(-38 26) scale(.7)' d='M0 0 q10 -8 20 0 q10 -8 20 0'/><path transform='translate(90 -10) scale(.6)' d='M0 0 q10 -8 20 0 q10 -8 20 0'/></g>" +
    // ridges that fade into the haze with distance
    "<path id='nhR1' d='" + ridge(HOR - 70, 120, 3, 0.55) + "'/>" +
    "<path id='nhR2' d='" + ridge(HOR - 30, 80, 8, 0.52) + "'/>" +
    "<g id='nhR2t'>" + forest(110, HOR - 22, 34, 0, 600, 9, 18) + forest(70, HOR - 18, 30, 1120, 1536, 13, 14) + "</g>" +
    "<g id='nhTown'><g id='nhHouses'>" + houses + "</g><g id='nhRoofs'>" + roofs + "</g></g>" +
    // sea with sun and moon reflections
    "<rect y='" + HOR + "' width='" + W + "' height='" + (H - HOR) + "' fill='url(#nhSea)'/>" +
    "<g id='nhRefl' opacity='0'>" + glit + "</g>" +
    "<g id='nhShim' fill='#f0d4a0' opacity='.25'>" + shimmer + "</g>" +
    "<ellipse id='nhBeamRefl' cx='" + LX + "' cy='" + (HOR + 90) + "' rx='22' ry='90' fill='#ffe3a0' opacity='0' filter='url(#nhSoft)'/>" +
    "<g id='nhWins' fill='#ffcf7a'>" + wins + "</g>" +
    "<g id='nhLH'>" + LH + "</g>" +
    "<path id='nhBeam' d='M" + LX + " " + (LT - 23) + " L-200 " + (LT - 140) + " L-200 " + (LT + 100) + " Z' fill='url(#nhBeamG)'/>" +
    // low fog on the water
    "<g id='nhFog' fill='#c9c3b6' opacity='.18' filter='url(#nhBlur)'><ellipse cx='400' cy='" + (HOR + 8) + "' rx='560' ry='26'/><ellipse cx='1150' cy='" + (HOR + 26) + "' rx='600' ry='24'/><ellipse cx='800' cy='" + (HOR + 60) + "' rx='700' ry='18'/></g>" +
    // near hill, big pines, grass
    "<path d='M0 " + H + " L0 800 C 160 770, 360 770, 560 812 C 760 852, 1000 880, 1250 862 C 1380 852, 1460 846, 1536 850 L1536 " + H + " Z' fill='url(#nhGround)'/>" +
    "<path d='M0 800 C 160 770, 360 770, 560 812 C 760 852, 1000 880, 1250 862 C 1380 852, 1460 846, 1536 850' fill='none' stroke='#4a3a22' stroke-width='2' opacity='.6'/>" +
    "<g fill='#0b0a08'>" + forest(10, 830, 300, -60, 240, 21, 30) + forest(5, 890, 250, 1360, 1600, 23, 20) + "</g>" +
    "<g fill='none' stroke-width='3' stroke-linecap='round'>" + grass + "</g>" +
    // the survivor under a blood-red chute
    "<g id='nhPara'>" +
      "<path d='M-100 0 Q-96 -70 0 -88 Q96 -70 100 0 Q76 -12 50 2 Q25 -12 0 2 Q-25 -12 -50 2 Q-76 -12 -100 0 Z' fill='url(#nhChute)'/>" +
      "<path d='M-50 2 Q-48 -60 0 -88 M50 2 Q48 -60 0 -88 M0 2 L0 -88' stroke='#2a0505' stroke-width='2' fill='none' opacity='.6'/>" +
      "<path d='M-100 0 Q-96 -70 0 -88 Q96 -70 100 0' fill='none' stroke='#c9a24c' stroke-width='2.5' opacity='.8'/>" +
      "<path d='M-94 2 L-7 116 M-48 4 L-4 116 M0 4 L0 116 M48 4 L4 116 M94 2 L7 116' stroke='#1a1712' stroke-width='1.4' opacity='.8'/>" +
      "<g fill='#0c0b0a'><circle cx='0' cy='124' r='9'/><path d='M-11 133 h22 l3 38 h-28 Z'/><path d='M-13 135 l-12 -20 M13 135 l12 -20' stroke='#0c0b0a' stroke-width='6' stroke-linecap='round'/><path d='M-9 170 l-4 34 M9 170 l5 34' stroke='#0c0b0a' stroke-width='7' stroke-linecap='round'/><rect x='-10' y='136' width='20' height='22' rx='3' fill='#1e1a12'/></g>" +
    "</g>" +
    // night darkness over the land (the lamp glow sits above it)
    "<rect id='nhDark' width='" + W + "' height='" + H + "' fill='#03050c' opacity='0'/>" +
    "<circle id='nhLampGlow' cx='" + LX + "' cy='" + (LT - 23) + "' r='70' fill='#ffd98a' opacity='0' filter='url(#nhBlur)'/>" +
    "<rect width='" + W + "' height='" + H + "' fill='url(#nhGrainP)' opacity='.07' style='mix-blend-mode:overlay'/>" +
    "<rect width='" + W + "' height='" + H + "' fill='url(#nhVig)'/>" +
    // HUD: day counter and clock
    "<g font-family='Oswald, Impact, sans-serif' fill='#c9a24c'>" +
      "<text x='64' y='118' font-size='64' letter-spacing='6' font-weight='600'>DAY 1</text>" +
      "<text id='nhClock' x='66' y='176' font-size='44' fill='#e9e4d8' letter-spacing='3'>06:00</text>" +
      "<circle cx='350' cy='94' r='34' fill='none' stroke='#3a3222' stroke-width='6'/>" +
      "<circle id='nhRing' cx='350' cy='94' r='34' fill='none' stroke='#d23a31' stroke-width='6' stroke-dasharray='213.6' stroke-dashoffset='213.6' transform='rotate(-90 350 94)' stroke-linecap='round'/>" +
      "<text x='350' y='105' font-size='30' text-anchor='middle' fill='#e9e4d8'>24</text>" +
    "</g>" +
    "<image href='logo-title.png' x='388' y='812' width='760' height='177' preserveAspectRatio='xMidYMid meet'/>" +
    "</svg>";

  var el = {};
  ["nhS0", "nhS1", "nhS2", "nhE0", "nhE1", "nhSun", "nhMoon", "nhStars", "nhDark", "nhWins", "nhKeeper", "nhBeam", "nhLampGlow", "nhLamp", "nhPara", "nhClock", "nhRing", "nhBirds", "nhFog", "nhShim", "nhCl1", "nhCl2", "nhCloudTint", "nhR1", "nhR2", "nhR2t", "nhTown", "nhHouses", "nhRoofs", "nhRefl", "nhBeamRefl", "nhSurf"].forEach(function (k) { el[k] = host.querySelector("#" + k); });

  // sky colours through the day: [hour, top, middle, horizon]
  var SKY = [
    [0, "#070c1a", "#121c34", "#1f2a44"], [4.5, "#0b0d1a", "#2a1622", "#4a1c1c"],
    [6, "#24121a", "#7a1d16", "#e2702c"], [8, "#3c4250", "#9a7f62", "#e0b072"],
    [12, "#4f6070", "#93979a", "#cdbf9f"], [16.5, "#44495a", "#8a7160", "#d49a5e"],
    [18.5, "#2a1210", "#8f2216", "#e0502a"], [20.5, "#0b0f1e", "#1a1a2e", "#2d2232"], [24, "#070c1a", "#121c34", "#1f2a44"]
  ];
  function hex(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function mixA(a, b, f) { return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; }
  function css(c) { return "rgb(" + (c[0] | 0) + "," + (c[1] | 0) + "," + (c[2] | 0) + ")"; }
  function sky(h) {
    for (var i = 0; i < SKY.length - 1; i++) if (h >= SKY[i][0] && h <= SKY[i + 1][0]) { var f = (h - SKY[i][0]) / (SKY[i + 1][0] - SKY[i][0]); f = f * f * (3 - 2 * f); return [1, 2, 3].map(function (k) { return mixA(hex(SKY[i][k]), hex(SKY[i + 1][k]), f); }); }
    return [1, 2, 3].map(function (k) { return hex(SKY[0][k]); });
  }
  function sm(a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  var DARK = [14, 14, 16];

  var DAY = 36000, t0 = null, on = true, raf = 0, START = 4; // starts at 04:00, just before dawn
  function frame(now) {
    raf = 0; if (!on) return;
    if (t0 === null) t0 = now;
    var ms = now - t0, h = (START + ms / DAY * 24) % 24;
    var night = Math.max(0, Math.min(1, h < 12 ? 1 - sm(5, 7.5, h) : sm(18.5, 20.5, h)));
    var c = sky(h);
    el.nhS0.setAttribute("stop-color", css(c[0])); el.nhS1.setAttribute("stop-color", css(c[1])); el.nhS2.setAttribute("stop-color", css(c[2]));
    // the sea takes the sky's horizon colour, darker
    el.nhE0.setAttribute("stop-color", css(mixA(c[2], [10, 14, 22], 0.45 + night * 0.3)));
    el.nhE1.setAttribute("stop-color", css(mixA(c[1], [6, 9, 14], 0.7)));
    // distant hills fade into the haze
    el.nhR1.setAttribute("fill", css(mixA(c[2], DARK, 0.45)));
    el.nhR2.setAttribute("fill", css(mixA(c[2], DARK, 0.68)));
    el.nhR2t.setAttribute("fill", css(mixA(c[2], DARK, 0.76)));
    el.nhHouses.setAttribute("fill", css(mixA(c[2], [40, 38, 36], 0.72)));
    el.nhRoofs.setAttribute("fill", css(mixA(c[2], [70, 24, 20], 0.7)));
    // sun from 05:30 to 19:00, moon through the night
    var sa = (h - 5.5) / 13.5, ma = ((h + 24 - 19) % 24) / 10.5, sx = 0, sy = 0, sunUp = 0, mx = 0, moonUp = 0;
    if (sa > 0 && sa < 1) { sx = 180 + sa * 1180; sy = HOR + 40 - Math.sin(sa * Math.PI) * 520; sunUp = Math.min(1, Math.sin(sa * Math.PI) * 3); el.nhSun.setAttribute("cx", sx); el.nhSun.setAttribute("cy", sy); el.nhSun.setAttribute("opacity", sunUp.toFixed(2)); } else el.nhSun.setAttribute("opacity", 0);
    if (ma > 0 && ma < 1) { mx = 1360 - ma * 1100; moonUp = Math.min(1, Math.sin(ma * Math.PI) * 3) * night; el.nhMoon.setAttribute("cx", mx); el.nhMoon.setAttribute("cy", HOR - 20 - Math.sin(ma * Math.PI) * 470); el.nhMoon.setAttribute("opacity", moonUp.toFixed(2)); } else el.nhMoon.setAttribute("opacity", 0);
    // the sun or moon's path on the water
    var low = sunUp ? Math.max(0, 1 - Math.sin(sa * Math.PI)) : 0;
    var flick = " scale(" + (1 + 0.06 * Math.sin(ms / 300)).toFixed(3) + " 1)";
    if (sunUp > 0.05) { el.nhRefl.setAttribute("transform", "translate(" + sx.toFixed(1) + " 0)" + flick); el.nhRefl.setAttribute("fill", "#ffc47a"); el.nhRefl.setAttribute("opacity", (sunUp * (0.35 + low * 0.55)).toFixed(2)); }
    else if (moonUp > 0.05) { el.nhRefl.setAttribute("transform", "translate(" + mx.toFixed(1) + " 0)" + flick); el.nhRefl.setAttribute("fill", "#cfd8ea"); el.nhRefl.setAttribute("opacity", (moonUp * 0.45).toFixed(2)); }
    else el.nhRefl.setAttribute("opacity", 0);
    el.nhStars.setAttribute("opacity", (night * (0.85 + 0.15 * Math.sin(ms / 400))).toFixed(2));
    el.nhDark.setAttribute("opacity", (night * 0.38).toFixed(2));
    el.nhCloudTint.setAttribute("opacity", (night * 0.35).toFixed(2));
    el.nhCl1.setAttribute("transform", "translate(" + (-((ms / 30) % (W * 1.5))).toFixed(1) + " 0)");
    el.nhCl2.setAttribute("transform", "translate(" + (-((ms / 55) % (W * 1.2))).toFixed(1) + " 0)");
    el.nhWins.setAttribute("opacity", (0.1 + night * 0.9).toFixed(2));
    el.nhKeeper.setAttribute("opacity", (0.15 + night * 0.85).toFixed(2));
    el.nhShim.setAttribute("opacity", (0.1 + (1 - night) * 0.22 + low * 0.2).toFixed(2));
    el.nhShim.setAttribute("transform", "translate(" + (Math.sin(ms / 2200) * 14).toFixed(1) + " 0)");
    el.nhFog.setAttribute("transform", "translate(" + (Math.sin(ms / 6000) * 120).toFixed(1) + " 0)");
    el.nhSurf.setAttribute("opacity", (0.15 + 0.3 * Math.max(0, Math.sin(ms / 900))).toFixed(2));
    // lighthouse: beam swings across the harbour, strongest at night
    var sw = Math.sin(ms / 1400), bo = night * (0.3 + 0.7 * Math.max(0, sw));
    el.nhBeam.setAttribute("opacity", bo.toFixed(2));
    el.nhBeam.setAttribute("transform", "rotate(" + (sw * 7).toFixed(2) + " " + LX + " " + (LT - 23) + ")");
    el.nhLampGlow.setAttribute("opacity", (night * (0.55 + 0.45 * Math.abs(sw))).toFixed(2));
    el.nhBeamRefl.setAttribute("opacity", (night * 0.35 * (0.6 + 0.4 * Math.abs(sw))).toFixed(2));
    el.nhLamp.setAttribute("opacity", (0.35 + night * 0.65).toFixed(2));
    // the survivor parachutes in at dawn (04:30 to 09:00) and lands on the hill
    var pf = (h - 4.5) / 4.5;
    if (pf > 0 && pf < 1) {
      var e = 1 - Math.pow(1 - pf, 1.6), px = 760 - e * 330 + Math.sin(pf * 9) * 18, py = -260 + e * 820, rot = Math.sin(pf * 9 + 1) * 6;
      el.nhPara.setAttribute("transform", "translate(" + px.toFixed(1) + " " + py.toFixed(1) + ") rotate(" + rot.toFixed(2) + ") scale(.9)");
      el.nhPara.setAttribute("opacity", Math.min(1, (1 - pf) * 8).toFixed(2));
    } else el.nhPara.setAttribute("opacity", 0);
    // crows cross in the morning and evening
    var bf = ((h + 24 - 7) % 24) / 3, bf2 = ((h + 24 - 17) % 24) / 3, b = bf < 1 ? bf : bf2 < 1 ? 1 - bf2 : -1;
    if (b >= 0) { el.nhBirds.setAttribute("opacity", "1"); el.nhBirds.setAttribute("transform", "translate(" + (-120 + b * 1800).toFixed(0) + " " + (260 + Math.sin(b * 8) * 30).toFixed(0) + ") scale(" + (1 + 0.15 * Math.sin(ms / 160)).toFixed(2) + " 1)"); } else el.nhBirds.setAttribute("opacity", "0");
    // clock
    var hh = Math.floor(h), mm = Math.floor((h - hh) * 60 / 15) * 15;
    el.nhClock.textContent = (hh < 10 ? "0" : "") + hh + ":" + (mm < 10 ? "0" : "") + mm;
    el.nhRing.setAttribute("stroke-dashoffset", (213.6 * (1 - ((h - START + 24) % 24) / 24)).toFixed(1));
    raf = requestAnimationFrame(frame);
  }
  function start() { on = true; if (!raf) raf = requestAnimationFrame(frame); }
  if (reduce) { START = 6.6; DAY = 1e12; }
  if ("IntersectionObserver" in window) new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) start(); else on = false; }); }).observe(host);
  start();
})();
