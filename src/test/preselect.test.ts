import { describe, expect, it } from "vitest";
import { buildQuestions, evaluate, NA_HOUSE_LIST, RULES_VERSION, selectCandidates, type ResultItem } from "@/lib/workbench";
import { findServiceDateTime } from "@/lib/local-context";
import { letterBytes, MAX_LETTER_BYTES } from "@/lib/limits";
import type { Setting, System } from "@/lib/billing-rules";
import type { Patient } from "@/lib/patient";

function run(letter: string, setting: Setting, system: System, patient: Patient, serviceAt: string | null, p = 0.97) {
  const cands = selectCandidates(letter, setting, system, { patient, serviceAt });
  const { questions, map } = buildQuestions(cands);
  const a = new Map(questions.map((q) => [q.key, p]));
  const { items } = evaluate(cands, map, { get: (k) => a.get(k), source: "jev" }, {
    setting, system, letter, bgaOwner: "own", serviceAt, patient,
  });
  return (id: string) => items.find((x) => x.id === id) as ResultItem | undefined;
}
const P = (age: number | null, sex: Patient["sex"] = null, follow = false): Patient => ({ age, sex, follow });

const A =
  "67-jährige Patientin mit Fieber und Husten. Klinisch und radiologisch Pneumonie. Diagnose: Ambulant erworbene Pneumonie J18.9 G. Untersuchung, Blutentnahme, BGA (Säure-Basen-Status) durchgeführt, Antibiose begonnen, Entlassung nach Hause.";
const F = "Patient mit akutem Infekt der oberen Atemwege, Untersuchung und Beratung, AU ausgestellt.";

describe("Vorauswahl", () => {
  it("Notaufnahme: Notfallpauschale, Schweregradzuschlag und eigene BGA vorausgewählt", () => {
    const by = run(A, "na", "EBM", P(67, "w"), "2026-10-15T10:30");
    expect(by("EBM:01210")?.preselect).toBe(true);
    expect(by("EBM:01210")?.info.join(" ")).toMatch(/Zeit passt/);
    expect(by("EBM:01223")?.preselect).toBe(true);
    expect(by("EBM:13256")?.provider).toBe("own");
    expect(by("EBM:01205")?.preselect ?? false).toBe(false);
    expect(by("EBM:01207")?.preselect ?? false).toBe(false);
  });
  it("Zeit unbekannt blockiert die Notfallpauschale", () => {
    const by = run(A, "na", "EBM", P(67, "w"), null);
    expect(by("EBM:01210")?.preselect ?? false).toBe(false);
    expect(by("EBM:01223")?.preselect ?? false).toBe(false);
  });
  it("KV-Praxis: 03000 bei Erstkontakt, nicht bei Folgekontakt", () => {
    expect(run(F, "kv", "EBM", P(30), "2026-10-14T09:00")("EBM:03000")?.preselect).toBe(true);
    const f = run(F, "kv", "EBM", P(30, null, true), "2026-10-14T09:00")("EBM:03000");
    expect(f?.state).toBe("nicht_belegt");
    expect(f?.notes.join(" ")).toMatch(/bereits im Quartal/);
  });
  it("Lisas Liste ohne Textanker unter 0,9 ist nicht belegt", () => {
    const by = run(F, "kv", "EBM", P(30), "2026-10-14T09:00", 0.75);
    const x = by("EBM:32030");
    if (x) expect(x.state).toBe("nicht_belegt");
  });
  it("BGA in Ruhe: allgemeine Begriffe außerhalb des BGA-Satzes blockieren nicht", () => {
    const by = run(
      "Belastungsdyspnoe, SpO2 92 %, Sauerstoffsättigung gebessert. BGA: pH 7,38.",
      "na", "EBM", P(70), "2026-10-15T10:30", 0.5,
    );
    expect(by("EBM:13256")?.criteria.find((c) => /in Ruhe/.test(c.text))?.ok).toBe(true);
  });
  it("BGA unter O2-Gabe: „in Ruhe“ wird nicht automatisch gesetzt", () => {
    const by = run("BGA unter 2 l O2: pH 7,44.", "na", "EBM", P(70), "2026-10-15T10:30", 0.5);
    expect(by("EBM:13256")?.criteria.find((c) => /in Ruhe/.test(c.text))?.ok ?? false).toBe(false);
  });
  it("Hausliste und Regelstand", () => {
    expect(NA_HOUSE_LIST.has("09329")).toBe(true);
    expect(NA_HOUSE_LIST.size).toBe(52);
    expect(RULES_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/);
  });
  it("gewählte Leistungszeit hat Vorrang vor dem älteren Kontakt im Brief", () => {
    const letter = `Behandlung am 15.09.2025 um 10:30 Uhr. ${A}`;
    const current = run(letter, "na", "EBM", P(67, "w"), "2026-10-15T10:30")("EBM:01210");
    expect(current?.preselect).toBe(true);
    expect(current?.notes.join(" ")).not.toMatch(/Katalogstand|historisch/);
    const historical = run(letter, "na", "EBM", P(67, "w"), "2025-09-15T10:30")("EBM:01210");
    expect(historical?.preselect).toBe(false);
    expect(historical?.notes.join(" ")).toMatch(/Katalogstand/);
  });
});

