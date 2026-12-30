// Beheer: saldi (brief 2026-11-07-beheer-administratie). Eén gedeelde rekenmodule: S7 gebruikt hem voor het eindsaldo van
// december (= beginsaldo van een volgend boekjaar); S3 (maandoverzicht), S5 (controle import) en S6 (export) bouwen hierop
// verder, zodat er nergens anders opnieuw wordt gerekend.
// Zoals de Excel: één saldo over bank en kas samen (V4); bij = alle ontvangsten (D en F), af = alle uitgaven (E en G);
// eindsaldo = begin + bij − af. Alles in gehele centen (R12), afronden alleen bij weergave.

/** Totaal ontvangen (bij) en uitgegeven (af) van een lijst boekingen ({ richting, bedrag_cent }). */
export function totalen(boekingen = []) {
  let bij = 0;
  let af = 0;
  for (const b of boekingen) {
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
