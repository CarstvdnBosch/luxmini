// Beheer: routes voor boekingen en rubrieken (brief 2026-11-07-beheer-administratie, S2).
// Wordt aangeroepen vanuit behandelBeheer (api.js), dus ná de controle van inlog, rol en Origin (R5–R8).
//   GET    /api/beheer/rubrieken                    rubrieken met de standaard btw-code (V9) en de kanten (S3b, KANTEN)
//   GET    /api/beheer/boekingen?jaar=<jaar>        boekingen van een boekjaar (nieuwste eerst), met het maandoverzicht (S3:
//                                                   saldi per maand en welke boekingen een verdeling hebben die niet optelt)
//   POST   /api/beheer/boekingen                    nieuwe boeking (jaar in de inhoud)
//   GET    /api/beheer/boekingen/<id>               één boeking
//   PUT    /api/beheer/boekingen/<id>               wijzigen, met versie (verouderd: 409)
//   DELETE /api/beheer/boekingen/<id>?versie=<n>    verwijderen; versie verplicht (ontbreekt: 422, verouderd: 409)
// Een afgesloten boekjaar: 403 op toevoegen, wijzigen en verwijderen (criterium 9). Zonder opslag: 503.
// Logs bevatten nooit bedragen of omschrijvingen (R13): fouten logt api.js alleen met een code en de route.
import { leesBody, idUit, versieUit } from './facturen-api.js';
import { controleerBoeking, standaardBtw, BTW_UITLEG, BTW_CODES } from './boekingen.js';
import { kantenVan } from '../../public/beheer/rubriek-kanten.js';
import { laadOverzicht } from './overzicht-api.js';

export const MELDING = {
  velden: 'Niet opgeslagen. Kijk de gemarkeerde velden na.',
  versie: 'Deze boeking is intussen gewijzigd (misschien in een ander venster). Je invoer staat er nog. Laad de boeking opnieuw en kijk je wijziging na.',
  afgesloten: (jaar) => `Boekjaar ${jaar} is afgesloten. Je kunt het bekijken en exporteren, maar niet wijzigen.`,
  geenJaar: 'Dit boekjaar bestaat niet.',
  kiesJaar: 'Kies een boekjaar.',
};

const jaarUit = (v) => (/^[0-9]{4}$/.test(String(v ?? '').trim()) ? Number(String(v).trim()) : null);

