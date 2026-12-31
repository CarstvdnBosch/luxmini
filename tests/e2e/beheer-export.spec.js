// Beheer S6: tab Export (heette Exporteren; besluit Carst 30 dec.), in testmodus (scripts/serveer.mjs; brief 2026-11-07-beheer-administratie, S6 criteria 1, 8 en 9;
// Ontwerprichting S6 punt 1–3 met de herziene hulpregel; O15, O16, O23, O50–O52). De klok van de browser staat op 15 mei van het
// lopende jaar: 1e kwartaal voorbij, 2e loopt nog, 3e en 4e nog niet begonnen (staan er niet). Het jaar ervoor is afgesloten,
// het jaar erna is open en leeg. Het gedownloade bestand wordt hier met de lezer van de import (S5) teruggelezen.
// De axe-toetsen van deze schermen staan in beheer-toegankelijkheid.spec.js.
import { readFileSync } from 'node:fs';
import { test, expect, wachtOpRust } from './hulp.js';
import { leesImport } from '../../public/beheer/import-lezen.js';

const uniek = () => `e2e-export-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const J = new Date().getFullYear();
const HULP = 'Download de administratie als Excel voor de accountant, met dezelfde tabbladen als je Excel: een tabblad per maand, OB Aangifte en Q1–Q4 Belastingdienst. De Q-tabbladen zijn eenvoudiger: alleen de bedragen, zonder het formulier en de afbeeldingen.';
// S3b (brief 2026-12-30-beheer-bank-kas, O71): de kasregel noemt het eindsaldo kas van de periode (vervangt de oude HULP_KAS).
// Kas met de hand: beginsaldo 20,00; maart + 50,00 − 12,50 = 57,50 (daarna geen kasboekingen).
const HULP_KAS = (bedrag) => `Kassaldo aan het eind van deze periode: ${bedrag}. Dat staat niet in het bestand, want je Excel heeft geen kassaldo.`;

async function open(page, pad = '/beheer#exporteren', { rol = 'schrijven', opslag, wacht = true } = {}) {
  await page.clock.setFixedTime(new Date(J, 4, 15, 10, 0));
  await page.setExtraHTTPHeaders({ 'x-testrol': rol, 'x-testsessie': uniek(), ...(opslag ? { 'x-testopslag': opslag } : {}) });
  await page.goto('about:blank');
  await page.goto(pad);
  await wachtOpRust(page);
  if (wacht) await expect(page.locator('#paneel-exporteren h2')).toBeVisible();
}
const p = (page) => page.locator('#paneel-exporteren');
const keuzes = (page) => p(page).locator('#ex-periode label').evaluateAll((els) => els.map((e) => e.textContent));
const knop = (page) => p(page).getByRole('button', { name: /Download Excel|Bezig met maken/ });
const geenHorizontaalScrollen = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function download(page) {
  const [dl] = await Promise.all([page.waitForEvent('download'), knop(page).click()]);
  const pad = await dl.path();
  return { naam: dl.suggestedFilename(), bytes: new Uint8Array(readFileSync(pad)) };
}

test.describe('exporteren', () => {
  for (const rol of ['schrijven', 'lezen']) {
    test(`heel jaar en kwartaal (${rol}): periode, samenvatting, download en status; het bestand is weer te importeren (O51, O52)`, async ({ page }) => {
      await open(page, '/beheer#exporteren', { rol });
      await expect(p(page).getByRole('heading', { level: 2, name: 'Export', exact: true })).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`#exporteren/${J}$`));
      await expect(p(page).getByLabel('Boekjaar')).toHaveValue(String(J));
      await expect(p(page).locator('.export-hulp').first()).toHaveText(HULP);
      await expect(p(page).getByRole('group', { name: 'Periode' })).toBeVisible();
      expect(await keuzes(page)).toEqual([`Heel ${J} (januari–december)`, '1e kwartaal (januari–maart)', '2e kwartaal (april–juni) (loopt nog)']);
      await expect(p(page).getByLabel(`Heel ${J} (januari–december)`)).toBeChecked();
      await expect(p(page).locator('#ex-bestand')).toHaveText(`administratie_LUX-Mini_${J}.xlsx`);
      await expect(p(page).locator('#ex-aantal')).toHaveText('8'); // S3b: ook een kasuitgave in maart
      // kasboekingen in maart: de tweede hulpregel met het eindsaldo kas van de periode
      await expect(p(page).locator('.export-hulp').nth(1)).toBeVisible();
      await expect(p(page).locator('.export-hulp').nth(1)).toHaveText(HULP_KAS('€ 57,50'));
      // 48 px per keuze (O51)
      const hoogtes = await p(page).locator('#ex-periode .seg label').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
      expect(Math.min(...hoogtes)).toBeGreaterThanOrEqual(48);
      // rol lezen: dezelfde knop, geen andere knoppen dan de download (O15)
      await expect(p(page).locator('button')).toHaveCount(1);

      const jaar = await download(page);
      expect(jaar.naam).toBe(`administratie_LUX-Mini_${J}.xlsx`);
      await expect(page.locator('#export-status')).toHaveText(`Excel gedownload: administratie_LUX-Mini_${J}.xlsx.`);
      await expect(page.locator('#export-status')).toBeVisible();
      await expect(knop(page)).toBeFocused();
      await expect(knop(page)).toHaveText('Download Excel');
      const terug = await leesImport(jaar.bytes);
      expect(terug.soort).toBe('ok');
      expect(terug.jaar).toBe(J);
      expect(terug.aantal).toBe(8);
      expect(terug.klopt).toBe(true);
      // het bestand heeft alleen het banksaldo (C10 december = € 333,10), geen kassaldo (criterium 9)
      expect(terug.maanden[11].eind_excel_cent).toBe(33310);

      // 1e kwartaal: ook kasboekingen, dus de kasregel met het eindsaldo kas van maart
      await p(page).getByText('1e kwartaal (januari–maart)').click();
      await expect(p(page).locator('.export-hulp').nth(1)).toHaveText(HULP_KAS('€ 57,50'));

      // 2e kwartaal: bestandsnaam en aantal wisselen mee, geen kasboeking → geen tweede hulpregel
      await p(page).getByText('2e kwartaal (april–juni) (loopt nog)').click();
      await expect(p(page).locator('#ex-bestand')).toHaveText(`administratie_LUX-Mini_${J}_Q2.xlsx`);
      await expect(p(page).locator('#ex-aantal')).toHaveText('2');
      await expect(p(page).locator('.export-hulp').nth(1)).toBeHidden();
      const q2 = await download(page);
      expect(q2.naam).toBe(`administratie_LUX-Mini_${J}_Q2.xlsx`);
      const t2 = await leesImport(q2.bytes);
      expect(t2.soort).toBe('ok');
      expect(t2.aantal).toBe(2);
    });
  }

  // S3b ronde 2 (ontwerpgate): het bedrag in de kasregel breekt nooit af, ook niet op 360 px
  test('kasregel op 360 px: het bedrag staat op één regel', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobiel', 'breedte wordt hier zelf gezet');
    await page.setViewportSize({ width: 360, height: 800 });
    await open(page);
    const span = p(page).locator('.export-kas .nowrap');
    await expect(span).toHaveText('€ 57,50');
    expect(await span.evaluate((e) => [e.getClientRects().length, getComputedStyle(e).whiteSpace])).toEqual([1, 'nowrap']);
  });

  test('afgesloten jaar, rol lezen: de O16-regel, alle vier kwartalen en een werkende download (O16, O52)', async ({ page }) => {
    await open(page, `/beheer#exporteren/${J - 1}`, { rol: 'lezen' });
    await expect(page.locator('#meekijken')).toBeVisible();
    await expect(p(page).locator('.afgesloten-regel')).toHaveText(`Boekjaar ${J - 1} is afgesloten. Je kunt het bekijken en exporteren.`);
    await expect(p(page).getByLabel('Boekjaar')).toHaveValue(String(J - 1));
    expect(await keuzes(page)).toEqual([`Heel ${J - 1} (januari–december)`, '1e kwartaal (januari–maart)', '2e kwartaal (april–juni)',
      '3e kwartaal (juli–september)', '4e kwartaal (oktober–december)']);
    await p(page).getByText('4e kwartaal (oktober–december)').click();
    const q4 = await download(page);
    expect(q4.naam).toBe(`administratie_LUX-Mini_${J - 1}_Q4.xlsx`);
    await expect(page.locator('#export-status')).toHaveText(`Excel gedownload: administratie_LUX-Mini_${J - 1}_Q4.xlsx.`);
  });

  test('jaarwissel: het <select> blijft, een kwartaal dat er niet is springt naar heel jaar; leeg jaar met de hulpregel; gedeeld met Boekingen (O23, O51)', async ({ page }) => {
    await open(page);
    await p(page).getByText('2e kwartaal (april–juni) (loopt nog)').click();
    await p(page).getByLabel('Boekjaar').evaluate((el) => { el.dataset.zelfde = 'ja'; });
    await p(page).getByLabel('Boekjaar').selectOption(String(J + 1));
    await expect(p(page).locator('#ex-bestand')).toHaveText(`administratie_LUX-Mini_${J + 1}.xlsx`);
    await expect(p(page).getByLabel('Boekjaar')).toHaveAttribute('data-zelfde', 'ja');
    await expect(page).toHaveURL(new RegExp(`#exporteren/${J + 1}$`));
    expect(await keuzes(page)).toEqual([`Heel ${J + 1} (januari–december)`]);
    await expect(p(page).getByLabel(`Heel ${J + 1} (januari–december)`)).toBeChecked();
    await expect(p(page).locator('#ex-aantal')).toHaveText('0');
    await expect(p(page).locator('.export-leeg')).toHaveText(`Er zijn nog geen boekingen in ${J + 1}. Het bestand heeft dan lege maandtabbladen.`);
    const leeg = await download(page);
    const terug = await leesImport(leeg.bytes);
    expect(terug.soort).toBe('ok');
    expect(terug.aantal).toBe(0);
    // terug naar het lopende jaar: heel jaar blijft gekozen
    await p(page).getByLabel('Boekjaar').selectOption(String(J));
    await expect(p(page).locator('#ex-aantal')).toHaveText('8');
    // hetzelfde jaar in Boekingen en terug (O23)
    await p(page).getByLabel('Boekjaar').selectOption(String(J - 1));
    await page.getByRole('tab', { name: 'Boekingen' }).click();
    await expect(page.locator('#paneel-boekingen select')).toHaveValue(String(J - 1));
    await page.getByRole('tab', { name: 'Export' }).click();
    await expect(p(page).getByLabel('Boekjaar')).toHaveValue(String(J - 1));
  });

  test('bezig en fout: "Bezig met maken…", daarna de melding; de focus blijft op de knop (punt 3, O52)', async ({ page }) => {
    await open(page);
    let laat = null;
    await page.route('**/api/beheer/export?*', async (route) => {
      if (laat) { await laat; return route.abort(); }
      return route.continue();
    });
    let los;
    laat = new Promise((r) => { los = r; });
    await knop(page).focus();
    await page.keyboard.press('Enter');
    await expect(knop(page)).toHaveText('Bezig met maken…');
    await expect(knop(page)).toHaveAttribute('aria-disabled', 'true');
    los();
    await expect(p(page).locator('.export-fout')).toHaveText('Het bestand kon niet worden gemaakt. Probeer het opnieuw.');
    await expect(knop(page)).toHaveText('Download Excel');
    await expect(knop(page)).not.toHaveAttribute('aria-disabled', /.*/);
    await expect(knop(page)).toBeFocused();
    await expect(page.locator('#export-status')).toHaveText('');
  });

  test('zonder opslag en zonder boekjaar: een nette zin, geen knop', async ({ page }) => {
    await open(page, '/beheer#exporteren', { opslag: 'geen' });
    await expect(p(page).locator('.melding')).toHaveText('Exporteren is nog niet beschikbaar: de opslag is nog niet ingesteld.');
    await expect(p(page).locator('button')).toHaveCount(0);
    await open(page, '/beheer#exporteren', { opslag: 'leeg' });
    await expect(p(page).locator('.leeg-lijst')).toHaveText('Er is nog geen boekjaar. Zodra er een is, kun je hier de administratie als Excel downloaden.');
    await expect(p(page).locator('button, select')).toHaveCount(0);
  });

  test('de tab opent de export van het gekozen jaar; een adres met #exporteren/<jaar> opent de tab', async ({ page }) => {
    await open(page, '/beheer', { wacht: false });
    await page.getByRole('tab', { name: 'Export' }).click();
    await expect(page.getByRole('tab', { name: 'Export' })).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(new RegExp(`#exporteren/${J}$`));
    await expect(p(page).locator('#ex-download')).toBeVisible();
    await page.goto('about:blank');
    await page.goto(`/beheer#exporteren/${J - 1}`);
    await expect(page.getByRole('tab', { name: 'Export' })).toHaveAttribute('aria-selected', 'true');
    await expect(p(page).getByLabel('Boekjaar')).toHaveValue(String(J - 1));
  });

  for (const [naam, pad, rol] of [['lopend jaar, schrijven', '/beheer#exporteren', 'schrijven'], ['afgesloten jaar, lezen', `/beheer#exporteren/${J - 1}`, 'lezen']]) {
    test(`O50: "Download Excel" zonder scrollen in beeld op 390 × 844, niets horizontaal, bestandsnaam binnen de kolom (${naam})`, async ({ page }, info) => {
      await open(page, pad, { rol });
      await expect(knop(page)).toBeVisible();
      if (info.project.name === 'mobiel') {
        const vak = await knop(page).boundingBox();
        expect(vak.y + vak.height).toBeLessThanOrEqual(844);
      }
      expect(await geenHorizontaalScrollen(page)).toBe(true);
      const bestand = p(page).locator('#ex-bestand');
      expect(await bestand.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
      const kolom = await p(page).locator('.export-form').boundingBox();
      const b = await bestand.boundingBox();
      expect(b.x + b.width).toBeLessThanOrEqual(kolom.x + kolom.width + 1);
      // tikdoelen minstens 44 px, tekst minstens 16 px
      expect((await knop(page).boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect(await p(page).locator('.export-hulp, #ex-bestand, .seg label').evaluateAll((els) => els.every((e) => parseFloat(getComputedStyle(e).fontSize) >= 16))).toBe(true);
    });
  }
});

test('360 px: niets horizontaal, de bestandsnaam breekt binnen de kolom', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobiel', 'één keer, op 360 px');
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page, `/beheer#exporteren/${J - 1}`, { rol: 'lezen' });
  expect(await geenHorizontaalScrollen(page)).toBe(true);
  expect(await p(page).locator('#ex-bestand').evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
});
