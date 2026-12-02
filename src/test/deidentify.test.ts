import { describe, expect, it } from "vitest";
import { deidentify, formatCounts } from "@/lib/deidentify";
import { suggestPatient } from "@/lib/patient";
import { findServiceDateTime } from "@/lib/local-context";
import { SAMPLE_LETTER } from "@/lib/extract";

const HEAD = `Musterklinik, Notaufnahme
Tel.: 0123 456-0, Fax 0123/456-2000, notaufnahme@musterklinik.example

Herrn Dr. med. Klaus Berger
Kölner Straße 5
51379 Leverkusen

Mustermann, Erika, geb. 12.03.1958
Fallnummer: 2026104455 · KVNR A123456789 · IK 260530012 · IBAN DE89 3704 0044 0532 0130 00

Sehr geehrter Herr Kollege Berger,
wir berichten über Ihre Patientin Frau Erika Mustermann, * 12.03.1958, die sich am 15.10.2026 um 10:30 Uhr vorstellte.
Die 68-jährige Patientin mit Morbus Crohn und Parkinson, Babinski negativ, Lasègue negativ, Murphy-Zeichen positiv, GCS (Glasgow Coma Scale) 15, unter Marcumar. Frau Mustermanns INR 2,4. Diagnose J18.9 G. CRP 4,2 mg/dl.
Rücksprache mit OA C. Beispiel.

Mit freundlichen Grüßen
Prof. Dr. Christoph Muster
Torben Probe
`;
const r = deidentify(HEAD);

describe("deidentify", () => {
  it("removes every identifier category", () => {
    for (const s of ["Mustermann", "Erika", "Berger", "Klaus", "Beispiel", "Muster", "Probe", "12.03.1958", "Kölner Straße", "51379", "0123", "@", "2026104455", "A123456789", "260530012", "DE89"])
      expect(r.text).not.toContain(s);
    expect(r.counts).toMatchObject({ geburtsdatum: 2, telefon: 2, email: 1, nummer: 4, adresse: 2 });
    expect(r.counts.name).toBeGreaterThanOrEqual(3);
    expect(r.counts.arzt).toBeGreaterThanOrEqual(5);
  });
  it("keeps trigger words, dates, times, age, ICD, labs and eponyms", () => {
    for (const s of ["Herrn Dr. med. [ARZT]", "Patientin Frau [NAME]", "geb. [GEBURTSDATUM]", "15.10.2026", "10:30 Uhr", "68-jährige", "J18.9 G", "CRP 4,2 mg/dl", "INR 2,4", "Morbus Crohn", "Parkinson", "Babinski", "Lasègue", "Murphy", "Glasgow Coma Scale", "Marcumar"])
      expect(r.text).toContain(s);
  });
  it("replaces a recognised surname in running text, genitive too", () => {
    expect(r.text).toContain("Frau [NAME] INR");
    const x = deidentify("Patient: Huber\nHuber klagt über Schmerzen. Hubers Ehefrau begleitet.").text;
    expect(x).toBe("Patient: [NAME]\n[NAME] klagt über Schmerzen. [NAME] Ehefrau begleitet.");
  });
  it("is idempotent", () => {
    const again = deidentify(r.text);
    expect(again.text).toBe(r.text);
    expect(formatCounts(again.counts)).toBeNull();
  });
  it("keeps sex/age/time suggestions working", () => {
    expect(suggestPatient(r.text)).toEqual(suggestPatient(HEAD));
    expect(findServiceDateTime(r.text)?.iso).toBe(findServiceDateTime(HEAD)?.iso);
  });
  it("leaves the synthetic sample letter unchanged", () => {
    expect(deidentify(SAMPLE_LETTER).text).toBe(SAMPLE_LETTER);
  });
  it("formats counts", () => {
    expect(formatCounts({ name: 2, arzt: 0, geburtsdatum: 1, adresse: 1, telefon: 0, email: 0, nummer: 0 })).toBe("2 Namen · 1 Geburtsdatum · 1 Adresse");
  });
  it("leaves lab lists, code numbers and ranges unchanged", () => {
    for (const s of ["Leukozyten: 12300\nHämoglobin 13,2 g/dl", "Thrombozyten 15000 Zellen", "Ziffer 01210 Notfallpauschale", "01210-01212", "03220 / 03221", "RR 120/80 mmHg", "proBNP 12500 Pg"])
      expect(deidentify(s).text).toBe(s);
  });
  it("still recognises postcodes and phone numbers", () => {
    expect(deidentify("51379 Leverkusen").text).toBe("[ADRESSE]");
    expect(deidentify("Kölner Straße 5, 51379 Leverkusen").text).toBe("[ADRESSE], [ADRESSE]");
    expect(deidentify("Tel. 0123 456-0").text).toBe("Tel. [TELEFON]");
    expect(deidentify("0123/456-2000").text).toBe("[TELEFON]");
  });
});

