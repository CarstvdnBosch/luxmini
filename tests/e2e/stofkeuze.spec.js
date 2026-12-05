// Brief 2026-11-11-c7-stofkeuze (wens Carst 11 nov.), blokkerend: thema als keuzekaarten met de stoffoto's,
// "Een eigen stof" met een foto (alleen als bijlage in de mail) en/of een link. Er gaat nooit een echte mail weg:
// /api/contact loopt via de testmodus van scripts/serveer.mjs (header x-testmail: ok | fout).
import { test, expect, wachtOpRust } from './hulp.js';

const EIGEN = 'Een eigen stof of kleur';
// Walvis is uit het assortiment (brief 2026-11-14-walvis-uit-assortiment); negen stoffen erbij (brief 2026-12-05-fotos-stoffen-maten):
// raster 1 de prints en "Een eigen stof", raster 2 de effen stoffen (ontwerpcriterium O2)
const PRINTS = ['Giraf', 'Vos', 'Tulp', 'Wilde blaadjes', 'Framboos', 'Regenboog', 'Wilgentakjes', 'Blaadjes en bloemen', 'Natuurlijke bloem', 'Hondje', 'Schildpad'];
const EFFEN = ['Off white', 'Nude roze', 'Oud roze', 'Taupe', 'Cacao', 'Bruin'];
const THEMAS = [...PRINTS, ...EFFEN];
// een echt PNG-plaatje van 1 × 1 pixel (verzonnen)
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
// bijlage: 'ja' | 'nee' → de testserver laat het versturen mislukken als er (g)een foto als bijlage in de opgebouwde mail zit
const nepMail = (page, uitkomst, bijlage) => page.setExtraHTTPHeaders({ 'x-testmail': uitkomst, ...(bijlage ? { 'x-testmail-bijlage': bijlage } : {}) });
const blok = (page) => page.locator('.formulier .eigen-stof');

async function naarStoffen(page, pad = '/contact?onderwerp=kraamcadeaubox#formulier') {
  await page.goto(pad);
  await wachtOpRust(page);
  await page.locator('.stofkeuze').evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await page.waitForTimeout(50);
}
async function kies(page, waarde) {
  const r = page.locator(`input[name="box_thema"][value="${waarde}"]`);
  await r.evaluate(el => el.closest('label').scrollIntoView({ block: 'center', behavior: 'instant' }));
  await r.check({ force: true });
}

