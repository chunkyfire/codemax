import gpProfile from "@/data/gp-profile-allowlist.json";
// Pure, deterministic billing guards applied after AI matching + Jev checks.
// No network, no logging. Clauses verified against the source catalogue
// (01601, 13256, 32247 source_text) and KBV EBM 2025/Q3 (GP preamble, 32.3 preamble).

export type Logic = { all: Logic[] } | { any: Logic[] } | { evidence: string } | null;
export type Setting = "kv" | "na";
export type System = "EBM" | "GOAE";

const NO_QUESTIONS = "Keine klinischen Prüffragen im Katalog – manuell prüfen";

// Combine per-question values along the catalog's all/any/evidence tree.
export function evalLogic(
  node: Logic,
  val: (id: string) => number | undefined,
  text: (id: string) => string,
  t: number,
): { ok: boolean; open: string[] } {
  if (!node) return { ok: false, open: [NO_QUESTIONS] };
  if ("evidence" in node) {
    const v = val(node.evidence);
    return v !== undefined && v >= t ? { ok: true, open: [] } : { ok: false, open: [text(node.evidence)] };
  }
  if ("all" in node) {
    if (!node.all.length) return { ok: false, open: [NO_QUESTIONS] };
    const r = node.all.map((n) => evalLogic(n, val, text, t));
    return { ok: r.every((x) => x.ok), open: r.flatMap((x) => x.open) };
  }
  if (!node.any.length) return { ok: false, open: [NO_QUESTIONS] };
  const r = node.any.map((n) => evalLogic(n, val, text, t));
  if (r.some((x) => x.ok)) return { ok: true, open: [] };
  const open = r.flatMap((x) => x.open);
  return {
    ok: false,
    open: open.length <= 2 ? open : ["Keine der Leistungsalternativen eindeutig belegt"],
  };
}

// Administrative markers/automatically added bonus are not laboratory services.
export const isLab = (code: string) => /^32\d{3}$/.test(code) && !["32001", "32015"].includes(code);
// EBM 32.2 = 32025–32152 and 32.2.8 (32880–32882); everything else in 32 is 32.3 (Spezial-Labor).
export const isSpecialLab = (code: string) =>
  isLab(code) && Number(code) >= 32155 && !(Number(code) >= 32880 && Number(code) <= 32882);

// Leistungen, die im regulären hausärztlichen EBM-Profil (KV-Sitz Allgemeinmedizin) nie separat vorgeschlagen werden.
const KV_GP_EXCLUDED: Record<string, string> = {
  "03320": "Ruhe-EKG in der Versichertenpauschale enthalten",
  "02100": "In der Versichertenpauschale enthalten",
  "02101": "In der Versichertenpauschale enthalten",
  "01601": "Arztbrief in der Versichertenpauschale enthalten (nicht neben Versichertenpauschale)",
  "13256": "Internistische GOP, im hausärztlichen Profil nicht berechnungsfähig",
};

// Known regular general-medicine KV seat: explicit allowlist from the 2026/Q4 GP preamble audit.
// Practice overrides on top of the audited allowlist (expert feedback): own BGA 32247 may be
// billed in the KV practice (permission/own provision still checked); chapter 35 never performed.
export const PRACTICE_EXTRA_ALLOWED = ["32247"];
// Notaufnahme overrides of the "hausärztliches Kapitel" block (Hausliste der Klinikabrechnung).
export const NA_EXTRA_ALLOWED = ["03331"];
export const isNeverPerformedChapter = (code: string) => /^35\d{3}$/.test(code);
const GP_ALLOWED = new Set<string>(
  [...gpProfile.allowed_active_candidate_codes, ...PRACTICE_EXTRA_ALLOWED].filter((c) => !isNeverPerformedChapter(c)),
);
const GP_BLOCK = new Set<string>(gpProfile.included_gp_gops_blocklist.codes);
const GP_BASE = new Set<string>(gpProfile.allowed_explicit_gops_preamble_3);
const GP_GYN = new Set<string>(gpProfile.additional_gyn_qualification.gops);

export function gpAllowed(code: string): boolean {
  return GP_ALLOWED.has(code) && !GP_BLOCK.has(code);
}

