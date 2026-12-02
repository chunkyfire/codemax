# Weitere Ziffern, eigene Schnelltests, Jev-Schwelle einstellbar

## 1. Warum unten nichts auswählbar ist
Unter „Weitere Ziffern“ landen heute genau die Ziffern, die die Regeln als nicht abrechenbar eingestuft haben (z. B. 03000 „Hausärztliches Kapitel nicht in der Notaufnahme“, 01224 „keine Leistungsalternative belegt“). Alles Wählbare steht schon oben. Das Kästchen wirkt deshalb kaputt, ist aber gesperrt.

Änderung:
- Ziffern, die fachlich nicht in Frage kommen (Kapitel-Sperre, Hausliste in der Notaufnahme, Ausschluss), wandern aus „Weitere Ziffern“ in eine zugeklappte Rubrik „Nicht abrechenbar“ mit dem Grund. Das ist wie bei „Zeitlich ausgeschlossen“.
- In „Weitere Ziffern“ bleiben nur Ziffern, die man bewusst trotzdem setzen kann: Der Brief belegt sie nur schwach oder es fehlt eine Voraussetzung. Diese lassen sich per Klick auswählen. Auch hier wird nichts automatisch vorausgewählt, und der offene Punkt bleibt in der Zeile sichtbar.

## 2. Kein eigenes Labor, keine eigene Radiologie
- Laborziffern wie CRP (32128, 32460) und alle Radiologie-Ziffern erscheinen nie mehr in „Passende“ oder „Weitere Ziffern“, sondern nur noch in der vorhandenen Rubrik „Extern (SynLab / Radiologie 360°)“, nicht kopierbar.
- Als eigene Leistung bleiben: BGA, Urinstix (32030/32033 nach den bisherigen Regeln) und neu die Antigen-Schnelltests auf Influenza (32786), SARS-CoV-2 (32779) und RSV (32788). Die werden nur gezählt, wenn im Brief wirklich ein Schnelltest bzw. Antigentest steht. PCR bzw. Nukleinsäurenachweis (z. B. 32816, 32851) bleibt extern.
- Bevor diese drei Ziffern als eigene Leistung gelten, prüfe ich ihre genaue Bedeutung im KBV-EBM 2026/Q4 (Antigennachweis, gegebenenfalls Ausschlüsse). Passt eine Ziffer nicht, nehme ich sie nicht auf und sage Bescheid.
- Diese Regeländerung zählt als neuer Regelstand: 2026-10-18.2.

## 3. Einstellungen im Kopf: Jev-Schwelle
- Neuer kleiner Knopf „Einstellungen“ (Zahnrad) neben „Zugänge“. Dort steht „Ziffern anzeigen ab Jev“ mit der Auswahl 50 % / 80 % / 90 %. Voreingestellt ist 50 %, wie bisher.
- Die Wahl merkt sich der Browser, genau wie Einrichtung und Gebührenordnung.
- Die Schwelle wirkt nur auf die Anzeige. Die Vorauswahl bleibt bei der festen Regel (≥ 90 %), und gespeicherte Ergebnisse sowie der Pilot-Abgleich ändern sich nicht. Bereits angehakte Ziffern unter der Schwelle bleiben sichtbar, damit nichts unbemerkt verschwindet.
- Ziffern ohne Jev-Wert (regelbasierte Kontaktziffern) werden immer angezeigt.

## Technische Details
- `workbench.ts`: `BGA_POCT` um EBM:32779/32786/32788 erweitern, wenn die KBV-Prüfung passt. Zusätzlich einen Belegzwang: Schnelltest-/Antigen-Anker im Brief (neu in `local-context.ts`), sonst keine Auswahl. RULES_VERSION auf 2026-10-18.2 erhöhen.
- `index.tsx`: `otherRows` nur `provider === "own"`. Nicht-eigene Ziffern gehen in die Extern-Rubrik (bisher nur `state === "extern"`). Neue Liste `notBillable` für Profil- bzw. Kapitelsperren (`blocked` oder Hausliste-/Kapitel-Hinweise), zugeklappt. Für den Rest von `otherRows` gilt beim Auswählen eine manuelle Freigabe: Ein neues Flag `manualSelectable` in result-display, berechnet aus provider own, nicht blockiert, nicht `included`. Kopieren und Speichern nehmen die bestehenden checked_ids.
- `result-display.ts`: `isVisibleResult(item, threshold = 0.5)`, ausgewählte Ziffern immer sichtbar.
- Neue Komponente `SettingsMenu.tsx` (Popover mit RadioGroup), die den Wert in localStorage `jevThreshold` speichert und im Kopf gerendert wird.
- Tests: Schwelle 0,8 blendet Jev 0,75 aus, nicht aber ein ausgewähltes Element oder ein Element ohne Wert. CRP 32128 erscheint nie in den eigenen Listen. Ein Influenza-Schnelltest im Brief macht 32786 wählbar, „Influenza-PCR“ dagegen nicht. 03000 in der Notaufnahme steht unter „Nicht abrechenbar“.
- AGENTS.md: Die Regel zur Anbieterzuordnung bekommt die Schnelltests als eigene Leistung.
