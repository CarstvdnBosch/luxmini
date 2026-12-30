# Beheer: klanten beheren en contacten importeren uit Wix (luxmini.nl/beheer)

- **Datum:** 2026-12-30
- **Aangevraagd door:** Carst (chat 30 dec. 09:21: "can we import these contacts? so they are already listed. can we also include a page to manage contacts?")
- **Branch:** `wijziging/beheer-klanten` (vanaf `origin/main`). Twee stories, twee pull requests: **K1** eerst, daarna **K2** (bouwt op K1).
- **Issue:** nog geen nummer (open vraag V1). Elke pull request krijgt `Closes #<nummer van die story>`.
- **Risico:** **hoog.** Er komen nieuwe schrijfroutes in de Worker, er worden in één keer persoonsgegevens geïmporteerd en de privacytekst moet misschien worden aangepast. Het contactformulier, de doorverwijzingen, `wrangler.jsonc` en `.github/workflows/` blijven onaangeroerd. Een nieuwe migratie is niet nodig (zie "Opslag").

## Doel
Carien ziet en beheert haar klanten op één plek in /beheer. Haar bestaande contacten uit Wix staan er al in, dus ze hoeft ze bij een factuur niet opnieuw in te typen.

## Opslag (geldt voor K1 en K2)
- De tabel `klanten` uit `migrations/0002_facturen.sql` blijft zoals hij is. Er komt geen `0003`. De velden zijn naam, e-mail, telefoon, straat, postcode, plaats, land, `verzend_*`, aangemaakt/gewijzigd door en op, en `versie`.
- Deze Wix-kolommen worden **niet** opgeslagen: provincie/regio, Labels, Gemaakt op, Status e-mailabonnee, Laatste activiteit, Bron en Taal. Ze zijn niet nodig voor een factuur (minder gegevens bewaren). Er komt ook geen mailinglijst.
- De bestaande routes `/api/beheer/klanten[/<id>]` en `controleerKlant` (`src/beheer/factuur.js`) blijven de enige plek waar invoer wordt gecontroleerd. Het klantscherm en het factuurscherm gebruiken die allebei.

---

## K1 · Klanten beheren

**Als** Carien **wil ik** mijn klanten bekijken, zoeken, toevoegen, wijzigen en verwijderen **zodat** de gegevens kloppen voordat ik een factuur maak.

### Acceptatiecriteria
1. **Plek.** Klanten is vanaf het eerste beheerscherm met hooguit twee tikken te bereiken. Waar het scherm staat, kiest de ontwerper (Ontwerprichting). Voorbeelden zijn een vijfde tab, een subscherm onder Facturen of iets anders. De randvoorwaarde: op 360, 390, 768 en 1440 px staan alle tabs op één regel, zonder afgekapte tekst, en elke tab is minstens 44 px hoog. Komt het scherm onder een bestaande tab, dan blijft die tab actief en begint het scherm met een terug-link van minstens 44 px. Adressen werken met `#` (bijvoorbeeld `#klanten`, `#klant/nieuw`, `#klant/<id>`), zodat Terug en Vernieuwen gewoon werken.
2. **Lijst.** Per klant staan de naam, de plaats en het e-mailadres of telefoonnummer in de lijst, gesorteerd op naam zonder verschil tussen hoofd- en kleine letters. Het zoekveld filtert terwijl je typt, op naam, e-mail, plaats, postcode en telefoon, en negeert hoofdletters en spaties. Boven de lijst staat het aantal klanten. Is de lijst leeg, dan staat er een korte zin met "+ Nieuwe klant". Geeft het zoeken niets, dan staat er een zin zoals "Geen klanten gevonden voor …". Nergens is een leeg scherm.
3. **Nieuw en wijzigen.** Dit is hetzelfde klantformulier als in het factuurscherm (één component, geen tweede kopie), met dezelfde velden, `autocomplete` en het vakje "Verzendadres is anders". De Worker controleert de invoer met `controleerKlant`. Bij een fout staat de melding bij het veld en blijft de invoer staan. Na opslaan verschijnt er een zichtbare statusmelding (`role="status"`), zoals bij facturen.
4. **Gelijktijdig wijzigen.** Een PUT stuurt `versie` mee. Is de versie verouderd, dan komt er een 409 met de melding dat de klant intussen is gewijzigd. Dit geldt nu nog niet (`wijzigKlant` kijkt niet naar de versie). Het factuurscherm stuurt de versie ook mee. Er is geen migratie voor nodig, want de kolom `versie` bestaat al.
5. **Facturen van de klant.** Het klantscherm laat zien op welke facturen de klant staat: nummer of "Concept", datum, status en totaal, met een link naar de factuur. Een definitieve factuur toont de naam uit zijn vaste kopie.
6. **Verwijderen** gaat alleen als er geen enkele factuur aan de klant hangt, ook geen concept. Je moet het eerst bevestigen, en de focus staat dan op "Annuleren". Hangen er wel facturen aan, dan is er geen knop "Verwijderen" (hij is weg, niet uitgeschakeld). In plaats daarvan staat er een zin die per geval verschilt:
   - alleen concepten: haal eerst het concept weg;
   - een definitieve factuur: de klant blijft bewaard vanwege de bewaarplicht.

   De API geeft in beide gevallen 409 (zoals nu). Unit-test: een gelijktijdige DELETE terwijl er een factuur wordt aangemaakt, verwijdert de klant niet (de `NOT EXISTS` in dezelfde query blijft).
