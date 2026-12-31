// Beheer: klanten beheren (brief 2026-12-30-beheer-klanten, K1).
// Versie bij wijzigen (criterium 4), facturen van de klant (5), verwijderen alleen zonder facturen, ook niet tegelijk met
// een nieuwe factuur (6), de vaste kopie van een definitieve factuur blijft (7), rollen en toegang (8), geen gegevens in
// logs (9), testopslag (11), één klantformulier (3) en zoeken/sorteren (2).
// Alles draait op de echte SQL van de migraties (node:sqlite) én op de geheugenopslag van de testmodus. Alle gegevens zijn verzonnen.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { behandelBeheer } from '../src/beheer/api.js';
import { maakD1Opslag } from '../src/beheer/opslag.js';
import { MELDING_KLANT } from '../src/beheer/facturen-api.js';
import { maakTestOpslag, TEST_INSTELLINGEN, TEST_KLANTEN } from '../scripts/beheer-testopslag.mjs';
import { klantPast, opNaam } from '../public/beheer/klanten.js';
import { KLANTVELDEN, VERZENDVELDEN } from '../public/beheer/klantformulier.js';

const lees = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const BASIS = 'https://luxmini.nl';

// ---------- D1 op node:sqlite met de echte migraties (zoals tests/beheer-factuur.test.js) ----------
let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch { /* oudere Node */ }
const zonderSqlite = !DatabaseSync && 'node:sqlite niet beschikbaar';
const wacht = () => new Promise((r) => setImmediate(r));

function maakD1() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(lees('migrations/0001_beheer.sql'));
  db.exec(lees('migrations/0002_facturen.sql'));
  db.exec(lees('migrations/0003_kas.sql'));
  const voerUit = (sql, params) => {
    const s = db.prepare(sql);
    if (/^\s*SELECT/i.test(sql)) return { results: s.all(...params), meta: { changes: 0 } };
    const r = s.run(...params);
    return { results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  };
  const stmt = (sql, params = []) => ({
    bind: (...p) => stmt(sql, p),
    _uit: () => voerUit(sql, params),
    async first() { await wacht(); return db.prepare(sql).get(...params) ?? null; },
    async all() { await wacht(); return { results: db.prepare(sql).all(...params) }; },
    async run() { await wacht(); return voerUit(sql, params); },
  });
  return {
    db,
    d1: {
      prepare: (sql) => stmt(sql),
      async batch(lijst) {
        await wacht();
        db.exec('BEGIN');
        try { const uit = lijst.map((s) => s._uit()); db.exec('COMMIT'); return uit; } catch (e) { db.exec('ROLLBACK'); throw e; }
      },
    },
  };
}
async function d1Opslag() {
  const { db, d1 } = maakD1();
  const opslag = maakD1Opslag(d1);
  await opslag.bewaarInstellingen({ ...TEST_INSTELLINGEN }, 'schrijver@voorbeeld.test');
  return { db, opslag };
}
const OPSLAGEN = [
  ['D1 (node:sqlite, echte migraties)', d1Opslag, zonderSqlite],
  ['geheugenopslag (testmodus)', async () => {
    const opslag = maakTestOpslag({ leeg: true });
    await opslag.bewaarInstellingen({ ...TEST_INSTELLINGEN }, 'x');
    return { opslag };
  }, false],
];

