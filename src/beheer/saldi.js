// Beheer: saldi (brief 2026-11-07-beheer-administratie). Eén gedeelde rekenmodule: S7 gebruikt hem voor het eindsaldo van
// december (= beginsaldo van een volgend boekjaar); S3 (maandoverzicht), S5 (controle import) en S6 (export) bouwen hierop
// verder, zodat er nergens anders opnieuw wordt gerekend.
// Zoals de Excel: één saldo over bank en kas samen (V4); bij = alle ontvangsten (D en F), af = alle uitgaven (E en G);
// eindsaldo = begin + bij − af. Alles in gehele centen (R12), afronden alleen bij weergave.

// De basisfuncties staan in public/beheer/saldi-basis.js, zodat het beheerscherm (de import, S5) dezelfde code gebruikt.
import { teltMee, totalen, eindsaldo, MAANDNAMEN, maandVan, verdelingKlopt, maandSaldi } from '../../public/beheer/saldi-basis.js';

export { teltMee, totalen, eindsaldo, MAANDNAMEN, maandVan, verdelingKlopt, maandSaldi };

// ---------- Maandoverzicht en controle (S3, #46) ----------
// Per maand zoals de Excel: beginsaldo januari = beginsaldo van het boekjaar; beginsaldo volgende maand = eindsaldo vorige maand;
// bij = ontvangsten (bank en kas), af = uitgaven (bank en kas); eindsaldo = begin + bij − af. Alles in gehele centen; de
// weergave ("€ 1.234,56", "− € 12,50") gebeurt pas in het scherm (reken.js). S5 (controle eindsaldo bij import) en S6 (verwachte
// waarden in de export) gebruiken deze functies ook.
import { toonBedrag } from '../../public/beheer/reken.js';

const hoofd = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * Overzicht van een boekjaar: maandsaldi, jaartotaal en de controle (O6; besluit hoofdsessie 29 dec.).
 *   jaar, beginsaldo_cent, boekingen: het boekjaar zelf
 *   vorig: { jaar, beginsaldo_cent, boekingen } van het jaar ervoor, of null als dat niet bestaat
 * De controle toetst (a) per maand de boekingen waarvan de verdeling niet optelt en (b) of het beginsaldo van januari
 * gelijk is aan het eindsaldo van december van het vorige jaar. Elk punt heeft de tekst in gewone taal.
 */
export function jaarOverzicht({ jaar, beginsaldo_cent, boekingen = [], vorig = null }) {
  const maanden = maandSaldi(beginsaldo_cent, boekingen);
  const begin = maanden[0].begin_cent;
  const totaal = {
    begin_cent: begin,
    bij_cent: maanden.reduce((s, m) => s + m.bij_cent, 0),
    af_cent: maanden.reduce((s, m) => s + m.af_cent, 0),
    eind_cent: maanden[11].eind_cent,
  };
  const laatste = maanden.reduce((l, m) => (m.aantal ? m.maand : l), 0);
  const punten = [];
  if (vorig) {
    const eindVorig = eindsaldo(vorig.beginsaldo_cent, vorig.boekingen || []);
    if (eindVorig !== begin) {
      // Een jaar zonder boekingen heeft geen januarikop in Boekingen: dan geen maandlink, maar wat te doen (S3 ronde 3).
      // Het beginsaldo is na het aanmaken (nog) niet te wijzigen, dus de zin verwijst alleen naar het vorige jaar.
      punten.push(boekingen.length
        ? { maand: 1, soort: 'beginsaldo', vorig_eind_cent: eindVorig,
          tekst: `Januari ${jaar}: het beginsaldo wijkt af van het eindsaldo van december ${vorig.jaar}.`, link: `Naar januari ${jaar}` }
        : { maand: 1, soort: 'beginsaldo', vorig_eind_cent: eindVorig, link: null,
          tekst: `Het beginsaldo op 1 januari ${jaar} wijkt af van het eindsaldo van december ${vorig.jaar} (${toonBedrag(eindVorig)}). Controleer ${vorig.jaar}.` });
    }
  }
  for (const m of maanden) {
    const n = m.afwijkend.length;
    if (!n) continue;
    const naam = MAANDNAMEN[m.maand - 1];
    punten.push({ maand: m.maand, soort: 'verdeling', aantal: n,
      tekst: `${hoofd(naam)} ${jaar}: bij ${n} ${n === 1 ? 'boeking' : 'boekingen'} telt de verdeling over de rubrieken niet op tot het bedrag.`,
      link: `Naar ${naam} ${jaar}` });
  }
  punten.sort((a, b) => a.maand - b.maand);
  return { jaar, maanden, totaal, aantal: boekingen.length, laatste_maand: laatste, controle: { klopt: punten.length === 0, punten } };
}
