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
| Controleren | website-controleur | AKKOORD — versie-409, verwijderen met NOT EXISTS in één DELETE (race-test), vaste kopie, rollen/Origin/503, logs en één klantformulier aangetoond; npm test 395/395; geen Wix-CSV in de repo |
| Ontwerpgate | website-ontwerper | ONTWERP AKKOORD — K1 volgt K-O1–K-O10 en K-O17 op 360/390/664/768/1440, beide rollen; daarna de :focus-regel van de 409-melding weggehaald (gelijk aan facturen) |
| Preview bekeken | Carst | |
| Live gezet (merge) | Carst | |

## Ontwerprichting (website-ontwerper, 30 dec.)

*(Vervangen door "Besluit Carst 30 dec.: tab Klanten" hieronder.)* **Plek: subscherm onder Facturen, geen vijfde tab.** Op 360 px is 301 px ruimte; vier tabs nemen 282 px, met "Klanten" erbij 337 px (breekt O1 al op 390 px). Klanten hoort bij facturen. Adressen `#klanten`, `#klant/nieuw`, `#klant/<id>`, `#klanten/import`; `beheer.js` (`tabUitAdres`) en `facturen.js` koppelen ze aan tab Facturen (blijft actief). Op de factuurlijst in het `.balkje` een link "Klanten" (`.terug`, 600, 16 px, ≥ 44 px, onderstreept): vanaf 761 px rechts van de kop "Facturen" (knop "+ Nieuwe factuur" rechts), tot 760 px op een eigen regel onder kop en knop (`order: 3; flex: 1 1 100%`); "+ Nieuwe factuur" blijft de enige hoofdknop en zonder scrollen in beeld (O2). Elk klantscherm begint met een terug-link ("← Facturen" op de lijst, "← Klanten" op klantscherm en import).

**K1 · Klantenlijst (`#klanten`).** Volgorde: "← Facturen"; `.balkje` met h2 "Klanten" en hoofdknop "+ Nieuwe klant" (alleen `schrijven`); statusmelding; zoekveld (`.zoek .veld-blok`, `type="search"`, max. 480 px, label "Zoek een klant", hulp "Op naam, e-mail, plaats, postcode of telefoon."); aantal (`aria-live="polite"`: "12 klanten", tijdens zoeken "3 van 12 klanten"); lijst; onderaan `.onderlink` "Contacten importeren uit Wix" (`.terug`, alleen `schrijven`). Lijst: tot 760 px `.lijst-kaarten` (hele kaart is de link, ≥ 64 px; regel 1 naam, regel 2 plaats · e-mail, of telefoon zonder e-mail; `overflow-wrap: anywhere`); vanaf 761 px `.lijst-tabel` met `caption` "Klanten, op naam", `th scope="col"`: Naam (link) · Plaats · Contact; hele rij aanklikbaar. Sorteren op naam zonder hoofdlettergevoeligheid; ontbrekend gegeven = lege cel. Leeg: "Nog geen klanten." en voor `schrijven` `.knop` "+ Nieuwe klant" en `.knop` "Importeren uit Wix". Geen treffers: "Geen klanten gevonden voor “…”." 503: "De klanten zijn nog niet beschikbaar: de opslag is nog niet ingesteld." (`.melding`).

**K1 · Klantscherm (`#klant/<id>`, `#klant/nieuw`).** "← Klanten" → h2 met de naam ("Nieuwe klant"; focus) → statusmelding → gegevens → "Facturen" (`.apart`) → "Verwijderen" (`.apart`, alleen `schrijven`). `schrijven`: direct het gedeelde klantformulier (`KLANTVELDEN`, `VERZENDVELDEN`, "Verzendadres is anders") in `.factuur-form`, `.acties` met hoofdknop "Opslaan" (nieuw: "Klant opslaan") en `.knop-tekst` "Annuleren"; geen vaste balk; na opslaan "Klant opgeslagen" (`role="status"`), nieuw → `#klant/<id>`; fouten per veld (`.fout`, `aria-invalid`, focus eerste fout); 409: `.melding` (`role="alert"`, focus) "Deze klant is intussen gewijzigd. Je wijzigingen zijn niet opgeslagen." met knop "Nieuwste gegevens laden", invoer blijft. `lezen`: `dl.gegevens` (Naam, Adres, Verzendadres alleen als anders, E-mail, Telefoon), geen velden of knoppen in de DOM. Facturen: h3 "Facturen", kaarten/tabel zoals de factuurlijst (nummer of "Concept", datum, `statusLabel`, totaal rechts `tabular-nums`, link `#factuur/<id>`; bij een definitieve factuur met een andere naam in de vaste kopie die naam als tweede regel); zonder: "Nog geen facturen voor deze klant." Verwijderen (h3 "Verwijderen"): geen facturen → `.knop` "Klant verwijderen" → `bevestig()` ("Klant verwijderen?", Naam, "Dit kun je niet ongedaan maken.", "Annuleren" (focus) / "Verwijderen") → `#klanten` met "<naam> is verwijderd", focus op de kop; alleen concepten → geen knop, zin "Deze klant staat op een concept. Haal eerst het concept weg; daarna kun je de klant verwijderen."; definitieve factuur → geen knop, zin "Deze klant staat op een definitieve factuur en blijft daarom bewaard (bewaarplicht 7 jaar)." (gelijk aan de 409 van de Worker). `lezen`: geen sectie Verwijderen.

