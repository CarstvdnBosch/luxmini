# Beheer: bank en kas apart, en de rubriek aan de goede kant (S3b)

- **Datum:** 2026-12-30
- **Aangevraagd door:** Carst ("Bouwen", chat 30 dec. 22:38; besluit 1 van 30 dec. in brief 2026-11-07-beheer-administratie, "Vergelijking met de echte Excel 2026")
- **Story:** S3b uit brief 2026-11-07-beheer-administratie. **Issue:** nog geen nummer bekend (zie Open vragen); de pull request krijgt `Closes #<nummer>` zodra het issue er is.
- **Branch:** `wijziging/beheer-bank-kas` (vanaf `origin/main`)
- **Risico:** midden. Er komt een migratie (`0003`) op de live D1 en de saldi veranderen op elk scherm (Overzicht, Boekingen, Nieuw boekjaar, Import, Export). Formulier, `_redirects`, `wrangler.jsonc` en `.github/workflows/` worden niet aangeraakt.

## Doel
Het banksaldo in het beheerscherm moet per maand gelijk zijn aan de Excel (C8/C10) en aan het bankafschrift. De kas krijgt een eigen saldo. Daarnaast kan Carien een boeking alleen nog op een rubriek zetten die bij een ontvangst of uitgave hoort. Zo klopt de export (Controle = 0) en gaat er bij herimport geen rubriek verloren.

## Achtergrond (huidige code)
- `public/beheer/saldi-basis.js` (`totalen`, `eindsaldo`, `maandSaldi`) telt bank en kas samen. Die functies voeden `src/beheer/saldi.js` (`jaarOverzicht`: Overzicht, Boekingen, Controle (b)) en `src/beheer/boekjaar-api.js` (S7-voorstel: `eindsaldo`). De import (`import-lezen.js` r. 268) en de export (`export-xlsx.js`) rekenen al alleen met de bank.
- `boekjaren` heeft één `beginsaldo_cent` (`migrations/0001_beheer.sql`). Dat wordt vanaf nu het **beginsaldo bank**.
- Rubrieken hebben geen kant. `controleerBoeking` (`src/beheer/boekingen.js`) accepteert elke bestaande rubriek bij elke richting. Het invulscherm (`public/beheer/boekingen.js` r. 469–471) toont alle dertien. De Excel-kolommen bepalen de kant: ontvangsten K 510, M 1300 en Q 1500; uitgaven L 510, O 1400, R 1500 en S–AA 4000–4800 (`RUBRIEK` in `export-xlsx.js`, `RUBRIEKKOLOMMEN` in `import-lezen.js`). Alleen **510** en **1500** horen bij beide kanten.
- `STANDAARD_BTW` blijft zoals het is. De btw-code volgt nog steeds uit de rubriek.

## Gekozen oplossing voor de rubriekkant
1. **Eén bron voor de kanten:** een tabel `KANTEN` (rubriekcode → `['ontvangen']`, `['uitgegeven']` of beide), op één plek, bijv. naast de saldo- en btw-basis in `public/beheer/`, zodat Worker en browser dezelfde code gebruiken. Validatie, invulscherm, import en export gebruiken die tabel (of een unit-test toetst dat `RUBRIEK` en `RUBRIEKKOLOMMEN` er precies mee overeenkomen).
2. **Invoeren:** het invulscherm toont alleen de rubrieken van de gekozen kant. De Worker weigert een rubriek aan de andere kant met 422.
3. **Bestaande boekingen** (eerder ingevoerd, of oude gegevens) die aan de andere kant staan: de Controle in Overzicht meldt ze per maand met een link naar die maand. De boeking draagt een tekstlabel. Wie hem opent, moet een passende rubriek kiezen voordat Opslaan lukt.
4. **Import:** dit gebeurt al (`import-lezen.js` r. 187–190: een bedrag aan de andere kant telt niet mee en krijgt een melding). Er verandert alleen iets als de gedeelde tabel dat vraagt.

## Acceptatiecriteria

