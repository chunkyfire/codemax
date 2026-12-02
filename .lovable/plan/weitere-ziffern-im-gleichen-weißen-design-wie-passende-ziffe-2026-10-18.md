# „Weitere Ziffern“ im gleichen weißen Design wie „Passende Ziffern“

## Ziel
Die untere Liste sieht aus und funktioniert wie der obere weiße Bereich. Nicht veröffentlichen.

## Darstellung
- Eigene weiße Karte „Weitere Ziffern“ direkt unter „Passende Ziffern“, gleicher Rahmen, gleiche Abstände.
- Ziffern, die sich ausschließen, stehen gebündelt unter einer Überschrift (z. B. „Infusion“, „Notfallkontakt“). Man kann immer nur eine davon wählen, wie oben.
- Einzelne Ziffern ohne Alternative stehen als eigene kompakte Zeile mit Häkchen, wenn sie wählbar sind.
- Jede Zeile zeigt ohne Klick: Ziffer, kurzes Merkmal, ✓ / ? / ✕ mit dem einen Grund und den Betrag.
- Ein Pfeil pro Zeile zeigt dieselbe kurze Detailansicht wie oben (Bedingungen, Hinweise, Briefzitat, „Alles anzeigen“).
- Nicht wählbare Ziffern (nicht belegt, enthalten, gesperrt) bleiben sichtbar und lesbar, aber ohne Auswahl, mit Grund in der Zeile.
- „Zeitlich ausgeschlossen“ und externe Leistungen bleiben unverändert darunter.

## Technische Details
- In der Arbeitsseite für die weiteren Ziffern dieselbe Gruppierung und dieselbe Alternativen-Komponente verwenden wie für die passenden, einschließlich der vorhandenen Auswahlfunktion. Den alten aufklappbaren `Row`-Block für diese Liste entfernen.
- Gemeinsame Kompaktzeile für Einzelziffern (oben und unten) aus der Alternativen-Zeile ableiten, damit beide Bereiche identisch aussehen.
- Eine „empfohlen“-Markierung gibt es nur oben, unten nicht. Prüfregeln, Vorauswahl, Kopierliste und gespeicherte Ergebnisse bleiben unverändert, der Regelstand ändert sich nicht.

## Prüfung
- Bestehende Tests ausführen. Angemeldet mit einem synthetischen Brief bei ca. 720 px und 950 px Breite ansehen: Gruppen getrennt, sich ausschließende Ziffern nur einzeln wählbar, Details per Pfeil.
