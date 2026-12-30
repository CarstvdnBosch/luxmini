// LUX mini — beheer: facturen (brief 2026-12-28-beheer-factuur, Ontwerprichting 1–6, O1–O19).
// Schermen achter # in de tab Facturen: #facturen (lijst), #factuur/nieuw, #factuur/<id>, #facturen/instellingen.
// Alle tekst van gebruikers gaat via textContent in beeld (nooit innerHTML). Knoppen om te maken of te wijzigen worden
// voor rol lezen niet gemaakt (O2). Rekenen gebeurt met dezelfde code als de Worker (reken.js).
import { naarCenten, toonBedrag, bedragVeld, berekenTotalen, toonDatum, plusDagen, geldigeDatum, toonIban } from './reken.js';
import { klantVelden, klantUitVelden } from './klantformulier.js';
import { toonKlanten, toonKlant } from './klanten.js';
import { toonKlantenImport } from './klanten-import.js';

const app = document.getElementById('facturen-app');
const statusRegel = document.getElementById('factuur-status');
const paneel = document.getElementById('paneel-facturen');
// Klanten: eigen tab en paneel (besluit Carst 30 dec.), met een eigen statusmelding; de adressen regelt dit bestand
const klantenApp = document.getElementById('klanten-app');
const klantStatus = document.getElementById('klant-status');
if (app) start();

// ---------- Hulp ----------
function h(tag, attrs, ...kinderen) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const kind of kinderen.flat(Infinity)) if (kind != null && kind !== false) el.append(kind instanceof Node ? kind : document.createTextNode(String(kind)));
  return el;
}
const leeg = (el) => { while (el.firstChild) el.removeChild(el.firstChild); };
let teller = 0;
const nieuwId = (voor) => `${voor}-${++teller}`;

// Zichtbare statusmelding direct onder de paginakop (ontwerpgate ronde 2): blijft staan tot de volgende wijziging
// of tot je naar een ander scherm gaat; role="status" leest hem voor.
let meldingMeenemen = false;
/** meenemen: de melding blijft staan op het volgende scherm (bijv. "Concept weggehaald" op de lijst). */
function meld(tekst, meenemen = false, regel = statusRegel) {
  if (!regel) return;
  meldingMeenemen = meenemen;
  regel.textContent = '';
  setTimeout(() => { regel.textContent = tekst; }, 30);
}
function wisMelding() { for (const r of [statusRegel, klantStatus]) if (r && r.textContent) r.textContent = ''; }

async function api(pad, { methode = 'GET', body } = {}) {
  const opties = { method: methode, credentials: 'same-origin', headers: { Accept: 'application/json' } };
  if (body !== undefined) { opties.headers['Content-Type'] = 'application/json'; opties.body = JSON.stringify(body); }
  try {
    const res = await fetch('/api/beheer/' + pad, opties);
    let data = {};
    try { data = await res.json(); } catch { data = {}; }
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: { fout: 'Geen verbinding. Controleer je internet en probeer het opnieuw.' } };
  }
}

