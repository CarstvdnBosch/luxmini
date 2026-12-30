// Beheer S7: nieuw boekjaar beginnen, afsluiten en heropenen in testmodus (scripts/serveer.mjs; brief 2026-11-07-beheer-administratie,
// S7 criteria 1–4 en 6; Ontwerprichting S7 punt 1–5; O15–O17, O22, O23, O28–O32). Elke test die iets maakt, krijgt een eigen opslag
// (x-testsessie). De testopslag heeft het jaar ervoor (afgesloten), het lopende jaar (open, verzonnen boekingen) en het jaar erna
// (open en leeg, met de beginsaldi = de eindsaldi van het lopende jaar). "leeg" heeft geen boekjaren.
// S3b (brief 2026-12-30-beheer-bank-kas): bank en kas apart; het jaar erna begint met bank € 333,10 en kas € 57,50 (eerst samen
// € 383,10), en Nieuw boekjaar heeft twee beginsaldi (O69).
// De axe-toetsen van deze schermen staan in beheer-toegankelijkheid.spec.js.
import { test, expect, wachtOpRust } from './hulp.js';

const uniek = () => `e2e-bj-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const MOBIEL = ['mobiel', 'iphone'];
const J = new Date().getFullYear();

// een IBAN met een kloppend controlegetal (verzonnen bankcode TEST), hier uitgerekend: er staat geen IBAN letterlijk in de repo
const maakIban = (land, bban) => {
  const s = `${bban}${land}00`.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rest = 0;
  for (const c of s) rest = (rest * 10 + Number(c)) % 97;
  return `${land}${String(98 - rest).padStart(2, '0')}${bban}`;
};
const IBAN = maakIban('NL', 'TEST' + '0000000042');

async function open(page, pad = '/beheer#overzicht', { rol = 'schrijven', opslag, sessie = uniek() } = {}) {
  await page.setExtraHTTPHeaders({ 'x-testrol': rol, 'x-testsessie': sessie, ...(opslag ? { 'x-testopslag': opslag } : {}) });
  await page.goto('about:blank');
  await page.goto(pad);
  await wachtOpRust(page);
  return sessie;
}
const paneel = (page) => page.locator('#paneel-overzicht');
const boekingen = (page) => page.locator('#paneel-boekingen');
const geenHorizontaalScrollen = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const inBeeld = async (loc, page) => { const b = await loc.boundingBox(); const v = page.viewportSize(); return !!b && b.y >= 0 && b.y + b.height <= v.height + 1 && b.x >= 0 && b.x + b.width <= v.width + 1; };
async function tikdoelen(page, sel = '#paneel-overzicht') {
  return page.evaluate((s) => [...document.querySelectorAll(`${s} a[href], ${s} button, ${s} input, ${s} select`)]
    .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
    .filter((e) => { const r = e.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; })
    .map((e) => `${e.tagName} ${e.textContent.trim().slice(0, 30)}`), sel);
}

// ---------- Overzicht met boekjaren (punt 1; O23, O28) ----------
test.describe('overzicht: blok Boekjaren', () => {
  test('tab Overzicht: kop, jaarkeuze, Controle en Saldi (S3) en onderaan het blok Boekjaren; de controle zonder scrollen in beeld (O28, O33)', async ({ page }, info) => {
    if (MOBIEL.includes(info.project.name)) await page.setViewportSize({ width: 390, height: 844 });
    await open(page, '/beheer');
    await page.getByRole('tab', { name: 'Overzicht' }).click();
    await expect(page).toHaveURL(/#overzicht$/);
    const p = paneel(page);
    await expect(p.getByRole('heading', { level: 2, name: 'Overzicht' })).toBeVisible();
    await expect(p.getByRole('combobox', { name: 'Boekjaar' })).toHaveValue(String(J));
    // S3: de plaatshouderzin is weg; Controle → Btw per kwartaal (S4) → Saldi per maand → Boekjaren (onderaan)
    await expect(p).not.toContainText('Hier komen de saldi');
    await expect(p.getByRole('heading', { level: 3 })).toHaveText(['Controle', 'Btw per kwartaal', 'Saldi per maand', 'Boekjaren']);
    const nieuw = p.getByRole('link', { name: '+ Nieuw boekjaar' });
    await expect(nieuw).toHaveClass(/knop-hoofd/);
    await expect(nieuw).toHaveAttribute('href', '#boekjaar/nieuw');
    await expect(p.getByRole('button', { name: `Sluit ${J} af` })).toBeVisible();
    // geen knop in het balkje (punt 1)
    await expect(p.locator('.balkje a, .balkje button')).toHaveCount(0);
    // vanaf S3 staat het blok Boekjaren onderaan (O28); de controle staat zonder scrollen in beeld (O33)
    if (MOBIEL.includes(info.project.name)) expect(await inBeeld(p.locator('.controle-blok'), page), 'Controle op 390 × 844 zonder scrollen in beeld').toBe(true);
    // de focus blijft op de tab
    if (info.project.name === 'desktop') await expect(page.getByRole('tab', { name: 'Overzicht' })).toBeFocused();
    expect(await tikdoelen(page)).toEqual([]);
    expect(await geenHorizontaalScrollen(page)).toBe(true);
  });

  for (const breedte of [360, 390, 768, 1440]) {
    test(`op ${breedte} px: knoppen ≥ 44 px, breken zo nodig af, niets scrolt horizontaal (O28)`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop', 'breedte wordt hier zelf gezet');
      await page.setViewportSize({ width: breedte, height: 844 });
      await open(page, '/beheer#overzicht');
      const nieuw = paneel(page).getByRole('link', { name: '+ Nieuw boekjaar' });
      const sluit = paneel(page).getByRole('button', { name: `Sluit ${J} af` });
      await expect(sluit).toBeVisible();
      const a = await nieuw.boundingBox();
      const b = await sluit.boundingBox();
      for (const v of [a, b]) { expect(v.height).toBeGreaterThanOrEqual(44); expect(v.width).toBeGreaterThanOrEqual(44); expect(v.x + v.width).toBeLessThanOrEqual(breedte); }
      // naast elkaar als ze passen, anders onder elkaar (flex-wrap); nooit over elkaar heen
      expect(b.y >= a.y + a.height - 1 || b.x >= a.x + a.width, 'naast of onder elkaar, niet over elkaar').toBe(true);
      const heropen = await paneel(page).locator('.acties').evaluate((e) => e.scrollWidth <= e.clientWidth);
      expect(heropen, 'de rij past binnen de kolom').toBe(true);
      // vanaf S3 staat het blok Boekjaren onderaan (O28): na scrollen in beeld; de controle zonder scrollen (O33)
      if (breedte <= 390) expect(await inBeeld(paneel(page).locator('.controle-blok'), page), 'Controle zonder scrollen in beeld').toBe(true);
      await nieuw.scrollIntoViewIfNeeded();
      expect(await inBeeld(nieuw, page), '+ Nieuw boekjaar na scrollen in beeld').toBe(true);
      const tabs = await page.getByRole('tab').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
      expect(new Set(tabs).size, 'vier tabs op één regel').toBe(1);
      expect(await geenHorizontaalScrollen(page)).toBe(true);
    });
  }

  test('jaarkeuze gedeeld met Boekingen: ander jaar → O16-regel, knop "Heropen", #overzicht/<jaar>; Boekingen volgt (O23)', async ({ page }) => {
    await open(page, '/beheer#overzicht');
    const keuze = paneel(page).getByRole('combobox', { name: 'Boekjaar' });
    await keuze.evaluate((e) => { e.dataset.zelfde = '1'; });
    await keuze.selectOption(String(J - 1));
    await expect(page).toHaveURL(new RegExp(`#overzicht/${J - 1}$`));
    await expect(paneel(page).locator('.afgesloten-regel')).toHaveText(`Boekjaar ${J - 1} is afgesloten. Je kunt het bekijken en exporteren.`);
    await expect(paneel(page).getByRole('button', { name: `Heropen ${J - 1}` })).toBeVisible();
    await expect(keuze).toHaveAttribute('data-zelfde', '1'); // het <select> is niet opnieuw gemaakt (de focus blijft erop)
    await expect(page.locator('#overzicht-status')).toHaveText(`Boekjaar ${J - 1}`);
    await page.getByRole('tab', { name: 'Boekingen' }).click();
    await expect(page).toHaveURL(new RegExp(`#boekingen/${J - 1}$`));
    await expect(boekingen(page).getByRole('combobox', { name: 'Boekjaar' })).toHaveValue(String(J - 1));
    // en terug: Boekingen kiest, Overzicht volgt
    await boekingen(page).getByRole('combobox', { name: 'Boekjaar' }).selectOption(String(J + 1));
    await page.getByRole('tab', { name: 'Overzicht' }).click();
    await expect(paneel(page).getByRole('combobox', { name: 'Boekjaar' })).toHaveValue(String(J + 1));
    await expect(paneel(page).locator('.afgesloten-regel')).toBeHidden();
    // herladen met #overzicht/<jaar>: het jaar blijft staan
    await open(page, `/beheer#overzicht/${J - 1}`);
    await expect(paneel(page).getByRole('combobox', { name: 'Boekjaar' })).toHaveValue(String(J - 1));
  });
});

