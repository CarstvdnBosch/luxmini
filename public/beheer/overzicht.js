// LUX mini — beheer: tab Overzicht en een nieuw boekjaar (brief 2026-11-07-beheer-administratie, S7; Ontwerprichting S7 punt 1–5,
// O15–O17, O20–O23, O28–O32). Schermen achter # in de tab Overzicht: #overzicht en #overzicht/<jaar> (jaarkeuze, blok
// "Boekjaren" met "+ Nieuw boekjaar" en afsluiten/heropenen) en #boekjaar/nieuw (het scherm is de bevestiging).
// Patroon van boekingen.js en facturen.js: alle tekst via textContent, voor rol lezen worden geen knoppen, links of velden
// gemaakt om iets te veranderen. Hulpfuncties en het gekozen boekjaar (O23) komen uit boekingen.js.
// S3 (#46; Ontwerprichting S3 punt 1–5 en 7, O33–O38): bovenaan de Controle ("Alles klopt in <jaar>." of per maand wat niet
// klopt, met een link naar #boekingen/<jaar>/<mm>), daaronder de Saldi per maand; het blok "Boekjaren" blijft onderaan.
// Alle bedragen en de woorden van de controle komen van de Worker (GET /api/beheer/overzicht, src/beheer/saldi.js).
// S4 (#47; Ontwerprichting S3/S4 punt 6, O5, O39–O41): tussen Controle en Saldi het blok "Btw per kwartaal" (1a omzet, 1a btw,
// 5b voorbelasting, Te betalen / Terug te vragen); de bedragen rekent de Worker (src/beheer/btw.js), het scherm rondt niets af.
// S5 (#48; Ontwerprichting S5 punt 1–5, O42–O48): #import (import.js) met "Importeer uit Excel" in "Boekjaren" en de link
// "Of importeer een boekjaar uit je Excel" in de lege staat (alleen rol schrijven); na importeren Overzicht op dat jaar.
// S3b (brief 2026-12-30-beheer-bank-kas; Ontwerprichting punt 1, 3; O58–O60, O63, O64, O69, O72): Saldi per maand per rekening
// (h4 "Bank" en h4 "Kas", elk een eigen tabel of eigen kaarten; nergens bank en kas samen), de Controle per rekening en voor
// boekingen met een rubriek aan de andere kant, en in Nieuw boekjaar twee beginsaldi (bank en kas).
import { h, leeg, vervangInhoud, api, bevestig, toonFouten, gekozenBoekjaar, kiesBoekjaar, standaardJaar, naarNieuwBoekjaar } from './boekingen.js';
import { naarCenten, toonBedrag, toonIban, zichtbareMaanden, maandNaam, kwartaalStand } from './reken.js';
import { toonImport } from './import.js';

const app = document.getElementById('overzicht-app');
const statusRegel = document.getElementById('overzicht-status');
if (app) start();

const NIET_GEMAAKT = 'Het boekjaar is niet gemaakt. Je invoer staat er nog; probeer het opnieuw.';
const IBAN_HULP = 'Zoals op je bankpas: landcode, 2 cijfers en je rekeningnummer.'; // zoals Instellingen voor facturen

// Zichtbare statusmelding van Overzicht (role="status"); alleenVoorlezen: geen vak in beeld (bijv. "Boekjaar 2026").
let meldTimer = 0;
function meld(tekst, alleenVoorlezen = false) {
  if (!statusRegel) return;
  statusRegel.classList.toggle('sr-only', alleenVoorlezen);
  statusRegel.textContent = '';
  clearTimeout(meldTimer);
  meldTimer = setTimeout(() => { statusRegel.textContent = tekst; }, 30);
}
// ook een melding die nog moet verschijnen vervalt (S5: een snel antwoord op "Het bestand wordt gelezen.")
function wisMelding() { clearTimeout(meldTimer); if (statusRegel && statusRegel.textContent) statusRegel.textContent = ''; }

// ---------- Start en adressen ----------
let magSchrijven = false;
let eersteKeer = true;
let schermVersie = 0;
let tabGeklikt = 0;
document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[role="tab"]')) tabGeklikt = Date.now(); }, true);

async function start() {
  const r = await api('ik');
  magSchrijven = r.ok && r.data.rol === 'schrijven';
  window.addEventListener('hashchange', route);
  route();
}

function adres() {
  const naam = (location.hash || '').slice(1);
  if (naam === 'overzicht') return { scherm: 'overzicht', jaar: null };
  const m = /^overzicht\/([0-9]{4})$/.exec(naam);
  if (m) return { scherm: 'overzicht', jaar: Number(m[1]) };
  if (naam === 'boekjaar/nieuw') return { scherm: 'nieuw' };
  if (naam === 'import' || /^import-maand-[0-9]{2}$/.test(naam)) return { scherm: 'import' };
  if (/^(overzicht|boekjaar)(\/|$)/.test(naam)) return { scherm: 'overzicht', jaar: null };
  return null; // een andere tab
}

