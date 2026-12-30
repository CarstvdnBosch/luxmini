// Beheer S1: toegankelijkheid (axe, WCAG 2.1 AA) van het eerste scherm en elke tab,
// op elk scherm en met rol schrijven en lezen (brief 2026-11-07-beheer-administratie, criterium 10, O21).
// Facturen (brief 2026-12-28-beheer-factuur, criterium 28 en O19): lijst (ook met filter), nieuwe factuur (leeg, ingevuld,
// met fouten, snelpaneel open), bevestiging "Definitief maken", definitieve factuur met de betaling uitgeklapt,
// creditfactuur, instellingen en printweergave.
// Boekingen (brief 2026-11-07-beheer-administratie, S2): lijst, invulscherm, foutmeldingen, bevestiging en lege staat, onderaan.
// Btw per kwartaal (S4): het btw-blok in een lopend en een afgesloten jaar (klok op 15 mei).
// Saldi en controle (S3): overzicht met "Alles klopt", met de melding (testopslag afwijkend) en leeg jaar; boekingen met saldi
// en na de maandlink, onderaan.
// Importeren (S5): upload leeg en met fout, bezig, voorvertoning "Alles klopt" en met afwijkingen, vervangen met dialoog,
// afgesloten jaar, afwijkende indeling, Overzicht na importeren, en Overzicht leeg met de importlink; onderaan.
// Exporteren (S6): heel jaar, kwartaal (loopt nog), afgesloten jaar, leeg jaar, bezig, fout, na de download en zonder boekjaar
// (klok op 15 mei), met rol schrijven en lezen; onderaan.
// Klanten (K1) en contacten importeren uit Wix (K2, brief 2026-12-30-beheer-klanten): onderaan.
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { test, expect, wachtOpRust } from './hulp.js';
import { bouwXlsx, fixtureModel, FIXTURE, metJaar, metAfwijkingen, metAndereIndeling, bestand } from './import-hulp.js';

const REGELS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const samenvatting = (v) => v.map((o) => `${o.id}: ${o.help}\n` + o.nodes.slice(0, 5).map((n) => `    ${n.target.join(' ')}`).join('\n')).join('\n');

