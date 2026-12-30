// LUX mini — beheer: een minimale xlsx-lezer voor de import (brief 2026-11-07-beheer-administratie, S5, R18). Draait in de
// browser en in de tests (ronde 2: niet meer in de Worker). Geen xlsx-bibliotheek: alleen wat de import nodig heeft (werkmap met
// tabbladnamen, gedeelde teksten en de cellen van de werkbladen).
// Een cel geeft zijn opgeslagen waarde: bij een formule is dat de waarde die Excel de laatste keer heeft berekend (de import
// rekent nooit zelf formules uit). Gedeelde teksten (t="s"), inline teksten (t="inlineStr") en tekst uit een formule (t="str")
// blijven altijd tekst: een omschrijving die met "=" begint, wordt nooit een formule (criterium 7).
// De XML wordt in één keer van voor naar achter gelezen (indexOf, geen terugzoekende reguliere expressies), zodat ook een kapot
// of kwaadwillig bestand nooit kwadratisch veel werk kost (ronde 2).
import { openZip, ZipFout } from './zip.js';

export { ZipFout };

const ENTITEIT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
/** XML-tekst → gewone tekst (&amp; &#38; &#x26;). */
export function ontsnap(t) {
  const s = String(t);
  if (!s.includes('&')) return s;
  return s.replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z]{2,4});/g, (heel, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : heel;
    }
    return Object.prototype.hasOwnProperty.call(ENTITEIT, e) ? ENTITEIT[e] : heel;
  });
}

/**
 * Loopt één keer door de XML en roept per stuk aan: open(naam, attrs, zelfsluitend), sluit(naam), tekst(ruw).
 * naam is zonder voorvoegsel (x:c → c). Commentaar, <?…?> en <!DOCTYPE> worden overgeslagen; CDATA is tekst.
 * Elke stap gaat vooruit met indexOf: lineair in de lengte van de XML.
 */
export function loop(xml, { open, sluit, tekst }) {
  const s = String(xml || '');
  const n = s.length;
  let p = 0;
  while (p < n) {
    const lt = s.indexOf('<', p);
    if (lt < 0) { if (tekst && p < n) tekst(s.slice(p)); break; }
    if (lt > p && tekst) tekst(s.slice(p, lt));
    if (s.startsWith('<!--', lt)) { const e = s.indexOf('-->', lt + 4); p = e < 0 ? n : e + 3; continue; }
    if (s.startsWith('<![CDATA[', lt)) {
      const e = s.indexOf(']]>', lt + 9);
      if (tekst) tekst(s.slice(lt + 9, e < 0 ? n : e).replace(/&/g, '&amp;').replace(/</g, '&lt;'));
      p = e < 0 ? n : e + 3;
      continue;
    }
    const gt = s.indexOf('>', lt + 1);
    if (gt < 0) break; // afgebroken: de rest is geen element meer
    const binnen = s.slice(lt + 1, gt);
    p = gt + 1;
    const c = binnen.charCodeAt(0);
    if (c === 63 /* ? */ || c === 33 /* ! */) continue;
    if (c === 47 /* / */) { if (sluit) sluit(lokaal(binnen.slice(1).trim())); continue; }
    const zelf = binnen.endsWith('/');
    const kern = zelf ? binnen.slice(0, -1) : binnen;
    const sp = kern.search(/[\s]/);
    const naam = lokaal(sp < 0 ? kern : kern.slice(0, sp));
    if (open) open(naam, sp < 0 ? '' : kern.slice(sp), zelf);
    if (zelf && sluit) sluit(naam);
  }
}
const lokaal = (naam) => { const i = naam.indexOf(':'); return i < 0 ? naam : naam.slice(i + 1); };

/** Waarde van een attribuut uit de attributen van één element (ook met voorvoegsel als naam een voorvoegsel-patroon is). */
export function attr(tekst, naam) {
  const re = new RegExp(`(?:^|\\s)${naam}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`);
  const m = re.exec(tekst || '');
  return m ? ontsnap(m[1] ?? m[2]) : null;
}

