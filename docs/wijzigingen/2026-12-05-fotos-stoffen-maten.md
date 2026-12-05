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

# Ontwerprichting — 2026-12-05-fotos-stoffen-maten (website-ontwerper, rol 1)

Gebaseerd op: de 46 bronfoto's (alle met -auto-orient bekeken), `public/assets/img/` (geen enkele bronfoto staat al op de site:
de bestaande foto's zijn studio- en Instagramfoto's, de nieuwe zijn telefoonfoto's op grijs papier of op stof) en de huidige
site op 1440, 1024, 768, 390 en 360 px (lokale server, met proefopmaak in de pagina geïnjecteerd).
Proefbeelden: /tmp/claude-0/-home-claude/d4af4dd4-d393-563f-96ff-bcef27cbdbce/scratchpad/proef-dec/

## Ontwerprichting

1. **Fotokeuze per plek (weinig maar raak; de nieuwe foto's zijn telefoonfoto's op grijs, dus alleen waar ze iets toevoegen).**

   | Plek | Bron | Wat gebeurt er | Uitsnede en bestand |
   |---|---|---|---|
   | Kraamcadeauboxen, productrij: Douchehandschoen | **16** (taupe, gezichtje, LUX-label, lusje) | vervangt de lijntekening | 3:4, `p-douchehandschoen-kleur-600.jpg` (600 × 800) + `p-douchehandschoen-kleur.jpg` (900 × 1200); in het vierkant `object-position: 50% 20%` (gezicht en duim heel; alleen de zoom onderaan mag wegvallen) |
   | Productrij: Knuffel, Shirtje, Speenkoord | – | **blijven** | De bestaande knuffel (met "Sem") hoort bij het verhaal van de Sem-box; het okershirtje (10/14/18) en de speenkoorden liggen op een drukke print. In een tegel van 136–160 px wordt dat onrustig en is het koord een dun lijntje. Ze passen beter in Inspiratie. |
   | Prematuurkleding 001 Maatwerk | – | **blijft** `prematuur-regenboog-setje.jpg` | Dat is de LCP-foto, warm gestyled. 29 is mooi, maar koeler. Zo blijft de LCP gelijk. |
   | Prematuurkleding 003, plek `vb-j` (3:4) | **29** (wit shirtje met bloemenrand, mutsje, bloemenbroekje) | vervangt `prematuur-vestje-blaadjes.jpg` | 3:4, 1050 × 1400 + `-600`; hele bronbeeld (het setje vult het kader) |
   | Prematuurkleding 003, plek `vb-c` (4:3) | **21** (wit overslagshirtje met strikje) | vervangt `prematuur-strik-label.jpg` in het raster. Die foto staat nu twee keer op de pagina (vb-c én contactfoto); hij blijft als contactfoto staan. | 4:3, 1400 × 1050 + `-600`/`-800`; uitsnede zo dat het hele shirtje (mouwen én zoom) erin staat met ≥ 4 % lucht rondom (venster van ca. 1500 × 1125 vanaf y ≈ 430 in de rechtop gezette bron) |
   | Inspiratie · Kleding | **10** (okershirtje op giraffenstof) + **15** (wit overslagshirtje/body met bootjes) | twee foto's erbij, als één paar op mobiel | allebei 3:4 (1050 × 1400), staand naast elkaar. Niet 14 of 18 (bijna dezelfde opname als 10). |
   | Inspiratie · Knuffels en babynest | **44** (taupe knuffel) + **38** (douchehandschoen, close-up van het gezichtje) | twee foto's erbij, als één paar | 3:4. Niet 00 (zelfde opname als 44), niet 01/05: die lijken te veel op de knuffel met naam die er al staat. 38 is een andere opname dan 16 en staat op een andere pagina. |
   | Inspiratie · Siliconen en hangers | **24** (regenboog, egeltje-kraal) + **27** (giraf) | twee foto's erbij, als één paar, **alleen als** de grens van 3,5 scherm op 390 × 664 dat toelaat (nu 3,08; met het paar erbij ca. 3,45). Past het niet, dan laat je ze weg: de siliconenmail komt nog. | 3:4. Niet 02/43 (zelfde koord als 24) en niet 20/22/45/39/41 (dubbele opnames). Op de kralen staat alleen "LUX", geen voornaam. |
   | Inspiratie · Kraamcadeauboxen | – | **niets** | Staat al op ca. 3,8 scherm. |
   | Cadeaubox "Lux mini 2020" (09/13/30/40) | – | **nu niet gebruiken** (antwoord op vraag 5) | Een lege kartonnen doos zonder naam voegt naast de Sem-doos niets toe. De enige logische plek (Werkwijze, "Met zorg gemaakt") valt buiten deze brief. Kies later 40 (de rechtste); 13 is scheef en heeft rommel op de achtergrond. |
   | Homepage | – | niets | |

   Op de projectpagina's van Inspiratie komen de nieuwe foto's **achteraan** 001, als een staand paar (`--m: 1 / 2` en `2 / 3` met `--mt: 24px`, zoals de bestaande paren). Op desktop staan ze in het verspringende 12-kolomsraster op een vrije plek die het ritme volgt, bijvoorbeeld `--d: 2 / 6` en `--d: 8 / 12; --dt: 96px`. Een nieuwe foto krijgt een kort bijschrift zoals de andere. Voorstel: "Shirtje oker", "Body bootjes", "Knuffel taupe", "Douchehandschoen", "Speenkoord regenboog" en "Speenkoord giraf". Dat is nieuwe tekst, dus **LET OP voor Carst**. Bij "Body bootjes" moet Carien bevestigen wat het is: body of shirtje.

