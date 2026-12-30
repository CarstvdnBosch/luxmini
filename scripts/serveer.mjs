// Kleine statische server voor de tests: serveert public/ zoals Cloudflare dat doet
// (schone adressen: /werkwijze → werkwijze.html, 404.html bij onbekende paden,
// _redirects voor oude adressen (bijv. /producten → 301 /werkwijze), de headers uit _headers en compressie (brotli/gzip) zoals Cloudflare).
// Gebruik: node scripts/serveer.mjs [poort]   (standaard 4173)
//
// TESTMODUS BEHEER (alleen hier, nooit in src/ of op Cloudflare; brief 2026-11-07-beheer-administratie, R14):
// /beheer* en /api/beheer/* gaan door dezelfde beheerlogica als op Cloudflare (src/beheer/api.js),
// maar met een nep-verificatie met vaste rol en een opslag in het geheugen met verzonnen gegevens.
//   rol per verzoek:      header  x-testrol: schrijven | lezen | geen   (geen = niet ingelogd → 403)
//   rol voor de server:   BEHEER_TESTROL=lezen node scripts/serveer.mjs   (standaard: schrijven)
//   opslag per verzoek:   header  x-testopslag: geen | leeg | zonder-instellingen | afwijkend
//                         geen = opslag null (zoals zonder BEHEER_DB → 503); leeg = geen klanten en facturen;
//                         zonder-instellingen = btw-id, IBAN en tenaamstelling nog leeg; afwijkend = het lopende boekjaar klopt
//                         niet (beginsaldo wijkt af, in maart een boeking waarvan de verdeling niet optelt; S3, O38). Zonder header: verzonnen testgegevens
//                         (scripts/beheer-testopslag.mjs: negen klanten (K1), ingevulde testinstellingen, één concept, twee definitieve facturen).
//   eigen adressen (K2):  ontvanger@ en de adressen van de testrollen (schrijver@ en meekijker@voorbeeld.test), zoals ONTVANGER en
//                         BEHEER_ROLLEN op Cloudflare.
//   eigen opslag:         header  x-testsessie: <naam>   elke naam krijgt een eigen, verse opslag in het geheugen, zodat tests
//                         die facturen maken elkaar niet storen (brief 2026-12-28-beheer-factuur, criterium 19).
//
// TESTMODUS FORMULIER (alleen hier, nooit in src/ of wrangler.jsonc; brief 2026-11-11-formulier-foutmelding):
// POST /api/contact gaat door de echte afhandeling (verwerkContact uit src/contact.js, met echte 303-doorverwijzingen),
// maar er gaat nooit een mail weg: de mail wordt opgebouwd (ook multipart met de foto van een eigen stof) en de
// nep-verzending slaagt of faalt op verzoek. Formulierdata mag urlencoded of multipart/form-data zijn.
//   per verzoek:  header  x-testmail: ok | fout   (standaard ok; fout = versturen mislukt → &reden=versturen)
//                 header  x-testmail-wacht: <ms>  (optioneel, max. 5000: de nep-verzending duurt zo lang, voor "Bezig met versturen…")
//                 header  x-testmail-bijlage: ja | nee  (optioneel: de nep-verzending mislukt als er wel/geen foto als bijlage
//                         in de mail zit; zo toetst e2e dat een foto van een eigen stof echt aankomt, brief 2026-11-11-c7-stofkeuze)
//                 header  x-testmail-bevat: <tekst, URL-gecodeerd>  (optioneel: de nep-verzending mislukt als de tekst van de
//                         opgebouwde mail die regel niet bevat; zo toetst e2e bijv. "Kledingmaat: maat 50", brief 2026-11-12-productrij-carrousel-en-maten)
//
// TESTMODUS BOTBESCHERMING (alleen hier, nooit in src/, public/ of wrangler.jsonc; brief 2026-11-14-formulier-botbescherming):
//   header  x-testlimiet: overschreden   de nep-rate limit weigert (→ &reden=te-veel); zonder header laat hij alles door
//   header  x-testturnstile: geslaagd | mislukt | interactie
//           GET /contact: data-sitekey krijgt de officiële testsite key van Cloudflare (geslaagd: altijd geslaagd en onzichtbaar,
//           mislukt: altijd mislukt, interactie: dwingt een klik af) en de markeringen rond de <noscript>-regel gaan weg.
//           POST /api/contact: Turnstile staat aan; het token wordt beoordeeld zoals siteverify dat met de testsecret doet
//           (geslaagd en interactie: testsecret "geslaagd", mislukt: testsecret "mislukt"). Er gaat nooit iets naar Cloudflare.
//   Zonder x-testturnstile staat Turnstile uit, zoals nu op de site (lege site key).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { behandelBeheer, isBeheerPad } from '../src/beheer/api.js';
import { verwerkContact } from '../src/contact.js';
import { bouwMail } from '../src/formulier.js';
import { maakTestOpslag } from './beheer-testopslag.mjs';

const ROOT = fileURLToPath(new URL('../public/', import.meta.url));
const POORT = Number(process.argv[2] || process.env.POORT || 4173);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon', '.json': 'application/json' };

