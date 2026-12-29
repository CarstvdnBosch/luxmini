// Beheer: facturen (brief 2026-12-28-beheer-factuur). Validatie, controle van IBAN en btw-id, status en de printweergave.
// Rekenen (btw per tarief, bedragen, datums) staat in public/beheer/reken.js: dezelfde code als in het beheerscherm.
// Alle tekst van gebruikers wordt in de printweergave geëscaped (criterium 14). Geen mail, geen fetch naar buiten (criterium 30).
import {
  TARIEVEN, naarCenten, toonBedrag, berekenTotalen, toonDatum, toonDatumLang, geldigeDatum, toonIban, btwUitIncl,
} from '../../public/beheer/reken.js';
import { FORMATEN, FORMAAT_INHOUD, THEMAS, EIGEN_STOF, MATEN } from '../formulier.js';

export const MAX = { omschrijving: 300, titel: 120, opmerkingen: 2000, reden_nul: 300, betaallink: 300, naam: 120, straat: 120, postcode: 12, plaats: 80, land: 60, email: 254, telefoon: 30 };
export const PRIJS_GRENS = 1000000; // € 10.000,00 in centen
export const BETAALZIN = (dagen) => `Graag betalen binnen ${dagen} dagen o.v.v. het factuurnummer.`;

// Standaard bedrijfsgegevens (W1, W4; openbaar op luxmini.nl). E-mail, btw-id, IBAN en tenaamstelling vult Carien zelf in
// bij Instellingen: die staan nooit in de repository.
export const STANDAARD_INSTELLINGEN = {
  bedrijfsnaam: 'LUX mini', straat: 'Sperwerstraat 10', postcode: '6035 GH', plaats: 'Ospel', land: 'Nederland',
  email: '', telefoon: '06 – 43 79 16 18', kvk: '78234654', btw_id: '', iban: '', tenaamstelling: '', betaaltermijn_dagen: 30,
};

// ---------- Snel invullen (criterium 24): één bron, src/formulier.js ----------
export function snelInvullen() {
  return {
    formaten: FORMATEN.map((f) => ({ formaat: f, prijs_cent: Number(f) * 100, inhoud: FORMAAT_INHOUD[f] })),
    themas: THEMAS.map((t) => (t === EIGEN_STOF ? 'eigen stof of kleur' : t)),
    maten: MATEN.box_maat.filter((m) => m !== 'anders'),
  };
}

// ---------- Kleine hulpjes ----------
const tekst = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v)).replace(/\r\n?/g, '\n').trim();
const regel = (v) => tekst(v).replace(/\s+/g, ' ');

/** HTML-escape voor de printweergave. */
export function esc(v) {
  return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// ---------- IBAN en btw-id (criterium 14) ----------
// Lengte van het IBAN per EU-land (bron: SWIFT IBAN Registry).
export const IBAN_LENGTE = {
  AT: 20, BE: 16, BG: 22, CY: 28, CZ: 24, DE: 22, DK: 18, EE: 20, ES: 24, FI: 18, FR: 27, GR: 27, HR: 21, HU: 28,
  IE: 22, IT: 27, LT: 20, LU: 20, LV: 21, MT: 31, NL: 18, PL: 28, PT: 25, RO: 24, SE: 24, SI: 19, SK: 24,
};
export const schoonIban = (v) => tekst(v).replace(/[\s.-]+/g, '').toUpperCase();

/** mod-97 van een IBAN (ISO 13616): de eerste vier tekens naar achteren, letters → 10…35, rest bij 97 moet 1 zijn. */
export function iban97(iban) {
  const s = iban.slice(4) + iban.slice(0, 4);
  let rest = 0;
  for (const ch of s) {
    const n = /[0-9]/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    for (const c of n) rest = (rest * 10 + Number(c)) % 97;
  }
  return rest;
}

/** Geldig IBAN uit de EU (alleen vorm en controlegetal; zegt niets over of de rekening bestaat). */
export function geldigIban(v) {
  const iban = schoonIban(v);
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]+$/.test(iban)) return false;
  const lengte = IBAN_LENGTE[iban.slice(0, 2)];
  if (!lengte || iban.length !== lengte) return false;
  if (iban.slice(0, 2) === 'NL' && !/^NL[0-9]{2}[A-Z]{4}[0-9]{10}$/.test(iban)) return false;
  return iban97(iban) === 1;
}

