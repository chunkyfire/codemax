// Pure patient helpers (age arithmetic, age classes, sex list, follow-up contact, ICD matching).
// Client-safe: no catalogue import. No logging.
import ageClasses from "@/data/age-classes.json";
import sg from "@/data/schweregrad.json";
import type { ServiceTime } from "./fees";

export type Sex = "w" | "m";
export interface Patient {
  age: number | null;
  sex: Sex | null;
  follow: boolean;
}
export const NO_PATIENT: Patient = { age: null, sex: null, follow: false };

/** Age range in completed years: min inclusive, max exclusive. */
export interface AgeRange {
  phrase: string;
  min: number | null;
  max: number | null;
}

const PH =
  /(bis zum vollendeten|bis zur Vollendung des|vor Vollendung des|ab Beginn des|ab dem vollendeten|nach Vollendung des)\s+(\d+)\./g;

/** EBM wording: "bis zum vollendeten N." = age < N; "ab Beginn des N." = age ≥ N−1; "ab dem vollendeten N." = age ≥ N. */
export function parseAgeRange(phrase: string): AgeRange | null {
  let min: number | null = null;
  let max: number | null = null;
  for (const m of phrase.matchAll(PH)) {
    const n = Number(m[2]);
    const k = m[1]!;
    if (/^(bis zum vollendeten|bis zur Vollendung des|vor Vollendung des)$/.test(k)) max = n;
    else if (k === "ab Beginn des") min = n - 1;
    else min = n;
  }
  return min === null && max === null ? null : { phrase: phrase.trim(), min, max };
}
export const inRange = (r: AgeRange, age: number) => (r.min === null || age >= r.min) && (r.max === null || age < r.max);

const KW = "(?:bis zum vollendeten|bis zur Vollendung des|vor Vollendung des|ab Beginn des|ab dem vollendeten|nach Vollendung des)";
const LABEL_LIMIT = new RegExp(
  `(${KW}\\s+\\d+\\.(?:\\s*(?:Lebensjahr(?:es)?\\s+)?bis\\s+(?:zum vollendeten|zur Vollendung des)\\s+\\d+\\.)?\\s*Lebensjahr(?:es)?)`,
);

/** Age limit stated in an official label; alternatives ("… oder bei …") are not evaluated. */
export function labelAgeLimit(label: string): AgeRange | null {
  const m = LABEL_LIMIT.exec(label);
  if (!m) return null;
  if (/^\s*oder\b/.test(label.slice(m.index + m[0].length))) return null;
  return parseAgeRange(m[1]!);
}

export const rangeText = (r: Pick<AgeRange, "min" | "max">) =>
  r.max === null ? `ab ${r.min} J.` : `${r.min ?? 0}–${r.max - 1} J.`;

const CLASSES = (ageClasses as { classes: Record<string, { phrase: string; euro: number; points: number }[]> }).classes;
/** House-internal class numbers for the Versichertenpauschale (03001 = 0–3 J. … 03005 = ab 75 J.). */
const HOUSE: Record<string, string[]> = { "03000": ["03001", "03002", "03003", "03004", "03005"] };

export interface AgeClass {
  euro: number;
  points: number;
  label: string;
}
export const hasAgeClasses = (code: string) => !!CLASSES[code];
/** Age class from the source_text table; null when the age is not in any listed class. */
export function ageClass(code: string, age: number | null): AgeClass | null {
  const list = CLASSES[code];
  if (!list || age === null) return null;
  const i = list.findIndex((c) => {
    const r = parseAgeRange(c.phrase);
    return r && inRange(r, age);
  });
  if (i < 0) return null;
  const c = list[i]!;
  const house = HOUSE[code]?.[i];
  return { euro: c.euro, points: c.points, label: `Altersklasse ${rangeText(parseAgeRange(c.phrase)!)}${house ? ` (${house})` : ""}` };
}

/** Explicit sex-specific list (no label regex). */
export const SEX_SPECIFIC: Record<string, Sex> = {
  "EBM:26310": "m",
  "EBM:26311": "w",
  "EBM:33044": "w",
  "EBM:33074": "w",
  "EBM:33064": "m",
  "EBM:32132": "w",
};

/** EBM 01214/01216/01218 by service time (Feiertage NRW, 24./31.12. wie Wochenende). */
export function followCode(st: ServiceTime): "01214" | "01216" | "01218" {
  const h = st.hour;
  if (st.specialDay) return h >= 19 || h < 7 ? "01218" : "01216";
  if (h >= 22 || h < 7) return "01218";
  if (h >= 19) return "01216";
  return "01214";
}

// --- ICD matching ------------------------------------------------------------------

export interface IcdHit {
  code: string;
  quote: string;
  /** Explicit Zusatzkennzeichen "G" (gesichert) directly after the code. */
  secured: boolean;
}
const ICD = /\b([A-Z]\d{2}(?:\.\d{1,3})?)(?:\s*([GVAZ])\b)?/g;
const NOT_SECURED = /(V\.\s?a\.|\bVa\b|Verdacht|Ausschluss|ausgeschlossen|Z\.\s?n\.|Zustand nach|\bkein(e|en)?\b|\bnicht\b)/i;
const toRe = (p: string) => new RegExp(`^${p.replace(/\./g, "\\.").replace(/\*/g, ".*").replace(/\?/g, ".")}$`);

/** Secured ICD codes in the letter matching the patterns (exact line as quote). */
export function findIcds(letter: string, patterns: string[]): IcdHit[] {
  if (!patterns.length) return [];
  const res = patterns.map(toRe);
  const out: IcdHit[] = [];
  for (const m of letter.matchAll(ICD)) {
    const code = m[1]!;
    if (!res.some((r) => r.test(code))) continue;
    if (m[2] && m[2] !== "G") continue;
    const ls = letter.lastIndexOf("\n", m.index!) + 1;
    if (NOT_SECURED.test(letter.slice(Math.max(ls, m.index! - 60), m.index!))) continue;
    const le = letter.indexOf("\n", m.index!);
    out.push({ code, quote: letter.slice(ls, le < 0 ? undefined : le).trim(), secured: m[2] === "G" });
  }
  return out;
}

export interface SgCriterion {
  id: string;
  label: string;
  text: string;
  icd: string[];
}
export const SCHWEREGRAD = sg as {
  source: string;
  source_url: string;
  source_location: string;
  nr8_codes: string[];
  nr9_codes: string[];
  nr8: SgCriterion[];
  nr9: SgCriterion[];
  notes: string[];
};

// --- letter suggestion -------------------------------------------------------------

export function suggestPatient(letter: string): { age: number | null; sex: Sex | null } {
  const a = /\b(\d{1,3})\s*-?\s*(?:jährige[rnms]?\b|J\.|Jahre alt\b)/i.exec(letter);
  const age = a && Number(a[1]) <= 120 ? Number(a[1]) : null;
  // Salutations and addressed colleagues/senders are not the patient.
  const t = letter
    .replace(/Sehr geehrte[rns]?\s+(Frau|Herrn?)\b[^,\n]*,?/gi, " ")
    .replace(/\b(Frau|Herrn?)\s+(Dr\.|Prof\.|Kolleg\w*|Doktor|Professor\w*)/g, " ");
  const w = /\b(Patientin|Frau)\b/.test(t);
  const m = /\bHerrn?\b/.test(t);
  return { age, sex: w && !m ? "w" : m && !w ? "m" : null };
}
