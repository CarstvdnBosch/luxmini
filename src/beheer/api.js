// Beheer: routes voor /beheer (statische schermen) en /api/beheer/* (gegevens): facturen (facturen-api.js), boekingen
// (boekingen-api.js, S2), boekjaren (boekjaar-api.js, S7: nieuw boekjaar, afsluiten en heropenen) en het maandoverzicht
// (overzicht-api.js, S3: saldi per maand en controle), de import van een boekjaar uit de Excel (import-api.js, S5), de
// gegevens voor de export naar Excel (export-api.js, S6; het bestand zelf maakt de browser) en de import van contacten uit
// Wix (klanten-import-api.js, brief 2026-12-30-beheer-klanten, K2).
// Brief 2026-11-07-beheer-administratie, S1.
//
// De logica krijgt van buitenaf mee (R14):
//   wieIsHet(request) → { email, rol } of null    (in src/worker.js: JWT van Cloudflare Access + BEHEER_ROLLEN)
//   opslag            → object met de opslagfuncties, of null als er nog geen database is (dan 503)
//   assets            → { fetch(request) } voor de statische bestanden in public/beheer/
//   eigenAdressen     → () => [e-mailadressen]: ONTVANGER en BEHEER_ROLLEN (optioneel; K2, contacten importeren uit Wix)
// Zo blijft deze code gelijk, waar hij ook draait.
import { eigenOrigin } from './toegang.js';
import { facturenRoute, printRoute } from './facturen-api.js';
import { boekingenRoute } from './boekingen-api.js';
import { boekjaarRoute } from './boekjaar-api.js';
import { overzichtRoute } from './overzicht-api.js';
import { importRoute } from './import-api.js';
import { exportRoute } from './export-api.js';
import { klantenImportRoute } from './klanten-import-api.js';

export const BEVEILIGING = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000',
};

const SCHRIJVEN = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Hoort dit pad bij beheer? (/beheer, /beheer/…, /api/beheer, /api/beheer/…; hoofdletters tellen niet)
 * Het pad wordt eerst gedecodeerd (ook dubbel) en dubbele schuine strepen tellen als één, zodat /%62eheer/ en /beheer%2Findex.html niet langs de controle glippen.
 * Kan het pad niet gedecodeerd worden, dan geldt het als beheerpad (dus 403 zonder inlog).
 */
export function isBeheerPad(pad) {
  let p = String(pad || '');
  for (let i = 0; i < 3 && p.includes('%'); i++) {
    try { p = decodeURIComponent(p); } catch { return true; }
  }
  p = p.replace(/\/{2,}/g, '/').toLowerCase(); // //beheer telt ook
  return p === '/beheer' || p.startsWith('/beheer/') || p === '/api/beheer' || p.startsWith('/api/beheer/');
}

function metBeveiliging(res) {
  const uit = new Response(res.body, res);
  for (const [k, v] of Object.entries(BEVEILIGING)) uit.headers.set(k, v);
  return uit;
}

function json(data, status = 200) {
  return metBeveiliging(new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
}

// Zonder toegang: geen gegevens en geen uitleg over waarom (R7).
const geenToegang = () => metBeveiliging(new Response('Geen toegang', { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));

function logFout(code, pad) {
  // alleen een code en de route, nooit gegevens (R13)
  console.warn(`beheer: ${code} ${pad}`);
}

/**
 * Handelt een verzoek op /beheer* of /api/beheer/* af.
 * @param {Request} request
 * @param {{ wieIsHet: (r: Request) => Promise<{email: string, rol: 'schrijven'|'lezen'}|null>, opslag: object|null, assets: { fetch: (r: Request) => Promise<Response> }, eigenAdressen?: () => string[] }} deps
 */
export async function behandelBeheer(request, { wieIsHet, opslag, assets, eigenAdressen }) {
  const url = new URL(request.url);
  const pad = url.pathname.toLowerCase();

  let wie = null;
  try { wie = await wieIsHet(request); } catch { logFout('identiteit-fout', pad); wie = null; }
  if (!wie || (wie.rol !== 'schrijven' && wie.rol !== 'lezen')) return geenToegang();

  // Schrijfacties: eigen Origin en rol schrijven (R8)
  if (SCHRIJVEN.has(request.method)) {
    if (!eigenOrigin(request)) return geenToegang();
    if (wie.rol !== 'schrijven') return geenToegang();
  }

  if (pad === '/api/beheer' || pad.startsWith('/api/beheer/')) {
    const route = pad.replace(/\/+$/, '');
    try {
      if (route === '/api/beheer/ik') {
        if (request.method !== 'GET') return json({ fout: 'Methode niet toegestaan' }, 405);
        return json({ rol: wie.rol, email: wie.email });
      }
      const overzichtAntwoord = await overzichtRoute(request, route, { opslag, json });
      if (overzichtAntwoord) return overzichtAntwoord;
      const exportAntwoord = await exportRoute(request, route, { opslag, json });
      if (exportAntwoord) return exportAntwoord;
      const importAntwoord = await importRoute(request, route, { wie, opslag, json });
      if (importAntwoord) return importAntwoord;
      // vóór de klantroutes van facturen-api.js, zodat "import" nooit als id van een klant wordt gelezen (K2 criterium 7)
      const klantenImportAntwoord = await klantenImportRoute(request, route, { wie, opslag, json, eigenAdressen });
      if (klantenImportAntwoord) return klantenImportAntwoord;
      const boekjaarAntwoord = await boekjaarRoute(request, route, { wie, opslag, json });
      if (boekjaarAntwoord) return boekjaarAntwoord;
      const boekingAntwoord = await boekingenRoute(request, route, { wie, opslag, json });
      if (boekingAntwoord) return boekingAntwoord;
      const factuurAntwoord = await facturenRoute(request, route, { wie, opslag, json });
      if (factuurAntwoord) return factuurAntwoord;
      return json({ fout: 'Niet gevonden' }, 404);
    } catch {
      logFout('serverfout', route.replace(/\/\d+/g, '/:id'));
      return json({ fout: 'Er ging iets mis. Probeer het opnieuw.' }, 500);
    }
  }

  // Statische beheerschermen (alleen lezen; schrijven gaat via /api/beheer/*)
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return metBeveiliging(new Response('Methode niet toegestaan', { status: 405, headers: { Allow: 'GET, HEAD' } }));
  }
  // Printweergave van een factuur (brief 2026-12-28-beheer-factuur, criterium 20): HTML uit de Worker, zonder inline script.
  if (/^\/beheer\/print(\/|$)/.test(pad)) {
    try {
      const { status, html, type } = await printRoute(pad, { opslag });
      return metBeveiliging(new Response(request.method === 'HEAD' ? null : html, { status, headers: { 'Content-Type': type || 'text/html; charset=utf-8' } }));
    } catch {
      logFout('serverfout', '/beheer/print');
      return metBeveiliging(new Response('Er ging iets mis. Probeer het opnieuw.', { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
    }
  }
  return metBeveiliging(await assets.fetch(request));
}
