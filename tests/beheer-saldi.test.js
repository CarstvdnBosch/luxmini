// Beheer S3: maandoverzicht met saldi en controle (brief 2026-11-07-beheer-administratie, S3 criteria 1–5, R8, R12, R13; O38).
// Rekenen in src/beheer/saldi.js (één gedeelde module), de route GET /api/beheer/overzicht en het overzicht bij de boekingenlijst.
// De API-toetsen draaien op de echte SQL van de migraties (node:sqlite) én op de geheugenopslag van de testmodus.
// Alle gegevens zijn verzonnen; de verwachte bedragen zijn met de hand uitgerekend (in de commentaren), niet met de app-code.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { maandSaldi, rekeningSaldi, jaarOverzicht, verdelingKlopt, maandVan, eindsaldo, totalen, teltMee } from '../src/beheer/saldi.js';
import { zichtbareMaanden, laatsteDag, maandNaam, toonBedrag } from '../public/beheer/reken.js';
import { behandelBeheer } from '../src/beheer/api.js';
import { maakD1Opslag } from '../src/beheer/opslag.js';
import { maakTestOpslag } from '../scripts/beheer-testopslag.mjs';

const lees = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const BASIS = 'https://luxmini.nl';

let id = 0;
const b = (datum, richting, bedrag_cent, rekening = 'bank', verdeling = null) =>
  ({ id: ++id, datum, richting, rekening, bedrag_cent, verdeling: verdeling || [{ rubriekcode: 1300, bedrag_cent }] });

