# Beheer: factuur maken (luxmini.nl/beheer)

- **Datum:** 2026-12-28
- **Aangevraagd door:** Carst (wens issue #35, besluiten 28 dec. via keuzevragen)
- **Branch:** `wijziging/beheer-factuur` (vanaf `origin/main`)
- **Issue:** #35. De pull request bevat `Closes #35`. Bouwt voort op S1 (#44) van `2026-11-07-beheer-administratie.md`; de koppeling met S2 (#45) en S4 (#47) wordt hier alleen voorbereid (zie "Koppeling later").
- **Risico:** **hoog.** Nieuwe D1-migratie, nieuwe schrijfroutes in de Worker en voor het eerst persoonsgegevens van klanten, IBAN en btw-id in de opslag, in een openbare repository. Raakt het contactformulier, de doorverwijzingen en `.github/workflows/` niet. `wrangler.jsonc` verandert naar verwachting niet (de binding `BEHEER_DB` staat al klaar als commentaar). Aan de publieke site verandert niets, behalve eventueel `privacy.html` na akkoord (LET OP 1).

## Doel
Carien maakt op luxmini.nl/beheer in ongeveer een minuut een correcte factuur. Ze kiest of typt een klant, vult regels in, de btw wordt berekend en ze bewaart de factuur als PDF (A4) die ze zelf verstuurt. Daarna is Wix Facturen niet meer nodig.

## User journey "Factuur maken"

**Wie:** Carien (rol `schrijven`, meestal op de telefoon), Carst (`schrijven`), de accountant (`lezen`).
**Wil:** snel een factuur maken die aan de wet voldoet, met haar eigen logo en gegevens.
**Zodat:** de klant weet wat en hoe hij moet betalen, en de nummering en btw altijd kloppen.

1. Eén keer: Instellingen invullen (btw-id, IBAN, tenaamstelling, betaaltermijn, standaardvoorwaarden).
2. "Nieuwe factuur": bestaande klant kiezen of een nieuwe invullen.
3. Regels toevoegen: met snelinvullen voor een kraamcadeaubox, of als vrije regel.
4. Controleren (subtotaal, btw per tarief, totaal, al betaald, openstaand) en opslaan als concept.
5. "Definitief maken": de factuur krijgt het volgende nummer en kan daarna niet meer worden gewijzigd.
6. "Opslaan als PDF" (printweergave A4) en zelf versturen.
7. Later: als betaald markeren (datum en bedrag), of een creditfactuur maken.

## Wettelijke factuurvereisten (NL)

**Bron:** Belastingdienst, "Factuureisen" (belastingdienst.nl → Zakelijk → Btw → Administratie bijhouden → Facturen maken → Factuureisen). **LET OP:** de planner kon de pagina in deze sessie niet openen (geen webtoegang). De lijst hieronder komt uit algemene kennis. De bouwer of controleur legt hem naast de actuele pagina en zet de exacte URL en datum van raadplegen in het Verloop. Wijkt de pagina af, dan geldt de pagina.

| # | Eis | Waar het vandaan komt in de factuur |
|---|---|---|
| W1 | Volledige naam en adres van de ondernemer | Instellingen (standaard: LUX mini, Sperwerstraat 10, 6035 GH Ospel, Nederland) |
| W2 | Volledige naam en adres van de afnemer | Klant: naam + factuuradres |
| W3 | Btw-identificatienummer van de ondernemer | Instellingen (Carien vult in; nooit in de repo) |
| W4 | KvK-nummer | Instellingen, standaard 78234654 |
| W5 | Factuurdatum | Uitgiftedatum |
| W6 | Uniek, opeenvolgend factuurnummer (één doorlopende reeks; meerdere reeksen mogen, elk doorlopend) | Teller in D1 |
| W7 | Omschrijving: hoeveelheid en soort van de geleverde goederen of diensten | Regels (aantal + omschrijving) |
| W8 | Datum van levering, of van de vooruitbetaling als die eerder is dan de factuurdatum | Veld leverdatum (zie V6) |
| W9 | Bedrag exclusief btw per tarief, het tarief en het btw-bedrag | Totalenblok per tarief |
| W10 | Eenheidsprijs exclusief btw en kortingen die niet in de eenheidsprijs zitten | Regels (zie V7) |
| W11 | Bij 0 % of een vrijstelling: vermelding van de reden | Veld "Reden 0 %" (criterium 11) |
| W12 | Bewaarplicht 7 jaar | Definitieve facturen worden nooit verwijderd (criterium 9) |

Verder van belang (navragen bij de accountant, V3): een factuur aan een particulier is meestal niet verplicht, maar als Carien er een maakt, moet hij kloppen. Er bestaat een vereenvoudigde factuur tot € 100. Gebruikt Carien de kleineondernemersregeling (KOR), dan komt er geen btw op de factuur.

## Acceptatiecriteria

### Opslag en nummering
1. **Migratie** `migrations/0002_facturen.sql` (de bestaande `0001` blijft ongewijzigd) maakt:
   - `instellingen`: één rij met bedrijfsnaam, adres, e-mail, telefoon, KvK, btw-id, IBAN, tenaamstelling, betaaltermijn in dagen (standaard 30), standaardvoorwaarden, standaardopmerking, volgend factuurnummer, gewijzigd door en op;
   - `klanten`: naam, e-mail, telefoon, factuuradres, verzendadres (leeg = gelijk aan factuuradres), aangemaakt/gewijzigd door en op;
   - `facturen`: status `concept` | `definitief`, nummer (NULL zolang concept, `UNIQUE`), soort `factuur` | `credit` met verwijzing naar het originele factuurnummer, titel, uitgiftedatum, vervaldatum, leverdatum, opmerkingen, voorwaarden, betaallink, al betaald (cent), betaald op, en een **vaste kopie** van de klant- en bedrijfsgegevens (incl. IBAN, tenaamstelling, btw-id) op het moment van definitief maken; `versie` voor gelijktijdig wijzigen; een lege, nog ongebruikte kolom `boeking_id` (NULL, verwijst naar `boekingen`) voor later;
   - `factuurregels`: volgorde, omschrijving, aantal (geheel getal 1–999), prijs per stuk **inclusief** btw in centen, btw-tarief (21, 9 of 0; CHECK).
   Alle bedragen zijn gehele centen. Het bestand bevat geen gegevens.
2. **Nummer pas bij definitief.** Een concept heeft geen nummer, dus een verwijderd concept laat geen gat. "Definitief maken" geeft het nummer uit de teller (`instellingen.volgend factuurnummer`) en hoogt die op in **één D1-batch** (één transactie), met `UNIQUE` op het nummer als laatste vangnet. Weergave met zeven cijfers en `#`, zoals Wix: `#0000006` (formaat en startnummer: V1).
3. **Geen dubbelen, ook niet tegelijk.** Een unit-test maakt 20 concepten tegelijk definitief (`Promise.all`) en controleert: 20 verschillende nummers, opeenvolgend en zonder gat. Ook een definitieve factuur opnieuw definitief maken geeft geen nieuw nummer (409). De test draait op de echte SQL van de migratie (bijv. met `node:sqlite` als de Node-versie in CI dat heeft; geen nieuwe npm-afhankelijkheid) én op de geheugenopslag van de testmodus.
4. **Startnummer.** Het volgende nummer is in Instellingen aan te passen **zolang er nog geen definitieve factuur is** (om de Wix-reeks voort te zetten). Daarna weigert de API dat (409) en toont het scherm het als vast gegeven.

### Btw en bedragen
5. **Prijzen zijn inclusief btw** (besluit Carst). Standaard tarief per regel 21 %; 9 % en 0 % zijn per regel te kiezen.
6. **Berekening (vast, getest):**
   - regeltotaal incl. = aantal × prijs per stuk incl. (exact, in centen);
   - per tarief: totaal incl. = som van de regeltotalen met dat tarief; **btw = afronden(totaal incl. × tarief / (100 + tarief))** op hele centen, half naar boven (0,5 cent → 1 cent); excl. = totaal incl. − btw. Zo telt de factuur altijd precies op tot de ronde prijzen (€ 35,00 blijft € 35,00);
   - subtotaal excl., btw per tarief en totaal incl. staan apart in het totalenblok; totaal incl. = som van alle regeltotalen;
   - openstaand = totaal incl. − al betaald (mag 0 zijn, nooit negatief: dan validatiefout).
   Unit-tests met deze verwachte waarden (met de hand berekend, niet met de app-code):
   - 1 × € 35,00 (21 %) → btw € 6,07, excl. € 28,93, totaal € 35,00;
   - 1 × € 50,00 → btw € 8,68; 1 × € 65,00 → btw € 11,28; 1 × € 80,00 → btw € 13,88;
   - 2 regels van € 1,00 (21 %) → btw € 0,35 (per tarief afgerond; per regel zou € 0,34 geven), excl. € 1,65;
   - 1 × € 10,90 (9 %) + 1 × € 35,00 (21 %) → 9 %: btw € 0,90, excl. € 10,00; 21 %: btw € 6,07; totaal € 45,90;
   - 0 % → btw € 0,00, excl. = incl.;
   - korting −€ 5,00 (21 %) op 1 × € 35,00 → totaal € 30,00, btw € 5,21, excl. € 24,79.
7. **Korting** is een eigen regel met een negatief bedrag en een eigen tarief (standaard 21 %), omschrijving verplicht (bijv. "Korting"). Een tarief met een negatief totaal incl. geeft een validatiefout, behalve op een creditfactuur.
8. **Bedraginvoer** gebruikt dezelfde omzetting als de rest van beheer ("35", "35,00", "€ 35", "1.234,56" → centen; unit-test); weergave `€ 1.234,56`, rechts uitgelijnd, `tabular-nums`.

### Definitief, correcties en betalen
9. **Na definitief niet meer wijzigen.** PUT, PATCH en DELETE op de inhoud van een definitieve factuur geven 409 met de melding dat een definitieve factuur niet meer kan worden gewijzigd; het scherm toont geen wijzig- of verwijderknop. Definitieve facturen worden nooit verwijderd (bewaarplicht, W12). Alleen de betaalstatus (al betaald, betaald op) mag nog veranderen; dat staat met wie en wanneer in de factuur. Een concept mag worden gewijzigd en verwijderd (met bevestiging).
10. **Creditfactuur** (voorstel, zie V2): bij een definitieve factuur maakt "Creditfactuur maken" een concept met dezelfde regels en negatieve bedragen, soort `credit` en de tekst "Creditfactuur bij factuur #000000x". Na definitief krijgt hij een eigen nummer uit dezelfde reeks.
11. **0 %:** heeft een factuur een regel met 0 %, dan is het veld "Reden 0 %" verplicht en staat die tekst op de factuur bij het totalenblok (W11).
12. **Betalen op de factuur:** onderaan staan IBAN, tenaamstelling en "Vermeld bij je betaling: factuurnummer #000000x" (uit de vaste kopie, criterium 1). Is er een betaallink ingevuld (alleen `https://`, max. 300 tekens), dan staat die erbij als zichtbare link met de volledige URL (ook leesbaar op papier). Geen betaalprovider, geen QR-code.

### Validatie (in de Worker, niet alleen in de browser)
13. Concept opslaan vraagt alleen een klantnaam. **Definitief maken** vraagt: klantnaam en factuuradres (W2); minstens één regel; per regel omschrijving (1–300 tekens), aantal 1–999, prijs ≠ 0 en tussen −€ 10.000,00 en € 10.000,00; tarief 21, 9 of 0; uitgiftedatum geldig; vervaldatum niet vóór de uitgiftedatum; leverdatum geldig of leeg (V6); e-mail (als ingevuld) met één `@`; titel ≤ 120, opmerkingen en voorwaarden ≤ 2000 tekens; al betaald 0 ≤ … ≤ totaal; én in Instellingen een btw-id, IBAN en tenaamstelling. Ontbreken die, dan: "Vul eerst je btw-id en IBAN in bij Instellingen." met een link daarheen.
14. Btw-id en IBAN worden gecontroleerd op vorm: IBAN met de mod-97-controle (alleen NL of EU-landcode), btw-id NL volgens `NL` + 9 cijfers + `B` + 2 cijfers. Fout → melding bij het veld, niets opgeslagen. Tekst wordt opgeslagen als tekst en in de weergave altijd geëscaped (unit-test: een omschrijving met `<script>` of `"` komt letterlijk in beeld).
15. Elke fout heeft een eigen melding bij het veld, in gewone taal met een voorbeeld (zoals O18 van de beheerbrief); de invoer blijft staan. Gelijktijdig wijzigen van een concept met een verouderde versie: 409 en de melding dat het concept intussen is gewijzigd.

### Rollen, toegang en logs
16. Alle routes vallen onder `/beheer*` en `/api/beheer/*` en gaan door `behandelBeheer` (dezelfde JWT-, rol- en Origin-controle en headers R5–R9). Unit- en e2e-tests:
    - zonder geldige JWT: 403 op elke nieuwe route (ook de printweergave), zonder gegevens in het antwoord;
    - rol `lezen`: mag facturen, klanten en de printweergave bekijken en de PDF maken; krijgt 403 op elke POST/PUT/PATCH/DELETE (nieuwe factuur, klant, instellingen, definitief maken, betaald markeren, credit); het scherm toont daarvoor geen knoppen;
    - POST zonder of met vreemde `Origin`: 403;
    - met geldige inlog maar zonder `BEHEER_DB`: 503 "Opslag nog niet ingesteld" op alle factuur-, klant- en instellingenroutes; het scherm toont dan een nette melding in plaats van een leeg formulier.
17. **Geen gegevens in logs:** een unit-test vangt `console.*` af tijdens een volledige ronde (klant, factuur, definitief, PDF-weergave, betaald) en controleert dat namen, adressen, e-mail, telefoon, IBAN, btw-id, omschrijvingen en bedragen van de testgegevens er niet in staan. Fouten loggen alleen een code en de route.
18. **Geen echte gegevens in de repository** (R1): alle testklanten en -instellingen zijn verzonnen (adressen op `voorbeeld.test`, IBAN alleen `NL00TEST0000000000` in testmodus, btw-id alleen een duidelijk nep-nummer in testmodus). Een unit-test scant `src/`, `public/`, `tests/`, `docs/` en `migrations/` en faalt op elk IBAN-patroon behalve `NL00TEST0000000000`. Er komen geen schermafdrukken van Wix of echte facturen in de repo.

### Testmodus
19. `scripts/serveer.mjs` krijgt in de geheugenopslag verzonnen klanten (minstens drie, één met een apart verzendadres), ingevulde testinstellingen, één concept en twee definitieve facturen (één met 9 % en korting). De header `x-testopslag: geen` geeft opslag `null` (voor de 503-test). Testmodus alleen in `serveer.mjs` (R14, R15a blijft groen). `scripts/schermafdrukken.py` krijgt de schermen factuurlijst, nieuwe factuur, instellingen en printweergave, voor rol `schrijven` en `lezen`.

### PDF en printweergave
20. **Aanpak release 1: printweergave** (zie "Afweging PDF"). Elke factuur heeft een printweergave onder `/beheer/…` (eigen HTML, geen inline script, CSP blijft gelijk) met een knop "Opslaan als PDF" die `window.print()` aanroept. `@page { size: A4; margin: … }`; bij `media print` zijn knoppen, navigatie en meldingen verborgen.
21. De printweergave toont in deze volgorde: logo LUX mini (donker) en bedrijfsgegevens (W1, e-mail, telefoon, KvK, btw-id); "Factuur" of "Creditfactuur" met nummer, uitgiftedatum, vervaldatum, leverdatum; klant (naam, factuuradres, verzendadres als dat anders is, e-mail, telefoon als ingevuld); titel; regeltabel (omschrijving, aantal, prijs per stuk, btw %, regeltotaal); totalenblok (excl. per tarief, btw per tarief, totaal incl., al betaald, openstaand); reden 0 % (als nodig); betaalgegevens (criterium 12); opmerkingen; voorwaarden. Een concept heeft de duidelijke tekst "Concept, geen geldige factuur" en geen nummer.
22. **A4 getoetst:** een e2e-test maakt met Chromium `page.pdf({ format: 'A4' })` van een testfactuur met 8 regels en controleert: precies 1 pagina, alle verplichte velden W1–W10 als tekst aanwezig, geen knoppen in de print. Bij 30 regels loopt de tabel netjes door op pagina 2 (geen afgesneden regel, tabelkop herhaald via `thead`).
23. De document-titel van de printweergave is `Factuur 0000006 LUX mini` (zo stelt de browser die naam voor als bestandsnaam).

### Snel invullen
24. "Snel invullen: kraamcadeaubox" vult een regel met formaat (€ 35, € 50, € 65, € 80 uit de inhoudsregels), thema en kledingmaat, bijv. "Kraamcadeaubox € 35 (knuffel, swaddle, broekje), thema Vos, kledingmaat 50", prijs € 35,00, tarief 21 %. Formaten, thema's en maten komen uit één bron in de code (`FORMATEN`, `THEMAS`, `MATEN` in `src/formulier.js`), niet als tweede lijst. De omschrijving blijft daarna vrij aan te passen. Andere producten zijn een vrije regel.
25. **Een minuut:** een e2e-test op 390 × 844 in testmodus maakt van "Nieuwe factuur" tot printweergave een factuur met een bestaande klant en één snelregel in hooguit 8 handelingen (tik of invoer) en zonder horizontaal scrollen.

### Schermen en toegankelijkheid
26. De facturen zijn vanaf het eerste beheerscherm met één tik bereikbaar (plek en vorm: Ontwerprichting). Lijst: nummer (of "Concept"), datum, klant, totaal, status (concept, open, betaald), nieuwste eerst; een lege lijst toont een korte zin met "Nieuwe factuur".
27. Mobiel (390 × 844 en 390 × 664): één kolom, niets scrollt horizontaal (ook de regels niet: op mobiel per regel een kaart), tikdoelen ≥ 44 × 44 px, veldtekst en labels ≥ 16 px, zoom niet geblokkeerd. Opslaan blijft bereikbaar met het toetsenbord open en bedekt geen veld of foutmelding.
28. axe: 0 overtredingen op lijst, nieuwe factuur (leeg, ingevuld, met fouten), instellingen, bevestiging "Definitief maken" en printweergave, op desktop, tablet en mobiel, voor rol `schrijven` en `lezen`. Elk veld heeft een zichtbaar label; tabellen hebben `caption` en `th scope`; volledig met toetsenbord te bedienen; focus keert terug na een bevestiging.
29. "Definitief maken" vraagt eerst bevestiging met klant, totaal en de zin dat de factuur daarna niet meer kan worden gewijzigd; de standaardfocus staat op "Annuleren".
30. Geen mail: er is geen knop of route die mailt (unit-test: de factuurcode gebruikt geen `send_email`-binding en geen `fetch` naar buiten).
31. `CLAUDE.md` (Mappen, bij `src/beheer/` en `public/beheer/`), `docs/beheer.md` (facturen, instellingen, migratie 0002 toepassen) en `docs/kwaliteit.md` (nieuwe tests) zijn bijgewerkt.
32. `npm run check` is groen. Tests, grenzen en axe-regels worden niet versoepeld.

## Afweging PDF

| | A. Printweergave (print-CSS, A4) → "Opslaan als PDF" in de browser | B. PDF in de Worker, met de hand geschreven (zonder bibliotheek) |
|---|---|---|
| Afhankelijkheid | geen | geen (eigen PDF-schrijver, ca. 300–500 regels) |
| Uiterlijk | eigen letters (Libre Caslon, Source Sans 3), logo als PNG, zoals de site | alleen standaardletters (Helvetica); logo moet als JPEG; € en ë via WinAnsi |
| Desktop | goed (Chrome, Edge, Safari: "Opslaan als PDF") | direct downloaden |
| Telefoon | Android Chrome: "Opslaan als PDF" werkt. iPhone Safari: via Deel → Afdrukken → Deel → Bewaar in Bestanden, een paar stappen meer | direct downloaden, ook op de iPhone |
| Testbaar | Playwright `page.pdf()` (criterium 22) | unit-test op de bytes; uiterlijk lastiger te toetsen |
| Risico | klein; de browser bepaalt marges (opgevangen met `@page`) | meer code om te onderhouden, fouten in tekst of afbreken van regels |

**Voorstel: A in deze wijziging.** B kan later als eigen story als het op de iPhone te omslachtig blijkt (V5). De bouwer zet een korte uitleg "Zo bewaar je de PDF op je telefoon" bij de knop (tekst door de ontwerper).

## Koppeling later (S2 en S4), niet nu bouwen
- **S2 Boekingen:** zodra een factuur als betaald is gemarkeerd, kan beheer later een boeking voorstellen: ontvangen, bank, datum = betaald op, bedrag = al betaald, omschrijving "Factuur #000000x", rubriek 1300 Verkopen, btw-code 1. Carien bevestigt die. De kolom `facturen.boeking_id` bewaart dan de koppeling, zodat er nooit twee keer wordt geboekt.
- **S4 Btw-aangifte:** de Excel rekent de btw nu over ontvangsten op de bank (`bedrag / 121 × 21`). Facturen rekenen per tarief over de factuur (criterium 6). Bij een factuur met 9 % of 0 % klopt de Excelmethode niet. Of de aangifte de facturen (factuurstelsel) of de ontvangsten (kasstelsel) volgt, beslist de accountant (zie V10 van de beheerbrief). Daarom bewaart de opslag de btw per tarief afleidbaar uit de regels.

## Ontwerprichting

## Ontwerprichting

*Website-ontwerper, 28 dec. 2026. Uitgangspunt: Ontwerprichting 1 en O1–O22 van `2026-11-07-beheer-administratie.md` (hieronder "beheer-O…"). Proefbeeld en schermafdrukken: `/home/claude/werk/factuur/proef/` (buiten de repo, alleen verzonnen testwaarden).*

1. **Huisstijl en patronen: hetzelfde rustige werkscherm als S1.** Je bouwt verder op `beheer.css` en voegt geen nieuwe lettertypebestanden toe. Je gebruikt de bestaande woff2-bestanden van Libre Caslon Display en Source Sans 3, en de kleurvariabelen `--inkt`, `--wit`, `--grijsblauw`, `--terracotta` en `--salie`. Libre Caslon Display gebruik je alleen voor paginakoppen (`.paneel-kop`) en groepskoppen (`legend`). Al het andere staat in Source Sans 3, met labels van 16 px en vet 600. Er zijn hier echte knoppen, en daarvan zijn er drie soorten:
   - `.knop-hoofd`: inkt op terracotta, één per scherm. Bijvoorbeeld "+ Nieuwe factuur", "Opslaan" of "Definitief maken".
   - `.knop`: inkt op wit met een rand van 1 px.
   - `.knop-tekst`: onderstreepte tekst, bijvoorbeeld voor "Wijzig" of "Regel weghalen".

   Keuzes uit een paar opties zijn segmenten in een rand van 1 px inkt; het gekozen segment is wit op inkt. Dat geldt voor het filter in de lijst en voor het btw-tarief per regel. Geen pijl-links, intro, kleurlaag of balk (beheer-O1).

   Status is altijd tekst in een klein label van 14 px en vet 600, met een tweede kenmerk naast de kleur:
   - **Concept:** gestippelde rand.
   - **Open:** rand inkt.
   - **Betaald:** salie.
   - **Credit:** grijsblauw.
   - Is de vervaldatum voorbij, dan wordt het "Open · vervallen".

2. **Plek en volgorde: Facturen is de eerste tab.** De tabs worden Facturen · Boekingen · Overzicht · Exporteren. Facturen is de standaardtab, omdat Carien daar het vaakst iets doet. Gemeten op 390 en 360 px passen de vier tabs op één regel, als je de padding op mobiel van 4 naar 2 px terugbrengt. Binnen de tab werk je met adressen achter `#`, zodat Terug en Vernieuwen gewoon werken: `#facturen`, `#factuur/nieuw`, `#factuur/<id>` en `#facturen/instellingen`. Daardoor blijft de tab Facturen actief. Elk subscherm begint met de link "← Facturen" (44 px).

   **Lijst:**
   - Bovenaan de kop "Facturen" met rechts "+ Nieuwe factuur" (`.knop-hoofd`).
   - Daaronder het filter Alle · Open · Betaald · Concept. Open en Concept tonen een aantal. Een credit telt mee onder Alle en Betaald (als het verrekend is), of krijgt zijn eigen label "Credit".
   - Daaronder het zoekveld "Zoek op klant of nummer". Op desktop staan filter (max. 480 px) en zoekveld naast elkaar.
   - Dan de facturen, nieuwste eerst. Op mobiel is elke factuur een kaart die als geheel aan te tikken is. Regel 1 heeft klant en bedrag. Regel 2 heeft status, nummer en datum; een concept heeft geen nummer.
   - Op desktop is de lijst een tabel: Nummer · Datum · Klant · Status · Totaal (`caption`, `th scope`).
   - Onderaan staat de link "Instellingen voor facturen".
   - Een lege lijst toont "Nog geen facturen." met "+ Nieuwe factuur". Een filter zonder treffers toont bijvoorbeeld "Geen open facturen.".

   **Factuur maken of bewerken:** één kolom, ook op desktop. De kolom is max. 720 px breed, met de totalen rechts ernaast vanaf 1025 px. De volgorde gaat van wie, via wat, naar het bedrag:
   1. **Klant.** Een zoekveld met daaronder max. 6 treffers, als knoppen van 48 px met naam en plaats. De laatste optie is altijd "+ Nieuwe klant". Kies je een klant, dan wordt het zoekveld een grijsblauwe klantkaart met naam en adres en de knop "Wijzig". Een nieuwe klant vul je in op dezelfde plek:
      - Naam
      - Straat en huisnummer
      - Postcode
      - Plaats
      - Land: staat op Nederland en komt alleen op de factuur als het anders is
      - E-mail en Telefoon (optioneel)
      - het vakje "Verzendadres is anders": pas dan verschijnen de verzendvelden

      Gebruik daarbij `autocomplete`.
   2. **Regels.** Elke regel is een kaart, met van boven naar beneden:
      - Omschrijving (textarea van 2 regels);
      - Aantal (96 px, `inputmode="numeric"`) naast Prijs per stuk incl. btw (`inputmode="decimal"`);
      - het btw-tarief als segmenten 21 % · 9 % · 0 %, met 21 % gekozen;
      - "Regel weghalen" links en het regeltotaal rechts.

      Onder de regels staan drie knoppen: "+ Kraamcadeaubox", "+ Vrije regel" en "+ Korting". Een korting is een regel met een minbedrag en de omschrijving "Korting", die je kunt aanpassen.
   3. **Snel invullen.** "+ Kraamcadeaubox" opent een paneel tussen de regels en de knoppen, op een zachte ondergrond met een terracotta rand van 1 px. Je kiest eerst Thema en Kledingmaat (allebei optioneel; de lijsten komen uit `THEMAS` en `MATEN`). Daarna tik je op een van de vier formaatknoppen: € 35, € 50, € 65 of € 80, met "3 producten" en zo verder, en op desktop de inhoud. **Die tik voegt de regel direct toe.** Een aparte knop "Toevoegen" is er niet. Zo haal je criterium 25: Nieuwe factuur → klant typen → klant tikken → + Kraamcadeaubox → thema → maat → formaat → Bekijken = 8 handelingen.
   4. **Totaal.** Het totalenblok rekent mee bij elke invoer. Per tarief staan Excl. btw en Btw, en daarna Totaal incl. btw, Al betaald en Nog te betalen. De weergave van de bedragen volgt beheer-O13. Het blok heeft `aria-live="polite"` met een vertraging, zodat een schermlezer het totaal hoort zonder dat elke toets wordt voorgelezen. Heeft een regel 0 %, dan verschijnt hier het verplichte veld "Reden 0 %".
   5. **Ingeklapt (`details`).**
      - "Datums": factuurdatum (vandaag), vervaldatum (+30 dagen, schuift mee tot je hem zelf wijzigt) en leverdatum (leeg = gelijk aan de factuurdatum). De samenvatting staat in de regel zelf: "Datums · 04-01-2027, vervalt 03-02-2027".
      - "Meer": titel, opmerkingen, betaallink en al betaald.
   6. **Onderaan, buiten de vaste balk:** "Definitief maken" (`.knop`) en "Concept weghalen" (`.knop-tekst`, met bevestiging). Ze staan bewust niet in de vaste balk, zodat niemand ze per ongeluk aantikt.

   **Na definitief:** het scherm is alleen nog te lezen. Bovenaan staan "Factuur 2027-003" en het statuslabel, met "Opslaan als PDF" als hoofdknop. Daaronder komt het blok Betaling: "Open · nog te betalen € 35,00 · vervalt 03-02-2027" en de knop "Betaling vastleggen". Die knop klapt de velden Bedrag (staat op het openstaande bedrag) en Datum (vandaag) uit, met "Opslaan". Daarna toont het blok "Betaald op 10-01-2027", met wie en wanneer het is vastgelegd. Helemaal onderaan, apart, staat "Creditfactuur maken" (`.knop`). Die knop vraagt eerst bevestiging: "Je maakt een creditfactuur van − € 35,00 bij 2027-003. Je kunt hem eerst nakijken." Een creditconcept heeft bovenaan de vaste regel "Creditfactuur bij factuur 2027-003". De bedragen staan met − en de regels zijn hetzelfde als op de originele factuur.

   **Bevestiging "Definitief maken":**
   - Het venster is een `<dialog>` (modaal) met de kop "Factuur definitief maken?".
   - Daarin staan Klant, Totaal en Datum, en de zin: "De factuur krijgt het volgende nummer. Daarna kun je hem niet meer wijzigen of weghalen. Klopt er later iets niet, dan maak je een creditfactuur."
   - De knoppen zijn Annuleren (`.knop`, met de focus) en "Definitief maken" (`.knop-hoofd`).
   - Daarna gaat de focus naar de kop van de definitieve factuur, met de melding "Factuur 2027-003 is definitief" (`role="status"`).
   - Ontbreken btw-id of IBAN, dan opent het venster niet. In plaats daarvan staat er een melding met een link naar Instellingen (criterium 13).

   **Instellingen** bestaat uit drie groepen (`fieldset` en `legend`):
   - **Je bedrijf:** naam, adres, e-mail, telefoon en KvK.
   - **Btw:** btw-id, met de hulpregel "NL, 9 cijfers, B en 2 cijfers". Geef geen voorbeeldnummer dat echt zou kunnen bestaan.
   - **Betalen:**
     - IBAN, getoond in groepjes van 4 met `autocapitalize="characters"` en `spellcheck="false"`;
     - Ten name van;
     - Betaaltermijn in dagen (30);
     - de betaalzin als voorbeeld dat je niet kunt aanpassen: "Op de factuur: Graag betalen binnen 30 dagen o.v.v. het factuurnummer." Het getal volgt de vervaldatum van elke factuur. Dit is het besluit V9; een vrij tekstveld met een plaatshouder voor het getal zou Carien alleen in verwarring brengen.

   Het startnummer en de standaardvoorwaarden vervallen (besluit V1 en V9). Rol `lezen` ziet de instellingen als tekst, zonder velden.

3. **Mobiel eerst (390 × 844, en 390 × 664 voor Safari).**
   - Op het invulscherm staat een vaste balk onderaan (`position: sticky`, wit, lijn grijsblauw). Links staat het totaal (vet, `tabular-nums`), rechts "Bekijken" (`.knop`, slaat eerst op) en "Opslaan" (`.knop-hoofd`).
   - Met het toetsenbord open blijft de balk boven het toetsenbord (via `visualViewport`). Een veld of foutmelding met focus scrolt boven de balk (`scroll-margin-bottom` ≥ hoogte balk + 16 px). Zo voldoe je aan beheer-O10.
   - Alles staat in één kolom, zonder horizontaal scrollen.
   - Velden zijn 48 px hoog, met tekst en labels van 16 px.
   - De formaatknoppen staan in 2 × 2, elk min. 64 px hoog.
   - In de lijst blijft "+ Nieuwe factuur" zonder scrollen in beeld: gemeten in de proef staat hij op y 195–243.
   - Het venster "Definitief maken" past binnen 390 × 664 zonder scrollen, met de knoppen naast elkaar of onder elkaar.

4. **De factuur als printweergave (A4, wordt PDF).** Proef: `proef/factuur.pdf`, `credit.pdf`, `concept.pdf` en `factuur-30.pdf`. Gemeten: 8 regels passen op 1 pagina; 30 regels lopen door op pagina 2, met de kop van de tabel herhaald.

   **Opbouw van boven naar beneden:**
   - **Kop:** links het logo `logo-luxmini-donker.png` van 32 mm breed. Breder wordt dit bestand van 248 px op papier zacht; zie "kan beter". Rechts "Factuur" of "Creditfactuur" in Libre Caslon Display 26 pt, met daaronder het nummer in 12 pt vet. Bij een credit staat daaronder "Bij factuur 2027-003 van 4 januari 2027". Onder de kop loopt de enige kleur van de factuur: een terracotta lijn van 0,75 pt. In zwart-wit wordt die een grijze lijn, en er gaat dan geen informatie verloren.
   - **Drie kolommen:**
     - **Van:** naam, adres, e-mail, telefoon, KvK en btw-id (W1, W3, W4).
     - **Aan:** naam en factuuradres, en het verzendadres onder een eigen kopje als dat anders is. E-mail en telefoon alleen als ze zijn ingevuld.
     - **Gegevens:** Factuurdatum, Vervaldatum en Leverdatum, die laatste alleen als hij afwijkt. Het nummer staat al in de kop en hoeft hier niet nog eens. Een creditfactuur heeft geen vervaldatum.
   - **Titel** (als die is ingevuld), in Libre Caslon Display 14 pt.
   - **Regeltabel:** Omschrijving · Aantal · Prijs incl. btw · Btw · Totaal. Alle getallen staan rechts uitgelijnd en in `tabular-nums`. Regels lopen alleen in de kolom Omschrijving door naar een volgende regel.
   - **Slotblok naast elkaar, wat en hoe:** rechts (80 mm) de totalen. Per tarief staan "Bedrag excl. btw 21 %" en "Btw 21 %", daarna "Totaal incl. btw" vet met een lijn erboven. Is er al iets betaald, dan volgen "Al betaald" en "Nog te betalen" (12 pt vet, met dikke lijnen erboven en eronder). Is al betaald € 0, dan staat er geen regel "Al betaald € 0,00": het totaal is dan wat er betaald moet worden. Links het blok "Betalen":
     - IBAN in groepjes van 4;
     - Ten name van;
     - Omschrijving: 2027-003;
     - de betaallink als volledige URL, die mag afbreken;
     - de betaalzin.

     Is er niets meer te betalen, dan verdwijnt de betaalzin. Bij een credit is er geen betaalblok. Een zin over terugbetalen komt er alleen als Carst de tekst geeft; ik verzin er geen.
   - "Reden 0 %" staat onder de totalen (W11). Opmerkingen staan onderaan, max. 120 mm breed.
   - Een concept heeft onder de kop een kader van 1,5 pt inkt met "Concept, geen geldige factuur". Het heeft dan geen nummer, en bij Omschrijving staat "(nummer volgt)".

   **Maten:**
   - `@page { size: A4; margin: 16mm 18mm 18mm }`.
   - Lopende tekst 10 pt, kopjes 8 pt vet in hoofdletters met een letterafstand van 0,12em.
   - Niets kleiner dan 8 pt. Alleen inkt op wit en dunne lijnen, zonder vlakken, zodat de factuur op elke printer goed leesbaar blijft.
   - `thead` herhaalt bij een volgende pagina en `tr { break-inside: avoid }`. Het slotblok breekt nooit over twee pagina's.

5. **De printweergave op het scherm, en de knop.**
   - Boven het blad staan "← Terug naar de factuur" en de knop "Opslaan als PDF" (`.knop-hoofd`). Daaronder twee regels hulptekst van 16 px: "Op je computer of Android: kies bij Printer 'Opslaan als PDF'." en "Op een iPhone: tik op Deel, kies Afdrukken, tik weer op Deel en kies Bewaar in Bestanden." Bij `media print` is dit alles verborgen.
   - Op schermen tot 760 px is het blad niet 210 mm breed, maar volgt het de breedte van het scherm, zonder te verkleinen en met tekst van 16 px. De kolommen Van, Aan en Gegevens staan dan onder elkaar. Een regel toont de omschrijving en rechts het totaal, met daaronder "1 × € 35,00 · 21 %". De totalen staan onder het betaalblok. Zo kan Carien op haar telefoon nakijken zonder horizontaal te scrollen. De print zelf blijft altijd de A4-opmaak.

6. **Rollen en lege staten.**
   - Rol `lezen` ziet de lijst, de facturen en de printweergave, met "Opslaan als PDF". De knoppen om te maken, te wijzigen, betalingen vast te leggen en creditfacturen te maken zijn er niet (weg, niet uitgeschakeld), net als de velden van Instellingen.
   - Zonder opslag (503) toont de tab "De facturen zijn nog niet beschikbaar: de opslag is nog niet ingesteld." en geen leeg formulier.
   - Foutmeldingen volgen beheer-O18: bijvoorbeeld "Vul een prijs in, bijvoorbeeld 35,00" en "Vul het adres van de klant in. Dat moet op een definitieve factuur staan."

### Ontwerpcriteria

- **O1** Facturen is de eerste en standaardtab. Op 360, 390, 768 en 1440 px passen de vier tabs Facturen · Boekingen · Overzicht · Exporteren op één regel, zonder afgekapte tekst en min. 44 px hoog. Subschermen houden de tab Facturen actief en hebben "← Facturen" (≥ 44 px).
- **O2** Op 390 × 844 staat "+ Nieuwe factuur" zonder scrollen in beeld (rol `schrijven`). Bij rol `lezen` ontbreken alle knoppen om te maken of te wijzigen, ook in de broncode van de weergave.
- **O3** De lijst is op ≤ 760 px één kaart per factuur. De hele kaart is een tikdoel van ≥ 64 px. Regel 1 heeft klant en bedrag, regel 2 status, nummer en datum. Vanaf 761 px is de lijst een tabel met `caption` en `th scope`. Elke status is tekst met een tweede kenmerk naast de kleur (beheer-O13 voor bedragen; credit met −).
- **O4** Het filter Alle · Open · Betaald · Concept is één groep knoppen met `aria-pressed`, elk ≥ 44 px. Zoeken filtert terwijl je typt, op klantnaam en nummer. Een lege lijst of een filter zonder treffers toont een korte zin (bij een lege lijst met "+ Nieuwe factuur"), nooit een leeg scherm.
- **O5** Op het invulscherm is de volgorde Klant → Regels → Totaal → Datums (ingeklapt) → Meer (ingeklapt) → Definitief maken. Op 390 px staat alles in één kolom, zonder horizontaal scrollen. Elke regel is een kaart en nergens staat een tabel. Velden zijn ≥ 48 px, met tekst en labels van 16 px.
- **O6** Het btw-tarief per regel bestaat uit drie keuzerondjes (21 % · 9 % · 0 %) in een `fieldset` of `radiogroup`, met 21 % gekozen. Elk segment is ≥ 44 px. Het gekozen tarief herken je aan vet én omgekeerde kleur.
- **O7** Snel invullen: na thema en maat voegt één tik op een formaatknop de regel toe, met omschrijving, € 35/50/65/80 en 21 %. De omschrijving is daarna vrij aan te passen. De vier formaatknoppen staan op 390 px in 2 × 2 en zijn elk ≥ 64 px hoog.
- **O8** Het totaal rekent bij elke invoer mee, binnen 100 ms na het verlaten van een veld of na een tik. De bedragen staan in het blok en in de vaste balk, en zijn altijd gelijk. Een schermlezer hoort het nieuwe totaal één keer per wijziging (`aria-live="polite"`, niet bij elke toets).
- **O9** De vaste balk met totaal, "Bekijken" en "Opslaan" staat op 390 × 664 altijd in beeld, ook met het toetsenbord open, en bedekt nooit een veld of foutmelding met focus. "Definitief maken" en "Concept weghalen" staan niet in de vaste balk.
- **O10** Het venster "Definitief maken" is een modaal `dialog` met klant, totaal en datum, en de zin dat de factuur daarna niet meer kan worden gewijzigd. De focus begint op "Annuleren", Esc sluit het venster en de focus gaat terug naar de knop. Na definitief komt de melding "Factuur … is definitief" (`role="status"`) en gaat de focus naar de kop. Het venster past op 390 × 664 zonder scrollen.
- **O11** Een definitieve factuur toont geen velden en geen knoppen om te wijzigen of weg te halen. "Opslaan als PDF" is de hoofdknop. "Betaling vastleggen" klapt bedrag en datum uit, met het bedrag al ingevuld. "Creditfactuur maken" staat apart onderaan en vraagt eerst bevestiging.
- **O12** Een creditfactuur is in de lijst, op het scherm en op papier herkenbaar aan het woord "Creditfactuur", de verwijzing "Bij factuur 2027-…" en bedragen met −. Bij een credit staan er geen betaalgegevens en geen betaalzin.
- **O13** Instellingen heeft drie groepen met `legend` (Je bedrijf · Btw · Betalen). Het IBAN staat in groepjes van 4. Btw-id en IBAN hebben een hulpregel met de vorm en een foutmelding bij het veld. De betaalzin is een voorbeeld dat je niet kunt aanpassen, met het getal uit de termijn. Er is geen veld voor het startnummer of de voorwaarden.
- **O14** Printweergave A4: met 8 regels precies 1 pagina (`page.pdf`), en ook met 8 regels en een betaallink en opmerking van 300 tekens. Met 30 regels gaat de tabel door op pagina 2, de kop van de tabel wordt herhaald, en het slotblok (betalen en totalen) breekt niet.
- **O15** Op papier staat dit in deze volgorde:
  - kop (logo, soort, nummer);
  - Van · Aan · Gegevens;
  - titel;
  - regels;
  - betalen links en totalen rechts;
  - reden 0 % en opmerkingen.

  Op de factuur zijn uitsluitend de terracotta lijn onder de kop en het logo niet inkt. De factuur heeft geen gekleurde vlakken. In grijstinten (`filter: grayscale(1)`) is elk gegeven even goed leesbaar.
- **O16** Op papier heeft lopende tekst ≥ 10 pt, kopjes ≥ 8 pt en "Nog te betalen" of "Totaal creditfactuur" ≥ 12 pt vet. Het logo is 32 mm breed en staat nooit groter dan 32 mm bij het huidige bestand van 248 px. De marges zijn 16/18/18 mm. De betaallink staat voluit en mag afbreken, maar loopt nooit over de rand.
- **O17** Een concept toont onder de kop een kader met "Concept, geen geldige factuur" en geen nummer, zowel op het scherm als op papier.
- **O18** De printweergave op 390 px scrollt niet horizontaal en heeft tekst ≥ 16 px. Dan staan Van, Aan en Gegevens onder elkaar en zijn de regels als regel met daaronder het aantal × de prijs. De knop "Opslaan als PDF" en de hulptekst voor telefoon en computer staan zonder scrollen in beeld. Bij print zijn ze verborgen.
- **O19** axe geeft 0 overtredingen, op alle schermen uit criterium 28 en ook op de lijst met filter, het snelpaneel open, de betaling uitgeklapt en de creditfactuur. Tikdoelen zijn ≥ 44 × 44 px, behalve een link midden in een zin. Elke actie werkt met het toetsenbord, en bij "minder beweging" is alles hetzelfde (er beweegt hier niets).

### Voor de planner (tegenstrijdigheden door de besluiten van 28 dec.)
- Criterium 2 en 23 noemen nog de weergave `#0000006`. Na V1 wordt dat `2027-001`, met de documenttitel "Factuur 2027-001 LUX mini". Op de factuur staat geen `#`.
- Criterium 4 (startnummer) en de velden "standaardvoorwaarden" en "standaardopmerking" in Instellingen (criterium 1 en stap 1 van de journey) vervallen door V1 en V9.
- Criterium 12 noemt "Vermeld bij je betaling: factuurnummer …". Na V9 is dat de regel "Omschrijving: 2027-…" in het betaalblok, met de betaalzin eronder.
- Criterium 21: de volgorde in de printweergave wordt die van O15. Betalen staat dan naast de totalen in plaats van eronder, en daardoor passen 8 regels op één A4 (gemeten). Wordt het geplaatst, dan nog één pagina-test met lange teksten (O14).

### Kan beter (niet blokkerend)
- **P2:** een scherpere webversie van het logo voor print. Maak `logo-luxmini-donker-print.png` van ca. 750 px breed uit het origineel van 1474 px (nieuwe bestandsnaam), dan kan het logo 40 mm breed op 300 dpi. Nu is het bij 32 mm ca. 200 dpi: dat is acceptabel, maar niet heel scherp.
- **P3:** "Pagina 1 van 2" onderaan als de factuur langer is dan één pagina. Dat kan met `@page`-margevakken in Chromium; alleen als het eenvoudig werkt.
- **P3:** een tekst voor de credit ("Het bedrag wordt verrekend of teruggestort") alleen als Carst die geeft.

## Bestanden (waarschijnlijk)
- `migrations/0002_facturen.sql` (nieuw)
- `src/beheer/api.js` (routes facturen, klanten, instellingen, printweergave)
- `src/beheer/opslag.js` (D1: klanten, facturen, regels, teller in één batch, instellingen)
- `src/beheer/factuur.js` (nieuw: berekening btw, validatie, IBAN/btw-id-controle, weergave/escapen)
- `src/beheer/bedrag.js` (gedeelde bedragomzetting, als die er nog niet is)
- `public/beheer/index.html`, `public/beheer/beheer.css` (ook `@media print`), `public/beheer/beheer.js`; eventueel `public/beheer/factuur.html`
- `scripts/serveer.mjs` (testmodus: geheugenopslag facturen, `x-testopslag`), `scripts/schermafdrukken.py`
- `tests/beheer-factuur*.test.js`, `tests/e2e/beheer-factuur.spec.js`, `tests/e2e/beheer-toegankelijkheid.spec.js`
- `CLAUDE.md`, `docs/beheer.md`, `docs/kwaliteit.md`
- Alleen na akkoord Carst: `public/privacy.html` (LET OP 1)

## Buiten scope
- Mail versturen (staande regel); Carien verstuurt de PDF zelf.
- Oude facturen uit Wix importeren.
- Koppeling met een betaalprovider, betaalverzoek maken of QR-code; de betaallink is een tekstveld.
- Offertes, herinneringen, e-facturatie (UBL/Peppol).
- Automatisch boeken in S2 of meetellen in S4 (alleen voorbereid).
- Een PDF in de Worker (optie B).
- Wijzigingen aan de publieke pagina's, het contactformulier, de doorverwijzingen, `wrangler.jsonc` en `.github/workflows/`.

## LET OP
1. **Privacy.** Beheer slaat nu namen, adressen, e-mail en telefoon van klanten op (Cloudflare D1, EU). `privacy.html` noemt al bestellingen, adres en bewaren "zolang de wet dat voorschrijft", maar niet waar de gegevens staan of dat facturen 7 jaar bewaard worden. Of de tekst moet worden aangevuld, beslist Carst; een nieuwe tekst wordt pas geplaatst na zijn akkoord en hoort dan bij deze pull request of een eigen story.
2. **Recht op verwijderen tegenover bewaarplicht.** Een klant zonder definitieve factuur mag worden verwijderd; een klant met een definitieve factuur niet (de kopie in de factuur blijft 7 jaar). Het scherm legt dat uit.
3. **Back-up.** D1 Time Travel gaat 30 dagen terug, de bewaarplicht is 7 jaar. Zie V14 van de beheerbrief; geldt hier sterker.
4. **Afwijkingen in de Wix-voorbeeldfactuur.** Het voorbeeld heeft een box met kledingmaat 44 en het thema Walvis; op de site zijn beide uit het assortiment (maat 44–48 niet bij de box; Walvis weg). Snel invullen volgt de site (criterium 24); een vrije regel kan altijd.
5. **Stand van de worktree.** In deze worktree is beheer nog op het niveau van S1 (alleen `/api/beheer/ik` en `/boekjaren`), `src/formulier.js` heeft negen thema's en de brief `2026-12-05-fotos-stoffen-maten` ontbreekt, terwijl `CLAUDE.md` in de hoofdmap die wel noemt. De bouwer controleert of `origin/main` actueel is en rebaset zo nodig; bouwen S2–S7 eerder, dan hergebruikt deze wijziging hun bedragomzetting en schermen.
6. **Lengte van de factuur (ronde 2, kolom Prijs excl. btw).** Door de extra kolom (W10) is de omschrijving smaller: ca. 55 tekens passen op één regel. Een volle factuur (één lange boxregel, zeven gewone regels, betaallink en opmerking van 300 tekens) past op 1 A4. Acht lange omschrijvingen (ca. 68 tekens of meer) samen met een betaallink en opmerking van 300 tekens lopen door op pagina 2: netjes afgebroken (geen afgesneden regel, tabelkop herhaald, slotblok heel) en met de paginavoet "Factuur 2027-… · pagina 2 van 2".

## Open vragen
### Voor Carst
- **V1 · Nummering.** Wix-reeks voortzetten (startnummer in Instellingen = het nummer na de laatste échte Wix-factuur; het voorbeeld #0000005 was nog een concept) of een nieuwe reeks, bijv. `2027-0001`? Voorstel: voortzetten, zeven cijfers, zodat er één doorlopende reeks is.
- **V2 · Correcties.** Creditfactuur (voorstel, criterium 10) of liever "nieuwe versie" met hetzelfde nummer? Een nieuwe versie met hetzelfde nummer past slecht bij een uniek nummer per factuur; daarom het voorstel credit.
- **V4 · Aanbetaling.** Wix had "aanbetaling aanvragen". De site zegt "Je betaalt vooraf". Voorstel: alleen het veld "Al betaald" (ook voor een aanbetaling) en "Openstaand". Is een gevraagde aanbetaling als apart bedrag op de factuur nodig?
- **V5 · PDF op de iPhone.** Is optie A goed genoeg, of wil Carst meteen optie B? Pas te beoordelen in de preview.
- **V8 · Vervaldatum.** Standaard +30 dagen (wens), terwijl de klant vooraf betaalt. Blijft 30, of korter (bijv. 7 of 14)? Het is een instelling, dus Carien kan dit later aanpassen.
- **V9 · Teksten.** Standaardvoorwaarden en -opmerking: welke tekst? De planner verzint er geen; standaard leeg.
- **V10 · Privacy** (LET OP 1): aanvullen, en zo ja met welke tekst?
### Voor de accountant (via Carst)
- **V3 · KOR en factuurplicht.** Gebruikt Carien de kleineondernemersregeling? Zo ja, dan geen btw op de factuur en wordt criterium 6 anders. (De Excel heeft btw-codes en een aangifte, dus vermoedelijk niet.) Is een factuur aan particulieren nodig, en is de vereenvoudigde factuur tot € 100 gewenst?
- **V6 · Leverdatum.** Carien factureert vaak vóór levering (vooraf betalen). Moet de factuur de verwachte leverdatum tonen, de datum van de vooruitbetaling, of "gelijk aan factuurdatum"? Voorstel: veld leverdatum, leeg = "Leverdatum: gelijk aan factuurdatum".
- **V7 · Eenheidsprijs exclusief btw.** Moet per regel de prijs per stuk ook exclusief btw staan (W10)? Voorstel: ja, als kleine extra kolom, afgerond op centen en alleen ter informatie; de totalen volgen criterium 6.
- **V11 · Afronding.** Klopt afronden per tarief over de hele factuur (criterium 6) voor de accountant, of liever per regel?
### Niet kunnen nagaan
- De GitHub-issues #35 en #45–#50 kon de planner in deze sessie niet lezen (geen `gh`). De brief volgt de wens zoals de hoofdsessie die gaf en de koppeling S2 = #45 … S7 = #50 uit de beheerbrief. De hoofdsessie legt de brief naast issue #35 en vult aan als het issue meer vraagt.
- De factuureisen op belastingdienst.nl (zie de LET OP bij die tabel).

## Besluiten Carst en hoofdsessie (28 dec.)
Keuzevragen Carst in de chat:
- V1 Nummering: nieuwe reeks per jaar, vorm `2027-001`, `2027-002` … (teller per kalenderjaar van de factuurdatum, drie cijfers, meer als nodig); Wix-facturen blijven in Wix, geen import.
- V2 Correctie: creditfactuur met één klik (eigen nummer uit dezelfde reeks, minbedragen, verwijst naar het oorspronkelijke nummer); daarna eventueel een nieuwe factuur. Concepten blijven vrij te wijzigen en te verwijderen.
- V8 Vervaldatum: standaard 30 dagen na factuurdatum, per factuur aan te passen.
- V9 Voorwaarden: alleen de betaalzin "Graag betalen binnen 30 dagen o.v.v. het factuurnummer." (de termijn volgt de vervaldatum); per factuur een vrij veld Opmerkingen. Geen verzonnen voorwaarden.

Hoofdsessie (redelijke standaard, Carst ziet het in de preview):
- V3 KOR: Carst koos 21 % btw erin, dus geen KOR; btw-id is verplicht voor "Definitief".
- V4 Aanbetaling: één veld "Al betaald" (bedrag) en daaruit "Openstaand"; plus betaalstatus open/betaald.
- V5 PDF via printweergave A4 (voorstel planner).
- V6 Leverdatum: veld, standaard gelijk aan de factuurdatum; alleen op de factuur als hij afwijkt.
- V7 Per regel omschrijving, aantal, prijs incl. btw, tarief en regeltotaal; onderaan per tarief bedrag excl. btw, btw en totaal incl. (factuureis "vergoeding exclusief btw" per tarief).
- V10 Privacy: LET OP in de pull request voor Carst (nieuwe tekst op privacy.html pas na akkoord; niet in deze wijziging).
- V11 Afronding: btw per tarief over het totaal van de regels (zoals criterium 6), op centen.
Bron factuureisen: belastingdienst.nl "Facturen maken" (https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/zakelijk/btw/administratie_bijhouden/facturen_maken) en kvk.nl/factuur, geraadpleegd 28 dec. 2026; bouwer/controleur leggen W1–W12 daarnaast.

Gevolgen voor de criteria (hoofdsessie, volgt uit de besluiten): criterium 2 en 23 gebruiken `2027-001` en de documenttitel "Factuur 2027-001 LUX mini"; criterium 4 (startnummer) en standaardvoorwaarden/-opmerking in Instellingen vervallen (alleen de vaste betaalzin); criterium 12: in het betaalblok "Omschrijving: 2027-…" met de betaalzin eronder; criterium 21: volgorde van de printweergave volgens O15.

## Verloop
| Stap | Wie | Uitkomst |
|---|---|---|
| Plannen | website-planner | Brief uit de wens van issue #35 en de besluiten van Carst (28 dec.): prijzen incl. 21 % met andere tarieven per regel, eigen factuurscherm in /beheer, IBAN + optionele betaallink. Gelezen: `CLAUDE.md`, beheerbrief, `docs/beheer.md`, `src/beheer/*`, `public/beheer/*`, `migrations/0001`, testmodus in `serveer.mjs`, opbouw van de Wix-voorbeeldfactuur (zonder klantgegevens over te nemen). Issues en belastingdienst.nl niet bereikbaar (Open vragen). Voorstel: nummer pas bij definitief, één D1-batch, creditfactuur, btw per tarief afgerond, printweergave A4. Ontwerprichting nog leeg voor website-ontwerper. Risico hoog |
| Bouwen | website-bouwer | Gebouwd volgens de besluiten van 28 dec. en O1–O19: migratie `0002_facturen.sql` (nummer per jaar `2027-001` uit `factuurnummers` in één D1-batch, triggers beschermen definitieve facturen), `src/beheer/facturen-api.js` + `factuur.js` (validatie per veld, IBAN mod-97 EU, btw-id NL, creditfactuur, betaling, printweergave `/beheer/print/<id>` met escapen), `public/beheer/reken.js` (één rekenbron voor scherm en Worker), `facturen.js`, `factuur.css`, `print.js`, tab Facturen eerst; testmodus met `x-testopslag` en `x-testsessie` (`scripts/beheer-testopslag.mjs`). Lokaal: `npm test` 242/242 groen (incl. 20 tegelijk definitief op `node:sqlite` en geheugenopslag); `scripts/controleer.py` geen fouten; `beheer.spec.js` + `beheer-factuur.spec.js` 85/85 groen in Chromium (desktop, tablet, mobiel; `page.pdf`: 8 regels 1 pagina, 30 regels 2); axe (`beheer-toegankelijkheid.spec.js`), WebKit en Lighthouse kunnen lokaal niet (stub/ontbreekt) en draaien in CI. Belastingdienst-pagina niet bereikbaar in deze sessie: W1–W12 nog naast de actuele pagina leggen. Geen wijziging aan publieke pagina's, `wrangler.jsonc` of workflows |
| Bouwen (ronde 2) | website-bouwer | Punten van de ontwerpgate en de hoofdsessie verwerkt: zichtbare statusmelding onder de paginakop (grijsblauw, 16 px, `role="status"`, blijft tot de volgende wijziging); op de definitieve factuur Betaling direct onder "Opslaan als PDF", Creditfactuur en "Definitief gemaakt door" onderaan; terug-link printweergave 44 px; W10: kolom "Prijs excl. btw" per regel (per stuk afgerond, totalen per tarief leidend); snelpaneel op de telefoon onder elkaar; ruimte (hulpregel 8 px, kop, "Regel 1", "Nog geen regels" weg bij open paneel; oorzaak: de oude regel `.paneel p { margin: 0 }`, nu `.paneel > p`); datums nowrap; paginavoet "Factuur 2027-… · pagina X van Y" vanaf pagina 2 (`@page`-margevak via `/beheer/print/<id>/pagina.css`); printlogo `public/beheer/logo-luxmini-donker-print.png` (412 px, uit `LUXmini_logo-01.jpg`: de enige bron met "LUX mini" in de huidige vorm, geeft ca. 327 dpi op 32 mm; de EPS en de PNG van 1474 px bevatten alleen "LUX"); creditconcept met vaste klant (kopie van de factuur) en per tarief nooit meer dan het origineel (Worker, 422). Lokaal: `npm test` 249/249 groen, `scripts/controleer.py` geen fouten, `beheer.spec.js` + `beheer-factuur.spec.js` 97/97 groen in Chromium; axe, WebKit en Lighthouse alleen in CI |
| Bouwen (ronde 3) | website-bouwer | Na Opslaan staat "Opgeslagen" ca. 3 s (of tot de volgende invoer) in de vaste balk, in dezelfde cel als het totaal (geen sprong; `aria-hidden`, voorlezen via `#factuur-status`); de melding onder de kop blijft; focus en scrollpositie blijven (e2e op 390 × 664 na scrollen). Skiplink printweergave 44 px; kolom Totaal 1 mm extra padding links (8 regels blijven 1 A4); LET OP 6 over de lengte van de factuur. Lokaal: `npm test` 249/249, `scripts/controleer.py` geen fouten, beheer-e2e 98/98 groen in Chromium; axe, WebKit en Lighthouse alleen in CI |
| Bouwen (ronde 4) | website-bouwer | CI Gate 4 op PR #97 opgelost in de site: (1) WCAG 2.5.3: de toegankelijke naam begint met de zichtbare tekst ("Wijzig gegevens van …", "Regel weghalen: regel 1"; formaatknoppen zonder aria-label, naam = "€ 35 3 producten knuffel, … · regel toevoegen"), met een eigen e2e-check op alle factuurschermen; (2) printweergave compacter (regelpadding 1 mm, kleinere ruimte tussen blokken, betaallink en opmerkingen regelafstand 1,25; tekst blijft 10 pt): de volle testfactuur heeft lokaal 15,6 mm reserve (was 3 mm); (3) WebKit: een focusin-handler zet een veld met focus boven de vaste balk als scroll-margin niet werkt (in Chromium nagebootst met scroll-margin 0: zonder handler rood, met handler groen). Lokaal: `npm test` 249/249, `scripts/controleer.py` geen fouten, beheer-e2e 101/101 groen in Chromium; echte axe en WebKit alleen in CI |
| Controleren | website-controleur | AKKOORD — ronde 1: npm test 242/242, controleer.py zonder fouten, beheer-e2e Chromium 85/85, nummering atomair in één D1-batch met UNIQUE en triggers, toegang via behandelBeheer (403/503), escapen getoetst, geen echte Wix-gegevens of mail in de repo; ronde 2: W10 prijs excl. btw per regel (nagerekend), W1–W12 op de factuur (getoetst aan art. 35a Wet OB en art. 226 btw-richtlijn), route pagina.css achter inlog en rol, creditconcept met vaste klant; ronde 3: Opgeslagen in de vaste balk, skiplink 44 px; ronde 4 (8cf0889): npm test 249/249, controleer.py zonder fouten, beheer-e2e 101/101, namen voor schermlezers beginnen met de zichtbare tekst, focusin-handler zet velden boven de balk, printweergave compacter (tekst 10 pt, kopjes 8 pt); geen toets versoepeld; axe, WebKit en Lighthouse in CI. |
| Ontwerpgate | website-ontwerper | ONTWERP AKKOORD — na vier rondes: bevestigingen zichtbaar onder de kop en Opgeslagen in de vaste balk (ook na scrollen op 390 × 664), Betaling direct onder de kop, tikdoelen ≥ 44 px, factuur in 8 handelingen; de A4 met prijs excl. btw is ook compacter rustig en professioneel (gewone factuur en testfactuur 1 pagina, 30 regels 2 pagina's met paginavoet, logo 327 ppi, in grijstinten leesbaar; lange omschrijvingen kunnen naar 2 pagina's, zie LET OP). |
| Preview bekeken | Carst | |
| Live gezet (merge) | Carst | |
