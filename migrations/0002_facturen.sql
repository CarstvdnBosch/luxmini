-- Beheer LUX mini: facturen (brief 2026-12-28-beheer-factuur, criterium 1; besluiten Carst 28 dec.).
-- Cloudflare D1 (SQLite). Toepassen: npx wrangler d1 migrations apply luxmini-beheer --remote
-- Bedragen altijd als gehele centen. Prijzen zijn inclusief btw. Geen gegevens in dit bestand:
-- de standaard bedrijfsgegevens staan in src/beheer/factuur.js; btw-id, IBAN en tenaamstelling vult Carien in bij Instellingen.

-- Instellingen voor facturen: precies één rij (id = 1).
-- Het startnummer en standaardvoorwaarden vervallen (besluit V1 en V9); de betaalzin is vast en volgt de vervaldatum.
CREATE TABLE instellingen (
  id                   INTEGER PRIMARY KEY CHECK (id = 1),
  bedrijfsnaam         TEXT NOT NULL CHECK (length(bedrijfsnaam) BETWEEN 1 AND 120),
  straat               TEXT NOT NULL DEFAULT '',
  postcode             TEXT NOT NULL DEFAULT '',
  plaats               TEXT NOT NULL DEFAULT '',
  land                 TEXT NOT NULL DEFAULT 'Nederland',
  email                TEXT NOT NULL DEFAULT '',
  telefoon             TEXT NOT NULL DEFAULT '',
  kvk                  TEXT NOT NULL DEFAULT '',
  btw_id               TEXT NOT NULL DEFAULT '',
  iban                 TEXT NOT NULL DEFAULT '',
  tenaamstelling       TEXT NOT NULL DEFAULT '',
  betaaltermijn_dagen  INTEGER NOT NULL DEFAULT 30 CHECK (betaaltermijn_dagen BETWEEN 1 AND 365),
  gewijzigd_door       TEXT,
  gewijzigd_op         TEXT
);

-- Nummering: een eigen reeks per kalenderjaar van de factuurdatum (2027-001, 2027-002 …; besluit V1).
-- laatste = het laatst uitgegeven volgnummer van dat jaar. Wordt alleen in dezelfde batch als "definitief maken" opgehoogd.
CREATE TABLE factuurnummers (
  jaar      INTEGER PRIMARY KEY CHECK (jaar BETWEEN 2000 AND 2100),
  laatste   INTEGER NOT NULL DEFAULT 0 CHECK (laatste >= 0)
);

-- Klanten. Verzendadres leeg = gelijk aan het factuuradres.
CREATE TABLE klanten (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  naam              TEXT NOT NULL CHECK (length(naam) BETWEEN 1 AND 120),
  email             TEXT NOT NULL DEFAULT '',
  telefoon          TEXT NOT NULL DEFAULT '',
  straat            TEXT NOT NULL DEFAULT '',
  postcode          TEXT NOT NULL DEFAULT '',
  plaats            TEXT NOT NULL DEFAULT '',
  land              TEXT NOT NULL DEFAULT 'Nederland',
  verzend_straat    TEXT NOT NULL DEFAULT '',
  verzend_postcode  TEXT NOT NULL DEFAULT '',
  verzend_plaats    TEXT NOT NULL DEFAULT '',
  verzend_land      TEXT NOT NULL DEFAULT '',
  aangemaakt_door   TEXT,
  aangemaakt_op     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  gewijzigd_door    TEXT,
  gewijzigd_op      TEXT,
  versie            INTEGER NOT NULL DEFAULT 1
);

