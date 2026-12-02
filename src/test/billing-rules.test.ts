import { describe, expect, it } from "vitest";
import {
  applyRules,
  displayTitle,
  evalLogic,
  isNonPerformedQuote,
  isSpecialLab,
  parseServiceDate,
  profileExcluded,
  type Draft,
  type RuleContext,
} from "@/lib/billing-rules";
import { extractText, ImportCancelled } from "@/lib/extract";

const d = (code: string, title: string, quote: string): Draft => ({
  code,
  title,
  quote,
  reason: "r",
  notes: [],
  sure: true,
  count: 1,
});
const ctx = (letter: string, o: Partial<RuleContext> = {}): RuleContext => ({
  setting: "kv",
  system: "EBM",
  letter,
  serviceDateQuote: null,
  admission: "none",
  catalogQuarter: { year: 2026, q: 4 },
  ...o,
});

describe("CRP method distinction", () => {
  const letter = "Im Praxislabor CRP quantitativ: 48 mg/l.";
  it("numeric CRP keeps only quantitative 32460", () => {
    const r = applyRules(
      [
        d("32128", "C-reaktives Protein", "CRP quantitativ: 48 mg/l"),
        d("32460", "C-reaktives Protein (CRP)", "CRP quantitativ: 48 mg/l"),
      ],
      ctx(letter, { setting: "na" }),
    );
    expect(r.drafts.map((x) => x.code)).toEqual(["32460"]);
    expect(r.drafts[0]!.sure).toBe(false);
  });
  it("non-numeric CRP keeps only 32128", () => {
    const l = "CRP-Schnelltest positiv.";
    const r = applyRules(
      [
        d("32128", "C-reaktives Protein", "CRP-Schnelltest positiv"),
        d("32460", "C-reaktives Protein (CRP)", "CRP-Schnelltest positiv"),
      ],
      ctx(l),
    );
    expect(r.drafts.map((x) => x.code)).toEqual(["32128"]);
  });
});

describe("BGA printout", () => {
  const letter =
    "Befund:\nBGA-Ausdruck: pH 7,41, pCO2 39 mmHg, pO2 82 mmHg, Natrium 138 mmol/l, COHb 1,2 %, Lactat 1,4 mmol/l.\nKreatinin im eigenen Labor 0,9 mg/dl.";
  it("drops Na/COHb/Lactat derived from BGA, keeps independent lab", () => {
    const r = applyRules(
      [
        d("32247", "Bestimmung der Blutgase und des Säure-Basen-Status", "pH 7,41, pCO2 39 mmHg, pO2 82 mmHg"),
        d("32083", "Natrium", "Natrium 138 mmol/l"),
        d("32251", "Carboxyhämoglobin", "COHb 1,2 %"),
        d("32232", "Lactat", "Lactat 1,4 mmol/l"),
        d("32067", "Kreatinin, enzymatisch", "Kreatinin im eigenen Labor 0,9 mg/dl"),
      ],
      ctx(letter, { setting: "na" }),
    );
    expect(r.drafts.map((x) => x.code)).toEqual(["32247", "32067"]);
    expect(r.drafts.every((x) => !x.sure)).toBe(true); // lab never preselected
    expect(r.warnings.filter((w) => /eigenen Labor/.test(w.text))).toHaveLength(1);
  });
  it("13256 and 32247 are never both proposed", () => {
    const r = applyRules(
      [
        d("13256", "Bestimmung des Säurebasenhaushalts und Blutgasanalyse", "pH 7,41"),
        d("32247", "Blutgase", "pH 7,41"),
      ],
      ctx(letter, { setting: "na" }),
    );
    expect(r.drafts.map((x) => x.code)).toEqual(["13256"]);
  });
});

describe("GP profile inclusion", () => {
  const e = (code: string, title = "x") => ({ code, system: "EBM", title });
  it("excludes 01601, 13256, 03320, 02100/02101 and base fees in KV-EBM", () => {
    for (const c of ["01601", "13256", "03320", "02100", "02101"])
      expect(profileExcluded(e(c), "kv", "EBM")).toBeTruthy();
    expect(profileExcluded(e("03000", "Versichertenpauschale"), "kv", "EBM")).toBeTruthy();
    expect(profileExcluded(e("02301"), "kv", "EBM")).toBeNull();
  });
  it("Notaufnahme excludes chapters 03/04 but keeps 13256 and 01601 possible", () => {
    expect(profileExcluded(e("03000"), "na", "EBM")).toBeTruthy();
    expect(profileExcluded(e("13256"), "na", "EBM")).toBeNull();
  });
  it("never touches GOÄ", () =>
    expect(profileExcluded({ code: "1", system: "GOAE", title: "x" }, "kv", "GOAE")).toBeNull());
  it("32.3 boundary", () => {
    expect(isSpecialLab("32152")).toBe(false);
    expect(isSpecialLab("32460")).toBe(true);
    expect(isSpecialLab("32881")).toBe(false);
  });
});

describe("planned / negated procedures", () => {
  it.each([
    "Eine elektive Kardioversion ist für Dezember geplant",
    "Eine Gastroskopie wird ambulant empfohlen",
    "Ein CT wurde nicht durchgeführt",
    "Z. n. Kardioversion 2019",
  ])("%s is not performed", (q) => expect(isNonPerformedQuote(q)).toBe(true));
  it.each([
    "Elektrische Kardioversion mit 150 J erfolgreich durchgeführt",
    "Leber, Gallenblase, Milz und beide Nieren wurden sonographisch untersucht",
  ])("%s is performed", (q) => expect(isNonPerformedQuote(q)).toBe(false));
  it("drops planned drafts", () => {
    const l = "Eine elektive Kardioversion ist für Dezember geplant.";
    expect(
      applyRules([d("13545", "Kardioversion", "Eine elektive Kardioversion ist für Dezember geplant")], ctx(l)).drafts,
    ).toHaveLength(0);
  });
});

