import type { ResultItem } from "@/lib/workbench";
import { feeEuro } from "@/lib/fees";

/** Presentation only: keep analysis and its complete audit trail unchanged. */
export function isVisibleResult(item: Pick<ResultItem, "scoreSource" | "score">, threshold = 0.5, selected = false): boolean {
  return selected || item.scoreSource !== "jev" || item.score === null || item.score >= threshold;
}

export const JEV_THRESHOLDS = [0.5, 0.8, 0.9] as const;

/** Own service the user may consciously set by hand (never preselected). */
export function manualSelectable(item: Pick<ResultItem, "provider" | "state" | "blocked" | "selectable">): boolean {
  if (item.selectable) return true;
  return item.provider === "own" && !item.blocked && (item.state === "belegt" || item.state === "kontext" || item.state === "nicht_belegt");
}

/** Own codes that do not come into question at all (profile/chapter exclusion, included, hard block). */
export function isNotBillable(item: Pick<ResultItem, "provider" | "state" | "blocked" | "selectable">): boolean {
  return item.provider === "own" && !manualSelectable(item);
}

/** Jev documentary probability as whole percent; null when Jev gave no value. */
export function jevPercent(item: Pick<ResultItem, "scoreSource" | "score">): number | null {
  return item.scoreSource === "jev" && item.score !== null ? Math.round(item.score * 100) : null;
}

/** A reviewable own-service match need not yet be selectable. */
export function isMatchingResult(item: Pick<ResultItem, "provider" | "state">): boolean {
  return item.provider === "own" && (item.state === "belegt" || item.state === "kontext");
}

/** Sort using the same total comparison value shown on the row; unknown prices last. */
export function compareResultPrices(
  a: Pick<ResultItem, "id" | "count">,
  b: Pick<ResultItem, "id" | "count">,
  age: number | null = null,
): number {
  const av = feeEuro(a.id, a.count, age)?.max;
  const bv = feeEuro(b.id, b.count, age)?.max;
  if (av === undefined && bv !== undefined) return 1;
  if (bv === undefined && av !== undefined) return -1;
  return (bv ?? 0) - (av ?? 0) || a.id.localeCompare(b.id);
}

// Explicit families, not connected components: conflicts are not transitive.
const ALTERNATIVE_FAMILIES: [string, string[]][] = [
  ["Notfallkontakt", ["EBM:01205", "EBM:01207", "EBM:01210", "EBM:01212"]],
  ["Folgekontakt", ["EBM:01214", "EBM:01216", "EBM:01218"]],
  ["Infusion", ["EBM:02100", "EBM:02101"]],
  ["Wundversorgung", ["EBM:02300", "EBM:02301", "EBM:02302"]],
  ["Blutgasanalyse", ["EBM:13256", "EBM:32247"]],
  ["Punktion", ["EBM:02340", "EBM:02341", "EBM:02342"]],
  ["Katheter", ["EBM:26310", "EBM:26311"]],
  ["Untersuchung", ["GOAE:5", "GOAE:6", "GOAE:7", "GOAE:8"]],
  ["Beratung", ["GOAE:1", "GOAE:3"]],
  ["EKG", ["GOAE:650", "GOAE:651"]],
];

export interface DisplayGroup { key: string; label: string; items: ResultItem[] }

export function groupMatchingResults(items: ResultItem[], age: number | null = null): DisplayGroup[] {
  const remaining = new Map(items.map((it) => [it.id, it]));
  const groups: DisplayGroup[] = [];
  for (const [label, ids] of ALTERNATIVE_FAMILIES) {
    const members = ids.flatMap((id) => { const it = remaining.get(id); return it ? [it] : []; });
    // Every pair must actually conflict in this result. Family names alone grant nothing.
    if (members.length < 2 || !members.every((a) => members.every((b) =>
      a.id === b.id || a.conflicts.includes(b.id) || b.conflicts.includes(a.id)))) continue;
    members.sort((a, b) => compareResultPrices(a, b, age));
    groups.push({ key: ids.join("|"), label, items: members });
    for (const it of members) remaining.delete(it.id);
  }
  for (const it of remaining.values()) groups.push({ key: it.id, label: it.label, items: [it] });
  return groups.sort((a, b) => {
    const first = a.items[0], second = b.items[0];
    return first && second ? compareResultPrices(first, second, age) : 0;
  });
}

