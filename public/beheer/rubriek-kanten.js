// LUX mini — beheer: bij welke kant (ontvangen of uitgegeven) een rubriek hoort (brief 2026-12-30-beheer-bank-kas, S3b, punt 1 van
// de gekozen oplossing). Eén bron voor de Worker (validatie in src/beheer/boekingen.js, de Controle in src/beheer/saldi.js en
// GET /api/beheer/rubrieken) en het beheerscherm (de rubriekkeuze in boekingen.js). De kanten volgen de kolommen van de Excel:
// ontvangsten K 510, M 1300 en Q 1500; uitgaven L 510, O 1400, R 1500 en S–AA 4000–4800. Alleen 510 en 1500 horen bij beide kanten.
// tests/beheer-kanten.test.js toetst dat RUBRIEK (export-xlsx.js) en RUBRIEKKOLOMMEN (import-lezen.js) hier precies mee kloppen.

const BEIDE = Object.freeze(['ontvangen', 'uitgegeven']);
const ONTVANGEN = Object.freeze(['ontvangen']);
const UITGEGEVEN = Object.freeze(['uitgegeven']);

/** Rubriekcode → de kanten waar hij bij hoort. */
export const KANTEN = Object.freeze({
  510: BEIDE, // Privé (storting/opname): K storting, L opname
  1300: ONTVANGEN, // Verkopen: M
  1400: UITGEGEVEN, // Inkopen: O
  1500: BEIDE, // Omzetbelasting: Q ontvangen, R betaald
  4000: UITGEGEVEN, 4100: UITGEGEVEN, 4200: UITGEGEVEN, 4300: UITGEGEVEN, 4400: UITGEGEVEN, // Kosten: S–W
  4500: UITGEGEVEN, 4600: UITGEGEVEN, 4700: UITGEGEVEN, 4800: UITGEGEVEN, // Kosten: X–AA
});

/** De kanten van een rubriek ([] als de code niet bestaat). */
export const kantenVan = (code) => (Object.prototype.hasOwnProperty.call(KANTEN, Number(code)) ? KANTEN[Number(code)] : []);

/** Past de rubriek bij de richting van de boeking (ontvangen of uitgegeven)? */
export const pastBijKant = (code, richting) => kantenVan(code).includes(richting);

/**
 * Staat (een deel van) de verdeling van een boeking op een rubriek aan de andere kant? Zo'n boeking kan sinds S3b niet meer
 * worden ingevoerd (422), maar oude gegevens kunnen hem hebben; de Controle in Overzicht meldt hem dan.
 */
export const opAndereKant = (b) => !!b && (b.verdeling || []).some((d) => !pastBijKant(d && d.rubriekcode, b.richting));