// =====================================================================
// Rekenen per maand (criterium 1 en 5)
// =====================================================================
describe('saldi per maand', () => {
  // S3b (brief 2026-12-30-beheer-bank-kas): de regel is per rekening; deze toets verwachtte eerst bank en kas samen (161,55)
  test('beginsaldo januari = beginsaldo boekjaar; per rekening bij = ontvangsten, af = uitgaven; eind = begin + bij − af', () => {
    const lijst = [
      b('2027-01-05', 'ontvangen', 3500), b('2027-01-06', 'ontvangen', 5000, 'kas'),
      b('2027-01-12', 'uitgegeven', 1895), b('2027-01-31', 'uitgegeven', 450, 'kas'),
    ];
    const bank = rekeningSaldi(10000, lijst, 'bank');
    const kas = rekeningSaldi(0, lijst, 'kas');
    assert.equal(bank.length, 12);
    // bank: 100,00 + 35,00 − 18,95 = 116,05; kas: 0,00 + 50,00 − 4,50 = 45,50
    assert.deepEqual(bank[0], { maand: 1, begin_cent: 10000, bij_cent: 3500, af_cent: 1895, eind_cent: 11605, aantal: 2, afwijkend: [] });
    assert.deepEqual(kas[0], { maand: 1, begin_cent: 0, bij_cent: 5000, af_cent: 450, eind_cent: 4550, aantal: 2, afwijkend: [] });
  });

  test('het saldo schuift door: beginsaldo van een maand = eindsaldo van de maand ervoor, ook over lege maanden heen', () => {
    // S3b: alleen de bank (de kasboeking in maart telt niet mee); eerst stond hier bank en kas samen
    const m = rekeningSaldi(25300, [
      b('2027-01-05', 'ontvangen', 3500), b('2027-01-12', 'uitgegeven', 1895), b('2027-01-31', 'uitgegeven', 450),
      b('2027-03-03', 'ontvangen', 5000, 'kas'), b('2027-03-15', 'uitgegeven', 695),
      b('2027-06-20', 'ontvangen', 10000), b('2027-06-21', 'uitgegeven', 2450),
    ], 'bank');
    // januari 253,00 + 35,00 − 18,95 − 4,50 = 264,55; februari leeg; maart − 6,95 = 257,60; juni + 100,00 − 24,50 = 333,10
    const eind = [26455, 26455, 25760, 25760, 25760, 33310, 33310, 33310, 33310, 33310, 33310, 33310];
    assert.deepEqual(m.map((x) => x.eind_cent), eind);
    for (let i = 1; i < 12; i++) assert.equal(m[i].begin_cent, m[i - 1].eind_cent, `begin maand ${i + 1} = eind maand ${i}`);
    // lege maand: geen boekingen, bij en af 0, begin = eind
    assert.deepEqual(m[1], { maand: 2, begin_cent: 26455, bij_cent: 0, af_cent: 0, eind_cent: 26455, aantal: 0, afwijkend: [] });
    assert.equal(m[11].eind_cent, eindsaldo(25300, []) + 3500 + 10000 - 1895 - 450 - 695 - 2450);
  });

  test('negatieve saldi: rood staan mag, ook als beginsaldo, en wordt getoond als "− € …"', () => {
    const m = maandSaldi(-1250, [b('2027-02-01', 'uitgegeven', 1000), b('2027-04-01', 'ontvangen', 5000)]);
    assert.equal(m[0].eind_cent, -1250);
    assert.equal(m[1].eind_cent, -2250); // −12,50 − 10,00
    assert.equal(m[3].eind_cent, 2750); // −22,50 + 50,00
    assert.equal(toonBedrag(m[1].eind_cent), '\u2212 € 22,50');
    assert.equal(toonBedrag(m[0].begin_cent), '\u2212 € 12,50');
  });

  test('afronding pas bij weergave: alles in gehele centen, zonder kommagetallen (R12)', () => {
    // 0,10 + 0,20 is in centen precies 30 (als kommagetal 0.30000000000000004)
    const m = maandSaldi(0, [b('2027-05-01', 'ontvangen', 10), b('2027-05-02', 'ontvangen', 20), b('2027-05-03', 'uitgegeven', 1)]);
    assert.equal(m[4].bij_cent, 30);
    assert.equal(m[4].eind_cent, 29);
    for (const x of m) for (const k of ['begin_cent', 'bij_cent', 'af_cent', 'eind_cent']) assert.ok(Number.isInteger(x[k]), `${k} geheel`);
    assert.equal(toonBedrag(m[4].eind_cent), '€ 0,29');
    assert.equal(toonBedrag(123456), '€ 1.234,56');
  });

  test('maand uit de datum; een onleesbare datum telt nergens mee: maandSaldi, totalen en eindsaldo gelijk (één filter, ronde 2)', () => {
    assert.equal(maandVan({ datum: '2027-12-31' }), 12);
    assert.equal(maandVan({ datum: '31-12-2027' }), 0);
    assert.equal(maandVan({ datum: '2027-13-01' }), 0);
    const kapot = [{ id: 1, datum: 'kapot', richting: 'ontvangen', bedrag_cent: 100, verdeling: [] }, { id: 2, richting: 'uitgegeven', bedrag_cent: 50 }];
    for (const k of kapot) assert.equal(teltMee(k), false);
    const lijst = [...kapot, b('2027-04-01', 'ontvangen', 1000), b('2027-12-31', 'uitgegeven', 300)];
    const m = maandSaldi(500, lijst);
    assert.equal(m.reduce((s, x) => s + x.aantal, 0), 2);
    assert.deepEqual(totalen(lijst), { bij: 1000, af: 300 });
    // eindsaldo december uit de maanden = eindsaldo() van S7 = 5,00 + 10,00 − 3,00 = 12,00
    assert.equal(m[11].eind_cent, 1200);
    assert.equal(eindsaldo(500, lijst), 1200);
    assert.deepEqual(jaarOverzicht({ jaar: 2027, beginsaldo_cent: 500, boekingen: lijst }).totaal.bank, { begin_cent: 500, bij_cent: 1000, af_cent: 300, eind_cent: 1200 });
  });
});

