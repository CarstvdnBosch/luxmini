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
- **Opslag:** Cloudflare D1 (jurisdictie EU), binding `BEHEER_DB`. De tabellen staan in `migrations/0001_beheer.sql` (boekjaren, boekingen), `migrations/0002_facturen.sql` (instellingen, factuurnummers, klanten, facturen, factuurregels) en `migrations/0003_kas.sql` (beginsaldo kas per boekjaar, S3b; `beginsaldo_cent` is het beginsaldo bank). Bedragen staan als gehele centen.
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
#                 header  x-testopslag: geen | leeg | zonder-instellingen | afwijkend   (geen = zoals zonder BEHEER_DB → 503)
#                 header  x-testsessie: <naam>   (eigen, verse opslag in het geheugen)
python3 scripts/schermafdrukken.py beheer-schrijven beheer-lezen
python3 scripts/schermafdrukken.py beheer-facturen-schrijven beheer-factuur-nieuw-schrijven beheer-instellingen-lezen beheer-print-lezen
python3 scripts/schermafdrukken.py beheer-boekingen-schrijven beheer-boeking-nieuw-schrijven beheer-boekingen-lezen beheer-boekingen-leeg-schrijven beheer-boekingen-leeg-lezen
# nieuw boekjaar (S7), ook op 360 px:
python3 scripts/schermafdrukken.py beheer-overzicht-schrijven beheer-overzicht-lezen beheer-overzicht-afgesloten-schrijven beheer-overzicht-afgesloten-lezen beheer-overzicht-leeg-schrijven beheer-overzicht-leeg-lezen beheer-boekjaar-nieuw-schrijven beheer-boekjaar-eerste-schrijven beheer-boekjaar-afsluiten-schrijven beheer-boekjaar-heropenen-schrijven beheer-boekingen-nieuw-jaar-schrijven
# saldi en controle (S3), ook op 360 px:
python3 scripts/schermafdrukken.py beheer-overzicht-schrijven beheer-overzicht-melding-schrijven beheer-overzicht-melding-lezen beheer-overzicht-leeg-jaar-lezen beheer-boekingen-schrijven beheer-boekingen-maandlink-schrijven beheer-boekingen-maandlink-lezen
# btw per kwartaal (S4), ook op 360 px; "btw" met de browserklok op 15 mei (lopend en nog niet begonnen kwartaal):
python3 scripts/schermafdrukken.py beheer-overzicht-btw-schrijven beheer-overzicht-btw-lezen beheer-overzicht-afgesloten-schrijven beheer-overzicht-afgesloten-lezen
# importeren (S5), ook op 360 px; met de verzonnen fixture en kopieën uit scripts/maak-fixture.mjs:
python3 scripts/schermafdrukken.py beheer-import-leeg-schrijven beheer-import-fout-schrijven beheer-import-bezig-schrijven beheer-import-klopt-schrijven beheer-import-afwijkingen-schrijven beheer-import-vervangen-schrijven beheer-import-afgesloten-schrijven beheer-import-indeling-schrijven beheer-import-resultaat-schrijven beheer-overzicht-lezen
# exporteren (S6), beide rollen, ook op 360 px; browserklok op 15 mei:
python3 scripts/schermafdrukken.py beheer-export-jaar-schrijven beheer-export-jaar-lezen beheer-export-kwartaal-schrijven beheer-export-kwartaal-lezen beheer-export-afgesloten-schrijven beheer-export-afgesloten-lezen beheer-export-leeg-schrijven beheer-export-leeg-lezen beheer-export-bezig-schrijven beheer-export-bezig-lezen beheer-export-fout-schrijven beheer-export-fout-lezen
# contacten importeren uit Wix (K2), met de verzonnen fixture; stap 1, voorvertoning en na import ook op 390 × 664:
python3 scripts/schermafdrukken.py beheer-klanten-import-schrijven beheer-klanten-import-voorvertoning-schrijven beheer-klanten-import-geen-wix-schrijven beheer-klanten-import-fout-schrijven beheer-klanten-na-import-schrijven
# bank en kas apart, rubriek aan de goede kant (S3b); alle schermen ook op 360 en 390 × 664:
python3 scripts/schermafdrukken.py beheer-overzicht-bank-kas-schrijven beheer-overzicht-bank-kas-lezen beheer-overzicht-zonder-kas-schrijven beheer-overzicht-zonder-kas-lezen beheer-overzicht-melding-schrijven beheer-overzicht-melding-lezen beheer-overzicht-leeg-jaar-schrijven beheer-overzicht-leeg-jaar-lezen beheer-boekingen-schrijven beheer-boekingen-lezen beheer-boekingen-zonder-kas-schrijven beheer-boekingen-zonder-kas-lezen beheer-boekingen-andere-kant-schrijven beheer-boekingen-andere-kant-lezen beheer-boeking-andere-kant-schrijven beheer-boeking-nieuw-schrijven beheer-boeking-kant-gewisseld-schrijven beheer-boekjaar-nieuw-schrijven beheer-boekjaar-eerste-schrijven beheer-boekjaar-fout-schrijven beheer-import-voorvertoning-kas-schrijven beheer-import-vervangen-kas-schrijven beheer-export-jaar-schrijven beheer-export-jaar-lezen beheer-export-kwartaal-schrijven beheer-export-kwartaal-lezen
# klanten (K1); de schermen met een * in de brief ook op 390 × 664:
python3 scripts/schermafdrukken.py beheer-facturen-schrijven beheer-facturen-lezen beheer-klanten-schrijven beheer-klanten-lezen beheer-klanten-leeg-schrijven beheer-klanten-leeg-lezen beheer-klanten-zoek-geen-schrijven beheer-klanten-zoek-geen-lezen beheer-klant-geen-factuur-schrijven beheer-klant-geen-factuur-lezen beheer-klant-concept-schrijven beheer-klant-concept-lezen beheer-klant-definitief-schrijven beheer-klant-definitief-lezen beheer-klant-verzendadres-schrijven beheer-klant-verzendadres-lezen beheer-klant-nieuw-schrijven beheer-klant-fout-schrijven beheer-klant-gewijzigd-409-schrijven beheer-klant-verwijderen-schrijven
```

De verzonnen testgegevens staan in `scripts/beheer-testopslag.mjs`: negen testklanten op `voorbeeld.test` (K1: zonder factuur, alleen een concept, met een definitieve factuur, met een apart verzendadres (met en zonder factuur), zonder adres, met een kleine letter vooraan en met een e-mailadres van 54 tekens en een lange plaatsnaam), testinstellingen (IBAN `NL00TEST0000000000`, btw-id `NL000000000B00`, tenaamstelling "Test Tenaamstelling"), één concept en twee definitieve facturen (één betaald, één deels betaald met 9 % en korting). Boekjaren (S2): het lopende jaar (open, met verzonnen boekingen in januari, maart en juni), het jaar ervoor (afgesloten, twee boekingen) en het jaar erna (open en leeg). De beginsaldi lopen door (S7), per rekening (S3b): het jaar ervoor heeft geen kasboekingen en beginsaldo kas € 20,00; het lopende jaar begint met bank € 253,00 en kas € 20,00 en heeft in maart een kasontvangst (€ 50,00) en een kasuitgave (€ 12,50); "Nieuw boekjaar" stelt daarom in de testmodus bank € 333,10 en kas € 57,50 voor. Met `x-testopslag: leeg` zijn er ook geen boekjaren. Met `x-testopslag: afwijkend` (S3, S3b) klopt het lopende jaar niet: het beginsaldo bank is € 250,00 (wijkt af van € 253,00), het beginsaldo kas € 15,00 (wijkt af van € 20,00), in maart staat de verzonnen boeking "Testverkoop dubbel geteld" waarvan de verdeling over de rubrieken niet optelt en in juni "Testretour stof", een ontvangst op 4200 (rubriek aan de andere kant). Voor de btw (S4) heeft het lopende jaar een 1e kwartaal "Te betalen" (€ 11,46), een 2e kwartaal "Terug te vragen" (€ 4,25) en daarna geen boekingen; het jaar ervoor drie kwartalen met € 0,00 en een 4e kwartaal "Te betalen" (€ 9,20). Welk kwartaal loopt of nog niet begonnen is, hangt van de datum af: de e2e-tests en de schermafdrukken zetten de klok van de browser daarvoor op 15 mei van het lopende jaar.

Tests: `tests/beheer-*.test.js` (JWT met een zelf gemaakt sleutelpaar, de echte Worker, migraties, testmodus nooit in `src/`, facturen), `tests/e2e/beheer.spec.js`, `tests/e2e/beheer-factuur.spec.js`, `tests/e2e/beheer-boekingen.spec.js`, `tests/e2e/beheer-boekjaar.spec.js` (S7), `tests/e2e/beheer-overzicht.spec.js` (S3), `tests/e2e/beheer-btw.spec.js` (S4), `tests/e2e/beheer-import.spec.js` (S5), `tests/e2e/beheer-export.spec.js` (S6), `tests/beheer-klanten.test.js` en `tests/e2e/beheer-klanten.spec.js` (K1), `tests/beheer-kas.test.js` (S3b: migratie 0003 op node:sqlite met 0001–0003, ook met de SQL van vóór S3b; `KANTEN` tegen de import- en exportkolommen; saldi en controle per rekening; 422 voor de andere kant) en `tests/e2e/beheer-toegankelijkheid.spec.js` (axe). De export (S6) heeft daarnaast `tests/beheer-export.test.js` (round-trip met de import, de XML van de tabbladen, opmaak, OB Aangifte en Q-tabs, en de herberekening in LibreOffice; zonder `soffice` staat die als overgeslagen in het validatierapport, in Gate 1 is hij verplicht). De import (S5) heeft daarnaast `tests/beheer-import.test.js` met de verzonnen fixture `tests/fixtures/administratie-voorbeeld.xlsx` (gemaakt met `node scripts/maak-fixture.mjs`) en de met de hand berekende uitkomst `tests/fixtures/administratie-voorbeeld.json`. De rooktest (`scripts/rooktest.sh`) controleert live dat `/beheer` en `/api/beheer/boekingen` zonder inlog nooit 200 geven.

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
| `POST /api/beheer/klanten/import`, `GET /api/beheer/klanten/eigen-adressen` | K2: contacten uit Wix (alleen `schrijven`), zie "Contacten importeren uit Wix" |
| `GET · POST /api/beheer/klanten`, `GET · PUT · DELETE /api/beheer/klanten/<id>` | klanten; `GET …/<id>` geeft ook de facturen van de klant en `verwijderen` (`mag`, `concept` of `definitief`); PUT met `versie` (anders **409**); DELETE alleen zonder enige factuur (anders **409** met `reden`) |
| `GET · PUT /api/beheer/instellingen` | bedrijf, btw-id, IBAN, tenaamstelling, betaaltermijn |
| `GET /api/beheer/snelinvullen` | formaten, thema's en maten uit `src/formulier.js` |
| `GET /beheer/print/<id>` | printweergave (HTML, A4) |
| `GET /beheer/print/<id>/pagina.css` | paginavoet vanaf pagina 2 (alleen bij afdrukken) |

Zonder `BEHEER_DB` geven al deze routes **503** "Opslag nog niet ingesteld" en toont het scherm "De facturen zijn nog niet beschikbaar: de opslag is nog niet ingesteld."

## Klanten (brief 2026-12-30-beheer-klanten, K1)

Klanten heeft een eigen tab **Klanten**, direct na Facturen (besluit Carst 30 dec.; eerst was het een subscherm van Facturen). De tabs zijn nu Facturen · Klanten · Boekingen · Overzicht · Export, op elke breedte op één regel (16 px, ≥ 44 px; tot 760 px loopt de tabrij in de zijmarge). De tab Klanten is actief op `#klanten`, `#klant/nieuw`, `#klant/<id>` en `#klanten/import`; Terug en Vernieuwen werken. De klantenlijst begint met de kop; klantscherm en import beginnen met "← Klanten". Meldingen van de klantschermen staan in `#klant-status`.

