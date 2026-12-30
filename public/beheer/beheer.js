// LUX mini — beheer (luxmini.nl/beheer). Eigen script; main.js wordt hier niet geladen (O1).
// S1: tabs en de ingelogde (GET /api/beheer/ik). Facturen (brief 2026-12-28-beheer-factuur, O1): Facturen is de eerste
// en standaardtab; de schermen van Facturen staan in facturen.js en hebben adressen achter # (#facturen, #factuur/nieuw,
// #factuur/<id>, #facturen/instellingen), waarbij de tab Facturen actief blijft. Klanten (brief 2026-12-30-beheer-klanten,
// besluit Carst 30 dec.: eigen tab na Facturen): #klanten, #klant/nieuw, #klant/<id> en #klanten/import (klanten.js en
// klanten-import.js, gerouteerd door facturen.js) met de tab Klanten actief. Boekingen (S2) staat in boekingen.js:
// #boekingen/<jaar>[/<mm>], #boeking/nieuw en #boeking/<id>, met de tab Boekingen actief. Overzicht (S7) staat in overzicht.js:
// #overzicht, #overzicht/<jaar> en #boekjaar/nieuw, met de tab Overzicht actief; de import (S5, import.js) staat op #import.
// Export (S6; tab "Export" sinds 30 dec.) staat in export.js: #exporteren en #exporteren/<jaar>, met de tab Export actief.
(function () {
  'use strict';

  // ---------- Tabs (WAI-ARIA: pijltjes, Home en End; aria-selected; O4, O22) ----------
  var tabs = Array.prototype.slice.call(document.querySelectorAll('[role="tab"]'));

  function kies(tab, focus, adresBijwerken) {
    tabs.forEach(function (t) {
      var actief = t === tab;
      t.setAttribute('aria-selected', actief ? 'true' : 'false');
      t.tabIndex = actief ? 0 : -1;
      var paneel = document.getElementById(t.getAttribute('aria-controls'));
      if (paneel) paneel.hidden = !actief;
    });
    if (focus) tab.focus();
    if (!adresBijwerken) return;
    var doel = '#' + tab.id.replace(/^tab-/, '');
    if (doel === '#klanten') {
      // terug naar de klantenlijst, behalve als je al op een klantscherm bent; facturen.js luistert naar hashchange
      if (!/^#(klanten|klant)(\/|$)/.test(location.hash)) location.hash = doel;
    } else if (doel === '#facturen') {
      // terug naar de lijst; facturen.js luistert naar hashchange
      if (location.hash !== doel) location.hash = doel;
    } else if (doel === '#boekingen') {
      // terug naar de lijst van het gekozen boekjaar; boekingen.js luistert naar hashchange (S2)
      if (!/^#boekingen(\/[0-9]{4}(\/[0-9]{2})?)?$/.test(location.hash)) location.hash = doel;
    } else if (doel === '#overzicht') {
      // terug naar het overzicht van het gekozen boekjaar; overzicht.js luistert naar hashchange (S7)
      if (!/^#overzicht(\/[0-9]{4})?$/.test(location.hash)) location.hash = doel;
    } else if (doel === '#exporteren') {
      // terug naar de export van het gekozen boekjaar; export.js luistert naar hashchange (S6)
      if (!/^#exporteren(\/[0-9]{4})?$/.test(location.hash)) location.hash = doel;
    } else if (window.history && history.replaceState) {
      history.replaceState(null, '', doel);
    }
  }

  tabs.forEach(function (tab, i) {
    tab.addEventListener('click', function () { kies(tab, false, true); });
    tab.addEventListener('keydown', function (e) {
      var doel = null;
      if (e.key === 'ArrowRight') doel = tabs[(i + 1) % tabs.length];
      else if (e.key === 'ArrowLeft') doel = tabs[(i - 1 + tabs.length) % tabs.length];
      else if (e.key === 'Home') doel = tabs[0];
      else if (e.key === 'End') doel = tabs[tabs.length - 1];
      if (doel) { e.preventDefault(); kies(doel, true, true); }
    });
  });

  // een adres met #overzicht of #exporteren opent die tab (ook als alleen het #-deel verandert);
  // #facturen, #factuur/… en #facturen/… horen bij de tab Facturen; #boekingen/… en #boeking/… bij de tab Boekingen;
  // #klanten, #klant/… en #klanten/import bij de tab Klanten; #overzicht/… en #boekjaar/… bij de tab Overzicht; #exporteren/… bij de tab Export
  function tabUitAdres() {
    var naam = (location.hash || '').slice(1);
    if (/^(klanten|klant)(\/|$)/.test(naam)) naam = 'klanten'; // eigen tab (besluit Carst 30 dec.)
    else if (/^(facturen|factuur)(\/|$)/.test(naam)) naam = 'facturen';
    else if (/^(boekingen|boeking)(\/|$)/.test(naam)) naam = 'boekingen';
    else if (/^(overzicht|boekjaar)(\/|$)/.test(naam) || /^import(-maand-[0-9]{2})?$/.test(naam)) naam = 'overzicht';
    else if (/^exporteren(\/|$)/.test(naam)) naam = 'exporteren';
    var tab = document.getElementById('tab-' + naam);
    if (tab && tabs.indexOf(tab) >= 0) kies(tab, false, false);
  }
  tabUitAdres();
  window.addEventListener('hashchange', tabUitAdres);

  // ---------- Wie is ingelogd ----------
  var melding = document.getElementById('melding');
  function toonMelding(tekst) { melding.textContent = tekst; melding.hidden = false; }

  fetch('/api/beheer/ik', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
    .then(function (res) {
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    })
    .then(function (ik) {
      document.getElementById('wie-adres').textContent = ik.email || '';
      document.getElementById('wie').hidden = !ik.email;
      document.documentElement.setAttribute('data-rol', ik.rol);
      document.getElementById('meekijken').hidden = ik.rol !== 'lezen';
    })
    .catch(function () {
      toonMelding('Je gegevens konden niet worden geladen. Ververs de pagina of log opnieuw in.');
    });
})();