**A. Bank en kas apart**
1. **Migratie** `migrations/0003_kas.sql` voegt aan `boekjaren` de kolom `beginsaldo_kas_cent INTEGER NOT NULL DEFAULT 0` toe. Er komen geen gegevens in het bestand en er verandert niets aan 0001 en 0002. De bestaande `beginsaldo_cent` blijft het beginsaldo bank. De oude code blijft met de nieuwe kolom werken (de huidige INSERTs noemen hem niet), zodat de migratie vóór de merge kan.
2. **Rekenen** (`saldi-basis.js`, één module, in centen): per maand en per rekening geldt begin + bij − af = eind. Bank begint in januari met `beginsaldo_cent`, kas met `beginsaldo_kas_cent`. Een bankboeking verandert het kassaldo nooit, en een kasboeking het banksaldo nooit. Er wordt nergens anders opnieuw gerekend.
3. **Banksaldo = Excel:** voor de fixture `tests/fixtures/administratie-voorbeeld.xlsx` (met kasboekingen) is het banksaldo dat Overzicht en Boekingen tonen per maand gelijk aan de opgeslagen C10 van dat tabblad. Een unit-test toetst dat, met de verwachte waarden uit `administratie-voorbeeld.json` en niet uit de app-code.
4. **Overzicht, Saldi per maand:** per maand begin, bij, af en eind voor de bank, en apart voor de kas. Plus "Heel <jaar>" per rekening. Er staat nergens één saldo van bank + kas samen. Geen horizontaal scrollen op 360 en 390 px, `caption` en `th scope` op desktop (O21, O34). Hoe de kas eruitziet in een jaar zonder kasboekingen en met beginsaldo kas € 0,00, staat in de Ontwerprichting.
5. **Boekingen:** bij elke zichtbare maand het beginsaldo boven en Bij/Af/Eindsaldo onder (O14, O36), apart voor bank en kas. Het eindsaldo bank van een maand is gelijk aan het beginsaldo bank van de volgende maand, en dat geldt ook voor de kas. Overzicht en Boekingen tonen voor dezelfde maand dezelfde bedragen.
6. **Controle (b) per rekening:** wijkt het beginsaldo bank van januari af van het eindsaldo bank van december van het vorige jaar, dan volgt een eigen regel die "bank" noemt. Voor de kas geldt hetzelfde met een regel die "kas" noemt. Met boekingen staat er een maandlink, zonder boekingen de zin zonder link (zoals nu). Als beide kloppen, verschijnt er geen regel.
7. **Nieuw boekjaar (S7):** het voorstel (`GET /api/beheer/boekjaren/voorstel`) geeft het eindsaldo bank én het eindsaldo kas van december. Het scherm heeft twee aanpasbare velden met elk een eigen label en eigen hulp ("Eindsaldo bank/kas december <jaar>: € …"). Bij een eerste jaar staat beginsaldo kas vooraf op 0,00. `POST /api/beheer/boekjaren` slaat beide op. De validatie van `boekjaar.js` geldt voor beide velden, met een melding per veld (O18). De hulpzin "zakelijke rekening en kas samen" verdwijnt.
8. **Import (S5):** C8 van `Jan` wordt het beginsaldo bank. Bij een nieuw jaar wordt het beginsaldo kas 0. Bij "Vervang alle boekingen" blijft het bestaande beginsaldo kas staan (de Excel kent er geen). De voorvertoning vergelijkt nog steeds met het banksaldo. De zin over kasboekingen ("… tellen kasboekingen nog mee tot bank en kas apart …") is vervangen door een zin die klopt met de nieuwe situatie (tekst: Ontwerprichting). `POST /api/beheer/import` blijft zonder kasveld; de Worker bepaalt het beginsaldo kas zelf.
9. **Export (S6):** het bestand blijft precies zoals het nu is (E8/E10 en C10 alleen de bank, O53–O55 ongewijzigd, round-trip-test groen). Het kassaldo komt **niet** in het bestand. Bij een periode met kasboekingen toont het scherm Export een hulpregel met het eindsaldo kas van die periode. Die regel vervangt `HULP_KAS` (tekst: Ontwerprichting). `GET /api/beheer/export` geeft daarvoor ook `beginsaldo_kas_cent`.
10. **Btw (S4) verandert niet:** dezelfde tests blijven groen zonder aangepaste verwachtingen.