test('keuzekaarten: twee rasters zonder gaten en zonder horizontaal scrollen, naam 16 px en tikdoelen van 44 px (O2–O7)', async ({ page }, info) => {
  await naarStoffen(page);
  const breedte = page.viewportSize().width, smal = breedte <= 760;
  const m = await page.locator('.stofkeuze').evaluate(f => {
    const kaart = k => { const r = k.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: r.right, b: r.width, h: r.height, w: k.querySelector('input').value }; };
    const kaarten = [...f.querySelectorAll('.stof-kaarten > .stof-kaart')].map(kaart);
    const effen = [...f.querySelectorAll('.stof-effen-kaarten > .stof-effen')].map(kaart);
    const fotos = [...f.querySelectorAll('.stof-kaart img, .stof-effen img')].map(i => [i.getBoundingClientRect().width, i.getAttribute('alt'), i.getAttribute('loading'), +i.getAttribute('width')]);
    const namen = [...f.querySelectorAll('.stof-kaart-naam, .stof-kaart-regel, .stof-effen .kleur-naam')].map(n => parseFloat(getComputedStyle(n).fontSize));
    const stalen = [...f.querySelectorAll('.stof-effen .kleur-staal')].map(e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return [r.width, r.height, cs.borderRadius, cs.borderTopColor]; });
    const geen = f.querySelector('.stof-geen').getBoundingClientRect();
    const raster = f.querySelector('.stof-kaarten'), raster2 = f.querySelector('.stof-effen-kaarten');
    return { kaarten, effen, fotos, namen, stalen, geen: geen.height, rasterRechts: raster.getBoundingClientRect().right, raster2Rechts: raster2.getBoundingClientRect().right,
      top: f.getBoundingClientRect().top, onder: geen.bottom, eigenSpan: getComputedStyle(f.querySelector('.stof-eigen')).gridColumnEnd,
      rasterBreed: raster.scrollWidth > raster.clientWidth + 1 || raster2.scrollWidth > raster2.clientWidth + 1,
      pagina: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      legend: f.querySelector('legend').textContent.trim() };
  });
  expect(m.legend).toBe('Thema');
  expect(m.kaarten.map(k => k.w)).toEqual([...PRINTS, EIGEN]);
  expect(m.effen.map(k => k.w)).toEqual(EFFEN);
  expect(m.pagina, 'pagina scrolt horizontaal').toBe(false);
  expect(m.rasterBreed, 'raster scrolt horizontaal').toBe(false);
  expect(m.eigenSpan, 'O4: geen span bij "Een eigen stof"').toBe('auto');
  // O4: raster 1 6 / 4 / 3 kolommen, raster 2 3 / 3 / 2 kolommen; elke rij vol (de laatste kaart van elke rij op de rechterrand)
  const kol1 = breedte >= 901 ? 6 : breedte >= 761 ? 4 : 3, kol2 = smal ? 2 : 3;
  for (const [lijst, kol, rechts, naam] of [[m.kaarten, kol1, m.rasterRechts, 'raster 1'], [m.effen, kol2, m.raster2Rechts, 'raster 2']]) {
    const rijen = [...new Set(lijst.map(k => k.t))];
    expect(new Set(lijst.map(k => k.l)).size, `${naam}: ${kol} kolommen`).toBe(kol);
    expect(rijen.length, `${naam}: ${lijst.length / kol} volle rijen`).toBe(lijst.length / kol);
    for (const t of rijen) { const rij = lijst.filter(k => k.t === t); expect(rij.length, `${naam}: rij op ${t} is vol`).toBe(kol); expect(Math.abs(rij[kol - 1].r - rechts), `${naam}: rij op ${t} loopt tot de rechterrand`).toBeLessThanOrEqual(1); }
  }
  const eigen = m.kaarten[m.kaarten.length - 1];
  expect(Math.abs(eigen.b - m.kaarten[0].b), 'eigen stof even breed als een stofkaart').toBeLessThanOrEqual(0.5);
  if (smal) for (const [b] of m.fotos.slice(0, 11)) expect(b, 'stoffoto op mobiel minstens 80 px').toBeGreaterThanOrEqual(80);
  // O6: de themagroep (zonder het blok "Je eigen stof") is op 390 × 844 hooguit 1000 px en op 1440 × 900 hooguit 700 px hoog
  // (was: binnen één scherm van 844 px; de grens volgt uit het besluit van Carst om negen stoffen toe te voegen)
  if (breedte === 390) expect(m.onder - m.top, 'O6: themagroep op 390').toBeLessThanOrEqual(1000);
  if (breedte === 1440) expect(m.onder - m.top, 'O6: themagroep op 1440').toBeLessThanOrEqual(700);
  // stofkaarten max. 240 px en minstens 44 px hoog; stoffoto's nooit breder dan het bestand (O3)
  for (const k of [...m.kaarten, ...m.effen]) { expect(k.b).toBeLessThanOrEqual(smal ? 400 : (m.effen.includes(k) ? 520 : 240)); expect(k.h).toBeGreaterThanOrEqual(44); expect(k.b).toBeGreaterThanOrEqual(44); }
  for (const [b, alt, laden, w] of m.fotos) { expect(b).toBeLessThanOrEqual(Math.min(240, w)); expect(alt, 'stoffoto heeft alt=""').toBe(''); expect(laden).toBe('lazy'); }
  // O7: rond staal van 44 px met een rand van 1 px inkt 60 %
  for (const st of m.stalen) expect(st).toEqual([44, 44, '50%', 'rgba(32, 32, 32, 0.6)']);
  for (const g of m.namen) expect(g).toBeGreaterThanOrEqual(16);
  expect(m.geen).toBeGreaterThanOrEqual(44);
  // toegankelijke naam = stofnaam (O12)
  await expect(page.getByRole('radio', { name: 'Giraf', exact: true })).toHaveCount(1);
  await expect(page.getByRole('radio', { name: 'Off white', exact: true })).toHaveCount(1);
  await expect(page.getByRole('radio', { name: 'Natuurlijke bloem', exact: true })).toHaveCount(1);
  await expect(page.getByRole('radio', { name: 'Een eigen stof', exact: true })).toHaveCount(1);
  await expect(page.getByRole('radio', { name: 'Nog niet gekozen', exact: true })).toBeChecked();
  await info.attach('maten', { body: JSON.stringify(m, null, 2), contentType: 'application/json' });
});