export const schoonBtwId = (v) => tekst(v).replace(/[\s.]+/g, '').toUpperCase();
/** Btw-identificatienummer NL: NL + 9 cijfers + B + 2 cijfers. */
export const geldigBtwId = (v) => /^NL[0-9]{9}B[0-9]{2}$/.test(schoonBtwId(v));

const eenApenstaart = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);
const httpsLink = (v) => { try { const u = new URL(v); return u.protocol === 'https:' && !/\s/.test(v); } catch { return false; } };

// ---------- Validatie ----------
// Elke fout is { veld: melding }, in gewone taal met een voorbeeld (criterium 15). Velden van regels: "regels.0.prijs".

function lengte(fouten, veld, waarde, max, naam) {
  if (waarde.length > max) fouten[veld] = `${naam} is te lang: maximaal ${max} tekens.`;
}

/** Klant (concept of definitief: alleen de naam is verplicht; het adres pas bij definitief maken). */
export function controleerKlant(invoer = {}) {
  const fouten = {};
  const k = {};
  for (const veld of ['naam', 'straat', 'postcode', 'plaats', 'land', 'email', 'telefoon', 'verzend_straat', 'verzend_postcode', 'verzend_plaats', 'verzend_land']) {
    k[veld] = regel(invoer[veld]);
  }
  k.postcode = k.postcode.toUpperCase();
  k.verzend_postcode = k.verzend_postcode.toUpperCase();
  if (!k.land) k.land = 'Nederland';
  const verzend = !!(k.verzend_straat || k.verzend_postcode || k.verzend_plaats);
  if (!verzend) k.verzend_land = '';
  else if (!k.verzend_land) k.verzend_land = 'Nederland';
  if (!k.naam) fouten.naam = 'Vul de naam van de klant in, bijvoorbeeld Sanne de Vries.';
  const namen = { naam: 'De naam', straat: 'De straat', postcode: 'De postcode', plaats: 'De plaats', land: 'Het land', email: 'Het e-mailadres', telefoon: 'Het telefoonnummer' };
  for (const [veld, naam] of Object.entries(namen)) {
    lengte(fouten, veld, k[veld], MAX[veld], naam);
    if (veld !== 'naam' && veld !== 'email' && veld !== 'telefoon') lengte(fouten, 'verzend_' + veld, k['verzend_' + veld], MAX[veld], naam);
  }
  if (k.email && !eenApenstaart(k.email)) fouten.email = 'Vul een geldig e-mailadres in: met één @ en een punt erna, zonder spaties.';
  return { klant: k, fouten };
}

/** Is het factuuradres compleet (W2)? Geeft fouten per veld. */
export function controleerAdres(k) {
  const fouten = {};
  const reden = 'Dat moet op een definitieve factuur staan.';
  if (!k || !regel(k.naam)) fouten.naam = 'Vul de naam van de klant in. ' + reden;
  if (!k || !regel(k.straat)) fouten.straat = 'Vul het adres van de klant in, bijvoorbeeld Dorpsstraat 1. ' + reden;
  if (!k || !regel(k.postcode)) fouten.postcode = 'Vul de postcode in, bijvoorbeeld 1234 AB. ' + reden;
  if (!k || !regel(k.plaats)) fouten.plaats = 'Vul de plaats in, bijvoorbeeld Ospel. ' + reden;
  return fouten;
}