**K2 · Importeren uit Wix (`#klanten/import`, alleen `schrijven`; `lezen` → `#klanten`)**, patroon S5:
1. Stap 1: "← Klanten", h2 "Contacten importeren uit Wix", `.meekijken.import-letop` "**Let op:** bekijk de eerste keer alleen de voorvertoning en sla nog niets op. Klopt er iets niet? Geef Carst dan door wat het scherm laat zien, zonder namen of adressen.", veld "Wix-export (.csv)" met hulp "De contactenexport van Wix, hooguit 1 MB. Het bestand blijft op je apparaat en wordt niet bewaard.", hoofdknop "Bekijk de voorvertoning"; bestandsfout als `.fout`.
2. Geen Wix-bestand: h2 "Dit lijkt geen contactenexport van Wix", `.melding` "Er is niets opgeslagen." met de ontbrekende kolommen, knop "Kies een ander bestand".
3. Voorvertoning: "← Kies een ander bestand", h2 "Voorvertoning: y contacten" (focus), samenvatting ("7 gekozen. 2 staan uit; je kunt ze zelf aanzetten. 2 kun je niet kiezen."), "Alles kiezen · Niets kiezen" (`.knop-tekst`, ≥ 44 px, alleen kiesbare), lijst in bestandsvolgorde, onderaan "Annuleren"; vaste balk `.vast` met "x van y gekozen" (`aria-live`) en hoofdknop "Opslaan"; 0 gekozen → fout "Kies minstens één contact."; niets te kiezen → geen balk, zin "Alle contacten staan al in je klanten of kun je niet kiezen. Er is niets te importeren." met "← Klanten".
4. Per contact een `.kaart` (max. 720 px): `.vinkje` met de naam (of e-mail) als label; daaronder e-mail, **telefoon**, factuuradres (land alleen als niet Nederland), "Verzendadres: …" (alleen als anders), "Bron: …"; `.import-meldingen` (bijv. "1 ander adres niet overgenomen", "adres 3 zonder straat niet overgenomen"); `aria-describedby` naar reden en meldingen.
5. Redenen zonder kleur te onderscheiden: **Staat uit** (eigen adres, Wix-testcontact, geen naam, Websiteleden, Formulierinzending): leeg vakje + label `.status.concept` (gestippeld) "Staat uit: <reden>". **Niet te kiezen** (geen naam én geen e-mail, dubbel): geen vakje (streepje `aria-hidden`), kaart op grijsblauw met inkt, label met rand links 3 px terracotta "Niet te kiezen: <reden>" (bijv. "Staat al in je klanten"), geen tabstop.
6. 422: `.melding` (`role="alert"`, focus) "Er is niets opgeslagen. Bij 1 contact klopt iets niet:" met link per contact naar zijn kaart; fout per veld in de kaart (rand 2 px inkt); hulp "Zet het vinkje uit en sla opnieuw op. Je kunt deze klant daarna zelf toevoegen."
7. Na import: `#klanten`, focus op de kop, status "7 klanten toegevoegd" (+ " 1 overgeslagen, stond al in je klanten."); bestandsveld leeg.