7. **De vaste kopie blijft.** Na het wijzigen van een klant tonen de definitieve facturen en hun printweergave nog de oude naam en het oude adres. Een concept toont de nieuwe gegevens. Dit wordt getoetst met een unit-test en een e2e-test.
8. **Rollen en toegang.** Alles loopt via `behandelBeheer`.
   - Rol `lezen` kan de lijst, het zoeken en de klantgegevens bekijken, en ziet geen knoppen of velden om iets te maken, te wijzigen of te verwijderen (ook niet in de opgebouwde DOM).
   - POST, PUT en DELETE met rol `lezen` geven 403.
   - Zonder geldige JWT komt er 403, zonder gegevens in het antwoord.
   - Met een vreemde `Origin` komt er 403.
   - Zonder `BEHEER_DB` komt er 503, en het scherm toont dan een nette zin in plaats van een leeg formulier.
9. **Geen gegevens in logs.** Een unit-test vangt `console.*` af tijdens een volledige ronde (nieuw, wijzigen, 409, verwijderen) en vindt daarin geen naam, adres, e-mail of telefoonnummer van de testklanten.
10. **Mobiel en toegankelijkheid.**
    - Op 390 × 844 en 390 × 664 staat alles in één kolom en scrollt niets horizontaal.
    - Tikdoelen zijn minstens 44 × 44 px, en veldtekst en labels minstens 16 px.
    - axe geeft 0 overtredingen op de lijst (vol, leeg, zoeken zonder treffers), het nieuwe en het gewijzigde klantformulier (ook met fouten) en de bevestiging, op desktop, tablet en mobiel, voor `schrijven` en `lezen`.
    - Alles werkt met het toetsenbord, en na de bevestiging keert de focus terug.
    - De toegankelijke naam begint met de zichtbare tekst (WCAG 2.5.3, zoals in ronde 4 van de factuurbrief).
11. **Testmodus.** `scripts/beheer-testopslag.mjs` heeft minstens acht verzonnen klanten op `voorbeeld.test`:
    - één klant zonder facturen;
    - één klant met alleen een concept;
    - één klant met een definitieve factuur;
    - één klant met een apart verzendadres;
    - één klant zonder adres.

    `scripts/schermafdrukken.py` maakt de schermen `beheer-klanten-…`, `beheer-klant-nieuw-…` en `beheer-klant-…` voor beide rollen.
12. `CLAUDE.md` (Mappen), `docs/beheer.md` (klanten) en `docs/kwaliteit.md` zijn bijgewerkt. `npm run check` is groen en er wordt niets versoepeld.

---

## K2 · Contacten importeren uit de Wix-CSV

**Als** Carien **wil ik** mijn contacten uit Wix in één keer overnemen **zodat** ze al in de klantenlijst staan.

