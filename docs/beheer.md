# Beheer: administratie op luxmini.nl/beheer

Korte handleiding bij de brief `docs/wijzigingen/2026-11-07-beheer-administratie.md`. Hier staat hoe beheer in elkaar zit, hoe je het lokaal test en welke stappen Carst in Cloudflare doet.

## Hoe het werkt

- **Inloggen:** Cloudflare Access (Zero Trust, code per mail) beschermt `/beheer*` en `/api/beheer/*`.
- **Dubbele controle:** de Worker (`src/worker.js` → `src/beheer/`) controleert zelf elke aanvraag op `/beheer`, `/beheer/*` en `/api/beheer/*` (`run_worker_first` in `wrangler.jsonc`):
  - de header `Cf-Access-Jwt-Assertion` met handtekening RS256 (sleutels van `https://<team>/cdn-cgi/access/certs`, een uur bewaard);
  - `aud` gelijk aan `BEHEER_ACCESS_AUD`, `iss` gelijk aan `https://<BEHEER_ACCESS_TEAM>`, niet verlopen;
  - het e-mailadres moet in het secret `BEHEER_ROLLEN` staan.
  
  Klopt iets niet, dan volgt **403**, zonder gegevens.
- **Rollen:** `schrijven` (Carien, Carst) en `lezen` (accountant). Schrijfacties (POST/PUT/PATCH/DELETE) mogen alleen met rol `schrijven` en met een `Origin`-header van de eigen site. Staat een adres in beide lijsten, dan geldt `lezen`.
- **Headers:** de Worker zet op alles onder beheer `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer` en een Content-Security-Policy zonder inline script. `public/_headers` herhaalt dit als extra laag.
- **Opslag:** Cloudflare D1 (jurisdictie EU), binding `BEHEER_DB`. De tabellen staan in `migrations/0001_beheer.sql` (boekjaren, boekingen) en `migrations/0002_facturen.sql` (instellingen, factuurnummers, klanten, facturen, factuurregels). Bedragen staan als gehele centen.
- **Logs:** alleen een code en de route, nooit bedragen, omschrijvingen, IBAN of e-mailadressen.

### Zolang de waarden van Carst ontbreken (stand S1)

| Situatie | Gevolg |
|---|---|
| `BEHEER_ACCESS_TEAM` of `BEHEER_ACCESS_AUD` leeg (zo staat het in `previews.vars`; in productie ingevuld sinds 29 dec. 2026) | Beheer geeft **altijd 403**, ook op previews en op workers.dev. De publieke site en het formulier werken gewoon. |
| Team en AUD ingevuld, geldige inlog, maar geen `BEHEER_DB` | `/beheer` en `/api/beheer/ik` werken; routes die opslag nodig hebben geven **503** "Opslag nog niet ingesteld". |
| Alles ingevuld | Beheer werkt. |

Daarom kan de pull request van S1 veilig gemerged worden voordat Carst de waarden heeft gegeven.

## Lokaal testen (testmodus)

De testmodus bestaat **alleen** in `scripts/serveer.mjs` (de lokale testserver), nooit in `src/` of op Cloudflare. Daar gaat `/beheer*` door dezelfde beheerlogica (`src/beheer/api.js`), met een nep-inlog met vaste rol en een opslag in het geheugen met verzonnen gegevens.

```
node scripts/serveer.mjs                         # rol schrijven
BEHEER_TESTROL=lezen node scripts/serveer.mjs    # rol lezen
# of per verzoek: header  x-testrol: schrijven | lezen | geen   (geen = niet ingelogd → 403)
#                 header  x-testopslag: geen | leeg | zonder-instellingen   (geen = zoals zonder BEHEER_DB → 503)
#                 header  x-testsessie: <naam>   (eigen, verse opslag in het geheugen)
python3 scripts/schermafdrukken.py beheer-schrijven beheer-lezen
python3 scripts/schermafdrukken.py beheer-facturen-schrijven beheer-factuur-nieuw-schrijven beheer-instellingen-lezen beheer-print-lezen
```

De verzonnen testgegevens staan in `scripts/beheer-testopslag.mjs`: vier testklanten (één met een apart verzendadres), testinstellingen (IBAN `NL00TEST0000000000`, btw-id `NL000000000B00`, tenaamstelling "Test Tenaamstelling"), één concept en twee definitieve facturen (één betaald, één deels betaald met 9 % en korting).

