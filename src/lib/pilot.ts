// Pilot comparison "App-Vorschlag gegen echte Abrechnung". Pure, browser-safe (no catalogue import).
import { feeEuro } from "./fees";

export type Review = "berechtigt" | "unberechtigt";
export type System = "EBM" | "GOAE";

/** Codes the KV adds automatically – ignored in the actual billing input. */
export const KV_AUTO = new Set(["03040", "32001"]);

export interface Normalized {
  ids: string[];
  ignored: string[];
}

const splitCount = (tok: string): [string, number] => {
  let m = /^(\d{1,2})[x×](\S+)$/i.exec(tok);
  // Convention: the number before the x is the count, unless it is clearly the (longer) code.
  if (m && m[2]!.length >= m[1]!.length) return [m[2]!, Number(m[1])];
  m = /^(\S+?)[x×](\d{1,2})$/i.exec(tok);
  if (m) return [m[1]!, Number(m[2])];
  m = /^(\d{1,2})[x×](\S+)$/i.exec(tok);
  if (m) return [m[2]!, Number(m[1])];
  return [tok, 1];
};

/**
 * Normalises a pasted billing line into ids like "EBM:01210" (repeated for counts).
 * GOÄ factors ("*2,3", "x2,3", "(2,3)", "2,3") are removed first and never compared.
 */
export function normalizeBilling(raw: string, system: System): Normalized {
  const s = raw
    .replace(/[*x×]\s*\d+,\d+/gi, " ")
    .replace(/\(\s*\d+(?:,\d+)?\s*\)/g, " ")
    .replace(/(^|[\s;])\d+,\d+(?=$|[\s;])/g, "$1 ")
    .replace(/(\S)\s+([x×]\d{1,2})(?=$|[\s,;])/gi, "$1$2")
    .replace(/(^|[\s,;])(\d{1,2}[x×])\s+(?=\S)/gi, "$1$2");
  const ids: string[] = [];
  const ignored: string[] = [];
  for (const t of s.split(/[\s,;]+/).filter(Boolean)) {
    const [tok, n] = splitCount(t);
    const count = Math.min(Math.max(n, 1), 20);
    let id: string;
    if (system === "EBM") {
      let c = tok.toUpperCase().replace(/^E(?=\d{5}[A-Z]?$)/, "");
      if (/^\d{5}$/.test(c)) {
        if (/^0300[1-5]$/.test(c)) c = "03000";
        if (KV_AUTO.has(c)) {
          ignored.push(c);
          continue;
        }
        id = `EBM:${c}`;
      } else if (/^\d{5}[A-Z]$/.test(c)) id = `SNR:${c}`;
      else id = `EBM:${c}`;
    } else {
      const u = tok.toUpperCase();
      if (/^([A-K]|K[12])$/.test(u)) id = `GOAE:${u}`;
      else if (/^\d+[A-Z]?$/.test(u)) id = `GOAE:${u.replace(/^0+(?=\d)/, "").toLowerCase()}`;
      else id = `GOAE:${tok}`;
    }
    for (let i = 0; i < count; i++) ids.push(id);
  }
  return { ids, ignored };
}

// --- multisets -----------------------------------------------------------------------

export type Bag = Map<string, number>;
export const bag = (ids: string[]): Bag => {
  const m: Bag = new Map();
  for (const id of ids) m.set(id, (m.get(id) ?? 0) + 1);
  return m;
};
export const size = (b: Bag) => [...b.values()].reduce((a, n) => a + n, 0);
export const bagMin = (a: Bag, b: Bag): Bag => {
  const m: Bag = new Map();
  for (const [k, n] of a) {
    const x = Math.min(n, b.get(k) ?? 0);
    if (x > 0) m.set(k, x);
  }
  return m;
};
export const bagMinus = (a: Bag, b: Bag): Bag => {
  const m: Bag = new Map();
  for (const [k, n] of a) {
    const x = n - (b.get(k) ?? 0);
    if (x > 0) m.set(k, x);
  }
  return m;
};
const euroOf = (b: Bag, age: number | null) => {
  let s = 0;
  for (const [k, n] of b) s += (feeEuro(k, 1, age)?.max ?? 0) * n;
  return s;
};
export const unitEuro = (id: string, age: number | null) => feeEuro(id, 1, age)?.max ?? null;

// --- per case --------------------------------------------------------------------------

export interface PilotCase {
  id: string;
  title?: string;
  created_at?: string;
  service_at?: string | null;
  setting: string;
  system: string;
  age: number | null;
  sex?: string | null;
  follow?: boolean | null;
  /** Vorschlag, Auswahl, erkannt, Ist (ids repeated for counts). */
  V: string[];
  S: string[];
  E: string[];
  I: string[];
  review: Record<string, Review>;
  independent: boolean;
  rulesVersion?: string | null;
  catalogVersion?: string | null;
}
export type Basis = "V" | "S";

export function compareCase(c: PilotCase, basis: Basis = "V") {
  const A = bag(basis === "V" ? c.V : c.S);
  const I = bag(c.I);
  const both = bagMin(A, I);
  const onlyApp = bagMinus(A, I);
  const onlyIst = bagMinus(I, A);
  const deviations = [...new Set([...onlyApp.keys(), ...onlyIst.keys()])];
  const resolved = deviations.every((k) => c.review[k] === "berechtigt" || c.review[k] === "unberechtigt");
  return { A, I, both, onlyApp, onlyIst, deviations, resolved };
}

