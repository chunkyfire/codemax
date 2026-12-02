import { createContext, useContext } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { summarizeSecondOpinion, secondOpinionModelLabel, type SecondOpinion, type SoVerdict } from "@/lib/second-opinion";
import { cn } from "@/lib/utils";

export const SoModelCtx = createContext("google/gemini-3.8-flash");

export const SoCtx = createContext<Map<string, SoVerdict> | null>(null);

const SIGN = { confirmed: "✓", deviation: "≈", not_met: "✕" } as const;
const TONE = { confirmed: "text-muted-foreground", deviation: "text-warning", not_met: "text-destructive" } as const;
const altCode = (id: string | null) => id?.split(":")[1] ?? "";

/** Tiny marker next to the Jev value; reason only for deviations/not met. */
export function SoBadge({ id }: { id: string }) {
  const model = secondOpinionModelLabel(useContext(SoModelCtx));
  const v = useContext(SoCtx)?.get(id);
  if (!v) return null;
  return <span className={cn("text-[11px] leading-tight", TONE[v.verdict])} title={`Zweitmeinung ${model}: ${v.reason}`}>{model.startsWith("Gemini") ? "Gemini" : "GPT"} {SIGN[v.verdict]}</span>;
}

export function SoReason({ id }: { id: string }) {
  const model = secondOpinionModelLabel(useContext(SoModelCtx));
  const v = useContext(SoCtx)?.get(id);
  if (!v || v.verdict === "confirmed") return null;
  return <span className={cn("block truncate text-xs", TONE[v.verdict])} title={v.reason}>
    {model.startsWith("Gemini") ? "Gemini" : "GPT"}: {v.verdict === "deviation" && v.alternative ? `eher ${altCode(v.alternative)} – ` : ""}{v.reason}
  </span>;
}

export function SoDetail({ id }: { id: string }) {
  const model = secondOpinionModelLabel(useContext(SoModelCtx));
  const v = useContext(SoCtx)?.get(id);
  if (!v) return null;
  return <div className="mt-1 border-t pt-1">
    <p className="font-medium">Zweitmeinung ({model}) <span className={TONE[v.verdict]}>{SIGN[v.verdict]}</span></p>
    {v.criteria.map((c, i) => <p key={i} className="flex gap-1.5">
      <span className={c.met ? "text-primary" : "text-destructive"}>{c.met ? "✓" : "✕"}</span>
      <span className="line-clamp-1" title={c.quote ? `${c.text} – „${c.quote}“` : c.text}>{c.text}{c.quote && <i className="text-muted-foreground"> „{c.quote}“</i>}</span>
    </p>)}
  </div>;
}

export function SecondOpinionBar({ so, stale, loading, error, onRun }: {
  so: SecondOpinion | null; stale: boolean; loading: boolean; error: string | null; onRun: () => void;
}) {
  const s = summarizeSecondOpinion(so);
  return <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-3 py-2 text-xs" aria-live="polite">
    {loading ? <span className="flex items-center gap-1.5 text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />Zweitmeinung wird erstellt …</span>
      : error ? <span role="alert" className="text-destructive">{error}</span>
      : so && !stale ? <span className="text-muted-foreground">Zweitmeinung: <b className="text-foreground">{s.confirmed}</b> bestätigt · <b className={s.deviation ? "text-warning" : ""}>{s.deviation}</b> abweichend · <b className={s.not_met ? "text-destructive" : ""}>{s.not_met}</b> nicht erfüllt · <b>{s.additional}</b> zusätzlich gefunden</span>
      : <span className="text-muted-foreground">{stale ? "Zweitmeinung veraltet – neu einholen" : "Gemini 3.8 Flash"}</span>}
    {!loading && <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={onRun}>
      <Sparkles className="h-3.5 w-3.5" />{so && !stale ? "Erneut prüfen" : "Zweitmeinung einholen"}
    </Button>}
  </div>;
}
