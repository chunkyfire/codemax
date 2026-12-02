import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ResultAlternatives } from "@/components/ResultAlternatives";
import { BillingCard } from "@/components/BillingCard";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CaseList, CASES_KEY } from "@/components/CaseList";
import { createCase, getCase, updateCase } from "@/lib/cases";
import { useServerFn } from "@tanstack/react-start";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { suggestCodes } from "@/lib/analyze.functions";
import type { AnalyzeResult, Metrics } from "@/lib/analyze.server";
import type { BgaOwner, ResultItem, State } from "@/lib/workbench";
import { applyPriorityGuards } from "@/lib/billing-rules";
import { feeEuro, formatEuro, parseServiceTime } from "@/lib/fees";
import { suggestPatient, type Sex } from "@/lib/patient";
import { findServiceDateTime } from "@/lib/local-context";
import { LETTER_TOO_LONG, MAX_LETTER_BYTES, letterBytes } from "@/lib/limits";

const AgeCtx = createContext<number | null>(null);
import { extractText, IMPORT_LIMITS, ImportCancelled, SAMPLE_LETTER, type ImportProgress } from "@/lib/extract";
import { cn } from "@/lib/utils";
import { isVisibleResult, isMatchingResult, compareResultPrices, sumEuro, groupMatchingResults, compactReviewHint, isTimeExcluded, manualSelectable, isShownResult, jevPercent } from "@/lib/result-display";
import { SettingsMenu } from "@/components/SettingsMenu";
import { SecondOpinionBar, SoBadge, SoCtx, SoModelCtx, SoDetail, SoReason } from "@/components/SecondOpinion";
import { getSecondOpinion } from "@/lib/second-opinion.functions";
import { lockSite } from "@/lib/gate.functions";
import { letterHash } from "@/lib/second-opinion";
import { addCounts, deidentify, formatCounts, type DeidCounts } from "@/lib/deidentify";
import { cleanFull, deidMeta, lastModelRunMs, getModelStatus, isFullyClean, onModelStatus, PII_MODEL_ENABLED, retryModel, type ModelStatus } from "@/lib/pii-runner";
import { summarizeWorkflowEuro, formatAiEuro, type CostEntry } from "@/lib/ai-cost";

function AiCost({ log }: { log: CostEntry[] }) {
  if (!log.length) return <span className="text-xs text-muted-foreground">KI-Kosten für diesen Fall nicht erfasst</span>;
  const costs = summarizeWorkflowEuro(log);
  const dates = [...new Set(log.flatMap((entry) => entry.usage.map((usage) => usage.fxDate ?? "2026-10-30")))];
  const legacy = log.some((entry) => entry.usage.some((usage) => usage.costCurrency !== "USD"));
  const tip = `Aufsummierte KI-Kosten dieses Falls. Neue Zweitmeinungen: Gemini 3.8 Flash über OpenRouter. Euro-Schätzung aus OpenRouter-Nutzungskosten in USD, ersatzweise Token-Listenpreisen. EZB-Referenzkurs: ${dates.join(", ")}. Kein Kartenabrechnungskurs; Aufladegebühren und Steuern nicht enthalten.${legacy ? " Frühere Aufrufe werden zum OpenRouter-Listenpreis geschätzt, nicht als tatsächliche OpenRouter-Abrechnung." : ""}${costs.hasHistoricalSecondOpinion ? " Die Zweitmeinungskosten enthalten auch frühere Astra-Aufrufe; diese werden nicht als Gemini-Kosten umbenannt." : ""}${costs.hasFallback ? " Analyse enthält die Ersatzprüfung bei Jev-Ausfall." : ""}`;
  return <span className="text-xs text-muted-foreground" title={tip}>
    KI ca. {formatAiEuro(costs.total.euro)}
    {costs.analysis.runs > 0 && <span> · {costs.hasFallback ? "Analyse" : "Jev"} {formatAiEuro(costs.analysis.euro)}</span>}
    {costs.secondOpinion.runs > 0 && <span> · Zweitmeinung {formatAiEuro(costs.secondOpinion.euro)}</span>}
  </span>;
}

