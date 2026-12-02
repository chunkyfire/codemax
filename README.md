# CodeMax

CodeMax schlägt aus einem ärztlichen Brief Gebührenziffern nach EBM oder GOÄ vor, für die ambulante Notaufnahme und eine hausärztliche KV-Praxis. Vorgeschlagen werden nur selbst erbrachte Leistungen, die im Brief belegt sind; Fremdlabor und Radiologie sind ausgenommen. Die App wählt vor, der Mensch entscheidet und überträgt die Ziffern selbst ins Praxisverwaltungssystem.

## Aufbau

Zulässige Ziffern, Bedingungen und Ausschlüsse stammen aus einem festen Katalog mit deterministischen Regeln (`src/data/`, `src/lib/workbench.ts`, `src/lib/billing-rules.ts`). Ein Sprachmodell (Jev über OpenRouter) beantwortet nur einzelne, aus dem Katalog abgeleitete Ja/Nein-Fragen zum Brief; es wählt keine Ziffern frei aus, und eine optionale Zweitmeinung ändert die Auswahl nicht. Vor jeder Übertragung entfernt ein lokaler Filter im Browser (Regeln plus Modell newmean pii-large) direkte Identifikatoren; gemessen übersieht er auf einer Auswertungshälfte realer Beispielbriefe (GraSCCo) 10,4 % und auf synthetischen Briefen 2,1 % der Identifikator-Zeichen (`scripts/pii-eval/results.md`) – das ist keine Anonymisierung.

## Selbstbetrieb

Voraussetzungen: Node.js 22 oder Bun, eine eigene Supabase-Datenbank (oder PostgreSQL mit Supabase-kompatiblem Zugang), ein OpenRouter-Konto.

1. Abhängigkeiten installieren: `bun install` (oder `npm install`).
2. `.env.example` nach `.env` kopieren und die Platzhalter ersetzen.
3. Datenbank: die SQL-Dateien aus `drizzle/migrations/` in Nummernreihenfolge ausführen, z. B. `psql "$DATABASE_URL" -f drizzle/migrations/0000_migration.sql` usw. Die Tabellen sind nur über den Service-Role-Schlüssel des Servers erreichbar (`SUPABASE_SERVICE_ROLE_KEY`).
4. OpenRouter: einen API-Schlüssel anlegen und als `OPENROUTER_API_KEY` eintragen. Alle KI-Aufrufe gehen dann direkt an `https://openrouter.ai/api/v1` (abweichend über `OPENROUTER_BASE_URL`).
5. Zugang: `SITE_PASSWORD` (gemeinsames Passwort der Seite) und `SESSION_SECRET` (Zufallswert, z. B. `openssl rand -hex 32`) setzen.
6. Modell-Datei für den Identifikatoren-Filter laden: `node scripts/fetch-pii-model.mjs`. Das Skript lädt `onnx/model_q4e.onnx` von `newmean-ai/pii-large` in der Revision `v1.1.0` nach `public/pii-model/onnx/` und prüft die SHA-256-Prüfsumme. Fehlt die Datei, arbeitet nur der Regelfilter.
7. Starten: `bun run dev` (Entwicklung) bzw. `bun run build` und danach den erzeugten Server betreiben.

Tests: `bun run test`.

## Grenzen

- Kein Medizinprodukt und keine Abrechnungsberatung; die Vorschläge sind keine Zusage, dass eine Ziffer abrechenbar ist.
- Zulassungen, Genehmigungen, Fallausschlüsse über mehrere Kontakte und regionale Sondervereinbarungen werden nur teilweise geprüft.
- Der Katalog bildet einen Stand je Quartal ab (derzeit EBM 2026/Q4); bei anderen Leistungsdaten warnt die App.
- Hausregeln (z. B. eigenes Labor nur für BGA, Urinstix und Antigen-Schnelltests) sind auf eine bestimmte Einrichtung zugeschnitten.

## Quellen der Katalogdaten

- KBV: Einheitlicher Bewertungsmaßstab, 4. Quartal 2026 – https://www.kbv.de/documents/praxis/abrechnung/ebm/2026-4-ebm.pdf
- Amtliche GOÄ-Anlage, Gebührenverzeichnis – https://www.gesetze-im-internet.de/go__1982/anlage.html
- KV Nordrhein, Schutzimpfungsvereinbarung, Anlage 2 (Symbolnummern)

Einzelheiten und Abrufdaten stehen in `src/data/catalog.compact.json` (`sources`) und `src/data/fee-values.json`. Euro-Werte sind Vergleichswerte.

## Lizenz

GPL-3.0-or-later, siehe `LICENSE`. Drittkomponenten: `THIRD_PARTY_NOTICES.md`.

Kontakt: cemmec.ai