async function route() {
  const a = adres();
  if (!a) {
    // naar een andere tab: het formulier "Nieuw boekjaar" gaat weg, zodat er geen verborgen formulier blijft staan
    // (ook het importscherm: dan is ook het gekozen bestand uit het geheugen weg, S5)
    if (app.querySelector('form, .import-scherm')) { schermVersie++; leeg(app); app.append(h('h2', { class: 'paneel-kop', text: 'Overzicht' })); }
    eersteKeer = false;
    return;
  }
  const versie = ++schermVersie;
  wisMelding();
  const naImport = wachtendeMelding;
  wachtendeMelding = null;
  // focus naar de kop van het nieuwe scherm, behalve bij het laden en als je met de tabrij wisselt (zoals Boekingen, O3)
  const vanTab = (document.activeElement && document.activeElement.getAttribute('role') === 'tab') || Date.now() - tabGeklikt < 1000;
  tabGeklikt = 0;
  const focus = !eersteKeer && !vanTab;
  eersteKeer = false;
  const kop = a.scherm === 'nieuw' ? await toonNieuw(versie) : a.scherm === 'import' ? toonImportScherm(versie) : await toonOverzicht(versie, a.jaar);
  if (versie !== schermVersie) return;
  if ((focus || naImport) && kop) kop.focus({ preventScroll: true });
  if (naImport) meld(naImport); // na importeren: status onder de kop, de Controle direct in beeld (punt 5, O48)
}

// ---------- Importeren (S5; Ontwerprichting S5 punt 2–5) ----------
let wachtendeMelding = null;
function toonImportScherm(versie) {
  if (!magSchrijven) { location.replace('#overzicht'); return null; } // rol lezen: geen uploadveld (O42)
  return toonImport({
    toon: (...inhoud) => scherm(versie, ...inhoud),
    meld,
    wis: wisMelding,
    terugJaar: gekozenBoekjaar(),
    klaar(jaar, tekst) {
      // Overzicht op het geïmporteerde jaar, focus op de kop "Overzicht", status (O48)
      wachtendeMelding = tekst;
      kiesBoekjaar(jaar);
      window.scrollTo(0, 0);
      location.hash = `#overzicht/${jaar}`;
    },
  });
}

function scherm(versie, ...inhoud) {
  if (versie !== schermVersie) return false;
  // de focus blijft op dezelfde link of hetzelfde veld als het overzicht na "terug naar Overzicht" opnieuw wordt opgebouwd
  vervangInhoud(app, inhoud.flat(Infinity).filter((x) => x != null && x !== false));
  const kop = app.querySelector(':scope > .balkje') || app.querySelector(':scope > .paneel-kop');
  if (statusRegel && kop) kop.after(statusRegel);
  return true;
}

function geenOpslag(versie, r) {
  const kop = h('h2', { class: 'paneel-kop', tabindex: '-1', text: 'Overzicht' });
  const tekst = r.status === 503 ? 'Het overzicht is nog niet beschikbaar: de opslag is nog niet ingesteld.'
    : (r.data && r.data.fout) || 'Het overzicht kon niet worden geladen. Ververs de pagina.';
  scherm(versie, kop, h('p', { class: 'melding', text: tekst }));
  return kop;
}

const afgeslotenTekst = (jaar) => `Boekjaar ${jaar} is afgesloten. Je kunt het bekijken en exporteren.`;
const optieTekst = (j) => (j.afgesloten ? `${j.jaar} (afgesloten)` : String(j.jaar));

