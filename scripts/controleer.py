"""
LUX mini — automatische controle van de website.

Gebruik:  python3 scripts/controleer.py
Vereist:  pip install playwright  &&  playwright install chromium

Wat het doet:
  - opent elke pagina op desktop (1440 px) en mobiel (390 px), en controleert
    horizontaal scrollen ook op tablet (768 px); de intro wordt overgeslagen
    via sessionStorage (lux-intro-gezien)
  - controleert (bij minder beweging, 1440/768/390) dat laag en balk na een
    #contact-link en na End op Contact staan (ontwerpcriterium 12)
  - controleert de prijskaarten van de kraamcadeaubox (prijzen, producten,
    vinkjes en aantallen)
  - controleert "Zo werkt het" op de kraamcadeaubox: één <ol> met drie
    stappen, de juiste koppen en geen horizontaal scrollen (1440/768/390)
  - controleert de tabbladen in Personaliseren (klik wisselt foto en kop
    binnen 1,5 s, aanwijzen niet)
  - controleert in public/_headers dat CSS en JS niet lang gecachet worden
    zonder hercontrole
  - brief homepage mobiel zoals Stock (2026-11-07): hero op mobiel (360–430 px en
    telefoons liggend) drie foto's met de kop eronder, quote binnen de marges;
    tablet (768, 1024) zes foto's met minstens 12 px tussen kop en foto
  - brief homepage zoals Stock (2026-11-06): homepage hero, 001 Producten
    (drieluik: drie kolommen, producttekst, één pijl-link en één tabstop per
    kolom, foto boven de tekst op touch-tablets en op mobiel de tekst wit op de foto
    als achtergrond (brief 2026-11-14-homepage-mobiel-stock), bij aanwijzen witte tekst met 4,5:1 op
    de foto (Babynest net zo vol als de andere twee), koppen binnen de kolom op 1025/1280/1440),
    002 Technieken (vier links, diepe tint bij aanwijzen, kaarten op touch-tablets, op mobiel vier lookbook-panelen met tabjes),
    003 Inspiratie (grote foto, witte tekst 4,5:1 op de sluier, #contact),
    004 Instagram; LET OP's (tijdelijke foto's, babynestfoto; douchehandschoen met foto, 5 dec.;
    goedgekeurde teksten en formuliervelden juist zonder LET OP, Carst 14 nov.); prijskaarten en contactlinks met ?onderwerp=;
    formulier met groepen per onderwerp; Kraamcadeauboxen (volgorde,
    acht thema's twee kolommen breed in sets van vier/twee, statementfoto direct
    na de intro; geen "walvis" meer in public/ en src/); Prematuurkleding en Babynest (kop, foto, 002 Prijs: zin
    (Babynest met LET OP) en pijl-link naar het formulier, oud prijsblok als commentaar met
    LET OP, Zo werkt het, contact; foto na hooguit één keer scrollen);
    navigatie met zes items op één regel vanaf 1280 px (daaronder de burger),
    aria-current, menu met subitems, tikdoelen 44 px op touch; _redirects
    (ook /portfolio -> /inspiratie), sitemap en canonicals; contactmomenten
    (buiten contact.html geen WhatsApp, telefoon of mail in de inhoud; wel
    in het menu en in de footer van elke pagina);
    Werkwijze (kop, Hoe ik werk-tabs, slider, Wat ik maak, geen dubbele of
    lege onderdelen); Inspiratie (vier projecttegels, kleuren, één link per
    tegel, aanwijzen) en de vier projectpagina's (uitleg met LET OP, foto's niet
    bijgesneden of vergroot, links, volgend project; brief 2026-11-15); Contact (kop, formulier,
    foutmelding); de balk met het juiste label, zonder JavaScript en bij
    minder beweging; pijl-links 44 px, data-labels en geen horizontaal
    scrollen op 390, 768 en 1440 px
  - maakt screenshots per schermhoogte in scripts/screenshots/
    (<pagina>-<schermmaat>-01.png, -02.png …; max. 8 per pagina en schermmaat, het laatste
    scherm (onderkant) altijd erbij),
    zodat de vaste kleurlaag per scherm de kleur van de sectie in beeld heeft
  - controleert kapotte links en afbeeldingen, ontbrekende alt-teksten,
    horizontaal scrollen op mobiel, JavaScript-fouten en of de
    interacties werken (hero-sets wisselen per schermhelft of met een tik,
    hover-lijst met muis, kaarten op touch)
Exitcode 1 als er fouten zijn, zodat een agent of CI het ziet.
"""
import os, sys, pathlib, re, threading, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright

PROJECT = pathlib.Path(__file__).resolve().parent.parent
ROOT = PROJECT / "public"          # de pagina's die online gaan
SHOTS = PROJECT / "scripts" / "screenshots"
# Inspiratie als projecten (brief 2026-11-15-inspiratie-projecten): vier projectpagina's
PROJECTPAGINAS = ["inspiratie-kleding.html", "inspiratie-knuffels-en-babynest.html", "inspiratie-siliconen-en-hangers.html", "inspiratie-kraamcadeauboxen.html"]
PAGINAS = ["index.html", "werkwijze.html", "kraamcadeauboxen.html", "prematuurkleding.html", "babynest.html", "inspiratie.html", "contact.html", "privacy.html", "bedankt.html", "404.html"] + PROJECTPAGINAS
HOOFDPAGINAS = ["index.html", "werkwijze.html", "kraamcadeauboxen.html", "prematuurkleding.html", "babynest.html", "inspiratie.html", "contact.html"] + PROJECTPAGINAS
OUDE_PAGINAS = ["producten.html", "over.html", "kraamcadeaubox.html", "portfolio.html"]
SCHERMEN = {"desktop": (1440, 900), "mobiel": (390, 844)}
MAX_SCREENSHOTS = 8   # per pagina en schermmaat (besluit 7 nov.: artefact klein houden)
SCREENSHOT_OVERLAP = 100  # px: hoogte van de vaste balk plus marge, zoals scripts/schermafdrukken.py

def screenshots_per_scherm(page, pagina, naam):
    """Schermvullende screenshots van boven naar beneden, één per schermhoogte (zoals
    scripts/schermafdrukken.py). Geen opname over de hele pagina: daarop staat de vaste
    kleurlaag (.achtergrond) maar één keer, in de kleur van de sectie bovenaan."""
    hoogte_scherm = page.viewport_size["height"]
    hoogte = page.evaluate("document.documentElement.scrollHeight")
    terug = page.evaluate("window.scrollY")
    posities = list(range(0, hoogte, hoogte_scherm - SCREENSHOT_OVERLAP))
    if len(posities) > MAX_SCREENSHOTS:  # te lang: de eerste schermen plus altijd het laatste (onderkant en footer)
        posities = posities[:MAX_SCREENSHOTS - 1] + [max(0, hoogte - hoogte_scherm)]
    for nr, y in enumerate(posities, start=1):
        page.evaluate(f"window.scrollTo({{ top: {y}, behavior: 'instant' }})")
        page.wait_for_timeout(1300)  # kleurlaag en balk laten bijkomen (overgangen tot 1,2 s)
        page.screenshot(path=str(SHOTS / f"{pagina.replace('.html', '')}-{naam}-{nr:02d}.png"))
    page.evaluate(f"window.scrollTo({{ top: {terug}, behavior: 'instant' }})")

fouten, waarschuwingen = [], []

class StilleHandler(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

# Een kleine lokale webserver, zodat absolute paden (/assets/...) werken, zoals op Cloudflare
_server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(StilleHandler, directory=str(ROOT)))
threading.Thread(target=_server.serve_forever, daemon=True).start()

def url(p):
    return f"http://127.0.0.1:{_server.server_address[1]}/{p}"

def doelbestand(href, pagina):
    """Het bestand in public/ waar een interne link naartoe gaat (None als het niet bestaat).
    Schone adressen (/werkwijze) gaan naar werkwijze.html, zoals op Cloudflare (auto-trailing-slash)."""
    pad = href.split("#")[0].split("?")[0]
    if pad == "":
        return ROOT / pagina
    doel = ROOT / pad.lstrip("/") if pad.startswith("/") else (ROOT / pagina).parent / pad
    if doel.is_dir():
        doel = doel / "index.html"
    if not doel.exists() and doel.suffix == "" and doel.with_suffix(".html").exists():
        doel = doel.with_suffix(".html")
    return doel if doel.exists() else None

def bestaat(href, pagina):
    if href.startswith(("http", "mailto:", "tel:", "/api/")) or href == "":
        return True
    doel = doelbestand(href, pagina)
    if doel is None:
        return False
    # het anker moet op de doelpagina bestaan (criterium 35 van de brief navigatie-paginas)
    if "#" in href and doel.suffix == ".html":
        anker = href.split("#", 1)[1]
        if anker and not re.search(r'\bid="' + re.escape(anker) + '"', doel.read_text(encoding="utf-8")):
            return False
    return True

CONTACT_SCHERMEN = {"desktop": (1440, 900, False), "tablet": (768, 1024, True), "mobiel": (390, 844, True)}

# Leest de kleur van de laag, de verwachte kleur van #contact (genormaliseerd naar rgb) en het balklabel
STAND_CONTACT = """() => {
  const norm = k => { const d = document.createElement('div'); d.style.backgroundColor = k; document.body.appendChild(d);
    const c = getComputedStyle(d).backgroundColor; d.remove(); return c; };
  const laag = document.querySelector('.achtergrond');
  const contact = document.querySelector('#contact');
  return [laag ? getComputedStyle(laag).backgroundColor : null,
          contact ? norm(contact.getAttribute('data-achtergrond') || '') : null,
          (document.querySelector('.balk .sectie-label') || {}).textContent || ''];
}"""

def controleer_contact(browser):
    """Ontwerpcriterium 12: na een #contact-link of End kleurt de laag naar #contact en toont de balk Contact."""
    for naam, (b, h, touch) in CONTACT_SCHERMEN.items():
        ctx = browser.new_context(viewport={"width": b, "height": h}, has_touch=touch, is_mobile=touch, reduced_motion="reduce")
        ctx.add_init_script("try { sessionStorage.setItem('lux-intro-gezien', '1'); } catch (e) {}")
        for pagina in ["index.html", "werkwijze.html", "kraamcadeauboxen.html", "prematuurkleding.html", "babynest.html", "inspiratie.html", "inspiratie-kleding.html"]:
            for manier in ["link", "end"]:
                page = ctx.new_page()
                page.goto(url(pagina), wait_until="load")
                page.wait_for_timeout(400)
                tag = f"{pagina} [{naam}, minder beweging, {manier}]"
                if manier == "link":
                    # een tik op een link naar #contact (bijv. een oude link /#contact of de balk)
                    page.evaluate("""() => { const a = document.createElement('a'); a.href = '#contact'; a.textContent = 'x';
                      a.style.cssText = 'position:fixed;left:0;bottom:0;'; document.body.appendChild(a); a.click(); a.remove(); }""")
                else:
                    page.keyboard.press("End")
                page.wait_for_timeout(1200)
                if manier == "link" and naam == "mobiel" and pagina != "index.html":
                    # kop van het contactblok en de link naar het formulier zonder verder scrollen in beeld
                    # (was: WhatsApp; alle contactmomenten leiden nu naar het formulier, wens Carst 5 nov.)
                    zicht = page.evaluate("""() => ['#contact h2', '#contact a.pijl[href^="contact.html"][href$="#formulier"]'].map(s => {
                      const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })""")
                    if not all(zicht):
                        fouten.append(f"{tag}: na de link naar #contact staan kop en 'Stuur Carien een bericht' niet samen in beeld ({zicht})")
                if pagina == "index.html":
                    # brief 2026-11-06: geen contactblok meer; #contact is een anker in 003 Inspiratie (bij "Stuur Carien een bericht"),
                    # End toont het laatste blok (004 Instagram)
                    label = page.evaluate("() => (document.querySelector('.balk .sectie-label') || {}).textContent || ''")
                    verwacht_label = "Inspiratie" if manier == "link" else "Instagram"
                    if verwacht_label not in " ".join(label.split()):
                        fouten.append(f"{tag}: balk toont '{label.strip()}' in plaats van {verwacht_label}")
                    if manier == "link":
                        zicht = page.evaluate("""() => { const a = document.querySelector('#inspiratie a.pijl[href="contact.html#formulier"]'); if (!a) return false;
                          const r = a.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }""")
                        if not zicht:
                            fouten.append(f"{tag}: na de link naar #contact staat 'Stuur Carien een bericht' niet in beeld")
                    page.close()
                    continue
                laag, verwacht, label = page.evaluate(STAND_CONTACT)
                if laag is None or verwacht is None:
                    fouten.append(f"{tag}: .achtergrond of #contact ontbreekt")
                elif laag != verwacht:
                    fouten.append(f"{tag}: laag is {laag}, verwacht {verwacht} (kleur van #contact)")
                if "Contact" not in label:
                    fouten.append(f"{tag}: balk toont '{label.strip()}' in plaats van Contact")
                page.close()
        ctx.close()

# Prijstabel kraamcadeaubox: gegevens volgens CLAUDE.md en docs/ontwerp/bron/prijstabel-oude-site.png
PRIJZEN = ["€ 35", "€ 50", "€ 65", "€ 80"]
PRODUCTEN = {"Knuffel": 1, "Swaddle": 1, "Broekje": 1, "Sjaaltje": 2, "Shirtje": 3, "Douchehandschoen": 3, "Bijtring of speenkoord": 4}  # vanaf welk formaat (bijtring of speenkoord: wens Carien 11 nov.)
AANTALLEN = ["3", "4", "6", "7"]

LEES_PRIJSTABEL = """() => {
  const schoon = s => s.replace(/\\u00a0/g, ' ').replace(/\\u00ad/g, '').replace(/\\s+/g, ' ').trim();
  const kaarten = [...document.querySelectorAll('#formaten .formaten > li.formaat')];
  if (!kaarten.length) return null;
  return kaarten.map(k => [schoon((k.querySelector('.formaat-prijs') || {}).textContent || ''),
    schoon((k.querySelector('.formaat-aantal') || {}).textContent || ''),
    [...k.querySelectorAll('.formaat-lijst > li')].map(li => schoon(li.textContent)),
    (k.querySelector('a.pijl') || {}).getAttribute ? k.querySelector('a.pijl').getAttribute('href') : '']);
}"""

def controleer_prijstabel(browser):
    """Prijskaarten kraamcadeaubox: vier kaarten, juiste prijzen, aantallen en inhoud (opgeteld) en een link naar het formulier."""
    tag = "kraamcadeauboxen.html [prijskaarten]"
    page = browser.new_page()
    page.goto(url("kraamcadeauboxen.html"), wait_until="load")
    stand = page.evaluate(LEES_PRIJSTABEL)
    page.close()
    if stand is None:
        fouten.append(f"{tag}: #formaten bevat geen prijskaarten (.formaten > li.formaat)"); return
    if [k[0] for k in stand] != PRIJZEN:
        fouten.append(f"{tag}: prijzen zijn {[k[0] for k in stand]}, verwacht {PRIJZEN}")
    if [k[1].split(' ')[0] for k in stand] != AANTALLEN:
        fouten.append(f"{tag}: aantallen zijn {[k[1] for k in stand]}, verwacht {AANTALLEN}")
    inhoud = []
    for i, k in enumerate(stand, 1):
        inhoud += k[2]
        verwacht = [n for n, vanaf in PRODUCTEN.items() if vanaf <= i]
        if sorted(inhoud) != sorted(verwacht):
            fouten.append(f"{tag}: box {i} bevat {inhoud}, verwacht {verwacht}")
        if len(inhoud) != int(AANTALLEN[i - 1]):
            fouten.append(f"{tag}: box {i} telt {len(inhoud)} producten, kaart zegt {AANTALLEN[i - 1]}")
        verwacht_link = f"contact.html?onderwerp=kraamcadeaubox&formaat={PRIJZEN[i - 1].split(' ')[1]}#formulier"
        if k[3] != verwacht_link:
            fouten.append(f"{tag}: kaart {i} linkt naar {k[3]!r}, verwacht {verwacht_link} (brief 2026-11-06: formulier vooraf ingevuld)")

# Iconen op de prijskaarten (brief 2026-11-14-prijskaart-iconen): elke formaatkaart in het formulier en op Kraamcadeauboxen
# heeft zeven iconen in vaste volgorde; 3/4/6/7 doorgetrokken (in de box), de rest gestippeld (komt erbij)
ICONEN = ["knuffel", "swaddle", "broekje", "sjaaltje", "shirtje", "douchehandschoen", "bijtring-of-speenkoord"]
LEES_ICONEN = """(sel) => [...document.querySelectorAll(sel)].map(k => [...k.querySelectorAll('svg.icoon')].map(s =>
  [([...s.classList].find(c => c.startsWith('icoon-')) || '').slice(6), s.getAttribute('stroke-dasharray') ? 1 : 0, s.closest('[aria-hidden="true"]') ? 1 : 0]))"""

def controleer_prijskaart_iconen(browser):
    """Meldt als een formaatkaart iconen mist of de verkeerde iconen toont."""
    page = browser.new_page()
    for pagina, sel in (("contact.html", '.keuze-kaart:has(input[name="box_formaat"])'), ("kraamcadeauboxen.html", "#formaten .formaten > li.formaat")):
        tag = f"{pagina} [iconen op de prijskaarten]"
        page.goto(url(pagina), wait_until="load")
        kaarten = page.evaluate(LEES_ICONEN, sel)
        if len(kaarten) != 4:
            fouten.append(f"{tag}: {len(kaarten)} formaatkaarten gevonden, verwacht 4"); continue
        for i, iconen in enumerate(kaarten):
            if [x[0] for x in iconen] != ICONEN:
                fouten.append(f"{tag}: {PRIJZEN[i]} mist iconen of de volgorde klopt niet ({[x[0] for x in iconen]}, verwacht {ICONEN})"); continue
            verwacht = [0 if PRODUCTEN[n] <= i + 1 else 1 for n in PRODUCTEN]
            if [x[1] for x in iconen] != verwacht:
                fouten.append(f"{tag}: {PRIJZEN[i]} toont 'in de box' en 'komt erbij' verkeerd (gestippeld {[x[1] for x in iconen]}, verwacht {verwacht})")
            if not all(x[2] for x in iconen):
                fouten.append(f"{tag}: {PRIJZEN[i]} heeft iconen zonder aria-hidden")
    page.close()

# 003 Zo werkt het: één genummerde reeks met deze koppen (brief processtappen, criterium 4)
STAP_KOPPEN = ["Neem contact op", "Kies samen thema en maat", "Carien gaat aan de slag"]
STAPPEN_SCHERMEN = {"desktop": (1440, 900, False), "tablet": (768, 1024, True), "mobiel": (390, 844, True)}

LEES_STAPPEN = """() => {
  const schoon = s => s.replace(/\\u00a0/g, ' ').replace(/\\s+/g, ' ').trim();
  const sectie = [...document.querySelectorAll('main section[data-label]')].find(s => s.getAttribute('data-label').includes('Zo werkt het'));
  if (!sectie) return null;
  const lijsten = sectie.querySelectorAll('ol');
  const items = lijsten.length === 1 ? [...lijsten[0].querySelectorAll(':scope > li')] : [];
  const koppen = items.map(li => { const h = li.querySelector('h2, h3'); if (!h) return '';
    const kopie = h.cloneNode(true); kopie.querySelectorAll('br').forEach(br => br.replaceWith(' ')); return schoon(kopie.textContent); });
  return [lijsten.length, items.length, koppen, document.documentElement.scrollWidth];
}"""

def controleer_stappen(browser):
    """Brief processtappen: sectie 003 is één <ol> met drie <li>, juiste koppen, geen horizontaal scrollen."""
    for naam, (b, h, touch) in STAPPEN_SCHERMEN.items():
        ctx = browser.new_context(viewport={"width": b, "height": h}, has_touch=touch, is_mobile=touch)
        ctx.add_init_script("try { sessionStorage.setItem('lux-intro-gezien', '1'); } catch (e) {}")
        page = ctx.new_page()
        page.goto(url("kraamcadeauboxen.html"), wait_until="load")
        page.wait_for_timeout(400)
        tag = f"kraamcadeauboxen.html [003 Zo werkt het, {naam}]"
        stand = page.evaluate(LEES_STAPPEN)
        ctx.close()
        if stand is None:
            fouten.append(f"{tag}: sectie met data-label 003 ontbreekt"); continue
        lijsten, items, koppen, breedte = stand
        if lijsten != 1:
            fouten.append(f"{tag}: {lijsten} <ol> in de sectie, verwacht precies 1")
        if items != 3:
            fouten.append(f"{tag}: {items} <li> in de lijst, verwacht precies 3")
        if koppen != STAP_KOPPEN:
            fouten.append(f"{tag}: koppen zijn {koppen}, verwacht {STAP_KOPPEN}")
        # vergelijk met de ingestelde breedte b: bij is_mobile groeit innerWidth mee met te brede inhoud
        if breedte > b:
            fouten.append(f"{tag}: pagina scrollt horizontaal (scrollWidth {breedte} > {b})")

# Zo werkt het: je betaalt vooraf (brief 2026-11-14-vooraf-betalen, issue #70). Selectors, geen regelnummers.
VOORAF_ZIN = "Je betaalt vooraf; daarna gaat Carien aan de slag."
VOORAF = {
    "kraamcadeauboxen.html": [
        "Vertel voor wie de box is en wanneer de baby verwacht wordt.",
        "Kies het thema, het formaat en de kledingmaat. Met naam en geboortedatum maak je de box helemaal persoonlijk. Je betaalt vooraf.",
        "Binnen ongeveer 7 werkdagen is je box klaar om op te halen of te versturen."],
    "prematuurkleding.html": [
        "Samen kies je wat het wordt, en in welke stof, kleur en maat.",
        "Altijd met naam of eigen detail. " + VOORAF_ZIN,
        "Carien maakt elk stuk met de hand in haar atelier in Ospel."],
    "babynest.html": [
        "Samen kies je wat het wordt, en in welke stof, kleur en maat.",
        "Altijd met naam of eigen detail. " + VOORAF_ZIN,
        "Carien maakt elk stuk met de hand in haar atelier in Ospel."],
}
LEES_VOORAF = r"""() => { const schoon = t => t.replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim();
  const s = [...document.querySelectorAll('main section[data-label]')].find(x => /Zo werkt het/.test(x.getAttribute('data-label')));
  if (!s) return null;
  const items = [...s.querySelectorAll('ol.stappen > li')].map(li => { const p = li.querySelector('p.klein'); return p ? schoon(p.textContent) : ''; });
  const main = document.querySelector('main'), treffers = (schoon(main.textContent).match(/Je betaalt vooraf/g) || []).length;
  const tweede = s.querySelector('ol.stappen > li:nth-child(2) p.klein');
  const opPlek = [...main.querySelectorAll('*')].filter(el => [...el.childNodes].some(n => n.nodeType === 3 && /Je betaalt vooraf/.test(n.textContent)));
  return { items, treffers, alleenInStap2: opPlek.length === 1 && opPlek[0] === tweede }; }"""

def controleer_vooraf_betalen(browser):
    """Brief vooraf-betalen, criteria 1-4: de betaalzin sluit stap 02 af, één keer, stap 01 en 03 ongewijzigd."""
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    ctx.add_init_script("try { sessionStorage.setItem('lux-intro-gezien', '1'); } catch (e) {}")
    for pagina, verwacht in VOORAF.items():
        page = ctx.new_page()
        page.goto(url(pagina), wait_until="load")
        stand = page.evaluate(LEES_VOORAF)
        page.close()
        tag = f"{pagina} [Zo werkt het, vooraf betalen]"
        if stand is None:
            fouten.append(f"{tag}: sectie met data-label Zo werkt het ontbreekt"); continue
        if stand["items"] != verwacht:
            fouten.append(f"{tag}: stappen zijn {stand['items']}, verwacht {verwacht}")
        if stand["treffers"] != 1:
            fouten.append(f"{tag}: 'Je betaalt vooraf' staat {stand['treffers']} keer in main, verwacht 1")
        if not stand["alleenInStap2"]:
            fouten.append(f"{tag}: 'Je betaalt vooraf' staat niet (alleen) in .stappen > li:nth-child(2) p.klein")
    ctx.close()

