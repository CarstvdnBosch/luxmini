// Beheer: contacten importeren uit de Wix-CSV (brief 2026-12-30-beheer-klanten, K2).
// CSV lezen (criterium 3), velden overzetten (4), standaard uit en niet te kiezen (6), alles of niets opslaan in één batch met
// NOT EXISTS (7), rollen en toegang (8), geen gegevens in logs (9) en de VERZONNEN fixture (10).
// Opslaan draait op de echte SQL van de migraties (node:sqlite) én op de geheugenopslag van de testmodus. Alle gegevens zijn verzonnen.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { behandelBeheer } from '../src/beheer/api.js';
import { maakD1Opslag } from '../src/beheer/opslag.js';
import { MAX } from '../src/beheer/factuur.js';
import { adressenUitRollen } from '../src/beheer/toegang.js';
import { isWixTestcontact } from '../public/beheer/klanten-import-lezen.js';
import { MAX_KLANTEN_IMPORT, MAX_BODY_KLANTEN, eigenAdressenLijst } from '../src/beheer/klanten-import-api.js';
import { maakTestOpslag, TEST_INSTELLINGEN, TEST_KLANTEN } from '../scripts/beheer-testopslag.mjs';
import {
  leesCsv, leesContacten, zetOm, kolommen, telling, schoonTelefoon, schoonLand, MAX_KLANT, MAX_CSV, MAX_KLANTEN, VERPLICHT, REDEN,
} from '../public/beheer/klanten-import-lezen.js';

const lees = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const BASIS = 'https://luxmini.nl';
const FIXTURE = lees('tests/fixtures/wix-contacten-voorbeeld.csv');
const VERWACHT = JSON.parse(lees('tests/fixtures/wix-contacten-voorbeeld.json'));
// V2: de letterlijke kopregel van de Wix-export (zonder inhoud)
const KOPREGEL = '\uFEFFVoornaam,Achternaam,E-mail 1,Telefoon 1,Adres 1 - type,Adres 1 - straat,Adres 1 - stad,Adres 1 - provincie/regio,Adres 1 - postcode,Adres 1 - land,Adres 2 - type,Adres 2 - straat,Adres 2 - stad,Adres 2 - provincie/regio,Adres 2 - postcode,Adres 2 - land,Adres 3 - type,Adres 3 - provincie/regio,Adres 3 - postcode,Adres 3 - land,Adres 4 - type,Adres 4 - straat,Adres 4 - stad,Adres 4 - provincie/regio,Adres 4 - postcode,Adres 4 - land,Labels,Gemaakt op (UTC+0),Status e-mailabonnee,Status sms-abonnee,Laatste activiteit,Datum laatste activiteit (UTC+0),Bron,Taal';
const EIGEN_TEST = ['schrijver@voorbeeld.test', 'meekijker@voorbeeld.test'];
const BESTAAND_TEST = TEST_KLANTEN.map((k) => k.email).filter(Boolean);

// ---------- D1 op node:sqlite met de echte migraties (zoals tests/beheer-klanten.test.js) ----------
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
const OPSLAGEN = [
  ['D1 (node:sqlite, echte migraties)', async () => {
    const { d1 } = maakD1();
    const opslag = maakD1Opslag(d1);
    await opslag.bewaarInstellingen({ ...TEST_INSTELLINGEN }, 'schrijver@voorbeeld.test');
    await opslag.nieuweKlant({ ...TEST_KLANTEN[0] }, 'x'); // jansen@voorbeeld.test
    return opslag;
  }, zonderSqlite],
  ['geheugenopslag (testmodus)', async () => {
    const opslag = maakTestOpslag({ leeg: true });
    await opslag.bewaarInstellingen({ ...TEST_INSTELLINGEN }, 'x');
    await opslag.nieuweKlant({ ...TEST_KLANTEN[0] }, 'x');
    return opslag;
  }, false],
];

