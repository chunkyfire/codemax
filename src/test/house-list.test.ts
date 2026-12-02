import { describe, expect, it } from "vitest";
import { findIcds, suggestPatient, type Patient } from "@/lib/patient";
import { buildQuestions, evaluate, selectCandidates, copyLines, type ResultItem } from "@/lib/workbench";
import { applyRules, profileExcluded, type Draft, type Setting, type System } from "@/lib/billing-rules";
import { findAopHits } from "@/lib/local-context";
import { feeEuro } from "@/lib/fees";

const AT = "2026-10-14T10:00";
/** perf: performance answer; crit: clinical criteria answer. */
function run(letter: string, setting: Setting, system: System, patient: Patient, perf = 0.97, crit = 0.97) {
  const cands = selectCandidates(letter, setting, system, { patient, serviceAt: AT });
  const { questions, map } = buildQuestions(cands);
  const a = new Map(questions.map((q) => [q.key, q.key.startsWith("p") ? perf : crit]));
  const r = evaluate(cands, map, { get: (k) => a.get(k), source: "jev" }, {
    setting,
    system,
    letter,
    bgaOwner: "own",
    serviceAt: AT,
    patient,
  });
  const by = (id: string) => r.items.find((x) => x.id === id) as ResultItem | undefined;
  return Object.assign(by, { items: r.items, warnings: r.warnings, questions, cands });
}
const P = (age: number | null, sex: Patient["sex"] = null): Patient => ({ age, sex, follow: false });
const live = (x?: ResultItem) => !!x && ["belegt", "kontext"].includes(x.state);
const has = (letter: string, id: string, setting: Setting = "na", p = P(40, "m")) =>
  selectCandidates(letter, setting, "EBM", { patient: p, serviceAt: AT }).some((c) => c.entry.id === id);

describe("A. Korrekturen Teil 1", () => {
  it("A1: ICD mit G erfüllt das Schweregrad-Kriterium", () => {
    expect(findIcds("Pneumonie J18.9 G", ["J18.*"])[0]!.secured).toBe(true);
    expect(findIcds("Pneumonie J18.9", ["J18.*"])[0]!.secured).toBe(false);
    const k = run("Diagnose: Pneumonie J18.9 G. Körperlich untersucht.", "na", "EBM", P(67, "w"), 0.97, 0.1);
    const sg = k("EBM:01223")!;
    expect(live(sg)).toBe(true);
    expect(sg.open.join(" ")).not.toMatch(/Keine der Leistungsalternativen/);
    const v = run("Diagnose: V. a. Pneumonie J18.9 V.", "na", "EBM", P(67, "w"), 0.97, 0.1);
    expect(v("EBM:01223")?.state ?? "nicht_belegt").toBe("nicht_belegt");
  });
  it("A2: 02302 ab 12 J. nur Kind-Kriterium 0, Exzision bleibt möglich", () => {
    const L = "Exzision eines Nävus aus der Gesichtshaut mit Wundverschluss durchgeführt. Wunde genäht.";
    const k = run(L, "na", "EBM", P(40));
    const it = k("EBM:02302")!;
    expect(it.criteria).toHaveLength(8);
    expect(it.criteria[0]!.score).toBe(0);
    expect(live(it)).toBe(true);
    const n = run(L, "na", "EBM", P(40), 0.97, 0.1);
    expect(live(n("EBM:02302")) && n("EBM:02302")!.state === "belegt").toBe(false);
  });
  it("A3: Kind unter 12 – Kind-Kriterium ohne Altersbezug an Jev", () => {
    const k = run("Platzwunde Knie. Wundversorgung mit Naht.", "na", "EBM", P(8));
    const t = k.questions.map((q) => q.instructions).join("\n");
    expect(t).toMatch(/„Primäre Wundversorgung mittels Naht“/);
    expect(t).toMatch(/„Primäre Wundversorgung“/);
    expect(t).not.toMatch(/Naht bei Säuglingen/);
  });
  it("A4: Anrede/Absender nicht werten", () => {
    expect(suggestPatient("Sehr geehrte Frau Kollegin,\nwir berichten über Ihren Patienten Herrn X.").sex).toBe("m");
    expect(suggestPatient("Sehr geehrte Frau Kollegin, wir berichten über Ihren Patienten Herrn X.").sex).toBe("m");
    expect(suggestPatient("Mit freundlichen Grüßen Frau Dr. Meier. Herr Müller, 54 J.").sex).toBe("m");
    expect(suggestPatient("Sehr geehrter Herr Dr. Y, Patientin 70 J.").sex).toBe("w");
    expect(suggestPatient("Frau A. und Herr B.").sex).toBeNull();
  });
});

