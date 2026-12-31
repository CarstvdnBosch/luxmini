// LUX mini — beheer: boekingen (brief 2026-11-07-beheer-administratie, S2; Ontwerprichting 1–6, O2–O4, O7–O13, O15–O19,
// O21–O27 en de lege staat). Schermen achter # in de tab Boekingen: #boekingen/<jaar> (lijst per maand), #boeking/nieuw en
// #boeking/<id> (invulscherm). Patroon van facturen.js: alle tekst via textContent (nooit als HTML), voor rol lezen en in een
// afgesloten boekjaar worden geen knoppen, links of velden gemaakt om iets te veranderen. Bedragen met reken.js (zoals de Worker).
// S7: overzicht.js (tab Overzicht, nieuw boekjaar) hergebruikt de hulpfuncties hieronder en deelt het gekozen boekjaar (O23).
// S3: bij elke maand het beginsaldo boven en Bij, Af en het eindsaldo onder (O14, O36), lege maanden met de saldi (O17, O35)
// en #boekingen/<jaar>/<mm> (de maandlink van de controle op Overzicht: die maand krijgt de focus, O37). De saldi rekent de
// Worker (src/beheer/saldi.js); hier worden ze alleen getoond.
// S3b (brief 2026-12-30-beheer-bank-kas; Ontwerprichting punt 2–4; O61, O62, O64–O68, O72): de saldi per maand per rekening (bank,
// en in een jaar met kasboekingen ook kas), het label "Rubriek past niet bij …" en in het invulscherm alleen de rubrieken van de
// gekozen kant (KANTEN uit rubriek-kanten.js, dezelfde tabel als de Worker).
import { naarCenten, toonBedrag, toonDatum, MIN, zichtbareMaanden, laatsteDag, maandNaam as naamVanMaand } from './reken.js';
import { pastBijKant, opAndereKant } from './rubriek-kanten.js';

const app = document.getElementById('boekingen-app');
const statusRegel = document.getElementById('boeking-status');
if (app) start();

// ---------- Hulp ----------
export function h(tag, attrs, ...kinderen) {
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
export const leeg = (el) => { while (el.firstChild) el.removeChild(el.firstChild); };

/** Vervangt de inhoud van houder en neemt de focus mee (brief 2026-12-30-beheer-focus-maandlink): had een element in houder de
 * focus (bijv. een maandlink waar je met Tab op staat terwijl het scherm nog wordt ververst), dan krijgt hetzelfde element in de
 * nieuwe inhoud de focus (zelfde id, of een link met hetzelfde adres en dezelfde tekst), zodat de focus nooit op body valt. */
export function vervangInhoud(houder, inhoud) {
  const actief = document.activeElement;
  const had = actief && actief !== houder && houder.contains(actief) ? actief : null;
  leeg(houder);
  houder.append(...inhoud);
  if (!had || had.isConnected) return;
  let zelfde = null;
  if (had.id) zelfde = houder.querySelector('#' + CSS.escape(had.id));
  else if (had.tagName === 'A' && had.getAttribute('href')) {
    zelfde = Array.prototype.find.call(houder.querySelectorAll('a[href]'),
      (a) => a.getAttribute('href') === had.getAttribute('href') && a.textContent === had.textContent) || null;
  }
  if (zelfde) zelfde.focus({ preventScroll: true });
}
let teller = 0;
const nieuwId = (voor) => `bk-${voor}-${++teller}`;

const vandaagLokaal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const lopendJaar = () => new Date().getFullYear();
const NETWERKFOUT = 'Opslaan lukte niet. Je invoer staat er nog; probeer het opnieuw.';

// Zichtbare statusmelding onder de paginakop (zoals bij Facturen); role="status" leest hem voor.
let meldingMeenemen = false;
/** alleenVoorlezen: geen vak in beeld, wel voorgelezen (bijv. "Boekjaar 2026" bij een ander jaar). */
function meld(tekst, meenemen = false, alleenVoorlezen = false) {
  if (!statusRegel) return;
  meldingMeenemen = meenemen;
  statusRegel.classList.toggle('sr-only', alleenVoorlezen);
  statusRegel.textContent = '';
  setTimeout(() => { statusRegel.textContent = tekst; }, 30);
}
function wisMelding() { if (statusRegel && statusRegel.textContent) statusRegel.textContent = ''; }

export async function api(pad, { methode = 'GET', body } = {}) {
  const opties = { method: methode, credentials: 'same-origin', headers: { Accept: 'application/json' } };
  if (body !== undefined) { opties.headers['Content-Type'] = 'application/json'; opties.body = JSON.stringify(body); }
  try {
    const res = await fetch('/api/beheer/' + pad, opties);
    let data = {};
    try { data = await res.json(); } catch { data = {}; }
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: {} };
  }
}

// Laatst gebruikte rubriek en bank/kas (O9): alleen deze twee codes, op dit apparaat.
const LAATST = 'lux-beheer-boeking-laatst';
function laatst() { try { return JSON.parse(localStorage.getItem(LAATST) || '{}') || {}; } catch { return {}; } }
function bewaarLaatst(rubriek, rekening) { try { localStorage.setItem(LAATST, JSON.stringify({ rubriek, rekening })); } catch { /* geen opslag */ } }

