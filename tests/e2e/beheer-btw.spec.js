// Beheer S4: btw per kwartaal in tab Overzicht, in testmodus (scripts/serveer.mjs; brief 2026-11-07-beheer-administratie,
// S4 criteria 2 en 4; Ontwerprichting S3/S4 punt 1 en 6; O5, O13, O21, O39–O41). De klok van de browser staat op 15 mei van het
// lopende jaar, zodat de stand van de kwartalen vastligt: 1e kwartaal voorbij (te betalen), 2e loopt (terug te vragen), 3e en
// 4e nog niet begonnen. Het jaar ervoor is afgesloten: 1e–3e kwartaal € 0,00, 4e te betalen.
// Verwachte bedragen met de hand uitgerekend (zie ook tests/beheer-btw.test.js):
//   1e kwartaal: verkopen 35,00 (bank) + 50,00 (kas) = 85,00 → 1a omzet 85,00 / 1,21 = € 70,25; 1a btw € 14,75;
//                5b 18,95 / 121 × 21 = € 3,29; saldo te betalen € 11,46
//   2e kwartaal: geen verkopen; 5b 24,50 / 121 × 21 = € 4,25 → terug te vragen € 4,25
//   heel jaar:   € 70,25 · € 14,75 · € 7,54 · te betalen € 7,21
//   jaar ervoor, 4e kwartaal: 65,00 → € 53,72 · € 11,28 · 12,00 / 121 × 21 = € 2,08 · te betalen € 9,20
// De axe-toetsen van deze schermen staan in beheer-toegankelijkheid.spec.js.
import { test, expect, wachtOpRust } from './hulp.js';