2. **Stoffenrij met 17 (Kraamcadeauboxen 002).** Volgorde: eerst de acht bestaande (ongewijzigd), dan de nieuwe prints (Natuurlijke bloem · Hondje · Schildpad), dan de effen stoffen van licht naar donker (Off white · Nude roze · Oud roze · Taupe · Cacao · Bruin). Nude roze en Oud roze staan naast elkaar, zodat je het verschil ziet. Het raster blijft gelijk: desktop acht kolommen (een "set" is acht), tablet vier per beeld en mobiel zoals nu. De rij is een gewone `.carrousel`:
   - op desktop staat de 9e stof alleen in de rechterrand naast `.wrap` (niet in de kolom);
   - met een muis zijn er pijlknoppen; "Volgende" schuift een set op en stopt aan het eind;
   - op touch veeg je, zonder knoppen.

   Er komen geen tussenkoppen of scheidingslijnen ("Prints"/"Effen" zou nieuwe tekst zijn): de volgorde maakt de groepen. De naam staat altijd onder de foto (`.stof-naam`, Libre Caslon Text 16 px). De productrij blijft op desktop één rij zonder knoppen.

3. **Formulierraster (fieldset `stofkeuze`): twee rasters in één fieldset, één radiogroep `box_thema`.** Prints en effen stoffen krijgen elk een vorm die past. Zo zijn er op geen enkele breedte lege cellen (11 prints + "Een eigen stof" = 12 tegels, 6 effen stoffen).
   - **Raster 1, vierkante stofkaarten** (bestaande `.stof-kaart`), volgorde zoals de stoffenrij, met **"Een eigen stof" als 12e tegel, even groot als een stof**. Hij ligt dus niet meer over twee kolommen; dat wijkt af van de goedgekeurde indeling van 14 nov., zie LET OP. Kolommen:
     - vanaf 901 px: 6 (2 rijen);
     - 761–900 px: 4 (3 rijen);
     - tot 760 px: 3 (4 rijen).
   - **Direct onder raster 1: het blok "Je eigen stof"**, alleen bij een eigen stof. Het opent dan onder de tegel die je net koos.
   - **Raster 2, effen stoffen als liggende kaarten** in het patroon van de kleurkeuze (`.kleur-kaart`): links een rond staal van **44 px** met de stoffoto (`<img alt="">`, `object-fit: cover`, rand 1 px inkt 60 %, de vink wit in het midden), rechts de naam in 16 px. Er komt geen legend of kop bij. Kolommen: 3 vanaf 761 px (2 rijen), 2 tot 760 px (3 rijen). De afstand tot raster 1 is gelijk aan het gat (12/10 px).
   - **Daaronder "Nog niet gekozen"** over de volle breedte, standaard aan (zoals nu).
   - Gemeten in de proef: hoogte van de fieldset 641 px (1440), 861 px (768), 962 px (390), 949 px (360); geen overloop van namen, geen horizontale scroll, elke kaart ≥ 44 px hoog. De variant met 18 gelijke tegels (3 × 6 op mobiel) kwam op 1023 px uit, en daarin zijn de effen stoffen grote bruine en roze vlakken waarin je ze slecht uit elkaar houdt.
   - Breekbare namen: `Natuur&shy;lijke bloem` en `Schild&shy;pad`, net als de bestaande `Wilgen&shy;takjes`.

