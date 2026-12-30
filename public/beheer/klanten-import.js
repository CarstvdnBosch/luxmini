// LUX mini — beheer: contacten importeren uit Wix (brief 2026-12-30-beheer-klanten, K2; Ontwerprichting K2 punt 1–7, K-O11–K-O17).
// Subscherm #klanten/import van de tab Facturen, alleen voor rol schrijven (facturen.js stuurt lezen naar #klanten).
// Patroon S5 (import.js): stap 1 kies het bestand, dan de voorvertoning (of "geen Wix-bestand") en opslaan. De browser leest
// het bestand zelf met File.text() (klanten-import-lezen.js); het bestand verlaat de browser niet en wordt nergens bewaard.
// Bij "Opslaan" gaan alleen de gekozen, opgeschoonde klanten als JSON naar de Worker. Alle tekst via textContent.
import { leesContacten, telling, MAX_CSV, MELDING_CSV } from './klanten-import-lezen.js';

const meervoud = (n, een, meer) => `${n} ${n === 1 ? een : meer}`;
const VELDEN = ['naam', 'email', 'telefoon', 'straat', 'postcode', 'plaats', 'land', 'verzend_straat', 'verzend_postcode', 'verzend_plaats', 'verzend_land'];
const VELDLABEL = { naam: 'Naam', email: 'E-mail', telefoon: 'Telefoon', straat: 'Straat', postcode: 'Postcode', plaats: 'Plaats', land: 'Land',
  verzend_straat: 'Verzendadres, straat', verzend_postcode: 'Verzendadres, postcode', verzend_plaats: 'Verzendadres, plaats', verzend_land: 'Verzendadres, land' };
const MISLUKT = 'Het importeren is niet gelukt. Er is niets opgeslagen; probeer het opnieuw.';

function adresTekst(k, voor = '') {
  const plaats = [k[voor + 'postcode'], k[voor + 'plaats']].filter(Boolean).join(' ');
  const land = k[voor + 'land'] && k[voor + 'land'] !== 'Nederland' ? k[voor + 'land'] : '';
  return [k[voor + 'straat'], plaats, land].filter(Boolean).join(', ');
}

/**
 * Tekent het importscherm. k = de hulp van facturen.js (h, veld, toonFouten, api, meld, scherm, …).
 * Geeft de kop (h2) van stap 1.
 */
