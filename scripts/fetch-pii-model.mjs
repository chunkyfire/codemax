#!/usr/bin/env node
// Downloads the newmean pii-large q4e weights (pinned revision v1.1.0) into public/pii-model/onnx/
// and verifies the SHA-256 published by @newmean-ai/pii 1.7.2. Only for self-hosting without the
// Lovable asset; the app falls back to this file automatically.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REVISION = "v1.1.0";
const URL_ = `https://huggingface.co/newmean-ai/pii-large/resolve/${REVISION}/onnx/model_q4e.onnx`;
const SHA256 = "576a030d803517d21423a2dc97d7a83fcb68563eec768ee7fbb0d95da91def40";
const BYTES = 15492704;
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "pii-model", "onnx", "model_q4e.onnx");

const sha = (buf) => createHash("sha256").update(buf).digest("hex");

try {
  if (sha(await readFile(out)) === SHA256) { console.log(`Bereits vorhanden und geprüft: ${out}`); process.exit(0); }
} catch { /* not present yet */ }

console.log(`Lade ${URL_} …`);
const res = await fetch(URL_);
if (!res.ok) { console.error(`Download fehlgeschlagen: HTTP ${res.status}`); process.exit(1); }
const buf = Buffer.from(await res.arrayBuffer());
const got = sha(buf);
if (buf.length !== BYTES || got !== SHA256) {
  console.error(`Prüfsumme falsch (erwartet ${SHA256}, ${BYTES} Bytes; erhalten ${got}, ${buf.length} Bytes). Nichts geschrieben.`);
  process.exit(1);
}
await mkdir(dirname(out), { recursive: true });
await writeFile(out, buf);
console.log(`Gespeichert und geprüft: ${out}`);
