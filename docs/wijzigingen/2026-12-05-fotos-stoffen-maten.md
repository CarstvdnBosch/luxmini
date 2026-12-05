# Nieuwe foto's van Carien, negen nieuwe stoffen, prematuurmaten vanaf 38 en richtprijs babynest € 105

- **Datum:** 2026-12-05
- **Aangevraagd door:** Carst (chat, 5 dec. 13:56, deels doorgestuurd van Carien), met besluiten op de keuzevragen van 5 dec.
- **Issue:** geen nummer bekend (zie Open vragen 1). Zonder nummer kan de pull request geen `Closes #…` bevatten.
- **Branch:** `wijziging/fotos-december`
- **Risico:** **hoog**. De wijziging raakt het formulier: `contact.html#formulier` (maatkeuzes en stofkeuze), de toegestane waarden in `src/formulier.js` (`MATEN`, `THEMAS`) en de mail aan Carien. Verder gaat het om veel nieuwe afbeeldingen op vijf of meer pagina's, met risico voor LCP en de visuele basisschermen. Doorverwijzingen, `wrangler.jsonc` en `.github/workflows/` worden niet geraakt.

## Wens (letterlijk)
> 1. "Ik kreeg de toegevoegde bestanden met mooie foto's. Kun je deze weer toepasselijk toevoegen op de website?"
> 2. "Bij prematuurkleding vanaf maat 38"
> 3. "Richtprijs babynest € 105,00"
> 4. "Er volgt nog een mail met siliconen items"

**Besluiten Carst (keuzevragen, 5 dec.):**
- **Maten.** Bij Prematuurkleding vervallen maat 32, 34 en 36. Bij Iets op maat begint de lijst bij 38, dus maat 32 vervalt daar ook.
- **Stoffen.** De negen nieuwe stoffen komen in het assortiment: in 002 "Wat er in de box kan" (stoffenrij) en als keuze in het formulier, naast de huidige acht. De namen zijn die van Carien.
- **Foto's.** Een bestaande foto mag vervangen worden als de nieuwe mooier is. De ontwerper kiest per plek.
- **Teksten.** Er komen geen nieuwe teksten bij, behalve stofnamen, alt-teksten en de wijzigingen van prijs en maat. Is er toch een nieuwe zin nodig, dan wordt dat een LET OP-punt voor Carst.

## Bronmateriaal (scratchpad, niet in de repo)
- Map: `/tmp/claude-0/-home-claude/d4af4dd4-d393-563f-96ff-bcef27cbdbce/scratchpad/fotos-dec/bron/`. Er staan 46 bestanden in (`NN__mapnaam-van-Carien__origineel.jpg`). Het zijn echte foto's van Carien, geen AI.
- Overzicht: `/tmp/claude-0/-home-claude/d4af4dd4-d393-563f-96ff-bcef27cbdbce/scratchpad/fotos-dec/sheet.jpg`.
- Indeling volgens het overzicht. De **mapnaam van Carien klopt niet altijd** met wat er op de foto staat:
  - **Knuffels met LUX-label** (1500 × 2000): 01 en 05 (wit konijntje, mogelijk dezelfde opname), 00 en 44 (taupe konijntje, mogelijk dezelfde opname). 00 en 05 staan in de map "Douchehandschoen", maar het zijn knuffels.
  - **Douchehandschoenen** (1500 × 2000): 03 (wit, smiley, close-up), 23 (wit, heel), 16 (taupe met gezichtje, heel), 38 (taupe met gezichtje, close-up).
  - **Speenkoorden** van siliconen kralen op stof (1500 × 2000, 19 = 2023 × 2697): regenboog 02, 24, 43; giraf 27; bloemen 17; bladeren 19, 20, 22, 28, 42, 45; schildpad 26, 34, 37, 39, 41 (de toewijzing per stof is globaal; de bouwer controleert dat).
  - **Shirtje okergeel op giraffenstof** (1500 × 2000): 10, 14, 18.
  - **Cadeaubox van karton "Lux mini 2020" met label** (liggend 2000 × 1500): 09, 13, 30, 40.
  - **Prematuur** (1500 × 2000, 15 = 2091 × 2788): 15 (shirtje met blauwe print), 21 (wit overslagshirtje), 25 en 29 (setje met shirtje, mutsje en bloemenbroekje), 31 (bloemenbroekje), 33 (mutsje).
  - **Nieuwe stoffen** (465 × 465): 04 Nude roze, 06 Bruin, 07 Off white, 08 Oud roze, 11 Natuurlijke bloem, 12 Hondje, 32 Cacao, 35 Taupe, 36 Schildpad. De "d" in "doud roze" en "d taupe" komt uit de bestandsnaam en hoort niet bij de naam.
