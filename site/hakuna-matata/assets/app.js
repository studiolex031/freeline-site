/* Hakuna Matata — app-UI. Allt sparas lokalt på enheten; delning sker via
   länkar där meddelandet ligger i URL:en. Ingen server, inga fejkade användare. */
(function () {
  'use strict';
  var Core = window.HakunaCore;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function todayStr(offset) { var d = new Date(); d.setDate(d.getDate() + (offset || 0));
    return d.toISOString().slice(0, 10); }

  /* Plus aktiveras på enheten efter köp (redirect ?tack=1). */
  if (new URLSearchParams(location.search).get('tack') === '1') store.set('hm-plus', true);
  var isPlus = !!store.get('hm-plus', false);

  /* Himmel efter tid + val */
  function setTheme(t) {
    document.body.dataset.theme = t;
    $$('.themes button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.theme === t); });
    store.set('hm-theme', t);
  }
  $$('.themes button').forEach(function (b) { b.onclick = function () { setTheme(b.dataset.theme); }; });
  setTheme(store.get('hm-theme', null) || Core.themeForHour(new Date().getHours()));

  /* Stjärnor + bubblor */
  var sky = $('.sky');
  if (sky && !reduced) {
    for (var i = 0; i < 70; i++) {
      var st = document.createElement('div'); st.className = 'star';
      var sz = 2 + Math.random() * 3;
      st.style.cssText = 'width:' + sz + 'px;height:' + sz + 'px;left:' + Math.random() * 100 +
        '%;top:' + Math.random() * 55 + '%;animation-delay:' + (Math.random() * 3) + 's';
      sky.appendChild(st);
    }
    for (var j = 0; j < 9; j++) {
      var bb = document.createElement('div'); bb.className = 'bubble';
      var bs = 22 + Math.random() * 62;
      bb.style.cssText = 'width:' + bs + 'px;height:' + bs + 'px;left:' + Math.random() * 94 +
        '%;top:' + (8 + Math.random() * 70) + '%;animation-delay:' + (-Math.random() * 9) + 's';
      sky.appendChild(bb);
    }
  }

  /* Solle i hero: riktigt animerat lejon som springer i hero-ytan */
  var Lion = window.SolleLion;
  var Commands = window.SolleCommands;
  var Sprite = window.SolleSprite;
  /* Detaljrika för-renderade 3D-frames (spriteatlas) — samma Solle
     på webb och Android. 2D-lejonet är fallback om atlasen saknas. */
  function makeRenderer(canvas) {
    if (!Sprite) return null;
    try { return Sprite.createRenderer(canvas); } catch (e) { return null; }
  }
  var lionInstances = []; /* {lion, canvas, ground(), width(), visible} */
  function makeLionCanvas(el, size, seed, startBehavior) {
    var canvas = document.createElement('canvas');
    canvas.className = 'solle-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Solle, det lilla animerade lejonet med regnbågsman');
    el.appendChild(canvas);
    var lion = Lion.createLion({ x: 160, size: size, seed: seed, reduced: reduced });
    if (startBehavior) Lion.setBehavior(lion, startBehavior, 4);
    var inst = { lion: lion, canvas: canvas, visible: true, renderer: undefined };
    lionInstances.push(inst);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { inst.visible = es[0].isIntersecting; })
        .observe(canvas);
    }
    return inst;
  }
  $$('[data-solle]').forEach(function (el) {
    el.innerHTML = '';
    makeLionCanvas(el, 205, 777, reduced ? 'sit' : 'run');
  });

  function toast(msg) {
    var t = $('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('show'); }, 3400);
  }
  function confetti() {
    if (reduced) return;
    var colors = ['#f97316', '#ec4899', '#8b5cf6', '#22c55e', '#eab308', '#38bdf8'];
    for (var i = 0; i < 80; i++) {
      var c = document.createElement('div'); c.className = 'confetti';
      c.style.left = Math.random() * 100 + 'vw'; c.style.top = '-20px';
      c.style.background = colors[i % colors.length];
      c.style.setProperty('--x', (Math.random() * 260 - 130) + 'px');
      c.style.animationDelay = (Math.random() * 0.35) + 's';
      document.body.appendChild(c);
      (function (el) { setTimeout(function () { el.remove(); }, 2300); })(c);
    }
  }

  /* Solpoäng + streak */
  var score = store.get('hm-score', 0);
  var streak = Core.streakUpdate(store.get('hm-streak', null), todayStr(0), todayStr(-1));
  store.set('hm-streak', streak);
  function addScore(n) { score += n; store.set('hm-score', score); renderScore(); }
  function renderScore() {
    var el = $('#score'); if (el) el.textContent = score;
    var st = $('#streak'); if (st) st.textContent = streak.count;
  }

  /* ---------- Bygg app-UI ---------- */
  var app = $('#app');
  if (!app) return;
  var moodBtns = Core.MOODS.map(function (m) {
    return '<button class="mood" data-id="' + m.id + '" aria-label="' + m.label + '">' +
      m.emoji + '<small>' + m.label + '</small></button>';
  }).join('');
  var soundBtns = Object.keys(Core.SOUNDSCAPES).map(function (id) {
    var sc = Core.SOUNDSCAPES[id];
    var badge = sc.free ? 'Gratis' : (isPlus ? 'Plus ✓' : 'Plus');
    return '<button class="sound" data-id="' + id + '" aria-pressed="false">' +
      '<span class="badge">' + badge + '</span><b>' + sc.emoji + ' ' + sc.name + '</b>' +
      '<span>' + sc.desc + '</span></button>';
  }).join('');
  var careBtns = Object.keys(Core.SOLLE_ACTIONS).map(function (id) {
    return '<button class="care" data-action="' + id + '">' + Core.SOLLE_ACTIONS[id].label + '</button>';
  }).join('');
  var presetBtns = Core.PEPP.slice(0, 4).map(function (p) {
    return '<button class="preset" data-msg="' + esc(p) + '">' + esc(p.slice(0, 34)) + '…</button>';
  }).join('');
  var dayChecks = Core.CHALLENGE_DAYS.map(function (d, i) {
    return '<label><input type="checkbox" class="chday" data-i="' + i + '"> Dag ' + (i + 1) + ': ' + d + '</label>';
  }).join('');

  app.innerHTML =
  '<section class="card receiver" id="receiver" hidden></section>' +

  '<section class="card" id="solle-card">' +
    '<h2>Solle 🦁 ditt lilla solskenslejon</h2>' +
    '<p>Solle är pytteliten (1,5 cm), hypersöt och lever sitt eget liv längst ner på skärmen. Tryck på honom och be honom om saker — ”dansa”, ”peppa mig”, ”sätt timer på 5 minuter” — så utför han det. Allt sparas på den här enheten.</p>' +
    '<div class="speech" id="solle-say">Hej! Jag är Solle. ☀️</div>' +
    '<div class="solle-stage" id="solle-stage"><div class="hearts" id="hearts"></div><div id="solle-fig"></div></div>' +
    '<div class="playgrid">' +
      '<button class="care play" id="play-ball">Kasta bollen 🎾</button>' +
      '<button class="care play" id="play-butterfly">Fjäril 🦋</button>' +
      '<button class="care play" id="play-roar">Litet ryt 🦁</button>' +
      '<button class="care play" id="play-jump">Hoppa ✨</button>' +
      '<button class="care play" id="play-spin">Snurra 🌀</button>' +
      '<button class="care play" id="play-roll">Rulla 🤸</button>' +
    '</div>' +
    '<p class="small" style="text-align:center">Pyttelilla Solle springer fritt längst ner på skärmen — tryck på honom för att be om något, dra och släpp för att se honom landa. 🎾</p>' +
    '<button class="big" id="ask-open">💬 Be Solle om något</button>' +
    '<p style="text-align:center"><b id="solle-stage-label"></b> · <span id="solle-xp"></span> omsorgspoäng · ❤️ <span id="solle-days"></span> omsorgsdagar</p>' +
    '<div class="meters">' +
      meter('mattnad', '🍉 Mättnad') + meter('gladje', '💛 Glädje') +
      meter('energi', '⚡ Energi') + meter('renlighet', '🫧 Renlighet') +
    '</div>' +
    '<div class="caregrid">' + careBtns + '</div>' +
  '</section>' +

  '<section class="card"><h2>Hur känns det just nu?</h2><p>Tryck på det som stämmer. Inget svar är fel — Solle lyssnar.</p>' +
    '<div class="moods">' + moodBtns + '</div>' +
    '<div class="reply" id="mood-reply" aria-live="polite">Välj en känsla så möter vi dig där du är.</div></section>' +

  '<section class="card"><h2>Tryck för pepp 🌈</h2>' +
    '<div class="pepp" id="pepp" aria-live="polite">' + esc(Core.PEPP[0]) + '</div>' +
    '<button class="big" id="pepp-btn">Ge mig lite solsken ☀️</button>' +
    '<div class="sharegrid"><button class="btn btn-ghost" id="card-btn">🖼️ Gör peppkort av texten</button>' +
    '<button class="btn btn-ghost" id="wall-save-btn">📌 Spara på solväggen</button></div></section>' +

  '<section class="card" id="skicka"><h2>Skicka solsken till en vän ☀️💌</h2>' +
    '<p>Skriv en pepp och skapa en personlig länk. Meddelandet ligger i själva länken — inget lagras på någon server. Vännen kan skicka vidare och solkedjan växer.</p>' +
    '<label class="f">Ditt namn<input type="text" id="from-name" maxlength="40" placeholder="T.ex. Alexander"></label>' +
    '<label class="f">Din pepp<textarea id="send-msg" maxlength="240" placeholder="Skriv något varmt…"></textarea></label>' +
    '<div class="presets">' + presetBtns + '</div>' +
    '<button class="big" id="make-link">Skapa solskenslänk ✨</button>' +
    '<div class="linkbox" id="linkbox"></div>' +
    '<div class="sharegrid" id="sharegrid" hidden>' +
      '<button class="btn btn-sun" id="share-native">Dela… 📲</button>' +
      '<button class="btn btn-ghost" id="share-copy">Kopiera länk 🔗</button>' +
      '<a class="btn btn-ghost" id="share-wa" target="_blank" rel="noopener">WhatsApp 💬</a>' +
      '<button class="btn btn-ghost" id="share-card">Peppkort som bild 🖼️</button>' +
    '</div></section>' +

  '<section class="card"><h2>Solväggen 🌻</h2>' +
    '<p>Dina sparade pepp och mottagna solsken — <b>endast på den här enheten</b>, ingen annan ser dem. Längst ner finns kuraterade pepp från oss.</p>' +
    '<div class="wall" id="wall"></div></section>' +

  '<section class="card" id="musik"><h2>Ambientmusik 🎵</h2>' +
    '<p>Högkvalitativ ambiance som skapas live i din webbläsare — varma ackord, mjuka klockor, naturljud och reverb. Helt egen musik, inga inspelade låtar. Tryck på ett ljudlandskap för att spela, tryck igen för att pausa.</p>' +
    '<div class="sounds">' + soundBtns + '</div>' +
    '<div class="musicctl"><label>Volym <input type="range" id="vol" min="0" max="100" value="80" aria-label="Volym"></label>' +
    '<label>Timer <select id="timer" aria-label="Sömntimer"><option value="0">Av</option>' +
    '<option value="5">5 min</option><option value="10">10 min</option><option value="20">20 min</option></select></label>' +
    '<span id="music-status" aria-live="polite"></span></div>' +
    (isPlus ? '<p class="small">💛 Plus är aktivt på den här enheten — alla ljudlandskap är upplåsta.</p>'
            : '<p class="small">Soluppgång är gratis. Regnskog, Havsbris och Stjärnhimmel ingår i <a href="#plus">Hakuna Matata Plus</a> (29 kr/mån, 14 dagar gratis utan kort).</p>') +
  '</section>' +

  '<section class="card"><h2>Andas med solen 🌤️</h2><p>4 sekunder in · håll 4 · 6 sekunder ut. Tre varv räcker för att landa. Solle andas med dig.</p>' +
    '<div class="breath"><div class="orb" id="orb">Redo?</div></div>' +
    '<button class="big alt" id="breath-btn">Starta andningen</button></section>' +

  '<section class="card" id="utmaning"><h2>7 dagar solsken 🌈</h2>' +
    '<p id="challenge-intro">En liten grupputmaning: bjud in vänner med en länk och bocka av en solig sak om dagen. Avbockningarna sparas lokalt hos var och en.</p>' +
    '<div class="days">' + dayChecks + '</div>' +
    '<div class="sharegrid"><button class="btn btn-sun" id="challenge-share">Bjud in vänner 📲</button>' +
    '<button class="btn btn-ghost" id="challenge-copy">Kopiera inbjudningslänk 🔗</button></div></section>' +

  '<section class="card steps"><h2>Dagens lilla steg &amp; tacksamhet</h2><p>Små steg räknas. Alla steg räknas.</p>' +
    '<label><input type="checkbox" class="step"> Gå ut och känn luften i 2 minuter 🌤️</label>' +
    '<label><input type="checkbox" class="step"> Skicka solsken till någon 💌</label>' +
    '<label><input type="checkbox" class="step"> Drick ett glas vatten och sträck på dig 💧</label>' +
    '<div class="row"><input type="text" id="grat" maxlength="90" placeholder="Idag är jag tacksam för…">' +
    '<button id="grat-btn">Spara 💚</button></div>' +
    '<div class="score"><span>☀️ Solpoäng <b id="score">0</b></span><span>🔥 Dagstreak <b id="streak">1</b></span></div></section>';

  function meter(id, label) {
    return '<div class="meter"><label>' + label + ' <span id="m-' + id + '-v"></span></label>' +
      '<div class="bar"><i id="m-' + id + '"></i></div></div>';
  }

  /* ---------- Solle Tamagotchi ---------- */
  var solle = Core.solleDecay(store.get('hm-solle', null) || Core.solleNew(), Date.now());
  var solleMoodOverride = null, overrideTimer = null;
  var stageInst = makeLionCanvas($('#solle-fig'), 195, 4242, 'idle');
  function syncLions() {
    var stage = Core.solleStage(solle.xp || 0);
    lionInstances.forEach(function (inst) {
      inst.lion.meters = { mattnad: solle.mattnad, gladje: solle.gladje,
        energi: solle.energi, renlighet: solle.renlighet };
      inst.lion.maneScale = stage.mane;
      inst.lion.mood = solleMoodOverride || Core.solleMood(solle);
    });
  }
  function renderSolle(say) {
    var stage = Core.solleStage(solle.xp || 0);
    syncLions();
    $('#solle-stage-label').textContent = stage.label;
    $('#solle-xp').textContent = solle.xp || 0;
    $('#solle-days').textContent = solle.careDays || 0;
    ['mattnad', 'gladje', 'energi', 'renlighet'].forEach(function (k) {
      $('#m-' + k).style.width = solle[k] + '%';
      $('#m-' + k + '-v').textContent = solle[k] + ' %';
    });
    if (say) $('#solle-say').textContent = say;
    store.set('hm-solle', solle);
  }
  function hearts() {
    if (reduced) return;
    var box = $('#hearts');
    for (var i = 0; i < 7; i++) {
      var h = document.createElement('span'); h.className = 'heart';
      h.textContent = ['💛', '🧡', '💖', '☀️'][i % 4];
      h.style.left = (28 + Math.random() * 44) + '%'; h.style.top = '46%';
      h.style.animationDelay = (i * 0.09) + 's';
      box.appendChild(h);
      (function (el) { setTimeout(function () { el.remove(); }, 1900); })(h);
    }
  }
  function solleReact(mood, say, ms) {
    solleMoodOverride = mood; renderSolle(say);
    clearTimeout(overrideTimer);
    overrideTimer = setTimeout(function () { solleMoodOverride = null; renderSolle(); }, ms || 4200);
  }
  $$('.care').forEach(function (b) {
    b.onclick = function () {
      var res = Core.solleAct(solle, b.dataset.action, todayStr(0));
      solle = res.state;
      var mood = b.dataset.action === 'sov' ? 'somnig'
        : b.dataset.action === 'lek' ? 'dansande' : 'karleksfull';
      solleReact(mood, res.say);
      Lion.interact(stageInst.lion, b.dataset.action);
      if (window.__roamLion) Lion.interact(window.__roamLion, b.dataset.action);
      hearts(); addScore(2);
      if (b.dataset.action === 'lek') confetti();
    };
  });
  renderSolle(Core.solleNeed(solle));
  setInterval(function () { solle = Core.solleDecay(solle, Date.now()); renderSolle(); }, 60000);

  /* ---------- Humörkoll ---------- */
  $$('.mood').forEach(function (b) {
    b.onclick = function () {
      $$('.mood').forEach(function (x) { x.classList.remove('sel'); });
      b.classList.add('sel');
      var m = Core.MOODS.filter(function (x) { return x.id === b.dataset.id; })[0];
      $('#mood-reply').textContent = m.reply;
      store.set('hm-mood-' + todayStr(0), m.id);
      addScore(1);
      if (m.id === 'tungt' || m.id === 'orolig') {
        solleReact('karleksfull', 'Jag är här hos dig. Ska vi andas med solen en stund? 🌤️', 6000);
        if (window.__roamLion) { Lion.setBehavior(window.__roamLion, 'sit', 6);
          window.__roamLion.say = 'Jag sitter här hos dig 💛'; window.__roamLion.sayTimer = 4; }
      } else if (m.id === 'toppen') {
        solleReact('dansande', 'Ja! Den energin smittar! 🎶', 5000);
        if (window.__roamLion) Lion.setBehavior(window.__roamLion, 'run', 4);
      } else solleReact('glad', 'Tack för att du berättade. Allt blir bra. ☀️', 5000);
    };
  });

  /* ---------- Pepp + solvägg ---------- */
  var peppIdx = Math.floor(Math.random() * Core.PEPP.length);
  $('#pepp').textContent = Core.PEPP[peppIdx];
  $('#pepp-btn').onclick = function () {
    peppIdx = (peppIdx + 1 + Math.floor(Math.random() * 3)) % Core.PEPP.length;
    $('#pepp').textContent = Core.PEPP[peppIdx];
    confetti(); addScore(2);
    solleReact('dansande', 'Solsken! ☀️', 2600);
    if (window.__roamLion) Lion.startJump(window.__roamLion, 1.1);
  };
  function wallItems() { return store.get('hm-wall', []); }
  function renderWall() {
    var mine = wallItems().slice(-8).reverse().map(function (w) {
      return '<div class="wallnote">' + esc(w.text) + '<small>' + esc(w.from) + ' · sparat på din enhet</small></div>';
    }).join('');
    var curated = Core.CURATED.map(function (w) {
      return '<div class="wallnote">' + esc(w.text) + '<small>' + esc(w.from) + '</small></div>';
    }).join('');
    $('#wall').innerHTML = (mine || '<p class="small">Inget sparat ännu — mottagna solsken och pepp du sparar hamnar här.</p>') + curated;
  }
  function saveToWall(text, from) {
    var items = wallItems(); items.push({ text: Core.cleanText(text, 240), from: Core.cleanText(from, 60) });
    store.set('hm-wall', items.slice(-40)); renderWall();
  }
  renderWall();
  $('#wall-save-btn').onclick = function () {
    saveToWall($('#pepp').textContent, 'Du'); toast('Sparat på solväggen 🌻'); addScore(1);
  };

  /* ---------- Skicka solsken / solkedja ---------- */
  var currentLink = '', currentPayload = null, chainBase = 1;
  $$('.preset').forEach(function (b) { b.onclick = function () { $('#send-msg').value = b.dataset.msg; }; });
  function baseUrl() { return location.origin + '/hakuna-matata/'; }
  $('#make-link').onclick = function () {
    currentPayload = Core.makeSunshine($('#from-name').value, $('#send-msg').value, chainBase);
    currentLink = Core.sunshineUrl(currentPayload, baseUrl());
    var box = $('#linkbox'); box.style.display = 'block'; box.textContent = currentLink;
    $('#sharegrid').hidden = false;
    $('#share-wa').href = 'https://wa.me/?text=' + encodeURIComponent(
      '☀️ Jag skickar lite solsken till dig: ' + currentPayload.msg + ' ' + currentLink);
    toast('Solskenslänken är klar! ✨'); addScore(3); hearts();
    solleReact('karleksfull', 'Åh, någon kommer att le idag. 💛', 5000);
  };
  function copyText(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText)
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); },
        function () { toast('Kopiera länken manuellt här ovanför 🔗'); });
    else toast('Kopiera länken manuellt här ovanför 🔗');
  }
  $('#share-copy').onclick = function () { copyText(currentLink, 'Länken kopierad! 🔗'); };
  $('#share-native').onclick = function () {
    if (navigator.share)
      navigator.share({ title: 'Solsken till dig ☀️', text: currentPayload.msg, url: currentLink })
        .catch(function () {});
    else copyText(currentLink, 'Länken kopierad — klistra in var du vill! 🔗');
  };

  /* Peppkort som bild (canvas 1080×1350, Solle med) */
  function makeCard(text, from) {
    var c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
    var x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, 0, 1350);
    g.addColorStop(0, '#38bdf8'); g.addColorStop(0.45, '#a78bfa');
    g.addColorStop(0.75, '#ec4899'); g.addColorStop(1, '#fb923c');
    x.fillStyle = g; x.fillRect(0, 0, 1080, 1350);
    var sun = x.createRadialGradient(860, 240, 40, 860, 240, 330);
    sun.addColorStop(0, 'rgba(255,251,230,1)'); sun.addColorStop(0.5, 'rgba(253,224,71,.85)');
    sun.addColorStop(1, 'rgba(253,224,71,0)');
    x.fillStyle = sun; x.beginPath(); x.arc(860, 240, 330, 0, 7); x.fill();
    x.fillStyle = '#14532d';
    x.beginPath(); x.ellipse(240, 1420, 640, 300, 0, Math.PI, 0); x.fill();
    x.fillStyle = '#166534';
    x.beginPath(); x.ellipse(880, 1440, 620, 320, 0, Math.PI, 0); x.fill();
    var img = new Image();
    img.onload = function () {
      x.drawImage(img, 0, 816, 320, 272, 290, 90, 500, 425);
      x.fillStyle = 'rgba(255,255,255,.94)';
      roundRect(x, 90, 620, 900, 470, 48); x.fill();
      x.fillStyle = '#2b1745'; x.textAlign = 'center';
      x.font = '900 58px system-ui, sans-serif';
      wrapText(x, text, 540, 730, 800, 74, 5);
      x.font = '800 40px system-ui, sans-serif'; x.fillStyle = '#b45309';
      x.fillText(from ? '— ' + from : '', 540, 1030);
      x.fillStyle = '#fff'; x.font = '950 46px system-ui, sans-serif';
      x.fillText('HAKUNA MATATA · Allt blir bra ☀️', 540, 1210);
      x.font = '700 34px system-ui, sans-serif';
      x.fillText('freeline.se/hakuna-matata', 540, 1268);
      c.toBlob(function (blob) {
        var file = new File([blob], 'hakuna-matata-peppkort.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] }))
          navigator.share({ files: [file], title: 'Peppkort ☀️' }).catch(function () { download(blob); });
        else download(blob);
      }, 'image/png');
    };
    img.src = (location.pathname.indexOf('/app/') >= 0 ? '../assets/' : 'assets/') + 'solle-atlas.php';
    function download(blob) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'hakuna-matata-peppkort.png';
      a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      toast('Peppkortet laddades ner 🖼️');
    }
    function roundRect(x2, a, b, w, h, r) {
      x2.beginPath(); x2.moveTo(a + r, b);
      x2.arcTo(a + w, b, a + w, b + h, r); x2.arcTo(a + w, b + h, a, b + h, r);
      x2.arcTo(a, b + h, a, b, r); x2.arcTo(a, b, a + w, b, r); x2.closePath();
    }
    function wrapText(x2, text2, cx, y, maxW, lh, maxLines) {
      var words = String(text2).split(' '), lines = [], line = '';
      words.forEach(function (w) {
        if (x2.measureText(line + ' ' + w).width > maxW && line) { lines.push(line); line = w; }
        else line = line ? line + ' ' + w : w;
      });
      if (line) lines.push(line);
      lines.slice(0, maxLines).forEach(function (l, i) { x2.fillText(l, cx, y + i * lh); });
    }
  }
  $('#card-btn').onclick = function () { makeCard($('#pepp').textContent, ''); addScore(2); };
  $('#share-card').onclick = function () {
    if (currentPayload) makeCard(currentPayload.msg, currentPayload.from);
  };

  /* ---------- Mottaget solsken / utmaning via länk ---------- */
  var incoming = Core.parseHash(location.hash);
  if (incoming && incoming.kind === 'sol') {
    var p = incoming.payload;
    chainBase = p.chain + 1;
    var r = $('#receiver'); r.hidden = false;
    r.innerHTML = '<div class="from">☀️ SOLSKEN FRÅN ' + esc(p.from.toUpperCase()) + '</div>' +
      '<div class="solle-stage solle-sprite-still" role="img" aria-label="Solle"></div>' +
      '<div class="msg">”' + esc(p.msg) + '”</div>' +
      '<span class="chain">🦁 Du är nummer ' + p.chain + ' i solkedjan</span>' +
      '<p style="margin-top:14px">Solle hälsar: allt blir bra. Skicka solskenet vidare så växer kedjan!</p>' +
      '<button class="big" id="forward-btn">Skicka vidare 💌</button>';
    confetti(); addScore(3);
    saveToWall(p.msg, 'Solsken från ' + p.from + ' · kedja nr ' + p.chain);
    $('#send-msg').value = p.msg;
    $('#forward-btn').onclick = function () {
      document.getElementById('skicka').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
      $('#from-name').focus();
      toast('Du blir nummer ' + chainBase + ' i kedjan när du skickar vidare 🦁');
    };
    setTimeout(function () { r.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' }); }, 350);
  }
  if (incoming && incoming.kind === 'utmaning') {
    $('#challenge-intro').innerHTML = '🦁 <b>' + esc(incoming.payload.from) +
      '</b> har bjudit in dig till <b>7 dagar solsken</b>! Bocka av en solig sak om dagen — ' +
      'avbockningarna sparas lokalt på din enhet.';
    setTimeout(function () {
      document.getElementById('utmaning').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
    }, 350);
    confetti();
  }

  /* ---------- Utmaning ---------- */
  var chState = store.get('hm-challenge', {});
  $$('.chday').forEach(function (c) {
    c.checked = !!chState[c.dataset.i];
    c.onchange = function () {
      chState[c.dataset.i] = c.checked; store.set('hm-challenge', chState);
      if (c.checked) { addScore(3); hearts(); toast('Dag ' + (+c.dataset.i + 1) + ' klar! 🌈'); }
    };
  });
  function challengeLink() {
    return Core.challengeUrl(Core.makeChallenge($('#from-name').value), baseUrl());
  }
  $('#challenge-copy').onclick = function () { copyText(challengeLink(), 'Inbjudningslänken kopierad! 🌈'); };
  $('#challenge-share').onclick = function () {
    var link = challengeLink();
    if (navigator.share)
      navigator.share({ title: '7 dagar solsken 🌈', text: 'Häng med på 7 dagar solsken med Solle!', url: link }).catch(function () {});
    else copyText(link, 'Inbjudningslänken kopierad! 🌈');
  };

  /* ---------- Musik ---------- */
  var amb = new window.HakunaAmbience();
  amb.volume = 0.8;
  amb.onEnded = function () { markPlaying(null); $('#music-status').textContent = 'Timern är klar. Sov så gott 🌙'; };
  function markPlaying(id) {
    $$('.sound').forEach(function (b) {
      var on = b.dataset.id === id;
      b.classList.toggle('playing', on); b.setAttribute('aria-pressed', on);
    });
  }
  $$('.sound').forEach(function (b) {
    b.onclick = function () {
      var id = b.dataset.id, sc = Core.SOUNDSCAPES[id];
      if (!sc.free && !isPlus) {
        toast(sc.emoji + ' ' + sc.name + ' ingår i Plus — 14 dagar gratis utan kort 💛');
        var plus = document.getElementById('plus');
        if (plus) plus.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
        else location.href = '../#plus';
        return;
      }
      if (amb.playing && amb.current === id) {
        amb.fadeOut(1.6); markPlaying(null);
        $('#music-status').textContent = 'Pausad 🌿';
        return;
      }
      var mins = parseInt($('#timer').value, 10) || 0;
      amb.play(id, mins).then(function () {
        markPlaying(id);
        $('#music-status').textContent = 'Spelar: ' + sc.emoji + ' ' + sc.name +
          (mins ? ' · timer ' + mins + ' min' : '');
        addScore(2);
        solleReact('dansande', 'Åh, ' + sc.name.toLowerCase() + '… 🎵', 4200);
        if (window.__roamLion) Lion.setBehavior(window.__roamLion, 'dance', 5);
      }).catch(function (e) { toast(e.message); });
    };
  });
  $('#vol').oninput = function () { amb.setVolume(this.value / 100); };

  /* ---------- Andning ---------- */
  var breathing = false, bTimers = [];
  $('#breath-btn').onclick = function () {
    var orb = $('#orb'), btn = $('#breath-btn');
    if (breathing) {
      bTimers.forEach(clearTimeout); bTimers = []; breathing = false;
      orb.className = 'orb'; orb.textContent = 'Redo?'; btn.textContent = 'Starta andningen';
      return;
    }
    breathing = true; btn.textContent = 'Stoppa';
    solleReact('somnig', 'Andas med mig… in… och ut… 🌤️', 30000);
    if (window.__roamLion) Lion.setBehavior(window.__roamLion, 'lie', 30);
    (function cycle(round) {
      if (!breathing) return;
      if (round >= 3) {
        breathing = false; orb.className = 'orb'; orb.textContent = 'Bra jobbat 💛';
        btn.textContent = 'Andas igen'; confetti(); addScore(5);
        solleReact('karleksfull', 'Så där ja. Allt blir bra. 💛', 5000);
        return;
      }
      orb.className = 'orb in'; orb.textContent = 'Andas in…';
      bTimers.push(setTimeout(function () {
        if (!breathing) return; orb.textContent = 'Håll…';
        bTimers.push(setTimeout(function () {
          if (!breathing) return;
          orb.className = 'orb out'; orb.textContent = 'Andas ut…';
          bTimers.push(setTimeout(function () { cycle(round + 1); }, 6000));
        }, 4000));
      }, 4000));
    })(0);
  };

  /* ---------- Steg + tacksamhet ---------- */
  $$('.step').forEach(function (c) {
    c.onchange = function () { if (c.checked) { addScore(3); confetti(); } };
  });
  function saveGrat() {
    var v = $('#grat').value.trim(); if (!v) return;
    saveToWall('Tacksam för: ' + v, 'Du');
    $('#grat').value = ''; addScore(3); hearts();
    toast('Sparat på solväggen 💚');
  }
  $('#grat-btn').onclick = saveGrat;
  $('#grat').addEventListener('keydown', function (e) { if (e.key === 'Enter') saveGrat(); });


  /* ---------- Be Solle om saker (kommandon på svenska) ---------- */
  var askPanel = document.createElement('div');
  askPanel.className = 'ask-panel';
  askPanel.hidden = true;
  askPanel.innerHTML =
    '<div class="ask-head"><b>Vad ska Solle göra? 🦁</b>' +
    '<button class="ask-close" aria-label="Stäng">✕</button></div>' +
    '<div class="ask-row"><input type="text" id="ask-input" maxlength="120" ' +
    'placeholder="Skriv t.ex. dansa, peppa mig, öppna Spotify…" aria-label="Kommando till Solle">' +
    '<button id="ask-mic" aria-label="Prata med Solle">🎤</button>' +
    '<button id="ask-send">Be ➜</button></div>' +
    '<div class="ask-menu"></div>' +
    '<div class="ask-sub" hidden></div>' +
    '<div class="ask-size"><span>Storlek:</span></div>' +
    '<p class="small">Rösten lyssnar bara när du trycker på mikrofonen. ' +
    'Kommandon bearbetas lokalt på din enhet.</p>';
  document.body.appendChild(askPanel);
  var askFab = document.createElement('button');
  askFab.className = 'ask-fab';
  askFab.textContent = '💬 Be Solle';
  askFab.setAttribute('aria-label', 'Be Solle om något');
  document.body.appendChild(askFab);

  function openAskPanel() {
    askPanel.hidden = false;
    var input = askPanel.querySelector('#ask-input');
    if (input) setTimeout(function () { input.focus(); }, 60);
  }
  function closeAskPanel() { askPanel.hidden = true; }
  askFab.onclick = openAskPanel;
  askPanel.querySelector('.ask-close').onclick = closeAskPanel;
  var askOpenBtn = $('#ask-open');
  if (askOpenBtn) askOpenBtn.onclick = openAskPanel;

  /* Enkel tryckmeny: stora knappar, självklart utan instruktion */
  var menuItems = [
    ['🏃', 'Spring', 'spring'], ['🦘', 'Hoppa', 'hoppa'],
    ['💃', 'Dansa', 'dansa'], ['🌀', 'Rulla', 'rulla runt'],
    ['🌙', 'Sov', 'sov'], ['💛', 'Peppa mig', 'peppa mig'],
    ['📱', 'Öppna app', null], ['⏲️', 'Timer', null],
    ['🔔', 'Påminn mig', null]
  ];
  var menuEl = askPanel.querySelector('.ask-menu');
  var subEl = askPanel.querySelector('.ask-sub');
  function showSub(items) {
    subEl.innerHTML = '';
    subEl.hidden = false;
    items.forEach(function (it) {
      var b = document.createElement('button');
      b.className = 'ask-chip'; b.textContent = it[0];
      b.onclick = function () { closeAskPanel(); executeSolleCommand(it[1]); };
      subEl.appendChild(b);
    });
  }
  menuItems.forEach(function (it) {
    var b = document.createElement('button');
    b.className = 'ask-big';
    b.innerHTML = '<span class="ask-big-icon">' + it[0] + '</span>' + it[1];
    b.onclick = function () {
      if (it[1] === 'Öppna app') {
        showSub([['🎵 Spotify', 'öppna Spotify'], ['▶️ YouTube', 'öppna YouTube'],
                 ['🌐 Chrome', 'öppna Chrome'], ['📷 Kameran', 'öppna kameran']]);
      } else if (it[1] === 'Timer') {
        showSub([['1 min', 'sätt timer på 1 minut'], ['5 min', 'sätt timer på 5 minuter'],
                 ['10 min', 'sätt timer på 10 minuter'], ['30 min', 'sätt timer på 30 minuter']]);
      } else if (it[1] === 'Påminn mig') {
        var input = askPanel.querySelector('#ask-input');
        input.value = 'Påminn mig om ';
        input.focus();
      } else {
        closeAskPanel();
        executeSolleCommand(it[2]);
      }
    };
    menuEl.appendChild(b);
  });
  var sizeEl = askPanel.querySelector('.ask-size');
  (Commands ? Commands.SIZE_PRESETS : [1, 1.5, 2, 3]).forEach(function (cm) {
    var b = document.createElement('button');
    b.className = 'ask-chip';
    b.textContent = String(cm).replace('.', ',') + ' cm';
    b.onclick = function () { setSolleCm(cm); };
    sizeEl.appendChild(b);
  });
  function setSolleCm(cm) {
    solleCm = Math.max(0.8, Math.min(6, cm));
    store.set('hm-solle-cm', solleCm);
    if (window.__roamLion) {
      window.__roamLion.size = roamSizeFor(solleCm);
      Lion.spawnHearts(window.__roamLion, 6);
      window.__roamLion.say = 'Nu är jag ' + String(solleCm).replace('.', ',') + ' cm! 🦁';
      window.__roamLion.sayTimer = 3.5;
    }
    closeAskPanel();
  }
  askPanel.querySelector('#ask-send').onclick = function () {
    var input = askPanel.querySelector('#ask-input');
    var text = input.value.trim();
    input.value = '';
    closeAskPanel();
    if (text) executeSolleCommand(text);
  };
  askPanel.querySelector('#ask-input').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') askPanel.querySelector('#ask-send').click();
  });
  askPanel.querySelector('#ask-mic').onclick = function () {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast('Röst funkar inte i den här webbläsaren — skriv i stället 💛'); return; }
    var rec = new SR();
    rec.lang = 'sv-SE';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    toast('Solle lyssnar… 🎤');
    rec.onresult = function (e) {
      var text = e.results[0][0].transcript;
      closeAskPanel();
      executeSolleCommand(text);
    };
    rec.onerror = function () { toast('Solle hörde inte riktigt 🥺 Prova igen!'); };
    rec.start();
  };

  function solleSay(text, secs) {
    if (window.__roamLion) {
      window.__roamLion.say = text;
      window.__roamLion.sayTimer = secs || 5;
    }
    toast(text);
  }
  var pendingCallWeb = null;
  function executeSolleCommand(raw) {
    if (!Commands) return;
    var r = Commands.parseCommand(raw);
    var roam = window.__roamLion;
    var stage = stageInst.lion;
    store.set('hm-solle-last', Date.now());
    switch (r.type) {
      case 'behavior':
        Lion.setBehavior(roam, r.behavior, r.dur);
        Lion.setBehavior(stage, r.behavior, r.dur);
        solleSay(r.say, 4);
        break;
      case 'jump':
        Lion.startJump(roam, 1.15); Lion.startJump(stage, 1);
        solleSay(r.say, 3);
        break;
      case 'ball':
        Lion.throwBall(roam, window.innerWidth, roam.x + roam.dir * roam.size);
        solleSay(r.say, 3.5);
        break;
      case 'butterfly':
        Lion.summonButterfly(roam, window.innerWidth);
        solleSay(r.say, 3.5);
        break;
      case 'hidePeek':
        roam.peekSide = roam.x < window.innerWidth / 2 ? -1 : 1;
        Lion.setBehavior(roam, 'peek', 6);
        solleSay(r.say, 4);
        break;
      case 'climb':
        roam.peekSide = roam.x < window.innerWidth / 2 ? -1 : 1;
        Lion.setBehavior(roam, 'peek', 6);
        solleSay('På webben kikar jag fram vid kanten — i Android-appen klättrar jag på riktigt! 🧗', 5);
        break;
      case 'come':
        roam.targetX = window.innerWidth / 2;
        Lion.setBehavior(roam, 'run', 6);
        solleSay(r.say, 3.5);
        break;
      case 'sleep':
        Lion.setBehavior(roam, 'sleep', 30);
        Lion.setBehavior(stage, 'sleep', 30);
        solleSay(r.say, 5);
        break;
      case 'wake':
        Lion.setBehavior(roam, 'stretch', 3);
        solleSay(r.say, 4);
        break;
      case 'care': {
        var res = Core.solleAct(solle, r.action, todayStr(0));
        solle = res.state;
        renderSolle(r.say || res.say);
        Lion.interact(roam, r.action);
        Lion.interact(stage, r.action);
        solleSay(r.say || res.say, 4.5);
        break;
      }
      case 'pepp':
        Lion.setBehavior(roam, r.behavior, 8);
        Lion.spawnHearts(roam, 8);
        solleSay(r.say, 7);
        break;
      case 'breathe':
        Lion.setBehavior(roam, 'lie', 30);
        solleSay(r.say, 9);
        var bb = $('#breath-btn');
        if (bb) bb.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
        break;
      case 'time': solleSay(Commands.timeSay(), 5); Lion.setBehavior(roam, 'sit', 4); break;
      case 'date': solleSay(Commands.dateSay(), 5); Lion.setBehavior(roam, 'sit', 4); break;
      case 'size': setSolleCm(r.cm); break;
      case 'sizeDelta': setSolleCm(solleCm + r.cm); break;
      case 'timer':
        solleSay(r.say, 5);
        Lion.setBehavior(roam, 'sit', 4);
        setTimeout(function () {
          Lion.startJump(roam, 1.2);
          solleSay('Ding ding! Timern är klar! ⏲️🦁', 10);
          if ('Notification' in window && Notification.permission === 'granted')
            new Notification('Solle-timer 🦁', { body: 'Timern är klar!' });
        }, r.seconds * 1000);
        break;
      case 'alarm': {
        var now = new Date();
        var target = new Date(now);
        target.setHours(r.hour, r.minute, 0, 0);
        if (target <= now) target.setDate(target.getDate() + 1);
        solleSay(r.say + ' (i appen — håll den öppen)', 6);
        setTimeout(function () {
          Lion.setBehavior(roam, 'dance', 6);
          solleSay('Vakna vakna! ☀️🦁', 12);
        }, target - now);
        break;
      }
      case 'reminder':
      case 'reminderAt': {
        var delay = r.type === 'reminder' ? r.seconds : (function () {
          var n = new Date(), t = new Date(n);
          t.setHours(r.hour, r.minute, 0, 0);
          if (t <= n) t.setDate(t.getDate() + 1);
          return Math.round((t - n) / 1000);
        })();
        solleSay(r.say, 5);
        setTimeout(function () {
          Lion.startJump(roam, 1.2);
          solleSay('Påminnelse: ' + r.text + '! ⏰🦁', 12);
          if ('Notification' in window && Notification.permission === 'granted')
            new Notification('Solle påminner dig 🦁⏰', { body: r.text });
        }, delay * 1000);
        break;
      }
      case 'search':
        solleSay(r.say, 4);
        Lion.setBehavior(roam, 'run', 4);
        setTimeout(function () {
          window.open('https://www.google.com/search?q=' + encodeURIComponent(r.query), '_blank');
        }, 700);
        break;
      case 'call':
        pendingCallWeb = r.target;
        Lion.setBehavior(roam, 'confused', 6);
        solleSay(r.say + ' Tryck på Be Solle och skriv ”ja” för att bekräfta.', 8);
        break;
      case 'openApp':
        solleSay(r.say, 4);
        Lion.setBehavior(roam, 'run', 4);
        setTimeout(function () {
          if (r.url) window.open(r.url, '_blank');
          else solleSay('I Android-appen öppnar jag ' + r.app + ' direkt — på webben kan jag inte det 🥺', 6);
          Lion.setBehavior(roam, 'dance', 3);
        }, 800);
        break;
      case 'openAppByName':
        Lion.setBehavior(roam, 'confused', 3);
        solleSay('I Android-appen letar jag upp ' + r.app + ' åt dig — på webben kan jag bara öppna länkar 🥺', 6);
        break;
      default:
        if (/^(ja|ja tack|okej|ok)$/i.test(String(raw).trim()) && pendingCallWeb) {
          var num = pendingCallWeb.replace(/[^0-9+]/g, '');
          pendingCallWeb = null;
          solleSay('Jag öppnar telefonen åt dig 📞', 4);
          if (num.length >= 5) location.href = 'tel:' + num;
          break;
        }
        Lion.setBehavior(roam, 'confused', 3);
        solleSay(r.say + ' ' + (r.suggestions || []).join(' · '), 9);
        break;
    }
    addScore(1);
  }
  window.__executeSolleCommand = executeSolleCommand;

  /* Återkomst-hälsning efter frånvaro */
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && window.__roamLion) {
      var last = store.get('hm-solle-last', null);
      if (last) Lion.greetReturn(window.__roamLion, (Date.now() - last) / 60000);
      store.set('hm-solle-last', Date.now());
    }
  });

  /* ---------- Solle springer fritt på skärmen ---------- */
  var roamCanvas = document.createElement('canvas');
  roamCanvas.className = 'roam-canvas';
  roamCanvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(roamCanvas);
  var roamSpeech = document.createElement('div');
  roamSpeech.className = 'roam-speech'; roamSpeech.style.display = 'none';
  document.body.appendChild(roamSpeech);
  var roamRenderer = undefined;
  var solleCm = store.get('hm-solle-cm', Commands ? Commands.DEFAULT_CM : 1.5);
  /* CSS-referens: 96 px/tum → 1,5 cm ≈ 57 px. På Android räknas exakt via xdpi. */
  function roamSizeFor(cm) { return Commands ? Commands.cmToPx(cm, 96) : 57; }
  var roamSize = roamSizeFor(solleCm);
  var roam = Lion.createLion({ x: window.innerWidth * 0.3, size: roamSize, seed: 31337, reduced: reduced });
  window.__roamLion = roam;
  Lion.setBehavior(roam, reduced ? 'sit' : 'run', 4);
  syncLions();
  var pointer = { x: -999, y: 0, active: false };
  var dragState = null;
  function roamGroundY() { return roamCanvas.clientHeight - 12; }
  function lionHit(cx, cy) {
    var gy = window.innerHeight - 12;
    return Math.abs(cx - roam.x) < Math.max(30, roam.size * 0.62) && cy > gy - Math.max(56, roam.size * 1.05) && cy < gy + 16;
  }
  window.addEventListener('pointermove', function (e) {
    pointer.x = e.clientX; pointer.y = (window.innerHeight - 12) - e.clientY; pointer.active = true;
    if (dragState) {
      var now = performance.now();
      dragState.vx = (e.clientX - dragState.lastX) / Math.max(1, now - dragState.lastT) * 1000;
      dragState.vy = -(e.clientY - dragState.lastY) / Math.max(1, now - dragState.lastT) * 1000;
      dragState.lastX = e.clientX; dragState.lastY = e.clientY; dragState.lastT = now;
      if (Math.abs(e.clientX - dragState.startX) + Math.abs(e.clientY - dragState.startY) > 9)
        dragState.moved = true;
      if (dragState.moved) {
        roam.dragging = true;
        Lion.setBehavior(roam, 'drag', 30);
        roam.x = e.clientX;
        roam.y = Math.max(0, (window.innerHeight - 12) - e.clientY - roam.size * 0.35);
        roam.vx = dragState.vx;
        if (Math.abs(dragState.vx) > 30) roam.dir = dragState.vx > 0 ? 1 : -1;
      }
    }
  }, { passive: true });
  window.addEventListener('pointerdown', function (e) {
    if (lionHit(e.clientX, e.clientY))
      dragState = { startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY,
        lastT: performance.now(), vx: 0, vy: 0, moved: false, at: performance.now() };
  }, { passive: true });
  window.addEventListener('pointerup', function () {
    if (!dragState) return;
    var wasDrag = dragState.moved && roam.dragging;
    if (wasDrag) {
      roam.dragging = false;
      roam.vx = Math.max(-520, Math.min(520, dragState.vx));
      roam.vy = Math.max(-80, Math.min(560, dragState.vy));
      if (roam.y > 4) Lion.setBehavior(roam, 'fall', 3);
      else Lion.setBehavior(roam, 'trot', 3);
    } else if (performance.now() - dragState.at < 450) {
      Lion.interact(roam, 'klappa');
      roam.say = ['Purrr… 💛', 'Allt blir bra ☀️', 'Hehe, det kittlas! 🦁'][Math.floor(Math.random() * 3)];
      roam.sayTimer = 2.6;
      addScore(1);
      openAskPanel();
    }
    dragState = null;
  }, { passive: true });

  $('#play-ball').onclick = function () {
    Lion.throwBall(roam, window.innerWidth, roam.x + roam.dir * 70);
    Lion.throwBall(stageInst.lion, stageInst.canvas.clientWidth || 320);
    toast('Solle apporterar! 🎾'); addScore(2);
  };
  $('#play-butterfly').onclick = function () {
    Lion.summonButterfly(roam, window.innerWidth);
    toast('En fjäril! Solle jagar 🦋'); addScore(2);
  };
  $('#play-roar').onclick = function () {
    Lion.interact(roam, 'ryt'); Lion.interact(stageInst.lion, 'ryt');
    roam.say = 'Raaawr! (gulligt) 🦁'; roam.sayTimer = 2.6; addScore(1);
  };
  $('#play-jump').onclick = function () {
    Lion.startJump(roam, 1.2); Lion.startJump(stageInst.lion, 1);
  };
  $('#play-spin').onclick = function () {
    Lion.interact(roam, 'snurra'); Lion.interact(stageInst.lion, 'snurra');
    roam.say = 'Wiii, jag blir yr! 🌀'; roam.sayTimer = 2.6; addScore(1);
  };
  $('#play-roll').onclick = function () {
    Lion.interact(roam, 'rulla'); Lion.interact(stageInst.lion, 'rulla');
    roam.say = 'Rulla rulla! 🤸'; roam.sayTimer = 2.6; addScore(1);
  };

  function fitCanvas(canvas) {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return null;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx: ctx, w: w, h: h };
  }
  var lastFrame = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - lastFrame) / 1000); lastFrame = now;
    if (document.hidden) return;
    lionInstances.forEach(function (inst) {
      if (!inst.visible) return;
      var w = inst.canvas.clientWidth, h = inst.canvas.clientHeight;
      if (!w || !h) return;
      inst.lion.size = Math.min(215, w * 0.52);
      Lion.update(inst.lion, dt, { width: w, margin: inst.lion.size * 0.6 });
      if (inst.renderer === undefined) inst.renderer = makeRenderer(inst.canvas);
      if (inst.renderer) inst.renderer.draw(inst.lion, h - 12, w, h);
      else { var fit = fitCanvas(inst.canvas); if (fit) Lion.draw(fit.ctx, inst.lion, fit.h - 12); }
    });
    var rw = roamCanvas.clientWidth, rh = roamCanvas.clientHeight;
    if (rw && rh) {
      Lion.update(roam, dt, { width: rw, margin: roam.size * 0.62, pointer: pointer });
      if (roamRenderer === undefined) roamRenderer = makeRenderer(roamCanvas);
      if (roamRenderer) roamRenderer.draw(roam, roamGroundY(), rw, rh);
      else { var rfit = fitCanvas(roamCanvas); if (rfit) Lion.draw(rfit.ctx, roam, roamGroundY()); }
      if (roam.say) {
        roamSpeech.style.display = 'block';
        roamSpeech.textContent = roam.say;
        roamSpeech.style.left = Math.max(8, Math.min(window.innerWidth - 190, roam.x - 70)) + 'px';
        roamSpeech.style.bottom = (roam.size * 0.92 + roam.y + 16) + 'px';
      } else roamSpeech.style.display = 'none';
    }
  }
  requestAnimationFrame(frame);

  renderScore();
  if (new URLSearchParams(location.search).get('tack') === '1') {
    var tack = $('#tack'); if (tack) tack.style.display = 'block';
    confetti();
  }
})();
