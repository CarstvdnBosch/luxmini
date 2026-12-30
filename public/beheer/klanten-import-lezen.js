// LUX mini — beheer: contacten importeren uit de Wix-CSV, lezen en overzetten (brief 2026-12-30-beheer-klanten, K2).
// Pure functies, zonder DOM: de browser gebruikt ze (klanten-import.js) en de tests ook. Het bestand verlaat de browser niet;
// alleen de gekozen, opgeschoonde klanten gaan als JSON naar de Worker, die elke klant opnieuw controleert met controleerKlant
// (src/beheer/klanten-import-api.js). Kolommen worden op de naam van de kop gevonden, niet op hun plek (V2): hoofdletters,
// spaties en het soort streepje tellen niet. Meldingen noemen nooit een naam, adres, e-mail of telefoonnummer.

// Zelfde grenzen als de Worker (MAX in src/beheer/factuur.js; tests/beheer-klanten-import.test.js toetst dat ze gelijk zijn)
export const MAX_KLANT = { naam: 120, straat: 120, postcode: 12, plaats: 80, land: 60, email: 254, telefoon: 30 };
export const MAX_CSV = 1024 * 1024; // 1 MB (criterium 2)
export const MAX_KLANTEN = 500; // zoals de Worker (criterium 7)
// Het testcontact dat Wix zelf aanmaakt staat op het voorbeelddomein van Wix (mijnwebsite.com); dat is nooit een klant.
export const WIX_TESTDOMEIN = 'mijnwebsite.com';
export const isWixTestcontact = (e) => String(e || '').toLowerCase().endsWith('@' + WIX_TESTDOMEIN);
export const VERPLICHT = ['Voornaam', 'Achternaam', 'E-mail 1'];
// V7: contacten uit deze bronnen hebben (waarschijnlijk) nooit iets besteld en staan standaard uit
export const BRON_UIT = ['websiteleden', 'formulierinzending'];

export const MELDING_CSV = {
  geen: 'Kies eerst je Wix-export (.csv).',
  geenCsv: 'Dit is geen CSV-bestand. Kies de contactenexport van Wix (.csv).',
  teGroot: 'Dit bestand is groter dan 1 MB. Kies de contactenexport van Wix.',
  teVeel: `Dit bestand heeft meer dan ${MAX_KLANTEN} contacten. Er is niets opgeslagen.`,
  leeg: 'Er staan geen contacten in dit bestand.',
  mislukt: 'Het bestand kon niet worden gelezen. Er is niets opgeslagen; probeer het opnieuw.',
};

export const REDEN = {
  eigen: 'Eigen adres',
  test: 'Testcontact van Wix',
  geenNaam: 'Geen naam',
  bron: (b) => `Bron ${b}, geen bestelling`,
  niets: 'Geen naam of e-mail',
  bestaat: 'Staat al in je klanten',
  hoger: 'Staat al hoger in de lijst',
};

// ---------- CSV lezen (criterium 3) ----------
/** Komma of puntkomma: wat het vaakst in de kopregel staat (buiten aanhalingstekens). */
function scheidingsteken(tekst) {
  let komma = 0;
  let punt = 0;
  let binnen = false;
  for (let i = 0; i < tekst.length; i++) {
    const c = tekst[i];
    if (c === '"') binnen = !binnen;
    else if (!binnen && (c === '\n' || c === '\r')) break;
    else if (!binnen && c === ',') komma++;
    else if (!binnen && c === ';') punt++;
  }
  return punt > komma ? ';' : ',';
}

/**
 * CSV → rijen (arrays van tekst). UTF-8 met of zonder BOM, komma of puntkomma, velden tussen aanhalingstekens met komma's,
 * "" en regeleinden erin, CRLF, LF en CR. Lege regels vallen weg.
 */
export function leesCsv(invoer) {
  const tekst = String(invoer == null ? '' : invoer).replace(/^\uFEFF/, '');
  const sep = scheidingsteken(tekst);
  const rijen = [];
  let rij = [];
  let veld = '';
  let binnen = false;
  let i = 0;
  const eindVeld = () => { rij.push(veld); veld = ''; };
  const eindRij = () => { eindVeld(); if (rij.some((v) => v.trim() !== '')) rijen.push(rij); rij = []; };
  while (i < tekst.length) {
    const c = tekst[i];
    if (binnen) {
      if (c === '"') {
        if (tekst[i + 1] === '"') { veld += '"'; i += 2; continue; }
        binnen = false; i++; continue;
      }
      veld += c; i++; continue;
    }
    if (c === '"' && veld === '') { binnen = true; i++; continue; }
    if (c === sep) { eindVeld(); i++; continue; }
    if (c === '\r') { eindRij(); i += tekst[i + 1] === '\n' ? 2 : 1; continue; }
    if (c === '\n') { eindRij(); i++; continue; }
    veld += c; i++;
  }
  if (veld !== '' || rij.length) eindRij();
  return rijen;
}

