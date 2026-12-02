// Offline comparison of the identifier pipeline variants (not part of the app bundle).
// Usage: bun scripts/pii-eval/compare.ts <openmedDir> <newmeanDir> <grasccoTxtDir> <grasccoEntsDir>
// Variants: rules only, rules + OpenMed, rules + newmean pii-large. Character-based metrics.
// Archived evaluation: OpenMed is no longer part of the app. To re-run, temporarily install
// onnxruntime-node (ORT_NODE) and @huggingface/tokenizers; its BIO decoding lives in ./openmed-decode.ts.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createRedactor } from "@newmean-ai/pii";
import { deidentify } from "../../src/lib/deidentify";
import { applyModelSpans } from "../../src/lib/deidentify-model";
import { alignTokens, chunkText, decodeBio, mergeSpans, type ModelSpan } from "./openmed-decode";
import { NEWMEAN_LABEL_MAP } from "../../src/lib/deidentify-model";

const [OM, NM, GTXT, GENTS] = process.argv.slice(2) as [string, string, string, string];
type Gold = { start: number; end: number; kind: "id" | "ignore"; name?: boolean; dob?: boolean };
type Doc = { id: string; text: string; gold: Gold[] };

// ---------- Corpora ----------
function synthetic(): Doc[] {
  const raw = readFileSync(join(import.meta.dir, "synthetic.txt"), "utf8").split(/^=====\n/m);
  return raw.map((src, i) => {
    let text = "";
    const gold: Gold[] = [];
    let p = 0;
    for (const m of src.matchAll(/\[\[([NGATEI])\|([^\]]+)\]\]/g)) {
      text += src.slice(p, m.index);
      gold.push({ start: text.length, end: text.length + m[2]!.length, kind: "id", name: m[1] === "N", dob: m[1] === "G" });
      text += m[2];
      p = m.index! + m[0].length;
    }
    text += src.slice(p);
    return { id: `syn${String(i + 1).padStart(2, "0")}`, text, gold };
  });
}

const COUNT = new Set(["NAME_PATIENT", "NAME_DOCTOR", "NAME_RELATIVE", "NAME_USERNAME", "NAME_EXT", "DATE_BIRTH", "LOCATION_STREET", "LOCATION_ZIP", "CONTACT_PHONE", "CONTACT_FAX", "CONTACT_EMAIL", "ID"]);
function grascco(): Doc[] {
  return readdirSync(GTXT).filter((f) => f.endsWith(".txt")).sort().map((f) => {
    const text = readFileSync(join(GTXT, f), "utf8");
    const ents = JSON.parse(readFileSync(join(GENTS, f.replace(/\.txt$/, ".json")), "utf8")) as Record<string, string>;
    const gold: Gold[] = [];
    const taken = new Uint8Array(text.length);
    for (const [k, lab] of Object.entries(ents).sort((a, b) => b[0].length - a[0].length)) {
      for (let i = text.indexOf(k); i >= 0; i = text.indexOf(k, i + 1)) {
        const e = i + k.length;
        if (/[\p{L}\d]/u.test(text[i - 1] ?? "") || /[\p{L}\d]/u.test(text[e] ?? "")) continue;
        if (taken.subarray(i, e).some((x) => x)) continue;
        taken.fill(1, i, e);
        let counted = COUNT.has(lab);
        if (lab === "DATE") counted = /(?:geb\.?|geboren|Geburtsdatum|Geb\.-Dat\.?|\*)\s*(?:am)?\s*:?\s*$/i.test(text.slice(Math.max(0, i - 25), i));
        if (lab === "LOCATION_CITY") counted = /\d{5}[ \t]+$/.test(text.slice(Math.max(0, i - 8), i));
        gold.push({ start: i, end: e, kind: counted ? "id" : "ignore", name: counted && lab.startsWith("NAME_"), dob: counted && (lab === "DATE" || lab === "DATE_BIRTH") });
      }
    }
    return { id: f.replace(/\.txt$/, ""), text, gold };
  });
}