/** Handelt /api/beheer/boekingen* en /api/beheer/rubrieken af. Geeft null als de route hier niet hoort. */
export async function boekingenRoute(request, route, { wie, opslag, json }) {
  const m = /^\/api\/beheer\/(boekingen|rubrieken)(?:\/([^/]+))?$/.exec(route);
  if (!m) return null;
  const [, soort, idDeel] = m;
  const methode = request.method;
  const url = new URL(request.url);
  const nietToegestaan = () => json({ fout: 'Methode niet toegestaan' }, 405);
  const nietGevonden = () => json({ fout: 'Niet gevonden' }, 404);
  if (!opslag) return json({ fout: 'Opslag nog niet ingesteld' }, 503);

  // ---------- Rubrieken ----------
  if (soort === 'rubrieken') {
    if (idDeel) return nietGevonden();
    if (methode !== 'GET') return nietToegestaan();
    const rubrieken = (await opslag.rubrieken()).map((r) => ({ code: r.code, naam: r.naam, btw_code: standaardBtw(r.code), kanten: [...kantenVan(r.code)] }));
    return json({ rubrieken, btw_codes: BTW_CODES.map((code) => ({ code, uitleg: BTW_UITLEG[code] })) });
  }

  // met de naam, zodat de 422 bij een rubriek aan de andere kant hem kan noemen (S3b)
  const codes = async () => (await opslag.rubrieken()).map((r) => ({ code: r.code, naam: r.naam }));

  // ---------- Lijst en nieuw ----------
  if (!idDeel) {
    if (methode === 'GET') {
      const jaar = jaarUit(url.searchParams.get('jaar'));
      if (!jaar) return json({ fout: MELDING.kiesJaar }, 400);
      const bj = await opslag.boekjaar(jaar);
      if (!bj) return json({ fout: MELDING.geenJaar }, 404);
      const lijst = await opslag.boekingen(jaar);
      const uit = await laadOverzicht(opslag, jaar, lijst);
      return json({ jaar, afgesloten: bj.afgesloten, boekingen: lijst, overzicht: uit ? uit.overzicht : null });
    }
    if (methode !== 'POST') return nietToegestaan();
    const body = await leesBody(request);
    if (body.fout) return json({ fout: body.fout }, 400);
    const jaar = jaarUit(body.data.jaar);
    const bj = jaar ? await opslag.boekjaar(jaar) : null;
    if (!bj) return json({ fout: MELDING.velden, velden: { jaar: MELDING.geenJaar } }, 422);
    if (bj.afgesloten) return json({ fout: MELDING.afgesloten(jaar) }, 403);
    const { boeking, fouten } = controleerBoeking(body.data, { jaar, rubrieken: await codes() });
    if (Object.keys(fouten).length) return json({ fout: MELDING.velden, velden: fouten }, 422);
    const uit = await opslag.nieuweBoeking(boeking, wie.email);
    if (uit.uitkomst === 'afgesloten') return json({ fout: MELDING.afgesloten(jaar) }, 403);
    return json({ boeking: await opslag.boeking(uit.id) }, 201);
  }

  // ---------- Eén boeking ----------
  const id = idUit(idDeel);
  if (!id) return nietGevonden();
  const b = await opslag.boeking(id);
  if (!b) return nietGevonden();
  const bj = await opslag.boekjaar(b.jaar);
  const afgesloten = !!(bj && bj.afgesloten);

  if (methode === 'GET') return json({ boeking: b, afgesloten });

  if (methode === 'PUT' || methode === 'PATCH') {
    if (afgesloten) return json({ fout: MELDING.afgesloten(b.jaar) }, 403);
    const body = await leesBody(request);
    if (body.fout) return json({ fout: body.fout }, 400);
    const versie = versieUit(body.data.versie);
    if (versie !== b.versie) return json({ fout: MELDING.versie }, 409);
    // het boekjaar van een boeking ligt vast; de datum moet in dat jaar blijven
    const { boeking, fouten } = controleerBoeking(body.data, { jaar: b.jaar, rubrieken: await codes() });
    if (Object.keys(fouten).length) return json({ fout: MELDING.velden, velden: fouten }, 422);
    const uit = await opslag.wijzigBoeking(id, boeking, versie, wie.email);
    if (uit === 'versie') return json({ fout: MELDING.versie }, 409);
    if (uit === 'afgesloten') return json({ fout: MELDING.afgesloten(b.jaar) }, 403);
    if (uit !== 'ok') return nietGevonden();
    return json({ boeking: await opslag.boeking(id) });
  }

  if (methode === 'DELETE') {
    if (afgesloten) return json({ fout: MELDING.afgesloten(b.jaar) }, 403);
    // de versie is verplicht, zodat je nooit een boeking verwijdert die intussen is gewijzigd
    const versie = versieUit(url.searchParams.get('versie'));
    if (!versie) return json({ fout: 'Niet verwijderd: de versie van de boeking ontbreekt. Laad de boeking opnieuw.', velden: { versie: 'Versie ontbreekt.' } }, 422);
    if (versie !== b.versie) return json({ fout: MELDING.versie }, 409);
    const uit = await opslag.verwijderBoeking(id, versie);
    if (uit === 'versie') return json({ fout: MELDING.versie }, 409);
    if (uit === 'afgesloten') return json({ fout: MELDING.afgesloten(b.jaar) }, 403);
    return uit === 'ok' ? json({ verwijderd: true }) : nietGevonden();
  }

  return nietToegestaan();
}
