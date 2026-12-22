// FreeLine Portfolio — project catalogue.
// Edit this file to change what the portfolio shows. `live` can be set to a public URL
// once a project is exposed through a domain; leave it empty to show "Demo på begäran".
window.FREELINE_CONFIG = {
  contactEmail: 'hej@freeline.se',          // e.g. 'hej@freeline.se' — the contact button is hidden while empty
  contactUrl: ''             // alternative to e-mail, e.g. a booking page
};

window.FREELINE_PROJECTS = [
  {
    "id": "kommunradar",
    "name": "Kommunradar",
    "tagline": "Offentliga upphandlingar i inkorgen varje morgon. Prova 14 dagar gratis utan kort.",
    "category": "data",
    "status": "live",
    "year": 2026,
    "accent": "#fbbf24",
    "description": "Hämtar varje svensk upphandling från EU:s databas TED och filtrerar fram öppna anbudsförfrågningar med län, kategori, sista anbudsdag och uppskattat värde. Prenumeranter får de nya affärer som matchar deras bransch mejlade varje morgon.",
    "features": [
      "14 dagar gratis utan kort, sedan 290/690/1 490 kr/mån",
      "Öppna upphandlingar uppdaterade dagligen",
      "Live-sök i riktig data",
      "Dagligt matchat mejlutskick"
    ],
    "stack": [
      "Python",
      "TED API",
      "GitHub Actions",
      "Stripe"
    ],
    "live": "https://kommunradar.online",
    "livePayments": true
  },
  {
    "id": "energybridge",
    "name": "EnergyBridge",
    "tagline": "Billigare el. Mer kvar till livet. Bevakning 29 kr/mån inkl. moms, 14 dagar gratis.",
    "category": "data", "status": "live", "year": 2026, "accent": "#10b981",
    "description": "Jämför elavtal och se kvartspriser för SE1–SE4 med besparingskalkyl. Billigast för dig först — aldrig provisionen. Bevakning 29 kr/mån inkl. moms, 14 dagar gratis.",
    "features": ["Kvartspriser SE1–SE4", "Besparingskalkyl", "Bevakning 29 kr/mån inkl. moms, 14 dagar gratis"],
    "stack": ["HTML", "JavaScript"], "live": "https://freeline.se/energybridge/"
  },
  {
    "id": "fjordtone",
    "name": "FjordTone Audio",
    "tagline": "Where sound meets emotion — nordisk premiumljudproduktion och wellbeing.",
    "category": "ai", "status": "live", "year": 2026, "accent": "#7dd3fc",
    "description": "Nordiskt premiumvarumärke för ljudproduktion: podd, film och varumärken, plus avslappnande wellbeing-musik och Breathe-appen med 4-7-8-andning.",
    "features": ["Pilotavsnitt med fast pris före start", "Wellbeing-musik", "Breathe: 4-7-8-andning gratis i webbläsaren"],
    "stack": ["Ardour", "HTML"], "live": "https://freeline.se/fjordtone/",
    "noShot": true
  },
  {
    "id": "podcast-recorder",
    "name": "Podcast Recorder: FreeLine",
    "tagline": "Spela in din podd gratis direkt i webbläsaren.",
    "category": "ai", "status": "live", "year": 2026, "accent": "#f59e0b",
    "description": "Inspelning, autospar, bibliotek och trim i webbläsaren — inspelningar stannar lokalt på din enhet. Enknapps-masterprov med A/B-lyssning, sedan FreeLine Audio Studio.",
    "features": ["Gratis inspelning i webbläsaren", "Autospar och bibliotek", "Masterprov med A/B"],
    "stack": ["PWA", "Web Audio"], "live": "https://freeline.se/recorder/",
    "noShot": true
  },
  {
    "id": "audio-studio",
    "name": "FreeLine Audio Studio",
    "tagline": "Varm, ren dialog med mätrapport. 690 kr/avsnitt, 1 990 kr/mån.",
    "category": "ai", "status": "live", "year": 2026, "accent": "#e8b64c",
    "description": "Mix och master för podd med före/efter-bevis och mätrapport på varje avsnitt. 690 kr totalt/avsnitt, 1 990 kr totalt/månad, ingen moms tillkommer.",
    "features": ["690 kr/avsnitt", "1 990 kr/mån", "Före/efter-bevis och mätrapport"],
    "stack": ["FFmpeg", "HTML"], "live": "https://freeline.se/audio-studio/",
    "noShot": true
  },
  {
    "id": "flagships",
    "name": "FlagShips",
    "tagline": "Bygg ditt eget AI-flaggskepp. Äg det, kör det, sälj det vidare.",
    "category": "ai",
    "status": "live",
    "year": 2026,
    "accent": "#d4af37",
    "description": "Ditt eget AI-operativsystem i eget varumärke: agentchatt, minne, mål, dashboards, schemaläggning, kopplingar och godkännandekö samlat i ett flaggskepp du äger. Gratis open source-kärna lanseras stegvis, Premium och Private med manuell onboarding. Marknadsplats för att köpa och sälja flaggskepp kommer snart.",
    "features": [
      "14 dagar gratis utan kort",
      "Premium 499 kr/mån totalt, ingen moms tillkommer",
      "Private 2 990 kr/mån totalt, ingen moms tillkommer",
      "Eget skepp + kapten som avatar",
      "Marknadsplats kommer snart"
    ],
    "stack": [
      "AI-agent",
      "Open source",
      "Stripe"
    ],
    "live": "https://freeline.se/flagships/",
    "livePayments": true
  },
  {
    "id": "verifieringsfliken",
    "name": "Verifieringsfliken",
    "tagline": "En flik där varje siffra har en källa.",
    "category": "data",
    "status": "live",
    "year": 2026,
    "accent": "#4fe3ff",
    "description": "Ett format där varje belopp i ett kalkylblad får källa, datum, evidensklass och kontrollstatus. Inga påhittade mätvärden — det som inte kan verifieras visas, inget gissas fram.",
    "features": [
      "Källa per belopp",
      "Datum och evidensklass",
      "Kontrollstatus",
      "Fungerar med kalkylblad"
    ],
    "stack": [
      "HTML",
      "JavaScript",
      "Nginx"
    ],
    "live": "https://freeline.se/verifieringsfliken/"
  },
  {
    "id": "leadradar",
    "name": "LeadRadar",
    "tagline": "Sluta jaga kalla listor. Fånga köpsignaler innan konkurrenterna.",
    "category": "ai",
    "status": "live",
    "year": 2026,
    "accent": "#22d3ee",
    "description": "LeadRadar Dual-AI bevakar nyheter och hittar köpsignaler för B2B-företag. Två AI-modeller (en strateg och en kritiker) sorterar fram varma leads och skriver färdiga B2B-mejl och LinkedIn-meddelanden. Kund-dashboard, Stripe-betalning och 24/7 bakgrundsmotor för kundleads.",
    "features": [
      "Två AI-modeller: strateg mot kritiker",
      "Bevakning av nyheter och köpsignaler",
      "Färdiga B2B-mejl och LinkedIn-meddelanden",
      "Kund-dashboard och kreditpåfyllning",
      "Stripe Checkout + webhook",
      "24/7 bakgrundsmotor"
    ],
    "stack": [
      "PHP",
      "MySQL",
      "Stripe",
      "SMTP"
    ],
    "live": "https://freeline.se/leadradar/",
    "livePayments": true
  },
  {
    "id": "snapchat-revenue",
    "name": "Revenue Intelligence",
    "tagline": "Gör din data till klarare insikter.",
    "category": "data",
    "status": "live",
    "year": 2026,
    "accent": "#d9f99d",
    "description": "Creators laddar upp sin egen Snapchat-export och får en månad-för-månad-rekonstruktion av intäkterna med tydlig spårbarhet. Varje belopp klassas som betalning, överenskommet, potentiell order eller oklart — belopp som inte kan verifieras markeras, inget gissas fram. Gratis förhandsvisning och engångsköp via Stripe.",
    "features": [
      "Import av ZIP-exporter direkt i webbläsaren",
      "Fyra bevisklasser per belopp",
      "Månadstidslinje och CSV-export",
      "Gratis förhandsvisning före betalning",
      "Engångsköp via Stripe"
    ],
    "stack": [
      "React",
      "Vite",
      "PHP",
      "SQLite"
    ],
    "live": "/revenue-intelligence/",
    "livePayments": false
  },
  {
    "id": "bostadsradar",
    "name": "BostadsRadar",
    "tagline": "Sök bostad. Skapa utkast. Skicka själv.",
    "category": "data",
    "status": "live",
    "year": 2026,
    "accent": "#7c5cff",
    "description": "Hypermodern bostadsradar som söker på ett nytt sätt + skapar färdiga utkast till hyresvärden. Skickar aldrig själv. Självhostad, Capacitor-app (Android/web), 99 kr/30 dagar full access.",
    "features": [
      "Nytt sätt att söka bostad",
      "AI-matchning",
      "Färdiga utkast till hyresvärden",
      "Skickar aldrig själv",
      "Självhostad",
      "99 kr/30 dagar full access"
    ],
    "stack": [
      "TypeScript",
      "Node.js",
      "Capacitor",
      "SQLite",
      "Docker"
    ],
    "live": "/bostadsradar/"
  },
  {
    "id": "esim-roest",
    "name": "eSIM & röst",
    "tagline": "eSIM och röst på riktigt.",
    "category": "infra",
    "status": "live",
    "year": 2026,
    "accent": "#8b5cf6",
    "description": "Självhostad eSIM- och rösttjänst med kortbetalning, eSIM Access och samtal i webbläsaren. Verifierat i labb — med öppna steg kvar före full drift.",
    "features": [
      "eSIM via eSIM Access",
      "Samtal i webbläsaren",
      "Kortbetalning",
      "Självhostad",
      "Verifierat i labb"
    ],
    "stack": [
      "eSIM Access",
      "WebRTC",
      "Nginx",
      "Docker"
    ],
    "live": "https://freeline.se/esim-roest/"
  },
  {
    "id": "remake",
    "name": "RE:MAKE",
    "tagline": "Din nya hemsida. Klar på 30 sekunder.",
    "category": "data",
    "status": "demo",
    "year": 2026,
    "accent": "#ff4ecd",
    "description": "Företagare skriver sitt namn, väljer bransch och stil och ser direkt sin nya hemsida på dator och mobil — och kan köpa den på plats. Motorn bygger exklusiva sajter med riktiga bilder och fem designsystem. En byråstudio skapar säljlänkar till lokala företag, och hemsidan lämnas ut först när Stripe bekräftat betalningen.",
    "features": [
      "Live-förhandsvisning av kundens egen hemsida",
      "Fem designsystem och fem branscher",
      "Köp direkt med verifierad Stripe-betalning",
      "Byråstudio med säljlänkar och QR",
      "Remix-marknadsplats med royalty"
    ],
    "stack": [
      "Python",
      "JavaScript",
      "Stripe",
      "Android"
    ],
    "live": ""
  },
  {
    "id": "jobbspar",
    "name": "Jobbspår 2.0",
    "tagline": "Deltagarresor mot arbete — tydligt och tryggt.",
    "category": "society",
    "status": "demo",
    "year": 2026,
    "accent": "#4ade80",
    "description": "Isolerad prototyp för att följa deltagares väg mot arbete. Byggd med integritet först: endast fiktiva testprofiler, lokal åtkomst och lösenordsskyddad inloggning.",
    "features": [
      "Deltagarprofiler och milstolpar",
      "Inloggning med lokalt hemliga uppgifter",
      "SQLite-databas lokalt",
      "Godkänd endast för testdata"
    ],
    "stack": [
      "Python",
      "SQLite"
    ],
    "live": ""
  },
  {
    "id": "swen-mission-hub",
    "name": "SWEN Mission Hub",
    "tagline": "Ledningskonsol för Sveriges nya beredskapsnät.",
    "category": "safety",
    "status": "live",
    "year": 2026,
    "accent": "#ff6f8f",
    "description": "Realtidskonsol för blåljusaktörer byggd kring 3GPP MCX-idéerna i SWEN. Fältenheter ansluter från mobilen och delar GPS, livevideo och push-to-talk-röst direkt till ledningsplatsen över WebSocket.",
    "features": [
      "Push-to-talk med riktig mikrofonström",
      "Livevideo från mobilens kamera",
      "Taktisk karta med GPS-enheter",
      "MCData-chatt och nödanrop",
      "Mobil fältklient"
    ],
    "stack": [
      "Node.js",
      "WebSocket",
      "Web Audio",
      "Leaflet"
    ],
    "live": ""
  },
  {
    "id": "openpath",
    "name": "OpenPath",
    "tagline": "Din kompetens. Din nästa möjlighet.",
    "category": "society",
    "status": "live",
    "year": 2026,
    "accent": "#22c55e",
    "description": "FreeLines publika plattform för lärande, jobbspår och möjligheter. Korta moduler, sparade framsteg och en tydlig väg från kompetens till arbete eller samverkan.",
    "features": [
      "Lärmoduler med sparade framsteg",
      "Jobbspår och möjligheter",
      "Samverkan mellan aktörer",
      "Tillgänglig och mobilanpassad"
    ],
    "stack": [
      "HTML",
      "JavaScript",
      "Nginx"
    ],
    "live": ""
  },
  {
    "id": "problem-radar",
    "name": "Problem Radar",
    "tagline": "Du behöver inte lösa allt själv.",
    "category": "society",
    "status": "live",
    "year": 2026,
    "accent": "#f59e0b",
    "description": "En varm community-plattform där människor delar verkliga vardagsproblem, reagerar och hittar lösningar tillsammans. Mikroanimationer och delningsflöden gör det lätt att bidra.",
    "features": [
      "Dela problem och idéer",
      "Reaktioner och kommentarer",
      "Delning till sociala kanaler",
      "Lekfulla mikroanimationer"
    ],
    "stack": [
      "Python",
      "JSON-lagring",
      "Vanilla JS"
    ],
    "live": ""
  },
  {
    "id": "wsl-bridge",
    "name": "Universal AI Bridge",
    "tagline": "Säker relä mellan AI-assistent och server.",
    "category": "infra",
    "status": "live",
    "year": 2026,
    "accent": "#f472b6",
    "description": "En lokal-först relä där en assistent skickar strukturerade jobb via ett privat GitHub-repo och får resultat från servern. Inga öppna portar, inga tunnlar och inga godtyckliga skalkommandon.",
    "features": [
      "Endast utgående HTTPS",
      "Vitlistade jobbtyper",
      "Resultat versionerade i Git",
      "Körs som systemd-tjänst"
    ],
    "stack": [
      "Python",
      "GitHub",
      "systemd"
    ],
    "live": ""
  },
  {
    "id": "liquidation-guard",
    "name": "Aave Liquidation Guard",
    "tagline": "Larm innan din position blir likviderad.",
    "category": "data",
    "status": "demo",
    "year": 2026,
    "accent": "#ef4444",
    "description": "Telegram-bot som bevakar användarens egna Aave v3-positioner på fem kedjor varje minut och larmar när health factor sjunker under 1,5 · 1,25 · 1,1. Endast läsning av offentlig on-chain-data — inga nycklar och inga signaturer. Engelska och svenska.",
    "features": [
      "Ethereum, Arbitrum, Base, Optimism, Polygon",
      "Tre larmnivåer",
      "Gratis health factor-kontroll",
      "Prenumeration via Stripe"
    ],
    "stack": [
      "Node.js",
      "grammY",
      "JSON-RPC",
      "Stripe"
    ],
    "live": ""
  },
  {
    "id": "offertpuls",
    "name": "OffertPuls",
    "tagline": "Offertuppföljning för hantverkare och enmansfirmor. Dag 3, 7 och 14, med färdiga SMS-mallar.",
    "category": "society",
    "status": "live",
    "year": 2026,
    "accent": "#22d3ee",
    "description": "Offertuppföljning för hantverkare och enmansfirmor. Dag 3, 7 och 14, med färdiga SMS-mallar. 14 dagar gratis utan kort, ingen bindningstid.",
    "features": [
      "14 dagar gratis utan kort",
      "49 kr/mån inkl. moms",
      "Installerbar app (PWA)"
    ],
    "stack": [
      "HTML",
      "JavaScript",
      "Stripe"
    ],
    "live": "https://freeline.se/offertpuls/",
    "livePayments": true,
    "noShot": true
  },
  {
    "id": "valpklocka",
    "name": "Valpklocka",
    "tagline": "Rumsrenhetsschema för valpägare. Ett tryck loggar, appen räknar ut nästa rastning.",
    "category": "society",
    "status": "live",
    "year": 2026,
    "accent": "#fbbf24",
    "description": "Rumsrenhetsschema för valpägare. Ett tryck loggar, appen räknar ut nästa rastning. 14 dagar gratis utan kort, ingen bindningstid.",
    "features": [
      "14 dagar gratis utan kort",
      "49 kr/mån inkl. moms",
      "Installerbar app (PWA)"
    ],
    "stack": [
      "HTML",
      "JavaScript",
      "Stripe"
    ],
    "live": "https://freeline.se/valpklocka/",
    "livePayments": true,
    "noShot": true
  },
  {
    "id": "provperiodsraddaren",
    "name": "Provperiodsräddaren",
    "tagline": "Varning innan gratisperioder och prenumerationer debiteras, utan bankkoppling.",
    "category": "society",
    "status": "live",
    "year": 2026,
    "accent": "#34d399",
    "description": "Varning innan gratisperioder och prenumerationer debiteras, utan bankkoppling. 14 dagar gratis utan kort, ingen bindningstid.",
    "features": [
      "14 dagar gratis utan kort",
      "29 kr/mån inkl. moms",
      "Installerbar app (PWA)"
    ],
    "stack": [
      "HTML",
      "JavaScript",
      "Stripe"
    ],
    "live": "https://freeline.se/provperiodsraddaren/",
    "livePayments": true,
    "noShot": true
  },
  {
    "id": "canceluna",
    "name": "Canceluna",
    "tagline": "Never pay for a free trial you meant to cancel. Before it charges.",
    "category": "society",
    "status": "live",
    "year": 2026,
    "accent": "#ff6b57",
    "description": "Canceluna by FreeLine is the global version of Provperiodsräddaren: cancel-by dates, next month's total and a cancellation log — no bank login, no card to start.",
    "features": [
      "14 days free without a card",
      "$2.99/€2.99 per month total",
      "No bank connection",
      "Cancellation log"
    ],
    "stack": [
      "HTML",
      "JavaScript"
    ],
    "live": "https://freeline.se/canceluna/",
    "noShot": true
  },
  {
    "id": "hakuna-matata",
    "name": "Hakuna Matata",
    "tagline": "Wellbeing-app med maskoten Solle. Allt blir bra.",
    "category": "society",
    "status": "live",
    "year": 2026,
    "accent": "#fb923c",
    "description": "Wellbeing-app med maskoten Solle. Allt blir bra. 14 dagar gratis utan kort, ingen bindningstid.",
    "features": [
      "14 dagar gratis utan kort",
      "29 kr/mån inkl. moms",
      "Installerbar app (PWA)"
    ],
    "stack": [
      "HTML",
      "JavaScript",
      "Stripe"
    ],
    "live": "https://freeline.se/hakuna-matata/",
    "livePayments": true,
    "noShot": true
  },
  {
    "id": "parkeringsvakt",
    "name": "ParkeringsVakt",
    "tagline": "Nedräkning, bevisfoto och varningar mot parkeringsböter vid p-skiva och tidsbegränsad parkering.",
    "category": "society",
    "status": "live",
    "year": 2026,
    "accent": "#ffd400",
    "description": "Nedräkning, bevisfoto och varningar mot parkeringsböter vid p-skiva och tidsbegränsad parkering. 14 dagar gratis utan kort, ingen bindningstid.",
    "features": [
      "14 dagar gratis utan kort",
      "29 kr/mån inkl. moms",
      "Installerbar app (PWA)"
    ],
    "stack": [
      "HTML",
      "JavaScript",
      "Stripe"
    ],
    "live": "https://freeline.se/parkeringsvakt/",
    "livePayments": true,
    "noShot": true
  },
  {
    "id": "forradsradar",
    "name": "Förrådsradar",
    "tagline": "Fota lådans innehåll, märk den med nummer och QR, sök saken i stället för att rota.",
    "category": "society",
    "status": "live",
    "year": 2026,
    "accent": "#4ade80",
    "description": "Fota lådans innehåll, märk den med nummer och QR, sök saken i stället för att rota. 14 dagar gratis utan kort, ingen bindningstid.",
    "features": [
      "14 dagar gratis utan kort",
      "39 kr/mån inkl. moms",
      "Installerbar app (PWA)"
    ],
    "stack": [
      "HTML",
      "JavaScript",
      "Stripe"
    ],
    "live": "https://freeline.se/forradsradar/",
    "livePayments": true,
    "noShot": true
  },
  {
    "id": "betaldsnallt",
    "name": "BetaldSnällt",
    "tagline": "Vänliga påminnelser om sena fakturor för enmansfirmor, i rätt tonläge.",
    "category": "society",
    "status": "live",
    "year": 2026,
    "accent": "#10b981",
    "description": "Vänliga påminnelser om sena fakturor för enmansfirmor, i rätt tonläge. 14 dagar gratis utan kort, ingen bindningstid.",
    "features": [
      "14 dagar gratis utan kort",
      "49 kr/mån inkl. moms",
      "Installerbar app (PWA)"
    ],
    "stack": [
      "HTML",
      "JavaScript",
      "Stripe"
    ],
    "live": "https://freeline.se/betaldsnallt/",
    "livePayments": true,
    "noShot": true
  },
  {
    "id": "atforst",
    "name": "ÄtFörst",
    "tagline": "Kylen säger vad som ska ätas först, innan det går ut.",
    "category": "society",
    "status": "live",
    "year": 2026,
    "accent": "#84cc16",
    "description": "Håll koll på kylens innehåll och bäst-före-datum och ät maten i rätt ordning i stället för att slänga den. 14 dagar gratis utan kort, ingen bindningstid.",
    "features": [
      "14 dagar gratis utan kort",
      "29 kr/mån inkl. moms",
      "Installerbar app (PWA)"
    ],
    "stack": [
      "HTML",
      "JavaScript",
      "Stripe"
    ],
    "live": "https://freeline.se/atforst/",
    "livePayments": true,
    "noShot": true
  },
  {
    "id": "stjarnknuff",
    "name": "StjärnKnuff",
    "tagline": "QR-kort och färdiga mallar så nöjda kunder lämnar Google-omdömen.",
    "category": "society",
    "status": "live",
    "year": 2026,
    "accent": "#fbbf24",
    "description": "QR-kort till disken och färdiga SMS/mejl-mallar så nöjda kunder lämnar ärliga Google-omdömen. Alla kunder tillfrågas, inga belöningar. 14 dagar gratis utan kort, ingen bindningstid.",
    "features": [
      "14 dagar gratis utan kort",
      "49 kr/mån inkl. moms",
      "Installerbar app (PWA)"
    ],
    "stack": [
      "HTML",
      "JavaScript",
      "Stripe"
    ],
    "live": "https://freeline.se/stjarnknuff/",
    "livePayments": true,
    "noShot": true
  },
  {
    "id": "pal-kungen",
    "name": "Pål: King of the Galaxy",
    "tagline": "Put yourself in. Command the war. Become the episode.",
    "category": "ai",
    "status": "live",
    "year": 2026,
    "accent": "#f59e0b",
    "description": "Interactive TikTok series where the audience puts itself in, chooses a side — Attack or Negotiate — and votes for the next episode. New episodes 11:30 & 17:30; the most-voted continuation becomes the next official episode. All episodes in English.",
    "features": [
      "Put yourself in and choose your role",
      "Team war: Attack vs Negotiate",
      "Vote for the next episode",
      "Share your scene poster and challenge 3 friends"
    ],
    "stack": [
      "TikTok",
      "HTML",
      "JavaScript"
    ],
    "live": "https://freeline.se/pal-kungen/",
    "noShot": true
  },
  {
    "id": "portfolio",
    "name": "Portfolio — Alexander Pålsson",
    "tagline": "Musikproducent från whoa.nu-eran. I dag redigerar jag poddar och ljudböcker för hand.",
    "category": "society",
    "status": "live",
    "year": 2026,
    "accent": "#e8b64c",
    "description": "Golden Sound Productions under whoa.nu-eran, avslappningsalbumet Moments of Peace som 17-åring och singeln Sometimes 2007. I dag FreeLine Audio Studio: varm, ren dialog utan robotröst, med mätrapport på varje avsnitt.",
    "features": [
      "Före/efter-bevis direkt på sidan",
      "Första hela avsnittet gratis för dem vi skickar erbjudandet till*",
      "690 kr totalt/avsnitt · 1 990 kr totalt/månad, ingen moms tillkommer",
      "Klart på 48 timmar efter bekräftad plats + komplett material"
    ],
    "stack": [
      "Audio Studio",
      "HTML",
      "JavaScript"
    ],
    "live": "https://freeline.se/portfolio/",
    "noShot": true
  }
];

window.FREELINE_CATEGORIES = {
  all: 'Alla',
  ai: 'AI & automation',
  society: 'Samhälle & arbete',
  safety: 'Säkerhet & beredskap',
  data: 'Data & finans',
  infra: 'Infrastruktur'
};

window.FREELINE_STATUS = {
  live: 'I drift',
  demo: 'Demo',
  prototype: 'Prototyp',
  pilot: 'Pilot'
};