**Het echte bestand** bevat persoonsgegevens. Het komt **nooit** in de repository, in tests, fixtures, schermafdrukken, logs of deze brief. Hieronder staat alleen hoe het bestand is opgebouwd.

### Opbouw van de Wix-export (zoals de hoofdsessie die beschreef)
- **Kolommen** zijn onder meer: Voornaam · Achternaam · E-mail 1 · Telefoon 1. Daarna per adres n = 1..4: Adres n - type (`BILLING`/`SHIPPING`), straat, stad, provincie/regio, postcode en land. Verder: Labels · Gemaakt op · Status e-mailabonnee · Laatste activiteit · Bron (Websiteleden, Wix Stores, Formulierinzending) · Taal.
- **Bijzonderheden in de inhoud:**
  - er staan eigen adressen van LUX mini, Carien en Carst in;
  - er staat een testcontact van Wix in (`voorbeeld@mijnwebsite.com`);
  - sommige contacten hebben geen naam of geen adres;
  - soms staat de postcode in het plaatsveld;
  - een telefoonnummer begint met een apostrof (`'+31…`);
  - sommige contacten hebben meerdere adressen;
  - het bestand heeft ongeveer 10 rijen.
- De **precieze koppen** (letterlijk, met spaties en streepjes) zijn nog niet bekend. Zie V2.

### Acceptatiecriteria
1. **Plek en rol.** "Importeren uit Wix" staat in het klantscherm (precieze plek: Ontwerprichting) en is er alleen voor rol `schrijven`. De lege klantenlijst noemt het ook.
2. **Alleen in de browser lezen** (zoals S5 het bestand niet bewaart, maar hier zonder upload):
   - Het bestand wordt gelezen met `File.text()` en wordt nergens naartoe gestuurd. Naar de Worker gaan alleen de gekozen, opgeschoonde klanten als JSON, en alleen bij "Opslaan".
   - Het bestand wordt niet bewaard in `localStorage`, `sessionStorage`, D1 of logs. Na opslaan of annuleren is de verwijzing naar het bestand weg (de invoer wordt geleegd).
   - Toegestaan: `.csv`, maximaal 1 MB.
3. **Lezen en herkennen.**
   - De parser kan omgaan met UTF-8 met en zonder BOM, scheidingsteken komma (en puntkomma als dat in de kop staat), velden tussen aanhalingstekens met komma's, `""` en regeleinden erin, en zowel CRLF als LF.
   - Kolommen worden op **naam van de kop** gevonden, niet op hun plek.
   - Ontbreken Voornaam, Achternaam of E-mail 1, dan staat er "Dit lijkt geen contactenexport van Wix. …" en wordt er niets getoond of opgeslagen.
   - Waarden worden altijd als tekst getoond (`textContent`). Een waarde die met `=`, `+`, `-` of `@` begint, blijft gewoon tekst.
4. **Velden overzetten** (één pure functie, met unit-tests):
   - **Naam:** voornaam + " " + achternaam, zonder dubbele spaties. Is die leeg, dan het e-mailadres. Is ook dat leeg, dan kan het contact niet worden geïmporteerd (criterium 6).
   - **E-mail:** zonder spaties aan het begin en eind, en in kleine letters voor de vergelijking.
   - **Telefoon:** één apostrof aan het begin weg, spaties aan het begin en eind weg, en daarna alleen cijfers, `+`, spatie, `-` en haakjes. Het nummer wordt verder niet omgezet (`+31…` blijft `+31…`). Langer dan 30 tekens is een melding in de voorvertoning.
   - **Adressen:** het eerste adres met type `BILLING` wordt het factuuradres. Het eerste met `SHIPPING` wordt het verzendadres. Is er alleen een `SHIPPING`, dan wordt dat het factuuradres en blijft het verzendadres leeg. Is het verzendadres gelijk aan het factuuradres, dan blijft het verzendadres leeg. Een adres zonder type: V4. Adressen die niet worden overgenomen, noemt de voorvertoning ("1 ander adres niet overgenomen"). Ze verdwijnen nooit stil.
   - **Postcode in het plaatsveld:** is de postcode leeg en begint de plaats met een Nederlandse postcode (`^\d{4}\s?[A-Za-z]{2}\b`), dan wordt die eruit gehaald. Dus `1234ab Plaats` wordt postcode `1234 AB` en plaats `Plaats`. Een postcode in het postcodeveld wordt `1234 AB`.
   - **Land:** leeg, `NL` of `Nederland` wordt `Nederland`. Andere waarden blijven zoals ze zijn (V3).
   - **Provincie/regio** en de andere kolommen uit "Opslag" worden niet overgenomen.
   - Elke waarde wordt ingekort tot `MAX` uit `factuur.js`. Wordt er iets ingekort, dan staat er een melding bij dat contact.
