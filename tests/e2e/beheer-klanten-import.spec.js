// Beheer: contacten importeren uit Wix in testmodus (scripts/serveer.mjs; brief 2026-12-30-beheer-klanten, K2).
// Criteria 1–9 en 11 en de ontwerpcriteria K-O11–K-O17 op het scherm, met de VERZONNEN fixture
// (tests/fixtures/wix-contacten-voorbeeld.csv; verwachte uitkomst in wix-contacten-voorbeeld.json). Elke test krijgt een eigen
// opslag (header x-testsessie). De axe-toetsen van deze schermen staan in beheer-toegankelijkheid.spec.js.
// Testopslag: negen klanten, waaronder jansen@voorbeeld.test (dubbel met contact 9); eigen adressen = de testrollen.
import { readFileSync } from 'node:fs';
import { test, expect, wachtOpRust } from './hulp.js';

const FIXTURE = readFileSync(new URL('../fixtures/wix-contacten-voorbeeld.csv', import.meta.url), 'utf8');
const VERWACHT = JSON.parse(readFileSync(new URL('../fixtures/wix-contacten-voorbeeld.json', import.meta.url), 'utf8'));
const csv = (tekst = FIXTURE, name = 'contacten.csv') => ({ name, mimeType: 'text/csv', buffer: Buffer.from(tekst, 'utf8') });
const uniek = () => `ki-${Date.now()}-${Math.random().toString(36).slice(2)}`;

async function open(page, pad = '/beheer#klanten/import', { rol = 'schrijven', opslag, sessie = uniek() } = {}) {
  await page.setExtraHTTPHeaders({ 'x-testrol': rol, 'x-testsessie': sessie, ...(opslag ? { 'x-testopslag': opslag } : {}) });
  await page.goto('about:blank');
  await page.goto(pad);
  await wachtOpRust(page);
  await expect(page.locator('#klanten-app h2').first()).toBeVisible();
  return sessie;
}
async function kies(page, bestand = csv()) {
  await page.getByLabel('Wix-export (.csv)').setInputFiles(bestand);
  await page.getByRole('button', { name: 'Bekijk de voorvertoning' }).click();
}
const geenHorizontaalScrollen = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
// tikdoelen ≥ 44 × 44 en tekst ≥ 16 px (K-O13, K-O17); vinkjes zelf zijn 22 px met een label van ≥ 44 px
async function netjes(page, wat) {
  const m = await page.evaluate(() => {
    const zichtbaar = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden], .sr-only, .skip, dialog:not([open])'); };
    const doelen = [...document.querySelectorAll('main a[href], main button, [role=tab], main input:not([type=checkbox])')].filter(zichtbaar);
    return {
      klein: doelen.filter((e) => { const r = e.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; }).map((e) => `${e.tagName} ${e.textContent.trim().slice(0, 30)}`),
      kleineTekst: [...document.querySelectorAll('#klanten-app p, #klanten-app li, #klanten-app label, #klanten-app span, #klanten-app strong, #klanten-app a, #klanten-app button')].filter(zichtbaar)
        .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => `${e.tagName}.${e.className} ${e.textContent.trim().slice(0, 30)}`),
      vakLabel: [...document.querySelectorAll('.klant-import-kaart .vinkje')].filter(zichtbaar).filter((e) => e.getBoundingClientRect().height < 43.5).length,
    };
  });
  expect(await geenHorizontaalScrollen(page), `${wat}: geen horizontaal scrollen`).toBe(true);
  expect(m.klein, `${wat}: tikdoelen ≥ 44 px`).toEqual([]);
  expect(m.kleineTekst, `${wat}: tekst ≥ 16 px`).toEqual([]);
  expect(m.vakLabel, `${wat}: vinkje met label ≥ 44 px`).toBe(0);
}