// ---------- Afsluiten en heropenen (punt 4; criterium 3, O16, O22, O31) ----------
test.describe('afsluiten en heropenen', () => {
  test('afsluiten met bevestiging: Annuleren heeft de focus, Esc sluit, daarna status, regel en "(afgesloten)" zonder herladen', async ({ page }) => {
    await open(page, '/beheer#overzicht');
    const p = paneel(page);
    const keuze = p.getByRole('combobox', { name: 'Boekjaar' });
    await keuze.evaluate((e) => { e.dataset.zelfde = '1'; });
    const sluit = p.getByRole('button', { name: `Sluit ${J} af` });
    await sluit.click();
    const dlg = page.getByRole('dialog', { name: `Boekjaar ${J} afsluiten?` });
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('dl')).toContainText('Boekjaar');
    await expect(dlg.locator('dl')).toContainText('Boekingen');
    await expect(dlg.locator('dd').nth(1)).toHaveText('8'); // verzonnen boekingen in het lopende jaar (S3b: ook een kasuitgave)
    await expect(dlg).toContainText(`Daarna kun je ${J} bekijken en exporteren, maar niet meer wijzigen. Heropenen kan later.`);
    await expect(dlg.getByRole('button', { name: 'Annuleren' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(sluit).toBeFocused();
    await expect(p.locator('.afgesloten-regel')).toBeHidden();

    await sluit.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Afsluiten' }).click();
    await expect(page.locator('#overzicht-status')).toHaveText(`Boekjaar ${J} is afgesloten.`);
    await expect(page.locator('#overzicht-status')).toBeVisible();
    await expect(p.locator('.afgesloten-regel')).toHaveText(`Boekjaar ${J} is afgesloten. Je kunt het bekijken en exporteren.`);
    await expect(keuze.locator('option:checked')).toHaveText(`${J} (afgesloten)`);
    await expect(keuze).toHaveAttribute('data-zelfde', '1');
    const heropen = p.getByRole('button', { name: `Heropen ${J}` });
    await expect(heropen).toBeFocused();

    // Boekingen: geen wijzigactie meer (O16)
    await page.getByRole('tab', { name: 'Boekingen' }).click();
    await expect(boekingen(page).locator('.afgesloten-regel')).toBeVisible();
    await expect(boekingen(page).getByRole('link', { name: '+ Nieuwe boeking' })).toBeHidden();
    await expect(boekingen(page).locator('a[href^="#boeking/"]:visible')).toHaveCount(0);

    // heropenen
    await page.getByRole('tab', { name: 'Overzicht' }).click();
    await p.getByRole('button', { name: `Heropen ${J}` }).click();
    const dlg2 = page.getByRole('dialog', { name: `Boekjaar ${J} heropenen?` });
    await expect(dlg2).toContainText(`Daarna kun je boekingen in ${J} weer toevoegen, wijzigen en verwijderen. Sluit het jaar daarna weer af.`);
    await expect(dlg2.getByRole('button', { name: 'Annuleren' })).toBeFocused();
    await dlg2.getByRole('button', { name: 'Heropenen' }).click();
    await expect(page.locator('#overzicht-status')).toHaveText(`Boekjaar ${J} is weer open.`);
    await expect(p.locator('.afgesloten-regel')).toBeHidden();
    await expect(keuze.locator('option:checked')).toHaveText(String(J));
    await expect(p.getByRole('button', { name: `Sluit ${J} af` })).toBeFocused();
    await page.getByRole('tab', { name: 'Boekingen' }).click();
    await expect(boekingen(page).getByRole('link', { name: '+ Nieuwe boeking' })).toBeVisible();
  });
});

// ---------- Nieuw boekjaar: volgend jaar (punt 2 en 3; criteria 1–3, O29, O30) ----------
test.describe('nieuw boekjaar', () => {
  test('volgend jaar: nieuw en vorig jaar, beginsaldo uit eindsaldo december, IBAN overgenomen; daarna Boekingen op het nieuwe jaar', async ({ page }, info) => {
    if (MOBIEL.includes(info.project.name)) await page.setViewportSize({ width: 390, height: 844 });
    await open(page, '/beheer#overzicht');
    await paneel(page).getByRole('link', { name: '+ Nieuw boekjaar' }).click();
    await expect(page).toHaveURL(/#boekjaar\/nieuw$/);
    await expect(page.getByRole('tab', { name: 'Overzicht' })).toHaveAttribute('aria-selected', 'true');
    const p = paneel(page);
    await expect(p.getByRole('heading', { level: 2, name: 'Nieuw boekjaar' })).toBeFocused();
    await expect(p.getByRole('link', { name: '← Overzicht' })).toBeVisible();
    await expect(p.locator('dl.gegevens')).toContainText('Nieuw boekjaar');
    await expect(p.locator('dl.gegevens dd').nth(0)).toHaveText(String(J + 2));
    await expect(p.locator('dl.gegevens dd').nth(1)).toHaveText(String(J + 1));
    // S3b (O69): twee aanpasbare velden, bank en kas, elk met eigen label en hulp; volgorde jaar · bank · kas · IBAN
    const saldo = p.getByLabel(`Beginsaldo bank op 1 januari ${J + 2}`);
    await expect(saldo).toHaveValue('€ 333,10');
    await expect(saldo).toHaveAttribute('inputmode', 'text'); // het minteken moet kunnen (rood staan)
    await expect(p.getByText(`Eindsaldo bank december ${J + 1}: € 333,10.`)).toBeVisible();
    const kas = p.getByLabel(`Beginsaldo kas op 1 januari ${J + 2}`);
    await expect(kas).toHaveValue('€ 57,50');
    await expect(kas).toHaveAttribute('inputmode', 'text');
    await expect(p.getByText(`Eindsaldo kas december ${J + 1}: € 57,50.`)).toBeVisible();
    expect(await p.locator('form input').evaluateAll((els) => els.map((e) => e.id))).toEqual(['bj-beginsaldo', 'bj-beginsaldo-kas', 'bj-iban']);
    await expect(p).not.toContainText('kas samen');
    const iban = p.getByLabel('Rekeningnummer (IBAN)');
    await expect(iban).toHaveValue('NL00 TEST 0000 0000 00');
    await expect(p).toContainText(`Boekjaar ${J + 1} wordt afgesloten. Je kunt het daarna nog bekijken en exporteren. Heropenen kan onder Overzicht.`);
    const knop = p.getByRole('button', { name: `Begin boekjaar ${J + 2}` });
    await expect(knop).toHaveClass(/knop-hoofd/);
    expect(await tikdoelen(page)).toEqual([]);
    expect(await geenHorizontaalScrollen(page)).toBe(true);

    // afwijking van het eindsaldo: een melding, geen blokkade
    await saldo.fill('400');
    await expect(p.getByText(`Dit wijkt af van het eindsaldo bank van december ${J + 1} (€ 333,10).`)).toBeVisible();
    await expect(p.locator('#bj-beginsaldo-kas-afwijking')).toBeHidden();
    await kas.fill('60');
    await expect(p.getByText(`Dit wijkt af van het eindsaldo kas van december ${J + 1} (€ 57,50).`)).toBeVisible();
    expect((await kas.getAttribute('aria-describedby')).split(' ')).toContain('bj-beginsaldo-kas-afwijking');
    // het testnummer is geen geldig IBAN: fout bij het veld, focus erop, invoer blijft (O18)
    await knop.click();
    await expect(iban).toHaveAttribute('aria-invalid', 'true');
    await expect(iban).toBeFocused();
    await expect(p.locator('.fout')).toHaveText('Dit IBAN klopt niet. Kijk het na op je bankpas of in je bankapp; het begint met de landcode, bijvoorbeeld NL.');
    await expect(saldo).toHaveValue('€ 400,00'); // na verlaten netjes opgemaakt
    await expect(kas).toHaveValue('€ 60,00');
    await iban.fill(IBAN.toLowerCase());
    await iban.blur();
    await expect(iban).toHaveValue(IBAN.replace(/(.{4})(?=.)/g, '$1 '));
    const voor = Date.now();
    await knop.click();

    // na bevestigen (O30): tab Boekingen op het nieuwe jaar, lege staat, focus op de kop, statusmelding
    await expect(page).toHaveURL(new RegExp(`#boekingen/${J + 2}$`));
    const b = boekingen(page);
    await expect(b.getByRole('heading', { level: 2, name: 'Boekingen' })).toBeFocused();
    expect(Date.now() - voor, 'binnen 1 s').toBeLessThan(1000);
    await expect(page.getByRole('tab', { name: 'Boekingen' })).toHaveAttribute('aria-selected', 'true');
    await expect(b.getByRole('combobox', { name: 'Boekjaar' })).toHaveValue(String(J + 2));
    await expect(b.locator('.leeg-lijst')).toHaveText(`Nog geen boekingen in ${J + 2}.`);
    await expect(b.getByRole('link', { name: '+ Nieuwe boeking' })).toBeVisible();
    await expect(page.locator('#boeking-status')).toHaveText(`Boekjaar ${J + 2} is begonnen. Boekjaar ${J + 1} is afgesloten.`);
    await expect(b.getByRole('combobox', { name: 'Boekjaar' }).locator(`option[value="${J + 1}"]`)).toHaveText(`${J + 1} (afgesloten)`);
    // Overzicht kent het nieuwe jaar ook
    await page.getByRole('tab', { name: 'Overzicht' }).click();
    await expect(paneel(page).getByRole('combobox', { name: 'Boekjaar' })).toHaveValue(String(J + 2));
    await expect(paneel(page).getByRole('button', { name: `Sluit ${J + 2} af` })).toBeVisible();
    // S3b: beide beginsaldi zijn opgeslagen
    await expect(paneel(page).locator('.overzicht-leeg p')).toHaveText([`Nog geen boekingen in ${J + 2}.`, `Beginsaldo bank op 1 januari ${J + 2}: € 400,00`, `Beginsaldo kas op 1 januari ${J + 2}: € 60,00`]);
  });

  test('volgend jaar als het vorige al dicht is: "Boekjaar … is al afgesloten." en alleen "is begonnen"', async ({ page }) => {
    await open(page, `/beheer#overzicht/${J + 1}`);
    await paneel(page).getByRole('button', { name: `Sluit ${J + 1} af` }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Afsluiten' }).click();
    await expect(page.locator('#overzicht-status')).toHaveText(`Boekjaar ${J + 1} is afgesloten.`);
    await paneel(page).getByRole('link', { name: '+ Nieuw boekjaar' }).click();
    await expect(paneel(page)).toContainText(`Boekjaar ${J + 1} is al afgesloten.`);
    await paneel(page).getByLabel('Rekeningnummer (IBAN)').fill(IBAN);
    await paneel(page).getByRole('button', { name: `Begin boekjaar ${J + 2}` }).click();
    await expect(page.locator('#boeking-status')).toHaveText(`Boekjaar ${J + 2} is begonnen.`);
  });

  test('eerste boekjaar: vier velden (S3b: ook beginsaldo kas), de knop volgt het jaar, fouten bij het veld; daarna Boekingen met de lege staat', async ({ page }, info) => {
    if (MOBIEL.includes(info.project.name)) await page.setViewportSize({ width: 390, height: 844 });
    await open(page, '/beheer#overzicht', { opslag: 'leeg' });
    const p = paneel(page);
    // S5 (Ontwerprichting S5 punt 1): onder de zin een eigen <p> met de importlink
    await expect(p.locator('.leeg-lijst p')).toHaveText(['Er is nog geen boekjaar. Begin hier je eerste boekjaar.', 'Of importeer een boekjaar uit je Excel']);
    await expect(p.locator('.knop, button')).toHaveCount(1); // O32: "+ Nieuw boekjaar" als enige knop
    // S5 (O42): daarnaast alleen de link "Of importeer een boekjaar uit je Excel" (geen knop)
    await expect(p.locator('a, button')).toHaveCount(2);
    await expect(p.getByRole('link', { name: 'Of importeer een boekjaar uit je Excel' })).toHaveAttribute('href', '#import');
    await expect(p.locator('select')).toHaveCount(0);
    const nieuw = p.getByRole('link', { name: '+ Nieuw boekjaar' });
    if (MOBIEL.includes(info.project.name)) expect(await inBeeld(nieuw, page), 'O28 in de lege staat').toBe(true);
    await nieuw.click();
    await expect(p.getByRole('heading', { level: 2, name: 'Nieuw boekjaar' })).toBeFocused();
    const jaar = p.getByLabel('Jaar', { exact: true });
    await expect(jaar).toHaveValue(String(J));
    await expect(jaar).toHaveAttribute('inputmode', 'numeric');
    // S3b (O69): de hulp "zakelijke rekening en kas samen" is weg; bank en kas elk een eigen veld, kas vooraf € 0,00
    await expect(p).not.toContainText('kas samen');
    await expect(p.getByText('Het saldo van je zakelijke rekening aan het begin van het jaar.')).toBeVisible();
    await expect(p.getByText('Het contante geld in je kas aan het begin van het jaar. Geen kas? Laat € 0,00 staan.')).toBeVisible();
    const saldo = p.getByLabel('Beginsaldo bank op 1 januari');
    await expect(saldo).toHaveValue('');
    const kas = p.getByLabel('Beginsaldo kas op 1 januari');
    await expect(kas).toHaveValue('€ 0,00');
    expect(await p.locator('form input').evaluateAll((els) => els.map((e) => e.id))).toEqual(['bj-jaar', 'bj-beginsaldo', 'bj-beginsaldo-kas', 'bj-iban']);
    const iban = p.getByLabel('Rekeningnummer (IBAN)');
    await expect(iban).toHaveValue('NL00 TEST 0000 0000 00'); // uit Instellingen voor facturen
    await expect(p.locator('dl.gegevens')).toHaveCount(0);
    await expect(p.getByRole('button', { name: `Begin boekjaar ${J}` })).toBeVisible();
    await jaar.fill('20');
    await kas.fill('');
    await expect(p.getByRole('button', { name: 'Begin boekjaar', exact: true })).toBeVisible();

    // fouten: bij het veld, focus naar de eerste, invoer blijft (O18, O29)
    await p.getByRole('button', { name: 'Begin boekjaar', exact: true }).click();
    await expect(jaar).toBeFocused();
    await expect(jaar).toHaveAttribute('aria-invalid', 'true');
    await expect(p.locator('#bj-jaar + .fout')).toHaveText('Vul een jaar in, bijvoorbeeld 2027.');
    await expect(saldo).toHaveAttribute('aria-invalid', 'true');
    await expect(p.locator('#bj-beginsaldo + .fout')).toHaveText('Vul het beginsaldo bank in, bijvoorbeeld 1.234,56. Sta je rood, zet er dan een minteken voor: -50,00.');
    await expect(kas).toHaveAttribute('aria-invalid', 'true');
    await expect(p.locator('#bj-beginsaldo-kas + .fout')).toHaveText('Vul het beginsaldo kas in, bijvoorbeeld 50,00. Geen kas? Vul 0,00 in.');
    await expect(iban).toHaveAttribute('aria-invalid', 'true');
    await expect(jaar).toHaveValue('20');
    for (const f of await p.locator('.fout').all()) expect(parseFloat(await f.evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);

    await jaar.fill(String(J));
    await saldo.fill('-12,5');
    await saldo.blur();
    await expect(saldo).toHaveValue('− € 12,50');
    await kas.fill('0');
    await iban.fill(IBAN);
    await p.getByRole('button', { name: `Begin boekjaar ${J}` }).click();
    await expect(page).toHaveURL(new RegExp(`#boekingen/${J}$`));
    await expect(boekingen(page).getByRole('heading', { level: 2, name: 'Boekingen' })).toBeFocused();
    await expect(page.locator('#boeking-status')).toHaveText(`Boekjaar ${J} is begonnen.`);
    await expect(boekingen(page).locator('.leeg-lijst')).toHaveText(`Nog geen boekingen in ${J}.`);
    await expect(boekingen(page).getByRole('combobox', { name: 'Boekjaar' })).toHaveValue(String(J));
  });

  test('eerste boekjaar dat intussen bestaat: 409 onder het jaarveld, invoer blijft', async ({ page }) => {
    await open(page, '/beheer#boekjaar/nieuw', { opslag: 'leeg' });
    const p = paneel(page);
    await expect(p.getByRole('heading', { level: 2, name: 'Nieuw boekjaar' })).toBeVisible();
    // in een ander venster begonnen (zelfde opslag)
    const status = await page.evaluate(async (iban) => (await fetch('/api/beheer/boekjaren', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jaar: new Date().getFullYear(), beginsaldo: '0', iban }) })).status, IBAN);
    expect(status).toBe(201);
    await p.getByLabel('Beginsaldo bank op 1 januari').fill('10');
    await p.getByLabel('Rekeningnummer (IBAN)').fill(IBAN);
    await p.getByRole('button', { name: `Begin boekjaar ${J}` }).click();
    const jaar = p.getByLabel('Jaar', { exact: true });
    await expect(p.locator('#bj-jaar + .fout')).toHaveText(`Boekjaar ${J} bestaat al. Kies het bij Boekjaar.`);
    await expect(jaar).toBeFocused();
    await expect(p.getByLabel('Beginsaldo bank op 1 januari')).toHaveValue('€ 10,00');
    await expect(p.locator('.boekjaar-form > .melding')).toBeHidden(); // geen leeg vak erboven
    await expect(page).toHaveURL(/#boekjaar\/nieuw$/);
  });

  test('netwerk- of serverfout: "Het boekjaar is niet gemaakt. …", de invoer staat er nog', async ({ page }) => {
    await open(page, '/beheer#boekjaar/nieuw');
    await page.route('**/api/beheer/boekjaren', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()));
    const p = paneel(page);
    await p.getByLabel('Rekeningnummer (IBAN)').fill(IBAN);
    await p.getByRole('button', { name: `Begin boekjaar ${J + 2}` }).click();
    await expect(p.locator('.boekjaar-form > .melding')).toHaveText('Het boekjaar is niet gemaakt. Je invoer staat er nog; probeer het opnieuw.');
    await expect(p.locator('.boekjaar-form > .melding')).toBeFocused();
    await expect(p.getByLabel('Rekeningnummer (IBAN)')).toHaveValue(IBAN.replace(/(.{4})(?=.)/g, '$1 '));
    await expect(page).toHaveURL(/#boekjaar\/nieuw$/);
  });

  test('← Overzicht gaat terug zonder iets te maken; een andere tab ruimt het formulier op', async ({ page }) => {
    await open(page, '/beheer#boekjaar/nieuw');
    await paneel(page).getByRole('link', { name: '← Overzicht' }).click();
    await expect(page).toHaveURL(/#overzicht(\/[0-9]{4})?$/);
    await expect(paneel(page).getByRole('heading', { level: 2, name: 'Overzicht' })).toBeFocused();
    await paneel(page).getByRole('link', { name: '+ Nieuw boekjaar' }).click();
    await page.getByRole('tab', { name: 'Facturen' }).click();
    await expect(page.locator('#paneel-overzicht form')).toHaveCount(0);
    expect(await page.evaluate(() => fetch('/api/beheer/boekjaren').then((r) => r.json()).then((d) => d.boekjaren.length))).toBe(3);
  });
});

// ---------- Lege staat van Boekingen (punt 5; O32) ----------
test.describe('lege staten', () => {
  test('Boekingen zonder boekjaar (schrijven): de zin en de link "Begin een boekjaar onder Overzicht" (44 px) naar tab Overzicht', async ({ page }, info) => {
    if (MOBIEL.includes(info.project.name)) await page.setViewportSize({ width: 390, height: 844 });
    await open(page, '/beheer#boekingen', { opslag: 'leeg' });
    const b = boekingen(page);
    await expect(b.locator('.leeg-lijst p').first()).toHaveText('Er is nog geen boekjaar. Zodra er een boekjaar is, kun je hier je boekingen invoeren.');
    const link = b.getByRole('link', { name: 'Begin een boekjaar onder Overzicht' });
    await expect(link).toHaveAttribute('href', '#overzicht');
    expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await expect(b.locator('a, button, select')).toHaveCount(1);
    await link.click();
    await expect(page.getByRole('tab', { name: 'Overzicht' })).toHaveAttribute('aria-selected', 'true');
    await expect(paneel(page).getByRole('link', { name: '+ Nieuw boekjaar' })).toBeVisible();
  });

  test('Overzicht zonder boekjaar (lezen): alleen de zin, geen knop of jaarkeuze', async ({ page }) => {
    await open(page, '/beheer#overzicht', { rol: 'lezen', opslag: 'leeg' });
    await expect(paneel(page).locator('.leeg-lijst')).toHaveText('Er is nog geen boekjaar. Zodra er een is, zie je hier het overzicht.');
    await expect(paneel(page).locator('a, button, select, form')).toHaveCount(0);
  });

  test('zonder opslag: een nette melding (503)', async ({ page }) => {
    await open(page, '/beheer#overzicht', { opslag: 'geen' });
    await expect(paneel(page).locator('.melding')).toHaveText('Het overzicht is nog niet beschikbaar: de opslag is nog niet ingesteld.');
  });
});

// ---------- Rol lezen (O15, O31) ----------
test.describe('rol lezen', () => {
  test('jaarkeuze en O16-regel, geen blok Boekjaren; #boekjaar/nieuw gaat terug naar Overzicht; de API geeft 403', async ({ page }) => {
    await open(page, '/beheer#overzicht', { rol: 'lezen' });
    const p = paneel(page);
    await expect(page.locator('#meekijken')).toHaveText('Je kijkt mee (alleen lezen)');
    await expect(p.getByRole('combobox', { name: 'Boekjaar' })).toBeVisible();
    await expect(p.getByRole('heading', { name: 'Boekjaren' })).toHaveCount(0);
    await expect(p.locator('a, button, form, input')).toHaveCount(0);
    await p.getByRole('combobox', { name: 'Boekjaar' }).selectOption(String(J - 1));
    await expect(p.locator('.afgesloten-regel')).toHaveText(`Boekjaar ${J - 1} is afgesloten. Je kunt het bekijken en exporteren.`);
    await open(page, '/beheer#boekjaar/nieuw', { rol: 'lezen' });
    await expect(page).toHaveURL(/#overzicht$/);
    await expect(p.locator('form')).toHaveCount(0);
    const status = await page.evaluate(async (j) => Promise.all([
      fetch('/api/beheer/boekjaren', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then((r) => r.status),
      fetch(`/api/beheer/boekjaren/${j}/afsluiten`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then((r) => r.status),
      fetch(`/api/beheer/boekjaren/${j - 1}/heropenen`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then((r) => r.status),
    ]), J);
    expect(status).toEqual([403, 403, 403]);
  });
});
