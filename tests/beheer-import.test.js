// Beheer S5: boekjaar importeren uit de Excel (brief 2026-11-07-beheer-administratie, S5 criteria 1–8, R2, R3, R8, R13, R18).
// De fixture (tests/fixtures/administratie-voorbeeld.xlsx) is VERZONNEN en gemaakt met scripts/maak-fixture.mjs; de verwachte
// uitkomst staat met de hand berekend in administratie-voorbeeld.json (niet met de app- of exportcode). Aangepaste kopieën
// (afwijkende indeling, rijen die niet kloppen, een ander jaar) worden hier in de test opgebouwd, zonder extra bestand.
// De API-toetsen draaien op de echte SQL van de migraties (node:sqlite) én op de geheugenopslag van de testmodus.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { leesImport, maandVanTab, datumUitGetal, datumUitCel, MAX_BESTAND, MELDING_BESTAND } from '../src/beheer/import.js';
import { openZip, heeftZipHandtekening, ZipFout } from '../src/beheer/zip.js';
import { leesWerkblad, celAdres, kolomNaam, ontsnap } from '../src/beheer/xlsx.js';
import { maandSaldi } from '../src/beheer/saldi.js';
import { btwOverzicht } from '../src/beheer/btw.js';
import { behandelBeheer } from '../src/beheer/api.js';
import { maakD1Opslag } from '../src/beheer/opslag.js';
import { maakTestOpslag } from '../scripts/beheer-testopslag.mjs';
import { fixtureModel, bouwXlsx, maakZip, FIXTURE_PAD } from '../scripts/maak-fixture.mjs';

const lees = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const FIXTURE = new Uint8Array(readFileSync(FIXTURE_PAD));
const VERWACHT = JSON.parse(lees('tests/fixtures/administratie-voorbeeld.json'));
const BASIS = 'https://luxmini.nl';
const kloon = (v) => JSON.parse(JSON.stringify(v));

/** Een kopie van het model voor een ander jaar (alle datums en D1). */
function metJaar(model, jaar) {
  const m = kloon(model);
  m.jaar = jaar;
  for (const mnd of m.maanden) for (const r of Object.values(mnd.rijen)) if (r.A && r.A.datum) r.A.datum = `${jaar}${r.A.datum.slice(4)}`;
  return m;
}
const maand = (model, naam) => model.maanden.find((m) => m.naam === naam);

// ---------- Fixture (criterium 1, 7; R2, R3) ----------
describe('fixture', () => {
  test('het bestand in de repo is precies wat scripts/maak-fixture.mjs maakt (verzonnen, reproduceerbaar)', () => {
    assert.deepEqual(Buffer.from(bouwXlsx(fixtureModel())), Buffer.from(FIXTURE));
  });

  test('R2: in de fixture staat geen IBAN behalve het testnummer NL00TEST0000000000', async () => {
    const zip = openZip(FIXTURE);
    let alles = '';
    for (const naam of zip.namen) alles += await zip.lees(naam);
    const ibans = alles.match(/\b[A-Z]{2}[0-9]{2}[A-Z0-9]{4}[0-9]{7,}\b/g) || [];
    assert.ok(ibans.length > 0, 'het testnummer staat erin');
    assert.deepEqual([...new Set(ibans)], ['NL00TEST0000000000']);
  });

  test('R3: .gitignore sluit *.xlsx uit, met alleen de fixture als uitzondering', () => {
    const regels = lees('.gitignore').split('\n').map((r) => r.trim());
    assert.ok(regels.includes('*.xlsx'));
    assert.deepEqual(regels.filter((r) => r.startsWith('!') && /xlsx/.test(r)), ['!tests/fixtures/administratie-voorbeeld.xlsx']);
  });

  test('de fixture heeft wat criterium 1 vraagt: formules in I, J, AB–AD en de somrij, C10 met opgeslagen waarde, datumgetallen, gedeelde en inline teksten', async () => {
    const zip = openZip(FIXTURE);
    const jan = await zip.lees('xl/worksheets/sheet1.xml');
    assert.match(jan, /<c r="I17"[^>]*><f>IF\(H17=1,D17\/121\*21,0\)<\/f><\/c>/);
    assert.match(jan, /<c r="AD18"[^>]*><f>AB18\+AC18<\/f><\/c>/);
    assert.match(jan, /<c r="C10"[^>]*><f>[^<]+<\/f><v>537\.3<\/v><\/c>/);
    assert.match(jan, /<c r="D21"[^>]*><f>SUM\(D17:D20\)<\/f><\/c>/);
    assert.match(jan, /<c r="A17" s="1"><v>45294<\/v><\/c>/); // 3 januari 2024 als datumgetal
    assert.match(await zip.lees('xl/worksheets/sheet2.xml'), /t="inlineStr"><is><t xml:space="preserve">=verzonnen/);
    assert.match(await zip.lees('xl/sharedStrings.xml'), /<si><r><t xml:space="preserve">Verzonnen <\/t><\/r><r><rPr><b\/><\/rPr>/);
    // somrij per maand op een andere rij
    const somrijen = fixtureModel().maanden.map((m) => m.somrij);
    assert.ok(new Set(somrijen).size >= 5);
  });
});

