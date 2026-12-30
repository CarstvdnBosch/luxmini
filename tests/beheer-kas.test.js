// Beheer S3b: bank en kas apart en de rubriek aan de goede kant (brief 2026-12-30-beheer-bank-kas, criteria 1, 2, 6, 7, 11, 12,
// 14, 16, 19). De migratie 0003 draait op node:sqlite met de echte migraties 0001–0003, ook met de SQL van vóór S3b (achterwaarts
// veilig). Alle gegevens zijn verzonnen; de verwachte bedragen zijn met de hand uitgerekend (in de commentaren).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KANTEN, kantenVan, pastBijKant, opAndereKant } from '../public/beheer/rubriek-kanten.js';
import { RUBRIEK } from '../public/beheer/export-xlsx.js';
import { RUBRIEKKOLOMMEN } from '../public/beheer/import-lezen.js';
import { jaarOverzicht, rekeningSaldi, eindsaldi } from '../src/beheer/saldi.js';
import { controleerBoeking, meldingAndereKant } from '../src/beheer/boekingen.js';
import { controleerBoekjaar } from '../src/beheer/boekjaar.js';
import { behandelBeheer } from '../src/beheer/api.js';
import { maakD1Opslag } from '../src/beheer/opslag.js';
import { maakTestOpslag } from '../scripts/beheer-testopslag.mjs';
import { iban97 } from '../src/beheer/factuur.js';

const lees = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const BASIS = 'https://luxmini.nl';
const ALLE_CODES = [510, 1300, 1400, 1500, 4000, 4100, 4200, 4300, 4400, 4500, 4600, 4700, 4800];
const IBAN = (() => { const bban = 'TEST' + '0000000042'; return `NL${String(98 - iban97(`NL00${bban}`)).padStart(2, '0')}${bban}`; })();