/** Conditional qualification caveat for allowed GP codes outside chapter 03 / explicit preamble 3 list. */
export function gpQualificationNote(code: string): string | null {
  if (code === "32015") return null;
  if (GP_GYN.has(code)) return "Nur mit gynäkologischer Zusatzqualifikation (Präambel 3.1 Nr. 4) – prüfen";
  if (/^03/.test(code) || GP_BASE.has(code)) return null;
  return "Qualifikations-/genehmigungsabhängig (Präambel 3.1 Nr. 5–6) – Voraussetzung prüfen";
}

export function profileExcluded(
  e: { code: string; system: string; title: string },
  setting: Setting,
  system: System,
): string | null {
  if (system !== "EBM" || (e.system !== "EBM" && e.system !== "SNR")) return null;
  if (setting === "kv") {
    if (e.code === "32015") return null;
    const ex = KV_GP_EXCLUDED[e.code];
    if (ex) return ex;
    if (GP_BLOCK.has(e.code)) return "In der Versichertenpauschale enthalten";
    if (e.system === "EBM" && !GP_ALLOWED.has(e.code)) return "Außerhalb des hausärztlichen Kandidatenpools";
    if (/organisierten Not/i.test(e.title))
      return "Organisierter Bereitschaftsdienst gehört nicht zum KV-Praxis-Profil";
    if (/^(Versicherten|Grund)pauschale/i.test(e.title))
      return "Pauschale nur mit Quartals-/Kontakthistorie beurteilbar";
    return null;
  }
  if (/^0[34]\d{3}$/.test(e.code) && !NA_EXTRA_ALLOWED.includes(e.code)) return "Hausärztliches Kapitel nicht in der Notaufnahme";
  return null;
}

// Quote itself says the service is planned, advised, negated or historical.
const NON_PERFORMED =
  /(geplant|empfohlen|vorgesehen|angeraten|angemeldet|vereinbart|erwogen|bei Bedarf|im Verlauf (geplant|vorgesehen|empfohlen|zu)|nicht (durchgeführt|erfolgt|möglich)|kein(e|en)?\s+\S+\s+(durchgeführt|erfolgt)|wurde(n)? (keine|nicht)|anamnestisch|Z\.\s?n\.|Zustand nach|vor \d+ (Tagen|Wochen|Monaten|Jahren)|extern|auswärts|Vorbefund)/i;

/** Quote clauses; a quote is only "non-performed" if every clause is. */
function clauses(q: string): string[] {
  return q
    .replace(/Z\.\s?n\./gi, "Zustand nach")
    .replace(/\b(ggf|bzw|z\.\s?B|ca|Dr|li|re|bds)\./gi, "$1")
    .split(/[.;:,]\s+|\n/)
    .map((x) => x.trim())
    .filter(Boolean);
}
export function isNonPerformedQuote(q: string): boolean {
  const c = clauses(q);
  return c.length > 0 && c.every((x) => NON_PERFORMED.test(x));
}
/** Some but not all clauses are planned/negated/historical → keep, but review. */
export function isMixedQuote(q: string): boolean {
  const c = clauses(q);
  return c.some((x) => NON_PERFORMED.test(x)) && !isNonPerformedQuote(q);
}

const BGA_PARAM =
  /^(Natrium|Kalium|Calcium|Chlorid|Glukose|Lactat|Carboxyhämoglobin|Methämoglobin|Hämoglobin|Bilirubin|Ionisiertes)/i;
const BGA_CTX = /\b(BGA|Blutgas\w*|Blutgasanalyse|Säure-Basen)/i;

const SECTION_HEAD =
  /^\s*(Labor\w*|Klinische Chemie|Serum\w*|Plasma\w*|Blutbild|Gerinnung|Urin\w*|Befund\w*|Diagnose\w*|Therapie|Procedere|Verlauf|Anamnese)\b[^\n]{0,40}:?\s*$|^[^\n\d]{2,40}:\s*$/i;