// ---------- Verzoeken door behandelBeheer ----------
const WIE = { schrijven: { email: 'schrijver@voorbeeld.test', rol: 'schrijven' }, lezen: { email: 'meekijker@voorbeeld.test', rol: 'lezen' } };
const assets = { fetch: async () => new Response('beheer', { status: 200 }) };
function vraag(opslag, pad, { methode = 'GET', body, rol = 'schrijven', origin = BASIS } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (origin) headers.Origin = origin;
  const request = new Request(BASIS + pad, { method: methode, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return behandelBeheer(request, { wieIsHet: async () => (rol ? WIE[rol] : null), opslag, assets });
}
async function jsonVan(res) { return { status: res.status, data: await res.json() }; }

const KLANT = { naam: 'Testklant Kopie', straat: 'Teststraat 1', postcode: '1234 AB', plaats: 'Voorbeelddorp', email: 'kopie@voorbeeld.test' };
async function nieuweKlant(opslag, extra = {}) {
  const r = await jsonVan(await vraag(opslag, '/api/beheer/klanten', { methode: 'POST', body: { ...KLANT, ...extra } }));
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data.klant;
}
async function nieuwConcept(opslag, klant_id) {
  const r = await jsonVan(await vraag(opslag, '/api/beheer/facturen', { methode: 'POST', body: {
    klant_id, uitgiftedatum: '2027-01-04', vervaldatum: '2027-02-03', regels: [{ omschrijving: 'Kraamcadeaubox € 35', aantal: '1', prijs: '35,00', tarief: 21 }] } }));
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data.factuur;
}
async function definitief(opslag, f) {
  const r = await jsonVan(await vraag(opslag, `/api/beheer/facturen/${f.id}/definitief`, { methode: 'POST', body: { versie: f.versie } }));
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data.factuur;
}
const zet = (opslag, id, body) => vraag(opslag, `/api/beheer/klanten/${id}`, { methode: 'PUT', body }).then(jsonVan);

for (const [naam, maak, overslaan] of OPSLAGEN) {
  describe(`klanten: ${naam}`, { skip: overslaan }, () => {
    // ---------- Criterium 4: versie ----------
    test('wijzigen: de versie moet kloppen, anders 409 en niets veranderd (criterium 4)', async () => {
      const { opslag } = await maak();
      const k = await nieuweKlant(opslag);
      assert.equal(k.versie, 1);
      const goed = await zet(opslag, k.id, { ...KLANT, plaats: 'Andere plaats', versie: 1 });
      assert.equal(goed.status, 200, JSON.stringify(goed.data));
      assert.equal(goed.data.klant.versie, 2);
      assert.equal(goed.data.klant.plaats, 'Andere plaats');
      // verouderd (iemand anders was eerder) en zonder versie: 409, met de melding
      for (const versie of [1, undefined, 'x', 0]) {
        const oud = await zet(opslag, k.id, { ...KLANT, plaats: 'Overschreven', versie });
        assert.equal(oud.status, 409, `versie ${versie}`);
        assert.equal(oud.data.fout, MELDING_KLANT.versie);
      }
      assert.equal((await opslag.klant(k.id)).plaats, 'Andere plaats');
      // ook de opslag zelf controleert de versie (geen race tussen lezen en schrijven)
      assert.equal(await opslag.wijzigKlant(k.id, { ...KLANT, naam: 'Te laat' }, 1, 'x'), 'versie');
      assert.equal(await opslag.wijzigKlant(9999, { ...KLANT }, 1, 'x'), 'niet-gevonden');
      // tegelijk dezelfde versie: precies één slaagt
      const tegelijk = await Promise.all(['Eerste', 'Tweede'].map((n) => zet(opslag, k.id, { ...KLANT, naam: n, versie: 2 })));
      assert.deepEqual(tegelijk.map((r) => r.status).sort(), [200, 409]);
      assert.equal((await opslag.klant(k.id)).versie, 3);
      // fout in de invoer: 422 met de melding bij het veld
      const fout = await zet(opslag, k.id, { ...KLANT, email: 'twee@@voorbeeld.test', versie: 3 });
      assert.equal(fout.status, 422);
      assert.ok(fout.data.velden.email);
      // onbekende klant: 404
      assert.equal((await zet(opslag, 9999, { ...KLANT, versie: 1 })).status, 404);
    });

    // ---------- Criterium 5, 6 en 7 ----------
    test('verwijderen: alleen zonder facturen; concept en definitief elk een eigen 409 (criterium 6)', async () => {
      const { opslag } = await maak();
      const zonder = await nieuweKlant(opslag, { naam: 'Testklant Zonder' });
      let g = await jsonVan(await vraag(opslag, `/api/beheer/klanten/${zonder.id}`));
      assert.equal(g.data.verwijderen, 'mag');
      assert.deepEqual(g.data.facturen, []);

      const metConcept = await nieuweKlant(opslag, { naam: 'Testklant Concept' });
      const c = await nieuwConcept(opslag, metConcept.id);
      g = await jsonVan(await vraag(opslag, `/api/beheer/klanten/${metConcept.id}`));
      assert.equal(g.data.verwijderen, 'concept');
      let d = await jsonVan(await vraag(opslag, `/api/beheer/klanten/${metConcept.id}`, { methode: 'DELETE' }));
      assert.equal(d.status, 409);
      assert.equal(d.data.fout, MELDING_KLANT.concept);
      assert.equal(d.data.reden, 'concept');
      assert.ok(await opslag.klant(metConcept.id), 'klant met concept blijft');

      const metDef = await nieuweKlant(opslag, { naam: 'Testklant Definitief' });
      await definitief(opslag, await nieuwConcept(opslag, metDef.id));
      await nieuwConcept(opslag, metDef.id); // ook nog een concept: definitief gaat voor
      g = await jsonVan(await vraag(opslag, `/api/beheer/klanten/${metDef.id}`));
      assert.equal(g.data.verwijderen, 'definitief');
      d = await jsonVan(await vraag(opslag, `/api/beheer/klanten/${metDef.id}`, { methode: 'DELETE' }));
      assert.equal(d.status, 409);
      assert.equal(d.data.fout, MELDING_KLANT.definitief);
      assert.equal(d.data.reden, 'definitief');
      assert.ok(await opslag.klant(metDef.id), 'klant met definitieve factuur blijft');

      // concept weg → dan mag de klant weg
      assert.equal((await vraag(opslag, `/api/beheer/facturen/${c.id}`, { methode: 'DELETE' })).status, 200);
      assert.equal((await jsonVan(await vraag(opslag, `/api/beheer/klanten/${metConcept.id}`))).data.verwijderen, 'mag');
      for (const k of [zonder, metConcept]) {
        const weg = await jsonVan(await vraag(opslag, `/api/beheer/klanten/${k.id}`, { methode: 'DELETE' }));
        assert.equal(weg.status, 200);
        assert.equal(await opslag.klant(k.id), null);
        assert.equal((await vraag(opslag, `/api/beheer/klanten/${k.id}`)).status, 404);
      }
      assert.equal((await vraag(opslag, '/api/beheer/klanten/9999', { methode: 'DELETE' })).status, 404);
    });

    test('verwijderen tegelijk met een nieuwe factuur: nooit een factuur bij een verwijderde klant (criterium 6)', async () => {
      const { opslag } = await maak();
      for (let i = 0; i < 12; i++) {
        const k = await nieuweKlant(opslag, { naam: `Testklant Race ${i}` });
        const body = { klant_id: k.id, uitgiftedatum: '2027-01-04', regels: [{ omschrijving: 'Box', aantal: '1', prijs: '35', tarief: 21 }] };
        const verzoeken = [vraag(opslag, '/api/beheer/facturen', { methode: 'POST', body }), vraag(opslag, `/api/beheer/klanten/${k.id}`, { methode: 'DELETE' })];
        if (i % 2) verzoeken.reverse();
        await Promise.all(verzoeken);
        const bestaat = !!(await opslag.klant(k.id));
        const facturen = (await opslag.facturen()).length ? await opslag.facturenVanKlant(k.id) : [];
        if (!bestaat) assert.equal(facturen.length, 0, `ronde ${i}: verwijderde klant zonder facturen`);
        if (facturen.length) assert.ok(bestaat, `ronde ${i}: klant met factuur blijft`);
      }
      // de controle zit in dezelfde DELETE (NOT EXISTS), niet in een aparte vraag ervoor
      assert.match(lees('src/beheer/opslag.js'), /DELETE FROM klanten WHERE id = \?1 AND NOT EXISTS \(SELECT 1 FROM facturen WHERE klant_id = \?1\)/);
    });

    test('vaste kopie: na wijzigen toont een definitieve factuur (ook print) de oude gegevens, een concept de nieuwe (criterium 5 en 7)', async () => {
      const { opslag } = await maak();
      const k = await nieuweKlant(opslag);
      const def = await definitief(opslag, await nieuwConcept(opslag, k.id));
      const con = await nieuwConcept(opslag, k.id);
      const nieuw = await zet(opslag, k.id, { naam: 'Testklant Nieuwe Naam', straat: 'Nieuwstraat 9', postcode: '9999 ZZ', plaats: 'Elders', versie: k.versie });
      assert.equal(nieuw.status, 200, JSON.stringify(nieuw.data));

      const defLees = (await jsonVan(await vraag(opslag, `/api/beheer/facturen/${def.id}`))).data.factuur;
      assert.equal(defLees.klant.naam, 'Testklant Kopie');
      assert.equal(defLees.klant.straat, 'Teststraat 1');
      const defPrint = await (await vraag(opslag, `/beheer/print/${def.id}`)).text();
      assert.match(defPrint, /Testklant Kopie/);
      assert.match(defPrint, /Teststraat 1/);
      assert.doesNotMatch(defPrint, /Testklant Nieuwe Naam|Nieuwstraat 9/);

      const conLees = (await jsonVan(await vraag(opslag, `/api/beheer/facturen/${con.id}`))).data.factuur;
      assert.equal(conLees.klant.naam, 'Testklant Nieuwe Naam');
      const conPrint = await (await vraag(opslag, `/beheer/print/${con.id}`)).text();
      assert.match(conPrint, /Testklant Nieuwe Naam/);
      assert.match(conPrint, /Nieuwstraat 9/);

      // het klantscherm: beide facturen, de definitieve met de naam uit zijn vaste kopie
      const g = (await jsonVan(await vraag(opslag, `/api/beheer/klanten/${k.id}`))).data;
      assert.equal(g.klant.naam, 'Testklant Nieuwe Naam');
      assert.equal(g.facturen.length, 2);
      const fd = g.facturen.find((f) => f.id === def.id);
      const fc = g.facturen.find((f) => f.id === con.id);
      assert.equal(fd.klant_naam, 'Testklant Kopie');
      assert.ok(fd.nummer);
      assert.equal(fd.weergave, 'open');
      assert.equal(fd.totaal, 3500);
      assert.equal(fd.uitgiftedatum, '2027-01-04');
      assert.equal(fc.klant_naam, 'Testklant Nieuwe Naam');
      assert.equal(fc.nummer, null);
      assert.equal(fc.weergave, 'concept');
      // alleen de facturen van deze klant
      const ander = await nieuweKlant(opslag, { naam: 'Testklant Ander' });
      await nieuwConcept(opslag, ander.id);
      assert.equal((await jsonVan(await vraag(opslag, `/api/beheer/klanten/${k.id}`))).data.facturen.length, 2);
      assert.equal((await jsonVan(await vraag(opslag, `/api/beheer/klanten/${ander.id}`))).data.facturen.length, 1);
    });
  });
}

// ---------- Criterium 8: rollen en toegang ----------
describe('klanten: rollen en toegang (criterium 8)', () => {
  const LEES = ['/api/beheer/klanten', '/api/beheer/klanten/1', '/api/beheer/klanten/3'];
  const SCHRIJF = [['POST', '/api/beheer/klanten'], ['PUT', '/api/beheer/klanten/1'], ['PATCH', '/api/beheer/klanten/1'], ['DELETE', '/api/beheer/klanten/1']];

  test('rol lezen: lijst en klant bekijken mag; nieuw, wijzigen en verwijderen 403; niets veranderd', async () => {
    const opslag = maakTestOpslag();
    for (const pad of LEES) assert.equal((await vraag(opslag, pad, { rol: 'lezen' })).status, 200, pad);
    for (const [methode, pad] of SCHRIJF) {
      assert.equal((await vraag(opslag, pad, { methode, body: { ...KLANT, versie: 1 }, rol: 'lezen' })).status, 403, `${methode} ${pad}`);
    }
    assert.equal((await opslag.klanten()).length, TEST_KLANTEN.length);
    assert.equal((await opslag.klant(1)).versie, 1);
  });

  test('zonder geldige inlog: 403 zonder gegevens', async () => {
    const opslag = maakTestOpslag();
    for (const pad of LEES) {
      const res = await vraag(opslag, pad, { rol: null });
      assert.equal(res.status, 403, pad);
      assert.doesNotMatch(await res.text(), /Testklant|Proefklant|voorbeeld\.test|@/, pad);
    }
    for (const [methode, pad] of SCHRIJF) assert.equal((await vraag(opslag, pad, { methode, body: {}, rol: null })).status, 403, `${methode} ${pad}`);
  });

  test('vreemde of geen Origin: 403', async () => {
    const opslag = maakTestOpslag();
    for (const origin of [null, 'https://evil.example', 'https://www.luxmini.nl']) {
      for (const [methode, pad] of SCHRIJF) assert.equal((await vraag(opslag, pad, { methode, body: { ...KLANT, versie: 1 }, origin })).status, 403, `${methode} ${pad} ${origin}`);
    }
    assert.ok(await opslag.klant(1));
  });

  test('zonder BEHEER_DB: 503 "Opslag nog niet ingesteld"', async () => {
    for (const pad of LEES) {
      const res = await vraag(null, pad);
      assert.equal(res.status, 503, pad);
      assert.equal((await res.json()).fout, 'Opslag nog niet ingesteld');
    }
    for (const [methode, pad] of SCHRIJF) assert.equal((await vraag(null, pad, { methode, body: {} })).status, 503, `${methode} ${pad}`);
  });
});

// ---------- Criterium 9: geen gegevens in logs ----------
test('logs: geen naam, adres, e-mail of telefoon van de testklanten tijdens nieuw, wijzigen, 409 en verwijderen (criterium 9)', async () => {
  const regels = [];
  const oud = { log: console.log, warn: console.warn, error: console.error, info: console.info, debug: console.debug, trace: console.trace };
  for (const k of Object.keys(oud)) console[k] = (...a) => regels.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : String(x))).join(' '));
  const GEHEIM = { naam: 'Logklant Fluisterzacht', straat: 'Stiltestraat 55', postcode: '5555 SS', plaats: 'Zwijgdorp', email: 'fluister@voorbeeld.test', telefoon: '06 – 55 55 55 55' };
  const GEHEIM2 = { naam: 'Logklant Nieuwe Stilte', straat: 'Rustlaan 66', postcode: '6666 RR', plaats: 'Kalmstad', email: 'kalm@voorbeeld.test', telefoon: '06 – 66 66 66 66' };
  try {
    for (const [, maak, overslaan] of OPSLAGEN) {
      if (overslaan) continue;
      const { opslag } = await maak();
      const k = (await jsonVan(await vraag(opslag, '/api/beheer/klanten', { methode: 'POST', body: GEHEIM }))).data.klant;
      await vraag(opslag, '/api/beheer/klanten', { methode: 'POST', body: { ...GEHEIM, email: 'fout@@voorbeeld.test' } });
      await zet(opslag, k.id, { ...GEHEIM2, versie: k.versie });
      await zet(opslag, k.id, { ...GEHEIM, versie: k.versie }); // 409
      await zet(opslag, k.id, { ...GEHEIM2, email: 'x@@voorbeeld.test', versie: k.versie + 1 }); // 422
      await vraag(opslag, `/api/beheer/klanten/${k.id}`);
      await vraag(opslag, '/api/beheer/klanten');
      await vraag(opslag, `/api/beheer/klanten/${k.id}`, { methode: 'DELETE', rol: 'lezen' }); // 403
      await vraag(opslag, `/api/beheer/klanten/${k.id}`, { methode: 'DELETE' });
      // een fout in de opslag: alleen een code en de route
      const kapot = { ...opslag, klant: async () => { throw new Error(`${GEHEIM.naam} ${GEHEIM.email}`); } };
      assert.equal((await vraag(kapot, '/api/beheer/klanten/1')).status, 500);
    }
  } finally { Object.assign(console, oud); }
  assert.ok(regels.length >= 1, 'de fout is wel gelogd (met een code)');
  for (const r of regels) {
    for (const geheim of [...Object.values(GEHEIM), ...Object.values(GEHEIM2), 'Fluisterzacht', 'Stilte', '5555', '6666']) {
      assert.ok(!r.includes(geheim), `log bevat "${geheim}": ${r}`);
    }
    assert.match(r, /^beheer: [a-z-]+ \/[a-z/:]+$/, `alleen code en route: ${r}`);
  }
});