// ---------- Criterium 1, K-O10, K-O11: plek en rol ----------
test.describe('importeren uit Wix: plek en rol (criterium 1, K-O11)', () => {
  test('schrijven: link onderaan de lijst en in de lege staat; tab Klanten blijft actief', async ({ page }) => {
    await open(page, '/beheer#klanten');
    const link = page.getByRole('link', { name: 'Contacten importeren uit Wix' });
    await expect(link).toBeVisible();
    expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await link.click();
    await expect(page).toHaveURL(/#klanten\/import$/);
    await expect(page.getByRole('heading', { level: 2, name: 'Contacten importeren uit Wix' })).toBeFocused();
    await expect(page.getByRole('tab', { name: 'Klanten' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#klanten-app > :first-child')).toHaveText('← Klanten');
    await page.reload();
    await wachtOpRust(page);
    await expect(page.getByRole('heading', { level: 2, name: 'Contacten importeren uit Wix' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Klanten' })).toHaveAttribute('aria-selected', 'true');
    await open(page, '/beheer#klanten', { opslag: 'leeg' });
    await expect(page.locator('.leeg-lijst').getByRole('link', { name: 'Contacten importeren uit Wix' })).toBeVisible();
  });
  test('lezen: geen importlink in de DOM, #klanten/import gaat naar #klanten, POST geeft 403', async ({ page }) => {
    const sessie = await open(page, '/beheer#klanten', { rol: 'lezen' });
    await expect(page.locator('a[href="#klanten/import"]')).toHaveCount(0);
    await open(page, '/beheer#klanten', { rol: 'lezen', opslag: 'leeg' });
    await expect(page.locator('a[href="#klanten/import"]')).toHaveCount(0);
    await page.goto('/beheer#klanten/import');
    await expect(page).toHaveURL(/#klanten$/);
    await expect(page.locator('input[type=file]')).toHaveCount(0);
    const r = await page.request.post('/api/beheer/klanten/import', { headers: { Origin: new URL(page.url()).origin, 'x-testrol': 'lezen', 'x-testsessie': sessie }, data: { klanten: [{ naam: 'Proef' }] } });
    expect(r.status()).toBe(403);
  });
  test('stap 1: let op, bestandsveld en hoofdknop zonder scrollen in beeld op 390 × 664 (K-O11)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await open(page);
    for (const el of [page.locator('.import-letop'), page.getByLabel('Wix-export (.csv)'), page.getByRole('button', { name: 'Bekijk de voorvertoning' })]) {
      await expect(el).toBeInViewport({ ratio: 1 });
    }
    // marge voor verschil in tekenen (CI tekent iets hoger): de onderrand van de knop ligt minstens 40 px boven de vouw
    const knop = await page.getByRole('button', { name: 'Bekijk de voorvertoning' }).boundingBox();
    expect(knop.y + knop.height, 'onderrand Bekijk de voorvertoning ≤ 624 px').toBeLessThanOrEqual(664 - 40);
    expect(knop.height).toBeGreaterThanOrEqual(44);
    expect((await page.getByLabel('Wix-export (.csv)').boundingBox()).height).toBeGreaterThanOrEqual(48);
    await expect(page.locator('.import-letop')).toContainText('zonder namen of adressen');
    expect(await page.locator('#klanten-app .knop-hoofd').count()).toBe(1);
    await netjes(page, 'stap 1');
  });
  test('bestandsfouten: geen bestand, geen .csv, groter dan 1 MB', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Bekijk de voorvertoning' }).click();
    await expect(page.locator('.fout')).toHaveText('Kies eerst je Wix-export (.csv).');
    await expect(page.getByLabel('Wix-export (.csv)')).toBeFocused();
    await kies(page, csv(FIXTURE, 'contacten.xlsx'));
    await expect(page.locator('.fout')).toHaveText('Dit is geen CSV-bestand. Kies de contactenexport van Wix (.csv).');
    await kies(page, csv(FIXTURE + 'x'.repeat(1024 * 1024)));
    await expect(page.locator('.fout')).toHaveText('Dit bestand is groter dan 1 MB. Kies de contactenexport van Wix.');
  });
});

// ---------- Criterium 2–7, 9, 11; K-O12–K-O17: de hele ronde met de fixture ----------
test.describe('importeren uit Wix: voorvertoning en opslaan', () => {
  test('kiezen, voorvertoning (standaard uit en niet te kiezen), opslaan, in de lijst en in de klantzoeker', async ({ page }) => {
    const console_ = [];
    page.on('console', (m) => console_.push(m.text()));
    const posts = [];
    page.on('request', (r) => { if (r.method() !== 'GET') posts.push({ url: r.url(), type: r.headers()['content-type'] || '', body: r.postData() || '' }); });
    await open(page);
    await kies(page);
    const kop = page.getByRole('heading', { level: 2, name: 'Voorvertoning: 14 contacten' });
    await expect(kop).toBeFocused();
    await expect(page.getByLabel('Wix-export (.csv)')).toHaveCount(0);
    await expect(page.locator('.klant-import-samen')).toHaveText('6 gekozen. 5 staan uit; je kunt ze zelf aanzetten. 3 kun je niet kiezen.');
    await expect(page.locator('.klant-import-tel')).toHaveText('6 van 11 kiesbare gekozen');
    // in bestandsvolgorde, per contact de juiste staat (K-O12, K-O13)
    const kaarten = page.locator('.klant-import-kaart');
    await expect(kaarten).toHaveCount(14);
    for (const c of VERWACHT.contacten) {
      const kaart = kaarten.nth(c.nr - 1);
      await expect(kaart).toContainText(c.klant.naam || 'Zonder naam');
      if (c.klant.email) await expect(kaart).toContainText(c.klant.email);
      if (c.klant.telefoon) await expect(kaart).toContainText(c.klant.telefoon);
      if (c.bron) await expect(kaart).toContainText(`Bron: ${c.bron}`);
      for (const m of c.meldingen) await expect(kaart.locator('.import-meldingen')).toContainText(m);
      const vak = kaart.locator('input[type=checkbox]');
      if (!c.kiesbaar) {
        await expect(vak).toHaveCount(0);
        await expect(kaart.locator('.klant-import-niet')).toHaveText(`Niet te kiezen: ${c.reden}`);
        await expect(kaart).toHaveClass(/niet-kiesbaar/);
      } else {
        if (c.gekozen) await expect(vak).toBeChecked(); else await expect(vak).not.toBeChecked();
        if (c.reden) {
          await expect(kaart.locator('.status.concept')).toHaveText(`Staat uit: ${c.reden}`);
          await expect(vak).toHaveAccessibleDescription(new RegExp(`Staat uit: ${c.reden}`));
        }
      }
    }
    // verzendadres alleen als het anders is; land alleen als het niet Nederland is
    await expect(kaarten.nth(7)).toContainText('Verzendadres: Pakketlaan 8, 8888 GG Bezorgstad');
    await expect(kaarten.nth(12)).not.toContainText('Verzendadres');
    await expect(kaarten.nth(11)).toContainText('Grensweg 12, 1000 Nepstad, België');
    await expect(kaarten.nth(0)).not.toContainText('Nederland');
    // een waarde die met = begint blijft tekst
    await expect(kaarten.nth(11).locator('label')).toHaveText('=Formule Testnaam');
    // "Staat uit" en "Niet te kiezen" niet alleen met kleur: label met rand of lijn, vakje of streepje (K-O13)
    const stijl = await page.evaluate(() => {
      const s = getComputedStyle(document.querySelector('.klant-import-kaart .status.concept'));
      const n = getComputedStyle(document.querySelector('.klant-import-niet'));
      return { uitRand: s.borderTopStyle, uitPx: parseFloat(s.fontSize), nietLijn: n.borderLeftWidth, nietPx: parseFloat(n.fontSize) };
    });
    expect(stijl.uitRand).toBe('dashed');
    expect(stijl.nietLijn).toBe('3px');
    expect(stijl.uitPx).toBeGreaterThanOrEqual(16);
    expect(stijl.nietPx).toBeGreaterThanOrEqual(16);
    // geen tabstop op een kaart die je niet kunt kiezen
    expect(await page.locator('.niet-kiesbaar [tabindex="0"], .niet-kiesbaar input, .niet-kiesbaar button').count()).toBe(0);
    await netjes(page, 'voorvertoning');
    // de vaste balk volgt de kolom van 720 px (ontwerpgate ronde 1): Opslaan onder de rechterrand van de kaarten
    const vp = page.viewportSize();
    const [kaartBox, knopBox, balkBox] = await Promise.all([kaarten.first().boundingBox(), page.getByRole('button', { name: 'Opslaan', exact: true }).boundingBox(), page.locator('.klant-import-balk').boundingBox()]);
    expect(Math.abs((knopBox.x + knopBox.width) - (kaartBox.x + kaartBox.width)), 'rechterrand Opslaan = rechterrand kaarten').toBeLessThanOrEqual(1);
    if (vp.width >= 1025) expect(balkBox.width, 'balk niet breder dan de kolom plus de zijmarges').toBeLessThanOrEqual(720 + 2 * 32 + 1);

    // Alles kiezen · Niets kiezen passen de telling direct aan (K-O14)
    await page.getByRole('button', { name: 'Alles kiezen' }).click();
    await expect(page.locator('.klant-import-tel')).toHaveText('11 van 11 kiesbare gekozen');
    await page.getByRole('button', { name: 'Niets kiezen' }).click();
    await expect(page.locator('.klant-import-tel')).toHaveText('0 van 11 kiesbare gekozen');
    await page.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await expect(page.locator('.klant-import-balkfout')).toHaveText('Kies minstens één contact.');
    expect(posts.filter((p) => p.url.includes('/klanten/import'))).toHaveLength(0);
    // weer de standaardkeuze: de zes die aan stonden
    for (const nr of VERWACHT.contacten.filter((c) => c.gekozen).map((c) => c.nr)) await page.locator(`#ki-${nr}`).check();
    await expect(page.locator('.klant-import-tel')).toHaveText('6 van 11 kiesbare gekozen');
    await expect(page.locator('.klant-import-balkfout')).toBeHidden();

    await page.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await expect(page).toHaveURL(/#klanten$/);
    await expect(page.locator('#klant-status')).toHaveText('6 klanten toegevoegd.');
    await expect(page.getByRole('heading', { level: 2, name: 'Klanten' })).toBeFocused();
    await expect(page.locator('.aantal-klanten')).toHaveText('15 klanten');
    for (const c of VERWACHT.contacten.filter((x) => x.gekozen)) {
      await expect(page.locator('.lijst-uitkomst').getByRole('link', { name: c.klant.naam }).first()).toBeAttached();
    }
    await expect(page.locator('.lijst-uitkomst')).not.toContainText('Lid Website');

    // alleen de gekozen, opgeschoonde klanten gingen als JSON naar de Worker; het bestand niet (criterium 2)
    const imp = posts.filter((p) => p.url.endsWith('/api/beheer/klanten/import'));
    expect(imp).toHaveLength(1);
    expect(imp[0].type).toMatch(/^application\/json/);
    const verstuurd = JSON.parse(imp[0].body);
    expect(Object.keys(verstuurd)).toEqual(['klanten']);
    expect(verstuurd.klanten).toEqual(VERWACHT.contacten.filter((c) => c.gekozen).map((c) => c.klant));
    for (const p of posts) {
      expect(p.type).not.toMatch(/multipart|text\/csv/);
      expect(p.body).not.toMatch(/Gemaakt op|Status e-mailabonnee|Wix Stores|Noord-Brabant/);
    }
    // niets bewaard in de browser (criterium 2)
    const opslag = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
    expect(opslag).not.toMatch(/voorbeeld\.test|Proef|Wix/);

    // de nieuwe klanten staan ook in de klantzoeker van "Nieuwe factuur" (K-O16)
    await page.goto('/beheer#factuur/nieuw');
    await wachtOpRust(page);
    await expect(page.getByRole('tab', { name: 'Facturen' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#paneel-facturen').getByRole('heading', { level: 2, name: /^Nieuwe factuur/ })).toBeVisible();
    await page.locator('#paneel-facturen').getByRole('searchbox', { name: 'Zoek een klant' }).fill('Drieadres');
    await expect(page.locator('.treffers')).toContainText('Proef Drieadres');

    // geen gegevens in de console (criterium 9)
    const geheim = VERWACHT.contacten.flatMap((c) => [c.klant.naam, c.klant.email, c.klant.telefoon, c.klant.straat]).filter((x) => x && x.length > 3);
    for (const regel of console_) for (const g of geheim) expect(regel.includes(g), `console bevat "${g}"`).toBe(false);
  });

  test('dezelfde import nog eens: de zes staan nu bij "Niet te kiezen: Staat al in je klanten"', async ({ page }) => {
    await open(page);
    await kies(page);
    await page.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await expect(page.locator('#klant-status')).toHaveText('6 klanten toegevoegd.');
    await page.getByRole('link', { name: 'Contacten importeren uit Wix' }).click();
    await kies(page);
    await expect(page.locator('.klant-import-niet', { hasText: 'Staat al in je klanten' })).toHaveCount(8);
    await expect(page.locator('.klant-import-tel')).toHaveText('0 van 5 kiesbare gekozen');
  });

  test('Annuleren en "Kies een ander bestand" slaan niets op', async ({ page }) => {
    const sessie = await open(page);
    await kies(page);
    await page.getByRole('link', { name: '← Kies een ander bestand' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Contacten importeren uit Wix' })).toBeFocused();
    await kies(page);
    await page.getByRole('button', { name: 'Annuleren' }).click();
    await expect(page).toHaveURL(/#klanten$/);
    await expect(page.locator('.aantal-klanten')).toHaveText('9 klanten');
    const r = await page.request.get('/api/beheer/klanten', { headers: { 'x-testrol': 'schrijven', 'x-testsessie': sessie } });
    expect((await r.json()).klanten).toHaveLength(9);
  });

  test('422: niets opgeslagen, een link naar het contact en de fout bij het veld (K-O15)', async ({ page }) => {
    const sessie = await open(page);
    await kies(page, csv(FIXTURE.replace('komma@voorbeeld.test', 'kapot adres@voorbeeld.test')));
    await page.getByRole('button', { name: 'Opslaan', exact: true }).click();
    const melding = page.locator('#klanten-app > .melding[role=alert]');
    await expect(melding).toBeFocused();
    await expect(melding).toContainText('Er is niets opgeslagen. Bij 1 contact klopt iets niet:');
    await expect(melding).toContainText('Zet het vinkje uit en sla opnieuw op.');
    await melding.getByRole('link', { name: 'Testmens Komma' }).click();
    const kaart = page.locator('#ki-2-kaart');
    await expect(kaart).toBeFocused();
    await expect(kaart).toHaveClass(/klant-import-fout/);
    await expect(kaart.locator('.fout')).toContainText('E-mail: Vul een geldig e-mailadres in');
    await expect(page.locator('#ki-2')).toHaveAccessibleDescription(/Vul een geldig e-mailadres in/);
    const r = await page.request.get('/api/beheer/klanten', { headers: { 'x-testrol': 'schrijven', 'x-testsessie': sessie } });
    expect((await r.json()).klanten).toHaveLength(9);
    // vinkje uit en opnieuw: dan lukt het
    await page.locator('#ki-2').uncheck();
    await page.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await expect(page.locator('#klant-status')).toHaveText('5 klanten toegevoegd.');
    await netjes(page, 'na import');
  });

  test('geen Wix-bestand: eigen scherm met de ontbrekende kolommen, zonder voorvertoning of opslaan', async ({ page }) => {
    await open(page);
    await kies(page, csv('Naam;Email\nProef;proef@voorbeeld.test\n', 'ander.csv'));
    await expect(page.getByRole('heading', { level: 2, name: 'Dit lijkt geen contactenexport van Wix' })).toBeFocused();
    await expect(page.locator('.import-indeling > p')).toHaveText('Er is niets opgeslagen. Deze kolommen ontbreken:');
    await expect(page.locator('.import-indeling li')).toHaveText(['Voornaam', 'Achternaam', 'E-mail 1']);
    await expect(page.locator('input[type=checkbox], .klant-import-balk')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Opslaan', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Kies een ander bestand' }).click();
    await expect(page.getByLabel('Wix-export (.csv)')).toBeVisible();
  });

  test('niets te kiezen: geen vaste balk, wel een zin en "← Klanten"', async ({ page }) => {
    await open(page);
    await kies(page, csv('\uFEFFVoornaam,Achternaam,E-mail 1\nDubbel,Bestaand,jansen@voorbeeld.test\n,,\u0020\n'));
    await expect(page.locator('.klant-import-niets')).toHaveText('Alle contacten staan al in je klanten of kun je niet kiezen. Er is niets te importeren.');
    await expect(page.locator('.klant-import-balk')).toHaveCount(0);
    await expect(page.getByRole('link', { name: '← Klanten' })).toBeVisible();
  });
});

// ---------- K-O14, K-O17: vaste balk en smalle schermen ----------
test.describe('importeren uit Wix: vaste balk en smalle schermen (K-O14, K-O17)', () => {
  test('1440 × 900: Opslaan staat onder de rechterrand van de kaarten, de balk volgt de kolom van 720 px', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    await kies(page);
    const kaart = await page.locator('.klant-import-kaart').first().boundingBox();
    const knop = await page.getByRole('button', { name: 'Opslaan', exact: true }).boundingBox();
    const balk = await page.locator('.klant-import-balk').boundingBox();
    expect(kaart.width).toBeLessThanOrEqual(720);
    expect(Math.abs((knop.x + knop.width) - (kaart.x + kaart.width))).toBeLessThanOrEqual(1);
    expect(balk.width).toBeLessThanOrEqual(720 + 2 * 32 + 1);
    expect(balk.x).toBeLessThanOrEqual(kaart.x);
  });
  for (const [b, hoogte] of [[390, 664], [360, 640], [768, 1024], [1440, 900]]) {
    test(`${b} × ${hoogte}: balk altijd in beeld, bedekt geen vakje met focus, geen horizontaal scrollen`, async ({ page }) => {
      await page.setViewportSize({ width: b, height: hoogte });
      await open(page);
      await kies(page, csv(FIXTURE.replace('komma@voorbeeld.test', 'heel.lang.proefadres.zonder.spaties.erg.lang@voorbeeld.test').replace('Komstad', 'Langeplaatsnaamzonderspatiesaandegrensvanhetscherm')));
      await expect(page.locator('.klant-import-tel')).toBeVisible();
      const balk = page.locator('.klant-import-balk');
      await expect(balk).toBeInViewport();
      expect(await geenHorizontaalScrollen(page)).toBe(true);
      // met Tab door alle vakjes: het vakje met focus valt nooit onder de balk
      for (const nr of [1, 2, 7, 8, 12, 13, 14]) {
        await page.locator(`#ki-${nr}`).focus();
        const [v, k] = await Promise.all([page.locator(`#ki-${nr}`).boundingBox(), balk.boundingBox()]);
        expect(v.y + v.height <= k.y + 1, `vakje ${nr} boven de balk`).toBe(true);
        await expect(balk).toBeInViewport();
      }
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect(balk).toBeInViewport();
      await netjes(page, `voorvertoning ${b}`);
    });
  }
});