for (const rol of ['schrijven', 'lezen']) {
  test.describe(`beheer, rol ${rol}`, () => {
    test.use({ extraHTTPHeaders: { 'x-testrol': rol } });
    for (const tab of ['Facturen', 'Klanten', 'Boekingen', 'Overzicht', 'Export']) {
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

// ---------- Overzicht en nieuw boekjaar (brief 2026-11-07-beheer-administratie, S7 criterium 6, O21) ----------
// Overzicht (open en afgesloten jaar, leeg, zonder opslag), Nieuw boekjaar (eerste en volgend jaar, met fouten),
// de bevestigingen afsluiten en heropenen, Boekingen direct na een nieuw jaar; met rol schrijven en lezen.
const maakIban = (land, bban) => {
  const t = `${bban}${land}00`.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rest = 0;
  for (const c of t) rest = (rest * 10 + Number(c)) % 97;
  return `${land}${String(98 - rest).padStart(2, '0')}${bban}`;
};
async function openOverzicht(page, pad, rol, extra = {}) {
  await page.setExtraHTTPHeaders({ 'x-testrol': rol, 'x-testsessie': uniek(), ...extra });
  await page.goto('about:blank');
  await page.goto(pad);
  await wachtOpRust(page);
  await expect(page.locator('#paneel-overzicht h2')).toBeVisible();
}

for (const rol of ['schrijven', 'lezen']) {
  test.describe(`overzicht, rol ${rol}`, () => {
    test(`toegankelijkheid overzicht: open jaar, afgesloten jaar, nog geen boekjaar, zonder opslag (${rol})`, async ({ page }) => {
      await openOverzicht(page, '/beheer#overzicht', rol);
      await expect(page.locator('#paneel-overzicht select')).toBeVisible();
      await axe(page, `overzicht open jaar ${rol}`);
      await page.locator('#paneel-overzicht select').selectOption(String(JAAR - 1));
      await expect(page.locator('#paneel-overzicht .afgesloten-regel')).toBeVisible();
      await axe(page, `overzicht afgesloten jaar ${rol}`);
      await openOverzicht(page, '/beheer#overzicht', rol, { 'x-testopslag': 'leeg' });
      await expect(page.locator('#paneel-overzicht .leeg-lijst')).toBeVisible();
      await axe(page, `overzicht nog geen boekjaar ${rol}`);
      await openOverzicht(page, '/beheer#overzicht', rol, { 'x-testopslag': 'geen' });
      await expect(page.locator('#paneel-overzicht .melding')).toBeVisible();
      await axe(page, `overzicht zonder opslag ${rol}`);
    });
  });
}

test.describe('overzicht, rol schrijven: nieuw boekjaar, afsluiten en heropenen', () => {
  test('toegankelijkheid: nieuw boekjaar (volgend, eerste, met fouten), bevestigingen, Boekingen na een nieuw jaar en leeg met de link', async ({ page }) => {
    await openOverzicht(page, '/beheer#overzicht', 'schrijven');
    await page.getByRole('button', { name: `Sluit ${JAAR} af` }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await axe(page, 'bevestiging afsluiten');
    await page.getByRole('dialog').getByRole('button', { name: 'Afsluiten' }).click();
    await expect(page.locator('#overzicht-status')).toHaveText(`Boekjaar ${JAAR} is afgesloten.`);
    await axe(page, 'overzicht na afsluiten');
    await page.getByRole('button', { name: `Heropen ${JAAR}` }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await axe(page, 'bevestiging heropenen');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await openOverzicht(page, '/beheer#boekjaar/nieuw', 'schrijven');
    await axe(page, 'nieuw boekjaar, volgend jaar');
    await page.getByLabel(/^Beginsaldo bank/).fill('veel');
    await page.getByRole('button', { name: /^Begin boekjaar/ }).click();
    await expect(page.locator('#paneel-overzicht .fout').first()).toBeVisible();
    await axe(page, 'nieuw boekjaar met fouten');
    await page.getByLabel(/^Beginsaldo bank/).fill('1,00');
    await expect(page.locator('#paneel-overzicht #bj-beginsaldo-afwijking')).toBeVisible(); // S3b: bank en kas hebben elk een afwijkingsregel
    await axe(page, 'nieuw boekjaar met afwijking');

    await openOverzicht(page, '/beheer#boekjaar/nieuw', 'schrijven', { 'x-testopslag': 'leeg' });
    await axe(page, 'nieuw boekjaar, eerste jaar');
    await page.getByLabel('Jaar', { exact: true }).fill('20');
    await page.getByRole('button', { name: 'Begin boekjaar', exact: true }).click();
    await expect(page.locator('#paneel-overzicht .fout').first()).toBeVisible();
    await axe(page, 'eerste jaar met fouten');
    // Boekingen direct na een nieuw jaar (eerste jaar, met een hier uitgerekend IBAN: er staat er geen letterlijk in de repo)
    await page.getByLabel('Jaar', { exact: true }).fill(String(JAAR));
    await page.getByLabel(/^Beginsaldo bank/).fill('0');
    await page.getByLabel('Rekeningnummer (IBAN)').fill(maakIban('NL', 'TEST' + '0000000042'));
    await page.getByRole('button', { name: `Begin boekjaar ${JAAR}` }).click();
    await expect(page.locator('#boeking-status')).toHaveText(`Boekjaar ${JAAR} is begonnen.`);
    await axe(page, 'boekingen direct na een nieuw jaar');
    await openBoekingen(page, '/beheer#boekingen', 'schrijven', { 'x-testopslag': 'leeg' });
    await expect(page.getByRole('link', { name: 'Begin een boekjaar onder Overzicht' })).toBeVisible();
    await axe(page, 'boekingen leeg met de link');
  });
});

// ---------- Btw per kwartaal (S4, #47; O21, O39–O41) ----------
// De klok van de browser staat op 15 mei van het lopende jaar: 1e kwartaal te betalen, 2e terug te vragen en lopend, 3e en 4e nog
// niet begonnen; het jaar ervoor (afgesloten) met € 0,00 en te betalen.
for (const rol of ['schrijven', 'lezen']) {
  test.describe(`btw per kwartaal, rol ${rol}`, () => {
    test(`toegankelijkheid: btw-blok lopend jaar en afgesloten jaar (${rol})`, async ({ page }) => {
      await page.clock.setFixedTime(new Date(JAAR, 4, 15, 10, 0));
      await openOverzicht(page, '/beheer#overzicht', rol);
      await expect(page.locator('#paneel-overzicht .btw-blok')).toBeVisible();
      await axe(page, `overzicht btw lopend jaar ${rol}`);
      await page.locator('#paneel-overzicht select').selectOption(String(JAAR - 1));
      await expect(page.locator('#paneel-overzicht .afgesloten-regel')).toBeVisible();
      await expect(page.locator('#paneel-overzicht .btw-blok')).toBeVisible();
      await axe(page, `overzicht btw afgesloten jaar ${rol}`);
    });
  });
}

// ---------- Saldi en controle (S3, #46; O21, O33–O38) ----------
for (const rol of ['schrijven', 'lezen']) {
  test.describe(`saldi en controle, rol ${rol}`, () => {
    test(`toegankelijkheid: overzicht alles klopt, met melding en leeg jaar; boekingen met saldi en na de maandlink (${rol})`, async ({ page }) => {
      await openOverzicht(page, '/beheer#overzicht', rol);
      await expect(page.locator('#paneel-overzicht .controle-klopt')).toBeVisible();
      await axe(page, `overzicht alles klopt ${rol}`);
      await page.locator('#paneel-overzicht select').selectOption(String(JAAR + 1));
      await expect(page.locator('#paneel-overzicht .overzicht-leeg')).toBeVisible();
      await axe(page, `overzicht leeg jaar ${rol}`);
      await openOverzicht(page, '/beheer#overzicht', rol, { 'x-testopslag': 'afwijkend' });
      await expect(page.locator('#paneel-overzicht .controle-fout')).toBeVisible();
      await axe(page, `overzicht met melding ${rol}`);
      await page.getByRole('link', { name: `Naar maart ${JAAR}` }).click();
      await expect(page.locator(`#bk-maand-${JAAR}-03`)).toBeFocused();
      await axe(page, `boekingen na de maandlink ${rol}`);
      await openBoekingen(page, '/beheer#boekingen', rol);
      await expect(page.locator('#paneel-boekingen .saldo-regel').first()).toBeVisible();
      await axe(page, `boekingen met saldi en lege maanden ${rol}`);
    });
  });
}

// ---------- Importeren (S5, #48; criterium 9, O21, O22, O42–O48) ----------
test.describe('importeren, rol schrijven', () => {
  test('toegankelijkheid: upload leeg, met fout en bezig; voorvertoning alles klopt, met afwijkingen, vervangen, afgesloten; andere indeling; resultaat', async ({ page }) => {
    const kies = async (buffer) => {
      await page.locator('#imp-bestand').setInputFiles(bestand(buffer));
      await page.getByRole('button', { name: 'Bekijk de voorvertoning' }).click();
    };
    await openOverzicht(page, '/beheer#overzicht', 'schrijven', { 'x-testopslag': 'leeg' });
    await expect(page.getByRole('link', { name: 'Of importeer een boekjaar uit je Excel' })).toBeVisible();
    await axe(page, 'overzicht leeg met de importlink');

    await openOverzicht(page, '/beheer#import', 'schrijven');
    await expect(page.getByRole('heading', { name: 'Boekjaar importeren' })).toBeVisible();
    await axe(page, 'upload leeg');
    await page.getByRole('button', { name: 'Bekijk de voorvertoning' }).click();
    await expect(page.locator('#paneel-overzicht .fout')).toBeVisible();
    await axe(page, 'upload met fout');
    let vrij;
    const wacht = new Promise((r) => { vrij = r; });
    await page.route('**/api/beheer/boekjaren/2024', async (r) => { await wacht; await r.continue(); });
    await kies(FIXTURE);
    await expect(page.getByRole('button', { name: 'Bezig met lezen…' })).toBeDisabled();
    await axe(page, 'upload bezig');
    vrij();
    await expect(page.locator('#paneel-overzicht .controle-klopt')).toBeVisible();
    await axe(page, 'voorvertoning alles klopt');
    await page.getByRole('button', { name: 'Importeer 23 boekingen in 2024' }).click();
    await expect(page.locator('#overzicht-status')).toHaveText('Boekjaar 2024 is geïmporteerd: 23 boekingen. Pas in Boekingen de datum aan van 1 boeking: september.');
    await axe(page, 'overzicht na importeren');

    await openOverzicht(page, '/beheer#import', 'schrijven');
    await kies(bouwXlsx(metJaar(metAfwijkingen(), JAAR)));
    await expect(page.locator('#paneel-overzicht .import-uitslag .controle-fout')).toBeVisible();
    await axe(page, 'voorvertoning met afwijkingen en rijmeldingen');
    await page.getByRole('button', { name: `Vervang alle boekingen van ${JAAR}` }).click();
    await expect(page.locator('#paneel-overzicht .import-akkoord .fout')).toBeVisible();
    await axe(page, 'voorvertoning zonder vinkje');
    await page.getByLabel('Ik heb gezien wat er afwijkt en wil toch importeren').check();
    await page.getByRole('button', { name: `Vervang alle boekingen van ${JAAR}` }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await axe(page, 'vervangen met dialoog');
    await page.keyboard.press('Escape');

    await openOverzicht(page, '/beheer#import', 'schrijven');
    await kies(bouwXlsx(metJaar(fixtureModel(), JAAR - 1)));
    await expect(page.getByRole('heading', { name: `Voorvertoning boekjaar ${JAAR - 1}` })).toBeVisible();
    await axe(page, 'voorvertoning afgesloten jaar');

    await openOverzicht(page, '/beheer#import', 'schrijven');
    await kies(bouwXlsx(metAndereIndeling()));
    await expect(page.getByRole('heading', { name: 'Dit bestand heeft een andere indeling' })).toBeVisible();
    await axe(page, 'afwijkende indeling');
  });
});

// ---------- Exporteren (S6, #49; O21, O50–O52) ----------
for (const rol of ['schrijven', 'lezen']) {
  test(`toegankelijkheid exporteren: heel jaar, kwartaal, afgesloten, leeg jaar, bezig, fout, na download, geen boekjaar (${rol})`, async ({ page }) => {
    const J = new Date().getFullYear();
    await page.clock.setFixedTime(new Date(J, 4, 15, 10, 0));
    const open = async (pad, extra = {}) => {
      await page.setExtraHTTPHeaders({ 'x-testrol': rol, 'x-testsessie': uniek(), ...extra });
      await page.goto('about:blank');
      await page.goto(pad);
      await wachtOpRust(page);
      await expect(page.locator('#paneel-exporteren h2')).toBeVisible();
    };
    const p = page.locator('#paneel-exporteren');
    await open('/beheer#exporteren');
    await expect(p.locator('#ex-download')).toBeVisible();
    await axe(page, `exporteren heel jaar ${rol}`);
    await p.getByText('2e kwartaal (april–juni) (loopt nog)').click();
    await axe(page, `exporteren kwartaal loopt nog ${rol}`);
    const [dl] = await Promise.all([page.waitForEvent('download'), p.locator('#ex-download').click()]);
    expect(dl.suggestedFilename()).toBe(`administratie_LUX-Mini_${J}_Q2.xlsx`);
    await expect(page.locator('#export-status')).not.toHaveText('');
    await axe(page, `exporteren na de download ${rol}`);
    await p.getByLabel('Boekjaar').selectOption(String(J - 1));
    await expect(p.locator('.afgesloten-regel')).toBeVisible();
    await axe(page, `exporteren afgesloten jaar ${rol}`);
    await p.getByLabel('Boekjaar').selectOption(String(J + 1));
    await expect(p.locator('.export-leeg')).toBeVisible();
    await axe(page, `exporteren leeg jaar ${rol}`);

    // bezig en fout: het ophalen bij de download blijft hangen en mislukt daarna
    let los;
    const laat = new Promise((r) => { los = r; });
    await page.route('**/api/beheer/export?*', async (route) => { await laat; await route.abort(); });
    await p.locator('#ex-download').click();
    await expect(p.locator('#ex-download')).toHaveText('Bezig met maken…');
    await axe(page, `exporteren bezig ${rol}`);
    los();
    await expect(p.locator('.export-fout')).toBeVisible();
    await axe(page, `exporteren fout ${rol}`);
    await page.unroute('**/api/beheer/export?*');

    await open('/beheer#exporteren', { 'x-testopslag': 'leeg' });
    await expect(p.locator('.leeg-lijst')).toBeVisible();
    await axe(page, `exporteren zonder boekjaar ${rol}`);
  });
}

// ---------- Klanten (brief 2026-12-30-beheer-klanten, K1 criterium 10, K-O17) ----------
// Lijst (vol, leeg, zoeken zonder treffers, zonder opslag), klantscherm (geen factuur, concept, definitief, verzendadres),
// nieuw en gewijzigd formulier (ook met fouten en de 409), de bevestiging; op elk scherm, voor schrijven en lezen.
async function openKlanten(page, pad, rol, extra = {}) {
  const sessie = uniek();
  await page.setExtraHTTPHeaders({ 'x-testrol': rol, 'x-testsessie': sessie, ...extra });
  await page.goto('about:blank');
  await page.goto(pad);
  await wachtOpRust(page);
  await expect(page.locator('[role=tabpanel]:not([hidden]) h2').first()).toBeVisible();
  return sessie;
}
for (const rol of ['schrijven', 'lezen']) {
  test.describe(`klanten, rol ${rol}`, () => {
    test(`toegankelijkheid klanten: lijst (vol, leeg, geen treffers, zonder opslag) en klantschermen (${rol})`, async ({ page }) => {
      await openKlanten(page, '/beheer#klanten', rol);
      await axe(page, `klantenlijst ${rol}`);
      await page.getByRole('searchbox', { name: 'Zoek een klant' }).fill('Niemandsland');
      await expect(page.locator('.lijst-uitkomst')).toContainText('Geen klanten gevonden');
      await axe(page, `klanten zoeken zonder treffers ${rol}`);
      await openKlanten(page, '/beheer#klanten', rol, { 'x-testopslag': 'leeg' });
      await axe(page, `klantenlijst leeg ${rol}`);
      await openKlanten(page, '/beheer#klanten', rol, { 'x-testopslag': 'geen' });
      await axe(page, `klanten zonder opslag ${rol}`);
      await openKlanten(page, '/beheer#facturen', rol);
      await axe(page, `factuurlijst met vijf tabs ${rol}`);
      for (const id of [1, 4, 2, 7, 8]) {
        await openKlanten(page, `/beheer#klant/${id}`, rol);
        await axe(page, `klant ${id} ${rol}`);
      }
    });
  });
}
test.describe('klanten, rol schrijven: invullen', () => {
  test('toegankelijkheid klant: nieuw, met fouten, gewijzigd, 409 en bevestiging verwijderen', async ({ page }) => {
    await openKlanten(page, '/beheer#klant/nieuw', 'schrijven');
    await axe(page, 'nieuwe klant');
    await page.getByLabel('E-mail (optioneel)').fill('fout@@voorbeeld.test');
    await page.getByRole('button', { name: 'Klant opslaan' }).click();
    await expect(page.locator('.fout').first()).toBeVisible();
    await axe(page, 'nieuwe klant met fouten');
    await page.getByLabel('Naam').fill('Proefklant Axe');
    await page.getByLabel('E-mail (optioneel)').fill('axe@voorbeeld.test');
    await page.getByLabel('Verzendadres is anders').check();
    await axe(page, 'nieuwe klant met verzendadres');
    await page.getByRole('button', { name: 'Klant opslaan' }).click();
    await expect(page.locator('#klant-status')).toHaveText('Klant opgeslagen.');
    await axe(page, 'klant opgeslagen');
    const sessie = await openKlanten(page, '/beheer#klant/1', 'schrijven');
    await page.request.put('/api/beheer/klanten/1', { headers: { Origin: new URL(page.url()).origin, 'x-testrol': 'schrijven', 'x-testsessie': sessie }, data: { naam: 'Testklant Jansen', versie: 1 } });
    await page.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Nieuwste gegevens laden' })).toBeVisible();
    await axe(page, 'klant gewijzigd 409');
    await page.getByRole('button', { name: 'Nieuwste gegevens laden' }).click();
    await page.getByRole('button', { name: 'Klant verwijderen' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await axe(page, 'bevestiging klant verwijderen');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

// ---------- Contacten importeren uit Wix (brief 2026-12-30-beheer-klanten, K2 criterium 11, K-O17) ----------
// Kiezen (ook met een bestandsfout), voorvertoning, "geen Wix-bestand", de fout per contact (422) en het resultaat; rol schrijven
// (lezen krijgt dit scherm niet). De VERZONNEN fixture: tests/fixtures/wix-contacten-voorbeeld.csv.
test.describe('klanten importeren uit Wix, rol schrijven', () => {
  test('toegankelijkheid import: kiezen, fout, voorvertoning, geen Wix-bestand, fout per contact en resultaat', async ({ page }) => {
    const tekst = readFileSync(new URL('../fixtures/wix-contacten-voorbeeld.csv', import.meta.url), 'utf8');
    const csv = (t, name = 'contacten.csv') => ({ name, mimeType: 'text/csv', buffer: Buffer.from(t, 'utf8') });
    const kies = async (b) => {
      await page.getByLabel('Wix-export (.csv)').setInputFiles(b);
      await page.getByRole('button', { name: 'Bekijk de voorvertoning' }).click();
    };
    await openKlanten(page, '/beheer#klanten/import', 'schrijven');
    await axe(page, 'import kiezen');
    await page.getByRole('button', { name: 'Bekijk de voorvertoning' }).click();
    await expect(page.locator('.fout')).toBeVisible();
    await axe(page, 'import kiezen met fout');
    await kies(csv('Naam,Email\nProef,proef@voorbeeld.test\n', 'ander.csv'));
    await expect(page.getByRole('heading', { level: 2, name: 'Dit lijkt geen contactenexport van Wix' })).toBeVisible();
    await axe(page, 'import geen Wix-bestand');
    await page.getByRole('button', { name: 'Kies een ander bestand' }).click();
    await kies(csv(tekst.replace('komma@voorbeeld.test', 'kapot adres@voorbeeld.test')));
    await expect(page.getByRole('heading', { level: 2, name: /^Voorvertoning/ })).toBeVisible();
    await axe(page, 'import voorvertoning');
    await page.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await expect(page.locator('.klant-import-fout')).toHaveCount(1);
    await axe(page, 'import fout per contact');
    await page.locator('#ki-2').uncheck();
    await page.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await expect(page.locator('#klant-status')).toHaveText('5 klanten toegevoegd.');
    await axe(page, 'klantenlijst na import');
  });
});

// ---------- Bank en kas apart, rubriek aan de goede kant (S3b, brief 2026-12-30-beheer-bank-kas; criterium 18, O21, O22, O58–O72) ----------
// Op elk project (1440, 768, 390 × 844) en op de telefoon ook 390 × 664; beide rollen waar het scherm voor beide bestaat.
for (const rol of ['schrijven', 'lezen']) {
  test.describe(`bank en kas, rol ${rol}`, () => {
    test(`toegankelijkheid: overzicht met bank en kas, zonder kas, met de regels voor bank, kas en andere kant; boekingen met saldi per rekening en het label; export met de kasregel (${rol})`, async ({ page }, info) => {
      const maten = info.project.name === 'mobiel' ? [{ width: 390, height: 844 }, { width: 390, height: 664 }] : [null];
      for (const maat of maten) {
        if (maat) await page.setViewportSize(maat);
        const w = maat ? ` ${maat.width}×${maat.height}` : '';
        await openOverzicht(page, '/beheer#overzicht', rol);
        await expect(page.locator('#paneel-overzicht .rekening-saldi[data-rekening="kas"] h4')).toBeVisible();
        await axe(page, `overzicht bank en kas ${rol}${w}`);
        await openOverzicht(page, `/beheer#overzicht/${JAAR - 1}`, rol);
        await expect(page.locator('#paneel-overzicht .saldo-geen-kas')).toBeVisible();
        await axe(page, `overzicht zonder kas ${rol}${w}`);
        await openOverzicht(page, '/beheer#overzicht', rol, { 'x-testopslag': 'afwijkend' });
        await expect(page.locator('#paneel-overzicht .controle-punten li')).toHaveCount(4);
        await axe(page, `overzicht met regels bank, kas en andere kant ${rol}${w}`);
        await page.getByRole('link', { name: `Naar juni ${JAAR}` }).click();
        await expect(page.locator(`#bk-maand-${JAAR}-06`)).toBeFocused();
        await expect(page.locator('#paneel-boekingen .label-fout:visible').first()).toBeVisible();
        await axe(page, `boekingen met het label andere kant ${rol}${w}`);
        await openBoekingen(page, `/beheer#boekingen/${JAAR - 1}`, rol);
        await expect(page.locator('#paneel-boekingen .saldo-regel').first()).toBeVisible();
        await axe(page, `boekingen zonder kas ${rol}${w}`);
        await page.clock.setFixedTime(new Date(JAAR, 4, 15, 10, 0));
        await page.setExtraHTTPHeaders({ 'x-testrol': rol, 'x-testsessie': uniek() });
        await page.goto('about:blank');
        await page.goto('/beheer#exporteren');
        await wachtOpRust(page);
        await expect(page.locator('#paneel-exporteren .export-kas')).toBeVisible();
        await axe(page, `export met de kasregel ${rol}${w}`);
      }
    });
  });
}

test.describe('bank en kas, rol schrijven: invullen', () => {
  test('toegankelijkheid: nieuwe boeking vóór de kant, kant gewisseld, boeking aan de andere kant (met fout), nieuw boekjaar met twee beginsaldi (ook fout en eerste jaar), import met kaszin', async ({ page }, info) => {
    const maten = info.project.name === 'mobiel' ? [{ width: 390, height: 844 }, { width: 390, height: 664 }] : [null];
    for (const maat of maten) {
      if (maat) await page.setViewportSize(maat);
      const w = maat ? ` ${maat.width}×${maat.height}` : '';
      await openBoekingen(page, '/beheer#boeking/nieuw', 'schrijven');
      await expect(page.getByLabel('Rubriek')).toBeDisabled();
      await axe(page, `nieuwe boeking vóór de kant${w}`);
      await page.locator('#bk-richting .seg label', { hasText: 'Ontvangen' }).click();
      await page.getByLabel('Rubriek').selectOption('1300');
      await page.locator('#bk-richting .seg label', { hasText: 'Uitgegeven' }).click();
      await expect(page.locator('#bk-rubriek-weg')).not.toHaveText('');
      await axe(page, `kant gewisseld${w}`);
      await openBoekingen(page, `/beheer#boekingen/${JAAR}`, 'schrijven', { 'x-testopslag': 'afwijkend' });
      await page.locator(`#bk-maand-${JAAR}-06`).locator('..').getByRole('link', { name: /Testretour stof/ }).first().click();
      await expect(page.locator('.andere-kant-melding')).toBeVisible();
      await axe(page, `boeking aan de andere kant${w}`);
      await page.getByRole('button', { name: 'Opslaan' }).click();
      await expect(page.locator('#bk-rubriek + .fout')).toBeVisible();
      await axe(page, `boeking aan de andere kant met fout${w}`);
      await openOverzicht(page, '/beheer#boekjaar/nieuw', 'schrijven');
      await expect(page.getByLabel(/Beginsaldo kas op 1 januari/)).toBeVisible();
      await axe(page, `nieuw boekjaar met twee beginsaldi${w}`);
      await page.getByLabel(/Beginsaldo kas op 1 januari/).fill('veel');
      await page.getByRole('button', { name: /Begin boekjaar/ }).click();
      await expect(page.locator('#bj-beginsaldo-kas + .fout')).toBeVisible();
      await axe(page, `nieuw boekjaar met fout${w}`);
      await openOverzicht(page, '/beheer#boekjaar/nieuw', 'schrijven', { 'x-testopslag': 'leeg' });
      await expect(page.getByLabel('Beginsaldo kas op 1 januari')).toHaveValue('€ 0,00');
      await axe(page, `eerste boekjaar${w}`);
      for (const [model, wat] of [[FIXTURE, 'nieuw jaar'], [bouwXlsx(metJaar(fixtureModel(), JAAR)), 'vervangen']]) {
        await openOverzicht(page, '/beheer#import', 'schrijven');
        await page.locator('#imp-bestand').setInputFiles(bestand(model));
        await page.getByRole('button', { name: 'Bekijk de voorvertoning' }).click();
        await expect(page.locator('#paneel-overzicht .import-kas')).toBeVisible();
        await axe(page, `import met kaszin ${wat}${w}`);
      }
    }
  });
});