- **Lijst** (`#klanten`): naam, plaats en e-mail (of telefoon zonder e-mail), op naam zonder verschil tussen hoofd- en kleine letters; op de telefoon kaarten, vanaf 761 px een tabel. Het zoekveld filtert terwijl je typt op naam, e-mail, plaats, postcode en telefoon (hoofdletters en spaties tellen niet). Boven de lijst het aantal ("9 klanten", tijdens zoeken "1 van 9 klanten").
- **Klant** (`#klant/<id>`, `#klant/nieuw`): voor `schrijven` direct het klantformulier. Dat is **hetzelfde formulier** als bij "Nieuwe klant" en "Wijzig" in het factuurscherm (`public/beheer/klantformulier.js`). Na opslaan "Klant opgeslagen." Heeft iemand de klant intussen gewijzigd, dan komt er "Deze klant is intussen gewijzigd. Je wijzigingen zijn niet opgeslagen." met **Nieuwste gegevens laden**; je invoer blijft staan.
- **Facturen van de klant:** nummer of "Concept", datum, status en totaal, met een link naar de factuur. Staat er op een definitieve factuur een andere naam (de vaste kopie), dan staat die erbij ("Op de factuur: …"). Een definitieve factuur en zijn printweergave houden altijd de gegevens van het moment van definitief maken; een concept toont de nieuwe gegevens.
- **Verwijderen** kan alleen als er geen enkele factuur aan de klant hangt (ook geen concept), na bevestiging. Staat de klant op een concept: "Haal eerst het concept weg; daarna kun je de klant verwijderen." Staat hij op een definitieve factuur: hij blijft bewaard (bewaarplicht 7 jaar). Er is dan geen knop. De Worker controleert dit in dezelfde DELETE (`NOT EXISTS`), zodat een factuur die tegelijk wordt gemaakt de klant nooit verweesd achterlaat.
- **Rol `lezen`** ziet de lijst, het zoeken en de gegevens van een klant (met de facturen), maar geen knoppen of velden; `#klant/nieuw` gaat naar de lijst.
- Zonder `BEHEER_DB`: "De klanten zijn nog niet beschikbaar: de opslag is nog niet ingesteld."

