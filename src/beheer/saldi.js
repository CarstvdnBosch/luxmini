// Beheer: saldi (brief 2026-11-07-beheer-administratie; brief 2026-12-30-beheer-bank-kas, S3b). Eén gedeelde rekenmodule: S7
// gebruikt hem voor de eindsaldi van december (= beginsaldi van een volgend boekjaar); S3 (maandoverzicht), S5 (controle import)
// en S6 (export) bouwen hierop verder, zodat er nergens anders opnieuw wordt gerekend.
// Bank en kas zijn twee rekeningen (S3b): per maand en per rekening begin + bij − af = eind; de bank begint met het beginsaldo
// bank, de kas met het beginsaldo kas. Er is nergens één saldo van bank en kas samen. Alles in gehele centen (R12), afronden
// alleen bij weergave.

// De basisfuncties staan in public/beheer/saldi-basis.js, zodat het beheerscherm (import S5, export S6) dezelfde code gebruikt.
import {
  REKENINGEN, teltMee, vanRekening, totalen, eindsaldo, rekeningEindsaldo, eindsaldi, MAANDNAMEN, maandVan, verdelingKlopt, perMaand,
  maandSaldi, rekeningSaldi,
} from '../../public/beheer/saldi-basis.js';
import { opAndereKant } from '../../public/beheer/rubriek-kanten.js';

export {
  REKENINGEN, teltMee, vanRekening, totalen, eindsaldo, rekeningEindsaldo, eindsaldi, MAANDNAMEN, maandVan, verdelingKlopt, perMaand,
  maandSaldi, rekeningSaldi,
};

// ---------- Maandoverzicht en controle (S3, #46; S3b) ----------
// Per maand en per rekening zoals de Excel: beginsaldo januari = beginsaldo van het boekjaar (bank of kas); beginsaldo volgende
// maand = eindsaldo vorige maand; bij = ontvangsten, af = uitgaven van die rekening; eindsaldo = begin + bij − af. De weergave
// ("€ 1.234,56", "− € 12,50") gebeurt pas in het scherm (reken.js).
import { toonBedrag } from '../../public/beheer/reken.js';

const hoofd = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const zonderLijst = ({ begin_cent, bij_cent, af_cent, eind_cent, aantal }) => ({ begin_cent, bij_cent, af_cent, eind_cent, aantal });
const meervoud = (n) => `${n} ${n === 1 ? 'boeking' : 'boekingen'}`;

/**
 * Overzicht van een boekjaar: maandsaldi per rekening, jaartotaal per rekening en de controle (O6; S3b).
 *   jaar, beginsaldo_cent (bank), beginsaldo_kas_cent, boekingen: het boekjaar zelf
 *   vorig: { jaar, beginsaldo_cent, beginsaldo_kas_cent, boekingen } van het jaar ervoor, of null als dat niet bestaat
 * Geeft { jaar, maanden: [12 × { maand, aantal, afwijkend, andere_kant, bank: {…}, kas: {…} }], totaal: { bank, kas },
 * kas_in_gebruik, aantal, laatste_maand, controle }. kas_in_gebruik = er is minstens één kasboeking (het beginsaldo telt niet).
 * De controle toetst per maand (a) de boekingen waarvan de verdeling niet optelt, (c) de boekingen met een rubriek aan de andere
 * kant (S3b), en (b) per rekening of het beginsaldo van januari gelijk is aan het eindsaldo van december van het vorige jaar.
 * Volgorde per maand: beginsaldo bank, beginsaldo kas, verdeling, andere kant. Elk punt heeft de tekst in gewone taal.
 */
export function jaarOverzicht({ jaar, beginsaldo_cent = 0, beginsaldo_kas_cent = 0, boekingen = [], vorig = null }) {
  const begin = { bank: beginsaldo_cent, kas: beginsaldo_kas_cent };
  const saldi = Object.fromEntries(REKENINGEN.map((r) => [r, rekeningSaldi(begin[r], boekingen, r)]));
  const lijsten = perMaand(boekingen);
  const maanden = lijsten.map((lijst, i) => ({
    maand: i + 1,
    aantal: lijst.length,
    afwijkend: lijst.filter((b) => !verdelingKlopt(b)).map((b) => b.id),
    andere_kant: lijst.filter(opAndereKant).map((b) => b.id),
    bank: zonderLijst(saldi.bank[i]),
    kas: zonderLijst(saldi.kas[i]),
  }));
  const totaal = Object.fromEntries(REKENINGEN.map((r) => {
    const m = saldi[r];
    return [r, { begin_cent: m[0].begin_cent, bij_cent: m.reduce((s, x) => s + x.bij_cent, 0), af_cent: m.reduce((s, x) => s + x.af_cent, 0), eind_cent: m[11].eind_cent }];
  }));
  const laatste = maanden.reduce((l, m) => (m.aantal ? m.maand : l), 0);
  const punten = [];
  if (vorig) {
    const eindVorig = eindsaldi(vorig, vorig.boekingen || []);
    for (const r of REKENINGEN) {
      if (eindVorig[r] === totaal[r].begin_cent) continue;
      // Een jaar zonder boekingen heeft geen januarikop in Boekingen: dan geen maandlink, maar wat te doen (S3 ronde 3).
      // Het beginsaldo is na het aanmaken (nog) niet te wijzigen, dus de zin verwijst alleen naar het vorige jaar.
      punten.push(boekingen.length
        ? { maand: 1, soort: 'beginsaldo', rekening: r, vorig_eind_cent: eindVorig[r],
          tekst: `Januari ${jaar}: het beginsaldo ${r} wijkt af van het eindsaldo ${r} van december ${vorig.jaar}.`, link: `Naar januari ${jaar}` }
        : { maand: 1, soort: 'beginsaldo', rekening: r, vorig_eind_cent: eindVorig[r], link: null,
          tekst: `Het beginsaldo ${r} op 1 januari ${jaar} wijkt af van het eindsaldo ${r} van december ${vorig.jaar} (${toonBedrag(eindVorig[r])}). Controleer ${vorig.jaar}.` });
    }
  }
  for (const m of maanden) {
    const naam = MAANDNAMEN[m.maand - 1];
    const n = m.afwijkend.length;
    if (n) {
      punten.push({ maand: m.maand, soort: 'verdeling', aantal: n,
        tekst: `${hoofd(naam)} ${jaar}: bij ${meervoud(n)} telt de verdeling over de rubrieken niet op tot het bedrag.`,
        link: `Naar ${naam} ${jaar}` });
    }
    const k = m.andere_kant.length;
    if (k) {
      punten.push({ maand: m.maand, soort: 'andere-kant', aantal: k,
        tekst: `${hoofd(naam)} ${jaar}: bij ${meervoud(k)} past de rubriek niet bij ontvangen of uitgegeven.`,
        link: `Naar ${naam} ${jaar}` });
    }
  }
  punten.sort((a, b) => a.maand - b.maand); // stabiel: binnen een maand blijft de volgorde hierboven
  return {
    jaar, maanden, totaal, kas_in_gebruik: boekingen.some((b) => b && b.rekening === 'kas'), aantal: boekingen.length, laatste_maand: laatste,
    controle: { klopt: punten.length === 0, punten },
  };
}
