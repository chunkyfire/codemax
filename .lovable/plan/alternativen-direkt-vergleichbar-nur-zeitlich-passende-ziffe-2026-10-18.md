# Alternativen direkt vergleichbar, nur zeitlich passende Ziffern, vollständige Übersicht

## Ziel
Ähnlich klingende Ziffern ohne Klick unterscheiden können, zeitlich unmögliche Ziffern gar nicht mehr anzeigen und nach „Ziffern vorschlagen“ alles in einer offenen Gesamtübersicht sehen. Nicht veröffentlichen.

## Befund aus Ihren Bildern
- Sonntag 18:43: 01205/01207 gelten nur werktags 07–19 Uhr, erscheinen aber trotzdem als Alternative. 01210 steht unter „Weitere Ziffern“ mit „Zeitbedingung nicht erfüllt“.
- Der entscheidende Unterschied (Zeitfenster, Schwere, Dringlichkeitsabklärung) steckt nur im aufgeklappten Langtext.
- „Weitere Ziffern“ steht unterhalb der Pilot-Karte und ist zugeklappt.

## 1. Unterscheidungsmerkmal direkt sichtbar
- In jeder Alternativgruppe erhält jede Ziffer eine kurze Zeile mit dem, was sie von den anderen unterscheidet, z. B.:
  - 01212 · Nacht/Wochenende/Feiertag · Erst-/Hauptkontakt
  - 01210 · werktags 07–19 Uhr · Behandlung
  - 01207 / 01205 · Abklärung der Behandlungsnotwendigkeit · Schweregrad höher / niedriger
  - 02100 / 02101 · Infusion bis bzw. über 10 Minuten
- Daneben ein knapper Erfüllt-Status je Ziffer: Haken (erfüllt), Fragezeichen (offen, mit dem einen fehlenden Punkt), Kreuz (nicht erfüllt). So sieht man ohne Klick, welche am meisten erfüllt ist.
- Merkmale aus einer festen, quellenbasierten Kurzliste je Familie, nicht frei vom Modell formuliert. Langtext, Prozente und Belegstellen bleiben in „Details“.

## 2. Zeitlich unpassende Ziffern ausblenden
- Ziffern, deren Zeitbedingung zur gewählten Leistungszeit sicher nicht passt (Tag/Uhrzeit/Feiertag), erscheinen weder in „Passende Ziffern“ noch in „Weitere Ziffern“.
- Nur in der zugeklappten Rubrik „Ausgeschlossen“ bleiben sie mit Grund auffindbar (Nachvollziehbarkeit), ohne Auswahlfeld.
- Bei unbekannter Uhrzeit wird nichts ausgeblendet; dann bleibt der Hinweis „Kontaktzeit prüfen“.
- Gilt ebenso für zeitabhängige Zuschläge und GOÄ-Zeitzuschläge. Ändert sich die Leistungszeit, wird die Ansicht sofort neu gefiltert.

## 3. Gesamtübersicht
- „Weitere Ziffern“ folgt direkt unter „Passende Ziffern“ und ist nach dem Vorschlagen aufgeklappt (manuell zuklappbar).
- Pilot-Karte und übrige Rubriken (extern, ausgeschlossen) wandern darunter.

## Technische Details
- Zeitfilter rein in der Darstellung (`result-display.ts`): Ergebnis mit hartem Zeitkonflikt (gleicher Grund wie `contextBlocked`/Zeit-Note) → Rubrik „Ausgeschlossen“. Analyse, gespeicherte Ergebnisse, Vorauswahl und Pilot-Mengen bleiben unverändert; kein `RULES_VERSION`-Wechsel, da keine Regeländerung.
- Kurzmerkmale als statische Tabelle neben `ALTERNATIVE_FAMILIES`; Erfüllt-Status aus vorhandenen `criteria`/`notes` abgeleitet.
- `ResultAlternatives` zeigt Merkmal + Status je Zeile; `details` für „Weitere Ziffern“ mit `open` nach Analyse.

## Prüfung
- Tests: Sonntag 18:43 blendet 01205/01207/01210 aus; Werktag 10:30 blendet 01212 aus; unbekannte Zeit blendet nichts aus; Merkmal je Familienmitglied vorhanden.
- Bestehende Tests ausführen; angemeldet synthetischen Brief am Sonntagabend und Werktag prüfen, Ansicht bei ca. 887 px kontrollieren.
