// Beheer S5: boekjaar importeren uit de Excel (brief 2026-11-07-beheer-administratie, S5 criteria 1–8, R2, R3, R8, R13, R18;
// ronde 2: de indeling van de echte Excel, lezen in de browser, de Worker krijgt alleen JSON).
// De fixture (tests/fixtures/administratie-voorbeeld.xlsx) is VERZONNEN en gemaakt met scripts/maak-fixture.mjs; de verwachte
// uitkomst staat met de hand berekend in administratie-voorbeeld.json (niet met de app- of exportcode). Aangepaste kopieën
// (afwijkende indeling, rijen die niet kloppen, een ander jaar) worden hier in de test opgebouwd, zonder extra bestand.
// Het lezen gebeurt met dezelfde module als in de browser (public/beheer/import-lezen.js). De API-toetsen draaien op de echte
// SQL van de migraties (node:sqlite) én op de geheugenopslag van de testmodus.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import * as lezen from '../public/beheer/import-lezen.js';
import { leesImport, maandVanTab, datumUitGetal, datumUitCel, MELDING_BESTAND } from '../public/beheer/import-lezen.js';
import { openZip, heeftZipHandtekening, ZipFout, MAX_UITGEPAKT_BESTAND, MAX_UITGEPAKT_TOTAAL } from '../public/beheer/zip.js';
import { leesWerkblad, leesGedeeld, celAdres, kolomNaam, ontsnap, loop } from '../public/beheer/xlsx.js';
import { maandSaldi, rekeningSaldi } from '../public/beheer/saldi-basis.js';
import * as saldiWorker from '../src/beheer/saldi.js';
import { btwOverzicht } from '../src/beheer/btw.js';
import { MAX_BEDRAG, MAX } from '../src/beheer/boekingen.js';
import { JAAR_MIN, JAAR_MAX } from '../src/beheer/boekjaar.js';
import { schoonIban } from '../src/beheer/factuur.js';
import { MAX_BODY } from '../src/beheer/import-api.js';
import { behandelBeheer } from '../src/beheer/api.js';
import { maakD1Opslag } from '../src/beheer/opslag.js';
import { maakTestOpslag } from '../scripts/beheer-testopslag.mjs';
import { fixtureModel, bouwXlsx, maakZip, FIXTURE_PAD } from '../scripts/maak-fixture.mjs';

const lees = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const FIXTURE = new Uint8Array(readFileSync(FIXTURE_PAD));
const VERWACHT = JSON.parse(lees('tests/fixtures/administratie-voorbeeld.json'));
const BASIS = 'https://luxmini.nl';
const kloon = (v) => JSON.parse(JSON.stringify(v));
const teksten = (m) => m.meldingen.map((x) => x.tekst);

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

  test('R2: in de fixture staat geen IBAN behalve het testnummer NL00TEST0000000000 (ook niet met spaties)', async () => {
    const zip = openZip(FIXTURE);
    let alles = '';
    for (const naam of zip.namen) alles += await zip.lees(naam);
    const zonderSpaties = alles.replace(/(?<=[A-Z0-9]) (?=[A-Z0-9])/g, '');
    const ibans = zonderSpaties.match(/\b[A-Z]{2}[0-9]{2}[A-Z0-9]{4}[0-9]{7,}\b/g) || [];
    assert.ok(ibans.length > 0, 'het testnummer staat erin');
    assert.deepEqual([...new Set(ibans)], ['NL00TEST0000000000']);
  });

  test('R3: .gitignore sluit *.xlsx uit, met alleen de fixture als uitzondering', () => {
    const regels = lees('.gitignore').split('\n').map((r) => r.trim());
    assert.ok(regels.includes('*.xlsx'));
    assert.deepEqual(regels.filter((r) => r.startsWith('!') && /xlsx/.test(r)), ['!tests/fixtures/administratie-voorbeeld.xlsx']);
  });

  test('de fixture volgt de echte indeling (V15): Jan…Dec + OB Aangifte + Q1, D1/C8 als formule met cache, rij 14–16, somrij zonder "Totaal"', async () => {
    const zip = openZip(FIXTURE);
    const werkmap = await zip.lees('xl/workbook.xml');
    assert.deepEqual([...werkmap.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]),
      ['Jan', 'Feb', 'Mrt', 'Apr', 'Mei', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dec', 'OB Aangifte', 'Q1 Belastingdienst']);
    const jan = await zip.lees('xl/worksheets/sheet1.xml');
    const feb = await zip.lees('xl/worksheets/sheet2.xml');
    assert.match(jan, /<c r="D1" s="2"><v>2024<\/v><\/c>/);
    assert.match(feb, /<c r="D1"[^>]*><f>Jan!\$D\$1<\/f><v>2024<\/v><\/c>/);
    assert.match(feb, /<c r="C8"[^>]*><f>Jan!C10<\/f><v>537\.3<\/v><\/c>/);
    assert.match(jan, /<c r="C10"[^>]*><f>C8\+E8-E10<\/f><v>537\.3<\/v><\/c>/);
    assert.match(jan, /<c r="E8"[^>]*><f>D21<\/f><\/c>/);
    assert.match(jan, /<c r="I17"[^>]*><f>IF\(H17=1,D17\/121\*21,0\)<\/f><\/c>/);
    assert.match(jan, /<c r="AD18"[^>]*><f>AB18\+AC18<\/f><\/c>/);
    assert.match(jan, /<c r="D21"[^>]*><f>SUM\(D17:D20\)<\/f><\/c>/);
    assert.match(jan, /<c r="J21"[^>]*><f>SUM\(J17:J20\)<\/f><v>4\.2<\/v><\/c>/);
    assert.doesNotMatch(jan, /Totaal<\/t><\/is>/);
    assert.match(jan, /<row r="15"><c r="D15" s="2"><v>1100<\/v><\/c>/);
    assert.match(jan, /<c r="A17" s="1"><v>45294<\/v><\/c>/); // 3 januari 2024 als datumgetal
    assert.match(feb, /t="inlineStr"><is><t xml:space="preserve">=verzonnen/);
    assert.match(await zip.lees('xl/sharedStrings.xml'), /<si><r><t xml:space="preserve">Verzonnen <\/t><\/r><r><rPr><b\/><\/rPr>/);
    const somrijen = fixtureModel().maanden.map((m) => m.somrij);
    assert.ok(new Set(somrijen).size >= 5, 'de somrij staat per maand op een andere rij');
  });
});

