// Beheer S6: de administratie als Excel voor de accountant (brief 2026-11-07-beheer-administratie, S6 criteria 1–9, O53–O55 zoals
// herzien naar de echte Excel, de besluiten van de hoofdsessie van 30 dec., R1, R8, R13, R18).
// De werkmap wordt opgebouwd met public/beheer/export-xlsx.js (dezelfde code als in de browser) en gelezen met de lezer van de
// import (S5). Alle gegevens zijn VERZONNEN: de fixture van S5 (met de hand berekende uitkomst in administratie-voorbeeld.json)
// en de verzonnen testopslag. De herberekening in LibreOffice draait alleen als soffice er is; anders staat hij als overgeslagen.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { inflateRawSync } from 'node:zlib';
import {
  werkmapBestanden, maakXlsx, maakZip, bestandsnaam, crc32, esc, TABNAMEN, RIJ14, RIJ15, RIJ16, FORMAAT_EURO, FORMAAT_DATUM,
} from '../public/beheer/export-xlsx.js';
import { leesImport } from '../public/beheer/import-lezen.js';
import { leesWerkmap, leesWerkblad, celAdres } from '../public/beheer/xlsx.js';
import { maandSaldi } from '../public/beheer/saldi-basis.js';
import { btwOverzicht } from '../src/beheer/btw.js';
import { behandelBeheer } from '../src/beheer/api.js';
import { maakTestOpslag } from '../scripts/beheer-testopslag.mjs';
import { FIXTURE_PAD } from '../scripts/maak-fixture.mjs';

const lees = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const FIXTURE = new Uint8Array(readFileSync(FIXTURE_PAD));
const VERWACHT = JSON.parse(lees('tests/fixtures/administratie-voorbeeld.json'));
const VAST = new Date(2026, 11, 30, 12, 0, 0);
const kloon = (v) => JSON.parse(JSON.stringify(v));

