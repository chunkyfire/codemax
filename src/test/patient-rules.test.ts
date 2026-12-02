import { describe, expect, it } from "vitest";
import { ageClass, findIcds, followCode, inRange, labelAgeLimit, parseAgeRange, suggestPatient } from "@/lib/patient";
import { feeEuro, parseServiceTime } from "@/lib/fees";
import { sumEuro } from "@/lib/result-display";
import { buildQuestions, evaluate, selectCandidates, type ResultItem } from "@/lib/workbench";
import type { Setting, System } from "@/lib/billing-rules";
import type { Patient } from "@/lib/patient";
import sg from "@/data/schweregrad.json";

function run(letter: string, setting: Setting, system: System, patient: Patient, serviceAt: string | null, p = 0.97) {
  const cands = selectCandidates(letter, setting, system, { patient, serviceAt });
  const { questions, map } = buildQuestions(cands);
  const a = new Map(questions.map((q) => [q.key, p]));
  const { items } = evaluate(cands, map, { get: (k) => a.get(k), source: "jev" }, {
    setting,
    system,
    letter,
    bgaOwner: "own",
    serviceAt,
    patient,
  });
  return (id: string) => items.find((x) => x.id === id) as ResultItem | undefined;
}
const P = (age: number | null, sex: Patient["sex"] = null, follow = false): Patient => ({ age, sex, follow });
const live = (x?: ResultItem) => !!x && ["belegt", "kontext"].includes(x.state);

describe("age arithmetic", () => {
  it("Lebensjahr wording", () => {
    expect(inRange(parseAgeRange("bis zum vollendeten 4. Lebensjahr")!, 3)).toBe(true);
    expect(inRange(parseAgeRange("bis zum vollendeten 4. Lebensjahr")!, 4)).toBe(false);
    expect(inRange(parseAgeRange("ab Beginn des 5. Lebensjahres")!, 4)).toBe(true);
    expect(inRange(parseAgeRange("ab Beginn des 5. Lebensjahres")!, 3)).toBe(false);
    expect(inRange(parseAgeRange("ab dem vollendeten 18. Lebensjahr")!, 18)).toBe(true);
    expect(inRange(parseAgeRange("ab dem vollendeten 18. Lebensjahr")!, 17)).toBe(false);
    expect(inRange(parseAgeRange("vor Vollendung des 16. Lebensjahres")!, 15)).toBe(true);
    expect(inRange(parseAgeRange("vor Vollendung des 16. Lebensjahres")!, 16)).toBe(false);
  });
  it("label limits, alternatives ignored", () => {
    expect(labelAgeLimit("Schnelltest bei Patienten bis zum vollendeten 16. Lebensjahr")?.max).toBe(16);
    expect(labelAgeLimit("Vaginoskopie bei einem Kind bis zum vollendeten 12. Lebensjahr oder bei Patientinnen")).toBeNull();
    const r = labelAgeLimit("bei Patienten nach Vollendung des 40. Lebensjahres bis zur Vollendung des 60. Lebensjahres")!;
    expect([r.min, r.max]).toEqual([40, 60]);
  });
});

describe("03000 age classes", () => {
  const cases: [number, number, string][] = [
    [3, 28.67, "03001"], [4, 18.09, "03002"], [17, 18.09, "03002"], [18, 14.52, "03003"],
    [53, 14.52, "03003"], [54, 18.86, "03004"], [74, 18.86, "03004"], [75, 25.48, "03005"],
  ];
  for (const [age, euro, house] of cases)
    it(`age ${age}`, () => {
      const e = feeEuro("EBM:03000", 1, age)!;
      expect(e.max).toBe(euro);
      expect(e.min).toBe(euro);
      expect(e.ageClass).toContain(house);
    });
  it("no age → range; 03100 outside classes → range", () => {
    expect(feeEuro("EBM:03000")).toMatchObject({ min: 14.52, max: 28.67 });
    expect(ageClass("03100", 10)).toBeNull();
    expect(feeEuro("EBM:03100", 1, 10)).toMatchObject({ min: 45.36, max: 51.34 });
  });
  it("sum keeps range without age", () => {
    expect(sumEuro(["EBM:03000", "EBM:02300"])).toEqual({ min: 23.18, max: 37.33 });
    expect(sumEuro(["EBM:03000", "EBM:02300"], 30)).toEqual({ min: 23.18, max: 23.18 });
  });
});

describe("follow contact times", () => {
  const f = (iso: string) => followCode(parseServiceTime(iso)!);
  it("weekday/weekend/holiday", () => {
    expect(f("2026-10-12T18:59")).toBe("01214"); // Mo
    expect(f("2026-10-12T19:00")).toBe("01216");
    expect(f("2026-10-12T22:00")).toBe("01218");
    expect(f("2026-10-17T10:00")).toBe("01216"); // Sa
    expect(f("2026-10-17T19:00")).toBe("01218");
    expect(f("2026-10-03T08:00")).toBe("01216"); // Feiertag
    expect(f("2026-12-24T10:00")).toBe("01216"); // Do
  });
  it("follow-up replaces first-contact codes", () => {
    const L = "Notfallmäßige Vorstellung. Patient untersucht, beraten. Wiedervorstellung zur Kontrolle.";
    const by = run(L, "na", "EBM", P(40, null, true), "2026-10-12T10:00");
    expect(by("EBM:01214")).toBeTruthy();
    expect(by("EBM:01216")).toBeFalsy();
    expect(by("EBM:01210")).toBeFalsy();
    expect(by("EBM:01214")!.info.join(" ")).toMatch(/Erstkontakt nicht als 01205/);
    const first = run(L, "na", "EBM", P(40), "2026-10-12T10:00");
    expect(first("EBM:01214")).toBeFalsy();
  });
});