Er is geen nieuwe migratie: de tabel `klanten` uit `0002_facturen.sql` heeft de kolom `versie` al.

## Contacten importeren uit Wix (brief 2026-12-30-beheer-klanten, K2)

Alleen voor rol `schrijven`: onderaan de klantenlijst en in de lege lijst **Contacten importeren uit Wix**, adres `#klanten/import` (tab Klanten blijft actief; rol `lezen` gaat naar `#klanten`).

1. **Kiezen:** de contactenexport van Wix (`.csv`, hooguit 1 MB, hooguit 500 contacten). De browser leest het bestand zelf (`File.text()`, `public/beheer/klanten-import-lezen.js`); het bestand gaat nergens heen en wordt niet bewaard (geen `localStorage`, `sessionStorage`, D1 of logs). Na het lezen is het bestandsveld leeg.
2. **Herkennen:** kolommen op de naam van de kop (hoofdletters, spaties en het soort streepje tellen niet), UTF-8 met of zonder BOM, komma of puntkomma, aanhalingstekens met komma's, `""` en regeleinden, CRLF en LF. Ontbreken Voornaam, Achternaam of E-mail 1, dan "Dit lijkt geen contactenexport van Wix" met de ontbrekende kolommen; er wordt niets getoond of opgeslagen.
3. **Overzetten:** naam = voornaam + achternaam (leeg: het e-mailadres); telefoon zonder de apostrof vooraan en alleen cijfers, `+`, spatie, `-` en haakjes; het eerste BILLING-adres met straat is het factuuradres, het eerste SHIPPING-adres het verzendadres (alleen SHIPPING: dat is het factuuradres; gelijk aan het factuuradres: geen apart verzendadres); een adres zonder straat (zoals Adres 3, dat geen kolommen straat en stad heeft) en verdere adressen staan als melding bij het contact. Een postcode vooraan in het plaatsveld gaat eruit (als het postcodeveld leeg is of dezelfde postcode heeft); postcodes worden `1234 AB`; land leeg, `NL` of `Nederland` wordt `Nederland`. Elke waarde wordt ingekort tot de grens van het klantformulier, met een melding. Provincie, Labels, datums, abonnementen, Bron en Taal worden niet opgeslagen.
4. **Voorvertoning:** per contact een kaart in de volgorde van het bestand, met vinkje, naam, e-mail, telefoon, adres, verzendadres (als anders), bron en meldingen. **Staat uit** (leeg vakje, gestippeld label; je kunt het zelf aanzetten): eigen adres, testcontact van Wix (voorbeelddomein `mijnwebsite.com`), geen naam, bron Websiteleden of Formulierinzending (V7). **Niet te kiezen** (geen vakje, grijsblauwe kaart): geen naam en geen e-mail, of een e-mailadres dat al bij je klanten of hoger in het bestand staat. Bestaande klanten worden nooit bijgewerkt. Onderaan de vaste balk met "x van y kiesbare gekozen" en **Opslaan**; op desktop in dezelfde kolom van 720 px als de kaarten.
5. **Opslaan:** alleen de gekozen, opgeschoonde klanten gaan als JSON naar `POST /api/beheer/klanten/import`. De Worker controleert elke klant met `controleerKlant` (≤ 500, body ≤ 1 MB, rol en Origin); één fout = **422** met de fout per contact en er is niets opgeslagen (het scherm noemt het contact en het veld). Anders alles in één D1-batch; een klant met e-mail komt er alleen in als er nog geen klant met dat adres is (`NOT EXISTS`, hoofdletters tellen niet), dus ook twee imports tegelijk maken geen dubbelen. Daarna de klantenlijst met "x klanten toegevoegd." (en hoeveel er al waren).

**Eigen adressen** (V5) komen van `GET /api/beheer/klanten/eigen-adressen` (alleen `schrijven`): het mailadres van LUX mini (`ONTVANGER` uit `wrangler.jsonc`), het e-mailadres uit Instellingen en alle adressen uit het secret `BEHEER_ROLLEN`. Er staat geen persoonlijk adres in de code. Gebruikt Carien of Carst in Wix een ander adres dan voor de inlog, dan vinkt Carien dat contact in de voorvertoning zelf uit.

**Het echte bestand** (LET OP 2 in de brief): Carien of Carst kiest het alleen in het beheerscherm, de eerste keer alleen om de voorvertoning te bekijken. Het komt nooit in de repository, in een issue of pull request, of in de chat. Klopt de indeling niet, dan geeft Carst alleen door wat het scherm laat zien, zonder namen of adressen. `.gitignore` negeert elk `*.csv`, behalve de VERZONNEN fixture `tests/fixtures/wix-contacten-voorbeeld.csv` (met de met de hand opgestelde uitkomst in `wix-contacten-voorbeeld.json`).