/** Instellingen (Je bedrijf · Btw · Betalen). */
export function controleerInstellingen(invoer = {}) {
  const fouten = {};
  const i = {};
  for (const veld of ['bedrijfsnaam', 'straat', 'postcode', 'plaats', 'land', 'email', 'telefoon', 'kvk', 'tenaamstelling']) i[veld] = regel(invoer[veld]);
  i.btw_id = schoonBtwId(invoer.btw_id);
  i.iban = schoonIban(invoer.iban);
  i.postcode = i.postcode.toUpperCase();
  if (!i.land) i.land = 'Nederland';
  if (!i.bedrijfsnaam) fouten.bedrijfsnaam = 'Vul de naam van je bedrijf in, bijvoorbeeld LUX mini.';
  lengte(fouten, 'bedrijfsnaam', i.bedrijfsnaam, MAX.naam, 'De naam');
  lengte(fouten, 'straat', i.straat, MAX.straat, 'De straat');
  lengte(fouten, 'postcode', i.postcode, MAX.postcode, 'De postcode');
  lengte(fouten, 'plaats', i.plaats, MAX.plaats, 'De plaats');
  lengte(fouten, 'land', i.land, MAX.land, 'Het land');
  lengte(fouten, 'telefoon', i.telefoon, MAX.telefoon, 'Het telefoonnummer');
  lengte(fouten, 'tenaamstelling', i.tenaamstelling, MAX.naam, 'De tenaamstelling');
  if (i.email && (!eenApenstaart(i.email) || i.email.length > MAX.email)) fouten.email = 'Vul een geldig e-mailadres in: met één @ en een punt erna, zonder spaties.';
  if (i.kvk && !/^[0-9]{8}$/.test(i.kvk)) fouten.kvk = 'Een KvK-nummer heeft 8 cijfers.';
  if (i.btw_id && !geldigBtwId(i.btw_id)) fouten.btw_id = 'Dit btw-id klopt niet. De vorm is NL, 9 cijfers, de letter B en 2 cijfers.';
  if (i.iban && !geldigIban(i.iban)) fouten.iban = 'Dit IBAN klopt niet. Kijk het na op je bankpas of in je bankapp; het begint met de landcode, bijvoorbeeld NL.';
  const dagen = String(invoer.betaaltermijn_dagen ?? '').trim();
  if (!/^[0-9]{1,3}$/.test(dagen) || Number(dagen) < 1 || Number(dagen) > 365) fouten.betaaltermijn_dagen = 'Vul een aantal dagen in tussen 1 en 365, bijvoorbeeld 30.';
  else i.betaaltermijn_dagen = Number(dagen);
  return { instellingen: i, fouten };
}

/** Zijn de gegevens voor een definitieve factuur er (W3, criterium 13)? */
export const instellingenCompleet = (i) => !!(i && i.btw_id && i.iban && i.tenaamstelling && i.bedrijfsnaam);

/**
 * Inhoud van een concept (criterium 13: concept opslaan vraagt alleen een klant met naam).
 * Wat is ingevuld moet wel kloppen (een prijs moet een bedrag zijn), anders kan het niet in de database.
 * invoer: { klant_id, titel, uitgiftedatum, vervaldatum, leverdatum, opmerkingen, reden_nul, betaallink, al_betaald, regels: [{ omschrijving, aantal, prijs, tarief }] }
 */