**B. Rubriek aan de goede kant**
11. `KANTEN` volgt de Excel: 510 en 1500 beide; 1300 alleen ontvangen; 1400 en 4000–4800 alleen uitgegeven. Een unit-test toetst dat `RUBRIEK` (export) en `RUBRIEKKOLOMMEN` (import) er precies mee overeenkomen.
12. **Worker:** `POST` en `PUT /api/beheer/boekingen` met een rubriek die niet bij de richting hoort, geven 422 met een melding bij het veld `rubriek` (gewone taal, met wat te doen). De importmodus (`importeren: true`) blijft zoals hij is. `GET /api/beheer/rubrieken` geeft per rubriek ook de kanten mee.
13. **Invulscherm:** na het kiezen van Ontvangen of Uitgegeven bevat de rubriekkeuze alleen de rubrieken van die kant. Wissel je van kant terwijl de rubriek daar niet bij past, dan is de rubriek weer leeg ("Kies een rubriek") en verschijnt er geen stille andere rubriek. Een rubriek die op beide kanten past (510, 1500) blijft staan. De laatst gebruikte rubriek uit `localStorage` wordt alleen voorgesteld als hij bij de gekozen kant past. Wat het scherm vóór de keuze van de kant toont: zie Ontwerprichting.
14. **Bestaande boeking aan de andere kant:** de Controle in Overzicht meldt per maand het aantal van zulke boekingen, in een eigen regel (soort `andere-kant`), met de link `#boekingen/<jaar>/<mm>`. Die werkt zoals O37: binnen 1 s, focus op de maandkop, ook voor rol `lezen`. In Boekingen draagt de boeking een tekstlabel, niet alleen kleur. In het wijzigscherm staat een melding en lukt Opslaan pas met een passende rubriek.
15. **Testopslag** (`scripts/beheer-testopslag.mjs`, alles verzonnen): het lopende jaar krijgt minstens één kasontvangst en één kasuitgave en een beginsaldo kas ≠ 0, zodat bank en kas verschillende saldi hebben. `x-testopslag: afwijkend` krijgt daarnaast één boeking aan de andere kant en een afwijkend beginsaldo kas. De bestaande scenario's blijven werken.

**C. Algemeen**
16. Unit-tests met verzonnen gegevens, verwachte waarden met de hand berekend: saldi per rekening, doorschuiven per rekening, negatief banksaldo, alleen kas, Controle (b) bank en kas apart, Controle andere kant, S7-voorstel met twee saldi, 422 voor de andere kant (ook 510 en 1500 aan beide kanten toegestaan), import nieuw jaar → kas 0, import vervangen → kas blijft.
17. Bestaande tests die bank + kas samen verwachten, worden alleen aangepast waar de regel verandert (bank apart). De nieuwe verwachte waarden zijn met de hand berekend en de pull request noemt elke aangepaste test. Er worden geen tests, grenzen of axe-regels versoepeld.
18. e2e (testmodus) op 390 × 844, 390 × 664, 768 en 1440 voor beide rollen: Overzicht met bank en kas, Controle met regels voor bank, kas en andere kant plus de maandlink, Boekingen met saldi per rekening, invulscherm (kant wisselen leegt de rubriek), Nieuw boekjaar met twee beginsaldi, voorvertoning van de import, Export met de kashulpregel. Op alle schermen axe 0 overtredingen. `scripts/schermafdrukken.py` maakt deze schermen (namen volgens bestaand patroon, bijv. `beheer-overzicht-bank-kas-…`, `beheer-boeking-andere-kant-…`).
19. Geen bedragen, omschrijvingen of IBAN in logs (R13).
20. `CLAUDE.md` (Mappen: beheer, `saldi.js`, `migrations/`) en `docs/beheer.md` beschrijven bank en kas apart, het beginsaldo kas, de kanten van de rubrieken en de migratie 0003 met de stap voor Carst (zie Randvoorwaarden). De zinnen "bank en kas samen" en "tot S3b" verdwijnen of worden bijgewerkt (ook in de codecommentaren van `saldi.js`, `saldi-basis.js`, `import-lezen.js` en `export.js`).
21. `npm run check` is groen.

