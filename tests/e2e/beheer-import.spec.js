// Beheer S5: boekjaar importeren uit de Excel in testmodus (scripts/serveer.mjs; brief 2026-11-07-beheer-administratie, S5
// criteria 2–6 en 9; Ontwerprichting S5 punt 1–5; O15, O18, O20–O22, O32, O42–O48). Met de VERZONNEN fixture
// (tests/fixtures/administratie-voorbeeld.xlsx, jaar 2024: bestaat niet in de testopslag) en kopieën die hier met
// scripts/maak-fixture.mjs worden opgebouwd (ander jaar, rijen die niet kloppen, afwijkende indeling). Elke test heeft een eigen
// opslag (x-testsessie). De axe-toetsen van deze schermen staan in beheer-toegankelijkheid.spec.js.
import { test, expect, wachtOpRust } from './hulp.js';
import { fixtureModel, bouwXlsx, FIXTURE, metJaar, metAfwijkingen, metAndereIndeling, bestand } from './import-hulp.js';

const uniek = () => `e2e-imp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const MOBIEL = ['mobiel', 'iphone'];
const J = new Date().getFullYear();
const LET_OP = 'Let op: de import is nog niet getest met je echte Excel. Bekijk de eerste keer alleen de voorvertoning en sla nog niets op. Klopt er iets niet? Geef Carst dan door wat het scherm laat zien, zonder bedragen of omschrijvingen.';

async function open(page, pad = '/beheer#import', { rol = 'schrijven', opslag, sessie = uniek() } = {}) {
  await page.setExtraHTTPHeaders({ 'x-testrol': rol, 'x-testsessie': sessie, ...(opslag ? { 'x-testopslag': opslag } : {}) });
  await page.goto('about:blank');
  await page.goto(pad);
  await wachtOpRust(page);
  return sessie;
}
const paneel = (page) => page.locator('#paneel-overzicht');
const geenHorizontaalScrollen = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const inBeeld = async (loc, page) => { const b = await loc.boundingBox(); const v = page.viewportSize(); return !!b && b.y >= 0 && b.y + b.height <= v.height + 1 && b.x >= 0 && b.x + b.width <= v.width + 1; };
async function tikdoelen(page, sel = '#paneel-overzicht') {
  return page.evaluate((s) => [...document.querySelectorAll(`${s} a[href], ${s} button, ${s} input, ${s} select`)]
    .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
    .filter((e) => { const r = e.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; })
    .filter((e) => e.type !== 'checkbox') // het vinkje: het label eromheen is het tikdoel (≥ 44 px, zoals bij Facturen)
    .map((e) => `${e.tagName} ${e.textContent.trim().slice(0, 30)}`), sel);
}
async function kies(page, buffer, naam) {
  await paneel(page).getByLabel('Excel-bestand (.xlsx)').setInputFiles(bestand(buffer, naam));
  await paneel(page).getByRole('button', { name: 'Bekijk de voorvertoning' }).click();
}

// ---------- Plek (punt 1; O42, O32) ----------
test.describe('plek van de import', () => {
  test('rol schrijven: "Importeer uit Excel" in Boekjaren → #import met de kop in focus (O42)', async ({ page }) => {
    await open(page, '/beheer#overzicht');
    const p = paneel(page);
    const knop = p.locator('.boekjaren-blok .acties').getByRole('link', { name: 'Importeer uit Excel' });
    await expect(knop).toHaveClass(/knop/);
    await expect(knop).not.toHaveClass(/knop-hoofd/);
    await expect(knop).toHaveAttribute('href', '#import');
    // volgorde: + Nieuw boekjaar, Sluit … af, Importeer uit Excel
    await expect(p.locator('.boekjaren-blok .acties > *')).toHaveText(['+ Nieuw boekjaar', `Sluit ${J} af`, 'Importeer uit Excel']);
    await knop.click();
    await expect(page).toHaveURL(/#import$/);
    await expect(page.getByRole('tab', { name: 'Overzicht' })).toHaveAttribute('aria-selected', 'true');
    await expect(p.getByRole('heading', { level: 2, name: 'Boekjaar importeren' })).toBeFocused();
  });

  for (const breedte of [360, 390]) {
    test(`op ${breedte} px breken de drie knoppen af zonder horizontaal scrollen (O42)`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop', 'breedte wordt hier zelf gezet');
      await page.setViewportSize({ width: breedte, height: 844 });
      await open(page, '/beheer#overzicht');
      const acties = paneel(page).locator('.boekjaren-blok .acties');
      expect(await acties.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
      for (const b of await acties.locator('a, button').all()) {
        const v = await b.boundingBox();
        expect(v.height).toBeGreaterThanOrEqual(44);
        expect(v.x + v.width).toBeLessThanOrEqual(breedte);
      }
      expect(await geenHorizontaalScrollen(page)).toBe(true);
    });
  }

  test('lege staat (rol schrijven): "+ Nieuw boekjaar" blijft de enige knop, de import is een link van 44 px (O32, O42)', async ({ page }) => {
    await open(page, '/beheer#overzicht', { opslag: 'leeg' });
    const p = paneel(page);
    await expect(p.locator('.knop')).toHaveText(['+ Nieuw boekjaar']);
    const link = p.getByRole('link', { name: 'Of importeer een boekjaar uit je Excel' });
    await expect(link).toHaveClass(/terug/);
    expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await link.click();
    await expect(p.getByRole('heading', { level: 2, name: 'Boekjaar importeren' })).toBeFocused();
  });

  test('rol lezen: geen knop, link of uploadveld; #import brengt hem naar Overzicht (O15, O42)', async ({ page }) => {
    await open(page, '/beheer#overzicht', { rol: 'lezen' });
    await expect(paneel(page).getByRole('link', { name: /importeer/i })).toHaveCount(0);
    await open(page, '/beheer#overzicht', { rol: 'lezen', opslag: 'leeg' });
    await expect(paneel(page).getByRole('link', { name: /importeer/i })).toHaveCount(0);
    await open(page, '/beheer#import', { rol: 'lezen' });
    await expect(page).toHaveURL(/#overzicht$/);
    await expect(paneel(page).getByRole('heading', { level: 2, name: 'Overzicht' })).toBeVisible();
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    // en de API weigert hem (R8)
    const status = await page.evaluate(async () => (await fetch('/api/beheer/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status);
    expect(status).toBe(403);
  });
});

// ---------- Stap 1: bestand kiezen (punt 2; O43, O44) ----------
test.describe('bestand kiezen', () => {
  test('op 390 × 844 staan kop, LET OP, bestandsveld en knop zonder scrollen in beeld (O43)', async ({ page }, info) => {
    if (MOBIEL.includes(info.project.name) || info.project.name === 'desktop') await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    const p = paneel(page);
    await expect(p.getByRole('link', { name: '← Overzicht' })).toBeVisible();
    const kop = p.getByRole('heading', { level: 2, name: 'Boekjaar importeren' });
    await expect(p.locator('.import-letop')).toHaveText(LET_OP);
    await expect(p.locator('.import-letop strong')).toHaveText('Let op:');
    const veld = p.getByLabel('Excel-bestand (.xlsx)');
    await expect(veld).toHaveAttribute('type', 'file');
    await expect(veld).toHaveAttribute('accept', /\.xlsx/);
    await expect(p.locator('#imp-bestand-hulp')).toHaveText('Je Excel van één boekjaar, met een tabblad per maand. Hooguit 5 MB. Het bestand wordt niet bewaard.');
    const knop = p.getByRole('button', { name: 'Bekijk de voorvertoning' });
    await expect(knop).toHaveClass(/knop-hoofd/);
    for (const el of [kop, p.locator('.import-letop'), veld, knop]) expect(await inBeeld(el, page)).toBe(true);
    expect((await veld.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await tikdoelen(page)).toEqual([]);
    expect(await geenHorizontaalScrollen(page)).toBe(true);
  });

  test('fouten onder het veld zonder iets te versturen: geen bestand, geen xlsx (naam en inhoud), groter dan 5 MB (O18, O44)', async ({ page }) => {
    await open(page);
    let verstuurd = 0;
    page.on('request', (r) => { if (r.url().includes('/api/beheer/import') || r.url().includes('/api/beheer/boekjaren/')) verstuurd++; });
    const p = paneel(page);
    const veld = p.getByLabel('Excel-bestand (.xlsx)');
    const knop = p.getByRole('button', { name: 'Bekijk de voorvertoning' });
    const fout = p.locator('.import-form .fout');
    await knop.click();
    await expect(fout).toHaveText('Kies eerst je Excel-bestand.');
    await expect(veld).toHaveAttribute('aria-invalid', 'true');
    await expect(veld).toBeFocused();
    expect(await veld.getAttribute('aria-describedby')).toContain(await fout.getAttribute('id'));
    const GEEN = 'Dit is geen Excel-bestand (.xlsx). Een ouder .xls-bestand sla je eerst in Excel op als .xlsx.';
    await veld.setInputFiles(bestand(Buffer.from('Datum;Bedrag\n'), 'administratie.csv', 'text/csv'));
    await knop.click();
    await expect(fout).toHaveText(GEEN);
    // de naam klopt, de inhoud niet (geen zip-handtekening)
    await veld.setInputFiles(bestand(Buffer.from('Datum;Bedrag\n'), 'administratie.xlsx'));
    await knop.click();
    await expect(fout).toHaveText(GEEN);
    const groot = Buffer.alloc(5 * 1024 * 1024 + 1);
    groot.set([0x50, 0x4b, 0x03, 0x04]);
    await veld.setInputFiles(bestand(groot));
    await knop.click();
    await expect(fout).toHaveText('Dit bestand is groter dan 5 MB. Kies de Excel van één boekjaar.');
    await expect(fout).toHaveCount(1);
    expect(verstuurd).toBe(0);
  });

  test('een kapotte zip geeft dezelfde tekst als geen xlsx (O44); een serverfout zegt dat er niets is opgeslagen', async ({ page }) => {
    await open(page);
    const p = paneel(page);
    // een zip die halverwege ophoudt: de handtekening klopt, de werkmap is niet te lezen
    const zip = bouwXlsx(fixtureModel());
    const geenWerkmap = Buffer.from(zip.slice(0, 2000));
    await kies(page, geenWerkmap);
    await expect(p.locator('.import-form .fout')).toHaveText('Dit is geen Excel-bestand (.xlsx). Een ouder .xls-bestand sla je eerst in Excel op als .xlsx.');
    await page.route('**/api/beheer/boekjaren/2024', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await kies(page, FIXTURE);
    await expect(p.locator('.import-form .fout')).toHaveText('Het bestand kon niet worden gelezen. Er is niets opgeslagen; probeer het opnieuw.');
    await expect(p.getByLabel('Excel-bestand (.xlsx)')).toBeFocused();
  });

  test('tijdens het lezen: knop uit met "Bezig met lezen…" en de status "Het bestand wordt gelezen."', async ({ page }) => {
    await open(page);
    let vrij;
    const wacht = new Promise((r) => { vrij = r; });
    await page.route('**/api/beheer/boekjaren/2024', async (r) => { await wacht; await r.continue(); });
    await kies(page, FIXTURE);
    const knop = paneel(page).getByRole('button', { name: 'Bezig met lezen…' });
    await expect(knop).toBeDisabled();
    await expect(page.locator('#overzicht-status')).toHaveText('Het bestand wordt gelezen.');
    vrij();
    await expect(paneel(page).getByRole('heading', { level: 2, name: 'Voorvertoning boekjaar 2024' })).toBeFocused();
    await expect(page.locator('#overzicht-status')).toHaveText('');
  });
});

// ---------- Voorvertoning en importeren (punt 3 en 5; O45, O46, O48) ----------
test.describe('voorvertoning en importeren', () => {
  test('alles klopt in een nieuw jaar: uitslag, gegevens, per maand; importeren → Overzicht op 2024 met status en Controle in beeld (O45, O48)', async ({ page }, info) => {
    await open(page);
    const p = paneel(page);
    await kies(page, FIXTURE);
    await expect(p.getByRole('heading', { level: 2, name: 'Voorvertoning boekjaar 2024' })).toBeFocused();
    await expect(p.getByRole('link', { name: '← Kies een ander bestand' })).toBeVisible();
    // "Het bestand wordt gelezen." blijft niet staan, ook niet bij een snel antwoord
    await page.waitForTimeout(100);
    await expect(page.locator('#overzicht-status')).toHaveText('');
    await expect(p.locator('.controle-klopt')).toHaveText('✓Alles klopt: 23 boekingen in 12 maanden. Het eindsaldo van elke maand is gelijk aan dat in je Excel. Bij 2 maanden staat een opmerking; lees ze voordat je importeert.');
    // kasboekingen: één zin boven "Per maand", geen melding per maand (ronde 3); S3b (O70): de nieuwe zin, variant nieuw jaar
    await expect(p.locator('.import-kas')).toHaveText('In dit bestand staan kasboekingen. Die komen in de kas, apart van de bank. Het eindsaldo hieronder is alleen de bank, zoals in je Excel. Je Excel heeft geen beginsaldo kas, dus dat wordt € 0,00.');
    await expect(p.locator('.import-meldingen li', { hasText: /kas/i })).toHaveCount(0);
    await expect(p.locator('.controle-klopt .vink')).toHaveAttribute('aria-hidden', 'true');
    await expect(p.locator('dl.import-gegevens dt')).toHaveText(['Boekjaar', 'Rekeningnummer', 'Beginsaldo bank op 1 januari', 'Btw-codes', 'Wat er gebeurt']);
    await expect(p.locator('dl.import-gegevens dd')).toHaveText(['2024', 'NL00 TEST 0000 0000 00', '€ 500,00', 'geen btw: 9 · af te dragen 21%: 7 · voorbelasting 21%: 7',
      'Boekjaar 2024 bestaat nog niet en wordt aangemaakt.']);
    // meldingen ter info staan bij hun maand, ook als alles klopt (ronde 2)
    const infos = MOBIEL.includes(info.project.name) ? p.locator('.import-kaarten .import-meldingen li') : p.locator('.import-tabel .import-meldingen li');
    await expect(infos.filter({ hasText: 'Ter info: Augustus, rij 17: in kolom D staat tekst in plaats van een bedrag; die tekst is niet overgenomen.' })).toHaveCount(1);
    await expect(infos.filter({ hasText: 'Ter info: September, rij 18: de datum is niet te lezen of valt buiten 2024. Opgeslagen op 1 september 2024; pas de datum aan in Boekingen.' })).toHaveCount(1);
    await expect(p.getByRole('heading', { level: 3, name: 'Per maand' })).toBeVisible();
    if (MOBIEL.includes(info.project.name)) {
      await expect(p.locator('.import-tabel')).toBeHidden();
      await expect(p.locator('.import-kaart-kop').first()).toHaveText('Januari · 3 boekingenKlopt');
      await expect(p.locator('.import-kaart-kop').nth(6)).toHaveText('Juli · geen boekingenKlopt');
      await expect(p.locator('.import-kaarten dl')).toHaveCount(0); // alleen bij een afwijking de twee eindsaldi
    } else {
      const tabel = p.locator('.import-tabel');
      await expect(tabel).toBeVisible();
      await expect(tabel.locator('caption')).toHaveText('Voorvertoning per maand 2024');
      await expect(tabel.locator('thead th')).toHaveText(['Maand', 'Boekingen', 'Eindsaldo berekend', 'Eindsaldo in je Excel', 'Controle']);
      await expect(tabel.locator('thead th').first()).toHaveAttribute('scope', 'col');
      await expect(tabel.locator('tbody th[scope="row"]')).toHaveCount(12);
      await expect(tabel.locator('tbody tr').first().locator('td')).toHaveText(['3', '€ 537,30', '€ 537,30', 'Klopt']);
      await expect(tabel.locator('tbody tr.lees:not(.import-meldrij)').last().locator('td')).toHaveText(['2', '€ 783,25', '€ 783,25', 'Klopt']);
    }
    await expect(p.locator('.import-bevestig input[type="checkbox"]')).toHaveCount(0);
    expect(await geenHorizontaalScrollen(page)).toBe(true);
    expect(await tikdoelen(page)).toEqual([]);

    await p.getByRole('button', { name: 'Importeer 23 boekingen in 2024' }).click();
    await expect(page).toHaveURL(/#overzicht\/2024$/);
    await expect(p.getByRole('heading', { level: 2, name: 'Overzicht' })).toBeFocused();
    await expect(page.locator('#overzicht-status')).toHaveText('Boekjaar 2024 is geïmporteerd: 23 boekingen. Pas in Boekingen de datum aan van 1 boeking: september.');
    await expect(p.getByRole('combobox', { name: 'Boekjaar' })).toHaveValue('2024');
    await expect(p.locator('.controle-klopt')).toHaveText(/Alles klopt in 2024\./);
    if (MOBIEL.includes(info.project.name)) expect(await inBeeld(p.locator('.controle-blok'), page), 'Controle direct in beeld (O48)').toBe(true);
    // niet automatisch afgesloten (besluit hoofdsessie 2)
    await expect(p.getByRole('button', { name: 'Sluit 2024 af' })).toBeVisible();
  });

  test('met afwijkingen: maandlinks focussen de maand, rijmeldingen bij hun maand, eerst het vinkje (O45, O46)', async ({ page }, info) => {
    await open(page);
    const p = paneel(page);
    await kies(page, bouwXlsx(metAfwijkingen()));
    const melding = p.locator('.import-uitslag .controle-fout');
    // maart wijkt af (een rij minder, dus een ander eindsaldo) en dat verschil loopt door tot december; juni heeft ook de verdeling
    await expect(melding.locator('p').first()).toHaveText('Niet alles klopt. In 10 maanden wijkt iets af:');
    await expect(melding.locator('p.import-uitleg')).toHaveText('Wijkt het eindsaldo van een maand af, dan wijken de maanden erna ook af. Begin bij de eerste maand.');
    await expect(melding.getByRole('link')).toHaveText(['Maart', 'April', 'Mei', 'Juni', 'Juli', 'Augustus', 'September', 'Oktober', 'November', 'December']);
    await expect(melding.getByRole('link', { name: 'Maart' })).toHaveAttribute('href', '#import-maand-03');
    const mobiel = MOBIEL.includes(info.project.name);
    const rijen = mobiel ? p.locator('.import-kaarten .import-meldingen li') : p.locator('.import-tabel .import-meldingen li');
    for (const t of ['Maart, rij 17: de btw-code in kolom H is geen 0, 1 of 2. Deze rij wordt niet opgeslagen.',
      'Juni, rij 17: de verdeling over de rubrieken telt niet op tot het bedrag. Wordt wel opgeslagen; de Controle in Overzicht meldt hem daarna.']) {
      await expect(rijen.filter({ hasText: t })).toHaveCount(1);
    }
    if (mobiel) {
      const kaart = p.locator('.import-kaarten > li').nth(2);
      await expect(kaart.locator('.import-kaart-kop')).toHaveText('Maart · 2 boekingenWijkt af');
      await expect(kaart.locator('dt')).toHaveText(['Eindsaldo berekend', 'Eindsaldo in je Excel']);
      await expect(kaart.locator('dd')).toHaveText(['€ 737,30', '€ 676,80']);
    } else {
      await expect(p.locator('#import-maand-03').locator('xpath=..').locator('td')).toHaveText(['2', '€ 737,30', '€ 676,80', 'Wijkt af']);
    }
    // maandlink → de kop van die maand heeft binnen 1 s de focus en staat bovenaan
    const start = Date.now();
    await melding.getByRole('link', { name: 'Juni' }).click();
    const doel = mobiel ? p.locator('#import-maand-06-kaart') : p.locator('#import-maand-06');
    await expect(doel).toBeFocused({ timeout: 1000 });
    expect(Date.now() - start).toBeLessThan(1500);
    // bovenaan in beeld, of zo hoog als de pagina toelaat (onderaan de pagina kan hij niet verder omhoog)
    expect(await inBeeld(doel, page)).toBe(true);
    const b = await doel.boundingBox();
    const onderaan = await page.evaluate(() => window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1);
    expect(b.y < 80 || onderaan, `kop op y ${b.y}`).toBe(true);
    await expect(page).toHaveURL(/#import$/); // het adres verandert niet, de voorvertoning blijft staan

    // eerst het vinkje
    const knop = p.getByRole('button', { name: 'Importeer 22 boekingen in 2024' });
    await knop.click();
    await expect(p.locator('.import-akkoord .fout')).toHaveText('Zet eerst het vinkje als je toch wilt importeren.');
    const vink = p.getByLabel('Ik heb gezien wat er afwijkt en wil toch importeren');
    await expect(vink).toBeFocused();
    await expect(vink).toHaveAttribute('aria-invalid', 'true');
    await vink.check();
    await expect(p.locator('.import-akkoord .fout')).toHaveCount(0);
    await knop.click();
    await expect(page.locator('#overzicht-status')).toHaveText('Boekjaar 2024 is geïmporteerd: 22 boekingen. 1 rij is niet opgeslagen; zie de voorvertoning. Pas in Boekingen de datum aan van 1 boeking: september.');
    // de Controle in Overzicht meldt de verdeling van juni
    await expect(p.locator('.controle-fout')).toContainText('Juni 2024: bij 1 boeking telt de verdeling over de rubrieken niet op tot het bedrag.');
  });

  test('vervangen: dialoog met Nu/Na import, "Annuleren" heeft de focus, Esc sluit; daarna vervangen zonder opnieuw te kiezen (O46)', async ({ page }) => {
    await open(page);
    const p = paneel(page);
    const verzoeken = [];
    page.on('request', (r) => { if (r.method() === 'POST') verzoeken.push({ url: r.url(), type: r.headers()['content-type'] || '', body: r.postData() || '' }); });
    await kies(page, bouwXlsx(metJaar(fixtureModel(), J)));
    // S3b: het lopende jaar heeft ook een kasuitgave (8 boekingen) en een beginsaldo kas van € 20,00 dat blijft staan (O70)
    await expect(p.locator('dl.import-gegevens dd').last()).toHaveText(`Boekjaar ${J} heeft al 8 boekingen. Die worden vervangen door de 23 uit je Excel.`);
    await expect(p.locator('.import-begin')).toHaveText(`Nu staat bij ${J} een beginsaldo bank van € 253,00. Na importeren is dat het beginsaldo uit je Excel.`);
    await expect(p.locator('.import-kas')).toHaveText(`In dit bestand staan kasboekingen. Die komen in de kas, apart van de bank. Het eindsaldo hieronder is alleen de bank, zoals in je Excel. Het beginsaldo kas van ${J} (€ 20,00) blijft staan.`);
    const knop = p.getByRole('button', { name: `Vervang alle boekingen van ${J}` });
    await knop.click();
    const dlg = page.getByRole('dialog', { name: `Alle boekingen van ${J} vervangen?` });
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('dt')).toHaveText(['Nu', 'Na import']);
    await expect(dlg.locator('dd')).toHaveText(['8', '23']);
    await expect(dlg).toContainText('Dit kun je niet ongedaan maken.');
    await expect(dlg.getByRole('button', { name: 'Annuleren' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
    await expect(knop).toBeFocused();
    await knop.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Vervangen' }).click();
    await expect(page).toHaveURL(new RegExp(`#overzicht/${J}$`));
    await expect(page.locator('#overzicht-status')).toHaveText(`Boekjaar ${J} is geïmporteerd: 23 boekingen. Pas in Boekingen de datum aan van 1 boeking: september.`);
    // het bestand verlaat de browser niet: één POST met JSON (de gelezen boekingen), geen xlsx (ronde 2)
    expect(verzoeken.map((v) => new URL(v.url).pathname)).toEqual(['/api/beheer/import']);
    expect(verzoeken[0].type).toMatch(/^application\/json/);
    expect(verzoeken[0].body.startsWith('PK')).toBe(false);
    expect(JSON.parse(verzoeken[0].body).boekingen).toHaveLength(23);
    const n = await page.evaluate((j) => fetch(`/api/beheer/boekingen?jaar=${j}`).then((r) => r.json()).then((d) => d.boekingen.length), J);
    expect(n).toBe(23);
    // S3b criterium 8: het beginsaldo kas is blijven staan; de kas uit het bestand: 20,00 + 30,00 + 45,00 − 12,10 − 14,52 + 20,00 = 88,38
    await expect(paneel(page).locator('.rekening-saldi[data-rekening="kas"]')).toBeVisible();
    const bj = await page.evaluate((j) => fetch(`/api/beheer/boekjaren/${j}`).then((r) => r.json()).then((d) => d.boekjaar), J);
    expect([bj.beginsaldo_cent, bj.beginsaldo_kas_cent, bj.eindsaldo_kas_cent]).toEqual([50000, 2000, 8838]);
  });

  test('afgesloten jaar: wel de hele voorvertoning, geen importknop (O46)', async ({ page }) => {
    await open(page);
    const p = paneel(page);
    await kies(page, bouwXlsx(metJaar(fixtureModel(), J - 1)));
    await expect(p.locator('dl.import-gegevens dd').last()).toHaveText(`Boekjaar ${J - 1} is afgesloten. Heropen het eerst onder Overzicht als je het wilt vervangen.`);
    await expect(p.locator('.controle-klopt')).toBeVisible();
    await expect(p.getByRole('heading', { level: 3, name: 'Per maand' })).toBeVisible();
    await expect(p.getByRole('button', { name: /Importeer|Vervang/ })).toHaveCount(0);
    await expect(p.locator('.import-bevestig')).toHaveCount(0);
    await expect(p.locator('.import-onderaan').getByRole('link', { name: '← Overzicht' })).toBeVisible(); // ontwerpgate S5
  });

  test('mislukt opslaan: "Het importeren is niet gelukt. Er is niets opgeslagen; probeer het opnieuw."', async ({ page }) => {
    await open(page);
    const p = paneel(page);
    await kies(page, FIXTURE);
    await page.route('**/api/beheer/import', (r) => r.abort());
    await p.getByRole('button', { name: 'Importeer 23 boekingen in 2024' }).click();
    const fout = p.locator('.import-bevestig > .melding');
    await expect(fout).toHaveText('Het importeren is niet gelukt. Er is niets opgeslagen; probeer het opnieuw.');
    await expect(fout).toBeFocused();
    const jaren = await page.evaluate(() => fetch('/api/beheer/boekjaren').then((r) => r.json()).then((d) => d.boekjaren.map((j) => j.jaar)));
    expect(jaren).not.toContain(2024);
  });

  test('"← Kies een ander bestand" en een andere tab: terug naar stap 1, het bestand is weg', async ({ page }) => {
    await open(page);
    const p = paneel(page);
    await kies(page, FIXTURE);
    await p.getByRole('link', { name: '← Kies een ander bestand' }).click();
    await expect(p.getByRole('heading', { level: 2, name: 'Boekjaar importeren' })).toBeFocused();
    await expect(p.getByLabel('Excel-bestand (.xlsx)')).toHaveValue('');
    // herladen op #import: weer stap 1
    await kies(page, FIXTURE);
    await expect(p.getByRole('heading', { level: 2, name: 'Voorvertoning boekjaar 2024' })).toBeVisible();
    await page.reload();
    await wachtOpRust(page);
    await expect(p.getByRole('heading', { level: 2, name: 'Boekjaar importeren' })).toBeVisible();
    await expect(p.getByLabel('Excel-bestand (.xlsx)')).toHaveValue('');
    // naar een andere tab: het importscherm (en daarmee het bestand) is weg
    await kies(page, FIXTURE);
    await expect(p.getByRole('heading', { level: 2, name: 'Voorvertoning boekjaar 2024' })).toBeVisible();
    await page.getByRole('tab', { name: 'Facturen' }).click();
    await expect(page.locator('#paneel-overzicht .import-scherm')).toHaveCount(0);
  });

  for (const breedte of [360, 390, 768, 1440]) {
    test(`voorvertoning met afwijkingen op ${breedte} px: niets scrolt horizontaal, tikdoelen ≥ 44 px (O45)`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop', 'breedte wordt hier zelf gezet');
      await page.setViewportSize({ width: breedte, height: 844 });
      await open(page);
      await kies(page, bouwXlsx(metJaar(metAfwijkingen(), J)));
      await expect(paneel(page).getByRole('heading', { level: 2, name: `Voorvertoning boekjaar ${J}` })).toBeVisible();
      expect(await geenHorizontaalScrollen(page)).toBe(true);
      expect(await tikdoelen(page)).toEqual([]);
      await expect(breedte <= 760 ? paneel(page).locator('.import-kaarten') : paneel(page).locator('.import-tabel')).toBeVisible();
    });
  }
});

