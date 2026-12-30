// LUX mini — beheer: klanten (brief 2026-12-30-beheer-klanten, K1; Ontwerprichting K1, K-O1–K-O10, K-O17).
// Schermen van de tab Klanten (eigen tab sinds besluit Carst 30 dec.; de adressen regelt facturen.js): #klanten (lijst), #klant/nieuw en #klant/<id>; de import uit Wix
// (#klanten/import, K2) staat in klanten-import.js en is vanaf de lijst te bereiken.
// facturen.js regelt de adressen en geeft zijn hulp mee (k): h, veld, toonFouten, bevestig, api, meld, scherm …,
// zodat er één manier is om velden, meldingen en bevestigingen te maken. Het klantformulier is dezelfde component als
// in het factuurscherm (klantformulier.js). Alle tekst van gebruikers gaat via textContent in beeld; voor rol lezen worden
// geen knoppen of velden gemaakt (K-O10).
import { klantVelden, klantUitVelden, heeftVerzendadres } from './klantformulier.js';

// Zelfde zinnen als de Worker (src/beheer/facturen-api.js, MELDING_KLANT)
const ZIN = {
  versie: 'Deze klant is intussen gewijzigd. Je wijzigingen zijn niet opgeslagen.',
  concept: 'Deze klant staat op een concept. Haal eerst het concept weg; daarna kun je de klant verwijderen.',
  definitief: 'Deze klant staat op een definitieve factuur en blijft daarom bewaard (bewaarplicht 7 jaar).',
  geenOpslag: 'De klanten zijn nog niet beschikbaar: de opslag is nog niet ingesteld.',
};

const terugNaarKlanten = (k) => k.h('a', { class: 'terug', href: '#klanten', text: '← Klanten' });

/** 503 en andere fouten: een nette zin in plaats van een leeg scherm (K-O5). */
function geenKlanten(k, versie, r, terug) {
  const kop = k.h('h2', { class: 'paneel-kop', tabindex: '-1', text: 'Klanten' });
  const tekst = r.status === 503 ? ZIN.geenOpslag
    : r.status === 404 ? 'Deze klant bestaat niet (meer).'
    : (r.data && r.data.fout) || 'De klanten konden niet worden geladen. Ververs de pagina.';
  k.scherm(versie, terug, kop, k.h('p', { class: 'melding', text: tekst }));
  return kop;
}

// ---------- Zoeken: hoofdletters en spaties tellen niet (K1 criterium 2) ----------
const zonderSpaties = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');
const cijfers = (s) => String(s || '').replace(/[^0-9]/g, '');
export function klantPast(klant, zoek) {
  const q = zonderSpaties(zoek);
  if (!q) return true;
  if (['naam', 'email', 'plaats', 'postcode', 'telefoon'].some((v) => zonderSpaties(klant[v]).includes(q))) return true;
  // een telefoonnummer vind je ook zonder streepjes of haakjes
  const qc = cijfers(zoek);
  return /^[0-9\s()+–-]+$/.test(zoek.trim()) && qc.length >= 2 && cijfers(klant.telefoon).includes(qc);
}
export const opNaam = (a, b) => String(a.naam || '').localeCompare(String(b.naam || ''), 'nl', { sensitivity: 'base' }) || a.id - b.id;
const contactVan = (klant) => klant.email || klant.telefoon || '';

// ---------- Lijst (#klanten; K1 criterium 2, K-O4, K-O5) ----------
let zoekTekst = '';

