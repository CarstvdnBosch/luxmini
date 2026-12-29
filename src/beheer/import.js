// Beheer: boekjaar importeren uit de Excel (brief 2026-11-07-beheer-administratie, S5, #48).
// Leest een xlsx (xlsx.js, zip.js; geen bibliotheek, R18) op de kolomindeling die op 7 nov. is vastgelegd (V12) en de aangenomen
// rubriekkolommen (V15, besluit Carst 29 dec.; nog niet getest op de echte Excel, zie Voorwaarden 5):
//   per maand een tabblad; D1 jaar, E6 rekeningnummer, C8 beginsaldo (januari), C10 eindsaldo (opgeslagen waarde);
//   boekingen vanaf rij 17 tot de somrij; A datum, B dagafschrift-nr, C omschrijving, D/E bank ontvangen/uitgegeven,
//   F/G kas ontvangen/uitgegeven, H btw-code (aangenomen); K/L 510 storting/opname, M 1300, O 1400, Q/R 1500 ontvangen/betaald,
//   S–AA 4000–4800. I, J en AB–AD zijn formules en worden nooit gelezen; de somrij wordt aan de inhoud herkend.
// De uitkomst bevat nooit een bedrag of omschrijving in een melding (alleen tabblad, cel, kolom en rij); bedragen staan alleen
// in de getallen voor de voorvertoning. Het bestand zelf wordt nergens bewaard (criterium 6) en niets wordt gelogd (R13).
import { leesWerkmap, kolomNaam, ZipFout } from './xlsx.js';
import { maandSaldi, verdelingKlopt, MAANDNAMEN } from './saldi.js';
import { MAX_BEDRAG, MAX } from './boekingen.js';
import { schoonIban } from './factuur.js';
import { JAAR_MIN, JAAR_MAX } from './boekjaar.js';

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

// ---------- Kolommen (V12, V15) ----------
const K = (letters) => letters.split('').reduce((k, ch) => k * 26 + (ch.charCodeAt(0) - 64), 0);
export const KOLOM = { datum: K('A'), dagafschrift: K('B'), omschrijving: K('C'), D: K('D'), E: K('E'), F: K('F'), G: K('G'), btw: K('H') };
/** Bedragkolommen: kolom → { rekening, richting } */
export const BEDRAGKOLOMMEN = [
  [K('D'), 'bank', 'ontvangen'], [K('E'), 'bank', 'uitgegeven'], [K('F'), 'kas', 'ontvangen'], [K('G'), 'kas', 'uitgegeven'],
];
/** Rubriekkolommen (aangenomen indeling V15): kolom → { code, kant }. N en P zijn lege tussenkolommen. */
export const RUBRIEKKOLOMMEN = [
  ['K', 510, 'ontvangen'], ['L', 510, 'uitgegeven'], ['M', 1300, 'ontvangen'], ['O', 1400, 'uitgegeven'],
  ['Q', 1500, 'ontvangen'], ['R', 1500, 'uitgegeven'],
  ['S', 4000, 'uitgegeven'], ['T', 4100, 'uitgegeven'], ['U', 4200, 'uitgegeven'], ['V', 4300, 'uitgegeven'], ['W', 4400, 'uitgegeven'],
  ['X', 4500, 'uitgegeven'], ['Y', 4600, 'uitgegeven'], ['Z', 4700, 'uitgegeven'], ['AA', 4800, 'uitgegeven'],
].map(([letters, code, kant]) => ({ kolom: K(letters), letters, code, kant }));
const INVOERKOLOMMEN = [KOLOM.datum, KOLOM.dagafschrift, KOLOM.omschrijving, KOLOM.D, KOLOM.E, KOLOM.F, KOLOM.G, KOLOM.btw, ...RUBRIEKKOLOMMEN.map((r) => r.kolom)];

// ---------- Tabbladnamen (aangenomen, V15a): "Januari", "januari 2027", "Jan", "mrt" … ----------
const AFKORTINGEN = [['jan'], ['feb', 'febr'], ['mrt', 'maa', 'mar'], ['apr'], ['mei'], ['jun'], ['jul'], ['aug'], ['sep', 'sept'], ['okt', 'oct'], ['nov'], ['dec']];
/** Tabbladnaam → maand 1–12, of 0. */
export function maandVanTab(naam) {
  const t = String(naam || '').toLowerCase().trim().replace(/[\s._-]*(19|20)[0-9]{2}$/, '').replace(/[\s._-]+$/, '').trim();
  for (let i = 0; i < 12; i++) if (t === MAANDNAMEN[i] || AFKORTINGEN[i].includes(t)) return i + 1;
  return 0;
}