// ---------- D1 op node:sqlite ----------
let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch { /* oudere Node */ }
const zonderSqlite = !DatabaseSync && 'node:sqlite niet beschikbaar';
const wacht = () => new Promise((r) => setImmediate(r));
function maakD1(migraties = ['0001_beheer', '0002_facturen', '0003_kas']) {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  for (const m of migraties) db.exec(lees(`migrations/${m}.sql`));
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

// =====================================================================
// Criterium 1: migratie 0003, achterwaarts veilig
// =====================================================================
describe('migratie 0003_kas', { skip: zonderSqlite }, () => {
  test('alleen een nieuwe kolom beginsaldo_kas_cent INTEGER NOT NULL DEFAULT 0, zonder gegevens; 0001 en 0002 blijven gelijk', () => {
    const sql = lees('migrations/0003_kas.sql').replace(/--.*$/gm, '').trim();
    assert.equal(sql.replace(/\s+/g, ' '), 'ALTER TABLE boekjaren ADD COLUMN beginsaldo_kas_cent INTEGER NOT NULL DEFAULT 0;');
    assert.doesNotMatch(lees('migrations/0001_beheer.sql'), /kas_cent/);
    assert.doesNotMatch(lees('migrations/0002_facturen.sql'), /kas_cent/);
    const { db } = maakD1();
    const kol = db.prepare('PRAGMA table_info(boekjaren)').all().find((k) => k.name === 'beginsaldo_kas_cent');
    assert.ok(kol, 'kolom bestaat');
    assert.equal(kol.type, 'INTEGER');
    assert.equal(kol.notnull, 1);
    assert.equal(kol.dflt_value, '0');
  });

  test('op een bestaande database: boekjaren die er al waren krijgen beginsaldo kas 0, het beginsaldo bank blijft', () => {
    const { db } = maakD1(['0001_beheer', '0002_facturen']);
    db.exec("INSERT INTO boekjaren (jaar, afgesloten, iban, beginsaldo_cent) VALUES (2026, 1, 'NL00TEST0000000000', 20000), (2027, 0, 'NL00TEST0000000000', -1250)");
    db.exec(lees('migrations/0003_kas.sql'));
    assert.deepEqual(db.prepare('SELECT jaar, beginsaldo_cent, beginsaldo_kas_cent FROM boekjaren ORDER BY jaar').all().map((r) => ({ ...r })),
      [{ jaar: 2026, beginsaldo_cent: 20000, beginsaldo_kas_cent: 0 }, { jaar: 2027, beginsaldo_cent: -1250, beginsaldo_kas_cent: 0 }]);
  });

  test('de SQL van vóór S3b (origin/main) werkt na 0003 ongewijzigd: aanmaken, import invoegen en bijwerken, lezen', () => {
    // letterlijk de statements van src/beheer/opslag.js vóór S3b, die de nieuwe kolom niet noemen (Carst past 0003 toe vóór de merge)
    const { db } = maakD1();
    db.prepare(`INSERT INTO boekjaren (jaar, iban, beginsaldo_cent, afgesloten, aangemaakt_door)
                SELECT ?1, ?3, ?4, 0, ?5 WHERE NOT EXISTS (SELECT 1 FROM boekjaren)`).run(2027, null, 'NL00TEST0000000000', 25300, 'schrijver@voorbeeld.test');
    db.prepare('INSERT INTO boekjaren (jaar, iban, beginsaldo_cent, afgesloten, aangemaakt_door) VALUES (?1, ?2, ?3, 0, ?4)').run(2028, 'NL00TEST0000000000', 100, 'x');
    db.prepare('UPDATE boekjaren SET iban = ?2, beginsaldo_cent = ?3, gewijzigd_door = ?4, gewijzigd_op = ?5 WHERE jaar = ?1').run(2028, 'NL00TEST0000000000', 200, 'x', '2027-01-01T00:00:00Z');
    const oud = db.prepare('SELECT jaar, afgesloten, iban, beginsaldo_cent FROM boekjaren WHERE jaar = ?').get(2027);
    assert.deepEqual({ ...oud }, { jaar: 2027, afgesloten: 0, iban: 'NL00TEST0000000000', beginsaldo_cent: 25300 });
    assert.deepEqual(db.prepare('SELECT beginsaldo_cent, beginsaldo_kas_cent FROM boekjaren ORDER BY jaar').all().map((r) => ({ ...r })),
      [{ beginsaldo_cent: 25300, beginsaldo_kas_cent: 0 }, { beginsaldo_cent: 200, beginsaldo_kas_cent: 0 }]);
  });

  test('de nieuwe code leest en schrijft de kolom; NOT NULL wordt bewaakt', async () => {
    const { db, d1 } = maakD1();
    const opslag = maakD1Opslag(d1);
    assert.equal(await opslag.nieuwBoekjaar({ jaar: 2027, iban: IBAN, beginsaldo_cent: 25300, beginsaldo_kas_cent: 2000, vorig: null }, 'x'), 'ok');
    assert.deepEqual(await opslag.boekjaarGegevens(2027), { jaar: 2027, afgesloten: false, iban: IBAN, beginsaldo_cent: 25300, beginsaldo_kas_cent: 2000 });
    assert.throws(() => db.exec('UPDATE boekjaren SET beginsaldo_kas_cent = NULL'));
  });
});

// =====================================================================
// Criterium 11: KANTEN volgt de Excel; RUBRIEK (export) en RUBRIEKKOLOMMEN (import) kloppen er precies mee
// =====================================================================
describe('KANTEN', () => {
  test('510 en 1500 beide; 1300 alleen ontvangen; 1400 en 4000–4800 alleen uitgegeven; alle rubrieken van de migratie', () => {
    assert.deepEqual(Object.keys(KANTEN).map(Number).sort((a, b) => a - b), ALLE_CODES);
    const migratie = [...lees('migrations/0001_beheer.sql').matchAll(/\((\d{3,4}),\s*'/g)].map((m) => Number(m[1]));
    assert.deepEqual(migratie, ALLE_CODES);
    assert.deepEqual([...KANTEN[510]], ['ontvangen', 'uitgegeven']);
    assert.deepEqual([...KANTEN[1500]], ['ontvangen', 'uitgegeven']);
    assert.deepEqual([...KANTEN[1300]], ['ontvangen']);
    for (const c of [1400, 4000, 4100, 4200, 4300, 4400, 4500, 4600, 4700, 4800]) assert.deepEqual([...KANTEN[c]], ['uitgegeven'], String(c));
    assert.deepEqual(kantenVan(9999), []);
    assert.equal(pastBijKant(1300, 'uitgegeven'), false);
    assert.equal(pastBijKant('510', 'uitgegeven'), true);
  });

  test('de exportkolommen (RUBRIEK) en de importkolommen (RUBRIEKKOLOMMEN) zijn precies de paren uit KANTEN', () => {
    const paren = Object.entries(KANTEN).flatMap(([code, kanten]) => kanten.map((k) => `${code}:${k}`)).sort();
    assert.deepEqual(Object.keys(RUBRIEK).sort(), paren, 'export');
    assert.deepEqual(RUBRIEKKOLOMMEN.map((r) => `${r.code}:${r.kant}`).sort(), paren, 'import');
    // en dezelfde kolomletters in import en export
    for (const r of RUBRIEKKOLOMMEN) assert.equal(RUBRIEK[`${r.code}:${r.kant}`], r.letters, `${r.code}:${r.kant}`);
  });

  test('opAndereKant: een boeking met (een deel van) de verdeling op een rubriek die niet bij de richting past', () => {
    assert.equal(opAndereKant({ richting: 'ontvangen', verdeling: [{ rubriekcode: 4200, bedrag_cent: 1500 }] }), true);
    assert.equal(opAndereKant({ richting: 'uitgegeven', verdeling: [{ rubriekcode: 1300, bedrag_cent: 1500 }] }), true);
    assert.equal(opAndereKant({ richting: 'uitgegeven', verdeling: [{ rubriekcode: 1500, bedrag_cent: 100 }, { rubriekcode: 4200, bedrag_cent: 900 }] }), false);
    assert.equal(opAndereKant({ richting: 'ontvangen', verdeling: [] }), false);
  });
});

// =====================================================================
// Criterium 2, 6, 14, 16: rekenen per rekening en de controle
// =====================================================================
let id = 0;
const b = (datum, richting, bedrag_cent, rekening = 'bank', rubriekcode = richting === 'ontvangen' ? 1300 : 4200) =>
  ({ id: ++id, datum, richting, rekening, bedrag_cent, verdeling: [{ rubriekcode, bedrag_cent }] });

describe('saldi per rekening', () => {
  test('een bankboeking verandert de kas nooit en een kasboeking de bank nooit; doorschuiven per rekening', () => {
    const lijst = [b('2027-01-10', 'ontvangen', 3000), b('2027-02-03', 'uitgegeven', 1000, 'kas'), b('2027-02-20', 'ontvangen', 450, 'kas'), b('2027-04-01', 'uitgegeven', 7000)];
    const o = jaarOverzicht({ jaar: 2027, beginsaldo_cent: 10000, beginsaldo_kas_cent: 5000, boekingen: lijst });
    // bank: 100,00 → januari + 30,00 = 130,00 → april − 70,00 = 60,00; kas: 50,00 → februari − 10,00 + 4,50 = 44,50
    assert.deepEqual(o.maanden.map((m) => m.bank.eind_cent), [13000, 13000, 13000, 6000, 6000, 6000, 6000, 6000, 6000, 6000, 6000, 6000]);
    assert.deepEqual(o.maanden.map((m) => m.kas.eind_cent), [5000, 4450, 4450, 4450, 4450, 4450, 4450, 4450, 4450, 4450, 4450, 4450]);
    assert.deepEqual(o.maanden[1].kas, { begin_cent: 5000, bij_cent: 450, af_cent: 1000, eind_cent: 4450, aantal: 2 });
    assert.deepEqual(o.maanden[1].bank, { begin_cent: 13000, bij_cent: 0, af_cent: 0, eind_cent: 13000, aantal: 0 });
    assert.equal(o.maanden[1].aantal, 2, 'het aantal van de maand telt beide rekeningen');
    for (const r of ['bank', 'kas']) for (let i = 1; i < 12; i++) assert.equal(o.maanden[i][r].begin_cent, o.maanden[i - 1][r].eind_cent, `${r} maand ${i + 1}`);
    assert.deepEqual(o.totaal, {
      bank: { begin_cent: 10000, bij_cent: 3000, af_cent: 7000, eind_cent: 6000 },
      kas: { begin_cent: 5000, bij_cent: 450, af_cent: 1000, eind_cent: 4450 },
    });
    assert.equal(o.kas_in_gebruik, true);
    assert.equal(JSON.stringify(o).includes('10450'), false, 'nergens bank + kas samen (60,00 + 44,50)');
  });

  test('negatief banksaldo (rood staan) terwijl de kas positief is', () => {
    const o = jaarOverzicht({ jaar: 2027, beginsaldo_cent: 500, beginsaldo_kas_cent: 2000, boekingen: [b('2027-03-01', 'uitgegeven', 1250), b('2027-03-02', 'ontvangen', 900, 'kas')] });
    // bank 5,00 − 12,50 = −7,50; kas 20,00 + 9,00 = 29,00
    assert.equal(o.maanden[2].bank.eind_cent, -750);
    assert.equal(o.maanden[2].kas.eind_cent, 2900);
  });

  test('alleen kas: de bank blijft het hele jaar op het beginsaldo', () => {
    const o = jaarOverzicht({ jaar: 2027, beginsaldo_cent: 25300, boekingen: [b('2027-05-01', 'ontvangen', 1500, 'kas'), b('2027-05-02', 'uitgegeven', 200, 'kas', 4100)] });
    assert.ok(o.maanden.every((m) => m.bank.eind_cent === 25300 && m.bank.aantal === 0));
    // kas zonder beginsaldo (standaard 0): 0,00 + 15,00 − 2,00 = 13,00
    assert.equal(o.totaal.kas.eind_cent, 1300);
    assert.equal(o.totaal.kas.begin_cent, 0);
    assert.equal(o.laatste_maand, 5);
  });

  test('jaar zonder kasboekingen met beginsaldo kas: kas niet in gebruik, saldo kas het hele jaar gelijk', () => {
    const o = jaarOverzicht({ jaar: 2027, beginsaldo_cent: 0, beginsaldo_kas_cent: 2000, boekingen: [b('2027-01-02', 'ontvangen', 100)] });
    assert.equal(o.kas_in_gebruik, false);
    assert.ok(o.maanden.every((m) => m.kas.eind_cent === 2000));
  });

  test('rekeningSaldi en eindsaldi: dezelfde rekenwijze voor import, export, S7 en Overzicht', () => {
    const lijst = [b('2027-01-10', 'ontvangen', 3000), b('2027-02-03', 'uitgegeven', 1000, 'kas')];
    assert.equal(rekeningSaldi(100, lijst, 'bank')[11].eind_cent, 3100);
    assert.equal(rekeningSaldi(100, lijst, 'kas')[11].eind_cent, -900);
    assert.deepEqual(eindsaldi({ beginsaldo_cent: 100, beginsaldo_kas_cent: 100 }, lijst), { bank: 3100, kas: -900 });
    // de schermen en de andere modules gebruiken deze functies, niet een eigen filter op bank (criterium 2)
    assert.match(lees('public/beheer/import-lezen.js'), /rekeningSaldi\(jan\.begin_cent, op, 'bank'\)/);
    assert.match(lees('public/beheer/export-xlsx.js'), /rekeningSaldi\(beginsaldo_cent, alle, 'bank'\)/);
    assert.match(lees('public/beheer/export.js'), /rekeningSaldi\(/);
    assert.match(lees('src/beheer/boekjaar-api.js'), /eindsaldi\(bj, boekingen\)/);
  });
});

describe('controle per rekening (criterium 6) en andere kant (criterium 14)', () => {
  const vorig = { jaar: 2026, beginsaldo_cent: 20000, beginsaldo_kas_cent: 1000, boekingen: [b('2026-12-01', 'ontvangen', 500, 'kas')] };
  // eindsaldo 2026: bank 200,00; kas 10,00 + 5,00 = 15,00
  test('beide kloppen: geen regel; alleen de kas wijkt af: alleen een regel die "kas" noemt, met maandlink', () => {
    assert.equal(jaarOverzicht({ jaar: 2027, beginsaldo_cent: 20000, beginsaldo_kas_cent: 1500, boekingen: [b('2027-01-01', 'ontvangen', 1)], vorig }).controle.klopt, true);
    const o = jaarOverzicht({ jaar: 2027, beginsaldo_cent: 20000, beginsaldo_kas_cent: 1400, boekingen: [b('2027-01-01', 'ontvangen', 1)], vorig });
    assert.deepEqual(o.controle.punten, [{ maand: 1, soort: 'beginsaldo', rekening: 'kas', vorig_eind_cent: 1500,
      tekst: 'Januari 2027: het beginsaldo kas wijkt af van het eindsaldo kas van december 2026.', link: 'Naar januari 2027' }]);
  });
  test('alleen de bank wijkt af: alleen de regel "bank"; beide: eerst bank, dan kas', () => {
    const bank = jaarOverzicht({ jaar: 2027, beginsaldo_cent: 19999, beginsaldo_kas_cent: 1500, boekingen: [b('2027-02-01', 'ontvangen', 1)], vorig });
    assert.deepEqual(bank.controle.punten.map((p) => p.rekening), ['bank']);
    const beide = jaarOverzicht({ jaar: 2027, beginsaldo_cent: 19999, beginsaldo_kas_cent: 0, boekingen: [b('2027-02-01', 'ontvangen', 1)], vorig });
    assert.deepEqual(beide.controle.punten.map((p) => [p.rekening, p.vorig_eind_cent]), [['bank', 20000], ['kas', 1500]]);
  });
  test('zonder boekingen: de zin zonder link, per rekening, met het eindsaldo van december', () => {
    const o = jaarOverzicht({ jaar: 2027, beginsaldo_cent: 0, beginsaldo_kas_cent: 0, boekingen: [], vorig });
    assert.deepEqual(o.controle.punten.map((p) => [p.tekst, p.link]), [
      ['Het beginsaldo bank op 1 januari 2027 wijkt af van het eindsaldo bank van december 2026 (€ 200,00). Controleer 2026.', null],
      ['Het beginsaldo kas op 1 januari 2027 wijkt af van het eindsaldo kas van december 2026 (€ 15,00). Controleer 2026.', null],
    ]);
  });
  test('andere kant: per maand het aantal (soort andere-kant), met maandlink; volgorde beginsaldo bank, kas, verdeling, andere kant', () => {
    const fout = { ...b('2027-01-09', 'ontvangen', 4000), verdeling: [{ rubriekcode: 1300, bedrag_cent: 3000 }] };
    const lijst = [b('2027-01-03', 'ontvangen', 1500, 'bank', 4200), fout, b('2027-11-03', 'uitgegeven', 800, 'kas', 1300), b('2027-11-04', 'uitgegeven', 900, 'bank', 1300),
      b('2027-11-05', 'uitgegeven', 100, 'bank', 510), b('2027-11-06', 'ontvangen', 100, 'bank', 1500)];
    const o = jaarOverzicht({ jaar: 2027, beginsaldo_cent: 1, beginsaldo_kas_cent: 1, boekingen: lijst, vorig });
    assert.deepEqual(o.controle.punten.map((p) => [p.maand, p.soort, p.rekening ?? null, p.tekst, p.link]), [
      [1, 'beginsaldo', 'bank', 'Januari 2027: het beginsaldo bank wijkt af van het eindsaldo bank van december 2026.', 'Naar januari 2027'],
      [1, 'beginsaldo', 'kas', 'Januari 2027: het beginsaldo kas wijkt af van het eindsaldo kas van december 2026.', 'Naar januari 2027'],
      [1, 'verdeling', null, 'Januari 2027: bij 1 boeking telt de verdeling over de rubrieken niet op tot het bedrag.', 'Naar januari 2027'],
      [1, 'andere-kant', null, 'Januari 2027: bij 1 boeking past de rubriek niet bij ontvangen of uitgegeven.', 'Naar januari 2027'],
      [11, 'andere-kant', null, 'November 2027: bij 2 boekingen past de rubriek niet bij ontvangen of uitgegeven.', 'Naar november 2027'],
    ]);
    assert.deepEqual(o.maanden[10].andere_kant, [lijst[2].id, lijst[3].id], '510 en 1500 passen aan beide kanten');
  });
});

// =====================================================================
// Criterium 7: nieuw boekjaar met twee beginsaldi
// =====================================================================
test('validatie nieuw boekjaar: beginsaldo kas met een eigen melding; negatief mag; zonder veld 0', () => {
  const ok = controleerBoekjaar({ jaar: 2027, beginsaldo: '1,00', beginsaldo_kas: '€ 50,00', iban: IBAN });
  assert.deepEqual(ok.fouten, {});
  assert.equal(ok.boekjaar.beginsaldo_kas_cent, 5000);
  assert.equal(controleerBoekjaar({ jaar: 2027, beginsaldo: '1,00', beginsaldo_kas: '-5,00', iban: IBAN }).boekjaar.beginsaldo_kas_cent, -500);
  assert.equal(controleerBoekjaar({ jaar: 2027, beginsaldo: '1,00', iban: IBAN }).boekjaar.beginsaldo_kas_cent, 0);
  const fout = controleerBoekjaar({ jaar: 2027, beginsaldo: '', beginsaldo_kas: '', iban: IBAN }).fouten;
  assert.deepEqual(fout, {
    beginsaldo: 'Vul het beginsaldo bank in, bijvoorbeeld 1.234,56. Sta je rood, zet er dan een minteken voor: -50,00.',
    beginsaldo_kas: 'Vul het beginsaldo kas in, bijvoorbeeld 50,00. Geen kas? Vul 0,00 in.',
  });
  assert.equal(controleerBoekjaar({ jaar: 2027, beginsaldo: '1', beginsaldo_kas: 'veel', iban: IBAN }).fouten.beginsaldo_kas, fout.beginsaldo_kas);
  assert.equal(controleerBoekjaar({ jaar: 2027, beginsaldo: '1.000.000,01', beginsaldo_kas: '1.000.000,01', iban: IBAN }).fouten.beginsaldo_kas,
    'Het beginsaldo kas is te hoog: maximaal € 1.000.000,00.');
  assert.equal(controleerBoekjaar({ jaar: 2027, beginsaldo: '1.000.000,01', iban: IBAN }).fouten.beginsaldo, 'Het beginsaldo bank is te hoog: maximaal € 1.000.000,00.');
});

// =====================================================================
// Criterium 12: de Worker weigert een rubriek aan de andere kant (422), de import niet
// =====================================================================
const RUBRIEKEN = [{ code: 1300, naam: 'Verkopen' }, { code: 4200, naam: 'Bedrijfsbenodigdheden' }, { code: 510, naam: 'Privé (storting/opname)' }, { code: 1500, naam: 'Omzetbelasting (ontvangen/betaald)' }, { code: 1400, naam: 'Inkopen' }];
const goed = (extra = {}) => ({ richting: 'uitgegeven', bedrag: '12,50', datum: '2027-03-31', omschrijving: 'Verzonnen stof', rubriek: 4200, btw_code: 2, rekening: 'bank', ...extra });
test('validatie: rubriek aan de andere kant → melding bij rubriek; 510 en 1500 aan beide kanten; de import blijft zoals hij was', () => {
  const kijk = (extra) => controleerBoeking(goed(extra), { jaar: 2027, rubrieken: RUBRIEKEN }).fouten;
  assert.deepEqual(kijk({}), {});
  assert.equal(kijk({ richting: 'ontvangen' }).rubriek, 'Rubriek 4200 Bedrijfsbenodigdheden hoort niet bij ontvangen. Kies een rubriek uit de lijst, of kies Uitgegeven.');
  assert.equal(kijk({ rubriek: 1300 }).rubriek, 'Rubriek 1300 Verkopen hoort niet bij uitgegeven. Kies een rubriek uit de lijst, of kies Ontvangen.');
  assert.equal(kijk({ rubriek: 1400, richting: 'ontvangen' }).rubriek, meldingAndereKant(1400, 'Inkopen', 'ontvangen'));
  for (const r of [510, 1500]) for (const richting of ['ontvangen', 'uitgegeven']) assert.deepEqual(kijk({ rubriek: r, richting, btw_code: 0 }), {}, `${r} ${richting}`);
  // zonder richting geen tweede melding bij de rubriek
  assert.equal(kijk({ richting: '' }).rubriek, undefined);
  // de import (S5) neemt alleen bedragen aan de goede kant over, maar de Worker toetst daar de kant niet (criterium 12)
  const imp = controleerBoeking({ ...goed({ richting: 'ontvangen' }), bedrag: '15,00', verdeling: [{ rubriekcode: 4200, bedrag_cent: 1500 }] },
    { jaar: 2027, rubrieken: ALLE_CODES, importeren: true });
  assert.deepEqual(imp.fouten, {});
});

const WIE = { schrijven: { email: 'schrijver@voorbeeld.test', rol: 'schrijven' }, lezen: { email: 'meekijker@voorbeeld.test', rol: 'lezen' } };
const assets = { fetch: async () => new Response('beheer', { status: 200 }) };
async function vraag(opslag, pad, { methode = 'GET', body, rol = 'schrijven' } = {}) {
  const headers = { Origin: BASIS };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await behandelBeheer(new Request(BASIS + pad, { method: methode, headers, body: body === undefined ? undefined : JSON.stringify(body) }),
    { wieIsHet: async () => WIE[rol], opslag, assets });
  return { status: res.status, data: await res.json() };
}

function d1Opslag() {
  const { db, d1 } = maakD1();
  db.exec("INSERT INTO boekjaren (jaar, afgesloten, iban, beginsaldo_cent, beginsaldo_kas_cent) VALUES (2027, 0, 'NL00TEST0000000000', 25300, 2000)");
  db.exec("INSERT INTO boekingen (jaar, datum, omschrijving, rekening, richting, bedrag_cent, btw_code) VALUES (2027, '2027-06-26', 'Verzonnen retour', 'bank', 'ontvangen', 1500, 0)");
  db.exec('INSERT INTO verdeling VALUES (1, 4200, 1500)');
  return { opslag: maakD1Opslag(d1), jaar: 2027, andereKant: 1 };
}
async function geheugenOpslag() {
  const opslag = maakTestOpslag({ afwijkend: true });
  const j = new Date().getFullYear();
  const lijst = await opslag.boekingen(j);
  return { opslag, jaar: j, andereKant: lijst.find((x) => x.omschrijving === 'Testretour stof').id };
}
for (const [naam, maak, skip] of [['D1 (node:sqlite, echte migraties)', d1Opslag, zonderSqlite], ['geheugenopslag (testmodus afwijkend)', geheugenOpslag, false]]) {
  describe(`API — ${naam}`, { skip }, () => {
    test('GET /api/beheer/rubrieken geeft per rubriek de kanten (ook voor rol lezen)', async () => {
      const { opslag } = await maak();
      const r = await vraag(opslag, '/api/beheer/rubrieken', { rol: 'lezen' });
      assert.equal(r.status, 200);
      for (const x of r.data.rubrieken) assert.deepEqual(x.kanten, [...KANTEN[x.code]], String(x.code));
      assert.equal(r.data.rubrieken.filter((x) => x.kanten.includes('ontvangen')).length, 3);
      assert.equal(r.data.rubrieken.filter((x) => x.kanten.includes('uitgegeven')).length, 12);
    });

    test('POST en PUT met een rubriek aan de andere kant: 422 bij rubriek; met een passende rubriek lukt het; 510 en 1500 beide kanten', async () => {
      const { opslag, jaar, andereKant } = await maak();
      const body = goed({ datum: `${jaar}-03-31`, jaar, richting: 'ontvangen' });
      const r = await vraag(opslag, '/api/beheer/boekingen', { methode: 'POST', body });
      assert.equal(r.status, 422);
      assert.equal(r.data.velden.rubriek, 'Rubriek 4200 Bedrijfsbenodigdheden hoort niet bij ontvangen. Kies een rubriek uit de lijst, of kies Uitgegeven.');
      assert.deepEqual(Object.keys(r.data.velden), ['rubriek']);
      for (const rubriek of [510, 1500]) {
        for (const richting of ['ontvangen', 'uitgegeven']) {
          assert.equal((await vraag(opslag, '/api/beheer/boekingen', { methode: 'POST', body: { ...body, richting, rubriek, btw_code: 0 } })).status, 201, `${rubriek} ${richting}`);
        }
      }
      // een bestaande boeking aan de andere kant: opslaan lukt pas met een passende rubriek (of de andere richting)
      const oud = (await vraag(opslag, `/api/beheer/boekingen/${andereKant}`)).data.boeking;
      assert.equal(oud.rubriek, 4200);
      const wijzig = { jaar, richting: oud.richting, bedrag: '15,00', datum: oud.datum, omschrijving: oud.omschrijving, rubriek: oud.rubriek, btw_code: 0, rekening: oud.rekening, versie: oud.versie };
      const nee = await vraag(opslag, `/api/beheer/boekingen/${andereKant}`, { methode: 'PUT', body: wijzig });
      assert.equal(nee.status, 422);
      assert.match(nee.data.velden.rubriek, /^Rubriek 4200 Bedrijfsbenodigdheden hoort niet bij ontvangen\./);
      const ja = await vraag(opslag, `/api/beheer/boekingen/${andereKant}`, { methode: 'PUT', body: { ...wijzig, richting: 'uitgegeven' } });
      assert.equal(ja.status, 200);
      const ov = (await vraag(opslag, `/api/beheer/overzicht?jaar=${jaar}`)).data.overzicht;
      assert.ok(ov.controle.punten.every((p) => p.soort !== 'andere-kant'), 'na het herstel geen regel "andere kant" meer');
    });

    test('Overzicht en Boekingen: de boeking aan de andere kant in andere_kant van zijn maand, ook voor rol lezen', async () => {
      const { opslag, jaar, andereKant } = await maak();
      const ov = await vraag(opslag, `/api/beheer/overzicht?jaar=${jaar}`, { rol: 'lezen' });
      assert.deepEqual(ov.data.overzicht.maanden[5].andere_kant, [andereKant]);
      const p = ov.data.overzicht.controle.punten.find((x) => x.soort === 'andere-kant');
      assert.equal(p.tekst, `Juni ${jaar}: bij 1 boeking past de rubriek niet bij ontvangen of uitgegeven.`);
      assert.equal(p.link, `Naar juni ${jaar}`);
      const l = await vraag(opslag, `/api/beheer/boekingen?jaar=${jaar}`, { rol: 'lezen' });
      assert.deepEqual(l.data.overzicht.maanden[5].andere_kant, [andereKant]);
    });

    test('export: ook beginsaldo_kas_cent; het voorstel van S7 geeft beide eindsaldi', async () => {
      const { opslag, jaar } = await maak();
      const e = await vraag(opslag, `/api/beheer/export?jaar=${jaar}`, { rol: 'lezen' });
      assert.equal(e.status, 200);
      assert.equal(e.data.beginsaldo_kas_cent, naam.startsWith('D1') ? 2000 : 1500);
      assert.deepEqual(Object.keys(e.data), ['jaar', 'afgesloten', 'iban', 'beginsaldo_cent', 'beginsaldo_kas_cent', 'boekingen']);
    });
  });
}

// =====================================================================
// Criterium 19: geen bedragen, omschrijvingen of IBAN in logs
// =====================================================================
test('logs: niets met bedragen of omschrijvingen bij een 422 voor de andere kant, het overzicht en een nieuw boekjaar', async () => {
  const regels = [];
  const oud = { log: console.log, warn: console.warn, error: console.error, info: console.info, debug: console.debug };
  for (const k of Object.keys(oud)) console[k] = (...a) => regels.push(a.map(String).join(' '));
  const j = new Date().getFullYear();
  try {
    const opslag = maakTestOpslag({ afwijkend: true });
    await vraag(opslag, '/api/beheer/boekingen', { methode: 'POST', body: goed({ jaar: j, datum: `${j}-03-31`, richting: 'ontvangen', bedrag: '777,77' }) });
    await vraag(opslag, `/api/beheer/overzicht?jaar=${j}`);
    await vraag(opslag, '/api/beheer/boekjaren', { methode: 'POST', body: { jaar: j + 2, beginsaldo: '777,77', beginsaldo_kas: '666,66', iban: IBAN } });
    const kapot = { ...opslag, boekjaarGegevens: async () => { throw new Error('Testretour stof 66666'); } };
    await vraag(kapot, `/api/beheer/overzicht?jaar=${j}`);
  } finally { Object.assign(console, oud); }
  const alles = regels.join('\n');
  for (const verboden of ['777', '666', 'Testretour', 'Verzonnen', IBAN, 'NL00TEST']) assert.ok(!alles.includes(verboden), `"${verboden}" in de logs`);
});
