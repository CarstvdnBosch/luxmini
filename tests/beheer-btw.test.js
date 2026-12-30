// Beheer S4: btw per kwartaal (brief 2026-11-07-beheer-administratie, S4 criteria 1–3, R12, R13; O40).
// Rekenen in src/beheer/btw.js (gedeelde module, ook voor de export S6) en de route GET /api/beheer/overzicht.
// Alle gegevens zijn verzonnen. De verwachte bedragen zijn met de hand uitgerekend (de berekening staat in de commentaren),
// niet met de app-code. Breuken: x / 121 × 21 en x / 1,21 = x × 100 / 121.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { btwRegel, btwOverzicht, naarCent, aangifte } from '../src/beheer/btw.js';
import { kwartaalStand } from '../public/beheer/reken.js';
import { behandelBeheer } from '../src/beheer/api.js';
import { maakD1Opslag } from '../src/beheer/opslag.js';
import { maakTestOpslag } from '../scripts/beheer-testopslag.mjs';

const lees = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const BASIS = 'https://luxmini.nl';

let id = 0;
// boeking met één rubriek (standaard Verkopen 1300)
const b = (datum, richting, rekening, bedrag_cent, btw_code, rubriekcode = 1300) =>
  ({ id: ++id, datum, richting, rekening, bedrag_cent, btw_code, verdeling: [{ rubriekcode, bedrag_cent }] });
const kort = (w) => [w.omzet_cent, w.btw_cent, w.voorbelasting_cent, w.saldo_cent];

// =====================================================================
// Kolom I, J en M per regel (criterium 1, met de verschillen uit V10)
// =====================================================================
describe('btw per regel, zoals kolom I, J en M van de Excel', () => {
  test('kolom I: alleen een bank-ontvangst met btw-code 1; kas telt niet mee (V10)', () => {
    // € 121,00 / 121 × 21 = € 21,00 → teller 12100 × 21 = 254100 (in 1/121 cent)
    assert.equal(btwRegel(b('2027-01-05', 'ontvangen', 'bank', 12100, 1)).i_121, 254100);
    assert.equal(btwRegel(b('2027-01-05', 'ontvangen', 'kas', 12100, 1)).i_121, 0, 'kas');
    assert.equal(btwRegel(b('2027-01-05', 'ontvangen', 'bank', 12100, 0)).i_121, 0, 'code 0');
    assert.equal(btwRegel(b('2027-01-05', 'ontvangen', 'bank', 12100, 2)).i_121, 0, 'code 2 bij een ontvangst');
    assert.equal(btwRegel(b('2027-01-05', 'uitgegeven', 'bank', 12100, 1, 4200)).i_121, 0, 'code 1 bij een uitgave (D is leeg)');
  });

  test('kolom J: alleen een bank-uitgave met btw-code 2; kas telt niet mee (V10)', () => {
    // € 60,50 / 121 × 21 = € 10,50 → teller 6050 × 21 = 127050
    assert.equal(btwRegel(b('2027-01-12', 'uitgegeven', 'bank', 6050, 2, 4200)).j_121, 127050);
    assert.equal(btwRegel(b('2027-01-12', 'uitgegeven', 'kas', 6050, 2, 4200)).j_121, 0, 'kas');
    assert.equal(btwRegel(b('2027-01-12', 'uitgegeven', 'bank', 6050, 0, 4200)).j_121, 0, 'code 0');
    assert.equal(btwRegel(b('2027-01-12', 'uitgegeven', 'bank', 6050, 1, 4200)).j_121, 0, 'code 1 bij een uitgave');
    assert.equal(btwRegel(b('2027-01-12', 'ontvangen', 'bank', 6050, 2)).j_121, 0, 'code 2 bij een ontvangst (E is leeg)');
  });

  test('kolom M: het bedrag op Verkopen 1300 bij een ontvangst, bank én kas, ongeacht de btw-code (V10)', () => {
    assert.equal(btwRegel(b('2027-03-03', 'ontvangen', 'bank', 5000, 1)).m_cent, 5000);
    assert.equal(btwRegel(b('2027-03-03', 'ontvangen', 'kas', 5000, 1)).m_cent, 5000, 'kas telt wel mee voor de omzet');
    assert.equal(btwRegel(b('2027-03-03', 'ontvangen', 'kas', 5000, 0)).m_cent, 5000, 'ook met btw-code 0');
    assert.equal(btwRegel(b('2027-03-03', 'ontvangen', 'bank', 5000, 1, 1500)).m_cent, 0, 'andere rubriek');
    assert.equal(btwRegel(b('2027-03-03', 'uitgegeven', 'bank', 5000, 1)).m_cent, 0, 'M staat aan de ontvangstkant');
    // de verdeling telt (zoals kolom M), niet het totaalbedrag: € 40,00 ontvangen, waarvan € 30,00 op 1300 en € 10,00 op 1500
    assert.equal(btwRegel({ datum: '2027-03-20', richting: 'ontvangen', rekening: 'bank', bedrag_cent: 4000, btw_code: 1,
      verdeling: [{ rubriekcode: 1300, bedrag_cent: 3000 }, { rubriekcode: 1500, bedrag_cent: 1000 }] }).m_cent, 3000);
  });

  test('een boeking zonder leesbare datum telt niet mee (zelfde filter als de saldi)', () => {
    assert.deepEqual(btwRegel(b('onbekend', 'ontvangen', 'bank', 12100, 1)), { m_cent: 0, i_121: 0, j_121: 0 });
    assert.equal(btwOverzicht([b('2027-13-01', 'ontvangen', 'bank', 12100, 1)]).jaar.omzet_cent, 0);
  });
});

