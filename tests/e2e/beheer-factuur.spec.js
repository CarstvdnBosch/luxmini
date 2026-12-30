// Beheer: facturen in testmodus (scripts/serveer.mjs; brief 2026-12-28-beheer-factuur).
// Criteria 16, 19–29 en O1–O18 op het scherm; de A4-print met Chromium page.pdf (criterium 22, O14).
// Elke test die iets maakt, krijgt een eigen opslag (header x-testsessie), zodat tests elkaar niet storen.
// De axe-toetsen van deze schermen staan in beheer-toegankelijkheid.spec.js.
import { execFileSync } from 'node:child_process';
import { test, expect, wachtOpRust } from './hulp.js';

const uniek = () => `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const MOBIEL = ['mobiel', 'iphone'];

async function open(page, pad = '/beheer', { rol = 'schrijven', opslag, sessie = uniek() } = {}) {
  await page.setExtraHTTPHeaders({ 'x-testrol': rol, 'x-testsessie': sessie, ...(opslag ? { 'x-testopslag': opslag } : {}) });
  await page.goto(pad);
  await wachtOpRust(page);
  return sessie;
}
const geenHorizontaalScrollen = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

// Metingen op het scherm: tikdoelen ≥ 44 px (behalve links midden in een zin), tekst en labels ≥ 16 px, niets buiten beeld.
async function meet(page) {
  return page.evaluate(() => {
    const zichtbaar = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden], .sr-only, .skip, dialog:not([open])'); };
    const vw = document.documentElement.clientWidth;
    const inZin = (el) => el.tagName === 'A' && el.closest('p, li, dd') && el.closest('p, li, dd').textContent.trim() !== el.textContent.trim();
    const doelen = [...document.querySelectorAll('a[href], button, [role=tab], input:not(.seg-radio):not([type=checkbox]), select, textarea, summary, .seg label')].filter(zichtbaar).filter((e) => !inZin(e));
    return {
      klein: doelen.filter((e) => { const r = e.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; }).map((e) => `${e.tagName} ${e.textContent.trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`),
      veldLaag: [...document.querySelectorAll('.facturen input:not([type=radio]):not([type=checkbox]), .facturen select, .facturen textarea')].filter(zichtbaar).filter((e) => e.getBoundingClientRect().height < 47.5).map((e) => e.id),
      kleineTekst: [...document.querySelectorAll('main p, main a, main button, main li, main td, main th, main label, main legend, main input:not([type=radio]):not([type=checkbox]), main select, main textarea, main summary, main dt, main dd')].filter(zichtbaar)
        .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => `${e.tagName} ${e.textContent.trim().slice(0, 30)}`),
      buiten: [...document.querySelectorAll('main *')].filter(zichtbaar).filter((e) => { const r = e.getBoundingClientRect(); return r.right > vw + 1 || r.left < -1; }).map((e) => `${e.tagName}.${e.className}`).slice(0, 5),
      scrollt: document.documentElement.scrollWidth > vw,
    };
  });
}

// ---------- O1: tabs en adressen ----------
test.describe('facturen: tabs en adressen (O1)', () => {
  for (const breedte of [360, 390, 768, 1440]) {
    test(`vijf tabs op één regel, Facturen standaard (${breedte} px)`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop', 'breedte wordt hier zelf gezet');
      await page.setViewportSize({ width: breedte, height: 800 });
      await open(page);
      const tabs = page.getByRole('tab');
      await expect(tabs).toHaveText(['Facturen', 'Klanten', 'Boekingen', 'Overzicht', 'Export']);
      await expect(page.getByRole('tab', { name: 'Facturen' })).toHaveAttribute('aria-selected', 'true');
      // vijf tabs (besluit Carst 30 dec.): met elke tab actief (vet is breder) op één regel, ≥ 44 × 44, 16 px, niet afgekapt
      for (const actief of ['Facturen', 'Klanten', 'Boekingen', 'Overzicht', 'Export', 'Facturen']) {
        await page.getByRole('tab', { name: actief }).click();
        await expect(page.getByRole('tab', { name: actief })).toHaveAttribute('aria-selected', 'true');
        const vakken = await tabs.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { top: Math.round(r.top), h: r.height, w: r.width, left: r.left, right: r.right, px: parseFloat(getComputedStyle(e).fontSize), afgekapt: e.scrollWidth > e.clientWidth }; }));
        expect(new Set(vakken.map((v) => v.top)).size, `één regel (${actief} actief)`).toBe(1);
        for (const v of vakken) {
          expect(v.h).toBeGreaterThanOrEqual(44); expect(v.w).toBeGreaterThanOrEqual(44);
          expect(v.left).toBeGreaterThanOrEqual(0); expect(v.right).toBeLessThanOrEqual(breedte);
          expect(v.px, 'tekst 16 px').toBeGreaterThanOrEqual(16); expect(v.afgekapt, 'tekst niet afgekapt').toBe(false);
        }
        expect(await geenHorizontaalScrollen(page)).toBe(true);
      }
    });
  }

  test('subschermen houden de tab Facturen actief en hebben "← Facturen" (≥ 44 px); Terug werkt', async ({ page }) => {
    await open(page);
    for (const adres of ['#factuur/nieuw', '#facturen/instellingen', '#factuur/2']) {
      await page.goto('/beheer' + adres);
      await expect(page.getByRole('tab', { name: 'Facturen' })).toHaveAttribute('aria-selected', 'true');
      const terug = page.getByRole('link', { name: '← Facturen' });
      await expect(terug).toBeVisible();
      expect((await terug.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    await page.getByRole('link', { name: '← Facturen' }).click();
    await expect(page.getByRole('heading', { name: 'Facturen', level: 2 })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { name: /Factuur 20\d\d-002/ })).toBeVisible();
    // andere tab en terug naar Facturen
    await page.getByRole('tab', { name: 'Boekingen' }).click();
    // sinds S2 (brief 2026-11-07-beheer-administratie) staat hier de lijst met boekingen in plaats van de plaatshouder
    await expect(page.getByRole('tabpanel').getByRole('heading', { level: 2, name: 'Boekingen' })).toBeVisible();
    await expect(page.getByRole('tabpanel').getByRole('combobox', { name: 'Boekjaar' })).toBeVisible();
    await page.getByRole('tab', { name: 'Facturen' }).click();
    await expect(page).toHaveURL(/#facturen$/);
    await expect(page.getByRole('heading', { name: 'Facturen', level: 2 })).toBeVisible();
  });
});

// ---------- Lijst (criterium 26, O2–O4) ----------
test.describe('facturen: lijst', () => {
  test('lijst: nummer of Concept, datum, klant, totaal, status; nieuwste eerst; status met tweede kenmerk', async ({ page }, info) => {
    await open(page);
    const smal = (page.viewportSize().width <= 760);
    if (smal) {
      const kaarten = page.locator('.lijst-kaarten a');
      await expect(kaarten).toHaveCount(3);
      await expect(page.locator('.lijst-tabel')).toBeHidden();
      await expect(kaarten.nth(0)).toContainText('Testklant de Vries');
      await expect(kaarten.nth(0)).toContainText('Concept');
      await expect(kaarten.nth(1)).toContainText('€ 254,25');
      await expect(kaarten.nth(1)).toContainText(/Open/);
      await expect(kaarten.nth(2)).toContainText('Betaald');
      for (const h of await kaarten.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(h, 'kaart ≥ 64 px').toBeGreaterThanOrEqual(64);
      // regel 1 klant en bedrag, regel 2 status, nummer en datum
      const r = await kaarten.nth(1).evaluate((a) => ['.l-klant', '.l-bedrag', '.l-meta'].map((s) => Math.round(a.querySelector(s).getBoundingClientRect().top)));
      expect(r[0]).toBe(r[1]);
      expect(r[2]).toBeGreaterThan(r[0]);
      await expect(kaarten.nth(1).locator('.l-meta')).toContainText(/20\d\d-002 · \d\d-\d\d-20\d\d/);
    } else {
      const tabel = page.locator('table.lijst-tabel');
      await expect(tabel).toBeVisible();
      await expect(tabel.locator('caption')).toHaveText(/Facturen/);
      await expect(tabel.locator('thead th')).toHaveText(['Nummer', 'Datum', 'Klant', 'Status', 'Totaal']);
      for (const s of await tabel.locator('th').evaluateAll((els) => els.map((e) => e.getAttribute('scope')))) expect(s).toBe('col');
      await expect(tabel.locator('tbody tr').nth(0)).toContainText('Concept');
      await expect(tabel.locator('tbody tr').nth(1)).toContainText(/20\d\d-002/);
    }
    // status: concept gestippeld, open rand, betaald salie
    const stijlen = await page.locator('.status:visible').evaluateAll((els) => els.map((e) => [e.textContent, getComputedStyle(e).borderTopStyle, getComputedStyle(e).backgroundColor]));
    expect(stijlen.find((s) => s[0] === 'Concept')[1]).toBe('dashed');
    expect(stijlen.find((s) => s[0] === 'Betaald')[2]).toBe('rgb(195, 207, 188)');
    expect(info.project.name).toBeTruthy();
  });

  test('O2: "+ Nieuwe factuur" zonder scrollen in beeld (390 × 844)', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobiel', 'alleen 390 × 844');
    await open(page);
    const knop = page.getByRole('link', { name: '+ Nieuwe factuur' });
    const box = await knop.boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(844);
    expect(box.height).toBeGreaterThanOrEqual(44);
  });

  test('O4: filter (aria-pressed, ≥ 44 px) en zoeken terwijl je typt; geen treffers geeft een zin', async ({ page }) => {
    await open(page);
    const groep = page.getByRole('group', { name: 'Toon facturen' });
    const knoppen = groep.getByRole('button');
    await expect(knoppen).toHaveText(['Alle', /Open, 1|Open1|Open 1/, 'Betaald', /Concept/]);
    for (const h of await knoppen.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44);
    await groep.getByRole('button', { name: /Open/ }).click();
    await expect(groep.getByRole('button', { name: /Open/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(groep.getByRole('button', { name: 'Alle' })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.lijst-uitkomst')).toContainText('Testklant Bakker');
    await expect(page.locator('.lijst-uitkomst')).not.toContainText('Testklant Smit');
    await groep.getByRole('button', { name: 'Alle' }).click();
    await page.getByLabel('Zoek op klant of nummer').fill('smit');
    await expect(page.locator('.lijst-uitkomst')).toContainText('Testklant Smit');
    await expect(page.locator('.lijst-uitkomst')).not.toContainText('Testklant Bakker');
    await page.getByLabel('Zoek op klant of nummer').fill('-002');
    await expect(page.locator('.lijst-uitkomst')).toContainText('Testklant Bakker');
    await page.getByLabel('Zoek op klant of nummer').fill('');
    await groep.getByRole('button', { name: 'Betaald' }).click();
    await page.getByLabel('Zoek op klant of nummer').fill('bakker');
    await expect(page.locator('.lijst-uitkomst')).toHaveText(/Geen betaalde facturen gevonden/);
  });

  test('lege lijst: "Nog geen facturen." met "+ Nieuwe factuur"', async ({ page }) => {
    await open(page, '/beheer', { opslag: 'leeg' });
    await expect(page.getByText('Nog geen facturen.')).toBeVisible();
    await expect(page.getByRole('link', { name: '+ Nieuwe factuur' })).toHaveCount(2);
  });

  test('zonder opslag (503): een nette melding, geen leeg formulier', async ({ page }) => {
    for (const adres of ['', '#factuur/nieuw', '#facturen/instellingen', '#factuur/2']) {
      await open(page, '/beheer' + adres, { opslag: 'geen' });
      await expect(page.getByText('De facturen zijn nog niet beschikbaar: de opslag is nog niet ingesteld.')).toBeVisible();
      await expect(page.locator('#paneel-facturen input, #paneel-facturen form')).toHaveCount(0);
    }
  });

  test('tekst van gebruikers staat letterlijk in beeld (geen HTML)', async ({ page, request, baseURL }) => {
    const sessie = uniek();
    const h = { 'x-testrol': 'schrijven', 'x-testsessie': sessie, Origin: new URL(baseURL).origin };
    const k = await (await request.post('/api/beheer/klanten', { headers: h, data: { naam: '<b>Vet</b> "klant"' } })).json();
    await request.post('/api/beheer/facturen', { headers: h, data: { klant_id: k.klant.id, regels: [{ omschrijving: '<img src=x onerror=alert(1)>', aantal: '1', prijs: '1', tarief: 21 }] } });
    await open(page, '/beheer', { sessie });
    await expect(page.locator('#paneel-facturen')).toContainText('<b>Vet</b> "klant"');
    expect(await page.locator('#paneel-facturen b').count()).toBe(0);
  });
});

// ---------- Rol lezen (criterium 16, O2, O11) ----------
test.describe('facturen: rol lezen', () => {
  test('lezen ziet lijst, factuur en instellingen, maar geen knoppen of velden om te maken of te wijzigen', async ({ page }) => {
    const verboden = /\+ Nieuwe factuur|^Opslaan$|Definitief maken|Betaling vastleggen|Creditfactuur maken|^Wijzig|Concept weghalen|Regel weghalen|Kraamcadeaubox|Vrije regel|Korting/;
    for (const adres of ['', '#factuur/2', '#factuur/3', '#facturen/instellingen']) {
      await open(page, '/beheer' + adres, { rol: 'lezen' });
      await expect(page.locator('#paneel-facturen h2')).toBeVisible();
      await expect(page.getByText('Je kijkt mee (alleen lezen)')).toBeVisible();
      const teksten = await page.locator('#paneel-facturen button, #paneel-facturen a').allTextContents();
      expect(teksten.filter((t) => verboden.test(t.trim())), `geen schrijfknoppen op ${adres || 'de lijst'}`).toEqual([]);
      expect(await page.locator('#paneel-facturen form, #paneel-facturen textarea, #paneel-facturen input:not([type=search])').count(), `geen velden op ${adres}`).toBe(0);
    }
    await open(page, '/beheer#factuur/2', { rol: 'lezen' });
    await expect(page.getByRole('link', { name: 'Opslaan als PDF' })).toBeVisible();
    await open(page, '/beheer#factuur/nieuw', { rol: 'lezen' });
    await expect(page).toHaveURL(/#facturen$/);
  });
});

// ---------- Factuur maken (criteria 24, 25, 27; O5–O9) ----------
test.describe('facturen: factuur maken', () => {
  test('criterium 25: van "Nieuwe factuur" tot printweergave in hooguit 8 handelingen, zonder horizontaal scrollen (390 × 844)', async ({ page }, info) => {
    test.skip(!MOBIEL.includes(info.project.name), 'alleen op de telefoon');
    await open(page);
    let handelingen = 0;
    const stap = async (doe) => { await doe(); handelingen++; expect(await geenHorizontaalScrollen(page), `stap ${handelingen}: geen horizontaal scrollen`).toBe(true); };
    await stap(() => page.getByRole('link', { name: '+ Nieuwe factuur' }).tap());
    await stap(() => page.getByLabel('Zoek een klant').fill('jans'));
    await stap(() => page.getByRole('button', { name: /Testklant Jansen/ }).tap());
    await stap(() => page.getByRole('button', { name: '+ Kraamcadeaubox' }).tap());
    await stap(() => page.getByLabel('Thema').selectOption('Vos'));
    await stap(() => page.getByLabel('Kledingmaat').selectOption('50'));
    await stap(() => page.getByRole('button', { name: /^€ 35/ }).tap());
    await expect(page.locator('.regel textarea').first()).toHaveValue('Kraamcadeaubox € 35 (knuffel, swaddle, broekje), thema Vos, kledingmaat 50');
    await expect(page.locator('.regel .seg-radio[value="21"]').first()).toBeChecked();
    await expect(page.locator('.tot-kort')).toHaveText('€ 35,00');
    await page.getByRole('button', { name: 'Bekijken' }).tap();
    handelingen++;
    await page.waitForURL(/\/beheer\/print\/\d+$/);
    await wachtOpRust(page);
    await expect(page.locator('main')).toContainText('Kraamcadeaubox € 35 (knuffel, swaddle, broekje), thema Vos, kledingmaat 50');
    await expect(page.locator('main')).toContainText('Testklant Jansen');
    await expect(page.locator('.totalen')).toContainText('€ 35,00');
    await expect(page.locator('.totalen')).toContainText('€ 6,07');
    expect(handelingen).toBeLessThanOrEqual(8);
    expect(await geenHorizontaalScrollen(page)).toBe(true);
  });

  test('O5–O7, criterium 27: één kolom, velden ≥ 48 px, tekst 16 px, tikdoelen ≥ 44 px; tarief 21 % · 9 % · 0 %; formaten 2 × 2 (≥ 64 px)', async ({ page }, info) => {
    test.skip(info.project.name === 'iphone', 'WebKit: zelfde opmaak als mobiel');
    await open(page, '/beheer#factuur/nieuw');
    await page.getByRole('button', { name: '+ Nieuwe klant' }).click();
    await page.getByRole('button', { name: '+ Vrije regel' }).click();
    await page.getByRole('button', { name: '+ Kraamcadeaubox' }).click();
    for (const d of await page.locator('details').all()) await d.evaluate((e) => { e.open = true; });
    // volgorde Klant → Regels → Totaal → Datums → Meer → Definitief maken
    const tops = await page.evaluate(() => ['#f-klant', '#f-regels', '.groep-totaal', 'details:nth-of-type(1)', 'details:nth-of-type(2)', '.onderaan'].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().top)));
    if (page.viewportSize().width < 1025) for (let i = 1; i < tops.length; i++) expect(tops[i], `volgorde ${i}`).toBeGreaterThan(tops[i - 1]);
    // tarief: drie keuzerondjes in een fieldset, 21 % gekozen, gekozen = vet en omgekeerd
    const tarief = page.locator('.regel fieldset.tarief').first();
    await expect(tarief.getByRole('radio')).toHaveCount(3);
    await expect(tarief.getByRole('radio', { name: '21 %' })).toBeChecked();
    const gekozen = await tarief.locator('.seg-radio:checked + label').evaluate((l) => [getComputedStyle(l).fontWeight, getComputedStyle(l).backgroundColor]);
    expect(Number(gekozen[0])).toBeGreaterThanOrEqual(600);
    expect(gekozen[1]).toBe('rgb(32, 32, 32)');
    // nergens een tabel met regels; elke regel een kaart
    await expect(page.locator('form table:not(.tot)')).toHaveCount(0);
    await expect(page.locator('.regel.kaart')).toHaveCount(1);
    // formaten
    const fm = await page.locator('.formaat').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), h: r.height }; }));
    expect(fm).toHaveLength(4);
    for (const f of fm) expect(f.h).toBeGreaterThanOrEqual(64);
    if (page.viewportSize().width <= 760) {
      expect(fm[0].y).toBe(fm[1].y); expect(fm[2].y).toBe(fm[3].y); expect(fm[2].y).toBeGreaterThan(fm[0].y);
      expect(fm[0].x).toBe(fm[2].x);
    }
    const m = await meet(page);
    expect(m.klein, 'tikdoelen ≥ 44 px').toEqual([]);
    expect(m.veldLaag, 'velden ≥ 48 px').toEqual([]);
    expect(m.kleineTekst, 'tekst ≥ 16 px').toEqual([]);
    expect(m.buiten, 'niets buiten beeld').toEqual([]);
    expect(m.scrollt, 'geen horizontaal scrollen').toBe(false);
    // zoom niet geblokkeerd; autocomplete op de klantvelden
    expect(await page.locator('meta[name=viewport]').getAttribute('content')).not.toMatch(/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1\b/);
    await expect(page.locator('#k-naam')).toHaveAttribute('autocomplete', 'name');
    await expect(page.locator('#k-postcode')).toHaveAttribute('autocomplete', 'postal-code');
  });

  test('O8: totaal rekent mee (blok en balk gelijk, binnen 100 ms) en wordt één keer voorgelezen; 0 % vraagt een reden', async ({ page }) => {
    await open(page, '/beheer#factuur/nieuw');
    await page.getByRole('button', { name: '+ Vrije regel' }).click();
    await page.locator('.regel textarea').fill('Testproduct');
    const prijs = page.getByLabel('Prijs per stuk incl. btw');
    await prijs.fill('10,90');
    const t0 = Date.now();
    await page.locator('.regel .seg label', { hasText: '9 %' }).click();
    await expect(page.locator('.tot-kort')).toHaveText('€ 10,90', { timeout: 100 });
    expect(Date.now() - t0).toBeLessThan(1000);
    await expect(page.locator('table.tot')).toContainText('Btw 9 %€ 0,90');
    await expect(page.locator('table.tot')).toContainText('Excl. btw 9 %€ 10,00');
    await page.getByLabel('Aantal').fill('2');
    await expect(page.locator('.tot-kort')).toHaveText('€ 21,80');
    await expect(page.locator('table.tot tr.som td')).toHaveText('€ 21,80');
    await expect(page.locator('#tot-live')).toHaveAttribute('aria-live', 'polite');
    await expect(page.locator('#tot-live')).toHaveText('Totaal € 21,80', { timeout: 3000 });
    await expect(page.getByLabel('Reden 0 % btw')).toBeHidden();
    await page.locator('.regel .seg label', { hasText: '0 %' }).click();
    await expect(page.getByLabel('Reden 0 % btw')).toBeVisible();
    // korting: minbedrag met omschrijving Korting
    await page.getByRole('button', { name: '+ Korting' }).click();
    await expect(page.locator('.regel textarea').nth(1)).toHaveValue('Korting');
    await page.locator('.regel').nth(1).getByLabel('Prijs per stuk incl. btw').fill('-1,80');
    await expect(page.locator('.tot-kort')).toHaveText('€ 20,00');
  });

  test('O9: de vaste balk staat op 390 × 664 in beeld en bedekt nooit een veld met focus', async ({ page }, info) => {
    test.skip(!MOBIEL.includes(info.project.name), 'alleen op de telefoon');
    await page.setViewportSize({ width: 390, height: 664 });
    await open(page, '/beheer#factuur/3');
    await page.locator('details').nth(1).evaluate((e) => { e.open = true; });
    const balk = page.locator('.vast');
    for (const id of ['#f-opmerkingen', '#f-al_betaald', '.regel textarea', '#f-titel']) {
      await page.locator(id).first().focus();
      await page.waitForTimeout(150);
      const [b, v] = [await balk.boundingBox(), await page.locator(id).first().boundingBox()];
      expect(b.y + b.height, 'balk in beeld').toBeLessThanOrEqual(664 + 1);
      expect(b.y, 'balk in beeld').toBeGreaterThanOrEqual(0);
      expect(v.y + v.height, `${id} niet onder de balk`).toBeLessThanOrEqual(b.y + 1);
    }
    await expect(balk.getByRole('button', { name: 'Definitief maken' })).toHaveCount(0);
    await expect(balk.getByRole('button', { name: 'Concept weghalen' })).toHaveCount(0);
    expect(await page.locator('.vast').evaluate((e) => getComputedStyle(e).position)).toBe('sticky');
  });

  test('foutmeldingen bij het veld; de invoer blijft staan (criterium 15)', async ({ page }) => {
    await open(page, '/beheer#factuur/nieuw');
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.locator('.fout').first()).toHaveText(/Kies een klant/);
    await page.getByRole('button', { name: '+ Nieuwe klant' }).click();
    await page.getByLabel('Naam').fill('Testklant Fout');
    await page.getByLabel('E-mail (optioneel)').fill('fout@@voorbeeld.test');
    await page.getByRole('button', { name: 'Opslaan' }).click();
    const email = page.locator('#k-email');
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(email).toBeFocused();
    await expect(email).toHaveValue('fout@@voorbeeld.test');
    const foutId = (await email.getAttribute('aria-describedby')).split(' ').find((x) => x.startsWith('fout-'));
    await expect(page.locator('#' + foutId)).toContainText('e-mailadres');
    await email.fill('');
    await page.getByRole('button', { name: '+ Vrije regel' }).click();
    await page.getByLabel('Prijs per stuk incl. btw').fill('vijf');
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.getByLabel('Prijs per stuk incl. btw')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('.regel .fout')).toHaveText('Vul een prijs in, bijvoorbeeld 35,00.');
    await expect(page.getByLabel('Prijs per stuk incl. btw')).toHaveValue('vijf');
    await page.getByLabel('Prijs per stuk incl. btw').fill('35');
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.locator('#factuur-status')).toHaveText('Concept opgeslagen.');
    await expect(page).toHaveURL(/#factuur\/\d+$/);
    await expect(page.locator('.fout')).toHaveCount(0);
    // definitief maken zonder adres: meldingen bij de klantvelden
    await page.getByRole('button', { name: 'Definitief maken' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Definitief maken' }).click();
    await expect(page.locator('#k-straat')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText(/Vul het adres van de klant in, bijvoorbeeld Dorpsstraat 1\. Dat moet op een definitieve factuur staan\./)).toBeVisible();
  });

  test('zonder btw-id en IBAN opent "Definitief maken" niet, maar volgt een melding met een link naar Instellingen', async ({ page }) => {
    await open(page, '/beheer#factuur/3', { opslag: 'zonder-instellingen' });
    await page.getByRole('button', { name: 'Definitief maken' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('Vul eerst je btw-id en IBAN in bij Instellingen.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Naar Instellingen' })).toHaveAttribute('href', '#facturen/instellingen');
  });
});

// ---------- Definitief maken, betalen, credit (criteria 9, 10, 29; O10–O12) ----------
test.describe('facturen: definitief, betaling en creditfactuur', () => {
  test('O10: bevestigen in een modaal venster; focus op Annuleren; Esc sluit; daarna status en focus op de kop', async ({ page }, info) => {
    if (MOBIEL.includes(info.project.name)) await page.setViewportSize({ width: 390, height: 664 });
    await open(page, '/beheer#factuur/3');
    const knop = page.getByRole('button', { name: 'Definitief maken' });
    await knop.click();
    const dlg = page.getByRole('dialog', { name: 'Factuur definitief maken?' });
    await expect(dlg).toBeVisible();
    await expect(dlg.getByRole('button', { name: 'Annuleren' })).toBeFocused();
    await expect(dlg).toContainText('Testklant de Vries');
    await expect(dlg).toContainText('€ 50,00');
    await expect(dlg).toContainText(/\d\d-\d\d-20\d\d/);
    await expect(dlg).toContainText('Daarna kun je hem niet meer wijzigen of weghalen.');
    expect(await dlg.evaluate((d) => d.matches(':modal'))).toBe(true);
    const box = await dlg.boundingBox();
    const vp = page.viewportSize();
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, 'past zonder scrollen').toBeLessThanOrEqual(vp.height);
    expect(await dlg.evaluate((d) => d.scrollHeight <= d.clientHeight)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
    await expect(knop).toBeFocused();
    await knop.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Definitief maken' }).click();
    const kop = page.getByRole('heading', { level: 2, name: /Factuur 20\d\d-003/ });
    await expect(kop).toBeFocused();
    await expect(page.locator('#factuur-status')).toHaveText(/Factuur 20\d\d-003 is definitief/);
    // O11: geen velden of knoppen om te wijzigen; PDF is de hoofdknop
    await expect(page.locator('#paneel-facturen textarea, #paneel-facturen form:not(.betaal-form)')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Concept weghalen|Definitief maken|Opslaan/ })).toHaveCount(0);
    await expect(page.locator('.knop-hoofd')).toHaveText(['Opslaan als PDF']);
    // in de lijst open met nummer
    await page.goto('/beheer#facturen');
    await expect(page.locator('#paneel-facturen')).toContainText(/20\d\d-003/);
  });

  test('O11: betaling vastleggen (bedrag staat op het openstaande bedrag); daarna "Betaald op" met wie en wanneer', async ({ page }) => {
    await open(page, '/beheer#factuur/2');
    await expect(page.locator('.betaling .stand')).toHaveText(/^Open · nog te betalen € 154,25 · vervalt \d\d-\d\d-20\d\d$/);
    const knop = page.getByRole('button', { name: 'Betaling vastleggen' });
    await expect(knop).toHaveAttribute('aria-expanded', 'false');
    await knop.click();
    await expect(knop).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByLabel('Bedrag')).toHaveValue('154,25');
    await expect(page.getByLabel('Bedrag')).toBeFocused();
    await page.getByLabel('Bedrag').fill('200');
    await page.locator('.betaal-form').getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.locator('.betaal-form .fout')).toContainText('meer dan het totaal');
    await page.getByLabel('Bedrag').fill('154,25');
    await page.getByLabel('Datum').fill('2027-01-10');
    await page.locator('.betaal-form').getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.locator('.betaling .stand')).toHaveText('Betaald op 10-01-2027');
    await expect(page.locator('.betaling')).toContainText(/Vastgelegd door schrijver@voorbeeld\.test op \d\d-\d\d-20\d\d \d\d:\d\d/);
    await expect(page.locator('#factuur-status')).toHaveText('Betaling vastgelegd.');
    await expect(page.getByRole('button', { name: 'Betaling vastleggen' })).toHaveCount(0);
    await expect(page.locator('.paneel-kop .status')).toHaveText('Betaald');
  });

  test('O12: creditfactuur maken na bevestiging; herkenbaar in de lijst, op het scherm en op papier', async ({ page }) => {
    const sessie = await open(page, '/beheer#factuur/1');
    const knop = page.getByRole('button', { name: 'Creditfactuur maken' });
    await expect(knop).toBeVisible();
    await knop.click();
    const dlg = page.getByRole('dialog', { name: 'Creditfactuur maken?' });
    await expect(dlg).toContainText(/Je maakt een creditfactuur van − € 80,00 bij 20\d\d-001\. Je kunt hem eerst nakijken\./);
    await expect(dlg.getByRole('button', { name: 'Annuleren' })).toBeFocused();
    await dlg.getByRole('button', { name: 'Creditfactuur maken' }).click();
    await expect(page.getByRole('heading', { level: 2, name: /Creditfactuur \(concept\)/ })).toBeVisible();
    await expect(page.locator('.credit-regel')).toHaveText(/Creditfactuur bij factuur 20\d\d-001/);
    await expect(page.getByLabel('Prijs per stuk incl. btw')).toHaveValue('-80,00');
    await expect(page.locator('.tot-kort')).toHaveText('− € 80,00');
    await expect(page.getByLabel('Betaallink (optioneel)')).toHaveCount(0);
    await expect(page.locator('#f-klant')).toContainText('Testklant Smit');
    await expect(page.locator('#f-klant')).toContainText('De klant van een creditfactuur ligt vast.');
    await expect(page.locator('#f-klant').getByRole('button')).toHaveCount(0);
    await expect(page.locator('#k-zoek')).toHaveCount(0);
    // meer crediteren dan op de factuur: melding bij het totaal, niets opgeslagen
    await page.getByLabel('Prijs per stuk incl. btw').fill('-90');
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.locator('#f-totaal .fout')).toContainText('meer dan de € 80,00');
    await page.getByLabel('Prijs per stuk incl. btw').fill('-80,00');
    await page.getByRole('button', { name: 'Creditfactuur definitief maken' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Definitief maken' }).click();
    await expect(page.getByRole('heading', { level: 2, name: /Creditfactuur 20\d\d-\d{3}/ })).toBeFocused();
    await expect(page.locator('.paneel-kop .status')).toHaveText('Credit');
    await expect(page.locator('.betaling')).toHaveCount(0);
    const printHref = await page.getByRole('link', { name: 'Opslaan als PDF' }).getAttribute('href');
    await page.goto('/beheer#facturen');
    await expect(page.locator('#paneel-facturen')).toContainText('− € 80,00');
    await expect(page.locator('.status:visible', { hasText: 'Credit' })).toHaveCount(1);
    await page.goto(printHref);
    await expect(page.locator('h1')).toHaveText('Creditfactuur');
    await expect(page.locator('.credit-ref')).toHaveText(/Bij factuur 20\d\d-001 van \d{1,2} \w+ 20\d\d/);
    await expect(page.locator('main')).not.toContainText('IBAN');
    await expect(page.locator('main')).not.toContainText('Graag betalen');
    await expect(page.locator('.totalen')).toContainText('Totaal creditfactuur− € 80,00');
    // de originele factuur toont nu een link naar de credit en geen knop meer
    await open(page, '/beheer#factuur/1', { sessie });
    await expect(page.getByRole('button', { name: 'Creditfactuur maken' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'creditfactuur' })).toBeVisible();
  });

  test('concept weghalen met bevestiging', async ({ page }) => {
    await open(page, '/beheer#factuur/3');
    await page.getByRole('button', { name: 'Concept weghalen' }).click();
    await page.getByRole('dialog', { name: 'Concept weghalen?' }).getByRole('button', { name: 'Weghalen' }).click();
    await expect(page).toHaveURL(/#facturen$/);
    await expect(page.locator('#paneel-facturen')).not.toContainText('Testklant de Vries');
  });
});

// ---------- Ronde 2 ontwerpgate: zichtbare statusmelding, volgorde, ruimte ----------
test.describe('facturen: statusmelding en volgorde (ontwerpgate ronde 2)', () => {
  async function zichtbaarOnderKop(page) {
    const melding = page.locator('#factuur-status');
    await expect(melding).toBeVisible();
    await expect(melding).toHaveAttribute('role', 'status');
    const m = await melding.evaluate((e) => {
      const s = getComputedStyle(e);
      const kop = e.previousElementSibling;
      const balk = document.querySelector('.vast');
      const r = e.getBoundingClientRect();
      return { bg: s.backgroundColor, kleur: s.color, grootte: s.fontSize, onderKop: !!kop && (kop.matches('.paneel-kop') || kop.matches('.balkje')),
        afstand: Math.round(r.top - kop.getBoundingClientRect().bottom), sr: e.classList.contains('sr-only'),
        overlap: balk ? !(r.bottom <= balk.getBoundingClientRect().top || r.top >= balk.getBoundingClientRect().bottom) : false };
    });
    expect(m.bg, 'grijsblauw').toBe('rgb(224, 230, 231)');
    expect(m.kleur, 'inkt').toBe('rgb(32, 32, 32)');
    expect(m.grootte).toBe('16px');
    expect(m.onderKop, 'direct onder de paginakop').toBe(true);
    expect(m.afstand).toBeGreaterThanOrEqual(0);
    expect(m.afstand).toBeLessThanOrEqual(24);
    expect(m.sr).toBe(false);
    expect(m.overlap, 'nooit onder de vaste balk').toBe(false);
  }

  test('melding zichtbaar onder de kop bij Opslaan, Definitief, Betaling vastgelegd en Instellingen opgeslagen; blijft staan tot de volgende wijziging', async ({ page }) => {
    await open(page, '/beheer#factuur/3');
    await expect(page.locator('#factuur-status')).toBeHidden();
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.locator('#factuur-status')).toHaveText('Concept opgeslagen.');
    await zichtbaarOnderKop(page);
    await page.waitForTimeout(2000);
    await expect(page.locator('#factuur-status'), 'blijft staan').toHaveText('Concept opgeslagen.');
    await page.locator('#f-titel').evaluate((e) => { e.closest('details').open = true; });
    await page.locator('#f-titel').fill('Nieuwe titel');
    await expect(page.locator('#factuur-status'), 'weg bij de volgende wijziging').toBeHidden();
    await page.getByRole('button', { name: 'Definitief maken' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Definitief maken' }).click();
    await expect(page.locator('#factuur-status')).toHaveText(/Factuur 20\d\d-003 is definitief/);
    await zichtbaarOnderKop(page);
    await page.getByRole('button', { name: 'Betaling vastleggen' }).click();
    await page.locator('.betaal-form').getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.locator('#factuur-status')).toHaveText('Betaling vastgelegd.');
    await zichtbaarOnderKop(page);
    await page.goto('/beheer#facturen/instellingen');
    await expect(page.locator('#factuur-status'), 'weg op een ander scherm').toBeHidden();
    await page.getByRole('button', { name: 'Opslaan' }).click(); // het testnummer is geen geldig IBAN: geen melding
    await expect(page.locator('#factuur-status')).toBeHidden();
    await page.getByLabel('IBAN').fill('');
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.locator('#factuur-status')).toHaveText('Instellingen opgeslagen.');
    await zichtbaarOnderKop(page);
  });

  test('definitieve factuur: kop, Opslaan als PDF, dan Betaling; Creditfactuur maken en "Definitief gemaakt door" onderaan', async ({ page }) => {
    await open(page, '/beheer#factuur/2');
    const y = async (sel) => (await page.locator(sel).first().boundingBox()).y;
    const kop = await y('.paneel-kop'); const pdf = await y('a.knop-hoofd'); const bet = await y('.betaling');
    const klant = await y('#g-klant'); const credit = await y('.apart'); const door = await y('p.klein:has-text("Definitief gemaakt door")');
    expect(pdf).toBeGreaterThan(kop);
    expect(bet).toBeGreaterThan(pdf);
    expect(klant).toBeGreaterThan(bet);
    expect(credit).toBeGreaterThan(klant);
    expect(door).toBeGreaterThan(credit);
    // datums breken niet af
    expect(await page.locator('.betaling .stand .nowrap').evaluateAll((els) => els.map((e) => getComputedStyle(e).whiteSpace))).toEqual(['nowrap', 'nowrap']);
  });

  test('snelpaneel: thema en maat onder elkaar op de telefoon, niets afgekapt; "Nog geen regels" verdwijnt; ruimte onder hulpregels', async ({ page }, info) => {
    await open(page, '/beheer#factuur/nieuw');
    await expect(page.getByText('Nog geen regels.', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: '+ Kraamcadeaubox' }).click();
    await expect(page.getByText('Nog geen regels.', { exact: false })).toBeHidden();
    const [thema, maat] = [await page.getByLabel('Thema').boundingBox(), await page.getByLabel('Kledingmaat').boundingBox()];
    if (page.viewportSize().width <= 760) expect(maat.y, 'onder elkaar').toBeGreaterThan(thema.y + thema.height);
    for (const sel of ['#snel-thema', '#snel-maat']) {
      const past = await page.locator(sel).evaluate((e) => {
        const c = document.createElement('canvas').getContext('2d'); const s = getComputedStyle(e);
        c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
        const breedste = Math.max(...[...e.options].map((o) => c.measureText(o.text).width));
        return breedste + parseFloat(s.paddingLeft) + 28 <= e.clientWidth;
      });
      expect(past, `${sel}: langste keuze past`).toBe(true);
    }
    const snel = await page.locator('.snel').boundingBox();
    const legend = await page.locator('#f-regels > legend').boundingBox();
    expect(snel.y - (legend.y + legend.height), 'snelpaneel niet tegen de kop').toBeGreaterThanOrEqual(8);
    const hulp = await page.locator('#k-zoek-hulp').boundingBox();
    const zoek = await page.locator('#k-zoek').boundingBox();
    expect(Math.round(zoek.y - (hulp.y + hulp.height)), '8 px tussen hulpregel en veld').toBeGreaterThanOrEqual(8);
    await page.getByRole('button', { name: /^€ 35/ }).click();
    const nr = await page.locator('.regel-nr').boundingBox();
    const oms = await page.locator('.regel label.veld').first().boundingBox();
    expect(oms.y - (nr.y + nr.height), 'ruimte onder "Regel 1"').toBeGreaterThanOrEqual(10);
    expect(info.project.name).toBeTruthy();
  });

  test('na Opslaan in de vaste balk (390 × 664, gescrold): "Opgeslagen" in de balk, geen sprong, focus en scrollpositie blijven (ronde 3)', async ({ page }, info) => {
    test.skip(!MOBIEL.includes(info.project.name), 'alleen op de telefoon');
    await page.setViewportSize({ width: 390, height: 664 });
    await open(page, '/beheer#factuur/3');
    await page.locator('.groep-totaal').scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 200));
    const scrollVoor = await page.evaluate(() => window.scrollY);
    expect(scrollVoor).toBeGreaterThan(300);
    // wat je ziet: het totalenblok staat na het opslaan op dezelfde plek op het scherm (de melding boven in de pagina
    // verlengt de pagina, scroll-anchoring houdt de inhoud in beeld stil)
    const plekVoor = Math.round((await page.locator('.groep-totaal').boundingBox()).y);
    const balk = page.locator('.vast');
    const voor = await balk.evaluate((b) => [...b.children].map((c) => { const r = c.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width), Math.round(r.height)]; }));
    const knop = balk.getByRole('button', { name: 'Opslaan' });
    await knop.click();
    const melding = balk.locator('.balk-melding');
    await expect(melding).toBeVisible();
    await expect(melding).toHaveText('Opgeslagen');
    await expect(melding).toHaveAttribute('aria-hidden', 'true'); // voorlezen gaat via #factuur-status, niet dubbel
    await expect(page.locator('#factuur-status')).toHaveText('Concept opgeslagen.');
    await expect(page.locator('#factuur-status'), 'de melding onder de kop blijft').toBeAttached();
    const stijl = await melding.evaluate((e) => [getComputedStyle(e).fontSize, getComputedStyle(e).color]);
    expect(stijl).toEqual(['16px', 'rgb(32, 32, 32)']);
    const b = await melding.boundingBox();
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.y + b.height, 'in beeld').toBeLessThanOrEqual(664);
    await expect(balk.locator('.tot-kort')).toBeHidden();
    const na = await balk.evaluate((bk) => [...bk.children].map((c) => { const r = c.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width), Math.round(r.height)]; }));
    expect(na, 'geen layoutsprong in de balk').toEqual(voor);
    await expect(knop, 'focus blijft').toBeFocused();
    expect(Math.abs(Math.round((await page.locator('.groep-totaal').boundingBox()).y) - plekVoor), 'scrollpositie blijft (inhoud staat stil)').toBeLessThanOrEqual(2);
    // na ca. 3 s weer het totaal
    await expect(melding).toBeHidden({ timeout: 4500 });
    await expect(balk.locator('.tot-kort')).toHaveText('€ 50,00');
    // tot de volgende invoer: verdwijnt meteen bij typen
    await knop.click();
    await expect(melding).toBeVisible();
    await page.locator('.regel textarea').first().fill('Andere omschrijving');
    await expect(melding).toBeHidden();
  });

  test('WCAG 2.5.3: de toegankelijke naam begint met de zichtbare tekst (ook met aria-label) op alle factuurschermen (ronde 4)', async ({ page }) => {
    const controleer = async (wat) => {
      const fout = await page.evaluate(() => {
        const norm = (t) => (t || '').replace(/\s+/g, ' ').trim().toLowerCase();
        return [...document.querySelectorAll('button, a[href], [role=button], [role=tab]')].filter((e) => e.getBoundingClientRect().width > 0 && e.hasAttribute('aria-label'))
          .map((e) => [norm(e.innerText), norm(e.getAttribute('aria-label'))]).filter(([zichtbaar, naam]) => zichtbaar && !naam.startsWith(zichtbaar))
          .map(([z, n]) => `"${z}" ≠ "${n}"`);
      });
      expect(fout, wat).toEqual([]);
    };
    await open(page, '/beheer#factuur/3');
    await page.getByRole('button', { name: '+ Kraamcadeaubox' }).click();
    await controleer('concept met snelpaneel');
    await expect(page.getByRole('button', { name: /^Wijzig gegevens van Testklant de Vries$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Regel weghalen: regel 1' })).toBeVisible();
    const naam = await page.locator('.formaat').first().evaluate((e) => e.textContent.replace(/\s+/g, ' ').trim());
    expect(naam).toMatch(/^€ 35 3 producten knuffel, swaddle, broekje · regel toevoegen$/);
    for (const adres of ['#facturen', '#factuur/2', '#facturen/instellingen']) { await page.goto('/beheer' + adres); await wachtOpRust(page); await controleer(adres); }
  });

  test('foutsamenvatting plakt niet tegen de kop', async ({ page }) => {
    await open(page, '/beheer#factuur/nieuw');
    await page.getByRole('button', { name: 'Opslaan' }).click();
    const fout = await page.locator('.factuur-form > .melding').boundingBox();
    const kop = await page.locator('#facturen-app > .paneel-kop').boundingBox();
    expect(fout.y - (kop.y + kop.height)).toBeGreaterThanOrEqual(12);
  });
});

// ---------- Instellingen (O13) ----------
test.describe('facturen: instellingen', () => {
  // een IBAN met een kloppend controlegetal, hier uitgerekend (er staat geen IBAN letterlijk in de repo)
  const maakIban = (land, bban) => {
    const s = `${bban}${land}00`.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
    let rest = 0; for (const c of s) rest = (rest * 10 + Number(c)) % 97;
    return `${land}${String(98 - rest).padStart(2, '0')}${bban}`;
  };

  test('drie groepen, IBAN in groepjes van 4, foutmelding bij het veld, betaalzin volgt de termijn, geen startnummer', async ({ page }) => {
    await open(page, '/beheer#facturen/instellingen');
    await expect(page.locator('legend')).toHaveText(['Je bedrijf', 'Btw', 'Betalen']);
    await expect(page.getByLabel('IBAN')).toHaveValue('NL00 TEST 0000 0000 00');
    await expect(page.getByLabel('IBAN')).toHaveAttribute('autocapitalize', 'characters');
    await expect(page.getByLabel('IBAN')).toHaveAttribute('spellcheck', 'false');
    await expect(page.getByText('NL, 9 cijfers, B en 2 cijfers.')).toBeVisible();
    await expect(page.locator('#betaalzin-voorbeeld')).toHaveText('Op de factuur: Graag betalen binnen 30 dagen o.v.v. het factuurnummer.');
    await page.getByLabel('Betaaltermijn in dagen').fill('14');
    await expect(page.locator('#betaalzin-voorbeeld')).toHaveText('Op de factuur: Graag betalen binnen 14 dagen o.v.v. het factuurnummer.');
    await expect(page.getByLabel(/startnummer|voorwaarden/i)).toHaveCount(0);
    // het testnummer is geen geldig IBAN: melding bij het veld
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.getByLabel('IBAN')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('IBAN')).toBeFocused();
    const iban = maakIban('NL', 'TEST' + '0123456789');
    await page.getByLabel('IBAN').fill(iban.toLowerCase());
    await page.getByLabel('IBAN').blur();
    await expect(page.getByLabel('IBAN')).toHaveValue(iban.replace(/(.{4})(?=.)/g, '$1 '));
    await page.getByLabel('Btw-id').fill('NL12345678B01');
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.getByLabel('Btw-id')).toHaveAttribute('aria-invalid', 'true');
    await page.getByLabel('Btw-id').fill('NL000000000B00');
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.locator('#factuur-status')).toHaveText('Instellingen opgeslagen.');
    await expect(page.locator('[aria-invalid]')).toHaveCount(0);
  });

  test('rol lezen ziet de instellingen als tekst', async ({ page }) => {
    await open(page, '/beheer#facturen/instellingen', { rol: 'lezen' });
    await expect(page.locator('#paneel-facturen input')).toHaveCount(0);
    await expect(page.locator('#paneel-facturen')).toContainText('NL00 TEST 0000 0000 00');
    await expect(page.locator('#paneel-facturen')).toContainText('Graag betalen binnen 30 dagen');
  });
});

// ---------- Printweergave en A4 (criteria 20–23, O14–O18) ----------
const paginas = (pdf) => (pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
function pdfTekst(pdf) {
  try { return execFileSync('pdftotext', ['-layout', '-', '-'], { input: pdf, stdio: ['pipe', 'pipe', 'ignore'] }).toString('utf8'); } catch { return null; }
}

test.describe('facturen: printweergave en A4', () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'desktop', 'page.pdf alleen in Chromium op desktop'); });

  async function maakFactuur(request, baseURL, sessie, { regels, extra = {} }) {
    const h = { 'x-testrol': 'schrijven', 'x-testsessie': sessie, Origin: new URL(baseURL).origin };
    const k = await (await request.post('/api/beheer/klanten', { headers: h, data: { naam: 'Testklant Lang', straat: 'Teststraat 1', postcode: '1234 AB', plaats: 'Voorbeelddorp', email: 'lang@voorbeeld.test' } })).json();
    const f = await (await request.post('/api/beheer/facturen', { headers: h, data: { klant_id: k.klant.id, uitgiftedatum: '2027-01-04', vervaldatum: '2027-02-03', regels, ...extra } })).json();
    const d = await (await request.post(`/api/beheer/facturen/${f.factuur.id}/definitief`, { headers: h, data: { versie: f.factuur.versie } })).json();
    expect(d.nummer, JSON.stringify(d)).toMatch(/^2027-\d{3}$/);
    return f.factuur.id;
  }

  test('criterium 22: 8 regels = precies 1 pagina A4 met W1–W10 als tekst en zonder knoppen; titel = bestandsnaam', async ({ page }) => {
    await open(page, '/beheer/print/2');
    await expect(page).toHaveTitle(/^Factuur 20\d\d-002 LUX mini$/);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#opslaan-pdf')).toBeHidden();
    await expect(page.locator('.scherm.boven')).toBeHidden();
    expect(await page.locator('button:visible, a.terug:visible').count(), 'geen knoppen in de print').toBe(0);
    const tekst = await page.locator('main').innerText();
    const W = {
      W1: ['LUX mini', 'Sperwerstraat 10', '6035 GH', 'Ospel'], W2: ['Testklant Bakker', 'Proefweg 22', '2345 BC', 'Teststad'], W3: ['Btw-id NL000000000B00'], W4: ['KvK 78234654'],
      W5: ['Factuurdatum'], W6: [/20\d\d-002/], W7: ['Testproduct speenkoord', 'Aantal'], W8: ['Leverdatum'], W9: ['Bedrag excl. btw 21 %', 'Btw 21 %', 'Bedrag excl. btw 9 %', 'Btw 9 %', '€ 42,23', '€ 0,90'], W10: ['Prijs excl. btw', '€ 8,22', 'Prijs incl. btw', '€ 9,95'],
    };
    for (const [eis, stukken] of Object.entries(W)) for (const s of stukken) expect(tekst, `${eis}: ${s}`).toMatch(s instanceof RegExp ? s : new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')); // kopjes staan in hoofdletters (text-transform)
    const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true });
    expect(paginas(pdf)).toBe(1);
    const pt = pdfTekst(pdf);
    if (pt !== null) {
      for (const s of ['LUX mini', 'Sperwerstraat 10', 'Testklant Bakker', 'NL000000000B00', '78234654', 'Factuurdatum', 'Leverdatum', 'Bedrag excl. btw 9 %', 'Totaal incl. btw', 'NL00 TEST 0000 0000 00']) expect(pt, `PDF bevat ${s}`).toContain(s);
      expect(pt).not.toContain('Opslaan als PDF');
    }
  });

  test('O14: 8 regels met betaallink en opmerking van 300 tekens blijft 1 pagina; 30 regels lopen door op pagina 2 met herhaalde kop', async ({ page, request, baseURL }) => {
    const sessie = uniek();
    // ronde 2 (W10: extra kolom "Prijs excl. btw"): een volle factuur = één lange boxregel (drie regels tekst) en zeven gewone regels
    const acht = [{ omschrijving: 'Kraamcadeaubox € 80 (knuffel, swaddle, broekje, sjaaltje, shirtje, douchehandschoen, bijtring of speenkoord), thema Wilgentakjes, kledingmaat 56', aantal: '1', prijs: '80', tarief: 21 },
      ...Array.from({ length: 7 }, (_, i) => ({ omschrijving: `Testregel ${i + 2} met een gewone omschrijving van 50`, aantal: '1', prijs: '12,50', tarief: i === 6 ? 9 : 21 }))];
    const id8 = await maakFactuur(request, baseURL, sessie, { regels: acht, extra: { betaallink: 'https://betalen.voorbeeld.test/' + 'x'.repeat(268), opmerkingen: 'O'.repeat(60) + ' ' + 'p'.repeat(239), titel: 'Testtitel' } });
    await open(page, `/beheer/print/${id8}`, { sessie });
    await page.emulateMedia({ media: 'print' });
    expect(paginas(await page.pdf({ format: 'A4', preferCSSPageSize: true })), 'lange teksten: nog steeds 1 pagina').toBe(1);
    // de betaallink loopt nooit over de rand
    const link = await page.locator('dd.link').evaluate((e) => { const r = e.getBoundingClientRect(); return { right: r.right, blad: document.querySelector('.blad').getBoundingClientRect().right }; });
    expect(link.right).toBeLessThanOrEqual(link.blad + 0.5);

    const dertig = Array.from({ length: 30 }, (_, i) => ({ omschrijving: `Testregel ${i + 1}`, aantal: '1', prijs: '5,00', tarief: 21 }));
    const id30 = await maakFactuur(request, baseURL, sessie, { regels: dertig });
    await open(page, `/beheer/print/${id30}`, { sessie });
    await page.emulateMedia({ media: 'print' });
    const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true });
    expect(paginas(pdf)).toBe(2);
    const css = await page.evaluate(() => ({
      thead: getComputedStyle(document.querySelector('.regels thead')).display,
      tr: getComputedStyle(document.querySelector('.regels tbody tr')).breakInside,
      slot: getComputedStyle(document.querySelector('.slot')).breakInside,
    }));
    expect(css.thead).toBe('table-header-group');
    expect(css.tr).toBe('avoid');
    expect(css.slot).toBe('avoid');
    const pt = pdfTekst(pdf);
    if (pt !== null) {
      const delen = pt.split('\f');
      expect(delen[1], 'kop van de tabel herhaald op pagina 2').toMatch(/OMSCHRIJVING/i);
      expect(pt).toContain('Testregel 30');
      expect(delen[1], 'slotblok niet gebroken').toContain('Totaal incl. btw');
      expect(delen[1]).toContain('IBAN');
      expect(delen[0], 'geen paginavoet op pagina 1').not.toMatch(/pagina 1 van/);
      expect(delen[1], 'paginavoet op pagina 2').toMatch(/Factuur 2027-\d{3} · pagina 2 van 2/);
    }
    const voet = await (await page.request.get(`/beheer/print/${id30}/pagina.css`, { headers: { 'x-testrol': 'schrijven', 'x-testsessie': sessie } })).text();
    expect(voet).toMatch(/@bottom-right \{ content: "Factuur 2027-\d{3} \\00B7  pagina " counter\(page\) " van " counter\(pages\)/);
    expect(voet).toMatch(/@page :first \{ @bottom-right \{ content: none; \} \}/);
  });

  test('O15–O17: alleen inkt op wit (lijn en logo uitgezonderd), maten, concept met kader en zonder nummer', async ({ page }) => {
    await open(page, '/beheer/print/2');
    await page.emulateMedia({ media: 'print' });
    const m = await page.evaluate(() => {
      const px = (el) => parseFloat(getComputedStyle(el).fontSize);
      const kleuren = new Set();
      const vlakken = [];
      for (const el of document.querySelectorAll('main *')) {
        const s = getComputedStyle(el);
        if (el.offsetParent === null && s.position !== 'fixed') continue;
        kleuren.add(s.color);
        if (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'rgb(255, 255, 255)') vlakken.push(el.className || el.tagName);
      }
      const kop = document.querySelector('.fkop');
      return {
        kleuren: [...kleuren], vlakken, kopLijn: getComputedStyle(kop).borderBottomColor,
        tekst: px(document.querySelector('.partijen p')), kopje: px(document.querySelector('.partijen h2')), open: px(document.querySelector('.totalen tr.open th')),
        openGewicht: getComputedStyle(document.querySelector('.totalen tr.open th')).fontWeight,
        logo: document.querySelector('.fkop img').getBoundingClientRect().width,
        kleinst: Math.min(...[...document.querySelectorAll('main *')].filter((e) => e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map(px)),
      };
    });
    expect(m.kleuren, 'alleen inkt').toEqual(['rgb(32, 32, 32)']);
    expect(m.vlakken, 'geen gekleurde vlakken').toEqual([]);
    expect(m.kopLijn).toBe('rgb(188, 133, 101)');
    expect(m.tekst).toBeGreaterThanOrEqual(13.3);  // 10 pt
    expect(m.kopje).toBeGreaterThanOrEqual(10.6);  // 8 pt
    expect(m.open).toBeGreaterThanOrEqual(15.9);   // 12 pt
    expect(Number(m.openGewicht)).toBeGreaterThanOrEqual(700);
    expect(m.kleinst, 'niets kleiner dan 8 pt').toBeGreaterThanOrEqual(10.6);
    expect(Math.round(m.logo)).toBe(Math.round(32 / 25.4 * 96)); // 32 mm
    // concept
    await page.emulateMedia({ media: 'screen' });
    await open(page, '/beheer/print/3');
    await expect(page).toHaveTitle('Concept factuur LUX mini');
    await expect(page.locator('.concept')).toHaveText('Concept, geen geldige factuur');
    await expect(page.locator('.nr')).toHaveCount(0);
    await expect(page.locator('main')).toContainText('(nummer volgt)');
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.concept')).toBeVisible();
    expect(paginas(await page.pdf({ format: 'A4', preferCSSPageSize: true }))).toBe(1);
  });
});

test.describe('facturen: printweergave op het scherm (O18)', () => {
  test('op 390 px: geen horizontaal scrollen, tekst ≥ 16 px, knop en hulptekst zonder scrollen in beeld; Van, Aan, Gegevens onder elkaar', async ({ page }, info) => {
    test.skip(!MOBIEL.includes(info.project.name), 'alleen op de telefoon');
    await open(page, '/beheer/print/2');
    expect(await geenHorizontaalScrollen(page)).toBe(true);
    const knop = await page.getByRole('button', { name: 'Opslaan als PDF' }).boundingBox();
    const hulp = await page.getByText('Op een iPhone: tik op Deel, kies Afdrukken, tik weer op Deel en kies Bewaar in Bestanden.').boundingBox();
    const vp = page.viewportSize();
    expect(knop.y + knop.height).toBeLessThanOrEqual(vp.height);
    expect(hulp.y + hulp.height).toBeLessThanOrEqual(vp.height);
    await expect(page.getByText("Op je computer of Android: kies bij Printer ‘Opslaan als PDF’.")).toBeVisible();
    const m = await page.evaluate(() => ({
      klein: [...document.querySelectorAll('body p, body dt, body dd, body td, body th, body h2, body span, body a, body button')].filter((e) => e.getBoundingClientRect().width > 0 && !e.closest('.sr-only, .skip'))
        .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.textContent.trim().slice(0, 30)),
      kolommen: [...document.querySelectorAll('.partijen > div')].map((d) => Math.round(d.getBoundingClientRect().left)),
      kol: [...document.querySelectorAll('.regels .kol')].filter((e) => e.getBoundingClientRect().width > 0).length,
      detail: document.querySelector('.regel-detail').textContent,
    }));
    expect(m.klein, 'tekst ≥ 16 px').toEqual([]);
    expect(new Set(m.kolommen).size, 'onder elkaar').toBe(1);
    expect(m.kol, 'aantal, prijs en btw staan onder de omschrijving').toBe(0);
    expect(m.detail).toBe('1 × € 65,00 (excl. € 53,72) · 21 %');
    // skiplink "Naar de factuur" (zichtbaar bij focus) is 44 px hoog
    await page.locator('a.skip').focus();
    expect((await page.locator('a.skip').boundingBox()).height).toBeGreaterThanOrEqual(44);
    // "← Terug naar de factuur" is een tikdoel van 44 px
    const terug = await page.getByRole('link', { name: '← Terug naar de factuur' }).boundingBox();
    expect(terug.height).toBeGreaterThanOrEqual(44);
    expect(terug.width).toBeGreaterThanOrEqual(44);
  });

  test('de knop "Opslaan als PDF" roept window.print() aan (zonder inline script)', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'één keer is genoeg');
    await open(page, '/beheer/print/2');
    await page.evaluate(() => { window.__print = 0; window.print = () => { window.__print++; }; });
    await page.getByRole('button', { name: 'Opslaan als PDF' }).click();
    expect(await page.evaluate(() => window.__print)).toBe(1);
    const html = await page.content();
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
  });
});

// ---------- Toegang tot de nieuwe routes (criterium 16) ----------
test.describe('facturen: toegang', () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'desktop', 'alleen op desktop'); });
  test('niet ingelogd 403 (ook de printweergave); lezen mag bekijken maar niet schrijven; zonder opslag 503', async ({ request, baseURL }) => {
    const eigen = new URL(baseURL).origin;
    for (const pad of ['/beheer/print/2', '/api/beheer/facturen', '/api/beheer/facturen/2', '/api/beheer/klanten', '/api/beheer/instellingen', '/api/beheer/snelinvullen']) {
      const r = await request.get(pad, { headers: { 'x-testrol': 'geen' } });
      expect(r.status(), pad).toBe(403);
      expect(await r.text(), pad).not.toMatch(/Testklant|NL00|€|@/);
      expect((await request.get(pad, { headers: { 'x-testrol': 'lezen' } })).status(), `${pad} lezen`).toBe(200);
      expect((await request.get(pad, { headers: { 'x-testrol': 'schrijven', 'x-testopslag': 'geen' } })).status(), `${pad} zonder opslag`).toBe(503);
    }
    for (const [methode, pad] of [['post', '/api/beheer/facturen'], ['put', '/api/beheer/facturen/3'], ['delete', '/api/beheer/facturen/3'], ['post', '/api/beheer/facturen/3/definitief'], ['patch', '/api/beheer/facturen/2/betaling'], ['post', '/api/beheer/facturen/2/credit'], ['put', '/api/beheer/instellingen'], ['post', '/api/beheer/klanten']]) {
      expect((await request[methode](pad, { headers: { 'x-testrol': 'lezen', Origin: eigen, 'x-testsessie': uniek() }, data: {} })).status(), `${methode} ${pad} lezen`).toBe(403);
      expect((await request[methode](pad, { headers: { 'x-testrol': 'schrijven', 'x-testsessie': uniek() }, data: {} })).status(), `${methode} ${pad} zonder Origin`).toBe(403);
    }
  });
});
