// Beheer S2: boekingen invoeren, wijzigen en verwijderen (brief 2026-11-07-beheer-administratie, S2 criteria 3–11, R8, R13, R20).
// Elke toets draait op de echte SQL van de migraties (node:sqlite, zonder npm-afhankelijkheid) én op de geheugenopslag van de
// testmodus (scripts/beheer-testopslag.mjs), door dezelfde beheerlogica (behandelBeheer). Alle gegevens zijn verzonnen.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { naarCenten, toonBedrag } from '../public/beheer/reken.js';
import { controleerBoeking, STANDAARD_BTW, standaardBtw, MAX_BEDRAG } from '../src/beheer/boekingen.js';
import { behandelBeheer } from '../src/beheer/api.js';
import { maakD1Opslag } from '../src/beheer/opslag.js';
import { maakTestOpslag } from '../scripts/beheer-testopslag.mjs';

const lees = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const BASIS = 'https://luxmini.nl';
const OPEN = 2027;
const DICHT = 2026;
const ALLE_CODES = [510, 1300, 1400, 1500, 4000, 4100, 4200, 4300, 4400, 4500, 4600, 4700, 4800];

// ---------- Hulp: D1 op node:sqlite, met de echte migraties ----------
let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch { /* oudere Node */ }
const zonderSqlite = !DatabaseSync && 'node:sqlite niet beschikbaar';
const wacht = () => new Promise((r) => setImmediate(r));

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
      async batch(lijst) {
        await wacht();
        db.exec('BEGIN');
        try { const uit = lijst.map((s) => s._uit()); db.exec('COMMIT'); return uit; } catch (e) { db.exec('ROLLBACK'); throw e; }
      },
    },
  };
}
function d1Opslag() {
  const { db, d1 } = maakD1();
  db.exec(`INSERT INTO boekjaren (jaar, afgesloten) VALUES (${OPEN}, 0), (${DICHT}, 1)`);
  db.exec(`INSERT INTO boekingen (jaar, datum, omschrijving, rekening, richting, bedrag_cent, btw_code) VALUES (${DICHT}, '${DICHT}-12-18', 'Verzonnen oud', 'bank', 'uitgegeven', 1200, 2)`);
  db.exec('INSERT INTO verdeling VALUES (1, 4600, 1200)');
  return { db, opslag: maakD1Opslag(d1) };
}
// De testopslag heeft het lopende jaar (open), het jaar ervoor (afgesloten) en het jaar erna (open en leeg).
function geheugenOpslag() {
  const j = new Date().getFullYear();
  return { opslag: maakTestOpslag(), open: j, dicht: j - 1 };
}
const OPSLAGEN = [
  ['D1 (node:sqlite, echte migraties)', () => ({ ...d1Opslag(), open: OPEN, dicht: DICHT }), zonderSqlite],
  ['geheugenopslag (testmodus)', geheugenOpslag, false],
];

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
const goed = (jaar, extra = {}) => ({
  jaar, richting: 'uitgegeven', bedrag: '12,50', datum: `${jaar}-03-31`, omschrijving: 'Verzonnen stof', rubriek: 4200, btw_code: 2, rekening: 'bank', ...extra,
});
async function nieuw(opslag, jaar, extra) {
  const r = await jsonVan(await vraag(opslag, '/api/beheer/boekingen', { methode: 'POST', body: goed(jaar, extra) }));
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data.boeking;
}

// =====================================================================
// Criterium 6: bedraginvoer (O8); bestaande tests van reken.js blijven zoals ze zijn
// =====================================================================
test('bedraginvoer: "12,5", "12.50" en "€ 12,50" → 1250 cent; "1.234,56" → 123456 cent; weergave € 1.234,56', () => {
  for (const t of ['12,5', '12.50', '€ 12,50', '€12,50', ' 12,50 ']) assert.equal(naarCenten(t), 1250, t);
  assert.equal(naarCenten('1.234,56'), 123456);
  assert.equal(toonBedrag(123456), '€ 1.234,56');
});