async function bestaat(p) { try { return (await stat(p)).isFile(); } catch { return false; } }

function leesRegels(tekst) {
  return tekst.split('\n').map(r => r.trim()).filter(r => r && !r.startsWith('#'));
}
const redirects = leesRegels(await readFile(join(ROOT, '_redirects'), 'utf8').catch(() => ''))
  .map(r => r.split(/\s+/)).map(([van, naar, code]) => ({ van, naar, code: Number(code || 301) }));

// _headers: blokken "pad\n  Naam: waarde"
const headerBlokken = [];
for (const regel of (await readFile(join(ROOT, '_headers'), 'utf8').catch(() => '')).split('\n')) {
  if (!regel.trim() || regel.trim().startsWith('#')) continue;
  if (!/^\s/.test(regel)) headerBlokken.push({ pad: regel.trim(), headers: {} });
  else if (headerBlokken.length) { const i = regel.indexOf(':'); headerBlokken.at(-1).headers[regel.slice(0, i).trim()] = regel.slice(i + 1).trim(); }
}
function patroon(p) { return new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'); }
function headersVoor(pad) {
  const h = {};
  for (const b of headerBlokken) if (patroon(b.pad).test(pad)) Object.assign(h, b.headers);
  return h;
}

// ---------- Testmodus beheer ----------
const TESTROL = process.env.BEHEER_TESTROL || 'schrijven';
// Verzonnen testgegevens (R1): geen echte adressen of bedragen.
const TESTGEBRUIKERS = { schrijven: 'schrijver@voorbeeld.test', lezen: 'meekijker@voorbeeld.test' };
const testOpslagen = new Map(); // "<sessie>|<soort>" → opslag in het geheugen
function testOpslagVoor(request) {
  const soort = request.headers.get('x-testopslag') || 'gewoon';
  if (soort === 'geen') return null;
  const sleutel = `${(request.headers.get('x-testsessie') || '').slice(0, 80)}|${soort}`;
  if (!testOpslagen.has(sleutel)) {
    if (testOpslagen.size > 500) testOpslagen.clear(); // nooit onbeperkt groeien
    testOpslagen.set(sleutel, maakTestOpslag({ leeg: soort === 'leeg', zonderInstellingen: soort === 'zonder-instellingen', afwijkend: soort === 'afwijkend' }));
  }
  return testOpslagen.get(sleutel);
}
async function nepIdentiteit(request) {
  const rol = request.headers.get('x-testrol') || TESTROL;
  return TESTGEBRUIKERS[rol] ? { email: TESTGEBRUIKERS[rol], rol } : null;
}
// Statische bestanden voor de beheerlogica, zoals env.ASSETS op Cloudflare (met de regels uit _headers).
const testAssets = {
  async fetch(request) {
    let p = decodeURIComponent(new URL(request.url).pathname);
    if (p.endsWith('/') && p !== '/') p = p.slice(0, -1);
    for (const k of [p, p + '.html', join(p, 'index.html')]) {
      const bestand = normalize(join(ROOT, k));
      if (!bestand.startsWith(ROOT)) break;
      if (await bestaat(bestand)) {
        return new Response(await readFile(bestand), { status: 200, headers: { 'Content-Type': TYPES[extname(bestand)] || 'application/octet-stream', ...headersVoor(p) } });
      }
    }
    return new Response(await readFile(join(ROOT, '404.html')).catch(() => 'Niet gevonden'), { status: 404, headers: { 'Content-Type': TYPES['.html'] } });
  },
};
// Node-verzoek → Request (zoals de Worker dat krijgt) en Response → Node-antwoord.
async function alsRequest(req) {
  const kop = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') kop.set(k, v);
  const methode = req.method || 'GET';
  let body;
  if (!['GET', 'HEAD'].includes(methode)) { const delen = []; for await (const d of req) delen.push(d); body = Buffer.concat(delen); }
  return new Request(new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`), { method: methode, headers: kop, body });
}
async function stuurTerug(res, antwoord, methode) {
  res.writeHead(antwoord.status, Object.fromEntries(antwoord.headers));
  res.end(methode === 'HEAD' ? undefined : Buffer.from(await antwoord.arrayBuffer()));
}
async function beheerVerzoek(req, res) {
  const request = await alsRequest(req);
  // eigen adressen (K2): in de testmodus de nep-ontvanger en de testrollen, zoals op Cloudflare ONTVANGER en BEHEER_ROLLEN
  const antwoord = await behandelBeheer(request, { wieIsHet: nepIdentiteit, opslag: testOpslagVoor(request), assets: testAssets, eigenAdressen: () => ['ontvanger@voorbeeld.test', ...Object.values(TESTGEBRUIKERS)] });
  await stuurTerug(res, antwoord, request.method);
}

// ---------- Testmodus botbescherming ----------
// Officiële testsleutels van Cloudflare Turnstile (developers.cloudflare.com → Turnstile → Testing).
const TS_SITEKEY = { geslaagd: '1x00000000000000000000BB', mislukt: '2x00000000000000000000AB', interactie: '3x00000000000000000000FF' };
const TS_SECRET = { geslaagd: '1x0000000000000000000000000000000AA', interactie: '1x0000000000000000000000000000000AA', mislukt: '2x0000000000000000000000000000000AA' };
function metTurnstile(html, soort) {
  return html.replace('data-sitekey=""', `data-sitekey="${TS_SITEKEY[soort]}"`)
    .replace('<!--TURNSTILE-NOSCRIPT', '').replace('TURNSTILE-NOSCRIPT-->', '');
}

// ---------- Testmodus formulier ----------
// Dezelfde afhandeling als src/worker.js, alleen de mail is nep: x-testmail: fout laat het versturen mislukken.
async function contactVerzoek(req, res) {
  const request = await alsRequest(req);
  const testmail = request.headers.get('x-testmail') || 'ok';
  const bijlage = request.headers.get('x-testmail-bijlage');
  const bevat = decodeURIComponent(request.headers.get('x-testmail-bevat') || '');
  const wacht = Math.min(Number(request.headers.get('x-testmail-wacht')) || 0, 5000);
  const limiet = request.headers.get('x-testlimiet');
  const ts = request.headers.get('x-testturnstile');
  const secret = TS_SECRET[ts];
  const antwoord = await verwerkContact(request, async (velden, foto) => {
    // de mail wordt wel opgebouwd (ook met bijlage, multipart), maar nooit verstuurd
    const raw = bouwMail({ velden, foto, afzender: 'website@voorbeeld.test', ontvanger: 'ontvanger@voorbeeld.test' });
    const metBijlage = /\r\nContent-Disposition: attachment; /.test(raw);
    if (bijlage === 'ja' && !metBijlage) throw new Error('testmodus: geen bijlage in de mail (x-testmail-bijlage: ja)');
    if (bijlage === 'nee' && metBijlage) throw new Error('testmodus: onverwachte bijlage in de mail (x-testmail-bijlage: nee)');
    if (bevat) {
      // het tekstdeel van de mail (text/plain, base64) leesbaar maken en zoeken
      const blok = /Content-Type: text\/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([A-Za-z0-9+/=\r\n]+)/.exec(raw);
      const tekst = blok ? Buffer.from(blok[1].replace(/\r\n/g, ''), 'base64').toString('utf8') : '';
      if (!tekst.includes(bevat)) throw new Error('testmodus: tekst niet in de mail (x-testmail-bevat)');
    }
    if (wacht > 0) await new Promise((klaar) => setTimeout(klaar, wacht));
    if (testmail === 'fout') throw new Error('testmodus: versturen mislukt (x-testmail: fout)');
  }, {
    limiet: async () => limiet !== 'overschreden',
    // zoals siteverify met de testsecrets van Cloudflare: "geslaagd" keurt elk token goed, "mislukt" keurt alles af
    turnstile: secret ? async (token) => secret === TS_SECRET.geslaagd && token.length > 0 : null,
  });
  await stuurTerug(res, antwoord, request.method);
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (isBeheerPad(url.pathname)) return beheerVerzoek(req, res).catch(() => { res.writeHead(500); res.end(); });
  if (url.pathname === '/api/contact') return contactVerzoek(req, res).catch(() => { res.writeHead(500); res.end(); });
  let pad = decodeURIComponent(url.pathname);
  for (const r of redirects) {
    const m = r.van.endsWith('*') ? pad.startsWith(r.van.slice(0, -1)) : pad === r.van || pad === r.van + '/';
    if (m) { res.writeHead(r.code, { Location: r.naar }); return res.end(); }
  }
  if (pad.endsWith('/') && pad !== '/') pad = pad.slice(0, -1);
  const kandidaten = pad === '/' ? ['index.html'] : [pad, pad + '.html', join(pad, 'index.html')];
  for (const k of kandidaten) {
    const bestand = normalize(join(ROOT, k));
    if (!bestand.startsWith(ROOT)) break;
    if (await bestaat(bestand)) {
      let body = await readFile(bestand);
      const type = TYPES[extname(bestand)] || 'application/octet-stream';
      const ts = req.headers['x-testturnstile'];
      if (bestand.endsWith('/contact.html') && TS_SITEKEY[ts]) body = Buffer.from(metTurnstile(body.toString('utf8'), ts));
      const extra = {};
      const ae = req.headers['accept-encoding'] || '';
      if (/^(text|application\/(xml|json))|javascript|svg/.test(type)) {
        if (/\bbr\b/.test(ae)) { body = brotliCompressSync(body); extra['Content-Encoding'] = 'br'; }
        else if (/gzip/.test(ae)) { body = gzipSync(body); extra['Content-Encoding'] = 'gzip'; }
        extra['Vary'] = 'Accept-Encoding';
      }
      res.writeHead(200, { 'Content-Type': type, ...extra, ...headersVoor(pad) });
      return res.end(body);
    }
  }
  res.writeHead(404, { 'Content-Type': TYPES['.html'], ...headersVoor(pad) });
  res.end(await readFile(join(ROOT, '404.html')).catch(() => 'Niet gevonden'));
}).listen(POORT, '127.0.0.1', () => console.log(`LUX mini test-server op http://127.0.0.1:${POORT}`));