4. **Effen stoffen herkenbaar.** Uitsnede: het **midden van 320 × 320** uit de bron van 465 px. Dat haalt de donkerste plooien aan de rand weg en is nooit vergroot, want de grootste weergave is ca. 160 px, dus retina ≤ 2×. In de stoffenrij staan ze als vierkante tegel met de naam eronder. In het formulier staan ze als staal met de naam ernaast. De naam is overal zichtbaar, dus kleur is nooit de enige aanwijzing. Nude roze (zalmig) en Oud roze (koeler, lila) zijn alleen naast elkaar goed te onderscheiden, daarom staan ze naast elkaar. Taupe, Cacao en Bruin zijn duidelijk verschillend. De prints krijgen dezelfde middenuitsnede van 320 px, zodat de motieven van Hondje en Natuurlijke bloem groter en beter leesbaar worden. Alle 9 bestanden: 320 × 320, JPEG 80, zonder EXIF, ca. 10–18 kB.

5. **Kleurcorrectie: warm, gebroken wit, zonder de stofkleur te vervalsen.**
   - **Productfoto's** (alle 1500 × 2000):
     - eerst rechtzetten met `-auto-orient` en dan pas EXIF wissen. De bronnen hebben Orientation 6, en bij de dozen 3 (ondersteboven); `-strip` vóór `-auto-orient` zet ze scheef op de site;
     - dan de witpunt op het lichtste product (wit shirtje of knuffel) op 93–95 %, zonder uitgebeten wit;
     - grijs papier wordt warm gebroken wit: R × ~1,015, B × ~0,95.

     De proef met `-level 4%,78%,1.15` en deze vermenigvuldiging staat in `proef-dec/proef-warm.jpg` en mag per foto iets lichter.
   - **Prints:** de achtergrond mag naar de waarden van de bestaande acht stoffen (zie O8).
   - **Effen stoffen:** geen levels of curves. Hooguit B × 0,985 (de kleur van de stof is de informatie).
   - Bijlage `proef-dec/stof/` bevat de 9 proefbestanden met deze instellingen. De bouwer mag ze als uitgangspunt nemen, maar maakt ze zelf opnieuw vanuit de bron.

6. **Mobiel.** Op 390 × 844:
   - het stofraster is 3 kolommen met foto's van ca. 90 px en de effen stoffen staan in 2 kolommen;
   - de stoffenrij laat 2 stoffen plus een stukje van de derde zien;
   - de nieuwe Inspiratie-foto's staan als staand paar met een gat van 12 px, de rechter 24 px lager;
   - Prematuur 003 houdt "twee hele foto's en drie paren" (29 en 21 nemen de plek en verhouding over van de foto die ze vervangen).

## Ontwerpcriteria (toetsbaar)