export function wilson(k: number, n: number, z = 1.96): [number, number] | null {
  if (n <= 0) return null;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
const r2 = (n: number) => Math.round(n * 100) / 100;

export function pilotMetrics(cases: PilotCase[], basis: Basis = "V") {
  let both = 0, nA = 0, nI = 0, exact = 0, detected = 0, eI = 0, eA = 0;
  let resolvedN = 0, rBoth = 0, rA = 0, rI = 0, appOk = 0, istOk = 0, T = 0;
  let potential = 0, gaps = 0, misbilled = 0;
  for (const c of cases) {
    const r = compareCase(c, basis);
    const b = size(r.both);
    both += b;
    nA += size(r.A);
    nI += size(r.I);
    if (size(r.onlyApp) === 0 && size(r.onlyIst) === 0) exact++;
    detected += size(bagMin(bag(c.E), r.I));
    eI += euroOf(r.I, c.age);
    eA += euroOf(r.A, c.age);
    if (!r.resolved) continue;
    resolvedN++;
    const ok = (src: Bag, v: Review) => new Map([...src].filter(([k]) => c.review[k] === v));
    const aOk = ok(r.onlyApp, "berechtigt");
    const iOk = ok(r.onlyIst, "berechtigt");
    const iBad = ok(r.onlyIst, "unberechtigt");
    rBoth += b;
    rA += size(r.A);
    rI += size(r.I);
    appOk += size(aOk);
    istOk += size(iOk);
    T += b + size(aOk) + size(iOk);
    potential += euroOf(aOk, c.age);
    gaps += euroOf(iOk, c.age);
    misbilled += euroOf(iBad, c.age);
  }
  const recall = ratio(both, nI);
  const precision = ratio(both, nA);
  return {
    cases: cases.length,
    both,
    nApp: nA,
    nIst: nI,
    recall,
    precision,
    f1: recall !== null && precision !== null && recall + precision > 0 ? (2 * recall * precision) / (recall + precision) : null,
    exact,
    detected: ratio(detected, nI),
    euroIst: r2(eI),
    euroApp: r2(eA),
    euroDiff: r2(eA - eI),
    euroDiffAvg: cases.length ? r2((eA - eI) / cases.length) : null,
    recallCI: wilson(both, nI),
    precisionCI: wilson(both, nA),
    resolved: {
      cases: resolvedN,
      T,
      appPrecision: ratio(rBoth + appOk, rA),
      appRecall: ratio(rBoth + appOk, T),
      billPrecision: ratio(rBoth + istOk, rI),
      billRecall: ratio(rBoth + istOk, T),
      potential: r2(potential),
      potentialAvg: resolvedN ? r2(potential / resolvedN) : null,
      gaps: r2(gaps),
      misbilled: r2(misbilled),
    },
  };
}

/** Deviations by code: only-App/only-Ist counts and Euro balance (App − Ist), top n by |balance|. */
export function deviationsByCode(cases: PilotCase[], basis: Basis = "V", top = 20) {
  const m = new Map<string, { id: string; app: number; ist: number; euro: number }>();
  for (const c of cases) {
    const r = compareCase(c, basis);
    for (const [src, sign] of [[r.onlyApp, 1], [r.onlyIst, -1]] as const)
      for (const [k, n] of src) {
        const x = m.get(k) ?? { id: k, app: 0, ist: 0, euro: 0 };
        if (sign > 0) x.app += n;
        else x.ist += n;
        x.euro = r2(x.euro + sign * n * (unitEuro(k, c.age) ?? 0));
        m.set(k, x);
      }
  }
  return [...m.values()].sort((a, b) => Math.abs(b.euro) - Math.abs(a.euro) || a.id.localeCompare(b.id)).slice(0, top);
}

// --- CSV ------------------------------------------------------------------------------

const de = (n: number | null) => (n === null ? "" : n.toFixed(2).replace(".", ","));
const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const CSV_HEAD = [
  "case_id", "created_at", "service_at", "Einrichtung", "Gebührenordnung", "Alter", "Geschlecht", "Folgekontakt",
  "Ziffer", "Label", "in_vorschlag", "in_auswahl", "in_ist", "Klärung", "Euro", "independent", "rules_version", "catalog_version",
];

/** Long format per case and code; semicolon, decimal comma, UTF-8 with BOM. "Euro" is the unit value. */
export function pilotCsv(cases: PilotCase[], label: (id: string) => string): string {
  const rows = [CSV_HEAD.join(";")];
  for (const c of cases) {
    const V = bag(c.V), S = bag(c.S), I = bag(c.I);
    const ids = [...new Set([...V.keys(), ...S.keys(), ...I.keys()])].sort();
    for (const id of ids)
      rows.push(
        [
          c.id, c.created_at ?? "", c.service_at ?? "", c.setting === "na" ? "Notaufnahme" : "KV-Praxis",
          c.system === "GOAE" ? "GOÄ" : "EBM", c.age ?? "", c.sex ?? "", c.follow ? "ja" : "nein",
          id.split(":")[1], label(id), V.get(id) ?? 0, S.get(id) ?? 0, I.get(id) ?? 0, c.review[id] ?? "",
          de(unitEuro(id, c.age)), c.independent ? "ja" : "nein", c.rulesVersion ?? "", c.catalogVersion ?? "",
        ]
          .map(cell)
          .join(";"),
      );
  }
  return "\uFEFF" + rows.join("\r\n") + "\r\n";
}