const vandaagLokaal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
function datumTijd(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const STATUS = {
  concept: { tekst: 'Concept', klasse: 'concept' },
  open: { tekst: 'Open', klasse: 'open' },
  vervallen: { tekst: 'Open · vervallen', klasse: 'open' },
  betaald: { tekst: 'Betaald', klasse: 'betaald' },
  credit: { tekst: 'Credit', klasse: 'credit' },
};
const statusLabel = (weergave) => { const s = STATUS[weergave] || STATUS.concept; return h('span', { class: `status ${s.klasse}`, text: s.tekst }); };
const titelVan = (f) => (f.status === 'definitief' ? `${f.soort === 'credit' ? 'Creditfactuur' : 'Factuur'} ${f.nummer}` : f.soort === 'credit' ? 'Creditfactuur (concept)' : f.id ? 'Factuur (concept)' : 'Nieuwe factuur');

// ---------- Velden ----------
/** Een veld met label, optionele hulpregel en plek voor de foutmelding. */
function veld({ id, label, type = 'text', waarde = '', hulp, attrs = {}, textarea = false, oninput }) {
  const hulpId = hulp ? id + '-hulp' : null;
  const invoer = textarea
    ? h('textarea', { id, name: id, rows: 2, 'aria-describedby': hulpId, ...attrs })
    : h('input', { id, name: id, type, 'aria-describedby': hulpId, ...attrs });
  invoer.value = waarde == null ? '' : String(waarde);
  if (oninput) invoer.addEventListener('input', oninput);
  return h('div', { class: 'veld-blok' },
    h('label', { class: 'veld', for: id, text: label }),
    hulp ? h('p', { class: 'hulp', id: hulpId, text: hulp }) : null,
    invoer);
}

/** Foutmeldingen bij de velden (criterium 15). fouten: { sleutel: melding }; vind: sleutel → element. */
function toonFouten(houder, fouten, vind) {
  for (const el of houder.querySelectorAll('.fout')) el.remove();
  for (const el of houder.querySelectorAll('[aria-invalid]')) {
    el.removeAttribute('aria-invalid');
    const d = (el.getAttribute('aria-describedby') || '').split(' ').filter((x) => x && !x.startsWith('fout-')).join(' ');
    if (d) el.setAttribute('aria-describedby', d); else el.removeAttribute('aria-describedby');
  }
  let eerste = null;
  for (const [sleutel, melding] of Object.entries(fouten || {})) {
    const doel = vind(sleutel);
    if (!doel) continue;
    const id = nieuwId('fout');
    const p = h('p', { class: 'fout', id, text: melding });
    const invoer = doel.matches('input, textarea, select') ? doel : doel.querySelector('input, textarea, select, button');
    if (doel.matches('input, textarea, select')) {
      doel.after(p);
      doel.setAttribute('aria-invalid', 'true');
      doel.setAttribute('aria-describedby', [doel.getAttribute('aria-describedby'), id].filter(Boolean).join(' '));
    } else {
      doel.append(p);
      if (invoer && invoer.matches('input, textarea, select')) invoer.setAttribute('aria-describedby', [invoer.getAttribute('aria-describedby'), id].filter(Boolean).join(' '));
    }
    const details = doel.closest('details');
    if (details) details.open = true;
    if (!eerste) eerste = invoer || doel;
  }
  return eerste;
}

// ---------- Bevestigen (modaal dialog; focus start op Annuleren, Esc sluit, focus terug; O10) ----------
function bevestig({ kop, regels = [], zin, ja }) {
  return new Promise((klaar) => {
    const opener = document.activeElement;
    const kopId = nieuwId('dlg');
    const zinId = nieuwId('dlg-zin');
    const dlg = h('dialog', { class: 'venster', 'aria-labelledby': kopId, 'aria-describedby': zinId });
    const annuleer = h('button', { class: 'knop', type: 'button', text: 'Annuleren', autofocus: true });
    const doe = h('button', { class: 'knop knop-hoofd', type: 'button', text: ja });
    dlg.append(
      h('h2', { id: kopId, text: kop }),
      regels.length ? h('dl', {}, regels.map(([dt, dd]) => [h('dt', { text: dt }), h('dd', { text: dd })])) : null,
      h('p', { id: zinId, class: 'zin', text: zin }),
      h('div', { class: 'knoppen' }, annuleer, doe));
    let uitkomst = false;
    annuleer.addEventListener('click', () => dlg.close());
    doe.addEventListener('click', () => { uitkomst = true; dlg.close(); });
    dlg.addEventListener('close', () => {
      dlg.remove();
      if (!uitkomst && opener && opener.isConnected) opener.focus();
      klaar(uitkomst);
    });
    document.body.append(dlg);
    dlg.showModal();
    annuleer.focus();
  });
}

// ---------- Start en adressen ----------
let ik = { rol: 'lezen' };
let magSchrijven = false;
let eersteKeer = true;
let schermVersie = 0;

async function start() {
  const r = await api('ik');
  if (r.ok) ik = r.data;
  magSchrijven = ik.rol === 'schrijven';
  window.addEventListener('hashchange', route);
  app.addEventListener('input', wisMelding);
  if (klantenApp) klantenApp.addEventListener('input', wisMelding);
  route();
}

function adres() {
  const naam = (location.hash || '').slice(1);
  if (naam === '' || naam === 'facturen') return { scherm: 'lijst' };
  if (naam === 'facturen/instellingen') return { scherm: 'instellingen' };
  if (naam === 'factuur/nieuw') return { scherm: 'nieuw' };
  const m = /^factuur\/([0-9]{1,12})$/.exec(naam);
  if (m) return { scherm: 'factuur', id: Number(m[1]) };
  if (/^(facturen|factuur)(\/|$)/.test(naam)) return { scherm: 'lijst' };
  // Klanten (brief 2026-12-30-beheer-klanten): eigen tab Klanten (besluit Carst 30 dec.), adressen hier geregeld
  if (naam === 'klanten') return { scherm: 'klanten' };
  if (naam === 'klant/nieuw') return { scherm: 'klant-nieuw' };
  if (naam === 'klanten/import') return { scherm: 'klanten-import' }; // K2: contacten importeren uit Wix
  const mk = /^klant\/([0-9]{1,12})$/.exec(naam);
  if (mk) return { scherm: 'klant', id: Number(mk[1]) };
  if (/^(klanten|klant)(\/|$)/.test(naam)) return { scherm: 'klanten', vervang: true };
  return null; // een andere tab
}

async function route() {
  const a = adres();
  if (!a) return;
  const versie = ++schermVersie;
  if (!meldingMeenemen) wisMelding();
  meldingMeenemen = false;
  // Focus naar de kop van het nieuwe scherm, behalve bij het laden en als je met de tabrij wisselt (dan blijft de focus op de tab)
  const vanTab = document.activeElement && document.activeElement.getAttribute('role') === 'tab';
  const focus = !eersteKeer && !vanTab;
  eersteKeer = false;
  let kop = null;
  if (a.scherm === 'lijst') kop = await toonLijst(versie);
  else if (a.scherm === 'instellingen') kop = await toonInstellingen(versie);
  else if (a.scherm === 'nieuw') kop = magSchrijven ? await toonBewerken(versie, null) : (location.replace('#facturen'), null);
  else if (a.scherm === 'klanten') kop = a.vervang ? (location.replace('#klanten'), null) : await toonKlanten(klantHulp(), versie);
  else if (a.scherm === 'klanten-import') kop = magSchrijven ? toonKlantenImport(klantHulp(), versie) : (location.replace('#klanten'), null);
  else if (a.scherm === 'klant-nieuw') kop = magSchrijven ? await toonKlant(klantHulp(), versie, null) : (location.replace('#klanten'), null);
  else if (a.scherm === 'klant') kop = await toonKlant(klantHulp(), versie, a.id);
  else kop = await toonFactuur(versie, a.id);
  if (focus && kop && versie === schermVersie) kop.focus();
}

function toonIn(houder, regel, klasse, versie, inhoud) {
  if (versie !== schermVersie || !houder) return false;
  leeg(houder);
  houder.className = klasse;
  houder.append(...inhoud.flat(Infinity).filter((x) => x != null && x !== false));
  // de statusmelding direct onder de paginakop (of onder de kopregel met "+ Nieuwe factuur")
  const kop = houder.querySelector(':scope > .balkje') || houder.querySelector(':scope > .paneel-kop');
  if (regel && kop) kop.after(regel);
  return true;
}
function scherm(versie, ...inhoud) { return toonIn(app, statusRegel, 'facturen', versie, inhoud); }
// de klantschermen staan in het paneel van de tab Klanten (besluit Carst 30 dec.)
function klantScherm(versie, ...inhoud) { return toonIn(klantenApp, klantStatus, 'facturen klanten', versie, inhoud); }

function geenOpslag(versie, r) {
  if (r.status === 503) {
    const kop = h('h2', { class: 'paneel-kop', tabindex: '-1', text: 'Facturen' });
    scherm(versie, kop, h('p', { class: 'melding', text: 'De facturen zijn nog niet beschikbaar: de opslag is nog niet ingesteld.' }));
    return kop;
  }
  const kop = h('h2', { class: 'paneel-kop', tabindex: '-1', text: 'Facturen' });
  scherm(versie, kop, h('p', { class: 'melding', text: r.status === 404 ? 'Deze factuur bestaat niet (meer).' : (r.data && r.data.fout) || 'De facturen konden niet worden geladen. Ververs de pagina.' }),
    r.status === 404 ? h('p', {}, h('a', { class: 'terug', href: '#facturen', text: '← Facturen' })) : null);
  return kop;
}

const terugLink = () => h('a', { class: 'terug', href: '#facturen', text: '← Facturen' });

// Wat de klantschermen (klanten.js) van hier gebruiken: dezelfde hulp, velden, meldingen en hetzelfde scherm (K1).
const klantHulp = () => ({
  h, leeg, veld, toonFouten, bevestig, api, meld: (tekst, meenemen) => meld(tekst, meenemen, klantStatus), scherm: klantScherm, statusLabel, toonBedrag, toonDatum,
  magSchrijven, huidig: () => schermVersie, opnieuw: route,
});

// ---------- Lijst (O3, O4) ----------
let lijstFilter = 'alle';
let lijstZoek = '';

async function toonLijst(versie) {
  const r = await api('facturen');
  if (!r.ok) return geenOpslag(versie, r);
  const facturen = r.data.facturen || [];
  const kop = h('h2', { class: 'paneel-kop', id: 'facturen-kop', tabindex: '-1', text: 'Facturen' });
  const balk = h('div', { class: 'balkje' }, kop,
    magSchrijven ? h('a', { class: 'knop knop-hoofd', href: '#factuur/nieuw', text: '+ Nieuwe factuur' }) : null);

  if (!facturen.length) {
    scherm(versie, balk,
      h('div', { class: 'leeg-lijst' }, h('p', { text: 'Nog geen facturen.' }),
        magSchrijven ? h('a', { class: 'knop', href: '#factuur/nieuw', text: '+ Nieuwe factuur' }) : null),
      h('p', { class: 'onderlink' }, h('a', { class: 'terug', href: '#facturen/instellingen', text: 'Instellingen voor facturen' })));
    return kop;
  }

  const telling = (w) => facturen.filter((f) => (w === 'open' ? f.weergave === 'open' || f.weergave === 'vervallen' : f.weergave === w)).length;
  const FILTERS = [['alle', 'Alle'], ['open', 'Open'], ['betaald', 'Betaald'], ['concept', 'Concept']];
  if (facturen.some((f) => f.weergave === 'credit')) FILTERS.push(['credit', 'Credit']);
  const filterGroep = h('div', { class: 'filter', role: 'group', 'aria-label': 'Toon facturen' });
  const resultaat = h('div', { class: 'lijst-uitkomst' });
  const telRegel = h('p', { class: 'sr-only', 'aria-live': 'polite' });

  const knoppen = FILTERS.map(([w, tekst]) => {
    const n = w === 'open' || w === 'concept' ? telling(w) : null;
    const knop = h('button', { type: 'button', 'aria-pressed': String(lijstFilter === w), 'data-filter': w },
      tekst, n ? h('span', { class: 'aantal' }, h('span', { class: 'sr-only', text: ', ' }), String(n)) : null);
    knop.addEventListener('click', () => {
      lijstFilter = w;
      for (const k of knoppen) k.setAttribute('aria-pressed', String(k === knop));
      teken();
    });
    return knop;
  });
  filterGroep.append(...knoppen);
  const zoekId = nieuwId('zoek');
  const zoek = h('input', { id: zoekId, type: 'search', autocomplete: 'off', spellcheck: 'false' });
  zoek.value = lijstZoek;
  zoek.addEventListener('input', () => { lijstZoek = zoek.value; teken(); });

  function teken() {
    const q = lijstZoek.trim().toLowerCase();
    const zichtbaar = facturen.filter((f) => {
      if (lijstFilter === 'open' && !(f.weergave === 'open' || f.weergave === 'vervallen')) return false;
      if (lijstFilter !== 'alle' && lijstFilter !== 'open' && f.weergave !== lijstFilter) return false;
      if (!q) return true;
      return (f.klant_naam || '').toLowerCase().includes(q) || (f.nummer || '').toLowerCase().includes(q);
    });
    leeg(resultaat);
    if (!zichtbaar.length) {
      const namen = { alle: 'facturen', open: 'open facturen', betaald: 'betaalde facturen', concept: 'concepten', credit: 'creditfacturen' };
      resultaat.append(h('p', { class: 'leeg-lijst', text: q ? `Geen ${namen[lijstFilter]} gevonden voor “${lijstZoek.trim()}”.` : `Geen ${namen[lijstFilter]}.` }));
      telRegel.textContent = 'Geen facturen gevonden.';
      return;
    }
    telRegel.textContent = `${zichtbaar.length} ${zichtbaar.length === 1 ? 'factuur' : 'facturen'}`;
    const ul = h('ul', { class: 'lijst-kaarten' });
    const tabel = h('table', { class: 'lijst-tabel' },
      h('caption', { class: 'sr-only', text: 'Facturen, nieuwste eerst' }),
      h('thead', {}, h('tr', {}, ['Nummer', 'Datum', 'Klant', 'Status'].map((t) => h('th', { scope: 'col', text: t })), h('th', { scope: 'col', class: 'n', text: 'Totaal' }))));
    const tbody = h('tbody');
    for (const f of zichtbaar) {
      const nummer = f.nummer || 'Concept';
      ul.append(h('li', {}, h('a', { href: `#factuur/${f.id}` },
        h('span', { class: 'l-klant', text: f.klant_naam || '(geen klant)' }),
        h('span', { class: 'l-bedrag', text: toonBedrag(f.totaal) }),
        h('span', { class: 'l-meta' }, statusLabel(f.weergave), h('span', { text: [f.nummer, toonDatum(f.uitgiftedatum)].filter(Boolean).join(' · ') })))));
      const rij = h('tr', {},
        h('td', {}, h('a', { href: `#factuur/${f.id}`, text: nummer })),
        h('td', { text: toonDatum(f.uitgiftedatum) }),
        h('td', { text: f.klant_naam || '' }),
        h('td', {}, statusLabel(f.weergave)),
        h('td', { class: 'n', text: toonBedrag(f.totaal) }));
      rij.addEventListener('click', (e) => { if (!e.target.closest('a')) location.hash = `#factuur/${f.id}`; });
      tbody.append(rij);
    }
    tabel.append(tbody);
    resultaat.append(ul, tabel);
  }
  teken();
  scherm(versie, balk,
    h('div', { class: 'lijst-zoek' }, filterGroep, h('div', { class: 'zoek veld-blok' }, h('label', { class: 'veld', for: zoekId, text: 'Zoek op klant of nummer' }), zoek)),
    telRegel, resultaat,
    h('p', { class: 'onderlink' }, h('a', { class: 'terug', href: '#facturen/instellingen', text: 'Instellingen voor facturen' })));
  return kop;
}

// ---------- Instellingen (O13) ----------
const INSTELLING_GROEPEN = [
  ['Je bedrijf', [
    ['bedrijfsnaam', 'Naam', { autocomplete: 'organization' }],
    ['straat', 'Straat en huisnummer', { autocomplete: 'address-line1' }],
    ['postcode', 'Postcode', { autocomplete: 'postal-code' }],
    ['plaats', 'Plaats', { autocomplete: 'address-level2' }],
    ['land', 'Land', { autocomplete: 'country-name' }],
    ['email', 'E-mail', { type: 'email', autocomplete: 'email', spellcheck: 'false' }],
    ['telefoon', 'Telefoon', { type: 'tel', autocomplete: 'tel' }],
    ['kvk', 'KvK-nummer', { inputmode: 'numeric', hulp: '8 cijfers.' }],
  ]],
  ['Btw', [
    ['btw_id', 'Btw-id', { autocapitalize: 'characters', spellcheck: 'false', autocomplete: 'off', hulp: 'NL, 9 cijfers, B en 2 cijfers.' }],
  ]],
  ['Betalen', [
    ['iban', 'IBAN', { autocapitalize: 'characters', spellcheck: 'false', autocomplete: 'off', hulp: 'Zoals op je bankpas: landcode, 2 cijfers en je rekeningnummer.' }],
    ['tenaamstelling', 'Ten name van', { autocomplete: 'off', hulp: 'De naam van de rekening, zoals je bank die kent.' }],
    ['betaaltermijn_dagen', 'Betaaltermijn in dagen', { inputmode: 'numeric', hulp: 'De vervaldatum van een nieuwe factuur is de factuurdatum plus dit aantal dagen.' }],
  ]],
];
const betaalzin = (dagen) => `Graag betalen binnen ${dagen} dagen o.v.v. het factuurnummer.`;

async function toonInstellingen(versie) {
  const r = await api('instellingen');
  if (!r.ok) return geenOpslag(versie, r);
  const i = r.data.instellingen;
  const kop = h('h2', { class: 'paneel-kop', tabindex: '-1', text: 'Instellingen voor facturen' });
  const gewijzigd = i.gewijzigd_op ? h('p', { class: 'klein', text: `Laatst gewijzigd door ${i.gewijzigd_door || 'onbekend'} op ${datumTijd(i.gewijzigd_op)}.` }) : null;

  if (!magSchrijven) {
    const groepen = INSTELLING_GROEPEN.map(([naam, velden]) => h('section', { class: 'groep', 'aria-label': naam },
      h('h3', { class: 'groep-kop', text: naam }),
      h('dl', { class: 'gegevens' }, velden.map(([k, label]) => [h('dt', { text: label }), h('dd', { text: (k === 'iban' ? toonIban(i[k]) : String(i[k] ?? '')) || '–' })]))));
    scherm(versie, terugLink(), kop, ...groepen, h('p', { class: 'voorbeeld', text: `Op de factuur: ${betaalzin(i.betaaltermijn_dagen)}` }), gewijzigd);
    return kop;
  }

  const form = h('form', { class: 'instellingen', novalidate: true });
  const voorbeeld = h('p', { class: 'voorbeeld', id: 'betaalzin-voorbeeld' });
  const zetVoorbeeld = () => {
    const d = form.querySelector('#i-betaaltermijn_dagen').value.trim();
    voorbeeld.textContent = `Op de factuur: ${betaalzin(/^[0-9]{1,3}$/.test(d) && Number(d) > 0 ? Number(d) : 30)}`;
  };
  for (const [naam, velden] of INSTELLING_GROEPEN) {
    const fs = h('fieldset', {}, h('legend', { text: naam }));
    for (const [k, label, opties] of velden) {
      const { hulp, type, ...attrs } = opties;
      const waarde = k === 'iban' ? toonIban(i[k]) : i[k];
      const v = veld({ id: 'i-' + k, label, type: type || 'text', waarde, hulp, attrs });
      fs.append(v);
    }
    if (naam === 'Betalen') fs.append(voorbeeld);
    form.append(fs);
  }
  const iban = form.querySelector('#i-iban');
  iban.addEventListener('blur', () => { iban.value = toonIban(iban.value); });
  form.querySelector('#i-betaaltermijn_dagen').addEventListener('input', zetVoorbeeld);
  zetVoorbeeld();
  const melding = h('p', { class: 'melding', role: 'alert', hidden: true });
  const opslaan = h('button', { class: 'knop knop-hoofd', type: 'submit', text: 'Opslaan' });
  form.append(melding, h('div', { class: 'acties' }, opslaan));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = {};
    for (const [, velden] of INSTELLING_GROEPEN) for (const [k] of velden) data[k] = form.querySelector('#i-' + k).value;
    opslaan.disabled = true;
    const uit = await api('instellingen', { methode: 'PUT', body: data });
    opslaan.disabled = false;
    const eerste = toonFouten(form, uit.ok ? {} : uit.data.velden, (k) => form.querySelector('#i-' + k));
    if (!uit.ok) {
      melding.textContent = uit.data.fout || 'Niet opgeslagen. Probeer het opnieuw.';
      melding.hidden = false;
      if (eerste) eerste.focus();
      return;
    }
    melding.hidden = true;
    iban.value = toonIban(uit.data.instellingen.iban);
    meld('Instellingen opgeslagen.');
  });
  scherm(versie, terugLink(), kop, form, gewijzigd);
  return kop;
}