**Ontwerpcriteria**
- **K-O1** *(gewijzigd, besluit Carst 30 dec.)* Op 360/390/768/1440 px vijf tabs (Facturen · Klanten · Boekingen · Overzicht · Export) op één regel, 16 px, ≥ 44 × 44, niet afgekapt, geen horizontaal scrollen; op `#klanten`, `#klant/…`, `#klanten/import` is Klanten actief (`aria-selected`), ook na vernieuwen en Terug. ~~vier tabs … geen vijfde tab; Facturen actief~~
- **K-O2** *(gewijzigd, besluit Carst 30 dec.)* Tab "Klanten" (≥ 44 × 44) en "+ Nieuwe factuur" op 390 × 844 en 390 × 664 zonder scrollen in beeld. ~~Link "Klanten"~~
- **K-O3** Elk klantscherm begint met een terug-link ≥ 44 px; per scherm hooguit één `.knop-hoofd`.
- **K-O4** Lijst ≤ 760 px kaarten (tikdoel ≥ 64 px, naam / plaats · contact), ≥ 761 px tabel met `caption` en `th scope`; sorteren op naam zonder hoofdletters.
- **K-O5** Aantal zichtbaar boven de lijst; zoeken filtert per toets; lege lijst en geen treffers tonen een zin; nergens een leeg scherm (ook niet bij 503).
- **K-O6** Eén klantformulier-component op `#klant/…` en in "Nieuwe factuur" (labels, `autocomplete`, volgorde, verzendvakje); velden ≥ 48 px, tekst 16 px, één kolom op 390.
- **K-O7** "Klant opgeslagen" zichtbaar; fout bij het veld met behoud van invoer; 409-melding boven het formulier met focus en "Nieuwste gegevens laden".
- **K-O8** Klantscherm toont "Facturen" (nummer/Concept, datum, status als tekst + tweede kenmerk, totaal rechts, link); anders "Nog geen facturen voor deze klant."
- **K-O9** "Klant verwijderen" alleen zonder facturen; venster past op 390 × 664, focus op "Annuleren", Esc sluit en focus terug; met concepten of definitieve factuur de bijbehorende zin zonder knop.
- **K-O10** Rol `lezen`: geen "+ Nieuwe klant", importlink, formulier of Verwijderen in de DOM; wel `dl.gegevens` en facturen; `#klant/nieuw` en `#klanten/import` → `#klanten`.
- **K-O11** Importlink onderaan de lijst en in de lege staat (alleen `schrijven`); stap 1 met let-op, bestandsveld en hoofdknop zonder scrollen op 390 × 664.
- **K-O12** Voorvertoning in bestandsvolgorde; per contact naam, e-mail, telefoon, factuuradres, verzendadres (als anders), bron, meldingen; niet-overgenomen adressen altijd genoemd.
- **K-O13** "Staat uit" en "Niet te kiezen" zonder kleur te onderscheiden (zie punt 5); labels ≥ 16 px en ≥ 4,5:1.
- **K-O14** "x van y gekozen" en "Opslaan" in de vaste balk, op 390 × 664 altijd in beeld, bedekt nooit een vakje met focus; "Alles/Niets kiezen" passen de telling direct aan; schermlezer hoort de telling één keer.
- **K-O15** 422 met link per fout contact naar zijn kaart (fout per veld); "geen Wix-bestand" eigen scherm met ontbrekende kolommen, zonder voorvertoning of opslaan.
- **K-O16** Na import de lijst met "x klanten toegevoegd" (en "y overgeslagen") en focus op de kop; nieuwe klanten ook in de klantzoeker van "Nieuwe factuur".
- **K-O17** Op 360, 390 × 844, 390 × 664, 768 en 1440 px geen horizontaal scrollen (ook met e-mail van 54 tekens zonder spatie en lange plaatsnamen); tikdoelen ≥ 44 × 44; axe 0 overtredingen.

**Schermafdrukken** (1440, 768, 390; met * ook 390 × 664): K1 beide rollen: `beheer-facturen-<rol>` (met link Klanten) *, `beheer-klanten-<rol>` *, `beheer-klanten-leeg-<rol>`, `beheer-klanten-zoek-geen-<rol>`, `beheer-klant-<variant>-<rol>` (geen factuur, alleen concept, definitief, apart verzendadres) *; K1 `schrijven`: `beheer-klant-nieuw` *, `beheer-klant-fout`, `beheer-klant-gewijzigd-409`, `beheer-klant-verwijderen` *; K2 `schrijven`: `beheer-klanten-import` *, `beheer-klanten-import-voorvertoning` (boven, midden, onder) *, `beheer-klanten-import-geen-wix`, `beheer-klanten-import-fout`, `beheer-klanten-na-import` *. De visuele basis `beheer-facturen-*` wijkt bewust af (link Klanten).

