import { describe, expect, it } from "vitest";
import { applyModelSpans, NEWMEAN_LABEL_MAP, type ModelSpan } from "@/lib/deidentify-model";

const span = (text: string, word: string, label: string, _score = 0.9, from = 0): ModelSpan => {
  const start = text.indexOf(word, from);
  if (start < 0) throw new Error(word);
  return { start, end: start + word.length, label };
};

describe("deidentify-model: Platzhalter und Schutzregeln", () => {
  it("ersetzt Namen, fasst Vor- und Nachname zusammen und ersetzt den Nachnamen global", () => {
    const t = "Tochter Sabine Krämer berichtet. Frau Krämer kommt morgen.";
    const r = applyModelSpans(t, [span(t, "Sabine", "FIRSTNAME"), span(t, "Krämer", "LASTNAME")]);
    expect(r.text).toBe("Tochter [NAME] berichtet. Frau [NAME] kommt morgen.");
    expect(r.counts.name).toBe(2);
  });
  it("verändert oder zerschneidet vorhandene Platzhalter nie", () => {
    const t = "[NAME], geb. [GEBURTSDATUM]\n[ADRESSE], [ADRESSE]";
    const spans = [span(t, "[NAME], geb", "LASTNAME"), span(t, "AME]", "FIRSTNAME"), span(t, "[ADRESSE], [ADR", "STREET")];
    expect(applyModelSpans(t, spans).text).toBe(t);
  });
  it("schützt Leistungszeit, Uhrzeit, Alter, ICD, Laborwerte, fünfstellige Ziffern, Eponyme und Auslösewörter", () => {
    const t = "Vorstellung am 15.10.2026 um 10:30 Uhr. Die 68-jährige Patientin. Morbus Crohn, Parkinson. K80.20 G. Leukozyten 12300, CRP 4,2 mg/dl. Ziffer 01210. Frau Huber.";
    const spans = [
      span(t, "15.10.2026", "DATEOFBIRTH", 0.99), span(t, "10:30", "PHONE", 0.99), span(t, "68", "PIN", 0.99),
      span(t, "Morbus", "FIRSTNAME"), span(t, "Crohn", "LASTNAME"), span(t, "Parkinson", "LASTNAME"),
      span(t, "K80.20", "MASKEDNUMBER", 0.99), span(t, "12300", "PIN", 0.99), span(t, "4,2 mg/dl", "SSN", 0.99),
      span(t, "01210", "PIN", 0.99), span(t, "Patientin", "LASTNAME"), span(t, "Frau Huber", "LASTNAME"),
    ];
    const r = applyModelSpans(t, spans);
    expect(r.text).toBe(t.replace("Huber", "[NAME]"));
  });
  it("Namen nur mit Großbuchstaben und nie reine Zahlen", () => {
    const t = "danach peter und 4711 sowie Jana.";
    const r = applyModelSpans(t, [span(t, "peter", "FIRSTNAME"), span(t, "4711", "FIRSTNAME"), span(t, "Jana", "FIRSTNAME")]);
    expect(r.text).toBe("danach peter und 4711 sowie [NAME].");
  });
  it("newmean-Labels: DATE_OF_BIRTH wird nicht übernommen", () => {
    expect(NEWMEAN_LABEL_MAP["DATE_OF_BIRTH"]).toBeUndefined();
    expect(NEWMEAN_LABEL_MAP["PERSON"]).toBe("LASTNAME");
  });
  it("ignoriert DATE, AGE, ORGANIZATION usw.; CITY nur neben ZIPCODE/STREET", () => {
    const t = "Geboren in Opladen, Klinik Sonnenhof, 12.01.2020. 51379 Leverkusen";
    const r = applyModelSpans(t, [
      span(t, "Opladen", "CITY", 0.99), span(t, "Sonnenhof", "ORGANIZATION", 0.99), span(t, "12.01.2020", "DATE", 0.99),
      span(t, "Leverkusen", "CITY", 0.99),
    ]);
    expect(r.text).toBe(t);
    const u = "wohnt Gartenweg 3, Opladen";
    expect(applyModelSpans(u, [span(u, "Gartenweg", "STREET"), span(u, "3", "BUILDINGNUMBER"), span(u, "Opladen", "CITY")]).text).toBe("wohnt [ADRESSE], [ADRESSE]");
  });
  it("entfernt nie ein Datum, eine Jahreszahl oder Uhrzeit; DATE_OF_BIRTH des Modells wird ignoriert", () => {
    const dates = ["11.02.2028", "11.02.28", "02/2028", "2028-02-11", "3. Mai 1972", "Mai 1972", "1972", "14:30 Uhr", "3. Mai"];
    for (const d of dates) {
      const t = `Befund vom ${d} unauffällig.`;
      for (const label of ["DATEOFBIRTH", "PHONE", "SSN", "LASTNAME", "STREET", "PIN"])
        expect(applyModelSpans(t, [span(t, d, label, 0.99)]).text, `${d} ${label}`).toBe(t);
    }
    const g = "geboren am 3. Mai 1972 in Opladen";
    expect(applyModelSpans(g, [span(g, "3. Mai 1972", "DATEOFBIRTH", 0.99)]).text).toBe(g);
  });
  it("Jahresschutz greift nicht in Telefonnummern", () => {
    const t = "erreichbar 0123/456-2000 tagsüber";
    expect(applyModelSpans(t, [span(t, "0123/456-2000", "PHONE", 0.99)]).text).toBe("erreichbar [TELEFON] tagsüber");
  });
  it("ist idempotent", () => {
    const t = "Ehemann Peter Krämer, Tel. 0171 2345678.";
    const once = applyModelSpans(t, [span(t, "Peter", "FIRSTNAME"), span(t, "Krämer", "LASTNAME"), span(t, "0171 2345678", "PHONE")]).text;
    expect(once).toBe("Ehemann [NAME], Tel. [TELEFON].");
    expect(applyModelSpans(once, [span(once, "[NAME]", "LASTNAME"), span(once, "[TELEFON]", "PHONE")]).text).toBe(once);
  });
});