// ---------- Lezen (criterium 2, 3, 7; ronde 2) ----------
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
    assert.deepEqual(uit.btw_codes, VERWACHT.btw_codes);
    assert.equal(uit.kas, VERWACHT.kas);
    assert.deepEqual(uit.datum_aangepast, VERWACHT.datum_aangepast);
  });

  test('de omschrijving die met "=" begint blijft tekst', async () => {
    const uit = await leesImport(FIXTURE);
    const b = uit.boekingen.find((x) => x.omschrijving.startsWith('='));
    assert.equal(b.omschrijving, '=verzonnen tekst, geen formule');
  });

  test('eindsaldo per maand gelijk aan C10 (alleen de bank, zoals de Excel) en de meldingen per maand zoals de JSON', async () => {
    const uit = await leesImport(FIXTURE);
    for (const v of VERWACHT.maanden) {
      const m = uit.maanden[v.maand - 1];
      assert.equal(m.aantal, v.aantal, `aantal maand ${v.maand}`);
      assert.equal(m.eind_excel_cent, v.eind_excel_cent, `C10 maand ${v.maand}`);
      assert.equal(m.eind_berekend_cent, v.eind_excel_cent, `berekend maand ${v.maand}`);
      assert.equal(m.klopt, true);
      assert.deepEqual(teksten(m), VERWACHT.meldingen[String(v.maand)] || [], `meldingen maand ${v.maand}`);
    }
  });

  test('de totalen per maand en kwartaal zoals de app ze rekent (S3, S4) zijn gelijk aan de JSON (met de hand berekend)', async () => {
    const uit = await leesImport(FIXTURE);
    // S3b: per rekening; de bank begint met C8, de kas met 0 (de Excel heeft geen beginsaldo kas)
    const saldi = { bank: rekeningSaldi(uit.beginsaldo_cent, uit.boekingen, 'bank'), kas: rekeningSaldi(0, uit.boekingen, 'kas') };
    for (const v of VERWACHT.maanden) {
      for (const r of ['bank', 'kas']) {
        const s = saldi[r][v.maand - 1];
        assert.deepEqual({ aantal: s.aantal, begin_cent: s.begin_cent, bij_cent: s.bij_cent, af_cent: s.af_cent, eind_cent: s.eind_cent }, v[r], `${r} maand ${v.maand}`);
      }
      assert.equal(saldi.bank[v.maand - 1].eind_cent, v.eind_excel_cent, `banksaldo = C10 maand ${v.maand}`);
    }
    const btw = btwOverzicht(uit.boekingen);
    for (const v of VERWACHT.kwartalen) {
      const k = btw.kwartalen[v.kwartaal - 1];
      assert.deepEqual({ kwartaal: k.kwartaal, omzet_cent: k.omzet_cent, btw_cent: k.btw_cent, voorbelasting_cent: k.voorbelasting_cent, saldo_cent: k.saldo_cent }, v);
    }
    const j = VERWACHT.heel_jaar;
    assert.equal(saldi.bank[11].eind_cent, j.bank.eind_cent);
    assert.equal(saldi.kas[11].eind_cent, j.kas.eind_cent);
    assert.deepEqual([btw.jaar.omzet_cent, btw.jaar.btw_cent, btw.jaar.voorbelasting_cent, btw.jaar.saldo_cent], [j.omzet_cent, j.btw_cent, j.voorbelasting_cent, j.saldo_cent]);
  });

  test('alle btw-codes, bank en kas, een privéstorting, een verdeling over twee rubrieken, een lege maand en alle rubriekcodes', async () => {
    const uit = await leesImport(FIXTURE);
    assert.deepEqual([...new Set(uit.boekingen.map((b) => b.rekening))].sort(), ['bank', 'kas']);
    assert.ok(uit.boekingen.some((b) => b.richting === 'ontvangen' && b.verdeling[0].rubriekcode === 510));
    assert.ok(uit.boekingen.some((b) => b.verdeling.length === 2));
    assert.equal(uit.maanden[6].aantal, 0);
    const codes = new Set(uit.boekingen.flatMap((b) => b.verdeling.map((v) => v.rubriekcode)));
    for (const c of [510, 1300, 1400, 1500, 4000, 4100, 4200, 4300, 4400, 4500, 4600, 4700, 4800]) assert.ok(codes.has(c), `rubriek ${c}`);
  });

  test('tabnamen: Jan…Dec, voluit of met een jaartal; OB Aangifte en Q1–Q4 Belastingdienst doen niet mee', async () => {
    const m = fixtureModel();
    maand(m, 'Mrt').naam = 'maart 2024';
    maand(m, 'Sep').naam = 'SEPT';
    m.extraBladen.push({ naam: 'Q4 Belastingdienst' });
    const uit = await leesImport(bouwXlsx(m));
    assert.equal(uit.soort, 'ok');
    assert.equal(uit.aantal, 23);
    for (const [naam, n] of [['Jan', 1], ['Mrt', 3], ['Okt', 10], ['  december 2027 ', 12], ['OB Aangifte', 0], ['Q1 Belastingdienst', 0]]) assert.equal(maandVanTab(naam), n, naam);
  });
});

