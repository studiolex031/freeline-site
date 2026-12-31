# EnergyBridge portal (PHP)

PHP-port av Python-backenden (`workspace/energybridge/platform/`) för
freeline.se delade hosting (Simply.com). Publiceras via befintlig
FTPS-deploy till `https://freeline.se/energybridge/portal/`.
(`energybridge/app/` är upptagen av befintlig PWA, därav `portal/`.)

## Arkitektur

- `index.php` — front controller, alla rutter (`login` och `login.php`
  accepteras båda; vyerna länkar `.php`).
- `lib/db.php` — PDO, SQLite som standard, MySQL via config. Schema
  (25 tabeller) + seed portade från `eb/db.py`, TESTDATA märkt.
- `lib/auth.php` — password_hash, DB-sessioner (hashad token), CSRF,
  rate limiting, säkerhetsheaders, lösenordsåterställning.
- `lib/savings.php` — besparingsmotor, exakt port av `eb/savings.py`
  (facit-testad mot Python, inkl. avrundning).
- `lib/prices.php` — elprisetjustnu-adapter med cache i DB.
- `lib/premium.php` — Stripe testläge + befintlig betalningslänk
  29 kr/mån, online-ångerrätt, idempotent webhook. Ingen livebetalning.
- `lib/monitor.php` + `cron.php` — bevakning, skapar mejlutkast
  (skickar aldrig).
- `lib/view.php` + `lib/pages.php` — v2-design, tvåfärgad logotyp.

## Config (server-only)

Kopiera `.config.example.php` till `.config.php` på servern.
`.config.php` är gitignore:ad och blockeras av `.htaccess`.
Utan config används SQLite i `data/energybridge.sqlite`
(mappen skyddas av `.htaccess` deny). MySQL: sätt `db.driver=mysql`
med host/dbname/user/pass från Simply.com-kontrollpanelen.
Admin skapas vid första init om `admin.email/password` sätts
(minst 12 tecken) — ta bort lösenordet ur config efteråt.
Stripe test: `stripe.test_key` (sk_test_…) + `stripe.webhook_secret`.
Cron via webben kräver `cron_key`.

## Cron (Simply.com)

Schemalägg dagligen ca 07:00 och 13:30:
`php /sökväg/till/energybridge/portal/cron.php --fetch`
Hämtar dagens priser, jämför bevakningströsklar/bindningstider/
provperioder och lägger mejlutkast i `email_outbox`.
Utskick aktiveras separat (SMTP + SPF/DKIM + godkänd sändrutin).

## Tester lokalt

```bash
cd site/energybridge/portal
php tests/test_savings.php   # mot Python-facit
php tests/test_db_auth.php   # temp-SQLite
php tests/test_view.php      # rendering/XSS/design
php -S 127.0.0.1:8101 -t .   # manuell körning
```

## Kvar före produktion

1. Alexanders exaktgodkännande + deploy via FTPS.
2. Verifiera på Simply.com: PHP-version, pdo_sqlite (annars MySQL),
   skrivrättigheter för `data/`, mod_rewrite/.htaccess.
3. `.config.php` på servern (admin, ev. MySQL, cron_key, Stripe-test).
4. Cronjobb i kontrollpanelen.
5. SMTP för återställnings-/bevakningsmejl (utkast tills dess).
6. Juristgranskning + företagsuppgifter i villkoren; verkliga
   partneravtal/produktdata ersätter TESTDATA.