export function toonKlantenImport(k, versie) {
  const { h } = k;
  const terugKlanten = () => h('a', { class: 'terug', href: '#klanten', text: '← Klanten' });
  const toon = (...inhoud) => k.scherm(versie, ...inhoud) && versie === k.huidig();
  const focusKop = (kop) => { kop.focus({ preventScroll: true }); kop.scrollIntoView({ block: 'nearest' }); };

  // ---------- Stap 1: bestand kiezen (punt 1; K-O11) ----------
  function stap1(focus) {
    const kop = h('h2', { class: 'paneel-kop klant-import-kop', tabindex: '-1', text: 'Contacten importeren uit Wix' });
    const letop = h('p', { class: 'meekijken import-letop klant-import-letop' }, h('strong', { text: 'Let op:' }),
      ' bekijk de eerste keer alleen de voorvertoning en sla nog niets op. Klopt er iets niet? Geef Carst dan door wat het scherm laat zien, zonder namen of adressen.');
    const invoer = h('input', { id: 'ki-bestand', name: 'bestand', type: 'file', accept: '.csv,text/csv', 'aria-describedby': 'ki-bestand-hulp' });
    const knop = h('button', { class: 'knop knop-hoofd', type: 'submit', text: 'Bekijk de voorvertoning' });
    const form = h('form', { class: 'factuur-form import-form klant-import-form', novalidate: true },
      h('div', { class: 'veld-blok' },
        h('label', { class: 'veld', for: 'ki-bestand', text: 'Wix-export (.csv)' }),
        h('p', { class: 'hulp', id: 'ki-bestand-hulp', text: 'De contactenexport van Wix, hooguit 1 MB. Het bestand blijft op je apparaat en wordt niet bewaard.' }),
        invoer),
      h('div', { class: 'acties' }, knop));
    const fout = (tekst) => { k.toonFouten(form, { bestand: tekst }, () => invoer); invoer.focus(); };
    invoer.addEventListener('change', () => k.toonFouten(form, {}, () => invoer));

    let bezig = false;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (bezig) return;
      const bestand = invoer.files && invoer.files[0];
      if (!bestand) return fout(MELDING_CSV.geen);
      if (!/\.csv$/i.test(bestand.name)) return fout(MELDING_CSV.geenCsv);
      if (bestand.size > MAX_CSV) return fout(MELDING_CSV.teGroot);
      bezig = true;
      knop.disabled = true;
      knop.textContent = 'Bezig met lezen…';
      try {
        let tekst;
        try { tekst = await bestand.text(); } catch { return fout(MELDING_CSV.mislukt); }
        // de verwijzing naar het bestand is weg zodra het gelezen is (criterium 2)
        invoer.value = '';
        // wat er al is: bestaande klanten (dubbel) en de eigen adressen (standaard uit, V5)
        const [kr, er] = await Promise.all([k.api('klanten'), k.api('klanten/eigen-adressen')]);
        if (!kr.ok || !er.ok) { tekst = null; return fout(kr.status === 503 || er.status === 503 ? 'De klanten zijn nog niet beschikbaar: de opslag is nog niet ingesteld.' : MELDING_CSV.mislukt); }
        let uit;
        try { uit = leesContacten(tekst, { bestaand: (kr.data.klanten || []).map((x) => x.email), eigen: er.data.adressen || [] }); } catch { return fout(MELDING_CSV.mislukt); } finally { tekst = null; }
        if (uit.soort === 'geen-wix') return geenWix(uit.ontbreekt);
        if (uit.soort === 'leeg') return fout(MELDING_CSV.leeg);
        if (uit.soort === 'te-veel') return fout(MELDING_CSV.teVeel);
        voorvertoning(uit.contacten);
      } finally {
        bezig = false;
        knop.disabled = false;
        knop.textContent = 'Bekijk de voorvertoning';
      }
    });

    if (!toon(terugKlanten(), kop, letop, form)) return null;
    if (focus) focusKop(kop);
    return kop;
  }

  // ---------- Geen Wix-bestand (punt 2; K-O15): niets getoond of opgeslagen ----------
  function geenWix(ontbreekt) {
    const kop = h('h2', { class: 'paneel-kop', tabindex: '-1', text: 'Dit lijkt geen contactenexport van Wix' });
    const opnieuw = h('button', { class: 'knop', type: 'button', text: 'Kies een ander bestand' });
    opnieuw.addEventListener('click', () => stap1(true));
    if (!toon(terugKlanten(), kop,
      h('div', { class: 'melding import-indeling' },
        h('p', { text: 'Er is niets opgeslagen. Deze kolommen ontbreken:' }),
        h('ul', {}, ontbreekt.map((t) => h('li', { text: t })))),
      h('p', { class: 'import-carst', text: 'Kies de export van je contacten in Wix (Contacten → Exporteren, als CSV).' }),
      h('div', { class: 'acties' }, opnieuw))) return;
    focusKop(kop);
  }

  // ---------- Voorvertoning (punt 3–6; K-O12–K-O15) ----------
  function voorvertoning(contacten) {
    const t0 = telling(contacten);
    const kop = h('h2', { class: 'paneel-kop', tabindex: '-1', text: `Voorvertoning: ${meervoud(t0.totaal, 'contact', 'contacten')}` });
    const ander = h('a', { class: 'terug', href: '#klanten/import', text: '← Kies een ander bestand' });
    ander.addEventListener('click', (e) => { e.preventDefault(); stap1(true); });

    const samen = [`${t0.gekozen} gekozen.`];
    if (t0.uit) samen.push(`${t0.uit} ${t0.uit === 1 ? 'staat' : 'staan'} uit; je kunt ${t0.uit === 1 ? 'het' : 'ze'} zelf aanzetten.`);
    if (t0.niet) samen.push(`${t0.niet} kun je niet kiezen.`);
    const samenvatting = h('p', { class: 'klant-import-samen', text: samen.join(' ') });
    const foutBoven = h('div', { class: 'melding klant-import-fouten', role: 'alert', tabindex: '-1', hidden: true });

    // per contact een kaart, in de volgorde van het bestand (K-O12)
    const vakjes = new Map(); // nr → checkbox
    const kaarten = new Map(); // nr → li
    const lijst = h('ol', { class: 'klant-import-lijst', 'aria-label': 'Contacten uit het bestand' }, contacten.map((c) => {
      const x = c.klant;
      const id = `ki-${c.nr}`;
      const redenId = `${id}-reden`;
      const meldId = `${id}-meldingen`;
      const regels = [
        x.email ? h('li', {}, h('span', { class: 'sr-only', text: 'E-mail: ' }), x.email) : null,
        x.telefoon ? h('li', {}, h('span', { class: 'sr-only', text: 'Telefoon: ' }), x.telefoon) : null,
        adresTekst(x) ? h('li', {}, h('span', { class: 'sr-only', text: 'Factuuradres: ' }), adresTekst(x)) : h('li', { text: 'Geen adres' }),
        x.verzend_straat ? h('li', { text: `Verzendadres: ${adresTekst(x, 'verzend_')}` }) : null,
        c.bron ? h('li', { text: `Bron: ${c.bron}` }) : null,
      ];
      const naam = x.naam || 'Zonder naam';
      let kopRegel;
      let reden = null;
      if (c.kiesbaar) {
        const vak = h('input', { type: 'checkbox', id, name: id, 'aria-describedby': [c.reden ? redenId : '', c.meldingen.length ? meldId : ''].filter(Boolean).join(' ') || null });
        vak.checked = c.gekozen;
        vakjes.set(c.nr, vak);
        kopRegel = h('div', { class: 'vinkje' }, vak, h('label', { for: id, text: naam }));
        if (c.reden) reden = h('p', { class: 'klant-import-reden' }, h('span', { class: 'status concept', id: redenId, text: `Staat uit: ${c.reden}` }));
      } else {
        kopRegel = h('p', { class: 'klant-import-naam' }, h('span', { class: 'klant-import-streep', 'aria-hidden': 'true', text: '–' }), h('strong', { text: naam }));
        reden = h('p', { class: 'klant-import-niet', id: redenId, text: `Niet te kiezen: ${c.reden}` });
      }
      const li = h('li', { class: 'kaart klant-import-kaart' + (c.kiesbaar ? '' : ' niet-kiesbaar'), id: `${id}-kaart`, tabindex: '-1' },
        kopRegel, reden,
        h('ul', { class: 'klant-import-regels' }, regels),
        c.meldingen.length ? h('ul', { class: 'import-meldingen', id: meldId, 'aria-label': 'Meldingen' }, c.meldingen.map((m) => h('li', { text: m }))) : null);
      kaarten.set(c.nr, li);
      return li;
    }));

    const st = () => {
      const kiesbaar = contacten.filter((c) => c.kiesbaar);
      return { gekozen: kiesbaar.filter((c) => vakjes.get(c.nr).checked), kiesbaar: kiesbaar.length };
    };
    // één telling in de vaste balk; de schermlezer hoort hem één keer per wijziging (K-O14)
    const tel = h('p', { class: 'klant-import-tel', 'aria-live': 'polite' });
    const balkFout = h('p', { class: 'fout klant-import-balkfout', role: 'alert', hidden: true });
    const werkTelBij = () => {
      const s = st();
      tel.textContent = `${s.gekozen.length} van ${s.kiesbaar} kiesbare gekozen`;
      if (s.gekozen.length) balkFout.hidden = true;
    };
    for (const vak of vakjes.values()) vak.addEventListener('change', werkTelBij);

    const delen = [ander, kop, samenvatting, foutBoven];
    if (!vakjes.size) {
      // niets te kiezen: geen balk (punt 3)
      delen.push(lijst, h('p', { class: 'klant-import-niets', text: 'Alle contacten staan al in je klanten of kun je niet kiezen. Er is niets te importeren.' }),
        h('p', { class: 'import-onderaan' }, terugKlanten()));
      if (!toon(...delen)) return;
      focusKop(kop);
      return;
    }

    const alles = h('button', { class: 'knop-tekst', type: 'button', text: 'Alles kiezen' });
    const niets = h('button', { class: 'knop-tekst', type: 'button', text: 'Niets kiezen' });
    alles.addEventListener('click', () => { for (const v of vakjes.values()) v.checked = true; werkTelBij(); });
    niets.addEventListener('click', () => { for (const v of vakjes.values()) v.checked = false; werkTelBij(); });
    const annuleer = h('button', { class: 'knop-tekst', type: 'button', text: 'Annuleren' });
    annuleer.addEventListener('click', () => { location.hash = '#klanten'; });
    const opslaan = h('button', { class: 'knop knop-hoofd', type: 'button', text: 'Opslaan' });
    const balk = h('div', { class: 'vast klant-import-balk' }, h('div', { class: 'klant-import-balktekst' }, tel, balkFout), opslaan);
    werkTelBij();

    function wisFouten() {
      foutBoven.hidden = true;
      k.leeg(foutBoven);
      for (const li of kaarten.values()) { li.classList.remove('klant-import-fout'); for (const f of li.querySelectorAll(':scope > .fout')) f.remove(); }
      for (const [nr, vak] of vakjes) {
        const c = contacten.find((x) => x.nr === nr);
        const d = [c.reden ? `ki-${nr}-reden` : '', c.meldingen.length ? `ki-${nr}-meldingen` : ''].filter(Boolean).join(' ');
        if (d) vak.setAttribute('aria-describedby', d); else vak.removeAttribute('aria-describedby');
      }
    }
    const naarKaart = (nr) => { const li = kaarten.get(nr); li.focus({ preventScroll: true }); li.scrollIntoView({ block: 'start' }); };

    // 422: de fout per contact, met een link naar zijn kaart (punt 6; K-O15)
    function toonFoutPerContact(fouten, gekozen) {
      wisFouten();
      const links = [];
      for (const f of fouten) {
        const c = gekozen[f.index];
        if (!c) continue;
        const li = kaarten.get(c.nr);
        li.classList.add('klant-import-fout');
        const ids = [];
        for (const [veld, tekst] of Object.entries(f.velden || {})) {
          const fid = `ki-${c.nr}-fout-${veld}`;
          ids.push(fid);
          li.append(h('p', { class: 'fout', id: fid, text: `${VELDLABEL[veld] || veld}: ${tekst}` }));
        }
        const vak = vakjes.get(c.nr);
        if (vak) vak.setAttribute('aria-describedby', [vak.getAttribute('aria-describedby'), ...ids].filter(Boolean).join(' '));
        const a = h('a', { class: 'terug', href: `#ki-${c.nr}-kaart`, text: c.klant.naam || `Contact ${c.nr}` });
        a.addEventListener('click', (e) => { e.preventDefault(); naarKaart(c.nr); });
        links.push(h('li', {}, a));
      }
      foutBoven.append(
        h('p', { text: `Er is niets opgeslagen. Bij ${meervoud(links.length, 'contact', 'contacten')} klopt iets niet:` }),
        h('ul', { class: 'klant-import-foutlinks' }, links),
        h('p', { class: 'hulp', text: 'Zet het vinkje uit en sla opnieuw op. Je kunt deze klant daarna zelf toevoegen.' }));
      foutBoven.hidden = false;
      foutBoven.focus({ preventScroll: true });
      foutBoven.scrollIntoView({ block: 'nearest' });
    }
    function toonAlgemeneFout(tekst) {
      wisFouten();
      foutBoven.append(h('p', { text: tekst }));
      foutBoven.hidden = false;
      foutBoven.focus();
    }

    let bezig = false;
    opslaan.addEventListener('click', async () => {
      if (bezig) return;
      const { gekozen } = st();
      if (!gekozen.length) {
        balkFout.textContent = 'Kies minstens één contact.';
        balkFout.hidden = false;
        return;
      }
      bezig = true;
      opslaan.disabled = true;
      try {
        const klanten = gekozen.map((c) => Object.fromEntries(VELDEN.map((v) => [v, c.klant[v] || ''])));
        const r = await k.api('klanten/import', { methode: 'POST', body: { klanten } });
        if (!r.ok) {
          if (r.status === 422 && Array.isArray(r.data.contacten) && r.data.contacten.length) toonFoutPerContact(r.data.contacten, gekozen);
          else toonAlgemeneFout(r.status === 422 && r.data.fout ? r.data.fout : MISLUKT);
          return;
        }
        // na import: de lijst met de status, focus op de kop (punt 7; K-O16)
        const { aangemaakt = 0, overgeslagen = 0 } = r.data;
        k.meld(`${meervoud(aangemaakt, 'klant', 'klanten')} toegevoegd.` + (overgeslagen ? ` ${overgeslagen} overgeslagen, ${overgeslagen === 1 ? 'stond' : 'stonden'} al in je klanten.` : ''), true);
        location.hash = '#klanten';
      } finally { bezig = false; opslaan.disabled = false; }
    });

    // lijst, Annuleren en de vaste balk in één kolom van 720 px, zoals .boeking-form: Opslaan staat onder de rechterrand van de kaarten
    delen.push(h('div', { class: 'acties klant-import-kies' }, alles, niets),
      h('div', { class: 'klant-import-kolom' }, lijst, h('div', { class: 'acties klant-import-onder' }, annuleer), balk));
    if (!toon(...delen)) return;
    focusKop(kop);
  }

  return stap1(false);
}