# Homepage zoals Stock (brief 2026-11-06): hero, 001 Producten (drieluik), 002 Technieken, 003 Inspiratie, 004 Instagram.
# Vervangt de controle van de vijf productblokken (brief 2026-11-05); de teksten van Babykleding en Siliconen staan
# niet meer letterlijk op de homepage (testaanpassing ter beoordeling door Carst).
DRIELUIK = [("kraamcadeauboxen", "kraamcadeaubox", "Kraamcadeauboxen", "kraamcadeauboxen.html", "#DEB799"),
            ("prematuurkleding", "prematuur", "Prematuurkleding", "prematuurkleding.html", "#C89F67"),
            ("babynest", "babynest", "Babynest", "babynest.html", "#B5969E")]
# 002 Handwerk (label en namen: feedback Carst 6 nov. 14:28, F3; elk woord één keer)
TECHNIEKEN = [("Warm en eigen", "Belettering", "werkwijze.html#personaliseren", "#C88654"),
              ("Rustig en praktisch", "Siliconen items", "inspiratie-siliconen-en-hangers.html", "#839C75"),
              ("Klein en precies", "Prematuurkleding", "prematuurkleding.html", "#999575"),
              ("Speels en levendig", "Borduren", "inspiratie-knuffels-en-babynest.html", "#AE8C94")]  # brief 2026-11-15-inspiratie-projecten, criterium 13
LICHTE_KLEUREN = {"#DEB799", "#C89F67", "#C3CFBC", "#B5969E", "#B4B19A", "#E0E6E7"}

# Producttekst per blok (letterlijk; was "Wat ik maak" op Werkwijze, sinds 5 nov. alleen op de homepage)
PRODUCTTEKSTEN = {
    'babynest': ('Babynest', 'Een babynest in de stof en kleur die jij kiest.'),
    'prematuur': ('Prematuurkleding', 'Maatwerk in (prematuur)babykleding. Ook prematuurmaten.'),
    'kraamcadeaubox': ('Kraamcadeauboxen', 'Handgemaakte babyproducten in één thema, met naam en geboortedatum. Vanaf € 35.'),
}

def wat_ik_maak():
    return PRODUCTTEKSTEN

def bestandsbreedte(src):
    """Breedte van het bestand in public/ (0 als het niet bestaat)."""
    from PIL import Image
    pad = ROOT / src.lstrip("/")
    return Image.open(pad).size[0] if pad.exists() else 0

LEES_DRIELUIK = r"""() => { const s = document.querySelector('#producten'); if (!s) return null;
  const schoon = t => t.replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim();
  return { label: s.getAttribute('data-label').replace(/<[^>]+>/g, '').trim(), kleur: s.getAttribute('data-achtergrond'), hoogte: s.getBoundingClientRect().height,
    kolommen: [...s.querySelectorAll('.kern-kolom')].map(k => { const r = k.getBoundingClientRect(), h = k.querySelector('h2'), hr = h.getBoundingClientRect();
      const img = k.querySelector('.kern-beeld img'), ir = img ? img.getBoundingClientRect() : null;
      const woorden = (() => { const rg = document.createRange(); rg.selectNodeContents(h); return [...rg.getClientRects()].some(x => x.width && (x.right > r.right + 1 || x.left < r.left - 1)); })();
      return { id: k.id, kop: schoon(h.textContent), tekst: [...k.querySelectorAll('p.klein')].map(p => schoon(p.textContent)),
        pijlen: [...k.querySelectorAll('a')].map(a => [a.getAttribute('href'), a.getBoundingClientRect().height, getComputedStyle(a).visibility, parseFloat(getComputedStyle(a).opacity)]),
        breedte: r.width, kleur: getComputedStyle(k).backgroundColor, masker: k.querySelector('.kern-masker') ? getComputedStyle(k.querySelector('.kern-masker')).backgroundColor : '', buiten: woorden,
        img: img ? [img.getAttribute('src'), img.getAttribute('loading'), ir.width, ir.height, ir.bottom <= hr.top + 1, img.naturalWidth || 0, getComputedStyle(img.closest('.kern-beeld')).display] : null,
        vult: img ? (() => { const f = img.closest('.kern-beeld').getBoundingClientRect(); return Math.abs(f.left - r.left) + Math.abs(f.top - r.top) + Math.abs(f.right - r.right) + Math.abs(f.bottom - r.bottom) <= 2 && hr.top >= f.top && hr.bottom <= f.bottom; })() : false,
        tekstkleur: [...k.querySelectorAll('.kern-tekst h2, .kern-tekst p, .kern-tekst a')].map(e => getComputedStyle(e).color),
        nummers: k.querySelectorAll('.nr').length, // brief 2026-11-18-elegante-navigatie: geen volgnummer meer
        tabstops: [...k.querySelectorAll('a, button, [tabindex]')].filter(e => e.tabIndex >= 0).length + (k.tabIndex >= 0 ? 1 : 0) }; }) }; }"""

# Brief 2026-11-15-homepage-mobiel-tweetraps (A): op mobiel staand twee stappen. Stap 1: paletkleur, kop in inkt (sinds brief
# 2026-11-18-elegante-navigatie zonder nummer: op de plek van nr staat de kleur van de kop nogmaals), zin en
# pijl-link met opacity 0 (wel in de DOM en focusbaar), foto buiten de kolom. Stap 2 (eenmalig): foto met sluier en witte tekst.
LEES_STAP1 = r"""() => [...document.querySelectorAll('#producten .kern-kolom')].map(k => { const r = k.getBoundingClientRect(), b = k.querySelector('.kern-beeld').getBoundingClientRect();
  const s = e => getComputedStyle(k.querySelector(e));
  return [k.id, k.classList.contains('aangekomen'), s('h2').color, k.querySelector('.nr') ? 'nummer zichtbaar' : s('h2').color, s('p.klein').opacity, s('a.pijl').opacity, s('a.pijl').visibility, s('a.pijl').display,
    k.querySelector('a.pijl').tabIndex, getComputedStyle(k).backgroundColor, b.bottom <= r.top + 0.5, r.top >= innerHeight * 0.5]; })"""

def drieluik_stappen(page, tag):
    """Mobiel met beweging: in rust stap 1; na het scrollen naar elk blok (bovenrand boven 50 %) stap 2, ook na terug omhoog."""
    # opnieuw openen bovenaan: eerdere controles (horizontaal scrollen halverwege) hebben de blokken al eenmalig in stap 2 gezet
    # instant: html heeft scroll-behavior: smooth; een zachte scroll die nog loopt wordt bij herladen halverwege hersteld (CI-run
    # 43733337103: blok 1 stond daardoor al boven de 50 %-lijn en terecht direct in stap 2)
    page.evaluate("window.scrollTo({ top: 0, behavior: 'instant' })")
    page.wait_for_function("() => scrollY === 0")
    page.goto(page.url.split("#")[0], wait_until="load"); page.wait_for_timeout(400)  # nieuwe navigatie: geen herstelde scrollpositie
    if not page.evaluate("() => document.querySelector('#producten').classList.contains('stappen')"):
        fouten.append(f"{tag}: het drieluik staat op mobiel niet in twee stappen (#producten mist .stappen, brief 2026-11-15)"); return
    kleuren = dict((d[0], norm_kleur(page, d[4])) for d in DRIELUIK)
    for rust in page.evaluate(LEES_STAP1):
        id_ = rust[0]
        if not rust[11]:
            # begint het blok al boven de 50 %-lijn, dan hoort het direct in stap 2 te staan (ontwerprichting punt 2)
            if not rust[1]:
                fouten.append(f"{tag} [drieluik {id_}]: het blok begint boven de 50 %-lijn maar staat niet direct in stap 2: {rust}")
            continue
        if rust[1] or rust[2:6] != ["rgb(32, 32, 32)", "rgb(32, 32, 32)", "0", "0"] or rust[6] != "visible" or rust[7] == "none" or rust[8] < 0 or rust[9] != kleuren[id_] or not rust[10]:
            fouten.append(f"{tag} [drieluik {id_}]: stap 1 klopt niet (bovenaan nog stap 1, inkt op {kleuren[id_]}, zin en pijl-link opacity 0 maar in de DOM en focusbaar, foto buiten de kolom): {rust}")
    for id_, *_r in DRIELUIK:
        page.evaluate("""id => { const k = document.getElementById(id); window.scrollTo({ top: k.getBoundingClientRect().top + scrollY - innerHeight * 0.3, behavior: 'instant' }); }""", id_)
        page.wait_for_timeout(1600)  # foto 1 s, zin en pijl-link 1 s na 0,4 s
    page.evaluate("window.scrollTo(0, 0)"); page.wait_for_timeout(200)
    niet = [x[0] for x in page.evaluate(LEES_STAP1) if not x[1]]
    if niet:
        fouten.append(f"{tag}: na het scrollen (en terug omhoog) staan deze blokken niet in stap 2: {niet}")

def controleer_home(page, tag, naam):
    """Brief 2026-11-06, criteria 2, 3 en 9 en ontwerpcriteria 1, 6, 8, 12 en 13."""
    if naam == "mobiel":
        drieluik_stappen(page, tag)  # daarna staat elk blok in stap 2 (eenmalig), zoals de toetsen hieronder verwachten
    d = page.evaluate(LEES_DRIELUIK)
    if not d:
        fouten.append(f"{tag}: sectie #producten (Producten) ontbreekt"); return
    if d["label"] != "Producten" or (d["kleur"] or "").upper() != "#DEB799":
        fouten.append(f"{tag}: drieluik heeft label {d['label']!r} of kleur {d['kleur']} (verwacht Producten op perzik)")
    bron = wat_ik_maak()
    if [k["id"] for k in d["kolommen"]] != [x[0] for x in DRIELUIK]:
        fouten.append(f"{tag}: kolommen van het drieluik kloppen niet ({[k['id'] for k in d['kolommen']]})"); return
    for k, (id_, anker, kop, doel, kleur) in zip(d["kolommen"], DRIELUIK):
        ktag = f"{tag} [drieluik {kop}]"
        if (k["kop"], k["tekst"]) != (bron[anker][0], [bron[anker][1]]):
            fouten.append(f"{ktag}: kop of tekst klopt niet ({k['kop']!r}, {k['tekst']!r})")
        # (dekking en "in beeld na scrollen" toetst pijl_meer; hier staat de pagina nog bovenaan en zijn de links nog niet opgekomen)
        if [x[0] for x in k["pijlen"]] != [doel] or any(x[1] < 43.5 or x[2] != "visible" for x in k["pijlen"]):
            fouten.append(f"{ktag}: verwacht precies één zichtbare pijl-link (min. 44 px) naar {doel} ({k['pijlen']})")
        if k["tabstops"] != 1:
            fouten.append(f"{ktag}: {k['tabstops']} tabstops in de kolom, verwacht 1")
        if k["buiten"]:
            fouten.append(f"{ktag}: een woord van de kop steekt buiten de kolom")
        if k["nummers"]:
            fouten.append(f"{ktag}: er staat nog een volgnummer (.nr) in de kolom (brief 2026-11-18-elegante-navigatie: alleen het woord)")
        # loading=lazy staat in de HTML (controleer_bestanden); met een muis zet main.js de foto's bij het naderen op eager
        if not k["img"]:
            fouten.append(f"{ktag}: foto ontbreekt")
        elif naam != "desktop":
            src, _, b, h, boven, nat, disp = k["img"]
            if naam == "mobiel":
                # Mobiel-regel 10 (besluit Carst 14 nov., brief 2026-11-14-homepage-mobiel-stock): op mobiel staat de tekst op de foto
                # (stilstaande achtergrond over het hele blok, ondergrond #2A1C14, sluier) en is alle tekst wit; touch-tablets houden foto boven tekst
                # brief 2026-11-15-homepage-mobiel-tweetraps: de ondergrond #2A1C14 zit in het masker van de foto; de kolom zelf heeft de paletkleur van stap 1
                if disp == "none" or not k["vult"] or k["masker"] != "rgb(42, 28, 20)" or any(c != "rgb(255, 255, 255)" for c in k["tekstkleur"]):
                    fouten.append(f"{ktag}: op mobiel vult de foto het blok niet als achtergrond met witte tekst erop ({k['img']}, vult {k['vult']}, {k['masker']}, {k['tekstkleur']})")
            elif disp == "none" or not boven:
                fouten.append(f"{ktag}: op touch staat de foto niet boven de tekst ({k['img']})")
            if nat and b > nat + 0.5:
                fouten.append(f"{ktag}: foto {src} groter getoond ({b:.0f} px) dan het bestand ({nat} px)")
            # wens Carst 14 nov.: de babynestkolom is gelijk aan de andere twee (nieuwe foto in .kern-beeld, geen ingelijste kleine foto)
            if id_ == "babynest" and ("babynest-boven.jpg" not in src or b > 768.5):
                fouten.append(f"{ktag}: babynestkolom niet zoals de andere kolommen (foto {src}, {b:.0f} px, max. 768)")
    if naam == "mobiel":
        # Mobiel-regel 10: de sluier haalt voor de kleine witte tekst 4,5:1 en voor de kop 3:1 (op de lichtste plekken)
        for id_, *_r in DRIELUIK:
            page.evaluate("""id => { const k = document.getElementById(id), i = k.querySelector('.kern-beeld img'); i.loading = 'eager';
              window.scrollTo(0, k.getBoundingClientRect().top + scrollY - 60); return i.decode().catch(() => {}); }""", id_)
            page.wait_for_timeout(300)
            for sel, minimum in [("p.klein", 4.5), ("a.pijl", 4.5), ("h2", 3)]:
                c = contrast_wit_over_foto(page, f"#{id_} .kern-tekst {sel}", f"#{id_} .kern-beeld")
                if c is None or c < minimum:
                    fouten.append(f"{tag} [drieluik {id_}]: wit {sel} haalt op de foto {c and round(c, 2)}:1 (min. {minimum}:1, Mobiel-regel 10)")
        page.evaluate("window.scrollTo(0, 0)")
    if naam == "desktop":
        breedtes = [round(k["breedte"]) for k in d["kolommen"]]
        if max(breedtes) - min(breedtes) > 1 or d["hoogte"] > 900.5:
            fouten.append(f"{tag}: drieluik niet in drie gelijke kolommen binnen één scherm ({breedtes}, hoogte {d['hoogte']:.0f})")
        kleuren = [norm_kleur(page, x[4]) for x in DRIELUIK[1:]]
        if [k["kleur"] for k in d["kolommen"][1:]] != kleuren:
            fouten.append(f"{tag}: kolom 2 en 3 zijn niet oker en mauve ({[k['kleur'] for k in d['kolommen']]})")
    # 002 Technieken: vier namen als link; op touch vier kaarten met dezelfde doelen
    t = page.evaluate("""() => { const s = document.querySelector('#technieken'); if (!s) return null;
      return [s.getAttribute('data-label').replace(/<[^>]+>/g, '').trim(), [...s.querySelectorAll('.hoverlijst ul a')].map(a => [a.childNodes[0].textContent.trim(), a.getAttribute('href'), a.dataset.kleur]),
        [...s.querySelectorAll('.sfeer-kaarten a.kaart')].map(a => [a.querySelector('.kaart-naam').textContent.trim(), a.querySelector('.kaart-regel').textContent.trim(), a.getAttribute('href'), a.offsetHeight > 0]),
        [...s.querySelectorAll('.sfeer .productregel')].map(p => p.textContent.trim()), !!s.querySelector('#babykleding'), !!s.querySelector('#siliconen'),
        [...s.querySelectorAll(':scope > .wrap > a.pijl')].map(a => a.getAttribute('href')),
        [...s.querySelectorAll('.lookbook-paneel')].map(p => [p.querySelector('h3').textContent.trim(), p.querySelector('.lookbook-regel').textContent.trim(), p.querySelector('a').getAttribute('href'), p.offsetHeight > 0]),
        [...s.querySelectorAll('.lookbook .lookbook-knoppen .carrousel-knop')].filter(t => t.offsetHeight > 0).length,
        [...s.querySelectorAll('.lookbook [role="tab"], .lookbook [role="tablist"]')].length]; }""")
    if not t:
        fouten.append(f"{tag}: sectie #technieken ontbreekt")
    else:
        if t[0] != "Handwerk" or [x[:2] for x in t[1]] != [[n, h] for n, _, h, _ in TECHNIEKEN] or [x[2] for x in t[1]] != [k for *_, k in TECHNIEKEN]:
            fouten.append(f"{tag}: Technieken klopt niet ({t[:2]})")
        if [x[:3] for x in t[2]] != [[n, r, h] for n, r, h, _ in TECHNIEKEN] or t[3] != [r for _, r, _, _ in TECHNIEKEN]:
            fouten.append(f"{tag}: kaarten of productregels van Technieken kloppen niet ({t[2]}, {t[3]})")
        if naam == "mobiel":
            # brief 2026-11-14-homepage-mobiel-stock (B, besluit Carst 14 nov.): op mobiel één LUX mini-lookbook per keer
            # (vervangt de kaarten met witte naam 24 px en productregel 19 px op mobiel); touch-tablets houden de kaarten.
            # Brief 2026-11-18-elegante-navigatie: de tabjes 01–04 zijn twee pijlknoppen (vorige/volgende); geen tablist meer
            if [x[:3] for x in t[7]] != [[n, r, h] for n, r, h, _ in TECHNIEKEN] or not all(x[3] for x in t[7]) or t[8] != 2 or t[9] != 0 or any(x[3] for x in t[2]):
                fouten.append(f"{tag}: op mobiel hoort Handwerk vier lookbook-panelen met twee pijlknoppen (geen tabjes) te tonen in plaats van de kaarten ({t[7]}, knoppen {t[8]}, tabjes {t[9]})")
        elif naam != "desktop" and not all(x[3] for x in t[2]):
            fouten.append(f"{tag}: op touch staan de kaarten van Technieken niet in beeld")
        if not (t[4] and t[5]):
            fouten.append(f"{tag}: ankers #babykleding en #siliconen horen bovenaan Technieken")
        if t[6] != ["werkwijze.html#personaliseren"]:
            fouten.append(f"{tag}: onder Technieken hoort één pijl-link 'Zo personaliseert Carien' ({t[6]})")
    # 003 Inspiratie: grote foto (lazy), witte kop, links naar Inspiratie en het formulier; #contact als anker
    st = page.evaluate("""() => { const s = document.querySelector('#inspiratie'); if (!s) return null; const i = s.querySelector(':scope > img'), r = i.getBoundingClientRect();
      return [s.matches('.statement'), [...s.querySelectorAll('a.pijl')].map(a => [a.textContent.trim(), a.getAttribute('href'), a.getBoundingClientRect().height]), i.getAttribute('loading'),
              r.width, r.height, i.naturalWidth, i.naturalHeight, !!s.querySelector('#contact'), s.getBoundingClientRect().height, (s.querySelector('h2') || {}).textContent, i.getAttribute('src')]; }""")
    if not st:
        fouten.append(f"{tag}: sectie #inspiratie ontbreekt")
    else:
        if [x[:2] for x in st[1]] != [["Bekijk alle inspiratie", "inspiratie.html"], ["Stuur Carien een bericht", "contact.html#formulier"]] or any(x[2] < 43.5 for x in st[1]):
            fouten.append(f"{tag}: Inspiratie hoort 'Bekijk alle inspiratie' en 'Stuur Carien een bericht' te hebben (min. 44 px) ({st[1]})")
        if not st[0] or st[2] != "lazy" or not st[7] or st[9] != "Ieder nieuw leven is bijzonder":
            fouten.append(f"{tag}: Inspiratie is geen grote foto (lazy) met de kop en het anker #contact ({st})")
        bw = bestandsbreedte(st[10]); bh = bw * 1013 / 1800 if bw else 0  # bestand box-hero-wide.jpg: 1800 x 1013 (naturalWidth is bij srcset dichtheidsgecorrigeerd)
        if naam == "desktop" and bw and max(st[3] / bw, st[4] / bh) > 1.001:
            fouten.append(f"{tag}: de Inspiratie-foto wordt vergroot")
        if naam == "mobiel" and st[8] < 560:
            fouten.append(f"{tag}: Inspiratie is op 390 px lager dan 560 px ({st[8]:.0f})")
    # wat verdwenen is, staat niet meer op de homepage; precies één link naar het formulier
    weg = page.evaluate("() => ['.categorie', '.uitgelicht', '.slider', '#over', '.inspiratie-rij', 'form', '.contact-rij'].filter(s => document.querySelector('main ' + s))")
    if weg:
        fouten.append(f"{tag}: deze onderdelen horen niet meer op de homepage: {weg}")
    n = page.evaluate("() => document.querySelectorAll('main a[href=\"contact.html#formulier\"]').length")
    if n != 1:
        fouten.append(f"{tag}: {n} links naar contact.html#formulier in main, verwacht precies 1")

def controleer_witte_lijn(browser):
    """F2 (feedback Carst 6 nov. 14:28 en 7 nov. 16:47): geen enkele dunne witte lijn in of langs Producten, ook niet
    tussen de kolommen; langs de randen van #producten geen witte rij of kolom."""
    from PIL import Image
    import io
    wit = lambda c: c[0] > 240 and c[1] > 240 and c[2] > 240
    for b, h, touch in [(1440, 900, False), (1280, 720, False), (768, 1024, True), (390, 844, True)]:
        ctx, page = nieuwe_pagina(browser, "index.html", b, h, touch, reduced_motion="reduce")
        r = page.evaluate("() => { const e = document.querySelector('#producten'); window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 70); }")
        page.wait_for_timeout(500)
        # alleen lijnen in de opmaak tellen, geen letters: op mobiel is de tekst wit op de foto (brief 2026-11-14-homepage-mobiel-stock),
        # en de dunne stokken van witte letters zijn geen scheidingslijn; daarom de tekst even onzichtbaar (de foto's en vlakken blijven)
        page.evaluate("() => document.querySelectorAll('#producten .kern-tekst').forEach(e => e.style.visibility = 'hidden')")
        vak = page.evaluate("""() => { const r = document.querySelector('#producten').getBoundingClientRect();
          const k = [...document.querySelectorAll('#producten .kern-kolom')].map(c => Math.round(c.getBoundingClientRect().left));
          return [Math.max(0, r.top - 3), Math.min(innerHeight, r.bottom + 3), k]; }""")
        im = Image.open(io.BytesIO(page.screenshot())).convert("RGB"); px = im.load(); W, H = im.size
        y0, y1, kol = int(vak[0]), int(vak[1]), vak[2]
        lijnen = []
        for x in range(1, W - 1):
            run = best = 0
            for y in range(max(y0, 64), y1):  # onder de balk
                if wit(px[x, y]) and not wit(px[x - 1, y]) and not wit(px[x + 1, y]): run += 1; best = max(best, run)
                else: run = 0
            if best > 12: lijnen.append(x)
        hor = []
        for y in range(max(y0, 64) + 1, y1 - 1):
            run = best = 0
            for x in range(W):
                if wit(px[x, y]) and not wit(px[x, y - 1]) and not wit(px[x, y + 1]): run += 1; best = max(best, run)
                else: run = 0
            if best > 12: hor.append(y)
        bedoeld = []
        los = [x for x in lijnen if not any(abs(x - k) <= 1 for k in bedoeld)]
        if los or hor:
            fouten.append(f"index.html [{b} x {h}, Producten]: losse witte lijn(en): verticaal {los or lijnen}, horizontaal {hor[:6]} (bedoeld: {bedoeld})")
        ctx.close()

