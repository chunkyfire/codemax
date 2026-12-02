import { describe, expect, it } from "vitest";
import { isVisibleResult, isMatchingResult, compareResultPrices, groupMatchingResults, compactReviewHint } from "@/lib/result-display";
import { feeEuro } from "@/lib/fees";
import type { ResultItem } from "@/lib/workbench";

describe("result display threshold", () => {
  it("hides Jev evidence below 50%, including values rounded to 50%", () => {
    for (const score of [0, 0.12, 0.49, 0.499]) {
      expect(isVisibleResult({ scoreSource: "jev", score })).toBe(false);
    }
  });
  it("keeps evidence at or above 50%", () => {
    for (const score of [0.5, 0.94, 1]) {
      expect(isVisibleResult({ scoreSource: "jev", score })).toBe(true);
    }
  });
  it("does not invent scores for missing evidence or an outage fallback", () => {
    expect(isVisibleResult({ scoreSource: "none", score: null })).toBe(true);
    expect(isVisibleResult({ scoreSource: "jev", score: null })).toBe(true);
    expect(isVisibleResult({ scoreSource: "fallback", score: 0 })).toBe(true);
  });
});

function item(id: string, conflicts: string[] = [], count = 1): ResultItem {
  return { id, code: id.split(":")[1] ?? id, system: "EBM", title: "Test", label: "Test", state: "kontext",
    evidence: null, score: 0.97, scoreSource: "jev", notes: [], info: [], open: [], criteria: [], conflicts,
    selectable: false, preselect: false, count, provider: "own", priority: false,
    evidenceNote: null, why: [], blocked: false, sourceUrl: "", sourceLocation: null,
    positions: [], ruleNotes: [], checked: false, euro: null };
}

describe("compact alternatives", () => {
  it("groups pairwise conflicts without changing eligibility", () => {
    const rows = [item("EBM:02100", ["EBM:02101"]), item("EBM:02101", ["EBM:02100"])];
    const group = groupMatchingResults(rows)[0];
    expect(group?.label).toBe("Infusion");
    expect(group?.items).toHaveLength(2);
    expect(group?.items.every((it) => !it.selectable)).toBe(true);
    expect(rows.every((it) => !it.preselect)).toBe(true);
  });
  it("does not turn a chain of overlaps into a global single choice", () => {
    const rows = [item("EBM:02300", ["EBM:02301"]), item("EBM:02301", ["EBM:02300", "EBM:02302"]), item("EBM:02302", ["EBM:02301"])];
    expect(groupMatchingResults(rows)).toHaveLength(3);
  });
  it("keeps surcharge and base separate", () => {
    const groups = groupMatchingResults([item("EBM:01210", ["EBM:01212"]), item("EBM:01212", ["EBM:01210"]), item("EBM:01223")]);
    expect(groups).toHaveLength(2);
    expect(groups.find((g) => g.key === "EBM:01223")?.items).toHaveLength(1);
  });
  it("sorts by maximum displayed member, not the sum; unknown fees last", () => {
    const rows = [item("EBM:02100", ["EBM:02101"]), item("EBM:02101", ["EBM:02100"]), item("GOAE:410", [], 2), item("EBM:unknown")];
    const groups = groupMatchingResults(rows, null);
    expect(groups.at(-1)?.key).toBe("EBM:unknown");
    expect(groups[0]?.key).toBe("GOAE:410");
    for (let i = 1; i < groups.length; i++) {
      const a = groups[i - 1]?.items[0], b = groups[i]?.items[0];
      if (a && b) expect(compareResultPrices(a, b)).toBeLessThanOrEqual(0);
    }
    expect(feeEuro("EBM:03000", 1, null)?.min).not.toBe(feeEuro("EBM:03000", 1, null)?.max);
  });
  it("hides only repeated global warnings, not local blocking reasons", () => {
    const row = item("EBM:01210");
    row.notes = ["Katalogstand prüfen", "Kontakt noch unklar"];
    expect(compactReviewHint(row, ["Leistungsdatum außerhalb Katalogstand"])).toBe("Kontakt noch unklar");
  });
});

