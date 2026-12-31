// LUX mini — beheer: tab Exporteren (brief 2026-11-07-beheer-administratie, S6, #49; Ontwerprichting S6 punt 1–3 met de
// herziene hulpregel, O13, O15, O16, O21–O23, O50–O52). Schermen achter # in de tab Exporteren: #exporteren en
// #exporteren/<jaar>. Beide rollen krijgen hetzelfde scherm, ook bij een afgesloten boekjaar: exporteren verandert niets.
// De Worker levert de boekingen als JSON (GET /api/beheer/export); de browser maakt het Excel-bestand zelf
// (export-xlsx.js, zelfde rekenmodules als de Worker) en biedt het als download aan. Er wordt niets bewaard of gelogd.
// Alle tekst via textContent. Het gekozen boekjaar is gedeeld met Boekingen en Overzicht (O23).
import { h, leeg, api, kiesBoekjaar, standaardJaar } from './boekingen.js';
import { kwartaalStand, maandNaam, toonBedrag } from './reken.js';
import { maakXlsx, bestandsnaam } from './export-xlsx.js';
import { maandVan, teltMee, rekeningSaldi } from './saldi-basis.js';

const app = document.getElementById('export-app');
const statusRegel = document.getElementById('export-status');

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const MELDING = {
  mislukt: 'Het bestand kon niet worden gemaakt. Probeer het opnieuw.',
  geenOpslag: 'Exporteren is nog niet beschikbaar: de opslag is nog niet ingesteld.',
  laden: 'De gegevens voor de export konden niet worden geladen. Ververs de pagina.',
};
const HULP = 'Download de administratie als Excel voor de accountant, met dezelfde tabbladen als je Excel: een tabblad per maand, OB Aangifte en Q1–Q4 Belastingdienst. De Q-tabbladen zijn eenvoudiger: alleen de bedragen, zonder het formulier en de afbeeldingen.';
// S3b (brief 2026-12-30-beheer-bank-kas, criterium 9, O71): het bestand heeft alleen het banksaldo, zoals de Excel; bij een periode
// met kasboekingen staat hier het eindsaldo kas van die periode (met saldi-basis.js, dezelfde rekenwijze als Overzicht)
// het bedrag staat in een span.nowrap, zodat het nooit afbreekt (ontwerpgate S3b ronde 1)
const HULP_KAS = (cent) => ['Kassaldo aan het eind van deze periode: ', h('span', { class: 'nowrap', text: toonBedrag(cent) }), '. Dat staat niet in het bestand, want je Excel heeft geen kassaldo.'];
const RANG = ['1e', '2e', '3e', '4e'];
const optieTekst = (j) => (j.afgesloten ? `${j.jaar} (afgesloten)` : String(j.jaar));
const meervoud = (n, een, meer) => `${n} ${n === 1 ? een : meer}`;

// Statusmelding van Exporteren (role="status", zichtbaar); alleenVoorlezen: geen vak in beeld (bijv. "Boekjaar 2026").
let meldTimer = 0;
function meld(tekst, alleenVoorlezen = false) {
  if (!statusRegel) return;
  statusRegel.classList.toggle('sr-only', alleenVoorlezen);
  statusRegel.textContent = '';
  clearTimeout(meldTimer);
  meldTimer = setTimeout(() => { statusRegel.textContent = tekst; }, 30);
}
function wisMelding() { clearTimeout(meldTimer); if (statusRegel && statusRegel.textContent) statusRegel.textContent = ''; }

// ---------- Start en adressen ----------
let eersteKeer = true;
let schermVersie = 0;
let tabGeklikt = 0;
document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[role="tab"]')) tabGeklikt = Date.now(); }, true);

function start() {
  window.addEventListener('hashchange', route);
  route();
}

function adres() {
  const naam = (location.hash || '').slice(1);
  if (naam === 'exporteren') return { jaar: null };
  const m = /^exporteren\/([0-9]{4})$/.exec(naam);
  if (m) return { jaar: Number(m[1]) };
  if (/^exporteren(\/|$)/.test(naam)) return { jaar: null };
  return null; // een andere tab
}

async function route() {
  const a = adres();
  if (!a) { schermVersie++; eersteKeer = false; return; } // naar een andere tab: een scherm dat nog laadt, tekent niets meer
  const versie = ++schermVersie;
  wisMelding();
  const vanTab = (document.activeElement && document.activeElement.getAttribute('role') === 'tab') || Date.now() - tabGeklikt < 1000;
  tabGeklikt = 0;
  const focus = !eersteKeer && !vanTab;
  eersteKeer = false;
  const kop = await toonExport(versie, a.jaar);
  if (versie !== schermVersie) return;
  if (focus && kop) kop.focus({ preventScroll: true });
}