def controleer_home_interactie(browser):
    """Desktop (muis): drieluik bij aanwijzen (foto in, witte tekst min. 4,5:1 op de lichtste plek, ook bij Babynest: wens Carst 14 nov.),
    Technieken bij aanwijzen (diepe tint, namen wit, terug na het verlaten), koppen binnen de kolommen op 1025/1280/1440,
    Inspiratie met witte tekst op de sluier (min. 4,5:1)."""
    for b, h in [(1025, 800), (1280, 720), (1440, 900)]:
        ctx, page = nieuwe_pagina(browser, "index.html", b, h)
        d = page.evaluate(LEES_DRIELUIK)
        if any(k["buiten"] for k in d["kolommen"]):
            fouten.append(f"index.html [{b} px]: een woord van een kop in het drieluik steekt buiten de kolom")
        ctx.close()
    ctx, page = nieuwe_pagina(browser, "index.html")
    tag = "index.html [desktop, drieluik aanwijzen]"
    for i, (id_, *_rest) in enumerate(DRIELUIK, 1):
        page.eval_on_selector("#producten", "e => e.scrollIntoView({ block: 'start', behavior: 'instant' })"); page.wait_for_timeout(400)
        r = page.evaluate("id => { const r = document.getElementById(id).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }", id_)
        page.mouse.move(r[0], r[1], steps=3); page.wait_for_timeout(1500)
        kleur = page.evaluate("id => [...document.querySelectorAll('#' + id + ' .kern-tekst h2, #' + id + ' .kern-tekst p, #' + id + ' .kern-tekst a')].map(e => getComputedStyle(e).color)", id_)
        # de foto vult de kolom (kern-beeld = kolom) en wordt nooit breder getoond dan het bestand (object-fit: cover)
        m = page.evaluate("""id => { const k = document.getElementById(id).getBoundingClientRect(), f = document.querySelector('#' + id + ' .kern-beeld').getBoundingClientRect(), i = document.querySelector('#' + id + ' .kern-beeld img');
          return [Math.abs(k.top - f.top) + Math.abs(k.bottom - f.bottom) + Math.abs(k.left - f.left) + Math.abs(k.right - f.right), Math.max(f.width, f.height * i.naturalWidth / i.naturalHeight), i.naturalWidth]; }""", id_)
        if m[0] > 2:
            fouten.append(f"{tag}: kolom {i}: de foto vult de kolom niet ({m[0]:.0f} px verschil)")
        if id_ == "babynest" and m[1] > m[2] + 0.5:
            fouten.append(f"{tag}: babynest: foto {m[1]:.0f} px breed getoond, breder dan het bestand ({m[2]} px)")
        if any(k != WIT for k in kleur):
            fouten.append(f"{tag}: kolom {i}: tekst niet wit bij aanwijzen ({kleur})")
        for sel in ["h2", "p.klein", "a.pijl"]:
            c = contrast_wit_over_foto(page, f"#{id_} .kern-tekst {sel}", f"#{id_} .kern-beeld")
            if c is None or c < 4.5:
                fouten.append(f"{tag}: kolom {i}: wit {sel} haalt op de foto {c and round(c, 2)}:1 (min. 4,5:1)")
        page.mouse.move(5, 5); page.wait_for_timeout(300)
    # Technieken: aanwijzen kleurt de laag naar de diepe tint; weg met de muis: binnen 1 s terug naar wit
    page.eval_on_selector("#technieken .hoverlijst", "e => e.scrollIntoView({ block: 'center', behavior: 'instant' })"); page.wait_for_timeout(1200)
    for i, (naam_t, regel, doel, diep) in enumerate(TECHNIEKEN, 1):
        page.hover(f"#technieken .hoverlijst li:nth-child({i}) a"); page.wait_for_timeout(1300)
        st = page.evaluate("""i => { const as = [...document.querySelectorAll('#technieken .hoverlijst ul a')];
          return [as.map(a => [getComputedStyle(a).color, getComputedStyle(a).opacity]), getComputedStyle(document.querySelector('#technieken .sfeer.aan .productregel')).fontSize,
                  document.querySelectorAll('#technieken .sfeer.aan img').length]; }""", i)
        for foto in [".groot", ".klein-beeld"]:  # ronde 5: op beide foto's (de naam kan over de kleine foto lopen)
            c = contrast_wit_over_foto(page, f"#technieken .hoverlijst li:nth-child({i}) a", f"#technieken .sfeer.aan {foto}")
            if c is not None and c < 3:
                fouten.append(f"index.html [desktop, Handwerk {naam_t}]: de witte naam haalt op de foto {foto} {c:.2f}:1 (min. 3:1)")
        if lees_laag(page) != norm_kleur(page, diep) or st[0][i - 1] != [WIT, "1"] or any(x != [WIT, "0.35"] for n, x in enumerate(st[0]) if n != i - 1) or st[1] != "19px" or st[2] != 2:
            fouten.append(f"index.html [desktop, Technieken {naam_t}]: laag {lees_laag(page)} (verwacht {diep}), namen {st[0]}, productregel {st[1]}, foto's {st[2]}")
    page.mouse.move(720, 3, steps=4); page.wait_for_timeout(1200)  # omhoog de lijst uit (de lijst is zo breed als het ontwerpvak)
    if lees_laag(page) != WIT:
        fouten.append(f"index.html [desktop, Technieken]: na het verlaten is de laag {lees_laag(page)}, niet wit")
    # Inspiratie: witte kop en pijl-links op de sluier minstens 4,5:1
    page.eval_on_selector("#inspiratie", "e => e.scrollIntoView({ block: 'start', behavior: 'instant' })"); page.wait_for_timeout(900)
    for sel in ["#inspiratie h2", "#inspiratie a.pijl[href='inspiratie.html']", "#inspiratie a.pijl[href='contact.html#formulier']"]:
        c = contrast_wit_over_foto(page, sel, "#inspiratie")
        if c is None or c < 4.5:
            fouten.append(f"index.html [desktop, Inspiratie]: {sel} haalt op de sluier {c and round(c, 2)}:1 (min. 4,5:1)")
    ctx.close()

# Personaliseren: tabbladen als media-slider (brief stock-pariteit, criterium 14 en 15)
LEES_TABBLAD = """() => {
  const s = document.querySelector('.slider'); const tabs = [...s.querySelectorAll('[role="tab"]')];
  const zichtbaar = e => getComputedStyle(e).visibility === 'visible' && e.getAnimations().length === 0;
  const dias = [...s.querySelectorAll('.dia')].filter(d => getComputedStyle(d).visibility === 'visible').map(d => [d.dataset.i, d.getAnimations().length]);
  const koppen = [...s.querySelectorAll('.techniek')].filter(d => getComputedStyle(d).visibility === 'visible').map(d => [d.dataset.i, d.querySelector('h2').textContent.trim()]);
  return [tabs.map(t => t.getAttribute('aria-selected')), dias, koppen, tabs.map(t => t.textContent.trim())];
}"""

def controleer_tabbladen(page, tag, touch):
    page.eval_on_selector(".slider", "e => e.scrollIntoView({ block: 'center', behavior: 'instant' })")
    page.wait_for_timeout(300)
    if not touch:
        page.hover(".slider [role='tab']:nth-of-type(2)")
        page.wait_for_timeout(400)
        geselecteerd, _, _, _ = page.evaluate(LEES_TABBLAD)
        if geselecteerd[1] == "true":
            fouten.append(f"{tag}: aanwijzen wisselt het tabblad in Personaliseren (alleen klik hoort te wisselen)")
    page.click(".slider [role='tab']:nth-of-type(2)")
    page.wait_for_timeout(1500)
    geselecteerd, dias, koppen, namen = page.evaluate(LEES_TABBLAD)
    if geselecteerd != ["false", "true", "false"]:
        fouten.append(f"{tag}: na een klik op het tweede tabblad is aria-selected {geselecteerd}")
    if dias != [["1", 0]]:
        fouten.append(f"{tag}: na 1,5 s staat in Personaliseren niet alleen de foto van het tweede tabblad stil ({dias})")
    if [k[0] for k in koppen] != ["1"] or koppen[0][1] != namen[1]:
        fouten.append(f"{tag}: na 1,5 s toont Personaliseren niet de kop van het tweede tabblad ({koppen})")
    page.click(".slider [role='tab']:nth-of-type(1)")
    page.wait_for_timeout(1500)

# Hero: de foto's wisselen samen per schermhelft (brief stock-pariteit, criterium 4 en 7)
WISSELEND, VAST = ["t2", "t3", "t4", "t6"], ["t1", "t5"]
LEES_SETS = """() => {
  const uit = {};
  document.querySelectorAll('.hero[data-wissel] .tegel').forEach(t => {
    const c = [...t.classList].find(k => /^t\\d$/.test(k)); const b = t.querySelector('img.set-b');
    uit[c] = b ? (getComputedStyle(b).opacity === '1' ? 'B' : 'A') : 'vast'; });
  const k = document.querySelector('.hero-wissel button[data-set="b"]');
  const kleur = s => getComputedStyle(document.querySelector(s)).color;
  const zicht = s => { const e = document.querySelector(s); return e ? getComputedStyle(e).opacity : null; };
  // tekst in de bovenkant (kop en quote; de lopende regel van Uitgelicht is met dat blok van de homepage verdwenen) en het logo in de header
  const tekst = [kleur('.hero .kop-xl'), kleur('.hero-kleur .quote')];
  return [uit, k ? k.getAttribute('aria-pressed') : null, document.querySelectorAll('.tegel.om, .tegel[role="button"]').length,
          tekst, [zicht('.site-header .logo-wit'), zicht('.site-header .logo-donker')]];
}"""

def controleer_setwissel(page, tag, naam):
    """Desktop: muis op de rechterhelft zet t2, t3, t4, t6 op set B (t1, t5 blijven).
    Mobiel: een tik op "Het cadeau" doet hetzelfde en zet aria-pressed goed."""
    b, h = SCHERMEN[naam]
    if naam == "mobiel":
        page.tap(".hero-wissel button[data-set='b']")
    else:
        page.mouse.move(b * 0.25, h * 0.5); page.wait_for_timeout(100)
        page.mouse.move(b * 0.8, h * 0.5, steps=4)
    page.wait_for_timeout(1500)  # kleur- en logowissel duren 1,2 s
    sets, gedrukt, oud, tekst, logo = page.evaluate(LEES_SETS)
    if any(t != "rgb(32, 32, 32)" for t in tekst):
        fouten.append(f"{tag}: in set B is de tekst in de bovenkant niet inkt ({tekst})")
    if logo != ["0", "1"]:
        fouten.append(f"{tag}: in set B staat niet het donkere logo in de header (opacity wit/donker = {logo})")
    if [sets.get(t) for t in WISSELEND] != ["B"] * 4 or [sets.get(t) for t in VAST] != ["vast"] * 2:
        fouten.append(f"{tag}: setwissel klopt niet, tegels staan op {sets} (verwacht t2, t3, t4, t6 op B; t1, t5 vast)")
    if naam == "mobiel" and gedrukt != "true":
        fouten.append(f"{tag}: 'Het cadeau' heeft na een tik aria-pressed={gedrukt}, verwacht true")
    if oud:
        fouten.append(f"{tag}: er zijn nog {oud} tegels die omdraaien of als knop werken")
    # terug naar set A
    if naam == "mobiel":
        page.tap(".hero-wissel button[data-set='a']")
    else:
        page.mouse.move(b * 0.25, h * 0.5, steps=4)
    page.wait_for_timeout(1500)
    sets, _, _, tekst, logo = page.evaluate(LEES_SETS)
    if tekst[0] != "rgb(255, 255, 255)" or logo != ["1", "0"]:
        fouten.append(f"{tag}: terug in set A is de kop niet wit of het logo niet wit ({tekst[0]}, {logo})")
    if [sets.get(t) for t in WISSELEND] != ["A"] * 4:
        fouten.append(f"{tag}: terug naar set A lukt niet, tegels staan op {sets}")

# Hero op mobiel en tablet (brief 2026-11-07-homepage-mobiel-stock): mobiel (≤ 760 px en telefoons liggend) drie foto's
# (t2, t4, t5) met alles eronder, de kop nooit over een foto; tablet zes foto's met minstens 12 px tussen kop en foto.
LEES_HERO = """() => { const h = document.querySelector('.hero'), kop = h.querySelector('.kop-xl'), k = kop.getBoundingClientRect();
  const zicht = [...h.querySelectorAll('.tegel')].filter(t => getComputedStyle(t).display !== 'none');
  const gat = Math.min(...zicht.map(t => { const r = t.getBoundingClientRect(); return Math.max(r.left - k.right, k.left - r.right, r.top - k.bottom, k.top - r.bottom); }));
  const vak = h.querySelector('.hero-fotos').getBoundingClientRect(), q = document.querySelector('.hero-kleur .quote').getBoundingClientRect();
  return [zicht.map(t => [...t.classList].find(c => /^t\\d$/.test(c))), gat, document.documentElement.scrollWidth - innerWidth, k.top >= vak.bottom - 0.5, q.left, innerWidth - q.right, parseFloat(getComputedStyle(document.querySelector('.site-footer .wrap')).paddingLeft)]; }"""

def controleer_hero_mobiel(browser):
    for b, h, soort in [(360, 740, "mobiel"), (390, 844, "mobiel"), (430, 932, "mobiel"), (844, 390, "mobiel"), (932, 430, "mobiel"),
                        (768, 1024, "tablet"), (1024, 1366, "tablet")]:
        ctx, page = nieuwe_pagina(browser, "index.html", b, h, True, reduced_motion="reduce")
        tag = f"index.html [{b} x {h}, hero]"
        for s in ["a", "b"]:
            if s == "b":
                page.tap(".hero-wissel button[data-set='b']"); page.wait_for_timeout(300)
            tegels, gat, breed, kop_onder, ql, qr, rand = page.evaluate(LEES_HERO)
            if soort == "mobiel":
                if tegels != ["t2", "t4", "t5"] or not kop_onder:
                    fouten.append(f"{tag}: verwacht t2, t4 en t5 met de kop onder de foto's ({tegels}, kop onder: {kop_onder})")
                if min(ql, qr) < rand - 1:
                    fouten.append(f"{tag}: de quote valt buiten de zijmarges van {rand:.0f} px ({ql:.0f} / {qr:.0f} px)")
            elif len(tegels) != 6:
                fouten.append(f"{tag}: op tablet horen zes foto's ({tegels})")
            if gat < (12 if soort == "tablet" else 0):
                fouten.append(f"{tag}, set {s.upper()}: de kop staat {gat:.0f} px van een foto (min. {12 if soort == 'tablet' else 0})")
            if breed:
                fouten.append(f"{tag}: pagina scrollt horizontaal ({breed} px)")
        ctx.close()

def controleer_tablet(browser):
    """Geen horizontaal scrollen op 768 px (touch), ook niet na een wissel in Personaliseren."""
    ctx = browser.new_context(viewport={"width": 768, "height": 1024}, has_touch=True, is_mobile=True)
    ctx.add_init_script("try { sessionStorage.setItem('lux-intro-gezien', '1'); } catch (e) {}")
    for pagina in PAGINAS:
        page = ctx.new_page()
        page.goto(url(pagina), wait_until="load")
        page.wait_for_timeout(400)
        if pagina == "index.html":
            controleer_home(page, f"{pagina} [tablet]", "tablet")
        screenshots_per_scherm(page, pagina, "tablet")
        if page.query_selector(".slider [role='tab']"):
            page.eval_on_selector(".slider", "e => e.scrollIntoView({ block: 'center', behavior: 'instant' })")
            page.tap(".slider [role='tab']:nth-of-type(3)")
            page.wait_for_timeout(600)
        breedte = page.evaluate("document.documentElement.scrollWidth")
        if breedte > 768:
            fouten.append(f"{pagina} [tablet]: pagina scrollt horizontaal (scrollWidth {breedte} > 768)")
        page.close()
    ctx.close()

# Caching: CSS en JS mogen niet lang vastzitten zonder hercontrole (anders ziet een
# terugkerende bezoeker na een release nog een week de oude opmaak en scripts)
def cache_te_lang(waarde):
    """True als een Cache-Control-waarde lang cachet zonder hercontrole."""
    w = waarde.lower()
    m = re.search(r"max-age=(\d+)", w)
    return bool(m and int(m.group(1)) > 0 and "must-revalidate" not in w and "no-cache" not in w)

def controleer_headers():
    regels = (ROOT / "_headers").read_text(encoding="utf-8").splitlines()
    pad, gevonden = None, {}
    for r in regels:
        if r and not r[0].isspace():
            pad = r.strip()
        elif pad and r.strip().lower().startswith("cache-control:"):
            gevonden[pad] = r.split(":", 1)[1].strip()
    for pad in ["/assets/css/*", "/assets/js/*"]:
        waarde = gevonden.get(pad)
        if waarde is None:
            fouten.append(f"_headers: geen Cache-Control voor {pad}")
        elif cache_te_lang(waarde):
            fouten.append(f"_headers: {pad} cachet lang zonder hercontrole ({waarde}); gebruik max-age=0, must-revalidate")

# =====================================================================
# Navigatie (brief 2026-11-05-homepage-producten): Werkwijze · Kraamcadeauboxen · Prematuurkleding · Babynest · Inspiratie · Contact
# (vervangt de controles van navigatie-v2 met vijf items en Portfolio)
# =====================================================================
INTRO_WEG = "try { sessionStorage.setItem('lux-intro-gezien', '1'); } catch (e) {}"
HOOFDMENU = [("Werkwijze", "werkwijze"), ("Kraamcadeauboxen", "kraamcadeauboxen"), ("Prematuurkleding", "prematuurkleding"), ("Babynest", "babynest"), ("Inspiratie", "inspiratie"), ("Contact", "contact")]
HEADER_VANAF = 1280  # gemeten: vanaf deze breedte passen de zes links naast het logo (logo krimpt niet)
MENU_SUBS = [("Het atelier", "werkwijze#atelier"), ("Hoe ik werk", "werkwijze#hoe-ik-werk"), ("Personaliseren", "werkwijze#personaliseren"), 
             ("Thema's", "kraamcadeauboxen#themas"), ("Formaten en prijzen", "kraamcadeauboxen#formaten"), ("Zo werkt het", "kraamcadeauboxen#werkwijze"),
             # brief 2026-11-15-inspiratie-projecten (criterium 12): de subitems van Inspiratie gaan naar de projectpagina's
             ("Kleding", "inspiratie-kleding"), ("Knuffels, swaddles en babynest", "inspiratie-knuffels-en-babynest"), ("Siliconen en hangers", "inspiratie-siliconen-en-hangers"), ("Kraamcadeauboxen", "inspiratie-kraamcadeauboxen")]
INKT = "rgb(32, 32, 32)"
WIT = "rgb(255, 255, 255)"

def nieuwe_pagina(browser, pagina, b=1440, h=900, touch=False, **extra):
    ctx = browser.new_context(viewport={"width": b, "height": h}, has_touch=touch, is_mobile=touch, **extra)
    ctx.add_init_script(INTRO_WEG)
    page = ctx.new_page()
    page.goto(url(pagina), wait_until="load")
    page.wait_for_timeout(500)
    return ctx, page

def schoon_doel(href):
    """'werkwijze.html#x' of '/werkwijze' -> 'werkwijze'"""
    return href.split("#")[0].split("?")[0].lstrip("/").replace(".html", "")