export async function toonKlanten(k, versie) {
  const { h } = k;
  const r = await k.api('klanten');
  if (!r.ok) return geenKlanten(k, versie, r, null);
  const klanten = (r.data.klanten || []).slice().sort(opNaam);
  const kop = h('h2', { class: 'paneel-kop', id: 'klanten-kop', tabindex: '-1', text: 'Klanten' });
  const balk = h('div', { class: 'balkje' }, kop, k.magSchrijven ? h('a', { class: 'knop knop-hoofd', href: '#klant/nieuw', text: '+ Nieuwe klant' }) : null);

  if (!klanten.length) {
    k.scherm(versie, balk,
      h('div', { class: 'leeg-lijst' }, h('p', { text: 'Nog geen klanten.' }),
        k.magSchrijven ? h('a', { class: 'knop', href: '#klant/nieuw', text: '+ Nieuwe klant' }) : null,
        k.magSchrijven ? h('a', { class: 'knop', href: '#klanten/import', text: 'Contacten importeren uit Wix' }) : null));
    return kop;
  }

  const zoek = h('input', { id: 'klant-zoek', type: 'search', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'klant-zoek-hulp' });
  zoek.value = zoekTekst;
  const aantal = h('p', { class: 'aantal-klanten', 'aria-live': 'polite' });
  const resultaat = h('div', { class: 'lijst-uitkomst' });

  function teken() {
    const zichtbaar = klanten.filter((x) => klantPast(x, zoekTekst));
    k.leeg(resultaat);
    const n = klanten.length;
    const woord = (x) => (x === 1 ? 'klant' : 'klanten');
    aantal.textContent = zoekTekst.trim() ? `${zichtbaar.length} van ${n} ${woord(n)}` : `${n} ${woord(n)}`;
    if (!zichtbaar.length) {
      resultaat.append(h('p', { class: 'leeg-lijst', text: `Geen klanten gevonden voor “${zoekTekst.trim()}”.` }));
      return;
    }
    const ul = h('ul', { class: 'lijst-kaarten klant-kaarten' });
    const tabel = h('table', { class: 'lijst-tabel klant-tabel' },
      h('caption', { class: 'sr-only', text: 'Klanten, op naam' }),
      h('thead', {}, h('tr', {}, ['Naam', 'Plaats', 'Contact'].map((t) => h('th', { scope: 'col', text: t })))));
    const tbody = h('tbody');
    for (const x of zichtbaar) {
      const meta = [x.plaats, contactVan(x)].filter(Boolean);
      ul.append(h('li', {}, h('a', { href: `#klant/${x.id}` },
        h('span', { class: 'l-klant', text: x.naam }),
        meta.length ? h('span', { class: 'l-meta', text: meta.join(' · ') }) : null)));
      const rij = h('tr', {},
        h('td', {}, h('a', { href: `#klant/${x.id}`, text: x.naam })),
        h('td', { text: x.plaats || '' }),
        h('td', { class: 'contact', text: contactVan(x) }));
      rij.addEventListener('click', (e) => { if (!e.target.closest('a')) location.hash = `#klant/${x.id}`; });
      tbody.append(rij);
    }
    tabel.append(tbody);
    resultaat.append(ul, tabel);
  }
  zoek.addEventListener('input', () => { zoekTekst = zoek.value; teken(); });
  teken();
  k.scherm(versie, balk,
    h('div', { class: 'zoek veld-blok klant-zoek' },
      h('label', { class: 'veld', for: 'klant-zoek', text: 'Zoek een klant' }),
      h('p', { class: 'hulp', id: 'klant-zoek-hulp', text: 'Op naam, e-mail, plaats, postcode of telefoon.' }), zoek),
    aantal, resultaat,
    // K2 (K-O11): de import onderaan de lijst, alleen voor rol schrijven
    k.magSchrijven ? h('p', { class: 'onderlink' }, h('a', { class: 'terug', href: '#klanten/import', text: 'Contacten importeren uit Wix' })) : null);
  return kop;
}

// ---------- Klantscherm (#klant/<id>, #klant/nieuw; K1 criterium 3–8, K-O6–K-O10) ----------
function adresRegels(x, voor = '') {
  return [x[voor + 'straat'], [x[voor + 'postcode'], x[voor + 'plaats']].filter(Boolean).join('  '), x[voor + 'land'] && x[voor + 'land'] !== 'Nederland' ? x[voor + 'land'] : ''].filter(Boolean);
}