describe("Schweregrad", () => {
  const L = "Diagnose: Pneumonie J18.9 G. Patient untersucht, beraten, Antibiose begonnen.";
  it("01223 day vs 01224/01226 night", () => {
    const day = run(L, "na", "EBM", P(50), "2026-10-12T10:00");
    expect(day("EBM:01223")).toBeTruthy();
    expect(day("EBM:01224")).toBeFalsy();
    const night = run(L, "na", "EBM", P(50), "2026-10-12T23:00");
    expect(night("EBM:01223")).toBeFalsy();
    expect(live(night("EBM:01224"))).toBe(true);
    expect(night("EBM:01224")!.info.join(" ")).toMatch(/ICD im Brief: J18\.9/);
  });
  it("01224 beats 01226", () => {
    const night = run(L + " Demenz F01.9 G bekannt.", "na", "EBM", P(80), "2026-10-17T10:00");
    expect(night("EBM:01226")!.notes.join(" ")).toMatch(/Alternative zu 01224/);
  });
  it("no criterion → nicht belegt", () => {
    const L = "Diagnose: Pneumonie J18.9. Patient untersucht, beraten, Antibiose begonnen.";
    const cands = selectCandidates(L, "na", "EBM", { patient: P(50), serviceAt: "2026-10-12T10:00" });
    const { questions, map } = buildQuestions(cands);
    const crit = new Set(map.flatMap((m, i) => (cands[i]!.entry.id === "EBM:01223" ? [...m.criteria.values()] : [])));
    const a = new Map(questions.map((q) => [q.key, crit.has(q.key) ? 0.1 : 0.97]));
    const { items } = evaluate(cands, map, { get: (k) => a.get(k), source: "jev" }, {
      setting: "na", system: "EBM", letter: L, bgaOwner: "own", serviceAt: "2026-10-12T10:00", patient: P(50),
    });
    const it = items.find((x) => x.id === "EBM:01223")!;
    expect(it.state).toBe("nicht_belegt");
    expect(it.notes.join(" ")).toMatch(/ausführlicher schriftlicher/);
  });
  it("ICD matching", () => {
    const pn = sg.nr8.find((c) => c.id === "sg_pneumonie")!.icd;
    expect(findIcds("Pneumonie J18.9 G", pn)).toHaveLength(1);
    expect(findIcds("V. a. Pneumonie J18.9 V", pn)).toHaveLength(0);
    expect(findIcds("Verdacht auf Pneumonie J18.9", pn)).toHaveLength(0);
    const ap = sg.nr8.find((c) => c.id === "sg_ap")!.icd;
    expect(findIcds("Angina pectoris I20.9 G", ap)).toHaveLength(0);
    expect(findIcds("instabile AP I20.0 G", ap)).toHaveLength(1);
    const dv = sg.nr8.find((c) => c.id === "sg_divertikulitis")!.icd;
    expect(findIcds("Divertikulitis K57.32 G", dv)).toHaveLength(1);
  });
});

describe("age and sex rules", () => {
  it("label age limit and strep test 15/16", () => {
    const L = "Halsschmerzen. Strep-A-Schnelltest durchgeführt: positiv.";
    const k = run(L, "na", "EBM", P(15), "2026-10-12T10:00");
    expect(live(k("EBM:32152"))).toBe(true);
    expect(k("EBM:32030")?.state ?? "nicht_belegt").toBe("nicht_belegt");
    const a = run(L, "na", "EBM", P(16), "2026-10-12T10:00");
    expect(a("EBM:32152")!.state).toBe("nicht_belegt");
    expect(a("EBM:32152")!.notes.join(" ")).toMatch(/Altersgrenze/);
    const u = run(L, "na", "EBM", P(null), "2026-10-12T10:00");
    expect(u("EBM:32152")!.notes.join(" ")).toMatch(/Alter eintragen/);
  });
  it("wound care in children", () => {
    const L = "Platzwunde Stirn. Primäre Wundversorgung mit Naht (3 Einzelknopfnähte).";
    const c = run(L, "na", "EBM", P(8), "2026-10-12T10:00");
    expect(c("EBM:02300")?.state ?? "nicht_belegt").toBe("nicht_belegt");
    expect(live(c("EBM:02302"))).toBe(true);
    const ad = run(L, "na", "EBM", P(30), "2026-10-12T10:00");
    expect(ad("EBM:02302")!.criteria[0]!.score).toBe(0);
  });
  it("sex list", () => {
    const L = "Urethrozystoskopie durchgeführt, unauffälliger Befund.";
    const m = run(L, "na", "EBM", P(60, "w"), "2026-10-12T10:00");
    const it = m("EBM:26310");
    if (it) expect(it.state).toBe("nicht_belegt");
    const s = run("Schwangerschaftstest (Urin) durchgeführt: negativ.", "na", "EBM", P(30, "m"), "2026-10-12T10:00");
    const st = s("EBM:32132");
    if (st) expect(st.notes.join(" ")).toMatch(/Geschlecht/);
  });
  it("letter suggestion", () => {
    expect(suggestPatient("67-jährige Patientin mit Dyspnoe")).toEqual({ age: 67, sex: "w" });
    expect(suggestPatient("Herr M., 54 J., Thoraxschmerz")).toEqual({ age: 54, sex: "m" });
  });
});