def controleer_bestanden():
    """Criteria 4 en 5: _redirects (301 rechtstreeks naar het eindadres), sitemap, canonicals, oude pagina's weg."""
    regels = {}
    for r in (ROOT / "_redirects").read_text(encoding="utf-8").splitlines():
        d = r.split()
        if len(d) >= 3 and not r.startswith("#"):
            regels[d[0]] = (d[1], d[2])
    verwacht = {"/producten": "/", "/producten.html": "/", "/over": "/werkwijze", "/over.html": "/werkwijze", "/over-lux": "/werkwijze",
                "/kraamcadeaubox": "/kraamcadeauboxen", "/kraamcadeaubox.html": "/kraamcadeauboxen", "/aanbod": "/kraamcadeauboxen", "/aanbod/": "/kraamcadeauboxen",
                "/shop": "/kraamcadeauboxen", "/product-page/*": "/kraamcadeauboxen", "/klantenservice": "/contact", "/account/*": "/",
                "/portfolio": "/inspiratie", "/portfolio.html": "/inspiratie"}
    for pad, doel in verwacht.items():
        if regels.get(pad) != (doel, "301"):
            fouten.append(f"_redirects: {pad} hoort 301 naar {doel} te gaan ({regels.get(pad)})")
    for pad, (doel, _) in regels.items():  # geen tussenstap: het doel is zelf geen bron van een regel
        if doel in regels or doel.rstrip("/") + ".html" in regels:
            fouten.append(f"_redirects: {pad} -> {doel} heeft een tussenstap")
    for pad in ["/contact", "/werkwijze", "/kraamcadeauboxen", "/prematuurkleding", "/babynest", "/inspiratie"] + ["/" + x.replace(".html", "") for x in PROJECTPAGINAS]:
        if pad in regels:
            fouten.append(f"_redirects: er staat een regel voor {pad}; die blokkeert de pagina")
    for oud in OUDE_PAGINAS:
        if (ROOT / oud).exists():
            fouten.append(f"public/{oud} bestaat nog (hoort verwijderd te zijn; het oude adres geeft 301)")
    sitemap = (ROOT / "sitemap.xml").read_text(encoding="utf-8")
    locs = re.findall(r"<loc>https://www\.luxmini\.nl([^<]*)</loc>", sitemap)
    if sorted(locs) != sorted(["/", "/werkwijze", "/kraamcadeauboxen", "/prematuurkleding", "/babynest", "/inspiratie", "/contact", "/privacy"] + ["/" + x.replace(".html", "") for x in PROJECTPAGINAS]):
        fouten.append(f"sitemap.xml: adressen zijn {locs}")
    for pagina in HOOFDPAGINAS[1:]:
        html = (ROOT / pagina).read_text(encoding="utf-8")
        schoon = pagina.replace(".html", "")
        for patroon in [f'<link rel="canonical" href="https://www.luxmini.nl/{schoon}">', f'<meta property="og:url" content="https://www.luxmini.nl/{schoon}">']:
            if patroon not in html:
                fouten.append(f"{pagina}: canonical of og:url met het schone adres ontbreekt ({patroon})")
        if not re.search(r"<title>[^<]+</title>", html) or 'name="description"' not in html:
            fouten.append(f"{pagina}: eigen <title> of meta description ontbreekt")
    for f in (PROJECT / "src").glob("*.js"):
        tekst = f.read_text(encoding="utf-8")
        if "/?verzonden=fout#contact" in tekst or "'/#contact'" in tekst:
            fouten.append(f"src/{f.name}: verwijst nog naar het oude formulier op de homepage")
    if "<form" in (ROOT / "index.html").read_text(encoding="utf-8"):
        fouten.append("index.html: er staat nog een <form> op de homepage (hoort alleen op contact.html)")
    # criterium 9 en 24: LET OP bij de prijs en bij de tijdelijke foto op Prematuurkleding
    prem = (ROOT / "prematuurkleding.html").read_text(encoding="utf-8")
    # brief 2026-11-07 (A2, A3): het oude prijsblok staat als commentaar met LET OP (terugzetten als Carien een prijs geeft);
    # brief 2026-11-14-goedkeuringen-teksten (criterium 18): de neutrale zin is goedgekeurd (Carst 14 nov.) en staat er zonder
    # "wacht op akkoord" direct erboven
    if not re.search(r"<!--\s*LET OP:[^>]*prijsrichtlijn[^>]*nog niet bekend[^>]*terugzetten[^>]*-->\s*<!--\s*<p class=\"prijs\">Prijsrichtlijn: \[prijs\]</p>\s*-->", prem):
        fouten.append("prematuurkleding.html: het oude prijsblok staat er niet als commentaar met een LET OP-opmerking (terugzetten als Carien een prijs geeft)")
    prijszin = re.search(r"(<!--(?:(?!-->).)*-->\s*)?<p class=\"klein prijs-zin\">De prijs hangt af van de maat en de stof\.[^<\[]*</p>", prem, re.S)
    if not prijszin:
        fouten.append("prematuurkleding.html: de prijszin 'De prijs hangt af van de maat en de stof.' ontbreekt")
    elif prijszin.group(1) and "wacht op akkoord" in prijszin.group(1):
        fouten.append("prematuurkleding.html: boven de prijszin staat nog 'wacht op akkoord' (goedgekeurd door Carst, 14 nov.)")
    # brief 2026-11-14-prematuur-fotos (criterium 5): de tijdelijke foto (het broekje) en zijn LET OP zijn weg; 001 toont een echte prematuurfoto
    if "p-broekje-kleur" in prem or re.search(r"LET OP:[^>]*tijdelijke foto", prem):
        fouten.append("prematuurkleding.html: de tijdelijke foto p-broekje-kleur of zijn LET OP staat er nog (vervangen door prematuur-regenboog-setje, brief 2026-11-14-prematuur-fotos)")
    nest = (ROOT / "babynest.html").read_text(encoding="utf-8")
    # besluit Carst 14 nov. (brief 2026-11-14-babynest-media-en-logo): titel, beschrijving, quote, werkwijzestappen en de richtprijs
    # zijn goedgekeurd (geen LET OP meer); de koppen en zinnen van 001–003 wachten nog op Carien
    if "[prijs]" in nest or re.search(r"LET OP:[^>]*(prijsrichtlijn|titel en beschrijving|werkwijzeteksten|producttekst van de homepage)", nest):
        fouten.append("babynest.html: er staat nog een plaatshouder of een LET OP bij goedgekeurde tekst (titel, quote, prijs, werkwijze)")
    if not re.search(r"LET OP: wacht op akkoord Carien \(koppen en zinnen van 001–003\)", nest):
        fouten.append("babynest.html: de teksten van 001–003 hebben geen LET OP 'wacht op akkoord Carien'")
    home = (ROOT / "index.html").read_text(encoding="utf-8")
    if not re.search(r"<!--\s*LET OP:[^>]*tijdelijke foto[^>]*-->\s*<div class=\"kern-beeld\"><div class=\"kern-masker\"><img src=\"assets/img/p-broekje-kleur", home):
        fouten.append("index.html: de tijdelijke foto p-broekje-kleur bij Prematuurkleding heeft geen LET OP-opmerking")
    # brief 2026-11-14-goedkeuringen-teksten (criterium 18): de teksten van het drieluik en Handwerk zijn goedgekeurd (Carst 14 nov.)
    # en hebben geen "wacht op akkoord" meer; bij Handwerk blijft een smallere LET OP over de foto's. Ook de herotabjes, de
    # pijl-link "Zo personaliseert Carien" en de linkteksten bij Inspiratie zijn goedgekeurd (Carst 14 nov., open vraag 1)
    for id_ in ["kraamcadeauboxen", "prematuurkleding", "babynest", "technieken"]:
        blok = re.search(r'<section id="' + id_ + r'".*?</section>', home, re.S)
        if not blok:
            fouten.append(f"index.html: sectie #{id_} ontbreekt")
        elif "wacht op akkoord" in blok.group(0):
            fouten.append(f"index.html: sectie #{id_} heeft nog 'wacht op akkoord' (goedgekeurd door Carst, 14 nov.)")
    blok = re.search(r'<section id="inspiratie".*?</section>', home, re.S)
    if not blok or "LET OP" in blok.group(0):
        fouten.append("index.html: sectie #inspiratie ontbreekt of heeft nog een LET OP (linkteksten goedgekeurd door Carst, 14 nov.)")
    if re.search(r"<!--\s*LET OP:[^>]*(nieuwe linktekst|wacht op akkoord)", home):
        fouten.append("index.html: er staat nog een LET OP over een goedgekeurde tekst of linktekst (Carst, 14 nov.)")
    handwerk = re.search(r'<section id="technieken".*?</section>', home, re.S)
    if not handwerk or not re.search(r"<!--\s*LET OP:[^>]*foto's[^>]*belettering op kleding[^>]*tijdelijke foto[^>]*-->", handwerk.group(0)):
        fouten.append("index.html: bij Handwerk ontbreekt de LET OP over de foto's (belettering op kleding, tijdelijke prematuurfoto)")
    if 'Speels en levendig' not in home or '"Borduren"' not in home and '>Borduren<' not in home:
        fouten.append("index.html: 'Speels en levendig — Borduren' staat niet meer bij Handwerk")
    drie = re.search(r'<section id="producten".*?\n</section>', home, re.S)
    if not drie or re.search(r'<img(?![^>]*loading="lazy")[^>]*>', drie.group(0)):
        fouten.append("index.html: niet alle foto's in het drieluik hebben loading=\"lazy\"")
    if "nest-lijst" in home or "ig-babynest.jpg" in (drie.group(0) if drie else ""):
        fouten.append("index.html: het drieluik heeft nog de kleine ingelijste babynestfoto (wens Carst 14 nov.: net zo vol als de andere kolommen)")
    box = (ROOT / "kraamcadeauboxen.html").read_text(encoding="utf-8")
    # brief 2026-12-05-fotos-stoffen-maten (criterium 17): de lijntekening is vervangen door een echte foto, de LET OP is weg
    if "product-tekening" in box or not re.search(r'<li class="product"><img class="p-douchehandschoen"[^>]*data-src="assets/img/p-douchehandschoen-kleur-600\.jpg"', box):
        fouten.append("kraamcadeauboxen.html: de douchehandschoen in de productrij heeft geen foto (p-douchehandschoen-kleur-600.jpg) of nog de lijntekening")
    if re.search(r"<!--\s*LET OP:[^>]*douchehandschoen", box):
        fouten.append("kraamcadeauboxen.html: de LET OP over de foto van de douchehandschoen staat er nog (foto aangeleverd door Carien, 5 dec.)")
    if "Douchehandschoen" not in (PROJECT / "docs" / "fotolijst.md").read_text(encoding="utf-8"):
        fouten.append("docs/fotolijst.md: de opname 'Douchehandschoen' ontbreekt")
    contact = (ROOT / "contact.html").read_text(encoding="utf-8")
    # brief 2026-11-14-goedkeuringen-teksten (criterium 18): de formuliervelden voor prematuurkleding en babynest zijn
    # goedgekeurd (Carst 14 nov.) en hebben geen LET OP meer; de velden zelf staan er nog
    for stuk, veld in [("prematuurkleding", "prem_maat"), ("babynest", "nest_stof")]:
        if re.search(r"<!--\s*LET OP:[^>]*" + stuk, contact, re.I):
            fouten.append(f"contact.html: de formuliervelden voor {stuk} hebben nog een LET OP-opmerking (goedgekeurd door Carst, 14 nov.)")
        if f'name="{veld}"' not in contact:
            fouten.append(f"contact.html: het veld {veld} ({stuk}) ontbreekt")
    # criterium 8: "wacht op akkoord Carien" nergens meer (herotabjes goedgekeurd: Carst 14 nov., open vraag 1; de douchehandschoen
    # heeft sinds 5 dec. een foto, brief 2026-12-05-fotos-stoffen-maten)
    for pagina in ["index.html", "werkwijze.html", "prematuurkleding.html", "kraamcadeauboxen.html", "inspiratie.html", "contact.html", "privacy.html"]:
        html = (ROOT / pagina).read_text(encoding="utf-8")
        for m in re.finditer(r"<!--(?:(?!-->).)*?wacht op akkoord Carien(?:(?!-->).)*-->\s*(<[^>]*>)?", html, re.S):
            regel = html[:m.start()].count("\n") + 1
            fouten.append(f"{pagina} r. {regel}: 'wacht op akkoord Carien' staat er nog (goedgekeurd door Carst, 14 nov.)")
        if "wacht op akkoord Carien" in html:
            fouten.append(f"{pagina}: 'wacht op akkoord Carien' staat er nog (goedgekeurd door Carst, 14 nov.)")
    # criterium 10 en 11: de quote op Inspiratie is Cariens zin van de oude site; de oude quote is overal weg
    insp = (ROOT / "inspiratie.html").read_text(encoding="utf-8")
    st = re.search(r'<section class="statement[^"]*".*?</section>', insp, re.S)
    if not st or not re.search(r'<p class="quote">“Hoe bijzonder is het om één van de eerste pakjes voor iemand te mogen maken\.”</p>\s*<span class="caps">Carien Geurts —</span>\s*<a class="pijl" href="werkwijze\.html#atelier">', st.group(0)):
        fouten.append("inspiratie.html: het atelierstatement heeft niet de quote 'Hoe bijzonder is het om één van de eerste pakjes voor iemand te mogen maken.' met Carien Geurts en de pijl-link")
    elif "LET OP" in st.group(0):
        fouten.append("inspiratie.html: bij het atelierstatement staat nog een LET OP")
    for f in ROOT.rglob("*"):
        if f.is_file() and f.suffix in (".html", ".js", ".css", ".txt", ".xml"):
            t = f.read_text(encoding="utf-8", errors="ignore")
            for oud in ("Door dezelfde handen", "genaaid, geborduurd en beletterd"):
                if oud in t:
                    fouten.append(f"{f.relative_to(ROOT)}: '{oud}' komt nog voor")
    # brief 2026-11-14-formulier-botbescherming, criterium 13: data-sitekey gevuld als en alleen als de <noscript>-regel actief is
    vakken = re.findall(r'class="turnstile-vak" data-sitekey="([^"]*)"', contact)
    noscript_actief = '<noscript><p class="noscript-melding">' in re.sub(r"<!--.*?-->", "", contact, flags=re.S)
    if len(vakken) != 1:
        fouten.append(f"contact.html: verwacht precies één Turnstile-vak met data-sitekey, gevonden {len(vakken)}")
    elif bool(vakken[0]) != noscript_actief:
        fouten.append("contact.html: data-sitekey en de <noscript>-regel horen samen te gaan (site key ingevuld ⇔ markeringen TURNSTILE-NOSCRIPT weg; docs/formulier-beveiliging.md)")
    elif not vakken[0] and not re.search(r"<!--TURNSTILE-NOSCRIPT\s*<noscript><p class=\"noscript-melding\">.*?</noscript>\s*TURNSTILE-NOSCRIPT-->", contact, re.S):
        fouten.append("contact.html: de <noscript>-regel voor Turnstile staat er niet (in commentaar met de markeringen TURNSTILE-NOSCRIPT)")
    if "noscript-melding" in contact:
        kop = contact.find('<p class="label">Stuur een bericht</p>')
        if not (0 <= kop < contact.find("noscript-melding") < contact.find("<form")):
            fouten.append("contact.html: de <noscript>-regel staat niet direct onder de kop van 002, vóór het formulier")

def controleer_logo_groot():
    """Brief 2026-11-14-babynest-media-en-logo (B, criterium 29): de header van elke openbare pagina heeft het gewone logo
    (alt "LUX mini") en de grote versies "LUX" (wit en donker, alt=""), de aria-label blijft; het bestand is minstens 2 x zo breed als de weergave."""
    for pagina in PAGINAS:
        tekst = (ROOT / pagina).read_text(encoding="utf-8")
        kop = re.search(r'<header class="site-header[^"]*">.*?</header>', tekst, re.S)
        logo = re.search(r'<a class="logo" href="[^"]+" aria-label="LUX mini, naar de homepage">(.*?)</a>', kop.group(0) if kop else "", re.S)
        if not logo:
            fouten.append(f"{pagina}: header-logo zonder aria-label 'LUX mini, naar de homepage'")
            continue
        binnen = logo.group(1)
        groot = re.search(r'<span class="logo-groot">(.*?)</span>', binnen, re.S)
        if 'alt="LUX mini"' not in binnen or not groot:
            fouten.append(f"{pagina}: header-logo mist het gewone logo (alt 'LUX mini') of de grote versie (.logo-groot)")
            continue
        imgs = re.findall(r'<img [^>]*>', groot.group(1))
        srcs = sorted(re.search(r'src="[^"]*?([^/"]+)"', i).group(1) for i in imgs)
        if srcs != ["logo-lux-groot-donker.png", "logo-lux-groot-wit.png"] or any('alt=""' not in i for i in imgs):
            fouten.append(f"{pagina}: de grote logoversies (wit en donker, alt=\"\") ontbreken ({srcs})")
    for naam in ["logo-lux-groot-wit.png", "logo-lux-groot-donker.png"]:
        breedte = bestandsbreedte("assets/img/" + naam)
        if not breedte or breedte < 2 * 110 * 880 / 334:  # weergave hooguit 110 px hoog (ca. 290 px breed): in 2x scherp
            fouten.append(f"{naam}: {breedte} px breed, minder dan 2 x de grootste weergave")

LEES_HEADER = """() => { const l = document.querySelector('.site-header .logo').getBoundingClientRect();
  return [[...document.querySelectorAll('.site-header .menu a')].map(a => { const r = a.getBoundingClientRect();
    return [a.textContent.trim(), a.getAttribute('href'), a.getAttribute('aria-current'), getComputedStyle(a).display !== 'none' && r.height > 0, Math.round(r.top), Math.round(r.left)]; }), Math.round(l.right)]; }"""

def controleer_navigatie(browser):
    """Criterium 4: zes links op één regel vanaf HEADER_VANAF (daaronder alleen de burger, nergens een tweede regel),
    aria-current, menu met subitems overal gelijk, ankers met de kop in beeld, menu zonder scrollen, tikdoelen 44 px."""
    menus = {}
    for pagina in PAGINAS:
        ctx, page = nieuwe_pagina(browser, pagina)
        tag = f"{pagina} [navigatie]"
        links, logo = page.evaluate(LEES_HEADER)
        if [(t, schoon_doel(h)) for t, h, *_ in links] != HOOFDMENU or not all(l[3] for l in links):
            fouten.append(f"{tag}: header heeft niet precies Werkwijze, Kraamcadeauboxen, Prematuurkleding, Babynest, Inspiratie en Contact als zichtbare links ({[l[:2] for l in links]})")
        elif len({l[4] for l in links}) != 1 or min(l[5] for l in links) <= logo:
            fouten.append(f"{tag}: op 1440 px staan de zes links niet op één regel naast het logo ({links})")
        if any("#" in l[1] for l in links):
            fouten.append(f"{tag}: een hoofdlink in de header is een anker")
        huidig = [schoon_doel(l[1]) for l in links if l[2] == "page"]
        verwacht = [pagina.replace(".html", "")] if pagina.replace(".html", "") in dict((s, 1) for _, s in HOOFDMENU) else []
        if pagina in PROJECTPAGINAS:
            verwacht = ["inspiratie"]  # projectpagina's horen bij Inspiratie (brief 2026-11-15-inspiratie-projecten, criterium 8)
        if huidig != verwacht:
            fouten.append(f"{tag}: aria-current staat op {huidig}, verwacht {verwacht}")
        alle_current = page.evaluate("() => [...document.querySelectorAll('[aria-current]')].map(a => a.closest('.site-header, .menu-rij') ? 'header' : 'elders')")  # brief 2026-11-06: ook de menu-rij naast de burger
        if any(c != "header" for c in alle_current):
            fouten.append(f"{tag}: aria-current staat ook buiten de hoofdnavigatie (bijv. op een subitem met dezelfde naam)")
        if huidig:
            stijl = page.eval_on_selector('.site-header .menu a[aria-current="page"]', "a => [getComputedStyle(a).textDecorationLine, getComputedStyle(a).textUnderlineOffset]")
            if "underline" not in stijl[0] or stijl[1] != "6px":
                fouten.append(f"{tag}: de huidige pagina is niet onderstreept met 6 px afstand ({stijl})")
        menus[pagina] = page.eval_on_selector_all("#menu-scherm a", "els => els.map(a => [a.textContent.trim(), a.getAttribute('href'), a.closest('.menu-sub') ? 1 : 0])")
        ctx.close()
    # vanaf HEADER_VANAF één regel naast het logo (logo op volle breedte, links vóór de burger); daaronder alleen de burger
    for b, h in [(HEADER_VANAF, 800), (1366, 768), (1920, 1080), (HEADER_VANAF - 1, 800), (1024, 768), (768, 1024)]:
        for pagina in ["index.html", "prematuurkleding.html", "inspiratie.html", "contact.html"]:
            ctx, page = nieuwe_pagina(browser, pagina, b, h)
            links, logo = page.evaluate(LEES_HEADER)
            zichtbaar = [l for l in links if l[3]]
            extra = page.evaluate("""() => { const l = document.querySelector('.site-header .logo img').getBoundingClientRect(), bu = document.querySelector('.burger').getBoundingClientRect();
              const as = [...document.querySelectorAll('.site-header .menu a')].filter(a => a.getBoundingClientRect().height > 0);
              return [Math.round(l.width), as.length ? Math.round(Math.max(...as.map(a => a.getBoundingClientRect().right))) : 0, Math.round(bu.left), document.documentElement.scrollWidth]; }""")
            if b >= HEADER_VANAF and (len(zichtbaar) != 6 or len({l[4] for l in zichtbaar}) != 1 or min(l[5] for l in zichtbaar) <= logo or extra[1] > extra[2] or extra[0] < 110 or extra[3] > b):
                fouten.append(f"{pagina} [{b} px]: de zes links staan niet op één regel tussen het volle logo en de burger ({links}, logo/rechts/burger/breedte {extra})")
            if b < HEADER_VANAF and (zichtbaar or not page.is_visible(".burger")):
                fouten.append(f"{pagina} [{b} px]: er horen alleen de burger en geen headerlinks te staan ({zichtbaar})")
            ctx.close()
    norm = lambda m: [(t, schoon_doel(h) + ("#" + h.split("#")[1] if "#" in h else "")) for t, h, _ in m]
    basis = norm(menus["index.html"])
    for pagina, m in menus.items():
        if norm(m) != basis:
            fouten.append(f"{pagina} [navigatie]: het menu over het hele scherm wijkt af van dat op de homepage")
    hoofd = [(t, schoon_doel(h)) for t, h, sub in menus["index.html"] if not sub and "#" not in h and not h.startswith(("http", "tel:", "mailto:"))]
    if hoofd != HOOFDMENU:
        fouten.append(f"index.html [navigatie]: hoofditems in het menu kloppen niet ({hoofd})")
    subs = [(t, schoon_doel(h) + ("#" + h.split("#")[1] if "#" in h else "")) for t, h, sub in menus["index.html"] if sub]
    if subs != MENU_SUBS:
        fouten.append(f"index.html [navigatie]: subitems in het menu kloppen niet ({subs})")
    if any(t == "De kraamcadeaubox" for t in page_tekst_menu_koppen()):
        fouten.append("index.html [navigatie]: het blok 'De kraamcadeaubox' staat nog in de rechterkolom van het menu")
    # 1440 x 900: alle hoofditems en subitems zonder scrollen in beeld; subitems 16 px Libre Caslon Text, 24 px ingesprongen
    ctx, page = nieuwe_pagina(browser, "index.html", reduced_motion="reduce")
    page.click(".burger"); page.wait_for_timeout(500)
    st = page.evaluate("""() => { const m = document.getElementById('menu-scherm');
      const as = [...m.querySelectorAll('.menu-nav a')]; const z = a => { const r = a.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; };
      const hoofd = m.querySelector('.menu-nav > ul > li > a').getBoundingClientRect().left, sub = m.querySelector('.menu-sub a');
      return [as.length, as.filter(a => !z(a)).map(a => a.textContent.trim()), m.scrollHeight - m.clientHeight,
              Math.round(sub.getBoundingClientRect().left - hoofd), getComputedStyle(sub).fontSize, getComputedStyle(sub).fontFamily.split(',')[0]]; }""")
    if st[0] != 16 or st[1] or st[2] > 0:  # 6 hoofditems + 10 subitems (Wat ik maak is weg)
        fouten.append(f"index.html [1440 x 900, menu]: niet alle hoofd- en subitems staan zonder scrollen in beeld ({st[:3]})")
    if abs(st[3] - 24) > 2 or st[4] != "16px" or "Libre Caslon Text" not in st[5]:
        fouten.append(f"index.html [1440 x 900, menu]: subitems niet 24 px ingesprongen in Libre Caslon Text 16 px ({st[3:]})")
    ctx.close()
    # elk subitem landt op het juiste anker met de kop van die sectie in beeld (1440 x 900)
    ctx, page = nieuwe_pagina(browser, "index.html", reduced_motion="reduce")
    for t, h, sub in menus["index.html"]:
        if not sub:
            continue
        page.click(".burger"); page.wait_for_timeout(400)
        page.click(f"#menu-scherm a[href='{h}']")
        page.wait_for_load_state("load"); page.wait_for_timeout(900)
        if "#" not in h:  # projectpagina van Inspiratie: komt op die pagina uit met de projectnaam als h1
            stand = page.evaluate("() => [location.pathname, (document.querySelector('h1') || {}).textContent]")
            if not stand[0].endswith(h) or (stand[1] or "").strip() != t:
                fouten.append(f"menu-subitem {t} -> {h}: komt niet op de projectpagina uit ({stand})")
            continue
        anker = h.split("#")[1]
        stand = page.evaluate("""a => { const s = document.getElementById(a); if (!s) return null;
          const k = s.querySelector('h1, h2, .label'); const r = (k || s).getBoundingClientRect();
          return [location.hash, r.top >= 0 && r.top < innerHeight - 40]; }""", anker)
        if not stand or stand[0] != "#" + anker or not stand[1]:
            fouten.append(f"menu-subitem {t} -> {h}: komt niet op het anker uit met de kop in beeld ({stand})")
    ctx.close()
    # mobiel: zes hoofditems en WhatsApp zonder scrollen in beeld, subitems verborgen
    ctx, page = nieuwe_pagina(browser, "index.html", 390, 844, True, reduced_motion="reduce")
    page.click(".burger"); page.wait_for_timeout(500)
    zicht = page.evaluate("""() => {
      const z = e => { const r = e.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; };
      return [[...document.querySelectorAll('.menu-nav > ul > li > a')].map(z), z(document.querySelector('.menu-kolom a[href^="https://wa.me"]')),
              [...document.querySelectorAll('.menu-sub a')].some(a => a.getBoundingClientRect().height > 0)]; }""")
    if not all(zicht[0]) or len(zicht[0]) != 6 or not zicht[1]:
        fouten.append(f"index.html [mobiel, menu]: zes hoofditems en WhatsApp staan niet zonder scrollen in beeld ({zicht})")
    if zicht[2]:
        fouten.append("index.html [mobiel, menu]: subitems horen op mobiel verborgen te zijn")
    ctx.close()
    # tikdoelen op touch (390 en 768): header, burger, balk, menu over het hele scherm en footer minimaal 44 px
    for b, h in [(390, 844), (768, 1024)]:
        for pagina in ["index.html", "babynest.html", "inspiratie-kleding.html"]:
            ctx, page = nieuwe_pagina(browser, pagina, b, h, True, reduced_motion="reduce")
            meet = """sel => [...document.querySelectorAll(sel)].map(e => { const r = e.getBoundingClientRect(); return [e.textContent.trim().slice(0, 20) || e.className, Math.round(r.width), Math.round(r.height)]; }).filter(x => x[1] > 0 && x[2] > 0)"""
            klein = []
            for sel in [".site-header a", ".burger", ".site-footer a"]:
                klein += [x for x in page.evaluate(meet, sel) if x[2] < 44 or (sel == ".burger" and x[1] < 44)]
            page.evaluate("window.scrollTo(0, document.body.scrollHeight / 2)"); page.wait_for_timeout(500)
            klein += [x for x in page.evaluate(meet, ".balk a") if x[2] < 44]
            page.click(".burger"); page.wait_for_timeout(500)
            klein += [x for x in page.evaluate(meet, "#menu-scherm a, .burger") if x[2] < 44]
            if klein:
                fouten.append(f"{pagina} [{b} px, touch]: tikdoelen lager of smaller dan 44 px: {klein[:5]}")
            ctx.close()

def page_tekst_menu_koppen():
    return re.findall(r'<p class="menu-kop">([^<]+)</p>', (ROOT / "index.html").read_text(encoding="utf-8"))

# pijl-links op de homepage die zonder aanwijzen zichtbaar moeten zijn (min. 44 px, dekking 1, in beeld na scrollen)
HOME_PIJLEN = [("#" + i, None, d) for i, _, _, d, _ in DRIELUIK] + [("#technieken", "Zo personaliseert Carien", "werkwijze.html#personaliseren"),
              ("#inspiratie", "Bekijk alle inspiratie", "inspiratie.html"), ("#inspiratie", "Stuur Carien een bericht", "contact.html#formulier")]

def pijl_meer(page, tag):
    """Elke pijl-link in de productblokken, Inspiratie en contact is zichtbaar zonder aanwijzen, min. 44 px en gaat naar het juiste doel."""
    for sectie, tekst, doel in HOME_PIJLEN:
        zoek = f"() => [...document.querySelectorAll('{sectie} a.pijl')].find(a => {'true' if tekst is None else repr(tekst) + ' === a.textContent.trim()'})"
        page.evaluate(f"() => {{ const a = ({zoek})(); if (a) a.scrollIntoView({{ block: 'center', behavior: 'instant' }}); }}")
        page.wait_for_timeout(1600)  # opkomen bij scrollen duurt 0,9 s; op mobiel stap 2 van het drieluik 1,4 s (brief 2026-11-15-homepage-mobiel-tweetraps)
        st = page.evaluate(f"""() => {{ const a = ({zoek})();
          if (!a) return null; const c = getComputedStyle(a), r = a.getBoundingClientRect();
          let o = 1; for (let e = a; e; e = e.parentElement) o *= parseFloat(getComputedStyle(e).opacity);
          return [a.getAttribute('href'), r.height, c.visibility, o, r.width, r.top >= 0 && r.bottom <= innerHeight]; }}""")
        if not st:
            fouten.append(f"{tag}: pijl-link {tekst or ''} ontbreekt in {sectie}"); continue
        href, hoogte, zicht, dekking, breedte, inbeeld = st
        if href != doel or hoogte < 43.5 or zicht != "visible" or float(dekking) < 1 or breedte == 0 or not inbeeld:
            fouten.append(f"{tag}: pijl-link in {sectie} niet goed zichtbaar, te laag of verkeerd doel ({st})")