5. **Voorvertoning.**
   - Per contact staan er een vinkje, de naam, de e-mail, de plaats, het factuuradres (en het verzendadres als dat anders is) en de reden als het vinkje uit staat.
   - Bovenaan staat "x van y gekozen", met "Alles kiezen" en "Niets kiezen".
   - Er wordt niets opgeslagen tot je op "Opslaan" tikt. "Annuleren" laat alles zoals het was.
6. **Standaard uit** (je kunt het vinkje wel aanzetten, behalve bij *):
   - **eigen adressen:** `info.luxmini@gmail.com`, het e-mailadres uit Instellingen, en de adressen van Carien en Carst (hoe die worden herkend: V5). Reden "Eigen adres";
   - **het testcontact van Wix:** `voorbeeld@mijnwebsite.com`. Reden "Testcontact van Wix";
   - **geen voor- en achternaam:** naam wordt het e-mailadres. Reden "Geen naam";
   - \* **geen naam en geen e-mail:** niet te kiezen. Reden "Geen naam of e-mail";
   - \* **dubbel:** hetzelfde e-mailadres als een bestaande klant (hoofdletters maken niet uit), of als een eerder contact in hetzelfde bestand. Niet te kiezen. Reden "Staat al in je klanten" of "Staat al hoger in de lijst". Bestaande klanten worden **niet** bijgewerkt.
7. **Alles of niets opslaan.**
   - `POST /api/beheer/klanten/import` (alleen `schrijven`, dezelfde Origin-controle, maximaal 500 klanten) controleert elke klant met `controleerKlant`.
   - Is er één fout, dan komt er 422 met de fout per contact (index en veld), wordt er niets opgeslagen en toont het scherm de fout bij dat contact.
   - Zijn er geen fouten, dan worden alle klanten in **één D1-batch** aangemaakt. Elke INSERT heeft `WHERE NOT EXISTS (… lower(email) = lower(?))` (bij een niet-lege e-mail), zodat twee imports tegelijk geen dubbelen maken.
   - Het antwoord geeft de aantallen "aangemaakt" en "overgeslagen, bestond al". Het scherm toont "x klanten toegevoegd" (`role="status"`) en daarna de klantenlijst.
   - De route wordt vóór `/klanten/<id>` herkend, zodat `import` nooit als id wordt gelezen.
   - Unit-tests:
     - een fout in contact 3 van 5 slaat er 0 op;
     - dezelfde import twee keer na elkaar geeft de tweede keer 0 nieuwe klanten;
     - twee imports tegelijk (`Promise.all`) maken geen dubbelen, getest op `node:sqlite` met de echte migratie én op de geheugenopslag.