/** Foutmeldingen bij de velden (O18). fouten: { sleutel: melding }; vind: sleutel → element. Geeft het eerste veld voor de focus. */
export function toonFouten(houder, fouten, vind) {
  for (const el of houder.querySelectorAll('.fout')) el.remove();
  for (const el of houder.querySelectorAll('[aria-invalid], [aria-describedby]')) {
    el.removeAttribute('aria-invalid');
    const d = (el.getAttribute('aria-describedby') || '').split(' ').filter((x) => x && !x.startsWith('bk-fout-')).join(' ');
    if (d) el.setAttribute('aria-describedby', d); else el.removeAttribute('aria-describedby');
  }
  let eerste = null;
  for (const [sleutel, melding] of Object.entries(fouten || {})) {
    const doel = vind(sleutel);
    if (!doel) continue;
    const id = nieuwId('fout');
    const p = h('p', { class: 'fout', id, text: melding });
    const koppel = (el) => el.setAttribute('aria-describedby', [el.getAttribute('aria-describedby'), id].filter(Boolean).join(' '));
    if (doel.matches('input, textarea, select')) {
      doel.after(p);
      doel.setAttribute('aria-invalid', 'true');
      koppel(doel);
      if (!eerste) eerste = doel;
    } else {
      // keuzerondjes in een fieldset: melding onderaan de groep, gekoppeld aan elk rondje
      if (doel.hidden) doel.hidden = false;
      doel.append(p);
      const rondjes = [...doel.querySelectorAll('input')];
      rondjes.forEach(koppel);
      if (!eerste) eerste = rondjes.find((r) => r.checked) || rondjes[0] || doel;
    }
    const details = doel.closest('details');
    if (details) details.open = true;
  }
  return eerste;
}