// ---------- Overzicht (punt 1, 4 en 5; O16, O23, O28, O31, O32) ----------
async function toonOverzicht(versie, gevraagdJaar) {
  const jr = await api('boekjaren');
  if (!jr.ok) return geenOpslag(versie, jr);
  const jaren = jr.data.boekjaren || [];
  const kop = h('h2', { class: 'paneel-kop', id: 'overzicht-kop', tabindex: '-1', text: 'Overzicht' });

  // Lege staat (punt 5): geen jaarkeuze; rol schrijven heeft "+ Nieuw boekjaar" als enige knop (O32)
  if (!jaren.length) {
    kiesBoekjaar(null);
    const inhoud = magSchrijven
      ? [h('p', { text: 'Er is nog geen boekjaar. Begin hier je eerste boekjaar.' }), h('a', { class: 'knop knop-hoofd', href: '#boekjaar/nieuw', text: '+ Nieuw boekjaar' }),
        // S5 (O42): de import als link, zodat "+ Nieuw boekjaar" de enige knop blijft (O32)
        h('p', { class: 'leeg-verder' }, h('a', { class: 'terug', href: '#import', text: 'Of importeer een boekjaar uit je Excel' }))]
      : [h('p', { text: 'Er is nog geen boekjaar. Zodra er een is, zie je hier het overzicht.' })];
    scherm(versie, h('div', { class: 'balkje' }, kop), h('div', { class: 'leeg-lijst' }, inhoud));
    return kop;
  }

  let jaar = gevraagdJaar && jaren.some((j) => j.jaar === gevraagdJaar) ? gevraagdJaar : standaardJaar(jaren);
  kiesBoekjaar(jaar);

  // Jaarkeuze (O23): één <select>, wordt bij een ander jaar of na afsluiten niet opnieuw gemaakt (focus blijft)
  const keuzeId = 'ov-jaar';
  const keuze = h('select', { id: keuzeId }, jaren.map((j) => h('option', { value: String(j.jaar), text: optieTekst(j) })));
  keuze.value = String(jaar);
  const balk = h('div', { class: 'balkje' }, kop, h('div', { class: 'jaarkeuze' }, h('label', { class: 'veld', for: keuzeId, text: 'Boekjaar' }), keuze));
  const regel = h('p', { class: 'meekijken afgesloten-regel', hidden: true });
  const inhoud = h('div', { class: 'overzicht-inhoud' });
  let tekenVersie = 0;
  async function tekenJaar(j) {
    const v = ++tekenVersie;
    const r = await api('overzicht?jaar=' + j);
    if (v !== tekenVersie) return false;
    leeg(inhoud);
    if (!r.ok) {
      inhoud.append(h('p', { class: 'melding', text: r.status === 503 ? 'Het overzicht is nog niet beschikbaar: de opslag is nog niet ingesteld.' : 'Het overzicht kon niet worden geladen. Ververs de pagina.' }));
      return true;
    }
    inhoud.append(...jaarBlokken(j, r.data));
    return true;
  }

  // Blok "Boekjaren" (alleen rol schrijven, O15, O31): "+ Nieuw boekjaar" en afsluiten/heropenen van het gekozen jaar
  let blok = null;
  let wissel = null;
  let fout = null;
  if (magSchrijven) {
    const blokKop = h('h3', { class: 'groep-kop', id: 'ov-boekjaren-kop', text: 'Boekjaren' });
    wissel = h('button', { class: 'knop', type: 'button', id: 'ov-wissel' });
    fout = h('p', { class: 'melding', role: 'alert', hidden: true });
    blok = h('section', { class: 'apart boekjaren-blok', 'aria-labelledby': 'ov-boekjaren-kop' }, blokKop,
      h('div', { class: 'acties' }, h('a', { class: 'knop knop-hoofd', href: '#boekjaar/nieuw', text: '+ Nieuw boekjaar' }), wissel,
        h('a', { class: 'knop', href: '#import', text: 'Importeer uit Excel' })), fout); // S5 (O42)
    wissel.addEventListener('click', () => wisselAfgesloten());
  }

  const vanJaar = (j) => jaren.find((x) => x.jaar === j);
  function bijwerken() {
    const bj = vanJaar(jaar);
    regel.textContent = bj.afgesloten ? afgeslotenTekst(jaar) : '';
    regel.hidden = !bj.afgesloten;
    for (const o of keuze.options) o.textContent = optieTekst(vanJaar(Number(o.value)));
    if (wissel) wissel.textContent = bj.afgesloten ? `Heropen ${jaar}` : `Sluit ${jaar} af`;
  }
  bijwerken();

  keuze.addEventListener('change', async () => {
    jaar = Number(keuze.value);
    const j = jaar;
    kiesBoekjaar(j);
    if (history.replaceState) history.replaceState(null, '', `#overzicht/${j}`);
    if (fout) fout.hidden = true;
    bijwerken();
    // de blokken opnieuw getekend zonder herladen; het <select> blijft (punt 7, O23)
    if (await tekenJaar(j)) meld(`Boekjaar ${j}`, true);
  });

  // Afsluiten en heropenen (punt 4; O31, V5): altijd met een bevestiging, "Annuleren" heeft de focus
  let bezig = false;
  async function wisselAfgesloten() {
    if (bezig) return;
    const j = jaar;
    const dicht = vanJaar(j).afgesloten;
    bezig = true;
    try {
      fout.hidden = true;
      const gegevens = await api('boekjaren/' + j);
      const aantal = gegevens.ok ? String(gegevens.data.boekjaar.aantal_boekingen) : '–';
      const ja = await bevestig(dicht
        ? { kop: `Boekjaar ${j} heropenen?`, regels: [['Boekjaar', String(j)], ['Boekingen', aantal]],
          zin: `Daarna kun je boekingen in ${j} weer toevoegen, wijzigen en verwijderen. Sluit het jaar daarna weer af.`, ja: 'Heropenen' }
        : { kop: `Boekjaar ${j} afsluiten?`, regels: [['Boekjaar', String(j)], ['Boekingen', aantal]],
          zin: `Daarna kun je ${j} bekijken en exporteren, maar niet meer wijzigen. Heropenen kan later.`, ja: 'Afsluiten' });
      if (!ja) return;
      const r = await api(`boekjaren/${j}/${dicht ? 'heropenen' : 'afsluiten'}`, { methode: 'POST', body: {} });
      if (!r.ok) {
        fout.textContent = dicht ? `Boekjaar ${j} is niet heropend. Probeer het opnieuw.` : `Boekjaar ${j} is niet afgesloten. Probeer het opnieuw.`;
        fout.hidden = false;
        wissel.focus();
        return;
      }
      vanJaar(j).afgesloten = !!r.data.boekjaar.afgesloten;
      bijwerken();
      meld(vanJaar(j).afgesloten ? `Boekjaar ${j} is afgesloten.` : `Boekjaar ${j} is weer open.`);
      wissel.focus(); // de knop met de nieuwe tekst ("Heropen …" of "Sluit … af")
    } finally { bezig = false; }
  }

  await tekenJaar(jaar);
  if (!scherm(versie, balk, regel, inhoud, blok)) return null;
  return kop;
}