HOME_LABELS = ["Producten", "Handwerk", "Inspiratie", "Instagram"]

def controleer_algemeen(page, tag, pagina, naam):
    """Per pagina en scherm: data-labels, pijl-links 44 px, lopende tekst 16 px, homepage-opbouw."""
    if page.query_selector(".balk"):
        zonder = page.evaluate("() => [...document.querySelectorAll('main > section')].filter(s => !s.hasAttribute('data-label')).length")
        if zonder:
            fouten.append(f"{tag}: {zonder} sectie(s) zonder data-label")
    laag = page.evaluate("""() => [...document.querySelectorAll('main a.pijl, main a[href^="#"]')].filter(a => a.offsetParent !== null && getComputedStyle(a).visibility === 'visible')
      .map(a => [a.textContent.trim(), a.getBoundingClientRect().height]).filter(x => x[1] < 43.5)""")
    if laag:
        fouten.append(f"{tag}: pijl-links of ankerlinks lager dan 44 px: {laag[:4]}")
    klein = page.evaluate("""() => [...document.querySelectorAll('main p.klein, main .verhaal, main .hoe-copy, main .gegevens-kolom p, main .pagina-prijs, main .werk figcaption')]
      .filter(p => p.offsetParent !== null && parseFloat(getComputedStyle(p).fontSize) < 16).map(p => p.textContent.trim().slice(0, 30))""")
    if klein:
        fouten.append(f"{tag}: lopende tekst kleiner dan 16 px: {klein[:3]}")
    if pagina == "index.html":
        # brief 2026-11-06: hero, 001 Producten, 002 Technieken, 003 Inspiratie, 004 Instagram
        labels = page.evaluate("() => [...document.querySelectorAll('main [data-label]')].map(e => e.getAttribute('data-label').replace(/<[^>]+>/g, '').trim())")
        zicht = page.evaluate("() => [...document.querySelectorAll('main .label')].map(e => e.textContent.replace(/\\s+/g, ' ').trim())")
        if labels != ["LUX mini"] + HOME_LABELS or not page.query_selector("main > section:first-child .hero[data-wissel]"):
            fouten.append(f"{tag}: volgorde van de secties is {labels}, verwacht de hero en dan {HOME_LABELS}")
        if zicht != HOME_LABELS:
            fouten.append(f"{tag}: zichtbare labels zijn {zicht}")
        hrefs = page.evaluate("""() => [...document.querySelectorAll('main a.pijl')].map(a => [a.textContent.trim(), a.getAttribute('href')])""")
        for tekst, doel in [("Over Carien", "werkwijze.html#atelier"), ("Bekijk alle inspiratie", "inspiratie.html"), ("Stuur Carien een bericht", "contact.html#formulier")]:
            gevonden = [h for t, h in hrefs if t == tekst]
            if len(gevonden) != 1 or gevonden[0] != doel:
                fouten.append(f"{tag}: '{tekst}' gaat naar {gevonden}, verwacht één keer {doel}")
        for anker in ["contact", "inspiratie", "kraamcadeaubox", "prematuur", "babynest", "babykleding", "siliconen"]:
            if not page.query_selector(f"#{anker}"):
                fouten.append(f"{tag}: id='{anker}' ontbreekt op de homepage (oude links)")
        controleer_home(page, tag, naam)
        pijl_meer(page, tag)
        page.evaluate("window.scrollTo(0, 0)")

def lees_laag(page):
    return page.evaluate("getComputedStyle(document.querySelector('.achtergrond')).backgroundColor")

def norm_kleur(page, k):
    return page.evaluate("k => { const d = document.createElement('div'); d.style.color = k; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; }", k)

# Witte tekst over een foto: verberg de tekst, lees de pixels onder de tekst en reken het contrast met wit uit
# (95e percentiel van de helderheid, dus de lichtste plekken tellen). Zonder extra Python-pakketten: de browser decodeert.
CONTRAST_JS = """async ([png, rand]) => {
  const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data;
  const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const L = []; for (let i = 0; i < d.length; i += 16) L.push(0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]));
  L.sort((a, b) => a - b); const p = L[Math.floor(L.length * 0.95)];
  return 1.05 / (p + 0.05); }"""

def contrast_wit_over_foto(page, tekst_sel, foto_sel):
    import base64
    vak = page.evaluate("""([t, f]) => { const a = document.querySelector(t).getBoundingClientRect(), b = document.querySelector(f).getBoundingClientRect();
      const x = Math.max(a.left, b.left), y = Math.max(a.top, b.top), r = Math.min(a.right, b.right), o = Math.min(a.bottom, b.bottom);
      return r - x > 4 && o - y > 4 ? { x, y, width: r - x, height: o - y } : null; }""", [tekst_sel, foto_sel])
    if not vak:
        return None  # de tekst ligt niet over de foto
    page.evaluate("s => document.querySelector(s).style.visibility = 'hidden'", tekst_sel)
    png = base64.b64encode(page.screenshot(clip=vak)).decode()
    page.evaluate("s => document.querySelector(s).style.visibility = ''", tekst_sel)
    return page.evaluate(CONTRAST_JS, [png, 0])

LEES_TABS_SLIDER = "() => [...document.querySelectorAll('.slider [role=\"tab\"]')].map(t => t.getAttribute('aria-selected'))"
MAAK_RIJEN = [("babykleding", "inspiratie-kleding.html"), ("siliconen", "inspiratie-siliconen-en-hangers.html"), ("babynest", "babynest.html"),
              ("prematuur", "prematuurkleding.html"), ("kraamcadeaubox", "kraamcadeauboxen.html")]

WERKWIJZE_VERHAAL = ("Ik ben Carien Geurts, moeder van twee dochters en oma van vier kleinkinderen. Jarenlang maakte ik kleding voor mezelf en mijn kinderen. "
    "Sinds er kleinkinderen zijn, maak ik met veel plezier de babyuitzet en de eerste pakjes, en nu ook voor anderen. "
    "Mijn passie is maatwerk in (prematuur)babykleding: net iets anders en persoonlijks.")
WERKWIJZE_QUOTE = "“Hoe bijzonder is het om één van de eerste pakjes voor iemand te mogen maken.”"

def controleer_werkwijze(browser):
    """Criterium 7 (en de oude Over-controles): kop, verhaal, Hoe ik werk, slider en Wat ik maak."""
    ctx, page = nieuwe_pagina(browser, "werkwijze.html")
    tag = "werkwijze.html [desktop]"
    links, rechts, w, h = page.evaluate("""() => { const f = document.querySelector('.over-kop-foto').getBoundingClientRect();
      return [f.left, document.documentElement.clientWidth - f.right, f.width, f.height]; }""")
    if abs(links - rechts) > 8 or abs(w - 480) > 2 or abs(h - 720) > 2:
        fouten.append(f"{tag}: kopfoto niet gecentreerd of niet 480 x 720 ({links:.0f}/{rechts:.0f}, {w:.0f} x {h:.0f})")
    lcp = page.evaluate("() => { const i = document.querySelector('.over-kop-foto img'); return [i.getAttribute('fetchpriority'), !!i.getAttribute('srcset'), i.getAttribute('loading')]; }")
    if lcp[0] != "high" or not lcp[1] or lcp[2] == "lazy":
        fouten.append(f"{tag}: de kopfoto is niet de LCP-afbeelding met fetchpriority=high en srcset ({lcp})")
    kop = page.evaluate("() => [document.querySelector('h1').textContent.trim(), document.querySelector('.over-kop .kop-xl').textContent.replace(/\\s+/g, ' ').trim()]")
    if kop != ["Werkwijze", "Van de eerste pakjes voor haar kleinkinderen tot maatwerk voor jou"]:
        fouten.append(f"{tag}: h1 of kop klopt niet ({kop})")
    c = contrast_wit_over_foto(page, ".over-kop .kop-xl", ".over-kop-foto")
    if c is not None and c < 3:
        fouten.append(f"{tag}: de witte kop over de foto haalt maar {c:.2f}:1 (minimaal 3:1)")
    if page.evaluate("() => /review|★/i.test(document.querySelector('main').textContent)"):
        fouten.append("werkwijze.html: er staat iets dat op een review lijkt")
    verhaal = page.inner_text(".verhaal")
    if "moeder van twee dochters en oma van vier kleinkinderen" not in verhaal or "net iets anders en persoonlijks." not in verhaal:
        fouten.append("werkwijze.html: het verhaal van Carien is niet de bestaande tekst")
    # atelierboekje (brief 2026-11-14-werkwijze-boekje): hetzelfde boek als Babynest, alleen bestaande tekst, drie foto's zonder EXIF, geen fotorij
    boek = page.evaluate("""() => { const s = document.querySelector('#atelier'); const n = t => t.replace(/\\s+/g, ' ').trim();
      return { klassen: [...s.classList].sort(), verhaal: n(s.querySelector('.verhaal').textContent), quotes: [...s.querySelectorAll('.quote')].map(q => n(q.textContent)),
        strook: [...s.querySelectorAll('.kaft-strook')].map(e => n(e.textContent)), kop: s.querySelectorAll('h2, figcaption, .masthead').length,
        fotos: ['.kaft-voor img', '.kaft-achter img', '.blad-rechts img'].map(q => s.querySelector(q)).map(i => [i.getAttribute('src'), i.naturalWidth || +i.getAttribute('width'), i.naturalHeight || +i.getAttribute('height')]),
        fotorij: document.querySelectorAll('#fotorij, #atelier .carrousel, [aria-controls="fotorij"]').length, achtergrond: s.getAttribute('data-achtergrond') }; }""")
    if not {"atelier", "boekje", "media", "op-wit"} <= set(boek["klassen"]) or boek["achtergrond"] != "#C3CFBC":
        fouten.append(f"{tag}: 001 is niet het atelierboekje (klassen {boek['klassen']}, achtergrond {boek['achtergrond']})")
    if boek["verhaal"] != WERKWIJZE_VERHAAL or boek["quotes"] != [WERKWIJZE_QUOTE] or boek["strook"] != ["LUX mini · Atelier"] or boek["kop"]:
        fouten.append(f"{tag}: tekst in het atelierboekje is niet precies het verhaal, de quote (één keer) en 'LUX mini · Atelier' ({boek})")
    if [f[0] for f in boek["fotos"]] != ["assets/img/atelier-carien-label.jpg", "assets/img/atelier-carien-detail.jpg", "assets/img/atelier-borduurmachine-scherm.jpg"] \
            or any(f[1:] != [768, 960] for f in boek["fotos"]):
        fouten.append(f"{tag}: foto's in het atelierboekje kloppen niet ({boek['fotos']})")
    for f in ["atelier-carien-label.jpg", "atelier-carien-detail.jpg", "atelier-borduurmachine-scherm.jpg"]:
        data = (ROOT / "assets" / "img" / f).read_bytes()
        if b"Exif\0\0" in data or b"GPS" in data:
            fouten.append(f"werkwijze.html: {f} bevat nog EXIF- of GPS-gegevens")
    if boek["fotorij"] or re.search(r"\.fotorij|\.atelier-vak", (ROOT / "assets" / "css" / "style.css").read_text(encoding="utf-8")):
        fouten.append("werkwijze.html: de oude fotorij (#fotorij, .fotorij, .atelier-vak of knoppen) staat er nog")
    secties = page.evaluate("() => [...document.querySelectorAll('main > section')].map(s => [s.id, s.getAttribute('data-label').replace(/<[^>]+>/g, '').trim()])")
    if secties != [["", "Werkwijze"], ["atelier", "Het atelier"], ["hoe-ik-werk", "Hoe ik werk"], ["personaliseren", "Personaliseren"], ["contact", "Contact"]]:
        fouten.append(f"{tag}: volgorde of labels van de secties kloppen niet ({secties})")
    # criterium 7: geen dubbele onderdelen (wat van de homepage verhuisde staat er alleen als het er nog niet stond) en geen lege secties
    dubbel = page.evaluate("""() => { const tel = s => document.querySelectorAll('main ' + s).length;
      const koppen = [...document.querySelectorAll('main h2')].map(h => h.textContent.replace(/\\s+/g, ' ').trim());
      const quotes = [...document.querySelectorAll('main .quote')].map(q => q.textContent.trim());
      const leeg = [...document.querySelectorAll('main > section')].filter(s => !s.innerText.trim() && !s.querySelector('img')).map(s => s.id);
      return [tel('.verhaal'), tel('.hoe'), tel('.slider'), tel('.maak-lijst'), tel('.kernwaarden, .uitgelicht, .sferen, .hoverlijst'),
              koppen.filter((k, i) => koppen.indexOf(k) !== i), quotes.filter((k, i) => quotes.indexOf(k) !== i), leeg]; }""")
    if dubbel[:5] != [1, 1, 1, 0, 0] or dubbel[5] or dubbel[6] or dubbel[7]:
        fouten.append(f"{tag}: dubbele of lege onderdelen op Werkwijze (verhaal, hoe, slider, wat ik maak, homepage-blokken, dubbele koppen, dubbele quotes, lege secties: {dubbel})")
    for oud in ["atelier", "hoe-ik-werk"]:
        if not page.query_selector(f"#{oud}"):
            fouten.append(f"werkwijze.html: anker #{oud} ontbreekt (oude adressen /over#)")
    # oude adressen /producten#… landen op de homepage (besluit Carst 5 nov.: Wat ik maak weg)
    home = (ROOT / "index.html").read_text(encoding="utf-8")
    for oud in ["babykleding", "siliconen", "babynest", "prematuur", "kraamcadeaubox", "contact", "inspiratie"]:
        if f'id="{oud}"' not in home:
            fouten.append(f"index.html: anker #{oud} ontbreekt (oude adressen /producten#)")
    # Hoe ik werk: aanwijzen wisselt niet, klik, Enter en Spatie wel
    page.eval_on_selector("#hoe-ik-werk", "e => e.scrollIntoView()"); page.wait_for_timeout(300)
    lees = "() => [[...document.querySelectorAll('.hoe-tab')].map(t => t.getAttribute('aria-selected')), [...document.querySelectorAll('.hoe-stap')].map(s => getComputedStyle(s).visibility)]"
    page.hover(".hoe-tab:nth-child(2)"); page.wait_for_timeout(500)
    if page.evaluate(lees)[0] != ["true", "false", "false"]:
        fouten.append(f"{tag}: aanwijzen wisselt de stap in Hoe ik werk")
    page.click(".hoe-tab:nth-child(2)"); page.wait_for_timeout(600)
    if page.evaluate(lees) != [["false", "true", "false"], ["hidden", "visible", "hidden"]]:
        fouten.append(f"{tag}: klik op stap 2 toont niet stap 2 ({page.evaluate(lees)})")
    page.focus(".hoe-tab:nth-child(2)"); page.keyboard.press("ArrowDown"); page.keyboard.press("Enter"); page.wait_for_timeout(600)
    if page.evaluate(lees)[0] != ["false", "false", "true"]:
        fouten.append(f"{tag}: Enter op stap 3 wisselt niet")
    page.keyboard.press("ArrowUp"); page.keyboard.press(" "); page.wait_for_timeout(600)
    if page.evaluate(lees)[0] != ["false", "true", "false"]:
        fouten.append(f"{tag}: Spatie op stap 2 wisselt niet")
    groot = page.evaluate("() => { const r = document.querySelector('.hoe-foto img').getBoundingClientRect(); return [r.width, r.height]; }")
    if max(groot[0] / 1800, groot[1] / 900) > 1.001:
        fouten.append(f"{tag}: achtergrondfoto in Hoe ik werk wordt vergroot ({groot})")
    # Personaliseren: dezelfde slider als op de homepage, met eigen id's; alleen klik, Enter of Spatie wisselt
    ids = page.evaluate("() => [...document.querySelectorAll('#personaliseren [id]')].map(e => e.id)")
    index_ids = re.findall(r'id="([^"]+)"', (ROOT / "index.html").read_text(encoding="utf-8"))
    if len(ids) != 4 or set(ids) & set(index_ids) or len(set(page.evaluate("() => [...document.querySelectorAll('[id]')].map(e => e.id)"))) != page.evaluate("() => document.querySelectorAll('[id]').length"):
        fouten.append(f"{tag}: de slider heeft geen eigen unieke id's ({ids})")
    controleer_tabbladen(page, f"{tag} [Personaliseren]", False)
    page.focus(".slider [role='tab']:nth-of-type(1)"); page.keyboard.press("ArrowRight"); page.keyboard.press("ArrowRight"); page.wait_for_timeout(300)
    if page.evaluate(LEES_TABS_SLIDER) != ["true", "false", "false"]:
        fouten.append(f"{tag}: pijltoetsen wisselen de slider (alleen Enter of Spatie hoort te wisselen)")
    page.keyboard.press("Enter"); page.wait_for_timeout(1500)
    if page.evaluate(LEES_TABS_SLIDER) != ["false", "false", "true"]:
        fouten.append(f"{tag}: Enter op Siliconen wisselt de slider niet ({page.evaluate(LEES_TABS_SLIDER)})")
    page.keyboard.press("ArrowLeft"); page.keyboard.press(" "); page.wait_for_timeout(1500)
    if page.evaluate(LEES_TABS_SLIDER) != ["false", "true", "false"]:
        fouten.append(f"{tag}: Spatie op Belettering wisselt de slider niet ({page.evaluate(LEES_TABS_SLIDER)})")
    ctx.close()
    # Wat ik maak is weg (besluit Carst 5 nov.): de producttekst staat alleen nog op de homepage
    if (ROOT / "werkwijze.html").read_text(encoding="utf-8").count("maak-rij"):
        fouten.append("werkwijze.html: 'Wat ik maak' staat er nog (besluit Carst: weghalen)")
    # 390 x 844: h1 "Werkwijze" en de kop in het eerste scherm, de kop onder de foto
    ctx, page = nieuwe_pagina(browser, "werkwijze.html", 390, 844, True)
    st = page.evaluate("""() => { const f = document.querySelector('.over-kop-foto').getBoundingClientRect(), k = document.querySelector('.over-kop .kop-xl').getBoundingClientRect(), h = document.querySelector('h1').getBoundingClientRect();
      return [k.top >= f.bottom, h.top >= 0 && k.bottom <= innerHeight, [...document.querySelectorAll('.hoe-stap')].map(s => getComputedStyle(s).visibility === 'visible' && s.offsetHeight > 0), !!document.querySelector('.hoe-tabs:not([hidden])')]; }""")
    if not st[0]:
        fouten.append("werkwijze.html [mobiel]: de kop staat over de foto in plaats van eronder")
    if not st[1]:
        fouten.append("werkwijze.html [mobiel]: h1 'Werkwijze' en de kop staan niet samen in het eerste scherm (390 x 844)")
    if st[2] != [True, True, True] or st[3]:
        fouten.append(f"werkwijze.html [mobiel]: de drie stappen staan niet onder elkaar ({st})")
    ctx.close()

THEMA_KLEUREN_VERBODEN = {"rgb(188, 133, 101)"}  # terracotta
THEMAS = ["Giraf", "Vos", "Tulp", "Wilde blaadjes", "Framboos", "Regenboog", "Wilgentakjes", "Blaadjes en bloemen"]
# volgorde van de pagina (feedback Carst 6 nov. 14:28, F4): kop, statementfoto, 001 formaten (salie), 002 wat er in de box kan
# (producten en stoffen), 003 thema's (twee kolommen breed: desktop sets van vier, tablet sets van twee; brief 2026-11-14), 004 zo werkt het, 005 contact
BOX_SECTIES = [["", "Kraamcadeauboxen"], ["", "Met naam"], ["formaten", "Kies je formaat"], ["in-de-box", "Wat er in de box kan"],
               ["themas", "Thema's"], ["werkwijze", "Zo werkt het"], ["contact", "Contact"]]
LEES_THEMAS = """() => { const s = document.querySelector('#themas'); const kaarten = [...s.querySelectorAll('.themacarrousel li')];
  return { kaarten: kaarten.map(k => { const i = k.querySelector('img'), r = i.getBoundingClientRect();
      return [(k.querySelector('figcaption') || {}).textContent, i.getAttribute('src') || i.getAttribute('data-src'), i.getAttribute('srcset') || i.getAttribute('data-srcset') || '', i.getAttribute('width'), r.width, r.height, Math.round(r.left), i.getAttribute('alt') || '']; }),
    links: [...s.querySelectorAll('a.pijl')].map(a => [a.textContent.trim(), a.getAttribute('href')]),
    lopend: s.querySelectorAll('.lopend, .lopend-spoor, .thema-lopend').length + document.querySelectorAll('main section.thema').length,
    rij: (() => { const r = s.querySelector('.themacarrousel'); return r ? [r.getAttribute('role'), r.getAttribute('aria-label'), r.tabIndex, r.scrollWidth > r.clientWidth, getComputedStyle(r).scrollSnapType, r.clientWidth] : null; })(),
    knoppen: [...s.querySelectorAll('.carrousel-knop')].map(k => [k.getAttribute('aria-label'), Math.round(k.getBoundingClientRect().width), Math.round(k.getBoundingClientRect().height), k.offsetParent !== null]),
    laag: s.getAttribute('data-achtergrond') || getComputedStyle(s).backgroundColor }; }"""

def controleer_productrij():
    """Story 1 (issue #63, brief 2026-11-12-productrij-carrousel-en-maten): de productrij in 002 is een .carrousel zoals de
    stoffen (region met id, knoppen met aria-controls), zonder het oude data-scrollrij-gedrag."""
    for f in ROOT.rglob("*"):
        if f.suffix in (".html", ".js", ".css") and "data-scrollrij" in f.read_text(encoding="utf-8"):
            fouten.append(f"{f.relative_to(ROOT)}: data-scrollrij komt nog voor (de productrij is een .carrousel)")
    box = (ROOT / "kraamcadeauboxen.html").read_text(encoding="utf-8")
    for rij, naam in (("productenrij", "producten"), ("stoffenrij", "stoffen")):
        m = re.search(r'<div id="' + rij + r'" class="([^"]*)" role="region" aria-label="([^"]*)" tabindex="0">', box)
        if not m or "carrousel" not in m.group(1).split():
            fouten.append(f"kraamcadeauboxen.html: #{rij} is geen .carrousel-region met tabindex 0")
        for richting, label in (("-1", f"Vorige {naam}"), ("1", f"Volgende {naam}")):
            if not re.search(r'<button type="button" class="carrousel-knop" data-richting="' + richting + r'" aria-label="' + label + r'" aria-controls="' + rij + r'">', box):
                fouten.append(f"kraamcadeauboxen.html: knop '{label}' met aria-controls=\"{rij}\" ontbreekt")
    lijst = re.search(r'<div id="productenrij"[^>]*>\s*<ul class="producten" role="list">(.*?)</ul>', box, re.S)
    namen = re.findall(r'<p class="product-naam">([^<]+)</p>', lijst.group(1)) if lijst else []
    if [n.replace("&shy;", "") for n in namen] != ["Knuffel", "Swaddle", "Broekje", "Sjaaltje", "Shirtje", "Douchehandschoen", "Bijtring", "Speenkoord"]:
        fouten.append(f"kraamcadeauboxen.html: de productrij heeft niet de acht producten in de goede volgorde ({namen})")

# Brief 2026-11-14-walvis-uit-assortiment: Walvis is uit het assortiment. Nergens in public/ (HTML, JS, CSS, bestandsnamen van
# assets/img) of src/ mag "walvis" nog voorkomen; enige uitzondering is exact de alt-tekst van de sfeerfoto pers-stoffen.jpg.
WALVIS_UITZONDERING = 'alt="Vier stoffen met prints van vosjes, walvissen en blaadjes"'

