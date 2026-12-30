# Privacy: klantgegevens in het beheer

Datum: 30 dec. 2026 · Wens/akkoord: Carst (chat 30 dec. 16:11 "Ja" op een voorsteltekst, 16:17 "Akkord" op de tekst) · Risico: laag (alleen tekst op privacy.html) · Branch: `wijziging/privacy-klantgegevens`

## Waarom
Sinds de facturen, boekingen, klanten en de Wix-import (briefs 2026-12-28-beheer-factuur, 2026-11-07-beheer-administratie, 2026-12-30-beheer-klanten) bewaart LUX mini klantgegevens in het beheer (D1, EU). De privacyverklaring noemde dat nog niet (LET OP 1 / V6 in 2026-12-30-beheer-klanten).

## Wat (tekst goedgekeurd door Carst, 30 dec.)
- "Hoe lang", tweede zin: "Gegevens die we voor de administratie moeten bewaren, zoals facturen, bewaren we zeven jaar, omdat de wet dat voorschrijft."
- Nieuw blok na "Hoe lang", kop "Klanten en facturen", twee alinea's met wat er bewaard wordt (naam, adres, e-mail, telefoon), waarvoor, waar (Cloudflare, binnen de EU), wie erbij kan (Carien en wie helpt met de administratie, zoals de boekhouder), en de bewaartermijn (facturen zeven jaar; overige klantgegevens tot de klant om verwijdering vraagt; mail naar info.LUXmini@gmail.com).
- Besluit Carst 30 dec.: bewaartermijn klant zonder factuur "tot de klant erom vraagt" (hoofdsessie wees op het AVG-uitgangspunt "niet langer dan nodig" en op opruimen in het klantenscherm).

## Acceptatiecriteria
1. Alleen `public/privacy.html` (tekst) en deze brief veranderen; letterlijk de goedgekeurde tekst.
2. Opbouw zoals de rest van de pagina (`h2` + `p`), mail-link zoals in "Jouw rechten".
3. CI groen (visuele afwijking op privacy is bedoeld: langere pagina).

## Verloop
| Stap | Wie | Uitkomst |
|---|---|---|
| Plannen | hoofdsessie | voorsteltekst, akkoord Carst 30 dec. 16:17 |
| Bouwen | hoofdsessie | tekst in privacy.html |
| Controleren | hoofdsessie | AKKOORD — tekst letterlijk zoals goedgekeurd; alleen privacy.html en de brief gewijzigd; npm test groen |
| Ontwerpgate | website-ontwerper | n.v.t. (alleen tekst in de bestaande opmaak) |