const Hoofd = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const maandTekst = (m) => Hoofd(MAANDNAMEN[m - 1]);

// ---------- Waarden ----------
const leeg = (cel) => !cel || cel.soort === 'leeg';
/** Een bedrag uit een cel in centen: getal → centen; leeg → 0; tekst → null (dan meldt de import de cel). */
function centen(cel) {
  if (leeg(cel)) return 0;
  if (cel.soort !== 'getal') return null;
  const c = Math.round(cel.waarde * 100);
  return Number.isSafeInteger(c) ? c : null;
}
const isoDag = (d) => d.toISOString().slice(0, 10);
/** Excel-datumgetal → "jjjj-mm-dd" (1900-systeem: 1 = 1 januari 1900, met de bekende 29 februari 1900; of 1904-systeem). */
export function datumUitGetal(n, date1904 = false) {
  if (!Number.isFinite(n) || n < 1) return null;
  const dag = Math.floor(n + 1e-9);
  const basis = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  if (!date1904 && dag < 61) return dag === 60 ? null : isoDag(new Date(Date.UTC(1899, 11, 31) + dag * 86400000));
  return isoDag(new Date(basis + dag * 86400000));
}
/** Een datum uit een cel: datumgetal, of tekst "dd-mm-jjjj", "d-m-jjjj", "jjjj-mm-dd" (ook met / of .). Anders null. */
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

