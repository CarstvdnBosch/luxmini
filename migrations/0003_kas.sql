-- Beheer LUX mini: bank en kas apart (brief 2026-12-30-beheer-bank-kas, S3b, criterium 1).
-- Cloudflare D1 (SQLite). Toepassen VÓÓR de merge naar main: npx wrangler d1 migrations apply luxmini-beheer --remote
-- Achterwaarts veilig: alleen een nieuwe kolom met een standaardwaarde. De oude code noemt hem in geen enkele INSERT of SELECT
-- en werkt dus gewoon door; bestaande boekjaren krijgen beginsaldo kas 0. Bedragen als gehele centen (R12). Geen gegevens.

-- Het beginsaldo van de kas op 1 januari; beginsaldo_cent (0001) is vanaf nu het beginsaldo bank.
ALTER TABLE boekjaren ADD COLUMN beginsaldo_kas_cent INTEGER NOT NULL DEFAULT 0;
