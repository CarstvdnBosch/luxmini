// LUX mini — beheer: de saldi per maand (brief 2026-11-07-beheer-administratie, S3 en S5; brief 2026-12-30-beheer-bank-kas, S3b).
// Eén bron voor de Worker (src/beheer/saldi.js zet deze functies door) en het beheerscherm: de import (S5) en de export (S6) lezen
// en schrijven de Excel in de browser en rekenen met precies dezelfde functies als het overzicht in de Worker.
// S3b: bank en kas zijn twee rekeningen, elk met een eigen saldo. Per maand en per rekening: begin + bij − af = eind; de bank
// begint in januari met het beginsaldo bank (boekjaren.beginsaldo_cent), de kas met het beginsaldo kas (beginsaldo_kas_cent).
// Een bankboeking verandert het kassaldo nooit en een kasboeking het banksaldo nooit; er bestaat geen saldo van bank en kas samen.
// Zoals de Excel: C8/C10 (en E8/E10) zijn de bank (D en E), F en G de kas. Alles in gehele centen (R12).

export const REKENINGEN = ['bank', 'kas'];

/**
 * Telt een boeking mee in de saldi? Alleen met een leesbare datum "jjjj-mm-dd" (maand 1–12). Eén gedeeld filter voor
 * totalen, eindsaldo en maandSaldi, zodat het eindsaldo van december altijd gelijk is aan eindsaldo() (S3, ronde 2).
 * De validatie (S2) laat zo'n boeking niet toe; oude of geïmporteerde gegevens (S5) kunnen hem wel hebben.
 */
export const teltMee = (b) => maandVan(b) > 0;

/** De boekingen van één rekening ('bank' of 'kas'). */
export const vanRekening = (boekingen = [], rekening) => boekingen.filter((b) => b && b.rekening === rekening);

/**
 * Totaal ontvangen (bij) en uitgegeven (af) van een lijst boekingen ({ datum, richting, bedrag_cent }). De lijst is één rekening:
 * gebruik rekeningEindsaldo/rekeningSaldi (of vanRekening) om bank en kas nooit samen te tellen.
 */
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

/** Saldo na een lijst boekingen van één rekening: begin + bij − af. Voor het hele jaar is dat het eindsaldo van december. */
export function eindsaldo(beginsaldoCent, boekingen = []) {
  const { bij, af } = totalen(boekingen);
  return Math.trunc(Number(beginsaldoCent) || 0) + bij - af;
}

/** Eindsaldo december van één rekening van een boekjaar (de andere rekening telt niet mee). */
export const rekeningEindsaldo = (beginsaldoCent, boekingen, rekening) => eindsaldo(beginsaldoCent, vanRekening(boekingen, rekening));

/** Eindsaldo december van bank en kas apart: { bank, kas } (S7: het voorstel voor het volgende boekjaar). */
export function eindsaldi({ beginsaldo_cent = 0, beginsaldo_kas_cent = 0 } = {}, boekingen = []) {
  return { bank: rekeningEindsaldo(beginsaldo_cent, boekingen, 'bank'), kas: rekeningEindsaldo(beginsaldo_kas_cent, boekingen, 'kas') };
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

/** De boekingen per maand: twaalf lijsten (januari eerst); een boeking zonder leesbare datum staat nergens. */
export function perMaand(boekingen = []) {
  const lijsten = Array.from({ length: 12 }, () => []);
  for (const b of boekingen) if (teltMee(b)) lijsten[maandVan(b) - 1].push(b);
  return lijsten;
}

/**
 * Twaalf maanden met saldi van één rekening: [{ maand: 1–12, begin_cent, bij_cent, af_cent, eind_cent, aantal, afwijkend: [id, …] }].
 * afwijkend = de boekingen van die maand waarvan de verdeling niet optelt. De lijst is één rekening (zie rekeningSaldi).
 */
export function maandSaldi(beginsaldoCent, boekingen = []) {
  let saldo = Math.trunc(Number(beginsaldoCent) || 0);
  return perMaand(boekingen).map((lijst, i) => {
    const { bij, af } = totalen(lijst);
    const begin = saldo;
    saldo = begin + bij - af;
    return { maand: i + 1, begin_cent: begin, bij_cent: bij, af_cent: af, eind_cent: saldo, aantal: lijst.length,
      afwijkend: lijst.filter((b) => !verdelingKlopt(b)).map((b) => b.id) };
  });
}

/** Twaalf maanden met saldi van één rekening ('bank' of 'kas') uit alle boekingen van het jaar. */
export const rekeningSaldi = (beginsaldoCent, boekingen, rekening) => maandSaldi(beginsaldoCent, vanRekening(boekingen, rekening));
