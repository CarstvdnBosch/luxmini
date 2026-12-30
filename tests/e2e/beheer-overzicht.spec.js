// Beheer S3: maandoverzicht met saldi en controle in testmodus (scripts/serveer.mjs; brief 2026-11-07-beheer-administratie,
// S3 criteria 1–3 en 6; Ontwerprichting S3 punt 1–5 en 7; O6, O13, O14, O17, O33–O38). De testopslag heeft het jaar ervoor
// (afgesloten), het lopende jaar (open; januari, maart en juni) en het jaar erna (leeg). "afwijkend" (O38): in het lopende jaar wijkt
// het beginsaldo af en telt in maart de verdeling van één boeking niet op. Verwachte bedragen met de hand uitgerekend:
// januari 253,00 + 35,00 − 23,45 = 264,55; februari leeg; maart + 50,00 − 6,95 = 307,60; juni + 100,00 − 24,50 = 383,10.
// De axe-toetsen van deze schermen staan in beheer-toegankelijkheid.spec.js.
import { test, expect, wachtOpRust } from './hulp.js';

const uniek = () => `e2e-ov-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const MOBIEL = ['mobiel', 'iphone'];
const J = new Date().getFullYear();
const NAMEN = ['Januari', 'Februari', 'Maart', 'April', 'Mei', 'Juni', 'Juli', 'Augustus', 'September', 'Oktober', 'November', 'December'];
const TOT = Math.max(new Date().getMonth() + 1, 6); // zichtbare maanden van het lopende jaar (O35)

async function open(page, pad = '/beheer#overzicht', { rol = 'schrijven', opslag } = {}) {
  await page.setExtraHTTPHeaders({ 'x-testrol': rol, 'x-testsessie': uniek(), ...(opslag ? { 'x-testopslag': opslag } : {}) });
  await page.goto('about:blank');
  await page.goto(pad);
  await wachtOpRust(page);
}
const overzicht = (page) => page.locator('#paneel-overzicht');
const boekingen = (page) => page.locator('#paneel-boekingen');
const smal = (page) => page.viewportSize().width <= 760;
const geenHorizontaalScrollen = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const inBeeld = async (loc, page) => { const b = await loc.boundingBox(); const v = page.viewportSize(); return !!b && b.y >= 0 && b.y + b.height <= v.height + 1 && b.x >= 0 && b.x + b.width <= v.width + 1; };

// ---------- Controle (O6, O33) ----------
test.describe('overzicht: controle', () => {
  for (const rol of ['schrijven', 'lezen']) {
    test(`alles klopt (${rol}): vinkje en zin op salie, zonder scrollen in beeld op 390 × 844 (O33); volgorde Controle → Btw (S4) → Saldi → Boekjaren`, async ({ page }, info) => {
      if (MOBIEL.includes(info.project.name)) await page.setViewportSize({ width: 390, height: 844 });
      await open(page, '/beheer#overzicht', { rol });
      const p = overzicht(page);
      await expect(p.getByRole('heading', { level: 3 })).toHaveText(rol === 'schrijven' ? ['Controle', 'Btw per kwartaal', 'Saldi per maand', 'Boekjaren'] : ['Controle', 'Btw per kwartaal', 'Saldi per maand']);
      const uitslag = p.locator('.controle-klopt');
      await expect(uitslag).toHaveText(`✓Alles klopt in ${J}. Vergelijk het eindsaldo met je bankafschrift.`);
      await expect(uitslag.locator('.vink')).toHaveAttribute('aria-hidden', 'true');
      const kleur = await uitslag.evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).color]);
      expect(kleur).toEqual(['rgb(195, 207, 188)', 'rgb(32, 32, 32)']);
      if (rol === 'lezen') await expect(page.getByText('Je kijkt mee (alleen lezen)')).toBeVisible();
      if (MOBIEL.includes(info.project.name)) {
        expect(await inBeeld(p.getByRole('heading', { level: 3, name: 'Controle' }), page)).toBe(true);
        expect(await inBeeld(uitslag, page), 'uitslag zonder scrollen in beeld').toBe(true);
      }
      expect(await geenHorizontaalScrollen(page)).toBe(true);
    });
  }

  test('afgesloten jaar: O16-regel erboven, controle verder gelijk en in beeld op 390 × 844', async ({ page }, info) => {
    if (MOBIEL.includes(info.project.name)) await page.setViewportSize({ width: 390, height: 844 });
    await open(page, `/beheer#overzicht/${J - 1}`, { rol: 'lezen' });
    const p = overzicht(page);
    await expect(p.locator('.afgesloten-regel')).toHaveText(`Boekjaar ${J - 1} is afgesloten. Je kunt het bekijken en exporteren.`);
    await expect(p.locator('.controle-klopt')).toContainText(`Alles klopt in ${J - 1}.`);
    if (MOBIEL.includes(info.project.name)) expect(await inBeeld(p.locator('.controle-klopt'), page)).toBe(true);
  });

  for (const rol of ['schrijven', 'lezen']) {
    test(`iets klopt niet (${rol}, O38): melding met per maand een regel en een link ≥ 44 px; de link opent Boekingen op die maand (O37)`, async ({ page }, info) => {
      if (MOBIEL.includes(info.project.name)) await page.setViewportSize({ width: 390, height: 844 });
      await open(page, '/beheer#overzicht', { rol, opslag: 'afwijkend' });
      const p = overzicht(page);
      const melding = p.locator('.controle-fout');
      await expect(melding.locator('> p')).toHaveText(`Niet alles klopt in ${J}. Bekijk de maanden hieronder.`);
      await expect(melding).toHaveCSS('border-top-width', '2px');
      await expect(melding.locator('li > span')).toHaveText([
        `Januari ${J}: het beginsaldo wijkt af van het eindsaldo van december ${J - 1}.`,
        `Maart ${J}: bij 1 boeking telt de verdeling over de rubrieken niet op tot het bedrag.`,
      ]);
      const links = melding.getByRole('link');
      await expect(links).toHaveText([`Naar januari ${J}`, `Naar maart ${J}`]);
      await expect(links.first()).toHaveAttribute('href', `#boekingen/${J}/01`);
      for (const b of await links.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(b).toBeGreaterThanOrEqual(44);
      // O33: de kop en minstens de eerste maandregel zonder scrollen in beeld (ook met "Je kijkt mee")
      if (MOBIEL.includes(info.project.name)) {
        expect(await inBeeld(p.getByRole('heading', { level: 3, name: 'Controle' }), page)).toBe(true);
        expect(await inBeeld(melding.locator('li').first(), page), 'eerste maandregel in beeld').toBe(true);
      }

      // O37: de link naar maart
      const start = Date.now();
      await links.nth(1).click();
      await expect(page.getByRole('tab', { name: 'Boekingen' })).toHaveAttribute('aria-selected', 'true');
      const kop = boekingen(page).getByRole('heading', { level: 3, name: `Maart ${J}` });
      await expect(kop).toBeFocused({ timeout: 1000 });
      expect(Date.now() - start, 'binnen 1 s').toBeLessThan(1000);
      await expect(page).toHaveURL(new RegExp(`#boekingen/${J}/03$`));
      await expect(boekingen(page).getByRole('combobox', { name: 'Boekjaar' })).toHaveValue(String(J));
      expect(await inBeeld(kop, page), 'de kop van maart staat in beeld').toBe(true);
      const tabOnder = await page.locator('.tabs').evaluate((e) => e.getBoundingClientRect().bottom);
      const kopBoven = (await kop.boundingBox()).y;
      expect(kopBoven, 'onder de tabrij of de tabrij is weggescrold').toBeGreaterThanOrEqual(Math.min(tabOnder, 0) - 1);
      expect(kopBoven, 'de kop staat bovenaan').toBeLessThan(80);
      // de afwijkende boeking draagt het tekstlabel
      const maand = kop.locator('..');
      await expect(maand.locator('.label-fout:visible')).toHaveText(['Verdeling klopt niet']);
      const rij = smal(page) ? maand.locator('.lijst-kaarten li', { hasText: 'Verdeling klopt niet' }) : maand.locator('tbody tr', { hasText: 'Verdeling klopt niet' });
      await expect(rij).toContainText('Testverkoop dubbel geteld');
      expect(await geenHorizontaalScrollen(page)).toBe(true);

      // focus zichtbaar bij het toetsenbord (O22): terug naar Overzicht, de link met Enter, dan 2 px inkt om de maandkop
      if (info.project.name === 'desktop') {
        await page.getByRole('tab', { name: 'Overzicht' }).click();
        await overzicht(page).getByRole('link', { name: `Naar maart ${J}` }).focus();
        await page.keyboard.press('Enter');
        await expect(kop).toBeFocused({ timeout: 1000 });
        const rand = await kop.evaluate((e) => [e.matches(':focus-visible'), getComputedStyle(e).outlineStyle, getComputedStyle(e).outlineWidth, getComputedStyle(e).outlineColor]);
        expect(rand).toEqual([true, 'solid', '2px', 'rgb(32, 32, 32)']);
        // niets bedekt de kop: het bovenste element op het midden van de kop is de kop zelf
        expect(await kop.evaluate((e) => { const r = e.getBoundingClientRect(); return document.elementFromPoint(r.left + 10, r.top + r.height / 2) === e; })).toBe(true);
      }

      // en de link naar januari
      await page.getByRole('tab', { name: 'Overzicht' }).click();
      await overzicht(page).getByRole('link', { name: `Naar januari ${J}` }).click();
      await expect(boekingen(page).getByRole('heading', { level: 3, name: `Januari ${J}` })).toBeFocused();
    });
  }

  test('beide controlevlakken zijn max. 720 px en even breed (ronde 2)', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'één keer op desktop');
    await open(page);
    const klopt = await overzicht(page).locator('.controle-klopt').boundingBox();
    await open(page, '/beheer#overzicht', { opslag: 'afwijkend' });
    const fout = await overzicht(page).locator('.controle-fout').boundingBox();
    expect(klopt.width).toBeLessThanOrEqual(720);
    expect(Math.abs(klopt.width - fout.width)).toBeLessThanOrEqual(1);
  });

  test('leeg jaar met een afwijkend beginsaldo: alleen de zin met wat te doen, zonder maandlink en zonder "Bekijk de maanden", geen saldi (ronde 3)', async ({ page }) => {
    await open(page, `/beheer#overzicht/${J + 1}`, { opslag: 'afwijkend' });
    const p = overzicht(page);
    await expect(p.locator('.controle-fout')).toHaveText(`Het beginsaldo op 1 januari ${J + 1} wijkt af van het eindsaldo van december ${J} (€ 12.765,77). Controleer ${J}.`);
    await expect(p.locator('.controle-fout a, .controle-fout li')).toHaveCount(0);
    await expect(p.locator('.controle-blok')).not.toContainText('Bekijk de maanden');
    await expect(p.locator('.overzicht-leeg p')).toHaveText([`Nog geen boekingen in ${J + 1}.`, `Beginsaldo op 1 januari ${J + 1}: € 400,00`]);
    await expect(p.locator('.saldi-blok')).toHaveCount(0);
    await expect(p.getByRole('heading', { level: 3 })).toHaveText(['Controle', 'Boekjaren']);
  });
});

