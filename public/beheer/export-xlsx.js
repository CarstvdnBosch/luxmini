// LUX mini — beheer: de administratie als Excel voor de accountant (brief 2026-11-07-beheer-administratie, S6, #49).
// Bouwt de werkmap zelf op (xlsx = zip met XML; geen sjabloon en geen bibliotheek, R2 en R18) volgens "Ontwerprichting S6 ·
// herzien naar de echte Excel": tabbladen Jan … Dec, OB Aangifte en Q1–Q4 Belastingdienst (een kwartaalexport alleen zijn eigen
// Q-tab), dezelfde vaste cellen als de import leest (D1, E6, C8, C10), rij 14–16 letterlijk, de boekingen vanaf rij 17 en direct
// daaronder de somrij met =SUM( in D–AD (niet in H, N, P).
//
// Bij elke formule staat ook de opgeslagen waarde (besluit hoofdsessie 30 dec., 1), in hele centen zoals de app ze toont; met
// fullCalcOnLoad rekent Excel of LibreOffice alles bij het openen opnieuw. Die waarden komen uit dezelfde rekenmodules als de
// app, geen tweede rekenwijze: de btw (I, J, OB Aangifte, Q-tabs) uit btw-basis.js (S4) en het banksaldo (C8, C10, E8, E10)
// uit saldi-basis.js (rekeningSaldi met 'bank'), zoals de import het eindsaldo vergelijkt (besluit 2: C10 is het banksaldo, zoals
// de Excel en zoals het banksaldo in Overzicht sinds S3b). Het kassaldo staat niet in het bestand (brief 2026-12-30-beheer-bank-kas).
// RUBRIEK hieronder klopt precies met KANTEN (rubriek-kanten.js; tests/beheer-kanten.test.js).
// Zo is een export direct weer te importeren (round-trip met S5).
//
// Draait in de browser (de Worker levert alleen de boekingen als JSON, zie src/beheer/export-api.js; meting CPU in het Verloop)
// en in de tests. Tekst wordt altijd als inline tekst geschreven, nooit als formule (criterium 5), en XML-tekens worden
// geëscaped. Er wordt niets verstuurd, bewaard of gelogd.
import { btwRegel, btwOverzicht, naarCent } from './btw-basis.js';
import { rekeningSaldi, maandVan, teltMee } from './saldi-basis.js';
import { toonIban, laatsteDag, maandNaam } from './reken.js';