/** Is dit de somrij? Herkend aan de inhoud: kolom A "Totaal"/"Som…", of een SOM-formule (SUM) in de bedragkolommen D–G. */
function isSomrij(cellen) {
  const a = cellen.get(KOLOM.datum);
  if (a && a.soort === 'tekst' && /^(totaal|totalen|som|subtotaal)\b/i.test(a.waarde.trim())) return true;
  return [KOLOM.D, KOLOM.E, KOLOM.F, KOLOM.G].some((k) => { const c = cellen.get(k); return !!(c && c.formuleTekst && /\b(SUM|SOM)\s*\(/i.test(c.formuleTekst)); });
}

/**
 * Leest één maandtabblad. Geeft { maand, tab, jaar, iban, begin_cent, eind_excel_cent, boekingen, meldingen, indeling }.
 * indeling = regels over een afwijkende indeling (dan wordt niets opgeslagen, criterium 5).
 */
function leesMaand(maand, blad, date1904) {
  const M = maandTekst(maand);
  const rijen = blad.rijen;
  const cel = (r, k) => (rijen.get(r) || new Map()).get(k);
  const indeling = [];
  const uit = { maand, tab: blad.naam, boekingen: [], meldingen: [], indeling };

  // D1: jaar
  const d1 = cel(1, 4);
  if (leeg(d1)) indeling.push(`${M}: cel D1 (jaar) is leeg.`);
  else if (d1.soort !== 'getal' || !Number.isInteger(d1.waarde) || d1.waarde < JAAR_MIN || d1.waarde > JAAR_MAX) indeling.push(`${M}: cel D1 (jaar) is geen jaartal.`);
  else uit.jaar = d1.waarde;
  // E6 en C8 alleen uit januari (V12)
  if (maand === 1) {
    const e6 = cel(6, 5);
    const iban = schoonIban(tekstVan(e6));
    if (!iban) indeling.push(`${M}: cel E6 (rekeningnummer) is leeg.`);
    else if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{8,30}$/.test(iban)) indeling.push(`${M}: cel E6 (rekeningnummer) is geen rekeningnummer.`);
    else uit.iban = iban;
    const c8 = centen(cel(8, 3));
    if (c8 === null) indeling.push(`${M}: cel C8 (beginsaldo) is geen bedrag.`);
    else uit.begin_cent = c8;
  }
  // C10: het eindsaldo zoals Excel het de laatste keer berekende (opgeslagen waarde van de formule)
  const c10 = cel(10, 3);
  uit.eind_excel_cent = c10 && c10.soort === 'getal' ? Math.round(c10.waarde * 100) : null;

  // Somrij: de eerste rij vanaf 17 die eruitziet als een somrij
  const nummers = [...rijen.keys()].sort((a, b) => a - b);
  const somrij = nummers.find((r) => r >= EERSTE_RIJ && isSomrij(rijen.get(r)));
  if (!somrij) {
    const eerder = nummers.find((r) => r > 10 && r < EERSTE_RIJ && isSomrij(rijen.get(r)));
    indeling.push(eerder ? `${M}: er staan geen boekingen vanaf rij ${EERSTE_RIJ}.` : `${M}: geen somrij gevonden onder de boekingen.`);
    return uit;
  }

  // Tekst in een bedrag- of rubriekkolom: afwijkende indeling (criterium 5)
  for (const r of nummers) {
    if (r < EERSTE_RIJ || r >= somrij) continue;
    const c = rijen.get(r);
    for (const k of [KOLOM.D, KOLOM.E, KOLOM.F, KOLOM.G, ...RUBRIEKKOLOMMEN.map((x) => x.kolom)]) {
      const v = c.get(k);
      if (v && (v.soort === 'tekst' || v.soort === 'waar')) indeling.push(`${M}, kolom ${kolomNaam(k)}, rij ${r}: hier staat tekst in plaats van een bedrag.`);
      else if (v && v.soort === 'fout') indeling.push(`${M}, kolom ${kolomNaam(k)}, rij ${r}: hier staat een foutwaarde in plaats van een bedrag.`);
    }
  }
  if (indeling.length) return uit;

  for (const r of nummers) {
    if (r < EERSTE_RIJ || r >= somrij) continue;
    const c = rijen.get(r);
    // lege rijen (ook rijen met alleen formules in I, J en AB–AD) worden overgeslagen
    if (INVOERKOLOMMEN.every((k) => leeg(c.get(k)))) continue;
    const meld = (tekst, opgeslagen) => uit.meldingen.push({ rij: r, tekst: `${M}, rij ${r}: ${tekst}`, opgeslagen });
    const niet = (tekst) => meld(`${tekst} Deze rij wordt niet opgeslagen.`, false);

    const bedragen = BEDRAGKOLOMMEN.map(([k, rekening, richting]) => ({ k, rekening, richting, cent: centen(c.get(k)) })).filter((b) => b.cent !== 0);
    if (!bedragen.length) { niet('geen bedrag in de kolommen D tot en met G.'); continue; }
    if (bedragen.length > 1) { niet('meer dan één bedrag in de kolommen D tot en met G.'); continue; }
    const [b] = bedragen;
    const kol = kolomNaam(b.k);
    if (b.cent < 0) { niet(`het bedrag in kolom ${kol} is negatief.`); continue; }
    if (b.cent > MAX_BEDRAG) { niet(`het bedrag in kolom ${kol} is hoger dan het maximum van € 1.000.000,00.`); continue; }

    const datum = datumUitCel(c.get(KOLOM.datum), date1904);
    if (!datum) { niet('geen leesbare datum.'); continue; }
    const omschrijving = tekstVan(c.get(KOLOM.omschrijving));
    if (!omschrijving) { niet('geen omschrijving in kolom C.'); continue; }
    if (omschrijving.length > MAX.omschrijving) { niet(`de omschrijving in kolom C is langer dan ${MAX.omschrijving} tekens.`); continue; }
    const nr = tekstVan(c.get(KOLOM.dagafschrift));
    if (nr.length > MAX.dagafschrift_nr) { niet(`het dagafschrift-nr in kolom B is langer dan ${MAX.dagafschrift_nr} tekens.`); continue; }
    const h = c.get(KOLOM.btw);
    const btwTekst = leeg(h) ? '0' : h.soort === 'getal' ? String(h.waarde) : h.soort === 'tekst' ? h.waarde.trim() : 'x';
    if (!/^[012]$/.test(btwTekst)) { niet('de btw-code in kolom H is geen 0, 1 of 2.'); continue; }

    const verdeling = [];
    for (const rk of RUBRIEKKOLOMMEN) {
      const cent = centen(c.get(rk.kolom));
      if (!cent) continue;
      if (rk.kant !== b.richting) {
        meld(`in kolom ${rk.letters} staat een bedrag, maar de boeking is ${b.richting === 'ontvangen' ? 'een ontvangst' : 'een uitgave'}. Dat bedrag telt niet mee in de verdeling.`, true);
        continue;
      }
      verdeling.push({ rubriekcode: rk.code, bedrag_cent: cent });
    }
    const boeking = {
      rij: r, datum, omschrijving, dagafschrift_nr: nr || null, rekening: b.rekening, richting: b.richting,
      bedrag_cent: b.cent, btw_code: Number(btwTekst), verdeling,
    };
    uit.boekingen.push(boeking);
    if (!verdelingKlopt(boeking)) meld('de verdeling over de rubrieken telt niet op tot het bedrag. Wordt wel opgeslagen; de Controle in Overzicht meldt hem daarna.', true);
    const dm = Number(datum.slice(5, 7));
    if (uit.jaar && Number(datum.slice(0, 4)) === uit.jaar && dm !== maand) meld(`de datum valt in ${MAANDNAMEN[dm - 1]}. De boeking komt daar te staan.`, true);
  }
  return uit;
}

