# Beheer: focus blijft op de maandlink als Overzicht opnieuw laadt

- **Datum:** 2026-12-30
- **Aangevraagd door:** hoofdsessie (wankele test op `main` blokkeert pull requests)
- **Risico:** laag. Alleen het beheerscherm (`/beheer`), geen openbare pagina's. Geen zichtbare wijziging.

## Wat
De test `tests/e2e/beheer-overzicht.spec.js:59` ("iets klopt niet (schrijven, O38) … de link opent Boekingen op die maand (O37)") faalde in CI twee keer op [desktop] op regel 106: na terug naar Overzicht, focus op "Naar maart <jaar>" en Enter bestond de kop "Maart <jaar>" in `#paneel-boekingen` niet ("element(s) not found").

## Oorzaak
Een klik op de tab Overzicht zet `#overzicht` in het adres. `overzicht.js` haalt dan de gegevens opnieuw op en bouwt het scherm daarna helemaal opnieuw op (`scherm()`: `leeg(app)` en nieuwe elementen). Staat de focus in die tussentijd al op de link "Naar maart <jaar>" (met Tab, of in de test met `focus()`), dan verdwijnt die link uit de pagina en valt de focus op `body`. Enter doet dan niets: het adres blijft `#overzicht`, het paneel Boekingen blijft verborgen en de maandkop wordt niet gevonden. Onder belasting duurt het ophalen net lang genoeg om tussen focus en Enter te vallen. Dit is ook voor een gebruiker met het toetsenbord een echte fout: de focus raakt kwijt.

Nagebootst door de antwoorden van `/api/beheer/*` 250 ms te vertragen en 600 ms te wachten tussen focus en Enter: vóór de fix 3 van 3 keer `document.activeElement` = `<body>` en "element(s) not found"; na de fix 5 van 5 keer groen (focus op de link).

## Fix
`vervangInhoud(houder, inhoud)` in `public/beheer/boekingen.js` (gedeeld, naast `leeg`): had een element in het paneel de focus en is het na het opnieuw opbouwen verdwenen, dan krijgt hetzelfde element in de nieuwe inhoud de focus (zelfde `id`, of een link met hetzelfde adres en dezelfde tekst; `preventScroll`). `scherm()` in `overzicht.js` en `boekingen.js` gebruikt die functie. Daarna zet de route zoals eerder zelf de focus waar dat hoort (kop van het scherm, maandkop), dus dat gedrag verandert niet.

## Acceptatiecriteria
1. Na "terug naar Overzicht" blijft de focus op de maandlink staan, ook als het overzicht pas na het focussen opnieuw is opgebouwd; Enter opent Boekingen en de kop van die maand heeft binnen 1 s de focus.
2. De test en zijn grenzen zijn ongewijzigd (geen langere timeout, geen retries).
3. De spec 30× herhaald met 4 workers (`--repeat-each=30 --workers=4`, desktop): groen, waar hij vóór de fix soms faalde.
4. Alle beheer-specs en `npm test` blijven groen.

## Ontwerprichting
n.v.t. (alleen gedrag van de focus, niets zichtbaars).

## Bestanden
- public/beheer/boekingen.js
- public/beheer/overzicht.js

## Buiten scope
- `facturen.js`, `import.js` en `export.js` bouwen hun schermen zelf op; daar is dit probleem niet gezien.

## Open vragen
- Geen.

## Verloop
| Stap | Wie | Uitkomst |
|---|---|---|
| Plannen | website-bouwer (kleine technische fix, op verzoek van de hoofdsessie) | Oorzaak gevonden en nagebootst (zie Oorzaak). |
| Bouwen | website-bouwer | `vervangInhoud` in boekingen.js, gebruikt door `scherm()` in overzicht.js en boekingen.js. Spec regel 59 (schrijven, desktop) 30× met 4 workers: vóór 2 van 90 rood (3 rondes: 1, 0 en 1 rood; minstens één bevestigd op regel 106, "element(s) not found"); na 0 van 90 rood (3 rondes van 30 groen). Beheer-specs desktop/tablet/mobiel zonder axe-toetsen: 331 groen, 0 rood. `npm test`: 405 groen, 0 rood, 1 overgeslagen. Volledige `npm run check` lokaal niet mogelijk: geen echte axe (shim), geen WebKit en geen npm-registry; dat draait in CI. |
| Controleren | website-controleur | AKKOORD — oorzaak nagebootst (vóór de fix 4/4 focus op body, na de fix 4/4 op de link); spec :59 60/60 groen (30× met 4 workers); npm test 405/0; tests en grenzen niet versoepeld |
| Ontwerpgate | website-ontwerper | n.v.t. (niets zichtbaars) |
| Preview bekeken | [mens] | |
| Live gezet (merge) | [mens] | |