// ---------- Saldi per maand (O13, O34, O35) ----------
test.describe('overzicht: saldi per maand', () => {
  test('januari → december t/m de zichtbare maand; desktop tabel met caption, th scope en tfoot "Heel <jaar>", mobiel kaarten met dl', async ({ page }) => {
    await open(page);
    const blok = overzicht(page).locator('.saldi-blok');
    if (!smal(page)) {
      const tabel = blok.locator('table.saldi-tabel');
      await expect(tabel).toBeVisible();
      await expect(blok.locator('.saldo-kaarten')).toBeHidden();
      await expect(tabel.locator('caption')).toHaveText(`Saldi per maand ${J}`);
      expect(await tabel.locator('thead th').allTextContents()).toEqual(['Maand', 'Beginsaldo', 'Bij', 'Af', 'Eindsaldo']);
      expect(await tabel.locator('th').evaluateAll((els) => els.every((e) => e.getAttribute('scope') === (e.closest('thead') ? 'col' : 'row')))).toBe(true);
      expect(await tabel.locator('tbody th').allTextContents()).toEqual(NAMEN.slice(0, TOT));
      expect(await tabel.locator('tbody tr').nth(0).locator('td').allTextContents()).toEqual(['€ 253,00', '€ 35,00', '€ 23,45', '€ 264,55']);
      expect(await tabel.locator('tbody tr').nth(1).locator('td').allTextContents()).toEqual(['€ 264,55', '€ 0,00', '€ 0,00', '€ 264,55']);
      expect(await tabel.locator('tbody tr').nth(2).locator('td').allTextContents()).toEqual(['€ 264,55', '€ 50,00', '€ 6,95', '€ 307,60']);
      expect(await tabel.locator('tbody tr').nth(5).locator('td').allTextContents()).toEqual(['€ 307,60', '€ 100,00', '€ 24,50', '€ 383,10']);
      await expect(tabel.locator('tfoot th')).toHaveText(`Heel ${J}`);
      expect(await tabel.locator('tfoot td').allTextContents()).toEqual(['€ 253,00', '€ 185,00', '€ 54,90', '€ 383,10']);
      const m = await tabel.evaluate((t) => ({ breed: t.getBoundingClientRect().width, rechts: getComputedStyle(t.querySelector('td.n')).textAlign, cijfers: getComputedStyle(t.querySelector('td.n')).fontVariantNumeric }));
      expect(m.breed).toBeLessThanOrEqual(720);
      expect(m.rechts).toBe('right');
      expect(m.cijfers).toContain('tabular-nums');
    } else {
      await expect(blok.locator('table')).toBeHidden();
      const kaarten = blok.locator('.saldo-kaart');
      await expect(kaarten).toHaveCount(TOT + 1);
      await expect(kaarten.nth(0).locator('.s-maand')).toHaveText('Januari');
      expect(await kaarten.nth(0).locator('dt').allTextContents()).toEqual(['Beginsaldo', 'Bij', 'Af', 'Eindsaldo']);
      expect(await kaarten.nth(0).locator('dd').allTextContents()).toEqual(['€ 253,00', '€ 35,00', '€ 23,45', '€ 264,55']);
      expect(await kaarten.nth(0).locator('.s-maand').evaluate((e) => getComputedStyle(e).fontWeight)).toBe('600');
      // lege maand: één regel met het saldo rechts
      await expect(kaarten.nth(1)).toHaveText('Februari · geen boekingen€ 264,55');
      await expect(kaarten.last().locator('.s-maand')).toHaveText(`Heel ${J}`);
      expect(await kaarten.last().locator('dd').allTextContents()).toEqual(['€ 253,00', '€ 185,00', '€ 54,90', '€ 383,10']);
      const r = await kaarten.nth(0).locator('dd').first().evaluate((e) => [getComputedStyle(e).fontVariantNumeric, e.getBoundingClientRect().right]);
      expect(r[0]).toContain('tabular-nums');
    }
    expect(await geenHorizontaalScrollen(page)).toBe(true);
  });

  for (const breedte of [360, 390]) {
    test(`op ${breedte} px: kaarten, geen tabel, niets scrolt horizontaal, tekst ≥ 16 px`, async ({ page }, info) => {
      test.skip(info.project.name !== 'mobiel', 'breedte wordt hier zelf gezet');
      await page.setViewportSize({ width: breedte, height: 800 });
      for (const opslag of [undefined, 'afwijkend']) {
        await open(page, '/beheer#overzicht', { opslag });
        await expect(overzicht(page).locator('.saldo-kaart').first()).toBeVisible();
        const m = await page.evaluate(() => {
          const vw = document.documentElement.clientWidth;
          const zichtbaar = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('.sr-only'); };
          const alles = [...document.querySelectorAll('#paneel-overzicht *')].filter(zichtbaar);
          return {
            buiten: alles.filter((e) => e.getBoundingClientRect().right > vw + 1).map((e) => e.className).slice(0, 5),
            klein: alles.filter((e) => e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.textContent.slice(0, 30)),
            scrollt: document.documentElement.scrollWidth > vw,
          };
        });
        expect(m.buiten, `buiten beeld ${opslag || 'gewoon'}`).toEqual([]);
        expect(m.klein, 'tekst ≥ 16 px').toEqual([]);
        expect(m.scrollt).toBe(false);
      }
    });
  }

  test('jaar zonder boekingen: alleen de zin en het beginsaldo, zonder controle en saldi (O17)', async ({ page }) => {
    await open(page, `/beheer#overzicht/${J + 1}`);
    const p = overzicht(page);
    await expect(p.locator('.overzicht-leeg p')).toHaveText([`Nog geen boekingen in ${J + 1}.`, `Beginsaldo op 1 januari ${J + 1}: € 383,10`]);
    await expect(p.locator('.controle-blok, .saldi-blok')).toHaveCount(0);
    await expect(p.getByRole('heading', { level: 3 })).toHaveText(['Boekjaren']);
  });

  test('ander jaar kiezen: de blokken worden opnieuw getekend zonder herladen; het <select> blijft en houdt de focus (punt 7, O23)', async ({ page }) => {
    await open(page);
    const keuze = overzicht(page).getByRole('combobox', { name: 'Boekjaar' });
    await keuze.evaluate((e) => { e.dataset.zelfde = 'ja'; });
    await page.evaluate(() => { window.nietHerladen = true; });
    await keuze.focus();
    await keuze.selectOption(String(J - 1));
    await expect(overzicht(page).locator('.controle-klopt')).toContainText(`Alles klopt in ${J - 1}.`);
    await expect(page.locator('#overzicht-status')).toHaveText(`Boekjaar ${J - 1}`);
    // voorbij jaar: alle twaalf maanden; 200,00 → november + 65,00 → december − 12,00 = 253,00
    if (!smal(page)) {
      await expect(overzicht(page).locator('.saldi-tabel tbody tr')).toHaveCount(12);
      expect(await overzicht(page).locator('.saldi-tabel tfoot td').allTextContents()).toEqual(['€ 200,00', '€ 65,00', '€ 12,00', '€ 253,00']);
    } else {
      await expect(overzicht(page).locator('.saldo-kaart')).toHaveCount(13);
    }
    await expect(keuze).toHaveAttribute('data-zelfde', 'ja');
    await expect(keuze).toBeFocused();
    expect(await page.evaluate(() => window.nietHerladen)).toBe(true);
    await keuze.selectOption(String(J + 1));
    await expect(overzicht(page).locator('.overzicht-leeg')).toBeVisible();
  });
});