test('effen stoffen: de vink staat zichtbaar midden op het staal bij elke stof, ook Off white (O7)', async ({ page }) => {
  await naarStoffen(page);
  for (const naam of EFFEN) {
    await kies(page, naam);
    const kaart = page.locator(`.stof-effen:has(input[value="${naam}"])`);
    await expect(kaart.locator('.keuze-vink')).toHaveCSS('opacity', '1');
    await expect(kaart.locator('.keuze-vink')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    const [v, st] = await kaart.evaluate(k => [k.querySelector('.keuze-vink').getBoundingClientRect(), k.querySelector('.kleur-staal').getBoundingClientRect()].map(r => [r.left + r.width / 2, r.top + r.height / 2]));
    expect(Math.abs(v[0] - st[0]) + Math.abs(v[1] - st[1]), `${naam}: vink midden op het staal`).toBeLessThanOrEqual(1);
    const naamR = await kaart.evaluate(k => k.querySelector('.kleur-naam').getBoundingClientRect().left - k.querySelector('.kleur-staal').getBoundingClientRect().right);
    expect(naamR, `${naam}: naam rechts van het staal`).toBeGreaterThan(0);
  }
});

test('themanamen blijven binnen hun kaart op 320, 360 en 390 px (ontwerpgate ronde 1)', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobiel', 'smalle telefoons: één project is genoeg');
  for (const breedte of [320, 360, 390]) {
    await page.setViewportSize({ width: breedte, height: 844 });
    await naarStoffen(page);
    const te = await page.locator('.stofkeuze').evaluate(f => [...f.querySelectorAll('.stof-kaart-naam, .stof-effen .kleur-naam')]
      .filter(n => n.scrollWidth > n.clientWidth || n.getBoundingClientRect().right > n.closest('.keuze-kaart').getBoundingClientRect().right + 0.5)
      .map(n => [n.textContent, n.scrollWidth, n.clientWidth]));
    expect(te, `namen buiten hun kaart op ${breedte} px`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1), `horizontaal scrollen op ${breedte} px`).toBe(false);
  }
});

test('gekozen kaart: inktrand en vink; "Nog niet gekozen" standaard en opnieuw te kiezen (O5, O7)', async ({ page }) => {
  await naarStoffen(page);
  await expect(page.locator('input[name="box_thema"]:checked')).toHaveValue('');
  await kies(page, 'Vos');
  const kaart = page.locator('.stof-kaart:has(input[value="Vos"])');
  await expect(kaart.locator('.keuze-rand')).toHaveCSS('border-top-color', 'rgb(32, 32, 32)');
  await expect(kaart.locator('.keuze-vink')).toHaveCSS('opacity', '1');
  await expect(page.locator('.stof-kaart:has(input[value="Giraf"]) .keuze-vink')).toHaveCSS('opacity', '0');
  await kies(page, '');
  await expect(page.locator('input[name="box_thema"][value=""]')).toBeChecked();
  await expect(kaart.locator('.keuze-vink')).toHaveCSS('opacity', '0');
});