// ---------- Variants ----------
type Variant = (rules: string) => Promise<string>;
async function openmed(): Promise<Variant> {
  // ORT_NODE: optional path to onnxruntime-node (the 242 MB model exceeds wasm memory in Bun); same model file.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rt: any = await import(process.env["ORT_NODE"] ?? "onnxruntime-node");
  const { Tokenizer } = await import("@huggingface/tokenizers" as string);
  const tok = new Tokenizer(JSON.parse(readFileSync(join(OM, "tokenizer.json"), "utf8")), JSON.parse(readFileSync(join(OM, "tokenizer_config.json"), "utf8")));
  const id2label = JSON.parse(readFileSync(join(OM, "id2label.json"), "utf8"));
  const session = await rt.InferenceSession.create(join(OM, "model_int8.onnx"));
  return async (text) => {
    const all: ModelSpan[] = [];
    for (const c of chunkText(text, (s) => tok.encode(s).ids.length)) {
      const sub = text.slice(c.start, c.end);
      const e = tok.encode(sub);
      const n = e.ids.length;
      const out = await session.run({
        input_ids: new rt.Tensor("int64", BigInt64Array.from(e.ids, BigInt), [1, n]),
        attention_mask: new rt.Tensor("int64", BigInt64Array.from(e.attention_mask, BigInt), [1, n]),
      });
      const logits = out["logits"]!.data as Float32Array;
      const C = logits.length / n;
      const probs = Array.from({ length: n }, (_, i) => {
        const r = logits.subarray(i * C, (i + 1) * C);
        const m = Math.max(...r);
        const ex = Array.from(r, (v) => Math.exp(v - m));
        const s = ex.reduce((a, b) => a + b, 0);
        return ex.map((v) => v / s);
      });
      all.push(...decodeBio(probs, alignTokens(sub, e.tokens), id2label, c.start));
    }
    return applyModelSpans(text, mergeSpans(all)).text;
  };
}
async function newmean(sensitivity: number): Promise<Variant> {
  const fetchLocal = (async (u: string | URL) => new Response(readFileSync(join(NM, String(u).replace("local://m/", ""))))) as typeof fetch;
  const r = await createRedactor({ size: "large", modelUrl: "local://m/", fetch: fetchLocal, cache: false, sensitivity, labels: Object.keys(NEWMEAN_LABEL_MAP) as never });
  return async (text) => {
    const spans = (await r.detect(text)).flatMap((s) => (NEWMEAN_LABEL_MAP[s.label] ? [{ start: s.start, end: s.end, label: NEWMEAN_LABEL_MAP[s.label]! }] : []));
    return applyModelSpans(text, spans).text;
  };
}

// ---------- Alignment and metrics ----------
const PHR = /\[(?:NAME|ARZT|GEBURTSDATUM|ADRESSE|TELEFON|E-MAIL|NUMMER)\]/g;
/** removed[i] = 1 when original char i was replaced by a placeholder. */
function removedMask(orig: string, out: string): Uint8Array {
  const rem = new Uint8Array(orig.length);
  const parts = out.split(PHR);
  let p = 0;
  parts.forEach((seg, k) => {
    if (k > 0) {
      // placeholder: skip original until the next literal segment
      const next = seg.length ? orig.indexOf(seg, p) : (() => { let q = p; while (q < orig.length && !/[\s,.;:()]/.test(orig[q]!)) q++; return q; })();
      const e = next < 0 ? orig.length : next;
      rem.fill(1, p, e);
      p = e;
    }
    p += seg.length;
  });
  return rem;
}
const DAMAGE = [/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/g, /\b[A-TV-Z]\d{2}(?:\.\d{1,2})?\b/g,
  /\b(?:Leukozyten|Hb|Hämoglobin|CRP|PCT|Kreatinin|Harnstoff|Kalium|Natrium|Laktat|Lipase|Troponin(?: T hs)?|CK|TSH|INR|Quick|pH|pCO2|pO2|SpO2|NT-proBNP|D-Dimere|Thrombozyten|RR|HF)\b[:\s=]*\d+(?:[.,/]\d+)?/g,
  /\b\d{1,2}\.\d{1,2}\.\d{4}\b/g];