// ---------- Koppen op naam (V2) ----------
/** "Adres 1 - type", "adres 1 – Type " en "Adres 1-type" zijn dezelfde kop. */
export const kopSleutel = (k) => String(k || '').replace(/^\uFEFF/, '').toLowerCase().replace(/[\u2010-\u2015]/g, '-').replace(/\s*-\s*/g, ' - ').replace(/\s+/g, ' ').trim();

export function kolommen(kop) {
  const index = new Map();
  kop.forEach((k, i) => { const s = kopSleutel(k); if (s && !index.has(s)) index.set(s, i); });
  const ontbreekt = VERPLICHT.filter((k) => !index.has(kopSleutel(k)));
  return { index, ontbreekt };
}

// ---------- Velden overzetten (criterium 4): één pure functie ----------
const schoon = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const POSTCODE = /^(\d{4})\s?([A-Za-z]{2})$/;
const POSTCODE_VOOR = /^(\d{4})\s?([A-Za-z]{2})\b[\s,]*(.*)$/;
const VELDNAAM = { naam: 'naam', straat: 'straat', postcode: 'postcode', plaats: 'plaats', land: 'land', email: 'e-mailadres', telefoon: 'telefoonnummer' };

export function schoonTelefoon(v) {
  return String(v == null ? '' : v).trim().replace(/^'/, '').trim().replace(/[^0-9+ ()-]/g, '').replace(/ {2,}/g, ' ').trim();
}
export function schoonLand(v) {
  const l = schoon(v);
  return !l || /^(nl|nederland)$/i.test(l) ? 'Nederland' : l;
}
const zelfdeAdres = (a, b) => !!a && !!b && ['straat', 'postcode', 'plaats', 'land'].every((k) => a[k].toLowerCase() === b[k].toLowerCase());

/**
 * Eén rij van de Wix-export → { klant, meldingen, bron, email_sleutel, naam_leeg }.
 * kolom(naam) geeft de waarde van de kolom met die kop (of '' als de kolom er niet is).
 */
export function zetOm(kolom) {
  const meldingen = [];
  const email = schoon(kolom('E-mail 1'));
  let naam = schoon(`${schoon(kolom('Voornaam'))} ${schoon(kolom('Achternaam'))}`);
  const naamLeeg = !naam;
  if (naamLeeg) naam = email;

  // adressen 1 t/m 4 (V4): alleen met straat; het eerste BILLING wordt het factuuradres, het eerste SHIPPING het verzendadres
  const adressen = [];
  for (let n = 1; n <= 4; n++) {
    const w = (deel) => schoon(kolom(`Adres ${n} - ${deel}`));
    const ruw = { type: w('type').toUpperCase(), straat: w('straat'), plaats: w('stad'), postcode: w('postcode'), land: w('land') };
    if (!ruw.type && !ruw.straat && !ruw.plaats && !ruw.postcode && !ruw.land) continue;
    if (!ruw.straat) { meldingen.push(`adres ${n} zonder straat niet overgenomen`); continue; }
    let { postcode, plaats } = ruw;
    if (!postcode) {
      const m = POSTCODE_VOOR.exec(plaats);
      if (m) { postcode = `${m[1]} ${m[2].toUpperCase()}`; plaats = m[3].trim(); meldingen.push(`adres ${n}: postcode uit het plaatsveld gehaald`); }
    } else {
      const m = POSTCODE.exec(postcode);
      if (m) postcode = `${m[1]} ${m[2].toUpperCase()}`;
      // staat dezelfde postcode ook vooraan in het plaatsveld (komt in de export voor), dan alleen de plaats houden
      const p = POSTCODE_VOOR.exec(plaats);
      if (p && `${p[1]} ${p[2].toUpperCase()}` === postcode) { plaats = p[3].trim(); meldingen.push(`adres ${n}: postcode uit het plaatsveld gehaald`); }
      else if (p) meldingen.push(`adres ${n}: de plaats begint met een andere postcode; kijk het adres na`);
    }
    adressen.push({ n, type: ruw.type, straat: ruw.straat, postcode, plaats, land: schoonLand(ruw.land) });
  }
  const factuur = adressen.find((a) => a.type === 'BILLING') || adressen.find((a) => !a.type) || adressen.find((a) => a.type === 'SHIPPING') || null;
  let verzend = adressen.find((a) => a.type === 'SHIPPING' && a !== factuur) || null;
  if (verzend && zelfdeAdres(verzend, factuur)) verzend = null;
  const anders = adressen.filter((a) => a !== factuur && a !== verzend && !zelfdeAdres(a, factuur) && !zelfdeAdres(a, verzend));
  if (anders.length) meldingen.push(`${anders.length} ander${anders.length === 1 ? ' adres' : 'e adressen'} niet overgenomen`);

  const klant = {
    naam, email, telefoon: schoonTelefoon(kolom('Telefoon 1')),
    straat: factuur ? factuur.straat : '', postcode: factuur ? factuur.postcode : '', plaats: factuur ? factuur.plaats : '',
    land: factuur ? factuur.land : 'Nederland',
    verzend_straat: verzend ? verzend.straat : '', verzend_postcode: verzend ? verzend.postcode : '',
    verzend_plaats: verzend ? verzend.plaats : '', verzend_land: verzend ? verzend.land : '',
  };
  // elke waarde hooguit MAX tekens; inkorten staat altijd in de meldingen
  for (const veld of Object.keys(klant)) {
    const basis = veld.replace(/^verzend_/, '');
    const max = MAX_KLANT[basis];
    if (max && klant[veld].length > max) {
      klant[veld] = klant[veld].slice(0, max).trim();
      meldingen.push(`${veld.startsWith('verzend_') ? 'verzend' : ''}${VELDNAAM[basis]} ingekort tot ${max} tekens`);
    }
  }
  return { klant, meldingen, bron: schoon(kolom('Bron')), email_sleutel: klant.email.toLowerCase(), naam_leeg: naamLeeg };
}

// ---------- Het hele bestand (criterium 3, 5 en 6) ----------
/**
 * Leest de tekst van een Wix-export.
 * bestaand: e-mailadressen van de klanten die er al zijn; eigen: de eigen adressen (route /api/beheer/klanten/eigen-adressen).
 * Geeft { soort: 'geen-wix', ontbreekt } | { soort: 'leeg' } | { soort: 'te-veel', aantal } |
 *       { soort: 'contacten', contacten: [{ nr, klant, meldingen, bron, kiesbaar, gekozen, reden }] }.
 */
export function leesContacten(tekst, { bestaand = [], eigen = [] } = {}) {
  const rijen = leesCsv(tekst);
  if (!rijen.length) return { soort: 'geen-wix', ontbreekt: [...VERPLICHT] };
  const [kop, ...data] = rijen;
  const { index, ontbreekt } = kolommen(kop);
  if (ontbreekt.length) return { soort: 'geen-wix', ontbreekt };
  if (!data.length) return { soort: 'leeg' };
  if (data.length > MAX_KLANTEN) return { soort: 'te-veel', aantal: data.length };
  const klein = (lijst) => new Set(lijst.map((e) => String(e || '').trim().toLowerCase()).filter(Boolean));
  const bestaandSet = klein(bestaand);
  const eigenSet = klein(eigen);
  const gezien = new Set();
  const contacten = data.map((rij, i) => {
    const kolom = (naam) => { const k = index.get(kopSleutel(naam)); return k === undefined ? '' : rij[k] ?? ''; };
    const { klant, meldingen, bron, email_sleutel: e, naam_leeg: naamLeeg } = zetOm(kolom);
    let kiesbaar = true;
    let reden = '';
    if (!klant.naam) { kiesbaar = false; reden = REDEN.niets; }
    else if (e && bestaandSet.has(e)) { kiesbaar = false; reden = REDEN.bestaat; }
    else if (e && gezien.has(e)) { kiesbaar = false; reden = REDEN.hoger; }
    else if (e && eigenSet.has(e)) reden = REDEN.eigen;
    else if (isWixTestcontact(e)) reden = REDEN.test;
    else if (naamLeeg) reden = REDEN.geenNaam;
    else if (BRON_UIT.includes(bron.toLowerCase())) reden = REDEN.bron(bron);
    if (e) gezien.add(e);
    return { nr: i + 1, klant, meldingen, bron, kiesbaar, gekozen: kiesbaar && !reden, reden };
  });
  return { soort: 'contacten', contacten };
}

/** Telling voor de samenvatting en de vaste balk. */
export function telling(contacten) {
  const kiesbaar = contacten.filter((c) => c.kiesbaar);
  return {
    totaal: contacten.length,
    kiesbaar: kiesbaar.length,
    gekozen: kiesbaar.filter((c) => c.gekozen).length,
    uit: kiesbaar.filter((c) => c.reden).length,
    niet: contacten.length - kiesbaar.length,
  };
}