const WIE = { schrijven: { email: 'schrijver@voorbeeld.test', rol: 'schrijven' }, lezen: { email: 'meekijker@voorbeeld.test', rol: 'lezen' } };
const assets = { fetch: async () => new Response('beheer', { status: 200 }) };
function vraag(opslag, pad, { methode = 'GET', body, ruw, rol = 'schrijven', origin = BASIS } = {}) {
  const headers = {};
  if (body !== undefined || ruw !== undefined) headers['Content-Type'] = 'application/json';
  if (origin) headers.Origin = origin;
  const request = new Request(BASIS + pad, { method: methode, headers, body: ruw !== undefined ? ruw : body === undefined ? undefined : JSON.stringify(body) });
  return behandelBeheer(request, { wieIsHet: async () => (rol ? WIE[rol] : null), opslag, assets, eigenAdressen: () => EIGEN_TEST });
}
async function jsonVan(res) { return { status: res.status, data: await res.json() }; }
const nep = (n, extra = {}) => ({ naam: `Proefimport ${n}`, email: `import${n}@voorbeeld.test`, telefoon: '+31 6 0000 0000', straat: `Nepweg ${n}`, postcode: '1234 AB', plaats: 'Testdorp', land: 'Nederland', ...extra });
const importeer = (opslag, klanten, opties = {}) => vraag(opslag, '/api/beheer/klanten/import', { methode: 'POST', body: { klanten }, ...opties });

