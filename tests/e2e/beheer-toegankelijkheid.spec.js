// Beheer S1: toegankelijkheid (axe, WCAG 2.1 AA) van het eerste scherm en elke tab,
// op elk scherm en met rol schrijven en lezen (brief 2026-11-07-beheer-administratie, criterium 10, O21).
// Facturen (brief 2026-12-28-beheer-factuur, criterium 28 en O19): lijst (ook met filter), nieuwe factuur (leeg, ingevuld,
// met fouten, snelpaneel open), bevestiging "Definitief maken", definitieve factuur met de betaling uitgeklapt,
// creditfactuur, instellingen en printweergave.
// Boekingen (brief 2026-11-07-beheer-administratie, S2): lijst, invulscherm, foutmeldingen, bevestiging en lege staat, onderaan.
import AxeBuilder from '@axe-core/playwright';
import { test, expect, wachtOpRust } from './hulp.js';

const REGELS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const samenvatting = (v) => v.map((o) => `${o.id}: ${o.help}\n` + o.nodes.slice(0, 5).map((n) => `    ${n.target.join(' ')}`).join('\n')).join('\n');

for (const rol of ['schrijven', 'lezen']) {
  test.describe(`beheer, rol ${rol}`, () => {
    test.use({ extraHTTPHeaders: { 'x-testrol': rol } });
    for (const tab of ['Facturen', 'Boekingen', 'Overzicht', 'Exporteren']) {
      test(`toegankelijkheid beheer, tab ${tab} (${rol})`, async ({ page }) => {
        await page.goto('/beheer');
        await wachtOpRust(page);
        await expect(page.locator('#wie')).toBeVisible();
        await page.getByRole('tab', { name: tab }).click();
        const uitslag = await new AxeBuilder({ page }).withTags(REGELS).analyze();
        expect(uitslag.violations, `WCAG-overtredingen op /beheer (${tab}, ${rol}):\n${samenvatting(uitslag.violations)}`).toEqual([]);
      });
    }
  });
}

// ---------- Facturen (criterium 28, O19) ----------
const uniek = () => `axe-${Date.now()}-${Math.random().toString(36).slice(2)}`;
async function axe(page, wat) {
  const uitslag = await new AxeBuilder({ page }).withTags(REGELS).analyze();
  expect(uitslag.violations, `WCAG-overtredingen (${wat}):\n${samenvatting(uitslag.violations)}`).toEqual([]);
}
async function open(page, pad, rol, extra = {}) {
  await page.setExtraHTTPHeaders({ 'x-testrol': rol, 'x-testsessie': uniek(), ...extra });
  await page.goto(pad);
  await wachtOpRust(page);
  await expect(page.locator('#paneel-facturen h2, main h1').first()).toBeVisible();
}

for (const rol of ['schrijven', 'lezen']) {
  test.describe(`facturen, rol ${rol}`, () => {
    test(`toegankelijkheid facturen: lijst, filter, factuur, instellingen, printweergave (${rol})`, async ({ page }) => {
      await open(page, '/beheer#facturen', rol);
      await axe(page, `lijst ${rol}`);
      await page.getByRole('button', { name: /Open/ }).click();
      await axe(page, `lijst met filter ${rol}`);
      await open(page, '/beheer#facturen', rol, { 'x-testopslag': 'leeg' });
      await axe(page, `lege lijst ${rol}`);
      await open(page, '/beheer#facturen', rol, { 'x-testopslag': 'geen' });
      await axe(page, `zonder opslag ${rol}`);
      await open(page, '/beheer#factuur/2', rol);
      await axe(page, `definitieve factuur ${rol}`);
      if (rol === 'schrijven') {
        await page.getByRole('button', { name: 'Betaling vastleggen' }).click();
        await axe(page, 'betaling uitgeklapt');
      }
      await open(page, '/beheer#factuur/3', rol);
      await axe(page, `concept ${rol}`);
      await open(page, '/beheer#facturen/instellingen', rol);
      await axe(page, `instellingen ${rol}`);
      for (const id of [2, 3]) {
        await open(page, `/beheer/print/${id}`, rol);
        await axe(page, `printweergave ${id} ${rol}`);
      }
    });
  });
}