// ---------- Afwijkende indeling (criterium 5; O47) ----------
describe('afwijkende indeling', () => {
  test('ontbrekend tabblad, lege D1, geen somrij en geen boekingen vanaf rij 17: elk genoemd, niets opgeslagen', async () => {
    const m = fixtureModel();
    m.maanden = m.maanden.filter((x) => x.naam !== 'Mei');
    maand(m, 'Jun').d1 = null;
    maand(m, 'Aug').zonderSomrij = true;
    const okt = maand(m, 'Okt');
    okt.rijen = {};
    okt.somrij = 12; // de tabel begint hoger dan rij 17
    const uit = await leesImport(bouwXlsx(m));
    assert.equal(uit.soort, 'indeling');
    assert.deepEqual(uit.indeling, [
      'Tabblad Mei ontbreekt.',
      'Juni: cel D1 (jaar) is leeg.',
      'Augustus: geen somrij gevonden onder de boekingen.',
      'Oktober: er staan geen boekingen vanaf rij 17.',
    ]);
    for (const r of uit.indeling) assert.doesNotMatch(r, /€|[0-9],[0-9]{2}|erzonnen/);
  });

  test('D1 die verschilt van januari, twee tabbladen voor één maand en een leeg rekeningnummer', async () => {
    const m = fixtureModel();
    maand(m, 'Jul').d1 = 2023;
    maand(m, 'Jan').iban = '';
    m.maanden.push({ ...kloon(maand(m, 'Mrt')), naam: 'maart' });
    const uit = await leesImport(bouwXlsx(m));
    assert.equal(uit.soort, 'indeling');
    assert.ok(uit.indeling.includes('Er zijn twee tabbladen voor maart.'));
    assert.ok(uit.indeling.includes('Januari: cel E6 (rekeningnummer) is leeg.'));
    assert.ok(uit.indeling.includes('Juli: cel D1 (jaar) is anders dan in januari.'));
  });
});

// ---------- Rijen die niet kloppen (criterium 3; ronde 2) ----------
describe('rijen en controle', () => {
  test('tekst in een bedrag- of rubriekkolom blokkeert niet: de cel telt als leeg, met een melding; alleen spaties is gewoon leeg', async () => {
    const m = fixtureModel();
    const apr = maand(m, 'Apr');
    apr.rijen[17].S = 'zie bon'; // rubriekkolom
    apr.rijen[21].K = '   '; // alleen spaties
    apr.rijen[18].F = 'nvt'; // bedragkolom, de uitgave staat in E
    const uit = await leesImport(bouwXlsx(m));
    assert.equal(uit.soort, 'ok');
    assert.deepEqual(teksten(uit.maanden[3]), [
      'Ter info: April, rij 17: in kolom S staat tekst in plaats van een bedrag; die tekst is niet overgenomen.',
      'Ter info: April, rij 18: in kolom F staat tekst in plaats van een bedrag; die tekst is niet overgenomen.',
    ]);
    assert.ok(uit.maanden[3].meldingen.every((x) => x.opgeslagen));
    assert.equal(uit.aantal, 23);
    assert.equal(uit.maanden[3].klopt, true);
  });

  test('onleesbare datum of buiten het boekjaar: opgeslagen op de 1e van de maand van het tabblad, met de melding', async () => {
    const m = fixtureModel();
    maand(m, 'Mrt').rijen[18].A = 'gisteren';
    maand(m, 'Mrt').rijen[19].A = { datum: '2023-03-29' };
    const uit = await leesImport(bouwXlsx(m));
    assert.deepEqual(teksten(uit.maanden[2]), [
      'Ter info: Maart, rij 18: de datum is niet te lezen of valt buiten 2024. Opgeslagen op 1 maart 2024; pas de datum aan in Boekingen.',
      'Ter info: Maart, rij 19: de datum is niet te lezen of valt buiten 2024. Opgeslagen op 1 maart 2024; pas de datum aan in Boekingen.',
    ]);
    assert.deepEqual(uit.datum_aangepast, [{ maand: 3, aantal: 2 }, { maand: 9, aantal: 1 }]);
    assert.deepEqual(uit.boekingen.filter((b) => b.datum === '2024-03-01').length, 3);
    assert.equal(uit.aantal, 23);
    assert.equal(uit.maanden[2].klopt, true, 'het saldo blijft gelijk aan de Excel');
  });

  test('verdeling, kolom aan de verkeerde kant, datum in een andere maand, twee bedragen en een foute btw-code', async () => {
    const m = fixtureModel();
    maand(m, 'Jun').rijen[17].S = 15; // verdeling telt niet op (18 → 15)
    maand(m, 'Jun').rijen[18].M = 5; // M staat aan de kant van de ontvangsten, de boeking is een uitgave
    maand(m, 'Sep').rijen[17].A = { datum: '2024-10-02' }; // valt in oktober
    maand(m, 'Nov').rijen[17].F = 3; // twee bedragen (F en G)
    maand(m, 'Nov').rijen[18].H = 5; // btw-code 5
    const uit = await leesImport(bouwXlsx(m));
    assert.deepEqual(teksten(uit.maanden[5]), [
      'Juni, rij 17: de verdeling over de rubrieken telt niet op tot het bedrag. Wordt wel opgeslagen; de Controle in Overzicht meldt hem daarna.',
      'Juni, rij 18: in kolom M staat een bedrag, maar de boeking is een uitgave. Dat bedrag telt niet mee in de verdeling.',
    ]);
    assert.equal(teksten(uit.maanden[8])[0], 'Ter info: September, rij 17: de datum valt in oktober. De boeking komt daar te staan.');
    assert.deepEqual(teksten(uit.maanden[10]), [
      // de overgeslagen rij had voorbelasting, dus ook de btw-som wijkt af van de Excel
      'Ter info: November: de btw in je Excel (kolom I/J) wijkt af van wat de app berekent.',
      'November, rij 17: meer dan één bedrag in de kolommen D tot en met G. Deze rij wordt niet opgeslagen.',
      'November, rij 18: de btw-code in kolom H is geen 0, 1 of 2. Deze rij wordt niet opgeslagen.',
    ]);
    assert.equal(uit.overgeslagen, 2);
    assert.equal(uit.aantal, 21);
    assert.equal(uit.klopt, false);
    assert.equal(uit.maanden[5].klopt, false, 'juni: verdeling');
    assert.equal(uit.maanden[10].klopt, false, 'november: een uitgave van de bank niet opgeslagen, dus het eindsaldo wijkt af');
    // september: de boeking staat nu in oktober, dus het eindsaldo van september (en oktober) wijkt af van de Excel
    assert.equal(uit.maanden[8].klopt, false);
    assert.notEqual(uit.maanden[8].eind_berekend_cent, uit.maanden[8].eind_excel_cent);
    assert.deepEqual(uit.boekingen.find((b) => b.omschrijving === 'Verzonnen verzekering').verdeling, [{ rubriekcode: 4000, bedrag_cent: 1500 }]);
  });

  test('een rubriekbedrag boven € 1.000.000,00 wordt vooraf gemeld en de rij niet opgeslagen (de Worker weigert dan niet de hele import)', async () => {
    const m = fixtureModel();
    maand(m, 'Mei').rijen[17].L = 1000000.01;
    const uit = await leesImport(bouwXlsx(m));
    assert.deepEqual(teksten(uit.maanden[4]), ['Mei, rij 17: het bedrag in kolom L is hoger dan het maximum van € 1.000.000,00. Deze rij wordt niet opgeslagen.']);
    assert.equal(uit.aantal, 22);
    assert.equal(uit.overgeslagen, 1);
    const codes = [510, 1300, 1400, 1500, 4000, 4100, 4200, 4300, 4400, 4500, 4600, 4700, 4800];
    const { controleerImport } = await import('../src/beheer/import-api.js');
    assert.equal(controleerImport({ jaar: uit.jaar, iban: uit.iban, beginsaldo_cent: uit.beginsaldo_cent, boekingen: uit.boekingen }, codes).fout, undefined);
  });

  test('kasboekingen: één zin boven "Per maand" (vlag kas), geen melding per maand', async () => {
    const uit = await leesImport(FIXTURE);
    assert.equal(uit.kas, true);
    assert.ok(uit.maanden.every((m) => m.meldingen.every((x) => !/kas/i.test(x.tekst))));
    const m = fixtureModel();
    for (const mnd of m.maanden) for (const r of Object.values(mnd.rijen)) { if (r.F) { r.D = r.F; delete r.F; } if (r.G) { r.E = r.G; delete r.G; } }
    assert.equal((await leesImport(bouwXlsx(m))).kas, false);
  });

  test('een C10 zonder opgeslagen waarde wijkt af en wordt genoemd', async () => {
    const m = fixtureModel();
    maand(m, 'Mei').c10 = null;
    const uit = await leesImport(bouwXlsx(m));
    assert.equal(uit.maanden[4].klopt, false);
    assert.equal(uit.maanden[4].eind_excel_cent, null);
    assert.match(uit.maanden[4].meldingen[0].tekst, /^Mei: cel C10 \(eindsaldo\) heeft geen opgeslagen waarde\./);
  });

  test('btw-controle (punt 5): wijkt de som van I of J in de somrij af, dan een melding ter info; de maand klopt nog', async () => {
    const m = fixtureModel();
    maand(m, 'Jan').j = 5.2; // de Excel telt verkeerd (bijv. een formule naar de verkeerde rij)
    maand(m, 'Apr').i = 9.4;
    const uit = await leesImport(bouwXlsx(m));
    assert.deepEqual(teksten(uit.maanden[0]), ['Ter info: Januari: de btw in je Excel (kolom I/J) wijkt af van wat de app berekent.']);
    assert.deepEqual(teksten(uit.maanden[3]), ['Ter info: April: de btw in je Excel (kolom I/J) wijkt af van wat de app berekent.']);
    assert.equal(uit.maanden[0].klopt, true);
    assert.equal(uit.klopt, true);
  });

  test('datums: Excel-datumgetal (1900 en 1904), tekst dd-mm-jjjj en jjjj-mm-dd', () => {
    assert.equal(datumUitGetal(45294), '2024-01-03');
    assert.equal(datumUitGetal(45294.75), '2024-01-03');
    assert.equal(datumUitGetal(5), '1900-01-05');
    assert.equal(datumUitGetal(61), '1900-03-01');
    assert.equal(datumUitGetal(45294 - 1462, true), '2024-01-03');
    assert.equal(datumUitCel({ soort: 'tekst', waarde: '3-1-2024' }), '2024-01-03');
    assert.equal(datumUitCel({ soort: 'tekst', waarde: '2024-01-03' }), '2024-01-03');
    assert.equal(datumUitCel({ soort: 'tekst', waarde: '31-02-2024' }), null);
    assert.equal(datumUitCel({ soort: 'tekst', waarde: 'morgen' }), null);
  });
});