Tests: `tests/beheer-klanten-import.test.js` (lezen, overzetten, de fixture, opslaan op node:sqlite en de geheugenopslag, ook twee imports tegelijk, rollen, logs), `tests/e2e/beheer-klanten-import.spec.js` en de axe-stappen in `tests/e2e/beheer-toegankelijkheid.spec.js`. Schermafdrukken: `beheer-klanten-import-schrijven`, `beheer-klanten-import-voorvertoning-schrijven`, `beheer-klanten-import-geen-wix-schrijven`, `beheer-klanten-import-fout-schrijven` en `beheer-klanten-na-import-schrijven`.

## Boekingen (S2, issue #45)

In de tab **Boekingen** houdt Carien haar inkomsten en uitgaven bij, per boekjaar. Bij elke maand staan het beginsaldo en, onder de boekingen, Bij, Af en het eindsaldo (S3, hieronder). De btw per kwartaal staat onder Overzicht (S4, hieronder); importeren staat onder Overzicht (S5, hieronder); exporteren staat in de tab Exporteren (S6, hieronder). Een boekjaar beginnen, afsluiten en heropenen staat onder **Overzicht** (S7, hieronder).

> **Let op:** zonder boekjaar toont de tab "Er is nog geen boekjaar. Zodra er een boekjaar is, kun je hier je boekingen invoeren." met de link **Begin een boekjaar onder Overzicht** (bij de accountant: "…zie je hier de boekingen.", zonder link).

**Zo voer je een boeking in**
1. Tab **Boekingen** → kies bovenaan het **Boekjaar** (standaard het lopende jaar; nieuwste bovenaan, een afgesloten jaar staat er als "2026 (afgesloten)"). Het gekozen jaar staat in het adres (`#boekingen/2027`) en blijft na herladen staan.
2. **+ Nieuwe boeking**: kies **Ontvangen** of **Uitgegeven**, vul het **bedrag** in (komma of punt, zonder minteken; na het veld staat er netjes € 12,50), de **datum** (staat op vandaag), de **omschrijving** en de **rubriek**. De btw-code volgt uit de rubriek ("Btw-code 2 · voorbelasting 21%"); met **Wijzig** kies je een andere code zonder de rubriek te veranderen. Kies **Bank** of **Kas**; het dagafschrift-nr staat onder **Meer**.
3. **Opslaan** (onderaan, altijd in beeld): binnen een seconde staat er "Opgeslagen" en verschijnt **Nog een boeking**. Een nieuwe boeking begint met de rubriek en bank/kas van de vorige (onthouden op dit apparaat; alleen de codes).
4. **Wijzigen:** tik op een boeking in de lijst. Heeft iemand anders hem intussen gewijzigd, dan zegt het scherm dat en blijft je invoer staan.
5. **Verwijderen:** onderaan het wijzigscherm, **Verwijder boeking**; het venster noemt omschrijving, datum en bedrag.

In release 1 heeft een boeking **één rubriek**; de opslag (tabel `verdeling`) laat later meer rubrieken toe zonder nieuwe migratie. Bedragen staan als gehele centen. De standaard btw-code per rubriek is het voorstel uit V9 (Verkopen 1, Inkopen 2, Bedrijfsbenodigdheden, Kantoorkosten, Communicatie, Representatie en Overige 2, de rest 0); Carien of de accountant bevestigt die nog.

**Rollen:** de accountant (`lezen`) ziet dezelfde lijst, zonder "+ Nieuwe boeking" en zonder links om te wijzigen. In een **afgesloten boekjaar** staat bovenaan "Boekjaar 2026 is afgesloten. Je kunt het bekijken en exporteren." en kan niemand iets toevoegen, wijzigen of verwijderen (de Worker geeft 403).

**Routes** (allemaal achter de inlog- en rolcontrole van `behandelBeheer`):

| Route | Wat |
|---|---|
| `GET /api/beheer/boekjaren` | boekjaren, nieuwste eerst (al sinds S1) |
| `GET /api/beheer/rubrieken` | rubrieken met de standaard btw-code en de uitleg van de codes 0, 1 en 2 |
| `GET /api/beheer/boekingen?jaar=<jaar>` | boekingen van een boekjaar, nieuwste eerst, met `afgesloten`; onbekend jaar 404 |
| `POST /api/beheer/boekingen` | nieuwe boeking (`jaar`, `richting`, `bedrag`, `datum`, `omschrijving`, `rubriek`, `btw_code`, `rekening`, `dagafschrift_nr`); boeking en verdeling in één D1-batch |
| `GET · PUT /api/beheer/boekingen/<id>` | bekijken; wijzigen met `versie` (verouderd: **409**) |
| `DELETE /api/beheer/boekingen/<id>?versie=<n>` | verwijderen; `versie` verplicht (ontbreekt: **422**, verouderd: **409**) |

Ongeldige invoer geeft **422** met een melding per veld; een afgesloten boekjaar **403**; zonder `BEHEER_DB` **503** "Opslag nog niet ingesteld". **Migratie:** S2 heeft geen nieuwe migratie nodig (de tabellen staan in `0001_beheer.sql`).

## Nieuw boekjaar, afsluiten en heropenen (S7, issue #50)

Onder **Overzicht** staat onderaan het blok **Boekjaren** (alleen voor `schrijven`). Daarboven staan de Controle, de Btw per kwartaal (S4) en de Saldi per maand (S3).

**Het eerste boekjaar** (live is er nog geen): Overzicht → **+ Nieuw boekjaar**. Vul het **jaar** in (staat op het lopende jaar), het **beginsaldo bank op 1 januari** (je zakelijke rekening; rood staan mag, met een minteken: `-50,00`), het **beginsaldo kas op 1 januari** (het contante geld; staat vooraf op € 0,00) en het **rekeningnummer (IBAN)**, vooraf ingevuld uit Instellingen voor facturen als dat er is. **Begin boekjaar 2027** maakt het jaar; daarna staat tab Boekingen open op dat jaar en kun je meteen boeken.

