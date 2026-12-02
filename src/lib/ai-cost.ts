// Pure, browser-safe AI usage + cost estimate. Rates are Lovable credits per token,
// calibrated against AI-Gateway request logs (2026-10-20). Estimates, not billing records.
export interface Usage { model: string; calls: number; inTok: number | null; outTok: number | null; cost?: number | null; costCurrency?: "USD"; euro?: number | null; fxDate?: string; usdPerEuro?: number }
export interface CostEntry { kind: "jev" | "fallback" | "astra" | "gemini"; at: string; letterHash: string; usage: Usage[] }

const RATES: { match: RegExp; inRate: number; outRate: number }[] = [
  { match: /^typesafe\/jev/, inRate: 1.68e-7, outRate: 0 },
  { match: /^openai\/gpt-6-astra/, inRate: 5e-5, outRate: 2e-4 },
];

/** Estimated credits for one usage row; null when model or token counts are unknown. */
export function usageCredits(u: Usage): number | null {
  if (u.costCurrency === "USD") return null;
  if (typeof u.cost === "number") return u.cost; // reported by the gateway
  if (u.model === "google/gemini-3.1-pro-preview") {
    if (u.inTok === null || u.outTok === null) return null;
    return u.inTok <= 200000 ? u.inTok * 0.000008 + u.outTok * 0.000048 : u.inTok * 0.000016 + u.outTok * 0.000072;
  }
  const r = RATES.find((x) => x.match.test(u.model));
  if (!r || u.inTok === null || u.outTok === null) return null;
  return u.inTok * r.inRate + u.outTok * r.outRate;
}

export interface CostSummary { credits: number | null; calls: number; inTok: number; outTok: number; runs: number }
/** Sum entries of one kind; any unknown row makes the credit total unknown (never invented). */
export function summarizeCost(log: CostEntry[], kinds: CostEntry["kind"][]): CostSummary {
  const es = log.filter((e) => kinds.includes(e.kind));
  let credits: number | null = 0, calls = 0, inTok = 0, outTok = 0;
  for (const e of es) for (const u of e.usage) {
    const c = usageCredits(u);
    credits = credits === null || c === null ? null : credits + c;
    calls += u.calls; inTok += u.inTok ?? 0; outTok += u.outTok ?? 0;
  }
  return { credits: es.length ? credits : 0, calls, inTok, outTok, runs: es.length };
}

/** Add one call's usage into a per-model list. */
export function addUsage(list: Usage[], model: string, raw: any, costCurrency?: "USD"): void {
  const i = num(raw?.input_tokens ?? raw?.prompt_tokens), o = num(raw?.output_tokens ?? raw?.completion_tokens);
  let u = list.find((x) => x.model === model && x.costCurrency === costCurrency);
  if (!u) { u = { model, calls: 0, inTok: 0, outTok: 0 }; list.push(u); }
  u.calls += 1;
  if (costCurrency) u.costCurrency = costCurrency;
  u.inTok = u.inTok === null || i === null ? null : u.inTok + i;
  u.outTok = u.outTok === null || o === null ? null : u.outTok + o;
  const c = num(raw?.cost);
  u.cost = u.calls === 1 ? c : u.cost == null || c === null ? null : u.cost + c;
}
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Public OpenRouter USD token prices (2026-10-31). Legacy credits are NOT dollars. */
export function usageUsdEstimate(u: Usage): number | null {
  if (u.costCurrency === "USD" && typeof u.cost === "number") return u.cost;
  if (u.inTok === null || u.outTok === null) return null;
  if (/^(~?typesafe\/jev)/.test(u.model)) return u.inTok * 0.000000042;
  if (u.model === "google/gemini-3.1-pro-preview")
    return u.inTok <= 200000 ? u.inTok * 0.000002 + u.outTok * 0.000012 : u.inTok * 0.000004 + u.outTok * 0.000018;
  if (u.model === "google/gemini-3.8-flash") return u.inTok * 0.000000825 + u.outTok * 0.000004125; // OpenRouter 2026-12-02
  if (u.model === "openai/gpt-6-astra")
    return u.inTok <= 272000 ? u.inTok * 0.00001 + u.outTok * 0.00005 : u.inTok * 0.00002 + u.outTok * 0.000075;
  return null;
}

export function summarizeEuro(log: CostEntry[], kinds: CostEntry["kind"][]) {
  const rows = log.filter((entry) => kinds.includes(entry.kind));
  let euro: number | null = 0;
  for (const entry of rows) for (const usage of entry.usage) {
    const usd = usageUsdEstimate(usage);
    const rate = typeof usage.usdPerEuro === "number" && usage.usdPerEuro > 0 ? usage.usdPerEuro : 1.1172;
    const amount = usage.euro !== undefined ? usage.euro : usd === null ? null : usd / rate;
    euro = euro === null || amount === null ? null : euro + amount;
  }
  return { euro, runs: rows.length };
}

/** Two workflow totals; historical models remain included without relabelling them. */
export function summarizeWorkflowEuro(log: CostEntry[]) {
  return {
    total: summarizeEuro(log, ["jev", "fallback", "astra", "gemini"]),
    analysis: summarizeEuro(log, ["jev", "fallback"]),
    secondOpinion: summarizeEuro(log, ["astra", "gemini"]),
    hasFallback: log.some((entry) => entry.kind === "fallback"),
    hasHistoricalSecondOpinion: log.some((entry) => entry.kind === "astra"),
  };
}

export function formatAiEuro(euro: number | null): string {
  if (euro === null) return "nicht erfasst";
  return `${euro.toLocaleString("de-DE", { minimumFractionDigits: euro < 0.01 ? 4 : 2, maximumFractionDigits: euro < 0.01 ? 4 : 2 })} €`;
}

export function formatCredits(c: number | null): string {
  if (c === null) return "unbekannt";
  const d = c >= 1 ? 2 : c >= 0.1 ? 3 : 4;
  return c.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
}