/** De gegevens zoals de Worker ze levert, uit de fixture gelezen met de import (S5). */
async function uitFixture() {
  const u = await leesImport(FIXTURE);
  assert.equal(u.soort, 'ok');
  return { jaar: u.jaar, iban: u.iban, beginsaldo_cent: u.beginsaldo_cent, boekingen: u.boekingen.map((b, i) => ({ id: i + 1, ...b })) };
}
const bestanden = (w) => new Map(w.bestanden);
const blad = (w, i) => bestanden(w).get(`xl/worksheets/sheet${i}.xml`);
/** Cel uit de XML van een werkblad: { xml, s, f, v, t } (alleen voor de toetsen, niet om te rekenen). */
function cel(xml, ref) {
  const m = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>(.*?)</c>)`).exec(xml);
  if (!m) return null;
  const s = /s="([0-9]+)"/.exec(m[1]);
  const t = /t="([a-zA-Z]+)"/.exec(m[1]);
  const f = /<f>(.*?)<\/f>/.exec(m[2] || '');
  const v = /<v>(.*?)<\/v>/.exec(m[2] || '');
  const is = /<is><t[^>]*>(.*?)<\/t><\/is>/.exec(m[2] || '');
  return { s: s ? Number(s[1]) : 0, t: t ? t[1] : null, f: f ? f[1] : null, v: v ? v[1] : null, tekst: is ? is[1] : null };
}
const tekstVan = (xml, ref) => (cel(xml, ref) || {}).tekst;
const norm = (lijst) => lijst.map(({ id, ...b }) => JSON.stringify({ ...b, dagafschrift_nr: b.dagafschrift_nr || null,
  verdeling: [...b.verdeling].sort((x, y) => x.rubriekcode - y.rubriekcode) })).sort();

// ---------- Round-trip met de import (criterium 7, besluit 1) ----------
describe('round-trip', () => {
  test('fixture → export → import geeft dezelfde boekingen en "Klopt" voor alle twaalf maanden', async () => {
    const g = await uitFixture();
    const { bytes, naam } = await maakXlsx(g, { gemaakt: VAST });
    assert.equal(naam, 'administratie_LUX-Mini_2024.xlsx');
    const terug = await leesImport(bytes);
    assert.equal(terug.soort, 'ok', JSON.stringify(terug.indeling || terug.fout));
    assert.equal(terug.jaar, 2024);
    assert.equal(terug.iban, 'NL00TEST0000000000');
    assert.equal(terug.beginsaldo_cent, VERWACHT.beginsaldo_cent);
    assert.deepEqual(norm(terug.boekingen), norm(g.boekingen));
    assert.equal(terug.aantal, VERWACHT.heel_jaar.aantal);
    assert.ok(terug.klopt, 'alle maanden Klopt');
    assert.equal(terug.maanden.length, 12);
    for (const m of terug.maanden) {
      assert.ok(m.klopt, `maand ${m.maand}`);
      assert.deepEqual(m.meldingen, [], `geen meldingen in maand ${m.maand}`);
      // C10 (opgeslagen) = het banksaldo met de hand berekend in de JSON van de fixture
      assert.equal(m.eind_excel_cent, VERWACHT.maanden[m.maand - 1].eind_excel_cent, `C10 maand ${m.maand}`);
    }
  });

  test('de verzonnen testopslag (bank en kas, alle btw-codes): export → import is gelijk, alle maanden Klopt', async () => {
    const opslag = maakTestOpslag();
    const jaar = new Date().getFullYear();
    const bj = await opslag.boekjaarGegevens(jaar);
    const g = { jaar, iban: bj.iban, beginsaldo_cent: bj.beginsaldo_cent, boekingen: await opslag.boekingen(jaar) };
    const terug = await leesImport((await maakXlsx(g)).bytes);
    assert.equal(terug.soort, 'ok');
    assert.deepEqual(norm(terug.boekingen), norm(g.boekingen.map((b) => ({ id: b.id, datum: b.datum, omschrijving: b.omschrijving,
      dagafschrift_nr: b.dagafschrift_nr, rekening: b.rekening, richting: b.richting, bedrag_cent: b.bedrag_cent, btw_code: b.btw_code, verdeling: b.verdeling }))));
    assert.ok(terug.klopt);
    assert.ok(g.boekingen.some((b) => b.rekening === 'kas'), 'met een kasboeking');
  });

  test('verdeling over twee rubrieken, een omschrijving met = en een dagafschrift-nr als tekst komen ongewijzigd terug', async () => {
    const g = { jaar: 2027, iban: 'NL00TEST0000000000', beginsaldo_cent: -1250, boekingen: [
      { id: 1, datum: '2027-02-03', omschrijving: '=SOM(A1:A9) verzonnen', dagafschrift_nr: '7b', rekening: 'bank', richting: 'uitgegeven', bedrag_cent: 6050, btw_code: 2,
        verdeling: [{ rubriekcode: 1400, bedrag_cent: 5000 }, { rubriekcode: 4600, bedrag_cent: 1050 }] },
      { id: 2, datum: '2027-02-28', omschrijving: '+31 verzonnen & <tekst> "met" tekens', dagafschrift_nr: '012', rekening: 'kas', richting: 'ontvangen', bedrag_cent: 1, btw_code: 0,
        verdeling: [{ rubriekcode: 510, bedrag_cent: 1 }] },
    ] };
    const terug = await leesImport((await maakXlsx(g)).bytes);
    assert.equal(terug.soort, 'ok');
    assert.deepEqual(norm(terug.boekingen), norm(g.boekingen));
    assert.ok(terug.klopt);
  });

  test('een leeg jaar en 5000 boekingen (de grens van de import) gaan heen en terug', async () => {
    const leeg = await leesImport((await maakXlsx({ jaar: 2028, iban: 'NL00TEST0000000000', beginsaldo_cent: 0, boekingen: [] })).bytes);
    assert.equal(leeg.soort, 'ok');
    assert.equal(leeg.aantal, 0);
    assert.ok(leeg.klopt);
    const veel = Array.from({ length: 5000 }, (_, i) => ({ id: i + 1, datum: `2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`,
      omschrijving: `Verzonnen ${i}`, dagafschrift_nr: String(i % 40), rekening: i % 7 ? 'bank' : 'kas', richting: i % 2 ? 'uitgegeven' : 'ontvangen',
      bedrag_cent: 100 + i, btw_code: i % 3, verdeling: [{ rubriekcode: i % 2 ? 4200 : 1300, bedrag_cent: 100 + i }] }));
    const terug = await leesImport((await maakXlsx({ jaar: 2026, iban: 'NL00TEST0000000000', beginsaldo_cent: 0, boekingen: veel })).bytes);
    assert.equal(terug.soort, 'ok');
    assert.equal(terug.aantal, 5000);
    assert.ok(terug.klopt);
  });
});

// ---------- Maandtabbladen (O53) ----------
describe('maandtabbladen (O53)', () => {
  test('tabbladen en volgorde: Jan … Dec, OB Aangifte, Q1–Q4; een kwartaalexport alleen zijn eigen Q-tab', async () => {
    const g = await uitFixture();
    const jaar = werkmapBestanden(g);
    assert.deepEqual(jaar.tabbladen, [...TABNAMEN, 'OB Aangifte', 'Q1 Belastingdienst', 'Q2 Belastingdienst', 'Q3 Belastingdienst', 'Q4 Belastingdienst']);
    const werkmap = bestanden(jaar).get('xl/workbook.xml');
    assert.deepEqual([...werkmap.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]), jaar.tabbladen);
    const q3 = werkmapBestanden(g, { kwartaal: 3 });
    assert.deepEqual(q3.tabbladen, [...TABNAMEN, 'OB Aangifte', 'Q3 Belastingdienst']);
  });

  test('kop: C1, D1 (Jan getal, Feb–Dec =Jan!$D$1), E3/E4 met de juiste laatste dag (ook 29 februari), E5/E6, C7–C10, E7–E10 alleen bank, legenda', async () => {
    const g = await uitFixture(); // 2024 = schrikkeljaar
    const w = werkmapBestanden(g);
    const jan = blad(w, 1);
    const feb = blad(w, 2);
    assert.equal(tekstVan(jan, 'C1'), 'Lux mini');
    assert.deepEqual([cel(jan, 'D1').v, cel(jan, 'D1').f], ['2024', null]);
    assert.deepEqual([cel(feb, 'D1').v, cel(feb, 'D1').f], ['2024', 'Jan!$D$1']);
    assert.equal(tekstVan(jan, 'E3'), 'Periode');
    assert.equal(cel(feb, 'E4').f, esc('"01-02-"&D1&" t/m 29-02-"&D1'));
    assert.deepEqual([cel(feb, 'E4').t, cel(feb, 'E4').v], ['str', '01-02-2024 t/m 29-02-2024']);
    assert.equal(cel(blad(werkmapBestanden({ ...g, jaar: 2026, boekingen: [] }), 2), 'E4').v, '01-02-2026 t/m 28-02-2026');
    assert.equal(cel(blad(w, 4), 'E4').v, '01-04-2024 t/m 30-04-2024');
    assert.equal(cel(blad(w, 12), 'E4').v, '01-12-2024 t/m 31-12-2024');
    assert.equal(tekstVan(jan, 'E5'), 'Rekeningnummer');
    assert.equal(tekstVan(jan, 'E6'), 'NL00 TEST 0000 0000 00');
    assert.equal(tekstVan(feb, 'E6'), 'NL00 TEST 0000 0000 00');
    assert.deepEqual(['C7', 'C9', 'E7', 'E9'].map((r) => tekstVan(jan, r)), ['Beginsaldo', 'Eindsaldo', 'Totaal bij (EUR)', 'Totaal af (EUR)']);
    assert.deepEqual([cel(jan, 'C8').f, cel(jan, 'C8').v], [null, '500']);
    assert.deepEqual([cel(feb, 'C8').f, cel(feb, 'C8').v], ['Jan!C10', '537.3']);
    assert.equal(cel(jan, 'C10').f, 'C8+E8-E10');
    // Jan heeft 3 boekingen: somrij 20; E8/E10 = D/E van de somrij (alleen bank)
    assert.deepEqual([cel(jan, 'E8').f, cel(jan, 'E8').v, cel(jan, 'E10').f, cel(jan, 'E10').v], ['D20', '65', 'E20', '27.7']);
    assert.deepEqual([cel(jan, 'I8'), cel(jan, 'I9'), cel(jan, 'I10')].map((c) => c.tekst), ['1= af te dragen 21%', '2= voorbelasting 21%', '0= tarief 0%']);
    assert.deepEqual([cel(jan, 'K8'), cel(jan, 'K9'), cel(jan, 'K10')].map((c) => c.tekst),
      ['Verkopen', 'Inkopen en kosten', 'Belasting, onderwijs, verzekeringen, postdiensten, kinderopvang, kansspelen']);
    // rij 2 en 11–13 leeg
    assert.doesNotMatch(jan, /<row r="(2|11|12|13)">/);
  });

  test('rij 14–16 letterlijk zoals de echte Excel (H, N en P zonder kop)', async () => {
    const jan = blad(werkmapBestanden(await uitFixture()), 1);
    for (const [r, inhoud] of [[14, RIJ14], [15, RIJ15], [16, RIJ16]]) {
      for (const [l, v] of Object.entries(inhoud)) {
        const c = cel(jan, `${l}${r}`);
        if (typeof v === 'number') assert.equal(c.v, String(v), `${l}${r}`); else assert.equal(c.tekst, v, `${l}${r}`);
      }
      for (const l of ['H', 'N', 'P']) assert.deepEqual([cel(jan, `${l}${r}`).v, cel(jan, `${l}${r}`).tekst], [null, null]);
    }
    assert.deepEqual(RIJ14, { D: 'Bank', F: 'Kas', I: 1, J: 2, K: 'Prive', M: 'Verkopen', O: 'Inkopen', Q: 'Omzetbelasting', S: 'Kosten' });
    assert.equal(RIJ15.AA, 4800);
    assert.equal(RIJ16.Z, 'representatiekstn');
    assert.deepEqual([RIJ16.AB, RIJ16.AC, RIJ16.AD], ['Controle=0', 'Controle=0', 'Controle=0']);
  });

  test('boekingen vanaf rij 17 op datum, I/J/AB–AD naar de eigen rij, somrij direct eronder; lege maand: somrij op rij 18', async () => {
    const w = werkmapBestanden(await uitFixture());
    const jan = blad(w, 1);
    for (const r of [17, 18, 19]) {
      assert.equal(cel(jan, `I${r}`).f, `IF(H${r}=1,D${r}/121*21,0)`);
      assert.equal(cel(jan, `J${r}`).f, `IF(H${r}=2,E${r}/121*21,0)`);
      assert.equal(cel(jan, `AB${r}`).f, `(D${r}+F${r})-(K${r}+M${r}+Q${r})`);
      assert.equal(cel(jan, `AC${r}`).f, `(E${r}+G${r})-(L${r}+O${r}+R${r}+SUM(S${r}:AA${r}))`);
      assert.equal(cel(jan, `AD${r}`).f, `AB${r}+AC${r}`);
    }
    const datums = [17, 18, 19].map((r) => Number(cel(jan, `A${r}`).v));
    assert.deepEqual(datums, [...datums].sort((a, b) => a - b));
    assert.equal(cel(jan, 'A17').v, '45294'); // 3 januari 2024
    // somrij 20: =SUM in D–AD, niet in H, N, P; geen "Totaal"
    for (const l of ['D', 'E', 'F', 'G', 'I', 'J', 'K', 'L', 'M', 'O', 'Q', 'R', 'S', 'AA', 'AB', 'AC', 'AD']) assert.equal(cel(jan, `${l}20`).f, `SUM(${l}17:${l}19)`, l);
    for (const l of ['A', 'B', 'C', 'H', 'N', 'P']) assert.deepEqual([cel(jan, `${l}20`).f, cel(jan, `${l}20`).tekst], [null, null], l);
    assert.doesNotMatch(jan, /Totaal</);
    assert.doesNotMatch(jan, /<row r="21">/);
    const jul = blad(w, 7); // lege maand
    assert.doesNotMatch(jul, /<row r="17">/);
    assert.equal(cel(jul, 'D18').f, 'SUM(D17:D17)');
    assert.equal(cel(jul, 'E8').f, 'D18');
    // geen samengevoegde cellen, afbeeldingen, beveiliging, voorwaardelijke opmaak of tabkleuren
    for (const [naam, xml] of w.bestanden) {
      assert.doesNotMatch(xml, /mergeCell|<drawing|sheetProtection|conditionalFormatting|tabColor|<legacyDrawing/, naam);
      assert.ok(!/media|drawings/.test(naam), naam);
    }
  });

  test('criterium 5: tekst is altijd inline tekst, nooit een formule; XML-tekens worden geëscaped, ongeldige tekens vallen weg', () => {
    const omschrijvingen = ['=SUM(A1:A2)', '+31 6 verzonnen', '-5 verzonnen', '@verzonnen', '<b>&"verzonnen"</b>', 'met\u0001stuurteken\uFFFF'];
    const g = { jaar: 2026, iban: 'NL00TEST0000000000', beginsaldo_cent: 0, boekingen: omschrijvingen.map((o, i) => ({ id: i + 1,
      datum: `2026-01-0${i + 1}`, omschrijving: o, dagafschrift_nr: '', rekening: 'bank', richting: 'ontvangen', bedrag_cent: 100, btw_code: 0,
      verdeling: [{ rubriekcode: 510, bedrag_cent: 100 }] })) };
    const jan = blad(werkmapBestanden(g), 1);
    omschrijvingen.forEach((o, i) => {
      const c = cel(jan, `C${17 + i}`);
      assert.equal(c.t, 'inlineStr');
      assert.equal(c.f, null);
    });
    assert.equal(cel(jan, 'C21').tekst, '&lt;b&gt;&amp;&quot;verzonnen&quot;&lt;/b&gt;');
    assert.equal(cel(jan, 'C22').tekst, 'metstuurteken');
    const rijen = leesWerkblad(jan, []);
    assert.equal(rijen.get(17).get(3).waarde, '=SUM(A1:A2)');
    assert.equal(rijen.get(21).get(3).waarde, '<b>&"verzonnen"</b>');
  });
});

// ---------- Opmaak (O54) ----------
describe('opmaak (O54)', () => {
  test('styles.xml: euro "€" #,##0.00, datum d/mm/yy, geheel getal, vet 14 pt, grijsblauw, dunne randen, standaardletter 11 pt', async () => {
    const w = werkmapBestanden(await uitFixture());
    const st = bestanden(w).get('xl/styles.xml');
    assert.match(st, /<numFmt numFmtId="164" formatCode="&quot;€&quot; #,##0.00"\/>/);
    assert.match(st, /<numFmt numFmtId="165" formatCode="d\/mm\/yy"\/>/);
    assert.equal(FORMAAT_EURO, '"€" #,##0.00');
    assert.equal(FORMAAT_DATUM, 'd/mm/yy');
    assert.match(st, /<font><sz val="11"\/><name val="Calibri"\/>/);
    assert.match(st, /<font><b\/><sz val="14"\/>/);
    assert.match(st, /<fgColor rgb="FFE0E6E7"\/>/);
    assert.match(st, /<bottom style="thin">/);
    assert.match(st, /<top style="thin">/);
    assert.doesNotMatch(st, /\[Red\]|\[Rood\]/i, 'geen kleur voor negatief');
    const xfs = [...st.slice(st.indexOf('<cellXfs')).matchAll(/<xf ([^>]*)\/>/g)].map((m) => m[1]);
    const fmt = (s) => Number(/numFmtId="([0-9]+)"/.exec(xfs[s])[1]);
    const font = (s) => Number(/fontId="([0-9]+)"/.exec(xfs[s])[1]);
    const jan = blad(w, 1);
    assert.equal(fmt(cel(jan, 'D1').s), 1, 'jaar als 2024 (notatie 0)');
    assert.equal(fmt(cel(jan, 'H17').s), 1, 'btw-code als geheel getal');
    assert.equal(fmt(cel(jan, 'D15').s), 1, 'code als 1300');
    assert.equal(fmt(cel(jan, 'A17').s), 165, 'datum als 5/01/26');
    for (const r of ['C8', 'C10', 'E8', 'E10', 'D17', 'I17', 'J17', 'AB17', 'AD17', 'D20', 'AD20']) assert.equal(fmt(cel(jan, r).s), 164, r);
    for (const r of ['C10', 'E8', 'E10', 'D20']) assert.equal(font(cel(jan, r).s), 1, `${r} vet`);
    assert.equal(font(cel(jan, 'C1').s), 2, 'C1 vet 14 pt');
    // rij 14–16 vet op grijsblauw, onder 16 een lijn; somrij met een lijn erboven
    const fill = (s) => Number(/fillId="([0-9]+)"/.exec(xfs[s])[1]);
    const rand = (s) => Number(/borderId="([0-9]+)"/.exec(xfs[s])[1]);
    for (const r of ['A14', 'H14', 'AD14', 'A15', 'D15', 'A16', 'N16', 'AD16']) { assert.equal(fill(cel(jan, r).s), 2, r); assert.equal(font(cel(jan, r).s), 1, r); }
    assert.equal(rand(cel(jan, 'C16').s), 1);
    for (const r of ['A20', 'H20', 'D20', 'AD20']) assert.equal(rand(cel(jan, r).s), 2, r);
  });

  test('vastzetten: rij 1–16 en kolom A–C (linksboven D17), cursor A17; breedtes volgens punt 5', async () => {
    const jan = blad(werkmapBestanden(await uitFixture()), 1);
    assert.match(jan, /<pane xSplit="3" ySplit="16" topLeftCell="D17" activePane="bottomLeft" state="frozen"\/>/);
    assert.match(jan, /<selection pane="bottomLeft" activeCell="A17" sqref="A17"\/>/);
    const breedte = Object.fromEntries([...jan.matchAll(/<col min="([0-9]+)" max="\1" width="([0-9.]+)" customWidth="1"\/>/g)].map((m) => [Number(m[1]), Number(m[2])]));
    const k = (l) => celAdres(`${l}1`).kolom;
    const verwacht = { A: 9, B: 11, C: 40, D: 13, G: 13, H: 5, I: 13, M: 13, N: 2, O: 13, P: 2, Q: 13, Y: 13, Z: 18, AA: 13, AD: 13 };
    for (const [l, b] of Object.entries(verwacht)) assert.equal(breedte[k(l)], b, l);
    assert.equal(Object.keys(breedte).length, 30);
  });

  test('bedragen: −€ 12.345,67 staat als getal −12345.67 met de euro-notatie (geen tekst)', () => {
    const g = { jaar: 2026, iban: 'NL00TEST0000000000', beginsaldo_cent: -1234567, boekingen: [] };
    const jan = blad(werkmapBestanden(g), 1);
    assert.equal(cel(jan, 'C8').v, '-12345.67');
    assert.equal(cel(jan, 'C10').v, '-12345.67');
  });
});

// ---------- OB Aangifte en Q-tabs (O55) ----------
describe('OB Aangifte en Q1–Q4 (O55)', () => {
  test('OB Aangifte: H–S per maand in rij 4–15 naar de somrij van de maand, W4–W7 per kwartaal, geen blok C3–F27', async () => {
    const w = werkmapBestanden(await uitFixture());
    const ob = blad(w, 13);
    assert.equal(tekstVan(ob, 'H1'), 'OB Aangifte 2024');
    assert.deepEqual(['G', 'H', 'I', 'K', 'M', 'Q', 'S', 'U', 'W'].map((l) => tekstVan(ob, `${l}3`)),
      ['Maand', 'Verkopen', 'Omzet', 'Btw 21%', 'Af te dragen', 'Voorbelasting', 'Saldo', 'Kwartaal', 'Te betalen']);
    assert.equal(tekstVan(ob, 'G4'), 'Januari');
    assert.equal(tekstVan(ob, 'G15'), 'December');
    // Jan heeft somrij 20, Jul (leeg) 18
    assert.deepEqual(['H4', 'I4', 'K4', 'M4', 'Q4', 'S4'].map((r) => cel(ob, r).f), ['Jan!M20', 'H4/1.21', 'I4*0.21', 'Jan!I20', 'Jan!J20', 'K4-Q4']);
    assert.equal(cel(ob, 'H10').f, 'Jul!M18');
    assert.deepEqual(['U4', 'U5', 'U6', 'U7'].map((r) => tekstVan(ob, r)), ['1e kwartaal', '2e kwartaal', '3e kwartaal', '4e kwartaal']);
    assert.deepEqual(['W4', 'W5', 'W6', 'W7'].map((r) => cel(ob, r).f), ['SUM(S4:S6)', 'SUM(S7:S9)', 'SUM(S10:S12)', 'SUM(S13:S15)']);
    assert.equal(tekstVan(ob, 'H17'), 'Facturen tellen hier niet mee.');
    for (const r of ['C3', 'D3', 'E3', 'F3', 'C10', 'F27']) assert.equal(cel(ob, r), null, r);
  });

  test('Q-tabs: 1a en 5b als formules naar OB Aangifte, totaal met ROUND en ABS; opgeslagen waarden = de app (S4, met de hand in de JSON)', async () => {
    const w = werkmapBestanden(await uitFixture());
    for (let n = 1; n <= 4; n++) {
      const q = blad(w, 13 + n);
      const r = 4 + 3 * (n - 1);
      assert.equal(tekstVan(q, 'B2'), `Omzetbelasting ${n}e kwartaal 2024`);
      assert.equal(tekstVan(q, 'B6'), '1a Leveringen/diensten belast met hoog tarief');
      assert.equal(tekstVan(q, 'B8'), '5b Voorbelasting');
      assert.equal(cel(q, 'D6').f, `SUM(&apos;OB Aangifte&apos;!I${r}:I${r + 2})`.replace(/&apos;/g, "'"));
      assert.equal(cel(q, 'E6').f, `SUM('OB Aangifte'!K${r}:K${r + 2})`);
      assert.equal(cel(q, 'E8').f, `SUM('OB Aangifte'!Q${r}:Q${r + 2})`);
      assert.equal(cel(q, 'E10').f, 'ABS(E6-E8)');
      assert.match(cel(q, 'B10').f, /^IF\(ROUND\(E6-E8,2\)&gt;0,&quot;Totaal te betalen&quot;/);
      const k = VERWACHT.kwartalen[n - 1];
      assert.equal(Math.round(Number(cel(q, 'D6').v) * 100), k.omzet_cent);
      assert.equal(Math.round(Number(cel(q, 'E6').v) * 100), k.btw_cent);
      assert.equal(Math.round(Number(cel(q, 'E8').v) * 100), k.voorbelasting_cent);
      assert.equal(Math.round(Number(cel(q, 'E10').v) * 100), Math.abs(k.saldo_cent));
      assert.equal(cel(q, 'B10').v, k.saldo_cent > 0 ? 'Totaal te betalen' : k.saldo_cent < 0 ? 'Totaal terug te vragen' : 'Niets te betalen of terug te vragen');
      assert.equal(Math.round(Number(cel(blad(w, 13), `W${3 + n}`).v) * 100), k.saldo_cent);
    }
    assert.equal(tekstVan(blad(w, 14), 'B3'), '1 januari t/m 31 maart 2024');
    assert.equal(tekstVan(blad(w, 17), 'B3'), '1 oktober t/m 31 december 2024');
  });

  test('actief tabblad: jaarexport opent op Jan, kwartaalexport op zijn Q-tab; fullCalcOnLoad', async () => {
    const g = await uitFixture();
    const jaar = werkmapBestanden(g);
    assert.match(bestanden(jaar).get('xl/workbook.xml'), /<workbookView activeTab="0"\/>/);
    assert.match(blad(jaar, 1), /tabSelected="1"/);
    assert.equal(jaar.bestanden.filter(([, x]) => /tabSelected="1"/.test(x)).length, 1);
    assert.match(bestanden(jaar).get('xl/workbook.xml'), /<calcPr calcId="191029" fullCalcOnLoad="1"\/>/);
    const q2 = werkmapBestanden(g, { kwartaal: 2 });
    assert.match(bestanden(q2).get('xl/workbook.xml'), /<workbookView activeTab="13"\/>/);
    assert.match(blad(q2, 14), /tabSelected="1"/);
    assert.doesNotMatch(blad(q2, 1), /tabSelected/);
  });

  test('geen persoonsgegevens in docProps (geen maker, laatst gewijzigd door of e-mail)', async () => {
    const g = await uitFixture();
    const w = werkmapBestanden(g, { gemaakt: VAST });
    const docProps = w.bestanden.filter(([n]) => n.startsWith('docProps/')).map(([, x]) => x).join('\n');
    assert.match(docProps, /<dc:title>Administratie LUX mini 2024<\/dc:title>/);
    assert.doesNotMatch(docProps, /creator|lastModifiedBy|@|Company|Manager/);
  });
});

// ---------- Kwartaalexport (criterium 6, punt 4) ----------
describe('kwartaalexport', () => {
  test('alleen de boekingen van het kwartaal; C8 van de eerste maand = banksaldo op de 1e; eindsaldo gelijk aan de app; andere maanden met de zin in C3', async () => {
    const g = await uitFixture();
    const w = werkmapBestanden(g, { kwartaal: 2 });
    assert.equal(w.aantal, VERWACHT.maanden.slice(3, 6).reduce((s, m) => s + m.aantal, 0));
    assert.equal(bestandsnaam(2024, 2), 'administratie_LUX-Mini_2024_Q2.xlsx');
    const apr = blad(w, 4);
    assert.equal(cel(apr, 'C8').f, null);
    assert.equal(Math.round(Number(cel(apr, 'C8').v) * 100), VERWACHT.maanden[2].eind_excel_cent);
    assert.equal(Math.round(Number(cel(blad(w, 6), 'C10').v) * 100), VERWACHT.maanden[5].eind_excel_cent);
    assert.equal(tekstVan(blad(w, 1), 'C3'), 'Niet in deze export (alleen het 2e kwartaal).');
    assert.equal(tekstVan(blad(w, 9), 'C3'), 'Niet in deze export (alleen het 2e kwartaal).');
    assert.equal(cel(apr, 'C3'), null);
    assert.doesNotMatch(blad(w, 1), /<row r="17">/);
    assert.equal(cel(blad(w, 5), 'C8').f, 'Apr!C10');
    // de import leest uit een kwartaalexport precies de boekingen van dat kwartaal (de saldi beginnen daar bij het banksaldo
    // op 1 april, dus een kwartaalexport is niet bedoeld om een heel jaar mee te importeren)
    const terug = await leesImport((await maakXlsx(g, { kwartaal: 2 })).bytes);
    assert.equal(terug.soort, 'ok');
    assert.deepEqual(norm(terug.boekingen), norm(g.boekingen.filter((b) => ['04', '05', '06'].includes(b.datum.slice(5, 7)))));
  });

  test('een ongeldig kwartaal geeft het hele jaar', async () => {
    const w = werkmapBestanden(await uitFixture(), { kwartaal: 7 });
    assert.equal(w.kwartaal, 0);
    assert.equal(w.tabbladen.length, 17);
  });
});

// ---------- Zip ----------
describe('zip', () => {
  test('CRC32 klopt (bekende waarde) en elk bestand in de zip heeft de juiste CRC en lengte, ingepakt en opgeslagen', async () => {
    assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
    for (const comprimeren of [true, false]) {
      const zip = Buffer.from(await maakZip([['a.xml', '<a>€ verzonnen</a>'.repeat(50)], ['b.xml', 'x']], { comprimeren, gemaakt: VAST }));
      let o = 0;
      let n = 0;
      while (zip.readUInt32LE(o) === 0x04034b50) {
        const methode = zip.readUInt16LE(o + 8);
        const crc = zip.readUInt32LE(o + 14);
        const ingepakt = zip.readUInt32LE(o + 18);
        const lengte = zip.readUInt32LE(o + 22);
        const start = o + 30 + zip.readUInt16LE(o + 26) + zip.readUInt16LE(o + 28);
        const ruw = zip.subarray(start, start + ingepakt);
        const data = methode === 8 ? inflateRawSync(ruw) : ruw;
        assert.equal(data.length, lengte);
        assert.equal(crc32(data), crc);
        if (!comprimeren) assert.equal(methode, 0);
        o = start + ingepakt;
        n++;
      }
      assert.equal(n, 2);
    }
  });
});

// ---------- Eén rekenwijze (besluit 1 en 2) ----------
test('één rekenwijze: de export gebruikt btw-basis.js en saldi-basis.js (geen eigen btw-berekening); btw.js zet btw-basis.js door', async () => {
  const code = lees('public/beheer/export-xlsx.js');
  assert.match(code, /from '\.\/btw-basis\.js'/);
  assert.match(code, /from '\.\/saldi-basis\.js'/);
  assert.doesNotMatch(code.replace(/`[^`]*`|'[^']*'/g, ''), /\/\s*121|\*\s*21\b|1\.21|0\.21/, 'geen btw-rekenen buiten de formuleteksten');
  assert.match(lees('src/beheer/btw.js'), /from '\.\.\/\.\.\/public\/beheer\/btw-basis\.js'/);
  assert.doesNotMatch(lees('public/beheer/btw-basis.js'), /btwUitIncl|Math\.round|toFixed/);
  // de opgeslagen waarden zijn die van de modules
  const g = await uitFixture();
  const w = werkmapBestanden(g);
  const btw = btwOverzicht(g.boekingen);
  const bank = maandSaldi(g.beginsaldo_cent, g.boekingen.filter((b) => b.rekening === 'bank'));
  const ob = blad(w, 13);
  for (let m = 1; m <= 12; m++) {
    const r = 3 + m;
    assert.equal(Math.round(Number(cel(ob, `S${r}`).v) * 100), btw.maanden[m - 1].saldo_cent);
    assert.equal(Math.round(Number(cel(blad(w, m), 'C10').v) * 100), bank[m - 1].eind_cent);
  }
  // het scherm rekent niets zelf
  assert.doesNotMatch(lees('public/beheer/export.js'), /\/\s*121|_121|\*\s*0?[.,]21/);
});

