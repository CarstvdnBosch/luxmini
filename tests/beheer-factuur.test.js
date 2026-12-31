// Beheer: facturen (brief 2026-12-28-beheer-factuur). Btw en afronding (criterium 6), bedraginvoer (8), nummering ook
// gelijktijdig (2, 3), 409 na definitief (9), creditfactuur (10), validatie met IBAN mod-97 en btw-id (13–15), rollen,
// 403 en 503 (16), geen gegevens in logs (17), geen echte IBAN in de repo (18), geen mail (30), migratie 0002 (1).
// De nummering draait op de echte SQL van de migraties (node:sqlite, zonder npm-afhankelijkheid) én op de geheugenopslag
// van de testmodus (scripts/beheer-testopslag.mjs). Alle gegevens zijn verzonnen; IBAN's worden hier pas uitgerekend.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { naarCenten, toonBedrag, btwUitIncl, berekenTotalen, factuurnummer, toonIban, plusDagen, geldigeDatum } from '../public/beheer/reken.js';
import { geldigIban, geldigBtwId, iban97, printHtml, controleerInstellingen, controleerKlant, snelInvullen, documentTitel, esc, prijsExcl, paginaCss } from '../src/beheer/factuur.js';
import { behandelBeheer } from '../src/beheer/api.js';
import { maakD1Opslag } from '../src/beheer/opslag.js';
import { maakTestOpslag, TEST_INSTELLINGEN } from '../scripts/beheer-testopslag.mjs';
import { FORMATEN, FORMAAT_INHOUD, THEMAS, MATEN, EIGEN_STOF } from '../src/formulier.js';

const lees = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const BASIS = 'https://luxmini.nl';

// ---------- Hulp: IBAN met een kloppend controlegetal uitrekenen (er staat dus geen IBAN letterlijk in deze test) ----------
function maakIban(land, bban) {
  const rest = iban97(`${land}00${bban}`);
  return `${land}${String(98 - rest).padStart(2, '0')}${bban}`;
}

// ---------- Hulp: D1 op node:sqlite, met de echte migraties ----------
let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch { /* oudere Node */ }
const zonderSqlite = !DatabaseSync && 'node:sqlite niet beschikbaar';
const wacht = () => new Promise((r) => setImmediate(r)); // zoals een netwerkronde: andere verzoeken kunnen ertussen

function maakD1() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(lees('migrations/0001_beheer.sql'));
  db.exec(lees('migrations/0002_facturen.sql'));
  db.exec(lees('migrations/0003_kas.sql'));
  const voerUit = (sql, params) => {
    const s = db.prepare(sql);
    if (/^\s*SELECT/i.test(sql)) return { results: s.all(...params), meta: { changes: 0 } };
    const r = s.run(...params);
    return { results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  };
  const stmt = (sql, params = []) => ({
    bind: (...p) => stmt(sql, p),
    _uit: () => voerUit(sql, params),
    async first() { await wacht(); return db.prepare(sql).get(...params) ?? null; },
    async all() { await wacht(); return { results: db.prepare(sql).all(...params) }; },
    async run() { await wacht(); return voerUit(sql, params); },
  });
  return {
    db,
    d1: {
      prepare: (sql) => stmt(sql),
      // D1: een batch is één transactie; alles of niets
      async batch(lijst) {
        await wacht();
        db.exec('BEGIN');
        try { const uit = lijst.map((s) => s._uit()); db.exec('COMMIT'); return uit; } catch (e) { db.exec('ROLLBACK'); throw e; }
      },
    },
  };
}

async function d1Opslag() {
  const { db, d1 } = maakD1();
  const opslag = maakD1Opslag(d1);
  await opslag.bewaarInstellingen({ ...TEST_INSTELLINGEN }, 'schrijver@voorbeeld.test');
  return { db, opslag };
}

