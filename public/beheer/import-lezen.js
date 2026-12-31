// LUX mini — beheer: boekjaar importeren uit de Excel, lezen en controleren (brief 2026-11-07-beheer-administratie, S5, #48).
// Draait in de browser (ronde 2: met de echte Excel kost lezen 50–100 ms CPU, te veel voor de Worker); de tests gebruiken
// dezelfde module. Het bestand verlaat de browser niet: alleen de gelezen boekingen gaan als JSON naar de Worker, die ze
// opnieuw controleert (src/beheer/import-api.js).
// Indeling van de echte Excel (V15, bevestigd 30 dec.): tabbladen Jan … Dec (OB Aangifte en Q1–Q4 Belastingdienst worden
// overgeslagen); D1 jaar (Feb–Dec een formule met opgeslagen waarde), E6 rekeningnummer, C8 beginsaldo (januari),
// C10 eindsaldo = C8 + E8 − E10 (alleen de bank, D/E); rij 14 groepen, rij 15 codes, rij 16 namen; boekingen vanaf rij 17
// tot de somrij (de eerste rij met =SUM( in D); A datum, B dagafschrift-nr, C omschrijving, D/E bank, F/G kas, H btw-code;
// K/L 510, M 1300, O 1400, Q/R 1500, S–AA 4000–4800. De formules in I, J en AB–AD worden niet gebruikt, behalve de opgeslagen
// waarden van I en J in de somrij voor de btw-controle (punt 5, ter info).
// Meldingen noemen tabblad, cel, kolom en rij, nooit een bedrag of omschrijving.
import { leesWerkmap, kolomNaam, ZipFout } from './xlsx.js';
import { rekeningSaldi, verdelingKlopt, MAANDNAMEN } from './saldi-basis.js';

// Zelfde grenzen als de Worker (src/beheer/boekingen.js en boekjaar.js; tests/beheer-import.test.js toetst dat ze gelijk zijn)
export const MAX_BEDRAG = 100000000;
export const MAX_OMSCHRIJVING = 200;
export const MAX_DAGAFSCHRIFT = 20;
export const JAAR_MIN = 2000;
export const JAAR_MAX = 2100;
export const MAX_BESTAND = 5 * 1024 * 1024; // 5 MB (criterium 6)
export const MAX_BOEKINGEN = 5000;
const EERSTE_RIJ = 17;
const MAX_MELDINGEN = 60;

export const MELDING_BESTAND = {
  geen: 'Kies eerst je Excel-bestand.',
  geenXlsx: 'Dit is geen Excel-bestand (.xlsx). Een ouder .xls-bestand sla je eerst in Excel op als .xlsx.',
  teGroot: 'Dit bestand is groter dan 5 MB. Kies de Excel van één boekjaar.',
  mislukt: 'Het bestand kon niet worden gelezen. Er is niets opgeslagen; probeer het opnieuw.',
};

/** Rekeningnummer zonder spaties, punten en streepjes, in hoofdletters (zoals schoonIban in src/beheer/factuur.js). */
export const schoonIban = (v) => String(v || '').trim().replace(/[\s.-]+/g, '').toUpperCase();

// ---------- Kolommen (V12, V15) ----------
const K = (letters) => letters.split('').reduce((k, ch) => k * 26 + (ch.charCodeAt(0) - 64), 0);
export const KOLOM = { datum: K('A'), dagafschrift: K('B'), omschrijving: K('C'), D: K('D'), E: K('E'), F: K('F'), G: K('G'), btw: K('H'), I: K('I'), J: K('J') };
export const BEDRAGKOLOMMEN = [
  [K('D'), 'bank', 'ontvangen'], [K('E'), 'bank', 'uitgegeven'], [K('F'), 'kas', 'ontvangen'], [K('G'), 'kas', 'uitgegeven'],
];
export const RUBRIEKKOLOMMEN = [
  ['K', 510, 'ontvangen'], ['L', 510, 'uitgegeven'], ['M', 1300, 'ontvangen'], ['O', 1400, 'uitgegeven'],
  ['Q', 1500, 'ontvangen'], ['R', 1500, 'uitgegeven'],
  ['S', 4000, 'uitgegeven'], ['T', 4100, 'uitgegeven'], ['U', 4200, 'uitgegeven'], ['V', 4300, 'uitgegeven'], ['W', 4400, 'uitgegeven'],
  ['X', 4500, 'uitgegeven'], ['Y', 4600, 'uitgegeven'], ['Z', 4700, 'uitgegeven'], ['AA', 4800, 'uitgegeven'],
].map(([letters, code, kant]) => ({ kolom: K(letters), letters, code, kant }));
const INVOERKOLOMMEN = [KOLOM.datum, KOLOM.dagafschrift, KOLOM.omschrijving, KOLOM.D, KOLOM.E, KOLOM.F, KOLOM.G, KOLOM.btw, ...RUBRIEKKOLOMMEN.map((r) => r.kolom)];

