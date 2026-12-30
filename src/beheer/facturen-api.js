// Beheer: routes voor facturen, klanten en instellingen (brief 2026-12-28-beheer-factuur).
// Wordt aangeroepen vanuit behandelBeheer (api.js), dus ná de controle van inlog, rol en Origin (criterium 16).
// Zonder opslag: 503 "Opslag nog niet ingesteld". Logs bevatten nooit gegevens (criterium 17). Geen mail (criterium 30).
import { berekenTotalen, geldigeDatum, plusDagen } from '../../public/beheer/reken.js';
import {
  controleerKlant, controleerInstellingen, controleerConcept, controleerDefinitief, controleerBetaling,
  instellingenCompleet, statusVan, kopieKlant, kopieBedrijf, printHtml, snelInvullen, esc, controleerCreditBedrag, paginaCss,
} from './factuur.js';

const MAX_BODY = 256 * 1024;
const MELDING = {
  definitief: 'Een definitieve factuur kan niet meer worden gewijzigd. Klopt er iets niet, maak dan een creditfactuur.',
  versie: 'Dit concept is intussen gewijzigd (misschien in een ander venster). Laad de factuur opnieuw en kijk je wijziging na.',
  velden: 'Niet opgeslagen. Kijk de gemarkeerde velden na.',
};
// Klanten (brief 2026-12-30-beheer-klanten, K1 criterium 4 en 6); dezelfde zinnen staan in het klantscherm
export const MELDING_KLANT = {
  versie: 'Deze klant is intussen gewijzigd. Je wijzigingen zijn niet opgeslagen.',
  concept: 'Deze klant staat op een concept. Haal eerst het concept weg; daarna kun je de klant verwijderen.',
  definitief: 'Deze klant staat op een definitieve factuur en blijft daarom bewaard (bewaarplicht 7 jaar).',
};

/** Vandaag in Nederland (JJJJ-MM-DD). */
export function vandaagNL(datum = new Date()) {
  try { return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(datum); } catch { return datum.toISOString().slice(0, 10); }
}

export async function leesBody(request) {
  const type = request.headers.get('Content-Type') || '';
  if (!/^application\/json\b/i.test(type)) return { fout: 'Verstuur de gegevens als JSON.' };
  const tekst = await request.text();
  if (tekst.length > MAX_BODY) return { fout: 'Te veel gegevens in één keer.' };
  try {
    const data = JSON.parse(tekst || '{}');
    return data && typeof data === 'object' && !Array.isArray(data) ? { data } : { fout: 'Ongeldige gegevens.' };
  } catch { return { fout: 'Ongeldige gegevens.' }; }
}

