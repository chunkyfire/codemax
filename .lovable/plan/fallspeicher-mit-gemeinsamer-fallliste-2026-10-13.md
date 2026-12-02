# Fallspeicher mit gemeinsamer Fallliste

## Ziel
Jede Analyse wird automatisch als Fall online gespeichert (Brieftext, Einstellungen, Ergebnis, gewählte Ziffern). Alle angemeldeten Kolleginnen sehen an jedem Standort dieselbe Liste, können Fälle öffnen und löschen.

## Was sich ändert
- **Anmeldung**: Neue Anmeldeseite (E-Mail + Passwort). Die Arbeitsseite ist nur noch nach Anmeldung erreichbar. Im Header: Name/Abmelden.
- **Fallliste im Header**: Knopf „Fälle (n)" öffnet eine Seitenleiste mit Suche, sortiert nach Datum. Jeder Eintrag: automatischer Titel (erste Briefzeile/Diagnose), Leistungszeit, KV/Notaufnahme, EBM/GOÄ, Anzahl Ziffern, Euro-Summe, wer gespeichert hat.
- **Öffnen**: Lädt Brief, Einstellungen und das gespeicherte Ergebnis inkl. Häkchen — ohne neue Analyse. Neu analysieren bleibt möglich und aktualisiert den Fall.
- **Automatisch speichern**: Nach erfolgreicher Analyse; spätere Änderungen an Häkchen werden am Fall nachgespeichert. Umbenennen möglich.
- **Löschen**: Mit Bestätigung, endgültig.
- „Neuer Fall" leert die Arbeitsfläche.

## Datenschutz-Hinweis
Bisher wurde Brieftext nie gespeichert. Diese Regel wird aufgehoben: Briefe liegen verschlüsselt übertragen in Lovable Cloud, nur für angemeldete Konten lesbar. Verantwortung für DSGVO/Auftragsverarbeitung liegt beim Betreiber. Briefe werden weiterhin nie in Logs geschrieben. Neuregistrierung: Selbstregistrierung offen oder später auf Einladung beschränkbar.

## Technische Details
- Lovable Cloud aktivieren; E-Mail-Auth einschalten.
- Tabelle `cases`: id, created_by (auth.users), created_by_email, title, letter, setting, system, service_at, result jsonb, checked_ids text[], created_at, updated_at. GRANTs an authenticated/service_role, RLS: alle Authentifizierten dürfen lesen/anlegen/ändern/löschen (gemeinsame Liste).
- Arbeitsseite nach `src/routes/_authenticated/index`-äquivalent verschieben (Pfad `/`, `src/routes/index.tsx` entfernen), `/auth`-Seite öffentlich.
- Server-Funktionen `listCases`, `getCase`, `saveCase`, `updateCaseChecks`, `deleteCase` mit `requireSupabaseAuth`; Liste ohne Brieftext laden.
- Race-Guards: gespeichert wird nur das Ergebnis der aktuellen reqId.
- AGENTS.md-Regel „Letter text is never persisted" ersetzen durch „Letter text persisted only in auth-protected cases table, never logged".
- Bestehende Tests bleiben grün; Browser-Test: anmelden, analysieren, Fall in Liste, öffnen, löschen. Nicht veröffentlichen.