// =====================================================================
// Controle (criterium 3; besluit hoofdsessie: (a) verdeling, (b) beginsaldo januari vs eindsaldo december vorig jaar)
// =====================================================================
describe('controle', () => {
  test('verdeling: klopt als de som van de rubrieken gelijk is aan het bedrag; geen verdeling klopt niet', () => {
    assert.equal(verdelingKlopt({ bedrag_cent: 4000, verdeling: [{ rubriekcode: 1300, bedrag_cent: 4000 }] }), true);
    assert.equal(verdelingKlopt({ bedrag_cent: 4000, verdeling: [{ rubriekcode: 1300, bedrag_cent: 3160 }, { rubriekcode: 1500, bedrag_cent: 840 }] }), true);
    assert.equal(verdelingKlopt({ bedrag_cent: 4000, verdeling: [{ rubriekcode: 1300, bedrag_cent: 4000 }, { rubriekcode: 1500, bedrag_cent: 840 }] }), false);
    assert.equal(verdelingKlopt({ bedrag_cent: 4000, verdeling: [] }), false);
  });

  test('alles klopt: geen punten', () => {
    const o = jaarOverzicht({ jaar: 2027, beginsaldo_cent: 25300, boekingen: [b('2027-01-05', 'ontvangen', 3500)],
      vorig: { jaar: 2026, beginsaldo_cent: 20000, boekingen: [b('2026-11-04', 'ontvangen', 6500), b('2026-12-18', 'uitgegeven', 1200)] } });
    assert.deepEqual(o.controle, { klopt: true, punten: [] });
    assert.deepEqual(o.totaal.bank, { begin_cent: 25300, bij_cent: 3500, af_cent: 0, eind_cent: 28800 });
    assert.deepEqual(o.totaal.kas, { begin_cent: 0, bij_cent: 0, af_cent: 0, eind_cent: 0 });
    assert.equal(o.kas_in_gebruik, false);
    assert.equal(o.laatste_maand, 1);
    assert.equal(o.aantal, 1);
  });

  test('(a) per maand de boekingen waarvan de verdeling niet optelt, met de tekst van de Worker en de link', () => {
    const fout1 = b('2027-03-20', 'ontvangen', 4000, 'bank', [{ rubriekcode: 1300, bedrag_cent: 4000 }, { rubriekcode: 1500, bedrag_cent: 840 }]);
    const fout2 = b('2027-11-02', 'uitgegeven', 1000, 'bank', [{ rubriekcode: 4200, bedrag_cent: 900 }]);
    const fout3 = b('2027-11-03', 'uitgegeven', 500, 'bank', []);
    const o = jaarOverzicht({ jaar: 2027, beginsaldo_cent: 0, boekingen: [b('2027-03-01', 'ontvangen', 100), fout1, fout2, fout3] });
    assert.equal(o.controle.klopt, false);
    assert.deepEqual(o.controle.punten.map((p) => [p.maand, p.soort, p.tekst, p.link]), [
      [3, 'verdeling', 'Maart 2027: bij 1 boeking telt de verdeling over de rubrieken niet op tot het bedrag.', 'Naar maart 2027'],
      [11, 'verdeling', 'November 2027: bij 2 boekingen telt de verdeling over de rubrieken niet op tot het bedrag.', 'Naar november 2027'],
    ]);
    assert.deepEqual(o.maanden[2].afwijkend, [fout1.id]);
    assert.deepEqual(o.maanden[10].afwijkend, [fout2.id, fout3.id]);
    // het saldo rekent met het bedrag van de boeking, niet met de verdeling (zoals kolom D–G van de Excel)
    assert.equal(o.totaal.bank.eind_cent, 100 + 4000 - 1000 - 500);
  });

  test('(b) januari: beginsaldo wijkt af van het eindsaldo december van het vorige jaar (bestaat dat jaar)', () => {
    const vorig = { jaar: 2026, beginsaldo_cent: 20000, boekingen: [b('2026-11-04', 'ontvangen', 6500), b('2026-12-18', 'uitgegeven', 1200)] };
    // eindsaldo 2026 = 200,00 + 65,00 − 12,00 = 253,00; beginsaldo 2027 = 250,00
    const o = jaarOverzicht({ jaar: 2027, beginsaldo_cent: 25000, boekingen: [b('2027-03-20', 'ontvangen', 4000, 'bank', [])], vorig });
    assert.deepEqual(o.controle.punten.map((p) => [p.maand, p.soort, p.tekst, p.link]), [
      [1, 'beginsaldo', 'Januari 2027: het beginsaldo bank wijkt af van het eindsaldo bank van december 2026.', 'Naar januari 2027'],
      [3, 'verdeling', 'Maart 2027: bij 1 boeking telt de verdeling over de rubrieken niet op tot het bedrag.', 'Naar maart 2027'],
    ]);
    assert.equal(o.controle.punten[0].vorig_eind_cent, 25300);
    // gelijk: geen punt; geen vorig jaar (eerste boekjaar): geen punt
    assert.equal(jaarOverzicht({ jaar: 2027, beginsaldo_cent: 25300, boekingen: [], vorig }).controle.klopt, true);
    assert.equal(jaarOverzicht({ jaar: 2027, beginsaldo_cent: 99, boekingen: [], vorig: null }).controle.klopt, true);
  });
});