/** De facturen van de klant (K1 criterium 5, K-O8): zoals de factuurlijst, met de naam uit de vaste kopie als die anders is. */
function facturenBlok(k, klant, facturen) {
  const { h } = k;
  const sectie = h('section', { class: 'apart klant-facturen', 'aria-labelledby': 'kf-kop' }, h('h3', { class: 'groep-kop', id: 'kf-kop', text: 'Facturen' }));
  if (!facturen.length) { sectie.append(h('p', { text: 'Nog geen facturen voor deze klant.' })); return sectie; }
  const anderNaam = (f) => (f.status === 'definitief' && f.klant_naam && f.klant_naam !== klant.naam ? f.klant_naam : '');
  const ul = h('ul', { class: 'lijst-kaarten' });
  const tabel = h('table', { class: 'lijst-tabel' },
    h('caption', { class: 'sr-only', text: 'Facturen van deze klant, nieuwste eerst' }),
    h('thead', {}, h('tr', {}, ['Nummer', 'Datum', 'Status'].map((t) => h('th', { scope: 'col', text: t })), h('th', { scope: 'col', class: 'n', text: 'Totaal' }))));
  const tbody = h('tbody');
  for (const f of facturen) {
    const nummer = f.nummer || 'Concept';
    const naam = anderNaam(f);
    ul.append(h('li', {}, h('a', { href: `#factuur/${f.id}` },
      h('span', { class: 'l-klant', text: nummer }),
      h('span', { class: 'l-bedrag', text: k.toonBedrag(f.totaal) }),
      h('span', { class: 'l-meta' }, k.statusLabel(f.weergave), h('span', { text: k.toonDatum(f.uitgiftedatum) || '' })),
      naam ? h('span', { class: 'l-meta kopie-naam', text: `Op de factuur: ${naam}` }) : null)));
    const rij = h('tr', {},
      h('td', {}, h('a', { href: `#factuur/${f.id}`, text: nummer }), naam ? h('span', { class: 'kopie-naam', text: `Op de factuur: ${naam}` }) : null),
      h('td', { text: k.toonDatum(f.uitgiftedatum) || '' }),
      h('td', {}, k.statusLabel(f.weergave)),
      h('td', { class: 'n', text: k.toonBedrag(f.totaal) }));
    rij.addEventListener('click', (e) => { if (!e.target.closest('a')) location.hash = `#factuur/${f.id}`; });
    tbody.append(rij);
  }
  tabel.append(tbody);
  sectie.append(ul, tabel);
  return sectie;
}

/** Alleen lezen: dl.gegevens (K-O10). */
function gegevensBlok(k, klant) {
  const { h } = k;
  const rij = (dt, waarden) => [h('dt', { text: dt }), h('dd', {}, ...(waarden.length ? waarden : ['–']).flatMap((t, n) => (n ? [h('br'), t] : [t])))];
  return h('section', { class: 'groep klant-gegevens', 'aria-labelledby': 'kg-kop' }, h('h3', { class: 'groep-kop', id: 'kg-kop', text: 'Gegevens' }),
    h('dl', { class: 'gegevens' },
      rij('Naam', [klant.naam]),
      rij('Adres', adresRegels(klant)),
      heeftVerzendadres(klant) ? rij('Verzendadres', adresRegels(klant, 'verzend_')) : null,
      rij('E-mail', klant.email ? [klant.email] : []),
      rij('Telefoon', klant.telefoon ? [klant.telefoon] : [])));
}

/** Verwijderen (K1 criterium 6, K-O9): alleen zonder facturen een knop; anders een zin, geen (uitgeschakelde) knop. */
function verwijderBlok(k, klant, mag) {
  const { h } = k;
  const sectie = h('section', { class: 'apart klant-verwijderen', 'aria-labelledby': 'kv-kop' }, h('h3', { class: 'groep-kop', id: 'kv-kop', text: 'Verwijderen' }));
  if (mag === 'concept' || mag === 'definitief') { sectie.append(h('p', { class: 'verwijder-uitleg', text: ZIN[mag] })); return sectie; }
  const knop = h('button', { class: 'knop', type: 'button', text: 'Klant verwijderen' });
  const melding = h('p', { class: 'melding', role: 'alert', tabindex: '-1', hidden: true });
  knop.addEventListener('click', async () => {
    const ja = await k.bevestig({ kop: 'Klant verwijderen?', regels: [['Naam', klant.naam]], zin: 'Dit kun je niet ongedaan maken.', ja: 'Verwijderen' });
    if (!ja) return;
    const r = await k.api('klanten/' + klant.id, { methode: 'DELETE' });
    if (!r.ok) {
      // intussen op een factuur gezet: de zin van de Worker, zonder knop
      if (r.status === 409) { knop.remove(); melding.classList.remove('melding'); melding.classList.add('verwijder-uitleg'); }
      melding.textContent = (r.data && r.data.fout) || 'De klant kon niet worden verwijderd. Probeer het opnieuw.';
      melding.hidden = false;
      melding.focus();
      return;
    }
    k.meld(`${klant.naam} is verwijderd.`, true);
    location.hash = '#klanten';
  });
  sectie.append(h('div', { class: 'acties' }, knop), melding);
  return sectie;
}

