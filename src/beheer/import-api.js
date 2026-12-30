// Beheer: route voor de import van een boekjaar uit de Excel (brief 2026-11-07-beheer-administratie, S5, #48).
// Ronde 2: de Worker leest geen xlsx meer (te veel CPU voor het gratis plan). De browser leest het bestand en toont de
// voorvertoning (public/beheer/import-lezen.js); bij bevestigen stuurt hij alleen de gelezen boekingen als JSON:
//   POST /api/beheer/import   { jaar, iban, beginsaldo_cent, boekingen: [...], verwacht, akkoord? }
// De Worker vertrouwt dat niet: hij controleert elke boeking met de validatie van S2 (src/beheer/boekingen.js, met importeren:
// meerdere rubrieken en een verdeling die niet optelt mogen), de grenzen (≤ 5000 boekingen, body ≤ 2 MB) en het boekjaar, en
// slaat alles of niets op in één D1-batch (importeerBoekjaar in opslag.js). "verwacht" is de toestand die de voorvertoning liet
// zien ("nieuw", "leeg" of "vervang-<aantal>"), zodat er nooit iets anders vervangen wordt dan Carien zag.
// Wordt aangeroepen vanuit behandelBeheer (api.js), dus ná de controle van inlog, rol en Origin (R5–R8): rol lezen 403.
// Niets van de inhoud komt in de logs (R13).
import { controleerBoeking } from './boekingen.js';
import { jaarUit } from './boekjaar.js';
import { schoonIban } from './factuur.js';
import { MAX_BEDRAG } from './boekingen.js';
import { bedragVeld } from '../../public/beheer/reken.js';

export const MAX_BODY = 2 * 1024 * 1024; // 2 MB
export const MAX_BOEKINGEN = 5000;

export const MELDING_IMPORT = {
  mislukt: 'Het importeren is niet gelukt. Er is niets opgeslagen; probeer het opnieuw.',
  gewijzigd: 'De administratie is intussen gewijzigd (misschien in een ander venster). Er is niets opgeslagen. Kies het bestand opnieuw en bekijk de voorvertoning.',
  afgesloten: (jaar) => `Boekjaar ${jaar} is afgesloten. Heropen het eerst onder Overzicht als je het wilt vervangen.`,
  vinkje: 'Zet eerst het vinkje als je toch wilt importeren.',
  ongeldig: 'De gegevens uit het bestand kloppen niet. Er is niets opgeslagen; kies het bestand opnieuw.',
  teGroot: 'Te veel gegevens in één keer. Er is niets opgeslagen.',
};

/** JSON-body van hooguit max bytes (standaard MAX_BODY; ook gebruikt door de klantenimport, K2). */
export async function leesJson(request, max = MAX_BODY) {
  if (!/^application\/json\b/i.test(request.headers.get('Content-Type') || '')) return { status: 415, fout: MELDING_IMPORT.ongeldig };
  const lengte = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(lengte) && lengte > max) return { status: 413, fout: MELDING_IMPORT.teGroot };
  if (!request.body) return { status: 400, fout: MELDING_IMPORT.ongeldig };
  const lezer = request.body.getReader();
  const delen = [];
  let n = 0;
  for (;;) {
    const { done, value } = await lezer.read();
    if (done) break;
    n += value.length;
    if (n > max) { try { await lezer.cancel(); } catch { /* al gestopt */ } return { status: 413, fout: MELDING_IMPORT.teGroot }; }
    delen.push(value);
  }
  const bytes = new Uint8Array(n);
  let p = 0;
  for (const d of delen) { bytes.set(d, p); p += d.length; }
  try {
    const data = JSON.parse(new TextDecoder().decode(bytes));
    return data && typeof data === 'object' && !Array.isArray(data) ? { data } : { status: 400, fout: MELDING_IMPORT.ongeldig };
  } catch { return { status: 400, fout: MELDING_IMPORT.ongeldig }; }
}

