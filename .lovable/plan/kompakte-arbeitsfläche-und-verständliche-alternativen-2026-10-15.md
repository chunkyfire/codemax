# Kompakte Arbeitsfläche und verständliche Alternativen

## Ziel
Eine ruhige Arbeitsseite: Brief und Ergebnisse nebeneinander, kurze Ergebniszeilen und **kompakte, aufklappbare Alternativgruppen** statt gleichgewichtiger Einzelblöcke. Keine Veröffentlichung.

## Geprüfte Befunde
- Aktuell wiederholt jede Ergebniszeile Status, Textbeleg, Prozentwert, Prüfhinweis und Details. Die Kopfzeile bricht ihre Gruppen unabhängig um; das Brief-Feld wird durch die längere Ergebnisspalte als große leere Fläche gestreckt.
- In Ihren Bildern sind 01212/01207/01205 Alternativen für den Kontakt und 02101/02100 Alternativen für die Infusion. Das sind nicht fünf zusätzlich gemeinsam abrechenbare Leistungen. Die Konflikte sind bereits im Code hinterlegt.
- Der grundlegende Unterschied ist berechtigt: **KV-Praxis bedeutet hier hausärztlicher KV-Sitz**, nicht allgemein jede ambulante Versorgung. Dort steht 03000 für den regulären Kontakt im Quartal; im ambulanten Krankenhausnotfall gelten die Notfallpauschalen. Infusionsleistungen werden im hinterlegten hausärztlichen Profil als in der Versichertenpauschale enthalten behandelt, in der Notaufnahme separat geprüft. Weitere Unterschiede kommen aus der klinischen Hausliste und den hinterlegten Zulassungsgrenzen. Die offizielle Prüfung dieser Grenzen wird anhand der KBV-Präambeln vervollständigt; Praxisvorgaben werden ausdrücklich von allgemeinen EBM-Regeln unterschieden.
- **Konkreter Datumsfehler:** Der Kopf zeigt Oktober 2026, die Warnung prüft September 2025 aus dem Brief. Die nachgelagerte Katalogprüfung verwendet noch das erkannte Briefdatum statt der vom Nutzer gewählten Leistungszeit. Dadurch entstehen widersprüchliche Warnungen und blockierende Hinweise.

## 1. Arbeitsfläche aufräumen
- Kopf in feste, sauber ausgerichtete Gruppen ordnen: Fälle/Auswertung, Leistungszeit, Patient/Kontakt sowie Einrichtung/Gebührenordnung. Kontoverwaltung bleibt erreichbar, nimmt aber weniger Platz ein.
- Weiß, dezentes Teal und die vorhandene Schrift beibehalten; weniger Umrandungen, kleinere Radien und klare Trennlinien statt ineinander geschachtelter Karten.
- Dateiimport als schmale Zeile mit Upload-Symbol und „Datei auswählen“; Formate und Importgrenzen bei Bedarf anzeigen. Fortschritt und Abbruch bleiben erhalten.
- Briefbereich nicht mehr auf die Ergebnishöhe strecken. Bei ausreichender Breite zwei Spalten mit mehr Platz für die Ergebnisse; auf schmalen Ansichten eine geordnete Einspaltenansicht ohne Überläufe.

## 2. Ergebnisse kompakt bündeln
- Die gemeinsame Liste „Passende Ziffern“ bleibt direkt neben dem Brief; keine Trennung nach Lisas Liste.
- Kurze Zeilen mit Auswahlfeld, großer Ziffer, Kurzbezeichnung und grünem Euro-Wert. Wiederholungen und echte Altersspannen bleiben sichtbar; Lisas Liste behält ihr dezentes grünes Quadrat.
- Echte Alternativen erhalten **eine kompakte Gruppenzeile**, beispielsweise „Infusion · Dauer offen“. Alle Ziffern und ihre jeweiligen Preise sind in der Zusammenfassung sichtbar; Aufklappen zeigt die einzelnen Möglichkeiten, Auswahlfelder und Voraussetzungen.
- Eine bereits ausgewählte Alternative wird in der Gruppenzeile hervorgehoben. Besteht keine sichere Auswahl, steht dort „Zu klären“ – nicht „wählbar“, wenn die Auswahl gesperrt ist.
- Gruppen und Einzelzeilen nach ihrem angezeigten Euro-Vergleichswert absteigend ordnen; für Gruppen den höchsten Einzelwert verwenden, **keine Summe ausschließlicher Alternativen** darstellen.
- Ausschließlich echte Alternativen bündeln. Zuschläge bleiben zusätzliche Leistungen mit sichtbarem Bezug zur Basisziffer; nicht mit ihr als Entweder-oder gruppieren. Auch überlappende Konflikte dürfen keine falsche globale Einzelauswahl erzeugen.
- Die Überschrift zählt „ausgewählt“ und „zu prüfen“ statt alle auswählbaren Kandidaten als gleichwertige Treffer wirken zu lassen.