// ---------- Afwijkende indeling (punt 4; O47) ----------
// S3b ronde 2 (ontwerpgate): het bedrag in de kaszin breekt nooit af, ook niet op 360 px
test('kaszin op 360 px: het bedrag (nieuw jaar en vervangen) staat op één regel', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobiel', 'breedte wordt hier zelf gezet');
  await page.setViewportSize({ width: 360, height: 800 });
  for (const [bestand, bedrag] of [[FIXTURE, '€ 0,00'], [bouwXlsx(metJaar(fixtureModel(), J)), '€ 20,00']]) {
    await open(page);
    await kies(page, bestand);
    const span = paneel(page).locator('.import-kas .nowrap');
    await expect(span).toHaveText(bedrag);
    const r = await span.evaluate((e) => ({ regels: e.getClientRects().length, ws: getComputedStyle(e).whiteSpace }));
    expect(r).toEqual({ regels: 1, ws: 'nowrap' });
  }
});

test.describe('afwijkende indeling', () => {
  test('niets opgeslagen, geen importknop, elke regel noemt tabblad, cel, kolom of rij maar nooit een bedrag of omschrijving', async ({ page }) => {
    await open(page);
    const p = paneel(page);
    await kies(page, bouwXlsx(metAndereIndeling()));
    await expect(p.getByRole('heading', { level: 2, name: 'Dit bestand heeft een andere indeling' })).toBeFocused();
    await expect(p.locator('.import-indeling > p')).toHaveText('Er is niets opgeslagen. Dit klopt niet met de indeling die de import verwacht:');
    const regels = p.locator('.import-indeling li');
    await expect(regels).toHaveText([
      'Tabblad Mei ontbreekt.',
      'Juni: cel D1 (jaar) is leeg.',
      'Augustus: geen somrij gevonden onder de boekingen.',
    ]);
    for (const t of await regels.allTextContents()) expect(t).not.toMatch(/€|[0-9],[0-9]{2}|erzonnen/);
    await expect(p.locator('.import-carst')).toHaveText('Stuur Carst een schermafdruk van deze lijst. Dan wordt de import aangepast.');
    await expect(p.getByRole('button', { name: /Importeer|Vervang/ })).toHaveCount(0);
    const jaren = await page.evaluate(() => fetch('/api/beheer/boekjaren').then((r) => r.json()).then((d) => d.boekjaren.map((j) => j.jaar)));
    expect(jaren).not.toContain(2024);
    await p.getByRole('button', { name: 'Kies een ander bestand' }).click();
    await expect(p.getByRole('heading', { level: 2, name: 'Boekjaar importeren' })).toBeFocused();
    expect(await geenHorizontaalScrollen(page)).toBe(true);
  });
});