// ---------- Criterium 11: testopslag ----------
test('testopslag: minstens acht verzonnen klanten op voorbeeld.test, in alle varianten (criterium 11)', async () => {
  const opslag = maakTestOpslag();
  const klanten = await opslag.klanten();
  assert.ok(klanten.length >= 8, `${klanten.length} klanten`);
  for (const k of klanten) if (k.email) assert.match(k.email, /@voorbeeld\.test$/, k.naam);
  const facturenVan = async (k) => opslag.facturenVanKlant(k.id);
  const varianten = { geen: 0, concept: 0, definitief: 0, verzend: 0, zonderAdres: 0 };
  for (const k of klanten) {
    const f = await facturenVan(k);
    if (!f.length) varianten.geen++;
    else if (f.some((x) => x.status === 'definitief')) varianten.definitief++;
    else varianten.concept++;
    if (k.verzend_straat) varianten.verzend++;
    if (!k.straat && !k.postcode && !k.plaats) varianten.zonderAdres++;
  }
  for (const [v, n] of Object.entries(varianten)) assert.ok(n >= 1, `variant ${v}`);
  // een verzendadres zonder facturen, en een e-mailadres van 54 tekens zonder spatie (K-O17)
  assert.ok((await Promise.all(klanten.filter((k) => k.verzend_straat).map(facturenVan))).some((f) => !f.length));
  assert.ok(klanten.some((k) => k.email.length >= 54 && !/\s/.test(k.email)));
  // de facturen in de testopslag zijn niet veranderd (andere tests tellen ze)
  assert.equal((await opslag.facturen()).length, 3);
});