// ---------- Zip en xlsx (criterium 6, R18; ronde 2) ----------
describe('zip en xlsx lezen', () => {
  test('alleen een zip met een werkmap is een xlsx (controle op de inhoud, niet op de naam)', async () => {
    assert.equal(heeftZipHandtekening(FIXTURE), true);
    assert.equal(heeftZipHandtekening(new TextEncoder().encode('Datum;Bedrag')), false);
    assert.deepEqual(await leesImport(new TextEncoder().encode('Datum;Bedrag\n')), { soort: 'bestand', fout: MELDING_BESTAND.geenXlsx });
    assert.deepEqual(await leesImport(maakZip([['tekst.txt', Buffer.from('hallo')]])), { soort: 'bestand', fout: MELDING_BESTAND.geenXlsx });
    assert.deepEqual(await leesImport(FIXTURE.slice(0, 4000)), { soort: 'bestand', fout: MELDING_BESTAND.geenXlsx });
  });

  test('opgeslagen (methode 0) en deflate (methode 8) worden allebei gelezen; kapotte deflate geeft een nette fout', async () => {
    const zip = openZip(maakZip([['a.txt', Buffer.from('één')], ['b.txt', Buffer.from('twee')]], { opgeslagen: ['a.txt'] }));
    assert.equal(await zip.lees('a.txt'), 'één');
    assert.equal(await zip.lees('b.txt'), 'twee');
    assert.equal(await zip.lees('c.txt'), null);
    const kapot = new Uint8Array(maakZip([['a.txt', Buffer.from('x'.repeat(2000))]]));
    for (let i = 40; i < 50; i++) kapot[i] = 0xff;
    await assert.rejects(openZip(kapot).lees('a.txt'), ZipFout);
  });

  test('zip-bom: hooguit 8 MB per bestand en 16 MB samen uitgepakt', async () => {
    assert.equal(MAX_UITGEPAKT_BESTAND, 8 * 1024 * 1024);
    assert.equal(MAX_UITGEPAKT_TOTAAL, 16 * 1024 * 1024);
    // 9 MB nullen worden een paar kB ingepakt; uitpakken stopt bij 8 MB
    const bom = maakZip([['bom.xml', Buffer.alloc(9 * 1024 * 1024)]]);
    assert.ok(bom.length < 64 * 1024, 'klein ingepakt');
    await assert.rejects(openZip(bom).lees('bom.xml'), (e) => e instanceof ZipFout && e.message === 'te-groot');
    const opgeslagen = maakZip([['groot.xml', Buffer.alloc(MAX_UITGEPAKT_BESTAND + 1)]], { opgeslagen: ['groot.xml'] });
    await assert.rejects(openZip(opgeslagen).lees('groot.xml'), (e) => e instanceof ZipFout && e.message === 'te-groot');
    // drie bestanden van 7 MB: de eerste twee mogen (14 MB), het derde gaat over de 16 MB
    const zeven = Buffer.alloc(7 * 1024 * 1024);
    const drie = openZip(maakZip([['a.xml', zeven], ['b.xml', zeven], ['c.xml', zeven]]));
    assert.equal((await drie.leesBytes('a.xml')).length, zeven.length);
    assert.equal((await drie.leesBytes('b.xml')).length, zeven.length);
    await assert.rejects(drie.leesBytes('c.xml'), (e) => e instanceof ZipFout && e.message === 'te-groot');
    // een xlsx met zo'n werkblad is "geen Excel-bestand", zonder te hangen
    const m = maakZip([['_rels/.rels', Buffer.from('<Relationships><Relationship Id="r" Type="x/officeDocument" Target="xl/workbook.xml"/></Relationships>')],
      ['xl/workbook.xml', Buffer.from('<workbook><sheets><sheet name="Jan" r:id="r1"/></sheets></workbook>')],
      ['xl/_rels/workbook.xml.rels', Buffer.from('<Relationships><Relationship Id="r1" Type="x/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')],
      ['xl/worksheets/sheet1.xml', Buffer.alloc(9 * 1024 * 1024, 0x20)]]);
    assert.deepEqual(await leesImport(m), { soort: 'bestand', fout: MELDING_BESTAND.geenXlsx });
  });

  test('geen kwadratisch werk op kapotte of kwaadwillige XML (lineair lezen)', () => {
    const N = 200000;
    const gevallen = [
      ['cellen zonder </c>', () => leesWerkblad(`<sheetData><row r="1">${'<c r="A1" t="s"><v>0'.repeat(N)}`, ['x'])],
      ['<c zonder >', () => leesWerkblad(`<sheetData><row r="1">${'<c r="A1"'.repeat(N)}`, [])],
      ['rijen zonder </row>', () => leesWerkblad(`<sheetData>${'<row r="1"><c r="A1"><v>1</v></c>'.repeat(N)}`, [])],
      ['gedeelde teksten zonder </si>', () => leesGedeeld(`<sst>${'<si><t>a'.repeat(N)}`)],
      ['open < zonder einde', () => loop('<'.repeat(N * 5), { open() {}, sluit() {}, tekst() {} })],
      ['entiteiten', () => ontsnap('&amp;&#38;&'.repeat(N))],
    ];
    for (const [naam, doe] of gevallen) {
      const t0 = performance.now();
      doe();
      const ms = performance.now() - t0;
      assert.ok(ms < 1500, `${naam}: ${Math.round(ms)} ms`);
    }
  });

  test('cellen: adressen, entiteiten, inline tekst, formule met opgeslagen waarde, voorvoegsels, alleen spaties', () => {
    assert.deepEqual(celAdres('AB17'), { kolom: 28, rij: 17 });
    assert.equal(kolomNaam(27), 'AA');
    assert.equal(ontsnap('a &amp; b &#38; c &#x26; &lt;'), 'a & b & c & <');
    const rijen = leesWerkblad('<x:worksheet><x:sheetData><x:row r="3"><x:c r="A3" t="inlineStr"><x:is><x:t>=1+1</x:t></x:is></x:c>'
      + '<x:c r="C3"><x:f>C1+C2</x:f><x:v>12.5</x:v></x:c><x:c r="D3" t="s"><x:v>0</x:v></x:c><x:c r="E3"><x:f>E1</x:f></x:c>'
      + '<x:c r="F3" t="inlineStr"><x:is><x:t>   </x:t></x:is></x:c></x:row></x:sheetData></x:worksheet>', ['gedeeld']);
    const r = rijen.get(3);
    assert.deepEqual(r.get(1), { soort: 'tekst', waarde: '=1+1', formule: false });
    assert.equal(r.get(3).waarde, 12.5);
    assert.equal(r.get(3).formule, true);
    assert.equal(r.get(4).waarde, 'gedeeld');
    assert.equal(r.get(5).soort, 'leeg');
    assert.equal(r.get(6).soort, 'leeg');
  });

  test('R18 en ronde 2: geen nieuwe afhankelijkheden; de Worker leest geen xlsx meer, het scherm wel (zelfde code als de tests)', () => {
    const pakket = JSON.parse(lees('package.json'));
    assert.deepEqual(Object.keys(pakket.dependencies || {}), []);
    for (const f of ['public/beheer/zip.js', 'public/beheer/xlsx.js', 'public/beheer/import-lezen.js', 'public/beheer/saldi-basis.js', 'src/beheer/import-api.js']) {
      for (const [, van] of lees(f).matchAll(/from '([^']+)'/g)) assert.match(van, /^\.\.?\//, `${f} importeert ${van}`);
    }
    for (const f of ['src/beheer/import-api.js', 'src/beheer/api.js', 'src/beheer/opslag.js']) {
      const code = lees(f).replace(/^\s*\/\/.*$/gm, ''); // zonder commentaar
      assert.doesNotMatch(code, /zip\.js|xlsx\.js|import-lezen|DecompressionStream/, f);
    }
    assert.match(lees('public/beheer/import.js'), /from '\.\/import-lezen\.js'/);
  });

  test('browser en Worker gebruiken dezelfde grenzen en dezelfde saldi', () => {
    assert.equal(lezen.MAX_BEDRAG, MAX_BEDRAG);
    assert.equal(lezen.MAX_OMSCHRIJVING, MAX.omschrijving);
    assert.equal(lezen.MAX_DAGAFSCHRIFT, MAX.dagafschrift_nr);
    assert.equal(lezen.JAAR_MIN, JAAR_MIN);
    assert.equal(lezen.JAAR_MAX, JAAR_MAX);
    for (const v of [' nl00 test 0000-0000.00 ', 'xx 12.ab-cd 34']) assert.equal(lezen.schoonIban(v), schoonIban(v));
    assert.equal(saldiWorker.maandSaldi, maandSaldi, 'src/beheer/saldi.js zet de functie van public/beheer/saldi-basis.js door');
  });
});

