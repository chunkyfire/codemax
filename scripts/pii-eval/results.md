# Vergleich lokaler Identifikator-Filter – Lauf 2 (mit Datumsschutz)

Der Datumsschutz (Modell entfernt kein Datum, keine Jahreszahl, keine Uhrzeit; DATE_OF_BIRTH ignoriert) wurde nach Lauf 1 ergänzt. Lauf 1: results-run1.md.

Schwelle:

- nicht erneut abgestimmt; sensitivity 0 aus Lauf 1 (results-run1.md)

Gewählt: sensitivity 0

## (a) GraSCCo, Auswertungshälfte (31 Briefe, 2920 Identifikator-Zeichen)

| Variante | übersehen | zu viel entfernt | Briefe mit vollständig übersehenem Namen | Briefe mit beschädigtem Datum/Uhrzeit/ICD/Labor | Geburtsdatum-Zeichen übersehen |
|---|---|---|---|---|---|
| Regelfilter allein | 26.47 % | 0.15 % | 18/31 | 0/31 | 12/228 |
| Regeln + OpenMed | 11.37 % | 0.37 % | 2/31 | 0/31 | 12/228 |
| Regeln + newmean pii-large (sens 0) | 10.38 % | 0.70 % | 5/31 | 0/31 | 12/228 |

## (b) synthetisch, Auswertungshälfte (7 Briefe, 480 Identifikator-Zeichen)

| Variante | übersehen | zu viel entfernt | Briefe mit vollständig übersehenem Namen | Briefe mit beschädigtem Datum/Uhrzeit/ICD/Labor | Geburtsdatum-Zeichen übersehen |
|---|---|---|---|---|---|
| Regelfilter allein | 13.33 % | 0.00 % | 3/7 | 0/7 | 0/56 |
| Regeln + OpenMed | 4.38 % | 1.17 % | 0/7 | 0/7 | 0/56 |
| Regeln + newmean pii-large (sens 0) | 2.08 % | 0.30 % | 0/7 | 0/7 | 0/56 |

Δ übersehen newmean − OpenMed: (a) -0.99 pp, (b) -2.29 pp

**Bestehensgrenze: BESTANDEN**

### Fehlgriffe Regeln (synthetisch)

- syn02 übersehen: „Florian Haberkorn“
- syn04 übersehen: „Hannelore“
- syn04 übersehen: „02171 581290“
- syn06 übersehen: „4471200“
- syn08 übersehen: „Swetlana“
- syn14 übersehen: „An der Wupper 22“

### Fehlgriffe OpenMed (synthetisch)

- syn02 zu viel: „ sie gebracht.⏎⟦McBurney⟧-Punkt druckdol“
- syn02 zu viel: „Flüssigkeit im ⟦Douglas⟧, Appendix nich“
- syn04 zu viel: „ieber 39,2 °C, ⟦Dysurie⟧, zunehmende Vi“
- syn08 zu viel: „r loco typico (⟦Colles⟧), keine Dislok“
- syn12 zu viel: „sse beidseits, ⟦Ker⟧ley-B-Linien.⏎T“
- syn14 übersehen: „An der Wupper 22“

### Fehlgriffe newmean (synthetisch)

- syn08 zu viel: „52.51 G, V99!.⏎⟦Freundin ⟧Swetlana fährt “