test('blok "Je eigen stof" alleen bij een eigen stof, zonder vervagen bij minder beweging (O8, O14)', async ({ page }) => {
  await naarStoffen(page);
  await expect(blok(page)).toBeHidden();
  await kies(page, EIGEN);
  await expect(blok(page)).toBeVisible();
  expect(await blok(page).locator('legend').evaluate(l => l.innerText.trim())).toBe('Je eigen stof (optioneel)');
  await expect(blok(page)).toHaveCSS('animation-name', 'none');
  await expect(page.getByLabel('Foto van de stof')).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp,image/heic');
  // type=text met inputmode=url: zonder JavaScript houdt de browser een (verborgen) link nooit tegen; de Worker controleert (controle ronde 1)
  const linkVeld = page.getByLabel('Link naar de stof (bijvoorbeeld een webshop)');
  await expect(linkVeld).toHaveAttribute('type', 'text');
  await expect(linkVeld).toHaveAttribute('inputmode', 'url');
  await expect(linkVeld).toHaveAttribute('autocomplete', 'url');
  const uitleg = page.locator('#stof-foto-uitleg');
  await expect(uitleg).toContainText('Je foto gaat alleen als bijlage mee in de mail aan Carien en wordt niet bewaard.');
  await expect(uitleg).toHaveCSS('font-size', '16px');
  // bestandsknop (O9, ontwerpgate ronde 1): het label "Kies een foto" is de knop (≥ 44 px, serif 16 px); het echte veld is alleen
  // visueel verborgen (niet display:none, focusbaar) en de focus is op de knop te zien
  const knop = blok(page).locator('.eigen-foto-knop');
  await expect(knop).toHaveText('Kies een foto');
  const km = await knop.evaluate(k => { const r = k.getBoundingClientRect(), c = getComputedStyle(k); return [r.height, c.fontSize, c.textTransform]; });
  expect(km[0]).toBeGreaterThanOrEqual(44); expect(km[1]).toBe('16px'); expect(km[2]).toBe('none');
  const veldFoto = page.locator('input[name="stof_foto"]');
  expect(await veldFoto.evaluate(i => getComputedStyle(i).display !== 'none' && getComputedStyle(i).visibility !== 'hidden' && i.tabIndex >= 0)).toBe(true);
  await veldFoto.focus();
  await expect(veldFoto).toBeFocused();
  // de regel onder "Een eigen stof"
  await expect(page.locator('#stof-eigen-regel')).toHaveText('Foto of link');
  // brief 2026-12-05-fotos-stoffen-maten (ontwerprichting 3): het blok direct onder raster 1 (opent onder de gekozen tegel),
  // daarna raster 2 met de effen stoffen en als laatste "Nog niet gekozen" (was: "Nog niet gekozen" direct onder het raster)
  const volgorde = await page.locator('.stofkeuze').evaluate(f => [...f.children].filter(e => e.tagName !== 'LEGEND').map(e => e.className.split(' ').find(c => ['stof-kaarten', 'eigen-stof', 'stof-effen-kaarten', 'stof-geen'].includes(c))));
  expect(volgorde).toEqual(['stof-kaarten', 'eigen-stof', 'stof-effen-kaarten', 'stof-geen']);
  // meldingen: maximaal ca. 60 tekens breed
  for (const id of ['#stof-foto-uitleg', '#stof-foto-fout']) expect(await page.locator(id).evaluate(e => getComputedStyle(e).maxWidth)).not.toBe('none');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1), 'horizontaal scrollen met het blok open').toBe(false);
  await kies(page, 'Giraf');
  await expect(blok(page)).toBeHidden();
});

test('vooraf invullen: ?thema=giraf, ?thema=eigen (blok open) en onbekend; focus springt niet (O13)', async ({ page }) => {
  await naarStoffen(page, '/contact?onderwerp=kraamcadeaubox&thema=giraf#formulier');
  await expect(page.locator('input[name="box_thema"][value="Giraf"]')).toBeChecked();
  await expect(blok(page)).toBeHidden();
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await naarStoffen(page, '/contact?onderwerp=kraamcadeaubox&thema=eigen#formulier');
  await expect(page.locator(`input[name="box_thema"][value="${EIGEN}"]`)).toBeChecked();
  await expect(blok(page)).toBeVisible();
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await naarStoffen(page, '/contact?onderwerp=kraamcadeaubox&thema=onzin#formulier');
  await expect(page.locator('input[name="box_thema"][value=""]')).toBeChecked();
  await expect(blok(page)).toBeHidden();
});

// Brief 2026-11-14-walvis-uit-assortiment, criterium 5: Walvis is uit het assortiment; ?thema=walvis zet geen thema
test('vooraf invullen: ?thema=walvis geeft "Nog niet gekozen" en er is geen kaart Walvis', async ({ page }) => {
  await naarStoffen(page, '/contact?onderwerp=kraamcadeaubox&thema=walvis#formulier');
  await expect(page.locator('input[name="box_thema"][value="Walvis"]')).toHaveCount(0);
  await expect(page.locator('input[name="box_thema"]:checked')).toHaveValue('');
  await expect(page.getByRole('radio', { name: 'Nog niet gekozen', exact: true })).toBeChecked();
  await expect(blok(page)).toBeHidden();
});