describe("unified matching results", () => {
  it("keeps both priority and other own matches, including unselectable review matches", () => {
    const rows = [
      { provider: "own" as const, state: "belegt" as const, priority: true, selectable: true },
      { provider: "own" as const, state: "kontext" as const, priority: false, selectable: false },
    ];
    expect(rows.filter(isMatchingResult)).toEqual(rows);
    expect(rows[1]?.selectable).toBe(false);
  });
  it("keeps nonmatching, included, profile-blocked and external results out of the main list", () => {
    for (const state of ["nicht_belegt", "enthalten", "profil", "extern"] as const) {
      expect(isMatchingResult({ provider: "own", state })).toBe(false);
    }
    expect(isMatchingResult({ provider: "synlab", state: "kontext" })).toBe(false);
    expect(isMatchingResult({ provider: "radiology", state: "belegt" })).toBe(false);
  });
  it("orders mixed origins by displayed price rather than priority or score", () => {
    const rows = [
      { id: "GOAE:250", count: 1, priority: true, score: 1 },
      { id: "GOAE:410", count: 1, priority: false, score: 0.5 },
      { id: "GOAE:7", count: 1, priority: false, score: 0.8 },
    ].sort(compareResultPrices);
    expect(rows.map((r) => r.id)).toEqual(["GOAE:410", "GOAE:7", "GOAE:250"]);
  });
  it("sorts repetitions using their displayed total value", () => {
    const rows = [{ id: "GOAE:410", count: 1 }, { id: "GOAE:420", count: 3 }].sort(compareResultPrices);
    expect(rows.map((r) => r.id)).toEqual(["GOAE:420", "GOAE:410"]);
    const first = rows[0];
    const second = rows[1];
    if (!first || !second) throw new Error("Expected two rows");
    expect(feeEuro(first.id, first.count)?.max).toBeGreaterThan(feeEuro(second.id, second.count)?.max ?? 0);
  });
  it("places missing prices last and breaks ties consistently", () => {
    expect(feeEuro("EBM:missing")).toBeNull();
    const rows = [{ id: "EBM:missing", count: 1 }, { id: "GOAE:250", count: 1 }].sort(compareResultPrices);
    expect(rows[1]?.id).toBe("EBM:missing");
    expect(compareResultPrices({ id: "EBM:a", count: 1 }, { id: "EBM:b", count: 1 })).toBeLessThan(0);
  });
});
import { recommendedInGroup } from "@/lib/result-display";
describe("recommended alternative", () => {
  it("prefers fulfilled over open, then higher price; never unselectable", () => {
    const a = item("EBM:02100", ["EBM:02101"]); a.selectable = true; a.state = "belegt";
    const b = item("EBM:02101", ["EBM:02100"]); b.selectable = true;
    b.criteria = [{ text: "x", ok: false, score: 0.2 } as never];
    expect(recommendedInGroup([b, a])?.id).toBe("EBM:02100");
    b.criteria = []; b.state = "belegt";
    expect(recommendedInGroup([a, b])?.id).toBe(compareResultPrices(a, b) <= 0 ? "EBM:02100" : "EBM:02101");
    a.selectable = false; b.blocked = true;
    expect(recommendedInGroup([a, b])).toBeNull();
  });
});

import { jevPercent } from "@/lib/result-display";
describe("jevPercent", () => {
  it("rounds Jev score to whole percent", () => { expect(jevPercent({ scoreSource: "jev", score: 0.936 } as never)).toBe(94); });
  it("shows nothing for fallback or missing score", () => {
    expect(jevPercent({ scoreSource: "fallback", score: 0.9 } as never)).toBeNull();
    expect(jevPercent({ scoreSource: "jev", score: null } as never)).toBeNull();
  });
});

import { manualSelectable, isNotBillable } from "@/lib/result-display";
import { hasRapidTest, providerOf } from "@/lib/workbench";
describe("Jev-Schwelle und manuelle Auswahl", () => {
  it("Schwelle 0,8 blendet 0,75 aus, nicht ausgewählt/ohne Wert", () => {
    expect(isVisibleResult({ scoreSource: "jev", score: 0.75 } as never, 0.8)).toBe(false);
    expect(isVisibleResult({ scoreSource: "jev", score: 0.75 } as never, 0.8, true)).toBe(true);
    expect(isVisibleResult({ scoreSource: "none", score: null } as never, 0.9)).toBe(true);
  });
  it("schwach belegte eigene Ziffer manuell wählbar, Profilsperre nicht", () => {
    expect(manualSelectable({ provider: "own", state: "nicht_belegt", blocked: false, selectable: false } as never)).toBe(true);
    expect(isNotBillable({ provider: "own", state: "profil", blocked: false, selectable: false } as never)).toBe(true);
    expect(manualSelectable({ provider: "synlab", state: "kontext", blocked: false, selectable: false } as never)).toBe(false);
  });
  it("Schnelltest vs. PCR", () => {
    expect(hasRapidTest("Influenza-Schnelltest positiv.", "EBM:32786")).toBe(true);
    expect(hasRapidTest("Influenza-PCR positiv.", "EBM:32786")).toBe(false);
  });
  it("CRP ist SynLab, Schnelltests eigen", () => {
    expect(providerOf({ id: "EBM:32128", system: "EBM", code: "32128", module: "Labor", stub: null } as never, "own")).toBe("synlab");
    expect(providerOf({ id: "EBM:32786", system: "EBM", code: "32786", module: "Labor", stub: null } as never, "own")).toBe("own");
  });
});

import { isShownResult } from "@/lib/result-display";
describe("nur abrechenbare Ziffern sichtbar", () => {
  const base = { provider: "own", state: "kontext", blocked: false, selectable: false, notes: [] as string[] };
  it("blendet zeitlich ausgeschlossene, gesperrte und externe Ziffern aus", () => {
    expect(isShownResult({ ...base, notes: ["Zeitbedingung nicht erfüllt: werktags 07–19 Uhr"] } as never)).toBe(false);
    expect(isShownResult({ ...base, state: "profil" } as never)).toBe(false);
    expect(isShownResult({ ...base, provider: "synlab" } as never)).toBe(false);
    expect(isShownResult(base as never)).toBe(true);
  });
});
