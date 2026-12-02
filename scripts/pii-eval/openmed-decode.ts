// OpenMed decoding helpers for the archived comparison only (OpenMed is not part of the app).
import type { ModelSpan as AppSpan } from "../../src/lib/deidentify-model";
export type ModelSpan = AppSpan & { score: number };
const NAME_MIN = 0.35;
const OTHER_MIN = 0.6;
const CHUNK_TOKENS = 480;
const NAME_LABELS = new Set(["FIRSTNAME", "MIDDLENAME", "LASTNAME", "USERNAME", "ACCOUNTNAME"]);

// ---------- Byte-level token → character offsets ----------

let BYTE_OF: Map<string, number> | null = null;
function byteOf(): Map<string, number> {
  if (BYTE_OF) return BYTE_OF;
  const bs: number[] = [];
  for (let i = 33; i <= 126; i++) bs.push(i);
  for (let i = 161; i <= 172; i++) bs.push(i);
  for (let i = 174; i <= 255; i++) bs.push(i);
  const cs = [...bs];
  let n = 0;
  for (let b = 0; b < 256; b++) if (!bs.includes(b)) { bs.push(b); cs.push(256 + n++); }
  BYTE_OF = new Map(bs.map((b, i) => [String.fromCharCode(cs[i]!), b]));
  return BYTE_OF;
}

/**
 * Character offsets [start, end) of each byte-level BPE token in `text`, null for special
 * tokens or tokens that cannot be aligned. Works in UTF-8 byte space so tokens that split
 * a multibyte character still align; the added prefix space is skipped.
 */
export function alignTokens(text: string, tokens: string[]): Array<[number, number] | null> {
  const enc = new TextEncoder().encode(text);
  // byte index → char index (UTF-16) of the character containing it
  const charAt = new Int32Array(enc.length + 1);
  let bi = 0;
  for (let ci = 0; ci < text.length; ) {
    const cp = text.codePointAt(ci)!;
    const len = cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
    for (let k = 0; k < len; k++) charAt[bi + k] = ci;
    bi += len;
    ci += cp > 0xffff ? 2 : 1;
  }
  charAt[enc.length] = text.length;
  const map = byteOf();
  let cur = 0;
  return tokens.map((tok) => {
    if (/^<\/?s>$|^<pad>$|^<unk>$|^<mask>$/.test(tok)) return null;
    let bytes: number[] = [];
    for (const ch of tok) {
      const b = map.get(ch);
      if (b === undefined) return null;
      bytes.push(b);
    }
    const matchAt = (p: number) => p + bytes.length <= enc.length && bytes.every((b, k) => enc[p + k] === b);
    let p = cur;
    if (!matchAt(p) && bytes[0] === 0x20) {
      bytes = bytes.slice(1); // prefix space added by the tokenizer
      if (!bytes.length) return null;
    }
    while (p < enc.length && !matchAt(p) && (enc[p] === 0x20 || enc[p] === 0x0a || enc[p] === 0x09 || enc[p] === 0x0d)) p++;
    if (!matchAt(p)) return null;
    let s = p;
    while (s < p + bytes.length && bytes[s - p] === 0x20) s++; // leading space belongs to no word
    cur = p + bytes.length;
    const cs = charAt[s]!;
    const lastByte = cur - 1;
    const ce = lastByte < s ? cs : charAt[lastByte]! + (text.codePointAt(charAt[lastByte]!)! > 0xffff ? 2 : 1);
    return [cs, ce];
  });
}

// ---------- Chunking ----------

/**
 * Split text into ranges whose token count stays below `max`, cut at line or sentence
 * boundaries, each chunk starting with the last segment of the previous one (overlap).
 */