export function controleerConcept(invoer = {}, { soort = 'factuur' } = {}) {
  const fouten = {};
  const f = {
    klant_id: Number.isSafeInteger(Number(invoer.klant_id)) && Number(invoer.klant_id) > 0 ? Number(invoer.klant_id) : null,
    titel: regel(invoer.titel),
    uitgiftedatum: regel(invoer.uitgiftedatum),
    vervaldatum: soort === 'credit' ? '' : regel(invoer.vervaldatum),
    leverdatum: regel(invoer.leverdatum),
    opmerkingen: tekst(invoer.opmerkingen),
    reden_nul: regel(invoer.reden_nul),
    betaallink: soort === 'credit' ? '' : regel(invoer.betaallink),
    regels: [],
  };
  if (!f.klant_id) fouten.klant = 'Kies een klant of vul een nieuwe klant in.';
  lengte(fouten, 'titel', f.titel, MAX.titel, 'De titel');
  lengte(fouten, 'opmerkingen', f.opmerkingen, MAX.opmerkingen, 'De opmerking');
  lengte(fouten, 'reden_nul', f.reden_nul, MAX.reden_nul, 'De reden');
  for (const [veld, naam] of [['uitgiftedatum', 'factuurdatum'], ['vervaldatum', 'vervaldatum'], ['leverdatum', 'leverdatum']]) {
    if (f[veld] && !geldigeDatum(f[veld])) fouten[veld] = `Vul een geldige ${naam} in, bijvoorbeeld 04-01-2027.`;
  }
  if (!fouten.uitgiftedatum && !fouten.vervaldatum && f.uitgiftedatum && f.vervaldatum && f.vervaldatum < f.uitgiftedatum) {
    fouten.vervaldatum = 'De vervaldatum ligt vóór de factuurdatum. Kies een latere datum.';
  }
  if (f.betaallink && (f.betaallink.length > MAX.betaallink || !httpsLink(f.betaallink))) {
    fouten.betaallink = 'Vul een link in die begint met https://, bijvoorbeeld https://betalen.voorbeeld.nl/123 (maximaal 300 tekens).';
  }
  const betaald = String(invoer.al_betaald ?? '').trim();
  f.al_betaald_cent = soort === 'credit' || betaald === '' ? 0 : naarCenten(betaald);
  if (f.al_betaald_cent === null || f.al_betaald_cent < 0) { fouten.al_betaald = 'Vul een bedrag in, bijvoorbeeld 35,00 (of laat het leeg).'; f.al_betaald_cent = 0; }
  const regels = Array.isArray(invoer.regels) ? invoer.regels : [];
  if (regels.length > 200) fouten.regels = 'Een factuur heeft maximaal 200 regels.';
  regels.slice(0, 200).forEach((r, n) => {
    const p = `regels.${n}.`;
    const omschrijving = tekst(r && r.omschrijving);
    const aantalTekst = String(r && r.aantal != null ? r.aantal : '').trim();
    const aantal = aantalTekst === '' ? 1 : /^[0-9]{1,3}$/.test(aantalTekst) ? Number(aantalTekst) : NaN;
    const prijsTekst = r && r.prijs_cent != null && r.prijs == null ? r.prijs_cent / 100 : r && r.prijs;
    const prijs = String(prijsTekst ?? '').trim() === '' ? 0 : naarCenten(prijsTekst);
    const tarief = Number(r && r.tarief != null && r.tarief !== '' ? r.tarief : 21);
    lengte(fouten, p + 'omschrijving', omschrijving, MAX.omschrijving, 'De omschrijving');
    if (!(aantal >= 1 && aantal <= 999)) fouten[p + 'aantal'] = 'Vul een aantal in van 1 tot en met 999, bijvoorbeeld 1.';
    if (prijs === null) fouten[p + 'prijs'] = 'Vul een prijs in, bijvoorbeeld 35,00.';
    else if (Math.abs(prijs) > PRIJS_GRENS) fouten[p + 'prijs'] = 'De prijs per stuk ligt tussen − € 10.000,00 en € 10.000,00.';
    if (!TARIEVEN.includes(tarief)) fouten[p + 'tarief'] = 'Kies 21 %, 9 % of 0 %.';
    f.regels.push({ omschrijving, aantal: aantal >= 1 && aantal <= 999 ? aantal : 1, prijs_cent: prijs !== null && Math.abs(prijs) <= PRIJS_GRENS ? prijs : 0, tarief: TARIEVEN.includes(tarief) ? tarief : 21 });
  });
  return { factuur: f, fouten };
}

/**
 * Mag dit concept definitief worden (criterium 13)? factuur: zoals uit de opslag (met regels), klant en instellingen.
 * Geeft { fouten, instellingenOntbreken }.
 */