def controleer_walvis():
    for f in sorted((ROOT / "assets" / "img").rglob("*")):
        if "walvis" in f.name.lower():
            fouten.append(f"{f.relative_to(PROJECT)}: bestandsnaam met 'walvis' (Walvis is uit het assortiment)")
    for map_ in (ROOT, PROJECT / "src"):
        for f in sorted(map_.rglob("*")):
            if not f.is_file() or f.suffix not in (".html", ".js", ".mjs", ".css", ".json", ".txt", ".xml"):
                continue
            for nr, regel in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
                rest = regel
                if f.parent == ROOT and f.suffix == ".html":
                    rest = re.sub(r'<img [^>]*src="assets/img/pers-stoffen\.jpg"[^>]*>', lambda m: m.group(0).replace(WALVIS_UITZONDERING, ""), rest)
                if "walvis" in rest.lower():
                    fouten.append(f"{f.relative_to(PROJECT)}:{nr}: 'walvis' komt nog voor (Walvis is uit het assortiment)")

def controleer_themas(browser):
    """F4 (feedback Carst 6 nov. 14:28): volgorde kop, statementfoto, formaten (lichte kleur, geen terracotta, buren verschillend),
    wat er in de box kan, thema's in sets (scroll-snap, knoppen met een muis, mobiel één per keer), zo werkt het, contact.
    Brief 2026-11-14-walvis-uit-assortiment (besluit Carst 14 nov. 13:31, "Eén raster"): acht thema's, twee kolommen breed;
    desktop sets van vier, tablet sets van twee, mobiel één per keer (vervangt "sets van drie")."""
    ctx, page = nieuwe_pagina(browser, "kraamcadeauboxen.html", 390, 844, True)
    zicht = page.evaluate("""() => { const p = [...document.querySelectorAll('.pagina-kop p')].find(p => p.textContent.trim() === 'Vier formaten, van € 35 tot € 80.');
      if (!p) return null; const r = p.getBoundingClientRect(); return r.bottom <= innerHeight; }""")
    if not zicht:
        fouten.append(f"kraamcadeauboxen.html [mobiel]: 'Vier formaten, van € 35 tot € 80.' staat niet in het eerste scherm ({zicht})")
    if page.inner_text("h1").strip().lower() != "kraamcadeauboxen":
        fouten.append(f"kraamcadeauboxen.html: h1 is '{page.inner_text('h1')}', verwacht Kraamcadeauboxen")
    if page.query_selector(".hero, .hoverlijst, .kaarten"):
        fouten.append("kraamcadeauboxen.html: collage, hoverlijst of kaarten staan nog op de pagina")
    # 390: de statementfoto sluit direct aan op de intro en komt na hooguit één keer scrollen in beeld
    st = page.evaluate("""() => { const k = document.querySelector('main > section.pagina-kop'), s = k && k.nextElementSibling;
      if (!s || !s.matches('.statement')) return null; const a = k.getBoundingClientRect(), b = s.getBoundingClientRect();
      return [Math.round(b.top - a.bottom), Math.round(b.top), !!s.querySelector('img') && s.querySelector('img').complete, s.textContent.includes('Met naam en geboortedatum, op de producten en zelfs op de doos.')]; }""")
    if not st or abs(st[0]) > 1 or st[1] > 844 * 1.5 or not st[2] or not st[3]:
        fouten.append(f"kraamcadeauboxen.html [mobiel]: de statementfoto staat niet direct na de intro (verschil, top, geladen, tekst: {st})")
    ctx.close()
    for naam, (b, h, touch, kolommen) in {"desktop": (1440, 900, False, 4), "tablet": (768, 1024, True, 2), "mobiel": (390, 844, True, 1)}.items():
        ctx, page = nieuwe_pagina(browser, "kraamcadeauboxen.html", b, h, touch, reduced_motion="reduce")
        tag = f"kraamcadeauboxen.html [{naam}]"
        secties = page.evaluate("() => [...document.querySelectorAll('main > section')].map(s => [s.id, s.getAttribute('data-label').replace(/<[^>]+>/g, '').trim()])")
        if secties != BOX_SECTIES:
            fouten.append(f"{tag}: volgorde van de secties is {secties}, verwacht {BOX_SECTIES}")
        th = page.evaluate(LEES_THEMAS)
        if [k[0] for k in th["kaarten"]] != THEMAS:
            fouten.append(f"{tag}: thema's zijn {[k[0] for k in th['kaarten']]}, verwacht {THEMAS}")
        zicht = [k for k in th["kaarten"] if k[6] >= -1 and k[6] + k[4] <= b + 1]  # helemaal in beeld
        if len(zicht) != kolommen:
            fouten.append(f"{tag}: {len(zicht)} thema's helemaal in beeld, verwacht {kolommen} (een set)")
        rij = th["rij"]
        if not rij or rij[:3] != ["region", "Thema's", 0] or not rij[3] or "x" not in rij[4] or "mandatory" not in rij[4]:
            fouten.append(f"{tag}: de themarij is geen horizontaal scrollbare region met scroll-snap en tabindex ({rij})")
        if naam == "desktop" and (len(th["knoppen"]) != 2 or any(k[1] < 44 or k[2] < 44 or not k[3] or not k[0] for k in th["knoppen"])):
            fouten.append(f"{tag}: pijlknoppen vorige/volgende (44 px, aria-label) ontbreken ({th['knoppen']})")
        if naam != "desktop" and any(k[3] for k in th["knoppen"]):
            fouten.append(f"{tag}: op touch horen geen pijlknoppen te staan (vegen)")
        for naam_t, src, srcset, w, kb, kh, _, alt in th["kaarten"]:
            breedte = bestandsbreedte(src)
            if str(breedte) != str(w) or kb > breedte + 0.5 or "-600.jpg 600w" not in srcset or abs(kb / kh - 4 / 3) > .02 or naam_t not in alt:
                fouten.append(f"{tag}: thema {naam_t}: foto {kb:.0f} x {kh:.0f} (bestand {breedte}, width={w}), geen 4:3, geen 600w-versie of alt zonder naam")
        if th["links"] != [["Vraag je thema aan", "contact.html?onderwerp=kraamcadeaubox#formulier"]]:
            fouten.append(f"{tag}: onder de thema's hoort één pijl-link 'Vraag je thema aan' naar het formulier ({th['links']})")
        if th["lopend"]:
            fouten.append(f"{tag}: er staan nog lopende regels of losse themasecties ({th['lopend']})")
        if norm_kleur(page, th["laag"]) in THEMA_KLEUREN_VERBODEN:
            fouten.append(f"{tag}: de thema's staan op terracotta")
        kleuren = page.evaluate("() => [...document.querySelectorAll('main > section')].map(s => s.getAttribute('data-achtergrond') || '')")
        if not kleuren[2] or kleuren[2].upper() == "#FFFFFF" or norm_kleur(page, kleuren[2]) in THEMA_KLEUREN_VERBODEN:
            fouten.append(f"{tag}: 001 formaten staat niet op een lichte paletkleur ({kleuren[2]})")
        # binnen de rand (eerste thema onder het label, laatste van de set eindigt op de rechterkant van het label); van de eerste
        # tegel van de volgende set staat alleen een stukje in de rand rechts in beeld (desktop en tablet minstens 40 px)
        st = page.evaluate(f"""() => {{ const ts = [...document.querySelectorAll('.themacarrousel li')].map(l => l.getBoundingClientRect()); const l = document.querySelector('#themas .label').getBoundingClientRect(); const n = {kolommen};
          return [Math.round(ts[0].left - l.left), Math.round(ts[n - 1].right - l.right), Math.round(ts[n].left - l.right), Math.round(Math.max(0, Math.min(innerWidth, ts[n].right) - ts[n].left))]; }}""")
        if abs(st[0]) > 1 or (naam != "mobiel" and (abs(st[1]) > 1 or st[2] <= 0 or st[3] < 40)):
            fouten.append(f"{tag}: themarij niet binnen de rand of de volgende set kijkt niet alleen in de rand naar binnen (eerste t.o.v. label links, laatste van de set t.o.v. label rechts, begin volgende, zichtbaar deel: {st})")
        if naam == "desktop":
            # knop "volgende" schuift precies één set: het vijfde thema komt onder het label en "Volgende" is uit (twee sets)
            page.click(".carrousel-knop[aria-controls='themacarrousel'][data-richting='1']"); page.wait_for_timeout(600)
            vijf = page.evaluate("() => [Math.round(document.querySelectorAll('.themacarrousel li')[4].getBoundingClientRect().left - document.querySelector('#themas .label').getBoundingClientRect().left), document.querySelector(\".carrousel-knop[aria-controls='themacarrousel'][data-richting='1']\").getAttribute('aria-disabled')]")
            if abs(vijf[0]) > 2 or vijf[1] != "true":
                fouten.append(f"{tag}: na 'Volgende thema's' staat het vijfde thema niet onder het label of is 'Volgende' niet uit ({vijf})")
        ctx.close()

# Geen scherm zonder inhoud: elk venster langs de pagina toont tekst of een foto
LEEG_SCHERM = """() => { const els = [...document.querySelectorAll('main h1, main h2, main p, main a, main img, main li')].filter(e => e.offsetHeight > 0 && getComputedStyle(e).visibility === 'visible');
  const h = innerHeight, totaal = document.querySelector('main').getBoundingClientRect().bottom + scrollY, leeg = [];
  for (let y = 0; y + h * .5 < totaal; y += h * .5) {
    if (!els.some(e => { const r = e.getBoundingClientRect(), t = r.top + scrollY; return t < y + h && t + r.height > y; })) leeg.push(Math.round(y)); }
  return leeg; }"""

# Prematuurkleding en Babynest (criterium 2): kop -> voorbeeldfoto -> prijsrichtlijn -> Zo werkt het -> contact
PRODUCTPAGINAS = {
    "prematuurkleding.html": {"formulier": "contact.html?onderwerp=prematuurkleding#formulier", "h1": "Prematuurkleding", "foto_id": "maatwerk", "kleur": "#C3CFBC", "foto": "prematuur-regenboog-setje.jpg", "max_b": 480, "alt_prematuur": True,
                              # brief 2026-11-14-prematuur-fotos: 003 Voorbeelden erbij, Zo werkt het en Contact schuiven door
                              "secties": [["", "Prematuurkleding"], ["maatwerk", "Maatwerk"], ["prijs", "Prijs"], ["voorbeelden", "Voorbeelden"], ["zo-werkt-het", "Zo werkt het"], ["contact", "Contact"]]},
    # brief 2026-11-14-babynest-media-en-logo (A): drie blokken zoals het Media-overzicht van Stock; eigen controle hieronder
    "babynest.html": {"formulier": "contact.html?onderwerp=babynest#formulier", "h1": "Babynest", "foto_id": "babynest", "kleur": "#B5969E", "max_b": 384,
                      "fotos": ["babynest-boven.jpg", "babynest-dekentje.jpg", "babynest-stof-rits.jpg", "babynest-voorkant.jpg"], "media": True,
                      "blokken": [["babynest", "Het nest", "#B5969E", "Het nest", "Bespreek je idee", "contact.html?onderwerp=babynest#formulier"],
                                  ["stof", "De stof", "#C3CFBC", "De stof", "Bekijk de stoffen", "kraamcadeauboxen.html#stoffen"],
                                  ["dekentje", "Het dekentje", "#DEB799", "Het dekentje", "Vraag ernaar", "contact.html?onderwerp=babynest#formulier"]],
                      "secties": [["", "Babynest"], ["babynest", "Het nest"], ["stof", "De stof"], ["dekentje", "Het dekentje"],
                                  ["prijs", "Prijs"], ["zo-werkt-het", "Zo werkt het"], ["contact", "Contact"]]},
}

def controleer_productpagina(browser, pagina):
    """Criterium 2 (vervangt de controle 'max. 4 secties, prijs en WhatsApp in de kop' van Prematuurkleding)."""
    v = PRODUCTPAGINAS[pagina]
    # 390 x 844: h1, intro en 'Stuur Carien een bericht' in het eerste scherm; de foto na hooguit één keer scrollen in beeld
    ctx, page = nieuwe_pagina(browser, pagina, 390, 844, True)
    st = page.evaluate("""id => { const z = e => { if (!e) return false; const r = e.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; };
      const a = [...document.querySelectorAll('.pagina-kop a.pijl')].map(a => [a.textContent.trim(), a.getAttribute('href'), z(a)]);
      const q = document.querySelector('.pagina-kop .quote');
      return [document.querySelector('h1').textContent.trim(), z(q), a, getComputedStyle(q).color, parseFloat(getComputedStyle(q).fontSize)]; }""", v["foto_id"])
    if st[0] != v["h1"] or not st[1] or st[2] != [["Stuur Carien een bericht", v["formulier"], True]]:
        fouten.append(f"{pagina} [mobiel]: h1, intro of 'Stuur Carien een bericht' (naar het formulier) staan niet in het eerste scherm ({st[:3]})")
    if st[3] != WIT or st[4] < 24:
        fouten.append(f"{pagina} [mobiel]: de intro in de kop hoort wit vanaf 24 px ({st[3:]})")
    # in het eerste scherm of na één keer scrollen (een schermhoogte) staat minstens de helft van de foto in beeld
    delen = []
    for y in [0, 844]:
        page.evaluate(f"window.scrollTo(0, {y})"); page.wait_for_timeout(300)
        delen.append(page.evaluate("""id => { const r = document.querySelector('#' + id + ' .categorie-foto img').getBoundingClientRect();
          return Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) / r.height; }""", v["foto_id"]))
    if max(delen) < .5:
        fouten.append(f"{pagina} [mobiel]: de voorbeeldfoto is in het eerste scherm en na één keer scrollen maar voor {max(delen):.0%} in beeld (min. 50%)")
    ctx.close()
    for naam, (b, h, touch) in {"desktop": (1440, 900, False), "mobiel": (390, 844, True)}.items():
        ctx, page = nieuwe_pagina(browser, pagina, b, h, touch, reduced_motion="reduce")
        tag = f"{pagina} [{naam}]"
        secties = page.evaluate("() => [...document.querySelectorAll('main > section')].map(s => [s.id, s.getAttribute('data-label').replace(/<[^>]+>/g, '').trim(), s.getAttribute('data-achtergrond')])")
        if [x[:2] for x in secties] != v["secties"]:
            fouten.append(f"{tag}: volgorde van de secties is {[x[:2] for x in secties]}, verwacht {v['secties']}")
        elif secties[1][2] != v["kleur"]:
            fouten.append(f"{tag}: de fotosectie heeft kleur {secties[1][2]}, verwacht {v['kleur']}")
        st = page.evaluate("""id => { const i = document.querySelector('#' + id + ' .categorie-foto img'), r = i.getBoundingClientRect(), p = document.querySelector('#prijs .prijs-zin'), pa = document.querySelector('#prijs a.pijl'), ps = document.querySelector('#prijs');
          return [[...document.querySelectorAll('#' + id + ' a.pijl')].map(a => [a.textContent.trim(), a.getAttribute('href')]),
            [...document.querySelectorAll('main .stappen > li h2')].map(h => { const k = h.cloneNode(true); k.querySelectorAll('br').forEach(b => b.replaceWith(' ')); return k.textContent.replace(/\\s+/g, ' ').trim(); }),
            [...document.querySelectorAll('main a.pijl')].filter(a => a.textContent.trim() === 'Meer over de werkwijze').map(a => a.getAttribute('href')),
            i.getAttribute('src'), /prematuur/i.test(i.alt), r.width, i.getAttribute('width'), i.getAttribute('fetchpriority'), i.getAttribute('loading'),
            p ? [p.textContent.trim(), getComputedStyle(p).color, parseFloat(getComputedStyle(p).fontSize), getComputedStyle(p).fontFamily.split(',')[0].replace(/"/g, ''),
                 pa ? [pa.textContent.trim(), pa.getAttribute('href')] : null, ps.querySelector('.label').textContent.trim(), ps.getBoundingClientRect().height, innerHeight,
                 !!ps.querySelector('.prijs')] : null]; }""", v["foto_id"])
        if st[0] != [["Bespreek je idee", v["formulier"]]] or st[1] != ["Samen kiezen", "Persoonlijk maken", "Met zorg gemaakt"] or st[2] != ["werkwijze.html#hoe-ik-werk"]:
            fouten.append(f"{tag}: fotosectie of Zo werkt het klopt niet ({st[:3]})")
        # brief 2026-11-14-prematuur-fotos (besluit Carst): op Prematuurkleding is de foto echte prematuurkleding en noemt de alt dat;
        # op Babynest noemt de alt geen prematuurkleding
        if v["foto"] not in st[3] or st[4] != v["alt_prematuur"]:
            fouten.append(f"{tag}: voorbeeldfoto {v['foto']} ontbreekt of de alt-tekst noemt prematuurkleding {'niet' if v['alt_prematuur'] else 'wel'}")
        breedte = bestandsbreedte(st[3])
        if str(breedte) != str(st[6]) or st[5] > min(breedte, v["max_b"]) + 0.5 or st[7] != "high" or st[8] == "lazy":
            fouten.append(f"{tag}: voorbeeldfoto {st[5]:.0f} px breed (max. {v['max_b']}, bestand {breedte}, width={st[6]}) of niet de LCP-foto (fetchpriority={st[7]}, loading={st[8]})")
        # brief 2026-11-07 (A3–A5): sectie #prijs op 002 met een zin in inkt (Source Sans 3, min. 16 px, zonder "[" en zonder bedrag),
        # de pijl-link "Vraag naar de prijs" naar het formulier met onderwerp, label gelijk aan data-label, hooguit 0,5 schermhoogte
        p = st[9]
        if not p or p[1] != INKT or p[2] < 16 or p[3] != "Source Sans 3" or "[" in p[0] or re.search(r"€|\d", p[0]) or p[8]:
            fouten.append(f"{tag}: #prijs heeft geen zin in inkt (Source Sans 3, min. 16 px) zonder plaatshouder of bedrag ({p})")
        elif p[4] != ["Vraag naar de prijs", v["formulier"]] or p[5] != "Prijs":
            fouten.append(f"{tag}: #prijs heeft niet de pijl-link 'Vraag naar de prijs' naar {v['formulier']} of het label 'Prijs' ({p[4]}, {p[5]!r})")
        elif naam == "mobiel" and p[6] > 0.5 * p[7]:
            fouten.append(f"{tag}: #prijs is {p[6]:.0f} px hoog, meer dan een halve schermhoogte ({0.5 * p[7]:.0f} px)")
        leeg = page.evaluate(LEEG_SCHERM)
        if leeg:
            fouten.append(f"{tag}: scherm zonder inhoud vanaf y = {leeg}")
        ctx.close()

LEES_MEDIA = """() => { const b = [...document.querySelectorAll('main > section.media')];
  return b.map(s => { const z = s.querySelector('.media-zin'), cs = getComputedStyle(z), a = [...s.querySelectorAll('a.pijl')];
    const imgs = [...s.querySelectorAll('.media-object img')].map(i => { const r = i.getBoundingClientRect(); return [i.getAttribute('src'), r.width, i.getAttribute('width'), i.getAttribute('height'), i.getAttribute('loading'), i.alt]; });
    const pag = [...s.querySelectorAll('.blad, .kaft-voor')].filter(e => e.offsetWidth).map(e => e.getBoundingClientRect().width);
    const tekst = [...s.querySelectorAll('.media-rij > .label, .media-rij > h2, .media-zin, .media-rij > .pijl')].map(e => getComputedStyle(e).color);
    return { id: s.id, kleur: s.getAttribute('data-achtergrond'), label: s.querySelector('.media-rij > .label').textContent.trim(),
      h2: [...s.querySelectorAll('h2')].map(h => [h.textContent.trim(), getComputedStyle(h).fontFamily.split(',')[0].replace(/"/g, '')]),
      zin: [z.textContent.trim(), parseFloat(cs.fontSize), cs.fontFamily.split(',')[0].replace(/"/g, ''), z.getBoundingClientRect().width / parseFloat(cs.fontSize)],
      pijl: a.map(x => [x.textContent.trim(), x.getAttribute('href'), x.getBoundingClientRect().height]), knoppen: s.querySelectorAll('button').length,
      imgs, pag, tekst, obj: s.querySelector('.media-object').getBoundingClientRect().width, vak: document.querySelector('main').clientWidth }; }); }"""