describe("Leistungszeit aus Brief", () => {
  it("Kontaktzeit mit und ohne Uhr, nie Geburts- oder Briefdatum", () => {
    expect(findServiceDateTime("Vorstellung am 15.10.2026 um 02:14.")).toEqual({ iso: "2026-10-15T02:14", hasTime: true });
    expect(findServiceDateTime("Aufnahme: 17.10.2026 23:15 Uhr")?.iso).toBe("2026-10-17T23:15");
    expect(findServiceDateTime("geb. 01.02.1950 10:00")).toBeNull();
    expect(findServiceDateTime("Leverkusen, 15.10.2026\nDiagnose: x")).toBeNull();
    expect(findServiceDateTime("Behandlung am 13.10.2026")?.hasTime).toBe(false);
  });
  it("Bytegrenze wie Server", () => {
    expect(MAX_LETTER_BYTES).toBe(18000);
    expect(letterBytes("ä")).toBe(2);
  });
});

describe("Zeitlich passende Notfallpauschalen", () => {
  it("Sonntagabend: 01205 und 01210 zeitlich ausgeschlossen, 01207/01212 nicht", () => {
    const by = run(A, "na", "EBM", P(67, "w"), "2026-10-18T18:43");
    expect(by("EBM:01205")?.notes.join(" ")).toMatch(/Zeitbedingung nicht erfüllt/);
    expect(by("EBM:01210")?.notes.join(" ")).toMatch(/Zeitbedingung nicht erfüllt/);
    expect(by("EBM:01207")?.notes.join(" ") ?? "").not.toMatch(/Zeitbedingung nicht erfüllt/);
  });
  it("Werktag 10:30: 01207 und 01212 ausgeschlossen", () => {
    const by = run(A, "na", "EBM", P(67, "w"), "2026-10-15T10:30");
    expect(by("EBM:01207")?.notes.join(" ") ?? "Zeitbedingung nicht erfüllt").toMatch(/Zeitbedingung nicht erfüllt/);
    expect(by("EBM:01212")?.notes.join(" ")).toMatch(/Zeitbedingung nicht erfüllt/);
  });
  it("unbekannte Zeit schließt nichts aus", () => {
    const by = run(A, "na", "EBM", P(67, "w"), null);
    for (const id of ["EBM:01205", "EBM:01207", "EBM:01210", "EBM:01212"])
      expect(by(id)?.notes.join(" ") ?? "").not.toMatch(/Zeitbedingung nicht erfüllt/);
  });
});
