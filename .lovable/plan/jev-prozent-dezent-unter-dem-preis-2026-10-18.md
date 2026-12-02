# Jev-Prozent dezent unter dem Preis

## Was sich ändert
In jeder Ziffernzeile (oben "Passende Ziffern" und unten "Weitere Ziffern") steht rechts wie bisher der grüne Euro-Betrag. Direkt darunter, rechtsbündig und klein in Grau, erscheint ohne Klick der Jev-Wert, z. B.:

```text
02301   Naht ...            ✓        18,22 €
                                     Jev 94 %
```

- Nur der Wert von Jev, gerundet auf ganze Prozent, kleine graue Schrift, gleiche Spalte wie der Preis. So läuft er optisch mit dem Preis zusammen und stört nicht.
- Bedeutung im Tooltip: "Wie sicher Jev ist, dass der Brief diese Leistung belegt. Das ist keine Abrechnungsfreigabe."
- Keine Farbampel, damit der Preis das Wichtigste bleibt. Unter 90 % wird der Wert etwas kräftiger (Hinweisfarbe statt Grau), weil diese Ziffern sowieso "Bitte prüfen" sind.
- Wenn Jev ausgefallen ist (Notreserve) oder es keinen Wert gibt (z. B. Basis-Kontaktziffern, die rein nach Regeln entschieden werden), steht dort nichts. Es werden keine Prozente erfunden.
- Fehlt der Euro-Betrag, steht das Prozent trotzdem an der gleichen Stelle.

## Was gleich bleibt
Vorauswahl, Regeln, gespeicherte Fälle, Pilot-Abgleich und der Regelstand bleiben unverändert. Das ist nur eine Änderung an der Anzeige.

## Technische Details
- `src/components/ResultAlternatives.tsx`: Die Preis-Zelle wird ein rechtsbündiger Stapel `flex flex-col items-end`: Euro und darunter `text-[11px] tabular-nums text-muted-foreground` mit `Jev {Math.round(score*100)} %`, nur wenn `scoreSource === "jev" && score !== null`; unter 0,90 `text-warning`.
- Kleine Hilfsfunktion `jevPercent(item)` in `src/lib/result-display.ts` und ein Test dafür (Jev 0,936 → "94 %", Notreserve/null → kein Wert).
- Kein Bump von RULES_VERSION.