// ---------- Lezen (criterium 2, 7) ----------
describe('import van de fixture', () => {
  test('alle verzonnen boekingen komen terug met de juiste velden en bedragen in centen', async () => {
    const uit = await leesImport(FIXTURE);
    assert.equal(uit.soort, 'ok');
    assert.equal(uit.jaar, VERWACHT.jaar);
    assert.equal(uit.iban, VERWACHT.iban);
    assert.equal(uit.beginsaldo_cent, VERWACHT.beginsaldo_cent);
    assert.deepEqual(uit.boekingen, VERWACHT.boekingen);
    assert.equal(uit.aantal, 23);
    assert.equal(uit.overgeslagen, 0);
    assert.equal(uit.klopt, true);
  });

  test('de omschrijving die met "=" begint blijft tekst', async () => {
    const uit = await leesImport(FIXTURE);
    const b = uit.boekingen.find((x) => x.omschrijving.startsWith('='));
    assert.equal(b.omschrijving, '=verzonnen tekst, geen formule');
    assert.equal(typeof b.omschrijving, 'string');
  });

  test('de totalen per maand en kwartaal zijn gelijk aan de JSON (met de hand berekend)', async () => {
    const uit = await leesImport(FIXTURE);
    const saldi = maandSaldi(uit.beginsaldo_cent, uit.boekingen);
    for (const v of VERWACHT.maanden) {
      const s = saldi[v.maand - 1];
      assert.deepEqual({ maand: s.maand, aantal: s.aantal, begin_cent: s.begin_cent, bij_cent: s.bij_cent, af_cent: s.af_cent, eind_cent: s.eind_cent }, v, `maand ${v.maand}`);
      const m = uit.maanden[v.maand - 1];
      assert.equal(m.aantal, v.aantal);
      assert.equal(m.eind_berekend_cent, v.eind_cent);
      assert.equal(m.eind_excel_cent, v.eind_cent, `C10 van maand ${v.maand}`);
      assert.equal(m.klopt, true);
      assert.deepEqual(m.meldingen, []);
    }
    const btw = btwOverzicht(uit.boekingen);
    for (const v of VERWACHT.kwartalen) {
      const k = btw.kwartalen[v.kwartaal - 1];
      assert.deepEqual({ kwartaal: k.kwartaal, omzet_cent: k.omzet_cent, btw_cent: k.btw_cent, voorbelasting_cent: k.voorbelasting_cent, saldo_cent: k.saldo_cent }, v);
    }
    const j = VERWACHT.heel_jaar;
    assert.equal(uit.boekingen.length, j.aantal);
    assert.equal(saldi[11].eind_cent, j.eind_cent);
    assert.equal(saldi.reduce((s, m) => s + m.bij_cent, 0), j.bij_cent);
    assert.equal(saldi.reduce((s, m) => s + m.af_cent, 0), j.af_cent);
    assert.deepEqual([btw.jaar.omzet_cent, btw.jaar.btw_cent, btw.jaar.voorbelasting_cent, btw.jaar.saldo_cent], [j.omzet_cent, j.btw_cent, j.voorbelasting_cent, j.saldo_cent]);
  });

  test('alle btw-codes, bank en kas, een privéstorting, een verdeling over twee rubrieken en een lege maand', async () => {
    const uit = await leesImport(FIXTURE);
    assert.deepEqual([...new Set(uit.boekingen.map((b) => b.btw_code))].sort(), [0, 1, 2]);
    assert.deepEqual([...new Set(uit.boekingen.map((b) => b.rekening))].sort(), ['bank', 'kas']);
    assert.ok(uit.boekingen.some((b) => b.richting === 'ontvangen' && b.verdeling[0].rubriekcode === 510));
    assert.ok(uit.boekingen.some((b) => b.verdeling.length === 2));
    assert.equal(uit.maanden[6].aantal, 0);
    // de rubriekkolommen volgens de aangenomen indeling (V15): elke code komt voor
    const codes = new Set(uit.boekingen.flatMap((b) => b.verdeling.map((v) => v.rubriekcode)));
    for (const c of [510, 1300, 1400, 1500, 4000, 4100, 4200, 4300, 4400, 4500, 4600, 4700, 4800]) assert.ok(codes.has(c), `rubriek ${c}`);
  });

  test('extra tabbladen (bijv. OB Aangifte) doen niet mee; tabnamen mogen een jaartal of afkorting hebben', async () => {
    const m = fixtureModel();
    m.extraBladen = [{ naam: 'OB Aangifte' }, { naam: 'Q1 Belastingdienst' }];
    maand(m, 'Maart').naam = 'mrt 2024';
    maand(m, 'September').naam = 'SEPT';
    const uit = await leesImport(bouwXlsx(m));
    assert.equal(uit.soort, 'ok');
    assert.equal(uit.aantal, 23);
    assert.equal(maandVanTab('Januari'), 1);
    assert.equal(maandVanTab('  december 2027 '), 12);
    assert.equal(maandVanTab('OB Aangifte'), 0);
  });
});

