// LUX mini — beheer: boekjaar importeren uit de Excel (brief 2026-11-07-beheer-administratie, S5, #48; Ontwerprichting S5
// punt 2–5, O18, O20–O22, O42–O48). Scherm #import in de tab Overzicht (overzicht.js roept toonImport aan): stap 1 kies het
// bestand, stap 2 de voorvertoning (of "andere indeling") en bevestigen. Het gekozen bestand blijft alleen in het geheugen van
// deze pagina; bij bevestigen wordt hetzelfde bestand opnieuw meegestuurd (niet opnieuw kiezen, O46). Na herladen begin je bij
// stap 1. Alle tekst via textContent; rol lezen krijgt dit scherm nooit (overzicht.js stuurt hem naar #overzicht).
// De Worker leest en controleert het bestand (src/beheer/import.js); hier wordt niets uitgerekend.
import { h, toonFouten, bevestig } from './boekingen.js';
import { toonBedrag, toonIban, maandNaam } from './reken.js';

export const MAX_BESTAND = 5 * 1024 * 1024; // zoals src/beheer/import.js
const MELDING = {
  geen: 'Kies eerst je Excel-bestand.',
  geenXlsx: 'Dit is geen Excel-bestand (.xlsx). Een ouder .xls-bestand sla je eerst in Excel op als .xlsx.',
  teGroot: 'Dit bestand is groter dan 5 MB. Kies de Excel van één boekjaar.',
  mislukt: 'Het bestand kon niet worden gelezen. Er is niets opgeslagen; probeer het opnieuw.',
  importMislukt: 'Het importeren is niet gelukt. Er is niets opgeslagen; probeer het opnieuw.',
  vinkje: 'Zet eerst het vinkje als je toch wilt importeren.',
};
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const twee = (m) => String(m).padStart(2, '0');
const meervoud = (n, een, meer) => `${n} ${n === 1 ? een : meer}`;

/** Stuurt de bytes van het bestand naar de Worker. */
async function stuur(pad, bytes) {
  try {
    const res = await fetch('/api/beheer/' + pad, {
      method: 'POST', credentials: 'same-origin', headers: { Accept: 'application/json', 'Content-Type': XLSX_TYPE }, body: bytes,
    });
    let data = {};
    try { data = await res.json(); } catch { data = {}; }
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: {} };
  }
}

/**
 * Tekent het importscherm.
 * toon(...inhoud) → false als je intussen naar een ander scherm ging; meld(tekst) = statusmelding van Overzicht;
 * terugJaar = het gekozen boekjaar (voor "← Overzicht"); klaar(jaar, tekst) = na importeren naar Overzicht op dat jaar (punt 5).
 * Geeft de kop (h2) van de eerste stap.
 */
