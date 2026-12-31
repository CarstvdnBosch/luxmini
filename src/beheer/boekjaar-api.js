// Beheer: routes voor boekjaren (brief 2026-11-07-beheer-administratie, S2 en S7).
// Wordt aangeroepen vanuit behandelBeheer (api.js), dus ná de controle van inlog, rol en Origin (R5–R8): rol lezen krijgt
// op elke POST al 403 (ook afsluiten en heropenen; V5: de accountant niet).
//   GET  /api/beheer/boekjaren                       alle boekjaren (nieuwste eerst): [{ jaar, afgesloten }]
//   GET  /api/beheer/boekjaren/voorstel              wat "Nieuw boekjaar" vooraf invult (O20, O29)
//   GET  /api/beheer/boekjaren/<jaar>                één boekjaar met aantal boekingen en de eindsaldi december (bank en kas)
//   POST /api/beheer/boekjaren                       nieuw boekjaar { jaar, beginsaldo, beginsaldo_kas, iban }; sluit het vorige jaar af
//   POST /api/beheer/boekjaren/<jaar>/afsluiten      afsluiten (daarna geen wijzigingen meer: 403 op boekingen)
//   POST /api/beheer/boekjaren/<jaar>/heropenen      heropenen
// Bestaat het jaar al: 409. Ongeldig: 422 met een melding per veld. Zonder opslag: 503.
// De eindsaldi van december rekent saldi.js (één gedeelde functie, die S3 hergebruikt); S3b: bank en kas apart.
import { leesBody } from './facturen-api.js';
import { controleerBoekjaar, jaarUit, MELDING_JAAR } from './boekjaar.js';
import { eindsaldi } from './saldi.js';

const MELDING = {
  velden: 'Het boekjaar is niet gemaakt. Kijk de gemarkeerde velden na.',
  gewijzigd: 'De boekjaren zijn intussen gewijzigd (misschien in een ander venster). Je invoer staat er nog; laad het scherm opnieuw en kijk het na.',
};

/**
 * Eén boekjaar met het aantal boekingen en de eindsaldi van december per rekening (beginsaldo + ontvangen − uitgegeven, V4; S3b):
 * eindsaldo_cent = de bank, eindsaldo_kas_cent = de kas.
 */
async function metSaldo(opslag, jaar) {
  const bj = await opslag.boekjaarGegevens(jaar);
  if (!bj) return null;
  const boekingen = await opslag.boekingen(jaar);
  const eind = eindsaldi(bj, boekingen);
  return { ...bj, aantal_boekingen: boekingen.length, eindsaldo_cent: eind.bank, eindsaldo_kas_cent: eind.kas };
}

/** Voorstel voor "Nieuw boekjaar": een volgend jaar na het nieuwste, of een eerste jaar (IBAN uit de instellingen voor facturen). */
async function voorstel(opslag) {
  const jaren = await opslag.boekjaren();
  if (!jaren.length) {
    const i = await opslag.instellingen();
    // eerste jaar: beginsaldo kas vooraf € 0,00 (S3b criterium 7)
    return { soort: 'eerste', jaar: new Date().getUTCFullYear(), iban: (i && i.iban) || '', beginsaldo_cent: null, beginsaldo_kas_cent: 0, vorig: null };
  }
  const vorig = await metSaldo(opslag, jaren[0].jaar);
  return {
    soort: 'volgend', jaar: vorig.jaar + 1, iban: vorig.iban || '', beginsaldo_cent: vorig.eindsaldo_cent, beginsaldo_kas_cent: vorig.eindsaldo_kas_cent,
    vorig: { jaar: vorig.jaar, afgesloten: vorig.afgesloten, eindsaldo_cent: vorig.eindsaldo_cent, eindsaldo_kas_cent: vorig.eindsaldo_kas_cent,
      aantal_boekingen: vorig.aantal_boekingen },
  };
}

/** Handelt /api/beheer/boekjaren* af. Geeft null als de route hier niet hoort. */
export async function boekjaarRoute(request, route, { wie, opslag, json }) {
  const m = /^\/api\/beheer\/boekjaren(?:\/([^/]+)(?:\/(afsluiten|heropenen))?)?$/.exec(route);
  if (!m) return null;
  const [, deel, actie] = m;
  const methode = request.method;
  const nietToegestaan = () => json({ fout: 'Methode niet toegestaan' }, 405);
  const nietGevonden = () => json({ fout: 'Niet gevonden' }, 404);
  if (!opslag) return json({ fout: 'Opslag nog niet ingesteld' }, 503);

  // ---------- Lijst en nieuw ----------
  if (!deel) {
    if (methode === 'GET') return json({ boekjaren: await opslag.boekjaren() });
    if (methode !== 'POST') return nietToegestaan();
    const body = await leesBody(request);
    if (body.fout) return json({ fout: body.fout }, 400);
    const { boekjaar, fouten } = controleerBoekjaar(body.data);
    const jaren = await opslag.boekjaren();
    // een jaar dat al bestaat: 409, ook als er nog andere velden niet kloppen (criterium 4)
    if (boekjaar.jaar && jaren.some((j) => j.jaar === boekjaar.jaar)) {
      return json({ fout: MELDING_JAAR.bestaat(boekjaar.jaar), velden: { jaar: MELDING_JAAR.bestaat(boekjaar.jaar) } }, 409);
    }
    // na het eerste boekjaar komt altijd het jaar na het nieuwste (zoals een nieuwe Excel per jaar)
    const nieuwste = jaren.length ? jaren[0] : null;
    if (boekjaar.jaar && nieuwste && boekjaar.jaar !== nieuwste.jaar + 1) fouten.jaar = MELDING_JAAR.volgend(nieuwste.jaar + 1);
    if (Object.keys(fouten).length) return json({ fout: MELDING.velden, velden: fouten }, 422);
    const uit = await opslag.nieuwBoekjaar({ ...boekjaar, vorig: nieuwste ? nieuwste.jaar : null }, wie.email);
    if (uit === 'bestaat') return json({ fout: MELDING_JAAR.bestaat(boekjaar.jaar), velden: { jaar: MELDING_JAAR.bestaat(boekjaar.jaar) } }, 409);
    if (uit !== 'ok') return json({ fout: MELDING.gewijzigd }, 409);
    return json({
      boekjaar: await metSaldo(opslag, boekjaar.jaar),
      // het vorige jaar is nu afgesloten; was het dat al, dan meldt het scherm alleen dat het nieuwe jaar is begonnen (O30)
      vorig: nieuwste ? { jaar: nieuwste.jaar, afgesloten: true, was_al_afgesloten: nieuwste.afgesloten } : null,
    }, 201);
  }

  // ---------- Voorstel ----------
  if (deel === 'voorstel' && !actie) {
    if (methode !== 'GET') return nietToegestaan();
    return json({ voorstel: await voorstel(opslag) });
  }

  // ---------- Eén boekjaar ----------
  const jaar = jaarUit(deel);
  if (!jaar) return nietGevonden();
  if (!actie) {
    if (methode !== 'GET') return nietToegestaan();
    const bj = await metSaldo(opslag, jaar);
    return bj ? json({ boekjaar: bj }) : nietGevonden();
  }

  // ---------- Afsluiten en heropenen (alleen rol schrijven: api.js; V5) ----------
  if (methode !== 'POST') return nietToegestaan();
  const uit = await opslag.zetAfgesloten(jaar, actie === 'afsluiten', wie.email);
  if (uit !== 'ok') return nietGevonden();
  return json({ boekjaar: await metSaldo(opslag, jaar) });
}
