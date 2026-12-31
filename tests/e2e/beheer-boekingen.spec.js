// Beheer S2: boekingen in testmodus (scripts/serveer.mjs; brief 2026-11-07-beheer-administratie, S2 criteria 1, 2, 5, 6, 8–10, 12;
// O3, O4, O7–O13, O15–O19, O22–O27 en de lege staat). Elke test die iets maakt, krijgt een eigen opslag (x-testsessie).
// De testopslag heeft het lopende jaar (open, boekingen in januari, maart en juni), het jaar ervoor (afgesloten) en het jaar erna
// (open en leeg). De axe-toetsen van deze schermen staan in beheer-toegankelijkheid.spec.js.
import { test, expect, wachtOpRust } from './hulp.js';

const uniek = () => `e2e-bk-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const MOBIEL = ['mobiel', 'iphone'];
const J = new Date().getFullYear();

async function open(page, pad = '/beheer#boekingen', { rol = 'schrijven', opslag, sessie = uniek() } = {}) {
  await page.setExtraHTTPHeaders({ 'x-testrol': rol, 'x-testsessie': sessie, ...(opslag ? { 'x-testopslag': opslag } : {}) });
  await page.goto(pad);
  await wachtOpRust(page);
  if (/#boeking/.test(pad)) await expect(page.locator('#paneel-boekingen h2')).toBeVisible();
  else await expect(page.locator('#paneel-facturen h2')).toBeVisible();
  return sessie;
}
const paneel = (page) => page.locator('#paneel-boekingen');
const geenHorizontaalScrollen = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const inBeeld = async (loc, page) => { const b = await loc.boundingBox(); const v = page.viewportSize(); return !!b && b.y >= 0 && b.y + b.height <= v.height + 1 && b.x >= 0 && b.x + b.width <= v.width + 1; };

// Metingen op het scherm (O7): tikdoelen ≥ 44 px, tekst en labels ≥ 16 px, niets buiten beeld.
async function meet(page) {
  return page.evaluate(() => {
    const zichtbaar = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden], .sr-only, .skip, dialog:not([open])'); };
    const vw = document.documentElement.clientWidth;
    const doelen = [...document.querySelectorAll('#paneel-boekingen a[href], #paneel-boekingen button, [role=tab], #paneel-boekingen input:not(.seg-radio), #paneel-boekingen select, #paneel-boekingen summary, #paneel-boekingen .seg label')].filter(zichtbaar);
    return {
      klein: doelen.filter((e) => { const r = e.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; }).map((e) => `${e.tagName} ${e.textContent.trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`),
      veldLaag: [...document.querySelectorAll('#paneel-boekingen input:not([type=radio]), #paneel-boekingen select')].filter(zichtbaar).filter((e) => e.getBoundingClientRect().height < 47.5).map((e) => e.id),
      kleineTekst: [...document.querySelectorAll('#paneel-boekingen p, #paneel-boekingen a, #paneel-boekingen button, #paneel-boekingen li span, #paneel-boekingen td, #paneel-boekingen th, #paneel-boekingen label, #paneel-boekingen legend, #paneel-boekingen input:not(.seg-radio), #paneel-boekingen select, #paneel-boekingen summary')]
        .filter(zichtbaar).filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => `${e.tagName} ${e.textContent.trim().slice(0, 30)}`),
      buiten: [...document.querySelectorAll('#paneel-boekingen *')].filter(zichtbaar).filter((e) => { const r = e.getBoundingClientRect(); return r.right > vw + 1 || r.left < -1; }).map((e) => `${e.tagName}.${e.className}`).slice(0, 5),
      scrollt: document.documentElement.scrollWidth > vw,
    };
  });
}

// ---------- Tabs, Facturen standaard (criterium 1, R20, O3, O4, O23) ----------
test.describe('boekingen: tab en jaarkeuze', () => {
  for (const breedte of [360, 390, 768, 1440]) {
    test(`vier tabs op één regel met Boekingen open, niets scrolt horizontaal (${breedte} px)`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop', 'breedte wordt hier zelf gezet');
      await page.setViewportSize({ width: breedte, height: 800 });
      await open(page, '/beheer');
      await expect(page.getByRole('tab', { name: 'Facturen' })).toHaveAttribute('aria-selected', 'true');
      await page.getByRole('tab', { name: 'Boekingen' }).click();
      await expect(page.getByRole('combobox', { name: 'Boekjaar' })).toBeVisible();
      const tabs = page.getByRole('tab');
      const vakken = await tabs.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { top: Math.round(r.top), h: r.height, right: r.right }; }));
      expect(new Set(vakken.map((v) => v.top)).size, 'één regel').toBe(1);
      for (const v of vakken) { expect(v.h).toBeGreaterThanOrEqual(44); expect(v.right).toBeLessThanOrEqual(breedte); }
      expect(await geenHorizontaalScrollen(page)).toBe(true);
      // O23: zichtbaar label, 48 px hoog; mobiel onder de kop, vanaf 761 px in dezelfde rij als kop en knop
      const keuze = await page.getByRole('combobox', { name: 'Boekjaar' }).boundingBox();
      expect(keuze.height).toBeGreaterThanOrEqual(47.5);
      expect(keuze.width).toBeLessThanOrEqual(260);
      const kop = await paneel(page).getByRole('heading', { level: 2, name: 'Boekingen' }).boundingBox();
      if (breedte >= 761) expect(Math.abs((keuze.y + keuze.height / 2) - (kop.y + kop.height / 2)), 'één rij').toBeLessThan(24);
      else expect(keuze.y, 'onder de kop').toBeGreaterThan(kop.y + kop.height - 1);
    });
  }

  test('na inloggen staat Facturen open; tab Boekingen opent #boekingen/<lopend jaar>; de focus blijft op de tab (O3)', async ({ page }, info) => {
    if (MOBIEL.includes(info.project.name)) await page.setViewportSize({ width: 390, height: 844 });
    await open(page, '/beheer');
    await expect(page.getByRole('tab', { name: 'Facturen' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab', { name: 'Boekingen' }).click();
    await expect(page).toHaveURL(new RegExp(`#boekingen/${J}$`));
    const knop = paneel(page).getByRole('link', { name: '+ Nieuwe boeking' }).first();
    await expect(knop).toBeVisible();
    if (MOBIEL.includes(info.project.name)) expect(await inBeeld(knop, page), '+ Nieuwe boeking zonder scrollen in beeld op 390 × 844').toBe(true);
    // geen autofocus: de focus springt niet naar het paneel (in Safari krijgt een aangetikte knop geen focus)
    if (info.project.name !== 'iphone') await expect(page.getByRole('tab', { name: 'Boekingen' })).toBeFocused();
    expect(await page.evaluate(() => !!document.activeElement.closest('#paneel-boekingen'))).toBe(false);
    await expect(knop).toHaveClass(/knop-hoofd/);
    // terug naar Facturen en weer naar Boekingen: het gekozen jaar blijft
    await page.getByRole('tab', { name: 'Facturen' }).click();
    await expect(page.getByRole('heading', { name: 'Facturen', level: 2 })).toBeVisible();
    await page.getByRole('tab', { name: 'Boekingen' }).click();
    await expect(page.getByRole('combobox', { name: 'Boekjaar' })).toHaveValue(String(J));
  });

  test('jaarkeuze: nieuwste bovenaan, afgesloten jaar als tekst; ander jaar wisselt de lijst zonder herladen, focus blijft, statusmelding; na herladen hetzelfde jaar', async ({ page }) => {
    await open(page);
    const keuze = page.getByRole('combobox', { name: 'Boekjaar' });
    await expect(keuze).toHaveValue(String(J));
    expect(await keuze.locator('option').allTextContents()).toEqual([String(J + 1), String(J), `${J - 1} (afgesloten)`]);
    await keuze.evaluate((e) => { e.dataset.zelfde = 'ja'; });
    await page.evaluate(() => { window.nietHerladen = true; });
    await keuze.focus();
    await keuze.selectOption(String(J - 1));
    await expect(page).toHaveURL(new RegExp(`#boekingen/${J - 1}$`));
    await expect(page.locator('#boeking-status')).toHaveText(`Boekjaar ${J - 1}`);
    await expect(page.locator('#boeking-status'), 'alleen voorgelezen, geen vak in beeld').toHaveClass(/sr-only/);
    await expect(paneel(page)).toContainText(`Boekjaar ${J - 1} is afgesloten. Je kunt het bekijken en exporteren.`);
    await expect(paneel(page).getByRole('heading', { level: 3 }).first()).toHaveText(`December ${J - 1}`);
    await expect(keuze).toHaveAttribute('data-zelfde', 'ja');
    await expect(keuze).toBeFocused();
    expect(await page.evaluate(() => window.nietHerladen)).toBe(true);
    // afgesloten (O16): geen knop en geen wijziglinks
    await expect(paneel(page).getByRole('link', { name: /Nieuwe boeking/ })).toHaveCount(0);
    await expect(paneel(page).locator('a[href^="#boeking/"]:visible')).toHaveCount(0);
    await page.reload();
    await wachtOpRust(page);
    await expect(page.getByRole('tab', { name: 'Boekingen' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('combobox', { name: 'Boekjaar' })).toHaveValue(String(J - 1));
    // leeg jaar (O17): de zin en de knop
    await page.getByRole('combobox', { name: 'Boekjaar' }).selectOption(String(J + 1));
    await expect(paneel(page).locator('.leeg-lijst')).toContainText(`Nog geen boekingen in ${J + 1}.`);
    await expect(paneel(page).locator('.leeg-lijst a')).toHaveCount(0);
    await expect(paneel(page).locator('.balkje').getByRole('link', { name: '+ Nieuwe boeking' })).toBeVisible();
  });

  test('jaarkeuze met het toetsenbord: pijltje wisselt het jaar en de focus blijft op de keuze', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'toetsenbord: één keer is genoeg');
    await open(page);
    const keuze = page.getByRole('combobox', { name: 'Boekjaar' });
    await keuze.focus();
    await page.keyboard.press('ArrowDown');
    await expect(page).toHaveURL(new RegExp(`#boekingen/${J - 1}$`));
    await expect(keuze).toBeFocused();
    await expect(page.locator('#boeking-status')).toHaveText(`Boekjaar ${J - 1}`);
  });
});