**Een volgend jaar** (in januari): Overzicht → **+ Nieuw boekjaar**. Het scherm toont het nieuwe en het vorige jaar (altijd het jaar na het nieuwste), het **beginsaldo bank** = het eindsaldo bank van december van het vorige jaar en het **beginsaldo kas** = het eindsaldo kas van december (per rekening beginsaldo + ontvangsten − uitgaven; beide aan te passen, een afwijking geeft alleen een melding) en het overgenomen **IBAN**. Met **Begin boekjaar 2028** wordt het nieuwe jaar gemaakt en het vorige jaar **afgesloten**, in één keer (alles of niets).

**Afsluiten en heropenen:** onder Overzicht, voor het gekozen boekjaar: **Sluit 2027 af** of **Heropen 2027**, altijd met een bevestiging. Een afgesloten jaar kun je bekijken en exporteren, maar niet wijzigen (de Worker geeft 403). Heropenen kan alleen met rol `schrijven` (Carien en Carst, besluit V5), niet door de accountant.

| Route | Wat |
|---|---|
| `GET /api/beheer/boekjaren` | boekjaren, nieuwste eerst (`jaar`, `afgesloten`) |
| `GET /api/beheer/boekjaren/voorstel` | wat "Nieuw boekjaar" vooraf invult: `eerste` (lopend jaar, IBAN uit de instellingen, `beginsaldo_kas_cent` 0) of `volgend` (jaar na het nieuwste, `beginsaldo_cent` = eindsaldo bank en `beginsaldo_kas_cent` = eindsaldo kas van december, IBAN van het vorige jaar) |
| `GET /api/beheer/boekjaren/<jaar>` | één boekjaar met `iban`, `beginsaldo_cent` (bank), `beginsaldo_kas_cent`, `aantal_boekingen`, `eindsaldo_cent` (bank) en `eindsaldo_kas_cent` |
| `POST /api/beheer/boekjaren` | nieuw boekjaar (`jaar`, `beginsaldo` (bank), `beginsaldo_kas`, `iban`; zonder het veld `beginsaldo_kas` wordt dat 0, een leeg of ongeldig veld geeft een melding); sluit het vorige af in dezelfde D1-batch; bestaat het jaar al: **409**; niet het jaar na het nieuwste of ongeldig: **422** met een melding per veld |
| `POST /api/beheer/boekjaren/<jaar>/afsluiten` · `/heropenen` | afsluiten of heropenen; onbekend jaar **404** |

Rol `lezen` krijgt **403** op alle POST-routes. De eindsaldi van december komen uit `src/beheer/saldi.js`, de gedeelde rekenmodule die S3 hergebruikt. **Migratie:** S7 had geen nieuwe migratie nodig (de kolommen `iban`, `beginsaldo_cent` en `afgesloten` staan in `0001_beheer.sql`); het beginsaldo kas (`beginsaldo_kas_cent`) komt sinds S3b uit `0003_kas.sql`.

## Saldi per maand en controle (S3, issue #46)

**Tab Overzicht** toont bovenaan de **Controle** en daaronder de **Saldi per maand**, sinds S3b per rekening: onder "Bank" en onder "Kas" elk een eigen tabel (januari → december; Maand · Beginsaldo · Bij · Af · Eindsaldo en "Heel 2027"; op de telefoon een kaart per maand, een maand zonder boekingen op die rekening één regel "Februari · geen bankboekingen"). Gerekend zoals de Excel, per rekening: de bank begint in januari met het **beginsaldo bank**, de kas met het **beginsaldo kas**; elke volgende maand begint met het eindsaldo van de maand ervoor; bij = de ontvangsten van die rekening, af = de uitgaven; eindsaldo = begin + bij − af. Een bankboeking verandert de kas nooit en andersom; er is nergens één saldo van bank en kas samen. Het banksaldo is zo per maand gelijk aan C10 van de Excel en aan het bankafschrift. Heeft het jaar geen kasboekingen, dan staat onder "Kas" alleen "Geen kasboekingen in 2027. Saldo kas het hele jaar: € …". Te zien zijn: van een voorbij jaar alle twaalf maanden, van het lopende jaar januari t/m de huidige maand (of later als er al boekingen zijn), nooit lege toekomstige maanden. Een jaar zonder boekingen toont alleen "Nog geen boekingen in 2027." en beide beginsaldi. **Tab Boekingen** toont dezelfde maanden met dezelfde bedragen: boven elke maand "Beginsaldo bank 1 maart" (en in een jaar met kasboekingen "Beginsaldo kas 1 maart"), eronder per rekening Bij, Af en het eindsaldo (computer: "Totaal bank"/"Totaal kas" onder de tabel); een lege maand "Geen boekingen in maart." met "Saldo bank € …" (en "Saldo kas € …").

**Controle:** "Alles klopt in 2027. Vergelijk het eindsaldo bank met je bankafschrift." (in een jaar met kasboekingen: "… en tel je kas na.") betekent dat de administratie in zichzelf klopt (niet dat het saldo gelijk is aan de bank). Klopt iets niet, dan staat er per maand wat er mis is, met een link naar die maand in Boekingen (`#boekingen/2027/03`; de afwijkende boeking heeft het label "Verdeling klopt niet" of "Rubriek past niet bij ontvangen/uitgegeven"). De controle toetst: (a) boekingen waarvan de verdeling over de rubrieken niet optelt tot het bedrag (kan door oude of geïmporteerde gegevens, S5), (b) per rekening of het beginsaldo bank en het beginsaldo kas van januari gelijk zijn aan het eindsaldo bank en kas van december van het vorige jaar (bestaat dat jaar; elk een eigen regel die "bank" of "kas" noemt; vangt ook een heropend en daarna gewijzigd vorig jaar op) en (c, S3b) boekingen met een rubriek aan de andere kant (zie hieronder). Volgorde per maand: beginsaldo bank, beginsaldo kas, verdeling, andere kant.

