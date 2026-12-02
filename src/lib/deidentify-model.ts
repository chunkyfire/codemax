// Stage 2 of the local identifier filter: pure post-processing of the spans of the local
// newmean pii-large model (runs in a Web Worker, see pii.worker.ts). No network, no
// logging. Works on text the rule filter (deidentify.ts) already cleaned; existing
// placeholders are never changed or split.

import { PROTECTED, STOP, type DeidCounts, type Kind } from "./deidentify";
import { findServiceDateEvidence } from "./local-context";

/** newmean pii-large, model release pinned by the package; files served same-origin from /pii-model/ and SHA-256 checked. */
export const PII_MODEL_ID = "newmean-ai/pii-large@v1.1.0 (q4e, @newmean-ai/pii 1.7.2)";
/** Model folder, same-origin (public/pii-model/). */
export const PII_MODEL_PATH = "/pii-model/";
/** Decision threshold of the package, fixed by the comparison (scripts/pii-eval/results.md). */
export const PII_SENSITIVITY = 0;

const LABEL_KIND: Record<string, Kind> = {
  FIRSTNAME: "name", MIDDLENAME: "name", LASTNAME: "name", USERNAME: "name", ACCOUNTNAME: "name",
  // DATEOFBIRTH deliberately absent: the model never removes dates; birth dates are rule-filter only.
  STREET: "adresse", BUILDINGNUMBER: "adresse", SECONDARYADDRESS: "adresse", ZIPCODE: "adresse", CITY: "adresse",
  PHONE: "telefon", EMAIL: "email",
  SSN: "nummer", IBAN: "nummer", BANKACCOUNT: "nummer", CREDITCARD: "nummer", BIC: "nummer", PIN: "nummer", PASSWORD: "nummer", MASKEDNUMBER: "nummer",
};
/** newmean pii-large labels mapped onto the span labels used below (ORG, URL, DATE_OF_BIRTH ignored). */
export const NEWMEAN_LABEL_MAP: Record<string, string> = {
  PERSON: "LASTNAME", USERNAME: "USERNAME", ADDRESS: "STREET",
  PHONE: "PHONE", EMAIL: "EMAIL", ID_NUMBER: "SSN", FINANCIAL: "IBAN", SECRET: "PASSWORD",
};
export const PH: Record<Kind, string> = {
  name: "[NAME]", arzt: "[ARZT]", geburtsdatum: "[GEBURTSDATUM]", adresse: "[ADRESSE]",
  telefon: "[TELEFON]", email: "[E-MAIL]", nummer: "[NUMMER]",
};
const PLACEHOLDER = /\[(?:NAME|ARZT|GEBURTSDATUM|ADRESSE|TELEFON|E-MAIL|NUMMER)\]/g;
/** Relation/role words that precede names but are not names. */
const ROLE = new Set(
  "Tochter Sohn Ehemann Ehefrau Ehegatte Ehegattin Mutter Vater Bruder Schwester Enkel Enkelin Nichte Neffe Partner Partnerin Lebensgefährte Lebensgefährtin Betreuer Betreuerin Nachbar Nachbarin Hausarzt Hausärztin Pflegekraft Pfleger Pflegerin Pflegedienst Angehörige Angehöriger Ehemannes Notarzt Notärztin Sanitäter Rettungsdienst Morbus Syndrom Zeichen Typ Grad Stadium".split(" "),
);
const TRIGGER = ["Herr", "Herrn", "Frau", "Patient", "Patientin", "Patienten"];

/** A labelled span with character offsets in the text that was given to the model. */
export interface ModelSpan { start: number; end: number; label: string }

// ---------- Protection and replacement ----------