**Volgorde (hoofdsessie):** K2 gebruikt de importpatronen van S5 (`import.js`, `.import-*`); de bouw van K2 start pas als S5 (#105) op main staat (rebase), en definieert die klassen niet dubbel.

## Besluit Carst 30 dec.: tab Klanten

Carst (chat 30 dec. 14:36): "Ik wil ook een tab met alle klanten zien." Gekozen: **vijf tabs op één regel: Facturen · Klanten · Boekingen · Overzicht · Export**. Dit vervangt de plek "subscherm onder Facturen" uit de Ontwerprichting.

1. Tab **Klanten** direct na Facturen (`role="tab"`, eigen paneel `#paneel-klanten`). De adressen `#klanten`, `#klant/…` en `#klanten/import` maken de tab Klanten actief, niet Facturen. De link "Klanten" op de factuurlijst en de terug-link "← Facturen" op de klantenlijst vervallen; "← Klanten" op klantscherm en import blijft.
2. "Exporteren" heet voortaan **Export**: de tab en de kop van het paneel (gelijk aan de tab). Het adres blijft `#exporteren`.
3. Vijf tabs op één regel op 360, 390, 768 en 1440 px, tekst 16 px, tikdoel ≥ 44 px, geen horizontaal scrollen. Past het op 360 px niet binnen de zijmarges, dan mag de tabrij tot 760 px in de zijmarge lopen, maar nooit kleinere letters dan 16 px en nooit afgekapte tekst. Gemeten: op 360 px is binnen de zijmarges 301 px ruimte en zijn ca. 313 px nodig, dus loopt de tabrij tot 760 px tot 8 px van de schermrand.
4. K-O1 wordt "vijf tabs", K-O2 wordt "tab Klanten ≥ 44 px" (zie de ontwerpcriteria hierboven). De visuele basis van de beheerschermen wijkt hierdoor bewust af (tabrij).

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

## Verloop (K1)
| Stap | Wie | Uitkomst |
|---|---|---|
| Bouwen | website-bouwer | K1 gebouwd op `wijziging/beheer-klanten`, zonder nieuwe migratie. Worker: `wijzigKlant` controleert de versie (`WHERE … AND versie = ?`, 409 "Deze klant is intussen gewijzigd. Je wijzigingen zijn niet opgeslagen."); DELETE alleen zonder enige factuur (`NOT EXISTS` in dezelfde DELETE), 409 met `reden` `concept` of `definitief` en de zinnen van de Ontwerprichting; `GET /klanten/<id>` geeft de facturen van de klant (definitief met de naam uit de vaste kopie) en `verwijderen`. Scherm: subscherm onder Facturen (link "Klanten" in het `.balkje`, geen vijfde tab), `klanten.js` (lijst, zoeken, aantal, klantscherm, facturen, verwijderen, rol lezen met `dl.gegevens`) en `klantformulier.js` (één klantformulier, ook in "Nieuwe factuur"). Testopslag: negen verzonnen klanten in alle varianten. Tests: `tests/beheer-klanten.test.js` (nieuw), `tests/e2e/beheer-klanten.spec.js` (nieuw), klantschermen in `beheer-toegankelijkheid.spec.js`; in `tests/beheer-factuur.test.js` sturen twee bestaande PUT's op een klant nu de versie mee en toetsen dat de wijziging slaagt (strenger, niet losser). Uitkomst lokaal: `npm test` 350/350 groen; sitecontrole groen; beheer-e2e (desktop, tablet, mobiel) 373 groen, 1 rood: `beheer-overzicht.spec.js` "iets klopt niet … binnen 1 s" faalt ook op `origin/main` (3 van 10 keer serieel), dus al bestaand en niet door K1. Niet lokaal te draaien: echte axe (stub; de nieuwe axe-stappen liepen wel door met een tijdelijke nep-axe), WebKit (iphone) en Lighthouse; `npm run check` volledig groen moet dus in CI blijken |
| Controleren | website-controleur | |
| Ontwerpgate | website-ontwerper | |
| Preview bekeken | Carst | |
| Live gezet (merge) | Carst | |

## Verloop (K2)
| Stap | Wie | Uitkomst |
|---|---|---|
| Bouwen | website-bouwer | K2 gebouwd op `wijziging/beheer-klanten-import` (bovenop K1), zonder nieuwe migratie. Browser: `public/beheer/klanten-import-lezen.js` (pure functies: CSV met BOM, komma/puntkomma, aanhalingstekens, `""` en regeleinden, CRLF/LF/CR; kolommen op kopnaam; velden overzetten volgens criterium 4 en V3/V4; redenen volgens criterium 6 en V5/V7) en `klanten-import.js` (`#klanten/import`, punt 1–7 en K-O11–K-O17; link onderaan de lijst en in de lege staat; hergebruikt `.import-letop`, `.import-form`, `.import-indeling`, `.import-carst`, `.import-meldingen`, `.import-onderaan`, `.kaart`, `.vinkje`, `.status.concept`, `.vast`; eigen klassen alleen `klant-import-*`). Worker: `src/beheer/klanten-import-api.js` (`POST /api/beheer/klanten/import`, `GET /api/beheer/klanten/eigen-adressen`, beide alleen `schrijven`, vóór `/klanten/<id>`), `importeerKlanten` in `opslag.js` (één batch, `NOT EXISTS` op `lower(email)`) en in de testopslag; `leesJson` uit `import-api.js` met een eigen grens (1 MB). Eigen adressen: `ONTVANGER` + Instellingen + `BEHEER_ROLLEN` (`adressenUitRollen`, via `src/worker.js`), dus geen adres in `src/beheer` of `public/beheer` (R1 van `beheer-basis.test.js` blijft streng); het Wix-testcontact wordt daarom herkend aan het voorbeelddomein `mijnwebsite.com`. Afwijking met reden: staat dezelfde postcode ook vooraan in het plaatsveld (komt in de echte export voor), dan gaat die er ook uit; een andere postcode daar geeft een melding. Fixture `tests/fixtures/wix-contacten-voorbeeld.csv` (VERZONNEN, letterlijke kopregel V2, 14 contacten met alle lastige gevallen) + `.json` (met de hand); `.gitignore`: `*.csv` met alleen die uitzondering. Echte CSV alleen gelezen voor aantallen (zie hieronder), niet gekopieerd. Uitkomst lokaal: `npm test` 435/435 groen (nieuw: `tests/beheer-klanten-import.test.js`); sitecontrole groen; beheer-e2e (desktop, tablet, mobiel) 392 groen, 0 rood, de axe-tests niet meegeteld: die falen lokaal met de stub (die gooit bij analyze() altijd een fout); de axe-stappen van klanten en import liepen met een tijdelijke nep-axe door, 12/12. Niet lokaal te draaien: echte axe, WebKit (iphone) en Lighthouse; `npm run check` volledig groen moet in CI blijken. Echte CSV (alleen aantallen, met alleen `ONTVANGER` als eigen adres): 10 contacten, 5 standaard aan, 5 standaard uit (1 eigen adres, 1 testcontact van Wix, 1 geen naam, 1 bron Websiteleden, 1 bron Formulierinzending), 0 niet te kiezen; meldingen: 3 × adres zonder straat niet overgenomen, 2 × postcode uit het plaatsveld gehaald, 1 × ander adres niet overgenomen |
| Controleren | website-controleur | AKKOORD — CSV-lezer (BOM, aanhalingstekens, regeleinden) en textContent aangetoond; Worker per klant via controleerKlant, 500/1 MB, alles of niets met NOT EXISTS op lower(email) (race-test); rol/Origin/503 en eigen-adressen alleen schrijven; afwijkingen akkoord; geen echte gegevens in de repo |
| Ontwerpgate (ronde 1) | website-ontwerper | ONTWERP NIET AKKOORD — vaste balk van de importvoorvertoning op desktop 1120 px breed; moet de kolom van 720 px volgen |
| Bouwen (ronde 2) | website-bouwer | Gerebased op de nieuwe K1 (`2f9dfab`, met S6); conflicten in `CLAUDE.md`, `src/beheer/api.js`, `scripts/schermafdrukken.py` en `beheer-toegankelijkheid.spec.js` opgelost met beide kanten. MOET: lijst, "Annuleren" en `.vast` staan in één blok `.klant-import-kolom` (max. 720 px, zoals `.boeking-form`), dus "Opslaan" staat onder de rechterrand van de kaarten; e2e toetst op 1440 dat de rechterrand van Opslaan gelijk is aan die van de kaarten (± 1 px) en dat de balk ≤ 720 px + zijmarges is (ook in de hoofdtest op elk scherm). Kan-beter: label "Staat uit: …" springt 32 px in met de tekst (op mobiel 0, zoals de tekst); balk "x van y kiesbare gekozen"; stap 1 tot 760 px 8 px minder ruimte boven de Let op; melding bij "geen Wix-bestand" begint met "Er is niets opgeslagen."; de knop in de lege staat heet ook "Contacten importeren uit Wix". `docs/beheer.md`: losse kopregel opgeruimd. Uitkomst lokaal: `npm test` 461/462 groen, 1 overgeslagen (de LibreOffice-test van S6, alleen in CI); beheer-e2e (desktop, tablet, mobiel) 423 groen; 84 rood, allemaal axe-tests in `beheer-toegankelijkheid.spec.js` die lokaal falen met de stub (`axe-stub`), en 108 overgeslagen; de axe-stappen van klanten en import liepen met een tijdelijke nep-axe door, 12/12. Echte axe, WebKit en Lighthouse alleen in CI |
| Bouwen (ronde 3) | website-bouwer | Besluit Carst 30 dec. 14:36: vijf tabs Facturen · Klanten · Boekingen · Overzicht · Export. Tab Klanten met eigen paneel `#paneel-klanten` (`#klanten-app`, statusmelding `#klant-status`); `#klanten`, `#klant/…` en `#klanten/import` maken Klanten actief (`beheer.js`), de routing blijft in `facturen.js` (`klantScherm`); link "Klanten" op de factuurlijst en "← Facturen" op de klantenlijst weg; "← Klanten" op klantscherm en import blijft. "Exporteren" → "Export" (tab en kop; adres `#exporteren` blijft). Tabs tot 760 px: rij in de zijmarge tot 8 px van de schermrand, `flex: 1 1 auto`, 16 px. Gemeten (Facturen actief / Boekingen actief): 360 px Facturen 72,6/69,0 · Klanten 62,3 · Boekingen 81,4/85,1 · Overzicht 73,8 · Export 53,8 (laatste rechts 352); 390 px 78,6/75,0 · 68,3 · 87,4/91,1 · 79,8 · 59,8 (laatste rechts 382); 768 en 1440 ongewijzigd binnen de marges; overal 48 px hoog, niet afgekapt, geen horizontaal scrollen. Tests: "vier tabs" → "vijf tabs" met dezelfde strengheid, strenger: met elke tab actief (vet) op één regel, ≥ 44 × 44, 16 px, links ≥ 0 (`beheer-factuur.spec.js`), K-O1/K-O2 in `beheer-klanten.spec.js`, toetsenbord in `beheer.spec.js`, Export in `beheer-export.spec.js`, klantschermen op `#klanten-app`/`#klant-status`; één locator in de factuurtest op `#facturen-app` gezet (anders twee koppen). Uitkomst: `npm test` 461/462 (1 overgeslagen: LibreOffice, alleen CI); beheer-e2e 419 groen, 91 rood: 90 axe-stubtests en 1 keer O37 van `beheer-overzicht.spec.js` (bekend wisselvallig, daarna 18/18 groen); axe-stappen met nep-axe 90/90 |
| Ontwerpgate (ronde 2 en 3) | website-ontwerper | ONTWERP AKKOORD — vijf tabs op één regel (16 px, 48 px, tot 760 px tot 8 px van de rand) op 360/390/664/768/1440 voor beide rollen, Klanten actief op alle klantadressen; vaste balk van de import in de kolom van 720 px; daarna schermafdrukken.py naar #klanten-app/#klant-status gezet |
| Bouwen (CI-fix K-O11) | website-bouwer | CI (PR #109) tekende stap 1 op 390 × 664 iets hoger: "Bekijk de voorvertoning" maar 68 % in beeld. Opgelost in de site, tot 760 px: paneel boven 12 px, Let op 8/12 px padding en 8 px eronder, bestandsveld 48 px (padding 4 px zoals de S5-import), 8 px tussen veld en knop; tekst 16 px, tikdoelen ≥ 44 px. Gemeten lokaal op 390 × 664: onderrand knop 617 px (was 655), dus 47 px boven de vouw; de e2e toetst nu ook ≤ 624 px. `npm test` 461/462 (1 overgeslagen, alleen CI), `beheer-klanten-import.spec.js` + `beheer-klanten.spec.js` 89/89 groen |
| Preview bekeken | Carst | |
| Live gezet (merge) | Carst | |