describe("all/any logic", () => {
  const vals: Record<string, number> = { a: 0.95, b: 0.1, c: 0.2 };
  const v = (id: string) => vals[id];
  const t = (id: string) => `open ${id}`;
  it("any succeeds with one alternative and shows no other open items", () =>
    expect(evalLogic({ any: [{ evidence: "a" }, { evidence: "b" }] }, v, t, 0.9)).toEqual({
      ok: true,
      open: [],
    }));
  it("all requires every branch", () =>
    expect(evalLogic({ all: [{ evidence: "a" }, { evidence: "b" }] }, v, t, 0.9)).toEqual({
      ok: false,
      open: ["open b"],
    }));
  it("nested all(any, evidence)", () =>
    expect(
      evalLogic({ all: [{ any: [{ evidence: "b" }, { evidence: "a" }] }, { evidence: "c" }] }, v, t, 0.9).open,
    ).toEqual(["open c"]));
  it("null tree is never auto-satisfied", () => expect(evalLogic(null, v, t, 0.9).ok).toBe(false));
  it("many failed alternatives collapse to one hint", () =>
    expect(evalLogic({ any: [{ evidence: "b" }, { evidence: "c" }, { evidence: "x" }] }, v, t, 0.9).open).toHaveLength(
      1,
    ));
});

describe("context", () => {
  it("historical service date warns and unselects", () => {
    const l = "Vorstellung am 12.08.2025 in der Praxis.";
    const r = applyRules(
      [d("02301", "Kleinchirurgischer Eingriff II", "in der Praxis")],
      ctx(l, { serviceDateQuote: "Vorstellung am 12.08.2025" }),
    );
    expect(r.warnings.some((w) => /3\/2025/.test(w.text))).toBe(true);
    expect(r.drafts[0]!.sure).toBe(false);
  });
  it("date quote must be verbatim", () =>
    expect(parseServiceDate("Vorstellung am 1.1.2026", "am 12.08.2025")).toBeNull());
  it("confirmed admission blocks ED suggestions, not KV", () => {
    const l = "Zentrale Notaufnahme. Stationäre Aufnahme erfolgt.";
    expect(
      applyRules(
        [d("02301", "x", "Notaufnahme")],
        ctx(l, { setting: "na", admission: "confirmed", admissionQuote: "Stationäre Aufnahme erfolgt" }),
      ).drafts[0]!.blocked,
    ).toBe(true);
    const kv = applyRules(
      [d("02301", "x", "Notaufnahme")],
      ctx(l, { setting: "kv", admission: "confirmed", admissionQuote: "Stationäre Aufnahme erfolgt" }),
    );
    expect(kv.drafts[0]!.blocked).toBeFalsy();
    expect(kv.warnings.some((w) => /Krankenhaus/.test(w.text))).toBe(true);
  });
  it("display title shortens without renaming", () => {
    expect(displayTitle("Kreatinin (Jaffé-Methode)")).toBe("Kreatinin");
    expect(displayTitle("Harnstoff")).toBe("Harnstoff");
  });
});

const txt = (body: string) =>
  ({
    name: "a.txt",
    type: "text/plain",
    size: body.length,
    text: async () => body,
  }) as unknown as File;
describe("file import cancellation", () => {
  it("aborted import throws ImportCancelled and never returns text", async () => {
    const ac = new AbortController();
    ac.abort();
    await expect(extractText(txt("Synthetischer Brief mit genug Text"), { signal: ac.signal })).rejects.toBeInstanceOf(
      ImportCancelled,
    );
  });
  it("binary TXT is rejected", async () => {
    await expect(extractText(txt("ab\u0000cd"))).rejects.toThrow(/keine lesbare/);
  });
});

import catalog from "@/data/catalog.compact.json";
import { gpAllowed, profileExcluded as pex, applyRules as ar } from "@/lib/billing-rules";

describe("GP allowlist pool", () => {
  const ebm = (
    catalog as { entries: { code: string; system: string; title?: string; label?: string }[] }
  ).entries.filter((e) => e.system === "EBM");
  it("audited 645 pool plus practice override 32247, minus never-performed chapter 35 = 536", () => {
    expect(ebm.filter((e) => gpAllowed(e.code)).length).toBe(536);
    expect(gpAllowed("32247")).toBe(true);
    expect(gpAllowed("35140")).toBe(false);
  });
  it("excludes 13256/32460/01601/35140, keeps 33042 and own BGA 32247", () => {
    for (const c of ["13256", "32460", "01601", "01600", "02400", "35140"])
      expect(pex({ code: c, system: "EBM", title: "x" }, "kv", "EBM")).not.toBeNull();
    expect(pex({ code: "33042", system: "EBM", title: "Sonographie" }, "kv", "EBM")).toBeNull();
    expect(pex({ code: "32247", system: "EBM", title: "x" }, "na", "EBM")).toBeNull();
  });
  it("drops returned out-of-pool codes and adds qualification caveat", () => {
    const l = "Sonographie des Abdomens im B-Mode.\nBGA abgenommen.";
    const r = ar(
      [d("33042", "Sonographie", "Sonographie des Abdomens im B-Mode."), d("13256", "BGA", "BGA abgenommen.")],
      ctx(l),
    );
    expect(r.drafts.map((x) => x.code)).toEqual(["33042"]);
    expect(r.drafts[0]!.notes.join(" ")).toMatch(/Präambel 3.1 Nr. 5/);
  });
  it("numeric CRP never yields 32128 in GP profile", () => {
    const l = "Labor: CRP 48 mg/l.";
    const r = ar([d("32128", "CRP", "CRP 48 mg/l")], ctx(l));
    expect(r.drafts.find((x) => x.code === "32128")).toBeUndefined();
    expect(r.warnings.map((w) => w.text).join(" ")).toMatch(/nicht durch 32128 ersetzt/);
  });
});

