import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireGate } from "./gate.functions";
import type { AnalyzeResult } from "./analyze.server";

const Input = z.object({
  letter: z.string().max(60000),
  setting: z.enum(["kv", "na"]),
  system: z.enum(["EBM", "GOAE"]),
  bgaOwner: z.enum(["unknown", "own", "external"]).default("unknown"),
  serviceAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).nullable().default(null),
  patientAge: z.number().int().min(0).max(120).nullable().default(null),
  patientSex: z.enum(["w", "m"]).nullable().default(null),
  followContact: z.boolean().default(false),
});

export type AnalyzeResponse =
  { ok: true; result: AnalyzeResult } | { ok: false; status: number; message: string };

// Letter text is never logged here. requireGate rejects locked callers before any AI call.
export const suggestCodes = createServerFn({ method: "POST" })
  .middleware([requireGate])
  .inputValidator((d: unknown) => Input.parse(d))
  .handler(async ({ data }): Promise<AnalyzeResponse> => {
    if (data.letter.trim().length < 30)
      return { ok: false, status: 400, message: "Bitte zuerst einen Arztbrief einfügen." };
    const { analyzeLetter, GatewayError } = await import("./analyze.server");
    try {
      return {
        ok: true,
        result: await analyzeLetter(data.letter, data.setting, data.system, data.bgaOwner, data.serviceAt, {
          age: data.patientAge,
          sex: data.patientSex,
          follow: data.system === "EBM" && data.followContact,
        }),
      };
    } catch (e) {
      if (e instanceof GatewayError) return { ok: false, status: e.status, message: e.message };
      console.error("analyze failed", e instanceof Error ? e.name : "unknown");
      return { ok: false, status: 500, message: "Die Analyse ist fehlgeschlagen. Bitte erneut versuchen." };
    }
  });
