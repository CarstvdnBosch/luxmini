// Beheer: contacten importeren uit de Wix-CSV (brief 2026-12-30-beheer-klanten, K2).
// De browser leest het bestand zelf (public/beheer/klanten-import-lezen.js); de Worker krijgt nooit de CSV, alleen de gekozen,
// opgeschoonde klanten als JSON:
//   POST /api/beheer/klanten/import         { klanten: [{ naam, email, telefoon, straat, … }] }   (alleen rol schrijven)
//   GET  /api/beheer/klanten/eigen-adressen  { adressen: [...] }                                    (alleen rol schrijven)
// De Worker vertrouwt de browser niet: elke klant gaat door controleerKlant (src/beheer/factuur.js), met grenzen (≤ 500 klanten,
// body ≤ 1 MB). Eén fout = 422 met de fout per contact (index en veld) en er wordt niets opgeslagen; anders alles in één D1-batch
// met NOT EXISTS op het e-mailadres (importeerKlanten in opslag.js). Deze routes worden vóór /klanten/<id> herkend (api.js).
// "Eigen adressen" (V5): het mailadres van LUX mini (ONTVANGER uit wrangler.jsonc), het e-mailadres uit Instellingen en de
// adressen uit het secret BEHEER_ROLLEN; src/worker.js geeft ze mee, zodat er geen adres in deze code staat. Wordt aangeroepen vanuit behandelBeheer, dus ná inlog, rol en Origin.
// Niets van de inhoud komt in de logs.
import { controleerKlant } from './factuur.js';
import { leesJson } from './import-api.js';

export const MAX_KLANTEN_IMPORT = 500;
export const MAX_BODY_KLANTEN = 1024 * 1024; // 1 MB

export const MELDING_KLANTEN_IMPORT = {
  fouten: (n) => `Er is niets opgeslagen. Bij ${n} ${n === 1 ? 'contact' : 'contacten'} klopt iets niet.`,
  geen: 'Kies minstens één contact.',
  teVeel: `Hooguit ${MAX_KLANTEN_IMPORT} contacten in één keer. Er is niets opgeslagen.`,
  ongeldig: 'De gegevens uit het bestand kloppen niet. Er is niets opgeslagen; kies het bestand opnieuw.',
};

/** Controleert de JSON van de browser. Geeft { klanten } of { status, fout, contacten? }. */
export function controleerKlantenImport(data) {
  const lijst = data && data.klanten;
  if (!Array.isArray(lijst)) return { status: 422, fout: MELDING_KLANTEN_IMPORT.ongeldig };
  if (!lijst.length) return { status: 422, fout: MELDING_KLANTEN_IMPORT.geen };
  if (lijst.length > MAX_KLANTEN_IMPORT) return { status: 422, fout: MELDING_KLANTEN_IMPORT.teVeel };
  const klanten = [];
  const contacten = [];
  lijst.forEach((x, index) => {
    if (!x || typeof x !== 'object' || Array.isArray(x)) { contacten.push({ index, velden: { naam: MELDING_KLANTEN_IMPORT.ongeldig } }); return; }
    const { klant, fouten } = controleerKlant(x);
    if (Object.keys(fouten).length) contacten.push({ index, velden: fouten });
    else klanten.push(klant);
  });
  if (contacten.length) return { status: 422, fout: MELDING_KLANTEN_IMPORT.fouten(contacten.length), contacten };
  return { klanten };
}

/** Eigen adressen in kleine letters, zonder dubbelen. */
export function eigenAdressenLijst(meegegeven = [], instellingenEmail = '') {
  const set = new Set([...(Array.isArray(meegegeven) ? meegegeven : []), instellingenEmail]
    .map((e) => (typeof e === 'string' ? e.trim().toLowerCase() : '')).filter((e) => e.includes('@')));
  return [...set];
}

/** Handelt /api/beheer/klanten/import en /api/beheer/klanten/eigen-adressen af. Geeft null als de route hier niet hoort. */
export async function klantenImportRoute(request, route, { wie, opslag, json, eigenAdressen }) {
  if (route !== '/api/beheer/klanten/import' && route !== '/api/beheer/klanten/eigen-adressen') return null;
  // alleen voor wie mag importeren (lezen krijgt ook de eigen adressen niet)
  if (wie.rol !== 'schrijven') return json({ fout: 'Geen toegang' }, 403);

  if (route === '/api/beheer/klanten/eigen-adressen') {
    if (request.method !== 'GET') return json({ fout: 'Methode niet toegestaan' }, 405);
    if (!opslag) return json({ fout: 'Opslag nog niet ingesteld' }, 503);
    const i = await opslag.instellingen();
    let meegegeven = [];
    try { meegegeven = typeof eigenAdressen === 'function' ? (await eigenAdressen()) || [] : []; } catch { meegegeven = []; }
    return json({ adressen: eigenAdressenLijst(meegegeven, i && i.email) });
  }

  if (request.method !== 'POST') return json({ fout: 'Methode niet toegestaan' }, 405);
  if (!opslag) return json({ fout: 'Opslag nog niet ingesteld' }, 503);
  const body = await leesJson(request, MAX_BODY_KLANTEN);
  if (body.fout) return json({ fout: body.fout }, body.status);
  const uit = controleerKlantenImport(body.data);
  if (uit.fout) return json({ fout: uit.fout, ...(uit.contacten ? { contacten: uit.contacten } : {}) }, uit.status);
  const { aangemaakt, overgeslagen } = await opslag.importeerKlanten(uit.klanten, wie.email);
  return json({ aangemaakt, overgeslagen }, 201);
}