// ---------- Controle en saldi per maand (S3; Ontwerprichting S3 punt 1–3, 5; O6, O13, O17, O21, O33–O35) ----------
const saldoTekst = (cent) => toonBedrag(cent); // "€ 1.234,56", negatief "− € 12,50" (nooit alleen kleur)
const regels = (paren) => h('dl', { class: 's-regels' }, paren.map(([dt, cent, klasse]) => h('div', { class: klasse || null }, h('dt', { text: dt }), h('dd', { class: 'n', text: saldoTekst(cent) }))));

function jaarBlokken(jaar, data) {
  const o = data.overzicht;
  // Jaar zonder boekingen (punt 3; S3b O59): de zin en beide beginsaldi, zonder saldi; de controle alleen als een beginsaldo
  // afwijkt (regel b; de andere regels kunnen zonder boekingen niet voorkomen)
  if (!o.aantal) {
    return [o.controle.klopt ? null : controleBlok(jaar, o.controle, false), h('div', { class: 'overzicht-leeg' },
      h('p', { text: `Nog geen boekingen in ${jaar}.` }),
      h('p', { text: `Beginsaldo bank op 1 januari ${jaar}: ${saldoTekst(o.totaal.bank.begin_cent)}` }),
      h('p', { text: `Beginsaldo kas op 1 januari ${jaar}: ${saldoTekst(o.totaal.kas.begin_cent)}` }))].filter(Boolean);
  }
  return [controleBlok(jaar, o.controle, o.kas_in_gebruik), data.btw ? btwBlok(jaar, data.btw, o.laatste_maand) : null, saldiBlok(jaar, o)].filter(Boolean);
}

function controleBlok(jaar, controle, kasInGebruik) {
  const kopId = 'ov-controle-kop';
  const kop = h('h3', { class: 'groep-kop', id: kopId, text: 'Controle' });
  let uitslag;
  if (controle.klopt) {
    // Alles klopt (punt 5): vlak op salie, inkt, vinkje; de administratie klopt in zichzelf, daarom de toevoeging over de bank
    uitslag = h('p', { class: 'controle-klopt' }, h('span', { class: 'vink', 'aria-hidden': 'true', text: '✓' }),
      h('span', { text: kasInGebruik ? `Alles klopt in ${jaar}. Vergelijk het eindsaldo bank met je bankafschrift en tel je kas na.`
        : `Alles klopt in ${jaar}. Vergelijk het eindsaldo bank met je bankafschrift.` }));
  } else if (controle.punten.every((p) => !p.link)) {
    // Jaar zonder boekingen met een afwijkend beginsaldo (S3 ronde 3): alleen de zin van de Worker, zonder maandlink
    uitslag = h('div', { class: 'melding controle-fout' }, controle.punten.map((p) => h('p', { text: p.tekst })));
  } else {
    // Iets klopt niet: per maand één regel in de woorden van de Worker, met de link naar die maand (ook voor rol lezen, O37)
    uitslag = h('div', { class: 'melding controle-fout' },
      h('p', { text: `Niet alles klopt in ${jaar}. Bekijk de maanden hieronder.` }),
      h('ul', { class: 'controle-punten' }, controle.punten.map((p) => h('li', {},
        h('span', { text: p.tekst }),
        p.link ? h('a', { class: 'terug', href: `#boekingen/${jaar}/${String(p.maand).padStart(2, '0')}`, text: p.link }) : null))));
  }
  return h('section', { class: 'controle-blok', 'aria-labelledby': kopId }, kop, uitslag);
}

