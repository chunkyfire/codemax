# Zweitmeinung durch GPT-Astra

## Ablauf in zwei Stufen
1. **Schnell (wie heute):** „Ziffern vorschlagen“, Jev entscheidet in unter einer Sekunde. Daran ändert sich nichts.
2. **Gründlich, auf Wunsch:** Unter der Ergebnisliste erscheint ein Knopf „Zweitmeinung einholen“. GPT-Astra liest den ganzen Brief mitsamt den angezeigten Ziffern und den offiziellen Leistungsbedingungen und beantwortet zu jeder Ziffer: Ist das korrekt? Das dauert etwa 20–60 Sekunden. Solange es läuft, steht dort „Zweitmeinung wird erstellt …“, und Sie können währenddessen weiterarbeiten.

Die Zweitmeinung ist ein Hinweis. Sie hakt nie selbst etwas an oder ab, und sie schaltet keine Ziffer frei, die die Regeln sperren.

## Darstellung, ohne zu überladen
- **Eine Kopfzeile über der Liste:** „Zweitmeinung: 6 bestätigt · 1 abweichend · 1 nicht erfüllt · 2 zusätzlich gefunden“. Ein Klick auf eine Zahl springt zu den betreffenden Zeilen.
- **Pro Ziffer ein kleines Zeichen** neben dem Jev-Wert unter dem Preis, z. B. „Jev 94 % · GPT ✓“:
  - ✓ bestätigt, unauffällig grau
  - ≈ abweichend (z. B. „eher 02301 statt 02300“), in Hinweisfarbe
  - ✕ nicht erfüllt, rot
  Nur bei ≈ und ✕ steht darunter eine kurze Begründungszeile wie bisher bei „Offen: …“. Bei ✓ steht keine zusätzliche Zeile.
- **Im aufgeklappten Detail (Pfeil):** ein kleiner Abschnitt „Zweitmeinung“ mit je einer Zeile pro Bedingung: erfüllt bzw. nicht erfüllt, kurze Begründung und, wenn vorhanden, das Briefzitat.
- **„Zusätzlich gefunden“:** eine eigene kleine weiße Karte unter „Weitere Ziffern“, im selben Zeilendesign: Ziffer, kurzes Merkmal, Begründung, Betrag. Die Ziffern sind anklickbar, aber nie vorausgewählt. Es erscheinen nur Ziffern, die Sie überhaupt abrechnen dürfen. Gesperrte, externe (SynLab, Radiologie) und zeitlich unpassende Ziffern werden auch hier aussortiert.
- Ändern Sie danach den Brief oder lassen ihn neu vorschlagen, verschwindet die Zweitmeinung. Es steht dann „Zweitmeinung veraltet – neu einholen“.

## Schutz vor Erfindungen
- GPT-Astra darf nur Ziffern aus dem offiziellen Katalog nennen. Jede Ziffer wird auf dem Server gegen Katalog, Gebührenordnung, Einrichtung, die Sperrregeln und die Positivliste der KV-Praxis geprüft. Was nicht besteht, wird verworfen.
- Jedes Briefzitat muss wörtlich im Brief stehen, sonst wird es entfernt und der Punkt gilt als „nicht belegt“.
- Es gibt keine Prozentzahlen von GPT-Astra, damit keine falsche Vergleichbarkeit mit Jev entsteht.
- Gilt nur für freigeschaltete Konten. Der Brief geht dabei an GPT-Astra; gespeichert wird er nicht zusätzlich.
- Jede Zweitmeinung kostet Lovable-AI-Guthaben, deutlich mehr als eine Jev-Analyse. Darum läuft sie nur auf Knopfdruck.

## Speichern
Die Zweitmeinung wird beim Fall mitgespeichert, damit sie beim Wiederöffnen sichtbar ist. In die Pilot-Auswertung fließt sie nicht ein. Ein späterer Ausbau wäre möglich, etwa der Vergleich „GPT gegen echte Abrechnung“.

## Technische Details
- Neue Server-Funktion `secondOpinion` (`src/lib/second-opinion.functions.ts` und `.server.ts`) mit `requireSupabaseAuth` sowie `is_approved()`-Prüfung (403 vor jedem KI-Aufruf). Eingabe: case-unabhängiger Brief, Einrichtung, Gebührenordnung, Leistungszeit, Patient und die angezeigten Ziffern-IDs. Der Server lädt dazu die Katalogtexte, Bedingungen und Kandidaten selbst; der Katalog kommt nie in den Browser.
- Aufruf per Lovable AI Gateway `/v1/responses`, `openai/gpt-6-astra`, gestreamt und serverseitig zusammengeführt, `reasoning.effort: "high"`, `store: false`, striktes `json_schema`: `{ verdicts: [{id, verdict: confirmed|deviation|not_met, alternative_id|null, reason, criteria:[{text, met, quote|null}]}], additional: [{id, reason, quote}] }`. Kein zusätzliches Ausgabelimit. Fehlerbehandlung nach Gateway-Regeln (402/429 mit verständlicher Meldung, keine Endlos-Wiederholung).
- Serverseitige Nachprüfung: Katalogmitgliedschaft, System, `providerOf === "own"`, Profil- bzw. Positivlisten- und Zeitregeln aus `workbench.ts`/`billing-rules.ts`, exakte Zitate, Duplikate. Unbekannte IDs werden verworfen.
- Migration: `cases.second_opinion jsonb null` (bestehende RLS gilt), mit Speicherung von Briefprüfsumme und RULES_VERSION. Bei abweichender Prüfsumme gilt „veraltet“.
- UI: `SecondOpinionBar`, Badge in `ResultAlternatives` (neben `jevPercent`), Abschnitt in `DeepDive`, Karte „Zusätzlich gefunden“. Neue pure Helfer `mergeSecondOpinion` und `summarizeSecondOpinion` in `result-display.ts`.
- Tests: Ziffer außerhalb des Katalogs oder extern wird verworfen; ein nicht wörtliches Zitat wird entfernt; die Zusammenfassung zählt korrekt; die Zweitmeinung ändert `selected` und `preselect` nie.
- AGENTS.md: Regel „Second opinion is an on-demand GPT-Astra review; it never changes selection or eligibility and is server-validated.“ Die bisherige Formulierung „no generative requests in normal analysis“ bleibt gültig.
