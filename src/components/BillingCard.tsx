import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { getLabels } from "@/lib/labels.functions";
import { appSets, BILLING_KEY, getBilling, PILOT_KEY, saveBilling } from "@/lib/billing";
import { compareCase, normalizeBilling, size, unitEuro, type Review, type System } from "@/lib/pilot";
import type { AnalyzeResult } from "@/lib/analyze.server";
import { cn } from "@/lib/utils";

export const eur = (n: number) => `${n.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const FACTOR_TIP = "GOÄ-Steigerungsfaktoren werden entfernt und nicht verglichen.";

/** Labels: from the analysis where possible, else from the server catalogue ("unbekannt" if absent). */
export function useLabels(ids: string[], known: Record<string, string>) {
  const fetchLabels = useServerFn(getLabels);
  const missing = [...new Set(ids)].filter((id) => !known[id]).sort();
  const { data } = useQuery({
    queryKey: ["labels", missing],
    queryFn: () => fetchLabels({ data: { ids: missing } }),
    enabled: missing.length > 0,
    staleTime: Infinity,
  });
  return (id: string) => known[id] ?? (data ? (data[id] ?? "unbekannt") : "");
}

const NEXT: Record<string, Review | undefined> = { "": "berechtigt", berechtigt: "unberechtigt", unberechtigt: undefined };

export function BillingCard({
  caseId,
  result,
  system,
  age,
  checked,
}: {
  caseId: string;
  result: AnalyzeResult;
  system: System;
  age: number | null;
  checked: string[];
}) {
  const qc = useQueryClient();
  const { data: stored, isFetched } = useQuery({ queryKey: BILLING_KEY(caseId), queryFn: () => getBilling(caseId) });
  const [raw, setRaw] = useState("");
  const [independent, setIndependent] = useState(true);
  const [review, setReview] = useState<Record<string, Review>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const loaded = useRef<string | null>(null);
  useEffect(() => {
    if (!isFetched || loaded.current === caseId) return;
    loaded.current = caseId;
    setRaw(stored?.raw ?? "");
    setIndependent(stored?.independent ?? true);
    setReview(stored?.review ?? {});
  }, [isFetched, stored, caseId]);

  const norm = useMemo(() => normalizeBilling(raw, system), [raw, system]);
  const sets = useMemo(() => appSets(result, checked, null), [result, checked]);
  const cmp = compareCase({ id: caseId, setting: "", system, age, V: sets.V, S: sets.S, E: sets.E, I: norm.ids, review, independent: true });
  const label = useLabels([...cmp.A.keys(), ...cmp.I.keys()], sets.labels);

  // Autosave (debounced) once the stored row has been loaded.
  const dirty = useRef(false);
  useEffect(() => {
    if (loaded.current !== caseId) return;
    if (!dirty.current) return;
    const t = setTimeout(() => {
      saveBilling({ case_id: caseId, billed: norm.ids, raw, independent, review })
        .then(() => {
          setMsg("gespeichert");
          qc.invalidateQueries({ queryKey: PILOT_KEY });
          qc.invalidateQueries({ queryKey: BILLING_KEY(caseId) });
        })
        .catch(() => setMsg("konnte nicht gespeichert werden"));
    }, 700);
    return () => clearTimeout(t);
  }, [caseId, raw, independent, review, norm.ids, qc]);
  const touch = () => {
    dirty.current = true;
    setMsg(null);
  };

  const euro = (id: string, n: number) => (unitEuro(id, age) ?? 0) * n;
  const chips: { id: string; n: number; kind: "both" | "app" | "ist" }[] = [
    ...[...cmp.both].map(([id, n]) => ({ id, n, kind: "both" as const })),
    ...[...cmp.onlyApp].map(([id, n]) => ({ id, n, kind: "app" as const })),
    ...[...cmp.onlyIst].map(([id, n]) => ({ id, n, kind: "ist" as const })),
  ];
  const sum = (b: Map<string, number>) => [...b].reduce((s, [id, n]) => s + euro(id, n), 0);
  const diff = sum(cmp.A) - sum(cmp.I);
  const total = new Set([...cmp.A.keys(), ...cmp.I.keys()]).size;

  return (
    <details className="group rounded-2xl border bg-card shadow-sm" open={!!stored?.billed?.length || undefined}>
      <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3">
        <span className="font-semibold">Echte Abrechnung (Pilot)</span>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          {msg}
          <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <div className="space-y-3 border-t px-5 py-4 text-sm">
        <input
          value={raw}
          onChange={(e) => {
            setRaw(e.target.value);
            touch();
          }}
          placeholder="z. B. E01210 E01223 E13256"
          title={FACTOR_TIP}
          aria-label="Tatsächlich abgerechnete Ziffern"
          className="h-10 w-full rounded-xl border bg-background px-3 font-mono text-sm outline-none focus:ring-2 focus:ring-ring"
        />
        <label className="flex items-center gap-2">
          <Checkbox
            checked={independent}
            onCheckedChange={(c) => {
              setIndependent(!!c);
              touch();
            }}
          />
          ohne Kenntnis des App-Vorschlags erstellt
        </label>
        {norm.ignored.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Ignoriert (setzt die KV automatisch zu): {[...new Set(norm.ignored)].join(", ")}
          </p>
        )}
        {norm.ids.length > 0 && (
          <>
            <div className="flex flex-wrap gap-1.5">
              {chips.map(({ id, n, kind }) => {
                const r = review[id];
                const code = id.split(":")[1];
                return (
                  <button
                    key={`${kind}:${id}`}
                    type="button"
                    disabled={kind === "both"}
                    title={`${label(id)}${kind === "app" ? " · nur App" : kind === "ist" ? " · nur Abrechnung" : " · beide"}${kind !== "both" ? " – klicken: berechtigt / unberechtigt / offen" : ""}`}
                    onClick={() => {
                      const nx = NEXT[r ?? ""];
                      const copy = { ...review };
                      if (nx) copy[id] = nx;
                      else delete copy[id];
                      setReview(copy);
                      touch();
                    }}
                    className={cn(
                      "rounded-full border px-2.5 py-1 font-mono text-xs",
                      kind === "both" && "border-success/30 bg-success/10 text-success",
                      kind === "app" && "border-warning-foreground/30 bg-warning text-warning-foreground",
                      kind === "ist" && "border-destructive/30 bg-destructive/10 text-destructive",
                    )}
                  >
                    {r === "berechtigt" ? "✓ " : r === "unberechtigt" ? "✗ " : ""}
                    {code}
                    {n > 1 ? ` ×${n}` : ""} · {eur(euro(id, n))}
                  </button>
                );
              })}
            </div>
            <p className="text-muted-foreground">
              {cmp.both.size} von {total} gleich · App {diff >= 0 ? "+" : "−"}
              {eur(Math.abs(diff))}
              {size(cmp.onlyApp) + size(cmp.onlyIst) > 0 && !cmp.resolved && " · Abweichungen offen"}
            </p>
          </>
        )}
      </div>
    </details>
  );
}
