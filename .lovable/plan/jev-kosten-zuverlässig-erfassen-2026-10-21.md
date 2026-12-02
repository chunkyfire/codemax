# Jev-Kosten zuverlässig erfassen

## Befund
- Ihre Jev-Abfragen um 22:53 Uhr sind bei der KI-Abrechnung sauber protokolliert (je ca. 0,0021–0,0024 Credits pro Teilanfrage, zusammen rund 0,01 Credits pro Analyse).
- Im gespeicherten Fall fehlt die Kostenangabe aber komplett. Der Programmcode, der sie anhängt, ist zwar vorhanden, lief bei Ihrer Analyse aber offenbar nicht: Ihre geöffnete Seite stammte sehr wahrscheinlich noch von vor der Kostenfunktion (sie wurde wenige Minuten vorher fertig). Das ist noch nicht bewiesen und wird im ersten Schritt geprüft.

## Schritte
1. Angemeldet einen echten Brief neu vorschlagen lassen und prüfen, ob die Credits unten erscheinen und im Fall gespeichert sind.
2. Falls die Verbrauchszahlen von Jev dabei leer bleiben: auslesen korrigieren (die Abrechnung kennt Text-Mengen pro Anfrage; die App muss sie aus der Jev-Antwort richtig übernehmen).
3. Absicherung: Fehlt die Verbrauchsangabe, rechnet die App nicht mit „0“, sondern zeigt „unbekannt“; der Hinweis „neu vorschlagen“ entfällt, stattdessen „KI-Kosten für diesen Fall nicht erfasst“ nur bei Altfällen.
4. Die zwei heutigen Fälle (22:53 Uhr) nachträglich mit den tatsächlich protokollierten Jev-Mengen ergänzen, damit sie ohne neue Abfrage Kosten zeigen.

## Technisch
- Prüfung: `result.costLog` und `result.metrics.usage` in `cases` nach dem Lauf; Gateway-Logs als Vergleich.
- Ggf. `addUsage` in `analyze.server.ts` an das tatsächliche Usage-Feld der Systemone-Antwort anpassen.
- Nachtrag per Datenänderung an genau diesen zwei Fällen (nur `result.costLog`).
- Keine Regeländerung, nicht veröffentlichen.