const uniek = () => `e2e-btw-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const MOBIEL = ['mobiel', 'iphone'];
const J = new Date().getFullYear();
const NUL = '€ 0,00 · niets te betalen of terug te vragen';

async function open(page, pad = '/beheer#overzicht', { rol = 'schrijven', opslag, klok = true } = {}) {
  if (klok) await page.clock.setFixedTime(new Date(J, 4, 15, 10, 0));
  await page.setExtraHTTPHeaders({ 'x-testrol': rol, 'x-testsessie': uniek(), ...(opslag ? { 'x-testopslag': opslag } : {}) });
  await page.goto('about:blank');
  await page.goto(pad);
  await wachtOpRust(page);
  await expect(page.locator('#paneel-overzicht .btw-blok, #paneel-overzicht .overzicht-leeg').first()).toBeVisible();
}
const blok = (page) => page.locator('#paneel-overzicht .btw-blok');
const smal = (page) => page.viewportSize().width <= 760;
const geenHorizontaalScrollen = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const tekst = (loc) => loc.evaluateAll((els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));

test.describe('btw per kwartaal', () => {
  for (const rol of ['schrijven', 'lezen']) {
    test(`plek en hulpregel (${rol}): tussen Controle en Saldi per maand; rol lezen ziet het hele blok (O39–O41)`, async ({ page }) => {
      await open(page, '/beheer#overzicht', { rol });
      const p = page.locator('#paneel-overzicht');
      const koppen = rol === 'schrijven' ? ['Controle', 'Btw per kwartaal', 'Saldi per maand', 'Boekjaren'] : ['Controle', 'Btw per kwartaal', 'Saldi per maand'];
      await expect(p.getByRole('heading', { level: 3 })).toHaveText(koppen);
      await expect(blok(page).locator('.hulp')).toHaveText('Zoals in de Excel (tab OB Aangifte). Facturen tellen hier nog niet mee.');
      await expect(blok(page)).toHaveAttribute('aria-labelledby', 'ov-btw-kop');
      // in de DOM ook echt tussen de twee blokken (niet alleen in beeld)
      const volgorde = await p.locator('.overzicht-inhoud > section').evaluateAll((els) => els.map((e) => e.className));
      expect(volgorde).toEqual(['controle-blok', 'btw-blok', 'saldi-blok']);
      // geen knoppen, links of velden in het btw-blok (ook niet voor schrijven)
      await expect(blok(page).locator('a, button, input, select')).toHaveCount(0);
    });
  }

  test('desktop en tablet: tabel met caption, th scope, rijen 1a omzet · 1a btw · 5b voorbelasting · Saldo en kolommen 1e–4e kwartaal + heel jaar (O39, O40)', async ({ page }, info) => {
    test.skip(MOBIEL.includes(info.project.name), 'tabel alleen vanaf 761 px');
    await open(page);
    const t = blok(page).locator('table.btw-tabel');
    await expect(t).toBeVisible();
    await expect(blok(page).locator('.btw-kaarten')).toBeHidden();
    await expect(t.locator('caption')).toHaveText(`Btw per kwartaal ${J}`);
    expect(await tekst(t.locator('thead th[scope="col"]'))).toEqual(['1e kwartaal', '2e kwartaal (loopt nog)', '3e kwartaal', '4e kwartaal', `Heel ${J}`]);
    expect(await tekst(t.locator('tbody th[scope="row"]'))).toEqual(['1a omzet', '1a btw', '5b voorbelasting', 'Saldo']);
    const rij = (n) => tekst(t.locator(`tbody tr:nth-child(${n}) td`));
    // nog niet begonnen: "–" met voorgelezen "nog niet begonnen", nooit € 0,00 (O40)
    const NB = '–nog niet begonnen';
    expect(await rij(1)).toEqual(['€ 70,25', '€ 0,00', NB, NB, '€ 70,25']);
    expect(await rij(2)).toEqual(['€ 14,75', '€ 0,00', NB, NB, '€ 14,75']);
    expect(await rij(3)).toEqual(['€ 3,29', '€ 4,25', NB, NB, '€ 7,54']);
    expect(await rij(4)).toEqual(['Te betalen € 11,46', 'Terug te vragen € 4,25', NB, NB, 'Te betalen € 7,21']);
    const leeg = t.locator('td.btw-leeg').first();
    await expect(leeg.locator('[aria-hidden="true"]')).toHaveText('–');
    await expect(leeg.locator('.sr-only')).toHaveText('nog niet begonnen');
    // bedragen rechts en in tabular-nums (O13); max. 720 px; geen cel die te smal is
    await expect(t.locator('tbody td').first()).toHaveCSS('text-align', 'right');
    await expect(t.locator('tbody td').first()).toHaveCSS('font-variant-numeric', 'tabular-nums');
    expect((await t.boundingBox()).width).toBeLessThanOrEqual(720);
    expect(await t.locator('th, td').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent))).toEqual([]);
    // "Terug te vragen" breekt niet midden in de woorden
    const hoogte = (n) => t.locator(`tbody tr:nth-child(4) td:nth-child(${n}) .btw-soort`).evaluate((e) => e.getBoundingClientRect().height);
    expect(await hoogte(3), '"Terug te vragen" op één regel, net als "Te betalen"').toBeLessThanOrEqual((await hoogte(2)) + 1);
    expect(await geenHorizontaalScrollen(page)).toBe(true);
  });

  test('tabel ook zonder overloop met grote bedragen (testopslag afwijkend, € 12.345,67 in juni) op 761 en 1024 px', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'één keer, op vaste breedtes');
    for (const breedte of [761, 1024]) {
      await page.setViewportSize({ width: breedte, height: 900 });
      await open(page, '/beheer#overzicht', { opslag: 'afwijkend' });
      const t = blok(page).locator('table.btw-tabel');
      await expect(t).toBeVisible();
      // 2e kwartaal: 12.345,67 / 1,21 = € 10.203,03; btw 2.592,59 / 1,21 = € 2.142,64; 5b € 4,25; saldo exact
      // (25925907 − 51450) / 121 = 213838,48… cent → te betalen € 2.138,38 (niet 2.142,64 − 4,25 = 2.138,39: afronden pas bij weergave)
      expect(await tekst(t.locator('tbody tr:nth-child(1) td:nth-child(3)'))).toEqual(['€ 10.203,03']);
      expect(await tekst(t.locator('tbody tr:nth-child(4) td:nth-child(3)'))).toEqual(['Te betalen € 2.138,38']);
      expect(await t.locator('th, td').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent))).toEqual([]);
      expect(await geenHorizontaalScrollen(page)).toBe(true);
    }
  });

  for (const breedte of [360, 390]) {
    test(`telefoon ${breedte} px: per kwartaal een kaart met h4 en dl in dezelfde volgorde, de laatste regel Te betalen / Terug te vragen (600) (O39, O40)`, async ({ page }, info) => {
      test.skip(!MOBIEL.includes(info.project.name), 'kaarten alleen tot 760 px');
      await page.setViewportSize({ width: breedte, height: 844 });
      await open(page, '/beheer#overzicht', { rol: 'lezen' });
      await expect(blok(page).locator('table')).toBeHidden();
      const kaarten = blok(page).locator('.btw-kaarten > li');
      await expect(kaarten.locator('h4')).toHaveText([
        '1e kwartaal (januari–maart)', '2e kwartaal (april–juni) (loopt nog)', '3e kwartaal (juli–september)', '4e kwartaal (oktober–december)', `Heel ${J}`,
      ]);
      const regels = (n) => kaarten.nth(n).locator('dl > div').evaluateAll((els) => els.map((d) => [d.querySelector('dt').textContent, d.querySelector('dd').textContent]));
      expect(await regels(0)).toEqual([['1a omzet', '€ 70,25'], ['1a btw', '€ 14,75'], ['5b voorbelasting', '€ 3,29'], ['Te betalen', '€ 11,46']]);
      expect(await regels(1)).toEqual([['1a omzet', '€ 0,00'], ['1a btw', '€ 0,00'], ['5b voorbelasting', '€ 4,25'], ['Terug te vragen', '€ 4,25']]);
      expect(await regels(4)).toEqual([['1a omzet', '€ 70,25'], ['1a btw', '€ 14,75'], ['5b voorbelasting', '€ 7,54'], ['Te betalen', '€ 7,21']]);
      // de laatste regel is 600
      await expect(kaarten.nth(0).locator('dl > div').last()).toHaveCSS('font-weight', '600');
      // nog niet begonnen: alleen de zin, geen bedragen (nooit € 0,00, O40)
      for (const n of [2, 3]) {
        await expect(kaarten.nth(n).locator('p')).toHaveText('Dit kwartaal is nog niet begonnen.');
        await expect(kaarten.nth(n).locator('dl')).toHaveCount(0);
        await expect(kaarten.nth(n)).not.toContainText('€');
      }
      // bedragen rechts in tabular-nums (O13)
      await expect(kaarten.nth(0).locator('dd').first()).toHaveCSS('text-align', 'right');
      await expect(kaarten.nth(0).locator('dd').first()).toHaveCSS('font-variant-numeric', 'tabular-nums');
      expect(await geenHorizontaalScrollen(page)).toBe(true);
    });
  }

  test('afgesloten jaar: O16-regel erboven; kwartaal met saldo € 0,00 toont "niets te betalen of terug te vragen" (besluit hoofdsessie)', async ({ page }) => {
    await open(page, `/beheer#overzicht/${J - 1}`, { rol: 'lezen' });
    const p = page.locator('#paneel-overzicht');
    await expect(p.locator('.afgesloten-regel')).toHaveText(`Boekjaar ${J - 1} is afgesloten. Je kunt het bekijken en exporteren.`);
    if (smal(page)) {
      const kaarten = blok(page).locator('.btw-kaarten > li');
      await expect(kaarten.locator('h4')).toHaveText(['1e kwartaal (januari–maart)', '2e kwartaal (april–juni)', '3e kwartaal (juli–september)', '4e kwartaal (oktober–december)', `Heel ${J - 1}`]);
      for (const n of [0, 1, 2]) await expect(kaarten.nth(n).locator('dl > div').last()).toHaveText(`Saldo${NUL}`);
      await expect(kaarten.nth(3).locator('dl > div').last()).toHaveText('Te betalen€ 9,20');
    } else {
      const t = blok(page).locator('table.btw-tabel');
      expect(await tekst(t.locator('thead th[scope="col"]'))).toEqual(['1e kwartaal', '2e kwartaal', '3e kwartaal', '4e kwartaal', `Heel ${J - 1}`]);
      expect(await tekst(t.locator('tbody tr:nth-child(1) td'))).toEqual(['€ 0,00', '€ 0,00', '€ 0,00', '€ 53,72', '€ 53,72']);
      expect(await tekst(t.locator('tbody tr:nth-child(3) td'))).toEqual(['€ 0,00', '€ 0,00', '€ 0,00', '€ 2,08', '€ 2,08']);
      expect(await tekst(t.locator('tbody tr:nth-child(4) td'))).toEqual([NUL, NUL, NUL, 'Te betalen € 9,20', 'Te betalen € 9,20']);
      await expect(t.locator('td.btw-leeg')).toHaveCount(0);
    }
    await expect(blok(page)).not.toContainText('loopt nog');
    expect(await geenHorizontaalScrollen(page)).toBe(true);
  });

  test('ander jaar kiezen tekent het btw-blok opnieuw zonder herladen; het <select> blijft (O23)', async ({ page }) => {
    await open(page);
    const keuze = page.locator('#paneel-overzicht select');
    await keuze.evaluate((e) => { e.dataset.zelfde = 'ja'; });
    await keuze.selectOption(String(J - 1));
    await expect(page.locator('#paneel-overzicht .afgesloten-regel')).toBeVisible();
    await expect(blok(page)).not.toContainText('loopt nog');
    await expect(keuze).toHaveAttribute('data-zelfde', 'ja');
    await expect(page.locator('#paneel-overzicht .btw-blok')).toHaveCount(1);
    await keuze.selectOption(String(J));
    await expect(blok(page)).toContainText('(loopt nog)');
  });

  test('jaar zonder boekingen: geen btw-blok, alleen de zin en het beginsaldo (punt 3)', async ({ page }) => {
    await open(page, `/beheer#overzicht/${J + 1}`);
    await expect(page.locator('#paneel-overzicht .overzicht-leeg')).toBeVisible();
    await expect(blok(page)).toHaveCount(0);
  });

  test('zonder vaste klok (echte datum): "(loopt nog)" staat bij het kwartaal van vandaag (en bij een later kwartaal met boekingen)', async ({ page }) => {
    await open(page, '/beheer#overzicht', { klok: false });
    const lopend = await blok(page).evaluate((b) => {
      const zicht = [...b.querySelectorAll('table th, .btw-kaarten h4')].filter((e) => e.offsetParent !== null);
      return zicht.filter((e) => /loopt nog/.test(e.textContent)).length;
    });
    // de testopslag heeft boekingen t/m juni: zichtbaar t/m max(deze maand, 6); lopend = begonnen en nog niet voorbij
    const maand = new Date().getMonth() + 1;
    const verwacht = [1, 2, 3, 4].filter((k) => 3 * k - 2 <= Math.max(maand, 6) && 3 * k >= maand).length;
    expect(lopend).toBe(verwacht);
  });
});