/** Ranges the model may never replace (placeholders, service date, times, ages, codes, values, protected words). */
export function protectedRanges(text: string, words = true): Array<[number, number]> {
  const r: Array<[number, number]> = [];
  const add = (re: RegExp) => { for (const m of text.matchAll(re)) r.push([m.index!, m.index! + m[0].length]); };
  add(PLACEHOLDER);
  const q = findServiceDateEvidence(text).quote;
  if (q) for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + 1)) r.push([i, i + q.length]);
  add(/\b(?:[01]?\d|2[0-3])[:.][0-5]\d(?:\s*Uhr)?\b|\b\d{1,2}\s*Uhr\b/g); // times
  // Dates of any form, years: the model may never remove a date (birth dates: rule filter only).
  const MONTH = "(?:Jan(?:uar|\\.)?|Feb(?:ruar|\\.)?|März|Mär\\.?|Apr(?:il|\\.)?|Mai|Jun(?:i|\\.)?|Jul(?:i|\\.)?|Aug(?:ust|\\.)?|Sep(?:tember|t?\\.)|Okt(?:ober|\\.)?|Nov(?:ember|\\.)?|Dez(?:ember|\\.)?)";
  add(/\b\d{1,2}\.\s?\d{1,2}\.(?:\s?\d{2,4}\b)?/g); // 11.02.2028, 11.02.28, 11.02.
  add(/\b\d{4}-\d{1,2}-\d{1,2}\b/g); // ISO
  add(/\b\d{1,2}[/.]\d{4}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g); // 02/2028, 02.2028, 2/11/28
  add(new RegExp(String.raw`(?:\b\d{1,2}\.?\s*)?${MONTH}(?![\p{L}])(?:\s*\d{2,4}\b)?`, "gu")); // 3. Mai 1972, Mai 1972
  add(/(?<![\d\-/][ \t]?|\d)(?:1[89]|20|21)\d{2}(?![ \t]?[\-/]?[ \t]?\d|\d)/g); // years, not inside phone numbers
  add(/\b\d{1,3}\s*-?\s*(?:jährig\w*|Jahre?n?\b|J\.|LJ\b|Lebensjahr\w*|Monate?n?\b|Wochen\b)/g); // ages
  add(/\b[A-TV-Z]\d{2}(?:\.\d{1,2})?(?:\s*[GVAZ]\b)?/g); // ICD-10
  add(/(?<!\d|\d[,.])\d{5}(?!\d|[,.]\d)/g); // EBM/GOÄ codes (five digits)
  add(/\d+(?:[.,]\d+)?\s*(?:%|‰|°C|mmHg|mg\/dl|mg\/l|g\/dl|g\/l|mmol\/l|µmol\/l|U\/l|IU\/l|ng\/ml|pg\/ml|\/µl|\/nl|mval\/l|ml|mg|µg|l\/min|kg|cm|mm|bpm|min|h|Std\.?|Tage?n?)(?![\p{L}])/gu); // values with unit
  add(/\b(?:Leukozyten|Leukos|Erythrozyten|Thrombozyten|Thrombos|Hämoglobin|Hb|Hk|CRP|PCT|Kreatinin|Harnstoff|Kalium|Natrium|Glukose|BZ|GCS|NRS|VAS|Troponin|D-Dimere|INR|Quick|pH|pO2|pCO2|SpO2|BE|HCO3|Laktat|Lipase|GOT|GPT|GGT|AP|Bilirubin|TSH|HbA1c|NT-proBNP|proBNP|BNP|CK|LDH|RR|HF|AF|Temp)\b[:\s=]*\d+(?:[.,]\d+)?/g); // lab values
  add(/\b\d+\s+(?:Ableitungen|Stiche|Nähte|Einzelknopfnähte|Punkte)\b/g);
  if (words) for (const m of text.matchAll(/\p{L}[\p{L}'-]*/gu)) {
    const w = m[0].replace(/s$/, "");
    if (PROTECTED.has(m[0]) || PROTECTED.has(w) || STOP.has(m[0]) || ROLE.has(m[0]) || TRIGGER.includes(m[0]))
      r.push([m.index!, m.index! + m[0].length]);
  }
  return r;
}

function subtract(s: number, e: number, prot: Array<[number, number]>): Array<[number, number]> {
  let parts: Array<[number, number]> = [[s, e]];
  for (const [ps, pe] of prot) {
    if (pe <= s || ps >= e) continue;
    parts = parts.flatMap(([a, b]) => (pe <= a || ps >= b ? [[a, b]] : ([[a, Math.min(b, ps)], [Math.max(a, pe), b]] as Array<[number, number]>).filter(([x, y]) => y > x)));
  }
  return parts;
}

/** Trim surrounding whitespace and punctuation. */
function trim(text: string, a: number, b: number): [number, number] {
  while (a < b && /[\s,;:()"„“'.\-–/]/.test(text[a]!)) a++;
  while (b > a && /[\s,;:()"„“'\-–/]/.test(text[b - 1]!)) b--;
  while (b > a && text[b - 1] === "." && !/\d/.test(text[b - 2] ?? "")) b--; // sentence dot (dates end in digits)
  return [a, b];
}

export interface Replacement { start: number; end: number; kind: Kind; label: string }

/** Decide which model spans become placeholders (pure; exported for tests). */
export function planReplacements(text: string, spans: ModelSpan[]): Replacement[] {
  const prot = protectedRanges(text);
  const protAddr = protectedRanges(text, false); // street names may start with "Am", "Im" …
  const pieces: Replacement[] = [];
  for (const sp of spans) {
    const kind = LABEL_KIND[sp.label];
    if (!kind) continue;
    for (const [a0, b0] of subtract(sp.start, sp.end, kind === "adresse" && sp.label === "STREET" ? protAddr : prot)) {
      const [a, b] = trim(text, a0, b0);
      if (b <= a) continue;
      const s = text.slice(a, b);
      if (!/[\p{L}\d]/u.test(s)) continue;
      if (kind === "name" && (!/^\p{Lu}/u.test(s) || /^[\d\s.,/-]+$/.test(s))) continue;
      if (kind === "name" && s.split(/\s+/).every((w) => STOP.has(w) || PROTECTED.has(w) || ROLE.has(w))) continue;
      pieces.push({ start: a, end: b, kind, label: sp.label });
    }
  }
  pieces.sort((x, y) => x.start - y.start || y.end - x.end);
  // CITY only directly next to ZIPCODE/STREET (or an address placeholder).
  const gapOk = (g: string) => /^[ \t,]*$/.test(g);
  const isAddrNeighbour = (p: Replacement) => {
    const before = text.slice(0, p.start).match(/\[ADRESSE\][ \t,]*$/);
    const after = text.slice(p.end).match(/^[ \t,]*\[ADRESSE\]/);
    if (before || after) return true;
    return pieces.some((q) => q !== p && (q.label === "ZIPCODE" || q.label === "STREET" || q.label === "BUILDINGNUMBER") &&
      ((q.end <= p.start && gapOk(text.slice(q.end, p.start))) || (p.end <= q.start && gapOk(text.slice(p.end, q.start)))));
  };
  const kept = pieces.filter((p) => p.label !== "CITY" || isAddrNeighbour(p));
  // Drop overlaps (keep the first/longest).
  const out: Replacement[] = [];
  for (const p of kept) {
    const last = out[out.length - 1];
    if (last && p.start < last.end) continue;
    out.push(p);
  }
  return out;
}

/**
 * Apply model spans to rule-cleaned text: replace accepted spans, merge directly adjacent
 * pieces of the same kind (also into an adjacent existing placeholder), then replace every
 * further occurrence of recognised surnames. Idempotent: placeholders are protected.
 */
export function applyModelSpans(text: string, spans: ModelSpan[]): { text: string; counts: DeidCounts } {
  const counts: DeidCounts = { name: 0, arzt: 0, geburtsdatum: 0, adresse: 0, telefon: 0, email: 0, nummer: 0 };
  const reps = planReplacements(text, spans);
  const surnames = new Set<string>();
  for (const r of reps)
    if (r.label === "LASTNAME")
      for (const w of text.slice(r.start, r.end).split(/[\s,]+/))
        if (/^\p{Lu}[\p{Ll}ß]+(?:-\p{Lu}[\p{Ll}ß]+)?$/u.test(w) && !PROTECTED.has(w) && !STOP.has(w) && !ROLE.has(w)) surnames.add(w);
  // Group adjacent same-kind pieces.
  const groups: Array<{ start: number; end: number; kind: Kind }> = [];
  for (const r of reps) {
    const g = groups[groups.length - 1];
    if (g && g.kind === r.kind && /^[ \t,-]*$/.test(text.slice(g.end, r.start)) && !/,/.test(text.slice(g.end, r.start))) g.end = r.end;
    else groups.push({ start: r.start, end: r.end, kind: r.kind });
  }
  let out = "";
  let pos = 0;
  for (const g of groups) {
    let s = g.start;
    let e = g.end;
    const ph = PH[g.kind];
    // Absorb an adjacent identical placeholder ("[ADRESSE] 11" → "[ADRESSE]").
    const before = text.slice(pos, s);
    const mb = before.match(new RegExp(`${ph.replace(/[[\]-]/g, "\\$&")}[ \\t]*$`));
    if (mb) s -= mb[0].length;
    const ma = text.slice(e).match(new RegExp(`^[ \\t]*${ph.replace(/[[\]-]/g, "\\$&")}`));
    if (ma) e += ma[0].length;
    out += text.slice(pos, s) + ph;
    pos = e;
    counts[g.kind]++;
  }
  out += text.slice(pos);
  for (const n of surnames) {
    const esc = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(String.raw`(?<![\p{L}\[])${esc}(?:s|')?(?![\p{L}])`, "gu"), () => {
      counts.name++;
      return PH.name;
    });
  }
  return { text: out, counts };
}