// Per rekening (S3b, Ontwerprichting punt 1; O58–O60): h4 "Bank" en h4 "Kas", elk met een eigen tabel (≥ 761 px) of eigen kaarten.
const REKENING = { bank: { kop: 'Bank', boekingen: 'bankboekingen' }, kas: { kop: 'Kas', boekingen: 'kasboekingen' } };

function saldiBlok(jaar, o) {
  const kopId = 'ov-saldi-kop';
  const n = zichtbareMaanden(jaar, o.laatste_maand);
  const maanden = o.maanden.slice(0, n); // januari → december, alleen de zichtbare maanden (O35)
  return h('section', { class: 'saldi-blok', 'aria-labelledby': kopId }, h('h3', { class: 'groep-kop', id: kopId, text: 'Saldi per maand' }),
    rekeningSaldi(jaar, 'bank', maanden, o.totaal.bank, true),
    rekeningSaldi(jaar, 'kas', maanden, o.totaal.kas, o.kas_in_gebruik));
}

function rekeningSaldi(jaar, r, maanden, t, inGebruik) {
  const kopId = `ov-saldi-${r}-kop`;
  const kop = h('h4', { class: 'rekening-kop', id: kopId, text: REKENING[r].kop });
  // Kas niet in gebruik (O59): alleen één zin met het saldo, zonder tabel of kaarten (ook als het beginsaldo kas niet 0 is)
  if (!inGebruik) {
    return h('div', { class: 'rekening-saldi', 'data-rekening': r }, kop,
      h('p', { class: 'saldo-geen-kas' }, `Geen kasboekingen in ${jaar}. Saldo kas het hele jaar: `, h('span', { class: 'nowrap', text: saldoTekst(t.eind_cent) })));
  }

  // Desktop (≥ 761 px): tabel met caption, th scope en tfoot "Heel <jaar>" (O21, O34); een lege maand is een gewone rij met € 0,00
  const tabel = h('table', { class: 'lijst-tabel saldi-tabel' },
    h('caption', { class: 'sr-only', text: `Saldi ${r} per maand ${jaar}` }),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Maand' }),
      ['Beginsaldo', 'Bij', 'Af', 'Eindsaldo'].map((k) => h('th', { scope: 'col', class: 'n', text: k })))),
    h('tbody', {}, maanden.map((m) => h('tr', { class: 'lees' }, h('th', { scope: 'row', text: maandNaam(m.maand, true) }),
      [m[r].begin_cent, m[r].bij_cent, m[r].af_cent, m[r].eind_cent].map((c) => h('td', { class: 'n', text: saldoTekst(c) }))))),
    h('tfoot', {}, h('tr', {}, h('th', { scope: 'row', text: `Heel ${jaar}` }),
      [t.begin_cent, t.bij_cent, t.af_cent, t.eind_cent].map((c) => h('td', { class: 'n', text: saldoTekst(c) })))));

  // Telefoon: per maand een kaart zonder link; een maand zonder boekingen op deze rekening één regel (O60), daarna "Heel <jaar>"
  const kaart = (titel, paren) => h('li', { class: 'saldo-kaart' }, h('p', { class: 's-maand', text: titel }), regels(paren));
  const kaarten = h('ul', { class: 'saldo-kaarten' },
    maanden.map((m) => (m[r].aantal
      ? kaart(maandNaam(m.maand, true), [['Beginsaldo', m[r].begin_cent], ['Bij', m[r].bij_cent], ['Af', m[r].af_cent], ['Eindsaldo', m[r].eind_cent, 'eind']])
      : h('li', { class: 'saldo-kaart leeg' }, h('p', { class: 'saldo-regel' }, h('span', { text: `${maandNaam(m.maand, true)} · geen ${REKENING[r].boekingen}` }), h('span', { class: 'n', text: saldoTekst(m[r].eind_cent) }))))),
    kaart(`Heel ${jaar}`, [['Beginsaldo', t.begin_cent], ['Bij', t.bij_cent], ['Af', t.af_cent], ['Eindsaldo', t.eind_cent, 'eind']]));
  kaarten.lastElementChild.classList.add('heel');

  return h('div', { class: 'rekening-saldi', 'data-rekening': r }, kop, tabel, kaarten);
}

// ---------- Btw per kwartaal (S4; Ontwerprichting S3/S4 punt 6; O5, O13, O21, O39–O41) ----------
const KWARTAAL_NAAM = ['1e kwartaal', '2e kwartaal', '3e kwartaal', '4e kwartaal'];
const KWARTAAL_MAANDEN = ['januari–maart', 'april–juni', 'juli–september', 'oktober–december'];
const LOOPT = ' (loopt nog)';
const NIET_BEGONNEN = 'Dit kwartaal is nog niet begonnen.';

