// Beheer: routes voor de import van een boekjaar uit de Excel (brief 2026-11-07-beheer-administratie, S5, #48).
// Wordt aangeroepen vanuit behandelBeheer (api.js), dus ná de controle van inlog, rol en Origin (R5–R8): beide routes zijn POST,
// dus rol lezen krijgt altijd 403 en een vreemde Origin ook.
//   POST /api/beheer/import/voorvertoning                       body = de xlsx (bytes): wat er gevonden is en wat er gaat gebeuren
//   POST /api/beheer/import?verwacht=<…>[&akkoord=ja]           body = hetzelfde bestand nog eens: opslaan, alles of niets
// Het scherm houdt het gekozen bestand in het geheugen van de browser en stuurt het bij het bevestigen opnieuw (niet opnieuw
// kiezen, O46). De Worker leest en controleert het dan opnieuw; "verwacht" is de toestand die de voorvertoning liet zien
// ("nieuw", "leeg" of "vervang-<aantal>"), zodat er nooit iets anders vervangen wordt dan Carien zag.
// Het bestand wordt niet bewaard (niet in D1, niet in R2, niet in logs; criterium 6). Max. 5 MB; alleen een zip (xlsx).
import { leesImport, MAX_BESTAND, MELDING_BESTAND } from './import.js';
import { heeftZipHandtekening } from './zip.js';

export const MELDING_IMPORT = {
  mislukt: 'Het importeren is niet gelukt. Er is niets opgeslagen; probeer het opnieuw.',
  gewijzigd: 'De administratie is intussen gewijzigd (misschien in een ander venster). Er is niets opgeslagen. Kies het bestand opnieuw en bekijk de voorvertoning.',
  indeling: 'Dit bestand heeft een andere indeling. Er is niets opgeslagen.',
  afgesloten: (jaar) => `Boekjaar ${jaar} is afgesloten. Heropen het eerst onder Overzicht als je het wilt vervangen.`,
  vinkje: 'Zet eerst het vinkje als je toch wilt importeren.',
};

/** Leest de body als bytes, nooit meer dan MAX_BESTAND (+1 om "te groot" te herkennen). */
async function leesBestand(request) {
  const lengte = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(lengte) && lengte > MAX_BESTAND) return { status: 413, fout: MELDING_BESTAND.teGroot };
  if (!request.body) return { status: 422, fout: MELDING_BESTAND.geen };
  const lezer = request.body.getReader();
  const delen = [];
  let n = 0;
  for (;;) {
    const { done, value } = await lezer.read();
    if (done) break;
    n += value.length;
    if (n > MAX_BESTAND) { try { await lezer.cancel(); } catch { /* al gestopt */ } return { status: 413, fout: MELDING_BESTAND.teGroot }; }
    delen.push(value);
  }
  if (!n) return { status: 422, fout: MELDING_BESTAND.geen };
  const bytes = new Uint8Array(n);
  let p = 0;
  for (const d of delen) { bytes.set(d, p); p += d.length; }
  if (!heeftZipHandtekening(bytes)) return { status: 422, fout: MELDING_BESTAND.geenXlsx };
  return { bytes };
}

/** Wat er met het boekjaar gebeurt: nieuw, leeg, vervangen of afgesloten (Ontwerprichting S5 punt 3). */
async function toestand(opslag, jaar) {
  const bj = await opslag.boekjaarGegevens(jaar);
  if (!bj) return { soort: 'nieuw', verwacht: 'nieuw', aantal_nu: 0 };
  const aantal = (await opslag.boekingen(jaar)).length;
  const basis = { aantal_nu: aantal, beginsaldo_nu_cent: bj.beginsaldo_cent, iban_nu: bj.iban || '' };
  if (bj.afgesloten) return { soort: 'afgesloten', verwacht: null, ...basis };
  return aantal ? { soort: 'vervang', verwacht: `vervang-${aantal}`, ...basis } : { soort: 'leeg', verwacht: 'leeg', ...basis };
}

/** Handelt /api/beheer/import* af. Geeft null als de route hier niet hoort. */
export async function importRoute(request, route, { wie, opslag, json }) {
  if (route !== '/api/beheer/import' && route !== '/api/beheer/import/voorvertoning') return null;
  if (request.method !== 'POST') return json({ fout: 'Methode niet toegestaan' }, 405);
  if (!opslag) return json({ fout: 'Opslag nog niet ingesteld' }, 503);

  const bestand = await leesBestand(request);
  if (bestand.fout) return json({ fout: bestand.fout, velden: { bestand: bestand.fout } }, bestand.status);
  const uit = await leesImport(bestand.bytes);
  if (uit.soort === 'bestand') return json({ fout: uit.fout, velden: { bestand: uit.fout } }, 422);

  // ---------- Voorvertoning (O45, O47): niets opgeslagen ----------
  if (route === '/api/beheer/import/voorvertoning') {
    if (uit.soort === 'indeling') return json({ soort: 'indeling', indeling: uit.indeling });
    const t = await toestand(opslag, uit.jaar);
    return json({
      soort: 'voorvertoning', jaar: uit.jaar, iban: uit.iban, beginsaldo_cent: uit.beginsaldo_cent,
      aantal: uit.aantal, overgeslagen: uit.overgeslagen, klopt: uit.klopt, maanden: uit.maanden, boekjaar: t,
    });
  }

  // ---------- Opslaan (criterium 4): alles of niets, in één D1-batch ----------
  if (uit.soort === 'indeling') return json({ fout: MELDING_IMPORT.indeling, indeling: uit.indeling }, 422);
  const zoek = new URL(request.url).searchParams;
  const t = await toestand(opslag, uit.jaar);
  if (t.soort === 'afgesloten') return json({ fout: MELDING_IMPORT.afgesloten(uit.jaar) }, 403);
  if (zoek.get('verwacht') !== t.verwacht) return json({ fout: MELDING_IMPORT.gewijzigd }, 409);
  if (!uit.klopt && zoek.get('akkoord') !== 'ja') return json({ fout: MELDING_IMPORT.vinkje, velden: { akkoord: MELDING_IMPORT.vinkje } }, 422);
  const gelukt = await opslag.importeerBoekjaar({
    jaar: uit.jaar, iban: uit.iban, beginsaldo_cent: uit.beginsaldo_cent, boekingen: uit.boekingen,
    verwacht: t.soort === 'nieuw' ? { bestaat: false } : { bestaat: true, aantal: t.aantal_nu },
  }, wie.email);
  if (gelukt !== 'ok') return json({ fout: MELDING_IMPORT.gewijzigd }, 409);
  return json({ jaar: uit.jaar, aantal: uit.aantal, overgeslagen: uit.overgeslagen, vervangen: t.aantal_nu }, 201);
}