8. **Rollen en toegang:** zoals K1 criterium 8. Rol `lezen` ziet geen importknop, en een POST op de import geeft 403. Zonder `BEHEER_DB` komt er 503.
9. **Geen gegevens in logs:** zoals K1 criterium 9, maar nu tijdens het lezen, de voorvertoning en het opslaan van de fixture (in de Worker en in de browser-e2e via `page.on('console')`).
10. **Fixture is VERZONNEN.**
    - `tests/fixtures/wix-contacten-voorbeeld.csv` heeft de kolomkoppen van de Wix-export (V2), maar alleen verzonnen inhoud: namen die duidelijk nep zijn, e-mail op `voorbeeld.test`, telefoonnummers uit een vaste nepreeks, adressen met verzonnen straten.
    - De enige uitzondering is het publieke testadres van Wix, `voorbeeld@mijnwebsite.com`.
    - De fixture bevat elk geval uit "Bijzonderheden in de inhoud": een eigen adres (via de testrol, zie V5), het Wix-testcontact, een contact zonder naam, een contact zonder naam en zonder e-mail, de postcode in het plaatsveld, `'+31…`, drie adressen bij één contact (BILLING, SHIPPING en nog een), een dubbele e-mail (één keer met een bestaande testklant, één keer binnen het bestand), een veld met een komma en een regeleinde tussen aanhalingstekens, en een waarde die met `=` begint.
    - Een JSON-bestand ernaast bevat de verwachte uitkomst, met de hand opgesteld.
    - Een unit-test faalt als er in de fixture een e-mailadres staat buiten `voorbeeld.test` en `voorbeeld@mijnwebsite.com`, of een IBAN-patroon.
11. **e2e** in testmodus met de fixture, op 390 × 844 en op 1440 px: kiezen, voorvertoning (standaard-uit en niet-kiesbaar kloppen), opslaan, klanten zichtbaar in de lijst en in de klantzoeker van "Nieuwe factuur". axe geeft 0 overtredingen op kiezen, voorvertoning, "geen Wix-bestand", de fout per contact en het resultaat. Niets scrollt horizontaal.
12. `docs/beheer.md` beschrijft de import, en ook dat het echte bestand alleen in het beheerscherm wordt gekozen, nooit in de repository of de chat (LET OP 2). `npm run check` is groen.

---

## Ontwerprichting
*Nog in te vullen door website-ontwerper (rol 1). De planner kon de ontwerper in deze sessie niet zelf vragen. De hoofdsessie zet de tekst hier.* Graag een besluit over:
- **Plek van Klanten** (K1 criterium 1). Er zijn nu vier tabs, Facturen · Boekingen · Overzicht · Exporteren, en die passen op 360 px precies. Graag een keuze met meting: een vijfde tab, een subscherm onder Facturen, of iets anders.
- De lijst op mobiel en op desktop (kaart of tabel), het zoekveld, en waar "+ Nieuwe klant" en "Importeren uit Wix" staan.
- Het klantscherm: de gegevens, de facturen van de klant, en hoe je de uitleg ziet als verwijderen niet mag.
- De voorvertoning van de import: hoe je de redenen voor standaard uit en niet kiesbaar herkent (tekst plus een tweede kenmerk naast kleur), "x van y gekozen", de fout per contact, en mobiel op 390 × 664.
- Toetsbare ontwerpcriteria (O…), zoals in de factuurbrief.

## Bestanden (waarschijnlijk)
- `src/beheer/facturen-api.js` (route `klanten/import`, versie bij PUT, facturen per klant)
- `src/beheer/opslag.js` (versie in `wijzigKlant`, `importeerKlanten` in één batch, facturen per klant)
- `src/beheer/klanten-import.js` (nieuw: CSV lezen en velden overzetten, pure functies, ook in de browser te gebruiken)
- `public/beheer/index.html`, `beheer.css`, `facturen.js` (gedeeld klantformulier), `klanten.js` (nieuw)
- `scripts/beheer-testopslag.mjs`, `scripts/serveer.mjs` (testrol-e-mailadressen), `scripts/schermafdrukken.py`
- `tests/beheer-klanten*.test.js`, `tests/e2e/beheer-klanten.spec.js`, `tests/e2e/beheer-toegankelijkheid.spec.js`, `tests/fixtures/wix-contacten-voorbeeld.csv` en `.json`
- `CLAUDE.md`, `docs/beheer.md`, `docs/kwaliteit.md`
- Alleen na akkoord van Carst: `public/privacy.html` (LET OP 1)

## Buiten scope
- Een nieuwe migratie, extra klantvelden (notities, labels, bron) en een mailinglijst of nieuwsbriefstatus.
- Bestaande klanten bijwerken of samenvoegen vanuit de CSV.
- Contacten terugzetten naar Wix, contacten in Wix verwijderen en oude Wix-facturen of -bestellingen importeren.
- Exporteren van klanten.
- Het contactformulier, de doorverwijzingen, `wrangler.jsonc`, `.github/workflows/` en de andere publieke pagina's (behalve eventueel `privacy.html` na akkoord).

