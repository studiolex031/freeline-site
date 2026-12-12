/* Solle-kommandon — svensk naturlig fras → handling. Ren logik, testas i
   Node och portad till Android (CommandParser.java). Bearbetas lokalt. */
(function (root) {
  'use strict';

  var SIZE_PRESETS = [1, 1.5, 2, 3];
  var DEFAULT_CM = 1.5;

  /* Fysisk storlek: cm → px via verklig skärm-dpi (xdpi på Android,
     uppskattad css-dpi på webben). 1 tum = 2,54 cm. */
  function cmToPx(cm, dpi) {
    if (!dpi || dpi < 40 || dpi > 1200) dpi = 160;
    return cm / 2.54 * dpi;
  }
  function pxToCm(px, dpi) {
    if (!dpi || dpi < 40 || dpi > 1200) dpi = 160;
    return px / dpi * 2.54;
  }

  function norm(s) {
    return String(s || '').toLowerCase()
      .replace(/[.!?,;]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function has(t, words) {
    for (var i = 0; i < words.length; i++) if (t.indexOf(words[i]) >= 0) return true;
    return false;
  }

  var NUMWORDS = { en: 1, ett: 1, 'två': 2, tva: 2, tre: 3, fyra: 4, fem: 5,
    sex: 6, sju: 7, 'åtta': 8, atta: 8, nio: 9, tio: 10, elva: 11, tolv: 12,
    femton: 15, tjugo: 20, trettio: 30, fyrtio: 40, femtio: 50, sextio: 60 };
  function parseNumber(t) {
    var m = t.match(/(\d+(?:[.,]\d+)?)/);
    if (m) return parseFloat(m[1].replace(',', '.'));
    var parts = t.split(' ');
    for (var i = 0; i < parts.length; i++)
      if (NUMWORDS[parts[i]] != null) return NUMWORDS[parts[i]];
    return null;
  }
  /* "om 10 minuter", "på 5 minuter", "om en timme", "om 30 sekunder" → sekunder */
  function parseDelaySeconds(t) {
    var n = parseNumber(t);
    if (has(t, ['en timme', '1 timme'])) return 3600;
    if (has(t, ['en halv timme', 'halvtimme'])) return 1800;
    if (n == null) return null;
    if (has(t, ['timme', 'timmar', 'h '])) return Math.round(n * 3600);
    if (has(t, ['sekund'])) return Math.round(n);
    if (/\b(minut|minuter|min)\b/.test(t)) return Math.round(n * 60);
    return null;
  }
  /* "klockan 7", "kl 07:30", "klockan sju" → {hour, minute} */
  function parseClock(t) {
    var m = t.match(/(?:klockan|kl\.?|vid)\s*(\d{1,2})(?:[:.](\d{2}))?/);
    if (m) {
      var h = parseInt(m[1], 10), mi = m[2] ? parseInt(m[2], 10) : 0;
      if (h >= 0 && h <= 23 && mi >= 0 && mi <= 59) return { hour: h, minute: mi };
      return null;
    }
    var w = t.match(/(?:klockan|kl\.?)\s+([a-zåäö]+)/);
    if (w && NUMWORDS[w[1]] != null && NUMWORDS[w[1]] <= 23)
      return { hour: NUMWORDS[w[1]], minute: 0 };
    return null;
  }

  var KNOWN_APPS = [
    { names: ['spotify'], pkg: 'com.spotify.music', label: 'Spotify', url: 'https://open.spotify.com' },
    { names: ['youtube'], pkg: 'com.google.android.youtube', label: 'YouTube', url: 'https://www.youtube.com' },
    { names: ['chrome'], pkg: 'com.android.chrome', label: 'Chrome', url: 'https://www.google.com' },
    { names: ['kameran', 'kamera'], pkg: null, label: 'Kameran', camera: true },
    { names: ['inställningar', 'installningar'], pkg: null, label: 'Inställningar', settings: true },
    { names: ['tiktok'], pkg: 'com.zhiliaoapp.musically', label: 'TikTok', url: 'https://www.tiktok.com' },
    { names: ['instagram'], pkg: 'com.instagram.android', label: 'Instagram', url: 'https://www.instagram.com' },
    { names: ['facebook'], pkg: 'com.facebook.katana', label: 'Facebook', url: 'https://www.facebook.com' },
    { names: ['whatsapp'], pkg: 'com.whatsapp', label: 'WhatsApp', url: 'https://web.whatsapp.com' },
    { names: ['gmail', 'mejlen', 'mejl', 'e-post', 'epost'], pkg: 'com.google.android.gm', label: 'Gmail', url: 'https://mail.google.com' },
    { names: ['kartor', 'maps'], pkg: 'com.google.android.apps.maps', label: 'Kartor', url: 'https://maps.google.com' },
    { names: ['klockan', 'klocka'], pkg: 'com.google.android.deskclock', label: 'Klockan' },
    { names: ['foton', 'bilder', 'galleri'], pkg: 'com.google.android.apps.photos', label: 'Foton' },
    { names: ['meddelanden', 'sms'], pkg: 'com.google.android.apps.messaging', label: 'Meddelanden' },
    { names: ['telefonen', 'telefon'], pkg: null, label: 'Telefonen', dialer: true }
  ];

  var SUGGESTIONS = ['Dansa 💃', 'Hämta bollen 🎾', 'Peppa mig 💛',
    'Sätt timer på 5 minuter ⏲️', 'Öppna Spotify 🎵', 'Göm dig 🙈', 'Sov 🌙'];

  /* Huvudparsning. Returnerar {type, ...} — okänt ger type 'unknown'
     med förslag. Ringning kräver alltid bekräftelse (confirm: true). */
  function parseCommand(raw) {
    var t = norm(raw);
    if (!t) return { type: 'unknown', say: 'Jag hörde inget… prova igen? 🥺', suggestions: SUGGESTIONS };
    t = t.replace(/^(solle|hej solle|snälla|kan du|vill du|skulle du kunna)\s+/, '');

    /* Storlek: "bli mindre/större", "1 cm", "2 centimeter" */
    var cmMatch = t.match(/(\d+(?:[.,]\d+)?)\s*(cm|centimeter)/);
    if (cmMatch) {
      var cm = parseFloat(cmMatch[1].replace(',', '.'));
      if (cm >= 0.8 && cm <= 6) return { type: 'size', cm: cm, say: 'Så här liten? ' + String(cm).replace('.', ',') + ' cm! 🦁' };
    }
    if (has(t, ['bli mindre', 'gör dig mindre', 'krymp'])) return { type: 'sizeDelta', delta: -0.5, say: 'Jag krymper lite! 🤏' };
    if (has(t, ['bli större', 'gör dig större', 'väx'])) return { type: 'sizeDelta', delta: 0.5, say: 'Jag växer lite! 🦁' };

    /* Påminnelse: "påminn mig om att ringa mamma om 10 minuter" */
    if (has(t, ['påminn', 'paminn'])) {
      var secs = parseDelaySeconds(t);
      var what = t.replace(/.*påminn(?:\s+mig)?(?:\s+om)?\s*/, '')
        .replace(/\s+om\s+(\d+|[a-zåäö]+)\s+(minuter|min|timmar|timme|sekunder).*$/, '')
        .replace(/\s+klockan.*$/, '').trim();
      if (!what) what = 'något viktigt';
      if (secs) return { type: 'reminder', text: what, seconds: secs,
        say: 'Jag påminner dig om ' + what + ' om ' + Math.round(secs / 60) + ' min! ⏰' };
      var clockR = parseClock(t);
      if (clockR) return { type: 'reminderAt', text: what, hour: clockR.hour, minute: clockR.minute,
        say: 'Jag påminner dig om ' + what + ' klockan ' + clockR.hour + ':' + ('0' + clockR.minute).slice(-2) + '! ⏰' };
      return { type: 'reminder', text: what, seconds: 600,
        say: 'Jag påminner dig om ' + what + ' om 10 min! ⏰' };
    }

    /* Timer */
    if (has(t, ['timer', 'tidtagning', 'nedräkning', 'nedrakning'])) {
      var ts = parseDelaySeconds(t);
      if (ts) return { type: 'timer', seconds: ts,
        say: 'Timer på ' + (ts >= 60 ? Math.round(ts / 60) + ' minuter' : ts + ' sekunder') + '! Jag vaktar tiden ⏲️' };
      return { type: 'timer', seconds: 300, say: 'Timer på 5 minuter! Jag vaktar tiden ⏲️' };
    }

    /* Alarm */
    if (has(t, ['alarm', 'väck mig', 'vack mig', 'väckarklocka'])) {
      var clock = parseClock(t);
      if (clock) return { type: 'alarm', hour: clock.hour, minute: clock.minute,
        say: 'Alarm satt till ' + clock.hour + ':' + ('0' + clock.minute).slice(-2) + '! ⏰' };
      return { type: 'unknown', say: 'Vilken tid ska jag väcka dig? Prova ”sätt alarm klockan 7” 🥺', suggestions: SUGGESTIONS };
    }

    /* Sök */
    var searchM = t.match(/^(?:sök|sok|googla)(?:\s+efter|\s+på|\s+pa)?\s+(.+)$/);
    if (searchM) return { type: 'search', query: searchM[1].trim(),
      say: 'Jag letar efter ”' + searchM[1].trim() + '”! 🔎' };

    /* Ring — aldrig automatiskt */
    var callM = t.match(/^(?:ring|ring upp|telefonera till)\s+(.+)$/);
    if (callM) return { type: 'call', target: callM[1].trim(), confirm: true,
      say: 'Vill du att jag öppnar telefonen för att ringa ' + callM[1].trim() + '? 📞' };

    /* Öppna app */
    if (has(t, ['öppna', 'oppna', 'starta', 'gå till', 'ga till'])) {
      for (var i = 0; i < KNOWN_APPS.length; i++) {
        var app = KNOWN_APPS[i];
        for (var j = 0; j < app.names.length; j++) {
          if (t.indexOf(app.names[j]) >= 0)
            return { type: 'openApp', app: app.label, pkg: app.pkg, url: app.url || null,
              camera: !!app.camera, settings: !!app.settings, dialer: !!app.dialer,
              say: 'Jag hämtar ' + app.label + '! 🦁💨' };
        }
      }
      var appName = t.replace(/^(öppna|oppna|starta|gå till|ga till)\s+/, '').trim();
      if (appName) return { type: 'openAppByName', app: appName,
        say: 'Jag letar efter ' + appName + '! 🦁💨' };
    }

    /* Info */
    if (has(t, ['vad är klockan', 'vad ar klockan', 'hur mycket är klockan', 'hur mycket ar klockan', 'vilken tid']))
      return { type: 'time', say: null };
    if (has(t, ['vilken dag', 'vad är det för dag', 'vad ar det for dag', 'vilket datum']))
      return { type: 'date', say: null };

    /* Pepp / känslor / andning */
    if (has(t, ['andas med mig', 'andas', 'andning', 'lugna mig', 'panik', 'stressad']))
      return { type: 'breathe', behavior: 'lie', say: 'Lägg dig hos mig. Andas in… 2, 3, 4. Håll… och ut långsamt 🌤️' };
    if (has(t, ['jag är ledsen', 'jag ar ledsen', 'ledsen', 'mår dåligt', 'mar daligt', 'gråter', 'grater', 'tungt just nu']))
      return { type: 'pepp', behavior: 'sit', say: 'Jag sitter här hos dig. Det är okej att vara ledsen — allt blir bra, ett andetag i taget 💛' };
    if (has(t, ['peppa mig', 'pepp', 'uppmuntra', 'jag klarar inte', 'ge mig kraft']))
      return { type: 'pepp', behavior: 'dance', say: 'Du klarar det här! Jag tror på dig, alltid! 🌈' };

    /* Omsorg */
    if (has(t, ['är du hungrig', 'ar du hungrig', 'hungrig'])) return { type: 'care', action: 'mata', say: null };
    if (has(t, ['mata dig', 'ät något', 'at nagot', 'få mat', 'fa mat'])) return { type: 'care', action: 'mata', say: 'Mums! Tack! 🍉' };
    if (has(t, ['klappa dig', 'få en klapp', 'fa en klapp'])) return { type: 'care', action: 'klappa', say: 'Purrr… 💛' };
    if (has(t, ['bada', 'duscha'])) return { type: 'care', action: 'bada', say: 'Plask! 🫧' };

    /* Rörelse och lek */
    if (has(t, ['hämta bollen', 'hamta bollen', 'apportera', 'kasta bollen', 'bollen'])) return { type: 'ball', say: 'Bollen! Jag hämtar! 🎾' };
    if (has(t, ['jaga fjärilen', 'fjäril', 'fjaril'])) return { type: 'butterfly', say: 'En fjäril! 🦋' };
    if (has(t, ['göm dig', 'gom dig', 'gömma', 'gomma', 'tittut'])) return { type: 'hidePeek', say: 'Du kan inte se mig… eller? 🙈' };
    if (has(t, ['klättra', 'klattra', 'upp på väggen', 'upp pa vaggen'])) return { type: 'climb', say: 'Jag klättrar! 🧗' };
    if (has(t, ['kom hit', 'kom till mig', 'hitåt', 'hitat'])) return { type: 'come', say: 'Jag kommer! 🦁💨' };
    if (has(t, ['dansa', 'dans'])) return { type: 'behavior', behavior: 'dance', dur: 6, say: 'Dansa med mig! 🎶' };
    if (has(t, ['rulla'])) return { type: 'behavior', behavior: 'roll', dur: 4, say: 'Rulla rulla! 🤸' };
    if (has(t, ['snurra'])) return { type: 'behavior', behavior: 'spin', dur: 3.5, say: 'Wiii, jag blir yr! 🌀' };
    if (has(t, ['hoppa', 'hopp', 'studsa'])) return { type: 'jump', say: 'Hopp! ✨' };
    if (has(t, ['spring', 'galoppera', 'fort fort', 'race'])) return { type: 'behavior', behavior: 'run', dur: 6, say: 'Wiii! 🦁💨' };
    if (has(t, ['ryt', 'ryta', 'rawr', 'roar'])) return { type: 'behavior', behavior: 'roar', dur: 2.4, say: 'Raaawr! (gulligt) 🦁' };
    if (has(t, ['tvätta dig', 'tvatta dig', 'tvätta', 'tvatta'])) return { type: 'behavior', behavior: 'wash', dur: 5, say: 'Jag tvättar tassen 🐾' };
    if (has(t, ['sträck på dig', 'strack pa dig', 'sträck dig', 'strack dig'])) return { type: 'behavior', behavior: 'stretch', dur: 3, say: 'Mmm, sträck… 🌿' };
    if (has(t, ['sov', 'sova', 'lägg dig', 'lagg dig', 'god natt'])) return { type: 'sleep', behavior: 'sleep', dur: 30, say: 'God natt… allt blir bra 🌙' };
    if (has(t, ['vakna', 'vakna nu', 'upp och hoppa'])) return { type: 'wake', behavior: 'stretch', dur: 3, say: 'Jag är vaken! God morgon ☀️' };
    if (has(t, ['sitt', 'sätta dig', 'satta dig'])) return { type: 'behavior', behavior: 'sit', dur: 6, say: 'Jag sitter här 🦁' };
    if (has(t, ['stanna', 'stå still', 'sta still', 'vänta', 'vanta'])) return { type: 'behavior', behavior: 'idle', dur: 6, say: 'Jag stannar här hos dig 💛' };
    if (has(t, ['lek', 'leka', 'ha kul'])) return { type: 'ball', say: 'Leka! Bollen först! 🎾' };
    if (has(t, ['hej', 'hallå', 'tjena'])) return { type: 'behavior', behavior: 'jump', dur: 2, say: 'Hej hej! Jag har saknat dig! 🦁💛' };
    if (has(t, ['tack'])) return { type: 'behavior', behavior: 'beg', dur: 4, say: 'Varsågod! Du är bäst 💛' };

    return { type: 'unknown',
      say: 'Hmm… det där förstod jag inte riktigt 🥺 Prova något av det här:',
      suggestions: SUGGESTIONS };
  }

  /* Tid/datum-repliker (delas webb/Android via port). */
  function timeSay(d) {
    d = d || new Date();
    return 'Klockan är ' + d.getHours() + ':' + ('0' + d.getMinutes()).slice(-2) + ' ⏰';
  }
  var DAYS = ['söndag', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag'];
  var MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli',
    'augusti', 'september', 'oktober', 'november', 'december'];
  function dateSay(d) {
    d = d || new Date();
    return 'Idag är det ' + DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' 📅';
  }

  var api = { SIZE_PRESETS: SIZE_PRESETS, DEFAULT_CM: DEFAULT_CM,
    cmToPx: cmToPx, pxToCm: pxToCm, norm: norm, parseNumber: parseNumber,
    parseDelaySeconds: parseDelaySeconds, parseClock: parseClock,
    parseCommand: parseCommand, timeSay: timeSay, dateSay: dateSay,
    KNOWN_APPS: KNOWN_APPS, SUGGESTIONS: SUGGESTIONS };
  root.SolleCommands = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