for (const breedte of [768, 1440]) {
  test(`saldi-tabel op ${breedte} px: Maand 28 %, de vier bedragkolommen even breed, geen bedrag past niet (ook € 12.345,67; ronde 2)`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'breedte wordt hier zelf gezet');
    await page.setViewportSize({ width: breedte, height: 900 });
    await open(page, '/beheer#overzicht', { opslag: 'afwijkend' });
    const tabel = overzicht(page).locator('table.saldi-tabel');
    await expect(tabel).toBeVisible();
    await expect(tabel.locator('tbody tr').nth(5).locator('td').nth(1)).toHaveText('€ 12.445,67');
    const m = await tabel.evaluate((t) => ({
      tabel: t.getBoundingClientRect().width,
      kop: [...t.querySelectorAll('thead th')].map((th) => th.getBoundingClientRect().width),
      te_smal: [...t.querySelectorAll('td.n')].filter((td) => td.scrollWidth > td.clientWidth).map((td) => td.textContent),
    }));
    const bedragen = m.kop.slice(1);
    expect(Math.max(...bedragen) - Math.min(...bedragen), `bedragkolommen ${bedragen.join(', ')}`).toBeLessThanOrEqual(2);
    expect(Math.abs(m.kop[0] - 0.28 * m.tabel)).toBeLessThanOrEqual(2);
    expect(m.te_smal, 'bedragcellen met scrollWidth > clientWidth').toEqual([]);
  });
}