// =====================================================================
// Criterium 10: de fixture is VERZONNEN
// =====================================================================
describe('fixture (criterium 10)', () => {
  test('heeft de letterlijke kopregel van de Wix-export (V2), met BOM', () => {
    assert.equal(FIXTURE.split('\n')[0], KOPREGEL);
  });
  test('bevat alleen e-mailadressen op voorbeeld.test en het Wix-testadres, en geen IBAN', () => {
    for (const [naam, tekst] of [['csv', FIXTURE], ['json', lees('tests/fixtures/wix-contacten-voorbeeld.json')]]) {
      const adressen = [...tekst.matchAll(/[^\s,;"'<>()[\]{}]+@[^\s,;"'<>()[\]{}]+/g)].map((m) => m[0].replace(/\.+$/, ''));
      assert.ok(adressen.length >= 10, `${naam}: adressen gevonden`);
      for (const a of adressen) {
        assert.ok(/@voorbeeld\.test$/i.test(a) || a.toLowerCase() === 'voorbeeld@mijnwebsite.com', `${naam}: ander e-mailadres in de fixture: ${a}`);
      }
      assert.doesNotMatch(tekst, /\b[A-Z]{2}[0-9]{2} ?[A-Z]{4}(?: ?[0-9]{2,4}){2,}/, `${naam}: IBAN-patroon`);
      assert.doesNotMatch(tekst, /gmail|hotmail|outlook|ziggo|kpnmail|live\.nl|icloud/i, `${naam}: geen echt maildomein`);
    }
  });
  test('alle telefoonnummers komen uit de nepreeks +31 6 0000 00xx', () => {
    for (const c of VERWACHT.contacten) if (c.klant.telefoon) assert.match(c.klant.telefoon.replace(/[^0-9+]/g, ''), /^\+310?6000000\d\d$/, c.klant.telefoon);
  });
  test('bevat elk lastig geval uit de brief', () => {
    assert.match(FIXTURE, /'\+31/, "'+31…");
    assert.match(FIXTURE, /"[^"]*,\n[^"]*"/, 'komma en regeleinde tussen aanhalingstekens');
    assert.match(FIXTURE, /\n=/, 'waarde die met = begint');
    for (const bron of ['Websiteleden', 'Formulierinzending', 'Wix Stores']) assert.ok(FIXTURE.includes(bron), bron);
    const redenen = VERWACHT.contacten.map((c) => c.reden);
    for (const r of [REDEN.eigen, REDEN.test, REDEN.geenNaam, REDEN.niets, REDEN.bestaat, REDEN.hoger]) assert.ok(redenen.includes(r), r);
  });
  test('alleen deze CSV mag in de repository (.gitignore)', () => {
    const gi = lees('.gitignore').split('\n').map((r) => r.trim());
    assert.ok(gi.includes('*.csv'));
    assert.ok(gi.includes('!tests/fixtures/wix-contacten-voorbeeld.csv'));
    assert.equal(gi.filter((r) => r.startsWith('!') && /\.csv$/.test(r)).length, 1, 'één uitzondering');
  });
});

// =====================================================================
// Criterium 3, 4, 6: lezen, overzetten, standaard uit
// =====================================================================
describe('lezen en overzetten (criterium 3, 4, 6)', () => {
  test('de fixture geeft precies de met de hand opgestelde uitkomst', () => {
    const uit = leesContacten(FIXTURE, { bestaand: BESTAAND_TEST, eigen: EIGEN_TEST });
    assert.equal(uit.soort, 'contacten');
    assert.deepEqual(uit.contacten, VERWACHT.contacten);
    assert.deepEqual(telling(uit.contacten), VERWACHT.telling);
  });
  test('CSV: BOM of niet, CRLF, LF en CR, aanhalingstekens met "" en regeleinden, puntkomma', () => {
    const verwacht = [['a', 'b'], ['1', 'x, "y"\nz']];
    for (const t of ['a,b\n1,"x, ""y""\nz"\n', '\uFEFFa,b\r\n1,"x, ""y""\nz"\r\n', 'a,b\r1,"x, ""y""\nz"', 'a;b\n1;"x, ""y""\nz"\n\n']) {
      assert.deepEqual(leesCsv(t), verwacht, JSON.stringify(t));
    }
    assert.deepEqual(leesCsv('a,b,\n1,,\n'), [['a', 'b', ''], ['1', '', '']]);
    assert.deepEqual(leesCsv(''), []);
  });
  test('kolommen op naam van de kop, niet op plek; hoofdletters en spaties tellen niet', () => {
    const rijen = leesCsv(FIXTURE);
    const kop = rijen[0];
    const volgorde = kop.map((_, i) => i).reverse();
    const omgedraaid = rijen.map((r) => volgorde.map((i) => `"${(r[i] || '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = leesContacten(FIXTURE, { bestaand: BESTAAND_TEST, eigen: EIGEN_TEST });
    const b = leesContacten(omgedraaid, { bestaand: BESTAAND_TEST, eigen: EIGEN_TEST });
    assert.deepEqual(b.contacten, a.contacten);
    const anders = 'VOORNAAM ; achternaam;e-mail  1;Adres 1 – Type;adres 1-straat\nTest;Persoon;t@voorbeeld.test;BILLING;Nepweg 1\n';
    const c = leesContacten(anders).contacten[0];
    assert.equal(c.klant.naam, 'Test Persoon');
    assert.equal(c.klant.straat, 'Nepweg 1');
  });
  test('geen Wix-export: de ontbrekende kolommen en verder niets', () => {
    assert.deepEqual(leesContacten('Naam,Email\nA,a@voorbeeld.test\n'), { soort: 'geen-wix', ontbreekt: VERPLICHT });
    assert.deepEqual(leesContacten('Voornaam,Achternaam\nA,B\n'), { soort: 'geen-wix', ontbreekt: ['E-mail 1'] });
    assert.deepEqual(leesContacten(''), { soort: 'geen-wix', ontbreekt: VERPLICHT });
    assert.deepEqual(leesContacten('\uFEFFVoornaam,Achternaam,E-mail 1\n'), { soort: 'leeg' });
    assert.deepEqual(kolommen(['Voornaam', 'Achternaam', 'E-mail 1']).ontbreekt, []);
  });
  test(`meer dan ${MAX_KLANTEN} contacten: niet gelezen`, () => {
    const t = 'Voornaam,Achternaam,E-mail 1\n' + Array.from({ length: MAX_KLANTEN + 1 }, (_, i) => `A,B,a${i}@voorbeeld.test`).join('\n');
    assert.deepEqual(leesContacten(t), { soort: 'te-veel', aantal: MAX_KLANTEN + 1 });
    assert.equal(MAX_CSV, 1024 * 1024);
  });
  const rij = (velden) => (naam) => velden[naam] ?? '';
  test('naam: voornaam + achternaam zonder dubbele spaties, anders het e-mailadres', () => {
    assert.equal(zetOm(rij({ Voornaam: '  Proef ', Achternaam: ' van  der   Test ' })).klant.naam, 'Proef van der Test');
    const z = zetOm(rij({ 'E-mail 1': ' Leeg@Voorbeeld.test ' }));
    assert.equal(z.klant.naam, 'Leeg@Voorbeeld.test');
    assert.equal(z.naam_leeg, true);
    assert.equal(z.email_sleutel, 'leeg@voorbeeld.test');
  });
  test("telefoon: één apostrof weg, alleen cijfers, +, spatie, - en haakjes; niet omgezet", () => {
    assert.equal(schoonTelefoon("'+31 6 0000 0001"), '+31 6 0000 0001');
    assert.equal(schoonTelefoon("  '+31-6-(0000)0001 tel. "), '+31-6-(0000)0001');
    assert.equal(schoonTelefoon('06.0000.0001'), '0600000001');
    const lang = zetOm(rij({ Voornaam: 'A', 'Telefoon 1': '+31 6 0000 0001 / +31 6 0000 0002 / thuis' }));
    assert.equal(lang.klant.telefoon.length <= MAX.telefoon, true);
    assert.ok(lang.meldingen.includes('telefoonnummer ingekort tot 30 tekens'));
  });
  test('land: leeg, NL en Nederland → Nederland; de rest blijft', () => {
    for (const l of ['', 'NL', 'nl', 'Nederland', ' nederland ']) assert.equal(schoonLand(l), 'Nederland');
    assert.equal(schoonLand('België'), 'België');
    assert.equal(schoonLand('BE'), 'BE');
  });
  test('adressen: BILLING = factuuradres, SHIPPING = verzendadres, alleen SHIPPING = factuuradres, gelijk = leeg, zonder type als BILLING ontbreekt', () => {
    const a = (n, type, straat, stad = 'Testdorp', pc = '1234AB') => ({ [`Adres ${n} - type`]: type, [`Adres ${n} - straat`]: straat, [`Adres ${n} - stad`]: stad, [`Adres ${n} - postcode`]: pc });
    let z = zetOm(rij({ Voornaam: 'A', ...a(1, 'SHIPPING', 'Verzendweg 1') }));
    assert.equal(z.klant.straat, 'Verzendweg 1');
    assert.equal(z.klant.verzend_straat, '');
    assert.equal(z.klant.postcode, '1234 AB');
    z = zetOm(rij({ Voornaam: 'A', ...a(1, '', 'Zondertype 1'), ...a(2, 'SHIPPING', 'Verzendweg 2') }));
    assert.equal(z.klant.straat, 'Zondertype 1');
    assert.equal(z.klant.verzend_straat, 'Verzendweg 2');
    assert.deepEqual(z.meldingen, []);
    z = zetOm(rij({ Voornaam: 'A', ...a(1, 'billing', 'Rekeningweg 1'), ...a(2, 'shipping', 'rekeningweg 1') }));
    assert.equal(z.klant.verzend_straat, '', 'gelijk (hoofdletters tellen niet) = geen apart verzendadres');
    z = zetOm(rij({ Voornaam: 'A', ...a(1, 'BILLING', 'Een 1'), ...a(2, 'BILLING', 'Twee 2'), ...a(4, 'SHIPPING', 'Vier 4'), 'Adres 3 - type': 'BILLING', 'Adres 3 - land': 'Nederland' }));
    assert.equal(z.klant.straat, 'Een 1');
    assert.equal(z.klant.verzend_straat, 'Vier 4');
    assert.deepEqual(z.meldingen, ['adres 3 zonder straat niet overgenomen', '1 ander adres niet overgenomen']);
    z = zetOm(rij({ Voornaam: 'A' }));
    assert.equal(z.klant.land, 'Nederland');
    assert.equal(z.klant.straat, '');
  });
  test('postcode in het plaatsveld wordt eruit gehaald; postcode in het postcodeveld wordt 1234 AB', () => {
    const z = zetOm(rij({ Voornaam: 'A', 'Adres 1 - type': 'BILLING', 'Adres 1 - straat': 'Nepweg 1', 'Adres 1 - stad': '1234ab Nep Dorp' }));
    assert.equal(z.klant.postcode, '1234 AB');
    assert.equal(z.klant.plaats, 'Nep Dorp');
    const y = zetOm(rij({ Voornaam: 'A', 'Adres 1 - type': 'BILLING', 'Adres 1 - straat': 'Nepweg 1', 'Adres 1 - stad': '1234ab Nep', 'Adres 1 - postcode': '5678cd' }));
    assert.equal(y.klant.postcode, '5678 CD');
    assert.equal(y.klant.plaats, '1234ab Nep', 'met een andere postcode in het postcodeveld blijft de plaats zoals hij is');
    assert.deepEqual(y.meldingen, ['adres 1: de plaats begint met een andere postcode; kijk het adres na']);
    const x = zetOm(rij({ Voornaam: 'A', 'Adres 1 - type': 'BILLING', 'Adres 1 - straat': 'Nepweg 1', 'Adres 1 - stad': '5678 cd Nep', 'Adres 1 - postcode': '5678CD' }));
    assert.equal(x.klant.postcode, '5678 CD');
    assert.equal(x.klant.plaats, 'Nep', 'dezelfde postcode vooraan in de plaats gaat eruit');
    assert.deepEqual(x.meldingen, ['adres 1: postcode uit het plaatsveld gehaald']);
  });
  test('elke waarde wordt ingekort tot MAX uit factuur.js, met een melding', () => {
    for (const [k, v] of Object.entries(MAX_KLANT)) assert.equal(v, MAX[k], `MAX ${k} gelijk aan de Worker`);
    const z = zetOm(rij({ Voornaam: 'X'.repeat(130), 'Adres 1 - type': 'BILLING', 'Adres 1 - straat': 'S'.repeat(125), 'Adres 1 - stad': 'P'.repeat(90) }));
    assert.equal(z.klant.naam.length, 120);
    assert.equal(z.klant.straat.length, 120);
    assert.equal(z.klant.plaats.length, 80);
    assert.deepEqual(z.meldingen, ['naam ingekort tot 120 tekens', 'straat ingekort tot 120 tekens', 'plaats ingekort tot 80 tekens']);
  });
  test('waarden die met =, +, - of @ beginnen blijven gewone tekst', () => {
    const z = zetOm(rij({ Voornaam: '=SOM(A1)', Achternaam: '@test', 'Adres 1 - straat': '-1 weg', 'Adres 1 - type': 'BILLING', 'Adres 1 - stad': '+plaats' }));
    assert.equal(z.klant.naam, '=SOM(A1) @test');
    assert.equal(z.klant.straat, '-1 weg');
    assert.equal(z.klant.plaats, '+plaats');
  });
  test('testcontact van Wix: het voorbeelddomein van Wix', () => {
    assert.equal(isWixTestcontact(['voorbeeld', 'mijnwebsite.com'].join('@')), true);
    assert.equal(isWixTestcontact('Voorbeeld@MijnWebsite.com'), true);
    assert.equal(isWixTestcontact('iemand@voorbeeld.test'), false);
    assert.equal(isWixTestcontact('iemand@nietmijnwebsite.com'), false);
  });
  test('eigen adressen herkennen zonder hoofdlettergevoeligheid; dubbel met een bestaande klant gaat voor', () => {
    const t = 'Voornaam,Achternaam,E-mail 1\nA,B,EIGEN@voorbeeld.test\nC,D,Jansen@Voorbeeld.Test\n';
    const [a, b] = leesContacten(t, { eigen: ['eigen@voorbeeld.test', 'jansen@voorbeeld.test'], bestaand: ['JANSEN@voorbeeld.test'] }).contacten;
    assert.deepEqual([a.kiesbaar, a.gekozen, a.reden], [true, false, REDEN.eigen]);
    assert.deepEqual([b.kiesbaar, b.gekozen, b.reden], [false, false, REDEN.bestaat]);
  });
});

// =====================================================================
// Criterium 7 en 8: opslaan, rollen en toegang
// =====================================================================
for (const [soort, maak, skip] of OPSLAGEN) {
  describe(`opslaan: ${soort} (criterium 7)`, { skip }, () => {
    test('alles in één keer; het antwoord geeft aangemaakt en overgeslagen; dezelfde import nog eens = 0 nieuw', async () => {
      const opslag = await maak();
      const lijst = [nep(1), nep(2), nep(3, { email: '' }), nep(4, { email: 'JANSEN@voorbeeld.test' })];
      let r = await jsonVan(await importeer(opslag, lijst));
      assert.equal(r.status, 201);
      assert.deepEqual(r.data, { aangemaakt: 3, overgeslagen: 1 });
      assert.equal((await opslag.klanten()).length, 4);
      r = await jsonVan(await importeer(opslag, lijst.filter((k) => k.email)));
      assert.deepEqual(r.data, { aangemaakt: 0, overgeslagen: 3 });
      assert.equal((await opslag.klanten()).length, 4);
      const k = (await opslag.klanten()).find((x) => x.naam === 'Proefimport 1');
      assert.equal(k.versie, 1);
      assert.equal(k.telefoon, '+31 6 0000 0000');
    });
    test('een fout in contact 3 van 5 slaat er 0 op; 422 met index en veld', async () => {
      const opslag = await maak();
      const lijst = [nep(1), nep(2), nep(3, { email: 'kapot adres@voorbeeld.test' }), nep(4), nep(5)];
      const r = await jsonVan(await importeer(opslag, lijst));
      assert.equal(r.status, 422);
      assert.equal(r.data.contacten.length, 1);
      assert.equal(r.data.contacten[0].index, 2);
      assert.ok(r.data.contacten[0].velden.email);
      assert.match(r.data.fout, /niets opgeslagen/);
      assert.equal((await opslag.klanten()).length, 1);
    });
    test('dubbel e-mailadres in dezelfde import: één keer opgeslagen', async () => {
      const opslag = await maak();
      const r = await jsonVan(await importeer(opslag, [nep(1), nep(2, { email: 'IMPORT1@voorbeeld.test' })]));
      assert.deepEqual(r.data, { aangemaakt: 1, overgeslagen: 1 });
    });
    test('twee imports tegelijk (Promise.all) maken geen dubbelen', async () => {
      const opslag = await maak();
      const lijst = Array.from({ length: 20 }, (_, i) => nep(i + 1));
      const [a, b] = await Promise.all([importeer(opslag, lijst).then(jsonVan), importeer(opslag, lijst.slice().reverse()).then(jsonVan)]);
      assert.equal(a.status, 201);
      assert.equal(b.status, 201);
      assert.equal(a.data.aangemaakt + b.data.aangemaakt, 20);
      const emails = (await opslag.klanten()).map((k) => k.email.toLowerCase()).filter(Boolean);
      assert.equal(emails.length, new Set(emails).size, 'geen dubbele e-mailadressen');
      assert.equal(emails.length, 21);
    });
    test('grenzen: leeg, meer dan 500, body groter dan 1 MB, geen JSON', async () => {
      const opslag = await maak();
      assert.equal((await importeer(opslag, [])).status, 422);
      assert.equal((await importeer(opslag, Array.from({ length: MAX_KLANTEN_IMPORT + 1 }, (_, i) => nep(i)))).status, 422);
      const groot = JSON.stringify({ klanten: [nep(1, { naam: 'x'.repeat(MAX_BODY_KLANTEN) })] });
      assert.equal((await vraag(opslag, '/api/beheer/klanten/import', { methode: 'POST', ruw: groot })).status, 413);
      assert.equal((await vraag(opslag, '/api/beheer/klanten/import', { methode: 'POST', ruw: '{kapot' })).status, 400);
      assert.equal((await vraag(opslag, '/api/beheer/klanten/import', { methode: 'POST', body: { klanten: 'x' } })).status, 422);
      assert.equal((await opslag.klanten()).length, 1);
      // 500 mag wel
      assert.equal((await importeer(opslag, Array.from({ length: MAX_KLANTEN_IMPORT }, (_, i) => nep(i)))).status, 201);
    });
    test('"import" wordt nooit als id van een klant gelezen; alleen POST', async () => {
      const opslag = await maak();
      assert.equal((await vraag(opslag, '/api/beheer/klanten/import')).status, 405);
      assert.equal((await vraag(opslag, '/api/beheer/klanten/import', { methode: 'PUT', body: {} })).status, 405);
      assert.equal((await vraag(opslag, '/api/beheer/klanten/import/', { methode: 'POST', body: { klanten: [nep(1)] } })).status, 201);
    });
    test('rollen en toegang (criterium 8): lezen 403, geen inlog 403 zonder gegevens, vreemde Origin 403', async () => {
      const opslag = await maak();
      for (const opties of [{ rol: 'lezen' }, { rol: null }, { origin: 'https://ander.voorbeeld.test' }, { origin: null }]) {
        const res = await importeer(opslag, [nep(1)], opties);
        assert.equal(res.status, 403, JSON.stringify(opties));
        assert.doesNotMatch(await res.text(), /Proefimport|voorbeeld\.test/);
      }
      assert.equal((await opslag.klanten()).length, 1);
      assert.equal((await vraag(opslag, '/api/beheer/klanten/eigen-adressen', { rol: 'lezen' })).status, 403);
      assert.equal((await vraag(opslag, '/api/beheer/klanten/eigen-adressen', { rol: null })).status, 403);
    });
    test('eigen adressen: info.luxmini@gmail.com, Instellingen en de rollen; alleen GET', async () => {
      const opslag = await maak();
      const r = await jsonVan(await vraag(opslag, '/api/beheer/klanten/eigen-adressen'));
      assert.equal(r.status, 200);
      assert.deepEqual(r.data.adressen.sort(), ['facturen@voorbeeld.test', ...EIGEN_TEST].sort());
      assert.equal((await vraag(opslag, '/api/beheer/klanten/eigen-adressen', { methode: 'POST', body: {} })).status, 405);
    });
  });
}

describe('zonder opslag en eigen adressen (criterium 8, V5)', () => {
  test('zonder BEHEER_DB: 503', async () => {
    assert.equal((await importeer(null, [nep(1)])).status, 503);
    assert.equal((await vraag(null, '/api/beheer/klanten/eigen-adressen')).status, 503);
  });
  test('adressenUitRollen: alle adressen uit BEHEER_ROLLEN, klein en zonder dubbelen; ongeldig = []', () => {
    const rollen = JSON.stringify({ schrijven: ['Een@Voorbeeld.test', 'twee@voorbeeld.test'], lezen: ['een@voorbeeld.test', 'geen-adres', 3] });
    assert.deepEqual(adressenUitRollen(rollen), ['een@voorbeeld.test', 'twee@voorbeeld.test']);
    assert.deepEqual(adressenUitRollen('{kapot'), []);
    assert.deepEqual(adressenUitRollen(undefined), []);
    assert.deepEqual(eigenAdressenLijst(['A@voorbeeld.test', ' a@voorbeeld.test', 'geen'], 'B@voorbeeld.test'), ['a@voorbeeld.test', 'b@voorbeeld.test']);
    // de Worker geeft het mailadres van LUX mini (ONTVANGER) mee, naast de rollen; nooit een adres in de code
    const worker = lees('src/worker.js');
    assert.match(worker, /eigenAdressen: \(\) => \[env\.ONTVANGER, \.\.\.adressenUitRollen\(env\.BEHEER_ROLLEN\)\]/);
  });
  test('geen persoonlijke e-mailadressen in de code van de import (V5)', () => {
    const toegestaan = new Set();
    const bestanden = ['src/beheer/klanten-import-api.js', 'src/beheer/toegang.js', 'src/worker.js', 'src/beheer/api.js',
      'public/beheer/klanten-import.js', 'public/beheer/klanten-import-lezen.js', 'public/beheer/klanten.js', 'public/beheer/facturen.js'];
    for (const f of bestanden) {
      for (const m of lees(f).matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) assert.ok(toegestaan.has(m[0].toLowerCase()), `${f}: ${m[0]}`);
    }
  });
  test('alleen de verzonnen fixture is een CSV in de repository', () => {
    const csv = [];
    const loop = (map) => {
      for (const d of readdirSync(new URL('../' + map, import.meta.url), { withFileTypes: true })) {
        if (d.isDirectory()) { if (!['node_modules', '.git', 'rapport', 'test-results'].includes(d.name)) loop(`${map}/${d.name}`); } else if (/\.csv$/i.test(d.name)) csv.push(`${map}/${d.name}`);
      }
    };
    for (const m of ['src', 'public', 'tests', 'docs', 'migrations', 'scripts']) loop(m);
    assert.deepEqual(csv, ['tests/fixtures/wix-contacten-voorbeeld.csv']);
  });
});

// =====================================================================
// Criterium 9: geen gegevens in logs
// =====================================================================
test('geen naam, adres, e-mail of telefoon in de logs tijdens lezen, voorvertoning en opslaan (criterium 9)', async () => {
  const regels = [];
  const oud = {};
  for (const m of ['log', 'info', 'warn', 'error', 'debug']) { oud[m] = console[m]; console[m] = (...a) => regels.push(a.map(String).join(' ')); }
  try {
    const opslag = maakTestOpslag({ leeg: true });
    const uit = leesContacten(FIXTURE, { bestaand: [], eigen: EIGEN_TEST });
    telling(uit.contacten);
    const gekozen = uit.contacten.filter((c) => c.kiesbaar).map((c) => c.klant);
    assert.equal((await importeer(opslag, gekozen)).status, 201);
    assert.equal((await importeer(opslag, [nep(1, { email: 'kapot adres@voorbeeld.test' })])).status, 422);
    await importeer(opslag, [nep(1)], { rol: 'lezen' });
    // een kapotte opslag: de fout wordt gelogd, maar alleen met een code
    await importeer({ ...opslag, importeerKlanten: async () => { throw new Error('Proef Eerste eerste@voorbeeld.test'); } }, [nep(2)]);
  } finally { for (const m of Object.keys(oud)) console[m] = oud[m]; }
  const geheim = VERWACHT.contacten.flatMap((c) => [c.klant.naam, c.klant.email, c.klant.telefoon, c.klant.straat, c.klant.plaats]).filter((x) => x && x.length > 3);
  for (const r of regels) {
    for (const g of [...geheim, 'Proefimport', 'Nepweg', 'voorbeeld.test']) assert.ok(!r.includes(g), `log bevat "${g}": ${r}`);
  }
  assert.ok(regels.length >= 1, 'de serverfout is gelogd (met een code)');
});
