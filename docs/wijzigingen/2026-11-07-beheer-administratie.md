# Beheer: administratie bijhouden (luxmini.nl/beheer)

- **Datum:** 2026-11-07 · **bijgewerkt:** 2026-12-29 (besluit Carst in de chat, 29 dec. 17:49: "werk alles maar uit", S2–S7 elk als eigen pull request; de Excel van Carien is voor de bouw niet meer beschikbaar, zie S5, S6 en V12)
- **Aangevraagd door:** Carst (wens en besluiten 7 nov., via vragen beantwoord; vervolg 29 dec.)
- **Branch:** `wijziging/beheer-administratie` (S1, live); deze bijwerking op `wijziging/beheer-boekingen`. Elke volgende story krijgt een eigen branch `wijziging/beheer-s<n>-<naam>` en een eigen pull request.
- **Issue(s):** S1 #44 (live), S2 #45, S3 #46, S4 #47, S5 #48, S6 #49, S7 #50. Elke pull request bevat `Closes #<nummer van die story>`.
- **Risico:** **hoog.** Raakt de Worker, de beveiliging (rollen, schrijfrechten) en financiële gegevens van LUX mini in een openbare repository, en S6 voegt LibreOffice toe aan `.github/workflows/controle.yml`. Wat de publieke site laat zien, verandert niet.

## Doel
Carien houdt haar inkomsten en uitgaven bij op haar telefoon, op luxmini.nl/beheer, in plaats van in een Excel per jaar. De accountant kijkt mee en krijgt met één klik een nette Excel met dezelfde maandtabbladen, kolommen, rubriekcodes en formules als nu, en een tab OB Aangifte (de opmaak is eigen, geen kopie van de huidige Excel; zie S6).

## User journey "Administratie bijhouden"

**Wie:** Carien (eigenaar LUX mini, niet technisch, meestal op de telefoon) en Carst (schrijven); de accountant (alleen lezen).
**Wil:** boekingen online invoeren, per maand en kwartaal zien hoe het ervoor staat en de Excel voor de accountant downloaden.
**Zodat:** de administratie altijd bij is, er geen formulefouten meer in sluipen en de accountant met dezelfde kolommen en codes kan werken.

Stappen:
1. Inloggen op luxmini.nl/beheer met een code per mail.
2. Een boeking invoeren (ontvangen of uitgegeven, bedrag, datum, omschrijving, rubriek, btw-code, bank of kas).
3. Het overzicht bekijken: saldi per maand en btw per kwartaal, met een controle of alles klopt.
4. De Excel exporteren voor de accountant (kwartaal of jaar).
5. Een nieuw boekjaar beginnen.
6. *(later)* Het ING-bankafschrift importeren.
7. *(later)* Een bonnetje bij een boeking bewaren.

### Stories en volgorde van de pull requests

Eén story per pull request. Volgorde volgens het besluit van Carst (29 dec.): S2 → S3 → S4 → S7 → S5 → S6.

**Besluit Carst 29 dec. (chat): S7 direct na S2.** Nieuwe volgorde: S2 → S7 → S3 → S4 → S5 → S6. Het eerste boekjaar heeft geen vorig eindsaldo nodig, dus S7 kan vóór S3 (zie V17); S7 hangt alleen nog van S3 af voor het beginsaldo van een *volgend* jaar uit het eindsaldo van december (de tabel hieronder is bijgewerkt).

| Story | Stap | Titel | Release | Pull request | Hangt af van |
|---|---|---|---|---|---|
| **S1** | 1 | Veilig inloggen en de basis (rollen, opslag, testmodus) | 1 | live | — |
| **S2** | 2 | Boeking invoeren, wijzigen en verwijderen (met jaarkeuze) | 1 | **volgende (1e van deze reeks)** | S1 |
| S3 | 3 | Maandoverzicht met saldi en controle | 1 | 3e | S2 |
| S4 | 3 | Btw per kwartaal (aangifte) | 1 | 4e | S2 (V10) |
| S7 | 5 | Nieuw boekjaar beginnen (en oud jaar afsluiten) | 1 | 2e | S2 (eerste boekjaar); S3 voor het eindsaldo december van een volgend jaar |
| S5 | — | Boekjaar importeren uit de Excel (op de bekende kolomindeling) | 1 | 5e | S2, S3 (controle eindsaldo), S7 (boekjaar bestaat of wordt aangemaakt) |
| S6 | 4 | Excel exporteren voor de accountant (eigen opgebouwde xlsx) | 1 | 6e | S3, S4 (zelfde uitkomsten), S5 (round-trip) |
| S8 | 6 | ING-bankafschrift importeren | later | — | — |
| S9 | 7 | Bonnetje bij een boeking | later | — | — |

Waarom deze volgorde:
- S5 vóór S6: de round-trip-test van de export (export → opnieuw importeren) heeft de import nodig.
- S7 na S3: het beginsaldo van een nieuw jaar is het eindsaldo van december.
- **Live bruikbaar:** tot S7 live is, kan in het beheerscherm geen boekjaar worden aangemaakt. S2–S4 zijn live dus pas te gebruiken na S7 (of na S5 voor een geïmporteerd jaar); in de testmodus staan wel boekjaren met verzonnen boekingen klaar. Zie V17 voor een alternatief.

---

## Technische randvoorwaarden (gelden voor alle stories)

Elke story wordt ook op deze punten gecontroleerd.

**Openbare repository**
- R1. Nooit echte gegevens committen: geen bedragen, omschrijvingen, IBAN, namen van klanten of leveranciers, e-mailadressen van gebruikers en geen Excel met gegevens (ook niet in `tests/`, `docs/`, schermafdrukken of het validatierapport). Testgegevens zijn verzonnen voorbeeldboekingen.
- R2. Er staat geen sjabloon en geen Excel van Carien in de repository (het lege sjabloon uit de herstelde kopie vervalt, 29 dec.). De export (S6) wordt volledig in code opgebouwd. De enige xlsx in de repository is de verzonnen fixture van S5; een unit-test controleert dat die geen IBAN-patroon bevat behalve het testnummer `NL00TEST0000000000`.
- R3. `.gitignore` sluit `*.xlsx` uit, behalve de verzonnen fixture (expliciete uitzondering).

