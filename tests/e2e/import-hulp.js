// Gedeelde hulp voor de e2e-toetsen van de import (brief 2026-11-07-beheer-administratie, S5): de VERZONNEN fixture en kopieën
// die met scripts/maak-fixture.mjs in de test worden opgebouwd (geen extra bestanden, criterium 5).
import { readFileSync } from 'node:fs';
import { fixtureModel, bouwXlsx, FIXTURE_PAD } from '../../scripts/maak-fixture.mjs';

export { fixtureModel, bouwXlsx };
export const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const FIXTURE = readFileSync(FIXTURE_PAD);
const kloon = (v) => JSON.parse(JSON.stringify(v));
export const maand = (model, naam) => model.maanden.find((m) => m.naam === naam);
/** Kopie van het model voor een ander jaar (alle datums en D1). */
export function metJaar(model, jaar) {
  const m = kloon(model);
  m.jaar = jaar;
  for (const mnd of m.maanden) for (const r of Object.values(mnd.rijen)) if (r.A && r.A.datum) r.A.datum = `${jaar}${r.A.datum.slice(4)}`;
  return m;
}
/** Kopie met rijen die niet kloppen: maart rij 18 zonder datum (niet opgeslagen), juni rij 17 met een verdeling die niet optelt. */
export function metAfwijkingen() {
  const m = fixtureModel();
  maand(m, 'Maart').rijen[18].A = 'gisteren';
  maand(m, 'Juni').rijen[17].S = 15;
  return m;
}
/** Kopie met een afwijkende indeling: mei ontbreekt, tekst in kolom S, lege D1 in juni, geen somrij in augustus. */
export function metAndereIndeling() {
  const m = fixtureModel();
  m.maanden = m.maanden.filter((x) => x.naam !== 'Mei');
  maand(m, 'April').rijen[17].S = 'tekst';
  maand(m, 'Juni').d1 = null;
  maand(m, 'Augustus').zonderSomrij = true;
  return m;
}
/** Een bestand voor setInputFiles. */
export const bestand = (buffer, name = 'administratie-voorbeeld.xlsx', mimeType = XLSX) => ({ name, mimeType, buffer: Buffer.from(buffer) });
