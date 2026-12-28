// LUX mini — printweergave van een factuur: de knop "Opslaan als PDF" opent het afdrukvenster van de browser
// (brief 2026-12-28-beheer-factuur, criterium 20). Eigen bestand: de CSP staat geen inline script toe.
(function () {
  'use strict';
  var knop = document.getElementById('opslaan-pdf');
  if (knop) knop.addEventListener('click', function () { window.print(); });
})();