// ---------- Saldi in Boekingen (O14, O35, O36) ----------
test.describe('boekingen: saldi per maand', () => {
  test('beginsaldo boven, Bij/Af/Eindsaldo onder; lege maand ≤ 120 px met begin- en eindsaldo; gelijk aan Overzicht', async ({ page }, info) => {
    if (MOBIEL.includes(info.project.name)) await page.setViewportSize({ width: 390, height: 844 });
    await open(page, '/beheer#boekingen');
    const p = boekingen(page);
    await expect(p.getByRole('heading', { level: 3 })).toHaveText(NAMEN.slice(0, TOT).reverse().map((n) => `${n} ${J}`));
    const maart = p.locator(`#bk-maand-${J}-03`).locator('..');
    const begin = maart.locator('.saldo-regel.begin');
    await expect(begin).toHaveText('Beginsaldo 1 maart€ 264,55');
    // het beginsaldo staat boven de eerste boeking
    const eerste = smal(page) ? maart.locator('.lijst-kaarten li').first() : maart.locator('tbody tr').first();
    expect((await begin.boundingBox()).y).toBeLessThan((await eerste.boundingBox()).y);
    const eind = maart.locator('dl.maand-saldi .eind');
    await expect(eind).toHaveText('Eindsaldo 31 maart€ 307,60');
    expect(await eind.evaluate((e) => getComputedStyle(e).fontWeight)).toBe('600');
    if (smal(page)) {
      await expect(maart.locator('dl.maand-saldi > div:visible dt')).toHaveText(['Bij', 'Af', 'Eindsaldo 31 maart']);
      await expect(maart.locator('dl.maand-saldi > div:visible dd')).toHaveText(['€ 50,00', '€ 6,95', '€ 307,60']);
    } else {
      await expect(maart.locator('tfoot th')).toHaveText('Totaal');
      await expect(maart.locator('tfoot th')).toHaveAttribute('scope', 'row');
      expect(await maart.locator('tfoot td').allTextContents()).toEqual(['€ 50,00', '€ 6,95']);
      await expect(maart.locator('dl.maand-saldi > div:visible dt')).toHaveText(['Eindsaldo 31 maart']);
      // de eindsaldoregel staat rechts op de tabelrand
      const t = await maart.locator('table').boundingBox();
      const e = await eind.locator('dd').boundingBox();
      expect(Math.abs((t.x + t.width) - (e.x + e.width))).toBeLessThan(2);
    }
    // eindsaldo van een maand = beginsaldo van de volgende (februari is leeg)
    const feb = p.locator(`#bk-maand-${J}-02`).locator('..');
    await expect(feb.locator('.maand-zin')).toHaveText('Geen boekingen in februari.');
    await expect(feb.locator('.saldo-regel')).toHaveText('Beginsaldo € 264,55 · Eindsaldo € 264,55');
    await expect(feb.locator('table, .lijst-kaarten')).toHaveCount(0);
    if (MOBIEL.includes(info.project.name)) expect((await feb.boundingBox()).height, 'lege maand ≤ 120 px op 390 px').toBeLessThanOrEqual(120);
    await expect(p.locator(`#bk-maand-${J}-01`).locator('..').locator('.eind dd')).toHaveText('€ 264,55');
    await expect(p.locator(`#bk-maand-${J}-06`).locator('..').locator('.eind dd')).toHaveText('€ 383,10');
    // geen label "Verdeling klopt niet" als alles klopt
    await expect(p.locator('.label-fout')).toHaveCount(0);
    expect(await geenHorizontaalScrollen(page)).toBe(true);
  });

  test('voorbij jaar: alle twaalf maanden; leeg jaar: alleen de zin', async ({ page }) => {
    await open(page, `/beheer#boekingen/${J - 1}`, { rol: 'lezen' });
    await expect(boekingen(page).getByRole('heading', { level: 3 })).toHaveCount(12);
    await expect(boekingen(page).getByRole('heading', { level: 3 }).first()).toHaveText(`December ${J - 1}`);
    await expect(boekingen(page).locator(`#bk-maand-${J - 1}-12`).locator('..').locator('.eind dd')).toHaveText('€ 253,00');
    await open(page, `/beheer#boekingen/${J + 1}`);
    await expect(boekingen(page).locator('.leeg-lijst')).toHaveText(`Nog geen boekingen in ${J + 1}.`);
    await expect(boekingen(page).locator('.maand')).toHaveCount(0);
  });
});
