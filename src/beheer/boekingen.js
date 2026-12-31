// Beheer: boekingen (brief 2026-11-07-beheer-administratie, S2). Validatie van een boeking en de standaard btw-code per rubriek.
// Bedragen staan als gehele centen (R12). De bedragomzetting is dezelfde code als in het beheerscherm (public/beheer/reken.js).
// Elke fout is { veld: melding } in gewone taal met wat te doen (O18). Een boeking heeft in release 1 één rubriek
// (criterium 4); de opslag (tabel verdeling) laat later meer rubrieken toe.
// S3b (brief 2026-12-30-beheer-bank-kas): een rubriek moet bij de richting passen (KANTEN in public/beheer/rubriek-kanten.js,
// gedeeld met het invulscherm, de import en de export); anders 422 bij het veld rubriek. De import (importeren) blijft zoals hij was.
import { naarCenten, toonBedrag, geldigeDatum } from '../../public/beheer/reken.js';
import { KANTEN, pastBijKant } from '../../public/beheer/rubriek-kanten.js';

export { KANTEN };

export const MAX_BEDRAG = 100000000; // € 1.000.000,00 in centen
export const MAX = { omschrijving: 200, dagafschrift_nr: 20 };
export const RICHTINGEN = ['ontvangen', 'uitgegeven'];
export const REKENINGEN = ['bank', 'kas'];
export const BTW_CODES = [0, 1, 2];
const RUBRIEK_MAX = 15; // zoveel rubriekkolommen heeft de Excel (K–AA zonder N en P)

/** Uitleg bij de btw-code, zoals in de Excel: 1 = af te dragen (kolom I), 2 = voorbelasting (kolom J). */
export const BTW_UITLEG = { 0: 'geen btw', 1: 'af te dragen 21%', 2: 'voorbelasting 21%' };

/**
 * Standaard btw-code per rubriek (V9: het meest gebruikte in 2026; ter bevestiging door Carien en de accountant).
 * Altijd aan te passen in het invulscherm (O9).
 */
export const STANDAARD_BTW = {
  510: 0, // Privé (storting/opname)
  1300: 1, // Verkopen
  1400: 2, // Inkopen
  1500: 0, // Omzetbelasting (ontvangen/betaald)
  4000: 0, // Verzekering
  4100: 0, // Porto
  4200: 2, // Bedrijfsbenodigdheden
  4300: 0, // Rente/bank
  4400: 0, // Km-vergoeding
  4500: 2, // Kantoorkosten
  4600: 2, // Communicatie
  4700: 2, // Representatie
  4800: 2, // Overige
};
export const standaardBtw = (code) => (Object.prototype.hasOwnProperty.call(STANDAARD_BTW, code) ? STANDAARD_BTW[code] : 0);

// alleen tekst telt als invoer: een getal, object of lijst als omschrijving of datum geldt als leeg (en geeft dus een melding)
const tekst = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const geheel = (v) => (typeof v === 'number' && Number.isInteger(v) ? v : /^[0-9]{1,6}$/.test(tekst(v)) ? Number(tekst(v)) : null);
const VB_DATUM = (jaar) => `bijvoorbeeld 12-03-${jaar}`;

const ANDERE = { ontvangen: 'Uitgegeven', uitgegeven: 'Ontvangen' };
/** 422-melding bij een rubriek aan de andere kant (Ontwerprichting S3b punt 3). */
export const meldingAndereKant = (code, naam, richting) =>
  `Rubriek ${code}${naam ? ` ${naam}` : ''} hoort niet bij ${richting}. Kies een rubriek uit de lijst, of kies ${ANDERE[richting]}.`;

/**
 * Controleert een boeking voor het boekjaar `jaar` (het boekjaar zelf controleert de route: bestaat het, is het open).
 * invoer: { richting, bedrag, datum, omschrijving, rubriek, btw_code, rekening, dagafschrift_nr, verdeling? }
 *   verdeling (optioneel): [{ rubriek, bedrag }]; in release 1 precies één regel die optelt tot het bedrag.
 * rubrieken: de rubrieken die bestaan (tabel rubrieken), als codes of als { code, naam } (dan noemt de melding de naam).
 * Buiten de import moet de rubriek bij de richting passen (S3b, KANTEN).
 * importeren (S5): de verdeling is een lijst { rubriekcode, bedrag_cent } van nul of meer rubrieken die niet hoeft op te tellen.
 * Geeft { boeking: { jaar, datum, omschrijving, dagafschrift_nr, rekening, richting, bedrag_cent, btw_code, verdeling }, fouten }.
 */
