# Zweitmeinung auf Gemini 3.8 Flash umstellen

Gemini 3.8 Flash ist bei OpenRouter verfügbar (`google/gemini-3.8-flash`). Die Eingabe kostet dort etwa 0,83 $ und die Ausgabe etwa 4,13 $ pro Million Token.

## Was sich ändert
- Die Zweitmeinung läuft über OpenRouter mit Gemini 3.8 Flash statt mit Gemini 3.1 Pro. Das sollte deutlich schneller gehen.
- Jev, die Ersatzprüfung und alle Regeln bleiben unverändert. Die Zweitmeinung ändert weiterhin keine Auswahl.
- Ältere Zweitmeinungen zeigen weiterhin das Modell, mit dem sie erstellt wurden.
- Die Eurokosten im Fußbereich nutzen die neuen Preise.

## Technisch
- `SO_MODEL` in `second-opinion.server.ts` und `OPENROUTER_GEMINI` in `openrouter.server.ts` auf `google/gemini-3.8-flash` setzen. Bei Bedarf die Denkstufe niedrig halten.
- Preise für Gemini 3.8 Flash in `ai-cost.ts` ergänzen, damit die Kosten ohne Gateway-Angabe geschätzt werden können. Den Eintrag für 3.1 Pro für alte Fälle behalten.
- Tests in `second-opinion.test.ts` und `ai-cost.test.ts` anpassen. Projektnotiz zum Modell aktualisieren.
- Echter Testlauf mit dem Beispielbrief, um die Dauer zu messen und zu prüfen, ob die Antwort gültig ist.