// ---------- API (criterium 2–6, 8; R8, R13; ronde 2: alleen JSON) ----------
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
// D1: 2026 afgesloten (2 boekingen), 2027 open met 7 verzonnen boekingen, 2028 open en leeg.
function d1Opslag() {
  const { db, d1 } = maakD1();
  // S3b: 2027 heeft een beginsaldo kas (€ 20,00), dat bij vervangen moet blijven staan
  db.exec("INSERT INTO boekjaren (jaar, afgesloten, iban, beginsaldo_cent, beginsaldo_kas_cent) VALUES (2026, 1, 'NL00TEST0000000000', 20000, 0), (2027, 0, 'NL00TEST0000000000', 25300, 2000), (2028, 0, 'NL00TEST0000000000', 38310, 0)");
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
  return { db, opslag: maakD1Opslag(d1), open: 2027, dicht: 2026, leeg: 2028, aantalOpen: 7, kasOpen: 2000 };
}
function geheugenOpslag() {
  const j = new Date().getFullYear();
  // S3b: het lopende jaar heeft ook een kasuitgave (8 boekingen) en een beginsaldo kas van € 20,00
  return { opslag: maakTestOpslag(), open: j, dicht: j - 1, leeg: j + 1, aantalOpen: 8, kasOpen: 2000 };
}
const OPSLAGEN = [
  ['D1 (node:sqlite, echte migraties)', d1Opslag, zonderSqlite],
  ['geheugenopslag (testmodus)', geheugenOpslag, false],
];