- Een deel van de foto's (opnamen van 11, 12 en 19 nov. 2026) is mogelijk al eerder op de site gezet, onder een andere naam. De bouwer vergelijkt ze met `public/assets/img/` (bijvoorbeeld met een perceptuele hash) en zet niets dubbel.

## Doel
Bezoekers zien echte, recente foto's van Cariens werk op de plekken waar nu een lijntekening of een oudere foto staat. Ze kunnen kiezen uit alle 17 stoffen, ook in het formulier. De maten bij Prematuurkleding en Iets op maat beginnen bij 38, en bij het babynest staat de actuele richtprijs van € 105.

## Acceptatiecriteria

**A. Maten (formulier, Worker, tests)**
1. In `contact.html` heeft `prem_maat` precies deze opties, in deze volgorde: Nog niet gekozen · Maat 38 · 44 · 46 · 48 · 50 · Anders / gewicht. De opties maat 32, 34 en 36 komen niet meer voor.
2. `op_maat` heeft precies: Nog niet gekozen · Maat 38 · 44 · 46 · 48 · 50 · 56 · 62 · 68 · 74 · 80 · 86 · Anders. Maat 32 komt niet meer voor. `box_maat` blijft ongewijzigd.
3. `src/formulier.js` heeft als `MATEN.prem_maat` = `['38','44','46','48','50','anders']` en als `MATEN.op_maat` = `['38','44','46','48','50','56','62','68','74','80','86','anders']`. Een POST met `prem_maat=32`, `34` of `36`, of met `op_maat=32`, geeft geen maatregel in de mail (dezelfde behandeling als andere onbekende waarden). Met maat 38 komt "Maat van de baby: maat 38" in de mail.
4. `tests/formulier.test.js` en `tests/e2e/homepage-zoals-stock.spec.js` verwachten de nieuwe lijsten. De tests controleren ook dat 32, 34 en 36 (prem) en 32 (op maat) geweigerd worden. Dit volgt uit het besluit en is geen versoepeling.
5. Met `grep -rn "maat 3[246]\|value=\"3[246]\"" public/` vind je geen keuze of zichtbare tekst meer die maat 32, 34 of 36 aanbiedt. Bestaande alt-teksten die een echte maat van een foto noemen (zoals "maat 38") mogen blijven. Het HTML-commentaar bij de maatkeuzes in `contact.html` verwijst naar deze brief.

**B. Richtprijs babynest**
6. In 004 Prijs op `babynest.html` staat "Richtprijs € 105". De zin eronder en de pijl-link "Vraag naar de prijs" blijven gelijk. De stijl (kop-m, 30–34 px, inkt) verandert niet.
7. `grep -rn "95" public/babynest.html` vindt geen bedrag van € 95 meer, ook niet in commentaar, meta of structured data (staat er geen structured data met een prijs, dan komt die er ook niet bij). `scripts/controleer.py` (r. ~1574), eventuele tests en `CLAUDE.md` (Mappen r. "richtprijs € 95" en de Babynest-regel "Richtprijs € 95") noemen € 105.

