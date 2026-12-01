# FreeLine eSIM — kostnadsfri förberedelse

Status: **PREPARED / TEST ONLY**  
Datum: 2026-12-01  
Mål: förbereda en egen FreeLine eSIM-butik utan betalning, inköp, live-nyckel eller publicering.

## Viktiga verifierade leverantörsfakta

Vald integrationskandidat: **Simtasy REST API**.

- API, utvecklarnycklar och webhook-funktioner ingår i deras Free-plan enligt leverantörens publicerade pris- och API-dokumentation.
- Testnycklar har prefixet `sk_test_` och simulerar order utan debitering eller riktiga eSIM.
- Live-nycklar har prefixet `sk_live_`; livebeställningar betalas från ett förbetalt saldo.
- API-nyckeln måste fortfarande skapas i leverantörens konto. Det finns ingen legitim metod att kringgå autentisering. För att undvika manuell hantering i vår kod ska nyckeln senare läggas som server-side secret, aldrig i webbläsaren eller Git.
- Simtasy-hostad white-label-butik är **inte kostnadsfri att publicera**: publicerad prissida anger Shop för 99 EUR/månad. Butik kan förhandsgranskas innan publicering.
- eSIM Access är inte vald: dess dokumentation anger att det saknas sandbox och att testning sker i produktionsmiljön med medel.

Källor:
- https://simtasy.com/pricing
- https://simtasy.com/docs
- https://simtasy.com/esim-api
- https://simtasy.com/white-label-esim
- https://docs.esimaccess.com/

## Inventering av nuvarande FreeLine-webb

Det anslutna repot `studiolex031/freeline-site` beskriver FreeLine som en statisk webbplats som publiceras via Simply.com/FTPS. Den nuvarande publiceringspipen kör validering och laddar upp filer till webbhotellet när ändringar når `main`.

Konsekvens: en hemlig API-nyckel får **inte** läggas i `site/assets`, HTML, JavaScript, projektdata eller någon annan klientfil. En statisk sajt kan inte säkert genomföra autentiserade order mot Simtasy. En separat server-side backend krävs innan riktiga order kan hanteras.

Ingen fil på `main` har ändrats. Detta arbete ligger på en separat feature-branch.

## Föreslagen arkitektur

1. **FreeLine storefront (statisk frontend)** — land, datapaket, pris, giltighet, nätverk och kompatibilitetsinformation.
2. **Server-side eSIM adapter** — enda komponenten som får läsa `SIMTASY_API_KEY`; nyckeln tillhandahålls via serverns secret store.
3. **Order state machine** — `created → payment_pending → paid → provisioning → fulfilled`; fel går till `failed` eller manuell granskning.
4. **Payment gate** — order mot leverantören får inte skapas förrän en verifierad betalningsbekräftelse finns. Idempotency key krävs för att undvika dubbla köp.
5. **Webhook verifiering** — kontrollera HMAC-signatur innan orderstatus ändras.
6. **Delivery** — QR/LPA visas endast för den verifierade köparen och skickas inte till publika loggar.
7. **Admin** — orderhistorik, leverantörskostnad, kundpris, bruttomarginal, status och revisionslogg.

## Säker testplan — inga pengar får flyttas

- [ ] Skapa Simtasy-konto endast om/när verksamhetsuppgifterna är redo.
- [ ] Skapa en separat `sk_test_`-nyckel i Simtasy Dashboard → Developers.
- [ ] Lägg nyckeln i en lokal/server-side secret store; aldrig i GitHub-repot eller frontend.
- [ ] Anropa endast katalog-/land-/wallet-endpoints i första testet.
- [ ] Testa simulerad order med testnyckel enligt aktuell dokumentation.
- [ ] Verifiera webhook-signatur, idempotens och felhantering.
- [ ] Kontrollera att QR/LPA-data inte hamnar i loggar.
- [ ] Kör automatiska tester med mockade leverantörssvar.
- [ ] Håll alla betalningsintegrationer i testläge.

**Hårda spärrar:** Ingen `sk_live_`-nyckel, inget wallet-saldo, inga riktiga eSIM-order, inga Stripe livebetalningar, ingen domänändring och ingen deploy till `main` utan separat uttryckligt godkännande.

## Nästa tekniska steg efter denna förberedelse

Repo behöver en backend som inte finns i den nuvarande statiska Simply.com-arkitekturen. Välj och verifiera först en kostnadsfri driftmiljö och databas; gör därefter en separat implementation/PR för API-adapter och orderflöde. Återanvänd inte befintliga serverstackar innan read-only inventering och backup är utförd.

## Definition of done för denna förberedelse

- [x] Leverantörsval dokumenterat med officiella källor.
- [x] Kostnader och test/live-skillnad dokumenterade.
- [x] Ingen hemlighet eller nyckel incheckad.
- [x] Ingen livebetalning eller leverantörsorder genomförd.
- [x] Ingen ändring på `main` eller publicerad webbplats.
- [ ] Backend, testnyckel och automatiska integrationstester — framtida steg.
