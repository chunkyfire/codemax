# KI-Kosten dezent in der Fußzeile

## Was Sie sehen
In der Fußzeile, links neben „Ausgewählte Ziffern kopieren“, steht klein und grau:

`KI-Kosten ca. 0,002 € · Jev 0,002 € · GPT-Astra 0,08 €`

- **Jev**: Kosten der letzten Analyse dieses Falls.
- **GPT-Astra**: erscheint erst nach einer Zweitmeinung.
- **Summe vorn**: beide zusammen für den offenen Fall. Wird ein Fall neu vorgeschlagen, zählt die Summe dazu („2 Analysen“), damit Wiederholungen sichtbar sind.
- Beim Überfahren mit der Maus: Anzahl der Anfragen, verbrauchte Textmenge (Tokens) und der Hinweis „Schätzwert aus Listenpreisen, nicht Ihre Rechnung“.
- Bei der Notreserve (Jev ausgefallen) steht stattdessen „Reserve“ mit deren Kosten.

## Wichtige Einschränkung
Die KI liefert pro Anfrage die verbrauchte Textmenge, aber keinen Eurobetrag. Der Betrag wird daher aus festen Listenpreisen pro Modell geschätzt. Fehlt eine Angabe, steht „unbekannt“ statt einer erfundenen Zahl. Was Ihnen tatsächlich vom Lovable-Guthaben abgezogen wird, kann abweichen.

## Speichern
Die Kosten werden beim Fall mitgespeichert und sind beim Wiederöffnen sichtbar. Brieftext wird dafür nicht zusätzlich gespeichert. Regeln, Vorauswahl und Pilot-Abgleich bleiben unverändert.

## Technische Details
- `analyze.server.ts` und `second-opinion.server.ts`: `usage` (input/output/reasoning tokens) aus jeder Gateway-Antwort (auch gestreamt, letztes Event) summieren und in `metrics.usage[{model, calls, inTok, outTok}]` bzw. `secondOpinion.usage` zurückgeben. Keine Brief- oder Provider-Bodies.
- Neue pure Datei `src/lib/ai-cost.ts`: Preistabelle je Modell-ID (USD/1M Tokens, mit Datum der Quelle), Umrechnung in € mit fester Rate, `estimateCost(usage) -> {eur|null}`; unbekanntes Modell -> null.
- Fußzeile in `src/routes/_authenticated/index.tsx`: dezente Zeile, kumuliert pro Fall (`result.costLog` in `cases.result` jsonb, keine Migration).
- Tests: Summierung mehrerer Aufrufe, unbekanntes Modell ergibt „unbekannt“, Zweitmeinung addiert separat.
- Kein RULES_VERSION-Bump (keine Regeländerung); AGENTS.md-Regel zu Metriken um „token usage, estimated cost“ ergänzen.
