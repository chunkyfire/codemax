# Vergleich lokaler Identifikator-Filter

Tuning (nur Tuning-Hälften, gerade Indizes):

- sensitivity -0.5: übersehen 5.48 %, zu viel 0.50 %, beschädigt 12
- sensitivity -0.25: übersehen 5.16 %, zu viel 0.50 %, beschädigt 12
- sensitivity 0: übersehen 5.06 %, zu viel 0.51 %, beschädigt 12
- sensitivity 0.25: übersehen 5.06 %, zu viel 0.56 %, beschädigt 12
- sensitivity 0.5: übersehen 5.06 %, zu viel 0.60 %, beschädigt 12

Gewählt: sensitivity 0

## (a) GraSCCo, Auswertungshälfte (31 Briefe, 2920 Identifikator-Zeichen)

| Variante | übersehen | zu viel entfernt | Briefe mit vollständig übersehenem Namen | Briefe mit beschädigtem Datum/Uhrzeit/ICD/Labor |
|---|---|---|---|---|
| Regelfilter allein | 26.47 % | 0.15 % | 18/31 | 0/31 |
| Regeln + OpenMed | 11.10 % | 0.40 % | 2/31 | 22/31 |
| Regeln + newmean pii-large (sens 0) | 10.38 % | 0.70 % | 5/31 | 11/31 |

## (b) synthetisch, Auswertungshälfte (7 Briefe, 480 Identifikator-Zeichen)

| Variante | übersehen | zu viel entfernt | Briefe mit vollständig übersehenem Namen | Briefe mit beschädigtem Datum/Uhrzeit/ICD/Labor |
|---|---|---|---|---|
| Regelfilter allein | 13.33 % | 0.00 % | 3/7 | 0/7 |
| Regeln + OpenMed | 4.38 % | 1.17 % | 0/7 | 0/7 |
| Regeln + newmean pii-large (sens 0) | 2.08 % | 0.30 % | 0/7 | 0/7 |

Δ übersehen newmean − OpenMed: (a) -0.72 pp, (b) -2.29 pp

**Bestehensgrenze: NICHT BESTANDEN**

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
