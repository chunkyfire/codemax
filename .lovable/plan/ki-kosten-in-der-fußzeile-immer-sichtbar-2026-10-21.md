# KI-Kosten in der Fußzeile immer sichtbar

## Befund
Die Kostenzeile erscheint nur, wenn für den Fall bereits Kosten erfasst sind. Ein Fall, der vor der neuen Funktion analysiert oder ohne erneute Analyse geöffnet wurde, hat keine Einträge – dann bleibt die Stelle leer, wie im Screenshot.

## Änderungen
1. Fußzeile zeigt immer etwas: ohne Einträge klein und grau „KI-Kosten: noch nicht erfasst – neu vorschlagen" statt nichts.
2. Prüfen, dass nach „Ziffern vorschlagen" die Kosten wirklich mitgespeichert und beim Öffnen des Falls wieder angezeigt werden (angemeldeter Browser-Test mit einem echten Brief, danach Zweitmeinung, dann Fall neu öffnen).
3. Nebenbei: der Jev-Wert unter 90 % (im Screenshot „Jev 82 %") ist kaum lesbar – dunkler einfärben.

## Technisch
- `AiCost` in `src/routes/_authenticated/index.tsx`: bei leerem `costLog` Platzhalter rendern.
- Falls der Test zeigt, dass `costLog` beim Speichern/Laden verloren geht, Speicherpfad in `cases.ts` korrigieren.
- Warnfarbe für Jev < 90 % in `ResultAlternatives.tsx` kontrastreicher.
- Keine Regeländerung, kein RULES_VERSION-Bump, nicht veröffentlichen.