// ---------- Factuur openen: concept → bewerken (schrijven), anders lezen ----------
async function toonFactuur(versie, id) {
  const r = await api('facturen/' + id);
  if (!r.ok) return geenOpslag(versie, r);
  const f = r.data.factuur;
  if (f.status === 'concept' && magSchrijven) return toonBewerken(versie, r.data);
  return toonDefinitief(versie, r.data);
}

// ---------- Bewerken (concept; O5–O10) ----------
let regelSleutel = 0;
const leegRegel = (extra = {}) => ({ sleutel: ++regelSleutel, omschrijving: '', aantal: '1', prijs: '', tarief: 21, ...extra });

async function toonBewerken(versie, data) {
  const [ir, kr, sr] = await Promise.all([api('instellingen'), api('klanten'), api('snelinvullen')]);
  if (!ir.ok) return geenOpslag(versie, ir);
  if (!kr.ok) return geenOpslag(versie, kr);
  const instellingen = ir.data.instellingen;
  let instellingenCompleet = ir.data.compleet;
  let klanten = kr.data.klanten || [];
  const snel = sr.ok ? sr.data : { formaten: [], themas: [], maten: [] };
  const termijn = Number(instellingen.betaaltermijn_dagen) || 30;
  const vandaag = vandaagLokaal();

  const f = data ? data.factuur : null;
  const credit = f ? f.soort === 'credit' : false;
  const st = {
    id: f ? f.id : null,
    versie: f ? f.versie : null,
    soort: f ? f.soort : 'factuur',
    klant: f && f.klant ? f.klant : null,
    klantModus: f && f.klant ? 'kaart' : 'zoeken',
    regels: f ? f.regels.map((r) => leegRegel({ omschrijving: r.omschrijving, aantal: String(r.aantal), prijs: bedragVeld(r.prijs_cent), tarief: r.tarief })) : [],
    uitgiftedatum: (f && f.uitgiftedatum) || vandaag,
    vervaldatum: f ? f.vervaldatum : '',
    vervalHandmatig: false,
    leverdatum: (f && f.leverdatum) || '',
    titel: (f && f.titel) || '', opmerkingen: (f && f.opmerkingen) || '', betaallink: (f && f.betaallink) || '',
    al_betaald: f && f.al_betaald_cent ? bedragVeld(f.al_betaald_cent) : '',
    reden_nul: (f && f.reden_nul) || '',
  };
  if (!credit && !st.vervaldatum) st.vervaldatum = plusDagen(st.uitgiftedatum, termijn);
  else if (!credit && st.vervaldatum !== plusDagen(st.uitgiftedatum, termijn)) st.vervalHandmatig = true;

  const kop = h('h2', { class: 'paneel-kop', tabindex: '-1' }, titelVan({ ...(f || {}), id: st.id, soort: st.soort, status: 'concept' }), ' ', statusLabel('concept'));
  const form = h('form', { class: 'factuur-form', novalidate: true });
  const foutBoven = h('p', { class: 'melding', role: 'alert', hidden: true });

  // ----- Klant -----
  const klantVak = h('div', { class: 'klant-vak' });
  const klantFs = h('fieldset', { class: 'groep-klant', id: 'f-klant' }, h('legend', { text: 'Klant' }), klantVak);
  let klantZoekTekst = '';
  function tekenKlant(focusNa) {
    leeg(klantVak);
    if (st.klantModus === 'kaart' && st.klant && credit) {
      // creditfactuur: de klant ligt vast (zelfde klant als op de oorspronkelijke factuur)
      const k = st.klant;
      const adresRegels = [k.straat, [k.postcode, k.plaats].filter(Boolean).join('  '), k.land && k.land !== 'Nederland' ? k.land : ''].filter(Boolean);
      klantVak.append(h('div', { class: 'kaart klantkaart' },
        h('p', {}, h('strong', { text: k.naam }), ...adresRegels.flatMap((t) => [h('br'), t])),
        h('p', { class: 'vast-uitleg', text: 'De klant van een creditfactuur ligt vast.' })));
    } else if (st.klantModus === 'kaart' && st.klant) {
      const k = st.klant;
      const wijzig = h('button', { class: 'knop-tekst', type: 'button', text: 'Wijzig', 'aria-label': `Wijzig gegevens van ${k.naam}` });
      const ander = h('button', { class: 'knop-tekst', type: 'button', text: 'Andere klant' });
      wijzig.addEventListener('click', () => { st.klantModus = 'wijzig'; tekenKlant('k-naam'); });
      ander.addEventListener('click', () => { st.klant = null; st.klantModus = 'zoeken'; tekenKlant('k-zoek'); });
      const adresRegels = [k.straat, [k.postcode, k.plaats].filter(Boolean).join('  '), k.land && k.land !== 'Nederland' ? k.land : ''].filter(Boolean);
      klantVak.append(h('div', { class: 'kaart klantkaart' },
        h('p', {}, h('strong', { text: k.naam }), ...adresRegels.flatMap((t) => [h('br'), t])),
        h('div', { class: 'klantkaart-knoppen' }, wijzig, ander)));
    } else if (st.klantModus === 'zoeken') {
      const zoek = h('input', { id: 'k-zoek', type: 'search', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'k-zoek-hulp' });
      zoek.value = klantZoekTekst;
      const treffers = h('ul', { class: 'treffers', 'aria-label': 'Gevonden klanten' });
      const telling = h('p', { class: 'sr-only', 'aria-live': 'polite' });
      const tekenTreffers = () => {
        leeg(treffers);
        const q = zoek.value.trim().toLowerCase();
        const lijst = q ? klanten.filter((k) => k.naam.toLowerCase().includes(q) || (k.plaats || '').toLowerCase().includes(q)).slice(0, 6) : [];
        for (const k of lijst) {
          const knop = h('button', { type: 'button', class: 'treffer' }, h('span', { class: 't-naam', text: k.naam }), k.plaats ? h('span', { class: 't-plaats', text: k.plaats }) : null);
          knop.addEventListener('click', () => { st.klant = k; st.klantModus = 'kaart'; klantZoekTekst = ''; tekenKlant('klantkaart'); bijwerken(); });
          treffers.append(h('li', {}, knop));
        }
        const nieuw = h('button', { type: 'button', class: 'treffer nieuw', text: '+ Nieuwe klant' });
        nieuw.addEventListener('click', () => {
          st.klant = { naam: zoek.value.trim(), land: 'Nederland' };
          st.klantModus = 'nieuw';
          klantZoekTekst = '';
          tekenKlant('k-naam');
        });
        treffers.append(h('li', {}, nieuw));
        telling.textContent = q ? `${lijst.length} ${lijst.length === 1 ? 'klant' : 'klanten'} gevonden` : '';
      };
      zoek.addEventListener('input', () => { klantZoekTekst = zoek.value; tekenTreffers(); });
      tekenTreffers();
      klantVak.append(h('div', { class: 'veld-blok' },
        h('label', { class: 'veld', for: 'k-zoek', text: 'Zoek een klant' }),
        h('p', { class: 'hulp', id: 'k-zoek-hulp', text: 'Typ een naam of plaats, of kies Nieuwe klant.' }), zoek), telling, treffers);
    } else {
      // het gedeelde klantformulier (klantformulier.js; ook op het klantscherm, K1 criterium 3)
      const blok = klantVelden({ h, veld, klant: st.klant || {} });
      if (st.klantModus === 'wijzig') {
        const annuleer = h('button', { class: 'knop-tekst', type: 'button', text: 'Niet wijzigen' });
        annuleer.addEventListener('click', () => { st.klantModus = 'kaart'; tekenKlant('klantkaart'); });
        blok.append(annuleer);
      } else {
        const terug = h('button', { class: 'knop-tekst', type: 'button', text: 'Bestaande klant kiezen' });
        terug.addEventListener('click', () => { st.klant = null; st.klantModus = 'zoeken'; tekenKlant('k-zoek'); });
        blok.append(terug);
      }
      klantVak.append(blok);
    }
    if (focusNa === 'klantkaart') { const k = klantVak.querySelector('.klantkaart button'); if (k) k.focus(); }
    else if (focusNa && credit) { /* niets te focussen */ }
    else if (focusNa) { const el = klantVak.querySelector('#' + focusNa); if (el) el.focus(); }
  }

  // ----- Regels -----
  const regelLijst = h('div', { class: 'regels' });
  const regelsFs = h('fieldset', { class: 'groep-regels', id: 'f-regels' }, h('legend', { text: 'Regels' }), regelLijst);
  if (credit && f.credit_bij_nummer) regelsFs.prepend(h('p', { class: 'credit-regel', text: `Creditfactuur bij factuur ${f.credit_bij_nummer}` }));
  function tekenRegels() {
    leeg(regelLijst);
    if (!st.regels.length) regelLijst.append(h('p', { class: 'hulp geen-regels', text: 'Nog geen regels. Voeg een kraamcadeaubox, een vrije regel of een korting toe.', hidden: !snelPaneel.hidden }));
    st.regels.forEach((r, n) => {
      const p = `r${r.sleutel}`;
      const omsVeld = veld({ id: p + '-omschrijving', label: 'Omschrijving', waarde: r.omschrijving, textarea: true, attrs: { maxlength: '300' }, oninput: (e) => { r.omschrijving = e.target.value; } });
      const aantal = veld({ id: p + '-aantal', label: 'Aantal', waarde: r.aantal, attrs: { inputmode: 'numeric', autocomplete: 'off' }, oninput: (e) => { r.aantal = e.target.value; bijwerken(); } });
      const prijs = veld({ id: p + '-prijs', label: 'Prijs per stuk incl. btw', waarde: r.prijs, attrs: { inputmode: 'decimal', autocomplete: 'off' }, oninput: (e) => { r.prijs = e.target.value; bijwerken(); } });
      const tarief = h('fieldset', { class: 'tarief', id: p + '-tarief' }, h('legend', { class: 'veld', text: 'Btw' }));
      const segmenten = h('div', { class: 'segmenten' });
      for (const t of [21, 9, 0]) {
        const id = `${p}-t${t}`;
        const radio = h('input', { type: 'radio', id, name: p + '-tarief', value: String(t), class: 'seg-radio' });
        radio.checked = Number(r.tarief) === t;
        radio.addEventListener('change', () => { r.tarief = t; bijwerken(); });
        segmenten.append(h('span', { class: 'seg' }, radio, h('label', { for: id, text: `${t} %` })));
      }
      tarief.append(segmenten);
      const weg = h('button', { class: 'knop-tekst', type: 'button', text: 'Regel weghalen', 'aria-label': `Regel weghalen: regel ${n + 1}` });
      weg.addEventListener('click', () => {
        st.regels.splice(n, 1);
        tekenRegels(); bijwerken();
        const volgende = regelLijst.querySelectorAll('.regel textarea')[Math.min(n, st.regels.length - 1)];
        (volgende || form.querySelector('.toevoegen button')).focus();
        meld(`Regel ${n + 1} weggehaald.`);
      });
      const totaal = h('strong', { class: 'regel-totaal', 'data-regel': String(r.sleutel) });
      regelLijst.append(h('div', { class: 'kaart regel', id: p },
        h('p', { class: 'regel-nr', text: `Regel ${n + 1}` }),
        omsVeld, h('div', { class: 'rij2' }, aantal, prijs), tarief,
        h('div', { class: 'regelvoet' }, weg, h('span', {}, h('span', { class: 'sr-only', text: 'Regeltotaal ' }), totaal))));
    });
  }

  // ----- Snel invullen en toevoegen (O7) -----
  const snelId = nieuwId('snel');
  const themaKeuze = h('select', { id: 'snel-thema' }, h('option', { value: '', text: 'Geen thema' }), snel.themas.map((t) => h('option', { value: t, text: t })));
  const maatKeuze = h('select', { id: 'snel-maat' }, h('option', { value: '', text: 'Nog niet bekend' }), snel.maten.map((m) => h('option', { value: m, text: `maat ${m}` })));
  const formaten = h('div', { class: 'formaten', role: 'group', 'aria-label': 'Kies het formaat' });
  const snelPaneel = h('div', { class: 'snel', id: snelId, hidden: true },
    h('p', { class: 'snel-kop', text: 'Snel invullen: kraamcadeaubox' }),
    h('p', { class: 'hulp', text: 'Kies thema en maat. Een tik op het formaat voegt de regel toe.' }),
    h('div', { class: 'rij2 gelijk' },
      h('div', { class: 'veld-blok' }, h('label', { class: 'veld', for: 'snel-thema', text: 'Thema' }), themaKeuze),
      h('div', { class: 'veld-blok' }, h('label', { class: 'veld', for: 'snel-maat', text: 'Kledingmaat' }), maatKeuze)),
    formaten);
  const boxKnop = h('button', { class: 'knop', type: 'button', text: '+ Kraamcadeaubox', 'aria-expanded': 'false', 'aria-controls': snelId });
  for (const fm of snel.formaten) {
    // geen aria-label: de naam is de zichtbare tekst, aangevuld met de inhoud (op de telefoon alleen voor schermlezers)
    const knop = h('button', { type: 'button', class: 'formaat' },
      h('b', { text: `€ ${fm.formaat}` }), h('span', { class: 'f-aantal', text: ` ${fm.inhoud.length} producten` }),
      h('span', { class: 'f-inhoud', text: ` ${fm.inhoud.join(', ')}` }), h('span', { class: 'sr-only', text: ' · regel toevoegen' }));
    knop.addEventListener('click', () => {
      const delen = [`Kraamcadeaubox € ${fm.formaat} (${fm.inhoud.join(', ')})`];
      if (themaKeuze.value) delen.push(`thema ${themaKeuze.value}`);
      if (maatKeuze.value) delen.push(`kledingmaat ${maatKeuze.value}`);
      st.regels.push(leegRegel({ omschrijving: delen.join(', '), prijs: bedragVeld(fm.prijs_cent), tarief: 21 }));
      snelPaneel.hidden = true;
      boxKnop.setAttribute('aria-expanded', 'false');
      tekenRegels(); bijwerken();
      boxKnop.focus();
      meld(`Regel toegevoegd: kraamcadeaubox € ${fm.formaat}.`);
    });
    formaten.append(knop);
  }
  boxKnop.addEventListener('click', () => {
    snelPaneel.hidden = !snelPaneel.hidden;
    boxKnop.setAttribute('aria-expanded', String(!snelPaneel.hidden));
    const zin = regelLijst.querySelector('.geen-regels');
    if (zin) zin.hidden = !snelPaneel.hidden;
    if (!snelPaneel.hidden) themaKeuze.focus();
  });
  const vrijKnop = h('button', { class: 'knop', type: 'button', text: '+ Vrije regel' });
  const kortingKnop = h('button', { class: 'knop', type: 'button', text: '+ Korting' });
  const voegToe = (r) => {
    st.regels.push(r); tekenRegels(); bijwerken();
    const el = form.querySelector(`#r${r.sleutel}-omschrijving`);
    if (el) el.focus();
  };
  vrijKnop.addEventListener('click', () => voegToe(leegRegel({ tarief: 21 })));
  kortingKnop.addEventListener('click', () => voegToe(leegRegel({ omschrijving: 'Korting', prijs: '-', tarief: 21 })));
  regelsFs.append(snelPaneel, h('div', { class: 'toevoegen' }, credit ? null : boxKnop, vrijKnop, credit ? null : kortingKnop));

  // ----- Totaal (O8) -----
  const totTabel = h('table', { class: 'tot' });
  const totLive = h('p', { class: 'sr-only', 'aria-live': 'polite', id: 'tot-live' });
  const redenVeld = veld({ id: 'f-reden_nul', label: 'Reden 0 % btw', waarde: st.reden_nul, hulp: 'Verplicht bij een regel met 0 %. Staat op de factuur bij de totalen.', attrs: { maxlength: '300' }, oninput: (e) => { st.reden_nul = e.target.value; } });
  const totFout = h('div', { id: 'f-totaal', class: 'tot-fout' });
  const totaalSectie = h('section', { class: 'groep-totaal', 'aria-labelledby': 'tot-kop' }, h('h3', { class: 'groep-kop', id: 'tot-kop', text: 'Totaal' }), totTabel, totFout, redenVeld, totLive);

  // ----- Datums en Meer (ingeklapt) -----
  const samenvatting = h('summary');
  const uitgifte = veld({ id: 'f-uitgiftedatum', label: 'Factuurdatum', type: 'date', waarde: st.uitgiftedatum, oninput: (e) => {
    st.uitgiftedatum = e.target.value;
    if (!credit && !st.vervalHandmatig && geldigeDatum(st.uitgiftedatum)) { st.vervaldatum = plusDagen(st.uitgiftedatum, termijn); form.querySelector('#f-vervaldatum').value = st.vervaldatum; }
    bijwerken();
  } });
  const verval = credit ? null : veld({ id: 'f-vervaldatum', label: 'Vervaldatum', type: 'date', waarde: st.vervaldatum, hulp: `Standaard ${termijn} dagen na de factuurdatum.`, oninput: (e) => { st.vervaldatum = e.target.value; st.vervalHandmatig = true; bijwerken(); } });
  const lever = veld({ id: 'f-leverdatum', label: 'Leverdatum (optioneel)', type: 'date', waarde: st.leverdatum, hulp: 'Leeg = gelijk aan de factuurdatum.', oninput: (e) => { st.leverdatum = e.target.value; } });
  const datums = h('details', { class: 'inklap' }, samenvatting, h('div', { class: 'inklap-binnen' }, uitgifte, verval, lever));
  const meer = h('details', { class: 'inklap' }, h('summary', { text: credit ? 'Meer: titel en opmerkingen' : 'Meer: titel, opmerkingen, betaallink, al betaald' }),
    h('div', { class: 'inklap-binnen' },
      veld({ id: 'f-titel', label: 'Titel (optioneel)', waarde: st.titel, hulp: 'Bijvoorbeeld: Kraamcadeau voor baby Noor.', attrs: { maxlength: '120' }, oninput: (e) => { st.titel = e.target.value; } }),
      veld({ id: 'f-opmerkingen', label: 'Opmerkingen (optioneel)', waarde: st.opmerkingen, textarea: true, attrs: { maxlength: '2000', rows: '3' }, oninput: (e) => { st.opmerkingen = e.target.value; } }),
      credit ? null : veld({ id: 'f-betaallink', label: 'Betaallink (optioneel)', type: 'url', waarde: st.betaallink, hulp: 'Begint met https://. Staat voluit op de factuur.', attrs: { inputmode: 'url', spellcheck: 'false', autocomplete: 'off', maxlength: '300' }, oninput: (e) => { st.betaallink = e.target.value; } }),
      credit ? null : veld({ id: 'f-al_betaald', label: 'Al betaald (optioneel)', waarde: st.al_betaald, hulp: 'Bijvoorbeeld een aanbetaling: 20,00.', attrs: { inputmode: 'decimal', autocomplete: 'off' }, oninput: (e) => { st.al_betaald = e.target.value; bijwerken(); } })));

  // ----- Onderaan en de vaste balk (O9) -----
  const definitiefMelding = h('div', { class: 'definitief-melding', id: 'f-instellingen' });
  const definitiefKnop = h('button', { class: 'knop', type: 'button', text: credit ? 'Creditfactuur definitief maken' : 'Definitief maken' });
  const weghalenKnop = h('button', { class: 'knop-tekst', type: 'button', text: 'Concept weghalen' });
  const onder = h('div', { class: 'onderaan' }, definitiefMelding, h('div', { class: 'acties' }, definitiefKnop, st.id ? weghalenKnop : null));
  const balkTotaal = h('span', { class: 'tot-kort' });
  // korte bevestiging in de vaste balk (ontwerpgate ronde 3): zelfde vak als het totaal, dus geen sprong;
  // aria-hidden, want #factuur-status leest de melding al voor
  const balkMelding = h('span', { class: 'balk-melding', 'aria-hidden': 'true', text: 'Opgeslagen' });
  let balkTimer = null;
  const verbergBalkMelding = () => { clearTimeout(balkTimer); vastBlok.classList.remove('opgeslagen'); };
  const toonBalkMelding = () => { clearTimeout(balkTimer); vastBlok.classList.add('opgeslagen'); balkTimer = setTimeout(verbergBalkMelding, 3000); };
  const bekijken = h('button', { class: 'knop', type: 'button', text: 'Bekijken' });
  const opslaan = h('button', { class: 'knop knop-hoofd', type: 'submit', text: 'Opslaan' });
  const vastBlok = h('span', { class: 'tot-kort-blok' }, h('span', { class: 'tot-kort-tekst' }, h('span', { class: 'sr-only', text: 'Totaal ' }), balkTotaal), balkMelding);
  const vast = h('div', { class: 'vast' }, vastBlok, bekijken, opslaan);
  form.addEventListener('input', verbergBalkMelding);
  // Een veld met focus nooit onder de vaste balk (O9). scroll-margin-bottom doet dat in Chromium; WebKit (Safari op de
  // iPhone) houdt er bij focus geen rekening mee, dus hier zelf na de focus nameten en zo nodig omhoog scrollen.
  form.addEventListener('focusin', (e) => {
    const veldEl = e.target;
    if (!veldEl.matches('input, textarea, select') || veldEl.closest('.vast')) return;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (document.activeElement !== veldEl || !vast.isConnected) return;
      const balkBoven = vast.getBoundingClientRect().top;
      const r = veldEl.getBoundingClientRect();
      const fout = veldEl.nextElementSibling && veldEl.nextElementSibling.classList.contains('fout') ? veldEl.nextElementSibling.getBoundingClientRect().bottom : r.bottom;
      const onder = Math.max(r.bottom, fout) + 16;
      if (onder > balkBoven) window.scrollBy({ top: Math.min(onder - balkBoven, Math.max(0, r.top - 16)), behavior: 'instant' });
    }));
  });

  form.append(foutBoven, klantFs, regelsFs, totaalSectie, datums, meer, onder, vast);

  // ----- Rekenen (binnen een paar ms, bij elke invoer) -----
  let liveTimer = null;
  let laatsteLive = '';
  function bijwerken() {
    const regels = st.regels.map((r) => {
      const prijs = naarCenten(r.prijs);
      const aantal = /^[0-9]{1,3}$/.test(String(r.aantal).trim()) ? Number(r.aantal) : 0;
      return { aantal, prijs_cent: prijs === null ? 0 : prijs, tarief: Number(r.tarief) };
    });
    const betaald = credit ? 0 : naarCenten(st.al_betaald) || 0;
    const t = berekenTotalen(regels, Math.max(0, betaald));
    st.regels.forEach((r, n) => { const el = regelLijst.querySelector(`[data-regel="${r.sleutel}"]`); if (el) el.textContent = toonBedrag(t.regels[n]); });
    leeg(totTabel);
    totTabel.append(h('caption', { class: 'sr-only', text: 'Totalen' }));
    const body = h('tbody');
    const rij = (th, td, klasse) => body.append(h('tr', { class: klasse }, h('th', { scope: 'row', text: th }), h('td', { text: td })));
    for (const p of t.perTarief) { rij(`Excl. btw ${p.tarief} %`, toonBedrag(p.excl)); rij(`Btw ${p.tarief} %`, toonBedrag(p.btw)); }
    if (!t.perTarief.length) rij('Excl. btw', toonBedrag(0));
    rij(credit ? 'Totaal creditfactuur' : 'Totaal incl. btw', toonBedrag(t.totaal), 'som');
    if (!credit) { rij('Al betaald', toonBedrag(t.alBetaald)); rij('Nog te betalen', toonBedrag(t.openstaand), 'open'); }
    totTabel.append(body);
    balkTotaal.textContent = toonBedrag(t.totaal);
    redenVeld.hidden = !st.regels.some((r) => Number(r.tarief) === 0);
    samenvatting.textContent = credit ? `Datums · ${toonDatum(st.uitgiftedatum) || 'geen factuurdatum'}` : `Datums · ${toonDatum(st.uitgiftedatum) || 'geen factuurdatum'}, vervalt ${toonDatum(st.vervaldatum) || '–'}`;
    const live = `Totaal ${toonBedrag(t.totaal)}`;
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => { if (live !== laatsteLive) { laatsteLive = live; totLive.textContent = live; } }, 900);
    return t;
  }
  laatsteLive = '';

  // ----- Fouten op de goede plek -----
  function vindVeld(sleutel) {
    if (sleutel === 'klant') return form.querySelector('#k-zoek') || form.querySelector('#k-naam') || klantVak;
    if (sleutel.startsWith('klant.')) {
      if (credit) return klantFs;
      if (st.klantModus === 'kaart') { st.klantModus = 'wijzig'; tekenKlant(); }
      return form.querySelector('#k-' + sleutel.slice(6));
    }
    if (/^(naam|straat|postcode|plaats|land|email|telefoon|verzend_\w+)$/.test(sleutel)) return form.querySelector('#k-' + sleutel);
    const m = /^regels\.(\d+)\.(\w+)$/.exec(sleutel);
    if (m) { const r = st.regels[Number(m[1])]; return r ? form.querySelector(`#r${r.sleutel}-${m[2]}`) : null; }
    if (sleutel === 'regels') return regelLijst;
    if (sleutel === 'totaal') return totFout;
    if (sleutel === 'instellingen') return null;
    return form.querySelector('#f-' + sleutel);
  }
  function fouten(velden, melding) {
    const eerste = toonFouten(form, velden, vindVeld);
    foutBoven.textContent = melding || 'Niet opgeslagen. Kijk de gemarkeerde velden na.';
    foutBoven.hidden = false;
    if (eerste) eerste.focus(); else foutBoven.focus();
  }
  function geenFouten() { toonFouten(form, {}, vindVeld); foutBoven.hidden = true; leeg(definitiefMelding); }

  // ----- Opslaan -----
  let bezig = false;
  async function bewaar({ stil = false } = {}) {
    if (bezig) return false;
    bezig = true;
    try {
      geenFouten();
      if (st.klantModus === 'nieuw' || st.klantModus === 'wijzig') {
        const k = klantUitVelden(form, st.klant); // met id en versie (K1 criterium 4: PUT stuurt de versie mee)
        const r = st.klantModus === 'wijzig' && st.klant && st.klant.id
          ? await api('klanten/' + st.klant.id, { methode: 'PUT', body: k })
          : await api('klanten', { methode: 'POST', body: k });
        if (!r.ok) { fouten(r.data.velden || {}, r.data.fout); return false; }
        st.klant = r.data.klant;
        klanten = klanten.filter((x) => x.id !== st.klant.id).concat([st.klant]);
        st.klantModus = 'kaart';
        tekenKlant();
      }
      const body = {
        klant_id: st.klant && st.klant.id, titel: st.titel, uitgiftedatum: st.uitgiftedatum, vervaldatum: credit ? '' : st.vervaldatum, leverdatum: st.leverdatum,
        opmerkingen: st.opmerkingen, reden_nul: st.reden_nul, betaallink: credit ? '' : st.betaallink, al_betaald: credit ? '' : st.al_betaald,
        regels: st.regels.map((r) => ({ omschrijving: r.omschrijving, aantal: r.aantal, prijs: r.prijs, tarief: r.tarief })), versie: st.versie,
      };
      const r = st.id ? await api('facturen/' + st.id, { methode: 'PUT', body }) : await api('facturen', { methode: 'POST', body });
      if (!r.ok) {
        if (r.status === 409) fouten({}, r.data.fout);
        else fouten(r.data.velden || {}, r.data.fout);
        return false;
      }
      const nieuw = !st.id;
      st.id = r.data.factuur.id;
      st.versie = r.data.factuur.versie;
      if (nieuw) {
        history.replaceState(null, '', '#factuur/' + st.id);
        kop.firstChild.textContent = 'Factuur (concept)';
        if (!weghalenKnop.isConnected) onder.querySelector('.acties').append(weghalenKnop);
      }
      if (!stil) { meld('Concept opgeslagen.'); toonBalkMelding(); }
      return true;
    } finally { bezig = false; }
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); bewaar(); });
  bekijken.addEventListener('click', async () => { if (await bewaar({ stil: true })) location.href = '/beheer/print/' + st.id; });

  // ----- Definitief maken (O10) -----
  definitiefKnop.addEventListener('click', async () => {
    if (!(await bewaar({ stil: true }))) return;
    const ir2 = await api('instellingen');
    if (ir2.ok) instellingenCompleet = ir2.data.compleet;
    if (!instellingenCompleet) {
      leeg(definitiefMelding);
      definitiefMelding.append(h('p', { class: 'melding', role: 'alert' }, 'Vul eerst je btw-id en IBAN in bij Instellingen. ', h('a', { href: '#facturen/instellingen', text: 'Naar Instellingen' })));
      definitiefMelding.querySelector('a').focus();
      return;
    }
    const t = bijwerken();
    const ja = await bevestig({
      kop: credit ? 'Creditfactuur definitief maken?' : 'Factuur definitief maken?',
      regels: [['Klant', st.klant ? st.klant.naam : ''], ['Totaal', toonBedrag(t.totaal)], ['Datum', toonDatum(st.uitgiftedatum)]],
      zin: 'De factuur krijgt het volgende nummer. Daarna kun je hem niet meer wijzigen of weghalen. Klopt er later iets niet, dan maak je een creditfactuur.',
      ja: 'Definitief maken',
    });
    if (!ja) return;
    const r = await api(`facturen/${st.id}/definitief`, { methode: 'POST', body: { versie: st.versie } });
    if (!r.ok) {
      if (r.data.instellingen_ontbreken) {
        leeg(definitiefMelding);
        definitiefMelding.append(h('p', { class: 'melding', role: 'alert' }, 'Vul eerst je btw-id en IBAN in bij Instellingen. ', h('a', { href: '#facturen/instellingen', text: 'Naar Instellingen' })));
      }
      const velden = { ...(r.data.velden || {}) };
      delete velden.instellingen;
      fouten(velden, r.data.fout);
      return;
    }
    const naam = `${credit ? 'Creditfactuur' : 'Factuur'} ${r.data.nummer} is definitief`;
    const v = ++schermVersie;
    const kop2 = await toonDefinitief(v, { factuur: r.data.factuur });
    if (kop2) kop2.focus();
    meld(naam);
  });

  weghalenKnop.addEventListener('click', async () => {
    const ja = await bevestig({ kop: 'Concept weghalen?', zin: 'Dit concept wordt weggehaald. Dat kun je niet ongedaan maken. Er gaat geen factuurnummer verloren.', ja: 'Weghalen' });
    if (!ja) return;
    const r = await api('facturen/' + st.id, { methode: 'DELETE' });
    if (!r.ok) { fouten({}, r.data.fout); return; }
    meld('Concept weggehaald.', true);
    location.hash = '#facturen';
  });

  tekenKlant();
  tekenRegels();
  bijwerken();
  if (!scherm(versie, terugLink(), kop, form)) return null;
  volgToetsenbord();
  return kop;
}