// ---------- Herberekening in LibreOffice (criterium 7, O55) ----------
let soffice = null;
for (const naam of ['soffice', 'libreoffice']) {
  try { execFileSync(naam, ['--version'], { stdio: 'ignore', timeout: 60000 }); soffice = naam; break; } catch { /* niet aanwezig */ }
}
/** Laat LibreOffice de export zonder opgeslagen waarden herberekenen en geeft de werkmap zoals LibreOffice hem opslaat. */
async function herbereken(w) {
  const map = mkdtempSync(join(tmpdir(), 'lux-export-'));
  try {
    // zonder opgeslagen waarden: LibreOffice moet elke formule zelf uitrekenen
    const zonder = w.bestanden.map(([n, x]) => [n, n.includes('worksheets/') ? x.replace(/<\/f><v>[^<]*<\/v>/g, '</f>') : x]);
    writeFileSync(join(map, 'in.xlsx'), await maakZip(zonder));
    execFileSync(soffice, ['--headless', '--norestore', `-env:UserInstallation=file://${join(map, 'profiel')}`, '--convert-to', 'xlsx', '--outdir', join(map, 'uit'), join(map, 'in.xlsx')],
      { stdio: 'ignore', timeout: 180000 });
    return await leesWerkmap(new Uint8Array(readFileSync(join(map, 'uit', 'in.xlsx'))));
  } finally { rmSync(map, { recursive: true, force: true }); }
}
const waarde = (wm, tab, ref) => { const a = celAdres(ref); const c = wm.bladen.find((b) => b.naam === tab).rijen.get(a.rij)?.get(a.kolom); return c ? c.waarde : null; };
const cent = (v) => Math.round(v * 100);