// Het saldo in woorden (besluit hoofdsessie 29 dec.): positief = te betalen, negatief = terug te vragen, nul = niets
function saldoSoort(cent) {
  if (cent > 0) return { label: 'Te betalen', bedrag: toonBedrag(cent) };
  if (cent < 0) return { label: 'Terug te vragen', bedrag: toonBedrag(-cent) };
  return { label: null, bedrag: toonBedrag(0) };
}
const NUL_ZIN = ' · niets te betalen of terug te vragen';

// Tabelcel van het saldo: "Te betalen € …" / "Terug te vragen € …" / "€ 0,00 · niets te betalen of terug te vragen"
function saldoCel(cent) {
  const s = saldoSoort(cent);
  return s.label
    ? [h('span', { class: 'btw-soort', text: s.label + ' ' }), h('span', { class: 'btw-bedrag', text: s.bedrag })]
    : [h('span', { class: 'btw-bedrag', text: s.bedrag }), h('span', { class: 'btw-nul', text: NUL_ZIN })];
}
const nietBegonnenCel = () => [h('span', { 'aria-hidden': 'true', text: '–' }), h('span', { class: 'sr-only', text: 'nog niet begonnen' })];

function btwBlok(jaar, btw, laatsteMaand) {
  const kopId = 'ov-btw-kop';
  const hulpId = 'ov-btw-hulp';
  const nu = new Date();
  const kwartalen = btw.kwartalen.map((k) => ({ ...k, stand: kwartaalStand(jaar, k.kwartaal, laatsteMaand, nu) }));
  const j = btw.jaar;
  const RIJEN = [['1a omzet', 'omzet_cent'], ['1a btw', 'btw_cent'], ['5b voorbelasting', 'voorbelasting_cent']];

  // Desktop (≥ 761 px): rijen 1a omzet · 1a btw · 5b voorbelasting · Saldo; kolommen 1e–4e kwartaal en Heel <jaar> (O39)
  const cel = (k, inhoud) => h('td', { class: 'n' + (k && k.stand === 'nog-niet' ? ' btw-leeg' : '') }, k && k.stand === 'nog-niet' ? nietBegonnenCel() : inhoud);
  const tabel = h('table', { class: 'lijst-tabel btw-tabel', 'aria-describedby': hulpId },
    h('caption', { class: 'sr-only', text: `Btw per kwartaal ${jaar}` }),
    h('thead', {}, h('tr', {}, h('td', {}),
      kwartalen.map((k) => h('th', { scope: 'col', class: 'n' }, KWARTAAL_NAAM[k.kwartaal - 1], k.stand === 'lopend' ? h('span', { class: 'btw-loopt', text: LOOPT }) : null)),
      h('th', { scope: 'col', class: 'n', text: `Heel ${jaar}` }))),
    h('tbody', {},
      RIJEN.map(([label, veld]) => h('tr', { class: 'lees' }, h('th', { scope: 'row', text: label }),
        kwartalen.map((k) => cel(k, toonBedrag(k[veld]))), cel(null, toonBedrag(j[veld])))),
      h('tr', { class: 'lees btw-saldo' }, h('th', { scope: 'row', text: 'Saldo' }),
        kwartalen.map((k) => cel(k, saldoCel(k.saldo_cent))), cel(null, saldoCel(j.saldo_cent)))));

  // Telefoon: per kwartaal een kaart met h4 en dl in dezelfde volgorde; de laatste regel "Te betalen"/"Terug te vragen" (600)
  const regelsBtw = (w) => {
    const s = saldoSoort(w.saldo_cent);
    return h('dl', { class: 's-regels' },
      RIJEN.map(([label, veld]) => h('div', {}, h('dt', { text: label }), h('dd', { class: 'n', text: toonBedrag(w[veld]) }))),
      h('div', { class: 'eind' }, h('dt', { text: s.label || 'Saldo' }), h('dd', { class: 'n' }, s.label ? s.bedrag : saldoCel(0))));
  };
  const kaarten = h('ul', { class: 'btw-kaarten' },
    kwartalen.map((k) => h('li', { class: 'btw-kaart' + (k.stand === 'nog-niet' ? ' leeg' : '') },
      h('h4', { class: 's-maand' }, `${KWARTAAL_NAAM[k.kwartaal - 1]} (${KWARTAAL_MAANDEN[k.kwartaal - 1]})`, k.stand === 'lopend' ? LOOPT : ''),
      k.stand === 'nog-niet' ? h('p', { class: 'btw-niet-begonnen', text: NIET_BEGONNEN }) : regelsBtw(k))),
    h('li', { class: 'btw-kaart heel' }, h('h4', { class: 's-maand', text: `Heel ${jaar}` }), regelsBtw(j)));

  return h('section', { class: 'btw-blok', 'aria-labelledby': kopId },
    h('h3', { class: 'groep-kop', id: kopId, text: 'Btw per kwartaal' }),
    h('p', { class: 'hulp', id: hulpId, text: 'Zoals in de Excel (tab OB Aangifte). Facturen tellen hier nog niet mee.' }),
    tabel, kaarten);
}