**Rubriek aan de goede kant (S3b).** Elke rubriek hoort bij ontvangen, bij uitgegeven of bij beide, zoals de kolommen van de Excel: **510** (privé) en **1500** (omzetbelasting) bij beide; **1300** (verkopen) alleen bij ontvangen; **1400** (inkopen) en **4000–4800** (kosten) alleen bij uitgegeven. De tabel `KANTEN` staat op één plek (`public/beheer/rubriek-kanten.js`) en wordt gebruikt door de Worker (validatie, Controle, `GET /api/beheer/rubrieken` met `kanten`), het invulscherm, en (via een test) de import- en exportkolommen. In het invulscherm is de rubriekkeuze uitgeschakeld tot je Ontvangen of Uitgegeven kiest; daarna staan alleen de passende rubrieken erin. Wissel je van kant en past de rubriek niet meer, dan is hij weer leeg, met een regel die dat zegt. De Worker weigert een rubriek aan de andere kant met **422** bij het veld rubriek ("Rubriek 1300 Verkopen hoort niet bij uitgegeven. …"). Een oude boeking aan de andere kant (van vóór S3b) draagt in Boekingen een label; wie hem opent, kiest eerst een passende rubriek (of de andere kant) voordat Opslaan lukt. Een terugbetaling van een inkoop of kosten kan daardoor niet meer als ontvangst op een kostenrubriek (besluit hoofdsessie 30 dec., V2).

| Route | Wat |
|---|---|
| `GET /api/beheer/overzicht?jaar=<jaar>` | `beginsaldo_cent` (bank), `beginsaldo_kas_cent` en `overzicht`: twaalf maanden (`aantal`, `afwijkend`, `andere_kant`, en per rekening `bank`/`kas` met `begin_cent`, `bij_cent`, `af_cent`, `eind_cent`, `aantal`), `totaal` (`bank`, `kas`), `kas_in_gebruik`, `laatste_maand` en `controle` (`klopt`, `punten` met `soort` `beginsaldo` (met `rekening`), `verdeling` of `andere-kant` en de tekst); ook voor rol `lezen`; onbekend jaar **404** |
| `GET /api/beheer/boekingen?jaar=<jaar>` | zoals S2, nu met hetzelfde `overzicht` erbij |

Al het rekenwerk staat in `public/beheer/saldi-basis.js` (per rekening: `rekeningSaldi`, `rekeningEindsaldo`, `eindsaldi`), doorgezet door `src/beheer/saldi.js` (`jaarOverzicht` met de controle); dezelfde module gebruiken S7, de import (S5) en de export (S6); het scherm rekent niet zelf. **Migratie:** S3 had geen nieuwe migratie nodig; S3b heeft `0003_kas.sql` (zie Voorwaarden, stap 2).

## Btw per kwartaal (S4, issue #47)

**Tab Overzicht** toont tussen de Controle en de Saldi per maand het blok **Btw per kwartaal**, met de regel "Zoals in de Excel (tab OB Aangifte). Facturen tellen hier nog niet mee." Per kwartaal en voor heel het jaar, in de volgorde van de aangifte: **1a omzet**, **1a btw**, **5b voorbelasting** en het saldo: "Te betalen € …", "Terug te vragen € …" of "€ 0,00 · niets te betalen of terug te vragen". Op de computer een tabel (kolommen 1e–4e kwartaal en "Heel 2027"), op de telefoon een kaart per kwartaal. Het kwartaal van vandaag heeft "(loopt nog)"; een kwartaal dat nog niet begonnen is toont "–" (telefoon: "Dit kwartaal is nog niet begonnen."), nooit € 0,00. De accountant ziet hetzelfde blok. Een jaar zonder boekingen toont geen btw-blok.

Gerekend precies zoals de Excel (ook met de verschillen uit V10, tot Carst of de accountant anders besluit):

- af te dragen per boeking (kolom I) = bank-ontvangst / 121 × 21 bij btw-code 1; voorbelasting (kolom J) = bank-uitgave / 121 × 21 bij btw-code 2. **Kas telt niet mee** voor I en J.
- **1a omzet** = alle bedragen op rubriek Verkopen 1300 bij een ontvangst (bank én kas, ongeacht de btw-code; kolom M) / 1,21; **1a btw** = omzet × 0,21; **5b voorbelasting** = som van J; saldo = btw − voorbelasting. Een uitgave op rubriek 1300 telt niet mee (in de Excel staat M aan de ontvangstkant).
- Geen tussentijdse afronding (R12): alles wordt exact gerekend in 1/121 cent; pas bij de weergave wordt elk getal één keer afgerond. Daardoor kan het saldo een cent verschillen van "afgeronde btw − afgeronde voorbelasting", en het jaar van de som van de afgeronde kwartalen; Excel doet hetzelfde.

| Route | Wat |
|---|---|
| `GET /api/beheer/overzicht?jaar=<jaar>` | zoals S3, nu met `btw`: `maanden` (12), `kwartalen` (4, met `van`/`tot` en `aantal`) en `jaar`, elk met `omzet_cent`, `btw_cent`, `voorbelasting_cent`, `saldo_cent` (afgerond) en de exacte tellers `omzet_121`, `btw_121`, `voorbelasting_121`, `saldo_121` (in 1/121 cent; voor de export S6), plus `verkopen_cent` (som kolom M) en `af_te_dragen_121`/`_cent` (som kolom I, ter informatie) |

Het rekenwerk staat in `src/beheer/btw.js` (`btwRegel`, `aangifte`, `btwOverzicht`), dezelfde module die de export (S6) gaat gebruiken; welk kwartaal loopt of nog niet begonnen is, bepaalt het scherm (`kwartaalStand` in `public/beheer/reken.js`, op dezelfde maanden als de saldi). **Migratie:** S4 heeft geen nieuwe migratie nodig.

## Boekjaar importeren uit de Excel (S5, issue #48)

> **LET OP:** de import is gebouwd en getest met een verzonnen fixture op de indeling van de echte Excel (bevestigd 30 dec. met het bestand van 2026, buiten de repo: 104 boekingen, alle eindsaldi gelijk aan C10). Bekijk bij de eerste keer toch eerst alleen de **voorvertoning**. Klopt er iets niet, geef dan door wat het scherm laat zien, **zonder bedragen of omschrijvingen**. Het bestand komt nooit in de repository of in de chat. Het scherm toont de LET OP tot de eenmalige test in het Verloop van de brief staat; weghalen is een eigen kleine wijziging.

Onder **Overzicht** → "Boekjaren" staat voor rol `schrijven` de knop **Importeer uit Excel** (`#import`); in de lege staat (nog geen boekjaar) de link "Of importeer een boekjaar uit je Excel". Rol `lezen` ziet geen knop of uploadveld en krijgt op de route 403.