describe("urine strip", () => {
  it("never keeps 32030 for Urinstix", () => {
    const l = "Urinstix durchgeführt.";
    expect(ar([d("32030", "Orientierende Untersuchung", "Urinstix durchgeführt.")], ctx(l)).drafts).toHaveLength(0);
  });
  it("32033 sure-eligible with ≥5 params, review when unspecified", () => {
    const l5 = "Urinstix: Eiweiß neg., Glukose neg., Leukozyten +, Nitrit pos., Erythrozyten neg., pH 6.";
    const a = ar([d("32033", "Harnstreifentest", "Urinstix")], ctx(l5)).drafts[0]!;
    expect(a.notes.join(" ")).not.toMatch(/Mindestens 5/);
    const b = ar([d("32033", "Harnstreifentest", "Urinstix unauffällig.")], ctx("Urinstix unauffällig.")).drafts[0]!;
    expect(b.sure).toBe(false);
    expect(b.notes.join(" ")).toMatch(/Mindestens 5/);
  });
});

import { verifiedAdmission, crpMethod } from "@/lib/billing-rules";

describe("CRP method requires positive evidence (EBM)", () => {
  const both = (q: string) => [d("32128", "CRP", q), d("32460", "CRP", q)];
  it("unknown method suppresses both with one notice", () => {
    const l = "CRP bestimmt.";
    const r = ar(both("CRP bestimmt."), ctx(l, { setting: "na" }));
    expect(r.drafts).toHaveLength(0);
    expect(r.warnings.filter((w) => /CRP: Methode/.test(w.text))).toHaveLength(1);
  });
  it("explicit semiquantitative keeps only 32128", () => {
    const l = "CRP semiquantitativ positiv.";
    expect(ar(both("CRP semiquantitativ positiv."), ctx(l, { setting: "na" })).drafts.map((x) => x.code)).toEqual([
      "32128",
    ]);
  });
  it("'quantitatives CRP' without unit keeps only 32460, even if 32128 is the only match", () => {
    const l = "Quantitatives CRP bestimmt.";
    expect(ar(both("Quantitatives CRP bestimmt."), ctx(l, { setting: "na" })).drafts.map((x) => x.code)).toEqual([
      "32460",
    ]);
    expect(ar([d("32128", "CRP", "Quantitatives CRP bestimmt.")], ctx(l, { setting: "na" })).drafts).toHaveLength(0);
    expect(crpMethod("CRP 12 mg/l")).toBe("quant");
  });
  it("GOÄ is untouched by the EBM method rule", () => {
    const l = "CRP bestimmt.";
    expect(ar([d("3524", "CRP", "CRP bestimmt.")], ctx(l, { system: "GOAE" })).drafts).toHaveLength(1);
  });
});

describe("multi-line BGA block", () => {
  const l = [
    "Blutgasanalyse (venös):",
    "pH 7,38",
    "pCO2 41 mmHg",
    "pO2 38 mmHg",
    "Natrium 138 mmol/l",
    "COHb 1,2 %",
    "Lactat 2,1 mmol/l",
    "",
    "Klinische Chemie (Serum):",
    "Natrium 139 mmol/l",
  ].join("\n");
  it("drops lactate 6 lines below heading, keeps labelled serum sodium", () => {
    const r = ar(
      [d("32232", "Lactat", "Lactat 2,1 mmol/l"), d("32083", "Natrium", "Natrium 139 mmol/l")],
      ctx(l, { setting: "na" }),
    );
    expect(r.drafts.map((x) => x.code)).toEqual(["32083"]);
  });
});

describe("facility / admission", () => {
  it("negative admission phrase in GP letter gives no hospital warning", () => {
    const l = "Hausarztpraxis Dr. Muster\nAmbulante Entlassung. Keine stationäre Aufnahme.";
    const r = ar([], ctx(l, { setting: "kv" }));
    expect(r.warnings.some((w) => /Krankenhaus/.test(w.text))).toBe(false);
  });
  it("confirmed needs verified quote", () => {
    const l = "Der Patient wurde stationär aufgenommen.";
    expect(verifiedAdmission(l, "confirmed", "wurde stationär aufgenommen")).toBe("confirmed");
    expect(verifiedAdmission(l, "confirmed", null)).toBe("unclear");
    expect(
      verifiedAdmission("Keine stationäre Aufnahme erfolgt.", "confirmed", "Keine stationäre Aufnahme erfolgt"),
    ).toBe("unclear");
  });
  it("blocks only Notaufnahme + EBM, never GOÄ", () => {
    const l = "Patient wurde stationär aufgenommen.";
    const q = "wurde stationär aufgenommen";
    const e = ar(
      [d("02301", "Wunde", "Patient")],
      ctx(l, { setting: "na", admission: "confirmed", admissionQuote: q }),
    );
    expect(e.drafts[0]!.blocked).toBe(true);
    const g = ar(
      [d("2001", "Wunde", "Patient")],
      ctx(l, { setting: "na", system: "GOAE", admission: "confirmed", admissionQuote: q }),
    );
    expect(g.drafts[0]!.blocked).toBeFalsy();
  });
});

describe("service dates", () => {
  it("ISO past visit date warns historical", () => {
    const l = "Vorstellung am 2025-08-17.";
    expect(parseServiceDate(l, "Vorstellung am 2025-08-17")).toMatchObject({ year: 2025, q: 3 });
    const r = ar([], ctx(l, { serviceDateQuote: "Vorstellung am 2025-08-17" }));
    expect(r.warnings.some((w) => /3\/2025/.test(w.text))).toBe(true);
  });
  it("invalid calendar dates are rejected", () => {
    expect(parseServiceDate("am 31.02.2026", "am 31.02.2026")).toBeNull();
    expect(parseServiceDate("am 2026-13-01", "am 2026-13-01")).toBeNull();
  });
});