// =====================================================================
// Criterium 7: standaard btw-code per rubriek (V9)
// =====================================================================
test('standaard btw-code per rubriek volgt het voorstel V9; elke rubriek van de migratie heeft er een', () => {
  assert.deepEqual(Object.keys(STANDAARD_BTW).map(Number).sort((a, b) => a - b), ALLE_CODES);
  const verwacht = { 1300: 1, 1400: 2, 1500: 0, 510: 0, 4000: 0, 4100: 0, 4300: 0, 4400: 0, 4200: 2, 4500: 2, 4600: 2, 4700: 2, 4800: 2 };
  for (const [code, btw] of Object.entries(verwacht)) assert.equal(standaardBtw(Number(code)), btw, `rubriek ${code}`);
  const migratie = [...lees('migrations/0001_beheer.sql').matchAll(/\((\d{3,4}),\s*'/g)].map((m) => Number(m[1]));
  assert.deepEqual(migratie, ALLE_CODES);
});

// =====================================================================
// Criterium 3: validatie in de Worker (los van de opslag)
// =====================================================================
describe('validatie (criterium 3)', () => {
  const kijk = (extra) => controleerBoeking(goed(2027, extra), { jaar: 2027, rubrieken: ALLE_CODES });
  test('een goede boeking: centen, één rubriek, verdeling = bedrag', () => {
    const { boeking, fouten } = kijk({ bedrag: '€ 1.234,56', omschrijving: '  Verzonnen   stof ' });
    assert.deepEqual(fouten, {});
    assert.equal(boeking.bedrag_cent, 123456);
    assert.equal(boeking.omschrijving, 'Verzonnen stof');
    assert.deepEqual(boeking.verdeling, [{ rubriekcode: 4200, bedrag_cent: 123456 }]);
    assert.equal(boeking.dagafschrift_nr, null);
  });
  test('bedrag > 0 en hooguit € 1.000.000,00', () => {
    assert.ok(kijk({ bedrag: '0' }).fouten.bedrag);
    assert.ok(kijk({ bedrag: '-5' }).fouten.bedrag);
    assert.ok(kijk({ bedrag: '' }).fouten.bedrag);
    assert.ok(kijk({ bedrag: 'vijf' }).fouten.bedrag);
    assert.match(kijk({ bedrag: 'vijf' }).fouten.bedrag, /bijvoorbeeld 12,50/);
    assert.ok(kijk({ bedrag: '1.000.000,01' }).fouten.bedrag);
    assert.deepEqual(kijk({ bedrag: '1.000.000,00' }).fouten, {});
    assert.equal(MAX_BEDRAG, 100000000);
  });
  test('datum binnen het boekjaar, btw-code 0/1/2, rubriek bestaat, bank of kas, ontvangen of uitgegeven', () => {
    assert.match(kijk({ datum: '2026-12-31' }).fouten.datum, /2027/);
    assert.ok(kijk({ datum: '2027-02-30' }).fouten.datum);
    assert.ok(kijk({ datum: '31-03-2027' }).fouten.datum);
    assert.ok(kijk({ btw_code: 3 }).fouten.btw_code);
    assert.ok(kijk({ btw_code: '' }).fouten.btw_code);
    assert.deepEqual(kijk({ btw_code: '1' }).fouten, {});
    assert.ok(kijk({ rubriek: 9999 }).fouten.rubriek);
    assert.ok(kijk({ rubriek: '' }).fouten.rubriek);
    assert.ok(kijk({ rekening: 'spaarpot' }).fouten.rekening);
    assert.ok(kijk({ richting: 'geleend' }).fouten.richting);
  });
  test('alleen tekst telt: een object, lijst of getal als omschrijving, datum of bedrag geeft een melding', () => {
    for (const fout of [{ a: 1 }, ['Verzonnen'], 12, true]) {
      assert.ok(kijk({ omschrijving: fout }).fouten.omschrijving, `omschrijving ${JSON.stringify(fout)}`);
      assert.ok(kijk({ datum: fout }).fouten.datum, `datum ${JSON.stringify(fout)}`);
      assert.ok(kijk({ bedrag: fout }).fouten.bedrag, `bedrag ${JSON.stringify(fout)}`);
    }
    assert.ok(kijk({ dagafschrift_nr: { a: 1 } }).boeking.dagafschrift_nr === null);
  });
  test('omschrijving verplicht, max. 200; dagafschrift-nr optioneel, max. 20', () => {
    assert.ok(kijk({ omschrijving: '   ' }).fouten.omschrijving);
    assert.ok(kijk({ omschrijving: 'x'.repeat(201) }).fouten.omschrijving);
    assert.deepEqual(kijk({ omschrijving: 'x'.repeat(200) }).fouten, {});
    assert.ok(kijk({ dagafschrift_nr: '1'.repeat(21) }).fouten.dagafschrift_nr);
    assert.equal(kijk({ dagafschrift_nr: ' 12 ' }).boeking.dagafschrift_nr, '12');
  });
  test('verdeling: telt op tot het bedrag; in release 1 één rubriek per boeking (criterium 4)', () => {
    assert.ok(kijk({ verdeling: [{ rubriek: 4200, bedrag: '12,00' }] }).fouten.verdeling, 'telt niet op');
    assert.deepEqual(kijk({ verdeling: [{ rubriek: 4200, bedrag: '12,50' }] }).fouten, {});
    assert.match(kijk({ verdeling: [{ rubriek: 4200, bedrag: '6,25' }, { rubriek: 4500, bedrag: '6,25' }] }).fouten.rubriek, /één rubriek/);
    assert.ok(kijk({ verdeling: [] }).fouten.rubriek);
  });
});

// =====================================================================
// Criteria 3–5 en 9 via de routes, op beide opslagen
// =====================================================================
for (const [naam, maak, skip] of OPSLAGEN) {
  describe(`boekingen via de routes: ${naam}`, { skip }, () => {
    test('rubrieken met standaard btw-code en uitleg', async () => {
      const { opslag } = maak();
      const r = await jsonVan(await vraag(opslag, '/api/beheer/rubrieken'));
      assert.equal(r.status, 200);
      assert.deepEqual(r.data.rubrieken.map((x) => x.code), ALLE_CODES);
      assert.equal(r.data.rubrieken.find((x) => x.code === 4200).btw_code, 2);
      assert.deepEqual(r.data.btw_codes, [{ code: 0, uitleg: 'geen btw' }, { code: 1, uitleg: 'af te dragen 21%' }, { code: 2, uitleg: 'voorbelasting 21%' }]);
    });

    test('invoeren: 201, in de lijst van het jaar (nieuwste eerst), verdeling gelijk aan het bedrag', async () => {
      const { opslag, open, db } = maak();
      const a = await nieuw(opslag, open, { datum: `${open}-02-01`, omschrijving: 'Verzonnen A' });
      const b = await nieuw(opslag, open, { datum: `${open}-11-30`, omschrijving: 'Verzonnen B', richting: 'ontvangen', rubriek: 1300, btw_code: 1, rekening: 'kas', bedrag: '€ 35', dagafschrift_nr: '7' });
      assert.equal(a.versie, 1);
      assert.equal(b.bedrag_cent, 3500);
      assert.deepEqual(b.verdeling, [{ rubriekcode: 1300, bedrag_cent: 3500 }]);
      assert.equal(b.rubriek, 1300);
      assert.equal(b.aangemaakt_door, 'schrijver@voorbeeld.test');
      const lijst = await jsonVan(await vraag(opslag, `/api/beheer/boekingen?jaar=${open}`));
      assert.equal(lijst.data.afgesloten, false);
      const eigen = lijst.data.boekingen.filter((x) => x.omschrijving.startsWith('Verzonnen '));
      assert.deepEqual(eigen.map((x) => x.omschrijving), ['Verzonnen B', 'Verzonnen A']);
      const datums = lijst.data.boekingen.map((x) => x.datum);
      assert.deepEqual(datums, [...datums].sort().reverse(), 'nieuwste eerst');
      if (db) {
        const v = db.prepare('SELECT boeking_id, rubriekcode, bedrag_cent FROM verdeling WHERE boeking_id = ?').all(b.id);
        assert.deepEqual(v.map((x) => ({ ...x })), [{ boeking_id: b.id, rubriekcode: 1300, bedrag_cent: 3500 }]);
        assert.equal(db.prepare('SELECT count(*) AS n FROM boekingen b WHERE NOT EXISTS (SELECT 1 FROM verdeling v WHERE v.boeking_id = b.id)').get().n, 0, 'elke boeking heeft een verdeling');
      }
    });

    test('ongeldig: 422 met een melding per veld, niets opgeslagen; boekjaar bestaat niet → 422', async () => {
      const { opslag, open } = maak();
      const voor = (await opslag.boekingen(open)).length;
      const r = await jsonVan(await vraag(opslag, '/api/beheer/boekingen', { methode: 'POST', body: { jaar: open, richting: 'x', bedrag: '0', datum: `${open - 1}-12-31`, omschrijving: '', rubriek: 1, btw_code: 7, rekening: 'x', dagafschrift_nr: 'x'.repeat(21) } }));
      assert.equal(r.status, 422);
      for (const veld of ['richting', 'bedrag', 'datum', 'omschrijving', 'rubriek', 'btw_code', 'rekening', 'dagafschrift_nr']) assert.ok(r.data.velden[veld], veld);
      assert.equal((await opslag.boekingen(open)).length, voor);
      const geen = await jsonVan(await vraag(opslag, '/api/beheer/boekingen', { methode: 'POST', body: goed(1999) }));
      assert.equal(geen.status, 422);
      assert.ok(geen.data.velden.jaar);
      assert.equal((await vraag(opslag, '/api/beheer/boekingen?jaar=1999')).status, 404);
      assert.equal((await vraag(opslag, '/api/beheer/boekingen')).status, 400);
      const tekst = await vraag(opslag, '/api/beheer/boekingen', { methode: 'POST', body: undefined });
      assert.equal(tekst.status, 400, 'geen JSON');
    });

    test('wijzigen met de juiste versie: 200 en versie + 1; verouderde versie: 409 met melding, niets veranderd (criterium 5)', async () => {
      const { opslag, open } = maak();
      const b = await nieuw(opslag, open);
      const w = await jsonVan(await vraag(opslag, `/api/beheer/boekingen/${b.id}`, { methode: 'PUT', body: { ...goed(open), omschrijving: 'Verzonnen gewijzigd', rubriek: 4500, bedrag: '20', versie: 1 } }));
      assert.equal(w.status, 200, JSON.stringify(w.data));
      assert.equal(w.data.boeking.versie, 2);
      assert.equal(w.data.boeking.omschrijving, 'Verzonnen gewijzigd');
      assert.deepEqual(w.data.boeking.verdeling, [{ rubriekcode: 4500, bedrag_cent: 2000 }]);
      assert.equal(w.data.boeking.gewijzigd_door, 'schrijver@voorbeeld.test');
      const oud = await jsonVan(await vraag(opslag, `/api/beheer/boekingen/${b.id}`, { methode: 'PUT', body: { ...goed(open), omschrijving: 'Verzonnen te laat', versie: 1 } }));
      assert.equal(oud.status, 409);
      assert.match(oud.data.fout, /intussen gewijzigd/);
      assert.equal((await opslag.boeking(b.id)).omschrijving, 'Verzonnen gewijzigd');
      // ook de opslag zelf weigert een verouderde versie (twee vensters tegelijk) en laat de verdeling staan
      const { boeking } = controleerBoeking({ ...goed(open), rubriek: 4800 }, { jaar: open, rubrieken: ALLE_CODES });
      assert.equal(await opslag.wijzigBoeking(b.id, boeking, 1, 'ander@voorbeeld.test'), 'versie');
      assert.deepEqual((await opslag.boeking(b.id)).verdeling, [{ rubriekcode: 4500, bedrag_cent: 2000 }]);
      // datum buiten het boekjaar van de boeking: 422
      const buiten = await jsonVan(await vraag(opslag, `/api/beheer/boekingen/${b.id}`, { methode: 'PUT', body: { ...goed(open), datum: `${open + 1}-01-01`, versie: 2 } }));
      assert.equal(buiten.status, 422);
      assert.ok(buiten.data.velden.datum);
      assert.equal((await vraag(opslag, '/api/beheer/boekingen/999999', { methode: 'PUT', body: { ...goed(open), versie: 1 } })).status, 404);
    });

    test('verwijderen: weg, ook de verdeling; verouderde versie 409; onbekend 404', async () => {
      const { opslag, open, db } = maak();
      const b = await nieuw(opslag, open);
      assert.equal((await vraag(opslag, `/api/beheer/boekingen/${b.id}?versie=9`, { methode: 'DELETE' })).status, 409);
      for (const zonder of ['', '?versie=', '?versie=x']) {
        const r0 = await jsonVan(await vraag(opslag, `/api/beheer/boekingen/${b.id}${zonder}`, { methode: 'DELETE' }));
        assert.equal(r0.status, 422, `zonder versie ${zonder}`);
        assert.ok(r0.data.velden.versie);
      }
      assert.ok(await opslag.boeking(b.id), 'zonder versie niet verwijderd');
      const r = await jsonVan(await vraag(opslag, `/api/beheer/boekingen/${b.id}?versie=1`, { methode: 'DELETE' }));
      assert.equal(r.status, 200);
      assert.equal(await opslag.boeking(b.id), null);
      if (db) assert.equal(db.prepare('SELECT count(*) AS n FROM verdeling WHERE boeking_id = ?').get(b.id).n, 0);
      assert.equal((await vraag(opslag, `/api/beheer/boekingen/${b.id}?versie=1`, { methode: 'DELETE' })).status, 404);
      assert.equal((await vraag(opslag, `/api/beheer/boekingen/${b.id}`)).status, 404);
    });

    test('afgesloten boekjaar: bekijken mag, toevoegen, wijzigen en verwijderen 403 (criterium 9)', async () => {
      const { opslag, dicht } = maak();
      const lijst = await jsonVan(await vraag(opslag, `/api/beheer/boekingen?jaar=${dicht}`));
      assert.equal(lijst.status, 200);
      assert.equal(lijst.data.afgesloten, true);
      const b = lijst.data.boekingen[0];
      assert.ok(b, 'het afgesloten jaar heeft een boeking');
      const toevoegen = await jsonVan(await vraag(opslag, '/api/beheer/boekingen', { methode: 'POST', body: goed(dicht) }));
      assert.equal(toevoegen.status, 403);
      assert.match(toevoegen.data.fout, new RegExp(`Boekjaar ${dicht} is afgesloten`));
      assert.equal((await vraag(opslag, `/api/beheer/boekingen/${b.id}`, { methode: 'PUT', body: { ...goed(dicht), versie: b.versie } })).status, 403);
      assert.equal((await vraag(opslag, `/api/beheer/boekingen/${b.id}?versie=${b.versie}`, { methode: 'DELETE' })).status, 403);
      assert.equal((await vraag(opslag, `/api/beheer/boekingen/${b.id}`)).status, 200);
      // ook de opslag zelf schrijft niet in een afgesloten jaar
      const { boeking } = controleerBoeking(goed(dicht), { jaar: dicht, rubrieken: ALLE_CODES });
      assert.equal((await opslag.nieuweBoeking(boeking, 'x@voorbeeld.test')).uitkomst, 'afgesloten');
      assert.equal(await opslag.wijzigBoeking(b.id, boeking, b.versie, 'x@voorbeeld.test'), 'afgesloten');
      assert.equal(await opslag.verwijderBoeking(b.id, b.versie), 'afgesloten');
      assert.equal((await jsonVan(await vraag(opslag, `/api/beheer/boekingen?jaar=${dicht}`))).data.boekingen.length, lijst.data.boekingen.length);
    });

    test('boeking en verdeling in één batch: faalt de verdeling, dan is er ook geen boeking (criterium 4)', async () => {
      const { opslag, open } = maak();
      const voor = (await opslag.boekingen(open)).length;
      const { boeking } = controleerBoeking(goed(open), { jaar: open, rubrieken: ALLE_CODES });
      await assert.rejects(opslag.nieuweBoeking({ ...boeking, verdeling: [{ rubriekcode: 9999, bedrag_cent: boeking.bedrag_cent }] }, 'x@voorbeeld.test'));
      assert.equal((await opslag.boekingen(open)).length, voor);
      const b = await nieuw(opslag, open);
      await assert.rejects(opslag.wijzigBoeking(b.id, { ...boeking, omschrijving: 'Verzonnen kapot', verdeling: [{ rubriekcode: 9999, bedrag_cent: 1 }] }, 1, 'x@voorbeeld.test'));
      const na = await opslag.boeking(b.id);
      assert.equal(na.omschrijving, 'Verzonnen stof');
      assert.equal(na.versie, 1);
      assert.deepEqual(na.verdeling, [{ rubriekcode: 4200, bedrag_cent: 1250 }]);
    });
  });
}

// =====================================================================
// Criterium 8 en R8: rollen en Origin; criterium 10: zonder opslag 503
// =====================================================================
describe('rollen, Origin en opslag (criterium 8 en 10)', () => {
  const j = new Date().getFullYear();
  const SCHRIJF = [['POST', '/api/beheer/boekingen'], ['PUT', '/api/beheer/boekingen/3'], ['PATCH', '/api/beheer/boekingen/3'], ['DELETE', '/api/beheer/boekingen/3']];
  const LEES = [`/api/beheer/boekingen?jaar=${j}`, '/api/beheer/boekingen/3', '/api/beheer/rubrieken', '/api/beheer/boekjaren'];

  test('rol lezen: bekijken mag, elke schrijfactie 403; niets veranderd', async () => {
    const opslag = maakTestOpslag();
    const voor = JSON.stringify(await opslag.boekingen(j));
    for (const pad of LEES) assert.equal((await vraag(opslag, pad, { rol: 'lezen' })).status, 200, pad);
    for (const [methode, pad] of SCHRIJF) assert.equal((await vraag(opslag, pad, { methode, body: goed(j), rol: 'lezen' })).status, 403, `${methode} ${pad}`);
    assert.equal(JSON.stringify(await opslag.boekingen(j)), voor);
  });

  test('zonder of met vreemde Origin: 403, ook met rol schrijven; zonder inlog 403 zonder gegevens', async () => {
    const opslag = maakTestOpslag();
    for (const origin of [null, 'https://evil.example', 'https://www.luxmini.nl']) {
      for (const [methode, pad] of SCHRIJF) assert.equal((await vraag(opslag, pad, { methode, body: goed(j), origin })).status, 403, `${methode} ${pad} ${origin}`);
    }
    for (const pad of LEES) {
      const res = await vraag(opslag, pad, { rol: null });
      assert.equal(res.status, 403, pad);
      assert.doesNotMatch(await res.text(), /Test|€|@|jaar/, pad);
    }
  });

  test('geldige inlog zonder opslag: 503 "Opslag nog niet ingesteld" op alle boekingroutes', async () => {
    for (const pad of LEES) {
      const res = await vraag(null, pad);
      assert.equal(res.status, 503, pad);
      assert.equal((await res.json()).fout, 'Opslag nog niet ingesteld', pad);
    }
    for (const [methode, pad] of SCHRIJF) assert.equal((await vraag(null, pad, { methode, body: goed(j) })).status, 503, `${methode} ${pad}`);
  });

  test('headers R9 op de nieuwe routes', async () => {
    const opslag = maakTestOpslag();
    for (const pad of LEES) {
      const h = (await vraag(opslag, pad)).headers;
      assert.equal(h.get('cache-control'), 'no-store', pad);
      assert.equal(h.get('x-robots-tag'), 'noindex, nofollow', pad);
    }
  });
});

// =====================================================================
// Testopslag: twee of meer verzonnen boekjaren (één open, één afgesloten), boekingen in meerdere maanden; leeg = geen boekjaren
// =====================================================================
test('testopslag: open en afgesloten boekjaar met verzonnen boekingen in meerdere maanden; "leeg" heeft geen boekjaren', async () => {
  const j = new Date().getFullYear();
  const opslag = maakTestOpslag();
  const jaren = await opslag.boekjaren();
  assert.ok(jaren.length >= 2);
  assert.deepEqual(jaren.map((x) => x.jaar), [...jaren.map((x) => x.jaar)].sort().reverse(), 'nieuwste eerst');
  assert.ok(jaren.some((x) => x.jaar === j && !x.afgesloten), 'het lopende jaar is open');
  assert.ok(jaren.some((x) => x.afgesloten), 'een afgesloten jaar');
  const maanden = new Set((await opslag.boekingen(j)).map((b) => b.datum.slice(0, 7)));
  assert.ok(maanden.size >= 3, 'boekingen in meerdere maanden');
  for (const b of await opslag.boekingen(j)) assert.match(b.omschrijving, /^Test/, 'verzonnen omschrijving');
  assert.deepEqual(await maakTestOpslag({ leeg: true }).boekjaren(), []);
});

// =====================================================================
// Criterium 11 (R13): geen bedragen of omschrijvingen in logs bij invoeren, wijzigen en verwijderen
// =====================================================================
test('logs: geen bedragen of omschrijvingen bij invoeren, wijzigen, verwijderen en een fout in de opslag', async () => {
  const regels = [];
  const oud = { log: console.log, warn: console.warn, error: console.error, info: console.info, debug: console.debug };
  for (const k of Object.keys(oud)) console[k] = (...a) => regels.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : String(x))).join(' '));
  const j = new Date().getFullYear();
  const GEHEIM = 'Geheime omschrijving Zwijgzaam';
  try {
    const opslag = maakTestOpslag();
    const b = (await jsonVan(await vraag(opslag, '/api/beheer/boekingen', { methode: 'POST', body: goed(j, { omschrijving: GEHEIM, bedrag: '777,77', dagafschrift_nr: 'NR4242' }) }))).data.boeking;
    await vraag(opslag, `/api/beheer/boekingen/${b.id}`, { methode: 'PUT', body: { ...goed(j), omschrijving: GEHEIM + ' 2', bedrag: '888,88', versie: 1 } });
    await vraag(opslag, `/api/beheer/boekingen/${b.id}`, { methode: 'PUT', body: { ...goed(j), omschrijving: GEHEIM, versie: 1 } }); // 409
    await vraag(opslag, '/api/beheer/boekingen', { methode: 'POST', body: goed(j, { omschrijving: GEHEIM, bedrag: '-777,77' }) }); // 422
    await vraag(opslag, `/api/beheer/boekingen/${b.id}?versie=2`, { methode: 'DELETE' });
    const kapot = { ...opslag, nieuweBoeking: async () => { throw new Error(`${GEHEIM} 777,77`); }, boekingen: async () => { throw new Error(`${GEHEIM} 77777`); } };
    assert.equal((await vraag(kapot, '/api/beheer/boekingen', { methode: 'POST', body: goed(j, { omschrijving: GEHEIM, bedrag: '777,77' }) })).status, 500);
    assert.equal((await vraag(kapot, `/api/beheer/boekingen?jaar=${j}`)).status, 500);
  } finally { Object.assign(console, oud); }
  assert.ok(regels.length >= 2, 'de fouten zijn wel gelogd (met een code)');
  for (const r of regels) {
    for (const geheim of [GEHEIM, 'Zwijgzaam', '777,77', '77777', '888,88', '88888', 'NR4242']) assert.ok(!r.includes(geheim), `log bevat "${geheim}": ${r}`);
    assert.match(r, /^beheer: [a-z-]+ \/[a-z/:]+$/, `alleen code en route: ${r}`);
  }
});