## LET OP
1. **Privacy (voor Carst, tekst ter goedkeuring).** `privacy.html` noemt nu: naam, e-mail, telefoon en adres bij een bestelling, gebruik "om je bestelling te maken, te leveren en af te rekenen", en bewaren "zolang dat nodig is" en "zolang de wet dat voorschrijft". Er staat niet in dat klantgegevens in een eigen beheer bij Cloudflare (D1, EU) staan, dat bestaande Wix-contacten zijn overgenomen, en hoe lang een klant zonder factuur bewaard blijft. Zie al LET OP 1 en V10 van `2026-12-28-beheer-factuur.md`. De planner schrijft geen nieuwe tekst. Carst levert de tekst of keurt een concept goed (V6). `privacy.html` verandert pas na zijn akkoord, in K1, in K2 of in een eigen story.
2. **Het echte bestand.** Carien of Carst kiest het één keer in het beheerscherm, eerst alleen om de voorvertoning te bekijken. Klopt de indeling niet, dan meldt Carst alleen wat het scherm toont, zonder namen of adressen. Het bestand gaat nooit in de repository, in een issue of pull request, of in de chat met de bouwer.
3. **Recht op verwijderen tegenover de bewaarplicht.** Dit is hetzelfde als LET OP 2 van de factuurbrief. K1 criterium 6 maakt het zichtbaar in het scherm.

## Open vragen
### Blokkerend
- **V1 · Issues.** Er zijn nog geen issuenummers voor K1 en K2. Maakt de hoofdsessie twee issues aan? Let op: volgens de werkwijze van de planner hoort er één story per brief. Op verzoek staan er hier twee, met elk een eigen pull request. Wil Carst liever twee briefs, dan splits ik deze.
- **V2 · Exacte kolomkoppen.** Wat zijn de letterlijke koppen van de Wix-export, alleen de kopregel en zonder inhoud? Bijvoorbeeld of het `Adres 1 - type` of `Adres 1 - Type` is, en `E-mail 1` of `E-mail 1 `. Zonder die koppen kan de fixture de echte indeling niet nabootsen. Als alternatief bouwt de bouwer het zoeken op kopnaam ruim (hoofdletters en spaties maken niet uit), en LET OP 2 vangt de rest op.
- **V5 · Eigen adressen herkennen zonder persoonlijke adressen in de openbare repository.** De adressen van Carien en Carst zijn in de wens afgekapt (`carien.geurts@…`, `carstvdbosch@…`). Voorstel: de Worker geeft als "eigen adressen" `info.luxmini@gmail.com` mee, plus het e-mailadres uit Instellingen en de e-mailadressen uit het secret `BEHEER_ROLLEN`. Dan staat er geen persoonlijk adres in de code, en in de testmodus komen ze uit de testrollen. Gebruiken Carien en Carst in Wix hetzelfde e-mailadres als voor hun beheerinlog? Zo niet: mogen de lokale delen (`carien.geurts@`, `carstvdbosch@`) in de code staan, of liever een veld "Eigen e-mailadressen" in Instellingen?

### Niet blokkerend (voorstel tussen haakjes)
- **V3 · Land.** Zet Wix een landcode (`NL`, `BE`) of een landnaam in de export? (Voorstel: alleen `NL` wordt `Nederland`, al het andere blijft zoals het is en is aan te passen in K1.)
- **V4 · Adres zonder type, of een tweede BILLING.** (Voorstel: een adres zonder type telt als factuuradres als er geen BILLING is. De rest wordt in de voorvertoning genoemd en niet overgenomen.)
- **V6 · Privacytekst** (LET OP 1). Levert Carst de tekst, of maakt de hoofdsessie een concept ter goedkeuring? Hoe lang blijft een klant zonder factuur bewaard?
- **V7 · Welke contacten.** Contacten met Bron "Websiteleden" of "Formulierinzending" hebben misschien nooit iets besteld. Moeten die ook standaard uit staan, zodat er alleen echte klanten in komen (minder gegevens bewaren)? (Voorstel: aan laten zoals de wens vraagt, Carien kiest met de vinkjes. De Bron staat als tekst in de voorvertoning, maar wordt niet opgeslagen.)
- **V8 · Wijzigen vanuit het factuurscherm.** Blijft dat zoals het is, naast het nieuwe klantscherm? (Voorstel: ja, met hetzelfde formulier en de controle op de versie.)