export function controleerDefinitief(factuur, klant, instellingen) {
  const fouten = {};
  const credit = factuur.soort === 'credit';
  for (const [veld, melding] of Object.entries(controleerAdres(klant))) fouten['klant.' + veld] = melding;
  if (klant && klant.email && !eenApenstaart(klant.email)) fouten['klant.email'] = 'Vul een geldig e-mailadres in: met één @ en een punt erna, zonder spaties.';
  if (!factuur.regels || factuur.regels.length === 0) fouten.regels = 'Voeg minstens één regel toe.';
  (factuur.regels || []).forEach((r, n) => {
    const p = `regels.${n}.`;
    if (!tekst(r.omschrijving)) fouten[p + 'omschrijving'] = 'Vul een omschrijving in, bijvoorbeeld Kraamcadeaubox € 35.';
    if (!r.prijs_cent) fouten[p + 'prijs'] = 'Vul een prijs in, bijvoorbeeld 35,00.';
  });
  if (!factuur.uitgiftedatum || !geldigeDatum(factuur.uitgiftedatum)) fouten.uitgiftedatum = 'Vul de factuurdatum in, bijvoorbeeld 04-01-2027.';
  if (!credit && (!factuur.vervaldatum || !geldigeDatum(factuur.vervaldatum))) fouten.vervaldatum = 'Vul de vervaldatum in, bijvoorbeeld 03-02-2027.';
  else if (!credit && factuur.uitgiftedatum && factuur.vervaldatum < factuur.uitgiftedatum) fouten.vervaldatum = 'De vervaldatum ligt vóór de factuurdatum. Kies een latere datum.';
  if (factuur.leverdatum && !geldigeDatum(factuur.leverdatum)) fouten.leverdatum = 'Vul een geldige leverdatum in, bijvoorbeeld 11-01-2027 (of laat het leeg).';
  const totalen = berekenTotalen(factuur.regels, factuur.al_betaald_cent);
  if ((factuur.regels || []).some((r) => Number(r.tarief) === 0) && !tekst(factuur.reden_nul)) {
    fouten.reden_nul = 'Vul de reden voor 0 % btw in, bijvoorbeeld "Vrijgesteld van btw".';
  }
  if (!credit) {
    for (const p of totalen.perTarief) {
      if (p.incl < 0) fouten.totaal = `Het totaal met ${p.tarief} % btw is negatief. Een korting mag niet groter zijn dan de regels met hetzelfde tarief.`;
    }
    if (factuur.al_betaald_cent > totalen.totaal) fouten.al_betaald = `Al betaald is meer dan het totaal (${toonBedrag(totalen.totaal)}).`;
  } else if (totalen.totaal >= 0) {
    fouten.totaal = 'Een creditfactuur heeft een minbedrag als totaal.';
  }
  const instellingenOntbreken = !instellingenCompleet(instellingen);
  if (instellingenOntbreken) fouten.instellingen = 'Vul eerst je btw-id en IBAN in bij Instellingen.';
  return { fouten, instellingenOntbreken };
}

/**
 * Creditfactuur (criterium 10, ronde 2): per tarief nooit meer crediteren dan op de oorspronkelijke factuur stond,
 * en per tarief nooit een plusbedrag. Geeft { totaal: melding } of {}.
 */
export function controleerCreditBedrag(regels, origineel) {
  const c = berekenTotalen(regels).perTarief;
  const o = berekenTotalen(origineel.regels).perTarief;
  for (const p of c) {
    const max = (o.find((x) => x.tarief === p.tarief) || { incl: 0 }).incl;
    if (p.incl > 0) return { totaal: `Met ${p.tarief} % btw staat er een plusbedrag op de creditfactuur (${toonBedrag(p.incl)}). Een creditfactuur heeft alleen minbedragen.` };
    if (-p.incl > max) return { totaal: `Met ${p.tarief} % btw crediteer je ${toonBedrag(-p.incl)}, meer dan de ${toonBedrag(max)} op factuur ${origineel.nummer}. Maak het bedrag kleiner.` };
  }
  return {};
}

/** Betaling vastleggen: al betaald (totaal tot nu toe) en de datum. */
export function controleerBetaling(invoer, totaal) {
  const fouten = {};
  const cent = naarCenten(invoer && invoer.al_betaald);
  const datum = regel(invoer && invoer.betaald_op);
  if (cent === null || cent < 0) fouten.al_betaald = 'Vul een bedrag in, bijvoorbeeld 35,00.';
  else if (cent > totaal) fouten.al_betaald = `Dat is meer dan het totaal van de factuur (${toonBedrag(totaal)}).`;
  if (cent > 0 && !geldigeDatum(datum)) fouten.betaald_op = 'Vul de datum van de betaling in, bijvoorbeeld 10-01-2027.';
  if (cent === 0 && datum && !geldigeDatum(datum)) fouten.betaald_op = 'Vul een geldige datum in, bijvoorbeeld 10-01-2027.';
  return { betaling: { al_betaald_cent: cent || 0, betaald_op: cent > 0 ? datum : '' }, fouten };
}