// ---------- Afwijkende indeling (criterium 5; O47) ----------
describe('afwijkende indeling', () => {
  test('ontbrekend tabblad, tekst in een rubriekkolom, lege D1, geen somrij en geen boekingen vanaf rij 17: elk genoemd, niets opgeslagen', async () => {
    const m = fixtureModel();
    m.maanden = m.maanden.filter((x) => x.naam !== 'Mei');
    maand(m, 'April').rijen[17].S = 'tekst'; // tekst in de rubriekkolom S
    maand(m, 'Juni').d1 = null;
    maand(m, 'Augustus').zonderSomrij = true;
    const okt = maand(m, 'Oktober');
    okt.rijen = {};
    okt.somrij = 12; // de tabel begint hoger dan rij 17
    const uit = await leesImport(bouwXlsx(m));
    assert.equal(uit.soort, 'indeling');
    assert.deepEqual(uit.indeling, [
      'Tabblad Mei ontbreekt.',
      'April, kolom S, rij 17: hier staat tekst in plaats van een bedrag.',
      'Juni: cel D1 (jaar) is leeg.',
      'Augustus: geen somrij gevonden onder de boekingen.',
      'Oktober: er staan geen boekingen vanaf rij 17.',
    ]);
    // nooit een bedrag of omschrijving in de regels
    for (const r of uit.indeling) {
      assert.doesNotMatch(r, /€|[0-9],[0-9]{2}|Verzonnen|verzonnen/);
    }
    assert.equal(uit.boekingen, undefined);
  });

  test('D1 die verschilt van januari, twee tabbladen voor één maand en een leeg rekeningnummer', async () => {
    const m = fixtureModel();
    maand(m, 'Juli').d1 = 2023;
    maand(m, 'Januari').iban = '';
    m.maanden.push({ ...kloon(maand(m, 'Maart')), naam: 'maart (2)' });
    m.maanden.at(-1).naam = 'Mrt';
    const uit = await leesImport(bouwXlsx(m));
    assert.equal(uit.soort, 'indeling');
    assert.ok(uit.indeling.includes('Er zijn twee tabbladen voor maart.'));
    assert.ok(uit.indeling.includes('Januari: cel E6 (rekeningnummer) is leeg.'));
    assert.ok(uit.indeling.includes('Juli: cel D1 (jaar) is anders dan in januari.'));
  });
});