def controleer_babynest(browser):
    """Brief 2026-11-14-babynest-media-en-logo (A, criterium 29): kop, 001–003 als boek, magazine en tablet, 004 Prijs (richtprijs,
    besluit Carst 14 nov.), 005 Zo werkt het, 006 Contact; maten, inkt, één h2/zin/pijl-link per blok, geen leeg scherm."""
    pagina = "babynest.html"
    v = PRODUCTPAGINAS[pagina]
    # 390 x 844: h1, quote en 'Stuur Carien een bericht' in het eerste scherm; het object van 001 na hooguit één keer scrollen in beeld
    ctx, page = nieuwe_pagina(browser, pagina, 390, 844, True)
    st = page.evaluate("""() => { const z = e => { if (!e) return false; const r = e.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; };
      const a = [...document.querySelectorAll('.pagina-kop a.pijl')].map(a => [a.textContent.trim(), a.getAttribute('href'), z(a)]);
      const q = document.querySelector('.pagina-kop .quote');
      return [document.querySelector('h1').textContent.trim(), z(q), a, getComputedStyle(q).color, parseFloat(getComputedStyle(q).fontSize)]; }""")
    if st[0] != v["h1"] or not st[1] or st[2] != [["Stuur Carien een bericht", v["formulier"], True]]:
        fouten.append(f"{pagina} [mobiel]: h1, quote of 'Stuur Carien een bericht' (naar het formulier) staan niet in het eerste scherm ({st[:3]})")
    if st[3] != WIT or st[4] < 24:
        fouten.append(f"{pagina} [mobiel]: de quote in de kop hoort wit vanaf 24 px ({st[3:]})")
    delen = []
    for y in [0, 844]:
        page.evaluate(f"window.scrollTo(0, {y})"); page.wait_for_timeout(300)
        delen.append(page.evaluate("""() => { const r = document.querySelector('#babynest .media-object').getBoundingClientRect();
          return Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) / r.height; }"""))
    if max(delen) < .5:
        fouten.append(f"{pagina} [mobiel]: het boek van 001 is in het eerste scherm en na één keer scrollen maar voor {max(delen):.0%} in beeld (min. 50%)")
    ctx.close()
    for naam, (b, h, touch) in {"desktop": (1440, 900, False), "tablet": (768, 1024, True), "mobiel": (390, 844, True)}.items():
        ctx, page = nieuwe_pagina(browser, pagina, b, h, touch, reduced_motion="reduce")
        tag = f"{pagina} [{naam}]"
        secties = page.evaluate("() => [...document.querySelectorAll('main > section')].map(s => [s.id, s.getAttribute('data-label').replace(/<[^>]+>/g, '').trim()])")
        if secties != v["secties"]:
            fouten.append(f"{tag}: volgorde van de secties is {secties}, verwacht {v['secties']}")
        blokken = page.evaluate(LEES_MEDIA)
        for blok, (id_, label, kleur, kop, pijl, href) in zip(blokken, v["blokken"]):
            btag = f"{tag} #{id_}"
            if [blok["id"], blok["label"], blok["kleur"]] != [id_, label, kleur]:
                fouten.append(f"{btag}: id, label of kleur klopt niet ({blok['id']}, {blok['label']}, {blok['kleur']})")
            if blok["h2"] != [[kop, "Libre Caslon Display"]] or blok["knoppen"]:
                fouten.append(f"{btag}: niet precies één kop '{kop}' in Libre Caslon Display, of er staan knoppen in ({blok['h2']}, {blok['knoppen']})")
            z = blok["zin"]
            if z[1] < 16 or z[2] != "Source Sans 3" or z[3] > 75 * .55:
                fouten.append(f"{btag}: de zin is niet Source Sans 3 vanaf 16 px met regels van hooguit 75 tekens ({z})")
            if [x[:2] for x in blok["pijl"]] != [[pijl, href]] or any(x[2] < 44 for x in blok["pijl"]):
                fouten.append(f"{btag}: pijl-link is niet '{pijl}' naar {href} met een tikdoel van 44 px ({blok['pijl']})")
            if any(c != INKT for c in blok["tekst"]):
                fouten.append(f"{btag}: tekst op de lichte tint is niet inkt ({blok['tekst']})")
            for src, br, w, hh, lazy, alt in blok["imgs"]:
                if not any(f in src for f in v["fotos"]) or (w, hh) != ("768", "960") or lazy != "lazy" or not alt:
                    fouten.append(f"{btag}: foto {src} zonder width/height 768 x 960, loading=lazy of alt")
                if br > 768.5:
                    fouten.append(f"{btag}: foto {src} {br:.0f} px breed, breder dan het bestand (768)")
            if naam == "desktop" and (any(x > v["max_b"] + .5 for x in blok["pag"]) or blok["obj"] > blok["vak"] * .41):
                fouten.append(f"{btag}: pagina breder dan {v['max_b']} px of objectvak breder dan 40% ({blok['pag']}, {blok['obj']:.0f} van {blok['vak']})")
            if naam == "mobiel" and abs(blok["obj"] - 326) > 1:
                fouten.append(f"{btag}: object op 390 px is {blok['obj']:.0f} px breed (verwacht 326)")
            if naam == "tablet" and blok["obj"] > 560.5:
                fouten.append(f"{btag}: object op tablet is {blok['obj']:.0f} px breed (max. 560)")
        if len(blokken) != 3:
            fouten.append(f"{tag}: {len(blokken)} Media-blokken in plaats van 3")
        # 004 Prijs: richtprijs als eigen regel (kop-m, ca. 32 px), de zin in inkt (Source Sans 3, min. 16 px) en "Vraag naar de prijs"
        p = page.evaluate("""() => { const s = document.querySelector('#prijs'), r = s.querySelector('.prijs-richt'), z = s.querySelector('.prijs-zin'), a = s.querySelector('a.pijl');
          return [r ? r.textContent.replace(/\\s+/g, ' ').trim() : null, r ? parseFloat(getComputedStyle(r).fontSize) : 0, z ? z.textContent.trim() : null, z ? getComputedStyle(z).color : null,
            z ? parseFloat(getComputedStyle(z).fontSize) : 0, a ? [a.textContent.trim(), a.getAttribute('href')] : null, s.querySelector('.label').textContent.trim(),
            s.getBoundingClientRect().height, innerHeight]; }""")
        if p[0] != "Richtprijs € 105" or not 30 <= p[1] <= 34 or p[2] != "De prijs kan iets wijzigen, afhankelijk van de stof en extra wensen." or p[3] != INKT or p[4] < 16 \
                or p[5] != ["Vraag naar de prijs", v["formulier"]] or p[6] != "Prijs":
            fouten.append(f"{tag}: #prijs heeft niet de richtprijs (ca. 32 px), de zin in inkt en 'Vraag naar de prijs' ({p})")
        elif naam == "mobiel" and p[7] > 0.5 * p[8]:
            fouten.append(f"{tag}: #prijs is {p[7]:.0f} px hoog, meer dan een halve schermhoogte ({0.5 * p[8]:.0f} px)")
        st = page.evaluate("""() => [[...document.querySelectorAll('main .stappen > li h2')].map(h => { const k = h.cloneNode(true); k.querySelectorAll('br').forEach(b => b.replaceWith(' ')); return k.textContent.replace(/\\s+/g, ' ').trim(); }),
          [...document.querySelectorAll('#contact img')].map(i => [i.getAttribute('src'), i.alt]),
          [...document.querySelectorAll('main a.pijl')].filter(a => a.textContent.trim() === 'Meer over de werkwijze').map(a => a.getAttribute('href'))]""")
        if st[0] != ["Samen kiezen", "Persoonlijk maken", "Met zorg gemaakt"] or len(st[1]) != 1 or "babynest-voorkant.jpg" not in st[1][0][0] or not st[1][0][1] \
                or st[2] != ["werkwijze.html#hoe-ik-werk"]:
            fouten.append(f"{tag}: Zo werkt het (met 'Meer over de werkwijze' naar werkwijze.html#hoe-ik-werk) of de contactfoto (babynest-voorkant.jpg met alt) klopt niet ({st})")
        alts = page.evaluate("() => [...document.querySelectorAll('main img')].map(i => i.alt).filter(Boolean)")
        if len(alts) != len(set(alts)):
            fouten.append(f"{tag}: dezelfde alt-tekst wordt meer dan eens voorgelezen ({[a for a in alts if alts.count(a) > 1]})")
        leeg = page.evaluate(LEEG_SCHERM)
        if leeg:
            fouten.append(f"{tag}: scherm zonder inhoud vanaf y = {leeg}")
        ctx.close()

def controleer_prematuur(browser):
    for pagina in PRODUCTPAGINAS:
        if PRODUCTPAGINAS[pagina].get("media"):
            controleer_babynest(browser)
        else:
            controleer_productpagina(browser, pagina)

# Inspiratie als projecten (brief 2026-11-15-inspiratie-projecten; vervangt de controle van de vier groepen in metselwerk).
# Overzicht: vier projecttegels (eigen vlak in een lichte tint, één link per tegel, foto 4:3); projectpagina's: kop met uitleg,
# alle foto's van de groep niet bijgesneden en nooit vergroot, pijl-links naar het formulier, volgend project en contact.
OP_MAAT = "contact.html?onderwerp=iets-op-maat-laten-maken#formulier"
PROJECTEN = [
    {"id": "kleding", "naam": "Kleding", "kort": "Kleding", "pagina": "inspiratie-kleding.html", "licht": "#DEB799", "diep": "#C88654",
     "uitleg": "Maatwerk in (prematuur)babykleding: net iets anders en persoonlijks. Samen kies je wat het wordt, en in welke stof, kleur en maat. Een naam, geboortedatum of klein figuurtje, geborduurd op kleding, knuffels en zakjes. Carien maakt elk stuk met de hand in haar atelier in Ospel.",
     "links": [["Bespreek je idee", OP_MAAT]],
     "fotos": ["p-sjaaltje-kleur", "p-shirtje-kleur", "p-shirtje-roze-kleur-vierkant", "p-broekje-kleur", "p-broekje-vos", "ig-outfit-ladder", "ig-jasje-teddy", "ig-jasje-tricot",
                "kleding-shirtje-oker", "kleding-body-bootjes"]},  # nieuwe foto's van Carien: brief 2026-12-05-fotos-stoffen-maten
    {"id": "textiel", "naam": "Knuffels, swaddles en babynest", "kort": "Knuffels", "pagina": "inspiratie-knuffels-en-babynest.html", "licht": "#B5969E", "diep": "#AE8C94",
     "uitleg": "Een knuffel en swaddle met naam, of een babynest in de stof en kleur die jij kiest. Een naam, geboortedatum of klein figuurtje, geborduurd op kleding, knuffels en zakjes. Knuffel en swaddle zitten in elke kraamcadeaubox. Een eigen stof of kleur is altijd bespreekbaar.",
     "links": [["Bespreek je idee", OP_MAAT]],
     "fotos": ["p-swaddle-open-kleur", "p-knuffel-naam", "ig-babynest", "p-swaddle-strik-kleur", "knuffel-taupe", "douchehandschoen-gezichtje"]},
    {"id": "siliconen", "naam": "Siliconen en hangers", "kort": "Siliconen", "pagina": "inspiratie-siliconen-en-hangers.html", "licht": "#B4B19A", "diep": "#999575",
     "uitleg": "Bijtring, speenkoord, sleutelhanger, Maxi-Cosi-hanger en mobiel, in jouw kleuren en met naam. Altijd met naam of eigen detail. Een bijtring of speenkoord kan ook in de kraamcadeaubox van € 80.",
     "links": [["Bespreek je idee", OP_MAAT]],
     "fotos": ["p-bijtring-kleur", "p-bijtring-giraf-kleur", "p-bijtring-naam", "ig-bijtringen", "ig-speenkoord-paardje", "ig-charme-blauw", "ig-charme-roze", "speenkoord-regenboog", "speenkoord-giraf"]},
    {"id": "boxen", "naam": "Kraamcadeauboxen", "kort": "Cadeauboxen", "pagina": "inspiratie-kraamcadeauboxen.html", "licht": "#C3CFBC", "diep": "#839C75",
     "uitleg": "Een box vol handgemaakte babyproducten in één thema, met de naam en geboortedatum van de baby. Zelfs de doos is persoonlijk. Vier formaten, van € 35 tot € 80. Een kraamcadeaubox wordt binnen 7 werkdagen verzonden.",
     "links": [["Bekijk thema's en prijzen", "kraamcadeauboxen.html"], ["Bespreek je idee", "contact.html?onderwerp=kraamcadeaubox#formulier"]],
     "fotos": ["hero-box-open", "hero-box-dicht", "box-giraf", "box-vos", "box-tulp", "box-wilde-blaadjes", "box-framboos", "box-regenboog", "box-wilgentakjes", "box-blaadjes-en-bloemen"]},
]
LEES_TEGELS = """async () => { const echt = async i => { const b = new Image(); b.src = i.currentSrc || i.src; try { await b.decode(); } catch (e) { return 0; } return b.naturalWidth; };
  const uit = []; for (const s of document.querySelectorAll('main > section.project')) { const a = s.querySelectorAll('a'), img = s.querySelector('.project-foto img'), r = img.getBoundingClientRect(), sr = s.getBoundingClientRect(), nat = await echt(img);
  const c = e => getComputedStyle(e).color;
  uit.push({ id: s.id, kleur: getComputedStyle(s).backgroundColor, links: [...a].map(x => [x.getAttribute('href'), Math.round(x.getBoundingClientRect().height)]),
    kop: (s.querySelector('a.project-link h2') || {}).textContent, foto: !!s.querySelector('a.project-link img[alt=""]') && !s.querySelector('a.project-link span h2'), pijl: (s.querySelector('a.project-link .pijl') || {}).textContent,
    lopend: [...s.querySelectorAll('.lopend')].map(l => l.getAttribute('aria-hidden')), tab: [...s.querySelectorAll('a, button, [tabindex]')].filter(e => e.tabIndex >= 0).length,
    kleuren: [c(s.querySelector('.label')), c(s.querySelector('h2')), c(s.querySelector('.project-link .pijl'))],
    b: r.width, h: r.height, l: r.left, nat, boven: sr.top + scrollY, onder: sr.bottom + scrollY }); } return uit; }"""  # nat: het geladen bestand (naturalWidth volgt bij srcset de sizes)

def controleer_portfoliopagina(browser):
    """Overzicht Inspiratie: vier projecttegels in vaste volgorde en kleur, één link per tegel, foto 4:3 en nooit vergroot (OC1, OC2, OC4, OC6)."""
    for naam, (b, h, touch) in {"desktop": (1440, 900, False), "tablet": (768, 1024, True), "mobiel": (390, 844, True), "smal": (360, 740, True)}.items():
        ctx, page = nieuwe_pagina(browser, "inspiratie.html", b, h, touch, reduced_motion="reduce")
        tag = f"inspiratie.html [{naam}]"
        kop = page.evaluate("() => [document.querySelector('h1').textContent.trim(), document.title, [...document.querySelectorAll('main > section')].map(s => [s.id, s.getAttribute('data-label').replace(/<[^>]+>/g, '').trim()]), document.querySelectorAll('.pagina-kop a, .werken, .werk, .portfolio-groep').length]")
        verwacht = [["", "Inspiratie"]] + [[p["id"], p['kort']] for i, p in enumerate(PROJECTEN)] + [["", "Het atelier"], ["contact", "Contact"]]
        if kop[0] != "Inspiratie" or not kop[1].startswith("Inspiratie") or kop[2] != verwacht or kop[3]:
            fouten.append(f"{tag}: h1, titel, secties of kop zonder links/metselwerk kloppen niet ({kop})")
        tegels = page.evaluate(LEES_TEGELS)
        if [t["id"] for t in tegels] != [p["id"] for p in PROJECTEN]:
            fouten.append(f"{tag}: projecttegels zijn {[t['id'] for t in tegels]}"); ctx.close(); continue
        for n, (t, p) in enumerate(zip(tegels, PROJECTEN)):
            if t["kleur"] != norm_kleur(page, p["licht"]):
                fouten.append(f"{tag}: tegel {p['id']} heeft {t['kleur']}, verwacht {p['licht']}")
            if t["links"] != [[p["pagina"], t["links"][0][1]]] or t["links"][0][1] < 44 or t["tab"] != 1 or not t["foto"] or (t["kop"] or "").strip() != p["naam"] or "Bekijk de foto's" not in (t["pijl"] or ""):
                fouten.append(f"{tag}: tegel {p['id']} is niet één link (foto, titel, 'Bekijk de foto's', min. 44 px) naar {p['pagina']} ({t['links']}, tabstops {t['tab']})")
            if t["lopend"] != ["true"] or any(k != INKT for k in t["kleuren"]):
                fouten.append(f"{tag}: tegel {p['id']}: lopende regel niet aria-hidden of tekst niet inkt ({t['lopend']}, {t['kleuren']})")
            if abs(t["b"] / t["h"] - 4 / 3) > 0.014 or t["nat"] < 1.04 * t["b"] - 0.5:
                fouten.append(f"{tag}: tegelfoto {p['id']} is geen 4:3 of het bestand is kleiner dan 1,04 x de weergave ({t['b']:.0f} x {t['h']:.0f}, bestand {t['nat']})")
            if n and abs(t["boven"] - tegels[n - 1]["onder"]) > 1:
                fouten.append(f"{tag}: tegel {p['id']} sluit niet aan op de tegel erboven")
        if naam == "desktop" and any(abs(t["b"] - 840) > 2 for t in tegels):
            fouten.append(f"{tag}: tegelfoto's zijn niet 840 px breed ({[round(t['b']) for t in tegels]})")
        if naam == "mobiel" and any(abs(t["b"] - 326) > 1 or abs(t["l"] - 32) > 1 for t in tegels):
            fouten.append(f"{tag}: tegelfoto's niet 326 px breed op 32 px van links ({[(round(t['b']), round(t['l'])) for t in tegels]})")
        ctx.close()
    # aanwijzen met een muis (1440): alleen dat vlak diep, titel wit, label en pijl inkt, de laag verandert niet; terug bij verlaten
    ctx, page = nieuwe_pagina(browser, "inspiratie.html")
    for p in PROJECTEN:
        tag = f"inspiratie.html [desktop, aanwijzen {p['id']}]"
        page.eval_on_selector(f"#{p['id']} .project-foto", "e => e.scrollIntoView({ block: 'center', behavior: 'instant' })"); page.wait_for_timeout(900)
        laag = lees_laag(page)
        page.hover(f"#{p['id']} .project-foto"); page.wait_for_timeout(1400)
        st = page.evaluate("""id => { const s = document.getElementById(id), c = e => getComputedStyle(e);
          return [c(s).backgroundColor, c(s.querySelector('h2')).color, c(s.querySelector('.label')).color, c(s.querySelector('.project-link .pijl')).color,
                  [...document.querySelectorAll('main > section.project')].filter(x => x !== s).map(x => c(x).backgroundColor)]; }""", p["id"])
        if st[0] != norm_kleur(page, p["diep"]) or st[1] != WIT or st[2] != INKT or st[3] != INKT:
            fouten.append(f"{tag}: vlak niet {p['diep']}, titel niet wit of label/pijl niet inkt ({st[:4]})")
        if lees_laag(page) != laag:
            fouten.append(f"{tag}: de kleurlaag verandert bij aanwijzen")
        page.mouse.move(2, 450); page.wait_for_timeout(1400)
        if page.evaluate("id => getComputedStyle(document.getElementById(id)).backgroundColor", p["id"]) != norm_kleur(page, p["licht"]):
            fouten.append(f"{tag}: na het verlaten blijft de diepe tint staan")
    ctx.close()

LEES_PROJECT = """async () => { const n = t => (t || '').replace(/\\s+/g, ' ').trim();
  const fotos = []; for (const i of document.querySelectorAll('#fotos .projectfoto img')) { const bron = new Image(); bron.src = i.getAttribute('src'); try { await bron.decode(); } catch (e) {}
    const echt = new Image(); echt.src = i.currentSrc || i.src; try { await echt.decode(); } catch (e) {}
    const r = i.getBoundingClientRect(), f = i.closest('figure');
    fotos.push({ src: i.getAttribute('src').replace(/^assets\\/img\\/|\\.jpg$/g, ''), b: i.clientWidth, h: r.height, top: r.top + scrollY, onder: r.bottom + scrollY, nat: echt.naturalWidth, bw: bron.naturalWidth, bh: bron.naturalHeight,
      w: +i.getAttribute('width'), hh: +i.getAttribute('height'), alt: i.getAttribute('alt') || '', lazy: i.getAttribute('loading'), dec: i.getAttribute('decoding'), bij: n((f.querySelector('figcaption') || {}).textContent),
      tab: !!i.closest('a, button, [tabindex]') }); }
  const v = document.querySelector('#volgend'), r = document.querySelector('#fotos .voorbeelden').getBoundingClientRect();
  return { secties: [...document.querySelectorAll('main > section')].map(s => [s.id, s.getAttribute('data-label').replace(/<[^>]+>/g, '').trim(), n((s.querySelector(':scope .label') || {}).textContent)]),
    h1: n(document.querySelector('h1').textContent), caps: n((document.querySelector('.pagina-kop .caps') || {}).textContent), uitleg: n((document.querySelector('.pagina-kop .project-uitleg') || {}).textContent),
    laag: document.querySelector('#fotos').getAttribute('data-achtergrond'), fotos, blok: r.height,
    links: [...document.querySelectorAll('#fotos a.pijl')].map(a => [n(a.textContent), a.getAttribute('href'), a.getBoundingClientRect().height]),
    volgend: v ? [v.querySelector('a.project-link').getAttribute('href'), n(v.querySelector('h2').textContent), getComputedStyle(v).backgroundColor] : null,
    alle: [...document.querySelectorAll('#volgend .project-slot a.pijl')].map(a => [n(a.textContent), a.getAttribute('href'), a.getBoundingClientRect().height, parseFloat(getComputedStyle(a).fontSize)]),
    direct: [...document.querySelectorAll('main a')].map(a => a.getAttribute('href') || '').filter(h => /^(https:\\/\\/wa\\.me|tel:|mailto:)/.test(h)) }; }"""

def controleer_projectpaginas(browser):
    """Projectpagina's van Inspiratie (criteria 8, 9, 14, 17–20, 22; OC8–OC12, OC14–OC16, OC19)."""
    for i, p in enumerate(PROJECTEN):
        volgend = PROJECTEN[(i + 1) % len(PROJECTEN)]
        html = (ROOT / p["pagina"]).read_text(encoding="utf-8")
        # criterium 8: de uitleg letterlijk; goedgekeurd door Carst (15 nov. 2026, chat 19:29): uitleg, title en description juist zonder LET OP
        if f'<p class="project-uitleg">{p["uitleg"]}</p>' not in html:
            fouten.append(f"{p['pagina']}: de uitleg staat er niet letterlijk")
        if re.search(r"<!--\s*LET OP:[^>]*(uitleg project|title en description project)", html) or "wacht op akkoord Carst" in html:
            fouten.append(f"{p['pagina']}: bij de goedgekeurde uitleg, title of description staat nog een LET OP (goedgekeurd door Carst, 15 nov.)")
        if "LET OP: keuze van de foto's wacht op akkoord" not in html:
            fouten.append(f"{p['pagina']}: de LET OP over de keuze van de foto's ontbreekt (die is nog niet goedgekeurd)")
        for naam, (b, h, touch) in {"desktop": (1440, 900, False), "breed": (1920, 1080, False), "tablet": (768, 1024, True), "klein-tablet": (1024, 768, True), "mobiel": (390, 844, True), "smal": (360, 740, True), "iphone-hoogte": (390, 664, True)}.items():
            ctx, page = nieuwe_pagina(browser, p["pagina"], b, h, touch, reduced_motion="reduce")
            lazy = page.evaluate("() => [...document.querySelectorAll('#fotos .projectfoto img')].map(i => i.getAttribute('loading'))")  # vóór het vooraf laden
            page.evaluate("async () => { document.querySelectorAll('img[loading=lazy]').forEach(i => i.loading = 'eager'); await Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))); }")
            tag = f"{p['pagina']} [{naam}]"
            st = page.evaluate(LEES_PROJECT)
            for f, l in zip(st["fotos"], lazy):
                f["lazy"] = l
            if [s[:2] for s in st["secties"]] != [["", "Inspiratie"], ["fotos", "Foto's"], ["volgend", "Meer zien"], ["contact", "Contact"]] or any(s[1] != s[2] for s in st["secties"][1:]):
                fouten.append(f"{tag}: secties, labels of zichtbare labels kloppen niet ({st['secties']})")
            if st["h1"] != p["naam"] or st["caps"] != "Inspiratie" or st["uitleg"] != p["uitleg"] or st["laag"] != p["licht"]:
                fouten.append(f"{tag}: kop (label, h1, uitleg) of de tint van 001 klopt niet ({st['h1']}, {st['caps']}, {st['laag']})")
            if [f["src"] for f in st["fotos"]] != p["fotos"]:
                fouten.append(f"{tag}: foto's zijn {[f['src'] for f in st['fotos']]}, verwacht {p['fotos']}")
            for n, f in enumerate(st["fotos"]):
                if f["w"] != f["bw"] or f["hh"] != f["bh"] or len(f["alt"]) < 15 or not f["bij"] or f["dec"] != "async" or f["tab"] or (f["lazy"] == "lazy") != (n > 0):
                    fouten.append(f"{tag}: {f['src']}: width/height, alt, bijschrift, decoding, lazy of tabstop klopt niet ({f})")
                if f["b"] > f["nat"] or f["b"] > f["bw"] or abs(f["h"] / max(f["b"], 1) - f["bh"] / f["bw"]) > 0.01 * f["bh"] / f["bw"] + 1 / max(f["b"], 1):
                    fouten.append(f"{tag}: {f['src']} is vergroot of bijgesneden ({f['b']} x {f['h']:.0f}, bestand {f['bw']} x {f['bh']}, geladen {f['nat']})")
            if naam == "desktop":
                if max(f["h"] for f in st["fotos"]) > 810 or st["fotos"][0]["top"] > 900:
                    fouten.append(f"{tag}: een foto is hoger dan 810 px of de eerste foto begint onder het eerste scherm ({st['fotos'][0]['top']:.0f})")
            if naam == "iphone-hoogte" and st["blok"] > 3.5 * h:  # OC12 ook op de hoogte van de iPhone (CI PR #92)
                fouten.append(f"{tag}: fotoblok {st['blok']:.0f} px is hoger dan 3,5 schermen ({3.5 * h:.0f} px)")
            if naam == "mobiel":
                e = st["fotos"][0]
                # OC9 (lezing in de brief): bovenkant <= 844, onderkant <= 1688 en hoogte <= 788 (past onder de balk)
                if e["top"] > 844 or e["onder"] > 1688 or e["h"] > 788 or st["blok"] > 2954:
                    fouten.append(f"{tag}: eerste foto niet na hooguit één keer scrollen helemaal in beeld (bovenkant <= 844, onderkant <= 1688, hoogte <= 788) of fotoblok te hoog ({e['top']:.0f}–{e['onder']:.0f}, {e['h']:.0f} px hoog, blok {st['blok']:.0f})")
            if naam in ("desktop", "tablet"):  # OC8 (ontwerpgate 15 nov.): hooguit 75 tekens per regel in de uitleg
                regels = page.evaluate("""() => { const el = document.querySelector('.pagina-kop .project-uitleg'), m = new Map(), w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
                  for (let n = w.nextNode(); n; n = w.nextNode()) for (let i = 0; i < n.length; i++) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1);
                    const b = r.getClientRects()[0]; if (b && b.width) { const k = Math.round(b.top); m.set(k, (m.get(k) || '') + n.data[i]); } }
                  return [...m.values()].map(x => x.trim().length); }""")
                if max(regels) > 75:
                    fouten.append(f"{tag}: de uitleg heeft regels van meer dan 75 tekens ({regels})")
            if [l[:2] for l in st["links"]] != p["links"] or any(l[2] < 44 for l in st["links"]):
                fouten.append(f"{tag}: pijl-links onder de foto's zijn {st['links']}, verwacht {p['links']}")
            if not st["volgend"] or st["volgend"][:2] != [volgend["pagina"], volgend["naam"]] or st["volgend"][2] != norm_kleur(page, volgend["licht"]):
                fouten.append(f"{tag}: volgend project is {st['volgend']}, verwacht {volgend['naam']}")
            if [a[:2] for a in st["alle"]] != [["Alle inspiratie", "inspiratie.html"]] or st["alle"][0][2] < 44 or st["alle"][0][3] < 16:
                fouten.append(f"{tag}: 'Alle inspiratie' (16 px, 44 px hoog) naar het overzicht ontbreekt ({st['alle']})")
            if st["direct"]:
                fouten.append(f"{tag}: directe contactlinks in de inhoud ({st['direct']})")
            ctx.close()