1. **Bestand kiezen:** alleen een `.xlsx` (zip-handtekening, niet alleen de naam), hooguit 5 MB. **De browser leest het bestand zelf** (`public/beheer/import-lezen.js`, met `zip.js` en `xlsx.js`); het bestand verlaat de browser niet en wordt nergens bewaard.
2. **Voorvertoning:** per maand het aantal boekingen, het eindsaldo dat de app berekent en de opgeslagen waarde van C10, met "Klopt" of "Wijkt af", plus het aantal boekingen per btw-code met de uitleg van Boekingen ("geen btw: 9 · af te dragen 21%: 7 · …"). Staan er opmerkingen, dan zegt "Alles klopt" bij hoeveel maanden. Een maand klopt als het eindsaldo gelijk is aan C10 en er geen verdelingsmelding is. C10 is in de Excel het **banksaldo** (C8 + E8 − E10), net als het banksaldo van de app; de voorvertoning vergelijkt daarom met het banksaldo en zet bij kasboekingen één zin boven "Per maand": de kasboekingen komen in de kas, apart van de bank; bij een nieuw jaar wordt het beginsaldo kas € 0,00 (de Excel heeft er geen), bij vervangen blijft het bestaande beginsaldo kas staan. Elke rij met iets bijzonders staat bij zijn maand ("Maart, rij 23: …"):
   - niet opgeslagen: geen of meer dan één bedrag in D–G, een negatief bedrag, een bedrag (ook in een rubriekkolom) boven € 1.000.000,00, geen omschrijving, btw-code in H niet 0/1/2;
   - wel opgeslagen, maand wijkt af: de verdeling telt niet op, een bedrag in een rubriekkolom aan de andere kant;
   - wel opgeslagen, alleen ter info (de melding begint met "Ter info: "): tekst in een bedrag- of rubriekkolom (de cel telt als leeg), een onleesbare datum of een datum buiten het jaar (opgeslagen op de 1e van de maand van het tabblad; de status na importeren noemt hoeveel boekingen en in welke maanden je de datum moet aanpassen), een datum in een andere maand, en "de btw in je Excel (kolom I/J) wijkt af van wat de app berekent" (de som van I/J in de somrij tegen de app).
   Bij een maand die afwijkt pas importeren met het vinkje.
3. **Wat er gebeurt:** een jaar dat nog niet bestaat wordt aangemaakt met het jaar (D1), rekeningnummer (E6) en beginsaldo bank (C8 van januari) uit het bestand en beginsaldo kas € 0,00, ook als het ouder is dan het nieuwste jaar; een leeg jaar wordt gevuld; een jaar met boekingen wordt alleen na "Alle boekingen van <jaar> vervangen?" vervangen. Bij een bestaand jaar komen ook rekeningnummer en beginsaldo bank uit het bestand (bevestigd door de hoofdsessie, 30 dec.; het scherm noemt een ander beginsaldo); het beginsaldo kas blijft staan (S3b, V5). `POST /api/beheer/import` heeft geen kasveld: de Worker bepaalt het beginsaldo kas zelf. Een afgesloten jaar: wel de voorvertoning, geen importknop. Een geïmporteerd jaar wordt niet automatisch afgesloten.
4. **Andere indeling:** ontbreekt een maandtabblad, of ontbreken D1, rij 17 of de somrij, dan toont het scherm per tabblad wat er niet klopt (tabblad, cel of rij, nooit een bedrag of omschrijving) en wordt er niets opgeslagen.

Indeling van de echte Excel (V15, bevestigd 30 dec.): tabbladen `Jan` … `Dec` (ook voluit of met een jaartal); `OB Aangifte` en `Q1`–`Q4 Belastingdienst` worden overgeslagen. D1 jaar (Feb–Dec een formule met opgeslagen waarde), E6 rekeningnummer (met spaties), C8 beginsaldo (januari), C10 eindsaldo; rij 14 groepen, rij 15 codes, rij 16 namen; boekingen vanaf rij 17 tot de somrij (de eerste rij met `=SUM(` in D); A datum (datumgetal of dd-mm-jjjj), B dagafschrift-nr, C omschrijving, D/E bank ontvangen/uitgegeven, F/G kas, H btw-code (leeg = 0); K/L 510 storting/opname, M 1300, O 1400, Q/R 1500 ontvangen/betaald, S–AA 4000–4800. De formules in I, J en AB–AD worden niet gebruikt, behalve de opgeslagen sommen van I en J in de somrij voor de btw-controle.

| Route | Wat |
|---|---|
| `POST /api/beheer/import` | JSON `{ jaar, iban, beginsaldo_cent, boekingen: [{ datum, omschrijving, dagafschrift_nr, rekening, richting, bedrag_cent, btw_code, verdeling: [{ rubriekcode, bedrag_cent }] }], verwacht: 'nieuw' \| 'leeg' \| 'vervang-<n>', akkoord }`; de Worker controleert elke boeking opnieuw met de validatie van S2 (meerdere rubrieken en een verdeling die niet optelt mogen hier) en slaat alles of niets op in één D1-batch (boekjaar aanmaken of bijwerken, oude boekingen weg, nieuwe met verdeling erin); **201** `{ jaar, aantal, vervangen }` |

Ongeldige gegevens of meer dan 5000 boekingen: **422** "De gegevens uit het bestand kloppen niet. …"; een verdeling die niet optelt zonder `akkoord: true`: **422**; body groter dan 2 MB: **413**; geen JSON: **415**; afgesloten jaar: **403**; de toestand is veranderd sinds de voorvertoning (`verwacht` klopt niet): **409**, er is niets opgeslagen. Code: browser `public/beheer/zip.js` (zip lezen met `DecompressionStream`, max. 8 MB per bestand en 16 MB samen), `public/beheer/xlsx.js` (lineair lezen), `public/beheer/import-lezen.js` (indeling en controle), `public/beheer/saldi-basis.js` (de saldi, gedeeld met `src/beheer/saldi.js`), het scherm `public/beheer/import.js`; Worker `src/beheer/import-api.js` en `importeerBoekjaar` in `src/beheer/opslag.js`. **Migratie:** S5 had geen nieuwe migratie nodig.

## Exporteren naar Excel (S6, issue #49)