// ---------- Status (lijst en scherm) ----------
/** 'concept' | 'credit' | 'betaald' | 'vervallen' | 'open' */
export function statusVan(f, totaal, vandaag) {
  if (f.status !== 'definitief') return 'concept';
  if (f.soort === 'credit') return 'credit';
  if (f.al_betaald_cent >= totaal) return 'betaald';
  if (f.vervaldatum && vandaag && f.vervaldatum < vandaag) return 'vervallen';
  return 'open';
}

// ---------- Kopie bij definitief maken (criterium 1: vast op de factuur) ----------
const KLANT_VELDEN = ['naam', 'straat', 'postcode', 'plaats', 'land', 'email', 'telefoon', 'verzend_straat', 'verzend_postcode', 'verzend_plaats', 'verzend_land'];
const BEDRIJF_VELDEN = ['bedrijfsnaam', 'straat', 'postcode', 'plaats', 'land', 'email', 'telefoon', 'kvk', 'btw_id', 'iban', 'tenaamstelling', 'betaaltermijn_dagen'];
export const kopieKlant = (k) => Object.fromEntries(KLANT_VELDEN.map((v) => [v, k && k[v] != null ? k[v] : '']));
export const kopieBedrijf = (i) => Object.fromEntries(BEDRIJF_VELDEN.map((v) => [v, i && i[v] != null ? i[v] : '']));

// ---------- Printweergave (criteria 20–23, Ontwerprichting 4 en 5, O14–O18) ----------
const regels = (...delen) => delen.filter((d) => d != null && String(d).trim() !== '').map(esc).join('<br>');
const adresRegel = (postcode, plaats) => [postcode, plaats].filter(Boolean).join('\u00a0\u00a0');
const buitenland = (land) => (land && land.toLowerCase() !== 'nederland' ? land : '');

/**
 * Eenheidsprijs exclusief btw (W10), alleen ter informatie: prijs incl. min de btw van één stuk, op centen
 * (zelfde afronding als btwUitIncl). De totalen per tarief blijven leidend (criterium 6).
 */
export function prijsExcl(prijsCent, tarief) { return prijsCent - btwUitIncl(prijsCent, tarief); }

/**
 * Kopregel onderaan pagina 2 en verder (@page-margevak; Chromium-print): "Factuur 2027-003 · pagina 2 van 3".
 * Eigen stylesheet per factuur, omdat de CSP geen inline stijl toestaat.
 */
export function paginaCss(f) {
  const naam = f.status !== 'definitief' ? (f.soort === 'credit' ? 'Concept creditfactuur' : 'Concept factuur') : `${f.soort === 'credit' ? 'Creditfactuur' : 'Factuur'} ${f.nummer}`;
  const tekst = String(naam).replace(/[^0-9A-Za-z \-]/g, '');
  return `@page { @bottom-right { content: "${tekst} \\00B7  pagina " counter(page) " van " counter(pages); font-family: 'Source Sans 3', sans-serif; font-size: 8pt; color: #202020; vertical-align: top; padding-top: 4mm; } }
@page :first { @bottom-right { content: none; } }
`;
}

/** Document-titel: "Factuur 2027-001 LUX mini" (de browser stelt die naam voor als bestandsnaam). */
export function documentTitel(f) {
  if (f.status !== 'definitief') return f.soort === 'credit' ? 'Concept creditfactuur LUX mini' : 'Concept factuur LUX mini';
  return `${f.soort === 'credit' ? 'Creditfactuur' : 'Factuur'} ${f.nummer} LUX mini`;
}

/**
 * Volledige HTML van de printweergave. f: factuur uit de opslag (met regels); klant en bedrijf: de vaste kopie
 * (definitief) of de huidige gegevens (concept). Geen inline script of stijl (CSP blijft gelijk).
 */
