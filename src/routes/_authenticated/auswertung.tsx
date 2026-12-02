import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { listPilot, PILOT_KEY, setReview, type PilotRow } from "@/lib/billing";
import { compareCase, deviationsByCode, pilotCsv, pilotMetrics, unitEuro, type Basis, type Review } from "@/lib/pilot";
import { eur, useLabels } from "@/components/BillingCard";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/auswertung")({
  head: () => ({
    meta: [
      { title: "Auswertung – Lisas Liste (Pilot)" },
      { name: "description", content: "Pilot-Abgleich: App-Vorschlag gegen die tatsächliche Abrechnung, Abweichungen klären." },
      { property: "og:title", content: "Auswertung – Lisas Liste" },
      { property: "og:description", content: "Pilot-Abgleich von App-Vorschlag und echter Abrechnung." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

function Page() {
  return <Auswertung />;
}

const pct = (x: number | null) => (x === null ? "—" : `${(x * 100).toLocaleString("de-DE", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} %`);
const ci = (c: [number, number] | null) => (c ? `${pct(c[0])}–${pct(c[1])}` : "");

function Seg<T extends string>({ v, set, opts, label }: { v: T; set: (x: T) => void; opts: [T, string][]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border bg-muted/60 p-1">
      {opts.map(([k, l]) => (
        <button
          key={k}
          role="radio"
          aria-checked={v === k}
          onClick={() => set(k)}
          className={cn("rounded-md px-3 py-1 text-sm font-medium", v === k ? "bg-card shadow-sm ring-1 ring-border" : "text-muted-foreground")}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

function Kpi({ label, value, sub, tip }: { label: string; value: string; sub?: string; tip?: string }) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3" title={tip}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-mono text-xl font-bold tabular-nums">{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

function Auswertung() {
  const qc = useQueryClient();
  const { data = [], isLoading, error } = useQuery({ queryKey: PILOT_KEY, queryFn: listPilot });
  const [setting, setSetting] = useState<"all" | "kv" | "na">("all");
  const [system, setSystem] = useState<"EBM" | "GOAE">("EBM");
  const [onlyIndependent, setOnlyIndependent] = useState(false);
  const [basis, setBasis] = useState<Basis>("V");
  const [blind, setBlind] = useState(false);

  const rows = useMemo(
    () =>
      data.filter(
        (c) => c.system === system && (setting === "all" || c.setting === setting) && (!onlyIndependent || c.independent),
      ),
    [data, setting, system, onlyIndependent],
  );
  const m = useMemo(() => pilotMetrics(rows, basis), [rows, basis]);
  const byCode = useMemo(() => deviationsByCode(rows, basis), [rows, basis]);
  const open = useMemo(
    () =>
      rows.flatMap((c) => {
        const r = compareCase(c, basis);
        return r.deviations
          .filter((id) => !c.review[id])
          .map((id) => ({ c, id, src: r.onlyApp.has(id) ? "App" : "Abrechnung", n: r.onlyApp.get(id) ?? r.onlyIst.get(id) ?? 1 }));
      }),
    [rows, basis],
  );
  const known = useMemo(() => Object.assign({}, ...rows.map((r) => r.labels)) as Record<string, string>, [rows]);
  const label = useLabels(
    rows.flatMap((r) => [...r.I, ...r.V, ...r.S]),
    known,
  );

  const decide = async (c: PilotRow, id: string, v: Review) => {
    await setReview(c.id, { ...c.review, [id]: v });
    qc.invalidateQueries({ queryKey: PILOT_KEY });
  };
  const download = () => {
    const blob = new Blob([pilotCsv(rows, label)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pilot-auswertung-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };
  const r = m.resolved;
  const fmtDate = (s?: string | null) => (s ? new Date(s.length === 16 ? `${s}:00` : s).toLocaleDateString("de-DE") : "");

  return (
    <div className="min-h-screen pb-16 text-[15px]">
      <header className="sticky top-0 z-20 border-b bg-card/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-6 py-3">
          <Link to="/" className="text-sm font-medium text-primary hover:underline">
            ← Arbeitsseite
          </Link>
          <h1 className="text-base font-semibold">Auswertung (Pilot)</h1>
          <div className="ml-auto flex flex-wrap items-center gap-3">
            <Seg v={setting} set={setSetting} label="Einrichtung" opts={[["all", "Alle"], ["kv", "KV"], ["na", "Notaufnahme"]]} />
            <Seg v={system} set={setSystem} label="Gebührenordnung" opts={[["EBM", "EBM"], ["GOAE", "GOÄ"]]} />
            <Seg v={basis} set={setBasis} label="Vergleichsbasis" opts={[["V", "Vorschlag"], ["S", "Auswahl"]]} />
            <label className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" checked={onlyIndependent} onChange={(e) => setOnlyIndependent(e.target.checked)} />
              nur unabhängige Ist
            </label>
            <Button variant="outline" size="sm" onClick={download} disabled={!rows.length}>
              CSV herunterladen
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-6 px-6 py-5">
        {isLoading && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />}
        {error && <p role="alert" className="text-destructive">Auswertung konnte nicht geladen werden.</p>}
        {!isLoading && rows.length === 0 && (
          <p className="text-muted-foreground">Noch keine Fälle mit eingetragener echter Abrechnung für diese Auswahl.</p>
        )}
        {rows.length > 0 && (
          <>
            <section className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
              <Kpi label="Fälle" value={String(m.cases)} sub={`exakt gleich ${m.exact}/${m.cases}`} />
              <Kpi label="Treffer" value={pct(m.recall)} sub={ci(m.recallCI)} tip="95-%-Wilson-Intervall, ohne Cluster-Korrektur" />
              <Kpi label="Präzision" value={pct(m.precision)} sub={ci(m.precisionCI)} tip="95-%-Wilson-Intervall, ohne Cluster-Korrektur" />
              <Kpi label="F1" value={m.f1 === null ? "—" : m.f1.toFixed(2).replace(".", ",")} sub={`erkannt ${pct(m.detected)}`} tip="Erkannt: Anteil der Ist-Ziffern, die die App überhaupt gefunden hat (auch ohne Vorauswahl)" />
              <Kpi label="Euro Ist / App" value={eur(m.euroIst)} sub={`App ${eur(m.euroApp)}`} />
              <Kpi label="Differenz App − Ist" value={eur(m.euroDiff)} sub={`Ø ${eur(m.euroDiffAvg ?? 0)} je Fall`} />
            </section>
            <section className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
              <Kpi label="Geklärte Fälle" value={`${r.cases}/${m.cases}`} sub={`geklärte Wahrheit ${r.T} Ziffern`} />
              <Kpi label="App gegen Wahrheit" value={pct(r.appPrecision)} sub={`Treffer ${pct(r.appRecall)}`} tip="Präzision / Treffer" />
              <Kpi label="Abrechnung gegen Wahrheit" value={pct(r.billPrecision)} sub={`Treffer ${pct(r.billRecall)}`} tip="Präzision / Treffer" />
              <Kpi label="Bestätigtes Mehrerlöspotenzial" value={eur(r.potential)} sub={`Ø ${eur(r.potentialAvg ?? 0)} je Fall`} />
              <Kpi label="App-Lücken" value={eur(r.gaps)} />
              <Kpi label="Fehlabrechnung" value={eur(r.misbilled)} tip="Regressrisiko" />
            </section>

            <section className="rounded-2xl border bg-card shadow-sm">
              <div className="flex items-center justify-between border-b px-5 py-3">
                <h2 className="font-semibold">Offene Abweichungen ({open.length})</h2>
                <label className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" checked={blind} onChange={(e) => setBlind(e.target.checked)} />
                  Quelle ausblenden
                </label>
              </div>
              {open.length === 0 ? (
                <p className="px-5 py-6 text-sm text-muted-foreground">Alle Abweichungen geklärt.</p>
              ) : (
                <ul className="divide-y">
                  {open.map(({ c, id, src, n }) => (
                    <li key={`${c.id}:${id}`} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium">{c.title}</span>{" "}
                        <span className="text-muted-foreground">{fmtDate(c.service_at ?? c.created_at)}</span>
                      </span>
                      <span className="font-mono font-bold">
                        {id.split(":")[1]}
                        {n > 1 ? ` ×${n}` : ""}
                      </span>
                      <span className="w-56 truncate text-muted-foreground">{label(id)}</span>
                      <span className="w-20 text-right font-mono">{eur((unitEuro(id, c.age) ?? 0) * n)}</span>
                      {!blind && <span className="w-24 text-xs text-muted-foreground">nur {src}</span>}
                      <Button size="sm" variant="outline" onClick={() => decide(c, id, "berechtigt")}>
                        berechtigt
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => decide(c, id, "unberechtigt")}>
                        nicht berechtigt
                      </Button>
                      <a href={`/?fall=${c.id}`} className="text-primary hover:underline">
                        Fall
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border bg-card shadow-sm">
              <h2 className="border-b px-5 py-3 font-semibold">Abweichungen nach Ziffer</h2>
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-5 py-2">Ziffer</th>
                    <th>Kurzlabel</th>
                    <th className="text-right">nur App</th>
                    <th className="text-right">nur Ist</th>
                    <th className="px-5 text-right">Euro-Saldo (App − Ist)</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {byCode.map((x) => (
                    <tr key={x.id}>
                      <td className="px-5 py-2 font-mono font-bold">{x.id.split(":")[1]}</td>
                      <td className="text-muted-foreground">{label(x.id)}</td>
                      <td className="text-right font-mono">{x.app}</td>
                      <td className="text-right font-mono">{x.ist}</td>
                      <td className="px-5 text-right font-mono">{eur(x.euro)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