export function controleerBoeking(invoer = {}, { jaar, rubrieken = [], importeren = false } = {}) {
  const fouten = {};
  const naamVan = new Map(rubrieken.map((r) => (r && typeof r === 'object' ? [Number(r.code), r.naam] : [Number(r), ''])));
  const bestaat = new Set(naamVan.keys());
  const b = { jaar };

  b.richting = RICHTINGEN.includes(invoer.richting) ? invoer.richting : null;
  if (!b.richting) fouten.richting = 'Kies Ontvangen of Uitgegeven.';

  const ruw = tekst(invoer.bedrag);
  const cent = ruw ? naarCenten(ruw) : null;
  if (!ruw || cent === null) fouten.bedrag = 'Vul een bedrag in, bijvoorbeeld 12,50.';
  else if (cent <= 0) fouten.bedrag = 'Vul een bedrag groter dan € 0,00 in, bijvoorbeeld 12,50. Een uitgave kies je met Uitgegeven, zonder minteken.';
  else if (cent > MAX_BEDRAG) fouten.bedrag = `Het bedrag is te hoog: maximaal ${toonBedrag(MAX_BEDRAG)}.`;
  b.bedrag_cent = cent;

  b.datum = tekst(invoer.datum);
  if (!geldigeDatum(b.datum)) fouten.datum = `Vul een datum in, ${VB_DATUM(jaar)}.`;
  else if (Number(b.datum.slice(0, 4)) !== Number(jaar)) fouten.datum = `Kies een datum in ${jaar}: dit is boekjaar ${jaar}.`;

  b.omschrijving = tekst(invoer.omschrijving);
  if (!b.omschrijving) fouten.omschrijving = 'Vul een omschrijving in, bijvoorbeeld: stof voor een kraamcadeaubox.';
  else if (b.omschrijving.length > MAX.omschrijving) fouten.omschrijving = `De omschrijving is te lang: maximaal ${MAX.omschrijving} tekens.`;

  const nr = tekst(invoer.dagafschrift_nr);
  b.dagafschrift_nr = nr || null;
  if (nr.length > MAX.dagafschrift_nr) fouten.dagafschrift_nr = `Het dagafschrift-nr is te lang: maximaal ${MAX.dagafschrift_nr} tekens.`;

  b.rekening = REKENINGEN.includes(invoer.rekening) ? invoer.rekening : null;
  if (!b.rekening) fouten.rekening = 'Kies Bank of Kas.';

  const btw = geheel(invoer.btw_code);
  b.btw_code = BTW_CODES.includes(btw) ? btw : null;
  if (b.btw_code === null) fouten.btw_code = 'Kies btw-code 0, 1 of 2.';

  // Rubriek en verdeling (criterium 3 en 4): de verdeling telt op tot het bedrag (controlekolommen AB–AD van de Excel 0)
  const regels = Array.isArray(invoer.verdeling) ? invoer.verdeling : [{ rubriek: invoer.rubriek, bedrag: invoer.bedrag }];
  b.verdeling = [];
  if (importeren) {
    // Import uit de Excel (S5): nul of meer rubrieken, elk één keer, bedragen in hele centen (ook negatief); een verdeling die
    // niet optelt mag (de Controle in Overzicht meldt hem); alleen een rubriek die niet bestaat of een vreemd bedrag is fout.
    if (regels.length > RUBRIEK_MAX) fouten.verdeling = 'Te veel rubrieken in één boeking.';
    const gezien = new Set();
    for (const r of regels.slice(0, RUBRIEK_MAX)) {
      const code = r && Number.isInteger(r.rubriekcode) ? r.rubriekcode : null;
      const deel = r && Number.isSafeInteger(r.bedrag_cent) && r.bedrag_cent !== 0 && Math.abs(r.bedrag_cent) <= MAX_BEDRAG ? r.bedrag_cent : null;
      if (code === null || !bestaat.has(code) || gezien.has(code)) { fouten.rubriek = 'Kies een rubriek uit de lijst.'; continue; }
      if (deel === null) { fouten.verdeling = 'Een bedrag in de verdeling klopt niet.'; continue; }
      gezien.add(code);
      b.verdeling.push({ rubriekcode: code, bedrag_cent: deel });
    }
    return { boeking: b, fouten };
  }
  if (!regels.length) fouten.rubriek = 'Kies een rubriek.';
  else if (regels.length > 1) fouten.rubriek = 'Kies één rubriek per boeking.';
  else {
    const r = regels[0] || {};
    const ruwCode = r.rubriek ?? r.rubriekcode;
    const code = geheel(ruwCode);
    // S3b (O65): geen rubriek gekozen → "Kies een rubriek."; een code die niet bestaat → "… uit de lijst."
    if (ruwCode == null || tekst(String(ruwCode)) === '') fouten.rubriek = 'Kies een rubriek.';
    else if (code === null || !bestaat.has(code)) fouten.rubriek = 'Kies een rubriek uit de lijst.';
    else if (b.richting && !pastBijKant(code, b.richting)) fouten.rubriek = meldingAndereKant(code, naamVan.get(code), b.richting);
    const deel = r.bedrag_cent != null ? geheel(r.bedrag_cent) : naarCenten(tekst(r.bedrag));
    if (!fouten.rubriek && !fouten.bedrag && deel !== cent) fouten.verdeling = 'De verdeling over de rubrieken telt niet op tot het bedrag.';
    b.verdeling = [{ rubriekcode: code, bedrag_cent: deel }];
  }
  return { boeking: b, fouten };
}