describe("B. Hausliste Notaufnahme – Anker", () => {
  const cases: [string, string, string][] = [
    ["DK transurethral gelegt.", "Patient mobil, kein Katheter nötig.", "EBM:02323"],
    ["Suprapubischer Katheter gewechselt.", "Sonographie Abdomen.", "EBM:02322"],
    ["PNF links gewechselt.", "Sonographie Abdomen.", "EBM:26325"],
    ["Urethrozystoskopie durchgeführt.", "Sonographie Abdomen.", "EBM:26311"],
    ["Kniegelenkspunktion mit 40 ml.", "Platzwunde Stirn.", "EBM:02341"],
    ["Bursa olecrani punktiert.", "Platzwunde Stirn.", "EBM:02340"],
    ["Feuchtinhalation mit Salbutamol durchgeführt.", "Salbutamol-Spray verordnet.", "EBM:02500"],
    ["Proktoskopie: Hämorrhoiden.", "Rektal-digitale Untersuchung unauffällig.", "EBM:03331"],
    ["Reposition in Kurznarkose.", "Schmerzmittel gegeben.", "EBM:05330"],
    ["Analgosedierung mit Propofol.", "Schmerzmittel gegeben.", "EBM:05341"],
    ["Epistaxis, Nasentamponade eingelegt.", "Halsschmerzen.", "EBM:09329"],
    ["BGA venös abgenommen.", "Labor unauffällig.", "EBM:13256"],
    ["BZ 140 mg/dl kapillär.", "Labor unauffällig.", "EBM:32057"],
    ["β-HCG Schnelltest negativ.", "Labor unauffällig.", "EBM:32132"],
    ["Sonographie Pleura: kein Erguss.", "Röntgen Thorax.", "EBM:33040"],
    ["Sonographie der Mamma rechts.", "Röntgen Thorax.", "EBM:33041"],
    ["Sonographie der Harnblase: Restharn 300 ml.", "Röntgen Thorax.", "EBM:33043"],
    ["Transvaginale Sonographie unauffällig.", "Röntgen Thorax.", "EBM:33044"],
    ["Doppler der Hoden: seitengleich perfundiert.", "Röntgen Thorax.", "EBM:33064"],
    ["Sonographie der Leiste: keine Hernie.", "Röntgen Thorax.", "EBM:33081"],
    ["Sonographie Achillessehne.", "Röntgen Thorax.", "EBM:33050"],
    ["Sonographie Halsweichteile.", "Röntgen Thorax.", "EBM:33011"],
    ["Sonographie Lymphknoten inguinal.", "Röntgen Thorax.", "EBM:33080"],
    ["Schädelsonographie über die Fontanelle.", "Röntgen Thorax.", "EBM:33052"],
    ["CW-Doppler der Beinarterien, ABI 0,8.", "Röntgen Thorax.", "EBM:33061"],
    ["Duplex der Beinvenen: keine TVT.", "Röntgen Thorax.", "EBM:33072"],
    ["Duplex der Carotiden unauffällig.", "Röntgen Thorax.", "EBM:33070"],
    ["TEE: kein Thrombus.", "Röntgen Thorax.", "EBM:33023"],
  ];
  for (const [pos, neg, id] of cases)
    it(`${id}: Anker positiv/negativ`, () => {
      const p = /26311|33044|32132/.test(id) ? P(40, "w") : P(40, "m");
      expect(has(pos, id, "na", p)).toBe(true);
      expect(has(neg, id, "na", p)).toBe(false);
    });
  it("Reanimation bringt 01221/01222 als Kandidaten", () => {
    const L = "Reanimation mit Intubation und Defibrillation.";
    expect(has(L, "EBM:01221")).toBe(true);
    expect(has(L, "EBM:01222")).toBe(true);
  });
  it("33075 nur bei Farbkodierung belegt", () => {
    const a = run("Farbkodierte Duplexsonographie der Beinvenen (FKDS).", "na", "EBM", P(50));
    expect(live(a("EBM:33075"))).toBe(true);
    expect(a("EBM:33075")!.notes.join(" ")).not.toMatch(/Farbkodierte Untersuchung nicht/);
    const b = run("Duplex der Beinvenen: keine TVT.", "na", "EBM", P(50));
    expect(b("EBM:33075")!.state).toBe("kontext");
  });
  it("03331 in der Notaufnahme erlaubt, sonst Kapitel 03 gesperrt", () => {
    const e = (code: string) => ({ code, system: "EBM", title: "x" });
    expect(profileExcluded(e("03331"), "na", "EBM")).toBeNull();
    expect(profileExcluded(e("03230"), "na", "EBM")).toMatch(/Hausärztliches Kapitel/);
  });
  it("Gelenk → 02341, nicht 02340", () => {
    const k = run("Kniegelenkspunktion: 40 ml seröser Erguss, Bursa nicht betroffen, Hämatom punktiert.", "na", "EBM", P(50));
    expect(live(k("EBM:02341"))).toBe(true);
    expect(k("EBM:02340")!.state).toBe("nicht_belegt");
  });
});