## Randvoorwaarden
- **Migratie op live D1, volgorde:** Carst past `0003` toe **vóór de merge** naar `main`, omdat de nieuwe code de kolom leest en de oude code er geen last van heeft:
  ```
  npx wrangler d1 migrations apply luxmini-beheer --remote
  ```
  Na de merge zet Workers Builds de code live. Wordt de merge eerder gedaan, dan geven Overzicht, Boekingen en Nieuw boekjaar een fout tot de migratie is toegepast. De pull request en `docs/beheer.md` (Voorwaarden voor Carst, stap 2) noemen dit letterlijk. Agents passen geen migratie remote toe.
- Previews hebben geen D1-binding (R11). De preview toont dus 503 en de controle loopt via de testmodus.
- Geen echte gegevens: niets uit Carsts echte Excel (bedragen, omschrijvingen, IBAN) in de repo, tests, schermafdrukken of de brief. De fixture blijft verzonnen. Wordt de fixture aangepast, dan gebeurt dat via `scripts/maak-fixture.mjs` en wordt de JSON met de hand bijgewerkt.
- Alle bedragen in gehele centen (R12). Tekst in het scherm alleen via `textContent`. Rol `lezen` krijgt geen velden of knoppen.

## Ontwerprichting
*Nog te leveren door website-ontwerper (rol 1); de planner vult hier geen ontwerpkeuzes in.* Gevraagd:
- (a) Hoe bank en kas naast of onder elkaar staan in Saldi per maand (desktop-tabel en mobiele kaarten), en in de saldoregels per maand in Boekingen, met O33 (Controle zonder scrollen in beeld op 390 × 844) en O35 (lege maand ≤ 120 px op 390 px) nog steeds gehaald, of een voorstel om die grenzen bij te stellen (dat vraagt akkoord van Carst).
- (b) Hoe de kas eruitziet in een jaar zonder kasboekingen en met beginsaldo kas € 0,00 (verbergen, één regel of gewoon tonen). Het kassaldo moet wel ergens terug te vinden zijn.
- (c) Teksten: de regels van Controle (b) voor bank en kas, de regel en het label voor "andere kant", de melding in het wijzigscherm, de 422-melding bij de rubriek, de nieuwe kaszin in de importvoorvertoning, de kashulpregel op Export, labels en hulp van de twee beginsaldi in Nieuw boekjaar, en of "Alles klopt in <jaar>. Vergelijk het eindsaldo met je bankafschrift." "banksaldo" moet zeggen.
- (d) Wat de rubriekkeuze toont vóórdat Ontvangen/Uitgegeven gekozen is (bijv. uitgeschakeld met hulpregel, of alles gegroepeerd per kant), en hoe dat toegankelijk blijft (O21, O22).
- Ontwerpcriteria: nieuwe nummers vanaf **O58**. Daarnaast blijven O13, O14, O18, O21, O22, O33–O37, O45, O50 en O29 gelden.

## Bestanden
- `migrations/0003_kas.sql` (nieuw)
- `public/beheer/saldi-basis.js`, `src/beheer/saldi.js`
- `src/beheer/boekingen.js` (kanten, validatie), `src/beheer/boekingen-api.js` (rubrieken met kanten)
- `src/beheer/boekjaar.js`, `src/beheer/boekjaar-api.js`, `src/beheer/opslag.js` (kolom lezen en schrijven, import kas 0 of laten staan)
- `src/beheer/overzicht-api.js`, `src/beheer/export-api.js`, `src/beheer/import-api.js`
- `public/beheer/overzicht.js`, `public/beheer/boekingen.js`, `public/beheer/import.js`, `public/beheer/import-lezen.js`, `public/beheer/export.js`, `public/beheer/export-xlsx.js` (alleen als `RUBRIEK` uit de gedeelde tabel komt), `public/beheer/beheer.css`
- eventueel een nieuw gedeeld bestand voor `KANTEN` in `public/beheer/`
- `scripts/beheer-testopslag.mjs`, `scripts/serveer.mjs` (alleen als nodig), `scripts/schermafdrukken.py`
- `tests/beheer-saldi.test.js`, `tests/beheer-boekingen.test.js`, `tests/beheer-boekjaar.test.js`, `tests/beheer-import.test.js`, `tests/beheer-export.test.js`, `tests/beheer-worker.test.js`; `tests/e2e/beheer-overzicht.spec.js`, `beheer-boekingen.spec.js`, `beheer-boekjaar.spec.js`, `beheer-import.spec.js`, `beheer-export.spec.js`, `beheer-toegankelijkheid.spec.js`; basisschermen in `tests/e2e/basis/` waar de beheerschermen veranderen
- `CLAUDE.md`, `docs/beheer.md`, Verloop in `docs/wijzigingen/2026-11-07-beheer-administratie.md` (S3b-regel)