export const idUit = (deel) => (/^[0-9]{1,12}$/.test(deel || '') ? Number(deel) : null);
export const versieUit = (v) => (Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

/** Factuur met klant, bedrijf, totalen en status voor het scherm. */
/** De klant van een creditfactuur ligt vast: de vaste kopie van de oorspronkelijke factuur. */
async function klantVan(opslag, f) {
  if (f.status === 'definitief' && f.klant_kopie) return { ...f.klant_kopie, id: f.klant_id };
  if (f.soort === 'credit' && f.credit_bij_id) {
    const o = await opslag.factuur(f.credit_bij_id);
    if (o && o.klant_kopie) return { ...o.klant_kopie, id: o.klant_id, vast: true };
  }
  return f.klant_id ? opslag.klant(f.klant_id) : null;
}

async function volledig(opslag, f, vandaag) {
  const klant = await klantVan(opslag, f);
  const totalen = berekenTotalen(f.regels, f.al_betaald_cent);
  let credit_bij_datum = '';
  if (f.credit_bij_id) { const o = await opslag.factuur(f.credit_bij_id); credit_bij_datum = o ? o.uitgiftedatum : ''; }
  const { klant_kopie, bedrijf_kopie, ...rest } = f;
  return { ...rest, klant, bedrijf: f.status === 'definitief' ? bedrijf_kopie : null, totalen, weergave: statusVan(f, totalen.totaal, vandaag), credit_bij_datum };
}

/**
 * Handelt /api/beheer/{facturen,klanten,instellingen,snelinvullen}* af. Geeft null als de route hier niet hoort.
 */
export async function facturenRoute(request, route, { wie, opslag, json }) {
  const m = /^\/api\/beheer\/(facturen|klanten|instellingen|snelinvullen)(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(route);
  if (!m) return null;
  const [, soort, idDeel, actie] = m;
  const methode = request.method;
  const nietToegestaan = () => json({ fout: 'Methode niet toegestaan' }, 405);
  const nietGevonden = () => json({ fout: 'Niet gevonden' }, 404);
  if (!opslag) return json({ fout: 'Opslag nog niet ingesteld' }, 503);
  const vandaag = vandaagNL();

  // ---------- Snel invullen (formaten, thema's en maten uit src/formulier.js) ----------
  if (soort === 'snelinvullen') {
    if (idDeel) return nietGevonden();
    if (methode !== 'GET') return nietToegestaan();
    return json(snelInvullen());
  }

  // ---------- Instellingen ----------
  if (soort === 'instellingen') {
    if (idDeel) return nietGevonden();
    if (methode === 'GET') {
      const i = await opslag.instellingen();
      return json({ instellingen: i, compleet: instellingenCompleet(i), vandaag });
    }
    if (methode !== 'PUT' && methode !== 'PATCH') return nietToegestaan();
    const body = await leesBody(request);
    if (body.fout) return json({ fout: body.fout }, 400);
    const { instellingen, fouten } = controleerInstellingen(body.data);
    if (Object.keys(fouten).length) return json({ fout: MELDING.velden, velden: fouten }, 422);
    await opslag.bewaarInstellingen(instellingen, wie.email);
    const i = await opslag.instellingen();
    return json({ instellingen: i, compleet: instellingenCompleet(i) });
  }

  // ---------- Klanten ----------
  if (soort === 'klanten') {
    if (actie) return nietGevonden();
    if (!idDeel) {
      if (methode === 'GET') return json({ klanten: await opslag.klanten() });
      if (methode !== 'POST') return nietToegestaan();
      const body = await leesBody(request);
      if (body.fout) return json({ fout: body.fout }, 400);
      const { klant, fouten } = controleerKlant(body.data);
      if (Object.keys(fouten).length) return json({ fout: MELDING.velden, velden: fouten }, 422);
      const id = await opslag.nieuweKlant(klant, wie.email);
      return json({ klant: await opslag.klant(id) }, 201);
    }
    const id = idUit(idDeel);
    if (!id) return nietGevonden();
    if (methode === 'GET') {
      // K1 criterium 5 en 6: de facturen van de klant (definitief met de naam uit de vaste kopie) en of verwijderen mag
      const k = await opslag.klant(id);
      if (!k) return nietGevonden();
      const facturen = (await opslag.facturenVanKlant(id)).map((r) => ({ ...r, weergave: statusVan(r, r.totaal, vandaag) }));
      const verwijderen = !facturen.length ? 'mag' : facturen.some((f) => f.status === 'definitief') ? 'definitief' : 'concept';
      return json({ klant: k, facturen, verwijderen });
    }
    if (methode === 'PUT' || methode === 'PATCH') {
      const body = await leesBody(request);
      if (body.fout) return json({ fout: body.fout }, 400);
      // K1 criterium 4: de versie moet kloppen, anders 409 (zoals bij een concept)
      const oud = await opslag.klant(id);
      if (!oud) return nietGevonden();
      const versie = versieUit(body.data.versie);
      if (versie !== oud.versie) return json({ fout: MELDING_KLANT.versie }, 409);
      const { klant, fouten } = controleerKlant(body.data);
      if (Object.keys(fouten).length) return json({ fout: MELDING.velden, velden: fouten }, 422);
      const uit = await opslag.wijzigKlant(id, klant, versie, wie.email);
      if (uit === 'versie') return json({ fout: MELDING_KLANT.versie }, 409);
      if (uit !== 'ok') return nietGevonden();
      return json({ klant: await opslag.klant(id) });
    }
    if (methode === 'DELETE') {
      const uit = await opslag.verwijderKlant(id);
      if (uit === 'definitief') return json({ fout: MELDING_KLANT.definitief, reden: 'definitief' }, 409);
      if (uit === 'concept') return json({ fout: MELDING_KLANT.concept, reden: 'concept' }, 409);
      return uit === 'ok' ? json({ verwijderd: true }) : nietGevonden();
    }
    return nietToegestaan();
  }

  // ---------- Facturen ----------
  if (!idDeel) {
    if (methode === 'GET') {
      const rijen = await opslag.facturen();
      return json({ facturen: rijen.map((r) => ({ ...r, weergave: statusVan(r, r.totaal, vandaag) })), vandaag });
    }
    if (methode !== 'POST') return nietToegestaan();
    const body = await leesBody(request);
    if (body.fout) return json({ fout: body.fout }, 400);
    const { factuur, fouten } = controleerConcept(body.data);
    if (!fouten.klant && !(await opslag.klant(factuur.klant_id))) fouten.klant = 'Deze klant bestaat niet meer. Kies een andere klant.';
    if (Object.keys(fouten).length) return json({ fout: MELDING.velden, velden: fouten }, 422);
    const id = await opslag.nieuweFactuur({ ...factuur, soort: 'factuur' }, wie.email);
    return json({ factuur: await volledig(opslag, await opslag.factuur(id), vandaag) }, 201);
  }

  const id = idUit(idDeel);
  if (!id) return nietGevonden();
  const f = await opslag.factuur(id);
  if (!f) return nietGevonden();

  if (!actie) {
    if (methode === 'GET') {
      const i = await opslag.instellingen();
      return json({ factuur: await volledig(opslag, f, vandaag), instellingen_compleet: instellingenCompleet(i), betaaltermijn_dagen: i.betaaltermijn_dagen, vandaag });
    }
    if (methode === 'PUT' || methode === 'PATCH') {
      if (f.status === 'definitief') return json({ fout: MELDING.definitief }, 409);
      const body = await leesBody(request);
      if (body.fout) return json({ fout: body.fout }, 400);
      const versie = versieUit(body.data.versie);
      if (versie !== f.versie) return json({ fout: MELDING.versie }, 409);
      const { factuur, fouten } = controleerConcept(body.data, { soort: f.soort });
      if (f.soort === 'credit') {
        // klant ligt vast en het creditbedrag is per tarief nooit groter dan op de oorspronkelijke factuur
        if (factuur.klant_id !== f.klant_id) fouten.klant = 'De klant van een creditfactuur ligt vast: dezelfde klant als op de oorspronkelijke factuur.';
        const o = await opslag.factuur(f.credit_bij_id);
        if (o && !Object.keys(fouten).some((k) => k.startsWith('regels.'))) Object.assign(fouten, controleerCreditBedrag(factuur.regels, o));
      }
      if (!fouten.klant && !(await opslag.klant(factuur.klant_id))) fouten.klant = 'Deze klant bestaat niet meer. Kies een andere klant.';
      if (Object.keys(fouten).length) return json({ fout: MELDING.velden, velden: fouten }, 422);
      const uit = await opslag.wijzigFactuur(id, factuur, versie, wie.email);
      if (uit === 'definitief') return json({ fout: MELDING.definitief }, 409);
      if (uit === 'versie') return json({ fout: MELDING.versie }, 409);
      if (uit !== 'ok') return nietGevonden();
      return json({ factuur: await volledig(opslag, await opslag.factuur(id), vandaag) });
    }
    if (methode === 'DELETE') {
      if (f.status === 'definitief') return json({ fout: 'Een definitieve factuur wordt nooit weggehaald (bewaarplicht 7 jaar). Maak een creditfactuur als er iets niet klopt.' }, 409);
      const uit = await opslag.verwijderFactuur(id);
      if (uit === 'definitief') return json({ fout: MELDING.definitief }, 409);
      return uit === 'ok' ? json({ verwijderd: true }) : nietGevonden();
    }
    return nietToegestaan();
  }

  if (actie === 'definitief') {
    if (methode !== 'POST') return nietToegestaan();
    if (f.status === 'definitief') return json({ fout: `Deze factuur is al definitief (${f.nummer}). Hij krijgt geen nieuw nummer.` }, 409);
    const body = await leesBody(request);
    if (body.fout) return json({ fout: body.fout }, 400);
    if (versieUit(body.data.versie) !== f.versie) return json({ fout: MELDING.versie }, 409);
    const klant = await klantVan(opslag, f);
    const instellingen = await opslag.instellingen();
    const { fouten, instellingenOntbreken } = controleerDefinitief(f, klant, instellingen);
    if (f.soort === 'credit') {
      const o = await opslag.factuur(f.credit_bij_id);
      if (!o) fouten.totaal = 'De oorspronkelijke factuur is niet gevonden.';
      else Object.assign(fouten, controleerCreditBedrag(f.regels, o));
    }
    if (Object.keys(fouten).length) {
      return json({ fout: instellingenOntbreken ? fouten.instellingen : 'Nog niet definitief. Kijk de gemarkeerde velden na.', velden: fouten, instellingen_ontbreken: instellingenOntbreken }, 422);
    }
    const uit = await opslag.maakDefinitief(id, f.versie, { jaar: Number(f.uitgiftedatum.slice(0, 4)), klant_kopie: kopieKlant(klant), bedrijf_kopie: kopieBedrijf(instellingen) }, wie.email);
    if (uit.uitkomst === 'definitief') return json({ fout: 'Deze factuur is al definitief. Hij krijgt geen nieuw nummer.' }, 409);
    if (uit.uitkomst === 'versie') return json({ fout: MELDING.versie }, 409);
    if (uit.uitkomst !== 'ok') return nietGevonden();
    return json({ nummer: uit.nummer, factuur: await volledig(opslag, await opslag.factuur(id), vandaag) });
  }

  if (actie === 'betaling') {
    if (methode !== 'PATCH' && methode !== 'POST' && methode !== 'PUT') return nietToegestaan();
    if (f.status !== 'definitief' || f.soort !== 'factuur') return json({ fout: 'Een betaling leg je vast op een definitieve factuur.' }, 409);
    const body = await leesBody(request);
    if (body.fout) return json({ fout: body.fout }, 400);
    if (versieUit(body.data.versie) !== f.versie) return json({ fout: 'Deze factuur is intussen gewijzigd. Laad hem opnieuw.' }, 409);
    const totaal = berekenTotalen(f.regels).totaal;
    const { betaling, fouten } = controleerBetaling(body.data, totaal);
    if (Object.keys(fouten).length) return json({ fout: MELDING.velden, velden: fouten }, 422);
    const uit = await opslag.legBetalingVast(id, betaling, f.versie, wie.email);
    if (uit === 'versie') return json({ fout: 'Deze factuur is intussen gewijzigd. Laad hem opnieuw.' }, 409);
    if (uit !== 'ok') return json({ fout: 'Een betaling leg je vast op een definitieve factuur.' }, 409);
    return json({ factuur: await volledig(opslag, await opslag.factuur(id), vandaag) });
  }

  if (actie === 'credit') {
    if (methode !== 'POST') return nietToegestaan();
    if (f.status !== 'definitief' || f.soort !== 'factuur') return json({ fout: 'Een creditfactuur maak je bij een definitieve factuur.' }, 409);
    if (f.credit_id) return json({ fout: 'Bij deze factuur is al een creditfactuur gemaakt.', credit_id: f.credit_id }, 409);
    const id2 = await opslag.nieuweFactuur({
      soort: 'credit', credit_bij_id: f.id, credit_bij_nummer: f.nummer, klant_id: f.klant_id, titel: f.titel,
      uitgiftedatum: vandaag, vervaldatum: '', leverdatum: '', opmerkingen: '', reden_nul: f.reden_nul, betaallink: '', al_betaald_cent: 0,
      regels: f.regels.map((r) => ({ ...r, prijs_cent: -r.prijs_cent })),
    }, wie.email);
    return json({ factuur: await volledig(opslag, await opslag.factuur(id2), vandaag) }, 201);
  }

  return nietGevonden();
}

const foutPagina = (titel, tekst) => `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${esc(titel)} · LUX mini</title><link rel="stylesheet" href="/beheer/factuur.css"></head><body><main class="blad fout" id="blad"><h1>${esc(titel)}</h1><p>${esc(tekst)}</p><p><a class="terug" href="/beheer#facturen">← Facturen</a></p></main></body></html>`;

/** GET /beheer/print/<id>: de printweergave (A4); /beheer/print/<id>/pagina.css: de paginavoet. Geeft { status, html, type }. */
export async function printRoute(pad, { opslag }) {
  const css = /^\/beheer\/print\/([0-9]{1,12})\/pagina\.css$/.exec(pad);
  if (css) {
    if (!opslag) return { status: 503, html: '/* Opslag nog niet ingesteld */', type: 'text/css; charset=utf-8' };
    const fc = await opslag.factuur(Number(css[1]));
    return fc ? { status: 200, html: paginaCss(fc), type: 'text/css; charset=utf-8' } : { status: 404, html: '/* niet gevonden */', type: 'text/css; charset=utf-8' };
  }
  const m = /^\/beheer\/print\/([0-9]{1,12})\/?$/.exec(pad);
  if (!opslag) return { status: 503, html: foutPagina('Opslag nog niet ingesteld', 'De facturen zijn nog niet beschikbaar: de opslag is nog niet ingesteld.') };
  if (!m) return { status: 404, html: foutPagina('Niet gevonden', 'Deze factuur bestaat niet.') };
  const f = await opslag.factuur(Number(m[1]));
  if (!f) return { status: 404, html: foutPagina('Niet gevonden', 'Deze factuur bestaat niet.') };
  const definitief = f.status === 'definitief';
  const klant = await klantVan(opslag, f);
  const bedrijf = definitief ? f.bedrijf_kopie : await opslag.instellingen();
  if (f.credit_bij_id) { const o = await opslag.factuur(f.credit_bij_id); f.credit_bij_datum = o ? o.uitgiftedatum : ''; }
  if (!definitief && !f.vervaldatum && f.soort !== 'credit' && geldigeDatum(f.uitgiftedatum)) f.vervaldatum = plusDagen(f.uitgiftedatum, bedrijf.betaaltermijn_dagen || 30);
  return { status: 200, html: printHtml(f, klant, bedrijf) };
}