// ---------- Tabbladnamen: Jan … Dec (V15), ook voluit en met een jaartal ----------
const AFKORTINGEN = [['jan'], ['feb', 'febr'], ['mrt', 'maa', 'mar'], ['apr'], ['mei'], ['jun'], ['jul'], ['aug'], ['sep', 'sept'], ['okt', 'oct'], ['nov'], ['dec']];
/** Tabbladnaam → maand 1–12, of 0 (bijv. OB Aangifte, Q1 Belastingdienst). */
export function maandVanTab(naam) {
  const t = String(naam || '').toLowerCase().trim().replace(/[\s._-]*(19|20)[0-9]{2}$/, '').replace(/[\s._-]+$/, '').trim();
  for (let i = 0; i < 12; i++) if (t === MAANDNAMEN[i] || AFKORTINGEN[i].includes(t)) return i + 1;
  return 0;
}
export const TABNAMEN = ['Jan', 'Feb', 'Mrt', 'Apr', 'Mei', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dec'];
const maandTekst = (m) => MAANDNAMEN[m - 1].charAt(0).toUpperCase() + MAANDNAMEN[m - 1].slice(1);

// ---------- Waarden ----------
const leeg = (cel) => !cel || cel.soort === 'leeg';
const isBedrag = (cel) => leeg(cel) || cel.soort === 'getal';
/** Een getal uit een cel in centen (alleen een getal; anders 0). */
function centen(cel) {
  if (!cel || cel.soort !== 'getal') return 0;
  const c = Math.round(cel.waarde * 100);
  return Number.isSafeInteger(c) ? c : 0;
}
const isoDag = (d) => d.toISOString().slice(0, 10);
/** Excel-datumgetal → "jjjj-mm-dd" (1900-systeem met de bekende 29 februari 1900, of 1904-systeem). */
export function datumUitGetal(n, date1904 = false) {
  if (!Number.isFinite(n) || n < 1 || n > 2958465) return null;
  const dag = Math.floor(n + 1e-9);
  if (!date1904 && dag < 61) return dag === 60 ? null : isoDag(new Date(Date.UTC(1899, 11, 31) + dag * 86400000));
  const basis = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  return isoDag(new Date(basis + dag * 86400000));
}
/** Een datum uit een cel: datumgetal, of tekst "dd-mm-jjjj", "d/m/jjjj", "jjjj-mm-dd". Anders null. */
export function datumUitCel(cel, date1904) {
  if (leeg(cel)) return null;
  if (cel.soort === 'getal') return datumUitGetal(cel.waarde, date1904);
  if (cel.soort !== 'tekst') return null;
  const t = cel.waarde.trim();
  let j, m, d;
  let x = /^([0-9]{1,2})[-/.]([0-9]{1,2})[-/.]([0-9]{4})$/.exec(t);
  if (x) [, d, m, j] = x;
  else if ((x = /^([0-9]{4})-([0-9]{2})-([0-9]{2})(?:T.*)?$/.exec(t))) [, j, m, d] = x;
  else return null;
  const dt = new Date(Date.UTC(Number(j), Number(m) - 1, Number(d)));
  return dt.getUTCFullYear() === Number(j) && dt.getUTCMonth() === Number(m) - 1 && dt.getUTCDate() === Number(d) ? isoDag(dt) : null;
}
const tekstVan = (cel) => {
  if (leeg(cel)) return '';
  if (cel.soort === 'tekst') return cel.waarde.replace(/\s+/g, ' ').trim();
  if (cel.soort === 'getal') return String(cel.waarde);
  return '';
};

/** De somrij: de eerste rij met =SUM( (of SOM) in D, of "Totaal" in A. */
function isSomrij(cellen) {
  const d = cellen.get(KOLOM.D);
  if (d && d.formuleTekst && /^\s*=?\s*(SUM|SOM)\s*\(/i.test(d.formuleTekst)) return true;
  const a = cellen.get(KOLOM.datum);
  return !!(a && a.soort === 'tekst' && /^(totaal|totalen)\b/i.test(a.waarde.trim()));
}

/**
 * Een melding bij een maand. soort: 'niet-opgeslagen' (de rij wordt niet opgeslagen), 'verdeling' (de controlekolommen
 * AB–AD zouden niet 0 zijn), 'c10' (geen opgeslagen eindsaldo) of 'info' (wel opgeslagen, alleen ter info; de tekst begint met
 * "Ter info: ", ronde 3). Een maand "Klopt" als het eindsaldo gelijk is aan C10 en er
 * geen 'verdeling'-melding is (ronde 2); een overgeslagen rij met een bedrag laat het eindsaldo al afwijken.
 */
const melding = (rij, tekst, soort, extra = {}) => ({ rij, tekst: soort === 'info' ? `Ter info: ${tekst}` : tekst, soort, opgeslagen: soort !== 'niet-opgeslagen', ...extra });

/** Leest één maandtabblad. */
function leesMaand(maand, blad, date1904) {
  const M = maandTekst(maand);
  const rijen = blad.rijen;
  const cel = (r, k) => (rijen.get(r) || new Map()).get(k);
  const indeling = [];
  const uit = { maand, tab: blad.naam, boekingen: [], meldingen: [], indeling, i_excel_cent: null, j_excel_cent: null };

  const d1 = cel(1, 4);
  if (leeg(d1)) indeling.push(`${M}: cel D1 (jaar) is leeg.`);
  else if (d1.soort !== 'getal' || !Number.isInteger(d1.waarde) || d1.waarde < JAAR_MIN || d1.waarde > JAAR_MAX) indeling.push(`${M}: cel D1 (jaar) is geen jaartal.`);
  else uit.jaar = d1.waarde;
  if (maand === 1) {
    const iban = schoonIban(tekstVan(cel(6, 5)));
    if (!iban) indeling.push(`${M}: cel E6 (rekeningnummer) is leeg.`);
    else if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{8,30}$/.test(iban)) indeling.push(`${M}: cel E6 (rekeningnummer) is geen rekeningnummer.`);
    else uit.iban = iban;
    const c8 = cel(8, 3);
    if (!isBedrag(c8)) indeling.push(`${M}: cel C8 (beginsaldo) is geen bedrag.`);
    else uit.begin_cent = centen(c8);
  }
  const c10 = cel(10, 3);
  uit.eind_excel_cent = c10 && c10.soort === 'getal' ? Math.round(c10.waarde * 100) : null;

  const nummers = [...rijen.keys()].sort((a, b) => a - b);
  const somrij = nummers.find((r) => r >= EERSTE_RIJ && isSomrij(rijen.get(r)));
  if (!somrij) {
    const eerder = nummers.find((r) => r > 10 && r < EERSTE_RIJ && isSomrij(rijen.get(r)));
    indeling.push(eerder ? `${M}: er staan geen boekingen vanaf rij ${EERSTE_RIJ}.` : `${M}: geen somrij gevonden onder de boekingen.`);
    return uit;
  }
  const som = rijen.get(somrij);
  const opgeslagen = (k) => { const c = som.get(k); return c && c.soort === 'getal' ? Math.round(c.waarde * 100) : null; };
  uit.i_excel_cent = opgeslagen(KOLOM.I);
  uit.j_excel_cent = opgeslagen(KOLOM.J);

  for (const r of nummers) {
    if (r < EERSTE_RIJ || r >= somrij) continue;
    const c = rijen.get(r);
    if (INVOERKOLOMMEN.every((k) => leeg(c.get(k)))) continue; // lege rijen (ook met alleen formules) overslaan
    const meld = (tekst, soort, extra) => uit.meldingen.push(melding(r, `${M}, rij ${r}: ${tekst}`, soort, extra));

    // tekst of een foutwaarde in een bedrag- of rubriekkolom: de cel telt als leeg (besluit hoofdsessie 30 dec.)
    for (const k of [KOLOM.D, KOLOM.E, KOLOM.F, KOLOM.G, ...RUBRIEKKOLOMMEN.map((x) => x.kolom)]) {
      const v = c.get(k);
      if (!leeg(v) && v.soort !== 'getal') meld(`in kolom ${kolomNaam(k)} staat tekst in plaats van een bedrag; die tekst is niet overgenomen.`, 'info');
    }
    const bedragen = BEDRAGKOLOMMEN.map(([k, rekening, richting]) => ({ k, rekening, richting, cent: centen(c.get(k)) })).filter((b) => b.cent !== 0);
    if (!bedragen.length) { meld('geen bedrag in de kolommen D tot en met G. Deze rij wordt niet opgeslagen.', 'niet-opgeslagen'); continue; }
    if (bedragen.length > 1) { meld('meer dan één bedrag in de kolommen D tot en met G. Deze rij wordt niet opgeslagen.', 'niet-opgeslagen'); continue; }
    const [b] = bedragen;
    const kol = kolomNaam(b.k);
    if (b.cent < 0) { meld(`het bedrag in kolom ${kol} is negatief. Deze rij wordt niet opgeslagen.`, 'niet-opgeslagen'); continue; }
    if (b.cent > MAX_BEDRAG) { meld(`het bedrag in kolom ${kol} is hoger dan het maximum van € 1.000.000,00. Deze rij wordt niet opgeslagen.`, 'niet-opgeslagen'); continue; }
    // een rubriekbedrag boven het maximum zou de Worker de hele import laten weigeren: vooraf melden (ronde 3)
    const teHoog = RUBRIEKKOLOMMEN.find((rk) => Math.abs(centen(c.get(rk.kolom))) > MAX_BEDRAG);
    if (teHoog) { meld(`het bedrag in kolom ${teHoog.letters} is hoger dan het maximum van € 1.000.000,00. Deze rij wordt niet opgeslagen.`, 'niet-opgeslagen'); continue; }
    const omschrijving = tekstVan(c.get(KOLOM.omschrijving));
    if (!omschrijving) { meld('geen omschrijving in kolom C. Deze rij wordt niet opgeslagen.', 'niet-opgeslagen'); continue; }
    if (omschrijving.length > MAX_OMSCHRIJVING) { meld(`de omschrijving in kolom C is langer dan ${MAX_OMSCHRIJVING} tekens. Deze rij wordt niet opgeslagen.`, 'niet-opgeslagen'); continue; }
    const nr = tekstVan(c.get(KOLOM.dagafschrift));
    if (nr.length > MAX_DAGAFSCHRIFT) { meld(`het dagafschrift-nr in kolom B is langer dan ${MAX_DAGAFSCHRIFT} tekens. Deze rij wordt niet opgeslagen.`, 'niet-opgeslagen'); continue; }
    const h = c.get(KOLOM.btw);
    const btwTekst = leeg(h) ? '0' : h.soort === 'getal' ? String(h.waarde) : h.soort === 'tekst' ? h.waarde.trim() : 'x';
    if (!/^[012]$/.test(btwTekst)) { meld('de btw-code in kolom H is geen 0, 1 of 2. Deze rij wordt niet opgeslagen.', 'niet-opgeslagen'); continue; }

    const verdeling = [];
    let andereKant = false;
    for (const rk of RUBRIEKKOLOMMEN) {
      const cent = centen(c.get(rk.kolom));
      if (!cent) continue;
      if (rk.kant !== b.richting) {
        andereKant = true;
        meld(`in kolom ${rk.letters} staat een bedrag, maar de boeking is ${b.richting === 'ontvangen' ? 'een ontvangst' : 'een uitgave'}. Dat bedrag telt niet mee in de verdeling.`, 'verdeling');
        continue;
      }
      verdeling.push({ rubriekcode: rk.code, bedrag_cent: cent });
    }
    const boeking = {
      rij: r, datum: datumUitCel(c.get(KOLOM.datum), date1904), omschrijving, dagafschrift_nr: nr || null, rekening: b.rekening,
      richting: b.richting, bedrag_cent: b.cent, btw_code: Number(btwTekst), verdeling,
    };
    uit.boekingen.push(boeking);
    if (!andereKant && !verdelingKlopt(boeking)) meld('de verdeling over de rubrieken telt niet op tot het bedrag. Wordt wel opgeslagen; de Controle in Overzicht meldt hem daarna.', 'verdeling');
  }
  return uit;
}

/**
 * Leest en controleert een xlsx (bytes). Geeft één van:
 *   { soort: 'bestand', fout }                       geen xlsx of niet te lezen (melding van het bestandsveld, O44)
 *   { soort: 'indeling', indeling: [regel…] }         afwijkende indeling: niets opslaan (criterium 5, O47)
 *   { soort: 'ok', jaar, iban, beginsaldo_cent, boekingen, maanden, aantal, overgeslagen, klopt, btw_codes, kas, datum_aangepast }
 */
export async function leesImport(bytes) {
  let werkmap;
  try { werkmap = await leesWerkmap(bytes); } catch (e) {
    if (e instanceof ZipFout) return { soort: 'bestand', fout: MELDING_BESTAND.geenXlsx };
    throw e;
  }
  return controleerWerkmap(werkmap);
}

const I_121 = (b) => (b.rekening === 'bank' && b.richting === 'ontvangen' && b.btw_code === 1 ? b.bedrag_cent * 21 : 0);
const J_121 = (b) => (b.rekening === 'bank' && b.richting === 'uitgegeven' && b.btw_code === 2 ? b.bedrag_cent * 21 : 0);
const naarCent121 = (t) => Math.floor((2 * t + 121) / 242); // t ≥ 0; nooit precies een halve cent (121 is oneven)

/** Zelfde controle op een al gelezen werkmap ({ date1904, bladen: [{ naam, rijen }] }). */
export function controleerWerkmap({ date1904 = false, bladen = [] }) {
  const indeling = [];
  const perMaand = new Map();
  for (const blad of bladen) {
    const m = maandVanTab(blad.naam);
    if (!m) continue; // OB Aangifte, Q1–Q4 Belastingdienst en andere tabbladen doen niet mee
    if (perMaand.has(m)) { indeling.push(`Er zijn twee tabbladen voor ${MAANDNAMEN[m - 1]}.`); continue; }
    perMaand.set(m, blad);
  }
  for (let m = 1; m <= 12; m++) if (!perMaand.has(m)) indeling.push(`Tabblad ${TABNAMEN[m - 1]} ontbreekt.`);

  const gelezen = [];
  for (let m = 1; m <= 12; m++) {
    const blad = perMaand.get(m);
    if (!blad) continue;
    const g = leesMaand(m, blad, date1904);
    indeling.push(...g.indeling);
    gelezen.push(g);
  }
  const jan = gelezen.find((g) => g.maand === 1);
  const jaar = jan && jan.jaar;
  if (jaar) for (const g of gelezen) if (g.jaar && g.jaar !== jaar) indeling.push(`${maandTekst(g.maand)}: cel D1 (jaar) is anders dan in januari.`);
  if (!indeling.length && gelezen.reduce((s, g) => s + g.boekingen.length, 0) > MAX_BOEKINGEN) indeling.push(`Het bestand heeft meer dan ${MAX_BOEKINGEN} boekingen; dat is meer dan één boekjaar.`);
  if (indeling.length) {
    const lijst = indeling.length > MAX_MELDINGEN ? [...indeling.slice(0, MAX_MELDINGEN), `En nog ${indeling.length - MAX_MELDINGEN} andere punten.`] : indeling;
    return { soort: 'indeling', indeling: lijst };
  }

  for (const g of gelezen) {
    const M = maandTekst(g.maand);
    for (const b of g.boekingen) {
      // onleesbare datum of buiten het boekjaar: op de 1e van de maand van het tabblad (besluit Carst 30 dec., 2)
      if (!b.datum || Number(b.datum.slice(0, 4)) !== jaar) {
        b.datum = `${jaar}-${String(g.maand).padStart(2, '0')}-01`;
        g.meldingen.push(melding(b.rij, `${M}, rij ${b.rij}: de datum is niet te lezen of valt buiten ${jaar}. Opgeslagen op 1 ${MAANDNAMEN[g.maand - 1]} ${jaar}; pas de datum aan in Boekingen.`, 'info', { datum_aangepast: true }));
      } else if (Number(b.datum.slice(5, 7)) !== g.maand) {
        g.meldingen.push(melding(b.rij, `${M}, rij ${b.rij}: de datum valt in ${MAANDNAMEN[Number(b.datum.slice(5, 7)) - 1]}. De boeking komt daar te staan.`, 'info'));
      }
    }
    g.meldingen.sort((a, b) => a.rij - b.rij);
  }

  const op = gelezen.flatMap((g) => g.boekingen);
  // C10 in de Excel is het banksaldo (C8 + E8 − E10), net als het banksaldo van de app (S3b: bank en kas apart, saldi-basis.js);
  // C8 van januari wordt het beginsaldo bank. De kas heeft in de Excel geen beginsaldo: bij een nieuw jaar wordt dat € 0,00.
  const bank = rekeningSaldi(jan.begin_cent, op, 'bank');
  const maanden = gelezen.map((g) => {
    const M = maandTekst(g.maand);
    const extra = [];
    if (g.eind_excel_cent === null) extra.push(melding(10, `${M}: cel C10 (eindsaldo) heeft geen opgeslagen waarde. Open het bestand in Excel en sla het opnieuw op.`, 'c10'));
    // btw-controle (punt 5, ter info): som I en J van de app tegen de opgeslagen waarden in de somrij
    if (g.i_excel_cent !== null && g.j_excel_cent !== null) {
      const i = naarCent121(g.boekingen.reduce((s, b) => s + I_121(b), 0));
      const j = naarCent121(g.boekingen.reduce((s, b) => s + J_121(b), 0));
      if (i !== g.i_excel_cent || j !== g.j_excel_cent) extra.push(melding(10, `${M}: de btw in je Excel (kolom I/J) wijkt af van wat de app berekent.`, 'info'));
    }
    const berekend = bank[g.maand - 1].eind_cent;
    // een overgeslagen rij met een bedrag laat het saldo afwijken; een rij zonder bedrag verandert niets aan het saldo
    const telt = g.meldingen.some((x) => x.soort === 'verdeling');
    const klopt = g.eind_excel_cent !== null && g.eind_excel_cent === berekend && !telt;
    return { maand: g.maand, tab: g.tab, aantal: g.boekingen.length, eind_berekend_cent: berekend, eind_excel_cent: g.eind_excel_cent, klopt,
      meldingen: [...extra, ...g.meldingen] };
  });
  const overgeslagen = maanden.reduce((s, m) => s + m.meldingen.filter((x) => x.soort === 'niet-opgeslagen').length, 0);
  const btw_codes = [0, 1, 2].map((c) => op.filter((b) => b.btw_code === c).length);
  // kasboekingen: één zin boven "Per maand" (ronde 3), niet meer per maand
  const kas = op.some((b) => b.rekening === 'kas');
  // boekingen met een aangepaste datum, per maand van het tabblad (voor de status na importeren)
  const datum_aangepast = maanden.map((m) => ({ maand: m.maand, aantal: m.meldingen.filter((x) => x.datum_aangepast).length })).filter((x) => x.aantal);
  return {
    soort: 'ok', jaar, iban: jan.iban, beginsaldo_cent: jan.begin_cent,
    boekingen: op.map(({ rij, ...b }) => b), maanden, aantal: op.length, overgeslagen, klopt: maanden.every((m) => m.klopt), btw_codes, kas, datum_aangepast,
  };
}