export function printHtml(f, klant, bedrijf) {
  const credit = f.soort === 'credit';
  const concept = f.status !== 'definitief';
  const t = berekenTotalen(f.regels, f.al_betaald_cent);
  const soort = credit ? 'Creditfactuur' : 'Factuur';
  const nummer = concept ? '' : f.nummer;
  const k = klant || {};
  const b = bedrijf || {};
  const verzendAnders = !!(k.verzend_straat || k.verzend_postcode || k.verzend_plaats);
  const leverAnders = f.leverdatum && f.leverdatum !== f.uitgiftedatum;

  const regelRijen = f.regels.map((r, n) => {
    const totaal = t.regels[n];
    const excl = prijsExcl(r.prijs_cent, r.tarief);
    return `<tr><td class="oms">${esc(r.omschrijving)}<span class="regel-detail">${esc(`${r.aantal} × ${toonBedrag(r.prijs_cent)} (excl. ${toonBedrag(excl)}) · ${r.tarief} %`)}</span></td>`
      + `<td class="n kol">${esc(r.aantal)}</td><td class="n kol">${esc(toonBedrag(excl))}</td><td class="n kol">${esc(toonBedrag(r.prijs_cent))}</td><td class="n kol">${esc(r.tarief)} %</td><td class="n">${esc(toonBedrag(totaal))}</td></tr>`;
  }).join('');

  const totaalRijen = [];
  for (const p of t.perTarief) {
    totaalRijen.push(`<tr><th scope="row">Bedrag excl. btw ${p.tarief} %</th><td>${esc(toonBedrag(p.excl))}</td></tr>`);
    totaalRijen.push(`<tr><th scope="row">Btw ${p.tarief} %</th><td>${esc(toonBedrag(p.btw))}</td></tr>`);
  }
  if (credit) {
    totaalRijen.push(`<tr class="open"><th scope="row">Totaal creditfactuur</th><td>${esc(toonBedrag(t.totaal))}</td></tr>`);
  } else if (t.alBetaald > 0) {
    totaalRijen.push(`<tr class="som"><th scope="row">Totaal incl. btw</th><td>${esc(toonBedrag(t.totaal))}</td></tr>`);
    totaalRijen.push(`<tr><th scope="row">Al betaald</th><td>${esc(toonBedrag(t.alBetaald))}</td></tr>`);
    totaalRijen.push(`<tr class="open"><th scope="row">Nog te betalen</th><td>${esc(toonBedrag(t.openstaand))}</td></tr>`);
  } else {
    totaalRijen.push(`<tr class="som open"><th scope="row">Totaal incl. btw</th><td>${esc(toonBedrag(t.totaal))}</td></tr>`);
  }

  const betaalNummer = concept ? '(nummer volgt)' : nummer;
  const dagen = Number(b.betaaltermijn_dagen) || 30;
  const termijn = f.uitgiftedatum && f.vervaldatum ? Math.round((Date.parse(f.vervaldatum) - Date.parse(f.uitgiftedatum)) / 86400000) : dagen;
  const betalen = credit ? '' : `<div class="blok betalen"><h2>Betalen</h2><dl>`
    + `<dt>IBAN</dt><dd>${esc(toonIban(b.iban)) || '<span class="leeg">nog niet ingevuld</span>'}</dd>`
    + `<dt>Ten name van</dt><dd>${esc(b.tenaamstelling) || '<span class="leeg">nog niet ingevuld</span>'}</dd>`
    + `<dt>Omschrijving</dt><dd>${esc(betaalNummer)}</dd>`
    + (f.betaallink ? `<dt class="link-kop">Betaallink</dt><dd class="link">${esc(f.betaallink)}</dd>` : '')
    + `</dl>${t.openstaand > 0 ? `<p class="betaalzin">${esc(BETAALZIN(termijn))}</p>` : ''}</div>`;

  const reden = t.perTarief.some((p) => p.tarief === 0) && f.reden_nul ? `<p class="reden"><span class="kopje">Reden 0 % btw</span> ${esc(f.reden_nul)}</p>` : '';
  const opmerkingen = f.opmerkingen ? `<div class="onder blok"><h2>Opmerkingen</h2><p class="opm">${esc(f.opmerkingen)}</p></div>` : '';

  return `<!doctype html>
<html lang="nl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>${esc(documentTitel(f))}</title>
  <link rel="icon" href="/assets/img/logo-luxmini.png">
  <link rel="stylesheet" href="/beheer/factuur.css">
  <link rel="stylesheet" href="/beheer/print/${esc(f.id)}/pagina.css" media="print">
  <script src="/beheer/print.js" defer></script>
</head>
<body>
  <a class="skip scherm" href="#blad">Naar de factuur</a>
  <div class="scherm boven">
    <div class="scherm-rij">
      <a class="terug" href="/beheer#factuur/${esc(f.id)}">← Terug naar de factuur</a>
      <button class="knop-hoofd" type="button" id="opslaan-pdf">Opslaan als PDF</button>
    </div>
    <p class="hulp">Op je computer of Android: kies bij Printer ‘Opslaan als PDF’.</p>
    <p class="hulp">Op een iPhone: tik op Deel, kies Afdrukken, tik weer op Deel en kies Bewaar in Bestanden.</p>
  </div>
  <main class="blad" id="blad" tabindex="-1">
    <header class="fkop">
      <img src="/beheer/logo-luxmini-donker-print.png" alt="LUX mini" width="412" height="143">
      <div class="soort">
        <h1>${soort}</h1>
        ${nummer ? `<p class="nr">${esc(nummer)}</p>` : ''}
        ${credit && f.credit_bij_nummer ? `<p class="credit-ref">Bij factuur ${esc(f.credit_bij_nummer)}${f.credit_bij_datum ? ` van ${esc(toonDatumLang(f.credit_bij_datum))}` : ''}</p>` : ''}
      </div>
    </header>
    ${concept ? '<p class="concept">Concept, geen geldige factuur</p>' : ''}
    <section class="partijen" aria-label="Gegevens">
      <div><h2>Van</h2><p>${regels(b.bedrijfsnaam, b.straat, adresRegel(b.postcode, b.plaats), buitenland(b.land), b.email, b.telefoon, b.kvk && `KvK ${b.kvk}`, b.btw_id && `Btw-id ${b.btw_id}`)}</p></div>
      <div><h2>Aan</h2><p>${regels(k.naam, k.straat, adresRegel(k.postcode, k.plaats), buitenland(k.land), k.email, k.telefoon)}</p>
        ${verzendAnders ? `<h2 class="sub">Verzendadres</h2><p>${regels(k.verzend_straat, adresRegel(k.verzend_postcode, k.verzend_plaats), buitenland(k.verzend_land))}</p>` : ''}</div>
      <div><h2>Gegevens</h2><dl class="feiten">
        <dt>Factuurdatum</dt><dd class="datum">${esc(toonDatum(f.uitgiftedatum)) || '–'}</dd>
        ${!credit ? `<dt>Vervaldatum</dt><dd class="datum">${esc(toonDatum(f.vervaldatum)) || '–'}</dd>` : ''}
        ${leverAnders ? `<dt>Leverdatum</dt><dd class="datum">${esc(toonDatum(f.leverdatum))}</dd>` : ''}
      </dl></div>
    </section>
    ${f.titel ? `<p class="titel">${esc(f.titel)}</p>` : ''}
    <table class="regels">
      <caption class="sr-only">Regels van de ${soort.toLowerCase()}</caption>
      <thead><tr><th scope="col">Omschrijving</th><th scope="col" class="n kol">Aantal</th><th scope="col" class="n kol">Prijs excl. btw</th><th scope="col" class="n kol">Prijs incl. btw</th><th scope="col" class="n kol">Btw</th><th scope="col" class="n">Totaal</th></tr></thead>
      <tbody>${regelRijen}</tbody>
    </table>
    <div class="slot${credit ? ' zonder-betalen' : ''}">
      ${betalen}
      <div class="tot-kolom">
        <table class="totalen"><caption class="sr-only">Totalen</caption><tbody>${totaalRijen.join('')}</tbody></table>
        ${reden}
      </div>
    </div>
    ${opmerkingen}
  </main>
</body>
</html>`;
}