export function compactReviewHint(item: ResultItem, commonWarnings: string[] = []): string | null {
  const hint = [...item.notes, ...item.open].find((text) =>
    !commonWarnings.some((w) => w.includes(text) ||
      (/Katalogstand/.test(w) && /Katalogstand/.test(text))));
  return hint ?? null;
}
/** Sum of selected codes; a range stays a range (never silently the maximum). */
export function sumEuro(ids: string[], age: number | null = null): { min: number; max: number } {
  let min = 0,
    max = 0;
  for (const id of ids) {
    const e = feeEuro(id, 1, age);
    if (!e) continue;
    min += e.min;
    max += e.max;
  }
  return { min: Math.round(min * 100) / 100, max: Math.round(max * 100) / 100 };
}

/** A time condition that definitely fails for the chosen service time: hide from main lists. */
export function isTimeExcluded(item: Pick<ResultItem, "notes">): boolean {
  return item.notes.some((n) => n.startsWith("Zeitbedingung nicht erfüllt"));
}

/** Fixed, source-based short distinguishing traits within alternative families. */
export const ALTERNATIVE_TRAITS: Record<string, string> = {
  "EBM:01205": "werktags 07–19 Uhr · nur Abklärung",
  "EBM:01207": "Nacht/Wochenende/Feiertag · nur Abklärung",
  "EBM:01210": "werktags 07–19 Uhr · Behandlung",
  "EBM:01212": "Nacht/Wochenende/Feiertag · Behandlung",
  "EBM:01214": "Folgekontakt werktags 07–19 Uhr",
  "EBM:01216": "Folgekontakt 19–22 Uhr / WE/Feiertag 07–19",
  "EBM:01218": "Folgekontakt 22–07 Uhr / WE/Feiertag nachts",
  "EBM:02100": "Infusion ab 10 Minuten",
  "EBM:02101": "Infusionstherapie ab 60 Minuten",
  "EBM:02300": "kleiner Eingriff",
  "EBM:02301": "Eingriff mit Naht/Exzision",
  "EBM:02302": "größerer Eingriff",
  "EBM:13256": "BGA in Ruhe (Notaufnahme)",
  "EBM:32247": "Blutgase/Säure-Basen (Labor)",
  "EBM:02340": "Punktion I",
  "EBM:02341": "Punktion II (Organe/Gelenke)",
  "EBM:02342": "Punktion Lymphknoten/Schilddrüse etc.",
  "EBM:26310": "Katheter beim Mann",
  "EBM:26311": "Katheter bei der Frau",
  "GOAE:5": "symptombezogene Untersuchung",
  "GOAE:6": "vollständige Untersuchung eines Organsystems",
  "GOAE:7": "vollständige Untersuchung mehrerer Systeme",
  "GOAE:8": "Ganzkörperstatus",
  "GOAE:1": "Beratung",
  "GOAE:3": "eingehende Beratung ≥ 10 Min",
  "GOAE:650": "EKG-Rhythmusstreifen",
  "GOAE:651": "EKG in Ruhe, ≥ 9 Ableitungen",
};

export type FitStatus = "ok" | "open" | "no";
/** Compact fulfilment status shown without a click. */
export function fitStatus(item: ResultItem): { status: FitStatus; reason: string | null } {
  if (item.state === "nicht_belegt" || item.blocked) return { status: "no", reason: item.notes[0] ?? null };
  const missing = item.criteria.find((c) => !c.ok);
  if (item.selectable && !missing && (item.preselect || item.state === "belegt")) return { status: "ok", reason: null };
  return { status: "open", reason: missing?.text ?? compactReviewHint(item) };
}

/** Best realistic option in a group: fulfilled before open before not met, then higher price. Never blocked or unselectable. */
export function recommendedInGroup(items: ResultItem[], age: number | null = null): ResultItem | null {
  const rank = { ok: 0, open: 1, no: 2 } as const;
  const cands = items.filter((it) => it.selectable && !it.blocked && fitStatus(it).status !== "no");
  cands.sort((a, b) => rank[fitStatus(a).status] - rank[fitStatus(b).status] || compareResultPrices(a, b, age));
  return cands[0] ?? null;
}

/** Only codes the practice may bill or consciously set by hand are shown at all. */
export function isShownResult(item: Pick<ResultItem, "provider" | "state" | "blocked" | "selectable" | "notes">): boolean {
  return item.provider === "own" && manualSelectable(item) && !isTimeExcluded(item as never);
}