// ---------- Rijen die niet kloppen (criterium 3) ----------
describe('rijen en controle', () => {
  test('elke rij die niet klopt staat bij zijn maand met rij en gevolg; niets valt stil weg', async () => {
    const m = fixtureModel();
    const mrt = maand(m, 'Maart');
    mrt.rijen[18].A = 'gisteren'; // geen leesbare datum
    mrt.rijen[19].A = { datum: '2023-03-29' }; // buiten het boekjaar
    const jun = maand(m, 'Juni');
    jun.rijen[17].S = 15; // verdeling telt niet op (18 → 15)
    jun.rijen[18].M = 5; // M staat aan de kant van de ontvangsten, de boeking is een uitgave
    const sep = maand(m, 'September');
    sep.rijen[18].A = { datum: '2024-10-02' }; // valt in oktober
    const nov = maand(m, 'November');
    nov.rijen[17].F = 3; // twee bedragen (F en G)
    nov.rijen[18].H = 5; // btw-code 5
    const uit = await leesImport(bouwXlsx(m));
    assert.equal(uit.soort, 'ok');
    const meld = (n) => uit.maanden[n - 1].meldingen.map((x) => x.tekst);
    assert.deepEqual(meld(3), [
      'Maart, rij 18: geen leesbare datum. Deze rij wordt niet opgeslagen.',
      'Maart, rij 19: de datum valt buiten 2024. Deze rij wordt niet opgeslagen.',
    ]);
    assert.deepEqual(meld(6), [
      'Juni, rij 17: de verdeling over de rubrieken telt niet op tot het bedrag. Wordt wel opgeslagen; de Controle in Overzicht meldt hem daarna.',
      'Juni, rij 18: in kolom M staat een bedrag, maar de boeking is een uitgave. Dat bedrag telt niet mee in de verdeling.',
    ]);
    assert.deepEqual(meld(9), ['September, rij 18: de datum valt in oktober. De boeking komt daar te staan.']);
    assert.deepEqual(meld(11), [
      'November, rij 17: meer dan één bedrag in de kolommen D tot en met G. Deze rij wordt niet opgeslagen.',
      'November, rij 18: de btw-code in kolom H is geen 0, 1 of 2. Deze rij wordt niet opgeslagen.',
    ]);
    assert.equal(uit.overgeslagen, 4);
    assert.equal(uit.aantal, 23 - 4);
    assert.equal(uit.klopt, false);
    // maart: twee rijen minder dan in de Excel → eindsaldo wijkt af; juni: verdeling → wijkt af; juli (geen meldingen) klopt nog niet,
    // want het saldo loopt door
    assert.equal(uit.maanden[2].klopt, false);
    assert.notEqual(uit.maanden[2].eind_berekend_cent, uit.maanden[2].eind_excel_cent);
    assert.equal(uit.maanden[0].klopt, true);
    // september en oktober: de boeking staat in oktober (datum), de Excel heeft hem in september
    assert.equal(uit.boekingen.filter((b) => b.datum.startsWith('2024-10')).length, 2);
    // de opgeslagen rij met een te kleine verdeling houdt zijn verdeling
    assert.deepEqual(uit.boekingen.find((b) => b.omschrijving === 'Verzonnen verzekering').verdeling, [{ rubriekcode: 4000, bedrag_cent: 1500 }]);
  });

  test('een C10 zonder opgeslagen waarde wijkt af en wordt genoemd', async () => {
    const m = fixtureModel();
    maand(m, 'Mei').c10 = null;
    const uit = await leesImport(bouwXlsx(m));
    assert.equal(uit.maanden[4].klopt, false);
    assert.equal(uit.maanden[4].eind_excel_cent, null);
    assert.match(uit.maanden[4].meldingen[0].tekst, /^Mei: cel C10 \(eindsaldo\) heeft geen opgeslagen waarde\./);
  });

  test('datums: Excel-datumgetal (1900 en 1904), tekst dd-mm-jjjj en jjjj-mm-dd', () => {
    assert.equal(datumUitGetal(45294), '2024-01-03');
    assert.equal(datumUitGetal(45294.75), '2024-01-03');
    assert.equal(datumUitGetal(61), '1900-03-01');
    assert.equal(datumUitGetal(45294 - 1462, true), '2024-01-03');
    assert.equal(datumUitCel({ soort: 'tekst', waarde: '3-1-2024' }), '2024-01-03');
    assert.equal(datumUitCel({ soort: 'tekst', waarde: '2024-01-03' }), '2024-01-03');
    assert.equal(datumUitCel({ soort: 'tekst', waarde: '31-02-2024' }), null);
    assert.equal(datumUitCel({ soort: 'tekst', waarde: 'morgen' }), null);
  });
});

// ---------- Zip en xlsx (criterium 6, R18) ----------
describe('zip en xlsx lezen', () => {
  test('alleen een zip met een werkmap is een xlsx (controle op de inhoud, niet op de naam)', async () => {
    assert.equal(heeftZipHandtekening(FIXTURE), true);
    assert.equal(heeftZipHandtekening(new TextEncoder().encode('Datum;Bedrag')), false);
    assert.deepEqual(await leesImport(new TextEncoder().encode('Datum;Bedrag\n')), { soort: 'bestand', fout: MELDING_BESTAND.geenXlsx });
    // een zip zonder werkmap (bijv. een gewone zip of een Word-bestand)
    const zip = maakZip([['tekst.txt', Buffer.from('hallo')]]);
    assert.deepEqual(await leesImport(zip), { soort: 'bestand', fout: MELDING_BESTAND.geenXlsx });
    // een afgebroken bestand
    assert.deepEqual(await leesImport(FIXTURE.slice(0, 4000)), { soort: 'bestand', fout: MELDING_BESTAND.geenXlsx });
  });

  test('opgeslagen (methode 0) en deflate (methode 8) worden allebei gelezen', async () => {
    const zip = openZip(maakZip([['a.txt', Buffer.from('één')], ['b.txt', Buffer.from('twee')]], { opgeslagen: ['a.txt'] }));
    assert.equal(await zip.lees('a.txt'), 'één');
    assert.equal(await zip.lees('b.txt'), 'twee');
    assert.equal(await zip.lees('c.txt'), null);
  });

  test('kapotte deflate-gegevens geven een nette fout', async () => {
    const goed = maakZip([['a.txt', Buffer.from('x'.repeat(2000))]]);
    const kapot = new Uint8Array(goed);
    for (let i = 40; i < 50; i++) kapot[i] = 0xff;
    await assert.rejects(openZip(kapot).lees('a.txt'), ZipFout);
  });

  test('cellen: adressen, entiteiten, inline tekst, formule met opgeslagen waarde, voorvoegsels', () => {
    assert.deepEqual(celAdres('AB17'), { kolom: 28, rij: 17 });
    assert.equal(kolomNaam(27), 'AA');
    assert.equal(ontsnap('a &amp; b &#38; c &#x26; &lt;'), 'a & b & c & <');
    const rijen = leesWerkblad('<x:worksheet><x:sheetData><x:row r="3"><x:c r="A3" t="inlineStr"><x:is><x:t>=1+1</x:t></x:is></x:c>'
      + '<x:c r="C3"><x:f>C1+C2</x:f><x:v>12.5</x:v></x:c><x:c r="D3" t="s"><x:v>0</x:v></x:c><x:c r="E3"><x:f>E1</x:f></x:c></x:row></x:sheetData></x:worksheet>', ['gedeeld']);
    const r = rijen.get(3);
    assert.deepEqual(r.get(1), { soort: 'tekst', waarde: '=1+1', formule: false });
    assert.equal(r.get(3).waarde, 12.5);
    assert.equal(r.get(3).formule, true);
    assert.equal(r.get(4).waarde, 'gedeeld');
    assert.equal(r.get(5).soort, 'leeg');
  });

  test('R18: geen nieuwe afhankelijkheden; de Worker-code importeert geen bibliotheek voor zip of xlsx', () => {
    const pakket = JSON.parse(lees('package.json'));
    assert.deepEqual(Object.keys(pakket.dependencies || {}), []);
    for (const f of ['src/beheer/zip.js', 'src/beheer/xlsx.js', 'src/beheer/import.js', 'src/beheer/import-api.js']) {
      for (const [, van] of lees(f).matchAll(/from '([^']+)'/g)) assert.match(van, /^\.\.?\//, `${f} importeert ${van}`);
    }
  });
});

