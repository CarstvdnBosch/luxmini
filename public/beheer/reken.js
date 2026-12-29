// LUX mini — beheer: bedragen en btw van facturen (brief 2026-12-28-beheer-factuur, criteria 6–8).
// Eén bron voor het beheerscherm (public/beheer/facturen.js) en de Worker (src/beheer/factuur.js),
// zodat het scherm precies hetzelfde rekent als de factuur. Bedragen zijn altijd gehele centen.

export const TARIEVEN = [21, 9, 0];
export const MIN = '\u2212'; // het echte minteken

/**
 * Tekst → centen. "35", "35,00", "€ 35", "1.234,56", "-5", "− € 5,00", "35.5" → 3550.
 * Geeft null bij lege of ongeldige invoer (meer dan twee decimalen, letters, …).
 */
export function naarCenten(invoer) {
  if (typeof invoer === 'number') return Number.isFinite(invoer) ? Math.round(invoer * 100) : null;
  let t = String(invoer == null ? '' : invoer).trim().replace(/\s+/g, '').replace(/[\u2212\u2012\u2013]/g, '-');
  let neg = false;
  if (t.startsWith('-')) { neg = true; t = t.slice(1); }
  const valuta = /^(€|EUR)/i.test(t);
  t = t.replace(/^(€|EUR)/i, '');
  // "€ -5" mag ook, maar maar één minteken
  if (valuta && !neg && t.startsWith('-')) { neg = true; t = t.slice(1); }
  if (!t) return null;
  let geheel, deci = '';
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t) || /^\d+(,\d{1,2})?$/.test(t)) {
    // Nederlands: punt = duizendtal, komma = decimaal
    [geheel, deci = ''] = t.replace(/\./g, '').split(',');
  } else if (/^\d+\.\d{1,2}$/.test(t)) {
    // 35.5 of 35.50: punt als decimaalteken (telefoontoetsenbord)
    [geheel, deci] = t.split('.');
  } else if (/^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(t)) {
    // 1,234.56
    [geheel, deci] = t.replace(/,/g, '').split('.');
  } else {
    return null;
  }
  const cent = Number(geheel) * 100 + Number((deci + '00').slice(0, 2));
  if (!Number.isSafeInteger(cent)) return null;
  return neg ? -cent : cent;
}

/** Centen → "€ 1.234,56" (negatief: "− € 5,00"). */
export function toonBedrag(cent) {
  const n = Math.round(Number(cent) || 0);
  const abs = Math.abs(n);
  const euro = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const tekst = `€ ${euro},${String(abs % 100).padStart(2, '0')}`;
  return n < 0 ? `${MIN} ${tekst}` : tekst;
}

/** Centen → "35,00" (voor een invoerveld; negatief met "-"). */
export function bedragVeld(cent) {
  const n = Math.round(Number(cent) || 0);
  const abs = Math.abs(n);
  return `${n < 0 ? '-' : ''}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
}

/**
 * Btw uit een bedrag inclusief btw: afronden(incl × tarief / (100 + tarief)) op hele centen, half naar boven
 * (0,5 cent → 1 cent). Bij een negatief bedrag (creditfactuur, korting) gespiegeld, zodat een credit precies
 * het tegenovergestelde is van de factuur. Alleen gehele getallen, geen kommagetallen.
 */
export function btwUitIncl(inclCent, tarief) {
  const t = Number(tarief);
  if (!t) return 0;
  const abs = Math.abs(inclCent);
  const noemer = 100 + t;
  const btw = Math.floor((2 * abs * t + noemer) / (2 * noemer));
  return inclCent < 0 ? -btw : btw;
}

/**
 * Totalen van een factuur. regels: [{ aantal, prijs_cent (incl. btw, per stuk), tarief }].
 * Per tarief: incl = som van de regeltotalen, btw = btwUitIncl(incl), excl = incl − btw.
 * Geeft { regels: [regeltotaal…], perTarief: [{ tarief, incl, btw, excl }] (21, 9, 0; alleen gebruikte),
 *         excl, btw, totaal, alBetaald, openstaand }.
 */
export function berekenTotalen(regels, alBetaaldCent = 0) {
  const per = new Map();
  const regeltotalen = [];
  for (const r of regels || []) {
    const aantal = Math.trunc(Number(r.aantal) || 0);
    const prijs = Math.trunc(Number(r.prijs_cent) || 0);
    const tarief = Number(r.tarief);
    const totaal = aantal * prijs;
    regeltotalen.push(totaal);
    per.set(tarief, (per.get(tarief) || 0) + totaal);
  }
  const perTarief = TARIEVEN.filter((t) => per.has(t)).map((tarief) => {
    const incl = per.get(tarief);
    const btw = btwUitIncl(incl, tarief);
    return { tarief, incl, btw, excl: incl - btw };
  });
  // onbekende tarieven (komen door de validatie nooit in een factuur) tellen wel mee in het totaal
  const totaal = regeltotalen.reduce((a, b) => a + b, 0);
  const btw = perTarief.reduce((a, p) => a + p.btw, 0);
  const alBetaald = Math.trunc(Number(alBetaaldCent) || 0);
  return { regels: regeltotalen, perTarief, excl: totaal - btw, btw, totaal, alBetaald, openstaand: totaal - alBetaald };
}

/** "2027-01-04" → "04-01-2027" */
export function toonDatum(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
}

const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
/** "2027-01-04" → "4 januari 2027" */
export function toonDatumLang(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${Number(m[3])} ${MAANDEN[Number(m[2]) - 1]} ${m[1]}` : '';
}

