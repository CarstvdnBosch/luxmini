// LUX mini — beheer: btw per maand en kwartaal (brief 2026-11-07-beheer-administratie, S4, #47). Eén gedeelde rekenmodule: het
// overzicht in de Worker (src/beheer/overzicht-api.js, via src/beheer/btw.js, dat deze functies doorzet) en de export (S6,
// public/beheer/export-xlsx.js: de opgeslagen waarden van kolom I/J en de tabs OB Aangifte en Q1–Q4). Sinds S6 staat de code hier,
// zodat de browser het Excel-bestand met precies dezelfde rekenwijze kan opbouwen (zoals saldi-basis.js sinds S5).
//
// Precies zoals de Excel (S4 criterium 1; de verschillen uit V10 horen erbij, de app volgt de Excel tot Carst of de accountant
// anders besluit):
//   kolom I (af te dragen) per regel   = bank-ontvangst (D) / 121 × 21 als btw-code 1, anders 0   (kas telt niet mee)
//   kolom J (voorbelasting) per regel  = bank-uitgave (E) / 121 × 21 als btw-code 2, anders 0     (kas telt niet mee)
//   kolom M (Verkopen 1300)            = het bedrag van rubriek 1300 bij een ontvangst (bank en kas; ongeacht de btw-code);
//                                        M staat in de Excel aan de ontvangstkant (AB = (D+F) − (K+M+Q)), dus een uitgave op 1300
//                                        telt niet mee
//   per maand, kwartaal en jaar: 1a omzet = som M / 1,21; 1a btw = omzet × 0,21; 5b voorbelasting = som J; saldo = btw − voorbelasting
//
// Geen tussentijdse afronding (R12): alle waarden zijn exacte breuken met noemer 121, opgeslagen als gehele teller in
// "honderdeenentwintigsten van een cent" (veld *_121). Zo is omzet = M × 100 / 121, btw = M × 21 / 121 en I/J = bedrag × 21 / 121.
// Pas voor de weergave wordt per uitkomst één keer afgerond op hele centen (veld *_cent). Een teller / 121 kan nooit precies op
// een halve cent uitkomen (121 is oneven), dus de manier van afronden bij "half" maakt niet uit.
import { teltMee, maandVan } from './saldi-basis.js';

export const NOEMER = 121;
export const VERKOPEN = 1300;
export const KWARTAAL_MAANDEN = [[1, 3], [4, 6], [7, 9], [10, 12]];

const geheel = (v) => Math.trunc(Number(v) || 0);

/** Een teller (in 1/121 cent) afgerond op hele centen; nooit −0. */
export function naarCent(teller) {
  const t = geheel(teller);
  const c = Math.floor((2 * Math.abs(t) + NOEMER) / (2 * NOEMER));
  return t < 0 && c ? -c : c;
}

/**
 * De btw-kolommen van één boeking: { m_cent (kolom M), i_121 (kolom I), j_121 (kolom J) }.
 * Een boeking zonder leesbare datum telt niet mee (zelfde filter als de saldi, saldi.js).
 */
export function btwRegel(b) {
  if (!b || !teltMee(b)) return { m_cent: 0, i_121: 0, j_121: 0 };
  const bedrag = geheel(b.bedrag_cent);
  const code = geheel(b.btw_code);
  const bank = b.rekening === 'bank';
  const m = b.richting === 'ontvangen'
    ? (b.verdeling || []).filter((d) => geheel(d && d.rubriekcode) === VERKOPEN).reduce((s, d) => s + geheel(d.bedrag_cent), 0)
    : 0;
  return {
    m_cent: m,
    i_121: bank && b.richting === 'ontvangen' && code === 1 ? bedrag * 21 : 0,
    j_121: bank && b.richting === 'uitgegeven' && code === 2 ? bedrag * 21 : 0,
  };
}

/** De aangiftewaarden uit de sommen van M, I en J (exact en afgerond). */
export function aangifte({ m_cent = 0, i_121 = 0, j_121 = 0 } = {}) {
  const omzet = m_cent * 100;
  const btw = m_cent * 21;
  const saldo = btw - j_121;
  return {
    verkopen_cent: m_cent, // som kolom M
    omzet_121: omzet, btw_121: btw, voorbelasting_121: j_121, saldo_121: saldo, af_te_dragen_121: i_121,
    omzet_cent: naarCent(omzet), btw_cent: naarCent(btw), voorbelasting_cent: naarCent(j_121), saldo_cent: naarCent(saldo),
    af_te_dragen_cent: naarCent(i_121), // kolom I (alleen ter informatie; de aangifte rekent de btw uit M)
  };
}

const optellen = (lijst) => lijst.reduce((s, x) => ({ m_cent: s.m_cent + x.m_cent, i_121: s.i_121 + x.i_121, j_121: s.j_121 + x.j_121 }),
  { m_cent: 0, i_121: 0, j_121: 0 });

/**
 * Btw van een boekjaar: { maanden: [12 × { maand, aantal, ...aangifte }], kwartalen: [4 × { kwartaal, van, tot, aantal, ...aangifte }],
 * jaar: { aantal, ...aangifte } }. Kwartaal en jaar worden uit de exacte sommen gerekend, niet uit afgeronde maanden.
 */
export function btwOverzicht(boekingen = []) {
  const perMaand = Array.from({ length: 12 }, () => ({ som: [], aantal: 0 }));
  for (const b of boekingen) {
    if (!teltMee(b)) continue;
    const m = perMaand[maandVan(b) - 1];
    m.som.push(btwRegel(b));
    m.aantal += 1;
  }
  const sommen = perMaand.map((m) => optellen(m.som));
  const maanden = sommen.map((s, i) => ({ maand: i + 1, aantal: perMaand[i].aantal, ...aangifte(s) }));
  const kwartalen = KWARTAAL_MAANDEN.map(([van, tot], k) => {
    const deel = sommen.slice(van - 1, tot);
    const aantal = perMaand.slice(van - 1, tot).reduce((s, m) => s + m.aantal, 0);
    return { kwartaal: k + 1, van, tot, aantal, ...aangifte(optellen(deel)) };
  });
  const aantal = perMaand.reduce((s, m) => s + m.aantal, 0);
  return { noemer: NOEMER, maanden, kwartalen, jaar: { aantal, ...aangifte(optellen(sommen)) } };
}