describe("B. Hausliste – Paarungen je Einrichtung", () => {
  const d = (code: string): Draft => ({ code, title: code, quote: "BGA", reason: "r", notes: [], sure: true, count: 1 });
  const ctx = (setting: Setting) => ({
    setting,
    system: "EBM" as System,
    letter: "BGA",
    serviceDateQuote: null,
    admission: "none" as const,
    catalogQuarter: { year: 2026, q: 4 },
  });
  it("13256 vs. 32247", () => {
    expect(applyRules([d("13256"), d("32247")], ctx("na")).drafts.map((x) => x.code)).toEqual(["13256"]);
    expect(applyRules([d("13256"), d("32247")], ctx("kv")).drafts.map((x) => x.code)).toEqual(["32247"]);
  });
  it("Blutzucker: Notaufnahme 32057+32089, KV-Praxis 32025", () => {
    const na = run("BZ kapillär 140 mg/dl.", "na", "EBM", P(50));
    expect(na("EBM:32025")?.selectable ?? false).toBe(false);
    expect(live(na("EBM:32057"))).toBe(true);
    expect(live(na("EBM:32089"))).toBe(true);
    expect(copyLines(na.items, new Set(["EBM:32057", "EBM:32089"]))).toEqual(["32057", "32089"]);
    expect(has("BZ kapillär 140 mg/dl.", "EBM:32057", "kv")).toBe(false);
    expect(has("BZ kapillär 140 mg/dl.", "EBM:32025", "kv")).toBe(true);
  });
  it("09329 gegen 02300: höherer Erlös gewinnt, fester Hinweis", () => {
    expect(feeEuro("EBM:09329")!.max).toBe(38.09);
    const k = run("Epistaxis. Rhinoendoskopie, Lokalanästhesie, Nasentamponade, 30 Minuten. Wundversorgung einer Schürfwunde.", "na", "EBM", P(50));
    const ep = k("EBM:09329")!;
    expect(live(ep)).toBe(true);
    expect(ep.ruleNotes.join(" ")).toMatch(/Hausliste nennt 09329/);
    const w = k("EBM:02300");
    if (w?.selectable) expect(w.preselect).toBe(false);
    expect(has("Epistaxis.", "EBM:09329", "kv")).toBe(false);
  });
});