/** "AB17" → { kolom: 28, rij: 17 }; kolom A = 1. */
export function celAdres(ref) {
  const m = /^([A-Z]{1,3})([0-9]{1,7})$/.exec(String(ref || '').toUpperCase());
  if (!m) return null;
  let k = 0;
  for (const ch of m[1]) k = k * 26 + (ch.charCodeAt(0) - 64);
  return { kolom: k, rij: Number(m[2]) };
}
/** 28 → "AB". */
export function kolomNaam(k) {
  let s = '';
  for (let n = k; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Pad van een relatie (Target) vanuit een map: "worksheets/sheet1.xml" vanuit "xl/" → "xl/worksheets/sheet1.xml". */
function pad(basis, doel) {
  if (doel.startsWith('/')) return doel.slice(1);
  const delen = basis.split('/').filter(Boolean);
  for (const d of doel.split('/')) {
    if (d === '..') delen.pop();
    else if (d && d !== '.') delen.push(d);
  }
  return delen.join('/');
}
function relaties(xml) {
  const uit = [];
  loop(xml, { open(naam, a) { if (naam === 'Relationship') uit.push({ id: attr(a, 'Id'), type: attr(a, 'Type') || '', doel: attr(a, 'Target') || '' }); } });
  return uit;
}

/** De gedeelde teksten: per <si> alle <t>-teksten samen (rich text), zonder de uitspraakhulp <rPh>. */
export function leesGedeeld(xml) {
  const uit = [];
  let si = null;
  let inT = false;
  let rph = 0;
  loop(xml, {
    open(naam, a, zelf) {
      if (naam === 'si') { si = ''; if (zelf) { uit.push(''); si = null; } } else if (naam === 'rPh' && !zelf) rph++;
      else if (naam === 't' && si !== null && !zelf) inT = true;
    },
    sluit(naam) {
      if (naam === 'si' && si !== null) { uit.push(ontsnap(si)); si = null; } else if (naam === 'rPh' && rph) rph--;
      else if (naam === 't') inT = false;
    },
    tekst(t) { if (inT && si !== null && !rph) si += t; },
  });
  return uit;
}

/**
 * Leest de cellen van één werkblad. Geeft Map rij → Map kolom → cel.
 * cel: { soort: 'getal' | 'tekst' | 'waar' | 'fout' | 'leeg', waarde, formule: bool, formuleTekst? }.
 * Een formule zonder opgeslagen waarde is 'leeg' (met formule: true). Tekst met alleen spaties telt als leeg (ronde 2).
 */
export function leesWerkblad(xml, gedeeld) {
  const rijen = new Map();
  let inData = false;
  let rij = null;
  let vorigeRij = 0;
  let vorigeKol = 0;
  let cel = null; // { kol, t, v, f, ftekst, is }
  let veld = null; // 'v' | 'f' | 't'
  let inIs = false;
  let rph = 0;
  const klaar = () => {
    const { t, f } = cel;
    const ruw = cel.v === null ? null : ontsnap(cel.v);
    let c;
    if (t === 's') {
      const i = Number(ruw);
      c = ruw != null && Number.isInteger(i) && i >= 0 && i < gedeeld.length ? { soort: 'tekst', waarde: gedeeld[i] } : { soort: 'leeg' };
    } else if (t === 'inlineStr') c = { soort: 'tekst', waarde: ontsnap(cel.is) };
    else if (t === 'str' || t === 'd') c = ruw != null ? { soort: 'tekst', waarde: ruw } : { soort: 'leeg' };
    else if (t === 'b') c = ruw != null ? { soort: 'waar', waarde: ruw.trim() === '1' } : { soort: 'leeg' };
    else if (t === 'e') c = { soort: 'fout', waarde: ruw || '' };
    else {
      const getal = ruw != null && ruw.trim() !== '' ? Number(ruw) : NaN;
      c = Number.isFinite(getal) ? { soort: 'getal', waarde: getal } : { soort: 'leeg' };
    }
    if (c.soort === 'tekst' && c.waarde.trim() === '') c = { soort: 'leeg' };
    c.formule = f;
    if (f && cel.ftekst) c.formuleTekst = ontsnap(cel.ftekst).slice(0, 200); // alleen om de somrij te herkennen (SUM)
    rij.set(cel.kol, c);
    cel = null;
  };
  loop(xml, {
    open(naam, a, zelf) {
      if (naam === 'sheetData') { inData = !zelf; return; }
      if (!inData) return;
      if (naam === 'row') {
        const r = Number(attr(a, 'r')) || vorigeRij + 1;
        vorigeRij = r;
        vorigeKol = 0;
        rij = new Map();
        rijen.set(r, rij);
      } else if (naam === 'c' && rij) {
        const adres = celAdres(attr(a, 'r'));
        const kol = adres ? adres.kolom : vorigeKol + 1;
        vorigeKol = kol;
        cel = { kol, t: attr(a, 't') || 'n', v: null, f: false, ftekst: '', is: '' };
        if (zelf) klaar();
      } else if (cel) {
        if (naam === 'v' && !zelf) { veld = 'v'; cel.v = ''; } else if (naam === 'f') { cel.f = true; if (!zelf) veld = 'f'; } else if (naam === 'is') inIs = !zelf;
        else if (naam === 'rPh' && !zelf) rph++;
        else if (naam === 't' && inIs && !zelf) veld = 't';
      }
    },
    sluit(naam) {
      if (naam === 'sheetData') { inData = false; return; }
      if (!inData) return;
      if (naam === 'c' && cel) klaar();
      else if (naam === 'row') rij = null;
      else if (naam === 'is') inIs = false;
      else if (naam === 'rPh' && rph) rph--;
      else if (naam === veld || (naam === 't' && veld === 't')) veld = null;
    },
    tekst(t) {
      if (!cel || !veld) return;
      if (veld === 'v') cel.v += t;
      else if (veld === 'f') cel.ftekst += t;
      else if (veld === 't' && !rph) cel.is += t;
    },
  });
  return rijen;
}

/**
 * Opent een xlsx (bytes) en geeft { date1904, bladen: [{ naam, rijen }] } in de volgorde van de werkmap.
 * Gooit ZipFout als het geen bruikbare xlsx is (geen zip, geen werkmap).
 */
export async function leesWerkmap(bytes) {
  const zip = openZip(bytes);
  const hoofd = relaties(await zip.lees('_rels/.rels'));
  const doc = hoofd.find((r) => /\/officeDocument$/.test(r.type));
  const werkmapPad = doc ? pad('', doc.doel) : 'xl/workbook.xml';
  const werkmap = await zip.lees(werkmapPad);
  if (!werkmap) throw new ZipFout('geen-werkmap');
  const map = werkmapPad.includes('/') ? werkmapPad.slice(0, werkmapPad.lastIndexOf('/') + 1) : '';
  const rels = relaties(await zip.lees(`${map}_rels/${werkmapPad.slice(map.length)}.rels`));
  const doelVan = (id) => { const r = rels.find((x) => x.id === id); return r ? pad(map, r.doel) : null; };

  const gedeeldRel = rels.find((r) => /\/sharedStrings$/.test(r.type));
  const gedeeldXml = gedeeldRel ? await zip.lees(pad(map, gedeeldRel.doel)) : await zip.lees(`${map}sharedStrings.xml`);
  const gedeeld = gedeeldXml ? leesGedeeld(gedeeldXml) : [];

  let date1904 = false;
  const bladen = [];
  loop(werkmap, {
    open(naam, a) {
      if (naam === 'workbookPr') { const d = attr(a, 'date1904'); date1904 = d === '1' || d === 'true'; }
      if (naam === 'sheet') bladen.push({ naam: attr(a, 'name') || '', id: attr(a, '[A-Za-z_][\\w.-]*:id') });
    },
  });
  if (!bladen.length) throw new ZipFout('geen-bladen');
  for (const b of bladen) {
    const doel = b.id ? doelVan(b.id) : null;
    const xml = doel ? await zip.lees(doel) : null;
    b.rijen = xml ? leesWerkblad(xml, gedeeld) : new Map();
    b.gevonden = !!xml;
    delete b.id;
  }
  return { date1904, bladen };
}
