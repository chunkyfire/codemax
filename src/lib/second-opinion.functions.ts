import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireGate } from "./gate.functions";
import type { SecondOpinion } from "./second-opinion";

const Input = z.object({
  letter: z.string().min(30).max(60000),
  setting: z.enum(["kv", "na"]),
  system: z.enum(["EBM", "GOAE"]),
  serviceAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).nullable(),
  patientAge: z.number().int().min(0).max(120).nullable(),
  patientSex: z.enum(["w", "m"]).nullable(),
  followContact: z.boolean(),
  shownIds: z.array(z.string().max(40)).max(80),
});

export type SecondOpinionResponse = { ok: true; result: SecondOpinion } | { ok: false; status: number; message: string };

export const getSecondOpinion = createServerFn({ method: "POST" })
  .middleware([requireGate])
  .inputValidator((d: unknown) => Input.parse(d))
  .handler(async ({ data }): Promise<SecondOpinionResponse> => {
    const { secondOpinion } = await import("./second-opinion.server");
    const { GatewayError } = await import("./analyze.server");
    try {
      return { ok: true, result: await secondOpinion({
        letter: data.letter, setting: data.setting, system: data.system, serviceAt: data.serviceAt,
        age: data.patientAge, sex: data.patientSex, follow: data.followContact, shownIds: data.shownIds,
      }) };
    } catch (e) {
      if (e instanceof GatewayError) return { ok: false, status: e.status, message: e.message };
      console.error("second opinion failed", e instanceof Error ? e.name : "unknown");
      return { ok: false, status: 500, message: "Die Zweitmeinung ist fehlgeschlagen. Bitte erneut versuchen." };
    }
  });