// ---------- Criterium 2: zoeken en sorteren ----------
test('zoeken negeert hoofdletters en spaties, op naam, e-mail, plaats, postcode en telefoon; sorteren zonder hoofdletters (criterium 2)', () => {
  const k = { id: 1, naam: 'Testklant de Vries', email: 'vries@voorbeeld.test', plaats: 'Verzinstad', postcode: '5678 EF', telefoon: '06 – 12 34 56 78' };
  for (const q of ['DE VRIES', 'devries', 'VRIES@VOORBEELD', 'verzin stad', '5678ef', '5678 EF', '12 34', '0612345678', '']) assert.equal(klantPast(k, q), true, q);
  for (const q of ['jansen', '9999', 'x@y']) assert.equal(klantPast(k, q), false, q);
  const lijst = [{ id: 1, naam: 'Testklant' }, { id: 2, naam: 'aagje' }, { id: 3, naam: 'Bert' }, { id: 4, naam: 'bert' }];
  assert.deepEqual(lijst.slice().sort(opNaam).map((x) => x.id), [2, 3, 4, 1]);
});

// ---------- Criterium 3: één klantformulier ----------
test('één klantformulier: de velden staan alleen in klantformulier.js en beide schermen gebruiken het (criterium 3)', () => {
  assert.deepEqual(KLANTVELDEN.map(([k]) => k), ['naam', 'straat', 'postcode', 'plaats', 'land', 'email', 'telefoon']);
  assert.deepEqual(VERZENDVELDEN.map(([k]) => k), ['verzend_straat', 'verzend_postcode', 'verzend_plaats', 'verzend_land']);
  const facturen = lees('public/beheer/facturen.js');
  const klanten = lees('public/beheer/klanten.js');
  for (const [bestand, t] of [['facturen.js', facturen], ['klanten.js', klanten]]) {
    assert.match(t, /import \{[^}]*klantVelden[^}]*klantUitVelden[^}]*\} from '\.\/klantformulier\.js'/, bestand);
    assert.doesNotMatch(t, /shipping address-line1|Verzendadres is anders|E-mail \(optioneel\)|const KLANTVELDEN|const VERZENDVELDEN/, `${bestand}: geen tweede kopie`);
  }
  // geen gegevens in logs vanuit het scherm, en alleen de eigen API (via facturen.js)
  assert.doesNotMatch(klanten + lees('public/beheer/klantformulier.js'), /console\.|fetch\(|innerHTML|mailto:/);
});