// ---------- Lijst per maand (criterium 1, O12, O13, O24) ----------
test.describe('boekingen: lijst', () => {
  test('per maand, nieuwste eerst; desktop tabel met caption en th scope, mobiel kaarten; uitgaven met − en "uitgegeven"', async ({ page }) => {
    await open(page);
    const maanden = paneel(page).getByRole('heading', { level: 3 });
    // S3 (O35): ook de lege maanden, t/m de huidige maand (of juni, de laatste maand met boekingen), nieuwste eerst
    const NAMEN = ['Januari', 'Februari', 'Maart', 'April', 'Mei', 'Juni', 'Juli', 'Augustus', 'September', 'Oktober', 'November', 'December'];
    const tot = Math.max(new Date().getMonth() + 1, 6);
    await expect(maanden).toHaveText(NAMEN.slice(0, tot).reverse().map((n) => `${n} ${J}`));
    for (const k of await maanden.evaluateAll((els) => els.map((e) => [getComputedStyle(e).fontFamily, getComputedStyle(e).fontSize]))) {
      expect(k[0]).toMatch(/Libre Caslon Display/);
      expect(k[1]).toBe('22px');
    }
    const smal = page.viewportSize().width <= 760;
    if (smal) {
      await expect(paneel(page).locator('.lijst-tabel').first()).toBeHidden();
      const kaart = paneel(page).locator('.lijst-kaarten a').first();
      await expect(kaart).toContainText('Testinkoop siliconen kralen');
      await expect(kaart.locator('.l-bedrag')).toHaveText(`uitgegeven − € 24,50`);
      await expect(kaart.locator('.l-bedrag .sr-only')).toHaveText('uitgegeven ');
      await expect(kaart.locator('.l-meta')).toHaveText(`21-06-${J} · 1400 Inkopen · btw 2 · Bank · dagafschrift 12`);
      await expect(kaart).toHaveAttribute('href', /^#boeking\/\d+$/);
      const r = await kaart.evaluate((e) => { const a = e.querySelector('.b-oms').getBoundingClientRect(); const b = e.querySelector('.l-bedrag').getBoundingClientRect(); return { zelfdeRegel: Math.abs(a.top - b.top) < 4, h: e.getBoundingClientRect().height, rechts: getComputedStyle(e.querySelector('.l-bedrag')).textAlign, cijfers: getComputedStyle(e.querySelector('.l-bedrag')).fontVariantNumeric }; });
      expect(r.zelfdeRegel, 'omschrijving en bedrag op één regel').toBe(true);
      expect(r.h).toBeGreaterThanOrEqual(64);
      expect(r.rechts).toBe('right');
      expect(r.cijfers).toContain('tabular-nums');
    } else {
      const tabel = paneel(page).locator('table.lijst-tabel').first();
      await expect(tabel).toBeVisible();
      await expect(tabel.locator('caption')).toHaveText(`Juni ${J}`);
      expect(await tabel.locator('thead th').allTextContents()).toEqual(['Datum', 'Omschrijving', 'Rubriek', 'Btw', 'Bank/kas', 'Ontvangen', 'Uitgegeven']);
      expect(await tabel.locator('thead th').evaluateAll((els) => els.every((e) => e.getAttribute('scope') === 'col'))).toBe(true);
      const rij = tabel.locator('tbody tr').first();
      expect(await rij.locator('td').allTextContents()).toEqual([`21-06-${J}`, 'Testinkoop siliconen kralen', '1400 Inkopen', '2', 'Bank', '', '€ 24,50']);
      expect(await rij.locator('td.n').last().evaluate((e) => getComputedStyle(e).textAlign)).toBe('right');
      await expect(paneel(page).locator('.lijst-kaarten').first()).toBeHidden();
      // de kolommen staan in elke maand op dezelfde plek
      const linkerranden = await paneel(page).locator('table.lijst-tabel').evaluateAll((ts) => ts.map((t) => [...t.querySelectorAll('thead th')].map((th) => Math.round(th.getBoundingClientRect().left)).join(',')));
      expect(new Set(linkerranden).size).toBe(1);
      // de kolom Rubriek breekt nooit midden in een woord (wel na "/")
      const gebroken = await paneel(page).locator('td.rubriek').evaluateAll((tds) => tds.filter((td) => {
        const r = document.createRange();
        const tekst = td.firstChild;
        let vorige = null;
        for (let i = 0; i < tekst.length; i++) {
          r.setStart(tekst, i); r.setEnd(tekst, i + 1);
          const top = Math.round(r.getBoundingClientRect().top);
          if (vorige !== null && top > vorige && !/[\s/\u200B]/.test(tekst.data[i - 1])) return true;
          vorige = top;
        }
        return false;
      }).map((td) => td.textContent));
      expect(gebroken, 'rubriek midden in een woord gebroken').toEqual([]);
    }
    expect(await geenHorizontaalScrollen(page)).toBe(true);
  });

  test('mobiel en tablet: tikdoelen ≥ 44 px, tekst ≥ 16 px, niets buiten beeld (lijst en invulscherm, ook 360 px)', async ({ page }, info) => {
    test.skip(!['mobiel', 'iphone', 'tablet'].includes(info.project.name), 'alleen op touch');
    for (const breedte of info.project.name === 'tablet' ? [768] : [360, 390]) {
      await page.setViewportSize({ width: breedte, height: 800 });
      for (const adres of ['#boekingen', '#boeking/nieuw']) {
        await open(page, '/beheer' + adres);
        if (adres === '#boeking/nieuw') { await page.getByRole('button', { name: 'Wijzig btw-code' }).click(); await page.locator('summary').click(); }
        const m = await meet(page);
        expect(m.klein, `tikdoelen ${adres} ${breedte}`).toEqual([]);
        expect(m.veldLaag, `velden 48 px ${adres}`).toEqual([]);
        expect(m.kleineTekst, `tekst ≥ 16 px ${adres}`).toEqual([]);
        expect(m.buiten, `buiten beeld ${adres} ${breedte}`).toEqual([]);
        expect(m.scrollt, `horizontaal scrollen ${adres} ${breedte}`).toBe(false);
      }
    }
  });
});

// ---------- Invoeren (criterium 2, 6; O3, O7–O11, O25, O26) ----------
test.describe('boekingen: invoeren', () => {
  test('nieuwe boeking: velden in de volgorde van de ontwerprichting, datum vandaag, btw volgt uit de rubriek en is aan te passen', async ({ page }) => {
    await open(page);
    await paneel(page).getByRole('link', { name: '+ Nieuwe boeking' }).first().click();
    await expect(page).toHaveURL(/#boeking\/nieuw$/);
    await expect(paneel(page).getByRole('heading', { level: 2 })).toHaveText('Nieuwe boeking');
    await expect(paneel(page).getByRole('heading', { level: 2 })).toBeFocused();
    await expect(paneel(page).getByRole('link', { name: '← Boekingen' })).toHaveAttribute('href', `#boekingen/${J}`);
    const volgorde = await paneel(page).locator('form > *').evaluateAll((els) => els.filter((e) => !e.hidden).map((e) => e.id || e.querySelector('[id]')?.id || e.className));
    expect(volgorde).toEqual(['bk-richting', 'bk-bedrag-hulp', 'bk-datum', 'bk-omschrijving', 'bk-rubriek', 'bk-rekening', 'bk-dagafschrift', 'vast']);
    for (const veld of ['Ontvangen of uitgegeven', 'Bank of kas']) await expect(paneel(page).getByRole('group', { name: veld })).toBeVisible();
    const d = new Date();
    await expect(page.getByLabel('Datum')).toHaveValue(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    await expect(page.getByLabel('Bedrag')).toHaveAttribute('inputmode', 'decimal');
    await expect(page.locator('#bk-rekening-bank')).toBeChecked();
    await expect(page.locator('details.inklap')).not.toHaveAttribute('open', '');
    // S3b (O66): vóór de kant is de rubriek uitgeschakeld (eerst te kiezen zonder kant)
    await expect(page.getByLabel('Rubriek')).toBeDisabled();
    // O9: rubriek → btw-code met uitleg; "Wijzig" past de code aan zonder de rubriek te wijzigen
    await page.locator('#bk-richting .seg label', { hasText: 'Uitgegeven' }).click();
    await page.getByLabel('Rubriek').selectOption('4200');
    await expect(page.locator('#bk-btw-uitleg')).toHaveText('Btw-code 2 · voorbelasting 21%');
    await page.locator('#bk-richting .seg label', { hasText: 'Ontvangen' }).click();
    await page.getByLabel('Rubriek').selectOption('1300');
    await expect(page.locator('#bk-btw-uitleg')).toHaveText('Btw-code 1 · af te dragen 21%');
    const wijzig = page.getByRole('button', { name: 'Wijzig btw-code' });
    await expect(wijzig).toHaveAttribute('aria-expanded', 'false');
    await wijzig.click();
    await expect(wijzig).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('group', { name: 'Btw-code' })).toBeVisible();
    await page.locator('#bk-btw .seg label', { hasText: '0 · geen btw' }).click();
    await expect(page.locator('#bk-btw-uitleg')).toHaveText('Btw-code 0 · geen btw');
    await expect(page.getByLabel('Rubriek')).toHaveValue('1300');
    // O8: bedrag met komma of punt, na verlaten netjes
    for (const [in_, uit] of [['12,5', '€ 12,50'], ['12.50', '€ 12,50'], ['€ 12,50', '€ 12,50'], ['1.234,56', '€ 1.234,56']]) {
      await page.getByLabel('Bedrag').fill(in_);
      await page.getByLabel('Bedrag').blur();
      await expect(page.getByLabel('Bedrag')).toHaveValue(uit);
    }
  });

  test('opslaan: binnen 1 s "Opgeslagen" in de balk en de statusmelding; focus op "Nog een boeking"; daarna een leeg formulier met de laatste rubriek en bank/kas', async ({ page }, info) => {
    if (MOBIEL.includes(info.project.name)) await page.setViewportSize({ width: 390, height: 664 });
    await open(page, '/beheer#boeking/nieuw');
    await page.locator('#bk-richting .seg label', { hasText: 'Uitgegeven' }).click();
    await page.getByLabel('Bedrag').fill('12,5');
    await page.getByLabel('Omschrijving').fill('Verzonnen e2e-stof');
    await page.getByLabel('Rubriek').selectOption('4500');
    await page.locator('#bk-rekening .seg label', { hasText: 'Kas' }).click();
    await expect(page.locator('.vast .tot-kort')).toHaveText('Uit € 12,50');
    const voor = Date.now();
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.locator('.vast .balk-melding')).toBeVisible({ timeout: 1000 });
    expect(Date.now() - voor).toBeLessThan(1500);
    await expect(page.locator('#boeking-status')).toHaveText('Boeking opgeslagen: Verzonnen e2e-stof, € 12,50.');
    await expect(page.locator('#boeking-status')).not.toHaveClass(/sr-only/);
    await expect(page.locator('#boeking-status')).toHaveAttribute('role', 'status');
    const nog = page.getByRole('button', { name: 'Nog een boeking' });
    await expect(nog).toBeFocused();
    await expect(page).toHaveURL(/#boeking\/\d+$/);
    await expect(paneel(page).getByRole('heading', { level: 2 })).toHaveText('Boeking wijzigen');
    if (MOBIEL.includes(info.project.name)) {
      expect(await inBeeld(nog, page), '"Nog een boeking" in beeld op 390 × 664').toBe(true);
      expect(await inBeeld(page.locator('.vast .balk-melding'), page), '"Opgeslagen" in beeld').toBe(true);
    }
    await expect(page.locator('.vast').getByRole('button', { name: /Verwijder/ })).toHaveCount(0);
    // na opslaan staat "Nog een boeking" op de plek van Opslaan, op één regel, ook op 360 px
    await expect(page.locator('.vast').getByRole('button', { name: 'Opslaan' })).toBeHidden();
    const rij = await page.locator('.vast > :not([hidden])').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { top: Math.round(r.top + r.height / 2), right: r.right, h: r.height }; }));
    expect(new Set(rij.map((r) => r.top)).size, 'balk op één regel').toBe(1);
    for (const r of rij) expect(r.right).toBeLessThanOrEqual(page.viewportSize().width);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#boeking\/nieuw$/);
    await expect(paneel(page).getByRole('heading', { level: 2 })).toHaveText('Nieuwe boeking');
    await expect(page.getByLabel('Bedrag')).toHaveValue('');
    await expect(page.getByLabel('Omschrijving')).toHaveValue('');
    // S3b (O66): de laatste rubriek pas na de keuze van de kant, en alleen als hij past
    await expect(page.getByLabel('Rubriek')).toBeDisabled();
    await page.locator('#bk-richting .seg label', { hasText: 'Uitgegeven' }).click();
    await expect(page.getByLabel('Rubriek')).toHaveValue('4500');
    await expect(page.locator('#bk-btw-uitleg')).toHaveText('Btw-code 2 · voorbelasting 21%');
    await expect(page.locator('#bk-rekening-kas')).toBeChecked();
    // in de lijst
    await paneel(page).getByRole('link', { name: '← Boekingen' }).click();
    await expect(paneel(page)).toContainText('Verzonnen e2e-stof');
  });

  test('na opslaan weer iets wijzigen: Opslaan komt terug op de plek van "Nog een boeking" en houdt de focus', async ({ page }, info) => {
    if (MOBIEL.includes(info.project.name)) await page.setViewportSize({ width: 360, height: 640 });
    await open(page, '/beheer#boeking/nieuw');
    await page.locator('#bk-richting .seg label', { hasText: 'Ontvangen' }).click();
    await page.getByLabel('Bedrag').fill('1234,5');
    await page.getByLabel('Omschrijving').fill('Verzonnen lange invoer');
    await page.getByLabel('Rubriek').selectOption('1300');
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.getByRole('button', { name: 'Nog een boeking' })).toBeFocused();
    expect(await geenHorizontaalScrollen(page)).toBe(true);
    await page.getByLabel('Omschrijving').fill('Verzonnen lange invoer 2');
    await expect(page.getByRole('button', { name: 'Nog een boeking' })).toBeHidden();
    await expect(page.locator('.vast .balk-melding')).toBeHidden();
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.locator('#boeking-status')).toHaveText('Boeking opgeslagen: Verzonnen lange invoer 2, € 1.234,50.');
  });

  test('fouten bij het veld (O18): melding onder het veld, aria-invalid en aria-describedby, focus naar de eerste fout, invoer blijft', async ({ page }) => {
    await open(page, '/beheer#boeking/nieuw');
    await page.getByLabel('Bedrag').fill('vijf');
    await page.getByLabel('Omschrijving').fill('Verzonnen blijft staan');
    await page.getByRole('button', { name: 'Opslaan' }).click();
    const bedrag = page.getByLabel('Bedrag');
    await expect(bedrag).toHaveAttribute('aria-invalid', 'true');
    const foutId = (await bedrag.getAttribute('aria-describedby')).split(' ').find((x) => x.startsWith('bk-fout-'));
    await expect(page.locator('#' + foutId)).toHaveText('Vul een bedrag in, bijvoorbeeld 12,50.');
    expect(await page.locator('#' + foutId).evaluate((e) => [e.previousElementSibling.id, getComputedStyle(e).fontSize])).toEqual(['bk-bedrag', '16px']);
    await expect(page.locator('#bk-richting .fout')).toHaveText('Kies Ontvangen of Uitgegeven.');
    await expect(page.locator('#bk-richting-ontvangen')).toBeFocused();
    // S3b (O65): zonder rubriek "Kies een rubriek." (eerst "Kies een rubriek uit de lijst.", nu alleen voor een code die niet bestaat)
    await expect(page.locator('#bk-rubriek + .fout')).toHaveText('Kies een rubriek.');
    await expect(page.getByLabel('Omschrijving')).toHaveValue('Verzonnen blijft staan');
    await expect(bedrag).toHaveValue('vijf');
    // gecorrigeerd: de meldingen gaan weg
    await page.locator('#bk-richting .seg label', { hasText: 'Ontvangen' }).click();
    await bedrag.fill('35');
    await page.getByLabel('Rubriek').selectOption('1300');
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.locator('#boeking-status')).toHaveText('Boeking opgeslagen: Verzonnen blijft staan, € 35,00.');
    await expect(paneel(page).locator('.fout')).toHaveCount(0);
    await expect(bedrag).not.toHaveAttribute('aria-invalid', 'true');
  });

  // ---------- S3b: rubriek aan de goede kant (brief 2026-12-30-beheer-bank-kas; Ontwerprichting punt 4; O65–O68) ----------
  test('rubriek per kant (O66, O67): vóór de kant uit met hulp; ontvangen 3, uitgegeven 12 rubrieken; wisselen leegt een rubriek die niet past', async ({ page }) => {
    await open(page, '/beheer#boeking/nieuw');
    const rubriek = page.getByLabel('Rubriek');
    await expect(rubriek).toBeDisabled();
    await expect(rubriek.locator('option')).toHaveText(['Kies eerst ontvangen of uitgegeven']);
    const hulp = page.locator('#bk-rubriek-hulp');
    await expect(hulp).toHaveText('Welke rubrieken je kunt kiezen, hangt af van ontvangen of uitgegeven.');
    await expect(hulp).toBeVisible();
    expect((await rubriek.getAttribute('aria-describedby')).split(' ')).toContain('bk-rubriek-hulp');
    // tekst in inkt, ook uitgeschakeld (≥ 4,5:1 op grijsblauw)
    expect(await rubriek.evaluate((e) => getComputedStyle(e).color)).toBe('rgb(32, 32, 32)');
    await page.locator('#bk-richting .seg label', { hasText: 'Ontvangen' }).click();
    await expect(rubriek).toBeEnabled();
    await expect(rubriek.locator('option')).toHaveText(['Kies een rubriek', '510 · Privé (storting/opname)', '1300 · Verkopen', '1500 · Omzetbelasting (ontvangen/betaald)']);
    await expect(rubriek.locator('optgroup')).toHaveCount(0);
    await rubriek.selectOption('1300');
    // wisselen naar Uitgegeven: 1300 past niet → leeg met de regel (aria-live), focus blijft op het keuzerondje
    const uit = page.locator('#bk-richting-uitgegeven');
    await page.locator('#bk-richting .seg label', { hasText: 'Uitgegeven' }).click();
    await expect(uit).toBeFocused();
    await expect(rubriek).toHaveValue('');
    await expect(rubriek.locator('option')).toHaveCount(13);
    await expect(rubriek.locator('option').first()).toHaveText('Kies een rubriek');
    const weg = page.locator('#bk-rubriek-weg');
    await expect(weg).toHaveAttribute('aria-live', 'polite');
    await expect(weg).toHaveText('1300 · Verkopen past niet bij uitgegeven en is weggehaald. Kies een rubriek.');
    // S3b ronde 2: zonder rubriek volgt de btw-code nog uit de rubriek
    await expect(page.locator('#bk-btw-uitleg')).toHaveText('Btw-code volgt uit de rubriek');
    // 510 en 1500 blijven staan bij wisselen (nooit stil een andere rubriek)
    for (const code of ['510', '1500']) {
      await rubriek.selectOption(code);
      await expect(weg).toHaveText('');
      await page.locator('#bk-richting .seg label', { hasText: 'Ontvangen' }).click();
      await expect(rubriek).toHaveValue(code);
      await page.locator('#bk-richting .seg label', { hasText: 'Uitgegeven' }).click();
      await expect(rubriek).toHaveValue(code);
      await expect(weg).toHaveText('');
    }
  });

  test('de laatste rubriek uit localStorage alleen als hij bij de gekozen kant past (O66)', async ({ page }) => {
    await open(page, '/beheer#boeking/nieuw');
    await page.evaluate(() => localStorage.setItem('lux-beheer-boeking-laatst', JSON.stringify({ rubriek: 4500, rekening: 'bank' })));
    await page.goto('/beheer#boeking/nieuw');
    await wachtOpRust(page);
    await page.locator('#bk-richting .seg label', { hasText: 'Ontvangen' }).click();
    await expect(page.getByLabel('Rubriek')).toHaveValue('');
    await expect(page.locator('#bk-rubriek-weg')).toHaveText('');
    await page.locator('#bk-richting .seg label', { hasText: 'Uitgegeven' }).click();
    await expect(page.getByLabel('Rubriek')).toHaveValue('', { timeout: 1000 }); // het voorstel geldt alleen bij de eerste keuze
  });

  test('bestaande boeking aan de andere kant (O65): melding in beeld, rubriek leeg met de oude rubriek in de hulp; passende kant → oude rubriek terug', async ({ page }, info) => {
    if (MOBIEL.includes(info.project.name)) await page.setViewportSize({ width: 390, height: 844 });
    await open(page, `/beheer#boekingen/${J}`, { opslag: 'afwijkend' });
    const juni = paneel(page).locator(`#bk-maand-${J}-06`).locator('..');
    await expect(juni.locator('.label-fout:visible')).toHaveText(['Rubriek past niet bij ontvangen']);
    await juni.getByRole('link', { name: /Testretour stof/ }).first().click();
    await expect(paneel(page).getByRole('heading', { level: 2 })).toHaveText('Boeking wijzigen');
    const melding = paneel(page).locator('.andere-kant-melding');
    await expect(melding).toHaveText('De rubriek van deze boeking past niet bij ontvangen. Kies hieronder een rubriek die past.');
    await expect(melding).not.toHaveAttribute('role', /.+/);
    expect(await inBeeld(melding, page), 'melding direct in beeld').toBe(true);
    const rubriek = page.getByLabel('Rubriek');
    await expect(rubriek).toHaveValue('');
    await expect(rubriek.locator('option').first()).toHaveText('Kies een rubriek');
    const oud = page.locator('#bk-rubriek-oud');
    await expect(oud).toHaveText('Deze boeking stond op 4200 · Bedrijfsbenodigdheden. Die rubriek hoort bij uitgegeven. Is het een uitgave? Kies dan hierboven Uitgegeven.');
    await expect(page.locator('#bk-btw-uitleg')).toHaveText('Btw-code volgt uit de rubriek'); // S3b ronde 2
    expect((await rubriek.getAttribute('aria-describedby')).split(' ')).toEqual(expect.arrayContaining(['bk-rubriek-hulp', 'bk-rubriek-oud']));
    // opslaan zonder passende rubriek: "Kies een rubriek." bij het veld (O18), invoer blijft
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.locator('#bk-rubriek + .fout')).toHaveText('Kies een rubriek.');
    await expect(rubriek).toBeFocused();
    await expect(page.getByLabel('Omschrijving')).toHaveValue('Testretour stof');
    // de passende kant: de opgeslagen rubriek komt terug
    await page.locator('#bk-richting .seg label', { hasText: 'Uitgegeven' }).click();
    await expect(rubriek).toHaveValue('4200');
    await expect(page.locator('#bk-btw-uitleg')).toHaveText('Btw-code 0 · geen btw'); // de opgeslagen btw-code komt mee terug
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.locator('#boeking-status')).toHaveText('Boeking opgeslagen: Testretour stof, € 15,00.');
    await expect(melding).toHaveCount(0);
    // in Overzicht is de regel "andere kant" weg
    await page.getByRole('tab', { name: 'Overzicht' }).click();
    await expect(page.locator('#paneel-overzicht .controle-blok')).toBeVisible();
    await expect(page.locator('#paneel-overzicht .controle-blok')).not.toContainText('past de rubriek niet');
  });

  // ontwerpgate S3b ronde 2: het label blijft binnen de kolom Omschrijving (768 px breekt het, 1440 px één regel)
  for (const breedte of [768, 1440]) {
    test(`label "Rubriek past niet" in de tabel op ${breedte} px: binnen de kolom Omschrijving`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop', 'breedte wordt hier zelf gezet');
      await page.setViewportSize({ width: breedte, height: 900 });
      await open(page, `/beheer#boekingen/${J}`, { opslag: 'afwijkend' });
      const rij = paneel(page).locator('tbody tr', { hasText: 'Testretour stof' });
      const label = rij.locator('.label-fout');
      await expect(label).toHaveText('Rubriek past niet bij ontvangen');
      const m = await rij.evaluate((tr) => {
        const l = tr.querySelector('.label-fout').getBoundingClientRect();
        const r = tr.querySelector('td.rubriek').getBoundingClientRect();
        const regel = parseFloat(getComputedStyle(tr.querySelector('.label-fout')).lineHeight);
        return { rechts: l.right, rubriekLinks: r.left, regels: Math.round((l.height - 4) / regel) };
      });
      expect(m.rechts, 'label niet over de rubriekkolom').toBeLessThanOrEqual(m.rubriekLinks);
      if (breedte === 1440) expect(m.regels, 'op 1440 px één regel').toBe(1);
    });
  }

  test('422 van de Worker bij een rubriek aan de andere kant (O68): melding onder de rubriek, invoer blijft, focus naar de rubriek', async ({ page }) => {
    await open(page, '/beheer#boeking/nieuw');
    await page.locator('#bk-richting .seg label', { hasText: 'Uitgegeven' }).click();
    await page.getByLabel('Bedrag').fill('12,50');
    await page.getByLabel('Omschrijving').fill('Verzonnen 422');
    await page.getByLabel('Rubriek').selectOption('4200');
    // de browser stuurt een rubriek die niet bij uitgegeven past (zoals een oud of ander venster): de echte Worker antwoordt 422
    await page.route('**/api/beheer/boekingen', (route) => {
      const body = JSON.parse(route.request().postData() || '{}');
      return route.continue({ postData: JSON.stringify({ ...body, rubriek: 1300 }) });
    });
    await page.getByRole('button', { name: 'Opslaan' }).click();
    const fout = page.locator('#bk-rubriek + .fout');
    await expect(fout).toHaveText('Rubriek 1300 Verkopen hoort niet bij uitgegeven. Kies een rubriek uit de lijst, of kies Ontvangen.');
    await expect(page.getByLabel('Rubriek')).toBeFocused();
    await expect(page.getByLabel('Rubriek')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('Omschrijving')).toHaveValue('Verzonnen 422');
    await expect(page.getByLabel('Bedrag')).toHaveValue('€ 12,50');
  });

  test('netwerk- of serverfout: "Opslaan lukte niet. Je invoer staat er nog; probeer het opnieuw."', async ({ page }) => {
    await open(page, '/beheer#boeking/nieuw');
    await page.locator('#bk-richting .seg label', { hasText: 'Ontvangen' }).click();
    await page.getByLabel('Bedrag').fill('35');
    await page.getByLabel('Omschrijving').fill('Verzonnen netwerk');
    await page.getByLabel('Rubriek').selectOption('1300');
    await page.route('**/api/beheer/boekingen', (r) => (r.request().method() === 'POST' ? r.abort() : r.continue()));
    await page.getByRole('button', { name: 'Opslaan' }).click();
    const melding = paneel(page).locator('form > .melding');
    await expect(melding).toHaveText('Opslaan lukte niet. Je invoer staat er nog; probeer het opnieuw.');
    await expect(melding).toBeFocused();
    await expect(page.getByLabel('Omschrijving')).toHaveValue('Verzonnen netwerk');
  });

  test('O10: op 390 × 664 staat Opslaan in beeld en bedekt nooit een veld met focus', async ({ page }, info) => {
    test.skip(!MOBIEL.includes(info.project.name), 'alleen op de telefoon');
    await page.setViewportSize({ width: 390, height: 664 });
    await open(page, '/beheer#boeking/nieuw');
    await page.locator('summary').click();
    const balk = page.locator('.vast');
    expect(await balk.evaluate((e) => getComputedStyle(e).position)).toBe('sticky');
    for (const id of ['#bk-bedrag', '#bk-omschrijving', '#bk-rubriek', '#bk-dagafschrift', '#bk-datum']) {
      await page.locator(id).focus();
      await page.waitForTimeout(150);
      const [b, v] = [await balk.boundingBox(), await page.locator(id).boundingBox()];
      expect(b.y + b.height, 'balk in beeld').toBeLessThanOrEqual(664 + 1);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(v.y + v.height, `${id} niet onder de balk`).toBeLessThanOrEqual(b.y + 1);
    }
    expect(await inBeeld(balk.getByRole('button', { name: 'Opslaan' }), page)).toBe(true);
  });
});