// =====================================================================
// Zichtbare maanden (Ontwerprichting S3 punt 3, O35) en weergavehulp
// =====================================================================
test('zichtbare maanden: voorbij jaar 12; lopend jaar t/m nu of t/m de laatste maand met boekingen; toekomstig jaar t/m de laatste maand met boekingen', () => {
  const nu = new Date(2027, 3, 15); // 15 april 2027
  assert.equal(zichtbareMaanden(2026, 0, nu), 12);
  assert.equal(zichtbareMaanden(2026, 3, nu), 12);
  assert.equal(zichtbareMaanden(2027, 0, nu), 4);
  assert.equal(zichtbareMaanden(2027, 2, nu), 4);
  assert.equal(zichtbareMaanden(2027, 9, nu), 9, 'een boeking in september (vooruit geboekt): t/m september');
  assert.equal(zichtbareMaanden(2028, 0, nu), 0);
  assert.equal(zichtbareMaanden(2028, 2, nu), 2);
  assert.equal(zichtbareMaanden(2027, 0, new Date(2027, 0, 1)), 1);
  assert.equal(zichtbareMaanden(2027, 0, new Date(2027, 11, 31)), 12);
});

test('laatste dag en maandnaam', () => {
  assert.deepEqual([1, 2, 3, 4, 12].map((m) => laatsteDag(2027, m)), [31, 28, 31, 30, 31]);
  assert.equal(laatsteDag(2028, 2), 29);
  assert.equal(maandNaam(3), 'maart');
  assert.equal(maandNaam(3, true), 'Maart');
});