export async function toonKlant(k, versie, id) {
  const { h } = k;
  let klant = null;
  let facturen = [];
  let mag = 'mag';
  if (id) {
    const r = await k.api('klanten/' + id);
    if (!r.ok) return geenKlanten(k, versie, r, terugNaarKlanten(k));
    klant = r.data.klant;
    facturen = r.data.facturen || [];
    mag = r.data.verwijderen || 'mag';
  } else {
    // nieuwe klant: kijk of de opslag er is, zodat er bij 503 een zin staat in plaats van een leeg formulier
    const r = await k.api('klanten');
    if (!r.ok) return geenKlanten(k, versie, r, terugNaarKlanten(k));
  }
  const kop = h('h2', { class: 'paneel-kop', tabindex: '-1', text: klant ? klant.naam : 'Nieuwe klant' });

  if (!k.magSchrijven) {
    k.scherm(versie, terugNaarKlanten(k), kop, gegevensBlok(k, klant), facturenBlok(k, klant, facturen));
    return kop;
  }

  // ----- rol schrijven: direct het gedeelde klantformulier -----
  const st = { id: klant ? klant.id : null, versie: klant ? klant.versie : null };
  const form = h('form', { class: 'factuur-form klant-form', novalidate: true });
  const foutBoven = h('div', { class: 'melding', role: 'alert', tabindex: '-1', hidden: true });
  const fs = h('fieldset', { class: 'groep-klant' }, h('legend', { text: 'Gegevens' }), klantVelden({ h, veld: k.veld, klant: klant || {} }));
  const opslaan = h('button', { class: 'knop knop-hoofd', type: 'submit', text: klant ? 'Opslaan' : 'Klant opslaan' });
  const annuleer = h('button', { class: 'knop-tekst', type: 'button', text: 'Annuleren' });
  annuleer.addEventListener('click', () => { location.hash = '#klanten'; });
  form.append(foutBoven, fs, h('div', { class: 'acties' }, opslaan, annuleer));

  const vind = (sleutel) => form.querySelector('#k-' + sleutel);
  function toonFout(tekst, velden = {}, opnieuwLaden = false) {
    const eerste = k.toonFouten(form, velden, vind);
    k.leeg(foutBoven);
    foutBoven.append(h('p', { text: tekst }));
    if (opnieuwLaden) {
      const laad = h('button', { class: 'knop', type: 'button', text: 'Nieuwste gegevens laden' });
      laad.addEventListener('click', () => k.opnieuw());
      foutBoven.append(h('div', { class: 'acties' }, laad));
    }
    foutBoven.hidden = false;
    (opnieuwLaden || !eerste ? foutBoven : eerste).focus();
  }

  let bezig = false;
  let factuurSectie = null;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (bezig) return;
    bezig = true;
    opslaan.disabled = true;
    try {
      const body = klantUitVelden(form, st.id ? { versie: st.versie } : {});
      const r = st.id ? await k.api('klanten/' + st.id, { methode: 'PUT', body }) : await k.api('klanten', { methode: 'POST', body });
      if (!r.ok) {
        // 409: de invoer blijft staan; "Nieuwste gegevens laden" haalt de klant opnieuw op (K-O7)
        if (r.status === 409) toonFout(r.data.fout || ZIN.versie, {}, true);
        else toonFout(r.data.fout || 'Niet opgeslagen. Probeer het opnieuw.', r.data.velden || {});
        return;
      }
      k.toonFouten(form, {}, vind);
      foutBoven.hidden = true;
      if (!st.id) {
        k.meld('Klant opgeslagen.', true);
        location.hash = '#klant/' + r.data.klant.id;
        return;
      }
      st.versie = r.data.klant.versie;
      kop.textContent = r.data.klant.naam;
      k.meld('Klant opgeslagen.');
      // de facturen opnieuw tonen: een definitieve factuur met een andere naam in zijn vaste kopie krijgt die naam erbij
      const g = await k.api('klanten/' + st.id);
      if (g.ok && factuurSectie && factuurSectie.isConnected) {
        const nieuw = facturenBlok(k, g.data.klant, g.data.facturen || []);
        factuurSectie.replaceWith(nieuw);
        factuurSectie = nieuw;
      }
    } finally { bezig = false; opslaan.disabled = false; }
  });

  const delen = [terugNaarKlanten(k), kop, form];
  if (klant) { factuurSectie = facturenBlok(k, klant, facturen); delen.push(factuurSectie, verwijderBlok(k, klant, mag)); }
  if (!k.scherm(versie, ...delen)) return null;
  return kop;
}