/** Heading of the block (paragraph / section) that contains the quote. */
export function blockHeading(letter: string, quote: string): string | null {
  const idx = letter.indexOf(quote);
  if (idx < 0) return null;
  const lines = letter.slice(0, idx + quote.length).split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]!;
    if (BGA_CTX.test(l)) return l;
    if (i < lines.length - 1 && !l.trim()) return null; // blank line ends the block
    if (SECTION_HEAD.test(l)) return l;
  }
  return null;
}
/** Quote lies inside a BGA printout block (heading may be several lines above). */
export function inBgaContext(letter: string, quote: string): boolean {
  const h = blockHeading(letter, quote);
  return !!h && BGA_CTX.test(h);
}
const INDEPENDENT_ASSAY = /(Serum|Plasma|Klinische Chemie|Labor|Venös|Zentrallabor)/i;

const NUMERIC_CRP_LETTER = /\bCRP\b[^\n\d]{0,20}\d+([.,]\d+)?\s*mg\/[dl]l?/i;
const QUANT_CRP = /(?<!semi-?)quant(itativ\w*|\.)/i;
const QUAL_CRP = /(semi-?quantitativ|(?<!quanti)qualitativ|Schnelltest)/i;
const QUANT_CRP_LETTER =
  /(?<!semi-?)quantitative[sn]?\s+(C-reaktive[sn]?\s+Prot|CRP)|(\bCRP\b|C-reaktive[sn]?\s+Prot)[^\n]{0,25}(?<!semi-?)quant(itativ|\.)/i;
const CRP_ANCHOR = /(\bCRP\b|C-reaktive[sn]?\s+Prot(ein\b|\.))/i;
const CRP_VALUE =
  /(\bCRP\b|C-reaktive[sn]?\s+Prot(ein\b|\.))[\s:=(),.\-]*(?:(?:quant\.?|quantitativ|i\.\s?S\.|im Serum|Serum|Plasma|hs)[\s:=(),.\-]*)*[<>≤≥]?\s*\d+([.,]\d+)?\s*mg\/[dl]l?\b/i;
/** Method from CRP-anchored clauses only; units of other analytes are ignored. */
export function crpMethod(text: string): "quant" | "qual" | "both" | "unknown" {
  // OCR line breaks: join a CRP line with a short continuation line ("quant.", "mg/l").
  const lines = text.split(/[\n;]/);
  const parts = lines
    .map((l, i) =>
      CRP_ANCHOR.test(l) && /^\s*(quant|qual|semi|[<>≤≥]?\s*\d+([.,]\d+)?\s*mg\/|mg\/)/i.test(lines[i + 1] ?? "")
        ? `${l} ${lines[i + 1] ?? ""}`
        : l,
    )
    .filter((c) => CRP_ANCHOR.test(c));
  const ql = parts.some((c) => QUAL_CRP.test(c));
  const qWord = parts.some((c) => QUANT_CRP.test(c));
  const qVal = parts.some((c) => CRP_VALUE.test(c));
  if (ql && qWord) return "both"; // explicit contradiction
  if (ql) return "qual"; // explicit qualitative/semiquantitative wins over a cutoff value
  return qWord || qVal ? "quant" : "unknown";
}
const URINE_STRIP = /(Urin|Harn)[- ]?(stix|streifen|teststreifen)|U-?Stix|Teststreifen/i;
const URINE_PARAMS: RegExp[] = [
  /Eiwei(ß|ss)|Protein/i,
  /Gluc?k?ose|Glukose/i,
  /Erythro|\bBlut\b(?!zucker)/i,
  /Leuko/i,
  /Nitrit/i,
  /\bpH\b/i,
  /spez(\.|ifische[sn]?)\s*Gewicht|Dichte/i,
  /Keton/i,
];
export function countUrineParams(text: string): number {
  return URINE_PARAMS.filter((r) => r.test(text)).length;
}

// Quote plus its own line and the neighbouring lines.
export function contextAround(letter: string, quote: string): string {
  const idx = letter.indexOf(quote);
  if (idx < 0) return quote;
  const start = letter.lastIndexOf("\n", letter.lastIndexOf("\n", idx - 1) - 1);
  let end = letter.indexOf("\n", idx + quote.length);
  if (end >= 0) end = letter.indexOf("\n", end + 1);
  return letter.slice(Math.max(0, start), end < 0 ? undefined : end);
}

export interface Draft {
  code: string;
  title: string;
  quote: string;
  reason: string;
  notes: string[];
  sure: boolean;
  count: number;
  blocked?: boolean;
  system?: string;
}

