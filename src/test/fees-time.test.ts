import { describe, expect, it } from "vitest";
import { feeEuro, formatEuro, isHolidayNRW, parseServiceTime } from "@/lib/fees";
import { ENTRIES, evaluate, selectCandidates, type ResultItem } from "@/lib/workbench";

describe("Euro comparison values", () => {
  it("EBM from KBV 2026/Q4 euro column, GOÄ points × 5,82873 ct × Schwellenwert", () => {
    expect(feeEuro("EBM:02100")!.max).toBe(8.54);
    expect(feeEuro("EBM:01212")!.max).toBe(24.84);
    expect(feeEuro("GOAE:1")!.max).toBe(10.72); // 80 × 2,3
    expect(feeEuro("GOAE:420", 3)!.max).toBe(Math.round(80 * 0.0582873 * 2.3 * 3 * 100) / 100);
    expect(feeEuro("GOAE:3710")!.max).toBe(Math.round(90 * 0.0582873 * 1.15 * 100) / 100);
    expect(feeEuro("GOAE:A")!.max).toBe(4.08); // Zuschläge nur Einfachsatz
  });
  it("age-dependent 03000 shows a range; unknown values show —", () => {
    expect(formatEuro(feeEuro("EBM:03000"))).toMatch(/–/);
    expect(feeEuro("SNR:89111")).toBeNull();
    expect(formatEuro(null)).toBe("—");
  });
});

describe("service time", () => {
  it("NRW holidays incl. Easter-based dates", () => {
    expect(isHolidayNRW(2026, 4, 6)).toBe(true); // Ostermontag 2026
    expect(isHolidayNRW(2026, 6, 4)).toBe(true); // Fronleichnam 2026
    expect(isHolidayNRW(2026, 10, 14)).toBe(false);
  });
  it("01212 conditions: night, weekend, holiday, 24.12.", () => {
    expect(parseServiceTime("2026-10-14T10:00")!.emergencyII).toBe(false);
    expect(parseServiceTime("2026-10-14T19:30")!.emergencyII).toBe(true);
    expect(parseServiceTime("2026-10-17T10:00")!.emergencyII).toBe(true); // Samstag
    expect(parseServiceTime("2026-12-24T10:00")!.emergencyII).toBe(true);
    expect(parseServiceTime("2026-02-30T10:00")).toBeNull();
  });
});

const L =
  "SYNTHETISCH. Ambulante Notfallvorstellung wegen Thoraxschmerz. Anamnese und körperliche Untersuchung durchgeführt. Infusion mit NaCl 0,9 % i.v. gegeben.";
const allYes = { get: () => 0.97, source: "jev" as const };
function run(setting: "kv" | "na", serviceAt: string | null) {
  const c = selectCandidates(L, setting, "EBM");
  const map = c.map((_, i) => ({ performed: `p${i}`, criteria: new Map<string, string>() }));
  return evaluate(c, map, allYes, { setting, system: "EBM", letter: L, bgaOwner: "unknown", serviceAt }).items;
}
const by = (it: ResultItem[], id: string) => it.find((x) => x.id === id);

describe("time-based emergency fees and exclusions", () => {
  it("weekday daytime → 01212 not met; Saturday → 01210 not met", () => {
    const wd = run("na", "2026-10-14T10:00");
    expect(by(wd, "EBM:01212")!.state).toBe("nicht_belegt");
    expect(by(wd, "EBM:01210")!.state).not.toBe("nicht_belegt");
    const sa = run("na", "2026-10-17T10:00");
    expect(by(sa, "EBM:01210")!.state).toBe("nicht_belegt");
    expect(by(sa, "EBM:01212")!.state).not.toBe("nicht_belegt");
  });
  it("03000 and infusion are never preselected together; infusion is the lower-value alternative", () => {
    const kv = run("kv", "2026-10-14T10:00");
    const inf = by(kv, "EBM:02100");
    expect(!(inf?.preselect && by(kv, "EBM:03000")?.preselect)).toBe(true);
    if (inf?.selectable) expect(inf.notes.join(" ")).toMatch(/Alternative zu 03000/);
  });
  it("chapter 35 is never a candidate; original priorities 35100/35110 stay visible as profile-excluded", () => {
    const kv = run("kv", null);
    expect(kv.some((x) => x.code === "35140")).toBe(false);
    expect(by(kv, "EBM:35100")!.state).toBe("profil");
    expect(ENTRIES.has("EBM:35140")).toBe(true);
  });
  it("other quarter disables preselection and warns (EBM only)", () => {
    const c = selectCandidates(L, "na", "EBM");
    const map = c.map((_, i) => ({ performed: `p${i}`, criteria: new Map<string, string>() }));
    const r = evaluate(c, map, allYes, { setting: "na", system: "EBM", letter: L, bgaOwner: "unknown", serviceAt: "2025-08-17T10:00" });
    expect(r.warnings.some((w) => /3\/2025/.test(w.text))).toBe(true);
    expect(r.items.some((x) => x.preselect)).toBe(false);
  });
});