// ---------- Bevestigen (modaal dialog; focus start op Annuleren, Esc sluit, focus terug; O19, O22) ----------
export function bevestig({ kop, regels = [], zin, ja }) {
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
let gekozenJaar = null;
let focusNaLijst = null; // na verwijderen: de kop van die maand (O27)
let rubriekLijst = null; // { rubrieken, btw_codes }
let forceerFocus = false; // na een nieuw boekjaar: focus op de kop "Boekingen" (O30)

// ---------- Gedeeld met overzicht.js (S7) ----------
/** Het gekozen boekjaar geldt voor Boekingen, Overzicht en Exporteren (O23). */
export const gekozenBoekjaar = () => gekozenJaar;
export function kiesBoekjaar(jaar) { gekozenJaar = jaar; }
/** Na "Begin boekjaar …": tab Boekingen op het nieuwe jaar, met de statusmelding en de focus op de kop (O30). */
export function naarNieuwBoekjaar(jaar, tekst) {
  gekozenJaar = jaar;
  forceerFocus = true;
  meld(tekst, true);
  location.hash = `#boekingen/${jaar}`;
}

// Een klik of tik op een tab telt als "vanuit de tabrij", ook in Safari, waar een aangetikte knop geen focus krijgt (O3).
let tabGeklikt = 0;
document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[role="tab"]')) tabGeklikt = Date.now(); }, true);

async function start() {
  const r = await api('ik');
  if (r.ok) ik = r.data;
  magSchrijven = ik.rol === 'schrijven';
  window.addEventListener('hashchange', route);
  app.addEventListener('input', wisMelding);
  route();
}

function adres() {
  const naam = (location.hash || '').slice(1);
  if (naam === 'boekingen') return { scherm: 'lijst', jaar: null };
  let m = /^boekingen\/([0-9]{4})(?:\/(0[1-9]|1[0-2]))?$/.exec(naam);
  if (m) return { scherm: 'lijst', jaar: Number(m[1]), maand: m[2] ? Number(m[2]) : null };
  if (naam === 'boeking/nieuw') return { scherm: 'nieuw' };
  m = /^boeking\/([0-9]{1,12})$/.exec(naam);
  if (m) return { scherm: 'boeking', id: Number(m[1]) };
  if (/^(boekingen|boeking)(\/|$)/.test(naam)) return { scherm: 'lijst', jaar: null };
  return null; // een andere tab
}

async function route() {
  const a = adres();
  if (!a) {
    // naar Facturen (of een andere tab via het adres): het invulscherm gaat weg, zodat er geen verborgen formulier blijft staan
    if (app.querySelector('form')) { schermVersie++; leeg(app); app.append(h('h2', { class: 'paneel-kop', text: 'Boekingen' })); }
    return;
  }
  const versie = ++schermVersie;
  if (!meldingMeenemen) wisMelding();
  meldingMeenemen = false;
  // Focus naar de kop van het nieuwe scherm, behalve bij het laden en als je met de tabrij wisselt (O3: focus blijft op de tab)
  const vanTab = (document.activeElement && document.activeElement.getAttribute('role') === 'tab') || Date.now() - tabGeklikt < 1000;
  tabGeklikt = 0;
  const focus = forceerFocus || (!eersteKeer && !vanTab);
  forceerFocus = false;
  eersteKeer = false;
  let kop = null;
  if (a.scherm === 'lijst') kop = await toonLijst(versie, a.jaar, a.maand);
  else kop = await toonFormulier(versie, a.scherm === 'boeking' ? a.id : null);
  if (versie !== schermVersie) return;
  if (a.scherm === 'lijst' && a.maand && a.jaar === gekozenJaar) {
    // maandlink uit de controle (O37): de kop van die maand krijgt de focus en staat bovenaan (scroll-margin)
    const maand = app.querySelector(`#bk-maand-${a.jaar}-${String(a.maand).padStart(2, '0')}`);
    if (maand) {
      maand.focus({ preventScroll: true });
      maand.scrollIntoView({ block: 'start', behavior: 'instant' });
      return;
    }
  }
  if (focusNaLijst && a.scherm === 'lijst') {
    const maand = app.querySelector(`#bk-maand-${focusNaLijst}`);
    focusNaLijst = null;
    (maand || kop || app).focus();
    return;
  }
  if (focus && kop) kop.focus();
}

function scherm(versie, ...inhoud) {
  if (versie !== schermVersie) return false;
  vervangInhoud(app, inhoud.flat(Infinity).filter((x) => x != null && x !== false));
  const kop = app.querySelector(':scope > .balkje') || app.querySelector(':scope > .paneel-kop');
  if (statusRegel && kop) kop.after(statusRegel);
  return true;
}

function geenOpslag(versie, r) {
  const kop = h('h2', { class: 'paneel-kop', tabindex: '-1', text: 'Boekingen' });
  const tekst = r.status === 503 ? 'De boekingen zijn nog niet beschikbaar: de opslag is nog niet ingesteld.'
    : r.status === 404 ? 'Deze boeking bestaat niet (meer).'
      : (r.data && r.data.fout) || 'De boekingen konden niet worden geladen. Ververs de pagina.';
  scherm(versie, kop, h('p', { class: 'melding', text: tekst }),
    r.status === 404 ? h('p', {}, h('a', { class: 'terug', href: '#boekingen', text: '← Boekingen' })) : null);
  return kop;
}

/** Standaard boekjaar (O23): het gekozen jaar, anders het lopende kalenderjaar als dat bestaat, anders het nieuwste. */
export function standaardJaar(jaren) {
  if (gekozenJaar && jaren.some((j) => j.jaar === gekozenJaar)) return gekozenJaar;
  const nu = jaren.find((j) => j.jaar === lopendJaar());
  return (nu || jaren[0]).jaar;
}

async function rubrieken() {
  if (rubriekLijst) return { ok: true, data: rubriekLijst };
  const r = await api('rubrieken');
  if (r.ok) rubriekLijst = r.data;
  return r;
}
const rubriekNaam = (code) => { const r = rubriekLijst && rubriekLijst.rubrieken.find((x) => x.code === code); return r ? `${r.code} ${r.naam}` : String(code ?? '–'); };
const btwUitleg = (code) => { const b = rubriekLijst && rubriekLijst.btw_codes.find((x) => x.code === Number(code)); return b ? b.uitleg : ''; };
const rekeningTekst = (r) => (r === 'kas' ? 'Kas' : 'Bank');

// ---------- Lijst per maand (O12, O13, O16, O17, O23, O24) ----------
async function toonLijst(versie, gevraagdJaar, gevraagdeMaand = null) {
  const [jr, rr] = await Promise.all([api('boekjaren'), rubrieken()]);
  if (!jr.ok) return geenOpslag(versie, jr);
  if (!rr.ok) return geenOpslag(versie, rr);
  const jaren = jr.data.boekjaren || [];
  const kop = h('h2', { class: 'paneel-kop', id: 'boekingen-kop', tabindex: '-1', text: 'Boekingen' });

  // Lege staat "nog geen boekjaar" (S2 criterium 10): zonder knop en zonder jaarkeuze; rol schrijven krijgt de link naar
  // Overzicht, waar het eerste boekjaar begint (S7, O32: 44 px, geen pijl)
  if (!jaren.length) {
    gekozenJaar = null;
    const zin = magSchrijven ? 'Er is nog geen boekjaar. Zodra er een boekjaar is, kun je hier je boekingen invoeren.'
      : 'Er is nog geen boekjaar. Zodra er een is, zie je hier de boekingen.';
    const verder = magSchrijven ? h('p', { class: 'leeg-verder' }, h('a', { class: 'terug', href: '#overzicht', text: 'Begin een boekjaar onder Overzicht' })) : null;
    scherm(versie, h('div', { class: 'balkje' }, kop), h('div', { class: 'leeg-lijst' }, h('p', { text: zin }), verder));
    return kop;
  }

  const bestaat = gevraagdJaar && jaren.some((j) => j.jaar === gevraagdJaar);
  const jaar = bestaat ? gevraagdJaar : standaardJaar(jaren);
  gekozenJaar = jaar;
  const adresNu = bestaat && gevraagdeMaand ? `#boekingen/${jaar}/${String(gevraagdeMaand).padStart(2, '0')}` : `#boekingen/${jaar}`;
  if (location.hash !== adresNu && history.replaceState) history.replaceState(null, '', adresNu);

  // Jaarkeuze (O23): één <select>, wordt bij een ander jaar niet opnieuw gemaakt (focus blijft)
  const keuzeId = 'bk-jaar';
  const keuze = h('select', { id: keuzeId }, jaren.map((j) => h('option', { value: String(j.jaar), text: j.afgesloten ? `${j.jaar} (afgesloten)` : String(j.jaar) })));
  keuze.value = String(jaar);
  const nieuw = magSchrijven ? h('a', { class: 'knop knop-hoofd', href: '#boeking/nieuw', text: '+ Nieuwe boeking' }) : null;
  const balk = h('div', { class: 'balkje' }, kop, h('div', { class: 'jaarkeuze' }, h('label', { class: 'veld', for: keuzeId, text: 'Boekjaar' }), keuze), nieuw);
  const inhoud = h('div', { class: 'boekingen-inhoud' });

  let jaarVersie = 0;
  async function tekenJaar(j) {
    const v = ++jaarVersie;
    const r = await api('boekingen?jaar=' + j);
    if (v !== jaarVersie) return false;
    leeg(inhoud);
    if (!r.ok) { inhoud.append(h('p', { class: 'melding', text: r.status === 503 ? 'De boekingen zijn nog niet beschikbaar: de opslag is nog niet ingesteld.' : 'De boekingen konden niet worden geladen. Ververs de pagina.' })); return true; }
    const { afgesloten, boekingen, overzicht } = r.data;
    const schrijfbaar = magSchrijven && !afgesloten;
    if (nieuw) nieuw.hidden = !schrijfbaar;
    if (afgesloten) inhoud.append(h('p', { class: 'meekijken afgesloten-regel', text: `Boekjaar ${j} is afgesloten. Je kunt het bekijken en exporteren.` }));
    if (!boekingen.length) {
      // alleen de zin: "+ Nieuwe boeking" staat al in de paneelkop (O17)
      inhoud.append(h('div', { class: 'leeg-lijst' }, h('p', { text: `Nog geen boekingen in ${j}.` })));
      return true;
    }
    const perMaand = new Map();
    for (const b of boekingen) {
      const m = Number(b.datum.slice(5, 7));
      if (!perMaand.has(m)) perMaand.set(m, []);
      perMaand.get(m).push(b);
    }
    // zichtbare maanden, nieuwste eerst (O35): ook lege maanden, met hun saldi; nooit toekomstige maanden zonder boekingen
    for (let m = zichtbareMaanden(j, overzicht.laatste_maand); m >= 1; m--) {
      inhoud.append(maandBlok(j, overzicht.maanden[m - 1], perMaand.get(m) || [], schrijfbaar, overzicht.kas_in_gebruik));
    }
    return true;
  }

  keuze.addEventListener('change', async () => {
    const j = Number(keuze.value);
    gekozenJaar = j;
    if (history.replaceState) history.replaceState(null, '', `#boekingen/${j}`);
    if (await tekenJaar(j)) meld(`Boekjaar ${j}`, false, true);
  });

  await tekenJaar(jaar);
  if (!scherm(versie, balk, inhoud)) return null;
  return kop;
}

function bedragDelen(b) {
  const uit = b.richting === 'uitgegeven';
  return [h('span', { class: 'sr-only', text: uit ? 'uitgegeven ' : 'ontvangen ' }), uit ? `${MIN} ${toonBedrag(b.bedrag_cent)}` : toonBedrag(b.bedrag_cent)];
}

// Een saldoregel: label links, bedrag rechts (tabular-nums); negatief als "− € 12,50" (toonBedrag), nooit alleen kleur.
const saldoRegel = (label, cent, klasse = '') => h('p', { class: `saldo-regel ${klasse}`.trim() }, h('span', { text: label }), h('span', { class: 'n', text: toonBedrag(cent) }));

// De rekeningen die een maand toont (S3b): altijd de bank; de kas alleen in een jaar met kasboekingen (O59, O61)
const REKENING_NAAM = { bank: 'bank', kas: 'kas' };

function maandBlok(jaar, saldo, boekingen, schrijfbaar, kasInGebruik) {
  const mm = String(saldo.maand).padStart(2, '0');
  const klein = naamVanMaand(saldo.maand);
  const naam = `${naamVanMaand(saldo.maand, true)} ${jaar}`;
  const kopId = `bk-maand-${jaar}-${mm}`;
  const kop = h('h3', { class: 'groep-kop', id: kopId, tabindex: '-1', text: naam });
  const rekeningen = kasInGebruik ? ['bank', 'kas'] : ['bank'];

  // Lege maand (O17, O35, O62): de kop, de zin en per rekening één regel met het saldo
  if (!boekingen.length) {
    return h('section', { class: 'maand maand-leeg', 'aria-labelledby': kopId }, kop,
      h('p', { class: 'maand-zin', text: `Geen boekingen in ${klein}.` }),
      rekeningen.map((r) => h('p', { class: 'saldo-regel kort', 'data-rekening': r }, h('span', { text: `Saldo ${REKENING_NAAM[r]}` }), h('span', { class: 'n', text: toonBedrag(saldo[r].eind_cent) }))));
  }

  const afwijkend = new Set(saldo.afwijkend || []);
  const andereKant = new Set(saldo.andere_kant || []);
  const foutLabel = (tekst) => h('span', { class: 'label-fout', text: tekst });
  // tekstlabels, niet alleen kleur (O37, O64); ook voor rol lezen (O72)
  const labels = (b) => [afwijkend.has(b.id) ? foutLabel('Verdeling klopt niet') : null,
    andereKant.has(b.id) ? foutLabel(`Rubriek past niet bij ${b.richting}`) : null];
  const ul = h('ul', { class: 'lijst-kaarten' });
  const tbody = h('tbody');
  for (const b of boekingen) {
    const meta = [toonDatum(b.datum), rubriekNaam(b.rubriek), `btw ${b.btw_code}`, rekeningTekst(b.rekening), b.dagafschrift_nr ? `dagafschrift ${b.dagafschrift_nr}` : null].filter(Boolean).join(' · ');
    const delen = [h('span', { class: 'b-oms', text: b.omschrijving }), h('span', { class: 'l-bedrag' }, bedragDelen(b)), h('span', { class: 'l-meta', text: meta }), labels(b)];
    // rol schrijven in een open boekjaar: de hele kaart is één link (O12); anders geen link, alle velden zichtbaar (O24)
    ul.append(h('li', {}, schrijfbaar ? h('a', { href: `#boeking/${b.id}` }, delen) : h('div', { class: 'b-kaart' }, delen)));
    const uit = b.richting === 'uitgegeven';
    const rij = h('tr', {},
      h('td', { class: 'datum', text: toonDatum(b.datum) }),
      h('td', { class: 'oms' }, schrijfbaar ? h('a', { href: `#boeking/${b.id}`, text: b.omschrijving }) : b.omschrijving, labels(b)),
      h('td', { class: 'rubriek', text: rubriekNaam(b.rubriek).replace(/\//g, '/\u200B') }), // mag na "/" breken, nooit midden in een woord
      h('td', { text: String(b.btw_code) }),
      h('td', { text: rekeningTekst(b.rekening) }),
      h('td', { class: 'n', text: uit ? '' : toonBedrag(b.bedrag_cent) }),
      h('td', { class: 'n', text: uit ? toonBedrag(b.bedrag_cent) : '' }));
    if (schrijfbaar) rij.addEventListener('click', (e) => { if (!e.target.closest('a')) location.hash = `#boeking/${b.id}`; });
    else rij.classList.add('lees');
    tbody.append(rij);
  }
  const tabel = h('table', { class: 'lijst-tabel' },
    h('caption', { class: 'sr-only', text: naam }),
    h('thead', {}, h('tr', {},
      ['Datum', 'Omschrijving', 'Rubriek', 'Btw', 'Bank/kas'].map((t) => h('th', { scope: 'col', text: t })),
      h('th', { scope: 'col', class: 'n', text: 'Ontvangen' }), h('th', { scope: 'col', class: 'n', text: 'Uitgegeven' }))),
    tbody,
    // Totaal van de maand per rekening (O36, O61): bij in Ontvangen, af in Uitgegeven
    h('tfoot', {}, rekeningen.map((r) => h('tr', { 'data-rekening': r }, h('th', { scope: 'row', colspan: '5', text: `Totaal ${REKENING_NAAM[r]}` }),
      h('td', { class: 'n', text: toonBedrag(saldo[r].bij_cent) }), h('td', { class: 'n', text: toonBedrag(saldo[r].af_cent) })))));
  // Onder de maand (O14, O36, O61): op de telefoon per rekening Bij, Af en Eindsaldo; vanaf 761 px staan Bij en Af in de tfoot,
  // dus alleen de eindsaldi (rechts, 600)
  const rij = (dt, cent, klasse) => h('div', { class: klasse }, h('dt', { text: dt }), h('dd', { class: 'n', text: toonBedrag(cent) }));
  const onder = rekeningen.map((r) => h('dl', { class: 'maand-saldi', 'data-rekening': r },
    rij(`Bij ${REKENING_NAAM[r]}`, saldo[r].bij_cent, 'alleen-smal'), rij(`Af ${REKENING_NAAM[r]}`, saldo[r].af_cent, 'alleen-smal'),
    rij(`Eindsaldo ${REKENING_NAAM[r]} ${laatsteDag(jaar, saldo.maand)} ${klein}`, saldo[r].eind_cent, 'eind')));
  const boven = rekeningen.map((r) => saldoRegel(`Beginsaldo ${REKENING_NAAM[r]} 1 ${klein}`, saldo[r].begin_cent, 'begin'));
  return h('section', { class: 'maand', 'aria-labelledby': kopId }, kop, boven, ul, tabel, onder);
}

// ---------- Invulscherm: nieuwe boeking en wijzigen (Ontwerprichting 3, O7–O11, O18, O25–O27) ----------
function segmenten({ id, legend, naam, keuzes, waarde, klasse = '', onchange }) {
  const fs = h('fieldset', { class: `keuze ${klasse}`.trim(), id }, h('legend', { class: 'veld', text: legend }));
  const rij = h('div', { class: 'segmenten' });
  for (const [w, label] of keuzes) {
    const rid = `${id}-${w}`;
    const radio = h('input', { type: 'radio', id: rid, name: naam, value: String(w), class: 'seg-radio' });
    radio.checked = waarde != null && String(waarde) === String(w);
    radio.addEventListener('change', () => onchange && onchange(w));
    rij.append(h('span', { class: 'seg' }, radio, h('label', { for: rid, text: label })));
  }
  fs.append(rij);
  return fs;
}
function veld({ id, label, type = 'text', waarde = '', hulp, attrs = {}, oninput }) {
  const hulpId = hulp ? id + '-hulp' : null;
  const invoer = h('input', { id, name: id, type, 'aria-describedby': hulpId, ...attrs });
  invoer.value = waarde == null ? '' : String(waarde);
  if (oninput) invoer.addEventListener('input', oninput);
  return h('div', { class: 'veld-blok' }, h('label', { class: 'veld', for: id, text: label }), hulp ? h('p', { class: 'hulp', id: hulpId, text: hulp }) : null, invoer);
}

async function toonFormulier(versie, id) {
  const terugNaarLijst = () => { location.replace(gekozenJaar ? `#boekingen/${gekozenJaar}` : '#boekingen'); return null; };
  if (!magSchrijven) return terugNaarLijst(); // rol lezen: geen invulscherm (O15)
  const [jr, rr, br] = await Promise.all([api('boekjaren'), rubrieken(), id ? api('boekingen/' + id) : Promise.resolve(null)]);
  if (!jr.ok) return geenOpslag(versie, jr);
  if (!rr.ok) return geenOpslag(versie, rr);
  if (br && !br.ok) return geenOpslag(versie, br);
  const jaren = jr.data.boekjaren || [];
  if (!jaren.length) return terugNaarLijst();
  const opgeslagen = br ? br.data.boeking : null;
  const jaar = opgeslagen ? opgeslagen.jaar : standaardJaar(jaren);
  gekozenJaar = jaar;
  const bj = jaren.find((j) => j.jaar === jaar);
  if (!bj || bj.afgesloten) return terugNaarLijst(); // afgesloten boekjaar: geen wijzigactie (O16)

  const { rubrieken: lijst, btw_codes: btwCodes } = rubriekLijst;
  const vorige = laatst();
  const bestaatRubriek = (c) => lijst.some((r) => r.code === Number(c));
  const vandaag = vandaagLokaal();
  const standaardDatum = Number(vandaag.slice(0, 4)) === jaar ? vandaag : jaar < lopendJaar() ? `${jaar}-12-31` : `${jaar}-01-01`;
  const st = opgeslagen
    ? { id: opgeslagen.id, versie: opgeslagen.versie, richting: opgeslagen.richting, bedrag: toonBedrag(opgeslagen.bedrag_cent), datum: opgeslagen.datum,
      omschrijving: opgeslagen.omschrijving, rubriek: opgeslagen.rubriek, btw_code: opgeslagen.btw_code, rekening: opgeslagen.rekening, dagafschrift_nr: opgeslagen.dagafschrift_nr || '' }
    : { id: null, versie: null, richting: null, bedrag: '', datum: standaardDatum, omschrijving: '',
      rubriek: null, btw_code: 0, rekening: vorige.rekening === 'kas' ? 'kas' : 'bank', dagafschrift_nr: '' };
  // S3b (O66): de laatst gebruikte rubriek wordt pas voorgesteld als de kant gekozen is, en alleen als hij daarbij past
  let voorstel = !opgeslagen && bestaatRubriek(vorige.rubriek) ? Number(vorige.rubriek) : null;
  // S3b (O65): een opgeslagen boeking met een rubriek aan de andere kant: rubriek leeg tot er een passende is
  let oudeRubriek = opgeslagen && opAndereKant(opgeslagen) ? opgeslagen.rubriek : null;
  if (oudeRubriek != null) st.rubriek = null;
  let bewaard = opgeslagen; // de laatst opgeslagen stand (voor de bevestiging bij verwijderen)

  const kop = h('h2', { class: 'paneel-kop', tabindex: '-1', text: st.id ? 'Boeking wijzigen' : 'Nieuwe boeking' });
  const jaarRegel = h('p', { class: 'hulp boekjaar-regel', text: `Boekjaar ${jaar}` });
  const form = h('form', { class: 'boeking-form', novalidate: true });
  const foutBoven = h('p', { class: 'melding', role: 'alert', tabindex: '-1', hidden: true });

  const richting = segmenten({ id: 'bk-richting', legend: 'Ontvangen of uitgegeven', naam: 'bk-richting', klasse: 'groot',
    keuzes: [['ontvangen', 'Ontvangen'], ['uitgegeven', 'Uitgegeven']], waarde: st.richting, onchange: (w) => { st.richting = w; balkBijwerken(); kantGewisseld(); } });
  const bedrag = veld({ id: 'bk-bedrag', label: 'Bedrag', waarde: st.bedrag, hulp: 'Bijvoorbeeld 12,50. Zonder minteken; een uitgave kies je hierboven.',
    attrs: { inputmode: 'decimal', autocomplete: 'off' }, oninput: (e) => { st.bedrag = e.target.value; balkBijwerken(); } });
  const bedragInvoer = bedrag.querySelector('input');
  bedragInvoer.addEventListener('blur', () => { const c = naarCenten(bedragInvoer.value); if (c !== null && c > 0) { bedragInvoer.value = toonBedrag(c); st.bedrag = bedragInvoer.value; } });
  const datum = veld({ id: 'bk-datum', label: 'Datum', type: 'date', waarde: st.datum, attrs: { min: `${jaar}-01-01`, max: `${jaar}-12-31` }, oninput: (e) => { st.datum = e.target.value; } });
  const omschrijving = veld({ id: 'bk-omschrijving', label: 'Omschrijving', waarde: st.omschrijving, attrs: { maxlength: '200', autocomplete: 'off' }, oninput: (e) => { st.omschrijving = e.target.value; } });

  // Rubriek met de btw-code als uitleg, aanpasbaar via "Wijzig" zonder de rubriek te wijzigen (O9, O25).
  // S3b (Ontwerprichting punt 4; O66, O67): vóór de kant uitgeschakeld met "Kies eerst ontvangen of uitgegeven"; daarna alleen de
  // rubrieken van die kant (KANTEN), zonder optgroups. De hulp staat altijd in beeld en in aria-describedby.
  const RUBRIEK_HULP = 'Welke rubrieken je kunt kiezen, hangt af van ontvangen of uitgegeven.';
  const rubriek = h('select', { id: 'bk-rubriek', name: 'bk-rubriek', 'aria-describedby': 'bk-rubriek-hulp' });
  const rubriekHulp = h('p', { class: 'hulp', id: 'bk-rubriek-hulp', text: RUBRIEK_HULP });
  const rubriekWeg = h('p', { class: 'hulp rubriek-weg', id: 'bk-rubriek-weg', 'aria-live': 'polite' });
  const naamVan = (code) => { const r = lijst.find((x) => x.code === code); return r ? `${r.code} · ${r.naam}` : String(code); };
  const tegen = { ontvangen: 'uitgegeven', uitgegeven: 'ontvangen' };
  const soortVan = { ontvangen: 'ontvangst', uitgegeven: 'uitgave' };
  const hoofd = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  // O65: bij een opgeslagen boeking aan de andere kant noemt de hulp onder de keuze de oude rubriek
  const oudeHulp = oudeRubriek != null ? h('p', { class: 'hulp', id: 'bk-rubriek-oud',
    text: `Deze boeking stond op ${naamVan(oudeRubriek)}. Die rubriek hoort bij ${tegen[st.richting]}. Is het een ${soortVan[tegen[st.richting]]}? Kies dan hierboven ${hoofd(tegen[st.richting])}.` }) : null;
  if (oudeHulp) rubriek.setAttribute('aria-describedby', 'bk-rubriek-hulp bk-rubriek-oud');
  function vulRubrieken() {
    leeg(rubriek);
    if (!st.richting) {
      rubriek.disabled = true;
      rubriek.append(h('option', { value: '', text: 'Kies eerst ontvangen of uitgegeven' }));
      rubriek.value = '';
      return;
    }
    rubriek.disabled = false;
    if (st.rubriek == null) rubriek.append(h('option', { value: '', text: 'Kies een rubriek' }));
    rubriek.append(...lijst.filter((r) => pastBijKant(r.code, st.richting)).map((r) => h('option', { value: String(r.code), text: `${r.code} · ${r.naam}` })));
    rubriek.value = st.rubriek == null ? '' : String(st.rubriek);
  }
  const btwTekst = h('span', { id: 'bk-btw-uitleg' });
  const btwKnop = h('button', { class: 'knop-tekst', type: 'button', text: 'Wijzig', 'aria-label': 'Wijzig btw-code', 'aria-expanded': 'false', 'aria-controls': 'bk-btw' });
  const btwKeuze = segmenten({ id: 'bk-btw', legend: 'Btw-code', naam: 'bk-btw', klasse: 'onder-elkaar',
    keuzes: btwCodes.map((b) => [b.code, `${b.code} · ${b.uitleg}`]), waarde: st.btw_code, onchange: (w) => { st.btw_code = Number(w); btwZelf = true; btwBijwerken(); } });
  btwKeuze.hidden = true;
  const zetBtwRadio = () => { for (const r of btwKeuze.querySelectorAll('input')) r.checked = Number(r.value) === Number(st.btw_code); };
  // S3b ronde 2: zonder rubriek (nog niet gekozen, of leeggemaakt na wisselen van kant) volgt de btw-code nog uit de rubriek,
  // tenzij hij met "Wijzig" zelf is gekozen
  let btwZelf = false;
  function btwBijwerken() {
    btwTekst.textContent = st.rubriek == null && !btwZelf ? 'Btw-code volgt uit de rubriek' : `Btw-code ${st.btw_code} · ${btwUitleg(st.btw_code)}`;
  }
  const kiesRubriek = (code) => {
    st.rubriek = code;
    btwZelf = false;
    const r = lijst.find((x) => x.code === code);
    if (r) { st.btw_code = r.btw_code; zetBtwRadio(); btwBijwerken(); }
  };
  rubriek.addEventListener('change', () => {
    kiesRubriek(rubriek.value ? Number(rubriek.value) : null);
    rubriekWeg.textContent = '';
    const leegOptie = rubriek.querySelector('option[value=""]');
    if (leegOptie && st.rubriek != null) leegOptie.remove();
  });
  // Wisselen van kant (O67): 510 en 1500 blijven; past de rubriek niet, dan leeg met een regel (aria-live); nooit stil een andere
  // rubriek; de focus blijft op het keuzerondje. Een opgeslagen boeking aan de andere kant krijgt bij de passende kant zijn rubriek terug.
  function kantGewisseld() {
    rubriekWeg.textContent = '';
    if (st.rubriek != null && !pastBijKant(st.rubriek, st.richting)) {
      rubriekWeg.textContent = `${naamVan(st.rubriek)} past niet bij ${st.richting} en is weggehaald. Kies een rubriek.`;
      st.rubriek = null;
    } else if (st.rubriek == null && oudeRubriek != null && pastBijKant(oudeRubriek, st.richting)) {
      st.rubriek = oudeRubriek; // de opgeslagen rubriek en btw-code (niet de standaard)
    } else if (st.rubriek == null && voorstel != null) {
      if (pastBijKant(voorstel, st.richting)) kiesRubriek(voorstel);
      voorstel = null; // alleen bij de eerste keuze van de kant
    }
    vulRubrieken();
    btwBijwerken();
  }
  vulRubrieken();
  btwKnop.addEventListener('click', () => {
    btwKeuze.hidden = !btwKeuze.hidden;
    btwKnop.setAttribute('aria-expanded', String(!btwKeuze.hidden));
    if (!btwKeuze.hidden) (btwKeuze.querySelector('input:checked') || btwKeuze.querySelector('input')).focus();
  });
  btwBijwerken();
  const rubriekBlok = h('div', { class: 'veld-blok' }, h('label', { class: 'veld', for: 'bk-rubriek', text: 'Rubriek' }), rubriek, rubriekHulp, oudeHulp, rubriekWeg,
    h('p', { class: 'hulp btw-regel' }, btwTekst, btwKnop), btwKeuze);
  // O65: de melding staat direct onder de kop (statisch, geen role=alert)
  const andereKantMelding = oudeRubriek != null ? h('p', { class: 'melding andere-kant-melding',
    text: `De rubriek van deze boeking past niet bij ${st.richting}. Kies hieronder een rubriek die past.` }) : null;

  const rekening = segmenten({ id: 'bk-rekening', legend: 'Bank of kas', naam: 'bk-rekening', keuzes: [['bank', 'Bank'], ['kas', 'Kas']], waarde: st.rekening, onchange: (w) => { st.rekening = w; } });
  const meer = h('details', { class: 'inklap', open: !!st.dagafschrift_nr }, h('summary', { text: 'Meer: dagafschrift-nr' }),
    h('div', { class: 'inklap-binnen' }, veld({ id: 'bk-dagafschrift', label: 'Dagafschrift-nr (optioneel)', waarde: st.dagafschrift_nr, attrs: { maxlength: '20', autocomplete: 'off' }, oninput: (e) => { st.dagafschrift_nr = e.target.value; } })));

  // Verwijderen apart onderaan, ver van Opslaan (O27)
  const verwijderKnop = h('button', { class: 'knop', type: 'button', text: 'Verwijder boeking' });
  const verwijderBlok = h('div', { class: 'apart' }, verwijderKnop);

  // Vaste balk (O26): links het bedrag kort met in dezelfde cel "Opgeslagen"; rechts Opslaan, na opslaan "Nog een boeking"
  const balkTekst = h('span', { class: 'tot-kort' });
  const balkMelding = h('span', { class: 'balk-melding', 'aria-hidden': 'true', text: 'Opgeslagen' });
  const vastBlok = h('span', { class: 'tot-kort-blok' }, h('span', { class: 'tot-kort-tekst' }, h('span', { class: 'sr-only', text: 'Bedrag ' }), balkTekst), balkMelding);
  const nogEen = h('button', { class: 'knop', type: 'button', text: 'Nog een boeking', hidden: true });
  const opslaan = h('button', { class: 'knop knop-hoofd', type: 'submit', text: 'Opslaan' });
  const vast = h('div', { class: 'vast' }, vastBlok, nogEen, opslaan);
  function balkBijwerken() {
    const c = naarCenten(st.bedrag);
    const b = c !== null && c > 0 ? toonBedrag(c) : '€ –';
    balkTekst.textContent = st.richting === 'uitgegeven' ? `Uit ${b}` : st.richting === 'ontvangen' ? `In ${b}` : b;
  }
  balkBijwerken();
  // Na opslaan staat "Nog een boeking" op de plek van Opslaan (op 360 px passen ze niet naast elkaar); wijzig je weer iets,
  // dan komt Opslaan terug. "Opgeslagen" staat in dezelfde cel als het bedrag, dus de balk verspringt niet.
  const weerBewerken = () => {
    vastBlok.classList.remove('opgeslagen');
    if (!nogEen.hidden) { const hadFocus = document.activeElement === nogEen; nogEen.hidden = true; opslaan.hidden = false; if (hadFocus) opslaan.focus(); }
  };
  form.addEventListener('input', weerBewerken);
  form.addEventListener('change', weerBewerken);
  // Een veld met focus nooit onder de vaste balk (O10; ook in WebKit, zoals bij Facturen)
  form.addEventListener('focusin', (e) => {
    const el = e.target;
    if (!el.matches('input, select') || el.closest('.vast')) return;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (document.activeElement !== el || !vast.isConnected) return;
      const balkBoven = vast.getBoundingClientRect().top;
      const r = (el.classList.contains('seg-radio') ? el.closest('.segmenten') : el).getBoundingClientRect();
      const fout = el.nextElementSibling && el.nextElementSibling.classList.contains('fout') ? el.nextElementSibling.getBoundingClientRect().bottom : r.bottom;
      const onder = Math.max(r.bottom, fout) + 16;
      if (onder > balkBoven) window.scrollBy({ top: Math.min(onder - balkBoven, Math.max(0, r.top - 16)), behavior: 'instant' });
    }));
  });

  form.append(...[foutBoven, richting, bedrag, datum, omschrijving, rubriekBlok, rekening, meer, st.id ? verwijderBlok : null, vast].filter(Boolean));

  // ----- Fouten op de goede plek -----
  const VELD = { richting: richting, bedrag: bedragInvoer, datum: datum.querySelector('input'), omschrijving: omschrijving.querySelector('input'),
    rubriek, verdeling: rubriek, btw_code: btwKeuze, rekening, dagafschrift_nr: () => form.querySelector('#bk-dagafschrift') };
  const vind = (k) => { const v = VELD[k]; return typeof v === 'function' ? v() : v || null; };
  function fouten(velden, melding) {
    const metVeld = Object.fromEntries(Object.entries(velden || {}).filter(([k]) => vind(k)));
    const eerste = toonFouten(form, metVeld, vind);
    if (metVeld.btw_code) btwKnop.setAttribute('aria-expanded', 'true');
    const zonderVeld = Object.entries(velden || {}).filter(([k]) => !vind(k)).map(([, m]) => m);
    foutBoven.textContent = [melding || 'Niet opgeslagen. Kijk de gemarkeerde velden na.', ...zonderVeld].join(' ');
    foutBoven.hidden = false;
    (eerste || foutBoven).focus();
  }
  function algemeneFout(tekst) { toonFouten(form, {}, vind); foutBoven.textContent = tekst; foutBoven.hidden = false; foutBoven.focus(); }

  // ----- Opslaan (O11, O26) -----
  let bezig = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (bezig) return;
    bezig = true;
    try {
      const body = { jaar, richting: st.richting, bedrag: bedragInvoer.value, datum: st.datum, omschrijving: st.omschrijving, rubriek: st.rubriek,
        btw_code: st.btw_code, rekening: st.rekening, dagafschrift_nr: st.dagafschrift_nr, versie: st.versie };
      const r = st.id ? await api('boekingen/' + st.id, { methode: 'PUT', body }) : await api('boekingen', { methode: 'POST', body });
      if (!r.ok) {
        if (r.status === 422) fouten(r.data.velden, r.data.fout);
        else if (r.status === 409 || r.status === 403) algemeneFout(r.data.fout || NETWERKFOUT);
        else algemeneFout(NETWERKFOUT);
        return;
      }
      toonFouten(form, {}, vind);
      foutBoven.hidden = true;
      bewaard = r.data.boeking;
      const nieuw = !st.id;
      st.id = bewaard.id;
      st.versie = bewaard.versie;
      bewaarLaatst(st.rubriek, st.rekening);
      if (oudeRubriek != null) {
        // opgeslagen met een passende rubriek: de melding en de hulp over de oude rubriek zijn niet meer nodig (O65)
        oudeRubriek = null;
        if (andereKantMelding) andereKantMelding.remove();
        if (oudeHulp) oudeHulp.remove();
        rubriek.setAttribute('aria-describedby', [...(rubriek.getAttribute('aria-describedby') || '').split(' ')].filter((x) => x && x !== 'bk-rubriek-oud').join(' '));
      }
      if (nieuw) {
        if (history.replaceState) history.replaceState(null, '', '#boeking/' + st.id);
        kop.textContent = 'Boeking wijzigen';
        if (!verwijderBlok.isConnected) vast.before(verwijderBlok);
      }
      vastBlok.classList.add('opgeslagen');
      meld(`Boeking opgeslagen: ${bewaard.omschrijving}, ${toonBedrag(bewaard.bedrag_cent)}.`);
      nogEen.hidden = false;
      opslaan.hidden = true;
      nogEen.focus();
    } finally { bezig = false; }
  });
  nogEen.addEventListener('click', () => { location.hash = '#boeking/nieuw'; });

  verwijderKnop.addEventListener('click', async () => {
    if (!bewaard) return;
    const ja = await bevestig({
      kop: 'Boeking verwijderen?',
      regels: [['Omschrijving', bewaard.omschrijving], ['Datum', toonDatum(bewaard.datum)], ['Bedrag', `${bewaard.richting === 'uitgegeven' ? 'uit' : 'in'} ${toonBedrag(bewaard.bedrag_cent)}`]],
      zin: 'Deze boeking wordt verwijderd. Dat kun je niet ongedaan maken.',
      ja: 'Verwijderen',
    });
    if (!ja) return;
    const r = await api(`boekingen/${st.id}?versie=${st.versie}`, { methode: 'DELETE' });
    if (!r.ok) { algemeneFout(r.status === 409 || r.status === 403 ? r.data.fout : 'Verwijderen lukte niet. Probeer het opnieuw.'); return; }
    meld(`Boeking verwijderd: ${bewaard.omschrijving}.`, true);
    focusNaLijst = bewaard.datum.slice(0, 7);
    location.hash = `#boekingen/${jaar}`;
  });

  if (!scherm(versie, h('a', { class: 'terug', href: `#boekingen/${jaar}`, text: '← Boekingen' }), kop, jaarRegel, andereKantMelding, form)) return null;
  volgToetsenbord();
  return kop;
}

// De vaste balk blijft boven het toetsenbord van de telefoon (O10, via visualViewport).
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
