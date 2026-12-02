import { describe, expect, it } from "vitest";
import { normalizeBilling, pilotMetrics, compareCase, pilotCsv, deviationsByCode, type PilotCase } from "@/lib/pilot";

const E = (s: string) => normalizeBilling(s, "EBM");
describe("normalizeBilling", () => {
  it("EBM house format", () => {
    expect(E("E01210, E01223\nE13256").ids).toEqual(["EBM:01210", "EBM:01223", "EBM:13256"]);
    expect(E("03003").ids).toEqual(["EBM:03000"]);
    const k = E("03040 32001");
    expect(k.ids).toEqual([]);
    expect(k.ignored).toEqual(["03040", "32001"]);
    expect(E("89111A").ids).toEqual(["SNR:89111A"]);
  });
  it("counts", () => {
    expect(E("2x02300").ids).toEqual(["EBM:02300", "EBM:02300"]);
    expect(E("02300 x2").ids).toEqual(["EBM:02300", "EBM:02300"]);
    expect(E("02300x2; 02300 ×2").ids).toHaveLength(4);
  });
  it("GOÄ factors removed", () => {
    expect(normalizeBilling("1, 5, 250, A, 420x3, 410 *2,3", "GOAE").ids).toEqual([
      "GOAE:1", "GOAE:5", "GOAE:250", "GOAE:A", "GOAE:420", "GOAE:420", "GOAE:420", "GOAE:410",
    ]);
    expect(normalizeBilling("5 2,3; 250a (1,8) k1", "GOAE").ids).toEqual(["GOAE:5", "GOAE:250a", "GOAE:K1"]);
  });
});

const C = (id: string, V: string[], I: string[], review: PilotCase["review"]): PilotCase => ({
  id, setting: "na", system: "EBM", age: null,
  V: V.map((c) => `EBM:${c}`), S: V.map((c) => `EBM:${c}`), E: V.map((c) => `EBM:${c}`), I: I.map((c) => `EBM:${c}`),
  review: Object.fromEntries(Object.entries(review).map(([k, v]) => [`EBM:${k}`, v])), independent: true,
});
const FIX = [
  C("1", ["01210", "01223", "13256"], ["01210", "13256"], { "01223": "berechtigt" }),
  C("2", ["01212", "02301"], ["01212", "02301", "33042"], { "33042": "berechtigt" }),
  C("3", ["01210", "09329"], ["01210", "02300", "09329"], { "02300": "unberechtigt" }),
];

describe("pilotMetrics fixture", () => {
  const m = pilotMetrics(FIX);
  it("raw comparison", () => {
    expect([m.both, m.nApp, m.nIst]).toEqual([6, 7, 8]);
    expect(m.precision!.toFixed(3)).toBe("0.857");
    expect(m.recall).toBe(0.75);
    expect(m.f1!.toFixed(2)).toBe("0.80");
    expect(m.exact).toBe(0);
    expect(m.euroApp).toBe(137.46);
    expect(m.euroIst).toBe(148.03);
    expect(m.euroDiff).toBe(-10.57);
    expect(m.recallCI!.map((x) => (x * 100).toFixed(1))).toEqual(["40.9", "92.9"]);
    expect(m.precisionCI!.map((x) => (x * 100).toFixed(1))).toEqual(["48.7", "97.4"]);
  });
  it("resolved truth", () => {
    const r = m.resolved;
    expect(r.cases).toBe(3);
    expect(r.T).toBe(8);
    expect(r.appPrecision).toBe(1);
    expect(r.appRecall).toBe(0.875);
    expect(r.billPrecision).toBe(0.875);
    expect(r.billRecall).toBe(0.875);
    expect(r.potential).toBe(16.31);
    expect(r.potentialAvg).toBe(5.44);
    expect(r.gaps).toBe(18.22);
    expect(r.misbilled).toBe(8.66);
  });
  it("open review excludes a case from the resolved metrics", () => {
    const open = [{ ...FIX[0]!, review: {} }, FIX[1]!];
    expect(compareCase(open[0]!).resolved).toBe(false);
    expect(pilotMetrics(open).resolved.cases).toBe(1);
  });
  it("by code and CSV", () => {
    expect(deviationsByCode(FIX)[0]).toEqual({ id: "EBM:33042", app: 0, ist: 1, euro: -18.22 });
    const csv = pilotCsv(FIX, () => "x");
    expect(csv.startsWith("\uFEFFcase_id;")).toBe(true);
    expect(csv).toContain("1;;;Notaufnahme;EBM;;;nein;01223;x;1;1;0;berechtigt;16,31;ja;;");
  });
});