describe("C. AOP-Hinweis", () => {
  it("Treffer, Negation, stationäre Aufnahme", () => {
    expect(findAopHits("Beugesehnennaht Zeigefinger durchgeführt.")).toEqual(["Sehnennaht"]);
    expect(findAopHits("Eine Sehnennaht ist nicht erforderlich, keine Sehnenbeteiligung.")).toEqual([]);
    expect(findAopHits("Metallentfernung geplant.")).toEqual([]);
    expect(findAopHits("Exzision eines Nävus an der Stirn.")).toEqual([]);
    expect(findAopHits("Exzision eines Nävus am Rücken.")).toEqual(["Exzision/Biopsie an Haut/Weichteilen"]);
    const a = run("Schulterluxation reponiert.", "na", "EBM", P(30));
    expect(a.warnings.some((w) => w.level === "warn" && /§ 115b SGB V möglich \(Reposition einer Luxation\)/.test(w.text))).toBe(true);
    const g = run("Schulterluxation reponiert.", "na", "GOAE", P(30));
    expect(g.warnings.some((w) => /§ 115b/.test(w.text))).toBe(true);
    const s = run("Schulterluxation reponiert. Stationäre Aufnahme erfolgt.", "na", "EBM", P(30));
    expect(s.warnings.some((w) => /§ 115b SGB V möglich/.test(w.text))).toBe(false);
  });
});

describe("C. AOP-Hinweis – Fehlalarme", () => {
  it("PE/Haut lösen nichts aus", () => {
    expect(findAopHits("V. a. PE, Haut blass.")).toEqual([]);
    expect(findAopHits("Haut und Schleimhäute unauffällig. Z. n. ME.")).toEqual([]);
  });
  it("Schnittwunde mit Splitter ohne Entfernung durch Schnitt", () => {
    expect(findAopHits("Schnittwunde mit Glassplitter, gespült, Steri-Strips.")).toEqual([]);
  });
  it("Holzsplitter nach Inzision entfernt", () => {
    expect(findAopHits("Holzsplitter nach Inzision entfernt.")).toContain("Fremdkörperentfernung durch Schnitt");
  });
  it("ausgeschriebene Begriffe zählen", () => {
    expect(findAopHits("Probeexzision eines Lipoms am Oberarm.")).toContain("Exzision/Biopsie an Haut/Weichteilen");
  });
});

describe("Durchlauf-Korrekturen", () => {
  const P45 = { age: 45, sex: "m", follow: false } as unknown as Patient;
  it("09329: Rhinoendoskopie und Behandlungsdauer werden deterministisch gelesen", () => {
    const L = "Epistaxis links. Rhinoendoskopie, Lokalanästhesie und Tamponade, Behandlungsdauer 35 Minuten.";
    const c = selectCandidates(L, "na", "EBM", { patient: P45 }).find((x) => x.entry.code === "09329")!;
    expect(c.forced?.get("EBM_09329_rhinoendoskopie")).toBe(1);
    expect(c.forced?.get("EBM_09329_dauer25")).toBe(1);
    const s = selectCandidates("Epistaxis, Rhinoendoskopie, Behandlungsdauer 15 Minuten.", "na", "EBM", { patient: P45 })
      .find((x) => x.entry.code === "09329")!;
    expect(s.forced?.get("EBM_09329_dauer25")).toBe(0);
  });
  it("02301: Einzelknopfnähte erfüllen nur die Naht-Alternative", () => {
    const c = selectCandidates("Platzwunde Stirn mit 3 Einzelknopfnähten versorgt.", "na", "EBM", { patient: P45 })
      .find((x) => x.entry.code === "02301")!;
    expect(c.forced?.get("EBM_02301_r2")).toBe(1);
    expect(c.forced?.get("EBM_02301_r1")).toBe(0);
  });
  it("Notaufnahme: Notdienst-Kontextkriterium der Notfallpauschale gilt als Einrichtungsfakt", () => {
    const c = selectCandidates("Untersuchung erfolgt.", "na", "EBM", { patient: P45 }).find((x) => x.entry.code === "01210");
    if (c) expect([...(c.forced?.values() ?? [])]).toContain(1);
  });
});
