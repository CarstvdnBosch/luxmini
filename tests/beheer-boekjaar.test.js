// Beheer S7: nieuw boekjaar beginnen, afsluiten en heropenen (brief 2026-11-07-beheer-administratie, S7 criteria 1–5, R8, R13).
// Elke toets draait op de echte SQL van de migraties (node:sqlite) én op de geheugenopslag van de testmodus, door dezelfde
// beheerlogica (behandelBeheer). Alle gegevens zijn verzonnen; een geldig IBAN wordt hier uitgerekend (er staat er geen in de repo).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eindsaldo, totalen, eindsaldi, rekeningEindsaldo } from '../src/beheer/saldi.js';
import { controleerBoekjaar, jaarUit } from '../src/beheer/boekjaar.js';
import { iban97 } from '../src/beheer/factuur.js';
import { behandelBeheer } from '../src/beheer/api.js';
import { maakD1Opslag } from '../src/beheer/opslag.js';
import { maakTestOpslag } from '../scripts/beheer-testopslag.mjs';

const lees = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const BASIS = 'https://luxmini.nl';

// een IBAN met een kloppend controlegetal (verzonnen bankcode TEST), zoals in tests/e2e/beheer-factuur.spec.js
function maakIban(land, bban) {
  const rest = iban97(`${land}00${bban}`);
  return `${land}${String(98 - rest).padStart(2, '0')}${bban}`;
}
const IBAN = maakIban('NL', 'TEST' + '0000000042');

// ---------- Hulp: D1 op node:sqlite, met de echte migraties (zoals tests/beheer-boekingen.test.js) ----------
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

