// Beheer: btw per maand en kwartaal (brief 2026-11-07-beheer-administratie, S4, #47). Eén gedeelde rekenmodule: het overzicht
// (overzicht-api.js) gebruikt hem, de export (S6) ook. De rekenwijze zelf staat sinds S6 in public/beheer/btw-basis.js, zodat
// het beheerscherm het Excel-bestand met dezelfde code opbouwt (zoals saldi-basis.js sinds S5); hier worden de functies
// alleen doorgezet. Zie btw-basis.js voor de regels (kolom I, J en M zoals de Excel, exact in 1/121 cent, R12).
export { NOEMER, VERKOPEN, KWARTAAL_MAANDEN, naarCent, btwRegel, aangifte, btwOverzicht } from '../../public/beheer/btw-basis.js';