// De vaste balk blijft boven het toetsenbord van de telefoon (O9, via visualViewport).
let toetsenbordGevolgd = false;
function volgToetsenbord() {
  if (toetsenbordGevolgd || !window.visualViewport) return;
  toetsenbordGevolgd = true;
  const vv = window.visualViewport;
  const zet = () => {
    const onder = Math.max(0, Math.round(window.innerHeight - (vv.height + vv.offsetTop)));
    document.documentElement.style.setProperty('--toetsenbord', onder + 'px');
  };
  vv.addEventListener('resize', zet);
  vv.addEventListener('scroll', zet);
  zet();
}

// ---------- Definitief (alleen lezen; O11, O12) ----------
async function toonDefinitief(versie, data) {
  const f = data.factuur;
  const credit = f.soort === 'credit';
  const t = f.totalen;
  const k = f.klant || {};
  const kop = h('h2', { class: 'paneel-kop', tabindex: '-1' }, titelVan(f), ' ', statusLabel(f.weergave));
  const delen = [terugLink(), kop];
  if (credit && f.credit_bij_nummer) delen.push(h('p', { class: 'credit-regel' }, `Creditfactuur bij factuur `, h('a', { href: `#factuur/${f.credit_bij_id}`, text: f.credit_bij_nummer })));
  delen.push(h('div', { class: 'acties' }, h('a', { class: 'knop knop-hoofd', href: `/beheer/print/${f.id}`, text: 'Opslaan als PDF' })));
  if (f.status !== 'definitief') delen.push(h('p', { class: 'melding', text: 'Concept, geen geldige factuur.' }));

  // Betaling (alleen een gewone, definitieve factuur)
  if (f.status === 'definitief' && !credit) {
    const blok = h('section', { class: 'groep betaling', 'aria-labelledby': 'g-bet' }, h('h3', { class: 'groep-kop', id: 'g-bet', text: 'Betaling' }));
    const heel = (x) => h('span', { class: 'nowrap', text: x });
    const stand = t.openstaand > 0
      ? h('p', { class: 'stand' }, `${f.weergave === 'vervallen' ? 'Open · vervallen' : 'Open'} · nog te betalen `, heel(toonBedrag(t.openstaand)), ' · vervalt ', heel(toonDatum(f.vervaldatum)))
      : h('p', { class: 'stand' }, 'Betaald', f.betaald_op ? [' op ', heel(toonDatum(f.betaald_op))] : null);
    blok.append(stand);
    if (t.alBetaald > 0 && t.openstaand > 0) blok.append(h('p', { text: `Al betaald: ${toonBedrag(t.alBetaald)}${f.betaald_op ? ` (laatst op ${toonDatum(f.betaald_op)})` : ''}` }));
    if (f.betaling_door) blok.append(h('p', { class: 'klein', text: `Vastgelegd door ${f.betaling_door} op ${datumTijd(f.betaling_vastgelegd_op)}.` }));
    if (magSchrijven && t.openstaand > 0) {
      const formId = nieuwId('betaling');
      const knop = h('button', { class: 'knop', type: 'button', text: 'Betaling vastleggen', 'aria-expanded': 'false', 'aria-controls': formId });
      const form = h('form', { class: 'betaal-form', id: formId, hidden: true, novalidate: true },
        veld({ id: 'b-bedrag', label: 'Bedrag', waarde: bedragVeld(t.openstaand), attrs: { inputmode: 'decimal', autocomplete: 'off' } }),
        veld({ id: 'b-datum', label: 'Datum', type: 'date', waarde: vandaagLokaal() }));
      const melding = h('p', { class: 'melding', role: 'alert', hidden: true });
      form.append(melding, h('div', { class: 'acties' }, h('button', { class: 'knop', type: 'submit', text: 'Opslaan' })));
      knop.addEventListener('click', () => {
        form.hidden = !form.hidden;
        knop.setAttribute('aria-expanded', String(!form.hidden));
        if (!form.hidden) form.querySelector('#b-bedrag').focus();
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const bedrag = naarCenten(form.querySelector('#b-bedrag').value);
        if (bedrag === null || bedrag <= 0) {
          toonFouten(form, { bedrag: 'Vul een bedrag in, bijvoorbeeld 35,00.' }, () => form.querySelector('#b-bedrag'));
          form.querySelector('#b-bedrag').focus();
          return;
        }
        const r = await api(`facturen/${f.id}/betaling`, { methode: 'PATCH', body: { al_betaald: bedragVeld(t.alBetaald + bedrag), betaald_op: form.querySelector('#b-datum').value, versie: f.versie } });
        if (!r.ok) {
          const v = r.data.velden || {};
          const eerste = toonFouten(form, { ...(v.al_betaald ? { bedrag: v.al_betaald } : {}), ...(v.betaald_op ? { datum: v.betaald_op } : {}) }, (s) => form.querySelector(s === 'bedrag' ? '#b-bedrag' : '#b-datum'));
          melding.textContent = r.data.fout || 'Niet opgeslagen.'; melding.hidden = false;
          (eerste || melding).focus();
          return;
        }
        const v = ++schermVersie;
        const kop2 = await toonDefinitief(v, { factuur: r.data.factuur });
        meld('Betaling vastgelegd.');
        const stand2 = app.querySelector('.betaling .groep-kop');
        if (stand2) { stand2.setAttribute('tabindex', '-1'); stand2.focus(); } else if (kop2) kop2.focus();
      });
      blok.append(knop, form);
    }
    delen.push(blok);
  }

  // Klant en datums
  const adres = [k.straat, [k.postcode, k.plaats].filter(Boolean).join('  '), k.land && k.land !== 'Nederland' ? k.land : '', k.email, k.telefoon].filter(Boolean);
  const verzend = k.verzend_straat || k.verzend_postcode || k.verzend_plaats ? [k.verzend_straat, [k.verzend_postcode, k.verzend_plaats].filter(Boolean).join('  ')].filter(Boolean) : null;
  delen.push(h('section', { class: 'groep', 'aria-labelledby': 'g-klant' }, h('h3', { class: 'groep-kop', id: 'g-klant', text: 'Klant' }),
    h('div', { class: 'kaart klantkaart' }, h('p', {}, h('strong', { text: k.naam || '' }), ...adres.flatMap((x) => [h('br'), x]),
      ...(verzend ? [h('br'), h('br'), h('span', { class: 'klein-kop', text: 'Verzendadres' }), ...verzend.flatMap((x) => [h('br'), x])] : []))),
    h('dl', { class: 'gegevens' },
      h('dt', { text: 'Factuurdatum' }), h('dd', { text: toonDatum(f.uitgiftedatum) || '–' }),
      credit ? null : [h('dt', { text: 'Vervaldatum' }), h('dd', { text: toonDatum(f.vervaldatum) || '–' })],
      f.leverdatum && f.leverdatum !== f.uitgiftedatum ? [h('dt', { text: 'Leverdatum' }), h('dd', { text: toonDatum(f.leverdatum) })] : null,
      f.titel ? [h('dt', { text: 'Titel' }), h('dd', { text: f.titel })] : null)));

  // Regels als kaarten (ook op desktop, één kolom)
  delen.push(h('section', { class: 'groep', 'aria-labelledby': 'g-regels' }, h('h3', { class: 'groep-kop', id: 'g-regels', text: 'Regels' }),
    h('ul', { class: 'lees-regels' }, f.regels.map((r, n) => h('li', {},
      h('span', { class: 'lr-oms', text: r.omschrijving }), h('span', { class: 'lr-tot', text: toonBedrag(t.regels[n]) }),
      h('span', { class: 'lr-detail', text: `${r.aantal} × ${toonBedrag(r.prijs_cent)} · ${r.tarief} %` }))))));

  // Totalen
  const tb = h('tbody');
  const rij = (th, td, klasse) => tb.append(h('tr', { class: klasse }, h('th', { scope: 'row', text: th }), h('td', { text: td })));
  for (const p of t.perTarief) { rij(`Excl. btw ${p.tarief} %`, toonBedrag(p.excl)); rij(`Btw ${p.tarief} %`, toonBedrag(p.btw)); }
  rij(credit ? 'Totaal creditfactuur' : 'Totaal incl. btw', toonBedrag(t.totaal), 'som');
  if (!credit) { rij('Al betaald', toonBedrag(t.alBetaald)); rij('Nog te betalen', toonBedrag(t.openstaand), 'open'); }
  delen.push(h('section', { class: 'groep', 'aria-labelledby': 'g-tot' }, h('h3', { class: 'groep-kop', id: 'g-tot', text: 'Totaal' }),
    h('table', { class: 'tot' }, h('caption', { class: 'sr-only', text: 'Totalen' }), tb),
    f.reden_nul && t.perTarief.some((p) => p.tarief === 0) ? h('p', {}, h('strong', { text: 'Reden 0 % btw: ' }), f.reden_nul) : null));
  if (f.opmerkingen) delen.push(h('section', { class: 'groep', 'aria-labelledby': 'g-opm' }, h('h3', { class: 'groep-kop', id: 'g-opm', text: 'Opmerkingen' }), h('p', { class: 'opm', text: f.opmerkingen })));

  // Creditfactuur (apart onderaan; O11)
  if (f.status === 'definitief' && !credit) {
    if (f.credit_id) delen.push(h('p', { class: 'credit-regel' }, 'Bij deze factuur hoort een ', h('a', { href: `#factuur/${f.credit_id}`, text: 'creditfactuur' }), '.'));
    else if (magSchrijven) {
      const knop = h('button', { class: 'knop', type: 'button', text: 'Creditfactuur maken' });
      knop.addEventListener('click', async () => {
        const ja = await bevestig({
          kop: 'Creditfactuur maken?',
          zin: `Je maakt een creditfactuur van ${toonBedrag(-t.totaal)} bij ${f.nummer}. Je kunt hem eerst nakijken.`,
          ja: 'Creditfactuur maken',
        });
        if (!ja) return;
        const r = await api(`facturen/${f.id}/credit`, { methode: 'POST', body: {} });
        if (!r.ok) { meld(r.data.fout || 'De creditfactuur kon niet worden gemaakt.'); return; }
        meld('Creditfactuur gemaakt als concept. Kijk hem na en maak hem definitief.', true);
        location.hash = '#factuur/' + r.data.factuur.id;
      });
      delen.push(h('div', { class: 'apart' }, knop));
    }
  }
  if (f.definitief_door) delen.push(h('p', { class: 'klein', text: `Definitief gemaakt door ${f.definitief_door} op ${datumTijd(f.definitief_op)}.` }));
  if (!scherm(versie, ...delen)) return null;
  return kop;
}

// Klik op de tab Facturen terwijl je al in de lijst staat: niets doen; de tab zelf regelt het adres (beheer.js).
if (paneel) paneel.setAttribute('data-facturen', 'ja');
