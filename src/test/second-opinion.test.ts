import { describe, it, expect } from "vitest";
import { validate, SO_MODEL } from "@/lib/second-opinion.server";
import { summarizeSecondOpinion } from "@/lib/second-opinion";

const letter = "Platzwunde Stirn, 3 Einzelknopfnähte. Influenza-Schnelltest negativ. CRP 12 mg/l.";
const inp = { letter, setting: "na" as const, system: "EBM" as const, serviceAt: null, age: 84, sex: "m" as const, follow: false, shownIds: ["EBM:02301"] };

describe("Zweitmeinung – Serverprüfung", () => {
  it("erstellt neue Zweitmeinungen mit Gemini 3.8 Flash", () => {
    expect(SO_MODEL).toBe("google/gemini-3.8-flash");
    expect(validate({ verdicts: [], additional: [] }, inp).model).toBe("google/gemini-3.8-flash");
  });
  it("verwirft unbekannte, externe und nicht wörtlich belegte Zusatzziffern", () => {
    const out = validate({ verdicts: [], additional: [
      { code: "99999", reason: "x", quote: "Platzwunde" },
      { code: "32128", reason: "CRP", quote: "CRP 12 mg/l" },
      { code: "32786", reason: "Influenza", quote: "erfundenes Zitat" },
      { code: "32786", reason: "Influenza", quote: "Influenza-Schnelltest negativ" },
    ] }, inp);
    expect(out.additional.map((a) => a.id)).toEqual(["EBM:32786"]);
  });
  it("entfernt nicht wörtliche Zitate und ignoriert nicht angezeigte Ziffern", () => {
    const out = validate({ verdicts: [
      { id: "EBM:02301", verdict: "confirmed", alternative_code: null, reason: "ok", criteria: [{ text: "Naht", met: true, quote: "genäht mit Faden" }] },
      { id: "EBM:01210", verdict: "confirmed", alternative_code: null, reason: "x", criteria: [] },
    ], additional: [] }, inp);
    expect(out.verdicts).toHaveLength(1);
    expect(out.verdicts[0]!.criteria[0]).toMatchObject({ quote: null, met: false });
  });
  it("Abweichung ohne gültige Alternative zählt als nicht erfüllt; Zusammenfassung zählt", () => {
    const out = validate({ verdicts: [{ id: "EBM:02301", verdict: "deviation", alternative_code: "32128", reason: "x", criteria: [] }], additional: [] }, inp);
    expect(out.verdicts[0]!.verdict).toBe("not_met");
    expect(summarizeSecondOpinion({ ...out, createdAt: "" })).toEqual({ confirmed: 0, deviation: 0, not_met: 1, additional: 0 });
  });
});