export const Route = createFileRoute("/_authenticated/")({
  head: () => ({
    meta: [
      { title: "Lisas Liste – Ziffernvorschläge aus dem Arztbrief" },
      {
        name: "description",
        content:
          "Arztbrief einfügen oder ablegen und EBM- oder GOÄ-Ziffernvorschläge mit Briefbeleg und Jev-Textbeleg erhalten.",
      },
      { property: "og:title", content: "Lisas Liste" },
      {
        property: "og:description",
        content: "EBM- und GOÄ-Ziffernvorschläge mit Briefbeleg für KV-Praxis und Notaufnahme.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

type Setting = "kv" | "na";
type System = "EBM" | "GOAE";
const sec = (ms: number) =>
  `${(ms / 1000).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;

const STATE_LABEL: Record<State, string> = {
  belegt: "Belegt",
  nicht_belegt: "Nicht belegt",
  kontext: "Kontext fehlt",
  enthalten: "In Pauschale enthalten",
  extern: "Extern",
  profil: "Profilabhängig",
};
const STATE_CLS: Record<State, string> = {
  belegt: "bg-success/10 text-success",
  kontext: "bg-warning text-warning-foreground",
  nicht_belegt: "bg-muted text-muted-foreground",
  enthalten: "bg-secondary text-secondary-foreground",
  extern: "bg-accent text-accent-foreground",
  profil: "bg-muted text-muted-foreground",
};
const JEV_TIP =
  "Jev: Wahrscheinlichkeit einer Ja-Antwort zur Dokumentation, keine Wahrscheinlichkeit der Abrechenbarkeit.";

function Score({ it }: { it: ResultItem }) {
  const txt =
    it.scoreSource === "jev" && it.score !== null
      ? `Textbeleg · ${Math.round(it.score * 100)} %`
      : it.scoreSource === "fallback"
        ? "Jev nicht verfügbar"
        : "Score —";
  return (
    <span title={JEV_TIP} className="shrink-0 font-mono text-xs text-muted-foreground">
      {txt}
    </span>
  );
}

function Badge({ state }: { state: State }) {
  return (
    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", STATE_CLS[state])}>
      {STATE_LABEL[state]}
    </span>
  );
}

function Segment<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: [T, string, string][];
  label: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
      <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border bg-muted/60 p-1">
        {options.map(([v, l, hint]) => (
          <button
            key={v}
            role="radio"
            aria-checked={value === v}
            title={hint}
            onClick={() => onChange(v)}
            className={cn(
              "rounded-md px-3.5 py-1.5 text-[15px] font-medium transition-colors",
              value === v
                ? "bg-card text-foreground shadow-sm ring-1 ring-border"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Short deep dive: conditions with status, one quote, source. Full audit stays one more click away. */
function DeepDive({ it }: { it: ResultItem }) {
  const extra = [...new Set([...it.open, ...it.notes])].slice(0, 2);
  return (
    <div className="mt-1 space-y-1 border-l-2 border-primary/30 pl-3 text-xs">
      <p className="text-muted-foreground">{it.title}</p>
      {it.criteria.map((c, i) => (
        <p key={i} className="flex gap-1.5">
          <span className={c.ok ? "text-primary" : c.score !== null && c.score < 0.5 ? "text-destructive" : "text-warning"}>
            {c.ok ? "✓" : c.score !== null && c.score < 0.5 ? "✕" : "?"}
          </span>
          <span className="line-clamp-1" title={c.text}>{c.text}</span>
        </p>
      ))}
      {extra.map((o) => <p key={o} className="line-clamp-1 text-warning-foreground" title={o}>! {o}</p>)}
      {it.evidence && <p className="line-clamp-1 italic" title={it.evidence}>„{it.evidence}“</p>}
      <SoDetail id={it.id} />
      <details>
        <summary className="cursor-pointer text-primary">Alles anzeigen</summary>
        <Details it={it} />
      </details>
    </div>
  );
}

function Details({ it }: { it: ResultItem }) {
  return (
    <dl className="mt-3 space-y-3 border-l bg-muted/40 p-3 text-sm">
      <div>
        <dt className="text-xs font-medium text-muted-foreground">Offizielle Bezeichnung</dt>
        <dd>{it.title}</dd>
      </div>
      <div>
        <dt className="text-xs font-medium text-muted-foreground">Briefbeleg (lokaler Ausschnitt)</dt>
        <dd className={it.evidence ? "italic" : ""}>
          {it.evidence ? `„${it.evidence}“` : (it.evidenceNote ?? "Kein Ausschnitt gefunden")}
        </dd>
      </div>
      {it.criteria.length > 0 && (
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Klinische Fragen (Jev)</dt>
          <dd>
            <ul className="space-y-1">
              {it.criteria.map((c, i) => (
                <li key={i} className="flex gap-3">
                  <span className="w-12 shrink-0 font-mono text-xs" title={JEV_TIP}>
                    {c.score !== null ? `${Math.round(c.score * 100)} %` : "—"}
                  </span>
                  <span>{c.text}</span>
                </li>
              ))}
            </ul>
          </dd>
        </div>
      )}
      {(it.info ?? []).length > 0 && (
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Hinweise</dt>
          <dd>
            <ul className="list-disc pl-4 text-muted-foreground">
              {(it.info ?? []).map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
          </dd>
        </div>
      )}
      {(it.open.length > 0 || it.notes.length > 0) && (
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Offene Bedingungen und Prüfhinweise</dt>
          <dd>
            <ul className="list-disc pl-4">
              {[...new Set([...it.open, ...it.notes])].map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
          </dd>
        </div>
      )}
      <div>
        <dt className="text-xs font-medium text-muted-foreground">Herkunft</dt>
        <dd>{it.why.join(" · ")}</dd>
      </div>
      {it.positions.length > 0 && (
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Ursprungsliste</dt>
          <dd>
            <ul className="space-y-1">
              {it.positions.map((p) => (
                <li key={p.id}>
                  <span className="font-mono text-xs">#{p.ordinal}</span> {p.text}
                  {p.note && <span className="text-muted-foreground"> – {p.note}</span>}
                </li>
              ))}
            </ul>
          </dd>
        </div>
      )}
      {it.ruleNotes.length > 0 && (
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Regelhinweise der Liste</dt>
          <dd>{it.ruleNotes.join(" ")}</dd>
        </div>
      )}
      <a
        href={it.sourceUrl}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 text-primary underline"
      >
        Quelle{it.sourceLocation ? ` (${it.sourceLocation})` : ""} <ExternalLink className="h-3 w-3" />
      </a>
    </dl>
  );
}

function Row({
  it,
  selected,
  onToggle,
  open,
  setOpen,
  commonWarnings = [],
}: {
  it: ResultItem;
  selected?: boolean;
  onToggle?: (c: boolean) => void;
  open: boolean;
  setOpen: (o: boolean) => void;
  commonWarnings?: string[];
}) {
  const hint = compactReviewHint(it, commonWarnings);
  const age = useContext(AgeCtx);
  const euro = feeEuro(it.id, it.count, age);
  return (
    <li className={cn("px-3 py-3 sm:px-4", selected && "bg-accent/40")}>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2.5">
        {onToggle ? <Checkbox className="mt-1.5 h-4 w-4 rounded-sm" checked={!!selected} disabled={!it.selectable}
          onCheckedChange={(c) => onToggle(!!c)} aria-label={`Ziffer ${it.code} auswählen`} /> : <span className="w-4" />}
        <div className="min-w-0">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="font-mono text-xl font-bold">{it.code}</span>
              {it.count > 1 && <span className="font-mono text-xs text-muted-foreground">×{it.count}</span>}
              {it.priority && <span className="h-2 w-2 shrink-0 rounded-sm bg-success/70" role="img" aria-label="Lisas Liste" title="Lisas Liste" />}
            </div>
            <span className="flex shrink-0 flex-col items-end">
              <span className="text-right font-mono text-lg font-bold tabular-nums text-success" title="Ungefährer Vergleichswert – keine Abrechnungszusage">{formatEuro(euro)}</span>
              <span className="flex gap-1.5 text-[11px] leading-tight">{jevPercent(it) !== null && <span className={jevPercent(it)! < 90 ? "font-medium text-warning-foreground" : "text-muted-foreground"} title="Wie sicher Jev ist, dass der Brief diese Leistung belegt. Das ist keine Abrechnungsfreigabe.">Jev {jevPercent(it)} %</span>}<SoBadge id={it.id} /></span>
            </span>
          </div>
          <p className="mt-0.5 break-words text-sm font-medium" title={it.title}>{it.label}</p>
          {euro?.ageClass && <p className="text-xs text-muted-foreground">{euro.ageClass}</p>}
          {hint && <p className="mt-1 break-words text-xs text-warning-foreground">{hint}</p>}
          <SoReason id={it.id} />
          {/EBM:0122[346]/.test(it.id) && <p className="text-xs text-muted-foreground">Zuschlag zur Notfallpauschale</p>}
          <Button variant="ghost" size="sm" onClick={() => setOpen(!open)} aria-expanded={open}
            aria-label={`Details zu Ziffer ${it.code}`} className="mt-1 h-6 gap-1 px-0 text-xs text-primary">
            Details <ChevronDown className={cn("h-3 w-3 transition-transform", open && "rotate-180")} />
          </Button>
          {open && <><div className="mt-2 flex items-center justify-between gap-2"><Badge state={it.state} /><Score it={it} /></div><DeepDive it={it} /></>}
        </div>
      </div>
    </li>
  );
}

/** One quiet line: what was removed locally and which stages ran. */
function DeidLine({ counts, model, status, cleaning, hasText }: { counts: DeidCounts | null; model: boolean | null; status: ModelStatus; cleaning: boolean; hasText: boolean }) {
  const removed = counts ? formatCounts(counts) : null;
  const failed = status.state === "failed";
  let stage: string | null = null;
  if (failed) stage = "Erkennungsmodell nicht verfügbar, nur Regelfilter aktiv";
  else if (status.state === "loading" && (cleaning || model === null) && hasText) stage = `Lokales Erkennungsmodell wird geladen … ${status.pct} %`;
  else if (cleaning || (hasText && model === null && status.state === "ready" && removed)) stage = "Lokale Prüfung läuft …";
  else if (model) stage = "Regeln + Erkennungsmodell";
  else if (model === false) stage = "nur Regeln";
  if (!removed && !stage) return null;
  if (!hasText && !failed) return null;
  return (
    <p
      className="-mt-2 text-xs text-muted-foreground"
      data-testid="deid-summary"
      data-model-download-ms={status.state === "ready" ? status.downloadMs : undefined}
      data-model-init-ms={status.state === "ready" ? status.initMs : undefined}
      data-model-cached={status.state === "ready" ? String(status.cached) : undefined}
      data-model-run-ms={lastModelRunMs() ?? undefined}
    >
      {removed ? `Lokal entfernt: ${removed}` : null}
      {removed && stage ? " · " : null}
      {stage}
      {failed && (
        <button type="button" onClick={() => void retryModel()} className="ml-2 underline underline-offset-2 hover:text-foreground">
          Erneut versuchen
        </button>
      )}
    </p>
  );
}

function Index() {
  return <Workbench />;
}

function Workbench() {
  const analyze = useServerFn(suggestCodes);
  const askSecond = useServerFn(getSecondOpinion);
  const [soLoading, setSoLoading] = useState(false);
  const [soError, setSoError] = useState<string | null>(null);
  const [setting, setSetting] = useState<Setting>("kv");
  const [system, setSystem] = useState<System>("EBM");
  // Remember Einrichtung/Gebührenordnung in this browser.
  const [jevMin, setJevMin] = useState(0.5);
  useEffect(() => {
    try {
      const v = Number(localStorage.getItem("bzz.jevThreshold"));
      if ([0.5, 0.8, 0.9].includes(v)) setJevMin(v);
    } catch { /* storage unavailable */ }
  }, []);
  const changeJevMin = (v: number) => {
    setJevMin(v);
    try { localStorage.setItem("bzz.jevThreshold", String(v)); } catch { /* storage unavailable */ }
  };
  const prefsLoaded = useRef(false);
  useEffect(() => {
    try {
      const st = localStorage.getItem("bzz.setting");
      const sy = localStorage.getItem("bzz.system");
      if (st === "kv" || st === "na") setSetting(st);
      if (sy === "EBM" || sy === "GOAE") setSystem(sy);
    } catch {
      /* storage unavailable */
    }
    prefsLoaded.current = true;
  }, []);
  useEffect(() => {
    if (!prefsLoaded.current) return;
    try {
      localStorage.setItem("bzz.setting", setting);
      localStorage.setItem("bzz.system", system);
    } catch {
      /* storage unavailable */
    }
  }, [setting, system]);
  const [debug, setDebug] = useState(false);
  useEffect(() => setDebug(new URLSearchParams(window.location.search).has("debug")), []);
  // BGA/POCT is always performed in-house (practice setting).
  const bgaOwner: BgaOwner = "own";
  // Leistungszeit: follows the current time until the user sets it.
  const [serviceAt, setServiceAt] = useState("");
  const [autoTime, setAutoTime] = useState(true);
  // Where a frozen Leistungszeit came from: analysis time, the letter, or the user.
  const [timeOrigin, setTimeOrigin] = useState<"now" | "letter" | "manual">("now");
  useEffect(() => {
    if (!autoTime) return;
    const tick = () => {
      const d = new Date();
      const p = (n: number) => String(n).padStart(2, "0");
      setServiceAt(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`);
    };
    tick();
    const t = setInterval(tick, 30000);
    return () => clearInterval(t);
  }, [autoTime]);
  const [letter, setLetter] = useState("");
  // What the local identifier filter removed from the current letter (shown as one quiet line).
  const [deid, setDeid] = useState<DeidCounts | null>(null);
  /** Clean text locally; returns the text every server call must use. */
  const deidRef = useRef<DeidCounts | null>(null);
  deidRef.current = deid;
  const bumpDeid = (c: DeidCounts, reset = false) => {
    const next = reset || !deidRef.current ? c : addCounts(deidRef.current, c);
    deidRef.current = next;
    setDeid(next);
  };
  const scrub = (text: string, reset = false) => {
    const d = deidentify(text);
    bumpDeid(d.counts, reset);
    return d.text;
  };
  // Stage 2: local recognition model (Web Worker, newmean pii-large); loaded lazily, then kept.
  const [modelStatus, setModelStatus] = useState<ModelStatus>({ state: "idle" });
  const [deidModel, setDeidModel] = useState<boolean | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const letterRef = useRef("");
  letterRef.current = letter;
  useEffect(() => {
    const off = onModelStatus(setModelStatus);
    setModelStatus(getModelStatus());
    return off; // the model loads on the first pasted, imported or analysed letter
  }, []);
  /** Full local pipeline (rules + model); the returned text is the one every server call uses. */
  const cleanNow = async (raw: string) => {
    const c = await cleanFull(raw);
    bumpDeid(c.counts);
    setDeidModel(c.model);
    return c;
  };
  /** After paste/import: refine in the background, but only if the text was not edited meanwhile. */
  const refine = (ruled: string) => {
    if (!PII_MODEL_ENABLED || !ruled.trim() || isFullyClean(ruled)) return;
    setDeidModel(null);
    void cleanFull(ruled).then((c) => {
      if (letterRef.current !== ruled) return;
      bumpDeid(c.counts);
      setDeidModel(c.model);
      if (c.text !== ruled) {
        letterRef.current = c.text;
        setLetter(c.text);
      }
    });
  };
  /** Wait for the full pipeline before a server call; null when the text changed meanwhile. */
  const ensureClean = async (raw: string): Promise<{ text: string; model: boolean } | null> => {
    if (isFullyClean(raw)) return { text: raw, model: true };
    setCleaning(true);
    try {
      const c = await cleanNow(raw);
      if (letterRef.current !== raw) return null;
      if (c.text !== raw) {
        letterRef.current = c.text;
        setLetter(c.text);
      }
      return { text: c.text, model: c.model };
    } finally {
      setCleaning(false);
    }
  };
  // Patient data: refines rules and Euro values; changing it never discards results.
  const [age, setAge] = useState<number | null>(null);
  const [sex, setSex] = useState<Sex | null>(null);
  const [follow, setFollow] = useState(false);
  const [fileMsg, setFileMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [drag, setDrag] = useState(false);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [fileLoading, setFileLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [clientMs, setClientMs] = useState<number | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [manualCopy, setManualCopy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const reqId = useRef(0);
  const reqAbort = useRef<AbortController | null>(null);
  const fileId = useRef(0);
  const fileAbort = useRef<AbortController | null>(null);
  const started = useRef(0);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [caseId, setCaseId] = useState<string | null>(null);
  // Letter text of the current case: re-analysis of the same text updates the case.
  const caseLetter = useRef<string | null>(null);
  const [caseMsg, setCaseMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !fileLoading) return;
    started.current = performance.now();
    setElapsed(0);
    const t = setInterval(() => setElapsed(performance.now() - started.current), 100);
    return () => clearInterval(t);
  }, [loading, fileLoading]);

  // Every input/context change discards results and any in-flight analysis.
  // dropCase: the letter changed (edit, import, sample, new case) – the next analysis starts a new case.
  const invalidate = (dropCase = false) => {
    reqId.current++;
    reqAbort.current?.abort();
    reqAbort.current = null;
    setResult(null);
    setClientMs(null);
    setSelected(new Set());
    setError(null);
    setLoading(false);
    setManualCopy(false);
    if (dropCase) {
      setCaseId(null);
      caseLetter.current = null;
      setCaseMsg(null);
    }
  };
  const cancelFile = () => {
    fileId.current++;
    fileAbort.current?.abort();
    fileAbort.current = null;
    setFileLoading(null);
    setProgress(null);
  };

  const loadFile = async (f: File) => {
    cancelFile();
    invalidate(true);
    const id = fileId.current;
    const ac = new AbortController();
    fileAbort.current = ac;
    setFileLoading(f.name);
    setFileMsg(null);
    const t0 = performance.now();
    try {
      const r = await extractText(f, {
        signal: ac.signal,
        onProgress: (p) => id === fileId.current && setProgress(p),
      });
      if (id !== fileId.current) return;
      invalidate(true);
      const ruled = scrub(r.text, true);
      letterRef.current = ruled;
      setLetter(ruled);
      refine(ruled);
      const parts = [`„${f.name}“ eingelesen in ${sec(performance.now() - t0)}`];
      if (r.pages > 1 || r.ocrPages.length) parts.push(`${r.pages} ${r.pages === 1 ? "Seite" : "Seiten"}`);
      if (r.ocrPages.length)
        parts.push(
          `Texterkennung auf ${r.ocrPages.length === r.pages ? "allen Seiten" : `Seite ${r.ocrPages.join(", ")}`}`,
        );
      if (r.emptyPages.length) parts.push(`kein Text auf Seite ${r.emptyPages.join(", ")}`);
      if (letterBytes(r.text) > MAX_LETTER_BYTES)
        setFileMsg({ text: `${parts.join(" · ")}. ${LETTER_TOO_LONG}`, error: true });
      else setFileMsg({ text: `${parts.join(" · ")}. Bitte Text prüfen, dann Ziffern vorschlagen.` });
    } catch (e) {
      if (id !== fileId.current || e instanceof ImportCancelled) return;
      setFileMsg({ text: e instanceof Error ? e.message : "Datei konnte nicht gelesen werden.", error: true });
    } finally {
      if (id === fileId.current) {
        setFileLoading(null);
        setProgress(null);
        fileAbort.current = null;
      }
    }
  };

  const currentLetter = letter;
  const run = async () => {
    if (fileLoading || cleaning) return;
    const letterRaw = currentLetter;
    if (letterRaw.trim().length < 30) return setError("Bitte zuerst einen Arztbrief einfügen.");
    if (tooLong) return setError(LETTER_TOO_LONG);
    const ruled = scrub(letterRaw);
    if (ruled !== letterRaw) {
      letterRef.current = ruled;
      setLetter(ruled);
    }
    invalidate();
    const cleanRes = await ensureClean(ruled);
    if (!cleanRes) return;
    const letter = cleanRes.text;
    // Freeze the running clock; a clear contact time in the letter replaces "jetzt".
    let at = serviceAt;
    if (autoTime) {
      setAutoTime(false);
      const fromLetter = findServiceDateTime(letter);
      if (fromLetter?.hasTime && parseServiceTime(fromLetter.iso)) {
        at = fromLetter.iso;
        setServiceAt(at);
        setTimeOrigin("letter");
      } else setTimeOrigin("now");
    }
    const keepCase = caseId !== null && caseLetter.current === letter ? caseId : null;
    const id = reqId.current;
    const ac = new AbortController();
    reqAbort.current = ac;
    setLoading(true);
    const t0 = performance.now();
    try {
      const r = await analyze({
        data: {
          letter,
          setting,
          system,
          bgaOwner,
          serviceAt: at || null,
          patientAge: age,
          patientSex: sex,
          followContact: follow,
        },
        signal: ac.signal,
      });
      if (id !== reqId.current) return;
      if (!r.ok)
        setError(
          r.status === 401 ? "Sitzung abgelaufen. Bitte abmelden und neu anmelden." : r.message,
        );
      else {
        const h = letterHash(letter);
        const prevLog = (result?.costLog ?? []).filter((e) => e.letterHash === h);
        r.result.deid = deidMeta(deidRef.current ?? deidentify("").counts, cleanRes.model);
        r.result.costLog = [...prevLog, { kind: r.result.checkMethod === "fallback" ? "fallback" : "jev", at: new Date().toISOString(), letterHash: h, usage: r.result.metrics.usage ?? [] }];
        setResult(r.result);
        setClientMs(performance.now() - t0);
        const pre = r.result.items.filter((s) => s.preselect && isVisibleResult(s)).map((s) => s.id);
        setSelected(new Set(pre));
        const fields = {
          setting,
          system,
          service_at: at || null,
          result: r.result,
          checked_ids: pre,
          code_count: 0,
          euro_total: 0,
          patient_age: age,
          patient_sex: sex,
          follow_contact: follow,
        };
        // Same letter → update the case; sample letter runs are never stored.
        const save = keepCase
          ? updateCase(keepCase, fields).then(() => keepCase)
          : letter === SAMPLE_LETTER
            ? Promise.resolve(null)
            : createCase({ letter, ...fields });
        save
          .then((cid) => {
            if (id !== reqId.current || !cid) return;
            setCaseId(cid);
            caseLetter.current = letter;
            setCaseMsg(keepCase ? "Fall aktualisiert" : "Fall gespeichert");
            qc.invalidateQueries({ queryKey: CASES_KEY });
          })
          .catch(() => id === reqId.current && setCaseMsg("Fall konnte nicht gespeichert werden"));
      }
    } catch (e) {
      if (id !== reqId.current) return;
      const msg = e instanceof Error ? e.message : String(e ?? "");
      if (/\b(401|403)\b|unauthori[sz]ed|forbidden|gesperrt|jwt|session|token/i.test(msg))
        setError("Die Seite ist gesperrt oder die Sitzung ist abgelaufen. Bitte erneut freischalten.");
      else setError("Verbindung zum Server fehlgeschlagen. Bitte erneut versuchen.");
    } finally {
      if (id === reqId.current) {
        setLoading(false);
        reqAbort.current = null;
      }
    }
  };

  const items = useMemo(() => (result?.items ?? []).filter((x) => isVisibleResult(x, jevMin, selected.has(x.id)) && isShownResult(x)), [result, jevMin, selected]);
  const own = useMemo(() => items.filter(manualSelectable), [items]);
  const matches = useMemo(
    () => items.filter(isMatchingResult).sort((a, b) => compareResultPrices(a, b, age)),
    [items, age],
  );
  const displayGroups = useMemo(() => groupMatchingResults(matches, age), [matches, age]);
  const otherRows = useMemo(
    () => items.filter((x) => !isMatchingResult(x) && x.provider === "own" && manualSelectable(x) && !isTimeExcluded(x)).sort((a, b) => compareResultPrices(a, b, age)),
    [items, age],
  );

  const so = result?.secondOpinion ?? null;
  const soStale = !!so && so.letterHash !== letterHash(letter);
  const soMap = useMemo(() => (so && !soStale ? new Map(so.verdicts.map((v) => [v.id, v])) : null), [so, soStale]);
  const runSecond = async () => {
    if (!result) return;
    const c = await ensureClean(scrub(letter));
    if (!c) return;
    const letterForSo = c.text;
    setSoLoading(true);
    setSoError(null);
    try {
      const r = await askSecond({ data: {
        letter: letterForSo, setting, system, serviceAt: serviceAt || null, patientAge: age, patientSex: sex,
        followContact: system === "EBM" && follow, shownIds: [...matches, ...otherRows].map((x) => x.id),
      } });
      if (!r.ok) setSoError(r.message);
      else {
        const next = { ...result, secondOpinion: r.result, costLog: [...(result.costLog ?? []), { kind: "gemini" as const, at: new Date().toISOString(), letterHash: letterHash(letterForSo), usage: r.result.usage ?? [] }] };
        setResult(next);
        if (caseId) updateCase(caseId, { result: next }).catch(() => undefined);
      }
    } catch {
      setSoError("Die Zweitmeinung ist fehlgeschlagen. Bitte erneut versuchen.");
    } finally {
      setSoLoading(false);
    }
  };
  const toggle = (it: ResultItem, c: boolean) =>
    setSelected((p) => {
      const n = new Set(p);
      if (c) {
        n.add(it.id);
        it.conflicts.forEach((x) => n.delete(x)); // alternatives for the same service are exclusive
      } else n.delete(it.id);
      return n;
    });

  const lines = useMemo(() => {
    const checked = applyPriorityGuards(own.filter((x) => selected.has(x.id) && !x.blocked)).filter(
      (x) => manualSelectable(x) && !x.blocked,
    );
    const chosen: ResultItem[] = [];
    for (const item of checked) {
      if (!chosen.some((other) => item.conflicts.includes(other.id) || other.conflicts.includes(item.id)))
        chosen.push(item);
    }
    return chosen.flatMap((x) =>
      Array(Number.isInteger(x.count) && x.count >= 1 && x.count <= 10 ? x.count : 1).fill(x.code),
    ) as string[];
  }, [own, selected]);
  const euroRange = useMemo(
    () => sumEuro(lines.map((c) => `${system === "GOAE" ? "GOAE" : "EBM"}:${c}`), age),
    [lines, system, age],
  );
  const euroSum = euroRange.max;
  const naEbm = setting === "na" && system === "EBM";
  const isEbm = system === "EBM";
  const nBytes = useMemo(() => letterBytes(letter), [letter]);
  const tooLong = nBytes > MAX_LETTER_BYTES;
  const patientChanged =
    !!result &&
    ((result.patient?.age ?? null) !== age ||
      (result.patient?.sex ?? null) !== sex ||
      (result.patient?.follow ?? false) !== (isEbm && follow));
  const patientHint = useMemo(() => suggestPatient(letter), [letter]);
  const showPatientHint =
    (patientHint.age !== null && patientHint.age !== age) || (patientHint.sex !== null && patientHint.sex !== sex);
  useEffect(() => {
    if (!caseId) return;
    const t = setTimeout(() => {
      updateCase(caseId, { patient_age: age, patient_sex: sex, follow_contact: follow }).catch(() =>
        setCaseMsg("Änderung konnte nicht gespeichert werden"),
      );
    }, 600);
    return () => clearTimeout(t);
  }, [caseId, age, sex, follow]);
  // Keep the stored case in sync with the current ticks (debounced).
  useEffect(() => {
    if (!caseId || !result) return;
    const t = setTimeout(() => {
      updateCase(caseId, { checked_ids: [...selected], code_count: lines.length, euro_total: euroSum })
        .then(() => qc.invalidateQueries({ queryKey: CASES_KEY }))
        .catch(() => setCaseMsg("Änderung konnte nicht gespeichert werden"));
    }, 600);
    return () => clearTimeout(t);
  }, [caseId, result, selected, lines.length, euroSum, qc]);

  const openCase = async (cid: string) => {
    cancelFile();
    invalidate();
    const id = reqId.current;
    try {
      const c = await getCase(cid);
      if (id !== reqId.current) return;
      setLetter(c.letter);
      setDeid(null);
      setDeidModel(c.result?.deid?.model ?? null);
      caseLetter.current = c.letter;
      setSetting(c.setting as Setting);
      setSystem(c.system as System);
      if (c.service_at) {
        setAutoTime(false);
        setTimeOrigin("manual");
        setServiceAt(c.service_at);
      }
      setFileMsg(null);
      setAge(c.patient_age ?? null);
      setSex(c.patient_sex === "w" || c.patient_sex === "m" ? c.patient_sex : null);
      setFollow(!!c.follow_contact);
      setResult(c.result);
      setSelected(new Set(c.checked_ids.filter((id) => c.result?.items.some((it) => it.id === id && manualSelectable(it) && isVisibleResult(it)))));
      setCaseId(c.id);
      setCaseMsg("Gespeicherter Fall geöffnet");
    } catch {
      setError("Fall konnte nicht geladen werden.");
    }
  };
  // Deep link from the Auswertung page: ?fall=<id> opens that case once.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("fall");
    if (id) void openCase(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const newCase = () => {
    cancelFile();
    invalidate(true);
    setLetter("");
    setDeid(null);
    setFileMsg(null);
    setAutoTime(true);
    setTimeOrigin("now");
    setAge(null);
    setSex(null);
    setFollow(false);
  };
  const lock = useServerFn(lockSite);
  const signOut = async () => {
    await qc.cancelQueries();
    qc.clear();
    await lock();
    navigate({ to: "/unlock", replace: true });
  };

  // Contact date (+ time) from the service-date evidence, offered as one-click suggestion.
  const letterTimeHint = useMemo(() => {
    const f = findServiceDateTime(letter);
    return f && parseServiceTime(f.iso) ? f.iso : null;
  }, [letter]);

  const copy = async () => {
    // What actually leaves the app (with repeats for counts) is stored for the pilot comparison.
    if (caseId)
      updateCase(caseId, { copied_ids: lines, copied_at: new Date().toISOString() }).catch(() =>
        setCaseMsg("Änderung konnte nicht gespeichert werden"),
      );
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setManualCopy(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setManualCopy(true);
    }
  };

  const warns = result
    ? [
        ...result.warnings,
        ...(timeOrigin === "now"
          ? [{ level: "info" as const, text: "Leistungszeit = Analysezeitpunkt – Kontaktzeit prüfen" }]
          : []),
      ].sort((a, b) => Number(b.level === "warn") - Number(a.level === "warn"))
    : [];

  return (
    <AgeCtx.Provider value={age}><SoModelCtx.Provider value={so?.model ?? "google/gemini-3.1-pro-preview"}><SoCtx.Provider value={soMap}>
    <div className="min-h-screen pb-28 text-[15px] leading-relaxed">
      <header className="relative z-20 border-b bg-card/70 xl:sticky xl:top-0 xl:backdrop-blur-md">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-start gap-3 px-4 py-3 min-[760px]:grid-cols-[auto_minmax(0,1fr)] xl:grid-cols-[auto_minmax(0,1fr)_auto]">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase text-muted-foreground">
              {caseMsg ?? "Fallliste"}
            </span>
            <div className="flex items-center gap-2">
              <CaseList currentId={caseId} onOpen={openCase} onNew={newCase} />
              <Link to="/auswertung" className="text-sm font-medium text-primary hover:underline">
                Auswertung
              </Link>
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase text-muted-foreground">
              Leistungszeit
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="datetime-local"
                value={serviceAt}
                onChange={(e) => {
                  setAutoTime(false);
                  setTimeOrigin("manual");
                  setServiceAt(e.target.value);
                  invalidate();
                }}
                className="h-9 min-w-0 max-w-full rounded-md border bg-background px-2 text-sm font-medium text-foreground shadow-sm focus:outline-none focus:ring-2 focus:ring-ring"
                aria-label="Datum und Uhrzeit der Leistung"
              />
              {(() => {
                const st = parseServiceTime(serviceAt);
                const tag = st?.label.match(/\(([^)]+)\)$/)?.[1];
                return (
                  <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground">
                    {tag ?? "Werktag"}
                    {autoTime ? " · jetzt" : timeOrigin === "letter" ? " · aus Brief" : ""}
                  </span>
                );
              })()}
              {!autoTime && (
                <Button
                  variant="link" size="sm"
                  className="h-auto p-0 text-xs font-medium"
                  onClick={() => {
                    setAutoTime(true);
                    setTimeOrigin("now");
                    invalidate();
                  }}
                >
                  auf jetzt
                </Button>
              )}
              {letterTimeHint && letterTimeHint !== serviceAt && (
                <Button
                  variant="link" size="sm"
                  className="h-auto p-0 text-xs font-medium"
                  onClick={() => {
                    setAutoTime(false);
                    setTimeOrigin("letter");
                    setServiceAt(letterTimeHint);
                    invalidate();
                  }}
                >
                  Aus Brief: {letterTimeHint.slice(8, 10)}.{letterTimeHint.slice(5, 7)}.{letterTimeHint.slice(0, 4)}{" "}
                  {letterTimeHint.slice(11)}
                </Button>
              )}
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-1 min-[760px]:col-span-2 xl:col-span-1">
            <span className="text-[11px] font-semibold uppercase text-muted-foreground">Patient</span>
            <div className="flex min-h-10 flex-wrap items-center gap-1.5">
              <label className="flex h-9 items-center gap-1 rounded-md border bg-background px-3 text-sm shadow-sm focus-within:ring-2 focus-within:ring-ring">
                <span className="text-muted-foreground">Alter</span>
                <input
                  type="number"
                  min={0}
                  max={120}
                  inputMode="numeric"
                  value={age ?? ""}
                  onChange={(e) => {
                    const v = e.target.value;
                    const n = Number(v);
                    setAge(v === "" || !Number.isInteger(n) || n < 0 || n > 120 ? null : n);
                  }}
                  className="w-12 bg-transparent text-right font-medium outline-none"
                  aria-label="Alter in vollendeten Jahren (0 = unter 1 Jahr)"
                />
                <span className="text-muted-foreground">J.</span>
              </label>
              {(["w", "m"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={sex === v}
                  aria-label={v === "w" ? "weiblich" : "männlich"}
                  onClick={() => setSex(sex === v ? null : v)}
                  className={cn(
                    "h-8 rounded-lg border px-2.5 text-sm font-medium transition-colors",
                    sex === v ? "border-primary bg-primary text-primary-foreground" : "bg-background text-foreground hover:bg-accent",
                  )}
                >
                  {v}
                </button>
              ))}
              {isEbm &&
                ([false, true] as const).map((v) => (
                  <button
                    key={String(v)}
                    type="button"
                    aria-pressed={follow === v}
                    title={naEbm ? "Im Behandlungsfall" : "Im Quartal"}
                    onClick={() => setFollow(v)}
                    className={cn(
                      "h-8 rounded-lg border px-2.5 text-sm font-medium transition-colors",
                      follow === v ? "border-primary bg-primary text-primary-foreground" : "bg-background text-foreground hover:bg-accent",
                    )}
                  >
                    {v ? "Folgekontakt" : "Erstkontakt"}
                    {!naEbm && <span className="sr-only"> im Quartal</span>}
                  </button>
                ))}
              {showPatientHint && (
                <button
                  type="button"
                  className="text-xs font-medium text-primary hover:underline"
                  onClick={() => {
                    if (patientHint.age !== null) setAge(patientHint.age);
                    if (patientHint.sex !== null) setSex(patientHint.sex);
                  }}
                >
                  Aus Brief: {[patientHint.age !== null && `${patientHint.age} J.`, patientHint.sex].filter(Boolean).join(" · ")}
                </button>
              )}
            </div>
          </div>
          <div className="flex min-w-0 flex-wrap items-end gap-3 min-[760px]:col-span-2 xl:col-span-3">
            <Segment
              label="Einrichtung"
              value={setting}
              onChange={(v) => {
                setSetting(v);
                invalidate();
              }}
              options={[
                ["kv", "KV-Praxis", "Hausärztlicher KV-Sitz Allgemeinmedizin"],
                ["na", "Notaufnahme", "Ambulante Krankenhaus-Notfallversorgung"],
              ]}
            />
            <Segment
              label="Gebührenordnung"
              value={system}
              onChange={(v) => {
                setSystem(v);
                invalidate();
              }}
              options={[
                ["EBM", "EBM", "EBM inkl. Sondernummern"],
                ["GOAE", "GOÄ", "Gebührenordnung für Ärzte"],
              ]}
            />
            <SettingsMenu threshold={jevMin} onChange={changeJevMin} />
            <Button variant="ghost" size="sm" className="h-10" onClick={signOut}>
              Sperren
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl items-start gap-5 px-4 py-4 min-[760px]:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <section className="flex min-w-0 flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Arztbrief</h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                cancelFile();
                invalidate(true);
                setFileMsg(null);
                setLetter(SAMPLE_LETTER);
                setDeid(null);
                setDeidModel(null);
              }}
            >
              Beispiel laden
            </Button>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              const f = e.dataTransfer.files[0];
              if (f) loadFile(f);
            }}
            className={cn(
              "rounded-lg border border-dashed px-3 py-2 transition-colors",
              drag ? "border-primary bg-accent" : "border-input bg-background",
            )}
          >
            {fileLoading ? (
              <div className="flex items-center gap-4" aria-live="polite">
                <Loader2 className="h-5 w-5 shrink-0 animate-spin text-primary" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{fileLoading}</p>
                  <p className="text-sm text-muted-foreground">
                    {progress
                      ? `Seite ${progress.page}/${progress.pages}${progress.ocr ? " – Text erkennen" : " – Text lesen"}`
                      : "Datei wird gelesen"}{" "}
                    · Import {sec(elapsed)}
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={cancelFile}>
                  <X className="h-4 w-4" />
                  Abbrechen
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                <span className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground" title={`PDF, DOCX, TXT · bis ${IMPORT_LIMITS.maxBytes / 1024 / 1024} MB · max. ${IMPORT_LIMITS.maxPages} Seiten · Scans werden lokal erkannt`}>
                  <Upload className="h-4 w-4 shrink-0 text-primary" /><span className="truncate">Brief importieren</span>
                </span>
                <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>Datei auswählen</Button>
              </div>
            )}
            <input
              ref={fileRef}
              type="file"
              accept=".txt,.docx,.pdf,text/plain,application/pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) loadFile(f);
                e.target.value = "";
              }}
            />
          </div>
          {fileMsg && (
            <p className={cn("-mt-2 text-sm", fileMsg.error ? "text-destructive" : "text-muted-foreground")}>
              {fileMsg.text}
            </p>
          )}

          <textarea
            value={letter}
            aria-label="Brieftext"
            onChange={(e) => {
              cancelFile();
              setLetter(e.target.value);
              if (!e.target.value) setDeid(null);
              invalidate(true);
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData("text");
              if (!pasted) return;
              e.preventDefault();
              const el = e.currentTarget;
              const next = letter.slice(0, el.selectionStart) + pasted + letter.slice(el.selectionEnd);
              cancelFile();
              const ruled = scrub(next, !letter);
              letterRef.current = ruled;
              setLetter(ruled);
              invalidate(true);
              refine(ruled);
            }}
            placeholder="Brieftext hier einfügen oder bearbeiten …"
            className="h-[clamp(300px,calc(100dvh-470px),560px)] w-full resize-y rounded-lg border bg-background p-4 text-[15px] leading-relaxed outline-none transition-shadow placeholder:text-muted-foreground focus:ring-2 focus:ring-ring/30"
          />

          <DeidLine counts={deid} model={deidModel} status={modelStatus} cleaning={cleaning} hasText={!!letter.trim()} />

          <div className="flex flex-col gap-2">
            {nBytes >= MAX_LETTER_BYTES * 0.8 && (
              <p className={cn("text-right font-mono text-xs", tooLong ? "text-destructive" : "text-muted-foreground")}>
                {nBytes.toLocaleString("de-DE")} / {MAX_LETTER_BYTES.toLocaleString("de-DE")}
              </p>
            )}
            {tooLong && <p className="text-sm text-destructive" role="alert">{LETTER_TOO_LONG}</p>}
            <Button size="lg" onClick={run} disabled={loading || cleaning || !!fileLoading || tooLong} className="h-12 text-base">
              {cleaning ? (
                modelStatus.state === "loading" ? `Lokales Erkennungsmodell wird geladen … ${modelStatus.pct} %` : "Lokale Prüfung läuft …"
              ) : loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Analysiere … {sec(elapsed)}
                </>
              ) : (
                "Ziffern vorschlagen"
              )}
            </Button>

          </div>
        </section>
        <section className="flex min-w-0 flex-col gap-3">
          {result && warns.length > 0 && (
            <div className="border-l-2 border-warning-foreground/40 py-1 pl-3">
              <ul className="space-y-1.5">
                {warns.filter((w) => w.level === "warn").map((w, i) => <li key={i} className="flex gap-2 text-xs">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-foreground" /><span className="min-w-0">{w.text}</span>
                </li>)}
              </ul>
              {warns.some((w) => w.level === "info") && <details className="mt-1 text-xs">
                <summary className="cursor-pointer text-muted-foreground">Hinweise ({warns.filter((w) => w.level === "info").length})</summary>
                <ul className="mt-2 space-y-1 text-muted-foreground">{warns.filter((w) => w.level === "info").map((w, i) => <li key={i}>{w.text}</li>)}</ul>
              </details>}
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border bg-card">
            <div className="flex items-center justify-between border-b px-3 py-3">
              <h2 className="text-base font-semibold">Passende Ziffern</h2>
              {result && <span className="text-sm text-muted-foreground">{matches.filter((it) => selected.has(it.id)).length} ausgewählt · {displayGroups.filter((g) => !g.items.some((it) => selected.has(it.id))).length} zu prüfen</span>}
            </div>
            {result && !loading && <SecondOpinionBar so={so} stale={soStale} loading={soLoading} error={soError} onRun={runSecond} />}
            {error && (
              <div role="alert" className="m-5 flex gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                {error}
              </div>
            )}
            {!result && !loading && !error && (
              <div className="px-6 py-14 text-center">
                <p className="font-medium">Noch keine Vorschläge</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Brief einfügen oder ablegen, prüfen und „Ziffern vorschlagen“ wählen.
                </p>
              </div>
            )}
            {loading && (
              <div
                className="flex flex-col items-center gap-2 px-6 py-14 text-center text-muted-foreground"
                aria-live="polite"
              >
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                <p className="text-sm">Brief wird geprüft · {sec(elapsed)}</p>
              </div>
            )}
            {result && patientChanged && !loading && (
              <div className="mx-5 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning-foreground/30 bg-warning px-4 py-2 text-sm text-warning-foreground">
                <span>Patientenangaben geändert – Regeln neu prüfen</span>
                <Button size="sm" variant="outline" onClick={run}>
                  Neu prüfen
                </Button>
              </div>
            )}
            {result && matches.length === 0 && (
              <p className="px-6 py-10 text-center text-sm text-muted-foreground">
                Keine passenden eigenen Leistungen mit ausreichendem Textbeleg gefunden.
              </p>
            )}
            <ul className="divide-y">
              {displayGroups.map((g) => {
                const renderRow = (it: ResultItem) => <Row key={it.id} it={it} selected={selected.has(it.id)}
                  onToggle={(c) => toggle(it, c)} open={open === it.id} setOpen={(o) => setOpen(o ? it.id : null)}
                  commonWarnings={warns.map((w) => w.text)} />;
                const first = g.items[0];
                return g.items.length > 1 ? <ResultAlternatives key={g.key} group={g} selected={selected} age={age}
                  onSelect={toggle} renderDetail={(it) => <DeepDive it={it} />} />
                  : first ? renderRow(first) : null;
              })}
            </ul>
          </div>

          {result && otherRows.length > 0 && (
            <div className="mt-3 overflow-hidden rounded-2xl border bg-card" data-testid="additional-results">
              <div className="flex items-center justify-between border-b px-3 py-3">
                <h2 className="text-base font-semibold">Weitere Ziffern</h2>
              </div>
              <ul className="divide-y">
                {groupMatchingResults(otherRows, age).map((g) => (
                  <ResultAlternatives key={g.key} group={g} selected={selected} age={age} recommend={false} manual
                    onSelect={toggle} renderDetail={(it) => <DeepDive it={it} />} />
                ))}
              </ul>
            </div>
          )}
          {result && soMap && so && so.additional.length > 0 && (
            <div className="mt-3 overflow-hidden rounded-2xl border bg-card" data-testid="second-opinion-additional">
              <div className="flex items-center justify-between border-b px-3 py-3">
                <h2 className="text-base font-semibold">Zusätzlich gefunden</h2>
                <span className="text-xs text-muted-foreground">Zweitmeinung · nicht vorausgewählt</span>
              </div>
              <ul className="divide-y">
                {so.additional.map((a) => {
                  const item = result.items.find((x) => x.id === a.id && isShownResult(x));
                  const isSel = selected.has(a.id);
                  return <li key={a.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2.5 px-3 py-3 sm:px-4">
                    {item ? <Checkbox className="mt-1.5 h-4 w-4 rounded-sm" checked={isSel} onCheckedChange={(c) => toggle(item, !!c)} aria-label={`Ziffer ${a.code} auswählen`} /> : <span className="w-4" />}
                    <div className="min-w-0">
                      <span className="font-mono text-lg font-bold">{a.code}</span>
                      <p className="text-xs text-foreground/80">{a.label}</p>
                      <p className="text-xs text-muted-foreground" title={a.quote ?? ""}>GPT: {a.reason}{a.quote && <i> „{a.quote}“</i>}</p>
                      {!item && <p className="text-xs text-warning">Nicht von Jev geprüft – bei Bedarf manuell übernehmen</p>}
                    </div>
                    <span className="pt-1 font-mono font-semibold tabular-nums text-success">{formatEuro(feeEuro(a.id, 1, age))}</span>
                  </li>;
                })}
              </ul>
            </div>
          )}
          {result && caseId && (
            <BillingCard key={caseId} caseId={caseId} result={result} system={system} age={age} checked={[...selected]} />
          )}

          

          
          
          {result && debug && <ProcessingInfo m={result.metrics} clientMs={clientMs} rulesVersion={result.rulesVersion} />}


        </section>
      </main>

      {result && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-card/70 backdrop-blur-xl">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-3">
            <p className="text-sm" aria-live="polite">
              <span className="font-semibold">{selected.size}</span> {selected.size === 1 ? "Ziffer" : "Ziffern"}{" "}
              ausgewählt
              {lines.length !== selected.size && (
                <span className="text-muted-foreground"> · {lines.length} Zeilen</span>
              )}
              {euroSum > 0 && (
                <span className="ml-3 inline-block font-mono text-xl font-bold text-success">
                  {formatEuro({ ...euroRange, basis: "" })}
                </span>
              )}
              <span className="text-muted-foreground"> · Vorschläge sind keine bestätigte Abrechenbarkeit</span>
            </p>
            {manualCopy && (
              <div className="w-full">
                <p className="text-xs text-muted-foreground">Zwischenablage gesperrt – Zeilen markiert, bitte manuell kopieren:</p>
                <textarea
                  readOnly
                  autoFocus
                  aria-label="Ziffern zum manuellen Kopieren"
                  value={lines.join("\n")}
                  rows={Math.min(6, lines.length)}
                  onFocus={(e) => e.currentTarget.select()}
                  className="mt-1 w-40 rounded-md border bg-background p-2 font-mono text-sm"
                />
              </div>
            )}
            <div className="ml-auto flex items-center gap-3">
            <AiCost log={result.costLog ?? []} />
            <Button onClick={copy} disabled={lines.length === 0}>
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Kopiert" : "Ausgewählte Ziffern kopieren"}
            </Button>
            </div>
          </div>
        </div>
      )}
    </div>
    </SoCtx.Provider></SoModelCtx.Provider></AgeCtx.Provider>
  );
}

