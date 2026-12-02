import { describe, expect, it } from "vitest";
import prio from "@/data/priority-catalog.json";
import { ENTRIES, derivedIds, priorityIds, buildQuestions } from "@/lib/workbench";

const P = prio as any;
describe("priority method corrections overlay", () => {
  it("keeps 64 original positions and 62 original targets; literal cells untouched", () => {
    expect(P.original_positions).toHaveLength(64);
    expect(P.check_targets).toHaveLength(62);
    const r8 = P.original_positions.find((p: any) => p.id === "original-t1-r8");
    expect(r8.literal_original_cells.join(" ")).toMatch(/Teststreifen|Urin/i);
    expect(r8.current_labels[0]).toMatch(/kein Urin-Harnstreifentest/);
  });
  it("coverage stays 20/42; 32033 is one derived alternative, not original", () => {
    expect(priorityIds("EBM")).toHaveLength(20);
    expect(priorityIds("GOAE")).toHaveLength(42);
    expect(derivedIds("EBM")).toEqual(["EBM:32033"]);
    expect(priorityIds("EBM")).not.toContain("EBM:32033");
    expect(ENTRIES.get("EBM:32033")!.priority).toBe(false);
  });
  it("32030 is not a urine strip and carries the urine-strip exclusion question", () => {
    const e = ENTRIES.get("EBM:32030")!;
    expect(e.label).not.toMatch(/^Urin/);
    expect(e.guardQs.map((q) => q.id)).toContain("EBM_32030_priority_excluded_urine_strip_performed");
  });
  it("ultrasound targets require organ image + patient-assigned documentation", () => {
    for (const c of ["33012", "33042", "33076"]) {
      const ids = ENTRIES.get(`EBM:${c}`)!.qs.map((q) => q.id);
      expect(ids).toContain(`EBM_${c}_priority_patient_assigned_image_documentation`);
    }
  });
  it("GOÄ 200/420 inclusion guards are asked as Jev questions", () => {
    const e200 = ENTRIES.get("GOAE:200")!;
    const { questions, map } = buildQuestions([{ entry: e200, why: [], excerpt: null } as any]);
    const k = map[0]!.criteria.get("GOAE_200_priority_wound_dressing_part_of_same_other_service");
    expect(questions.some((q) => q.key === k)).toBe(true);
    expect(ENTRIES.get("GOAE:420")!.guardQs.map((q) => q.id)).toContain(
      "GOAE_420_priority_incidental_neighbor_organ_only",
    );
  });
  it("410/420 require two planes; 375 single vaccination evidence", () => {
    expect(JSON.stringify(ENTRIES.get("GOAE:410")!.logic)).toMatch(/two_planes/);
    expect(JSON.stringify(ENTRIES.get("GOAE:420")!.logic)).toMatch(/two_planes/);
    expect(ENTRIES.get("GOAE:375")!.logic).toEqual({ evidence: "GOAE_375_priority_actual_im_or_sc_vaccination" });
  });
});