## Buiten scope
- Een totaal van bank + kas samen.
- Het beginsaldo (bank of kas) van een bestaand boekjaar wijzigen na het aanmaken.
- Het kassaldo als extra cel in de export. Het bestand blijft gelijk aan de echte Excel.
- Btw anders rekenen (kas telt niet mee voor I/J, wel voor M, zoals de Excel en V10).
- Een terugbetaling of creditnota boeken als negatieve uitgave, of een "ontvangst op een kostenrubriek" toestaan (zie Open vragen).
- Meer dan één rubriek per boeking, kassaldo-bewaking (negatieve kas), S8/S9.
- Formulier, `_redirects`, `wrangler.jsonc`, `.github/workflows/`.

## Open vragen
**Blokkerend vóór de pull request (niet vóór het bouwen):**
1. **Issuenummer** voor S3b (één story per brief). Bestaat er een issue, of maakt de hoofdsessie of Carst er een?

**Niet blokkerend (er staat een standaard in de brief; Carst kan die bijstellen):**

2. **Terugbetalingen:** hoe boekte Carien in de Excel een terugbetaling van een inkoop of kosten (bijv. een retour)? Met deze brief kan dat niet meer als ontvangst op 1400/4000–4800. De import weigert negatieve bedragen in D–G al. Alternatief als het nodig blijkt: zo'n ontvangst in de export als negatief bedrag in E en de kostenkolom zetten (Controle = 0). Dat is een eigen wijziging.
3. **Negatief beginsaldo kas:** standaard dezelfde regel als bij de bank (negatief mag). Kas kan in werkelijkheid niet negatief zijn. Wil Carst hier een weigering of een melding in de Controle?
4. **Live gegevens:** staat er op live al een boekjaar met kasboekingen? Na 0003 is daar het beginsaldo kas € 0,00 en verandert het getoonde banksaldo. Dat is goed als 2026 geen kas had (zoals de Excel), maar Carst bevestigt het liefst na de release in het Verloop.
5. **Vervangen bij import:** standaard blijft het beginsaldo kas staan. Zet Carst het liever op 0?
6. **Kassaldo in de export:** standaard alleen in het scherm (criterium 9). Als de accountant het in het bestand wil, kan het in een eigen cel buiten de vaste indeling (V16). Dat is dan een vervolg.

## Verloop
| Stap | Wie | Uitkomst |
|---|---|---|
| Plannen | website-planner | 30 dec.: brief gemaakt; Ontwerprichting nog te leveren (rol 1) |
| Ontwerprichting | website-ontwerper | |
| Bouwen | website-bouwer | |
| Controleren | website-controleur | |
| Ontwerpgate | website-ontwerper | |
| Migratie 0003 remote (vóór merge) | Carst | |
| Preview en validatierapport bekeken | Carst | |
| Live gezet (merge) | Carst | |

## Besluiten hoofdsessie (30 dec.) op de open vragen
- V1: geen issuenummer; de pull request krijgt geen `Closes #…`.
- V2–V6: de standaard uit deze brief geldt (terugbetaling op inkopen/kosten kan niet meer als ontvangst op een kostenrubriek; beginsaldo kas mag negatief; bestaande kasboekingen veranderen het getoonde banksaldo, wat in de pull request wordt genoemd; bij "Vervang alle boekingen" blijft het kassaldo staan; het kassaldo staat niet in het Excel-bestand, wel ter info op het scherm Export). Carst kan elk punt in de pull request nog omgooien.