/** Wat er met het boekjaar gebeurt: nieuw, leeg, vervangen of afgesloten (Ontwerprichting S5 punt 3). */
async function toestand(opslag, jaar) {
  const bj = await opslag.boekjaarGegevens(jaar);
  if (!bj) return { soort: 'nieuw', verwacht: 'nieuw', aantal_nu: 0 };
  const aantal = (await opslag.boekingen(jaar)).length;
  if (bj.afgesloten) return { soort: 'afgesloten', verwacht: null, aantal_nu: aantal };
  return aantal ? { soort: 'vervang', verwacht: `vervang-${aantal}`, aantal_nu: aantal } : { soort: 'leeg', verwacht: 'leeg', aantal_nu: 0 };
}

/** Controleert de JSON van de browser. Geeft { import, fout } (fout = de eerste fout, zonder gegevens). */
export function controleerImport(data, rubrieken) {
  const jaar = jaarUit(data.jaar);
  if (!jaar) return { fout: 'jaar' };
  const iban = schoonIban(typeof data.iban === 'string' ? data.iban : '');
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{8,30}$/.test(iban)) return { fout: 'iban' };
  const begin = data.beginsaldo_cent;
  if (!Number.isSafeInteger(begin) || Math.abs(begin) > MAX_BEDRAG) return { fout: 'beginsaldo' };
  if (!Array.isArray(data.boekingen)) return { fout: 'boekingen' };
  if (data.boekingen.length > MAX_BOEKINGEN) return { fout: 'te-veel' };
  const boekingen = [];
  for (let i = 0; i < data.boekingen.length; i++) {
    const x = data.boekingen[i];
    if (!x || typeof x !== 'object' || !Number.isSafeInteger(x.bedrag_cent) || !Array.isArray(x.verdeling)) return { fout: `boeking ${i + 1}` };
    const { boeking, fouten } = controleerBoeking({
      richting: x.richting, bedrag: x.bedrag_cent > 0 ? bedragVeld(x.bedrag_cent) : '0', datum: x.datum, omschrijving: x.omschrijving,
      dagafschrift_nr: x.dagafschrift_nr == null ? '' : x.dagafschrift_nr, rekening: x.rekening, btw_code: x.btw_code, verdeling: x.verdeling,
    }, { jaar, rubrieken, importeren: true });
    if (Object.keys(fouten).length) return { fout: `boeking ${i + 1}: ${Object.keys(fouten).join(', ')}` };
    boekingen.push(boeking);
  }
  return { import: { jaar, iban, beginsaldo_cent: begin, boekingen } };
}
const telOp = (b) => b.verdeling.length > 0 && b.verdeling.reduce((s, v) => s + v.bedrag_cent, 0) === b.bedrag_cent;

/** Handelt /api/beheer/import af. Geeft null als de route hier niet hoort. */
export async function importRoute(request, route, { wie, opslag, json }) {
  if (route !== '/api/beheer/import') return null;
  if (request.method !== 'POST') return json({ fout: 'Methode niet toegestaan' }, 405);
  if (!opslag) return json({ fout: 'Opslag nog niet ingesteld' }, 503);

  const body = await leesJson(request);
  if (body.fout) return json({ fout: body.fout }, body.status);
  const rubrieken = (await opslag.rubrieken()).map((r) => r.code);
  const uit = controleerImport(body.data, rubrieken);
  if (uit.fout) return json({ fout: MELDING_IMPORT.ongeldig, veld: uit.fout }, 422);
  const imp = uit.import;

  const t = await toestand(opslag, imp.jaar);
  if (t.soort === 'afgesloten') return json({ fout: MELDING_IMPORT.afgesloten(imp.jaar) }, 403);
  if (body.data.verwacht !== t.verwacht) return json({ fout: MELDING_IMPORT.gewijzigd }, 409);
  // een verdeling die niet optelt mag alleen met het vinkje (O46); de rest van "Wijkt af" ziet alleen de browser (C10)
  if (body.data.akkoord !== true && !imp.boekingen.every(telOp)) return json({ fout: MELDING_IMPORT.vinkje, velden: { akkoord: MELDING_IMPORT.vinkje } }, 422);
  const gelukt = await opslag.importeerBoekjaar({
    ...imp, verwacht: t.soort === 'nieuw' ? { bestaat: false } : { bestaat: true, aantal: t.aantal_nu },
  }, wie.email);
  if (gelukt !== 'ok') return json({ fout: MELDING_IMPORT.gewijzigd }, 409);
  return json({ jaar: imp.jaar, aantal: imp.boekingen.length, vervangen: t.aantal_nu }, 201);
}