## 3. Hinweise gezielt zeigen
- In der geschlossenen Ergebniszeile höchstens einen kurzen, entscheidenden Prüfgrund zeigen.
- Prozentwerte, Briefzitate, vollständige Bedingungen, Quellen und Herkunft nur in den aufklappbaren Details; Informationen bleiben vollständig erhalten.
- Gemeinsame Warnungen einmal oberhalb der Ergebnisse zeigen, nicht identisch in jeder Zeile wiederholen. Kritische Sperren bleiben sofort sichtbar; zusätzliche Informationen gesammelt unter „Hinweise“ aufklappbar.
- Leere „Externe Leistungen (0)“ ausblenden. Externe, nicht passende und gesperrte Ergebnisse sowie der Pilot-Abgleich bleiben getrennt und zugeklappt erreichbar.

## 4. Einrichtung und Datum fachlich prüfen
- Den gleichen synthetischen Brief mit gleicher Leistungszeit und gleichen Patientenangaben in beiden Einrichtungen prüfen. Unterschiede nach Kontaktpauschale, enthaltenen Leistungen, Hausliste und Qualifikation aufschlüsseln.
- KBV Abschnitt 1.2 und hausärztliche Präambel mit den implementierten Grenzen abgleichen; keine Gleichsetzung von KV-Praxis und Notaufnahme und keine pauschale Freigabe zusätzlicher Ziffern.
- Die Katalogquartalsprüfung auf die explizite Leistungszeit umstellen. Briefdatum nur als geprüften Ersatz verwenden, wenn keine Leistungszeit vorliegt. Ein tatsächlich außerhalb des Katalogstands liegender Kontakt bleibt gesperrt und klar erklärt.
- Für diese Regelkorrektur `RULES_VERSION` auf **2026-10-15.5** erhöhen. Weitere nicht belegte fachliche Änderungen nicht stillschweigend einführen; Auffälligkeiten mit Quelle berichten.

## Technische Umsetzung
- Kleine Ergebniszeilen-/Alternativgruppen-Komponenten und reine Darstellungshelfer verwenden; die umfangreiche Arbeitsseite entsprechend entlasten.
- Gruppierung auf bestehenden Konflikten und expliziten Alternativfamilien aufbauen, nicht allein auf ähnlichen Bezeichnungen oder transitiven Konfliktketten.
- Vorauswahl, Kopiersperren, Anbieterregeln, vollständige gespeicherte Ergebnisse und Pilot-Mengen unverändert lassen; nur die bestätigte Datumsursache korrigieren.
- Anforderungen und Architekturregeln nach Umsetzung aktualisieren. Keine neuen Tabellen, keine neuen Seiten und kein neuer KI-Ablauf.

## Prüfung
- Regressionstests für Alternativgruppen, überlappende Konflikte, Zuschlag/Basis, Preisordnung, unbekannte Preise, Altersspannen und gesperrte Auswahl ergänzen.
- Datumsregression: gewählter Oktoberkontakt mit Septemberdatum im Brief darf keine historische Sperre bekommen; tatsächlich gewählter Septemberkontakt muss sie weiterhin bekommen.
- Bestehende Regel-, Vorauswahl- und Pilot-Tests ausführen.
- Angemeldet mit Ihrem Konto ausschließlich synthetische Briefe prüfen: KV/Notaufnahme-Vergleich, Gruppen aufklappen, Alternative wählen, Kopierzeilen und Summe kontrollieren. Testdaten anschließend entfernen.
- Darstellung bei ca. 807 px wie in Ihrer Ansicht, auf breitem Bildschirm und auf schmaler Ansicht kontrollieren: keine gestreckte Leerfläche, abgeschnittenen Preise oder überlappenden Bedienelemente.
- Kurzer Abschlussbericht mit den fachlich erklärten Unterschieden und der Datumsänderung. **Nicht veröffentlichen.**