// Ontwerpcriterium O4 (brief 2026-12-05-fotos-stoffen-maten; was: vijf kolommen met de eigen stof over kolom 4–5, brief 2026-11-14):
// raster 1 heeft 6 kolommen vanaf 901 px en 4 op 761–900 px, elke rij vol; de eigen stof is de twaalfde, even grote tegel
test('stofkaarten op 768, 900, 901 en 1280 px: 4 of 6 kolommen, volle rijen, eigen stof als twaalfde tegel', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'breedtes worden hier zelf gezet');
  for (const breedte of [768, 900, 901, 1280]) {
    await page.setViewportSize({ width: breedte, height: 900 });
    await naarStoffen(page);
    const m = await page.locator('.stof-kaarten').evaluate(r => {
      const rr = r.getBoundingClientRect();
      const k = [...r.querySelectorAll('.stof-kaart')].map(e => { const b = e.getBoundingClientRect(); return [Math.round(b.top), b.left, b.right, b.width]; });
      return { kolommen: getComputedStyle(r).gridTemplateColumns.split(' ').length, k, rechts: rr.right, eigenKolom: getComputedStyle(r.querySelector('.stof-eigen')).gridColumnEnd };
    });
    const kol = breedte >= 901 ? 6 : 4;
    expect(m.kolommen, `${breedte}: ${kol} kolommen`).toBe(kol);
    expect(m.k.length).toBe(12);
    expect(new Set(m.k.map(x => x[0])).size, `${breedte}: ${12 / kol} rijen`).toBe(12 / kol);
    expect(m.eigenKolom, `${breedte}: geen span`).toBe('auto');
    for (let n = kol - 1; n < 12; n += kol) expect(Math.abs(m.k[n][2] - m.rechts), `${breedte}: rij ${(n + 1) / kol} tot de rechterrand`).toBeLessThanOrEqual(1);
    expect(Math.abs(m.k[11][3] - m.k[0][3]), `${breedte}: eigen stof even breed als een stof`).toBeLessThanOrEqual(0.5);
    // de tekening is even breed als een stoffoto in die rij
    const t = await page.evaluate(() => [document.querySelector('.stof-eigen-tekening').getBoundingClientRect().width, document.querySelectorAll('.stof-kaart img')[5].getBoundingClientRect().width]);
    expect(Math.abs(t[0] - t[1]), `${breedte}: tekening even breed als een stoffoto (${t})`).toBeLessThanOrEqual(1);
  }
});

async function vulVerplicht(page) {
  await page.locator('textarea[name="bericht"]').fill('Graag een box met deze stof');
  await page.locator('input[name="naam"]').fill('Test Persoon');
  await page.locator('input[name="email"]').fill('test@voorbeeld.test');
}

