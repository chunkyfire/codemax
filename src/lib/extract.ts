// Browser-side text extraction. Files never leave the browser; OCR runs locally
// (Tesseract.js downloads only its engine and German/English language data).

export const IMPORT_LIMITS = { maxBytes: 20 * 1024 * 1024, maxPages: 30 };
const MIN_PAGE_CHARS = 25; // below this a PDF page is treated as scanned

export interface ImportProgress {
  page: number;
  pages: number;
  ocr: boolean;
}
export interface ImportResult {
  text: string;
  pages: number;
  ocrPages: number[];
  emptyPages: number[];
}

export class ImportCancelled extends Error {
  constructor() {
    super("Import abgebrochen.");
    this.name = "ImportCancelled";
  }
}

const check = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new ImportCancelled();
};

export async function extractText(
  file: File,
  opts: { signal?: AbortSignal; onProgress?: (p: ImportProgress) => void } = {},
): Promise<ImportResult> {
  const { signal, onProgress } = opts;
  check(signal);
  const name = file.name.toLowerCase();
  if (file.size > IMPORT_LIMITS.maxBytes)
    throw new Error(`Die Datei ist größer als ${IMPORT_LIMITS.maxBytes / 1024 / 1024} MB.`);
  if (name.endsWith(".txt") || file.type === "text/plain") {
    const t = await file.text();
    check(signal);
    if (t.includes("\u0000")) throw new Error("Die Datei ist keine lesbare Textdatei.");
    if (!t.trim()) throw new Error("Die Textdatei ist leer.");
    return { text: t, pages: 1, ocrPages: [], emptyPages: [] };
  }
  if (name.endsWith(".docx")) {
    const mammoth = await import("mammoth");
    const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    check(signal);
    if (!value.trim()) throw new Error("Im DOCX wurde kein Text gefunden.");
    return { text: value, pages: 1, ocrPages: [], emptyPages: [] };
  }
  if (name.endsWith(".pdf") || file.type === "application/pdf")
    return extractPdf(file, signal, onProgress);
  throw new Error("Nur PDF, DOCX oder TXT werden unterstützt.");
}

// Legacy build: pdfjs-dist 6 standard build needs Map.getOrInsertComputed, missing in current browsers.
async function extractPdf(
  file: File,
  signal?: AbortSignal,
  onProgress?: (p: ImportProgress) => void,
): Promise<ImportResult> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const workerSrc = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
  check(signal);
  let task: ReturnType<typeof import("pdfjs-dist/legacy/build/pdf.mjs").getDocument> | null = null;
  let doc: Awaited<ReturnType<typeof import("pdfjs-dist/legacy/build/pdf.mjs").getDocument>["promise"]> | null = null;
  let ocr: import("tesseract.js").Worker | null = null;
  const onAbort = () => {
    void ocr?.terminate();
    ocr = null;
  };
  signal?.addEventListener("abort", onAbort);
  try {
    try {
      task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
      doc = await task.promise;
    } catch (e) {
      const n = (e as { name?: string })?.name;
      if (n === "PasswordException")
        throw new Error("Das PDF ist passwortgeschützt. Bitte ungeschützte Version verwenden.");
      throw new Error("Das PDF konnte nicht geöffnet werden (beschädigt oder kein PDF).");
    }
    check(signal);
    const pages = doc.numPages;
    if (pages > IMPORT_LIMITS.maxPages)
      throw new Error(
        `Das PDF hat ${pages} Seiten – höchstens ${IMPORT_LIMITS.maxPages} werden verarbeitet. Bitte relevante Seiten als eigenes PDF speichern.`,
      );
    const out: string[] = [];
    const ocrPages: number[] = [];
    const emptyPages: number[] = [];
    for (let i = 1; i <= pages; i++) {
      check(signal);
      const page = await doc.getPage(i);
      const c = await page.getTextContent();
      let text = c.items
        .map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : " ") : ""))
        .join("")
        .trim();
      if (text.replace(/\s/g, "").length < MIN_PAGE_CHARS) {
        onProgress?.({ page: i, pages, ocr: true });
        if (!ocr) {
          const { createWorker } = await import("tesseract.js");
          check(signal);
          ocr = await createWorker(["deu", "eng"], 1);
          check(signal);
        }
        const viewport = page.getViewport({ scale: 2 });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Seite konnte nicht gerendert werden.");
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        check(signal);
        const { data } = await ocr.recognize(canvas);
        check(signal);
        const recognized = (data.text ?? "").trim();
        canvas.width = canvas.height = 0;
        if (recognized.replace(/\s/g, "").length >= 10) {
          text = recognized;
          ocrPages.push(i);
        } else if (!text) emptyPages.push(i);
      } else onProgress?.({ page: i, pages, ocr: false });
      page.cleanup();
      out.push(text || `[Seite ${i}: kein Text erkannt]`);
    }
    if (emptyPages.length === pages)
      throw new Error(
        "Auf keiner Seite wurde Text erkannt (Scan zu unscharf oder leer). Bitte Text manuell einfügen.",
      );
    return { text: out.join("\n\n"), pages, ocrPages, emptyPages };
  } finally {
    signal?.removeEventListener("abort", onAbort);
    if (ocr) await (ocr as import("tesseract.js").Worker).terminate().catch(() => {});
    if (doc) doc.cleanup();
    if (task) await task.destroy().catch(() => {});
  }
}

export const SAMPLE_LETTER = `SYNTHETISCHER BEISPIELFALL – keine echten Patientendaten

Anlass: Rechtsseitige Oberbauchschmerzen seit zwei Tagen.

Sonographie Abdomen (B-Mode): Leber, Gallenblase, Milz und beide Nieren wurden sonographisch untersucht. Leber normal groß, homogen. Gallenblase mit einem 8 mm Konkrement, Wand nicht verdickt. Milz normal groß. Nieren beidseits regelrecht, kein Harnstau. Bilddokumentation erfolgt.

Ein CT wurde nicht durchgeführt. Eine Gastroskopie wird ambulant empfohlen.

Diagnose: Cholezystolithiasis.`;
