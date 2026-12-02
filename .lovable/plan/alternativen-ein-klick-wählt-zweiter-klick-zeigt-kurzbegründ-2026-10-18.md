# Alternativen: ein Klick wählt, zweiter Klick zeigt Kurzbegründung

## Ziel
Keine doppelte Darstellung mehr. Die Gruppe ähnlicher Ziffern ist sofort eine Auswahl: Die beste Option ist vorausgewählt, die anderen zeigen auf einen Blick, ob sie passen. Tiefere Infos gibt es pro Ziffer mit einem kleinen Aufklapp-Pfeil, kurz und knapp. Nicht veröffentlichen.

## Darstellung
```text
Notfallkontakt                                   Ausgewählt: 01212
(●) 01212  Nacht/WE/Feiertag · Behandlung   ✓        28,42 €  ⌄
( ) 01207  Nacht/WE/Feiertag · nur Abklärung ✕ keine Abklärung allein  14,10 €  ⌄
```
- Gruppe ist immer offen, nicht mehr zugeklappt; die zweite, größere Zeilenliste entfällt.
- Klick auf eine Zeile wählt diese Ziffer (Optionsfeld). Andere Ziffern derselben Gruppe werden abgewählt – wie bisher bei sich ausschließenden Ziffern.
- Nicht wählbare Ziffern (gesperrt, nicht erfüllt) bleiben sichtbar, aber ohne Auswahlmöglichkeit, mit dem einen Grund in der Zeile.
- Vorausgewählt bleibt, was die Regeln heute schon vorauswählen. Gibt es in der Gruppe keine Vorauswahl, wird die Zeile mit „empfohlen“ markiert, die am meisten erfüllt (erfüllt vor offen, dann höherer Betrag) – aber nur angehakt, wenn die bestehenden Regeln das erlauben.

## Deep Dive (Pfeil pro Zeile)
Höchstens etwa 4 Zeilen, keine Fließtexte:
- Bedingungen als Liste mit ✓ / ? / ✕ (je eine Zeile, gekürzter Katalogtext).
- Briefbeleg: ein kurzes Zitat (eine Zeile, abgeschnitten).
- Unterschied zur gewählten Alternative in einem Satz, falls vorhanden.
- Link „Katalogtext“ für die Originalquelle; Prozente und Rohdetails nur dort bzw. im bestehenden Debug-Modus.

## Einzelne Ziffern ohne Gruppe
Gleiches Prinzip: Haken-Zeile + Pfeil für denselben kurzen Deep Dive, statt des bisherigen langen Detailblocks.

## Technische Details
- `ResultAlternatives.tsx`: `<details>`-Hülle und `renderRow`-Wiederholung entfernen; Zeilen als Radio-Gruppe (`role="radiogroup"`), Auswahl über den bestehenden `toggle` aus der Arbeitsseite, sodass Exklusivität, Kopierliste und Pilot-Mengen unverändert bleiben.
- Gemeinsame kompakte Komponente für den Deep Dive (Kriterien, ein Zitat, Quelle), genutzt von Gruppen und Einzelzeilen; bisheriger Detailblock in `index.tsx` dadurch ersetzt.
- „Empfohlen“-Ermittlung als reine Funktion in `result-display.ts` (aus `fitStatus` + `compareResultPrices`); keine Regeländerung, kein neuer Regelstand.

## Prüfung
- Tests: Empfehlung wählt erfüllte vor offener, bei Gleichstand höheren Betrag; nicht wählbare Ziffer wird nie empfohlen-angehakt; Auswahl in Gruppe schließt die andere aus.
- Bestehende Tests ausführen; angemeldet mit synthetischem Brief (Sonntagabend, Werktag) bei ca. 950 px Breite ansehen.