test.describe('facturen, rol schrijven: invullen', () => {
  test('toegankelijkheid nieuwe factuur: leeg, ingevuld, met fouten, snelpaneel, bevestiging, creditfactuur', async ({ page }) => {
    await open(page, '/beheer#factuur/nieuw', 'schrijven');
    await axe(page, 'nieuwe factuur leeg');
    await page.getByRole('button', { name: '+ Nieuwe klant' }).click();
    await page.getByRole('button', { name: '+ Vrije regel' }).click();
    await page.getByLabel('Prijs per stuk incl. btw').fill('vijf');
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.locator('.fout').first()).toBeVisible();
    await axe(page, 'nieuwe factuur met fouten');
    await page.getByLabel('Naam').fill('Testklant Axe');
    await page.getByLabel('Prijs per stuk incl. btw').fill('35');
    await page.locator('.regel textarea').fill('Testregel');
    await page.getByRole('button', { name: '+ Kraamcadeaubox' }).click();
    await axe(page, 'snelpaneel open');
    await page.getByRole('button', { name: /^€ 50/ }).click();
    for (const d of await page.locator('details').all()) await d.evaluate((e) => { e.open = true; });
    await axe(page, 'nieuwe factuur ingevuld');
    await open(page, '/beheer#factuur/3', 'schrijven');
    await page.getByRole('button', { name: 'Definitief maken' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await axe(page, 'bevestiging definitief maken');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await open(page, '/beheer#factuur/1', 'schrijven');
    await page.getByRole('button', { name: 'Creditfactuur maken' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Creditfactuur maken' }).click();
    await expect(page.locator('.credit-regel')).toBeVisible();
    await axe(page, 'creditfactuur (concept)');
  });
});

// ---------- Boekingen (brief 2026-11-07-beheer-administratie, S2 criterium 12, O21) ----------
// Lijst (open, afgesloten en leeg boekjaar), invulscherm (leeg, met fouten, btw-code en "Meer" open, wijzigen),
// bevestiging verwijderen, "nog geen boekjaar" en zonder opslag; met rol schrijven en lezen.
async function openBoekingen(page, pad, rol, extra = {}) {
  await page.setExtraHTTPHeaders({ 'x-testrol': rol, 'x-testsessie': uniek(), ...extra });
  await page.goto('about:blank'); // altijd opnieuw laden, ook als alleen het #-deel gelijk blijft
  await page.goto(pad);
  await wachtOpRust(page);
  await expect(page.locator('#paneel-boekingen h2')).toBeVisible();
}
const JAAR = new Date().getFullYear();

for (const rol of ['schrijven', 'lezen']) {
  test.describe(`boekingen, rol ${rol}`, () => {
    test(`toegankelijkheid boekingen: lijst, afgesloten jaar, leeg jaar, nog geen boekjaar, zonder opslag (${rol})`, async ({ page }) => {
      await openBoekingen(page, '/beheer#boekingen', rol);
      await expect(page.locator('#paneel-boekingen h3').first()).toBeVisible();
      await axe(page, `boekingen lijst ${rol}`);
      await page.getByRole('combobox', { name: 'Boekjaar' }).selectOption(String(JAAR - 1));
      await expect(page.locator('.afgesloten-regel')).toBeVisible();
      await axe(page, `boekingen afgesloten jaar ${rol}`);
      await page.getByRole('combobox', { name: 'Boekjaar' }).selectOption(String(JAAR + 1));
      await expect(page.locator('#paneel-boekingen .leeg-lijst')).toBeVisible();
      await axe(page, `boekingen leeg jaar ${rol}`);
      await openBoekingen(page, '/beheer#boekingen', rol, { 'x-testopslag': 'leeg' });
      await expect(page.locator('#paneel-boekingen .leeg-lijst')).toBeVisible();
      await axe(page, `boekingen nog geen boekjaar ${rol}`);
      await openBoekingen(page, '/beheer#boekingen', rol, { 'x-testopslag': 'geen' });
      await expect(page.locator('#paneel-boekingen .melding')).toBeVisible();
      await axe(page, `boekingen zonder opslag ${rol}`);
    });
  });
}

test.describe('boekingen, rol schrijven: invullen', () => {
  test('toegankelijkheid boeking: nieuw, met fouten, btw-code en Meer open, opgeslagen, wijzigen, bevestiging verwijderen', async ({ page }) => {
    await openBoekingen(page, '/beheer#boeking/nieuw', 'schrijven');
    await axe(page, 'nieuwe boeking leeg');
    await page.getByLabel('Bedrag').fill('vijf');
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.locator('#paneel-boekingen .fout').first()).toBeVisible();
    await axe(page, 'nieuwe boeking met fouten');
    await page.locator('#bk-richting .seg label', { hasText: 'Uitgegeven' }).click();
    await page.getByLabel('Bedrag').fill('12,50');
    await page.getByLabel('Omschrijving').fill('Verzonnen axe');
    await page.getByLabel('Rubriek').selectOption('4200');
    await page.getByRole('button', { name: 'Wijzig btw-code' }).click();
    await page.locator('#paneel-boekingen summary').click();
    await axe(page, 'nieuwe boeking met btw-code en Meer open');
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await expect(page.getByRole('button', { name: 'Nog een boeking' })).toBeVisible();
    await axe(page, 'boeking opgeslagen');
    await page.getByRole('button', { name: 'Verwijder boeking' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await axe(page, 'bevestiging verwijderen');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await openBoekingen(page, '/beheer#boekingen', 'schrijven');
    await page.locator('#paneel-boekingen a[href^="#boeking/"]:visible', { hasText: 'Testporto pakket' }).first().click();
    await expect(page.getByRole('heading', { level: 2, name: 'Boeking wijzigen' })).toBeVisible();
    await axe(page, 'boeking wijzigen');
  });
});