// =====================================================================
// Eén module (criterium 4): S7 en S3 rekenen met saldi.js; de schermen rekenen niet zelf
// =====================================================================
test('één rekenmodule: de routes gebruiken saldi.js, het scherm telt geen bedragen op', () => {
  assert.match(lees('src/beheer/overzicht-api.js'), /import \{ jaarOverzicht \} from '\.\/saldi\.js'/);
  assert.match(lees('src/beheer/boekingen-api.js'), /import \{ laadOverzicht \} from '\.\/overzicht-api\.js'/);
  assert.match(lees('src/beheer/boekjaar-api.js'), /from '\.\/saldi\.js'/);
  for (const f of ['public/beheer/overzicht.js', 'public/beheer/boekingen.js']) {
    assert.doesNotMatch(lees(f), /bedrag_cent\s*[+-]=|\.reduce\([^)]*bedrag_cent/, `${f} rekent geen saldi`);
  }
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
// Zelfde verzonnen gegevens in beide opslagen (zie scripts/beheer-testopslag.mjs); met afwijkend klopt 2027 niet (beginsaldo bank
// € 250,00, beginsaldo kas € 15,00, een dubbel getelde verkoop in maart en in juni een ontvangst op een kostenrubriek, S3b).
function d1Opslag({ afwijkend = false } = {}) {
  const { db, d1 } = maakD1();
  db.exec(`INSERT INTO boekjaren (jaar, afgesloten, iban, beginsaldo_cent, beginsaldo_kas_cent) VALUES (2026, 1, 'NL00TEST0000000000', 20000, 2000),
    (2027, 0, 'NL00TEST0000000000', ${afwijkend ? 25000 : 25300}, ${afwijkend ? 1500 : 2000})`);
  const rijen = [
    [2026, '2026-11-04', 'ontvangen', 'bank', 6500, [[1300, 6500]]], [2026, '2026-12-18', 'uitgegeven', 'bank', 1200, [[4600, 1200]]],
    [2027, '2027-01-05', 'ontvangen', 'bank', 3500, [[1300, 3500]]], [2027, '2027-01-12', 'uitgegeven', 'bank', 1895, [[4200, 1895]]],
    [2027, '2027-01-31', 'uitgegeven', 'bank', 450, [[4300, 450]]], [2027, '2027-03-03', 'ontvangen', 'kas', 5000, [[1300, 5000]]],
    [2027, '2027-03-15', 'uitgegeven', 'bank', 695, [[4100, 695]]], [2027, '2027-03-28', 'uitgegeven', 'kas', 1250, [[4100, 1250]]],
    [2027, '2027-06-20', 'ontvangen', 'bank', 10000, [[510, 10000]]],
    [2027, '2027-06-21', 'uitgegeven', 'bank', 2450, [[1400, 2450]]],
  ];
  if (afwijkend) {
    rijen.push([2027, '2027-03-20', 'ontvangen', 'bank', 4000, [[1300, 4000], [1500, 840]]], [2027, '2027-06-25', 'ontvangen', 'bank', 1234567, [[1300, 1234567]]],
      [2027, '2027-06-26', 'ontvangen', 'bank', 1500, [[4200, 1500]]]);
    db.exec("INSERT INTO boekjaren (jaar, afgesloten, iban, beginsaldo_cent, beginsaldo_kas_cent) VALUES (2028, 0, 'NL00TEST0000000000', 40000, 5250)");
  }
  rijen.forEach(([jaar, datum, richting, rekening, bedrag, verdeling], i) => {
    db.exec(`INSERT INTO boekingen (jaar, datum, omschrijving, rekening, richting, bedrag_cent, btw_code) VALUES (${jaar}, '${datum}', 'Verzonnen ${i}', '${rekening}', '${richting}', ${bedrag}, 0)`);
    for (const [r, c] of verdeling) db.exec(`INSERT INTO verdeling VALUES (${i + 1}, ${r}, ${c})`);
  });
  return { opslag: maakD1Opslag(d1), jaar: 2027 };
}
function geheugenOpslag({ afwijkend = false } = {}) {
  return { opslag: maakTestOpslag({ afwijkend }), jaar: new Date().getFullYear() };
}
const OPSLAGEN = [
  ['D1 (node:sqlite, echte migraties)', d1Opslag, !DatabaseSync && 'node:sqlite niet beschikbaar'],
  ['geheugenopslag (testmodus)', geheugenOpslag, false],
];
const WIE = { schrijven: { email: 'schrijver@voorbeeld.test', rol: 'schrijven' }, lezen: { email: 'meekijker@voorbeeld.test', rol: 'lezen' } };
const assets = { fetch: async () => new Response('beheer', { status: 200 }) };
async function vraag(opslag, pad, { methode = 'GET', rol = 'schrijven' } = {}) {
  const res = await behandelBeheer(new Request(BASIS + pad, { method: methode, headers: { Origin: BASIS } }), { wieIsHet: async () => (rol ? WIE[rol] : null), opslag, assets });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  return { status: res.status, data, headers: res.headers };
}

for (const [naam, maak, skip] of OPSLAGEN) {
  describe(`overzicht via de API — ${naam}`, { skip }, () => {
    test('GET /api/beheer/overzicht: maandsaldi, jaartotaal, alles klopt; ook voor rol lezen; headers R9', async () => {
      const { opslag, jaar } = maak();
      for (const rol of ['schrijven', 'lezen']) {
        const r = await vraag(opslag, `/api/beheer/overzicht?jaar=${jaar}`, { rol });
        assert.equal(r.status, 200, rol);
        assert.equal(r.data.jaar, jaar);
        assert.equal(r.data.beginsaldo_cent, 25300);
        assert.equal(r.data.beginsaldo_kas_cent, 2000);
        const o = r.data.overzicht;
        // S3b: bank en kas apart (eerst samen: 383,10). Bank: januari 264,55; maart − 6,95 = 257,60; juni + 100,00 − 24,50 = 333,10.
        // Kas: 20,00; maart + 50,00 − 12,50 = 57,50.
        assert.deepEqual(o.maanden.map((m) => m.bank.eind_cent), [26455, 26455, 25760, 25760, 25760, 33310, 33310, 33310, 33310, 33310, 33310, 33310]);
        assert.deepEqual(o.maanden.map((m) => m.kas.eind_cent), [2000, 2000, 5750, 5750, 5750, 5750, 5750, 5750, 5750, 5750, 5750, 5750]);
        assert.deepEqual(o.totaal.bank, { begin_cent: 25300, bij_cent: 13500, af_cent: 5490, eind_cent: 33310 });
        assert.deepEqual(o.totaal.kas, { begin_cent: 2000, bij_cent: 5000, af_cent: 1250, eind_cent: 5750 });
        assert.equal(o.kas_in_gebruik, true);
        assert.equal(o.laatste_maand, 6);
        assert.deepEqual(o.controle, { klopt: true, punten: [] });
        assert.equal(r.headers.get('Cache-Control'), 'no-store');
        assert.equal(r.headers.get('X-Robots-Tag'), 'noindex, nofollow');
      }
    });

    test('met afwijkende gegevens (O38): de controle noemt januari (beginsaldo) en maart (verdeling); de boekingenlijst markeert de boeking', async () => {
      const { opslag, jaar } = maak({ afwijkend: true });
      const r = await vraag(opslag, `/api/beheer/overzicht?jaar=${jaar}`, { rol: 'lezen' });
      assert.equal(r.status, 200);
      // S3b: per rekening een eigen regel (bank en kas) en de regel "andere kant" in juni; volgorde zoals Ontwerprichting punt 3
      assert.deepEqual(r.data.overzicht.controle.punten.map((p) => [p.soort, p.rekening ?? null, p.tekst]), [
        ['beginsaldo', 'bank', `Januari ${jaar}: het beginsaldo bank wijkt af van het eindsaldo bank van december ${jaar - 1}.`],
        ['beginsaldo', 'kas', `Januari ${jaar}: het beginsaldo kas wijkt af van het eindsaldo kas van december ${jaar - 1}.`],
        ['verdeling', null, `Maart ${jaar}: bij 1 boeking telt de verdeling over de rubrieken niet op tot het bedrag.`],
        ['andere-kant', null, `Juni ${jaar}: bij 1 boeking past de rubriek niet bij ontvangen of uitgegeven.`],
      ]);
      // bank: 250,00 + 35,00 − 18,95 − 4,50 − 6,95 + 40,00 + 100,00 − 24,50 + 12.345,67 + 15,00 = 12.730,77 (eerst samen met de kas)
      assert.equal(r.data.overzicht.totaal.bank.eind_cent, 1273077);
      // kas: 15,00 + 50,00 − 12,50 = 52,50
      assert.equal(r.data.overzicht.totaal.kas.eind_cent, 5250);
      const l = await vraag(opslag, `/api/beheer/boekingen?jaar=${jaar}`);
      assert.equal(l.status, 200);
      const maart = l.data.overzicht.maanden[2];
      const juni = l.data.overzicht.maanden[5];
      assert.equal(juni.andere_kant.length, 1);
      assert.equal(l.data.boekingen.find((x) => x.id === juni.andere_kant[0]).datum, `${jaar}-06-26`);
      assert.equal(maart.afwijkend.length, 1);
      const fout = l.data.boekingen.find((x) => x.id === maart.afwijkend[0]);
      assert.equal(fout.datum, `${jaar}-03-20`);
      assert.equal(fout.bedrag_cent, 4000);
      // de boekingenlijst en het overzicht geven dezelfde saldi (O36)
      assert.deepEqual(l.data.overzicht.maanden, r.data.overzicht.maanden);
      // leeg jaar erna (ronde 2/3): geen boekingen, maar het beginsaldo (€ 400,00) wijkt af van december (€ 12.765,77): alleen
      // regel b, zonder maandlink (er is geen januarikop) en met het eindsaldo van december in de zin
      const leeg = await vraag(opslag, `/api/beheer/overzicht?jaar=${jaar + 1}`);
      assert.equal(leeg.data.overzicht.aantal, 0);
      assert.deepEqual(leeg.data.overzicht.controle.punten.map((p) => [p.soort, p.tekst, p.link]), [
        ['beginsaldo', `Het beginsaldo bank op 1 januari ${jaar + 1} wijkt af van het eindsaldo bank van december ${jaar} (€ 12.730,77). Controleer ${jaar}.`, null],
      ]);
    });

    test('fouten: geen of ongeldig jaar 400, onbekend jaar 404, POST 405 (lezen 403), zonder opslag 503, zonder inlog 403', async () => {
      const { opslag, jaar } = maak();
      assert.equal((await vraag(opslag, '/api/beheer/overzicht')).status, 400);
      assert.equal((await vraag(opslag, '/api/beheer/overzicht?jaar=27')).status, 400);
      assert.equal((await vraag(opslag, '/api/beheer/overzicht?jaar=1999')).status, 404);
      assert.equal((await vraag(opslag, `/api/beheer/overzicht?jaar=${jaar}`, { methode: 'POST' })).status, 405);
      assert.equal((await vraag(opslag, `/api/beheer/overzicht?jaar=${jaar}`, { methode: 'POST', rol: 'lezen' })).status, 403);
      assert.equal((await vraag(null, `/api/beheer/overzicht?jaar=${jaar}`)).status, 503);
      const zonder = await vraag(opslag, `/api/beheer/overzicht?jaar=${jaar}`, { rol: null });
      assert.equal(zonder.status, 403);
      assert.equal(zonder.data, null, 'geen gegevens zonder inlog (R7)');
    });
  });
}

// =====================================================================
// Logs (R13): geen bedragen of omschrijvingen, ook niet bij een fout
// =====================================================================
test('logs: het overzicht schrijft niets met bedragen of omschrijvingen naar de console (R13)', async () => {
  const regels = [];
  const oud = { log: console.log, warn: console.warn, error: console.error, info: console.info, debug: console.debug };
  for (const k of Object.keys(oud)) console[k] = (...a) => regels.push(a.map(String).join(' '));
  try {
    const opslag = maakTestOpslag({ afwijkend: true });
    const j = new Date().getFullYear();
    await vraag(opslag, `/api/beheer/overzicht?jaar=${j}`);
    await vraag(opslag, `/api/beheer/boekingen?jaar=${j}`);
    // een fout in de opslag: alleen een code en de route
    const kapot = { ...opslag, boekjaarGegevens: async () => { throw new Error('Testverkoop dubbel geteld 4000'); } };
    assert.equal((await vraag(kapot, `/api/beheer/overzicht?jaar=${j}`)).status, 500);
  } finally { Object.assign(console, oud); }
  const alles = regels.join('\n');
  for (const verboden of ['Testverkoop', 'Testretour', 'dubbel geteld', '4000', '42010', '25000', '40,00', '1500', '52,50']) assert.ok(!alles.includes(verboden), `"${verboden}" in de logs`);
});
