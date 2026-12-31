// Beheer: opslag in Cloudflare D1 (binding BEHEER_DB, jurisdictie EU; brief R11).
// Tabellen: migrations/0001_beheer.sql (boekjaren), migrations/0002_facturen.sql (facturen, brief 2026-12-28-beheer-factuur) en
// migrations/0003_kas.sql (boekjaren.beginsaldo_kas_cent, brief 2026-12-30-beheer-bank-kas; beginsaldo_cent = de bank).
// Bedragen staan als gehele centen (R12).
//
// Gelijktijdig schrijven: elke schrijfactie op een factuur is één D1-batch (één transactie). Regels worden gekoppeld via een
// eigen schrijf_token, zodat een verouderde versie nooit de regels van een ander overschrijft. Het factuurnummer komt uit
// factuurnummers en wordt in dezelfde batch opgehoogd als de factuur definitief wordt (criterium 2 en 3).
import { STANDAARD_INSTELLINGEN } from './factuur.js';

const KLANT = ['naam', 'email', 'telefoon', 'straat', 'postcode', 'plaats', 'land', 'verzend_straat', 'verzend_postcode', 'verzend_plaats', 'verzend_land'];
const INSTELLINGEN = ['bedrijfsnaam', 'straat', 'postcode', 'plaats', 'land', 'email', 'telefoon', 'kvk', 'btw_id', 'iban', 'tenaamstelling', 'betaaltermijn_dagen'];
const nu = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
const leegNull = (v) => (v === '' || v == null ? null : v);
const token = () => crypto.randomUUID();

function leesJsonVeld(v) { try { return v ? JSON.parse(v) : null; } catch { return null; } }

/** Rij uit D1 → factuur zoals de API die gebruikt. */
export function naarFactuur(r, regels = []) {
  return {
    id: Number(r.id), status: r.status, soort: r.soort, nummer: r.nummer || null,
    credit_bij_id: r.credit_bij_id == null ? null : Number(r.credit_bij_id), credit_bij_nummer: r.credit_bij_nummer || null,
    klant_id: r.klant_id == null ? null : Number(r.klant_id),
    titel: r.titel || '', uitgiftedatum: r.uitgiftedatum || '', vervaldatum: r.vervaldatum || '', leverdatum: r.leverdatum || '',
    opmerkingen: r.opmerkingen || '', reden_nul: r.reden_nul || '', betaallink: r.betaallink || '',
    al_betaald_cent: Number(r.al_betaald_cent) || 0, betaald_op: r.betaald_op || '',
    betaling_door: r.betaling_door || '', betaling_vastgelegd_op: r.betaling_vastgelegd_op || '',
    klant_kopie: leesJsonVeld(r.klant_kopie), bedrijf_kopie: leesJsonVeld(r.bedrijf_kopie),
    boeking_id: r.boeking_id == null ? null : Number(r.boeking_id),
    versie: Number(r.versie),
    aangemaakt_door: r.aangemaakt_door || '', aangemaakt_op: r.aangemaakt_op || '',
    gewijzigd_door: r.gewijzigd_door || '', gewijzigd_op: r.gewijzigd_op || '',
    definitief_door: r.definitief_door || '', definitief_op: r.definitief_op || '',
    regels: regels.map((g) => ({ omschrijving: g.omschrijving, aantal: Number(g.aantal), prijs_cent: Number(g.prijs_cent), tarief: Number(g.tarief) })),
  };
}

const BOEKING_KOLOMMEN = 'id, jaar, datum, omschrijving, dagafschrift_nr, rekening, richting, bedrag_cent, btw_code, aangemaakt_door, aangemaakt_op, gewijzigd_door, gewijzigd_op, versie';
const verdelingJson = (verdeling) => JSON.stringify((verdeling || []).map((v) => ({ rubriekcode: v.rubriekcode, bedrag_cent: v.bedrag_cent })));

/** Rij uit D1 (+ verdeling) → boeking zoals de API die gebruikt. rubriek = de (eerste) rubriek van de verdeling. */
export function naarBoeking(r, verdeling = []) {
  const v = verdeling.map((d) => ({ rubriekcode: Number(d.rubriekcode), bedrag_cent: Number(d.bedrag_cent) }));
  return {
    id: Number(r.id), jaar: Number(r.jaar), datum: r.datum, omschrijving: r.omschrijving, dagafschrift_nr: r.dagafschrift_nr || '',
    rekening: r.rekening, richting: r.richting, bedrag_cent: Number(r.bedrag_cent), btw_code: Number(r.btw_code),
    rubriek: v.length ? v[0].rubriekcode : null, verdeling: v, versie: Number(r.versie),
    aangemaakt_door: r.aangemaakt_door || '', aangemaakt_op: r.aangemaakt_op || '', gewijzigd_door: r.gewijzigd_door || '', gewijzigd_op: r.gewijzigd_op || '',
  };
}