// Uitkomst voor het validatierapport (criterium 7: "overgeslagen" moet daar zichtbaar zijn); in CI (Gate 1) is de toets verplicht.
const VERPLICHT = process.env.EXPORT_LIBREOFFICE_VERPLICHT === '1';
try {
  mkdirSync(new URL('../rapport/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../rapport/export-libreoffice.json', import.meta.url), JSON.stringify({ status: soffice ? 'gedraaid' : 'overgeslagen' }));
} catch { /* geen rapportmap: niet erg */ }
test('LibreOffice is aanwezig waar de herberekening verplicht is (Gate 1)', { skip: VERPLICHT ? false : 'alleen in CI (EXPORT_LIBREOFFICE_VERPLICHT=1)' }, () => {
  assert.ok(soffice, 'LibreOffice (soffice) ontbreekt; installeer het in controle.yml');
});

describe('herberekening in LibreOffice', { skip: soffice ? false : 'overgeslagen: LibreOffice (soffice) is hier niet geïnstalleerd; in CI verplicht (controle.yml)' }, () => {
  test('W4–W7, E10 van de Q-tabs en C10 per maand zijn gelijk aan de app (S3, S4) en aan de JSON van de fixture', async () => {
    const g = await uitFixture();
    const wm = await herbereken(werkmapBestanden(g));
    const btw = btwOverzicht(g.boekingen);
    for (let n = 1; n <= 4; n++) {
      assert.equal(cent(waarde(wm, 'OB Aangifte', `W${3 + n}`)), btw.kwartalen[n - 1].saldo_cent, `W${3 + n}`);
      assert.equal(cent(waarde(wm, 'OB Aangifte', `W${3 + n}`)), VERWACHT.kwartalen[n - 1].saldo_cent, `W${3 + n} (JSON)`);
      assert.equal(cent(waarde(wm, `Q${n} Belastingdienst`, 'E10')), Math.abs(VERWACHT.kwartalen[n - 1].saldo_cent), `Q${n} E10`);
      assert.equal(cent(waarde(wm, `Q${n} Belastingdienst`, 'D6')), VERWACHT.kwartalen[n - 1].omzet_cent, `Q${n} D6`);
      assert.equal(cent(waarde(wm, `Q${n} Belastingdienst`, 'E8')), VERWACHT.kwartalen[n - 1].voorbelasting_cent, `Q${n} E8`);
    }
    for (let m = 1; m <= 12; m++) {
      assert.equal(cent(waarde(wm, TABNAMEN[m - 1], 'C10')), VERWACHT.maanden[m - 1].eind_excel_cent, `C10 ${TABNAMEN[m - 1]}`);
      assert.equal(waarde(wm, TABNAMEN[m - 1], 'D1'), 2024);
    }
    assert.equal(waarde(wm, 'Feb', 'E4'), '01-02-2024 t/m 29-02-2024');
  });

  test('kwartaalexport en de testopslag: E10 van de Q-tab en het eindsaldo van het kwartaal gelijk aan de app', async () => {
    const opslag = maakTestOpslag();
    const jaar = new Date().getFullYear();
    const bj = await opslag.boekjaarGegevens(jaar);
    const g = { jaar, iban: bj.iban, beginsaldo_cent: bj.beginsaldo_cent, boekingen: await opslag.boekingen(jaar) };
    const btw = btwOverzicht(g.boekingen);
    const bank = maandSaldi(g.beginsaldo_cent, g.boekingen.filter((b) => b.rekening === 'bank'));
    for (const k of [1, 2]) {
      const wm = await herbereken(werkmapBestanden(g, { kwartaal: k }));
      assert.equal(cent(waarde(wm, `Q${k} Belastingdienst`, 'E10')), Math.abs(btw.kwartalen[k - 1].saldo_cent));
      assert.equal(cent(waarde(wm, 'OB Aangifte', `W${3 + k}`)), btw.kwartalen[k - 1].saldo_cent);
      assert.equal(cent(waarde(wm, TABNAMEN[3 * k - 1], 'C10')), bank[3 * k - 1].eind_cent);
      assert.equal(waarde(wm, `Q${k} Belastingdienst`, 'B10'), btw.kwartalen[k - 1].saldo_cent > 0 ? 'Totaal te betalen' : 'Totaal terug te vragen');
    }
  });
});