describe("deidentify: relatives, carers and written-out data", () => {
  it("replaces names after role and relative words", () => {
    expect(deidentify("Ehemann Peter ist erreichbar").text).toBe("Ehemann [NAME] ist erreichbar");
    expect(deidentify("Tochter Sabine Krämer berichtet").text).toBe("Tochter [NAME] berichtet");
    expect(deidentify("Pflegekraft Jana hat begleitet").text).toBe("Pflegekraft [NAME] hat begleitet");
    expect(deidentify("Lebensgefährtin Aylin Demir").text).toBe("Lebensgefährtin [NAME]");
    expect(deidentify("Stationsärztin Petra Schneider").text).toBe("Stationsärztin [NAME]");
    expect(deidentify("Hausarzt Müller wurde informiert. Müller ruft zurück.").text).toBe("Hausarzt [NAME] wurde informiert. [NAME] ruft zurück.");
  });
  it("leaves family history unchanged", () => {
    for (const s of ["Mutter Mammakarzinom", "Vater Herzinfarkt mit 60", "Schwester Brustkrebs", "Bruder Diabetes mellitus Typ 1", "Mutter und Vater Hypertonie", "Tochter gesund"])
      expect(deidentify(s).text).toBe(s);
  });
  it("replaces written-out birth dates and addresses without typical endings", () => {
    expect(deidentify("geboren am 12. März 1958").text).toBe("geboren am [GEBURTSDATUM]");
    expect(deidentify("geb. 3. Mai 1972").text).toBe("geb. [GEBURTSDATUM]");
    expect(deidentify("wohnhaft Am Gesundheitspark 11.").text).toBe("wohnhaft [ADRESSE].");
    expect(deidentify("wohnt in der Lindenhöhe 4a").text).toBe("wohnt in der [ADRESSE]");
  });
  it("stays idempotent with the new rules", () => {
    const x = deidentify("Tochter Sabine Krämer berichtet, geboren am 12. März 1958, wohnhaft Am Gesundheitspark 11.").text;
    expect(deidentify(x).text).toBe(x);
  });
});

describe("deidentify: repeated street and unlabelled mobile numbers", () => {
  it("replaces the same street in the letter head and plain mobile numbers", () => {
    const t = "Erika Muster\nAm Gesundheitspark 11, 51377 Leverkusen\nEhemann Peter ist unter 0171 2345678 erreichbar, wohnhaft Am Gesundheitspark 11.";
    const x = deidentify(t).text;
    expect(x).not.toContain("Gesundheitspark");
    expect(x).not.toContain("2345678");
    expect(deidentify("Rückruf unter 0214 7788990").text).toBe("Rückruf unter [TELEFON]");
  });
  it("keeps codes and values after 'unter'", () => {
    for (const s of ["unter 2 l O2", "unter Marcumar (INR 3,1)", "Ziffern 01210 und 01212", "SpO2 89 % unter Raumluft"]) expect(deidentify(s).text).toBe(s);
  });
});