// Zelfde opbouw in beide opslagen: het jaar ervoor afgesloten, het nieuwste jaar open met verzonnen boekingen.
// D1: 2026 dicht, 2027 open. S3b: bank (beginsaldo € 253,00; + 35,00 + 100,00 − 18,95 − 4,50 − 6,95 − 24,50 = € 333,10) en kas
// (beginsaldo € 20,00; + 50,00 − 12,50 = € 57,50) apart; eerst stond hier bank en kas samen (€ 383,10).
function d1Opslag({ leeg = false } = {}) {
  const { db, d1 } = maakD1();
  if (!leeg) {
    db.exec("INSERT INTO boekjaren (jaar, afgesloten, iban, beginsaldo_cent, beginsaldo_kas_cent) VALUES (2026, 1, 'NL00TEST0000000000', 20000, 2000), (2027, 0, 'NL00TEST0000000000', 25300, 2000)");
    const rijen = [
      ['2027-01-05', 'ontvangen', 'bank', 3500, 1300, 1], ['2027-01-12', 'uitgegeven', 'bank', 1895, 4200, 2], ['2027-01-31', 'uitgegeven', 'bank', 450, 4300, 0],
      ['2027-03-03', 'ontvangen', 'kas', 5000, 1300, 1], ['2027-03-15', 'uitgegeven', 'bank', 695, 4100, 0], ['2027-06-20', 'ontvangen', 'bank', 10000, 510, 0],
      ['2027-06-21', 'uitgegeven', 'bank', 2450, 1400, 2], ['2027-03-28', 'uitgegeven', 'kas', 1250, 4100, 0],
    ];
    rijen.forEach(([datum, richting, rekening, bedrag, rubriek, btw], i) => {
      db.exec(`INSERT INTO boekingen (jaar, datum, omschrijving, rekening, richting, bedrag_cent, btw_code) VALUES (2027, '${datum}', 'Verzonnen ${i}', '${rekening}', '${richting}', ${bedrag}, ${btw})`);
      db.exec(`INSERT INTO verdeling VALUES (${i + 1}, ${rubriek}, ${bedrag})`);
    });
  }
  return { db, opslag: maakD1Opslag(d1), nieuwste: 2027, dicht: 2026, eind: 33310, eindKas: 5750, iban: '' };
}
// Testopslag: het jaar ervoor dicht, het lopende jaar open, het jaar erna open en leeg (S3b: beginsaldo bank € 333,10 en kas
// € 57,50 = de eindsaldi van het lopende jaar; zonder boekingen blijven ze zo).
function geheugenOpslag({ leeg = false } = {}) {
  const j = new Date().getFullYear();
  return { opslag: maakTestOpslag({ leeg }), nieuwste: j + 1, dicht: j - 1, eind: 33310, eindKas: 5750, iban: 'NL00TEST0000000000' };
}
const OPSLAGEN = [
  ['D1 (node:sqlite, echte migraties)', d1Opslag, zonderSqlite],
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
const post = (opslag, pad, body = {}, extra = {}) => vraag(opslag, pad, { methode: 'POST', body, ...extra }).then(jsonVan);
const boeking = (jaar) => ({ jaar, richting: 'uitgegeven', bedrag: '12,50', datum: `${jaar}-03-31`, omschrijving: 'Verzonnen stof', rubriek: 4200, btw_code: 2, rekening: 'bank' });

// =====================================================================
// Eén gedeelde rekenfunctie (saldi.js): eindsaldo december = begin + ontvangen − uitgegeven (V4)
// =====================================================================
// S3b (brief 2026-12-30-beheer-bank-kas): eerst bank en kas samen (161,55); nu per rekening
test('saldi: eindsaldo = beginsaldo + ontvangen − uitgegeven, per rekening (bank en kas apart), ook negatief', () => {
  // S3 ronde 2: een boeking telt alleen mee met een leesbare datum (gedeeld filter teltMee), dus de voorbeelden hebben er een
  const lijst = [
    { datum: '2027-03-01', richting: 'ontvangen', rekening: 'bank', bedrag_cent: 3500 }, { datum: '2027-03-01', richting: 'ontvangen', rekening: 'kas', bedrag_cent: 5000 },
    { datum: '2027-03-01', richting: 'uitgegeven', rekening: 'bank', bedrag_cent: 1895 }, { datum: '2027-03-01', richting: 'uitgegeven', rekening: 'kas', bedrag_cent: 450 },
  ];
  // bank 100,00 + 35,00 − 18,95 = 116,05; kas 20,00 + 50,00 − 4,50 = 65,50
  assert.equal(rekeningEindsaldo(10000, lijst, 'bank'), 11605);
  assert.equal(rekeningEindsaldo(2000, lijst, 'kas'), 6550);
  assert.deepEqual(eindsaldi({ beginsaldo_cent: 10000, beginsaldo_kas_cent: 2000 }, lijst), { bank: 11605, kas: 6550 });
  assert.deepEqual(totalen(lijst.filter((b) => b.rekening === 'bank')), { bij: 3500, af: 1895 });
  assert.equal(eindsaldo(0, []), 0, 'een leeg jaar: eindsaldo = beginsaldo');
  assert.equal(eindsaldo(-5000, []), -5000, 'rood staan mag');
  assert.equal(eindsaldo(1000, [{ datum: '2027-12-31', richting: 'uitgegeven', bedrag_cent: 2500 }]), -1500);
  // de route gebruikt deze functie (niet dubbel gebouwd), S3 later ook
  assert.match(lees('src/beheer/boekjaar-api.js'), /import \{ eindsaldi \} from '\.\/saldi\.js'/);
});

// =====================================================================
// Validatie: jaar, beginsaldo (ook negatief) en rekeningnummer (IBAN-controle van factuur.js)
// =====================================================================
describe('validatie nieuw boekjaar', () => {
  test('een goede invoer: jaar, centen, IBAN zonder spaties in hoofdletters', () => {
    const { boekjaar, fouten } = controleerBoekjaar({ jaar: '2027', beginsaldo: '€ 1.234,56', iban: IBAN.toLowerCase().replace(/(.{4})/g, '$1 ') });
    assert.deepEqual(fouten, {});
    // S3b: zonder kasveld (een aanroep van vóór S3b) beginsaldo kas 0
    assert.deepEqual(boekjaar, { jaar: 2027, beginsaldo_cent: 123456, beginsaldo_kas_cent: 0, iban: IBAN });
  });
  test('beginsaldo mag 0 en negatief zijn (met "-" en met het echte minteken), maar is verplicht en hooguit € 1.000.000,00', () => {
    assert.equal(controleerBoekjaar({ jaar: 2027, beginsaldo: '0', iban: IBAN }).boekjaar.beginsaldo_cent, 0);
    assert.equal(controleerBoekjaar({ jaar: 2027, beginsaldo: '-50,00', iban: IBAN }).boekjaar.beginsaldo_cent, -5000);
    assert.equal(controleerBoekjaar({ jaar: 2027, beginsaldo: '\u2212 € 50,00', iban: IBAN }).boekjaar.beginsaldo_cent, -5000);
    assert.match(controleerBoekjaar({ jaar: 2027, beginsaldo: '', iban: IBAN }).fouten.beginsaldo, /bijvoorbeeld 1\.234,56/);
    assert.ok(controleerBoekjaar({ jaar: 2027, beginsaldo: 'veel', iban: IBAN }).fouten.beginsaldo);
    assert.ok(controleerBoekjaar({ jaar: 2027, beginsaldo: '1.000.000,01', iban: IBAN }).fouten.beginsaldo);
    assert.ok(controleerBoekjaar({ jaar: 2027, beginsaldo: '-1.000.000,01', iban: IBAN }).fouten.beginsaldo);
  });
  test('jaar: vier cijfers tussen 2000 en 2100, anders "Vul een jaar in, bijvoorbeeld 2027."', () => {
    for (const j of ['', '27', '20270', 'twee', '1999', '2101', null, {}]) {
      assert.equal(controleerBoekjaar({ jaar: j, beginsaldo: '0', iban: IBAN }).fouten.jaar, 'Vul een jaar in, bijvoorbeeld 2027.', String(j));
    }
    assert.equal(jaarUit(' 2027 '), 2027);
  });
  test('rekeningnummer: verplicht en dezelfde IBAN-controle en melding als Instellingen voor facturen', () => {
    assert.match(controleerBoekjaar({ jaar: 2027, beginsaldo: '0', iban: '' }).fouten.iban, /rekeningnummer \(IBAN\)/);
    assert.equal(controleerBoekjaar({ jaar: 2027, beginsaldo: '0', iban: 'NL00TEST0000000000' }).fouten.iban,
      'Dit IBAN klopt niet. Kijk het na op je bankpas of in je bankapp; het begint met de landcode, bijvoorbeeld NL.');
    assert.match(lees('src/beheer/boekjaar.js'), /import \{ geldigIban, schoonIban \} from '\.\/factuur\.js'/);
  });
});

// =====================================================================
// API op beide opslagen (criteria 1–5)
// =====================================================================
for (const [naam, maak, skip] of OPSLAGEN) {
  describe(`boekjaren via de API — ${naam}`, { skip }, () => {
    test('eerste boekjaar zonder vorig jaar: voorstel met het lopende jaar en het IBAN uit de instellingen; aanmaken; lege lijst', async () => {
      const o = maak({ leeg: true });
      const v = (await jsonVan(await vraag(o.opslag, '/api/beheer/boekjaren/voorstel'))).data.voorstel;
      assert.equal(v.soort, 'eerste');
      assert.equal(v.jaar, new Date().getUTCFullYear());
      assert.equal(v.iban, o.iban, 'IBAN uit Instellingen voor facturen (of leeg)');
      assert.equal(v.vorig, null);
      assert.equal(v.beginsaldo_kas_cent, 0, 'S3b: eerste jaar beginsaldo kas vooraf € 0,00');
      const r = await post(o.opslag, '/api/beheer/boekjaren', { jaar: '2030', beginsaldo: '-12,34', beginsaldo_kas: '7,50', iban: IBAN });
      assert.equal(r.status, 201, JSON.stringify(r.data));
      // S3b: ook het beginsaldo kas en het eindsaldo kas
      assert.deepEqual(r.data.boekjaar, { jaar: 2030, afgesloten: false, iban: IBAN, beginsaldo_cent: -1234, beginsaldo_kas_cent: 750, aantal_boekingen: 0,
        eindsaldo_cent: -1234, eindsaldo_kas_cent: 750 });
      assert.equal(r.data.vorig, null);
      assert.deepEqual((await jsonVan(await vraag(o.opslag, '/api/beheer/boekjaren'))).data.boekjaren, [{ jaar: 2030, afgesloten: false }]);
      const lijst = await jsonVan(await vraag(o.opslag, '/api/beheer/boekingen?jaar=2030'));
      // S3: de lijst krijgt ook het maandoverzicht mee; verder dezelfde velden als in S7
      const { overzicht, ...rest } = lijst.data;
      assert.deepEqual(rest, { jaar: 2030, afgesloten: false, boekingen: [] });
      assert.deepEqual(overzicht.totaal.bank, { begin_cent: -1234, bij_cent: 0, af_cent: 0, eind_cent: -1234 });
      assert.deepEqual(overzicht.totaal.kas, { begin_cent: 750, bij_cent: 0, af_cent: 0, eind_cent: 750 });
      assert.equal(overzicht.controle.klopt, true, 'eerste boekjaar: geen vorig jaar om mee te vergelijken');
      // en meteen boeken
      assert.equal((await post(o.opslag, '/api/beheer/boekingen', boeking(2030))).status, 201);
    });

    test('volgend jaar: beginsaldo = eindsaldo december van het nieuwste jaar, IBAN overgenomen; het vorige jaar wordt afgesloten', async () => {
      const o = maak();
      const v = (await jsonVan(await vraag(o.opslag, '/api/beheer/boekjaren/voorstel'))).data.voorstel;
      assert.equal(v.soort, 'volgend');
      assert.equal(v.jaar, o.nieuwste + 1);
      assert.equal(v.vorig.jaar, o.nieuwste);
      assert.equal(v.vorig.afgesloten, false);
      assert.equal(v.iban, 'NL00TEST0000000000');
      const vorig = (await jsonVan(await vraag(o.opslag, `/api/beheer/boekjaren/${o.nieuwste}`))).data.boekjaar;
      assert.equal(v.beginsaldo_cent, vorig.eindsaldo_cent);
      assert.equal(v.beginsaldo_cent, o.eind, 'met de hand gerekend: bank € 333,10');
      // S3b criterium 7: het voorstel geeft ook het eindsaldo kas van december
      assert.equal(v.beginsaldo_kas_cent, o.eindKas, 'met de hand gerekend: kas € 57,50');
      assert.equal(v.vorig.eindsaldo_cent, o.eind);
      assert.equal(v.vorig.eindsaldo_kas_cent, o.eindKas);

      // het beginsaldo is aanpasbaar: een afwijking blokkeert niet
      const r = await post(o.opslag, '/api/beheer/boekjaren', { jaar: v.jaar, beginsaldo: '400,00', beginsaldo_kas: '-3,00', iban: IBAN });
      assert.equal(r.status, 201, JSON.stringify(r.data));
      assert.equal(r.data.boekjaar.beginsaldo_cent, 40000);
      assert.equal(r.data.boekjaar.beginsaldo_kas_cent, -300, 'S3b: kas aanpasbaar, negatief mag (V3)');
      assert.equal(r.data.boekjaar.iban, IBAN);
      assert.deepEqual(r.data.vorig, { jaar: o.nieuwste, afgesloten: true, was_al_afgesloten: false });
      const jaren = (await jsonVan(await vraag(o.opslag, '/api/beheer/boekjaren'))).data.boekjaren;
      assert.deepEqual(jaren[0], { jaar: v.jaar, afgesloten: false }, 'het nieuwe jaar bovenaan, open');
      assert.deepEqual(jaren[1], { jaar: o.nieuwste, afgesloten: true }, 'het vorige jaar is afgesloten');
      // een volgend jaar na een jaar dat al dicht was
      await post(o.opslag, `/api/beheer/boekjaren/${v.jaar}/afsluiten`);
      const r2 = await post(o.opslag, '/api/beheer/boekjaren', { jaar: v.jaar + 1, beginsaldo: '400,00', iban: IBAN });
      assert.equal(r2.status, 201);
      assert.equal(r2.data.vorig.was_al_afgesloten, true);
    });

    test('afsluiten blokkeert schrijven (403), bekijken kan; heropenen maakt het weer mogelijk', async () => {
      const o = maak();
      const j = o.nieuwste;
      const nieuw = await post(o.opslag, '/api/beheer/boekingen', boeking(j));
      assert.equal(nieuw.status, 201);
      const id = nieuw.data.boeking.id;
      const dicht = await post(o.opslag, `/api/beheer/boekjaren/${j}/afsluiten`);
      assert.equal(dicht.status, 200);
      assert.equal(dicht.data.boekjaar.afgesloten, true);
      assert.equal(dicht.data.boekjaar.aantal_boekingen >= 1, true);
      assert.equal((await post(o.opslag, '/api/beheer/boekingen', boeking(j))).status, 403);
      assert.equal((await vraag(o.opslag, `/api/beheer/boekingen/${id}`, { methode: 'PUT', body: { ...boeking(j), versie: 1 } })).status, 403);
      assert.equal((await vraag(o.opslag, `/api/beheer/boekingen/${id}?versie=1`, { methode: 'DELETE' })).status, 403);
      const lijst = await jsonVan(await vraag(o.opslag, `/api/beheer/boekingen?jaar=${j}`));
      assert.equal(lijst.status, 200);
      assert.equal(lijst.data.afgesloten, true);
      const open = await post(o.opslag, `/api/beheer/boekjaren/${j}/heropenen`);
      assert.equal(open.status, 200);
      assert.equal(open.data.boekjaar.afgesloten, false);
      assert.equal((await vraag(o.opslag, `/api/beheer/boekingen/${id}`, { methode: 'PUT', body: { ...boeking(j), versie: 1 } })).status, 200);
      assert.equal((await post(o.opslag, '/api/beheer/boekingen', boeking(j))).status, 201);
      // ook een al afgesloten ouder jaar kan worden heropend
      assert.equal((await post(o.opslag, `/api/beheer/boekjaren/${o.dicht}/heropenen`)).data.boekjaar.afgesloten, false);
      assert.equal((await post(o.opslag, `/api/beheer/boekjaren/1990/afsluiten`)).status, 404);
      assert.equal((await post(o.opslag, `/api/beheer/boekjaren/2099/afsluiten`)).status, 404);
    });

    test('een jaar dat al bestaat: 409 met melding; een ander jaar dan het volgende: 422; ongeldig: 422 per veld', async () => {
      const o = maak();
      for (const jaar of [o.nieuwste, o.dicht]) {
        const r = await post(o.opslag, '/api/beheer/boekjaren', { jaar, beginsaldo: '0', iban: IBAN });
        assert.equal(r.status, 409);
        assert.equal(r.data.fout, `Boekjaar ${jaar} bestaat al. Kies het bij Boekjaar.`);
        assert.equal(r.data.velden.jaar, r.data.fout);
      }
      const sprong = await post(o.opslag, '/api/beheer/boekjaren', { jaar: o.nieuwste + 3, beginsaldo: '0', iban: IBAN });
      assert.equal(sprong.status, 422);
      assert.match(sprong.data.velden.jaar, new RegExp(`${o.nieuwste + 1}`));
      const fout = await post(o.opslag, '/api/beheer/boekjaren', { jaar: 'twee', beginsaldo: 'veel', iban: 'NL00TEST0000000000' });
      assert.equal(fout.status, 422);
      assert.deepEqual(Object.keys(fout.data.velden).sort(), ['beginsaldo', 'iban', 'jaar']);
      // niets veranderd
      const jaren = (await jsonVan(await vraag(o.opslag, '/api/beheer/boekjaren'))).data.boekjaren;
      assert.equal(jaren[0].jaar, o.nieuwste);
      assert.equal(jaren[0].afgesloten, false, 'het nieuwste jaar is niet afgesloten na een mislukte poging');
      assert.equal((await vraag(o.opslag, '/api/beheer/boekjaren/1999')).status, 404);
      assert.equal((await vraag(o.opslag, '/api/beheer/boekjaren', { methode: 'PUT', body: {} })).status, 405);
    });

    test('twee keer tegelijk hetzelfde nieuwe jaar: één keer 201, één keer 409 (alles of niets)', async () => {
      const o = maak();
      const body = { jaar: o.nieuwste + 1, beginsaldo: '0', iban: IBAN };
      const [a, b] = await Promise.all([post(o.opslag, '/api/beheer/boekjaren', body), post(o.opslag, '/api/beheer/boekjaren', body)]);
      assert.deepEqual([a.status, b.status].sort(), [201, 409]);
      // de opslag zelf: een vorig jaar dat niet meer het nieuwste is → niets veranderd
      assert.equal(await o.opslag.nieuwBoekjaar({ jaar: o.nieuwste + 2, iban: IBAN, beginsaldo_cent: 0, vorig: o.nieuwste }, 'x'), 'gewijzigd');
      assert.equal(await o.opslag.nieuwBoekjaar({ jaar: o.nieuwste + 1, iban: IBAN, beginsaldo_cent: 0, vorig: o.nieuwste }, 'x'), 'bestaat');
      assert.equal(await o.opslag.nieuwBoekjaar({ jaar: 2050, iban: IBAN, beginsaldo_cent: 0, vorig: null }, 'x'), 'gewijzigd', 'eerste jaar terwijl er al jaren zijn');
      assert.equal(await o.opslag.boekjaar(o.nieuwste + 2), null);
      assert.equal((await o.opslag.boekjaar(o.nieuwste)).afgesloten, true, 'alleen door de geslaagde aanvraag afgesloten');
    });

    test('rol lezen: 403 op nieuw boekjaar, afsluiten en heropenen (V5); bekijken mag; zonder eigen Origin 403 (R8)', async () => {
      const o = maak();
      const nieuw = { jaar: o.nieuwste + 1, beginsaldo: '0', iban: IBAN };
      for (const pad of ['/api/beheer/boekjaren', `/api/beheer/boekjaren/${o.nieuwste}/afsluiten`, `/api/beheer/boekjaren/${o.dicht}/heropenen`]) {
        assert.equal((await vraag(o.opslag, pad, { methode: 'POST', body: nieuw, rol: 'lezen' })).status, 403, `lezen ${pad}`);
        assert.equal((await vraag(o.opslag, pad, { methode: 'POST', body: nieuw, origin: null })).status, 403, `zonder Origin ${pad}`);
        assert.equal((await vraag(o.opslag, pad, { methode: 'POST', body: nieuw, origin: 'https://ander.voorbeeld.test' })).status, 403, `vreemde Origin ${pad}`);
      }
      assert.equal((await vraag(o.opslag, '/api/beheer/boekjaren', { rol: null })).status, 403, 'niet ingelogd');
      assert.equal((await vraag(o.opslag, '/api/beheer/boekjaren/voorstel', { rol: 'lezen' })).status, 200);
      assert.equal((await vraag(o.opslag, `/api/beheer/boekjaren/${o.nieuwste}`, { rol: 'lezen' })).status, 200);
      const jaren = (await jsonVan(await vraag(o.opslag, '/api/beheer/boekjaren', { rol: 'lezen' }))).data.boekjaren;
      assert.equal(jaren[0].jaar, o.nieuwste, 'niets aangemaakt');
      assert.equal(jaren.find((j) => j.jaar === o.dicht).afgesloten, true, 'niets heropend');
    });
  });
}

test('zonder opslag: 503 op alle routes van boekjaren', async () => {
  for (const [pad, methode] of [['/api/beheer/boekjaren', 'GET'], ['/api/beheer/boekjaren/voorstel', 'GET'], ['/api/beheer/boekjaren', 'POST'], ['/api/beheer/boekjaren/2027/afsluiten', 'POST']]) {
    assert.equal((await vraag(null, pad, { methode, body: methode === 'POST' ? {} : undefined })).status, 503, pad);
  }
});

// =====================================================================
// R13: geen bedragen, IBAN of e-mailadressen in logs
// =====================================================================
test('logs: geen beginsaldo, IBAN of adressen bij aanmaken, afsluiten, een fout en een fout in de opslag', async () => {
  const regels = [];
  const oud = { log: console.log, warn: console.warn, error: console.error, info: console.info, debug: console.debug };
  for (const k of Object.keys(oud)) console[k] = (...a) => regels.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : String(x))).join(' '));
  const j = new Date().getFullYear();
  try {
    const opslag = maakTestOpslag();
    await post(opslag, '/api/beheer/boekjaren', { jaar: j + 2, beginsaldo: '777,77', iban: IBAN });
    await post(opslag, `/api/beheer/boekjaren/${j + 2}/afsluiten`);
    await post(opslag, '/api/beheer/boekjaren', { jaar: j + 9, beginsaldo: '-777,77', iban: 'NL00TEST0000000000' }); // 422
    const kapot = { ...opslag, nieuwBoekjaar: async () => { throw new Error(`${IBAN} 77777`); }, boekingen: async () => { throw new Error(`${IBAN} 77777`); } };
    assert.equal((await vraag(kapot, '/api/beheer/boekjaren', { methode: 'POST', body: { jaar: j + 3, beginsaldo: '777,77', iban: IBAN } })).status, 500);
    assert.equal((await vraag(kapot, `/api/beheer/boekjaren/${j}`)).status, 500);
  } finally { Object.assign(console, oud); }
  assert.ok(regels.length >= 2, 'de fouten zijn wel gelogd (met een code)');
  for (const r of regels) {
    for (const geheim of [IBAN, '777,77', '77777', 'NL00TEST', '@']) assert.ok(!r.includes(geheim), `log bevat "${geheim}": ${r}`);
    assert.match(r, /^beheer: [a-z-]+ \/[a-z/:]+$/, `alleen code en route: ${r}`);
  }
});