> **LET OP (V16):** de accountant bevestigt nog of deze export volstaat (eigen opmaak, eenvoudige Q-tabbladen zonder het formulier en de afbeeldingen). Tot dan is de export een hulpmiddel; de bevestiging komt in het Verloop van de brief. Bekijk ook één export uit de testmodus in Excel en LibreOffice (O56): geen herstelmelding, de kop blijft staan bij scrollen, geen `#####` bij grote bedragen.

In de tab **Export** (heette Exporteren; adres `#exporteren/<jaar>`, beide rollen, ook bij een afgesloten jaar) kies je het boekjaar (gedeeld met Boekingen en Overzicht) en de periode: heel jaar (standaard) of een kwartaal dat al begonnen is ("(loopt nog)" bij het lopende). Onder de keuze staan de bestandsnaam (`administratie_LUX-Mini_<jaar>.xlsx`, kwartaal `…_<jaar>_Q<n>.xlsx`) en het aantal boekingen. "Download Excel" maakt het bestand; daarna "Excel gedownload: <bestandsnaam>." of de melding "Het bestand kon niet worden gemaakt. Probeer het opnieuw.". Op de telefoon staan de knop en de samenvatting boven de hulpregels, zodat de knop op 390 × 844 zonder scrollen in beeld staat (O50).

**Waar het bestand gemaakt wordt.** De Worker levert alleen de boekingen (`GET /api/beheer/export?jaar=<jaar>` → `{ jaar, afgesloten, iban, beginsaldo_cent, beginsaldo_kas_cent, boekingen }`, zonder wie iets invoerde; `Cache-Control: no-store`); de **browser** bouwt de xlsx zelf (`public/beheer/export-xlsx.js`, eigen zip met `CompressionStream('deflate-raw')` en CRC32, geen bibliotheek) en biedt hem als download aan. Meting in Node: 104 boekingen 5–18 ms CPU, 5000 boekingen 100–190 ms; dat past niet in de 10 ms van het gratis plan. Er wordt niets bewaard of gelogd.

**Inhoud** (indeling van de echte Excel, V15): tabbladen `Jan` … `Dec`, `OB Aangifte` en `Q1`–`Q4 Belastingdienst` (een kwartaalexport alleen zijn eigen Q-tab en opent daarop; een jaarexport opent op `Jan`). Per maand C1 "Lux mini", D1 het jaar (Feb–Dec `=Jan!$D$1`), E4 de periode, E6 het rekeningnummer, C8 beginsaldo (Feb–Dec `=<vorige maand>!C10`), C10 `=C8+E8-E10` met E8/E10 de som van de bank (zoals de Excel: kas telt niet mee in het eindsaldo), de legenda, rij 14–16 letterlijk, de boekingen vanaf rij 17 op datum (I, J en AB–AD als formule per rij) en direct daaronder de somrij `=SUM(…)` in D–AD. OB Aangifte per maand H–S en per kwartaal W4–W7; Q-tabs 1a omzet, 1a btw, 5b voorbelasting en "Totaal te betalen/terug te vragen" als formules naar OB Aangifte. Bij elke formule staat ook de waarde die de app berekent (`btw-basis.js` voor de btw, `saldi-basis.js` voor het banksaldo), dus het bestand is direct leesbaar en direct weer te importeren; Excel en LibreOffice rekenen alles bij het openen opnieuw (`fullCalcOnLoad`). Een kwartaalexport heeft alleen de boekingen van dat kwartaal; C8 van de eerste maand is het banksaldo op de 1e, de andere maanden hebben in C3 "Niet in deze export (alleen het <n>e kwartaal)."

Het **kassaldo** staat niet in het bestand (de Excel heeft geen kassaldo; besluit hoofdsessie 30 dec., V6). Heeft de gekozen periode kasboekingen, dan toont het scherm Export de regel "Kassaldo aan het eind van deze periode: € …. Dat staat niet in het bestand, want je Excel heeft geen kassaldo." (S3b).

Een rubriek aan de "verkeerde" kant (bijv. een uitgave op Verkopen 1300; sinds S3b niet meer in te voeren, wel mogelijk in oude gegevens) heeft in de Excel geen kolom: die blijft leeg en de controlekolommen AB–AD tonen het verschil, zoals de Excel en de import dat ook doen.

Code: `public/beheer/export.js` (scherm), `public/beheer/export-xlsx.js` (werkmap en zip), `public/beheer/btw-basis.js` (de btw van S4, sinds S6 hier zodat de browser dezelfde code gebruikt; `src/beheer/btw.js` zet hem door), Worker `src/beheer/export-api.js`. **Migratie:** S6 had geen nieuwe migratie nodig.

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
   - **S3b (bank en kas apart, brief 2026-12-30-beheer-bank-kas): `migrations/0003_kas.sql` toepassen VÓÓR de merge naar `main`**, met dezelfde opdracht. De migratie voegt alleen de kolom `beginsaldo_kas_cent` (standaard 0) toe aan `boekjaren`; de code die nu live staat noemt die kolom niet en werkt er gewoon mee door. De nieuwe code leest de kolom wel: wordt er eerder gemerged, dan geven Overzicht, Boekingen en Nieuw boekjaar een fout tot de migratie is toegepast. Na de merge zet Workers Builds de code live. Bestaande boekjaren krijgen beginsaldo kas € 0,00; staan er live al kasboekingen, dan verandert daardoor het getoonde banksaldo (de kas telt niet meer mee). Agents passen geen migratie remote toe.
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
6. **Na S5 (LET OP, Voorwaarden 5 van de brief):** de indeling is op 30 dec. met de echte Excel van 2026 bevestigd (buiten de repo). Kijk live toch eerst naar de voorvertoning (Overzicht → Importeer uit Excel) voordat je opslaat; klopt er iets niet, geef dan door wat het scherm toont, zonder bedragen of omschrijvingen. Het bestand komt nooit in de repository of in de chat.
7. **Na S6 (LET OP, V16):** vraag de accountant of de export volstaat (eigen opmaak, eenvoudige Q-tabbladen). Open één export uit de testmodus in Excel en in LibreOffice en kijk of er geen herstelmelding komt, de kop blijft staan bij scrollen en grote bedragen geen `#####` geven (O56, criterium 8). Zet de uitkomst in het Verloop van de brief.
