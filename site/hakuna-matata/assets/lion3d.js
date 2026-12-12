/* Solle 3D — hypersöt chibi-lejonunge, procedural low-poly WebGL.
   Egen motor (ingen CDN, fungerar offline i PWA:n). Samma modell/logik
   är portad till Android (Lion3DRenderer.java, OpenGL ES).
   Originaldesign: överdimensionerat huvud, knubbig kropp, korta ben,
   stora tassar, enorma glittrande ögon, blush, hjärtnos och fluffig
   regnbågsman som en sol. Inga filmreferenser.
   Ren logik (buildParts m.m.) testas i Node. */
(function (root) {
  'use strict';

  var MANE = ['#fb923c', '#f472b6', '#a78bfa', '#38bdf8', '#4ade80', '#facc15'];
  var MANE_PASTEL = ['#fdba74', '#f9a8d4', '#c4b5fd', '#7dd3fc', '#86efac', '#fde68a'];
  var FUR = '#f7b955', FUR_LIGHT = '#ffd98a', FUR_DARK = '#e8930c', FAR = '#d97706',
      CREAM = '#fff6e5', PINK = '#f9a8d4', BLUSH = '#fb7185', NOSE = '#ec4899',
      INK = '#3b1d0a', WHITE = '#ffffff';

  function hexRgb(h) {
    return [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255,
            parseInt(h.slice(5, 7), 16) / 255];
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  /* Gångarter — samma fasförskjutningar som 2D-motorn (lion.js).
     Ben: [fram-nära, fram-bortre, bak-nära, bak-bortre]. */
  var GAITS = {
    walk:   { offsets: [0, 0.5, 0.75, 0.25], stride: 13, lift: 8,  bob: 2.4, pitch: 0.03 },
    trot:   { offsets: [0, 0.5, 0.5, 0],     stride: 18, lift: 13, bob: 4.6, pitch: 0.05 },
    gallop: { offsets: [0, 0.14, 0.52, 0.66], stride: 27, lift: 21, bob: 9,  pitch: 0.16 }
  };
  function legPhase(gait, leg, phase) {
    var g = GAITS[gait] || GAITS.trot;
    var p = (phase + g.offsets[leg]) % 1;
    return p < 0 ? p + 1 : p;
  }
  function footSwing(gait, leg, phase) {
    var g = GAITS[gait] || GAITS.trot;
    var th = legPhase(gait, leg, phase) * Math.PI * 2;
    return { x: Math.cos(th) * g.stride,
             lift: Math.pow(Math.max(0, Math.sin(th)), 0.75) * g.lift };
  }

  /* ---------- Delbyggare (ren logik) ----------
     Lokala koordinater: x framåt (huvudet +x), y upp, z sida. Mark y=0.
     Enhet ~ samma som 2D-motorn (size 150). */
  function part(list, mesh, x, y, z, sx, sy, sz, color, rot, alpha, shine) {
    list.push({ mesh: mesh, pos: [x, y, z], scale: [sx, sy, sz],
      rot: rot || [0, 0, 0], color: hexRgb(color),
      alpha: alpha == null ? 1 : alpha, shine: shine || 0 });
  }
  /* Cylinder mellan två punkter (ben, svans, hals). */
  function limb(list, a, b, r, color) {
    var dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    var len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    var rz = Math.atan2(-dx, dy);
    var rx = Math.atan2(dz, Math.sqrt(dx * dx + dy * dy));
    part(list, 'cyl', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2,
      r, len, r, color, [rx, 0, rz]);
    return len;
  }
  function ikKnee(hip, foot, l1, l2, bend) {
    var dx = foot[0] - hip[0], dy = foot[1] - hip[1];
    var d = Math.sqrt(dx * dx + dy * dy);
    var maxD = (l1 + l2) * 0.999;
    if (d > maxD) { dx *= maxD / d; dy *= maxD / d; d = maxD; }
    if (d < 1) d = 1;
    var a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    var h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    var mx = hip[0] + dx * a / d, my = hip[1] + dy * a / d;
    return [mx + bend * (-dy / d) * h, my + bend * (dx / d) * h, hip[2]];
  }

  /* Bygg alla 3D-delar för ett lejon-state (från lion.js-motorn).
     opts: {camAmount} hur mycket han vänder ansiktet mot kameran. */
  function buildParts(lion, opts) {
    opts = opts || {};
    var pose = lion.pose, t = lion.t, beh = lion.behavior;
    var parts = [];
    var gait = GAITS[lion.gait] || GAITS.trot;
    var moving = lion.speed > 14 && lion.y === 0;
    var bob = 0, pitch = pose.pitch * 0.8;
    if (moving) {
      bob = Math.abs(Math.sin(lion.phase * Math.PI * 2)) * gait.bob;
      pitch += Math.sin(lion.phase * Math.PI * 2 + 0.7) * gait.pitch;
    }
    if (lion.y > 0) pitch += clamp(-lion.vy / 1100, -0.3, 0.38);
    if (beh === 'dance') bob = Math.abs(Math.sin(t * 7)) * 10;
    if (beh === 'spin') bob = Math.abs(Math.sin(t * 9)) * 7;
    var breathe = Math.sin(t * (beh === 'sleep' ? 1.1 : 2.3)) * 0.02;
    var bodyY = pose.bodyY * 0.92 + bob;         /* chibi: lägre, knubbigare */
    var squash = lion.squash || 0;
    var roll = 0;                                 /* rulla på rygg */
    if (beh === 'roll') roll = Math.sin(clamp(lion.tState / Math.max(0.1, lion.dur), 0, 1) * Math.PI * 2) * 0.9;
    var happy = ['dance', 'pet', 'roar', 'jump', 'spin', 'roll', 'chaseBall', 'chaseButterfly'].indexOf(beh) >= 0
      || (lion.meters && lion.meters.gladje >= 75 && moving);
    var heartEyes = beh === 'pet' || (beh === 'dance' && Math.sin(t * 3.5) > 0.3);

    /* Kropp — liten och knubbig, stor mage */
    var bx = 0, by = bodyY;
    part(parts, 'sphere', bx, by, 0, 46 * (1 + squash * 0.4), 29 * (1 - squash * 0.7 + breathe), 27, FUR, [roll, 0, pitch]);
    part(parts, 'sphere', bx + 24, by + 3, 0, 30, 27, 25, FUR_LIGHT, [roll, 0, pitch]);      /* bröst */
    part(parts, 'sphere', bx - 26, by + 2, 0, 29, 27, 25, FUR, [roll, 0, pitch]);            /* rumpa */
    part(parts, 'sphere', bx + 2, by - 13, 0, 36, 20, 22, CREAM, [roll, 0, pitch]);          /* ljus mage */
    /* mjuka fläckar på flankerna */
    part(parts, 'sphere', bx - 8, by + 12, 24, 13, 9, 5, FUR_DARK, [0.4, 0, 0.3], 0.55);
    part(parts, 'sphere', bx - 20, by + 4, -24, 11, 8, 5, FUR_DARK, [-0.4, 0, -0.2], 0.55);

    /* Svans — fluffig regnbågstofs, viftar snabbt vid glädje */
    var wag = Math.sin(t * (happy ? 11 : 3.2)) * (happy ? 13 : 6);
    var tailPts = [];
    for (var i = 0; i < lion.tail.length; i++) {
      var tp = lion.tail[i];
      tailPts.push([tp.x * 0.92, -tp.y * 0.92 + bob * 0.4, Math.sin(t * (happy ? 11 : 3.2) - i * 0.7) * (3 + i * 2.2) + wag * i * 0.16]);
    }
    var tailBase = [-40, by + 6, 0];
    var prev = tailBase;
    for (i = 0; i < tailPts.length; i++) {
      limb(parts, prev, tailPts[i], 5.2 - i * 0.45, FUR_DARK);
      prev = tailPts[i];
    }
    var tuft = tailPts[tailPts.length - 1];
    for (i = 0; i < 7; i++) {
      var ta = i / 7 * Math.PI * 2 + t * (happy ? 3 : 1);
      part(parts, 'cone', tuft[0] - 4 + Math.cos(ta) * 3, tuft[1] + Math.sin(ta) * 6, tuft[2] + Math.cos(ta * 1.3) * 6,
        6.5, 17, 6.5, MANE[i % 6], [Math.sin(ta) * 0.9, 0, 1.9 + Math.cos(ta) * 0.5]);
    }
    part(parts, 'sphere', tuft[0] - 3, tuft[1], tuft[2], 9, 9, 9, MANE_PASTEL[1]);

    /* Ben — korta, stora mjuka tassar med trampdynor */
    var legDefs = [
      { hip: [30, by - 12, 15], base: [36, 0, 16], bend: -1, front: true },
      { hip: [30, by - 12, -15], base: [36, 0, -16], bend: -1, front: true },
      { hip: [-30, by - 11, 15], base: [-33, 0, 16], bend: 1, front: false },
      { hip: [-30, by - 11, -15], base: [-33, 0, -16], bend: 1, front: false }
    ];
    var mode = pose.legMode;
    legDefs.forEach(function (a, leg) {
      var foot = [a.base[0], a.base[1], a.base[2]];
      if (beh === 'turn' || beh === 'spin') {
        var tp2 = Math.sin(t * (beh === 'spin' ? 11 : 9) + leg * 1.7);
        foot[1] += Math.max(0, tp2) * 11; foot[0] += Math.cos(t * 9 + leg) * 6;
      } else if (beh === 'roll') {
        var rp = Math.sin(t * 8 + leg * 1.9);
        foot = [a.hip[0] + rp * 12, by + 26 + Math.cos(t * 8 + leg) * 9, a.base[2] * 1.25];
      } else if (moving || (lion.y > 0 && beh !== 'drag' && beh !== 'fall')) {
        var ft = footSwing(lion.gait, leg, lion.phase);
        foot[0] = a.base[0] + ft.x; foot[1] = ft.lift + (lion.y > 0 ? 8 : 0);
      } else if (beh === 'beg') {
        foot = a.front ? [a.hip[0] + 18 + Math.sin(t * 6 + leg * 3) * 4, 32 + Math.cos(t * 6 + leg * 3) * 5, a.base[2]]
                       : [a.hip[0] + 34, 2, a.base[2] * 1.3];
      } else if (mode === 'sit' || mode === 'wash' || mode === 'bath') {
        foot = a.front ? [a.base[0] + 5, 0, a.base[2]] : [a.hip[0] + 34, 2, a.base[2] * 1.3];
        if (mode === 'wash' && leg === 0) {
          var lick = Math.sin(t * 6.2);
          foot = [52 + lick * 5, 34 + Math.abs(lick) * 10, 17];
        }
      } else if (mode === 'lie') {
        foot = a.front ? [a.hip[0] + 38, 2, a.base[2]] : [a.hip[0] + 32, 2, a.base[2] * 1.25];
      } else if (mode === 'stretch') {
        foot = a.front ? [a.hip[0] + 50, 1, a.base[2]] : [a.base[0] - 9, 0, a.base[2]];
      } else if (mode === 'dance') {
        if (a.front) {
          var w = Math.sin(t * 7 + (leg === 0 ? 0 : Math.PI));
          foot = [(leg === 0 ? 58 : 24) + w * 12, 66 + Math.cos(t * 7 + leg) * 14, a.base[2] * 1.5];
        } else {
          foot = [a.base[0] + Math.sin(t * 7 + leg * 2) * 7,
                  Math.max(0, Math.sin(t * 7 + leg * 2.4)) * 7, a.base[2]];
        }
      } else if (mode === 'dangle') {
        foot = [a.base[0] + Math.sin(t * 5.2 + leg * 1.7) * 11,
                -15 + Math.cos(t * 4.3 + leg) * 5, a.base[2]];
      } else if (beh === 'sneeze') {
        foot = [a.base[0], Math.max(0, Math.sin(clamp(lion.tState / 0.9, 0, 1) * Math.PI)) * 6, a.base[2]];
      }
      var knee = ikKnee(a.hip, foot, 27, 27, a.bend);
      var col = a.base[2] > 0 ? FUR : FAR;
      if (!a.front) part(parts, 'sphere', a.hip[0] - 2, a.hip[1] + 4, a.hip[2], 19, 21, 13, col, [0, 0, pitch]);
      limb(parts, a.hip, knee, 9.5, col);
      limb(parts, knee, foot, 7.5, col);
      /* stor mjuk tass + rosa trampdynor */
      part(parts, 'sphere', foot[0] + 3, foot[1] + 4, foot[2], 12.5, 8, 11, FUR_LIGHT);
      part(parts, 'sphere', foot[0] + 6, foot[1] + 1.5, foot[2], 7, 3.4, 6.4, PINK);
      part(parts, 'sphere', foot[0] + 11, foot[1] + 3, foot[2] - 5, 3.2, 2.6, 3, PINK);
      part(parts, 'sphere', foot[0] + 11, foot[1] + 3, foot[2] + 5, 3.2, 2.6, 3, PINK);
    });

    /* Huvud — överdimensionerat, runt, hypersött */
    var nod = moving ? Math.sin(lion.phase * Math.PI * 4) * 3.2 : Math.sin(t * 2.3) * 1.4;
    var headX = pose.headX * 0.86, headY = -pose.headY * 0.94 + bob + nod;
    if (beh === 'sneeze') {
      var sp = clamp(lion.tState / 0.9, 0, 1);
      headY += Math.sin(sp * Math.PI) * -7; headX += Math.sin(sp * Math.PI * 2) * 5;
    }
    if (beh === 'beg') { headY += 7; headX -= 6; }
    var headPitch = pose.headPitch + pitch * 0.5;
    var puff = pose.puff * (lion.maneScale || 1);
    var maneLag = (lion.maneLag || 0) * 22;

    /* Fluffig regnbågsman som pastellmoln/sol — två lager koner + molnklot */
    var maneCx = headX - 13, maneCy = headY + 2;
    var ring1 = 16, ring2 = 12;
    for (i = 0; i < ring2; i++) {
      var a2 = i / ring2 * Math.PI * 2 + 0.26 + Math.sin(t * 2 + i) * 0.05;
      var len2 = 48 * puff * (1 + Math.sin(t * 3 + i * 1.3) * 0.07);
      part(parts, 'cone',
        maneCx - 9 + maneLag * 0.5, maneCy + Math.cos(a2) * (34 + len2 * 0.30), Math.sin(a2) * (34 + len2 * 0.30),
        15, len2, 15, MANE[i % 6], [a2, 0, 0]);
    }
    for (i = 0; i < ring1; i++) {
      var a1 = i / ring1 * Math.PI * 2 + Math.sin(t * 2.6 + i * 0.9) * 0.06;
      var len1 = 42 * puff * (1 + Math.sin(t * 3.6 + i * 1.7) * 0.09);
      part(parts, 'cone',
        maneCx + maneLag, maneCy + Math.cos(a1) * (33 + len1 * 0.30), Math.sin(a1) * (33 + len1 * 0.30),
        14, len1, 14, MANE_PASTEL[i % 6], [a1, 0, 0]);
      /* molnklot vid manens bas */
      part(parts, 'sphere',
        maneCx + 3 + maneLag * 0.7, maneCy + Math.cos(a1 + 0.2) * 38, Math.sin(a1 + 0.2) * 38,
        15.5, 15.5, 15.5, MANE_PASTEL[(i + 2) % 6]);
    }

    for (i = 0; i < 12; i++) {
      var a3 = i / 12 * Math.PI * 2 + 0.5 + Math.sin(t * 3 + i) * 0.05;
      part(parts, 'sphere', maneCx + 12 + maneLag * 0.6,
        maneCy + Math.cos(a3) * 36, Math.sin(a3) * 36,
        13, 13, 13, MANE_PASTEL[(i + 4) % 6]);
    }
    /* Ansikte */
    part(parts, 'sphere', headX, headY, 0, 37, 35, 34, FUR_LIGHT, [0, 0, headPitch]);
    part(parts, 'sphere', headX + 17, headY - 13, 0, 21, 15, 20, CREAM, [0, 0, headPitch]); /* nosparti */
    part(parts, 'sphere', headX + 10, headY - 20, 13, 13, 10, 11, CREAM);                    /* kinder */
    part(parts, 'sphere', headX + 10, headY - 20, -13, 13, 10, 11, CREAM);
    /* blush */
    var blushA = happy || beh === 'pet' || beh === 'beg' ? 0.85 : 0.5;
    part(parts, 'sphere', headX + 19, headY - 9, 24, 10, 6.5, 4, BLUSH, [0.5, 0, 0], blushA);
    part(parts, 'sphere', headX + 19, headY - 9, -24, 10, 6.5, 4, BLUSH, [-0.5, 0, 0], blushA);
    /* hjärtnos */
    part(parts, 'sphere', headX + 34, headY - 6, 4.4, 6.4, 5.6, 5, NOSE, [0, 0, 0], 1, 0.7);
    part(parts, 'sphere', headX + 34, headY - 6, -4.4, 6.4, 5.6, 5, NOSE, [0, 0, 0], 1, 0.7);
    part(parts, 'cone', headX + 33, headY - 12, 0, 6.8, 9, 7.5, NOSE, [0, 0, Math.PI], 1, 0.7);
    part(parts, 'sphere', headX + 37, headY - 3.4, 3, 2.2, 1.6, 2, WHITE, null, 0.9, 1);      /* nosglans */
    /* mun: :3 / w vid pepp, öppen vid ryt/gäsp */
    var mouth = pose.mouth;
    if (mouth > 0.35) {
      part(parts, 'sphere', headX + 27, headY - 21 - mouth * 4, 0, 12, 6 + mouth * 8, 11, '#9d174d', [0, 0, headPitch]);
      part(parts, 'sphere', headX + 29, headY - 24 - mouth * 4, 0, 8, 4, 7, '#f472b6');
      part(parts, 'cone', headX + 33, headY - 17, 6, 2.6, 6, 2.6, WHITE, [0, 0, Math.PI]);
      part(parts, 'cone', headX + 33, headY - 17, -6, 2.6, 6, 2.6, WHITE, [0, 0, Math.PI]);
    } else {
      var mw = beh === 'beg' ? 3.4 : 4.6;
      part(parts, 'sphere', headX + 31, headY - 18, mw, 4.6, 3, 4.6, INK, null, 0.85);
      part(parts, 'sphere', headX + 31, headY - 18, -mw, 4.6, 3, 4.6, INK, null, 0.85);
      part(parts, 'sphere', headX + 33.5, headY - 16.4, 0, 3.4, 2.6, 3.4, INK, null, 0.85);
    }
    /* öron — små, runda, rosa inneröra, vickar */
    var twitch = lion.earTwitch > 0 ? Math.sin(t * 34) * 0.35 : 0;
    [1, -1].forEach(function (s) {
      var ex = headX - 8, ey = headY + 31, ez = s * 23;
      part(parts, 'sphere', ex, ey, ez, 12.5, 12.5, 7, FUR_DARK, [s * (0.5 + twitch), 0, -0.25]);
      part(parts, 'sphere', ex + 4, ey, ez + s * 4.5, 8, 8, 4, PINK, [s * 0.5, 0, -0.25]);
    });
    /* enorma glittrande ögon */
    var eyeOpen = pose.eye * (lion.blink > 0 ? 0.08 : 1);
    if (beh === 'beg') eyeOpen = Math.max(eyeOpen, 1.18);
    var lookX = clamp(lion.lookX || 0, -1, 1), lookY = clamp(lion.lookY || 0, -1, 1);
    [1, -1].forEach(function (s) {
      var ex2 = headX + 26 + lookX * 2.5, ey2 = headY + 7 + lookY * 3, ez2 = s * 16.5;
      if (heartEyes) {
        part(parts, 'sphere', ex2, ey2 + 2.6, ez2 + 3.4, 5.4, 5.4, 4, '#ec4899', null, 1, 0.6);
        part(parts, 'sphere', ex2, ey2 + 2.6, ez2 - 3.4, 5.4, 5.4, 4, '#ec4899', null, 1, 0.6);
        part(parts, 'cone', ex2, ey2 - 3.4, ez2, 6.4, 10, 5.4, '#ec4899', [0, 0, Math.PI], 1, 0.6);
      } else {
        part(parts, 'sphere', ex2, ey2, ez2, 8.6, 10.5 * Math.max(0.12, eyeOpen), 8.6, '#2a1503', null, 1, 0.9);
        part(parts, 'sphere', ex2 + 3.4, ey2 + 4.4 * eyeOpen, ez2 + s * 2.6, 3.9, 3.9, 3.9, WHITE, null, 1, 1);
        part(parts, 'sphere', ex2 + 4.6, ey2 - 2.6, ez2 - s * 2.2, 1.9, 1.9, 1.9, WHITE, null, 0.95, 1);
        if (happy) part(parts, 'sphere', ex2 + 5.4, ey2 + 7.6, ez2 - s * 4.6, 1.7, 1.7, 1.7, '#fde68a', null, 1, 1);
      }
      /* långa ögonfransar */
      for (var l = 0; l < 3; l++) {
        var la = -0.5 + l * 0.5;
        limb(parts,
          [ex2 + 4, ey2 + 8.6 * eyeOpen, ez2 + s * (2 + l * 3.4)],
          [ex2 + 8.5, ey2 + 13.5 * eyeOpen + la * 2, ez2 + s * (5 + l * 4.4)],
          1.15, INK);
      }
      /* ögonbryn */
      limb(parts, [headX + 24, headY + 19, s * 9], [headX + 27, headY + 20.5, s * 21], 1.7, FUR_DARK);
    });
    /* morrhår */
    [1, -1].forEach(function (s) {
      for (var wI = 0; wI < 3; wI++) {
        limb(parts,
          [headX + 30, headY - 11 + wI * 3.4, s * 9],
          [headX + 44, headY - 13 + wI * 5.5, s * 26], 0.55, WHITE);
      }
    });
    /* liten hårtofs på hjässan */
    part(parts, 'cone', headX - 2, headY + 40, 0, 7, 17, 7, MANE_PASTEL[1], [0.2, 0, -0.5]);
    part(parts, 'cone', headX + 6, headY + 38, 5, 6, 14, 6, MANE_PASTEL[4], [-0.3, 0, -0.9]);

    return { parts: parts, head: [headX, headY, 0], bodyY: by, happy: happy, heartEyes: heartEyes };
  }

  /* Partiklar + boll + fjäril som 3D-delar/punkter */
  function buildExtras(lion) {
    var parts = [], points = [];
    function pts(arr, colorFn, sizeMul) {
      arr.forEach(function (p) {
        var a = clamp(1 - p.t / p.life, 0, 1);
        points.push({ pos: [lion.x + p.x, -p.y, 14], size: p.s * (sizeMul || 1),
          color: hexRgb(colorFn(p)), alpha: a });
      });
    }
    pts(lion.hearts, function (p) { return p.c; }, 1.5);
    pts(lion.dust, function () { return '#fde68a'; }, 1.6);
    pts(lion.bubbles, function () { return '#bae6fd'; }, 1.3);
    pts(lion.notes, function () { return '#a78bfa'; }, 1.4);
    pts(lion.zzz, function () { return '#c4b5fd'; }, 1.5);
    if (lion.behavior === 'spin') {
      for (var i = 0; i < 6; i++) {
        var a = lion.t * 6 + i / 6 * Math.PI * 2;
        points.push({ pos: [lion.x + Math.cos(a) * 44, 118 + Math.sin(a * 2) * 7, 20],
          size: 9, color: hexRgb('#fde68a'), alpha: 0.95 });
      }
    }
    if (lion.behavior === 'sleep') {
      var bub = 5 + Math.sin(lion.t * 2.2) * 2.4;
      part(parts, 'sphere', lion.x + lion.dir * 66, 46, 16, bub, bub, bub, '#bae6fd', null, 0.45, 1);
    }
    if (lion.roarRing > 0) {
      var rr = 26 + lion.roarRing * 95;
      part(parts, 'ring', lion.x + lion.dir * 62, 82, 10, rr, rr, 3.2, '#f472b6',
        [0, Math.PI / 2, 0], clamp(0.75 - lion.roarRing * 0.7, 0, 0.75));
    }
    if (lion.ball.active) {
      var b = lion.ball;
      part(parts, 'sphere', b.x, b.y + 4, 6, 15, 15, 15, '#a3e635', [0, 0, b.spin], 1, 0.35);
      part(parts, 'ring', b.x, b.y + 4, 6, 15.4, 15.4, 3.4, WHITE, [0.7, b.spin, 0]);
      part(parts, 'ring', b.x, b.y + 4, 6, 15.4, 15.4, 3.4, '#ec4899', [1.9, -b.spin, 0.8]);
    }
    if (lion.butterfly.active) {
      var bf = lion.butterfly;
      var flap = Math.sin(bf.t * 26) * 0.95;
      part(parts, 'cyl', bf.x, bf.y, 18, 2.6, 17, 2.6, INK, [0, 0, Math.PI / 2.4]);
      part(parts, 'sphere', bf.x - 3, bf.y + 6, 18 + 13, 13, 3, 15, '#f472b6', [flap, 0, 0.4], 0.92, 0.4);
      part(parts, 'sphere', bf.x - 3, bf.y + 6, 18 - 13, 13, 3, 15, '#a78bfa', [-flap, 0, 0.4], 0.92, 0.4);
      part(parts, 'sphere', bf.x - 10, bf.y - 2, 18 + 10, 9, 2.6, 11, '#38bdf8', [flap, 0, -0.3], 0.9, 0.4);
      part(parts, 'sphere', bf.x - 10, bf.y - 2, 18 - 10, 9, 2.6, 11, '#facc15', [-flap, 0, -0.3], 0.9, 0.4);
    }
    return { parts: parts, points: points };
  }

  /* ================= WebGL-renderare ================= */
  var VS = [
    'attribute vec3 aPos; attribute vec3 aNorm;',
    'uniform mat4 uMVP; uniform mat4 uModel;',
    'varying vec3 vNorm; varying vec3 vWorld;',
    'void main(){ vec4 w = uModel * vec4(aPos,1.0); vWorld = w.xyz;',
    ' vNorm = normalize(mat3(uModel) * aNorm);',
    ' gl_Position = uMVP * vec4(aPos,1.0); }'
  ].join('\n');
  var FS = [
    'precision mediump float;',
    'uniform vec3 uColor; uniform float uAlpha; uniform float uShine; uniform vec3 uCam;',
    'varying vec3 vNorm; varying vec3 vWorld;',
    'void main(){',
    ' vec3 n = normalize(vNorm);',
    ' vec3 l = normalize(vec3(0.45, 0.85, 0.65));',
    ' float diff = max(dot(n,l), 0.0);',
    ' float hemi = 0.5 + 0.5 * n.y;',
    ' vec3 v = normalize(uCam - vWorld);',
    ' float spec = pow(max(dot(reflect(-l,n), v), 0.0), 42.0) * (0.12 + uShine * 0.85);',
    ' float rim = pow(1.0 - max(dot(n,v),0.0), 3.0);',
    ' vec3 col = uColor * (0.42 + 0.34 * hemi + 0.52 * diff);',
    ' col += vec3(1.0,0.82,0.9) * rim * 0.30;',
    ' col += vec3(1.0) * spec;',
    ' gl_FragColor = vec4(col, uAlpha); }'
  ].join('\n');
  var PVS = [
    'attribute vec3 aPos; attribute vec3 aColor; attribute float aSize; attribute float aAlpha;',
    'uniform mat4 uVP; varying vec3 vC; varying float vA;',
    'void main(){ vC=aColor; vA=aAlpha; vec4 p=uVP*vec4(aPos,1.0);',
    ' gl_PointSize = aSize * 320.0 / max(1.0,-p.z); gl_Position=p; }'
  ].join('\n');
  var PFS = [
    'precision mediump float; varying vec3 vC; varying float vA;',
    'void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d);',
    ' float a = smoothstep(0.5, 0.12, r) * vA;',
    ' if(a < 0.01) discard; gl_FragColor = vec4(vC, a); }'
  ].join('\n');

  function matIdentity() { return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; }
  function matMul(a, b) {
    var o = new Array(16);
    for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  }
  function matPerspective(fov, aspect, near, far) {
    var f = 1 / Math.tan(fov / 2), nf = 1 / (near - far);
    return [f / aspect,0,0,0, 0,f,0,0, 0,0,(far + near) * nf,-1, 0,0,2 * far * near * nf,0];
  }
  function matCompose(px, py, pz, rx, ry, rz, sx, sy, sz) {
    var cx = Math.cos(rx), sxr = Math.sin(rx), cy = Math.cos(ry), syr = Math.sin(ry),
        cz = Math.cos(rz), szr = Math.sin(rz);
    var m = matIdentity();
    m = matMul(m, [1,0,0,0, 0,1,0,0, 0,0,1,0, px,py,pz,1]);
    m = matMul(m, [cy,0,-syr,0, 0,1,0,0, syr,0,cy,0, 0,0,0,1]);
    m = matMul(m, [cz,szr,0,0, -szr,cz,0,0, 0,0,1,0, 0,0,0,1]);
    m = matMul(m, [1,0,0,0, 0,cx,sxr,0, 0,-sxr,cx,0, 0,0,0,1]);
    m = matMul(m, [sx,0,0,0, 0,sy,0,0, 0,0,sz,0, 0,0,0,1]);
    return m;
  }

  function buildMesh(kind) {
    var pos = [], norm = [], idx = [], i, j;
    function quad(a, b, c, d) { idx.push(a, b, c, a, c, d); }
    if (kind === 'sphere') {
      var lat = 13, lon = 18;
      for (i = 0; i <= lat; i++) {
        var th = i / lat * Math.PI, y = Math.cos(th), r = Math.sin(th);
        for (j = 0; j <= lon; j++) {
          var ph = j / lon * Math.PI * 2;
          var x = r * Math.cos(ph), z = r * Math.sin(ph);
          pos.push(x, y, z); norm.push(x, y, z);
        }
      }
      for (i = 0; i < lat; i++) for (j = 0; j < lon; j++) {
        var a = i * (lon + 1) + j, b = a + lon + 1;
        quad(a, b, b + 1, a + 1);
      }
    } else if (kind === 'cone') {
      var seg = 11;
      pos.push(0, 0.5, 0); norm.push(0, 1, 0);
      for (i = 0; i <= seg; i++) {
        var a3 = i / seg * Math.PI * 2, x3 = Math.cos(a3), z3 = Math.sin(a3);
        pos.push(x3, -0.5, z3); norm.push(x3 * 0.83, 0.55, z3 * 0.83);
      }
      for (i = 0; i < seg; i++) idx.push(0, i + 2, i + 1);
      var bc = pos.length / 3;
      pos.push(0, -0.5, 0); norm.push(0, -1, 0);
      for (i = 0; i < seg; i++) idx.push(bc, i + 1, i + 2);
    } else if (kind === 'cyl') {
      var seg2 = 11;
      for (i = 0; i <= seg2; i++) {
        var a4 = i / seg2 * Math.PI * 2, x4 = Math.cos(a4), z4 = Math.sin(a4);
        pos.push(x4, 0.5, z4); norm.push(x4, 0, z4);
        pos.push(x4, -0.5, z4); norm.push(x4, 0, z4);
      }
      for (i = 0; i < seg2; i++) quad(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      var tc = pos.length / 3; pos.push(0, 0.5, 0); norm.push(0, 1, 0);
      var bc2 = pos.length / 3; pos.push(0, -0.5, 0); norm.push(0, -1, 0);
      for (i = 0; i < seg2; i++) {
        idx.push(tc, i * 2 + 2, i * 2);
        idx.push(bc2, i * 2 + 1, i * 2 + 3);
      }
    } else if (kind === 'ring') {
      var seg3 = 26;
      for (i = 0; i <= seg3; i++) {
        var a5 = i / seg3 * Math.PI * 2, x5 = Math.cos(a5), y5 = Math.sin(a5);
        pos.push(x5, y5, 0); norm.push(0, 0, 1);
        pos.push(x5 * 0.86, y5 * 0.86, 0); norm.push(0, 0, 1);
      }
      for (i = 0; i < seg3; i++) quad(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    } else { /* circle (skugga) */
      var seg4 = 22;
      pos.push(0, 0, 0); norm.push(0, 1, 0);
      for (i = 0; i <= seg4; i++) {
        var a6 = i / seg4 * Math.PI * 2;
        pos.push(Math.cos(a6), 0, Math.sin(a6)); norm.push(0, 1, 0);
      }
      for (i = 0; i < seg4; i++) idx.push(0, i + 2, i + 1);
    }
    return { pos: pos, norm: norm, idx: idx };
  }

  function compile(gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return null;
    return s;
  }
  function program(gl, vs, fs) {
    var p = gl.createProgram();
    var a = compile(gl, gl.VERTEX_SHADER, vs), b = compile(gl, gl.FRAGMENT_SHADER, fs);
    if (!a || !b) return null;
    gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
    return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
  }

  function createRenderer(canvas) {
    var gl = null;
    try {
      gl = canvas.getContext('webgl', { alpha: true, antialias: true, depth: true }) ||
           canvas.getContext('experimental-webgl', { alpha: true, antialias: true });
    } catch (e) { gl = null; }
    if (!gl) return null;
    var prog = program(gl, VS, FS), pprog = program(gl, PVS, PFS);
    if (!prog || !pprog) return null;
    var meshes = {};
    ['sphere', 'cone', 'cyl', 'ring', 'circle'].forEach(function (kind) {
      var m = buildMesh(kind);
      var pb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pb);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.pos), gl.STATIC_DRAW);
      var nb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, nb);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.norm), gl.STATIC_DRAW);
      var ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(m.idx), gl.STATIC_DRAW);
      meshes[kind] = { pb: pb, nb: nb, ib: ib, count: m.idx.length };
    });
    var loc = {
      pos: gl.getAttribLocation(prog, 'aPos'), norm: gl.getAttribLocation(prog, 'aNorm'),
      mvp: gl.getUniformLocation(prog, 'uMVP'), model: gl.getUniformLocation(prog, 'uModel'),
      color: gl.getUniformLocation(prog, 'uColor'), alpha: gl.getUniformLocation(prog, 'uAlpha'),
      shine: gl.getUniformLocation(prog, 'uShine'), cam: gl.getUniformLocation(prog, 'uCam')
    };
    var ploc = {
      pos: gl.getAttribLocation(pprog, 'aPos'), color: gl.getAttribLocation(pprog, 'aColor'),
      size: gl.getAttribLocation(pprog, 'aSize'), alpha: gl.getAttribLocation(pprog, 'aAlpha'),
      vp: gl.getUniformLocation(pprog, 'uVP')
    };
    var trail = [], camAmt = 0.55, lastT = 0;

    /* Rita lejonet. w/h i CSS-px, groundY = markens y från toppen. */
    function draw(lion, groundY, w, h) {
      var dpr = Math.min(2, root.devicePixelRatio || 1);
      var pw = Math.round(w * dpr), ph = Math.round(h * dpr);
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
      gl.viewport(0, 0, pw, ph);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      var u = lion.size / 150;
      var groundWorldY = h - groundY;
      /* Kamera: perspektiv med lätt svaj — 3D-känslan ska synas direkt */
      var dist = Math.max(w, h) * 1.55;
      var sway = Math.sin(lion.t * 0.55) * w * 0.022;
      var camX = w / 2 + sway, camY = h * 0.52 + Math.sin(lion.t * 0.8) * 4;
      var fov = 2 * Math.atan((h / 2) / dist);
      var proj = matPerspective(fov, w / h, dist * 0.2, dist * 3);
      var view = matCompose(-camX, -camY, -dist, 0, 0, 0, 1, 1, 1);
      var vp = matMul(proj, view);

      /* Vänd ansiktet mot kameran vid lugna/gulliga beteenden */
      var wantCam = ['idle', 'sit', 'pet', 'roar', 'dance', 'beg', 'wash', 'yawn', 'spin'].indexOf(lion.behavior) >= 0 ? 1 : 0.18;
      var dt = clamp(lion.t - lastT, 0, 0.05); lastT = lion.t;
      camAmt = lerp(camAmt, wantCam, 1 - Math.exp(-dt * 3.2));
      var yaw = -(1 - lion.facing) / 2 * Math.PI - lion.dir * 0.78 * camAmt;
      if (lion.behavior === 'spin') yaw += Math.sin(clamp(lion.tState / Math.max(0.1, lion.dur), 0, 1) * Math.PI * 2) * Math.PI * 2;
      var zBob = Math.sin(lion.t * 0.9) * 7;

      var built = buildParts(lion);
      var extras = buildExtras(lion);
      var lionM = matCompose(lion.x, groundWorldY + lion.y, zBob, 0, yaw, 0,
        u * (1 + lion.squash * 0.35), u * (1 - lion.squash * 0.8), u);

      gl.useProgram(prog);
      gl.uniform3f(loc.cam, camX, camY, dist);
      gl.enableVertexAttribArray(loc.pos);
      gl.enableVertexAttribArray(loc.norm);

      function drawPart(p, parentM) {
        var m = meshes[p.mesh] || meshes.sphere;
        var local = matCompose(p.pos[0], p.pos[1], p.pos[2],
          p.rot[0], p.rot[1], p.rot[2], p.scale[0], p.scale[1], p.scale[2]);
        var model = parentM ? matMul(parentM, local) : local;
        gl.uniformMatrix4fv(loc.model, false, model);
        gl.uniformMatrix4fv(loc.mvp, false, matMul(vp, model));
        gl.uniform3f(loc.color, p.color[0], p.color[1], p.color[2]);
        gl.uniform1f(loc.alpha, p.alpha);
        gl.uniform1f(loc.shine, p.shine);
        gl.bindBuffer(gl.ARRAY_BUFFER, m.pb);
        gl.vertexAttribPointer(loc.pos, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, m.nb);
        gl.vertexAttribPointer(loc.norm, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
        gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
      }

      /* Skugga */
      var shScale = clamp(1 - lion.y / 320, 0.35, 1);
      gl.depthMask(false);
      drawPart({ mesh: 'circle', pos: [lion.x, groundWorldY + 1.5, 0],
        scale: [66 * u * shScale, 1, 24 * u * shScale], rot: [0, 0, 0],
        color: hexRgb('#3b0764'), alpha: 0.30 * shScale, shine: 0 }, null);
      gl.depthMask(true);

      /* Ogenomskinliga delar först, genomskinliga sist */
      var opaque = [], transp = [];
      built.parts.forEach(function (p) { (p.alpha < 0.98 ? transp : opaque).push(p); });
      opaque.forEach(function (p) { drawPart(p, lionM); });
      extras.parts.forEach(function (p) {
        /* extras är i skärmkoordinater (x px, y upp från marken) */
        drawPart({ mesh: p.mesh, pos: [p.pos[0], groundWorldY + p.pos[1], p.pos[2]],
          scale: [p.scale[0] * u, p.scale[1] * u, p.scale[2] * u], rot: p.rot,
          color: p.color, alpha: p.alpha, shine: p.shine }, null);
      });
      gl.depthMask(false);
      transp.forEach(function (p) { drawPart(p, lionM); });
      gl.depthMask(true);
      gl.disableVertexAttribArray(loc.pos);
      gl.disableVertexAttribArray(loc.norm);

      /* Regnbågsspår vid galopp + partiklar */
      if (lion.speed > 170 * u && lion.y === 0) {
        trail.push({ x: lion.x - lion.dir * 40 * u, y: 26 * u + Math.sin(lion.t * 14) * 9,
          t: 0, c: MANE[Math.floor(lion.t * 9) % 6] });
        if (trail.length > 42) trail.shift();
      }
      var points = extras.points.map(function (p) {
        return { pos: [p.pos[0], groundWorldY + p.pos[1], p.pos[2]],
          size: p.size * u * dpr, color: p.color, alpha: p.alpha };
      });
      for (var i = trail.length - 1; i >= 0; i--) {
        trail[i].t += dt;
        if (trail[i].t > 0.55) { trail.splice(i, 1); continue; }
        points.push({ pos: [trail[i].x, groundWorldY + trail[i].y, -6],
          size: 15 * u * dpr * (1 - trail[i].t), color: hexRgb(trail[i].c),
          alpha: 0.55 * (1 - trail[i].t / 0.55) });
      }
      if (points.length) {
        var n = points.length;
        var pp = new Float32Array(n * 3), pc = new Float32Array(n * 3),
            ps = new Float32Array(n), pa = new Float32Array(n);
        points.forEach(function (p, k) {
          pp.set(p.pos, k * 3); pc.set(p.color, k * 3);
          ps[k] = p.size * 2.6; pa[k] = p.alpha;
        });
        gl.useProgram(pprog);
        gl.uniformMatrix4fv(ploc.vp, false, vp);
        gl.depthMask(false);
        function attr(locA, data, size) {
          var buf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
          gl.enableVertexAttribArray(locA);
          gl.vertexAttribPointer(locA, size, gl.FLOAT, false, 0, 0);
          return buf;
        }
        var bufs = [attr(ploc.pos, pp, 3), attr(ploc.color, pc, 3),
                    attr(ploc.size, ps, 1), attr(ploc.alpha, pa, 1)];
        gl.drawArrays(gl.POINTS, 0, n);
        [ploc.pos, ploc.color, ploc.size, ploc.alpha].forEach(function (l) {
          gl.disableVertexAttribArray(l);
        });
        bufs.forEach(function (b) { gl.deleteBuffer(b); });
        gl.depthMask(true);
      }
      return true;
    }
    return { draw: draw, gl: gl };
  }

  var api = { MANE: MANE, MANE_PASTEL: MANE_PASTEL, GAITS: GAITS,
    legPhase: legPhase, footSwing: footSwing, buildParts: buildParts,
    buildExtras: buildExtras, buildMesh: buildMesh, createRenderer: createRenderer,
    hexRgb: hexRgb };
  root.SolleLion3D = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