**C. Negen nieuwe stoffen**
8. In `public/assets/img/` komen negen nieuwe stofbestanden met beschrijvende namen in kleine letters, bijvoorbeeld `stof-nude-roze.jpg`, `stof-oud-roze.jpg`, `stof-bruin.jpg`, `stof-cacao.jpg`, `stof-taupe.jpg`, `stof-off-white.jpg`, `stof-natuurlijke-bloem.jpg`, `stof-hondje.jpg` en `stof-schildpad.jpg`. Elk bestand is vierkant, hooguit 465 × 465 (niet groter maken dan de bron), JPEG met kwaliteit ~80, zonder EXIF en met de lichte warme kleurcorrectie van de bestaande stoffen. Maakt de ontwerper een kleinere variant (bijvoorbeeld 240 px, zoals de bestaande), dan volgt die hetzelfde patroon.
9. In de stoffenrij van `kraamcadeauboxen.html` (`#stoffenrij`, `.stoffen.carrousel`) staan 17 stoffen: de acht bestaande (volgorde ongewijzigd) en de negen nieuwe, in de volgorde die de ontwerper kiest. Elke stof heeft de naam van Carien als `.stof-naam` (Nude roze, Oud roze, Bruin, Cacao, Taupe, Off white, Natuurlijke bloem, Hondje, Schildpad), een unieke beschrijvende alt-tekst ("Stof Nude roze" of volgens het bestaande patroon) en hetzelfde lazy-loadpatroon (`data-src` plus `<noscript>`). Er staat geen prijs of beschrijving bij.
10. De stoffenrij volgt de bestaande carrouselregels in `CLAUDE.md`: scroll-snap, `role="region"`, `aria-label="Stoffen"`, geen zichtbare scrollbalk, Home/End, vegen op touch, en met een muis pijlknoppen van 44 px met `aria-disabled` aan begin en eind. Het raster van 002 blijft hetzelfde: desktop acht kolommen (gat 16 px), tablet vier per beeld (gat 12 px), mobiel kolom min((80 % − 12 px)/2, 160 px), gat 12 px, en de linkerrand op `.wrap`. Omdat de rij op desktop nu scrolt, krijgt hij daar knoppen en een tabstop (main.js doet dat al als `scrollWidth > clientWidth + 1`). De test die op desktop "de acht stoffen passen op één rij" eist (`homepage-zoals-stock.spec.js` r. ~147–161 en ~422) wordt aangepast aan 17 stoffen in hetzelfde raster. Dit volgt uit het besluit en is geen versoepeling. De productrij blijft op desktop één rij zonder knoppen.
11. In het formulier (`fieldset.stofkeuze`, `box_thema`) staan 17 stofkaarten en daarnaast "Een eigen stof" en "Nog niet gekozen" (standaard aangevinkt). De waarde van elke nieuwe kaart is precies de naam van Carien. De afbeelding heeft `alt=""` en de naam is zichtbaar (bestaand patroon). Het raster heeft geen scrollbalk, geen lege gaten midden in een rij en geen horizontaal scrollen op 1440, 1024, 768, 390 en 360 px. De verdeling (kolommen per breedte en de plek van "Een eigen stof") volgt de ontwerprichting. Elke kaart heeft een tikdoel van minstens 44 × 44 px en een naam van minstens 16 px op mobiel, of de bestaande maat van `.stof-kaart-naam` als die al is goedgekeurd. Lange namen ("Natuurlijke bloem", "Off white") passen binnen de kaart, eventueel met `&shy;`.
12. `src/formulier.js`: `THEMAS` bevat de acht bestaande waarden, de negen nieuwe (exact gespeld zoals in criterium 9) en `'Een eigen stof of kleur'`. Een POST met elk van de 17 namen zet "Thema: <naam>" in de mail. Een onbekende waarde ("Walvis", "<b>Giraf</b>", "Bruin " met spatie, 500 tekens) geeft geen themaregel. "Een eigen stof" werkt zoals nu (foto en link alleen bij `EIGEN_STOF`). `tests/formulier.test.js` (r. ~111–112), `tests/e2e/stofkeuze.spec.js` (r. 8, 42) en `tests/e2e/homepage-zoals-stock.spec.js` (r. 42) verwachten de nieuwe lijst. Met `x-testmail-bevat: Thema: Schildpad` slaagt de testmodus.
13. 003 Thema's (`.themacarrousel`, acht thema's met boxfoto) verandert niet. `scripts/controleer.py` `THEMAS` (acht thema's van 003) blijft gelijk.
14. Vooraf invullen via `contact.html?onderwerp=kraamcadeaubox&formaat=…#formulier` werkt zoals nu.

**D. Nieuwe foto's op passende plekken**
15. Elke nieuwe foto in `public/assets/img/` is een webversie volgens "Nieuwe foto's toevoegen": lange zijde hooguit 1400 px, JPEG met kwaliteit ~80, een **nieuwe** bestandsnaam in kleine letters met streepjes (een bestaande naam wordt nooit overschreven), zonder EXIF (`exiftool` of `identify -verbose` toont geen GPS of camera) en met de lichte warme kleurcorrectie. Waar de plek nu `-600`/`-800`-varianten met `srcset` gebruikt, krijgt de nieuwe foto die ook. `width`/`height` kloppen met het bestand.
16. Geen dubbele foto's: de bouwer heeft de bronfoto's met `public/assets/img/` vergeleken. Een foto die al op de site staat, wordt niet nog eens onder een nieuwe naam toegevoegd. Bijna gelijke opnamen (01/05, 00/44) staan niet allebei op dezelfde pagina. De uitkomst van de vergelijking staat in de Verloop-tabel of de pull request.
17. **Douchehandschoen:** in de productrij (`#productenrij`) is de lijntekening vervangen door een echte foto van een douchehandschoen (keuze van de ontwerper uit 03/16/23/38), met hetzelfde formaat (3:4, 600 × 800 plus de grote variant) en lazy-loadpatroon als de andere producten. Het LET OP-commentaar "nog geen foto van de douchehandschoen" is weg en `docs/fotolijst.md` (opname 20) is bijgewerkt.
18. Op elke andere plek die de ontwerprichting noemt (productrij: knuffel, shirtje, speenkoord; Prematuurkleding 001/003; de vier projectpagina's van Inspiratie; cadeaubox op Kraamcadeauboxen of de homepage) is de foto vervangen of aangevuld zoals de ontwerper aangeeft. Er komen geen nieuwe secties en geen nieuwe zinnen bij. Raster en aantallen van bestaande rasters (bijvoorbeeld acht foto's in 003 Voorbeelden) blijven gelijk, tenzij de ontwerprichting anders zegt en de bestaande ontwerpregel dat toestaat.
19. Alt-teksten beschrijven alleen wat je ziet (kleur, product, stof, label "LUX" als dat zichtbaar is) en zijn per pagina uniek. Ze bevatten geen verzonnen maten, namen, prijzen of materialen. Een naam op de kralen van een speenkoord wordt alleen genoemd als die duidelijk leesbaar is.
20. Foto's worden nooit breder getoond dan het bestand: de weergegeven breedte in CSS-px is ≤ de natuurlijke breedte van de gekozen bron, gemeten op 1440 × 900, 768 × 1024 en 390 × 844. Voor de stoffen (465 px) geldt dit in de stoffenrij en het formulier. De projectpagina's van Inspiratie houden "niet bijgesneden" en "binnen 3,5 schermhoogtes ook op 390 × 664".
21. Tekstbalken of overlays zijn er niet. Foto's met een witte rand of een schuine opname worden recht gezet of bijgesneden, zonder dat het product wordt afgesneden.

**E. Algemeen**
22. Niets scrolt horizontaal op 360, 390, 768, 1024 en 1440 px, op `kraamcadeauboxen.html`, `contact.html`, `prematuurkleding.html`, `babynest.html`, `index.html` en de vier `inspiratie-*.html`.
23. De LCP gaat niet achteruit. Lighthouse (mobiel) blijft op elke geraakte pagina binnen de grens van 4000 ms in `lighthouserc.cjs`. Verandert de LCP-foto van Prematuurkleding 001, Kraamcadeauboxen (statementfoto) of de homepage, dan houdt die de eager-, `fetchpriority`- en preloadinstellingen van de foto die hij vervangt, met een bestand dat niet zwaarder is dan nodig (≤ ca. 150 KB voor de mobiele variant). De bytes aan afbeeldingen die bij het laden van `kraamcadeauboxen.html` en `contact.html` worden opgehaald, nemen niet meer toe dan de nieuwe stoffen die in beeld komen (lazy, `loading="lazy"`).
24. `CLAUDE.md` is bijgewerkt: in de Mappen-regel van `kraamcadeauboxen.html` "de acht stoffen" naar 17, in de Kraamcadeauboxen-regel de acht stoffen en het desktopgedrag van de stoffenrij, in de formulierregel de maatlijsten en de stofkeuze (raster en aantal), bij Babynest € 105, en eventueel een nieuwe fotoregel. `public/babynest.html` (commentaar "dezelfde negen stoffen") en `tests/e2e/babynest-media.spec.js` (commentaar) zijn aangepast.
25. `npm run check` is groen (tests, sitecontrole, toegankelijkheid, SEO, veiligheid, snelheid, visueel en het validatierapport). De basisschermen (`tests/e2e/basis/`) worden opnieuw gemaakt via `visueel-basis.yml`, met uitleg in de pull request. Er wordt geen test, grens of axe-regel versoepeld.

## Ontwerprichting
*Nog leeg. De tekst komt van website-ontwerper (rol 1). De planner zet hem hier zodra hij binnen is.*

Vragen aan website-ontwerper:
1. **Fotokeuze per plek:** welke bronfoto (nummer) komt waar, en welke bestaande foto vervalt? Plekken: productrij (knuffel, douchehandschoen, shirtje, speenkoord), Prematuurkleding 001 Maatwerk en 003 Voorbeelden, de vier Inspiratie-projectpagina's, de statementfoto of cadeaubox op Kraamcadeauboxen en eventueel de homepage. Geef ook de uitsnede (3:4, 4:3, vierkant).
2. **Stoffenrij met 17:** volgorde (de bestaande acht eerst, of gegroepeerd: effen · print?), gedrag op desktop (scrollen in sets van acht met knoppen?) en hoe de volgende set in de rand kijkt.
3. **Formulierraster met 17 + "Een eigen stof" + "Nog niet gekozen":** kolommen op desktop, tablet en mobiel, de plek en breedte van "Een eigen stof" en de maximale hoogte van het raster op 390 px (het formulier mag niet onnodig lang worden).
4. **Effen stoffen** (Nude roze, Oud roze, Bruin, Cacao, Taupe, Off white): zijn ze in een kleine tegel genoeg van elkaar te onderscheiden? Moet de uitsnede anders?
5. **Cadeauboxfoto's** (liggend, karton "Lux mini 2020"): passen ze ergens zonder een nieuwe sectie of zin?

## Bestanden
- `public/contact.html` (maatkeuzes, stofkaarten, commentaar)
- `src/formulier.js` (`MATEN`, `THEMAS`)
- `public/kraamcadeauboxen.html` (stoffenrij, productrij, eventueel statementfoto)
- `public/babynest.html` (richtprijs, commentaar)
- `public/prematuurkleding.html`, `public/inspiratie-kleding.html`, `public/inspiratie-knuffels-en-babynest.html`, `public/inspiratie-siliconen-en-hangers.html`, `public/inspiratie-kraamcadeauboxen.html`, eventueel `public/index.html` en `public/inspiratie.html` (tegelfoto's)
- `public/assets/img/` (nieuwe stoffen en foto's, nieuwe namen)
- `public/assets/css/style.css` (raster van de stofkaarten, eventueel de stoffenrij)
- `public/assets/js/main.js` alleen als de carrousel of de stofkaarten dat nodig hebben
- `tests/formulier.test.js`, `tests/e2e/stofkeuze.spec.js`, `tests/e2e/homepage-zoals-stock.spec.js`, `tests/e2e/babynest-media.spec.js`, `tests/e2e/prematuur-fotos.spec.js` en `tests/e2e/inspiratie-projecten.spec.js` (als bestandsnamen of aantallen erin staan), `scripts/controleer.py`, `tests/e2e/basis/`
- `CLAUDE.md`, `docs/fotolijst.md`

## Buiten scope
- **Siliconen items** ("Er volgt nog een mail met siliconen items"): die mail wachten we af en dat wordt een eigen brief. De speenkoordfoto's van deze set mogen wel gebruikt worden op bestaande plekken.
- 003 Thema's: geen nieuwe thema's en geen nieuwe boxfoto's. De nieuwe stoffen worden geen thema met een eigen kaart.
- Kleurkeuze in het formulier (de lijst blijft gelijk, ook al lijken sommige effen stoffen op kleuren daarin).
- Prijzen van kraamcadeauboxen en producten, de prijszin van Prematuurkleding en de nieuwe teksten of secties.
- Doorverwijzingen, `wrangler.jsonc`, `.github/workflows/`, beheer.
- Oude afbeeldingen weghalen die niet meer gebruikt worden: dat mag alleen als niets er nog naar verwijst (grep in `public/`, `tests/` en `scripts/`). Anders laten staan.

## Open vragen
1. **Issue:** is er een issue of user story voor deze wens? Zo niet, mag de pull request zonder `Closes #…`? De wens bestaat uit vier onderdelen: dit is één brief op verzoek van de hoofdsessie, geen story per brief. Wil Carst ze apart volgen, dan splitsen we in foto's · stoffen · maten · prijs.
2. **Label "Thema" in het formulier en in de mail:** in het formulier heet de keuze nu "Thema" (`box_thema`, mailregel "Thema: …"). Met effen stoffen als Bruin of Taupe klopt dat woord niet meer helemaal. Voorstel: label en mailregel laten staan (geen nieuwe tekst), of "Thema of stof". Dat laatste is een nieuwe tekst, dus **LET OP voor Carst**.
3. **Babynest en de stoffen:** op 14 nov. besloot Carst dat het babynest "dezelfde stoffen" gebruikt als de kraamcadeauboxen. Gelden de negen nieuwe stoffen dus ook voor het babynest (pijl-link "Bekijk de stoffen")? We gaan uit van ja, tenzij Carst anders zegt.
4. **Bestaande foto's vervangen:** de ontwerper kiest. Moeten vervangen foto's die al door Carst zijn goedgekeurd (bijvoorbeeld de fotokeuze van de Inspiratie-projecten, nog "wacht op akkoord") opnieuw worden voorgelegd? Voorstel: ja, via de preview en het validatierapport.
5. **Douchehandschoen:** de foto vervangt de lijntekening die wachtte op "akkoord Carien". Telt het sturen van deze foto's als akkoord van Carien? Voorstel: ja, omdat Carien ze zelf voor de site aanleverde.
6. **Namen op speenkoorden:** als de kralen een echte voornaam van een kind tonen, is plaatsen dan goed (Carien leverde de foto's zelf aan)? Op de site staan al namen als "Sem" en "Tobi".
7. **Mapnamen kloppen niet:** 00 en 05 staan in de map "Douchehandschoen", maar het zijn knuffels. We gebruiken ze als knuffel. Laat het weten als dat niet klopt.
8. **Toegevoegde stofnamen:** worden "Off white" en "Natuurlijke bloem" zo geschreven, met deze hoofdletters? We nemen de bestandsnamen van Carien over met een hoofdletter vooraan.

## Antwoorden hoofdsessie (5 dec.)
1. Eén pull request; de hoofdsessie maakt er een issue voor.
2. Het woord "Thema" in formulier en mail blijft staan (geen nieuwe tekst).
3. Ja: de negen nieuwe stoffen gelden ook voor het babynest (besluit 14 nov.: dezelfde stoffen; de pijl-link "Bekijk de stoffen" blijft).
4. Vervangen foto's op de Inspiratie-projecten vallen onder de bestaande LET OP (fotokeuze wacht op akkoord); Carst beoordeelt ze in de preview.
5. Carien heeft de foto's zelf aangeleverd voor de website: dat geldt als akkoord om ze te gebruiken, ook de douchehandschoen.
6. Voornamen op kralen mogen in beeld (zoals al op de site bij bijtringen en speenkoorden; Carien leverde ze aan).
7. Dubbele opnames maar één keer gebruiken; de ontwerper kiest. Foto 00/05/44 en 01 zijn knuffels.
8. Schrijfwijze zoals Carien: Nude roze, Oud roze, Bruin, Cacao, Taupe, Off white, Natuurlijke bloem, Hondje, Schildpad.

## Verloop
| Stap | Wie | Uitkomst |
|---|---|---|
| Plannen | website-planner | Brief uit de wens van Carst (5 dec. 13:56) en zijn besluiten op de keuzevragen van 5 dec. |
| Ontwerprichting | website-ontwerper | |
| Bouwen | website-bouwer | |
| Controleren | website-controleur | |
| Ontwerpgate | website-ontwerper | |
| Preview bekeken | Carst | |
| Live gezet (merge) | Carst | |
