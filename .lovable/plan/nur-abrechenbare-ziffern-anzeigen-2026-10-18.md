# Nur abrechenbare Ziffern anzeigen

Ja, die gesperrten Ziffern stehen im Moment zugeklappt unter „Nicht abrechenbar“. Das wird geändert: Was nach den Regeln nicht abgerechnet werden darf, erscheint gar nicht mehr. Alles, was sichtbar ist, lässt sich anklicken.

## Was ausgeblendet wird
- Die Rubrik „Nicht abrechenbar“ fällt weg, etwa für Kapitel-Sperren, Notaufnahme-Sperren, Ziffern, die in einer anderen Leistung schon enthalten sind, und harte Sperren.
- Die Rubrik „Zeitlich ausgeschlossen“ fällt ebenfalls weg, zum Beispiel 01205/01210 am Wochenende.
- Die Rubrik „Externe Leistungen“ (SynLab-Labor, Radiologie 360°) fällt weg, weil Sie diese Leistungen nicht abrechnen.

## Was sichtbar bleibt
- Oben „Passende Ziffern“, unverändert.
- Unten „Weitere Ziffern“: nur eigene Leistungen, die man bewusst setzen darf, weil der Brief sie nur schwach belegt oder noch ein Punkt zu prüfen ist. Sie sind anklickbar und werden nie automatisch angehakt. Der offene Punkt steht in der Zeile.
- Die Jev-Schwelle aus den Einstellungen gilt weiter.

## Was gleich bleibt
Regeln, Vorauswahl, gespeicherte Fälle und Pilot-Abgleich ändern sich nicht. Die gesperrten Ziffern bleiben in der gespeicherten Analyse erhalten, damit man sie bei Bedarf prüfen kann, sie werden nur nicht mehr angezeigt. Der Regelstand bleibt gleich, weil das nur die Anzeige betrifft.

## Technische Details
- `src/routes/_authenticated/index.tsx`: Die Blöcke `notBillable`, `timeExcluded` und `external` werden nicht mehr gerendert, und die zugehörigen Memos sowie `groups` werden entfernt. `otherRows` bleibt bei eigener Leistung, `manualSelectable` und nicht zeitlich ausgeschlossen.
- Ein Test in `result-display.test.ts` prüft für eine zeitlich ausgeschlossene, eine profilgesperrte und eine SynLab-Ziffer, dass alle drei in keiner sichtbaren Liste landen. Dafür kommt ein kleiner reiner Helfer `isShownResult` in `result-display.ts`.
- AGENTS.md (src/lib): Ergänzung, dass die Anzeige nur abrechenbare oder manuell setzbare eigene Ziffern zeigt.
