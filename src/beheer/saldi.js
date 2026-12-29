// Beheer: saldi (brief 2026-11-07-beheer-administratie). Eén gedeelde rekenmodule: S7 gebruikt hem voor het eindsaldo van
// december (= beginsaldo van een volgend boekjaar); S3 (maandoverzicht), S5 (controle import) en S6 (export) bouwen hierop
// verder, zodat er nergens anders opnieuw wordt gerekend.
// Zoals de Excel: één saldo over bank en kas samen (V4); bij = alle ontvangsten (D en F), af = alle uitgaven (E en G);
// eindsaldo = begin + bij − af. Alles in gehele centen (R12), afronden alleen bij weergave.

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

// ---------- Maandoverzicht en controle (S3, #46) ----------
// Per maand zoals de Excel: beginsaldo januari = beginsaldo van het boekjaar; beginsaldo volgende maand = eindsaldo vorige maand;
// bij = ontvangsten (bank en kas), af = uitgaven (bank en kas); eindsaldo = begin + bij − af. Alles in gehele centen; de
// weergave ("€ 1.234,56", "− € 12,50") gebeurt pas in het scherm (reken.js). S5 (controle eindsaldo bij import) en S6 (verwachte
// waarden in de export) gebruiken deze functies ook.
import { toonBedrag } from '../../public/beheer/reken.js';

export const MAANDNAMEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const hoofd = (t) => t.charAt(0).toUpperCase() + t.slice(1);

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