interface M { dobChars: number; dobKept: number; idChars: number; idKept: number; nonChars: number; nonRemoved: number; docs: number; nameMissDocs: number; damagedDocs: number }
const empty = (): M => ({ dobChars: 0, dobKept: 0, idChars: 0, idKept: 0, nonChars: 0, nonRemoved: 0, docs: 0, nameMissDocs: 0, damagedDocs: 0 });
const examples: Record<string, string[]> = {};
function score(doc: Doc, out: string, m: M, variant: string, collect: boolean) {
  const rem = removedMask(doc.text, out);
  const cls = new Uint8Array(doc.text.length); // 0 non, 1 id, 2 ignore
  for (const g of doc.gold) cls.fill(g.kind === "id" ? 1 : 2, g.start, g.end);
  for (const g of doc.gold) if (g.dob) for (let i = g.start; i < g.end; i++) if (/[\p{L}\d]/u.test(doc.text[i]!)) { m.dobChars++; if (!rem[i]) m.dobKept++; }
  for (let i = 0; i < doc.text.length; i++) {
    if (!/[\p{L}\d]/u.test(doc.text[i]!)) continue; // letters and digits only (separators between names are not content)
    if (cls[i] === 1) { m.idChars++; if (!rem[i]) m.idKept++; }
    else if (cls[i] === 0) { m.nonChars++; if (rem[i]) m.nonRemoved++; }
  }
  m.docs++;
  const ex = (examples[variant] ??= []);
  let nameMiss = false;
  for (const g of doc.gold) if (g.kind === "id") {
    const missed = !rem.subarray(g.start, g.end).some((x) => x);
    if (missed && g.name) nameMiss = true;
    if (collect && missed) ex.push(`${doc.id} übersehen: „${doc.text.slice(g.start, g.end)}“`);
  }
  if (nameMiss) m.nameMissDocs++;
  let damaged = false;
  for (const re of DAMAGE) for (const x of doc.text.matchAll(re)) {
    const s = x.index!, e = s + x[0].length;
    if (cls.subarray(s, e).some((c) => c === 1)) continue; // a birth date is an identifier
    if (rem.subarray(s, e).some((r) => r)) { damaged = true; if (collect) ex.push(`${doc.id} beschädigt: „${x[0]}“`); }
  }
  if (damaged) m.damagedDocs++;
  if (collect) {
    for (let i = 0; i < doc.text.length; ) {
      if (rem[i] && cls[i] === 0 && /[\p{L}\d]/u.test(doc.text[i]!)) {
        let j = i; while (j < doc.text.length && rem[j] && cls[j] !== 1) j++;
        ex.push(`${doc.id} zu viel: „${doc.text.slice(Math.max(0, i - 15), i)}⟦${doc.text.slice(i, j)}⟧${doc.text.slice(j, j + 15)}“`.replace(/\n/g, "⏎"));
        i = j;
      } else i++;
    }
  }
}
const pct = (a: number, b: number) => (b ? (100 * a) / b : 0);
const row = (name: string, m: M) => `| ${name} | ${pct(m.idKept, m.idChars).toFixed(2)} % | ${pct(m.nonRemoved, m.nonChars).toFixed(2)} % | ${m.nameMissDocs}/${m.docs} | ${m.damagedDocs}/${m.docs} | ${m.dobKept}/${m.dobChars} |`;

async function run(v: Variant, docs: Doc[], name: string, collect: boolean): Promise<M> {
  const m = empty();
  for (const d of docs) score(d, await v(deidentify(d.text).text), m, name, collect);
  return m;
}