describe("SNR in GP profile", () => {
  it("regional SNR kept manual with regional note; not GP-filtered", () => {
    expect(pex({ code: "99999X", system: "SNR", title: "Regional" }, "kv", "EBM")).toBeNull();
    const s = { ...d("99999X", "Regional", "Leistung erfolgt."), system: "SNR" };
    const r = ar([s], ctx("Leistung erfolgt."));
    expect(r.drafts[0]!.sure).toBe(false);
    expect(r.drafts[0]!.notes.join(" ")).toMatch(/Regionale Sondernummer/);
  });
});

describe("mixed quotes", () => {
  it("performed wound care with unrelated recommendation is kept for review", () => {
    const q = "Wundversorgung erfolgte mit drei Einzelknopfnähten, Tetanus empfohlen";
    expect(isNonPerformedQuote(q)).toBe(false);
    const r = ar([d("02301", "Wunde", q)], ctx(q + "."));
    expect(r.drafts).toHaveLength(1);
    expect(r.drafts[0]!.sure).toBe(false);
  });
  it("fully negated quote still dropped", () => {
    expect(isNonPerformedQuote("Sonographie und CT wurden nicht durchgeführt")).toBe(true);
  });
});

describe("im Verlauf", () => {
  it("performed sonography 'im Verlauf' is kept", () => {
    const q = "Im Verlauf wurde eine Sonographie durchgeführt";
    expect(isNonPerformedQuote(q)).toBe(false);
    const r = ar([d("33042", "Sonographie", q)], ctx(q + ". Physiotherapie empfohlen."));
    expect(r.drafts).toHaveLength(1);
  });
});

describe("CRP method parsing is CRP-anchored", () => {
  it("other analyte units do not count", () => {
    expect(crpMethod("Kreatinin 1,1 mg/dl\nCRP qualitativ positiv")).toBe("qual");
    expect(crpMethod("Labor: Glukose 110 mg/dl; CRP bestimmt (Methode nicht dokumentiert)")).toBe("unknown");
  });
  it("explicit semiquantitative beats cutoff value; numeric CRP is quantitative", () => {
    expect(crpMethod("CRP semiquantitativ 10 mg/l")).toBe("qual");
    expect(crpMethod("CRP 0,42 mg/dl")).toBe("quant");
    expect(crpMethod("CRP quantitativ, Schnelltest qualitativ CRP")).toBe("both");
  });
  it("rules: qualitative CRP next to creatinine keeps 32128; numeric CRP drops 32128", () => {
    const l1 = "Kreatinin 1,1 mg/dl\nCRP qualitativ positiv";
    expect(
      ar([d("32128", "CRP", "CRP qualitativ positiv")], ctx(l1, { setting: "na" })).drafts.map((x) => x.code),
    ).toEqual(["32128"]);
    const l2 = "Labor: Glukose 110 mg/dl; CRP bestimmt (Methode nicht dokumentiert)";
    expect(
      ar([d("32128", "CRP", "CRP bestimmt"), d("32460", "CRP", "CRP bestimmt")], ctx(l2, { setting: "na" })).drafts,
    ).toHaveLength(0);
    const r = ar(
      [d("32128", "CRP", "CRP 0,42 mg/dl"), d("32460", "CRP", "CRP 0,42 mg/dl")],
      ctx("CRP 0,42 mg/dl", { setting: "na" }),
    );
    expect(r.drafts.map((x) => x.code)).toEqual(["32460"]);
    expect(r.drafts[0]!.sure).toBe(false);
  });
});

import {
  buildQuestions,
  conflictsOf,
  copyLines,
  derivedIds,
  ENTRIES,
  evaluate,
  priorityIds,
  selectCandidates,
  type EvalContext,
} from "@/lib/workbench";
import { isLab } from "@/lib/billing-rules";

// Independently invented letters and deterministic provider answers. These test
// rule behavior, not real Jev accuracy; no patient material or network calls.
const clinicalLetter = "Vorstellung am 08.10.2026 in einer ambulanten Praxis.";
type Positive = { performed?: number; criteria?: Record<string, number> } | true;
function audit(
  letter: string,
  positive: Record<string, Positive>,
  context: Partial<EvalContext> = {},
  excerpts: Record<string, string | null> = {},
) {
  const ctx: EvalContext = { letter, system: "GOAE", setting: "kv", bgaOwner: "unknown", ...context };
  const candidates = selectCandidates(letter, ctx.setting, ctx.system).map((c) =>
    Object.hasOwn(excerpts, c.entry.id) ? { ...c, excerpt: excerpts[c.entry.id]! } : c,
  );
  const { questions, map } = buildQuestions(candidates);
  const answers = new Map(questions.map((q) => [q.key, 0.01]));
  candidates.forEach((c, i) => {
    const p = positive[c.entry.id];
    if (!p) return;
    answers.set(map[i]!.performed, p === true ? 0.99 : (p.performed ?? 0.99));
    for (const q of c.entry.qs) {
      const key = map[i]!.criteria.get(q.id)!;
      answers.set(key, p === true ? 0.99 : (p.criteria?.[q.id] ?? 0.01));
    }
  });
  return evaluate(candidates, map, { get: (key) => answers.get(key), source: "jev" }, ctx);
}
const item = (r: ReturnType<typeof audit>, id: string) => {
  const found = r.items.find((i) => i.id === id);
  expect(found, `missing candidate ${id}`).toBeDefined();
  return found!;
};

