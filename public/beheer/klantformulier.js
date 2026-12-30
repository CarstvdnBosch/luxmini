// LUX mini — beheer: het klantformulier (brief 2026-12-30-beheer-klanten, K1 criterium 3, K-O6).
// Eén component voor het factuurscherm (facturen.js, "Nieuwe klant" en "Wijzig") en het klantscherm (klanten.js):
// dezelfde velden, labels, volgorde, autocomplete en het vakje "Verzendadres is anders". De ids (k-naam, k-straat …)
// zijn overal gelijk, zodat de foutmeldingen van de Worker (controleerKlant) bij het juiste veld komen.
// h en veld komen van de aanroeper (facturen.js), zodat er maar één manier is om velden te maken.

export const KLANTVELDEN = [
  ['naam', 'Naam', { autocomplete: 'name' }],
  ['straat', 'Straat en huisnummer', { autocomplete: 'address-line1' }],
  ['postcode', 'Postcode', { autocomplete: 'postal-code' }],
  ['plaats', 'Plaats', { autocomplete: 'address-level2' }],
  ['land', 'Land', { autocomplete: 'country-name', hulp: 'Staat op Nederland. Alleen als het anders is, komt het op de factuur.' }],
  ['email', 'E-mail (optioneel)', { type: 'email', autocomplete: 'email', spellcheck: 'false' }],
  ['telefoon', 'Telefoon (optioneel)', { type: 'tel', autocomplete: 'tel' }],
];
export const VERZENDVELDEN = [
  ['verzend_straat', 'Straat en huisnummer (verzenden)', { autocomplete: 'shipping address-line1' }],
  ['verzend_postcode', 'Postcode (verzenden)', { autocomplete: 'shipping postal-code' }],
  ['verzend_plaats', 'Plaats (verzenden)', { autocomplete: 'shipping address-level2' }],
  ['verzend_land', 'Land (verzenden)', { autocomplete: 'shipping country-name' }],
];

/** Heeft de klant een apart verzendadres? */
export const heeftVerzendadres = (k) => !!(k && (k.verzend_straat || k.verzend_postcode || k.verzend_plaats));

/** De velden van een klant, ingevuld met k. Geeft het blok (div.klant-velden). */
export function klantVelden({ h, veld, klant = {} }) {
  const k = klant || {};
  const blok = h('div', { class: 'klant-velden' });
  for (const [kk, label, opties] of KLANTVELDEN) {
    const { hulp, type, ...attrs } = opties;
    blok.append(veld({ id: 'k-' + kk, label, type: type || 'text', waarde: k[kk] ?? (kk === 'land' ? 'Nederland' : ''), hulp, attrs }));
  }
  const anders = heeftVerzendadres(k);
  const vinkje = h('input', { type: 'checkbox', id: 'k-verzend-anders' });
  vinkje.checked = anders;
  const verzend = h('div', { class: 'verzend-velden', hidden: !anders });
  for (const [kk, label, opties] of VERZENDVELDEN) verzend.append(veld({ id: 'k-' + kk, label, waarde: k[kk] || (kk === 'verzend_land' ? 'Nederland' : ''), attrs: opties }));
  vinkje.addEventListener('change', () => { verzend.hidden = !vinkje.checked; });
  blok.append(h('div', { class: 'vinkje' }, vinkje, h('label', { for: 'k-verzend-anders', text: 'Verzendadres is anders' })), verzend);
  return blok;
}

/** De ingevulde waarden (zonder verzendadres als het vakje uit staat), bovenop basis (bijv. id en versie). */
export function klantUitVelden(houder, basis = {}) {
  const k = { ...(basis || {}) };
  for (const [kk] of KLANTVELDEN) k[kk] = houder.querySelector('#k-' + kk).value;
  const anders = houder.querySelector('#k-verzend-anders').checked;
  for (const [kk] of VERZENDVELDEN) k[kk] = anders ? houder.querySelector('#k-' + kk).value : '';
  return k;
}