const syn = synthetic();
const gra = grascco();
const half = <T,>(xs: T[], k: 0 | 1) => xs.filter((_, i) => i % 2 === k);
const rulesV: Variant = async (t) => t;

// Run 2 (date protection added after run 1): sensitivity fixed at the value tuned in run 1
// (results-run1.md, tuning halves only); not re-tuned.
const best = { s: Number(process.env["SENS"] ?? 0) };
const tuneLog = [`nicht erneut abgestimmt; sensitivity ${best.s} aus Lauf 1 (results-run1.md)`];
const om = await openmed();
for (const k of Object.keys(examples)) delete examples[k];
const nm = await newmean(best.s);
const res: Record<string, Record<string, M>> = {};
for (const [cname, docs] of [["(a) GraSCCo, Auswertungshälfte", half(gra, 1)], ["(b) synthetisch, Auswertungshälfte", half(syn, 1)]] as const) {
  const collect = true;
  const t0 = performance.now();
  res[cname] = {
    "Regelfilter allein": await run(rulesV, docs, "Regeln", collect),
    "Regeln + OpenMed": await run(om, docs, "OpenMed", collect),
    [`Regeln + newmean pii-large (sens ${best.s})`]: await run(nm, docs, "newmean", collect),
  };
  console.log(cname, Math.round(performance.now() - t0), "ms");
}
let md = `# Vergleich lokaler Identifikator-Filter – Lauf 2 (mit Datumsschutz)\n\nDer Datumsschutz (Modell entfernt kein Datum, keine Jahreszahl, keine Uhrzeit; DATE_OF_BIRTH ignoriert) wurde nach Lauf 1 ergänzt. Lauf 1: results-run1.md.\n\nSchwelle:\n\n${tuneLog.map((l) => `- ${l}`).join("\n")}\n\nGewählt: sensitivity ${best.s}\n`;
for (const [c, r] of Object.entries(res)) {
  md += `\n## ${c} (${Object.values(r)[0]!.docs} Briefe, ${Object.values(r)[0]!.idChars} Identifikator-Zeichen)\n\n| Variante | übersehen | zu viel entfernt | Briefe mit vollständig übersehenem Namen | Briefe mit beschädigtem Datum/Uhrzeit/ICD/Labor | Geburtsdatum-Zeichen übersehen |\n|---|---|---|---|---|---|\n`;
  for (const [n, m] of Object.entries(r)) md += row(n, m) + "\n";
}
const sa = Object.values(res["(a) GraSCCo, Auswertungshälfte"]!), sb = Object.values(res["(b) synthetisch, Auswertungshälfte"]!);
const missDelta = (x: M[]) => pct(x[2]!.idKept, x[2]!.idChars) - pct(x[1]!.idKept, x[1]!.idChars);
const pass = missDelta(sa) <= 2 && missDelta(sb) <= 2 && pct(sa[2]!.nonRemoved, sa[2]!.nonChars) <= 1 && pct(sb[2]!.nonRemoved, sb[2]!.nonChars) <= 1 && sa[2]!.damagedDocs === 0 && sb[2]!.damagedDocs === 0;
md += `\nΔ übersehen newmean − OpenMed: (a) ${missDelta(sa).toFixed(2)} pp, (b) ${missDelta(sb).toFixed(2)} pp\n\n**Bestehensgrenze: ${pass ? "BESTANDEN" : "NICHT BESTANDEN"}**\n`;
for (const [v, ex0] of Object.entries(examples)) if (!v.startsWith("tune")) { const ex = ex0.filter((e) => e.startsWith("syn")); md += `\n### Fehlgriffe ${v} (synthetisch)\n\n${ex.map((e) => `- ${e}`).join("\n") || "- keine"}\n`; }
writeFileSync(join(import.meta.dir, "results.md"), md);
console.log(md);
