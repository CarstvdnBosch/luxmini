// Beheer: gegevens voor de export naar Excel (brief 2026-11-07-beheer-administratie, S6, #49).
//   GET /api/beheer/export?jaar=<jaar>   { jaar, afgesloten, iban, beginsaldo_cent, beginsaldo_kas_cent, boekingen: [...] }
// S3b: beginsaldo_cent is de bank (C8 van januari); beginsaldo_kas_cent komt niet in het bestand, alleen in de hulpregel op het
// scherm Export (het eindsaldo kas van de gekozen periode).
// De Worker bouwt het Excel-bestand zelf niet op: gemeten kost dat in Node al ca. 5–18 ms CPU bij 104 boekingen en 100–190 ms bij
// 5000 (gratis plan: 10 ms per verzoek; zie het Verloop van S6). Het beheerscherm maakt het bestand daarom in de browser met
// public/beheer/export-xlsx.js (dezelfde rekenmodules als de Worker: btw-basis.js en saldi-basis.js); deze route levert alleen
// de boekingen van het boekjaar, zonder iets te rekenen.
// Alleen lezen, dus ook voor rol lezen (de accountant, O15) en voor een afgesloten boekjaar (O16). Wordt aangeroepen vanuit
// behandelBeheer (api.js), dus ná de controle van inlog en rol (R5–R8); het antwoord krijgt daar Cache-Control: no-store.
// Zonder opslag: 503. Niets van de inhoud komt in de logs (R13).

const jaarUit = (v) => (/^[0-9]{4}$/.test(String(v ?? '').trim()) ? Number(String(v).trim()) : null);

/** Alleen de velden die de werkmap nodig heeft (geen versie, geen tijdstempels of wie iets invoerde). */
const voorExport = (b) => ({
  id: b.id, datum: b.datum, omschrijving: b.omschrijving, dagafschrift_nr: b.dagafschrift_nr ?? null, rekening: b.rekening,
  richting: b.richting, bedrag_cent: b.bedrag_cent, btw_code: b.btw_code,
  verdeling: (b.verdeling || []).map((d) => ({ rubriekcode: d.rubriekcode, bedrag_cent: d.bedrag_cent })),
});

/** Handelt /api/beheer/export af. Geeft null als de route hier niet hoort. */
export async function exportRoute(request, route, { opslag, json }) {
  if (route !== '/api/beheer/export') return null;
  if (request.method !== 'GET') return json({ fout: 'Methode niet toegestaan' }, 405);
  if (!opslag) return json({ fout: 'Opslag nog niet ingesteld' }, 503);
  const jaar = jaarUit(new URL(request.url).searchParams.get('jaar'));
  if (!jaar) return json({ fout: 'Kies een boekjaar.' }, 400);
  const bj = await opslag.boekjaarGegevens(jaar);
  if (!bj) return json({ fout: 'Dit boekjaar bestaat niet.' }, 404);
  const boekingen = await opslag.boekingen(jaar);
  return json({ jaar, afgesloten: bj.afgesloten, iban: bj.iban, beginsaldo_cent: bj.beginsaldo_cent, beginsaldo_kas_cent: bj.beginsaldo_kas_cent,
    boekingen: boekingen.map(voorExport) });
}