export const TABNAMEN = ['Jan', 'Feb', 'Mrt', 'Apr', 'Mei', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dec'];
export const OB = 'OB Aangifte';
export const qTab = (n) => `Q${n} Belastingdienst`;
export const EERSTE_RIJ = 17;
const RANG = ['1e', '2e', '3e', '4e'];

/** Bestandsnaam (criterium 1): administratie_LUX-Mini_2026.xlsx of administratie_LUX-Mini_2026_Q2.xlsx. */
export const bestandsnaam = (jaar, kwartaal = 0) => `administratie_LUX-Mini_${jaar}${kwartaal ? `_Q${kwartaal}` : ''}.xlsx`;

// ---------- Kolommen (V12, V15 bevestigd 30 dec.) ----------
const K = (letters) => letters.split('').reduce((k, ch) => k * 26 + (ch.charCodeAt(0) - 64), 0);
export const letters = (k) => { let s = ''; for (let n = k; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const BEDRAG = { 'bank:ontvangen': 'D', 'bank:uitgegeven': 'E', 'kas:ontvangen': 'F', 'kas:uitgegeven': 'G' };
/** Rubriekkolom per code en kant (ontvangen/uitgegeven), zoals de import ze leest (import-lezen.js). */
export const RUBRIEK = {
  '510:ontvangen': 'K', '510:uitgegeven': 'L', '1300:ontvangen': 'M', '1400:uitgegeven': 'O',
  '1500:ontvangen': 'Q', '1500:uitgegeven': 'R',
  '4000:uitgegeven': 'S', '4100:uitgegeven': 'T', '4200:uitgegeven': 'U', '4300:uitgegeven': 'V', '4400:uitgegeven': 'W',
  '4500:uitgegeven': 'X', '4600:uitgegeven': 'Y', '4700:uitgegeven': 'Z', '4800:uitgegeven': 'AA',
};
// kolommen met een bedrag per rij (invoer of formule) en de somrij: D t/m AD zonder H, N en P
const SOMKOLOMMEN = ['D', 'E', 'F', 'G', 'I', 'J', 'K', 'L', 'M', 'O', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'AA', 'AB', 'AC', 'AD'];
const INVOER = ['D', 'E', 'F', 'G', 'K', 'L', 'M', 'O', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'AA'];
const AD = K('AD');

// Rij 14 (groepen), 15 (codes) en 16 (namen), letterlijk zoals de echte Excel; H, N en P hebben geen kop
export const RIJ14 = { D: 'Bank', F: 'Kas', I: 1, J: 2, K: 'Prive', M: 'Verkopen', O: 'Inkopen', Q: 'Omzetbelasting', S: 'Kosten' };
export const RIJ15 = { D: 1100, F: 1000, I: 'Af te dragen', J: 'Voorbelasting', K: 510, M: 1300, O: 1400, Q: 1500,
  S: 4000, T: 4100, U: 4200, V: 4300, W: 4400, X: 4500, Y: 4600, Z: 4700, AA: 4800 };
export const RIJ16 = { A: 'datum', B: 'dagafschr.', C: 'omschrijving', D: 'ontvangsten', E: 'uitgaven', F: 'ontvangsten', G: 'uitgaven',
  K: 'storting', L: 'opname', M: 'ontvangsten', O: 'uitgaven', Q: 'ontvangen', R: 'betaald', S: 'verzekering', T: 'porto',
  U: 'bedrijfsben.', V: 'rente/bank', W: 'km vergoed', X: 'kantoorkstn', Y: 'communicatie', Z: 'representatiekstn', AA: 'overige kstn',
  AB: 'Controle=0', AC: 'Controle=0', AD: 'Controle=0' };
const LEGENDA = [['1= af te dragen 21%', 'Verkopen'], ['2= voorbelasting 21%', 'Inkopen en kosten'],
  ['0= tarief 0%', 'Belasting, onderwijs, verzekeringen, postdiensten, kinderopvang, kansspelen']];

// Breedtes in tekens (Ontwerprichting S6 punt 5 en 6)
const BREEDTE_MAAND = { A: 9, B: 11, C: 40, D: 13, E: 13, F: 13, G: 13, H: 5, I: 13, J: 13, K: 13, L: 13, M: 13, N: 2, O: 13, P: 2,
  Q: 13, R: 13, S: 13, T: 13, U: 13, V: 13, W: 13, X: 13, Y: 13, Z: 18, AA: 13, AB: 13, AC: 13, AD: 13 };
const BREEDTE_OB = { A: 2, B: 2, C: 2, D: 2, E: 2, F: 2, G: 11, H: 13, I: 13, J: 2, K: 13, L: 2, M: 13, N: 2, O: 2, P: 2, Q: 13, R: 2,
  S: 13, T: 2, U: 13, V: 2, W: 13 };
const BREEDTE_Q = { A: 2, B: 46, C: 2, D: 14, E: 14 };

// ---------- Opmaak (styles.xml; Ontwerprichting S6 punt 5) ----------
// Volgorde van cellXfs = het nummer in s="…"
export const STIJL = { gewoon: 0, titel: 1, geheel: 2, euro: 3, euroVet: 4, datum: 5, kop: 6, kopGetal: 7, kopOnder: 8, somEuro: 9, somLeeg: 10 };
export const FORMAAT_EURO = '"€" #,##0.00';
export const FORMAAT_DATUM = 'd/mm/yy';
const NS = 'http://schemas.openxmlformats.org';
const kop = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

function stylesXml() {
  const x = (numFmtId, fontId, fillId, borderId) => `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0"`
    + `${numFmtId ? ' applyNumberFormat="1"' : ''}${fontId ? ' applyFont="1"' : ''}${fillId ? ' applyFill="1"' : ''}${borderId ? ' applyBorder="1"' : ''}/>`;
  const xfs = [
    x(0, 0, 0, 0), // gewoon
    x(0, 2, 0, 0), // titel: vet 14 pt
    x(1, 0, 0, 0), // geheel getal "0": D1, H
    x(164, 0, 0, 0), // euro
    x(164, 1, 0, 0), // euro vet: C10, E8, E10
    x(165, 0, 0, 0), // datum d/mm/yy
    x(0, 1, 2, 0), // kop: vet op grijsblauw
    x(1, 1, 2, 0), // kop met een getal (codes): vet op grijsblauw, "0"
    x(0, 1, 2, 1), // rij 16: vet op grijsblauw met dunne onderrand
    x(164, 1, 0, 2), // somrij: euro vet met dunne bovenrand
    x(0, 1, 0, 2), // somrij zonder bedrag (en Q-tab rij 10): vet met dunne bovenrand
  ];
  return `${kop}<styleSheet xmlns="${NS}/spreadsheetml/2006/main">`
    + `<numFmts count="2"><numFmt numFmtId="164" formatCode="${esc(FORMAAT_EURO)}"/><numFmt numFmtId="165" formatCode="${esc(FORMAAT_DATUM)}"/></numFmts>`
    + '<fonts count="3"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="14"/><name val="Calibri"/><family val="2"/></font></fonts>'
    + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE0E6E7"/><bgColor indexed="64"/></patternFill></fill></fills>'
    + '<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border>'
    + '<border><left/><right/><top/><bottom style="thin"><color auto="1"/></bottom><diagonal/></border>'
    + '<border><left/><right/><top style="thin"><color auto="1"/></top><bottom/><diagonal/></border></borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + `<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>`
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
}

// ---------- XML ----------
// Tekens die in XML 1.0 niet mogen (stuurtekens, losse surrogaten, U+FFFE/FFFF) vallen weg; & < > " worden geëscaped.
const ONGELDIG = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
export const esc = (t) => String(t).replace(ONGELDIG, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Een bedrag in centen als getal voor de cel (2 decimalen, geen −0). */
const getal = (cent) => { const c = Math.trunc(Number(cent) || 0); return c === 0 ? '0' : String(c / 100); };
const sAttr = (s) => (s ? ` s="${s}"` : '');

/** Eén werkblad: cellen per rij, in volgorde geschreven. */
class Blad {
  constructor() { this.rijen = new Map(); }
  zet(ref, xml) {
    const m = /^([A-Z]+)([0-9]+)$/.exec(ref);
    const r = Number(m[2]);
    if (!this.rijen.has(r)) this.rijen.set(r, []);
    this.rijen.get(r).push([K(m[1]), xml]);
  }
  tekst(ref, t, s = 0) {
    const w = esc(t);
    const behoud = /^\s|\s$/.test(w) ? ' xml:space="preserve"' : '';
    this.zet(ref, `<c r="${ref}"${sAttr(s)} t="inlineStr"><is><t${behoud}>${w}</t></is></c>`);
  }
  getal(ref, n, s = 0) { this.zet(ref, `<c r="${ref}"${sAttr(s)}><v>${n}</v></c>`); }
  bedrag(ref, cent, s = STIJL.euro) { this.getal(ref, getal(cent), s); }
  formule(ref, f, cent, s = STIJL.euro) { this.zet(ref, `<c r="${ref}"${sAttr(s)}><f>${esc(f)}</f><v>${getal(cent)}</v></c>`); }
  formuleGetal(ref, f, n, s) { this.zet(ref, `<c r="${ref}"${sAttr(s)}><f>${esc(f)}</f><v>${n}</v></c>`); }
  formuleTekst(ref, f, t, s = 0) { this.zet(ref, `<c r="${ref}"${sAttr(s)} t="str"><f>${esc(f)}</f><v>${esc(t)}</v></c>`); }
  leeg(ref, s) { this.zet(ref, `<c r="${ref}"${sAttr(s)}/>`); }
  waarde(ref, v, s) { if (typeof v === 'number') this.getal(ref, v, s); else this.tekst(ref, v, s); }

  xml({ breedtes, vastzetten = false, actief = false, laatsteRij, laatsteKolom }) {
    const nummers = [...this.rijen.keys()].sort((a, b) => a - b);
    const data = nummers.map((r) => `<row r="${r}">${this.rijen.get(r).sort((a, b) => a[0] - b[0]).map((c) => c[1]).join('')}</row>`).join('');
    const sel = actief ? ' tabSelected="1"' : '';
    const view = vastzetten
      // rij 1–16 en kolom A–C vast, linksboven D17, cursor op A17 (in het deel links onder)
      ? `<sheetView${sel} workbookViewId="0"><pane xSplit="3" ySplit="16" topLeftCell="D17" activePane="bottomLeft" state="frozen"/>`
        + '<selection pane="topRight"/><selection pane="bottomLeft" activeCell="A17" sqref="A17"/><selection pane="bottomRight"/></sheetView>'
      : `<sheetView${sel} workbookViewId="0"/>`;
    const cols = Object.entries(breedtes).map(([l, b]) => `<col min="${K(l)}" max="${K(l)}" width="${b}" customWidth="1"/>`).join('');
    return `${kop}<worksheet xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships">`
      + `<dimension ref="A1:${letters(laatsteKolom)}${laatsteRij}"/><sheetViews>${view}</sheetViews><sheetFormatPr defaultRowHeight="15"/>`
      + `<cols>${cols}</cols><sheetData>${data}</sheetData>`
      + '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>';
  }
}

// ---------- Gegevens per maand ----------
const geheel = (v) => Math.trunc(Number(v) || 0);
/** Excel-datumgetal (1900-systeem) van "jjjj-mm-dd". */
export const datumGetal = (iso) => { const [j, m, d] = String(iso).slice(0, 10).split('-').map(Number); return Math.round((Date.UTC(j, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000); };
const twee = (n) => String(n).padStart(2, '0');

/**
 * Eén boeking als rij: { datum, b, omschrijving, kolommen: { D: cent, …, M: cent, … }, btw_code, i_121, j_121, ab, ac, ad }.
 * De rubriek staat in de kolom van zijn code aan de kant van de boeking (ontvangen of uitgegeven). Een rubriek aan de andere
 * kant (bijv. een uitgave op Verkopen) heeft in de Excel geen kolom: dan blijft hij leeg en tonen AB–AD het verschil, zoals de
 * controlekolommen van de Excel dat doen (de import meldt het dan ook; de btw van de app telt hem evenmin mee, btw-basis.js).
 */
function rijVan(b) {
  const kolommen = {};
  const bedrag = geheel(b.bedrag_cent);
  const bk = BEDRAG[`${b.rekening}:${b.richting}`];
  if (bk) kolommen[bk] = bedrag;
  for (const d of b.verdeling || []) {
    const kol = RUBRIEK[`${geheel(d && d.rubriekcode)}:${b.richting}`];
    if (kol) kolommen[kol] = (kolommen[kol] || 0) + geheel(d.bedrag_cent);
  }
  const v = (l) => kolommen[l] || 0;
  const ab = (v('D') + v('F')) - (v('K') + v('M') + v('Q'));
  const ac = (v('E') + v('G')) - (v('L') + v('O') + v('R') + ['S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'AA'].reduce((s, l) => s + v(l), 0));
  const { i_121, j_121 } = btwRegel(b);
  return { b, kolommen, i_121, j_121, ab, ac, ad: ab + ac };
}

const volgorde = (a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : geheel(a.id) - geheel(b.id));

/**
 * Alle bestanden van de werkmap. gegevens: { jaar, iban, beginsaldo_cent, boekingen }, kwartaal: 0 (heel jaar) of 1–4.
 * Geeft { bestanden: [[pad, xml]], tabbladen, actief, aantal }.
 */
export function werkmapBestanden({ jaar, iban = '', beginsaldo_cent = 0, boekingen = [] }, { kwartaal = 0, gemaakt = new Date() } = {}) {
  jaar = geheel(jaar);
  const kw = [1, 2, 3, 4].includes(Number(kwartaal)) ? Number(kwartaal) : 0;
  const inPeriode = (m) => !kw || (m >= 3 * kw - 2 && m <= 3 * kw);
  // alleen boekingen met een leesbare datum tellen mee (hetzelfde filter als de saldi en de btw)
  const alle = boekingen.filter(teltMee).slice().sort(volgorde);
  const gekozen = alle.filter((b) => inPeriode(maandVan(b)));
  // Banksaldo per maand (C8/C10/E8/E10 tellen alleen de bank, zoals de Excel en de import): uit alle boekingen van het jaar,
  // zodat de eerste maand van een kwartaal het echte banksaldo op de 1e heeft (Ontwerprichting punt 4, kwartaalexport)
  const bankAlle = rekeningSaldi(beginsaldo_cent, alle, 'bank');
  const bankGekozen = rekeningSaldi(kw ? bankAlle[3 * kw - 3].begin_cent : beginsaldo_cent, gekozen, 'bank');
  const btw = btwOverzicht(gekozen);
  const ibanTekst = toonIban(iban);

  const bladen = [];
  const somrijen = [];
  for (let m = 1; m <= 12; m++) {
    const tab = TABNAMEN[m - 1];
    const blad = new Blad();
    const rijen = gekozen.filter((b) => maandVan(b) === m).map(rijVan);
    const som = EERSTE_RIJ + Math.max(1, rijen.length); // lege maand: één lege rij 17 en de somrij op 18
    somrijen.push(som);
    // In een kwartaalexport begint de eerste maand van het kwartaal met het banksaldo op de 1e; de maanden ervoor lopen vanaf
    // het beginsaldo van het jaar door (zonder boekingen), de maanden erna vanaf het kwartaal.
    const saldo = kw && m < 3 * kw - 2 ? { begin_cent: beginsaldo_cent, bij_cent: 0, af_cent: 0, eind_cent: beginsaldo_cent } : bankGekozen[m - 1];

    // Kop (rij 1–10)
    blad.tekst('C1', 'Lux mini', STIJL.titel);
    if (m === 1) blad.getal('D1', jaar, STIJL.geheel); else blad.formuleGetal('D1', 'Jan!$D$1', jaar, STIJL.geheel);
    if (!inPeriode(m)) blad.tekst('C3', `Niet in deze export (alleen het ${RANG[kw - 1]} kwartaal).`);
    blad.tekst('E3', 'Periode');
    const ld = laatsteDag(jaar, m);
    blad.formuleTekst('E4', `"01-${twee(m)}-"&D1&" t/m ${twee(ld)}-${twee(m)}-"&D1`, `01-${twee(m)}-${jaar} t/m ${twee(ld)}-${twee(m)}-${jaar}`);
    blad.tekst('E5', 'Rekeningnummer');
    blad.tekst('E6', ibanTekst);
    blad.tekst('C7', 'Beginsaldo');
    blad.tekst('E7', 'Totaal bij (EUR)');
    if (m === 1 || (kw && m === 3 * kw - 2)) blad.bedrag('C8', saldo.begin_cent);
    else blad.formule('C8', `${TABNAMEN[m - 2]}!C10`, saldo.begin_cent);
    blad.formule('E8', `D${som}`, saldo.bij_cent, STIJL.euroVet);
    blad.tekst('C9', 'Eindsaldo');
    blad.tekst('E9', 'Totaal af (EUR)');
    blad.formule('C10', 'C8+E8-E10', saldo.eind_cent, STIJL.euroVet);
    blad.formule('E10', `E${som}`, saldo.af_cent, STIJL.euroVet);
    LEGENDA.forEach(([i, k], n) => { blad.tekst(`I${8 + n}`, i); blad.tekst(`K${8 + n}`, k); });

    // Rij 14–16 (A–AD vet op grijsblauw, onder rij 16 een dunne lijn)
    for (let k = 1; k <= AD; k++) {
      const l = letters(k);
      for (const [r, inhoud, stijlTekst, stijlGetal] of [[14, RIJ14, STIJL.kop, STIJL.kopGetal], [15, RIJ15, STIJL.kop, STIJL.kopGetal], [16, RIJ16, STIJL.kopOnder, STIJL.kopOnder]]) {
        const v = inhoud[l];
        if (v === undefined) blad.leeg(`${l}${r}`, stijlTekst);
        else blad.waarde(`${l}${r}`, v, typeof v === 'number' ? stijlGetal : stijlTekst);
      }
    }

    // Boekingen vanaf rij 17, op datum; de formules verwijzen naar de eigen rij
    rijen.forEach((x, i) => {
      const r = EERSTE_RIJ + i;
      const b = x.b;
      blad.getal(`A${r}`, datumGetal(b.datum), STIJL.datum);
      const nr = String(b.dagafschrift_nr ?? '').trim();
      if (nr) { if (/^(0|[1-9][0-9]{0,14})$/.test(nr)) blad.getal(`B${r}`, nr); else blad.tekst(`B${r}`, nr); }
      blad.tekst(`C${r}`, String(b.omschrijving ?? ''));
      for (const l of INVOER) if (x.kolommen[l] !== undefined) blad.bedrag(`${l}${r}`, x.kolommen[l]);
      blad.getal(`H${r}`, geheel(b.btw_code), STIJL.geheel);
      blad.formule(`I${r}`, `IF(H${r}=1,D${r}/121*21,0)`, naarCent(x.i_121));
      blad.formule(`J${r}`, `IF(H${r}=2,E${r}/121*21,0)`, naarCent(x.j_121));
      blad.formule(`AB${r}`, `(D${r}+F${r})-(K${r}+M${r}+Q${r})`, x.ab);
      blad.formule(`AC${r}`, `(E${r}+G${r})-(L${r}+O${r}+R${r}+SUM(S${r}:AA${r}))`, x.ac);
      blad.formule(`AD${r}`, `AB${r}+AC${r}`, x.ad);
    });

    // Somrij direct onder de laatste boeking: =SUM( in D t/m AD, niet in H, N en P; vet met een dunne lijn erboven.
    // I, J en M uit de btw-module (gelijk aan de som van de kolom), de rest is de som van de kolom.
    const bm = btw.maanden[m - 1];
    const somVan = (l) => {
      if (l === 'I') return bm.af_te_dragen_cent;
      if (l === 'J') return bm.voorbelasting_cent;
      if (l === 'M') return bm.verkopen_cent;
      if (l === 'AB' || l === 'AC' || l === 'AD') return rijen.reduce((s, x) => s + x[l.toLowerCase()], 0);
      return rijen.reduce((s, x) => s + (x.kolommen[l] || 0), 0);
    };
    const laatste = som - 1;
    for (let k = 1; k <= AD; k++) {
      const l = letters(k);
      if (SOMKOLOMMEN.includes(l)) blad.formule(`${l}${som}`, `SUM(${l}${EERSTE_RIJ}:${l}${laatste})`, somVan(l), STIJL.somEuro);
      else blad.leeg(`${l}${som}`, STIJL.somLeeg);
    }
    bladen.push({ naam: tab, blad, opties: { breedtes: BREEDTE_MAAND, vastzetten: true, laatsteRij: som, laatsteKolom: AD } });
  }

  // OB Aangifte (punt 6): per maand rij 4–15, per kwartaal W4–W7; het oude blok links (C3–F27) komt niet mee
  const ob = new Blad();
  ob.tekst('H1', `OB Aangifte ${jaar}`, STIJL.titel);
  const OB_KOP = { G: 'Maand', H: 'Verkopen', I: 'Omzet', K: 'Btw 21%', M: 'Af te dragen', Q: 'Voorbelasting', S: 'Saldo', U: 'Kwartaal', W: 'Te betalen' };
  for (let k = K('G'); k <= K('W'); k++) { const l = letters(k); if (OB_KOP[l]) ob.tekst(`${l}3`, OB_KOP[l], STIJL.kop); else ob.leeg(`${l}3`, STIJL.kop); }
  for (let m = 1; m <= 12; m++) {
    const r = 3 + m;
    const tab = TABNAMEN[m - 1];
    const som = somrijen[m - 1];
    const w = btw.maanden[m - 1];
    ob.tekst(`G${r}`, maandNaam(m, true));
    ob.formule(`H${r}`, `${tab}!M${som}`, w.verkopen_cent);
    ob.formule(`I${r}`, `H${r}/1.21`, w.omzet_cent);
    ob.formule(`K${r}`, `I${r}*0.21`, w.btw_cent);
    ob.formule(`M${r}`, `${tab}!I${som}`, w.af_te_dragen_cent);
    ob.formule(`Q${r}`, `${tab}!J${som}`, w.voorbelasting_cent);
    ob.formule(`S${r}`, `K${r}-Q${r}`, w.saldo_cent);
  }
  for (let n = 1; n <= 4; n++) {
    const r = 3 + n;
    const van = 4 + 3 * (n - 1);
    ob.tekst(`U${r}`, `${RANG[n - 1]} kwartaal`);
    ob.formule(`W${r}`, `SUM(S${van}:S${van + 2})`, btw.kwartalen[n - 1].saldo_cent);
  }
  ob.tekst('H17', 'Facturen tellen hier niet mee.');
  bladen.push({ naam: OB, blad: ob, opties: { breedtes: BREEDTE_OB, laatsteRij: 17, laatsteKolom: K('W') } });

  // Q1–Q4 Belastingdienst (eenvoudig, besluit Carst 30 dec., 3): een kwartaalexport alleen zijn eigen Q-tab
  for (const n of kw ? [kw] : [1, 2, 3, 4]) {
    const q = new Blad();
    const w = btw.kwartalen[n - 1];
    const r = 4 + 3 * (n - 1);
    const bereik = (l) => `SUM('${OB}'!${l}${r}:${l}${r + 2})`;
    q.tekst('B2', `Omzetbelasting ${RANG[n - 1]} kwartaal ${jaar}`, STIJL.titel);
    q.tekst('B3', `1 ${maandNaam(3 * n - 2)} t/m ${laatsteDag(jaar, 3 * n)} ${maandNaam(3 * n)} ${jaar}`);
    q.leeg('B5', STIJL.kop); q.leeg('C5', STIJL.kop); q.tekst('D5', 'Omzet', STIJL.kop); q.tekst('E5', 'Omzetbelasting', STIJL.kop);
    q.tekst('B6', '1a Leveringen/diensten belast met hoog tarief');
    q.formule('D6', bereik('I'), w.omzet_cent);
    q.formule('E6', bereik('K'), w.btw_cent);
    q.tekst('B8', '5b Voorbelasting');
    q.formule('E8', bereik('Q'), w.voorbelasting_cent);
    // ROUND op hele centen: een saldo van precies € 0,00 mag door afrondingsruis van de deling niet "te betalen" heten
    const zin = w.saldo_121 > 0 ? 'Totaal te betalen' : w.saldo_121 < 0 ? 'Totaal terug te vragen' : 'Niets te betalen of terug te vragen';
    q.formuleTekst('B10', 'IF(ROUND(E6-E8,2)>0,"Totaal te betalen",IF(ROUND(E6-E8,2)<0,"Totaal terug te vragen","Niets te betalen of terug te vragen"))', w.saldo_cent ? zin : 'Niets te betalen of terug te vragen', STIJL.somLeeg);
    q.leeg('C10', STIJL.somLeeg); q.leeg('D10', STIJL.somLeeg);
    q.formule('E10', 'ABS(E6-E8)', Math.abs(w.saldo_cent), STIJL.somEuro);
    q.tekst('B12', 'Berekend uit tab OB Aangifte. Facturen tellen hier niet mee.');
    bladen.push({ naam: qTab(n), blad: q, opties: { breedtes: BREEDTE_Q, laatsteRij: 12, laatsteKolom: K('E') } });
  }

  // Jaarexport opent op Jan, kwartaalexport op zijn Q-tab
  const actief = kw ? bladen.length - 1 : 0;
  const werkbladen = bladen.map((x, i) => [`xl/worksheets/sheet${i + 1}.xml`, x.blad.xml({ ...x.opties, actief: i === actief })]);
  const tijd = new Date(gemaakt.getTime() - (gemaakt.getTime() % 1000)).toISOString().replace('.000Z', 'Z');

  const bestanden = [
    ['[Content_Types].xml', `${kop}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + bladen.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
      + '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>'],
    ['_rels/.rels', `${kop}<Relationships xmlns="${NS}/package/2006/relationships">`
      + `<Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>`
      + `<Relationship Id="rId2" Type="${NS}/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>`
      + `<Relationship Id="rId3" Type="${NS}/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`],
    // Documenteigenschappen zonder naam of e-mail van wie exporteert (O55)
    ['docProps/core.xml', `${kop}<cp:coreProperties xmlns:cp="${NS}/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">`
      + `<dc:title>Administratie LUX mini ${jaar}${kw ? ` · ${RANG[kw - 1]} kwartaal` : ''}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${tijd}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${tijd}</dcterms:modified></cp:coreProperties>`],
    ['docProps/app.xml', `${kop}<Properties xmlns="${NS}/officeDocument/2006/extended-properties"><Application>LUX mini beheer</Application></Properties>`],
    ['xl/workbook.xml', `${kop}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><workbookPr/>`
      + `<bookViews><workbookView activeTab="${actief}"/></bookViews><sheets>`
      + bladen.map((x, i) => `<sheet name="${esc(x.naam)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')
      + '</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>'],
    ['xl/_rels/workbook.xml.rels', `${kop}<Relationships xmlns="${NS}/package/2006/relationships">`
      + bladen.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
      + `<Relationship Id="rId${bladen.length + 1}" Type="${NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', stylesXml()],
    ...werkbladen,
  ];
  return { bestanden, tabbladen: bladen.map((x) => x.naam), actief, aantal: gekozen.length, kwartaal: kw };
}

// ---------- Zip (deflate met CompressionStream, anders opgeslagen; CRC32) ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

async function deflate(data) {
  if (typeof CompressionStream !== 'function') return null;
  let stroom;
  try { stroom = new CompressionStream('deflate-raw'); } catch { return null; }
  const schrijver = stroom.writable.getWriter();
  schrijver.write(data).then(() => schrijver.close()).catch(() => {});
  const delen = [];
  let lengte = 0;
  const lezer = stroom.readable.getReader();
  for (;;) {
    const { done, value } = await lezer.read();
    if (done) break;
    delen.push(value);
    lengte += value.length;
  }
  const uit = new Uint8Array(lengte);
  let p = 0;
  for (const d of delen) { uit.set(d, p); p += d.length; }
  return uit;
}

/** DOS-tijd en -datum (lokale tijd zoals zip-programma's die tonen). */
function dosTijd(d) {
  const jaar = Math.max(1980, d.getFullYear());
  return { tijd: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), datum: ((jaar - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}

/** Zip van [[naam, tekst of bytes]]. comprimeren: false = alles opgeslagen (methode 0). */
export async function maakZip(bestanden, { gemaakt = new Date(), comprimeren = true } = {}) {
  const enc = new TextEncoder();
  const { tijd, datum } = dosTijd(gemaakt);
  const lokaal = [];
  const centraal = [];
  let o = 0;
  for (const [naam, inhoud] of bestanden) {
    const n = enc.encode(naam);
    const data = typeof inhoud === 'string' ? enc.encode(inhoud) : inhoud;
    const ingepakt = comprimeren ? await deflate(data) : null;
    const methode = ingepakt && ingepakt.length < data.length ? 8 : 0;
    const body = methode ? ingepakt : data;
    const crc = crc32(data);
    const kopL = new DataView(new ArrayBuffer(30));
    kopL.setUint32(0, 0x04034b50, true); kopL.setUint16(4, 20, true); kopL.setUint16(6, 0x0800, true); kopL.setUint16(8, methode, true);
    kopL.setUint16(10, tijd, true); kopL.setUint16(12, datum, true); kopL.setUint32(14, crc, true);
    kopL.setUint32(18, body.length, true); kopL.setUint32(22, data.length, true); kopL.setUint16(26, n.length, true); kopL.setUint16(28, 0, true);
    lokaal.push(new Uint8Array(kopL.buffer), n, body);
    const kopC = new DataView(new ArrayBuffer(46));
    kopC.setUint32(0, 0x02014b50, true); kopC.setUint16(4, 20, true); kopC.setUint16(6, 20, true); kopC.setUint16(8, 0x0800, true);
    kopC.setUint16(10, methode, true); kopC.setUint16(12, tijd, true); kopC.setUint16(14, datum, true); kopC.setUint32(16, crc, true);
    kopC.setUint32(20, body.length, true); kopC.setUint32(24, data.length, true); kopC.setUint16(28, n.length, true); kopC.setUint32(42, o, true);
    centraal.push(new Uint8Array(kopC.buffer), n);
    o += 30 + n.length + body.length;
  }
  const cdLengte = centraal.reduce((s, x) => s + x.length, 0);
  const eind = new DataView(new ArrayBuffer(22));
  eind.setUint32(0, 0x06054b50, true); eind.setUint16(8, bestanden.length, true); eind.setUint16(10, bestanden.length, true);
  eind.setUint32(12, cdLengte, true); eind.setUint32(16, o, true);
  const delen = [...lokaal, ...centraal, new Uint8Array(eind.buffer)];
  const uit = new Uint8Array(delen.reduce((s, x) => s + x.length, 0));
  let p = 0;
  for (const d of delen) { uit.set(d, p); p += d.length; }
  return uit;
}

/** De xlsx als bytes. Geeft { bytes, naam, aantal, tabbladen }. */
export async function maakXlsx(gegevens, { kwartaal = 0, gemaakt = new Date(), comprimeren = true } = {}) {
  const w = werkmapBestanden(gegevens, { kwartaal, gemaakt });
  const bytes = await maakZip(w.bestanden, { gemaakt, comprimeren });
  return { bytes, naam: bestandsnaam(gegevens.jaar, w.kwartaal), aantal: w.aantal, tabbladen: w.tabbladen };
}