// ---------- Wijzigen en verwijderen (criterium 5; O19, O27) ----------
test.describe('boekingen: wijzigen en verwijderen', () => {
  test('wijzigen: de boeking opent vanuit de lijst; opslaan werkt; een verouderde versie geeft 409 en de invoer blijft staan', async ({ page, request, baseURL }) => {
    const sessie = await open(page);
    await paneel(page).locator('a[href^="#boeking/"]', { hasText: 'Testporto pakket' }).filter({ visible: true }).first().click();
    await expect(paneel(page).getByRole('heading', { level: 2 })).toHaveText('Boeking wijzigen');
    await expect(page.getByLabel('Bedrag')).toHaveValue('€ 6,95');
    await expect(page.locator('#bk-richting-uitgegeven')).toBeChecked();
    await expect(page.getByLabel('Rubriek')).toHaveValue('4100');
    await page.getByLabel('Omschrijving').fill('Testporto pakket gewijzigd');
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.locator('#boeking-status')).toHaveText('Boeking opgeslagen: Testporto pakket gewijzigd, € 6,95.');
    // intussen wijzigt iemand anders dezelfde boeking
    const id = Number(new URL(page.url()).hash.split('/')[1]);
    const h = { 'x-testrol': 'schrijven', 'x-testsessie': sessie, Origin: new URL(baseURL).origin };
    const huidig = (await (await request.get(`/api/beheer/boekingen/${id}`, { headers: h })).json()).boeking;
    const ander = await request.put(`/api/beheer/boekingen/${id}`, { headers: h, data: { ...huidig, verdeling: undefined, bedrag: '7,00', versie: huidig.versie } });
    expect(ander.status()).toBe(200);
    await page.getByLabel('Omschrijving').fill('Testporto pakket te laat');
    await page.getByRole('button', { name: 'Opslaan' }).click();
    const melding = paneel(page).locator('form > .melding');
    await expect(melding).toContainText('Deze boeking is intussen gewijzigd');
    await expect(melding).toBeFocused();
    await expect(page.getByLabel('Omschrijving')).toHaveValue('Testporto pakket te laat');
  });

  test('verwijderen: bevestiging noemt de boeking, focus op Annuleren, Esc zet de focus terug; daarna terug naar de lijst met melding en focus op de maand', async ({ page }) => {
    await open(page);
    await paneel(page).locator('a[href^="#boeking/"]', { hasText: 'Testverkoop op de markt' }).filter({ visible: true }).first().click();
    const weg = page.getByRole('button', { name: 'Verwijder boeking' });
    await expect(weg).toBeVisible();
    expect(await weg.evaluate((e) => !!e.closest('.apart') && !e.closest('.vast'))).toBe(true);
    // 48–64 px ruimte boven het blok; onder "Meer" één lijn (die van het blok)
    const ruimte = await weg.evaluate((e) => { const a = e.closest('.apart'); const d = a.previousElementSibling; return { marge: parseFloat(getComputedStyle(a).marginTop), onderMeer: getComputedStyle(d).borderBottomWidth, d: d.tagName }; });
    expect(ruimte.d).toBe('DETAILS');
    expect(ruimte.marge).toBeGreaterThanOrEqual(48);
    expect(ruimte.marge).toBeLessThanOrEqual(64);
    expect(ruimte.onderMeer).toBe('0px');
    await weg.click();
    const dlg = page.getByRole('dialog', { name: 'Boeking verwijderen?' });
    await expect(dlg).toBeVisible();
    expect(await dlg.locator('dt').allTextContents()).toEqual(['Omschrijving', 'Datum', 'Bedrag']);
    expect(await dlg.locator('dd').allTextContents()).toEqual(['Testverkoop op de markt', `03-03-${J}`, 'in € 50,00']);
    await expect(dlg.getByRole('button', { name: 'Annuleren' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(weg).toBeFocused();
    await weg.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Verwijderen' }).click();
    await expect(page).toHaveURL(new RegExp(`#boekingen/${J}$`));
    await expect(page.locator('#boeking-status')).toHaveText('Boeking verwijderd: Testverkoop op de markt.');
    await expect(page.locator(`#bk-maand-${J}-03`)).toBeFocused();
    expect(await paneel(page).locator('.maand').allTextContents()).not.toContain(expect.stringContaining('Testverkoop op de markt'));
    await expect(paneel(page).locator(`#bk-maand-${J}-03`).locator('..')).toContainText('Testporto pakket');
  });
});

// ---------- Rol lezen, lege staat en zonder opslag (criterium 8, 10; O15, O17, lege staat) ----------
test.describe('boekingen: rol lezen en lege staat', () => {
  test('lezen: "Je kijkt mee", lijst zonder links, knoppen of velden (behalve de jaarkeuze); #boeking/nieuw gaat naar de lijst', async ({ page }) => {
    await open(page, '/beheer#boekingen', { rol: 'lezen' });
    await expect(page.getByText('Je kijkt mee (alleen lezen)')).toBeVisible();
    await expect(paneel(page).getByRole('heading', { level: 3 }).first()).toBeVisible();
    await expect(paneel(page).locator('a, button, form, input')).toHaveCount(0);
    await expect(paneel(page).locator('select')).toHaveCount(1);
    await expect(paneel(page)).toContainText('Testinkoop siliconen kralen');
    await open(page, '/beheer#boeking/nieuw', { rol: 'lezen' });
    await expect(page).toHaveURL(new RegExp(`#boekingen/${J}$`));
    await open(page, '/beheer#boeking/1', { rol: 'lezen' });
    await expect(page).toHaveURL(new RegExp(`#boekingen/${J}$`));
    await expect(paneel(page).locator('form')).toHaveCount(0);
    // leeg jaar: alleen de zin
    await page.getByRole('combobox', { name: 'Boekjaar' }).selectOption(String(J + 1));
    await expect(paneel(page).locator('.leeg-lijst')).toHaveText(`Nog geen boekingen in ${J + 1}.`);
  });

  for (const [rol, zin] of [
    ['schrijven', 'Er is nog geen boekjaar. Zodra er een boekjaar is, kun je hier je boekingen invoeren.'],
    ['lezen', 'Er is nog geen boekjaar. Zodra er een is, zie je hier de boekingen.'],
  ]) {
    test(`nog geen boekjaar (${rol}): korte zin, zonder knop en zonder jaarkeuze`, async ({ page }) => {
      await open(page, '/beheer#boekingen', { rol, opslag: 'leeg' });
      // S7 (O32): rol schrijven krijgt na de zin een eigen regel met de link naar Overzicht; verder geen knop, link of jaarkeuze
      if (rol === 'schrijven') {
        await expect(paneel(page).locator('.leeg-lijst p')).toHaveText([zin, 'Begin een boekjaar onder Overzicht']);
        await expect(paneel(page).locator('select, button')).toHaveCount(0);
        await expect(paneel(page).locator('a')).toHaveCount(1);
        await expect(paneel(page).locator('a')).toHaveAttribute('href', '#overzicht');
      } else {
        await expect(paneel(page).locator('.leeg-lijst')).toHaveText(zin);
        await expect(paneel(page).locator('select, a, button')).toHaveCount(0);
      }
      if (rol === 'schrijven') {
        await open(page, '/beheer#boeking/nieuw', { rol, opslag: 'leeg' });
        await expect(page).toHaveURL(/#boekingen$/);
        await expect(paneel(page).locator('form')).toHaveCount(0);
      }
    });
  }

  test('zonder opslag: de bestaande melding (503)', async ({ page }) => {
    await open(page, '/beheer#boekingen', { opslag: 'geen' });
    await expect(paneel(page).locator('.melding')).toHaveText('De boekingen zijn nog niet beschikbaar: de opslag is nog niet ingesteld.');
  });
});