// ---------- API (criterium 2–6, 8; R8, R13) ----------
let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch { /* oudere Node */ }
const zonderSqlite = !DatabaseSync && 'node:sqlite niet beschikbaar';
const wacht = () => new Promise((r) => setImmediate(r));

function maakD1() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(lees('migrations/0001_beheer.sql'));
  db.exec(lees('migrations/0002_facturen.sql'));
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
// D1: 2026 afgesloten (2 boekingen), 2027 open met 7 verzonnen boekingen, 2028 open en leeg.
function d1Opslag() {
  const { db, d1 } = maakD1();
  db.exec("INSERT INTO boekjaren (jaar, afgesloten, iban, beginsaldo_cent) VALUES (2026, 1, 'NL00TEST0000000000', 20000), (2027, 0, 'NL00TEST0000000000', 25300), (2028, 0, 'NL00TEST0000000000', 38310)");
  const rijen = [
    [2026, '2026-11-04', 'ontvangen', 6500, 1300], [2026, '2026-12-18', 'uitgegeven', 1200, 4600],
    [2027, '2027-01-05', 'ontvangen', 3500, 1300], [2027, '2027-01-12', 'uitgegeven', 1895, 4200], [2027, '2027-01-31', 'uitgegeven', 450, 4300],
    [2027, '2027-03-03', 'ontvangen', 5000, 1300], [2027, '2027-03-15', 'uitgegeven', 695, 4100], [2027, '2027-06-20', 'ontvangen', 10000, 510],
    [2027, '2027-06-21', 'uitgegeven', 2450, 1400],
  ];
  rijen.forEach(([jaar, datum, richting, bedrag, rubriek], i) => {
    db.exec(`INSERT INTO boekingen (jaar, datum, omschrijving, rekening, richting, bedrag_cent, btw_code) VALUES (${jaar}, '${datum}', 'Oud verzonnen ${i}', 'bank', '${richting}', ${bedrag}, 0)`);
    db.exec(`INSERT INTO verdeling VALUES (${i + 1}, ${rubriek}, ${bedrag})`);
  });
  return { db, opslag: maakD1Opslag(d1), open: 2027, dicht: 2026, leeg: 2028, aantalOpen: 7 };
}
// Testopslag: het jaar ervoor dicht, het lopende jaar open (7 boekingen), het jaar erna open en leeg.
function geheugenOpslag() {
  const j = new Date().getFullYear();
  return { opslag: maakTestOpslag(), open: j, dicht: j - 1, leeg: j + 1, aantalOpen: 7 };
}
const OPSLAGEN = [
  ['D1 (node:sqlite, echte migraties)', d1Opslag, zonderSqlite],
  ['geheugenopslag (testmodus)', geheugenOpslag, false],
];