Tests: `tests/beheer-*.test.js` (JWT met een zelf gemaakt sleutelpaar, de echte Worker, migraties, testmodus nooit in `src/`, facturen), `tests/e2e/beheer.spec.js`, `tests/e2e/beheer-factuur.spec.js` en `tests/e2e/beheer-toegankelijkheid.spec.js` (axe). De rooktest (`scripts/rooktest.sh`) controleert live dat `/beheer` en `/api/beheer/boekingen` zonder inlog nooit 200 geven.

## Facturen (brief 2026-12-28-beheer-factuur)

Facturen is de eerste tab van beheer. Carien maakt daar een factuur, bewaart hem als PDF en verstuurt die zelf. Er gaat **nooit** een mail vanuit beheer.

**Zo maak je een factuur**
1. Eén keer: **Instellingen voor facturen** (onderaan de lijst). Vul je btw-id, IBAN en "Ten name van" in. De betaaltermijn staat op 30 dagen. Zonder btw-id, IBAN en tenaamstelling kan een factuur niet definitief worden.
2. **+ Nieuwe factuur** → zoek een klant (naam of plaats) of kies **+ Nieuwe klant**.
3. Regels: **+ Kraamcadeaubox** (thema en maat kiezen, dan een tik op € 35, € 50, € 65 of € 80), **+ Vrije regel** of **+ Korting** (een minbedrag). Prijzen zijn **inclusief btw**; per regel kies je 21 %, 9 % of 0 % (bij 0 % vul je de reden in).
4. **Opslaan** bewaart een concept. Een concept heeft nog geen nummer en kun je wijzigen of weghalen.
5. **Definitief maken** (na bevestiging): de factuur krijgt het volgende nummer van het jaar van de factuurdatum (`2027-001`, `2027-002` …) en kan daarna niet meer worden gewijzigd of weggehaald (bewaarplicht 7 jaar).
6. **Opslaan als PDF** opent de printweergave (A4). Op een computer of Android kies je bij Printer "Opslaan als PDF"; op een iPhone: Deel → Afdrukken → Deel → Bewaar in Bestanden. De voorgestelde bestandsnaam is "Factuur 2027-001 LUX mini".
7. Later: **Betaling vastleggen** (bedrag en datum), of **Creditfactuur maken**: een concept met dezelfde regels in min, met "Creditfactuur bij factuur 2027-…". Na definitief krijgt de creditfactuur een eigen nummer uit dezelfde reeks. De klant van een creditfactuur ligt vast (die van de oorspronkelijke factuur) en per btw-tarief crediteer je nooit meer dan er op de factuur stond.

Op de factuur staat per regel ook de prijs per stuk exclusief btw (ter informatie, per stuk afgerond); de totalen per tarief blijven leidend. Vanaf pagina 2 staat onderaan "Factuur 2027-… · pagina 2 van 3". Na Opslaan, Definitief, Betaling of Instellingen verschijnt onder de kop een grijsblauwe melding, die blijft staan tot je weer iets wijzigt of naar een ander scherm gaat.

**Rekenen:** de btw wordt per tarief over het totaal van de regels berekend: btw = totaal incl. × tarief / (100 + tarief), afgerond op hele centen (een halve cent naar boven). Zo blijft € 35,00 altijd € 35,00 (btw € 6,07). Op de factuur staat per tarief het bedrag excl. btw en de btw.

**Rollen:** `schrijven` maakt en wijzigt; `lezen` (accountant) ziet de lijst, de facturen, de instellingen (als tekst) en de printweergave, maar krijgt geen knoppen of velden om iets te veranderen. De Worker weigert elke schrijfactie van `lezen` met 403.

**Privacy:** beheer bewaart nu namen, adressen, e-mail en telefoon van klanten (D1, EU). Een definitieve factuur bewaart een vaste kopie van klant en bedrijf (ook IBAN en btw-id). Een klant die op een factuur staat, wordt niet verwijderd (bewaarplicht). Of `privacy.html` moet worden aangevuld, beslist Carst (LET OP in de brief).

**Routes** (allemaal achter de inlog- en rolcontrole van `behandelBeheer`):