const naarKlant = (r) => (r ? { id: Number(r.id), ...Object.fromEntries(KLANT.map((k) => [k, r[k] || ''])), versie: Number(r.versie) } : null);

/** @param {D1Database} db */
export function maakD1Opslag(db) {
  const regelsInvoegen = (sql, schrijf, regels) => db.prepare(
    `INSERT INTO factuurregels (factuur_id, volgorde, omschrijving, aantal, prijs_cent, tarief)
     SELECT f.id, j.key, json_extract(j.value, '$.omschrijving'), json_extract(j.value, '$.aantal'), json_extract(j.value, '$.prijs_cent'), json_extract(j.value, '$.tarief')
     FROM facturen f, json_each(?2) j WHERE f.schrijf_token = ?1 ${sql}`,
  ).bind(schrijf, JSON.stringify(regels.map((r) => ({ omschrijving: r.omschrijving, aantal: r.aantal, prijs_cent: r.prijs_cent, tarief: r.tarief }))));

  return {
    async boekjaren() {
      const { results } = await db.prepare('SELECT jaar, afgesloten FROM boekjaren ORDER BY jaar DESC').all();
      return (results || []).map((r) => ({ jaar: Number(r.jaar), afgesloten: Number(r.afgesloten) === 1 }));
    },

    // ---------- Boekingen (brief 2026-11-07-beheer-administratie, S2) ----------
    // Boeking en verdeling worden altijd in één batch geschreven (criterium 4). Elke schrijfactie heeft in elk statement
    // dezelfde voorwaarde (boekjaar open en, bij wijzigen, de juiste versie); het statement op boekingen staat bij wijzigen
    // en verwijderen als laatste, zodat alle statements dezelfde stand zien en het alles of niets is.
    async boekjaar(jaar) {
      const r = await db.prepare('SELECT jaar, afgesloten FROM boekjaren WHERE jaar = ?').bind(jaar).first();
      return r ? { jaar: Number(r.jaar), afgesloten: Number(r.afgesloten) === 1 } : null;
    },
    async rubrieken() {
      const { results } = await db.prepare('SELECT code, naam FROM rubrieken ORDER BY code').all();
      return (results || []).map((r) => ({ code: Number(r.code), naam: r.naam }));
    },
    async boekingen(jaar) {
      const [b, v] = await db.batch([
        db.prepare(`SELECT ${BOEKING_KOLOMMEN} FROM boekingen WHERE jaar = ? ORDER BY datum DESC, id DESC`).bind(jaar),
        db.prepare('SELECT v.boeking_id, v.rubriekcode, v.bedrag_cent FROM verdeling v JOIN boekingen b ON b.id = v.boeking_id WHERE b.jaar = ? ORDER BY v.boeking_id, v.rubriekcode').bind(jaar),
      ]);
      const per = new Map();
      for (const r of v.results || []) {
        const id = Number(r.boeking_id);
        if (!per.has(id)) per.set(id, []);
        per.get(id).push(r);
      }
      return (b.results || []).map((r) => naarBoeking(r, per.get(Number(r.id)) || []));
    },
    async boeking(id) {
      const [b, v] = await db.batch([
        db.prepare(`SELECT ${BOEKING_KOLOMMEN} FROM boekingen WHERE id = ?`).bind(id),
        db.prepare('SELECT rubriekcode, bedrag_cent FROM verdeling WHERE boeking_id = ? ORDER BY rubriekcode').bind(id),
      ]);
      const rij = b.results && b.results[0];
      return rij ? naarBoeking(rij, v.results || []) : null;
    },
    /** b: gecontroleerde boeking (controleerBoeking). Geeft { uitkomst: 'ok', id } of { uitkomst: 'afgesloten' }. */
    async nieuweBoeking(b, wie) {
      const open = 'EXISTS (SELECT 1 FROM boekjaren WHERE jaar = ?1 AND afgesloten = 0)';
      const [ins] = await db.batch([
        db.prepare(`INSERT INTO boekingen (jaar, datum, omschrijving, dagafschrift_nr, rekening, richting, bedrag_cent, btw_code, aangemaakt_door)
                    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9 WHERE ${open}`)
          .bind(b.jaar, b.datum, b.omschrijving, b.dagafschrift_nr ?? null, b.rekening, b.richting, b.bedrag_cent, b.btw_code, wie),
        // de nieuwe boeking is de hoogste id (AUTOINCREMENT, binnen dezelfde transactie)
        db.prepare(`INSERT INTO verdeling (boeking_id, rubriekcode, bedrag_cent)
                    SELECT (SELECT max(id) FROM boekingen), json_extract(j.value, '$.rubriekcode'), json_extract(j.value, '$.bedrag_cent')
                    FROM json_each(?2) j WHERE ${open}`)
          .bind(b.jaar, verdelingJson(b.verdeling)),
      ]);
      if (ins.meta.changes !== 1) return { uitkomst: 'afgesloten' };
      return { uitkomst: 'ok', id: Number(ins.meta.last_row_id) };
    },
    /** 'ok' | 'niet-gevonden' | 'afgesloten' | 'versie' */
    async wijzigBoeking(id, b, versie, wie) {
      const mag = 'EXISTS (SELECT 1 FROM boekingen x JOIN boekjaren j ON j.jaar = x.jaar WHERE x.id = ?1 AND x.versie = ?2 AND j.afgesloten = 0)';
      const res = await db.batch([
        db.prepare(`DELETE FROM verdeling WHERE boeking_id = ?1 AND ${mag}`).bind(id, versie),
        db.prepare(`INSERT INTO verdeling (boeking_id, rubriekcode, bedrag_cent)
                    SELECT ?1, json_extract(j.value, '$.rubriekcode'), json_extract(j.value, '$.bedrag_cent') FROM json_each(?3) j WHERE ${mag}`)
          .bind(id, versie, verdelingJson(b.verdeling)),
        db.prepare(`UPDATE boekingen SET datum = ?3, omschrijving = ?4, dagafschrift_nr = ?5, rekening = ?6, richting = ?7, bedrag_cent = ?8, btw_code = ?9,
                      gewijzigd_door = ?10, gewijzigd_op = ?11, versie = versie + 1
                    WHERE id = ?1 AND versie = ?2 AND jaar IN (SELECT jaar FROM boekjaren WHERE afgesloten = 0)`)
          .bind(id, versie, b.datum, b.omschrijving, b.dagafschrift_nr ?? null, b.rekening, b.richting, b.bedrag_cent, b.btw_code, wie, nu()),
      ]);
      if (res[2].meta.changes === 1) return 'ok';
      return this._waaromBoeking(id);
    },
    /** versie null = zonder versiecontrole. 'ok' | 'niet-gevonden' | 'afgesloten' | 'versie' */
    async verwijderBoeking(id, versie = null) {
      const mag = 'EXISTS (SELECT 1 FROM boekingen x JOIN boekjaren j ON j.jaar = x.jaar WHERE x.id = ?1 AND (?2 IS NULL OR x.versie = ?2) AND j.afgesloten = 0)';
      const res = await db.batch([
        db.prepare(`DELETE FROM verdeling WHERE boeking_id = ?1 AND ${mag}`).bind(id, versie),
        db.prepare('DELETE FROM boekingen WHERE id = ?1 AND (?2 IS NULL OR versie = ?2) AND jaar IN (SELECT jaar FROM boekjaren WHERE afgesloten = 0)').bind(id, versie),
      ]);
      if (res[1].meta.changes === 1) return 'ok';
      return this._waaromBoeking(id);
    },
    // ---------- Boekjaren (brief 2026-11-07-beheer-administratie, S7) ----------
    /** Eén boekjaar met rekeningnummer, beginsaldo bank en beginsaldo kas (S3b, migratie 0003), of null. */
    async boekjaarGegevens(jaar) {
      const r = await db.prepare('SELECT jaar, afgesloten, iban, beginsaldo_cent, beginsaldo_kas_cent FROM boekjaren WHERE jaar = ?').bind(jaar).first();
      return r ? { jaar: Number(r.jaar), afgesloten: Number(r.afgesloten) === 1, iban: r.iban || '', beginsaldo_cent: Number(r.beginsaldo_cent) || 0,
        beginsaldo_kas_cent: Number(r.beginsaldo_kas_cent) || 0 } : null;
    },
    /**
     * Nieuw boekjaar in één batch: het vorige jaar afsluiten en het nieuwe aanmaken, alles of niets.
     * Beide statements hebben dezelfde voorwaarde, op dezelfde stand: zonder vorig jaar zijn er nog geen boekjaren; met een vorig
     * jaar is dat precies het nieuwste en bestaat het nieuwe jaar nog niet. Het afsluiten staat eerst, zodat het aanmaken
     * dezelfde stand ziet (afsluiten verandert niets aan welke jaren er zijn).
     * b: { jaar, iban, beginsaldo_cent, beginsaldo_kas_cent, vorig } (vorig = het nieuwste jaar, of null bij het eerste boekjaar).
     * Geeft 'ok' | 'bestaat' | 'gewijzigd'.
     */
    async nieuwBoekjaar(b, wie) {
      const voorwaarde = b.vorig == null
        ? 'NOT EXISTS (SELECT 1 FROM boekjaren)'
        : 'NOT EXISTS (SELECT 1 FROM boekjaren WHERE jaar > ?2) AND EXISTS (SELECT 1 FROM boekjaren WHERE jaar = ?2)';
      const tijd = nu();
      const res = await db.batch([
        db.prepare(`UPDATE boekjaren SET afgesloten = 1, gewijzigd_door = ?3, gewijzigd_op = ?4 WHERE jaar = ?2 AND afgesloten = 0 AND ${voorwaarde}`)
          .bind(b.jaar, b.vorig ?? null, wie, tijd),
        db.prepare(`INSERT INTO boekjaren (jaar, iban, beginsaldo_cent, beginsaldo_kas_cent, afgesloten, aangemaakt_door)
                    SELECT ?1, ?3, ?4, ?6, 0, ?5 WHERE ${voorwaarde}`)
          .bind(b.jaar, b.vorig ?? null, b.iban, b.beginsaldo_cent, wie, b.beginsaldo_kas_cent ?? 0),
      ]);
      if (res[1].meta.changes === 1) return 'ok';
      return (await this.boekjaar(b.jaar)) ? 'bestaat' : 'gewijzigd';
    },
    /** Afsluiten (true) of heropenen (false). 'ok' | 'niet-gevonden' */
    async zetAfgesloten(jaar, afgesloten, wie) {
      const r = await db.prepare('UPDATE boekjaren SET afgesloten = ?2, gewijzigd_door = ?3, gewijzigd_op = ?4 WHERE jaar = ?1')
        .bind(jaar, afgesloten ? 1 : 0, wie, nu()).run();
      return r.meta.changes === 1 ? 'ok' : 'niet-gevonden';
    },

    // ---------- Import van een boekjaar (brief 2026-11-07-beheer-administratie, S5) ----------
    /**
     * Een boekjaar uit de Excel opslaan in één D1-batch (één transactie), alles of niets: het boekjaar aanmaken of bijwerken
     * (rekeningnummer en beginsaldo bank uit het bestand), alle boekingen van dat jaar verwijderen en de nieuwe met hun verdeling
     * invoegen. Het eerste statement bewaakt dat de toestand nog is wat de voorvertoning liet zien (verwacht): klopt dat niet,
     * dan faalt het (NOT NULL) en rolt D1 de hele batch terug. De nieuwe boekingen krijgen oplopende ids in de volgorde van de
     * lijst; de verdeling wordt daaraan gekoppeld via hun volgnummer binnen het jaar (er staan op dat moment geen andere).
     * b: { jaar, iban, beginsaldo_cent, boekingen: [gecontroleerd], verwacht: { bestaat: false } | { bestaat: true, aantal } }
     * Het beginsaldo kas (S3b) staat niet in de Excel: een nieuw jaar krijgt 0 (de standaard van de kolom), bij vervangen blijft het
     * bestaande beginsaldo kas staan (de UPDATE noemt de kolom niet).
     * Geeft 'ok' | 'gewijzigd'.
     */
    async importeerBoekjaar(b, wie) {
      const tijd = nu();
      const bewaak = b.verwacht.bestaat
        ? db.prepare(`INSERT INTO verdeling (boeking_id, rubriekcode, bedrag_cent) SELECT NULL, NULL, NULL
                      WHERE NOT (EXISTS (SELECT 1 FROM boekjaren WHERE jaar = ?1 AND afgesloten = 0)
                                 AND (SELECT count(*) FROM boekingen WHERE jaar = ?1) = ?2)`).bind(b.jaar, b.verwacht.aantal)
        : db.prepare(`INSERT INTO verdeling (boeking_id, rubriekcode, bedrag_cent) SELECT NULL, NULL, NULL
                      WHERE EXISTS (SELECT 1 FROM boekjaren WHERE jaar = ?1)`).bind(b.jaar);
      const jaarStmt = b.verwacht.bestaat
        ? db.prepare('UPDATE boekjaren SET iban = ?2, beginsaldo_cent = ?3, gewijzigd_door = ?4, gewijzigd_op = ?5 WHERE jaar = ?1')
          .bind(b.jaar, b.iban, b.beginsaldo_cent, wie, tijd)
        : db.prepare('INSERT INTO boekjaren (jaar, iban, beginsaldo_cent, afgesloten, aangemaakt_door) VALUES (?1, ?2, ?3, 0, ?4)')
          .bind(b.jaar, b.iban, b.beginsaldo_cent, wie);
      const boekingenJson = JSON.stringify(b.boekingen.map((x) => ({
        datum: x.datum, omschrijving: x.omschrijving, nr: x.dagafschrift_nr ?? null, rekening: x.rekening, richting: x.richting,
        bedrag: x.bedrag_cent, btw: x.btw_code,
      })));
      const verdelingJson2 = JSON.stringify(b.boekingen.flatMap((x, k) => (x.verdeling || []).map((v) => ({ k, r: v.rubriekcode, c: v.bedrag_cent }))));
      try {
        await db.batch([
          bewaak,
          jaarStmt,
          db.prepare('DELETE FROM verdeling WHERE boeking_id IN (SELECT id FROM boekingen WHERE jaar = ?1)').bind(b.jaar),
          db.prepare('DELETE FROM boekingen WHERE jaar = ?1').bind(b.jaar),
          db.prepare(`INSERT INTO boekingen (jaar, datum, omschrijving, dagafschrift_nr, rekening, richting, bedrag_cent, btw_code, aangemaakt_door)
                      SELECT ?1, json_extract(j.value, '$.datum'), json_extract(j.value, '$.omschrijving'), json_extract(j.value, '$.nr'),
                             json_extract(j.value, '$.rekening'), json_extract(j.value, '$.richting'), json_extract(j.value, '$.bedrag'),
                             json_extract(j.value, '$.btw'), ?3
                      FROM json_each(?2) j ORDER BY j.key`).bind(b.jaar, boekingenJson, wie),
          db.prepare(`WITH nieuw AS (SELECT id, row_number() OVER (ORDER BY id) - 1 AS k FROM boekingen WHERE jaar = ?1)
                      INSERT INTO verdeling (boeking_id, rubriekcode, bedrag_cent)
                      SELECT n.id, json_extract(v.value, '$.r'), json_extract(v.value, '$.c')
                      FROM json_each(?2) v JOIN nieuw n ON n.k = json_extract(v.value, '$.k')`).bind(b.jaar, verdelingJson2),
        ]);
      } catch (e) {
        // de bewaking faalde (de toestand is veranderd) of iets anders: in beide gevallen is er niets opgeslagen
        const bj = await this.boekjaarGegevens(b.jaar);
        const nuAantal = bj ? Number((await db.prepare('SELECT count(*) AS n FROM boekingen WHERE jaar = ?').bind(b.jaar).first()).n) : 0;
        const zelfde = b.verwacht.bestaat ? !!bj && !bj.afgesloten && nuAantal === b.verwacht.aantal : !bj;
        if (!zelfde) return 'gewijzigd';
        throw e;
      }
      return 'ok';
    },

    async _waaromBoeking(id) {
      const r = await db.prepare('SELECT j.afgesloten FROM boekingen b LEFT JOIN boekjaren j ON j.jaar = b.jaar WHERE b.id = ?').bind(id).first();
      if (!r) return 'niet-gevonden';
      return Number(r.afgesloten) === 1 ? 'afgesloten' : 'versie';
    },

    // ---------- Instellingen ----------
    async instellingen() {
      const r = await db.prepare('SELECT * FROM instellingen WHERE id = 1').first();
      if (!r) return { ...STANDAARD_INSTELLINGEN, gewijzigd_door: '', gewijzigd_op: '' };
      return { ...Object.fromEntries(INSTELLINGEN.map((k) => [k, r[k] ?? ''])), betaaltermijn_dagen: Number(r.betaaltermijn_dagen), gewijzigd_door: r.gewijzigd_door || '', gewijzigd_op: r.gewijzigd_op || '' };
    },
    async bewaarInstellingen(i, wie) {
      const waarden = INSTELLINGEN.map((k) => i[k] ?? '');
      await db.prepare(
        `INSERT INTO instellingen (id, ${INSTELLINGEN.join(', ')}, gewijzigd_door, gewijzigd_op)
         VALUES (1, ${INSTELLINGEN.map((_, n) => `?${n + 1}`).join(', ')}, ?${INSTELLINGEN.length + 1}, ?${INSTELLINGEN.length + 2})
         ON CONFLICT (id) DO UPDATE SET ${INSTELLINGEN.map((k) => `${k} = excluded.${k}`).join(', ')}, gewijzigd_door = excluded.gewijzigd_door, gewijzigd_op = excluded.gewijzigd_op`,
      ).bind(...waarden, wie, nu()).run();
    },
    /** Is er al een factuurnummer uitgegeven? */
    async heeftDefinitief() {
      const r = await db.prepare("SELECT count(*) AS n FROM facturen WHERE status = 'definitief'").first();
      return Number(r && r.n) > 0;
    },

    // ---------- Klanten ----------
    async klanten() {
      const { results } = await db.prepare('SELECT * FROM klanten ORDER BY naam COLLATE NOCASE, id').all();
      return (results || []).map(naarKlant);
    },
    async klant(id) {
      return naarKlant(await db.prepare('SELECT * FROM klanten WHERE id = ?').bind(id).first());
    },
    async nieuweKlant(k, wie) {
      const r = await db.prepare(`INSERT INTO klanten (${KLANT.join(', ')}, aangemaakt_door) VALUES (${KLANT.map(() => '?').join(', ')}, ?)`)
        .bind(...KLANT.map((v) => k[v] ?? ''), wie).run();
      return Number(r.meta.last_row_id);
    },
    /**
     * Import uit de Wix-CSV (brief 2026-12-30-beheer-klanten, K2 criterium 7): alle klanten in één D1-batch (één transactie,
     * alles of niets). Een klant met e-mail komt er alleen in als er nog geen klant met dat adres is (hoofdletters tellen niet):
     * de NOT EXISTS staat in dezelfde INSERT, dus ook twee imports tegelijk of een dubbel adres in dezelfde import maken geen
     * dubbelen. Geeft { aangemaakt, overgeslagen }.
     */
    async importeerKlanten(lijst, wie) {
      const kolommen = `${KLANT.join(', ')}, aangemaakt_door`;
      const vraagtekens = KLANT.map(() => '?').join(', ');
      const stmts = lijst.map((k) => {
        const waarden = [...KLANT.map((v) => k[v] ?? ''), wie];
        return k.email
          ? db.prepare(`INSERT INTO klanten (${kolommen}) SELECT ${vraagtekens}, ?
                        WHERE NOT EXISTS (SELECT 1 FROM klanten WHERE email <> '' AND lower(email) = lower(?))`).bind(...waarden, k.email)
          : db.prepare(`INSERT INTO klanten (${kolommen}) VALUES (${vraagtekens}, ?)`).bind(...waarden);
      });
      const uit = stmts.length ? await db.batch(stmts) : [];
      const aangemaakt = uit.reduce((s, r) => s + Number((r && r.meta && r.meta.changes) || 0), 0);
      return { aangemaakt, overgeslagen: lijst.length - aangemaakt };
    },
    /** Alleen met de juiste versie (brief 2026-12-30-beheer-klanten, K1 criterium 4). 'ok' | 'niet-gevonden' | 'versie' */
    async wijzigKlant(id, k, versie, wie) {
      const r = await db.prepare(`UPDATE klanten SET ${KLANT.map((v) => `${v} = ?`).join(', ')}, gewijzigd_door = ?, gewijzigd_op = ?, versie = versie + 1 WHERE id = ? AND versie = ?`)
        .bind(...KLANT.map((v) => k[v] ?? ''), wie, nu(), id, versie).run();
      if (r.meta.changes === 1) return 'ok';
      return (await db.prepare('SELECT id FROM klanten WHERE id = ?').bind(id).first()) ? 'versie' : 'niet-gevonden';
    },
    /**
     * Alleen zonder enige factuur (ook geen concept; K1 criterium 6). De NOT EXISTS staat in dezelfde DELETE, zodat een
     * factuur die net wordt aangemaakt de klant nooit verweesd achterlaat.
     * 'ok' | 'niet-gevonden' | 'concept' (alleen concepten) | 'definitief' (minstens één definitieve factuur)
     */
    async verwijderKlant(id) {
      const r = await db.prepare('DELETE FROM klanten WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM facturen WHERE klant_id = ?1)').bind(id).run();
      if (r.meta.changes === 1) return 'ok';
      const s = await db.prepare(`SELECT (SELECT count(*) FROM klanten WHERE id = ?1) AS k,
                                         (SELECT count(*) FROM facturen WHERE klant_id = ?1 AND status = 'definitief') AS d`).bind(id).first();
      if (!s || Number(s.k) === 0) return 'niet-gevonden';
      return Number(s.d) > 0 ? 'definitief' : 'concept';
    },
    /** De facturen van één klant (K1 criterium 5), zoals facturen(): bij een definitieve factuur de naam uit de vaste kopie. */
    async facturenVanKlant(id) {
      return this.facturen(id);
    },

    // ---------- Facturen ----------
    /** Alle facturen, nieuwste eerst; met klantId alleen die van één klant (K1). */
    async facturen(klantId = null) {
      const sql = `SELECT f.id, f.status, f.soort, f.nummer, f.uitgiftedatum, f.vervaldatum, f.al_betaald_cent, f.credit_bij_id, f.credit_bij_nummer,
                COALESCE(json_extract(f.klant_kopie, '$.naam'), k.naam, '') AS klant_naam,
                COALESCE(json_extract(f.klant_kopie, '$.plaats'), k.plaats, '') AS klant_plaats,
                (SELECT COALESCE(SUM(r.aantal * r.prijs_cent), 0) FROM factuurregels r WHERE r.factuur_id = f.id) AS totaal,
                (SELECT c.id FROM facturen c WHERE c.credit_bij_id = f.id ORDER BY c.id LIMIT 1) AS credit_id
         FROM facturen f LEFT JOIN klanten k ON k.id = f.klant_id
         ${klantId == null ? '' : 'WHERE f.klant_id = ?'}
         ORDER BY COALESCE(f.uitgiftedatum, substr(f.aangemaakt_op, 1, 10)) DESC, f.id DESC`;
      const stmt = db.prepare(sql);
      const { results } = await (klantId == null ? stmt : stmt.bind(klantId)).all();
      return (results || []).map((r) => ({
        id: Number(r.id), status: r.status, soort: r.soort, nummer: r.nummer || null, uitgiftedatum: r.uitgiftedatum || '', vervaldatum: r.vervaldatum || '',
        al_betaald_cent: Number(r.al_betaald_cent) || 0, credit_bij_id: r.credit_bij_id == null ? null : Number(r.credit_bij_id), credit_bij_nummer: r.credit_bij_nummer || null,
        klant_naam: r.klant_naam || '', klant_plaats: r.klant_plaats || '', totaal: Number(r.totaal) || 0, credit_id: r.credit_id == null ? null : Number(r.credit_id),
      }));
    },
    async factuur(id) {
      const [f, regels, credit] = await db.batch([
        db.prepare('SELECT * FROM facturen WHERE id = ?').bind(id),
        db.prepare('SELECT * FROM factuurregels WHERE factuur_id = ? ORDER BY volgorde').bind(id),
        db.prepare('SELECT id FROM facturen WHERE credit_bij_id = ? ORDER BY id LIMIT 1').bind(id),
      ]);
      const rij = f.results && f.results[0];
      if (!rij) return null;
      const uit = naarFactuur(rij, regels.results || []);
      uit.credit_id = credit.results && credit.results[0] ? Number(credit.results[0].id) : null;
      return uit;
    },
    /** Nieuw concept (ook een creditconcept). f: gecontroleerde inhoud (controleerConcept) + soort/credit_bij. */
    async nieuweFactuur(f, wie) {
      const schrijf = token();
      const [ins] = await db.batch([
        db.prepare(`INSERT INTO facturen (soort, credit_bij_id, credit_bij_nummer, klant_id, titel, uitgiftedatum, vervaldatum, leverdatum, opmerkingen, reden_nul, betaallink, al_betaald_cent, schrijf_token, aangemaakt_door)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .bind(f.soort || 'factuur', f.credit_bij_id ?? null, f.credit_bij_nummer ?? null, f.klant_id, f.titel, leegNull(f.uitgiftedatum), leegNull(f.vervaldatum), leegNull(f.leverdatum),
            f.opmerkingen, f.reden_nul, f.betaallink, f.al_betaald_cent || 0, schrijf, wie),
        regelsInvoegen('', schrijf, f.regels),
      ]);
      return Number(ins.meta.last_row_id);
    },
    /** 'ok' | 'niet-gevonden' | 'definitief' | 'versie' */
    async wijzigFactuur(id, f, versie, wie) {
      const schrijf = token();
      const [upd] = await db.batch([
        db.prepare(`UPDATE facturen SET klant_id = ?, titel = ?, uitgiftedatum = ?, vervaldatum = ?, leverdatum = ?, opmerkingen = ?, reden_nul = ?, betaallink = ?,
                    al_betaald_cent = ?, schrijf_token = ?, versie = versie + 1, gewijzigd_door = ?, gewijzigd_op = ?
                    WHERE id = ? AND status = 'concept' AND versie = ?`)
          .bind(f.klant_id, f.titel, leegNull(f.uitgiftedatum), leegNull(f.vervaldatum), leegNull(f.leverdatum), f.opmerkingen, f.reden_nul, f.betaallink,
            f.al_betaald_cent || 0, schrijf, wie, nu(), id, versie),
        db.prepare('DELETE FROM factuurregels WHERE factuur_id = (SELECT id FROM facturen WHERE schrijf_token = ?)').bind(schrijf),
        regelsInvoegen('', schrijf, f.regels),
      ]);
      if (upd.meta.changes === 1) return 'ok';
      return this._waarom(id);
    },
    async _waarom(id) {
      const r = await db.prepare('SELECT status FROM facturen WHERE id = ?').bind(id).first();
      if (!r) return 'niet-gevonden';
      return r.status === 'definitief' ? 'definitief' : 'versie';
    },
    /** 'ok' | 'niet-gevonden' | 'definitief' */
    async verwijderFactuur(id) {
      const r = await db.prepare("DELETE FROM facturen WHERE id = ? AND status = 'concept'").bind(id).run();
      if (r.meta.changes === 1) return 'ok';
      return (await this._waarom(id)) === 'definitief' ? 'definitief' : 'niet-gevonden';
    },
    /**
     * Definitief maken in één batch: teller van het jaar ophogen (alleen als het concept met deze versie bestaat),
     * dan nummer en vaste kopie zetten. UNIQUE op het nummer is het laatste vangnet.
     * Geeft { uitkomst: 'ok', nummer } of { uitkomst: 'niet-gevonden' | 'definitief' | 'versie' }.
     */
    async maakDefinitief(id, versie, { jaar, klant_kopie, bedrijf_kopie }, wie) {
      const tijd = nu();
      const voorwaarde = "EXISTS (SELECT 1 FROM facturen WHERE id = ?2 AND status = 'concept' AND versie = ?3)";
      const res = await db.batch([
        db.prepare('INSERT INTO factuurnummers (jaar, laatste) VALUES (?1, 0) ON CONFLICT (jaar) DO NOTHING').bind(jaar),
        db.prepare(`UPDATE factuurnummers SET laatste = laatste + 1 WHERE jaar = ?1 AND ${voorwaarde}`).bind(jaar, id, versie),
        db.prepare(`UPDATE facturen SET status = 'definitief', nummer_jaar = ?1,
                      volgnummer = (SELECT laatste FROM factuurnummers WHERE jaar = ?1),
                      nummer = printf('%d-%03d', ?1, (SELECT laatste FROM factuurnummers WHERE jaar = ?1)),
                      klant_kopie = ?4, bedrijf_kopie = ?5, definitief_door = ?6, definitief_op = ?7,
                      versie = versie + 1, gewijzigd_door = ?6, gewijzigd_op = ?7
                    WHERE id = ?2 AND status = 'concept' AND versie = ?3`)
          .bind(jaar, id, versie, JSON.stringify(klant_kopie), JSON.stringify(bedrijf_kopie), wie, tijd),
        db.prepare('SELECT nummer FROM facturen WHERE id = ?').bind(id),
      ]);
      if (res[2].meta.changes !== 1) return { uitkomst: await this._waarom(id) };
      return { uitkomst: 'ok', nummer: res[3].results[0].nummer };
    },
    /** Betaling vastleggen (mag ook na definitief). 'ok' | 'niet-gevonden' | 'concept' | 'versie' */
    async legBetalingVast(id, { al_betaald_cent, betaald_op }, versie, wie) {
      const r = await db.prepare(`UPDATE facturen SET al_betaald_cent = ?, betaald_op = ?, betaling_door = ?, betaling_vastgelegd_op = ?, versie = versie + 1
                                  WHERE id = ? AND status = 'definitief' AND soort = 'factuur' AND versie = ?`)
        .bind(al_betaald_cent, leegNull(betaald_op), wie, nu(), id, versie).run();
      if (r.meta.changes === 1) return 'ok';
      const w = await this._waarom(id);
      return w === 'definitief' ? 'versie' : w === 'versie' ? 'concept' : w;
    },
  };
}
