// Pure, browser-safe types and validation for the model-independent second opinion.
export type Verdict = "confirmed" | "deviation" | "not_met";
export interface SoCriterion { text: string; met: boolean; quote: string | null }
export interface SoVerdict { id: string; verdict: Verdict; alternative: string | null; reason: string; criteria: SoCriterion[] }
export interface SoAdditional { id: string; code: string; label: string; reason: string; quote: string | null }
export interface SecondOpinion {
  model: string; createdAt: string; letterHash: string; rulesVersion: string;
  verdicts: SoVerdict[]; additional: SoAdditional[];
  usage?: import("@/lib/ai-cost").Usage[];
}

/** Small stable hash (FNV-1a) to detect a changed letter; not security-relevant. */
export function letterHash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16);
}

/** Quotes count only when they literally occur in the letter. */
export const literal = (letter: string, q: string | null | undefined): string | null => {
  const t = (q ?? "").trim();
  return t.length >= 3 && letter.includes(t) ? t : null;
};

export function summarizeSecondOpinion(so: SecondOpinion | null | undefined) {
  const c = { confirmed: 0, deviation: 0, not_met: 0, additional: so?.additional.length ?? 0 };
  for (const v of so?.verdicts ?? []) c[v.verdict]++;
  return c;
}

/** Keep historical reviews labelled with the model that actually created them. */
export function secondOpinionModelLabel(model: string): string {
  if (model === "google/gemini-3.8-flash") return "Gemini 3.8 Flash";
  if (model === "google/gemini-3.1-pro-preview") return "Gemini 3.1 Pro";
  if (model === "openai/gpt-6-astra") return "GPT-Astra";
  return model;
}