/** Is dit een bestaande datum JJJJ-MM-DD? */
export function geldigeDatum(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3])
    && Number(m[1]) >= 2000 && Number(m[1]) <= 2100;
}

/** Datum + dagen (JJJJ-MM-DD). */
export function plusDagen(iso, dagen) {
  if (!geldigeDatum(iso)) return '';
  const [j, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(j, m - 1, d + Number(dagen || 0))).toISOString().slice(0, 10);
}

/** Factuurnummer per jaar: (2027, 3) → "2027-003" (drie cijfers, meer als nodig). */
export function factuurnummer(jaar, volgnummer) {
  return `${jaar}-${String(volgnummer).padStart(3, '0')}`;
}

/** IBAN in groepjes van 4: "NL00TEST0000000000" → "NL00 TEST 0000 0000 00". */
export function toonIban(iban) {
  return String(iban || '').replace(/\s+/g, '').toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');
}

/**
 * Hoeveel maanden het maandoverzicht toont (brief 2026-11-07-beheer-administratie, S3, Ontwerprichting punt 3; O35):
 * een voorbij jaar alle twaalf; het lopende jaar januari t/m de huidige maand, of t/m de laatste maand met boekingen als die
 * later is; een toekomstig jaar alleen t/m de laatste maand met boekingen. Nooit toekomstige maanden zonder boekingen.
 * laatsteMetBoekingen: 0 (geen boekingen) of 1–12. Geeft 0–12 (januari t/m die maand).
 */
export function zichtbareMaanden(jaar, laatsteMetBoekingen, nu = new Date()) {
  const laatste = Math.max(0, Math.min(12, Math.trunc(Number(laatsteMetBoekingen) || 0)));
  const dit = nu.getFullYear();
  if (jaar < dit) return 12;
  if (jaar === dit) return Math.max(nu.getMonth() + 1, laatste);
  return laatste;
}

/**
 * Stand van een kwartaal (1–4) voor het btw-blok (S4, Ontwerprichting S3/S4 punt 6; O40), op dezelfde maanden als het
 * maandoverzicht (zichtbareMaanden): 'nog-niet' als de eerste maand van het kwartaal nog niet zichtbaar is (nooit € 0,00 tonen),
 * 'klaar' als het kwartaal helemaal voorbij is (eerder jaar, of het lopende jaar na de laatste maand van het kwartaal),
 * anders 'lopend' ("(loopt nog)"; ook een kwartaal met boekingen in de toekomst, want dat is nog niet af).
 */
export function kwartaalStand(jaar, kwartaal, laatsteMetBoekingen, nu = new Date()) {
  const eerste = 3 * kwartaal - 2;
  const laatste = 3 * kwartaal;
  if (eerste > zichtbareMaanden(jaar, laatsteMetBoekingen, nu)) return 'nog-niet';
  const dit = nu.getFullYear();
  if (jaar < dit || (jaar === dit && laatste < nu.getMonth() + 1)) return 'klaar';
  return 'lopend';
}

/** Laatste dag van een maand (maand 1–12): (2027, 2) → 28. */
export function laatsteDag(jaar, maand) {
  return new Date(Date.UTC(jaar, maand, 0)).getUTCDate();
}

/** Maandnaam (maand 1–12), met hoofdletter als groot = true: (3) → "maart", (3, true) → "Maart". */
export function maandNaam(maand, groot = false) {
  const n = MAANDEN[maand - 1] || '';
  return groot ? n.charAt(0).toUpperCase() + n.slice(1) : n;
}
