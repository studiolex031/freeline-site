/* Solle — ett riktigt litet animerat lejon. Procedural Canvas-animation i
   sidovy: fyrbent kropp, ben med leder och korrekt gångart (skritt/trav/
   galopp), svansfysik, regnbågsman med eftersläpning, beteende-state-machine
   och fri rörlighet. Samma logik är portad till Android (LionEngine.java).
   Originaldesign, inga filmreferenser. Ren logik testas i Node. */
(function (root) {
  'use strict';

  var MANE = ['#f97316', '#ec4899', '#8b5cf6', '#38bdf8', '#22c55e', '#eab308'];
  var FUR = '#f5a623', FUR_LIGHT = '#fcd34d', FUR_DARK = '#d97706', FAR = '#c2700a',
      CREAM = '#fff7ed', NOSE = '#db2777', INK = '#431407';

  /* Gångarter: fasförskjutning per ben [fram-nära, fram-bortre, bak-nära, bak-bortre].
     Trav = diagonala par rör sig ihop. Skritt = fyrtakt. Galopp = frampar/bakpar
     med svävfas och ryggböjning. */
  var GAITS = {
    walk:   { offsets: [0, 0.5, 0.75, 0.25], stride: 17, lift: 7,  freq: 1.5, bob: 1.6, pitch: 0.015 },
    trot:   { offsets: [0, 0.5, 0.5, 0],     stride: 24, lift: 12, freq: 2.3, bob: 3.4, pitch: 0.03 },
    gallop: { offsets: [0, 0.14, 0.52, 0.66], stride: 38, lift: 20, freq: 2.1, bob: 7.5, pitch: 0.13 }
  };
  function legPhase(gait, leg, phase) {
    var g = GAITS[gait] || GAITS.trot;
    var p = (phase + g.offsets[leg]) % 1;
    return p < 0 ? p + 1 : p;
  }
  /* Fotmål i förhållande till benets basläge. Svingfas lyfter tassen framåt,
     ståfas för den bakåt längs marken. */
  function footTarget(gait, leg, phase) {
    var g = GAITS[gait] || GAITS.trot;
    var th = legPhase(gait, leg, phase) * Math.PI * 2;
    var lift = Math.max(0, Math.sin(th));
    return { x: Math.cos(th) * g.stride, y: -Math.pow(lift, 0.75) * g.lift, swing: lift };
  }
  /* Tvåsegments-IK: knä/hasposition givet höft, fotmål och segmentlängder.
     bend = +1 knä framåt (bakben/has), -1 knä bakåt (framben). */
  function ik(hip, foot, l1, l2, bend) {
    var dx = foot.x - hip.x, dy = foot.y - hip.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    var maxD = (l1 + l2) * 0.999;
    if (d > maxD) { dx *= maxD / d; dy *= maxD / d; d = maxD; }
    if (d < 1) d = 1;
    var a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    var h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    var mx = hip.x + dx * a / d, my = hip.y + dy * a / d;
    return { x: mx + bend * (-dy / d) * h, y: my + bend * (dx / d) * h };
  }

  var BEHAVIORS = ['idle', 'sit', 'lie', 'stretch', 'wash', 'walk', 'trot', 'run',
    'jump', 'dance', 'sleep', 'yawn', 'roar', 'sniff', 'chaseBall', 'chaseButterfly', 'turn',
    'spin', 'roll', 'sneeze', 'beg', 'peek', 'dangle', 'confused'];
  var POSES = {
    stand:  { bodyY: 58, pitch: 0,     headX: 60, headY: -80, headPitch: 0,    legMode: 'stand',  eye: 1,   mouth: 0,   puff: 1,    tailUp: 0.4 },
    sit:    { bodyY: 46, pitch: -0.34, headX: 44, headY: -88, headPitch: 0.06, legMode: 'sit',    eye: 1,   mouth: 0,   puff: 1,    tailUp: 0.1 },
    lie:    { bodyY: 27, pitch: -0.03, headX: 58, headY: -46, headPitch: 0.1,  legMode: 'lie',    eye: 0.85, mouth: 0,  puff: 0.96, tailUp: 0.05 },
    sleep:  { bodyY: 25, pitch: -0.02, headX: 52, headY: -34, headPitch: 0.35, legMode: 'lie',    eye: 0,   mouth: 0.08, puff: 0.94, tailUp: 0 },
    stretch:{ bodyY: 44, pitch: 0.30,  headX: 66, headY: -38, headPitch: 0.3,  legMode: 'stretch', eye: 0.5, mouth: 0.15, puff: 1,  tailUp: 1 },
    wash:   { bodyY: 46, pitch: -0.30, headX: 42, headY: -76, headPitch: 0.45, legMode: 'wash',   eye: 0.35, mouth: 0.2, puff: 1,   tailUp: 0.15 },
    dance:  { bodyY: 66, pitch: -0.85, headX: 26, headY: -112, headPitch: -0.1, legMode: 'dance',  eye: 0.15, mouth: 0.55, puff: 1.08, tailUp: 0.8 },
    roar:   { bodyY: 58, pitch: -0.08, headX: 58, headY: -88, headPitch: -0.4, legMode: 'stand',  eye: 0.4, mouth: 1,   puff: 1.3,  tailUp: 0.9 },
    yawn:   { bodyY: 52, pitch: -0.12, headX: 54, headY: -78, headPitch: -0.25, legMode: 'sit',   eye: 0.1, mouth: 0.9, puff: 1.05, tailUp: 0.2 },
    sniff:  { bodyY: 54, pitch: 0.14,  headX: 66, headY: -52, headPitch: 0.5,  legMode: 'gait',   eye: 0.9, mouth: 0.1, puff: 0.98, tailUp: 0.5 },
    eat:    { bodyY: 52, pitch: 0.10,  headX: 64, headY: -48, headPitch: 0.55, legMode: 'stand',  eye: 0.6, mouth: 0.4, puff: 1,    tailUp: 0.45 },
    drag:   { bodyY: 56, pitch: 0.05,  headX: 56, headY: -80, headPitch: -0.05, legMode: 'dangle', eye: 1.15, mouth: 0.35, puff: 1.12, tailUp: -0.4 },
    spin:   { bodyY: 58, pitch: 0,     headX: 58, headY: -82, headPitch: 0,    legMode: 'stand',  eye: 0.7,  mouth: 0.55, puff: 1.14, tailUp: 0.9 },
    roll:   { bodyY: 30, pitch: 0,     headX: 52, headY: -52, headPitch: 0.25, legMode: 'lie',    eye: 0.35, mouth: 0.6,  puff: 1.05, tailUp: 0.6 },
    sneeze: { bodyY: 54, pitch: 0.06,  headX: 60, headY: -76, headPitch: 0.3,  legMode: 'stand',  eye: 0.05, mouth: 0.85, puff: 1.18, tailUp: 0.7 },
    beg:    { bodyY: 48, pitch: -0.42, headX: 42, headY: -94, headPitch: -0.18, legMode: 'sit',   eye: 1.3,  mouth: 0.12, puff: 1.02, tailUp: 0.3 },
    peek:   { bodyY: 50, pitch: -0.18, headX: 56, headY: -84, headPitch: 0.12,  legMode: 'stand', eye: 1.25, mouth: 0.18, puff: 1.04, tailUp: 0.7 },
    dangle: { bodyY: 46, pitch: -0.30, headX: 46, headY: -86, headPitch: 0.05,  legMode: 'sit',   eye: 1,    mouth: 0.25, puff: 1,    tailUp: 0.25 },
    confused:{ bodyY: 52, pitch: -0.10, headX: 54, headY: -86, headPitch: 0.28, legMode: 'sit',   eye: 1.2,  mouth: 0.1,  puff: 1.02, tailUp: 0.35 }
  };
  function poseFor(behavior) {
    switch (behavior) {
      case 'sit': case 'pet': return POSES.sit;
      case 'lie': return POSES.lie;
      case 'sleep': return POSES.sleep;
      case 'stretch': return POSES.stretch;
      case 'wash': case 'bath': return POSES.wash;
      case 'dance': return POSES.dance;
      case 'roar': return POSES.roar;
      case 'yawn': return POSES.yawn;
      case 'sniff': return POSES.sniff;
      case 'eat': return POSES.eat;
      case 'drag': case 'fall': return POSES.drag;
      case 'spin': return POSES.spin;
      case 'roll': return POSES.roll;
      case 'sneeze': return POSES.sneeze;
      case 'beg': return POSES.beg;
      case 'peek': return POSES.peek;
      case 'perch': case 'dangle': return POSES.dangle;
      case 'confused': return POSES.confused;
      default: return POSES.stand;
    }
  }

  function mulberry(seed) {
    var a = seed >>> 0 || 1234567;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function createLion(opts) {
    opts = opts || {};
    var rnd = mulberry(opts.seed || 20261212);
    var lion = {
      x: opts.x != null ? opts.x : 200, y: 0, vx: 0, vy: 0,
      dir: opts.dir || 1, facing: opts.dir || 1, size: opts.size || 150,
      behavior: 'idle', tState: 0, dur: 2.2, phase: 0, t: rnd() * 10,
      targetX: null, speed: 0, gait: 'trot', turnTo: null, nextBehavior: null,
      pose: Object.assign({}, POSES.stand), blink: 0, blinkTimer: 1 + rnd() * 3,
      earTimer: 2 + rnd() * 4, earTwitch: 0, maneLag: 0, maneVel: 0,
      squash: 0, squashVel: 0, lookX: 0.6, lookY: 0, mood: 'glad',
      meters: { mattnad: 75, gladje: 75, energi: 80, renlighet: 85 },
      maneScale: 1, hearts: [], dust: [], bubbles: [], notes: [], zzz: [],
      ball: { active: false, x: 0, y: 0, vx: 0, vy: 0, phase: 'chase', spin: 0 },
      butterfly: { active: false, x: 0, y: 90, t: 0, dir: 1 },
      pointer: null, dragging: false, reduced: !!opts.reduced,
      rnd: rnd, lastFoot: 0, say: null, sayTimer: 0, roarRing: 0,
      hour: null, peekPhase: 0, peekSide: 1
    };
    lion.tail = [];
    for (var i = 0; i < 6; i++) lion.tail.push({ x: -58 - i * 9, y: -58 - i * 4, vx: 0, vy: 0 });
    return lion;
  }

  function setBehavior(lion, name, dur) {
    lion.behavior = name; lion.tState = 0;
    lion.dur = dur != null ? dur : 2.5;
    if (name === 'walk') lion.gait = 'walk';
    if (name === 'trot' || name === 'chaseBall' || name === 'chaseButterfly') lion.gait = 'trot';
    if (name === 'run') lion.gait = 'gallop';
    if (name === 'sniff') lion.gait = 'walk';
    if (name === 'peek') lion.gait = 'trot';
    if (name === 'roar') lion.roarRing = 0.001;
    if (name === 'peek') lion.peekPhase = 0;
  }

  /* Välj nästa beteende utifrån Tamagotchi-mätare: hungrig nosar, trött
     lägger sig, glad springer/hoppar/dansar. Aldrig skuldbeläggande. */
  /* Livshjärnan: väljer nästa beteende utifrån mätare, dygnsrytm och
     slump med långa svansar — han lever sitt eget liv, ingen loop.
     hour kan sättas av värden (lion.hour) för tester; annars riktig tid. */
  function lionHour(lion) {
    return lion.hour != null ? lion.hour : new Date().getHours();
  }
  function chooseBehavior(lion) {
    var m = lion.meters, r = lion.rnd(), hour = lionHour(lion);
    if (lion.reduced) {
      var calm = ['idle', 'sit', 'lie', 'wash', 'stretch', 'yawn', 'peek'];
      return calm[Math.floor(lion.rnd() * calm.length)];
    }
    var night = hour >= 22 || hour < 6;
    var evening = hour >= 19 && hour < 22;
    var morning = hour >= 6 && hour < 10;
    if (night && r < 0.72) return r < 0.5 ? 'sleep' : 'lie';
    if (m.energi < 22) return r < 0.65 ? 'sleep' : (r < 0.85 ? 'lie' : 'yawn');
    if (m.mattnad < 25) return r < 0.5 ? 'sniff' : (r < 0.75 ? 'walk' : 'beg');
    if (m.renlighet < 28 && r < 0.35) return 'wash';
    var happy = m.gladje >= 65 && m.energi >= 45;
    var table;
    if (morning) {
      table = [['stretch', 0.16], ['run', 0.16], ['jump', 0.12], ['trot', 0.12],
        ['dance', 0.09], ['chaseButterfly', 0.09], ['peek', 0.07], ['walk', 0.07],
        ['spin', 0.05], ['beg', 0.04], ['roar', 0.03]];
    } else if (evening) {
      table = [['walk', 0.14], ['sit', 0.14], ['lie', 0.12], ['wash', 0.10],
        ['idle', 0.10], ['yawn', 0.09], ['peek', 0.08], ['trot', 0.07],
        ['beg', 0.06], ['stretch', 0.05], ['sleep', 0.05]];
    } else if (happy) {
      table = [['run', 0.15], ['trot', 0.12], ['jump', 0.09], ['dance', 0.09],
        ['chaseButterfly', 0.09], ['peek', 0.08], ['spin', 0.07], ['roll', 0.07],
        ['walk', 0.07], ['idle', 0.05], ['beg', 0.05], ['sit', 0.03],
        ['stretch', 0.02], ['roar', 0.02]];
    } else {
      table = [['walk', 0.16], ['idle', 0.12], ['sit', 0.11], ['trot', 0.10],
        ['lie', 0.09], ['wash', 0.07], ['peek', 0.07], ['stretch', 0.06],
        ['yawn', 0.05], ['beg', 0.06], ['sniff', 0.04], ['jump', 0.03],
        ['roll', 0.03], ['sneeze', 0.01]];
    }
    var acc = 0;
    for (var i = 0; i < table.length; i++) { acc += table[i][1]; if (r <= acc) return table[i][0]; }
    return 'idle';
  }
  /* Återkomst efter frånvaro: glädjeskutt + hälsning. */
  function greetReturn(lion, awayMinutes) {
    if (awayMinutes < 15) return null;
    spawnHearts(lion, 10);
    if (awayMinutes >= 240) {
      setBehavior(lion, 'dance', 5);
      lion.say = 'Du är tillbaka!! Jag har saknat dig så! 🦁💛';
    } else {
      startJump(lion, 1.15);
      lion.say = 'Hej igen! Kul att du är här ☀️';
    }
    lion.sayTimer = 4.5;
    return lion.say;
  }
  function durationFor(name, rnd) {
    switch (name) {
      case 'sleep': return 9 + rnd() * 7;
      case 'lie': return 5 + rnd() * 5;
      case 'sit': case 'wash': return 3.5 + rnd() * 3;
      case 'stretch': case 'yawn': case 'roar': return 1.8 + rnd() * 0.8;
      case 'spin': return 2.2 + rnd() * 0.8;
      case 'roll': return 3 + rnd() * 1.4;
      case 'sneeze': return 1.1;
      case 'beg': return 3.4 + rnd() * 1.6;
      case 'dance': return 3.2 + rnd() * 1.6;
      case 'peek': return 3.6 + rnd() * 2.4;
      case 'dangle': case 'perch': return 4.5 + rnd() * 3.5;
      case 'confused': return 2.6;
      case 'jump': return 0.85;
      case 'chaseButterfly': return 7 + rnd() * 4;
      case 'run': return 2.6 + rnd() * 2.2;
      case 'trot': case 'walk': case 'sniff': return 3 + rnd() * 3.5;
      default: return 2.4 + rnd() * 2.4;
    }
  }
  function speedFor(lion) {
    var u = lion.size / 150;
    switch (lion.behavior) {
      case 'walk': case 'sniff': return 52 * u;
      case 'trot': return 128 * u;
      case 'run': return 265 * u;
      case 'chaseBall': return lion.ball.phase === 'carry' ? 120 * u : 240 * u;
      case 'chaseButterfly': return 165 * u;
      case 'peek': return 210 * u;
      default: return 0;
    }
  }
  function isMoving(name) {
    return ['walk', 'trot', 'run', 'sniff', 'chaseBall', 'chaseButterfly'].indexOf(name) >= 0;
  }

  function spawnHearts(lion, n) {
    for (var i = 0; i < (n || 6); i++)
      lion.hearts.push({ x: (lion.rnd() - 0.5) * 70, y: -95 - lion.rnd() * 20,
        vx: (lion.rnd() - 0.5) * 22, vy: -34 - lion.rnd() * 26, t: 0, life: 1.5 + lion.rnd() * 0.5,
        s: 6 + lion.rnd() * 6, c: ['#ec4899', '#f59e0b', '#f472b6'][i % 3] });
  }
  function spawnDust(lion, n) {
    for (var i = 0; i < (n || 3); i++)
      lion.dust.push({ x: -lion.dir * (20 + lion.rnd() * 36), y: -2 - lion.rnd() * 5,
        vx: -lion.dir * (24 + lion.rnd() * 46), vy: -8 - lion.rnd() * 20,
        t: 0, life: 0.55 + lion.rnd() * 0.4, s: 4 + lion.rnd() * 7 });
  }

  function throwBall(lion, width, fromX) {
    var u = lion.size / 150;
    lion.ball.active = true; lion.ball.phase = 'chase';
    lion.ball.x = fromX != null ? fromX : clamp(lion.x + lion.dir * 60 * u, 30, width - 30);
    lion.ball.y = 130 * u;
    lion.ball.vx = (lion.ball.x < width / 2 ? 1 : -1) * (190 + lion.rnd() * 120) * u;
    lion.ball.vy = 60 * u;
    setBehavior(lion, 'chaseBall', 14);
    return lion.ball;
  }
  function summonButterfly(lion, width) {
    lion.butterfly.active = true; lion.butterfly.t = 0;
    lion.butterfly.dir = lion.dir;
    lion.butterfly.x = clamp(lion.x + lion.dir * 150, 40, width - 40);
    lion.butterfly.y = 95;
    setBehavior(lion, 'chaseButterfly', durationFor('chaseButterfly', lion.rnd));
    return lion.butterfly;
  }
  /* Omsorgshandlingar från appen/menyn → beteende. */
  function interact(lion, action) {
    switch (action) {
      case 'mata': setBehavior(lion, 'eat', 3.4); break;
      case 'lek': setBehavior(lion, 'dance', 3.4); spawnHearts(lion, 5); break;
      case 'klappa': setBehavior(lion, 'pet', 2.8); spawnHearts(lion, 8); break;
      case 'bada': setBehavior(lion, 'bath', 3.6);
        for (var i = 0; i < 16; i++)
          lion.bubbles.push({ x: (lion.rnd() - 0.5) * 110, y: -30 - lion.rnd() * 80,
            vx: (lion.rnd() - 0.5) * 16, vy: -22 - lion.rnd() * 30, t: 0, life: 1.6, s: 3 + lion.rnd() * 7 });
        break;
      case 'sov': setBehavior(lion, 'sleep', 10); break;
      case 'ryt': setBehavior(lion, 'roar', 2); break;
      case 'hoppa': startJump(lion, 1); break;
      case 'snurra': setBehavior(lion, 'spin', 2.6); spawnHearts(lion, 4); break;
      case 'rulla': setBehavior(lion, 'roll', 3.6); spawnHearts(lion, 5); break;
      case 'nysa': setBehavior(lion, 'sneeze', 1.1);
        for (var j = 0; j < 12; j++)
          lion.dust.push({ x: 66 + lion.rnd() * 16, y: -72 + (lion.rnd() - 0.5) * 22,
            vx: lion.dir * (50 + lion.rnd() * 80), vy: -14 - lion.rnd() * 30,
            t: 0, life: 0.8, s: 4 + lion.rnd() * 5, c: '#bae6fd' });
        break;
      case 'tigga': setBehavior(lion, 'beg', 4); break;
    }
  }
  function startJump(lion, power) {
    if (lion.y > 1) return;
    var u = lion.size / 150;
    lion.vy = (330 + lion.rnd() * 90) * u * (power || 1);
    lion.vx = lion.dir * (120 + lion.rnd() * 90) * u;
    lion.squashVel -= 3.2;
    setBehavior(lion, 'jump', 2);
    spawnDust(lion, 4);
  }

  function update(lion, dt, env) {
    env = env || {};
    var width = env.width || 800;
    var margin = env.margin != null ? env.margin : lion.size * 0.62;
    dt = clamp(dt, 0, 0.05);
    lion.t += dt; lion.tState += dt;
    var u = lion.size / 150;

    /* Blink + öronryck */
    lion.blinkTimer -= dt;
    if (lion.blinkTimer <= 0) { lion.blink = 0.16; lion.blinkTimer = 1.6 + lion.rnd() * 3.4; }
    if (lion.blink > 0) lion.blink -= dt;
    lion.earTimer -= dt;
    if (lion.earTimer <= 0) { lion.earTwitch = 0.32; lion.earTimer = 1.8 + lion.rnd() * 4.5; }
    if (lion.earTwitch > 0) lion.earTwitch -= dt;

    /* Pekare: titta mot den, lekfullt jaga ibland */
    if (env.pointer && env.pointer.active) {
      lion.lookX = clamp((env.pointer.x - lion.x) / 160, -1, 1);
      lion.lookY = clamp((env.pointer.y || 0) / 160, -1, 1);
      if (!lion.reduced && !lion.dragging && lion.behavior === 'idle' && lion.tState > 0.6 &&
          Math.abs(env.pointer.x - lion.x) > 130 && lion.rnd() < dt * 0.55) {
        lion.targetX = clamp(env.pointer.x, margin, width - margin);
        setBehavior(lion, lion.rnd() < 0.5 ? 'trot' : 'run', 4);
      }
    } else { lion.lookX = lerp(lion.lookX, lion.dir * 0.7, dt * 2); lion.lookY = lerp(lion.lookY, 0, dt * 2); }

    /* Beteendeövergångar */
    if (!lion.dragging && lion.behavior !== 'fall' && lion.tState >= lion.dur) {
      if (lion.behavior === 'chaseBall' && lion.ball.active) { lion.dur += 4; }
      else {
        var next = lion.nextBehavior || chooseBehavior(lion);
        lion.nextBehavior = null;
        if (next === 'jump') startJump(lion, 1);
        else if (next === 'chaseButterfly') summonButterfly(lion, width);
        else {
          if (next === 'peek') lion.peekSide = lion.x < width / 2 ? -1 : 1;
          if (isMoving(next) && lion.rnd() < 0.4) lion.targetX = margin + lion.rnd() * (width - margin * 2);
          setBehavior(lion, next, durationFor(next, lion.rnd));
        }
      }
    }

    /* Fjärilens flykt */
    var bf = lion.butterfly;
    if (bf.active) {
      bf.t += dt;
      var bfSpeed = Math.abs(bf.x - lion.x) < 130 * u ? 150 : 62;
      bf.x += bf.dir * bfSpeed * u * dt;
      bf.y = 92 * u + Math.sin(bf.t * 3.1) * 26 * u + Math.sin(bf.t * 7.3) * 7 * u;
      if (bf.x > width - 46) bf.dir = -1;
      if (bf.x < 46) bf.dir = 1;
      if (lion.behavior !== 'chaseButterfly') { bf.y += 130 * dt; if (bf.y > 320) bf.active = false; }
      else {
        lion.targetX = clamp(bf.x - lion.dir * 26, margin, width - margin);
        if (Math.abs(bf.x - lion.x) < 66 * u && lion.y === 0 && lion.rnd() < dt * 1.1) {
          lion.vy = 300 * u; lion.vx = lion.dir * 150 * u; lion.squashVel -= 2.6;
        }
      }
    }

    /* Bollfysik + apportering */
    var ball = lion.ball;
    if (ball.active && ball.phase !== 'carry') {
      ball.vy -= 880 * u * dt;
      ball.x += ball.vx * dt; ball.y += ball.vy * dt;
      ball.spin += ball.vx * dt * 0.06;
      if (ball.y < 13 * u) {
        ball.y = 13 * u;
        if (Math.abs(ball.vy) > 90 * u) ball.vy = -ball.vy * 0.62; else ball.vy = 0;
        ball.vx *= 0.86;
      }
      if (ball.x < 16) { ball.x = 16; ball.vx = Math.abs(ball.vx) * 0.7; }
      if (ball.x > width - 16) { ball.x = width - 16; ball.vx = -Math.abs(ball.vx) * 0.7; }
      if (lion.behavior === 'chaseBall') {
        lion.targetX = clamp(ball.x, margin, width - margin);
        var dxb = ball.x - lion.x;
        if (Math.abs(dxb) < 58 * u && ball.y < 46 * u && lion.y === 0) {
          if (Math.abs(ball.vx) > 60 * u && lion.rnd() < 0.75) {
            lion.vy = 290 * u; lion.vx = lion.dir * 190 * u; lion.squashVel -= 2.8; /* pounce */
          } else {
            ball.phase = 'carry'; spawnHearts(lion, 4);
            lion.targetX = clamp(width / 2, margin, width - margin);
          }
        }
      }
    }
    if (ball.active && ball.phase === 'carry') {
      ball.x = lion.x + lion.dir * 78 * u; ball.y = lion.y + 52 * u;
      if (lion.behavior === 'chaseBall' && Math.abs(lion.x - width / 2) < 34 * u && lion.tState > 1) {
        ball.phase = 'done'; ball.y = 13 * u; ball.vx = lion.dir * 30 * u; ball.vy = 0;
        setBehavior(lion, 'sit', 2.6); spawnHearts(lion, 7);
        lion.say = 'Jag hämtade den! 🎾'; lion.sayTimer = 3;
        setTimeoutSafe(function () { ball.active = false; }, 6000);
      }
    }
    function setTimeoutSafe(fn, ms) { if (typeof setTimeout !== 'undefined') setTimeout(fn, ms); }

    /* Kika fram: spring till närmaste kant, göm halva kroppen bakom
       kanten, kika fram med stora ögon, spring tillbaka in. */
    if (lion.behavior === 'peek' && !lion.dragging) {
      var peekEdge = lion.peekSide < 0 ? margin * 0.18 : width - margin * 0.18;
      if (lion.peekPhase === 0) {
        lion.targetX = peekEdge;
        if (Math.abs(lion.x - peekEdge) < 16 * u) { lion.peekPhase = 1; lion.dir = -lion.peekSide; }
      } else if (lion.peekPhase === 1) {
        lion.targetX = null; lion.vx = 0;
        if (lion.tState > lion.dur * 0.55) lion.peekPhase = 2;
      } else {
        lion.targetX = clamp(width / 2 + lion.peekSide * width * 0.18, margin, width - margin);
      }
    }

    /* Rörelse */
    var want = 0;
    if ((isMoving(lion.behavior) || (lion.behavior === 'peek' && lion.peekPhase !== 1)) && !lion.dragging) {
      var sp = speedFor(lion);
      if (lion.targetX != null) {
        var dx = lion.targetX - lion.x;
        if (Math.abs(dx) < 14 * u) {
          lion.targetX = null;
          if (lion.behavior !== 'chaseBall' && lion.behavior !== 'chaseButterfly')
            setBehavior(lion, lion.rnd() < 0.5 ? 'sit' : 'idle', durationFor('sit', lion.rnd));
        } else {
          var wantDir = dx > 0 ? 1 : -1;
          if (wantDir !== lion.dir && lion.y === 0) beginTurn(lion, wantDir);
          want = wantDir * sp * clamp(Math.abs(dx) / (120 * u), 0.35, 1);
        }
      } else want = lion.dir * sp;
      /* Kant: vänd med animation i stället för att studsa */
      if (lion.y === 0 && lion.behavior !== 'turn' && lion.behavior !== 'peek') {
        if (lion.x <= margin + 4 && lion.dir < 0) beginTurn(lion, 1);
        else if (lion.x >= width - margin - 4 && lion.dir > 0) beginTurn(lion, -1);
      }
    }
    if (lion.behavior === 'turn') {
      want = 0;
      lion.facing = lerp(lion.facing, lion.turnTo, dt * 7);
      if (Math.abs(lion.facing - lion.turnTo) < 0.08) {
        lion.dir = lion.turnTo; lion.facing = lion.turnTo;
        var nb = lion.nextBehavior || (lion.rnd() < 0.6 ? 'trot' : 'walk');
        lion.nextBehavior = null;
        setBehavior(lion, nb, durationFor(nb, lion.rnd));
      }
    } else {
      lion.facing = lerp(lion.facing, lion.dir, dt * 10);
    }
    var accel = (lion.behavior === 'run' ? 620 : 460) * u;
    if (!lion.dragging && lion.y === 0)
      lion.vx += clamp(want - lion.vx, -accel * dt, accel * dt);
    if (lion.dragging) { /* position styrs utifrån */ }
    else lion.x += lion.vx * dt;
    var xMin = lion.behavior === 'peek' ? margin * 0.12 : margin * 0.55;
    lion.x = clamp(lion.x, xMin, width - xMin);
    lion.speed = Math.abs(lion.vx);

    /* Hopp/fall-fysik */
    if (lion.y > 0 || lion.vy > 0) {
      lion.vy -= 1050 * u * dt;
      lion.y += lion.vy * dt;
      if (lion.y <= 0) {
        lion.y = 0;
        var impact = clamp(-lion.vy / (420 * u), 0.2, 1.2);
        lion.vy = 0; lion.squashVel -= 4.4 * impact;
        spawnDust(lion, 5);
        if (lion.behavior === 'jump' || lion.behavior === 'fall') {
          if (lion.ball.active && lion.ball.phase === 'chase') setBehavior(lion, 'chaseBall', 12);
          else if (lion.butterfly.active) setBehavior(lion, 'chaseButterfly', 6);
          else setBehavior(lion, lion.meters.gladje >= 60 ? 'trot' : 'idle', 2.6);
        }
      }
    }

    /* Gångfas kopplad till verklig fart — tassarna greppar marken */
    var gait = GAITS[lion.gait] || GAITS.trot;
    if (lion.speed > 8 && lion.y === 0) {
      var strideWorld = gait.stride * 2 * u;
      lion.phase = (lion.phase + (lion.speed * dt) / Math.max(20, strideWorld) * gait.freq * 0.62) % 1;
      var foot = Math.floor(lion.phase * 2);
      if (foot !== lion.lastFoot) {
        lion.lastFoot = foot;
        if (lion.speed > 150 * u) spawnDust(lion, 2);
      }
    } else if (lion.y > 0) {
      lion.phase = (lion.phase + dt * 1.4) % 1;
    }

    /* Pose-blandning (mjuka övergångar mellan beteenden) */
    var target = poseFor(lion.behavior);
    var k = 1 - Math.exp(-dt * 6.5);
    Object.keys(target).forEach(function (key) {
      if (typeof target[key] === 'number') lion.pose[key] = lerp(lion.pose[key], target[key], k);
    });
    lion.pose.legMode = target.legMode;

    /* Man-efterfjädring + squash-fjäder */
    var maneTarget = clamp(-lion.vx / (260 * u), -1, 1) * 0.16 + Math.sin(lion.t * 2.2) * 0.02;
    lion.maneVel += ((maneTarget - lion.maneLag) * 42 - lion.maneVel * 7) * dt;
    lion.maneLag += lion.maneVel * dt;
    lion.squashVel += (-lion.squash * 90 - lion.squashVel * 9) * dt;
    lion.squash = clamp(lion.squash + lion.squashVel * dt, -0.32, 0.32);

    /* Svansfysik: kedja av punkter som släpar efter kroppen */
    var pose = lion.pose;
    var tailBase = { x: -52, y: -pose.bodyY - 4 };
    var sway = Math.sin(lion.t * (lion.behavior === 'dance' ? 7 : 2.4)) * (4 + pose.tailUp * 5);
    for (var i = 0; i < lion.tail.length; i++) {
      var p = lion.tail[i];
      var anchor = i === 0 ? tailBase : lion.tail[i - 1];
      var restX = anchor.x - 8.5 - pose.tailUp * 1.5;
      var restY = anchor.y - pose.tailUp * 10 + (i > 3 ? (i - 3) * 3.5 : 0) + sway * i * 0.22;
      var spring = 34 - i * 3.4;
      p.vx += ((restX - p.x) * spring - p.vx * 6.5 - lion.vx / u * 0.55) * dt;
      p.vy += ((restY - p.y) * spring - p.vy * 6.5 + (lion.y > 0 ? 26 : 0)) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }

    /* Partiklar */
    stepParticles(lion.hearts, dt); stepParticles(lion.dust, dt); stepParticles(lion.bubbles, dt);
    if (lion.behavior === 'dance' && lion.rnd() < dt * 2.4)
      lion.notes.push({ x: 30 + lion.rnd() * 50, y: -120, vx: 12, vy: -30, t: 0, life: 1.6, s: 15 });
    stepParticles(lion.notes, dt);
    if (lion.behavior === 'sleep' && lion.rnd() < dt * 0.8)
      lion.zzz.push({ x: 58, y: -58, vx: 9, vy: -17, t: 0, life: 2.4, s: 13 + lion.rnd() * 9 });
    stepParticles(lion.zzz, dt);
    if (lion.roarRing > 0) { lion.roarRing += dt * 1.5; if (lion.roarRing > 1) lion.roarRing = 0; }
    if (lion.behavior === 'sneeze' && lion.tState > 0.42 && !lion._sneezed) {
      lion._sneezed = true; lion.squashVel -= 2.6;
      for (var si = 0; si < 14; si++)
        lion.dust.push({ x: 68 + lion.rnd() * 14, y: -74 + (lion.rnd() - 0.5) * 24,
          vx: lion.dir * (60 + lion.rnd() * 90), vy: -10 - lion.rnd() * 34,
          t: 0, life: 0.85, s: 4 + lion.rnd() * 5, c: '#bae6fd' });
      lion.say = 'Atjoo! 🤧'; lion.sayTimer = 2;
    }
    if (lion.behavior !== 'sneeze') lion._sneezed = false;
    if (lion.behavior === 'beg' && lion.tState < dt * 1.5) {
      lion.say = ['Snälla? 🥺', 'Bara en liten klapp? 💛', 'Titta på mig! 🦁'][Math.floor(lion.rnd() * 3)];
      lion.sayTimer = 3;
    }
    if (lion.sayTimer > 0) { lion.sayTimer -= dt; if (lion.sayTimer <= 0) lion.say = null; }
    return lion;
  }
  function beginTurn(lion, to) {
    if (lion.behavior === 'turn') return;
    lion.nextBehavior = isMoving(lion.behavior) ? lion.behavior : null;
    lion.turnTo = to;
    setBehavior(lion, 'turn', 1.2);
    lion.targetX = lion.targetX; /* behåll mål */
  }
  function stepParticles(arr, dt) {
    for (var i = arr.length - 1; i >= 0; i--) {
      var p = arr[i]; p.t += dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.t >= p.life) arr.splice(i, 1);
    }
  }

  /* ================= Ritning ================= */
  function draw(ctx, lion, groundY) {
    var u = lion.size / 150;
    var pose = lion.pose;
    var gait = GAITS[lion.gait] || GAITS.trot;
    var moving = lion.speed > 14 && lion.y === 0;
    var bob = 0, pitch = pose.pitch;
    if (moving) {
      bob = Math.abs(Math.sin(lion.phase * Math.PI * 2)) * gait.bob;
      pitch += Math.sin(lion.phase * Math.PI * 2 + 0.7) * gait.pitch;
    }
    if (lion.y > 0) pitch += clamp(-lion.vy / 900, -0.34, 0.4);
    if (lion.behavior === 'dance') bob = Math.abs(Math.sin(lion.t * 7)) * 9;
    var breathe = Math.sin(lion.t * (lion.behavior === 'sleep' ? 1.1 : 2.1)) * 0.018;

    /* Skugga */
    var shScale = clamp(1 - lion.y / 340, 0.35, 1);
    ctx.save();
    ctx.globalAlpha = 0.26 * shScale;
    ctx.fillStyle = '#3b0764';
    ctx.beginPath();
    ctx.ellipse(lion.x, groundY + 4 * u, 62 * u * shScale, 10 * u * shScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    /* Boll + fjäril under/över */
    if (lion.ball.active) drawBall(ctx, lion, groundY, u);

    ctx.save();
    ctx.translate(lion.x, groundY - lion.y);
    ctx.scale(lion.facing * u * (1 + lion.squash * 0.55), u * (1 - lion.squash));
    ctx.translate(0, -bob);

    drawTail(ctx, lion);
    /* Bortre ben */
    drawLeg(ctx, lion, 1, true, moving);
    drawLeg(ctx, lion, 3, true, moving);
    drawBody(ctx, lion, pitch, breathe);
    /* Nära ben */
    drawLeg(ctx, lion, 2, false, moving);
    drawLeg(ctx, lion, 0, false, moving);
    drawHead(ctx, lion, pitch);
    ctx.restore();

    if (lion.butterfly.active) drawButterfly(ctx, lion, groundY, u);
    drawParticles(ctx, lion, groundY, u);
  }

  function legAnchors(lion) {
    var by = lion.pose.bodyY;
    return [
      { hip: { x: 38, y: -by + 14 }, base: { x: 45, y: 0 }, bend: -1, front: true },
      { hip: { x: 29, y: -by + 12 }, base: { x: 34, y: 0 }, bend: -1, front: true },
      { hip: { x: -36, y: -by + 13 }, base: { x: -33, y: 0 }, bend: 1, front: false },
      { hip: { x: -44, y: -by + 11 }, base: { x: -45, y: 0 }, bend: 1, front: false }
    ];
  }
  function drawLeg(ctx, lion, leg, far, moving) {
    var pose = lion.pose, a = legAnchors(lion)[leg];
    var foot = { x: a.base.x, y: a.base.y };
    var mode = pose.legMode;
    if (lion.behavior === 'turn') {
      var tp = Math.sin(clamp(lion.tState / 0.5, 0, 1) * Math.PI);
      foot.y -= (leg % 2 === 0 ? tp : 1 - tp) * 9;
      foot.x += (leg < 2 ? 6 : -6) * tp;
    } else if (moving || (lion.y > 0 && lion.behavior !== 'drag' && lion.behavior !== 'fall')) {
      var ft = footTarget(lion.gait, leg, lion.phase);
      foot.x = a.base.x + ft.x; foot.y = ft.y;
      if (lion.y > 0) foot.y -= 7;
    } else if (mode === 'sit' || mode === 'wash' || mode === 'bath') {
      if (a.front) { foot = { x: a.base.x + 4, y: 0 }; }
      else { foot = { x: a.hip.x + 30, y: -3 }; } /* bakben vikt framåt */
      if (mode === 'wash' && leg === 0) {
        var lick = Math.sin(lion.t * 6.2);
        foot = { x: 52 + lick * 5, y: -72 + Math.abs(lick) * 9 };
      }
    } else if (mode === 'lie') {
      foot = a.front ? { x: a.hip.x + 40, y: -2 } : { x: a.hip.x + 34, y: -2 };
    } else if (mode === 'stretch') {
      foot = a.front ? { x: a.hip.x + 52, y: -1 } : { x: a.base.x - 8, y: 0 };
    } else if (mode === 'dance') {
      if (a.front) {
        var w = Math.sin(lion.t * 7 + (leg === 0 ? 0 : Math.PI));
        foot = { x: (leg === 0 ? 68 : 30) + w * 11, y: -96 + Math.cos(lion.t * 7 + leg) * 13 };
      } else {
        foot = { x: a.base.x + Math.sin(lion.t * 7 + leg * 2) * 7, y: -Math.max(0, Math.sin(lion.t * 7 + leg * 2.4)) * 6 };
      }
    } else if (mode === 'dangle') {
      var sw = Math.sin(lion.t * 5.2 + leg * 1.7) * 11;
      foot = { x: a.base.x + sw, y: 16 + Math.cos(lion.t * 4.3 + leg) * 5 };
    }
    var knee = ik(a.hip, foot, 31, 31, a.bend);
    ctx.save();
    ctx.strokeStyle = far ? FAR : FUR_DARK;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.lineWidth = far ? 12.5 : 14.5;
    ctx.beginPath(); ctx.moveTo(a.hip.x, a.hip.y);
    ctx.quadraticCurveTo(knee.x, knee.y, foot.x, foot.y); ctx.stroke();
    /* Lår/muskulatur på bakben */
    if (!a.front) {
      ctx.fillStyle = far ? FAR : FUR;
      ctx.beginPath();
      ctx.ellipse(a.hip.x + 3, a.hip.y + 9, 15, 19, 0.35, 0, Math.PI * 2); ctx.fill();
    }
    /* Tass */
    ctx.fillStyle = far ? '#a16207' : CREAM;
    ctx.beginPath(); ctx.ellipse(foot.x + 4, foot.y - 2.5, 9.5, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(124,45,18,.45)'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(foot.x + 8, foot.y - 6); ctx.lineTo(foot.x + 8, foot.y - 1);
    ctx.moveTo(foot.x + 12, foot.y - 5); ctx.lineTo(foot.x + 12, foot.y - 1);
    ctx.stroke();
    ctx.restore();
  }

  function drawBody(ctx, lion, pitch, breathe) {
    var pose = lion.pose, by = pose.bodyY;
    ctx.save();
    ctx.translate(0, -by); ctx.rotate(pitch);
    var grad = ctx.createRadialGradient(-8, -16, 12, 0, 0, 86);
    grad.addColorStop(0, FUR_LIGHT); grad.addColorStop(0.62, FUR); grad.addColorStop(1, FUR_DARK);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, 54, 31 * (1 + breathe), 0, 0, Math.PI * 2); ctx.fill();
    /* Bröstkorg + mage */
    ctx.fillStyle = 'rgba(255,247,237,.92)';
    ctx.beginPath(); ctx.ellipse(12, 14, 38, 17, -0.06, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = FUR_LIGHT;
    ctx.beginPath(); ctx.ellipse(38, -8, 26, 25, 0, 0, Math.PI * 2); ctx.fill();
    /* Ryggmarkering */
    ctx.strokeStyle = 'rgba(180,83,9,.5)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-44, -22);
    ctx.quadraticCurveTo(0, -33, 40, -24); ctx.stroke();
    ctx.restore();
  }

  function drawTail(ctx, lion) {
    var pts = lion.tail;
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (var i = pts.length - 1; i > 0; i--) {
      ctx.strokeStyle = i > 3 ? FUR_DARK : FUR;
      ctx.lineWidth = 9 - i * 0.9;
      ctx.beginPath(); ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
      ctx.lineTo(pts[i].x, pts[i].y); ctx.stroke();
    }
    var tip = pts[pts.length - 1];
    for (var j = 0; j < 7; j++) {
      ctx.fillStyle = MANE[j % MANE.length];
      var ang = j / 7 * Math.PI * 2 + lion.t * 1.4;
      ctx.beginPath();
      ctx.ellipse(tip.x + Math.cos(ang) * 7, tip.y + Math.sin(ang) * 7, 8.5, 5.5, ang, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawHead(ctx, lion, bodyPitch) {
    var pose = lion.pose;
    var hx = pose.headX, hy = pose.headY;
    if (lion.behavior === 'eat') hy += Math.abs(Math.sin(lion.t * 5.4)) * 7;
    if (lion.behavior === 'sniff') hy += Math.sin(lion.t * 9) * 2.4;
    if (lion.behavior === 'wash' || lion.behavior === 'bath') hx += Math.sin(lion.t * 6.2) * 3;
    ctx.save();
    ctx.translate(hx, hy); ctx.rotate(pose.headPitch + bodyPitch * 0.35);

    /* Regnbågsman i två lager med eftersläpning */
    var puff = pose.puff * lion.maneScale;
    for (var layer = 0; layer < 2; layer++) {
      var n = layer === 0 ? 16 : 12;
      var rad = (layer === 0 ? 37 : 30) * puff;
      var lag = lion.maneLag * (layer === 0 ? 1 : 0.55);
      for (var i = 0; i < n; i++) {
        var ang = (i / n) * Math.PI * 2 + lag + layer * 0.26;
        var wob = 1 + Math.sin(lion.t * 3 + i * 1.7) * 0.045;
        ctx.fillStyle = MANE[(i + layer * 3) % MANE.length];
        ctx.save();
        ctx.translate(Math.cos(ang) * rad * 0.82, Math.sin(ang) * rad * 0.82);
        ctx.rotate(ang + Math.PI / 2 + lag * 0.7);
        ctx.beginPath();
        ctx.ellipse(0, 0, 10.5 * puff * wob, 19 * puff * wob, 0, 0, Math.PI * 2);
        ctx.fill(); ctx.restore();
      }
    }
    /* Öra med ryck */
    var twitch = lion.earTwitch > 0 ? Math.sin(lion.earTwitch * 40) * 0.3 : 0;
    ctx.save(); ctx.translate(-13, -24); ctx.rotate(-0.25 + twitch);
    ctx.fillStyle = FUR_DARK;
    ctx.beginPath(); ctx.ellipse(0, 0, 10, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fbcfe8';
    ctx.beginPath(); ctx.ellipse(1, 1, 5.5, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    /* Ansikte */
    var fg = ctx.createRadialGradient(-7, -10, 6, 0, 0, 36);
    fg.addColorStop(0, '#fde68a'); fg.addColorStop(0.65, FUR_LIGHT); fg.addColorStop(1, FUR);
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.ellipse(0, 0, 29, 27, 0, 0, Math.PI * 2); ctx.fill();
    /* Nosparti */
    ctx.fillStyle = CREAM;
    ctx.beginPath(); ctx.ellipse(15, 10, 17, 13, 0.08, 0, Math.PI * 2); ctx.fill();
    /* Kind */
    ctx.fillStyle = 'rgba(249,168,212,.8)';
    ctx.beginPath(); ctx.ellipse(-9, 9, 7.5, 5.5, 0, 0, Math.PI * 2); ctx.fill();
    /* Nos */
    ctx.fillStyle = NOSE;
    ctx.beginPath();
    ctx.moveTo(19, 1); ctx.quadraticCurveTo(27, -2, 31, 2);
    ctx.quadraticCurveTo(28, 9, 23, 9); ctx.quadraticCurveTo(18, 7, 19, 1);
    ctx.fill();
    /* Mun */
    var mouth = pose.mouth;
    if (lion.behavior === 'eat') mouth = 0.25 + Math.abs(Math.sin(lion.t * 5.4)) * 0.45;
    if (mouth > 0.12) {
      ctx.fillStyle = '#9a3412';
      ctx.beginPath();
      ctx.ellipse(19, 13 + mouth * 4, 7 + mouth * 4, 3 + mouth * 8, 0.15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f472b6';
      ctx.beginPath();
      ctx.ellipse(20, 16 + mouth * 6, 5 + mouth * 2.5, 2.6 + mouth * 3, 0.1, 0, Math.PI * 2); ctx.fill();
      if (lion.behavior === 'roar') { /* små tänder */
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.moveTo(13, 9); ctx.lineTo(17, 9); ctx.lineTo(15, 15); ctx.closePath();
        ctx.moveTo(25, 9); ctx.lineTo(29, 10); ctx.lineTo(26, 16); ctx.closePath(); ctx.fill();
      }
    } else {
      ctx.strokeStyle = '#7c2d12'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(23, 10);
      ctx.quadraticCurveTo(20, 16, 13, 15); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(23, 10);
      ctx.quadraticCurveTo(27, 15, 31, 13); ctx.stroke();
    }
    /* Morrhår */
    ctx.strokeStyle = 'rgba(124,45,18,.55)'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
    for (var wI = -1; wI <= 1; wI++) {
      ctx.beginPath(); ctx.moveTo(24, 8 + wI * 3);
      ctx.quadraticCurveTo(38, 6 + wI * 5, 47, 4 + wI * 7); ctx.stroke();
    }
    /* Öga: blinkar, tittar mot färdriktning/pekare */
    var eyeOpen = pose.eye * (lion.blink > 0 ? 0.08 : 1);
    if (lion.mood === 'karleksfull' && lion.behavior === 'pet') {
      ctx.fillStyle = '#ec4899'; heartPath(ctx, 9, -7, 8); ctx.fill();
    } else if (eyeOpen < 0.22) {
      ctx.strokeStyle = '#7c2d12'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(2, -7);
      ctx.quadraticCurveTo(9, -2, 16, -7); ctx.stroke();
    } else {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.ellipse(9, -8, 7.6, 8.6 * eyeOpen, 0, 0, Math.PI * 2); ctx.fill();
      var px = 9 + clamp(lion.lookX, -1, 1) * 3.2, py = -8 + clamp(lion.lookY, -1, 1) * 2.6;
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.ellipse(px, py, 4.1, 5.2 * eyeOpen, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(px + 1.6, py - 2, 1.7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(124,45,18,.8)'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(1.5, -13.5);
      ctx.quadraticCurveTo(9, -17.5, 16.5, -13); ctx.stroke();
    }
    /* Bryn vid ryt/hungrig */
    if (lion.behavior === 'roar' || lion.mood === 'hungrig') {
      ctx.strokeStyle = '#7c2d12'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(1, -19); ctx.lineTo(16, -15.5); ctx.stroke();
    }
    ctx.restore();

    /* Ryt-ringar */
    if (lion.roarRing > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(249,115,22,' + (0.75 * (1 - lion.roarRing)) + ')';
      ctx.lineWidth = 4; ctx.lineCap = 'round';
      for (var rI = 0; rI < 3; rI++) {
        var rr = 26 + lion.roarRing * 85 + rI * 17;
        ctx.beginPath();
        ctx.arc(hx + 30, hy + 6, rr, -0.85, 0.85); ctx.stroke();
      }
      ctx.restore();
    }
    /* Vattenmelon vid matning */
    if (lion.behavior === 'eat') {
      ctx.save(); ctx.translate(88, -8);
      ctx.fillStyle = '#16a34a';
      ctx.beginPath(); ctx.arc(0, 0, 17, 0.15 * Math.PI, 0.85 * Math.PI); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath(); ctx.arc(0, -1.5, 13.5, 0.15 * Math.PI, 0.85 * Math.PI); ctx.closePath(); ctx.fill();
      ctx.fillStyle = INK;
      [[-7, 3], [0, 6], [7, 3]].forEach(function (p) {
        ctx.beginPath(); ctx.ellipse(p[0], p[1], 1.5, 2.2, 0, 0, Math.PI * 2); ctx.fill();
      });
      ctx.restore();
    }
  }
  function heartPath(ctx, cx, cy, r) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + r * 0.9);
    ctx.bezierCurveTo(cx - r * 1.5, cy - r * 0.1, cx - r * 0.7, cy - r * 1.25, cx, cy - r * 0.35);
    ctx.bezierCurveTo(cx + r * 0.7, cy - r * 1.25, cx + r * 1.5, cy - r * 0.1, cx, cy + r * 0.9);
    ctx.closePath();
  }
  function drawBall(ctx, lion, groundY, u) {
    var b = lion.ball, r = 13 * u;
    ctx.save();
    ctx.globalAlpha = 0.22; ctx.fillStyle = '#3b0764';
    ctx.beginPath(); ctx.ellipse(b.x, groundY + 3 * u, r * 0.95, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.translate(b.x, groundY - b.y); ctx.rotate(b.spin);
    var cols = ['#ec4899', '#f59e0b', '#38bdf8', '#22c55e'];
    for (var i = 0; i < 4; i++) {
      ctx.fillStyle = cols[i];
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, i * Math.PI / 2, (i + 1) * Math.PI / 2); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.beginPath(); ctx.arc(-r * 0.34, -r * 0.38, r * 0.24, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function drawButterfly(ctx, lion, groundY, u) {
    var bf = lion.butterfly;
    var flap = Math.abs(Math.sin(bf.t * 17)) * 0.85 + 0.15;
    ctx.save();
    ctx.translate(bf.x, groundY - bf.y);
    ctx.scale(bf.dir * u * 1.5, u * 1.5);
    var cols = ['#c084fc', '#f472b6'];
    for (var s = -1; s <= 1; s += 2) {
      ctx.fillStyle = cols[s < 0 ? 0 : 1];
      ctx.save(); ctx.scale(flap, 1);
      ctx.beginPath(); ctx.ellipse(s * 10, -7, 11, 7.5, s * -0.55, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(s * 8, 5, 8.5, 6, s * 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      ctx.beginPath(); ctx.arc(s * 12, -8, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#4c1d95';
    ctx.beginPath(); ctx.ellipse(0, 0, 3.2, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#4c1d95'; ctx.lineWidth = 1.7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(1, -9); ctx.quadraticCurveTo(7, -16, 11, -15); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-1, -9); ctx.quadraticCurveTo(-7, -16, -11, -15); ctx.stroke();
    ctx.restore();
  }
  function drawParticles(ctx, lion, groundY, u) {
    ctx.save();
    lion.dust.forEach(function (p) {
      ctx.globalAlpha = 0.34 * (1 - p.t / p.life);
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.arc(lion.x + p.x * u, groundY + p.y * u, p.s * u * (1 + p.t * 1.6), 0, Math.PI * 2); ctx.fill();
    });
    lion.bubbles.forEach(function (p) {
      ctx.globalAlpha = 0.75 * (1 - p.t / p.life);
      ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 1.8 * u;
      ctx.beginPath(); ctx.arc(lion.x + p.x * u, groundY - lion.y + p.y * u, p.s * u, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(186,230,253,.35)'; ctx.fill();
    });
    lion.hearts.forEach(function (p) {
      ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1);
      ctx.fillStyle = p.c;
      heartPath(ctx, lion.x + p.x * u, groundY - lion.y + p.y * u, p.s * u); ctx.fill();
    });
    ctx.globalAlpha = 1;
    lion.notes.forEach(function (p) {
      ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1);
      ctx.fillStyle = '#7c3aed';
      ctx.font = '900 ' + Math.round(p.s * u) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('♪', lion.x + p.x * u, groundY - lion.y + p.y * u);
    });
    lion.zzz.forEach(function (p) {
      ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1) * 0.9;
      ctx.fillStyle = '#a78bfa';
      ctx.font = '900 ' + Math.round(p.s * u) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('z', lion.x + p.x * u, groundY - lion.y + p.y * u);
    });
    ctx.restore();
  }

  var api = { MANE: MANE, GAITS: GAITS, BEHAVIORS: BEHAVIORS, POSES: POSES,
    legPhase: legPhase, footTarget: footTarget, ik: ik, createLion: createLion,
    setBehavior: setBehavior, chooseBehavior: chooseBehavior, durationFor: durationFor,
    speedFor: speedFor, isMoving: isMoving, update: update, draw: draw,
    interact: interact, throwBall: throwBall, summonButterfly: summonButterfly,
    greetReturn: greetReturn, lionHour: lionHour,
    startJump: startJump, spawnHearts: spawnHearts, poseFor: poseFor };
  root.SolleLion = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