-- Facturen en creditfacturen. Een concept heeft geen nummer (een verwijderd concept laat dus geen gat).
-- Bij definitief maken komen nummer en een vaste kopie van klant en bedrijf (incl. IBAN, tenaamstelling, btw-id) erin;
-- daarna veranderen alleen de betaling (al betaald, betaald op, door wie en wanneer) en later de koppeling met een boeking.
CREATE TABLE facturen (
  id                      INTEGER PRIMARY KEY AUTOINCREMENT,
  status                  TEXT NOT NULL DEFAULT 'concept' CHECK (status IN ('concept', 'definitief')),
  soort                   TEXT NOT NULL DEFAULT 'factuur' CHECK (soort IN ('factuur', 'credit')),
  nummer                  TEXT UNIQUE,
  nummer_jaar             INTEGER,
  volgnummer              INTEGER,
  credit_bij_id           INTEGER REFERENCES facturen (id),
  credit_bij_nummer       TEXT,
  klant_id                INTEGER REFERENCES klanten (id),
  titel                   TEXT NOT NULL DEFAULT '' CHECK (length(titel) <= 120),
  uitgiftedatum           TEXT CHECK (uitgiftedatum IS NULL OR uitgiftedatum GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  vervaldatum             TEXT CHECK (vervaldatum IS NULL OR vervaldatum GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  leverdatum              TEXT CHECK (leverdatum IS NULL OR leverdatum GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  opmerkingen             TEXT NOT NULL DEFAULT '' CHECK (length(opmerkingen) <= 2000),
  reden_nul               TEXT NOT NULL DEFAULT '' CHECK (length(reden_nul) <= 300),
  betaallink              TEXT NOT NULL DEFAULT '' CHECK (betaallink = '' OR (length(betaallink) <= 300 AND betaallink LIKE 'https://%')),
  al_betaald_cent         INTEGER NOT NULL DEFAULT 0 CHECK (al_betaald_cent >= 0),
  betaald_op              TEXT,
  betaling_door           TEXT,
  betaling_vastgelegd_op  TEXT,
  klant_kopie             TEXT,   -- JSON, vast vanaf definitief
  bedrijf_kopie           TEXT,   -- JSON, vast vanaf definitief
  boeking_id              INTEGER REFERENCES boekingen (id),   -- voor later (S2): nog niet gebruikt
  schrijf_token           TEXT,   -- koppelt regels aan precies deze schrijfactie (gelijktijdig wijzigen)
  versie                  INTEGER NOT NULL DEFAULT 1,
  aangemaakt_door         TEXT,
  aangemaakt_op           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  gewijzigd_door          TEXT,
  gewijzigd_op            TEXT,
  definitief_door         TEXT,
  definitief_op           TEXT,
  UNIQUE (nummer_jaar, volgnummer),
  CHECK ((status = 'concept' AND nummer IS NULL AND volgnummer IS NULL)
      OR (status = 'definitief' AND nummer IS NOT NULL AND volgnummer IS NOT NULL AND klant_kopie IS NOT NULL AND bedrijf_kopie IS NOT NULL)),
  CHECK (soort = 'factuur' OR credit_bij_id IS NOT NULL)
);
CREATE INDEX facturen_datum ON facturen (uitgiftedatum, id);
CREATE INDEX facturen_credit ON facturen (credit_bij_id);

-- Regels: prijs per stuk inclusief btw in centen, aantal 1–999, tarief 21, 9 of 0.
CREATE TABLE factuurregels (
  factuur_id    INTEGER NOT NULL REFERENCES facturen (id) ON DELETE CASCADE,
  volgorde      INTEGER NOT NULL CHECK (volgorde >= 0),
  omschrijving  TEXT NOT NULL DEFAULT '' CHECK (length(omschrijving) <= 300),
  aantal        INTEGER NOT NULL CHECK (aantal BETWEEN 1 AND 999),
  prijs_cent    INTEGER NOT NULL CHECK (prijs_cent BETWEEN -1000000 AND 1000000),
  tarief        INTEGER NOT NULL CHECK (tarief IN (21, 9, 0)),
  PRIMARY KEY (factuur_id, volgorde)
);

-- Bewaarplicht (W12) en "na definitief niet meer wijzigen" (criterium 9), ook in de database zelf:
-- een definitieve factuur wordt nooit verwijderd; alleen betaling, versie, boeking en wie/wanneer mogen nog veranderen.
CREATE TRIGGER facturen_definitief_niet_verwijderen BEFORE DELETE ON facturen
WHEN OLD.status = 'definitief'
BEGIN SELECT RAISE(ABORT, 'definitief'); END;

CREATE TRIGGER facturen_definitief_niet_wijzigen BEFORE UPDATE ON facturen
WHEN OLD.status = 'definitief' AND (
     NEW.status IS NOT OLD.status OR NEW.soort IS NOT OLD.soort OR NEW.nummer IS NOT OLD.nummer
  OR NEW.nummer_jaar IS NOT OLD.nummer_jaar OR NEW.volgnummer IS NOT OLD.volgnummer
  OR NEW.credit_bij_id IS NOT OLD.credit_bij_id OR NEW.credit_bij_nummer IS NOT OLD.credit_bij_nummer
  OR NEW.klant_id IS NOT OLD.klant_id OR NEW.titel IS NOT OLD.titel
  OR NEW.uitgiftedatum IS NOT OLD.uitgiftedatum OR NEW.vervaldatum IS NOT OLD.vervaldatum OR NEW.leverdatum IS NOT OLD.leverdatum
  OR NEW.opmerkingen IS NOT OLD.opmerkingen OR NEW.reden_nul IS NOT OLD.reden_nul OR NEW.betaallink IS NOT OLD.betaallink
  OR NEW.klant_kopie IS NOT OLD.klant_kopie OR NEW.bedrijf_kopie IS NOT OLD.bedrijf_kopie
  OR NEW.definitief_door IS NOT OLD.definitief_door OR NEW.definitief_op IS NOT OLD.definitief_op)
BEGIN SELECT RAISE(ABORT, 'definitief'); END;

CREATE TRIGGER factuurregels_definitief_toevoegen BEFORE INSERT ON factuurregels
WHEN (SELECT status FROM facturen WHERE id = NEW.factuur_id) = 'definitief'
BEGIN SELECT RAISE(ABORT, 'definitief'); END;

CREATE TRIGGER factuurregels_definitief_wijzigen BEFORE UPDATE ON factuurregels
WHEN (SELECT status FROM facturen WHERE id = OLD.factuur_id) = 'definitief'
BEGIN SELECT RAISE(ABORT, 'definitief'); END;

CREATE TRIGGER factuurregels_definitief_verwijderen BEFORE DELETE ON factuurregels
WHEN (SELECT status FROM facturen WHERE id = OLD.factuur_id) = 'definitief'
BEGIN SELECT RAISE(ABORT, 'definitief'); END;
