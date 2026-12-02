// Browser-side controller for the stage-2 identifier model (pii.worker.ts). Everything stays on
// the device: the worker only loads the same-origin model files; text and spans never leave.
// Functions touch window/Worker only when called (SSR-safe module).
import { addCounts, deidentify, type DeidCounts } from "./deidentify";
import { applyModelSpans, PII_MODEL_ID, type ModelSpan } from "./deidentify-model";

/**
 * Stage 2 switch. On since run 2 of the comparison (scripts/pii-eval/results.md): with date
 * protection newmean pii-large passed the agreed criteria. Loaded lazily on the first letter.
 */
export const PII_MODEL_ENABLED = true;

export type ModelStatus =
  | { state: "idle" }
  | { state: "loading"; pct: number }
  | { state: "ready"; downloadMs: number; initMs: number; cached: boolean }
  | { state: "failed" };

export interface CleanResult { text: string; counts: DeidCounts; model: boolean }
export interface DeidMeta { rules: true; model: boolean; modelId: string | null; counts: DeidCounts }

let worker: Worker | null = null;
let status: ModelStatus = { state: "idle" };
let ready: Promise<boolean> | null = null;
let seq = 0;
const pending = new Map<number, (r: { spans?: ModelSpan[]; error?: boolean; ms?: number }) => void>();
const listeners = new Set<(s: ModelStatus) => void>();
/** Texts that already passed the full pipeline: a further pass changes nothing. */
const done = new Set<string>();
/** Last measured inference time (ms), for the debug view and tests. */
let lastRunMs: number | null = null;
export const lastModelRunMs = () => lastRunMs;

const set = (s: ModelStatus) => { status = s; for (const l of listeners) l(s); };
export const getModelStatus = () => status;
export function onModelStatus(fn: (s: ModelStatus) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Start loading in the background (idempotent). Resolves false when the model is unavailable. */
export function loadModel(): Promise<boolean> {
  if (!PII_MODEL_ENABLED) return Promise.resolve(false);
  if (ready) return ready;
  ready = new Promise<boolean>((resolve) => {
    try {
      if (typeof WebAssembly !== "object" || typeof Worker === "undefined") throw new Error("unsupported");
      worker = new Worker(new URL("./pii.worker.ts", import.meta.url), { type: "module" });
    } catch {
      set({ state: "failed" });
      return resolve(false);
    }
    set({ state: "loading", pct: 0 });
    const fail = () => {
      worker?.terminate();
      worker = null;
      for (const r of pending.values()) r({ error: true });
      pending.clear();
      set({ state: "failed" });
      resolve(false);
    };
    worker.onerror = fail;
    worker.onmessage = (ev: MessageEvent) => {
      const m = ev.data as { type: string; pct?: number; id?: number; downloadMs?: number; initMs?: number; cached?: boolean };
      if (m.type === "progress") set({ state: "loading", pct: m.pct ?? 0 });
      else if (m.type === "ready") {
        set({ state: "ready", downloadMs: m.downloadMs ?? 0, initMs: m.initMs ?? 0, cached: !!m.cached });
        resolve(true);
      } else if (m.type === "error") fail();
      else if (m.type === "result" && m.id !== undefined) {
        pending.get(m.id)?.(ev.data);
        pending.delete(m.id);
      }
    };
    worker.postMessage({ type: "load" });
  });
  return ready;
}

export function retryModel(): Promise<boolean> {
  if (status.state !== "failed") return loadModel();
  ready = null;
  return loadModel();
}

/** Model stage on rule-cleaned text; null when the model is unavailable. */
async function modelStage(text: string): Promise<{ text: string; counts: DeidCounts } | null> {
  if (!(await loadModel()) || !worker) return null;
  const id = ++seq;
  const r = await new Promise<{ spans?: ModelSpan[]; error?: boolean; ms?: number }>((res) => {
    pending.set(id, res);
    worker!.postMessage({ type: "run", id, text });
  });
  if (r.error || !r.spans) return null;
  lastRunMs = r.ms ?? null;
  return applyModelSpans(text, r.spans);
}

/** Rules, then the model. Falls back to rules only when the model is unavailable. */
export async function cleanFull(input: string): Promise<CleanResult> {
  const r = deidentify(input);
  if (!PII_MODEL_ENABLED) return { text: r.text, counts: r.counts, model: false };
  if (done.has(r.text)) return { text: r.text, counts: r.counts, model: true };
  const m = await modelStage(r.text);
  if (!m) return { text: r.text, counts: r.counts, model: false };
  done.add(m.text);
  return { text: m.text, counts: addCounts(r.counts, m.counts), model: true };
}

/** True when `text` is already the output of the full pipeline. */
export const isFullyClean = (text: string) => PII_MODEL_ENABLED && done.has(text);
export const deidMeta = (counts: DeidCounts, model: boolean): DeidMeta => ({ rules: true, model, modelId: model ? PII_MODEL_ID : null, counts });