/**
 * Leest en controleert een xlsx (bytes). Geeft één van:
 *   { soort: 'bestand', fout }                         geen xlsx of niet te lezen (melding van het bestandsveld, O44)
 *   { soort: 'indeling', indeling: [regel…] }           afwijkende indeling: niets opslaan (criterium 5, O47)
 *   { soort: 'ok', jaar, iban, beginsaldo_cent, boekingen, maanden, aantal, overgeslagen, klopt }
 * maanden: 12 × { maand, tab, aantal, eind_berekend_cent, eind_excel_cent, klopt, meldingen: [{ rij, tekst, opgeslagen }] }
 */
export async function leesImport(bytes) {
  let werkmap;
  try { werkmap = await leesWerkmap(bytes); } catch (e) {
    if (e instanceof ZipFout) return { soort: 'bestand', fout: MELDING_BESTAND.geenXlsx };
    throw e;
  }
  return controleerWerkmap(werkmap);
}

/** Zelfde controle op een al gelezen werkmap ({ date1904, bladen: [{ naam, rijen }] }). */
export function controleerWerkmap({ date1904 = false, bladen = [] }) {
  const indeling = [];
  const perMaand = new Map();
  for (const blad of bladen) {
    const m = maandVanTab(blad.naam);
    if (!m) continue; // andere tabbladen (bijv. OB Aangifte) doen niet mee
    if (perMaand.has(m)) { indeling.push(`Er zijn twee tabbladen voor ${MAANDNAMEN[m - 1]}.`); continue; }
    perMaand.set(m, blad);
  }
  for (let m = 1; m <= 12; m++) if (!perMaand.has(m)) indeling.push(`Tabblad ${maandTekst(m)} ontbreekt.`);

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
  const boekingen = gelezen.flatMap((g) => g.boekingen);
  if (!indeling.length && boekingen.length > MAX_BOEKINGEN) indeling.push(`Het bestand heeft meer dan ${MAX_BOEKINGEN} boekingen; dat is meer dan één boekjaar.`);
  if (indeling.length) {
    const lijst = indeling.length > MAX_MELDINGEN
      ? [...indeling.slice(0, MAX_MELDINGEN), `En nog ${indeling.length - MAX_MELDINGEN} andere punten.`] : indeling;
    return { soort: 'indeling', indeling: lijst };
  }

  // Rijen met een datum buiten het boekjaar worden niet opgeslagen (de saldi tellen ze ook niet mee, S3)
  for (const g of gelezen) {
    g.boekingen = g.boekingen.filter((b) => {
      if (Number(b.datum.slice(0, 4)) === jaar) return true;
      g.meldingen.push({ rij: b.rij, tekst: `${maandTekst(g.maand)}, rij ${b.rij}: de datum valt buiten ${jaar}. Deze rij wordt niet opgeslagen.`, opgeslagen: false });
      return false;
    });
    // eventuele andere meldingen van een rij die nu niet wordt opgeslagen vervallen niet, maar de volgorde blijft per rij
    g.meldingen = g.meldingen.filter((x) => x.opgeslagen === false || g.boekingen.some((b) => b.rij === x.rij)).sort((a, b) => a.rij - b.rij);
  }
  const op = gelezen.flatMap((g) => g.boekingen);
  const saldi = maandSaldi(jan.begin_cent, op);
  const maanden = gelezen.map((g) => {
    const berekend = saldi[g.maand - 1].eind_cent;
    const klopt = g.eind_excel_cent !== null && g.eind_excel_cent === berekend && g.meldingen.length === 0;
    const meldingen = g.eind_excel_cent === null
      ? [{ rij: 10, tekst: `${maandTekst(g.maand)}: cel C10 (eindsaldo) heeft geen opgeslagen waarde. Open het bestand in Excel en sla het opnieuw op.`, opgeslagen: true }, ...g.meldingen]
      : g.meldingen;
    return { maand: g.maand, tab: g.tab, aantal: g.boekingen.length, eind_berekend_cent: berekend, eind_excel_cent: g.eind_excel_cent, klopt, meldingen };
  });
  const overgeslagen = maanden.reduce((s, m) => s + m.meldingen.filter((x) => x.opgeslagen === false).length, 0);
  return {
    soort: 'ok', jaar, iban: jan.iban, beginsaldo_cent: jan.begin_cent,
    boekingen: op.map(({ rij, ...b }) => b), maanden, aantal: op.length, overgeslagen, klopt: maanden.every((m) => m.klopt),
  };
}
