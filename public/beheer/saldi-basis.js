// LUX mini — beheer: de saldi per maand (brief 2026-11-07-beheer-administratie, S3 en S5). Eén bron voor de Worker
// (src/beheer/saldi.js zet deze functies door) en het beheerscherm: de import (S5) leest de Excel in de browser en rekent de
// voorvertoning met precies dezelfde functies als het overzicht in de Worker.
// Zoals de Excel: bij = alle ontvangsten (D en F), af = alle uitgaven (E en G); eindsaldo = begin + bij − af (V4); in centen (R12).

/**
 * Telt een boeking mee in de saldi? Alleen met een leesbare datum "jjjj-mm-dd" (maand 1–12). Eén gedeeld filter voor
 * totalen, eindsaldo en maandSaldi, zodat het eindsaldo van december altijd gelijk is aan eindsaldo() (S3, ronde 2).
 * De validatie (S2) laat zo'n boeking niet toe; oude of geïmporteerde gegevens (S5) kunnen hem wel hebben.
 */
export const teltMee = (b) => maandVan(b) > 0;

/** Totaal ontvangen (bij) en uitgegeven (af) van een lijst boekingen ({ datum, richting, bedrag_cent }). */
export function totalen(boekingen = []) {
  let bij = 0;
  let af = 0;
  for (const b of boekingen) {
    if (!teltMee(b)) continue;
    const bedrag = Math.trunc(Number(b && b.bedrag_cent) || 0);
    if (b && b.richting === 'ontvangen') bij += bedrag;
    else if (b && b.richting === 'uitgegeven') af += bedrag;
  }
  return { bij, af };
}

/** Saldo na een lijst boekingen: begin + bij − af. Voor het hele jaar is dat het eindsaldo van december. */
export function eindsaldo(beginsaldoCent, boekingen = []) {
  const { bij, af } = totalen(boekingen);
  return Math.trunc(Number(beginsaldoCent) || 0) + bij - af;
}

export const MAANDNAMEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];

/** Maand (1–12) van een boeking uit de datum "jjjj-mm-dd"; 0 als de datum niet te lezen is. */
export function maandVan(b) {
  const m = /^[0-9]{4}-([0-9]{2})-/.exec(String((b && b.datum) || ''));
  const n = m ? Number(m[1]) : 0;
  return n >= 1 && n <= 12 ? n : 0;
}

/**
 * Telt de verdeling over de rubrieken op tot het bedrag? (de controlekolommen AB–AD van de Excel zijn dan 0)
 * Geen verdeling telt als "klopt niet". Nieuwe boekingen kunnen dit niet (validatie S2); oude of geïmporteerde (S5) wel.
 */
export function verdelingKlopt(b) {
  const v = (b && b.verdeling) || [];
  if (!v.length) return false;
  const som = v.reduce((s, d) => s + Math.trunc(Number(d && d.bedrag_cent) || 0), 0);
  return som === Math.trunc(Number(b.bedrag_cent) || 0);
}

/**
 * Twaalf maanden met saldi: [{ maand: 1–12, begin_cent, bij_cent, af_cent, eind_cent, aantal, afwijkend: [id, …] }].
 * afwijkend = de boekingen van die maand waarvan de verdeling niet optelt.
 */
export function maandSaldi(beginsaldoCent, boekingen = []) {
  const perMaand = Array.from({ length: 12 }, () => []);
  for (const b of boekingen) if (teltMee(b)) perMaand[maandVan(b) - 1].push(b);
  let saldo = Math.trunc(Number(beginsaldoCent) || 0);
  return perMaand.map((lijst, i) => {
    const { bij, af } = totalen(lijst);
    const begin = saldo;
    saldo = begin + bij - af;
    return { maand: i + 1, begin_cent: begin, bij_cent: bij, af_cent: af, eind_cent: saldo, aantal: lijst.length,
      afwijkend: lijst.filter((b) => !verdelingKlopt(b)).map((b) => b.id) };
  });
}
