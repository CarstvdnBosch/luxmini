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
Nieuw boekjaar (S7): "beheer-overzicht-<rol>" (open jaar), "beheer-overzicht-afgesloten-<rol>", "beheer-overzicht-leeg-<rol>",
"beheer-boekjaar-nieuw-schrijven" (volgend jaar), "beheer-boekjaar-eerste-schrijven" (eerste jaar, testopslag "leeg"),
"beheer-boekjaar-afsluiten-schrijven" en "beheer-boekjaar-heropenen-schrijven" (de bevestigingen open) en
"beheer-boekingen-nieuw-jaar-schrijven" (Boekingen direct na "Begin boekjaar …"). Deze schermen, en "beheer-boekingen-leeg-<rol>"
(met de link naar Overzicht), worden ook op 360 px gefotografeerd (code "s").
Saldi en controle (S3): "beheer-overzicht-<rol>" toont nu "Alles klopt" en de saldi per maand, "beheer-overzicht-melding-<rol>"
(testopslag "afwijkend": de controle met de maandregels), "beheer-overzicht-leeg-jaar-<rol>" (jaar zonder boekingen),
"beheer-boekingen-<rol>" de saldi en lege maanden en "beheer-boekingen-maandlink-<rol>" (Boekingen na "Naar maart …").
Ook deze schermen op 360 px.
Btw per kwartaal (S4): "beheer-overzicht-btw-<rol>" met de klok van de browser op 15 mei van het lopende jaar (1e kwartaal
te betalen, 2e terug te vragen en "(loopt nog)", 3e en 4e nog niet begonnen); het afgesloten jaar ("€ 0,00 · niets te
betalen of terug te vragen" en te betalen) staat op "beheer-overzicht-afgesloten-<rol>". Ook op 360 px.
Importeren (S5, O49; alleen rol schrijven, met de VERZONNEN fixture en kopieën uit scripts/maak-fixture.mjs): "beheer-import-leeg-…"
(upload leeg), "-fout-" (geen bestand gekozen), "-bezig-" (de voorvertoning wordt gelezen), "-klopt-" (voorvertoning "Alles klopt",
nieuw jaar 2024), "-afwijkingen-" (rijmeldingen en vinkje, lopend jaar), "-vervangen-" (de dialoog open), "-afgesloten-" (jaar
ervoor), "-indeling-" (afwijkende indeling) en "-resultaat-" (Overzicht na importeren); daarnaast "beheer-overzicht-lezen" zonder
importknop. Alle importschermen ook op 360 px.
Export (tab heette Exporteren; S6, O57; beide rollen, klok op 15 mei van het lopende jaar): "beheer-export-jaar-<rol>" (heel jaar, standaard),
"-kwartaal-" (2e kwartaal, loopt nog), "-afgesloten-" (jaar ervoor, met de O16-regel), "-leeg-" (jaar erna, geen boekingen),
"-bezig-" (het ophalen bij de download wordt tegengehouden: "Bezig met maken…") en "-fout-" (het ophalen mislukt: de melding).
Ook op 360 px.
Klanten (brief 2026-12-30-beheer-klanten, K1): voor beide rollen "beheer-klanten-<rol>" (lijst), "beheer-klanten-leeg-<rol>"
(testopslag "leeg"), "beheer-klanten-zoek-geen-<rol>" (zoeken zonder treffers) en "beheer-klant-<variant>-<rol>" met de varianten
geen-factuur (Jansen), concept (de Vries), definitief (Smit) en verzendadres (apart verzendadres, zonder factuur); voor rol
schrijven "beheer-klant-nieuw-schrijven", "beheer-klant-fout-schrijven" (nieuwe klant met fouten), "beheer-klant-gewijzigd-409-schrijven"
en "beheer-klant-verwijderen-schrijven" (bevestiging open). "beheer-facturen-<rol>" toont de vijf tabs (sinds 30 dec. is Klanten een eigen tab). De schermen met een * in
de brief (lijst, facturen, klantvarianten, nieuw, verwijderen) ook op 390 × 664 (code "k").
Contacten importeren uit Wix (K2; alleen rol schrijven, met de VERZONNEN fixture tests/fixtures/wix-contacten-voorbeeld.csv):
"beheer-klanten-import-schrijven" (stap 1), "beheer-klanten-import-voorvertoning-schrijven" (boven, midden en onder: de afdrukken
lopen de hele pagina af), "beheer-klanten-import-geen-wix-schrijven", "beheer-klanten-import-fout-schrijven" (422, de fout bij het
contact) en "beheer-klanten-na-import-schrijven" (de lijst met "6 klanten toegevoegd."). Stap 1, de voorvertoning en na import
ook op 390 × 664.
Bank en kas apart, rubriek aan de goede kant (brief 2026-12-30-beheer-bank-kas, S3b; Ontwerprichting "Schermafdrukken"): voor beide
rollen "beheer-overzicht-bank-kas-<rol>" (lopend jaar met kasboekingen), "beheer-overzicht-zonder-kas-<rol>" (jaar ervoor),
"beheer-overzicht-melding-<rol>" (regels voor bank, kas en andere kant), "beheer-overzicht-leeg-jaar-<rol>", "beheer-boekingen-<rol>",
"beheer-boekingen-zonder-kas-<rol>", "beheer-boekingen-andere-kant-<rol>" (Boekingen na "Naar juni …", met het label) en
"beheer-export-jaar-<rol>" (met de kasregel) / "beheer-export-kwartaal-<rol>" (2e kwartaal, zonder); alleen rol schrijven
"beheer-boeking-andere-kant-schrijven" (wijzigscherm met de melding), "beheer-boeking-nieuw-schrijven" (rubriek vóór de kant),
"beheer-boeking-kant-gewisseld-schrijven" (1300 weggehaald na Uitgegeven), "beheer-boekjaar-nieuw-schrijven",
"beheer-boekjaar-eerste-schrijven", "beheer-boekjaar-fout-schrijven" (beginsaldo kas ongeldig), "beheer-import-voorvertoning-kas-schrijven"
(nieuw jaar 2024) en "beheer-import-vervangen-kas-schrijven" (lopend jaar, beginsaldo kas blijft). Al deze schermen op 1440, 768,
390 × 844, 390 × 664 (code "k") en 360 px (code "s").
"""
import sys, pathlib, threading, functools, subprocess, socket, time, datetime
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
    # nieuw boekjaar (S7): overzicht met een open, een afgesloten en geen boekjaar
    BEHEER[f"beheer-overzicht-{_rol}"] = (_rol, "beheer#overzicht")
    BEHEER[f"beheer-overzicht-afgesloten-{_rol}"] = (_rol, f"beheer#overzicht/{datetime.date.today().year - 1}")
    BEHEER[f"beheer-overzicht-leeg-{_rol}"] = (_rol, "beheer#overzicht", "leeg")
    # saldi en controle (S3): melding (testopslag afwijkend), leeg jaar en Boekingen na de maandlink
    BEHEER[f"beheer-overzicht-melding-{_rol}"] = (_rol, "beheer#overzicht", "afwijkend")
    BEHEER[f"beheer-overzicht-leeg-jaar-{_rol}"] = (_rol, f"beheer#overzicht/{datetime.date.today().year + 1}")
    BEHEER[f"beheer-boekingen-maandlink-{_rol}"] = (_rol, "beheer#overzicht", "afwijkend", "maandlink")
    # btw per kwartaal (S4): klok op 15 mei, zodat er een lopend en een nog niet begonnen kwartaal is
    BEHEER[f"beheer-overzicht-btw-{_rol}"] = (_rol, "beheer#overzicht", None, "klok-mei")
# klanten (brief 2026-12-30-beheer-klanten, K1): eigen tab Klanten (besluit Carst 30 dec.)
KLANT_VARIANTEN = {"geen-factuur": 1, "concept": 4, "definitief": 3, "verzendadres": 7}
for _rol in ("schrijven", "lezen"):
    BEHEER[f"beheer-klanten-{_rol}"] = (_rol, "beheer#klanten")
    BEHEER[f"beheer-klanten-leeg-{_rol}"] = (_rol, "beheer#klanten", "leeg")
    BEHEER[f"beheer-klanten-zoek-geen-{_rol}"] = (_rol, "beheer#klanten", None, "klant-zoek-geen")
    for _v, _id in KLANT_VARIANTEN.items():
        BEHEER[f"beheer-klant-{_v}-{_rol}"] = (_rol, f"beheer#klant/{_id}")
BEHEER["beheer-klant-nieuw-schrijven"] = ("schrijven", "beheer#klant/nieuw")
BEHEER["beheer-klant-fout-schrijven"] = ("schrijven", "beheer#klant/nieuw", None, "klant-fout")
BEHEER["beheer-klant-gewijzigd-409-schrijven"] = ("schrijven", "beheer#klant/1", None, "klant-409")
BEHEER["beheer-klant-verwijderen-schrijven"] = ("schrijven", "beheer#klant/1", None, "klant-verwijderen")
# deze schermen ook op 390 × 664 (code "k"; de * in de brief)
OOK_664 = {f"beheer-{n}-{r}" for n in ("facturen", "klanten", *(f"klant-{v}" for v in KLANT_VARIANTEN)) for r in ("schrijven", "lezen")}
OOK_664 |= {"beheer-klant-nieuw-schrijven", "beheer-klant-verwijderen-schrijven"}
# contacten importeren uit Wix (K2): alleen rol schrijven
for _stap in ("import", "import-voorvertoning", "import-geen-wix", "import-fout", "na-import"):
    BEHEER[f"beheer-klanten-{_stap}-schrijven"] = ("schrijven", "beheer#klanten/import", None, f"wix-{_stap}")
OOK_664 |= {"beheer-klanten-import-schrijven", "beheer-klanten-import-voorvertoning-schrijven", "beheer-klanten-na-import-schrijven"}
WIX_FIXTURE = PROJECT / "tests" / "fixtures" / "wix-contacten-voorbeeld.csv"
# alleen rol schrijven (rol lezen heeft geen nieuw boekjaar en geen afsluiten/heropenen): (rol, pad, testopslag, actie)
BEHEER["beheer-boekjaar-nieuw-schrijven"] = ("schrijven", "beheer#boekjaar/nieuw")
BEHEER["beheer-boekjaar-eerste-schrijven"] = ("schrijven", "beheer#boekjaar/nieuw", "leeg")
BEHEER["beheer-boekjaar-afsluiten-schrijven"] = ("schrijven", "beheer#overzicht", None, "afsluiten")
BEHEER["beheer-boekjaar-heropenen-schrijven"] = ("schrijven", f"beheer#overzicht/{datetime.date.today().year - 1}", None, "heropenen")
BEHEER["beheer-boekingen-nieuw-jaar-schrijven"] = ("schrijven", "beheer#boekjaar/nieuw", None, "nieuw-jaar")
# bank en kas apart, rubriek aan de goede kant (S3b)
for _rol in ("schrijven", "lezen"):
    _j = datetime.date.today().year
    BEHEER[f"beheer-overzicht-bank-kas-{_rol}"] = (_rol, "beheer#overzicht")
    BEHEER[f"beheer-overzicht-zonder-kas-{_rol}"] = (_rol, f"beheer#overzicht/{_j - 1}")
    BEHEER[f"beheer-boekingen-zonder-kas-{_rol}"] = (_rol, f"beheer#boekingen/{_j - 1}")
    BEHEER[f"beheer-boekingen-andere-kant-{_rol}"] = (_rol, "beheer#overzicht", "afwijkend", "maandlink-juni")
BEHEER["beheer-boeking-andere-kant-schrijven"] = ("schrijven", f"beheer#boekingen/{datetime.date.today().year}", "afwijkend", "andere-kant-boeking")
BEHEER["beheer-boeking-kant-gewisseld-schrijven"] = ("schrijven", "beheer#boeking/nieuw", None, "kant-gewisseld")
BEHEER["beheer-boekjaar-fout-schrijven"] = ("schrijven", "beheer#boekjaar/nieuw", None, "boekjaar-fout")
BEHEER["beheer-import-voorvertoning-kas-schrijven"] = ("schrijven", "beheer#import", None, "import-kas-nieuw")
BEHEER["beheer-import-vervangen-kas-schrijven"] = ("schrijven", "beheer#import", None, "import-kas-vervangen")
S3B = {f"beheer-{n}-{r}" for n in ("overzicht-bank-kas", "overzicht-zonder-kas", "overzicht-melding", "overzicht-leeg-jaar", "boekingen",
       "boekingen-zonder-kas", "boekingen-andere-kant", "export-jaar", "export-kwartaal") for r in ("schrijven", "lezen")}
S3B |= {f"beheer-{n}-schrijven" for n in ("boeking-andere-kant", "boeking-nieuw", "boeking-kant-gewisseld", "boekjaar-nieuw", "boekjaar-eerste",
        "boekjaar-fout", "import-voorvertoning-kas", "import-vervangen-kas")}
OOK_664 |= S3B
# importeren (S5, O49): stap en bestand per scherm
for _stap in ("leeg", "fout", "bezig", "klopt", "afwijkingen", "vervangen", "afgesloten", "indeling", "resultaat"):
    BEHEER[f"beheer-import-{_stap}-schrijven"] = ("schrijven", "beheer#import", None, f"import-{_stap}")
# exporteren (S6, O57): beide rollen; de stand per scherm in export_actie
for _rol in ("schrijven", "lezen"):
    _j = datetime.date.today().year
    BEHEER[f"beheer-export-jaar-{_rol}"] = (_rol, "beheer#exporteren", None, "export-jaar")
    BEHEER[f"beheer-export-kwartaal-{_rol}"] = (_rol, "beheer#exporteren", None, "export-kwartaal")
    BEHEER[f"beheer-export-afgesloten-{_rol}"] = (_rol, f"beheer#exporteren/{_j - 1}", None, "export-afgesloten")
    BEHEER[f"beheer-export-leeg-{_rol}"] = (_rol, f"beheer#exporteren/{_j + 1}", None, "export-leeg")
    BEHEER[f"beheer-export-bezig-{_rol}"] = (_rol, "beheer#exporteren", None, "export-bezig")
    BEHEER[f"beheer-export-fout-{_rol}"] = (_rol, "beheer#exporteren", None, "export-fout")
# deze schermen ook op 360 px (ontwerpcriteria S7)
OOK_360 = {k for k in BEHEER if k.startswith(("beheer-overzicht-", "beheer-boekjaar-", "beheer-boekingen-nieuw-jaar-", "beheer-boekingen-leeg-", "beheer-boekingen-maandlink-", "beheer-import-", "beheer-export-"))}
OOK_360 |= {"beheer-boekingen-schrijven", "beheer-boekingen-lezen"}  # S3: saldi en lege maanden ook op 360 px
OOK_360 |= S3B  # S3b: alle schermen van de brief ook op 360 px

def iban_test(bban="TEST0000000042", land="NL"):
    """Een IBAN met een kloppend controlegetal en de verzonnen bankcode TEST (er staat geen IBAN letterlijk in de repo)."""
    getal = "".join(str(ord(c) - 55) if c.isalpha() else c for c in bban + land + "00")
    return f"{land}{98 - int(getal) % 97:02d}{bban}"

# S5: de verzonnen bestanden voor de importschermen, gemaakt door scripts/maak-fixture.mjs (geen extra bestanden in de repo)
_IMPORT_JS = """
import { fixtureModel, bouwXlsx } from './scripts/maak-fixture.mjs';
const soort = process.argv[1], jaar = Number(process.argv[2]);
const m = fixtureModel();
const zet = (j) => { m.jaar = j; for (const x of m.maanden) for (const r of Object.values(x.rijen)) if (r.A && r.A.datum) r.A.datum = j + r.A.datum.slice(4); };
const maand = (n) => m.maanden.find((x) => x.naam === n);
if (soort === 'afwijkingen') { zet(jaar); maand('Mrt').rijen[17].H = 5; maand('Jun').rijen[17].S = 15; }
if (soort === 'vervangen') zet(jaar);
if (soort === 'afgesloten') zet(jaar - 1);
if (soort === 'indeling') { m.maanden = m.maanden.filter((x) => x.naam !== 'Mei'); maand('Jun').d1 = null; maand('Aug').zonderSomrij = true; }
process.stdout.write(Buffer.from(bouwXlsx(m)).toString('base64'));
"""
def import_bestand(soort):
    jaar = str(datetime.date.today().year)
    uit = subprocess.run(["node", "--input-type=module", "-e", _IMPORT_JS, soort, jaar], cwd=PROJECT, capture_output=True, check=True)
    import base64
    return base64.b64decode(uit.stdout)

def import_actie(page, stap):
    """S5: zet het importscherm in de stand van O49."""
    if stap == "leeg":
        return
    knop = page.get_by_role("button", name="Bekijk de voorvertoning")
    if stap == "fout":
        knop.click()
        page.locator("#paneel-overzicht .fout").wait_for()
        return
    soort = {"klopt": "klopt", "resultaat": "klopt", "bezig": "klopt", "kas-nieuw": "klopt", "kas-vervangen": "vervangen"}.get(stap, stap)
    page.locator("#imp-bestand").set_input_files({"name": "administratie-voorbeeld.xlsx", "mimeType": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "buffer": import_bestand(soort)})
    if stap == "bezig":
        page.route("**/api/beheer/boekjaren/*", lambda route: None)  # het antwoord blijft uit: de knop blijft "Bezig met lezen…"
        knop.click()
        page.get_by_role("button", name="Bezig met lezen…").wait_for()
        return
    knop.click()
    page.locator("#paneel-overzicht .import-scherm:focus").wait_for()
    if stap == "vervangen":
        page.get_by_label("Ik heb gezien wat er afwijkt en wil toch importeren").check() if page.locator("#imp-akkoord").count() else None
        page.get_by_role("button", name="Vervang alle boekingen van").click()
        page.get_by_role("dialog").wait_for()
    elif stap == "resultaat":
        page.get_by_role("button", name="Importeer 23 boekingen in 2024").click()
        page.locator("#overzicht-status:not(:empty)").wait_for()
    elif stap.startswith("kas-"):
        page.locator(".import-kas").wait_for()  # S3b (O70): de kaszin boven "Per maand"
    page.evaluate("window.scrollTo(0, 0)")

def beheer_actie(page, actie):
    """Zet een beheerscherm in de stand voor de ontwerpgate (S7): een bevestiging open of net na een nieuw boekjaar.
    S3: "maandlink" klikt in de controle op de link naar maart (tab Boekingen, kop van maart bovenaan)."""
    if actie in ("afsluiten", "heropenen"):
        page.locator("#ov-wissel").click()
        page.get_by_role("dialog").wait_for()
    elif actie == "nieuw-jaar":
        page.get_by_label("Rekeningnummer (IBAN)").fill(iban_test())
        page.get_by_role("button", name="Begin boekjaar").click()
        page.locator("#boeking-status:not(:empty)").wait_for()
    elif actie in ("maandlink", "maandlink-juni"):
        page.locator(".controle-fout a", has_text="Naar maart" if actie == "maandlink" else "Naar juni").click()
        page.locator("#paneel-boekingen h3:focus").wait_for()
    # S3b: bestaande boeking aan de andere kant, kant gewisseld en een fout bij het beginsaldo kas
    elif actie == "andere-kant-boeking":
        page.locator("#paneel-boekingen a:visible", has_text="Testretour stof").first.click()
        page.locator(".andere-kant-melding").wait_for()
    elif actie == "kant-gewisseld":
        page.locator("#bk-richting .seg label", has_text="Ontvangen").click()
        page.get_by_label("Rubriek").select_option("1300")
        page.locator("#bk-richting .seg label", has_text="Uitgegeven").click()
        page.locator("#bk-rubriek-weg:not(:empty)").wait_for()
    elif actie == "boekjaar-fout":
        page.get_by_label("Beginsaldo kas op 1 januari", exact=False).fill("veel")
        page.get_by_role("button", name="Begin boekjaar").click()
        page.locator("#bj-beginsaldo-kas + .fout").wait_for()
    elif actie.startswith("import-"):
        import_actie(page, actie[len("import-"):])
    elif actie.startswith("export-"):
        export_actie(page, actie[len("export-"):])
    # klanten (K1)
    elif actie == "klant-zoek-geen":
        page.get_by_role("searchbox", name="Zoek een klant").fill("Niemandsland")
        page.locator(".lijst-uitkomst", has_text="Geen klanten gevonden").wait_for()
    elif actie == "klant-fout":
        page.get_by_label("E-mail (optioneel)").fill("fout@@voorbeeld.test")
        page.get_by_role("button", name="Klant opslaan").click()
        page.locator(".fout").first.wait_for()
    elif actie == "klant-409":
        # iemand anders wijzigt de klant intussen (zelfde testopslag), daarna opslaan met de oude versie
        page.evaluate("""fetch('/api/beheer/klanten/1', { method: 'PUT', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ naam: 'Testklant Jansen', plaats: 'Andere Plaats', versie: 1 }) })""")
        page.get_by_label("Plaats", exact=True).fill("Mijn Plaats")
        page.get_by_role("button", name="Opslaan", exact=True).click()
        page.get_by_role("button", name="Nieuwste gegevens laden").wait_for()
    elif actie == "klant-verwijderen":
        page.get_by_role("button", name="Klant verwijderen").click()
        page.get_by_role("dialog").wait_for()
    # contacten importeren uit Wix (K2), met de VERZONNEN fixture
    elif actie.startswith("wix-") and actie != "wix-import":
        tekst = WIX_FIXTURE.read_text(encoding="utf-8")
        if actie == "wix-import-geen-wix":
            tekst, naam = "Naam,Email\nProef,proef@voorbeeld.test\n", "ander.csv"
        else:
            naam = "contacten.csv"
        if actie == "wix-import-fout":
            tekst = tekst.replace("komma@voorbeeld.test", "kapot adres@voorbeeld.test")
        page.get_by_label("Wix-export (.csv)").set_input_files({"name": naam, "mimeType": "text/csv", "buffer": tekst.encode("utf-8")})
        page.get_by_role("button", name="Bekijk de voorvertoning").click()
        page.locator("#klanten-app h2:focus").wait_for()
        if actie in ("wix-import-fout", "wix-na-import"):
            page.get_by_role("button", name="Opslaan", exact=True).click()
            page.locator("#klanten-app > .melding[role=alert]:focus" if actie == "wix-import-fout" else "#klant-status:not(:empty)").wait_for()
        page.evaluate("window.scrollTo(0, 0)")

def export_actie(page, stand):
    """S6 (O57): zet Exporteren in de stand voor de ontwerpgate."""
    page.locator("#ex-download").wait_for()
    if stand == "kwartaal":
        page.locator("#ex-periode label", has_text="2e kwartaal").click()
    elif stand in ("bezig", "fout"):
        # het ophalen bij de download blijft uit ("bezig") of mislukt ("fout"); het eerste ophalen is al gebeurd
        page.route("**/api/beheer/export?*", (lambda route: None) if stand == "bezig" else (lambda route: route.abort()))
        page.locator("#ex-download").click()
        if stand == "bezig":
            page.locator("#ex-download", has_text="Bezig met maken").wait_for()
        else:
            page.locator(".export-fout:not([hidden])").wait_for()
    page.evaluate("window.scrollTo(0, 0)")
PAGINAS = sys.argv[1:] or ["index.html", "werkwijze.html", "kraamcadeauboxen.html", "prematuurkleding.html", "babynest.html", "inspiratie.html", "inspiratie-kleding.html", "inspiratie-knuffels-en-babynest.html", "inspiratie-siliconen-en-hangers.html", "inspiratie-kraamcadeauboxen.html", "contact.html", *BEHEER.keys()]
OVERLAP = 100  # px: hoogte van de vaste balk plus marge
# touch = has_touch + is_mobile: dan gelden (hover: none) en (pointer: coarse), zoals op een echte telefoon of tablet
SCHERMEN = {"d": (1440, 900, False), "t": (768, 1024, True), "m": (390, 844, True), "s": (360, 800, True), "k": (390, 664, True)}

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
                if code == "s" and pagina not in OOK_360:
                    continue  # 360 px alleen voor de schermen van S7
                if code == "k" and pagina not in OOK_664:
                    continue  # 390 × 664 alleen voor de klantschermen met een * (K1)
                page = ctx.new_page()
                if pagina in BEHEER:
                    rol, pad, *rest = BEHEER[pagina]
                    opslag = rest[0] if rest else None
                    actie = rest[1] if len(rest) > 1 else None
                    koppen = {"x-testrol": rol, "x-testsessie": f"schermafdruk-{code}-{pagina}"}
                    if opslag:
                        koppen["x-testopslag"] = opslag
                    page.set_extra_http_headers(koppen)
                    if actie == "klok-mei" or (actie or "").startswith("export-"):  # S4, S6: vaste datum in de browser vóór het laden
                        page.clock.set_fixed_time(datetime.datetime(datetime.date.today().year, 5, 15, 10, 0))
                        actie = None if actie == "klok-mei" else actie
                    page.goto(beheer_basis + pad, wait_until="networkidle")
                    if actie:
                        page.wait_for_timeout(500)
                        beheer_actie(page, actie)
                else:
                    page.goto(basis + pagina, wait_until="load")
                page.wait_for_timeout(1000)
                page.evaluate("document.querySelectorAll('.opkomen, .woorden-kop, img.zoom, .stappen').forEach(e => e.classList.add('in-beeld')); document.querySelectorAll('.hero').forEach(e => e.classList.add('klaar'))")
                hoogte = page.evaluate("document.documentElement.scrollHeight")
                y, nr = 0, 0
                if pagina in BEHEER and BEHEER[pagina][3:4] in (("maandlink",), ("maandlink-juni",)):
                    y = page.evaluate("window.scrollY")  # het eerste scherm is de stand na de maandlink (S3, O37)
                while y < hoogte:
                    page.evaluate(f"window.scrollTo({{ top: {y}, behavior: 'instant' }})")
                    page.wait_for_timeout(1300)  # kleurlaag en balk laten bijkomen (overgangen tot 1,2 s)
                    page.screenshot(path=str(UIT / f"{code}-{pagina.replace('.html', '')}-{nr:02d}.png"))
                    y += h - OVERLAP  # overlap, zodat niets onder de vaste balk wegvalt
                    nr += 1
                print(f"{code} {pagina}: {nr} schermen")
                page.unroute_all(behavior="ignoreErrors")  # S5/S6 "bezig": het tegengehouden antwoord netjes laten vallen
                page.close()
            ctx.close()
        browser.close()
    if beheer_srv:
        beheer_srv.terminate()
    print(f"Klaar: {UIT}")

if __name__ == "__main__":
    main()
