// Beheer: een minimale xlsx-lezer voor de import (brief 2026-11-07-beheer-administratie, S5, R18). Geen xlsx-bibliotheek: alleen
// de onderdelen die de import nodig heeft (werkmap met tabbladnamen, gedeelde teksten en de cellen van de werkbladen).
// Een cel geeft zijn opgeslagen waarde: bij een formule is dat de waarde die Excel de laatste keer heeft berekend (de import
// rekent nooit zelf formules uit). Gedeelde teksten (t="s"), inline teksten (t="inlineStr") en tekst uit een formule (t="str")
// blijven altijd tekst: een omschrijving die met "=" begint, wordt nooit een formule (criterium 7).
import { openZip, ZipFout } from './zip.js';

export { ZipFout };

const ENTITEIT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
/** XML-tekst → gewone tekst (&amp; &#38; &#x26;). */
export function ontsnap(t) {
  return String(t).replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (heel, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : heel;
    }
    return Object.prototype.hasOwnProperty.call(ENTITEIT, e) ? ENTITEIT[e] : heel;
  });
}

// Elementen met of zonder voorvoegsel (bijv. <x:c>), zoals sommige programma's schrijven.
const P = '(?:[A-Za-z_][\\w.-]*:)?';
const attr = (tekst, naam) => {
  const m = new RegExp(`(?:^|\\s)${naam}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(tekst || '');
  return m ? ontsnap(m[2] ?? m[3]) : null;
};
/** Alle <t>-teksten binnen een stuk XML samen (rich text in gedeelde teksten), zonder de uitspraakhulp <rPh>. */
function teksten(xml) {
  const zonder = xml.replace(new RegExp(`<${P}rPh\\b[\\s\\S]*?</${P}rPh>`, 'g'), '');
  let uit = '';
  const re = new RegExp(`<${P}t\\b[^>]*?(?:/>|>([\\s\\S]*?)</${P}t>)`, 'g');
  for (let m; (m = re.exec(zonder));) uit += ontsnap(m[1] || '');
  return uit;
}

/** "AB17" → { kolom: 28, rij: 17 }; kolom A = 1. */
export function celAdres(ref) {
  const m = /^([A-Z]{1,3})([0-9]+)$/.exec(String(ref || '').toUpperCase());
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
  const re = new RegExp(`<${P}Relationship\\b([^>]*?)/?>`, 'g');
  for (let m; (m = re.exec(xml || ''));) uit.push({ id: attr(m[1], 'Id'), type: attr(m[1], 'Type') || '', doel: attr(m[1], 'Target') || '' });
  return uit;
}

/**
 * Leest de cellen van één werkblad. Geeft Map "rij" → Map kolom → cel.
 * cel: { soort: 'getal' | 'tekst' | 'waar' | 'fout' | 'leeg', waarde, formule: bool, formuleTekst? }.
 * Een formule zonder opgeslagen waarde is 'leeg' (met formule: true).
 */
export function leesWerkblad(xml, gedeeld) {
  const rijen = new Map();
  const deel = /<(?:[A-Za-z_][\w.-]*:)?sheetData\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?sheetData>/.exec(xml || '');
  if (!deel) return rijen;
  const rijRe = new RegExp(`<${P}row\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${P}row>)`, 'g');
  const celRe = new RegExp(`<${P}c\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${P}c>)`, 'g');
  const vRe = new RegExp(`<${P}v\\b[^>]*>([\\s\\S]*?)</${P}v>`);
  const fRe = new RegExp(`<${P}f\\b[^>]*?(?:/>|>([\\s\\S]*?)</${P}f>)`);
  const isRe = new RegExp(`<${P}is\\b[^>]*>([\\s\\S]*?)</${P}is>`);
  let vorigeRij = 0;
  for (let r; (r = rijRe.exec(deel[1]));) {
    const rnr = Number(attr(r[1], 'r')) || vorigeRij + 1;
    vorigeRij = rnr;
    const cellen = new Map();
    let vorigeKol = 0;
    for (let c; (c = celRe.exec(r[2] || ''));) {
      const a = celAdres(attr(c[1], 'r'));
      const kol = a ? a.kolom : vorigeKol + 1;
      vorigeKol = kol;
      const t = attr(c[1], 't') || 'n';
      const binnen = c[2] || '';
      const f = fRe.exec(binnen);
      const formule = !!f;
      const v = vRe.exec(binnen);
      const ruw = v ? ontsnap(v[1]) : null;
      let cel;
      if (t === 's') {
        const i = Number(ruw);
        cel = ruw != null && Number.isInteger(i) && i >= 0 && i < gedeeld.length ? { soort: 'tekst', waarde: gedeeld[i] } : { soort: 'leeg' };
      } else if (t === 'inlineStr') {
        const is = isRe.exec(binnen);
        cel = { soort: 'tekst', waarde: is ? teksten(is[1]) : '' };
      } else if (t === 'str' || t === 'd') {
        cel = ruw != null ? { soort: 'tekst', waarde: ruw } : { soort: 'leeg' };
      } else if (t === 'b') {
        cel = ruw != null ? { soort: 'waar', waarde: ruw.trim() === '1' } : { soort: 'leeg' };
      } else if (t === 'e') {
        cel = { soort: 'fout', waarde: ruw || '' };
      } else {
        const n = ruw != null && ruw.trim() !== '' ? Number(ruw) : NaN;
        cel = Number.isFinite(n) ? { soort: 'getal', waarde: n } : { soort: 'leeg' };
      }
      cel.formule = formule;
      if (formule && f[1]) cel.formuleTekst = ontsnap(f[1]).slice(0, 200); // alleen om de somrij te herkennen (SUM)
      if (cel.soort === 'tekst' && cel.waarde === '' && !formule) cel = { soort: 'leeg', formule: false };
      cellen.set(kol, cel);
    }
    rijen.set(rnr, cellen);
  }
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
  const relPad = `${map}_rels/${werkmapPad.slice(map.length)}.rels`;
  const rels = relaties(await zip.lees(relPad));
  const doelVan = (id) => { const r = rels.find((x) => x.id === id); return r ? pad(map, r.doel) : null; };

  const gedeeldRel = rels.find((r) => /\/sharedStrings$/.test(r.type));
  const gedeeldXml = gedeeldRel ? await zip.lees(pad(map, gedeeldRel.doel)) : await zip.lees(`${map}sharedStrings.xml`);
  const gedeeld = [];
  if (gedeeldXml) {
    const re = new RegExp(`<${P}si\\b[^>]*?(?:/>|>([\\s\\S]*?)</${P}si>)`, 'g');
    for (let m; (m = re.exec(gedeeldXml));) gedeeld.push(teksten(m[1] || ''));
  }

  const wp = new RegExp(`<${P}workbookPr\\b([^>]*?)/?>`).exec(werkmap);
  const d1904 = wp ? attr(wp[1], 'date1904') : null;
  const date1904 = d1904 === '1' || d1904 === 'true';

  const bladen = [];
  const re = new RegExp(`<${P}sheet\\b([^>]*?)/?>`, 'g');
  for (let m; (m = re.exec(werkmap));) {
    const naam = attr(m[1], 'name') || '';
    const id = /\s[A-Za-z_][\w.-]*:id\s*=\s*"([^"]*)"/.exec(m[1]);
    const doel = id ? doelVan(ontsnap(id[1])) : null;
    const xml = doel ? await zip.lees(doel) : null;
    bladen.push({ naam, rijen: xml ? leesWerkblad(xml, gedeeld) : new Map(), gevonden: !!xml });
  }
  if (!bladen.length) throw new ZipFout('geen-bladen');
  return { date1904, bladen };
}
