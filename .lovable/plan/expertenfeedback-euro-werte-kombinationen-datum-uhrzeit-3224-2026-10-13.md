# Expertenfeedback: Euro-Werte, Kombinationen, Datum/Uhrzeit, 32247, Kapitel 35

Die einseitige Arbeitsfläche bleibt; keine neuen Masken außer einem kleinen Datum/Uhrzeit-Feld im Kopfbereich.

## 1. Ungefährer Euro-Wert je Ziffer
- Neben jeder Ziffer: „ca. 23,45 €“ (Tooltip: Richtwert, keine Abrechnungszusage).
- EBM/SNR: Punktzahl × bundeseinheitlicher Orientierungswert des Katalogquartals (KV Nordrhein, ohne HVM-Quoten/Budgetierung). SNR mit regionalem Euro-Betrag der KVNO, sonst „—“.
- GOÄ: Punktzahl × 5,82873 Cent × Regelhöchstsatz (2,3 ärztlich, 1,8 technisch Abschnitte A/E/O, 1,15 Labor M). Anzahl (z. B. 420 ×3) wird mitgerechnet.
- Summe der ausgewählten Ziffern in der Kopierleiste („Auswahl: ca. 112 €“). Kopiert werden weiterhin nur Ziffern.
- Punktzahlen kommen aus den amtlichen Quellen (KBV-EBM 2026/Q4, GOÄ-Anlage) als kleine Datentabelle; fehlende Werte zeigen „—“, nie geschätzt.

## 2. Ausschließende Kombinationen
- Bestehende Konfliktgruppen erweitern: 03000 vs. Infusion (02100 bzw. weitere quellenbelegte Ausschlüsse), plus vorhandene (ECG 650/651, GOÄ 5/6/7/8, Sono-Basis, 13256/32247, 32033/01732).
- Bei einem Konflikt wird die erlösstärkere Ziffer vorausgewählt (nur wenn sie selbst belegt ist); die andere bleibt sichtbar mit „Alternative zu 03000 – geringerer Erlös“, nicht gemeinsam kopierbar.

## 3. Datum und Uhrzeit der Leistung
- Kleines Feld „Leistungszeit“ im Kopf, Vorgabe: jetzt, läuft minütlich mit, bis der Nutzer es ändert. Wird ein eindeutiges Datum/eine Uhrzeit im Brief erkannt, Vorschlag „Aus Brief übernehmen“ (ein Klick), kein automatisches Überschreiben.
- Wochentag, Wochenende, gesetzliche Feiertage NRW und Nachtzeit werden daraus deterministisch berechnet.
- Notfallpauschalen: 01210 vs. 01212 (Nacht 19–7 Uhr, Wochenende, Feiertag, 24./31.12.) sowie Zeitzuschläge werden damit direkt entschieden statt mehrerer „Zeit prüfen“-Hinweise. GOÄ-Zuschläge (A–D, Nacht/Wochenende) ebenso.
- Quartalsprüfung (nur EBM) nutzt dieses Datum. Änderung verwirft alte Ergebnisse wie bisher.

## 4. 32247 Blutgasanalyse in der KV-Praxis
- Wird in den hausärztlichen Pool aufgenommen (bewusste Abweichung von der bisherigen Positivliste, dokumentiert).
- Bleibt an eigene BGA-Erbringung und Genehmigung gebunden: Hinweis bleibt, BGA/POCT-Schalter steuert „eigen/extern/offen“. Ausschluss 13256/32247 und BGA-Komponentenregel bleiben.

## 5. Kapitel 35 ausschließen
- Alle EBM-Ziffern aus Kapitel 35 (inkl. 35140) werden in KV-Praxis und Notaufnahme nie Kandidaten; feste, praxisbezogene Sperrliste.

## Technische Details
- Neue Datei `src/data/fee-values.json` (Punkte EBM, Punkte + Abschnitt GOÄ, SNR-Beträge, Orientierungswert mit Quelle/Quartal); pure Funktion `feeEuro()` in `billing-rules.ts`.
- `ResultItem.euro`, Konfliktauflösung nach Euro in `workbench.ts`; Server-Eingabe um `serviceAt` (ISO) erweitert; Feiertagsberechnung (Osterformel) pure und getestet.
- GP-Allowlist-Overlay: `+32247`, `-Kapitel 35`; Test „645“ wird auf neuen Stand angepasst.
- Tests: Euro-Rechnung inkl. Faktoren/Anzahl, fehlende Punkte → „—“, 03000-vs-Infusion-Vorauswahl, Nacht/Wochenende/Feiertag → 01212, 32247 im KV-Pool, kein Kapitel 35, Race-Guard bei Datumsänderung.
- Einschränkung: Euro-Werte ohne HVM-Quotierung/Budget der KVNO und ohne Krankenhaus-spezifische Abschläge; nur Vergleichswert.

## Hinweis zum Brief selbst (aus Ihrer Liste fehlt Punkt 3)
Falls Punkt 3 noch nachgereicht wird, wird er ergänzt.