const WIE = { schrijven: { email: 'schrijver@voorbeeld.test', rol: 'schrijven' }, lezen: { email: 'meekijker@voorbeeld.test', rol: 'lezen' } };
const assets = { fetch: async () => new Response('beheer', { status: 200 }) };
async function vraag(opslag, pad, body, { rol = 'schrijven', origin = BASIS, methode = 'POST', type = 'application/json', ruw } = {}) {
  const headers = { 'Content-Type': type };
  if (origin) headers.Origin = origin;
  const request = new Request(BASIS + pad, { method: methode, headers, body: methode === 'GET' ? undefined : (ruw ?? JSON.stringify(body)) });
  const res = await behandelBeheer(request, { wieIsHet: async () => WIE[rol] || null, opslag, assets });
  let data = {};
  try { data = await res.json(); } catch { data = {}; }
  return { status: res.status, data, headers: res.headers };
}
const haal = async (opslag, pad) => {
  const res = await behandelBeheer(new Request(BASIS + pad), { wieIsHet: async () => WIE.schrijven, opslag, assets });
  return { status: res.status, data: await res.json() };
};
/** Wat de browser bij bevestigen stuurt (import.js). */
async function json(bestand, verwacht, akkoord = false) {
  const u = await leesImport(bestand);
  return { jaar: u.jaar, iban: u.iban, beginsaldo_cent: u.beginsaldo_cent, boekingen: u.boekingen, verwacht, akkoord };
}
const importeer = (opslag, body, extra) => vraag(opslag, '/api/beheer/import', body, extra);