const WIE = { schrijven: { email: 'schrijver@voorbeeld.test', rol: 'schrijven' }, lezen: { email: 'meekijker@voorbeeld.test', rol: 'lezen' } };
const assets = { fetch: async () => new Response('beheer', { status: 200 }) };
async function stuur(opslag, pad, bytes, { rol = 'schrijven', origin = BASIS, methode = 'POST' } = {}) {
  const headers = { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
  if (origin) headers.Origin = origin;
  const request = new Request(BASIS + pad, { method: methode, headers, body: methode === 'GET' ? undefined : bytes });
  const res = await behandelBeheer(request, { wieIsHet: async () => WIE[rol] || null, opslag, assets });
  let data = {};
  try { data = await res.json(); } catch { data = {}; }
  return { status: res.status, data, headers: res.headers };
}
const haal = async (opslag, pad) => {
  const res = await behandelBeheer(new Request(BASIS + pad), { wieIsHet: async () => WIE.schrijven, opslag, assets });
  return { status: res.status, data: await res.json() };
};

for (const [naam, maak, skip] of OPSLAGEN) {
  describe(`API import: ${naam}`, { skip }, () => {
    test('voorvertoning van een nieuw jaar: niets opgeslagen, wat er gebeurt en per maand de controle', async () => {
      const o = maak();
      const voor = await haal(o.opslag, '/api/beheer/boekjaren');
      const r = await stuur(o.opslag, '/api/beheer/import/voorvertoning', FIXTURE);
      assert.equal(r.status, 200);
      assert.equal(r.data.soort, 'voorvertoning');
      assert.equal(r.data.jaar, 2024);
      assert.equal(r.data.aantal, 23);
      assert.equal(r.data.klopt, true);
      assert.deepEqual(r.data.boekjaar, { soort: 'nieuw', verwacht: 'nieuw', aantal_nu: 0 });
      assert.equal(r.data.maanden.length, 12);
      assert.equal(r.data.boekingen, undefined, 'de voorvertoning stuurt de boekingen zelf niet terug');
      assert.equal(r.headers.get('Cache-Control'), 'no-store');
      assert.deepEqual(await haal(o.opslag, '/api/beheer/boekjaren'), voor);
    });

    test('importeren in een nieuw jaar: aangemaakt met rekeningnummer en beginsaldo, boekingen en overzicht zoals de JSON, niet afgesloten', async () => {
      const o = maak();
      const r = await stuur(o.opslag, '/api/beheer/import?verwacht=nieuw', FIXTURE);
      assert.equal(r.status, 201);
      assert.deepEqual(r.data, { jaar: 2024, aantal: 23, overgeslagen: 0, vervangen: 0 });
      const bj = await haal(o.opslag, '/api/beheer/boekjaren/2024');
      assert.equal(bj.data.boekjaar.afgesloten, false);
      assert.equal(bj.data.boekjaar.iban, 'NL00TEST0000000000');
      assert.equal(bj.data.boekjaar.beginsaldo_cent, 50000);
      assert.equal(bj.data.boekjaar.eindsaldo_cent, VERWACHT.heel_jaar.eind_cent);
      const lijst = await haal(o.opslag, '/api/beheer/boekingen?jaar=2024');
      const terug = lijst.data.boekingen.map((b) => ({ datum: b.datum, omschrijving: b.omschrijving, dagafschrift_nr: b.dagafschrift_nr || null, rekening: b.rekening,
        richting: b.richting, bedrag_cent: b.bedrag_cent, btw_code: b.btw_code, verdeling: b.verdeling }));
      const sorteer = (l) => [...l].sort((a, b) => a.datum.localeCompare(b.datum) || a.omschrijving.localeCompare(b.omschrijving));
      assert.deepEqual(sorteer(terug), sorteer(VERWACHT.boekingen));
      const ov = await haal(o.opslag, '/api/beheer/overzicht?jaar=2024');
      assert.deepEqual(ov.data.overzicht.maanden.map((m) => m.eind_cent), VERWACHT.maanden.map((m) => m.eind_cent));
      assert.deepEqual(ov.data.btw.kwartalen.map((k) => k.saldo_cent), VERWACHT.kwartalen.map((k) => k.saldo_cent));
      assert.equal(ov.data.overzicht.controle.klopt, true);
      // nog een keer met "nieuw": het jaar bestaat nu, dus 409 en niets dubbel
      const nogEens = await stuur(o.opslag, '/api/beheer/import?verwacht=nieuw', FIXTURE);
      assert.equal(nogEens.status, 409);
      assert.equal((await haal(o.opslag, '/api/beheer/boekingen?jaar=2024')).data.boekingen.length, 23);
    });

    test('vervangen in een open jaar met boekingen: alleen met de juiste verwachting, alles in één keer', async () => {
      const o = maak();
      const bestand = bouwXlsx(metJaar(fixtureModel(), o.open));
      const v = await stuur(o.opslag, '/api/beheer/import/voorvertoning', bestand);
      assert.equal(v.data.boekjaar.soort, 'vervang');
      assert.equal(v.data.boekjaar.aantal_nu, o.aantalOpen);
      assert.equal(v.data.boekjaar.verwacht, `vervang-${o.aantalOpen}`);
      assert.equal((await stuur(o.opslag, '/api/beheer/import?verwacht=leeg', bestand)).status, 409);
      assert.equal((await stuur(o.opslag, `/api/beheer/import?verwacht=vervang-${o.aantalOpen + 1}`, bestand)).status, 409);
      assert.equal((await haal(o.opslag, `/api/beheer/boekingen?jaar=${o.open}`)).data.boekingen.length, o.aantalOpen);
      const r = await stuur(o.opslag, `/api/beheer/import?verwacht=vervang-${o.aantalOpen}`, bestand);
      assert.equal(r.status, 201);
      assert.equal(r.data.vervangen, o.aantalOpen);
      const lijst = (await haal(o.opslag, `/api/beheer/boekingen?jaar=${o.open}`)).data.boekingen;
      assert.equal(lijst.length, 23);
      assert.ok(lijst.every((b) => !/^Oud verzonnen|^Test/.test(b.omschrijving)), 'de oude boekingen zijn weg');
      assert.equal((await haal(o.opslag, `/api/beheer/boekjaren/${o.open}`)).data.boekjaar.beginsaldo_cent, 50000);
      // de verdeling over twee rubrieken staat bij de juiste boeking
      const twee = lijst.find((b) => b.omschrijving === 'Verzonnen inkoop en telefoon');
      assert.deepEqual(twee.verdeling, [{ rubriekcode: 1400, bedrag_cent: 5000 }, { rubriekcode: 4600, bedrag_cent: 1050 }]);
    });

    test('een leeg jaar: "leeg" en daarna gevuld', async () => {
      const o = maak();
      const bestand = bouwXlsx(metJaar(fixtureModel(), o.leeg));
      const v = await stuur(o.opslag, '/api/beheer/import/voorvertoning', bestand);
      assert.equal(v.data.boekjaar.soort, 'leeg');
      assert.equal(typeof v.data.boekjaar.beginsaldo_nu_cent, 'number');
      assert.equal((await stuur(o.opslag, '/api/beheer/import?verwacht=leeg', bestand)).status, 201);
      assert.equal((await haal(o.opslag, `/api/beheer/boekingen?jaar=${o.leeg}`)).data.boekingen.length, 23);
    });

    test('een afgesloten jaar: wel de voorvertoning, opslaan geeft 403', async () => {
      const o = maak();
      const bestand = bouwXlsx(metJaar(fixtureModel(), o.dicht));
      const v = await stuur(o.opslag, '/api/beheer/import/voorvertoning', bestand);
      assert.equal(v.status, 200);
      assert.equal(v.data.boekjaar.soort, 'afgesloten');
      assert.equal(v.data.boekjaar.verwacht, null);
      const r = await stuur(o.opslag, '/api/beheer/import?verwacht=vervang-2', bestand);
      assert.equal(r.status, 403);
      assert.equal(r.data.fout, `Boekjaar ${o.dicht} is afgesloten. Heropen het eerst onder Overzicht als je het wilt vervangen.`);
    });

    test('bij een afwijking alleen met akkoord; een afwijkende indeling nooit', async () => {
      const o = maak();
      const m = fixtureModel();
      maand(m, 'Maart').rijen[18].A = 'gisteren';
      const bestand = bouwXlsx(m);
      const zonder = await stuur(o.opslag, '/api/beheer/import?verwacht=nieuw', bestand);
      assert.equal(zonder.status, 422);
      assert.equal(zonder.data.velden.akkoord, 'Zet eerst het vinkje als je toch wilt importeren.');
      assert.equal((await haal(o.opslag, '/api/beheer/boekjaren/2024')).status, 404);
      const met = await stuur(o.opslag, '/api/beheer/import?verwacht=nieuw&akkoord=ja', bestand);
      assert.equal(met.status, 201);
      assert.equal(met.data.aantal, 22);
      assert.equal(met.data.overgeslagen, 1);

      const o2 = maak();
      const anders = fixtureModel();
      anders.maanden.pop();
      const ind = await stuur(o2.opslag, '/api/beheer/import/voorvertoning', bouwXlsx(anders));
      assert.deepEqual(ind.data, { soort: 'indeling', indeling: ['Tabblad December ontbreekt.'] });
      const op = await stuur(o2.opslag, '/api/beheer/import?verwacht=nieuw&akkoord=ja', bouwXlsx(anders));
      assert.equal(op.status, 422);
      assert.equal((await haal(o2.opslag, '/api/beheer/boekjaren/2024')).status, 404);
    });

    test('criterium 6: geen xlsx, leeg en groter dan 5 MB met de teksten van het bestandsveld', async () => {
      const o = maak();
      const csv = await stuur(o.opslag, '/api/beheer/import/voorvertoning', new TextEncoder().encode('Datum;Bedrag'));
      assert.equal(csv.status, 422);
      assert.equal(csv.data.velden.bestand, 'Dit is geen Excel-bestand (.xlsx). Een ouder .xls-bestand sla je eerst in Excel op als .xlsx.');
      const leeg = await stuur(o.opslag, '/api/beheer/import/voorvertoning', new Uint8Array(0));
      assert.equal(leeg.status, 422);
      assert.equal(leeg.data.velden.bestand, 'Kies eerst je Excel-bestand.');
      const groot = new Uint8Array(MAX_BESTAND + 1);
      groot.set([0x50, 0x4b, 0x03, 0x04]);
      const g = await stuur(o.opslag, '/api/beheer/import/voorvertoning', groot);
      assert.equal(g.status, 413);
      assert.equal(g.data.velden.bestand, 'Dit bestand is groter dan 5 MB. Kies de Excel van één boekjaar.');
      // de grens zelf mag (een zip van precies 5 MB wordt gelezen; hier is hij kapot, dus "geen xlsx")
      const precies = new Uint8Array(MAX_BESTAND);
      precies.set([0x50, 0x4b, 0x03, 0x04]);
      assert.equal((await stuur(o.opslag, '/api/beheer/import/voorvertoning', precies)).status, 422);
    });

    test('R8: rol lezen, zonder Origin en met een vreemde Origin 403; GET 405; zonder opslag 503', async () => {
      const o = maak();
      for (const pad of ['/api/beheer/import/voorvertoning', '/api/beheer/import?verwacht=nieuw']) {
        assert.equal((await stuur(o.opslag, pad, FIXTURE, { rol: 'lezen' })).status, 403);
        assert.equal((await stuur(o.opslag, pad, FIXTURE, { origin: null })).status, 403);
        assert.equal((await stuur(o.opslag, pad, FIXTURE, { origin: 'https://ergens.voorbeeld.test' })).status, 403);
        assert.equal((await stuur(o.opslag, pad, FIXTURE, { methode: 'GET' })).status, 405);
        assert.equal((await stuur(null, pad, FIXTURE)).status, 503);
      }
      assert.equal((await haal(o.opslag, '/api/beheer/boekjaren/2024')).status, 404);
    });

    test('alles of niets: een veranderde toestand of een fout halverwege laat alles zoals het was', async () => {
      const o = maak();
      const { boekingen } = await leesImport(bouwXlsx(metJaar(fixtureModel(), o.open)));
      const voor = (await haal(o.opslag, `/api/beheer/boekingen?jaar=${o.open}`)).data.boekingen;
      const begin = (await haal(o.opslag, `/api/beheer/boekjaren/${o.open}`)).data.boekjaar.beginsaldo_cent;
      // toestand anders dan de voorvertoning
      assert.equal(await o.opslag.importeerBoekjaar({ jaar: o.open, iban: 'NL00TEST0000000000', beginsaldo_cent: 1, boekingen, verwacht: { bestaat: true, aantal: 99 } }, 'x'), 'gewijzigd');
      assert.equal(await o.opslag.importeerBoekjaar({ jaar: o.open, iban: 'NL00TEST0000000000', beginsaldo_cent: 1, boekingen, verwacht: { bestaat: false } }, 'x'), 'gewijzigd');
      // een fout halverwege (een rubriek die niet bestaat): de hele batch wordt teruggedraaid
      const kapot = kloon(boekingen);
      kapot[20].verdeling = [{ rubriekcode: 9999, bedrag_cent: 1 }];
      await assert.rejects(o.opslag.importeerBoekjaar({ jaar: o.open, iban: 'NL00TEST0000000000', beginsaldo_cent: 1, boekingen: kapot, verwacht: { bestaat: true, aantal: o.aantalOpen } }, 'x'));
      assert.deepEqual((await haal(o.opslag, `/api/beheer/boekingen?jaar=${o.open}`)).data.boekingen, voor);
      assert.equal((await haal(o.opslag, `/api/beheer/boekjaren/${o.open}`)).data.boekjaar.beginsaldo_cent, begin);
    });

    test('R13 en criterium 6: geen bedragen, omschrijvingen of rekeningnummer in logs, en het bestand wordt niet bewaard', async () => {
      const o = maak();
      const oud = { log: console.log, warn: console.warn, error: console.error, info: console.info, debug: console.debug };
      const regels = [];
      for (const k of Object.keys(oud)) console[k] = (...a) => regels.push(a.map(String).join(' '));
      try {
        await stuur(o.opslag, '/api/beheer/import/voorvertoning', FIXTURE);
        await stuur(o.opslag, '/api/beheer/import?verwacht=nieuw', FIXTURE);
        await stuur(o.opslag, '/api/beheer/import/voorvertoning', new TextEncoder().encode('geen xlsx'));
        const m = fixtureModel();
        m.maanden.pop();
        await stuur(o.opslag, '/api/beheer/import/voorvertoning', bouwXlsx(m));
      } finally { Object.assign(console, oud); }
      const alles = regels.join('\n');
      assert.doesNotMatch(alles, /Verzonnen|verzonnen|NL00TEST|537|65,00|6500|50000/);
      if (o.db) {
        // geen nieuwe tabel en nergens de bytes van het bestand
        const tabellen = o.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name);
        assert.ok(!tabellen.some((t) => /import|bestand|upload/i.test(t)));
        for (const t of tabellen) {
          for (const rij of o.db.prepare(`SELECT * FROM "${t}"`).all()) {
            assert.ok(!Object.values(rij).some((v) => v instanceof Uint8Array || (typeof v === 'string' && v.startsWith('PK'))), `tabel ${t}`);
          }
        }
      }
    });
  });
}
