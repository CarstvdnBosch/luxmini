// TESTMODUS BEHEER (alleen in scripts/, nooit in src/ of op Cloudflare): opslag in het geheugen met verzonnen gegevens.
// Zelfde functies en uitkomsten als maakD1Opslag (src/beheer/opslag.js), zodat scripts/serveer.mjs en de unit-tests
// door precies dezelfde beheerlogica gaan. Elke schrijfactie gebeurt in één stap zonder await ertussen, zoals een D1-batch:
// zo kan "definitief maken" ook hier nooit twee keer hetzelfde nummer geven (brief 2026-12-28-beheer-factuur, criterium 3).
//
// Alle gegevens zijn verzonnen (criterium 18): adressen op voorbeeld.test, IBAN alleen NL00TEST0000000000, btw-id NL000000000B00.

const kloon = (v) => JSON.parse(JSON.stringify(v));
const nu = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
const vandaag = () => new Date().toISOString().slice(0, 10);
const plus = (iso, d) => { const [j, m, dag] = iso.split('-').map(Number); return new Date(Date.UTC(j, m - 1, dag + d)).toISOString().slice(0, 10); };

export const TEST_INSTELLINGEN = {
  bedrijfsnaam: 'LUX mini', straat: 'Sperwerstraat 10', postcode: '6035 GH', plaats: 'Ospel', land: 'Nederland',
  email: 'facturen@voorbeeld.test', telefoon: '06 – 43 79 16 18', kvk: '78234654',
  btw_id: 'NL000000000B00', iban: 'NL00TEST0000000000', tenaamstelling: 'Test Tenaamstelling', betaaltermijn_dagen: 30,
};
const LEGE_INSTELLINGEN = { ...TEST_INSTELLINGEN, email: '', btw_id: '', iban: '', tenaamstelling: '' };

const KLANT_LEEG = { email: '', telefoon: '', straat: '', postcode: '', plaats: '', land: 'Nederland', verzend_straat: '', verzend_postcode: '', verzend_plaats: '', verzend_land: '' };
export const TEST_KLANTEN = [
  { naam: 'Testklant Jansen', straat: 'Teststraat 1', postcode: '1234 AB', plaats: 'Voorbeelddorp', email: 'jansen@voorbeeld.test' },
  { naam: 'Testklant Bakker', straat: 'Proefweg 22', postcode: '2345 BC', plaats: 'Teststad', telefoon: '06 – 00 00 00 01',
    verzend_straat: 'Andere Proefweg 5', verzend_postcode: '3456 CD', verzend_plaats: 'Verzenddorp', verzend_land: 'Nederland' },
  { naam: 'Testklant Smit', straat: 'Voorbeeldlaan 3', postcode: '4567 DE', plaats: 'Nergenshuizen', email: 'smit@voorbeeld.test' },
  { naam: 'Testklant de Vries', straat: 'Fictiefplein 8', postcode: '5678 EF', plaats: 'Verzinstad' },
  // Klanten (brief 2026-12-30-beheer-klanten, K1 criterium 11): zonder facturen, met een kleine letter vooraan (sorteren
  // zonder verschil in hoofdletters), zonder adres (alleen telefoon), met een apart verzendadres, en met een e-mailadres
  // van 54 tekens zonder spatie en een lange plaatsnaam (K-O17). Varianten: geen factuur = Jansen en deze vijf;
  // alleen concept = de Vries; definitief = Smit; definitief en apart verzendadres = Bakker.
  { naam: 'aagje Proefpersoon', straat: 'Verzonnenweg 4', postcode: '6789 FG', plaats: 'Proefdorp', email: 'aagje@voorbeeld.test' },
  { naam: 'Proefklant Zonder Adres', telefoon: '06 – 00 00 00 02' },
  { naam: 'Proefklant Verzend', straat: 'Nepstraat 12', postcode: '7890 GH', plaats: 'Testmolen', email: 'verzend@voorbeeld.test',
    verzend_straat: 'Pakketweg 3', verzend_postcode: '8901 HJ', verzend_plaats: 'Bezorgdorp', verzend_land: 'Nederland' },
  { naam: 'Proefklant Lange Gegevens', straat: 'Heelerglangeverzonnenstraatnaam 100', postcode: '9012 JK', plaats: 'Langeplaatsnaamzonderspatiesaandegrens',
    email: 'heel.lang.proefadres.zonder.spaties.erg@voorbeeld.test' },
  { naam: 'Proefklant Oosterhuis', straat: 'Bedachtelaan 7', postcode: '1357 KL', plaats: 'Oefenstad', telefoon: '06 – 00 00 00 03' },
].map((k) => ({ ...KLANT_LEEG, ...k }));