test('upload: miniatuur, naam en "Verwijderen" (focus terug); met de foto naar /bedankt (multipart) (O9)', async ({ page }) => {
  let type = null;
  page.on('request', r => { if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/contact') type = r.headers()['content-type']; });
  await nepMail(page, 'ok', 'ja'); // /bedankt alleen als de foto (geldig, PNG) als bijlage in de mail zit
  await naarStoffen(page, '/contact?onderwerp=kraamcadeaubox&thema=eigen#formulier');
  const veld = page.locator('input[name="stof_foto"]');
  await veld.setInputFiles({ name: 'Mijn stof.png', mimeType: 'image/png', buffer: PNG });
  const voorbeeld = page.locator('.eigen-voorbeeld');
  await expect(voorbeeld).toBeVisible();
  await expect(voorbeeld.locator('.eigen-voorbeeld-naam')).toHaveText('Mijn stof.png');
  const mini = await voorbeeld.locator('img').evaluate(i => [i.getBoundingClientRect().width, i.getAttribute('alt')]);
  expect(mini[0]).toBeLessThanOrEqual(72); expect(mini[1]).toBe('');
  const weg = voorbeeld.locator('button.eigen-weg');
  const maat = await weg.evaluate(b => [b.getBoundingClientRect().width, b.getBoundingClientRect().height]);
  expect(Math.min(...maat)).toBeGreaterThanOrEqual(44);
  await weg.click();
  await expect(voorbeeld).toHaveCount(0);
  await expect(veld).toBeFocused();
  expect(await veld.evaluate(i => i.files.length)).toBe(0);
  // opnieuw kiezen en versturen
  await veld.setInputFiles({ name: 'Mijn stof.png', mimeType: 'image/png', buffer: PNG });
  await page.locator('input[name="stof_link"]').fill('https://stof.test/giraf');
  await vulVerplicht(page);
  await page.locator('button.verstuur').click();
  await expect(page).toHaveURL(/\/bedankt$/);
  expect(type).toContain('multipart/form-data');
});

test('na "Verwijderen" en bij een ander thema gaat er geen bijlage mee', async ({ page }) => {
  await nepMail(page, 'ok', 'nee'); // /bedankt alleen als er geen bijlage in de mail zit
  await naarStoffen(page, '/contact?onderwerp=kraamcadeaubox&thema=eigen#formulier');
  await page.locator('input[name="stof_foto"]').setInputFiles({ name: 'stof.png', mimeType: 'image/png', buffer: PNG });
  await kies(page, 'Vos');
  await vulVerplicht(page);
  await page.locator('button.verstuur').click();
  await expect(page).toHaveURL(/\/bedankt$/);
});

test('upload met versturen mislukt: velden en foto blijven staan, melding "versturen"', async ({ page }) => {
  await nepMail(page, 'fout');
  await naarStoffen(page, '/contact?onderwerp=kraamcadeaubox&thema=eigen#formulier');
  await page.locator('input[name="stof_foto"]').setInputFiles({ name: 'stof.png', mimeType: 'image/png', buffer: PNG });
  await vulVerplicht(page);
  await page.locator('button.verstuur').click();
  await expect(page.locator('.formulier .melding.fout')).toContainText('Dat ligt niet aan jou');
  await expect(page.locator(`input[name="box_thema"][value="${EIGEN}"]`)).toBeChecked();
  expect(await page.locator('input[name="stof_foto"]').evaluate(i => i.files.length)).toBe(1);
  await expect(page.locator('input[name="naam"]')).toHaveValue('Test Persoon');
});

test('meldingen: te groot, geen foto en een link zonder https:// — "Let op:", aria-live, bestand gaat niet mee (O10)', async ({ page }) => {
  await naarStoffen(page, '/contact?onderwerp=kraamcadeaubox&thema=eigen#formulier');
  const veld = page.locator('input[name="stof_foto"]');
  const fout = page.locator('#stof-foto-fout');
  await expect(fout).toHaveAttribute('aria-live', 'polite');
  await expect(veld).toHaveAttribute('aria-describedby', /stof-foto-fout/);
  const groot = Buffer.alloc(5 * 1024 * 1024 + 1); PNG.copy(groot);
  await veld.setInputFiles({ name: 'groot.png', mimeType: 'image/png', buffer: groot });
  await expect(fout).toHaveText('Let op: deze foto is groter dan 5 MB. Kies een kleinere foto.', { timeout: 1000 });
  await expect(fout).toHaveCSS('font-size', '16px');
  expect(await veld.evaluate(i => i.files.length), 'te grote foto gaat niet mee').toBe(0);
  await expect(page.locator('.eigen-voorbeeld')).toHaveCount(0);
  await veld.setInputFiles({ name: 'brief.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7 verzonnen') });
  await expect(fout).toHaveText('Let op: dit is geen foto. Kies een JPG, PNG of HEIC.', { timeout: 1000 });
  expect(await veld.evaluate(i => i.files.length)).toBe(0);
  await veld.setInputFiles({ name: 'stof.png', mimeType: 'image/png', buffer: PNG });
  await expect(fout).toHaveText('');
  // link
  const link = page.locator('input[name="stof_link"]');
  await expect(link).toHaveAttribute('aria-describedby', 'stof-link-fout');
  await link.fill('www.stof.test');
  await link.blur();
  await expect(page.locator('#stof-link-fout')).toHaveText('Let op: begin de link met https://');
  // versturen wordt tegengehouden zolang de link niet klopt
  let verstuurd = false;
  page.on('request', r => { if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/contact') verstuurd = true; });
  await vulVerplicht(page);
  await page.locator('button.verstuur').click();
  await page.waitForTimeout(300);
  expect(verstuurd).toBe(false);
  await link.fill('https://www.stof.test/vos');
  await expect(page.locator('#stof-link-fout')).toHaveText('');
  // een ongeldige link bij een ander thema blokkeert niets (het veld is dan verborgen)
  await link.fill('www.stof.test');
  await kies(page, 'Giraf');
  expect(await link.evaluate(i => i.disabled || i.checkValidity()), 'verborgen linkveld blokkeert het versturen').toBe(true);
  expect(await page.locator('form.formulier').evaluate(f => f.checkValidity())).toBe(true);
});

test('foutpagina reden=foto en reden=link tonen een passende melding', async ({ page }) => {
  await page.goto('/contact?verzonden=fout&reden=foto#formulier');
  await expect(page.locator('.formulier .melding.fout')).toContainText('De foto van je stof kon niet mee.');
  await page.goto('/contact?verzonden=fout&reden=link#formulier');
  await expect(page.locator('.formulier .melding.fout')).toContainText('Begin de link met https://');
});

test.describe('zonder JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('gewone POST (multipart) met foto naar /bedankt; geen foto → reden=foto', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'één keer is genoeg');
    await nepMail(page, 'ok', 'ja');
    await page.goto('/contact#formulier');
    await expect(blok(page)).toBeHidden(); // CSS :has werkt ook zonder JavaScript
    await page.locator(`input[name="box_thema"][value="${EIGEN}"]`).check({ force: true });
    await expect(blok(page)).toBeVisible();
    await page.locator('input[name="stof_foto"]').setInputFiles({ name: 'stof.png', mimeType: 'image/png', buffer: PNG });
    await vulVerplicht(page);
    await page.locator('button.verstuur').click();
    await expect(page).toHaveURL(/\/bedankt$/);
    await page.goto('/contact#formulier');
    await page.locator(`input[name="box_thema"][value="${EIGEN}"]`).check({ force: true });
    await page.locator('input[name="stof_foto"]').setInputFiles({ name: 'stof.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('%PDF-1.7 verzonnen') });
    await vulVerplicht(page);
    await page.locator('button.verstuur').click();
    await expect(page).toHaveURL(/\/contact\?verzonden=fout&reden=foto#formulier$/);
  });

  test('bestandsveld zonder JavaScript: de gewone weergave van de browser (met de gekozen naam), geen losse knop', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'één keer is genoeg');
    await page.goto('/contact#formulier');
    await page.locator(`input[name="box_thema"][value="${EIGEN}"]`).check({ force: true });
    await expect(page.locator('.eigen-foto-knop')).toBeHidden();
    const h = await page.locator('input[name="stof_foto"]').evaluate(i => i.getBoundingClientRect().height);
    expect(h, 'echte bestandsknop zichtbaar en 44 px').toBeGreaterThanOrEqual(44);
  });

  test('een ongeldige link bij een eigen stof blokkeert niet na wisselen van thema; de Worker krijgt het (controle ronde 1)', async ({ page }) => {
    await nepMail(page, 'ok');
    await page.goto('/contact?onderwerp=kraamcadeaubox#formulier');
    await page.locator('select[name="onderwerp"]').selectOption('Kraamcadeaubox');
    await page.locator(`input[name="box_thema"][value="${EIGEN}"]`).check({ force: true });
    await page.locator('input[name="stof_link"]').fill('www.stof.nl');
    await page.locator('input[name="box_thema"][value="Giraf"]').check({ force: true });
    await expect(blok(page)).toBeHidden();
    await vulVerplicht(page);
    expect(await page.locator('form.formulier').evaluate(f => f.checkValidity()), 'de browser houdt het formulier niet tegen').toBe(true);
    await page.locator('button.verstuur').click();
    await expect(page).toHaveURL(/\/bedankt$/);
  });

  test('een ongeldige link bij een eigen stof: de browser laat hem door, de Worker stuurt terug met reden=link', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'één keer is genoeg');
    await nepMail(page, 'ok');
    await page.goto('/contact#formulier');
    await page.locator('select[name="onderwerp"]').selectOption('Kraamcadeaubox');
    await page.locator(`input[name="box_thema"][value="${EIGEN}"]`).check({ force: true });
    await page.locator('input[name="stof_link"]').fill('www.stof.nl');
    await vulVerplicht(page);
    await page.locator('button.verstuur').click();
    await expect(page).toHaveURL(/\/contact\?verzonden=fout&reden=link#formulier$/);
  });
});