| Route | Wat |
|---|---|
| `GET /api/beheer/facturen` | lijst (nieuwste eerst) met totaal en status |
| `POST /api/beheer/facturen` | nieuw concept |
| `GET · PUT · PATCH · DELETE /api/beheer/facturen/<id>` | bekijken; concept wijzigen (met `versie`) of weghalen; na definitief **409** |
| `POST /api/beheer/facturen/<id>/definitief` | nummer geven en vastzetten (één D1-batch); opnieuw → 409 |
| `PATCH /api/beheer/facturen/<id>/betaling` | al betaald en betaald op |
| `POST /api/beheer/facturen/<id>/credit` | creditconcept bij een definitieve factuur |
| `GET · POST /api/beheer/klanten`, `GET · PUT · DELETE /api/beheer/klanten/<id>` | klanten (verwijderen alleen zonder factuur) |
| `GET · PUT /api/beheer/instellingen` | bedrijf, btw-id, IBAN, tenaamstelling, betaaltermijn |
| `GET /api/beheer/snelinvullen` | formaten, thema's en maten uit `src/formulier.js` |
| `GET /beheer/print/<id>` | printweergave (HTML, A4) |
| `GET /beheer/print/<id>/pagina.css` | paginavoet vanaf pagina 2 (alleen bij afdrukken) |

Zonder `BEHEER_DB` geven al deze routes **503** "Opslag nog niet ingesteld" en toont het scherm "De facturen zijn nog niet beschikbaar: de opslag is nog niet ingesteld."

## Voorwaarden voor Carst

Claude heeft geen Cloudflare-token. Deze stappen doe jij in het Cloudflare-dashboard. Geen van de waarden in stap 1 en 3 is geheim. De e-mailadressen in stap 4 zet je nooit in de chat, in GitHub of in de repository.

1. **D1-database maken.** Ga naar Storage & Databases → D1 → Create. Naam: `luxmini-beheer`, location/jurisdictie **EU**. Geef de `database_id` door.
   - Gedaan (29 dec. 2026): `luxmini-beheer` (EU) staat met zijn `database_id` in `wrangler.jsonc` (brief 2026-12-29-beheer-d1).
   - Previews krijgen de binding niet (R11). Een aparte preview-database is een open vraag (V6).
2. **Migraties toepassen.** Doe dit na de merge van S1 en van elke latere story met een nieuwe migratie. Na de merge van de facturen (brief 2026-12-28-beheer-factuur) komt `migrations/0002_facturen.sql` erbij; dezelfde opdracht past alleen de nog niet toegepaste migraties toe (0001 blijft zoals hij is):
   ```
   npx wrangler d1 migrations apply luxmini-beheer --remote
   ```
   Of laat Workers Builds dit doen (V7).
3. **Cloudflare Access instellen** (Zero Trust, Free). Gedaan (29 dec. 2026): team `black-violet-6e2a`, applicatie "luxmini.nl" voor `/beheer` en `/api/beheer` op `luxmini.nl` en `www.luxmini.nl`, beleid "Carien en Carst"; team-domein en AUD staan in `wrangler.jsonc` (brief 2026-12-29-beheer-access). Het workers.dev-adres staat niet in de applicatie: daar komt geen inlogtoken mee, dus beheer geeft daar altijd 403.
   - Maak een team aan. Inlogmethode: **One-time PIN** (code per mail).
   - Maak een self-hosted applicatie voor de paden `/beheer` en `/api/beheer` (subpaden vallen eronder), op `luxmini.nl` en `www.luxmini.nl`.
   - Beleid: "Allow" voor dezelfde e-mailadressen als in `BEHEER_ROLLEN`.
   - Geef het **team-domein** (`<team>.cloudflareaccess.com`) en de **AUD-tag** van de applicatie door. De bouwer zet ze in `wrangler.jsonc` bij `vars` → `BEHEER_ACCESS_TEAM` en `BEHEER_ACCESS_AUD`. Voor previews blijven ze leeg, tenzij V6 anders beslist.
4. **Secret `BEHEER_ROLLEN` zetten.** Ga naar Workers & Pages → luxmini → Settings → Variables and Secrets → Add. Kies type **Secret** (niet "Text": een gewone variabele wordt bij de volgende deploy overschreven). Naam: `BEHEER_ROLLEN`. Waarde (vul de echte adressen alleen in het dashboard in):
   ```
   {"schrijven": ["<adres Carien>", "<adres Carst>"], "lezen": ["<adres accountant>"]}
   ```
   Of via de terminal: `npx wrangler secret put BEHEER_ROLLEN`.
5. **Controleren.**
   - Open `https://luxmini.nl/beheer`. Je moet eerst een code per mail krijgen en daarna "Administratie" met je adres zien.
   - Zonder inlog (privévenster) moet je de inlog van Access of een 403 krijgen.
   - Op een preview hoort `/beheer` 403 te geven.
6. **Na S5:** upload de Excel van 2026 zelf in het beheerscherm. Het bestand komt nooit in de repository of in de chat.
