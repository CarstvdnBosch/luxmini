"""
LUX mini — schermafdrukken per schermhoogte voor de ontwerpgate.

Gebruik:  python3 scripts/schermafdrukken.py [pagina.html ...]
          python3 scripts/schermafdrukken.py beheer-schrijven beheer-lezen   (alleen beheer)
          python3 scripts/schermafdrukken.py beheer-facturen-schrijven beheer-factuur-nieuw-schrijven ...   (factuurschermen)
          python3 scripts/schermafdrukken.py beheer-boekingen-schrijven beheer-boeking-nieuw-schrijven beheer-boekingen-leeg-lezen ...
Maakt voor desktop (1440), tablet (768) en mobiel (390) een afdruk van elk
scherm van boven naar beneden (met 100 px overlap, zodat niets onder de vaste
balk wegvalt), zoals een bezoeker de pagina doorloopt, in
scripts/schermafdrukken/<scherm>-<pagina>-<nr>.png. Animaties die bij scrollen
opkomen worden direct in eindstand gezet, zodat elk scherm compleet is.

Beheer (brief 2026-11-07-beheer-administratie, R17): "beheer-schrijven" en "beheer-lezen" fotograferen
/beheer in de testmodus van scripts/serveer.mjs (verzonnen gegevens), met die rol.
Facturen (brief 2026-12-28-beheer-factuur, criterium 19): factuurlijst, nieuwe factuur, instellingen en printweergave,
elk voor rol schrijven en lezen ("beheer-facturen-<rol>", "beheer-factuur-nieuw-<rol>", "beheer-instellingen-<rol>",
"beheer-print-<rol>"). Rol lezen kan geen nieuwe factuur maken: dat scherm valt voor lezen terug op de lijst.
Boekingen (brief 2026-11-07-beheer-administratie, S2): "beheer-boekingen-<rol>" (lijst per maand), "beheer-boeking-nieuw-<rol>"
(invulscherm; voor lezen terug naar de lijst) en "beheer-boekingen-leeg-<rol>" (nog geen boekjaar, testopslag "leeg").
"""
import sys, pathlib, threading, functools, subprocess, socket, time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright

PROJECT = pathlib.Path(__file__).resolve().parent.parent
ROOT = PROJECT / "public"
UIT = PROJECT / "scripts" / "schermafdrukken"
# beheer: naam → (rol, pad) of (rol, pad, testopslag)
BEHEER = {"beheer-schrijven": ("schrijven", "beheer"), "beheer-lezen": ("lezen", "beheer")}
for _rol in ("schrijven", "lezen"):
    BEHEER[f"beheer-facturen-{_rol}"] = (_rol, "beheer#facturen")
    BEHEER[f"beheer-factuur-nieuw-{_rol}"] = (_rol, "beheer#factuur/nieuw")
    BEHEER[f"beheer-instellingen-{_rol}"] = (_rol, "beheer#facturen/instellingen")
    BEHEER[f"beheer-print-{_rol}"] = (_rol, "beheer/print/2")
    # boekingen (brief 2026-11-07-beheer-administratie, S2): lijst, invulscherm en de lege staat "nog geen boekjaar"
    BEHEER[f"beheer-boekingen-{_rol}"] = (_rol, "beheer#boekingen")
    BEHEER[f"beheer-boeking-nieuw-{_rol}"] = (_rol, "beheer#boeking/nieuw")
    BEHEER[f"beheer-boekingen-leeg-{_rol}"] = (_rol, "beheer#boekingen", "leeg")
PAGINAS = sys.argv[1:] or ["index.html", "werkwijze.html", "kraamcadeauboxen.html", "prematuurkleding.html", "babynest.html", "inspiratie.html", "inspiratie-kleding.html", "inspiratie-knuffels-en-babynest.html", "inspiratie-siliconen-en-hangers.html", "inspiratie-kraamcadeauboxen.html", "contact.html", *BEHEER.keys()]
OVERLAP = 100  # px: hoogte van de vaste balk plus marge
# touch = has_touch + is_mobile: dan gelden (hover: none) en (pointer: coarse), zoals op een echte telefoon of tablet
SCHERMEN = {"d": (1440, 900, False), "t": (768, 1024, True), "m": (390, 844, True)}

class Stil(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

def main():
    UIT.mkdir(parents=True, exist_ok=True)
    for pagina in PAGINAS:  # alleen oude afdrukken van de pagina's die nu gemaakt worden
        for oud in UIT.glob(f"*-{pagina.replace('.html', '')}-*.png"):
            oud.unlink()
    srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Stil, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    basis = f"http://127.0.0.1:{srv.server_address[1]}/"
    beheer_srv, beheer_basis = None, None
    if any(p in BEHEER for p in PAGINAS):  # testserver met de testmodus van beheer
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0)); poort = s.getsockname()[1]
        beheer_srv = subprocess.Popen(["node", str(PROJECT / "scripts" / "serveer.mjs"), str(poort)], stdout=subprocess.DEVNULL)
        beheer_basis = f"http://127.0.0.1:{poort}/"
        for _ in range(50):
            try:
                socket.create_connection(("127.0.0.1", poort), timeout=0.2).close(); break
            except OSError:
                time.sleep(0.1)
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for code, (b, h, touch) in SCHERMEN.items():
            ctx = browser.new_context(viewport={"width": b, "height": h}, has_touch=touch, is_mobile=touch)
            ctx.add_init_script("try { sessionStorage.setItem('lux-intro-gezien', '1'); } catch (e) {}")
            for pagina in PAGINAS:
                page = ctx.new_page()
                if pagina in BEHEER:
                    rol, pad, *opslag = BEHEER[pagina]
                    koppen = {"x-testrol": rol, "x-testsessie": f"schermafdruk-{code}-{pagina}"}
                    if opslag:
                        koppen["x-testopslag"] = opslag[0]
                    page.set_extra_http_headers(koppen)
                    page.goto(beheer_basis + pad, wait_until="networkidle")
                else:
                    page.goto(basis + pagina, wait_until="load")
                page.wait_for_timeout(1000)
                page.evaluate("document.querySelectorAll('.opkomen, .woorden-kop, img.zoom, .stappen').forEach(e => e.classList.add('in-beeld')); document.querySelectorAll('.hero').forEach(e => e.classList.add('klaar'))")
                hoogte = page.evaluate("document.documentElement.scrollHeight")
                y, nr = 0, 0
                while y < hoogte:
                    page.evaluate(f"window.scrollTo({{ top: {y}, behavior: 'instant' }})")
                    page.wait_for_timeout(1300)  # kleurlaag en balk laten bijkomen (overgangen tot 1,2 s)
                    page.screenshot(path=str(UIT / f"{code}-{pagina.replace('.html', '')}-{nr:02d}.png"))
                    y += h - OVERLAP  # overlap, zodat niets onder de vaste balk wegvalt
                    nr += 1
                print(f"{code} {pagina}: {nr} schermen")
                page.close()
            ctx.close()
        browser.close()
    if beheer_srv:
        beheer_srv.terminate()
    print(f"Klaar: {UIT}")

if __name__ == "__main__":
    main()
