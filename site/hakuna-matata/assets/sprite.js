/* Solle sprite-renderare: detaljrika för-renderade 3D-frames (atlas)
   med full benanimation. Samma atlas på webb/PWA och Android.
   Brain/beteenden kommer från lion.js; här väljs frame + transform. */
(function (global) {
  'use strict';
  var FW = 320, FH = 272, COLS = 8;
  var ORDER = [];
  var i;
  for (i = 0; i < 12; i++) ORDER.push('gallop' + i);
  for (i = 0; i < 8; i++) ORDER.push('walk' + i);
  for (i = 0; i < 4; i++) ORDER.push('jump' + i);
  ORDER = ORDER.concat(['idle', 'blink', 'sit', 'wash', 'lie', 'sleep',
    'stretch', 'beg', 'dance0', 'dance1', 'roll0', 'roll1', 'sneeze',
    'roar', 'spin', 'yawn']);
  var INDEX = {};
  ORDER.forEach(function (n, k) { INDEX[n] = k; });

  function seq(prefix, n) {
    var a = [];
    for (var k = 0; k < n; k++) a.push(prefix + k);
    return a;
  }
  /* beteende -> animationssekvens */
  var ANIMS = {
    idle:     { frames: ['idle'], fps: 1 },
    sit:      { frames: ['sit'], fps: 1 },
    lie:      { frames: ['lie'], fps: 1 },
    sleep:    { frames: ['sleep'], fps: 1 },
    stretch:  { frames: ['stretch'], fps: 1 },
    wash:     { frames: ['wash', 'sit'], fps: 1.6, pingpong: true },
    walk:     { frames: seq('walk', 8), fps: 9 },
    trot:     { frames: seq('walk', 8), fps: 13 },
    run:      { frames: seq('gallop', 12), fps: 16 },
    chaseBall:{ frames: seq('gallop', 12), fps: 16 },
    chaseButterfly: { frames: seq('gallop', 12), fps: 15 },
    jump:     { frames: seq('jump', 4), fps: 7, once: true },
    dance:    { frames: ['dance0', 'dance1'], fps: 3.2, pingpong: true, bounce: 1 },
    yawn:     { frames: ['yawn'], fps: 1 },
    roar:     { frames: ['roar'], fps: 1, shake: 1 },
    sniff:    { frames: ['stretch', 'idle'], fps: 1.4, pingpong: true },
    turn:     { frames: ['idle'], fps: 1 },
    spin:     { frames: ['spin'], fps: 1, spin: 1 },
    roll:     { frames: ['roll1', 'roll0', 'lie', 'roll0'], fps: 2.6 },
    sneeze:   { frames: ['idle', 'sneeze', 'blink'], fps: 3.4, once: true },
    beg:      { frames: ['beg'], fps: 1, bounce: 0.4 },
    peek:     { frames: seq('walk', 8), fps: 11 },
    dangle:   { frames: ['lie'], fps: 1, swing: 1 },
    confused: { frames: ['beg'], fps: 1, tilt: 1 },
    eat:      { frames: ['wash', 'idle'], fps: 2.2, pingpong: true },
    play:     { frames: ['jump2', 'dance0'], fps: 3, pingpong: true, bounce: 1 },
    pet:      { frames: ['blink'], fps: 1 },
    fall:     { frames: ['jump2'], fps: 1 },
    drag:     { frames: ['beg'], fps: 1, swing: 1 },
    climb:    { frames: seq('walk', 8), fps: 12, climb: 1 },
    perch:    { frames: ['sit'], fps: 1 }
  };

  function frameFor(lion) {
    var b = lion.behavior || 'idle';
    if (lion.y > 4 && b !== 'jump' && b !== 'fall' && b !== 'drag' &&
        b !== 'dangle' && b !== 'climb' && b !== 'perch') {
      /* luftburen: hoppframe efter vertikal hastighet */
      return { name: lion.vy > 60 ? 'jump1' : (lion.vy < -60 ? 'jump3' : 'jump2'),
               anim: ANIMS.jump };
    }
    var anim = ANIMS[b] || ANIMS.idle;
    if (b === 'idle') {
      /* blink var ~3,4 s */
      var ph = lion.t % 3.4;
      return { name: ph > 3.22 ? 'blink' : 'idle', anim: anim };
    }
    if (b === 'peek' && lion.peekPhase === 1) return { name: 'sit', anim: anim };
    var n = anim.frames.length;
    if (n === 1) return { name: anim.frames[0], anim: anim };
    var fps = anim.fps;
    if (b === 'walk' || b === 'trot' || b === 'run' || b === 'chaseBall' ||
        b === 'chaseButterfly' || b === 'peek' || b === 'climb') {
      fps = Math.max(6, Math.min(20, Math.abs(lion.speed || 60) / 9));
    }
    var step = Math.floor((lion.tState || 0) * fps);
    var idx;
    if (anim.once) idx = Math.min(n - 1, step);
    else if (anim.pingpong) {
      var cyc = step % (2 * n - 2);
      idx = cyc < n ? cyc : 2 * n - 2 - cyc;
    } else idx = step % n;
    return { name: anim.frames[idx], anim: anim };
  }

  var atlas = null, atlasReady = false;
  function loadAtlas() {
    if (atlas) return atlas;
    var src = 'assets/solle-atlas.php';
    if (typeof document !== 'undefined' && document.currentScript &&
        document.currentScript.src) {
      src = document.currentScript.src.replace(/sprite\.js.*$/, 'solle-atlas.php');
    }
    atlas = new Image();
    atlas.onload = function () { atlasReady = true; };
    atlas.src = src;
    return atlas;
  }

  function createRenderer(canvas) {
    loadAtlas();
    var ctx = canvas.getContext('2d');
    return {
      draw: function (lion, groundY, w, h) {
        var dpr = Math.min(2, global.devicePixelRatio || 1);
        if (canvas.width !== Math.round(w * dpr) ||
            canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        var size = lion.size;               /* Solle-höjd i px (cm-styrd) */
        var drawH = size * 1.32;            /* frame inkl. man/svansluft */
        var drawW = drawH * FW / FH;
        var ground = groundY;
        /* mjuk skugga */
        var shScale = Math.max(0.35, 1 - (lion.y || 0) / 340);
        ctx.save();
        ctx.globalAlpha = 0.28 * shScale;
        ctx.fillStyle = '#3b1454';
        ctx.beginPath();
        ctx.ellipse(lion.x, ground + 3, drawW * 0.34 * shScale,
                    Math.max(3, size * 0.07) * shScale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        drawExtras(ctx, lion, ground, size);
        if (!atlasReady) return;
        var f = frameFor(lion);
        var idx = INDEX[f.name];
        var sx = (idx % COLS) * FW, sy = Math.floor(idx / COLS) * FH;
        var t = lion.t || 0;
        var bounce = 0, rot = 0, squash = 1;
        if (f.anim.bounce) bounce = Math.abs(Math.sin(t * 7)) * size * 0.09 * f.anim.bounce;
        if (f.anim.swing) rot = Math.sin(t * 2.6) * 0.07;
        if (f.anim.tilt) rot = Math.sin(t * 3.2) * 0.09;
        if (f.anim.shake) rot = Math.sin(t * 26) * 0.02;
        if (f.anim.spin) rot = Math.sin((lion.tState || 0) * 6.28) * 0.35;
        if (f.anim.climb) rot = -1.25 * (lion.facing || 1);
        if (lion.behavior === 'sleep' || lion.behavior === 'lie' ||
            lion.behavior === 'idle' || lion.behavior === 'sit') {
          squash = 1 + Math.sin(t * (lion.behavior === 'sleep' ? 1.1 : 2.1)) * 0.015;
        }
        var flip = (lion.facing || 1) < 0 ? -1 : 1;
        if (lion.behavior === 'turn') {
          flip *= Math.cos(Math.min(1, (lion.tState || 0) / 0.45) * Math.PI) >= 0 ? 1 : -1;
          squash *= 0.82 + 0.18 * Math.abs(Math.cos((lion.tState || 0) / 0.45 * Math.PI));
        }
        ctx.save();
        ctx.translate(lion.x, ground - (lion.y || 0) - bounce);
        ctx.rotate(rot);
        ctx.scale(flip * squash, 2 - squash > 1.04 ? 1 : 1 / Math.sqrt(squash));
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(atlas, sx, sy, FW, FH, -drawW / 2, -drawH, drawW, drawH);
        ctx.restore();
        drawParticles(ctx, lion, ground, size);
      }
    };
  }

  function drawExtras(ctx, lion, ground, size) {
    var u = size / 150;
    if (lion.ball && lion.ball.active) {
      var bx = lion.ball.x, by = ground - lion.ball.y;
      var r = 17 * u;
      var grad = ctx.createRadialGradient(bx - r * 0.35, by - r * 0.4, r * 0.2, bx, by, r);
      grad.addColorStop(0, '#fef9c3'); grad.addColorStop(0.55, '#a3e635');
      grad.addColorStop(1, '#4d7c0f');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2 * u;
      ctx.beginPath(); ctx.arc(bx - r * 0.55, by, r * 0.75, -1.1, 1.1); ctx.stroke();
      ctx.beginPath(); ctx.arc(bx + r * 0.55, by, r * 0.75, Math.PI - 1.1, Math.PI + 1.1); ctx.stroke();
    }
    if (lion.butterfly && lion.butterfly.active) {
      var bf = lion.butterfly;
      var fx = bf.x, fy = ground - bf.y + Math.sin(bf.t * 3.1) * 9 * u;
      var flap = Math.abs(Math.sin(bf.t * 16)) * 0.85 + 0.15;
      ctx.save(); ctx.translate(fx, fy);
      [['#f472b6', -1], ['#38bdf8', 1]].forEach(function (wng) {
        ctx.fillStyle = wng[0]; ctx.globalAlpha = 0.92;
        ctx.beginPath();
        ctx.ellipse(wng[1] * 11 * u * flap, -6 * u, 12 * u * flap, 8 * u,
                    wng[1] * -0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(wng[1] * 9 * u * flap, 5 * u, 9 * u * flap, 6 * u,
                    wng[1] * 0.5, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1; ctx.fillStyle = '#581c87';
      ctx.beginPath(); ctx.ellipse(0, 0, 3.2 * u, 10 * u, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  function drawParticles(ctx, lion, ground, size) {
    var u = size / 150;
    function hearts(list, glyph, color) {
      (list || []).forEach(function (p) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life != null ? p.life : 1));
        ctx.fillStyle = color;
        ctx.font = Math.round(17 * u * (p.s || 1)) + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(glyph, lion.x + p.x * u, ground - (lion.y || 0) + p.y * u);
        ctx.restore();
      });
    }
    hearts(lion.hearts, '💛', '#f59e0b');
    hearts(lion.notes, '♪', '#db2777');
    hearts(lion.zzz, 'z', '#7c3aed');
    hearts(lion.bubbles, '○', '#38bdf8');
    (lion.dust || []).forEach(function (p) {
      ctx.save();
      ctx.globalAlpha = 0.3 * Math.max(0, Math.min(1, p.life != null ? p.life : 1));
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.arc(lion.x + p.x * u, ground + p.y * u, 6 * u * (p.s || 1), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  var api = { createRenderer: createRenderer, frameFor: frameFor,
              ANIMS: ANIMS, ORDER: ORDER, FW: FW, FH: FH, COLS: COLS };
  global.SolleSprite = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
