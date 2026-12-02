/// <reference lib="webworker" />
// Local identifier model worker: loads newmean pii-large (builtin WebAssembly engine, CPU) from
// the app's own origin (tokenizer in public/pii-model/, weights as a same-origin Lovable asset), SHA-256 checked by the package and kept in the Cache API.
// Receives letter text from the page and returns only labelled character spans. No network
// besides the same-origin model files, no logging. Stays loaded until the tab closes.
import { createRedactor } from "@newmean-ai/pii";
import modelAsset from "../assets/pii-model_q4e.onnx.asset.json";
import { NEWMEAN_LABEL_MAP, PII_MODEL_PATH, PII_SENSITIVITY, type ModelSpan } from "./deidentify-model";

type In = { type: "load" } | { type: "run"; id: number; text: string };
type Redactor = Awaited<ReturnType<typeof createRedactor>>;

let redactor: Redactor | null = null;
const post = (m: unknown) => (self as unknown as Worker).postMessage(m);
/** Same-origin only; the package's optional ".gz" copy is not shipped, so skip that request. */
const localFetch = ((u: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(u instanceof Request ? u.url : u), self.location.origin);
  if (url.origin !== self.location.origin || url.pathname.endsWith(".gz")) return Promise.resolve(new Response(null, { status: 404 }));
  // The 15 MB weight file is a same-origin Lovable asset (too large for the repository). Self-hosters
  // without that asset place it in public/pii-model/onnx/ via scripts/fetch-pii-model.mjs.
  if (url.pathname === `${PII_MODEL_PATH}onnx/model_q4e.onnx`) {
    const local = url;
    return fetch(new URL(modelAsset.url, self.location.origin), { ...init, credentials: "same-origin" })
      .then((r) => (r.ok ? r : fetch(local, { ...init, credentials: "same-origin" })))
      .catch(() => fetch(local, { ...init, credentials: "same-origin" }));
  }
  return fetch(url, { ...init, credentials: "same-origin" });
}) as typeof fetch;

async function load() {
  const t0 = performance.now();
  let cached = true;
  let total = 0;
  const seen = new Map<string, [number, number]>();
  redactor = await createRedactor({
    size: "large",
    variant: "q4e",
    engine: "builtin",
    modelUrl: new URL(PII_MODEL_PATH, self.location.origin).href,
    fetch: localFetch,
    cache: true,
    verify: true,
    sensitivity: PII_SENSITIVITY,
    labels: Object.keys(NEWMEAN_LABEL_MAP),
    onProgress: (p) => {
      if (!p.cached) cached = false;
      seen.set(p.file, [p.loaded, p.total]);
      let l = 0;
      total = 0;
      for (const [a, b] of seen.values()) { l += a; total += b; }
      post({ type: "progress", pct: total ? Math.min(99, Math.round((l / total) * 100)) : 0 });
    },
  });
  if (!redactor.info.verified) throw new Error("unverified");
  post({ type: "ready", downloadMs: Math.round(performance.now() - t0), initMs: 0, cached });
}

self.onmessage = async (ev: MessageEvent<In>) => {
  const m = ev.data;
  if (m.type === "load") {
    try { await load(); } catch (e) { post({ type: "error", message: e instanceof Error ? e.name : "load" }); }
  } else {
    const t0 = performance.now();
    try {
      if (!redactor) throw new Error("not loaded");
      const spans: ModelSpan[] = (await redactor.detect(m.text)).flatMap((s) => {
        const label = NEWMEAN_LABEL_MAP[s.label];
        return label ? [{ start: s.start, end: s.end, label }] : [];
      });
      post({ type: "result", id: m.id, spans, ms: Math.round(performance.now() - t0) });
    } catch {
      post({ type: "result", id: m.id, error: true });
    }
  }
};
