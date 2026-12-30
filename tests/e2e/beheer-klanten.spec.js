// Beheer: klanten in testmodus (scripts/serveer.mjs; brief 2026-12-30-beheer-klanten, K1).
// Criteria 1–8 en 10 en de ontwerpcriteria K-O1–K-O10 en K-O17 op het scherm. Elke test krijgt een eigen opslag
// (header x-testsessie). De axe-toetsen van deze schermen staan in beheer-toegankelijkheid.spec.js.
// Testklanten (scripts/beheer-testopslag.mjs): 1 Jansen (geen factuur), 2 Bakker (definitief, apart verzendadres),
// 3 Smit (definitief), 4 de Vries (alleen concept), 5 aagje (kleine letter), 6 zonder adres, 7 verzendadres zonder factuur,
// 8 lange gegevens, 9 Oosterhuis.
import { test, expect, wachtOpRust } from './hulp.js';

const uniek = () => `kl-${Date.now()}-${Math.random().toString(36).slice(2)}`;

async function open(page, pad = '/beheer#klanten', { rol = 'schrijven', opslag, sessie = uniek() } = {}) {
  await page.setExtraHTTPHeaders({ 'x-testrol': rol, 'x-testsessie': sessie, ...(opslag ? { 'x-testopslag': opslag } : {}) });
  await page.goto('about:blank');
  await page.goto(pad);
  await wachtOpRust(page);
  await expect(page.locator('[role=tabpanel]:not([hidden]) h2').first()).toBeVisible();
  return sessie;
}
const geenHorizontaalScrollen = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

// tikdoelen ≥ 44 × 44, tekst en labels ≥ 16 px, velden ≥ 48 px, niets buiten beeld (zoals beheer-factuur.spec.js)
async function meet(page) {
  return page.evaluate(() => {
    const zichtbaar = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden], .sr-only, .skip, dialog:not([open])'); };
    const vw = document.documentElement.clientWidth;
    const doelen = [...document.querySelectorAll('main a[href], main button, [role=tab], main input:not([type=checkbox]), main select, main textarea')].filter(zichtbaar);
    return {
      klein: doelen.filter((e) => { const r = e.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; }).map((e) => `${e.tagName} ${e.textContent.trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`),
      veldLaag: [...document.querySelectorAll('.facturen input:not([type=radio]):not([type=checkbox]), .facturen select, .facturen textarea')].filter(zichtbaar).filter((e) => e.getBoundingClientRect().height < 47.5).map((e) => e.id),
      kleineTekst: [...document.querySelectorAll('main p, main a, main button, main li, main td, main th, main label, main legend, main input:not([type=radio]):not([type=checkbox]), main dt, main dd, main span:not(.status)')].filter(zichtbaar)
        .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => `${e.tagName} ${e.textContent.trim().slice(0, 30)}`),
      buiten: [...document.querySelectorAll('main *')].filter(zichtbaar).filter((e) => { const r = e.getBoundingClientRect(); return r.right > vw + 1 || r.left < -1; }).map((e) => `${e.tagName}.${e.className}`).slice(0, 5),
      scrollt: document.documentElement.scrollWidth > vw,
    };
  });
}
async function verwachtNetjes(page, wat) {
  const m = await meet(page);
  expect(m.scrollt, `${wat}: geen horizontaal scrollen`).toBe(false);
  expect(m.buiten, `${wat}: niets buiten beeld`).toEqual([]);
  expect(m.klein, `${wat}: tikdoelen ≥ 44 px`).toEqual([]);
  expect(m.veldLaag, `${wat}: velden ≥ 48 px`).toEqual([]);
  expect(m.kleineTekst, `${wat}: tekst ≥ 16 px`).toEqual([]);
}

