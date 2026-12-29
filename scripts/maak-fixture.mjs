// Maakt de VERZONNEN fixture voor de import (brief 2026-11-07-beheer-administratie, S5 criterium 1):
//   node scripts/maak-fixture.mjs        → tests/fixtures/administratie-voorbeeld.xlsx
// De werkmap volgt de indeling die op 7 nov. is vastgelegd (V12) met de aangenomen rubriekkolommen (V15): per maand een
// tabblad, D1 jaar, E6 rekeningnummer (alleen het testnummer NL00TEST0000000000), C8 beginsaldo, C10 eindsaldo als formule mét
// opgeslagen waarde, boekingen vanaf rij 17 en daarna een somrij (per maand op een andere rij), formules in I, J, AB–AD en de
// somrij (zonder opgeslagen waarde: de import leest ze nooit). Alles hieronder is met de hand ingevuld en verzonnen; de
// verwachte uitkomst staat los daarvan, ook met de hand, in tests/fixtures/administratie-voorbeeld.json.
// Dit script gebruikt geen exportcode (S6) en geen bibliotheek: de zip wordt hier zelf opgebouwd (deflate van node:zlib).
// De functies zijn ook te gebruiken in tests, om een aangepaste kopie op te bouwen (criterium 5: geen extra bestand).
import { deflateRawSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const FIXTURE_PAD = new URL('../tests/fixtures/administratie-voorbeeld.xlsx', import.meta.url);

// ---------- De verzonnen administratie (met de hand) ----------
// Per maand: tabnaam, eindsaldo C10 (met de hand uitgerekend), rij van de somrij en de rijen. Een rij is een object met
// kolomletters; A is { datum } (wordt een Excel-datumgetal), tekst is een gedeelde tekst, { inline } een inline tekst,
// { rijk: [...] } een gedeelde tekst met opmaak. Lege rijen (alleen formules) staan in `leeg`.
export function fixtureModel() {
  const m = (naam, c10, somrij, rijen, leeg = []) => ({ naam, c10, somrij, rijen, leeg });
  return {
    jaar: 2024,
    iban: 'NL00TEST0000000000',
    begin: 500,
    maanden: [
      m('Januari', 537.30, 21, {
        17: { A: { datum: '2024-01-03' }, B: 1, C: 'Verzonnen verkoop kraamcadeaubox', D: 65, H: 1, M: 65 },
        18: { A: { datum: '2024-01-10' }, B: 2, C: 'Verzonnen stof en garen', E: 24.2, H: 2, U: 24.2 },
        20: { A: { datum: '2024-01-28' }, C: 'Verzonnen bankkosten', E: 3.5, H: 0, V: 3.5 },
      }, [19]),
      m('Februari', 767.30, 19, {
        17: { A: { datum: '2024-02-05' }, B: 4, C: 'Verzonnen privéstorting', D: 200, H: 0, K: 200 },
        18: { A: { datum: '2024-02-14' }, C: { inline: '=verzonnen tekst, geen formule' }, F: 30, H: 1, M: 30 },
      }),
      m('Maart', 739.70, 20, {
        17: { A: { datum: '2024-03-01' }, B: 7, C: 'Verzonnen inkoop en telefoon', E: 60.5, H: 2, O: 50, Y: 10.5 },
        18: { A: { datum: '2024-03-20' }, C: 'Verzonnen inkoop kralen', G: 12.1, H: 2, O: 12.1 },
        19: { A: { datum: '2024-03-29' }, C: { rijk: ['Verzonnen ', 'verkoop markt'] }, F: 45, H: 1, M: 45 },
      }),
      m('April', 794.15, 22, {
        17: { A: { datum: '2024-04-02' }, B: '9a', C: 'Verzonnen btw terug', D: 15, H: 0, Q: 15 },
        18: { A: { datum: '2024-04-15' }, B: 10, C: { inline: 'Verzonnen porto' }, E: 8.95, H: 0, T: 8.95 },
        21: { A: { datum: '2024-04-30' }, B: 11, C: 'Verzonnen verkoop', D: 48.4, H: 1, M: 48.4 },
      }, [19, 20]),
      m('Mei', 694.15, 18, {
        17: { A: { datum: '2024-05-10' }, B: 13, C: 'Verzonnen privéopname', E: 100, H: 0, L: 100 },
      }),
      m('Juni', 750.15, 20, {
        17: { A: { datum: '2024-06-03' }, B: 15, C: 'Verzonnen verzekering', E: 18, H: 0, S: 18 },
        18: { A: { datum: '2024-06-12' }, B: 15, C: 'Verzonnen km-vergoeding', E: 22.8, H: 0, W: 22.8 },
        19: { A: { datum: '2024-06-25' }, B: 16, C: 'Verzonnen verkoop', D: 96.8, H: 1, M: 96.8 },
      }),
      m('Juli', 750.15, 20, {}, [17, 18, 19]), // lege maand: alleen voorbereide rijen met formules
      m('Augustus', 713.85, 18, {
        17: { A: { datum: '2024-08-08' }, B: 20, C: 'Verzonnen kantoorartikelen', E: 36.3, H: 2, X: 36.3 },
      }),
      m('September', 756.20, 19, {
        17: { A: { datum: '2024-09-09' }, B: 22, C: 'Verzonnen telefoon', E: 30.25, H: 2, Y: 30.25 },
        18: { A: { datum: '2024-09-19' }, B: 23, C: 'Verzonnen verkoop', D: 72.6, H: 1, M: 72.6 },
      }),
      m('Oktober', 731.20, 18, {
        17: { A: { datum: '2024-10-01' }, B: 25, C: 'Verzonnen btw betaald', E: 25, H: 0, R: 25 },
      }),
      m('November', 710.63, 19, {
        17: { A: { datum: '2024-11-11' }, C: 'Verzonnen lunch', G: 14.52, H: 2, Z: 14.52 },
        18: { A: { datum: '2024-11-20' }, B: 28, C: 'Verzonnen overige kosten', E: 6.05, H: 2, AA: 6.05 },
      }),
      m('December', 851.63, 19, {
        17: { A: { datum: '2024-12-02' }, B: 30, C: 'Verzonnen verkoop', D: 121, H: 1, M: 121 },
        18: { A: { datum: '2024-12-30' }, C: 'Verzonnen verkoop zonder btw', F: 20, H: 0, M: 20 },
      }),
    ],
  };
}

// ---------- Opbouw van de werkmap ----------
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const kol = (letters) => letters.split('').reduce((k, ch) => k * 26 + (ch.charCodeAt(0) - 64), 0);
const letters = (k) => { let s = ''; for (let n = k; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
/** "2024-01-03" → Excel-datumgetal (1900-systeem). */
export const datumGetal = (iso) => { const [j, mnd, d] = iso.split('-').map(Number); return Math.round((Date.UTC(j, mnd - 1, d) - Date.UTC(1899, 11, 30)) / 86400000); };

const KOP = ['Datum', 'Dagafschrift', 'Omschrijving', 'Ontvangen', 'Uitgegeven', 'Ontvangen', 'Uitgegeven', 'Btw-code', 'Af te dragen', 'Voorbelasting',
  '510 storting', '510 opname', '1300 Verkopen', '', '1400 Inkopen', '', '1500 ontvangen', '1500 betaald', '4000', '4100', '4200', '4300', '4400',
  '4500', '4600', '4700', '4800', 'Controle ontvangen', 'Controle uitgegeven', 'Controle totaal'];

/**
 * Bouwt de xlsx (Uint8Array) uit een model zoals fixtureModel(). Extra's voor aangepaste kopieën in tests:
 *   maand.zonderSomrij, maand.d1 (waarde voor D1; null = leeg), maand.c10 (null = formule zonder opgeslagen waarde),
 *   model.extraBladen: [{ naam }] (bijv. "OB Aangifte"), en elke rij mag andere waarden of tekst in een bedragkolom hebben.
 */
export function bouwXlsx(model) {
  const gedeeld = [];
  const index = new Map();
  const deel = (sleutel, xml) => { if (!index.has(sleutel)) { index.set(sleutel, gedeeld.length); gedeeld.push(xml); } return index.get(sleutel); };
  const tekstCel = (ref, v, stijl = 0) => {
    if (v && typeof v === 'object' && 'inline' in v) return `<c r="${ref}" t="inlineStr"${stijl ? ` s="${stijl}"` : ''}><is><t xml:space="preserve">${esc(v.inline)}</t></is></c>`;
    if (v && typeof v === 'object' && 'rijk' in v) {
      const xml = `<si>${v.rijk.map((t, i) => `<r>${i ? '<rPr><b/></rPr>' : ''}<t xml:space="preserve">${esc(t)}</t></r>`).join('')}</si>`;
      return `<c r="${ref}" t="s"><v>${deel('r:' + v.rijk.join('|'), xml)}</v></c>`;
    }
    return `<c r="${ref}" t="s"${stijl ? ` s="${stijl}"` : ''}><v>${deel('t:' + v, `<si><t xml:space="preserve">${esc(v)}</t></si>`)}</v></c>`;
  };
  const getalCel = (ref, n, stijl = 2) => `<c r="${ref}" s="${stijl}"><v>${n}</v></c>`;
  const formuleCel = (ref, f, waarde, stijl = 2) => `<c r="${ref}" s="${stijl}"><f>${esc(f)}</f>${waarde == null ? '' : `<v>${waarde}</v>`}</c>`;
  const cel = (ref, v) => {
    if (v == null) return '';
    if (typeof v === 'number') return getalCel(ref, v);
    if (typeof v === 'object' && 'datum' in v) return getalCel(ref, datumGetal(v.datum), 1);
    if (typeof v === 'object' && 'formule' in v) return formuleCel(ref, v.formule, v.waarde);
    return tekstCel(ref, v);
  };

  const bladen = model.maanden.map((mnd, i) => {
    const vorige = i ? model.maanden[i - 1] : null;
    const rij = (n, cellen, extra = '') => `<row r="${n}"${extra}>${cellen.filter(Boolean).join('')}</row>`;
    const rijen = [];
    const d1 = 'd1' in mnd ? mnd.d1 : i === 1 ? { formule: 'Januari!D1', waarde: model.jaar } : model.jaar;
    rijen.push(rij(1, [tekstCel('A1', 'Boekjaar'), cel('D1', d1)]));
    rijen.push(rij(3, [tekstCel('A3', `${mnd.naam} ${model.jaar}`)]));
    rijen.push(rij(6, [tekstCel('A6', 'Rekeningnummer'), i === 0 ? cel('E6', 'iban' in mnd ? mnd.iban : model.iban) : formuleCel('E6', 'Januari!E6', null, 0)]));
    const c8 = i === 0 ? ('c8' in mnd ? mnd.c8 : model.begin) : { formule: `${vorige.naam}!C10`, waarde: vorige.c10 };
    rijen.push(rij(8, [tekstCel('A8', 'Beginsaldo'), cel('C8', c8)]));
    const s = mnd.somrij;
    rijen.push(rij(10, [tekstCel('A10', 'Eindsaldo'), formuleCel('C10', `C8+D${s}+F${s}-E${s}-G${s}`, mnd.c10)]));
    rijen.push(rij(15, [tekstCel('D15', 'Bank'), tekstCel('F15', 'Kas'), tekstCel('I15', 'Btw'), tekstCel('K15', 'Rubrieken'), tekstCel('AB15', 'Controle')]));
    rijen.push(rij(16, KOP.map((t, k) => (t ? tekstCel(`${letters(k + 1)}16`, t) : ''))));
    const formules = (n) => [
      formuleCel(`I${n}`, `IF(H${n}=1,D${n}/121*21,0)`), formuleCel(`J${n}`, `IF(H${n}=2,E${n}/121*21,0)`),
      formuleCel(`AB${n}`, `(D${n}+F${n})-(K${n}+M${n}+Q${n})`), formuleCel(`AC${n}`, `(E${n}+G${n})-(L${n}+O${n}+R${n}+SUM(S${n}:AA${n}))`),
      formuleCel(`AD${n}`, `AB${n}+AC${n}`)];
    const eind = mnd.zonderSomrij ? s + 5 : s;
    for (let n = 17; n < eind; n++) {
      const inhoud = mnd.rijen[n];
      if (!inhoud && !(mnd.leeg || []).includes(n) && !mnd.zonderSomrij) continue;
      const cellen = Object.entries(inhoud || {}).map(([k, v]) => [kol(k), cel(`${k}${n}`, v)]);
      const alle = [...cellen, ...formules(n).map((x) => [kol(/^<c r="([A-Z]+)/.exec(x)[1]), x])].sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      rijen.push(rij(n, alle));
    }
    if (!mnd.zonderSomrij) {
      const som = [tekstCel(`A${s}`, { inline: 'Totaal' })];
      for (const k of ['D', 'E', 'F', 'G', 'I', 'J', 'K', 'L', 'M', 'O', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'AA', 'AB', 'AC', 'AD']) {
        som.push(formuleCel(`${k}${s}`, `SUM(${k}17:${k}${s - 1})`, null));
      }
      rijen.push(rij(s, som));
    }
    return { naam: mnd.naam, xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="A1:AD${s}"/><sheetData>${rijen.join('')}</sheetData></worksheet>` };
  });
  for (const extra of model.extraBladen || []) {
    bladen.push({ naam: extra.naam, xml: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData/></worksheet>' });
  }

  const NS = 'http://schemas.openxmlformats.org';
  const bestanden = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${bladen.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><workbookPr/><sheets>${bladen.map((b, i) => `<sheet name="${esc(b.naam)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr calcId="191029"/></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${NS}/package/2006/relationships">${bladen.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${bladen.length + 1}" Type="${NS}/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId${bladen.length + 2}" Type="${NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ...bladen.map((b, i) => [`xl/worksheets/sheet${i + 1}.xml`, b.xml]),
    ['xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="${NS}/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`],
  ];
  // sharedStrings pas na de bladen (die vullen de tabel)
  bestanden.push(['xl/sharedStrings.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<sst xmlns="${NS}/spreadsheetml/2006/main" count="${gedeeld.length}" uniqueCount="${gedeeld.length}">${gedeeld.join('')}</sst>`]);
  return maakZip(bestanden.map(([naam, inhoud]) => [naam, Buffer.from(inhoud, 'utf8')]));
}

// ---------- Zip (deflate, vaste tijd zodat het bestand steeds gelijk is) ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function maakZip(bestanden, { opgeslagen = [] } = {}) {
  const delen = [];
  const centraal = [];
  let o = 0;
  const TIJD = 0; const DATUM = (2024 - 1980) << 9 | 1 << 5 | 1; // 1 januari 2024, 00:00
  for (const [naam, data] of bestanden) {
    const n = Buffer.from(naam, 'utf8');
    const stored = opgeslagen.includes(naam);
    const inhoud = stored ? data : deflateRawSync(data);
    const crc = crc32(data);
    const lokaal = Buffer.alloc(30);
    lokaal.writeUInt32LE(0x04034b50, 0); lokaal.writeUInt16LE(20, 4); lokaal.writeUInt16LE(0x0800, 6); lokaal.writeUInt16LE(stored ? 0 : 8, 8);
    lokaal.writeUInt16LE(TIJD, 10); lokaal.writeUInt16LE(DATUM, 12); lokaal.writeUInt32LE(crc, 14);
    lokaal.writeUInt32LE(inhoud.length, 18); lokaal.writeUInt32LE(data.length, 22); lokaal.writeUInt16LE(n.length, 26); lokaal.writeUInt16LE(0, 28);
    delen.push(lokaal, n, inhoud);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(stored ? 0 : 8, 10);
    c.writeUInt16LE(TIJD, 12); c.writeUInt16LE(DATUM, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(inhoud.length, 20); c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(n.length, 28); c.writeUInt32LE(o, 42);
    centraal.push(c, n);
    o += 30 + n.length + inhoud.length;
  }
  const cd = Buffer.concat(centraal);
  const eind = Buffer.alloc(22);
  eind.writeUInt32LE(0x06054b50, 0); eind.writeUInt16LE(bestanden.length, 8); eind.writeUInt16LE(bestanden.length, 10);
  eind.writeUInt32LE(cd.length, 12); eind.writeUInt32LE(o, 16);
  return new Uint8Array(Buffer.concat([...delen, cd, eind]));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(new URL('.', FIXTURE_PAD), { recursive: true });
  writeFileSync(FIXTURE_PAD, bouwXlsx(fixtureModel()));
  console.log(`geschreven: ${fileURLToPath(FIXTURE_PAD)}`);
}