describe("original catalogue coverage and corrected alternatives", () => {
  it.each([
    ["305", "LP durchgeführt; Liquor gewonnen."],
    ["307", "Thorakozentese durchgeführt."],
    ["311", "Sternalpunktion durchgeführt."],
    ["304", "Punktion der Augenhöhle durchgeführt."],
  ])("checks rare catalogue performance %s beyond curated priority anchors", (code, brief) => {
    const c = selectCandidates(`${clinicalLetter}\n${brief}`, "na", "GOAE").find((x) => x.entry.id === `GOAE:${code}`);
    expect(c).toBeDefined();
    expect(c!.why.some((why) => /Katalogbegriff/.test(why))).toBe(true);
    expect(c!.excerpt).toBeTruthy();
    expect(`${clinicalLetter}\n${brief}`).toContain(c!.excerpt!);
  });
  it.each(["kv", "na"] as const)("always checks 20 EBM/SNR and 42 GOÄ original targets in %s", (setting) => {
    expect(priorityIds("EBM")).toHaveLength(20);
    expect(priorityIds("GOAE")).toHaveLength(42);
    for (const system of ["EBM", "GOAE"] as const) {
      const selected = selectCandidates(clinicalLetter, setting, system);
      expect(
        selected
          .filter((c) => c.entry.priority)
          .map((c) => c.entry.id)
          .sort(),
      ).toEqual([...priorityIds(system)].sort());
      expect(new Set(selected.map((c) => c.entry.id)).size).toBe(selected.length);
      const { questions, map } = buildQuestions(selected);
      expect(map).toHaveLength(selected.length);
      expect(new Set(questions.map((q) => q.key)).size).toBe(questions.length);
    }
    expect(derivedIds("EBM")).toEqual(["EBM:32033"]);
    const corrected = selectCandidates(clinicalLetter, setting, "EBM").find((c) => c.entry.id === "EBM:32033");
    expect(corrected).toBeDefined();
    expect(corrected!.entry.priority).toBe(false);
    expect(corrected!.entry.qs.some((q) => /mindestens fünf/i.test(q.text))).toBe(true);
  });
  it("inactive ECG and contained report are never exportable", () => {
    const letter = `${clinicalLetter}\nEKG durchgeführt. Ausführlicher Arztbrief mit Epikrise erstellt.`;
    for (const setting of ["kv", "na"] as const) {
      const r = audit(letter, { "EBM:03320": true, "EBM:01601": true }, { system: "EBM", setting });
      for (const id of ["EBM:03320", "EBM:01601"]) {
        expect(item(r, id).state).toBe("enthalten");
        expect(item(r, id).selectable).toBe(false);
      }
      expect(copyLines(r.items, new Set(["EBM:03320", "EBM:01601"]))).toEqual([]);
    }
  });
});

describe("administrative marker and GP base survive the profile recheck", () => {
  const letter = `${clinicalLetter}\nMarcumar-Therapie laufend; heute INR-Kontrolle bei SynLab veranlasst.`;
  it("32015 is an own manual marker, not an external laboratory fee", () => {
    const r = audit(letter, { "EBM:32015": true, "EBM:03000": true }, { system: "EBM" });
    const marker = item(r, "EBM:32015");
    expect(marker.state).toBe("kontext");
    expect(marker.provider).toBe("own");
    expect(marker.selectable).toBe(true);
    expect(marker.preselect).toBe(false);
    expect(marker.notes.join(" ")).not.toMatch(/Außerhalb|Routinelabor|Speziallabor/);
    expect(isLab("32015")).toBe(false);
    expect(isLab("32001")).toBe(false);
    const base = item(r, "EBM:03000");
    expect(base.state).toBe("belegt");
    expect(base.selectable).toBe(true);
    expect(copyLines(r.items, new Set([marker.id, base.id]))).toEqual(["03000", "32015"]);
  });
  it("marker performance question asks about VKA and ordered laboratory control", () => {
    const c = selectCandidates(letter, "kv", "EBM").filter((c) => c.entry.id === "EBM:32015");
    const q = buildQuestions(c).questions[0]!;
    expect(q.instructions).toMatch(/Vitamin-K-Antagonisten/);
    expect(q.instructions).toMatch(/Laborkontrolle/);
  });
});

describe("GOÄ examination alternatives use the complete statutory question", () => {
  const gyn = `${clinicalLetter}\nBimanuelle Untersuchung von Gebärmutter und Adnexen, Inspektion von äußerem Genitale, Vagina und Portio sowie digitale Untersuchung des Enddarms durchgeführt.`;
  it("complete female genital examination is one valid Nr. 7 alternative", () => {
    const r = audit(gyn, { "GOAE:7": { criteria: { "GOAE-7-organ-5": 0.99 } } }, {}, { "GOAE:7": gyn });
    expect(item(r, "GOAE:7").state).toBe("belegt");
    expect(item(r, "GOAE:7").selectable).toBe(true);
    expect(item(r, "GOAE:7").notes.join(" ")).not.toMatch(/Kein Organsystem|Brustorgane|Vollständig dokumentiert/);
  });
  it("a long but incomplete examination does not prove Nr. 7 or 8", () => {
    const brief = `${clinicalLetter}\nHerz auskultiert, Pulmo frei, Abdomen weich, Extremitäten ohne Ödeme. Pupillen reagieren.`;
    const r = audit(
      brief,
      { "GOAE:5": true, "GOAE:7": {}, "GOAE:8": {} },
      {},
      {
        "GOAE:5": brief,
        "GOAE:7": brief,
        "GOAE:8": brief,
      },
    );
    expect(item(r, "GOAE:5").selectable).toBe(true);
    expect(item(r, "GOAE:7").state).toBe("nicht_belegt");
    expect(item(r, "GOAE:8").state).toBe("nicht_belegt");
    expect(copyLines(r.items, new Set(["GOAE:5", "GOAE:7", "GOAE:8"]))).toEqual(["5"]);
  });
  it("whole-body status and neurological Nr. 800 have a copy conflict", () => {
    expect(conflictsOf("GOAE:8")).toContain("GOAE:800");
    expect(conflictsOf("GOAE:800")).toContain("GOAE:8");
  });
});