// ---------- K-O1, K-O2, K-O3: plek en terug-links (besluit Carst 30 dec.: eigen tab Klanten) ----------
test.describe('klanten: eigen tab na Facturen (criterium 1, K-O1–K-O3)', () => {
  test('op #klanten, #klant/nieuw, #klant/<id> en #klanten/import is Klanten actief, ook na vernieuwen en Terug; vijf tabs', async ({ page }) => {
    await open(page, '/beheer#facturen');
    await expect(page.getByRole('tab')).toHaveText(['Facturen', 'Klanten', 'Boekingen', 'Overzicht', 'Export']);
    // de link "Klanten" op de factuurlijst is vervallen
    await expect(page.locator('#klanten-app').getByRole('link', { name: 'Klanten', exact: true })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Klanten' }).click();
    await expect(page).toHaveURL(/#klanten$/);
    await expect(page.getByRole('tab', { name: 'Klanten' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#paneel-klanten').getByRole('heading', { level: 2, name: 'Klanten' })).toBeVisible();
    for (const adres of ['#klanten', '#klant/nieuw', '#klant/2', '#klanten/import']) {
      await page.goto('/beheer' + adres);
      await page.reload();
      await wachtOpRust(page);
      await expect(page.getByRole('tab', { name: 'Klanten' })).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByRole('tab', { name: 'Facturen' })).toHaveAttribute('aria-selected', 'false');
      await expect(page.locator('#paneel-klanten')).toBeVisible();
      await expect(page.locator('#paneel-facturen')).toBeHidden();
      const eerste = page.locator('#klanten-app > :first-child');
      if (adres === '#klanten') {
        // de lijst begint met de kopregel; "← Facturen" is vervallen
        await expect(eerste).toHaveClass(/balkje/);
        await expect(page.getByRole('link', { name: '← Facturen' })).toHaveCount(0);
      } else {
        // klantscherm en import beginnen met "← Klanten" (≥ 44 px)
        await expect(eerste).toHaveClass(/terug/);
        await expect(eerste).toHaveText('← Klanten');
        expect((await eerste.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
      expect(await page.locator('#klanten-app .knop-hoofd').count()).toBeLessThanOrEqual(1);
    }
    await page.goBack();
    await expect(page.getByRole('heading', { level: 2, name: 'Testklant Bakker' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Klanten' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('link', { name: '← Klanten' }).click();
    await expect(page).toHaveURL(/#klanten$/);
    // de tab Klanten vanuit een klantscherm blijft op dat scherm; vanuit een andere tab terug naar de lijst
    await page.goto('/beheer#klant/1');
    await page.getByRole('tab', { name: 'Klanten' }).click();
    await expect(page).toHaveURL(/#klant\/1$/);
    await page.getByRole('tab', { name: 'Boekingen' }).click();
    await page.getByRole('tab', { name: 'Klanten' }).click();
    await expect(page).toHaveURL(/#klanten$/);
    await page.getByRole('tab', { name: 'Facturen' }).click();
    await expect(page).toHaveURL(/#facturen$/);
    await expect(page.locator('#paneel-facturen').getByRole('heading', { level: 2, name: 'Facturen' })).toBeVisible();
  });

  for (const hoogte of [844, 664]) {
    test(`K-O2: tab "Klanten" (≥ 44 px) en "+ Nieuwe factuur" zonder scrollen in beeld (390 × ${hoogte})`, async ({ page }, info) => {
      test.skip(info.project.name !== 'mobiel', 'maat wordt hier zelf gezet');
      await page.setViewportSize({ width: 390, height: hoogte });
      await open(page, '/beheer#facturen');
      for (const el of [page.getByRole('tab', { name: 'Klanten' }), page.getByRole('link', { name: '+ Nieuwe factuur', exact: true })]) {
        const b = await el.boundingBox();
        expect(b.y + b.height).toBeLessThanOrEqual(hoogte);
        expect(b.height).toBeGreaterThanOrEqual(44);
        expect(b.width).toBeGreaterThanOrEqual(44);
      }
    });
  }
});

// ---------- Lijst (criterium 2, K-O4, K-O5) ----------
test.describe('klanten: lijst', () => {
  test('naam, plaats, e-mail of telefoon; op naam zonder hoofdletters; aantal; kaarten tot 760 px, tabel vanaf 761 px', async ({ page }) => {
    await open(page);
    await expect(page.locator('.aantal-klanten')).toHaveText('9 klanten');
    const breed = page.viewportSize().width >= 761;
    if (breed) {
      const tabel = page.locator('table.klant-tabel');
      await expect(tabel).toBeVisible();
      await expect(tabel.locator('caption')).toHaveText('Klanten, op naam');
      await expect(tabel.locator('thead th[scope="col"]')).toHaveText(['Naam', 'Plaats', 'Contact']);
      const namen = await tabel.locator('tbody tr td:first-child').allTextContents();
      expect(namen[0]).toBe('aagje Proefpersoon');
      expect(namen).toEqual([...namen].sort((a, b) => a.localeCompare(b, 'nl', { sensitivity: 'base' })));
      await expect(tabel.locator('tbody tr').filter({ hasText: 'Proefklant Zonder Adres' }).locator('td').nth(2)).toHaveText('06 – 00 00 00 02');
      await expect(tabel.locator('tbody tr').filter({ hasText: 'Testklant Jansen' }).locator('td').nth(1)).toHaveText('Voorbeelddorp');
      // hele rij aanklikbaar
      await tabel.locator('tbody tr').filter({ hasText: 'Testklant Jansen' }).locator('td').nth(1).click();
      await expect(page).toHaveURL(/#klant\/1$/);
    } else {
      const kaarten = page.locator('ul.klant-kaarten > li > a');
      await expect(kaarten).toHaveCount(9);
      await expect(page.locator('table.klant-tabel')).toBeHidden();
      await expect(kaarten.first()).toContainText('aagje Proefpersoon');
      await expect(kaarten.first()).toContainText('Proefdorp · aagje@voorbeeld.test');
      await expect(kaarten.filter({ hasText: 'Zonder Adres' })).toContainText('06 – 00 00 00 02');
      for (const b of await kaarten.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(b).toBeGreaterThanOrEqual(64);
      await kaarten.filter({ hasText: 'Testklant Jansen' }).click();
      await expect(page).toHaveURL(/#klant\/1$/);
    }
  });

  test('zoeken filtert per toets, zonder hoofdletters en spaties; geen treffers geeft een zin', async ({ page }) => {
    await open(page);
    const zoek = page.getByRole('searchbox', { name: 'Zoek een klant' });
    await expect(zoek).toHaveAccessibleDescription('Op naam, e-mail, plaats, postcode of telefoon.');
    const lijst = page.locator('.lijst-uitkomst');
    await zoek.pressSequentially('VOORBEELD DORP');
    await expect(page.locator('.aantal-klanten')).toHaveText('1 van 9 klanten');
    await expect(lijst).toContainText('Testklant Jansen');
    await zoek.fill('2345bc');
    await expect(lijst).toContainText('Testklant Bakker');
    await expect(page.locator('.aantal-klanten')).toHaveText('1 van 9 klanten');
    await zoek.fill('0600000003');
    await expect(lijst).toContainText('Proefklant Oosterhuis');
    await zoek.fill('smit@');
    await expect(lijst).toContainText('Testklant Smit');
    await zoek.fill('verzin stad');
    await expect(lijst).toContainText('Testklant de Vries');
    await zoek.fill('Niemand');
    await expect(lijst).toHaveText('Geen klanten gevonden voor “Niemand”.');
    await expect(page.locator('.aantal-klanten')).toHaveText('0 van 9 klanten');
    await zoek.fill('');
    await expect(page.locator('.aantal-klanten')).toHaveText('9 klanten');
  });

  test('lege lijst: zin met "+ Nieuwe klant" (schrijven), alleen de zin (lezen); zonder opslag een nette zin', async ({ page }) => {
    await open(page, '/beheer#klanten', { opslag: 'leeg' });
    await expect(page.locator('.leeg-lijst')).toContainText('Nog geen klanten.');
    await expect(page.locator('.leeg-lijst').getByRole('link', { name: '+ Nieuwe klant' })).toBeVisible();
    await open(page, '/beheer#klanten', { opslag: 'leeg', rol: 'lezen' });
    await expect(page.locator('.leeg-lijst')).toHaveText('Nog geen klanten.');
    for (const adres of ['#klanten', '#klant/1', '#klant/nieuw']) {
      await open(page, '/beheer' + adres, { opslag: 'geen' });
      await expect(page.locator('#klanten-app .melding')).toHaveText('De klanten zijn nog niet beschikbaar: de opslag is nog niet ingesteld.');
      await expect(page.locator('#klanten-app input')).toHaveCount(0);
    }
  });
});

// ---------- Nieuw en wijzigen (criterium 3, 4, K-O6, K-O7) ----------
test.describe('klanten: nieuw en wijzigen', () => {
  test('hetzelfde klantformulier als in "Nieuwe factuur": velden, labels, volgorde en autocomplete', async ({ page }) => {
    const velden = () => page.locator('.klant-velden input').evaluateAll((els) => els.map((e) => [e.id, e.type, e.getAttribute('autocomplete'), e.labels[0] && e.labels[0].textContent]));
    await open(page, '/beheer#factuur/nieuw');
    await page.getByRole('button', { name: '+ Nieuwe klant' }).click();
    const inFactuur = await velden();
    await open(page, '/beheer#klant/nieuw');
    const inKlant = await velden();
    expect(inKlant).toEqual(inFactuur);
    expect(inKlant.map((v) => v[0])).toEqual(['k-naam', 'k-straat', 'k-postcode', 'k-plaats', 'k-land', 'k-email', 'k-telefoon', 'k-verzend-anders', 'k-verzend_straat', 'k-verzend_postcode', 'k-verzend_plaats', 'k-verzend_land']);
    await expect(page.getByLabel('Verzendadres is anders')).not.toBeChecked();
    await expect(page.locator('.verzend-velden')).toBeHidden();
    await verwachtNetjes(page, 'nieuwe klant');
  });

  test('nieuwe klant: fout bij het veld met behoud van invoer, daarna opslaan → status en #klant/<id>', async ({ page }) => {
    await open(page, '/beheer#klant/nieuw');
    await expect(page.getByRole('heading', { level: 2, name: 'Nieuwe klant' })).toBeVisible();
    await page.getByLabel('E-mail (optioneel)').fill('fout@@voorbeeld.test');
    await page.getByRole('button', { name: 'Klant opslaan' }).click();
    const naam = page.locator('#k-naam');
    await expect(naam).toHaveAttribute('aria-invalid', 'true');
    await expect(naam).toBeFocused();
    await expect(page.locator('#k-email')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#k-email')).toHaveValue('fout@@voorbeeld.test');
    await verwachtNetjes(page, 'nieuwe klant met fouten');
    await naam.fill('Proefklant Nieuw');
    await page.getByLabel('E-mail (optioneel)').fill('nieuw@voorbeeld.test');
    await page.getByLabel('Verzendadres is anders').check();
    await page.getByLabel('Straat en huisnummer (verzenden)').fill('Pakketstraat 1');
    await page.getByRole('button', { name: 'Klant opslaan' }).click();
    await expect(page).toHaveURL(/#klant\/\d+$/);
    await expect(page.locator('#klant-status')).toHaveText('Klant opgeslagen.');
    await expect(page.locator('#klant-status')).toHaveAttribute('role', 'status');
    await expect(page.getByRole('heading', { level: 2, name: 'Proefklant Nieuw' })).toBeVisible();
    await expect(page.getByLabel('Straat en huisnummer (verzenden)')).toHaveValue('Pakketstraat 1');
    await expect(page.locator('.klant-facturen')).toContainText('Nog geen facturen voor deze klant.');
    await expect(page.getByRole('button', { name: 'Klant verwijderen' })).toBeVisible();
    await page.getByRole('link', { name: '← Klanten' }).click();
    await expect(page.locator('.aantal-klanten')).toHaveText('10 klanten');
  });

  test('wijzigen: "Klant opgeslagen."; 409 als iemand anders eerder was, met de invoer en "Nieuwste gegevens laden"', async ({ page }) => {
    const sessie = await open(page, '/beheer#klant/1');
    await page.getByLabel('Plaats', { exact: true }).fill('Nieuwe Testplaats');
    await page.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await expect(page.locator('#klant-status')).toHaveText('Klant opgeslagen.');
    // iemand anders wijzigt intussen (zelfde opslag, eigen verzoek)
    const r = await page.request.put('/api/beheer/klanten/1', { headers: { Origin: new URL(page.url()).origin, 'x-testrol': 'schrijven', 'x-testsessie': sessie }, data: { naam: 'Testklant Jansen', plaats: 'Andere Plaats', versie: 2 } });
    expect(r.status()).toBe(200);
    await page.getByLabel('Plaats', { exact: true }).fill('Mijn Plaats');
    await page.getByRole('button', { name: 'Opslaan', exact: true }).click();
    const melding = page.locator('.klant-form > .melding');
    await expect(melding).toContainText('Deze klant is intussen gewijzigd. Je wijzigingen zijn niet opgeslagen.');
    await expect(melding).toBeFocused();
    await expect(page.getByLabel('Plaats', { exact: true })).toHaveValue('Mijn Plaats');
    const b = await melding.boundingBox();
    const form = await page.locator('.klant-form fieldset').boundingBox();
    expect(b.y).toBeLessThan(form.y);
    await verwachtNetjes(page, '409');
    await page.getByRole('button', { name: 'Nieuwste gegevens laden' }).click();
    await expect(page.getByLabel('Plaats', { exact: true })).toHaveValue('Andere Plaats');
    await page.getByLabel('Plaats', { exact: true }).fill('Mijn Plaats');
    await page.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await expect(page.locator('#klant-status')).toHaveText('Klant opgeslagen.');
  });

  test('wijzigen vanuit het factuurscherm stuurt de versie mee (V8)', async ({ page }) => {
    await open(page, '/beheer#factuur/3');
    await page.getByRole('button', { name: /^Wijzig gegevens van Testklant de Vries$/ }).click();
    await page.getByLabel('Plaats', { exact: true }).fill('Factuurplaats');
    await page.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await expect(page.locator('#factuur-status')).toHaveText('Concept opgeslagen.');
    await page.goto('/beheer#klant/4');
    await expect(page.getByLabel('Plaats', { exact: true })).toHaveValue('Factuurplaats');
  });
});

// ---------- Facturen, verwijderen en vaste kopie (criterium 5–7, K-O8, K-O9) ----------
test.describe('klanten: facturen en verwijderen', () => {
  test('facturen van de klant met link; verwijderen per geval: definitief, alleen concept, geen factuur', async ({ page }) => {
    await open(page, '/beheer#klant/2');
    const facturen = page.locator('.klant-facturen');
    await expect(facturen.getByRole('heading', { level: 3, name: 'Facturen' })).toBeVisible();
    await expect(facturen).toContainText(/20\d\d-002/);
    await expect(facturen.locator('.status:visible').first()).toHaveText('Open');
    await expect(facturen).toContainText('€ 254,25');
    await expect(page.locator('.klant-verwijderen')).toContainText('Deze klant staat op een definitieve factuur en blijft daarom bewaard (bewaarplicht 7 jaar).');
    await expect(page.getByRole('button', { name: /verwijderen/i })).toHaveCount(0);

    await open(page, '/beheer#klant/4');
    await expect(page.locator('.klant-facturen')).toContainText('Concept');
    await expect(page.locator('.klant-verwijderen')).toContainText('Deze klant staat op een concept. Haal eerst het concept weg; daarna kun je de klant verwijderen.');
    await expect(page.getByRole('button', { name: /verwijderen/i })).toHaveCount(0);
    await page.locator('.klant-facturen a:visible').first().click();
    await expect(page).toHaveURL(/#factuur\/3$/);
    await expect(page.getByRole('tab', { name: 'Facturen' })).toHaveAttribute('aria-selected', 'true');
  });

  test('verwijderen: bevestiging met focus op Annuleren, Esc sluit en focus terug; daarna verwijderd', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await open(page, '/beheer#klant/7');
    await expect(page.locator('.klant-facturen')).toContainText('Nog geen facturen voor deze klant.');
    const knop = page.getByRole('button', { name: 'Klant verwijderen' });
    await knop.click();
    const dlg = page.getByRole('dialog', { name: 'Klant verwijderen?' });
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('Proefklant Verzend');
    await expect(dlg).toContainText('Dit kun je niet ongedaan maken.');
    await expect(dlg.getByRole('button', { name: 'Annuleren' })).toBeFocused();
    const box = await dlg.boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(664);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
    await expect(knop).toBeFocused();
    await knop.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Annuleren' }).click();
    await expect(knop).toBeFocused();
    await knop.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Verwijderen' }).click();
    await expect(page).toHaveURL(/#klanten$/);
    await expect(page.locator('#klant-status')).toHaveText('Proefklant Verzend is verwijderd.');
    await expect(page.getByRole('heading', { level: 2, name: 'Klanten' })).toBeFocused();
    await expect(page.locator('.aantal-klanten')).toHaveText('8 klanten');
    await expect(page.locator('.lijst-uitkomst')).not.toContainText('Proefklant Verzend');
  });

  test('vaste kopie: na wijzigen tonen de definitieve factuur en de print de oude gegevens, het concept de nieuwe (criterium 7)', async ({ page }) => {
    await open(page, '/beheer#klant/2');
    await page.getByLabel('Naam', { exact: true }).fill('Proefklant Hernoemd');
    await page.getByLabel('Straat en huisnummer', { exact: true }).fill('Nieuwe Proefweg 99');
    await page.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await expect(page.locator('#klant-status')).toHaveText('Klant opgeslagen.');
    await expect(page.getByRole('heading', { level: 2, name: 'Proefklant Hernoemd' })).toBeVisible();
    // de definitieve factuur in de lijst van de klant toont de naam uit de vaste kopie
    await expect(page.locator('.klant-facturen')).toContainText('Op de factuur: Testklant Bakker');
    await page.goto('/beheer#factuur/2');
    await expect(page.locator('.klantkaart')).toContainText('Testklant Bakker');
    await expect(page.locator('.klantkaart')).toContainText('Proefweg 22');
    await expect(page.locator('.klantkaart')).not.toContainText('Hernoemd');
    await page.goto('/beheer/print/2');
    await expect(page.locator('main')).toContainText('Testklant Bakker');
    await expect(page.locator('main')).not.toContainText('Proefklant Hernoemd');
    // concept: de nieuwe gegevens
    await page.goto('/beheer#klant/4');
    await wachtOpRust(page);
    await page.getByLabel('Naam', { exact: true }).fill('Proefklant Concept Nieuw');
    await page.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await expect(page.locator('#klant-status')).toHaveText('Klant opgeslagen.');
    await page.goto('/beheer#factuur/3');
    await expect(page.locator('.klantkaart')).toContainText('Proefklant Concept Nieuw');
    await page.goto('/beheer/print/3');
    await expect(page.locator('main')).toContainText('Proefklant Concept Nieuw');
  });
});

// ---------- Rol lezen (criterium 8, K-O10) ----------
test.describe('klanten: rol lezen', () => {
  test('alleen kijken: geen knoppen of velden in de DOM; gegevens en facturen wel; #klant/nieuw → #klanten', async ({ page }) => {
    await open(page, '/beheer#klanten', { rol: 'lezen' });
    await expect(page.locator('.aantal-klanten')).toHaveText('9 klanten');
    await expect(page.getByRole('link', { name: '+ Nieuwe klant' })).toHaveCount(0);
    await expect(page.getByRole('searchbox', { name: 'Zoek een klant' })).toBeVisible();
    await open(page, '/beheer#klant/2', { rol: 'lezen' });
    await expect(page.locator('#klanten-app form, #klanten-app button, #klanten-app input:not([type=search]), #klanten-app textarea, #klanten-app select')).toHaveCount(0);
    await expect(page.locator('.klant-verwijderen')).toHaveCount(0);
    const dl = page.locator('dl.gegevens');
    await expect(dl).toContainText('Testklant Bakker');
    await expect(dl).toContainText('Proefweg 22');
    await expect(dl).toContainText('Verzendadres');
    await expect(dl).toContainText('Andere Proefweg 5');
    await expect(page.locator('.klant-facturen')).toContainText(/20\d\d-002/);
    await open(page, '/beheer#klant/1', { rol: 'lezen' });
    await expect(page.locator('dl.gegevens')).not.toContainText('Verzendadres');
    await expect(page.locator('dl.gegevens')).toContainText('jansen@voorbeeld.test');
    await open(page, '/beheer#klant/nieuw', { rol: 'lezen' });
    await expect(page).toHaveURL(/#klanten$/);
    await expect(page.locator('#klanten-app form')).toHaveCount(0);
  });
});

// ---------- K-O17: geen horizontaal scrollen, tikdoelen en tekst, op elke maat ----------
test.describe('klanten: maten (criterium 10, K-O17)', () => {
  for (const [b, hh] of [[360, 800], [390, 844], [390, 664], [768, 1024], [1440, 900]]) {
    test(`${b} × ${hh}: lijst, lange gegevens, klantscherm en zoeken zonder treffers`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop' && info.project.name !== 'mobiel', 'maat wordt hier zelf gezet');
      test.skip(info.project.name === 'desktop' && b < 761, 'smal op het mobiele project (touch)');
      test.skip(info.project.name === 'mobiel' && b >= 761, 'breed op het desktopproject');
      await page.setViewportSize({ width: b, height: hh });
      for (const rol of ['schrijven', 'lezen']) {
        await open(page, '/beheer#klanten', { rol });
        await verwachtNetjes(page, `lijst ${rol}`);
        await page.getByRole('searchbox', { name: 'Zoek een klant' }).fill('Niemandsland');
        await verwachtNetjes(page, `geen treffers ${rol}`);
        for (const id of [8, 2, 4]) {
          await open(page, `/beheer#klant/${id}`, { rol });
          await verwachtNetjes(page, `klant ${id} ${rol}`);
        }
      }
      await open(page, '/beheer#klanten', { opslag: 'leeg' });
      await verwachtNetjes(page, 'lege lijst');
      await open(page, '/beheer#facturen');
      await verwachtNetjes(page, 'factuurlijst met vijf tabs');
      expect(await geenHorizontaalScrollen(page)).toBe(true);
    });
  }

  test('alles met het toetsenbord: lijst → klant → opslaan', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'toetsenbord op desktop');
    await open(page, '/beheer#facturen');
    await page.getByRole('tab', { name: 'Facturen' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Klanten' })).toBeFocused();
    await expect(page).toHaveURL(/#klanten$/);
    await expect(page.locator('#paneel-klanten').getByRole('heading', { level: 2, name: 'Klanten' })).toBeVisible();
    await page.keyboard.press('Tab'); // van de tabrij naar het paneel
    await expect(page.locator('#paneel-klanten')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: '+ Nieuwe klant' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('searchbox', { name: 'Zoek een klant' })).toBeFocused();
    await page.keyboard.type('jansen');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Testklant Jansen' }).locator('visible=true')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 2, name: 'Testklant Jansen' })).toBeFocused();
    await page.getByLabel('Telefoon (optioneel)').focus();
    await page.keyboard.type('06 – 00 00 00 09');
    await page.keyboard.press('Enter');
    await expect(page.locator('#klant-status')).toHaveText('Klant opgeslagen.');
  });
});