const KLANT_VELDEN = ['naam', 'straat', 'postcode', 'plaats', 'land', 'email', 'telefoon', 'verzend_straat', 'verzend_postcode', 'verzend_plaats', 'verzend_land'];
const kopieKlant = (k) => Object.fromEntries(KLANT_VELDEN.map((v) => [v, k[v] || '']));

/**
 * @param {{ leeg?: boolean, zonderInstellingen?: boolean }} opties
 *   leeg: geen klanten, facturen en boekjaren (voor de unit-tests van de nummering en de lege staat)
 *   zonderInstellingen: btw-id, IBAN en tenaamstelling nog niet ingevuld
 *   afwijkend: het lopende jaar klopt niet (S3, O38): het beginsaldo bank en (S3b) het beginsaldo kas wijken af van de
 *              eindsaldi december van het jaar ervoor, in maart staat een boeking waarvan de verdeling over de rubrieken niet
 *              optelt (dubbel geteld), in juni een grote verkoop (€ 12.345,67) en (S3b) een ontvangst op een kostenrubriek (rubriek
 *              aan de andere kant); het lege jaar erna heeft een afwijkend beginsaldo bank (de kas klopt daar)
 */
export function maakTestOpslag({ leeg = false, zonderInstellingen = false, afwijkend = false } = {}) {
  let instellingen = { ...(zonderInstellingen ? LEGE_INSTELLINGEN : TEST_INSTELLINGEN), gewijzigd_door: '', gewijzigd_op: '' };
  const klanten = new Map();
  const facturen = new Map();
  const tellers = new Map();
  let klantId = 0;
  let factuurId = 0;

  const nieuweKlantNu = (k, wie) => {
    const id = ++klantId;
    klanten.set(id, { ...KLANT_LEEG, ...kloon(k), id, versie: 1, aangemaakt_door: wie, aangemaakt_op: nu() });
    return id;
  };
  const leegFactuur = () => ({
    status: 'concept', soort: 'factuur', nummer: null, nummer_jaar: null, volgnummer: null, credit_bij_id: null, credit_bij_nummer: null,
    klant_id: null, titel: '', uitgiftedatum: '', vervaldatum: '', leverdatum: '', opmerkingen: '', reden_nul: '', betaallink: '',
    al_betaald_cent: 0, betaald_op: '', betaling_door: '', betaling_vastgelegd_op: '', klant_kopie: null, bedrijf_kopie: null,
    boeking_id: null, versie: 1, aangemaakt_door: '', aangemaakt_op: nu(), gewijzigd_door: '', gewijzigd_op: '', definitief_door: '', definitief_op: '', regels: [],
  });
  const nieuweFactuurNu = (f, wie) => {
    const id = ++factuurId;
    facturen.set(id, { ...leegFactuur(), ...kloon(f), id, versie: 1, aangemaakt_door: wie, aangemaakt_op: nu() });
    return id;
  };
  const definitiefNu = (id, versie, { jaar, klant_kopie, bedrijf_kopie }, wie) => {
    const f = facturen.get(id);
    if (!f) return { uitkomst: 'niet-gevonden' };
    if (f.status === 'definitief') return { uitkomst: 'definitief' };
    if (f.versie !== versie) return { uitkomst: 'versie' };
    const volg = (tellers.get(jaar) || 0) + 1;
    const nummer = `${jaar}-${String(volg).padStart(3, '0')}`;
    for (const ander of facturen.values()) if (ander.nummer === nummer) throw new Error('UNIQUE constraint failed: facturen.nummer');
    tellers.set(jaar, volg);
    Object.assign(f, { status: 'definitief', nummer, nummer_jaar: jaar, volgnummer: volg, klant_kopie: kloon(klant_kopie), bedrijf_kopie: kloon(bedrijf_kopie),
      definitief_door: wie, definitief_op: nu(), gewijzigd_door: wie, gewijzigd_op: nu(), versie: f.versie + 1 });
    return { uitkomst: 'ok', nummer };
  };

  if (!leeg) {
    const wie = 'schrijver@voorbeeld.test';
    const ids = TEST_KLANTEN.map((k) => nieuweKlantNu(k, wie));
    const bedrijf = { ...TEST_INSTELLINGEN };
    const d = vandaag();
    // 1: definitief en betaald (één box)
    const een = nieuweFactuurNu({ klant_id: ids[2], titel: 'Kraamcadeau', uitgiftedatum: plus(d, -40), vervaldatum: plus(d, -10),
      regels: [{ omschrijving: 'Kraamcadeaubox € 80 (knuffel, swaddle, broekje, sjaaltje, shirtje, douchehandschoen, bijtring of speenkoord), thema Giraf, kledingmaat 56', aantal: 1, prijs_cent: 8000, tarief: 21 }] }, wie);
    definitiefNu(een, 1, { jaar: Number(plus(d, -40).slice(0, 4)), klant_kopie: kopieKlant(TEST_KLANTEN[2]), bedrijf_kopie: bedrijf }, wie);
    Object.assign(facturen.get(een), { al_betaald_cent: 8000, betaald_op: plus(d, -38), betaling_door: wie, betaling_vastgelegd_op: nu() });
    // 2: definitief, open, met 9 % en korting, deels betaald, apart verzendadres; acht regels (passen op één A4)
    const twee = nieuweFactuurNu({ klant_id: ids[1], titel: 'Kraamcadeau voor baby Test', uitgiftedatum: plus(d, -5), vervaldatum: plus(d, 25), leverdatum: plus(d, 2),
      opmerkingen: 'Testopmerking: de box wordt binnen 7 werkdagen verzonden.', betaallink: 'https://betalen.voorbeeld.test/LUX-test-002', al_betaald_cent: 10000,
      regels: [
        { omschrijving: 'Kraamcadeaubox € 65 (knuffel, swaddle, broekje, sjaaltje, shirtje, douchehandschoen), thema Vos, kledingmaat 56', aantal: 1, prijs_cent: 6500, tarief: 21 },
        { omschrijving: 'Testproduct bijtring', aantal: 1, prijs_cent: 1250, tarief: 21 },
        { omschrijving: 'Testproduct speenkoord', aantal: 2, prijs_cent: 995, tarief: 21 },
        { omschrijving: 'Testproduct prematuurpakje', aantal: 1, prijs_cent: 3900, tarief: 21 },
        { omschrijving: 'Testproduct babynest', aantal: 1, prijs_cent: 10500, tarief: 21 },
        { omschrijving: 'Verzendkosten', aantal: 1, prijs_cent: 695, tarief: 21 },
        { omschrijving: 'Testproduct tegen 9 %', aantal: 1, prijs_cent: 1090, tarief: 9 },
        { omschrijving: 'Korting', aantal: 1, prijs_cent: -500, tarief: 21 },
      ] }, wie);
    definitiefNu(twee, 1, { jaar: Number(plus(d, -5).slice(0, 4)), klant_kopie: kopieKlant(TEST_KLANTEN[1]), bedrijf_kopie: bedrijf }, wie);
    Object.assign(facturen.get(twee), { betaald_op: plus(d, -5), betaling_door: wie, betaling_vastgelegd_op: nu() });
    // 3: concept
    nieuweFactuurNu({ klant_id: ids[3], uitgiftedatum: d, vervaldatum: plus(d, 30),
      regels: [{ omschrijving: 'Kraamcadeaubox € 50 (knuffel, swaddle, broekje, sjaaltje), thema Tulp', aantal: 1, prijs_cent: 5000, tarief: 21 }] }, wie);
  }

  // ---------- Boekjaren en boekingen (brief 2026-11-07-beheer-administratie, S2; alles verzonnen) ----------
  // Het lopende jaar (open, boekingen in meerdere maanden), het jaar ervoor (afgesloten) en het jaar erna (open en leeg).
  // Btw (S4; met de hand: zie tests/beheer-btw.test.js): het lopende jaar heeft een 1e kwartaal "Te betalen" (€ 11,46; verkopen
  // bank € 35,00 en kas € 50,00, voorbelasting op de stof), een 2e kwartaal "Terug te vragen" (€ 4,25; alleen voorbelasting op de
  // inkoop, de privé-storting telt niet) en daarna geen boekingen; het jaar ervoor 1e–3e kwartaal € 0,00 en 4e "Te betalen" (€ 9,20).
  // Welk kwartaal loopt of nog niet begonnen is, volgt uit de datum: e2e en schermafdrukken zetten de browserklok op 15 mei,
  // dan loopt het 2e kwartaal en zijn het 3e en 4e nog niet begonnen.
  // S7: een nieuw boekjaar komt na het nieuwste (het jaar erna), afsluiten en heropenen werken op elk jaar.
  // S3b (bank en kas apart; met de hand gerekend): het jaar ervoor heeft geen kasboekingen en een beginsaldo kas van € 20,00
  // ("Geen kasboekingen in …"); het lopende jaar begint met bank € 253,00 en kas € 20,00 en heeft een kasontvangst (maart € 50,00)
  // en een kasuitgave (ook maart, € 12,50; het 2e kwartaal heeft dus geen kasboekingen). Bank: januari 253,00 + 35,00 − 18,95
  // − 4,50 = 264,55; maart − 6,95 = 257,60; juni + 100,00 − 24,50 = 333,10. Kas: 20,00; maart + 50,00 − 12,50 = 57,50. Het lege
  // jaar erna begint met bank € 333,10 en kas € 57,50, dus alles klopt.
  // afwijkend: begin bank € 250,00 (moet 253,00) en kas € 15,00 (moet 20,00); bank januari 250,00 + 35,00 − 18,95 − 4,50 = 261,55;
  // maart − 6,95 + 40,00 = 294,60; juni + 100,00 − 24,50 + 12.345,67 + 15,00 (de ontvangst op 4200) = 12.730,77; kas 15,00 + 50,00
  // − 12,50 = 52,50. Het jaar erna begint met bank € 400,00 (wijkt af) en kas € 52,50 (klopt).
  // leeg: geen boekjaren (de lege staat "Er is nog geen boekjaar", live tot S7).
  const boekjaren = new Map();
  const boekingen = new Map();
  let boekingId = 0;
  const nieuweBoekingNu = (b, wie) => {
    const id = ++boekingId;
    const verdeling = kloon(b.verdeling || []);
    boekingen.set(id, {
      id, jaar: b.jaar, datum: b.datum, omschrijving: b.omschrijving, dagafschrift_nr: b.dagafschrift_nr || '', rekening: b.rekening, richting: b.richting,
      bedrag_cent: b.bedrag_cent, btw_code: b.btw_code, verdeling, rubriek: verdeling.length ? verdeling[0].rubriekcode : null,
      versie: 1, aangemaakt_door: wie, aangemaakt_op: nu(), gewijzigd_door: '', gewijzigd_op: '',
    });
    return id;
  };
  if (!leeg) {
    const wie = 'schrijver@voorbeeld.test';
    const j = new Date().getFullYear();
    // de beginsaldi lopen door: beginsaldo = eindsaldo december van het jaar ervoor (S7)
    // afwijkend (S3): begin lopend jaar € 250,00 in plaats van € 253,00, plus € 40,00 ontvangen in maart en een grote verkoop van
    // € 12.345,67 in juni → eind € 12.765,77; het jaar erna (leeg) begint met € 400,00, dus ook daar wijkt het beginsaldo af
    boekjaren.set(j + 1, { jaar: j + 1, afgesloten: false, iban: 'NL00TEST0000000000', beginsaldo_cent: afwijkend ? 40000 : 33310, beginsaldo_kas_cent: afwijkend ? 5250 : 5750 });
    boekjaren.set(j, { jaar: j, afgesloten: false, iban: 'NL00TEST0000000000', beginsaldo_cent: afwijkend ? 25000 : 25300, beginsaldo_kas_cent: afwijkend ? 1500 : 2000 });
    boekjaren.set(j - 1, { jaar: j - 1, afgesloten: true, iban: 'NL00TEST0000000000', beginsaldo_cent: 20000, beginsaldo_kas_cent: 2000 });
    const boek = (jaar, datum, richting, rekening, bedrag_cent, rubriekcode, btw_code, omschrijving, dagafschrift_nr = '') =>
      nieuweBoekingNu({ jaar, datum: `${jaar}-${datum}`, richting, rekening, bedrag_cent, btw_code, omschrijving, dagafschrift_nr, verdeling: [{ rubriekcode, bedrag_cent }] }, wie);
    boek(j - 1, '11-04', 'ontvangen', 'bank', 6500, 1300, 1, 'Testverkoop kraamcadeaubox € 65', '41');
    boek(j - 1, '12-18', 'uitgegeven', 'bank', 1200, 4600, 2, 'Testkosten telefoon', '45');
    boek(j, '01-05', 'ontvangen', 'bank', 3500, 1300, 1, 'Testverkoop kraamcadeaubox € 35', '1');
    boek(j, '01-12', 'uitgegeven', 'bank', 1895, 4200, 2, 'Teststof en garen');
    boek(j, '01-31', 'uitgegeven', 'bank', 450, 4300, 0, 'Testkosten bank', '3');
    boek(j, '03-03', 'ontvangen', 'kas', 5000, 1300, 1, 'Testverkoop op de markt');
    boek(j, '03-15', 'uitgegeven', 'bank', 695, 4100, 0, 'Testporto pakket');
    boek(j, '03-28', 'uitgegeven', 'kas', 1250, 4100, 0, 'Testporto contant betaald');
    boek(j, '06-20', 'ontvangen', 'bank', 10000, 510, 0, 'Teststorting privé', '12');
    boek(j, '06-21', 'uitgegeven', 'bank', 2450, 1400, 2, 'Testinkoop siliconen kralen', '12');
    if (afwijkend) {
      // € 40,00 ontvangen, verdeeld over 1300 (€ 40,00) én 1500 (€ 8,40): telt op tot € 48,40, dus klopt niet (verzonnen)
      nieuweBoekingNu({ jaar: j, datum: `${j}-03-20`, richting: 'ontvangen', rekening: 'bank', bedrag_cent: 4000, btw_code: 1,
        omschrijving: 'Testverkoop dubbel geteld', dagafschrift_nr: '7', verdeling: [{ rubriekcode: 1300, bedrag_cent: 4000 }, { rubriekcode: 1500, bedrag_cent: 840 }] }, wie);
      // een groot verzonnen bedrag, zodat de kolommen van de saldi-tabel ook met vijf cijfers voor de komma passen (ronde 2)
      boek(j, '06-25', 'ontvangen', 'bank', 1234567, 1300, 1, 'Testverkoop grote order');
      // S3b: een ontvangst op Bedrijfsbenodigdheden (4200 hoort alleen bij uitgegeven): rubriek aan de andere kant (verzonnen)
      boek(j, '06-26', 'ontvangen', 'bank', 1500, 4200, 0, 'Testretour stof');
    }
  }
  const RUBRIEKEN = [
    [510, 'Privé (storting/opname)'], [1300, 'Verkopen'], [1400, 'Inkopen'], [1500, 'Omzetbelasting (ontvangen/betaald)'], [4000, 'Verzekering'],
    [4100, 'Porto'], [4200, 'Bedrijfsbenodigdheden'], [4300, 'Rente/bank'], [4400, 'Km-vergoeding'], [4500, 'Kantoorkosten'], [4600, 'Communicatie'],
    [4700, 'Representatie'], [4800, 'Overige'],
  ].map(([code, naam]) => ({ code, naam })); // zoals migrations/0001_beheer.sql
  const isOpen = (jaar) => { const bj = boekjaren.get(Number(jaar)); return !!bj && !bj.afgesloten; };
  const waarom = (id) => { const b = boekingen.get(Number(id)); if (!b) return 'niet-gevonden'; return isOpen(b.jaar) ? 'versie' : 'afgesloten'; };

  const lijstRij = (f) => {
    const k = f.klant_kopie || klanten.get(f.klant_id) || {};
    const credit = [...facturen.values()].find((c) => c.credit_bij_id === f.id);
    return {
      id: f.id, status: f.status, soort: f.soort, nummer: f.nummer, uitgiftedatum: f.uitgiftedatum, vervaldatum: f.vervaldatum, al_betaald_cent: f.al_betaald_cent,
      credit_bij_id: f.credit_bij_id, credit_bij_nummer: f.credit_bij_nummer, klant_naam: k.naam || '', klant_plaats: k.plaats || '',
      totaal: f.regels.reduce((s, r) => s + r.aantal * r.prijs_cent, 0), credit_id: credit ? credit.id : null,
    };
  };

  return {
    async boekjaren() { return [...boekjaren.values()].sort((a, b) => b.jaar - a.jaar).map((b) => ({ jaar: b.jaar, afgesloten: b.afgesloten })); },
    async boekjaar(jaar) { const b = boekjaren.get(Number(jaar)); return b ? { jaar: b.jaar, afgesloten: b.afgesloten } : null; },
    // ---------- Boekjaren (S7), zoals maakD1Opslag ----------
    async boekjaarGegevens(jaar) {
      const b = boekjaren.get(Number(jaar));
      return b ? { jaar: b.jaar, afgesloten: b.afgesloten, iban: b.iban || '', beginsaldo_cent: b.beginsaldo_cent, beginsaldo_kas_cent: b.beginsaldo_kas_cent || 0 } : null;
    },
    // in één stap, zoals de D1-batch: vorig jaar afsluiten en het nieuwe aanmaken, of niets
    async nieuwBoekjaar(b, wie) {
      const jaren = [...boekjaren.keys()];
      const mag = b.vorig == null ? jaren.length === 0 : boekjaren.has(b.vorig) && !jaren.some((x) => x > b.vorig);
      if (!mag) return boekjaren.has(Number(b.jaar)) ? 'bestaat' : 'gewijzigd';
      if (b.vorig != null && !boekjaren.get(b.vorig).afgesloten) Object.assign(boekjaren.get(b.vorig), { afgesloten: true, gewijzigd_door: wie, gewijzigd_op: nu() });
      boekjaren.set(b.jaar, { jaar: b.jaar, afgesloten: false, iban: b.iban, beginsaldo_cent: b.beginsaldo_cent, beginsaldo_kas_cent: b.beginsaldo_kas_cent ?? 0, aangemaakt_door: wie, aangemaakt_op: nu() });
      return 'ok';
    },
    async zetAfgesloten(jaar, afgesloten, wie) {
      const b = boekjaren.get(Number(jaar));
      if (!b) return 'niet-gevonden';
      Object.assign(b, { afgesloten: !!afgesloten, gewijzigd_door: wie, gewijzigd_op: nu() });
      return 'ok';
    },
    // ---------- Import (S5), zoals de D1-batch: in één stap, alles of niets, alleen als de toestand nog klopt ----------
    async importeerBoekjaar(b, wie) {
      const jaar = Number(b.jaar);
      const bj = boekjaren.get(jaar);
      const aantal = [...boekingen.values()].filter((x) => x.jaar === jaar).length;
      const zelfde = b.verwacht.bestaat ? !!bj && !bj.afgesloten && aantal === b.verwacht.aantal : !bj;
      if (!zelfde) return 'gewijzigd';
      for (const x of b.boekingen) for (const v of x.verdeling || []) if (!RUBRIEKEN.some((r) => r.code === v.rubriekcode)) throw new Error('FOREIGN KEY constraint failed');
      // zoals de D1-batch: het beginsaldo kas blijft bij vervangen staan, een nieuw jaar krijgt 0 (S3b)
      if (bj) Object.assign(bj, { iban: b.iban, beginsaldo_cent: b.beginsaldo_cent, gewijzigd_door: wie, gewijzigd_op: nu() });
      else boekjaren.set(jaar, { jaar, afgesloten: false, iban: b.iban, beginsaldo_cent: b.beginsaldo_cent, beginsaldo_kas_cent: 0, aangemaakt_door: wie, aangemaakt_op: nu() });
      for (const [id, x] of [...boekingen]) if (x.jaar === jaar) boekingen.delete(id);
      for (const x of b.boekingen) nieuweBoekingNu({ ...x, jaar }, wie);
      return 'ok';
    },
    async rubrieken() { return kloon(RUBRIEKEN); },
    async boekingen(jaar) {
      return [...boekingen.values()].filter((b) => b.jaar === Number(jaar))
        .sort((a, b) => b.datum.localeCompare(a.datum) || b.id - a.id).map((b) => kloon(b));
    },
    async boeking(id) { const b = boekingen.get(Number(id)); return b ? kloon(b) : null; },
    // zoals de D1-batch: alles of niets, in één stap (rubriek moet bestaan, zoals de foreign key)
    async nieuweBoeking(b, wie) {
      if (!isOpen(b.jaar)) return { uitkomst: 'afgesloten' };
      for (const v of b.verdeling || []) if (!RUBRIEKEN.some((r) => r.code === v.rubriekcode)) throw new Error('FOREIGN KEY constraint failed');
      return { uitkomst: 'ok', id: nieuweBoekingNu(b, wie) };
    },
    async wijzigBoeking(id, b, versie, wie) {
      const oud = boekingen.get(Number(id));
      if (!oud || oud.versie !== versie || !isOpen(oud.jaar)) return waarom(id);
      for (const v of b.verdeling || []) if (!RUBRIEKEN.some((r) => r.code === v.rubriekcode)) throw new Error('FOREIGN KEY constraint failed');
      const verdeling = kloon(b.verdeling || []);
      Object.assign(oud, {
        datum: b.datum, omschrijving: b.omschrijving, dagafschrift_nr: b.dagafschrift_nr || '', rekening: b.rekening, richting: b.richting,
        bedrag_cent: b.bedrag_cent, btw_code: b.btw_code, verdeling, rubriek: verdeling.length ? verdeling[0].rubriekcode : null,
        versie: oud.versie + 1, gewijzigd_door: wie, gewijzigd_op: nu(),
      });
      return 'ok';
    },
    async verwijderBoeking(id, versie = null) {
      const oud = boekingen.get(Number(id));
      if (!oud || (versie != null && oud.versie !== versie) || !isOpen(oud.jaar)) return waarom(id);
      boekingen.delete(oud.id);
      return 'ok';
    },

    async instellingen() { return kloon(instellingen); },
    async bewaarInstellingen(i, wie) { instellingen = { ...instellingen, ...kloon(i), gewijzigd_door: wie, gewijzigd_op: nu() }; },
    async heeftDefinitief() { return [...facturen.values()].some((f) => f.status === 'definitief'); },

    async klanten() {
      return [...klanten.values()].sort((a, b) => a.naam.localeCompare(b.naam, 'nl') || a.id - b.id).map((k) => kloon(k));
    },
    async klant(id) { const k = klanten.get(Number(id)); return k ? kloon(k) : null; },
    async nieuweKlant(k, wie) { return nieuweKlantNu(k, wie); },
    // zoals de D1-batch (K2 criterium 7): in één stap, een e-mailadres dat er al is (hoofdletters tellen niet) wordt overgeslagen
    async importeerKlanten(lijst, wie) {
      const adressen = new Set([...klanten.values()].map((k) => (k.email || '').toLowerCase()).filter(Boolean));
      let aangemaakt = 0;
      for (const k of lijst) {
        const e = (k.email || '').toLowerCase();
        if (e && adressen.has(e)) continue;
        if (e) adressen.add(e);
        nieuweKlantNu(k, wie);
        aangemaakt++;
      }
      return { aangemaakt, overgeslagen: lijst.length - aangemaakt };
    },
    // zoals maakD1Opslag: alleen met de juiste versie (K1 criterium 4), in één stap
    async wijzigKlant(id, k, versie, wie) {
      const oud = klanten.get(Number(id));
      if (!oud) return 'niet-gevonden';
      if (oud.versie !== versie) return 'versie';
      klanten.set(oud.id, { ...oud, ...kloon(k), id: oud.id, versie: oud.versie + 1, gewijzigd_door: wie, gewijzigd_op: nu() });
      return 'ok';
    },
    // alleen zonder enige factuur (K1 criterium 6): 'ok' | 'niet-gevonden' | 'concept' | 'definitief'
    async verwijderKlant(id) {
      if (!klanten.has(Number(id))) return 'niet-gevonden';
      const van = [...facturen.values()].filter((f) => f.klant_id === Number(id));
      if (van.some((f) => f.status === 'definitief')) return 'definitief';
      if (van.length) return 'concept';
      klanten.delete(Number(id));
      return 'ok';
    },
    async facturenVanKlant(id) {
      return (await this.facturen()).filter((r) => facturen.get(r.id).klant_id === Number(id));
    },

    async facturen() {
      return [...facturen.values()]
        .sort((a, b) => (b.uitgiftedatum || b.aangemaakt_op.slice(0, 10)).localeCompare(a.uitgiftedatum || a.aangemaakt_op.slice(0, 10)) || b.id - a.id)
        .map(lijstRij);
    },
    async factuur(id) {
      const f = facturen.get(Number(id));
      if (!f) return null;
      const credit = [...facturen.values()].find((c) => c.credit_bij_id === f.id);
      return { ...kloon(f), credit_id: credit ? credit.id : null };
    },
    async nieuweFactuur(f, wie) { return nieuweFactuurNu(f, wie); },
    async wijzigFactuur(id, nieuw, versie, wie) {
      const f = facturen.get(Number(id));
      if (!f) return 'niet-gevonden';
      if (f.status === 'definitief') return 'definitief';
      if (f.versie !== versie) return 'versie';
      const { soort, credit_bij_id, credit_bij_nummer, ...inhoud } = kloon(nieuw);
      Object.assign(f, inhoud, { versie: f.versie + 1, gewijzigd_door: wie, gewijzigd_op: nu() });
      return 'ok';
    },
    async verwijderFactuur(id) {
      const f = facturen.get(Number(id));
      if (!f) return 'niet-gevonden';
      if (f.status === 'definitief') return 'definitief';
      facturen.delete(f.id);
      return 'ok';
    },
    async maakDefinitief(id, versie, kopie, wie) { return definitiefNu(Number(id), versie, kopie, wie); },
    async legBetalingVast(id, { al_betaald_cent, betaald_op }, versie, wie) {
      const f = facturen.get(Number(id));
      if (!f) return 'niet-gevonden';
      if (f.status !== 'definitief' || f.soort !== 'factuur') return 'concept';
      if (f.versie !== versie) return 'versie';
      Object.assign(f, { al_betaald_cent, betaald_op: betaald_op || '', betaling_door: wie, betaling_vastgelegd_op: nu(), versie: f.versie + 1 });
      return 'ok';
    },
  };
}