- **O1 Stoffenrij desktop:** op 1440 × 900 staan stof 1–8 volledig binnen `.wrap` (links op de wrap-rand). Stof 9 begint rechts van de rechterrand van `.wrap` en staat alleen in de rand. Met een muis zijn er twee `.carrousel-knop`'s; "Vorige stoffen" heeft aan het begin `aria-disabled="true"`. Na genoeg keer "Volgende" staat stof 17 met zijn rechterrand op de rechterrand van `.wrap` en is "Volgende stoffen" `aria-disabled="true"`. De rij heeft een tabstop. Op touch (768, 390) zijn er geen knoppen en veeg je.
- **O2 Volgorde stoffenrij en formulier:** Giraf, Vos, Tulp, Wilde blaadjes, Framboos, Regenboog, Wilgentakjes, Blaadjes en bloemen, Natuurlijke bloem, Hondje, Schildpad, Off white, Nude roze, Oud roze, Taupe, Cacao, Bruin. In het formulier volgt "Een eigen stof" na Schildpad.
- **O3 Niet vergroot:** elke stoffoto (rij, tegel, staal) heeft een weergegeven breedte ≤ de natuurlijke breedte (320) op 1440, 1024, 768, 390 en 360. Bestanden 320 × 320, ≤ 25 kB per stuk.
- **O4 Formulierraster zonder gaten:**
  - raster 1 heeft 6/4/3 kolommen bij ≥ 901 / 761–900 / ≤ 760 px, en elke rij is vol (12 tegels);
  - raster 2 heeft 3/3/2 kolommen, en elke rij is vol (6 kaarten);
  - geen `grid-column: span` meer bij "Een eigen stof";
  - geen scrollbalk en `scrollWidth ≤ clientWidth` van de pagina op 1440, 1024, 768, 390 en 360.
- **O5 Tikdoel en naam:** elke kaart is minstens 44 × 44 px. Elke naam is 16 px (Libre Caslon Text) en loopt niet over (`scrollWidth ≤ clientWidth`) op 360 px. "Natuurlijke bloem" en "Schildpad" breken alleen op de `&shy;` of tussen woorden.
- **O6 Lengte formulier:** `fieldset.stofkeuze` (zonder het blok "Je eigen stof") is ≤ 1000 px hoog op 390 × 844 en ≤ 700 px op 1440 × 900.
- **O7 Effen staal:** rond, 44 × 44 px, rand 1 px `rgba(32,32,32,.6)`. De vink in een wit rondje midden op het staal is zichtbaar bij `:checked` op alle zes stoffen, ook Off white. De naam staat rechts van het staal, ook op 360 px.
- **O8 Kleur stoffen:**
  - effen: de gemiddelde kleur van het eindbestand verschilt hooguit ΔE00 ≤ 2 van dezelfde middenuitsnede van de bron;
  - prints: de achtergrond (lichtste 20 % pixels) heeft een helderheid van 84–92 % met R − B tussen 1 en 6 procentpunt, zoals de bestaande acht.
- **O9 Kleur productfoto's:**
  - rechtop (geen EXIF Orientation nodig, want het beeld zelf staat goed);
  - ≤ 0,5 % pixels op 255 in een kanaal;
  - een hoek van de achtergrond heeft R − B ≥ 4 procentpunt (warm, niet koel grijs);
  - taupe en oker producten verschillen niet meer dan ΔE00 ≤ 6 van de bron op het product zelf.
- **O10 Douchehandschoen in de productrij:** op 1440, 768 en 390 staan het gezichtje en de duim volledig in het vierkant. De tegel is even groot als de andere en heeft geen grijsblauw vlak meer.
- **O11 Prematuur 003:** nog steeds acht foto's in de bestaande plekken. `vb-j` = 29 (3:4) en `vb-c` = 21 (4:3, shirtje met mouwen en zoom heel). `prematuur-strik-label.jpg` staat alleen nog als contactfoto op de pagina. 001 en zijn preload/eager blijven precies gelijk.
- **O12 Inspiratie:** Kleding +10 en 15, Knuffels +44 en 38, Siliconen +24 en 27 (alleen als O13 dat toelaat). Op 390 een staand paar, niet bijgesneden. Geen foto twee keer op één pagina, en nergens 00, 05, 01, 14, 18, 02 of 43.
- **O13 Lengte projectpagina's:** `#fotos` blijft binnen 3,5 schermhoogtes op 390 × 664 (zoals de bestaande toets meet). De eerste foto blijft direct zichtbaar.
- **O14 Geen nieuwe tekst zonder LET OP:** bijschriften van nieuwe projectfoto's staan met `<!-- LET OP: wacht op akkoord Carst -->`. Alt-teksten beschrijven alleen wat je ziet (kleur, product, print, "LUX"-label). Er staat geen naam van een kind in, want op de kralen staat "LUX".

