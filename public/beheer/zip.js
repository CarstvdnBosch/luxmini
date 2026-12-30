// LUX mini — beheer: een minimale zip-lezer voor de import van een xlsx (brief 2026-11-07-beheer-administratie, S5, R18).
// Draait in de browser (ronde 2: het lezen kost te veel CPU voor de Worker) en in de tests; geen bibliotheek: de centrale map
// wordt zelf gelezen en uitpakken gebeurt met DecompressionStream('deflate-raw') (browsers en Node 22). Alleen wat een xlsx nodig heeft: methode 0 (opgeslagen) en 8 (deflate), geen zip64,
// geen versleuteling. Tegen een "zip-bom" is de uitgepakte grootte per bestand en in totaal begrensd.
// Er wordt niets bewaard of verstuurd; alles gebeurt in het geheugen van de pagina.

export const ZIP_HANDTEKENING = [0x50, 0x4b, 0x03, 0x04]; // "PK\3\4": het begin van elke xlsx
export const MAX_UITGEPAKT_BESTAND = 8 * 1024 * 1024; // per bestand in de zip
export const MAX_UITGEPAKT_TOTAAL = 16 * 1024 * 1024; // alles samen
const MAX_BESTANDEN = 2000;

export class ZipFout extends Error {}

/** Begint de inhoud met de zip-handtekening? (criterium 6: niet alleen op de naam) */
export function heeftZipHandtekening(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  return b.length >= 4 && ZIP_HANDTEKENING.every((x, i) => b[i] === x);
}

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const utf8 = new TextDecoder('utf-8');

/**
 * Leest de centrale map van een zip. Geeft { namen, lees(naam) → Promise<string|null> }.
 * Gooit ZipFout als het geen bruikbare zip is.
 */
export function openZip(invoer) {
  const b = invoer instanceof Uint8Array ? invoer : new Uint8Array(invoer);
  if (!heeftZipHandtekening(b)) throw new ZipFout('geen-zip');
  // Einde van de centrale map: van achteren zoeken (er kan een opmerking van max. 65535 bytes achter staan)
  let eind = -1;
  for (let o = b.length - 22; o >= Math.max(0, b.length - 22 - 65535); o--) {
    if (u32(b, o) === 0x06054b50) { eind = o; break; }
  }
  if (eind < 0) throw new ZipFout('geen-eind');
  const aantal = u16(b, eind + 10);
  const grootte = u32(b, eind + 12);
  const start = u32(b, eind + 16);
  if (aantal === 0xffff || start === 0xffffffff) throw new ZipFout('zip64');
  if (aantal > MAX_BESTANDEN || start + grootte > b.length) throw new ZipFout('centrale-map');

  const items = new Map();
  let o = start;
  for (let i = 0; i < aantal; i++) {
    if (o + 46 > b.length || u32(b, o) !== 0x02014b50) throw new ZipFout('centrale-map');
    const vlag = u16(b, o + 8);
    const methode = u16(b, o + 10);
    const ingepakt = u32(b, o + 20);
    const uitgepakt = u32(b, o + 24);
    const naamLen = u16(b, o + 28);
    const extraLen = u16(b, o + 30);
    const opmLen = u16(b, o + 32);
    const lokaal = u32(b, o + 42);
    const naam = utf8.decode(b.subarray(o + 46, o + 46 + naamLen));
    items.set(naam, { vlag, methode, ingepakt, uitgepakt, lokaal });
    o += 46 + naamLen + extraLen + opmLen;
  }

  let totaal = 0;
  async function leesBytes(naam) {
    const it = items.get(naam);
    if (!it) return null;
    if (it.vlag & 1) throw new ZipFout('versleuteld');
    const l = it.lokaal;
    if (l + 30 > b.length || u32(b, l) !== 0x04034b50) throw new ZipFout('lokaal');
    const data = l + 30 + u16(b, l + 26) + u16(b, l + 28);
    if (data + it.ingepakt > b.length) throw new ZipFout('lokaal');
    const ruw = b.subarray(data, data + it.ingepakt);
    if (it.methode === 0) {
      totaal += ruw.length;
      if (ruw.length > MAX_UITGEPAKT_BESTAND || totaal > MAX_UITGEPAKT_TOTAAL) throw new ZipFout('te-groot');
      return ruw;
    }
    if (it.methode !== 8) throw new ZipFout('methode');
    return inflate(ruw, (n) => {
      totaal += n;
      if (totaal > MAX_UITGEPAKT_TOTAAL) throw new ZipFout('te-groot');
    });
  }

  return {
    namen: [...items.keys()],
    heeft: (naam) => items.has(naam),
    leesBytes,
    async lees(naam) {
      const bytes = await leesBytes(naam);
      return bytes == null ? null : utf8.decode(bytes);
    },
  };
}

/** Pakt deflate (zonder kop) uit met DecompressionStream; stopt zodra het te groot wordt. */
async function inflate(ruw, telBij) {
  let stroom;
  try { stroom = new DecompressionStream('deflate-raw'); } catch { throw new ZipFout('geen-inflate'); }
  const schrijver = stroom.writable.getWriter();
  // fouten van het schrijven komen ook bij het lezen naar boven; hier alleen niet onbehandeld laten
  schrijver.write(ruw).then(() => schrijver.close()).catch(() => {});
  const lezer = stroom.readable.getReader();
  const delen = [];
  let lengte = 0;
  try {
    for (;;) {
      const { done, value } = await lezer.read();
      if (done) break;
      lengte += value.length;
      if (lengte > MAX_UITGEPAKT_BESTAND) throw new ZipFout('te-groot');
      telBij(value.length);
      delen.push(value);
    }
  } catch (e) {
    try { await lezer.cancel(); } catch { /* al gestopt */ }
    if (e instanceof ZipFout) throw e;
    throw new ZipFout('kapot');
  }
  const uit = new Uint8Array(lengte);
  let p = 0;
  for (const d of delen) { uit.set(d, p); p += d.length; }
  return uit;
}
