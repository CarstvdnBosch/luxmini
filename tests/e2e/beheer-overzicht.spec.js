// Beheer S3: maandoverzicht met saldi en controle in testmodus (scripts/serveer.mjs; brief 2026-11-07-beheer-administratie,
// S3 criteria 1–3 en 6; Ontwerprichting S3 punt 1–5 en 7; O6, O13, O14, O17, O33–O38). De testopslag heeft het jaar ervoor
// (afgesloten), het lopende jaar (open; januari, maart en juni) en het jaar erna (leeg). "afwijkend" (O38): in het lopende jaar wijkt
// het beginsaldo af en telt in maart de verdeling van één boeking niet op. Verwachte bedragen met de hand uitgerekend.
// S3b (brief 2026-12-30-beheer-bank-kas): bank en kas apart; eerst stonden hier de saldi van bank en kas samen (… 307,60 … 383,10).
// Bank: januari 253,00 + 35,00 − 23,45 = 264,55; februari leeg; maart − 6,95 = 257,60; juni + 100,00 − 24,50 = 333,10.
// Kas: beginsaldo 20,00; maart + 50,00 − 12,50 = 57,50. afwijkend: bank begint met 250,00, kas met 15,00, en in juni staat een
// ontvangst op 4200 (rubriek aan de andere kant).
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
      // S3b (O63): in een jaar met kasboekingen noemt de zin ook de kas
      await expect(uitslag).toHaveText(`✓Alles klopt in ${J}. Vergelijk het eindsaldo bank met je bankafschrift en tel je kas na.`);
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
    // S3b (O63): het jaar ervoor heeft geen kasboekingen, dus alleen de bank
    await expect(p.locator('.controle-klopt')).toHaveText(`✓Alles klopt in ${J - 1}. Vergelijk het eindsaldo bank met je bankafschrift.`);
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
      // S3b (O63, O64): eigen regels voor bank en kas en de regel "andere kant", in de volgorde van punt 3
      await expect(melding.locator('li > span')).toHaveText([
        `Januari ${J}: het beginsaldo bank wijkt af van het eindsaldo bank van december ${J - 1}.`,
        `Januari ${J}: het beginsaldo kas wijkt af van het eindsaldo kas van december ${J - 1}.`,
        `Maart ${J}: bij 1 boeking telt de verdeling over de rubrieken niet op tot het bedrag.`,
        `Juni ${J}: bij 1 boeking past de rubriek niet bij ontvangen of uitgegeven.`,
      ]);
      const links = melding.getByRole('link');
      await expect(links).toHaveText([`Naar januari ${J}`, `Naar januari ${J}`, `Naar maart ${J}`, `Naar juni ${J}`]);
      await expect(links.first()).toHaveAttribute('href', `#boekingen/${J}/01`);
      await expect(links.nth(3)).toHaveAttribute('href', `#boekingen/${J}/06`);
      for (const b of await links.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(b).toBeGreaterThanOrEqual(44);
      // O33 (en O63): de kop en minstens de eerste maandregel zonder scrollen in beeld (ook met "Je kijkt mee" en vier regels)
      if (MOBIEL.includes(info.project.name)) {
        expect(await inBeeld(p.getByRole('heading', { level: 3, name: 'Controle' }), page)).toBe(true);
        expect(await inBeeld(melding.locator('li').first(), page), 'eerste maandregel in beeld').toBe(true);
      }

      // O37: de link naar maart
      const start = Date.now();
      await links.nth(2).click();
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
      await overzicht(page).getByRole('link', { name: `Naar januari ${J}` }).first().click();
      await expect(boekingen(page).getByRole('heading', { level: 3, name: `Januari ${J}` })).toBeFocused();

      // S3b (O64, O37, O72): de link "andere kant" naar juni, binnen 1 s, focus op de maandkop; de boeking draagt het tekstlabel
      await page.getByRole('tab', { name: 'Overzicht' }).click();
      const start2 = Date.now();
      await overzicht(page).getByRole('link', { name: `Naar juni ${J}` }).click();
      const juni = boekingen(page).getByRole('heading', { level: 3, name: `Juni ${J}` });
      await expect(juni).toBeFocused({ timeout: 1000 });
      expect(Date.now() - start2, 'binnen 1 s').toBeLessThan(1000);
      const juniBlok = juni.locator('..');
      await expect(juniBlok.locator('.label-fout:visible')).toHaveText(['Rubriek past niet bij ontvangen']);
      const juniRij = smal(page) ? juniBlok.locator('.lijst-kaarten li', { hasText: 'Rubriek past niet' }) : juniBlok.locator('tbody tr', { hasText: 'Rubriek past niet' });
      await expect(juniRij).toContainText('Testretour stof');
      // S3b ronde 2: ook in de tabel ruimte tussen de tekst van het label en de rand
      expect(await juniRij.locator('.label-fout:visible').evaluate((e) => parseFloat(getComputedStyle(e).paddingLeft))).toBeGreaterThanOrEqual(8);
      // rol lezen: geen link naar de boeking (O72); rol schrijven wel
      await expect(juniRij.locator('a[href^="#boeking/"]')).toHaveCount(rol === 'lezen' ? 0 : 1);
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
    // S3b: alleen de bank wijkt af (de kas klopt: € 52,50); bank 250,00 + … + 12.345,67 + 15,00 = 12.730,77
    await expect(p.locator('.controle-fout')).toHaveText(`Het beginsaldo bank op 1 januari ${J + 1} wijkt af van het eindsaldo bank van december ${J} (€ 12.730,77). Controleer ${J}.`);
    await expect(p.locator('.controle-fout a, .controle-fout li')).toHaveCount(0);
    await expect(p.locator('.controle-blok')).not.toContainText('Bekijk de maanden');
    await expect(p.locator('.overzicht-leeg p')).toHaveText([`Nog geen boekingen in ${J + 1}.`, `Beginsaldo bank op 1 januari ${J + 1}: € 400,00`, `Beginsaldo kas op 1 januari ${J + 1}: € 52,50`]);
    await expect(p.locator('.saldi-blok')).toHaveCount(0);
    await expect(p.getByRole('heading', { level: 3 })).toHaveText(['Controle', 'Boekjaren']);
  });
});