describe("Nr. 3 combination protects selection and copy", () => {
  it.each(["250", "602", "75", "410", "2001", "3511", "305a"])("conflicts symmetrically with %s", (code) => {
    expect(conflictsOf("GOAE:3")).toContain(`GOAE:${code}`);
    expect(conflictsOf(`GOAE:${code}`)).toContain("GOAE:3");
  });
  it("retains permitted examinations and eligible surcharges", () => {
    for (const code of ["5", "6", "7", "8", "800", "801", "B", "C", "D"])
      expect(conflictsOf("GOAE:3")).not.toContain(`GOAE:${code}`);
  });
  it("never copies counselling Nr. 3 and a blood sample from the same contact", () => {
    const letter = `${clinicalLetter}\nEingehende Beratung über 12 Minuten. Eigene venöse Blutentnahme heute durchgeführt.`;
    const r = audit(
      letter,
      { "GOAE:3": true, "GOAE:250": true },
      {},
      {
        "GOAE:3": "Eingehende Beratung über 12 Minuten.",
        "GOAE:250": "Eigene venöse Blutentnahme heute durchgeführt.",
      },
    );
    const three = item(r, "GOAE:3");
    expect(three.preselect).toBe(false);
    expect(three.state).toBe("kontext");
    const lines = copyLines(r.items, new Set(["GOAE:3", "GOAE:250"]));
    expect(lines.includes("3") && lines.includes("250")).toBe(false);
    expect(lines).toHaveLength(1);
  });
});

describe("missing evidence and tariff-specific date handling", () => {
  it("a high score without a real excerpt is context, never preselected", () => {
    const r = audit(clinicalLetter, { "GOAE:5": true }, {}, { "GOAE:5": null });
    const five = item(r, "GOAE:5");
    expect(five.score).toBe(0.99);
    expect(five.state).toBe("kontext");
    expect(five.preselect).toBe(false);
    expect(five.evidenceNote).toMatch(/manuell/);
  });
  it("an excerpt not contained in the letter is not evidence", () => {
    const r = audit(clinicalLetter, { "GOAE:5": true }, {}, { "GOAE:5": "Erfundene Fundstelle" });
    expect(item(r, "GOAE:5").evidence).toBeNull();
    expect(item(r, "GOAE:5").preselect).toBe(false);
  });
  it("GOÄ 75 remains a candidate in both settings and historical EBM warnings do not leak to GOÄ", () => {
    const brief =
      "Die Person wurde am 12.08.2025 bei uns behandelt.\nAusführlicher Arztbrief: Anamnese, Befunde und epikritische Bewertung mit Therapie sind enthalten.";
    for (const setting of ["kv", "na"] as const) {
      const r = audit(brief, { "GOAE:75": true }, { setting }, { "GOAE:75": brief });
      expect(item(r, "GOAE:75").selectable).toBe(true);
      expect(r.warnings.some((w) => /Katalogstand|historische Abrechnung/.test(w.text))).toBe(false);
    }
    const ebm = audit(brief, { "EBM:03000": true }, { system: "EBM" });
    expect(ebm.warnings.some((w) => /3\/2025/.test(w.text))).toBe(true);
  });
});

describe("small blood count and external performance", () => {
  it("a small SynLab blood count cannot establish mechanized differential 32122", () => {
    const letter = `${clinicalLetter}\nSynLab kleines Blutbild: Hb 13,4; Hkt 40; Erythrozyten 4,5; Leukozyten 6,5; Thrombozyten 220.`;
    const r = audit(letter, { "EBM:32120": true, "EBM:32122": true }, { system: "EBM", setting: "na" });
    expect(item(r, "EBM:32120").provider).toBe("synlab");
    expect(item(r, "EBM:32120").selectable).toBe(false);
    expect(item(r, "EBM:32122").state).toBe("nicht_belegt");
    expect(copyLines(r.items, new Set(["EBM:32120", "EBM:32122"]))).toEqual([]);
  });
  it("all priority original positions refer to known entries without multiplying duplicates", () => {
    for (const id of [...priorityIds("EBM"), ...priorityIds("GOAE")]) {
      const entry = ENTRIES.get(id)!;
      expect(entry).toBeDefined();
      expect(entry.positions.length).toBeGreaterThan(0);
    }
    expect(ENTRIES.get("GOAE:3511")!.positions).toHaveLength(2);
  });
});

import priority from "@/data/priority-catalog.json";

import { applyPriorityGuards, type GuardItem } from "@/lib/billing-rules";

const priorityGuardItem = (code: string, changes: Partial<GuardItem> = {}): GuardItem => ({
  id: `GOAE:${code}`,
  code,
  system: "GOAE",
  state: "belegt",
  count: 1,
  notes: [],
  conflicts: [],
  blocked: false,
  selectable: true,
  preselect: true,
  ...changes,
});

describe("priority data integrity", () => {
  const data = priority as any;
  const sourceIds = new Set((catalog as any).entries.map((entry: any) => entry.id));
  it("retains every original row while checking each unique code once", () => {
    expect(data.original_positions).toHaveLength(64);
    expect(new Set(data.original_positions.map((position: any) => position.id)).size).toBe(64);
    expect(data.check_targets).toHaveLength(62);
    expect(new Set(data.check_targets.map((target: any) => target.id)).size).toBe(62);
    expect(data.check_targets.filter((target: any) => target.system !== "GOAE")).toHaveLength(20);
    expect(data.check_targets.filter((target: any) => target.system === "GOAE")).toHaveLength(42);
    expect(data.derived_check_targets).toHaveLength(1);
    expect(data.derived_check_targets[0].id).toBe("EBM:32033");
    expect(data.derived_check_targets[0].always_check).toBe(true);
    expect(data.derived_check_targets[0].count_as_additional_original_coverage_target).toBe(false);
    expect(data.check_targets.some((target: any) => target.id === "EBM:32033")).toBe(false);
  });
  it("references only existing codes and resolvable clinical questions", () => {
    const targets = [...data.check_targets, ...data.derived_check_targets];
    const byId = new Set(targets.map((target: any) => target.id));
    for (const target of targets) {
      expect(sourceIds.has(target.id) || target.id === "EBM:03320").toBe(true);
      const questionIds = new Set(target.clinical_questions.map((question: any) => question.id));
      const visit = (node: any) => {
        if (!node) return;
        if (node.evidence) expect(questionIds.has(node.evidence)).toBe(true);
        for (const child of node.all ?? node.any ?? []) visit(child);
      };
      visit(target.documentary_logic);
    }
    for (const position of data.original_positions)
      for (const id of position.check_target_ids) expect(byId.has(id)).toBe(true);
  });
});