// ---------- Nieuw boekjaar (punt 2 en 3; O20, O29, O30) ----------
function veld({ id, label, waarde = '', hulp, attrs = {} }) {
  const hulpId = hulp ? id + '-hulp' : null;
  const invoer = h('input', { id, name: id, type: 'text', 'aria-describedby': hulpId, ...attrs });
  invoer.value = waarde == null ? '' : String(waarde);
  return h('div', { class: 'veld-blok' }, h('label', { class: 'veld', for: id, text: label }), hulp ? h('p', { class: 'hulp', id: hulpId, text: hulp }) : null, invoer);
}

async function toonNieuw(versie) {
  if (!magSchrijven) { location.replace('#overzicht'); return null; } // rol lezen: geen nieuw boekjaar (O15)
  const r = await api('boekjaren/voorstel');
  if (!r.ok) return geenOpslag(versie, r);
  const v = r.data.voorstel;
  const volgend = v.soort === 'volgend';
  const terugJaar = gekozenBoekjaar();

  const kop = h('h2', { class: 'paneel-kop', tabindex: '-1', text: 'Nieuw boekjaar' });
  const form = h('form', { class: 'factuur-form boekjaar-form', novalidate: true });
  const foutBoven = h('p', { class: 'melding', role: 'alert', tabindex: '-1', hidden: true });
  const knop = h('button', { class: 'knop knop-hoofd', type: 'submit' });

  // ----- Velden -----
  let jaarInvoer = null;
  const delen = [foutBoven];
  if (volgend) {
    delen.push(h('dl', { class: 'gegevens boekjaar-gegevens' },
      h('dt', { text: 'Nieuw boekjaar' }), h('dd', { text: String(v.jaar) }),
      h('dt', { text: 'Vorig boekjaar' }), h('dd', { text: String(v.vorig.jaar) })));
  } else {
    const jaarBlok = veld({ id: 'bj-jaar', label: 'Jaar', waarde: v.jaar, attrs: { inputmode: 'numeric', maxlength: '4', autocomplete: 'off', pattern: '[0-9]{4}' } });
    jaarInvoer = jaarBlok.querySelector('input');
    delen.push(jaarBlok);
  }
  // Twee beginsaldi (S3b criterium 7, O69): bank en kas, elk met een eigen label, hulp en afwijkingsregel; volgorde jaar · bank · kas · IBAN
  function saldoVeld({ id, rekening, eind, waarde, label, hulp }) {
    const blok = veld({ id, label, waarde, hulp,
      // een negatief saldo mag (rood staan): inputmode text, want het cijfertoetsenbord van iOS heeft geen minteken
      attrs: { inputmode: 'text', autocomplete: 'off', spellcheck: 'false' } });
    const invoer = blok.querySelector('input');
    // bij een afwijking van het eindsaldo van december een melding, geen blokkade (punt 2)
    if (volgend) {
      const afwijking = h('p', { class: 'hulp afwijking', id: `${id}-afwijking`, hidden: true, text: `Dit wijkt af van het eindsaldo ${rekening} van december ${v.vorig.jaar} (${toonBedrag(eind)}).` });
      blok.append(afwijking);
      invoer.addEventListener('input', () => {
        const c = naarCenten(invoer.value);
        const wijkt = c !== null && c !== eind;
        afwijking.hidden = !wijkt;
        const d = (invoer.getAttribute('aria-describedby') || '').split(' ').filter((x) => x && x !== afwijking.id);
        if (wijkt) d.push(afwijking.id);
        invoer.setAttribute('aria-describedby', d.join(' '));
      });
    }
    invoer.addEventListener('blur', () => { const c = naarCenten(invoer.value); if (c !== null) invoer.value = toonBedrag(c); });
    delen.push(blok);
    return invoer;
  }
  const eindBank = volgend ? v.vorig.eindsaldo_cent : null;
  const eindKas = volgend ? v.vorig.eindsaldo_kas_cent : null;
  const saldo = saldoVeld({
    id: 'bj-beginsaldo', rekening: 'bank', eind: eindBank,
    label: volgend ? `Beginsaldo bank op 1 januari ${v.jaar}` : 'Beginsaldo bank op 1 januari',
    waarde: volgend ? toonBedrag(eindBank) : '',
    hulp: volgend ? `Eindsaldo bank december ${v.vorig.jaar}: ${toonBedrag(eindBank)}.` : 'Het saldo van je zakelijke rekening aan het begin van het jaar.',
  });
  const kas = saldoVeld({
    id: 'bj-beginsaldo-kas', rekening: 'kas', eind: eindKas,
    label: volgend ? `Beginsaldo kas op 1 januari ${v.jaar}` : 'Beginsaldo kas op 1 januari',
    // eerste jaar: vooraf € 0,00
    waarde: toonBedrag(volgend ? eindKas : (v.beginsaldo_kas_cent || 0)),
    hulp: volgend ? `Eindsaldo kas december ${v.vorig.jaar}: ${toonBedrag(eindKas)}.` : 'Het contante geld in je kas aan het begin van het jaar. Geen kas? Laat € 0,00 staan.',
  });

  const ibanBlok = veld({ id: 'bj-iban', label: 'Rekeningnummer (IBAN)', waarde: toonIban(v.iban), hulp: IBAN_HULP,
    attrs: { autocapitalize: 'characters', spellcheck: 'false', autocomplete: 'off' } });
  const iban = ibanBlok.querySelector('input');
  iban.addEventListener('blur', () => { iban.value = toonIban(iban.value); });
  delen.push(ibanBlok);

  if (volgend) {
    delen.push(h('p', { class: 'boekjaar-zin', text: v.vorig.afgesloten ? `Boekjaar ${v.vorig.jaar} is al afgesloten.`
      : `Boekjaar ${v.vorig.jaar} wordt afgesloten. Je kunt het daarna nog bekijken en exporteren. Heropenen kan onder Overzicht.` }));
  }
  delen.push(h('div', { class: 'acties' }, knop));
  form.append(...delen);

  // de knop noemt het jaar (O29); bij een ongeldig jaar alleen "Begin boekjaar"
  const knopTekst = () => {
    const j = volgend ? String(v.jaar) : jaarInvoer.value.trim();
    knop.textContent = /^[0-9]{4}$/.test(j) ? `Begin boekjaar ${j}` : 'Begin boekjaar';
  };
  knopTekst();
  if (jaarInvoer) jaarInvoer.addEventListener('input', knopTekst);
  form.addEventListener('input', wisMelding);

  // ----- Fouten (O18): bij het veld, invoer blijft, focus naar de eerste fout -----
  const VELD = { jaar: jaarInvoer, beginsaldo: saldo, beginsaldo_kas: kas, iban };
  const vind = (k) => VELD[k] || null;
  function fouten(velden, melding) {
    const metVeld = Object.fromEntries(Object.entries(velden || {}).filter(([k]) => vind(k)));
    const eerste = toonFouten(form, metVeld, vind);
    const zonderVeld = Object.entries(velden || {}).filter(([k]) => !vind(k)).map(([, m]) => m);
    foutBoven.textContent = [melding, ...zonderVeld].filter(Boolean).join(' ');
    foutBoven.hidden = !foutBoven.textContent; // bij alleen een fout onder het jaarveld (409) geen leeg vak erboven
    (eerste || foutBoven).focus();
  }
  function algemeneFout(tekst) { toonFouten(form, {}, vind); foutBoven.textContent = tekst; foutBoven.hidden = false; foutBoven.focus(); }

  // ----- Bevestigen: het scherm is de bevestiging (geen extra dialoog) -----
  let bezig = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (bezig) return;
    bezig = true;
    knop.disabled = true;
    try {
      const body = { jaar: volgend ? v.jaar : jaarInvoer.value.trim(), beginsaldo: saldo.value, beginsaldo_kas: kas.value, iban: iban.value };
      const uit = await api('boekjaren', { methode: 'POST', body });
      if (!uit.ok) {
        if (uit.status === 422) fouten(uit.data.velden, uit.data.fout);
        else if (uit.status === 409 && uit.data.velden && uit.data.velden.jaar && jaarInvoer) fouten({ jaar: uit.data.velden.jaar }, '');
        else if (uit.status === 409) algemeneFout(uit.data.fout || NIET_GEMAAKT);
        else algemeneFout(NIET_GEMAAKT);
        return;
      }
      const nieuw = uit.data.boekjaar.jaar;
      const vorig = uit.data.vorig;
      const tekst = vorig && !vorig.was_al_afgesloten ? `Boekjaar ${nieuw} is begonnen. Boekjaar ${vorig.jaar} is afgesloten.` : `Boekjaar ${nieuw} is begonnen.`;
      naarNieuwBoekjaar(nieuw, tekst); // tab Boekingen op het nieuwe jaar, focus op de kop (O30)
    } finally { bezig = false; knop.disabled = false; }
  });

  const terug = h('a', { class: 'terug', href: terugJaar ? `#overzicht/${terugJaar}` : '#overzicht', text: '← Overzicht' });
  if (!scherm(versie, terug, kop, form)) return null;
  return kop;
}
