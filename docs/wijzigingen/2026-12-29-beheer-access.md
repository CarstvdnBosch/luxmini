# Beheer: Cloudflare Access koppelen

Datum: 29 dec. 2026 · Wens: Carst (chat 16:14) · Risico: laag (alleen configuratie) · Branch: `wijziging/beheer-access`

## Wat
Carst heeft in Cloudflare Zero Trust (Free) het team `black-violet-6e2a` en de self-hosted applicatie "luxmini.nl" gemaakt voor `luxmini.nl/beheer`, `luxmini.nl/api/beheer`, `www.luxmini.nl/beheer` en `www.luxmini.nl/api/beheer`, met het beleid "Carien en Carst" (Allow, e-mail). Hij gaf de AUD-tag (`d2079931d1ad89fa41e7936ea83fbe695ec157297064675fea61233a9dbceb31`; geen geheim, hij staat in elk inlogtoken). Zet team-domein en AUD in `wrangler.jsonc` (docs/beheer.md, stap 3). Previews blijven leeg, dus daar geeft beheer altijd 403.

## Acceptatiecriteria
1. `wrangler.jsonc` `vars`: `BEHEER_ACCESS_TEAM` = `black-violet-6e2a.cloudflareaccess.com`, `BEHEER_ACCESS_AUD` = deze AUD; `previews.vars`: beide `""`.
2. `tests/wrangler.test.js` toetst ook: AUD 64 tekens hex; previews leeg. `npm test` groen.
3. `docs/beheer.md` stap 3 en de tabel bijgewerkt. `BEHEER_ROLLEN` blijft een secret dat alleen Carst in het dashboard zet; geen e-mailadressen in de repository.
4. Rooktest na live: `/beheer` en `/api/beheer/boekingen` zonder inlog geven de doorverwijzing naar `*.cloudflareaccess.com` of 403 (bestaande controle).

## Na merge (Carst)
- Open `https://luxmini.nl/beheer` in een privévenster: je krijgt de inlog van Access (code per mail). Na inloggen zie je "Administratie", als je adres in `BEHEER_ROLLEN` staat (anders 403).
- Zet in het Access-beleid en in `BEHEER_ROLLEN` dezelfde adressen.

## Verloop
| Stap | Wie | Uitkomst |
|---|---|---|
| Plannen | hoofdsessie | brief (alleen configuratie) |
| Bouwen | hoofdsessie | team en AUD ingevuld, test aangescherpt |
| Controleren | website-controleur | AKKOORD — team-domein en AUD juist in productie-vars, previews leeg, test strenger, npm test 249/249 groen, geen geheimen of e-mailadressen |
| Ontwerpgate | website-ontwerper | n.v.t. (niets zichtbaars) |