function scherm(versie, ...inhoud) {
  if (versie !== schermVersie) return false;
  leeg(app);
  app.append(...inhoud.flat(Infinity).filter((x) => x != null && x !== false));
  const kop = app.querySelector(':scope > .balkje') || app.querySelector(':scope > .paneel-kop');
  if (statusRegel && kop) kop.after(statusRegel);
  return true;
}

// ---------- Het scherm (punt 1–3) ----------
async function toonExport(versie, gevraagdJaar) {
  const kop = h('h2', { class: 'paneel-kop', id: 'export-kop', tabindex: '-1', text: 'Export' });
  const jr = await api('boekjaren');
  if (!jr.ok) {
    scherm(versie, kop, h('p', { class: 'melding', text: jr.status === 503 ? MELDING.geenOpslag : MELDING.laden }));
    return kop;
  }
  const jaren = jr.data.boekjaren || [];
  if (!jaren.length) {
    kiesBoekjaar(null);
    scherm(versie, h('div', { class: 'balkje' }, kop), h('div', { class: 'leeg-lijst' }, h('p', { text: 'Er is nog geen boekjaar. Zodra er een is, kun je hier de administratie als Excel downloaden.' })));
    return kop;
  }
  let jaar = gevraagdJaar && jaren.some((j) => j.jaar === gevraagdJaar) ? gevraagdJaar : standaardJaar(jaren);
  if (versie !== schermVersie) return null;
  kiesBoekjaar(jaar);
  if (location.hash !== `#exporteren/${jaar}` && adres() && history.replaceState) history.replaceState(null, '', `#exporteren/${jaar}`);

  // Jaarkeuze (O23): één <select>, wordt bij een ander jaar niet opnieuw gemaakt (focus blijft)
  const keuze = h('select', { id: 'ex-jaar' }, jaren.map((j) => h('option', { value: String(j.jaar), text: optieTekst(j) })));
  keuze.value = String(jaar);
  const balk = h('div', { class: 'balkje' }, kop, h('div', { class: 'jaarkeuze' }, h('label', { class: 'veld', for: 'ex-jaar', text: 'Boekjaar' }), keuze));
  const regel = h('p', { class: 'meekijken afgesloten-regel', hidden: true });
  const hulp = h('p', { class: 'hulp export-hulp', text: HULP });
  const kasHulp = h('p', { class: 'hulp export-hulp export-kas', hidden: true });

  // Periode (punt 2; O51): keuzerondjes onder elkaar, 48 px per keuze; "Heel <jaar>" standaard
  const periode = h('fieldset', { class: 'keuze groot onder-elkaar export-periode', id: 'ex-periode' }, h('legend', { class: 'veld', text: 'Periode' }));
  const rondjes = h('div', { class: 'segmenten' });
  periode.append(rondjes);
  const bestand = h('dd', { id: 'ex-bestand' });
  const aantal = h('dd', { id: 'ex-aantal' });
  const samenvatting = h('dl', { class: 'gegevens export-gegevens' }, h('dt', { text: 'Bestand' }), bestand, h('dt', { text: 'Boekingen' }), aantal);
  const leegHulp = h('p', { class: 'hulp export-leeg', hidden: true });
  const knop = h('button', { class: 'knop knop-hoofd', type: 'submit', id: 'ex-download', text: 'Download Excel' });
  const fout = h('p', { class: 'melding export-fout', role: 'alert', hidden: true });
  const form = h('form', { class: 'factuur-form export-form', novalidate: true }, periode, samenvatting, leegHulp, h('div', { class: 'acties' }, knop), fout);

  let gekozen = 0; // 0 = heel jaar, 1–4 = kwartaal
  let gegevens = null; // { jaar, afgesloten, iban, beginsaldo_cent, beginsaldo_kas_cent, boekingen } van het gekozen jaar

  const vanJaar = (j) => jaren.find((x) => x.jaar === j);
  const inPeriode = (b, k) => teltMee(b) && (!k || Math.ceil(maandVan(b) / 3) === k);

  function tekenPeriode() {
    const boekingen = gegevens ? gegevens.boekingen : [];
    const laatste = boekingen.reduce((l, b) => Math.max(l, maandVan(b)), 0);
    const keuzes = [[0, `Heel ${jaar} (januari–december)`]];
    for (let k = 1; k <= 4; k++) {
      const stand = kwartaalStand(jaar, k, laatste);
      if (stand === 'nog-niet') continue; // nog niet begonnen kwartalen staan er niet (O40, O51)
      keuzes.push([k, `${RANG[k - 1]} kwartaal (${maandNaam(3 * k - 2)}–${maandNaam(3 * k)})${stand === 'lopend' ? ' (loopt nog)' : ''}`]);
    }
    if (!keuzes.some(([k]) => k === gekozen)) gekozen = 0; // dit kwartaal bestaat in dit jaar (nog) niet: terug naar heel jaar
    const hadFocus = rondjes.contains(document.activeElement);
    leeg(rondjes);
    for (const [k, tekst] of keuzes) {
      const id = `ex-periode-${k ? `q${k}` : 'jaar'}`;
      const radio = h('input', { type: 'radio', id, name: 'ex-periode', value: String(k), class: 'seg-radio' });
      radio.checked = k === gekozen;
      radio.addEventListener('change', () => { gekozen = k; samenvatten(); fout.hidden = true; });
      rondjes.append(h('span', { class: 'seg' }, radio, h('label', { for: id, text: tekst })));
    }
    if (hadFocus) { const r = rondjes.querySelector('input:checked'); if (r) r.focus(); }
  }

  function samenvatten() {
    const boekingen = gegevens ? gegevens.boekingen : [];
    const n = boekingen.filter((b) => inPeriode(b, gekozen)).length;
    bestand.textContent = bestandsnaam(jaar, gekozen);
    aantal.textContent = String(n);
    // jaar zonder boekingen: exporteren mag, met de hulpregel (punt 3)
    leegHulp.hidden = boekingen.length > 0;
    leegHulp.textContent = `Er zijn nog geen boekingen in ${jaar}. Het bestand heeft dan lege maandtabbladen.`;
    const metKas = boekingen.some((b) => inPeriode(b, gekozen) && b.rekening === 'kas');
    kasHulp.hidden = !metKas;
    // het eindsaldo kas van de laatste maand van de periode (december of de laatste maand van het kwartaal)
    leeg(kasHulp);
    if (metKas) kasHulp.append(...HULP_KAS(rekeningSaldi(gegevens.beginsaldo_kas_cent, boekingen, 'kas')[(gekozen ? 3 * gekozen : 12) - 1].eind_cent));
  }

  function bijwerken() {
    const bj = vanJaar(jaar);
    regel.textContent = bj.afgesloten ? `Boekjaar ${jaar} is afgesloten. Je kunt het bekijken en exporteren.` : '';
    regel.hidden = !bj.afgesloten;
  }

  let laadVersie = 0;
  async function laad(j) {
    const v = ++laadVersie;
    const r = await api('export?jaar=' + j);
    if (v !== laadVersie) return false;
    gegevens = r.ok ? r.data : null;
    if (!r.ok) {
      fout.textContent = r.status === 503 ? MELDING.geenOpslag : MELDING.laden;
      fout.hidden = false;
    } else fout.hidden = true;
    tekenPeriode();
    samenvatten();
    return true;
  }

  keuze.addEventListener('change', async () => {
    jaar = Number(keuze.value);
    const j = jaar;
    kiesBoekjaar(j);
    if (adres() && history.replaceState) history.replaceState(null, '', `#exporteren/${j}`);
    bijwerken();
    if (await laad(j)) meld(`Boekjaar ${j}`, true);
  });

  // Download (punt 3; O52): de knop blijft focus houden; tijdens het maken uit met "Bezig met maken…"
  let bezig = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (bezig) return;
    bezig = true;
    fout.hidden = true;
    wisMelding();
    knop.textContent = 'Bezig met maken…';
    knop.setAttribute('aria-disabled', 'true');
    const j = jaar;
    const k = gekozen;
    try {
      // altijd de stand van nu ophalen, zodat het bestand gelijk is aan wat de app op dit moment toont
      const r = await api('export?jaar=' + j);
      if (!r.ok) {
        fout.textContent = r.status === 503 ? MELDING.geenOpslag : MELDING.mislukt;
        fout.hidden = false;
        return;
      }
      if (j === jaar) { gegevens = r.data; samenvatten(); }
      const { bytes, naam } = await maakXlsx(r.data, { kwartaal: k });
      downloaden(bytes, naam);
      meld(`Excel gedownload: ${naam}.`);
    } catch {
      fout.textContent = MELDING.mislukt;
      fout.hidden = false;
    } finally {
      bezig = false;
      knop.textContent = 'Download Excel';
      knop.removeAttribute('aria-disabled');
    }
  });

  bijwerken();
  await laad(jaar);
  if (!scherm(versie, balk, regel, hulp, kasHulp, form)) return null;
  return kop;
}

function downloaden(bytes, naam) {
  const url = URL.createObjectURL(new Blob([bytes], { type: XLSX_TYPE }));
  const a = h('a', { href: url, download: naam, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

if (app) start(); // als laatste: alle variabelen hierboven bestaan dan al
