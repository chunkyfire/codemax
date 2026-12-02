# Alle passenden Ziffern prominent anzeigen

## Ergebnisanzeige
- Eine gemeinsame, standardmäßig offene Liste **„Passende Ziffern“** direkt neben dem Brief: ohne Trennung zwischen Lisas Liste und anderen Treffern.
- Auch passende eigene Leistungen mit offenen Voraussetzungen oben anzeigen. Ihr Prüfhinweis bleibt sichtbar; sie werden nicht automatisch ausgewählt. Bestehende Auswahl- und Abrechnungssperren bleiben erhalten.
- Nach dem angezeigten Euro-Vergleichswert absteigend sortieren, unabhängig von Listenherkunft oder Textbeleg-Score. Bei Wiederholungen den angezeigten Gesamtwert verwenden; Ziffern ohne Preis stehen zuletzt.
- Große Ziffern und prominente grüne Preise beibehalten. Einträge aus Lisas Liste nur durch ein dezentes grünes Quadrat kennzeichnen, mit zugänglicher Beschriftung und Hinweis „Lisas Liste“.
- Nur nicht passende, enthaltene oder profilgesperrte Ergebnisse unten eingeklappt lassen, ohne getrennte Lisa-Unterliste. Externe Leistungen bleiben separat eingeklappt und nicht kopierbar.
- Die Ausblendung von Jev-Textbelegen unter 50 % bleibt unverändert. Wichtige Fall- und Modushinweise bleiben verfügbar.

## Technische Umsetzung
- Ausschließlich die Darstellung und Sortierung anpassen: aktuell wird die Hauptliste über `selectable` gebildet, während nicht auswählbare Ergebnisse unten nach Prioritätsherkunft getrennt werden. Die neue Hauptliste umfasst sichtbare eigene Treffer mit Status „Belegt“ oder „Kontext fehlt“, auch wenn ihre Auswahl noch gesperrt ist.
- Anzeigegruppen unabhängig von der Kopierauswahl bilden; Prüfregeln, Analyse, gespeicherte vollständige Ergebnisse und Kopiersperren nicht verändern.
- Die geänderte Darstellungspräferenz in der Projekt-Erinnerung aktualisieren.

## Prüfung
- Regressionstests für gemischte Lisa-/Nicht-Lisa-Treffer, offene Voraussetzungen, absteigende Preise, Wiederholungen und fehlende Preise ergänzen; bestehende Tests ausführen.
- Angemeldete Vorschau mit ausschließlich synthetischem Brief prüfen: alle passenden Treffer ohne Aufklappen sichtbar, korrekte Reihenfolge, dezentes Quadrat und unveränderte Kopiersperren.
- Nicht veröffentlichen.