export function toonImport({ toon, meld, wis, terugJaar, klaar }) {
  const terugOverzicht = () => h('a', { class: 'terug', href: terugJaar ? `#overzicht/${terugJaar}` : '#overzicht', text: '← Overzicht' });
  let bytes = null; // het gekozen bestand, alleen in het geheugen

  // focus op de kop van een nieuwe stap; zo nodig in beeld schuiven
  const focusKop = (kop) => { kop.focus({ preventScroll: true }); kop.scrollIntoView({ block: 'nearest' }); };

  // ---------- Stap 1: bestand kiezen (punt 2; O43, O44) ----------
  function stap1(focus) {
    bytes = null;
    const kop = h('h2', { class: 'paneel-kop import-scherm', tabindex: '-1', text: 'Boekjaar importeren' });
    const letop = h('p', { class: 'meekijken import-letop' }, h('strong', { text: 'Let op:' }),
      ' de import is nog niet getest met je echte Excel. Bekijk de eerste keer alleen de voorvertoning en sla nog niets op. Klopt er iets niet? Geef Carst dan door wat het scherm laat zien, zonder bedragen of omschrijvingen.');
    const invoer = h('input', { id: 'imp-bestand', name: 'bestand', type: 'file', accept: `.xlsx,${XLSX_TYPE}`, 'aria-describedby': 'imp-bestand-hulp' });
    const knop = h('button', { class: 'knop knop-hoofd', type: 'submit', text: 'Bekijk de voorvertoning' });
    const form = h('form', { class: 'factuur-form import-form', novalidate: true },
      h('div', { class: 'veld-blok' },
        h('label', { class: 'veld', for: 'imp-bestand', text: 'Excel-bestand (.xlsx)' }),
        h('p', { class: 'hulp', id: 'imp-bestand-hulp', text: 'Je Excel van één boekjaar, met een tabblad per maand. Hooguit 5 MB. Het bestand wordt niet bewaard.' }),
        invoer),
      h('div', { class: 'acties' }, knop));
    const fout = (tekst) => { toonFouten(form, { bestand: tekst }, () => invoer); invoer.focus(); };
    invoer.addEventListener('change', () => { toonFouten(form, {}, () => invoer); wis(); });

    let bezig = false;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (bezig) return;
      const bestand = invoer.files && invoer.files[0];
      // eerst in de browser: dan wordt er niets verstuurd (O44)
      if (!bestand) return fout(MELDING.geen);
      if (!/\.xlsx$/i.test(bestand.name)) return fout(MELDING.geenXlsx);
      if (bestand.size > MAX_BESTAND) return fout(MELDING.teGroot);
      let inhoud;
      try { inhoud = new Uint8Array(await bestand.arrayBuffer()); } catch { return fout(MELDING.mislukt); }
      if (inhoud.length < 4 || inhoud[0] !== 0x50 || inhoud[1] !== 0x4b || inhoud[2] !== 0x03 || inhoud[3] !== 0x04) return fout(MELDING.geenXlsx);
      bezig = true;
      knop.disabled = true;
      knop.textContent = 'Bezig met lezen…';
      meld('Het bestand wordt gelezen.');
      try {
        const r = await stuur('import/voorvertoning', inhoud);
        if (!r.ok) {
          const tekst = r.data && r.data.velden && r.data.velden.bestand;
          return fout(tekst || MELDING.mislukt);
        }
        wis();
        bytes = inhoud;
        if (r.data.soort === 'indeling') indeling(r.data.indeling || []);
        else voorvertoning(r.data);
      } finally {
        bezig = false;
        knop.disabled = false;
        knop.textContent = 'Bekijk de voorvertoning';
      }
    });

    if (!toon(terugOverzicht(), kop, letop, form)) return null;
    if (focus) focusKop(kop);
    return kop;
  }

  // ---------- Afwijkende indeling (punt 4; O47): niets opgeslagen, geen importknop ----------
  function indeling(regels) {
    bytes = null;
    const kop = h('h2', { class: 'paneel-kop import-scherm', tabindex: '-1', text: 'Dit bestand heeft een andere indeling' });
    const opnieuw = h('button', { class: 'knop', type: 'button', text: 'Kies een ander bestand' });
    opnieuw.addEventListener('click', () => stap1(true));
    if (!toon(terugOverzicht(), kop,
      h('div', { class: 'melding import-indeling' },
        h('p', { text: 'Er is niets opgeslagen. Dit klopt niet met de indeling die de import verwacht:' }),
        h('ul', {}, regels.map((t) => h('li', { text: t })))),
      h('p', { class: 'import-carst', text: 'Stuur Carst een schermafdruk van deze lijst. Dan wordt de import aangepast.' }),
      h('div', { class: 'acties' }, opnieuw))) return;
    focusKop(kop);
  }

  // ---------- Stap 2: voorvertoning (punt 3; O20, O45, O46) ----------
  function voorvertoning(d) {
    const jaar = d.jaar;
    const bj = d.boekjaar || {};
    const afwijkend = d.maanden.filter((m) => !m.klopt);
    const kop = h('h2', { class: 'paneel-kop import-scherm', tabindex: '-1', text: `Voorvertoning boekjaar ${jaar}` });
    const ander = h('a', { class: 'terug', href: '#import', text: '← Kies een ander bestand' });
    ander.addEventListener('click', (e) => { e.preventDefault(); stap1(true); });

    // Uitslag, zoals de Controle van S3
    const uitslag = d.klopt
      ? h('p', { class: 'controle-klopt' }, h('span', { class: 'vink', 'aria-hidden': 'true', text: '✓' }),
        h('span', { text: `Alles klopt: ${meervoud(d.aantal, 'boeking', 'boekingen')} in 12 maanden. Het eindsaldo van elke maand is gelijk aan dat in je Excel.` }))
      : h('div', { class: 'melding controle-fout' },
        h('p', { text: `Niet alles klopt. In ${meervoud(afwijkend.length, 'maand', 'maanden')} wijkt iets af:` }),
        h('ul', { class: 'controle-punten import-maandlinks' }, afwijkend.map((m) => {
          const a = h('a', { class: 'terug', href: `#import-maand-${twee(m.maand)}`, text: maandNaam(m.maand, true) });
          a.addEventListener('click', (e) => { e.preventDefault(); naarMaand(m.maand); });
          return h('li', {}, a);
        })));

    // Wat er gebeurt
    const gebeurt = {
      nieuw: `Boekjaar ${jaar} bestaat nog niet en wordt aangemaakt.`,
      leeg: `Boekjaar ${jaar} bestaat al en heeft nog geen boekingen.`,
      vervang: `Boekjaar ${jaar} heeft al ${meervoud(bj.aantal_nu, 'boeking', 'boekingen')}. Die worden vervangen door de ${d.aantal} uit je Excel.`,
      afgesloten: `Boekjaar ${jaar} is afgesloten. Heropen het eerst onder Overzicht als je het wilt vervangen.`,
    }[bj.soort] || '';
    const gegevens = h('dl', { class: 'gegevens import-gegevens' },
      h('dt', { text: 'Boekjaar' }), h('dd', { text: String(jaar) }),
      h('dt', { text: 'Rekeningnummer' }), h('dd', { text: toonIban(d.iban) }),
      h('dt', { text: 'Beginsaldo op 1 januari' }), h('dd', { text: toonBedrag(d.beginsaldo_cent) }),
      h('dt', { text: 'Wat er gebeurt' }), h('dd', { text: gebeurt }));
    // een bestaand jaar krijgt het beginsaldo uit de Excel: dat staat er dan ook (nooit stil iets veranderen)
    const anderBegin = (bj.soort === 'leeg' || bj.soort === 'vervang') && bj.beginsaldo_nu_cent !== d.beginsaldo_cent
      ? h('p', { class: 'hulp import-begin', text: `Nu staat bij ${jaar} een beginsaldo van ${toonBedrag(bj.beginsaldo_nu_cent)}. Na importeren is dat het beginsaldo uit je Excel.` }) : null;

    // Per maand: desktop een tabel, telefoon kaarten; meldingen direct onder hun maand
    const meldLijst = (m) => (m.meldingen.length ? h('ul', { class: 'import-meldingen' }, m.meldingen.map((x) => h('li', { text: x.tekst }))) : null);
    const controleTekst = (m) => h('strong', { class: 'import-controle', text: m.klopt ? 'Klopt' : 'Wijkt af' });
    const excelCel = (m) => (m.eind_excel_cent === null
      ? [h('span', { 'aria-hidden': 'true', text: '–' }), h('span', { class: 'sr-only', text: 'geen waarde' })] : toonBedrag(m.eind_excel_cent));
    const tabel = h('table', { class: 'lijst-tabel import-tabel' },
      h('caption', { class: 'sr-only', text: `Voorvertoning per maand ${jaar}` }),
      h('thead', {}, h('tr', {},
        h('th', { scope: 'col', text: 'Maand' }), h('th', { scope: 'col', class: 'n', text: 'Boekingen' }),
        h('th', { scope: 'col', class: 'n', text: 'Eindsaldo berekend' }), h('th', { scope: 'col', class: 'n', text: 'Eindsaldo in je Excel' }),
        h('th', { scope: 'col', text: 'Controle' }))),
      h('tbody', {}, d.maanden.map((m) => [
        h('tr', { class: 'lees' + (m.meldingen.length ? ' met-meldingen' : '') },
          h('th', { scope: 'row', id: `import-maand-${twee(m.maand)}`, tabindex: '-1', class: 'import-maandkop', text: maandNaam(m.maand, true) }),
          h('td', { class: 'n', text: String(m.aantal) }), h('td', { class: 'n', text: toonBedrag(m.eind_berekend_cent) }),
          h('td', { class: 'n' }, excelCel(m)), h('td', {}, controleTekst(m))),
        m.meldingen.length ? h('tr', { class: 'lees import-meldrij' }, h('td', { colspan: '5' }, meldLijst(m))) : null,
      ])));
    const kaarten = h('ul', { class: 'saldo-kaarten import-kaarten' }, d.maanden.map((m) => h('li', { class: 'saldo-kaart' + (m.aantal ? '' : ' leeg') },
      h('h4', { class: 's-maand import-kaart-kop import-maandkop', id: `import-maand-${twee(m.maand)}-kaart`, tabindex: '-1' },
        h('span', { text: `${maandNaam(m.maand, true)} · ${m.aantal ? meervoud(m.aantal, 'boeking', 'boekingen') : 'geen boekingen'}` }),
        h('span', { class: 'import-controle', text: m.klopt ? 'Klopt' : 'Wijkt af' })),
      m.klopt ? null : h('dl', { class: 's-regels' },
        h('div', {}, h('dt', { text: 'Eindsaldo berekend' }), h('dd', { class: 'n', text: toonBedrag(m.eind_berekend_cent) })),
        h('div', {}, h('dt', { text: 'Eindsaldo in je Excel' }), h('dd', { class: 'n' }, excelCel(m)))),
      meldLijst(m))));

    // Bevestigen (O46): nieuw of leeg jaar "Importeer …", met boekingen "Vervang …" + dialoog; afgesloten jaar geen knop
    let apart = null;
    if (bj.soort !== 'afgesloten') {
      const vervang = bj.soort === 'vervang';
      const knop = h('button', { class: 'knop knop-hoofd', type: 'button', text: vervang ? `Vervang alle boekingen van ${jaar}` : `Importeer ${meervoud(d.aantal, 'boeking', 'boekingen')} in ${jaar}` });
      const foutVak = h('p', { class: 'melding', role: 'alert', tabindex: '-1', hidden: true });
      let vink = null;
      let vinkBlok = null;
      if (!d.klopt) {
        vink = h('input', { type: 'checkbox', id: 'imp-akkoord', name: 'akkoord' });
        vinkBlok = h('div', { class: 'import-akkoord' }, h('div', { class: 'vinkje' }, vink, h('label', { for: 'imp-akkoord', text: 'Ik heb gezien wat er afwijkt en wil toch importeren' })));
        vink.addEventListener('change', () => toonFouten(vinkBlok, {}, () => vinkBlok));
      }
      apart = h('section', { class: 'apart import-bevestig', 'aria-label': 'Importeren' }, vinkBlok, foutVak, h('div', { class: 'acties' }, knop));
      let bezig = false;
      knop.addEventListener('click', async () => {
        if (bezig) return;
        foutVak.hidden = true;
        if (vink && !vink.checked) {
          toonFouten(vinkBlok, { akkoord: MELDING.vinkje }, () => vinkBlok);
          vink.setAttribute('aria-invalid', 'true');
          vink.focus();
          return;
        }
        if (vervang) {
          const ja = await bevestig({ kop: `Alle boekingen van ${jaar} vervangen?`, regels: [['Nu', String(bj.aantal_nu)], ['Na import', String(d.aantal)]],
            zin: 'Dit kun je niet ongedaan maken.', ja: 'Vervangen' });
          if (!ja) return;
        }
        bezig = true;
        knop.disabled = true;
        try {
          const r = await stuur(`import?verwacht=${encodeURIComponent(bj.verwacht || '')}${d.klopt ? '' : '&akkoord=ja'}`, bytes);
          if (!r.ok) {
            if (r.status === 422 && r.data.velden && r.data.velden.akkoord && vinkBlok) {
              toonFouten(vinkBlok, { akkoord: r.data.velden.akkoord }, () => vinkBlok);
              vink.setAttribute('aria-invalid', 'true');
              vink.focus();
              return;
            }
            foutVak.textContent = r.status === 409 && r.data.fout ? r.data.fout : MELDING.importMislukt;
            foutVak.hidden = false;
            foutVak.focus();
            return;
          }
          const o = r.data.overgeslagen || 0;
          const tekst = `Boekjaar ${jaar} is geïmporteerd: ${meervoud(r.data.aantal, 'boeking', 'boekingen')}.`
            + (o ? ` ${o === 1 ? '1 rij is' : `${o} rijen zijn`} niet opgeslagen; zie de voorvertoning.` : '');
          bytes = null;
          klaar(jaar, tekst);
        } finally { bezig = false; knop.disabled = false; }
      });
    }

    const perMaandKop = h('h3', { class: 'groep-kop', id: 'imp-maanden-kop', text: 'Per maand' });
    if (!toon(ander, kop, h('section', { class: 'import-uitslag', 'aria-label': 'Uitslag' }, uitslag), gegevens, anderBegin,
      h('section', { class: 'import-maanden', 'aria-labelledby': 'imp-maanden-kop' }, perMaandKop, tabel, kaarten), apart)) return;
    focusKop(kop);
  }

  // maandlink: de kop van die maand (tabel of kaart, wat zichtbaar is) krijgt de focus en staat bovenaan (O45)
  function naarMaand(m) {
    const doel = [document.getElementById(`import-maand-${twee(m)}`), document.getElementById(`import-maand-${twee(m)}-kaart`)]
      .find((el) => el && el.getClientRects().length);
    if (!doel) return;
    doel.focus({ preventScroll: true });
    doel.scrollIntoView({ block: 'start' });
  }

  return stap1(false);
}