## LET OP voor Carst
1. "Een eigen stof" wordt in het formulier een gewone tegel. Hij ligt niet meer over twee kolommen: zo blijft het raster met 12 tegels op elke breedte zonder gaten. De effen stoffen staan als stalen eronder. In de preview te zien.
2. Korte bijschriften bij de nieuwe Inspiratie-foto's (voorstel hierboven). Bij 15: is het een body of een shirtje?
3. De dozen "Lux mini 2020" worden nu niet gebruikt (geen passende plek zonder nieuwe sectie).

Verloop-regel (rij Ontwerprichting): Ontwerprichting geleverd: douchehandschoen 16 in productrij; Prematuur 003 vb-j → 29, vb-c → 21; Inspiratie +10/15, +44/38, +24/27 (binnen 3,5 scherm); stoffen 320 px middenuitsnede, volgorde prints → effen licht-donker; formulier 12 tegels (6/4/3 kol.) + 6 effen als stalen (3/3/2), O1–O14.

### Besluiten hoofdsessie bij de LET OP's van de ontwerper (5 dec.)
1. "Een eigen stof" als gewone tegel in raster 1 (niet meer over twee kolommen) mag: volgt uit het besluit van Carst om de stoffen toe te voegen; CLAUDE.md bijwerken. Carst ziet het in de preview.
2. Bijschriften op Inspiratie: kort en alleen wat je ziet: "Shirtje oker", "Bootjesprint", "Knuffel taupe", "Douchehandschoen", "Speenkoord regenboog", "Speenkoord giraf" (LET OP voor Carst in de pull request).
3. Kartonnen dozen nu niet gebruiken.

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
| Bouwen | website-bouwer | Maten: prematuurkleding en iets op maat vanaf maat 38 (contact.html, `MATEN`, tests weigeren 32/34/36). Babynest: richtprijs € 105 (pagina, controleer.py, CLAUDE.md). Stoffen: negen nieuwe webversies (320 × 320 middenuitsnede, JPEG 80, zonder EXIF, 10–17 kB; effen ΔE00 0,3–1,3; prints achtergrond 89–92 % met R − B 4–5 pp), stoffenrij 17 (desktop stof 9 in de rechterrand, knoppen en tabstop, stof 17 eindigt op de rand), formulier twee rasters (12 tegels 6/4/3 kol., 6 effen als stalen van 44 px 3/3/2 kol.; hoogte 637 px op 1440, 960 px op 390), `THEMAS` met 17 namen, exacte vergelijking (ook "Bruin " met spatie valt weg). Foto's (eerst rechtgezet, dan zonder EXIF; ≤ 0,08 % op 255, hoek R − B ≥ 5 pp, taupe/oker ΔE00 3,3–5,8): douchehandschoen (16) in de productrij, Prematuur 003 J → 29 en C → 21, Inspiratie Kleding +10/15, Knuffels +44/38, Siliconen +24/27 (390 × 664: 3,06 / 2,32 / 3,19 / 3,42 scherm). Dubbelcontrole (dHash) tegen public/assets/img: geen bronfoto staat al op de site (kleinste afstand 97 van 256). `prematuur-vestje-blaadjes*` en `prematuur-strik-label*` verwijderd (nergens meer gebruikt; strik-label was geen contactfoto, zie verslag). Tests eerlijk aangepast aan het besluit (17 stoffen, rasters, maten, groepshoogte). `npm test` 198/198; e2e (Chromium: desktop, tablet, mobiel) van de geraakte specs groen na herhaling van timinggevoelige tests; sitecontrole zie verslag; axe, Lighthouse en WebKit lokaal niet te draaien. |
| Controleren | website-controleur | |
| Ontwerpgate | website-ontwerper | |
| Preview bekeken | Carst | |
| Live gezet (merge) | Carst | |