describe("priority service context guards", () => {
  it("does not infer an included bandage just from an operation in the case", () => {
    const out = applyPriorityGuards([priorityGuardItem("200"), priorityGuardItem("2001")], { answer: () => 0.02 });
    expect(out[0]!.blocked).toBe(false);
    expect(out[0]!.state).toBe("belegt");
  });
  it("blocks a confirmed bandage belonging to the same procedure", () => {
    const input = priorityGuardItem("200");
    const out = applyPriorityGuards([input], { answer: () => 0.99 });
    expect(out[0]!.state).toBe("enthalten");
    expect(out[0]!.blocked).toBe(true);
    expect(out[0]!.selectable).toBe(false);
    expect(input.state).toBe("belegt");
    expect(input.notes).toEqual([]);
  });
  it("keeps confirmed context answers when rechecking copy selection", () => {
    const first = applyPriorityGuards([priorityGuardItem("200"), priorityGuardItem("2001")], { answer: () => 0.01 });
    expect(applyPriorityGuards(first)[0]!.state).toBe("belegt");
  });
  it("blocks an incidental neighbor organ instead of charging 420", () => {
    const out = applyPriorityGuards([priorityGuardItem("410"), priorityGuardItem("420")], { answer: () => 0.99 });
    expect(out[1]!.state).toBe("enthalten");
    expect(out[1]!.blocked).toBe(true);
  });
  it("requires the basis to be present in the actual copy selection", () => {
    const valid = applyPriorityGuards([priorityGuardItem("410"), priorityGuardItem("401")]);
    expect(valid[1]!.blocked).toBe(false);
    expect(applyPriorityGuards([valid[1]!])[0]!.blocked).toBe(true);
  });
  it("recognizes a permitted specialized basis but never echo 422 as that basis", () => {
    expect(applyPriorityGuards([priorityGuardItem("417"), priorityGuardItem("401")])[1]!.blocked).toBe(false);
    expect(applyPriorityGuards([priorityGuardItem("422"), priorityGuardItem("401")])[1]!.blocked).toBe(true);
  });
  it("adds symmetric conflicts for duplex exclusions and incompatible infusions", () => {
    const duplex = applyPriorityGuards([priorityGuardItem("410"), priorityGuardItem("401"), priorityGuardItem("649")]);
    expect(duplex[1]!.conflicts).toContain("GOAE:649");
    expect(duplex[2]!.conflicts).toContain("GOAE:401");
    expect(duplex[1]!.preselect).toBe(false);
    const infusions = applyPriorityGuards([priorityGuardItem("271"), priorityGuardItem("272")]);
    expect(infusions[0]!.conflicts).toContain("GOAE:272");
    expect(infusions[1]!.conflicts).toContain("GOAE:271");
  });
  it("caps 420 at three further organs and does not count 410 more than once", () => {
    const out = applyPriorityGuards([priorityGuardItem("410", { count: 2 }), priorityGuardItem("420", { count: 7 })], {
      answer: () => 0.01,
    });
    expect(out[0]!.count).toBe(1);
    expect(out[1]!.count).toBe(3);
  });
  it("caps 270 daily and needs separate vessel punctures for a second 271", () => {
    expect(applyPriorityGuards([priorityGuardItem("270", { count: 3 })])[0]!.count).toBe(1);
    expect(applyPriorityGuards([priorityGuardItem("271", { count: 2 })])[0]!.count).toBe(1);
    const verified = applyPriorityGuards([priorityGuardItem("271", { count: 4 })], {
      counts: { "GOAE:271": { separateVascularAccesses: 2, distinctVesselPunctures: true } },
    });
    expect(verified[0]!.count).toBe(2);
    expect(applyPriorityGuards(verified)[0]!.count).toBe(2);
  });
  it("does not ban an actual separate blood sample alongside an infusion", () => {
    const out = applyPriorityGuards([priorityGuardItem("250"), priorityGuardItem("271")]);
    expect(out[0]!.blocked).toBe(false);
    expect(out[0]!.conflicts).not.toContain("GOAE:271");
  });
  it("does not apply GOÄ count rules to an EBM code of the same numeral", () => {
    const out = applyPriorityGuards([priorityGuardItem("270", { id: "EBM:270", system: "EBM", count: 3 })]);
    expect(out[0]!.count).toBe(3);
  });
});

import { ecgLeads, findServiceDateEvidence, goae7Sets, matchAnchors, matchCatalogueTerms } from "@/lib/local-context";