export interface Warning {
  level: "info" | "warn";
  text: string;
}

export interface RuleContext {
  setting: Setting;
  system: System;
  letter: string;
  serviceDateQuote: string | null;
  serviceAt?: string | null;
  admission: "confirmed" | "planned" | "none" | "unclear";
  admissionQuote?: string | null;
  catalogQuarter: { year: number; q: number };
}

export function parseServiceDate(
  letter: string,
  quote: string | null,
): { year: number; q: number; text: string } | null {
  if (!quote || !letter.includes(quote)) return null;
  let d: number, mo: number, y: number, text: string;
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(quote);
  const de = /\b(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})\b/.exec(quote);
  if (iso) [text, y, mo, d] = [iso[0], Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (de) {
    [text, d, mo, y] = [de[0], Number(de[1]), Number(de[2]), Number(de[3])];
    if (y < 100) y += 2000;
  } else return null;
  if (y < 2000 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return { year: y, q: Math.ceil(mo / 3), text };
}

export const HOSPITAL_WORDING =
  /(Zentrale Notaufnahme|Interdisziplinäre Notaufnahme|\bZNA\b|Klinikum|Krankenhaus|Klinik für|Universitätsklinik|Chefärzt(in)?|Chefarzt)/i;

const ADMISSION_DONE =
  /(stationär\w*\s+(aufgenommen|übernommen)|Aufnahme\s+auf\s+(die\s+)?Station|auf\s+(die\s+)?(Station|Intensivstation|IMC)\s+(aufgenommen|verlegt|übernommen)|stationäre Aufnahme erfolgt)/i;
const ADMISSION_NOT =
  /(kein\w*|nicht|geplant|empfohlen|angemeldet|vorgesehen|ggf\.|falls|bei Bedarf|abgelehnt|früher|Z\.\s?n\.|vor \d+)/i;
/** Accept "confirmed" only with an exact, current, non-negated admission quote. */
export function verifiedAdmission(
  letter: string,
  admission: RuleContext["admission"],
  quote: string | null | undefined,
): RuleContext["admission"] {
  if (admission !== "confirmed") return admission;
  if (!quote || !letter.includes(quote)) return "unclear";
  return ADMISSION_DONE.test(quote) && !ADMISSION_NOT.test(quote) ? "confirmed" : "unclear";
}

export function applyRules(
  input: Draft[],
  ctx: RuleContext,
): { drafts: Draft[]; warnings: Warning[]; dropped: { d: Draft; reason: string }[] } {
  const warnings: Warning[] = [];
  const dropped: { d: Draft; reason: string }[] = [];
  let drafts = input;
  const keep = (pred: (d: Draft) => boolean, reason: string | ((d: Draft) => string)) => {
    const n: Draft[] = [];
    for (const d of drafts)
      if (pred(d)) n.push(d);
      else dropped.push({ d, reason: typeof reason === "string" ? reason : reason(d) });
    drafts = n;
  };
  keep((d) => !isNonPerformedQuote(d.quote), "Belegstelle geplant, verneint oder früher");
  for (const d of drafts)
    if (isMixedQuote(d.quote)) {
      d.sure = false;
      d.notes.push("Belegstelle enthält auch geplante/verneinte Angaben – Durchführung prüfen");
    }

  // BGA printout values are not standalone lab services.
  const bgaDropped = drafts.filter(
    (d) =>
      ctx.system === "EBM" &&
      isLab(d.code) &&
      d.code !== "32247" &&
      BGA_PARAM.test(d.title) &&
      inBgaContext(ctx.letter, d.quote),
  );
  // Letter contains a BGA printout: isolated BGA analytes need a separately labelled assay.
  if (ctx.system === "EBM" && BGA_CTX.test(ctx.letter))
    for (const d of drafts)
      if (!bgaDropped.includes(d) && isLab(d.code) && BGA_PARAM.test(d.title)) {
        const h = blockHeading(ctx.letter, d.quote);
        if (!h || !INDEPENDENT_ASSAY.test(h)) {
          d.sure = false;
          d.notes.push("Eigenständige Bestimmung neben BGA nicht eindeutig belegt");
        }
      }
  if (bgaDropped.length) {
    keep((d) => !bgaDropped.includes(d), "Wert aus dem BGA-Ausdruck, keine eigene Analyse");
    warnings.push({
      level: "info",
      text: "Werte aus dem BGA-Ausdruck (z. B. Natrium, COHb, Lactat) wurden nicht als eigene Laborleistungen gezählt.",
    });
  }

  const gp = ctx.setting === "kv" && ctx.system === "EBM";
  // Post-model recheck against the same GP pool.
  if (gp)
    keep(
      (d) =>
        d.system === "SNR" ||
        d.code === "32015" ||
        // The GP base fee is within the profile; its missing quarterly history
        // is a manual context requirement, not a reason to drop it entirely.
        (gpAllowed(d.code) &&
          (() => {
            const reason = profileExcluded({ code: d.code, system: "EBM", title: d.title }, "kv", "EBM");
            return !reason || /Pauschale nur mit/.test(reason);
          })()),
      "Außerhalb des hausärztlichen Kandidatenpools",
    );
  for (const d of drafts)
    if (d.system === "SNR") {
      d.sure = false;
      d.notes.push("Regionale Sondernummer – regionale Berechtigung/Vertrag prüfen");
    }

  // Urinstreifen: 32030 nie für Harnstreifentests; 32033 nur mit ≥5 benannten Parametern.
  keep(
    (d) =>
      !(
        ctx.system === "EBM" &&
        d.code === "32030" &&
        URINE_STRIP.test(contextAround(ctx.letter, d.quote) + " " + d.quote)
      ),
    "32030 ist für Harnstreifentests nicht berechnungsfähig (ggf. 32033)",
  );
  const has = (c: string) => drafts.find((d) => d.code === c);
  const u = has("32033");
  if (u) {
    const n = countUrineParams(contextAround(ctx.letter, u.quote));
    if (n < 5) {
      u.sure = false;
      u.notes.push(`Mindestens 5 der 8 Harnstreifen-Parameter nicht belegt (genannt: ${n})`);
    }
    const conflict = drafts.filter((d) => ["01732", "32880", "32881", "32882"].includes(d.code));
    for (const d of [u, ...conflict])
      if (conflict.length) {
        d.sure = false;
        d.notes.push("32033 nicht neben 01732/32880–32882 – nur eine wählen");
      }
  }

  // CRP (EBM): 32128 qualitativ/semiquantitativ vs. 32460 quantitativ. Methode muss positiv belegt sein;
  // nie zwischen Methoden ersetzen oder auf eine Methode zurückfallen.
  if (ctx.system === "EBM") {
    const crps = drafts.filter((d) => d.code === "32128" || d.code === "32460");
    if (crps.length) {
      const m = crpMethod(crps.map((d) => contextAround(ctx.letter, d.quote) + " " + d.quote).join("\n"));
      const crpKeep = m === "quant" ? "32460" : m === "qual" ? "32128" : null;
      keep(
        (d) => !crps.includes(d) || d.code === crpKeep,
        m === "unknown"
          ? "CRP-Methode nicht belegt"
          : m === "both"
            ? "CRP-Methodenangaben widersprüchlich"
            : "Andere CRP-Methode belegt",
      );
      const k = crpKeep ? has(crpKeep) : undefined;
      if (k) {
        k.sure = false;
        k.notes.push(
          crpKeep === "32460"
            ? "Quantitative CRP-Bestimmung – Methode/Speziallabor prüfen"
            : "Qualitative/semiquantitative CRP-Bestimmung – Methode prüfen",
        );
      } else
        warnings.push({
          level: "info",
          text:
            m === "both"
              ? "CRP: widersprüchliche Methodenangaben – keine CRP-Ziffer vorgeschlagen, Methode klären."
              : m === "unknown"
                ? "CRP: Methode (qualitativ/semiquantitativ vs. quantitativ) nicht belegt – keine CRP-Ziffer vorgeschlagen."
                : "CRP: belegte Methode liegt außerhalb des Kandidatenpools – keine Ersatz-Ziffer vorgeschlagen.",
        });
    }
  }

  // 13256 und 32247 schließen sich gegenseitig aus.
  // Notaufnahme: Hausziffer 13256 bleibt, 32247 nur Alternative. KV-Praxis: 32247.
  if (has("13256") && has("32247")) {
    const na = ctx.setting === "na";
    const [k, x] = na ? ["13256", "32247"] : ["32247", "13256"];
    keep((d) => d.code !== x, na ? "Alternative zu 13256 (Hausziffer BGA in der Notaufnahme)" : "Nicht neben 32247");
    const b = has(k)!;
    b.sure = false;
    b.notes.push(`Nicht neben ${x} – nur eine Blutgas-Ziffer`);
  }

  // Speziallabor/Blutgas im Brief, aber außerhalb des hausärztlichen Pools.
  if (gp && (NUMERIC_CRP_LETTER.test(ctx.letter) || QUANT_CRP_LETTER.test(ctx.letter) || BGA_CTX.test(ctx.letter)))
    warnings.push({
      level: "info",
      text: "Speziallabor (z. B. quantitatives CRP 32460, Blutgas 32247) ist an eigene Erbringung und tatsächliche KV-Genehmigung gebunden; quantitatives CRP liegt außerhalb des hausärztlichen Kandidatenpools und wird nicht durch 32128 ersetzt.",
    });

  // Qualifikationshinweise im GP-Profil.
  if (gp)
    for (const d of drafts) {
      const q = gpQualificationNote(d.code);
      if (q) {
        d.sure = false;
        d.notes.push(q);
      }
    }

  // Lab ownership cannot be read from a letter.
  const labs = drafts.filter((d) => ctx.system === "EBM" && isLab(d.code));
  for (const d of labs) {
    d.sure = false;
    if (isSpecialLab(d.code)) d.notes.push("Speziallabor 32.3: KV-Genehmigung erforderlich");
  }
  if (labs.length)
    warnings.push({
      level: "warn",
      text: "Laborziffern nur bei Erbringung im eigenen Labor bzw. durch den abrechnenden Erbringer; Qualifikation/Genehmigung je nach Leistung. Ein beigefügter Laborbefund belegt keine eigene Erbringung.",
    });

  // Leistungsdatum vs. Katalogstand.
  // Explicit user-controlled service time wins over dates printed in a letter.
  const chosenDate = ctx.serviceAt?.slice(0, 10) ?? "";
  const date = chosenDate
    ? parseServiceDate(chosenDate, chosenDate)
    : parseServiceDate(ctx.letter, ctx.serviceDateQuote);
  const cq = ctx.catalogQuarter;
  const ebmDate = ctx.system === "EBM";
  if (ebmDate && date && (date.year !== cq.year || date.q !== cq.q)) {
    warnings.push({
      level: "warn",
      text: `Leistungsdatum ${date.text} (${date.q}/${date.year}) liegt außerhalb des Katalogstands ${cq.q}/${cq.year} – historische Abrechnung nicht validiert.`,
    });
    for (const d of drafts) {
      d.sure = false;
      d.notes.push("Katalogstand passt nicht zum Leistungsdatum");
    }
  } else if (ebmDate && !date) {
    warnings.push({
      level: "info",
      text: `Leistungsdatum nicht eindeutig erkannt – Katalogstand ${cq.q}/${cq.year} angenommen.`,
    });
  }

  // Einrichtung / stationäre Aufnahme.
  const hospital = HOSPITAL_WORDING.test(ctx.letter);
  if (ctx.setting === "kv" && hospital)
    warnings.push({
      level: "warn",
      text: "Der Brief klingt nach Krankenhaus/Notaufnahme, gewählt ist KV-Praxis. Bitte Einrichtung prüfen – nur eigenständige KV-Arztkontakte abrechnen.",
    });
  const admission = verifiedAdmission(ctx.letter, ctx.admission, ctx.admissionQuote);
  if (admission === "confirmed") {
    if (ctx.setting === "na" && ctx.system === "EBM") {
      warnings.push({
        level: "warn",
        text: "Stationäre Aufnahme im Brief genannt – ambulante Notfall-Ziffern erst nach Klärung des ambulanten Behandlungsteils übernehmen.",
      });
      for (const d of drafts) {
        d.sure = false;
        d.blocked = true;
      }
    } else
      warnings.push({
        level: "warn",
        text: "Stationäre Aufnahme erwähnt – nur einen davon getrennten KV-Arztkontakt abrechnen.",
      });
  } else if (ctx.admission === "confirmed") {
    warnings.push({
      level: "info",
      text: "Stationäre Aufnahme möglich, aber nicht eindeutig zitierbar – Behandlungsverlauf prüfen.",
    });
  } else if (admission === "planned") {
    warnings.push({
      level: "info",
      text: "Stationäre Aufnahme nur geplant/empfohlen – keine bestätigte Aufnahme.",
    });
  }

  if (ctx.system === "EBM" && ctx.setting === "kv")
    warnings.push({
      level: "info",
      text: "Versichertenpauschale: Quartals- und Kontaktverlauf lässt sich nicht aus dem Brief ableiten – in der PVS prüfen.",
    });

  for (const d of drafts) if (d.notes.length) d.sure = false;
  return { drafts, warnings, dropped };
}

// Short readable display title derived only from the official label (no renaming).
export function displayTitle(label: string): string {
  let t = label.split(/\s*(?:\(|,|;| gemäß | einschl| mittels | entsprechend )/)[0]?.trim() || label;
  if (t.length < 6) t = label;
  if (t.length > 48) t = t.slice(0, 48).replace(/\s+\S*$/, "") + " …";
  return t;
}

/** Source-backed, pure guards for the small set of priority-code context rules.
 * Clinical completeness stays in the catalogue's all/any evidence tree.
 * Sources: GOÄ Anlage C.I, C.II, C.VI and nos. 200, 401, 410, 420;
 * EBM 2026/Q4 nos. 32030/32033. No text inference or network calls here.
 */
export type GuardState = "belegt" | "nicht_belegt" | "kontext" | "enthalten" | "extern" | "profil";

export interface VascularAccessEvidence {
  separateVascularAccesses?: number;
  distinctVesselPunctures?: boolean;
}

export interface GuardItem {
  id: string;
  code: string;
  system: string;
  state: GuardState;
  count: number;
  notes: string[];
  conflicts: string[];
  blocked: boolean;
  selectable: boolean;
  preselect: boolean;
  /** Preserve answered guard questions when checking only the user's copy selection. */
  guardAnswers?: Record<string, number>;
  guardCounts?: VascularAccessEvidence;
}

export interface PriorityGuardContext {
  answer?: (questionId: string) => number | undefined;
  counts?: Record<string, VascularAccessEvidence>;
}

const BASE_SONO = ["410", "411", "412", "413", "414", "415", "416", "417", "418"];
const INFUSIONS = ["271", "272", "273", "274", "275", "276"];
const DUPLEX_CONFLICTS = ["406", "422", "423", "424", "644", "645", "649", "1754"];
const GUARD_QUESTIONS: Record<string, { id: string; note: string; to: GuardState }[]> = {
  "GOAE:200": [
    {
      id: "GOAE_200_priority_wound_dressing_part_of_same_other_service",
      note: "Wundverband gehört zur selben OP/Punktion/Infusion/Transfusion/Injektion – kein zusätzlicher Ansatz der 200 für diesen Verband.",
      to: "enthalten",
    },
  ],
  "GOAE:420": [
    {
      id: "GOAE_420_priority_incidental_neighbor_organ_only",
      note: "Bloß mit dargestelltes Nachbarorgan ist in der gezielten Organuntersuchung enthalten – keine zusätzliche 420 für dieses Organ.",
      to: "enthalten",
    },
  ],
  "EBM:32030": [
    {
      id: "EBM_32030_priority_excluded_urine_strip_performed",
      note: "32030 ist für diesen Harnstreifentest nicht berechnungsfähig; 32033 nur bei belegter Untersuchung von mindestens fünf der acht Parameter prüfen.",
      to: "nicht_belegt",
    },
  ],
};

const active = (item: GuardItem): boolean =>
  item.state === "belegt" || item.state === "kontext" || item.state === "extern";

/** Does not mutate inputs. Call before final selection calculation, and on the
 * already chosen items before copying. This second call checks that the required
 * ultrasound basis is actually included in the export, not merely in the results.
 */
export function applyPriorityGuards<T extends GuardItem>(input: readonly T[], ctx: PriorityGuardContext = {}): T[] {
  const items = input.map(
    (item) =>
      ({
        ...item,
        notes: [...item.notes],
        conflicts: [...item.conflicts],
        guardAnswers: { ...item.guardAnswers },
        ...(ctx.counts?.[item.id] || item.guardCounts
          ? { guardCounts: { ...(ctx.counts?.[item.id] ?? item.guardCounts) } }
          : {}),
      }) as T,
  );
  const addNote = (item: T, note: string) => {
    if (!item.notes.includes(note)) item.notes.push(note);
    item.preselect = false;
  };
  const review = (item: T, note: string) => {
    addNote(item, note);
    if (item.state === "belegt") item.state = "kontext";
  };
  const block = (item: T, note: string, state: GuardState = "kontext") => {
    addNote(item, note);
    item.state = state;
    item.blocked = true;
    item.selectable = false;
  };
  const linkConflict = (item: T, id: string) => {
    if (id !== item.id && !item.conflicts.includes(id)) item.conflicts.push(id);
  };

  // Inclusion is assessed for the particular service/organ, never inferred from
  // two code numbers co-occurring somewhere in the same letter.
  for (const item of items) {
    for (const question of GUARD_QUESTIONS[item.id] ?? []) {
      const fresh = ctx.answer?.(question.id);
      const probability = fresh ?? item.guardAnswers?.[question.id];
      if (probability !== undefined && Number.isFinite(probability)) item.guardAnswers![question.id] = probability;
      if (!active(item)) continue;
      if (probability !== undefined && probability >= 0.9) block(item, question.note, question.to);
      else if (probability === undefined || !Number.isFinite(probability) || probability > 0.1)
        review(item, "Zuordnung zur selben Leistung bzw. eigenständige Leistung nicht eindeutig – Kontext prüfen.");
    }
  }

  // Code-set relationships and context caps are deterministic billing rules.
  for (const item of items) {
    if (item.system !== "GOAE") continue;
    const code = item.code;
    if (BASE_SONO.includes(code)) for (const other of BASE_SONO) linkConflict(item, `GOAE:${other}`);
    if (code === "401") for (const other of DUPLEX_CONFLICTS) linkConflict(item, `GOAE:${other}`);
    if (DUPLEX_CONFLICTS.includes(code)) linkConflict(item, "GOAE:401");
    if (INFUSIONS.includes(code)) for (const other of INFUSIONS) linkConflict(item, `GOAE:${other}`);
    if (!active(item)) continue;

    if (code === "401" || code === "420") {
      const basis = items.some(
        (other) => other.system === "GOAE" && BASE_SONO.includes(other.code) && active(other) && !other.blocked,
      );
      if (!basis) block(item, `${code} benötigt eine zulässige, ebenfalls übernommene Basisleistung 410–418.`);
    }
    const otherConflict = items.find(
      (other) => other.id !== item.id && active(other) && !other.blocked && item.conflicts.includes(other.id),
    );
    if (otherConflict)
      review(
        item,
        `Nicht gemeinsam mit ${otherConflict.code} für diese Sitzung übernehmen – zulässige Alternative auswählen.`,
      );

    const requested = Number.isInteger(item.count) && item.count >= 1 ? item.count : 1;
    const maximum = code === "420" ? 3 : ["401", "410", "270"].includes(code) ? 1 : code === "271" ? 2 : null;
    if (maximum !== null) {
      item.count = Math.min(requested, maximum);
      if (requested > maximum)
        review(
          item,
          `${code}: Anzahl auf höchstens ${maximum} ${code === "270" || code === "271" ? "je Behandlungstag" : "je Sitzung"} begrenzt.`,
        );
    }
    if (code === "271" && item.count > 1) {
      const evidence = item.guardCounts;
      const separate = evidence?.separateVascularAccesses;
      if (
        separate === undefined ||
        !Number.isInteger(separate) ||
        separate < 2 ||
        evidence?.distinctVesselPunctures !== true
      ) {
        item.count = 1;
        review(
          item,
          "Zweiter Ansatz der 271 benötigt getrennte Punktionen verschiedener Gefäße; bis zum Nachweis höchstens einmal übernehmen.",
        );
      }
    }
  }
  return items;
}