def controleer_balk_labels(browser):
    """Criterium 13: de balk verschijnt op de nieuwe pagina's met het label van de sectie in beeld; op mobiel op één regel en
    minstens 8 px links van de burger (brief 2026-11-15-inspiratie-projecten, OC17: Inspiratie en de projectpagina's)."""
    for naam, (b, h, touch) in {"desktop": (1440, 900, False), "mobiel": (390, 844, True), "smal": (360, 740, True)}.items():
        paginas = ["index.html", "werkwijze.html", "prematuurkleding.html", "babynest.html", "inspiratie.html", "kraamcadeauboxen.html"] + PROJECTPAGINAS
        if naam == "smal":
            paginas = ["inspiratie.html"] + PROJECTPAGINAS
        for pagina in paginas:
            ctx, page = nieuwe_pagina(browser, pagina, b, h, touch, reduced_motion="reduce")
            secties = page.evaluate("() => [...document.querySelectorAll('main > section')].slice(1).map((s, i) => i)")
            for i in secties:
                verwacht = page.evaluate("""i => { const s = [...document.querySelectorAll('main > section')][i + 1];
                  window.scrollTo(0, s.getBoundingClientRect().top + scrollY - 20); return s.getAttribute('data-label').replace(/<[^>]+>/g, '').trim(); }""", i)
                page.wait_for_timeout(250)
                st = page.evaluate("""() => { const l = document.querySelector('.balk .sectie-label'), r = l.getBoundingClientRect(), bu = document.querySelector('.burger').getBoundingClientRect();
                  return [document.querySelector('.balk').classList.contains('zichtbaar'), l.textContent.trim(), Math.round(bu.left - r.right), Math.round(r.height)]; }""")
                if not st[0] or st[1] != verwacht:
                    fouten.append(f"{pagina} [{naam}, balk]: bij '{verwacht}' toont de balk {st[:2]}")
                    break
                if naam != "desktop" and (pagina == "inspiratie.html" or pagina in PROJECTPAGINAS) and (st[2] < 8 or st[3] > 30):
                    fouten.append(f"{pagina} [{naam}, balk]: label '{verwacht}' staat {st[2]} px van de burger (min. 8) of niet op één regel ({st[3]} px hoog)")
            ctx.close()

# brief 2026-11-14-kleurkeuze: per groep (prematuurkleding, babynest, iets op maat) Hoofdkleur (11 keuzes + vrij veld) en Tweede kleur (12 keuzes met "Geen" + vrij veld)
def KLEURVELDEN(pre):
    return [["input", f"{pre}_kleur", "radio"]] * 11 + [["input", f"{pre}_kleur_anders", "text"]] + [["input", f"{pre}_kleur2", "radio"]] * 12 + [["input", f"{pre}_kleur2_anders", "text"]]

# brief 2026-11-06: eerst het onderwerp, dan de groepen; thema als keuzekaarten met het blok eigen stof (brief 2026-11-11-c7-stofkeuze) (alle velden optioneel), bericht, naam, e-mail, telefoon
# brief 2026-12-05-fotos-stoffen-maten: raster 1 (elf prints en de eigen stof), het blok eigen stof, raster 2 (zes effen stoffen) en "Nog niet gekozen"
FORMULIER_VELDEN = [["select", "onderwerp", ""]] + [["input", "box_formaat", "radio"]] * 4 + [["input", "box_thema", "radio"]] * 12 + [["input", "stof_foto", "file"], ["input", "stof_link", "text"]] + [["input", "box_thema", "radio"]] * 7 + [["input", "box_naam", "text"], ["input", "box_datum", "text"], ["input", "box_datum_volgt", "checkbox"], ["select", "box_maat", ""],
                    ["select", "prem_maat", ""], ["input", "prem_maat_anders", "text"], ["input", "prem_naam", "text"]] + KLEURVELDEN("prem") + [["input", "prem_datum_volgt", "checkbox"], ["input", "nest_stof", "text"], ["input", "nest_naam", "text"]] + KLEURVELDEN("nest") + [["input", "nest_datum_volgt", "checkbox"],
                    ["select", "op_maat", ""], ["input", "op_maat_anders", "text"]] + KLEURVELDEN("op") + [["input", "op_maat_datum_volgt", "checkbox"],  # maatkeuzes: brief 2026-11-11-c5-babymaten (besluit Carst); vakjes "Geboortedatum volgt nog": brief 2026-11-14-geboortedatum-volgt
                    ["textarea", "bericht", ""], ["input", "naam", "text"], ["input", "email", "email"], ["input", "telefoon", "tel"], ["input", "website", "text"],
                    ["input", "formtijd", "hidden"]]  # tijdcontrole: main.js zet dit veld bij het laden achteraan (brief 2026-11-14-formulier-botbescherming); niet in de HTML

def controleer_contactpagina(browser):
    """Criteria 20-23 en 30."""
    for naam, (b, h, touch) in {"desktop": (1440, 900, False), "mobiel": (390, 844, True)}.items():
        ctx, page = nieuwe_pagina(browser, "contact.html", b, h, touch, reduced_motion="reduce")
        tag = f"contact.html [{naam}]"
        st = page.evaluate("""() => { const z = e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; };
          const k = document.querySelector('.contact-kop'); const links = [...k.querySelectorAll('a.pijl')].map(a => [a.textContent.trim(), z(a)]);
          return [z(k.querySelector('h2')), links, getComputedStyle(k.querySelector('h1')).color, [...document.querySelectorAll('.site-header .menu a')].map(a => getComputedStyle(a).color)]; }""")
        if not st[0] or [l[0] for l in st[1]] != ["WhatsApp Carien", "Stuur een bericht"] or not all(l[1] for l in st[1]):
            fouten.append(f"{tag}: vraag, WhatsApp of 'Stuur een bericht' staan niet zonder scrollen in beeld ({st[:2]})")
        if naam == "desktop" and (st[2] != "rgb(255, 255, 255)" or any(c != "rgb(255, 255, 255)" for c in st[3])):
            fouten.append(f"{tag}: kop of navigatie is niet wit ({st[2]}, {st[3]})")
        f = page.evaluate("""() => { const f = document.querySelector('#formulier form');
          return f ? [f.getAttribute('action'), f.getAttribute('method'), [...f.querySelectorAll('input, select, textarea')].map(e => [e.tagName.toLowerCase(), e.name, e.getAttribute('type') || '']),
            [...f.querySelectorAll('input:not([name=website]), select, textarea')].filter(e => e.offsetParent !== null).map(e => Math.round(e.getBoundingClientRect().height)),
            new Set([...f.querySelectorAll('label:not(.val):not(.keuze-kaart)')].filter(l => l.offsetParent !== null).map(l => Math.round(l.getBoundingClientRect().left))).size] : null; }""")
        if not f or f[0] != "/api/contact" or f[1] != "post" or f[2] != FORMULIER_VELDEN:
            fouten.append(f"{tag}: formulier wijkt af van het oude (action, method, velden: {f and f[:3]})")
        elif min(f[3]) < 44:
            fouten.append(f"{tag}: velden lager dan 44 px ({f[3]})")
        elif naam == "mobiel" and f[4] != 1:
            fouten.append(f"{tag}: formulier staat niet in één kolom")
        tekst = page.inner_text(".gegevens")
        for stuk in ["Sperwerstraat 10", "6035 GH Ospel", "WhatsApp Carien", "06 – 43 79 16 18", "info.LUXmini@gmail.com", "binnen 7 werkdagen verzonden"]:
            if stuk not in tekst:
                fouten.append(f"{tag}: '{stuk}' ontbreekt in Contactgegevens")
        ctx.close()
        # mislukte verzending: melding staat zonder scrollen in beeld
        ctx = browser.new_context(viewport={"width": b, "height": h}, has_touch=touch, is_mobile=touch)
        ctx.add_init_script(INTRO_WEG)
        page = ctx.new_page()
        page.goto(url("contact.html?verzonden=fout#formulier"), wait_until="load")
        page.wait_for_timeout(1500)
        m = page.evaluate("""() => { const m = document.querySelector('.formulier .melding.fout'); const r = m.getBoundingClientRect();
          return [m.textContent.includes('niet verstuurd'), m.getAttribute('role'), r.top >= 0 && r.bottom <= innerHeight]; }""")
        if m != [True, "alert", True]:
            fouten.append(f"{tag}: na ?verzonden=fout staat de foutmelding niet (in beeld) ({m})")
        ctx.close()

def controleer_contactmomenten(browser):
    """Criterium 6: buiten contact.html geen links naar WhatsApp, telefoon of mail in de inhoud (vervangt de controle op WhatsApp
    in het contactblok); elke contact-link in de inhoud gaat naar contact.html#formulier. Menu en footer houden de directe kanalen
    (brief 2026-11-07: strenger, ook de footer van elke pagina moet WhatsApp, telefoon en mail hebben).
    Uitzondering: het mailadres in de lopende tekst van de privacyverklaring (recht op inzage), geen pijl-link."""
    for pagina in PAGINAS:
        if pagina == "contact.html":
            continue
        ctx, page = nieuwe_pagina(browser, pagina, reduced_motion="reduce")
        st = page.evaluate("""() => { const direct = a => /^(https:\\/\\/wa\\.me|tel:|mailto:)/.test(a.getAttribute('href') || '');
          const inhoud = [...document.querySelectorAll('main a')].filter(direct).filter(a => a.matches('.pijl') || !a.closest('.tekstblok')).map(a => a.getAttribute('href'));
          const naarContact = [...document.querySelectorAll('main a')].map(a => a.getAttribute('href') || '').filter(h => /(^|\\/)contact(\\.html)?(#|$)/.test(h) && !/^(contact\\.html|\\/contact)#formulier$/.test(h));
          const kanalen = ['https://wa.me/31643791618', 'tel:+31643791618', 'mailto:info.luxmini@gmail.com'];
          const menu = kanalen.filter(h => !document.querySelector('#menu-scherm .menu-kolom a[href="' + h + '"]'));
          const voet = kanalen.filter(h => !document.querySelector('footer.site-footer a[href="' + h + '"]'));
          return [inhoud, naarContact, menu, voet]; }""")
        if st[0]:
            fouten.append(f"{pagina}: directe contactlinks in de inhoud (horen alleen op contact.html, in het menu en de footer): {st[0]}")
        if st[1]:
            fouten.append(f"{pagina}: contactlinks in de inhoud die niet naar contact.html#formulier gaan: {st[1]}")
        if st[2]:
            fouten.append(f"{pagina}: het menu mist de directe kanalen {st[2]}")
        if st[3]:
            fouten.append(f"{pagina}: de footer mist de directe kanalen {st[3]} (brief 2026-11-07, C)")
        ctx.close()

def controleer_zonder_js(browser):
    """Criterium 27: zonder JavaScript is alle inhoud zichtbaar; bij minder beweging geen parallax."""
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, java_script_enabled=False)
    for pagina in ["index.html", "werkwijze.html", "kraamcadeauboxen.html", "prematuurkleding.html", "babynest.html", "inspiratie.html", "contact.html"] + PROJECTPAGINAS:
        page = ctx.new_page(); page.goto(url(pagina), wait_until="load")
        st = page.evaluate("""() => { const zicht = e => { let o = 1; for (let x = e; x; x = x.parentElement) o *= parseFloat(getComputedStyle(x).opacity);
            return e.offsetHeight > 0 && getComputedStyle(e).visibility === 'visible' && o === 1; };
          return { cat: [...document.querySelectorAll('.categorie-foto img, .categorie-tekst h2, .categorie-tekst .klein, .thema-tegel img:not([data-src]), .thema-tegel figcaption, .inspiratie-rij img, .werk img, .werk figcaption, .projectfoto img, .projectfoto figcaption, .project-foto img, .project-onder h2, .maak-rij img, .maak-rij h2, .stap h2, .stap .klein, .techniek h2, .dia img, #atelier .blad-rechts img, #atelier .kaft-achter img, #atelier .quote, #atelier .verhaal, .pagina-prijs, .prijs')].filter(e => !zicht(e)).length,
                   stappen: [...document.querySelectorAll('.hoe-stap')].map(zicht), form: [...document.querySelectorAll('#formulier input:not([name=website]):not([type=radio]), #formulier textarea, #formulier button')].filter(e => !e.closest('.groep:not([data-groep="Kraamcadeaubox"])') && !e.closest('.eigen-stof') && !zicht(e)).length,
                   // blok eigen stof (brief 2026-11-11-c7-stofkeuze): ook zonder JavaScript verborgen tot de eigen stof gekozen is, dan zichtbaar
                   eigen: (() => { const r = document.querySelector('#formulier input[name="box_thema"][value="Een eigen stof of kleur"]'); if (!r) return false;
                     const voor = zicht(document.querySelector('#formulier input[name="stof_link"]')); r.checked = true;
                     const na = ['stof_foto', 'stof_link'].every(n => zicht(document.querySelector(`#formulier input[name="${n}"]`))); r.checked = false;
                     document.querySelector('#formulier input[name="box_thema"][value=""]').checked = true; return !voor && na; })() }; }""")
        if st["cat"] or not all(st["stappen"]) or st["form"] or (pagina == "contact.html" and not st["eigen"]):
            fouten.append(f"{pagina} [zonder JavaScript]: niet alles zichtbaar ({st})")
        page.close()
    ctx.close()
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    ctx.add_init_script(INTRO_WEG)
    for pagina in ["kraamcadeauboxen.html", "contact.html"]:
        page = ctx.new_page(); page.goto(url(pagina), wait_until="load"); page.wait_for_timeout(300)
        page.evaluate("window.scrollTo(0, 1500)"); page.wait_for_timeout(400)
        if page.evaluate("() => [...document.querySelectorAll('main img')].some(i => i.style.getPropertyValue('--parallax'))"):
            fouten.append(f"{pagina} [minder beweging]: er is toch parallax")
        page.close()
    ctx.close()
    # bij minder beweging (met JavaScript) staat alles van de nieuwe pagina's er ook
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    ctx.add_init_script(INTRO_WEG)
    for pagina in ["index.html", "werkwijze.html", "prematuurkleding.html", "babynest.html", "inspiratie.html", "kraamcadeauboxen.html"] + PROJECTPAGINAS:
        page = ctx.new_page(); page.goto(url(pagina), wait_until="load"); page.wait_for_timeout(300)
        weg = page.evaluate("""() => [...document.querySelectorAll('main h1, main h2, main p, main .pijl, main .werk img, main .projectfoto img, main .project-foto img, main .maak-rij img, main .categorie-foto img, main .thema-tegel img, main .inspiratie-rij img')].filter(e => {
          if (e.closest('.hoe-stappen, .slider-teksten, .slider-beelden, .hero, .sfeer-beelden, .sfeer-kaarten')) return false; /* tabbladen: één tegelijk zichtbaar; hero: set B ligt eronder; Technieken: foto's alleen bij aanwijzen, kaarten alleen op touch */
          if (e.matches('.sr-only')) return false;
          let o = 1; for (let x = e; x; x = x.parentElement) o *= parseFloat(getComputedStyle(x).opacity);
          return !(e.offsetHeight > 0 && getComputedStyle(e).visibility === 'visible' && o === 1); }).map(e => e.textContent.trim().slice(0, 30) || e.getAttribute('src'))""")
        if weg:
            fouten.append(f"{pagina} [minder beweging]: niet alles zichtbaar ({weg[:4]})")
        page.close()
    ctx.close()

def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    for oud in SHOTS.glob("*.png"):  # geen oude screenshots (andere namen) in het artefact
        oud.unlink()
    controleer_headers()
    controleer_bestanden()
    controleer_productrij()
    controleer_logo_groot()
    controleer_walvis()
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        controleer_navigatie(browser)
        controleer_home_interactie(browser)
        controleer_witte_lijn(browser)
        controleer_werkwijze(browser)
        controleer_themas(browser)
        controleer_prematuur(browser)
        controleer_portfoliopagina(browser)
        controleer_projectpaginas(browser)
        controleer_contactmomenten(browser)
        controleer_balk_labels(browser)
        controleer_contactpagina(browser)
        controleer_zonder_js(browser)
        controleer_prijstabel(browser)
        controleer_prijskaart_iconen(browser)
        controleer_stappen(browser)
        controleer_vooraf_betalen(browser)
        controleer_contact(browser)
        controleer_tablet(browser)
        controleer_hero_mobiel(browser)
        for naam, (b, h) in SCHERMEN.items():
            touch = naam == "mobiel"  # has_touch + is_mobile: (hover: none) en (pointer: coarse), zoals op een telefoon
            ctx = browser.new_context(viewport={"width": b, "height": h}, has_touch=touch, is_mobile=touch)
            # intro-scherm overslaan, zodat de controle meteen de pagina ziet
            ctx.add_init_script("try { sessionStorage.setItem('lux-intro-gezien', '1'); } catch (e) {}")
            for pagina in PAGINAS:
                page = ctx.new_page()
                jsfouten = []
                page.on("pageerror", lambda e: jsfouten.append(str(e)))
                page.goto(url(pagina), wait_until="load")
                page.wait_for_timeout(400)
                tag = f"{pagina} [{naam}]"

                for e in jsfouten:
                    fouten.append(f"{tag}: JavaScript-fout: {e}")

                # links
                for href in page.eval_on_selector_all("a[href]", "els => els.map(e => e.getAttribute('href'))"):
                    if not bestaat(href, pagina):
                        fouten.append(f"{tag}: kapotte link -> {href}")
                # afbeeldingen
                for src, ok, alt, deco in page.eval_on_selector_all(
                    "img", "els => els.map(e => [e.getAttribute('src'), e.complete && e.naturalWidth > 0, e.getAttribute('alt'), e.closest('.hoverlijst') !== null || e.classList.contains('set-b')])"
                ):
                    if src and not src.startswith("http") and not bestaat(src, pagina):
                        fouten.append(f"{tag}: afbeelding ontbreekt -> {src}")
                    if alt is None:
                        fouten.append(f"{tag}: afbeelding zonder alt-attribuut -> {src}")
                # horizontaal scrollen
                breed = page.evaluate(f"document.documentElement.scrollWidth > {b} + 1")
                if breed:
                    fouten.append(f"{tag}: pagina scrollt horizontaal (iets is te breed)")
                else:  # ook na scrollen (lopende regels, parallax, fotorij)
                    page.evaluate("window.scrollTo(0, document.body.scrollHeight / 2)"); page.wait_for_timeout(300)
                    if page.evaluate(f"document.documentElement.scrollWidth > {b} + 1"):
                        fouten.append(f"{tag}: pagina scrollt horizontaal na scrollen (lopende regel, parallax of fotorij)")
                    page.evaluate("window.scrollTo(0, 0)")
                controleer_algemeen(page, tag, pagina, naam)
                # placeholders
                tekst = page.inner_text("body")
                for p in sorted(set(re.findall(r"\[[^\]]{2,40}\]", tekst))):
                    waarschuwingen.append(f"{tag}: nog in te vullen: {p}")

                # interacties
                if pagina == "index.html":  # setwissel is verplicht op de homepage
                    if page.query_selector(".hero[data-wissel]"):
                        controleer_setwissel(page, tag, naam)
                    else:
                        fouten.append(f"{tag}: .hero[data-wissel] ontbreekt (setwisseltest kan niet draaien)")
                if page.query_selector(".hoverlijst button"):
                    lijst_zichtbaar = page.is_visible(".hoverlijst")
                    kaarten_zichtbaar = page.is_visible(".kaarten")
                    if touch:
                        # op touch: hover-lijst verborgen, kaarten met dezelfde foto's, namen en alt-teksten
                        if lijst_zichtbaar or not kaarten_zichtbaar:
                            fouten.append(f"{tag}: op touch hoort de kaartenrij zichtbaar en de hover-lijst verborgen")
                        knoppen = page.eval_on_selector_all(".hoverlijst button", "els => els.map(b => [b.dataset.groot, b.dataset.alt, b.textContent.trim()])")
                        kaarten = page.eval_on_selector_all(".kaarten .kaart", "els => els.map(k => [k.querySelector('img').getAttribute('src'), k.querySelector('img').getAttribute('alt'), (k.querySelector('.kaart-naam') || k.querySelector('figcaption')).textContent.trim()])")
                        if knoppen != kaarten:
                            fouten.append(f"{tag}: kaarten wijken af van de hover-lijst (foto, alt of naam)")
                        page.eval_on_selector(".kaarten", "e => e.scrollIntoView({ block: 'center', behavior: 'instant' })")
                        page.wait_for_timeout(500)
                        if not page.eval_on_selector(".kaarten .kaart img", "e => e.complete && e.naturalWidth > 0"):
                            fouten.append(f"{tag}: eerste kaartfoto laadt niet")
                    else:
                        if not lijst_zichtbaar or kaarten_zichtbaar:
                            fouten.append(f"{tag}: met muis hoort de hover-lijst zichtbaar en de kaartenrij verborgen")
                        page.click(".hoverlijst li:nth-child(2) button")
                        page.wait_for_timeout(500)
                        if not page.eval_on_selector(".hoverlijst", "e => e.classList.contains('actief')"):
                            fouten.append(f"{tag}: hover-lijst toont geen foto's")

                if page.query_selector(".balk"):
                    page.evaluate("window.scrollTo(0, document.body.scrollHeight / 2)")
                    page.wait_for_timeout(600)
                    if not page.eval_on_selector(".balk", "e => e.classList.contains('zichtbaar') && e.querySelector('.sectie-label').textContent.trim().length > 0"):
                        fouten.append(f"{tag}: vaste balk met sectielabel verschijnt niet na scrollen")
                    page.evaluate("window.scrollTo(0, 0)")
                    page.wait_for_timeout(300)
                # menu: openen, toetsenbord, sluiten met Esc
                if page.query_selector(".burger"):
                    page.click(".burger")
                    page.wait_for_timeout(500)
                    open_ok = page.eval_on_selector("#menu-scherm", "e => !e.hidden && e.classList.contains('open')") and \
                              page.get_attribute(".burger", "aria-expanded") == "true"
                    if not open_ok:
                        fouten.append(f"{tag}: menu gaat niet open")
                    page.keyboard.press("Escape")
                    page.wait_for_timeout(900)
                    if page.get_attribute(".burger", "aria-expanded") != "false" or not page.eval_on_selector("#menu-scherm", "e => e.hidden"):
                        fouten.append(f"{tag}: menu sluit niet met Esc")
                # Personaliseren: tabbladen (alleen klik wisselt, aanwijzen niet); Personaliseren staat nu alleen op Werkwijze
                if pagina == "werkwijze.html":  # tabbladen zijn verplicht op Werkwijze (desktop en mobiel)
                    if page.query_selector(".slider [role='tab']"):
                        controleer_tabbladen(page, tag, touch)
                    else:
                        fouten.append(f"{tag}: geen tabbladen ([role=tab]) in Personaliseren (tabbladtest kan niet draaien)")
                # alles wat bij scrollen invaagt zichtbaar maken voor de screenshot
                page.evaluate("document.querySelectorAll('.opkomen, .woorden-kop, img.zoom, .stappen').forEach(e => e.classList.add('in-beeld')); document.querySelectorAll('.hero').forEach(h => h.classList.add('klaar'))")
                page.wait_for_timeout(1000)
                screenshots_per_scherm(page, pagina, naam)
                page.close()
            ctx.close()
        browser.close()

    waarschuwingen_uniek = sorted(set(w.split(": ", 1)[1] for w in waarschuwingen))
    print("\n== Controle LUX mini ==")
    print(f"Screenshots: {SHOTS}")
    if waarschuwingen_uniek:
        print("\nNog in te vullen (geen fout):")
        for w in waarschuwingen_uniek:
            print("  -", w)
    if fouten:
        print(f"\n{len(fouten)} fout(en):")
        for f in fouten:
            print("  x", f)
        sys.exit(1)
    print("\nGeen fouten gevonden.")

if __name__ == "__main__":
    main()