describe("current ECG evidence", () => {
  it("checks the clinical contact for a base fee without requiring the fee label in the letter", () => {
    const candidates = selectCandidates(
      "Heute persönlicher Arzt-Patienten-Kontakt mit Untersuchung und Beratung.",
      "kv",
      "EBM",
    ).filter((c) => c.entry.id === "EBM:03000");
    const question = buildQuestions(candidates).questions[0]!;
    expect(question.instructions).toContain("Arzt-Patienten-Kontakt");
    expect(question.instructions).not.toContain("Versichertenpauschale");
  });
  it.each([
    ["12-Kanal-EKG durchgeführt, keine ST-Hebungen.", "ge9"],
    ["12-Kanal-EKG empfohlen; heute Rhythmusstreifen geschrieben.", "rhythm"],
    ["Kein 12-Kanal-EKG durchgeführt, nur Rhythmusstreifen dokumentiert.", "rhythm"],
    [
      "Zur Rhythmusprüfung wurde ausschließlich ein einkanaliger Rhythmusstreifen aufgezeichnet und ärztlich ausgewertet; kein 12-Kanal-Ruhe-EKG.",
      "rhythm",
    ],
    ["Vorbefund: 12-Kanal-EKG. Heute Monitor-EKG durchgeführt.", "rhythm"],
    ["Vordiagnosen:\n12-Kanal-EKG mit Sinusrhythmus\nDiagnostik:\nRhythmusstreifen durchgeführt.", "rhythm"],
    ["📋 Anamnese:\n12-Kanal-EKG mit Sinusrhythmus\n📊 Vitalwerte:\nMonitor-EKG durchgeführt.", "rhythm"],
    ["12-Kanal-EKG geplant.", "unknown"],
    ["12-Kanal-EKG wurde nicht durchgeführt.", "unknown"],
    ["Vorbefund: Rhythmusstreifen.", "unknown"],
    ["EKG: tachykardes Vorhofflimmern.", "unknown"],
  ])("does not let planned/history overwrite current findings: %s", (letter, expected) => {
    expect(ecgLeads(letter)).toBe(expected);
  });
});

describe("service date evidence", () => {
  it("finds the treatment date even with birth information on the same line", () => {
    const letter = "Wir berichten über eine synthetische Person, geb. 1975, die am 30.09.2025 bei uns behandelt wurde.";
    const evidence = findServiceDateEvidence(letter);
    expect(evidence).toEqual({ quote: "am 30.09.2025 bei uns behandelt", kind: "service" });
    expect(letter).toContain(evidence.quote);
  });
  it("prefers explicit service dates over a letterhead date", () => {
    expect(findServiceDateEvidence("Musterstadt, 04.10.2026\nBehandlungsdatum: 30.09.2025\nDiagnose: Test")).toEqual({
      quote: "Behandlungsdatum: 30.09.2025",
      kind: "service",
    });
  });
  it("labels a letterhead date as a document-date hint", () => {
    expect(
      findServiceDateEvidence("Musterstadt, 30.09.2025\nSehr geehrte Kollegin,\nDiagnose\nKeine Beschwerden"),
    ).toEqual({
      quote: "Musterstadt, 30.09.2025",
      kind: "document",
    });
  });
  it("does not choose birth or follow-up dates", () => {
    expect(
      findServiceDateEvidence(
        "geb. 03.04.1975\nWiedervorstellung am 30.09.2025 empfohlen\nAnamnese:\nVorbefund: am 20.08.2025 untersucht",
      ),
    ).toEqual({
      quote: null,
      kind: null,
    });
  });
});

describe("grounded local recall", () => {
  it("finds separate consultation and examination excerpts for GOÄ 1 and 5", () => {
    const letter =
      "Das weitere Vorgehen wurde besprochen.\nKörperliche Untersuchung: Abdomen weich, Pulmo unauffällig.";
    const hits = matchAnchors(letter);
    expect(hits.find((h) => h.group.id === "consultation")?.excerpt).toBe("Das weitere Vorgehen wurde besprochen.");
    expect(hits.find((h) => h.group.id === "physical-examination")?.excerpt).toContain("Körperliche Untersuchung");
    expect(hits.every((h) => letter.includes(h.excerpt))).toBe(true);
  });
  it("includes both EBM and GOÄ Lumbalpunktion without a fixed anchor or Top-K", () => {
    const entries = [
      { id: "EBM:02342", title: "Lumbalpunktion" },
      { id: "GOAE:305", title: "Punktion der Liquorräume (Subokzipital- oder Lumbalpunktion)" },
    ];
    const letter = "Heute wurde eine Lumbalpunktion durchgeführt.";
    const hits = matchCatalogueTerms(letter, entries);
    expect(hits.map((h) => h.id)).toEqual(["EBM:02342", "GOAE:305"]);
    expect(hits.every((h) => letter.includes(h.excerpt))).toBe(true);
  });
  it("retains planned/negated procedures as candidates for Jev to reject", () => {
    const letter = "Lumbalpunktion empfohlen, heute nicht durchgeführt.";
    expect(matchCatalogueTerms(letter, [{ id: "EBM:02342", title: "Lumbalpunktion" }])).toEqual([
      { id: "EBM:02342", excerpt: letter, term: "Lumbalpunktion/Liquorentnahme" },
    ]);
  });
  it("finds conventional Gastroskopie wording for the official compound label", () => {
    const hits = matchCatalogueTerms("Gastroskopie durchgeführt.", [
      { id: "GOAE:685", title: "Ösophago-Gastro-Duodenoskopie" },
    ]);
    expect(hits.map((h) => h.id)).toEqual(["GOAE:685"]);
  });
  it("does not select a catalogue from generic treatment/documentation wording", () => {
    expect(
      matchCatalogueTerms("Behandlung und Untersuchung wurden dokumentiert.", [
        {
          id: "test",
          title: "Vollständige Untersuchung einschließlich ausführlicher Dokumentation",
        },
      ]),
    ).toEqual([]);
  });
  it("recognizes the fifth official GOÄ 7 organ-system alternative", () => {
    expect(
      goae7Sets(
        "Vollständige gynäkologische Untersuchung mit Spekulum und bimanueller Palpation, Uterus und Adnexe beurteilt.",
      ),
    ).toContain("Weiblicher Genitaltrakt");
  });
});