for (const [naam, maak, skip] of OPSLAGEN) {
  describe(`API import: ${naam}`, { skip }, () => {
    test('importeren in een nieuw jaar: aangemaakt met rekeningnummer en beginsaldo, boekingen en overzicht zoals de JSON, niet afgesloten', async () => {
      const o = maak();
      const r = await importeer(o.opslag, await json(FIXTURE, 'nieuw'));
      assert.equal(r.status, 201);
      assert.deepEqual(r.data, { jaar: 2024, aantal: 23, vervangen: 0 });
      assert.equal(r.headers.get('Cache-Control'), 'no-store');
      const bj = await haal(o.opslag, '/api/beheer/boekjaren/2024');
      assert.equal(bj.data.boekjaar.afgesloten, false);
      assert.equal(bj.data.boekjaar.iban, 'NL00TEST0000000000');
      assert.equal(bj.data.boekjaar.beginsaldo_cent, 50000);
      // S3b: eindsaldo bank = C10 van december; een nieuw jaar krijgt beginsaldo kas 0 (de Excel kent er geen)
      assert.equal(bj.data.boekjaar.eindsaldo_cent, VERWACHT.heel_jaar.bank.eind_cent);
      assert.equal(bj.data.boekjaar.beginsaldo_kas_cent, 0);
      assert.equal(bj.data.boekjaar.eindsaldo_kas_cent, VERWACHT.heel_jaar.kas.eind_cent);
      const lijst = await haal(o.opslag, '/api/beheer/boekingen?jaar=2024');
      const terug = lijst.data.boekingen.map((b) => ({ datum: b.datum, omschrijving: b.omschrijving, dagafschrift_nr: b.dagafschrift_nr || null, rekening: b.rekening,
        richting: b.richting, bedrag_cent: b.bedrag_cent, btw_code: b.btw_code, verdeling: b.verdeling }));
      const sorteer = (l) => [...l].sort((a, b) => a.datum.localeCompare(b.datum) || a.omschrijving.localeCompare(b.omschrijving));
      assert.deepEqual(sorteer(terug), sorteer(VERWACHT.boekingen));
      const ov = await haal(o.opslag, '/api/beheer/overzicht?jaar=2024');
      // criterium 3 (S3b): het banksaldo in Overzicht (en Boekingen, dezelfde gegevens) is per maand gelijk aan C10 van de Excel
      assert.deepEqual(ov.data.overzicht.maanden.map((m) => m.bank.eind_cent), VERWACHT.maanden.map((m) => m.eind_excel_cent));
      assert.deepEqual(ov.data.overzicht.maanden.map((m) => m.bank), VERWACHT.maanden.map((m) => m.bank));
      assert.deepEqual(ov.data.overzicht.maanden.map((m) => m.kas), VERWACHT.maanden.map((m) => m.kas));
      assert.deepEqual(lijst.data.overzicht.maanden, ov.data.overzicht.maanden, 'Boekingen en Overzicht tonen dezelfde saldi');
      assert.deepEqual(ov.data.btw.kwartalen.map((k) => k.saldo_cent), VERWACHT.kwartalen.map((k) => k.saldo_cent));
      assert.equal(ov.data.overzicht.controle.klopt, true);
      // nog een keer met "nieuw": het jaar bestaat nu, dus 409 en niets dubbel
      assert.equal((await importeer(o.opslag, await json(FIXTURE, 'nieuw'))).status, 409);
      assert.equal((await haal(o.opslag, '/api/beheer/boekingen?jaar=2024')).data.boekingen.length, 23);
    });

    test('vervangen in een open jaar met boekingen: alleen met de juiste verwachting; rekeningnummer en beginsaldo uit het bestand', async () => {
      const o = maak();
      const bestand = bouwXlsx(metJaar(fixtureModel(), o.open));
      assert.equal((await importeer(o.opslag, await json(bestand, 'leeg'))).status, 409);
      assert.equal((await importeer(o.opslag, await json(bestand, `vervang-${o.aantalOpen + 1}`))).status, 409);
      assert.equal((await haal(o.opslag, `/api/beheer/boekingen?jaar=${o.open}`)).data.boekingen.length, o.aantalOpen);
      const r = await importeer(o.opslag, await json(bestand, `vervang-${o.aantalOpen}`));
      assert.equal(r.status, 201);
      assert.equal(r.data.vervangen, o.aantalOpen);
      const lijst = (await haal(o.opslag, `/api/beheer/boekingen?jaar=${o.open}`)).data.boekingen;
      assert.equal(lijst.length, 23);
      assert.ok(lijst.every((b) => !/^Oud verzonnen|^Test/.test(b.omschrijving)), 'de oude boekingen zijn weg');
      const bj = (await haal(o.opslag, `/api/beheer/boekjaren/${o.open}`)).data.boekjaar;
      assert.equal(bj.beginsaldo_cent, 50000);
      // S3b criterium 8: bij "Vervang alle boekingen" blijft het beginsaldo kas staan (de Excel kent er geen)
      assert.equal(bj.beginsaldo_kas_cent, o.kasOpen);
      // kas uit het bestand (met de hand, zie de JSON): 20,00 + 30,00 + 45,00 − 12,10 − 14,52 + 20,00 = 88,38
      assert.equal(bj.eindsaldo_kas_cent, 8838);
      assert.equal(bj.eindsaldo_cent, VERWACHT.heel_jaar.bank.eind_cent, 'de bank zoals C10 van december');
      const twee = lijst.find((b) => b.omschrijving === 'Verzonnen inkoop en telefoon');
      assert.deepEqual(twee.verdeling, [{ rubriekcode: 1400, bedrag_cent: 5000 }, { rubriekcode: 4600, bedrag_cent: 1050 }]);
    });

    test('een leeg jaar wordt gevuld; een afgesloten jaar geeft 403', async () => {
      const o = maak();
      assert.equal((await importeer(o.opslag, await json(bouwXlsx(metJaar(fixtureModel(), o.leeg)), 'leeg'))).status, 201);
      assert.equal((await haal(o.opslag, `/api/beheer/boekingen?jaar=${o.leeg}`)).data.boekingen.length, 23);
      const r = await importeer(o.opslag, await json(bouwXlsx(metJaar(fixtureModel(), o.dicht)), 'vervang-2'));
      assert.equal(r.status, 403);
      assert.equal(r.data.fout, `Boekjaar ${o.dicht} is afgesloten. Heropen het eerst onder Overzicht als je het wilt vervangen.`);
    });

    test('een verdeling die niet optelt alleen met het vinkje (akkoord)', async () => {
      const o = maak();
      const m = fixtureModel();
      maand(m, 'Jun').rijen[17].S = 15;
      const zonder = await importeer(o.opslag, await json(bouwXlsx(m), 'nieuw', false));
      assert.equal(zonder.status, 422);
      assert.equal(zonder.data.velden.akkoord, 'Zet eerst het vinkje als je toch wilt importeren.');
      assert.equal((await haal(o.opslag, '/api/beheer/boekjaren/2024')).status, 404);
      assert.equal((await importeer(o.opslag, await json(bouwXlsx(m), 'nieuw', true))).status, 201);
    });

    test('de Worker controleert elke boeking opnieuw (S2-validatie): fout = 422 en niets opgeslagen', async () => {
      const o = maak();
      const goed = await json(FIXTURE, 'nieuw', true);
      const varianten = [
        (b) => { b.boekingen[0].bedrag_cent = 0; },
        (b) => { b.boekingen[0].bedrag_cent = 100000001; },
        (b) => { b.boekingen[0].datum = '2023-01-03'; },
        (b) => { b.boekingen[0].datum = 'gisteren'; },
        (b) => { b.boekingen[0].btw_code = 3; },
        (b) => { b.boekingen[0].omschrijving = ' '; },
        (b) => { b.boekingen[0].omschrijving = 'x'.repeat(201); },
        (b) => { b.boekingen[0].rekening = 'spaarpot'; },
        (b) => { b.boekingen[0].richting = 'misschien'; },
        (b) => { b.boekingen[0].verdeling = [{ rubriekcode: 9999, bedrag_cent: 6500 }]; },
        (b) => { b.boekingen[0].verdeling = [{ rubriekcode: 1300, bedrag_cent: 1 }, { rubriekcode: 1300, bedrag_cent: 6499 }]; },
        (b) => { b.boekingen[0].verdeling = [{ rubriekcode: 1300, bedrag_cent: 0.5 }]; },
        (b) => { b.boekingen[0].dagafschrift_nr = 'x'.repeat(21); },
        (b) => { b.iban = 'geen'; },
        (b) => { b.beginsaldo_cent = 1.5; },
        (b) => { b.jaar = 1999; },
        (b) => { b.boekingen = 'veel'; },
        (b) => { b.boekingen = Array.from({ length: 5001 }, () => b.boekingen[0]); },
      ];
      for (const [i, pas] of varianten.entries()) {
        const body = kloon(goed);
        pas(body);
        const r = await importeer(o.opslag, body);
        assert.equal(r.status, 422, `variant ${i}`);
        assert.equal(r.data.fout, 'De gegevens uit het bestand kloppen niet. Er is niets opgeslagen; kies het bestand opnieuw.');
      }
      assert.equal((await haal(o.opslag, '/api/beheer/boekjaren/2024')).status, 404);
      // een verdeling over twee rubrieken en een negatief deel mogen bij de import
      const body = kloon(goed);
      body.boekingen[0].verdeling = [{ rubriekcode: 1300, bedrag_cent: 7000 }, { rubriekcode: 1500, bedrag_cent: -500 }];
      assert.equal((await importeer(o.opslag, body)).status, 201);
    });

    test('grenzen: body groter dan 2 MB 413, geen JSON 415/400, het oude adres voor de voorvertoning bestaat niet meer', async () => {
      const o = maak();
      const groot = '{"x":"' + 'a'.repeat(MAX_BODY) + '"}';
      assert.equal((await importeer(o.opslag, null, { ruw: groot })).status, 413);
      assert.equal((await importeer(o.opslag, null, { ruw: FIXTURE, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })).status, 415);
      assert.equal((await importeer(o.opslag, null, { ruw: '{kapot' })).status, 400);
      assert.equal((await vraag(o.opslag, '/api/beheer/import/voorvertoning', {})).status, 404);
    });

    test('R8: rol lezen, zonder Origin en met een vreemde Origin 403; GET 405; zonder opslag 503', async () => {
      const o = maak();
      const body = await json(FIXTURE, 'nieuw');
      assert.equal((await importeer(o.opslag, body, { rol: 'lezen' })).status, 403);
      assert.equal((await importeer(o.opslag, body, { origin: null })).status, 403);
      assert.equal((await importeer(o.opslag, body, { origin: 'https://ergens.voorbeeld.test' })).status, 403);
      assert.equal((await importeer(o.opslag, body, { methode: 'GET' })).status, 405);
      assert.equal((await importeer(null, body)).status, 503);
      assert.equal((await haal(o.opslag, '/api/beheer/boekjaren/2024')).status, 404);
    });

    test('alles of niets: een veranderde toestand of een fout halverwege laat alles zoals het was', async () => {
      const o = maak();
      const { boekingen } = await leesImport(bouwXlsx(metJaar(fixtureModel(), o.open)));
      const voor = (await haal(o.opslag, `/api/beheer/boekingen?jaar=${o.open}`)).data.boekingen;
      const begin = (await haal(o.opslag, `/api/beheer/boekjaren/${o.open}`)).data.boekjaar.beginsaldo_cent;
      assert.equal(await o.opslag.importeerBoekjaar({ jaar: o.open, iban: 'NL00TEST0000000000', beginsaldo_cent: 1, boekingen, verwacht: { bestaat: true, aantal: 99 } }, 'x'), 'gewijzigd');
      assert.equal(await o.opslag.importeerBoekjaar({ jaar: o.open, iban: 'NL00TEST0000000000', beginsaldo_cent: 1, boekingen, verwacht: { bestaat: false } }, 'x'), 'gewijzigd');
      const kapot = kloon(boekingen);
      kapot[20].verdeling = [{ rubriekcode: 9999, bedrag_cent: 1 }];
      await assert.rejects(o.opslag.importeerBoekjaar({ jaar: o.open, iban: 'NL00TEST0000000000', beginsaldo_cent: 1, boekingen: kapot, verwacht: { bestaat: true, aantal: o.aantalOpen } }, 'x'));
      assert.deepEqual((await haal(o.opslag, `/api/beheer/boekingen?jaar=${o.open}`)).data.boekingen, voor);
      assert.equal((await haal(o.opslag, `/api/beheer/boekjaren/${o.open}`)).data.boekjaar.beginsaldo_cent, begin);
    });

    test('R13: geen bedragen, omschrijvingen of rekeningnummer in logs; er wordt geen bestand bewaard', async () => {
      const o = maak();
      const oud = { log: console.log, warn: console.warn, error: console.error, info: console.info, debug: console.debug };
      const regels = [];
      for (const k of Object.keys(oud)) console[k] = (...a) => regels.push(a.map(String).join(' '));
      try {
        await importeer(o.opslag, await json(FIXTURE, 'nieuw'));
        const fout = await json(FIXTURE, 'nieuw');
        fout.boekingen[3].bedrag_cent = -5;
        await importeer(o.opslag, fout);
        await importeer(o.opslag, null, { ruw: '{kapot' });
      } finally { Object.assign(console, oud); }
      assert.doesNotMatch(regels.join('\n'), /Verzonnen|verzonnen|NL00TEST|537|6500|50000/);
      if (o.db) {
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