// =====================================================================
// Aangifte per kwartaal en jaar (criterium 1 en 3)
// =====================================================================
describe('aangifte per kwartaal: 1a omzet, 1a btw, 5b voorbelasting, saldo', () => {
  test('omzet = som M / 1,21; btw = omzet × 0,21; voorbelasting = som J; saldo = btw − voorbelasting', () => {
    const o = btwOverzicht([
      b('2027-01-05', 'ontvangen', 'bank', 12100, 1), // M 121,00; I 21,00
      b('2027-02-10', 'ontvangen', 'kas', 24200, 1), // M 242,00; geen I (kas)
      b('2027-02-11', 'uitgegeven', 'bank', 6050, 2, 4200), // J 10,50
      b('2027-02-12', 'uitgegeven', 'kas', 6050, 2, 4200), // geen J (kas)
      b('2027-03-01', 'ontvangen', 'bank', 10000, 0, 510), // privé: niets
    ]);
    const k = o.kwartalen[0];
    // M = 363,00 → omzet 363,00 / 1,21 = 300,00; btw 300,00 × 0,21 = 63,00; voorbelasting 10,50; saldo 63,00 − 10,50 = 52,50
    assert.deepEqual(kort(k), [30000, 6300, 1050, 5250]);
    assert.equal(k.verkopen_cent, 36300);
    assert.equal(k.af_te_dragen_cent, 2100, 'kolom I: alleen de bank-ontvangst (21,00)');
    assert.equal(k.aantal, 5);
    assert.deepEqual([k.van, k.tot], [1, 3]);
    assert.deepEqual(o.kwartalen.slice(1).map(kort), [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  });

  test('kwartaalgrens: 31 maart hoort bij het 1e, 1 april bij het 2e kwartaal; 30 juni / 1 juli en 30 sept. / 1 okt. ook', () => {
    const o = btwOverzicht([
      b('2027-03-31', 'ontvangen', 'bank', 12100, 1), b('2027-04-01', 'uitgegeven', 'bank', 12100, 2, 1400),
      b('2027-06-30', 'ontvangen', 'bank', 24200, 1), b('2027-07-01', 'ontvangen', 'bank', 36300, 1),
      b('2027-09-30', 'uitgegeven', 'bank', 6050, 2, 4500), b('2027-10-01', 'ontvangen', 'kas', 6050, 1),
      b('2027-12-31', 'uitgegeven', 'bank', 1210, 2, 4800),
    ]);
    assert.deepEqual(o.kwartalen.map(kort), [
      [10000, 2100, 0, 2100], // 121,00 / 1,21 = 100,00; btw 21,00
      [20000, 4200, 2100, 2100], // 242,00 → 200,00 en 42,00; J 121,00 / 121 × 21 = 21,00
      [30000, 6300, 1050, 5250], // 363,00 → 300,00 en 63,00; J 60,50 → 10,50
      [5000, 1050, 210, 840], // kas 60,50 → 50,00 en 10,50; J 12,10 → 2,10
    ]);
    assert.deepEqual(o.kwartalen.map((k) => k.aantal), [1, 2, 2, 2]);
    assert.deepEqual(o.maanden.map((m) => m.aantal), [0, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1]);
    // jaar: M 786,50 → 650,00 en 136,50; J 21,00 + 10,50 + 2,10 = 33,60; saldo 102,90
    assert.deepEqual(kort(o.jaar), [65000, 13650, 3360, 10290]);
  });

  test('positief saldo = te betalen, negatief = terug te vragen (O5)', () => {
    const o = btwOverzicht([b('2027-04-15', 'uitgegeven', 'bank', 24200, 2, 1400), b('2027-05-01', 'ontvangen', 'bank', 6050, 1)]);
    // omzet 60,50 / 1,21 = 50,00; btw 10,50; voorbelasting 242,00 / 121 × 21 = 42,00; saldo 10,50 − 42,00 = −31,50
    assert.deepEqual(kort(o.kwartalen[1]), [5000, 1050, 4200, -3150]);
  });

  test('afronding pas bij weergave (R12): het kwartaal is niet de som van afgeronde regels of maanden', () => {
    // drie verkopen van € 1,00 in januari, februari en maart
    const o = btwOverzicht([b('2027-01-10', 'ontvangen', 'bank', 100, 1), b('2027-02-10', 'ontvangen', 'bank', 100, 1), b('2027-03-10', 'ontvangen', 'bank', 100, 1)]);
    // per maand: omzet 1,00 / 1,21 = 0,826… → € 0,83; btw 0,21 / 1,21 = 0,1735… → € 0,17
    assert.deepEqual(o.maanden.slice(0, 3).map((m) => [m.omzet_cent, m.btw_cent]), [[83, 17], [83, 17], [83, 17]]);
    // kwartaal exact: omzet 3,00 / 1,21 = 2,479… → € 2,48 (niet 3 × 0,83 = 2,49); btw 0,63 / 1,21 = 0,5206… → € 0,52 (niet 0,51)
    const k = o.kwartalen[0];
    assert.deepEqual([k.omzet_cent, k.btw_cent], [248, 52]);
    assert.deepEqual([k.omzet_121, k.btw_121], [30000, 6300], 'de exacte tellers (in 1/121 cent) gaan mee voor de export');
    // ook het jaar komt uit de exacte kwartalen: twee kwartalen met elk € 1,00
    const t = btwOverzicht([b('2027-01-10', 'ontvangen', 'bank', 100, 1), b('2027-04-10', 'ontvangen', 'bank', 100, 1)]);
    // per kwartaal omzet € 0,83; jaar 2,00 / 1,21 = 1,652… → € 1,65 (niet 0,83 + 0,83 = 1,66)
    assert.deepEqual([t.kwartalen[0].omzet_cent, t.kwartalen[1].omzet_cent, t.jaar.omzet_cent], [83, 83, 165]);
    // het saldo komt uit de exacte btw en voorbelasting, niet uit de afgeronde: € 1,00 verkocht en € 0,50 ingekocht (code 2)
    const s = btwOverzicht([b('2027-01-10', 'ontvangen', 'bank', 100, 1), b('2027-01-11', 'uitgegeven', 'bank', 50, 2, 4200)]);
    // btw € 0,17, voorbelasting 0,50 × 21 / 121 = 0,0867… → € 0,09; saldo (2100 − 1050) / 121 = 8,677… cent → € 0,09 (17 − 9 = 8 zou fout zijn)
    assert.deepEqual(kort(s.kwartalen[0]), [83, 17, 9, 9]);
  });

  test('naarCent rondt op hele centen af, ook negatief, en geeft nooit −0', () => {
    assert.equal(naarCent(60), 0); // 0,4958… cent
    assert.equal(naarCent(61), 1); // 0,5041… cent
    assert.equal(naarCent(-60), 0);
    assert.ok(Object.is(naarCent(-60), 0), 'geen −0');
    assert.equal(naarCent(-61), -1);
    assert.equal(naarCent(121 * 1234), 1234);
    assert.deepEqual(kort(aangifte()), [0, 0, 0, 0]);
  });

  test('geen boekingen: alles € 0,00 en aantal 0', () => {
    const o = btwOverzicht([]);
    assert.equal(o.noemer, 121);
    assert.deepEqual(o.kwartalen.map((k) => k.aantal), [0, 0, 0, 0]);
    assert.deepEqual(kort(o.jaar), [0, 0, 0, 0]);
  });
});

// =====================================================================
// Stand van een kwartaal in het scherm (O40)
// =====================================================================
test('kwartaalStand: klaar, lopend of nog niet begonnen, op dezelfde maanden als het maandoverzicht', () => {
  const mei = new Date(2027, 4, 15);
  // lopend jaar, 15 mei, boekingen t/m juni: Q1 voorbij, Q2 loopt (mei), Q3 en Q4 nog niet begonnen
  assert.deepEqual([1, 2, 3, 4].map((k) => kwartaalStand(2027, k, 6, mei)), ['klaar', 'lopend', 'nog-niet', 'nog-niet']);
  // een boeking in augustus (toekomst): Q3 is dan begonnen maar niet af
  assert.deepEqual([1, 2, 3, 4].map((k) => kwartaalStand(2027, k, 8, mei)), ['klaar', 'lopend', 'lopend', 'nog-niet']);
  // 31 maart: Q1 loopt nog; 1 april: Q1 klaar, Q2 loopt
  assert.deepEqual([1, 2].map((k) => kwartaalStand(2027, k, 0, new Date(2027, 2, 31))), ['lopend', 'nog-niet']);
  assert.deepEqual([1, 2].map((k) => kwartaalStand(2027, k, 0, new Date(2027, 3, 1))), ['klaar', 'lopend']);
  // voorbij jaar: alles klaar; 29 december: Q4 loopt nog
  assert.deepEqual([1, 2, 3, 4].map((k) => kwartaalStand(2026, k, 0, mei)), ['klaar', 'klaar', 'klaar', 'klaar']);
  assert.deepEqual([1, 2, 3, 4].map((k) => kwartaalStand(2027, k, 6, new Date(2027, 11, 29))), ['klaar', 'klaar', 'klaar', 'lopend']);
  // toekomstig jaar zonder boekingen: niets begonnen
  assert.deepEqual([1, 2, 3, 4].map((k) => kwartaalStand(2028, k, 0, mei)), ['nog-niet', 'nog-niet', 'nog-niet', 'nog-niet']);
});

test('één rekenmodule: de route gebruikt btw.js, btw.js rondt niet per tarief af (btwUitIncl) en het scherm rekent niets', () => {
  assert.match(lees('src/beheer/overzicht-api.js'), /import \{ btwOverzicht \} from '\.\/btw\.js'/);
  assert.doesNotMatch(lees('src/beheer/btw.js'), /btwUitIncl|Math\.round|toFixed/);
  const scherm = lees('public/beheer/overzicht.js');
  assert.doesNotMatch(scherm, /\/\s*121|\*\s*0?[.,]21|\/\s*1[.,]21|_121/, 'het scherm rekent geen btw uit');
});

// =====================================================================
// API op beide opslagen
// =====================================================================
let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch { /* oudere Node */ }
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
  return { db, d1: { prepare: (sql) => stmt(sql), async batch(l) { await wacht(); db.exec('BEGIN'); try { const u = l.map((s) => s._uit()); db.exec('COMMIT'); return u; } catch (e) { db.exec('ROLLBACK'); throw e; } } } };
}
// dezelfde verzonnen boekingen als het lopende jaar en het jaar ervoor van de testopslag, met hun btw-codes
const RIJEN = [
  [2026, '2026-11-04', 'ontvangen', 'bank', 6500, 1, 1300], [2026, '2026-12-18', 'uitgegeven', 'bank', 1200, 2, 4600],
  [2027, '2027-01-05', 'ontvangen', 'bank', 3500, 1, 1300], [2027, '2027-01-12', 'uitgegeven', 'bank', 1895, 2, 4200],
  [2027, '2027-01-31', 'uitgegeven', 'bank', 450, 0, 4300], [2027, '2027-03-03', 'ontvangen', 'kas', 5000, 1, 1300],
  [2027, '2027-03-15', 'uitgegeven', 'bank', 695, 0, 4100], [2027, '2027-06-20', 'ontvangen', 'bank', 10000, 0, 510],
  [2027, '2027-06-21', 'uitgegeven', 'bank', 2450, 2, 1400],
];
function d1Opslag() {
  const { db, d1 } = maakD1();
  db.exec("INSERT INTO boekjaren (jaar, afgesloten, iban, beginsaldo_cent) VALUES (2026, 1, 'NL00TEST0000000000', 20000), (2027, 0, 'NL00TEST0000000000', 25300)");
  RIJEN.forEach(([jaar, datum, richting, rekening, bedrag, code, rubriek], i) => {
    db.exec(`INSERT INTO boekingen (jaar, datum, omschrijving, rekening, richting, bedrag_cent, btw_code) VALUES (${jaar}, '${datum}', 'Verzonnen ${i}', '${rekening}', '${richting}', ${bedrag}, ${code})`);
    db.exec(`INSERT INTO verdeling VALUES (${i + 1}, ${rubriek}, ${bedrag})`);
  });
  return { opslag: maakD1Opslag(d1), jaar: 2027 };
}
const geheugenOpslag = () => ({ opslag: maakTestOpslag(), jaar: new Date().getFullYear() });
const OPSLAGEN = [
  ['D1 (node:sqlite, echte migraties)', d1Opslag, !DatabaseSync && 'node:sqlite niet beschikbaar'],
  ['geheugenopslag (testmodus)', geheugenOpslag, false],
];
const WIE = { schrijven: { email: 'schrijver@voorbeeld.test', rol: 'schrijven' }, lezen: { email: 'meekijker@voorbeeld.test', rol: 'lezen' } };
const assets = { fetch: async () => new Response('beheer', { status: 200 }) };
async function vraag(opslag, pad, { rol = 'schrijven' } = {}) {
  const res = await behandelBeheer(new Request(BASIS + pad, { headers: { Origin: BASIS } }), { wieIsHet: async () => (rol ? WIE[rol] : null), opslag, assets });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  return { status: res.status, data };
}

for (const [naam, maak, skip] of OPSLAGEN) {
  describe(`btw via de API — ${naam}`, { skip }, () => {
    test('GET /api/beheer/overzicht geeft de btw per kwartaal en voor het jaar, ook voor rol lezen (O41)', async () => {
      const { opslag, jaar } = maak();
      for (const rol of ['schrijven', 'lezen']) {
        const r = await vraag(opslag, `/api/beheer/overzicht?jaar=${jaar}`, { rol });
        assert.equal(r.status, 200, rol);
        const btw = r.data.btw;
        // 1e kwartaal: M = 35,00 (bank) + 50,00 (kas) = 85,00 → omzet 85,00 / 1,21 = 70,247… → € 70,25;
        //   btw 17,85 / 1,21 = 14,752… → € 14,75; J = 18,95 × 21 / 121 = 3,288… → € 3,29 (bankkosten code 0, porto code 0: niets);
        //   saldo (178500 − 39795) / 121 = 1146,32… cent → te betalen € 11,46; kolom I alleen de bank: 35,00 × 21 / 121 = 6,074… → € 6,07
        // 2e kwartaal: privé-storting (510, code 0) telt niet; J = 24,50 × 21 / 121 = 4,252… → € 4,25; saldo −€ 4,25 → terug te vragen
        assert.deepEqual(btw.kwartalen.map(kort), [[7025, 1475, 329, 1146], [0, 0, 425, -425], [0, 0, 0, 0], [0, 0, 0, 0]]);
        assert.equal(btw.kwartalen[0].af_te_dragen_cent, 607);
        // jaar: voorbelasting (39795 + 51450) / 121 = 754,09… → € 7,54; saldo (178500 − 91245) / 121 = 721,11… → € 7,21
        assert.deepEqual(kort(btw.jaar), [7025, 1475, 754, 721]);
        // het jaar ervoor (afgesloten): 4e kwartaal 65,00 → omzet 53,719… → € 53,72; btw 11,280… → € 11,28;
        //   J 12,00 × 21 / 121 = 2,082… → € 2,08; saldo (136500 − 25200) / 121 = 919,83… → te betalen € 9,20
        const vorig = await vraag(opslag, `/api/beheer/overzicht?jaar=${jaar - 1}`, { rol });
        assert.deepEqual(vorig.data.btw.kwartalen.map(kort), [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [5372, 1128, 208, 920]]);
      }
    });
  });
}

// =====================================================================
// Logs (R13)
// =====================================================================
test('logs: het btw-overzicht schrijft niets met bedragen of omschrijvingen naar de console (R13)', async () => {
  const regels = [];
  const oud = { log: console.log, warn: console.warn, error: console.error, info: console.info, debug: console.debug };
  for (const k of Object.keys(oud)) console[k] = (...a) => regels.push(a.map(String).join(' '));
  try {
    const opslag = maakTestOpslag({ afwijkend: true });
    const j = new Date().getFullYear();
    await vraag(opslag, `/api/beheer/overzicht?jaar=${j}`);
    await vraag(opslag, `/api/beheer/overzicht?jaar=${j - 1}`, { rol: 'lezen' });
    const kapot = { ...opslag, boekingen: async () => { throw new Error('Testverkoop grote order 1234567'); } };
    assert.equal((await vraag(kapot, `/api/beheer/overzicht?jaar=${j}`)).status, 500);
  } finally { Object.assign(console, oud); }
  const alles = regels.join('\n');
  for (const verboden of ['Testverkoop', 'grote order', '1234567', '7025', '1475', '70,25', '11,46']) assert.ok(!alles.includes(verboden), `"${verboden}" in de logs`);
});