// ---------- Hulp: verzoeken door behandelBeheer ----------
const WIE = { schrijven: { email: 'schrijver@voorbeeld.test', rol: 'schrijven' }, lezen: { email: 'meekijker@voorbeeld.test', rol: 'lezen' } };
const assets = { fetch: async () => new Response('beheer', { status: 200 }) };
function vraag(opslag, pad, { methode = 'GET', body, rol = 'schrijven', origin = BASIS } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (origin) headers.Origin = origin;
  const request = new Request(BASIS + pad, { method: methode, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return behandelBeheer(request, { wieIsHet: async () => (rol ? WIE[rol] : null), opslag, assets });
}
async function jsonVan(res) { return { status: res.status, data: await res.json() }; }

const OPSLAGEN = [
  ['D1 (node:sqlite, echte migraties)', d1Opslag, zonderSqlite],
  ['geheugenopslag (testmodus)', async () => ({ opslag: maakTestOpslag({ leeg: true }) }), false],
];

async function nieuweKlant(opslag, extra = {}) {
  const { data } = await jsonVan(await vraag(opslag, '/api/beheer/klanten', { methode: 'POST', body: { naam: 'Testklant Nummer', straat: 'Teststraat 1', postcode: '1234 AB', plaats: 'Voorbeelddorp', ...extra } }));
  return data.klant.id;
}
async function nieuwConcept(opslag, klant_id, extra = {}) {
  const r = await jsonVan(await vraag(opslag, '/api/beheer/facturen', { methode: 'POST', body: {
    klant_id, uitgiftedatum: '2027-01-04', vervaldatum: '2027-02-03', regels: [{ omschrijving: 'Kraamcadeaubox € 35', aantal: '1', prijs: '35,00', tarief: 21 }], ...extra } }));
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data.factuur;
}

// =====================================================================
// Criterium 6: btw per tarief, half naar boven op hele centen (verwachte waarden met de hand berekend)
// =====================================================================
describe('btw en totalen (criterium 6)', () => {
  const tot = (regels, betaald) => berekenTotalen(regels.map(([aantal, prijs_cent, tarief]) => ({ aantal, prijs_cent, tarief })), betaald);

  test('1 × € 35,00 (21 %) → btw € 6,07, excl. € 28,93, totaal € 35,00', () => {
    const t = tot([[1, 3500, 21]]);
    assert.deepEqual(t.perTarief, [{ tarief: 21, incl: 3500, btw: 607, excl: 2893 }]);
    assert.equal(t.totaal, 3500);
  });
  test('€ 50 → btw € 8,68; € 65 → € 11,28; € 80 → € 13,88', () => {
    assert.equal(tot([[1, 5000, 21]]).btw, 868);
    assert.equal(tot([[1, 6500, 21]]).btw, 1128);
    assert.equal(tot([[1, 8000, 21]]).btw, 1388);
  });
  test('2 regels van € 1,00 (21 %) → btw € 0,35 per tarief (per regel zou € 0,34 geven), excl. € 1,65', () => {
    const t = tot([[1, 100, 21], [1, 100, 21]]);
    assert.equal(t.btw, 35);
    assert.equal(t.excl, 165);
    assert.equal(btwUitIncl(100, 21) * 2, 34, 'per regel afronden zou 34 geven');
  });
  test('€ 10,90 (9 %) + € 35,00 (21 %) → 9 %: btw € 0,90, excl. € 10,00; 21 %: btw € 6,07; totaal € 45,90', () => {
    const t = tot([[1, 1090, 9], [1, 3500, 21]]);
    assert.deepEqual(t.perTarief, [{ tarief: 21, incl: 3500, btw: 607, excl: 2893 }, { tarief: 9, incl: 1090, btw: 90, excl: 1000 }]);
    assert.equal(t.totaal, 4590);
  });
  test('0 % → btw € 0,00, excl. = incl.', () => {
    assert.deepEqual(tot([[2, 1250, 0]]).perTarief, [{ tarief: 0, incl: 2500, btw: 0, excl: 2500 }]);
  });
  test('korting −€ 5,00 (21 %) op 1 × € 35,00 → totaal € 30,00, btw € 5,21, excl. € 24,79', () => {
    const t = tot([[1, 3500, 21], [1, -500, 21]]);
    assert.equal(t.totaal, 3000); assert.equal(t.btw, 521); assert.equal(t.excl, 2479);
  });
  test('half naar boven: precies 0,5 cent wordt 1 cent; een credit is precies het tegendeel', () => {
    // 221 × 21 / 121 = 38,355… → 38;   x met rest precies een halve cent: 2 × 121 = 242 → 242×21/121 = 42 (geen rest)
    // 0,5 cent: incl × 21 / 121 = n + 0,5  ⇔  2 × incl × 21 = 121 × (2n + 1); 121 is oneven en 42 × incl is even → kan bij 21 % niet.
    // Bij 9 %: incl × 9 / 109 — ook nooit precies 0,5. Daarom de regel zelf getest met een kunstmatig tarief.
    assert.equal(btwUitIncl(1, 100), 1, '1 × 100 / 200 = 0,5 → 1');
    assert.equal(btwUitIncl(3, 100), 2, '3 × 100 / 200 = 1,5 → 2');
    assert.equal(btwUitIncl(-3500, 21), -607);
    assert.equal(btwUitIncl(-1, 100), -1);
  });
  test('openstaand = totaal − al betaald', () => {
    const t = tot([[1, 8000, 21]], 2000);
    assert.equal(t.alBetaald, 2000); assert.equal(t.openstaand, 6000);
  });
});

// =====================================================================
// Criterium 8: bedraginvoer en weergave
// =====================================================================
test('bedraginvoer: "35", "35,00", "€ 35", "1.234,56" → centen (criterium 8)', () => {
  const goed = { '35': 3500, '35,00': 3500, '€ 35': 3500, '€35,5': 3550, '1.234,56': 123456, '35.50': 3550, '0,05': 5, '-5': -500, '− € 5,00': -500, '€ -5,00': -500, ' 12 ': 1200, '1.234': 123400 };
  for (const [tekst, cent] of Object.entries(goed)) assert.equal(naarCenten(tekst), cent, tekst);
  for (const fout of ['', 'abc', '35,001', '3,5,0', '€', '35 euro', '1.23,45', '--5']) assert.equal(naarCenten(fout), null, `"${fout}"`);
});
test('weergave: € 1.234,56, minteken, tabulaire cijfers in de CSS (criterium 8)', () => {
  assert.equal(toonBedrag(123456), '€ 1.234,56');
  assert.equal(toonBedrag(3500), '€ 35,00');
  assert.equal(toonBedrag(5), '€ 0,05');
  assert.equal(toonBedrag(-500), '\u2212 € 5,00');
  assert.equal(toonBedrag(123456789), '€ 1.234.567,89');
  assert.match(lees('public/beheer/beheer.css'), /tabular-nums/);
  assert.match(lees('public/beheer/factuur.css'), /tabular-nums/);
});
test('datums en nummers: 2027-001, +30 dagen, geldige datum', () => {
  assert.equal(factuurnummer(2027, 1), '2027-001');
  assert.equal(factuurnummer(2027, 1000), '2027-1000');
  assert.equal(plusDagen('2027-01-04', 30), '2027-02-03');
  assert.equal(geldigeDatum('2027-02-29'), false);
  assert.equal(geldigeDatum('2028-02-29'), true);
});

// =====================================================================
// Criterium 14: IBAN mod-97 en btw-id
// =====================================================================
describe('IBAN en btw-id (criterium 14)', () => {
  test('IBAN: mod-97 klopt, NL en EU-landcodes; spaties en kleine letters mogen', () => {
    const nl = maakIban('NL', 'TEST' + '0123456789');
    assert.equal(geldigIban(nl), true);
    assert.equal(geldigIban(toonIban(nl).toLowerCase()), true);
    assert.equal(geldigIban(maakIban('BE', '0'.repeat(11) + '7')), true);
    assert.equal(geldigIban(maakIban('DE', '1'.repeat(18))), true);
  });
  test('IBAN: fout controlegetal, verkeerde lengte, niet-EU of onzin → ongeldig', () => {
    const nl = maakIban('NL', 'TEST' + '0123456789');
    const fout = nl.slice(0, 2) + String((Number(nl.slice(2, 4)) % 97) + 1).padStart(2, '0') + nl.slice(4);
    assert.equal(geldigIban(fout), false, 'ander controlegetal');
    assert.equal(geldigIban(nl.slice(0, -1)), false, 'te kort');
    assert.equal(geldigIban('NL00TEST0000000000'), false, 'het testnummer is geen geldig IBAN');
    assert.equal(geldigIban(maakIban('GB', 'TEST' + '0'.repeat(14))), false, 'niet in de EU');
    assert.equal(geldigIban(maakIban('CH', '0'.repeat(17))), false, 'niet in de EU');
    assert.equal(geldigIban(maakIban('NL', '1234' + '0123456789')), false, 'NL: vier letters voor de bank');
    for (const x of ['', 'NL', 'onzin', '123']) assert.equal(geldigIban(x), false, x);
  });
  test('btw-id: NL + 9 cijfers + B + 2 cijfers', () => {
    assert.equal(geldigBtwId('NL000000000B00'), true);
    assert.equal(geldigBtwId('nl 0000.00000 b00'), true, 'spaties, punten en kleine letters');
    for (const x of ['NL00000000B00', 'NL0000000000B00', 'NL000000000X00', 'BE000000000B00', 'NL000000000B0', '']) assert.equal(geldigBtwId(x), false, x);
  });
  test('instellingen: fout → melding bij het veld en niets opgeslagen', async () => {
    const { fouten } = controleerInstellingen({ ...TEST_INSTELLINGEN, iban: 'NL00TEST0000000000', btw_id: 'NL123', kvk: '12', betaaltermijn_dagen: '0' });
    assert.deepEqual(Object.keys(fouten).sort(), ['betaaltermijn_dagen', 'btw_id', 'iban', 'kvk']);
    const opslag = maakTestOpslag({ leeg: true, zonderInstellingen: true });
    const r = await jsonVan(await vraag(opslag, '/api/beheer/instellingen', { methode: 'PUT', body: { ...TEST_INSTELLINGEN, iban: 'NL00TEST0000000000' } }));
    assert.equal(r.status, 422);
    assert.ok(r.data.velden.iban);
    assert.equal((await opslag.instellingen()).iban, '', 'niets opgeslagen');
    const goed = await jsonVan(await vraag(opslag, '/api/beheer/instellingen', { methode: 'PUT', body: { ...TEST_INSTELLINGEN, iban: toonIban(maakIban('NL', 'TEST0123456789')).toLowerCase(), btw_id: 'nl000000000b00' } }));
    assert.equal(goed.status, 200, JSON.stringify(goed.data));
    assert.equal(goed.data.instellingen.iban, maakIban('NL', 'TEST0123456789'), 'opgeslagen zonder spaties, in hoofdletters');
    assert.equal(goed.data.instellingen.btw_id, 'NL000000000B00');
    assert.equal(goed.data.compleet, true);
  });
});

// =====================================================================
// Criterium 14: tekst wordt letterlijk getoond (escapen)
// =====================================================================
test('printweergave escapet tekst: <script> en " komen letterlijk in beeld (criterium 14)', () => {
  const kwaad = '<script>alert("x")</script> "Box" & \'zo\'';
  const html = printHtml({
    id: 1, status: 'definitief', soort: 'factuur', nummer: '2027-001', uitgiftedatum: '2027-01-04', vervaldatum: '2027-02-03', leverdatum: '',
    titel: kwaad, opmerkingen: kwaad, reden_nul: '', betaallink: 'https://betalen.voorbeeld.test/?a="1"&b=<2>', al_betaald_cent: 0,
    regels: [{ omschrijving: kwaad, aantal: 1, prijs_cent: 3500, tarief: 21 }],
  }, { naam: kwaad, straat: 'Teststraat 1', postcode: '1234 AB', plaats: 'Voorbeelddorp' }, { ...TEST_INSTELLINGEN, bedrijfsnaam: kwaad });
  assert.doesNotMatch(html, /<script>alert/);
  assert.doesNotMatch(html, /"Box"/);
  assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt; &quot;Box&quot; &amp; &#39;zo&#39;/);
  assert.match(html, /https:\/\/betalen\.voorbeeld\.test\/\?a=&quot;1&quot;&amp;b=&lt;2&gt;/);
  assert.equal((html.match(/<script /g) || []).length, 1, 'alleen het eigen print.js');
  assert.match(html, /<script src="\/beheer\/print\.js" defer><\/script>/);
  assert.doesNotMatch(html, /\sstyle=|<style|\son[a-z]+=/i, 'geen inline stijl of event-attributen (CSP)');
  assert.equal(esc('<"\'&>'), '&lt;&quot;&#39;&amp;&gt;');
});

test('printweergave: inhoud en volgorde (criteria 21–23, O15–O17)', () => {
  const f = { id: 7, status: 'definitief', soort: 'factuur', nummer: '2027-003', uitgiftedatum: '2027-01-04', vervaldatum: '2027-02-03', leverdatum: '2027-01-11',
    titel: 'Kraamcadeau', opmerkingen: 'Testopmerking', reden_nul: 'Testreden', betaallink: 'https://betalen.voorbeeld.test/123', al_betaald_cent: 1000,
    regels: [{ omschrijving: 'Box', aantal: 1, prijs_cent: 3500, tarief: 21 }, { omschrijving: 'Iets', aantal: 1, prijs_cent: 1000, tarief: 0 }] };
  const k = { naam: 'Testklant Jansen', straat: 'Teststraat 1', postcode: '1234 AB', plaats: 'Voorbeelddorp', land: 'Nederland', verzend_straat: 'Andere 2', verzend_postcode: '2345 BC', verzend_plaats: 'Elders' };
  const html = printHtml(f, k, TEST_INSTELLINGEN);
  assert.match(html, /<title>Factuur 2027-003 LUX mini<\/title>/);
  const volgorde = ['logo-luxmini-donker-print.png', '<h1>Factuur</h1>', '2027-003', '<h2>Van</h2>', 'KvK 78234654', 'Btw-id NL000000000B00', '<h2>Aan</h2>', 'Testklant Jansen', 'Verzendadres',
    'Factuurdatum', '04-01-2027', 'Vervaldatum', '03-02-2027', 'Leverdatum', '11-01-2027', 'class="titel">Kraamcadeau', 'Omschrijving', 'Prijs excl. btw', 'Prijs incl. btw', 'Box', '€ 28,93', '€ 35,00',
    'Betalen', 'NL00 TEST 0000 0000 00', 'Test Tenaamstelling', '<dt>Omschrijving</dt><dd>2027-003', 'https://betalen.voorbeeld.test/123', 'Graag betalen binnen 30 dagen o.v.v. het factuurnummer.',
    'Bedrag excl. btw 21 %', 'Btw 21 %', 'Totaal incl. btw', 'Al betaald', 'Nog te betalen', 'Reden 0 % btw', 'Testreden', 'Opmerkingen', 'Testopmerking'];
  let plek = -1;
  for (const stuk of volgorde) {
    const i = html.indexOf(stuk, plek + 1);
    assert.ok(i > plek, `"${stuk}" staat op de verwachte plek`);
    plek = i;
  }
  assert.doesNotMatch(html, /#0000|#20/, 'geen # voor het nummer');
  assert.doesNotMatch(html, /Nederland/, 'land alleen als het anders is');
  // zonder al betaald: geen regel "Al betaald € 0,00"
  assert.doesNotMatch(printHtml({ ...f, al_betaald_cent: 0 }, k, TEST_INSTELLINGEN), /Al betaald/);
  // concept: kader, geen nummer, "(nummer volgt)"
  const concept = printHtml({ ...f, status: 'concept', nummer: null }, k, TEST_INSTELLINGEN);
  assert.match(concept, /Concept, geen geldige factuur/);
  assert.match(concept, /\(nummer volgt\)/);
  assert.doesNotMatch(concept, /2027-003/);
  assert.equal(documentTitel({ status: 'concept', soort: 'factuur' }), 'Concept factuur LUX mini');
  // credit: geen betaalblok, verwijzing, minbedragen
  const credit = printHtml({ ...f, soort: 'credit', nummer: '2027-004', credit_bij_nummer: '2027-003', credit_bij_datum: '2027-01-04', vervaldatum: '', al_betaald_cent: 0,
    regels: f.regels.map((r) => ({ ...r, prijs_cent: -r.prijs_cent })) }, k, TEST_INSTELLINGEN);
  assert.match(credit, /<title>Creditfactuur 2027-004 LUX mini<\/title>/);
  assert.match(credit, /Bij factuur 2027-003 van 4 januari 2027/);
  assert.match(credit, /Totaal creditfactuur<\/th><td>\u2212 € 45,00/);
  assert.doesNotMatch(credit, /Betalen|IBAN|Graag betalen|Vervaldatum/);
});

// =====================================================================
// W10 (ronde 2): eenheidsprijs exclusief btw per regel; paginavoet vanaf pagina 2; printlogo
// =====================================================================
test('W10: prijs per stuk excl. btw per regel, afgerond zoals de btw; de totalen per tarief blijven leidend', () => {
  assert.equal(prijsExcl(3500, 21), 2893);
  assert.equal(prijsExcl(1090, 9), 1000);
  assert.equal(prijsExcl(995, 21), 822);
  assert.equal(prijsExcl(-500, 21), -413);
  assert.equal(prijsExcl(1250, 0), 1250);
  // per stuk afgerond kan afwijken van het totaal per tarief: de totalen volgen criterium 6
  const t = berekenTotalen([{ aantal: 2, prijs_cent: 100, tarief: 21 }]);
  assert.equal(2 * prijsExcl(100, 21), 166);
  assert.equal(t.excl, 165, 'totaal excl. per tarief blijft leidend');
  const html = printHtml({ id: 1, status: 'definitief', soort: 'factuur', nummer: '2027-001', uitgiftedatum: '2027-01-04', vervaldatum: '2027-02-03', leverdatum: '', titel: '', opmerkingen: '', reden_nul: '', betaallink: '', al_betaald_cent: 0,
    regels: [{ omschrijving: 'Box', aantal: 2, prijs_cent: 995, tarief: 21 }] }, { naam: 'Testklant' }, TEST_INSTELLINGEN);
  assert.match(html, /<th scope="col" class="n kol">Prijs excl\. btw<\/th><th scope="col" class="n kol">Prijs incl\. btw<\/th>/);
  assert.match(html, /<td class="n kol">€ 8,22<\/td><td class="n kol">€ 9,95<\/td>/);
  assert.match(html, /2 × € 9,95 \(excl\. € 8,22\) · 21 %/);
  assert.match(html, /src="\/beheer\/logo-luxmini-donker-print\.png"/);
  assert.match(html, /<link rel="stylesheet" href="\/beheer\/print\/1\/pagina\.css" media="print">/);
});

test('paginavoet vanaf pagina 2: "Factuur 2027-003 · pagina X van Y" in het @page-margevak', () => {
  const css = paginaCss({ status: 'definitief', soort: 'factuur', nummer: '2027-003' });
  assert.match(css, /@page \{ @bottom-right \{ content: "Factuur 2027-003 \\00B7  pagina " counter\(page\) " van " counter\(pages\)/);
  assert.match(css, /@page :first \{ @bottom-right \{ content: none; \} \}/);
  assert.match(paginaCss({ status: 'concept', soort: 'factuur' }), /"Concept factuur /);
  assert.match(paginaCss({ status: 'definitief', soort: 'credit', nummer: '2027-004' }), /"Creditfactuur 2027-004 /);
  assert.doesNotMatch(paginaCss({ status: 'definitief', soort: 'factuur', nummer: '2027-1"}*{x' }), /"\}\*\{/, 'geen CSS-injectie');
});

test('printlogo: eigen bestand alleen voor de printweergave, minstens 300 dpi op 32 mm', () => {
  const png = readFileSync(new URL('../public/beheer/logo-luxmini-donker-print.png', import.meta.url));
  assert.equal(png.toString('latin1', 1, 4), 'PNG');
  const breedte = png.readUInt32BE(16);
  assert.ok(breedte >= Math.ceil(32 / 25.4 * 300), `breed genoeg voor 300 dpi (${breedte} px)`);
  assert.doesNotMatch(png.toString('latin1'), /eXIf|Exif/, 'zonder EXIF');
  assert.doesNotMatch(lees('public/beheer/facturen.js') + lees('public/beheer/index.html'), /logo-luxmini-donker-print/, 'niet op het scherm van beheer');
});

// =====================================================================
// Criterium 24: snel invullen uit één bron (src/formulier.js)
// =====================================================================
test('snel invullen: formaten, thema\'s en maten komen uit src/formulier.js (criterium 24)', () => {
  const s = snelInvullen();
  assert.deepEqual(s.formaten.map((f) => f.formaat), FORMATEN);
  assert.deepEqual(s.formaten.map((f) => f.prijs_cent), [3500, 5000, 6500, 8000]);
  assert.deepEqual(s.formaten[0].inhoud, ['knuffel', 'swaddle', 'broekje']);
  assert.deepEqual(s.formaten.map((f) => f.inhoud), FORMATEN.map((f) => FORMAAT_INHOUD[f]));
  assert.equal(s.themas.length, THEMAS.length);
  assert.ok(s.themas.includes('Vos'));
  assert.ok(!s.themas.includes(EIGEN_STOF));
  assert.deepEqual(s.maten, MATEN.box_maat);
  // geen tweede lijst in het beheerscherm
  const js = lees('public/beheer/facturen.js');
  assert.doesNotMatch(js, /'Giraf'|'Wilgentakjes'|'swaddle'/);
});

// =====================================================================
// Criterium 1: migratie 0002
// =====================================================================
describe('migratie 0002 (criterium 1)', { skip: zonderSqlite }, () => {
  test('tabellen en kolommen; geen gegevens in het bestand; 0001 ongewijzigd', () => {
    const { db } = maakD1();
    const kol = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((k) => k.name);
    for (const k of ['bedrijfsnaam', 'straat', 'postcode', 'plaats', 'email', 'telefoon', 'kvk', 'btw_id', 'iban', 'tenaamstelling', 'betaaltermijn_dagen', 'gewijzigd_door', 'gewijzigd_op']) assert.ok(kol('instellingen').includes(k), `instellingen.${k}`);
    for (const k of ['naam', 'email', 'telefoon', 'straat', 'postcode', 'plaats', 'verzend_straat', 'verzend_postcode', 'verzend_plaats', 'aangemaakt_door', 'aangemaakt_op', 'gewijzigd_door', 'gewijzigd_op']) assert.ok(kol('klanten').includes(k), `klanten.${k}`);
    for (const k of ['status', 'nummer', 'soort', 'credit_bij_nummer', 'titel', 'uitgiftedatum', 'vervaldatum', 'leverdatum', 'opmerkingen', 'betaallink', 'al_betaald_cent', 'betaald_op', 'klant_kopie', 'bedrijf_kopie', 'versie', 'boeking_id']) assert.ok(kol('facturen').includes(k), `facturen.${k}`);
    assert.deepEqual(kol('factuurregels'), ['factuur_id', 'volgorde', 'omschrijving', 'aantal', 'prijs_cent', 'tarief']);
    assert.doesNotMatch(lees('migrations/0002_facturen.sql').replace(/--.*$/gm, ''), /^\s*INSERT\s+INTO/im, 'geen gegevens');
    assert.match(lees('migrations/0001_beheer.sql'), /^-- Beheer LUX mini: basis van de administratie/);
    assert.deepEqual(readdirSync(new URL('../migrations/', import.meta.url)).sort(), ['0001_beheer.sql', '0002_facturen.sql', '0003_kas.sql']);
  });
  test('database bewaakt: tarief 21/9/0, aantal 1–999, nummer UNIQUE, definitief niet wijzigen of verwijderen', async () => {
    const { db, opslag } = await d1Opslag();
    const klant = await opslag.nieuweKlant({ naam: 'Testklant', straat: 'x', postcode: 'x', plaats: 'x', land: 'Nederland' }, 'x');
    const id = await opslag.nieuweFactuur({ klant_id: klant, titel: '', uitgiftedatum: '2027-01-04', vervaldatum: '2027-02-03', leverdatum: '', opmerkingen: '', reden_nul: '', betaallink: '', regels: [{ omschrijving: 'a', aantal: 1, prijs_cent: 100, tarief: 21 }] }, 'x');
    assert.throws(() => db.prepare('INSERT INTO factuurregels VALUES (?, 5, ?, 1, 100, 6)').run(id, 'x'), undefined, 'tarief 6 mag niet');
    assert.throws(() => db.prepare('INSERT INTO factuurregels VALUES (?, 5, ?, 1000, 100, 21)').run(id, 'x'), undefined, 'aantal 1000 mag niet');
    const uit = await opslag.maakDefinitief(id, 1, { jaar: 2027, klant_kopie: { naam: 'Testklant' }, bedrijf_kopie: { iban: 'NL00TEST0000000000' } }, 'x');
    assert.deepEqual(uit, { uitkomst: 'ok', nummer: '2027-001' });
    assert.throws(() => db.prepare("UPDATE facturen SET titel = 'anders' WHERE id = ?").run(id), /definitief/);
    assert.throws(() => db.prepare('DELETE FROM facturen WHERE id = ?').run(id), /definitief/);
    assert.throws(() => db.prepare('DELETE FROM factuurregels WHERE factuur_id = ?').run(id), /definitief/);
    assert.throws(() => db.prepare('UPDATE factuurregels SET prijs_cent = 1 WHERE factuur_id = ?').run(id), /definitief/);
    db.prepare('UPDATE facturen SET al_betaald_cent = 100, betaald_op = ? WHERE id = ?').run('2027-01-05', id); // betaling mag wel
    const id2 = await opslag.nieuweFactuur({ klant_id: klant, titel: '', uitgiftedatum: '2027-01-04', vervaldatum: '', leverdatum: '', opmerkingen: '', reden_nul: '', betaallink: '', regels: [] }, 'x');
    assert.throws(() => db.prepare("UPDATE facturen SET status = 'definitief', nummer = '2027-001', nummer_jaar = 2027, volgnummer = 9, klant_kopie = '{}', bedrijf_kopie = '{}' WHERE id = ?").run(id2), /UNIQUE/);
  });
});

// =====================================================================
// Criteria 2–4, 9, 10, 15: nummering, gelijktijdig, 409, creditfactuur — op beide opslagen
// =====================================================================
for (const [naam, maak, skip] of OPSLAGEN) {
  describe(`nummering en definitief: ${naam}`, { skip }, () => {
    test('nummer pas bij definitief; een verwijderd concept laat geen gat', async () => {
      const { opslag } = await maak();
      if (naam.startsWith('geheugen')) await opslag.bewaarInstellingen({ ...TEST_INSTELLINGEN }, 'x');
      const k = await nieuweKlant(opslag);
      const a = await nieuwConcept(opslag, k);
      assert.equal(a.nummer, null);
      const weg = await nieuwConcept(opslag, k);
      assert.equal((await vraag(opslag, `/api/beheer/facturen/${weg.id}`, { methode: 'DELETE' })).status, 200);
      const b = await nieuwConcept(opslag, k);
      const ra = await jsonVan(await vraag(opslag, `/api/beheer/facturen/${a.id}/definitief`, { methode: 'POST', body: { versie: a.versie } }));
      const rb = await jsonVan(await vraag(opslag, `/api/beheer/facturen/${b.id}/definitief`, { methode: 'POST', body: { versie: b.versie } }));
      assert.equal(ra.data.nummer, '2027-001', JSON.stringify(ra.data));
      assert.equal(rb.data.nummer, '2027-002');
      // nieuw jaar = nieuwe reeks
      const c = await nieuwConcept(opslag, k, { uitgiftedatum: '2028-01-02', vervaldatum: '2028-02-01' });
      assert.equal((await jsonVan(await vraag(opslag, `/api/beheer/facturen/${c.id}/definitief`, { methode: 'POST', body: { versie: c.versie } }))).data.nummer, '2028-001');
    });

    test('20 concepten tegelijk definitief: 20 verschillende, opeenvolgende nummers zonder gat', async () => {
      const { opslag } = await maak();
      if (naam.startsWith('geheugen')) await opslag.bewaarInstellingen({ ...TEST_INSTELLINGEN }, 'x');
      const k = await nieuweKlant(opslag);
      const concepten = [];
      for (let i = 0; i < 20; i++) concepten.push(await nieuwConcept(opslag, k));
      const uit = await Promise.all(concepten.map((c) => vraag(opslag, `/api/beheer/facturen/${c.id}/definitief`, { methode: 'POST', body: { versie: c.versie } }).then(jsonVan)));
      assert.deepEqual(uit.map((u) => u.status), Array(20).fill(200));
      const nummers = uit.map((u) => u.data.nummer).sort();
      assert.deepEqual(nummers, Array.from({ length: 20 }, (_, i) => factuurnummer(2027, i + 1)));
      // tegelijk dezelfde factuur twee keer: één nummer, de ander 409
      const d = await nieuwConcept(opslag, k);
      const dubbel = await Promise.all([1, 2].map(() => vraag(opslag, `/api/beheer/facturen/${d.id}/definitief`, { methode: 'POST', body: { versie: d.versie } }).then(jsonVan)));
      assert.deepEqual(dubbel.map((u) => u.status).sort(), [200, 409]);
      assert.equal(dubbel.find((u) => u.status === 200).data.nummer, '2027-021');
      // opnieuw definitief maken: 409 en geen nieuw nummer
      const nogmaals = await jsonVan(await vraag(opslag, `/api/beheer/facturen/${d.id}/definitief`, { methode: 'POST', body: { versie: 2 } }));
      assert.equal(nogmaals.status, 409);
      assert.match(nogmaals.data.fout, /al definitief/);
      const e = await nieuwConcept(opslag, k);
      assert.equal((await jsonVan(await vraag(opslag, `/api/beheer/facturen/${e.id}/definitief`, { methode: 'POST', body: { versie: e.versie } }))).data.nummer, '2027-022', 'geen gat door de 409');
    });

    test('na definitief: PUT, PATCH en DELETE 409; alleen de betaling verandert nog (criterium 9)', async () => {
      const { opslag } = await maak();
      if (naam.startsWith('geheugen')) await opslag.bewaarInstellingen({ ...TEST_INSTELLINGEN }, 'x');
      const k = await nieuweKlant(opslag);
      const c = await nieuwConcept(opslag, k);
      const def = await jsonVan(await vraag(opslag, `/api/beheer/facturen/${c.id}/definitief`, { methode: 'POST', body: { versie: c.versie } }));
      const versie = def.data.factuur.versie;
      for (const methode of ['PUT', 'PATCH', 'DELETE']) {
        const r = await jsonVan(await vraag(opslag, `/api/beheer/facturen/${c.id}`, { methode, body: methode === 'DELETE' ? undefined : { klant_id: k, titel: 'anders', versie, regels: [] } }));
        assert.equal(r.status, 409, methode);
        assert.match(r.data.fout, /definitieve factuur/i, methode);
      }
      const nu = await opslag.factuur(c.id);
      assert.equal(nu.titel, '');
      assert.equal(nu.regels.length, 1);
      // kopie blijft vast, ook als de klant later verandert
      // sinds K1 (brief 2026-12-30-beheer-klanten) moet de versie mee; de wijziging moet echt slagen
      const gewijzigd = await jsonVan(await vraag(opslag, `/api/beheer/klanten/${k}`, { methode: 'PUT', body: { naam: 'Andere naam', straat: 'Ander 9', postcode: '9999 ZZ', plaats: 'Elders', versie: (await opslag.klant(k)).versie } }));
      assert.equal(gewijzigd.status, 200, JSON.stringify(gewijzigd.data));
      const print = await (await vraag(opslag, `/beheer/print/${c.id}`)).text();
      assert.match(print, /Testklant Nummer/);
      assert.doesNotMatch(print, /Andere naam/);
      // betaling
      const te = await jsonVan(await vraag(opslag, `/api/beheer/facturen/${c.id}/betaling`, { methode: 'PATCH', body: { al_betaald: '40,00', betaald_op: '2027-01-10', versie } }));
      assert.equal(te.status, 422, 'meer dan het totaal');
      const bet = await jsonVan(await vraag(opslag, `/api/beheer/facturen/${c.id}/betaling`, { methode: 'PATCH', body: { al_betaald: '35,00', betaald_op: '2027-01-10', versie } }));
      assert.equal(bet.status, 200, JSON.stringify(bet.data));
      assert.equal(bet.data.factuur.weergave, 'betaald');
      assert.equal(bet.data.factuur.betaling_door, 'schrijver@voorbeeld.test');
      assert.ok(bet.data.factuur.betaling_vastgelegd_op);
      const oud = await jsonVan(await vraag(opslag, `/api/beheer/facturen/${c.id}/betaling`, { methode: 'PATCH', body: { al_betaald: '35,00', betaald_op: '2027-01-10', versie } }));
      assert.equal(oud.status, 409, 'verouderde versie');
    });

    test('concept met een verouderde versie: 409 met uitleg (criterium 15)', async () => {
      const { opslag } = await maak();
      const k = await nieuweKlant(opslag);
      const c = await nieuwConcept(opslag, k);
      const body = { klant_id: k, uitgiftedatum: '2027-01-04', vervaldatum: '2027-02-03', regels: [{ omschrijving: 'Eerste', aantal: '1', prijs: '10', tarief: 21 }], versie: c.versie };
      const [een, twee] = await Promise.all([1, 2].map((n) => vraag(opslag, `/api/beheer/facturen/${c.id}`, { methode: 'PUT', body: { ...body, regels: [{ omschrijving: `Versie ${n}`, aantal: '1', prijs: String(n), tarief: 21 }] } }).then(jsonVan)));
      assert.deepEqual([een.status, twee.status].sort(), [200, 409]);
      assert.match((een.status === 409 ? een : twee).data.fout, /intussen gewijzigd/);
      const nu = await opslag.factuur(c.id);
      const winnaar = een.status === 200 ? 'Versie 1' : 'Versie 2';
      assert.deepEqual(nu.regels.map((r) => r.omschrijving), [winnaar], 'de regels van de verliezer zijn niet opgeslagen');
    });

    test('creditfactuur: zelfde regels met minbedragen, verwijzing, eigen nummer uit dezelfde reeks (criterium 10)', async () => {
      const { opslag } = await maak();
      if (naam.startsWith('geheugen')) await opslag.bewaarInstellingen({ ...TEST_INSTELLINGEN }, 'x');
      const k = await nieuweKlant(opslag);
      const c = await nieuwConcept(opslag, k, { regels: [{ omschrijving: 'Box', aantal: '1', prijs: '35', tarief: 21 }, { omschrijving: 'Iets', aantal: '2', prijs: '10,90', tarief: 9 }, { omschrijving: 'Korting', aantal: '1', prijs: '-5', tarief: 21 }] });
      assert.equal((await jsonVan(await vraag(opslag, `/api/beheer/facturen/${c.id}/credit`, { methode: 'POST', body: {} }))).status, 409, 'niet bij een concept');
      const def = await jsonVan(await vraag(opslag, `/api/beheer/facturen/${c.id}/definitief`, { methode: 'POST', body: { versie: c.versie } }));
      const cr = await jsonVan(await vraag(opslag, `/api/beheer/facturen/${c.id}/credit`, { methode: 'POST', body: {} }));
      assert.equal(cr.status, 201);
      const credit = cr.data.factuur;
      assert.equal(credit.soort, 'credit');
      assert.equal(credit.status, 'concept');
      assert.equal(credit.credit_bij_nummer, def.data.nummer);
      assert.deepEqual(credit.regels.map((r) => r.prijs_cent), [-3500, -1090, 500]);
      assert.equal(credit.totalen.totaal, -def.data.factuur.totalen.totaal);
      assert.deepEqual(credit.totalen.perTarief.map((p) => p.btw), def.data.factuur.totalen.perTarief.map((p) => -p.btw), 'btw precies het tegendeel');
      assert.equal((await jsonVan(await vraag(opslag, `/api/beheer/facturen/${c.id}/credit`, { methode: 'POST', body: {} }))).status, 409, 'maar één creditfactuur');
      assert.equal(credit.uitgiftedatum, (await jsonVan(await vraag(opslag, '/api/beheer/facturen'))).data.vandaag, 'creditconcept krijgt de datum van vandaag');
      assert.equal(credit.vervaldatum, '', 'een creditfactuur heeft geen vervaldatum');
      // het creditconcept is te wijzigen zoals elk concept (hier de datum, zodat hij in de reeks van 2027 valt)
      const gewijzigd = await jsonVan(await vraag(opslag, `/api/beheer/facturen/${credit.id}`, { methode: 'PUT', body: {
        klant_id: k, uitgiftedatum: '2027-01-05', vervaldatum: '2027-02-04', versie: credit.versie,
        regels: credit.regels.map((r) => ({ omschrijving: r.omschrijving, aantal: String(r.aantal), prijs: String(r.prijs_cent / 100).replace('.', ','), tarief: r.tarief })) } }));
      assert.equal(gewijzigd.status, 200, JSON.stringify(gewijzigd.data));
      assert.equal(gewijzigd.data.factuur.vervaldatum, '', 'ook na wijzigen geen vervaldatum');
      assert.equal(gewijzigd.data.factuur.soort, 'credit');
      const cdef = await jsonVan(await vraag(opslag, `/api/beheer/facturen/${credit.id}/definitief`, { methode: 'POST', body: { versie: gewijzigd.data.factuur.versie } }));
      assert.equal(cdef.status, 200, JSON.stringify(cdef.data));
      assert.equal(cdef.data.nummer, '2027-002', 'eigen nummer uit dezelfde reeks');
      const print = await (await vraag(opslag, `/beheer/print/${credit.id}`)).text();
      assert.match(print, /<title>Creditfactuur 2027-002 LUX mini<\/title>/);
      assert.match(print, new RegExp(`Bij factuur ${def.data.nummer} van 4 januari 2027`));
      assert.doesNotMatch(print, /IBAN|Graag betalen/);
      const lijst = await jsonVan(await vraag(opslag, '/api/beheer/facturen'));
      assert.equal(lijst.data.facturen.find((f) => f.id === credit.id).weergave, 'credit');
    });

    test('creditconcept: klant ligt vast en per tarief nooit meer crediteren dan op de factuur (ronde 2)', async () => {
      const { opslag } = await maak();
      if (naam.startsWith('geheugen')) await opslag.bewaarInstellingen({ ...TEST_INSTELLINGEN }, 'x');
      const k = await nieuweKlant(opslag);
      const ander = await nieuweKlant(opslag, { naam: 'Andere testklant' });
      const c = await nieuwConcept(opslag, k, { regels: [{ omschrijving: 'Box', aantal: '1', prijs: '35', tarief: 21 }, { omschrijving: 'Iets', aantal: '1', prijs: '10,90', tarief: 9 }] });
      const def = await jsonVan(await vraag(opslag, `/api/beheer/facturen/${c.id}/definitief`, { methode: 'POST', body: { versie: c.versie } }));
      const credit = (await jsonVan(await vraag(opslag, `/api/beheer/facturen/${c.id}/credit`, { methode: 'POST', body: {} }))).data.factuur;
      const body = (regels, klant_id = k) => ({ klant_id, uitgiftedatum: '2027-01-05', versie: credit.versie, regels });
      const zet = async (b) => jsonVan(await vraag(opslag, `/api/beheer/facturen/${credit.id}`, { methode: 'PUT', body: b }));
      // andere klant: 422
      let r = await zet(body([{ omschrijving: 'Box', aantal: '1', prijs: '-35', tarief: 21 }], ander));
      assert.equal(r.status, 422);
      assert.match(r.data.velden.klant, /ligt vast/);
      // meer dan het origineel met 21 %: 422
      r = await zet(body([{ omschrijving: 'Box', aantal: '2', prijs: '-35', tarief: 21 }]));
      assert.equal(r.status, 422);
      assert.match(r.data.velden.totaal, /21 %.*meer dan de € 35,00/);
      // een tarief dat niet op de factuur stond: 422
      r = await zet(body([{ omschrijving: 'Box', aantal: '1', prijs: '-1', tarief: 0 }]));
      assert.equal(r.status, 422);
      // een plusbedrag per tarief: 422
      r = await zet(body([{ omschrijving: 'Box', aantal: '1', prijs: '5', tarief: 21 }]));
      assert.equal(r.status, 422);
      assert.match(r.data.velden.totaal, /plusbedrag/);
      // deel crediteren mag
      r = await zet(body([{ omschrijving: 'Box', aantal: '1', prijs: '-20', tarief: 21 }]));
      assert.equal(r.status, 200, JSON.stringify(r.data));
      // de klantgegevens wijzigen verandert de creditfactuur niet: hij krijgt de kopie van het origineel
      // sinds K1 moet de versie mee; de wijziging moet echt slagen
      const gewijzigd = await jsonVan(await vraag(opslag, `/api/beheer/klanten/${k}`, { methode: 'PUT', body: { naam: 'Nieuwe naam', straat: 'Ander 9', postcode: '9999 ZZ', plaats: 'Elders', versie: (await opslag.klant(k)).versie } }));
      assert.equal(gewijzigd.status, 200, JSON.stringify(gewijzigd.data));
      assert.equal(r.data.factuur.klant.naam, 'Testklant Nummer');
      const d = await jsonVan(await vraag(opslag, `/api/beheer/facturen/${credit.id}/definitief`, { methode: 'POST', body: { versie: r.data.factuur.versie } }));
      assert.equal(d.status, 200, JSON.stringify(d.data));
      assert.equal(d.data.factuur.klant.naam, 'Testklant Nummer');
      assert.equal(d.data.factuur.klant.straat, 'Teststraat 1');
      assert.ok(def.data.nummer);
    });

    test('creditfactuur definitief maken controleert het bedrag ook (als de opslag al te veel bevat)', async () => {
      const { opslag } = await maak();
      if (naam.startsWith('geheugen')) await opslag.bewaarInstellingen({ ...TEST_INSTELLINGEN }, 'x');
      const k = await nieuweKlant(opslag);
      const c = await nieuwConcept(opslag, k);
      await vraag(opslag, `/api/beheer/facturen/${c.id}/definitief`, { methode: 'POST', body: { versie: c.versie } });
      const credit = (await jsonVan(await vraag(opslag, `/api/beheer/facturen/${c.id}/credit`, { methode: 'POST', body: {} }))).data.factuur;
      // buiten de API om te veel regels in de opslag (alsof een oude versie dat toeliet)
      const f = await opslag.factuur(credit.id);
      await opslag.wijzigFactuur(credit.id, { ...f, regels: [...f.regels, { omschrijving: 'Extra', aantal: 1, prijs_cent: -100, tarief: 21 }] }, f.versie, 'x');
      const nu = await opslag.factuur(credit.id);
      const d = await jsonVan(await vraag(opslag, `/api/beheer/facturen/${credit.id}/definitief`, { methode: 'POST', body: { versie: nu.versie } }));
      assert.equal(d.status, 422);
      assert.ok(d.data.velden.totaal);
    });
  });
}

// =====================================================================
// Criterium 13: validatie bij definitief maken (in de Worker)
// =====================================================================
describe('validatie (criteria 7, 11, 13, 15)', () => {
  const opzet = async (zonderInstellingen = false) => {
    const opslag = maakTestOpslag({ leeg: true, zonderInstellingen });
    const k = await nieuweKlant(opslag);
    return { opslag, k };
  };
  const definitief = async (opslag, f) => jsonVan(await vraag(opslag, `/api/beheer/facturen/${f.id}/definitief`, { methode: 'POST', body: { versie: f.versie } }));

  test('concept opslaan vraagt alleen een klant met naam', async () => {
    const opslag = maakTestOpslag({ leeg: true });
    const zonder = await jsonVan(await vraag(opslag, '/api/beheer/facturen', { methode: 'POST', body: { regels: [] } }));
    assert.equal(zonder.status, 422);
    assert.ok(zonder.data.velden.klant);
    assert.equal((await jsonVan(await vraag(opslag, '/api/beheer/klanten', { methode: 'POST', body: { naam: '' } }))).data.velden.naam.length > 0, true);
    const k = (await jsonVan(await vraag(opslag, '/api/beheer/klanten', { methode: 'POST', body: { naam: 'Alleen een naam' } }))).data.klant.id;
    const leeg = await jsonVan(await vraag(opslag, '/api/beheer/facturen', { methode: 'POST', body: { klant_id: k, regels: [{ omschrijving: '', aantal: '', prijs: '' }] } }));
    assert.equal(leeg.status, 201, JSON.stringify(leeg.data));
  });

  test('zonder btw-id en IBAN: "Vul eerst je btw-id en IBAN in bij Instellingen."', async () => {
    const { opslag, k } = await opzet(true);
    const r = await definitief(opslag, await nieuwConcept(opslag, k));
    assert.equal(r.status, 422);
    assert.equal(r.data.instellingen_ontbreken, true);
    assert.equal(r.data.fout, 'Vul eerst je btw-id en IBAN in bij Instellingen.');
  });

  test('definitief vraagt adres, regels, omschrijving, prijs ≠ 0, datums en reden 0 %', async () => {
    const { opslag } = await opzet();
    const k = (await jsonVan(await vraag(opslag, '/api/beheer/klanten', { methode: 'POST', body: { naam: 'Zonder adres', email: 'twee@@voorbeeld.test' } }))).status;
    assert.equal(k, 422, 'e-mail met twee @');
    const kid = (await jsonVan(await vraag(opslag, '/api/beheer/klanten', { methode: 'POST', body: { naam: 'Zonder adres' } }))).data.klant.id;
    const f = await nieuwConcept(opslag, kid, { uitgiftedatum: '', vervaldatum: '', regels: [{ omschrijving: '', aantal: '1', prijs: '', tarief: 21 }, { omschrijving: 'Vrij', aantal: '1', prijs: '5', tarief: 0 }] });
    const r = await definitief(opslag, f);
    assert.equal(r.status, 422);
    for (const veld of ['klant.straat', 'klant.postcode', 'klant.plaats', 'regels.0.omschrijving', 'regels.0.prijs', 'uitgiftedatum', 'vervaldatum', 'reden_nul']) {
      assert.ok(r.data.velden[veld], `melding voor ${veld}`);
    }
    assert.match(r.data.velden['klant.straat'], /Dat moet op een definitieve factuur staan/);
    assert.match(r.data.velden['regels.0.prijs'], /bijvoorbeeld 35,00/);
    const leeg = await nieuwConcept(opslag, await nieuweKlant(opslag), { regels: [] });
    assert.ok((await definitief(opslag, leeg)).data.velden.regels, 'minstens één regel');
  });

  test('velden: aantal 1–999, prijs binnen ± € 10.000, tarief 21/9/0, vervaldatum niet vóór factuurdatum, lengtes, betaallink https', async () => {
    const { opslag, k } = await opzet();
    const r = await jsonVan(await vraag(opslag, '/api/beheer/facturen', { methode: 'POST', body: {
      klant_id: k, uitgiftedatum: '2027-02-10', vervaldatum: '2027-02-01', leverdatum: '2027-02-30', titel: 'x'.repeat(121), opmerkingen: 'x'.repeat(2001),
      betaallink: 'http://betalen.voorbeeld.test', al_betaald: '-3',
      regels: [{ omschrijving: 'x'.repeat(301), aantal: '1000', prijs: '10.000,01', tarief: 6 }, { omschrijving: 'a', aantal: '0', prijs: 'vijf', tarief: 21 }] } }));
    assert.equal(r.status, 422);
    for (const veld of ['vervaldatum', 'leverdatum', 'titel', 'opmerkingen', 'betaallink', 'al_betaald', 'regels.0.omschrijving', 'regels.0.aantal', 'regels.0.prijs', 'regels.0.tarief', 'regels.1.aantal', 'regels.1.prijs']) {
      assert.ok(r.data.velden[veld], `melding voor ${veld}`);
    }
    assert.equal((await opslag.facturen()).length, 0, 'niets opgeslagen');
    const lang = await jsonVan(await vraag(opslag, '/api/beheer/facturen', { methode: 'POST', body: { klant_id: k, betaallink: 'https://' + 'a'.repeat(300) } }));
    assert.ok(lang.data.velden.betaallink, 'betaallink max. 300 tekens');
  });

  test('korting groter dan de regels van dat tarief: fout, behalve op een creditfactuur (criterium 7); al betaald ≤ totaal', async () => {
    const { opslag, k } = await opzet();
    const f = await nieuwConcept(opslag, k, { regels: [{ omschrijving: 'Box', aantal: '1', prijs: '35', tarief: 21 }, { omschrijving: 'Korting', aantal: '1', prijs: '-5', tarief: 9 }] });
    const r = await definitief(opslag, f);
    assert.equal(r.status, 422);
    assert.match(r.data.velden.totaal, /9 %/);
    const g = await nieuwConcept(opslag, k, { al_betaald: '40' });
    assert.ok((await definitief(opslag, g)).data.velden.al_betaald);
    const h = await nieuwConcept(opslag, k, { regels: [{ omschrijving: 'Box', aantal: '1', prijs: '35', tarief: 21 }, { omschrijving: 'Korting', aantal: '1', prijs: '-5', tarief: 21 }] });
    const ok = await definitief(opslag, h);
    assert.equal(ok.status, 200);
    assert.equal(ok.data.factuur.totalen.totaal, 3000);
    assert.equal(ok.data.factuur.totalen.btw, 521);
  });

  test('klant: alleen de naam verplicht, e-mail met één @', () => {
    assert.deepEqual(controleerKlant({ naam: 'Testklant' }).fouten, {});
    assert.ok(controleerKlant({ naam: 'Testklant', email: 'a@b@voorbeeld.test' }).fouten.email);
    assert.equal(controleerKlant({ naam: '  Testklant  ', postcode: '1234 ab' }).klant.postcode, '1234 AB');
  });
});

// =====================================================================
// Criterium 16: rollen, 403 en 503 op elke nieuwe route
// =====================================================================
describe('rollen en toegang (criterium 16)', () => {
  const LEES = ['/api/beheer/facturen', '/api/beheer/facturen/2', '/api/beheer/klanten', '/api/beheer/klanten/1', '/api/beheer/instellingen', '/api/beheer/snelinvullen', '/beheer/print/2'];
  const SCHRIJF = [
    ['POST', '/api/beheer/facturen'], ['PUT', '/api/beheer/facturen/3'], ['PATCH', '/api/beheer/facturen/3'], ['DELETE', '/api/beheer/facturen/3'],
    ['POST', '/api/beheer/facturen/3/definitief'], ['PATCH', '/api/beheer/facturen/2/betaling'], ['POST', '/api/beheer/facturen/2/credit'],
    ['POST', '/api/beheer/klanten'], ['PUT', '/api/beheer/klanten/1'], ['DELETE', '/api/beheer/klanten/1'], ['PUT', '/api/beheer/instellingen'],
  ];

  test('zonder geldige inlog: 403 op elke nieuwe route, ook de printweergave, zonder gegevens', async () => {
    const opslag = maakTestOpslag();
    for (const pad of LEES) {
      const res = await vraag(opslag, pad, { rol: null });
      assert.equal(res.status, 403, pad);
      const tekst = await res.text();
      assert.doesNotMatch(tekst, /Testklant|NL00|€|@/, pad);
    }
    for (const [methode, pad] of SCHRIJF) assert.equal((await vraag(opslag, pad, { methode, body: {}, rol: null })).status, 403, `${methode} ${pad}`);
  });

  test('rol lezen: bekijken mag (ook de printweergave), elke schrijfactie 403', async () => {
    const opslag = maakTestOpslag();
    for (const pad of LEES) assert.equal((await vraag(opslag, pad, { rol: 'lezen' })).status, 200, pad);
    for (const [methode, pad] of SCHRIJF) assert.equal((await vraag(opslag, pad, { methode, body: {}, rol: 'lezen' })).status, 403, `${methode} ${pad}`);
    assert.equal((await opslag.facturen()).length, 3, 'niets veranderd');
  });

  test('schrijven zonder of met vreemde Origin: 403', async () => {
    const opslag = maakTestOpslag();
    for (const origin of [null, 'https://evil.example', 'https://www.luxmini.nl']) {
      for (const [methode, pad] of SCHRIJF) assert.equal((await vraag(opslag, pad, { methode, body: {}, origin })).status, 403, `${methode} ${pad} Origin ${origin}`);
    }
  });

  test('geldige inlog zonder opslag: 503 "Opslag nog niet ingesteld" op alle factuur-, klant- en instellingenroutes', async () => {
    for (const pad of LEES) {
      const res = await vraag(null, pad);
      assert.equal(res.status, 503, pad);
      if (pad.startsWith('/api/')) assert.equal((await res.json()).fout, 'Opslag nog niet ingesteld', pad);
      else assert.match(await res.text(), /de opslag is nog niet ingesteld/);
    }
    for (const [methode, pad] of SCHRIJF) assert.equal((await vraag(null, pad, { methode, body: {} })).status, 503, `${methode} ${pad}`);
  });

  test('headers R9 op de nieuwe routes en de printweergave', async () => {
    const opslag = maakTestOpslag();
    for (const pad of LEES) {
      const h = (await vraag(opslag, pad)).headers;
      assert.equal(h.get('cache-control'), 'no-store', pad);
      assert.equal(h.get('x-robots-tag'), 'noindex, nofollow', pad);
      assert.match(h.get('content-security-policy'), /default-src 'self'/, pad);
    }
  });
});

// =====================================================================
// Criterium 17: geen gegevens in logs
// =====================================================================
test('logs: geen namen, adressen, e-mail, telefoon, IBAN, btw-id, omschrijvingen of bedragen (criterium 17)', async () => {
  const regels = [];
  const oud = { log: console.log, warn: console.warn, error: console.error, info: console.info, debug: console.debug };
  for (const k of Object.keys(oud)) console[k] = (...a) => regels.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : String(x))).join(' '));
  const GEHEIM = { naam: 'Logtestklant Zwijgzaam', straat: 'Geheimstraat 77', postcode: '7777 ZZ', plaats: 'Stilstad', email: 'stil@voorbeeld.test', telefoon: '06 – 77 77 77 77' };
  const iban = maakIban('NL', 'TEST' + '7777777777');
  try {
    const opslag = maakTestOpslag({ leeg: true });
    await vraag(opslag, '/api/beheer/instellingen', { methode: 'PUT', body: { ...TEST_INSTELLINGEN, iban, btw_id: 'NL777777777B77' } });
    const k = (await jsonVan(await vraag(opslag, '/api/beheer/klanten', { methode: 'POST', body: GEHEIM }))).data.klant.id;
    const f = await nieuwConcept(opslag, k, { regels: [{ omschrijving: 'Geheime omschrijving', aantal: '3', prijs: '123,45', tarief: 21 }] });
    await vraag(opslag, `/api/beheer/facturen/${f.id}/definitief`, { methode: 'POST', body: { versie: f.versie } });
    await (await vraag(opslag, `/beheer/print/${f.id}`)).text();
    await vraag(opslag, `/api/beheer/facturen/${f.id}/betaling`, { methode: 'PATCH', body: { al_betaald: '370,35', betaald_op: '2027-01-10', versie: 2 } });
    await vraag(opslag, '/api/beheer/klanten', { methode: 'POST', body: { ...GEHEIM, email: 'fout@@voorbeeld.test' } });
    // een fout in de opslag: alleen een code en de route in de log
    const kapot = { ...opslag, factuur: async () => { throw new Error(`${GEHEIM.naam} ${iban} 123,45`); } };
    assert.equal((await vraag(kapot, `/api/beheer/facturen/${f.id}`)).status, 500);
    assert.equal((await vraag(kapot, `/beheer/print/${f.id}`)).status, 500);
  } finally { Object.assign(console, oud); }
  assert.ok(regels.length >= 2, 'de fouten zijn wel gelogd (met een code)');
  for (const r of regels) {
    for (const geheim of [...Object.values(GEHEIM), iban, 'NL777777777B77', 'Geheime omschrijving', '123,45', '370,35', '12345', '7777']) {
      assert.ok(!r.includes(geheim), `log bevat "${geheim}": ${r}`);
    }
    assert.match(r, /^beheer: [a-z-]+ \/[a-z/:]+$/, `alleen code en route: ${r}`);
  }
});

// =====================================================================
// Criterium 18: geen echte IBAN in de repository
// =====================================================================
test('repository: geen IBAN behalve NL00TEST0000000000 in src/, public/, tests/, docs/, migrations/ (criterium 18)', () => {
  const tekst = /\.(m?js|cjs|json|jsonc|html|css|md|sql|txt|py|sh|ya?ml|xml)$/;
  const gevonden = [];
  const loop = (map) => {
    for (const naam of readdirSync(new URL('../' + map, import.meta.url))) {
      const pad = `${map}/${naam}`;
      const st = statSync(new URL('../' + pad, import.meta.url));
      if (st.isDirectory()) { if (!['node_modules', 'basis'].includes(naam)) loop(pad); continue; }
      if (!tekst.test(naam)) continue;
      const inhoud = lees(pad);
      // 1) alles met de vorm van een NL-IBAN (met of zonder spaties), ook met een fout controlegetal
      for (const m of inhoud.matchAll(/\bNL ?[0-9]{2} ?[A-Z]{4} ?[0-9]{4} ?[0-9]{4} ?[0-9]{2}\b/g)) {
        if (m[0].replace(/ /g, '') !== 'NL00TEST0000000000') gevonden.push(`${pad}: ${m[0]}`);
      }
      // 2) elk ander IBAN uit de EU met een kloppend controlegetal
      for (const m of inhoud.matchAll(/\b[A-Z]{2}[0-9]{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g)) {
        const iban = m[0].replace(/ /g, '');
        if (iban !== 'NL00TEST0000000000' && geldigIban(iban)) gevonden.push(`${pad}: ${m[0]}`);
      }
    }
  };
  for (const map of ['src', 'public', 'tests', 'docs', 'migrations', 'scripts']) loop(map);
  assert.deepEqual(gevonden, []);
});

test('repository: geen schermafdrukken van Wix of echte facturen (criterium 18)', () => {
  // alles wat git bijhoudt of zou toevoegen (genegeerde uitvoer zoals scripts/schermafdrukken/ telt niet mee)
  let bestanden;
  try {
    bestanden = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }).split('\n').filter(Boolean);
  } catch {
    bestanden = [];
    const loop = (map) => {
      for (const naam of readdirSync(new URL('../' + map, import.meta.url))) {
        const pad = `${map}/${naam}`;
        if (statSync(new URL('../' + pad, import.meta.url)).isDirectory()) { if (!['node_modules', 'schermafdrukken'].includes(naam)) loop(pad); } else bestanden.push(pad);
      }
    };
    for (const map of ['src', 'public', 'tests', 'docs', 'migrations', 'scripts']) loop(map);
  }
  assert.ok(bestanden.length > 50, 'bestanden gevonden');
  assert.deepEqual(bestanden.filter((p) => /wix.*\.(png|jpe?g|pdf|webp)$|factuur.*\.(png|jpe?g|pdf|webp)$/i.test(p)), []);
});

// =====================================================================
// Criterium 30: geen mail
// =====================================================================
test('geen mail: de factuurcode gebruikt geen send_email-binding en geen fetch naar buiten (criterium 30)', () => {
  const server = ['src/beheer/factuur.js', 'src/beheer/facturen-api.js', 'src/beheer/opslag.js', 'public/beheer/reken.js'];
  for (const f of server) {
    const t = lees(f);
    assert.doesNotMatch(t, /send_email|EmailMessage|cloudflare:email|env\.MAIL|\bMAIL\b|mailto:|\bfetch\s*\(/, f);
  }
  const scherm = lees('public/beheer/facturen.js') + lees('public/beheer/print.js');
  assert.doesNotMatch(scherm, /mailto:|send_email|EmailMessage/);
  const aanroepen = [...scherm.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1].trim());
  assert.deepEqual(aanroepen, ["'/api/beheer/' + pad"], 'alleen de eigen API');
  assert.doesNotMatch(lees('src/beheer/api.js'), /send_email|EmailMessage|cloudflare:email|env\.MAIL|mailto:/);
});