// ---------- Saldi per maand (O13, O34, O35) ----------
test.describe('overzicht: saldi per maand', () => {
  // S3b (O58, O60): per rekening een eigen tabel of eigen kaarten onder h4 "Bank" en h4 "Kas"; nergens bank en kas samen
  test('januari → december t/m de zichtbare maand; per rekening (h4 Bank, h4 Kas) desktop tabel met caption, th scope en tfoot "Heel <jaar>", mobiel kaarten met dl', async ({ page }) => {
    await open(page);
    const blok = overzicht(page).locator('.saldi-blok');
    await expect(blok.getByRole('heading', { level: 4 })).toHaveText(['Bank', 'Kas']);
    const bank = blok.locator('.rekening-saldi[data-rekening="bank"]');
    const kas = blok.locator('.rekening-saldi[data-rekening="kas"]');
    const kop = await blok.locator('.rekening-kop').first().evaluate((e) => [getComputedStyle(e).fontSize, getComputedStyle(e).fontWeight, getComputedStyle(e).color]);
    expect(kop).toEqual(['16px', '600', 'rgb(32, 32, 32)']);
    if (!smal(page)) {
      await expect(blok.locator('table.saldi-tabel')).toHaveCount(2);
      await expect(blok.locator('.saldo-kaarten').first()).toBeHidden();
      for (const [r, loc] of [['bank', bank], ['kas', kas]]) {
        const tabel = loc.locator('table.saldi-tabel');
        await expect(tabel).toBeVisible();
        await expect(tabel.locator('caption')).toHaveText(`Saldi ${r} per maand ${J}`);
        expect(await tabel.locator('thead th').allTextContents()).toEqual(['Maand', 'Beginsaldo', 'Bij', 'Af', 'Eindsaldo']);
        expect(await tabel.locator('th').evaluateAll((els) => els.every((e) => e.getAttribute('scope') === (e.closest('thead') ? 'col' : 'row')))).toBe(true);
        expect(await tabel.locator('tbody th').allTextContents()).toEqual(NAMEN.slice(0, TOT));
        await expect(tabel.locator('tfoot th')).toHaveText(`Heel ${J}`);
        const m = await tabel.evaluate((t) => ({ breed: t.getBoundingClientRect().width, rechts: getComputedStyle(t.querySelector('td.n')).textAlign, cijfers: getComputedStyle(t.querySelector('td.n')).fontVariantNumeric }));
        expect(m.breed).toBeLessThanOrEqual(720);
        expect(m.rechts).toBe('right');
        expect(m.cijfers).toContain('tabular-nums');
      }
      const tb = bank.locator('table.saldi-tabel');
      expect(await tb.locator('tbody tr').nth(0).locator('td').allTextContents()).toEqual(['€ 253,00', '€ 35,00', '€ 23,45', '€ 264,55']);
      expect(await tb.locator('tbody tr').nth(1).locator('td').allTextContents()).toEqual(['€ 264,55', '€ 0,00', '€ 0,00', '€ 264,55']);
      expect(await tb.locator('tbody tr').nth(2).locator('td').allTextContents()).toEqual(['€ 264,55', '€ 0,00', '€ 6,95', '€ 257,60']);
      expect(await tb.locator('tbody tr').nth(5).locator('td').allTextContents()).toEqual(['€ 257,60', '€ 100,00', '€ 24,50', '€ 333,10']);
      expect(await tb.locator('tfoot td').allTextContents()).toEqual(['€ 253,00', '€ 135,00', '€ 54,90', '€ 333,10']);
      const tk = kas.locator('table.saldi-tabel');
      // desktop: een maand zonder kasboekingen is een gewone rij met € 0,00
      expect(await tk.locator('tbody tr').nth(0).locator('td').allTextContents()).toEqual(['€ 20,00', '€ 0,00', '€ 0,00', '€ 20,00']);
      expect(await tk.locator('tbody tr').nth(2).locator('td').allTextContents()).toEqual(['€ 20,00', '€ 50,00', '€ 12,50', '€ 57,50']);
      expect(await tk.locator('tfoot td').allTextContents()).toEqual(['€ 20,00', '€ 50,00', '€ 12,50', '€ 57,50']);
    } else {
      await expect(blok.locator('table').first()).toBeHidden();
      const kaarten = bank.locator('.saldo-kaart');
      await expect(kaarten).toHaveCount(TOT + 1);
      await expect(kas.locator('.saldo-kaart')).toHaveCount(TOT + 1);
      await expect(kaarten.nth(0).locator('.s-maand')).toHaveText('Januari');
      expect(await kaarten.nth(0).locator('dt').allTextContents()).toEqual(['Beginsaldo', 'Bij', 'Af', 'Eindsaldo']);
      expect(await kaarten.nth(0).locator('dd').allTextContents()).toEqual(['€ 253,00', '€ 35,00', '€ 23,45', '€ 264,55']);
      expect(await kaarten.nth(0).locator('.s-maand').evaluate((e) => getComputedStyle(e).fontWeight)).toBe('600');
      // lege maand per rekening: één regel met het saldo rechts (O60)
      await expect(kaarten.nth(1)).toHaveText('Februari · geen bankboekingen€ 264,55');
      await expect(kas.locator('.saldo-kaart').nth(0)).toHaveText('Januari · geen kasboekingen€ 20,00');
      expect(await kas.locator('.saldo-kaart').nth(2).locator('dd').allTextContents()).toEqual(['€ 20,00', '€ 50,00', '€ 12,50', '€ 57,50']);
      await expect(kaarten.last().locator('.s-maand')).toHaveText(`Heel ${J}`);
      expect(await kaarten.last().locator('dd').allTextContents()).toEqual(['€ 253,00', '€ 135,00', '€ 54,90', '€ 333,10']);
      expect(await kas.locator('.saldo-kaart').last().locator('dd').allTextContents()).toEqual(['€ 20,00', '€ 50,00', '€ 12,50', '€ 57,50']);
      const r = await kaarten.nth(0).locator('dd').first().evaluate((e) => [getComputedStyle(e).fontVariantNumeric, e.getBoundingClientRect().right]);
      expect(r[0]).toContain('tabular-nums');
      // het bedrag breekt nooit af (O60)
      expect(await kas.locator('.saldo-kaart.leeg .n').first().evaluate((e) => getComputedStyle(e).whiteSpace)).toBe('nowrap');
    }
    // nergens één saldo van bank + kas samen (333,10 + 57,50 = 390,60; 264,55 + 20,00 = 284,55)
    await expect(blok).not.toContainText('390,60');
    await expect(blok).not.toContainText('284,55');
    expect(await geenHorizontaalScrollen(page)).toBe(true);
  });

  test('jaar zonder kasboekingen (O59): onder "Kas" alleen de zin met het saldo, zonder tabel of kaarten', async ({ page }) => {
    await open(page, `/beheer#overzicht/${J - 1}`, { rol: 'lezen' });
    const kas = overzicht(page).locator('.rekening-saldi[data-rekening="kas"]');
    await expect(kas.getByRole('heading', { level: 4 })).toHaveText('Kas');
    await expect(kas.locator('.saldo-geen-kas')).toHaveText(`Geen kasboekingen in ${J - 1}. Saldo kas het hele jaar: € 20,00`);
    await expect(kas.locator('table, .saldo-kaarten')).toHaveCount(0);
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

  test('jaar zonder boekingen: alleen de zin en beide beginsaldi, zonder controle en saldi (O17, O59)', async ({ page }) => {
    await open(page, `/beheer#overzicht/${J + 1}`);
    const p = overzicht(page);
    await expect(p.locator('.overzicht-leeg p')).toHaveText([`Nog geen boekingen in ${J + 1}.`, `Beginsaldo bank op 1 januari ${J + 1}: € 333,10`, `Beginsaldo kas op 1 januari ${J + 1}: € 57,50`]);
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
      // S3b: het jaar ervoor heeft alleen bankboekingen, dus één tabel (bank)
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
    // S3b: de banktabel; juni bij 100,00 + 12.345,67 + 15,00 (de ontvangst op 4200) = 12.460,67
    const tabel = overzicht(page).locator('.rekening-saldi[data-rekening="bank"] table.saldi-tabel');
    await expect(tabel).toBeVisible();
    await expect(tabel.locator('tbody tr').nth(5).locator('td').nth(1)).toHaveText('€ 12.460,67');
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
  // S3b (O61, O62): per rekening; eerst één saldo van bank en kas samen ("Beginsaldo 1 maart", "Totaal", O35-tekst
  // "Beginsaldo € … · Eindsaldo € …"); nu "bank"/"kas" in de labels en een lege maand met "Saldo bank" en "Saldo kas"
  test('beginsaldo bank en kas boven, Bij/Af/Eindsaldo per rekening onder; lege maand ≤ 120 px met de saldi per rekening; gelijk aan Overzicht', async ({ page }, info) => {
    if (MOBIEL.includes(info.project.name)) await page.setViewportSize({ width: 390, height: 844 });
    await open(page, '/beheer#boekingen');
    const p = boekingen(page);
    await expect(p.getByRole('heading', { level: 3 })).toHaveText(NAMEN.slice(0, TOT).reverse().map((n) => `${n} ${J}`));
    const maart = p.locator(`#bk-maand-${J}-03`).locator('..');
    const begin = maart.locator('.saldo-regel.begin');
    await expect(begin).toHaveText(['Beginsaldo bank 1 maart€ 264,55', 'Beginsaldo kas 1 maart€ 20,00']);
    // het beginsaldo staat boven de eerste boeking
    const eerste = smal(page) ? maart.locator('.lijst-kaarten li').first() : maart.locator('tbody tr').first();
    expect((await begin.last().boundingBox()).y).toBeLessThan((await eerste.boundingBox()).y);
    const eind = maart.locator('dl.maand-saldi .eind');
    await expect(eind).toHaveText(['Eindsaldo bank 31 maart€ 257,60', 'Eindsaldo kas 31 maart€ 57,50']);
    expect(await eind.first().evaluate((e) => getComputedStyle(e).fontWeight)).toBe('600');
    if (smal(page)) {
      await expect(maart.locator('dl.maand-saldi > div:visible dt')).toHaveText(['Bij bank', 'Af bank', 'Eindsaldo bank 31 maart', 'Bij kas', 'Af kas', 'Eindsaldo kas 31 maart']);
      await expect(maart.locator('dl.maand-saldi > div:visible dd')).toHaveText(['€ 0,00', '€ 6,95', '€ 257,60', '€ 50,00', '€ 12,50', '€ 57,50']);
      // twee groepjes met 8 px ertussen
      const [a, b] = await maart.locator('dl.maand-saldi').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()));
      expect(Math.round(b.top - a.bottom)).toBe(8);
    } else {
      await expect(maart.locator('tfoot th')).toHaveText(['Totaal bank', 'Totaal kas']);
      for (const th of await maart.locator('tfoot th').all()) await expect(th).toHaveAttribute('scope', 'row');
      expect(await maart.locator('tfoot td').allTextContents()).toEqual(['€ 0,00', '€ 6,95', '€ 50,00', '€ 12,50']);
      await expect(maart.locator('dl.maand-saldi > div:visible dt')).toHaveText(['Eindsaldo bank 31 maart', 'Eindsaldo kas 31 maart']);
      // de eindsaldoregels staan rechts op de tabelrand
      const t = await maart.locator('table').boundingBox();
      for (const dd of await eind.locator('dd').all()) {
        const e = await dd.boundingBox();
        expect(Math.abs((t.x + t.width) - (e.x + e.width))).toBeLessThan(2);
      }
      // S3b ronde 2: de twee eindsaldi staan onder elkaar uitgelijnd (bedragkolom even breed)
      const links = await eind.locator('dd').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
      expect(links[0]).toBe(links[1]);
    }
    // eindsaldo van een maand = beginsaldo van de volgende, per rekening (februari is leeg)
    const feb = p.locator(`#bk-maand-${J}-02`).locator('..');
    await expect(feb.locator('.maand-zin')).toHaveText('Geen boekingen in februari.');
    await expect(feb.locator('.saldo-regel')).toHaveText(['Saldo bank€ 264,55', 'Saldo kas€ 20,00']);
    await expect(feb.locator('table, .lijst-kaarten')).toHaveCount(0);
    if (MOBIEL.includes(info.project.name)) expect((await feb.boundingBox()).height, 'lege maand ≤ 120 px op 390 px (O62)').toBeLessThanOrEqual(120);
    await expect(p.locator(`#bk-maand-${J}-01`).locator('..').locator('.eind dd')).toHaveText(['€ 264,55', '€ 20,00']);
    await expect(p.locator(`#bk-maand-${J}-06`).locator('..').locator('.eind dd')).toHaveText(['€ 333,10', '€ 57,50']);
    // (dezelfde bedragen als Overzicht per maand en rekening: zie de test hierboven en tests/beheer-kas.test.js)
    // geen label "Verdeling klopt niet" of "Rubriek past niet" als alles klopt
    await expect(p.locator('.label-fout')).toHaveCount(0);
    expect(await geenHorizontaalScrollen(page)).toBe(true);
  });

  test('jaar zonder kasboekingen (O59, punt 2): alleen de bank, met "bank" in de labels', async ({ page }, info) => {
    if (MOBIEL.includes(info.project.name)) await page.setViewportSize({ width: 390, height: 844 });
    await open(page, `/beheer#boekingen/${J - 1}`, { rol: 'lezen' });
    const dec = boekingen(page).locator(`#bk-maand-${J - 1}-12`).locator('..');
    await expect(dec.locator('.saldo-regel.begin')).toHaveText(['Beginsaldo bank 1 december€ 265,00']);
    await expect(dec.locator('dl.maand-saldi .eind')).toHaveText(['Eindsaldo bank 31 december€ 253,00']);
    if (!smal(page)) await expect(dec.locator('tfoot th')).toHaveText(['Totaal bank']);
    else await expect(dec.locator('dl.maand-saldi > div:visible dt')).toHaveText(['Bij bank', 'Af bank', 'Eindsaldo bank 31 december']);
    const feb = boekingen(page).locator(`#bk-maand-${J - 1}-02`).locator('..');
    await expect(feb.locator('.saldo-regel')).toHaveText(['Saldo bank€ 200,00']);
    if (MOBIEL.includes(info.project.name)) expect((await feb.boundingBox()).height).toBeLessThanOrEqual(120);
    await expect(boekingen(page).locator('[data-rekening="kas"]')).toHaveCount(0);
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