// ---------- API (criterium 1, 9; O15, O16; R8, R13) ----------
describe('GET /api/beheer/export', () => {
  const WIE = { schrijven: { email: 'schrijver@voorbeeld.test', rol: 'schrijven' }, lezen: { email: 'meekijker@voorbeeld.test', rol: 'lezen' } };
  const assets = { fetch: async () => new Response('beheer', { status: 200 }) };
  async function vraag(opslag, pad, { rol = 'lezen', methode = 'GET' } = {}) {
    const headers = methode === 'GET' ? {} : { Origin: 'https://luxmini.nl', 'Content-Type': 'application/json' };
    const res = await behandelBeheer(new Request('https://luxmini.nl' + pad, { method: methode, headers, body: methode === 'GET' ? undefined : '{}' }),
      { wieIsHet: async () => WIE[rol] || null, opslag, assets });
    let data = {};
    try { data = await res.json(); } catch { data = {}; }
    return { status: res.status, data, headers: res.headers };
  }
  const jaar = new Date().getFullYear();

  test('rol lezen en een afgesloten jaar krijgen de boekingen, zonder wie ze invoerde; no-store en noindex', async () => {
    const opslag = maakTestOpslag();
    for (const [rol, j] of [['lezen', jaar], ['schrijven', jaar], ['lezen', jaar - 1]]) {
      const r = await vraag(opslag, `/api/beheer/export?jaar=${j}`, { rol });
      assert.equal(r.status, 200);
      assert.equal(r.data.jaar, j);
      assert.equal(r.data.iban, 'NL00TEST0000000000');
      assert.ok(Array.isArray(r.data.boekingen));
      assert.equal(r.headers.get('Cache-Control'), 'no-store');
      assert.equal(r.headers.get('X-Robots-Tag'), 'noindex, nofollow');
      assert.doesNotMatch(JSON.stringify(r.data), /@|aangemaakt|gewijzigd_|versie/);
    }
    assert.equal((await vraag(opslag, `/api/beheer/export?jaar=${jaar - 1}`)).data.afgesloten, true);
    assert.equal((await vraag(opslag, `/api/beheer/export?jaar=${jaar + 1}`)).data.boekingen.length, 0);
  });

  test('zonder opslag 503, zonder of met een onbekend jaar 400/404, schrijven 403 (rol lezen) of 405; zonder inlog 403', async () => {
    const opslag = maakTestOpslag();
    assert.equal((await vraag(null, `/api/beheer/export?jaar=${jaar}`)).status, 503);
    assert.equal((await vraag(opslag, '/api/beheer/export')).status, 400);
    assert.equal((await vraag(opslag, '/api/beheer/export?jaar=1999')).status, 404);
    assert.equal((await vraag(opslag, `/api/beheer/export?jaar=${jaar}`, { methode: 'POST' })).status, 403);
    assert.equal((await vraag(opslag, `/api/beheer/export?jaar=${jaar}`, { methode: 'POST', rol: 'schrijven' })).status, 405);
    assert.equal((await vraag(opslag, `/api/beheer/export?jaar=${jaar}`, { rol: 'geen' })).status, 403);
  });

  test('R13: niets van de inhoud in de logs tijdens ophalen en exporteren', async () => {
    const oud = { log: console.log, warn: console.warn, error: console.error, info: console.info, debug: console.debug };
    const regels = [];
    for (const k of Object.keys(oud)) console[k] = (...a) => regels.push(a.map(String).join(' '));
    try {
      const r = await vraag(maakTestOpslag(), `/api/beheer/export?jaar=${jaar}`);
      await maakXlsx(r.data);
      await maakXlsx(await uitFixture(), { kwartaal: 3 });
      await vraag({ boekjaarGegevens: async () => { throw new Error('kapot'); } }, `/api/beheer/export?jaar=${jaar}`);
    } finally { Object.assign(console, oud); }
    assert.doesNotMatch(regels.join('\n'), /Verzonnen|verzonnen|Test[a-z]|NL00TEST|537|6500|25300/);
  });
});

test('R1/R2: geen xlsx en geen echte gegevens in de repository door S6; het scherm biedt alleen een download aan', () => {
  const scherm = lees('public/beheer/export.js');
  assert.match(scherm, /URL\.createObjectURL/);
  assert.doesNotMatch(scherm, /localStorage|sessionStorage|console\./);
  assert.doesNotMatch(lees('public/beheer/export-xlsx.js'), /console\.|fetch\(/);
  assert.match(lees('public/beheer/index.html'), /<script src="\/beheer\/export\.js" type="module"><\/script>/);
  const data = kloon(VERWACHT);
  assert.ok(data.boekingen.every((b) => /Verzonnen|verzonnen/.test(b.omschrijving)));
});