// =====================================================================
// Scherm: patroon van facturen.js (textContent, alleen de eigen API, geen mail) en R1
// =====================================================================
test('boekingen.js: tekst via textContent (geen innerHTML), alleen de eigen API, geen mail; geladen als module', () => {
  const js = lees('public/beheer/boekingen.js');
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  assert.deepEqual([...js.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1].trim()), ["'/api/beheer/' + pad"]);
  assert.doesNotMatch(js, /mailto:|send_email|EmailMessage/);
  assert.match(lees('public/beheer/index.html'), /<script src="\/beheer\/boekingen\.js" type="module"><\/script>/);
  for (const f of ['src/beheer/boekingen.js', 'src/beheer/boekingen-api.js']) assert.doesNotMatch(lees(f), /send_email|EmailMessage|cloudflare:email|\bfetch\s*\(/, f);
});

test('R1: geen echte e-mailadressen in de nieuwe bestanden (alleen voorbeeld.test)', () => {
  for (const f of ['src/beheer/boekingen.js', 'src/beheer/boekingen-api.js', 'public/beheer/boekingen.js', 'tests/beheer-boekingen.test.js', 'tests/e2e/beheer-boekingen.spec.js']) {
    for (const m of lees(f).matchAll(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g)) assert.match(m[0], /@voorbeeld\.test$/i, `${f}: ${m[0]}`);
  }
});