function ProcessingInfo({ m, clientMs, rulesVersion }: { m: Metrics; clientMs: number | null; rulesVersion?: string | undefined }) {
  const rows: [string, string][] = [
    ["Regelstand", rulesVersion ?? "–"],
    ["Gesamt (Server)", sec(m.totalMs)],
    ...(clientMs !== null ? [["Gesamt inkl. Übertragung", sec(clientMs)] as [string, string]] : []),
    ["Lokale Kandidatenauswahl", `${m.selectionMs} ms`],
    [
      "Jev-Prüfung (parallele Anfragen, Wandzeit)",
      m.jevMs !== null ? `${sec(m.jevMs)}${m.fallbackUsed ? " – fehlgeschlagen" : ""}` : "nicht gelaufen",
    ],
    ...(m.fallbackUsed
      ? [
          ["Ersatzprüfung Textmodell (ja/nein, kein Score)", m.fallbackMs !== null ? sec(m.fallbackMs) : "–"] as [
            string,
            string,
          ],
        ]
      : []),
    ["Lokale Auswertung", `${m.evalMs} ms`],
    ["Kandidaten", `${m.candidates} (Lisas Liste ${m.priorityCandidates}, Anker ${m.anchorCandidates})`],
    ["Fragen", `${m.questions} in ${m.jevBatches || "–"} Jev-Anfrage${m.jevBatches === 1 ? "" : "n"}`],
    ["Größte Anfrage (UTF-8-Bytes, kein Tokenwert)", m.maxRequestBytes ? `${m.maxRequestBytes}` : "–"],
    ["KI-Aufrufe", m.calls.map((c) => `${c.count}× ${c.model} (${c.endpoint})`).join(", ") || "keine"],
  ];
  return (
    <details className="group rounded-2xl border bg-card px-5 py-3 text-sm shadow-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between text-muted-foreground">
        <span>
          Analyse: <span className="font-medium text-foreground">{sec(clientMs ?? m.totalMs)}</span> ·{" "}
          {m.fallbackUsed
            ? "Prüfung: Textmodell-Fallback (Jev nicht verfügbar)"
            : m.jevRan
              ? "Prüfung: Jev"
              : "Keine Prüfung"}
        </span>
        <span className="inline-flex items-center gap-1">
          Verarbeitung <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="font-mono text-xs leading-5">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">
        Gemessene Zeiten dieses Aufrufs. Alle KI-Aufrufe laufen über den Lovable-AI-Zugang des Projekts (kein
        persönlicher OpenRouter-Schlüssel); Kosten werden über das Lovable-Guthaben abgerechnet. Brief und Ergebnis werden in der
        gemeinsamen Fallliste gespeichert (nur freigeschaltete Konten).
      </p>
    </details>
  );
}
