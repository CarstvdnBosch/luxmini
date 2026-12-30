// Beheer: een nieuw boekjaar beginnen (brief 2026-11-07-beheer-administratie, S7). Validatie van jaar, beginsaldo en rekeningnummer.
// Het rekeningnummer gaat door dezelfde IBAN-controle als de instellingen voor facturen (factuur.js), met dezelfde melding.
// Een beginsaldo mag negatief zijn (rood staan); bedragen in gehele centen (R12), met de omzetting van reken.js.
import { naarCenten, toonBedrag } from '../../public/beheer/reken.js';
import { geldigIban, schoonIban } from './factuur.js';
import { MAX_BEDRAG } from './boekingen.js';

export const JAAR_MIN = 2000;
export const JAAR_MAX = 2100; // zoals de CHECK in migrations/0001_beheer.sql

export const MELDING_JAAR = {
  ongeldig: 'Vul een jaar in, bijvoorbeeld 2027.',
  bestaat: (jaar) => `Boekjaar ${jaar} bestaat al. Kies het bij Boekjaar.`,
  volgend: (jaar) => `Het nieuwe boekjaar is ${jaar}: het jaar na je nieuwste boekjaar.`,
};

const tekst = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isInteger(v) ? String(v) : '');

/** "2027" of 2027 → 2027; anders null. */
export function jaarUit(v) {
  const t = tekst(v);
  if (!/^[0-9]{4}$/.test(t)) return null;
  const j = Number(t);
  return j >= JAAR_MIN && j <= JAAR_MAX ? j : null;
}

/**
 * Controleert de invoer voor een nieuw boekjaar.
 * invoer: { jaar, beginsaldo, iban }
 * Geeft { boekjaar: { jaar, beginsaldo_cent, iban }, fouten } met een melding per veld (O18).
 * Of het jaar al bestaat of het volgende jaar is, controleert de route (die kent de boekjaren).
 */
export function controleerBoekjaar(invoer = {}) {
  const fouten = {};
  const jaar = jaarUit(invoer.jaar);
  if (!jaar) fouten.jaar = MELDING_JAAR.ongeldig;

  const ruw = tekst(invoer.beginsaldo);
  const cent = ruw ? naarCenten(ruw) : null;
  if (cent === null) fouten.beginsaldo = 'Vul het beginsaldo in, bijvoorbeeld 1.234,56. Sta je rood, zet er dan een minteken voor: -50,00.';
  else if (Math.abs(cent) > MAX_BEDRAG) fouten.beginsaldo = `Het beginsaldo is te hoog: maximaal ${toonBedrag(MAX_BEDRAG)}.`;

  const iban = schoonIban(typeof invoer.iban === 'string' ? invoer.iban : '');
  if (!iban) fouten.iban = 'Vul het rekeningnummer (IBAN) van je zakelijke rekening in; het begint met de landcode, bijvoorbeeld NL.';
  else if (!geldigIban(iban)) fouten.iban = 'Dit IBAN klopt niet. Kijk het na op je bankpas of in je bankapp; het begint met de landcode, bijvoorbeeld NL.';

  return { boekjaar: { jaar, beginsaldo_cent: cent, iban }, fouten };
}