// =====================================================================
// Scherm: patroon van boekingen.js (textContent, alleen de eigen API, geen mail) en R1; geen migratie nodig
// =====================================================================
test('overzicht.js: tekst via textContent, geen eigen fetch (api uit boekingen.js), geen mail; geladen als module', () => {
  const js = lees('public/beheer/overzicht.js');
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  assert.doesNotMatch(js, /\bfetch\s*\(/);
  assert.doesNotMatch(js, /mailto:|send_email|EmailMessage/);
  assert.match(js, /from '\.\/boekingen\.js'/);
  assert.match(lees('public/beheer/index.html'), /<script src="\/beheer\/overzicht\.js" type="module"><\/script>/);
  for (const f of ['src/beheer/boekjaar.js', 'src/beheer/boekjaar-api.js', 'src/beheer/saldi.js']) assert.doesNotMatch(lees(f), /send_email|EmailMessage|cloudflare:email|\bfetch\s*\(/, f);
});

test('R1: geen echte e-mailadressen in de nieuwe bestanden (alleen voorbeeld.test)', () => {
  for (const f of ['src/beheer/boekjaar.js', 'src/beheer/boekjaar-api.js', 'src/beheer/saldi.js', 'public/beheer/overzicht.js', 'tests/beheer-boekjaar.test.js', 'tests/e2e/beheer-boekjaar.spec.js']) {
    for (const m of lees(f).matchAll(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g)) assert.match(m[0], /@voorbeeld\.test$/i, `${f}: ${m[0]}`);
  }
});
