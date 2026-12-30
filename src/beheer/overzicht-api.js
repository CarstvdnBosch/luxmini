// Beheer: maandoverzicht met saldi en controle (brief 2026-11-07-beheer-administratie, S3, #46).
// Wordt aangeroepen vanuit behandelBeheer (api.js), dus ná de controle van inlog en rol (R5–R8); alleen lezen, dus ook voor
// rol lezen (de accountant ziet hetzelfde overzicht, O15).
//   GET /api/beheer/overzicht?jaar=<jaar>   { jaar, afgesloten, beginsaldo_cent, beginsaldo_kas_cent, overzicht, btw }
// S3b: beginsaldo_cent is het beginsaldo bank; het overzicht heeft per maand en voor het jaar de saldi van bank en kas apart.
// Het rekenwerk staat in saldi.js en btw.js (S4: btw per maand, kwartaal en jaar; gedeelde modules, ook voor S5 en S6); hier
// worden alleen de gegevens opgehaald.
// Zonder opslag: 503. Logs bevatten nooit bedragen of omschrijvingen (R13).
import { jaarOverzicht } from './saldi.js';
import { btwOverzicht } from './btw.js';

const jaarUit = (v) => (/^[0-9]{4}$/.test(String(v ?? '').trim()) ? Number(String(v).trim()) : null);

/**
 * Overzicht van een boekjaar uit de opslag, met het vorige jaar voor de controle van het beginsaldo.
 * boekingen: al opgehaalde boekingen van dit jaar (scheelt een tweede keer ophalen), of null.
 * Geeft null als het boekjaar niet bestaat.
 */
export async function laadOverzicht(opslag, jaar, boekingen = null) {
  const bj = await opslag.boekjaarGegevens(jaar);
  if (!bj) return null;
  const eigen = boekingen || await opslag.boekingen(jaar);
  const vj = await opslag.boekjaarGegevens(jaar - 1);
  const vorig = vj ? { jaar: vj.jaar, beginsaldo_cent: vj.beginsaldo_cent, beginsaldo_kas_cent: vj.beginsaldo_kas_cent, boekingen: await opslag.boekingen(vj.jaar) } : null;
  const overzicht = jaarOverzicht({ jaar, beginsaldo_cent: bj.beginsaldo_cent, beginsaldo_kas_cent: bj.beginsaldo_kas_cent, boekingen: eigen, vorig });
  return { boekjaar: bj, overzicht, btw: btwOverzicht(eigen) };
}

/** Handelt /api/beheer/overzicht af. Geeft null als de route hier niet hoort. */
export async function overzichtRoute(request, route, { opslag, json }) {
  if (route !== '/api/beheer/overzicht') return null;
  if (request.method !== 'GET') return json({ fout: 'Methode niet toegestaan' }, 405);
  if (!opslag) return json({ fout: 'Opslag nog niet ingesteld' }, 503);
  const jaar = jaarUit(new URL(request.url).searchParams.get('jaar'));
  if (!jaar) return json({ fout: 'Kies een boekjaar.' }, 400);
  const uit = await laadOverzicht(opslag, jaar);
  if (!uit) return json({ fout: 'Dit boekjaar bestaat niet.' }, 404);
  return json({ jaar, afgesloten: uit.boekjaar.afgesloten, beginsaldo_cent: uit.boekjaar.beginsaldo_cent, beginsaldo_kas_cent: uit.boekjaar.beginsaldo_kas_cent,
    overzicht: uit.overzicht, btw: uit.btw });
}