export function chunkText(text: string, countTokens: (s: string) => number, max = CHUNK_TOKENS): Array<{ start: number; end: number }> {
  if (!text.trim()) return [];
  if (countTokens(text) <= max) return [{ start: 0, end: text.length }];
  const segs: Array<{ start: number; end: number; n: number }> = [];
  const re = /[^\n.!?;]*(?:[.!?;]+(?=\s|$)|\n|$)\s*/g;
  for (let m; (m = re.exec(text)) && m[0].length; ) {
    let s = m.index;
    const e = m.index + m[0].length;
    // Over-long segment: hard split at spaces.
    while (countTokens(text.slice(s, e)) > max) {
      let cut = s + Math.floor((e - s) / 2);
      const sp = text.lastIndexOf(" ", cut);
      if (sp > s) cut = sp + 1;
      let n = countTokens(text.slice(s, cut));
      while (n > max && cut > s + 1) { cut = s + Math.floor((cut - s) / 2); n = countTokens(text.slice(s, cut)); }
      segs.push({ start: s, end: cut, n });
      s = cut;
    }
    if (e > s) segs.push({ start: s, end: e, n: countTokens(text.slice(s, e)) });
  }
  const out: Array<{ start: number; end: number }> = [];
  let i = 0;
  while (i < segs.length) {
    let j = i;
    let n = 0;
    while (j < segs.length && n + segs[j]!.n <= max) n += segs[j++]!.n;
    if (j === i) j = i + 1;
    // Segment counts are not additive (merges across boundaries): verify the joined chunk.
    while (j > i + 1 && countTokens(text.slice(segs[i]!.start, segs[j - 1]!.end)) > max) j--;
    out.push({ start: segs[i]!.start, end: segs[j - 1]!.end });
    if (j >= segs.length) break;
    i = j - 1 > i ? j - 1 : j; // overlap by one segment
  }
  return out;
}

// ---------- BIO decoding ----------

/**
 * Decode per-token softmax rows into entity spans. A token belongs to entity X when
 * P(B-X)+P(I-X) is the highest non-O mass and reaches the threshold for X (low for names);
 * a new span starts when the entity changes or B-X outweighs I-X.
 */
export function decodeBio(
  probs: ArrayLike<number>[],
  offsets: Array<[number, number] | null>,
  id2label: Record<string, string>,
  base = 0,
): ModelSpan[] {
  const ents = new Map<string, { b: number[]; i: number[] }>();
  for (const [id, lab] of Object.entries(id2label)) {
    const m = /^([BI])-(.+)$/.exec(lab);
    if (!m) continue;
    const e = ents.get(m[2]!) ?? { b: [], i: [] };
    (m[1] === "B" ? e.b : e.i).push(Number(id));
    ents.set(m[2]!, e);
  }
  const spans: ModelSpan[] = [];
  let open: { label: string; start: number; end: number; sum: number; n: number } | null = null;
  const close = () => {
    if (open) spans.push({ start: base + open.start, end: base + open.end, label: open.label, score: open.sum / open.n });
    open = null;
  };
  probs.forEach((p, t) => {
    const off = offsets[t];
    if (!off) return close();
    let best: string | null = null, bestP = 0, bP = 0, iP = 0;
    for (const [lab, e] of ents) {
      const pb = e.b.reduce((a, k) => a + (p[k] ?? 0), 0);
      const pi = e.i.reduce((a, k) => a + (p[k] ?? 0), 0);
      if (pb + pi > bestP) { best = lab; bestP = pb + pi; bP = pb; iP = pi; }
    }
    if (!best || bestP < (NAME_LABELS.has(best) ? NAME_MIN : OTHER_MIN)) return close();
    if (open && open.label === best && iP >= bP) {
      open.end = off[1]; open.sum += bestP; open.n++;
      return;
    }
    close();
    open = { label: best, start: off[0], end: off[1], sum: bestP, n: 1 };
  });
  close();
  return spans;
}

/** Merge spans from overlapping chunks: identical/overlapping same-label spans keep the union. */
export function mergeSpans(spans: ModelSpan[]): ModelSpan[] {
  const s = [...spans].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: ModelSpan[] = [];
  for (const x of s) {
    const last = out[out.length - 1];
    if (last && last.label === x.label && x.start <= last.end) {
      last.end = Math.max(last.end, x.end);
      last.score = Math.max(last.score, x.score);
    } else out.push({ ...x });
  }
  return out;
}