## Verloop
| Stap | Wie | Uitkomst |
|---|---|---|
| Plannen | website-planner | Brief uit de wens van Carst (30 dec. 09:21) en de beschrijving van de Wix-export door de hoofdsessie (alleen de kolomindeling). Gelezen: `CLAUDE.md`, `2026-12-28-beheer-factuur.md`, S5 in `2026-11-07-beheer-administratie.md`, `docs/beheer.md`, `migrations/0002_facturen.sql`, `src/beheer/facturen-api.js`, `opslag.js`, `factuur.js` (`controleerKlant`, `MAX`), `public/beheer/index.html` (tabs) en `public/privacy.html`. Er is geen migratie nodig. Gevonden: `wijzigKlant` controleert de versie niet (K1 criterium 4). De Ontwerprichting is nog leeg en wacht op website-ontwerper. Risico hoog |
| Bouwen | website-bouwer | |
| Controleren | website-controleur | |
| Ontwerpgate | website-ontwerper | |
| Preview bekeken | Carst | |
| Live gezet (merge) | Carst | |

## Besluiten hoofdsessie (30 dec.) op de open vragen

- **V1:** twee stories in één brief is goed (K1 en K2, elk een eigen pull request, zonder issuenummer).
- **V2 · Kopregel van de Wix-export** (letterlijk, zonder inhoud; kommagescheiden, UTF-8):
  `﻿Voornaam,Achternaam,E-mail 1,Telefoon 1,Adres 1 - type,Adres 1 - straat,Adres 1 - stad,Adres 1 - provincie/regio,Adres 1 - postcode,Adres 1 - land,Adres 2 - type,Adres 2 - straat,Adres 2 - stad,Adres 2 - provincie/regio,Adres 2 - postcode,Adres 2 - land,Adres 3 - type,Adres 3 - provincie/regio,Adres 3 - postcode,Adres 3 - land,Adres 4 - type,Adres 4 - straat,Adres 4 - stad,Adres 4 - provincie/regio,Adres 4 - postcode,Adres 4 - land,Labels,Gemaakt op (UTC+0),Status e-mailabonnee,Status sms-abonnee,Laatste activiteit,Datum laatste activiteit (UTC+0),Bron,Taal`
  Let op: "Adres 3" heeft in deze export geen kolommen "straat" en "stad". Kolommen worden op naam gezocht, niet op positie.
- **V3:** het land staat als naam ("Nederland").
- **V4:** een adres zonder straat wordt niet overgenomen (melding "adres <n> zonder straat niet overgenomen"); het eerste BILLING-adres met straat wordt het factuuradres, het eerste SHIPPING-adres met straat het verzendadres; verdere adressen worden genoemd. Is er alleen een SHIPPING-adres, dan wordt dat ook het factuuradres.
- **V5 · Eigen adressen:** standaard uit staan: `info.luxmini@gmail.com`, de e-mailadressen uit `BEHEER_ROLLEN` (de Worker geeft de ingelogde gebruiker via een route een lijst van "eigen adressen" terug; nooit in de repo), het Wix-testcontact (`voorbeeld@mijnwebsite.com`) en contacten zonder naam. Geen persoonlijke e-mailadressen of delen daarvan in de code. Overige eigen adressen vinkt Carien in de voorvertoning zelf uit.
- **V6:** blijft open (LET OP): de privacytekst en de bewaartermijn legt Carst vast; tot dan verandert `privacy.html` niet.
- **V7:** contacten met Bron "Websiteleden" of "Formulierinzending" staan standaard uit (geen bestelling); "Wix Stores" standaard aan. De bron staat zichtbaar in de voorvertoning.
- **V8:** wijzigen vanuit het factuurscherm blijft bestaan, naast het klantscherm (zelfde route en validatie).