**Inlog en rollen**
- R4. Cloudflare Access (Zero Trust, code per mail) beschermt `/beheer*` en `/api/beheer/*`. Ingericht door Carst; werkt sinds 29 dec. 2026 (brief 2026-12-29-beheer-access).
- R5. De Worker controleert bovendien zelf elke aanvraag op `/beheer*` en `/api/beheer/*`: header `Cf-Access-Jwt-Assertion`, handtekening (RS256, sleutels van `https://<team-domein>/cdn-cgi/access/certs`, met cache), `aud` gelijk aan `BEHEER_ACCESS_AUD`, `iss` gelijk aan het team-domein (`BEHEER_ACCESS_TEAM`), niet verlopen. Team-domein en AUD staan als `vars` in `wrangler.jsonc` (geen geheimen).
- R6. De rol volgt uit het e-mailadres in de JWT, opgezocht in het Worker-secret `BEHEER_ROLLEN` (bijv. JSON met `schrijven` en `lezen`; alleen via `wrangler secret put` of het dashboard, nooit in de repository). Adres niet in de lijst: 403. Vergelijking zonder hoofdlettergevoeligheid.
- R7. Zonder geldige JWT: **403** (ook op het workers.dev-adres en op previews), zonder gegevens in het antwoord.
- R8. Schrijfacties (POST/PUT/DELETE) alleen voor rol `schrijven`; rol `lezen` krijgt 403. Elke POST/PUT/DELETE vereist een `Origin`-header gelijk aan de eigen host; anders 403.
- R9. Alle antwoorden onder `/beheer*` en `/api/beheer/*`: `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, en een Content-Security-Policy zonder inline script (`default-src 'self'; frame-ancestors 'none'; form-action 'self'`). De Worker zet deze headers (ook op de statische beheerbestanden), `_headers` als extra laag.
- R10. `robots.txt` krijgt `Disallow: /beheer`; `/beheer` staat niet in `sitemap.xml` en nergens op de publieke site staat een link naar `/beheer`.

**Opslag**
- R11. Cloudflare D1 met jurisdictie EU, binding `BEHEER_DB` (`luxmini-beheer`, brief 2026-12-29-beheer-d1). Migraties in `migrations/` (SQL, genummerd). Previews gebruiken **niet** de echte database (geen binding, dan geeft beheer 503 met een nette melding).
- R12. Bedragen als gehele centen (integer). Btw zoals in de Excel: `bedrag / 121 × 21`, intern zonder tussentijdse afronding (bijv. in honderdsten van centen of als breuk); afronden pas bij weergave, en in de export rekent Excel het zelf met de formules. (Dit wijkt bewust af van `btwUitIncl` in `public/beheer/reken.js`, die voor facturen per tarief afrondt.)
- R13. Geen bedragen, omschrijvingen, IBAN of e-mailadressen in logs (observability staat aan). Fouten loggen alleen een code en de route. Een unit-test vangt `console.*` af tijdens een volledige invoer, import en export en controleert dat de verzonnen bedragen en omschrijvingen er niet in staan (elke story toetst het deel dat zij toevoegt).

**Testmodus (harness en ontwerpgate)**
- R14. De testmodus bestaat **alleen in `scripts/serveer.mjs`** (lokale testserver), niet in de code die naar Cloudflare gaat. De beheerlogica in `src/beheer/` krijgt verificatie en opslag van buitenaf mee (dependency injection); `serveer.mjs` geeft een nep-verificatie met vaste rol (`x-testrol` of `BEHEER_TESTROL`: `schrijven` of `lezen`) en een opslag in het geheugen met verzonnen voorbeeldgegevens (`scripts/beheer-testopslag.mjs`). `src/worker.js` geeft altijd de echte JWT-controle en D1 mee.
- R15. Afgedwongen en getest: (a) unit-test: in `src/` komt geen testmodus-vlag of nep-verificatie voor en `wrangler.jsonc` (ook `previews`) bevat geen testmodus-variabele; (b) unit-test: de Worker uit `src/worker.js` geeft 403 op `/beheer` en `/api/beheer/*` zonder JWT, met een ongeldige JWT, met een verkeerde `aud` en met een verlopen JWT; (c) Gate 3: de rooktest controleert live dat `/beheer` en `/api/beheer/boekingen` zonder inlog nooit 200 geven (verwacht 403 of een doorverwijzing naar `*.cloudflareaccess.com`).

**Harness**
- R16. Bestaande tests, grenzen en axe-regels worden niet versoepeld. Beheerschermen zijn geen publieke pagina's: ze tellen niet mee in de SEO-toetsen en Lighthouse voor de publieke site, maar wel in axe (desktop, tablet, mobiel) en de mobiel-ontwerptoetsen (tikdoelen, 16 px, geen horizontaal scrollen).
- R17. `scripts/schermafdrukken.py` en de e2e-tests kunnen de beheerschermen in testmodus fotograferen, met rol `schrijven` en rol `lezen`.
- R18. Geen nieuwe zware afhankelijkheden in de Worker (de bundel blijft ruim onder de limiet van het gratis plan). Zip lezen en schrijven met `CompressionStream`/`DecompressionStream` of één kleine bibliotheek (bijv. `fflate`); geen volledige xlsx-bibliotheek, ook niet voor de export.
- R19. Aan de publieke site verandert niets (gate 2 en 4 blijven groen zonder aanpassing van de publieke tests).
- R20. De facturen (brief 2026-12-28-beheer-factuur) blijven werken: tab Facturen blijft de eerste en standaardtab, de bestaande factuurtests blijven groen zonder aanpassing.

## Voorwaarden voor Carst

Claude heeft geen Cloudflare-token; deze stappen doet Carst in het Cloudflare-dashboard.

1. **D1-database:** gedaan (29 dec., `luxmini-beheer`, EU).
2. **Migraties** toepassen na de merge van elke story met een nieuwe migratie: `npx wrangler d1 migrations apply luxmini-beheer --remote` (docs/beheer.md, stap 2). De bouwer schrijft in de pull request of er een migratie bij zit.
3. **Cloudflare Access:** gedaan (29 dec., brief 2026-12-29-beheer-access).
4. **Secret** `BEHEER_ROLLEN`: zet Carst zelf, met dezelfde adressen als in het Access-beleid. **Niet** in de chat of in GitHub zetten.
5. **LET OP — na S5, vóór echt gebruik van de import:** Carst of Carien test de import één keer met de echte Excel in het beheerscherm (eerst alleen de voorvertoning bekijken, niet opslaan). Klopt de indeling niet (andere tabnamen, kolommen, rijen of een afwijkend eindsaldo), dan meldt Carst wat het scherm toont (zonder bedragen of omschrijvingen) en volgt een vervolgwijziging. Het bestand komt nooit in de repository of in de chat.
6. **LET OP — na S6:** de accountant bevestigt dat de zelf opgebouwde Excel volstaat (zie S6). Tot dan houdt Carien haar eigen werkwijze voor de aangifte aan.

---

## S1 · Veilig inloggen en de basis — **live**

**Als** Carien, Carst of de accountant **wil ik** met een code per mail op luxmini.nl/beheer inloggen **zodat** alleen wij bij de administratie kunnen, ieder met de juiste rechten.

Acceptatiecriteria
1. `/beheer` toont na inloggen een eerste scherm met de kopregel uit de Ontwerprichting (logo donker, "Administratie", naam van de ingelogde, "Uitloggen") en de drie tabs Boekingen · Overzicht · Exporteren; de inhoud van de tabs mag nog een korte zin zijn ("Hier komen je boekingen", tekst door de ontwerper te bevestigen). Bij rol `lezen` staat de regel "Je kijkt mee (alleen lezen)". *(Sinds de facturen vier tabs: Facturen · Boekingen · Overzicht · Exporteren.)*
2. "Uitloggen" gaat naar `/cdn-cgi/access/logout`.
3. `GET /api/beheer/ik` geeft `{ rol, naam of e-mail }` voor de ingelogde; zonder geldige JWT 403 (R5–R7).
4. Rol `lezen` krijgt 403 op een (proef-)schrijfroute; een POST zonder of met vreemde `Origin` krijgt 403 (R8). Gate 4 bevat deze veiligheidstests.
5. Alle headers uit R9 staan op `/beheer`, de beheerbestanden en `/api/beheer/*` (e2e-test). `robots.txt` bevat `Disallow: /beheer`; sitemap ongewijzigd (R10).
6. `wrangler.jsonc`: `run_worker_first` bevat `/api/*`, `/beheer` en `/beheer/*`; `vars` `BEHEER_ACCESS_TEAM` en `BEHEER_ACCESS_AUD` (leeg tot Carst ze geeft); de binding `BEHEER_DB` (D1) staat als commentaar klaar met de plaatshouder `[DATABASE_ID VAN CARST]`; `previews` volgt R11 (geen D1-binding, lege Access-waarden). `wrangler deploy --dry-run` (Gate 1) slaagt. Zonder team/AUD of zonder geldige JWT geeft beheer altijd 403; met geldige JWT maar zonder `BEHEER_DB` geven routes met opslag 503 "Opslag nog niet ingesteld" (`/api/beheer/ik` heeft geen opslag nodig). Zo kan de pull request veilig gemerged worden en faalt de preview niet (zie V3).
   *Aangepast door hoofdsessie (7 nov.): binding pas na de waarden van Carst. Inmiddels ingevuld (briefs 2026-12-29-beheer-d1 en -access).*
7. Migratie `migrations/0001_beheer.sql` maakt de tabellen voor boekjaren (jaar, IBAN, beginsaldo in centen, afgesloten ja/nee), boekingen (datum, omschrijving, dagafschrift-nr, bank of kas, ontvangen of uitgegeven, bedrag in centen, btw-code 0/1/2, aangemaakt/gewijzigd door en op, versie) en de verdeling van een boeking over rubrieken (rubriekcode, bedrag in centen). De rubriekcodes zijn die van de Excel (510 storting/opname, 1300, 1400, 1500 ontvangen/betaald, 4000–4800).
8. De testmodus werkt zoals R14 en is afgedwongen en getest zoals R15 (a en b). `scripts/rooktest.sh` heeft de controle uit R15 (c).
9. Het beheerscherm laadt `main.js` niet, heeft geen intro, pagina-overgang, kleurlaag, balk of collage, en heeft `<meta name="robots" content="noindex, nofollow">` (O1).
10. axe: 0 overtredingen op het eerste scherm (desktop, tablet, mobiel; rol `schrijven` en `lezen`).
11. Geen echte gegevens in de repository (R1); `CLAUDE.md` (Mappen) en `docs/kwaliteit.md` beschrijven beheer, testmodus en de nieuwe veiligheidstests; een korte handleiding `docs/beheer.md` bevat de Voorwaarden voor Carst.
12. `npm run check` is groen.

Ontwerpcriteria in deze story: O1, O2, O4, O15 (alleen de regel en het ontbreken van schrijfknoppen), O21, O22.

## S2 · Boeking invoeren, wijzigen en verwijderen — **volgende pull request** (#45)

**Als** Carien **wil ik** op mijn telefoon snel een ontvangst of uitgave invoeren **zodat** mijn administratie direct bij is.

**Omvang van deze pull request** (branch `wijziging/beheer-s2-boekingen`, `Closes #45`)
- **Wel:** de tab Boekingen (nu plaatshouder in `public/beheer/index.html`) met lijst per maand, invulscherm, wijzigen en verwijderen; de jaarkeuze in de kopregel (Ontwerprichting punt 2), gevuld uit de bestaande route `GET /api/beheer/boekjaren`; de API-routes `GET /api/beheer/boekingen?jaar=<jaar>`, `POST /api/beheer/boekingen`, `PUT` en `DELETE /api/beheer/boekingen/<id>` en `GET /api/beheer/rubrieken`; validatie in de Worker; de standaard btw-code per rubriek (V9); testopslag in `scripts/beheer-testopslag.mjs` met minstens twee verzonnen boekjaren (één open, één afgesloten) en verzonnen boekingen in meerdere maanden, plus `x-testopslag: leeg` zonder boekjaren.
- **Niet:** saldi (S3), btw-overzicht (S4), een boekjaar aanmaken of afsluiten (S7), import (S5), export (S6), een boeking voorstellen uit een betaalde factuur (koppeling later, factuurbrief), meer dan één rubriek per boeking.
- **Hergebruik:** bedragomzetting en -weergave uit `public/beheer/reken.js` (`naarCenten`, `toonBedrag`, `bedragVeld`, `toonDatum`, `geldigeDatum`), dezelfde code in de Worker, zoals bij de facturen. Schermen volgens het patroon van `facturen.js` (ES-module, tekst via `textContent`, hash-routes, voor rol `lezen` geen knoppen of velden maken).
- **Migratie:** de tabellen `boekjaren`, `rubrieken`, `boekingen` en `verdeling` staan al in `0001_beheer.sql`. Een nieuwe migratie alleen als het echt nodig is; dan noemt de pull request de opdracht voor Carst.

Acceptatiecriteria
1. Tab Boekingen toont voor het gekozen boekjaar per maand (nieuwste eerst) de boekingen; op desktop een tabel, op 390 px kaarten (O12). Begin- en eindsaldo per maand volgen in S3; tot dan staat er alleen de lijst. Tab Facturen blijft de standaardtab na inloggen (R20, factuurbrief O1); de vier tabs blijven op één regel (O4).
2. "+ Nieuwe boeking" opent het invulscherm met de velden en volgorde uit de Ontwerprichting punt 3 (O3, O7–O11). O3 geldt binnen de tab Boekingen: op 390 × 844 staat "+ Nieuwe boeking" na het openen van de tab zonder scrollen in beeld.
3. Validatie in de Worker (niet alleen in de browser): bedrag > 0 en hooguit 1.000.000,00; datum binnen het gekozen boekjaar; btw-code 0, 1 of 2; rubriek bestaat; de verdeling over rubrieken telt op tot het bedrag (de controlekolommen AB–AD van de Excel zijn dan 0); omschrijving verplicht, max. 200 tekens; dagafschrift-nr optioneel, max. 20 tekens; bank of kas; ontvangen of uitgegeven; het boekjaar bestaat. Ongeldig: 422 met een melding per veld; foutmeldingen in beeld zoals O18.
4. Eén rubriek per boeking in release 1. In 2026 kwam een verdeling over twee rubrieken één keer voor en die was een fout (dubbel geteld); de opslag (tabel verdeling) laat later meer rubrieken toe zonder migratie. Opslaan van boeking en verdeling gebeurt in één batch.
5. Wijzigen en verwijderen (rol `schrijven`): verwijderen met bevestiging (O19). Gelijktijdig wijzigen: een verouderde versie geeft 409 en de melding dat de boeking intussen is gewijzigd; de invoer blijft staan.
6. Bedraginvoer en weergave zoals O8 en O13 (unit-test op de omzetting: "12,5", "12.50", "€ 12,50", "1.234,56" → 123456 cent, "1.234,56" → 123456; bestaande tests van `reken.js` blijven groen).
7. De standaard btw-code per rubriek volgt een tabel in de code met het voorstel uit V9; de code is altijd aan te passen (O9).
8. Rol `lezen` ziet geen invoer-, wijzig- of verwijderknoppen en krijgt 403 op de schrijfroutes (O15); een POST/PUT/DELETE zonder eigen `Origin` krijgt 403 (R8).
9. Boekingen in een afgesloten boekjaar (`boekjaren.afgesloten = 1`) kunnen niet worden toegevoegd, gewijzigd of verwijderd (API 403, en geen knoppen; regel O16). Getest met het afgesloten testboekjaar; het afsluiten zelf komt in S7.
10. Zonder boekjaar (testopslag `leeg`, of live vóór S7) toont de tab Boekingen een korte zin zonder knop (tekst: zie "Lege staat" onder de ontwerpcriteria); zonder `BEHEER_DB` 503 met de bestaande melding.
11. Geen bedragen of omschrijvingen in logs (R13, unit-test op invoeren, wijzigen en verwijderen).
12. e2e in testmodus: invoeren, wijzigen en verwijderen op 390 × 844, 390 × 664 (iPhone/Safari), tablet en desktop; jaarkeuze wisselt de lijst; axe 0 overtredingen op lijst, invulscherm, foutmeldingen, bevestiging en lege staat, met rol `schrijven` en `lezen`. `scripts/schermafdrukken.py` maakt de schermen `beheer-boekingen-…` en `beheer-boeking-nieuw-…` voor beide rollen (R17).
13. `CLAUDE.md` (Mappen) en `docs/beheer.md` beschrijven de tab Boekingen en de nieuwe routes.
14. `npm run check` is groen.

Ontwerpcriteria: O2, O3, O4, O7–O13, O15–O19, O21, O22.

## S3 · Maandoverzicht met saldi en controle (#46)

**Als** Carien **wil ik** per maand mijn beginsaldo, wat erbij en eraf ging en mijn eindsaldo zien **zodat** ik weet of het klopt met de bank.

Omvang: saldi in tab Boekingen en tab Overzicht (maandsaldi en controle). Geen btw (S4).

Acceptatiecriteria
1. Per maand rekent de app zoals de Excel: beginsaldo januari = beginsaldo van het boekjaar; beginsaldo volgende maand = eindsaldo vorige maand; totaal bij = som ontvangsten (bank en kas, kolommen D en F), totaal af = som uitgaven (E en G); eindsaldo = begin + bij − af. Eén saldo over bank en kas samen (V4).
2. Tab Boekingen toont bij elke maand beginsaldo boven en eindsaldo onder (O14); een lege maand toont "Geen boekingen in <maand>" met de saldi (O17).
3. Tab Overzicht toont de maandsaldi van het jaar en bovenaan de controle (O6): "Alles klopt", of per maand wat niet klopt (bijv. een verdeling die niet optelt) met een link naar die maand.
4. De rekencode staat in één module die ook S5 (controle eindsaldo) en S6 (verwachte waarden) gebruiken.
5. Unit-tests met verzonnen boekingen: saldi per maand, doorschuiven van saldo, lege maanden, negatieve saldi, afronding pas bij weergave.
6. axe 0 overtredingen; tabellen met `th scope` en `caption` (O21); op 390 px niets horizontaal scrollen.
7. `npm run check` is groen.

Ontwerpcriteria: O6, O13, O14, O17, O21, O22.

## S4 · Btw per kwartaal (aangifte) (#47)

**Als** Carien en de accountant **willen wij** per kwartaal zien wat ik moet betalen of terugkrijgen **zodat** de btw-aangifte klopt met de Excel.

Omvang: kwartaalblok in tab Overzicht. Facturen tellen niet mee (factuurbrief, "Koppeling later").

Acceptatiecriteria
1. De app rekent precies zoals de Excel (formules uit tab "OB Aangifte" en kolommen I en J van de maandtabs), zodat app en export (S6) hetzelfde geven:
   - af te dragen per regel = bank-ontvangst (D) / 121 × 21 als btw-code 1, anders 0 (kolom I);
   - voorbelasting per regel = bank-uitgave (E) / 121 × 21 als btw-code 2, anders 0 (kolom J);
   - per maand en kwartaal: omzet = som Verkopen (M) / 1,21, btw = omzet × 0,21, voorbelasting = som J, saldo = btw − voorbelasting.
   Let op de verschillen die de Excel nu heeft (kas telt niet mee voor I en J; omzet komt uit M, niet uit I): zie V10. De app volgt de Excel tot Carst of de accountant anders besluit.
2. Tab Overzicht toont per kwartaal precies, in deze volgorde: 1a omzet, 1a btw, 5b voorbelasting, "Te betalen" of "Terug te vragen" (O5), plus het jaartotaal.
3. Unit-tests met verzonnen boekingen voor alle drie btw-codes, bank en kas, kwartaalgrenzen (31 maart / 1 april) en afronding; de verwachte waarden in de test zijn met de hand of met LibreOffice berekend, niet met de app-code zelf.
4. Op 390 px zonder horizontaal scrollen; axe 0 overtredingen.
5. `npm run check` is groen.

Ontwerpcriteria: O5, O6, O13, O21, O22.

### Ontwerprichting S3 · Maandoverzicht en S4 · Btw per kwartaal (website-ontwerper, 29 dec.)

1. **Opbouw Overzicht** (boven → beneden): `.balkje` (kop "Overzicht" + Boekjaar, O23); `.status-melding`; zo nodig "Je kijkt mee (alleen lezen)" (O15) of de O16-regel; dan drie `section`s met `h3.groep-kop`: **Controle** (S3), **Btw per kwartaal** (S4, tussen Controle en Saldi), **Saldi per maand** (S3); onderaan "Boekjaren" (`section.apart`, alleen `schrijven`, zoals S7). De plaatshouderzin gaat in S3 weg. Alles open, zonder uitklappen (O14).
2. **Saldi per maand**, januari → december. Desktop (≥ 761 px): `.lijst-tabel` Maand · Beginsaldo · Bij · Af · Eindsaldo (`.n`-kolommen, Af zonder minteken), `caption` "Saldi per maand 2027" (sr-only), `th scope`, `tfoot` "Heel 2027" (begin 1 jan, totaal bij, totaal af, eind dec). Mobiel: per maand een kaart zonder link, maandnaam (600) en `dl` met vier regels (label links, bedrag rechts, tabular-nums); daarna een kaart "Heel 2027".
3. **Lege maanden (O17).** Zichtbare maanden (Boekingen én Overzicht): voorbij jaar alle twaalf; lopend jaar januari t/m de huidige maand (of t/m de laatste maand met boekingen als die later is); geen toekomstige maanden. Jaar zonder boekingen: Boekingen alleen "Nog geen boekingen in 2027."; Overzicht die zin + "Beginsaldo op 1 januari 2027: € …", zonder saldi; de controle alleen als het beginsaldo afwijkt (regel b), dan zonder maandlink en zonder "Bekijk de maanden hieronder.", alleen de zin "Het beginsaldo op 1 januari 2027 wijkt af van het eindsaldo van december 2026 (€ …). Controleer 2026." (het beginsaldo is na het aanmaken nog niet te wijzigen; bijgewerkt in S3 ronde 2 en 3). Lege maand op Boekingen: kop h3, "Geen boekingen in maart." en één `.saldo-regel` "Beginsaldo € … · Eindsaldo € …". Op Overzicht mobiel één regel "Maart · geen boekingen" met het saldo rechts; desktop een gewone rij met Bij en Af € 0,00.
4. **Saldi in Boekingen (O14).** Direct onder de maandkop `.saldo-regel` "Beginsaldo 1 maart" (bedrag rechts); onder de maand "Bij", "Af" en "Eindsaldo 31 maart" (600). Desktop: `tfoot` "Totaal" (th scope row) met bij in Ontvangen en af in Uitgegeven, daaronder buiten de tabel de eindsaldoregel rechts op de tabelrand. Mobiel: dezelfde regels als `dl` onder de kaarten; beginsaldo bóven de kaarten. Negatief saldo "− € 12,50" (nooit alleen kleur).
5. **Controle (O6).** Alles klopt: vlak op salie, tekst inkt, vinkje (`aria-hidden`) en "Alles klopt in 2027. Vergelijk het eindsaldo met je bankafschrift." Iets klopt niet: `.melding` (rand 2 px inkt) "Niet alles klopt in 2027. Bekijk de maanden hieronder." + `ul` met per maand één regel in de woorden van de Worker (bijv. "Maart 2027: bij 1 boeking telt de verdeling over de rubrieken niet op tot het bedrag.") en de link "Naar maart 2027" (44 px, `.terug`-stijl, geen pijl) → `#boekingen/2027/03`: tab Boekingen op 2027, de kop "Maart 2027" krijgt focus en staat bovenaan (`scroll-margin`); de afwijkende boeking draagt het tekstlabel "Verdeling klopt niet". Rol `lezen`: zelfde melding en link. Jaar zonder boekingen: zie punt 3 (alleen de zin, geen link).
6. **Btw per kwartaal (S4, O5).** `.hulp` "Zoals in de Excel (tab OB Aangifte). Facturen tellen hier nog niet mee." Desktop: tabel max. 720 px, rijen (th scope row) "1a omzet", "1a btw", "5b voorbelasting", "Saldo"; kolommen "1e kwartaal" t/m "4e kwartaal" en "Heel 2027"; Saldo-cel "Te betalen € …" / "Terug te vragen € …" / "€ 0,00 · niets te betalen of terug te vragen". Mobiel: per kwartaal een kaart met h4 "1e kwartaal (januari–maart)" en `dl` met dezelfde vier regels, de laatste 600 met het label "Te betalen"/"Terug te vragen"; daarna "Heel 2027". Lopend kwartaal: "(loopt nog)" achter de kop; nog niet begonnen: desktop "–" per cel (sr-only "nog niet begonnen"), mobiel "Dit kwartaal is nog niet begonnen."
7. **Rollen en afgesloten jaar.** `lezen` ziet Controle, Btw en Saldi gelijk aan `schrijven`, zonder "Boekjaren" en zonder links naar `#boeking/<id>`. Afgesloten jaar: O16-regel erboven, verder gelijk. Ander jaar kiezen: blokken opnieuw getekend zonder herladen, het `<select>` blijft (O23).

**Besluiten hoofdsessie (29 dec.) op de open punten van de ontwerper:**
- De controle toetst (a) per maand boekingen waarvan de verdeling niet optelt (kan door oude of geïmporteerde gegevens, S5) en (b) januari: beginsaldo wijkt af van het eindsaldo december van het vorige jaar (bestaat dat jaar), met de regel "Januari <jaar>: het beginsaldo wijkt af van het eindsaldo van december <vorig jaar>." en de link "Naar januari <jaar>". Dit vangt ook een heropend en daarna gewijzigd vorig jaar op.
- Btw-saldo € 0,00: "€ 0,00 · niets te betalen of terug te vragen".
- "Alles klopt" betekent: de administratie klopt in zichzelf; daarom de toevoeging "Vergelijk het eindsaldo met je bankafschrift."

### Ontwerpcriteria S3 en S4

**S3 (#46):**
- **O33** Op 390 × 844 staat na het openen van Overzicht de kop "Controle" met de uitslag (vinkje + zin, of de melding met minstens de eerste maandregel) zonder scrollen in beeld, ook met "Je kijkt mee" of O16 erboven. Volgorde Controle → (S4 Btw) → Saldi per maand → Boekjaren.
- **O34** Saldi per maand januari → december. Desktop tabel Maand · Beginsaldo · Bij · Af · Eindsaldo, `caption`, `th scope`, `tfoot` "Heel <jaar>", max. 720 px. Op 390/360 kaarten met `dl`, geen horizontaal scrollen. Bedragen O13; negatief "− € …".
- **O35** Boekingen en Overzicht tonen dezelfde maanden (punt 3), geen toekomstige. Lege maand op Boekingen: kop, "Geen boekingen in <maand>." en "Beginsaldo € … · Eindsaldo € …", op 390 px ≤ 120 px hoog. Leeg jaar alleen de zin van O17.
- **O36** Op Boekingen bij elke maand met boekingen het beginsaldo boven de eerste boeking; onder de laatste Bij, Af en Eindsaldo (desktop `tfoot` + regel buiten de tabel). Eindsaldo van een maand = beginsaldo van de volgende; Overzicht en Boekingen gelijk voor dezelfde maand.
- **O37** Een maandlink in de controlemelding opent binnen 1 s tab Boekingen (`aria-selected`) op het juiste jaar en de juiste maand; de h3 van die maand heeft focus en staat bovenaan in beeld (scroll-margin 16 px); niets bedekt hem. De tabrij mag daarbij uit beeld scrollen. De afwijkende boeking draagt "Verdeling klopt niet"; link ≥ 44 px, ook voor `lezen`.
- **O38** De testopslag krijgt (eigen jaar of eigen `x-testopslag`-waarde) één verzonnen boeking waarvan de verdeling niet optelt en een jaar waarvan het beginsaldo afwijkt, zodat foutstaat en link te fotograferen en te testen zijn. Alle bedragen verzonnen.
- Schermafdrukken S3 (360, 390, 768, 1440; beide rollen): Overzicht "Alles klopt", Overzicht met melding, Overzicht leeg jaar, Boekingen met saldi en een lege maand, Boekingen na de maandlink.

**S4 (#47):**
- **O39** Btw per kwartaal tussen Controle en Saldi. Desktop rijen 1a omzet · 1a btw · 5b voorbelasting · Saldo, kolommen 1e–4e kwartaal en Heel <jaar>, max. 720 px, `caption`, `th scope`. Mobiel kaarten per kwartaal in dezelfde volgorde, laatste regel "Te betalen"/"Terug te vragen" (600). Op 360/390 niets horizontaal. Bedragen O13.
- **O40** Lopend kwartaal "(loopt nog)"; nog niet begonnen "–" (desktop, met sr-only) of "Dit kwartaal is nog niet begonnen." (mobiel), nooit € 0,00. De hulpregel noemt de Excel en dat facturen niet meetellen.
- **O41** Met S4 blijft O33 gelden. Rol `lezen` ziet het btw-blok helemaal.
- Schermafdrukken S4 (360, 390, 768, 1440; beide rollen): kwartaal "Te betalen", "Terug te vragen", lopend en nog niet begonnen kwartaal, afgesloten jaar.

Verdeling: **S3** = punten 1 (zonder btw-blok), 2, 3, 4, 5, 7 + verwijderen plaatshouderzin + adres `#boekingen/<jaar>/<mm>` + afwijkende testgegevens. **S4** = punt 6 (btw-blok ingevoegd tussen Controle en Saldi). Ontwerpcriteria in S3: O6, O13–O17, O21–O23, O33–O38. In S4: O5, O6, O13, O15, O16, O21–O23, O39–O41.

## S7 · Nieuw boekjaar beginnen (#50) — 2e in de reeks (besluit Carst 29 dec., chat: direct na S2)

**Als** Carien **wil ik** in januari een nieuw boekjaar beginnen **zodat** ik verder kan zoals met een nieuwe Excel per jaar.

Omvang: knop "Nieuw boekjaar" onder Overzicht met bevestiging, afsluiten en heropenen. Dit is ook de manier om live het **eerste** boekjaar aan te maken.

Acceptatiecriteria
1. Overzicht → "Nieuw boekjaar" (rol `schrijven`): het scherm toont vóór bevestigen het nieuwe jaar, het beginsaldo (= eindsaldo december van het vorige jaar uit S3, aanpasbaar) en het rekeningnummer (overgenomen, aanpasbaar) (O20). Bestaat er nog geen boekjaar, dan vult Carien jaar, beginsaldo en rekeningnummer zelf in (rekeningnummer gecontroleerd met de IBAN-controle uit `factuur.js`).
2. Na bevestigen bestaat het nieuwe jaar, staat de jaarkeuze erop en toont Boekingen de lege staat (O17).
3. Het vorige jaar wordt afgesloten: bekijken en exporteren kan, wijzigen niet (O16; API 403). Heropenen kan door rol `schrijven` met bevestiging, niet door de accountant (V5).
4. Een jaar dat al bestaat kan niet opnieuw worden aangemaakt (409 met melding).
5. Unit-tests: beginsaldo uit eindsaldo, eerste boekjaar zonder vorig jaar, afsluiten blokkeert schrijven, heropenen, dubbel jaar geweigerd, rol `lezen` 403.
6. axe 0 overtredingen; `npm run check` is groen.

Ontwerpcriteria: O16, O17, O20, O21, O22.

### Ontwerprichting S7 · Nieuw boekjaar (website-ontwerper, 29 dec.)

1. **Plek: onder Overzicht, blok "Boekjaren".** Overzicht (zolang S3 er niet is): `.balkje` met kop "Overzicht" en de jaarkeuze (O23, zelfde gekozen jaar als Boekingen; `#overzicht/2027`); de O16-regel bij een afgesloten jaar; de zin "Hier komen de saldi per maand en de btw per kwartaal."; `section.apart` met h3 `.groep-kop` "Boekjaren" en een rij `.acties` met `.knop.knop-hoofd` "+ Nieuw boekjaar" en de `.knop` afsluiten/heropenen van het gekozen jaar. In S3 komen saldi en controle op de plek van de zin; het blok blijft onderaan. Geen knop in het `.balkje`.
2. **Scherm "Nieuw boekjaar"** (`#boekjaar/nieuw`), patroon "Factuur maken": `.factuur-form` (max. 720 px), "← Overzicht" (`.terug`), h2 "Nieuw boekjaar" (krijgt focus), velden 48 px met `label.veld` en `.hulp`, fouten O18; het scherm is de bevestiging (geen extra dialoog).
   - Volgend jaar: `dl.gegevens` "Nieuw boekjaar: 2027" / "Vorig boekjaar: 2026" (nieuwste + 1, als tekst); "Beginsaldo op 1 januari 2027" vooraf = eindsaldo december 2026, hulp "Eindsaldo december 2026: € 1.234,56." (bij afwijking: "Dit wijkt af van het eindsaldo van december 2026 (€ 1.234,56)." — melding, geen blokkade); "Rekeningnummer (IBAN)" overgenomen van 2026 (zelfde hulp, opmaak en fout als in Instellingen voor facturen); zin "Boekjaar 2026 wordt afgesloten. Je kunt het daarna nog bekijken en exporteren. Heropenen kan onder Overzicht." (al dicht: "Boekjaar 2026 is al afgesloten."); knop `.knop-hoofd` "Begin boekjaar 2027".
   - Eerste jaar: "Jaar" (`inputmode="numeric"`, 4 cijfers, vooraf het lopende kalenderjaar), "Beginsaldo op 1 januari" (hulp "Het saldo van je zakelijke rekening en kas samen aan het begin van het jaar."), "Rekeningnummer (IBAN)"; knop volgt het jaar ("Begin boekjaar 2027", ongeldig: "Begin boekjaar").
   - Fouten: 409 onder het jaarveld "Boekjaar 2027 bestaat al. Kies het bij Boekjaar."; ongeldig jaar "Vul een jaar in, bijvoorbeeld 2027."; netwerk/server "Het boekjaar is niet gemaakt. Je invoer staat er nog; probeer het opnieuw."
3. **Na bevestigen:** tab Boekingen (`#boekingen/2027`), jaarkeuze 2027, lege staat met "+ Nieuwe boeking", focus op de kop "Boekingen", status "Boekjaar 2027 is begonnen. Boekjaar 2026 is afgesloten." (eerste jaar of vorig jaar al dicht: "Boekjaar 2027 is begonnen."); 2026 staat daarna als "2026 (afgesloten)".
4. **Afsluiten/heropenen** (rol `schrijven`, het gekozen jaar): open jaar `.knop` "Sluit 2026 af" → `dialog.venster` "Boekjaar 2026 afsluiten?", `dl` Boekjaar / Boekingen (aantal), "Daarna kun je 2026 bekijken en exporteren, maar niet meer wijzigen. Heropenen kan later.", "Annuleren" (focus) en `.knop-hoofd` "Afsluiten" → status "Boekjaar 2026 is afgesloten."; afgesloten jaar `.knop` "Heropen 2026" → "Boekjaar 2026 heropenen?", "Daarna kun je boekingen in 2026 weer toevoegen, wijzigen en verwijderen. Sluit het jaar daarna weer af.", "Annuleren" (focus) en "Heropenen" → "Boekjaar 2026 is weer open.". Daarna blijf je op Overzicht, focus op de nieuwe knop; O16-regel en jaarkeuze passen zich aan zonder het `<select>` opnieuw te maken. Overzicht krijgt een eigen zichtbare `.status-melding` (`role="status"`). Rol `lezen`: jaarkeuze, O16-regel, "Je kijkt mee (alleen lezen)"; geen blok "Boekjaren".
5. **Lege staten** (geen boekjaar, `.leeg-lijst`, geen jaarkeuze): Overzicht `schrijven` "Er is nog geen boekjaar. Begin hier je eerste boekjaar." + `.knop.knop-hoofd` "+ Nieuw boekjaar"; Overzicht `lezen` "Er is nog geen boekjaar. Zodra er een is, zie je hier het overzicht."; Boekingen `schrijven` bestaande zin + eigen `<p>` met link "Begin een boekjaar onder Overzicht" (→ `#overzicht`, 44 px, geen pijl); Boekingen `lezen` ongewijzigd.

**Besluiten hoofdsessie (29 dec.) op de open punten van de ontwerper:**
- Het eindsaldo december rekent de Worker nu zelf uit (beginsaldo + ontvangen − uitgegeven over het hele jaar, één saldo over bank en kas, V4), in één gedeelde functie die S3 hergebruikt (niet dubbel bouwen).
- Een negatief beginsaldo mag (rood staan): het veld accepteert een minteken ("−" of "-"), daarom `inputmode="text"` in plaats van `decimal` (iOS heeft daar geen min); hulpregel blijft.
- Eerste jaar: het IBAN-veld krijgt vooraf het IBAN uit Instellingen voor facturen als dat er is (aanpasbaar), anders leeg.

### Ontwerpcriteria S7

- **O28** Op 390 × 844 staat "+ Nieuw boekjaar" na het openen van tab Overzicht zonder scrollen in beeld, in de lege staat en met jaren (vóór S3; vanaf S3 onderaan). Op 360 px breken de knoppen in `.acties` onder elkaar af als ze niet naast elkaar passen, zonder horizontaal scrollen; alle knoppen ≥ 44 × 44 px.
- **O29** "Nieuw boekjaar" toont vóór bevestigen bij een volgend jaar het nieuwe en vorige jaar, het voorgestelde beginsaldo met het eindsaldo december in de hulp, het overgenomen IBAN en de zin over afsluiten; bij een eerste jaar de drie velden; de knop noemt het jaar. Elk veld een zichtbaar label; fouten O18, invoer blijft, focus naar de eerste fout.
- **O30** Na bevestigen staat binnen 1 s tab Boekingen open op het nieuwe jaar, met de lege staat (O17), focus op de kop "Boekingen" en de statusmelding van punt 3.
- **O31** Afsluiten en heropenen alleen via `dialog.venster` met "Annuleren" als standaardfocus; Esc sluit en de focus keert terug (O22); daarna statusmelding en "(afgesloten)" in de jaarkeuze bijgewerkt zonder herladen. Rol `lezen` ziet geen blok "Boekjaren" en krijgt 403 van de API.
- **O32** De lege staat van Boekingen (rol `schrijven`) heeft de link "Begin een boekjaar onder Overzicht" (44 px) naar tab Overzicht; de lege staat van Overzicht (rol `schrijven`) heeft "+ Nieuw boekjaar" als enige knop.

Ontwerpcriteria in S7: O15, O16, O17, O20, O21, O22, O23, O28–O32. Schermafdrukken voor de ontwerpgate (360, 390, 768, 1440; beide rollen waar van toepassing): Overzicht open en afgesloten jaar, Overzicht leeg, Nieuw boekjaar eerste en volgend jaar, dialogen afsluiten/heropenen, Boekingen direct na een nieuw jaar, Boekingen leeg met de link.

## S5 · Boekjaar importeren uit de Excel (#48) — 5e in de reeks

**Als** Carien **wil ik** mijn boekingen uit de huidige Excel overnemen **zodat** ik niet opnieuw hoef te beginnen.

Omvang: upload, voorvertoning en opslaan onder Overzicht → "Importeren". Geen leeg sjabloon meer (vervalt, 29 dec.): de Excel van Carien is voor de bouw niet beschikbaar. De import wordt gebouwd op de kolomindeling die op 7 nov. is vastgelegd (V12, R12 en de criteria hieronder) en getest met een verzonnen fixture.

> **LET OP:** de import is nooit getest op de echte Excel. Vóór echt gebruik test Carst of Carien de import één keer op de echte Excel in het beheerscherm (alleen de voorvertoning; zie Voorwaarden 5). Wijkt de indeling af, dan komt er een vervolgwijziging. Het scherm moet een afwijkende indeling daarom duidelijk melden (criterium 5), nooit stil iets overslaan.

Acceptatiecriteria
1. **Fixture:** `scripts/maak-fixture.mjs` maakt `tests/fixtures/administratie-voorbeeld.xlsx` met **verzonnen** boekingen volgens de bekende indeling: per maand een tabblad (tabnamen volgens V15), D1 jaar, E6 rekeningnummer (`NL00TEST0000000000`), C8 beginsaldo januari, C10 eindsaldo met een gecachte waarde, boekingsrijen vanaf rij 17, daarna een somrij (per maand op een andere rij), kolommen A–AD zoals V12 en de rubriekkolommen volgens V15; formules in I, J, AB–AD en de somrij. Inhoud: alle btw-codes, bank en kas, een privéstorting, een verdeling over twee rubrieken, een lege maand, een omschrijving die begint met `=`, datums als Excel-datumgetal. Daarnaast `tests/fixtures/administratie-voorbeeld.json` met de verwachte boekingen en totalen per maand en kwartaal, met de hand berekend. Het script en de fixture gebruiken **niet** de exportcode van S6. De fixture valt onder R2/R3.
2. **Import** (rol `schrijven`, Overzicht → "Importeren" met bevestiging): de import leest alleen invoerkolommen, nooit formules *(ronde 2, 30 dec.: het lezen gebeurt in de browser, de Worker krijgt alleen de gelezen boekingen als JSON en controleert ze opnieuw met de validatie van S2; met de echte Excel kost lezen te veel CPU voor de Worker)*: per maandtab de boekingsrijen vanaf rij 17 tot de somrij (gevonden aan de inhoud, niet aan een vast rijnummer), D1 jaar, E6 rekeningnummer, C8 beginsaldo van januari. Lege rijen worden overgeslagen. Gedeelde en inline teksten en datums als datumgetal worden gelezen.
3. Vóór het opslaan toont het scherm per maand het aantal gevonden boekingen en of de controle klopt: het eindsaldo dat de app berekent (S3) tegenover de gecachte waarde van C10 in het bestand, en de controlekolommen (O20). Regels die niet kloppen worden genoemd (maand en rij, zonder bedrag in logs) en niet stil overgeslagen; bij een verschil wordt pas na uitdrukkelijke bevestiging opgeslagen. Rijen zonder leesbare datum of met een datum buiten het boekjaar worden opgeslagen op de 1e van de maand van het tabblad, met de melding "<Maand>, rij <nr>: de datum is niet te lezen of valt buiten <jaar>. Opgeslagen op 1 <maand> <jaar>; pas de datum aan in Boekingen." (besluit Carst 30 dec., 2; zo blijven de saldi gelijk aan de Excel). Tekst in een bedrag- of rubriekkolom telt als leeg, met de melding "<Maand>, rij <nr>: in kolom <K> staat tekst in plaats van een bedrag; die tekst is niet overgenomen." (besluit hoofdsessie 30 dec.).
4. Import kan alleen in een leeg of nog niet bestaand boekjaar (dan aangemaakt zoals S7, met jaar, rekeningnummer en beginsaldo uit het bestand) of na bevestiging "Vervang alle boekingen van <jaar>" (alles of niets, in één D1-batch). Niet in een afgesloten boekjaar.
5. **Afwijkende indeling:** ontbreekt een maandtab, of ontbreken D1, rij 17 of de somrij (tekst in een rubriekkolom blokkeert sinds 30 dec. niet meer, zie criterium 3), dan toont het scherm per maand wat er niet klopt en slaat niets op. Unit-test met een aangepaste kopie van de fixture (in de test opgebouwd, geen extra bestand).
6. Het geüploade bestand wordt niet bewaard (niet in D1, niet in R2, niet in logs); maximaal 5 MB; alleen `.xlsx` (controle op de zip-handtekening, niet alleen op de naam). *(Ronde 2: het bestand verlaat de browser niet; de Worker krijgt JSON van hooguit 2 MB en 5000 boekingen.)*
7. Unit-test op de fixture: alle verzonnen boekingen komen terug met de juiste velden en bedragen in centen; de omschrijving met `=` blijft tekst; de totalen per maand en kwartaal zijn gelijk aan de JSON.
8. Geen bedragen of omschrijvingen in logs (R13).
9. e2e in testmodus met de fixture; axe 0 overtredingen op upload, voorvertoning, afwijkende indeling en resultaat.
10. `docs/beheer.md` beschrijft de LET OP (eenmalige test op de echte Excel).
11. `npm run check` is groen.

Ontwerpcriteria: O2, O7, O18, O20, O21, O22.

## S6 · Excel exporteren voor de accountant (#49) — 6e in de reeks

**Als** accountant (en Carien) **wil ik** de administratie als Excel downloaden **zodat** ik met dezelfde kolommen, codes en formules kan werken als nu.

Omvang: tab Exporteren en de opbouw van de xlsx in de Worker. Geen kopie van het eigen sjabloon (vervalt, 29 dec.): geen identieke opmaak, vormen of afbeeldingen, en geen tabbladen Q1–Q4 Belastingdienst.

> **LET OP:** de accountant moet bevestigen of deze zelf opgebouwde Excel volstaat (andere opmaak, geen tabbladen Q1–Q4 Belastingdienst). Tot die bevestiging is de export een hulpmiddel; het Verloop legt de bevestiging vast (V16).

Acceptatiecriteria
1. Tab Exporteren: keuze kwartaal of jaar; ook rol `lezen` kan exporteren (O15, V8), ook voor een afgesloten jaar (O16). Bestandsnaam `administratie_LUX-Mini_<jaar>.xlsx` (kwartaal: `…_<jaar>_Q<n>.xlsx`).
2. De Worker bouwt de werkmap zelf op (xlsx = zip met XML, R18, geen sjabloonbestand): twaalf maandtabbladen (namen als V15), met D1 jaar, E6 rekeningnummer, C8 beginsaldo en C10 eindsaldo, een kopregel met de kolomnamen en rubriekcodes, de boekingen vanaf rij 17 in kolommen A–AD zoals V12, en per maand direct onder de laatste boeking een somrij. Een maand heeft zoveel rijen als boekingen (er is geen vaste ruimte meer, dus nooit "past niet").
3. **Formules, geen vaste waarden:** I en J per rij volgens S4 criterium 1; AB = (D+F)−(K+M+Q), AC = (E+G)−(L+O+R+S..AA), AD = AB+AC per rij; de somrij = SOM per kolom; C10 = C8 + bij − af; C8 van februari t/m december = C10 van de vorige maand. Een tab **OB Aangifte** met per kwartaal en voor het jaar 1a omzet, 1a btw, 5b voorbelasting en het saldo, als formules naar de maandtabbladen (zoals S4). `workbook.xml` krijgt `<calcPr fullCalcOnLoad="1"/>`; er staan geen gecachte formulewaarden in.
4. **Nette opmaak (eigen, eenvoudig):** bedragen in een getalnotatie met twee decimalen, datums als datum, kopregel vet en vastgezet, leesbare kolombreedtes. Verdere opmaak volgens de ontwerper (zie "Nog te leveren door de ontwerper").
5. Tekst wordt als tekst geschreven (inline string), nooit als formule: een omschrijving die begint met `=`, `+`, `-` of `@` komt als gewone tekst in de cel (unit-test). XML-tekens worden geëscaped.
6. Kwartaalexport: dezelfde werkmap, met alleen de boekingen van dat kwartaal ingevuld (andere maanden leeg); de saldi lopen door vanaf het beginsaldo van het jaar plus de eerdere maanden, zodat het eindsaldo van het kwartaal gelijk is aan dat in de app.
7. **Round-trip-test:** fixture importeren (S5) → exporteren → opnieuw importeren geeft dezelfde boekingen. De export wordt in CI met LibreOffice (headless) herberekend; de kwartaalwaarden uit tab OB Aangifte en de eindsaldi per maand zijn gelijk aan wat de app toont (S3, S4) en aan de JSON van de fixture. Draait LibreOffice lokaal niet, dan staat de test als "overgeslagen" zichtbaar in het validatierapport; in Gate 1 is hij verplicht (installatie in `controle.yml`).
8. Het bestand opent zonder herstelmelding in Excel en LibreOffice (handmatig door Carst of de accountant met een export van verzonnen gegevens uit de testmodus; bevestiging in het Verloop).
9. `Cache-Control: no-store` en `Content-Disposition: attachment` op de download; niets van de inhoud in de logs (R13).
10. `npm run check` is groen.

Ontwerpcriteria: O15, O16, O21, O22 (plus wat de ontwerper voor het Exporteren-scherm en de opmaak van de xlsx levert).

### Ontwerprichting S5 · Boekjaar importeren (website-ontwerper, 29 dec.)

1. **Plek (alleen `schrijven`).** In "Boekjaren" (Overzicht) een derde `.knop` "Importeer uit Excel" → `#import`, na "+ Nieuw boekjaar" en "Sluit … af"/"Heropen …". In de lege staat van Overzicht (`schrijven`) onder "+ Nieuw boekjaar" een eigen `<p>` met de link "Of importeer een boekjaar uit je Excel" (→ `#import`, 44 px, `.terug`-stijl, geen pijl); "+ Nieuw boekjaar" blijft de enige knop (O32). Rol `lezen`: nergens een importknop of uploadveld; `#import` brengt hem naar Overzicht.
2. **Scherm "Boekjaar importeren"** (`#import`, patroon "Nieuw boekjaar"): `.factuur-form` (max. 720 px), "← Overzicht", h2 "Boekjaar importeren" (focus). Daaronder de LET OP in een grijsblauw vlak (zoals `.meekijken`, "Let op:" vet): "**Let op:** de import is nog niet getest met je echte Excel. Bekijk de eerste keer alleen de voorvertoning en sla nog niets op. Klopt er iets niet? Geef Carst dan door wat het scherm laat zien, zonder bedragen of omschrijvingen." Dan `label.veld` "Excel-bestand (.xlsx)" met `input type="file" accept=".xlsx"` (48 px, `::file-selector-button` als `.knop`), hulp "Je Excel van één boekjaar, met een tabblad per maand. Hooguit 5 MB. Het bestand wordt niet bewaard.", knop `.knop-hoofd` "Bekijk de voorvertoning" (tijdens lezen uit met "Bezig met lezen…", status "Het bestand wordt gelezen."). Fouten onder het veld (O18): geen bestand "Kies eerst je Excel-bestand."; geen xlsx (naam of zip-handtekening) "Dit is geen Excel-bestand (.xlsx). Een ouder .xls-bestand sla je eerst in Excel op als .xlsx."; > 5 MB "Dit bestand is groter dan 5 MB. Kies de Excel van één boekjaar."; netwerk/server "Het bestand kon niet worden gelezen. Er is niets opgeslagen; probeer het opnieuw."
3. **Voorvertoning** (zelfde adres, stap 2; na herladen terug naar stap 1). h2 "Voorvertoning boekjaar <jaar>" (focus) en "← Kies een ander bestand". **Uitslag** zoals de Controle van S3: alles klopt (salie, vinkje `aria-hidden`) "Alles klopt: <n> boekingen in 12 maanden. Het eindsaldo van elke maand is gelijk aan dat in je Excel."; anders `.melding` "Niet alles klopt. In <k> maanden wijkt iets af:" met per maand een link ("Maart", 44 px) naar `#import-maand-03` (kop krijgt focus, `scroll-margin`). **`dl.gegevens`:** Boekjaar · Rekeningnummer · Beginsaldo op 1 januari · Wat er gebeurt: "Boekjaar <jaar> bestaat nog niet en wordt aangemaakt." / "Boekjaar <jaar> bestaat al en heeft nog geen boekingen." / "Boekjaar <jaar> heeft al <m> boekingen. Die worden vervangen door de <n> uit je Excel." / "Boekjaar <jaar> is afgesloten. Heropen het eerst onder Overzicht als je het wilt vervangen." **h3 "Per maand"**, januari → december, open. Desktop `.lijst-tabel` (`caption` sr-only "Voorvertoning per maand <jaar>") Maand · Boekingen · Eindsaldo berekend · Eindsaldo in je Excel · Controle ("Klopt"/"Wijkt af", 600). Mobiel per maand een kaart: "Maart · 14 boekingen" met rechts "Klopt"/"Wijkt af"; alleen bij afwijking een `dl` met beide eindsaldi; lege maand "Juli · geen boekingen · Klopt". Meldingen per rij direct onder hun maand, met maand, rijnummer en gevolg: "Maart, rij 23: de datum is niet te lezen of valt buiten <jaar>. Opgeslagen op 1 maart <jaar>; pas de datum aan in Boekingen." / "Maart, rij 24: in kolom D staat tekst in plaats van een bedrag; die tekst is niet overgenomen." / "Juni, rij 31: de verdeling over de rubrieken telt niet op tot het bedrag. Wordt wel opgeslagen; de Controle in Overzicht meldt hem daarna." Nooit alleen kleur. *(Ronde 3, teksten vastgelegd door de hoofdsessie 30 dec.:)* meldingen die alleen informatie geven beginnen met "Ter info: " (tekst in een bedragkolom, aangepaste datum, datum in een andere maand, btw wijkt af); meldingen waarbij een rij niet wordt opgeslagen houden hun tekst. Staan er rijmeldingen, dan krijgt "Alles klopt: …" erachter "Bij <k> maanden staat een opmerking; lees ze voordat je importeert.". Kasboekingen krijgen geen melding per maand, maar één zin boven "Per maand" (alleen als er kasboekingen zijn): "Je Excel rekent het eindsaldo zonder kas. Deze vergelijking doet dat ook; in Overzicht tellen kasboekingen nog mee tot bank en kas apart worden getoond." In `dl.gegevens` de regel "Btw-codes" met de uitleg zoals in Boekingen, bijv. "geen btw: 9 · af te dragen 21%: 7 · voorbelasting 21%: 6". **Bevestigen** in `.apart` onderaan: nieuw of leeg jaar `.knop-hoofd` "Importeer <n> boekingen in <jaar>" (het scherm is de bevestiging); bij afwijkingen eerst een verplicht `.vinkje` "Ik heb gezien wat er afwijkt en wil toch importeren" (zonder vinkje melding "Zet eerst het vinkje als je toch wilt importeren."); jaar met boekingen: knop "Vervang alle boekingen van <jaar>" → `dialog.venster` "Alle boekingen van <jaar> vervangen?" met `dl` (Nu: <m> · Na import: <n>), "Dit kun je niet ongedaan maken.", "Annuleren" (focus) en "Vervangen"; afgesloten jaar: geen knop, wel de hele voorvertoning. Bij bevestigen hoeft het bestand niet opnieuw gekozen te worden.
4. **Afwijkende indeling** (criterium 5), in plaats van de voorvertoning: h2 "Dit bestand heeft een andere indeling" (focus), `.melding` "Er is niets opgeslagen. Dit klopt niet met de indeling die de import verwacht:" en een `ul` met per tabblad of plek één regel ("Tabblad <naam> ontbreekt.", "<Maand>: cel D1 (jaar) is leeg.", "<Maand>: er staan geen boekingen vanaf rij 17.", "<Maand>: geen somrij gevonden onder de boekingen.", "<Maand>, kolom S, rij 20: hier staat tekst in plaats van een bedrag."); nooit een bedrag of omschrijving. Daaronder "Stuur Carst een schermafdruk van deze lijst. Dan wordt de import aangepast." en `.knop` "Kies een ander bestand"; geen importknop.
5. **Na importeren:** tab Overzicht `#overzicht/<jaar>`, jaarkeuze op het jaar, focus op de kop "Overzicht", status "Boekjaar <jaar> is geïmporteerd: <n> boekingen." (met overgeslagen rijen erachter: "<r> rijen zijn niet opgeslagen; zie de voorvertoning."; met boekingen waarvan de datum is aangepast, ronde 3: "Pas in Boekingen de datum aan van <n> boeking(en): <maanden>."), Controle direct in beeld. Mislukt: "Het importeren is niet gelukt. Er is niets opgeslagen; probeer het opnieuw." (alles of niets).

**Besluiten hoofdsessie (29 dec.) op de open punten van de ontwerper:** (1) de import mag ook een jaar aanmaken dat ouder is dan het nieuwste, als dat jaar nog niet bestaat (bijv. 2026 importeren nadat 2027 via S7 is begonnen); een verschil met het beginsaldo van het jaar erna vangt de S3-controle (b) op. (2) Een geïmporteerd jaar wordt niet automatisch afgesloten; Carien sluit het zelf af onder Boekjaren. (3) Een rij waarvan de verdeling niet optelt wordt wel opgeslagen (met de melding en het vinkje). (4) Carst mag bij naam in de schermtekst staan (hij onderhoudt de site). (5) Tabnamen, kolomnamen en kolom H blijven aangenomen (V15) tot de eenmalige test. *(Bevestigd met de echte Excel, 30 dec.)* (6) **Bevestigd door de hoofdsessie (30 dec.):** bij import in een bestaand jaar worden rekeningnummer en beginsaldo uit het bestand overgenomen; het scherm noemt een ander beginsaldo.

### Ontwerpcriteria S5

- **O42** Rol `schrijven` heeft "Importeer uit Excel" in "Boekjaren" en in de lege staat de link "Of importeer een boekjaar uit je Excel" (44 px); O32 blijft gelden. Op 360 px breken de drie knoppen in `.acties` af zonder horizontaal scrollen. Rol `lezen` heeft geen knop, link of uploadveld; `#import` brengt hem naar Overzicht.
- **O43** Op 390 × 844 staan na het openen van `#import` de h2, de LET OP, het bestandsveld en "Bekijk de voorvertoning" zonder scrollen in beeld. De LET OP heeft de tekst van punt 2 en blijft tot de eenmalige test (Voorwaarden 5) in het Verloop staat; weghalen is een eigen kleine wijziging.
- **O44** Fouten in het bestandsveld (geen bestand, geen xlsx, > 5 MB) onder het veld volgens O18 met de teksten van punt 2; er wordt dan niets verstuurd; de servercontrole op de zip-handtekening geeft dezelfde tekst.
- **O45** De voorvertoning volgt punt 3: per maand aantal en "Klopt"/"Wijkt af" als tekst, bij afwijking beide eindsaldi (O13); elke overgeslagen of afwijkende rij staat bij zijn maand met "<Maand>, rij <nr>" en het gevolg, niets valt stil weg; maandlinks focussen de maandkop binnen 1 s; 360/390 kaarten zonder horizontaal scrollen; desktop tabel met `caption` en `th scope` (O21).
- **O46** Bij een verschil pas opslaan met het vinkje; vervangen alleen via `dialog.venster` met "Annuleren" als standaardfocus (O22); afgesloten jaar wel voorvertoning, geen importknop; bij bevestigen niet opnieuw kiezen.
- **O47** Afwijkende indeling volgens punt 4: niets opgeslagen, geen importknop, elke regel noemt tabblad, cel, kolom of rij maar nooit een bedrag of omschrijving (e2e met een aangepaste fixture).
- **O48** Na importeren punt 5 (Overzicht op het jaar, focus, status, Controle in beeld).
- **O49** Schermafdrukken S5 (360, 390, 768, 1440; `schrijven`, plus Overzicht voor `lezen` zonder knop): upload leeg, upload met fout, bezig, voorvertoning "Alles klopt", voorvertoning met afwijkingen en rijmeldingen, vervangen met dialoog, afgesloten jaar, afwijkende indeling, Overzicht na importeren.

### Ontwerprichting S6 · Exporteren (website-ontwerper, 29 dec.)

1. **Tab Exporteren** (beide rollen gelijk, ook bij een afgesloten jaar): `.balkje` (kop "Exporteren" + Boekjaar, O23); zo nodig "Je kijkt mee (alleen lezen)" of O16; hulp "Download de administratie als Excel voor de accountant: een tabblad per maand en de tab OB Aangifte. De opmaak is eenvoudiger dan in je oude Excel en de tabbladen Q1–Q4 Belastingdienst ontbreken."; daarna `.factuur-form` (max. 720 px). De plaatshouderzin verdwijnt.
2. **Periode:** `fieldset` met `legend.veld` "Periode", keuzerondjes onder elkaar (`.segmenten.onder-elkaar`, 48 px per keuze): "Heel <jaar> (januari–december)" (standaard), "1e kwartaal (januari–maart)" … "4e kwartaal (oktober–december)"; lopend kwartaal "(loopt nog)"; nog niet begonnen kwartalen staan er niet (`kwartaalStand`, O40). Bestaat het gekozen kwartaal niet in een ander jaar, dan terug naar "Heel <jaar>".
3. **Samenvatting en knop:** `dl.gegevens` "Bestand" (`administratie_LUX-Mini_<jaar>.xlsx` of `…_<jaar>_Q<n>.xlsx`, `overflow-wrap: anywhere`, wisselt mee) en "Boekingen" (aantal in de periode). Jaar zonder boekingen: hulp "Er zijn nog geen boekingen in <jaar>. Het bestand heeft dan lege maandtabbladen." (exporteren mag). Knop `.knop-hoofd` "Download Excel" (tijdens maken uit met "Bezig met maken…"); daarna `#export-status` (`role="status"`, zichtbaar) "Excel gedownload: <bestandsnaam>."; mislukt `.melding` "Het bestand kon niet worden gemaakt. Probeer het opnieuw." (zonder opslag de bestaande 503-zin).
4. **Maandtabbladen** (namen volgens V15, dezelfde vaste cellen als de import): A1 "Boekjaar" (vet), D1 het jaar (notatie `0`); A3 "<Maand> <jaar>" (vet, 14 pt); A6 "Rekeningnummer", E6 IBAN (tekst); A8 "Beginsaldo", C8 bedrag; A10 "Eindsaldo" (vet), C10 formule (vet); lege rijen 2, 4, 5, 7, 9 en 11–14 6 pt hoog. Rij 15 groepskoppen (alleen in de eerste cel, niet samengevoegd): D "Bank", F "Kas", I "Btw", K "Rubrieken", AB "Controle". Rij 16 kopregel (vet, terugloop, 30 pt, vulling `#E0E6E7`, onderrand dun): A "Datum", B "Dagafschrift", C "Omschrijving", D en F "Ontvangen", E en G "Uitgegeven", H "Btw-code", I "Af te dragen", J "Voorbelasting", N en P leeg, rubriekkolommen met code en naam op twee regels ("1300" / "Verkopen", namen uit de rubriekentabel; K/L 510 storting/opname, Q/R 1500 ontvangen/betaald), AB/AC/AD "Controle ontvangen"/"Controle uitgegeven"/"Controle totaal". Vanaf rij 17 de boekingen; direct eronder de somrij met A "Totaal" (vet), bedragen vet, bovenrand dun (dezelfde markering waaraan S5 de somrij herkent: round-trip). Geen bladbeveiliging.
5. **Notatie, vastzetten, breedtes:** bedragen `#,##0.00;-#,##0.00` (geen €-teken per cel); lege invoercellen leeg; I en J tonen 0 als leeg (`#,##0.00;-#,##0.00;""`); AB–AD en de somrij tonen 0,00; datums als datumgetal `dd-mm-yyyy`; H geheel getal. Vastzetten rijen 1–16 en kolommen A–C (`xSplit 3`, `ySplit 16`, linksboven D17), cursor A17. Breedtes (tekens): A 11, B 12, C 40, D–G 12, H 9, I–J 12, K–M 12, N en P 2, O 12, Q–AA 12, AB–AD 12. Standaardletter van Excel.
6. **Tab OB Aangifte** (laatste tab): A1 "OB Aangifte <jaar>" (vet, 14 pt); rij 3 kop (vet, grijsblauw) B–E "1e kwartaal" … "4e kwartaal", F "Heel <jaar>"; rijen 4–7 "1a omzet", "1a btw", "5b voorbelasting", "Saldo (positief = te betalen, negatief = terug te vragen)" met formules naar de maandtabs (volgorde O39); A9 "Facturen tellen hier niet mee."; breedtes A 44, B–F 14. Kwartaalexport opent op het eerste maandtabblad van dat kwartaal, jaarexport op januari. Documenteigenschappen zonder naam of e-mail van wie exporteert.

### Ontwerpcriteria S6

- **O50** Op 390 × 844 staat "Download Excel" na het openen van Exporteren zonder scrollen in beeld, ook met "Je kijkt mee" of O16; op 360/390/768/1440 niets horizontaal en de bestandsnaam binnen de kolom.
- **O51** Periode in fieldset met legend, onder elkaar, 48 px per keuze, "Heel <jaar>" standaard; lopend kwartaal "(loopt nog)", geen niet-begonnen kwartalen; na een jaarwissel blijft het `<select>` (O23) en springt een ongeldige keuze naar heel jaar.
- **O52** Rol `lezen` en een afgesloten jaar krijgen hetzelfde scherm met werkende download (O15, O16); status en foutmelding volgens punt 3; focus blijft op de knop.
- **O53** Maandtabblad volgens punt 4: vaste cellen D1, E6, C8, C10, kopregel rij 16 met codes en namen, boekingen vanaf rij 17, somrij "Totaal" direct eronder, geen samengevoegde cellen (unit-test op `sheet*.xml`).
- **O54** Notaties, vastzetten (D17) en breedtes volgens punt 5 (unit-test op `styles.xml`, `<pane>` en `<cols>`); het jaar toont als 2026, een datum als datum.
- **O55** OB Aangifte volgens punt 6; het actieve tabblad volgt de periode; geen persoonsgegevens in `docProps`.
- **O56** Carst of de accountant bekijkt een export uit de testmodus in Excel en LibreOffice: zonder herstelmelding, kop blijft staan bij scrollen, geen `#####` bij € 12.345,67 (bevestiging in het Verloop, naast criterium 8).
- **O57** Schermafdrukken S6 (360, 390, 768, 1440; beide rollen): heel jaar, kwartaal (loopt nog), afgesloten jaar, leeg jaar, bezig en fout.

Verdeling: S5 = Ontwerprichting S5 punt 1–5 en O42–O49 (+ O2, O7, O13, O15, O18, O20–O23, O32). S6 = Ontwerprichting S6 punt 1–6 en O50–O57 (+ O13, O15, O16, O21–O23). Volgorde: eerst S6 bouwen (export levert de round-trip-fixture voor S5) is toegestaan; de pull requests blijven gescheiden.

### Ontwerprichting S6 · herzien naar de echte Excel (website-ontwerper, 30 dec.; vervangt punt 4–6 en O53–O55 hierboven)

**Hulpregel punt 1 wordt:** "Download de administratie als Excel voor de accountant, met dezelfde tabbladen als je Excel: een tabblad per maand, OB Aangifte en Q1–Q4 Belastingdienst. De Q-tabbladen zijn eenvoudiger: alleen de bedragen, zonder het formulier en de afbeeldingen." Met kasboekingen in de periode een tweede `.hulp`: "Net als je Excel rekent het eindsaldo in het bestand alleen de bank. In Overzicht tellen kasboekingen nog mee tot bank en kas apart worden getoond." Punt 2 en 3 blijven.

**4. Maandtabbladen** (indeling van de echte Excel, V15 bevestigd 30 dec.)
- Tabbladen: `Jan` … `Dec`, `OB Aangifte`, `Q1 Belastingdienst` … `Q4 Belastingdienst`. Een kwartaalexport heeft alleen de Q-tab van dat kwartaal. Geen tabkleuren, samengevoegde cellen, bladbeveiliging, voorwaardelijke opmaak of afbeeldingen.
- Kop: C1 "Lux mini"; D1 het jaar (Jan getal, Feb–Dec `=Jan!$D$1`, notatie `0`); E3 "Periode"; E4 `="01-mm-"&D1&" t/m <laatste dag>-mm-"&D1` (juiste laatste dag, ook 29 februari); E5 "Rekeningnummer"; E6 IBAN als tekst in groepen van vier; C7 "Beginsaldo"; C8 Jan bedrag, Feb–Dec `=<vorige tab>!C10`; C9 "Eindsaldo"; C10 `=C8+E8-E10`; E7 "Totaal bij (EUR)", E8 `=D<somrij>`; E9 "Totaal af (EUR)", E10 `=E<somrij>` (saldo alleen bank, zoals de Excel).
- Legenda: I8 "1= af te dragen 21%", I9 "2= voorbelasting 21%", I10 "0= tarief 0%"; K8 "Verkopen", K9 "Inkopen en kosten", K10 "Belasting, onderwijs, verzekeringen, postdiensten, kinderopvang, kansspelen". Rij 2, 11, 12, 13 leeg.
- Rij 14: D "Bank", F "Kas", I 1, J 2, K "Prive", M "Verkopen", O "Inkopen", Q "Omzetbelasting", S "Kosten". Rij 15 (notatie `0`): D 1100, F 1000, I "Af te dragen", J "Voorbelasting", K 510, M 1300, O 1400, Q 1500, S–AA 4000–4800. Rij 16: A "datum", B "dagafschr.", C "omschrijving", D/F "ontvangsten", E/G "uitgaven", K "storting", L "opname", M "ontvangsten", O "uitgaven", Q "ontvangen", R "betaald", S "verzekering", T "porto", U "bedrijfsben.", V "rente/bank", W "km vergoed", X "kantoorkstn", Y "communicatie", Z "representatiekstn", AA "overige kstn", AB–AD "Controle=0"; H, N, P leeg.
- Boekingen vanaf rij 17, op datum; per rij I `IF(H=1,D/121*21,0)`, J `IF(H=2,E/121*21,0)`, AB `(D+F)-(K+M+Q)`, AC `(E+G)-(L+O+R+SUM(S:AA))`, AD `AB+AC`, steeds naar de eigen rij. Somrij direct eronder: `=SUM(X17:X<laatste>)` in D t/m AD (niet in H, N, P), zonder "Totaal". Lege maand: één lege rij 17 en de somrij op rij 18 (`=SUM(D17:D17)`).
- Kwartaalexport: maanden buiten het kwartaal zonder boekingen; C8 van de eerste maand van het kwartaal is een vast bedrag (het banksaldo op de 1e van die maand); maanden buiten het kwartaal krijgen in C3 "Niet in deze export (alleen het <n>e kwartaal)."

**5. Notatie, opmaak, vastzetten, breedtes**
- Bedragen `"€" #,##0.00` (C8, C10, E8, E10, D–G, I–M, O, Q–AD, somrij); datums `d/mm/yy`; D1, rij 15 en H `0`; E6 tekst; I, J, AB–AD tonen € 0,00.
- Standaardletter van Excel, 11 pt; geen kleur voor negatief. C1 vet 14 pt; rij 14–16 (A–AD) vet op grijsblauw `#E0E6E7` met dunne onderrand onder 16; C10, E8, E10 vet; somrij vet met dunne bovenrand.
- Vastzetten rij 1–16 en kolom A–C (`xSplit 3`, `ySplit 16`, linksboven D17), cursor A17.
- Breedtes (tekens): A 9, B 11, C 40, D–G 13, H 5, I–M 13, N 2, O 13, P 2, Q–Y 13, Z 18, AA–AD 13.

**6. OB Aangifte en Q1–Q4**
- OB Aangifte rij 4–15 = jan–dec: H `=<Tab>!M<somrij>`, I `=H/1,21`, K `=I*0,21`, M `=<Tab>!I<somrij>` (ter info), Q `=<Tab>!J<somrij>`, S `=K-Q`; U4–U7 "1e kwartaal" … "4e kwartaal", W4–W7 `=SUM(S4:S6)` … `=SUM(S13:S15)`. H1 "OB Aangifte <jaar>" (vet 14 pt); rij 3 kop (vet, grijsblauw): G "Maand", H "Verkopen", I "Omzet", K "Btw 21%", M "Af te dragen", Q "Voorbelasting", S "Saldo", U "Kwartaal", W "Te betalen"; G4–G15 maandnamen; H17 "Facturen tellen hier niet mee."; notatie `"€" #,##0.00`; breedtes A–F 2, G 11, H–S 13 (lege tussenkolommen J, L, N, O, P, R 2), T 2, U 13, V 2, W 13. **Het oude blok links (C3–F27) komt niet mee.**
- Q<n> Belastingdienst: B2 "Omzetbelasting <n>e kwartaal <jaar>" (vet 14 pt); B3 de periode ("1 januari t/m 31 maart <jaar>" enz.); rij 5 kop (vet, grijsblauw) D "Omzet", E "Omzetbelasting"; rij 6 B "1a Leveringen/diensten belast met hoog tarief", D `=SUM('OB Aangifte'!I<r>:I<r+2>)`, E `=SUM('OB Aangifte'!K<r>:K<r+2>)`; rij 8 B "5b Voorbelasting", E `=SUM('OB Aangifte'!Q<r>:Q<r+2>)`; rij 10 (vet, dunne bovenrand) B `=IF(E6-E8>0,"Totaal te betalen",IF(E6-E8<0,"Totaal terug te vragen","Niets te betalen of terug te vragen"))`, E `=ABS(E6-E8)`; B12 "Berekend uit tab OB Aangifte. Facturen tellen hier niet mee."; notatie `"€" #,##0.00`; breedtes A 2, B 46, C 2, D 14, E 14. Geen afbeeldingen, logo of huisstijl van de Belastingdienst; niet afgerond op hele euro's.
- Jaarexport opent op `Jan`, kwartaalexport op `Q<n> Belastingdienst`. `workbook.xml` met `<calcPr fullCalcOnLoad="1"/>`; documenteigenschappen zonder naam of e-mail; functienamen in het Engels.

**Ontwerpcriteria (vervangen O53–O55):**
- **O53** Elk maandtabblad volgt punt 4 (unit-test op `sheet*.xml`: tabnamen en volgorde; C1, D1, E3/E4 met juiste laatste dag (ook schrikkeljaar), E5/E6, C7–C10, E7–E10 alleen bank, legenda; rij 14–16 letterlijk; boekingen vanaf rij 17 met I, J, AB–AD naar de eigen rij; somrij direct eronder (lege maand rij 18); geen samengevoegde cellen of afbeeldingen).
- **O54** Notaties, opmaak, vastzetten (D17) en breedtes volgens punt 5 (unit-test op `styles.xml`, `<pane>`, `<cols>`); het jaar staat als 2026, een code als 1300, een datum als 5/01/26, een bedrag als € 1.234,56; geen `#####` bij −€ 12.345,67.
- **O55** OB Aangifte en Q-tabs volgens punt 6: H–S per maand in rij 4–15, W4–W7, geen blok C3–F27; Q-tabs met 1a, 5b en totaal als formules; na herberekening in LibreOffice zijn W4–W7 en E10 van de Q-tab gelijk aan het btw-saldo per kwartaal in de app (S4); kwartaalexport alleen zijn eigen Q-tab en opent daarop, jaarexport op `Jan`; geen persoonsgegevens in `docProps`.

**Besluiten hoofdsessie (30 dec.) op de open punten van de ontwerper:**
1. **Opgeslagen waarden:** de export schrijft bij elke formule ook de waarde die de Worker zelf uit dezelfde boekingen berekent (in centen, afgerond zoals de Excel), naast `fullCalcOnLoad`. Zo is de download direct leesbaar in voorbeeldweergaven en direct weer te importeren (round-trip met S5: de import van een export geeft dezelfde boekingen en "Klopt" voor alle maanden). Dit vervangt het verbod op opgeslagen waarden in S6 criterium 3.
2. **Vergelijking eindsaldo:** C10 wordt vergeleken met het banksaldo (`saldi-basis.js`, zoals de import), niet met het saldo bank + kas van Overzicht (tot S3b).
3. **Omvang en LET OP van S6:** de export heeft nu wel Q1–Q4 (eenvoudig); V16 wordt: de accountant bevestigt dat deze export (met eenvoudige Q-tabs) volstaat.

### Vergelijking met de echte Excel 2026 (hoofdsessie, 30 dec.; besluiten Carst 30 dec.)

Carst deelde op 30 dec. de echte `administratie_LUX-Mini_2026.xlsx` in de chat. Het bestand en zijn bedragen, omschrijvingen en IBAN komen **nooit** in de repo, tests of briefs; hieronder alleen de indeling (geen gegevens).

**V15 bevestigd (indeling):**
- Tabbladen `Jan` `Feb` `Mrt` `Apr` `Mei` `Jun` `Jul` `Aug` `Sep` `Okt` `Nov` `Dec`, daarna `OB Aangifte` en `Q1 Belastingdienst` … `Q4 Belastingdienst`.
- C1 "Lux mini"; D1 het jaar (in Jan een getal, in Feb–Dec de formule `=Jan!$D$1` met opgeslagen waarde); E3 "Periode", E4 `="01-01-"&D1&" t/m 31-01-"&D1`; E5 "Rekeningnummer", E6 IBAN (tekst met spaties); C7 "Beginsaldo", C8 bedrag (Jan een getal, Feb–Dec `=<vorige maand>!C10`); C9 "Eindsaldo", C10 `=C8+E8-E10`; E7 "Totaal bij (EUR)", E8 `=D<somrij>`; E9 "Totaal af (EUR)", E10 `=E<somrij>`; legenda I8–I10 ("1= af te dragen 21%", "2= voorbelasting 21%", "0= tarief 0%") en K8–K10 ("Verkopen", "Inkopen en kosten", "Belasting, onderwijs, verzekeringen, postdiensten, kinderopvang, kansspelen").
- Rij 14 groepskoppen: D "Bank", F "Kas", I 1, J 2, K "Prive", M "Verkopen", O "Inkopen", Q "Omzetbelasting", S "Kosten". Rij 15 codes: D 1100, F 1000, I "Af te dragen", J "Voorbelasting", K 510, M 1300, O 1400, Q 1500, S–AA 4000–4800. Rij 16 kolomnamen: A "datum", B "dagafschr.", C "omschrijving", D/F "ontvangsten", E/G "uitgaven", K "storting", L "opname", M "ontvangsten", O "uitgaven", Q "ontvangen", R "betaald", S "verzekering", T "porto", U "bedrijfsben.", V "rente/bank", W "km vergoed", X "kantoorkstn", Y "communicatie", Z "representatiekstn", AA "overige kstn", AB–AD "Controle=0". H (btw-code) heeft geen kop.
- Boekingen vanaf rij 17; de somrij is de eerste rij met `=SUM(D17:D…)` in D (per maand een andere rij, 55–67), zonder "Totaal"-tekst. Formules per rij in I, J, AB–AD zoals V12.
- Notaties: bedragen `"€" #,##0.00`, datum `d/mm/yy`.
- **Saldo:** E8/E10 tellen alleen de bank (D/E); kas (F/G) zit niet in het eindsaldo. In 2026 is kas niet gebruikt.
- **OB Aangifte:** per maand rij 4–15 (jan–dec): H = Verkopen M van de maand, I = H/1,21 (omzet), K = I × 0,21 (btw), M = I van de maand (af te dragen, ter info), Q = J van de maand (voorbelasting), S = K − Q; W4–W7 = som S per kwartaal ("1e kwartaal" … in U4–U7). Het blok links (C3–F27) is een oudere rekenwijze en wordt niet gebruikt voor de aangifte. Dit is precies de rekenwijze van S4.
- **Q1–Q4 Belastingdienst:** een nagebouwd aangifteformulier met 1a omzet (= som I OB) en 1a btw (= som K OB), 5b voorbelasting (= som Q OB) en "Totaal te betalen/ontvangen" (btw − voorbelasting); verder vaste tekst en twee afbeeldingen.

**Uitkomst van de test met de echte Excel** (de S5-import en S4-btw van branch `wijziging/beheer-import`, lokaal buiten de repo):
- De import weigerde het bestand eerst: in één rij staat tekst in een bedragkolom (D). Na het weghalen van die ene cel: alle 12 tabbladen gelezen, 103 boekingen, januari–mei eindsaldo exact gelijk aan C10.
- Vanaf juni wijkt het eindsaldo af door één rij met een onleesbare datum (jaar 1900) die de import oversloeg.
- Twee rijen waarvan de verdeling niet optelt en één rij zonder bedrag in D–G worden goed gemeld.
- Btw: 1a omzet en 1a btw per kwartaal exact gelijk aan OB Aangifte; Q3 en Q4 helemaal gelijk. Q1 wijkt af doordat in de Excel één voorbelastingformule (kolom J) naar de verkeerde rij verwijst (de app rekent hier goed); Q2 wijkt alleen af door de overgeslagen rij met de foute datum.
- Fouten in de Excel zelf (gemeld aan Carst, niet in de repo): een J-formule naar de verkeerde rij, `#REF!` in enkele J/I-formules (zonder gevolg), vaste getallen in plaats van formules in enkele controlecellen, somrij V telt vanaf rij 16, in november ontbreekt de somformule in Z.

**Besluiten Carst (30 dec., chat):**
1. **Bank en kas apart:** de app toont een banksaldo (gelijk aan de Excel en het bankafschrift) en een apart kassaldo; de export rekent zoals de Excel (E8/E10 bank). Eigen story na S5 (S3b), met een beginsaldo kas (standaard € 0,00).
2. **Onleesbare datum of datum buiten het boekjaar bij import:** opslaan op de 1e van de maand van het tabblad, met de melding "<Maand>, rij <nr>: de datum is niet te lezen of valt buiten <jaar>. Opgeslagen op 1 <maand> <jaar>; pas de datum aan in Boekingen." (vervangt S5 criterium 3 voor dit geval; zo blijven de saldi gelijk aan de Excel).
3. **Q-tabs in de export:** ja, een eenvoudige versie per kwartaal (1a omzet, 1a btw, 5b voorbelasting, totaal te betalen/terug te vragen, met formules naar OB Aangifte), zonder de afbeeldingen.

**Besluit hoofdsessie (30 dec.):** tekst in een bedragkolom (D–G) blokkeert de import niet meer; de cel telt als leeg en de rij krijgt de melding "<Maand>, rij <nr>: in kolom <K> staat tekst in plaats van een bedrag; die tekst is niet overgenomen." (tekst in een rubriekkolom idem). Alleen als een rij daardoor geen bedrag meer heeft geldt de bestaande regel "geen bedrag in de kolommen D tot en met G".

**Gevolg voor S6:** de export volgt de echte indeling hierboven (cellen, rijen 14–16, tabnamen, notaties, OB Aangifte in kolommen H–W met W4–W7, plus Q1–Q4 eenvoudig) in plaats van Ontwerprichting S6 punt 4–6; de formules worden per rij correct gezet (de fouten van de Excel komen er niet in). De ontwerper werkt punt 4–6 daarop bij.

## S8 · ING-bankafschrift importeren *(later, niet in release 1)*

**Als** Carien **wil ik** mijn ING-afschrift inlezen **zodat** ik bankboekingen niet over hoef te typen.
Globale criteria (worden in een eigen brief uitgewerkt): CSV- of CAMT.053-bestand van ING; voorstel per regel met rubriek en btw-code, Carien bevestigt; geen dubbele boekingen; het bestand wordt niet bewaard.

## S9 · Bonnetje bij een boeking *(later, niet in release 1)*

**Als** Carien **wil ik** een foto van een bonnetje bij een boeking bewaren **zodat** de accountant het bewijs heeft.
Globale criteria (eigen brief): opslag in Cloudflare R2 (EU), alleen via de beheer-API met dezelfde rollen; bewaartermijn volgens de fiscale bewaarplicht (navragen bij de accountant).

---

## Ontwerprichting (website-ontwerper)

1. Rustige huisstijl, maar een werkplek: zelfde kleurvariabelen en letters (--inkt, --wit, --grijsblauw, --terracotta, --salie; --sans voor alle tekst, --serif alleen voor paginatitel en kopjes). Witte achtergrond, inkt als tekst; terracotta alleen als accent (hoofdknop "Boeking opslaan" met inkt erop, actieve tab). Geen intro, pagina-overgang, kleurlaag .achtergrond, collage, vaste balk .balk, menu over het hele scherm, smooth scroll of opkomen; main.js niet laden, eigen beheer.css en beheer.js, noindex. Echte knoppen mogen hier (de pijl-linkregel geldt voor de site). Veldlabels 16 px, niet de 11 px-kapitalen van .formulier label.
2. Schermen en volgorde: kopregel met logo (donker), "Administratie", jaarkeuze, naam ingelogde + "Uitloggen". Drie tabs: Boekingen (start; "+ Nieuwe boeking" bovenaan, boekingen per maand nieuwste eerst met begin- en eindsaldo), Overzicht (maandsaldi, kwartalen met 1a omzet/btw, 5b voorbelasting, te betalen/terug, controle), Exporteren (kwartaal of jaar). "Nieuw boekjaar" en "Importeren" onder Overzicht achter eigen knop met bevestiging. *(Sinds de facturen: vier tabs, Facturen is de start; factuurbrief O1.)*
3. Mobiel invoeren (390 px), één kolom: Ontvangen/Uitgegeven (twee grote keuzeknoppen); bedrag; datum (vandaag); omschrijving; rubriek (laatst gebruikt); btw-code volgt uit rubriek, zichtbaar als uitleg, aanpasbaar via "Wijzig"; bank of kas (laatst gebruikt); dagafschrift-nr ingeklapt onder "Meer". "Opslaan" sticky onderaan. Na opslaan "Opgeslagen" + "Nog een boeking". Desktop: tabel; mobiel: kaarten (omschrijving en bedrag op één regel, daaronder datum, rubriek, btw), geen horizontaal scrollende tabel.
4. Bedragen: € 1.234,56; uitgegeven met − en aparte kolom of label "uit", kleur nooit enige signaal; rechts uitgelijnd, tabular-nums; inputmode="decimal", komma en punt; na verlaten netjes € 12,50.
5. Rollen: accountant ziet dezelfde schermen zonder toevoegen/wijzigen/verwijderen/nieuw boekjaar/import (niet uitgeschakeld in beeld, gewoon weg), vaste regel "Je kijkt mee (alleen lezen)". Oude boekjaren: "Boekjaar 2026 is afgesloten. Je kunt het bekijken en exporteren."
6. Fouten bij het veld in gewone taal met wat te doen ("Vul een bedrag in, bijvoorbeeld 12,50"); invoer blijft staan; verwijderen met bevestiging die de boeking noemt; lege maand/jaar met korte zin en volgende stap; WCAG 2.1 AA, volledig toetsenbord.

Advies ontwerper: testmodus met vaste rol (schrijven en lezen) en voorbeeldgegevens, zodat `scripts/schermafdrukken.py` en de e2e-tests de beheerschermen kunnen fotograferen en toetsen. (Opgenomen als R14–R17.)

### Nog te leveren door de ontwerper (aangevuld door de planner, 29 dec.)

De planner heeft hier geen ontwerpkeuzes ingevuld. De hoofdsessie vraagt de ontwerper (rol 1) om:
- **Vóór S2:** *geleverd 29 dec. (O3 aangepast, O23–O27, lege staat)* — (a) bevestigen dat O3 binnen de tab Boekingen geldt nu Facturen de standaardtab is; (b) de zin voor "nog geen boekjaar" (S2 criterium 10, live tot S7); (c) de plek en vorm van de jaarkeuze naast de vier tabs op 360–390 px.
- **Vóór S5:** de schermen voor upload, voorvertoning en "afwijkende indeling" (S5 criterium 5), en of de LET OP ook in beeld staat.
- **Vóór S6:** het Exporteren-scherm (keuze kwartaal/jaar, afgesloten jaar) en de opmaak van de xlsx (S6 criterium 4).

### Ontwerpcriteria

- **O1** Geen intro, overgang, kleurlaag, balk of collage op /beheer; main.js niet geladen; meta robots noindex; niet in sitemap.
- **O2** Alleen kleuren uit style.css-variabelen; 4,5:1 tekst, 3:1 rand/focus; nergens wit op terracotta onder 24 px (hoofdknop inkt op terracotta).
- **O3** Na inloggen staat tab Facturen open (factuurbrief O1). Na het openen van tab Boekingen staat "+ Nieuwe boeking" op 390 × 844 zonder scrollen in beeld, ook met de regel "Je kijkt mee" of "Boekjaar … is afgesloten" erboven; zelfde vorm en plek als "+ Nieuwe factuur" (`.knop.knop-hoofd`, rechts in `.balkje` naast de paneelkop; op 360 px eronder als hij niet past); geen autofocus (focus blijft op de tab). Bij rol `lezen` en bij een afgesloten boekjaar geen knop. *(Bevestigd door de ontwerper, 29 dec.)*
- **O4** Tabs Boekingen · Overzicht · Exporteren op elke breedte op één regel, min. 44 px hoog, actieve tab aria-current="page" (of aria-selected bij echte tabs). *(Nu vier tabs met aria-selected; factuurbrief O1.)*
- **O5** Kwartaal toont precies, in aangiftevolgorde: 1a omzet, 1a btw, 5b voorbelasting, "Te betalen" of "Terug te vragen"; op 390 px zonder horizontaal scrollen.
- **O6** Controle bovenaan Overzicht: "Alles klopt" met vinkje en tekst, of melding met wat/welke maand + link; nooit alleen kleur.
- **O7** Invulscherm 390 px één kolom zonder horizontaal scrollen; alle tikdoelen ≥ 44×44; veldtekst en labels ≥ 16 px; zoom niet geblokkeerd.
- **O8** Bedragveld numeriek toetsenbord met komma; "12,5", "12.50" en "€ 12,50" → € 12,50.
- **O9** Nieuwe boeking: datum vandaag, rubriek en bank/kas laatst gebruikt; btw-code direct bij kiezen rubriek met uitleg ("2 · voorbelasting 21%"), aanpasbaar zonder rubriek te wijzigen.
- **O10** Op 390×664 "Opslaan" altijd in beeld, ook met toetsenbord open; bedekt nooit een veld of foutmelding.
- **O11** Binnen 1 s "Opgeslagen" (role="status") met "Nog een boeking"; geen invoer verdwijnt zonder melding.
- **O12** Op 390 px elke boeking een kaart; regel 1 omschrijving en bedrag, regel 2 datum · rubriek · btw · bank/kas; hele kaart tikdoel; geen tabel breder dan scherm.
- **O13** Elk bedrag € 1.234,56, rechts uitgelijnd, tabular-nums; uitgaven met − of eigen kolom.
- **O14** Elke maand toont beginsaldo boven en eindsaldo onder, zonder uitklappen (één saldo over bank en kas, V4).
- **O15** Accountant: "Je kijkt mee (alleen lezen)", geen knoppen/links voor toevoegen, wijzigen, verwijderen, importeren of nieuw boekjaar; exporteren werkt.
- **O16** Afgesloten boekjaar: bovenaan "Boekjaar 2026 is afgesloten. Je kunt het bekijken en exporteren.", geen wijzigactie.
- **O17** Leeg jaar: alleen de zin "Nog geen boekingen in 2027."; de knop "+ Nieuwe boeking" staat al in de paneelkop (accountant: geen knop) *(bijgewerkt na de ontwerpgate S2, 29 dec.)*; lege maand: "Geen boekingen in maart" met saldi; nooit leeg scherm.
- **O18** Foutmelding direct onder veld, 16 px, met voorbeeld, aria-describedby, aria-invalid="true"; focus naar eerste fout; invoer blijft; netwerk-/serverfout: "Opslaan lukte niet. Je invoer staat er nog; probeer het opnieuw."
- **O19** Verwijderen vraagt bevestiging met naam en bedrag van de boeking; standaardfocus op "Annuleren".
- **O20** Nieuw boekjaar en Importeren tonen vóór bevestigen wat er gebeurt (beginsaldo uit eindsaldo vorig jaar; aantal gevonden boekingen per maand en of de controle klopt).
- **O21** axe 0 overtredingen op alle beheerschermen (desktop, tablet, mobiel); elk veld zichtbaar label; Ontvangen/Uitgegeven en bank/kas als keuzerondjes in fieldset met legend; tabellen met th scope en caption.
- **O22** Volledig met toetsenbord, logische tabvolgorde, focus altijd zichtbaar (2 px inkt, ≥ 3:1); focus keert terug na sluiten invulscherm/bevestiging; bij "minder beweging" alles hetzelfde.
- **O23** Jaarkeuze: `<select>` met zichtbaar label "Boekjaar" (`label.veld`, 16 px, 600), 48 px hoog, zo breed als de inhoud (ca. 200 px), rand als de factuurvelden; in de paneelkop van Boekingen, Overzicht en Exporteren, nooit in de tabrij en niet op Facturen. Het gekozen jaar geldt voor alle drie en blijft na herladen staan (hash, bijv. `#boekingen/2027`). Nieuwste jaar bovenaan; afgesloten jaar als tekst "2026 (afgesloten)"; standaard het lopende kalenderjaar als dat bestaat, anders het nieuwste; ook bij één boekjaar zichtbaar. Mobiel (≤ 760 px): eerst `.balkje` (kop + knop), direct daaronder Boekjaar, dan eventueel O16 en de maanden. Vanaf 761 px één rij in `.balkje`: kop, Boekjaar, knop rechts. Ander jaar kiezen: lijst wisselt zonder herladen, het `<select>` wordt niet opnieuw gemaakt (focus blijft, ook met pijltjes), statusmelding "Boekjaar 2026". Op 360, 390, 768 en 1440 px blijven de vier tabs op één regel, niets scrolt horizontaal. Zonder boekjaar geen jaarkeuze.
- **O24** Lijst per maand: kop h3 "December 2027" in `.groep-kop` (Display, 22 px), nieuwste maand bovenaan. Mobiel `.lijst-kaarten` (O12): bedrag en omschrijving 600, uitgaven met "−" en `.sr-only` "uitgegeven"; regel 2 datum · rubriek · "btw 2" · bank/kas (en dagafschrift-nr als ingevuld). Desktop `.lijst-tabel` met `caption` = de maand: Datum · Omschrijving · Rubriek · Btw · Bank/kas · Ontvangen · Uitgegeven (bedragen in `.n`-kolommen). Rol `schrijven`: kaart/rij één link naar `#boeking/<id>`; rol `lezen`: geen link, alle velden zichtbaar. In S2 alleen maanden met boekingen (lege maanden met saldi in S3, O17).
- **O25** Invulscherm zoals "Factuur maken": `.factuur-form`, één kolom max. 720 px; bovenaan "← Boekingen" (`.terug`) en kop "Nieuwe boeking" / "Boeking wijzigen"; Ontvangen/Uitgegeven (volle breedte, 48 px) en Bank/Kas als `.segmenten` in een fieldset met legend; velden 48 px met `label.veld`; btw-code als `.hulp` ("Btw-code 2 · voorbelasting 21%") met `.knop-tekst` "Wijzig" die de segmenten 0/1/2 met uitleg opent; dagafschrift-nr in `details.inklap` "Meer"; fouten als `.fout` (O18); `scroll-margin` als de factuurvelden (O10).
- **O26** Vaste balk `.vast` (sticky, boven het toetsenbord via `--toetsenbord`): links het bedrag kort ("Uit € 12,50" / "In € 12,50") met in dezelfde cel "Opgeslagen" (patroon `.balk-melding`, balk verspringt niet); rechts één knop: `.knop-hoofd` "Opslaan"; na opslaan staat op dezelfde plek `.knop` "Nog een boeking" (met focus), tot de volgende wijziging; dan komt "Opslaan" terug *(bijgewerkt na de ontwerpgate S2, 29 dec.)*; nooit "Verwijderen" in de balk. Na opslaan binnen 1 s "Opgeslagen"; statusmelding "Boeking opgeslagen: <omschrijving>, € 12,50."; `.knop` "Nog een boeking" krijgt de focus (Opslaan → Enter snel achter elkaar); op 390 × 664 melding en knop zonder scrollen in beeld; "Nog een boeking" opent een leeg formulier met datum, laatst gebruikte rubriek en bank/kas (O9).
- **O27** Verwijderen onderaan het wijzigscherm in een eigen `.apart`-blok als `.knop` "Verwijder boeking", ver van "Opslaan"; bevestiging `dialog.venster` met `dl` (omschrijving, datum, bedrag; O19); knoppen "Annuleren" (focus) en `.knop-hoofd` "Verwijderen"; daarna terug naar de lijst, statusmelding "Boeking verwijderd: <omschrijving>.", focus op de kop van de maand (of de paneelkop als de maand leeg is).
- **Lege staat "nog geen boekjaar"** (S2 criterium 10, live tot S7), in `.leeg-lijst` onder de paneelkop, zonder knop en zonder jaarkeuze. Rol `schrijven`: "Er is nog geen boekjaar. Zodra er een boekjaar is, kun je hier je boekingen invoeren." Rol `lezen`: "Er is nog geen boekjaar. Zodra er een is, zie je hier de boekingen." (In S7 komt erachter "Begin een boekjaar onder Overzicht.", pas als dat werkt.)
- **Schermafdrukken S2:** `scripts/schermafdrukken.py` maakt voor beide rollen `beheer-boekingen-…`, `beheer-boeking-nieuw-…` en de lege staat (`x-testopslag: leeg`).

---

## Bestanden (waarschijnlijk, over alle stories)
- `src/worker.js`, `src/beheer/api.js`, `src/beheer/opslag.js` (routes en opslag van boekingen en boekjaren)
- `src/beheer/` (nieuw): `boekingen.js` (validatie, S2), `saldi.js` (S3), `btw.js` (S4), `boekjaar.js` (S7), `import.js` (S5), `export.js` (S6), `zip.js` (S5/S6)
- `migrations/0003_…sql` alleen als een story dat echt nodig heeft
- `public/beheer/index.html`, `public/beheer/beheer.css`, `public/beheer/beheer.js`, nieuw `public/beheer/boekingen.js` (en eventueel `overzicht.js`, `exporteren.js`); `public/beheer/reken.js` hergebruiken
- `scripts/serveer.mjs`, `scripts/beheer-testopslag.mjs` (verzonnen boekjaren en boekingen), `scripts/schermafdrukken.py`, `scripts/maak-fixture.mjs` (S5)
- `tests/beheer-*.test.js`, `tests/fixtures/administratie-voorbeeld.xlsx` + `.json` (S5), `tests/e2e/beheer*.spec.js`
- `.github/workflows/controle.yml` (LibreOffice voor de round-trip in S6)
- `.gitignore` (uitzondering voor de fixture, S5), `CLAUDE.md` (Mappen), `docs/kwaliteit.md`, `docs/beheer.md`
- Vervallen: `scripts/maak-sjabloon.mjs` en `src/beheer/sjabloon/administratie-sjabloon.xlsx`

## Buiten scope
- ING-bankimport (S8) en bonnetjes (S9): latere releases, eigen brief.
- Rechtstreeks aangifte doen bij de Belastingdienst; de app toont alleen de bedragen.
- Een kopie van de huidige Excel (opmaak, vormen, afbeeldingen, tabbladen Q1–Q4 Belastingdienst) en een leeg sjabloon uit de herstelde kopie (vervallen, 29 dec.).
- Boekingen voorstellen of maken uit betaalde facturen, en facturen meetellen in de btw (factuurbrief, "Koppeling later").
- Wijzigingen aan de publieke pagina's, het contactformulier en de doorverwijzingen.
- Andere btw-tarieven dan 21% en 0% (9% komt in de Excel niet voor).
- Een link naar `/beheer` op de publieke site.

## Open vragen

### Blokkerend
- **V1 · Issues.** Opgelost: S1 #44, S2 #45, S3 #46, S4 #47, S5 #48, S6 #49, S7 #50 (stories S1–S7 akkoord Carst 7 nov.). De planner kon de issues in deze sessie niet lezen; de hoofdsessie legt de criteria naast #45–#50 en past de issues aan als de tekst (sjabloon, kopie van de Excel) daar nog de oude afspraak noemt.
- **V2 · Domein.** Opgelost (7 nov.).
- **V3 · Waarden van Carst.** Opgelost (29 dec., briefs 2026-12-29-beheer-d1 en -access).
- **V4 · Bank en kas.** Besluit Carst 7 nov.: één saldo over bank en kas samen, zoals de Excel.
- **V5 · E-mailadressen en rollen.** Adressen zet Carst zelf in Access en `BEHEER_ROLLEN`. Besluit Carst 7 nov.: een afgesloten boekjaar mag weer geopend worden door Carien en Carst (rol schrijven), met bevestiging; de accountant niet.
- **V10 · Btw-berekening Excel** (blokkeert S4 niet, de app volgt de Excel; wel vóór de eerste aangifte uit de app). De Excel rekent af te dragen btw (I) en voorbelasting (J) alleen over bankbedragen (D/E), niet over kas (F/G), en de aangifte-omzet uit Verkopen (M / 1,21), ongeacht de btw-code. Is dat zo bedoeld (accountant), of moet het anders? Daarbij (S4, 29 dec.): een *uitgave* op rubriek 1300 (bijv. geld terug aan een klant) telt nu niet mee in de omzet, omdat M in de Excel aan de ontvangstkant staat; moet zo'n terugbetaling de omzet verlagen?
- **V12 · Kolommen van de Excel.** Vastgelegd op 7 nov. (analyse van de herstelde kopie): A datum, B dagafschrift-nr, C omschrijving; D/E bank ontvangen/uitgegeven, F/G kas ontvangen/uitgegeven; I af te dragen, J voorbelasting; N en P lege tussenkolommen; AB = (D+F)−(K+M+Q), AC = (E+G)−(L+O+R+S..AA), AD = AB+AC; somrij = SOM per kolom; D1 jaar, E6 IBAN, C8 beginsaldo januari, C10 eindsaldo, boekingen vanaf rij 17. **Gewijzigd 29 dec.:** de Excel is voor de bouw niet meer beschikbaar; er komt geen leeg sjabloon. S5 en S6 bouwen op deze indeling; zie V15 voor wat niet is vastgelegd.
- **V15 · Wat niet in de brief staat (blokkeert S5 en S6, niet S2–S4 en S7).** Op 7 nov. is niet vastgelegd: (a) de namen van de maandtabbladen; (b) welke kolom welke rubriekcode heeft (vastgelegd is alleen M = Verkopen 1300 en de groepen in AB/AC); (c) in welke kolom de btw-code staat (D–H zijn invoer, H is vermoedelijk de btw-code, niet bevestigd); (d) wat er in rij 1–16 staat behalve D1, E6, C8 en C10, en hoe de tab OB Aangifte is ingedeeld. Een afleiding die past bij de formules (K/L = 510 storting/opname, M = 1300, O = 1400, Q/R = 1500 ontvangen/betaald, S–AA = 4000–4800) is **niet bevestigd** en wordt niet zonder controle gebouwd. Voorstel: Carst of Carien kijkt in de echte Excel en geeft alleen de tabnamen en de kopregel (codes per kolom, geen bedragen), of de hoofdsessie heeft die nog uit de analyse van 7 nov. Zonder antwoord bouwt de bouwer S5/S6 op de afleiding en vangt de eenmalige test (Voorwaarden 5) een afwijking op; de hoofdsessie beslist welke van de twee.
  **Besluit Carst 29 dec. (chat):** bouwen op de aangenomen kolomindeling (K/L = 510, M = 1300, O = 1400, Q/R = 1500, S–AA = 4000–4800); Carst of Carien doet de eenmalige test op de echte Excel (Voorwaarden 5).
- **V16 · Accountant en de eigen Excel (vóór echt gebruik van S6).** Volstaat een zelf opgebouwde Excel met dezelfde maandtabbladen, kolommen, codes en formules en een tab OB Aangifte, maar zonder de opmaak en de tabbladen Q1–Q4 Belastingdienst van de huidige Excel? Carst vraagt dit aan de accountant.

### Niet blokkerend (wel vóór de betreffende story)
- **V6 · Previews.** Previews hebben geen D1-binding en lege Access-waarden, dus beheer geeft daar 403. Beoordelen van beheerschermen gebeurt via de schermafdrukken uit de testmodus in het validatierapport. Wil Carst beheer toch op de preview zien, dan is een eigen preview-database met verzonnen gegevens nodig (eigen brief).
- **V7 · Migraties.** Carst past ze zelf toe (`npx wrangler d1 migrations apply luxmini-beheer --remote`, brief 2026-12-29-beheer-d1).
- **V8 · Accountant en export.** Besluit Carst 7 nov.: de accountant mag zelf exporteren, kwartaal en jaar.
- **V9 · Standaard btw-code per rubriek** (S2 gebruikt dit voorstel; altijd aanpasbaar). Voorstel uit het gebruik in 2026 (meest gebruikte code): Verkopen 1300 → 1; Inkopen 1400 → 2; Omzetbelasting 1500, Privé 510, Verzekering 4000, Porto 4100, Rente/bank 4300, Km-vergoeding 4400 → 0; Bedrijfsbenodigdheden 4200, Kantoorkosten 4500, Communicatie 4600, Representatie 4700, Overige 4800 → 2. Ter bevestiging door Carien/accountant.
- **V11 · Ruimte per maand.** Vervallen (29 dec.): de export bouwt elke maand met zoveel rijen als er boekingen zijn.
- **V13 · Teksten.** De korte zinnen in lege staten en meldingen komen uit de Ontwerprichting; nieuwe zinnen (nog geen boekjaar, afwijkende indeling, Exporteren) levert de ontwerper.
- **V14 · Back-up.** D1 heeft Time Travel (herstel tot een eerder moment). Is dat genoeg, of wil Carst daarnaast elke maand een export bewaren (buiten de repository)?
- **V17 · Eerste boekjaar live.** Tot S7 live is, kan Carien live geen boekjaar aanmaken, dus zijn S2–S4 live nog niet te gebruiken. Wil Carst dat eerder (bijv. om vanaf 1 januari 2027 te boeken), dan kan S7 direct na S2 of S3 komen (het eerste boekjaar heeft geen vorig eindsaldo nodig), of een eerste boekjaar in S2 meenemen. Zonder besluit blijft de volgorde S2 → S3 → S4 → S7 → S5 → S6.

## Verloop (S1)
| Stap | Wie | Uitkomst |
|---|---|---|
| Plannen | website-planner | Brief met journey "Administratie bijhouden", S1–S9 (release 1: S1–S7), ontwerprichting en O1–O22 van website-ontwerper (7 nov.) |
| Bouwen | website-bouwer | Ronde 1 (7 nov.): S1 gebouwd. Worker controleert `/beheer*` en `/api/beheer/*` zelf (Access-JWT RS256 met Web Crypto en JWKS-cache, aud/iss/exp/nbf, rol uit `BEHEER_ROLLEN`, Origin bij schrijven, headers R9); zonder team/AUD 403, zonder `BEHEER_DB` 503. Eerste scherm met kopregel, drie tabs en de regel voor rol lezen; migratie 0001; testmodus alleen in `serveer.mjs`; rooktest R15c; `docs/beheer.md`. Lokaal groen: `npm test` (92/92), sitecontrole (Gate 2, geen fouten) en Playwright zonder axe op desktop, tablet en mobiel (233 groen, 0 rood). `npm run check` als geheel kan lokaal niet groen worden. Alleen in CI: axe (ook `beheer-toegankelijkheid.spec.js`), WebKit/iPhone, Lighthouse en `wrangler deploy --dry-run` (de npm-registry is lokaal niet bereikbaar). |
| Bouwen | website-bouwer | Ronde 2 (7 nov.): kan-beter-punten controleur verwerkt (AKKOORD op 1b59889). `isBeheerPad` decodeert het pad (ook dubbel; `//` telt als `/`; niet te decoderen → beheerpad, dus 403); JWKS: na mislukt ophalen bij verlopen cache hooguit eens per minuut opnieuw; rooktest volgt een 301/302 naar hetzelfde pad op luxmini.nl en eist daarna 403 of de inlog van Access; CSP beheer met `base-uri 'none'` (Worker en `_headers`); commentaar `beheer.css` verwijst naar `tests/beheer-basis.test.js`. Lokaal groen: `npm test` (94/94), sitecontrole (geen fouten), `tests/e2e/beheer.spec.js` (21 groen, 17 overgeslagen per apparaat). |
| Controleren | website-controleur | AKKOORD — ronde 1 (1b59889): criteria 1–11 en R1–R19 (npm test 92/92, sitecontrole schoon, beheer-e2e 21 groen, publieke e2e 233 groen; aangepaste wrangler-test strenger); ronde 2 (a6cd484): vijf kan-beter-punten verwerkt (94/94). Voorwaarde: axe, WebKit, Lighthouse en dry-run groen in CI |
| Ontwerpgate | website-ontwerper | ONTWERP AKKOORD — kopregel, drie tabs (48 px, één regel tot 320 px), meekijkregel zonder schrijfknoppen en toetsenbordfocus kloppen; rolneutrale plaatshouders (V13) en focusrand paneel daarna verwerkt; nette 403-pagina naar S2 |
| Preview bekeken | Carst | |
| Live gezet (merge) | Carst | live (S1 en facturen werken sinds 29 dec.) |

## Verloop (S2, #45)
| Stap | Wie | Uitkomst |
|---|---|---|
| Plannen | website-planner | Brief bijgewerkt (29 dec.): volgorde S2 → S3 → S4 → S7 → S5 → S6, omvang S2 vastgelegd, S5 op de bekende indeling met fixture en LET OP, S6 als eigen opgebouwde xlsx met LET OP accountant, V11 vervallen, V15–V17 nieuw |
| Ontwerprichting | website-ontwerper | geleverd 29 dec.: O3 aangepast, O23–O27 en de lege staat (jaarkeuze in de paneelkop, niet in de tabrij) |
| Bouwen | website-bouwer | Ronde 1 (29 dec.): S2 gebouwd op `wijziging/beheer-boekingen`, zonder nieuwe migratie. Tab Boekingen (`public/beheer/boekingen.js`): lijst per maand (desktop tabel met `caption`/`th scope`, mobiel kaarten), jaarkeuze in de paneelkop (O23), invulscherm volgens O25, vaste balk met "Opgeslagen" en "Nog een boeking" (O26; na opslaan op de plek van Opslaan, omdat ze op 360 px niet naast elkaar passen), verwijderen met bevestiging (O27), lege staat zonder boekjaar, rol lezen en een afgesloten jaar zonder knoppen of links. Worker: `src/beheer/boekingen.js` (validatie, standaard btw per rubriek V9) en `boekingen-api.js` (rubrieken, boekingen; 422/409/403/503); `opslag.js`: boeking en verdeling in één batch met dezelfde voorwaarde in elk statement. Testopslag: lopend jaar open met verzonnen boekingen in drie maanden, jaar ervoor afgesloten, jaar erna leeg; `leeg` zonder boekjaren. Lokaal groen: `npm test` (278/278, waarvan 29 nieuw in `tests/beheer-boekingen.test.js`), sitecontrole (geen fouten), Playwright met Chromium op desktop, tablet, mobiel en iPhone-maat: `beheer.spec`, `beheer-factuur.spec`, `beheer-boekingen.spec` (198 groen), de stappen van `beheer-toegankelijkheid.spec` met een lege axe (56 groen), en `seo-veiligheid`, `kernpaden`, `plaatshouders`, `mobiel-ontwerp` (282 groen). Twee asserties op de oude plaatshouder "Hier komen de boekingen" (`beheer.spec.js`, `beheer-factuur.spec.js`) vervangen door een check op kop en jaarkeuze; verder zijn de factuurtests ongewijzigd. `npm run check` als geheel kan lokaal niet groen worden: alleen in CI draaien axe, WebKit/iPhone, Lighthouse en `wrangler deploy --dry-run`. |
| Bouwen | website-bouwer | Ronde 2 (29 dec.): kleine punten na controle en ontwerpgate: DELETE zonder `versie` → 422; alleen tekst telt als omschrijving, datum of bedrag (object/lijst → melding); kolom Rubriek op tablet breekt alleen tussen woorden en na "/" (vaste breedte 176 px); "Boekjaar 2025" bij een ander jaar alleen voorgelezen (sr-only); leeg jaar zonder tweede knop; 56 px boven "Verwijder boeking" en één lijn onder "Meer". Lokaal groen: `npm test` (279/279), `beheer-boekingen.spec` (66 groen in Chromium op desktop, tablet, mobiel en iPhone-maat). |
| Controleren | website-controleur | AKKOORD — S2-criteria en R1–R20 gecontroleerd (npm test 278/278, beheer-e2e 198 groen in Chromium, axe-stappen doorlopen met lege axe); vervangen plaatshouder-regel terecht, geen versoepeling; voorwaarde: axe, WebKit, Lighthouse en dry-run groen in CI |
| Ontwerpgate | website-ontwerper | ONTWERP AKKOORD — lijst, invulscherm, fouten, opgeslagen, wijzigen, bevestiging en lege staat kloppen voor beide rollen op 360–1440 px; 'Nog een boeking' op de plek van 'Opslaan' goedgekeurd (O26 bijgewerkt); kleine punten daarna verwerkt |
| Preview bekeken | Carst | validatierapport in de pull request |
| Live gezet (merge) | Carst | |

Latere stories (S3–S7) krijgen bij de start elk een eigen tabel Verloop onderaan deze brief.

## Verloop (S7, #50)
| Stap | Wie | Uitkomst |
|---|---|---|
| Plannen | website-planner / hoofdsessie | S7 naar voren gehaald (besluit Carst 29 dec., chat: direct na S2); criteria S7 1–6, besluiten hoofdsessie (eindsaldo in de Worker uit één gedeelde functie, negatief beginsaldo, IBAN eerste jaar uit Instellingen); IBAN is verplicht bij een nieuw boekjaar (nodig voor de export, S6) |
| Ontwerprichting | website-ontwerper | geleverd 29 dec.: Ontwerprichting S7 punt 1–5 en O28–O32 |
| Bouwen | website-bouwer | Ronde 1 (29 dec.): S7 gebouwd op `wijziging/beheer-nieuw-boekjaar` (bovenop S2), **zonder nieuwe migratie** (kolommen `iban`, `beginsaldo_cent`, `afgesloten` staan in `0001_beheer.sql`). Worker: `src/beheer/saldi.js` (gedeelde rekenmodule: eindsaldo = begin + ontvangen − uitgegeven, bank en kas samen), `boekjaar.js` (validatie; IBAN-controle en -melding van `factuur.js`; beginsaldo mag negatief, verplicht IBAN) en `boekjaar-api.js` (`GET /api/beheer/boekjaren[/voorstel\|/<jaar>]`, `POST /api/beheer/boekjaren`, `POST …/<jaar>/afsluiten\|heropenen`; 409 als het jaar bestaat, 422 als het niet het jaar na het nieuwste is, rol lezen 403); `opslag.js`: vorig jaar afsluiten en nieuw jaar aanmaken in één D1-batch met dezelfde voorwaarde in beide statements. Scherm: `public/beheer/overzicht.js` (tab Overzicht met jaarkeuze gedeeld met Boekingen, blok "Boekjaren", bevestigingen afsluiten/heropenen, `#boekjaar/nieuw` voor een eerste en een volgend jaar, daarna tab Boekingen op het nieuwe jaar met focus en statusmelding); lege staat Boekingen (schrijven) met de link "Begin een boekjaar onder Overzicht". Testopslag: beginsaldi lopen door (€ 253,00 → € 383,10). `scripts/schermafdrukken.py`: de S7-schermen, ook op 360 px. Lokaal groen: `npm test` (300/300, waarvan 21 nieuw in `tests/beheer-boekjaar.test.js`), Playwright met Chromium op desktop, tablet, mobiel en iPhone-maat: `beheer.spec`, `beheer-factuur.spec`, `beheer-boekingen.spec`, `beheer-boekjaar.spec` (254 groen), de stappen van `beheer-toegankelijkheid.spec` met een lege axe (68 groen), en `seo-veiligheid`, `kernpaden`, `plaatshouders`, `mobiel-ontwerp` (281 groen; de linkcontrole liep één keer tegen de time-out van 60 s onder parallelle belasting en is los opnieuw groen). Eén S2-toets aangepast op de nieuwe lege staat (O32): de zin en nu precies één link naar `#overzicht`, verder geen knop of jaarkeuze (strenger, niet losser). `npm run check` als geheel kan lokaal niet groen worden: alleen in CI draaien axe, WebKit/iPhone, Lighthouse en `wrangler deploy --dry-run`. |
| Controleren | website-controleur | AKKOORD — S7-criteria 1–5 gehaald (npm test 300/300, beheer-e2e 247 groen, a11y-stappen 68 groen met lege axe); rol lezen en Origin 403, afsluiten en aanmaken in één D1-batch, 409/422 juist, gedeelde saldi.js, negatief beginsaldo, IBAN verplicht volgens criterium 1; S2-test strenger, niet losser; axe, WebKit, Lighthouse en dry-run in CI |
| Ontwerpgate | website-ontwerper | ONTWERP AKKOORD — S7-schermen kloppen met O15–O17, O23 en O28–O32 op 360/390/768/1440 voor beide rollen; knoppen naast elkaar als ze passen en IBAN verplicht akkoord; daarna verwerkt: geen scrollsprong bij openen (preventScroll), O28 verduidelijkt. Open (P2/P3): jaar in de knoptekst, regellengte op desktop |
| Preview bekeken | Carst | |
| Live gezet (merge) | Carst | |

## Verloop (S3, #46)
| Stap | Wie | Uitkomst |
|---|---|---|
| Plannen | website-planner / hoofdsessie | S3-criteria 1–7; besluiten hoofdsessie 29 dec.: controle (a) verdeling telt niet op, (b) beginsaldo januari tegen eindsaldo december vorig jaar; zin "Alles klopt in <jaar>. Vergelijk het eindsaldo met je bankafschrift." |
| Ontwerprichting | website-ontwerper | geleverd 29 dec.: Ontwerprichting S3 · Maandoverzicht en S4 (voor S3 punt 1 zonder btw-blok, 2, 3, 4, 5, 7) en O33–O38 |
| Bouwen | website-bouwer | Ronde 1 (29 dec.): S3 gebouwd op `wijziging/beheer-maandoverzicht` (bovenop S2 en S7), **zonder nieuwe migratie**. Worker: `src/beheer/saldi.js` uitgebreid (`maandSaldi`, `jaarOverzicht` met de controle (a) en (b) en de zinnen per maand, `verdelingKlopt`; `eindsaldo`/`totalen` van S7 hergebruikt, niets dubbel), nieuw `src/beheer/overzicht-api.js` (`GET /api/beheer/overzicht?jaar=`, ook rol lezen; 400/404/405/503) en `GET /api/beheer/boekingen?jaar=` geeft hetzelfde overzicht mee. Scherm: Overzicht met Controle (vinkje op salie, of `.melding` met per maand de regel van de Worker en de link `#boekingen/<jaar>/<mm>`) en Saldi per maand (desktop tabel met `caption`/`th scope`/`tfoot` "Heel <jaar>", mobiel kaarten met `dl`), plaatshouderzin weg, Boekjaren onderaan; ander jaar tekent de blokken opnieuw zonder het `<select>` te vervangen. Boekingen: alle zichtbare maanden (`zichtbareMaanden` in `reken.js`: voorbij jaar 12, lopend jaar t/m nu of de laatste boeking, nooit lege toekomstige maanden), beginsaldo boven, desktop `tfoot` "Totaal" + eindsaldoregel op de tabelrand, mobiel Bij/Af/Eindsaldo als `dl`, lege maand met één saldoregel, label "Verdeling klopt niet"; de maandlink opent tab Boekingen en focust de kop van die maand (bovenaan, `scroll-margin`). Testopslag: `x-testopslag: afwijkend` (O38; beginsaldo € 250,00 en "Testverkoop dubbel geteld" in maart, verzonnen). `schermafdrukken.py`: `beheer-overzicht-melding-…`, `beheer-overzicht-leeg-jaar-…`, `beheer-boekingen-maandlink-…` (ook 360 px). Lokaal groen: `npm test` (319/319, waarvan 19 nieuw in `tests/beheer-saldi.test.js`), Playwright met Chromium op desktop, tablet, mobiel en iPhone-maat: `beheer.spec`, `beheer-factuur.spec`, `beheer-boekingen.spec`, `beheer-boekjaar.spec` en nieuw `beheer-overzicht.spec`, plus de stappen van `beheer-toegankelijkheid.spec` (met de nieuwe S3-stappen) met een lege axe: alle groen; `seo-veiligheid`, `kernpaden`, `plaatshouders`, `mobiel-ontwerp` (publieke site ongewijzigd; zie verslag). Bewust aangepaste toetsen (S3 vervangt gedrag of een plaatshouder, niets losser): de lijst toont nu ook lege maanden (`beheer-boekingen.spec`), de plaatshouderzin van Overzicht is vervangen door Controle/Saldi (`beheer-boekjaar.spec`, `beheer.spec`), "+ Nieuw boekjaar" staat vanaf S3 onderaan (O28; in plaats daarvan staat de Controle zonder scrollen in beeld, O33) en de boekingenlijst geeft het overzicht mee (`beheer-boekjaar.test.js`). `npm run check` als geheel kan lokaal niet groen worden: alleen in CI draaien axe, WebKit/iPhone, Lighthouse en `wrangler deploy --dry-run`. |
| Controleren | website-controleur | Ronde 1: NIET AKKOORD — saldi-tabel tablet/desktop: kolom Af 40/56 px door overgenomen breedtes van .boekingen .lijst-tabel; verder rekenregels, controle, rollen, logs en tests in orde (npm test 319/319) |
| Ontwerpgate | website-ontwerper | Ronde 1: ONTWERP NIET AKKOORD — zelfde kolombreedtes; maandlink akkoord voor O37 |
| Bouwen | website-bouwer | Ronde 2 (29 dec.): de kolombreedtes van de boekingentabel gelden alleen nog in `#boekingen-app`; de saldi-tabel heeft eigen breedtes (Maand 28 %, vier bedragkolommen elk 18 %), met een e2e-toets op 768 en 1440 px (bedragkolommen ≤ 2 px verschil, geen bedragcel met scrollWidth > clientWidth) en in de testopslag `afwijkend` een verzonnen verkoop van € 12.345,67. Leeg jaar met afwijkend beginsaldo toont de controle (alleen regel b, "Naar januari <jaar>"), zonder saldi; in de testopslag `afwijkend` begint het lege jaar erna met € 400,00; Ontwerprichting punt 3 en O37 bijgewerkt. Eén filter `teltMee` in `saldi.js`: een boeking met een onleesbare datum telt in `totalen`, `eindsaldo` en `maandSaldi` niet mee (unit-test; de voorbeeldboekingen van de S7-toets hebben daarvoor een datum gekregen, de verwachte waarden zijn ongewijzigd). O37-toets binnen 1000 ms; met Enter op de maandlink heeft de maandkop een zichtbare focus van 2 px inkt en bedekt niets hem. "Alles klopt" en de melding beide max. 720 px en even breed (e2e). Lokaal groen: `npm test` (319/319) en alle beheer-specs in Chromium op desktop, tablet, mobiel en iPhone-maat, met de axe-stappen op een lege axe. |
| Controleren | website-controleur | Ronde 2: NIET AKKOORD — kolombreedtes opgelost (npm test 319/319, beheer-e2e 379 groen met lege axe); nieuw: in een leeg jaar leidt 'Naar januari' naar Boekingen zonder januarikop (O37/O22) |
| Ontwerpgate | website-ontwerper | Ronde 2: ONTWERP AKKOORD — saldi-tabel op 768 en 1440 px met gelijke bedragkolommen, controlevlakken even breed, focus op de maandkop zichtbaar; O33–O37 kloppen op 360/390/768/1440 voor beide rollen |
| Bouwen | website-bouwer | Ronde 3 (29 dec.): in een jaar zonder boekingen met afwijkend beginsaldo geeft de Worker geen maandlink meer, maar de zin "Het beginsaldo op 1 januari <jaar> wijkt af van het eindsaldo van december <vorig jaar> (€ …). Controleer <vorig jaar>." (het beginsaldo is na het aanmaken niet te wijzigen, dus geen verwijzing naar Boekjaren); het meldingsvlak toont alleen die zin, zonder "Bekijk de maanden hieronder." (unit-test en e2e: tekst klopt, geen link). Brief: Ontwerprichting punt 3 en 5 en S5 criterium 3 (rijen zonder leesbare datum of buiten het boekjaar worden genoemd en niet opgeslagen) bijgewerkt. Lokaal groen: `npm test` en alle beheer-specs in Chromium (desktop, tablet, mobiel, iPhone-maat; axe-stappen met een lege axe). |
| Controleren | website-controleur | Ronde 2: AKKOORD — Worker controleert de import-JSON volledig, lezer in de browser lineair en begrensd, echte Excel gelezen (104 boekingen), geen echte gegevens in de repo; npm test 377/377, beheer-e2e 484 groen |
| Ontwerpgate | website-ontwerper | Ronde 2: ONTWERP AKKOORD — kan-beterpunten van ronde 1 verwerkt, O42–O49 en mobiel gehaald; tekstpunten P1–P3 daarna verwerkt in ronde 3 |
| Bouwen | website-bouwer | Ronde 3 (30 dec.), zonder migratie: tekstpunten van de ontwerper (teksten van de hoofdsessie, ook in Ontwerprichting S5 punt 3 en 5): "Alles klopt" noemt het aantal maanden met een opmerking; de status na importeren noemt de boekingen met een aangepaste datum en hun maanden; kasboekingen één zin boven "Per maand" in plaats van per maand; btw-codes met de uitleg van Boekingen (uit `GET /api/beheer/rubrieken`, BTW_UITLEG); meldingen die alleen informatie geven beginnen met "Ter info: ". Kan-beter van de controleur: een rubriekbedrag boven € 1.000.000,00 wordt in de browser gemeld met maand en rij en die rij niet opgeslagen, zodat de Worker niet de hele import weigert. Echte Excel (buiten de repo, alleen tellingen): 104 boekingen, 12 van 12 eindsaldi gelijk aan C10, 10 van 12 maanden "Klopt" (de 2 met een verdelingsmelding niet), 1 rij niet opgeslagen, 4 meldingen ter info, Worker-validatie ok. Lokaal groen: `npm test` (379), `beheer-import.spec` (62), de axe-stappen van de import met een lege axe. |
| Controleren | website-controleur | |
| Ontwerpgate | website-ontwerper | |
| Preview bekeken | Carst | |
| Live gezet (merge) | Carst | |

## Verloop (S4, #47)
| Stap | Wie | Uitkomst |
|---|---|---|
| Plannen | website-planner / hoofdsessie | S4-criteria 1–5 met de verschillen uit V10; besluit hoofdsessie 29 dec.: saldo € 0,00 = "€ 0,00 · niets te betalen of terug te vragen" |
| Ontwerprichting | website-ontwerper | geleverd 29 dec.: Ontwerprichting S3/S4 punt 1 en 6, O39–O41 |
| Bouwen | website-bouwer | Ronde 1 (29 dec.): S4 gebouwd op `wijziging/beheer-btw-kwartaal` (bovenop S3 en S7), **zonder nieuwe migratie**. Worker: nieuw `src/beheer/btw.js` (gedeelde module, ook voor S6): kolom I = bank-ontvangst / 121 × 21 bij code 1, J = bank-uitgave / 121 × 21 bij code 2 (kas telt niet mee), M = rubriek 1300 bij een ontvangst (bank en kas, elke btw-code); per maand, kwartaal en jaar 1a omzet = M / 1,21, 1a btw = omzet × 0,21, 5b = som J, saldo = btw − 5b. Exact in 1/121 cent (`*_121`), één keer afgerond per getal (`*_cent`; een teller / 121 komt nooit op een halve cent uit). `GET /api/beheer/overzicht` geeft `btw` mee (ook rol lezen). Scherm: blok "Btw per kwartaal" tussen Controle en Saldi met de hulpregel; desktop tabel (`caption`, `th scope`, rijen 1a omzet · 1a btw · 5b voorbelasting · Saldo, kolommen 1e–4e kwartaal en "Heel <jaar>"), mobiel een kaart per kwartaal met h4 en `dl`, laatste regel "Te betalen"/"Terug te vragen" (600); "(loopt nog)"; nog niet begonnen "–" met sr-only of "Dit kwartaal is nog niet begonnen."; de stand via `kwartaalStand` in `reken.js` (zelfde maanden als `zichtbareMaanden`). Geen btw-blok in een jaar zonder boekingen. Testopslag: bestaande verzonnen boekingen geven al een kwartaal te betalen (€ 11,46), terug te vragen (€ 4,25), € 0,00 (jaar ervoor) en te betalen (€ 9,20); lopend en nog niet begonnen via de browserklok op 15 mei (e2e en `schermafdrukken.py`, `beheer-overzicht-btw-…`). Lokaal groen: `npm test` (334/334, waarvan 15 nieuw in `tests/beheer-btw.test.js`, verwachte waarden met de hand), sitecontrole (geen fouten), alle beheer-specs in Chromium op desktop, tablet, mobiel en iPhone-maat (418 groen, waarvan nieuw `beheer-btw.spec.js`), axe-stappen met een lege axe; `seo-veiligheid`, `kernpaden`, `plaatshouders`, `mobiel-ontwerp` groen (de linkcontrole eenmaal over de 60 s onder parallelle belasting, los opnieuw groen). Twee toetsen bijgewerkt omdat S4 een kop invoegt: de koppenvolgorde in `beheer-overzicht.spec` en `beheer-boekjaar.spec` is nu Controle · Btw per kwartaal · Saldi per maand (· Boekjaren). `npm run check` als geheel kan lokaal niet groen worden: alleen in CI draaien axe, WebKit/iPhone, Lighthouse en `wrangler deploy --dry-run`. |
| Controleren | website-controleur | AKKOORD — btw I/J/M en V10 zoals de Excel, handberekeningen kloppen, R12 exact in 1/121 cent; npm test 334/334 en beheer-e2e 418 groen (één S3-tijdtoets eenmaal wisselvallig onder parallelle belasting); volledige check in CI |
| Ontwerpgate | website-ontwerper | ONTWERP AKKOORD — btw-blok tussen Controle en Saldi in aangiftevolgorde, lopend en niet begonnen kwartaal goed, 360/390 zonder horizontaal scrollen, Controle in het eerste scherm voor beide rollen; keuzes bouwer (360-breuk, saldo op twee regels, 4 px op tablet) akkoord |
| Preview bekeken | Carst | |
| Live gezet (merge) | Carst | |

## Verloop (S5, #48)
| Stap | Wie | Uitkomst |
|---|---|---|
| Plannen | website-planner / hoofdsessie | S5-criteria 1–11 op de aangenomen kolomindeling (V15, besluit Carst 29 dec.); besluiten hoofdsessie 29 dec. (ouder jaar mag, niet automatisch afsluiten, verdeling-rij wel opslaan, Carst bij naam, indeling aangenomen tot de eenmalige test) |
| Ontwerprichting | website-ontwerper | geleverd 29 dec.: Ontwerprichting S5 punt 1–5 en O42–O49 |
| Bouwen | website-bouwer | Ronde 1 (29 dec.): S5 gebouwd op `wijziging/beheer-import` (bovenop S4/S3/S7), **zonder nieuwe migratie**. Worker: eigen zip-lezer `src/beheer/zip.js` (centrale map, `DecompressionStream('deflate-raw')`, grenzen tegen een zip-bom; geen bibliotheek, R18) en xlsx-lezer `src/beheer/xlsx.js` (werkmap, gedeelde/inline/rich teksten, opgeslagen waarden, voorvoegsels); `src/beheer/import.js` (indeling V12/V15, somrij aan "Totaal" of een SOM-formule, afwijkende indeling per tabblad/cel/kolom/rij zonder bedragen of omschrijvingen, rijmeldingen "<Maand>, rij <nr>: …" met het gevolg, controle eindsaldo met `maandSaldi` tegen de opgeslagen C10); `src/beheer/import-api.js` (`POST /api/beheer/import/voorvertoning` en `POST /api/beheer/import?verwacht=…[&akkoord=ja]`, 5 MB / 413, zip-handtekening 422, afgesloten 403, veranderde toestand 409; rol lezen en vreemde Origin 403 via api.js); `importeerBoekjaar` in `opslag.js`: één D1-batch (bewakingsstatement dat faalt als de toestand niet meer die van de voorvertoning is, boekjaar aanmaken of rekeningnummer/beginsaldo bijwerken, oude boekingen weg, nieuwe via `json_each`, verdeling gekoppeld via volgnummer), alles of niets; hetzelfde in de testopslag. Scherm: `public/beheer/import.js` (stap 1 met LET OP en bestandsveld met controles vooraf, "Bezig met lezen…"; voorvertoning met uitslag, gegevens, per maand tabel (desktop, `caption`/`th scope`) of kaarten (telefoon), rijmeldingen bij hun maand, maandlinks die de maandkop focussen zonder het adres te wijzigen, vinkje, dialoog bij vervangen, geen knop bij een afgesloten jaar; "andere indeling"; daarna Overzicht op het jaar met focus en status); Overzicht: "Importeer uit Excel" in Boekjaren en de link in de lege staat. Eigen keuze: bij een bestaand jaar komen ook rekeningnummer en beginsaldo uit het bestand (het scherm noemt een ander beginsaldo); tekst in D–G geldt ook als afwijkende indeling. Fixture: `scripts/maak-fixture.mjs` → `tests/fixtures/administratie-voorbeeld.xlsx` (verzonnen, jaar 2024, 23 boekingen, reproduceerbaar) en de met de hand berekende `administratie-voorbeeld.json`; `.gitignore` met alleen deze uitzondering. Lokaal groen: `npm test` (nieuw `tests/beheer-import.test.js`, 39 toetsen, op node:sqlite met de echte migraties en op de testopslag), alle beheer-specs in Chromium op desktop, tablet, mobiel en iPhone-maat (nieuw `beheer-import.spec.js`), de axe-stappen (ook de nieuwe S5-stappen) met een lege axe, en `seo-veiligheid`, `kernpaden`, `plaatshouders`, `mobiel-ontwerp`. Twee S7-toetsen in `beheer-boekjaar.spec.js` bijgewerkt op de importlink in de lege staat (O42): nog steeds precies één knop, nu plus die ene link. `npm run check` als geheel kan lokaal niet groen worden: axe, WebKit/iPhone, Lighthouse en `wrangler deploy --dry-run` draaien alleen in CI. |
| Controleren | website-controleur | Ronde 1: AKKOORD |
| Ontwerpgate | website-ontwerper | Ronde 1: ONTWERP AKKOORD (kan-beter: bedrag niet afbreken, zin onder de maandlinks, "← Overzicht" onderaan bij een afgesloten jaar, geen dubbele lijn boven het bevestigen) |
| Eenmalige test echte Excel (Voorwaarden 5) | hoofdsessie (bestand van Carst, buiten de repo) | 30 dec.: indeling bevestigd en besluiten genomen; zie "Vergelijking met de echte Excel 2026" |
| Bouwen | website-bouwer | Ronde 2 (30 dec.), **zonder nieuwe migratie**. (1) Tekst of een foutwaarde in een bedrag- of rubriekkolom blokkeert niet meer: de cel telt als leeg, met een melding; alleen spaties is leeg. (2) Een onleesbare datum of een datum buiten het jaar wordt opgeslagen op de 1e van de maand van het tabblad, met de melding. (3) De echte indeling: tabbladen Jan…Dec (OB Aangifte en Q1–Q4 worden overgeslagen), somrij = eerste rij met =SUM( in D; C10 telt alleen de bank, dus de voorvertoning vergelijkt C10 met het banksaldo en noemt kasboekingen ter info. De fixture volgt deze indeling (D1/C8 als formule met cache in Feb–Dec, rij 14–16, somrij zonder "Totaal", OB Aangifte en Q1, één rij met tekst in D, één met datum 1900; verzonnen); de JSON is met de hand bijgewerkt. (4) Lezen in de browser: `public/beheer/zip.js`, `xlsx.js` en `import-lezen.js` (gedeeld met de tests; de saldo-functies staan in `public/beheer/saldi-basis.js`, `src/beheer/saldi.js` zet ze door); de Worker krijgt alleen JSON `{ jaar, iban, beginsaldo_cent, boekingen, verwacht, akkoord }` en controleert elke boeking met de S2-validatie (`controleerBoeking` met `importeren`), ≤ 5000 boekingen, body ≤ 2 MB, rol/Origin/afgesloten, en slaat op in dezelfde alles-of-niets-batch; de Worker heeft geen zip/xlsx-code meer. Zip-grenzen 8 MB per bestand en 16 MB samen; de XML wordt lineair gelezen (indexOf), met unit-tests voor de zip-bom en kwadratische XML. (5) Per btw-code het aantal boekingen in de voorvertoning, en per maand een melding ter info als de som van I/J in de somrij afwijkt van wat de app rekent. (6) Kan-beter-punten van de ontwerpgate verwerkt. (7) Besluit hoofdsessie bij de besluiten gezet. Een maand "Klopt" als het eindsaldo gelijk is aan C10 en er geen verdelingsmelding is. **Echte Excel (lokaal, buiten de repo, alleen tellingen):** gelezen in ca. 80–100 ms (Node), 104 boekingen, 12 van 12 eindsaldi gelijk aan C10, 10 van 12 maanden "Klopt" (de 2 met een verdelingsmelding niet); meldingen: 2 × verdeling, 2 × btw wijkt af (ter info), 1 × tekst in een bedragkolom, 1 × datum aangepast, 1 × rij zonder bedrag (niet opgeslagen); de 104 boekingen komen door de Worker-validatie. Lokaal groen: `npm test` (377), alle beheer-specs in Chromium op desktop, tablet, mobiel en iPhone-maat (396), de axe-stappen met een lege axe (88). |
| Controleren | website-controleur | |
| Ontwerpgate | website-ontwerper | |
| Preview bekeken | Carst | |
| Live gezet (merge) | Carst | |
